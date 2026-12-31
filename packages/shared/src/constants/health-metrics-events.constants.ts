// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ASSIGNED_COUNTRY_CODES } from './campaign.constants';
import { lfxColors } from './colors.constants';
import { HEALTH_METRICS_COUNTRY_NAME_EXTRAS } from './health-metrics-world-map.constants';
import { HEALTH_METRICS_L2_EMPTY_SOURCES } from './health-metrics-l2.constants';
import type {
  HealthMetricsEventPhase,
  HealthMetricsEventStatus,
  HealthMetricsEventsAtAGlance,
  HealthMetricsEventsAtAGlanceSortKey,
  HealthMetricsEventsForecast,
  HealthMetricsEventsForecastCurve,
  HealthMetricsEventsForecastStatus,
  HealthMetricsEventsForecastSortKey,
  HealthMetricsEventsGeography,
  HealthMetricsEventsOrganizations,
  HealthMetricsEventsOrganizationsSegmentOption,
  HealthMetricsEventsOrganizationsSortKey,
  HealthMetricsEventsPast,
  HealthMetricsEventsPastSortKey,
  HealthMetricsEventsPastStatus,
  HealthMetricsEventsQueryParams,
  HealthMetricsEventsRegistrationsGrowth,
  HealthMetricsEventsRegistrationsGrowthMetricOption,
  HealthMetricsEventsRevenue,
  HealthMetricsEventsRevenueSortKey,
  HealthMetricsEventsSectionKey,
  HealthMetricsEventsSnapshot,
  HealthMetricsEventsSnapshotPeriodOption,
  HealthMetricsEventsSpeakerProposalsFilterOption,
  HealthMetricsEventsSpeakerProposalSortKey,
  HealthMetricsEventsSpeakers,
  HealthMetricsEventsSpeakersListOption,
  HealthMetricsEventsSponsorship,
} from '../interfaces/health-metrics-events.interface';
import type { HealthMetricsSortColumn, HealthMetricsTableSort } from '../interfaces/health-metrics-table.interface';
import type { HealthMetricsL2Blank, HealthMetricsL2Range, HealthMetricsL2Section } from '../interfaces/health-metrics-l2.interface';
import type { HealthMetricsColumnChartSeries } from '../interfaces/health-metrics-column-chart.interface';
import type { UiBadgeTone } from '../interfaces/uikit.interface';

/**
 * The nine Events sections in render order. `key` is the section's URL fragment and the scroll-spy
 * allowlist; the DOM id is `sec-evt-<key>`.
 */
export const HEALTH_METRICS_EVENTS_SECTIONS = [
  {
    key: 'forecast',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Registration forecast',
    heading: 'Registration forecast',
    description: 'Will each upcoming event reach its registration goal?',
  },
  {
    key: 'past',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Past events',
    heading: 'Past events',
    description: 'How closed events ended against their goals.',
  },
  {
    key: 'kpi',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'At a glance',
    heading: 'Events at a glance',
    description: "How this year's events compare with last year.",
  },
  {
    key: 'reg',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event, snapshot: true },
    label: 'Registrations & growth',
    heading: 'Registrations & growth',
    description: 'How turnout has changed year to year, in person and online.',
  },
  {
    key: 'rev',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Revenue',
    heading: 'Event revenue',
    description: 'Ticket and sponsor income per event, against goal.',
    provisional: true,
  },
  {
    key: 'spon',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Sponsorship',
    heading: 'Sponsorship',
    description: 'How much sponsors paid, and which packages sold best.',
    provisional: true,
  },
  {
    key: 'spk',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Speakers & proposals',
    heading: 'Speakers & proposals',
    description: 'How many talks were submitted, and how many got in.',
  },
  {
    key: 'orgs',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Companies',
    heading: 'Companies at events',
    description: 'Which companies attend, sponsor and speak most.',
  },
  {
    key: 'geo',
    empty: { icon: 'fa-light fa-ticket', source: HEALTH_METRICS_L2_EMPTY_SOURCES.event },
    label: 'Geographic distribution',
    heading: 'Geographic distribution',
    description: 'Where in the world registrations come from.',
  },
] as const satisfies readonly HealthMetricsL2Section[];

/** The tab's blank card, shown in place of every section when none has data for the period. */
export const HEALTH_METRICS_EVENTS_BLANK: HealthMetricsL2Blank = {
  icon: 'fa-light fa-ticket',
  noun: 'event',
  lead: 'Event results appear once the foundation has events on the calendar.',
  reasons: [
    'No event has been scheduled for the foundation yet',
    'Events run under another foundation are counted there',
    'Your LF Events contact can help plan one',
  ],
  pastActivity: 'event activity',
};

