// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { lfxColors } from './colors.constants';
import { buildHealthMetricsYearOptions } from './dashboard-metrics.constants';
import { HEALTH_METRICS_BASE_PATH } from './health-metrics-engagement.constants';
import { HEALTH_METRICS_EVENTS_FORECAST_PACES, HEALTH_METRICS_EVENTS_PAST_STATUSES } from './health-metrics-events.constants';

import type { HealthMetricsYearOption } from '../interfaces/dashboard-metric.interface';
import type { HealthMetricsBlankCopy, HealthMetricsBlankTile, HealthMetricsL2Range } from '../interfaces/health-metrics-l2.interface';
import type {
  HealthMetricsOverviewBalanceSortKey,
  HealthMetricsOverviewBoardSortKey,
  HealthMetricsOverviewChurnSortKey,
  HealthMetricsOverviewEmptyCopy,
  HealthMetricsOverviewEmptyStateCopy,
  HealthMetricsOverviewEventsSortKey,
  HealthMetricsOverviewExploreLink,
} from '../interfaces/health-metrics-overview.interface';
import type { HealthMetricsSortColumn, HealthMetricsTableSort } from '../interfaces/health-metrics-table.interface';

/**
 * Period selector — the 4 most recent options from {@link buildHealthMetricsYearOptions} (3 completed years
 * plus YTD), the periods every Health Metrics view carries columns for. Call fresh per use, so the labels
 * stay correct across a calendar-year rollover in a long-running SSR process.
 */
export function buildHealthMetricsOverviewPeriods(): HealthMetricsYearOption[] {
  return buildHealthMetricsYearOptions().slice(-4);
}

/** The NPS audience the Overview card reports; the Members tab leads with the same one. */
export const HEALTH_METRICS_OVERVIEW_NPS_AUDIENCE = 'Board';

/** The board attendance cohort the Overview card reports. */
export const HEALTH_METRICS_OVERVIEW_BOARD_COHORT = 'board';

/** The periods the participating orgs view splits by engagement; the others read `null`. */
export const HEALTH_METRICS_OVERVIEW_ENGAGEMENT_SPLIT_RANGES: readonly HealthMetricsL2Range[] = ['YTD', 'COMPLETED_YEAR'];

/** Events read per Overview list (upcoming, past); one past it flags a truncated read. */
export const HEALTH_METRICS_OVERVIEW_EVENTS_ROW_CAP = 1000;

/** Board members read for the Overview table; one past it flags a truncated read. */
export const HEALTH_METRICS_OVERVIEW_BOARD_MEMBERS_ROW_CAP = 500;

/** The board table's sortable columns. */
export const HEALTH_METRICS_OVERVIEW_BOARD_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsOverviewBoardSortKey>[] = [
  { key: 'name', kind: 'text' },
  { key: 'org', kind: 'text' },
  { key: 'att', kind: 'number' },
  { key: 'last', kind: 'date' },
];

/** The design opens the board table on the lowest attendance first. */
export const HEALTH_METRICS_OVERVIEW_BOARD_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsOverviewBoardSortKey> = { key: 'att', direction: 'asc' };

/** The churn table's sortable columns; Tier ranks as the view does. */
export const HEALTH_METRICS_OVERVIEW_CHURN_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsOverviewChurnSortKey>[] = [
  { key: 'tier', kind: 'tier' },
  { key: 'rate', kind: 'number' },
  { key: 'lost', kind: 'number' },
  { key: 'value', kind: 'number' },
];

/** The churn table opens in the view's tier rank, highest first. */
export const HEALTH_METRICS_OVERVIEW_CHURN_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsOverviewChurnSortKey> = { key: 'tier', direction: 'desc' };

/** The balance table's sortable columns; Risk sorts by its label. */
export const HEALTH_METRICS_OVERVIEW_BALANCE_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsOverviewBalanceSortKey>[] = [
  { key: 'risk', kind: 'text' },
  { key: 'members', kind: 'number' },
  { key: 'amount', kind: 'number' },
];

