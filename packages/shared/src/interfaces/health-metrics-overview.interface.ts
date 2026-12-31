// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal } from '@angular/core';

import type { HealthMetricsEventLegendItem, HealthMetricsEventsForecast, HealthMetricsEventsForecastCurve } from './health-metrics-events.interface';
import type { HealthMetricsChartTipView, HealthMetricsL2Range } from './health-metrics-l2.interface';
import type { HealthMetricsMembersReservedTier } from './health-metrics-members.interface';
import type { UiBadgeTone, UiBadgeVariant } from './uikit.interface';

/** Every Overview card read is foundation-wide and carries all four periods, so a period change never re-reads. */
export interface HealthMetricsOverviewQuery {
  foundationSlug: string;
}

/** High / Medium / Low organizations and their 0–1 shares. Every `null` is unmeasured, never zero. */
export interface HealthMetricsOverviewEngagementSplit {
  highCount: number | null;
  mediumCount: number | null;
  lowCount: number | null;
  highPct: number | null;
  mediumPct: number | null;
  lowPct: number | null;
}

/** One period of the participating companies card. */
export interface HealthMetricsOverviewParticipatingOrgsPeriod {
  activeMembers: number | null;
  newMembers: number | null;
  nonRenewals: number | null;
  nonMembers: number | null;
  /** `null` for a period the view does not split by engagement. */
  memberEngagement: HealthMetricsOverviewEngagementSplit | null;
  nonMemberEngagement: HealthMetricsOverviewEngagementSplit | null;
}

/** `GET /api/analytics/overview-participating-orgs`; `measured` is false when the foundation has no row. */
export interface HealthMetricsOverviewParticipatingOrgs {
  measured: boolean;
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewParticipatingOrgsPeriod>;
}

/** The Board audience's survey as of one period; `responseRatePct` is 0–1. */
export interface HealthMetricsOverviewNpsPeriod {
  npsScore: number | null;
  /** Points since the previous survey wave, named by `previousSurveyQuarter`. */
  scoreChangePp: number | null;
  previousSurveyQuarter: string | null;
  /** The wave the figures come from, e.g. `Q2 2026`. */
  lastUpdatedQuarter: string | null;
  recipientsCount: number | null;
  responsesCount: number | null;
  responseRatePct: number | null;
  promotersCount: number | null;
  passivesCount: number | null;
  detractorsCount: number | null;
  noResponseCount: number | null;
}

/** `GET /api/analytics/overview-nps`; a `null` period had no Board survey sent. */
export interface HealthMetricsOverviewNps {
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewNpsPeriod | null>;
}

/** The foundation-wide churn figures. Rates are percentages (0–100); the `ChangePct` fields are fractions. */
export interface HealthMetricsOverviewChurnTotals {
  churnRatePct: number | null;
  churnRatePctPriorYear: number | null;
  /** Percentage points against the year before. */
  churnRateChangePp: number | null;
  membershipsLost: number | null;
  membershipsLostPriorYear: number | null;
  membershipsLostChangePct: number | null;
  valueLostUsd: number | null;
  valueLostUsdPriorYear: number | null;
  valueLostChangePct: number | null;
}

/** One membership tier's churn in a period; `churnRatePct` is 0–100. */
export interface HealthMetricsOverviewChurnTier {
  tier: string;
  label: string;
  churnRatePct: number | null;
  membershipsLost: number | null;
  valueLostUsd: number | null;
}

/** One period of the churn card; `tiers` follow the view's tier rank, then label. */
export interface HealthMetricsOverviewChurnPeriod {
  totals: HealthMetricsOverviewChurnTotals | null;
  tiers: HealthMetricsOverviewChurnTier[];
}

/** `GET /api/analytics/overview-churn`. */
export interface HealthMetricsOverviewChurn {
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewChurnPeriod>;
}

/**
 * One period's overdue membership invoices: those due in the period that are still unpaid and 60 or more days
 * overdue today, not the balance at the period's end. Shares are 0–1.
 */
export interface HealthMetricsOverviewBalancePeriod {
  outstandingUsd: number | null;
  overdueMembers: number | null;
  highRiskUsd: number | null;
  highRiskMembers: number | null;
  highRiskSharePct: number | null;
  mediumRiskUsd: number | null;
  mediumRiskMembers: number | null;
  mediumRiskSharePct: number | null;
}

