// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CommitteeMemberAppointedBy, CommitteeMemberRole, CommitteeMemberStatus, CommitteeMemberVotingStatus } from '../enums';
import type { CommitteeInvite, CommitteePermissionLevel, CreateCommitteeInviteRequest } from './committee.interface';

/**
 * Data-quality problem committee-service reports on a member (`data_issues` on the member, `data_issue:<code>` index tag).
 * `organization_missing`: the committee requires a company and the member has no member (B2B) company ID.
 * `organization_not_member`: the member's company ID isn't a live member (B2B) company.
 * `voting_status_missing`: a voting committee where the member's voting status is empty or "None".
 */
export type CommitteeMemberDataIssue = 'organization_missing' | 'organization_not_member' | 'voting_status_missing';

/** A member data issue with its display copy, as shown in the Members table and member edit dialog. */
export interface CommitteeMemberDataIssueView {
  issue: CommitteeMemberDataIssue;
  label: string;
  /** What to do about the issue; set where the fix guidance is shown (member edit dialog). */
  fix?: string;
}

/** Committee settings that make a member's company or voting status required. */
export type CommitteeMemberRequirementFlags = { enable_voting?: boolean; business_email_required?: boolean };

/**
 * Committee member entity with complete profile and role information
 * @description Represents an individual member of a committee with their role, voting status, and tenure
 */
export interface CommitteeMember {
  /** Unique member identifier */
  uid: string;
  /** Committee UID this member belongs to */
  committee_uid: string;
  /** Committee name for display purposes */
  committee_name: string;
  /** Committee category (e.g. "Board", "Working Group") — returned by query service */
  committee_category?: string;
  /** Member's username/handle */
  username?: string;
  /** Member's email address */
  email: string;
  /** Member's first name */
  first_name: string;
  /** Member's last name */
  last_name: string;
  /** Member's job title */
  job_title?: string;
  /** Member's LinkedIn profile URL */
  linkedin_profile?: string;
  /** Who appointed this member to their role */
  appointed_by?: CommitteeMemberAppointedBy;
  /** Member status */
  status?: CommitteeMemberStatus;
  /** Member's role within the committee */
  role?: {
    /** Role name */
    name: CommitteeMemberRole;
    /** Start date of role assignment (ISO string) */
    start_date?: string;
    /** End date of role assignment (ISO string) */
    end_date?: string;
  } | null;
  /** Member's voting eligibility and status */
  voting?: {
    /** Voting status */
    status: CommitteeMemberVotingStatus;
    /** Start date of voting eligibility (ISO string) */
    start_date?: string;
    /** End date of voting eligibility (ISO string) */
    end_date?: string;
  } | null;
  /** Member's agency affiliation */
  agency?: string;
  /** Member's country */
  country?: string;
  /** Member's organization information */
  organization?: {
    /** Member (B2B) organization ID; absent when only a name and website are stored */
    id?: string;
    /** Organization name */
    name: string;
    /** Organization website URL */
    website?: string;
  };
  /**
   * Data-quality problems committee-service reports for this member. Absent until committee-service
   * ships the field — treat a missing value as "no issues".
   */
  data_issues?: CommitteeMemberDataIssue[];
  /** Timestamp when member was added to committee */
  created_at: string;
  /** Timestamp when member information was last updated */
  updated_at: string;
}

/**
 * Data required to create a new committee member
 * @description Input payload for adding members to committees
 */
export interface CreateCommitteeMemberRequest {
  /** Member's email address (required) */
  email: string;
  /** Member's username/handle */
  username?: string | null;
  /** Member's first name */
  first_name?: string | null;
  /** Member's last name */
  last_name?: string | null;
  /** Member's job title */
  job_title?: string | null;
  /** Member's LinkedIn profile URL */
  linkedin_profile?: string | null;
  /** Member's role within the committee */
  role?: {
    /** Role name */
    name: CommitteeMemberRole;
    /** Start date of role assignment (ISO date string) */
    start_date?: string | null;
    /** End date of role assignment (ISO date string) */
    end_date?: string | null;
  } | null;
  /** Who appointed this member to their role */
  appointed_by?: CommitteeMemberAppointedBy | null;
  /** Member status */
  status?: CommitteeMemberStatus | null;
  /** Member's voting eligibility and status */
  voting?: {
    /** Voting status */
    status: CommitteeMemberVotingStatus;
    /** Start date of voting eligibility (ISO date string) */
    start_date?: string | null;
    /** End date of voting eligibility (ISO date string) */
    end_date?: string | null;
  } | null;
  /** Member's agency affiliation */
  agency?: string | null;
  /** Member's country */
  country?: string | null;
  /** Member's organization information */
  organization?: {
    /** b2b Salesforce Account SFID (18-char); null/omit when the org has no LF member account */
    id?: string | null;
    /** Organization name */
    name?: string | null;
    /** Organization website URL */
    website?: string | null;
  } | null;
}