/** The design opens the balance table on the largest amount first. */
export const HEALTH_METRICS_OVERVIEW_BALANCE_DEFAULT_SORT: HealthMetricsTableSort<HealthMetricsOverviewBalanceSortKey> = { key: 'amount', direction: 'desc' };

/** The events table's sortable columns. It opens on no column: upcoming soonest first, past newest first. */
export const HEALTH_METRICS_OVERVIEW_EVENTS_SORT_COLUMNS: readonly HealthMetricsSortColumn<HealthMetricsOverviewEventsSortKey>[] = [
  { key: 'event', kind: 'text' },
  { key: 'registrations', kind: 'number' },
  { key: 'talks', kind: 'number' },
];

/** Newsletters read for the Overview chart; one past it flags a truncated read. */
export const HEALTH_METRICS_OVERVIEW_NEWSLETTERS_ROW_CAP = 1000;

/** Each card's title and its tooltip, in the PCC copy. */
export const HEALTH_METRICS_OVERVIEW_CARDS = {
  orgs: {
    title: 'Participating companies',
    info: 'Engagement scores are calculated for every participating company, classifying them into three distinct levels: low, medium, and high engagement. These scores are derived from nine engagement areas:\n\n1. Board Meeting Attendance (Source: Attendance Record in PCC)\n2. Event Attendance (Source: Cvent)\n3. Code Contribution (Source: Insights)\n4. Mailing List Contributions (Source: Groups.io)\n5. Training and Certification (Source: Thought Industries)\n6. Event Sponsorship (Source: Salesforce)\n7. Corporate Training Purchases (Source: Salesforce)\n8. Speaking Proposal Submissions (Source: Sessionize)\n9. Satisfaction Levels (Source: NPS surveys in PCC)',
  },
  nps: {
    title: 'Net Promoter Score',
    info: 'The Net Promoter Score (NPS) is derived from the most recent NPS survey conducted. It is calculated by taking the difference between the percentage of promoters and the percentage of demoters.\n\nTypically, an NPS score exceeding 30 is widely considered to be an excellent rating.\n\n(Source: NPS Survey in PCC)',
  },
  churn: {
    title: 'Membership churn',
    info: 'The data here corresponds to the selected time period at the top right of the page.\n\nPlease note that all metrics in this section exclude free membership accounts and “Downgrades” are included in Lost Members.\n\n(Source: Salesforce)',
  },
  balance: {
    title: 'Outstanding balance',
    info: 'Outstanding Balance:\nUSD amount that is overdue from your members.\n(Source: NetSuite)\n\nMedium Risk:\nUSD amount that is currently between 60 and 89 days overdue from your members\n(Source: NetSuite)\n\nHigh Risk:\nUSD amount that is currently overdue for 90 days and more from your members, This amount also includes members that have indicated not to renew their membership independent from their invoice status.\n(Source: NetSuite)',
  },
  events: {
    title: 'Events',
    info: 'The data here corresponds to the selected time period at the top right of the page.\n\nYou can set and edit your annual goals for sponsorship and each upcoming event by clicking on the set goal link or edit icon.\n\n(Source: Salesforce)',
  },
  training: {
    title: 'Training and certification',
    info: 'The data here corresponds to the selected time period at the top right of the page.\n\nYou can switch between enrollments and revenue and set or edit your annual goals for number of enrollments and revenue, respectively.\n\n(Source: Thought Industries)',
  },
  code: {
    title: 'Code contribution',
    info: 'The data here corresponds to the selected time period at the top right of the page and originates from LFX Insights.\n\nAll percentage comparisons are against previous period’s figures.\n\n(Source: Insights)',
  },
  newsletter: {
    title: 'Newsletter engagement',
    info: 'Newsletters sent to this foundation’s newsletter audience',
  },
  board: {
    title: 'Board meeting participation',
    info: 'The data here corresponds to the selected time period at the top right of the page.\n\nBoard meeting participation is recorded at 100% for a company when at least one of its eligible members attends the meeting. In this metric, only voting representatives are considered eligible. The calculation takes into account all past board meetings held within the selected time period. (Source: PCC Meeting Attendance Record)',
  },
} as const;

