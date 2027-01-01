// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpParams } from '@angular/common/http';

import {
  CANCELLED_COLOR,
  COMMITTEE_TO_MEETING_VOTING_STATUS,
  MAINTAINER_MEETING_TYPES,
  MEETING_ORGANIZER_SKIP_IDENTIFIERS,
  MEETING_TO_COMMITTEE_VOTING_STATUS,
  MEETING_TYPE_COLORS,
  MEETING_TYPE_OPTIONS,
  PAST_MEETING_CALENDAR_COLOR,
  PAST_SURVEY_CALENDAR_COLOR,
  PAST_VOTE_CALENDAR_COLOR,
  RECURRENCE_DAYS_OF_WEEK,
  RECURRENCE_WEEKLY_ORDINALS,
  SURVEY_COLOR,
  VOTE_COLOR,
  ZOOM_EXPIRY_REFUSAL_MARKER,
} from '../constants';
import { lfxColors } from '../constants/colors.constants';
import { CommitteeMemberVotingStatus, MeetingType, RecurrenceType } from '../enums';
import { PollStatus } from '../enums/poll.enum';
import { filterStaleRsvps, getPreviousRsvpHint, isSameOccurrenceId, selectApplicableRsvp, selectPreviousRsvp } from './rsvp-calculator.util';
import type {
  BatchRegistrantOperationResponse,
  GuestWithoutGroup,
  BuildMeetingOccurrenceRouteOptions,
  CalendarColor,
  CardSelectorOption,
  CustomRecurrencePattern,
  Meeting,
  MeetingAllowedVotingStatus,
  MeetingCommittee,
  MeetingGuestRole,
  MeetingHostCandidate,
  MeetingOccurrence,
  MeetingOccurrenceOption,
  MeetingOccurrenceRoute,
  MeetingOrganizerChipModel,
  MeetingOrganizerLink,
  MeetingRecurrence,
  MeetingRegistrant,
  MeetingRsvp,
  MeetingUserInfo,
  OccurrenceNavItem,
  PastMeeting,
  PastMeetingSummary,
  PastMeetingTranscript,
  PersonaType,
  PublicMeetingOccurrencesResponse,
  QueryServiceItem,
  RecurrenceSummary,
  RegistrantEmailExtraction,
  SummaryData,
  TranscriptCue,
  User,
  V1PastMeetingSummary,
  V1SummaryDetail,
  Vote,
} from '../interfaces';
import { firstValidTimestampMs } from './iso-timestamp.utils';
import { normalizePollStatus } from './poll.utils';

const RECURRENCE_NEVER_ENDS_YEARS_OFFSET = 100;
const FIFTY_YEARS_MS = 50 * 365.25 * 24 * 60 * 60 * 1000;

/**
 * Produces an ISO string ~100 years from `now`, used as the "never ends"
 * placeholder on outgoing recurrence payloads. Stays well below year 2286
 * (where Unix-timestamp strings grow a digit and break lexicographic sorts
 * in the upstream meeting-service — see LFXV2-1855).
 */
export function buildRecurrenceNeverEndDate(now: Date = new Date()): string {
  const d = new Date(now);
  d.setFullYear(d.getFullYear() + RECURRENCE_NEVER_ENDS_YEARS_OFFSET);
  return d.toISOString();
}

/**
 * Whether `endDateTime` is one of our "never ends" placeholders.
 * Returns true for any date ≥ 50 years from now — covers both new records
 * stamped by `buildRecurrenceNeverEndDate` (~100 years out) and legacy
 * records persisted with `2999-12-31` before LFXV2-1855. Real user-selected
 * end dates never reach this far out.
 */
export function isRecurrenceNeverEndSentinel(endDateTime: string | null | undefined): boolean {
  if (!endDateTime) return false;
  const end = new Date(endDateTime).getTime();
  if (!Number.isFinite(end)) return false;
  return end - Date.now() >= FIFTY_YEARS_MS;
}

/**
 * Pulls invite-ready emails off a meeting's registrant list (LFXV2-2607).
 * Trims each email, drops blanks (counting them as skipped so the UI can report
 * "N registrants had no email"), and de-duplicates case-insensitively while
 * preserving the first-seen casing. The caller feeds `emails` into the existing
 * invite dedupe/fan-out, so this deliberately does no member/invite matching.
 */
export function extractRegistrantEmails(registrants: MeetingRegistrant[] | null | undefined): RegistrantEmailExtraction {
  const emails: string[] = [];
  const seen = new Set<string>();
  let skippedNoEmail = 0;

  for (const registrant of registrants ?? []) {
    const email = (registrant?.email ?? '').trim();
    if (!email) {
      skippedNoEmail++;
      continue;
    }
    const key = email.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    emails.push(email);
  }

  return { emails, skippedNoEmail };
}

/** Filters `emails` down to those not already present (case-insensitively) in `alreadyListed`. */
export function filterUnlistedEmails(emails: string[], alreadyListed: string[]): string[] {
  const listed = new Set(alreadyListed.map((email) => email.toLowerCase()));
  return emails.filter((email) => !listed.has(email.toLowerCase()));
}

/** Compose the import result line: how many were added, already listed, and skipped for no email. */
export function buildImportSummary(meetingTitle: string, added: number, alreadyListed: number, skippedNoEmail: number): string {
  const parts: string[] = [added === 1 ? `Added 1 address from "${meetingTitle}"` : `Added ${added} addresses from "${meetingTitle}"`];
  if (alreadyListed > 0) {
    parts.push(`${alreadyListed} already listed`);
  }
  if (skippedNoEmail > 0) {
    parts.push(skippedNoEmail === 1 ? '1 registrant had no email and was skipped' : `${skippedNoEmail} registrants had no email and were skipped`);
  }
  return `${parts.join(' — ')}.`;
}

/**
 * Build a human-readable recurrence summary from custom recurrence pattern
 * @param pattern The custom recurrence pattern
 * @returns RecurrenceSummary with description, endDescription, and fullSummary
 */
export function buildRecurrenceSummary(pattern: CustomRecurrencePattern): RecurrenceSummary {
  if (!pattern) {
    return {
      description: 'Invalid pattern',
      endDescription: '',
      fullSummary: 'Invalid pattern',
    };
  }

  // A meeting with end_times of 1 is essentially a one-time meeting
  if (pattern.end_times === 1) {
    return {
      description: 'One-time meeting',
      endDescription: '',
      fullSummary: 'One-time meeting',
    };
  }

  let description = '';
  let endDescription = '';

  // Build main description
  const interval = pattern.repeat_interval || 1;

  switch (pattern.patternType) {
    case 'daily': {
      description = interval === 1 ? 'Daily' : `Every ${interval} days`;
      break;
    }

    case 'weekly': {
      let selectedDays: string[] = [];

      if (pattern.weeklyDaysArray) {
        selectedDays = pattern.weeklyDaysArray
          .map((dayIndex: number) => RECURRENCE_DAYS_OF_WEEK[dayIndex]?.fullLabel)
          .filter((day: string | undefined) => day !== undefined);
      } else if (pattern.weekly_days) {
        // Parse from comma-separated string and convert from 1-based to 0-based
        const days = pattern.weekly_days.split(',').map((d) => parseInt(d.trim()) - 1);
        selectedDays = days.map((dayIndex: number) => RECURRENCE_DAYS_OF_WEEK[dayIndex]?.fullLabel).filter((day: string | undefined) => day !== undefined);
      }

      if (selectedDays.length === 0) {
        description = 'No days selected';
      } else {
        const weekText = interval === 1 ? 'Weekly' : `Every ${interval} weeks`;
        description = `${weekText} on ${selectedDays.join(', ')}`;
      }
      break;
    }

    case 'monthly': {
      // Quarterly is represented upstream as MONTHLY (type=3) with repeat_interval=3
      // (the meeting-service has no distinct QUARTERLY type), so surface that cadence
      // by name rather than the literal "Every 3 months".
      //
      // NOTE (LFXV2-2066/LFXV2-2112): the cadence label is derived from whichever recurrence
      // RULE the caller feeds in. When a meeting's cadence changes from a given occurrence
      // onwards, the meeting's top-level `recurrence` is intentionally left as the original
      // rule and the new cadence (e.g. repeat_interval=3 for quarterly) is carried on the
      // affected occurrence's own `recurrence`. Callers must therefore resolve the
      // occurrence-level override first (see `resolveOccurrenceRecurrence`); a quarterly
      // meeting still showing "Monthly" is a UI lookup bug, not an upstream sync problem.
      let monthText: string;
      if (interval === 1) {
        monthText = 'Monthly';
      } else if (interval === 3) {
        monthText = 'Quarterly';
      } else {
        monthText = `Every ${interval} months`;
      }
      if (pattern.monthlyType === 'dayOfMonth' && pattern.monthly_day) {
        description = `${monthText} on day ${pattern.monthly_day}`;
      } else if (pattern.monthlyType === 'dayOfWeek' && pattern.monthly_week && pattern.monthly_week_day) {
        const ordinal = RECURRENCE_WEEKLY_ORDINALS.find((o) => o.value === pattern.monthly_week)?.label || 'Unknown';
        const dayName = RECURRENCE_DAYS_OF_WEEK[pattern.monthly_week_day - 1]?.fullLabel || 'Unknown';
        description = `${monthText} on the ${ordinal} ${dayName}`;
      }
      break;
    }

    default: {
      description = 'Custom pattern';
      break;
    }
  }

  // Build end description
  switch (pattern.endType) {
    case 'never': {
      endDescription = '';
      break;
    }

    case 'date': {
      if (pattern.end_date_time) {
        const endDate = new Date(pattern.end_date_time);
        endDescription = `until ${endDate.toLocaleDateString('en-US')}`;
      }
      break;
    }

    case 'occurrences': {
      if (pattern.end_times) {
        const count = pattern.end_times;
        endDescription = `for ${count} occurrence${count === 1 ? '' : 's'}`;
      }
      break;
    }
  }

  const fullSummary = [description, endDescription].filter(Boolean).join(', ');

  return {
    description,
    endDescription,
    fullSummary,
  };
}

/**
 * Convert a raw API `MeetingRecurrence` (numeric `type`, 1-based `weekly_days` string) into the
 * `CustomRecurrencePattern` shape `buildRecurrenceSummary` expects, for read-only display contexts
 * (as opposed to the create/edit form, which builds `CustomRecurrencePattern` from form state directly).
 */
export function convertRecurrenceToPattern(recurrence: MeetingRecurrence): CustomRecurrencePattern {
  const type = recurrence.type ?? RecurrenceType.WEEKLY;
  const monthlyDay = recurrence.monthly_day;
  const monthlyWeek = recurrence.monthly_week;
  const monthlyWeekDay = recurrence.monthly_week_day;
  const endTimes = recurrence.end_times;
  const repeatInterval = recurrence.repeat_interval ?? 1;

  let patternType: 'daily' | 'weekly' | 'monthly' = 'weekly';
  if (type === RecurrenceType.DAILY) patternType = 'daily';
  else if (type === RecurrenceType.WEEKLY) patternType = 'weekly';
  else if (type === RecurrenceType.MONTHLY) patternType = 'monthly';

  let monthlyType: 'dayOfMonth' | 'dayOfWeek' = 'dayOfMonth';
  if (monthlyDay !== undefined) monthlyType = 'dayOfMonth';
  else if (monthlyWeek !== undefined && monthlyWeekDay !== undefined) monthlyType = 'dayOfWeek';

  let endType: 'never' | 'date' | 'occurrences' = 'never';
  if (recurrence.end_date_time && !isRecurrenceNeverEndSentinel(recurrence.end_date_time)) endType = 'date';
  else if ((endTimes ?? 0) > 0) endType = 'occurrences';

  let weeklyDaysArray: number[] = [];
  if (recurrence.weekly_days) {
    weeklyDaysArray = recurrence.weekly_days.split(',').map((d) => parseInt(d.trim()) - 1);
  }

  return {
    ...recurrence,
    type,
    monthly_day: monthlyDay,
    monthly_week: monthlyWeek,
    monthly_week_day: monthlyWeekDay,
    end_times: endTimes,
    repeat_interval: repeatInterval,
    patternType,
    monthlyType,
    endType,
    weeklyDaysArray,
  };
}

