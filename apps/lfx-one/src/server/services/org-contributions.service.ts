// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ORG_CDP_TEAM_MEMBER_COLUMN,
  ORG_CONTRIBUTIONS_COMPANY_SORT,
  ORG_REPO_FIRST_CODE_CONTRIBUTION_COLUMN,
  ORG_REPO_FIRST_NON_TEAM_CODE_CONTRIBUTION_COLUMN,
  ORG_REPO_FIRST_NON_TEAM_COMMIT_COLUMN,
  VALKEY_CACHE,
} from '@lfx-one/shared/constants';
import type {
  ContributionsCommitRow,
  ContributionsCommitSortColumn,
  ContributionsCompanySortColumn,
  ContributionsEmployeeOptionRow,
  ContributionsFoundationOptionRow,
  ContributionsKpiRow,
  ContributionsProjectOptionRow,
  ContributionsRaw,
  ContributionsRepoRow,
  ContributionsScopeGroup,
  ContributionsSortColumn,
  ContributionsSqlPart,
  ContributionsView,
  OrgContributionCommitRow,
  OrgContributionEmployeeOption,
  OrgContributionProjectOption,
  OrgContributionRepoRow,
  OrgContributionsFamilyScope,
  OrgContributionsKpis,
  OrgContributionsQuery,
  OrgContributionsResponse,
  CdpContributionsProjectRow,
  OrgLensOrgScope,
  OrgLensRollUpScope,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  OrgRollUpSetOrg,
  OrgPeopleSource,
  OrgScopeFilter,
  SnowflakeQueryOptions,
} from '@lfx-one/shared/interfaces';
import { isObjectRowArray, orgLensTimeRangeDays, parseGithubUsername } from '@lfx-one/shared/utils';
import { createHash } from 'crypto';
import type { Request } from 'express';

import { toIsoTimestamp } from '../helpers/date-format.helper';
import { orgProjectScopePredicate } from '../helpers/org-project-scope-sql.helper';
import {
  groupAccountsByOrgScope,
  orgLensAccountSetSignature,
  orgScopeColumn,
  orgScopeFlagPredicate,
  orgScopeRowPredicate,
  readOrgLensFamilyOrgScopes,
  readOrgLensOrgScope,
  resolveOrgScope,
} from '../helpers/org-scope.helper';
import { orgTeamMembersPredicate, orgTeamMembersQueryOptions, readWithOrgTeamMembersFallback } from '../helpers/org-team-members.helper';
import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { withOrgCache } from './valkey.service';

const PLATINUM_TABLE = 'ANALYTICS.PLATINUM_LFX_ONE.ORG_CODE_CONTRIBUTIONS';
const CODE_ACTIVITY_TABLE = 'ANALYTICS.PLATINUM_LFX_ONE.ORG_CODE_ACTIVITY_DAILY';
/**
 * A CDP company's counterparts (lfx-self-serve#6612): the same columns keyed by `cdp_id`. The commit table names the
 * committer (People name and key, no email or photo); the code-activity table holds no person-level column.
 */
const CDP_COMMIT_TABLE = 'CDP_CODE_CONTRIBUTIONS';
const CDP_CODE_ACTIVITY_TABLE = 'CDP_CODE_ACTIVITY_DAILY';

/**
 * Code Contributions page data access (LFXV2-1894). Commits (metric `commits`, and the Commits feed under either
 * metric) read `ORG_CODE_CONTRIBUTIONS`, one row per authored commit SHA; metric `code` reads the KPI strip,
 * Repositories table and filter-option counts from `ORG_CODE_ACTIVITY_DAILY`. The Foundation and Project filters
 * match `foundation_id` and the project exactly, as People → Contributors does (lfx-self-serve#4559). Under the
 * `insights` organization scope (lfx-self-serve-ops#1219) every read keeps the Insights organization's code in
 * repositories LFX Insights counts: commits flagged `is_insights_scope`, and code activity's `insights_` counts.
 */
export class OrgContributionsService {
  private readonly snowflakeService: SnowflakeService;

  /** `source` picks whose tables every read uses: an account's, or a CDP company's (lfx-self-serve#6612). */
  public constructor(private readonly source: OrgPeopleSource = 'account') {
    this.snowflakeService = SnowflakeService.getInstance();
  }

  /** The account's organization scope for the Organization scope picker (lfx-self-serve-ops#1219). */
  public getOrgScope(accountId: string): Promise<OrgLensOrgScope> {
    return readOrgLensOrgScope(this.snowflakeService, accountId);
  }

  /** The controller checks that `company` is in the roll-up. */
  public familyScope(rollUp: OrgLensRollUpScope, company?: string): OrgContributionsFamilyScope {
    const organizations = [...rollUp.members].sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
    return {
      rollUpKey: rollUp.rollUpKey,
      members: company ? organizations.filter((member) => member.accountId === company) : organizations,
      organizations,
      coverage: { complete: rollUp.complete, excludedCount: rollUp.excludedCount },
    };
  }

  /** No organization is linked to two companies, so the related-organization counts add up. */
  public async getFamilyOrgScope(req: Request, scope: OrgContributionsFamilyScope): Promise<OrgLensOrgScope> {
    logger.debug(req, 'get_org_lens_org_scope', 'Reading family organization scope', { roll_up_key: scope.rollUpKey, members: scope.members.length });
    const accountScopes = await readOrgLensFamilyOrgScopes(this.snowflakeService, scope.rollUpKey, accountIdsOf(scope.members));
    const only = accountScopes.length === 1 ? accountScopes[0] : null;
    return {
      accountId: scope.rollUpKey,
      hasInsightsOrg: accountScopes.some((accountScope) => accountScope.hasInsightsOrg),
      insightsOrgId: only?.insightsOrgId ?? null,
      insightsOrgName: only?.insightsOrgName ?? null,
      relatedOrgCount: accountScopes.reduce((total, accountScope) => total + accountScope.relatedOrgCount, 0),
      organizationsWithoutInsightsOrg: scope.members.filter((_member, index) => !accountScopes[index].hasInsightsOrg).map(rowOrganization),
      rollUp: scope.coverage,
    };
  }

