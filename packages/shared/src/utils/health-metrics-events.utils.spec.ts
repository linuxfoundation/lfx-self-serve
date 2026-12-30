// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { HEALTH_METRICS_EVENTS_SECTIONS } from '../constants/health-metrics-events.constants';
import {
  buildHealthMetricsEventsAtAGlanceView,
  buildHealthMetricsEventsOrganizationRowView,
  buildHealthMetricsEventsForecastNote,
  buildHealthMetricsEventsForecastLegend,
  buildHealthMetricsEventsForecastRowViews,
  buildHealthMetricsEventsForecastView,
  buildHealthMetricsEventsGeographyView,
  buildHealthMetricsEventsPastView,
  buildHealthMetricsEventsRegistrationsGrowthChart,
  buildHealthMetricsEventsRevenueView,
  buildHealthMetricsEventsSpeakersView,
  parseHealthMetricsEventsOrganizationsSegment,
  formatHealthMetricsEventsSpeakerProposalsSubtitle,
  buildHealthMetricsEventsSponsorshipView,
  buildHealthMetricsEventsSubNavItems,
  formatHealthMetricsEventsPlaceLabel,
  pickHealthMetricsEventsForecastFormat,
  resolveHealthMetricsEventsForecastStatus,
  resolveHealthMetricsEventsForecastVerdict,
  resolveHealthMetricsEventsPastStatus,
  sortHealthMetricsEventsForecastRows,
  toHealthMetricsOverviewPastEvent,
} from './health-metrics-events.utils';

import type {
  HealthMetricsEventsAtAGlance,
  HealthMetricsEventsAtAGlancePeriod,
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsGeography,
  HealthMetricsEventsGeographyPeriod,
  HealthMetricsEventsOrganization,
  HealthMetricsEventsPast,
  HealthMetricsEventsPastEvent,
  HealthMetricsEventsRegistrationsGrowthYear,
  HealthMetricsEventsRevenue,
  HealthMetricsEventsRevenueEvent,
  HealthMetricsEventsRevenuePeriod,
  HealthMetricsEventsSpeakers,
  HealthMetricsEventsSpeakersPeriod,
  HealthMetricsEventsSpeakersProposal,
  HealthMetricsEventsSponsorship,
  HealthMetricsEventsSponsorshipPeriod,
} from '../interfaces/health-metrics-events.interface';

/** A reader's date before every fixture event starts, so each reads as upcoming. */
const BEFORE_EVENTS = '2026-01-01';

function event(overrides: Partial<HealthMetricsEventsForecastEvent> = {}): HealthMetricsEventsForecastEvent {
  return {
    eventId: 'evt-1',
    eventName: 'Summit',
    eventStartDate: '2026-11-04',
    eventEndDate: '2026-11-06',
    forecastAvg: 500,
    forecastLow: 400,
    forecastHigh: 600,
    registrationsNow: 250,
    priorYearSamePoint: 200,
    goal: 450,
    daysLeft: 40,
    isNewEvent: false,
    city: 'Springfield',
    isVirtual: false,
    ...overrides,
  };
}

function pastEvent(overrides: Partial<HealthMetricsEventsPastEvent> = {}): HealthMetricsEventsPastEvent {
  return {
    eventId: 'past-1',
    eventName: 'Summit',
    eventStartDate: '2026-03-10',
    eventEndDate: '2026-03-12',
    registrations: 900,
    goal: 1000,
    registrationRevenueUsd: 1074000,
    ranges: ['YTD'],
    city: 'Springfield',
    isVirtual: false,
    ...overrides,
  };
}

describe('buildHealthMetricsEventsSubNavItems', () => {
  it('lists every section in render order, with its label and no note', () => {
    const items = buildHealthMetricsEventsSubNavItems();

    expect(items.map((item) => item.key)).toEqual(HEALTH_METRICS_EVENTS_SECTIONS.map((section) => section.key));
    expect(items.map((item) => item.label)).toEqual(HEALTH_METRICS_EVENTS_SECTIONS.map((section) => section.label));
    expect(items.every((item) => item.note === '')).toBe(true);
  });

  it('puts a note on the section it names', () => {
    const items = buildHealthMetricsEventsSubNavItems({ forecast: '2 will miss goal' });

    expect(items.find((item) => item.key === 'forecast')?.note).toBe('2 will miss goal');
    expect(items.filter((item) => item.note !== '')).toHaveLength(1);
  });
});

describe('resolveHealthMetricsEventsForecastStatus', () => {
  it('follows EVT-01 on the forecast band', () => {
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 700 }))).toBe('action');
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 550 }))).toBe('at-risk');
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 500 }))).toBe('on-track');
  });

  it('says No goal for an unset goal, and No data rather than On track for a missing forecast', () => {
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: null }))).toBe('no-goal');
    expect(resolveHealthMetricsEventsForecastStatus(event({ forecastAvg: null, forecastHigh: null }))).toBe('no-data');
  });

  it('says No data rather than No goal when both the forecast and the goal are missing', () => {
    expect(resolveHealthMetricsEventsForecastStatus(event({ forecastAvg: null, forecastHigh: null, goal: null }))).toBe('no-data');
    expect(resolveHealthMetricsEventsForecastVerdict(event({ forecastAvg: null, goal: null })).kind).toBe('no-data');
  });

  it('withholds the chip when goal and forecast are an order of magnitude apart, either way', () => {
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 50 }))).toBe('no-data');
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 5000 }))).toBe('no-data');
    expect(resolveHealthMetricsEventsForecastStatus(event({ goal: 51 }))).toBe('on-track');
  });
});

describe('resolveHealthMetricsEventsForecastVerdict', () => {
  it('reports the margin when on track and the shortfall with days left when short', () => {
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 450 }))).toMatchObject({ kind: 'on-track', tone: 'healthy', gap: 50 });
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 620 }))).toMatchObject({ kind: 'short', gap: 120, daysLeft: 40 });
  });

  it('needs action when even the high forecast misses, and attention when only the average does', () => {
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 700 })).tone).toBe('action');
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 550 })).tone).toBe('attention');
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 550, forecastHigh: null })).tone).toBe('attention');
  });

  it('calls a goal 3× under the forecast stale rather than a success', () => {
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 150 }))).toMatchObject({ kind: 'stale', tone: 'attention' });
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 170 }))).toMatchObject({ kind: 'on-track' });
    expect(resolveHealthMetricsEventsForecastVerdict(event({ forecastAvg: 300, goal: 100 }))).toMatchObject({ kind: 'stale', ratio: 3 });
  });

  it('flags a goal ten times off the forecast, either way, as suspect, matching the withheld chip', () => {
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 5000 }))).toMatchObject({ kind: 'goal-suspect', tone: 'attention' });
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: 50 }))).toMatchObject({ kind: 'goal-suspect', ratio: 10 });
  });

  it('agrees with the chip on a forecast a fraction under goal', () => {
    const nearGoal = event({ forecastAvg: 449.6, forecastHigh: 500, goal: 450 });

    expect(resolveHealthMetricsEventsForecastStatus(nearGoal)).toBe('at-risk');
    expect(resolveHealthMetricsEventsForecastVerdict(nearGoal)).toMatchObject({ kind: 'short', gap: 0 });
  });

  it('has nothing to pace against without a goal or a forecast', () => {
    expect(resolveHealthMetricsEventsForecastVerdict(event({ goal: null }))).toMatchObject({ kind: 'no-goal', tone: 'summary' });
    expect(resolveHealthMetricsEventsForecastVerdict(event({ forecastAvg: null }))).toMatchObject({ kind: 'no-data', tone: 'summary' });
  });
});

