// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  HEALTH_METRICS_BASE_PATH,
  HEALTH_METRICS_ENGAGEMENT_QUERY_PARAMS,
  HEALTH_METRICS_ENGAGEMENT_SECTIONS,
  HEALTH_METRICS_TABS,
} from '../constants/health-metrics-engagement.constants';
import { lfxColors } from '../constants/colors.constants';
import { HEALTH_METRICS_EVENTS_SECTIONS } from '../constants/health-metrics-events.constants';
import { HEALTH_METRICS_MEMBERS_QUERY_PARAMS, HEALTH_METRICS_MEMBERS_SECTIONS } from '../constants/health-metrics-members.constants';
import { HEALTH_METRICS_NON_MEMBERS_QUERY_PARAMS, HEALTH_METRICS_NON_MEMBERS_SECTIONS } from '../constants/health-metrics-non-members.constants';
import { HEALTH_METRICS_OVERVIEW_EMPTY_COPY, HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS } from '../constants/health-metrics-overview.constants';
import { HEALTH_METRICS_TRAINING_ENROLLMENT_UNMEASURED, HEALTH_METRICS_TRAINING_SECTIONS } from '../constants/health-metrics-training.constants';
import {
  buildHealthMetricsOverviewAddPastMeetingUrl,
  buildHealthMetricsOverviewBalanceView,
  buildHealthMetricsOverviewBlankCopy,
  buildHealthMetricsOverviewBoardView,
  buildHealthMetricsOverviewChurnView,
  buildHealthMetricsOverviewCodeView,
  buildHealthMetricsOverviewEmptyCopy,
  buildHealthMetricsOverviewEventDialogBadges,
  buildHealthMetricsOverviewEventMeta,
  buildHealthMetricsOverviewEventsView,
  buildHealthMetricsOverviewNewsletterView,
  buildHealthMetricsOverviewNpsView,
  buildHealthMetricsOverviewOrgsView,
  buildHealthMetricsOverviewPastTrendView,
  buildHealthMetricsOverviewScrollFadeMask,
  buildHealthMetricsOverviewSnapshotView,
  buildHealthMetricsOverviewTrainingView,
  buildHealthMetricsOverviewTrendMeta,
  buildHealthMetricsOverviewTrendView,
  buildHealthMetricsYtdRangeLabel,
  healthMetricsOverviewBalanceSortValue,
  healthMetricsOverviewBoardSortValue,
  healthMetricsOverviewChurnSortValue,
  toHealthMetricsOverviewKpiStripLayout,
  toHealthMetricsOverviewPastYear,
  toHealthMetricsOverviewRange,
} from './health-metrics-overview.utils';
import { sortHealthMetricsRows } from './health-metrics-table.utils';

import type {
  HealthMetricsEventsAtAGlance,
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsSnapshot,
  HealthMetricsEventsSnapshotWeek,
  HealthMetricsEventsSponsorship,
} from '../interfaces/health-metrics-events.interface';
import type { HealthMetricsL2Range } from '../interfaces/health-metrics-l2.interface';
import type {
  HealthMetricsOverviewBalancePeriod,
  HealthMetricsOverviewBoard,
  HealthMetricsOverviewChurn,
  HealthMetricsOverviewChurnTotals,
  HealthMetricsOverviewCode,
  HealthMetricsOverviewNewsletterPeriod,
  HealthMetricsOverviewNewsletters,
  HealthMetricsOverviewEvent,
  HealthMetricsOverviewEvents,
  HealthMetricsOverviewNps,
  HealthMetricsOverviewNpsPeriod,
  HealthMetricsOverviewOutstandingBalance,
  HealthMetricsOverviewParticipatingOrgs,
  HealthMetricsOverviewParticipatingOrgsPeriod,
} from '../interfaces/health-metrics-overview.interface';
import type {
  HealthMetricsTrainingEnrollment,
  HealthMetricsTrainingEnrollmentGoals,
  HealthMetricsTrainingEnrollmentPeriod,
} from '../interfaces/health-metrics-training.interface';

/** A reader's date before every fixture event starts, so each reads as upcoming. */
const BEFORE_EVENTS = '2026-01-01';

/** The same value under every period, with per-period overrides. */
function everyPeriod<T>(value: T, overrides: Partial<Record<HealthMetricsL2Range, T>> = {}): Record<HealthMetricsL2Range, T> {
  return { YTD: value, COMPLETED_YEAR: value, COMPLETED_YEAR_2: value, COMPLETED_YEAR_3: value, ...overrides };
}

describe('toHealthMetricsOverviewRange', () => {
  it('keeps the four periods the views carry and drops any other', () => {
    expect(toHealthMetricsOverviewRange('YTD')).toBe('YTD');
    expect(toHealthMetricsOverviewRange('COMPLETED_YEAR_3')).toBe('COMPLETED_YEAR_3');
    expect(toHealthMetricsOverviewRange('COMPLETED_YEAR_4')).toBeNull();
  });
});

describe('toHealthMetricsOverviewPastYear', () => {
  it('names the calendar year a completed period stands for, and none for YTD', () => {
    const thisYear = new Date().getFullYear();

    expect(toHealthMetricsOverviewPastYear('YTD')).toBeNull();
    expect(toHealthMetricsOverviewPastYear('COMPLETED_YEAR')).toBe(thisYear - 1);
    expect(toHealthMetricsOverviewPastYear('COMPLETED_YEAR_3')).toBe(thisYear - 3);
  });
});

describe('buildHealthMetricsOverviewEmptyCopy', () => {
  it('uses the YTD words, or a past year with the year filled in, as a sentence or a list of reasons', () => {
    expect(buildHealthMetricsOverviewEmptyCopy(HEALTH_METRICS_OVERVIEW_EMPTY_COPY.nps, null)).toEqual({
      icon: 'fa-light fa-clipboard-list',
      title: 'No responses yet',
      text: '',
      reasons: ['The score comes from your latest member satisfaction survey', 'No survey has closed yet this year', 'Send a survey to hear how members feel'],
    });
    expect(buildHealthMetricsOverviewEmptyCopy(HEALTH_METRICS_OVERVIEW_EMPTY_COPY.nps, 2024)).toMatchObject({
      title: 'No survey in 2024',
      text: 'No member satisfaction survey closed this year. Each survey counts toward the year it closes.',
      reasons: [],
    });
  });

  it('names the year in every past-year title', () => {
    for (const copy of Object.values(HEALTH_METRICS_OVERVIEW_EMPTY_COPY)) {
      expect(copy.ytd.title).not.toContain('{Y}');
      expect(buildHealthMetricsOverviewEmptyCopy(copy, 2023).title).toMatch(/ in 2023$/);
      expect(Boolean(copy.ytd.text) !== copy.ytd.reasons.length > 0).toBe(true);
      expect(Boolean(copy.past.text) !== copy.past.reasons.length > 0).toBe(true);
    }
    expect(buildHealthMetricsOverviewEmptyCopy(HEALTH_METRICS_OVERVIEW_EMPTY_COPY.balance, 2023).title).toBe('Nothing overdue in 2023');
  });
});

describe('buildHealthMetricsOverviewBlankCopy', () => {
  it('words the blank Overview for YTD or for a past year', () => {
    expect(buildHealthMetricsOverviewBlankCopy(null)).toMatchObject({ title: 'No health data yet' });
    expect(buildHealthMetricsOverviewBlankCopy(2024)).toEqual({
      title: 'No health data for 2024',
      lead: 'Nothing was recorded for the foundation in 2024.',
      reasons: [
        'The foundation may not have launched yet',
        'Its activity may have been recorded under a parent foundation',
        'A later year may have data to compare',
      ],
    });
  });
});

describe('HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS', () => {
  const sections: Record<string, readonly { key: string }[]> = {
    engagement: HEALTH_METRICS_ENGAGEMENT_SECTIONS,
    members: HEALTH_METRICS_MEMBERS_SECTIONS,
    'non-members': HEALTH_METRICS_NON_MEMBERS_SECTIONS,
    events: HEALTH_METRICS_EVENTS_SECTIONS,
    training: HEALTH_METRICS_TRAINING_SECTIONS,
  };
  const params: Record<string, readonly string[]> = {
    engagement: Object.values(HEALTH_METRICS_ENGAGEMENT_QUERY_PARAMS),
    members: Object.values(HEALTH_METRICS_MEMBERS_QUERY_PARAMS),
    'non-members': Object.values(HEALTH_METRICS_NON_MEMBERS_QUERY_PARAMS),
  };

  // No fragment opens the tab at the top; a named one must be a real section.
  it.each(Object.entries(HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS))('%s lands on a real tab (and section), clearing only that tab’s params', (_key, link) => {
    const [base, tab] = link.commands;
    const fragment = 'fragment' in link ? link.fragment : undefined;
    expect(base).toBe(HEALTH_METRICS_BASE_PATH);
    expect(HEALTH_METRICS_TABS.map((candidate) => candidate.route)).toContain(tab);
    if (fragment !== undefined) expect(sections[tab].map((section) => section.key)).toContain(fragment);
    for (const param of Object.keys(link.queryParams)) expect(params[tab] ?? []).toContain(param);
  });
});

describe('buildHealthMetricsOverviewOrgsView', () => {
  const split = { highCount: 64, mediumCount: 164, lowCount: 0, highPct: null, mediumPct: null, lowPct: null };
  const period: HealthMetricsOverviewParticipatingOrgsPeriod = {
    activeMembers: 2571,
    newMembers: 734,
    nonRenewals: 270,
    nonMembers: 4088,
    memberEngagement: split,
    nonMemberEngagement: { ...split, highCount: 1, mediumCount: 0, lowCount: 299 },
  };
  const orgs: HealthMetricsOverviewParticipatingOrgs = {
    measured: true,
    periods: everyPeriod(period, { COMPLETED_YEAR_2: { ...period, memberEngagement: null } }),
  };

  it('builds both halves with their KPIs, links and engagement rows', () => {
    const [members, nonMembers] = buildHealthMetricsOverviewOrgsView(orgs, 'YTD').halves;

    expect(members.kpis.map((kpi) => [kpi.label, kpi.value])).toEqual([
      ['Active members', '2,571'],
      ['New members', '734'],
    ]);
    expect(nonMembers.kpis.map((kpi) => [kpi.label, kpi.value])).toEqual([
      ['Non-members', '4,088'],
      ['Non-renewals', '270'],
    ]);
    expect(members.link.fragment).toBeUndefined();
    expect(nonMembers.link.commands[1]).toBe('non-members');
    expect(members.rows.map((row) => [row.label, row.countLabel, row.pctLabel])).toEqual([
      ['High', '64', '28%'],
      ['Medium', '164', '72%'],
      ['Low', '0', '0%'],
    ]);
    expect(nonMembers.rows[0].pctLabel).toBe('0.3%');
  });

  /** Each segment's start on the ring and its drawn length. */
  function spans(donut: { dashArray: string; dashOffset: string }[]): { start: number; length: number }[] {
    return donut.map((segment) => ({ start: Math.abs(Number(segment.dashOffset)), length: Number(segment.dashArray.split(' ')[0]) }));
  }

  /** Every segment ends at least 2px before the next one starts, and the last one ends before the ring closes. */
  function expectNoOverlap(drawn: { start: number; length: number }[]): void {
    drawn.forEach((span, index) => {
      const next = drawn[index + 1]?.start ?? 2 * Math.PI * 36;
      expect(span.start + span.length + 2).toBeLessThanOrEqual(next + 0.01);
    });
  }

  it('draws every level on the 36px ring, 2px short of the next, giving a zero share its own visible 1.5px sliver', () => {
    const { donut } = buildHealthMetricsOverviewOrgsView(orgs, 'YTD').halves[0];
    const shared = 2 * Math.PI * 36 - 3.5;
    const drawn = spans(donut);

    expect(donut.map((segment) => segment.key)).toEqual(['high', 'medium', 'low']);
    expect(drawn[0]).toEqual({ start: 0, length: Number(((64 / 228) * shared - 2).toFixed(2)) });
    expect(drawn[2].length).toBe(1.5);
    expectNoOverlap(drawn);
  });

  it('gives a tiny non-zero share a full sliver and gap, so the next segment never paints over it', () => {
    const tiny = { ...period, memberEngagement: { highCount: 1, mediumCount: 998, lowCount: 1, highPct: null, mediumPct: null, lowPct: null } };
    const drawn = spans(buildHealthMetricsOverviewOrgsView({ measured: true, periods: everyPeriod(tiny) }, 'YTD').halves[0].donut);

    expect(drawn.map((span) => span.length)).toEqual([1.5, expect.any(Number), 1.5]);
    expectNoOverlap(drawn);
  });

  it('leaves an unmeasured level off the ring', () => {
    const partial = { ...period, memberEngagement: { highCount: 100, mediumCount: null, lowCount: null, highPct: null, mediumPct: null, lowPct: null } };
    const { donut } = buildHealthMetricsOverviewOrgsView({ measured: true, periods: everyPeriod(partial) }, 'YTD').halves[0];

    expect(donut.map((segment) => segment.key)).toEqual(['high']);
  });

  it('reads a share under 1% to one decimal, never as 0%', () => {
    const tiny = { ...period, memberEngagement: { highCount: 7, mediumCount: 993, lowCount: 0, highPct: null, mediumPct: null, lowPct: null } };
    const [members] = buildHealthMetricsOverviewOrgsView({ measured: true, periods: everyPeriod(tiny) }, 'YTD').halves;

    expect(members.rows.map((row) => row.pctLabel)).toEqual(['0.7%', '99%', '0%']);
  });

  it('leaves the split unmeasured for a period the view does not model', () => {
    const half = buildHealthMetricsOverviewOrgsView(orgs, 'COMPLETED_YEAR_2').halves[0];

    expect(half.donut).toEqual([]);
    expect(half.rows.map((row) => row.countLabel)).toEqual(['—', '—', '—']);
  });

  it('is empty without a row or with no organizations at all', () => {
    expect(buildHealthMetricsOverviewOrgsView({ ...orgs, measured: false }, 'YTD').isEmpty).toBe(true);
    const none = { ...period, activeMembers: 0, newMembers: null, nonRenewals: 0, nonMembers: 0 };
    expect(buildHealthMetricsOverviewOrgsView({ measured: true, periods: everyPeriod(none) }, 'YTD').isEmpty).toBe(true);
    expect(buildHealthMetricsOverviewOrgsView(orgs, 'YTD').isEmpty).toBe(false);
  });
});

