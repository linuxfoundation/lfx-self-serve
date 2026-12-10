// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  getPastMeetingArtifactDeleteConfirmation,
  getPastMeetingArtifactDeletedTooltip,
  getPastMeetingArtifactsDeletedNote,
  isPastMeetingArtifactDeleted,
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
      "This permanently deletes the transcript of this meeting for everyone. It's also removed everywhere else it appears in LFX, such as Documents. This can't be undone."
    );
    expect(copy.acceptLabel).toBe('Delete transcript');
  });
});
