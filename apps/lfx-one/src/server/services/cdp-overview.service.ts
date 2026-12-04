// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, ORG_LENS_DEFAULT_TIME_RANGE, ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT, VALKEY_CACHE } from '@lfx-one/shared/constants';
import { orgTrainingCompletionRatePct } from '@lfx-one/shared/utils';

import type {
  CdpCompanyServiceResult,
  CdpOverviewContributorsHeadlineRow,
  CdpOverviewContributorsMonthlyRow,
  CdpOverviewCoverageRow,
  CdpOverviewEventsMonthlyRow,
  CdpOverviewFoundationsCacheEntry,
  CdpOverviewMaintainerRolesMonthlyRow,
  CdpOverviewMaintainerRolesRow,
  CdpOverviewTrainingStatsRow,
  OrgFoundationCoverageResponse,
  OrgInvolvementContributorsMonthlyResponse,
  OrgInvolvementEventAttendanceMonthlyResponse,
  OrgInvolvementMaintainersMonthlyResponse,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensFoundationsRawRow,
  OrgTrainingStats,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { toIsoTimestamp } from '../helpers/date-format.helper';
import { emptyOrgLensFoundationsResponse, shapeOrgLensFoundationsResponse } from '../helpers/org-lens-foundations-shape.helper';
import { isMissingObjectError } from '../helpers/snowflake-error.helper';
import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { CdpCompanyService } from './cdp-company.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { buildCdpCompanyCacheKey, valkeyService } from './valkey.service';

const FOUNDATIONS_TABLES = ['CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS', 'CDP_OVERVIEW_FOUNDATION_PROJECTS_DETAIL'] as const;

const formatMonthLabel = (date: Date | string): string => new Date(date).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * The Company Lens Overview of a CDP company (lfx-self-serve#2092): the same response objects the account Overview
 * endpoints return, read from the `CDP_OVERVIEW_*` tables keyed by the CDP id. Counts and labels only.
 *
 * Every method runs behind the Overview key resolver (`cdpOverviewGate`): the caller is LF staff and the id is a listed
 * CDP company, so each cache entry here is read and filled only after that check. Entries live in the CDP namespace
 * (`cdp-company:v1:<cdp id>:overview:<figure>`), never under the per-account keys.
 *
 * The tables ship from lf-dbt ahead of this app. Until one exists in the environment, or when its read fails, its
 * figure is unavailable, never a zero that was not read: a `null` headline (the card shows its dash) and an empty
 * trend; the training stats and the Foundations and Projects table answer 503 `SECTION_COULD_NOT_LOAD` (their error
 * state). An empty successful read is a measured 0. An unavailable answer is served, never stored.
 */
export class CdpOverviewService {
  private readonly snowflakeService = SnowflakeService.getInstance();
  private readonly cdpCompanyService = new CdpCompanyService();

  public async getFoundationCoverage(cdpId: string): Promise<OrgFoundationCoverageResponse> {
    const rows = await this.cachedRows<CdpOverviewCoverageRow>(
      cdpId,
      'coverage',
      'CDP_OVERVIEW_FOUNDATION_COVERAGE',
      'foundation_id, foundation_slug, foundation_name, foundation_count',
      'ORDER BY foundation_name ASC'
    );
    return {
      accountId: cdpId,
      // No row read successfully is a measured 0; a read that did not happen is unknown.
      foundationCount: rows === null ? null : Number(rows[0]?.FOUNDATION_COUNT ?? 0),
      foundations: (rows ?? []).map((row) => ({ foundationId: row.FOUNDATION_ID, foundationSlug: row.FOUNDATION_SLUG, foundationName: row.FOUNDATION_NAME })),
    };
  }

  /** Active Contributors: the 2-year headline (every project, CDP team members left out) and the 12-month trend. */
  public async getContributorsMonthly(cdpId: string): Promise<OrgInvolvementContributorsMonthlyResponse> {
    const [headline, trend] = await Promise.all([
      this.cachedRows<CdpOverviewContributorsHeadlineRow>(cdpId, 'contributors', 'CDP_OVERVIEW_CONTRIBUTORS', 'active_contributors', 'LIMIT 1'),
      this.cachedRows<CdpOverviewContributorsMonthlyRow>(
        cdpId,
        'contributors-monthly',
        'CDP_OVERVIEW_CONTRIBUTORS_MONTHLY',
        'month_start_date, unique_contributors_excluding_team_members AS unique_contributors',
        'ORDER BY month_start_date ASC'
      ),
    ]);
    return {
      accountId: cdpId,
      totalActiveContributors: headline === null ? null : Number(headline[0]?.ACTIVE_CONTRIBUTORS ?? 0),
      monthlyData: (trend ?? []).map((row) => Number(row.UNIQUE_CONTRIBUTORS ?? 0)),
      monthlyLabels: (trend ?? []).map((row) => formatMonthLabel(row.MONTH_START_DATE)),
    };
  }

  /** Maintainer roles: the 2-year headline (every project, CDP team members' roles left out) and the 12-month trend. */
  public async getMaintainersMonthly(cdpId: string): Promise<OrgInvolvementMaintainersMonthlyResponse> {
    const [roles, trend] = await Promise.all([
      this.maintainerRoles(cdpId),
      this.cachedRows<CdpOverviewMaintainerRolesMonthlyRow>(
        cdpId,
        'maintainer-roles-monthly',
        'CDP_OVERVIEW_MAINTAINER_ROLES_MONTHLY',
        'metric_month, active_roles_excluding_team_members AS active_roles',
        'ORDER BY metric_month ASC'
      ),
    ]);
    return {
      accountId: cdpId,
      // `null` (roles table not built yet) is unavailable: the page shows a dash, never zero.
      maintainerRoles: roles === null ? null : roles.reduce((sum, row) => sum + Number(row.MAINTAINER_ROLES ?? 0), 0),
      monthlyData: (trend ?? []).map((row) => Number(row.ACTIVE_ROLES ?? 0)),
      monthlyLabels: (trend ?? []).map((row) => formatMonthLabel(row.METRIC_MONTH)),
    };
  }

  /** Event Attendees (registered or attended) and Event Speakers: distinct people over 2 years, and per month. */
  public async getEventAttendanceMonthly(cdpId: string, companyName: string): Promise<OrgInvolvementEventAttendanceMonthlyResponse> {
    const read = await this.cachedRows<CdpOverviewEventsMonthlyRow>(
      cdpId,
      'events-monthly',
      'CDP_OVERVIEW_EVENT_PARTICIPATION_MONTHLY',
      'month_start_date, attendees, speakers, total_attendees, total_speakers',
      'ORDER BY month_start_date ASC'
    );
    const rows = read ?? [];
    return {
      accountId: cdpId,
      accountName: companyName,
      totalAttended: read === null ? null : Number(rows[0]?.TOTAL_ATTENDEES ?? 0),
      totalSpeakers: read === null ? null : Number(rows[0]?.TOTAL_SPEAKERS ?? 0),
      attendeesMonthlyData: rows.map((row) => Number(row.ATTENDEES ?? 0)),
      speakersMonthlyData: rows.map((row) => Number(row.SPEAKERS ?? 0)),
      monthlyLabels: rows.map((row) => formatMonthLabel(row.MONTH_START_DATE)),
    };
  }

  /**
   * Training stats for the Training page's default range (Past 2 years, no filter), the only state the Overview reads.
   * A company has no people list and no training roster, so those figures are `null`. A table not built yet, or a
   * failed read, answers 503 `SECTION_COULD_NOT_LOAD`, and the Education tiles show their dash.
   */
  public async getTrainingStats(cdpId: string): Promise<CdpCompanyServiceResult<OrgTrainingStats>> {
    const rows = await this.cachedRows<CdpOverviewTrainingStatsRow>(
      cdpId,
      'training-stats',
      'CDP_OVERVIEW_TRAINING_STATS',
      'people_with_training_activity, courses_taken, certifications, certified_people, trainings_completed, people_in_training, as_of_ts',
      'LIMIT 1'
    );
    if (rows === null) {
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
    }
    const row = rows[0];
    const coursesTaken = Number(row?.COURSES_TAKEN ?? 0);
    const certifications = Number(row?.CERTIFICATIONS ?? 0);
    const trainingsCompleted = Number(row?.TRAININGS_COMPLETED ?? 0);
    const stats: OrgTrainingStats = {
      range: ORG_LENS_DEFAULT_TIME_RANGE,
      asOf: toIsoTimestamp(row?.AS_OF_TS ?? null),
      rosterMembers: null,
      rosterMembersAsOf: null,
      peopleWithTrainingActivity: Number(row?.PEOPLE_WITH_TRAINING_ACTIVITY ?? 0),
      learnersOutsidePeopleList: null,
      coursesTaken,
      certifications,
      certifiedPeople: Number(row?.CERTIFIED_PEOPLE ?? 0),
      trainingsCompleted,
      completionRatePct: orgTrainingCompletionRatePct({ coursesTaken, certifications, trainingsCompleted }),
      coursesInProgress: coursesTaken - certifications - trainingsCompleted,
      peopleInTraining: Number(row?.PEOPLE_IN_TRAINING ?? 0),
    };
    return { ok: true, value: stats, outcome: 'ok' };
  }

  /**
   * Foundations and Projects. The cache holds the unfiltered warehouse rows; per request, an LF project row is kept
   * only when the caller passes `project#viewer` on it (one strict batch, as the CDP Projects section does), and a
   * foundation left with no project is dropped. Projects outside the LF have no LFX project to check and are kept.
   * An authorizer failure answers 503 `SECTION_COULD_NOT_VERIFY`. Membership is not known for a CDP company: the
   * response says so and carries `null` for the membership figures.
   */
  public async getFoundationsAndProjects(
    req: Request,
    cdpId: string,
    companyName: string
  ): Promise<CdpCompanyServiceResult<OrgLensFoundationsAndProjectsResponse>> {
    const [entry, roles] = await Promise.all([this.foundationsRows(cdpId), this.maintainerRoles(cdpId)]);
    // A table not built yet is not "no foundations": the table shows its error state, never an empty claim.
    if (entry.missing) {
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
    }
    if (entry.rows.length === 0) {
      return { ok: true, value: { ...emptyOrgLensFoundationsResponse(cdpId, ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT), accountName: companyName }, outcome: 'ok' };
    }

    const lfSlugs = [...new Set(entry.rows.flatMap((row) => (row.PROJECT_IS_LF_PROJECT === true && row.PROJECT_SLUG ? [row.PROJECT_SLUG] : [])))];
    let viewable: Set<string>;
    try {
      viewable = await this.cdpCompanyService.viewableProjectSlugs(req, lfSlugs);
    } catch (error) {
      logger.warning(req, 'get_cdp_overview_foundations_and_projects', 'Project viewer check failed; CDP Overview projects cannot be verified', { err: error });
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_VERIFY, outcome: 'could_not_verify' };
    }

    const kept = entry.rows.filter(
      (row) => row.PROJECT_ID !== null && (row.PROJECT_IS_LF_PROJECT !== true || (!!row.PROJECT_SLUG && viewable.has(row.PROJECT_SLUG)))
    );
    const projectsPerFoundation = new Map<string, number>();
    for (const row of kept) {
      projectsPerFoundation.set(row.FOUNDATION_ID, (projectsPerFoundation.get(row.FOUNDATION_ID) ?? 0) + 1);
    }
    const rows = kept.map((row) => ({ ...row, ACCOUNT_NAME: companyName, PROJECT_COUNT_LF: projectsPerFoundation.get(row.FOUNDATION_ID) ?? 0 }));
    if (rows.length === 0) {
      return { ok: true, value: { ...emptyOrgLensFoundationsResponse(cdpId, ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT), accountName: companyName }, outcome: 'ok' };
    }

    const lfRoles =
      roles === null
        ? null
        : new Map(roles.flatMap((row) => (row.IS_LF_PROJECT === true && row.PROJECT_ID ? [[row.PROJECT_ID, Number(row.MAINTAINER_ROLES ?? 0)] as const] : [])));
    return { ok: true, value: shapeOrgLensFoundationsResponse(cdpId, rows, lfRoles, ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT), outcome: 'ok' };
  }

  /** The company's maintainer roles per project over the last 2 years; `null` when the table is missing or the read fails. */
  private maintainerRoles(cdpId: string): Promise<CdpOverviewMaintainerRolesRow[] | null> {
    return this.cachedRows<CdpOverviewMaintainerRolesRow>(
      cdpId,
      'maintainer-roles',
      'CDP_OVERVIEW_MAINTAINER_ROLES',
      'project_id, is_lf_project, maintainer_roles',
      'ORDER BY project_id'
    );
  }

  /**
   * The rollup rows LEFT JOINed to their projects, in the account read's order: LF rows by project count, the Outside
   * LF row last, projects by commits. Either table missing answers no rows, unstored.
   */
  private foundationsRows(cdpId: string): Promise<CdpOverviewFoundationsCacheEntry> {
    const schema = resolveLfxOnePlatinumSchema();
    const sql = `
      SELECT
        f.CDP_ID                                       AS ACCOUNT_ID,
        f.COMPANY_NAME                                 AS ACCOUNT_NAME,
        f.FOUNDATION_ID,
        f.FOUNDATION_SLUG,
        f.FOUNDATION_NAME,
        f.FOUNDATION_LOGO_URL,
        f.IS_MEMBER,
        f.IS_OUTSIDE_LF,
        f.MEMBERSHIP_TIER_CLASS,
        NULL                                           AS MEMBERSHIP_TIER_DISPLAY_NAME,
        f.TIER_RANK,
        f.PROJECT_COUNT_LF,
        f.INFLUENCE_LEADING_COUNT,
        f.INFLUENCE_CONTRIBUTING_COUNT,
        f.INFLUENCE_PARTICIPATING_COUNT,
        f.INFLUENCE_SILENT_COUNT,
        f.BOARD_MEMBER_SEAT_COUNT,
        f.COMMITTEE_MEMBER_SEAT_COUNT,
        f.MEETINGS_THIS_WEEK_TOTAL,
        f.MEETINGS_THIS_WEEK_BOARD,
        f.MEETINGS_THIS_WEEK_TECHNICAL,
        f.MEETINGS_THIS_WEEK_MARKETING,
        f.MEETINGS_THIS_WEEK_WORKING_GROUP,
        f.MEETINGS_THIS_WEEK_OTHER,
        f.GOVERNANCE_ATTENDANCE_PCT,
        f.GOVERNANCE_PARTICIPATION_BUCKET,
        f.ORG_ROLE,
        f.VOTING_STATUS,
        f.ROW_KIND,
        p.PROJECT_ID                                   AS PROJECT_ID,
        p.PROJECT_SLUG                                 AS PROJECT_SLUG,
        p.PROJECT_NAME                                 AS PROJECT_NAME,
        p.IS_LF_PROJECT                                AS PROJECT_IS_LF_PROJECT,
        p.INFLUENCE_MAX_BUCKET                         AS PROJECT_INFLUENCE_MAX_BUCKET,
        p.CONTRIBUTORS_COUNT                           AS PROJECT_CONTRIBUTORS_COUNT,
        p.COLLABORATORS_COUNT                          AS PROJECT_COLLABORATORS_COUNT,
        p.COMMITS_COUNT                                AS PROJECT_COMMITS_COUNT
      FROM ${schema}.CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS f
      LEFT JOIN ${schema}.CDP_OVERVIEW_FOUNDATION_PROJECTS_DETAIL p
        ON p.CDP_ID = f.CDP_ID
        AND p.FOUNDATION_ID = f.FOUNDATION_ID
      WHERE f.CDP_ID = ?
      ORDER BY
        CASE WHEN f.IS_OUTSIDE_LF THEN 1 ELSE 0 END,
        CASE WHEN NOT f.IS_OUTSIDE_LF THEN f.PROJECT_COUNT_LF END DESC NULLS LAST,
        f.FOUNDATION_NAME ASC,
        p.COMMITS_COUNT DESC NULLS LAST
    `;
    return valkeyService.withCache<CdpOverviewFoundationsCacheEntry>(
      buildCdpCompanyCacheKey(cdpId, 'overview:foundations'),
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        try {
          const result = await this.snowflakeService.execute<OrgLensFoundationsRawRow>(sql, [cdpId], { expectMissingObject: FOUNDATIONS_TABLES });
          return { rows: result.rows, missing: false };
        } catch (error) {
          if (FOUNDATIONS_TABLES.some((table) => isMissingObjectError(error, table))) return { rows: [], missing: true };
          throw error;
        }
      },
      (value) => typeof value === 'object' && value !== null && Array.isArray((value as CdpOverviewFoundationsCacheEntry).rows),
      (value) => !value.missing
    );
  }

  /**
   * One bound read of a served `CDP_OVERVIEW_*` table for one CDP id, cached per figure: only the contract's columns.
   * `null` when the table does not exist yet (not counted toward the shared Snowflake circuit breaker) or the read
   * fails; `null` is never stored. `[]` is a successful read with no rows.
   */
  private async cachedRows<T>(cdpId: string, figure: string, table: string, columns: string, tail: string): Promise<T[] | null> {
    try {
      return await this.readRows<T>(cdpId, figure, table, columns, tail);
    } catch (error) {
      logger.warning(undefined, 'get_cdp_overview_figure', 'CDP Overview read failed; the figure is unavailable', { figure, err: error });
      return null;
    }
  }

  private async readRows<T>(cdpId: string, figure: string, table: string, columns: string, tail: string): Promise<T[] | null> {
    const entry = await valkeyService.withCache<{ rows: T[] | null }>(
      buildCdpCompanyCacheKey(cdpId, `overview:${figure}`),
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        try {
          const sql = `SELECT ${columns} FROM ${resolveLfxOnePlatinumSchema()}.${table} WHERE cdp_id = ? ${tail}`;
          const result = await this.snowflakeService.execute<T>(sql, [cdpId], { expectMissingObject: table });
          return { rows: result.rows };
        } catch (error) {
          if (isMissingObjectError(error, table)) return { rows: null };
          throw error;
        }
      },
      (value) => typeof value === 'object' && value !== null && Array.isArray((value as { rows: unknown }).rows),
      (value) => value.rows !== null
    );
    return entry.rows;
  }
}
