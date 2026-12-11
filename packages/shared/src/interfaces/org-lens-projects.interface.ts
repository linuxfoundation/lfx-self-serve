// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensRowOrganization } from './org-memberships.interface';
import type { OrgLensRollUpCoverage, OrgRollUpSetOrg } from './org-selector.interface';

/** Influence band per the markup-mu methodology (Boysel et al.). Declared strongest → weakest. */
export type InfluenceBand = 'leading' | 'contributing' | 'participating' | 'silent' | 'non-lf';

/** LFX Insights project health classification — the 5 bands of the Insights project Health Score component, plus `unavailable` when no score exists. */
export type HealthScore = 'excellent' | 'healthy' | 'fair' | 'concerning' | 'critical' | 'unavailable';

/** Direction of a one-year influence trend, used for color-coding the sparkline + delta. */
export type InfluenceTrendDirection = 'up' | 'down' | 'flat';

/**
 * Which metrics the org has for a row (drives "Unavailable" renders): `full` = org metrics row (org-dashboard parity, incl. `activity_count = 0`);
 * `health-only` = no org row but project-global health exists (health renders, org metrics Unavailable); `unavailable` = no org row and no health.
 */
export type OrgLensProjectMetricsState = 'full' | 'health-only' | 'unavailable';

/** A person (employee) associated with a project in a maintainer/contributor/participant role. */
export interface OrgLensProjectPerson {
  /** Stable identifier for the person. */
  id: string;
  /** Display name shown on avatar hover. */
  name: string;
  /** Avatar image URL; empty string falls back to initials. */
  avatarUrl: string;
}

/** Foundation a project belongs to (logo + name pill). */
export interface OrgLensProjectFoundation {
  /** URL-safe foundation slug, used by the `?foundation=` filter. */
  slug: string;
  /** Display name (e.g. "CNCF"). */
  name: string;
  /** Foundation logo URL; empty string falls back to a generic glyph. */
  logoUrl: string;
}

/** Rolling one-year influence trend: a sparkline series plus the headline percent delta. */
export interface InfluenceTrend {
  /** Percent change of the combined influence score, rolling 365 vs prior 365. */
  deltaPct: number;
  /** Percent change of the technical influence score, rolling 365 vs prior 365. */
  technicalDeltaPct: number;
  /** Percent change of the ecosystem influence score, rolling 365 vs prior 365. */
  ecosystemDeltaPct: number;
  /** Direction bucket derived from `deltaPct` (drives green/red/neutral styling). */
  direction: InfluenceTrendDirection;
  /** Ordered score samples (oldest → newest) for the sparkline. */
  series: number[];
}

/** The single largest signal contributing to a project's influence delta. */
export interface ChangeDriver {
  /** Human-readable driver label (e.g. "+3 maintainers", "-22% commits"). */
  label: string;
  /** Whether the driver pushed influence up or down. */
  direction: InfluenceTrendDirection;
}