/**
 * Picks the meeting that represents a committee's "meeting cadence" from its upcoming meetings:
 * the first meeting with a truthy `recurrence` (an actually-recurring series), falling back to
 * the first upcoming meeting of any kind (e.g. a genuine one-off), and to `null` when empty.
 */
export function selectCommitteeCadenceMeeting(meetings: Meeting[]): Meeting | null {
  if (meetings.length === 0) return null;
  return meetings.find((m) => !!m.recurrence) ?? meetings[0];
}

/**
 * Builds the About-tab "Meeting Cadence" display string, e.g. "Every 2 weeks on Thursday · 60 min · Zoom".
 */
export function buildCommitteeCadenceSummary(meetings: Meeting[]): string {
  const meeting = selectCommitteeCadenceMeeting(meetings);
  if (!meeting) {
    return 'No recurring meetings scheduled';
  }
  const recurrenceLabel = meeting.recurrence ? buildRecurrenceSummary(convertRecurrenceToPattern(meeting.recurrence)).fullSummary : 'One-time meeting';
  const durationLabel = meeting.duration ? `${meeting.duration} min` : null;
  return [recurrenceLabel, durationLabel, meeting.platform].filter(Boolean).join(' · ');
}

/**
 * Filter out cancelled occurrences from a list.
 *
 * Cancellation is signalled two different ways depending on the endpoint (LFXV2-2057):
 * the single-meeting endpoint sets `occurrence.status === 'cancel'`, while the meetings
 * LIST endpoint leaves `status` unset and instead lists the cancelled occurrence IDs in
 * `Meeting.cancelled_occurrences`. Pass that array so a cancelled occurrence is dropped
 * consistently regardless of which endpoint produced the data — otherwise the card (list)
 * and detail (single) views select different "next" occurrences for the same meeting.
 *
 * Both arrays key off the canonical `occurrence_id` (the occurrence start as a Unix-second
 * timestamp — a 10-digit value per the upstream meeting-service contract), so we compare IDs
 * directly rather than re-deriving seconds from `start_time`; that also sidesteps the list
 * endpoint returning `start_time` with a timezone offset vs the detail endpoint's UTC form.
 * Note this is distinct from the 13-digit Unix-*millisecond* timestamps the UI constructs via
 * `new Date(start_time).getTime()` elsewhere (past-meeting URLs, `meeting_and_occurrence_id`) —
 * those are never compared against `occurrence_id` / `cancelled_occurrences`.
 *
 * @param occurrences Array of meeting occurrences
 * @param cancelledOccurrences Cancelled occurrence IDs (10-digit Unix-second timestamp keys)
 * @returns Array of active (non-cancelled) occurrences
 */
export function isMeetingOccurrenceCancelled(occurrence: MeetingOccurrence, cancelledOccurrences?: string[] | null): boolean {
  if (occurrence.status === 'cancel') {
    return true;
  }
  const cancelledIds = cancelledOccurrences ?? [];
  return cancelledIds.length > 0 && cancelledIds.includes(occurrence.occurrence_id);
}

export function getActiveOccurrences(occurrences: MeetingOccurrence[], cancelledOccurrences?: string[] | null): MeetingOccurrence[] {
  return occurrences.filter((occurrence) => !isMeetingOccurrenceCancelled(occurrence, cancelledOccurrences));
}

/**
 * Get the current joinable occurrence or next upcoming occurrence for a meeting
 * @param meeting The meeting object with occurrences
 * @returns The current/next occurrence or null if none available
 */
export function getCurrentOrNextOccurrence(meeting: Meeting): MeetingOccurrence | null {
  if (!meeting?.occurrences || meeting.occurrences.length === 0) {
    return null;
  }

  const now = new Date();
  const earlyJoinMinutes = meeting?.early_join_time_minutes ?? 10;

  // Filter out cancelled occurrences (honouring both the per-occurrence status and the
  // list endpoint's cancelled_occurrences IDs — see getActiveOccurrences).
  const activeOccurrences = getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences);

  if (activeOccurrences.length === 0) {
    return null;
  }

  // Find the first occurrence that is currently joinable (within the join window)
  const joinableOccurrence = activeOccurrences.find((occurrence) => {
    const startTime = new Date(occurrence.start_time);
    const earliestJoinTime = new Date(startTime.getTime() - earlyJoinMinutes * 60000);
    const latestJoinTime = new Date(startTime.getTime() + occurrence.duration * 60000 + MEETING_END_BUFFER_MS);

    return now >= earliestJoinTime && now <= latestJoinTime;
  });

  if (joinableOccurrence) {
    return joinableOccurrence;
  }

  // If no joinable occurrence, find the next future occurrence
  const futureOccurrences = activeOccurrences
    .filter((occurrence) => new Date(occurrence.start_time) > now)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return futureOccurrences.length > 0 ? futureOccurrences[0] : null;
}

/**
 * Formats an occurrence's start for a picker row, in the series' own timezone.
 * @description e.g. `Tue, Oct 14, 2026 · 10:00 AM PDT`. The zone name is part of the label because the
 * occurrence endpoints take no timezone — the series' zone is the one every occurrence is edited in.
 */
export function formatMeetingOccurrenceLabel(occurrence: MeetingOccurrence, timezone?: string | null): string {
  const start = new Date(occurrence.start_time);

  if (isNaN(start.getTime())) {
    return occurrence.occurrence_id;
  }

  const zone = timezone ? { timeZone: timezone } : {};
  const date = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', ...zone });
  const time = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short', ...zone });

  return `${date} · ${time}`;
}

/**
 * Picker rows for the occurrences of a recurring meeting an organizer can still edit or cancel.
 * @description Active (not cancelled) occurrences that have not ended yet, earliest first. `includeId`
 * keeps one more occurrence in the list even when it has ended — the card's own occurrence stays
 * "current" through its join window, which runs past its end, and the picker opens preselected on it.
 */
export function buildMeetingOccurrenceOptions(meeting: Meeting, includeId?: string | null, now: Date = new Date()): MeetingOccurrenceOption[] {
  const active = getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences);

  return active
    .filter((occurrence) => {
      // Indexed occurrences can omit `duration` when they inherit the series'; zero would end a running one at its start.
      const end = new Date(occurrence.start_time).getTime() + (occurrence.duration || meeting.duration || 0) * 60000;
      return end > now.getTime() || (!!includeId && isSameOccurrenceId(occurrence.occurrence_id, includeId));
    })
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    .map((occurrence) => ({ label: formatMeetingOccurrenceLabel(occurrence, meeting.timezone), value: occurrence.occurrence_id }));
}

/**
 * Resolves the series UID for a meeting payload without casting: past-meeting
 * payloads carry the originating series UID in `meeting_id` while their `id` is
 * the composite occurrence id (`{uid}-{ms-timestamp}`); live payloads use `id`.
 */
export function getMeetingSeriesUid(meeting: Meeting): string {
  if ('meeting_id' in meeting && typeof meeting.meeting_id === 'string' && meeting.meeting_id) {
    return meeting.meeting_id;
  }
  return meeting.id;
}

/**
 * Merges a meeting's live occurrences with the series timeline from the public
 * occurrences endpoint into one ascending navigation list.
 *
 * Entries are deduped by their Unix-millisecond start instant with priority
 * live > endpoint future > past record, so an in-progress occurrence whose
 * v1_past_meeting record is already forming keeps its joinable live entry.
 * `cancelled_occurrences` filtering applies to future entries only — a cancelled
 * occurrence never runs, so no v1_past_meeting record exists to filter.
 * Past entries derive their canonical instant from the composite
 * `meeting_and_occurrence_id` suffix (authoritative for past-meeting URLs),
 * not from `scheduled_start_time`.
 *
 * @param liveOccurrences Active (non-cancelled) occurrences from the live meeting payload
 * @param series Timeline from the public occurrences endpoint
 * @param fallbackDuration Duration (minutes) for past entries lacking an end time
 * @returns Merged occurrence list sorted ascending by start instant
 */
export function buildOccurrenceNavTimeline(
  liveOccurrences: MeetingOccurrence[],
  series: PublicMeetingOccurrencesResponse,
  fallbackDuration?: number
): OccurrenceNavItem[] {
  const byInstant = new Map<number, OccurrenceNavItem>();

  const addIfAbsent = (instant: number, item: OccurrenceNavItem): void => {
    if (!Number.isFinite(instant) || byInstant.has(instant)) {
      return;
    }
    byInstant.set(instant, item);
  };

  for (const occurrence of liveOccurrences) {
    addIfAbsent(new Date(occurrence.start_time).getTime(), occurrence);
  }

  for (const occurrence of getActiveOccurrences(series.future, series.cancelled_occurrences)) {
    addIfAbsent(new Date(occurrence.start_time).getTime(), occurrence);
  }

  for (const past of series.past) {
    const suffix = past.meeting_and_occurrence_id.split('-').pop() ?? '';
    const instant = /^\d{13}$/.test(suffix) ? parseInt(suffix, 10) : NaN;
    if (!Number.isFinite(instant)) {
      continue;
    }
    const scheduledDuration =
      past.scheduled_end_time && past.scheduled_start_time
        ? Math.round((new Date(past.scheduled_end_time).getTime() - new Date(past.scheduled_start_time).getTime()) / 60000)
        : 0;
    addIfAbsent(instant, {
      meeting_and_occurrence_id: past.meeting_and_occurrence_id,
      occurrence_id: String(Math.floor(instant / 1000)),
      start_time: new Date(instant).toISOString(),
      duration: scheduledDuration > 0 ? scheduledDuration : (fallbackDuration ?? 0),
    });
  }

  return [...byInstant.values()].sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
}

/**
 * Occurrence id to pass to RSVP BFF endpoints (`getMeetingRegistrants`,
 * `getMyMeetingRegistrants`, `getMeetingRsvpForCurrentUser`).
 *
 * Non-recurring meetings return `undefined` (newest / aggregate RSVP semantics).
 * Recurring meetings prefer an explicit occurrence or id; when neither is supplied,
 * fall back to {@link getCurrentOrNextOccurrence} so list/card surfaces that only
 * hold the meeting payload still resolve against the current/next slot.
 */
export function resolveRsvpOccurrenceId(
  meeting: Meeting,
  options?: { occurrence?: MeetingOccurrence | null; occurrenceId?: string | null }
): string | undefined {
  if (!meeting.recurrence) return undefined;
  const explicitId = options?.occurrenceId || options?.occurrence?.occurrence_id;
  if (explicitId) return explicitId;
  return getCurrentOrNextOccurrence(meeting)?.occurrence_id;
}