/** Prefix for a section's DOM id; the fragment is the bare section key. */
export const HEALTH_METRICS_EVENTS_SECTION_ID_PREFIX = 'sec-evt-';

/** Sections that only apply in year to date: the tab hides them, and their sub-nav entries, for a completed year. */
export const HEALTH_METRICS_EVENTS_YTD_ONLY_SECTIONS: readonly HealthMetricsEventsSectionKey[] = ['forecast'];

/** Sections whose body reads data, so a deep link waits for them. Each section's issue adds its key. */
export const HEALTH_METRICS_EVENTS_DATA_SECTIONS = [
  'kpi',
  'forecast',
  'past',
  'reg',
  'rev',
  'spon',
  'spk',
  'orgs',
  'geo',
] as const satisfies readonly HealthMetricsEventsSectionKey[];

/** Query params the Events sections read; `event` lets a finding link open one event's forecast. */
export const HEALTH_METRICS_EVENTS_QUERY_PARAMS = {
  forecastEvent: 'event',
  orgSegment: 'orgSegment',
  orgSearch: 'orgSearch',
  orgPage: 'orgPage',
} as const satisfies Record<string, keyof HealthMetricsEventsQueryParams>;

/**
 * A started event's registrations as a share of its goal: at or above `reached` it is on track (a past event reached its
 * goal), at or above `nearMiss` at risk (just missed), below that action required (missed).
 */
export const HEALTH_METRICS_EVENT_GOAL_SHARES = { reached: 1, nearMiss: 0.85 } as const;

/** A started event's badge and caption: "Happening now", or "Last day today" on its last day. */
export const HEALTH_METRICS_EVENT_PHASE_LABELS: Readonly<Record<Exclude<HealthMetricsEventPhase, 'upcoming'>, string>> = {
  'in-progress': 'Happening now',
  'last-day': 'Last day today',
};

/** The shared event status under the forecast card's own status names. */
export const HEALTH_METRICS_EVENTS_FORECAST_STATUS_BY_EVENT_STATUS: Readonly<Record<HealthMetricsEventStatus, HealthMetricsEventsForecastStatus>> = {
  onTrack: 'on-track',
  atRisk: 'at-risk',
  action: 'action',
};

/** The shared goal rule's status as a closed event's pill. */
export const HEALTH_METRICS_EVENTS_PAST_STATUS_BY_EVENT_STATUS: Readonly<Record<HealthMetricsEventStatus, HealthMetricsEventsPastStatus>> = {
  onTrack: 'hit',
  atRisk: 'near-miss',
  action: 'missed',
};

/**
 * The goal bar by the forecast against the goal (EVT-01): its fill, gray with no forecast, and the words a screen reader
 * hears in place of the colour.
 */
export const HEALTH_METRICS_EVENTS_FORECAST_PACES = {
  action: { fillClass: 'bg-red-400', label: 'Action required' },
  atRisk: { fillClass: 'bg-amber-400', label: 'At risk' },
  onTrack: { fillClass: 'bg-emerald-500', label: 'On track' },
  none: { fillClass: 'bg-gray-400', label: 'No forecast' },
} as const;

/**
 * The tooltip beside the forecast card's upcoming list title. Its "when included" refers to the Events tab's planned
 * next-year toggle (#7693); until then next year's events are always listed.
 */
export const HEALTH_METRICS_EVENTS_FORECAST_UPCOMING_TIP =
  'Events that haven’t ended yet and are open for registrations, this year and, when included, next year.\n\n(Source: Salesforce)';

/** The upcoming list's legend order; No forecast shows only when a listed event has a goal but no forecast yet. */
export const HEALTH_METRICS_EVENTS_FORECAST_LEGEND_ORDER = ['onTrack', 'atRisk', 'action', 'none'] as const;

/** A forecast this many times its goal reads as a stale goal, not an over-performing event. */
export const HEALTH_METRICS_EVENTS_FORECAST_STALE_GOAL_RATIO = 3;

/** Goal and forecast this far apart, either way, is a data-entry problem: the verdict, sort and sub-nav count withhold the pace. */
export const HEALTH_METRICS_EVENTS_FORECAST_WITHHELD_GOAL_RATIO = 10;

/** Words in an event's city or location that dbt reads as a virtual event; such a city names no place. */
export const HEALTH_METRICS_EVENTS_VIRTUAL_PLACE_TERMS: readonly string[] = ['online', 'virtual'];

