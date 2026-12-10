// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_DETAIL_COPY } from '../constants/formation.constants';
import type { FormationMailingListRow, FormationPastMeetingRow, FormationUpcomingMeetingRow } from '../interfaces/formation.interface';
import type { GroupsIOMailingList } from '../interfaces/mailing-list.interface';
import type { Meeting, PastMeeting } from '../interfaces/meeting.interface';
import {
  canJoinMeeting,
  getActiveOccurrences,
  getCurrentOrNextOccurrence,
  getUpcomingMeetingStartTime,
  hasMeetingEnded,
  resolveShownOccurrenceId,
  sortPastMeetingsDescending,
} from './meeting.utils';
import { isSameOccurrenceId } from './rsvp-calculator.util';

/**
 * The formation page's upcoming meetings: the date shown is each meeting's next occurrence, dates that are over are dropped,
 * and the soonest comes first. Rows with no usable start are skipped rather than shown without a date.
 */
export function buildFormationUpcomingMeetings(meetings: Meeting[], limit: number): FormationUpcomingMeetingRow[] {
  return meetings
    .flatMap((raw): FormationUpcomingMeetingRow[] => {
      // Indexed occurrences omit `duration` when there is no per-occurrence override; without the series length the join and
      // ended checks compute NaN, so a date inheriting its duration would never be joinable.
      const meeting: Meeting = raw.occurrences?.length
        ? { ...raw, occurrences: raw.occurrences.map((item) => ({ ...item, duration: item.duration ?? raw.duration })) }
        : raw;
      // Every date cancelled: the series origin and `next_occurrence_start_time` are cancelled dates too, so there is nothing to show.
      if (meeting.occurrences?.length && getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences).length === 0) return [];
      const occurrence = getCurrentOrNextOccurrence(meeting);
      const startTime = getUpcomingMeetingStartTime(meeting, occurrence);
      if (!startTime) return [];
      // Without a usable occurrence, `hasMeetingEnded` and `canJoinMeeting` read the series origin, which for a recurring
      // series is long past; judge the date actually shown instead.
      const shown: Meeting = occurrence ? meeting : { ...meeting, start_time: startTime };
      // With no occurrence list at all, the shown date can still be a cancelled one.
      if (!occurrence && meeting.cancelled_occurrences?.some((id) => isSameOccurrenceId(resolveShownOccurrenceId(shown), id))) return [];
      if (hasMeetingEnded(shown, occurrence ?? undefined)) return [];
      const blocked = meeting.restricted === true && meeting.invited !== true;
      return [
        {
          id: meeting.id,
          // A renamed individual date carries its own title.
          title: occurrence?.title || meeting.title,
          startTime,
          joinable: !blocked && canJoinMeeting(shown, occurrence),
          password: meeting.password || null,
        },
      ];
    })
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    .slice(0, limit);
}

/**
 * The formation page's recent past meetings, most recent first. A meeting that has not ended yet (the past-meeting index can
 * already hold one that is under way; a record with no duration counts as zero minutes) is left out, as the upcoming list is where it shows. Ordered with `sortPastMeetingsDescending` because the
 * indexed past-meeting record can carry only `start_time` (no `scheduled_start_time`). A recording link appears only
 * when a viewable, non-deleted recording with a share URL exists.
 */
export function buildFormationPastMeetings(meetings: PastMeeting[], limit: number): FormationPastMeetingRow[] {
  return sortPastMeetingsDescending(meetings)
    .flatMap((meeting): FormationPastMeetingRow[] => {
      const startTime = meeting.scheduled_start_time || meeting.start_time;
      const id = meeting.meeting_and_occurrence_id || meeting.id;
      if (!startTime || !id || !hasMeetingEnded({ ...meeting, start_time: startTime, duration: Number.isFinite(meeting.duration) ? meeting.duration : 0 }))
        return [];
      const hasRecording = meeting.has_recording === true && meeting.recording_deleted !== true && !!meeting.recording_share_url;
      return [{ id, title: meeting.title, startTime, recordingUrl: hasRecording ? (meeting.recording_share_url ?? null) : null }];
    })
    .slice(0, limit);
}

/** The project's mailing lists as card rows, in the order the read returned them. */
export function buildFormationMailingLists(lists: GroupsIOMailingList[]): FormationMailingListRow[] {
  return lists.map((list) => {
    const domain = list.domain || list.service?.domain;
    return {
      uid: list.uid,
      title: list.title || list.group_name,
      address: domain ? `${list.group_name}@${domain}` : list.group_name,
      subscriberCount: list.subscriber_count ?? 0,
      subscribersLabel: FORMATION_DETAIL_COPY.mailingLists.subscribers(list.subscriber_count ?? 0),
    };
  });
}