/**
 * Returns the recurrence that should drive the displayed cadence label for a given occurrence:
 * the occurrence's own recurrence override when present (the cadence changed at/after this
 * occurrence — LFXV2-2112), otherwise the meeting's top-level recurrence.
 *
 * Background: when a recurring meeting's cadence changes from a specific occurrence onwards,
 * Zoom records it as an `all_following` update and the meeting-service's occurrence calculator
 * stamps the new pattern onto that occurrence's `recurrence` (LFXV2-2066). The meeting's
 * top-level `recurrence` is intentionally left as the original rule, so the occurrence-level
 * override — when present — is the source of truth for the cadence label. Centralised here so
 * every surface that renders a recurrence label shares one priority rule.
 *
 * @param meeting The meeting (only its top-level `recurrence` is read)
 * @param occurrence The occurrence being displayed (its `recurrence` override wins when set)
 * @returns The recurrence to feed the label formatter, or null when neither is available
 */
export function resolveOccurrenceRecurrence(meeting: Pick<Meeting, 'recurrence'>, occurrence?: MeetingOccurrence | null): MeetingRecurrence | null {
  return occurrence?.recurrence ?? meeting.recurrence ?? null;
}

/**
 * Resolves the start time a card/list should display for an upcoming meeting — the next
 * scheduled occurrence, not the recurring series origin.
 *
 * Order of preference:
 * 1. `occurrence.start_time` — an already-resolved occurrence (an explicit selection, or the
 *    current/next occurrence from {@link getCurrentOrNextOccurrence} when the `occurrences`
 *    array is present and usable, e.g. on the ITX-backed detail view).
 * 2. `meeting.next_occurrence_start_time` — the upstream-computed next-occurrence start. Present
 *    on both the query-service list payload and the ITX detail payload; empty when no future
 *    occurrence exists. This is what keeps a recurring card from falling back to the series
 *    origin when the list payload's `occurrences` array isn't usable (it carries `is_cancelled`
 *    rather than `status`, and isn't guaranteed to be projected on every list response).
 * 3. `meeting.start_time` — one-time meetings and the final fallback.
 *
 * @param meeting The meeting object
 * @param occurrence Optional already-resolved occurrence (explicit or current/next)
 * @returns The start time to display, or null when none is available
 */
export function getUpcomingMeetingStartTime(meeting: Meeting, occurrence?: MeetingOccurrence | null): string | null {
  if (occurrence?.start_time) {
    return occurrence.start_time;
  }
  if (meeting?.next_occurrence_start_time) {
    return meeting.next_occurrence_start_time;
  }
  return meeting?.start_time ?? null;
}

/**
 * Occurrence id of the date an upcoming card displays, for acting on exactly that date.
 *
 * A card that shows the next occurrence without being handed one (Groups Overview passes only the meeting)
 * still has a date on screen, and anything done "to this meeting" has to name that date, or a registration
 * scoped to a different date can be picked instead. The date is the one {@link getUpcomingMeetingStartTime}
 * resolves; this finds its id:
 * 1. an explicit `occurrence` wins;
 * 2. otherwise the meeting's own occurrence that starts at that instant;
 * 3. otherwise the start's Unix seconds, which is what an occurrence id is. The list payload's `occurrences`
 *    array is not always usable (LFXV2-2054), so the id cannot be required to be in it. Consumers compare ids
 *    with `isSameOccurrenceId`, so seconds against milliseconds is not a mismatch.
 *
 * A one-time meeting has no occurrences to tell apart, so it resolves to null.
 *
 * @param meeting The meeting the card shows
 * @param occurrence Optional already-resolved occurrence (explicit or current/next)
 * @returns The displayed occurrence's id, or null when the meeting is not recurring or has no usable start
 */
export function resolveShownOccurrenceId(meeting: Meeting, occurrence?: MeetingOccurrence | null): string | null {
  if (occurrence?.occurrence_id) {
    return occurrence.occurrence_id;
  }
  if (!meeting?.recurrence && !meeting?.occurrences?.length) {
    return null;
  }

  const start = getUpcomingMeetingStartTime(meeting);
  const startMs = start ? Date.parse(start) : Number.NaN;
  if (Number.isNaN(startMs)) {
    return null;
  }

  const matched = meeting.occurrences?.find((item) => Date.parse(item.start_time) === startMs);
  return matched?.occurrence_id || String(Math.floor(startMs / 1000));
}

/**
 * Occurrence id whose guests an upcoming card lists and counts.
 * @description The one {@link resolveRsvpOccurrenceId} picks. When the list payload's `occurrences` are not usable
 * (LFXV2-2054) the card still shows `next_occurrence_start_time`, so that date's id is used instead of none, which would
 * list the whole series (#7903). Undefined for a one-time meeting, and for a recurring one with neither.
 */
export function resolveGuestListOccurrenceId(meeting: Meeting, occurrence?: MeetingOccurrence | null): string | undefined {
  const resolved = resolveRsvpOccurrenceId(meeting, { occurrence });
  if (resolved || !meeting.recurrence || !meeting.next_occurrence_start_time) return resolved;
  return resolveShownOccurrenceId(meeting) ?? undefined;
}

/**
 * Duration (minutes) for the start {@link getUpcomingMeetingStartTime} resolves.
 *
 * An explicit occurrence's duration wins. Otherwise the occurrence whose start instant matches
 * that upcoming start, so an extended or shortened slot is not measured with the series length.
 * The series `duration` is the fallback when the list has no matching occurrence:
 * `next_occurrence_start_time` carries no duration, and the list `occurrences` array is not
 * always usable (LFXV2-2054), so it must not override the upcoming start.
 */
export function resolveUpcomingMeetingDurationMinutes(meeting: Meeting, occurrence?: MeetingOccurrence | null): number {
  if (occurrence) {
    return occurrence.duration ?? meeting?.duration ?? 0;
  }
  const start = getUpcomingMeetingStartTime(meeting);
  const startMs = start ? Date.parse(start) : Number.NaN;
  if (!Number.isNaN(startMs)) {
    const matched = meeting?.occurrences?.find((item) => Date.parse(item.start_time) === startMs);
    if (matched && Number.isFinite(matched.duration)) {
      return matched.duration;
    }
  }
  return meeting?.duration ?? 0;
}

/**
 * Check if a meeting can be joined based on current time
 * @param meeting The meeting object
 * @param occurrence Optional specific occurrence (for recurring meetings)
 * @returns True if the meeting can be joined, false otherwise
 * @description
 * A meeting can be joined when:
 * - Current time is after (start time - early join time)
 * - Current time is before (start time + duration + 40 minute buffer)
 */
export function canJoinMeeting(meeting: Meeting, occurrence?: MeetingOccurrence | null): boolean {
  const earlyJoinMinutes = meeting?.early_join_time_minutes ?? 10;

  // If we have an occurrence, use its timing
  if (occurrence) {
    const now = new Date();
    const startTime = new Date(occurrence.start_time);
    const earliestJoinTime = new Date(startTime.getTime() - earlyJoinMinutes * 60000);
    const latestJoinTime = new Date(startTime.getTime() + occurrence.duration * 60000 + MEETING_END_BUFFER_MS);

    return now >= earliestJoinTime && now <= latestJoinTime;
  }

  // Fallback to original meeting logic if no occurrences
  if (!meeting?.start_time) {
    return false;
  }

  const now = new Date();
  const startTime = new Date(meeting.start_time);
  const earliestJoinTime = new Date(startTime.getTime() - earlyJoinMinutes * 60000);
  const latestJoinTime = new Date(startTime.getTime() + meeting.duration * 60000 + MEETING_END_BUFFER_MS);

  return now >= earliestJoinTime && now <= latestJoinTime;
}

/**
 * Check if a meeting has ended (including 40-minute buffer)
 * @param meeting The meeting object
 * @param occurrence Optional occurrence for recurring meetings
 * @returns True if meeting has ended (current time > start time + duration + 40 minutes)
 * @description
 * Determines if a meeting should be filtered from upcoming meetings list.
 * For recurring meetings, checks the specific occurrence.
 * For one-time meetings, checks the meeting start time.
 */
export function hasMeetingEnded(meeting: Meeting, occurrence?: MeetingOccurrence): boolean {
  const now = new Date();

  // For recurring meetings with occurrence
  if (occurrence) {
    const startTime = new Date(occurrence.start_time);
    const endTime = new Date(startTime.getTime() + occurrence.duration * 60000 + MEETING_END_BUFFER_MS);
    return now > endTime;
  }

  // For one-time meetings
  if (!meeting?.start_time) {
    return false;
  }

  const startTime = new Date(meeting.start_time);
  const endTime = new Date(startTime.getTime() + meeting.duration * 60000 + MEETING_END_BUFFER_MS);
  return now > endTime;
}

/** Post-meeting buffer before an occurrence is treated as past (matches {@link hasMeetingEnded}). */
export const MEETING_END_BUFFER_MS = 40 * 60_000;

/**
 * Whether a meeting's upstream-resolved `next_occurrence_start_time` has already ended.
 *
 * Used as a fallback when a meeting's cached `occurrences` array yields no still-active entry — either
 * because it's empty, or because every cached occurrence is cancelled. That cached array isn't guaranteed
 * to carry every future occurrence (LFXV2-2054), so before treating such a series as ended, this checks
 * the upstream-resolved `next_occurrence_start_time`.
 *
 * Deliberately does NOT fall back further to the series' own `start_time` the way
 * {@link getUpcomingMeetingStartTime} does for display/sort: `start_time` is the series' origin date, and
 * when every cached occurrence is cancelled that origin is frequently the very date that was cancelled —
 * falling back to it would resurrect a cancelled/ended series into Upcoming (PR #7158 review: greptile-apps,
 * cursor, copilot-pull-request-reviewer all flagged this). A missing `next_occurrence_start_time` is
 * therefore treated as ended/not-rescued, matching the exclude-by-default behavior of {@link hasMeetingEnded}.
 */
export function hasUpcomingOccurrenceEnded(meeting: Meeting): boolean {
  const start = meeting?.next_occurrence_start_time;
  const startMs = start ? Date.parse(start) : Number.NaN;
  if (Number.isNaN(startMs)) {
    return true;
  }
  // next_occurrence_start_time is a bare timestamp — it carries no cancelled state of its own. If the
  // cache already knows this exact date was cancelled (either cancellation signal — see
  // isMeetingOccurrenceCancelled), trust that over the raw timestamp instead of resurrecting a cancelled
  // occurrence just because its date hasn't passed yet (#7209 review: greptile-apps).
  const occurrenceId = String(Math.floor(startMs / 1000));
  const cancelledDirectly = meeting?.cancelled_occurrences?.includes(occurrenceId) ?? false;
  const cancelledByStatus = meeting?.occurrences?.some((o) => o.occurrence_id === occurrenceId && o.status === 'cancel') ?? false;
  if (cancelledDirectly || cancelledByStatus) {
    return true;
  }
  const endMs = startMs + resolveUpcomingMeetingDurationMinutes(meeting) * 60_000 + MEETING_END_BUFFER_MS;
  return Date.now() > endMs;
}

