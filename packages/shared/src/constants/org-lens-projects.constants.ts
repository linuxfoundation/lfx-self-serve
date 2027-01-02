// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  HealthScore,
  HealthScoreCategoryDescriptor,
  InfluenceBand,
  InfluenceTrendDirection,
  OrgProjectsSortField,
  OrgProjectsWorkspace,
  OrgProjectsWorkspaceId,
  SortDirection,
} from '../interfaces';
import { lfxColors } from './colors.constants';

/** The default workspace for every company: all projects with any activity. */
export const DEFAULT_ORG_PROJECTS_WORKSPACE_ID: OrgProjectsWorkspaceId = 'all-activities';
export const DEFAULT_ORG_PROJECTS_WORKSPACE_NAME = 'All Projects with Activities';
export const ORG_PROJECTS_ALL_FOUNDATIONS_FILTER = 'all';
export const ORG_PROJECTS_COMPANY_QUERY_PARAM = 'company';

export const ORG_PROJECTS_PAGE_DESCRIPTION = 'The open source projects your company influences, contributes to, and depends on.';
export const ORG_PROJECTS_ROLL_UP_PAGE_DESCRIPTION = 'The open source projects your companies influence, contribute to, and depend on.';

// Every company starts with only the default workspace; users add/rename/delete their own on top.
export const DEFAULT_ORG_PROJECTS_WORKSPACES: ReadonlyArray<OrgProjectsWorkspace> = [
  { id: DEFAULT_ORG_PROJECTS_WORKSPACE_ID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: [] },
];

export const DEFAULT_ALL_ACTIVITIES_PROJECT_LIMIT = 50;

/** Tooltip on the Contributors column header (HTML): team members are left out by default (lfx-self-serve-ops#1246). */
export const ORG_PROJECTS_CONTRIBUTORS_TOOLTIP =
  'Our <strong>Contributors</strong> are our employees who have contributed code to this project. Team members are excluded by default; choose Include team members under More filters to count them.';

/** Display labels for influence bands. */
export const INFLUENCE_BAND_LABELS: Record<InfluenceBand, string> = {
  leading: 'Leading',
  contributing: 'Contributing',
  participating: 'Participating',
  silent: 'Silent',
  'non-lf': 'Non-LF Project',
};

/** Metric label for a "no activity yet" row, whose influence bands are not computed (no org-scoped data). */
export const ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL = 'Unavailable';

/** Sparkline / delta color per trend direction (brand scale values; never hard-coded hex). */
export const INFLUENCE_TREND_COLOR: Record<InfluenceTrendDirection, string> = {
  up: lfxColors.emerald[500],
  down: lfxColors.red[500],
  flat: lfxColors.gray[400],
};

export const INFLUENCE_TREND_TEXT_CLASS: Record<InfluenceTrendDirection, string> = {
  up: 'text-emerald-600',
  down: 'text-red-600',
  flat: 'text-gray-500',
};

export const INFLUENCE_TREND_ARROW_BADGE_CLASS: Record<InfluenceTrendDirection, string> = {
  up: 'bg-emerald-100 text-emerald-600',
  down: 'bg-red-100 text-red-600',
  flat: 'bg-gray-100 text-gray-500',
};

export const INFLUENCE_TREND_ARROW_ICON: Record<InfluenceTrendDirection, string> = {
  up: 'fa-solid fa-arrow-up text-[9px]',
  down: 'fa-solid fa-arrow-down text-[9px]',
  flat: 'fa-solid fa-minus text-[9px]',
};

/** Sort rank for influence bands (strongest highest); also the number of filled signal bars (0–4). */
export const INFLUENCE_BAND_RANK: Record<InfluenceBand, number> = {
  leading: 4,
  contributing: 3,
  participating: 2,
  silent: 1,
  'non-lf': 0,
};

/** SVG fill class per influence band for the signal-strength bars icon (filled bars = rank; Non-LF has 0 + a slash). */
export const INFLUENCE_BAND_BAR_FILL_CLASS: Record<InfluenceBand, string> = {
  leading: 'fill-emerald-500',
  contributing: 'fill-blue-500',
  participating: 'fill-amber-500',
  silent: 'fill-red-500',
  'non-lf': 'fill-gray-400',
};

/** Lighter fill for the unfilled signal bars — a tint of the band color (per the org dashboard design). */
export const INFLUENCE_BAND_BAR_FILL_CLASS_LIGHT: Record<InfluenceBand, string> = {
  leading: 'fill-emerald-200',
  contributing: 'fill-blue-200',
  participating: 'fill-amber-200',
  silent: 'fill-red-200',
  'non-lf': 'fill-gray-200',
};

/** Display labels for health scores (5 Insights bands + Unavailable). */
export const HEALTH_SCORE_LABELS: Record<HealthScore, string> = {
  excellent: 'Excellent',
  healthy: 'Healthy',
  fair: 'Fair',
  concerning: 'Concerning',
  critical: 'Critical',
  unavailable: 'Unavailable',
};

/** Glued to the band word of a partial score (2 of 3 categories covered), as on the Insights pill. */
export const HEALTH_SCORE_PARTIAL_MARKER = '*';

