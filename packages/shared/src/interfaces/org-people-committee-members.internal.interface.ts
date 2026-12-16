// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Spec 027 — client-only view-model types derived from the wire `CommitteeMemberAssignment[]` on
// render; NOT part of the BFF envelope. Originally scoped to the People → Committee tab; GH-1780
// added CommitteeMemberSeatHolderVm for the Groups list's seat-holders drawer, which reuses the
// same wire type.

import type { CommitteeMemberAssignment } from './org-people-committee-members.interface';

/** Sortable columns on the main table (FR-021). */
export type CommitteeMembersSortColumn = 'name' | 'foundations' | 'committees';

/** Sort direction — 1 ascending, -1 descending. */
export type CommitteeMembersSortDirection = 1 | -1;

/** One person row — derived by grouping assignments by lowercased email, else a CDP seat's person key, else the seat `memberUid` (first-wins for display fields). */
export interface CommitteeMemberPersonGroup {
  /** Group identity key — the person's lowercased email, else a CDP seat's person key, else the seat `memberUid`. Not guaranteed to be an email. */
  email: string;
  displayName: string;
  jobTitle: string | null;
  initials: string;
  avatarUrl: string | null;
  /** Distinct foundation names this person holds seats on, sorted A→Z. */
  foundationLabels: string[];
  /** Count of distinct `committeeUid` across this person's assignments. */
  committeeCount: number;
  /** Count of assignments where `isOrgEditable === true` — drives the main-row Reassign pencil enable. */
  editableCount: number;
  /** Raw assignments (unsorted) — consumed by the modal + the decorated sub-rows. */
  assignments: CommitteeMemberAssignment[];
}

/** A sub-row decorated for the expanded view — pill class + foundation-rowspan flag computed once. */
export interface CommitteeMemberAssignmentVm extends CommitteeMemberAssignment {
  votingStatusPillClass: string;
  /** True only on the first sub-row of each foundation block (so the label renders once per group). */
  showFoundationLabel: boolean;
  /** Precomputed tooltip for the sub-row Edit pencil — encodes (canEdit × isOrgEditable × reason) so the template stays a flat binding (no nested ternary). */
  editTooltip: string;
}

/** A `CommitteeMemberAssignment` decorated for a read-only display list (the Groups seat-holders drawer, GH-1780) — adds the voting-status pill class so the template stays a flat binding instead of calling a function on every change-detection pass. Deliberately its own (lean) type rather than reusing `CommitteeMemberAssignmentVm`: that one's extra fields (`showFoundationLabel`, `editTooltip`) are specific to the expanded People-tab sub-row and have no meaning in the drawer's flat list. */
export interface CommitteeMemberSeatHolderVm extends CommitteeMemberAssignment {
  votingStatusPillClass: string;
}

/** A person group with its sub-rows pre-sorted (foundation A→Z, then committee A→Z) + decorated. */
export interface CommitteeMemberPersonGroupVm extends CommitteeMemberPersonGroup {
  sortedAssignments: CommitteeMemberAssignmentVm[];
  /** Precomputed tooltip for the main-row Reassign pencil — encodes (canEdit × editableCount) so the template stays a flat binding (no nested ternary). */
  reassignTooltip: string;
}

/** Tooltip-decoration inputs that depend on caller state (FGA writer gate + the shared "you can't edit" string). */
export interface CommitteeMembersDecorateOptions {
  canEdit: boolean;
  editDisabledTooltip: string;
}