/** `GET /api/analytics/overview-outstanding-balance` — every period, from the foundation's one row. */
export interface HealthMetricsOverviewOutstandingBalance {
  measured: boolean;
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewBalancePeriod>;
}

/** One event on the Overview list. Every `null` is unmeasured, never zero. */
export interface HealthMetricsOverviewEvent {
  eventId: string;
  eventName: string;
  /** `YYYY-MM-DD`. */
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  registrations: number | null;
  /** `null` when no goal is set. */
  registrationsGoal: number | null;
  /** Upcoming only: the registration forecast's average and high, as the Events tab reads them; `null` with no forecast yet. */
  forecastAvg: number | null;
  forecastHigh: number | null;
  /**
   * Upcoming only: the proposals' pace against last year's edition, `high`, `medium` or `low`. `null` with no previous
   * edition, no proposals yet, or once the event has started.
   */
  proposalsCompScore: string | null;
  acceptedTalks: number | null;
  totalProposals: number | null;
  /** The call for proposals' stage, e.g. `In Review`. */
  cfpStatus: string | null;
  /** Past only: registration revenue in USD, from the event revenue view; `null` for an upcoming event. */
  registrationRevenueUsd: number | null;
  /** Past only: the periods the event was held in. */
  ranges: HealthMetricsL2Range[];
}

/** `GET /api/analytics/overview-events` — upcoming events soonest first, past events newest first. */
export interface HealthMetricsOverviewEvents {
  upcoming: HealthMetricsOverviewEvent[];
  past: HealthMetricsOverviewEvent[];
  /** True when the read hit its row cap, so a list may be short. */
  truncated: boolean;
}

/** The board's meetings in one period. Attendance is 0–1; the `ChangePct` fields are fractions. */
export interface HealthMetricsOverviewBoardPeriod {
  meetings: number | null;
  meetingsChangePct: number | null;
  avgAttendancePct: number | null;
  avgAttendanceChangePct: number | null;
}

/** One board member's attendance in a period they were invited to; `attendancePct` is 0–1. */
export interface HealthMetricsOverviewBoardAttendance {
  invited: number;
  attended: number | null;
  attendancePct: number | null;
}

/** One board member; `attendance` holds only the periods they were invited in. */
export interface HealthMetricsOverviewBoardMember {
  key: string;
  name: string;
  jobTitle: string | null;
  organization: string | null;
  logoUrl: string | null;
  /** `null` keeps the initials avatar. */
  photoUrl: string | null;
  /** `YYYY-MM-DD`. */
  lastAttendedDate: string | null;
  attendance: Partial<Record<HealthMetricsL2Range, HealthMetricsOverviewBoardAttendance>>;
}

/** `GET /api/analytics/overview-board`; a `null` period has no board row. */
export interface HealthMetricsOverviewBoard {
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewBoardPeriod | null>;
  members: HealthMetricsOverviewBoardMember[];
}

/** One period's contributors. */
export interface HealthMetricsOverviewCodePeriod {
  contributors: number | null;
  newContributors: number | null;
}

/** `GET /api/analytics/overview-code` — contributors per period and the all-time roles. */
export interface HealthMetricsOverviewCode {
  measured: boolean;
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewCodePeriod>;
  committers: number | null;
  maintainers: number | null;
  reviewers: number | null;
}

/** One period's newsletter figures; rates are 0–1 shares, growth a fraction of the baseline's subscribers. */
export interface HealthMetricsOverviewNewsletterPeriod {
  subscribers: number | null;
  subscribersGrowth: number | null;
  /** ISO date the growth is measured from. */
  growthBaselineDate: string | null;
  newslettersSent: number | null;
  avgOpenRate: number | null;
  avgClickToOpenRate: number | null;
  highEngagement: number | null;
  mediumEngagement: number | null;
  lowEngagement: number | null;
  /** Each level's 0–1 share of the three, as the view computes it. */
  highEngagementShare: number | null;
  mediumEngagementShare: number | null;
  lowEngagementShare: number | null;
  /** How many newsletters the High / Medium / Low split is based on. */
  newslettersConsidered: number | null;
  mostEngagingName: string | null;
  mostEngagingClickToOpenRate: number | null;
}

