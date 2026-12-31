// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_EARLY_JOIN_TIME, MEETING_DETAILS_FEATURES } from '../constants';
import { MeetingVisibility } from '../enums';
import type {
  Meeting,
  MeetingDetailsArtifacts,
  MeetingDetailsFeature,
  MeetingDetailsOccurrenceOption,
  MeetingDetailsOccurrenceOptions,
  MeetingDetailsOrganizer,
  MeetingDetailsState,
  MeetingHostCandidate,
  MeetingOccurrence,
  MeetingUserInfo,
  OccurrenceNavItem,
} from '../interfaces';
import { getTimezoneAbbreviation } from './date-time.utils';
import { isMeetingAttendeeListShared } from './meeting-attendee-lock.utils';
import { getMeetingRecurrenceLabel } from './meeting-list.utils';
import {
  buildMeetingOrganizerMailto,
  buildRecurrenceSummary,
  collectMeetingOrganizers,
  convertRecurrenceToPattern,
  getMeetingOrganizerDisplayName,
  MEETING_END_BUFFER_MS,
  normalizeUsername,
  resolveOccurrenceRecurrence,
} from './meeting.utils';

const MINUTE_MS = 60_000;

/**
 * Where a date stands for the meeting details drawer: before its join window (`far`), inside it before the start (`soon`),
 * under way until the end-of-meeting buffer runs out (`live`), or over (`ended`). A past meeting is always `ended`.
 */
export function getMeetingDetailsState(
  start: string,
  durationMinutes: number,
  now: Date,
  options: { past?: boolean; earlyJoinMinutes?: number } = {}
): MeetingDetailsState {
  const startMs = Date.parse(start);
  if (options.past || Number.isNaN(startMs)) return options.past ? 'ended' : 'far';
  const nowMs = now.getTime();
  if (nowMs < startMs - (options.earlyJoinMinutes ?? DEFAULT_EARLY_JOIN_TIME) * MINUTE_MS) return 'far';
  if (nowMs < startMs) return 'soon';
  // Live through the post-meeting buffer, as long as the list keeps the date and Join stays open.
  return nowMs <= startMs + durationMinutes * MINUTE_MS + MEETING_END_BUFFER_MS ? 'live' : 'ended';
}

/**
 * Whether the viewer may see the meeting's guests, or its participants once it ended.
 * @description Organizers always can; an invitee only when the guest list is shared, which Board meetings never are (a
 * restricted meeting shares once its organizer opts in). The same rule `GET /api/meetings/:uid/my-meeting-registrants` applies, and the meeting page uses it for past meetings too.
 */
export function canViewMeetingGuests(
  meeting: Pick<Meeting, 'meeting_type' | 'restricted' | 'show_meeting_attendees'>,
  options: { organizer: boolean; invited: boolean }
): boolean {
  return options.organizer || (options.invited && isMeetingAttendeeListShared(meeting));
}

/**
 * Whether the viewer may see the meeting's agenda and materials: a public meeting that is not restricted, or a viewer
 * who organizes it or is a member of it. The meeting page reads the same rule from the `full_access` flag of its response.
 */
export function hasMeetingFullAccess(meeting: Pick<Meeting, 'visibility' | 'restricted'>, options: { organizer: boolean; member: boolean }): boolean {
  return (meeting.visibility === MeetingVisibility.PUBLIC && !meeting.restricted) || options.organizer || options.member;
}

/**
 * Feature badges in display order. Before the meeting they follow its settings, and AI Summary never shows. Once it has
 * ended, Recording, Transcripts and AI Summary show only when that artifact exists.
 */
export function getMeetingDetailsFeatures(
  meeting: Pick<Meeting, 'recording_enabled' | 'transcript_enabled' | 'youtube_upload_enabled'>,
  artifacts: MeetingDetailsArtifacts | null
): MeetingDetailsFeature[] {
  return MEETING_DETAILS_FEATURES.filter((feature) => {
    switch (feature.setting) {
      case 'recording_enabled':
        return artifacts ? artifacts.recording : meeting.recording_enabled === true;
      case 'transcript_enabled':
        return artifacts ? artifacts.transcript : meeting.transcript_enabled === true;
      case 'ai_summary_enabled':
        return !!artifacts && artifacts.summary;
      default:
        return meeting.youtube_upload_enabled === true;
    }
  });
}

/**
 * "Scheduled in America/New_York (EST) · 10:00 AM" when the meeting's own zone differs from the viewer's, else null.
 * @description The abbreviation and the time are the meeting zone's at `start`, so they follow daylight saving time.
 * The time matters because every other time on the page is in the viewer's zone: naming the zone alone left a
 * viewer to work out the meeting-local time themselves (PCC-1704).
 */
export function getMeetingScheduledZoneLabel(timeZone: string | null | undefined, start: string, viewerTimeZone: string): string | null {
  const zone = timeZone?.trim();
  if (!zone || zone === viewerTimeZone) return null;
  const abbreviation = getTimezoneAbbreviation(start, zone);
  const base = abbreviation ? `Scheduled in ${zone} (${abbreviation})` : `Scheduled in ${zone}`;
  const time = formatTimeInZone(start, zone);
  return time ? `${base} · ${time}` : base;
}

/** "9:00 PM" for `start` in `timeZone`, or '' when the date or the zone cannot be read. */
function formatTimeInZone(start: string, timeZone: string): string {
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(date);
  } catch {
    return '';
  }
}

/**
 * "Organized by" people: the owner (else the creator), then the hosts among `hosts` by name, then the other `organizers`
 * entries. The viewer is "You"; everyone else with a valid email gets a pre-filled `mailto:` about the meeting.
 */