/**
 * Whether a meeting still belongs in an "Upcoming" list: a cached occurrence is still active, or — when
 * the cache has nothing active (empty, or every cached entry cancelled) — the upstream-resolved
 * `next_occurrence_start_time` hasn't ended either. Shared by the Me/Project/Foundation lens and committee
 * upcoming-meetings filters so the fallback logic lives in one place instead of four (#7209 review: lfx-one).
 */
export function isMeetingStillUpcoming(meeting: Meeting): boolean {
  if (meeting.occurrences && meeting.occurrences.length > 0) {
    const activeOccurrences = getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences);
    if (activeOccurrences.some((occurrence) => !hasMeetingEnded(meeting, occurrence))) {
      return true;
    }
  } else if (!hasMeetingEnded(meeting)) {
    return true;
  }
  return !hasUpcomingOccurrenceEnded(meeting);
}

/**
 * Picks the meeting a "Next Meeting" card should show: the one whose upcoming start is soonest.
 *
 * Recurring series keep their origin in `start_time`, which is often months in the past. Sorting
 * on that field both ranks the oldest series first and, when the card also reads `start_time`,
 * paints a past date on a series that still has a future occurrence (GH-2907). The effective
 * start comes from {@link getUpcomingMeetingStartTime} (`next_occurrence_start_time`, then the
 * series origin) so the card matches the meeting-details page.
 *
 * A meeting stays eligible until that effective start, plus duration, plus {@link MEETING_END_BUFFER_MS}
 * has passed, so an in-progress occurrence still counts. A series with no remaining occurrence is dropped.
 *
 * @param meetings Candidate meetings (typically one committee's upcoming list)
 * @param now Clock used for the ended check; defaults to the current time
 * @returns The soonest still-current meeting, or null when none qualify
 */
export function selectNextUpcomingMeeting(meetings: Meeting[], now = new Date()): Meeting | null {
  const nowMs = now.getTime();
  let selected: Meeting | null = null;
  let selectedStartMs = Number.POSITIVE_INFINITY;

  for (const meeting of meetings) {
    const start = getUpcomingMeetingStartTime(meeting);
    if (!start) {
      continue;
    }
    const startMs = Date.parse(start);
    if (Number.isNaN(startMs)) {
      continue;
    }
    const endMs = startMs + resolveUpcomingMeetingDurationMinutes(meeting) * 60_000 + MEETING_END_BUFFER_MS;
    if (nowMs > endMs) {
      continue;
    }
    if (startMs < selectedStartMs) {
      selected = meeting;
      selectedStartMs = startMs;
    }
  }

  return selected;
}

/**
 * Returns true when an occurrence's end time plus buffer has passed.
 * Used for calendar click routing without relying on a partial Meeting cast.
 */
export function isOccurrencePast(startTime: string, durationMinutes: number, now = new Date()): boolean {
  const endTime = new Date(new Date(startTime).getTime() + durationMinutes * 60_000 + MEETING_END_BUFFER_MS);
  return now.getTime() > endTime.getTime();
}

/**
 * Resolves FullCalendar hex colors for a meeting occurrence.
 * Active meetings use the default blue; past use a lighter blue; cancelled use cancelled grey.
 */
export function resolveMeetingCalendarColors(isCancelled: boolean, isPast = false): CalendarColor {
  if (isCancelled) {
    return CANCELLED_COLOR;
  }
  if (isPast) {
    return PAST_MEETING_CALENDAR_COLOR;
  }
  return { ...MEETING_TYPE_COLORS['default'], text: lfxColors.white };
}

/** Returns true when a calendar deadline timestamp is invalid or already passed. */
export function isCalendarDeadlinePast(deadlineIso: string | null | undefined, now = new Date()): boolean {
  if (!deadlineIso) {
    return false;
  }
  const ms = new Date(deadlineIso).getTime();
  if (Number.isNaN(ms)) {
    return true;
  }
  return now.getTime() >= ms;
}

/** Resolves FullCalendar hex colors for a vote deadline event. */
export function resolveVoteCalendarColors(isPast = false): CalendarColor {
  return isPast ? PAST_VOTE_CALENDAR_COLOR : VOTE_COLOR;
}

/** Resolves FullCalendar hex colors for a survey cutoff event. */
export function resolveSurveyCalendarColors(isPast = false): CalendarColor {
  return isPast ? PAST_SURVEY_CALENDAR_COLOR : SURVEY_COLOR;
}

/** Returns true when a vote deadline event should render with past calendar styling. */
export function isVoteCalendarEventPast(vote: Pick<Vote, 'end_time' | 'status' | 'early_end_time'>, now = new Date()): boolean {
  if (normalizePollStatus(vote.status) === PollStatus.ENDED) {
    return true;
  }
  return isCalendarDeadlinePast(vote.early_end_time ?? vote.end_time, now);
}

/** Composite past-meeting route id: `{meetingId}-{13-digit-ms}`. */
export const PAST_MEETING_COMPOSITE_ID = /^\d+-\d{13}$/;

/** Returns true when the id matches the past-meeting composite URL shape. */
export function isPastMeetingCompositeId(id: string): boolean {
  return PAST_MEETING_COMPOSITE_ID.test(id);
}

/**
 * Builds an Angular router command for a specific meeting occurrence, mirroring the join page URL
 * contract (`?occurrence=` for upcoming, `/meetings/{id}-{timestamp}` for past).
 */
export function buildMeetingOccurrenceRoute(
  meetingId: string,
  startTime: string,
  durationMinutes: number,
  options?: BuildMeetingOccurrenceRouteOptions
): MeetingOccurrenceRoute {
  const queryParams: Record<string, string> = {};
  if (options?.password) {
    queryParams['password'] = options.password;
  }

  const pastResourceId = options?.pastMeetingResourceId ?? (isPastMeetingCompositeId(meetingId) ? meetingId : undefined);
  if (pastResourceId) {
    return {
      path: ['/meetings', pastResourceId],
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
    };
  }

  const timestamp = new Date(startTime).getTime();
  const isPast = isOccurrencePast(startTime, durationMinutes);

  if (isPast) {
    return {
      path: ['/meetings', `${meetingId}-${timestamp}`],
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
    };
  }

  queryParams['occurrence'] = timestamp.toString();
  return {
    path: ['/meetings', meetingId],
    queryParams,
  };
}

/**
 * Sorts past meetings most-recent-first (descending by `scheduled_start_time`, falling back to
 * `start_time` when absent).
 *
 * The upstream query-service only supports name/updated sorts — there is no `start_time` sort — so
 * past-meeting date ordering must be applied client-side (see LFXV2-2053). Returns a new array; the
 * input is not mutated.
 */
export function sortPastMeetingsDescending<T extends PastMeeting>(meetings: T[]): T[] {
  return [...meetings].sort((a, b) => {
    const timeA = new Date(a.scheduled_start_time ?? a.start_time).getTime();
    const timeB = new Date(b.scheduled_start_time ?? b.start_time).getTime();
    return timeB - timeA;
  });
}

/**
 * Options for building join URL with user parameters
 */
export interface BuildJoinUrlOptions {
  /** User's name (takes precedence over user object) */
  name?: string;
  /** User's organization (optional, appended to display name) */
  organization?: string;
}

/**
 * Build join URL with user parameters for meeting join link
 * @param joinUrl - Base join URL from API
 * @param user - Authenticated user (optional if name is provided in options)
 * @param options - Optional parameters for name and organization
 * @returns Join URL with encoded user parameters (uname and un), or original URL if no name available
 * @description
 * Adds user display name and encoded name as query parameters to the join URL.
 * The display name is built from: options.name > user.name > user.email
 * If organization is provided, it's appended as "Name (Organization)"
 */
export function buildJoinUrlWithParams(joinUrl: string, user?: Pick<User, 'name' | 'email'> | null, options?: BuildJoinUrlOptions): string {
  if (!joinUrl) {
    return joinUrl;
  }

  // Determine display name: options.name > user.name > user.email
  const userName = options?.name || user?.name || user?.email;

  if (!userName) {
    return joinUrl;
  }

  // Build display name with optional organization
  const displayName = options?.organization ? `${userName} (${options.organization})` : userName;

  // Create base64 encoded version (handles UTF-8 characters)
  const encodedName = btoa(encodeURIComponent(displayName).replace(/%([0-9A-F]{2})/g, (_, p1) => String.fromCharCode(parseInt(p1, 16))));

  // Build query parameters
  const queryParams = new HttpParams().set('uname', displayName).set('un', encodedName);

  const separator = joinUrl.includes('?') ? '&' : '?';
  return `${joinUrl}${separator}${queryParams.toString()}`;
}

/**
 * Returns the meeting's base guest count, preferring split counts
 * (individual + committee) when either field is enriched, falling back to
 * `registrant_count`. Uses `??` so legitimate `0` values are preserved.
 * Returns `undefined` when neither split counts nor `registrant_count` are present,
 * allowing callers to distinguish "no counts provided" from "counts are truly 0".
 */
export function resolveMeetingBaseCount(
  meeting: Pick<Meeting, 'individual_registrants_count' | 'committee_members_count' | 'registrant_count'>
): number | undefined {
  const hasSplitCounts = meeting.individual_registrants_count != null || meeting.committee_members_count != null;

  if (hasSplitCounts) {
    return (meeting.individual_registrants_count ?? 0) + (meeting.committee_members_count ?? 0);
  }

  return meeting.registrant_count ?? undefined;
}

/**
 * Build v2 summary_data from v1 summary fields
 * @param v1Summary - V1 summary object
 * @returns V2 SummaryData object
 */
function buildV2SummaryDataFromV1(v1Summary: V1PastMeetingSummary & { content?: string; edited_content?: string }): SummaryData {
  // Indexer contract shape: flat content/edited_content fields — use directly.
  // Use property presence ('in') not truthiness to correctly handle empty strings.
  if ('content' in v1Summary || 'edited_content' in v1Summary) {
    return {
      title: v1Summary.summary_title ?? '',
      content: v1Summary.content ?? '',
      edited_content: v1Summary.edited_content ?? '',
      doc_url: '',
      start_time: v1Summary.summary_start_time || '',
      end_time: v1Summary.summary_end_time || '',
    };
  }

  // Legacy V1 shape: build markdown content from structured fields
  const parts: string[] = [];
  const overview = v1Summary.edited_summary_overview || v1Summary.summary_overview;
  const details = v1Summary.edited_summary_details || v1Summary.summary_details;
  const nextSteps = v1Summary.edited_next_steps || v1Summary.next_steps;

  if (overview) {
    parts.push(`## Overview\n${overview}`);
  }

  if (details && details.length > 0) {
    parts.push('## Key Topics');
    details.forEach((detail: V1SummaryDetail) => {
      parts.push(`### ${detail.label}\n${detail.summary}`);
    });
  }

  if (nextSteps && nextSteps.length > 0) {
    parts.push('## Next Steps');
    nextSteps.forEach((step: string) => {
      parts.push(`- ${step}`);
    });
  }

  return {
    title: v1Summary.summary_title || '',
    content: parts.join('\n\n'),
    edited_content: '',
    doc_url: '',
    start_time: v1Summary.summary_start_time || '',
    end_time: v1Summary.summary_end_time || '',
  };
}

/**
 * Transform v1 summary data to v2 format
 * @param summary - V1 summary object from API
 * @returns PastMeetingSummary object normalized to v2 format
 * @description
 * Transforms v1 summary fields to v2 equivalents:
 * - id → uid
 * - summary_overview, summary_details, next_steps → summary_data.content
 * - summary_title → summary_data.title
 * - summary_start_time → summary_data.start_time
 * - summary_end_time → summary_data.end_time
 */