/** One sent newsletter with engagement data; both rates are 0–1 shares of its recipients. */
export interface HealthMetricsOverviewNewsletterSend {
  key: string;
  name: string;
  /** ISO date. */
  sentDate: string | null;
  openRate: number | null;
  clickRate: number | null;
}

/** `GET /api/analytics/overview-newsletters` — the summary per period and every newsletter with engagement data. */
export interface HealthMetricsOverviewNewsletters {
  measured: boolean;
  periods: Record<HealthMetricsL2Range, HealthMetricsOverviewNewsletterPeriod | null>;
  newsletters: HealthMetricsOverviewNewsletterSend[];
}

/** Where a card's read stands: loading until the first foundation resolves, then ready or failed. */
export type HealthMetricsOverviewCardStatus = 'loading' | 'failed' | 'ready';

/** An "Explore …" link into a Level 2 tab section; `queryParams` clears the section's filters on arrival. */
export interface HealthMetricsOverviewExploreLink {
  label: string;
  commands: readonly string[];
  /** The section to land on; none opens the page at the top. */
  fragment?: string;
  queryParams: Readonly<Record<string, string | null>>;
  /** Leaves Health Metrics: `queryParams` replace the current ones instead of merging into them. */
  replaceQueryParams?: boolean;
}

/** A card's empty state as shown: an icon tile, a title, then one sentence or a short list of reasons. */
export interface HealthMetricsOverviewEmptyCopy {
  icon: string;
  title: string;
  /** One sentence; empty when the reasons list stands in for it. */
  text: string;
  reasons: readonly string[];
}

/** An empty state's words for one period; in a past year's copy, `{Y}` stands for the year. */
export interface HealthMetricsOverviewEmptyPeriodCopy {
  title: string;
  text: string;
  reasons: readonly string[];
}

/** A card's empty state for YTD and for a past year, word for word from the design. */
export interface HealthMetricsOverviewEmptyStateCopy {
  icon: string;
  ytd: HealthMetricsOverviewEmptyPeriodCopy;
  /** None for a card that shows today's figures whatever the period, so it always speaks of today. */
  past?: HealthMetricsOverviewEmptyPeriodCopy;
}

/** A change against the year before: the arrow follows the figure, the colour whether that is good. */
export interface HealthMetricsOverviewDelta {
  label: string;
  direction: 'up' | 'down';
  good: boolean;
  /** Muted context after the change, such as " since Jan". */
  suffix?: string;
}

/** A labelled KPI figure, with an optional change and a note under it. */
export interface HealthMetricsOverviewKpiView {
  key: string;
  label: string;
  value: string;
  delta: HealthMetricsOverviewDelta | null;
  note: string;
  /** The label's help tooltip, where the design gives one. */
  tip?: string;
}

/** One ring of the engagement donut, as SVG `stroke-dasharray` / `stroke-dashoffset` values. */
export interface HealthMetricsOverviewDonutSegmentView {
  key: string;
  stroke: string;
  dashArray: string;
  dashOffset: string;
}

/** One High / Medium / Low row beside the donut. */
export interface HealthMetricsOverviewEngagementRowView {
  key: string;
  label: string;
  dotClass: string;
  countLabel: string;
  pctLabel: string;
}

/** One half of the participating companies card: members or non-members. */
export interface HealthMetricsOverviewOrgsHalfView {
  key: 'members' | 'non-members';
  kpis: HealthMetricsOverviewKpiView[];
  engagementLabel: string;
  /** Empty when the period has no engagement split, so the donut shows its track only. */
  donut: HealthMetricsOverviewDonutSegmentView[];
  rows: HealthMetricsOverviewEngagementRowView[];
  link: HealthMetricsOverviewExploreLink;
}

export interface HealthMetricsOverviewParticipatingOrgsView {
  isEmpty: boolean;
  halves: HealthMetricsOverviewOrgsHalfView[];
}

