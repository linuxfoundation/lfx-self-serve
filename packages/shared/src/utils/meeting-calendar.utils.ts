// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BEHAVIORAL_CLASS_CALENDAR_COLORS, PUBLIC_CALENDAR_LEGEND } from '../constants/calendar-colors.constants';
import { RecurrenceType } from '../enums';
import {
  Meeting,
  MeetingCalendarGridEntry,
  MeetingOccurrence,
  MeetingOccurrenceRoute,
  MeetingOccurrenceSummary,
  MeetingRecurrence,
  PastMeeting,
  PublicCalendarItem,
  PublicCalendarMeeting,
  PublicCalendarModalFacts,
  PublicCalendarModalState,
} from '../interfaces';
import type {
  CalendarColor,
  CalendarLegendItem,
  MeetingCalendarClickProps,
  MeetingCalendarEventInput,
  PublicCalendarCommittee,
  PublicCalendarCommitteeContext,
} from '../interfaces/calendar.interface';
import { Vote } from '../interfaces/poll.interface';
import { Survey } from '../interfaces/survey.interface';

import { addMinutesToDate } from './date-time.utils';
import {
  buildMeetingOccurrenceRoute,
  hasMeetingEnded,
  isCalendarDeadlinePast,
  isMeetingOccurrenceCancelled,
  isOccurrencePast,
  isVoteCalendarEventPast,
  resolveMeetingCalendarColors,
  resolveSurveyCalendarColors,
  resolveUpcomingMeetingDurationMinutes,
  resolveVoteCalendarColors,
} from './meeting.utils';
import { getPastMeetingResourceId, getPastMeetingStartTimeMs, isPastMeetingCalendarRow } from './past-meeting.utils';

/**
 * Builds FullCalendar event inputs for a meeting or past-meeting row.
 * Shared by committee and dashboard calendar surfaces.
 *
 * @param contextProjectUid - The project whose calendar this is. A meeting from any other project
 *   (a sub-project rolled up into a foundation's calendar) gets its project name as a title prefix.
 */
export function meetingToCalendarEvents(meeting: Meeting | PastMeeting, contextProjectUid?: string): MeetingCalendarEventInput[] {
  const projectPrefix = getCalendarProjectPrefix(meeting, contextProjectUid);
  const occurrences = resolveMeetingOccurrences(meeting);
  if (occurrences.length > 0) {
    const events = occurrences.map((occ) => {
      const occurrenceDuration = occ.duration ?? meeting.duration;
      const isCancelled = isMeetingOccurrenceCancelled(occ, meeting.cancelled_occurrences);
      const isPast = !isCancelled && hasMeetingEnded(meeting, { ...occ, duration: occurrenceDuration });
      const colors = resolveMeetingCalendarColors(isCancelled, isPast);
      const classNames = ['meeting-event'];
      if (isCancelled) {
        classNames.push('cursor-default');
      } else if (isPast) {
        classNames.push('meeting-event-past');
      }
      return {
        id: `${meeting.id}-${occ.occurrence_id}`,
        title: projectPrefix + (occ.title || meeting.title),
        start: occ.start_time,
        end: addMinutesToDate(occ.start_time, occ.duration ?? meeting.duration).toISOString(),
        backgroundColor: colors.bg,
        borderColor: colors.border,
        textColor: colors.text,
        display: 'block',
        classNames,
        extendedProps: {
          type: 'meeting',
          meetingId: meeting.id,
          cancelled: isCancelled,
          password: meeting.password ?? undefined,
          startTime: occ.start_time,
          durationMinutes: occ.duration ?? meeting.duration,
        },
      };
    });
    const missingNextOccurrence = buildMissingNextOccurrenceEvent(meeting, events, projectPrefix);
    return missingNextOccurrence ? [...events, missingNextOccurrence] : events;
  }

  const pastRow = isPastMeetingCalendarRow(meeting);
  const startTimeMs = pastRow ? getPastMeetingStartTimeMs(meeting) : null;
  const startTime = startTimeMs !== null ? new Date(startTimeMs).toISOString() : (meeting.next_occurrence_start_time ?? meeting.start_time);
  const isPast = isOccurrencePast(startTime, meeting.duration);
  const colors = resolveMeetingCalendarColors(false, isPast);
  const pastResourceId = pastRow ? getPastMeetingResourceId(meeting) : undefined;
  const classNames = ['meeting-event'];
  if (isPast) {
    classNames.push('meeting-event-past');
  }

  return [
    {
      id: pastResourceId ?? meeting.id,
      title: projectPrefix + meeting.title,
      start: startTime,
      end: addMinutesToDate(startTime, meeting.duration).toISOString(),
      backgroundColor: colors.bg,
      borderColor: colors.border,
      textColor: colors.text,
      display: 'block',
      classNames,
      extendedProps: {
        type: 'meeting',
        meetingId: pastResourceId ?? meeting.id,
        pastMeetingResourceId: pastResourceId,
        password: meeting.password ?? undefined,
        startTime,
        durationMinutes: meeting.duration,
      },
    },
  ];
}

