// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// meeting.utils transitively imports @angular/common/http (HttpParams), whose declarations need the
// Angular JIT compiler when loaded outside an Angular bootstrap (as under Vitest). Importing the
// compiler first provides that facade so the module can be imported.
import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeMemberVotingStatus, PollStatus, RecurrenceType } from '../enums';
import {
  CANCELLED_COLOR,
  lfxColors,
  MEETING_TYPE_COLORS,
  PAST_MEETING_CALENDAR_COLOR,
  PAST_SURVEY_CALENDAR_COLOR,
  PAST_VOTE_CALENDAR_COLOR,
  SURVEY_COLOR,
  VOTE_COLOR,
} from '../constants';
import type {
  BatchRegistrantOperationResponse,
  CustomRecurrencePattern,
  Meeting,
  MeetingCommittee,
  MeetingOccurrence,
  MeetingRecurrence,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeeting,
  PastMeetingSummary,
  PastOccurrenceSummary,
  QueryServiceItem,
  Vote,
} from '../interfaces';
import {
  getLatestResetSequence,
  resolveRsvpFreshnessOccurrenceId,
  getMeetingPreviousRsvpHint,
  selectMeetingPreviousRsvp,
  selectMeetingRsvp,
  buildCommitteeCadenceSummary,
  buildMeetingOccurrenceOptions,
  buildMeetingOccurrenceRoute,
  buildOccurrenceNavTimeline,
  formatMeetingOccurrenceLabel,
  getMeetingOwnResendQuestion,
  getMeetingSelfRemovalMessage,
  getMeetingSelfRemovalNotes,
  getMeetingSelfRemovalQuestion,
  getMeetingSeriesUid,
  buildMeetingOrganizerChip,
  buildMeetingOrganizerKeys,
  buildMeetingOrganizerMailto,
  buildImportSummary,
  buildRecurrenceNeverEndDate,
  buildRecurrenceSummary,
  collectMeetingOrganizers,
  compareMeetingPeopleByHostThenName,
  convertRecurrenceToPattern,
  countMeetingDatesBefore,
  extractRegistrantEmails,
  filterUnlistedEmails,
  fromMeetingApiVotingStatuses,
  getMeetingOrganizerDisplayName,
  getMeetingCommitteeSelectionKey,
  hasUpcomingOccurrenceEnded,
  isCalendarDeadlinePast,
  isMeetingAccepted,
  isMeetingDeclinedForAllOccurrences,
  isMeetingHiddenAsDeclined,
  isMeetingInviteResponsesEnabled,
  isMeetingOccurrenceCancelled,
  isMeetingOrganizedByViewer,
  isOccurrencePast,
  isPastMeetingCompositeId,
  isUnresolvableParticipantName,
  isBatchRegistrantOperationResponse,
  isVoteCalendarEventPast,
  describeGuestsWithoutGroup,
  mergeBatchRegistrantResponses,
  organizerDisplayName,
  normalizeIndexedMeetingAiSummary,
  normalizeIndexedMeetingInviteResponses,
  normalizeMeetingApiVotingStatuses,
  reconcileOptimisticPad,
  resolveMeetingGuestRole,
  resolveMeetingOrganizer,
  resolveMeetingOwner,
  resolveMeetingCalendarColors,
  resolveOccurrenceRecurrence,
  resolveGuestListOccurrenceId,
  resolveRsvpOccurrenceId,
  resolveShownOccurrenceId,
  resolveSurveyCalendarColors,
  resolveVoteCalendarColors,
  sanitizeMeetingCommittees,
  sanitizeMeetingCommitteeUids,
  selectCommitteeCadenceMeeting,
  selectNextUpcomingMeeting,
  selectPrimaryPastMeetingSummary,
  sortPastMeetingsDescending,
  toMeetingApiVotingStatuses,
  meetingSelectionHasVotingFilter,
  transformV1SummaryToV2,
  isZoomExpiryRefusal,
} from './meeting.utils';

/**
 * Canonical Meeting fixture defaults. Every required field on the `Meeting` interface is set with a
 * placeholder value so tests supply only the overrides they assert on; a required field added to
 * `Meeting` fails these tests at compile time rather than silently defaulting to `undefined`
 * (the whole point of typing spec fixtures — see #2709 and `tsconfig.spec.json`).
 */
function buildMeetingFixture(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: '',
    created_at: '',
    modified_at: '',
    project_uid: '',
    start_time: '',
    duration: 0,
    timezone: '',
    title: '',
    description: '',
    recurrence: null,
    committees: [],
    meeting_type: null,
    visibility: null,
    restricted: null,
    recording_enabled: null,
    transcript_enabled: null,
    youtube_upload_enabled: null,
    artifact_visibility: null,
    cancel_on_committee_removal: null,
    organizers: [],
    password: null,
    invited: false,
    occurrences: [],
    ...overrides,
  };
}

/**
 * Canonical PastMeeting fixture defaults, extending {@link meeting} with `PastMeeting`'s additional
 * required fields (`scheduled_start_time`, `scheduled_end_time`, `meeting_id`, `occurrence_id`,
 * `platform_meeting_id`, `sessions`).
 */
function pastMeeting(overrides: Partial<PastMeeting> = {}): PastMeeting {
  return {
    ...buildMeetingFixture(),
    scheduled_start_time: '',
    scheduled_end_time: '',
    meeting_id: '',
    occurrence_id: '',
    platform_meeting_id: '',
    sessions: [],
    ...overrides,
  };
}

/**
 * Canonical MeetingOccurrence fixture defaults. Every required field is set with a placeholder so
 * tests supply only what they assert on, and a required field added to `MeetingOccurrence` fails
 * these tests at compile time rather than being silently absorbed by `as MeetingOccurrence` on an
 * incomplete object literal.
 */
function occurrence(overrides: Partial<MeetingOccurrence> = {}): MeetingOccurrence {
  return {
    occurrence_id: '',
    start_time: '',
    duration: 0,
    ...overrides,
  };
}

const ids = (meetings: PastMeeting[]): string[] => meetings.map((m) => m.id);

describe('sortPastMeetingsDescending', () => {
  it('orders past meetings most-recent-first by scheduled_start_time', () => {
    const input = [
      pastMeeting({ id: 'oldest', scheduled_start_time: '2026-01-01T10:00:00Z' }),
      pastMeeting({ id: 'newest', scheduled_start_time: '2026-03-01T10:00:00Z' }),
      pastMeeting({ id: 'middle', scheduled_start_time: '2026-02-01T10:00:00Z' }),
    ];

    expect(ids(sortPastMeetingsDescending(input))).toEqual(['newest', 'middle', 'oldest']);
  });

  it('falls back to start_time when scheduled_start_time is absent', () => {
    // `PastMeeting.scheduled_start_time` is typed as required, but `sortPastMeetingsDescending`
    // defensively handles a missing field via `a.scheduled_start_time ?? a.start_time`. Deleting
    // the field on the canonical fixture is what exercises that fallback branch — a canonical
    // default of an empty string would be truthy for `??` and silently miss the fallback.
    const withoutScheduled = (partial: { id: string; start_time: string }): PastMeeting => {
      const fixture = pastMeeting(partial);
      // @ts-expect-error — intentionally clearing a required field to exercise the ?? fallback
      delete fixture.scheduled_start_time;
      return fixture;
    };
    const input = [withoutScheduled({ id: 'a', start_time: '2026-01-01T10:00:00Z' }), withoutScheduled({ id: 'b', start_time: '2026-05-01T10:00:00Z' })];

    expect(ids(sortPastMeetingsDescending(input))).toEqual(['b', 'a']);
  });

  it('prefers scheduled_start_time over start_time when both are present', () => {
    const input = [
      // start_time would sort this first, but scheduled_start_time (the authoritative field) is older
      pastMeeting({ id: 'scheduled-older', scheduled_start_time: '2026-01-01T10:00:00Z', start_time: '2026-09-01T10:00:00Z' }),
      pastMeeting({ id: 'scheduled-newer', scheduled_start_time: '2026-06-01T10:00:00Z', start_time: '2026-02-01T10:00:00Z' }),
    ];

    expect(ids(sortPastMeetingsDescending(input))).toEqual(['scheduled-newer', 'scheduled-older']);
  });

  it('does not mutate the input array', () => {
    const input = [
      pastMeeting({ id: 'oldest', scheduled_start_time: '2026-01-01T10:00:00Z' }),
      pastMeeting({ id: 'newest', scheduled_start_time: '2026-03-01T10:00:00Z' }),
    ];
    const originalOrder = ids(input);

    sortPastMeetingsDescending(input);

    expect(ids(input)).toEqual(originalOrder);
  });

  it('returns an empty array unchanged', () => {
    expect(sortPastMeetingsDescending([])).toEqual([]);
  });

  it('keeps a globally descending order when pages are appended out of date order (paginated case)', () => {
    // Mirrors the dashboard scan: a name-cursor page may arrive with meetings more recent than
    // ones already loaded, so the merged accumulator must be re-sorted to stay most-recent-first.
    const page1 = [
      pastMeeting({ id: 'p1-feb', scheduled_start_time: '2026-02-01T10:00:00Z' }),
      pastMeeting({ id: 'p1-jan', scheduled_start_time: '2026-01-01T10:00:00Z' }),
    ];
    const page2 = [
      pastMeeting({ id: 'p2-may', scheduled_start_time: '2026-05-01T10:00:00Z' }),
      pastMeeting({ id: 'p2-mar', scheduled_start_time: '2026-03-01T10:00:00Z' }),
    ];

    const merged = sortPastMeetingsDescending([...page1, ...page2]);

    expect(ids(merged)).toEqual(['p2-may', 'p2-mar', 'p1-feb', 'p1-jan']);
  });
});

