// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EnrichedPastMeetingParticipant,
  Meeting,
  MeetingHostCandidate,
  PastMeeting,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastParticipantFilters,
} from '../interfaces';
import { getPersonCompanyName } from './invitation.utils';
import { firstValidTimestampMs } from './iso-timestamp.utils';

// scheduled_start_time can be absent or a Go zero-date depending on the row's source — fall back to
// start_time. (For rows sourced from the v1_past_meeting query-service index specifically,
// scheduled_start_time is verified always absent, never just zero-dated — see the "Meetings"
// paragraph in apps/lfx-one/src/server/services/committee-activity.service.ts's fetchSize comment.
// This function is shared across callers beyond that one leg, so it stays defensive here rather
// than assuming every caller's data shares that same guarantee.)
export function getPastMeetingStartTimeMs(meeting: Pick<PastMeeting, 'scheduled_start_time' | 'start_time'>): number | null {
  return firstValidTimestampMs(meeting.scheduled_start_time, meeting.start_time);
}

// Largest recording session (by total_size) is canonical; a recording "exists" only if that
// session has a shareable URL. Single source of truth for recording availability.
export function getLargestSessionShareUrl(recording: PastMeetingRecording | null): string | null {
  if (!recording?.sessions?.length) {
    return null;
  }
  const largest = recording.sessions.reduce((a, b) => (b.total_size > a.total_size ? b : a));
  return largest.share_url || null;
}

// Past-meeting sub-resources are keyed by meeting_and_occurrence_id; project-scoped lists may
// still expose a distinct id while Me-lens rows normalize id to the composite value.
export function getPastMeetingResourceId(meeting: Pick<PastMeeting, 'id' | 'meeting_and_occurrence_id'>): string {
  return meeting.meeting_and_occurrence_id ?? meeting.id;
}

/** The host participants projected to the fields "Organized by" and the organizer chip read; every past `roster_hosts` is built here (#6979). */
export function toPastMeetingHosts(participants: readonly PastMeetingParticipant[]): MeetingHostCandidate[] {
  return participants
    .filter((participant) => participant.host)
    .map((participant) => ({
      first_name: participant.first_name,
      last_name: participant.last_name,
      username: participant.username,
      email: participant.email,
      avatar_url: participant.avatar_url,
      host: true,
    }));
}

/** Past-meeting list rows carry scheduled_start_time and/or past-only identity fields. */
export function isPastMeetingCalendarRow(meeting: Meeting | PastMeeting): meeting is PastMeeting {
  const row = meeting as PastMeeting;
  if (typeof row.scheduled_start_time === 'string') {
    return true;
  }
  if (row.meeting_and_occurrence_id) {
    return true;
  }
  if ('meeting_id' in meeting && typeof row.meeting_id === 'string' && row.meeting_id) {
    return true;
  }
  return false;
}

/**
 * Filters past-meeting participants by search, attendance, invitation, and committee group.
 *
 * The past-meeting guest list reuses the upcoming-registrant filter UI, but past
 * participants carry different fields: they have no RSVP response, only attendance
 * (`is_attended`) and invitation (`is_invited`) flags, plus the committee UIDs attached
 * during enrichment (`committee_uids`). This mirrors the upcoming `initFilteredRegistrants`
 * logic against those fields. Each criterion defaults to "all" when omitted, so a call with
 * no filters returns the full list. A participant on multiple committees matches the group
 * filter for any of them.
 *
 * @param participants - The (optionally enriched) past participants to filter.
 * @param filters - The active filter criteria; any omitted criterion is treated as `all`.
 * @returns The participants matching every active criterion, in input order.
 */
export function filterPastMeetingParticipants(
  participants: EnrichedPastMeetingParticipant[],
  filters: PastParticipantFilters = {}
): EnrichedPastMeetingParticipant[] {
  const query = (filters.search ?? '').toLowerCase().trim();
  const attendance = filters.attendance ?? 'all';
  const invitation = filters.invitation ?? 'all';
  const group = filters.group ?? 'all';

  return participants.filter((participant) => {
    const matchesSearch =
      !query ||
      !!participant.first_name?.toLowerCase().includes(query) ||
      !!participant.last_name?.toLowerCase().includes(query) ||
      !!participant.email?.toLowerCase().includes(query) ||
      !!getPersonCompanyName(participant.org_name)?.toLowerCase().includes(query);

    let matchesAttendance = true;
    if (attendance === 'attended') {
      matchesAttendance = participant.is_attended === true;
    } else if (attendance === 'absent') {
      matchesAttendance = participant.is_attended === false;
    }

    let matchesInvitation = true;
    if (invitation === 'invited') {
      matchesInvitation = participant.is_invited === true;
    } else if (invitation === 'uninvited') {
      matchesInvitation = participant.is_invited === false;
    }

    const matchesGroup = group === 'all' || (participant.committee_uids?.includes(group) ?? false);

    return matchesSearch && matchesAttendance && matchesInvitation && matchesGroup;
  });
}

/** Photo URL per transcript speaker, keyed by both the participant's full name and their Zoom name. */
export function getTranscriptSpeakerPhotos(participants: PastMeetingParticipant[]): Map<string, string> {
  const photos = new Map<string, string>();
  for (const participant of participants) {
    if (!participant.avatar_url) continue;
    for (const name of [`${participant.first_name ?? ''} ${participant.last_name ?? ''}`, participant.zoom_user_name]) {
      const key = toSpeakerKey(name);
      if (key && !photos.has(key)) photos.set(key, participant.avatar_url);
    }
  }
  return photos;
}

/** The photo for a transcript speaker, or `''` when no participant with a photo carries that name. */
export function getTranscriptSpeakerPhoto(photos: Map<string, string>, speaker: string): string {
  return photos.get(toSpeakerKey(speaker)) ?? '';
}

function toSpeakerKey(name: string | undefined): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * A past meeting with the series settings its record omits filled in from the live meeting.
 * @description The upstream past-meeting converter drops recurrence, AI-summary and YouTube-upload
 * settings, so a past record alone reads as "never configured". The live meeting (looked up by the past
 * meeting's `meeting_id`) keeps them. A value the past record does carry always wins; only absent
 * (`undefined`/`null`) ones are taken from `live`. Returns `past` unchanged when there is no live meeting.
 */
export function withLiveMeetingSettings(past: PastMeeting, live: Meeting | null | undefined): PastMeeting {
  if (!live) {
    return past;
  }

  return {
    ...past,
    recurrence: past.recurrence ?? live.recurrence,
    recording_enabled: past.recording_enabled ?? live.recording_enabled,
    youtube_upload_enabled: past.youtube_upload_enabled ?? live.youtube_upload_enabled,
    ai_summary_enabled: past.ai_summary_enabled ?? live.ai_summary_enabled,
    require_ai_summary_approval: past.require_ai_summary_approval ?? live.require_ai_summary_approval,
  };
}