/**
 * The instant recurrence expansion starts from. A series' `start_time` is its original start, so it keeps the old time of
 * day after an "all following" edit moves the series; the meeting service's `next_occurrence_start_time` already has such
 * edits applied, so expansion anchors on it when present. The anchor sets the time of day and the cadence phase (day, week
 * or month the interval counts from); the rule itself is still the series' own.
 *
 * Series that stop after a set number of meetings keep `start_time`, because the remaining count is measured from the
 * original start. Known limit: if the next occurrence alone was rescheduled (not "all following"), its time, and for a
 * multi-interval or weekday-less series its day, is carried to the dates after it, since `updated_occurrences` is not
 * available here to tell the two apart.
 */
export function resolveRecurrenceExpansionStart(meeting: {
  start_time: string;
  next_occurrence_start_time?: string | null;
  recurrence?: Pick<MeetingRecurrence, 'end_times'> | null;
}): string {
  const next = meeting.next_occurrence_start_time;
  if (!next || meeting.recurrence?.end_times != null) return meeting.start_time;
  const nextMs = Date.parse(next);
  if (isNaN(nextMs) || nextMs < Date.parse(meeting.start_time)) return meeting.start_time;
  return next;
}

/**
 * Returns the occurrences to render for an internal/authenticated calendar row: the server-provided list
 * (plus any upcoming cancelled ids it omits, see {@link appendMissingCancelledOccurrences}) when available, or dates expanded from the recurrence rule when the query service omitted them
 * (LFXV2-2054) — the same fallback {@link resolvePublicMeetingOccurrences} applies on the public calendar.
 * Without it, a recurring series with an empty `occurrences` array falls through to the single-event
 * branch below and silently drops every occurrence but one. Past-meeting rows are never expanded — they
 * represent a single archived date.
 */
function resolveMeetingOccurrences(meeting: Meeting | PastMeeting): MeetingOccurrence[] {
  if (meeting.occurrences?.length) {
    if (isPastMeetingCalendarRow(meeting)) return meeting.occurrences;
    return appendMissingCancelledOccurrences(meeting.occurrences, meeting.cancelled_occurrences, meeting.duration);
  }
  if (isPastMeetingCalendarRow(meeting)) return [];
  if (!meeting.recurrence) return [];
  return expandRecurrenceDates(
    resolveRecurrenceExpansionStart(meeting),
    meeting.recurrence,
    meeting.duration,
    meeting.cancelled_occurrences,
    new Date(),
    meeting.timezone
  );
}

/**
 * Synthesizes a calendar event for the upstream-resolved `next_occurrence_start_time` when it falls on
 * a date the cached `occurrences` array doesn't cover.
 *
 * That array isn't guaranteed to carry every future occurrence (LFXV2-2054) — the same gap
 * {@link hasUpcomingOccurrenceEnded} already works around for the Upcoming list via this same field.
 * Without this, a series the list correctly shows as upcoming today renders no event at all on the
 * calendar, because `meetingToCalendarEvents` otherwise draws exclusively from `occurrences`.
 */
function buildMissingNextOccurrenceEvent(
  meeting: Meeting | PastMeeting,
  existingEvents: MeetingCalendarEventInput[],
  projectPrefix: string
): MeetingCalendarEventInput | null {
  const nextStart = meeting.next_occurrence_start_time;
  if (!nextStart) {
    return null;
  }
  const nextStartMs = Date.parse(nextStart);
  if (Number.isNaN(nextStartMs)) {
    return null;
  }
  const alreadyCovered = existingEvents.some((event) => typeof event.start === 'string' && Date.parse(event.start) === nextStartMs);
  if (alreadyCovered) {
    return null;
  }

  const duration = resolveUpcomingMeetingDurationMinutes(meeting);
  const isPast = isOccurrencePast(nextStart, duration);
  const colors = resolveMeetingCalendarColors(false, isPast);
  const classNames = ['meeting-event'];
  if (isPast) {
    classNames.push('meeting-event-past');
  }

  return {
    id: `${meeting.id}-next-occurrence`,
    title: projectPrefix + meeting.title,
    start: nextStart,
    end: addMinutesToDate(nextStart, duration).toISOString(),
    backgroundColor: colors.bg,
    borderColor: colors.border,
    textColor: colors.text,
    display: 'block',
    classNames,
    extendedProps: {
      type: 'meeting',
      meetingId: meeting.id,
      cancelled: false,
      password: meeting.password ?? undefined,
      startTime: nextStart,
      durationMinutes: duration,
    },
  };
}

/**
 * Resolves the committee a public calendar event should be attributed to, or undefined when the meeting
 * has no committee that the public group directory lists.
 *
 * A meeting can belong to several committees. The active `?committee=` filter wins when the meeting
 * carries it; otherwise the first publicly listed committee is used, so attribution stays stable
 * regardless of how many private committees the meeting is also tied to.
 */
export function resolvePublicCalendarCommittee(
  meeting: Pick<PublicCalendarMeeting, 'committee_uids'>,
  context?: PublicCalendarCommitteeContext
): PublicCalendarCommittee | undefined {
  const committeesByUid = context?.committeesByUid;
  if (!committeesByUid) {
    return undefined;
  }

  const uids = meeting.committee_uids ?? [];
  const activeUid = context?.activeCommitteeUid;
  if (activeUid && uids.includes(activeUid) && committeesByUid[activeUid]) {
    return committeesByUid[activeUid];
  }

  return uids.map((uid) => committeesByUid[uid]).find((committee) => !!committee);
}

/**
 * Committee tinting applies to live events only. Cancelled and past occurrences keep their existing
 * muted treatments, which carry more meaning to a reader than the group the meeting belongs to.
 */