/** A single project row in the Org Lens Projects table. */
export interface OrgLensProject {
  /** URL-safe project slug (links to Project Detail). */
  slug: string;
  /** Display name. */
  name: string;
  /** Project logo URL; empty string falls back to initials. */
  logoUrl: string;
  /** Owning foundation. */
  foundation: OrgLensProjectFoundation;
  /**
   * Health Score v2 band, normalized from the warehouse label (`health_score_category_v2`). `'unavailable'` when the
   * label is null/unrecognized or `healthOverallScore` is null — never derived from the score client-side.
   */
  health: HealthScore;
  /** Raw Health Score v2 points (e.g. 88 full, 52 partial) from the same snapshot row as the label; `null` when unavailable. */
  healthOverallScore: number | null;
  /**
   * Warehouse-computed max score for `health` (100 when all 3 categories are covered; 60/65/75 when exactly one is
   * missing; `null` for legacy rows or when unavailable). Popup denominators use `healthMaxScore ?? 100` (Insights
   * fallback). Sourced straight from `health_max_score_v2` — never recompute this locally.
   */
  healthMaxScore: number | null;
  /**
   * Warehouse-computed count (0–3) of categories covered for `health`. `2` marks a partial score and drives only the
   * partial marking (`*` on the visible label, `, partial score` in the accessible name), never availability: a null
   * label is `'unavailable'` regardless of this count. Sourced straight from `covered_category_count_v2`, never
   * recomputed locally.
   */
  healthCoveredCategoryCount: number | null;
  /** Maintainer Health category score (0–40) from the same snapshot row; `null` when the category is uncovered/unavailable. */
  healthMaintainer: number | null;
  /** Security & Supply Chain category score (0–35) from the same snapshot row; `null` when uncovered/unavailable. */
  healthSecurity: number | null;
  /** Development Activity category score (0–25) from the same snapshot row; `null` when uncovered/unavailable. */
  healthDevelopment: number | null;
  /** Technical influence band. */
  technicalInfluence: InfluenceBand;
  /** Ecosystem influence band. */
  ecosystemInfluence: InfluenceBand;
  /** Current combined influence score (markup-mu). */
  influenceScore: number;
  /** Combined influence score at T-365; `0` means no baseline (excluded from Gains). */
  priorYearScore: number;
  /** One-year influence trend. */
  trend: InfluenceTrend;
  /** Employees with maintainer roles on the project. */
  maintainers: OrgLensProjectPerson[];
  /** Employees with contributor roles on the project. */
  contributors: OrgLensProjectPerson[];
  /** Employees with participant roles on the project. */
  participants: OrgLensProjectPerson[];
  /** Commit count over the trailing 12 months. */
  commits1y: number;
  /** Largest single driver of the influence delta (used by Influence Summary cards). */
  changeDriver: ChangeDriver;
  /** Short project description. */
  description: string;
  /**
   * Which metrics the org has for this project: `full` rows render every metric for real; `health-only`/`unavailable`
   * fallback rows (no org metrics row) drive the "Unavailable" renders and "No activity yet" treatment.
   */
  metricsState: OrgLensProjectMetricsState;
  /**
   * Transitional wire flag for rolling-deploy compat with pre-close-out frontends that still read `noActivityYet`.
   * New BFF sets `true` on fallback rows alongside `metricsState`; omit (or false) on `full` rows. Do not use this
   * as the primary discriminator in new code — prefer `metricsState` / `orgMetricsUnavailable`.
   */
  noActivityYet?: boolean;
  organization?: OrgLensRowOrganization;
}

/** The three fixed Health Score v2 categories, in display order. */
export type HealthScoreCategoryKey = 'maintainer' | 'security' | 'development';

/** Static descriptor for one Health Score v2 category (name, icon, fixed denominator). */
export interface HealthScoreCategoryDescriptor {
  key: HealthScoreCategoryKey;
  /** Display name (e.g. `Maintainer Health`). */
  name: string;
  /** FontAwesome icon name (e.g. `heart-pulse`). */
  icon: string;
  /** Fixed denominator (40 / 35 / 25). */
  max: number;
}

/** One fixed-denominator category row in the shared Org Lens health popup. */
export interface OrgLensHealthPopupRow {
  /** Stable key for testids. */
  key: HealthScoreCategoryKey;
  /** Display name (e.g. `Maintainer Health`). */
  name: string;
  /** FontAwesome icon name (e.g. `heart-pulse`). */
  icon: string;
  /** Category score (e.g. `32`), or `null` when the category is uncovered (the popup renders a dash). */
  score: string | null;
  /** Fixed denominator (40 / 35 / 25). */
  max: number;
}