/** Rows per page of the Events tab's past events and revenue by event. */
export const HEALTH_METRICS_EVENTS_TABLE_PAGE_SIZE = 10;

/** The at-a-glance tooltip on Participating companies. */
export const HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPANIES_TIP = 'Companies that sent at least one registrant to an event this period.';

/** Upcoming events read per foundation; one past it tells a full scope from a truncated one. */
export const HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP = 200;

/** Read-failed / no-foundation value: no events, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_FORECAST_UNMEASURED: HealthMetricsEventsForecast = { events: [] };

/** Read-failed / no-event value for the curve: no formats, which the chart renders as no curve. */
export const HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED: HealthMetricsEventsForecastCurve = { eventId: '', formats: [], isNewEvent: false };

/** Status pills for a closed event, as design-system badges, by its registrations against its goal; `unmeasured` has no count. */
export const HEALTH_METRICS_EVENTS_PAST_STATUSES = {
  hit: { label: 'Goal reached', tone: 'success' },
  'near-miss': { label: 'Just missed', tone: 'warning' },
  missed: { label: 'Goal missed', tone: 'danger' },
  'no-goal': { label: 'No goal set', tone: 'neutral' },
  unmeasured: { label: 'Not tracked', tone: 'neutral' },
} as const satisfies Record<string, { label: string; tone: UiBadgeTone }>;

/**
 * Closed events read per foundation across the four periods; one past it flags a truncated read.
 * The largest foundation reads under 100, so a truncated read would only drop the oldest rows.
 */
export const HEALTH_METRICS_EVENTS_PAST_EVENT_CAP = 500;

/** Read-failed / no-foundation value: no periods and no events, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_PAST_UNMEASURED: HealthMetricsEventsPast = { periods: [], events: [] };

/** The periods the at-a-glance view compares with the year before; the two oldest carry no change columns. */
export const HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES: readonly HealthMetricsL2Range[] = ['YTD', 'COMPLETED_YEAR'];

/** Read-failed / no-foundation value: no periods, and `hasEvents` stays true so a failure never reads as a foundation without events. */
export const HEALTH_METRICS_EVENTS_AT_A_GLANCE_UNMEASURED: HealthMetricsEventsAtAGlance = {
  periods: [],
  upcomingEvents: null,
  upcomingEventsAnyYear: null,
  hasEvents: true,
};

/** Years read per foundation; one past it flags a truncated read. The longest history spans under ten. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP = 100;

/** Read-failed / no-foundation value: no years, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_UNMEASURED: HealthMetricsEventsRegistrationsGrowth = { years: [] };

/** Registrations & growth's header switch; the first option is the default. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_METRIC_OPTIONS: readonly HealthMetricsEventsRegistrationsGrowthMetricOption[] = [
  { id: 'registrations', label: 'Registrations' },
  { id: 'attendees', label: 'Attendees' },
];

/** Lower bound of the plausible year window; earlier years are dropped as bad data, so one stray row cannot fill decades of gap years. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR = 2000;

/** Upper bound of that window, as years past the current UTC year. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD = 5;

/** The icon before a sponsorship package that is not a Diamond, Platinum, Gold or Silver tier. */
export const HEALTH_METRICS_EVENTS_SPONSORSHIP_PACKAGE_ICON = 'fa-light fa-ticket';

/** Registrations & growth's stacked series, bottom up: in-person blue-500, virtual violet-500. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_SERIES: readonly HealthMetricsColumnChartSeries[] = [
  { key: 'in-person', label: 'In-person', color: lfxColors.blue[500] },
  { key: 'virtual', label: 'Virtual', color: lfxColors.violet[500] },
];

/** The y axis tops out at the largest total plus 8% before it rounds to a clean step. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_HEADROOM = 1.08;

/** Registrations & growth's plot height, as the design draws it. */
export const HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_HEIGHT_PX = 260;

/** The design's column width on the Events charts. */
export const HEALTH_METRICS_EVENTS_CHART_BAR_WIDTH_PX = 40;

/** Event rows read per foundation, in-period events first; one more is read so a dropped in-period event is flagged. */
export const HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP = 500;

/** Read-failed / no-foundation value: no periods and no events, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_REVENUE_UNMEASURED: HealthMetricsEventsRevenue = { periods: [], events: [], eventsMeasured: false };

/** The periods the revenue view compares with the year before; the oldest carries no change columns. */
export const HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES: readonly HealthMetricsL2Range[] = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2'];

/** Stands in for a goal set in a currency with no USD rate, so it never reads as no goal. */
export const HEALTH_METRICS_EVENTS_REVENUE_GOAL_WITHHELD = 'goal not in USD';

