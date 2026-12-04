// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildMeetingSummaryMarkdown, buildMeetingTranscriptText, getMeetingExportFilename, getMeetingExportTitle } from './meeting-export.utils';

// Local wall-clock times, so the date matches in any runner zone.
const START = new Date(2026, 8, 25, 23, 30).toISOString();

describe('getMeetingExportFilename', () => {
  it.each([
    ['TSC Weekly Sync', 'transcript', 'txt', '2026-09-25_tsc-weekly-sync_transcript.txt'],
    ['  --TSC // Weekly   Sync!!  ', 'summary', 'md', '2026-09-25_tsc-weekly-sync_summary.md'],
    ['Réunion du comité', 'summary', 'md', '2026-09-25_réunion-du-comité_summary.md'],
    ['技术委员会 会议', 'transcript', 'txt', '2026-09-25_技术委员会-会议_transcript.txt'],
    ['!!!', 'transcript', 'txt', '2026-09-25_meeting_transcript.txt'],
  ] as const)('names %j as %s', (title, kind, extension, expected) => {
    expect(getMeetingExportFilename(START, title, kind, extension)).toBe(expected);
  });

  it('keeps the whole name within 255 units once NFD-normalized, suffix included', () => {
    const filename = getMeetingExportFilename(START, 'ậ'.repeat(80), 'transcript', 'txt');

    expect(filename).toBe(`2026-09-25_${'ậ'.repeat(76)}_transcript.txt`);
    expect(filename.normalize('NFD').length).toBeLessThanOrEqual(255);
  });

  it('drops a hyphen left at the end of a cut slug', () => {
    const filename = getMeetingExportFilename(START, `${'a'.repeat(228)} bc`, 'transcript', 'txt');

    expect(filename).toBe(`2026-09-25_${'a'.repeat(228)}_transcript.txt`);
  });

  it('leaves the date out when the start time is unknown', () => {
    expect(getMeetingExportFilename('', 'Sync', 'summary', 'md')).toBe('sync_summary.md');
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