/** The participating companies card's KPI tooltips, in the PCC copy. */
export const HEALTH_METRICS_OVERVIEW_ORGS_KPI_TIPS = {
  active:
    'Total active members in SFDC at the end of the selected time period. In the case of the YTD time period, the member count reflects yesterday’s status.\n\n(Source: Salesforce)',
  new: 'Total number of members added in the selected time period based on the recorded install date. In the case of YTD time period, the new member count reflects yesterday’s status.\n\n(Source: Salesforce)',
  nonMembers:
    'Total number of companies with a recorded activity in the selected time period but who do not have a membership.\n\nPlease note that companies where a parent or child has a membership to the project are excluded.\n\n(Source: Salesforce)',
  nonRenewals:
    'Members who chose not to continue their membership in the selected time period but were active members in the last period.\n\n(Source: Salesforce)',
} as const;

/** Each card's empty state, for YTD and for a past year; the design writes it for an Executive Director. */
export const HEALTH_METRICS_OVERVIEW_EMPTY_COPY = {
  orgs: {
    icon: 'fa-light fa-building',
    ytd: {
      title: 'No companies yet',
      text: '',
      reasons: [
        'Members show once their membership is active',
        'Non-members show once they join code, events, meetings or training',
        'Missing members? Your Program Manager can check their records',
      ],
    },
    past: {
      title: 'No companies in {Y}',
      text: '',
      reasons: [
        'No members or participating companies were recorded',
        'The foundation may not have launched yet',
        'Members may have been counted under a parent foundation',
      ],
    },
  },
  nps: {
    icon: 'fa-light fa-clipboard-list',
    ytd: {
      title: 'No responses yet',
      text: '',
      reasons: ['The score comes from your latest member satisfaction survey', 'No survey has closed yet this year', 'Send a survey to hear how members feel'],
    },
    past: {
      title: 'No survey in {Y}',
      text: 'No member satisfaction survey closed this year. Each survey counts toward the year it closes.',
      reasons: [],
    },
  },
  churn: {
    icon: 'fa-light fa-arrow-trend-down',
    ytd: {
      title: 'No churn so far',
      text: 'Every paid member due so far has renewed. Memberships ending December 31 count toward next year.',
      reasons: [],
    },
    past: {
      title: 'No churn in {Y}',
      text: '',
      reasons: [
        'Every paid member due for renewal renewed',
        'The foundation may have had no paid tiers this year',
        'Free and associate memberships aren’t counted',
      ],
    },
  },
  balance: {
    icon: 'fa-light fa-file-invoice-dollar',
    ytd: {
      title: 'All invoices paid',
      text: 'No invoice is 60 or more days overdue and no member has said they won’t renew. Late invoices show here as soon as they come up.',
      reasons: [],
    },
    past: {
      title: 'Nothing overdue in {Y}',
      text: 'Every member invoice was paid within 60 days, and no member said they wouldn’t renew.',
      reasons: [],
    },
  },
  events: {
    icon: 'fa-light fa-ticket',
    ytd: {
      title: 'No events scheduled',
      text: 'Registrations, sponsorship and proposals show once an event is on the calendar. Planning one? Your LF Events contact can set it up.',
      reasons: [],
    },
    past: {
      title: 'No events in {Y}',
      text: 'The foundation didn’t hold its own event this year. Co-located or parent-foundation events are counted there instead.',
      reasons: [],
    },
  },
  training: {
    icon: 'fa-light fa-graduation-cap',
    ytd: {
      title: 'No enrollments so far',
      text: '',
      reasons: [
        'Enrollments come from the foundation’s courses on LF Education',
        'Courses may not be published yet',
        'Your LF Education contact can help plan a course',
      ],
    },
    past: {
      title: 'No enrollments in {Y}',
      text: '',
      reasons: [
        'No one enrolled in the foundation’s courses this year',
        'Courses may not have been published yet',
        'Courses may have been offered under another project',
      ],
    },
  },
  code: {
    icon: 'fa-light fa-code',
    ytd: {
      title: 'No contributions tracked',
      text: 'Contributors come from the foundation’s repositories in LFX Insights. None are connected yet, or they had no activity this year.',
      reasons: [],
    },
    past: {
      title: 'No contributions in {Y}',
      text: 'No code activity was recorded this year. Repositories connected later need their history imported to show earlier years.',
      reasons: [],
    },
  },
  newsletter: {
    icon: 'fa-light fa-paper-plane',
    ytd: {
      title: 'No newsletters sent',
      text: 'Subscribers, opens and clicks are tracked for newsletters sent through LFX. Nothing has gone out this year.',
      reasons: [],
    },
    past: {
      title: 'No newsletters in {Y}',
      text: 'No newsletter was sent through LFX this year. Newsletters sent with other email tools aren’t tracked.',
      reasons: [],
    },
  },
  board: {
    icon: 'fa-light fa-users-rectangle',
    ytd: {
      title: 'No board meetings yet',
      text: 'Attendance is tracked for board meetings scheduled in LFX, and none has been recorded this year. Met elsewhere? Add the meeting so attendance counts.',
      reasons: [],
    },
    past: {
      title: 'No board meetings in {Y}',
      text: 'No governing board meeting was recorded this year. Meetings held outside LFX count once added as past meetings.',
      reasons: [],
    },
  },
} as const satisfies Record<keyof typeof HEALTH_METRICS_OVERVIEW_CARDS, HealthMetricsOverviewEmptyStateCopy>;