export function transformV1SummaryToV2(summary: PastMeetingSummary): PastMeetingSummary {
  // If already has v2 format (uid and summary_data present), return as-is.
  // Check presence of summary_data, not value of content (which can be an empty string).
  if (summary.uid && summary.summary_data) {
    return summary;
  }

  // SAFETY: cast only widens to indexer-flat fields (content/edited_content) absent from both summary types;
  // presence is guarded by optional chaining semantics (?? / ||) below, so a missing field degrades to a default.
  const raw = summary as unknown as V1PastMeetingSummary & { content?: string; edited_content?: string };

  return {
    uid: summary.uid || raw.id || '',
    meeting_id: summary.meeting_id || raw.meeting_id || '',
    past_meeting_id: summary.past_meeting_id || '',
    platform: summary.platform || 'Zoom',
    approved: summary.approved ?? raw.approved ?? false,
    requires_approval: summary.requires_approval ?? raw.requires_approval ?? false,
    email_sent: summary.email_sent ?? raw.email_sent ?? false,
    password: summary.password || raw.password || '',

    summary_data: summary.summary_data ?? buildV2SummaryDataFromV1(raw),

    zoom_config: summary.zoom_config || {
      meeting_id: raw.meeting_id || '',
      meeting_uuid: raw.zoom_meeting_uuid || '',
    },

    created_at: summary.created_at || raw.summary_created_time || '',
    updated_at: summary.updated_at || raw.summary_last_modified_time || raw.modified_at || '',

    // An organizer's deletion keeps the record as a tombstone; drop these and the summary reads as never deleted.
    ...(summary.deleted_at ? { deleted_at: summary.deleted_at } : {}),
    ...(summary.deleted_by ? { deleted_by: summary.deleted_by } : {}),
  };
}

function summaryRecency(summary: PastMeetingSummary): number {
  // Try updated_at first, but fall back to created_at when it's missing, unparsable or Go's zero date
  return firstValidTimestampMs(summary.updated_at, summary.created_at) ?? 0;
}

function summaryHasContent(summary: PastMeetingSummary): boolean {
  const editedContent = summary.summary_data?.edited_content?.trim();
  const content = summary.summary_data?.content?.trim();
  return Boolean(editedContent || content);
}

/** Picks the best summary when multiple v1_past_meeting_summary records share one occurrence (LFXV2-2222). */
export function selectPrimaryPastMeetingSummary(resources: QueryServiceItem<PastMeetingSummary>[] | undefined | null): PastMeetingSummary | null {
  if (!resources || resources.length === 0) {
    return null;
  }

  const transformed = resources.map((resource) => transformV1SummaryToV2(resource.data));
  // An organizer-deleted summary has no content but stays a candidate, so deleting the primary summary
  // shows it as deleted instead of promoting an older summary of the same occurrence.
  const candidates = transformed.filter((summary) => summaryHasContent(summary) || !!summary.deleted_at);

  // No content-bearing or deleted record: preserve input (query-service UID) order — legacy resources[0] behavior.
  if (candidates.length === 0) {
    return transformed[0];
  }

  return candidates.reduce((best, current) => (candidateOrder(current) > candidateOrder(best) ? current : best));
}

/**
 * Ranks candidates by when each summary was generated, which neither an edit nor a delete changes, so the same
 * summary stays primary before and after it is deleted. A record without a creation time falls back to its update
 * time. For a deleted one that is the delete, which ranks it newest; organizers only delete the primary summary,
 * so it stays primary and shows as deleted instead of promoting an older one.
 */
function candidateOrder(summary: PastMeetingSummary): number {
  // Go's zero date ("0001-01-01T00:00:00Z") marks an unset creation time, so it counts as missing.
  return firstValidTimestampMs(summary.created_at) ?? summaryRecency(summary);
}

/**
 * Resolves the viewable download URL for a past meeting transcript.
 *
 * Only an actual transcript file counts — Zoom's audio transcript (`TRANSCRIPT`)
 * or closed captions (`CC`), matched case-insensitively. The session `share_url`
 * is deliberately NOT used (it points to the recording, so falling back to it
 * makes "View Transcript" open the recording), and a `TIMELINE` file is a speaker
 * timeline, not a transcript, so it's excluded too.
 *
 * @param transcript - The past meeting transcript resource (may be null/undefined).
 * @returns The transcript file's `download_url`, or `null` when no transcript file
 *   exists (which the UI renders as "Transcript Unavailable").
 */
export function getPastMeetingTranscriptUrl(transcript: PastMeetingTranscript | null | undefined): string | null {
  const file = transcript?.recording_files?.find((f) => {
    const type = f.file_type?.toUpperCase();
    return type === 'TRANSCRIPT' || type === 'CC';
  });
  return file?.download_url || null;
}

/**
 * Parses a WebVTT transcript into ordered cues so it can be rendered inline.
 *
 * Each VTT block is `index / start --> end / "Speaker: text"`. The `WEBVTT` header
 * and any NOTE/metadata blocks (no `-->` line) are skipped; the cue timestamp is
 * trimmed to `HH:MM:SS` and a short prefix before the first `": "` is treated as
 * the speaker (otherwise `speaker` is `''`).
 *
 * @param vtt - The raw WebVTT transcript string (may be null/undefined).
 * @returns The parsed {@link TranscriptCue} list in document order, or `[]` for
 *   empty or unparseable input.
 */
export function parseTranscriptVtt(vtt: string | null | undefined): TranscriptCue[] {
  if (!vtt) {
    return [];
  }

  const cues: TranscriptCue[] = [];
  const blocks = vtt.split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const tsIndex = lines.findIndex((line) => line.includes('-->'));
    if (tsIndex === -1) {
      continue;
    }

    const timestamp = lines[tsIndex].split('-->')[0].trim().split('.')[0];
    const body = lines
      .slice(tsIndex + 1)
      .join(' ')
      .trim();
    if (!body) {
      continue;
    }

    // Split "Speaker: text" without a regex — a backtracking pattern over the
    // external transcript content is a ReDoS risk (flagged by CodeQL). A short
    // prefix before the first ": " is treated as the speaker.
    const separatorIndex = body.indexOf(': ');
    if (separatorIndex > 0 && separatorIndex <= 60) {
      cues.push({ timestamp, speaker: body.slice(0, separatorIndex).trim(), text: body.slice(separatorIndex + 2).trim() });
    } else {
      cues.push({ timestamp, speaker: '', text: body });
    }
  }

  return cues;
}

/**
 * Maps the indexed `v1_meeting` flag `use_new_invite_email_address` onto
 * `is_invite_responses_enabled` when the ITX field is absent.
 *
 * PCC gates RSVP UI on ITX `is_invite_responses_enabled`, which is mapped 1:1 from
 * DynamoDB `use_new_invite_email_address` (set true only for meetings created after
 * the January 2024 invite-responses release). The indexer stores that same DynamoDB
 * attribute as `use_new_invite_email_address`; ITX GET exposes it as
 * `is_invite_responses_enabled` and omits the field when false (Go `omitempty`).
 * Explicit `is_invite_responses_enabled` wins. Missing both layers becomes `false`
 * so Self Serve can hide RSVP UI for pre-feature meetings (GH-1951 / InterUSS
 * `91098305796`).
 */
export function normalizeIndexedMeetingInviteResponses<
  T extends {
    is_invite_responses_enabled?: boolean;
    use_new_invite_email_address?: boolean;
  },
>(meeting: T): T {
  if (meeting.is_invite_responses_enabled !== undefined) {
    return meeting;
  }

  return {
    ...meeting,
    is_invite_responses_enabled: meeting.use_new_invite_email_address === true,
  };
}

/**
 * True only when LFX invite-response (RSVP) tracking is enabled for the meeting.
 * Missing/undefined is treated as false to match PCC's `*ngIf="meeting.is_invite_responses_enabled"`.
 */
export function isMeetingInviteResponsesEnabled(meeting: Pick<Meeting, 'is_invite_responses_enabled'> | null | undefined): boolean {
  return meeting?.is_invite_responses_enabled === true;
}

/**
 * True when the viewer's applicable RSVP declines every occurrence (`scope: 'all'`).
 * @description Reads the BFF-resolved `my_rsvp`, which already prefers the RSVP that applies to the
 * current/next occurrence. A `single` or `this_and_following` decline leaves other dates open, so
 * it does not count. Declining does not remove the viewer's access grant, so the meeting keeps
 * coming back from the query service; My Meetings can hide it with the explicit hide-declined filter.
 */
export function isMeetingDeclinedForAllOccurrences(meeting: Pick<Meeting, 'my_rsvp'> | null | undefined): boolean {
  const rsvp = meeting?.my_rsvp;
  return rsvp?.response_type === 'declined' && rsvp.scope === 'all';
}

/**
 * The viewer's RSVP for the current/next meeting date. An unresolved recurring
 * date can only be answered by an all-dates response, not aggregate selection.
 */
export function getApplicableMeetingRsvp(meeting: Meeting | null | undefined): MeetingRsvp | null {
  if (!meeting?.my_rsvp) return null;
  const occurrenceId = resolveRsvpOccurrenceId(meeting);
  if (meeting.recurrence && !occurrenceId) {
    return meeting.my_rsvp.scope === 'all' ? meeting.my_rsvp : null;
  }
  return selectApplicableRsvp(occurrenceId, [meeting.my_rsvp]);
}

/**
 * The SEQUENCE of the newest invite that asked guests to answer again, if any reset recorded one.
 * @description An answer the viewer has just saved answers the latest invite, so a save that came back
 * without its own SEQUENCE can be treated as made at this one instead of being judged against the reset.
 */
export function getLatestResetSequence(meeting: Pick<Meeting, 'response_resets'>): number | undefined {
  const sequences = (meeting.response_resets ?? [])
    .map((reset) => reset.ics_sequence)
    .filter((sequence): sequence is number => typeof sequence === 'number' && sequence > 0);
  return sequences.length > 0 ? Math.max(...sequences) : undefined;
}

/**
 * The occurrence an answer is checked against for staleness after a schedule change. A recurring meeting uses the
 * occurrence {@link resolveRsvpOccurrenceId} resolves (none for a series view, which is never judged stale). A
 * non-recurring meeting has exactly one occurrence, which starts at the meeting start, so answers to it are checked
 * against that date even though no occurrence id is ever named.
 *
 * Use it for staleness checks only: answer selection still takes {@link resolveRsvpOccurrenceId}, because a one-off
 * meeting's answers are stored without an occurrence id.
 */
export function resolveRsvpFreshnessOccurrenceId(
  meeting: Meeting,
  options?: { occurrence?: MeetingOccurrence | null; occurrenceId?: string | null }
): string | undefined {
  const resolved = resolveRsvpOccurrenceId(meeting, options);
  if (resolved || meeting.recurrence) return resolved;
  const startMs = Date.parse(meeting.start_time);
  return Number.isFinite(startMs) ? String(startMs) : undefined;
}

/**
 * {@link selectApplicableRsvp} over a meeting's answers, ignoring the ones a schedule change has made stale for the
 * occurrence. Takes the meeting so a one-off meeting is judged against its own start (see
 * {@link resolveRsvpFreshnessOccurrenceId}).
 */