/** One arc of the NPS gauge; the band the score falls in is drawn solid, the others faint. */
export interface HealthMetricsOverviewGaugeSegmentView {
  key: string;
  path: string;
  /** Full color for the segment holding the score, the color mixed toward white for the rest. */
  stroke: string;
}

/** A round end cap of the gauge, at -100 or +100, in its segment's color. */
export interface HealthMetricsOverviewGaugeCapView {
  key: string;
  x: string;
  y: string;
  fill: string;
}

/** One "Label: value" part of a card's meta line under its title. */
export interface HealthMetricsOverviewMetaPart {
  label: string;
  value: string;
}

/** One Promoters / Passives / Detractors row. */
export interface HealthMetricsOverviewNpsRowView {
  key: string;
  label: string;
  range: string;
  dotClass: string;
  countLabel: string;
  pctLabel: string;
}

export interface HealthMetricsOverviewNpsView {
  isEmpty: boolean;
  /** "Latest NPS: Q2 2026 · Audience: Board · Responses: 15 of 22 (68%)". */
  meta: HealthMetricsOverviewMetaPart[];
  scoreLabel: string;
  delta: HealthMetricsOverviewDelta | null;
  segments: HealthMetricsOverviewGaugeSegmentView[];
  caps: HealthMetricsOverviewGaugeCapView[];
  /** The needle's tip; `null` without a score, so no needle is drawn. */
  needle: { x: string; y: string } | null;
  ariaLabel: string;
  rows: HealthMetricsOverviewNpsRowView[];
  noResponseLabel: string;
}

/** One tier row; `rateWidthPct` and the card's `overallPct` share the 0–100 axis. */
export interface HealthMetricsOverviewChurnTierView {
  key: string;
  label: string;
  /** The tier icon for Diamond, Platinum, Gold and Silver. */
  tier: HealthMetricsMembersReservedTier | null;
  rateLabel: string;
  rateWidthPct: number;
  lostLabel: string;
  valueLabel: string;
  /** The tier's place in the view's rank, highest first, so a Tier sort follows the view rather than a client list. */
  tierRank: number;
  churnRatePct: number | null;
  membershipsLost: number | null;
  valueLostUsd: number | null;
}

/** The churn table's sortable columns. */
export type HealthMetricsOverviewChurnSortKey = 'tier' | 'rate' | 'lost' | 'value';

export interface HealthMetricsOverviewChurnView {
  isEmpty: boolean;
  kpis: HealthMetricsOverviewKpiView[];
  tiers: HealthMetricsOverviewChurnTierView[];
  overallPct: number;
  overallLabel: string;
}

/** One risk band of the outstanding balance. */
export interface HealthMetricsOverviewBalanceRowView {
  key: 'high' | 'medium';
  label: string;
  daysLabel: string;
  dotClass: string;
  widthPct: number;
  membersLabel: string;
  amountLabel: string;
  members: number | null;
  amountUsd: number | null;
}

/** The balance table's sortable columns. */
export type HealthMetricsOverviewBalanceSortKey = 'risk' | 'members' | 'amount';

export interface HealthMetricsOverviewBalanceView {
  isEmpty: boolean;
  /** A measured zero balance; a missing one is unknown, not paid. */
  isPaidInFull: boolean;
  totalLabel: string;
  overdueMembersLabel: string;
  atRiskLabel: string;
  /** The "{N} at risk of churn" tag shows only when the period has high-risk members. */
  showAtRisk: boolean;
  rows: HealthMetricsOverviewBalanceRowView[];
}

/** An event's registration status: its name, the bar's fill and the ring's level. */
export interface HealthMetricsOverviewEventStatus {
  label: string;
  fillClass: string;
  level: 'high' | 'mid' | 'low';
}

/**
 * The same progress as a ring, for a narrow table: the status as the ring's level, blue with none, grey with no forecast
 * yet, an outline with no goal.
 */
export interface HealthMetricsOverviewEventGaugeView {
  tone: 'level' | 'accent' | 'muted';
  level: 'high' | 'mid' | 'low' | null;
  empty: boolean;
  /** The count is unknown, so the ring, which would read as a measured 0%, stays out of the accessibility tree. */
  unmeasured: boolean;
}