describe('buildHealthMetricsEventsForecastView', () => {
  it('lays out Current, Goal, Predicted and Days left, with last year and the likely range as descriptions', () => {
    const { metrics } = buildHealthMetricsEventsForecastView(
      event({ registrationsNow: 3748, priorYearSamePoint: 3373, goal: 5000, forecastAvg: 3921, forecastLow: 3907, forecastHigh: 3935, daysLeft: 1 })
    );

    expect(metrics.map(({ key, label, value, description }) => [key, label, value, description])).toEqual([
      ['current', 'Current', '3,748', 'Same point last year: 3,373'],
      ['goal', 'Goal', '5,000', undefined],
      ['predicted', 'Predicted', '3,921', 'High 3,935 · Low 3,907'],
      ['days-left', 'Days left', '1', undefined],
    ]);
    expect(metrics[2].tip).toContain('Where registrations are expected to land');
  });

  it('dashes what is unmeasured: last year for a first edition, an unset goal, a missing forecast and a running event', () => {
    const { metrics } = buildHealthMetricsEventsForecastView(event({ isNewEvent: true, goal: 0, forecastAvg: null, daysLeft: null }));

    expect(metrics.map((item) => item.value)).toEqual(['250', '—', '—', '—']);
    expect(metrics[0].description).toBe('Same point last year: — · First edition');
    expect(metrics[2].description).toBe('No forecast yet');
  });

  it('writes a shortfall as a note, with the gap in bold and the days left', () => {
    const { note } = buildHealthMetricsEventsForecastView(event({ goal: 5000, forecastAvg: 3921, forecastHigh: 3935, forecastLow: 3907, daysLeft: 1 }));

    expect(note.tone).toBe('action');
    expect(note.parts).toEqual([
      { text: 'Projected to finish about ' },
      { text: '1,079', bold: true },
      { text: ' short of the 5,000 goal.' },
      { text: ' There is 1 day left to close the gap — after that the opportunity is gone.' },
    ]);
  });

  it.each([
    [{ daysLeft: 28 }, ' There are 28 days left to close the gap — after that the opportunity is gone.'],
    [{ daysLeft: 0 }, ' Today is the last day to close the gap — after that the opportunity is gone.'],
  ])('counts the days left in the shortfall copy (%o)', (overrides, sentence) => {
    expect(buildHealthMetricsEventsForecastView(event({ goal: 620, ...overrides })).note.parts.at(-1)).toEqual({ text: sentence });
  });

  it('drops the days-left sentence once a running event is past its start day', () => {
    expect(
      buildHealthMetricsEventsForecastView(event({ goal: 620, daysLeft: null }))
        .note.parts.map((part) => part.text)
        .join('')
    ).toBe('Projected to finish about 120 short of the 620 goal.');
  });

  it('keeps the shipped copy for on-track, no-goal, no-forecast and stale-goal verdicts', () => {
    const copy = (overrides: Partial<HealthMetricsEventsForecastEvent>) =>
      buildHealthMetricsEventsForecastView(event(overrides))
        .note.parts.map((part) => part.text)
        .join('');

    expect(copy({ goal: 450 })).toBe('On track to clear the goal by about 50 registrations. No action needed beyond keeping promotion running.');
    expect(copy({ goal: null })).toBe('No registration goal is set, so there is nothing to pace against. The forecast still projects 500 registrations.');
    expect(copy({ forecastAvg: null })).toBe('There is no forecast for this event yet.');
    expect(copy({ goal: 150 })).toContain('is 3.3× the goal of 150 — the goal looks stale');
    expect(copy({ goal: 5000 })).toContain('is a tenth or less of the goal of 5,000 — the goal looks mis-entered');
  });
});

describe('a started event on the Events forecast', () => {
  // Nov 4–6: in progress on the 5th, on its last day on the 6th.
  const started = (overrides: Partial<HealthMetricsEventsForecastEvent> = {}) =>
    event({ registrationsNow: 1124, goal: 1000, forecastAvg: 1100, forecastHigh: 1300, ...overrides });

  it.each([
    ['in-progress', 'Happening now'],
    ['last-day', 'Last day today'],
  ] as const)('shows Current registrations, Goal and Goal progress for a %s event, with no Predicted or Days left', (phase, caption) => {
    const { metrics } = buildHealthMetricsEventsForecastView(started(), phase);

    expect(metrics.map(({ key, label, value, description }) => [key, label, value, description])).toEqual([
      ['current', 'Current registrations', '1,124', caption],
      ['goal', 'Goal', '1,000', undefined],
      ['goal-progress', 'Goal progress', '112%', 'of goal'],
    ]);
  });

  it('reads "—" for the goal progress with no goal or no count', () => {
    const noGoal = buildHealthMetricsEventsForecastView(started({ goal: null }), 'in-progress').metrics;
    const noCount = buildHealthMetricsEventsForecastView(started({ registrationsNow: null }), 'in-progress').metrics;

    expect([noGoal[1].value, noGoal[2].value, noGoal[2].description]).toEqual(['—', '—', undefined]);
    expect([noCount[0].value, noCount[2].value]).toEqual(['—', '—']);
  });

  it.each([
    [{ registrationsNow: 1000 }, 'healthy', 'At or past the 1,000 goal with the event under way.'],
    [{ registrationsNow: 845 }, 'action', 'At 84% of the 1,000 goal with the event under way.'],
    [{ registrationsNow: 850 }, 'attention', 'At 85% of the 1,000 goal with the event under way.'],
    [{ registrationsNow: 400 }, 'action', 'At 40% of the 1,000 goal with the event under way.'],
    [{ goal: null }, 'summary', 'No registration goal is set, so there is nothing to pace against.'],
    [{ registrationsNow: null }, 'summary', 'There is no registration count for this event yet.'],
  ])('writes the verdict for %o on its registrations against the goal, not the forecast', (overrides, tone, copy) => {
    const { note } = buildHealthMetricsEventsForecastView(started(overrides), 'in-progress');

    expect(note.tone).toBe(tone);
    expect(note.parts.map((part) => part.text).join('')).toBe(copy);
  });

  it('reads its status from its registrations, not its forecast', () => {
    expect(resolveHealthMetricsEventsForecastStatus(started(), 'in-progress')).toBe('on-track');
    expect(resolveHealthMetricsEventsForecastStatus(started({ registrationsNow: 850 }), 'last-day')).toBe('at-risk');
    expect(resolveHealthMetricsEventsForecastStatus(started({ registrationsNow: null }), 'in-progress')).toBe('no-data');
    expect(resolveHealthMetricsEventsForecastStatus(started({ goal: 0 }), 'in-progress')).toBe('no-goal');
  });

  it("colors a started event's row, counts its miss and fills the legend by its registrations on the reader's date", () => {
    const behind = started({ registrationsNow: 400 });

    expect(buildHealthMetricsEventsForecastRowViews([behind], '2026-11-05')[0]).toMatchObject({ paceLabel: 'Action required', fillClass: 'bg-red-400' });
    expect(buildHealthMetricsEventsForecastRowViews([behind], '2026-11-03')[0]).toMatchObject({ paceLabel: 'On track', fillClass: 'bg-emerald-500' });
    expect(buildHealthMetricsEventsForecastNote([behind], '2026-11-06')).toBe('1 will miss goal');
    expect(buildHealthMetricsEventsForecastNote([behind], '2026-11-03')).toBe('');
    expect(buildHealthMetricsEventsForecastLegend([started({ forecastAvg: null, forecastHigh: null })], '2026-11-05').map((item) => item.label)).not.toContain(
      'No forecast'
    );
  });

  it('gives a started event with no count a gray bar and no status, rather than "No forecast"', () => {
    const uncounted = started({ registrationsNow: null });

    expect(buildHealthMetricsEventsForecastRowViews([uncounted], '2026-11-05')[0]).toMatchObject({ paceLabel: '', fillClass: 'bg-gray-400', pct: 0 });
    expect(buildHealthMetricsEventsForecastLegend([uncounted], '2026-11-05')).toEqual([]);
    expect(buildHealthMetricsEventsForecastLegend([uncounted, started({ eventId: 'evt-2' })], '2026-11-05').map((item) => item.label)).not.toContain(
      'No forecast'
    );
  });
});

describe('formatHealthMetricsEventsPlaceLabel', () => {
  it('puts the city before the date, says Virtual for a virtual event with no city, and else shows the date alone', () => {
    expect(formatHealthMetricsEventsPlaceLabel({ city: 'Toronto', isVirtual: false, eventStartDate: '2026-10-05' })).toBe('Toronto · Oct 5, 2026');
    expect(formatHealthMetricsEventsPlaceLabel({ city: null, isVirtual: true, eventStartDate: '2026-10-05' })).toBe('Virtual · Oct 5, 2026');
    expect(formatHealthMetricsEventsPlaceLabel({ city: null, isVirtual: false, eventStartDate: '2026-10-05' })).toBe('Oct 5, 2026');
    expect(formatHealthMetricsEventsPlaceLabel({ city: 'Toronto', isVirtual: true, eventStartDate: null })).toBe('Toronto');
  });
});

describe('buildHealthMetricsEventsForecastNote', () => {
  it('counts events projected under goal, leaving out withheld ones', () => {
    const events = [event({ goal: 700 }), event({ goal: 550 }), event({ goal: 450 }), event({ goal: 5000 }), event({ goal: null })];

    expect(buildHealthMetricsEventsForecastNote(events, BEFORE_EVENTS)).toBe('2 will miss goal');
    expect(buildHealthMetricsEventsForecastNote([event()], BEFORE_EVENTS)).toBe('');
  });
});

