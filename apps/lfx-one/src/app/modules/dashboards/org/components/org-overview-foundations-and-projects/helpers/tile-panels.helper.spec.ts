// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { CommitteeMemberAssignment, OrgLensFoundationRow, OrgLensFoundationsStatStrip } from '@lfx-one/shared/interfaces';

import { matchesSearch, pageOf, reconcileGovernanceSeats, toFoundationPanelRows, toGovernancePanelRows, toProjectPanelRows } from './tile-panels.helper';

function foundation(overrides: Partial<OrgLensFoundationRow>): OrgLensFoundationRow {
  return {
    foundationId: 'f1',
    foundationSlug: 'f-one',
    foundationName: 'Foundation One',
    foundationLogoUrl: null,
    rowKind: 'member',
    membershipTierClass: 'Gold',
    membershipTierDisplayName: 'Gold Member',
    projectCount: 0,
    badges: { orgRole: null, votingStatus: 'Voting', governanceParticipation: 'Active', governanceAttendancePct: 0.5 },
    governanceSeats: { boardMember: true, committeeMember: false },
    projects: [],
    ...overrides,
  } as OrgLensFoundationRow;
}

function seat(uid: string, email: string): CommitteeMemberAssignment {
  return {
    seatId: uid,
    memberUid: uid,
    committeeName: 'TSC',
    foundationName: 'F',
    foundationSlug: 'f',
    role: 'Member',
    votingStatus: 'Voting Rep',
    person: { email, fullName: email, personKey: null },
  } as CommitteeMemberAssignment;
}

const strip = (board: number, committee: number): OrgLensFoundationsStatStrip =>
  ({ governanceRoles: { total: board + committee, boardMembers: board, committeeMembers: committee } }) as OrgLensFoundationsStatStrip;

describe('tile panel row mapping', () => {
  it('lists only member foundations, the rows the Foundations tile counts', () => {
    const rows = [
      foundation({}),
      foundation({ foundationId: 'f2', rowKind: 'non_member', membershipTierClass: null }),
      foundation({ foundationId: 'f3', rowKind: 'outside_lf' }),
    ];
    const result = toFoundationPanelRows(rows);
    expect(result.map((r) => r.foundationId)).toEqual(['f1']);
    expect(result[0]).toMatchObject({ tier: 'Gold Member', votingStatus: 'Voting', boardSeat: true });
  });

  it('lists every project of every row, Outside LF included, with a dash for a non-LF project', () => {
    const project = { projectId: 'p', projectSlug: 'p', projectName: 'P', influence: 'Leading', maintainers: 4, contributors: 2, collaborators: 0, commits: 9 };
    const rows = [
      foundation({ projects: [{ ...project, isLfProject: true }] as OrgLensFoundationRow['projects'] }),
      foundation({
        foundationId: 'o',
        rowKind: 'outside_lf',
        projects: [{ ...project, projectId: 'q', isLfProject: false }] as OrgLensFoundationRow['projects'],
      }),
    ];
    const result = toProjectPanelRows(rows);
    expect(result).toHaveLength(2);
    expect(result[0].maintainers).toBe(4);
    expect(result[1].maintainers).toBeNull();
  });

  it('maps seats and keys a person by email', () => {
    const rows = toGovernancePanelRows([seat('1', 'A@x.com'), seat('2', 'a@x.com')], 'Board');
    expect(rows.map((r) => r.personKey)).toEqual(['a@x.com', 'a@x.com']);
    expect(rows[0].kind).toBe('Board');
  });
});

describe('reconcileGovernanceSeats', () => {
  const board = toGovernancePanelRows([seat('1', 'a@x.com')], 'Board');
  const committee = toGovernancePanelRows([seat('2', 'a@x.com'), seat('3', 'b@x.com')], 'Committee');

  it('matches only when the total and both kinds agree', () => {
    const result = reconcileGovernanceSeats(strip(1, 2), [...board, ...committee]);
    expect(result).toMatchObject({ matches: true, listTotal: 3, listBoard: 1, listCommittee: 2, listPeople: 2 });
  });

  it('reports the gap instead of matching when the seat list is larger than the tile', () => {
    const result = reconcileGovernanceSeats(strip(1, 1), [...board, ...committee]);
    expect(result.matches).toBe(false);
    expect(result).toMatchObject({ tileTotal: 2, listTotal: 3 });
  });

  it('does not match when the totals agree but the kinds do not', () => {
    expect(reconcileGovernanceSeats(strip(2, 1), [...board, ...committee]).matches).toBe(false);
  });
});

describe('list helpers', () => {
  it('pages at the given size', () => {
    const items = Array.from({ length: 120 }, (_, i) => i);
    expect(pageOf(items, 0)).toHaveLength(50);
    expect(pageOf(items, 2)).toHaveLength(20);
  });

  it('searches case-insensitively across fields and treats an empty term as everything', () => {
    expect(matchesSearch('  KUBE ', 'Kubernetes', null)).toBe(true);
    expect(matchesSearch('x', 'Kubernetes')).toBe(false);
    expect(matchesSearch('', 'anything')).toBe(true);
  });
});