/** The balance card's empty state when no balance was measured, so the card claims nothing is paid. */
export const HEALTH_METRICS_OVERVIEW_BALANCE_UNMEASURED_COPY: HealthMetricsOverviewEmptyStateCopy = {
  icon: 'fa-light fa-file-invoice-dollar',
  ytd: {
    title: 'No balance data yet',
    text: 'Overdue membership invoices appear here once the foundation’s billing data is available.',
    reasons: [],
  },
};

/** A card's error state; the read failed, so nothing it would show can be trusted. */
export const HEALTH_METRICS_OVERVIEW_ERROR_COPY: HealthMetricsOverviewEmptyCopy = {
  icon: 'fa-light fa-triangle-exclamation',
  title: 'Unavailable right now',
  text: 'We could not load this card. Refresh the page to try again.',
  reasons: [],
};

/** The single card shown in place of the Overview when every card is empty, for YTD and for a past year. */
export const HEALTH_METRICS_OVERVIEW_BLANK_COPY = {
  ytd: {
    title: 'No health data yet',
    lead: 'Health Metrics fills in as the foundation’s activity is recorded in LFX. Nothing has been recorded for it so far.',
    reasons: [
      'The foundation may be newly launched',
      'Its memberships, events and meetings may not be linked to it yet',
      'Your Program Manager can help connect its data',
    ],
  },
  past: {
    title: 'No health data for {Y}',
    lead: 'Nothing was recorded for the foundation in {Y}.',
    reasons: [
      'The foundation may not have launched yet',
      'Its activity may have been recorded under a parent foundation',
      'A later year may have data to compare',
    ],
  },
} as const satisfies Record<'ytd' | 'past', HealthMetricsBlankCopy>;

/** The blank card's icons, left to right: the outer tiles sit lower and tilt outward; the pulse sits centred, a size up. */
export const HEALTH_METRICS_OVERVIEW_BLANK_TILES: readonly HealthMetricsBlankTile[] = [
  { icon: 'fa-light fa-users', transform: 'translateY(22px) rotate(-14deg)', iconSizePx: 20 },
  { icon: 'fa-light fa-ticket', transform: 'translateY(6px) rotate(-7deg)', iconSizePx: 20 },
  { icon: 'fa-light fa-heart-pulse', transform: 'none', iconSizePx: 22 },
  { icon: 'fa-light fa-buildings', transform: 'translateY(6px) rotate(7deg)', iconSizePx: 20 },
  { icon: 'fa-light fa-graduation-cap', transform: 'translateY(22px) rotate(14deg)', iconSizePx: 20 },
];