  /** KPI strip + filter options + server-paginated Repositories table + Commits feed. */
  public async getContributions(accountId: string, requested: OrgContributionsQuery, employeeView = false): Promise<OrgContributionsResponse> {
    if (!accountId) {
      return emptyResponse(accountId, requested.dateRange);
    }
    // The scope served, not the one asked: an account without an Insights organization reads (and caches) `all`.
    const query: OrgContributionsQuery = { ...requested, orgScope: await resolveOrgScope(this.snowflakeService, accountId, requested.orgScope) };

    // `v5`: exact project match, the foundation filter and foundation options (lfx-self-serve#4559), and filter arrays
    // delimited by JSON in the signature. A payload read while the team-member flag (team members served) or the non-team
    // First Commit column (that date inclusive) is missing is never stored (lfx-self-serve#4685).
    const raw = await withOrgCache(
      accountId,
      `contributions:v5:${employeeView ? 'ev:' : ''}${contributionsSignature(query)}`,
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      () => this.readContributionsRaw([{ scope: query.orgScope, accounts: [accountId] }], query, employeeView ? 'none' : 'all', [accountId]),
      isContributionsRaw,
      isStorable
    );
    return toResponse(accountId, query, raw, null);
  }

  /** Each code activity is credited to exactly one company, so code contributions add up across the family. */
  public async getFamilyContributions(req: Request, scope: OrgContributionsFamilyScope, query: OrgContributionsQuery): Promise<OrgContributionsResponse> {
    logger.debug(req, 'get_org_lens_contributions', 'Reading family code contributions', { roll_up_key: scope.rollUpKey, members: scope.members.length });
    const accounts = accountIdsOf(scope.members);
    const groups = groupAccountsByOrgScope(query.orgScope, await readOrgLensFamilyOrgScopes(this.snowflakeService, scope.rollUpKey, accounts));
    const insightsAccounts = groups.find((group) => group.scope === 'insights')?.accounts ?? [];

    const raw = await withOrgCache(
      scope.rollUpKey,
      `contributions-family:v1:${contributionsSignature(query)}:family:${orgLensAccountSetSignature(accounts)}:insights:${orgLensAccountSetSignature(insightsAccounts)}`,
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      () => this.readContributionsRaw(groups, query, 'all', accounts),
      isContributionsRaw,
      isStorable
    );
    const organizationOf = new Map(scope.members.map((member) => [member.accountId, rowOrganization(member)]));
    return {
      ...toResponse(scope.rollUpKey, query, raw, organizationOf),
      organizations: scope.organizations.map(rowOrganization),
      rollUp: scope.coverage,
    };
  }

  /**
   * A CDP company's Code Contributions (lfx-self-serve#6612): the account reads over its CDP tables, limited to the rows
   * of `allowedSlugs` (the projects the caller may see; none reads nothing). The Commits feed names the committer (the
   * CDP commit table holds the People name and key, no email or photo); the employee options are never run, so the page
   * offers no employee filter. Every read keeps only the listed projects,
   * so a project the tables gained after the caller's check never shows. The company is one crowd.dev organization whose
   * tables hold only the activity LFX Insights counts, CDP team members left out, so the organization scope is `all` and
   * the team-member filter `include`: neither has anything to narrow.
   */
  public async getCdpContributions(cdpId: string, requested: OrgContributionsQuery, allowedSlugs: readonly string[]): Promise<OrgContributionsResponse> {
    const query: OrgContributionsQuery = { ...requested, orgScope: 'all', teamMembers: 'include' };
    const allowed = [...new Set(allowedSlugs)].sort();
    const raw = await withOrgCache(
      cdpId,
      `cdp-contributions:v4:${contributionsSignature(query)}:${createHash('sha256').update(JSON.stringify(allowed), 'utf8').digest('hex')}`,
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      () => this.readContributionsRaw([{ scope: 'all', accounts: [cdpId] }], query, 'commits', [cdpId], allowed),
      isContributionsRaw,
      isStorable
    );
    return toResponse(cdpId, query, raw, null);
  }

