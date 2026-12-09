// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PastMeetingArtifactCopy, PastMeetingArtifactKind } from '../interfaces/meeting.interface';

/** How each deletable past meeting artifact is named in the UI. */
export const PAST_MEETING_ARTIFACT_COPY: Record<PastMeetingArtifactKind, PastMeetingArtifactCopy> = {
  recording: { title: 'Recording', noun: 'recording' },
  transcript: { title: 'Transcript', noun: 'transcript' },
  summary: { title: 'AI summary', noun: 'AI summary' },
};

/** Order deleted artifacts are listed in a combined note. */
export const PAST_MEETING_ARTIFACT_ORDER: PastMeetingArtifactKind[] = ['recording', 'transcript', 'summary'];
