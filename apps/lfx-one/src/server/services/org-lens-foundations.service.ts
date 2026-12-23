// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_MEMBERSHIP_AVAILABLE, ORG_LENS_TAC_TOC_SEAT_FILTER, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type { OrgLensFoundationsAndProjectsResponse, OrgLensFoundationsRawRow } from '@lfx-one/shared/interfaces';

import { emptyOrgLensFoundationsResponse, shapeOrgLensFoundationsResponse } from '../helpers/org-lens-foundations-shape.helper';
import { fetchLfProjectMaintainerRoles } from '../helpers/org-maintainer-roles-sql.helper';
import { orgPeopleTable } from '../helpers/org-people-source.helper';
import { SnowflakeService } from './snowflake.service';
import { withOrgCache } from './valkey.service';

/**
 * Service for the Org Lens "Foundations and Projects" section.
 *
 * Reads from two pre-aggregated upstream tables:
 * - the foundations rollup — one row per (account_id, foundation_id)
 * - the per-project detail — one row per (account_id, foundation_id, project_id)
 *
 * Single Snowflake query per render.
 * Returns an empty envelope (200 + empty rows) for orgs with zero
 * engagement — NEVER a 404.
 */
export class OrgLensFoundationsService {
  private snowflakeService: SnowflakeService;

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
  }

  public async getFoundationsAndProjects(accountId: string): Promise<OrgLensFoundationsAndProjectsResponse> {
    // Serve but never cache incomplete maintainer data. v10 adds each project's technical influence.
    let rolesMissing = false;
    return withOrgCache(
      accountId,
      'foundations:v10',
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        const fetched = await this.fetchFoundationsAndProjects(accountId);
        rolesMissing = fetched.rolesMissing;
        return fetched.response;
      },
      OrgLensFoundationsService.isFoundationsResponse,
      () => !rolesMissing
    );
  }

  // Rejects a corrupt/legacy entry (degrade to a miss) before it reaches shapeResponse consumers.
  private static isFoundationsResponse(value: unknown): value is OrgLensFoundationsAndProjectsResponse {
    return (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof (value as OrgLensFoundationsAndProjectsResponse).accountId === 'string' &&
      typeof (value as OrgLensFoundationsAndProjectsResponse).membership?.available === 'boolean' &&
      Array.isArray((value as OrgLensFoundationsAndProjectsResponse).rows)
    );
  }

  private async fetchFoundationsAndProjects(accountId: string): Promise<{ response: OrgLensFoundationsAndProjectsResponse; rolesMissing: boolean }> {
    // Single LEFT JOIN against the two pre-aggregated rollups. ORDER BY is
    // CASE-guarded so `project_count_lf` only sorts non-member LF rows and
    // NEVER member rows (which sort by tier_rank then foundation_name).
    // Inner projects array is sorted by commits DESC. Maintainers per project
    // are the account's LF maintainer roles, read alongside and matched on the project id.
    const query = `
      SELECT
        f.ACCOUNT_ID,
        f.ACCOUNT_NAME,
        f.FOUNDATION_ID,
        f.FOUNDATION_SLUG,
        f.FOUNDATION_NAME,
        f.FOUNDATION_LOGO_URL,
        f.IS_MEMBER,
        f.IS_OUTSIDE_LF,
        f.MEMBERSHIP_TIER_CLASS,
        f.MEMBERSHIP_TIER_DISPLAY_NAME,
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
        p.TECH_INFLUENCE_NORMALIZED                    AS PROJECT_TECHNICAL_INFLUENCE,
        p.CONTRIBUTORS_COUNT                           AS PROJECT_CONTRIBUTORS_COUNT,
        p.COLLABORATORS_COUNT                          AS PROJECT_COLLABORATORS_COUNT,
        p.COMMITS_COUNT                                AS PROJECT_COMMITS_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_FOUNDATIONS_AND_PROJECTS f
      LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_FOUNDATION_PROJECTS_DETAIL p
        ON p.ACCOUNT_ID = f.ACCOUNT_ID
        AND p.FOUNDATION_ID = f.FOUNDATION_ID
      WHERE f.ACCOUNT_ID = ?
      ORDER BY
        CASE WHEN f.IS_OUTSIDE_LF THEN 2 WHEN f.IS_MEMBER THEN 0 ELSE 1 END,
        CASE WHEN f.IS_MEMBER THEN f.TIER_RANK END ASC NULLS LAST,
        CASE WHEN NOT f.IS_MEMBER AND NOT f.IS_OUTSIDE_LF THEN f.PROJECT_COUNT_LF END DESC NULLS LAST,
        f.FOUNDATION_NAME ASC,
        p.COMMITS_COUNT DESC NULLS LAST
    `;

    const [result, { roles, teamMembersUnavailable }, tacToc] = await Promise.all([
      this.snowflakeService.execute<OrgLensFoundationsRawRow>(query, [accountId]),
      fetchLfProjectMaintainerRoles(this.snowflakeService, accountId),
      this.snowflakeService.execute<{ FOUNDATION_ID: string }>(
        `SELECT DISTINCT FOUNDATION_ID FROM ${orgPeopleTable('account', 'ORG_PEOPLE_COMMITTEE_MEMBERSHIP')}
         WHERE ACCOUNT_ID = ? AND ${ORG_LENS_TAC_TOC_SEAT_FILTER}`,
        [accountId]
      ),
    ]);
    const rolesMissing = roles === null || teamMembersUnavailable;

    if (result.rows.length === 0) {
      return { response: emptyOrgLensFoundationsResponse(accountId, ORG_LENS_MEMBERSHIP_AVAILABLE), rolesMissing };
    }

    const tacTocFoundationIds = new Set(tacToc.rows.map((row) => row.FOUNDATION_ID));
    return { response: shapeOrgLensFoundationsResponse(accountId, result.rows, roles, ORG_LENS_MEMBERSHIP_AVAILABLE, tacTocFoundationIds), rolesMissing };
  }
}