describe('buildHealthMetricsOverviewNpsView', () => {
  const period: HealthMetricsOverviewNpsPeriod = {
    npsScore: 80,
    scoreChangePp: 12,
    previousSurveyQuarter: 'Q4 2025',
    lastUpdatedQuarter: 'Q2 2026',
    recipientsCount: 22,
    responsesCount: 15,
    responseRatePct: 0.6818,
    promotersCount: 14,
    passivesCount: 1,
    detractorsCount: 0,
    noResponseCount: 7,
  };
  const nps: HealthMetricsOverviewNps = { periods: everyPeriod<HealthMetricsOverviewNpsPeriod | null>(period, { COMPLETED_YEAR_3: null }) };

  it('reads the survey, the change against the previous wave and the response split', () => {
    const view = buildHealthMetricsOverviewNpsView(nps, 'YTD');

    expect(view.meta).toEqual([
      { label: 'Latest NPS:', value: 'Q2 2026' },
      { label: 'Audience:', value: 'Board' },
      { label: 'Responses:', value: '15 of 22 (68%)' },
    ]);
    expect(view.scoreLabel).toBe('80');
    expect(view.delta).toEqual({ label: '12 pts vs Q4 2025', direction: 'up', good: true });
    expect(view.rows.map((row) => [row.label, row.range, row.countLabel, row.pctLabel])).toEqual([
      ['Promoters', '9–10', '14', '93%'],
      ['Passives', '7–8', '1', '7%'],
      ['Detractors', '0–6', '0', '0%'],
    ]);
    expect(view.noResponseLabel).toBe('7');
    expect(view.ariaLabel).toBe('Net Promoter Score 80 on a scale from -100 to 100');
  });

  it('lights only the band the score falls in, mixing the rest toward white, and points the needle at it', () => {
    const view = buildHealthMetricsOverviewNpsView(nps, 'YTD');

    expect(view.segments.map((segment) => [segment.key, segment.stroke])).toEqual([
      ['very-low', '#FFDDDE'],
      ['low', '#FFDDDE'],
      ['medium', '#FFF0C7'],
      ['high', '#00BC7D'],
    ]);
    expect(view.caps.map((cap) => [cap.key, cap.fill])).toEqual([
      ['start', '#FFDDDE'],
      ['end', '#00BC7D'],
    ]);
    expect(view.needle).not.toBeNull();
    expect(Number(view.needle?.x)).toBeGreaterThan(66);
  });

  it('draws a falling score as a red-arrow decline, without the comparison quarter when the view has none', () => {
    const fell = { periods: everyPeriod<HealthMetricsOverviewNpsPeriod | null>({ ...period, npsScore: -10, scoreChangePp: -1, previousSurveyQuarter: null }) };
    const view = buildHealthMetricsOverviewNpsView(fell, 'YTD');

    expect(view.delta).toEqual({ label: '1 pt', direction: 'down', good: false });
    expect(view.segments.find((segment) => segment.stroke === '#FF6467')?.key).toBe('low');
  });

  it('is empty for a period with no survey sent', () => {
    const view = buildHealthMetricsOverviewNpsView(nps, 'COMPLETED_YEAR_3');

    expect(view.isEmpty).toBe(true);
    expect(view.needle).toBeNull();
    expect(view.segments.map((segment) => segment.stroke)).toEqual(['#FFDDDE', '#FFDDDE', '#FFF0C7', '#C7F0E2']);
  });
});

describe('buildHealthMetricsOverviewChurnView', () => {
  const totals: HealthMetricsOverviewChurnTotals = {
    churnRatePct: 18.2,
    churnRatePctPriorYear: 19,
    churnRateChangePp: -0.8,
    membershipsLost: 282,
    membershipsLostPriorYear: 261,
    membershipsLostChangePct: 0.08,
    valueLostUsd: 1790000,
    valueLostUsdPriorYear: 2600000,
    valueLostChangePct: -0.31,
  };
  const churn: HealthMetricsOverviewChurn = {
    periods: everyPeriod({
      totals,
      tiers: [
        { tier: 'Platinum Membership', label: 'Platinum', churnRatePct: 8, membershipsLost: 1, valueLostUsd: 480000 },
        { tier: 'Gold Membership', label: 'Gold', churnRatePct: 0, membershipsLost: 0, valueLostUsd: 0 },
        { tier: 'Silver Membership', label: 'Silver', churnRatePct: 140, membershipsLost: 281, valueLostUsd: null },
      ],
    }),
  };

  it('compares each KPI with last year, where a fall is good news', () => {
    const { kpis } = buildHealthMetricsOverviewChurnView(churn, 'YTD');

    expect(kpis.map((kpi) => [kpi.label, kpi.value, kpi.delta, kpi.note])).toEqual([
      ['Churn rate', '18%', { label: '1 pt', direction: 'down', good: true }, '19% last year'],
      ['Value lost', '$1.8M', { label: '31%', direction: 'down', good: true }, '$2.6M last year'],
      ['Memberships lost', '282', { label: '8%', direction: 'up', good: false }, '261 last year'],
    ]);
  });

  it("leads with Diamond, Platinum, Gold and Silver, each with its icon, then the rest in the view's order", () => {
    const mixed: HealthMetricsOverviewChurn = {
      periods: everyPeriod({
        totals,
        tiers: [
          { tier: 'Associate', label: 'Associate', churnRatePct: 5, membershipsLost: 2, valueLostUsd: 0 },
          { tier: 'Gold Membership', label: 'Gold Membership', churnRatePct: 3, membershipsLost: 1, valueLostUsd: 100 },
          { tier: 'End User', label: 'End User Supporter', churnRatePct: 2, membershipsLost: 1, valueLostUsd: 0 },
          { tier: 'Diamond', label: 'Diamond', churnRatePct: 1, membershipsLost: 1, valueLostUsd: 900 },
        ],
      }),
    };
    const { tiers } = buildHealthMetricsOverviewChurnView(mixed, 'YTD');

    expect(tiers.map((tier) => [tier.label, tier.tier, tier.tierRank])).toEqual([
      ['Diamond', 'diamond', 4],
      ['Gold', 'gold', 3],
      ['Associate', null, 2],
      ['End User Supporter', null, 1],
    ]);
  });

  it('lists every tier, zero churn included, against the overall rate', () => {
    const view = buildHealthMetricsOverviewChurnView(churn, 'YTD');

    expect(view.tiers.map((tier) => [tier.label, tier.rateLabel, tier.rateWidthPct, tier.lostLabel, tier.valueLabel])).toEqual([
      ['Platinum', '8%', 8, '1', '$480K'],
      ['Gold', '0%', 0, '0', '$0'],
      ['Silver', '140%', 100, '281', '—'],
    ]);
    expect(view.overallPct).toBe(18.2);
    expect(view.overallLabel).toBe('Overall churn 18%');
  });

  it('is empty without totals or with nothing lost', () => {
    expect(buildHealthMetricsOverviewChurnView({ periods: everyPeriod({ totals: null, tiers: [] }) }, 'YTD').isEmpty).toBe(true);
    const nothing = { ...totals, churnRatePct: 0, membershipsLost: 0 };
    expect(buildHealthMetricsOverviewChurnView({ periods: everyPeriod({ totals: nothing, tiers: [] }) }, 'YTD').isEmpty).toBe(true);
  });
});

describe('buildHealthMetricsOverviewBalanceView', () => {
  const figures: HealthMetricsOverviewBalancePeriod = {
    outstandingUsd: 1105250,
    overdueMembers: 20,
    highRiskUsd: 1083250,
    highRiskMembers: 18,
    highRiskSharePct: 0.98,
    mediumRiskUsd: 22000,
    mediumRiskMembers: 2,
    mediumRiskSharePct: 0.02,
  };

  /** `ytd` in the year to date; every past year holds `past`. */
  function balance(
    ytd: Partial<HealthMetricsOverviewBalancePeriod> = {},
    past: Partial<HealthMetricsOverviewBalancePeriod> = {}
  ): HealthMetricsOverviewOutstandingBalance {
    const year = { ...figures, ...past };
    return { measured: true, periods: { YTD: { ...figures, ...ytd }, COMPLETED_YEAR: year, COMPLETED_YEAR_2: year, COMPLETED_YEAR_3: year } };
  }

  it('reads the total, the members at risk and each band', () => {
    const view = buildHealthMetricsOverviewBalanceView(balance(), 'YTD');

    expect([view.totalLabel, view.overdueMembersLabel, view.atRiskLabel, view.showAtRisk]).toEqual(['$1,105,250', '20', '18 members', true]);
    expect(view.rows.map((row) => [row.label, row.daysLabel, row.widthPct, row.membersLabel, row.amountLabel])).toEqual([
      ['High risk', '90+ days', 98, '18', '$1,083,250'],
      ['Medium risk', '60–89 days', 2, '2', '$22,000'],
    ]);
  });

  it('follows the selected period', () => {
    const view = buildHealthMetricsOverviewBalanceView(balance({}, { outstandingUsd: 4000, overdueMembers: 2 }), 'COMPLETED_YEAR_2');

    expect([view.totalLabel, view.overdueMembersLabel]).toEqual(['$4,000', '2']);
  });

  it('splits the bar by amount when the view has no shares', () => {
    const view = buildHealthMetricsOverviewBalanceView(
      balance({ highRiskUsd: 300, mediumRiskUsd: 100, highRiskSharePct: null, mediumRiskSharePct: null, highRiskMembers: 1 }),
      'YTD'
    );

    expect(view.rows.map((row) => row.widthPct)).toEqual([75, 25]);
    expect(view.atRiskLabel).toBe('1 member');
  });

  it('hides the at-risk tag when the period has no high-risk members, measured or not', () => {
    expect(buildHealthMetricsOverviewBalanceView(balance({ highRiskMembers: 0 }), 'YTD').showAtRisk).toBe(false);
    expect(buildHealthMetricsOverviewBalanceView(balance({ highRiskMembers: null }), 'YTD').showAtRisk).toBe(false);
  });

  it('is empty when nothing is overdue, and paid in full only for a measured zero', () => {
    const paid = buildHealthMetricsOverviewBalanceView(balance({}, { outstandingUsd: 0 }), 'COMPLETED_YEAR');
    const unmeasured = buildHealthMetricsOverviewBalanceView({ ...balance(), measured: false }, 'YTD');
    const blank = buildHealthMetricsOverviewBalanceView(balance({ outstandingUsd: null }), 'YTD');

    expect([paid.isEmpty, paid.isPaidInFull]).toEqual([true, true]);
    expect([unmeasured.isEmpty, unmeasured.isPaidInFull]).toEqual([true, false]);
    expect([blank.isEmpty, blank.isPaidInFull]).toEqual([true, false]);
    expect(buildHealthMetricsOverviewBalanceView(balance(), 'YTD').isPaidInFull).toBe(false);
  });
});

