// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { describe, expect, it } from 'vitest';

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
  buildPublicMeetingIcs,
  resolvePublicCalendarModalState,
  resolveMeetingCalendarClickRoute,
  resolvePublicCalendarLegend,
} from './meeting-calendar.utils';

import { MeetingVisibility } from '../enums';
import type { Meeting, MeetingOccurrenceSummary, PublicCalendarMeeting, PublicCalendarModalFacts } from '../interfaces';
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