  /**
   * Every non-blank project slug a CDP company's code rows name, and whether the CDP Projects page lists it outside the
   * LF on every row (an unclassified row counts as not outside, so a mixed slug needs `project#viewer`); one entry per company.
   */
  public getCdpProjectSlugs(cdpId: string): Promise<CdpContributionsProjectRow[]> {
    return withOrgCache(
      cdpId,
      'cdp-contributions-projects:v2',
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        const sql = `
          SELECT project_slug AS PROJECT_SLUG, BOOLAND_AGG(COALESCE(is_outside_lf, FALSE)) AS IS_OUTSIDE_LF
          FROM ${resolveLfxOnePlatinumSchema()}.${CDP_CODE_ACTIVITY_TABLE}
          WHERE cdp_id = ? AND NULLIF(TRIM(project_slug), '') IS NOT NULL
          GROUP BY project_slug
        `;
        return (await this.snowflakeService.execute<CdpContributionsProjectRow>(sql, [cdpId], { expectMissingObject: CDP_CODE_ACTIVITY_TABLE })).rows;
      },
      isObjectRowArray
    );
  }

  /** The commit relation every read uses: the account table, or a CDP company's with its `cdp_id` read as `account_id`. */
  private commitTable(): string {
    return this.source === 'account' ? PLATINUM_TABLE : cdpRelation(CDP_COMMIT_TABLE);
  }

  /** The code-activity relation every read uses, like {@link commitTable}. */
  private codeTable(): string {
    return this.source === 'account' ? CODE_ACTIVITY_TABLE : cdpRelation(CDP_CODE_ACTIVITY_TABLE);
  }

  /**
   * An account reads every project. A CDP company reads only `allowedSlugs`; its tables may not be built yet, and a missing
   * one is expected, so it never counts toward the shared breaker.
   */
  private scopeContext(allowedSlugs: readonly string[] | undefined): ScopeContext {
    return this.source === 'account'
      ? NO_SCOPE_CONTEXT
      : { allowedSlugs: allowedSlugs ?? [], expectMissingObject: [CDP_COMMIT_TABLE, CDP_CODE_ACTIVITY_TABLE] };
  }

  private async readContributionsRaw(
    groups: readonly ContributionsScopeGroup[],
    query: OrgContributionsQuery,
    personReads: ContributionsPersonReads,
    companyOrder: readonly string[],
    allowedSlugs?: readonly string[]
  ): Promise<ContributionsRaw> {
    const read = await readWithOrgTeamMembersFallback(query.teamMembers, 'get_org_lens_contributions', (teamMembers) =>
      this.fetchContributionsRaw(groups, { ...query, teamMembers }, personReads, companyOrder, allowedSlugs)
    );
    return read.teamMembersUnavailable ? { ...read.value, teamMembersUnavailable: true as const } : read.value;
  }

  /**
   * `personReads` decides which person-level reads run: `all` (the Commits feed and the Employee filter options), `commits`
   * (the feed only, for a CDP company) or `none` (the all employee view, epic #5845). A read that does not run reads,
   * caches and sends no name or avatar.
   */
  private async fetchContributionsRaw(
    groups: readonly ContributionsScopeGroup[],
    query: OrgContributionsQuery,
    personReads: ContributionsPersonReads,
    companyOrder: readonly string[],
    allowedSlugs: readonly string[] | undefined
  ): Promise<ContributionsRaw> {
    const context = this.scopeContext(allowedSlugs);
    const commitScope = buildCommitScopeFilters(query, context);
    const codeScope = query.metric === 'code' ? buildCodeScopeFilters(query, context) : null;
    const repoSearch = buildRepoSearchFilter(query.search);
    const commitSearch = buildCommitSearchFilter(query.search);
    const repoPagination = viewAwarePagination(query, 'repositories');
    const commitPagination = viewAwarePagination(query, 'commits');

    const [kpiResult, repoResult, commitResult, foundationResult, projectResult, employeeResult] = await Promise.all([
      codeScope ? this.fetchCodeKpis(groups, codeScope, buildCodeKpiSearchFilter(query)) : this.fetchKpis(groups, commitScope, buildKpiSearchFilter(query)),
      codeScope
        ? this.fetchCodeRepositories(groups, codeScope, repoSearch, query, repoPagination, companyOrder)
        : this.fetchRepositories(groups, commitScope, repoSearch, query, repoPagination, companyOrder),
      // The Commits feed lists commits under either metric.
      personReads === 'none'
        ? Promise.resolve({ rows: [] as ContributionsCommitRow[] })
        : this.fetchCommits(groups, commitScope, commitSearch, query, commitPagination, companyOrder),
      this.fetchFoundationOptionRows(groups, codeScope ?? buildCodeScopeFilters(query, context)),
      codeScope ? this.fetchCodeProjectOptionRows(groups, codeScope) : this.fetchProjectOptionRows(groups, commitScope),
      this.fetchEmployeeOptions(groups, commitScope, codeScope, personReads === 'all'),
    ]);

    return {
      kpiRows: kpiResult.rows,
      repoRows: repoResult.rows,
      commitRows: commitResult.rows,
      foundationOptionRows: foundationResult.rows,
      projectOptionRows: projectResult.rows,
      employeeOptionRows: employeeResult.rows,
      ...(repoResult.firstCommitUnavailable ? { firstCommitUnavailable: true as const } : {}),
    };
  }

  /** The Employee filter lists named people: skipped entirely in the all employee view and for a CDP company. */
  private async fetchEmployeeOptions(
    groups: readonly ContributionsScopeGroup[],
    commitScope: ScopeFilters,
    codeScope: ScopeFilters | null,
    enabled: boolean
  ): Promise<{ rows: ContributionsEmployeeOptionRow[] }> {
    if (!enabled) return { rows: [] };
    return codeScope ? this.fetchCodeEmployeeOptionRows(groups, codeScope) : this.fetchEmployeeOptionRows(groups, commitScope);
  }

  /** Repositories and projects add up each company's own count; a commit counts once across the family. */
  private async fetchKpis(groups: readonly ContributionsScopeGroup[], scope: ScopeFilters, kpiSearch: SearchFilter): Promise<{ rows: ContributionsKpiRow[] }> {
    const served = servedRows(this.commitTable(), groups, () => 'account_id, commit_id, repository_url, project_key', allFilters(scope, kpiSearch));
    const sql = `
      WITH served AS (
        ${served.sql}
      ),
      per_account AS (
        SELECT
          COUNT(DISTINCT project_key) AS projects,
          COUNT(DISTINCT repository_url) AS repositories
        FROM served
        GROUP BY account_id
      )
      SELECT
        (SELECT COALESCE(SUM(projects), 0) FROM per_account) AS PROJECTS_WITH_ACTIVITY,
        (SELECT COALESCE(SUM(repositories), 0) FROM per_account) AS REPOSITORIES,
        (SELECT COUNT(DISTINCT commit_id) FROM served) AS COMMITS
    `;
    return this.snowflakeService.execute<ContributionsKpiRow>(sql, served.binds, scope.queryOptions);
  }

  /** Metric `code`: the commits KPI field carries the code-contribution activity total. */
  private async fetchCodeKpis(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters,
    kpiSearch: SearchFilter
  ): Promise<{ rows: ContributionsKpiRow[] }> {
    const served = servedRows(
      this.codeTable(),
      groups,
      (orgScope) => `account_id, repository_url, project_key, ${scopedColumn(orgScope, 'code_activities')}`,
      allFilters(scope, kpiSearch)
    );
    const sql = `
      WITH served AS (
        ${served.sql}
      ),
      per_account AS (
        SELECT
          COUNT(DISTINCT project_key) AS projects,
          COUNT(DISTINCT repository_url) AS repositories
        FROM served
        GROUP BY account_id
      )
      SELECT
        (SELECT COALESCE(SUM(projects), 0) FROM per_account) AS PROJECTS_WITH_ACTIVITY,
        (SELECT COALESCE(SUM(repositories), 0) FROM per_account) AS REPOSITORIES,
        (SELECT COALESCE(SUM(code_activities), 0) FROM served) AS COMMITS
    `;
    return this.snowflakeService.execute<ContributionsKpiRow>(sql, served.binds, scope.queryOptions);
  }

  private async fetchRepositories(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters,
    repoSearch: SearchFilter,
    query: OrgContributionsQuery,
    pagination: ViewAwarePagination,
    companyOrder: readonly string[]
  ): Promise<{ rows: ContributionsRepoRow[]; firstCommitUnavailable: boolean }> {
    // The lifetime First Commit is lf-dbt's, per account and repository: `org_repo_first_commit_ts` by anyone, or under
    // Exclude team members (lfx-self-serve#4685) `org_repo_first_non_team_commit_ts`, without them. Until that column is
    // built the inclusive one is read, and the payload is flagged and never stored.
    const read = (firstCommitColumn: string) => {
      const served = servedRows(
        this.commitTable(),
        groups,
        (orgScope) =>
          `account_id, repository_url, repository_path, project_id, project_name, project_slug, project_logo, source, commit_id, activity_ts, ${orgScopeColumn(orgScope, firstCommitColumn)} AS first_commit_ts`,
        allFilters(scope, repoSearch)
      );
      return repositoriesSql(served, 'COUNT(DISTINCT commit_id)', 'MAX(activity_ts)', query, pagination, companyOrder);
    };
    // The scope's own column is the one a not-yet-built warehouse reports missing, so the fallback matches on it.
    const nonTeamFirstCommitColumns = [...new Set(groups.map((group) => orgScopeColumn(group.scope, ORG_REPO_FIRST_NON_TEAM_COMMIT_COLUMN)))];
    const result = await readWithOrgTeamMembersFallback(
      query.teamMembers,
      'get_org_lens_contributions_first_commit',
      (firstCommit) => {
        if (firstCommit !== 'exclude') {
          const { sql, binds } = read('org_repo_first_commit_ts');
          return this.snowflakeService.execute<ContributionsRepoRow>(sql, binds, scope.queryOptions);
        }
        const { sql, binds } = read(ORG_REPO_FIRST_NON_TEAM_COMMIT_COLUMN);
        return this.snowflakeService.execute<ContributionsRepoRow>(sql, binds, {
          ...scope.queryOptions,
          expectInvalidIdentifier: [ORG_CDP_TEAM_MEMBER_COLUMN, ...nonTeamFirstCommitColumns],
        });
      },
      nonTeamFirstCommitColumns
    );
    return { rows: result.value.rows, firstCommitUnavailable: result.teamMembersUnavailable };
  }

  /** Metric `code`: the first contribution is lf-dbt's lifetime day per account and repository, window-independent. */
  private async fetchCodeRepositories(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters,
    repoSearch: SearchFilter,
    query: OrgContributionsQuery,
    pagination: ViewAwarePagination,
    companyOrder: readonly string[]
  ): Promise<{ rows: ContributionsRepoRow[]; firstCommitUnavailable: boolean }> {
    const firstContributionColumn =
      query.teamMembers === 'exclude' ? ORG_REPO_FIRST_NON_TEAM_CODE_CONTRIBUTION_COLUMN : ORG_REPO_FIRST_CODE_CONTRIBUTION_COLUMN;
    const served = servedRows(
      this.codeTable(),
      groups,
      (orgScope) =>
        `account_id, repository_url, repository_path, project_id, project_name, project_slug, project_logo, source, activity_date, ${scopedColumn(orgScope, 'code_activities')}, ${orgScopeColumn(orgScope, firstContributionColumn)} AS first_commit_ts`,
      allFilters(scope, repoSearch)
    );
    const { sql, binds } = repositoriesSql(served, 'SUM(code_activities)', 'MAX(activity_date)', query, pagination, companyOrder);
    const result = await this.snowflakeService.execute<ContributionsRepoRow>(sql, binds, scope.queryOptions);
    return { rows: result.rows, firstCommitUnavailable: false };
  }

  private async fetchCommits(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters,
    commitSearch: SearchFilter,
    query: OrgContributionsQuery,
    pagination: ViewAwarePagination,
    companyOrder: readonly string[]
  ): Promise<{ rows: ContributionsCommitRow[] }> {
    const offset = (pagination.page - 1) * pagination.size;
    const order = orderByExpression<ContributionsCommitSortColumn>(query.commitSort, commitOrderByColumn, companyOrder);
    const sortDir = query.commitDir === 1 ? 'ASC' : 'DESC';
    const columns =
      'account_id, commit_id, member_id, person_key, project_name, member_display_name, member_logo, github_username, source, activity_ts, commit_message, commit_url';

    const served = servedRows(this.commitTable(), groups, () => columns, allFilters(scope, commitSearch));
    // One row per commit and company: a commit credited to two companies of a family is listed for each.
    const sql = `
      WITH served AS (
        ${served.sql}
      ),
      commit_rows AS (
        SELECT ${columns}
        FROM served
        QUALIFY ROW_NUMBER() OVER (PARTITION BY account_id, commit_id ORDER BY activity_ts DESC) = 1
      )
      SELECT
        account_id,
        commit_id,
        member_id,
        person_key,
        project_name,
        member_display_name,
        member_logo,
        github_username,
        source,
        activity_ts,
        commit_message,
        commit_url,
        COUNT(*) OVER() AS total_records
      FROM commit_rows
      ORDER BY ${order.sql} ${sortDir}, commit_id ASC, account_id ASC
      LIMIT ${pagination.size} OFFSET ${offset}
    `;
    return this.snowflakeService.execute<ContributionsCommitRow>(sql, [...served.binds, ...order.binds], scope.queryOptions);
  }

  /**
   * Foundations the org made any code contribution to in the window and project type, read from code activity whatever
   * the code-count option, as People → Contributors does. Never narrowed by the foundation, project or employee picks,
   * so the dropdown always offers every foundation to switch to.
   */
  private async fetchFoundationOptionRows(
    groups: readonly ContributionsScopeGroup[],
    codeScope: ScopeFilters
  ): Promise<{ rows: ContributionsFoundationOptionRow[] }> {
    const served = servedRows(
      this.codeTable(),
      groups,
      () => 'foundation_id, foundation_name',
      (orgScope) => ({
        predicate: `${codeScope.datePredicate} ${codeScope.scopePredicate(orgScope)} ${codeScope.accessPredicate} AND foundation_id IS NOT NULL AND foundation_name IS NOT NULL`,
        binds: [...codeScope.accessBinds],
      })
    );
    const sql = `
      WITH served AS (
        ${served.sql}
      )
      SELECT
        foundation_id,
        ANY_VALUE(foundation_name) AS foundation_name
      FROM served
      GROUP BY foundation_id
      ORDER BY foundation_name ASC
    `;
    return this.snowflakeService.execute<ContributionsFoundationOptionRow>(sql, served.binds, codeScope.queryOptions);
  }

  /**
   * Options follow the window and project/commit scope, not the foundation, project or employee picks. Each carries its
   * foundation, so the page lists the picked foundation's projects and drops picks outside it.
   */
  private async fetchProjectOptionRows(groups: readonly ContributionsScopeGroup[], scope: ScopeFilters): Promise<{ rows: ContributionsProjectOptionRow[] }> {
    const served = servedRows(
      this.commitTable(),
      groups,
      () => 'project_id, project_slug, project_name, foundation_id, commit_id',
      optionFilters(scope, false)
    );
    return this.snowflakeService.execute<ContributionsProjectOptionRow>(
      projectOptionsSql(served, 'COUNT(DISTINCT commit_id)'),
      served.binds,
      scope.queryOptions
    );
  }

  private async fetchCodeProjectOptionRows(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters
  ): Promise<{ rows: ContributionsProjectOptionRow[] }> {
    const served = servedRows(
      this.codeTable(),
      groups,
      (orgScope) => `project_id, project_slug, project_name, foundation_id, ${scopedColumn(orgScope, 'code_activities')}`,
      optionFilters(scope, false)
    );
    return this.snowflakeService.execute<ContributionsProjectOptionRow>(projectOptionsSql(served, 'SUM(code_activities)'), served.binds, scope.queryOptions);
  }

  private async fetchEmployeeOptionRows(groups: readonly ContributionsScopeGroup[], scope: ScopeFilters): Promise<{ rows: ContributionsEmployeeOptionRow[] }> {
    const served = servedRows(this.commitTable(), groups, () => 'member_id, member_display_name, commit_id', optionFilters(scope, true));
    return this.snowflakeService.execute<ContributionsEmployeeOptionRow>(
      employeeOptionsSql(served, 'COUNT(DISTINCT commit_id)'),
      served.binds,
      scope.queryOptions
    );
  }

  /** Metric `code`: each member's code-contribution activities in the window, project scope and picked foundation. */
  private async fetchCodeEmployeeOptionRows(
    groups: readonly ContributionsScopeGroup[],
    scope: ScopeFilters
  ): Promise<{ rows: ContributionsEmployeeOptionRow[] }> {
    const served = servedRows(
      this.codeTable(),
      groups,
      (orgScope) => `member_id, member_display_name, ${scopedColumn(orgScope, 'code_activities')}`,
      optionFilters(scope, true)
    );
    return this.snowflakeService.execute<ContributionsEmployeeOptionRow>(employeeOptionsSql(served, 'SUM(code_activities)'), served.binds, scope.queryOptions);
  }
}

