// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_ORG_EVENTS_PARTICIPATION } from '@lfx-one/shared/constants';
import type {
  OrgAllEmployeeFoundationOption,
  OrgAllEmployeesResponse,
  OrgCommitFilters,
  OrgLensRollUpScope,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  OrgPeopleFamilyScope,
  OrgRollUpSetOrg,
  OrgScopeFilter,
  OrgTeamMembersFilter,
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

/** How many companies of a family have their People reads in flight at once. */
const ORG_PEOPLE_FAMILY_READ_CONCURRENCY = 4;

/** The roster query of one All Employees read, applied to each company of a family as on that company's own page. */
export interface OrgPeopleFamilyRosterQuery {
  readonly range: OrgLensTimeRange | null;
  readonly filters: OrgCommitFilters;
  readonly teamMembers: OrgTeamMembersFilter;
  readonly orgScope: OrgScopeFilter;
}

/**
 * The People › All Employees reads of a family roll-up. Each served company is read exactly as its own page reads it, so its
 * range, project scope, commit filters, Team members and Organization scope rules (including the fallback for a company
 * without an Insights organization) apply per company, from that company's own caches. The rows are then tagged with their
 * company and listed side by side, never merged: a person at two companies has one row per company. The cards count each
 * person once by the warehouse person key the rows carry. No family response is cached, so callers served different
 * companies never share one.
 */
export class OrgPeopleFamilyService {
  public constructor(
    private readonly peopleService: OrgLensPeopleService,
    private readonly directoryService: OrgPeopleDirectoryService,
    private readonly eventAttendeesService: OrgPeopleEventAttendeesService
  ) {}

  /** The organizations the roll-up gate verified, alphabetical, narrowed to `company` when the Company filter names one (the caller checks that it is in the roll-up). */
  public familyScope(rollUp: OrgLensRollUpScope, company?: string): OrgPeopleFamilyScope {
    const organizations = [...rollUp.members].sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
    return {
      rollUpKey: rollUp.rollUpKey,
      members: company ? organizations.filter((member) => member.accountId === company) : organizations,
      organizations,
      coverage: { complete: rollUp.complete, excludedCount: rollUp.excludedCount },
    };
  }

  /**
   * The roster of every served company. `live` merges each company's live sources as its own page does; a company whose stored
   * roster could not be read fails the whole read, as does any company read that fails, so the family is never listed partially.
   * Event attendees counts each participant once across the served companies, by the warehouse's family-wide participant key.
   */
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

    const response = familyResponse(scope, responses);
    if (eventAttendeesTotal === undefined) {
      return response;
    }
    return eventAttendeesTotal === null
      ? { ...response, eventAttendeesTotal }
      : { ...response, eventAttendeesTotal, stats: { ...response.stats, eventAttendees: eventAttendeesTotal } };
  }

  /** The former-employee read of every served company; each company's off-roster usernames stay keyed by its account id, so they are matched within their own company. */
  public async getFormerEmployees(
    req: Request,
    scope: OrgPeopleFamilyScope,
    query: OrgPeopleFamilyRosterQuery & { readonly range: OrgLensTimeRange }
  ): Promise<OrgAllEmployeesResponse> {
    const operation = 'get_org_lens_people_former';
    const { range, filters, teamMembers, orgScope } = query;
    logger.debug(req, operation, 'Reading family former employees', { roll_up_key: scope.rollUpKey, members: scope.members.length });

    const responses = await this.readEachCompany(req, scope, operation, async (member) => {
      const [roster, companyEmailKeys] = await Promise.all([
        this.peopleService.getFormerEmployees(member.accountId, range, filters, teamMembers, orgScope),
        this.peopleService.getCompanyEmailKeys(req, member.accountId),
      ]);
      return (await withResolvedCompanyEmailStatus(req, this.peopleService, member.accountId, roster, companyEmailKeys)).response;
    });

    const unclassifiedUsernamesByAccount: Record<string, string[]> = {};
    responses.forEach((response, index) => {
      if (response.unclassifiedUsernames?.length) {
        unclassifiedUsernamesByAccount[scope.members[index].accountId] = response.unclassifiedUsernames;
      }
    });
    const response = familyResponse(scope, responses);
    return Object.keys(unclassifiedUsernamesByAccount).length ? { ...response, unclassifiedUsernamesByAccount } : response;
  }

  /** One read per served company, a few at a time, in `scope.members` order. Any failed company fails the whole read. */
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

  /** As on one company's page: no figure for the unranged roster or the Non-LF project scope, and `null` (tile unavailable) when the count cannot be read. */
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

/**
 * The served companies' responses side by side: every row tagged with its company, ordered by name and then company (a
 * company's own order is kept among its rows), the cards recounted over all rows, and every foundation option once.
 */
function familyResponse(scope: OrgPeopleFamilyScope, responses: readonly OrgAllEmployeesResponse[]): OrgAllEmployeesResponse {
  const rows = responses
    .flatMap((response, index) => {
      const organization = rowOrganization(scope.members[index]);
      return response.rows.map((row) => ({ ...row, organization }));
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.organization.name.localeCompare(b.organization.name) || a.organization.accountId.localeCompare(b.organization.accountId));

  const foundationsById = new Map<string, OrgAllEmployeeFoundationOption>();
  for (const foundation of responses.flatMap((response) => response.foundations)) {
    if (!foundationsById.has(foundation.foundationId)) foundationsById.set(foundation.foundationId, foundation);
  }
  const foundations = [...foundationsById.values()];
  // One company's options keep the order its own page serves them in.
  if (responses.length > 1) foundations.sort((a, b) => a.foundationName.localeCompare(b.foundationName));

  return {
    ...(responses.some((response) => response.teamMembersUnavailable) ? { teamMembersUnavailable: true as const } : {}),
    accountId: scope.rollUpKey,
    rows,
    stats: computeOrgAllEmployeeStats(rows),
    foundations,
    organizations: scope.organizations.map(rowOrganization),
    rollUp: scope.coverage,
  };
}

function rowOrganization(organization: OrgRollUpSetOrg): OrgLensRowOrganization {
  return { accountId: organization.accountId, name: organization.name };
}