/**
 * Client-side options for creating a committee member. Not part of the upstream
 * request body — the BFF translates these into request metadata.
 */
export interface CreateCommitteeMemberOptions {
  /** When true, the BFF sends X-Skip-Notification upstream so the member gets no invite/notification email. */
  skipNotification?: boolean;
}

/**
 * Committee bulk member create request body
 * @description Mirrors committee-service `POST /committees/{uid}/members/bulk`: 1–100 rows,
 * processed in submission order, each with the same attributes as a single member create.
 */
export interface CommitteeMemberBulkCreateRequest {
  /** Members to add, in submission order */
  members: CreateCommitteeMemberRequest[];
}

/**
 * Outcome of one submitted row of a bulk member create
 * @description Mirrors the upstream `committee-member-bulk-create-row-result` type
 */
export interface CommitteeMemberBulkCreateRowResult {
  /** Zero-based position of the row in the submitted `members` list */
  index: number;
  /** Email address of the submitted row */
  email: string;
  /** Outcome of the row */
  status: 'added' | 'skipped' | 'failed';
  /** Why the row was skipped or failed; omitted for added rows */
  reason?: 'already_member' | 'duplicate_in_request' | 'invalid' | 'temporary' | 'not_attempted';
  /** Whether resubmitting the row later may succeed */
  retryable: boolean;
  /** Human-readable detail for a skipped or failed row */
  message?: string;
  /** UID of the added member, or of the existing member for an already_member row */
  member_uid?: string;
  /** The created member; present only for added rows */
  member?: CommitteeMember;
}

/**
 * Committee bulk member create response
 * @description One result per submitted row, in submission order, plus per-status counts
 */
export interface CommitteeMemberBulkCreateResult {
  /** Per-row outcomes, in submission order */
  results: CommitteeMemberBulkCreateRowResult[];
  /** Number of rows added */
  added: number;
  /** Number of rows skipped */
  skipped: number;
  /** Number of rows that failed */
  failed: number;
}

/** Client-only origin of a staged wizard member that came from a CSV import (#5529). */
export type StagedMemberImportSource = 'csv';

/** Client-only wizard state. Strip these options before sending the native member request body. */
export interface StagedCommitteeMemberRequest extends CreateCommitteeMemberRequest {
  createOptions?: CreateCommitteeMemberOptions;
  /** Client-only origin: self-add silence ends if this row's email is changed. */
  isSelfAddition?: boolean;
  /** Matching pending invitations to revoke only after this member is successfully created. */
  pendingInviteUids?: string[];
  /** Client-only origin: CSV-imported rows are saved through the bulk member endpoint (#5529). */
  importSource?: StagedMemberImportSource;
}

/** One bulk member create request built from staged members, all with one notification choice. */
export interface StagedMemberBatch {
  skipNotification: boolean;
  rows: CreateCommitteeMemberRequest[];
}

/**
 * Voting-status option for the member form select
 * @description Legacy values excluded from MEMBER_FORM_VOTING_STATUSES (e.g. None) are
 * appended as disabled display-only options during edit so the select renders the
 * member's current status instead of an empty placeholder
 */
export interface MemberFormVotingStatusOption {
  /** Display label */
  label: string;
  /** Voting status value */
  value: CommitteeMemberVotingStatus;
  /** Display-only: rendered for legacy values but not selectable */
  disabled?: boolean;
}

/**
 * Raw form values from the member form dialog
 * @description Typed shape of the FormGroup.getRawValue() output in MemberFormComponent
 */
export interface MemberFormValue {
  first_name: string;
  last_name: string;
  email: string;
  job_title: string;
  linkedin_profile: string;
  organization: string;
  organization_url: string;
  organization_id: string | null;
  role: CommitteeMemberRole | '';
  voting_status: CommitteeMemberVotingStatus | '';
  appointed_by: CommitteeMemberAppointedBy | '';
  role_start: Date | null;
  role_end: Date | null;
  voting_status_start: Date | null;
  voting_status_end: Date | null;
  permission: CommitteePermissionLevel;
}

/**
 * State types for tracking member changes
 * @description Tracks the lifecycle state of a committee member during editing
 */
export type CommitteeMemberState = 'existing' | 'new' | 'modified' | 'deleted';