/** Which person-level reads a contributions read runs: see `fetchContributionsRaw`. */
type ContributionsPersonReads = 'all' | 'commits' | 'none';

interface ScopeFilters {
  datePredicate: string;
  /** Project scope (and, on commit reads, commit scope) for one organization scope — allow-listed values, inlined. */
  scopePredicate: (orgScope: OrgScopeFilter) => string;
  foundationPredicate: string;
  /** The foundation predicate's binds alone, for the employee options, which skip the project and employee picks. */
  foundationBinds: string[];
  projectPredicate: string;
  employeePredicate: string;
  /** Foundation, project and employee binds, in the order their predicates appear. */
  binds: string[];
  /** Leaves out the projects the caller may not see (a CDP company's), else empty; applied to every read, before the other filters. */
  accessPredicate: string;
  accessBinds: string[];
  /** Snowflake options of every read: under Exclude team members, a missing flag column is expected (lfx-self-serve#4685). */
  queryOptions: SnowflakeQueryOptions | undefined;
}

/**
 * Who the reads are for: `allowedSlugs`, when set, are the only projects a read keeps (none keeps nothing, and a row
 * without a project slug is never kept), and the tables a read may find not built yet.
 */
interface ScopeContext {
  allowedSlugs?: readonly string[];
  expectMissingObject?: string[];
}

