// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PAST_MEETING_ARTIFACT_COPY, PAST_MEETING_ARTIFACT_ORDER } from '../constants/past-meeting-artifact.constants';
import type {
  PastMeetingArtifactDeleteConfirmation,
  PastMeetingArtifactKind,
  PastMeetingArtifactRestoreKind,
  PastMeetingArtifactTombstone,
} from '../interfaces/meeting.interface';

/** Whether the organizer deleted this past meeting artifact. */
export function isPastMeetingArtifactDeleted(artifact: PastMeetingArtifactTombstone | null | undefined): boolean {
  return !!artifact?.deleted_at;
}

/** Tooltip of a deleted artifact's disabled button, e.g. "Recording deleted by meeting organizer". */
export function getPastMeetingArtifactDeletedTooltip(kind: PastMeetingArtifactKind): string {
  return `${PAST_MEETING_ARTIFACT_COPY[kind].title} deleted by meeting organizer`;
}

/**
 * One note for every deleted artifact of a meeting, e.g. "Recording and AI summary deleted".
 * @returns null when nothing was deleted
 */
export function getPastMeetingArtifactsDeletedNote(kinds: PastMeetingArtifactKind[]): string | null {
  const names = PAST_MEETING_ARTIFACT_ORDER.filter((kind) => kinds.includes(kind)).map((kind, index) =>
    index === 0 ? PAST_MEETING_ARTIFACT_COPY[kind].title : PAST_MEETING_ARTIFACT_COPY[kind].noun
  );
  if (names.length === 0) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${list} deleted`;
}

/**
 * Confirmation copy before deleting an artifact; the delete also removes it from every other LFX surface.
 * @description A recording or transcript can be restored from Zoom's trash for 30 days; an AI summary cannot be restored.
 */
export function getPastMeetingArtifactDeleteConfirmation(kind: PastMeetingArtifactKind): PastMeetingArtifactDeleteConfirmation {
  const { noun } = PAST_MEETING_ARTIFACT_COPY[kind];
  const outcome = isPastMeetingArtifactRestorable(kind) ? `You can restore it from the same button for 30 days.` : `This can't be undone.`;
  return {
    header: `Delete ${noun}?`,
    message: `This deletes the ${noun} of this meeting for everyone. It's also removed everywhere else it appears in LFX, such as Documents. ${outcome}`,
    acceptLabel: `Delete ${noun}`,
  };
}

/** Whether an organizer can restore a deleted artifact of this kind; Zoom has no restore for an AI summary. */
export function isPastMeetingArtifactRestorable(kind: PastMeetingArtifactKind): kind is PastMeetingArtifactRestoreKind {
  return kind === 'recording' || kind === 'transcript';
}

/** Toast copy once a restore succeeded; the index can take a moment to bring the artifact's links back. */
export function getPastMeetingArtifactRestoredMessage(kind: PastMeetingArtifactRestoreKind): { title: string; detail: string } {
  const { title, noun } = PAST_MEETING_ARTIFACT_COPY[kind];
  return { title: `${title} restored`, detail: `The ${noun} is back. It can take a minute to show up again.` };
}

/**
 * Toast copy for a failed restore, by the response's HTTP status.
 * @description 409 means Zoom no longer has the files in its trash (after 30 days, or once the trash was emptied), so a retry cannot help.
 */
export function getPastMeetingArtifactRestoreError(kind: PastMeetingArtifactRestoreKind, status: number | null): string {
  const { noun } = PAST_MEETING_ARTIFACT_COPY[kind];
  if (status === 403) return `Only the meeting organizer can restore the ${noun}.`;
  if (status === 409) return `The ${noun} can't be restored: Zoom no longer has it in its trash.`;
  return `We couldn't restore the ${noun}. Please try again.`;
}