/** Top-level response for the Org Lens Projects page. */
export interface OrgLensProjectsResponse {
  /** URL-safe org slug, used in the CSV export filename. */
  orgSlug: string;
  /** Display name of the organization. */
  orgName: string;
  /** ISO timestamp of the LFX Insights data build, rendered as the freshness label. */
  dataUpdatedAt: string;
  /** All projects the organization is associated with. */
  projects: OrgLensProject[];
  /**
   * Present (and `true`) only when the maintainer roles table could not be read: every project's `maintainers`
   * is then empty because the data is unavailable, not because the org has no maintainers. Such a response is
   * never cached, so the compact cache encoding never needs to carry it.
   */
  maintainerRolesUnavailable?: true;
  /**
   * Present (and `true`) only when Exclude team members was asked but the team-member flag could not be read
   * (lfx-self-serve-ops#1246): the contributors then include CDP team members. Never cached, like the flag above.
   */
  teamMembersUnavailable?: true;
  organizations?: OrgLensRowOrganization[];
  rollUp?: OrgLensRollUpCoverage;
}

export interface OrgLensProjectsFamilyScope {
  readonly rollUpKey: string;
  readonly members: readonly OrgRollUpSetOrg[];
  readonly organizations: readonly OrgRollUpSetOrg[];
  readonly coverage: OrgLensRollUpCoverage;
}

export interface OrgLensProjectSearchResult {
  slug: string;
  name: string;
  logoUrl: string;
  foundation: OrgLensProjectFoundation;
}

export interface OrgLensProjectSearchResponse {
  results: OrgLensProjectSearchResult[];
  /**
   * True when the query matched onboarded projects omitted from `results` only because they're already in the workspace.
   * Lets the UI distinguish "already added" from a genuine no-match so the empty panel isn't mislabelled "No projects match".
   */
  hasMatchesAlreadyInWorkspace?: boolean;
}

export interface AddableProjectOption {
  value: string;
  label: string;
  logoUrl: string;
}

export type OrgProjectsWorkspaceId = string;

export interface OrgProjectsWorkspace {
  id: OrgProjectsWorkspaceId;
  name: string;
  projectSlugs: string[];
}

export interface OrgProjectsWorkspacesResponse {
  workspaces: OrgProjectsWorkspace[];
}

/** Sortable Projects-table column keys (`?sort=`). */
export type OrgProjectsSortField =
  | 'name'
  | 'health'
  | 'technicalInfluence'
  | 'ecosystemInfluence'
  | 'influenceTrend'
  | 'contributors'
  | 'participants'
  | 'company';

/** Sort direction (`?dir=`). */
export type SortDirection = 'asc' | 'desc';

export type OrgProjectsAriaSort = 'ascending' | 'descending' | 'none';

export type OrgProjectsEmptyAction = 'addProject' | 'resetFilters' | 'retry';

export interface OrgProjectsEmptyState {
  icon: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaIcon?: string;
  action?: OrgProjectsEmptyAction;
}

/** A single rounded bar in the influence signal-strength icon (precomputed for the table view-model). */
export interface OrgProjectsSignalBar {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Tailwind `fill-*` class for the bar. */
  colorClass: string;
}

/** Projects-table row: the project plus presentation values precomputed off the template hot path. */
export interface OrgProjectsTableRow extends OrgLensProject {
  /**
   * True for explicit fallback rows (`health-only` / `unavailable`, or legacy `noActivityYet` when `metricsState`
   * is missing): drives the "Unavailable" band/trend/count treatment, the plain-text (non-linked) name, and the
   * "No activity yet" pill. Real rows (incl. participating no-activity) are false.
   */
  orgMetricsUnavailable: boolean;
  technicalBars: OrgProjectsSignalBar[];
  ecosystemBars: OrgProjectsSignalBar[];
  /** Display label for the technical influence band (e.g. "Leading"). */
  technicalBandLabel: string;
  /** Display label for the ecosystem influence band (e.g. "Contributing"). */
  ecosystemBandLabel: string;
  /** Health badge display label (e.g. "Excellent"). */
  healthLabel: string;
  healthBadge: { bg: string; text: string };
  /**
   * True when there are at least two score samples to draw a line. False for a `full` row with no monthly
   * influence history (e.g. an ecosystem-only participation with zero activity) — the template then renders a
   * flat baseline placeholder instead of an empty Chart.js canvas that reads as broken.
   */
  hasTrendData: boolean;
  /** Pre-built Chart.js dataset for the sparkline; stable reference avoids re-allocation on recompute. */
  sparklineDataset: { labels: string[]; datasets: { data: number[]; borderColor: string; fill: boolean }[] };
  /**
   * Pre-rendered HTML for the Influence Trend hover tooltip.
   * Rendered with `[escape]="false"` — must stay component-authored only; never map from server/API input.
   */
  trendTooltipHtml: string;
  /** Plain-text trend summary for screen readers / keyboard focus. */
  trendAriaLabel: string;
  trendDeltaLabel: string;
  showTrendArrow: boolean;
  trendArrowIcon: string;
  trendDeltaTextClass: string;
  trendArrowBadgeClass: string;
  /** Plain-text health summary (headline + three category rows) for screen readers / keyboard focus. */
  healthAriaLabel: string;
  /** Plain-text, count-correlated label for the Contributors count link (screen readers / keyboard focus). */
  contributorsAriaLabel: string;
  /** Plain-text, count-correlated label for the Participants count link (screen readers / keyboard focus). */
  participantsAriaLabel: string;
}

