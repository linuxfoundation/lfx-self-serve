// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangelogFeedEntry, ChangelogRelease, ChangelogSection, ChangelogSectionKind, ChangelogTextRun } from '../interfaces/changelog.interface';

// `**bold**` or `[label](https://…)`; anything else stays plain text. Bold text cannot hold a `*`, and a link's label and URL cannot hold a
// `[`, so a failed attempt stops where the next attempt of its kind starts and the scan stays linear on any input (CodeQL js/polynomial-redos).
const INLINE_PATTERN = /\*\*([^*]+)\*\*|\[([^[\]]+)\]\((https?:\/\/[^\s()[\]]+)\)/g;
// A heading or a bullet. The captured text must start with a non-space, so the whitespace before it can be split only one way.
const HEADING_PATTERN = /^#{1,6}\s+(\S.*)$/;
const BULLET_PATTERN = /^\s*[-*+]\s+(\S.*)$/;

/**
 * Splits one line of release-note markdown into runs: plain text, `**bold**` and `[links](https://…)`. Only http(s) links are kept as
 * links; backticks are dropped. The text is never treated as HTML.
 */
export function parseChangelogInline(line: string): ChangelogTextRun[] {
  const text = line.replace(/`/g, '');
  const runs: ChangelogTextRun[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) runs.push({ text: text.slice(last, index) });
    if (match[1] !== undefined) runs.push({ text: match[1], bold: true });
    else runs.push({ text: match[2], href: match[3] });
    last = index + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.filter((run) => run.text.length > 0);
}

/** Classifies a `##` heading by the first kind it names: features, then fixes or bugs, performance, improvements, documentation, security. */
export function getChangelogSectionKind(heading: string): ChangelogSectionKind {
  if (/feature/i.test(heading)) return 'features';
  if (/\bfix|\bbug/i.test(heading)) return 'fixes';
  if (/perf/i.test(heading)) return 'performance';
  if (/improve|enhance/i.test(heading)) return 'improvements';
  if (/\bdoc/i.test(heading)) return 'documentation';
  if (/secur/i.test(heading)) return 'security';
  return 'other';
}

// Features and Bug Fixes get the spec's labels; other headings keep their own words.
function sectionLabel(kind: ChangelogSectionKind, heading: string): string {
  if (kind === 'features') return 'Features';
  if (kind === 'fixes') return 'Bug Fixes';
  return heading;
}

// "Each item starts with a capital letter": capitalizes the first letter of the first run.
function capitalize(runs: ChangelogTextRun[]): ChangelogTextRun[] {
  if (runs.length === 0) return runs;
  const [first, ...rest] = runs;
  const trimmed = first.text.trimStart();
  return [{ ...first, text: trimmed.charAt(0).toUpperCase() + trimmed.slice(1) }, ...rest];
}

/**
 * Turns a changelog entry's markdown into the What's New drawer's sections: each `##`/`###` heading starts a section, and each `-` or `*`
 * bullet under it is an item (indented lines continue the bullet), as is a plain paragraph line under a heading. Text before the first
 * heading becomes the intro. Empty sections are dropped.
 */
export function parseChangelogDescription(markdown: string): { intro: ChangelogTextRun[]; sections: ChangelogSection[] } {
  const sections: ChangelogSection[] = [];
  const introLines: string[] = [];
  let current: ChangelogSection | null = null;
  // Raw text of the bullet being read, so continuation lines join it before it is parsed.
  let bullet: string | null = null;

  const flushBullet = (): void => {
    if (bullet === null) return;
    const runs = capitalize(parseChangelogInline(bullet.trim()));
    if (runs.length > 0) {
      if (!current) {
        current = { kind: 'other', label: '', items: [] };
        sections.push(current);
      }
      current.items.push(runs);
    }
    bullet = null;
  };

  for (const raw of (markdown ?? '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = HEADING_PATTERN.exec(line.trim());
    const item = BULLET_PATTERN.exec(line);
    if (heading) {
      flushBullet();
      const text = heading[1].replace(/[*_`]/g, '').trim();
      const kind = getChangelogSectionKind(text);
      current = { kind, label: sectionLabel(kind, text), items: [] };
      sections.push(current);
    } else if (item) {
      flushBullet();
      bullet = item[1];
    } else if (line.trim() === '') {
      flushBullet();
    } else if (bullet !== null) {
      bullet = `${bullet} ${line.trim()}`;
    } else if (!current) {
      introLines.push(line.trim());
    } else {
      // A paragraph under a heading (a note, a caveat) is kept as its own item rather than dropped.
      bullet = line.trim();
    }
  }
  flushBullet();

  // Parsed like an item, so its bold and links render as they do in the lists.
  const intro = parseChangelogInline(introLines.join(' ').trim());
  return { intro, sections: sections.filter((section) => section.items.length > 0) };
}

/** Maps a public changelog feed entry to the release the What's New drawer shows. */
export function toChangelogRelease(entry: ChangelogFeedEntry): ChangelogRelease {
  const { intro, sections } = parseChangelogDescription(entry.description);
  return {
    id: entry.id,
    version: entry.version ? entry.version.replace(/^v/i, '') : null,
    date: entry.publishedAt ?? entry.createdAt,
    summary: (entry.title ?? '').trim(),
    intro,
    sections,
  };
}
