// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BEHAVIORAL_CLASS_CALENDAR_COLORS,
  CANCELLED_COLOR,
  MEETING_TYPE_COLORS,
  PAST_MEETING_CALENDAR_COLOR,
  PUBLIC_CALENDAR_LEGEND,
} from '../constants/calendar-colors.constants';

import {
  meetingToCalendarEvents,
  publicMeetingToCalendarEvents,
  publicMeetingToCalendarGridEntries,
  toPublicCalendarItems,
  toPublicCalendarEvents,
  buildPublicMeetingIcs,
  resolvePublicCalendarModalState,
  resolveMeetingCalendarClickRoute,
  resolvePublicCalendarLegend,
  expandRecurrenceDates,
  resolveRecurrenceExpansionStart,
} from './meeting-calendar.utils';

import { MeetingVisibility, RecurrenceType } from '../enums';
import type { Meeting, MeetingOccurrenceSummary, MeetingRecurrence, PublicCalendarMeeting, PublicCalendarModalFacts } from '../interfaces';
import type { PublicCalendarCommittee, PublicCalendarCommitteeContext } from '../interfaces/calendar.interface';

describe('meetingToCalendarEvents', () => {
  it('does not style in-progress v1_past_meeting rows as past', () => {
    const events = meetingToCalendarEvents({
      meeting_and_occurrence_id: '99152950841-1630560600000',
      start_time: new Date(Date.now() - 30 * 60_000).toISOString(),
      duration: 60,
      title: 'Live sync',
    } as never);

    expect(events[0].classNames).not.toContain('meeting-event-past');
  });

  it('styles ended v1_past_meeting rows as past', () => {
    const events = meetingToCalendarEvents({
      meeting_and_occurrence_id: '99152950841-1630560600000',
      start_time: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
      duration: 60,
      title: 'Completed sync',
    } as never);

    expect(events[0].classNames).toContain('meeting-event-past');
  });

  describe('project prefix for rolled-up meetings', () => {
    // Complete typed defaults, so a change to the Meeting interface fails type checking here.
    function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
      return {
        id: 'm-1',
        created_at: '',
        modified_at: '',
        project_uid: 'child',
        project_name: 'TraderX',
        start_time: new Date(Date.now() + 60 * 60_000).toISOString(),
        duration: 30,
        timezone: 'UTC',
        title: 'Weekly sync',
        description: '',
        recurrence: null,
        committees: [],
        meeting_type: 'Technical',
        visibility: MeetingVisibility.PUBLIC,
        restricted: false,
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
    const subProjectMeeting = buildMeeting();

    it('prefixes the project name when the meeting belongs to another project', () => {
      expect(meetingToCalendarEvents(subProjectMeeting, 'foundation')[0].title).toBe('TraderX · Weekly sync');
    });

    it('leaves the title alone for the calendar project itself or without a context', () => {
      expect(meetingToCalendarEvents(subProjectMeeting, 'child')[0].title).toBe('Weekly sync');
      expect(meetingToCalendarEvents(subProjectMeeting)[0].title).toBe('Weekly sync');
    });
  });

  describe('next_occurrence_start_time fallback (LFXV2-2054)', () => {
    // Complete typed defaults, matching the `buildMeeting` helper above — kept local to this describe
    // block so these regression tests don't depend on unrelated suites being edited in step.
    function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
      return {
        id: 'm-1',
        created_at: '',
        modified_at: '',
        project_uid: 'child',
        project_name: '',
        start_time: new Date(Date.now() - 400 * 24 * 60 * 60_000).toISOString(),
        duration: 30,
        timezone: 'UTC',
        title: 'Weekly sync',
        description: '',
        recurrence: { type: 'weekly' } as never,
        committees: [],
        meeting_type: 'Technical',
        visibility: MeetingVisibility.PUBLIC,
        restricted: false,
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

    it('synthesizes an event for next_occurrence_start_time when the cached occurrences array does not cover it', () => {
      // The cached occurrences only carry a future Wednesday series date; today's (next) occurrence
      // is known only via the upstream-resolved next_occurrence_start_time.
      const nextOccurrence = new Date(Date.now() + 60 * 60_000).toISOString();
      const cachedOnly = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
      const meeting = buildMeeting({
        next_occurrence_start_time: nextOccurrence,
        occurrences: [{ occurrence_id: 'occ-1', start_time: cachedOnly, duration: 30 } as MeetingOccurrenceSummary as never],
      });

      const events = meetingToCalendarEvents(meeting);

      expect(events).toHaveLength(2);
      expect(events.some((e) => e.start === nextOccurrence)).toBe(true);
      expect(events.find((e) => e.start === nextOccurrence)?.classNames).not.toContain('meeting-event-past');
    });

    it('does not duplicate an event when next_occurrence_start_time is already a cached occurrence', () => {
      const start = new Date(Date.now() + 60 * 60_000).toISOString();
      const meeting = buildMeeting({
        next_occurrence_start_time: start,
        occurrences: [{ occurrence_id: 'occ-1', start_time: start, duration: 30 } as MeetingOccurrenceSummary as never],
      });

      const events = meetingToCalendarEvents(meeting);

      expect(events).toHaveLength(1);
    });

    it('prefers next_occurrence_start_time over the stale series start_time when occurrences is empty', () => {
      const nextOccurrence = new Date(Date.now() + 60 * 60_000).toISOString();
      const meeting = buildMeeting({
        next_occurrence_start_time: nextOccurrence,
        occurrences: [],
      });

      const [event] = meetingToCalendarEvents(meeting);

      expect(event.start).toBe(nextOccurrence);
      expect(event.classNames).not.toContain('meeting-event-past');
    });

    it('falls back to the series start_time when neither occurrences nor next_occurrence_start_time is available', () => {
      const meeting = buildMeeting({ next_occurrence_start_time: undefined, occurrences: [] });

      const [event] = meetingToCalendarEvents(meeting);

      expect(event.start).toBe(meeting.start_time);
    });

    it('expands every future occurrence from the recurrence rule when the server sends an empty occurrences array', () => {
      // Regression for the project-lens calendar missing occurrences (e.g. Jan 1 and Jan 8) that the
      // public calendar still showed: a valid recurrence with occurrences: [] must expand the whole
      // series via expandRecurrenceDates, not fall through to the single-event branch.
      const start = new Date(Date.now() - 400 * 24 * 60 * 60_000).toISOString();
      const recurrence: MeetingRecurrence = {
        type: RecurrenceType.WEEKLY,
        repeat_interval: 1,
        weekly_days: String(new Date().getUTCDay() + 1),
      } as MeetingRecurrence;
      const meeting = buildMeeting({
        start_time: start,
        next_occurrence_start_time: undefined,
        recurrence,
        occurrences: [],
      });

      const events = meetingToCalendarEvents(meeting);
      const expected = expandRecurrenceDates(start, recurrence, meeting.duration, meeting.cancelled_occurrences, new Date(), meeting.timezone);

      expect(expected.length).toBeGreaterThan(1);
      expect(events.map((e) => e.start)).toEqual(expected.map((o) => o.start_time));
    });
  });
});

describe('publicMeetingToCalendarEvents', () => {
  function publicMeeting(over: Partial<PublicCalendarMeeting> = {}): PublicCalendarMeeting {
    return {
      id: 'meeting-1',
      title: 'Technical Steering Committee',
      start_time: new Date(Date.now() + 60 * 60_000).toISOString(),
      duration: 60,
      timezone: 'America/New_York',
      meeting_type: null,
      restricted: false,
      recurrence: null,
      ...over,
    };
  }

  it('never emits a password into extendedProps, so a click cannot forward one into the join URL', () => {
    // The public projection has no `password` field at all, but a future refactor pointing this
    // mapper back at a full Meeting would silently reintroduce the leak — so the click route the
    // event actually produces is asserted, not just the absence of the key.
    const [event] = publicMeetingToCalendarEvents({ ...publicMeeting(), password: 'super-secret' } as PublicCalendarMeeting);

    expect(event.extendedProps).not.toHaveProperty('password');
    const route = resolveMeetingCalendarClickRoute(event.extendedProps!);
    expect(route?.queryParams ?? {}).not.toHaveProperty('password');
  });

  it('expands occurrences using the series title and marks cancelled ones inert', () => {
    const events = publicMeetingToCalendarEvents(
      publicMeeting({
        cancelled_occurrences: ['1630560600'],
        occurrences: [
          { occurrence_id: '1630560600', start_time: new Date(Date.now() + 60 * 60_000).toISOString(), duration: 30 },
          { occurrence_id: '1630647000', start_time: new Date(Date.now() + 120 * 60_000).toISOString(), duration: 30 },
        ],
      })
    );

    expect(events).toHaveLength(2);
    expect(events.every((e) => e.title === 'Technical Steering Committee')).toBe(true);
    expect(events[0].classNames).toContain('cursor-default');
    expect(resolveMeetingCalendarClickRoute(events[0].extendedProps!)).toBeNull();
    expect(events[1].classNames).not.toContain('cursor-default');
  });

  describe('cancelled occurrences of an expanded series whose start_time has drifted from its real occurrences', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const weeklyOnMonday = (): MeetingRecurrence => ({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' });
    ({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2', end_times: null, end_date_time: null }) as unknown as MeetingRecurrence;

    // Series start is 10:00 America/New_York but the real (cancelled) occurrences are at 10:30, so the expanded
    // ids never equal the cancelled ids.
    const driftedWeekly = (): PublicCalendarMeeting =>
      publicMeeting({
        start_time: '2026-05-04T14:00:00Z',
        recurrence: weeklyOnMonday(),
        cancelled_occurrences: ['1797867000', '1798471800'],
      });

    it('renders the cancelled dates as inert cancelled events and no live event on the same days', () => {
      vi.useFakeTimers({ now: new Date('2026-12-16T19:00:00Z'), toFake: ['Date'] });

      const events = publicMeetingToCalendarEvents(driftedWeekly());
      const cancelled = events.filter((e) => e.extendedProps?.cancelled);

      expect(cancelled.map((e) => e.start)).toEqual(['2026-12-21T15:30:00.000Z', '2026-12-28T15:30:00.000Z']);
      expect(cancelled.every((e) => e.classNames?.includes('cursor-default'))).toBe(true);
      expect(cancelled.every((e) => resolveMeetingCalendarClickRoute(e.extendedProps!) === null)).toBe(true);
      expect(events.filter((e) => !e.extendedProps?.cancelled && ['2026-12-21', '2026-12-28'].includes(String(e.start).slice(0, 10)))).toEqual([]);
      expect(events.some((e) => !e.extendedProps?.cancelled && e.start === '2027-01-04T15:00:00.000Z')).toBe(true);
    });

    it('drops a later drifted live date on a cancelled day once the cancelled time has started', () => {
      // Real occurrence 10:30 ET (already started at 10:45), series time drifted later to 11:00 ET.
      vi.useFakeTimers({ now: new Date('2026-12-21T15:45:00Z'), toFake: ['Date'] });

      const events = publicMeetingToCalendarEvents({ ...driftedWeekly(), start_time: '2026-05-04T15:00:00Z' });

      expect(events.filter((e) => !e.extendedProps?.cancelled && String(e.start).startsWith('2026-12-21'))).toEqual([]);
    });

    it('keeps a cancelled final date cancelled rather than falling back to the live series start', () => {
      // Last date of the series: drifted 11:00 ET start, cancelled 10:30 ET already started at 10:45.
      const now = new Date('2026-12-21T15:45:00Z');
      vi.useFakeTimers({ now, toFake: ['Date'] });
      const lastDate = (): PublicCalendarMeeting => ({
        ...driftedWeekly(),
        start_time: '2026-12-21T16:00:00Z',
        cancelled_occurrences: ['1797867000'],
        recurrence: { ...weeklyOnMonday(), end_date_time: '2026-12-21T23:00:00Z' },
      });

      const events = publicMeetingToCalendarEvents(lastDate());

      expect(events).toHaveLength(1);
      expect(events[0].extendedProps?.cancelled).toBe(true);
      expect(events[0].start).toBe('2026-12-21T15:30:00.000Z');
      expect(publicMeetingToCalendarGridEntries(lastDate(), now)).toEqual([]);
      expect(buildPublicMeetingIcs(lastDate(), now)).not.toContain('DTSTART:20261221');
    });

    it('leaves cancelled dates out of the grid entries and the ics', () => {
      const now = new Date('2026-12-16T19:00:00Z');
      const entries = publicMeetingToCalendarGridEntries(driftedWeekly(), now);

      expect(entries.map((e) => e.startTime)).not.toContain('2026-12-21T15:00:00.000Z');
      expect(entries.map((e) => e.startTime)).not.toContain('2026-12-21T15:30:00.000Z');
      expect(buildPublicMeetingIcs(driftedWeekly(), now)).not.toContain('DTSTART:20261221');
    });
  });

  it('falls back to the series duration for an occurrence with no per-occurrence override', () => {
    // Without the fallback, isOccurrencePast computes NaN (so an ended occurrence never styles as
    // past) and addMinutesToDate silently substitutes 60 minutes — wrong end time for any meeting
    // whose series duration isn't 60, and no durationMinutes for the click route to build from.
    const start = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
    const [event] = publicMeetingToCalendarEvents(publicMeeting({ duration: 90, occurrences: [{ occurrence_id: '1630560600', start_time: start } as never] }));

    expect(event.extendedProps?.durationMinutes).toBe(90);
    expect(new Date(event.end!).getTime() - new Date(start).getTime()).toBe(90 * 60_000);
    expect(event.classNames).toContain('meeting-event-past');
  });

  it('links a past-meeting row through its composite resource id', () => {
    const [event] = publicMeetingToCalendarEvents(
      publicMeeting({
        meeting_and_occurrence_id: '99152950841-1630560600000',
        scheduled_start_time: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
      })
    );

    expect(event.classNames).toContain('meeting-event-past');
    expect(resolveMeetingCalendarClickRoute(event.extendedProps!)?.path).toEqual(['/meetings', '99152950841-1630560600000']);
  });

  describe('committee attribution', () => {
    const tsc: PublicCalendarCommittee = { uid: 'uid-tsc', name: 'TSC', behavioralClass: 'oversight-committee' };
    const board: PublicCalendarCommittee = { uid: 'uid-board', name: 'Governing Board', behavioralClass: 'governing-board' };
    const directory: PublicCalendarCommitteeContext = { committeesByUid: { [tsc.uid]: tsc, [board.uid]: board } };

    it('colours the event by behavioural class and suffixes the group name', () => {
      const [event] = publicMeetingToCalendarEvents(publicMeeting({ title: 'Weekly sync', committee_uids: [tsc.uid] }), directory);

      expect(event.title).toBe('Weekly sync · TSC');
      expect(event.backgroundColor).toBe(BEHAVIORAL_CLASS_CALENDAR_COLORS['oversight-committee'].bg);
    });

    it('prefers the actively filtered committee over the first association and drops the suffix', () => {
      const [event] = publicMeetingToCalendarEvents(publicMeeting({ title: 'Weekly sync', committee_uids: [tsc.uid, board.uid] }), {
        ...directory,
        activeCommitteeUid: board.uid,
      });

      expect(event.title).toBe('Weekly sync');
      expect(event.backgroundColor).toBe(BEHAVIORAL_CLASS_CALENDAR_COLORS['governing-board'].bg);
    });

    it('ignores committees absent from the public directory', () => {
      // The feed publishes UIDs for every associated committee, including ones the public group
      // directory does not list. Those must not colour or label anything.
      const [event] = publicMeetingToCalendarEvents(publicMeeting({ title: 'Weekly sync', committee_uids: ['uid-private', tsc.uid] }), directory);

      expect(event.title).toBe('Weekly sync · TSC');
    });

    it('renders default styling with no context, no committees, or no directory match', () => {
      const bare = publicMeetingToCalendarEvents(publicMeeting({ title: 'Weekly sync' }))[0];
      const unmatched = publicMeetingToCalendarEvents(publicMeeting({ title: 'Weekly sync', committee_uids: ['uid-private'] }), directory)[0];

      expect(bare.title).toBe('Weekly sync');
      expect(unmatched.title).toBe('Weekly sync');
      expect(unmatched.backgroundColor).toBe(bare.backgroundColor);
    });

    it('keeps the cancelled and past treatments rather than the committee colour', () => {
      // Cancelled/past state tells the reader more than which group owns the meeting, so it wins.
      const [cancelled] = publicMeetingToCalendarEvents(
        publicMeeting({
          committee_uids: [tsc.uid],
          cancelled_occurrences: ['1630560600'],
          occurrences: [{ occurrence_id: '1630560600', start_time: new Date(Date.now() + 60 * 60_000).toISOString(), duration: 30 }],
        }),
        directory
      );
      const [past] = publicMeetingToCalendarEvents(
        publicMeeting({ committee_uids: [tsc.uid], start_time: new Date(Date.now() - 3 * 60 * 60_000).toISOString() }),
        directory
      );

      expect(cancelled.backgroundColor).toBe(CANCELLED_COLOR.bg);
      expect(past.backgroundColor).toBe(PAST_MEETING_CALENDAR_COLOR.bg);
    });
  });
});

describe('resolvePublicCalendarLegend', () => {
  it('lists only the colours the given events actually use', () => {
    const legend = resolvePublicCalendarLegend([{ backgroundColor: BEHAVIORAL_CLASS_CALENDAR_COLORS['working-group'].bg }]);

    expect(legend.map((entry) => entry.label)).toEqual(['Working Groups']);
  });

  it('names the state treatments that override a group colour', () => {
    const legend = resolvePublicCalendarLegend([{ backgroundColor: PAST_MEETING_CALENDAR_COLOR.bg }, { backgroundColor: CANCELLED_COLOR.bg }]);

    expect(legend.map((entry) => entry.label)).toEqual(['Past', 'Cancelled']);
  });

  it('returns nothing for an empty calendar', () => {
    expect(resolvePublicCalendarLegend([])).toEqual([]);
  });

  it('covers every colour the public mapper can emit', () => {
    // The legend filters a fixed table, so a colour missing from PUBLIC_CALENDAR_LEGEND is not a
    // visible error — it silently drops that swatch and leaves the hue unexplained.
    const emittable = [
      ...Object.values(BEHAVIORAL_CLASS_CALENDAR_COLORS).map((color) => color.bg),
      MEETING_TYPE_COLORS['default'].bg,
      PAST_MEETING_CALENDAR_COLOR.bg,
      CANCELLED_COLOR.bg,
    ];

    expect(resolvePublicCalendarLegend(emittable.map((backgroundColor) => ({ backgroundColor })))).toHaveLength(emittable.length);
    // Pairwise-distinct colours, otherwise the filter above cannot tell two entries apart.
    expect(new Set(PUBLIC_CALENDAR_LEGEND.map((entry) => entry.color)).size).toBe(PUBLIC_CALENDAR_LEGEND.length);
  });
});

describe('publicMeetingToCalendarGridEntries', () => {
  const now = new Date('2026-10-10T12:00:00Z');
  const meeting: PublicCalendarMeeting = {
    id: 'meeting-1',
    title: 'Technical Steering Committee',
    start_time: '2026-10-01T15:00:00Z',
    duration: 60,
    timezone: 'America/New_York',
    meeting_type: 'Technical',
    restricted: false,
    recurrence: null,
  };

  it('lists occurrences by type and past state, leaving cancelled ones out', () => {
    const noDuration: MeetingOccurrenceSummary = { occurrence_id: '1792000000', start_time: '2026-10-15T15:00:00Z', duration: 0 };
    // @ts-expect-error indexed occurrences omit duration when it matches the series
    delete noDuration.duration;
    const entries = publicMeetingToCalendarGridEntries(
      {
        ...meeting,
        cancelled_occurrences: ['1791000000'],
        occurrences: [
          { occurrence_id: '1790000000', start_time: '2026-10-01T15:00:00Z', duration: 30 },
          { occurrence_id: '1791000000', start_time: '2026-10-08T15:00:00Z', duration: 30 },
          noDuration,
        ],
      },
      now
    );

    expect(entries).toEqual([
      {
        key: 'meeting-1-1790000000',
        title: 'Technical Steering Committee',
        type: 'Technical',
        startTime: '2026-10-01T15:00:00Z',
        durationMinutes: 30,
        past: true,
      },
      {
        key: 'meeting-1-1792000000',
        title: 'Technical Steering Committee',
        type: 'Technical',
        startTime: '2026-10-15T15:00:00Z',
        durationMinutes: 60,
        past: false,
      },
    ]);
  });

  it('keys a past-meeting row by its composite id at its scheduled start', () => {
    const [entry] = publicMeetingToCalendarGridEntries(
      { ...meeting, scheduled_start_time: '2026-10-02T15:00:00Z', meeting_and_occurrence_id: '99152950841-1630560600000' },
      now
    );

    expect(entry).toMatchObject({ key: '99152950841-1630560600000', startTime: '2026-10-02T15:00:00Z', past: true });
  });
});

describe('buildPublicMeetingIcs', () => {
  it('folds a long title without losing line separators', () => {
    const title = `${'A'.repeat(70)}\u2028Beta`;
    const meeting: PublicCalendarMeeting = {
      id: 'meeting-2',
      title,
      start_time: '2026-10-01T15:00:00Z',
      duration: 60,
      timezone: 'UTC',
      meeting_type: null,
      restricted: false,
      recurrence: null,
    };

    expect(buildPublicMeetingIcs(meeting).replace(/\r\n /g, '')).toContain(`SUMMARY:${title}`);
  });

  it('lists every uncancelled date of the series under the feed UIDs, escaping the title', () => {
    const ics = buildPublicMeetingIcs(
      {
        id: 'meeting-1',
        title: 'Board; budget, Q4',
        start_time: '2026-10-01T15:00:00Z',
        duration: 60,
        timezone: 'UTC',
        meeting_type: 'Board',
        restricted: false,
        recurrence: null,
        cancelled_occurrences: ['2'],
        occurrences: [
          { occurrence_id: '1', start_time: '2026-10-01T15:00:00Z', duration: 30 },
          { occurrence_id: '2', start_time: '2026-10-08T15:00:00Z', duration: 30 },
          { occurrence_id: '3', start_time: '2026-10-15T15:00:00Z', duration: 30 },
        ],
      },
      new Date('2026-10-10T12:00:00Z')
    );

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    // UIDs match the project feed's, so a subscribed calendar doesn't list the dates twice.
    expect([...ics.matchAll(/^UID:([^@\r]+)@(\S+)$/gm)].map((match) => [match[1], match[2] === ['lfx', 'linuxfoundation', 'org'].join('.')])).toEqual([
      ['meeting-1-1', true],
      ['meeting-1-3', true],
    ]);
    expect(ics).toContain('DTSTART:20261015T150000Z\r\nDTEND:20261015T153000Z');
    expect(ics).toContain('SEQUENCE:0\r\nSUMMARY:Board\\; budget\\, Q4\r\nDESCRIPTION:Board\\; budget\\, Q4');
  });
});

describe('resolvePublicCalendarModalState', () => {
  const facts = (over: Partial<PublicCalendarModalFacts> = {}): PublicCalendarModalFacts => ({
    signedIn: false,
    failed: false,
    past: false,
    live: false,
    restricted: false,
    invited: false,
    recording: false,
    summary: false,
    access: true,
    ...over,
  });

  it.each([
    ['past, signed out, both published', facts({ past: true, recording: true, summary: true }), 'Ended', null, ['sign-in-summary', 'sign-in-watch']],
    [
      'past, signed in, both published',
      facts({ past: true, signedIn: true, recording: true, summary: true }),
      'Ended',
      null,
      ['view-summary', 'watch-recording'],
    ],
    ['past, nothing published', facts({ past: true }), 'Ended', 'No recording or summary was published for this meeting.', []],
    [
      'past, signed in without access',
      facts({ past: true, signedIn: true, access: false, recording: true }),
      'Ended',
      "Only the meeting's invited guests can see its recording and summary.",
      [],
    ],
    ['restricted, signed out', facts({ restricted: true }), 'Invite only', "Only invited guests can join. Sign in to check if you're invited.", ['sign-in']],
    ['restricted, invited', facts({ restricted: true, signedIn: true, invited: true }), "You're invited", null, ['add-to-calendar']],
    ['restricted, invited, live', facts({ restricted: true, signedIn: true, invited: true, live: true }), "You're invited", null, ['join']],
    [
      'restricted, not invited',
      facts({ restricted: true, signedIn: true }),
      'Invite only',
      'Only invited guests can join this meeting. Contact the organizers if you think you should be invited.',
      [],
    ],
    ['public, live', facts({ live: true }), null, null, ['join']],
    [
      'details failed, public',
      facts({ signedIn: true, failed: true }),
      null,
      "We couldn't load your details for this meeting. Try again in a moment.",
      ['add-to-calendar'],
    ],
    [
      'details failed, public, live',
      facts({ signedIn: true, failed: true, live: true }),
      null,
      "We couldn't load your details for this meeting. Try again in a moment.",
      ['join'],
    ],
    [
      'details failed, restricted',
      facts({ signedIn: true, failed: true, restricted: true }),
      null,
      "We couldn't load your details for this meeting. Try again in a moment.",
      [],
    ],
    ['public, signed out', facts(), null, null, ['add-to-calendar', 'sign-in-register']],
    [
      'public, registered',
      facts({ signedIn: true, invited: true }),
      'Registered',
      "You'll get the join link by email before the meeting starts.",
      ['add-to-calendar'],
    ],
    ['public, not registered', facts({ signedIn: true }), null, null, ['add-to-calendar', 'register']],
  ])('%s', (_case, input, badge, note, actions) => {
    const state = resolvePublicCalendarModalState(input);

    expect([state.badge?.label ?? null, state.note?.text ?? null, state.actions]).toEqual([badge, note, actions]);
  });
});

describe('toPublicCalendarItems', () => {
  it('keeps a date that is both live and archived once, as the archived row', () => {
    const base: PublicCalendarMeeting = {
      id: 'series-1',
      title: 'Sync',
      start_time: '2026-10-01T15:00:00Z',
      duration: 60,
      timezone: 'UTC',
      meeting_type: null,
      restricted: false,
      recurrence: null,
    };
    const items = toPublicCalendarItems(
      [
        { ...base, occurrences: [{ occurrence_id: '1790000000', start_time: '2026-10-01T15:00:00Z', duration: 60 }] },
        { ...base, scheduled_start_time: '2026-10-01T15:00:00Z', meeting_and_occurrence_id: 'series-1-1790000000000' },
        { ...base, id: 'series-2', start_time: '2026-09-30T15:00:00Z' },
      ],
      new Date('2026-10-10T12:00:00Z')
    );

    expect(items.map((item) => item.entry.key)).toEqual(['series-2', 'series-1-1790000000000']);
  });
});

describe('toPublicCalendarEvents', () => {
  it('keeps a date that is both live and archived once, as the archived row', () => {
    const base: PublicCalendarMeeting = {
      id: 'series-1',
      title: 'Sync',
      start_time: '2026-10-01T15:00:00Z',
      duration: 60,
      timezone: 'UTC',
      meeting_type: null,
      restricted: false,
      recurrence: null,
    };
    const events = toPublicCalendarEvents([
      { ...base, occurrences: [{ occurrence_id: '1790000000', start_time: '2026-10-01T15:00:00Z', duration: 60 }] },
      { ...base, scheduled_start_time: '2026-10-01T15:00:00Z', meeting_and_occurrence_id: 'series-1-1790000000000' },
      { ...base, id: 'series-2', start_time: '2026-09-30T15:00:00Z' },
    ]);

    expect(events.map((event) => event.id)).toEqual(['series-2', 'series-1-1790000000000']);
  });
});

describe('expandRecurrenceDates', () => {
  const NOW = new Date('2026-10-01T12:00:00Z');

  it('returns empty for an invalid series start', () => {
    expect(expandRecurrenceDates('not-a-date', { type: RecurrenceType.WEEKLY, repeat_interval: 1 } as MeetingRecurrence, 60, [], NOW)).toEqual([]);
  });

  it('returns empty for an unknown recurrence type', () => {
    expect(expandRecurrenceDates('2026-01-01T10:00:00Z', { type: 99 as RecurrenceType, repeat_interval: 1 } as MeetingRecurrence, 60, [], NOW)).toEqual([]);
  });

  it.each([0, -1, NaN, Infinity])('returns empty for invalid repeat_interval=%s', (interval) => {
    expect(expandRecurrenceDates('2026-10-01T10:00:00Z', { type: RecurrenceType.DAILY, repeat_interval: interval } as MeetingRecurrence, 60, [], NOW)).toEqual(
      []
    );
  });

  it('never emits a date before the series start', () => {
    const futureStart = '2026-10-15T14:00:00Z';
    const multiDay: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '3,5' } as MeetingRecurrence;
    const results = expandRecurrenceDates(futureStart, multiDay, 60, [], NOW);
    expect(results.every((r) => new Date(r.start_time) >= new Date(futureStart))).toBe(true);
  });

  describe('daily', () => {
    const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1 } as MeetingRecurrence;

    it('generates daily occurrences from now through the horizon', () => {
      const results = expandRecurrenceDates('2026-09-01T10:00:00Z', recurrence, 30, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => new Date(r.start_time) >= NOW)).toBe(true);
      expect(new Date(results[0].start_time).getUTCHours()).toBe(10);
      expect(results[0].duration).toBe(30);
    });

    it('respects repeat_interval for every-other-day', () => {
      const biDaily: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 2 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-01T10:00:00Z', biDaily, 60, [], NOW);
      for (let i = 1; i < Math.min(results.length, 5); i++) {
        const diff = new Date(results[i].start_time).getTime() - new Date(results[i - 1].start_time).getTime();
        expect(diff).toBe(2 * 24 * 60 * 60 * 1000);
      }
    });

    it('respects end_date_time', () => {
      const results = expandRecurrenceDates('2026-10-01T10:00:00Z', { ...recurrence, end_date_time: '2026-10-10T10:00:00Z' } as MeetingRecurrence, 60, [], NOW);
      expect(results.every((r) => new Date(r.start_time) <= new Date('2026-10-10T10:00:00Z'))).toBe(true);
      expect(results.length).toBeLessThanOrEqual(10);
    });
  });

  describe('weekly', () => {
    const recurrence: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '5' } as MeetingRecurrence;

    it('generates weekly occurrences on the specified day (Thursday = Zoom 5)', () => {
      const results = expandRecurrenceDates('2026-01-01T14:00:00Z', recurrence, 60, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => new Date(r.start_time).getUTCDay() === 4)).toBe(true);
    });

    it('handles multiple weekly_days', () => {
      const multiDay: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '3,5' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-01T14:00:00Z', multiDay, 60, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      const days = new Set(results.map((r) => new Date(r.start_time).getUTCDay()));
      expect(days).toEqual(new Set([2, 4]));
    });

    it('respects biweekly interval', () => {
      const biweekly: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 2, weekly_days: '4' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-01T14:00:00Z', biweekly, 60, [], NOW);
      expect(results.length).toBeGreaterThan(1);
      for (let i = 1; i < Math.min(results.length, 5); i++) {
        const daysDiff = Math.round((new Date(results[i].start_time).getTime() - new Date(results[i - 1].start_time).getTime()) / (24 * 60 * 60 * 1000));
        expect(daysDiff).toBe(14);
      }
    });

    it('defaults to the series start day when weekly_days is absent', () => {
      const noWeeklyDays: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-05T14:00:00Z', noWeeklyDays, 60, [], NOW);
      const seriesDay = new Date('2026-10-05T14:00:00Z').getUTCDay();
      expect(results.every((r) => new Date(r.start_time).getUTCDay() === seriesDay)).toBe(true);
    });
  });

  describe('monthly', () => {
    it('generates on a specific day of month', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 15 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-15T14:00:00Z', recurrence, 60, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => new Date(r.start_time).getUTCDate() === 15)).toBe(true);
    });

    it('clamps monthly_day=31 to the month length for short months', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 31 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-31T14:00:00Z', recurrence, 60, [], NOW);
      const novResult = results.find((r) => new Date(r.start_time).getUTCMonth() === 10);
      if (novResult) expect(new Date(novResult.start_time).getUTCDate()).toBe(30);
    });

    it('generates on the Nth weekday of the month', () => {
      const recurrence: MeetingRecurrence = {
        type: RecurrenceType.MONTHLY,
        repeat_interval: 1,
        monthly_week: 2,
        monthly_week_day: 4,
      } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-14T14:00:00Z', recurrence, 60, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => new Date(r.start_time).getUTCDay() === 3)).toBe(true);
    });

    it('handles the last weekday of the month (week=-1)', () => {
      const recurrence: MeetingRecurrence = {
        type: RecurrenceType.MONTHLY,
        repeat_interval: 1,
        monthly_week: -1,
        monthly_week_day: 6,
      } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-30T14:00:00Z', recurrence, 60, [], NOW);
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => new Date(r.start_time).getUTCDay() === 5)).toBe(true);
    });
  });

  describe('in-progress occurrence lower bound', () => {
    it('keeps an occurrence that started recently but has not ended yet', () => {
      // Daily at 11:45 UTC; NOW is 12:00, duration is 30 minutes, so today's occurrence
      // (started 15 minutes ago) is still running and must not be dropped.
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-09-01T11:45:00Z', recurrence, 30, [], NOW);
      expect(results.some((r) => r.start_time === '2026-10-01T11:45:00.000Z')).toBe(true);
    });

    it('drops an occurrence once it has fully ended', () => {
      // Same series, but a 10-minute duration means today's 11:45 occurrence ended at 11:55,
      // before NOW (12:00) — it should not appear.
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-09-01T11:45:00Z', recurrence, 10, [], NOW);
      expect(results.some((r) => r.start_time === '2026-10-01T11:45:00.000Z')).toBe(false);
    });
  });

  describe('cancelled occurrences', () => {
    it('filters out cancelled occurrence ids', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1, end_date_time: '2026-10-05T10:00:00Z' } as MeetingRecurrence;
      const all = expandRecurrenceDates('2026-10-01T10:00:00Z', recurrence, 60, [], NOW);
      const cancelledId = all[1]?.occurrence_id;
      const filtered = expandRecurrenceDates('2026-10-01T10:00:00Z', recurrence, 60, [cancelledId], NOW);
      expect(filtered.length).toBe(all.length - 1);
      expect(filtered.find((r) => r.occurrence_id === cancelledId)).toBeUndefined();
    });
  });

  describe('end_times limit', () => {
    it('caps the total occurrences by end_times', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1, end_times: 5 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-01T10:00:00Z', recurrence, 60, [], NOW);
      expect(results.length).toBeLessThanOrEqual(5);
    });

    it('does not admit an extra trailing date once a past occurrence is accounted for', () => {
      // Daily series starting Dec 16 10:00 UTC, end_times: 2, evaluated Dec 17 09:00 UTC.
      // The Dec 16 occurrence already happened, so only Dec 17 should remain — not Dec 17 AND Dec 18.
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1, end_times: 2 } as MeetingRecurrence;
      const now = new Date('2026-12-17T09:00:00Z');
      const results = expandRecurrenceDates('2026-12-16T10:00:00Z', recurrence, 60, [], now);
      expect(results.map((r) => r.start_time)).toEqual(['2026-12-17T10:00:00.000Z']);
    });

    it('does not undercount a monthly series older than 24 intervals', () => {
      // Monthly series on the 15th starting Jan 2024, end_times: 30, evaluated June 2026 — 29
      // months have already elapsed, so only the June 15 occurrence (the 30th) should remain.
      const recurrence: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 15, end_times: 30 } as MeetingRecurrence;
      const now = new Date('2026-06-10T09:00:00Z');
      const results = expandRecurrenceDates('2024-01-15T10:00:00Z', recurrence, 60, [], now);
      expect(results.map((r) => r.start_time)).toEqual(['2026-06-15T10:00:00.000Z']);
    });
  });

  describe('occurrence shape', () => {
    it('produces occurrence_id as 10-digit Unix seconds and correct duration/status', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1, end_date_time: '2026-10-03T10:00:00Z' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-10-01T10:00:00Z', recurrence, 45, [], NOW);
      for (const r of results) {
        expect(r.occurrence_id).toMatch(/^\d{10}$/);
        expect(r.duration).toBe(45);
        expect(r.status).toBe('available');
        expect(Math.floor(new Date(r.start_time).getTime() / 1000).toString()).toBe(r.occurrence_id);
      }
    });
  });

  describe('timezone-aware expansion', () => {
    it('weekly: places dates on the meeting-TZ weekday even when UTC day differs', () => {
      // Meeting: every Wednesday at 22:00 America/Los_Angeles = Thursday 06:00 UTC (UTC-8 in Jan)
      const recurrence: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '4' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-07T06:00:00Z', recurrence, 60, [], NOW, 'America/Los_Angeles');
      expect(results.length).toBeGreaterThan(0);

      for (const r of results) {
        const d = new Date(r.start_time);
        const laParts = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' }).format(d);
        expect(laParts).toBe('Wed');
      }
    });

    it('weekly multi-day: both days land on the correct meeting-TZ weekday', () => {
      // Meeting: Tue+Thu at 23:00 America/New_York = Wed+Fri 04:00 UTC (UTC-5 in Jan)
      const recurrence: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '3,5' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-06T04:00:00Z', recurrence, 60, [], NOW, 'America/New_York');
      expect(results.length).toBeGreaterThan(0);

      const localDays = new Set(
        results.map((r) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/New_York' }).format(new Date(r.start_time)))
      );
      expect(localDays).toEqual(new Set(['Tue', 'Thu']));
    });

    it('monthly day: places on the meeting-TZ day, not the UTC day', () => {
      // Meeting: 15th of each month at 22:00 America/Los_Angeles = 16th at 06:00 UTC
      const recurrence: MeetingRecurrence = { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 15 } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-16T06:00:00Z', recurrence, 60, [], NOW, 'America/Los_Angeles');
      expect(results.length).toBeGreaterThan(0);

      for (const r of results) {
        const laDay = parseInt(new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'America/Los_Angeles' }).format(new Date(r.start_time)), 10);
        expect(laDay).toBe(15);
      }
    });

    it('monthly Nth weekday: uses meeting-TZ weekday', () => {
      // 2nd Wednesday of each month at 22:00 LA = Thursday in UTC
      const recurrence: MeetingRecurrence = {
        type: RecurrenceType.MONTHLY,
        repeat_interval: 1,
        monthly_week: 2,
        monthly_week_day: 4,
      } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-15T06:00:00Z', recurrence, 60, [], NOW, 'America/Los_Angeles');
      expect(results.length).toBeGreaterThan(0);

      for (const r of results) {
        const laDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' }).format(new Date(r.start_time));
        expect(laDay).toBe('Wed');
      }
    });

    it('daily: wall time stays constant across DST boundary', () => {
      // Daily at 10:00 America/New_York; DST spring-forward is March 8, 2026
      const recurrence: MeetingRecurrence = { type: RecurrenceType.DAILY, repeat_interval: 1 } as MeetingRecurrence;
      const march = new Date('2026-03-01T00:00:00Z');
      const marchEnd = new Date('2026-03-15T23:59:59Z');
      const results = expandRecurrenceDates('2026-01-01T15:00:00Z', recurrence, 60, [], march, 'America/New_York');
      const inRange = results.filter((r) => new Date(r.start_time) <= marchEnd);

      for (const r of inRange) {
        const hour = parseInt(
          new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/New_York' }).format(new Date(r.start_time)),
          10
        );
        expect(hour).toBe(10);
      }
    });

    it('biweekly: does not skip dates when series is several intervals old', () => {
      // Biweekly Thursday at 17:00 UTC, started 6 months ago; should produce dates in the near future
      const sixMonthsAgo = new Date(NOW.getTime() - 180 * 24 * 60 * 60 * 1000);
      const seriesStart = sixMonthsAgo.toISOString();
      const recurrence: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 2, weekly_days: '5' } as MeetingRecurrence;
      const results = expandRecurrenceDates(seriesStart, recurrence, 60, [], NOW, 'UTC');
      expect(results.length).toBeGreaterThan(0);

      const firstDate = new Date(results[0].start_time);
      const twoWeeksFromNow = new Date(NOW.getTime() + 14 * 24 * 60 * 60 * 1000);
      expect(firstDate.getTime()).toBeLessThan(twoWeeksFromNow.getTime());
    });

    it('falls back to UTC for empty timezone string', () => {
      const recurrence: MeetingRecurrence = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '4' } as MeetingRecurrence;
      const results = expandRecurrenceDates('2026-01-07T17:00:00Z', recurrence, 60, [], NOW, '');
      expect(results.length).toBeGreaterThan(0);
    });
  });
});