/** Read-failed / no-foundation value: no periods, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_UNMEASURED: HealthMetricsEventsSpeakers = { periods: [], organizations: [], proposals: [] };

/** The periods the speakers view compares with the year before; the two oldest carry no change columns. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_COMPARED_RANGES: readonly HealthMetricsL2Range[] = ['YTD', 'COMPLETED_YEAR'];

/** Companies ranked per period in Most active companies; individual speakers are left out of the ranking. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_TOP_ORGANIZATIONS = 10;

/** Recent proposals listed per period. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_RECENT_PROPOSALS = 10;

/** Status groups as the view names them, with each group's badge. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS = {
  accepted: { label: 'Accepted', viewValue: 'Accepted', tone: 'success' },
  'in-review': { label: 'In review', viewValue: 'In review', tone: 'warning' },
  declined: { label: 'Declined', viewValue: 'Declined', tone: 'danger' },
} as const satisfies Record<string, { label: string; viewValue: string; tone: UiBadgeTone }>;

/** A speaker the view flags as unaffiliated reads as this in the Company column. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_INDIVIDUAL = 'Individual';

/** Proposals by year's stacked series, bottom up: accepted blue-500, in review amber-500, declined red-500. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_SERIES: readonly HealthMetricsColumnChartSeries[] = [
  { key: 'accepted', label: 'Accepted', color: lfxColors.blue[500] },
  { key: 'in-review', label: 'In review', color: lfxColors.amber[500] },
  { key: 'declined', label: 'Declined', color: lfxColors.red[500] },
];

/** Proposals by year's plot height, as the design draws it. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_CHART_HEIGHT_PX = 200;

/** The tooltip on Unique speakers. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_UNIQUE_TIP =
  'People who presented at least one session at an event this period. A speaker with several talks counts once.';

/** The switch under the proposals chart; the first option is the default. */
export const HEALTH_METRICS_EVENTS_SPEAKERS_LIST_OPTIONS: readonly HealthMetricsEventsSpeakersListOption[] = [
  { id: 'proposals', label: 'Recent proposals' },
  { id: 'companies', label: 'Most active companies' },
];

/** Proposals per drawer page; the server caps a request at `HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE`. */
export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_PAGE_SIZE = 25;

export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE = 100;

/** The drawer's status filter: every status, then each group, as the design lists them. */
export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_STATUS_OPTIONS: readonly HealthMetricsEventsSpeakerProposalsFilterOption[] = [
  { id: '', label: 'All statuses' },
  ...Object.entries(HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS).map(([id, group]) => ({ id, label: group.label })),
];

/** The drawer's first event option. */
export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_ALL_EVENTS: HealthMetricsEventsSpeakerProposalsFilterOption = { id: '', label: 'All events' };

/** Shown for any figure the view did not measure, so a gap never reads as zero. */
export const HEALTH_METRICS_EVENTS_NOT_AVAILABLE = 'not available';

/** Read-failed / no-foundation value: no rows and no scope total, so nothing reads as zero organizations. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_UNMEASURED: HealthMetricsEventsOrganizations = { rows: [], totalRecords: 0, scopeTotal: null };

/** The segment pills over the table; the first is the default. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_SEGMENT_OPTIONS: readonly HealthMetricsEventsOrganizationsSegmentOption[] = [
  { id: 'all', label: 'All' },
  { id: 'members', label: 'Members' },
  { id: 'non-members', label: 'Non-members' },
];

/** Rows per page, as the design pages its tables; the server caps a request at `HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE`. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_PAGE_SIZE = 10;

export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE = 100;

/** Search text past this length is cut before it is bound. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_SEARCH_LENGTH = 100;

export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_SEARCH_DEBOUNCE_MS = 200;

/** The Membership cell: a member with no known tier, and a company that is not a member. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_MEMBERSHIP = { member: 'Member', nonMember: 'Non-member' } as const;

/** Read-failed / no-foundation value: no periods, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_SPONSORSHIP_UNMEASURED: HealthMetricsEventsSponsorship = { periods: [] };

/** Periods the sponsorship view models progress to goal for; the older years carry none. */
export const HEALTH_METRICS_EVENTS_SPONSORSHIP_PROGRESS_RANGES: readonly HealthMetricsL2Range[] = ['YTD', 'COMPLETED_YEAR'];

/** Read-failed / no-foundation value: no periods, which the section must not caption as measured. */
export const HEALTH_METRICS_EVENTS_GEOGRAPHY_UNMEASURED: HealthMetricsEventsGeography = { periods: [] };