describe('forecast table helpers', () => {
  it('sorts worst pacing first, with unset goals last', () => {
    const sorted = sortHealthMetricsEventsForecastRows([
      event({ eventId: 'none', goal: null }),
      event({ eventId: 'ahead', registrationsNow: 400, goal: 450 }),
      event({ eventId: 'behind', registrationsNow: 50, goal: 450 }),
    ]);

    expect(sorted.map((e) => e.eventId)).toEqual(['behind', 'ahead', 'none']);
  });

  it('sorts a mis-entered goal with the unset ones rather than as the worst pacing', () => {
    const sorted = sortHealthMetricsEventsForecastRows([
      event({ eventId: 'suspect', eventName: 'A suspect', goal: 5000 }),
      event({ eventId: 'behind', registrationsNow: 50, goal: 450 }),
    ]);

    expect(sorted.map((e) => e.eventId)).toEqual(['behind', 'suspect']);
  });

  it('sorts an unmeasured registration count last rather than as zero, labelled with a dash', () => {
    const unmeasured = event({ eventId: 'unmeasured', eventName: 'A unmeasured', registrationsNow: null });
    const sorted = sortHealthMetricsEventsForecastRows([unmeasured, event({ eventId: 'behind', registrationsNow: 50 })]);

    expect(sorted.map((e) => e.eventId)).toEqual(['behind', 'unmeasured']);
    expect(buildHealthMetricsEventsForecastRowViews([unmeasured], BEFORE_EVENTS)[0]).toMatchObject({ registrationsLabel: '—' });
  });

  it('resolves the labels and fills the goal bar to registrations over goal, capped at 100%', () => {
    const [row] = buildHealthMetricsEventsForecastRowViews(
      [event({ registrationsNow: 1200.4, forecastAvg: 1300, forecastHigh: 1400, goal: 1000 })],
      BEFORE_EVENTS
    );

    expect(row).toEqual({
      eventId: 'evt-1',
      eventName: 'Summit',
      placeLabel: 'Springfield · Nov 4, 2026',
      registrationsLabel: '1,200',
      goalLabel: 'Goal: 1,000',
      pct: 100,
      fillClass: 'bg-emerald-500',
      paceLabel: 'On track',
      // The sort keeps the share uncapped, so an event past its goal still outranks one at it.
      sortValues: { event: 'Summit', registrations: expect.closeTo(120.04, 6) },
    });
    expect(buildHealthMetricsEventsForecastRowViews([event({ registrationsNow: 250, goal: 1000 })], BEFORE_EVENTS)[0].pct).toBe(25);
  });

  it('colours the bar red when even the high forecast misses, amber when the average does, and gray with no forecast', () => {
    const pace = (overrides: Partial<HealthMetricsEventsForecastEvent>) => {
      const [row] = buildHealthMetricsEventsForecastRowViews([event(overrides)], BEFORE_EVENTS);
      return [row.fillClass, row.paceLabel];
    };

    expect(pace({ goal: 700 })).toEqual(['bg-red-400', 'Action required']);
    expect(pace({ goal: 550 })).toEqual(['bg-amber-400', 'At risk']);
    expect(pace({ goal: 500 })).toEqual(['bg-emerald-500', 'On track']);
    expect(pace({ goal: 550, forecastAvg: null, forecastHigh: null })).toEqual(['bg-gray-400', 'No forecast']);
  });

  it('keeps the raw colour for a goal ten times off the forecast, which still sorts last', () => {
    const rows = buildHealthMetricsEventsForecastRowViews(
      [event({ eventId: 'suspect', eventName: 'A suspect', goal: 5000 }), event({ eventId: 'behind', registrationsNow: 50, goal: 450 })],
      BEFORE_EVENTS
    );

    expect(rows.map((row) => [row.eventId, row.fillClass])).toEqual([
      ['behind', 'bg-emerald-500'],
      ['suspect', 'bg-red-400'],
    ]);
  });

  it.each([null, 0, -5])('reads a goal of %s as no goal: no goal label and an empty bar', (goal) => {
    expect(buildHealthMetricsEventsForecastRowViews([event({ goal })], BEFORE_EVENTS)[0]).toMatchObject({ goalLabel: '', pct: 0, paceLabel: '' });
  });

  it('opens the chart on the format with more registrations', () => {
    const point = (actual: number | null) => ({ daysToEvent: -1, actual, forecastAvg: null, forecastLow: null, forecastHigh: null, priorYear: null });

    expect(
      pickHealthMetricsEventsForecastFormat([
        { format: 'Virtual', points: [point(30)] },
        { format: 'In Person', points: [point(80), point(null)] },
      ])
    ).toBe('In Person');
    expect(pickHealthMetricsEventsForecastFormat([])).toBeNull();
  });
});

describe('buildHealthMetricsEventsForecastLegend', () => {
  const labels = (events: HealthMetricsEventsForecastEvent[]) => buildHealthMetricsEventsForecastLegend(events, BEFORE_EVENTS).map((item) => item.label);

  it('lists the three statuses in the Overview order, with their bar fills', () => {
    expect(buildHealthMetricsEventsForecastLegend([event()], BEFORE_EVENTS)).toEqual([
      { key: 'onTrack', label: 'On track', dotClass: 'bg-emerald-500' },
      { key: 'atRisk', label: 'At risk', dotClass: 'bg-amber-400' },
      { key: 'action', label: 'Action required', dotClass: 'bg-red-400' },
    ]);
  });

  it('adds No forecast only when a listed event has a goal but no forecast yet', () => {
    expect(labels([event(), event({ eventId: 'evt-2', forecastAvg: null, forecastHigh: null })])).toEqual([
      'On track',
      'At risk',
      'Action required',
      'No forecast',
    ]);
    expect(labels([event(), event({ eventId: 'evt-2', goal: null, forecastAvg: null, forecastHigh: null })])).toEqual([
      'On track',
      'At risk',
      'Action required',
    ]);
  });

  it('is empty when no listed event has a goal, as no bar is drawn', () => {
    expect(labels([event({ goal: null }), event({ eventId: 'evt-2', goal: 0 })])).toEqual([]);
    expect(labels([])).toEqual([]);
  });
});

describe('resolveHealthMetricsEventsPastStatus', () => {
  it.each([
    [1200, 'hit'],
    [1000, 'hit'],
    [999, 'near-miss'],
    [850, 'near-miss'],
    [849, 'missed'],
    [0, 'missed'],
  ] as const)('reads %i registrations against a goal of 1,000 as %s', (registrations, expected) => {
    expect(resolveHealthMetricsEventsPastStatus(pastEvent({ registrations }))).toBe(expected);
  });

  it.each([null, 0, -5])('reads a goal of %s as no goal, never as a hit or a miss', (goal) => {
    expect(resolveHealthMetricsEventsPastStatus(pastEvent({ goal, registrations: 120 }))).toBe('no-goal');
    expect(resolveHealthMetricsEventsPastStatus(pastEvent({ goal, registrations: null }))).toBe('no-goal');
  });

  it('reads a goal with no final registrations as unmeasured, never a miss', () => {
    expect(resolveHealthMetricsEventsPastStatus(pastEvent({ registrations: null }))).toBe('unmeasured');
  });
});

describe('buildHealthMetricsEventsPastView', () => {
  const past: HealthMetricsEventsPast = {
    periods: [
      { range: 'YTD', eventCount: 2, registrations: 1500 },
      { range: 'COMPLETED_YEAR', eventCount: 1, registrations: 300 },
    ],
    events: [
      pastEvent({ eventId: 'hit', registrations: 1200 }),
      pastEvent({ eventId: 'no-goal', goal: null, registrations: 300, ranges: ['YTD', 'COMPLETED_YEAR'] }),
    ],
  };

  it("lays out Total registrations from the view and Goal reached off the period's pills, and lists only its events", () => {
    const view = buildHealthMetricsEventsPastView(past, 'YTD');

    expect(view.metrics.map(({ key, label, value }) => [key, label, value])).toEqual([
      ['registrations', 'Total registrations', '1,500'],
      ['goal-reached', 'Goal reached', '1 of 1'],
    ]);
    expect(view.rows.map((row) => row.eventId)).toEqual(['hit', 'no-goal']);
  });

  it('counts a hit, and leaves an unmeasured outcome and an unset goal out of Goal reached', () => {
    const events = [
      pastEvent({ eventId: 'hit', registrations: 1000 }),
      pastEvent({ eventId: 'missed', registrations: 500 }),
      pastEvent({ eventId: 'unmeasured', registrations: null }),
      pastEvent({ eventId: 'unset', goal: null }),
    ];

    expect(buildHealthMetricsEventsPastView({ periods: past.periods, events }, 'YTD').metrics[1].value).toBe('1 of 2');
  });

  it('reads Goal reached as "—" when no event in the period has a goal it can be read against, and an unmeasured period as "—"', () => {
    const view = buildHealthMetricsEventsPastView({ periods: [], events: [pastEvent({ goal: null })] }, 'YTD');

    expect(view.metrics.map((item) => item.value)).toEqual(['—', '—']);
  });

  it('resolves each row: place and date, the inline goal suffix, revenue and the status pill', () => {
    const [row] = buildHealthMetricsEventsPastView({ periods: past.periods, events: [pastEvent()] }, 'YTD').rows;

    expect(row).toEqual({
      eventId: 'past-1',
      eventName: 'Summit',
      placeLabel: 'Springfield · Mar 10, 2026',
      registrationsLabel: '900',
      goalSuffix: ' / 1,000 (goal)',
      revenueLabel: '$1.07M',
      status: 'near-miss',
      statusLabel: 'Just missed',
      statusTone: 'warning',
      openTab: 'trend',
      sortValues: { event: '2026-03-10', registrations: 900, revenue: 1074000, status: 'Just missed' },
    });
  });

  it.each([
    [{ registrations: 1000 }, 'Goal reached', 'success'],
    [{ registrations: 849 }, 'Goal missed', 'danger'],
    [{ goal: null }, 'No goal set', 'neutral'],
    [{ registrations: null }, 'Not tracked', 'neutral'],
  ])('labels %o as a %s pill', (overrides, label, tone) => {
    const [row] = buildHealthMetricsEventsPastView({ periods: past.periods, events: [pastEvent(overrides)] }, 'YTD').rows;

    expect([row.statusLabel, row.statusTone]).toEqual([label, tone]);
  });

  it.each([null, 0, -5])('reads a goal of %s as "/ no goal set", and an unmeasured count or revenue as "—"', (goal) => {
    const [row] = buildHealthMetricsEventsPastView(
      { periods: past.periods, events: [pastEvent({ goal, registrations: null, registrationRevenueUsd: null })] },
      'YTD'
    ).rows;

    expect(row).toMatchObject({ registrationsLabel: '—', goalSuffix: ' / no goal set', revenueLabel: '—' });
  });

  it('opens a row with no registration data on Snapshot, and one with a count on its history', () => {
    const tabs = buildHealthMetricsEventsPastView(
      {
        periods: past.periods,
        events: [pastEvent({ eventId: 'none', registrations: 0 }), pastEvent({ eventId: 'unmeasured', registrations: null }), pastEvent()],
      },
      'YTD'
    ).rows.map((row) => [row.eventId, row.openTab]);

    expect(tabs).toEqual([
      ['none', 'snapshot'],
      ['unmeasured', 'snapshot'],
      ['past-1', 'trend'],
    ]);
  });

  it('keeps $0 registration revenue as a measured result', () => {
    expect(buildHealthMetricsEventsPastView({ periods: past.periods, events: [pastEvent({ registrationRevenueUsd: 0 })] }, 'YTD').rows[0].revenueLabel).toBe(
      '$0'
    );
  });
});

