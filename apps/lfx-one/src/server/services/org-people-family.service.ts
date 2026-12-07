// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_ORG_EVENTS_PARTICIPATION, ORG_PEOPLE_FAMILY_READ_CONCURRENCY } from '@lfx-one/shared/constants';
import type {
  OrgAllEmployeeFoundationOption,
  OrgAllEmployeesResponse,
  OrgCommitFilters,
  OrgLensRollUpScope,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  OrgPeopleFamilyFormerQuery,
  OrgPeopleFamilyRosterQuery,
  OrgPeopleFamilyScope,
  OrgRollUpSetOrg,
} from '@lfx-one/shared/interfaces';
import { computeOrgAllEmployeeStats } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { MicroserviceError } from '../errors';
import { withResolvedCompanyEmailStatus } from '../helpers/org-people-company-email.helper';
import { settleInBatches } from '../helpers/settle-in-batches.helper';
import { logger } from './logger.service';
import type { OrgLensPeopleService } from './org-lens-people.service';
import type { OrgPeopleDirectoryService } from './org-people-directory.service';
import type { OrgPeopleEventAttendeesService } from './org-people-event-attendees.service';
import { withCompanyEmailStatus } from './org-people-wire.mapper';

export class OrgPeopleFamilyService {
  public constructor(
    private readonly peopleService: OrgLensPeopleService,
    private readonly directoryService: OrgPeopleDirectoryService,
    private readonly eventAttendeesService: OrgPeopleEventAttendeesService
  ) {}

  public familyScope(rollUp: OrgLensRollUpScope, company?: string): OrgPeopleFamilyScope {
    const organizations = [...rollUp.members].sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
    return {
      rollUpKey: rollUp.rollUpKey,
      members: company ? organizations.filter((member) => member.accountId === company) : organizations,
      organizations,
      coverage: { complete: rollUp.complete, excludedCount: rollUp.excludedCount },
    };
  }

  public async getAllEmployees(req: Request, scope: OrgPeopleFamilyScope, live: boolean, query: OrgPeopleFamilyRosterQuery): Promise<OrgAllEmployeesResponse> {
    const operation = 'get_org_lens_people_all';
    const { range, filters, teamMembers, orgScope } = query;
    logger.debug(req, operation, 'Reading family all employees', { roll_up_key: scope.rollUpKey, members: scope.members.length, live });

    const [responses, eventAttendeesTotal] = await Promise.all([
      this.readEachCompany(req, scope, operation, async (member) => {
        const [roster, companyEmailKeys] = await Promise.all([
          live
            ? this.readLiveRoster(req, member, query, operation)
            : this.peopleService.getAllEmployees(member.accountId, range, filters, teamMembers, orgScope),
          this.peopleService.getCompanyEmailKeys(req, member.accountId),
        ]);
        return (await withResolvedCompanyEmailStatus(req, this.peopleService, member.accountId, roster, companyEmailKeys)).response;
      }),
      this.readFamilyEventAttendees(req, scope, range, filters.projectScope),
    ]);

    const response = OrgPeopleFamilyService.familyResponse(scope, responses);
    if (eventAttendeesTotal === undefined) {
      return response;
    }
    return eventAttendeesTotal === null
      ? { ...response, eventAttendeesTotal }
      : { ...response, eventAttendeesTotal, stats: { ...response.stats, eventAttendees: eventAttendeesTotal } };
  }

  public async getFormerEmployees(req: Request, scope: OrgPeopleFamilyScope, query: OrgPeopleFamilyFormerQuery): Promise<OrgAllEmployeesResponse> {
    const operation = 'get_org_lens_people_former';
    const { range, filters, teamMembers, orgScope } = query;
    logger.debug(req, operation, 'Reading family former employees', { roll_up_key: scope.rollUpKey, members: scope.members.length });

    const responses = await this.readEachCompany(req, scope, operation, async (member) => {
      const [roster, companyEmailKeys] = await Promise.all([
        this.peopleService.getFormerEmployees(member.accountId, range, filters, teamMembers, orgScope),
        this.peopleService.getCompanyEmailKeys(req, member.accountId),
      ]);
      return withCompanyEmailStatus(roster, companyEmailKeys);
    });

    const unclassifiedUsernamesByAccount: Record<string, string[]> = {};
    responses.forEach((response, index) => {
      if (response.unclassifiedUsernames?.length) {
        unclassifiedUsernamesByAccount[scope.members[index].accountId] = response.unclassifiedUsernames;
      }
    });
    const response = OrgPeopleFamilyService.familyResponse(scope, responses);
    return Object.keys(unclassifiedUsernamesByAccount).length ? { ...response, unclassifiedUsernamesByAccount } : response;
  }