export function selectMeetingRsvp(meeting: Meeting, occurrenceId: string | null | undefined, rsvps: MeetingRsvp[]): MeetingRsvp | null {
  const fresh = filterStaleRsvps(rsvps, occurrenceId || resolveRsvpFreshnessOccurrenceId(meeting), meeting.response_resets);
  return selectApplicableRsvp(occurrenceId, fresh);
}

/** {@link selectPreviousRsvp} for a meeting: the answer a schedule change made stale for the occurrence, if any. */
export function selectMeetingPreviousRsvp(meeting: Meeting, occurrenceId: string | null | undefined, rsvps: MeetingRsvp[]): MeetingRsvp | null {
  return selectPreviousRsvp(occurrenceId || resolveRsvpFreshnessOccurrenceId(meeting), rsvps, meeting.response_resets);
}

/**
 * "previously Accepted" style hint for the viewer's date, or '' when no schedule change made an answer stale for it.
 * @description Uses the answer history when it is loaded, otherwise the single previous answer of the next date. Either way
 * the answer is judged against the requested date, so dates a reset does not cover get no hint.
 */
export function getMeetingPreviousRsvpHint(meeting: Meeting, occurrenceId: string | null | undefined): string {
  const history = meeting.my_rsvps ?? (meeting.my_previous_rsvp ? [meeting.my_previous_rsvp] : []);
  return getPreviousRsvpHint(selectMeetingPreviousRsvp(meeting, occurrenceId, history));
}

/**
 * True when the viewer's RSVP for the current/next occurrence is an acceptance.
 * @description `my_rsvp` is not enough on its own: the BFF falls back to the newest series RSVP when
 * none applies to the current/next date (so Pending RSVP can tell "never answered" apart), which
 * means a series accepted only for a past date still carries `accepted` on an unanswered next date.
 * Re-resolving `my_rsvp` with {@link getApplicableMeetingRsvp} drops the fallback,
 * including when the recurring date is unresolved. "Maybe" and "declined" do not count.
 */
export function isMeetingAccepted(meeting: Meeting | null | undefined): boolean {
  return getApplicableMeetingRsvp(meeting)?.response_type === 'accepted';
}

/**
 * Counts individual meeting dates that have not ended and start before `endMs`.
 * @description Recurring meetings contribute one per active occurrence in the window (cancelled
 * occurrences excluded); one-time meetings contribute one. In-progress meetings count, matching
 * {@link hasMeetingEnded}'s end buffer.
 */
export function countMeetingDatesBefore(meetings: ReadonlyArray<Meeting>, endMs: number): number {
  let count = 0;
  for (const meeting of meetings) {
    if (meeting.occurrences && meeting.occurrences.length > 0) {
      count += getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences).filter(
        (occurrence) => !hasMeetingEnded(meeting, occurrence) && new Date(occurrence.start_time).getTime() < endMs
      ).length;
    } else if (meeting.start_time && !hasMeetingEnded(meeting) && new Date(meeting.start_time).getTime() < endMs) {
      count += 1;
    }
  }
  return count;
}

/**
 * Derives top-level AI-summary fields from indexed `zoom_config` when the query-service projection omits them.
 * Explicit top-level values win (`??`); returns the input unchanged when `zoom_config` is absent.
 */
export function normalizeIndexedMeetingAiSummary<T extends Pick<Meeting, 'ai_summary_enabled' | 'require_ai_summary_approval' | 'zoom_config'>>(meeting: T): T {
  const zoom = meeting.zoom_config;
  if (!zoom) {
    return meeting;
  }

  return {
    ...meeting,
    ai_summary_enabled: meeting.ai_summary_enabled ?? zoom.ai_companion_enabled,
    require_ai_summary_approval: meeting.require_ai_summary_approval ?? zoom.ai_summary_require_approval,
  };
}

/**
 * Returns true when a user identity (`created_by` or `owner`) is a service account
 * (e.g. `zoom.webhooks`) or carries no identifying information at all — either way it
 * must not be shown as the meeting organizer. Zero-valued owners (all fields empty —
 * meetings that predate the field) land here too.
 */
function isServiceOrEmptyIdentity(identity: { name?: string; username?: string; email?: string }): boolean {
  const name = identity.name?.trim();
  const username = identity.username?.trim().toLowerCase();
  const email = identity.email?.trim().toLowerCase();

  if (!name && !username && !email) {
    return true;
  }

  // `split('@')[0]` takes the local part; safe here because this only runs on trusted upstream
  // identity data (a malformed multi-`@` address would just not match a skip identifier).
  const emailLocalPart = email ? email.split('@')[0] : undefined;
  return MEETING_ORGANIZER_SKIP_IDENTIFIERS.some((skip) => username === skip || email === skip || emailLocalPart === skip || name?.toLowerCase() === skip);
}

/**
 * Resolves a meeting's `owner` to the organizer display shape, or `null` when the owner
 * is absent, zero-valued (all fields empty — meetings that predate the field), or a
 * service account (ITX defaults owner to the creator, so webhook-created meetings carry
 * `zoom.webhooks`). Callers fall back to the `created_by` display on `null`.
 */
export function resolveMeetingOwner(meeting: Pick<Meeting, 'owner'> | null | undefined): MeetingUserInfo | null {
  const owner = meeting?.owner;
  if (!owner || isServiceOrEmptyIdentity(owner)) {
    return null;
  }
  return {
    name: owner.name?.trim() ?? '',
    username: owner.username?.trim() ?? '',
    email: owner.email?.trim() ?? '',
    ...(owner.profile_picture ? { profile_picture: owner.profile_picture } : {}),
  };
}

/**
 * Resolves the person to display as a meeting's organizer, in priority order:
 *   1. `meeting.owner` when set to a real human (see {@link resolveMeetingOwner}).
 *   2. `meeting.created_by` when it's a real human (not a service account, not empty).
 *   3. The first host among the supplied candidates (rare, but authoritative when present).
 *   4. `null` — nothing resolvable, so the caller omits the organizer display entirely.
 *
 * @param meeting - Any object carrying optional `owner` / `created_by` (Meeting / PastMeeting).
 * @param hosts - Optional registrant/participant candidates for the host fallback.
 */
export function resolveMeetingOrganizer(
  meeting: Pick<Meeting, 'created_by' | 'owner'> | null | undefined,
  hosts?: ReadonlyArray<MeetingHostCandidate>
): MeetingUserInfo | null {
  const owner = resolveMeetingOwner(meeting);
  if (owner) {
    return owner;
  }

  const createdBy = meeting?.created_by;
  if (createdBy && !isServiceOrEmptyIdentity(createdBy)) {
    return {
      name: createdBy.name,
      username: createdBy.username,
      email: createdBy.email,
      ...(createdBy.profile_picture ? { profile_picture: createdBy.profile_picture } : {}),
    };
  }

  const host = hosts?.find((candidate) => candidate?.host);
  if (host) {
    const name = `${host.first_name ?? ''} ${host.last_name ?? ''}`.trim();
    const username = host.username?.trim() ?? '';
    const email = host.email?.trim() ?? '';
    if (name || username || email) {
      return {
        name,
        username,
        email,
        ...(host.avatar_url ? { profile_picture: host.avatar_url } : {}),
      };
    }
  }

  return null;
}

/**
 * Display label for a resolved organizer: the full name, falling back to username,
 * then email. Returns an empty string only when none are present.
 */
export function getMeetingOrganizerDisplayName(organizer: MeetingUserInfo | null | undefined): string {
  if (!organizer) {
    return '';
  }
  return organizer.name?.trim() || organizer.username?.trim() || organizer.email?.trim() || '';
}

/**
 * Single display name for a meeting's organizer; never blank. Resolution order:
 * `owner.name`, `created_by.name`, the local part of `owner.email`, then "Linux Foundation".
 * Service-account and zero-valued identities are skipped (see {@link resolveMeetingOwner}), so a
 * webhook-created meeting reads as "Linux Foundation" rather than `zoom.webhooks`.
 */
export function organizerDisplayName(meeting: Pick<Meeting, 'created_by' | 'owner'> | null | undefined): string {
  const owner = resolveMeetingOwner(meeting);
  const createdBy = resolveMeetingOrganizer({ created_by: meeting?.created_by });
  const emailLocalPart = owner?.email?.split('@')[0]?.trim();

  return owner?.name?.trim() || createdBy?.name?.trim() || emailLocalPart || 'Linux Foundation';
}

/** Maps a host registrant/participant candidate to the organizer display shape. */
function hostToOrganizer(host: MeetingHostCandidate): MeetingUserInfo {
  const name = `${host.first_name ?? ''} ${host.last_name ?? ''}`.trim();
  return {
    name,
    username: host.username?.trim() ?? '',
    email: host.email?.trim() ?? '',
    ...(host.avatar_url ? { profile_picture: host.avatar_url } : {}),
  };
}

/** Whether two organizers refer to the same person (by username, then email, then name). */
function sameOrganizer(a: MeetingUserInfo, b: MeetingUserInfo): boolean {
  const usernameA = normalizeUsername(a.username);
  const usernameB = normalizeUsername(b.username);
  if (usernameA && usernameB) {
    return usernameA === usernameB;
  }
  const emailA = a.email?.trim().toLowerCase();
  const emailB = b.email?.trim().toLowerCase();
  if (emailA && emailB) {
    return emailA === emailB;
  }
  const nameA = a.name?.trim().toLowerCase();
  const nameB = b.name?.trim().toLowerCase();
  return !!nameA && nameA === nameB;
}

/**
 * Collects every person to attribute a meeting to, from a single unified source so the
 * "Organized by" chip and the participants/registrants modal never disagree:
 *   - The primary organizer is the human `owner` when set, replacing the `created_by` slot;
 *     otherwise the human `created_by` (see {@link resolveMeetingOrganizer}).
 *   - When host-flagged candidates are present, they ARE the organizer set (exactly what the
 *     modal badges), sorted by name — except the primary organizer always sits at index 0
 *     (prepended when not among the hosts; its matching host entry moved to the front when it
 *     is, never duplicated), because {@link buildMeetingOrganizerChip} renders element 0 as
 *     the primary.
 *   - When no hosts are supplied (e.g. summary cards that don't load the registrant list), the
 *     primary organizer is the sole entry.
 *   - Otherwise an empty array (nothing to display).
 *
 * Surfaces that show BOTH the chip and the modal must pass the same host list to each.
 */
export function collectMeetingOrganizers(
  meeting: Pick<Meeting, 'created_by' | 'owner'> | null | undefined,
  hosts?: ReadonlyArray<MeetingHostCandidate>
): MeetingUserInfo[] {
  // Owner-first, created_by fallback; deliberately no host fallback here — hosts are
  // collected separately below so the primary never duplicates the host derivation.
  const primary = resolveMeetingOwner(meeting) ?? resolveMeetingOrganizer({ created_by: meeting?.created_by });

  const hostOrganizers = (hosts ?? [])
    .filter((candidate) => candidate?.host)
    .map((host) => hostToOrganizer(host))
    .filter((organizer) => organizer.name || organizer.username || organizer.email)
    .sort((a, b) => getMeetingOrganizerDisplayName(a).localeCompare(getMeetingOrganizerDisplayName(b)));

  if (hostOrganizers.length === 0) {
    return primary ? [primary] : [];
  }

  if (!primary) {
    return hostOrganizers;
  }

  const primaryHostIndex = hostOrganizers.findIndex((organizer) => sameOrganizer(organizer, primary));
  if (primaryHostIndex === -1) {
    return [primary, ...hostOrganizers];
  }

  // The primary is also a host: move that host entry to the front (it can carry richer
  // registrant-derived data than the owner/created_by record) so the alphabetical sort can't
  // demote the owner out of the chip's primary slot.
  return [hostOrganizers[primaryHostIndex], ...hostOrganizers.filter((_, index) => index !== primaryHostIndex)];
}

