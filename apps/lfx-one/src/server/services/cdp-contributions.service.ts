// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES } from '@lfx-one/shared/constants';
import type {
  CdpCompanyServiceResult,
  CdpContributionsProjectRow,
  CdpOverviewCompany,
  OrgContributionsQuery,
  OrgContributionsResponse,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { CdpCompanyService } from './cdp-company.service';
import { logger } from './logger.service';
import { OrgContributionsService } from './org-contributions.service';

const OPERATION = 'get_cdp_contributions';

/**
 * The Company Lens Code Contributions page of a CDP company (lfx-self-serve#6612): the account page's reads over the
 * company's CDP tables. The Commits feed is read (committer name and username, no photo or email); the employee filter
 * options are not. A project is shown only when the caller passes `project#viewer` on it,
 * checked in one strict batch per request; a project the CDP Projects page lists outside the LF (`IS_OUTSIDE_LF`) has no
 * LFX project to check, so it is shown when no v2 project has its slug. Anything else, an unclassified project included,
 * needs `project#viewer`. Every read keeps only the projects that passed (an allowlist, never a list of the ones left
 * out), so a project the tables gained after this check, or a row with a blank slug, counts nowhere on the page, and the
 * cards, the table and the filter options agree. An authorizer failure answers 503 `SECTION_COULD_NOT_VERIFY`, a failed or not-yet-built table 503
 * `SECTION_COULD_NOT_LOAD`.
 */
export class CdpContributionsService {
  private readonly contributions = new OrgContributionsService('cdp');
  private readonly cdpCompanyService = new CdpCompanyService();

  public async getContributions(
    req: Request,
    company: CdpOverviewCompany,
    query: OrgContributionsQuery
  ): Promise<CdpCompanyServiceResult<OrgContributionsResponse>> {
    let projects: CdpContributionsProjectRow[];
    try {
      projects = (await this.contributions.getCdpProjectSlugs(company.cdpId)).filter((row) => !!row.PROJECT_SLUG?.trim());
    } catch (error) {
      logger.warning(req, OPERATION, 'CDP Code Contributions projects read failed', { err: error });
      return couldNotLoad();
    }

    let access: { viewable: Set<string>; unresolved: Set<string> };
    try {
      access = await this.cdpCompanyService.projectViewAccess(req, [...new Set(projects.map((row) => row.PROJECT_SLUG))]);
    } catch (error) {
      logger.warning(req, OPERATION, 'Project viewer check failed; CDP Code Contributions cannot be verified', { err: error });
      return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_VERIFY, outcome: 'could_not_verify' };
    }
    const allowed = projects
      .filter((row) => access.viewable.has(row.PROJECT_SLUG) || (row.IS_OUTSIDE_LF === true && access.unresolved.has(row.PROJECT_SLUG)))
      .map((row) => row.PROJECT_SLUG);

    try {
      return { ok: true, outcome: 'ok', value: await this.contributions.getCdpContributions(company.cdpId, query, allowed) };
    } catch (error) {
      logger.warning(req, OPERATION, 'CDP Code Contributions read failed', { err: error });
      return couldNotLoad();
    }
  }
}

function couldNotLoad(): CdpCompanyServiceResult<never> {
  return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
}