/**
 * A count over a bar: the figure, then "Goal: 1,000" or "Received: 185" at the right (`sideLabel`, `sideValue`), and the
 * bar's width and fill. `neutral` is the design's no-goal bar: a white, outlined track with no fill. `gauge` draws the
 * same progress as a ring for a narrow table.
 */
export interface HealthMetricsOverviewEventBarView {
  countLabel: string;
  sideLabel: string;
  /** Empty when the side text has no value, as "No goal set" doesn't. */
  sideValue: string;
  widthPct: number;
  barClass: string;
  neutral: boolean;
  gauge: HealthMetricsOverviewEventGaugeView;
  /** The stacked list's value, e.g. "620 (Goal: 1,000)", "620 (No goal set)" or "40 (Received: 185)". */
  compactValue: string;
  /** The stacked list's 3px left line, coloured by status only: gray-200 with none. */
  lineClass: string;
}

/** The bar's fill carries the status, with no badge; `statusLabel` names it for screen readers, `null` without one. */
export interface HealthMetricsOverviewEventRegistrationsView extends HealthMetricsOverviewEventBarView {
  statusLabel: string | null;
}

/** Accepted speaking proposals as a bar when there are proposals, otherwise the call for proposals' stage. */
export interface HealthMetricsOverviewEventTalksView extends HealthMetricsOverviewEventBarView {
  hasProposals: boolean;
  note: string;
  /** An upcoming event's proposals pace, named for screen readers; `null` without one. */
  statusLabel: string | null;
}

export interface HealthMetricsOverviewEventRowView {
  eventId: string;
  name: string;
  meta: string;
  /** Past events read their history, upcoming ones their forecast. */
  isPast: boolean;
  /** The tab the row itself opens the dialog on: Snapshot for a held event with no registration data, else the trend. */
  openTab: HealthMetricsOverviewEventDialogTab;
  /** The badge after the name: "Next year" for an event that starts next calendar year, the year itself for a later one, else `null`. */
  yearBadge: string | null;
  registrations: HealthMetricsOverviewEventRegistrationsView;
  talks: HealthMetricsOverviewEventTalksView;
  /** Raw counts for sorting; `null` is unmeasured, and `acceptedTalks` is `null` when the cell shows a note, not a count. */
  registrationsCount: number | null;
  acceptedTalks: number | null;
}

/** The events table's sortable columns; the actions column does not sort. */
export type HealthMetricsOverviewEventsSortKey = 'event' | 'registrations' | 'talks';

/** The period's events, split into held and upcoming for the stacked bar. */
export interface HealthMetricsOverviewEventsTotalView {
  value: string;
  delta: HealthMetricsOverviewDelta | null;
  pastLabel: string;
  /**
   * For YTD, every upcoming event in any year with how many fall after this year, e.g. "10 (includes 6 next year)", or
   * this year's count when the any-year count is unmeasured; "0" for a completed year.
   */
  upcomingLabel: string;
  pastPct: number;
  upcomingPct: number;
}

export interface HealthMetricsOverviewSponsorshipView {
  valueLabel: string;
  hasGoal: boolean;
  goalLabel: string;
  widthPct: number;
  barClass: string;
  progressLabel: string;
}

export interface HealthMetricsOverviewEventsView {
  isEmpty: boolean;
  total: HealthMetricsOverviewEventsTotalView;
  sponsorship: HealthMetricsOverviewSponsorshipView;
  listTitle: string;
  listInfo: string;
  rows: HealthMetricsOverviewEventRowView[];
  /** The status legend: the upcoming names this year, the outcome's words in a past year. */
  legend: HealthMetricsEventLegendItem[];
}

/** One program bar; `widthPct` is relative to the largest program. */
export interface HealthMetricsOverviewTrainingItemView {
  key: string;
  label: string;
  valueLabel: string;
  widthPct: number;
  shareLabel: string;
}

/** What the training card measures. */
export type HealthMetricsOverviewTrainingMetric = 'enrollments' | 'revenue';

export interface HealthMetricsOverviewTrainingView {
  isEmpty: boolean;
  totalLabel: string;
  metricLabel: string;
  /** "No goal set" in YTD without a goal; `null` for a past year, which models no goal. */
  goalLabel: string | null;
  /** YTD with no goal: the arc is an outlined track with no progress. */
  noGoal: boolean;
  trackPath: string;
  progressPath: string;
  ariaLabel: string;
  items: HealthMetricsOverviewTrainingItemView[];
}