/**
 * The NPS card's YTD empty-state action: the foundation's Surveys page, where a survey can be started. The card
 * adds the foundation; no Health Metrics filter carries over.
 */
export const HEALTH_METRICS_OVERVIEW_CREATE_SURVEY_LINK: HealthMetricsOverviewExploreLink = {
  label: 'Create Survey',
  commands: ['/foundation/surveys'],
  queryParams: {},
  replaceQueryParams: true,
};

/** The newsletter card's YTD empty-state action; the card adds the foundation. */
export const HEALTH_METRICS_OVERVIEW_CREATE_NEWSLETTER_LINK: HealthMetricsOverviewExploreLink = {
  label: 'Create Newsletter',
  commands: ['/foundation/newsletters/create'],
  queryParams: {},
  replaceQueryParams: true,
};

/** The newsletter card's subscriber engagement levels, in the design's words. */
export const HEALTH_METRICS_OVERVIEW_NEWSLETTER_ENGAGEMENT = {
  high: { label: 'High', description: 'Opened 7+ newsletters and clicked a link' },
  medium: { label: 'Medium', description: 'Opened 3–6 newsletters' },
  low: { label: 'Low', description: 'Opened 2 newsletters or fewer' },
} as const;

/** The "Explore …" links into each Level 2 section; each clears that section's filters on arrival. */
export const HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS = {
  members: {
    label: 'Explore Members',
    commands: [HEALTH_METRICS_BASE_PATH, 'members'],
    queryParams: { memTier: null, memNps: null, memSearch: null, memPage: null },
  },
  nonMembers: {
    label: 'Explore Non-Member Participation',
    commands: [HEALTH_METRICS_BASE_PATH, 'non-members'],
    fragment: 'orgs',
    queryParams: { nonFit: null, nonSearch: null, nonPage: null },
  },
  nps: { label: 'Explore Satisfaction (NPS)', commands: [HEALTH_METRICS_BASE_PATH, 'members'], fragment: 'nps', queryParams: { npsAudience: 'Board' } },
  churn: {
    label: 'Explore Membership Churn',
    commands: [HEALTH_METRICS_BASE_PATH, 'members'],
    fragment: 'churn',
    queryParams: { churnView: null, churnPage: null },
  },
  balance: {
    label: 'Explore At-Risk & Balance',
    commands: [HEALTH_METRICS_BASE_PATH, 'members'],
    fragment: 'risk',
    queryParams: { riskBucket: null, riskPage: null },
  },
  pastEvents: { label: 'Explore Past Events', commands: [HEALTH_METRICS_BASE_PATH, 'events'], fragment: 'past', queryParams: {} },
  speakers: { label: 'Explore Speakers & Proposals', commands: [HEALTH_METRICS_BASE_PATH, 'events'], fragment: 'spk', queryParams: {} },
  training: { label: 'Explore Enrollment & Revenue', commands: [HEALTH_METRICS_BASE_PATH, 'training'], fragment: 'enroll', queryParams: {} },
  newsletters: { label: 'Explore Newsletters', commands: [HEALTH_METRICS_BASE_PATH, 'engagement'], fragment: 'newsletters', queryParams: { nlMode: null } },
} as const satisfies Record<string, HealthMetricsOverviewExploreLink>;

/** The design's purple for maintainers, the newsletter click rate and the upcoming hatch; no `lfxColors` scale carries it. */
export const HEALTH_METRICS_OVERVIEW_PURPLE = '#AD46FF';

/** Fills for dots, bars and legend swatches, applied via `[class]`. */
export const HEALTH_METRICS_OVERVIEW_FILL_CLASSES = {
  high: 'bg-emerald-500',
  medium: 'bg-amber-400',
  low: 'bg-red-400',
  muted: 'bg-gray-300',
  blue: 'bg-blue-500',
  purple: 'bg-[#AD46FF]',
} as const;