  private static familyResponse(scope: OrgPeopleFamilyScope, responses: readonly OrgAllEmployeesResponse[]): OrgAllEmployeesResponse {
    const rows = responses
      .flatMap((response, index) => {
        const organization = OrgPeopleFamilyService.rowOrganization(scope.members[index]);
        return response.rows.map((row) => ({ ...row, organization }));
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name) ||
          a.organization.name.localeCompare(b.organization.name) ||
          a.organization.accountId.localeCompare(b.organization.accountId)
      );

    const foundationsById = new Map<string, OrgAllEmployeeFoundationOption>();
    for (const foundation of responses.flatMap((response) => response.foundations)) {
      if (!foundationsById.has(foundation.foundationId)) foundationsById.set(foundation.foundationId, foundation);
    }
    const foundations = [...foundationsById.values()];
    if (responses.length > 1) foundations.sort((a, b) => a.foundationName.localeCompare(b.foundationName));

    return {
      ...(responses.some((response) => response.teamMembersUnavailable) ? { teamMembersUnavailable: true as const } : {}),
      accountId: scope.rollUpKey,
      rows,
      stats: computeOrgAllEmployeeStats(rows),
      foundations,
      organizations: scope.organizations.map(OrgPeopleFamilyService.rowOrganization),
      rollUp: scope.coverage,
    };
  }

  private static rowOrganization(organization: OrgRollUpSetOrg): OrgLensRowOrganization {
    return { accountId: organization.accountId, name: organization.name };
  }

  private async readEachCompany(
    req: Request,
    scope: OrgPeopleFamilyScope,
    operation: string,
    read: (member: OrgRollUpSetOrg) => Promise<OrgAllEmployeesResponse>
  ): Promise<OrgAllEmployeesResponse[]> {
    const settled = await settleInBatches(scope.members, ORG_PEOPLE_FAMILY_READ_CONCURRENCY, read);
    const failedIndex = settled.findIndex((result) => result.status === 'rejected');
    if (failedIndex >= 0) {
      const failure = settled[failedIndex] as PromiseRejectedResult;
      logger.warning(req, operation, 'A company read failed; refusing the roll-up rather than serving part of the family', {
        roll_up_key: scope.rollUpKey,
        account_id: scope.members[failedIndex].accountId,
        failed_count: settled.filter((result) => result.status === 'rejected').length,
        err: failure.reason,
      });
      throw failure.reason;
    }
    return settled.map((result) => (result as PromiseFulfilledResult<OrgAllEmployeesResponse>).value);
  }

  private async readLiveRoster(req: Request, member: OrgRollUpSetOrg, query: OrgPeopleFamilyRosterQuery, operation: string): Promise<OrgAllEmployeesResponse> {
    const { response, complete } = await this.directoryService.readLive(req, member.accountId, query.range, query.filters, query.teamMembers, query.orgScope);
    if (!complete) {
      throw new MicroserviceError('The people of one company in this roll-up could not be read. Try again shortly.', 503, 'ROLL_UP_COMPANY_UNAVAILABLE', {
        operation,
        service: 'org_people_family_service',
      });
    }
    return response;
  }

  private async readFamilyEventAttendees(
    req: Request,
    scope: OrgPeopleFamilyScope,
    range: OrgLensTimeRange | null,
    projectScope: OrgCommitFilters['projectScope']
  ): Promise<number | null | undefined> {
    if (range === null || projectScope === 'non_lf') {
      return undefined;
    }
    try {
      return await this.eventAttendeesService.readFamilyAttendeesCount(
        scope.rollUpKey,
        scope.members.map((member) => member.accountId),
        range,
        DEFAULT_ORG_EVENTS_PARTICIPATION
      );
    } catch (error) {
      logger.warning(req, 'get_org_lens_people_all', 'Family event attendee count read failed, the tile is marked unavailable', {
        err: error,
        roll_up_key: scope.rollUpKey,
      });
      return null;
    }
  }
}