/**
 * Builds a `mailto:` URL that pre-fills an email to a meeting organizer. Returns `null` when the
 * organizer has no email (caller renders the name as plain text). Subject and body are
 * percent-encoded; the address is left as a bare addr-spec.
 *
 * @param params.email - Organizer email (the mailto target).
 * @param params.meetingTitle - Meeting title (subject prefix).
 * @param params.meetingDate - Pre-formatted meeting date (subject suffix).
 * @param params.detailUrl - Meeting details page URL (body).
 */
export function buildMeetingOrganizerMailto(params: {
  email?: string | null;
  meetingTitle?: string | null;
  meetingDate?: string | null;
  detailUrl?: string | null;
}): string | null {
  const email = params.email?.trim();
  // Only emit a mailto for a conservative single-recipient address. The positive allowlist rejects
  // whitespace, separators (`,`/`;`), extra `@`, and — critically — percent escapes, so a record
  // like `victim@x.com%0D%0ABcc:attacker@x.com` can't decode into a CRLF + injected mail header.
  if (!email || !/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    return null;
  }

  const subject = [params.meetingTitle?.trim(), params.meetingDate?.trim()].filter(Boolean).join(' — ');
  const body = params.detailUrl?.trim() ?? '';

  const query: string[] = [];
  if (subject) {
    query.push(`subject=${encodeURIComponent(subject)}`);
  }
  if (body) {
    query.push(`body=${encodeURIComponent(body)}`);
  }

  return `mailto:${email}${query.length ? `?${query.join('&')}` : ''}`;
}

/**
 * Normalizes a username for viewer-identity comparison — lowercased and stripped of any
 * auth-provider prefix (e.g. `auth0|`), so an OIDC `sub` still matches a plain LFID.
 */
export function normalizeUsername(username: string | null | undefined): string {
  return (username ?? '').trim().toLowerCase().split('|').pop() ?? '';
}

/**
 * Whether a resolved organizer IS the current viewer — the single comparison behind both the
 * chip's "you" variant and the My Meetings dashboard's "Organized by me" filter, so the two can never disagree.
 * An absent/empty viewer never matches (a logged-out or unresolved viewer must not match every
 * meeting).
 */
function isViewerOrganizer(organizer: MeetingUserInfo, viewerUsername?: string | null): boolean {
  const viewer = normalizeUsername(viewerUsername);
  return !!viewer && normalizeUsername(organizer.username) === viewer;
}

/**
 * Whether the viewer is one of the meeting's organizers — the predicate behind the "Organized by
 * me" filter on My Meetings (LFXV2-2824). Deliberately derived from `owner`/`created_by` (via
 * {@link collectMeetingOrganizers}) and NOT from `meeting.organizer`: that flag is a per-viewer FGA
 * access check ("can I manage this") that includes inherited grants, so staff would match meetings
 * they never created — contradicting the "Organized by you" chip on the same card.
 *
 * Callers without a `hosts` list (e.g. the My Meetings list filter, which filters ahead of any
 * per-card registrants fetch) only ever match on `owner`/`created_by`. A real Zoom co-host who
 * isn't the creator therefore won't match here even though the chip on their own card would
 * recognize them as "you" once that card's registrants drawer resolves hosts — an accepted gap,
 * since matching it at list-filter time would mean fetching registrants for every meeting up front.
 *
 * @param meeting - Any object carrying optional `owner` / `created_by` (Meeting / PastMeeting).
 * @param viewerUsername - The current user's username/LFID (prefix-tolerant, case-insensitive).
 * @param hosts - Optional host candidates, when the surface has them (see collectMeetingOrganizers).
 */
export function isMeetingOrganizedByViewer(
  meeting: Pick<Meeting, 'created_by' | 'owner'> | null | undefined,
  viewerUsername?: string | null,
  hosts?: ReadonlyArray<MeetingHostCandidate>
): boolean {
  return collectMeetingOrganizers(meeting, hosts).some((organizer) => isViewerOrganizer(organizer, viewerUsername));
}

/**
 * Whether the explicit hide-declined filter excludes this meeting.
 * @description A decline covering every date ({@link isMeetingDeclinedForAllOccurrences}) hides the
 * meeting only when the user requests it, except when the viewer organizes it: they still run
 * the series and must be able to find it.
 */
export function isMeetingHiddenAsDeclined(
  meeting: Pick<Meeting, 'my_rsvp' | 'created_by' | 'owner'> | null | undefined,
  viewerUsername?: string | null
): boolean {
  return isMeetingDeclinedForAllOccurrences(meeting) && !isMeetingOrganizedByViewer(meeting, viewerUsername);
}

/**
 * Builds the "Organized by" chip view model from resolved organizers, the viewer's username, and
 * the meeting context needed to pre-fill a `mailto:` per organizer. Returns `null` when there are
 * no organizers so the caller omits the chip entirely.
 *
 * @param organizers - Resolved organizers (see {@link collectMeetingOrganizers}).
 * @param viewerUsername - The current user's username, for the "you" variant (never linked).
 * @param mailtoContext - Meeting title / formatted date / details URL for the mailto subject+body.
 */
export function buildMeetingOrganizerChip(
  organizers: ReadonlyArray<MeetingUserInfo>,
  viewerUsername?: string | null,
  mailtoContext: { meetingTitle?: string | null; meetingDate?: string | null; detailUrl?: string | null } = {}
): MeetingOrganizerChipModel | null {
  if (!organizers.length) {
    return null;
  }

  const toLink = (organizer: MeetingUserInfo, index: number): MeetingOrganizerLink => {
    const isYou = isViewerOrganizer(organizer, viewerUsername);
    const name = getMeetingOrganizerDisplayName(organizer);
    return {
      // Suffix the identity with its position so two name-only organizers sharing a display name
      // still get distinct @for track keys (avoids Angular's duplicate-key diagnostic / DOM reuse).
      key: `${organizer.username?.trim() || organizer.email?.trim() || name}#${index}`,
      name,
      isYou,
      // "you" is never a mailto link (emailing yourself makes no sense); others link when they have an email.
      mailto: isYou ? null : buildMeetingOrganizerMailto({ email: organizer.email, ...mailtoContext }),
    };
  };

  return {
    count: organizers.length,
    primary: toLink(organizers[0], 0),
    overflow: organizers.slice(1).map((organizer, index) => toLink(organizer, index + 1)),
  };
}

/**
 * Whether a participant/registrant has no meaningful name — empty or a placeholder like
 * "unknown" / "[unknown]". Used to sink such rows to the BOTTOM of people lists (organizers
 * float to top; broken records must not sit directly beneath them).
 */
export function isUnresolvableParticipantName(first?: string | null, last?: string | null): boolean {
  const tokens = [first, last].map((token) => (token ?? '').trim().toLowerCase());
  const meaningful = tokens.filter((token) => token && token !== 'unknown' && token !== '[unknown]');
  return meaningful.length === 0;
}

/**
 * Orders a people list into three tiers so organizers stay at the top and broken rows at the bottom:
 * hosts (organizers) first, then normally-named people, then unresolvable "[unknown]" records.
 * Within a tier, orders by first name. Shared by the registrants/participants modal and the
 * past-meeting details table so the ordering rule lives in one place.
 */
export function compareMeetingPeopleByHostThenName<T extends { host?: boolean; first_name?: string | null; last_name?: string | null }>(a: T, b: T): number {
  const rank = (person: T): number => {
    // Hosts always float to the top, even when their upstream name is empty/[unknown];
    // only non-host unresolvable rows sink to the bottom.
    if (person.host) {
      return 0;
    }
    return isUnresolvableParticipantName(person.first_name, person.last_name) ? 2 : 1;
  };
  const rankDelta = rank(a) - rank(b);
  if (rankDelta !== 0) {
    return rankDelta;
  }
  return a.first_name?.localeCompare(b.first_name ?? '') ?? 0;
}

/**
 * Lowercased keys (email or username) of the meeting's listed organizers, for {@link resolveMeetingGuestRole}.
 * @description The meeting's `organizers` list is typed as usernames on read and emails on create, so a guest
 * is matched on either. People who organize through project permissions are not in the list.
 */
export function buildMeetingOrganizerKeys(organizers: readonly string[] | null | undefined): Set<string> {
  return new Set((organizers ?? []).map((key) => key?.trim().toLowerCase()).filter(Boolean));
}

/**
 * Which role label a guest carries: `organizer` for a listed organizer, `host` for a guest marked as a Meeting
 * Host who is not one, otherwise `null`. An organizer counts as a host already, so a listed organizer is never
 * reported as a host, whatever their `host` flag says.
 */
export function resolveMeetingGuestRole(person: MeetingHostCandidate, organizerKeys: ReadonlySet<string>): MeetingGuestRole {
  const email = person.email?.trim().toLowerCase();
  const username = person.username?.trim().toLowerCase();

  if ((email && organizerKeys.has(email)) || (username && organizerKeys.has(username))) {
    return 'organizer';
  }

  return person.host ? 'host' : null;
}

/**
 * Drops null/blank committee entries from a meeting payload.
 *
 * PrimeNG MultiSelect builds its trigger label with `label += getLabelByValue(...)`.
 * Unmatched values return JS `null`, and `'' + null === 'null'`, so a committees
 * array of `[null]` / `{ uid: null }` renders the literal label "null" instead of
 * the empty placeholder (GH-1430).
 */
export function sanitizeMeetingCommittees(committees: ReadonlyArray<MeetingCommittee | null | undefined> | null | undefined): MeetingCommittee[] {
  if (!Array.isArray(committees) || committees.length === 0) {
    return [];
  }

  return committees.filter((committee): committee is MeetingCommittee => Boolean(committee?.uid?.trim()));
}

/**
 * Drops null/blank committee UIDs from a MultiSelect form value so the control
 * stays `[]` rather than `[null]` / `[undefined]`.
 */
export function sanitizeMeetingCommitteeUids(uids: ReadonlyArray<string | null | undefined> | null | undefined): string[] {
  if (!Array.isArray(uids) || uids.length === 0) {
    return [];
  }

  return uids.filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0);
}

/** Maps display voting statuses (committee domain) to the meeting API's snake_case vocabulary, dropping unknowns. */
export function toMeetingApiVotingStatuses(statuses: ReadonlyArray<string | null | undefined> | null | undefined): MeetingAllowedVotingStatus[] {
  if (!Array.isArray(statuses) || statuses.length === 0) {
    return [];
  }

  const mapped = statuses.map((status) => (status ? COMMITTEE_TO_MEETING_VOTING_STATUS[status as CommitteeMemberVotingStatus] : undefined));
  return [...new Set(mapped.filter((status): status is MeetingAllowedVotingStatus => Boolean(status)))];
}