describe('toHealthMetricsOverviewPastEvent', () => {
  it("hands the event dialog a past event as the Overview's past list does, with no talks or forecast", () => {
    expect(toHealthMetricsOverviewPastEvent(pastEvent({ registrationRevenueUsd: 59812 }))).toEqual({
      eventId: 'past-1',
      eventName: 'Summit',
      startDate: '2026-03-10',
      endDate: '2026-03-12',
      city: 'Springfield',
      registrations: 900,
      registrationsGoal: 1000,
      forecastAvg: null,
      forecastHigh: null,
      proposalsCompScore: null,
      acceptedTalks: null,
      totalProposals: null,
      cfpStatus: null,
      registrationRevenueUsd: 59812,
      ranges: ['YTD'],
    });
  });

  it('names a virtual event "Virtual", as its place label does, and keeps an unknown place unknown', () => {
    expect(toHealthMetricsOverviewPastEvent(pastEvent({ city: null, isVirtual: true })).city).toBe('Virtual');
    expect(toHealthMetricsOverviewPastEvent(pastEvent({ city: null, isVirtual: false })).city).toBeNull();
  });
});

describe('buildHealthMetricsEventsAtAGlanceView', () => {
  function glancePeriod(overrides: Partial<HealthMetricsEventsAtAGlancePeriod> = {}): HealthMetricsEventsAtAGlancePeriod {
    return {
      range: 'YTD',
      registrations: 12400,
      attendees: 9300,
      organizations: 410,
      speakers: 120,
      countries: 38,
      events: 6,
      pastEvents: 6,
      showUpRate: 0.75,
      changes: { registrations: -0.124, attendees: -0.35, organizations: 0.002, speakers: -0.3, countries: 0.2, events: 0.5, showUpRatePts: 0.022 },
      ...overrides,
    };
  }

  function glance(overrides: Partial<HealthMetricsEventsAtAGlance> = {}): HealthMetricsEventsAtAGlance {
    return {
      periods: [
        glancePeriod(),
        glancePeriod({ range: 'COMPLETED_YEAR', events: 14, pastEvents: 14 }),
        glancePeriod({ range: 'COMPLETED_YEAR_2', changes: null }),
      ],
      upcomingEvents: 3,
      upcomingEventsAnyYear: 3,
      hasEvents: true,
      ...overrides,
    };
  }

  it('lays out the metrics row: registrations with its change, attendees with the show-up rate, events and companies', () => {
    const view = buildHealthMetricsEventsAtAGlanceView(glance(), 'YTD');

    expect(view.metrics.map(({ key, label, value, trend, description }) => [key, label, value, trend, description])).toEqual([
      ['registrations', 'Total registrations', '12,400', '−12%', undefined],
      ['attendees', 'Attendees', '9,300', undefined, '75% show-up rate'],
      ['events', 'Events', '9', undefined, '6 past · 3 upcoming'],
      ['companies', 'Participating companies', '410', undefined, undefined],
    ]);
    expect(view.metrics[0].trendTone).toBe('down');
    expect(view.metrics[3].tip).toBe('Companies that sent at least one registrant to an event this period.');
  });

  it('compares year to date with the whole of last year, and a completed year with the one before', () => {
    const year = new Date().getFullYear();
    const ytd = buildHealthMetricsEventsAtAGlanceView(glance(), 'YTD');
    const last = buildHealthMetricsEventsAtAGlanceView(glance(), 'COMPLETED_YEAR');

    expect([ytd.periodHeading, ytd.comparisonHeading]).toEqual([`${year} (YTD)`, `${year - 1} (full year)`]);
    expect([last.periodHeading, last.comparisonHeading]).toEqual([`${year - 1}`, `${year - 2}`]);
    expect(last.metrics.find((item) => item.key === 'events')?.description).toBe('14 past');
  });

  it('reads a show-up rate under 1% to one decimal, and sorts it on that shown figure', () => {
    const periods = [glancePeriod({ showUpRate: 0.004 }), glancePeriod({ range: 'COMPLETED_YEAR', showUpRate: 0.75 })];
    const view = buildHealthMetricsEventsAtAGlanceView(glance({ periods }), 'YTD');
    const showUp = view.rows.find((row) => row.key === 'show-up-rate');
    expect(showUp?.value).toBe('0.4%');
    expect(showUp?.sortValues.period).toBe(0.4);
  });

  it('lists each figure against the comparison period, with its change as a badge, the show-up rate in points', () => {
    // Each comparison value is the one its change implies, as the view measures year to date against the whole last year.
    const changes = {
      registrations: -0.1143,
      attendees: -0.35,
      organizations: 0.0024,
      speakers: -0.2982,
      countries: 0.1875,
      events: 0.5,
      showUpRatePts: 0.022,
    };
    const periods = [
      glancePeriod({ changes }),
      glancePeriod({ range: 'COMPLETED_YEAR', registrations: 14000, attendees: 14308, organizations: 409, speakers: 171, countries: 32, showUpRate: 0.728 }),
    ];

    expect(buildHealthMetricsEventsAtAGlanceView(glance({ periods }), 'YTD').rows).toEqual(
      [
        { key: 'registrations', label: 'Registrations', value: '12,400', comparison: '14,000', change: '−11%', changeTone: 'danger' },
        { key: 'attendees', label: 'Attendees', value: '9,300', comparison: '14,308', change: '−35%', changeTone: 'danger' },
        { key: 'companies', label: 'Participating companies', value: '410', comparison: '409', change: '+0%', changeTone: 'success' },
        { key: 'speakers', label: 'Speakers', value: '120', comparison: '171', change: '−30%', changeTone: 'danger' },
        { key: 'countries', label: 'Countries', value: '38', comparison: '32', change: '+19%', changeTone: 'success' },
        { key: 'show-up-rate', label: 'Show-up rate', value: '75%', comparison: '73%', change: '+2.2pp', changeTone: 'success' },
      ].map((row) => expect.objectContaining(row))
    );
    // Each figure sorts as its cell reads: the show-up rate and the changes by their shown percent.
    expect(buildHealthMetricsEventsAtAGlanceView(glance({ periods }), 'YTD').rows.map((row) => row.sortValues)).toEqual([
      { metric: 'Registrations', period: 12400, comparison: 14000, change: -11 },
      { metric: 'Attendees', period: 9300, comparison: 14308, change: -35 },
      { metric: 'Participating companies', period: 410, comparison: 409, change: 0 },
      { metric: 'Speakers', period: 120, comparison: 171, change: -30 },
      { metric: 'Countries', period: 38, comparison: 32, change: 19 },
      { metric: 'Show-up rate', period: 75, comparison: 73, change: 2.2 },
    ]);
  });

  it('shows "—" for the comparison and the change of a period the view does not compare', () => {
    const view = buildHealthMetricsEventsAtAGlanceView(glance(), 'COMPLETED_YEAR_2');

    expect(view.rows.every((row) => row.comparison === '—' && row.change === null)).toBe(true);
    expect(view.metrics[0].trend).toBeUndefined();
  });

  it('reads a compared but unmeasured change as "—" in the table and "not available" in the metrics row', () => {
    const changes = { registrations: null, attendees: null, organizations: null, speakers: null, countries: null, events: null, showUpRatePts: null };
    const view = buildHealthMetricsEventsAtAGlanceView(glance({ periods: [glancePeriod({ changes }), glancePeriod({ range: 'COMPLETED_YEAR' })] }), 'YTD');

    expect(view.rows[0].change).toBeNull();
    expect(view.metrics[0]).toMatchObject({ trend: 'not available', trendTone: 'flat' });
  });

  it('reads every unmeasured figure as "—", never as zero, and drops the show-up description', () => {
    const blank = glancePeriod({ registrations: null, attendees: null, organizations: null, pastEvents: null, showUpRate: null });
    const view = buildHealthMetricsEventsAtAGlanceView(glance({ periods: [blank], upcomingEvents: null }), 'YTD');

    expect(view.metrics.map((item) => item.value)).toEqual(['—', '—', '—', '—']);
    expect(view.metrics[1].description).toBeUndefined();
    expect(view.metrics[2].description).toBe('— past · — upcoming');
  });
});