export function getMeetingDetailsOrganizers(
  meeting: Pick<Meeting, 'created_by' | 'owner' | 'organizers'>,
  hosts: readonly MeetingHostCandidate[],
  viewerUsername: string | null,
  mailto: { meetingTitle: string; meetingDate: string; detailUrl: string | null }
): MeetingDetailsOrganizer[] {
  const viewer = normalizeUsername(viewerUsername);
  const people: MeetingUserInfo[] = [...collectMeetingOrganizers(meeting, hosts)];
  const seen = new Set(people.flatMap((person) => [normalizeUsername(person.username), normalizeUsername(person.email)]).filter(Boolean));
  for (const entry of meeting.organizers ?? []) {
    const key = normalizeUsername(entry);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    // Entries are usernames on read but emails on create; an email shows its local part but is never the viewer's username.
    const isEmail = key.includes('@');
    people.push(isEmail ? { name: key.split('@')[0], username: '', email: key } : { name: '', username: key, email: '' });
  }
  return people.map((person, index) => {
    const name = getMeetingOrganizerDisplayName(person);
    const isViewer = !!viewer && normalizeUsername(person.username) === viewer;
    return {
      key: `${normalizeUsername(person.username) || normalizeUsername(person.email) || name}#${index}`,
      label: isViewer ? 'You' : name,
      name,
      photo: person.profile_picture ?? '',
      mailto: isViewer ? null : buildMeetingOrganizerMailto({ email: person.email, ...mailto }),
    };
  });
}

/**
 * Shareable link to a meeting page, or null when `baseUrl` is not a valid URL.
 * @description Pass the past meeting record id and no passcode for a date that has ended; that page does not take one.
 */
export function getMeetingShareUrl(baseUrl: string, id: string, password?: string | null): string | null {
  let url: URL;
  try {
    url = new URL(`${baseUrl}/meetings/${encodeURIComponent(id)}`);
  } catch {
    return null;
  }
  if (password) url.searchParams.set('password', password);
  return url.toString();
}

/** Long date of the drawer's date block in the viewer's zone, e.g. "Thursday, Nov 5, 2026"; empty for an invalid start. */
export function formatMeetingDetailsDate(start: string, timeZone?: string): string {
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone }).format(date);
}

/** Time line under the long date: the start and the minutes, e.g. "9:00 AM · 60 min"; no zone, as it is the viewer's own. */
export function formatMeetingDetailsTime(start: string, durationMinutes: number, timeZone?: string): string {
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return '';
  return `${new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(date)} · ${durationMinutes} min`;
}

/**
 * Recurrence line of the drawer's date block, with the series' end, e.g. "Weekly on Thursday, until 12/31/2026".
 * @description The shown date's own rule wins over the series'. A rule with a single date reads "One-time meeting"; no rule gives null.
 */
export function getMeetingDetailsRecurrence(
  meeting: Pick<Meeting, 'recurrence' | 'start_time' | 'timezone'>,
  occurrence?: MeetingOccurrence | null
): string | null {
  const recurrence = resolveOccurrenceRecurrence(meeting, occurrence);
  if (!recurrence) return null;
  if (recurrence.end_times === 1) return 'One-time meeting';
  const end = buildRecurrenceSummary(convertRecurrenceToPattern(recurrence)).endDescription;
  return [getMeetingRecurrenceLabel(meeting, occurrence), end].filter(Boolean).join(', ') || null;
}

/** Index of the shown date in the occurrence timeline: the same start, else the first after it, else the last; -1 when empty. */
export function getMeetingDetailsOccurrenceIndex(timeline: MeetingOccurrence[], start: string): number {
  if (timeline.length === 0) return -1;
  const startMs = Date.parse(start);
  const same = timeline.findIndex((occurrence) => Date.parse(occurrence.start_time) === startMs);
  if (same >= 0) return same;
  const after = timeline.findIndex((occurrence) => Date.parse(occurrence.start_time) >= startMs);
  return after >= 0 ? after : timeline.length - 1;
}

/**
 * Dates of the drawer's occurrence menu.
 * @description Upcoming holds the timeline's dates that have not ended and the cancelled ones, in order, and marks the first
 * date that runs as `next`. Past holds the ended dates, newest first. A date ends 40 minutes after its scheduled end; one
 * without its own duration takes the series' `fallbackDuration`.
 */
export function getMeetingDetailsOccurrenceOptions(
  timeline: OccurrenceNavItem[],
  cancelled: MeetingOccurrence[],
  now: Date,
  fallbackDuration = 0
): MeetingDetailsOccurrenceOptions {
  const ended = (occurrence: MeetingOccurrence): boolean =>
    Date.parse(occurrence.start_time) + (occurrence.duration || fallbackDuration) * MINUTE_MS + MEETING_END_BUFFER_MS < now.getTime();
  const option = (occurrence: OccurrenceNavItem, isCancelled = false): MeetingDetailsOccurrenceOption => ({ occurrence, cancelled: isCancelled, next: false });
  const scheduled = new Set(timeline.map((occurrence) => Date.parse(occurrence.start_time)));

  const upcoming = [
    ...timeline.filter((occurrence) => !ended(occurrence)).map((occurrence) => option(occurrence)),
    ...cancelled.filter((occurrence) => !ended(occurrence) && !scheduled.has(Date.parse(occurrence.start_time))).map((occurrence) => option(occurrence, true)),
  ].sort((a, b) => Date.parse(a.occurrence.start_time) - Date.parse(b.occurrence.start_time));
  const next = upcoming.find((item) => !item.cancelled);
  if (next) next.next = true;

  const past = timeline
    .filter(ended)
    .map((occurrence) => option(occurrence))
    .reverse();
  return { upcoming, past };
}
