// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { getChangelogSectionKind, parseChangelogDescription, parseChangelogInline, toChangelogRelease } from './changelog.utils';

describe('parseChangelogInline', () => {
  it('splits bold and plain runs', () => {
    expect(parseChangelogInline('**Meetings** — Organizers can delete recordings.')).toEqual([
      { text: 'Meetings', bold: true },
      { text: ' — Organizers can delete recordings.' },
    ]);
  });

  it('keeps http(s) links and drops backticks', () => {
    expect(parseChangelogInline('See [the docs](https://docs.lfx.dev/x) for `flags`')).toEqual([
      { text: 'See ' },
      { text: 'the docs', href: 'https://docs.lfx.dev/x' },
      { text: ' for flags' },
    ]);
  });

  it('leaves non-http links as plain text', () => {
    expect(parseChangelogInline('[x](javascript:alert(1))')).toEqual([{ text: '[x](javascript:alert(1))' }]);
  });
});

describe('getChangelogSectionKind', () => {
  it.each([
    ['New Features', 'features'],
    ['Bug Fixes', 'fixes'],
    ['Fixes', 'fixes'],
    ['Bug Fixes & Performance', 'fixes'],
    ['Performance Improvements', 'performance'],
    ['Improvements', 'improvements'],
    ['Enhancements', 'improvements'],
    ['Performance', 'performance'],
    ['Documentation', 'documentation'],
    ['Docs', 'documentation'],
    ['Security', 'security'],
    ['Prefixed', 'other'],
    ['Deprecations', 'other'],
  ])('classifies "%s" as %s', (heading, kind) => {
    expect(getChangelogSectionKind(heading)).toBe(kind);
  });
});

describe('parseChangelogDescription', () => {
  it('reads sections, bullets and continuation lines', () => {
    const md = [
      'A short intro.',
      '',
      '## New Features',
      '- **Votes** — My Votes adds tabs.',
      '- organizers can cancel',
      '  an occurrence.',
      '',
      '## Bug Fixes',
      '* **Profile** — Email changes work.',
      '',
      '## Performance',
      '- Faster pages.',
      '',
      '## Empty',
    ].join('\n');
    const { intro, sections } = parseChangelogDescription(md);
    expect(intro).toEqual([{ text: 'A short intro.' }]);
    expect(sections.map((s) => [s.kind, s.label, s.items.length])).toEqual([
      ['features', 'Features', 2],
      ['fixes', 'Bug Fixes', 1],
      ['performance', 'Performance', 1],
    ]);
    expect(sections[0].items[1]).toEqual([{ text: 'Organizers can cancel an occurrence.' }]);
  });

  it('keeps a paragraph under a heading as its own item', () => {
    const { sections } = parseChangelogDescription('## Breaking Changes\n**Note:** the v1 API is gone.\n- removed x');
    expect(sections).toEqual([
      {
        kind: 'other',
        label: 'Breaking Changes',
        items: [[{ text: 'Note:', bold: true }, { text: ' the v1 API is gone.' }], [{ text: 'Removed x' }]],
      },
    ]);
  });

  it('puts bullets before any heading in an unlabelled section', () => {
    const { sections } = parseChangelogDescription('- one\n- two');
    expect(sections).toEqual([{ kind: 'other', label: '', items: [[{ text: 'One' }], [{ text: 'Two' }]] }]);
  });

  it('handles an empty description', () => {
    expect(parseChangelogDescription('')).toEqual({ intro: [], sections: [] });
  });

  it('reads the intro like an item: bold and http(s) links as runs', () => {
    const { intro } = parseChangelogDescription('See **the guide** at [docs](https://docs.lfx.dev) or `[x](javascript:alert(1))`.\n\n## Fixes\n- a');
    expect(intro).toEqual([
      { text: 'See ' },
      { text: 'the guide', bold: true },
      { text: ' at ' },
      { text: 'docs', href: 'https://docs.lfx.dev' },
      { text: ' or [x](javascript:alert(1)).' },
    ]);
  });

  it('reads tab-separated headings and bullets', () => {
    const { sections } = parseChangelogDescription('##\tFixes\n*\t\tone');
    expect(sections).toEqual([{ kind: 'fixes', label: 'Bug Fixes', items: [[{ text: 'One' }]] }]);
  });

  // CodeQL js/polynomial-redos: these inputs took quadratic time with the earlier patterns.
  it('stays linear on adversarial input', () => {
    const n = 50_000;
    const inputs = [
      '[' + '[\\'.repeat(n),
      '[](http://' + '[!](http://'.repeat(n),
      '**' + 'a'.repeat(n),
      '#' + '\t\t'.repeat(n) + '\r',
      '*\t' + '\t\t'.repeat(n) + '\r',
    ];
    const started = performance.now();
    for (const input of inputs) parseChangelogDescription(input);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('toChangelogRelease', () => {
  it('reads a missing title as an empty summary', () => {
    const release = toChangelogRelease({
      id: 'b',
      slug: null,
      title: null,
      description: '',
      version: null,
      publishedAt: null,
      createdAt: '2026-12-09T00:00:00Z',
    });
    expect(release.summary).toBe('');
  });

  it('maps a feed entry', () => {
    const release = toChangelogRelease({
      id: 'a',
      slug: 'a',
      title: ' Meetings & Votes ',
      description: '## Bug Fixes\n- fixed',
      version: 'v1.0.359',
      publishedAt: null,
      createdAt: '2026-12-09T01:17:24.729Z',
    });
    expect(release).toEqual({
      id: 'a',
      version: '1.0.359',
      date: '2026-12-09T01:17:24.729Z',
      summary: 'Meetings & Votes',
      intro: [],
      sections: [{ kind: 'fixes', label: 'Bug Fixes', items: [[{ text: 'Fixed' }]] }],
    });
  });
});
