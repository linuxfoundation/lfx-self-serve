// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { COMMITTEE_CATEGORY_BOARD, isBoardCategory, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type {
  CdpPeopleSeatRow,
  CommitteeMemberAssignment,
  CommitteeServiceOrgSeat,
  OrgLensGovernanceRoles,
  OrgPeopleBoardMembersResponse,
  OrgPeopleCommitteeMembersResponse,
} from '@lfx-one/shared/interfaces';
import { isObjectRowArray, splitDisplayName } from '@lfx-one/shared/utils';

import { orgPeopleQueryOptions, orgPeopleTable } from '../helpers/org-people-source.helper';
import { toAssignment } from './committee-seat-assignment.mapper';
import { governanceRoles } from './org-lens-governance-roles.service';
import { boardMemberStats } from './org-people-board-members.service';
import { committeeMemberStats } from './org-people-committee-members.service';
import { SnowflakeService } from './snowflake.service';
import { withOrgCache } from './valkey.service';

/**
 * People → Board and Committee of a CDP company (lfx-self-serve#2092): its current seats from the warehouse (a CDP
 * company has no committee-service seats), shaped by the account tabs' own seat mapper and stats. A seat carries no
 * email and is never editable; the person key groups a person's seats and opens their drawer. The Groups page's seat-holders
 * drawer reads the same roster, so the committee id (`committeeSfid`) the Groups page keys its rows by travels with each seat.
 */
export class OrgPeopleCdpSeatsService {
  private readonly snowflakeService = SnowflakeService.getInstance();

  public async getBoardMembers(cdpId: string): Promise<OrgPeopleBoardMembersResponse> {
    const assignments = (await this.readAssignments(cdpId)).filter((a) => isBoardCategory(a.committeeCategory));
    return { orgUid: cdpId, assignments, stats: boardMemberStats(assignments) };
  }

  public async getCommitteeMembers(cdpId: string): Promise<OrgPeopleCommitteeMembersResponse> {
    const assignments = (await this.readAssignments(cdpId)).filter((a) => !isBoardCategory(a.committeeCategory));
    return { orgUid: cdpId, assignments, stats: committeeMemberStats(assignments) };
  }

  public async getGovernanceRoles(cdpId: string): Promise<OrgLensGovernanceRoles> {
    return governanceRoles(await this.readAssignments(cdpId), (assignment) => assignment);
  }

  private async readAssignments(cdpId: string): Promise<CommitteeMemberAssignment[]> {
    const rows = await withOrgCache(
      cdpId,
      'cdp-people-seats:v1',
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => {
        const query = `
          SELECT PERSON_KEY, MEMBER_NAME, SEAT_KEY, COMMITTEE_ID, COMMITTEE_UID, COMMITTEE_NAME, COMMITTEE_TYPE, IS_BOARD,
                 COMMITTEE_ROLE, VOTING_STATUS, FOUNDATION_ID, FOUNDATION_NAME, FOUNDATION_SLUG
          FROM ${orgPeopleTable('cdp', 'ORG_PEOPLE_COMMITTEE_MEMBERSHIP')}
          WHERE CDP_ID = ? AND IS_SEAT_CURRENT
          ORDER BY MEMBER_NAME ASC NULLS LAST, SEAT_KEY ASC
        `;
        return (await this.snowflakeService.execute<CdpPeopleSeatRow>(query, [cdpId], orgPeopleQueryOptions('cdp', ['ORG_PEOPLE_COMMITTEE_MEMBERSHIP']))).rows;
      },
      isObjectRowArray
    );
    const foundationNames = new Map(
      rows.flatMap((row) => (row.FOUNDATION_ID && row.FOUNDATION_NAME ? [[row.FOUNDATION_ID, row.FOUNDATION_NAME] as const] : []))
    );
    return rows.map((row) => {
      const assignment = toAssignment(toSeat(row), foundationNames);
      // `committeeSfid` is the key the Groups page lists the committee by; `committeeUid` is the v2 uid when the warehouse has one.
      return { ...assignment, committeeSfid: row.COMMITTEE_ID, person: { ...assignment.person, personKey: row.PERSON_KEY } };
    });
  }
}

/** The warehouse row in the committee-service seat shape the shared mapper reads; every contact field stays empty. */
function toSeat(row: CdpPeopleSeatRow): CommitteeServiceOrgSeat {
  // A name holding an address splits to nothing, so no address reaches the seat.
  const [firstName, lastName] = splitDisplayName(row.MEMBER_NAME);
  return {
    uid: row.SEAT_KEY,
    committee_uid: row.COMMITTEE_UID ?? row.COMMITTEE_ID,
    committee_name: row.COMMITTEE_NAME ?? row.COMMITTEE_ID,
    committee_category: row.IS_BOARD === true ? COMMITTEE_CATEGORY_BOARD : (row.COMMITTEE_TYPE ?? ''),
    project_uid: row.FOUNDATION_ID,
    project_slug: row.FOUNDATION_SLUG,
    first_name: firstName ?? '',
    last_name: lastName ?? '',
    email: '',
    job_title: null,
    role_name: row.COMMITTEE_ROLE ?? '',
    voting_status: row.VOTING_STATUS ?? '',
    appointed_by: '',
    organization_id: '',
    is_org_editable: false,
    reason: null,
    avatar: null,
    username: null,
  };
}