describe('buildHealthMetricsEventsRevenueView', () => {
  function revenuePeriod(overrides: Partial<HealthMetricsEventsRevenuePeriod> = {}): HealthMetricsEventsRevenuePeriod {
    return {
      range: 'YTD',
      totalUsd: 258000,
      registrationUsd: 180000,
      sponsorshipUsd: 78000,
      registrationShare: 0.6977,
      sponsorshipShare: 0.3023,
      hasUnconverted: false,
      changes: { total: 0.06, registration: 0.05, sponsorship: -0.09 },
      ...overrides,
    };
  }

  function revenueEvent(overrides: Partial<HealthMetricsEventsRevenueEvent> = {}): HealthMetricsEventsRevenueEvent {
    return {
      eventId: 'rev-1',
      eventName: 'Summit',
      eventStartDate: '2026-03-10',
      registrationUsd: 96000,
      sponsorshipUsd: 40000,
      registrationGoal: 145000,
      sponsorshipGoal: null,
      hasUnconverted: false,
      registrationGoalWithheld: false,
      sponsorshipGoalWithheld: false,
      isPastEvent: true,
      goalMet: null,
      ranges: ['YTD'],
      city: 'Springfield',
      isVirtual: false,
      ...overrides,
    };
  }

  function revenue(overrides: Partial<HealthMetricsEventsRevenue> = {}): HealthMetricsEventsRevenue {
    return {
      periods: [revenuePeriod(), revenuePeriod({ range: 'COMPLETED_YEAR_3', changes: null })],
      events: [revenueEvent(), revenueEvent({ eventId: 'rev-2', ranges: ['COMPLETED_YEAR'] })],
      eventsMeasured: true,
      ...overrides,
    };
  }

  it('lays out the three money lines, each with its change', () => {
    const view = buildHealthMetricsEventsRevenueView(revenue(), 'YTD');

    expect(view.metrics.map(({ key, label, value, trend, trendTone }) => [key, label, value, trend, trendTone])).toEqual([
      ['total', 'Total event revenue', '$258K', '+6%', 'up'],
      ['registration', 'Registration', '$180K', '+5%', 'up'],
      ['sponsorship', 'Sponsorship', '$78K', '−9%', 'down'],
    ]);
  });

  it('draws no change for the period the view does not compare, and reads an unmeasured figure as "—"', () => {
    const view = buildHealthMetricsEventsRevenueView(
      revenue({ periods: [revenuePeriod({ range: 'COMPLETED_YEAR_3', changes: null, registrationUsd: null })] }),
      'COMPLETED_YEAR_3'
    );

    expect(view.metrics.every((item) => item.trend === undefined)).toBe(true);
    expect(view.metrics[1].value).toBe('—');
  });

  it('keeps a refund signed, and reads a compared but unmeasured change as not available', () => {
    const period = revenuePeriod({ totalUsd: -1200, changes: { total: null, registration: 0.05, sponsorship: 0 } });
    const view = buildHealthMetricsEventsRevenueView(revenue({ periods: [period] }), 'YTD');

    expect(view.metrics[0]).toMatchObject({ value: '-$1.2K', trend: 'not available', trendTone: 'flat' });
    expect(view.metrics[2]).toMatchObject({ trend: '0%', trendTone: 'flat' });
  });

  it('resolves each row with its place and date, and each amount against its goal as an inline suffix', () => {
    const [row] = buildHealthMetricsEventsRevenueView(revenue(), 'YTD').rows;

    expect(row).toEqual({
      eventId: 'rev-1',
      eventName: 'Summit',
      placeLabel: 'Springfield · Mar 10, 2026',
      registrationLabel: '$96K',
      registrationGoalSuffix: ' / $145K (goal)',
      sponsorshipLabel: '$40K',
      sponsorshipGoalSuffix: ' / no goal set',
      sortValues: { event: 'Summit', registration: 96000, sponsorship: 40000 },
    });
  });

  it('reads $0 with no goal as "—", keeps $0 against a goal, and names a goal withheld for its currency', () => {
    const events = [
      revenueEvent({ eventId: 'zero', registrationUsd: 0, registrationGoal: null, sponsorshipUsd: 0, sponsorshipGoal: 15000 }),
      revenueEvent({ eventId: 'withheld', registrationGoal: null, registrationGoalWithheld: true, sponsorshipUsd: null }),
    ];
    const [zero, withheld] = buildHealthMetricsEventsRevenueView(revenue({ events }), 'YTD').rows;

    expect(zero).toMatchObject({
      registrationLabel: '—',
      registrationGoalSuffix: ' / no goal set',
      sponsorshipLabel: '$0',
      sponsorshipGoalSuffix: ' / $15K (goal)',
      // The "—" amount is empty and sorts last; $0 against a goal is a real zero.
      sortValues: { registration: null, sponsorship: 0 },
    });
    expect(withheld).toMatchObject({ registrationGoalSuffix: ' / goal not in USD', sponsorshipLabel: '—' });
  });

  it('reports revenue only when the period has an event or a non-zero figure', () => {
    const zero = revenuePeriod({
      range: 'COMPLETED_YEAR',
      totalUsd: 0,
      registrationUsd: 0,
      sponsorshipUsd: 0,
      registrationShare: null,
      sponsorshipShare: null,
    });

    expect(buildHealthMetricsEventsRevenueView(revenue(), 'YTD').hasRevenue).toBe(true);
    expect(buildHealthMetricsEventsRevenueView(revenue({ periods: [zero], events: [] }), 'COMPLETED_YEAR').hasRevenue).toBe(false);
    expect(buildHealthMetricsEventsRevenueView(revenue({ periods: [zero] }), 'COMPLETED_YEAR').hasRevenue).toBe(true);
    expect(buildHealthMetricsEventsRevenueView(revenue({ periods: [{ ...zero, registrationUsd: -500 }], events: [] }), 'COMPLETED_YEAR').hasRevenue).toBe(true);
    expect(
      buildHealthMetricsEventsRevenueView(revenue({ periods: [{ ...zero, totalUsd: null, hasUnconverted: true }], events: [] }), 'COMPLETED_YEAR').hasRevenue
    ).toBe(true);
  });

  it('lists upcoming events soonest first, then past events latest first, in one table', () => {
    const events = [
      revenueEvent({ eventId: 'past-early', eventStartDate: '2026-01-15' }),
      revenueEvent({ eventId: 'later', eventStartDate: '2027-02-01', isPastEvent: false, ranges: [] }),
      revenueEvent({ eventId: 'past-undated', eventStartDate: null }),
      revenueEvent({ eventId: 'undated', eventStartDate: null, isPastEvent: false, ranges: [] }),
      revenueEvent({ eventId: 'past-late', eventStartDate: '2026-06-01' }),
      revenueEvent({ eventId: 'sooner', eventStartDate: '2026-11-20', isPastEvent: false, ranges: [] }),
    ];

    expect(buildHealthMetricsEventsRevenueView(revenue({ events }), 'YTD').rows.map((row) => row.eventId)).toEqual([
      'sooner',
      'later',
      'undated',
      'past-late',
      'past-early',
      'past-undated',
    ]);
  });

  it('lists upcoming events on the current-year view only, since they fall in no period', () => {
    const events = [
      revenueEvent({ eventId: 'past', ranges: ['COMPLETED_YEAR'] }),
      revenueEvent({ eventId: 'upcoming', eventStartDate: '2026-11-20', isPastEvent: false, ranges: [] }),
    ];

    expect(buildHealthMetricsEventsRevenueView(revenue({ events }), 'COMPLETED_YEAR').rows.map((row) => row.eventId)).toEqual(['past']);
  });

  it('carries whether the read had per-event figures at all', () => {
    expect(buildHealthMetricsEventsRevenueView(revenue(), 'YTD').eventsMeasured).toBe(true);
    expect(buildHealthMetricsEventsRevenueView(revenue({ events: [], eventsMeasured: false }), 'YTD')).toMatchObject({ eventsMeasured: false, rows: [] });
  });

  it('marks a period missing from the read as unmeasured', () => {
    expect(buildHealthMetricsEventsRevenueView(revenue(), 'COMPLETED_YEAR_4')).toMatchObject({ foundationMeasured: true, measured: false });
  });

  it('marks the whole foundation unmeasured when the read carried no period at all', () => {
    expect(buildHealthMetricsEventsRevenueView(revenue({ periods: [] }), 'YTD')).toMatchObject({ foundationMeasured: false, measured: false });
  });
});

