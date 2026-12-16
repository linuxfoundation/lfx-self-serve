// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type {
  CdpCompanyServiceResult,
  CdpPeopleProjectRow,
  OrgAllEmployeeDetail,
  OrgCommitFilters,
  OrgContributorProjectRow,
  OrgContributorRow,
  OrgContributorsResponse,
} from '@lfx-one/shared/interfaces';
import { isObjectRowArray } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { orgContributorCountColumn } from '../helpers/org-contributors-sql.helper';
import { orgPeopleQueryOptions, orgPeopleTable } from '../helpers/org-people-source.helper';
import { CdpCompanyService } from './cdp-company.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { withOrgCache } from './valkey.service';

/**
 * The project gate of a CDP company's People reads (lfx-self-serve#2092), as on its Projects page. The People reads are
 * shared per company; per request, a row that names a project is kept only when the caller passes `project#viewer` on
 * it (one strict batch), except a project the Projects page lists outside the LF (`IS_OUTSIDE_LF`) that no v2 project
 * has the slug of. An unclassified project needs the check. It covers the Contributors tab's people, project rows,
 * options and most active project, and the person detail's code rows (which carry the Maintainer pills): a contributor
 * with no project left is not listed. Counts are not filtered. Seats are limited in the warehouse to projects LF staff
 * may audit; events name no project, and a course names the project of the public LF Education catalog, as the
 * account Trainees tab shows it, so they pass as read.
 *
 * A failed project read answers 503 `SECTION_COULD_NOT_LOAD` and a failed check 503 `SECTION_COULD_NOT_VERIFY`.
 */
export class CdpPeopleProjectsService {
  private readonly snowflakeService = SnowflakeService.getInstance();
  private readonly cdpCompanyService = new CdpCompanyService();

  public async gateContributors(
    req: Request,
    cdpId: string,
    response: OrgContributorsResponse,
    filters: OrgCommitFilters
  ): Promise<CdpCompanyServiceResult<OrgContributorsResponse>> {
    const kept = await this.keptProjectIds(
      req,
      cdpId,
      response.projects.map((row) => row.projectId)
    );
    if (!kept.ok) return kept;

    const projects = response.projects.filter((row) => kept.value.has(row.projectId));
    const projectsByPerson = new Map<string, OrgContributorProjectRow[]>();
    for (const row of projects) {
      const personProjects = projectsByPerson.get(row.personKey);
      if (personProjects) personProjects.push(row);
      else projectsByPerson.set(row.personKey, [row]);
    }
    const foundationIds = new Set(projects.map((row) => row.foundationId));
    return {
      ok: true,
      outcome: 'ok',
      value: {
        ...response,
        contributors: response.contributors.flatMap((person) => {
          const personProjects = projectsByPerson.get(person.personKey);
          return personProjects ? [withMostActiveProject(person, personProjects, filters)] : [];
        }),
        projects,
        foundationOptions: response.foundationOptions.filter((option) => foundationIds.has(option.foundationId)),
        projectOptions: response.projectOptions.filter((option) => kept.value.has(option.projectId)),
      },
    };
  }

  public async gateDetail(req: Request, cdpId: string, detail: OrgAllEmployeeDetail): Promise<CdpCompanyServiceResult<OrgAllEmployeeDetail>> {
    const kept = await this.keptProjectIds(
      req,
      cdpId,
      detail.code.map((project) => project.projectId)
    );
    if (!kept.ok) return kept;
    return { ok: true, outcome: 'ok', value: { ...detail, code: detail.code.filter((project) => kept.value.has(project.projectId)) } };
  }

  /** The ids among `projectIds` the caller may see; a project the company's code rows do not name, or name without a slug, is dropped. */
  private async keptProjectIds(req: Request, cdpId: string, projectIds: readonly string[]): Promise<CdpCompanyServiceResult<Set<string>>> {
    if (projectIds.length === 0) return { ok: true, outcome: 'ok', value: new Set() };

    let rows: CdpPeopleProjectRow[];
    try {
      rows = await this.readProjects(cdpId);
    } catch (error) {
      logger.warning(req, 'get_cdp_people_projects', 'CDP People project read failed', { err: error });
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
    }

    const wanted = new Set(projectIds);
    const named = rows.filter((row): row is CdpPeopleProjectRow & { PROJECT_SLUG: string } => wanted.has(row.PROJECT_ID) && !!row.PROJECT_SLUG);
    let access: { viewable: Set<string>; unresolved: Set<string> };
    try {
      access = await this.cdpCompanyService.projectViewAccess(req, [...new Set(named.map((row) => row.PROJECT_SLUG))]);
    } catch (error) {
      logger.warning(req, 'get_cdp_people_projects', 'Project viewer check failed; CDP People projects cannot be verified', { err: error });
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_VERIFY, outcome: 'could_not_verify' };
    }

    // Anything but a project the Projects page lists outside the LF needs `project#viewer`.
    const keep = (row: (typeof named)[number]): boolean =>
      access.viewable.has(row.PROJECT_SLUG) || (row.IS_OUTSIDE_LF === true && access.unresolved.has(row.PROJECT_SLUG));
    return { ok: true, outcome: 'ok', value: new Set(named.filter(keep).map((row) => row.PROJECT_ID)) };
  }

  /** Every project the company's code rows name, with its slug and whether it is outside the LF; one shared entry per company. */
  private readProjects(cdpId: string): Promise<CdpPeopleProjectRow[]> {
    return withOrgCache(
      cdpId,
      'cdp-people-projects:v2',
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        const query = `
          SELECT PROJECT_ID, MAX(PROJECT_SLUG) AS PROJECT_SLUG, BOOLAND_AGG(IS_OUTSIDE_LF) AS IS_OUTSIDE_LF
          FROM ${orgPeopleTable('cdp', 'ORG_PEOPLE_CONTRIBUTORS_DAILY')}
          WHERE CDP_ID = ?
          GROUP BY PROJECT_ID
        `;
        return (await this.snowflakeService.execute<CdpPeopleProjectRow>(query, [cdpId], orgPeopleQueryOptions('cdp', ['ORG_PEOPLE_CONTRIBUTORS_DAILY']))).rows;
      },
      isObjectRowArray
    );
  }
}

/**
 * The person's most active project among the projects the caller may see, picked as the Contributors read picks it: the
 * filters' count, then the latest activity, then the name, then the id. None when no project of theirs is kept.
 */
function withMostActiveProject(person: OrgContributorRow, projects: readonly OrgContributorProjectRow[], filters: OrgCommitFilters): OrgContributorRow {
  const byCodeActivities = orgContributorCountColumn(filters) === 'CODE_ACTIVITIES';
  const count = (row: OrgContributorProjectRow): number => (byCodeActivities ? row.codeActivities : row.commits);
  const [mostActive] = [...projects].sort(
    (a, b) =>
      count(b) - count(a) ||
      (b.lastActiveTs ?? '').localeCompare(a.lastActiveTs ?? '') ||
      a.projectName.localeCompare(b.projectName) ||
      a.projectId.localeCompare(b.projectId)
  );
  return { ...person, mostActiveProjectName: mostActive?.projectName ?? null, mostActiveProjectFoundationName: mostActive?.foundationName ?? null };
}
