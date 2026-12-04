// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_EXPORT_FALLBACK_SLUG, MEETING_EXPORT_META_MAX_LENGTH, MEETING_EXPORT_SERVER_FORMATS, MEETING_EXPORT_TITLE_SUFFIX } from '../constants';
import type { MeetingExportBlock, MeetingExportDocumentKind, MeetingExportServerFormat, TranscriptCue } from '../interfaces';
import { slugify } from './string.utils';

/** `{title} — Transcript` or `{title} — AI Summary`. */
export function getMeetingExportDocumentTitle(title: string, kind: MeetingExportDocumentKind): string {
  return `${title} — ${MEETING_EXPORT_TITLE_SUFFIX[kind]}`;
}

/**
 * `{YYYY-MM-DD}_{title-slug}_{kind}.{ext}`, dated in the meeting's own timezone (UTC when it is missing or unknown).
 * @param startTime - Start of the occurrence, as an ISO timestamp
 */
export function buildMeetingExportFileName(
  title: string,
  startTime: string,
  timeZone: string | null | undefined,
  kind: MeetingExportDocumentKind,
  ext: string
): string {
  const slug = slugify(title) || MEETING_EXPORT_FALLBACK_SLUG;
  return `${formatDateKey(new Date(startTime), timeZone)}_${slug}_${kind}.${ext}`;
}

/** `[HH:MM:SS] Speaker: text`, or `[HH:MM:SS] text` when the cue names no speaker. */
export function formatTranscriptCueLine(cue: TranscriptCue): string {
  return cue.speaker ? `[${cue.timestamp}] ${cue.speaker}: ${cue.text}` : `[${cue.timestamp}] ${cue.text}`;
}

/**
 * Summary markdown as export blocks: `#` headings, `-`/`*` bullets, every other non-blank line a paragraph.
 * `**`, `__` and backticks are removed from the text.
 */
export function summaryMarkdownToBlocks(markdown: string): MeetingExportBlock[] {
  const blocks: MeetingExportBlock[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (heading) {
      pushBlock(blocks, 'heading', heading[1]);
    } else if (bullet) {
      pushBlock(blocks, 'bullet', bullet[1]);
    } else {
      pushBlock(blocks, 'paragraph', line);
    }
  }
  return blocks;
}

/** The meta query value as printable text: control characters dropped, whitespace collapsed, length capped. */
export function sanitizeMeetingExportMeta(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MEETING_EXPORT_META_MAX_LENGTH);
}

export function isMeetingExportServerFormat(value: unknown): value is MeetingExportServerFormat {
  return MEETING_EXPORT_SERVER_FORMATS.includes(value as MeetingExportServerFormat);
}

function pushBlock(blocks: MeetingExportBlock[], type: MeetingExportBlock['type'], text: string): void {
  const plain = text.replaceAll('**', '').replaceAll('__', '').replaceAll('`', '').trim();
  if (plain) blocks.push({ type, text: plain });
}

function formatDateKey(date: Date, timeZone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    // An unknown IANA zone throws a RangeError.
    return date.toISOString().slice(0, 10);
  }
}