describe('buildHealthMetricsEventsRegistrationsGrowthChart', () => {
  function growthYear(overrides: Partial<HealthMetricsEventsRegistrationsGrowthYear> = {}): HealthMetricsEventsRegistrationsGrowthYear {
    return {
      year: 2023,
      isPartialYear: false,
      totalRegistrations: 1200,
      inPersonRegistrations: 1000,
      virtualRegistrations: 200,
      totalAttendees: 900,
      inPersonAttendees: 800,
      virtualAttendees: 100,
      ...overrides,
    };
  }

  const chart = (years: HealthMetricsEventsRegistrationsGrowthYear[], metric: 'registrations' | 'attendees' = 'registrations') =>
    buildHealthMetricsEventsRegistrationsGrowthChart({ years }, metric, 2026);

  it('draws every year oldest first, in-person under virtual, with the total above and the current year at full colour', () => {
    const view = chart([growthYear({ year: 2026, isPartialYear: true }), growthYear({ year: 2025 })]);

    expect(view.columns.map((column) => [column.label, column.sub, column.total, column.opacity])).toEqual([
      ['2025', '', '1.2K', 0.35],
      ['2026', 'partial', '1.2K', 1],
    ]);
    expect(view.columns[0].segments.map((segment) => segment.key)).toEqual(['in-person', 'virtual']);
    expect(view.series.map((series) => [series.label, series.color])).toEqual([
      ['In-person', '#009AFF'],
      ['Virtual', '#8E51FF'],
    ]);
    expect([view.heightPx, view.barWidthPx]).toEqual([260, 40]);
  });

  it('tops the axis at the largest total plus 8%, rounded up to a clean step, as the design draws 24K for 18,772', () => {
    expect(chart([growthYear({ totalRegistrations: 18772, inPersonRegistrations: 1210, virtualRegistrations: 17562 })]).yTicks).toEqual([
      '24K',
      '18K',
      '12K',
      '6K',
      '0',
    ]);
  });

  it('switches every figure between registrations and attendees', () => {
    expect(chart([growthYear()], 'attendees').columns[0].tip.rows.map((row) => [row.label, row.value])).toEqual([
      ['In-person', '800'],
      ['Virtual', '100'],
      ['Total', '900'],
    ]);
    expect(chart([growthYear()], 'attendees').ariaLabel).toBe('Attendees by year, in person and virtual');
  });

  it('titles the popup with the year, "partial year", or "no events recorded" for a gap year that keeps its empty slot', () => {
    const view = chart([growthYear({ year: 2023 }), growthYear({ year: 2025, isPartialYear: true })]);

    expect(view.columns.map((column) => column.tip.title)).toEqual(['2023', '2024 · no events recorded', '2025 · partial year']);
    expect(view.columns[1]).toMatchObject({ total: '', segments: [] });
    expect(view.columns[1].tip.rows).toEqual([]);
  });

  it('takes each column\'s total from the view, and reads an unmeasured one as "—", never 0', () => {
    const view = chart(
      [growthYear({ totalRegistrations: 1500 }), growthYear({ year: 2024, totalAttendees: null, inPersonAttendees: null, virtualAttendees: null })],
      'attendees'
    );

    expect(chart([growthYear({ totalRegistrations: 1500 })]).columns[0].total).toBe('1.5K');
    expect(view.columns[1].total).toBe('');
    expect(view.columns[1].tip.rows.map((row) => row.value)).toEqual(['—', '—', '—']);
  });

  it('sizes the axis to the drawn formats when a year has no total, so its bar fits', () => {
    const view = chart([growthYear({ totalRegistrations: null, inPersonRegistrations: 1000, virtualRegistrations: 0 })]);

    expect(view.yTicks[0]).toBe('1.2K');
    expect(view.columns[0].total).toBe('');
  });

  it('draws nothing for a foundation with no year', () => {
    expect(chart([]).columns).toEqual([]);
  });
});

describe('buildHealthMetricsEventsSpeakersView', () => {
  function speakersPeriod(overrides: Partial<HealthMetricsEventsSpeakersPeriod> = {}): HealthMetricsEventsSpeakersPeriod {
    return {
      range: 'YTD',
      submitted: 6283,
      accepted: 348,
      inReview: 3447,
      declined: 2488,
      speakers: 3559,
      acceptanceRate: 0.055388,
      changes: { speakers: -0.143029 },
      ...overrides,
    };
  }

  function proposal(overrides: Partial<HealthMetricsEventsSpeakersProposal> = {}): HealthMetricsEventsSpeakersProposal {
    return {
      proposalKey: 'p-1',
      range: 'YTD',
      jobTitle: 'Staff Engineer',
      organizationName: 'Acme Motors',
      logoUrl: 'https://logos.example/acme.png',
      unaffiliated: false,
      eventName: 'Summit',
      sessionTitle: 'A talk',
      submissionDate: '2026-03-10',
      status: 'Accepted',
      statusGroup: 'accepted',
      ...overrides,
    };
  }

  function speakers(overrides: Partial<HealthMetricsEventsSpeakers> = {}): HealthMetricsEventsSpeakers {
    return {
      periods: [speakersPeriod(), speakersPeriod({ range: 'COMPLETED_YEAR_3', submitted: 4000, changes: null })],
      organizations: [
        { accountId: 'org-b', accountName: 'Vendor Corp', logoUrl: '', periods: [{ range: 'YTD', submitted: 200, rank: 2 }] },
        { accountId: 'org-a', accountName: 'Acme Motors', logoUrl: 'https://logos.example/acme.png', periods: [{ range: 'YTD', submitted: 400, rank: 1 }] },
        { accountId: 'org-c', accountName: 'Other Co', logoUrl: '', periods: [{ range: 'COMPLETED_YEAR', submitted: 90, rank: 1 }] },
      ],
      proposals: [
        proposal({ proposalKey: 'p-old', submissionDate: '2026-01-02', status: 'Waitlisted', statusGroup: 'in-review' }),
        proposal(),
        proposal({ proposalKey: 'p-ind', unaffiliated: true, organizationName: null, status: 'Rejected', statusGroup: 'declined' }),
        proposal({ proposalKey: 'p-prev', range: 'COMPLETED_YEAR' }),
      ],
      ...overrides,
    };
  }

  it('lays out total, accepted with its acceptance rate, in review, and unique speakers with its change and tooltip', () => {
    const view = buildHealthMetricsEventsSpeakersView(speakers(), 'YTD');

    expect(view).toMatchObject({ foundationMeasured: true, measured: true });
    expect(view.metrics.map(({ key, label, value, description, trend }) => [key, label, value, description, trend])).toEqual([
      ['total', 'Total proposals', '6,283', undefined, undefined],
      ['accepted', 'Accepted proposals', '348', '6% acceptance rate', undefined],
      ['in-review', 'In review', '3,447', undefined, undefined],
      ['speakers', 'Unique speakers', '3,559', undefined, '−14%'],
    ]);
    expect(view.metrics[3].tip).toContain('A speaker with several talks counts once');
  });

  it('reads an acceptance rate under 1% to one decimal, never 0%', () => {
    const view = buildHealthMetricsEventsSpeakersView(speakers({ periods: [speakersPeriod({ acceptanceRate: 0.003 })] }), 'YTD');
    expect(view.metrics.find((metric) => metric.key === 'accepted')?.description).toBe('0.3% acceptance rate');
  });

  it('leaves Unique speakers without a change for an uncompared period', () => {
    expect(buildHealthMetricsEventsSpeakersView(speakers(), 'COMPLETED_YEAR_3').metrics[3].trend).toBeUndefined();
  });

  it('charts every year the view holds by status, the current year at full colour and titled a partial year', () => {
    const year = new Date().getFullYear();
    const { chart } = buildHealthMetricsEventsSpeakersView(speakers(), 'COMPLETED_YEAR_3');

    expect(chart.columns.map((column) => [column.label, column.total, column.opacity])).toEqual([
      [`${year - 3}`, '4,000', 0.35],
      [`${year - 2}`, '', 0.35],
      [`${year - 1}`, '', 0.35],
      [`${year}`, '6,283', 1],
    ]);
    expect(chart.columns[3].tip.title).toBe(`${year} · partial year`);
    expect(chart.series.map((series) => series.label)).toEqual(['Accepted', 'In review', 'Declined']);
    expect([chart.heightPx, chart.barWidthPx]).toEqual([200, 40]);
  });

  it("lists the period's latest proposals by job title, the session title under it, with company, date and status", () => {
    const view = buildHealthMetricsEventsSpeakersView(speakers(), 'YTD');

    expect(view.proposals.map((row) => row.key)).toEqual(['p-1', 'p-ind', 'p-old']);
    expect(view.proposals[0]).toEqual({
      key: 'p-1',
      title: 'Staff Engineer',
      description: 'A talk',
      company: { kind: 'company', name: 'Acme Motors', logoUrl: 'https://logos.example/acme.png' },
      eventName: 'Summit',
      dateLabel: 'Mar 10, 2026',
      eventLine: 'Summit · Mar 10, 2026',
      statusLabel: 'Accepted',
      statusTone: 'success',
    });
    expect(view.proposals[1]).toMatchObject({ company: { name: 'Individual', logoUrl: '' }, statusLabel: 'Declined', statusTone: 'danger' });
    expect(view.proposals[2]).toMatchObject({ statusLabel: 'In review', statusTone: 'warning' });
  });

  it('leads with the session title when a proposal lists no job title, and caps the list at ten', () => {
    const proposals = Array.from({ length: 12 }, (_, index) => proposal({ proposalKey: `p-${String(index).padStart(2, '0')}`, jobTitle: null }));
    const view = buildHealthMetricsEventsSpeakersView(speakers({ proposals }), 'YTD');

    expect(view.proposals).toHaveLength(10);
    expect(view.proposals[0]).toMatchObject({ title: 'A talk', description: '' });
  });

  it("ranks the period's companies as bars against the most active, with their logos and no individual speakers", () => {
    const { companies } = buildHealthMetricsEventsSpeakersView(speakers(), 'YTD');

    expect(companies.map(({ label, value, pct, company }) => [label, value, pct, company?.logoUrl])).toEqual([
      ['Acme Motors', '400 proposals', 100, 'https://logos.example/acme.png'],
      ['Vendor Corp', '200 proposals', 50, ''],
    ]);
  });

  it('reads an unmeasured company count as "—" with no bar, and a named company with no name as "—", not Individual', () => {
    const organizations = [
      { accountId: 'org-a', accountName: 'Acme Motors', logoUrl: '', periods: [{ range: 'YTD' as const, submitted: 400, rank: 1 }] },
      { accountId: 'org-b', accountName: 'Vendor Corp', logoUrl: '', periods: [{ range: 'YTD' as const, submitted: null, rank: 2 }] },
    ];
    const view = buildHealthMetricsEventsSpeakersView(speakers({ organizations, proposals: [proposal({ organizationName: null })] }), 'YTD');

    expect(view.companies[1]).toMatchObject({ value: '—', pct: 0 });
    expect(view.proposals[0].company).toEqual({ kind: 'company', name: '—', logoUrl: 'https://logos.example/acme.png' });
  });

  it('labels View all with the period total, drops an unmeasured count, and hides it with no proposal listed', () => {
    expect(buildHealthMetricsEventsSpeakersView(speakers(), 'YTD').viewAllLabel).toBe('View all 6,283 proposals');
    const unmeasured = speakers({ periods: [speakersPeriod({ submitted: null })] });
    expect(buildHealthMetricsEventsSpeakersView(unmeasured, 'YTD').viewAllLabel).toBe('View all proposals');
    expect(buildHealthMetricsEventsSpeakersView(speakers({ proposals: [] }), 'YTD').viewAllLabel).toBe('');
  });

  it('drops a missing date from the event line, and the dash stays in the date column', () => {
    const view = buildHealthMetricsEventsSpeakersView(speakers({ proposals: [proposal({ submissionDate: null })] }), 'YTD');

    expect(view.proposals[0]).toMatchObject({ dateLabel: '—', eventLine: 'Summit' });
  });

  it('reads as unmeasured with no period, and as foundation-unmeasured with none at all', () => {
    expect(buildHealthMetricsEventsSpeakersView(speakers(), 'COMPLETED_YEAR')).toMatchObject({ foundationMeasured: true, measured: false });
    expect(buildHealthMetricsEventsSpeakersView(speakers({ periods: [] }), 'YTD')).toMatchObject({ foundationMeasured: false, measured: false });
  });
});