/** One all-time role segment and legend entry. */
export interface HealthMetricsOverviewCodeRoleView {
  key: string;
  label: string;
  valueLabel: string;
  widthPct: number;
  colorClass: string;
}

export interface HealthMetricsOverviewCodeView {
  isEmpty: boolean;
  kpis: HealthMetricsOverviewKpiView[];
  roles: HealthMetricsOverviewCodeRoleView[];
}

/** One newsletter's points and hover column on the rate chart; positions are percentages of the plot, `y` from the top. */
export interface HealthMetricsOverviewNewsletterPointView {
  key: string;
  xPct: string;
  /** The hover column: an equal share of the plot centred on the points, cut off at the plot's edges. */
  columnLeftPct: string;
  columnWidthPct: string;
  /** Where the points, hairline and popover sit across the column; 50 except in a column cut off at an edge. */
  pointOffsetPct: string;
  openYPct: string;
  /** Empty when the newsletter has no click rate, which draws no click point. */
  clickYPct: string;
  /** The latest newsletter's points are larger. */
  latest: boolean;
  /** "Name, Mon D, YYYY: open rate N%, click rate N%", the column's screen-reader text. */
  ariaLabel: string;
  tip: HealthMetricsChartTipView;
}

/** A sent-month label centred under a newsletter's points. */
export interface HealthMetricsOverviewNewsletterTickView {
  label: string;
  xPct: string;
}

/**
 * Where an open chart popover sits, as CSS offsets inside its column: beside the point on either side, or shifted to stay
 * on a screen too narrow for both. One of `left` and `right` is set.
 */
export interface HealthMetricsOverviewChartTipPlacement {
  index: number;
  left: string | null;
  right: string | null;
}

/** The open and click rate lines, in a 600 × 200 viewBox drawn without keeping its aspect ratio. */
export interface HealthMetricsOverviewNewsletterChartView {
  openPath: string;
  openAreaPath: string;
  clickPath: string;
  points: HealthMetricsOverviewNewsletterPointView[];
  /** One label per newsletter. */
  ticks: HealthMetricsOverviewNewsletterTickView[];
  /** The first newsletter of each month only, for a plot too narrow for every label. */
  monthTicks: HealthMetricsOverviewNewsletterTickView[];
}

/** One High / Medium / Low row of the subscriber engagement split. */
export interface HealthMetricsOverviewNewsletterEngagementRowView {
  key: 'high' | 'medium' | 'low';
  label: string;
  description: string;
  dotClass: string;
  countLabel: string;
  pctLabel: string;
  /** The segment's share of the bar, as its flex-grow ratio; 0 draws none. */
  widthPct: number;
}

export interface HealthMetricsOverviewNewsletterView {
  isEmpty: boolean;
  kpis: HealthMetricsOverviewKpiView[];
  /** `null` when no newsletter in the period carries engagement data. */
  chart: HealthMetricsOverviewNewsletterChartView | null;
  /** "Based on opens and clicks across the last N newsletters"; empty when the view gives no count. */
  engagementBasis: string;
  engagement: HealthMetricsOverviewNewsletterEngagementRowView[];
  mostEngaging: { name: string; rateLabel: string } | null;
}

/** The board table's sortable columns: name, company, attendance and the last meeting attended. */
export type HealthMetricsOverviewBoardSortKey = 'name' | 'org' | 'att' | 'last';

export interface HealthMetricsOverviewBoardRowView {
  key: string;
  name: string;
  initials: string;
  /** Empty keeps the initials. */
  photoUrl: string;
  title: string;
  organization: string;
  organizationInitial: string;
  logoUrl: string | null;
  attendedLabel: string;
  pctLabel: string;
  /** 0–1, for sorting. */
  attendance: number;
  widthPct: number;
  barClass: string;
  lastAttendedLabel: string;
  /** `YYYY-MM-DD`, for sorting; `null` when never attended. */
  lastAttendedDate: string | null;
}