function resolvePublicCalendarColors(committee: PublicCalendarCommittee | undefined, isCancelled: boolean, isPast: boolean): CalendarColor {
  if (isCancelled || isPast || !committee) {
    return resolveMeetingCalendarColors(isCancelled, isPast);
  }
  return BEHAVIORAL_CLASS_CALENDAR_COLORS[committee.behavioralClass];
}

/**
 * Suffixes the group name so the attribution is not conveyed by color alone (WCAG 1.4.1). Skipped while
 * a committee filter is applied, where every event shares one group and the suffix is pure repetition.
 */
function resolvePublicCalendarTitle(title: string, committee: PublicCalendarCommittee | undefined, context?: PublicCalendarCommitteeContext): string {
  if (!committee || context?.activeCommitteeUid) {
    return title;
  }
  return `${title} · ${committee.name}`;
}

/**
 * Builds FullCalendar event inputs for anonymous/public calendar surfaces.
 * Takes the credential-free `PublicCalendarMeeting` projection rather than a full `Meeting`, so no
 * meeting password can reach client event state, click-through URLs, browser history, or referrers —
 * defense in depth behind the server-side allowlist on `GET /public/api/projects/:id/meetings`.
 *
 * `context` adds committee attribution — a color and a name suffix. Omit it and events render with the
 * default meeting palette and bare titles.
 */
export function publicMeetingToCalendarEvents(meeting: PublicCalendarMeeting, context?: PublicCalendarCommitteeContext): MeetingCalendarEventInput[] {
  const committee = resolvePublicCalendarCommittee(meeting, context);
  const title = resolvePublicCalendarTitle(meeting.title, committee, context);

  const occurrences = resolvePublicMeetingOccurrences(meeting);
  if (occurrences.length > 0) {
    return occurrences.map((occ) => {
      // `duration` is typed required, but indexed occurrences omit it when there is no per-occurrence
      // override — same fallback the sibling mapper applies. Without it `isOccurrencePast` computes
      // NaN (never past) and `addMinutesToDate` quietly substitutes 60 minutes.
      const occurrenceDuration = occ.duration ?? meeting.duration;
      const isCancelled = isMeetingOccurrenceCancelled(occ, meeting.cancelled_occurrences);
      const isPast = !isCancelled && isOccurrencePast(occ.start_time, occurrenceDuration);
      const colors = resolvePublicCalendarColors(committee, isCancelled, isPast);
      const classNames = ['meeting-event'];
      if (isCancelled) {
        classNames.push('cursor-default');
      } else if (isPast) {
        classNames.push('meeting-event-past');
      }
      return {
        id: `${meeting.id}-${occ.occurrence_id}`,
        title,
        start: occ.start_time,
        end: addMinutesToDate(occ.start_time, occurrenceDuration).toISOString(),
        backgroundColor: colors.bg,
        borderColor: colors.border,
        textColor: colors.text,
        display: 'block',
        classNames,
        extendedProps: {
          type: 'meeting',
          meetingId: meeting.id,
          cancelled: isCancelled,
          startTime: occ.start_time,
          durationMinutes: occurrenceDuration,
        },
      };
    });
  }

  const startTime = meeting.scheduled_start_time ?? meeting.start_time;
  const isPast = isOccurrencePast(startTime, meeting.duration);
  const colors = resolvePublicCalendarColors(committee, false, isPast);
  const resourceId = meeting.meeting_and_occurrence_id ?? meeting.id;
  const classNames = ['meeting-event'];
  if (isPast) {
    classNames.push('meeting-event-past');
  }

  return [
    {
      id: resourceId,
      title,
      start: startTime,
      end: addMinutesToDate(startTime, meeting.duration).toISOString(),
      backgroundColor: colors.bg,
      borderColor: colors.border,
      textColor: colors.text,
      display: 'block',
      classNames,
      extendedProps: {
        type: 'meeting',
        meetingId: resourceId,
        pastMeetingResourceId: meeting.meeting_and_occurrence_id,
        startTime,
        durationMinutes: meeting.duration,
      },
    },
  ];
}

/**
 * A public feed meeting's dates as calendar grid entries, keyed like `publicMeetingToCalendarEvents` ids; cancelled
 * occurrences are left out.
 */
export function publicMeetingToCalendarGridEntries(meeting: PublicCalendarMeeting, now = new Date()): MeetingCalendarGridEntry[] {
  const entry = (key: string, startTime: string, durationMinutes: number): MeetingCalendarGridEntry => ({
    key,
    title: meeting.title,
    type: meeting.meeting_type,
    startTime,
    durationMinutes,
    past: isOccurrencePast(startTime, durationMinutes, now),
  });
  const occurrences = resolvePublicMeetingOccurrences(meeting, now);
  if (occurrences.length) {
    return occurrences
      .filter((occ) => !isMeetingOccurrenceCancelled(occ, meeting.cancelled_occurrences))
      .map((occ) => entry(`${meeting.id}-${occ.occurrence_id}`, occ.start_time, occ.duration ?? meeting.duration));
  }
  return [entry(meeting.meeting_and_occurrence_id ?? meeting.id, meeting.scheduled_start_time ?? meeting.start_time, meeting.duration)];
}