export interface OrgProjectsLinkedRow extends OrgProjectsTableRow {
  projectLink: string[];
  projectLinkAriaLabel: string;
  rowKey: string;
}

export interface OrgLensProjectRow {
  ACCOUNT_ID: string;
  PROJECT_ID: string;
  PROJECT_SLUG: string;
  PROJECT_NAME: string;
  PROJECT_LOGO_URL: string | null;
  FOUNDATION_ID: string | null;
  FOUNDATION_SLUG: string | null;
  FOUNDATION_NAME: string | null;
  FOUNDATION_LOGO_URL: string | null;
  TECHNICAL_INFLUENCE: string | null;
  ECOSYSTEM_INFLUENCE: string | null;
  INFLUENCE_SCORE: number | null;
  PRIOR_YEAR_SCORE: number | null;
  DELTA_PCT: number | null;
  TECHNICAL_DELTA_PCT: number | null;
  ECOSYSTEM_DELTA_PCT: number | null;
  TREND_DIRECTION: string | null;
  COMBINED_SCORE_SERIES: unknown;
  DBT_RUN_AT: string | Date | null;
  HEALTH_OVERALL_SCORE_V2: number | null;
  HEALTH_SCORE_CATEGORY_V2: string | null;
  COVERED_CATEGORY_COUNT_V2: number | null;
  HEALTH_MAX_SCORE_V2: number | null;
  HEALTH_MAINTAINER_V2: number | null;
  HEALTH_SECURITY_V2: number | null;
  HEALTH_DEVELOPMENT_V2: number | null;
  DESCRIPTION: string | null;
}

/** The project columns of a Projects row, whatever company key the table carries (`ACCOUNT_ID` or `CDP_ID`). */
export type OrgLensProjectRowColumns = Omit<OrgLensProjectRow, 'ACCOUNT_ID'>;

/** The people of one project row, already resolved by the caller: real people for an account, placeholders otherwise. */
export interface OrgLensProjectRowPeople {
  maintainers: OrgLensProjectPerson[];
  contributors: OrgLensProjectPerson[];
  participants: OrgLensProjectPerson[];
}

export interface OrgLensProjectPersonRow {
  PROJECT_SLUG: string;
  PARTICIPANT_ID: string;
  INVOLVEMENT_ROLE: 'maintainer' | 'contributor' | 'participant';
  PARTICIPANT_NAME: string | null;
  PARTICIPANT_AVATAR_URL: string | null;
}

export interface OrgLensFamilyProjectPersonRow extends OrgLensProjectPersonRow {
  ACCOUNT_ID: string;
}

export interface OrgProjectsWorkspaceResource {
  uid?: string;
  id?: string;
  name?: string;
}

export interface OrgProjectsWorkspaceProjectResource {
  b2b_org_workspace_uid?: string;
  project_uid?: string;
  project_slug?: string;
  project_name?: string;
}

export interface OrgProjectsMemberServiceWorkspaceProject {
  project_uid?: string;
  project_slug?: string;
}
