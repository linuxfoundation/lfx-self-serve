// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { formatTranscriptCueLine, isMeetingExportServerFormat, sanitizeMeetingExportMeta, summaryMarkdownToBlocks } from './meeting-export-document.utils';

describe('formatTranscriptCueLine', () => {
  it('prints the speaker when there is one', () => {
    expect(formatTranscriptCueLine({ timestamp: '00:01:02', speaker: 'Zoë Ñúñez', text: 'Hello' })).toBe('[00:01:02] Zoë Ñúñez: Hello');
    expect(formatTranscriptCueLine({ timestamp: '00:01:02', speaker: '', text: 'Hello' })).toBe('[00:01:02] Hello');
  });
});

describe('summaryMarkdownToBlocks', () => {
  it('maps headings, bullets and paragraphs and strips inline markers', () => {
    const markdown = [
      '# Summary',
      '',
      '## Key **decisions**',
      '- Ship `v2` on __Friday__',
      '  * Nested item',
      'Plain line',
      '### Next',
      '1. numbered stays a paragraph',
    ].join('\r\n');
    expect(summaryMarkdownToBlocks(markdown)).toEqual([
      { type: 'heading', text: 'Summary' },
      { type: 'heading', text: 'Key decisions' },
      { type: 'bullet', text: 'Ship v2 on Friday' },
      { type: 'bullet', text: 'Nested item' },
      { type: 'paragraph', text: 'Plain line' },
      { type: 'heading', text: 'Next' },
      { type: 'paragraph', text: '1. numbered stays a paragraph' },
    ]);
  });

  it('handles a long run of tabs after a marker in linear time', () => {
    const line = `#${'\t'.repeat(50_000)}a\rb`;
    const started = Date.now();
    expect(summaryMarkdownToBlocks(line)).toEqual([{ type: 'heading', text: 'a\rb' }]);
    expect(summaryMarkdownToBlocks(`*${'\t'.repeat(50_000)}x`)).toEqual([{ type: 'bullet', text: 'x' }]);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('keeps lone markers and markers without a following space as text', () => {
    expect(summaryMarkdownToBlocks('## **\n-\n**bold** only\n#hashtag')).toEqual([
      { type: 'heading', text: '**' },
      { type: 'paragraph', text: '-' },
      { type: 'paragraph', text: 'bold only' },
      { type: 'paragraph', text: '#hashtag' },
    ]);
  });

  it('keeps markers that are part of the text and strips only wrapping pairs', () => {
    const markdown = [
      'Use __dirname here',
      '2**10 and 2 ** 3',
      'snake_case_name',
      '*italic* and _also_',
      '**bold `code`** end',
      '**unclosed',
      'Match `*.*` files',
      'Use `a *b* c` now',
      '***decision*** and ___note___',
      'Two **PR**s merged',
      'a lone ` backtick',
      'Run ``echo `hostname` *.*`` now',
      '** stray then **real** pair',
      'Keep `` ` `` here',
      '***Action items:** review the plan',
      'a \uE000 b `x` c',
    ].join('\n');
    expect(summaryMarkdownToBlocks(markdown).map((block) => block.text)).toEqual([
      'Use __dirname here',
      '2**10 and 2 ** 3',
      'snake_case_name',
      'italic and also',
      'bold code end',
      '**unclosed',
      'Match *.* files',
      'Use a *b* c now',
      'decision and note',
      'Two PRs merged',
      'a lone ` backtick',
      'Run echo `hostname` *.* now',
      '** stray then real pair',
      'Keep ` here',
      '*Action items: review the plan',
      'a \uE000 b x c',
    ]);
  });

  it('strips markers in linear time on marker-heavy lines', () => {
    const started = Date.now();
    summaryMarkdownToBlocks(`${'**a '.repeat(20_000)}${'_x'.repeat(20_000)}`);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('sanitizeMeetingExportMeta', () => {
  it('drops control characters, collapses whitespace and caps the length', () => {
    expect(sanitizeMeetingExportMeta(' Sep 25\r\n· 3:00 PM\u0000 ')).toBe('Sep 25 · 3:00 PM');
    expect(sanitizeMeetingExportMeta(undefined)).toBe('');
    expect(sanitizeMeetingExportMeta('a'.repeat(400))).toHaveLength(300);
  });

  it('never splits an emoji at the length cap', () => {
    const capped = sanitizeMeetingExportMeta(`${'a'.repeat(299)}\u{1F600}x`);
    expect(capped).toBe(`${'a'.repeat(299)}\u{1F600}`);
  });
});

describe('isMeetingExportServerFormat', () => {
  it.each([
    ['pdf', true],
    ['docx', true],
    ['txt', false],
    [undefined, false],
  ])('%s -> %s', (value, expected) => {
    expect(isMeetingExportServerFormat(value)).toBe(expected);
  });
});