/** The same tones as SVG strokes, for the donut, gauge, training arc and newsletter charts; the trend has its own. */
export const HEALTH_METRICS_OVERVIEW_STROKES = {
  high: lfxColors.emerald[500],
  medium: lfxColors.amber[400],
  low: lfxColors.red[400],
  track: lfxColors.gray[100],
  progress: lfxColors.blue[500],
  /** The training arc with no goal: a gray-200 outline drawn as a white stroke over a wider one. */
  outline: lfxColors.gray[200],
  outlineFill: lfxColors.white,
  needle: lfxColors.gray[900],
  thisYear: HEALTH_METRICS_OVERVIEW_PURPLE,
} as const;

/**
 * The registration trend chart's colours, as the design draws them: this year and the prediction in the accent blue,
 * last year grey, the predicted range's band with green highs and red lows, and the gap to last year green ahead and
 * red behind. Alpha suffixes are 8-digit hex: `1F` is 12%, `24` 14%, `B8` 72%, `0F` 6%.
 */
export const HEALTH_METRICS_OVERVIEW_TREND_COLORS = {
  thisYear: lfxColors.blue[500],
  lastYear: lfxColors.gray[400],
  predicted: lfxColors.blue[500],
  band: `${lfxColors.blue[500]}1F`,
  bandHigh: lfxColors.emerald[500],
  bandLow: lfxColors.red[500],
  ahead: `${lfxColors.emerald[500]}24`,
  behind: `${lfxColors.red[500]}1F`,
  goal: lfxColors.emerald[500],
  today: lfxColors.gray[500],
  axis: lfxColors.gray[300],
  gridline: lfxColors.gray[100],
  navigatorArea: `${lfxColors.blue[500]}24`,
  navigatorDim: `${lfxColors.gray[50]}B8`,
  navigatorSelection: `${lfxColors.blue[900]}0F`,
} as const;

/** The predicted figure's tooltip on the trend tab. */
export const HEALTH_METRICS_OVERVIEW_TREND_PREDICTED_TIP =
  "Where registrations are expected to land by the event day, projected from the current pace and how last year's registrations built up. High and low are the likely range.";

/** The trend tab of a held event with no registration data, in place of an empty chart; opening such an event's row opens it on Snapshot. */
export const HEALTH_METRICS_OVERVIEW_TREND_NO_DATA = {
  heading: 'No registration data',
  description: 'This event has no registrations recorded, so there is no history to chart. Sponsorship and revenue are on the Snapshot tab.',
} as const;

/** The narrowest span, in days, the trend's navigator lets the reader zoom to. */
export const HEALTH_METRICS_OVERVIEW_TREND_MIN_SPAN_DAYS = 7;

/** A window this short hides the event dialog's zoom strip, and the trend shows its best fit while it does. */
export const HEALTH_METRICS_OVERVIEW_TREND_SHORT_WINDOW_QUERY = '(max-height: 700px)';

/** The newsletter rate chart's fixed top, 60%; a higher rate grows it in 10-point steps. */
export const HEALTH_METRICS_OVERVIEW_NEWSLETTER_SCALE_MIN = 0.6;

/** A newsletter label's slot below this width collides with its neighbours, so the chart labels each month once. */
export const HEALTH_METRICS_OVERVIEW_NEWSLETTER_LABEL_MIN_PX = 28;

/** The room the chart popover needs beside its column before it opens on the other side: its 280px plus a 12px gap. */
export const HEALTH_METRICS_OVERVIEW_CHART_TIP_ROOM_PX = 292;

/** The chart popover's widest, and the margin it keeps from the screen's edges when neither side has room. */
export const HEALTH_METRICS_OVERVIEW_CHART_TIP_WIDTH_PX = 280;
export const HEALTH_METRICS_OVERVIEW_CHART_TIP_EDGE_PX = 8;