describe('buildHealthMetricsOverviewEventsView', () => {
  function event(overrides: Partial<HealthMetricsOverviewEvent>): HealthMetricsOverviewEvent {
    return {
      eventId: 'e1',
      eventName: 'Acme Summit',
      startDate: '2026-12-08',
      endDate: '2026-12-10',
      city: 'Springfield',
      registrations: 328,
      registrationsGoal: 1000,
      // The average short of the goal, the high reaching it: At risk.
      forecastAvg: 900,
      forecastHigh: 1100,
      proposalsCompScore: null,
      acceptedTalks: 0,
      totalProposals: 185,
      cfpStatus: 'Review Complete',
      registrationRevenueUsd: null,
      ranges: [],
      ...overrides,
    };
  }

  const changes = { registrations: null, attendees: null, organizations: null, speakers: null, countries: null, events: -0.24, showUpRatePts: null };
  const glance: HealthMetricsEventsAtAGlance = {
    periods: (['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3'] as const).map((range) => ({
      range,
      registrations: null,
      attendees: null,
      organizations: null,
      speakers: null,
      countries: null,
      events: 20,
      pastEvents: 20,
      showUpRate: null,
      changes: range === 'COMPLETED_YEAR_2' ? null : changes,
    })),
    upcomingEvents: 2,
    upcomingEventsAnyYear: 2,
    hasEvents: true,
  };
  const sponsorship: HealthMetricsEventsSponsorship = {
    periods: (['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3'] as const).map((range) => ({
      range,
      revenueUsd: 3000000,
      goalUsd: range === 'COMPLETED_YEAR_2' ? null : 3500000,
      tierPackages: null,
      addOns: null,
      progressToGoal: range === 'YTD' ? 0.857 : null,
      changes: null,
      tiers: [],
    })),
  };
  const events: HealthMetricsOverviewEvents = {
    upcoming: [
      event({}),
      event({
        eventId: 'e2',
        registrationsGoal: null,
        forecastAvg: null,
        forecastHigh: null,
        totalProposals: 0,
        cfpStatus: 'In Review',
        endDate: null,
        startDate: '2026-12-15',
      }),
      event({ eventId: 'e3', forecastAvg: 1200, forecastHigh: 1400, totalProposals: 0, cfpStatus: 'No CFPs Received' }),
    ],
    past: [
      event({ eventId: 'p1', registrations: 900, registrationsGoal: 800, acceptedTalks: 64, totalProposals: 310, ranges: ['COMPLETED_YEAR'] }),
      event({ eventId: 'p2', registrations: 850, ranges: ['COMPLETED_YEAR'] }),
      event({ eventId: 'p4', registrations: 200, registrationsGoal: null, ranges: ['COMPLETED_YEAR'] }),
      event({ eventId: 'p3', ranges: ['COMPLETED_YEAR_2'] }),
    ],
    truncated: false,
  };

  it('splits the total into held and upcoming events, with the change in every period', () => {
    const view = buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'YTD', BEFORE_EVENTS);

    expect(view.total).toEqual({
      value: '22',
      delta: { label: '24% vs last year', direction: 'down', good: false },
      pastLabel: '20',
      upcomingLabel: '2',
      pastPct: expect.closeTo(90.9, 1),
      upcomingPct: expect.closeTo(9.1, 1),
    });
    expect(view.listTitle).toBe('Upcoming events');
    expect(view.listInfo).toBe(
      'Events that haven’t ended yet and are open for registrations.\n\nNext year’s events are listed but don’t count toward this year’s totals.\n\n(Source: Salesforce)'
    );
    expect(view.rows.map((row) => [row.eventId, row.isPast])).toEqual([
      ['e1', false],
      ['e2', false],
      ['e3', false],
    ]);
  });

  it("colors an upcoming event's registrations bar by its pace, with a neutral outlined bar and no status without a goal", () => {
    const [atRisk, noGoal, onTrack] = buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'YTD', BEFORE_EVENTS).rows;

    expect(atRisk.meta).toBe('Springfield · Dec 8–10, 2026');
    expect(atRisk.registrations).toEqual({
      countLabel: '328',
      sideLabel: 'Goal:',
      sideValue: '1,000',
      widthPct: expect.closeTo(32.8, 5),
      barClass: 'bg-amber-400',
      neutral: false,
      statusLabel: 'At risk',
      gauge: { tone: 'level', level: 'mid', empty: false, unmeasured: false },
      compactValue: '328 (Goal: 1,000)',
      lineClass: 'border-l-amber-400',
    });
    expect(noGoal.registrations).toEqual({
      countLabel: '328',
      sideLabel: 'No goal set',
      sideValue: '',
      widthPct: 0,
      barClass: '',
      neutral: true,
      statusLabel: null,
      gauge: { tone: 'accent', level: null, empty: true, unmeasured: false },
      compactValue: '328 (No goal set)',
      lineClass: 'border-l-gray-200',
    });
    expect(onTrack.registrations).toMatchObject({
      barClass: 'bg-emerald-500',
      statusLabel: 'On track',
      gauge: { level: 'high' },
      lineClass: 'border-l-emerald-500',
    });
  });

  it('reads an upcoming event whose high forecast misses its goal as Action required', () => {
    const behind = { ...events, upcoming: [event({ forecastAvg: 700, forecastHigh: 950 })] };

    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, behind, 'YTD', BEFORE_EVENTS).rows[0].registrations).toMatchObject({
      barClass: 'bg-red-400',
      statusLabel: 'Action required',
      gauge: { tone: 'level', level: 'low' },
      lineClass: 'border-l-red-400',
    });
  });

  it('keeps an upcoming forecast status when the count is unknown, with the progress left unmeasured', () => {
    const uncounted = {
      ...events,
      upcoming: [event({ registrations: null }), event({ eventId: 'e2', registrations: null, forecastAvg: null, forecastHigh: null })],
    };
    const view = buildHealthMetricsOverviewEventsView(glance, sponsorship, uncounted, 'YTD', BEFORE_EVENTS);

    expect(view.rows[0].registrations).toMatchObject({
      widthPct: 0,
      barClass: 'bg-gray-300',
      statusLabel: 'At risk',
      gauge: { tone: 'level', level: 'mid', unmeasured: true },
      lineClass: 'border-l-amber-400',
    });
    expect(view.rows[1].registrations).toMatchObject({ statusLabel: 'No forecast', gauge: { tone: 'muted', unmeasured: true } });
    expect(view.legend.map((item) => item.label)).toContain('No forecast');
  });

  it('reads an upcoming event with a goal but no forecast yet as No forecast, grey, and adds it to the legend', () => {
    const unforecast = { ...events, upcoming: [event({ forecastAvg: null, forecastHigh: null })] };
    const view = buildHealthMetricsOverviewEventsView(glance, sponsorship, unforecast, 'YTD', BEFORE_EVENTS);

    expect(view.rows[0].registrations).toMatchObject({
      barClass: 'bg-gray-400',
      statusLabel: 'No forecast',
      gauge: { tone: 'muted', level: null },
      // No verdict, so the stacked list's line stays grey whatever the progress.
      lineClass: 'border-l-gray-200',
    });
    expect(view.legend.map((item) => item.label)).toEqual(['On track', 'At risk', 'Action required', 'No forecast']);
  });

  it('shows accepted speaking proposals against those received, or the call for proposals stage without any', () => {
    const [withProposals, inReview, none] = buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'YTD', BEFORE_EVENTS).rows;

    expect(withProposals.talks).toEqual({
      hasProposals: true,
      countLabel: '0',
      sideLabel: 'Received:',
      sideValue: '185',
      widthPct: 0,
      barClass: 'bg-blue-500',
      statusLabel: null,
      neutral: false,
      gauge: { tone: 'accent', level: null, empty: false, unmeasured: false },
      note: 'N/A',
      compactValue: '0 (Received: 185)',
      // With no proposals rating, the bar stays blue and the line grey.
      lineClass: 'border-l-gray-200',
    });
    expect(inReview.talks).toMatchObject({ hasProposals: false, note: 'CFP In Review', compactValue: 'CFP In Review', lineClass: 'border-l-gray-200' });
    expect(none.talks.note).toBe('N/A');
  });

  it("colours an upcoming event's proposals by their rating, as registrations are by theirs", () => {
    const rated = (proposalsCompScore: string | null) =>
      buildHealthMetricsOverviewEventsView(
        glance,
        sponsorship,
        { ...events, upcoming: [event({ proposalsCompScore, acceptedTalks: 40 })] },
        'YTD',
        BEFORE_EVENTS
      ).rows[0].talks;

    expect([rated('high'), rated('medium'), rated('low')].map((talks) => [talks.barClass, talks.statusLabel, talks.gauge.level, talks.lineClass])).toEqual([
      ['bg-emerald-500', 'On track', 'high', 'border-l-emerald-500'],
      ['bg-amber-400', 'At risk', 'mid', 'border-l-amber-400'],
      ['bg-red-400', 'Action required', 'low', 'border-l-red-400'],
    ]);
    expect(rated(null)).toMatchObject({ barClass: 'bg-blue-500', statusLabel: null, lineClass: 'border-l-gray-200' });
  });

  it("lists a past year's events, colored by their share of the goal, with green submitted proposals", () => {
    const view = buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'COMPLETED_YEAR', BEFORE_EVENTS);

    expect(view.listTitle).toBe('Past events');
    expect(view.listInfo).toContain('selected time period');
    expect(view.total).toMatchObject({ value: '20', pastLabel: '20', upcomingLabel: '0', pastPct: 100, upcomingPct: 0 });
    expect(view.rows.map((row) => [row.eventId, row.isPast, row.registrations.sideLabel, row.registrations.sideValue, row.registrations.barClass])).toEqual([
      ['p1', true, 'Goal:', '800', 'bg-emerald-500'],
      ['p2', true, 'Goal:', '1,000', 'bg-amber-400'],
      ['p4', true, 'No goal set', '', ''],
    ]);
    expect(view.rows[0].talks).toMatchObject({
      countLabel: '64',
      sideLabel: 'Received:',
      sideValue: '310',
      barClass: 'bg-emerald-500',
      lineClass: 'border-l-emerald-500',
    });
  });

  it("reads a past event's registrations against its goal at 100% and 85%, in the outcome's words", () => {
    const status = (registrations: number) =>
      buildHealthMetricsOverviewEventsView(
        glance,
        sponsorship,
        { ...events, past: [event({ registrations, ranges: ['COMPLETED_YEAR'] })] },
        'COMPLETED_YEAR',
        BEFORE_EVENTS
      ).rows[0].registrations;

    expect([1000, 999, 850, 849].map((registrations) => [registrations, status(registrations).barClass, status(registrations).statusLabel])).toEqual([
      [1000, 'bg-emerald-500', 'Goal reached'],
      [999, 'bg-amber-400', 'Just missed'],
      [850, 'bg-amber-400', 'Just missed'],
      [849, 'bg-red-400', 'Goal missed'],
    ]);
    expect(status(849).lineClass).toBe('border-l-red-400');
  });

  it("labels the legend with the upcoming statuses this year and the outcome's words in a past year", () => {
    const labels = (range: 'YTD' | 'COMPLETED_YEAR') =>
      buildHealthMetricsOverviewEventsView(glance, sponsorship, events, range, BEFORE_EVENTS).legend.map((item) => item.label);

    expect(labels('YTD')).toEqual(['On track', 'At risk', 'Action required']);
    expect(labels('COMPLETED_YEAR')).toEqual(['Goal reached', 'Just missed', 'Goal missed']);
  });

  it('leaves a past event with no registration count grey and without a status, never missed', () => {
    const unmeasured = { ...events, past: [event({ registrations: null, ranges: ['COMPLETED_YEAR'] })] };

    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, unmeasured, 'COMPLETED_YEAR', BEFORE_EVENTS).rows[0].registrations).toEqual({
      countLabel: '—',
      sideLabel: 'Goal:',
      sideValue: '1,000',
      widthPct: 0,
      barClass: 'bg-gray-300',
      neutral: false,
      statusLabel: null,
      gauge: { tone: 'accent', level: null, empty: false, unmeasured: true },
      compactValue: '— (Goal: 1,000)',
      lineClass: 'border-l-gray-200',
    });
  });

  it("tracks sponsorship against the period's goal, computing progress where the view has none", () => {
    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'YTD', BEFORE_EVENTS).sponsorship).toEqual({
      valueLabel: '$3M',
      hasGoal: true,
      goalLabel: '$3.5M',
      widthPct: 85.7,
      barClass: 'bg-blue-500',
      progressLabel: '86% reached · $500K to goal',
    });
    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'COMPLETED_YEAR', BEFORE_EVENTS).sponsorship.widthPct).toBeCloseTo(85.71, 1);
    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'COMPLETED_YEAR_2', BEFORE_EVENTS).sponsorship).toMatchObject({
      hasGoal: false,
      progressLabel: 'No goal set',
    });
  });

  it('turns the sponsorship bar green once the goal is reached', () => {
    const reached = { periods: sponsorship.periods.map((period) => ({ ...period, revenueUsd: 4000000, progressToGoal: null })) };

    expect(buildHealthMetricsOverviewEventsView(glance, reached, events, 'YTD', BEFORE_EVENTS).sponsorship).toMatchObject({
      barClass: 'bg-emerald-500',
      widthPct: 100,
    });
  });

  it('leaves the change out for a period the view does not compare', () => {
    expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'COMPLETED_YEAR_2', BEFORE_EVENTS).total.delta).toBeNull();
  });

  it('is empty with no events, no list and no sponsorship', () => {
    const quiet = { ...glance, upcomingEvents: 0, periods: glance.periods.map((period) => ({ ...period, pastEvents: 0 })) };
    const unsold = { periods: sponsorship.periods.map((period) => ({ ...period, revenueUsd: null })) };

    expect(buildHealthMetricsOverviewEventsView(quiet, unsold, { upcoming: [], past: [], truncated: false }, 'YTD', BEFORE_EVENTS).isEmpty).toBe(true);
  });

  describe("with next year's events", () => {
    const later = (eventId: string, startDate: string) => event({ eventId, startDate, endDate: startDate });
    const listed = { upcoming: [later('this', '2026-12-30'), later('next', '2027-03-10'), later('after', '2028-05-01')], past: [], truncated: false };

    it.each([
      [2, 9, '9 (includes 7 next year)'],
      [2, 2, '2'],
      [2, null, '2'],
      [null, 9, '9'],
    ])('counts this year\'s %s and %s in any year as "%s"', (thisYear, anyYear, label) => {
      const counts = { ...glance, upcomingEvents: thisYear, upcomingEventsAnyYear: anyYear };

      expect(buildHealthMetricsOverviewEventsView(counts, sponsorship, events, 'YTD', BEFORE_EVENTS).total.upcomingLabel).toBe(label);
    });

    it('keeps Total events and its bar to this year, whatever next year holds', () => {
      const { total } = buildHealthMetricsOverviewEventsView({ ...glance, upcomingEventsAnyYear: 9 }, sponsorship, events, 'YTD', BEFORE_EVENTS);
      const thisYearOnly = buildHealthMetricsOverviewEventsView(glance, sponsorship, events, 'YTD', BEFORE_EVENTS).total;

      expect([total.value, total.pastPct, total.upcomingPct]).toEqual([thisYearOnly.value, thisYearOnly.pastPct, thisYearOnly.upcomingPct]);
    });

    it('reads no upcoming split for a completed year', () => {
      const counts = { ...glance, upcomingEventsAnyYear: 9 };

      expect(buildHealthMetricsOverviewEventsView(counts, sponsorship, events, 'COMPLETED_YEAR', BEFORE_EVENTS).total.upcomingLabel).toBe('0');
    });

    it('badges an event starting next calendar year "Next year" and a later one with its year, on the reader\'s date', () => {
      const badges = (today: string) => buildHealthMetricsOverviewEventsView(glance, sponsorship, listed, 'YTD', today).rows.map((row) => row.yearBadge);

      expect(badges('2026-12-28')).toEqual([null, 'Next year', '2028']);
      expect(badges('2027-01-02')).toEqual([null, null, 'Next year']);
    });

    it('shows no badge for a start date with no readable year', () => {
      const unreadable = { upcoming: [later('odd', 'TBD')], past: [], truncated: false };

      expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, unreadable, 'YTD', '2026-12-28').rows[0].yearBadge).toBeNull();
    });

    it('never badges a past event', () => {
      const past = { upcoming: [], past: [{ ...later('held', '2027-03-10'), ranges: ['COMPLETED_YEAR' as const] }], truncated: false };

      expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, past, 'COMPLETED_YEAR', '2026-12-28').rows[0].yearBadge).toBeNull();
    });

    it('opens a held event with no registration data on Snapshot, and every other row on its trend', () => {
      const held = (eventId: string, registrations: number | null) => ({ ...later(eventId, '2025-03-10'), registrations, ranges: ['COMPLETED_YEAR' as const] });
      const listed = { upcoming: [], past: [held('none', 0), held('unmeasured', null), held('counted', 12)], truncated: false };
      const tabs = buildHealthMetricsOverviewEventsView(glance, sponsorship, listed, 'COMPLETED_YEAR', '2026-12-28').rows.map((row) => [
        row.eventId,
        row.openTab,
      ]);

      expect(tabs).toEqual([
        ['none', 'snapshot'],
        ['unmeasured', 'snapshot'],
        ['counted', 'trend'],
      ]);
      // An upcoming event with no registrations yet still has its forecast to show.
      const upcoming = { upcoming: [{ ...later('new', '2027-03-10'), registrations: 0 }], past: [], truncated: false };
      expect(buildHealthMetricsOverviewEventsView(glance, sponsorship, upcoming, 'YTD', '2026-12-28').rows[0].openTab).toBe('trend');
    });
  });

  describe('with a started event', () => {
    const started = event({ eventId: 'live', registrations: 400, registrationsGoal: 1000, forecastAvg: null, forecastHigh: null });
    const rowOn = (today: string, upcoming: HealthMetricsOverviewEvent = started) =>
      buildHealthMetricsOverviewEventsView(glance, sponsorship, { upcoming: [upcoming], past: [], truncated: false }, 'YTD', today);

    it('reads its registrations against the goal from its start day, where an upcoming one reads its forecast', () => {
      expect(rowOn('2026-12-07').rows[0].registrations.statusLabel).toBe('No forecast');
      expect(rowOn('2026-12-08').rows[0].registrations).toMatchObject({ statusLabel: 'Action required', widthPct: 40 });
      expect(rowOn('2026-12-10', { ...started, registrations: 900 }).rows[0].registrations.statusLabel).toBe('At risk');
    });

    it('leaves No forecast out of the legend once the event has started', () => {
      expect(rowOn('2026-12-07').legend.map((item) => item.label)).toContain('No forecast');
      expect(rowOn('2026-12-09').legend.map((item) => item.label)).not.toContain('No forecast');
    });
  });
});

