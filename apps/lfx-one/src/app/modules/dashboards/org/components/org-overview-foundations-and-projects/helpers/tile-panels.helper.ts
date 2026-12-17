// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CommitteeMemberAssignment,
  OrgLensFoundationPanelRow,
  OrgLensFoundationRow,
  OrgLensFoundationsStatStrip,
  OrgLensGovernancePanelRow,
  OrgLensGovernanceReconciliation,
  OrgLensProjectPanelRow,
} from '@lfx-one/shared/interfaces';

/** Page size of the Projects panel. */
export const PROJECTS_PANEL_PAGE_SIZE = 50;

/** Member foundations, the rows the Foundations tile counts (its total is the number of them). */
export function toFoundationPanelRows(rows: OrgLensFoundationRow[]): OrgLensFoundationPanelRow[] {
  const result: OrgLensFoundationPanelRow[] = [];
  for (const row of rows) {
    if (row.rowKind !== 'member' || !row.membershipTierClass) continue;
    result.push({
      foundationId: row.foundationId,
      foundationName: row.foundationName,
      foundationSlug: row.foundationSlug,
      foundationLogoUrl: row.foundationLogoUrl,
      tier: row.membershipTierDisplayName ?? row.membershipTierClass,
      tierClass: row.membershipTierClass,
      votingStatus: row.badges.votingStatus ?? '—',
      boardSeat: row.governanceSeats.boardMember,
    });
  }
  return result;
}

/** Every project of every row, the rows the Projects tile counts (including Outside LF). */
export function toProjectPanelRows(rows: OrgLensFoundationRow[]): OrgLensProjectPanelRow[] {
  const result: OrgLensProjectPanelRow[] = [];
  for (const row of rows) {
    for (const project of row.projects) {
      result.push({
        key: `${row.foundationId}:${project.projectId}`,
        projectId: project.projectId,
        projectSlug: project.projectSlug,
        projectName: project.projectName,
        foundationName: row.foundationName,
        influence: project.influence,
        isLfProject: project.isLfProject,
        maintainers: project.isLfProject ? project.maintainers : null,
        contributors: project.contributors,
        commits: project.commits,
      });
    }
  }
  return result;
}

/** One panel row per seat; `kind` is the endpoint the seat came from (Board tab or Committee tab). */
export function toGovernancePanelRows(assignments: CommitteeMemberAssignment[], kind: 'Board' | 'Committee'): OrgLensGovernancePanelRow[] {
  return assignments.map((a) => ({
    key: `${kind}:${a.seatId}`,
    personKey: (a.person.email ?? '').trim().toLowerCase() || a.person.personKey || a.memberUid,
    personName: a.person.fullName || a.person.email,
    foundationName: a.foundationName || a.foundationSlug,
    committeeName: a.committeeName,
    role: a.role,
    votingStatus: a.votingStatus,
    kind,
  }));
}

/** Sets the seat list against the Governance Roles tile; the list can only stand in for the tile when every figure agrees. */
export function reconcileGovernanceSeats(strip: OrgLensFoundationsStatStrip, seats: OrgLensGovernancePanelRow[]): OrgLensGovernanceReconciliation {
  const g = strip.governanceRoles;
  const listBoard = seats.filter((s) => s.kind === 'Board').length;
  const listCommittee = seats.length - listBoard;
  return {
    tileTotal: g.total,
    tileBoard: g.boardMembers,
    tileCommittee: g.committeeMembers,
    listTotal: seats.length,
    listBoard,
    listCommittee,
    listPeople: new Set(seats.map((s) => s.personKey)).size,
    matches: seats.length === g.total && listBoard === g.boardMembers && listCommittee === g.committeeMembers,
  };
}

/** A page of `items`, 0-based. */
export function pageOf<T>(items: readonly T[], page: number, size: number = PROJECTS_PANEL_PAGE_SIZE): T[] {
  return items.slice(page * size, page * size + size);
}

/** Case-insensitive substring match of `term` on any of `fields`; an empty term matches everything. */
export function matchesSearch(term: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = term.trim().toLowerCase();
  return needle === '' || fields.some((f) => (f ?? '').toLowerCase().includes(needle));
}