export interface HealthMetricsOverviewBoardView {
  isEmpty: boolean;
  kpis: HealthMetricsOverviewKpiView[];
  rows: HealthMetricsOverviewBoardRowView[];
}

/** A trend dialog figure; the predicted one carries its range as a small high and low stack. */
export interface HealthMetricsOverviewTrendKpiView {
  key: string;
  label: string;
  value: string;
  /** The predicted range beside the prediction, as "High:" and "Low:" lines. */
  range: { high: string; low: string } | null;
  /** A question-mark tooltip after the label; `null` without one. */
  tip: string | null;
  /** Muted words after the value, such as "of goal" after a goal progress; `null` without any. */
  aside: string | null;
  /** The value's colour: `up` green and `down` red, as a change against last year reads; `null` for the default ink. */
  tone: 'up' | 'down' | null;
  /** A line under the value on a phone only, such as "2025: 430" when the change beside it is hidden there; `null` without one. */
  phoneSub: string | null;
  /** Hidden on a phone, where another metric's `phoneSub` carries what it says. */
  phoneHidden: boolean;
}

/** The chart legend: this year's line, last year's (`null` when none is drawn), and whether a forecast is drawn. */
export interface HealthMetricsOverviewTrendLegendView {
  /** "This year", or the edition year (e.g. "2026") for a past event; `null` with no line of this year's drawn. */
  thisYear: string | null;
  /** "Last year", or the edition year before (e.g. "2025") for a past event; `null` with no last-year line. */
  lastYear: string | null;
  /** The Predicted entry, shown only when a forecast is drawn. */
  predicted: boolean;
  /** The Predicted range entry, shown only when the forecast's band of highs and lows is drawn too. */
  predictedRange: boolean;
}

/** An axis tick: its label and where it sits, as a percentage of the plot. */
export interface HealthMetricsOverviewTrendTickView {
  label: string;
  pct: string;
}

/** A y-axis tick, which also draws a gridline at its y on the 600×220 canvas. */
export interface HealthMetricsOverviewTrendYTickView extends HealthMetricsOverviewTrendTickView {
  y: string;
}

/** The chart's visible span, as day indexes from the window's first day (0, 180 days out) to the event day (180). */
export interface HealthMetricsOverviewTrendWindow {
  start: number;
  end: number;
}

/** A drag on the trend's navigator: by a handle or the span itself, from which pointer x, and the span when it began. */
export interface HealthMetricsOverviewTrendDrag {
  kind: 'start' | 'end' | 'pan';
  x: number;
  /** The navigator's width in px, to turn the pointer's travel into days. */
  width: number;
  from: HealthMetricsOverviewTrendWindow;
}

/** The strip under the chart: the whole window's lines on their own scale, and the visible span picked out over them. */
export interface HealthMetricsOverviewTrendNavigatorView {
  currentAreaPath: string;
  currentPath: string;
  lastYearPath: string;
  predictedPath: string;
  /** Where the visible span starts and how wide it is, as percentages of the strip. */
  selectionLeftPct: string;
  selectionWidthPct: string;
  /** The dimmed strip right of the span. */
  dimRightPct: string;
  ticks: HealthMetricsOverviewTrendTickView[];
}

/** The registration trend tab: its figures, axis ticks and chart paths on the 600×220 viewBox, over the visible span. */
export interface HealthMetricsOverviewTrendView {
  /**
   * Current, Same point last year and Predicted; a started event's Current registrations, Goal and Goal progress; or a
   * past event's Registrations, its change against the edition before, and Registration revenue.
   */
  kpis: HealthMetricsOverviewTrendKpiView[];
  legend: HealthMetricsOverviewTrendLegendView;
  yTicks: HealthMetricsOverviewTrendYTickView[];
  xTicks: HealthMetricsOverviewTrendTickView[];
  currentPath: string;
  lastYearPath: string;
  predictedPath: string;
  bandPath: string;
  /** The predicted range's top edge (the highs) and bottom edge (the lows). */
  bandHighPath: string;
  bandLowPath: string;
  /** Up to today, the area where this year runs ahead of last year, and where it runs behind. */
  aheadPath: string;
  behindPath: string;
  /** `null` when today is outside the visible span, for a past event, or with no actuals. */
  todayX: string | null;
  /** Where the "Today" label sits, as a percentage of the plot's width. */
  todayPct: string | null;
  /** The registration goal's dashed line; `null` without a goal, or when it sits far above the visible lines. */
  goalY: string | null;
  /** Where the goal's inline label sits, as a percentage of the plot's height. */
  goalPct: string | null;
  /** e.g. "Registration goal: 10,000". */
  goalLabel: string | null;
  /** The span drawn, and the best fit the chart opens on; they differ once the reader moves the window. */
  window: HealthMetricsOverviewTrendWindow;
  fitWindow: HealthMetricsOverviewTrendWindow;
  navigator: HealthMetricsOverviewTrendNavigatorView;
}