describe('buildHealthMetricsOverviewEventMeta', () => {
  it.each([
    [{ city: 'Yokohama', startDate: '2026-12-15', endDate: '2026-12-15' }, 'Yokohama · Dec 15, 2026'],
    [{ city: null, startDate: '2026-11-30', endDate: '2026-12-02' }, 'Nov 30 – Dec 2, 2026'],
    [{ city: 'Napa', startDate: '2026-12-30', endDate: '2027-01-02' }, 'Napa · Dec 30, 2026 – Jan 2, 2027'],
    [{ city: 'Napa', startDate: null, endDate: null }, 'Napa'],
  ])('formats %o as %s', (event, expected) => {
    expect(buildHealthMetricsOverviewEventMeta(event)).toBe(expected);
  });
});

describe('buildHealthMetricsOverviewTrendMeta', () => {
  it.each([
    [{ city: 'Yokohama', startDate: '2026-12-15', endDate: '2026-12-17' }, 'Yokohama · Starts Dec 15, 2026'],
    [{ city: null, startDate: '2026-11-30', endDate: null }, 'Starts Nov 30, 2026'],
    [{ city: 'Napa', startDate: null, endDate: null }, 'Napa'],
  ])('formats %o as %s', (event, expected) => {
    expect(buildHealthMetricsOverviewTrendMeta(event)).toBe(expected);
  });
});

describe('buildHealthMetricsOverviewTrendMeta for a started event', () => {
  it('shows the place and the dates the event runs, as the list does', () => {
    const event = { city: 'Yokohama', startDate: '2026-12-15', endDate: '2026-12-17' };

    expect(buildHealthMetricsOverviewTrendMeta(event, 'in-progress')).toBe('Yokohama · Dec 15–17, 2026');
    expect(buildHealthMetricsOverviewTrendMeta(event, 'last-day')).toBe('Yokohama · Dec 15–17, 2026');
    expect(buildHealthMetricsOverviewTrendMeta(event)).toBe('Yokohama · Starts Dec 15, 2026');
  });
});

describe('buildHealthMetricsOverviewTrainingView', () => {
  const period: HealthMetricsTrainingEnrollmentPeriod = {
    totals: { enrollments: 131497, certifications: 0, revenueUsd: 4340000 },
    change: null,
    byType: [
      { deliveryType: 'Instructor Led', isListed: true, isListedRevenue: true, enrollments: 337, revenueUsd: 1180000 },
      { deliveryType: 'E-Learning', isListed: true, isListedRevenue: true, enrollments: 112750, revenueUsd: 1640000 },
      { deliveryType: 'Bundle', isListed: false, isListedRevenue: true, enrollments: 0, revenueUsd: 210000 },
      { deliveryType: 'MicroCourse', isListed: false, isListedRevenue: false, enrollments: 18410, revenueUsd: 0 },
    ],
  };
  const enrollment: HealthMetricsTrainingEnrollment = {
    measured: true,
    periods: everyPeriod(period),
    trend: [],
    goals: everyPeriod<HealthMetricsTrainingEnrollmentGoals>({ enrollments: 150000, revenueUsd: 5000000, enrollmentsProgress: null, revenueProgress: null }),
  };

  it('ranks the listed enrollment programs against the largest one', () => {
    const view = buildHealthMetricsOverviewTrainingView(enrollment, 'YTD', 'enrollments');

    expect([view.totalLabel, view.metricLabel, view.goalLabel]).toEqual(['131.5K', 'Enrollments', '88% of 150K goal']);
    expect(view.items.map((item) => [item.label, item.valueLabel, item.shareLabel])).toEqual([
      ['eLearning', '112.8K', '86%'],
      ['Instructor-led', '337', '0.3%'],
    ]);
    expect(view.items[0].widthPct).toBe(100);
    expect(view.items[1].widthPct).toBe(1);
    expect(view.progressPath).not.toBe('');
  });

  it("prefers the view's progress over the plain share of the goal", () => {
    const modelled = { ...enrollment, goals: { ...enrollment.goals, YTD: { ...enrollment.goals.YTD, enrollmentsProgress: 1 } } };

    expect(buildHealthMetricsOverviewTrainingView(modelled, 'YTD', 'enrollments').goalLabel).toBe('100% of 150K goal');
  });

  it('adds Bundle on the revenue view', () => {
    const view = buildHealthMetricsOverviewTrainingView(enrollment, 'YTD', 'revenue');

    expect(view.totalLabel).toBe('$4.3M');
    expect(view.items.map((item) => item.key)).toEqual(['E-Learning', 'Instructor Led', 'Bundle']);
    expect(view.goalLabel).toBe('87% of $5M goal');
  });

  it('shows a program with no figure as unmeasured, last and without a bar', () => {
    const missing = { ...period, byType: period.byType.map((type) => (type.deliveryType === 'Instructor Led' ? { ...type, revenueUsd: null } : type)) };
    const view = buildHealthMetricsOverviewTrainingView({ ...enrollment, periods: everyPeriod(missing) }, 'YTD', 'revenue');

    expect(view.items.map((item) => [item.key, item.valueLabel, item.shareLabel, item.widthPct])).toEqual([
      ['E-Learning', '$1.6M', '38%', 100],
      ['Bundle', '$210K', '5%', expect.closeTo(12.8, 1)],
      ['Instructor Led', '—', '—', 0],
    ]);
  });

  it("reads a past year's own goal and progress", () => {
    const pastGoal = { enrollments: 120000, revenueUsd: null, enrollmentsProgress: 1.0, revenueProgress: null };
    const view = buildHealthMetricsOverviewTrainingView(
      { ...enrollment, goals: { ...enrollment.goals, COMPLETED_YEAR: pastGoal } },
      'COMPLETED_YEAR',
      'enrollments'
    );

    expect(view.goalLabel).toBe('100% of 120K goal');
    expect(view.noGoal).toBe(false);
    expect(view.progressPath).not.toBe('');
    expect(view.ariaLabel).toBe('Enrollments 131.5K of 120K goal');
  });

  it('says no goal is set for any period whose measure has none', () => {
    const view = buildHealthMetricsOverviewTrainingView(
      { ...enrollment, goals: { ...enrollment.goals, YTD: { ...enrollment.goals.YTD, revenueUsd: null } } },
      'YTD',
      'revenue'
    );
    const past = buildHealthMetricsOverviewTrainingView(
      { ...enrollment, goals: { ...enrollment.goals, COMPLETED_YEAR_2: HEALTH_METRICS_TRAINING_ENROLLMENT_UNMEASURED.goals.COMPLETED_YEAR_2 } },
      'COMPLETED_YEAR_2',
      'enrollments'
    );

    expect(view.goalLabel).toBe('No goal set');
    expect(view.noGoal).toBe(true);
    expect(view.progressPath).toBe('');
    expect(view.ariaLabel).toBe('Revenue $4.3M, no goal set');
    expect([past.goalLabel, past.noGoal, past.progressPath]).toEqual(['No goal set', true, '']);
    expect(buildHealthMetricsOverviewTrainingView(enrollment, 'YTD', 'enrollments').noGoal).toBe(false);
  });

  it('is empty with neither enrollments nor revenue', () => {
    const none = { ...enrollment, periods: everyPeriod({ ...period, totals: { enrollments: 0, certifications: 0, revenueUsd: null } }) };
    expect(buildHealthMetricsOverviewTrainingView(none, 'YTD', 'enrollments').isEmpty).toBe(true);
  });
});