describe('formatHealthMetricsEventsSpeakerProposalsSubtitle', () => {
  it('counts the proposals and names the period, year to date or a full year', () => {
    const year = new Date().getFullYear();

    expect(formatHealthMetricsEventsSpeakerProposalsSubtitle(1240, 'YTD')).toBe(`1,240 proposals · ${year} (YTD)`);
    expect(formatHealthMetricsEventsSpeakerProposalsSubtitle(1, 'COMPLETED_YEAR')).toBe(`1 proposal · ${year - 1}`);
  });
});

describe('parseHealthMetricsEventsOrganizationsSegment', () => {
  it.each([
    ['members', 'members'],
    ['non-members', 'non-members'],
    ['all', 'all'],
    ['partners', 'all'],
    ['toString', 'all'],
    [null, 'all'],
  ] as const)('reads %o as %s', (id, segment) => {
    expect(parseHealthMetricsEventsOrganizationsSegment(id)).toBe(segment);
  });
});

describe('buildHealthMetricsEventsOrganizationRowView', () => {
  const organization = (overrides: Partial<HealthMetricsEventsOrganization> = {}): HealthMetricsEventsOrganization => ({
    accountId: '0014100000AcmeAAAA',
    accountName: 'Acme Motors',
    logoUrl: 'https://acme-motors.example/logo.png',
    isMember: true,
    membershipTier: 'Gold',
    registrations: 1204,
    sponsorshipUsd: 150000,
    proposals: 12,
    speakers: 4,
    events: 3,
    ...overrides,
  });

  it('labels a member with its logo, tier and figures', () => {
    expect(buildHealthMetricsEventsOrganizationRowView(organization())).toEqual({
      accountId: '0014100000AcmeAAAA',
      accountName: 'Acme Motors',
      company: { kind: 'company', name: 'Acme Motors', logoUrl: 'https://acme-motors.example/logo.png' },
      isMember: true,
      membershipLabel: 'Gold',
      registrationsLabel: '1,204',
      sponsorshipLabel: '$150K',
      proposalsLabel: '12',
      speakersLabel: '4',
      eventsLabel: '3',
      link: {
        commands: ['/foundation/health-metrics', 'members'],
        fragment: 'list',
        queryParams: { memSearch: 'Acme Motors', memTier: null, memNps: null, memPage: null },
      },
      linkLabel: 'Open Acme Motors in Members',
    });
  });

  it.each([
    [' platinum ', 'Platinum'],
    ['Associate', 'Associate'],
    [null, 'Member'],
    ['  ', 'Member'],
    // The tier is current and membership is the period's, so a period member's current non-member tier is no tier.
    ['Non-Member', 'Member'],
    ['non member', 'Member'],
  ])('reads a member tier of %o as %s', (membershipTier, label) => {
    expect(buildHealthMetricsEventsOrganizationRowView(organization({ membershipTier })).membershipLabel).toBe(label);
  });

  it('reads a non-member as Non-member whatever tier the view carries, and a missing logo as empty', () => {
    const row = buildHealthMetricsEventsOrganizationRowView(organization({ isMember: false, membershipTier: 'Gold', logoUrl: null }));

    expect(row).toMatchObject({ isMember: false, membershipLabel: 'Non-member', company: { logoUrl: '' } });
  });

  it('opens a non-member in Non-Members company participation, searched by name with its filters cleared', () => {
    const row = buildHealthMetricsEventsOrganizationRowView(organization({ isMember: false }));

    expect(row.link).toEqual({
      commands: ['/foundation/health-metrics', 'non-members'],
      fragment: 'orgs',
      queryParams: { nonSearch: 'Acme Motors', nonFit: null, nonPage: null },
    });
    expect(row.linkLabel).toBe('Open Acme Motors in Non-Members');
  });

  it('caps the search it opens with at the target search box length', () => {
    const name = 'A'.repeat(140);

    expect(buildHealthMetricsEventsOrganizationRowView(organization({ accountName: name })).link.queryParams).toMatchObject({ memSearch: 'A'.repeat(100) });
    expect(buildHealthMetricsEventsOrganizationRowView(organization({ accountName: name, isMember: false })).link.queryParams).toMatchObject({
      nonSearch: 'A'.repeat(100),
    });
  });

  it('reads zero sponsorship and proposals as not tracked, but keeps a measured zero elsewhere', () => {
    const row = buildHealthMetricsEventsOrganizationRowView(organization({ sponsorshipUsd: 0, proposals: 0, registrations: 0, speakers: 0 }));

    expect(row.sponsorshipLabel).toBe('—');
    expect(row.proposalsLabel).toBe('—');
    expect(row.registrationsLabel).toBe('0');
    expect(row.speakersLabel).toBe('0');
    expect(buildHealthMetricsEventsOrganizationRowView(organization({ sponsorshipUsd: null })).sponsorshipLabel).toBe('—');
  });
});

