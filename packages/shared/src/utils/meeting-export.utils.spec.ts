// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildMeetingSummaryMarkdown, buildMeetingTranscriptText, getMeetingExportFilename, getMeetingExportTitle } from './meeting-export.utils';

// Local wall-clock times, so the date matches in any runner zone.
const START = new Date(2026, 8, 25, 23, 30).toISOString();

describe('getMeetingExportFilename', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['TSC Weekly Sync', 'transcript', 'txt', '2026-09-25_tsc-weekly-sync_transcript.txt'],
    ['  --TSC // Weekly   Sync!!  ', 'summary', 'md', '2026-09-25_tsc-weekly-sync_summary.md'],
    ['Réunion du comité', 'summary', 'md', '2026-09-25_réunion-du-comité_summary.md'],
    ['技术委员会 会议', 'transcript', 'txt', '2026-09-25_技术委员会-会议_transcript.txt'],
    ['!!!', 'transcript', 'txt', '2026-09-25_meeting_transcript.txt'],
  ] as const)('names %j as %s', (title, kind, extension, expected) => {
    expect(getMeetingExportFilename(START, title, kind, extension)).toBe(expected);
  });

  const nfdBytes = (name: string): number => new TextEncoder().encode(name.normalize('NFD')).length;

  it('keeps the whole name within 255 UTF-8 bytes once NFD-normalized, suffix included', () => {
    // NFD splits ậ into a and two combining marks, 5 bytes in all.
    const filename = getMeetingExportFilename(START, 'ậ'.repeat(80), 'transcript', 'txt');

    expect(filename).toBe(`2026-09-25_${'ậ'.repeat(45)}_transcript.txt`);
    expect(nfdBytes(filename)).toBeLessThanOrEqual(255);
  });

  it('counts two-byte Cyrillic letters by bytes, not UTF-16 units', () => {
    const filename = getMeetingExportFilename(START, 'ж'.repeat(150), 'transcript', 'txt');

    expect(filename).toBe(`2026-09-25_${'ж'.repeat(114)}_transcript.txt`);
    expect(nfdBytes(filename)).toBe(254);
  });

  it.each([
    // 02:00 UTC is still the previous evening in Los Angeles, and 15:00 UTC is already the next day in Tokyo.
    ['2026-09-26T02:00:00Z', 'America/Los_Angeles', '2026-09-25_sync_summary.pdf'],
    ['2026-09-25T15:00:00Z', 'Asia/Tokyo', '2026-09-26_sync_summary.pdf'],
    ['2026-09-25T23:30:00Z', 'Not/AZone', '2026-09-25_sync_summary.pdf'],
    // An empty or null zone means the runtime's own zone; START is a local 23:30 on Sep 25.
    [START, '', '2026-09-25_sync_summary.pdf'],
    [START, null, '2026-09-25_sync_summary.pdf'],
  ])('dates %s in %s', (start, zone, expected) => {
    expect(getMeetingExportFilename(start, 'Sync', 'summary', 'pdf', zone)).toBe(expected);
  });

  it.each(['', null])('formats a %j zone in the runtime zone instead of throwing', (zone) => {
    const RealFormat = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (...args: ConstructorParameters<typeof RealFormat>) {
      return new RealFormat(...args);
    } as typeof RealFormat);

    getMeetingExportFilename(START, 'Sync', 'summary', 'pdf', zone);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1]).toMatchObject({ timeZone: undefined });
  });

  it('drops a hyphen left at the end of a cut slug', () => {
    const filename = getMeetingExportFilename(START, `${'a'.repeat(228)} bc`, 'transcript', 'txt');

    expect(filename).toBe(`2026-09-25_${'a'.repeat(228)}_transcript.txt`);
  });

  it('leaves the date out when the start time is unknown', () => {
    expect(getMeetingExportFilename('', 'Sync', 'summary', 'md')).toBe('sync_summary.md');
    expect(getMeetingExportFilename(null, 'Sync', 'summary', 'md')).toBe('sync_summary.md');
  });
});

describe('getMeetingExportTitle', () => {
  it('falls back to "Meeting" for a blank title', () => {
    expect(getMeetingExportTitle('  ', 'summary')).toBe('Meeting — AI Summary');
  });
});

describe('buildMeetingTranscriptText', () => {
  it('writes the capitalised title, the meta line, a blank line and one cue per line', () => {
    const cues = [
      { timestamp: '00:00:05', speaker: 'Zoë Ångström', text: 'Hello everyone.' },
      { timestamp: '00:01:02', speaker: '', text: 'No speaker here.' },
    ];

    expect(buildMeetingTranscriptText('Réunion', 'Thu, Sep 25 · 11:30 PM · 60 min', cues)).toBe(
      ['RÉUNION — TRANSCRIPT', 'Thu, Sep 25 · 11:30 PM · 60 min', '', '[00:00:05] Zoë Ångström: Hello everyone.', '[00:01:02] No speaker here.', ''].join('\n')
    );
  });

  it('skips an empty meta line', () => {
    expect(buildMeetingTranscriptText('Sync', '', [])).toBe('SYNC — TRANSCRIPT\n\n');
  });
});

describe('buildMeetingSummaryMarkdown', () => {
  it('puts the title heading and the italic meta line above the saved markdown', () => {
    expect(buildMeetingSummaryMarkdown('Sync', 'Thu, Sep 25', '## Notes\n- **Approved** the budget\n')).toBe(
      '# Sync — AI Summary\n\n_Thu, Sep 25_\n\n## Notes\n- **Approved** the budget\n'
    );
  });

  it('skips an empty meta line', () => {
    expect(buildMeetingSummaryMarkdown('Sync', '', 'Notes')).toBe('# Sync — AI Summary\n\nNotes\n');
  });

  it('keeps the saved markdown as is, leading indentation included', () => {
    expect(buildMeetingSummaryMarkdown('Sync', '', '    npm install\n    npm test')).toBe('# Sync — AI Summary\n\n    npm install\n    npm test\n');
  });
});
