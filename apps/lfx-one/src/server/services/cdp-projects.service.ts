// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, DEFAULT_ALL_ACTIVITIES_PROJECT_LIMIT, ORG_LENS_PROJECT_ROW_COLUMNS_SQL, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type { CdpCompanyServiceResult, CdpOverviewCompany, CdpProjectsRow, OrgLensProjectsResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { anonymousProjectPeople, latestOrgLensProjectsTimestamp, mapOrgLensProjectRow } from '../helpers/org-lens-project-row.helper';
import { isInvalidIdentifierError, isMissingObjectError } from '../helpers/snowflake-error.helper';
import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { CdpCompanyService } from './cdp-company.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { buildCdpCompanyCacheKey, valkeyService } from './valkey.service';

const TABLE = 'CDP_PROJECTS';
const OPERATION = 'get_cdp_projects';

/**
 * The Company Lens Projects page of a CDP company (lfx-self-serve#6610): the account page's `OrgLensProjectsResponse`,
 * read from `CDP_PROJECTS` keyed by the CDP id. The warehouse lists LF projects (the ones the Project lens lists) and
 * projects outside the LF, ranked together as the account page ranks them; the read takes the top 50 by that rank.
 *
 * Runs behind the CDP key resolver: the caller is LF staff and the id a listed CDP company, so the cache entry
 * (`cdp-company:v1:<cdp id>:projects:v2`, the unfiltered rows) is read and filled only after that check. Per request a
 * row is kept only when the caller passes `project#viewer` on its project (one strict batch), except a project outside
 * the LF that no v2 project has the slug of; a failed check answers
 * 503 `SECTION_COULD_NOT_VERIFY`. A table not built yet, or a failed read, answers 503 `SECTION_COULD_NOT_LOAD` and is
 * never stored: the page shows its error state, never an empty list that was not read.
 *
 * The table has counts, no people: each project's contributors and participants travel as anonymous placeholders of
 * the counted length (as the all employee view sends them), and it lists no maintainers.
 */
export class CdpProjectsService {
  private readonly snowflakeService = SnowflakeService.getInstance();
  private readonly cdpCompanyService = new CdpCompanyService();

  public async getProjects(req: Request, company: CdpOverviewCompany): Promise<CdpCompanyServiceResult<OrgLensProjectsResponse>> {
    let rows: CdpProjectsRow[] | null;
    try {
      rows = await this.readRows(company.cdpId);
    } catch (error) {
      logger.warning(req, OPERATION, 'CDP Projects read failed', { err: error });
      rows = null;
    }
    if (rows === null) {
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
    }

    let access: { viewable: Set<string>; unresolved: Set<string> };
    try {
      access = await this.cdpCompanyService.projectViewAccess(req, [...new Set(rows.map((row) => row.PROJECT_SLUG))]);
    } catch (error) {
      logger.warning(req, OPERATION, 'Project viewer check failed; CDP Projects cannot be verified', { err: error });
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_VERIFY, outcome: 'could_not_verify' };
    }

    // A project outside the LF (`IS_LF_PROJECT` false) is public on Insights and has no v2 project to gate, so it is kept
    // when no v2 project has its slug. The slug lookup alone cannot prove that (a miss also covers a project hidden from the
    // responder), so the warehouse lists a project as outside the LF only when no Salesforce project of any status has its
    // slug. Anything else, including an unknown flag, needs `project#viewer`.
    const kept = rows.filter((row) => access.viewable.has(row.PROJECT_SLUG) || (row.IS_LF_PROJECT === false && access.unresolved.has(row.PROJECT_SLUG)));
    return {
      ok: true,
      outcome: 'ok',
      value: {
        orgSlug: company.cdpId,
        orgName: company.name,
        dataUpdatedAt: latestOrgLensProjectsTimestamp(kept) ?? new Date().toISOString(),
        projects: kept.map((row) =>
          mapOrgLensProjectRow(row, {
            maintainers: [],
            contributors: anonymousProjectPeople(row.PROJECT_SLUG, 'contributor', row.CONTRIBUTORS_COUNT),
            participants: anonymousProjectPeople(row.PROJECT_SLUG, 'participant', row.PARTICIPANTS_COUNT),
          })
        ),
      },
    };
  }

  /**
   * The company's rows in rank order, unfiltered and cached; `null` when the table does not exist yet (never stored).
   * Until the warehouse build adds `IS_LF_PROJECT`, the table holds LF projects only: the rows are read without the
   * column, with an unknown flag (so each one needs `project#viewer`, as before), and never stored, so the first read
   * after the build serves projects outside the LF.
   */
  private async readRows(cdpId: string): Promise<CdpProjectsRow[] | null> {
    const entry = await valkeyService.withCache<{ rows: CdpProjectsRow[] | null; withoutLfFlag?: true }>(
      buildCdpCompanyCacheKey(cdpId, 'projects:v2'),
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        try {
          return { rows: await this.selectRows(cdpId, 'IS_LF_PROJECT') };
        } catch (error) {
          if (isMissingObjectError(error, TABLE)) return { rows: null };
          if (!isInvalidIdentifierError(error, 'IS_LF_PROJECT')) throw error;
          logger.warning(undefined, OPERATION, 'IS_LF_PROJECT is not in the warehouse yet; reading LF projects only, uncached', { err: error });
          return { rows: await this.selectRows(cdpId, 'NULL AS IS_LF_PROJECT'), withoutLfFlag: true };
        }
      },
      (value) => typeof value === 'object' && value !== null && 'rows' in value && Array.isArray(value.rows),
      (value) => value.rows !== null && !value.withoutLfFlag
    );
    return entry.rows;
  }

  private async selectRows(cdpId: string, lfFlagColumn: 'IS_LF_PROJECT' | 'NULL AS IS_LF_PROJECT'): Promise<CdpProjectsRow[]> {
    const sql = `
      SELECT${ORG_LENS_PROJECT_ROW_COLUMNS_SQL},
        CONTRIBUTORS_COUNT,
        PARTICIPANTS_COUNT,
        ${lfFlagColumn}
      FROM ${resolveLfxOnePlatinumSchema()}.${TABLE}
      WHERE CDP_ID = ?
      ORDER BY PROJECT_RANK ASC, PROJECT_NAME ASC, PROJECT_SLUG ASC
      LIMIT ${DEFAULT_ALL_ACTIVITIES_PROJECT_LIMIT}
    `;
    // A build that has not yet added IS_LF_PROJECT must not count toward the shared circuit breaker.
    return (await this.snowflakeService.execute<CdpProjectsRow>(sql, [cdpId], { expectMissingObject: TABLE, expectInvalidIdentifier: 'IS_LF_PROJECT' })).rows;
  }
}
