// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isBoardCategory } from '@lfx-one/shared/constants';
import type { CommitteeMemberAssignment, OrgLensGovernanceRoles } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { toAssignment } from './committee-seat-assignment.mapper';
import { OrgLensBoardCommitteeService } from './org-lens-board-committee.service';
import { boardMemberStats } from './org-people-board-members.service';
import { committeeMemberStats } from './org-people-committee-members.service';

export function governanceRoles<T>(seats: T[], assignmentFor: (seat: T) => CommitteeMemberAssignment): OrgLensGovernanceRoles {
  const board: CommitteeMemberAssignment[] = [];
  const committee: CommitteeMemberAssignment[] = [];
  for (const seat of seats) {
    const assignment = assignmentFor(seat);
    (isBoardCategory(assignment.committeeCategory) ? board : committee).push(assignment);
  }
  const boardMembers = boardMemberStats(board).totalBoardMembers;
  const committeeMembers = committeeMemberStats(committee).individualCount;
  return { boardMembers, committeeMembers, total: boardMembers + committeeMembers };
}

export class OrgLensGovernanceRolesService {
  private readonly seats = new OrgLensBoardCommitteeService();

  public async getGovernanceRoles(req: Request, orgUid: string): Promise<OrgLensGovernanceRoles> {
    const seats = await this.seats.fetchAllOrgSeats(req, orgUid);
    const names = new Map<string, string>();
    return governanceRoles(seats, (seat) => toAssignment(seat, names));
  }
}
