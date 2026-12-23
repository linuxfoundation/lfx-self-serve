// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_PLACEHOLDER_SEAT_NAME, ORG_LENS_PROJECTS_PANEL_PAGE_SIZE } from '@lfx-one/shared/constants';
import type {
  CommitteeMemberAssignment,
  OrgLensFoundationPanelRow,
  OrgLensFoundationRow,
  OrgLensGovernancePanelRow,
  OrgLensMeetingPanelRow,
  OrgLensMeetingTypeCounts,
  OrgLensProjectPanelRow,
  OrgLensTilePanelChip,
} from '@lfx-one/shared/interfaces';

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

/** The meeting types with at least one meeting, in display order; the counts sum to the total. */
export function toMeetingTypeChips(c: OrgLensMeetingTypeCounts): OrgLensTilePanelChip[] {
  return [
    { label: 'Board', count: c.board },
    { label: 'Technical', count: c.technical },
    { label: 'Marketing', count: c.marketing },
    { label: 'Working Group', count: c.workingGroup },
    { label: 'Other', count: c.other },
  ].filter((t) => t.count > 0);
}

/** A foundation's meetings by type, for example "3 Board · 2 Working Group". */
function meetingTypeSummary(c: OrgLensMeetingTypeCounts): string {
  return toMeetingTypeChips(c)
    .map((t) => `${t.count} ${t.label}`)
    .join(' · ');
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
      summary: meetingTypeSummary(counts),
    });
  }
  return result.sort((a, b) => b.counts.total - a.counts.total || a.foundationName.localeCompare(b.foundationName));
}

/** Every project of every row, the rows the Projects tile counts (including Outside LF). */
export function toProjectPanelRows(rows: OrgLensFoundationRow[], linkBase: string[] | null = null): OrgLensProjectPanelRow[] {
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
        link: linkBase && project.isLfProject ? [...linkBase, project.projectSlug || project.projectId] : null,
      });
    }
  }
  return result;
}

/** A name part counts when it is not a placeholder and not an email address. */
function isRealNamePart(part: string): boolean {
  return part !== '' && !part.includes('@') && !ORG_LENS_PLACEHOLDER_SEAT_NAME.test(part);
}

/**
 * True when the seat holder has a real name: a first or last name that is neither a placeholder nor an email address, or, with neither
 * name part set, a full name that is not their email or a placeholder.
 */
export function hasRealName(person: CommitteeMemberAssignment['person']): boolean {
  const first = (person.firstName ?? '').trim();
  const last = (person.lastName ?? '').trim();
  if (first || last) return (isRealNamePart(first) || isRealNamePart(last)) && !ORG_LENS_PLACEHOLDER_SEAT_NAME.test(`${first} ${last}`.trim());
  const full = (person.fullName ?? '').trim();
  return isRealNamePart(full) && full.toLowerCase() !== (person.email ?? '').trim().toLowerCase();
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
export function pageOf<T>(items: readonly T[], page: number, size: number = ORG_LENS_PROJECTS_PANEL_PAGE_SIZE): T[] {
  return items.slice(page * size, page * size + size);
}

/** Case-insensitive substring match of `term` on any of `fields`; an empty term matches everything. */
export function matchesSearch(term: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = term.trim().toLowerCase();
  return needle === '' || fields.some((f) => (f ?? '').toLowerCase().includes(needle));
}