interface SearchFilter {
  predicate: string;
  binds: string[];
}

interface ViewAwarePagination {
  page: number;
  size: number;
}

const NO_SEARCH: SearchFilter = { predicate: '', binds: [] };

const NO_SCOPE_CONTEXT: ScopeContext = {};

/** A CDP company's table under the account key name every query reads; the schema is resolved per read. */
function cdpRelation(table: string): string {
  return `(SELECT t.cdp_id AS account_id, t.* FROM ${resolveLfxOnePlatinumSchema()}.${table} t)`;
}

/** An account is in exactly one scope group, so the UNION ALL reads no row twice. */
function servedRows(
  table: string,
  groups: readonly ContributionsScopeGroup[],
  columns: (orgScope: OrgScopeFilter) => string,
  filters: (orgScope: OrgScopeFilter) => SearchFilter
): ContributionsSqlPart {
  const branches = groups.map(({ scope, accounts }) => {
    const filter = filters(scope);
    return {
      sql: `SELECT ${columns(scope)}
        FROM ${table}
        WHERE ${accountPredicate(accounts)}
          ${filter.predicate}`,
      binds: [...accounts, ...filter.binds],
    };
  });
  return {
    sql: branches.map((branch) => branch.sql).join('\n        UNION ALL\n        '),
    binds: branches.flatMap((branch) => branch.binds),
  };
}

function accountPredicate(accounts: readonly string[]): string {
  return accounts.length === 1 ? 'account_id = ?' : `account_id IN (${accounts.map(() => '?').join(', ')})`;
}

/** Aliased to the `all` name, so the queries over the served rows read one name. */
function scopedColumn(orgScope: OrgScopeFilter, column: string): string {
  return `${orgScopeColumn(orgScope, column)} AS ${column}`;
}