describe('buildHealthMetricsOverviewCodeView', () => {
  const code: HealthMetricsOverviewCode = {
    measured: true,
    periods: everyPeriod({ contributors: 12600, newContributors: 6600 }),
    committers: 41735,
    maintainers: 4982,
    reviewers: 9529,
  };

  it('reads contributors and splits the all-time roles by share', () => {
    const view = buildHealthMetricsOverviewCodeView(code, 'YTD');

    expect(view.kpis.map((kpi) => [kpi.label, kpi.value])).toEqual([
      ['Total contributors', '12.6K'],
      ['New contributors', '6.6K'],
    ]);
    expect(view.roles.map((role) => [role.label, role.valueLabel])).toEqual([
      ['Committers', '41,735'],
      ['Maintainers', '4,982'],
      ['Reviewers', '9,529'],
    ]);
    expect(view.roles.reduce((sum, role) => sum + role.widthPct, 0)).toBeCloseTo(100, 5);
  });

  it('is empty without contributors or roles', () => {
    expect(buildHealthMetricsOverviewCodeView({ ...code, measured: false }, 'YTD').isEmpty).toBe(true);
    const none = { ...code, periods: everyPeriod({ contributors: 0, newContributors: 0 }), committers: null, maintainers: 0, reviewers: null };
    expect(buildHealthMetricsOverviewCodeView(none, 'YTD').isEmpty).toBe(true);
  });
});

describe('buildHealthMetricsOverviewNewsletterView', () => {
  const year = new Date().getFullYear();
  const period: HealthMetricsOverviewNewsletterPeriod = {
    subscribers: 1458,
    subscribersGrowth: 0.39,
    growthBaselineDate: `${year}-01-05`,
    newslettersSent: 10,
    avgOpenRate: 0.43,
    avgClickToOpenRate: 0.09,
    highEngagement: 175,
    mediumEngagement: 496,
    lowEngagement: 787,
    highEngagementShare: 0.12,
    mediumEngagementShare: 0.34,
    lowEngagementShare: 0.54,
    newslettersConsidered: 10,
    mostEngagingName: 'Monthly: Protocol ships',
    mostEngagingClickToOpenRate: 0.12,
  };
  const send = (key: string, sentDate: string, openRate: number | null, clickRate: number | null) => ({
    key,
    name: `Newsletter ${key}`,
    sentDate,
    openRate,
    clickRate,
  });
  const newsletters: HealthMetricsOverviewNewsletters = {
    measured: true,
    periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>(period),
    // Latest first, as the read returns them.
    newsletters: [
      send('n4', `${year}-09-21`, 0.5, 0.06),
      send('n3', `${year}-08-24`, 0.4, null),
      send('n2', `${year}-08-03`, 0.3, 0.03),
      send('unrated', `${year}-07-30`, null, null),
      send('old', `${year - 1}-12-01`, 0.6, 0.2),
    ],
  };

  it('reads the period summary into the KPI strip, with growth since the baseline month', () => {
    const view = buildHealthMetricsOverviewNewsletterView(newsletters, 'YTD');

    expect(view.isEmpty).toBe(false);
    expect(view.kpis.map((kpi) => [kpi.label, kpi.value])).toEqual([
      ['Subscribers', '1,458'],
      ['Newsletters sent', '10'],
      ['Avg. open rate', '43%'],
      ['Avg. click-to-open rate', '9%'],
    ]);
    expect(view.kpis[0]?.delta).toEqual({ label: '39%', direction: 'up', good: true, suffix: ' since Jan' });
    expect(view.engagementBasis).toBe('Based on opens and clicks across the last 10 newsletters');
    expect(view.mostEngaging).toEqual({ name: 'Monthly: Protocol ships', rateLabel: '12% click-to-open' });
  });

  it('charts the period’s newsletters oldest first, evenly spaced, with the view’s open and click rates', () => {
    const chart = buildHealthMetricsOverviewNewsletterView(newsletters, 'YTD').chart;

    expect(chart?.points.map((point) => point.key)).toEqual(['n2', 'n3', 'n4']);
    expect(chart?.points.map((point) => point.xPct)).toEqual(['0.00', '50.00', '100.00']);
    // Each newsletter owns an equal share of the plot to hover, and the latest one's points are larger.
    // The end columns stop at the plot's edges, so they never cover the panel beside the chart; the points stay put.
    expect(chart?.points.map((point) => [point.columnLeftPct, point.columnWidthPct, point.pointOffsetPct])).toEqual([
      ['0.00', '16.67', '0.00'],
      ['33.33', '33.33', '50.00'],
      ['83.33', '16.67', '100.00'],
    ]);
    expect(chart?.points.map((point) => point.latest)).toEqual([false, false, true]);
    // The scale stays 0–60% while every rate is lower.
    expect(chart?.points.map((point) => point.openYPct)).toEqual(['50.00', '33.33', '16.67']);
    expect(chart?.points[0]?.clickYPct).toBe('95.00');
    expect(chart?.points[1]?.clickYPct).toBe('');
    expect(chart?.points[2]?.tip).toEqual({
      title: `Newsletter n4 · Sep 21, ${year}`,
      rows: [
        { label: 'Open rate', value: '50%', color: lfxColors.blue[500], separated: false, inline: true },
        { label: 'Click rate', value: '6%', color: '#AD46FF', separated: false, inline: true },
      ],
    });
    expect(chart?.points[1]?.tip.rows[1]?.value).toBe('—');
    // A click rate under 1% is not rounded down to 0%.
    expect(chart?.points[0]?.tip.rows[1]?.value).toBe('3%');
    const faint = { ...newsletters, newsletters: [send('n1', `${year}-03-02`, 0.3, 0.004)] };
    expect(buildHealthMetricsOverviewNewsletterView(faint, 'YTD').chart?.points[0]?.tip.rows[1]?.value).toBe('0.4%');
    expect(chart?.points[1]?.ariaLabel).toBe(`Newsletter n3, Aug 24, ${year}: open rate 40%, click rate —`);
    expect(chart?.ticks).toEqual([
      { label: 'Aug', xPct: '0.00' },
      { label: 'Aug', xPct: '50.00' },
      { label: 'Sep', xPct: '100.00' },
    ]);
    expect(chart?.monthTicks).toEqual([
      { label: 'Aug', xPct: '0.00' },
      { label: 'Sep', xPct: '100.00' },
    ]);
    // The click line skips the newsletter without a click rate rather than drawing it at zero.
    expect(chart?.clickPath.split('L')).toHaveLength(2);
    expect(chart?.openAreaPath.endsWith('L600.0 200 L0.0 200 Z')).toBe(true);
  });

  it('grows the scale past 60% for a click rate above it too, so neither line is clipped', () => {
    const clicky = { ...newsletters, newsletters: [send('n1', `${year}-03-02`, 0.4, 0.8)] };
    expect(buildHealthMetricsOverviewNewsletterView(clicky, 'YTD').chart?.points[0]).toMatchObject({ openYPct: '50.00', clickYPct: '0.00' });
  });

  it('grows the scale above 60% to an exact tenth rather than the next one', () => {
    const exact = { ...newsletters, newsletters: [send('n1', `${year}-03-02`, 0.7, 0.07), send('n2', `${year}-04-02`, 0.35, 0.03)] };
    expect(buildHealthMetricsOverviewNewsletterView(exact, 'YTD').chart?.points.map((point) => point.openYPct)).toEqual(['0.00', '50.00']);
  });

  it('centres a lone newsletter and has no chart when none in the period has an open rate', () => {
    const lone = { ...newsletters, newsletters: [send('n1', `${year}-03-02`, 0.25, 0.05)] };
    expect(buildHealthMetricsOverviewNewsletterView(lone, 'YTD').chart?.points[0]).toMatchObject({
      xPct: '50.00',
      columnLeftPct: '0.00',
      columnWidthPct: '100.00',
      pointOffsetPct: '50.00',
    });

    const unrated = { ...newsletters, newsletters: [send('n1', `${year}-03-02`, null, null)] };
    expect(buildHealthMetricsOverviewNewsletterView(unrated, 'YTD').chart).toBeNull();
  });

  it('splits subscribers by engagement with the view’s shares, keeping a sliver for a level too small to see', () => {
    const engagement = buildHealthMetricsOverviewNewsletterView(newsletters, 'YTD').engagement;

    expect(engagement.map((row) => [row.label, row.description, row.countLabel, row.pctLabel])).toEqual([
      ['High', 'Opened 7+ newsletters and clicked a link', '175', '12%'],
      ['Medium', 'Opened 3–6 newsletters', '496', '34%'],
      ['Low', 'Opened 2 newsletters or fewer', '787', '54%'],
    ]);

    const tiny = {
      ...newsletters,
      periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>({ ...period, highEngagement: 1, highEngagementShare: 0.0001 }),
    };
    expect(buildHealthMetricsOverviewNewsletterView(tiny, 'YTD').engagement[0]?.widthPct).toBe(1.5);
    expect(buildHealthMetricsOverviewNewsletterView(tiny, 'YTD').engagement[0]?.pctLabel).toBe('0.1%');
  });

  it('is empty when nothing was sent in the period or the foundation is unmeasured', () => {
    const none = { ...newsletters, periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>({ ...period, newslettersSent: 0 }) };

    expect(buildHealthMetricsOverviewNewsletterView(none, 'YTD').isEmpty).toBe(true);
    expect(buildHealthMetricsOverviewNewsletterView({ ...newsletters, measured: false }, 'YTD').isEmpty).toBe(true);
    expect(
      buildHealthMetricsOverviewNewsletterView({ ...newsletters, periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>(null) }, 'YTD').isEmpty
    ).toBe(true);
  });

  it('names the baseline year when it is not the period’s', () => {
    const earlier = {
      ...newsletters,
      periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>({ ...period, growthBaselineDate: `${year - 1}-03-09` }),
    };
    expect(buildHealthMetricsOverviewNewsletterView(earlier, 'YTD').kpis[0]?.delta?.suffix).toBe(` since Mar ${year - 1}`);
  });

  it('drops the growth month and the basis when the view gives neither', () => {
    const bare = {
      ...newsletters,
      periods: everyPeriod<HealthMetricsOverviewNewsletterPeriod | null>({ ...period, growthBaselineDate: null, newslettersConsidered: null }),
    };
    const view = buildHealthMetricsOverviewNewsletterView(bare, 'YTD');

    expect(view.kpis[0]?.delta).toEqual({ label: '39%', direction: 'up', good: true });
    expect(view.engagementBasis).toBe('');
  });
});