describe('recurrence expansion anchored on next_occurrence_start_time', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Series start is 10:00 America/New_York; an "all following" edit moved it to 10:30, which only the next occurrence reflects.
  const movedMondays = (over: Partial<PublicCalendarMeeting> = {}): PublicCalendarMeeting => ({
    id: 'meeting-1',
    title: 'Office Hours',
    start_time: '2026-05-04T14:00:00Z',
    next_occurrence_start_time: '2027-01-04T15:30:00Z',
    duration: 30,
    timezone: 'America/New_York',
    meeting_type: null,
    restricted: false,
    recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' },
    occurrences: [],
    cancelled_occurrences: ['1797867000', '1798471800'],
    ...over,
  });

  it('expands public dates at the moved time, with cancelled dates left cancelled', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(movedMondays());
    const live = events.filter((e) => !e.extendedProps?.cancelled).map((e) => e.start);

    expect(live.slice(0, 3)).toEqual(['2027-01-04T15:30:00.000Z', '2027-01-11T15:30:00.000Z', '2027-01-18T15:30:00.000Z']);
    expect(events.filter((e) => e.extendedProps?.cancelled).map((e) => e.start)).toEqual(['2026-12-21T15:30:00.000Z', '2026-12-28T15:30:00.000Z']);
  });

  it('keeps the moved wall-clock time across the daylight saving change', () => {
    vi.useFakeTimers({ now: new Date('2027-03-01T00:00:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(movedMondays({ next_occurrence_start_time: '2027-03-08T15:30:00Z', cancelled_occurrences: [] }));

    // Mon Mar 8 2027 is before the US change on Mar 14 (10:30 EST = 15:30Z); Mar 15 is after it (10:30 EDT = 14:30Z).
    expect(events.slice(0, 2).map((e) => e.start)).toEqual(['2027-03-08T15:30:00.000Z', '2027-03-15T14:30:00.000Z']);
  });

  it('expands signed-in calendar dates at the moved time too', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = meetingToCalendarEvents({ ...movedMondays(), project_uid: 'p-1', project_name: 'Podman' } as never);

    expect(events.filter((e) => !e.extendedProps?.cancelled)[0].start).toBe('2027-01-04T15:30:00.000Z');
  });

  describe('resolveRecurrenceExpansionStart', () => {
    const base = { start_time: '2026-05-04T14:00:00Z', recurrence: { end_times: undefined } };

    it('uses the next occurrence when it is a valid later time', () => {
      expect(resolveRecurrenceExpansionStart({ ...base, next_occurrence_start_time: '2027-01-04T15:30:00Z' })).toBe('2027-01-04T15:30:00Z');
    });

    it.each([
      ['absent', undefined],
      ['empty', ''],
      ['unparseable', 'not-a-date'],
      ['before the series start', '2026-01-01T00:00:00Z'],
    ])('keeps the series start when the next occurrence is %s', (_label, next) => {
      expect(resolveRecurrenceExpansionStart({ ...base, next_occurrence_start_time: next })).toBe('2026-05-04T14:00:00Z');
    });

    it('keeps the series start for a series that stops after a set number of meetings', () => {
      expect(
        resolveRecurrenceExpansionStart({ start_time: base.start_time, recurrence: { end_times: 10 }, next_occurrence_start_time: '2027-01-04T15:30:00Z' })
      ).toBe('2026-05-04T14:00:00Z');
    });
  });
});