/** One Overview card's read: the response once it lands, and where the read stands. */
export interface HealthMetricsOverviewCardRead<T> {
  data: Signal<T | null>;
  status: Signal<HealthMetricsOverviewCardStatus>;
}

/** The event dialog's tabs. */
export type HealthMetricsOverviewEventDialogTab = 'trend' | 'snapshot';

/** What the events card hands the event dialog: the event, whether it is past (no forecast), and the tab to open on. */
export interface HealthMetricsOverviewEventDialogData {
  event: HealthMetricsOverviewEvent;
  isPast: boolean;
  tab: HealthMetricsOverviewEventDialogTab;
}

/** What the registration trend needs of its event: the Overview's event, or the Events forecast's, mapped onto it. */
export type HealthMetricsEventTrendEvent = Pick<
  HealthMetricsOverviewEvent,
  'eventId' | 'startDate' | 'registrations' | 'registrationsGoal' | 'registrationRevenueUsd'
>;

/** The event dialog's trend read: an upcoming event's forecast headline and curve, or a past event's history alone. */
export interface HealthMetricsOverviewEventTrendReads {
  forecast: HealthMetricsEventsForecast | null;
  curve: HealthMetricsEventsForecastCurve;
}

/** One badge in the event dialog's header. */
export interface HealthMetricsOverviewEventDialogBadgeView {
  label: string;
  icon: string;
  variant: UiBadgeVariant;
  tone: UiBadgeTone;
}

/** The event dialog's header badges: the registration goal, and the days left (`null` until an upcoming event's are read). */
export interface HealthMetricsOverviewEventDialogBadgesView {
  goal: HealthMetricsOverviewEventDialogBadgeView;
  days: HealthMetricsOverviewEventDialogBadgeView | null;
}

/** A Snapshot row's change badge, e.g. `+139 (74%)`, or `No change`. */
export interface HealthMetricsOverviewSnapshotChangeView {
  label: string;
  tone: UiBadgeTone;
  /** A solid circle arrow; `null` for no change. */
  icon: string | null;
  /** The change's colour as phone text under today's value: `text-emerald-600`, `text-red-600` or `text-gray-500`. */
  inkClass: string;
}

/** One Snapshot row: the level at the window's start and at its end, and the change between. */
export interface HealthMetricsOverviewSnapshotRowView {
  key: string;
  label: string;
  tip: string | null;
  startLabel: string;
  endLabel: string;
  change: HealthMetricsOverviewSnapshotChangeView;
  /** The Totals row, set off by a dark divider above it. */
  totals: boolean;
}

/** One Snapshot table, with the dates its two columns stand for. */
export interface HealthMetricsOverviewSnapshotSectionView {
  key: 'registration' | 'sponsorship';
  title: string;
  /** e.g. `Oct 25, 2026`. */
  startHeader: string;
  /** The phone header, e.g. `Oct 25, 26`. */
  startHeaderShort: string;
  /** e.g. `Nov 4, 2026 (today)`. */
  endHeader: string;
  /** e.g. `Nov 4, 26 (today)`. */
  endHeaderShort: string;
  rows: HealthMetricsOverviewSnapshotRowView[];
  /** Shown below the rows when no package has sold. */
  emptyCopy: string | null;
}

/** How a KPI strip lays out at its measured width: one row, two per row (`grid`), or one stacked column. */
export type HealthMetricsOverviewKpiStripLayout = 'row' | 'stack' | 'grid';