describe('buildHealthMetricsOverviewBoardView', () => {
  const board: HealthMetricsOverviewBoard = {
    periods: everyPeriod({ meetings: 3, meetingsChangePct: 0.25, avgAttendancePct: 0.6, avgAttendanceChangePct: -0.1 }, { COMPLETED_YEAR_3: null }),
    members: [
      {
        key: 'k1',
        name: 'Pat Doe',
        jobTitle: 'CTO',
        organization: 'Acme Corp',
        logoUrl: null,
        photoUrl: 'https://photos.example/pat.jpg',
        lastAttendedDate: '2025-12-09',
        attendance: { YTD: { invited: 3, attended: 3, attendancePct: 1 } },
      },
      {
        key: 'k2',
        name: 'Sam Roe',
        jobTitle: null,
        organization: null,
        logoUrl: 'https://logos.example/r.png',
        photoUrl: null,
        lastAttendedDate: null,
        attendance: { YTD: { invited: 3, attended: 0, attendancePct: 0 } },
      },
      {
        key: 'k3',
        name: 'Alex Moe',
        jobTitle: null,
        organization: 'Moe Inc',
        logoUrl: null,
        photoUrl: null,
        lastAttendedDate: null,
        attendance: { YTD: { invited: 2, attended: 1, attendancePct: null } },
      },
      {
        key: 'k4',
        name: 'Kit Lee',
        jobTitle: null,
        organization: 'Lee Co',
        logoUrl: null,
        photoUrl: null,
        lastAttendedDate: null,
        attendance: { COMPLETED_YEAR: { invited: 1, attended: 1, attendancePct: 1 } },
      },
    ],
  };

  it('reads meetings and average attendance against last year, where a rise is good news', () => {
    const { kpis } = buildHealthMetricsOverviewBoardView(board, 'YTD');

    expect(kpis.map((kpi) => [kpi.label, kpi.value, kpi.delta])).toEqual([
      ['Total meetings', '3', { label: '25%', direction: 'up', good: true }],
      ['Average attendance', '60%', { label: '10%', direction: 'down', good: false }],
    ]);
  });

  it("lists the period's invitees, lowest attendance first, coloured by the design's thresholds", () => {
    const { rows } = buildHealthMetricsOverviewBoardView(board, 'YTD');

    expect(rows.map((row) => [row.name, row.attendedLabel, row.pctLabel, row.barClass])).toEqual([
      ['Sam Roe', '0 of 3', '0%', 'bg-red-400'],
      ['Alex Moe', '1 of 2', '50%', 'bg-amber-400'],
      ['Pat Doe', '3 of 3', '100%', 'bg-emerald-500'],
    ]);
    expect(rows[2]).toMatchObject({
      initials: 'PD',
      photoUrl: 'https://photos.example/pat.jpg',
      title: 'CTO',
      organizationInitial: 'A',
      lastAttendedLabel: 'Dec 9, 2025',
    });
    expect(rows[0]).toMatchObject({ photoUrl: '', organization: '—', organizationInitial: '', lastAttendedLabel: '—' });
  });

  it('sorts by name or attendance either way', () => {
    const { rows } = buildHealthMetricsOverviewBoardView(board, 'YTD');

    const sorted = (key: 'name' | 'att', direction: 'asc' | 'desc'): string[] =>
      sortHealthMetricsRows(rows, { key, direction }, healthMetricsOverviewBoardSortValue).map((row) => row.name);

    expect(sorted('name', 'asc')).toEqual(['Alex Moe', 'Pat Doe', 'Sam Roe']);
    expect(sorted('name', 'desc')).toEqual(['Sam Roe', 'Pat Doe', 'Alex Moe']);
    expect(sorted('att', 'desc')).toEqual(['Pat Doe', 'Alex Moe', 'Sam Roe']);
  });

  it('sorts by company and by last attended, with no company or no meeting last', () => {
    const { rows } = buildHealthMetricsOverviewBoardView(board, 'YTD');
    const sorted = (key: 'org' | 'last', direction: 'asc' | 'desc'): string[] =>
      sortHealthMetricsRows(rows, { key, direction }, healthMetricsOverviewBoardSortValue).map((row) => row.name);

    expect(sorted('org', 'desc').at(-1)).toBe('Sam Roe');
    expect(sorted('last', 'desc')[0]).toBe('Pat Doe');
    // Both empty dates go last, in the default order between them.
    expect(sorted('last', 'asc')).toEqual(['Pat Doe', 'Sam Roe', 'Alex Moe']);
  });

  it('is empty for a period with no board meetings', () => {
    expect(buildHealthMetricsOverviewBoardView(board, 'COMPLETED_YEAR_3').isEmpty).toBe(true);
  });
});

describe('buildHealthMetricsOverviewAddPastMeetingUrl', () => {
  it("links to PCC's add-past-meeting page for the foundation, and nowhere without one", () => {
    expect(buildHealthMetricsOverviewAddPastMeetingUrl('https://pcc.example', 'f-acme')).toBe(
      'https://pcc.example/project/f-acme/collaboration/meetings/manage-meeting?isPast=true'
    );
    expect(buildHealthMetricsOverviewAddPastMeetingUrl('https://pcc.example', null)).toBeNull();
  });
});

describe('buildHealthMetricsOverviewTrendView', () => {
  const row: HealthMetricsOverviewEvent = {
    eventId: 'e1',
    eventName: 'Acme Summit',
    startDate: '2026-12-08',
    endDate: null,
    city: null,
    registrations: 328,
    registrationsGoal: 1000,
    forecastAvg: 900,
    forecastHigh: 1100,
    proposalsCompScore: null,
    acceptedTalks: null,
    totalProposals: null,
    cfpStatus: null,
    registrationRevenueUsd: null,
    ranges: [],
  };
  const headline = {
    eventId: 'e1',
    eventName: 'Acme Summit',
    eventStartDate: '2026-12-08',
    eventEndDate: '2026-12-10',
    forecastAvg: 620,
    forecastLow: 560,
    forecastHigh: 680,
    registrationsNow: 330,
    priorYearSamePoint: 300,
    goal: 1000,
    daysLeft: 46,
    isNewEvent: false,
    city: null,
    isVirtual: false,
  };
  const point = (daysToEvent: number, actual: number | null, forecast: number | null, priorYear: number | null) => ({
    daysToEvent,
    actual,
    forecastAvg: forecast,
    forecastLow: forecast === null ? null : forecast - 50,
    forecastHigh: forecast === null ? null : forecast + 50,
    priorYear,
  });
  const series = {
    format: 'In Person',
    points: [point(-200, 10, null, 5), point(-90, 200, null, 180), point(-46, 330, null, 300), point(-20, null, 500, 420), point(0, null, 620, 600)],
  };

  it('reads the headline figures, with the predicted range beside the prediction, falling back to the list row without a forecast', () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, series);

    expect(view.kpis.map((kpi) => [kpi.label, kpi.value, kpi.range])).toEqual([
      ['Current', '330', null],
      ['Same point last year', '300', null],
      ['Predicted', '620', { high: '680', low: '560' }],
    ]);
    const fallback = buildHealthMetricsOverviewTrendView(row, null, null);
    expect(fallback.kpis.map((kpi) => kpi.value)).toEqual(['328', '—', '—']);
    expect(fallback.kpis[2].range).toBeNull();
  });

  const whole = { start: 0, end: 180 };

  it('fits the scale to the visible lines in at most 5 even steps, with the goal on it only when it sits near them', () => {
    // The highest visible value is the range's 670; a 1,000 goal is more than 35% above it, so the scale leaves it off.
    const far = buildHealthMetricsOverviewTrendView(row, headline, series, whole);
    expect(far.yTicks.map((tick) => tick.label)).toEqual(['800', '600', '400', '200', '0']);
    expect([far.goalY, far.goalLabel]).toEqual([null, null]);

    // An 800 goal sits near the lines, so it joins the scale, which rounds 840 up to 5 steps of 200.
    const near = buildHealthMetricsOverviewTrendView({ ...row, registrationsGoal: 800 }, { ...headline, goal: 800 }, series, whole);
    expect(near.yTicks.map((tick) => tick.label)).toEqual(['1,000', '800', '600', '400', '200', '0']);
    expect([near.goalY, near.goalPct, near.goalLabel]).toEqual(['44.0', '20.00', 'Registration goal: 800']);
    expect(near.xTicks.map((tick) => tick.label)).toEqual(['0', '30', '60', '90', '120', '150', '180']);
    expect(near.xTicks[0].pct).toBe('100.00');
  });

  it('opens on the best fit: from 2% of the final, padded and snapped, to the event day, with ticks to suit the span', () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, series);

    // Registrations first count 90 days into the window; 12% of the remaining 90 days pads that to 79, snapped down to 70.
    expect([view.window, view.fitWindow]).toEqual([
      { start: 70, end: 180 },
      { start: 70, end: 180 },
    ]);
    expect(view.xTicks.map((tick) => tick.label)).toEqual(['0', '20', '40', '60', '80', '100']);
    expect(view.navigator).toMatchObject({ selectionLeftPct: '38.89', selectionWidthPct: '61.11', dimRightPct: '0.00' });
  });

  it('keeps whole-number steps for tiny counts and for a span that misses every line', () => {
    const tiny = (peak: number) => ({ format: 'In Person', points: [point(-30, peak, null, null), point(-10, peak, null, null)] });
    const labels = (view: ReturnType<typeof buildHealthMetricsOverviewTrendView>): string[] => view.yTicks.map((tick) => tick.label);
    const noGoal = { ...row, registrationsGoal: null };

    expect(labels(buildHealthMetricsOverviewTrendView(noGoal, null, tiny(1), whole))).toEqual(['2', '1', '0']);
    expect(labels(buildHealthMetricsOverviewTrendView(noGoal, null, tiny(2), whole))).toEqual(['3', '2', '1', '0']);
    // Nothing is drawn from 180 to 120 days out here.
    expect(labels(buildHealthMetricsOverviewTrendView(noGoal, null, tiny(2), { start: 0, end: 60 }))).toEqual(['2', '1', '0']);
  });

  it('still draws the prediction and its band when no measured day falls inside the window', () => {
    const early = { format: 'In Person', points: [point(-200, 40, null, null), point(-60, null, 300, null), point(0, null, 620, null)] };
    const view = buildHealthMetricsOverviewTrendView(row, headline, early, whole);

    expect(view.currentPath).toBe('');
    expect(view.predictedPath.startsWith('M400.0')).toBe(true);
    expect(view.bandPath.endsWith(' Z')).toBe(true);
    expect(view.navigator.predictedPath).not.toBe('');
    expect(view.todayX).toBeNull();
    // No line of this year's is drawn, so the legend does not name one.
    expect(view.legend).toEqual({ thisYear: null, lastYear: null, predicted: true, predictedRange: true });
  });

  it('draws every line to the edges of a span that falls between two reads, and scales to them there', () => {
    // 35 to 5 days out holds no read: the prediction runs from 330 at 46 days out to 620 at the event day.
    const view = buildHealthMetricsOverviewTrendView({ ...row, registrationsGoal: null }, null, series, { start: 145, end: 175 });

    expect(view.predictedPath.startsWith('M0.0 ')).toBe(true);
    expect(view.predictedPath).toMatch(/L600\.0 [\d.]+$/);
    expect(view.lastYearPath.startsWith('M0.0 ')).toBe(true);
    expect(view.yTicks[0].label).toBe('800');
  });

  it('keeps a moved window on the chart and at least 7 days wide', () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, series, { start: 175, end: 178 });

    expect(view.window).toEqual({ start: 173, end: 180 });
    expect(view.fitWindow).toEqual({ start: 70, end: 180 });
    expect(view.xTicks.map((tick) => tick.label)).toEqual(['0', '5']);
  });

  it('keeps whole-number steps on a small scale', () => {
    const small = { format: 'In Person', points: [point(-30, 1, null, 2), point(-10, 3, null, null)] };
    const view = buildHealthMetricsOverviewTrendView({ ...row, registrationsGoal: null }, null, small);

    expect(view.yTicks.map((tick) => tick.label)).toEqual(['4', '3', '2', '1', '0']);
  });

  it('plots the window, joining the prediction and its band to the last actual figure at today', () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, series, whole);

    expect(view.currentPath.startsWith('M300.0')).toBe(true);
    // The reads at 90 and 46 days out are joined a day at a time.
    expect(view.currentPath.split('L')).toHaveLength(45);
    expect(view.predictedPath.startsWith('M446.7')).toBe(true);
    expect(view.predictedPath.endsWith(`600.0 ${(220 - (620 / 800) * 220).toFixed(1)}`)).toBe(true);
    expect(view.bandPath.endsWith(' Z')).toBe(true);
    expect(view.bandHighPath.startsWith('M446.7')).toBe(true);
    expect(view.bandLowPath.startsWith('M446.7')).toBe(true);
    expect([view.todayX, view.todayPct]).toEqual(['446.7', '74.44']);

    // Past its start day a running event has no days left, and its curve's last day is not today.
    const running = buildHealthMetricsOverviewTrendView(row, { ...headline, daysLeft: null }, series, whole);
    expect([running.todayX, running.todayPct]).toEqual([null, null]);
    expect(running.predictedPath).toBe(view.predictedPath);
  });

  it('fills the gap to last year up to today, green where this year is ahead and red where it is behind', () => {
    const crossing = {
      format: 'In Person',
      points: [point(-120, 100, null, 80), point(-90, 200, null, 235), point(-46, 330, null, 300), point(0, null, 620, 600)],
    };
    const view = buildHealthMetricsOverviewTrendView(row, headline, crossing, whole);

    expect(view.aheadPath).toMatch(/^M200\.0 .* Z$/);
    expect(view.behindPath).toMatch(/^M200\.0 .* Z$/);
    // The lines cross 10.9 days after 120 days out, between two days; both fills close there, not a day either side.
    const crossingAt = (path: string): string[] => path.split(/[MLZ]/).filter((coord) => coord.startsWith('236.4 '));
    expect(crossingAt(view.aheadPath)).toHaveLength(2);
    expect(crossingAt(view.behindPath)).toHaveLength(2);
    // Nothing past today is filled.
    expect(view.aheadPath).not.toContain('600.0');
  });

  it("carries the predicted figure's tooltip, and the whole window on the navigator", () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, series);

    expect(view.kpis.map((kpi) => !!kpi.tip)).toEqual([false, false, true]);
    expect(view.navigator.ticks.map((tick) => tick.label)).toEqual(['180', '150', '120', '90', '60', '30', '0']);
    expect([view.navigator.currentPath, view.navigator.lastYearPath, view.navigator.predictedPath].every((path) => path.startsWith('M'))).toBe(true);
    expect(view.navigator.currentAreaPath.endsWith(' Z')).toBe(true);
  });

  it('draws no goal line without a goal', () => {
    expect(buildHealthMetricsOverviewTrendView({ ...row, registrationsGoal: null }, { ...headline, goal: null }, series).goalY).toBeNull();
  });

  it('draws only what it has without a curve', () => {
    const view = buildHealthMetricsOverviewTrendView(row, headline, null);

    expect([view.currentPath, view.predictedPath, view.bandPath, view.lastYearPath, view.todayX]).toEqual(['', '', '', '', null]);
  });

  it.each(['in-progress', 'last-day'] as const)('shows a %s event its registrations against the goal and draws no forecast or Today marker', (phase) => {
    const view = buildHealthMetricsOverviewTrendView(row, { ...headline, registrationsNow: 1124, daysLeft: 0 }, series, null, phase);

    expect(view.kpis.map((kpi) => [kpi.key, kpi.label, kpi.value, kpi.aside, kpi.range, kpi.tip])).toEqual([
      ['current', 'Current registrations', '1,124', null, null, null],
      ['goal', 'Goal', '1,000', null, null, null],
      ['goal-progress', 'Goal progress', '112%', 'of goal', null, null],
    ]);
    expect([view.predictedPath, view.bandPath, view.navigator.predictedPath, view.todayX]).toEqual(['', '', '', null]);
    expect(view.currentPath).not.toBe('');
  });

  it('reads a started event\'s goal progress as "—" with no goal, falling back to the list row without a headline', () => {
    const view = buildHealthMetricsOverviewTrendView({ ...row, registrationsGoal: null }, null, null, null, 'in-progress');

    expect(view.kpis.map((kpi) => [kpi.value, kpi.aside])).toEqual([
      ['328', null],
      ['—', null],
      ['—', null],
    ]);
  });

  it('names This year, Last year and the prediction in the legend while all three are drawn', () => {
    expect(buildHealthMetricsOverviewTrendView(row, headline, series).legend).toEqual({
      thisYear: 'This year',
      lastYear: 'Last year',
      predicted: true,
      predictedRange: true,
    });
  });

  it('shows a first edition "— · First edition" for last year, with no last-year line, gap or legend entry', () => {
    const view = buildHealthMetricsOverviewTrendView(row, { ...headline, isNewEvent: true }, series);

    expect([view.kpis[1].value, view.kpis[1].aside]).toEqual(['—', 'First edition']);
    expect([view.lastYearPath, view.aheadPath, view.behindPath, view.navigator.lastYearPath]).toEqual(['', '', '', '']);
    expect(view.legend).toEqual({ thisYear: 'This year', lastYear: null, predicted: true, predictedRange: true });
  });

  it("reads the forecast from every format's predicted days when the event's headline is missing", () => {
    const measuredOnly = { format: 'In Person', points: [point(-90, 200, null, 180), point(-46, 330, null, 300)] };
    const whole = (formats: (typeof series)[]) => ({ eventId: 'e1', formats, isNewEvent: false });

    const without = buildHealthMetricsOverviewTrendView(row, null, measuredOnly, null, 'upcoming', whole([measuredOnly]));
    expect([without.kpis[2].value, without.kpis[2].aside, without.kpis[2].tip, without.legend.predicted]).toEqual(['—', 'No forecast yet', null, false]);
    // The chart draws the In Person format, which has no predicted days, but the event's Virtual one does: the metrics
    // read a forecast, and the chart draws none for In Person, so its legend names none.
    const otherFormat = buildHealthMetricsOverviewTrendView(row, null, measuredOnly, null, 'upcoming', whole([measuredOnly, { ...series, format: 'Virtual' }]));
    expect(otherFormat.kpis[2].aside).toBeNull();
    expect([otherFormat.predictedPath, otherFormat.navigator.predictedPath, otherFormat.legend.predicted, otherFormat.legend.predictedRange]).toEqual([
      '',
      '',
      false,
      false,
    ]);
    const withPrediction = buildHealthMetricsOverviewTrendView(row, null, series, null, 'upcoming', whole([series]));
    expect([withPrediction.kpis[2].aside, withPrediction.legend.predicted]).toEqual([null, true]);
  });

  it("takes a first edition from the curve when the event's headline is missing", () => {
    const newCurve = { eventId: 'e1', formats: [series], isNewEvent: true };
    const view = buildHealthMetricsOverviewTrendView(row, null, series, null, 'upcoming', newCurve);

    expect([view.lastYearPath, view.legend.lastYear]).toEqual(['', null]);
    expect(buildHealthMetricsOverviewTrendView(row, headline, series, null, 'upcoming', newCurve).legend.lastYear).toBe('Last year');
  });

  it('names the predicted range only when its band is drawn', () => {
    const noBand = { ...series, points: series.points.map((entry) => ({ ...entry, forecastLow: null, forecastHigh: null })) };
    const view = buildHealthMetricsOverviewTrendView(row, headline, noBand);
    expect([view.predictedPath === '', view.bandPath, view.legend.predicted, view.legend.predictedRange]).toEqual([false, '', true, false]);

    // No measured day and one bounded forecast day: the line has two points, the band one, so it is not drawn.
    const oneBound = { format: 'In Person', points: [point(-20, null, 500, 420), { ...point(0, null, 620, 600), forecastLow: null, forecastHigh: null }] };
    const single = buildHealthMetricsOverviewTrendView(row, headline, oneBound);
    expect([single.predictedPath === '', single.bandPath, single.legend.predictedRange]).toEqual([false, '', false]);
  });

  it('shows "— · No forecast yet" with no predicted line, range or legend entries when the event has no forecast', () => {
    const view = buildHealthMetricsOverviewTrendView(row, { ...headline, forecastAvg: null, forecastHigh: null, forecastLow: null }, series);

    expect([view.kpis[2].value, view.kpis[2].aside, view.kpis[2].range, view.kpis[2].tip]).toEqual(['—', 'No forecast yet', null, null]);
    expect([view.predictedPath, view.bandPath, view.navigator.predictedPath]).toEqual(['', '', '']);
    expect(view.legend.predicted).toBe(false);
  });
});

