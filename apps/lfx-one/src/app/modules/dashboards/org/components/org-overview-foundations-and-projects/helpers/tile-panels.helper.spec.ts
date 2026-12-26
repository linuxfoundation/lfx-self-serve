// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { CommitteeMemberAssignment, OrgLensFoundationRow } from '@lfx-one/shared/interfaces';

import {
  matchesSearch,
  toMeetingPanelRows,
  toMeetingTypeChips,
  pageOf,
  countPeople,
  countSeatKind,
  hasRealName,
  toFoundationPanelRows,
  toGovernancePanelRows,
  toProjectPanelRows,
} from './tile-panels.helper';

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
    governanceSeats: { boardMember: true, committeeMember: false, tacTocMember: false },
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
    person: { email, firstName: 'Test', lastName: 'Person', fullName: 'Test Person', personKey: null },
  } as CommitteeMemberAssignment;
}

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
    const result = toProjectPanelRows(rows, ['base']);
    expect(result).toHaveLength(2);
    expect(result[0].link).toEqual(['base', result[0].projectSlug || result[0].projectId]);
    expect(result[1].link).toBeNull();
    expect(result[0].maintainers).toBe(4);
    expect(result[1].maintainers).toBeNull();
  });

  it('maps seats and keys a person by email', () => {
    const rows = toGovernancePanelRows([seat('1', 'A@example.com'), seat('2', 'a@example.com')], 'Board');
    expect(rows.map((r) => r.personKey)).toEqual(['a@example.com', 'a@example.com']);
    expect(rows[0].kind).toBe('Board');
  });
});

describe('named governance seats', () => {
  const named = (email: string, first: string, last: string, full: string) =>
    ({ ...seat(email, email), person: { email, firstName: first, lastName: last, fullName: full, personKey: null } }) as CommitteeMemberAssignment;

  it('keeps a seat whose holder has a first or last name', () => {
    expect(hasRealName(named('a@example.com', 'Ada', '', 'Ada').person)).toBe(true);
    expect(hasRealName(named('a@example.com', '', 'Lovelace', 'Lovelace').person)).toBe(true);
  });

  it('drops a seat whose holder has no name, or only their email or a placeholder', () => {
    expect(hasRealName(named('a@example.com', '', '', 'a@example.com').person)).toBe(false);
    expect(hasRealName(named('a@example.com', '', '', '').person)).toBe(false);
    expect(hasRealName(named('a@example.com', 'Unknown', '', 'Unknown').person)).toBe(false);
  });

  it('drops a seat whose name parts are all placeholders or an email address', () => {
    expect(hasRealName(named('a@example.com', 'Unknown', 'Unknown', 'Unknown Unknown').person)).toBe(false);
    expect(hasRealName(named('a@example.com', 'N/A', 'N/A', 'N/A N/A').person)).toBe(false);
    expect(hasRealName(named('a@example.com', 'user@example.com', '', 'user@example.com').person)).toBe(false);
    expect(hasRealName(named('a@example.com', 'Unknown', 'Lovelace', 'Unknown Lovelace').person)).toBe(true);
  });

  it('lists only named seats and counts kinds and people from that list', () => {
    const board = toGovernancePanelRows([named('a@example.com', 'Ada', 'L', 'Ada L'), named('b@example.com', '', '', 'b@example.com')], 'Board');
    const committee = toGovernancePanelRows([named('a@example.com', 'Ada', 'L', 'Ada L'), named('c@example.com', 'Cy', 'D', 'Cy D')], 'Committee');
    const all = [...board, ...committee];
    expect(board).toHaveLength(1);
    expect(countSeatKind(all, 'Board')).toBe(1);
    expect(countSeatKind(all, 'Committee')).toBe(2);
    expect(countPeople(all)).toBe(2);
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

describe('toMeetingTypeChips', () => {
  it('lists only the types with meetings, in display order', () => {
    expect(toMeetingTypeChips({ total: 5, board: 1, technical: 0, marketing: 0, workingGroup: 3, other: 1 })).toEqual([
      { label: 'Board', count: 1 },
      { label: 'Working Group', count: 3 },
      { label: 'Other', count: 1 },
    ]);
  });
});

describe('toMeetingPanelRows', () => {
  const counts = (board: number, other = 0) => ({ total: board + other, board, technical: 0, marketing: 0, workingGroup: 0, other });
  const row = (id: string, name: string, meetings?: ReturnType<typeof counts>) =>
    ({ foundationId: id, foundationSlug: id, foundationName: name, foundationLogoUrl: null, meetingsThisWeek: meetings }) as unknown as OrgLensFoundationRow;

  it('keeps foundations with meetings, busiest first, and sums to the tile', () => {
    const result = toMeetingPanelRows([row('a', 'Alpha', counts(1)), row('b', 'Beta', counts(2, 3)), row('c', 'Gamma', counts(0)), row('d', 'Delta')]);
    expect(result.map((r) => r.foundationName)).toEqual(['Beta', 'Alpha']);
    expect(result.reduce((n, r) => n + r.counts.total, 0)).toBe(6);
  });
});