/**
 * The three event statuses: the label the legend shows and a screen reader hears, in the Events tab's words, and the
 * bar fill that shows it.
 */
export const HEALTH_METRICS_OVERVIEW_EVENT_STATUS = {
  onTrack: { label: HEALTH_METRICS_EVENTS_FORECAST_PACES.onTrack.label, fillClass: HEALTH_METRICS_OVERVIEW_FILL_CLASSES.high, level: 'high' },
  atRisk: { label: HEALTH_METRICS_EVENTS_FORECAST_PACES.atRisk.label, fillClass: HEALTH_METRICS_OVERVIEW_FILL_CLASSES.medium, level: 'mid' },
  action: { label: HEALTH_METRICS_EVENTS_FORECAST_PACES.action.label, fillClass: HEALTH_METRICS_OVERVIEW_FILL_CLASSES.low, level: 'low' },
} as const;

/** An upcoming event with a goal but no forecast yet: the Events tab's grey bar under the same words. */
export const HEALTH_METRICS_OVERVIEW_EVENT_NO_FORECAST = {
  label: HEALTH_METRICS_EVENTS_FORECAST_PACES.none.label,
  fillClass: HEALTH_METRICS_EVENTS_FORECAST_PACES.none.fillClass,
} as const;

/** The legend's No forecast entry, shown only when a listed event has a goal but no forecast yet. */
export const HEALTH_METRICS_OVERVIEW_EVENT_NO_FORECAST_LEGEND_ITEM = {
  key: 'none',
  label: HEALTH_METRICS_OVERVIEW_EVENT_NO_FORECAST.label,
  dotClass: HEALTH_METRICS_OVERVIEW_EVENT_NO_FORECAST.fillClass,
} as const;

/** The talks bar's `proposals_comp_score` → its status; an unknown or empty score keeps the neutral blue, with no status. */
export const HEALTH_METRICS_OVERVIEW_EVENT_PACE = {
  high: HEALTH_METRICS_OVERVIEW_EVENT_STATUS.onTrack,
  medium: HEALTH_METRICS_OVERVIEW_EVENT_STATUS.atRisk,
  low: HEALTH_METRICS_OVERVIEW_EVENT_STATUS.action,
} as const;

/** A past year's events take the same three tones under the Events tab's outcome labels. */
export const HEALTH_METRICS_OVERVIEW_EVENT_PAST_STATUS = {
  onTrack: { ...HEALTH_METRICS_OVERVIEW_EVENT_STATUS.onTrack, label: HEALTH_METRICS_EVENTS_PAST_STATUSES.hit.label },
  atRisk: { ...HEALTH_METRICS_OVERVIEW_EVENT_STATUS.atRisk, label: HEALTH_METRICS_EVENTS_PAST_STATUSES['near-miss'].label },
  action: { ...HEALTH_METRICS_OVERVIEW_EVENT_STATUS.action, label: HEALTH_METRICS_EVENTS_PAST_STATUSES.missed.label },
} as const;

/** The status legend beside the event list; the registrations bar's fill carries the same three tones. */
export const HEALTH_METRICS_OVERVIEW_EVENT_LEGEND = Object.entries(HEALTH_METRICS_OVERVIEW_EVENT_STATUS).map(([key, status]) => ({
  key,
  label: status.label,
  dotClass: status.fillClass,
}));

/** The legend in a past year, under the outcome's words. */
export const HEALTH_METRICS_OVERVIEW_EVENT_PAST_LEGEND = Object.entries(HEALTH_METRICS_OVERVIEW_EVENT_PAST_STATUS).map(([key, status]) => ({
  key,
  label: status.label,
  dotClass: status.fillClass,
}));

/** The stacked events list's left line by status level, and gray-200 for a cell with no status. */
export const HEALTH_METRICS_OVERVIEW_EVENT_LINE_CLASSES = {
  high: 'border-l-emerald-500',
  mid: 'border-l-amber-400',
  low: 'border-l-red-400',
  none: 'border-l-gray-200',
} as const;