describe('buildHealthMetricsOverviewPastTrendView', () => {
  const row: HealthMetricsOverviewEvent = {
    eventId: 'p1',
    eventName: 'Acme Summit',
    startDate: '2026-06-02',
    endDate: null,
    city: null,
    registrations: 512,
    registrationsGoal: 500,
    forecastAvg: null,
    forecastHigh: null,
    proposalsCompScore: null,
    acceptedTalks: null,
    totalProposals: null,
    cfpStatus: null,
    registrationRevenueUsd: 59800,
    ranges: ['YTD'],
  };
  const point = (daysToEvent: number, actual: number, priorYear: number | null) => ({
    daysToEvent,
    actual,
    forecastAvg: null,
    forecastLow: null,
    forecastHigh: null,
    priorYear,
  });
  const inPerson = { format: 'In Person', points: [point(-120, 40, 30), point(-30, 300, 260), point(0, 480, 410)] };
  const virtual = { format: 'Virtual', points: [point(-30, 10, null), point(0, 30, 20)] };
  const curve = { eventId: 'p1', formats: [inPerson, virtual], isNewEvent: false };

  it("reads the registrations against the edition before's final count, which adds each format's last day, and the registration revenue", () => {
    const view = buildHealthMetricsOverviewPastTrendView(row, curve, inPerson);

    expect(view.kpis.map((kpi) => [kpi.label, kpi.value, kpi.aside, kpi.tone])).toEqual([
      ['Registrations', '512', null, null],
      ['vs 2025', '+19%', '430 in 2025', 'up'],
      ['Registration revenue', '$59.8K', null, null],
    ]);
    expect(view.legend).toEqual({ thisYear: '2026', lastYear: '2025', predicted: false, predictedRange: false });
    expect(view.todayPct).toBeNull();
    // The same compact format as the Past events table and Snapshot: millions keep two decimals.
    expect(buildHealthMetricsOverviewPastTrendView({ ...row, registrationRevenueUsd: 1074000 }, curve, inPerson).kpis[2].value).toBe('$1.07M');
  });

  it('reads "—" for the registrations and change of an event with no registration data, never 0 or a fall', () => {
    const figures = (registrations: number | null) =>
      buildHealthMetricsOverviewPastTrendView({ ...row, registrations }, curve, inPerson).kpis.map((kpi) => [kpi.label, kpi.value, kpi.aside, kpi.tone]);

    expect(figures(0).slice(0, 2)).toEqual([
      ['Registrations', '—', null, null],
      ['vs 2025', '—', null, null],
    ]);
    expect(figures(null).slice(0, 2)).toEqual(figures(0).slice(0, 2));
    // The edition before's count is still a fact, so a phone keeps it under Registrations.
    expect(buildHealthMetricsOverviewPastTrendView({ ...row, registrations: 0 }, curve, inPerson).kpis[0].phoneSub).toBe('2025: 430');
  });

  it('carries the edition before under Registrations on a phone, where the change is hidden', () => {
    const phone = (curveIn: typeof curve, rowIn = row) =>
      buildHealthMetricsOverviewPastTrendView(rowIn, curveIn, inPerson).kpis.map((kpi) => [kpi.key, kpi.phoneSub, kpi.phoneHidden]);

    expect(phone(curve)).toEqual([
      ['registrations', '2025: 430', false],
      ['vs-last-year', null, true],
      ['registration-revenue', null, false],
    ]);
    expect(phone({ ...curve, isNewEvent: true })[0][1]).toBe('First edition');
    expect(phone(curve, { ...row, startDate: null })[0][1]).toBe('Last year: 430');
  });

  it('reads "—", never a gain, when a format has no count for the edition before on the event day', () => {
    const partial = (formats: (typeof inPerson)[]) => buildHealthMetricsOverviewPastTrendView(row, { ...curve, formats }, inPerson).kpis;
    const noVirtualPrior = { ...virtual, points: [point(-30, 10, null), point(0, 30, null)] };
    const stopsEarly = { ...inPerson, points: [point(-120, 40, 30), point(-30, 300, 260), point(0, 480, null)] };

    for (const formats of [
      [inPerson, noVirtualPrior],
      [stopsEarly, virtual],
    ]) {
      const [registrations, change] = partial(formats);
      expect([change.value, change.aside, change.tone]).toEqual(['—', null, null]);
      expect(registrations.phoneSub).toBe('2025: —');
    }
  });

  it('reads a change that rounds to nothing as "0%" in the default ink, never a green "+0%"', () => {
    const flat = (registrations: number) => buildHealthMetricsOverviewPastTrendView({ ...row, registrations }, curve, inPerson).kpis[1];

    expect([flat(430).value, flat(430).tone]).toEqual(['0%', null]);
    expect([flat(429).value, flat(429).tone, flat(429).aside]).toEqual(['0%', null, '430 in 2025']);
  });

  it('reads a drop in red, and an unknown revenue or count as "—"', () => {
    const view = buildHealthMetricsOverviewPastTrendView({ ...row, registrations: 300, registrationRevenueUsd: null }, curve, inPerson);

    expect(view.kpis.map((kpi) => [kpi.value, kpi.tone])).toEqual([
      ['300', null],
      ['−30%', 'down'],
      ['—', null],
    ]);
    const uncounted = buildHealthMetricsOverviewPastTrendView({ ...row, registrations: null }, curve, inPerson).kpis[1];
    expect([uncounted.value, uncounted.aside, uncounted.tone]).toEqual(['—', null, null]);
  });

  it('shows a first edition "— · First edition" with no last-year line, gap or legend entry', () => {
    const view = buildHealthMetricsOverviewPastTrendView(row, { ...curve, isNewEvent: true }, inPerson);

    expect([view.kpis[1].label, view.kpis[1].value, view.kpis[1].aside, view.kpis[1].tone]).toEqual(['vs 2025', '—', 'First edition', null]);
    expect([view.lastYearPath, view.aheadPath, view.behindPath, view.navigator.lastYearPath]).toEqual(['', '', '', '']);
    expect(view.currentPath).not.toBe('');
    expect(view.legend).toEqual({ thisYear: '2026', lastYear: null, predicted: false, predictedRange: false });
  });

  it('says "last year" when the event has no start date to name the editions by', () => {
    const view = buildHealthMetricsOverviewPastTrendView({ ...row, startDate: null }, curve, inPerson);

    expect([view.kpis[1].label, view.kpis[1].aside]).toEqual(['vs last year', '430 last year']);
    expect(view.legend).toEqual({ thisYear: 'This year', lastYear: 'Last year', predicted: false, predictedRange: false });
  });

  it('draws the history and last year with no forecast or today line', () => {
    const view = buildHealthMetricsOverviewPastTrendView(row, curve, inPerson);

    // Three reads, joined a day at a time from 120 days out to the event day.
    expect(view.currentPath.split('L')).toHaveLength(121);
    expect(view.lastYearPath).not.toBe('');
    expect([view.predictedPath, view.bandPath, view.bandHighPath, view.bandLowPath, view.todayX, view.navigator.predictedPath]).toEqual([
      '',
      '',
      '',
      '',
      null,
      '',
    ]);
    expect(view.goalY).not.toBeNull();
    expect(view.kpis.every((kpi) => kpi.tip === null)).toBe(true);
  });

  it('leaves last year out without a curve', () => {
    expect(buildHealthMetricsOverviewPastTrendView(row, null, null).kpis[1].value).toBe('—');
  });
});