function allFilters(scope: ScopeFilters, search: SearchFilter): (orgScope: OrgScopeFilter) => SearchFilter {
  return (orgScope) => ({
    predicate: `${scope.datePredicate}
          ${scope.scopePredicate(orgScope)}
          ${scope.accessPredicate}
          ${scope.foundationPredicate}
          ${scope.projectPredicate}
          ${scope.employeePredicate}
          ${search.predicate}`,
    binds: [...scope.accessBinds, ...scope.binds, ...search.binds],
  });
}

/** Option reads follow the window and scopes only; the employee options also narrow to the picked foundation. */
function optionFilters(scope: ScopeFilters, withFoundation: boolean): (orgScope: OrgScopeFilter) => SearchFilter {
  const keyColumn = withFoundation ? 'member_id' : 'project_id';
  return (orgScope) => ({
    predicate: `${scope.datePredicate}
          ${scope.scopePredicate(orgScope)}
          ${scope.accessPredicate}
          ${withFoundation ? scope.foundationPredicate : ''}
          AND ${keyColumn} IS NOT NULL`,
    binds: [...scope.accessBinds, ...(withFoundation ? scope.foundationBinds : [])],
  });
}

function repositoriesSql(
  served: ContributionsSqlPart,
  countExpression: string,
  lastDateExpression: string,
  query: OrgContributionsQuery,
  pagination: ViewAwarePagination,
  companyOrder: readonly string[]
): ContributionsSqlPart {
  const offset = (pagination.page - 1) * pagination.size;
  const order = orderByExpression<ContributionsSortColumn>(query.sort, repoOrderByColumn, companyOrder);
  const sortDir = query.dir === 1 ? 'ASC' : 'DESC';
  const sql = `
      WITH served AS (
        ${served.sql}
      ),
      repo_agg AS (
        SELECT
          account_id,
          repository_url,
          ANY_VALUE(repository_path) AS repository_path,
          ANY_VALUE(project_id) AS project_id,
          ANY_VALUE(project_name) AS project_name,
          ANY_VALUE(project_slug) AS project_slug,
          ANY_VALUE(project_logo) AS project_logo,
          ANY_VALUE(source) AS source,
          ${countExpression} AS commits,
          MIN(first_commit_ts) AS first_commit_ts,
          ${lastDateExpression} AS last_commit_ts
        FROM served
        GROUP BY account_id, repository_url
      )
      SELECT
        account_id,
        repository_url,
        repository_path,
        project_id,
        project_name,
        project_slug,
        project_logo,
        source,
        commits,
        first_commit_ts,
        last_commit_ts,
        COUNT(*) OVER() AS total_records
      FROM repo_agg
      ORDER BY ${order.sql} ${sortDir}, repository_url ASC, account_id ASC
      LIMIT ${pagination.size} OFFSET ${offset}
    `;
  return { sql, binds: [...served.binds, ...order.binds] };
}

function projectOptionsSql(served: ContributionsSqlPart, countExpression: string): string {
  return `
      WITH served AS (
        ${served.sql}
      )
      SELECT
        project_id,
        ANY_VALUE(project_slug) AS project_slug,
        ANY_VALUE(project_name) AS project_name,
        ANY_VALUE(foundation_id) AS foundation_id,
        ${countExpression} AS commits
      FROM served
      GROUP BY project_id
      ORDER BY commits DESC, project_name ASC
    `;
}

function employeeOptionsSql(served: ContributionsSqlPart, countExpression: string): string {
  return `
      WITH served AS (
        ${served.sql}
      )
      SELECT
        member_id,
        ANY_VALUE(member_display_name) AS member_display_name,
        ${countExpression} AS commits
      FROM served
      GROUP BY member_id
      ORDER BY commits DESC, member_display_name ASC
    `;
}

/** Active tab uses client page/size; inactive tab fetches one row at offset 0 only to read COUNT(*) OVER(). */
function viewAwarePagination(query: OrgContributionsQuery, tab: ContributionsView): ViewAwarePagination {
  if (query.view === tab) {
    return { page: query.page, size: query.size };
  }
  return { page: 1, size: 1 };
}

/**
 * Filters over `ORG_CODE_CONTRIBUTIONS` (one row per authored commit SHA). Under `insights` only commits flagged
 * `is_insights_scope` are read, and "merged" is the Insights scope's own flag.
 */
function buildCommitScopeFilters(query: OrgContributionsQuery, context: ScopeContext = NO_SCOPE_CONTEXT): ScopeFilters {
  return buildScopeFilters(query, context, dateRangePredicate(query.dateRange), (orgScope) => {
    const mergedPredicate = query.commitScope === 'merged' ? `AND ${orgScopeColumn(orgScope, 'is_merged')} = TRUE` : '';
    return `${orgProjectScopePredicate(query.projectScope)} ${mergedPredicate} ${orgScopeFlagPredicate(orgScope)}`;
  });
}

/**
 * Filters over `ORG_CODE_ACTIVITY_DAILY`, which carries the same project, foundation and member columns; commit scope has
 * no meaning for code activity. Under `insights` only rows with Insights-scoped code are read.
 */
function buildCodeScopeFilters(query: OrgContributionsQuery, context: ScopeContext = NO_SCOPE_CONTEXT): ScopeFilters {
  return buildScopeFilters(
    query,
    context,
    activityDatePredicate(query.dateRange),
    (orgScope) => `${orgProjectScopePredicate(query.projectScope)} ${orgScopeRowPredicate(orgScope, 'insights_code_activities')}`
  );
}