/**
 * Enhanced committee member with state tracking
 * @description Extends CommitteeMember with metadata for local state management in forms
 */
export interface CommitteeMemberWithState extends CommitteeMember {
  /** Current state of this member */
  state: CommitteeMemberState;
  /** Original data from API (for existing members, used for change detection) */
  originalData?: CommitteeMember;
  /** Temporary ID for new members before API creates uid */
  tempId?: string;
  /** Client-only create behavior retained while a new member is edited or the step remounts. */
  createOptions?: CreateCommitteeMemberOptions;
  /** Retains self-add origin through wizard step remounts, independently of CSV notification choices. */
  isSelfAddition?: boolean;
  pendingInviteUids?: string[];
  /** Client-only CSV origin, retained through edits and step remounts so the wizard saves the row in bulk. */
  importSource?: StagedMemberImportSource;
}

/**
 * Pending changes summary for committee members
 * @description Tracks all member changes to be submitted as a batch
 */
export interface MemberPendingChanges {
  /** Members to be created via API */
  toAdd: StagedCommitteeMemberRequest[];
  /** Members to be updated via API (full member object) */
  toUpdate: { uid: string; changes: CreateCommitteeMemberRequest }[];
  /** Member UIDs to be deleted via API */
  toDelete: string[];
  /**
   * Bulk email invites staged during the create-group wizard. Collected client-side and
   * flushed on wizard completion (POST /invites) — never sent immediately, so cancelling
   * the wizard sends nothing (LFXV2-2606).
   */
  toInvite: CreateCommitteeInviteRequest[];
  /** Pending server-invitation snapshot used to rematch edited CSV emails; retained across wizard-step remounts. */
  importInvites?: Pick<CommitteeInvite, 'uid' | 'invitee_email'>[];
}

/** Kind of staged operation flushed by the committee-manage wizard (GH-1608). */
export type MemberOperationType = 'add' | 'update' | 'delete' | 'invite';

/**
 * Result of a single flushed member/invite operation.
 * @description `identifier` traces the result back to the staged item that produced it — the
 * member email for `add`, the member uid for `update`/`delete`, or the invitee email for
 * `invite` — so a failure can be re-staged instead of silently discarded (GH-1608). `createdMember`
 * carries the server-assigned record (with its real `uid`) for a successful `add`, so the staged
 * row can be promoted to an `existing` member instead of merely dropped.
 */
export interface MemberOperationResult {
  type: MemberOperationType;
  identifier: string;
  success: boolean;
  createdMember?: CommitteeMember;
  /** Creation succeeded, but at least one matching pending invitation could not be revoked. */
  cleanupWarning?: boolean;
  /** An imported `add` that found the person already in the group; its CSV details were not applied (#5529). */
  alreadyMember?: boolean;
  /** An imported `add` found in the group after an unconfirmed attempt; its CSV details may or may not have been applied (#5529). */
  unconfirmedAddition?: boolean;
}

/**
 * Identifiers of successfully-flushed operations, grouped by type, normalized (trimmed +
 * lowercased) where the identifier is an email. Used to prune already-applied changes out of the
 * wizard's staged state after a partial flush failure, so retry only resubmits what actually
 * failed (GH-1608). `addedMembers` carries the server-assigned record (with its real `uid`) for
 * each successful add, keyed by normalized email, so the staged row can be promoted to `existing`
 * instead of dropped.
 */
export interface SucceededMemberOperations {
  addedMembers: Map<string, CommitteeMember>;
  updatedUids: Set<string>;
  deletedUids: Set<string>;
  invitedEmails: Set<string>;
}

/**
 * Unified table row for the committee Members list.
 * Member rows carry a `CommitteeMember`; invite rows carry a `CommitteeInvite`.
 * The `rowType` discriminant drives conditional template rendering without nested ternaries.
 */
export type CommitteeTableRow = { rowType: 'member'; data: CommitteeMember } | { rowType: 'invite'; data: CommitteeInvite };

/** Column the committee Members table can be sorted by. */
export type CommitteeMemberSortField = 'name' | 'email' | 'organization' | 'role' | 'votingStatus' | 'permission';

/** Direction the committee Members table is sorted in. */
export type CommitteeMemberSortDirection = 'asc' | 'desc';

/** `aria-sort` value for a committee Members table header. */
export type CommitteeMemberAriaSort = 'ascending' | 'descending' | 'none';

/** Column and direction the committee Members table is sorted by. */
export interface CommitteeMemberSort {
  field: CommitteeMemberSortField;
  direction: CommitteeMemberSortDirection;
}