export const HEALTH_SCORE_BADGE: Record<HealthScore, { bg: string; text: string }> = {
  excellent: { bg: lfxColors.emerald[100], text: lfxColors.emerald[700] },
  healthy: { bg: lfxColors.blue[100], text: lfxColors.blue[700] },
  fair: { bg: lfxColors.violet[100], text: lfxColors.violet[700] },
  concerning: { bg: lfxColors.amber[100], text: lfxColors.amber[700] },
  critical: { bg: lfxColors.red[100], text: lfxColors.red[700] },
  unavailable: { bg: lfxColors.gray[100], text: lfxColors.gray[600] },
};

/**
 * Health popup progress-bar fill per band — mirrors the Insights pill's `progressBarColor`
 * (top two bands positive, then accent, warning, negative).
 */
export const HEALTH_SCORE_BAR_FILL: Record<Exclude<HealthScore, 'unavailable'>, string> = {
  excellent: lfxColors.emerald[500],
  healthy: lfxColors.emerald[500],
  fair: lfxColors.violet[500],
  concerning: lfxColors.amber[500],
  critical: lfxColors.red[500],
};

/** Health popup unavailable-state copy (project noun — the Insights "collection" original does not apply). */
export const ORG_HEALTH_POPUP_UNAVAILABLE_TEXT = 'Health score is unavailable for this project.';

/**
 * Health Score v2 categories in popup order, with the Insights display names, icons and fixed
 * denominators (sum to 100). Single source for the popup rows and the badge accessible name.
 */
export const HEALTH_SCORE_CATEGORIES: readonly HealthScoreCategoryDescriptor[] = [
  { key: 'maintainer', name: 'Maintainer Health', icon: 'heart-pulse', max: 40 },
  { key: 'security', name: 'Security & Supply Chain', icon: 'shield-check', max: 35 },
  { key: 'development', name: 'Development Activity', icon: 'laptop-code', max: 25 },
];

/** Projects-table page sizes; 25 is the default. */
export const ORG_PROJECTS_PAGE_SIZE_OPTIONS: readonly number[] = [10, 25, 50];

export const DEFAULT_ORG_PROJECTS_PAGE_SIZE = 25;

/** Default Projects-table sort: Contributors descending (tie-break participants desc, then name). */
export const DEFAULT_ORG_PROJECTS_SORT_FIELD: OrgProjectsSortField = 'contributors';

export const DEFAULT_ORG_PROJECTS_SORT_DIR: SortDirection = 'desc';

export const VALID_ORG_PROJECTS_SORT_FIELDS = new Set<OrgProjectsSortField>([
  'name',
  'health',
  'technicalInfluence',
  'ecosystemInfluence',
  'influenceTrend',
  'contributors',
  'participants',
  'company',
]);

export const DEFAULT_LFX_ONE_PLATINUM_SCHEMA = 'ANALYTICS.PLATINUM_LFX_ONE';
export const ORG_PROJECTS_OUTSIDE_LF_WAREHOUSE_SLUG = '__outside_lf__';
export const ORG_PROJECTS_OUTSIDE_LF_WIRE_SLUG = 'outside-lf';
export const ORG_PROJECTS_SEARCH_MIN_LENGTH = 2;
/**
 * Rows for the empty-query preload (dropdown opened before typing). Kept small so the initial panel is
 * fast; the user narrows the ~13.5k-project catalog by typing.
 */
export const ORG_PROJECTS_SEARCH_PRELOAD_LIMIT = 50;
/**
 * Safety cap on matches for a typed query, set well above realistic match counts so the user can scroll to the
 * true end of the list. Results are relevance-ordered (prefix first), so the top items are most relevant even near the cap.
 */
export const ORG_PROJECTS_SEARCH_MAX_RESULTS = 500;
export const ORG_PROJECTS_MEMBER_SERVICE_BULK_ADD_CHUNK_SIZE = 100;

/**
 * The project columns `mapOrgLensProjectRow` reads, in a Projects table's select list after its company key: the same
 * names in `ORG_LENS_PROJECTS` (keyed by account) and `CDP_PROJECTS` (keyed by CDP id).
 */
export const ORG_LENS_PROJECT_ROW_COLUMNS_SQL = `
  PROJECT_ID,
  PROJECT_SLUG,
  PROJECT_NAME,
  PROJECT_LOGO_URL,
  FOUNDATION_ID,
  FOUNDATION_SLUG,
  FOUNDATION_NAME,
  FOUNDATION_LOGO_URL,
  TECHNICAL_INFLUENCE,
  ECOSYSTEM_INFLUENCE,
  INFLUENCE_SCORE,
  PRIOR_YEAR_SCORE,
  DELTA_PCT,
  TECHNICAL_DELTA_PCT,
  ECOSYSTEM_DELTA_PCT,
  TREND_DIRECTION,
  COMBINED_SCORE_SERIES,
  DBT_RUN_AT,
  HEALTH_SCORE_CATEGORY_V2,
  COVERED_CATEGORY_COUNT_V2,
  HEALTH_MAX_SCORE_V2,
  HEALTH_OVERALL_SCORE_V2,
  HEALTH_MAINTAINER_V2,
  HEALTH_SECURITY_V2,
  HEALTH_DEVELOPMENT_V2,
  DESCRIPTION`;

/** The hover on the Company Overview's per-project Technical influence column. */
export const ORG_OVERVIEW_TECHNICAL_INFLUENCE_DEFINITION =
  "Technical influence: your company's share of this project's code work (maintainer roles, contributors, commits and pull requests opened). Levels from highest to lowest: Leading, Contributing, Participating, Silent.";