describe('toHealthMetricsOverviewKpiStripLayout', () => {
  it('keeps a row while every item has 170px, and before the strip is measured', () => {
    expect(toHealthMetricsOverviewKpiStripLayout(null, 4)).toBe('row');
    expect(toHealthMetricsOverviewKpiStripLayout(340, 2)).toBe('row');
  });

  it('goes two per row for any item count once an item would be narrower than 170px', () => {
    expect(toHealthMetricsOverviewKpiStripLayout(339, 2)).toBe('grid');
    expect(toHealthMetricsOverviewKpiStripLayout(500, 3)).toBe('grid');
    expect(toHealthMetricsOverviewKpiStripLayout(600, 4)).toBe('grid');
    expect(toHealthMetricsOverviewKpiStripLayout(260, 5)).toBe('grid');
  });

  it('stacks once half the strip would be narrower than 130px', () => {
    expect(toHealthMetricsOverviewKpiStripLayout(259, 2)).toBe('stack');
    expect(toHealthMetricsOverviewKpiStripLayout(250, 3)).toBe('stack');
    expect(toHealthMetricsOverviewKpiStripLayout(120, 1)).toBe('stack');
  });
});

describe('buildHealthMetricsYtdRangeLabel', () => {
  it('spans January 1 to the given day of its year', () => {
    expect(buildHealthMetricsYtdRangeLabel(new Date(2026, 9, 22))).toBe('Jan 1 – Oct 22, 2026');
  });

  it('reads a single day on January 1', () => {
    expect(buildHealthMetricsYtdRangeLabel(new Date(2027, 0, 1))).toBe('Jan 1 – Jan 1, 2027');
  });
});

describe('buildHealthMetricsOverviewEventDialogBadges', () => {
  const row = {
    eventId: 'e1',
    eventName: 'Acme Summit',
    startDate: '2026-12-08',
    endDate: null,
    city: 'Springfield',
    registrations: 328,
    registrationsGoal: 1000,
    forecastAvg: null,
    forecastHigh: null,
    proposalsCompScore: null,
    acceptedTalks: null,
    totalProposals: null,
    cfpStatus: null,
    registrationRevenueUsd: null,
    ranges: [],
  };

  it('shows the goal as an outlined success badge and the days left once the forecast is read', () => {
    const headline: HealthMetricsEventsForecastEvent = {
      eventId: 'e1',
      eventName: 'Acme Summit',
      eventStartDate: '2026-12-08',
      eventEndDate: '2026-12-10',
      forecastAvg: 620,
      forecastLow: 560,
      forecastHigh: 680,
      registrationsNow: 330,
      priorYearSamePoint: 300,
      goal: 1200,
      daysLeft: 1,
      isNewEvent: false,
      city: null,
      isVirtual: false,
    };

    expect(buildHealthMetricsOverviewEventDialogBadges(row, false, null)).toEqual({
      goal: { label: 'Registration goal: 1,000', icon: 'fa-light fa-bullseye-arrow', variant: 'line', tone: 'success' },
      days: null,
    });
    const read = buildHealthMetricsOverviewEventDialogBadges(row, false, headline);
    expect([read.goal.label, read.days?.label]).toEqual(['Registration goal: 1,200', '1 day left']);
  });

  it('reads "No registration goal" quietly, and "Event held" for a past event', () => {
    const view = buildHealthMetricsOverviewEventDialogBadges({ ...row, registrationsGoal: null }, true, null);

    expect([view.goal.label, view.goal.variant, view.goal.tone]).toEqual(['No registration goal', 'subtle', 'neutral']);
    expect([view.days?.label, view.days?.variant]).toEqual(['Event held', 'line']);
  });

  it.each([
    ['in-progress', 'Happening now'],
    ['last-day', 'Last day today'],
  ] as const)('swaps the days left for a filled accent "%s" badge without waiting for the forecast', (phase, label) => {
    expect(buildHealthMetricsOverviewEventDialogBadges(row, false, null, phase).days).toEqual({
      label,
      icon: 'fa-light fa-circle-dot',
      variant: 'subtle',
      tone: 'accent',
    });
  });
});

describe('buildHealthMetricsOverviewSnapshotView', () => {
  const week = (start: string, end: string, registrations: number, delta: number, inPeriod: [boolean, boolean, boolean]): HealthMetricsEventsSnapshotWeek => ({
    weekStartDate: start,
    weekEndDate: end,
    registrations,
    registrationsDelta: delta,
    registrationRevenueUsd: registrations * 100,
    registrationRevenueDeltaUsd: delta * 100,
    inPeriod: { '7d': inPeriod[0], '30d': inPeriod[1], '90d': inPeriod[2] },
  });
  // The newest week's level runs through yesterday, past the 713 its own week added.
  const snapshot: HealthMetricsEventsSnapshot = {
    today: '2026-11-05',
    weeks: [
      week('2026-09-28', '2026-10-04', 4019, 365, [false, false, true]),
      week('2026-10-05', '2026-10-11', 4598, 579, [false, true, true]),
      week('2026-10-19', '2026-10-25', 5759, 575, [false, true, true]),
      week('2026-10-26', '2026-11-01', 6969, 713, [true, true, true]),
    ],
    packages: [
      { tier: 'Diamond', sold: 10, soldInPeriod: { '7d': 0, '30d': 0, '90d': 1 }, revenueUsd: 2114350 },
      { tier: 'Gold', sold: 37, soldInPeriod: { '7d': 0, '30d': 2, '90d': 5 }, revenueUsd: 2952895 },
    ],
    sponsorshipRevenueUsd: 5080534,
    sponsorshipRevenueInPeriodUsd: { '7d': 0, '30d': 160000, '90d': 697537 },
  };
  const rowsOf = (section: { rows: { label: string; startLabel: string; endLabel: string; change: { label: string } }[] }) =>
    section.rows.map((row) => [row.label, row.startLabel, row.endLabel, row.change.label]);

  it('starts registrations at the level before the first week the period touches, and ends them yesterday, called today', () => {
    const [registration] = buildHealthMetricsOverviewSnapshotView(snapshot, '7d');

    expect([registration.startHeader, registration.endHeader]).toEqual(['Oct 25, 2026', 'Nov 4, 2026 (today)']);
    // Phones shorten the year.
    expect([registration.startHeaderShort, registration.endHeaderShort]).toEqual(['Oct 25, 26', 'Nov 4, 26 (today)']);
    expect(rowsOf(registration)).toEqual([
      ['Registrations', '5,759', '6,969', '+1,210 (21%)'],
      ['Registration revenue', '$575.9K', '$696.9K', '+$121K (21%)'],
    ]);
    expect(registration.rows[1].tip).toContain('Ticket revenue');
  });

  it('rebuilds the level before the oldest week from its own change when no earlier week was read', () => {
    const [registration] = buildHealthMetricsOverviewSnapshotView(snapshot, '90d');

    expect(registration.startHeader).toBe('Sep 27, 2026');
    expect(rowsOf(registration)[0]).toEqual(['Registrations', '3,654', '6,969', '+3,315 (91%)']);
  });

  it('lists each package, then the totals and the revenue, over the rolling period', () => {
    const [, sponsorship] = buildHealthMetricsOverviewSnapshotView(snapshot, '30d');

    expect([sponsorship.startHeader, sponsorship.endHeader, sponsorship.emptyCopy]).toEqual(['Oct 6, 2026', 'Nov 4, 2026 (today)', null]);
    expect(sponsorship.startHeaderShort).toBe('Oct 6, 26');
    expect(rowsOf(sponsorship)).toEqual([
      ['Diamond', '10', '10', 'No change'],
      ['Gold', '35', '37', '+2 (6%)'],
      ['Totals', '45', '47', '+2 (4%)'],
      ['Sponsorship revenue', '$4.92M', '$5.08M', '+$160K (3%)'],
    ]);
    expect(sponsorship.rows.map((row) => row.totals)).toEqual([false, false, true, false]);
    expect(sponsorship.rows[0].change).toEqual({ label: 'No change', tone: 'neutral', icon: null, inkClass: 'text-gray-500' });
    expect(sponsorship.rows[1].change).toMatchObject({ tone: 'success', icon: 'fa-solid fa-circle-arrow-up', inkClass: 'text-emerald-600' });
  });

  it('says no package has sold, keeps the revenue row, and drops the share of a change from zero', () => {
    const [, sponsorship] = buildHealthMetricsOverviewSnapshotView(
      { ...snapshot, packages: [], sponsorshipRevenueUsd: 5000, sponsorshipRevenueInPeriodUsd: { '7d': 5000, '30d': 5000, '90d': 5000 } },
      '7d'
    );

    expect(sponsorship.emptyCopy).toBe('No sponsorship packages sold yet.');
    expect(rowsOf(sponsorship)).toEqual([['Sponsorship revenue', '$0', '$5K', '+$5K']]);

    // A change in cents rounds once, as its levels do: never "+$1.3K" beside an end of "$1.2K".
    const [, cents] = buildHealthMetricsOverviewSnapshotView(
      { ...snapshot, packages: [], sponsorshipRevenueUsd: 1249.6, sponsorshipRevenueInPeriodUsd: { '7d': 1249.6, '30d': 1249.6, '90d': 1249.6 } },
      '7d'
    );
    expect(rowsOf(cents)).toEqual([['Sponsorship revenue', '$0', '$1.2K', '+$1.2K']]);
  });

  it('starts from zero when the only week read is the newest, which runs past its own change', () => {
    const [registration] = buildHealthMetricsOverviewSnapshotView({ ...snapshot, weeks: [week('2026-10-26', '2026-11-01', 40, 25, [true, true, true])] }, '7d');

    expect(rowsOf(registration)[0]).toEqual(['Registrations', '0', '40', '+40']);
  });

  it('marks a fall in red with a down arrow', () => {
    const [registration] = buildHealthMetricsOverviewSnapshotView(
      { ...snapshot, weeks: [week('2026-10-19', '2026-10-25', 120, 10, [false, true, true]), week('2026-10-26', '2026-11-01', 100, 0, [true, true, true])] },
      '7d'
    );

    expect(registration.rows[0].change).toEqual({ label: '−20 (17%)', tone: 'danger', icon: 'fa-solid fa-circle-arrow-down', inkClass: 'text-red-600' });
  });
});

describe('buildHealthMetricsOverviewScrollFadeMask', () => {
  it('fades 32px at each edge with more to scroll, and leaves a flush edge sharp', () => {
    expect(buildHealthMetricsOverviewScrollFadeMask(true, true)).toBe(
      'linear-gradient(to bottom, transparent 0, black 32px, black calc(100% - 32px), transparent 100%)'
    );
    expect(buildHealthMetricsOverviewScrollFadeMask(false, true)).toBe(
      'linear-gradient(to bottom, transparent 0, black 0px, black calc(100% - 32px), transparent 100%)'
    );
  });
});

describe('Overview churn and balance sort values', () => {
  it("ranks churn tiers by the view's order and reads each band's raw figures", () => {
    const churn = buildHealthMetricsOverviewChurnView(
      {
        periods: {
          YTD: {
            totals: null,
            tiers: [
              { tier: 'a', label: 'Platinum', churnRatePct: 8, membershipsLost: 1, valueLostUsd: 480000 },
              { tier: 'b', label: 'Premier', churnRatePct: 2, membershipsLost: 3, valueLostUsd: null },
            ],
          },
          COMPLETED_YEAR: { totals: null, tiers: [] },
          COMPLETED_YEAR_2: { totals: null, tiers: [] },
          COMPLETED_YEAR_3: { totals: null, tiers: [] },
        },
      },
      'YTD'
    );
    expect(churn.tiers.map((tier) => healthMetricsOverviewChurnSortValue(tier, 'tier'))).toEqual([2, 1]);
    expect(churn.tiers.map((tier) => healthMetricsOverviewChurnSortValue(tier, 'value'))).toEqual([480000, null]);

    const period: HealthMetricsOverviewBalancePeriod = {
      outstandingUsd: 32000,
      overdueMembers: 3,
      highRiskUsd: 10000,
      highRiskMembers: 1,
      highRiskSharePct: null,
      mediumRiskUsd: 22000,
      mediumRiskMembers: 2,
      mediumRiskSharePct: null,
    };
    const balance = buildHealthMetricsOverviewBalanceView(
      { measured: true, periods: { YTD: period, COMPLETED_YEAR: period, COMPLETED_YEAR_2: period, COMPLETED_YEAR_3: period } },
      'YTD'
    );
    expect(balance.rows.map((row) => [healthMetricsOverviewBalanceSortValue(row, 'risk'), healthMetricsOverviewBalanceSortValue(row, 'amount')])).toEqual([
      ['High risk', 10000],
      ['Medium risk', 22000],
    ]);
  });
});
