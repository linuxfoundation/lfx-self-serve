// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_EARLY_JOIN_TIME,
  DEFAULT_EMAIL_REMINDER_HOURS,
  DEFAULT_MEETING_TOOL,
  MAX_EMAIL_REMINDER_TIME,
  MIN_EMAIL_REMINDER_HOURS,
} from '../constants/meeting.constants';
import { ArtifactVisibility, CancelOnCommitteeRemoval, MeetingVisibility } from '../enums';
import type { Meeting, MeetingOccurrence, MeetingRecurrence, UpdateMeetingRequest } from '../interfaces';
import { normalizeMeetingApiVotingStatuses, sanitizeMeetingCommittees } from './meeting.utils';
import { isSameOccurrenceId } from './rsvp-calculator.util';

/** One second, in ms: the series ends this long before the first date it no longer holds. */
const SERIES_END_GAP_MS = 1000;

/**
 * Whether an occurrence is the first date of its series.
 * @description "This and following" from the first date covers the whole series, so it is a delete rather than an end date.
 * An unreadable time reads as not first: the BFF then refuses the end-date write instead of this deleting the series.
 */
export function isFirstMeetingOccurrence(meeting: Pick<Meeting, 'start_time'>, occurrence: Pick<MeetingOccurrence, 'start_time'>): boolean {
  const occurrenceMs = Date.parse(occurrence.start_time);
  const seriesStartMs = Date.parse(meeting.start_time);
  return !Number.isNaN(occurrenceMs) && !Number.isNaN(seriesStartMs) && occurrenceMs <= seriesStartMs;
}

/** The ids of the dates a "this and following" cancel removes: the chosen date and every later one the list still shows. */
export function getFollowingOccurrenceIds(
  meeting: Pick<Meeting, 'occurrences'>,
  occurrence: Pick<MeetingOccurrence, 'occurrence_id' | 'start_time'>
): string[] {
  const fromMs = Date.parse(occurrence.start_time);
  const later = (meeting.occurrences ?? [])
    .filter((candidate) => !Number.isNaN(fromMs) && Date.parse(candidate.start_time) >= fromMs)
    .map((o) => o.occurrence_id);
  return later.some((id) => isSameOccurrenceId(id, occurrence.occurrence_id)) ? later : [occurrence.occurrence_id, ...later];
}

/**
 * Builds the write that ends a recurring meeting just before an occurrence, so that date and every later one go and earlier dates stay.
 * @description Upstream replaces the whole meeting on a PUT and reads an omitted field as its default, so this resends the stored
 * meeting in full, with the defaults the composer applies on save, and changes only the recurrence: `end_date_time` becomes one
 * second before the occurrence and `end_times` is dropped, since upstream lets the end date win over a count. The owner is left out,
 * which upstream reads as keep the stored owner. Pass a meeting read from the ITX detail endpoint.
 * @throws Error when the meeting has no recurrence or the occurrence time is unreadable
 */
export function buildEndSeriesBeforeOccurrenceRequest(meeting: Meeting, occurrenceStartTime: string): UpdateMeetingRequest {
  const recurrence = meeting.recurrence;
  const occurrenceMs = Date.parse(occurrenceStartTime);
  if (!recurrence?.type) throw new Error('Only a recurring meeting has following occurrences');
  if (Number.isNaN(occurrenceMs)) throw new Error('The occurrence start time is not a valid date');

  const { end_times: _endTimes, ...pattern } = recurrence;
  const endedRecurrence: MeetingRecurrence = { ...pattern, end_date_time: new Date(occurrenceMs - SERIES_END_GAP_MS).toISOString() };

  const committees = sanitizeMeetingCommittees(meeting.committees).map((committee) => ({
    ...committee,
    allowed_voting_statuses: normalizeMeetingApiVotingStatuses(committee.allowed_voting_statuses),
  }));
  const recordingEnabled = meeting.recording_enabled || false;
  const aiSummaryEnabled = meeting.ai_summary_enabled ?? meeting.zoom_config?.ai_companion_enabled ?? false;
  const reminderEnabled = meeting.auto_email_reminder_enabled || false;

  return {
    project_uid: meeting.project_uid,
    title: meeting.title,
    description: meeting.description || '',
    start_time: meeting.start_time,
    duration: meeting.duration,
    timezone: meeting.timezone,
    meeting_type: meeting.meeting_type,
    early_join_time_minutes: meeting.early_join_time_minutes ?? DEFAULT_EARLY_JOIN_TIME,
    visibility: meeting.visibility || MeetingVisibility.PRIVATE,
    restricted: meeting.restricted || false,
    recording_enabled: recordingEnabled,
    transcript_enabled: recordingEnabled ? meeting.transcript_enabled || false : false,
    youtube_upload_enabled: recordingEnabled ? meeting.youtube_upload_enabled || false : false,
    show_meeting_attendees: meeting.show_meeting_attendees || false,
    ai_summary_enabled: aiSummaryEnabled,
    require_ai_summary_approval: aiSummaryEnabled ? (meeting.require_ai_summary_approval ?? meeting.zoom_config?.ai_summary_require_approval ?? false) : false,
    artifact_visibility: recordingEnabled || aiSummaryEnabled ? meeting.artifact_visibility || ArtifactVisibility.MEETING_PARTICIPANTS : null,
    cancel_on_committee_removal:
      meeting.visibility === MeetingVisibility.PUBLIC && committees.length
        ? meeting.cancel_on_committee_removal || CancelOnCommitteeRemoval.INHERIT
        : CancelOnCommitteeRemoval.INHERIT,
    auto_email_reminder_enabled: reminderEnabled,
    // Omitted when disabled: ITX resets the stored time whenever enabled is explicitly false.
    auto_email_reminder_time: reminderEnabled
      ? Math.min(Math.max(meeting.auto_email_reminder_time ?? DEFAULT_EMAIL_REMINDER_HOURS * 60, MIN_EMAIL_REMINDER_HOURS * 60), MAX_EMAIL_REMINDER_TIME)
      : undefined,
    recurrence: endedRecurrence,
    platform: meeting.platform || DEFAULT_MEETING_TOOL,
    committees,
  };
}
