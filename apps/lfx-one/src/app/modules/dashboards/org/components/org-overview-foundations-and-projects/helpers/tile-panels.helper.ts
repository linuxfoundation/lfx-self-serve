// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CommitteeMemberAssignment,
  OrgLensFoundationPanelRow,
  OrgLensFoundationRow,
  OrgLensGovernancePanelRow,
  OrgLensMeetingPanelRow,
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

/** Foundations with meetings this week, busiest first: the rows add up to the Meetings This Week tile. */
export function toMeetingPanelRows(rows: OrgLensFoundationRow[]): OrgLensMeetingPanelRow[] {
  const result: OrgLensMeetingPanelRow[] = [];
  for (const row of rows) {
    const counts = row.meetingsThisWeek;
    if (!counts || counts.total <= 0) continue;
    result.push({
      foundationId: row.foundationId,
      foundationName: row.foundationName,
      foundationSlug: row.foundationSlug,
      foundationLogoUrl: row.foundationLogoUrl,
      counts,
    });
  }
  return result.sort((a, b) => b.counts.total - a.counts.total || a.foundationName.localeCompare(b.foundationName));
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

/** Names that stand in for a missing one; a seat holder with only one of these has no real name. */
const PLACEHOLDER_NAME = /^(unknown|unknown member|n\/a|none|null|-|—)$/i;

/** True when the seat holder has a real name: a first or last name, or a full name that is not their email or a placeholder. */
export function hasRealName(person: CommitteeMemberAssignment['person']): boolean {
  const first = (person.firstName ?? '').trim();
  const last = (person.lastName ?? '').trim();
  if (first || last) return !PLACEHOLDER_NAME.test(`${first} ${last}`.trim());
  const full = (person.fullName ?? '').trim();
  return full !== '' && full.toLowerCase() !== (person.email ?? '').trim().toLowerCase() && !PLACEHOLDER_NAME.test(full);
}

/** One panel row per seat whose holder has a real name; a seat with no name is dropped, not shown as a placeholder. `kind` is the endpoint the seat came from. */
export function toGovernancePanelRows(assignments: CommitteeMemberAssignment[], kind: 'Board' | 'Committee'): OrgLensGovernancePanelRow[] {
  return assignments
    .filter((a) => hasRealName(a.person))
    .map((a) => ({
      key: `${kind}:${a.seatId}`,
      personKey: (a.person.email ?? '').trim().toLowerCase() || a.person.personKey || a.memberUid,
      personName: a.person.fullName.trim() || `${a.person.firstName} ${a.person.lastName}`.trim(),
      foundationName: a.foundationName || a.foundationSlug,
      committeeName: a.committeeName,
      role: a.role,
      votingStatus: a.votingStatus,
      kind,
    }));
}

/** The seats of one kind in a named seat list. */
export function countSeatKind(seats: OrgLensGovernancePanelRow[], kind: 'Board' | 'Committee'): number {
  return seats.filter((s) => s.kind === kind).length;
}

/** The distinct people a seat list holds. */
export function countPeople(seats: OrgLensGovernancePanelRow[]): number {
  return new Set(seats.map((s) => s.personKey)).size;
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