/** Every read applies `scopePredicate`, so the team-members exclusion rides along with the project (and commit) scope. */
function buildScopeFilters(
  query: OrgContributionsQuery,
  context: ScopeContext,
  datePredicate: string,
  baseScopePredicate: (orgScope: OrgScopeFilter) => string
): ScopeFilters {
  const accessBinds = [...(context.allowedSlugs ?? [])];
  const teamMembersOptions = orgTeamMembersQueryOptions(query.teamMembers);
  const foundationBinds: string[] = query.foundation ? [query.foundation] : [];
  const foundationPredicate = query.foundation ? 'AND foundation_id = ?' : '';
  const binds: string[] = [...foundationBinds];
  const projectPredicate = projectFilterPredicate(query.projects, binds);
  const employeePredicate = employeeFilterPredicate(query.employees, binds);
  return {
    datePredicate,
    scopePredicate: (orgScope) => `${baseScopePredicate(orgScope)} ${orgTeamMembersPredicate(query.teamMembers)}`.trim(),
    foundationPredicate,
    foundationBinds,
    projectPredicate,
    employeePredicate,
    binds,
    accessPredicate: projectAccessPredicate(context.allowedSlugs),
    accessBinds,
    queryOptions: context.expectMissingObject ? { ...teamMembersOptions, expectMissingObject: context.expectMissingObject } : teamMembersOptions,
  };
}

/** No predicate without an allowlist; with one, only its projects, and nothing for an empty one. */
function projectAccessPredicate(allowedSlugs: readonly string[] | undefined): string {
  if (!allowedSlugs) {
    return '';
  }
  return allowedSlugs.length ? `AND project_slug IN (${allowedSlugs.map(() => '?').join(', ')})` : 'AND FALSE';
}

function buildKpiSearchFilter(query: OrgContributionsQuery): SearchFilter {
  return query.view === 'commits' ? buildCommitSearchFilter(query.search) : buildRepoSearchFilter(query.search);
}

/** Commit-text search has no counterpart in code activity, so the code KPI only follows the repository search. */
function buildCodeKpiSearchFilter(query: OrgContributionsQuery): SearchFilter {
  return query.view === 'commits' ? NO_SEARCH : buildRepoSearchFilter(query.search);
}

function buildRepoSearchFilter(search: string): SearchFilter {
  const trimmed = search.trim();
  if (!trimmed) {
    return NO_SEARCH;
  }
  return { predicate: 'AND repository_path ILIKE ?', binds: [`%${trimmed}%`] };
}

function buildCommitSearchFilter(search: string): SearchFilter {
  const trimmed = search.trim();
  if (!trimmed) {
    return NO_SEARCH;
  }
  const pattern = `%${trimmed}%`;
  return {
    predicate: `
      AND (
        commit_message ILIKE ?
        OR project_name ILIKE ?
        OR member_display_name ILIKE ?
        OR github_username ILIKE ?
      )`,
    binds: [pattern, pattern, pattern, pattern],
  };
}

/**
 * Calendar-day window on `activity_ts`: on or after N days before today, the boundary the code reads and the People
 * models use; none for all time. N comes from the allow-listed range, never from input.
 */
function dateRangePredicate(dateRange: OrgLensTimeRange): string {
  return dateRange === 'all' ? '' : `AND activity_ts::date >= DATEADD(day, -${orgLensTimeRangeDays(dateRange)}, CURRENT_DATE())`;
}

/** Date window on `activity_date`: on or after N days before today; none for all time. */
function activityDatePredicate(dateRange: OrgLensTimeRange): string {
  return dateRange === 'all' ? '' : `AND activity_date >= DATEADD(day, -${orgLensTimeRangeDays(dateRange)}, CURRENT_DATE())`;
}

/** A pick matches that project only, by slug or (for older links) id; never its sub-projects (lfx-self-serve#4559). */
function projectFilterPredicate(projects: string[], binds: string[]): string {
  if (!projects.length) {
    return '';
  }
  const placeholders = projects.map(() => '?').join(', ');
  // project_slug / project_id each get the same binds, in order.
  binds.push(...projects, ...projects);
  return `AND (project_slug IN (${placeholders}) OR project_id IN (${placeholders}))`;
}

function employeeFilterPredicate(employees: string[], binds: string[]): string {
  if (!employees.length) {
    return '';
  }
  const placeholders = employees.map(() => '?').join(', ');
  for (const id of employees) {
    binds.push(id);
  }
  return `AND member_id IN (${placeholders})`;
}

/** The controller refuses the Company sort on one organization. */
function orderByExpression<T extends string>(
  sort: T | ContributionsCompanySortColumn,
  columnOf: (sort: T) => string,
  companyOrder: readonly string[]
): ContributionsSqlPart {
  if (sort !== ORG_CONTRIBUTIONS_COMPANY_SORT) {
    return { sql: columnOf(sort as T), binds: [] };
  }
  return { sql: `CASE account_id ${companyOrder.map((_account, index) => `WHEN ? THEN ${index}`).join(' ')} END`, binds: [...companyOrder] };
}

function repoOrderByColumn(sort: ContributionsSortColumn): string {
  switch (sort) {
    case 'firstCommit':
      return 'first_commit_ts';
    case 'lastCommit':
      return 'last_commit_ts';
    case 'commits':
      return 'commits';
  }
}

function commitOrderByColumn(sort: ContributionsCommitSortColumn): string {
  switch (sort) {
    case 'project':
      return 'project_name';
    case 'committer':
      return 'member_display_name';
    case 'username':
      return 'github_username';
    case 'date':
      return 'activity_ts';
  }
}

function toResponse(
  accountId: string,
  query: OrgContributionsQuery,
  raw: ContributionsRaw,
  organizationOf: ReadonlyMap<string, OrgLensRowOrganization> | null
): OrgContributionsResponse {
  const withOrganization = <T>(row: T, rowAccountId: string | undefined): T => {
    const organization = organizationOf && rowAccountId ? organizationOf.get(rowAccountId) : undefined;
    return organization ? { ...row, organization } : row;
  };
  return {
    accountId,
    dateRange: query.dateRange,
    kpis: mapKpis(raw.kpiRows[0]),
    repositories: query.view === 'repositories' ? raw.repoRows.map((row) => withOrganization(mapRepoRow(row), row.ACCOUNT_ID)) : [],
    commits: query.view === 'commits' ? raw.commitRows.map((row) => withOrganization(mapCommitRow(row), row.ACCOUNT_ID)) : [],
    foundationOptions: raw.foundationOptionRows.map((row) => ({ foundationId: row.FOUNDATION_ID, foundationName: row.FOUNDATION_NAME })),
    projectOptions: raw.projectOptionRows.map(mapProjectOption),
    employeeOptions: raw.employeeOptionRows.map(mapEmployeeOption),
    totalRecords: raw.repoRows.length > 0 ? raw.repoRows[0].TOTAL_RECORDS : 0,
    commitsTotalRecords: raw.commitRows.length > 0 ? raw.commitRows[0].TOTAL_RECORDS : 0,
    ...(raw.teamMembersUnavailable ? { teamMembersUnavailable: true as const } : {}),
  };
}