/** Maps meeting API voting statuses back to display values ('none' collapses to Observer), dropping unknowns. */
export function fromMeetingApiVotingStatuses(statuses: ReadonlyArray<string | null | undefined> | null | undefined): CommitteeMemberVotingStatus[] {
  if (!Array.isArray(statuses) || statuses.length === 0) {
    return [];
  }

  // Fall back to a direct display-value match so rows stored pre-migration still hydrate.
  const mapped = statuses.map((status) => {
    if (!status) return undefined;
    const mappedStatus = MEETING_TO_COMMITTEE_VOTING_STATUS[status as MeetingAllowedVotingStatus];
    if (mappedStatus) return mappedStatus;
    if (!Object.values(CommitteeMemberVotingStatus).includes(status as CommitteeMemberVotingStatus)) return undefined;
    // Legacy 'None' collapses to Observer like 'none' does — None is not selectable in meeting forms.
    return status === CommitteeMemberVotingStatus.NONE ? CommitteeMemberVotingStatus.OBSERVER : (status as CommitteeMemberVotingStatus);
  });
  return [...new Set(mapped.filter((status): status is CommitteeMemberVotingStatus => Boolean(status)))];
}

/** Canonicalizes a stored status list to the deduped meeting-API vocabulary, mapping pre-migration display values. */
export function normalizeMeetingApiVotingStatuses(statuses: ReadonlyArray<string | null | undefined> | null | undefined): MeetingAllowedVotingStatus[] {
  return toMeetingApiVotingStatuses(fromMeetingApiVotingStatuses(statuses));
}

/** Stable roster-selection identity: group order, labels, and equivalent status spellings do not change coverage. */
export function getMeetingCommitteeSelectionKey(committees: ReadonlyArray<MeetingCommittee | null | undefined> | null | undefined): string {
  return JSON.stringify(
    sanitizeMeetingCommittees(committees)
      .map((committee) => JSON.stringify([committee.uid, normalizeMeetingApiVotingStatuses(committee.allowed_voting_statuses).sort()]))
      .sort()
  );
}

/**
 * Whether the voting-status filter applies to the current group selection.
 * @description Uses option metadata when every selected group is present in `options`. An empty
 * selection is not missing metadata — there is nothing to filter. When any selected group is
 * unresolved (empty or failed options load, or a mixed known/unknown set), a non-empty saved
 * filter is metadata-independent evidence that voting filtering was configured. Fail-safe is
 * "keep the filter": too few guests is visible, too many is not.
 */
export function meetingSelectionHasVotingFilter(
  selectedIds: ReadonlyArray<string>,
  options: ReadonlyArray<{ uid: string; enable_voting?: boolean }>,
  savedVotingStatusCount: number
): boolean {
  if (selectedIds.length === 0) {
    return false;
  }

  const optionUids = new Set(options.map((option) => option.uid));
  const allResolved = selectedIds.every((id) => optionUids.has(id));
  const selected = new Set(selectedIds);
  const known = options.filter((option) => selected.has(option.uid));

  if (!allResolved) {
    return known.some((option) => option.enable_voting) || savedVotingStatusCount > 0;
  }

  return known.some((option) => option.enable_voting);
}

/**
 * Reconciles an optimistic "additional registrants" pad against a freshly-refetched roster.
 *
 * The join page bumps `pad` immediately when a guest is added (before query-service indexing has
 * caught up) and snapshots the pre-add roster length as `before`. Once the roster refetch lands,
 * only the rows it has actually absorbed (`current - before`) should come off the pad — clearing
 * the whole pad whenever *any* growth is observed double-counts rows the refetch hasn't indexed
 * yet (GH-1731). `before` is rebased to `current` so a still-pending remainder converges on the
 * next refetch instead of comparing against a stale snapshot.
 *
 * `before === null` means the pad was added without a confirmed roster baseline (e.g. no
 * successful fetch had landed yet for this meeting) — the caller couldn't tell how many of the
 * added rows this fetch already reflects, so treat this fetch as establishing the baseline rather
 * than as absorption. Comparing against an unconfirmed baseline (like 0) would otherwise credit an
 * unrelated roster size to "absorbed" and zero out the pad before the added guests are indexed.
 *
 * Known limitation, both directions: this is a bare count-delta heuristic with no visibility into
 * *which* rows a refetch actually contains, so the null-baseline path can misfire either way once
 * this establishing fetch lands. If it already reflects the just-added guests, they get credited a
 * second time and the pad never comes off (permanent overcount) until an unrelated roster change
 * happens to absorb it. If it doesn't yet reflect them, nothing here schedules a follow-up refetch
 * on its own — the pad only converges when some other user action (another add, a registration)
 * re-triggers `registrantsRefresh$`. Fully resolving either requires reconciling against the
 * identity of the specific rows this client added (e.g. by email/uid) rather than a count, which is
 * a materially larger change to the add-guest event contract and out of scope here — the same
 * trade-off already accepted for the confirmed-baseline path (see PR #1748 review thread on
 * concurrent roster growth).
 */
export function reconcileOptimisticPad(state: { pad: number; before: number | null; current: number }): {
  pad: number;
  before: number | null;
} {
  if (state.before === null) {
    return { pad: state.pad, before: state.pad > 0 ? state.current : null };
  }

  const absorbed = Math.max(0, state.current - state.before);
  const pad = Math.max(0, state.pad - absorbed);
  return { pad, before: pad === 0 ? null : state.current };
}

/**
 * Meeting types the given persona may pick when creating a meeting.
 * @description Shared by every create surface — the composer's type select and the dashboard's Quick
 * start menu — so a persona can't reach a type through one entry point that the other hides.
 * `hydratedMeetingType` is the type already stored on the meeting being edited: it stays selectable
 * even when the persona couldn't have created it, or editing would silently drop it.
 */
export function getSelectableMeetingTypeOptions(persona: PersonaType, hydratedMeetingType: MeetingType | null = null): CardSelectorOption<MeetingType>[] {
  if (persona !== 'maintainer') {
    return MEETING_TYPE_OPTIONS;
  }

  return MEETING_TYPE_OPTIONS.filter((option) => MAINTAINER_MEETING_TYPES.includes(option.value) || option.value === hydratedMeetingType);
}

/**
 * Merges the responses of a batch registrant operation that was split into several requests.
 * @description Successes and failures are concatenated in request order and the summary counts are
 * summed, so callers see one response regardless of how many chunks the batch was sent in. An empty
 * input yields empty arrays and zero counts.
 */
export function mergeBatchRegistrantResponses<T>(responses: BatchRegistrantOperationResponse<T>[]): BatchRegistrantOperationResponse<T> {
  return responses.reduce<BatchRegistrantOperationResponse<T>>(
    (merged, response) => ({
      successes: [...merged.successes, ...response.successes],
      failures: [...merged.failures, ...response.failures],
      summary: {
        total: merged.summary.total + response.summary.total,
        successful: merged.summary.successful + response.summary.successful,
        failed: merged.summary.failed + response.summary.failed,
      },
      // Only present once a chunk reports one, so a batch without any keeps the exact shape it had before.
      ...(merged.without_group || response.without_group ? { without_group: [...(merged.without_group ?? []), ...(response.without_group ?? [])] } : {}),
    }),
    { successes: [], failures: [], summary: { total: 0, successful: 0, failed: 0 } }
  );
}

/** How many guests the group notice names before it falls back to a count. */
const GUESTS_WITHOUT_GROUP_NAMED_LIMIT = 5;

/**
 * The organizer-facing sentence for guests who were added without their group link.
 * @description Names each group and its guests (up to `GUESTS_WITHOUT_GROUP_NAMED_LIMIT` per group, then a count),
 * and says the guests are on the meeting as direct guests. Returns null when there is nothing to report.
 */
export function describeGuestsWithoutGroup(guests: GuestWithoutGroup[] | undefined): string | null {
  if (!guests || guests.length === 0) {
    return null;
  }

  const byGroup = new Map<string, { name: string; emails: string[] }>();
  for (const guest of guests) {
    const entry = byGroup.get(guest.committee_uid) ?? { name: guest.committee_name?.trim() || 'a group', emails: [] };
    if (!entry.emails.includes(guest.email)) {
      entry.emails.push(guest.email);
    }
    byGroup.set(guest.committee_uid, entry);
  }

  const parts = [...byGroup.values()].map(({ name, emails }) => {
    const named = emails.slice(0, GUESTS_WITHOUT_GROUP_NAMED_LIMIT).join(', ');
    const rest = emails.length - GUESTS_WITHOUT_GROUP_NAMED_LIMIT;
    return `${name}: ${rest > 0 ? `${named} and ${rest} more` : named}`;
  });

  return `Added to the meeting as direct guests, without being linked to their group (${parts.join('; ')}). They still receive the invitation, but will not show under the group.`;
}

/**
 * Whether `value` has the shape of a batch registrant operation response.
 * @description The BFF answers a batch whose every item failed with a 400 that still carries this body,
 * so an HTTP error alone does not mean the request produced no per-item results.
 */
export function isBatchRegistrantOperationResponse<T>(value: unknown): value is BatchRegistrantOperationResponse<T> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { successes, failures, summary } = value as Partial<Record<keyof BatchRegistrantOperationResponse<T>, unknown>>;
  if (!Array.isArray(successes) || !Array.isArray(failures) || typeof summary !== 'object' || summary === null) {
    return false;
  }

  const { total, successful, failed } = summary as Partial<Record<keyof BatchRegistrantOperationResponse<T>['summary'], unknown>>;
  return typeof total === 'number' && typeof successful === 'number' && typeof failed === 'number';
}

/**
 * Confirmation text for a user removing themselves from a meeting. A committee invitee is told the committee
 * will not add them back, since the removal is recorded and committee syncs honor it. An organizer is told the
 * removal only ends their invitation, not their organizer access.
 */
export function getMeetingSelfRemovalMessage(title: string, options: { viaCommittee?: boolean; organizer?: boolean } = {}): string {
  return [
    `Remove yourself from "${title}"? You will no longer be invited to any occurrence and will lose your RSVP.`,
    ...getMeetingSelfRemovalNotes(options),
  ].join(' ');
}

/** The question of the meetings home Remove Yourself dialog, with curly quotes; its notes are listed under it. */
export function getMeetingSelfRemovalQuestion(title: string): string {
  return `Remove yourself from “${title}”? You will no longer be invited to any occurrence and will lose your RSVP.`;
}

/** What stays after a self-removal: organizer access, and the committee membership that will no longer invite them. */
export function getMeetingSelfRemovalNotes(options: { viaCommittee?: boolean; organizer?: boolean } = {}): string[] {
  const notes: string[] = [];
  if (options.organizer) notes.push('You will still be an organizer of this meeting.');
  if (options.viaCommittee) notes.push("You stay in the committee, but it won't invite you to this meeting again.");
  return notes;
}

/** The question of the Resend Your Invitation dialog shown before an invitee resends their own invite, with curly quotes. */
export function getMeetingOwnResendQuestion(title: string): string {
  return `Resend your invitation to “${title}”? We'll email it to your own address again.`;
}

/**
 * Whether an API error message is the meetings API refusing a start beyond Zoom's 12-month expiry (PCC-1739).
 * @description The API's reason is a sentence, so the shared sentence in `ZOOM_EXPIRY_REFUSAL_MARKER` is what is matched.
 */
export function isZoomExpiryRefusal(message: string | null | undefined): boolean {
  return !!message && message.includes(ZOOM_EXPIRY_REFUSAL_MARKER);
}