/**
 * Every date of a public feed as calendar items, soonest first. A date just ended can come both from its live series and
 * as an archived row, so it is kept once, as the archived row — but only once that row's occurrence has actually ended
 * (`entry.past`): the archived row is created as soon as Zoom's meeting.started webhook fires, so a still-in-progress
 * meeting can have one too, and it must not win over the live row while the meeting is still going.
 */
export function toPublicCalendarItems(meetings: readonly PublicCalendarMeeting[], now = new Date()): PublicCalendarItem[] {
  const items = new Map<string, PublicCalendarItem>();
  for (const meeting of meetings) {
    for (const entry of publicMeetingToCalendarGridEntries(meeting, now)) {
      const date = `${meeting.id}|${Date.parse(entry.startTime)}`;
      if (!items.has(date) || (meeting.meeting_and_occurrence_id && entry.past)) items.set(date, { meeting, entry });
    }
  }
  return [...items.values()].sort((a, b) => Date.parse(a.entry.startTime) - Date.parse(b.entry.startTime));
}

/**
 * FullCalendar event inputs for an entire public feed, deduped the same way as `toPublicCalendarItems`: a date just
 * ended can come both from its live series and as an archived row, so only the archived row's event survives once that
 * row's occurrence has actually ended (the `meeting-event-past` class) — otherwise an in-progress meeting's archived row
 * (created at Zoom's meeting.started webhook, before the meeting ends) would win and strand the event on the past-meeting
 * page instead of the live join route.
 */
