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

  it('drops blocks left empty and keeps markers without a following space as text', () => {
    expect(summaryMarkdownToBlocks('## **\n-\n**bold** only\n#hashtag')).toEqual([
      { type: 'paragraph', text: '-' },
      { type: 'paragraph', text: 'bold only' },
      { type: 'paragraph', text: '#hashtag' },
    ]);
  });
});

describe('sanitizeMeetingExportMeta', () => {
  it('drops control characters, collapses whitespace and caps the length', () => {
    expect(sanitizeMeetingExportMeta(' Sep 25\r\n· 3:00 PM\u0000 ')).toBe('Sep 25 · 3:00 PM');
    expect(sanitizeMeetingExportMeta(undefined)).toBe('');
    expect(sanitizeMeetingExportMeta('a'.repeat(400))).toHaveLength(300);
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
