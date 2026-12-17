// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  getPastMeetingArtifactDeleteConfirmation,
  getPastMeetingArtifactDeletedTooltip,
  getPastMeetingArtifactRestoredMessage,
  getPastMeetingArtifactRestoreError,
  getPastMeetingArtifactsDeletedNote,
  isPastMeetingArtifactDeleted,
  isPastMeetingArtifactRestorable,
} from './past-meeting-artifact.utils';

describe('past-meeting-artifact utils', () => {
  it('detects a tombstoned artifact', () => {
    expect(isPastMeetingArtifactDeleted({ deleted_at: '2026-12-07T10:00:00Z' })).toBe(true);
    expect(isPastMeetingArtifactDeleted({})).toBe(false);
    expect(isPastMeetingArtifactDeleted(null)).toBe(false);
  });

  it('names the artifact in the disabled-button tooltip', () => {
    expect(getPastMeetingArtifactDeletedTooltip('recording')).toBe('Recording deleted by meeting organizer');
    expect(getPastMeetingArtifactDeletedTooltip('summary')).toBe('AI summary deleted by meeting organizer');
  });

  it('combines every deleted artifact into one note, in a fixed order', () => {
    expect(getPastMeetingArtifactsDeletedNote([])).toBeNull();
    expect(getPastMeetingArtifactsDeletedNote(['transcript'])).toBe('Transcript deleted');
    expect(getPastMeetingArtifactsDeletedNote(['summary', 'recording'])).toBe('Recording and AI summary deleted');
    expect(getPastMeetingArtifactsDeletedNote(['summary', 'transcript', 'recording'])).toBe('Recording, transcript and AI summary deleted');
  });

  it('builds the confirmation copy', () => {
    const copy = getPastMeetingArtifactDeleteConfirmation('transcript');
    expect(copy.header).toBe('Delete transcript?');
    expect(copy.message).toBe(
      "This deletes the transcript of this meeting for everyone. It's also removed everywhere else it appears in LFX, such as Documents. You can restore it from the same button for 30 days."
    );
    expect(copy.acceptLabel).toBe('Delete transcript');
  });

  it('says an AI summary delete cannot be undone, but a recording or transcript can be restored', () => {
    expect(getPastMeetingArtifactDeleteConfirmation('summary').message).toContain("This can't be undone.");
    expect(getPastMeetingArtifactDeleteConfirmation('recording').message).toContain('You can restore it from the same button for 30 days.');
  });

  it('offers a restore for a recording and a transcript, never an AI summary', () => {
    expect(isPastMeetingArtifactRestorable('recording')).toBe(true);
    expect(isPastMeetingArtifactRestorable('transcript')).toBe(true);
    expect(isPastMeetingArtifactRestorable('summary')).toBe(false);
  });

  it('words the restored toast per artifact', () => {
    expect(getPastMeetingArtifactRestoredMessage('transcript')).toEqual({
      title: 'Transcript restored',
      detail: 'The transcript is back. It can take a minute to show up again.',
    });
  });

  it('explains a failed restore by status', () => {
    expect(getPastMeetingArtifactRestoreError('recording', 403)).toBe('Only the meeting organizer can restore the recording.');
    expect(getPastMeetingArtifactRestoreError('recording', 409)).toBe("The recording can't be restored: Zoom no longer has it in its trash.");
    expect(getPastMeetingArtifactRestoreError('transcript', 500)).toBe("We couldn't restore the transcript. Please try again.");
    expect(getPastMeetingArtifactRestoreError('transcript', null)).toBe("We couldn't restore the transcript. Please try again.");
  });
});