describe('cancelled occurrences missing from a non-empty occurrences list', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const occ = (start: string, id = String(Math.floor(Date.parse(start) / 1000))): MeetingOccurrenceSummary => ({
    occurrence_id: id,
    start_time: start,
    duration: 30,
    status: 'available',
  });

  // Indexed list starts after the cancelled dates, so they are only in `cancelled_occurrences`.
  const thursdays = (over: Partial<PublicCalendarMeeting> = {}): PublicCalendarMeeting => ({
    id: 'meeting-2',
    title: 'Office Hours',
    start_time: '2026-05-07T15:00:00Z',
    duration: 30,
    timezone: 'America/New_York',
    meeting_type: null,
    restricted: false,
    recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '5' },
    occurrences: [occ('2027-01-07T16:30:00.000Z'), occ('2027-01-14T16:30:00.000Z')],
    cancelled_occurrences: ['1798129800', '1798734600'],
    ...over,
  });

  it('draws upcoming cancelled dates absent from the list as inert cancelled events, in time order', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(thursdays());

    expect(events.map((e) => e.start)).toEqual([
      '2026-12-24T16:30:00.000Z',
      '2026-12-31T16:30:00.000Z',
      '2027-01-07T16:30:00.000Z',
      '2027-01-14T16:30:00.000Z',
    ]);
    const cancelled = events.filter((e) => e.extendedProps?.cancelled);
    expect(cancelled).toHaveLength(2);
    expect(cancelled.every((e) => e.classNames?.includes('cursor-default'))).toBe(true);
    expect(cancelled.every((e) => resolveMeetingCalendarClickRoute(e.extendedProps!) === null)).toBe(true);
    expect(events.filter((e) => !e.extendedProps?.cancelled)).toHaveLength(2);
  });

  it('does not duplicate a cancelled id the list already carries', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(
      thursdays({ occurrences: [occ('2026-12-24T16:30:00.000Z'), occ('2027-01-07T16:30:00.000Z')], cancelled_occurrences: ['1798129800'] })
    );

    expect(events.map((e) => e.start)).toEqual(['2026-12-24T16:30:00.000Z', '2027-01-07T16:30:00.000Z']);
    expect(events.filter((e) => e.extendedProps?.cancelled)).toHaveLength(1);
  });

  it('does not add a cancelled date that has already passed', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T00:00:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(thursdays());

    expect(events.map((e) => e.start)).toEqual(['2027-01-07T16:30:00.000Z', '2027-01-14T16:30:00.000Z']);
  });

  it('leaves a list with no cancelled ids untouched', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(thursdays({ cancelled_occurrences: [] }));

    expect(events.map((e) => e.start)).toEqual(['2027-01-07T16:30:00.000Z', '2027-01-14T16:30:00.000Z']);
  });

  it('adds a repeated cancelled id only once', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(thursdays({ cancelled_occurrences: ['1798129800', '1798129800'] }));

    expect(events.filter((e) => e.extendedProps?.cancelled)).toHaveLength(1);
  });

  it('leaves a past-occurrence row with its single archived date', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

    const events = publicMeetingToCalendarEvents(
      thursdays({ meeting_and_occurrence_id: 'meeting-2-1798129800', occurrences: [occ('2027-01-07T16:30:00.000Z')] })
    );

    expect(events.map((e) => e.start)).toEqual(['2027-01-07T16:30:00.000Z']);
  });

  it('keeps the added cancelled dates out of the grid entries', () => {
    const now = new Date('2026-12-17T19:09:00Z');

    const entries = publicMeetingToCalendarGridEntries(thursdays(), now);

    expect(entries.map((entry) => entry.startTime)).toEqual(['2027-01-07T16:30:00.000Z', '2027-01-14T16:30:00.000Z']);
  });

  describe('signed-in calendar', () => {
    const buildMeeting = (overrides: Partial<Meeting> = {}): Meeting => ({
      id: 'meeting-2',
      created_at: '',
      modified_at: '',
      project_uid: 'p-1',
      project_name: 'Podman',
      start_time: '2026-05-07T15:00:00Z',
      duration: 30,
      timezone: 'America/New_York',
      title: 'Office Hours',
      description: '',
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '5' },
      committees: [],
      meeting_type: 'Technical',
      visibility: MeetingVisibility.PUBLIC,
      restricted: false,
      recording_enabled: null,
      transcript_enabled: null,
      youtube_upload_enabled: null,
      artifact_visibility: null,
      cancel_on_committee_removal: null,
      organizers: [],
      password: null,
      invited: false,
      occurrences: [occ('2027-01-07T16:30:00.000Z'), occ('2027-01-14T16:30:00.000Z')],
      cancelled_occurrences: ['1798129800', '1798734600'],
      ...overrides,
    });

    it('draws the cancelled dates the list omits', () => {
      vi.useFakeTimers({ now: new Date('2026-12-17T19:09:00Z'), toFake: ['Date'] });

      const events = meetingToCalendarEvents(buildMeeting());

      expect(events.filter((e) => e.extendedProps?.cancelled).map((e) => e.start)).toEqual(['2026-12-24T16:30:00.000Z', '2026-12-31T16:30:00.000Z']);
      expect(events.filter((e) => !e.extendedProps?.cancelled)).toHaveLength(2);
    });
  });
});