export function toPublicCalendarEvents(meetings: readonly PublicCalendarMeeting[], context?: PublicCalendarCommitteeContext): MeetingCalendarEventInput[] {
  const events = new Map<string, MeetingCalendarEventInput>();
  for (const meeting of meetings) {
    for (const event of publicMeetingToCalendarEvents(meeting, context)) {
      const date = `${meeting.id}|${Date.parse(event.start)}`;
      if (!events.has(date) || (meeting.meeting_and_occurrence_id && event.classNames?.includes('meeting-event-past'))) events.set(date, event);
    }
  }
  return [...events.values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

/**
 * An .ics file with every date of a public meeting's series, cancelled ones left out, keyed like the project calendar feed.
 * shortcut: a browser copy of the server ics.helper events, folding by characters, not octets. revisit: when ics.helper moves to shared.
 */
export function buildPublicMeetingIcs(meeting: PublicCalendarMeeting, now = new Date()): string {
  const stamp = (iso: string): string => new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const summary = meeting.title
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/[;,]/g, (char) => `\\${char}`)
    .replace(/\r\n|\r|\n/g, '\\n');
  const fold = (line: string): string => line.match(/[\s\S]{1,74}/gu)?.join('\r\n ') ?? line;
  const events = publicMeetingToCalendarGridEntries(meeting, now).flatMap((entry) => [
    'BEGIN:VEVENT',
    `UID:${entry.key}@lfx.linuxfoundation.org`,
    `DTSTAMP:${stamp(now.toISOString())}`,
    `DTSTART:${stamp(entry.startTime)}`,
    `DTEND:${stamp(addMinutesToDate(entry.startTime, entry.durationMinutes).toISOString())}`,
    'SEQUENCE:0',
    fold(`SUMMARY:${summary}`),
    fold(`DESCRIPTION:${summary}`),
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LFX//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR'].join('\r\n');
}

/** The badge, note and actions of the public calendar meeting modal for what is known about the viewer and the date. */
export function resolvePublicCalendarModalState(facts: PublicCalendarModalFacts): PublicCalendarModalState {
  const { signedIn, failed, past, live, restricted, invited, recording, summary, access } = facts;
  if (failed) {
    const note = { text: "We couldn't load your details for this meeting. Try again in a moment.", warning: true };
    if (past) return { badge: { label: 'Ended', tone: 'neutral', variant: 'outline' }, note, actions: [] };
    // Joining or saving a public meeting doesn't depend on the viewer; registering and invite-only access do.
    return { badge: null, note, actions: restricted ? [] : [live ? 'join' : 'add-to-calendar'] };
  }
  if (past && signedIn && !access) {
    const text = "Only the meeting's invited guests can see its recording and summary.";
    return { badge: { label: 'Ended', tone: 'neutral', variant: 'outline' }, note: { text, warning: true }, actions: [] };
  }
  if (past) {
    const actions: PublicCalendarModalState['actions'] = [];
    if (summary) actions.push(signedIn ? 'view-summary' : 'sign-in-summary');
    if (recording) actions.push(signedIn ? 'watch-recording' : 'sign-in-watch');
    const note = actions.length ? null : { text: 'No recording or summary was published for this meeting.', warning: false };
    return { badge: { label: 'Ended', tone: 'neutral', variant: 'outline' }, note, actions };
  }
  const inviteOnly = { label: 'Invite only', tone: 'danger', variant: 'subtle' } as const;
  if (restricted && !signedIn) {
    return { badge: inviteOnly, note: { text: "Only invited guests can join. Sign in to check if you're invited.", warning: false }, actions: ['sign-in'] };
  }
  if (restricted && invited) {
    return { badge: { label: "You're invited", tone: 'success', variant: 'subtle' }, note: null, actions: [live ? 'join' : 'add-to-calendar'] };
  }
  if (restricted) {
    const text = 'Only invited guests can join this meeting. Contact the organizers if you think you should be invited.';
    return { badge: inviteOnly, note: { text, warning: true }, actions: [] };
  }
  if (live) return { badge: null, note: null, actions: ['join'] };
  if (!signedIn) return { badge: null, note: null, actions: ['add-to-calendar', 'sign-in-register'] };
  if (invited) {
    const text = "You'll get the join link by email before the meeting starts.";
    return { badge: { label: 'Registered', tone: 'success', variant: 'subtle' }, note: { text, warning: false }, actions: ['add-to-calendar'] };
  }
  return { badge: null, note: null, actions: ['add-to-calendar', 'register'] };
}

/**
 * Legend for a set of public calendar events, restricted to the colors those events actually use.
 *
 * Derived from the resolved events rather than from the meetings' committee associations because the
 * cancelled and past treatments override the group tint: a feed of only finished oversight meetings
 * resolves entirely to the past color, and an association-derived legend would advertise a green
 * "Oversight" swatch that is painted nowhere — worse than showing no legend at all, since the legend is
 * what carries the color key for readers who cannot rely on hue (WCAG 1.4.1).
 *
 * Scoped to the events passed in, which callers supply as the whole loaded feed rather than the visible
 * date range — so a swatch can still describe an event in a month the reader has not scrolled to. That
 * narrows the mismatch above rather than eliminating it; closing it entirely would mean feeding this the
 * viewport range from FullCalendar's `datesSet`.
 */
export function resolvePublicCalendarLegend(events: Pick<MeetingCalendarEventInput, 'backgroundColor'>[]): CalendarLegendItem[] {
  const colorsInUse = new Set(events.map((event) => event.backgroundColor));
  return PUBLIC_CALENDAR_LEGEND.filter((entry) => colorsInUse.has(entry.color));
}

/**
 * Resolves the router target for a meeting calendar click, or null when the event is inert.
 */
export function resolveMeetingCalendarClickRoute(props: MeetingCalendarClickProps, eventStart?: Date | null): MeetingOccurrenceRoute | null {
  if (props.cancelled || props.type !== 'meeting' || !props.meetingId) {
    return null;
  }

  const startTime = props.startTime ?? eventStart?.toISOString();
  if (!startTime) {
    return {
      path: ['/meetings', props.meetingId],
      queryParams: props.password ? { password: props.password } : undefined,
    };
  }

  return buildMeetingOccurrenceRoute(props.meetingId, startTime, props.durationMinutes ?? 0, {
    password: props.password,
    pastMeetingResourceId: props.pastMeetingResourceId,
  });
}

/** Returns true when a survey cutoff event should render with past calendar styling. */
export function isSurveyCalendarEventPast(survey: Pick<Survey, 'survey_cutoff_date'>, now = new Date()): boolean {
  return isCalendarDeadlinePast(survey.survey_cutoff_date, now);
}

/** Builds a FullCalendar event input for a committee vote deadline. */
export function voteToCalendarEvent(vote: Pick<Vote, 'uid' | 'name' | 'end_time' | 'status' | 'early_end_time'>): MeetingCalendarEventInput {
  const isPast = isVoteCalendarEventPast(vote);
  const colors = resolveVoteCalendarColors(isPast);
  const classNames = ['vote-event', 'cursor-default'];
  if (isPast) {
    classNames.push('vote-event-past');
  }

  return {
    id: `vote-${vote.uid}`,
    title: `Vote closes: ${vote.name}`,
    start: vote.end_time,
    allDay: true,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    textColor: colors.text,
    classNames,
    extendedProps: { type: 'vote', voteId: vote.uid },
  };
}

/** Builds a FullCalendar event input for a committee survey cutoff. */
export function surveyToCalendarEvent(
  survey: Pick<Survey, 'uid' | 'survey_title' | 'survey_cutoff_date'> & { survey_cutoff_date: string }
): MeetingCalendarEventInput {
  const isPast = isSurveyCalendarEventPast(survey);
  const colors = resolveSurveyCalendarColors(isPast);
  const classNames = ['survey-event', 'cursor-default'];
  if (isPast) {
    classNames.push('survey-event-past');
  }

  return {
    id: `survey-${survey.uid}`,
    title: `Survey: ${survey.survey_title}`,
    start: survey.survey_cutoff_date,
    allDay: true,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    textColor: colors.text,
    classNames,
    extendedProps: { type: 'survey', surveyId: survey.uid },
  };
}

/** `"<project> · "` for a meeting outside the calendar's own project, else an empty string. */
function getCalendarProjectPrefix(meeting: Pick<Meeting, 'project_uid' | 'project_name'>, contextProjectUid?: string): string {
  const projectName = meeting.project_name?.trim();
  if (!contextProjectUid || !projectName || meeting.project_uid === contextProjectUid) return '';
  return `${projectName} · `;
}

/**
 * Returns the occurrences to render for a public calendar meeting: the server-provided list (plus any upcoming cancelled
 * ids it omits, see {@link appendMissingCancelledOccurrences}) when available, or dates expanded from the recurrence rule when the query service omitted them. Past-meeting rows
 * (which carry `meeting_and_occurrence_id`) are never expanded — they represent a single archived date.
 *
 * Expansion works from {@link resolveRecurrenceExpansionStart} (the next occurrence when usable, else the series `start_time`),
 * which can still drift from the times of the real occurrences (e.g. a `start_time` fallback, or a rescheduled date), so a
 * cancelled occurrence id may not equal any expanded date's id. Upcoming cancelled ids are therefore
 * emitted as cancelled occurrences in their own right, and any expanded date on the same local day is dropped, so a
 * cancelled date never also renders as a live event at the drifted time.
 */
function resolvePublicMeetingOccurrences(meeting: PublicCalendarMeeting, now = new Date()): MeetingOccurrenceSummary[] {
  if (meeting.occurrences?.length) {
    if (meeting.meeting_and_occurrence_id) return meeting.occurrences;
    return appendMissingCancelledOccurrences(meeting.occurrences, meeting.cancelled_occurrences, meeting.duration, now);
  }
  if (meeting.meeting_and_occurrence_id) return [];
  if (!meeting.recurrence) return [];

  const expanded = expandRecurrenceDates(
    resolveRecurrenceExpansionStart(meeting),
    meeting.recurrence,
    meeting.duration,
    meeting.cancelled_occurrences,
    now,
    meeting.timezone
  );
  const cancelledDates = parseCancelledOccurrenceDates(meeting.cancelled_occurrences);
  if (!cancelledDates.length) return expanded;

  // Days of every cancelled id, past ones included: a drifted expanded date can still be upcoming on a day whose
  // cancelled occurrence has already started.
  const dayOf = (iso: string | Date): string => getLocalDayKey(new Date(iso), meeting.timezone);
  const cancelledDays = new Set(cancelledDates.map(dayOf));
  const kept = expanded.filter((occ) => !cancelledDays.has(dayOf(occ.start_time)));
  const droppedDays = new Set(expanded.filter((occ) => cancelledDays.has(dayOf(occ.start_time))).map((occ) => dayOf(occ.start_time)));

  // A cancelled id is emitted when upcoming, or when it replaces an expanded date dropped from its day. The second case
  // keeps a series whose last date was cancelled non-empty, so callers do not fall back to the live series start.
  const cancelled = cancelledDates.filter((date) => date >= now || droppedDays.has(dayOf(date))).map((date) => toCancelledOccurrence(date, meeting.duration));
  return [...kept, ...cancelled].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
}

/**
 * Adds an upcoming cancelled occurrence to a server-provided list that omits it, so it renders as a cancelled event.
 *
 * The indexed `occurrences` list is not guaranteed to carry cancelled dates: a series can list only the dates from its
 * next live occurrence on, leaving its cancelled ids in `cancelled_occurrences` alone. Cancelled ids are drawn only when
 * they are in the list, so such a date would otherwise vanish from the calendar. An id already in the list (or already
 * at the same instant) is left as it is, and past cancelled ids are not added.
 */
function appendMissingCancelledOccurrences<T extends MeetingOccurrenceSummary>(
  occurrences: T[],
  cancelledOccurrences: string[] | undefined,
  duration: number,
  now = new Date()
): Array<T | MeetingOccurrenceSummary> {
  const knownIds = new Set(occurrences.map((occ) => occ.occurrence_id));
  const knownStarts = new Set(occurrences.map((occ) => Date.parse(occ.start_time)));
  const missing = parseCancelledOccurrenceDates(cancelledOccurrences)
    .filter((date) => {
      if (date < now || knownIds.has(String(Math.floor(date.getTime() / 1000))) || knownStarts.has(date.getTime())) return false;
      knownStarts.add(date.getTime());
      return true;
    })
    .map((date) => toCancelledOccurrence(date, duration));
  if (!missing.length) return occurrences;
  return [...occurrences, ...missing].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
}

/** A cancelled occurrence at `date`, with the Zoom-convention id (Unix seconds) the series' `cancelled_occurrences` use. */
function toCancelledOccurrence(date: Date, duration: number): MeetingOccurrenceSummary {
  return { occurrence_id: String(Math.floor(date.getTime() / 1000)), start_time: date.toISOString(), duration, status: 'cancel' };
}

/** Cancelled occurrence ids (Unix seconds, the Zoom convention) as valid dates; unparseable ids are skipped. */
function parseCancelledOccurrenceDates(cancelledOccurrences?: string[]): Date[] {
  return (cancelledOccurrences ?? []).flatMap((id) => {
    const seconds = Number(id);
    if (!id || !Number.isFinite(seconds)) return [];
    const date = new Date(seconds * 1000);
    return isNaN(date.getTime()) ? [] : [date];
  });
}

/** `year-month-day` (month 0-based) of a date in the given timezone, falling back to UTC when the timezone is missing or invalid. */
function getLocalDayKey(date: Date, timezone?: string): string {
  let parts: LocalParts;
  try {
    parts = getLocalParts(date, timezone || 'UTC');
  } catch {
    parts = getLocalParts(date, 'UTC');
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// ============================================================================
// Recurrence Expansion
// ============================================================================

const RECURRENCE_EXPANSION_HORIZON_MS = 6 * 30 * 24 * 60 * 60 * 1000;

const WEEKDAY_MAP: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

interface LocalParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

function getLocalParts(date: Date, timezone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
    timeZone: timezone,
  }).formatToParts(date);
  const val = (type: string): string => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    year: parseInt(val('year'), 10),
    month: parseInt(val('month'), 10) - 1,
    day: parseInt(val('day'), 10),
    weekday: WEEKDAY_MAP[val('weekday')] ?? 0,
    hour: parseInt(val('hour'), 10),
    minute: parseInt(val('minute'), 10),
    second: parseInt(val('second'), 10),
  };
}

function localToUtc(year: number, month: number, day: number, hour: number, minute: number, second: number, timezone: string): Date {
  const target = Date.UTC(year, month, day, hour, minute, second);
  const guess = new Date(target);
  const local = getLocalParts(guess, timezone);
  const localMs = Date.UTC(local.year, local.month, local.day, local.hour, local.minute, local.second);
  const result = new Date(target + (target - localMs));
  const check = getLocalParts(result, timezone);
  const checkMs = Date.UTC(check.year, check.month, check.day, check.hour, check.minute, check.second);
  if (checkMs !== target) return new Date(result.getTime() + (target - checkMs));
  return result;
}

/**
 * Generates future occurrence dates by expanding a recurrence rule.
 *
 * The query service sometimes returns recurring meetings without their `occurrences` array populated,
 * so both the public calendar and the project lens calendar fall back to the original series `start_time`
 * (which can be years in the past) and show no future dates. This function fills that gap by computing
 * occurrence dates from the recurrence rule itself.
 *
 * Generated occurrence ids follow the Zoom convention: 10-digit Unix seconds of the start time.
 */
export function expandRecurrenceDates(
  seriesStart: string,
  recurrence: MeetingRecurrence,
  duration: number,
  cancelledOccurrences?: string[],
  now = new Date(),
  timezone = 'UTC'
): MeetingOccurrenceSummary[] {
  const start = new Date(seriesStart);
  if (isNaN(start.getTime())) return [];
  if (!recurrence.repeat_interval || recurrence.repeat_interval < 1 || !Number.isFinite(recurrence.repeat_interval)) return [];

  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
  } catch {
    timezone = 'UTC';
  }

  const endByDate = recurrence.end_date_time ? new Date(recurrence.end_date_time) : null;
  const horizon = new Date(now.getTime() + RECURRENCE_EXPANSION_HORIZON_MS);
  const effectiveEnd = endByDate && endByDate < horizon ? endByDate : horizon;

  const cancelled = new Set(cancelledOccurrences ?? []);
  let dates: Date[];

  // An occurrence that started up to `duration` minutes ago may still be in progress — keep it
  // visible until it ends rather than cutting it off the moment it starts (#7331).
  const lowerBound = new Date(now.getTime() - duration * 60 * 1000);

  switch (recurrence.type) {
    case RecurrenceType.DAILY:
      dates = expandDailyDates(start, recurrence.repeat_interval, lowerBound, effectiveEnd, timezone);
      break;
    case RecurrenceType.WEEKLY:
      dates = expandWeeklyDates(start, recurrence.repeat_interval, recurrence.weekly_days, lowerBound, effectiveEnd, timezone);
      break;
    case RecurrenceType.MONTHLY:
      dates = expandMonthlyDates(start, recurrence, lowerBound, effectiveEnd, timezone);
      break;
    default:
      return [];
  }

  if (recurrence.end_times != null) {
    const pastCount = countOccurrencesBefore(start, recurrence, lowerBound, timezone);
    const remaining = Math.max(0, recurrence.end_times - pastCount);
    dates = dates.slice(0, remaining);
  }

  return dates
    .filter((date) => !cancelled.has(Math.floor(date.getTime() / 1000).toString()))
    .map((date) => ({
      occurrence_id: Math.floor(date.getTime() / 1000).toString(),
      start_time: date.toISOString(),
      duration,
      status: 'available',
    }));
}

function expandDailyDates(seriesStart: Date, interval: number, from: Date, to: Date, timezone: string): Date[] {
  const dates: Date[] = [];
  const local = getLocalParts(seriesStart, timezone);
  const dayMs = 24 * 60 * 60 * 1000;
  const diff = Math.max(0, from.getTime() - seriesStart.getTime());
  const skipDays = Math.floor(diff / (dayMs * interval)) * interval;

  for (let dayOffset = skipDays; dates.length <= 500; dayOffset += interval) {
    const date = localToUtc(local.year, local.month, local.day + dayOffset, local.hour, local.minute, local.second, timezone);
    if (date > to) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

function expandWeeklyDates(seriesStart: Date, interval: number, weeklyDaysStr: string | undefined, from: Date, to: Date, timezone: string): Date[] {
  const dates: Date[] = [];
  const local = getLocalParts(seriesStart, timezone);
  const targetDays = weeklyDaysStr ? parseWeeklyDays(weeklyDaysStr).sort((a, b) => a - b) : [local.weekday];
  if (!targetDays.length) return [];

  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const diff = Math.max(0, from.getTime() - seriesStart.getTime());
  const skipWeeks = Math.max(0, Math.floor(diff / (weekMs * interval)) * interval - interval);
  let cursorDay = local.day - local.weekday + skipWeeks * 7;

  for (let iter = 0; iter < 500; iter++) {
    for (const jsDay of targetDays) {
      const date = localToUtc(local.year, local.month, cursorDay + jsDay, local.hour, local.minute, local.second, timezone);
      if (date > to) return dates.sort((a, b) => a.getTime() - b.getTime());
      if (date >= from && date >= seriesStart) dates.push(date);
    }
    cursorDay += 7 * interval;
    if (dates.length > 500) break;
  }

  return dates.sort((a, b) => a.getTime() - b.getTime());
}

function expandMonthlyDates(seriesStart: Date, recurrence: MeetingRecurrence, from: Date, to: Date, timezone: string): Date[] {
  const dates: Date[] = [];
  const interval = recurrence.repeat_interval;
  const local = getLocalParts(seriesStart, timezone);
  const fromLocal = getLocalParts(from, timezone);
  const diffMonths = (fromLocal.year - local.year) * 12 + (fromLocal.month - local.month);
  const skipMonths = Math.max(0, Math.floor(diffMonths / interval) * interval - interval);

  let monthOffset = skipMonths;
  while (monthOffset < skipMonths + 24 * interval) {
    const date = monthlyDateAtOffset(local, recurrence, monthOffset, timezone);
    if (date && date > to) break;
    if (date && date >= from && date >= seriesStart) dates.push(date);
    monthOffset += interval;
    if (dates.length > 500) break;
  }

  return dates;
}

/** Computes the occurrence date for a given monthly `monthOffset` from `local` (the series start's local parts), or `null` if that month has no matching Nth-weekday occurrence. */
function monthlyDateAtOffset(local: LocalParts, recurrence: MeetingRecurrence, monthOffset: number, timezone: string): Date | null {
  const totalMonths = local.month + monthOffset;
  const year = local.year + Math.floor(totalMonths / 12);
  const month = totalMonths % 12;

  if (recurrence.monthly_day != null) {
    const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = Math.min(recurrence.monthly_day, maxDay);
    return localToUtc(year, month, day, local.hour, local.minute, local.second, timezone);
  }
  if (recurrence.monthly_week != null && recurrence.monthly_week_day != null) {
    const nthDay = getNthWeekdayDayOfMonth(year, month, recurrence.monthly_week, recurrence.monthly_week_day);
    if (nthDay != null) return localToUtc(year, month, nthDay, local.hour, local.minute, local.second, timezone);
  }
  return null;
}

/** Zoom `weekly_days` uses 1=Sunday..7=Saturday; JS `getDay()` uses 0=Sunday..6=Saturday. */
function parseWeeklyDays(str: string): number[] {
  return str
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => n >= 1 && n <= 7)
    .map((zoomDay) => zoomDay - 1);
}

/** Returns the day-of-month for the Nth (1-4) or last (-1) weekday. `weekDay` follows Zoom: 1=Sunday..7=Saturday. */
function getNthWeekdayDayOfMonth(year: number, month: number, week: number, weekDay: number): number | null {
  const jsDay = weekDay - 1;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  if (week === -1) {
    const lastDayWeekday = new Date(Date.UTC(year, month + 1, 0)).getUTCDay();
    return daysInMonth - ((lastDayWeekday - jsDay + 7) % 7);
  }
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const firstOccurrence = 1 + ((jsDay - firstWeekday + 7) % 7);
  const day = firstOccurrence + (week - 1) * 7;
  return day > daysInMonth ? null : day;
}

/**
 * Counts how many occurrences happened before `before`, to enforce `end_times`.
 *
 * This re-runs the same per-type expansion used to generate the visible occurrences, bounded to
 * `[seriesStart, before)`, instead of estimating via closed-form division — the division estimate
 * undercounts whenever `before` falls between an occurrence's start and the next interval
 * boundary, which let an extra trailing date slip past the `end_times` cap (#7331). This is only
 * called when `recurrence.end_times` is set, which Zoom caps well under the 500-iteration bound
 * used by the expansion helpers below.
 */
function countOccurrencesBefore(seriesStart: Date, recurrence: MeetingRecurrence, before: Date, timezone: string): number {
  if (before.getTime() <= seriesStart.getTime()) return 0;
  const upTo = new Date(before.getTime() - 1);

  switch (recurrence.type) {
    case RecurrenceType.DAILY:
      return expandDailyDates(seriesStart, recurrence.repeat_interval, seriesStart, upTo, timezone).length;
    case RecurrenceType.WEEKLY:
      return expandWeeklyDates(seriesStart, recurrence.repeat_interval, recurrence.weekly_days, seriesStart, upTo, timezone).length;
    case RecurrenceType.MONTHLY:
      return countMonthlyOccurrencesBefore(seriesStart, recurrence, upTo, timezone);
    default:
      return 0;
  }
}

/**
 * Counts monthly occurrences in `[seriesStart, upTo]` without `expandMonthlyDates`'s fixed
 * 24-interval window, which is sized for forward expansion and undercounts a long-running
 * monthly series when reused here (#7333).
 */
function countMonthlyOccurrencesBefore(seriesStart: Date, recurrence: MeetingRecurrence, upTo: Date, timezone: string): number {
  const interval = recurrence.repeat_interval;
  const local = getLocalParts(seriesStart, timezone);
  const upToLocal = getLocalParts(upTo, timezone);
  const diffMonths = (upToLocal.year - local.year) * 12 + (upToLocal.month - local.month);
  const maxOffset = Math.max(0, diffMonths + 2 * interval);

  let count = 0;
  for (let monthOffset = 0; monthOffset <= maxOffset; monthOffset += interval) {
    const date = monthlyDateAtOffset(local, recurrence, monthOffset, timezone);
    if (date && date > upTo) break;
    if (date && date >= seriesStart) count++;
  }
  return count;
}