/** The upcoming share of the total events bar: the purple hatched over its lightest tint. */
export const HEALTH_METRICS_OVERVIEW_UPCOMING_HATCH = `repeating-linear-gradient(135deg, ${HEALTH_METRICS_OVERVIEW_PURPLE} 0 2px, ${lfxColors.violet[100]} 2px 5px)`;

/** The events card's tooltips, in the PCC copy. */
export const HEALTH_METRICS_OVERVIEW_EVENTS_INFO = {
  total:
    'Total past and upcoming events that had their start date in the selected time period or have their start date in the future and are open for registrations.\n\n(Source: Salesforce)',
  sponsorship: 'Total received sponsorship for all events in the selected period.\n\n(Source: Salesforce)',
  upcoming:
    'Events that haven’t ended yet and are open for registrations.\n\nNext year’s events are listed but don’t count toward this year’s totals.\n\n(Source: Salesforce)',
  past: 'All events that had their start date in the selected time period.\n\n(Source: Salesforce)',
  registrations: 'Total number of registrations for the event.\n\n(Source: Cvent)',
  talks:
    'Total number of speaking proposals for the event.\nCFP Not Yet Open, CFP Not Yet Closed and CFP In Review indicate the relevant status within the CFP (Call for Proposal) process.\n\n(Source: Sessionize)',
} as const;

/** Below this table width the events list drops its actions and the whole row opens the trend; the template's `@[912px]/evtbl`. */
export const HEALTH_METRICS_OVERVIEW_EVENTS_ACTIONS_MIN_WIDTH_PX = 912;

/** Events shown before "View all". */
export const HEALTH_METRICS_OVERVIEW_EVENTS_PAGE_SIZE = 5;

/** How strongly the NPS gauge's inactive segments keep their color, mixed toward white. */
export const HEALTH_METRICS_OVERVIEW_GAUGE_TINT = 0.22;

/** The registration trend's whole window, in days before the event, which the navigator spans; the chart shows a span inside it. */
export const HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS = 180;

/** Board attendance at or above this share draws green; above zero amber, zero red. */
export const HEALTH_METRICS_OVERVIEW_BOARD_GOOD_ATTENDANCE = 0.67;

/** The narrowest a KPI strip item may get in one row before the strip goes two per row (the design's 170px). */
export const HEALTH_METRICS_OVERVIEW_KPI_MIN_ITEM_WIDTH_PX = 170;

/** The narrowest half of a KPI strip that still reads two per row; narrower strips stack (the design's 130px). */
export const HEALTH_METRICS_OVERVIEW_KPI_MIN_HALF_WIDTH_PX = 130;

/** The event dialog's tabs, in the design's order. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_TABS = [
  { value: 'trend', label: 'Registration trend', icon: 'fa-light fa-chart-line' },
  { value: 'snapshot', label: 'Snapshot', icon: 'fa-light fa-table-list' },
] as const;

/** A past event's trend tab, as the design names it: its registrations are history, not a trend still forming. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PAST_TREND_LABEL = 'Registration history';

/** The second line of the event dialog's Download PNG toast, as the design words it, when the image has a metrics row. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_NOTE = 'Includes the event header and the metrics row.';

/** The toast's second line when the image has no metrics row: an upcoming event's Snapshot, whose metrics sit in its trend. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_HEADER_NOTE = 'Includes the event header.';

/** The event dialog's phone layout, which the design starts at 640px, that width included. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PHONE_QUERY = '(max-width: 640px)';

/** How far the event dialog's body fades out at an edge with more to scroll. */
export const HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_FADE_PX = 32;

/** The Snapshot tab's row tips and empty copy, from the design. */
export const HEALTH_METRICS_OVERVIEW_SNAPSHOT_COPY = {
  registrationRevenueTip:
    'Ticket revenue from paid registrations, net of discounts and refunds. Free and comped registrations count toward registrations but not revenue.',
  sponsorshipRevenueTip: 'Signed sponsorship contracts for this event, in USD.',
  noPackages: 'No sponsorship packages sold yet.',
} as const;