describe('resolveRsvpOccurrenceId', () => {
  const recurringMeeting = buildMeetingFixture({
    recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' },
    occurrences: [
      { occurrence_id: '1785247200', start_time: '2026-07-28T14:00:00Z', duration: 60 },
      { occurrence_id: '1785852000', start_time: '2026-08-04T14:00:00Z', duration: 60 },
    ],
    cancelled_occurrences: [],
  });

  const nonRecurringMeeting = buildMeetingFixture({ recurrence: null, occurrences: [] });

  it('returns undefined for non-recurring meetings', () => {
    expect(resolveRsvpOccurrenceId(nonRecurringMeeting, { occurrenceId: '1785247200' })).toBeUndefined();
  });

  it('prefers an explicit occurrence id string', () => {
    expect(resolveRsvpOccurrenceId(recurringMeeting, { occurrenceId: '1785852000' })).toBe('1785852000');
  });

  it('prefers an explicit occurrence object', () => {
    expect(
      resolveRsvpOccurrenceId(recurringMeeting, {
        occurrence: occurrence({ occurrence_id: '1785852000', start_time: '2026-08-04T14:00:00Z', duration: 60 }),
      })
    ).toBe('1785852000');
  });

  it('falls through empty occurrenceId to occurrence object id', () => {
    expect(
      resolveRsvpOccurrenceId(recurringMeeting, {
        occurrenceId: '',
        occurrence: occurrence({ occurrence_id: '1785852000', start_time: '2026-08-04T14:00:00Z', duration: 60 }),
      })
    ).toBe('1785852000');
  });

  it('falls back to getCurrentOrNextOccurrence when no occurrence context is supplied', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'));
    try {
      const firstStart = new Date('2026-01-20T14:00:00.000Z');
      const secondStart = new Date('2026-01-27T14:00:00.000Z');
      const firstOccurrenceId = String(Math.floor(firstStart.getTime() / 1000));
      const fixture = buildMeetingFixture({
        recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' },
        occurrences: [
          { occurrence_id: firstOccurrenceId, start_time: firstStart.toISOString(), duration: 60 },
          {
            occurrence_id: String(Math.floor(secondStart.getTime() / 1000)),
            start_time: secondStart.toISOString(),
            duration: 60,
          },
        ],
        cancelled_occurrences: [],
      });

      expect(resolveRsvpOccurrenceId(fixture)).toBe(firstOccurrenceId);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('resolveGuestListOccurrenceId (#7903)', () => {
  const NEXT_START = '2030-03-07T15:00:00Z';
  const NEXT_ID = String(Date.parse(NEXT_START) / 1000);
  const LISTED = occurrence({ occurrence_id: '1900000000', start_time: new Date(1900000000000).toISOString(), duration: 60 });
  const recurrence: Meeting['recurrence'] = { type: RecurrenceType.WEEKLY, repeat_interval: 1 };

  it.each([
    ['a given occurrence', { recurrence, next_occurrence_start_time: NEXT_START }, LISTED, LISTED.occurrence_id],
    ['the next listed occurrence', { recurrence, occurrences: [LISTED] }, null, LISTED.occurrence_id],
    ['the shown next date when no occurrences are listed', { recurrence, occurrences: [], next_occurrence_start_time: NEXT_START }, null, NEXT_ID],
    ['nothing when a series has no known date', { recurrence, occurrences: [] }, null, undefined],
    ['nothing when the next date cannot be read', { recurrence, next_occurrence_start_time: 'not-a-date' }, null, undefined],
    ['nothing for a one-time meeting', { next_occurrence_start_time: NEXT_START }, null, undefined],
  ])('resolves %s', (_label, overrides, given, expected) => {
    const meeting = buildMeetingFixture({ id: 'm-1', start_time: '2029-01-04T15:00:00Z', ...overrides });
    expect(resolveGuestListOccurrenceId(meeting, given)).toBe(expected);
  });
});

describe('resolveShownOccurrenceId', () => {
  const NEXT_START = '2030-03-07T15:00:00Z';
  const NEXT_START_SECONDS = String(Date.parse(NEXT_START) / 1000);
  const weekly = { recurrence: { type: 'weekly' } } as unknown as Partial<Meeting>;
  const meeting = (overrides: Partial<Meeting> = {}): Meeting => ({ id: 'm-1', start_time: '2029-01-04T15:00:00Z', ...overrides }) as Meeting;

  it('uses an explicitly given occurrence over everything else', () => {
    const shown = meeting({ ...weekly, next_occurrence_start_time: NEXT_START });

    expect(resolveShownOccurrenceId(shown, { occurrence_id: 'explicit-1', start_time: '2030-04-01T15:00:00Z' } as MeetingOccurrence)).toBe('explicit-1');
  });

  it('finds the meeting occurrence that starts at the date the card shows when no occurrence is passed', () => {
    const shown = meeting({
      ...weekly,
      next_occurrence_start_time: NEXT_START,
      occurrences: [
        { occurrence_id: 'occ-earlier', start_time: '2030-02-28T15:00:00Z', duration: 60 },
        { occurrence_id: 'occ-next', start_time: NEXT_START, duration: 60 },
      ] as MeetingOccurrence[],
    });

    expect(resolveShownOccurrenceId(shown)).toBe('occ-next');
  });

  it("falls back to the shown start's Unix seconds when the list has no matching occurrence (LFXV2-2054)", () => {
    expect(resolveShownOccurrenceId(meeting({ ...weekly, next_occurrence_start_time: NEXT_START, occurrences: [] }))).toBe(NEXT_START_SECONDS);
    expect(resolveShownOccurrenceId(meeting({ ...weekly, next_occurrence_start_time: NEXT_START }))).toBe(NEXT_START_SECONDS);
  });

  it('matches an occurrence whose start is written with a different but equal timestamp format', () => {
    const shown = meeting({
      ...weekly,
      next_occurrence_start_time: NEXT_START,
      occurrences: [{ occurrence_id: 'occ-next', start_time: '2030-03-07T15:00:00.000Z', duration: 60 }] as MeetingOccurrence[],
    });

    expect(resolveShownOccurrenceId(shown)).toBe('occ-next');
  });

  it('resolves to null for a one-time meeting, which has no occurrences to tell apart', () => {
    expect(resolveShownOccurrenceId(meeting())).toBeNull();
  });

  it('resolves to null when the shown start cannot be parsed', () => {
    expect(resolveShownOccurrenceId(meeting({ ...weekly, next_occurrence_start_time: 'not-a-date' }))).toBeNull();
  });
});

describe('resolveOccurrenceRecurrence', () => {
  // Top-level series rule: monthly on the 1st Thursday (the original, intentionally-stale cadence).
  const monthly: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_week: 1, monthly_week_day: 5 };
  // Per-occurrence override stamped after an all_following cadence change: quarterly on the 1st Thursday.
  const quarterly: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 3, monthly_week: 1, monthly_week_day: 5 };

  const withRecurrence = (recurrence?: MeetingRecurrence | null): MeetingOccurrence =>
    occurrence({ occurrence_id: '1786039200', start_time: '2026-08-06T18:00:00Z', duration: 60, recurrence });

  const meeting = (recurrence: MeetingRecurrence | null): Pick<Meeting, 'recurrence'> => ({ recurrence });

  it('prefers the occurrence-level recurrence override when present', () => {
    expect(resolveOccurrenceRecurrence(meeting(monthly), withRecurrence(quarterly))).toBe(quarterly);
  });

  it('falls back to the top-level recurrence when the occurrence has none', () => {
    expect(resolveOccurrenceRecurrence(meeting(monthly), withRecurrence(null))).toBe(monthly);
    expect(resolveOccurrenceRecurrence(meeting(monthly), withRecurrence(undefined))).toBe(monthly);
  });

  it('falls back to the top-level recurrence when no occurrence is supplied', () => {
    expect(resolveOccurrenceRecurrence(meeting(monthly), null)).toBe(monthly);
    expect(resolveOccurrenceRecurrence(meeting(monthly))).toBe(monthly);
  });

  it('is null-safe when neither the occurrence nor the meeting carries a recurrence', () => {
    expect(resolveOccurrenceRecurrence(meeting(null), withRecurrence(null))).toBeNull();
    expect(resolveOccurrenceRecurrence(meeting(null), null)).toBeNull();
  });

  it('end-to-end label (meeting 92079944361): stale monthly top-level + quarterly occurrence override yields "Quarterly on the 1st Thursday"', () => {
    // Mirrors the pipe: the resolved recurrence is fed to buildRecurrenceSummary after the
    // monthly/day-of-week shape is applied. The override (repeat_interval=3) must win over the
    // stale top-level monthly rule so the label reads "Quarterly", not "Monthly".
    const resolved = resolveOccurrenceRecurrence(meeting(monthly), withRecurrence(quarterly));
    const pattern = { ...resolved, patternType: 'monthly', monthlyType: 'dayOfWeek', endType: 'never' } as CustomRecurrencePattern;

    expect(buildRecurrenceSummary(pattern).fullSummary).toBe('Quarterly on the 1st Thursday');
  });

  it('end-to-end label: with no occurrence override the same surfaces still render the stale top-level "Monthly on the 1st Thursday"', () => {
    // Documents current behaviour: without an override the label falls back to the series rule.
    const resolved = resolveOccurrenceRecurrence(meeting(monthly), withRecurrence(null));
    const pattern = { ...resolved, patternType: 'monthly', monthlyType: 'dayOfWeek', endType: 'never' } as CustomRecurrencePattern;

    expect(buildRecurrenceSummary(pattern).fullSummary).toBe('Monthly on the 1st Thursday');
  });
});

describe('convertRecurrenceToPattern', () => {
  it('maps a daily recurrence', () => {
    const pattern = convertRecurrenceToPattern({ type: RecurrenceType.DAILY, repeat_interval: 1 });
    expect(pattern.patternType).toBe('daily');
    expect(pattern.endType).toBe('never');
  });

  it('maps a weekly recurrence, converting 1-based weekly_days to a 0-based array', () => {
    const pattern = convertRecurrenceToPattern({ type: RecurrenceType.WEEKLY, repeat_interval: 2, weekly_days: '2,4' });
    expect(pattern.patternType).toBe('weekly');
    expect(pattern.weeklyDaysArray).toEqual([1, 3]);
  });

  it('maps a monthly/dayOfMonth recurrence', () => {
    const pattern = convertRecurrenceToPattern({ type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 15 });
    expect(pattern.patternType).toBe('monthly');
    expect(pattern.monthlyType).toBe('dayOfMonth');
  });

  it('maps a monthly/dayOfWeek recurrence', () => {
    const pattern = convertRecurrenceToPattern({ type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_week: 1, monthly_week_day: 5 });
    expect(pattern.monthlyType).toBe('dayOfWeek');
  });

  it('derives endType "date" from a real end_date_time and "never" from the never-ends sentinel', () => {
    const dated = convertRecurrenceToPattern({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2', end_date_time: '2026-01-01T00:00:00Z' });
    expect(dated.endType).toBe('date');

    const neverEnds = convertRecurrenceToPattern({
      type: RecurrenceType.WEEKLY,
      repeat_interval: 1,
      weekly_days: '2',
      end_date_time: buildRecurrenceNeverEndDate(),
    });
    expect(neverEnds.endType).toBe('never');
  });

  it('derives endType "occurrences" from end_times', () => {
    const pattern = convertRecurrenceToPattern({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2', end_times: 5 });
    expect(pattern.endType).toBe('occurrences');
  });
});

describe('selectCommitteeCadenceMeeting', () => {
  const recurring = buildMeetingFixture({ id: 'm1', recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' } });
  const oneOff = buildMeetingFixture({ id: 'm2', recurrence: null });

  it('returns null for an empty list', () => {
    expect(selectCommitteeCadenceMeeting([])).toBeNull();
  });

  it('returns the first meeting when none are recurring', () => {
    const oneOff2 = buildMeetingFixture({ id: 'm3', recurrence: null });
    expect(selectCommitteeCadenceMeeting([oneOff, oneOff2])).toBe(oneOff);
  });

  it('returns the first recurring meeting even when it is not first in the list', () => {
    expect(selectCommitteeCadenceMeeting([oneOff, recurring])).toBe(recurring);
  });

  it('returns the single meeting when only one exists', () => {
    expect(selectCommitteeCadenceMeeting([oneOff])).toBe(oneOff);
  });

  it('treats a meeting with recurrence entirely absent the same as an explicit null (truthy check, not a strict null check)', () => {
    // `Meeting.recurrence` is required in the type (`MeetingRecurrence | null`), but the runtime
    // predicate is a truthy check (`!!m.recurrence`) — so a payload where the key is missing
    // entirely (a JSON quirk, a hand-authored fixture, an out-of-band pipeline) takes the same
    // non-recurring branch as an explicit `null`. Deleting the key on a real fixture is what
    // proves that equivalence; a stricter interface change to `recurrence?:` would just move the
    // guarantee into the type without changing the runtime behavior under test here.
    const noRecurrenceField = buildMeetingFixture({ id: 'm4' });
    // @ts-expect-error — intentionally deleting a required field to exercise the truthy check
    delete noRecurrenceField.recurrence;
    expect(selectCommitteeCadenceMeeting([noRecurrenceField, recurring])).toBe(recurring);
  });
});

describe('selectNextUpcomingMeeting', () => {
  const now = new Date('2026-09-27T12:00:00Z');
  const weekly = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '4' };

  it('returns null when there are no meetings', () => {
    expect(selectNextUpcomingMeeting([], now)).toBeNull();
  });

  it('keeps a recurring series whose origin has ended when a future occurrence remains', () => {
    const series = buildMeetingFixture({
      id: 'series',
      start_time: '2024-01-04T15:00:00Z',
      duration: 60,
      next_occurrence_start_time: '2026-10-01T15:00:00Z',
      recurrence: weekly,
    });

    expect(selectNextUpcomingMeeting([series], now)?.id).toBe('series');
  });

  it('ranks by the next occurrence, not the series origin', () => {
    const olderSeries = buildMeetingFixture({
      id: 'older-series',
      start_time: '2024-01-04T15:00:00Z',
      duration: 60,
      next_occurrence_start_time: '2026-10-08T15:00:00Z',
      recurrence: weekly,
    });
    const soonerOneOff = buildMeetingFixture({
      id: 'sooner',
      start_time: '2026-09-30T15:00:00Z',
      duration: 30,
    });

    expect(selectNextUpcomingMeeting([olderSeries, soonerOneOff], now)?.id).toBe('sooner');
  });

  it('drops a meeting that has already ended and has no next occurrence', () => {
    const ended = buildMeetingFixture({
      id: 'ended',
      start_time: '2026-09-01T15:00:00Z',
      duration: 60,
    });
    const upcoming = buildMeetingFixture({
      id: 'upcoming',
      start_time: '2026-10-01T15:00:00Z',
      duration: 60,
    });

    expect(selectNextUpcomingMeeting([ended, upcoming], now)?.id).toBe('upcoming');
    expect(selectNextUpcomingMeeting([ended], now)).toBeNull();
  });

  it('drops a series whose next_occurrence_start_time has already ended', () => {
    const stale = buildMeetingFixture({
      id: 'stale',
      start_time: '2024-01-04T15:00:00Z',
      duration: 60,
      next_occurrence_start_time: '2026-09-01T15:00:00Z',
      recurrence: weekly,
    });
    const upcoming = buildMeetingFixture({
      id: 'upcoming',
      start_time: '2026-10-01T15:00:00Z',
      duration: 60,
    });

    expect(selectNextUpcomingMeeting([stale, upcoming], now)?.id).toBe('upcoming');
    expect(selectNextUpcomingMeeting([stale], now)).toBeNull();
  });

  it('keeps an extended occurrence when the series duration would already have ended', () => {
    const extended = buildMeetingFixture({
      id: 'extended',
      start_time: '2024-01-04T15:00:00Z',
      duration: 10,
      next_occurrence_start_time: '2026-09-27T11:00:00Z',
      recurrence: weekly,
      occurrences: [occurrence({ occurrence_id: 'occ-extended', start_time: '2026-09-27T11:00:00Z', duration: 90 })],
    });

    expect(selectNextUpcomingMeeting([extended], now)?.id).toBe('extended');
  });

  it('keeps an in-progress meeting inside the post-meeting buffer', () => {
    const inProgress = buildMeetingFixture({
      id: 'live',
      start_time: '2026-09-27T11:30:00Z',
      duration: 60,
    });

    expect(selectNextUpcomingMeeting([inProgress], now)?.id).toBe('live');
  });

  it('does not mutate the input array', () => {
    const later = buildMeetingFixture({ id: 'later', start_time: '2026-10-02T15:00:00Z', duration: 30 });
    const sooner = buildMeetingFixture({ id: 'sooner', start_time: '2026-09-28T15:00:00Z', duration: 30 });
    const input = [later, sooner];

    selectNextUpcomingMeeting(input, now);

    expect(input.map((meeting) => meeting.id)).toEqual(['later', 'sooner']);
  });
});

describe('hasUpcomingOccurrenceEnded', () => {
  const now = new Date('2026-09-27T12:00:00Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is false for a meeting whose next_occurrence_start_time is still upcoming', () => {
    const upcoming = buildMeetingFixture({
      id: 'upcoming',
      start_time: '2020-01-01T10:00:00Z',
      duration: 30,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      next_occurrence_start_time: '2026-10-01T15:00:00Z',
    });

    expect(hasUpcomingOccurrenceEnded(upcoming)).toBe(false);
  });

  it('is true for a meeting whose next_occurrence_start_time has already ended', () => {
    const ended = buildMeetingFixture({
      id: 'ended',
      start_time: '2020-01-01T10:00:00Z',
      duration: 60,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      next_occurrence_start_time: '2026-09-01T15:00:00Z',
    });

    expect(hasUpcomingOccurrenceEnded(ended)).toBe(true);
  });

  it('is false for a series with a past origin start_time but a future next_occurrence_start_time (PR #7158 review)', () => {
    const series = buildMeetingFixture({
      id: 'series',
      start_time: '2020-01-01T10:00:00Z',
      duration: 30,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      next_occurrence_start_time: '2026-10-01T10:00:00Z',
    });

    expect(hasUpcomingOccurrenceEnded(series)).toBe(false);
  });

  it('is true (not rescued) when next_occurrence_start_time is absent, even if the stale start_time is a future placeholder', () => {
    // Regression coverage for PR #7158 review (greptile-apps, cursor, copilot-pull-request-reviewer): when
    // every cached occurrence is cancelled, start_time is frequently the very occurrence that was cancelled,
    // so it must never be used to rescue the meeting here — only a genuine next_occurrence_start_time can.
    const staleFuturePlaceholder = buildMeetingFixture({
      id: 'stale-future-placeholder',
      start_time: '2099-01-01T10:00:00Z',
      duration: 30,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
    });
    const stalePast = buildMeetingFixture({
      id: 'stale-past',
      start_time: '2020-01-01T10:00:00Z',
      duration: 30,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
    });
    const oneOff = buildMeetingFixture({ id: 'one-off', start_time: '2099-01-01T10:00:00Z', duration: 30 });

    expect(hasUpcomingOccurrenceEnded(staleFuturePlaceholder)).toBe(true);
    expect(hasUpcomingOccurrenceEnded(stalePast)).toBe(true);
    expect(hasUpcomingOccurrenceEnded(oneOff)).toBe(true);
  });
});

describe('buildCommitteeCadenceSummary', () => {
  it('falls back to a static message when there are no meetings', () => {
    expect(buildCommitteeCadenceSummary([])).toBe('No recurring meetings scheduled');
  });

  it('composes a weekly cadence string with duration and platform', () => {
    const fixture = buildMeetingFixture({
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2,4' },
      duration: 60,
      platform: 'Zoom',
    });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('Weekly on Monday, Wednesday · 60 min · Zoom');
  });

  it('composes a bi-weekly cadence string', () => {
    const fixture = buildMeetingFixture({
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 2, weekly_days: '5' },
      duration: 30,
      platform: 'Zoom',
    });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('Every 2 weeks on Thursday · 30 min · Zoom');
  });

  it('composes a monthly cadence string', () => {
    const fixture = buildMeetingFixture({
      recurrence: { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 15 },
      duration: 45,
      platform: 'Zoom',
    });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('Monthly on day 15 · 45 min · Zoom');
  });

  it('labels a non-recurring meeting as "One-time meeting"', () => {
    const fixture = buildMeetingFixture({ recurrence: null, duration: 30, platform: 'Zoom' });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('One-time meeting · 30 min · Zoom');
  });

  it('omits the platform segment when platform is absent', () => {
    const fixture = buildMeetingFixture({ recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' }, duration: 60 });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('Weekly on Monday · 60 min');
  });

  it('omits the duration segment when duration is falsy', () => {
    const fixture = buildMeetingFixture({ recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' }, duration: 0, platform: 'Zoom' });
    expect(buildCommitteeCadenceSummary([fixture])).toBe('Weekly on Monday · Zoom');
  });
});

describe('normalizeIndexedMeetingAiSummary', () => {
  it('derives ai_summary_enabled from zoom_config.ai_companion_enabled when top-level is absent', () => {
    const meetingFixture = buildMeetingFixture({ zoom_config: { ai_companion_enabled: true } });

    expect(normalizeIndexedMeetingAiSummary(meetingFixture).ai_summary_enabled).toBe(true);
  });

  it('derives ai_summary_enabled false from zoom_config.ai_companion_enabled false', () => {
    const meetingFixture = buildMeetingFixture({ zoom_config: { ai_companion_enabled: false } });

    expect(normalizeIndexedMeetingAiSummary(meetingFixture).ai_summary_enabled).toBe(false);
  });

  it('preserves explicit top-level ai_summary_enabled true over zoom_config false', () => {
    const meetingFixture = buildMeetingFixture({ ai_summary_enabled: true, zoom_config: { ai_companion_enabled: false } });

    expect(normalizeIndexedMeetingAiSummary(meetingFixture).ai_summary_enabled).toBe(true);
  });

  it('preserves explicit top-level ai_summary_enabled false over zoom_config true', () => {
    const meetingFixture = buildMeetingFixture({ ai_summary_enabled: false, zoom_config: { ai_companion_enabled: true } });

    expect(normalizeIndexedMeetingAiSummary(meetingFixture).ai_summary_enabled).toBe(false);
  });

  it('returns the same reference when zoom_config is absent', () => {
    const meetingFixture = buildMeetingFixture({ ai_summary_enabled: true });

    expect(normalizeIndexedMeetingAiSummary(meetingFixture)).toBe(meetingFixture);
  });

  it('derives require_ai_summary_approval from zoom_config with the same precedence', () => {
    const fromZoom = buildMeetingFixture({ zoom_config: { ai_summary_require_approval: true } });
    expect(normalizeIndexedMeetingAiSummary(fromZoom).require_ai_summary_approval).toBe(true);

    const topLevelWins = buildMeetingFixture({
      require_ai_summary_approval: false,
      zoom_config: { ai_summary_require_approval: true },
    });
    expect(normalizeIndexedMeetingAiSummary(topLevelWins).require_ai_summary_approval).toBe(false);
  });

  it('leaves ai_summary fields undefined when neither layer provides a value', () => {
    const meetingFixture = buildMeetingFixture({ zoom_config: { meeting_id: '123' } });
    const result = normalizeIndexedMeetingAiSummary(meetingFixture);
    expect(result.ai_summary_enabled).toBeUndefined();
    expect(result.require_ai_summary_approval).toBeUndefined();
  });
});

describe('normalizeIndexedMeetingInviteResponses', () => {
  it('maps indexed use_new_invite_email_address true onto is_invite_responses_enabled', () => {
    const meetingFixture = buildMeetingFixture({ use_new_invite_email_address: true });

    expect(normalizeIndexedMeetingInviteResponses(meetingFixture).is_invite_responses_enabled).toBe(true);
  });

  it('maps indexed use_new_invite_email_address false onto is_invite_responses_enabled', () => {
    const meetingFixture = buildMeetingFixture({ use_new_invite_email_address: false });

    expect(normalizeIndexedMeetingInviteResponses(meetingFixture).is_invite_responses_enabled).toBe(false);
  });

  it('treats a missing indexed flag as false', () => {
    const meetingFixture = buildMeetingFixture();

    expect(normalizeIndexedMeetingInviteResponses(meetingFixture).is_invite_responses_enabled).toBe(false);
  });

  it('preserves an explicit ITX is_invite_responses_enabled value', () => {
    const enabled = buildMeetingFixture({ is_invite_responses_enabled: true, use_new_invite_email_address: false });
    expect(normalizeIndexedMeetingInviteResponses(enabled).is_invite_responses_enabled).toBe(true);

    const disabled = buildMeetingFixture({ is_invite_responses_enabled: false, use_new_invite_email_address: true });
    expect(normalizeIndexedMeetingInviteResponses(disabled).is_invite_responses_enabled).toBe(false);
  });
});

describe('isMeetingInviteResponsesEnabled', () => {
  it('is true only for an explicit true flag', () => {
    expect(isMeetingInviteResponsesEnabled(buildMeetingFixture({ is_invite_responses_enabled: true }))).toBe(true);
    expect(isMeetingInviteResponsesEnabled(buildMeetingFixture({ is_invite_responses_enabled: false }))).toBe(false);
    expect(isMeetingInviteResponsesEnabled(buildMeetingFixture())).toBe(false);
    expect(isMeetingInviteResponsesEnabled(null)).toBe(false);
    expect(isMeetingInviteResponsesEnabled(undefined)).toBe(false);
  });
});

describe('resolveMeetingOwner', () => {
  it('normalizes a valid owner to the display shape, keeping profile_picture', () => {
    const meetingFixture = buildMeetingFixture({
      owner: { user_id: 'u-1', name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com', profile_picture: 'https://x/a.jpg' },
    });

    expect(resolveMeetingOwner(meetingFixture)).toEqual({
      name: 'Ada Lovelace',
      username: 'alovelace',
      email: 'ada@example.com',
      profile_picture: 'https://x/a.jpg',
    });
  });

  it('omits profile_picture when the owner has none', () => {
    const meetingFixture = buildMeetingFixture({ owner: { name: 'Ada', username: 'ada', email: 'ada@example.com' } });

    expect(resolveMeetingOwner(meetingFixture)).toEqual({ name: 'Ada', username: 'ada', email: 'ada@example.com' });
  });

  it('returns null for a zero-valued owner (meeting predates the field)', () => {
    const meetingFixture = buildMeetingFixture({ owner: { user_id: '', name: '', username: '', email: '', profile_picture: '' } });

    expect(resolveMeetingOwner(meetingFixture)).toBeNull();
  });

  it('returns null for service-account owners — ITX defaults owner to the creator, so webhook meetings get zoom.webhooks', () => {
    expect(resolveMeetingOwner(buildMeetingFixture({ owner: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: 'noreply@zoom.us' } }))).toBeNull();
    expect(resolveMeetingOwner(buildMeetingFixture({ owner: { name: '', username: '', email: 'zoom.events@zoom.us' } }))).toBeNull();
  });

  it('returns null when the owner is missing entirely', () => {
    expect(resolveMeetingOwner(buildMeetingFixture())).toBeNull();
    expect(resolveMeetingOwner(null)).toBeNull();
    expect(resolveMeetingOwner(undefined)).toBeNull();
  });
});

describe('resolveMeetingOrganizer', () => {
  it('prefers the owner over a human created_by', () => {
    const meetingFixture = buildMeetingFixture({
      owner: { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' },
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' },
    });

    expect(resolveMeetingOrganizer(meetingFixture)?.name).toBe('Grace Hopper');
  });

  it('prefers the owner over the host fallback', () => {
    const meetingFixture = buildMeetingFixture({ owner: { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' } });
    const hosts = [{ first_name: 'Alan', last_name: 'Turing', host: true }];

    expect(resolveMeetingOrganizer(meetingFixture, hosts)?.name).toBe('Grace Hopper');
  });

  it('falls back to created_by when the owner is zero-valued or a service account', () => {
    const zeroValued = buildMeetingFixture({
      owner: { user_id: '', name: '', username: '', email: '' },
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' },
    });
    const serviceOwner = buildMeetingFixture({
      owner: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' },
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' },
    });

    expect(resolveMeetingOrganizer(zeroValued)?.name).toBe('Ada Lovelace');
    expect(resolveMeetingOrganizer(serviceOwner)?.name).toBe('Ada Lovelace');
  });

  it('returns created_by when it is a real human', () => {
    const meetingFixture = buildMeetingFixture({
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com', profile_picture: 'https://x/a.jpg' },
    });

    expect(resolveMeetingOrganizer(meetingFixture)).toEqual({
      name: 'Ada Lovelace',
      username: 'alovelace',
      email: 'ada@example.com',
      profile_picture: 'https://x/a.jpg',
    });
  });

  it('omits profile_picture when created_by has none', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Ada', username: 'ada', email: 'ada@example.com' } });

    expect(resolveMeetingOrganizer(meetingFixture)).toEqual({ name: 'Ada', username: 'ada', email: 'ada@example.com' });
  });

  it('skips zoom.webhooks / zoom.events service-account usernames', () => {
    const webhooks = buildMeetingFixture({ created_by: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: 'noreply@zoom.us' } });
    const events = buildMeetingFixture({ created_by: { name: '', username: 'zoom.events', email: '' } });

    expect(resolveMeetingOrganizer(webhooks)).toBeNull();
    expect(resolveMeetingOrganizer(events)).toBeNull();
  });

  it('skips service accounts matched by email or email local-part', () => {
    const byEmail = buildMeetingFixture({ created_by: { name: '', username: '', email: 'zoom.webhooks@zoom.us' } });

    expect(resolveMeetingOrganizer(byEmail)).toBeNull();
  });

  it('returns null when created_by is empty and no hosts are given', () => {
    expect(resolveMeetingOrganizer(buildMeetingFixture({ created_by: { name: '', username: '', email: '' } }))).toBeNull();
    expect(resolveMeetingOrganizer(buildMeetingFixture())).toBeNull();
    expect(resolveMeetingOrganizer(null)).toBeNull();
  });

  it('falls back to the first host when created_by is not a human', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' } });
    const hosts = [
      { first_name: 'Not', last_name: 'Host', host: false },
      { first_name: 'Grace', last_name: 'Hopper', username: 'ghopper', email: 'grace@example.com', avatar_url: 'https://x/g.jpg', host: true },
    ];

    expect(resolveMeetingOrganizer(meetingFixture, hosts)).toEqual({
      name: 'Grace Hopper',
      username: 'ghopper',
      email: 'grace@example.com',
      profile_picture: 'https://x/g.jpg',
    });
  });

  it('prefers a human created_by over host fallback', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' } });
    const hosts = [{ first_name: 'Grace', last_name: 'Hopper', host: true }];

    expect(resolveMeetingOrganizer(meetingFixture, hosts)?.name).toBe('Ada Lovelace');
  });

  it('returns null when hosts exist but none is flagged host', () => {
    expect(resolveMeetingOrganizer(buildMeetingFixture(), [{ first_name: 'A', last_name: 'B', host: false }])).toBeNull();
  });
});

describe('getMeetingOrganizerDisplayName', () => {
  it('prefers name, then username, then email', () => {
    expect(getMeetingOrganizerDisplayName({ name: 'Ada Lovelace', username: 'ada', email: 'ada@example.com' })).toBe('Ada Lovelace');
    expect(getMeetingOrganizerDisplayName({ name: '   ', username: 'ada', email: 'ada@example.com' })).toBe('ada');
    expect(getMeetingOrganizerDisplayName({ name: '', username: '', email: 'ada@example.com' })).toBe('ada@example.com');
  });

  it('returns an empty string for null or a fully empty organizer', () => {
    expect(getMeetingOrganizerDisplayName(null)).toBe('');
    expect(getMeetingOrganizerDisplayName({ name: '', username: '', email: '' })).toBe('');
  });
});

describe('collectMeetingOrganizers', () => {
  it('returns the human created_by as the sole organizer when no hosts are supplied', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Ada Lovelace', username: 'ada', email: 'ada@example.com' } });

    expect(collectMeetingOrganizers(meetingFixture)).toEqual([{ name: 'Ada Lovelace', username: 'ada', email: 'ada@example.com' }]);
  });

  it('uses the host set (sorted by name) as the authoritative organizers when hosts are present', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' } });
    const hosts = [
      { first_name: 'Grace', last_name: 'Hopper', username: 'ghopper', email: 'grace@example.com', host: true },
      { first_name: 'Alan', last_name: 'Turing', username: 'aturing', email: 'alan@example.com', host: true },
      { first_name: 'Not', last_name: 'Host', host: false },
    ];

    const organizers = collectMeetingOrganizers(meetingFixture, hosts);
    expect(organizers.map((o) => o.name)).toEqual(['Alan Turing', 'Grace Hopper']);
  });

  it('does NOT short-circuit on created_by — hosts drive the set so chip and modal agree', () => {
    // Regression: created_by (Christina) is one of two hosts; the chip must show BOTH, not just created_by.
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Christina Harter', username: 'charter', email: 'christina@example.com' } });
    const hosts = [
      { first_name: 'Christina', last_name: 'Harter', username: 'charter', email: 'christina@example.com', host: true },
      { first_name: 'Grant', last_name: 'Miller', username: 'gmiller', email: 'grant@example.com', host: true },
    ];

    const organizers = collectMeetingOrganizers(meetingFixture, hosts);
    expect(organizers.map((o) => o.name)).toEqual(['Christina Harter', 'Grant Miller']);
  });

  it('folds a human created_by in when it is not among the hosts', () => {
    const meetingFixture = buildMeetingFixture({ created_by: { name: 'Ada Lovelace', username: 'ada', email: 'ada@example.com' } });
    const hosts = [{ first_name: 'Grant', last_name: 'Miller', username: 'gmiller', email: 'grant@example.com', host: true }];

    const organizers = collectMeetingOrganizers(meetingFixture, hosts);
    expect(organizers.map((o) => o.name)).toEqual(['Ada Lovelace', 'Grant Miller']);
  });

  it('returns an empty array when nothing resolves', () => {
    expect(collectMeetingOrganizers(buildMeetingFixture())).toEqual([]);
    expect(collectMeetingOrganizers(buildMeetingFixture(), [{ first_name: 'A', last_name: 'B', host: false }])).toEqual([]);
  });

  it('shows the owner as the sole organizer instead of created_by — ownership transfer replaces the creator slot', () => {
    const meetingFixture = buildMeetingFixture({
      owner: { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' },
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' },
    });

    expect(collectMeetingOrganizers(meetingFixture)).toEqual([{ name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' }]);
  });

  it('folds the owner in before hosts when it is not among them', () => {
    const meetingFixture = buildMeetingFixture({ owner: { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' } });
    const hosts = [{ first_name: 'Alan', last_name: 'Turing', username: 'aturing', email: 'alan@example.com', host: true }];

    expect(collectMeetingOrganizers(meetingFixture, hosts).map((o) => o.name)).toEqual(['Grace Hopper', 'Alan Turing']);
  });

  it('keeps the owner first without duplicating them when they are also a host', () => {
    // Grace sorts after Alan alphabetically — the owner must still be index 0, because
    // buildMeetingOrganizerChip renders element 0 as the primary organizer.
    const meetingFixture = buildMeetingFixture({ owner: { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' } });
    const hosts = [
      { first_name: 'Grace', last_name: 'Hopper', username: 'ghopper', email: 'grace@example.com', host: true },
      { first_name: 'Alan', last_name: 'Turing', username: 'aturing', email: 'alan@example.com', host: true },
    ];

    expect(collectMeetingOrganizers(meetingFixture, hosts).map((o) => o.name)).toEqual(['Grace Hopper', 'Alan Turing']);
  });

  it('falls back to created_by as primary when the owner is zero-valued', () => {
    const meetingFixture = buildMeetingFixture({
      owner: { user_id: '', name: '', username: '', email: '' },
      created_by: { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' },
    });

    expect(collectMeetingOrganizers(meetingFixture)).toEqual([{ name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' }]);
  });
});

describe('buildMeetingOrganizerMailto', () => {
  it('returns null when there is no email (caller renders plain text)', () => {
    expect(buildMeetingOrganizerMailto({ email: '', meetingTitle: 'Sync', detailUrl: 'https://x/m/1' })).toBeNull();
    expect(buildMeetingOrganizerMailto({ email: null })).toBeNull();
  });

  it('builds a mailto with a percent-encoded subject and body, address left bare', () => {
    const href = buildMeetingOrganizerMailto({
      email: 'ada@example.com',
      meetingTitle: 'Board & Strategy',
      meetingDate: 'Jul 22, 2026',
      detailUrl: 'https://lfx.dev/meetings/abc?x=1',
    });

    expect(href).toBe(
      'mailto:ada@example.com?subject=Board%20%26%20Strategy%20%E2%80%94%20Jul%2022%2C%202026&body=https%3A%2F%2Flfx.dev%2Fmeetings%2Fabc%3Fx%3D1'
    );
  });

  it('joins title and date with an em dash and omits empty parts', () => {
    expect(buildMeetingOrganizerMailto({ email: 'a@b.com', meetingTitle: 'Only Title' })).toBe('mailto:a@b.com?subject=Only%20Title');
    expect(buildMeetingOrganizerMailto({ email: 'a@b.com' })).toBe('mailto:a@b.com');
  });

  it('rejects addresses that could inject mailto headers', () => {
    expect(buildMeetingOrganizerMailto({ email: 'a?subject=evil@b.com', meetingTitle: 'T' })).toBeNull();
    expect(buildMeetingOrganizerMailto({ email: 'a&cc=x@b.com' })).toBeNull();
    expect(buildMeetingOrganizerMailto({ email: 'has space@b.com' })).toBeNull();
    expect(buildMeetingOrganizerMailto({ email: 'no-at-sign' })).toBeNull();
    // Percent-encoded CRLF + Bcc header-injection attempt must not survive the allowlist.
    expect(buildMeetingOrganizerMailto({ email: 'victim@example.com%0D%0ABcc:attacker@example.com' })).toBeNull();
    expect(buildMeetingOrganizerMailto({ email: 'two@at@example.com' })).toBeNull();
  });
});

describe('buildMeetingOrganizerChip', () => {
  const ada = { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' };
  const grace = { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' };
  const noEmail = { name: 'No Email', username: 'noemail', email: '' };
  const ctx = { meetingTitle: 'Sync', meetingDate: 'Jul 22, 2026', detailUrl: 'https://x/m/1' };

  it('returns null when there are no organizers', () => {
    expect(buildMeetingOrganizerChip([])).toBeNull();
  });

  it('builds a single-organizer chip with a mailto link and a stable track key on the name', () => {
    const chip = buildMeetingOrganizerChip([ada], null, ctx);
    expect(chip?.count).toBe(1);
    expect(chip?.primary.name).toBe('Ada Lovelace');
    expect(chip?.primary.key).toBe('alovelace#0');
    expect(chip?.primary.mailto).toContain('mailto:ada@example.com?subject=Sync');
    expect(chip?.overflow).toEqual([]);
  });

  it('gives same-named organizers distinct track keys even with no username/email', () => {
    // Two host-only organizers with identical display names and no username/email must not collide.
    const nameOnlyA = { name: 'Alex Kim', username: '', email: '' };
    const nameOnlyB = { name: 'Alex Kim', username: '', email: '' };
    const chip = buildMeetingOrganizerChip([nameOnlyA, nameOnlyB]);
    expect(chip?.primary.key).toBe('Alex Kim#0');
    expect(chip?.overflow[0].key).toBe('Alex Kim#1');
    expect(chip?.primary.key).not.toBe(chip?.overflow[0].key);
  });

  it('marks the viewer as "you" and never links their name', () => {
    const chip = buildMeetingOrganizerChip([ada], 'auth0|alovelace', ctx);
    expect(chip?.primary.isYou).toBe(true);
    expect(chip?.primary.mailto).toBeNull();
  });

  it('exposes overflow organizers for the "+N" popover, each with its own mailto', () => {
    const chip = buildMeetingOrganizerChip([grace, ada, noEmail], null, ctx);
    expect(chip?.count).toBe(3);
    expect(chip?.primary.name).toBe('Grace Hopper');
    expect(chip?.overflow.map((o) => o.name)).toEqual(['Ada Lovelace', 'No Email']);
    expect(chip?.overflow[0].mailto).toContain('mailto:ada@example.com');
    // No-email organizer → plain text (null mailto).
    expect(chip?.overflow[1].mailto).toBeNull();
  });
});

describe('isMeetingOrganizedByViewer', () => {
  const meetingBy = (createdBy: { name: string; username: string; email: string }, extra: Partial<Meeting> = {}): Meeting =>
    buildMeetingFixture({ created_by: createdBy, ...extra });

  const ada = { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' };
  const grace = { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' };

  it('matches when created_by is the viewer', () => {
    expect(isMeetingOrganizedByViewer(meetingBy(ada), 'alovelace')).toBe(true);
  });

  it('ignores case and any auth-provider prefix on the viewer username', () => {
    expect(isMeetingOrganizedByViewer(meetingBy(ada), 'auth0|ALovelace')).toBe(true);
  });

  it('does not match a meeting created by someone else', () => {
    expect(isMeetingOrganizedByViewer(meetingBy(grace), 'alovelace')).toBe(false);
  });

  it('ignores the organizer FGA flag — inherited manage grants must not widen the filter', () => {
    // Staff regression: `organizer: true` means "can manage", not "created". Matching on it would
    // surface every meeting a staff member has an inherited grant on.
    expect(isMeetingOrganizedByViewer(meetingBy(grace, { organizer: true }), 'alovelace')).toBe(false);
  });

  it('does not match service-account or empty created_by', () => {
    expect(isMeetingOrganizedByViewer(meetingBy({ name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' }), 'zoom.webhooks')).toBe(false);
    expect(isMeetingOrganizedByViewer(meetingBy({ name: '', username: '', email: '' }), 'alovelace')).toBe(false);
    expect(isMeetingOrganizedByViewer(buildMeetingFixture(), 'alovelace')).toBe(false);
    expect(isMeetingOrganizedByViewer(null, 'alovelace')).toBe(false);
  });

  it('never matches when the viewer is unresolved — an empty viewer must not select every meeting', () => {
    expect(isMeetingOrganizedByViewer(meetingBy(ada), null)).toBe(false);
    expect(isMeetingOrganizedByViewer(meetingBy(ada), '')).toBe(false);
    expect(isMeetingOrganizedByViewer(meetingBy({ name: 'No Username', username: '', email: 'x@example.com' }), '')).toBe(false);
  });

  it('matches a host-flagged viewer when the surface supplies hosts', () => {
    const hosts = [{ first_name: 'Grace', last_name: 'Hopper', username: 'ghopper', email: 'grace@example.com', host: true }];
    expect(isMeetingOrganizedByViewer(meetingBy(ada), 'ghopper', hosts)).toBe(true);
    expect(isMeetingOrganizedByViewer(meetingBy(ada), 'alovelace', hosts)).toBe(true);
  });

  it('matches the owner, and a transferred meeting no longer matches its original creator', () => {
    const transferred = meetingBy(ada, { owner: grace });

    expect(isMeetingOrganizedByViewer(transferred, 'ghopper')).toBe(true);
    // Owner replaces the creator slot — after transfer the original creator drops out of the filter.
    expect(isMeetingOrganizedByViewer(transferred, 'alovelace')).toBe(false);
  });

  it('does not match a service-account owner and falls back to created_by matching', () => {
    const webhookOwned = meetingBy(ada, { owner: { name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' } });

    expect(isMeetingOrganizedByViewer(webhookOwned, 'zoom.webhooks')).toBe(false);
    expect(isMeetingOrganizedByViewer(webhookOwned, 'alovelace')).toBe(true);
  });

  it('agrees with the chip: the filter matches exactly when the chip renders an "Organized by you" entry', () => {
    const cases: { meeting: Meeting; viewer: string | null }[] = [
      { meeting: meetingBy(ada), viewer: 'alovelace' },
      { meeting: meetingBy(ada), viewer: 'auth0|alovelace' },
      { meeting: meetingBy(grace), viewer: 'alovelace' },
      { meeting: meetingBy(grace, { organizer: true }), viewer: 'alovelace' },
      { meeting: meetingBy({ name: 'Zoom Webhooks', username: 'zoom.webhooks', email: '' }), viewer: 'zoom.webhooks' },
      { meeting: meetingBy(ada), viewer: null },
    ];

    for (const { meeting, viewer } of cases) {
      const chip = buildMeetingOrganizerChip(collectMeetingOrganizers(meeting), viewer);
      const chipSaysYou = !!chip && [chip.primary, ...chip.overflow].some((link) => link.isYou);
      expect(isMeetingOrganizedByViewer(meeting, viewer)).toBe(chipSaysYou);
    }
  });
});

describe('isUnresolvableParticipantName', () => {
  it('is true for empty or placeholder names', () => {
    expect(isUnresolvableParticipantName('', '')).toBe(true);
    expect(isUnresolvableParticipantName(null, undefined)).toBe(true);
    expect(isUnresolvableParticipantName('unknown', 'unknown')).toBe(true);
    expect(isUnresolvableParticipantName('[unknown]', '[unknown]')).toBe(true);
    expect(isUnresolvableParticipantName('  Unknown  ', '')).toBe(true);
  });

  it('is false when at least one part is a real name', () => {
    expect(isUnresolvableParticipantName('Ada', '')).toBe(false);
    expect(isUnresolvableParticipantName('', 'Lovelace')).toBe(false);
    expect(isUnresolvableParticipantName('unknown', 'Lovelace')).toBe(false);
  });
});

describe('resolveMeetingGuestRole', () => {
  const organizerKeys = buildMeetingOrganizerKeys([' Organizer-One@acme-motors.example ', 'organizer-two', '']);

  it('reports a listed organizer by email, ignoring case and spacing', () => {
    expect(resolveMeetingGuestRole({ email: 'ORGANIZER-ONE@acme-motors.example' }, organizerKeys)).toBe('organizer');
  });

  it('reports a listed organizer by username', () => {
    expect(resolveMeetingGuestRole({ email: 'someone@acme-motors.example', username: 'Organizer-Two' }, organizerKeys)).toBe('organizer');
  });

  it('never reports a listed organizer as a host, whatever their host flag says', () => {
    expect(resolveMeetingGuestRole({ email: 'organizer-one@acme-motors.example', host: true }, organizerKeys)).toBe('organizer');
    expect(resolveMeetingGuestRole({ email: 'organizer-one@acme-motors.example', host: false }, organizerKeys)).toBe('organizer');
  });

  it('reports a host-flagged guest who is not an organizer as a host', () => {
    expect(resolveMeetingGuestRole({ email: 'guest-a@acme-motors.example', host: true }, organizerKeys)).toBe('host');
  });

  it('reports no role for an ordinary guest', () => {
    expect(resolveMeetingGuestRole({ email: 'guest-a@acme-motors.example', host: false }, organizerKeys)).toBeNull();
  });

  it('treats a missing or blank organizers list as nobody being an organizer', () => {
    expect(buildMeetingOrganizerKeys(undefined).size).toBe(0);
    expect(buildMeetingOrganizerKeys(['', '  ']).size).toBe(0);
  });
});

describe('compareMeetingPeopleByHostThenName', () => {
  it('floats hosts to the top, sinks unresolvable rows to the bottom, sorts by first name within a tier', () => {
    const people = [
      { first_name: 'Zed', last_name: 'Zephyr', host: false },
      { first_name: '', last_name: '', host: false }, // unresolvable → bottom
      { first_name: 'Grace', last_name: 'Hopper', host: true }, // host → top
      { first_name: 'Ada', last_name: 'Lovelace', host: false },
      { first_name: 'Alan', last_name: 'Turing', host: true }, // host → top
      { first_name: 'unknown', last_name: '[unknown]', host: false }, // unresolvable → bottom
    ];

    const ordered = [...people].sort(compareMeetingPeopleByHostThenName).map((p) => `${p.first_name} ${p.last_name}`.trim());

    expect(ordered).toEqual(['Alan Turing', 'Grace Hopper', 'Ada Lovelace', 'Zed Zephyr', '', 'unknown [unknown]']);
  });

  it('keeps an unnamed host at the top, not the bottom', () => {
    const people = [
      { first_name: 'Ada', last_name: 'Lovelace', host: false },
      { first_name: '', last_name: '', host: true }, // unnamed host → still top
      { first_name: 'unknown', last_name: '[unknown]', host: false }, // unresolvable non-host → bottom
    ];

    const ordered = [...people].sort(compareMeetingPeopleByHostThenName);
    expect(ordered[0].host).toBe(true);
    expect(`${ordered[2].first_name} ${ordered[2].last_name}`.trim()).toBe('unknown [unknown]');
  });
});

function summaryResource(id: string, data: Partial<PastMeetingSummary> & { content?: string; edited_content?: string }): QueryServiceItem<PastMeetingSummary> {
  return {
    id,
    type: 'v1_past_meeting_summary',
    data: data as PastMeetingSummary,
  };
}

describe('selectPrimaryPastMeetingSummary', () => {
  it('returns null for empty or undefined input', () => {
    expect(selectPrimaryPastMeetingSummary([])).toBeNull();
    expect(selectPrimaryPastMeetingSummary(undefined)).toBeNull();
  });

  it('returns a single empty-content record unchanged', () => {
    const resources = [summaryResource('empty-1', { uid: 'empty-1', content: '' })];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('empty-1');
  });

  it('prefers a content-bearing record when an empty one sorts first (LFXV2-2222)', () => {
    const resources = [
      summaryResource('empty-first', { uid: 'empty-first', content: '' }),
      summaryResource('content-second', { uid: 'content-second', content: 'AI generated summary text' }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('content-second');
  });

  it('returns the newest summary when multiple records have content', () => {
    const resources = [
      summaryResource('older', {
        uid: 'older',
        content: 'Older summary',
        updated_at: '2026-01-01T10:00:00Z',
      }),
      summaryResource('newer', {
        uid: 'newer',
        content: 'Newer summary',
        updated_at: '2026-03-01T10:00:00Z',
      }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('newer');
  });

  it('keeps a deleted primary summary instead of promoting an older one', () => {
    const resources = [
      summaryResource('older', { uid: 'older', content: 'Older summary', created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T10:00:00Z' }),
      summaryResource('deleted', {
        uid: 'deleted',
        content: '',
        created_at: '2026-02-01T10:00:00Z',
        updated_at: '2026-04-01T10:00:00Z',
        deleted_at: '2026-04-01T10:00:00Z',
      }),
    ];

    const primary = selectPrimaryPastMeetingSummary(resources);
    expect(primary?.uid).toBe('deleted');
    expect(primary?.deleted_at).toBe('2026-04-01T10:00:00Z');
  });

  it('keeps the same primary before and after it is deleted when an older summary was edited later', () => {
    // A is older but was edited after B was generated; B is the newer summary and stays primary.
    const a = { uid: 'a', content: 'Edited older summary', created_at: '2026-01-01T10:00:00Z', updated_at: '2026-03-02T10:00:00Z' };
    const b = { uid: 'b', content: 'Newer summary', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-03-01T10:00:00Z' };
    const bDeleted = { ...b, content: '', updated_at: '2026-04-01T10:00:00Z', deleted_at: '2026-04-01T10:00:00Z' };

    expect(selectPrimaryPastMeetingSummary([summaryResource('a', a), summaryResource('b', b)])?.uid).toBe('b');
    expect(selectPrimaryPastMeetingSummary([summaryResource('a', a), summaryResource('b', bDeleted)])?.uid).toBe('b');
  });

  it("treats Go's zero creation date as missing and ranks by update time", () => {
    const zero = '0001-01-01T00:00:00Z';
    const older = { uid: 'older', content: 'Older summary', created_at: zero, updated_at: '2026-01-01T10:00:00Z' };
    const newer = { uid: 'newer', content: 'Newer summary', created_at: zero, updated_at: '2026-02-01T10:00:00Z' };

    expect(selectPrimaryPastMeetingSummary([summaryResource('newer', newer), summaryResource('older', older)])?.uid).toBe('newer');
    expect(selectPrimaryPastMeetingSummary([summaryResource('older', older), summaryResource('newer', newer)])?.uid).toBe('newer');
  });

  it("keeps a deleted primary primary when its creation date is Go's zero date", () => {
    const zero = '0001-01-01T00:00:00Z';
    const older = { uid: 'older', content: 'Older summary', created_at: zero, updated_at: '2026-01-01T10:00:00Z' };
    const newer = { uid: 'newer', content: 'Newer summary', created_at: zero, updated_at: '2026-02-01T10:00:00Z' };
    const newerDeleted = { ...newer, content: '', updated_at: '2026-03-01T10:00:00Z', deleted_at: '2026-03-01T10:00:00Z' };

    expect(selectPrimaryPastMeetingSummary([summaryResource('older', older), summaryResource('newer', newer)])?.uid).toBe('newer');
    expect(selectPrimaryPastMeetingSummary([summaryResource('older', older), summaryResource('newer', newerDeleted)])?.uid).toBe('newer');
  });

  it('keeps an edited primary before and after it is deleted', () => {
    const a = { uid: 'a', content: 'Older summary', created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T10:00:00Z' };
    const b = { uid: 'b', content: 'Edited newer summary', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-03-15T10:00:00Z' };
    const bDeleted = { ...b, content: '', updated_at: '2026-04-01T10:00:00Z', deleted_at: '2026-04-01T10:00:00Z' };

    expect(selectPrimaryPastMeetingSummary([summaryResource('a', a), summaryResource('b', b)])?.uid).toBe('b');
    expect(selectPrimaryPastMeetingSummary([summaryResource('a', a), summaryResource('b', bDeleted)])?.uid).toBe('b');
  });

  it('ranks a deleted summary by creation, so a genuinely newer summary still wins', () => {
    const resources = [
      summaryResource('deleted', {
        uid: 'deleted',
        content: '',
        created_at: '2026-01-01T10:00:00Z',
        updated_at: '2026-04-01T10:00:00Z',
        deleted_at: '2026-04-01T10:00:00Z',
      }),
      summaryResource('newer', { uid: 'newer', content: 'Newer summary', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-02-01T10:00:00Z' }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('newer');
  });

  it('falls back to the first record when all summaries are empty, even with differing timestamps', () => {
    const resources = [
      summaryResource('first', { uid: 'first', content: '', updated_at: '2026-01-01T10:00:00Z' }),
      summaryResource('second', { uid: 'second', content: '', updated_at: '2026-06-01T10:00:00Z' }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('first');
  });

  it('selects content over empty even when the content record lacks timestamps', () => {
    const resources = [
      summaryResource('empty-with-ts', {
        uid: 'empty-with-ts',
        content: '',
        updated_at: '2026-06-01T10:00:00Z',
      }),
      summaryResource('content-no-ts', { uid: 'content-no-ts', content: 'Summary without timestamps' }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('content-no-ts');
  });

  it('treats whitespace-only content as empty and prefers a genuinely content-bearing record', () => {
    const resources = [
      summaryResource('whitespace-first', { uid: 'whitespace-first', content: '   ' }),
      summaryResource('real-content', { uid: 'real-content', content: 'Actual summary text' }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('real-content');
  });

  it('falls back to created_at for recency when updated_at is absent', () => {
    const resources = [
      summaryResource('older-created', {
        uid: 'older-created',
        content: 'Older summary',
        created_at: '2026-01-01T10:00:00Z',
      }),
      summaryResource('newer-created', {
        uid: 'newer-created',
        content: 'Newer summary',
        created_at: '2026-03-01T10:00:00Z',
      }),
    ];

    expect(selectPrimaryPastMeetingSummary(resources)?.uid).toBe('newer-created');
  });
});

describe('resolveMeetingCalendarColors', () => {
  it('returns default blue for active meetings', () => {
    expect(resolveMeetingCalendarColors(false)).toEqual({ ...MEETING_TYPE_COLORS['default'], text: lfxColors.white });
  });

  it('returns lighter blue for past meetings', () => {
    expect(resolveMeetingCalendarColors(false, true)).toEqual(PAST_MEETING_CALENDAR_COLOR);
  });

  it('returns cancelled grey regardless of past flag', () => {
    expect(resolveMeetingCalendarColors(true, true)).toEqual(CANCELLED_COLOR);
  });
});

describe('resolveVoteCalendarColors', () => {
  it('returns amber for active vote deadlines', () => {
    expect(resolveVoteCalendarColors(false)).toEqual(VOTE_COLOR);
  });

  it('returns lighter amber for past vote deadlines', () => {
    expect(resolveVoteCalendarColors(true)).toEqual(PAST_VOTE_CALENDAR_COLOR);
  });
});

describe('resolveSurveyCalendarColors', () => {
  it('returns violet for active survey cutoffs', () => {
    expect(resolveSurveyCalendarColors(false)).toEqual(SURVEY_COLOR);
  });

  it('returns lighter violet for past survey cutoffs', () => {
    expect(resolveSurveyCalendarColors(true)).toEqual(PAST_SURVEY_CALENDAR_COLOR);
  });
});

describe('isCalendarDeadlinePast', () => {
  it('returns false for a future deadline', () => {
    expect(isCalendarDeadlinePast('2099-01-01T00:00:00Z', new Date('2026-01-01T00:00:00Z'))).toBe(false);
  });

  it('returns true when the deadline has passed', () => {
    expect(isCalendarDeadlinePast('2026-01-01T00:00:00Z', new Date('2026-01-02T00:00:00Z'))).toBe(true);
  });
});

describe('isVoteCalendarEventPast', () => {
  it('returns true for ended votes', () => {
    expect(isVoteCalendarEventPast({ end_time: '2099-01-01T00:00:00Z', status: PollStatus.ENDED } as Vote)).toBe(true);
  });

  it('returns true when the close time has passed', () => {
    expect(isVoteCalendarEventPast({ end_time: '2026-01-01T00:00:00Z', status: PollStatus.ACTIVE } as Vote, new Date('2026-01-02T00:00:00Z'))).toBe(true);
  });
});

describe('isMeetingOccurrenceCancelled', () => {
  const activeOccurrence = occurrence({ occurrence_id: '123', start_time: '2026-07-01T15:00:00Z', duration: 60, status: 'active' });

  it('returns true when occurrence status is cancel', () => {
    expect(isMeetingOccurrenceCancelled({ ...activeOccurrence, status: 'cancel' }, [])).toBe(true);
  });

  it('returns true when occurrence id is in cancelled_occurrences', () => {
    expect(isMeetingOccurrenceCancelled(activeOccurrence, ['123'])).toBe(true);
  });

  it('returns false for active occurrences with no cancelled ids', () => {
    expect(isMeetingOccurrenceCancelled(activeOccurrence, ['999'])).toBe(false);
  });
});

describe('isPastMeetingCompositeId', () => {
  it('matches composite past-meeting ids', () => {
    expect(isPastMeetingCompositeId('99152950841-1630560600000')).toBe(true);
  });

  it('rejects plain meeting ids and malformed composites', () => {
    expect(isPastMeetingCompositeId('99152950841')).toBe(false);
    expect(isPastMeetingCompositeId('99152950841-1630560600000-extra')).toBe(false);
  });
});

describe('isOccurrencePast', () => {
  it('uses the same 40-minute post-end buffer as buildMeetingOccurrenceRoute', () => {
    vi.useFakeTimers();
    const start = '2026-07-01T15:00:00Z';
    vi.setSystemTime(new Date(new Date(start).getTime() + 60 * 60_000 + 30 * 60_000));
    expect(isOccurrencePast(start, 60)).toBe(false);
    vi.useRealTimers();
  });
});

describe('buildMeetingOccurrenceRoute', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('routes upcoming occurrences with ?occurrence=', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T12:00:00Z'));

    const route = buildMeetingOccurrenceRoute('99152950841', '2026-07-15T15:00:00Z', 60);

    expect(route).toEqual({
      path: ['/meetings', '99152950841'],
      queryParams: { occurrence: new Date('2026-07-15T15:00:00Z').getTime().toString() },
    });
  });

  it('routes ended occurrences to the composite past URL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T12:00:00Z'));

    const start = '2026-07-01T15:00:00Z';
    const route = buildMeetingOccurrenceRoute('99152950841', start, 60);

    expect(route).toEqual({
      path: ['/meetings', `99152950841-${new Date(start).getTime()}`],
      queryParams: undefined,
    });
  });

  it('treats the meeting as upcoming inside the 40-minute post-end buffer', () => {
    vi.useFakeTimers();
    const start = '2026-07-01T15:00:00Z';
    vi.setSystemTime(new Date(new Date(start).getTime() + 60 * 60_000 + 30 * 60_000));

    const route = buildMeetingOccurrenceRoute('99152950841', start, 60);

    expect(route.path).toEqual(['/meetings', '99152950841']);
    expect(route.queryParams?.['occurrence']).toBe(new Date(start).getTime().toString());
  });

  it('preserves password query params', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T12:00:00Z'));

    const route = buildMeetingOccurrenceRoute('99152950841', '2026-07-15T15:00:00Z', 60, { password: 'secret' });

    expect(route.queryParams).toEqual({
      password: 'secret',
      occurrence: new Date('2026-07-15T15:00:00Z').getTime().toString(),
    });
  });

  it('uses the canonical past-meeting resource id without double-encoding', () => {
    const route = buildMeetingOccurrenceRoute('99152950841', '2026-07-01T15:00:00Z', 60, {
      pastMeetingResourceId: '99152950841-1630560600000',
      password: 'secret',
    });

    expect(route).toEqual({
      path: ['/meetings', '99152950841-1630560600000'],
      queryParams: { password: 'secret' },
    });
  });

  it('detects an already-composite meeting id', () => {
    const route = buildMeetingOccurrenceRoute('99152950841-1630560600000', '2026-07-01T15:00:00Z', 60);

    expect(route).toEqual({
      path: ['/meetings', '99152950841-1630560600000'],
      queryParams: undefined,
    });
  });
});

describe('getMeetingSeriesUid', () => {
  it('returns meeting_id for past-meeting payloads whose id is the composite occurrence id', () => {
    const past = pastMeeting({ id: 'series-1-1789551000000', meeting_id: 'series-1' });

    expect(getMeetingSeriesUid(past)).toBe('series-1');
  });

  it('returns id for live meeting payloads without meeting_id', () => {
    const meetingFixture = buildMeetingFixture({ id: 'series-1' });

    expect(getMeetingSeriesUid(meetingFixture)).toBe('series-1');
  });

  it('falls back to id when meeting_id is present but empty', () => {
    const past = pastMeeting({ id: 'series-1', meeting_id: '' });

    expect(getMeetingSeriesUid(past)).toBe('series-1');
  });
});

describe('buildOccurrenceNavTimeline', () => {
  const T1 = Date.UTC(2026, 6, 16, 9, 30); // Jul 16
  const T2 = Date.UTC(2026, 6, 23, 9, 30); // Jul 23
  const T3 = Date.UTC(2026, 6, 30, 9, 30); // Jul 30 (current)
  const T4 = Date.UTC(2026, 7, 6, 9, 30); // Aug 6

  const live = (instant: number, overrides: Partial<MeetingOccurrence> = {}): MeetingOccurrence => ({
    occurrence_id: String(Math.floor(instant / 1000)),
    start_time: new Date(instant).toISOString(),
    duration: 30,
    ...overrides,
  });

  const pastRecord = (instant: number, overrides: Partial<PastOccurrenceSummary> = {}): PastOccurrenceSummary => ({
    meeting_and_occurrence_id: `series-uid-${instant}`,
    scheduled_start_time: new Date(instant).toISOString(),
    scheduled_end_time: new Date(instant + 30 * 60000).toISOString(),
    ...overrides,
  });

  it('merges past records before live occurrences in ascending order', () => {
    const result = buildOccurrenceNavTimeline([live(T3), live(T4)], { past: [pastRecord(T2), pastRecord(T1)], future: [] });

    expect(result.map((o) => new Date(o.start_time).getTime())).toEqual([T1, T2, T3, T4]);
    expect(result[0].meeting_and_occurrence_id).toBe(`series-uid-${T1}`);
    expect(result[2].meeting_and_occurrence_id).toBeUndefined();
  });

  it('prefers the live entry when a past record exists for the same instant (in-progress occurrence)', () => {
    const result = buildOccurrenceNavTimeline([live(T3)], { past: [pastRecord(T3)], future: [] });

    expect(result).toHaveLength(1);
    expect(result[0].meeting_and_occurrence_id).toBeUndefined();
  });

  it('uses endpoint future occurrences when no live payload is available (past page)', () => {
    const result = buildOccurrenceNavTimeline([], { past: [pastRecord(T1)], future: [live(T3), live(T4)] });

    expect(result.map((o) => new Date(o.start_time).getTime())).toEqual([T1, T3, T4]);
  });

  it('filters cancelled endpoint future occurrences via cancelled_occurrences ids', () => {
    const cancelled = live(T4);
    const result = buildOccurrenceNavTimeline([], {
      past: [],
      future: [live(T3), cancelled],
      cancelled_occurrences: [cancelled.occurrence_id],
    });

    expect(result.map((o) => new Date(o.start_time).getTime())).toEqual([T3]);
  });

  it('derives the past instant from the composite id suffix, not scheduled_start_time', () => {
    // Composite suffix and scheduled_start_time disagree — the suffix is authoritative
    const result = buildOccurrenceNavTimeline([], {
      past: [pastRecord(T1, { meeting_and_occurrence_id: `series-uid-${T2}` })],
      future: [],
    });

    expect(new Date(result[0].start_time).getTime()).toBe(T2);
    expect(result[0].occurrence_id).toBe(String(Math.floor(T2 / 1000)));
  });

  it('skips past records whose composite id has no 13-digit millisecond suffix', () => {
    const result = buildOccurrenceNavTimeline([], {
      past: [pastRecord(T1, { meeting_and_occurrence_id: 'series-uid-only' })],
      future: [],
    });

    expect(result).toHaveLength(0);
  });

  it('computes past duration from scheduled times with a fallback for missing end times', () => {
    const result = buildOccurrenceNavTimeline(
      [],
      {
        past: [pastRecord(T1), pastRecord(T2, { scheduled_end_time: undefined })],
        future: [],
      },
      45
    );

    expect(result[0].duration).toBe(30);
    expect(result[1].duration).toBe(45);
  });
});

describe('sanitizeMeetingCommittees', () => {
  it('returns [] for null, undefined, and empty input', () => {
    expect(sanitizeMeetingCommittees(null)).toEqual([]);
    expect(sanitizeMeetingCommittees(undefined)).toEqual([]);
    expect(sanitizeMeetingCommittees([])).toEqual([]);
  });

  it('drops null entries, blank uids, and keeps valid committees', () => {
    const valid: MeetingCommittee = { uid: 'group-1', name: 'TSC' };
    const result = sanitizeMeetingCommittees([null, { uid: null as unknown as string }, { uid: '' }, { uid: '   ' }, valid, undefined]);

    expect(result).toEqual([valid]);
  });
});

describe('sanitizeMeetingCommitteeUids', () => {
  it('returns [] for null, undefined, and empty input', () => {
    expect(sanitizeMeetingCommitteeUids(null)).toEqual([]);
    expect(sanitizeMeetingCommitteeUids(undefined)).toEqual([]);
    expect(sanitizeMeetingCommitteeUids([])).toEqual([]);
  });

  it('drops null, undefined, and blank uids', () => {
    expect(sanitizeMeetingCommitteeUids([null, undefined, '', '   ', 'group-1', 'group-2'])).toEqual(['group-1', 'group-2']);
  });
});

describe('toMeetingApiVotingStatuses', () => {
  it('returns [] for null, undefined, and empty input', () => {
    expect(toMeetingApiVotingStatuses(null)).toEqual([]);
    expect(toMeetingApiVotingStatuses(undefined)).toEqual([]);
    expect(toMeetingApiVotingStatuses([])).toEqual([]);
  });

  it('maps every selectable display status to the meeting API vocabulary', () => {
    expect(toMeetingApiVotingStatuses([CommitteeMemberVotingStatus.VOTING_REP])).toEqual(['voting_rep']);
    expect(toMeetingApiVotingStatuses([CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP])).toEqual(['alt_voting_rep']);
    expect(toMeetingApiVotingStatuses([CommitteeMemberVotingStatus.OBSERVER])).toEqual(['observer']);
    expect(toMeetingApiVotingStatuses([CommitteeMemberVotingStatus.EMERITUS])).toEqual(['emeritus']);
  });

  it('drops unknown and null values and dedupes', () => {
    expect(toMeetingApiVotingStatuses([CommitteeMemberVotingStatus.VOTING_REP, 'bogus', null, CommitteeMemberVotingStatus.VOTING_REP])).toEqual(['voting_rep']);
  });
});

describe('fromMeetingApiVotingStatuses', () => {
  it('returns [] for null, undefined, and empty input', () => {
    expect(fromMeetingApiVotingStatuses(null)).toEqual([]);
    expect(fromMeetingApiVotingStatuses(undefined)).toEqual([]);
    expect(fromMeetingApiVotingStatuses([])).toEqual([]);
  });

  it('maps API values back to display statuses', () => {
    expect(fromMeetingApiVotingStatuses(['voting_rep', 'alt_voting_rep', 'observer', 'emeritus'])).toEqual([
      CommitteeMemberVotingStatus.VOTING_REP,
      CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
      CommitteeMemberVotingStatus.OBSERVER,
      CommitteeMemberVotingStatus.EMERITUS,
    ]);
  });

  it('collapses none to Observer and dedupes when both are stored', () => {
    expect(fromMeetingApiVotingStatuses(['none'])).toEqual([CommitteeMemberVotingStatus.OBSERVER]);
    expect(fromMeetingApiVotingStatuses(['observer', 'none'])).toEqual([CommitteeMemberVotingStatus.OBSERVER]);
  });

  it('drops unknown values', () => {
    expect(fromMeetingApiVotingStatuses(['voting_rep', 'bogus'])).toEqual([CommitteeMemberVotingStatus.VOTING_REP]);
  });

  it('hydrates legacy display values stored before the API-vocabulary migration', () => {
    expect(fromMeetingApiVotingStatuses(['Voting Rep', 'Alternate Voting Rep', 'Observer', 'Emeritus'])).toEqual([
      CommitteeMemberVotingStatus.VOTING_REP,
      CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
      CommitteeMemberVotingStatus.OBSERVER,
      CommitteeMemberVotingStatus.EMERITUS,
    ]);
    expect(fromMeetingApiVotingStatuses(['voting_rep', 'Observer'])).toEqual([CommitteeMemberVotingStatus.VOTING_REP, CommitteeMemberVotingStatus.OBSERVER]);
    // Legacy 'None' collapses to Observer like the API spelling 'none' — None is not selectable in meeting forms.
    expect(fromMeetingApiVotingStatuses(['None'])).toEqual([CommitteeMemberVotingStatus.OBSERVER]);
  });

  it('round-trips the selectable statuses through both mappers', () => {
    const display = [
      CommitteeMemberVotingStatus.VOTING_REP,
      CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
      CommitteeMemberVotingStatus.OBSERVER,
      CommitteeMemberVotingStatus.EMERITUS,
    ];
    expect(fromMeetingApiVotingStatuses(toMeetingApiVotingStatuses(display))).toEqual(display);
  });
});

describe('normalizeMeetingApiVotingStatuses', () => {
  it('returns [] for null, undefined, and empty input', () => {
    expect(normalizeMeetingApiVotingStatuses(null)).toEqual([]);
    expect(normalizeMeetingApiVotingStatuses(undefined)).toEqual([]);
    expect(normalizeMeetingApiVotingStatuses([])).toEqual([]);
  });

  it('dedupes statuses repeated across committees and canonicalizes legacy display values', () => {
    expect(normalizeMeetingApiVotingStatuses(['voting_rep', 'voting_rep', 'Voting Rep', 'Observer', 'none', 'None'])).toEqual(['voting_rep', 'observer']);
  });

  it('drops unknown values', () => {
    expect(normalizeMeetingApiVotingStatuses(['bogus', 'observer'])).toEqual(['observer']);
  });
});

/** Builds a minimal MeetingRegistrant fixture; extractRegistrantEmails only reads `email`. */
function registrant(email: string): MeetingRegistrant {
  return { email } as MeetingRegistrant;
}

describe('extractRegistrantEmails', () => {
  it('returns trimmed emails and counts registrants with no email', () => {
    const result = extractRegistrantEmails([registrant('a@example.com'), registrant('  b@example.com  '), registrant(''), registrant('   ')]);

    expect(result.emails).toEqual(['a@example.com', 'b@example.com']);
    expect(result.skippedNoEmail).toBe(2);
  });

  it('de-duplicates case-insensitively, preserving first-seen casing', () => {
    const result = extractRegistrantEmails([registrant('Person@Example.com'), registrant('person@example.com'), registrant('PERSON@EXAMPLE.COM')]);

    expect(result.emails).toEqual(['Person@Example.com']);
    expect(result.skippedNoEmail).toBe(0);
  });

  it('handles an all-blank roster', () => {
    const result = extractRegistrantEmails([registrant(''), registrant('  '), registrant(undefined as unknown as string)]);

    expect(result.emails).toEqual([]);
    expect(result.skippedNoEmail).toBe(3);
  });

  it('returns an empty result for empty or nullish input', () => {
    expect(extractRegistrantEmails([])).toEqual({ emails: [], skippedNoEmail: 0 });
    expect(extractRegistrantEmails(null)).toEqual({ emails: [], skippedNoEmail: 0 });
    expect(extractRegistrantEmails(undefined)).toEqual({ emails: [], skippedNoEmail: 0 });
  });
});

describe('filterUnlistedEmails', () => {
  it('drops emails already present in alreadyListed, case-insensitively', () => {
    const result = filterUnlistedEmails(['a@example.com', 'B@Example.com', 'c@example.com'], ['a@example.com', 'b@example.com']);

    expect(result).toEqual(['c@example.com']);
  });

  it('returns all emails unchanged when alreadyListed is empty', () => {
    expect(filterUnlistedEmails(['a@example.com'], [])).toEqual(['a@example.com']);
  });

  it('returns an empty array when emails is empty', () => {
    expect(filterUnlistedEmails([], ['a@example.com'])).toEqual([]);
  });
});

describe('buildImportSummary', () => {
  it('reports a single added address in singular form', () => {
    expect(buildImportSummary('Q3 Roadmap', 1, 0, 0)).toBe('Added 1 address from "Q3 Roadmap".');
  });

  it('reports multiple added addresses in plural form', () => {
    expect(buildImportSummary('Q3 Roadmap', 3, 0, 0)).toBe('Added 3 addresses from "Q3 Roadmap".');
  });

  it('appends an already-listed count when present', () => {
    expect(buildImportSummary('Q3 Roadmap', 2, 1, 0)).toBe('Added 2 addresses from "Q3 Roadmap" — 1 already listed.');
  });

  it('appends a singular skipped-no-email note', () => {
    expect(buildImportSummary('Q3 Roadmap', 2, 0, 1)).toBe('Added 2 addresses from "Q3 Roadmap" — 1 registrant had no email and was skipped.');
  });

  it('appends a plural skipped-no-email note', () => {
    expect(buildImportSummary('Q3 Roadmap', 2, 0, 3)).toBe('Added 2 addresses from "Q3 Roadmap" — 3 registrants had no email and were skipped.');
  });

  it('combines already-listed and skipped-no-email notes', () => {
    expect(buildImportSummary('Q3 Roadmap', 1, 2, 1)).toBe('Added 1 address from "Q3 Roadmap" — 2 already listed — 1 registrant had no email and was skipped.');
  });

  it('reports zero added addresses in plural form', () => {
    expect(buildImportSummary('Q3 Roadmap', 0, 4, 0)).toBe('Added 0 addresses from "Q3 Roadmap" — 4 already listed.');
  });
});

describe('meetingSelectionHasVotingFilter', () => {
  const board = { uid: 'board', enable_voting: false };
  const voting = { uid: 'voting', enable_voting: true };

  it('is false when nothing is selected, even if a stale filter is still in the form', () => {
    expect(meetingSelectionHasVotingFilter([], [voting], 1)).toBe(false);
  });

  it('falls back to a saved filter when no selected group is in the option list', () => {
    expect(meetingSelectionHasVotingFilter(['voting'], [], 1)).toBe(true);
    expect(meetingSelectionHasVotingFilter(['voting'], [], 0)).toBe(false);
  });

  it('falls back when some selected groups are unresolved, so a known non-voting group cannot erase a saved filter', () => {
    expect(meetingSelectionHasVotingFilter(['board', 'voting'], [board], 1)).toBe(true);
  });

  it('defers to metadata once every selected group is known', () => {
    expect(meetingSelectionHasVotingFilter(['board'], [board], 1)).toBe(false);
    expect(meetingSelectionHasVotingFilter(['voting'], [voting], 0)).toBe(true);
  });

  it('treats a duplicate selected uid as resolved once that uid is in the option list', () => {
    expect(meetingSelectionHasVotingFilter(['board', 'board'], [board], 1)).toBe(false);
  });
});

describe('reconcileOptimisticPad', () => {
  it('is a no-op when no add is pending (before is null)', () => {
    expect(reconcileOptimisticPad({ pad: 0, before: null, current: 10 })).toEqual({ pad: 0, before: null });
  });

  it('establishes a baseline instead of absorbing when a pad exists but no confirmed snapshot was taken', () => {
    // e.g. a guest was added before the roster's first successful fetch landed for this meeting —
    // there's no way to tell how much of `current` already reflects the add, so this fetch just
    // becomes the new baseline rather than being credited as absorption.
    expect(reconcileOptimisticPad({ pad: 2, before: null, current: 10 })).toEqual({ pad: 2, before: 10 });
  });

  it('fully absorbs the pad once the refetch reflects every added row', () => {
    expect(reconcileOptimisticPad({ pad: 2, before: 10, current: 12 })).toEqual({ pad: 0, before: null });
  });

  it('only subtracts the absorbed delta on a partial catch-up, rebasing the snapshot', () => {
    expect(reconcileOptimisticPad({ pad: 2, before: 10, current: 11 })).toEqual({ pad: 1, before: 11 });
  });

  it('converges a partially-absorbed pad across a second refetch', () => {
    const first = reconcileOptimisticPad({ pad: 2, before: 10, current: 11 });
    expect(first).toEqual({ pad: 1, before: 11 });
    const second = reconcileOptimisticPad({ pad: first.pad, before: first.before, current: 12 });
    expect(second).toEqual({ pad: 0, before: null });
  });

  it('never produces a negative pad when the roster shrinks, rebasing to the new snapshot', () => {
    expect(reconcileOptimisticPad({ pad: 1, before: 10, current: 9 })).toEqual({ pad: 1, before: 9 });
  });
});

describe('isMeetingDeclinedForAllOccurrences', () => {
  const rsvp = (overrides: Partial<MeetingRsvp>): MeetingRsvp => ({
    id: 'r1',
    meeting_id: 'm1',
    registrant_id: 'reg1',
    username: 'alovelace',
    email: 'ada@example.com',
    response_type: 'declined',
    scope: 'all',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  });

  it('is true for a decline that covers every occurrence', () => {
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: rsvp({}) }))).toBe(true);
  });

  it('is false for a decline scoped to one date or onward', () => {
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: rsvp({ scope: 'single' }) }))).toBe(false);
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: rsvp({ scope: 'this_and_following' }) }))).toBe(false);
  });

  it('is false for accepted, maybe, or no RSVP', () => {
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: rsvp({ response_type: 'accepted' }) }))).toBe(false);
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: rsvp({ response_type: 'maybe' }) }))).toBe(false);
    expect(isMeetingDeclinedForAllOccurrences(buildMeetingFixture({ my_rsvp: null }))).toBe(false);
    expect(isMeetingDeclinedForAllOccurrences(null)).toBe(false);
  });
});

describe('isMeetingAccepted', () => {
  const rsvp = (response_type: MeetingRsvp['response_type'], scope: MeetingRsvp['scope'] = 'all'): MeetingRsvp => ({
    id: 'r1',
    meeting_id: 'm1',
    registrant_id: 'reg1',
    username: 'alovelace',
    email: 'ada@example.com',
    response_type,
    scope,
    created_at: '2026-01-01T00:00:00Z',
  });

  it('is true for an acceptance, whatever its scope', () => {
    expect(isMeetingAccepted(buildMeetingFixture({ my_rsvp: rsvp('accepted') }))).toBe(true);
    expect(isMeetingAccepted(buildMeetingFixture({ my_rsvp: rsvp('accepted', 'single') }))).toBe(true);
  });

  describe('recurring meetings', () => {
    const NEXT_OCCURRENCE_ID = '4070908800';
    const NEXT_START = '2099-01-01T10:00:00Z';
    const recurring = (my_rsvp: MeetingRsvp | null): Meeting =>
      buildMeetingFixture({
        id: 'm1',
        recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' },
        occurrences: [{ occurrence_id: NEXT_OCCURRENCE_ID, start_time: NEXT_START, duration: 60 }],
        my_rsvp,
      });

    it('counts an acceptance that covers the next date', () => {
      expect(isMeetingAccepted(recurring(rsvp('accepted', 'all')))).toBe(true);
      expect(isMeetingAccepted(recurring({ ...rsvp('accepted', 'single'), occurrence_id: NEXT_OCCURRENCE_ID }))).toBe(true);
    });

    it('does not count an acceptance given only for a different date', () => {
      // The BFF falls back to the newest series RSVP when none applies to the next date.
      expect(isMeetingAccepted(recurring({ ...rsvp('accepted', 'single'), occurrence_id: '1785247200' }))).toBe(false);
    });

    it.each(['single', 'this_and_following'] as const)('does not count a %s acceptance without a resolved recurring date', (scope) => {
      const meeting = { ...recurring({ ...rsvp('accepted', scope), occurrence_id: NEXT_OCCURRENCE_ID }), occurrences: [] };
      expect(isMeetingAccepted(meeting)).toBe(false);
    });

    it('counts an all-dates acceptance without a resolved recurring date', () => {
      expect(isMeetingAccepted({ ...recurring(rsvp('accepted', 'all')), occurrences: [] })).toBe(true);
    });
  });

  it('is false for maybe, declined, or no RSVP', () => {
    expect(isMeetingAccepted(buildMeetingFixture({ my_rsvp: rsvp('maybe') }))).toBe(false);
    expect(isMeetingAccepted(buildMeetingFixture({ my_rsvp: rsvp('declined') }))).toBe(false);
    expect(isMeetingAccepted(buildMeetingFixture({ my_rsvp: null }))).toBe(false);
    expect(isMeetingAccepted(null)).toBe(false);
  });
});

describe('isMeetingHiddenAsDeclined', () => {
  const declinedAll = { id: 'r1', response_type: 'declined', scope: 'all' } as MeetingRsvp;
  const ada = { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' };

  it('hides a meeting declined for every date', () => {
    expect(isMeetingHiddenAsDeclined(buildMeetingFixture({ my_rsvp: declinedAll }), 'ghopper')).toBe(true);
  });

  it('keeps a declined meeting the viewer organizes', () => {
    expect(isMeetingHiddenAsDeclined(buildMeetingFixture({ my_rsvp: declinedAll, created_by: ada }), 'alovelace')).toBe(false);
  });

  it('keeps a meeting that is not declined for every date', () => {
    expect(isMeetingHiddenAsDeclined(buildMeetingFixture({ my_rsvp: null }), 'ghopper')).toBe(false);
  });
});

describe('countMeetingDatesBefore', () => {
  const NOW = new Date('2026-10-01T12:00:00Z').getTime();
  const HOUR = 60 * 60_000;
  const DAY = 24 * HOUR;
  const iso = (ms: number): string => new Date(ms).toISOString();
  const occurrence = (startMs: number, overrides: Partial<MeetingOccurrence> = {}): MeetingOccurrence =>
    ({ occurrence_id: String(startMs / 1000), start_time: iso(startMs), duration: 30, ...overrides }) as MeetingOccurrence;

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts each active occurrence in the window, not each series', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const weekly = buildMeetingFixture({
      occurrences: [occurrence(NOW + DAY), occurrence(NOW + 3 * DAY), occurrence(NOW + 6 * DAY), occurrence(NOW + 8 * DAY)],
    });
    expect(countMeetingDatesBefore([weekly], NOW + 7 * DAY)).toBe(3);
  });

  it('skips cancelled and ended occurrences but keeps one in progress', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const series = buildMeetingFixture({
      occurrences: [occurrence(NOW - 2 * DAY), occurrence(NOW - 10 * 60_000), occurrence(NOW + DAY, { status: 'cancel' }), occurrence(NOW + 2 * DAY)],
    });
    expect(countMeetingDatesBefore([series], NOW + 7 * DAY)).toBe(2);
  });

  it('counts a one-time meeting once when it starts inside the window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const inside = buildMeetingFixture({ start_time: iso(NOW + 2 * HOUR), duration: 60 });
    const outside = buildMeetingFixture({ start_time: iso(NOW + 9 * DAY), duration: 60 });
    expect(countMeetingDatesBefore([inside, outside], NOW + 7 * DAY)).toBe(1);
  });
});

describe('formatMeetingOccurrenceLabel', () => {
  it('formats the start in the series timezone, naming the zone', () => {
    const fixture = occurrence({ occurrence_id: '1894114800', start_time: '2030-01-09T15:00:00Z', duration: 60 });

    expect(formatMeetingOccurrenceLabel(fixture, 'America/New_York')).toBe('Wed, Jan 9, 2030 · 10:00 AM EST');
  });

  it('falls back to the occurrence id for an unparseable start', () => {
    expect(formatMeetingOccurrenceLabel(occurrence({ occurrence_id: '42', start_time: 'nope', duration: 30 }), 'UTC')).toBe('42');
  });
});

describe('buildMeetingOccurrenceOptions', () => {
  const NOW = new Date('2030-01-05T12:00:00Z');
  const ended = occurrence({ occurrence_id: '1893494400', start_time: '2030-01-01T09:00:00Z', duration: 30 });
  const upcomingLater = occurrence({ occurrence_id: '1894608000', start_time: '2030-01-15T09:00:00Z', duration: 30 });
  const upcoming = occurrence({ occurrence_id: '1894006800', start_time: '2030-01-08T09:00:00Z', duration: 30 });
  const cancelled = occurrence({ occurrence_id: '1894611600', start_time: '2030-01-22T09:00:00Z', duration: 30 });
  const meeting = buildMeetingFixture({
    id: 'meeting-1',
    timezone: 'UTC',
    occurrences: [ended, upcomingLater, upcoming, cancelled],
    cancelled_occurrences: [cancelled.occurrence_id],
  });

  it('lists active occurrences that have not ended, earliest first', () => {
    expect(buildMeetingOccurrenceOptions(meeting, null, NOW).map((option) => option.value)).toEqual([upcoming.occurrence_id, upcomingLater.occurrence_id]);
  });

  it('keeps the included occurrence even when it has ended', () => {
    expect(buildMeetingOccurrenceOptions(meeting, ended.occurrence_id, NOW).map((option) => option.value)).toEqual([
      ended.occurrence_id,
      upcoming.occurrence_id,
      upcomingLater.occurrence_id,
    ]);
  });

  it('never brings back a cancelled occurrence', () => {
    expect(buildMeetingOccurrenceOptions(meeting, cancelled.occurrence_id, NOW).map((option) => option.value)).not.toContain(cancelled.occurrence_id);
  });

  it('keeps a running occurrence that inherits the series duration', () => {
    // Started 30 minutes before NOW, no duration of its own, series runs 60 minutes — still in progress.
    const running = occurrence({ occurrence_id: '1893841200', start_time: '2030-01-05T11:30:00Z', duration: 0 });
    const series = buildMeetingFixture({ id: 'meeting-2', timezone: 'UTC', duration: 60, occurrences: [running] });

    expect(buildMeetingOccurrenceOptions(series, null, NOW).map((option) => option.value)).toEqual([running.occurrence_id]);
  });
});

describe('mergeBatchRegistrantResponses', () => {
  const failure = (input: string, message: string): BatchRegistrantOperationResponse<string>['failures'][number] => ({ input, error: { message } });

  it('returns empty arrays and zero counts for no responses', () => {
    expect(mergeBatchRegistrantResponses<string>([])).toEqual({ successes: [], failures: [], summary: { total: 0, successful: 0, failed: 0 } });
  });

  it('returns a single response unchanged', () => {
    const response: BatchRegistrantOperationResponse<string> = {
      successes: ['reg-1', 'reg-2'],
      failures: [failure('reg-3', 'Not found')],
      summary: { total: 3, successful: 2, failed: 1 },
    };

    expect(mergeBatchRegistrantResponses([response])).toEqual(response);
  });

  it('concatenates successes and failures in request order and sums the counts', () => {
    const merged = mergeBatchRegistrantResponses<string>([
      { successes: ['reg-1', 'reg-2'], failures: [], summary: { total: 2, successful: 2, failed: 0 } },
      { successes: ['reg-3'], failures: [failure('reg-4', 'Forbidden')], summary: { total: 2, successful: 1, failed: 1 } },
      { successes: [], failures: [failure('reg-5', 'Request failed'), failure('reg-6', 'Request failed')], summary: { total: 2, successful: 0, failed: 2 } },
    ]);

    expect(merged.successes).toEqual(['reg-1', 'reg-2', 'reg-3']);
    expect(merged.failures.map((item) => item.input)).toEqual(['reg-4', 'reg-5', 'reg-6']);
    expect(merged.failures[0].error.message).toBe('Forbidden');
    expect(merged.summary).toEqual({ total: 6, successful: 3, failed: 3 });
  });

  it('concatenates without_group across chunks and leaves it off when no chunk reports one', () => {
    const guest = (email: string) => ({ email, committee_uid: 'c-1', committee_name: 'TSC' });
    const empty = { successes: [], failures: [], summary: { total: 0, successful: 0, failed: 0 } };

    const merged = mergeBatchRegistrantResponses<string>([
      { ...empty, without_group: [guest('a@example.com')] },
      empty,
      { ...empty, without_group: [guest('b@example.com')] },
    ]);
    expect(merged.without_group?.map((g) => g.email)).toEqual(['a@example.com', 'b@example.com']);

    expect('without_group' in mergeBatchRegistrantResponses<string>([empty, empty])).toBe(false);
  });
});

describe('describeGuestsWithoutGroup', () => {
  const guest = (email: string, uid = 'c-1', name?: string) => ({
    email,
    committee_uid: uid,
    ...(name !== undefined || uid === 'c-1' ? { committee_name: name ?? 'TSC' } : {}),
  });

  it('returns null when there is nothing to report', () => {
    expect(describeGuestsWithoutGroup(undefined)).toBeNull();
    expect(describeGuestsWithoutGroup([])).toBeNull();
  });

  it('names the group and its guests', () => {
    const message = describeGuestsWithoutGroup([guest('a@example.com'), guest('b@example.com')]);
    expect(message).toContain('(TSC: a@example.com, b@example.com)');
    expect(message).toContain('direct guests');
  });

  it('lists each group separately and falls back to a generic name', () => {
    const message = describeGuestsWithoutGroup([guest('a@example.com'), guest('b@example.com', 'c-2', undefined)]);
    expect(message).toContain('TSC: a@example.com; a group: b@example.com');
  });

  it('truncates a long guest list to a count and does not repeat an email', () => {
    const emails = Array.from({ length: 8 }, (_, i) => `g${i}@example.com`);
    const message = describeGuestsWithoutGroup([...emails.map((e) => guest(e)), guest('g0@example.com')]);
    expect(message).toContain('g0@example.com, g1@example.com, g2@example.com, g3@example.com, g4@example.com and 3 more');
    expect(message).not.toContain('g5@example.com');
  });
});

describe('isBatchRegistrantOperationResponse', () => {
  it('accepts a batch response, including an all-failed one', () => {
    expect(
      isBatchRegistrantOperationResponse({
        successes: [],
        failures: [{ input: 'reg-1', error: { message: 'Not found' } }],
        summary: { total: 1, successful: 0, failed: 1 },
      })
    ).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'Bad Request'],
    ['a validation error body', { error: 'Validation failed', validationErrors: [{ field: 'registrants', message: 'No registrants provided' }] }],
    ['a body missing failures', { successes: [], summary: { total: 0, successful: 0, failed: 0 } }],
    ['a body with a null summary', { successes: [], failures: [], summary: null }],
    ['a body with a non-numeric count', { successes: [], failures: [], summary: { total: '1', successful: 0, failed: 1 } }],
  ])('rejects %s', (_label, value) => {
    expect(isBatchRegistrantOperationResponse(value)).toBe(false);
  });
});

describe('getMeetingSelfRemovalMessage', () => {
  it('names the meeting and warns about losing the RSVP', () => {
    expect(getMeetingSelfRemovalMessage('Weekly sync')).toBe(
      'Remove yourself from "Weekly sync"? You will no longer be invited to any occurrence and will lose your RSVP.'
    );
  });

  it.each([[undefined], [false]])('does not mention a committee when invited_via_committee is %s', (viaCommittee) => {
    expect(getMeetingSelfRemovalMessage('Weekly sync', { viaCommittee })).not.toContain('committee');
  });

  it('tells a committee invitee the committee will not invite them again', () => {
    expect(getMeetingSelfRemovalMessage('Weekly sync', { viaCommittee: true })).toContain(
      "You stay in the committee, but it won't invite you to this meeting again."
    );
  });

  it('tells an organizer they stay an organizer', () => {
    expect(getMeetingSelfRemovalMessage('Weekly sync', { organizer: true })).toContain('You will still be an organizer of this meeting.');
  });

  it('says both when an organizer was invited through a committee', () => {
    const message = getMeetingSelfRemovalMessage('Weekly sync', { organizer: true, viaCommittee: true });

    expect(message).toContain('still be an organizer');
    expect(message).toContain("it won't invite you to this meeting again");
  });
});

describe('getMeetingSelfRemovalQuestion and getMeetingSelfRemovalNotes', () => {
  it('asks with curly quotes and lists only the notes that apply, organizer first', () => {
    expect(getMeetingSelfRemovalQuestion('Weekly sync')).toBe(
      'Remove yourself from “Weekly sync”? You will no longer be invited to any occurrence and will lose your RSVP.'
    );
    expect(getMeetingSelfRemovalNotes()).toEqual([]);
    expect(getMeetingSelfRemovalNotes({ organizer: true, viaCommittee: true })).toEqual([
      'You will still be an organizer of this meeting.',
      "You stay in the committee, but it won't invite you to this meeting again.",
    ]);
  });
});

describe('getMeetingOwnResendQuestion', () => {
  it('asks with curly quotes before resending the invite to the caller', () => {
    expect(getMeetingOwnResendQuestion('Weekly sync')).toBe("Resend your invitation to “Weekly sync”? We'll email it to your own address again.");
  });
});

describe('organizerDisplayName', () => {
  it('prefers the owner name', () => {
    expect(
      organizerDisplayName({ owner: { name: 'Test Organizer', username: 'test-organizer' }, created_by: { name: 'Other Person', username: 'op', email: '' } })
    ).toBe('Test Organizer');
  });

  it('falls back to created_by name when the owner is empty', () => {
    expect(organizerDisplayName({ owner: {}, created_by: { name: 'Pat Creator', username: 'pc', email: 'pc@example.com' } })).toBe('Pat Creator');
  });

  it('falls back to created_by name when the owner has no name', () => {
    expect(organizerDisplayName({ owner: { username: 'someone' }, created_by: { name: 'Pat Creator', username: 'pc', email: '' } })).toBe('Pat Creator');
  });

  it('falls back to the owner email local part when no name exists', () => {
    expect(organizerDisplayName({ owner: { email: 'jane.doe@acme-motors.example' } })).toBe('jane.doe');
  });

  it('falls back to Linux Foundation when nothing identifies a person', () => {
    expect(organizerDisplayName({ owner: {} })).toBe('Linux Foundation');
    expect(organizerDisplayName({})).toBe('Linux Foundation');
    expect(organizerDisplayName(null)).toBe('Linux Foundation');
  });

  it('never surfaces a service account as the organizer', () => {
    expect(organizerDisplayName({ owner: { username: 'zoom.webhooks', email: 'zoom.webhooks@example.com' } })).toBe('Linux Foundation');
    expect(organizerDisplayName({ created_by: { name: 'zoom.webhooks', username: 'zoom.webhooks', email: '' } })).toBe('Linux Foundation');
  });

  it('trims whitespace-only names', () => {
    expect(organizerDisplayName({ owner: { name: '   ', email: 'sam@acme-motors.example' } })).toBe('sam');
  });
});

describe('getMeetingCommitteeSelectionKey', () => {
  it('ignores group order, labels, duplicate statuses, and legacy status spellings', () => {
    const legacy: MeetingCommittee = { uid: 'group-a', name: 'Old label' };
    // Model the untyped wire value stored before the voting-status migration.
    Reflect.set(legacy, 'allowed_voting_statuses', ['Voting Rep', 'Observer', 'Voting Rep']);
    expect(getMeetingCommitteeSelectionKey([{ uid: 'group-b' }, legacy])).toBe(
      getMeetingCommitteeSelectionKey([
        { uid: 'group-a', name: 'New label', allowed_voting_statuses: ['observer', 'voting_rep'] },
        { uid: 'group-b', allowed_voting_statuses: [] },
      ])
    );
    expect(getMeetingCommitteeSelectionKey([null, undefined])).toBe(getMeetingCommitteeSelectionKey([]));
  });

  it('distinguishes group changes and voting-filter changes', () => {
    const original = getMeetingCommitteeSelectionKey([{ uid: 'group-a', allowed_voting_statuses: ['voting_rep'] }]);
    expect(original).not.toBe(getMeetingCommitteeSelectionKey([{ uid: 'group-b', allowed_voting_statuses: ['voting_rep'] }]));
    expect(original).not.toBe(getMeetingCommitteeSelectionKey([{ uid: 'group-a', allowed_voting_statuses: ['observer'] }]));
    expect(original).not.toBe(getMeetingCommitteeSelectionKey([{ uid: 'group-a' }]));
  });
});

describe('transformV1SummaryToV2 tombstone', () => {
  it("keeps an organizer's deletion marker on a v1 summary", () => {
    const v1 = {
      id: 'sum-1',
      content: '',
      deleted_at: '2026-12-07T12:00:00Z',
      deleted_by: { username: 'organizer', name: 'Org Anizer' },
    } as unknown as PastMeetingSummary;

    expect(transformV1SummaryToV2(v1)).toMatchObject({
      uid: 'sum-1',
      deleted_at: '2026-12-07T12:00:00Z',
      deleted_by: { username: 'organizer', name: 'Org Anizer' },
    });
  });

  it('adds no deletion fields to a summary that was never deleted', () => {
    const v1 = { id: 'sum-1', content: 'Notes' } as unknown as PastMeetingSummary;

    expect(transformV1SummaryToV2(v1)).not.toHaveProperty('deleted_at');
  });
});

describe('one-off meeting RSVP freshness', () => {
  const start = '2026-12-20T15:00:00Z';
  const startMs = String(Date.parse(start));
  const oneOff = buildMeetingFixture({
    id: 'm-1',
    start_time: start,
    response_resets: [{ from_occurrence_id: startMs, reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5 }],
  });
  const answer = (ics_sequence: number): MeetingRsvp => ({
    id: `a${ics_sequence}`,
    meeting_id: 'm-1',
    registrant_id: 'r-1',
    username: 'alice',
    email: 'alice@example.com',
    response_type: 'declined',
    scope: 'all',
    created_at: '2026-12-15T23:46:15Z',
    ics_sequence,
  });

  it('judges a non-recurring meeting against its own start', () => {
    expect(resolveRsvpFreshnessOccurrenceId(oneOff)).toBe(startMs);
  });

  it('drops an answer to an older invite and reports it as the previous answer', () => {
    expect(selectMeetingRsvp(oneOff, undefined, [answer(4)])).toBeNull();
    expect(selectMeetingPreviousRsvp(oneOff, undefined, [answer(4)])?.response_type).toBe('declined');
  });

  it('keeps an answer to the updated invite', () => {
    expect(selectMeetingRsvp(oneOff, undefined, [answer(5)])?.id).toBe('a5');
    expect(selectMeetingPreviousRsvp(oneOff, undefined, [answer(5)])).toBeNull();
  });
});

describe('getMeetingPreviousRsvpHint', () => {
  const start = '2026-12-20T15:00:00Z';
  const startMs = String(Date.parse(start));
  const resets = [{ from_occurrence_id: startMs, reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5 }];
  const answer = (response_type: MeetingRsvp['response_type'], ics_sequence: number): MeetingRsvp => ({
    id: `a-${response_type}`,
    meeting_id: 'm-1',
    registrant_id: 'r-1',
    username: 'alice',
    email: 'alice@example.com',
    response_type,
    scope: 'all',
    created_at: '2026-12-15T23:46:15Z',
    ics_sequence,
  });
  const meeting = (overrides: Partial<Meeting>) => buildMeetingFixture({ id: 'm-1', start_time: start, response_resets: resets, ...overrides });

  it.each([
    ['a stale accepted answer', meeting({ my_rsvps: [answer('accepted', 4)] }), 'previously Accepted'],
    ['a stale declined answer', meeting({ my_rsvps: [answer('declined', 4)] }), 'previously Declined'],
    ['a stale maybe answer', meeting({ my_rsvps: [answer('maybe', 4)] }), 'previously Maybe'],
    ['an answer to the updated invite', meeting({ my_rsvps: [answer('accepted', 5)] }), ''],
    ['no answer at all', meeting({ my_rsvps: [] }), ''],
    ['no reset recorded', meeting({ my_rsvps: [answer('accepted', 1)], response_resets: undefined }), ''],
  ])('returns the right hint for %s', (_name, subject, expected) => {
    expect(getMeetingPreviousRsvpHint(subject, undefined)).toBe(expected);
  });

  it('falls back to the single previous answer when the answer history is not loaded', () => {
    expect(getMeetingPreviousRsvpHint(meeting({ my_rsvps: undefined, my_previous_rsvp: answer('declined', 4) }), undefined)).toBe('previously Declined');
    expect(getMeetingPreviousRsvpHint(meeting({ my_rsvps: undefined, my_previous_rsvp: undefined }), undefined)).toBe('');
  });

  it('judges the fallback answer against the requested date', () => {
    const laterMs = String(Date.parse(start) + 7 * 24 * 60 * 60 * 1000);
    const singleReset = [{ from_occurrence_id: startMs, reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5, single_occurrence: true }];
    const recurring = meeting({
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      response_resets: singleReset,
      my_rsvps: undefined,
      my_previous_rsvp: answer('declined', 4),
    });
    expect(getMeetingPreviousRsvpHint(recurring, startMs)).toBe('previously Declined');
    expect(getMeetingPreviousRsvpHint(recurring, laterMs)).toBe('');
  });
});

describe('getLatestResetSequence', () => {
  const reset = (ics_sequence?: number) => ({ from_occurrence_id: '1797552000', reset_at: '2026-12-16T00:10:40Z', ics_sequence });

  it.each([
    ['no resets', undefined, undefined],
    ['an empty list', [], undefined],
    ['resets recorded without a sequence', [reset(), reset(0)], undefined],
    ['the highest sequence among several', [reset(3), reset(7), reset(5)], 7],
  ])('returns the right value for %s', (_name, resets, expected) => {
    expect(getLatestResetSequence({ response_resets: resets })).toBe(expected);
  });
});

describe('isZoomExpiryRefusal', () => {
  it('recognises the meetings API refusal', () => {
    expect(
      isZoomExpiryRefusal(
        'start_time is more than 360 days after 2026-01-10: Zoom deletes meetings that are not started for 12 months, so schedule the meeting within 360 days'
      )
    ).toBe(true);
  });

  it('ignores other validation messages and empty values', () => {
    expect(isZoomExpiryRefusal('start_time must be in the future')).toBe(false);
    expect(isZoomExpiryRefusal('')).toBe(false);
    expect(isZoomExpiryRefusal(undefined)).toBe(false);
    expect(isZoomExpiryRefusal(null)).toBe(false);
  });
});