/** Countries ranked in the list. */
export const HEALTH_METRICS_EVENTS_GEOGRAPHY_TOP_COUNTRIES = 5;

/** Outside the US counts every registration not from this country, as the design labels the metric. */
export const HEALTH_METRICS_EVENTS_GEOGRAPHY_HOME_CODE = 'US';

/** Codes that can key a country: every assigned ISO 3166-1 alpha-2 code, and the extra codes the map names, such as XK. */
export const HEALTH_METRICS_EVENTS_GEOGRAPHY_CODES: ReadonlySet<string> = new Set([
  ...ASSIGNED_COUNTRY_CODES,
  ...Object.keys(HEALTH_METRICS_COUNTRY_NAME_EXTRAS),
]);

/** The event dialog Snapshot's periods, as the design orders them. */
export const HEALTH_METRICS_EVENTS_SNAPSHOT_PERIODS: readonly HealthMetricsEventsSnapshotPeriodOption[] = [
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
  { value: '90d', label: '90d', days: 90 },
];

/** An event the snapshot views hold nothing for: no weeks, no packages and no revenue. */
export const HEALTH_METRICS_EVENTS_SNAPSHOT_UNMEASURED: HealthMetricsEventsSnapshot = {
  today: null,
  weeks: [],
  packages: [],
  sponsorshipRevenueUsd: 0,
  sponsorshipRevenueInPeriodUsd: { '7d': 0, '30d': 0, '90d': 0 },
};

// ── Sorting ────────────────────────────────────────────────────────────────

/** All upcoming events' sortable columns. */
export const HEALTH_METRICS_EVENTS_FORECAST_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsForecastSortKey>[] = [
  { key: 'event', kind: 'text' },
  { key: 'registrations', kind: 'number' },
];

/** All upcoming events opens on the worst pace first, the lowest share of goal reached. */
export const HEALTH_METRICS_EVENTS_FORECAST_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsEventsForecastSortKey> = {
  key: 'registrations',
  direction: 'asc',
};

/** Past events' sortable columns. */
export const HEALTH_METRICS_EVENTS_PAST_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsPastSortKey>[] = [
  { key: 'event', kind: 'date' },
  { key: 'registrations', kind: 'number' },
  { key: 'revenue', kind: 'number' },
  { key: 'status', kind: 'text' },
];

/** Past events opens on the latest event first. */
export const HEALTH_METRICS_EVENTS_PAST_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsEventsPastSortKey> = { key: 'event', direction: 'desc' };

/** At a glance's sortable columns; it opens in its list of metrics, with no arrow. */
export const HEALTH_METRICS_EVENTS_AT_A_GLANCE_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsAtAGlanceSortKey>[] = [
  { key: 'metric', kind: 'text' },
  { key: 'period', kind: 'number' },
  { key: 'comparison', kind: 'number' },
  { key: 'change', kind: 'number' },
];

/** Event revenue's sortable columns; it opens with upcoming events first, with no arrow. */
export const HEALTH_METRICS_EVENTS_REVENUE_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsRevenueSortKey>[] = [
  { key: 'event', kind: 'text' },
  { key: 'registration', kind: 'number' },
  { key: 'sponsorship', kind: 'number' },
];

/** The recent proposals table's sortable columns, which the server sorts across the whole period. */
export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSAL_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsSpeakerProposalSortKey>[] = [
  { key: 'speaker', kind: 'text' },
  { key: 'company', kind: 'text' },
  { key: 'event', kind: 'text' },
  { key: 'submitted', kind: 'date' },
  { key: 'status', kind: 'text' },
];

/** The recent proposals table opens on the most recent first. */
export const HEALTH_METRICS_EVENTS_SPEAKER_PROPOSAL_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsEventsSpeakerProposalSortKey> = {
  key: 'submitted',
  direction: 'desc',
};

/** Companies at events' sortable columns, which the server sorts across every page. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsEventsOrganizationsSortKey>[] = [
  { key: 'company', kind: 'text' },
  { key: 'membership', kind: 'tier' },
  { key: 'registrations', kind: 'number' },
  { key: 'sponsorship', kind: 'number' },
  { key: 'proposals', kind: 'number' },
  { key: 'speakers', kind: 'number' },
  { key: 'events', kind: 'number' },
];

/** Companies at events opens on the view's rank, the most registrations first. */
export const HEALTH_METRICS_EVENTS_ORGANIZATIONS_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsEventsOrganizationsSortKey> = {
  key: 'registrations',
  direction: 'desc',
};