describe('buildHealthMetricsEventsSponsorshipView', () => {
  function sponsorshipPeriod(overrides: Partial<HealthMetricsEventsSponsorshipPeriod> = {}): HealthMetricsEventsSponsorshipPeriod {
    return {
      range: 'YTD',
      revenueUsd: 750000,
      goalUsd: 1000000,
      tierPackages: 12,
      addOns: 3,
      progressToGoal: 0.75,
      changes: { revenue: 0.25 },
      tiers: [
        { name: 'Gold', packages: 5 },
        { name: 'Silver', packages: 5 },
        { name: 'Platinum', packages: 2 },
      ],
      ...overrides,
    };
  }

  function sponsorship(...periods: HealthMetricsEventsSponsorshipPeriod[]): HealthMetricsEventsSponsorship {
    return { periods: periods.length ? periods : [sponsorshipPeriod()] };
  }

  it('lays out revenue with its change, the goal with how much of it was reached, tier packages and add-ons', () => {
    const view = buildHealthMetricsEventsSponsorshipView(sponsorship(), 'YTD');

    expect(view).toMatchObject({ foundationMeasured: true, measured: true });
    expect(view.metrics.map(({ key, label, value, trend, description }) => [key, label, value, trend, description])).toEqual([
      ['revenue', 'Sponsorship revenue', '$750K', '+25%', undefined],
      ['goal', 'Goal', '$1M', undefined, '75% reached'],
      ['tier-packages', 'Tier packages', '12', undefined, undefined],
      ['add-ons', 'Add-ons', '3', undefined, undefined],
    ]);
  });

  it('reads Goal as "—" with no description when no goal is set, and draws no change for an uncompared period', () => {
    const view = buildHealthMetricsEventsSponsorshipView(sponsorship(sponsorshipPeriod({ goalUsd: null, progressToGoal: null, changes: null })), 'YTD');

    expect(view.metrics[1]).toEqual({ key: 'goal', label: 'Goal', value: '—' });
    expect(view.metrics[0].trend).toBeUndefined();
  });

  it('reads progress to goal under 1% to one decimal, never 0% reached', () => {
    const view = buildHealthMetricsEventsSponsorshipView(sponsorship(sponsorshipPeriod({ progressToGoal: 0.004 })), 'YTD');
    expect(view.metrics.find((metric) => metric.key === 'goal')?.description).toBe('0.4% reached');
  });

  it('draws each tier as a bar against the most sold, with the tier icon for Diamond to Silver and the ticket for any other package', () => {
    const tiers = [
      { name: 'Gold', packages: 65 },
      { name: 'Startup', packages: 64 },
      { name: 'Silver', packages: 48 },
    ];
    const rows = buildHealthMetricsEventsSponsorshipView(sponsorship(sponsorshipPeriod({ tiers })), 'YTD').tiers;

    expect(rows.map(({ label, value, tier, icon }) => [label, value, tier, icon])).toEqual([
      ['Gold', '65', 'gold', ''],
      ['Startup', '64', null, 'fa-light fa-ticket'],
      ['Silver', '48', 'silver', ''],
    ]);
    expect(rows[0].pct).toBe(100);
    expect(Math.round(rows[2].pct)).toBe(74);
  });

  it('marks a period missing from the read, and a foundation with no period, as unmeasured', () => {
    expect(buildHealthMetricsEventsSponsorshipView(sponsorship(), 'COMPLETED_YEAR')).toMatchObject({ foundationMeasured: true, measured: false });
    expect(buildHealthMetricsEventsSponsorshipView({ periods: [] }, 'YTD')).toMatchObject({ foundationMeasured: false, measured: false });
  });
});

describe('buildHealthMetricsEventsGeographyView', () => {
  function geographyPeriod(overrides: Partial<HealthMetricsEventsGeographyPeriod> = {}): HealthMetricsEventsGeographyPeriod {
    return {
      range: 'YTD',
      countries: 42,
      changes: { countries: 0.1 },
      registrationsByCountry: [
        { code: 'US', country: 'United States', registrations: 520 },
        { code: 'DE', country: 'Germany', registrations: 300 },
        { code: 'JP', country: 'Japan', registrations: 100 },
        { code: 'CA', country: 'Canada', registrations: 50 },
        { code: 'IN', country: 'India', registrations: 25 },
        { code: null, country: 'Atlantis', registrations: 4 },
        { code: 'FJ', country: 'Fiji', registrations: 1 },
      ],
      ...overrides,
    };
  }

  function geography(...periods: HealthMetricsEventsGeographyPeriod[]): HealthMetricsEventsGeography {
    return { periods: periods.length ? periods : [geographyPeriod()] };
  }

  it('lays out countries represented with its change, the top country and the share from outside the US', () => {
    const view = buildHealthMetricsEventsGeographyView(geography(), 'YTD');

    expect(view).toMatchObject({ foundationMeasured: true, measured: true });
    expect(view.metrics.map(({ key, label, value, description, trend }) => [key, label, value, description, trend])).toEqual([
      ['countries', 'Countries represented', '42', undefined, '+10%'],
      // 1,000 registrations with a known country: the US holds 520.
      ['top', 'Top country', 'United States', '520 registrations · 52%', undefined],
      ['outside-us', 'Outside the US', '48%', 'of registrations', undefined],
    ]);
  });

  it('counts every non-US registration as outside the US, even when another country tops the list', () => {
    const view = buildHealthMetricsEventsGeographyView(
      geography(
        geographyPeriod({
          registrationsByCountry: [
            { code: 'IN', country: 'India', registrations: 600 },
            { code: 'US', country: 'United States', registrations: 400 },
          ],
        })
      ),
      'YTD'
    );

    expect(view.metrics[1]).toMatchObject({ value: 'India', description: '600 registrations · 60%' });
    expect(view.metrics[2]).toMatchObject({ value: '60%' });
  });

  it('lists the top five with flags, counts and shares, and drops the flag for a country with no code', () => {
    const { topCountries } = buildHealthMetricsEventsGeographyView(geography(), 'YTD');

    expect(topCountries.map((row) => [row.flag, row.name, row.registrationsLabel, row.pctLabel])).toEqual([
      ['🇺🇸', 'United States', '520', '52%'],
      ['🇩🇪', 'Germany', '300', '30%'],
      ['🇯🇵', 'Japan', '100', '10%'],
      ['🇨🇦', 'Canada', '50', '5%'],
      ['🇮🇳', 'India', '25', '3%'],
    ]);
    const noCode = buildHealthMetricsEventsGeographyView(
      geography(geographyPeriod({ registrationsByCountry: [{ code: null, country: 'Atlantis', registrations: 4 }] })),
      'YTD'
    );
    expect(noCode.topCountries[0]).toMatchObject({ key: 'Atlantis', flag: '' });
  });

  it('hands every country to the map, a share under one percent to one decimal', () => {
    const { countries } = buildHealthMetricsEventsGeographyView(geography(), 'YTD');

    expect(countries).toHaveLength(7);
    expect(countries[0]).toEqual({ code: 'US', name: 'United States', value: 520, valueLabel: '520 · 52%' });
    expect(countries.find((country) => country.code === 'FJ')?.valueLabel).toBe('1 · 0.1%');
    // A country with no code still counts; the map just cannot draw it.
    expect(countries.find((country) => country.name === 'Atlantis')).toMatchObject({ code: null, valueLabel: '4 · 0.4%' });
  });

  it('never reads a small share as 0%: under 1% it keeps one decimal, at least 0.1%, and the list matches the popup', () => {
    const view = buildHealthMetricsEventsGeographyView(
      geography(
        geographyPeriod({
          registrationsByCountry: [
            { code: 'US', country: 'United States', registrations: 99_000 },
            { code: 'CA', country: 'Canada', registrations: 950 },
            { code: 'MX', country: 'Mexico', registrations: 48 },
            { code: 'FJ', country: 'Fiji', registrations: 2 },
          ],
        })
      ),
      'YTD'
    );

    expect(view.topCountries.map((row) => row.pctLabel)).toEqual(['99%', '1%', '0.1%', '0.1%']);
    expect(view.countries.map((country) => country.valueLabel)).toEqual(['99,000 · 99%', '950 · 1%', '48 · 0.1%', '2 · 0.1%']);
  });

  it('never reads a small share outside the US as 0%', () => {
    const view = buildHealthMetricsEventsGeographyView(
      geography(
        geographyPeriod({
          registrationsByCountry: [
            { code: 'US', country: 'United States', registrations: 999 },
            { code: 'CA', country: 'Canada', registrations: 1 },
          ],
        })
      ),
      'YTD'
    );

    expect(view.metrics[2].value).toBe('0.1%');
    expect(view.topCountries[1].pctLabel).toBe('0.1%');
  });

  it('reads one registration in the singular', () => {
    const view = buildHealthMetricsEventsGeographyView(
      geography(geographyPeriod({ registrationsByCountry: [{ code: 'FJ', country: 'Fiji', registrations: 1 }] })),
      'YTD'
    );

    expect(view.metrics[1].description).toBe('1 registration · 100%');
  });

  it('carries no change for a period that is not compared, and "not available" for one with no prior value', () => {
    expect(
      buildHealthMetricsEventsGeographyView(geography(geographyPeriod({ range: 'COMPLETED_YEAR_2', changes: null })), 'COMPLETED_YEAR_2').metrics[0].trend
    ).toBe(undefined);
    expect(buildHealthMetricsEventsGeographyView(geography(geographyPeriod({ changes: { countries: null } })), 'YTD').metrics[0].trend).toBe('not available');
  });

  it('reads a period with no country registrations as unmeasured, even with a rollup count', () => {
    const view = buildHealthMetricsEventsGeographyView(geography(geographyPeriod({ countries: 3, registrationsByCountry: [] })), 'YTD');

    expect(view.measured).toBe(false);
    expect(view.metrics.map((metric) => metric.value)).toEqual(['—', '—', '—']);
    expect(view.topCountries).toEqual([]);
  });

  it('reads as unmeasured for a period missing from the response', () => {
    const view = buildHealthMetricsEventsGeographyView(geography(), 'COMPLETED_YEAR');

    expect(view.foundationMeasured).toBe(true);
    expect(view.measured).toBe(false);
  });

  it('reads as unmeasured for a foundation with no geography', () => {
    const view = buildHealthMetricsEventsGeographyView({ periods: [] }, 'YTD');

    expect(view.foundationMeasured).toBe(false);
    expect(view.measured).toBe(false);
  });
});