function mapKpis(row: ContributionsKpiRow | undefined): OrgContributionsKpis {
  return {
    projectsWithActivity: Number(row?.PROJECTS_WITH_ACTIVITY ?? 0),
    repositories: Number(row?.REPOSITORIES ?? 0),
    commits: Number(row?.COMMITS ?? 0),
  };
}

function mapProjectOption(row: ContributionsProjectOptionRow): OrgContributionProjectOption {
  return {
    slug: row.PROJECT_SLUG ?? row.PROJECT_ID,
    projectId: row.PROJECT_ID,
    name: row.PROJECT_NAME ?? row.PROJECT_ID,
    commits: row.COMMITS ?? 0,
    foundationId: row.FOUNDATION_ID,
  };
}

function mapEmployeeOption(row: ContributionsEmployeeOptionRow): OrgContributionEmployeeOption {
  return {
    id: row.MEMBER_ID,
    displayName: row.MEMBER_DISPLAY_NAME ?? row.MEMBER_ID,
    commits: row.COMMITS ?? 0,
  };
}

function accountIdsOf(organizations: readonly OrgRollUpSetOrg[]): string[] {
  return organizations.map((organization) => organization.accountId);
}

function rowOrganization(organization: OrgRollUpSetOrg): OrgLensRowOrganization {
  return { accountId: organization.accountId, name: organization.name };
}

/**
 * Deterministic, key-safe cache-key suffix covering every query field that changes the SQL (filter arrays sorted so
 * member order never fragments the key, and kept as arrays so JSON delimits their values: a value holding a comma
 * cannot collide with two values). A SHA-256 hex digest, so the free-text search cannot grow the key.
 */
function contributionsSignature(query: OrgContributionsQuery): string {
  const parts = [
    query.dateRange,
    query.projectScope,
    query.commitScope,
    query.metric,
    query.view,
    query.search,
    query.sort,
    query.dir,
    query.commitSort,
    query.commitDir,
    query.page,
    query.size,
    query.foundation,
    [...query.projects].sort(),
    [...query.employees].sort(),
    query.teamMembers,
    query.orgScope,
  ];
  return createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex');
}

function isStorable(value: ContributionsRaw): boolean {
  return !value.teamMembersUnavailable && !value.firstCommitUnavailable;
}

function isContributionsRaw(value: unknown): boolean {
  const v = value as Partial<Record<keyof ContributionsRaw, unknown>> | null;
  return (
    !!v &&
    isRowArray(v.kpiRows, 'PROJECTS_WITH_ACTIVITY', 'REPOSITORIES', 'COMMITS') &&
    isRowArray(v.repoRows, 'REPOSITORY_URL') &&
    isRowArray(v.commitRows, 'COMMIT_ID') &&
    isRowArray(v.foundationOptionRows, 'FOUNDATION_ID', 'FOUNDATION_NAME') &&
    isRowArray(v.projectOptionRows, 'PROJECT_ID', 'FOUNDATION_ID') &&
    isRowArray(v.employeeOptionRows, 'MEMBER_ID')
  );
}

/** Array guard that validates every element so a single corrupt/legacy row degrades the whole entry to a cache miss: each element must be a non-null object carrying all required contract keys. */
function isRowArray(value: unknown, ...requiredKeys: string[]): boolean {
  return (
    Array.isArray(value) &&
    value.every((row) => {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) return false;
      return requiredKeys.every((key) => key in (row as Record<string, unknown>));
    })
  );
}

function mapRepoRow(row: ContributionsRepoRow): OrgContributionRepoRow {
  return {
    repositoryId: row.REPOSITORY_URL,
    repositoryPath: row.REPOSITORY_PATH,
    projectId: row.PROJECT_ID ?? '',
    projectName: row.PROJECT_NAME ?? '—',
    projectSlug: row.PROJECT_SLUG,
    projectLogoUrl: row.PROJECT_LOGO,
    source: row.SOURCE ?? 'git',
    upstreamUrl: row.REPOSITORY_URL,
    commits: row.COMMITS ?? 0,
    firstCommitTs: toIsoTimestamp(row.FIRST_COMMIT_TS),
    lastCommitTs: toIsoTimestamp(row.LAST_COMMIT_TS),
  };
}

function mapCommitRow(row: ContributionsCommitRow): OrgContributionCommitRow {
  // Prefer warehouse person_key (matches detail endpoint); cdp: fallback only when column is null.
  const personKey = row.PERSON_KEY ?? (row.MEMBER_ID ? `cdp:${row.MEMBER_ID}` : null);
  return {
    commitSha: row.COMMIT_ID,
    contributorId: row.MEMBER_ID,
    personKey,
    projectName: row.PROJECT_NAME ?? '—',
    committerName: row.MEMBER_DISPLAY_NAME ?? 'Unknown',
    committerAvatarUrl: row.MEMBER_LOGO,
    committerTitle: null,
    username: parseGithubUsername(row.GITHUB_USERNAME),
    source: row.SOURCE ?? 'git',
    committedTs: toIsoTimestamp(row.ACTIVITY_TS) ?? '',
    message: row.COMMIT_MESSAGE ?? '',
    commitUrl: row.COMMIT_URL,
  };
}

function emptyResponse(accountId: string, dateRange: OrgLensTimeRange): OrgContributionsResponse {
  return {
    accountId,
    dateRange,
    kpis: { projectsWithActivity: 0, repositories: 0, commits: 0 },
    repositories: [],
    commits: [],
    foundationOptions: [],
    projectOptions: [],
    employeeOptions: [],
    totalRecords: 0,
    commitsTotalRecords: 0,
  };
}
