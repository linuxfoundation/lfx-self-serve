// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildMeetingExportFileName,
  formatTranscriptCueLine,
  getMeetingExportDocumentTitle,
  isMeetingExportServerFormat,
  sanitizeMeetingExportMeta,
  summaryMarkdownToBlocks,
} from './meeting-export-document.utils';

describe('buildMeetingExportFileName', () => {
  it.each([
    ['TSC Weekly Sync', '2026-09-25T15:00:00Z', 'America/New_York', 'transcript', 'pdf', '2026-09-25_tsc-weekly-sync_transcript.pdf'],
    ['TSC Weekly Sync', '2026-09-25T15:00:00Z', 'UTC', 'summary', 'md', '2026-09-25_tsc-weekly-sync_summary.md'],
    // 02:00 UTC is still the previous day in Los Angeles.
    ['  --Board: Q3 review!! ', '2026-09-26T02:00:00Z', 'America/Los_Angeles', 'summary', 'docx', '2026-09-25_board-q3-review_summary.docx'],
    ['会议', '2026-09-25T15:00:00Z', null, 'transcript', 'txt', '2026-09-25_meeting_transcript.txt'],
    ['Sync', '2026-09-25T23:30:00Z', 'Not/AZone', 'transcript', 'pdf', '2026-09-25_sync_transcript.pdf'],
  ] as const)('names %s as %s', (title, start, zone, kind, ext, expected) => {
    expect(buildMeetingExportFileName(title, start, zone, kind, ext)).toBe(expected);
  });
});

describe('getMeetingExportDocumentTitle', () => {
  it('suffixes the kind', () => {
    expect(getMeetingExportDocumentTitle('Sync', 'transcript')).toBe('Sync — Transcript');
    expect(getMeetingExportDocumentTitle('Sync', 'summary')).toBe('Sync — AI Summary');
  });
});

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
