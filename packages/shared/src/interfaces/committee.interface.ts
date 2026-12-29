// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CommitteeMemberVisibility } from '../enums/committee.enum';
import type { CommitteeMemberRole, CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import type { MailingListSyncMode } from '../enums/mailing-list.enum';
import type { CommitteeEngagementClassification } from './committee-engagement.interface';
import type { BadgeSeverity, TagSeverity } from './components.interface';
import type { GroupsIOMailingList } from './mailing-list.interface';
import type { MeetingAttachment } from './meeting-attachment.interface';
import type { CommitteeMember, StagedCommitteeMemberRequest } from './member.interface';
import type { UserSearchResult } from './search.interface';
import type { UiChoiceboxIconTone, UiTone } from './uikit.interface';

/** Outcome of checking committee-scoped write access in candidate order. */
export interface CommitteeWriterProbeResult {
  /** At least one probed committee admitted the user. */
  writer: boolean;
  /** No committee admitted the user and at least one probe failed transiently. */
  transientFailure: boolean;
}

/** Router target for a group's edit wizard — tier-aware commands plus the `?project=` query param when the group carries a project slug. */
export interface GroupEditLink {
  commands: string[];
  queryParams: Record<string, string>;
}

/** Option for the parent-group select; `value: null` is the "No Parent" choice. */
export interface ParentCommitteeOption {
  label: string;
  value: string | null;
}

/** Pre-computed link target for the "Mailing list associated" Channels entry on My Groups rows/cards. */
export interface CommitteeMailingListLink {
  /** Router commands: the single list's detail page, or the group's page when several lists are associated. */
  commands: string[];
  /** `?project=` for the link — present only when the committee carries a `project_slug`. */
  queryParams: { project: string } | null;
  /** Where the link goes: the single list's page, or the group page when several lists are associated. */
  target: 'list' | 'group';
  /** Tooltip text: the list name for one list or "N mailing lists" for several; `null` when the name is unknown. */
  label: string | null;
}

/**
 * Minimal mailing-list reference carried on a committee so list views can link to it without a second fetch.
 * Deliberately has no `is_foundation`: the mailing-list index never emits it, so the link takes the tier from the committee.
 */
export type CommitteeMailingListRef = Pick<GroupsIOMailingList, 'uid' | 'group_name'> & Partial<Pick<GroupsIOMailingList, 'title'>>;

// ── v2.0 Taxonomy Types ─────────────────────────────────────────────────────

/**
 * Sub-type for oversight committees to distinguish governance-track (TOC, TSC)
 * from advisory-track (TAC, Legal, Finance) bodies.
 * Drives subtle dashboard differences: governance sub-type shows binding vote UI,
 * advisory sub-type shows recommendation/report UI.
 */
export type OversightSubType = 'governance' | 'advisory';

/**
 * Behavioral class for group types — drives personalized dashboard layouts.
 *
 * @see LFX-One-Groups-Type-Taxonomy-Spec.docx (v1.1)
 *
 * - governing-board:        Voting, budgets, resolutions, fiduciary oversight, delegation
 * - oversight-committee:    Technical governance + collaboration (TSC, TOC, TAC, Legal, Finance, CoC)
 * - working-group:          Task-oriented collaboration, deliverables, milestones
 * - special-interest-group: Community discussions, events, knowledge sharing
 * - ambassador-program:     Outreach, evangelism, referral campaigns, ambassador engagement
 * - other:                  Catch-all for uncategorized groups; minimal generic dashboard
 */
export type GroupBehavioralClass = 'governing-board' | 'oversight-committee' | 'working-group' | 'special-interest-group' | 'ambassador-program' | 'other';

/** Type tab on the redesigned Groups page: every group, or one behavioral class. */
export type GroupsHomeTab = GroupBehavioralClass | 'all';

/** Applied filters on the redesigned Groups page. */
export interface GroupsHomeFilters {
  /** A foundation's or project's uid; a foundation also matches its projects' groups. */
  scope: string | null;
  voting: 'enabled' | 'disabled' | null;
  /** Project and foundation pages only; a group with no join mode counts as invite only. */
  joinMode: JoinMode | null;
}

/** Groups with voting enabled and disabled, for the Voting capability filter options. */
export interface GroupsHomeVotingCounts {
  enabled: number;
  disabled: number;
}

/** An applied filter shown as a removable chip on the redesigned Groups page. */
export interface GroupsHomeFilterChip {
  key: keyof GroupsHomeFilters;
  /** Filter name with its colon, e.g. "Project:". */
  prefix: string;
  label: string;
}

/** A group on the redesigned Groups page; `my_role` and `my_member_uid` are set only when the viewer is a member. */
export interface GroupsPageGroup extends Committee {
  my_role?: MyCommittee['my_role'];
  my_member_uid?: string;
}

/** A group name split before its last word, so a badge after the name never wraps away from it. */
export interface GroupNameParts {
  /** The name up to and including its last space. */
  nameLead: string;
  /** The name's last word. */
  nameLast: string;
}

/** One row of the redesigned Groups page table: the group plus what its cells show. */
export interface GroupsTableRow extends Record<string, unknown>, GroupNameParts {
  uid: string;
  group: GroupsPageGroup;
  /** The description without surrounding whitespace; empty when it has none. */
  description: string;
  /** The group's own type, such as "Technical Advisory Committee"; the class label when it has none. */
  typeLabel: string;
  typeIcon: string;
  typeTone: UiTone;
  /** `Manager` for a formation team member on a project in formation; else the member role (`Member` when none), empty for a non-member. */
  role: string;
  members: string;
  commands: string[];
  queryParams: Record<string, string> | null;
}

/** A group's mailing list or chat channel, shown as an icon button on its card or table row. */
export interface GroupChannel {
  kind: 'mailing-list' | 'slack' | 'discord' | 'chat';
  /** Font Awesome class string. */
  icon: string;
  /** Tooltip: `Slack`, `Discord`, `Chat`, or the mailing list's name or address. */
  tooltip: string;
  ariaLabel: string;
  /** Chat URL, `mailto:` address, or the in-app mailing list page. */
  href: string;
  /** Chat links open in a new tab; mail and in-app links don't. */
  newTab: boolean;
  /** Router target of an in-app mailing list page, so a plain click navigates in the app; `null` otherwise. */
  link: CommitteeMailingListLink | null;
}

/** Display metadata for a behavioral class — used by filter chips and badges. */
export interface BehavioralClassDisplayConfig {
  label: string;
  icon: string;
  color: string;
  bgColor: string;
}

// ── Join & Invite Types (Phase 1) ───────────────────────────────────────────

/**
 * Organization reference carried on committee invites and member records.
 * Mirrors the committee-service organization object: `id`, `name`, and `website`.
 */
export interface CommitteeOrganizationReference {
  /** b2b Salesforce Account SFID (18-char); null/omit when the org has no LF member account */
  id?: string | null;
  /** Organization display name */
  name?: string | null;
  /** Organization website URL */
  website?: string | null;
}

/**
 * How users can join this group.
 *  - open:        Anyone can self-join; no approval required.
 *  - invite_only: Members / admins send invite links; invitee clicks to accept.
 *  - application: User submits application; admin reviews and approves/rejects.
 *  - closed:      Only admins can add members directly.
 */
export type JoinMode = 'open' | 'invite_only' | 'application' | 'closed';

/** Add-member dialog mode: admin direct-add vs member invite-by-email. */
export type AddMemberDialogMode = 'direct-add' | 'invite';

/**
 * Status of a committee invite. Mirrors the committee-service `committee_invite`
 * resource status enum (lfx-v2-committee-service): an invite is `pending` until the
 * invitee accepts/declines, or an admin revokes it.
 */
export type CommitteeInviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

/**
 * A pending/resolved invitation for a person (by email) to join a committee.
 *
 * Mirrors the committee-service `committee_invite` resource — the invite-and-forget
 * primitive for adding people who may not yet have an LF account (LFID). The v2 query
 * index has no identity/user resource type, so accounts can't be looked up directly;
 * inviting by email is how anyone outside the existing committee/registrant corpus is
 * added. On accept, the invite is reconciled into a `committee_member` with the
 * person's LFID populated.
 */
export interface CommitteeInvite {
  /** Invite UID */
  uid: string;
  /** Committee this invite belongs to */
  committee_uid: string;
  /** Email address the invite was delivered to */
  invitee_email: string;
  /** Suggested committee role for the invitee on acceptance (optional) */
  role?: string | null;
  /** Current invite status */
  status: CommitteeInviteStatus;
  /** Creation timestamp (RFC3339) */
  created_at: string;
  /** Suggested organization for the invitee (optional) */
  organization?: CommitteeOrganizationReference | null;
  /** Committee display name captured at invite-creation time (committee-service ≥ v1.1) */
  committee_name?: string | null;
  /**
   * Whether the invitee must supply an organization when accepting. True when the committee
   * has voting enabled or requires a business email (committee-service ≥ v1.1). Carried on
   * the invite so the accept flow does not need to fetch the access-controlled committee/settings
   * endpoints — those fail for invitees who are not yet committee viewers.
   */
  organization_required?: boolean | null;
  /**
   * The user who created the invite, resolved from the authenticated principal at creation time
   * (committee-service ≥ the inviter/expiry change). Absent on older records or when the principal
   * could not be resolved. All fields are optional to mirror the upstream `omitempty` wire shape:
   * only `username` is reliably present; `name`/`email`/`avatar` are omitted when empty.
   */
  inviter?: Partial<CommitteeUser> | null;
  /**
   * Invite link expiry (RFC3339). Set upstream to `created_at + 30 days`, mirroring the
   * invite-service default token TTL. Absent on records created before the field existed.
   */
  expires_at?: string | null;
}

/**
 * Enriched, person-facing view model for a committee invitation surfaced to the
 * invitee (dashboard pending-actions + My Groups). Built server-side by joining a
 * committee-service `committee_invite` resource with its `committee` resource for
 * display context (committee name, project name, category).
 *
 * `committee_name` is sourced from the invite's own `committee_name` field when
 * available (committee-service ≥ v1.1), falling back to the enriched committee resource
 * name, then the committee UID. `organization_required` is sourced from the invite's own
 * field when available; legacy `enable_voting` / `business_email_required` are kept for
 * backwards compat but are no longer fetched in the accept path.
 *
 * `inviter_name` / `expires_at` are sourced from the `committee_invite` resource, which the
 * committee-service now populates (inviter resolved from the acting principal at creation; expiry
 * set to `created_at + 30 days`). They stay null on older records that predate those fields.
 */
export interface PendingInvitation {
  /** committee_invite UID — used for accept/decline */
  uid: string;
  /** Committee this invitation is for */
  committee_uid: string;
  /** Committee display name */
  committee_name: string;
  /** Project display name — enriched (optional) */
  project_name?: string | null;
  /** Project logo URL — enriched (optional) */
  project_logo_url?: string | null;
  /** Owning project slug — enriched (optional); drives the `?project=` query param on the invitation's view link (GH-1566). */
  project_slug?: string | null;
  /** Whether the owning project is a foundation — enriched (optional); drives the `/foundation` vs `/project` tier prefix on the view link. Null/absent means tier unknown → callers keep the flat `/groups/:uid` fallback (GH-1566). */
  is_foundation?: boolean | null;
  /** Vanity SSO group slug — enriched (optional); used to match `/groups/<slug>` invite banners (GH-2072). */
  sso_group_name?: string | null;
  /** Committee category, for the My Groups class badge (optional) */
  category?: string | null;
  /** Suggested role on acceptance (from the invite) */
  role?: string | null;
  /** Email address the invitation was delivered to */
  invitee_email: string;
  /** Current invite status (surfaced rows are `pending`) */
  status: CommitteeInviteStatus;
  /** Creation timestamp (RFC3339) */
  created_at: string;
  /**
   * Display label for who sent the invitation: the invite's `inviter.name`, falling back to
   * `inviter.username` (always present upstream when a principal exists), so a username-only
   * inviter still attributes the row. Null only when neither is present (e.g. legacy records).
   */
  inviter_name?: string | null;
  /**
   * Invite link expiry (RFC3339), sourced from the invite's `expires_at` (`created_at + 30 days`
   * upstream). Null on records created before upstream stored it.
   */
  expires_at?: string | null;
  /** Suggested organization from the invite (pre-fills the accept modal) */
  organization?: CommitteeOrganizationReference | null;
  /**
   * Whether the invitee must supply an organization when accepting. Sourced from the
   * invite's own `organization_required` field (committee-service ≥ v1.1) so the accept
   * flow does not require committee-viewer access.
   */
  organization_required?: boolean | null;
  /** Whether the committee has voting enabled — enriched from the committee resource (legacy) */
  enable_voting?: boolean;
  /** Whether the committee requires a business email — enriched from the committee resource (legacy) */
  business_email_required?: boolean;
}

/**
 * A decline that has been optimistically applied but not yet committed upstream — held while the
 * deferred-undo timer runs so the dashboard can either fire the real decline when the timer elapses
 * (or on component destroy) or roll it back if the user hits Undo.
 */
export interface PendingDecline {
  /** committee_invite UID being declined */
  inviteUid: string;
  /** committee_uid the invite belongs to */
  committeeUid: string;
}

/**
 * Payload to create a single committee invite (committee-service create-invite).
 * Only the invitee email is required; role is an optional suggestion.
 */
export interface CreateCommitteeInviteRequest {
  /** Email of the person to invite (required) */
  invitee_email: string;
  /** Suggested role for the invitee (optional) */
  role?: string | null;
  /** Suggested default organization for the invitee (optional; pre-fills the accept flow when committee has voting or business-email rules) */
  organization?: CommitteeOrganizationReference | null;
}

/**
 * Payload for accepting a committee invite (committee-service accept-invite).
 */
export interface AcceptCommitteeInviteRequest {
  /** Organization the invitee confirms on acceptance */
  organization?: CommitteeOrganizationReference | null;
  /**
   * BFF-only signal — consumed by the BFF and never forwarded to the committee-service upstream.
   *
   * Set to true when the accept originates from the LFID invite flow where the invite UID was
   * already known from the JWT, signalling the BFF to skip the FGA-gated pending-invite pre-check
   * (which races against async FGA tuple propagation). Only the literal boolean true enables the
   * skip; any other truthy value falls through to the standard check.
   *
   * The committee-service remains the authoritative security boundary for invite existence,
   * invitee identity, and org requirements regardless of this flag.
   */
  from_lfid_invite?: boolean;
}

/** Raw organization form values shared by invite-create and invite-accept dialogs. */
export interface CommitteeOrganizationFormValue {
  organization: string;
  organization_url: string;
  organization_id: string | null;
}

/** Data passed into the accept-invite organization dialog. */
export interface AcceptInviteOrganizationDialogData {
  committeeName: string;
  organization?: CommitteeOrganizationReference | null;
}

/** Result returned by the accept-invite organization dialog on confirm. */
export interface AcceptInviteOrganizationDialogResult {
  organization: CommitteeOrganizationReference;
}

/** Options passed to InvitationService.acceptInvitation on the client side. */
export interface AcceptInvitationOptions {
  /** Organization the invitee confirms on acceptance. */
  organization?: CommitteeOrganizationReference;
  /** True when the accept originates from the LFID invite flow — see {@link AcceptCommitteeInviteRequest.from_lfid_invite}. */
  fromLfidInvite?: boolean;
}

/** Context needed to accept a committee invitation from any surface. */
export interface InvitationAcceptContext {
  committeeUid: string;
  inviteUid: string;
  committeeName: string;
  organization?: CommitteeOrganizationReference | null;
  organization_required?: boolean | null;
  enable_voting?: boolean;
  business_email_required?: boolean;
  inviteRequiresOrganization?: boolean;
  /** True when the context was constructed from an LFID invite JWT — skips the FGA-gated BFF pre-check. */
  fromLfidInvite?: boolean;
}

/**
 * Per-email outcome of one create-invite call within a bulk-invite batch.
 *
 * The committee-service exposes no bulk endpoint, so the client fans out one
 * create-invite request per email and aggregates the individual outcomes here
 * to drive a partial-success summary.
 */
export interface CommitteeInviteResult {
  /** The normalized email this result is for */
  email: string;
  /** Whether the invite was created successfully */
  success: boolean;
  /** Human-readable failure reason when `success` is false */
  reason?: string;
}

/**
 * Result of parsing a free-text blob of email addresses (bulk invite input).
 * Emails are normalized (trimmed + lowercased) and de-duplicated.
 */
export interface EmailListParseResult {
  /** Unique, valid, normalized email addresses, in first-seen order */
  valid: string[];
  /** Non-empty tokens that failed email validation (original casing preserved) */
  invalid: string[];
  /** Normalized emails that appeared more than once (reported once each) */
  duplicates: string[];
}

/**
 * A committee user-search hit decorated for the add-member typeahead: whether its
 * email is already added to the input, already a member, already invited, and
 * whether the person has an LF account (LFID).
 */
export type DecoratedCommitteeSearchResult = UserSearchResult & {
  added: boolean;
  alreadyMember: boolean;
  alreadyInvited: boolean;
  lfAccount: boolean;
};

/**
 * Response of `POST /api/committees/:id/members/account-lookup` (#7229): the LF account that owns
 * the exact primary or verified email a group manager typed, shaped as a typeahead row, or `null`
 * when no account matches. The row carries only the typed email, never the account's other addresses.
 */
export interface CommitteeMemberAccountLookupResponse {
  result: UserSearchResult | null;
}

/**
 * Body of `POST /api/committees/:id/invites/account-reconcile` (#7277). After a direct add, the Add Member
 * dialog sends the emails it added and the pending invites whose email matched none of the submitted
 * members, so the server can revoke invites that belong to the same LF account under another verified email.
 */
export interface CommitteeInviteAccountReconcileRequest {
  /** Emails of the members the dialog just added (successful adds only). */
  member_emails: string[];
  /** UIDs of this group's pending invites whose email matched none of the submitted members. */
  invite_uids: string[];
}

/**
 * Response of `POST /api/committees/:id/invites/account-reconcile` (#7277). Counts only: it never names an
 * email address or username, so a manager learns no address linked to an account.
 */
export interface CommitteeInviteAccountReconcileResponse {
  /** Invites revoked because they belong to the same LF account as an added member. */
  revoked: number;
  /**
   * Lookups the directory could not answer (outage or unusable reply), plus lookups and revokes skipped once the
   * server's time budget ran out; those invites are kept.
   */
  unresolved: number;
  /** Matching invites whose upstream revoke failed; those invites are kept. */
  failed: number;
}

/**
 * Parsed valid invite emails partitioned by what the add-member submit will do with each.
 */
export interface CategorizedCommitteeEmails {
  /** Emails that will be invited (not already a member or pending invite). */
  toInvite: string[];
  /** Emails skipped because the person is already a member. */
  alreadyMembers: string[];
  /** Emails skipped because a pending invite already exists. */
  alreadyInvited: string[];
}

/**
 * Membership-tier eligibility thresholds for group participation.
 * Replaces the former "Membership Class" behavioral type — tier is now
 * an attribute on any group rather than a top-level type.
 */
export interface GroupEligibility {
  /** Minimum tier to join the group (default: 'any') */
  join_tier?: 'platinum' | 'gold' | 'silver' | 'any';
  /** Minimum tier to serve as chair */
  chair_tier?: 'platinum' | 'gold';
  /** Minimum tier to hold voting rights */
  voting_tier?: 'platinum' | 'gold';
}

/**
 * Navigation state a Me lens list passes when linking to a group details page, so the page can
 * return to that list (see `COMMITTEE_BACK_PATHS`) and restore the Me lens.
 */
export interface GroupLinkState {
  backLabel: string;
  backPath: string;
  fromMeLens: boolean;
  /** Slug of the foundation or project the list was scoped to, restored as `?project=` on Back. A rolled-up sub-project's group switches the selected project, so without it Back would land on the sub-project's list. */
  backProject?: string;
  /** Lens the list was on, restored with `backProject`: the sub-project's group page may have moved the viewer to the project lens, which would otherwise put a foundation in the project slot. */
  backLens?: 'foundation' | 'project';
}

/**
 * Lightweight committee reference for cross-module use
 * @description Minimal committee data with voting status eligibility
 */
export interface CommitteeReference {
  /** Committee UID */
  uid: string;
  /** Committee display name */
  name?: string;
  /** Allowed voting statuses: Voting Rep, Alternate Voting Rep, Observer, Emeritus, None */
  allowed_voting_statuses?: CommitteeMemberVotingStatus[];
  /**
   * Automatic membership sync direction between this committee and the mailing list it's attached
   * to (linuxfoundation/lfx-v2-mailing-list-service#110 `model.Committee.SyncMode`). The backend
   * stores this per-committee-entry, not on the mailing list resource itself, so a mailing list
   * linked to multiple committees can carry a different direction for each.
   */
  sync_mode?: MailingListSyncMode;
  /**
   * Committee member roles that gate which members are synced to the mailing list for this
   * committee's C→ML direction, in addition to `allowed_voting_statuses`
   * (linuxfoundation/lfx-v2-mailing-list-service#110 `model.Committee.CommitteeRoleFilters`).
   * Plain string match against the member's role; there is no fixed role taxonomy.
   */
  committee_role_filters?: string[];
}

/**
 * Read-only SSO group name line shown in a group's settings
 * @description `pending` is true when the group has no saved name yet and `value` is the "generated on save" placeholder
 */
export interface CommitteeSsoGroupNameDisplay {
  /** The saved SSO group name, or the pending placeholder copy */
  value: string;
  /** Whether `value` is the placeholder because no name has been generated yet */
  pending: boolean;
}

/**
 * Committee entity with complete details
 * @description Represents a committee/working group within a project with full metadata
 */
export interface Committee {
  /** Unique identifier for the committee */
  uid: string;
  /** Committee name */
  name: string;
  /** Display name for UI presentation (optional override) */
  display_name?: string;
  /** Write access permission for current user (response only) */
  writer?: boolean;
  /**
   * Caller-scoped `committee#auditor` result — response-only, present only with `?auditor=true`; `undefined` = not requested or check failed, never a denial (GH-2407).
   * Broader than `canReview` — the relation includes writers, inherited/project auditors, meeting coordinators, and team members; never feed Settings-tab visibility from it.
   */
  auditor?: boolean;
  /** Committee category/type (e.g., "Technical", "Legal", "Board") */
  category: string;
  /** Behavioral class derived from category — populated by the UI before binding to list views to avoid per-row function calls in templates. */
  behavioralClass?: GroupBehavioralClass;
  /** Resolved display metadata for behavioralClass — populated by the UI alongside behavioralClass so templates read pure properties. */
  classDisplay?: BehavioralClassDisplayConfig;
  /** Optional description of the committee's purpose */
  description?: string;
  /** UID of parent committee for hierarchical structures */
  parent_uid?: string;
  /** Whether voting functionality is enabled for this committee */
  enable_voting: boolean;
  /** Whether the committee is publicly visible */
  public: boolean;
  /** Whether SSO group integration is enabled */
  sso_group_enabled: boolean;
  /** Associated SSO group name for membership sync */
  sso_group_name?: string;
  /** Committee website URL */
  website?: string | null;
  /** Repository URL of the group */
  repository?: string | null;
  /** Whether committee membership requires review */
  requires_review?: boolean;
  /** Timestamp when committee was created */
  created_at: string;
  /** Timestamp when committee was last updated */
  updated_at: string;
  /** Total number of committee members */
  total_members: number;
  /**
   * Total number of repositories with voting permissions for this committee (per upstream
   * lfx-v2-committee-service — despite the name, this is a repo count, not a person count).
   * Optional: upstream only sets this when > 0; no production code path currently writes it.
   */
  total_voting_repos?: number;
  /** Associated project UID */
  project_uid: string;
  /** Associated project name (populated from project data) */
  project_name?: string;
  /** Project URL slug (enriched for filtering) */
  project_slug?: string;
  /** Whether the project is a foundation (top-level entity) */
  is_foundation?: boolean;
  /** Parent project UID (for subprojects under a foundation) */
  parent_project_uid?: string;
  /** Project logo URL (populated from project data) */
  project_logo_url?: string;
  /** Foundation name this committee belongs to (populated from project hierarchy) */
  foundation_name?: string;
  /** Calendar visibility settings */
  calendar?: {
    /** Whether committee calendar is public */
    public: boolean;
  };
  /** Whether business email is required for membership (from settings) */
  business_email_required?: boolean;
  /** Whether audit logging is enabled (from settings) */
  is_audit_enabled?: boolean;
  /** Member profile visibility setting */
  member_visibility?: CommitteeMemberVisibility;
  /** Whether to show meeting attendees by default */
  show_meeting_attendees?: boolean;
  /** Whether the group's members can view the foundation's Social Listening */
  members_can_view_social_listening?: boolean;

  // ── v2.0 Taxonomy fields ──
  /** Sub-type for oversight committees: governance (binding) vs advisory */
  oversight_sub_type?: OversightSubType;
  /** Membership-tier eligibility thresholds for participation */
  eligibility?: GroupEligibility;

  // ── Join & Invite fields ──
  /** How users can join this group (default: 'invite_only') */
  join_mode?: JoinMode;

  // ── Communication Channels ──
  /** Whether the committee has any associated mailing lists (enriched by BFF via query-service association counts) */
  has_mailing_list?: boolean;
  /**
   * Mailing lists associated with the group, used to link the My Groups Channels column. Only set on
   * `getMyCommittees` rows (the caller's own memberships) — never on list endpoints that non-members can
   * view, because the refs carry no visibility flag and a private list's name must not leak there.
   */
  mailing_lists?: CommitteeMailingListRef[];
  /** Mailing list email address associated with the group (plain string from upstream). Set to null to clear. */
  mailing_list?: string | null;
  /** Chat channel URL or identifier associated with the group (plain string from upstream). Set to null to clear. */
  chat_channel?: string | null;
  /**
   * Whether the committee has a Slack incoming webhook configured. The raw `chat_webhook_url` is
   * a bearer credential and is deliberately never returned by any read — see
   * {@link CommitteeSettingsData.chat_webhook_url}. This boolean is the only signal reads get,
   * sourced directly from the upstream-computed {@link CommitteeSettingsData.has_chat_webhook}
   * (LFXV2-3094 / lfx-v2-committee-service PR #179) — the URL itself is never inspected here.
   *
   * Sourced from `GET /committees/:uid/settings` (fetched by `getCommitteeById` alongside the base
   * committee resource), unlike `has_mailing_list`, which list endpoints enrich too. Absence on a
   * list result (`getCommittees`, `getCommitteesByIds`, etc.) means "not looked up here", not "not
   * configured" — check the single-committee endpoint before relying on it being `false`.
   */
  has_slack_webhook?: boolean;

  // NOTE: chair/co_chair are NOT returned by GET /committees/{uid}.
  // Leadership is derived from committee members with role.name === "Chair" / "Vice Chair".
  // Server-side enrichment will be added in a follow-up PR.

  /** Users with write (manage) access to this committee */
  writers?: CommitteeUser[];
  /** Users with audit (review) access to this committee */
  auditors?: CommitteeUser[];

  /**
   * Users with write (manage) access *inherited* from the committee's project/foundation
   * ancestry (e.g. a foundation-level "Manager" grant). Populated by the BFF, which walks the
   * project ancestry (`project_uid → parent → … → foundation`) and unions each level's
   * permission list — response-only, display purposes only. The committee's effective `writer`
   * boolean already reflects this inheritance via the authorization model (`committee#writer`
   * derives from `writer from project`, and `project#writer` from `writer from parent`); this
   * field exists so the per-member roster can label such users "Manager" even though they are
   * absent from the committee-scoped `writers` list. Empty/absent for the levels the caller
   * cannot read (best-effort).
   */
  inherited_writers?: CommitteeUser[];
  /** Users with audit (review) access inherited from the committee's project/foundation ancestry. See {@link inherited_writers}. */
  inherited_auditors?: CommitteeUser[];

  /**
   * Caller's role in this committee, when they are a member. Absent for non-members.
   * Falls back to the literal 'Member' when the upstream membership row exists but
   * either carries no role or uses the placeholder `CommitteeMemberRole.NONE` value.
   */
  my_role?: CommitteeMemberRole | 'Member';
  /**
   * Set on list rows when the caller is on the formation team and the group's project is in formation, so the
   * Groups lists show **Manager** like the group page (#7894). Display only; `my_role` still says whether they are a member.
   */
  viewer_is_formation_manager?: boolean;
  /** Caller's member UID in this committee. Absent for non-members. */
  my_member_uid?: string;
  /** Source-labeled external entities linked to this committee (e.g. OCG groups/events). Linked activity metadata only — never overrides category, governance, or other LFX-owned attributes. */
  external_sources?: CommitteeExternalSource[];
  /**
   * Committee charter: a link to an externally hosted governance document. Present once a
   * charter has ever been set for the committee, including after removal (see
   * {@link CommitteeCharter.url}). Absent only when the committee has never had a charter set.
   */
  charter?: CommitteeCharter;
}

/** A single source-labeled external entity linked to a committee (e.g. an OCG group or event). */
export interface CommitteeExternalSource {
  provider: 'ocg';
  entity_type: 'community' | 'group' | 'event';
  label: string;
  url: string;
  external_id?: string;
  external_category?: string;
  external_region?: string;
  external_event_category?: string;
}

/**
 * User reference shown on publicly-visible committee fields, without contact details.
 * Mirrors the upstream `public-audit-user` Goa type — unlike {@link CommitteeUser} (writers/
 * auditors, authenticated-only), this shape can reach anonymous viewers of public committees, so
 * it omits `email` and leaves every field optional.
 */
export interface PublicAuditUser {
  name?: string;
  username?: string;
  avatar?: string;
}

/**
 * Committee charter: a link to an externally hosted governance document (e.g. a PDF, or a
 * `CHARTER.md` in a repo) — not a file upload into this system.
 */
export interface CommitteeCharter {
  /** External URL to the charter document. Empty string once a previously-set charter has been removed — a deliberate "removed" signal, not an "unset" one. */
  url: string;
  /** Increments on every change (set, edit, or clear). Never resets, even across a clear — see {@link url}. */
  version: number;
  /** ISO date string of the last change (set, edit, or clear) */
  updated_at: string;
  /** User who made the last change */
  updated_by?: PublicAuditUser;
}

/**
 * Committee with the current user's membership info.
 *
 * @description Extends {@link Committee}, narrowing `my_role` to required for endpoints
 * that guarantee the caller is a member (e.g. `GET /committees/my-committees`). No new
 * fields beyond the optional ones already declared on `Committee`.
 */
export interface MyCommittee extends Committee {
  /** User's role in this committee (e.g., "Chair", "Member", "Observer") */
  my_role: CommitteeMemberRole | 'Member';
  /** User's member UID in this committee (needed for leave action) */
  my_member_uid?: string;
}

/** My Groups list↔card view toggle. Deliberately separate from the meetings-only `ViewMode` ('list'|'calendar') — different valid states. */
export type GroupsViewMode = 'list' | 'card';

/** Effective local filters on the personal My Groups inventory. */
export type MyGroupsFilterKey = 'search' | 'category' | 'foundation' | 'project' | 'voting';

export interface MyGroupsActiveFilter {
  key: MyGroupsFilterKey;
  label: string;
}

/**
 * One foundation/project bucket in the All Groups foundation-grouped view.
 * Built entirely client-side from the already-filtered committees list — no new upstream shape.
 */
export interface CommitteeFoundationGroup {
  /** Stable, opaque key for the expansion-state map — prefixed `uid:<project_uid>` when the committee is "named" (both `project_name` **and** `project_uid` resolved; two distinct sub-projects sharing a display name still render as two buckets, disambiguated by `testIdSlug`) or `label:<resolved label>` otherwise (`foundation_name` or a fallback constant), so a degraded committee's label can never collide with another bucket's raw `project_uid`. A degraded committee (no usable `project_name`/`project_uid` pair, including a populated `project_name` with a falsy `project_uid`) merges into an existing named bucket only when exactly one named project carries that label; if the label is ambiguous (two named projects share it), it keeps its own label-keyed bucket instead of merging into an arbitrary one. Never parsed by callers — treat as opaque. See {@link groupCommitteesByFoundation}. */
  key: string;
  /** Human-readable header text. */
  label: string;
  /** Kebab-case, testid-safe slug derived from `label`, disambiguated against sibling groups sharing the same label. */
  testIdSlug: string;
  /** True for a bucket holding committees whose own project IS the foundation (`is_foundation === true`) — always sorted first. Usually one bucket, but a foundation-owned committee that resolves to a *different* label than another (e.g. a named foundation project plus a separate `FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL` fallback bucket) can produce more than one; the sort tolerates any count. */
  isFoundationLevel: boolean;
  committees: Committee[];
}

/**
 * One pending-invitation row on the My Groups invitations list, decorated with pre-computed link
 * state (mirrors `MyGroupsCardVm`): `viewCommands` carries the canonical tier-prefixed path
 * (`getEntityCommands('groups', …)`) with the flat `/groups/:uid` fallback already folded in, so
 * the template stays binding-only (GH-1566).
 */
export interface PendingInvitationRowVm extends PendingInvitation {
  viewCommands: string[];
  /** `?project=` for the view link — present only when the invitation carries a `project_slug`. */
  viewQueryParams: { project: string } | null;
}

/** The Undo a Groups page drawer repeats from its toast, which the drawer's focus trap keeps out of keyboard reach. */
export interface GroupsHomeUndo {
  /** Accessible name of the drawer's Undo button, naming what it restores. */
  ariaLabel: string;
  run: () => void;
}

/** One row of the Invitations drawer on the redesigned Groups page. */
export interface GroupInvitationItem {
  invitation: PendingInvitation;
  /** Font Awesome class string of the group's type. */
  typeIcon: string;
  /** The group's own type, such as "Technical Advisory Committee"; the class label when it has none. */
  typeLabel: string;
  /** "Invited by {name} · Expires {date}", or "You've been invited" without an inviter. */
  detail: string;
}

/**
 * One card's display data on the My Groups card grid. Built entirely client-side from a
 * `MyCommittee` — no new upstream shape.
 */
export interface MyGroupsCardVm {
  committee: MyCommittee;
  roleBadgeSeverity: BadgeSeverity;
  /** The role badge's text. */
  roleLabel: string;
  lastActivityLabel: string;
  /** Canonical tier-prefixed view-link commands (`getGroupCommands`), falling back to the flat `/groups/:uid` path when the row carries no `is_foundation`. Pre-computed per card so the template stays binding-only (GH-1566). */
  viewCommands: string[];
  /** `?project=` for the view link — present only when the committee carries a `project_slug`. */
  viewQueryParams: { project: string } | null;
  /** Link for the associated-mailing-list Channels entry; `null` when the lists weren't enriched onto the card. */
  mailingListLink: CommitteeMailingListLink | null;
  /** Pre-computed accessible name for that link (group name, plus the list name when known); `null` without a link. */
  mailingListAriaLabel: string | null;
  /**
   * Merged type label for the single "Type" chip (replaces the former separate "Type" and "Class"
   * columns). SIGs show `"SIG | {raw category}"` to expose the sub-type; every other class shows
   * only the behavioral-class label (e.g. "Working Groups", "Boards").
   */
  typeDisplay: string;
  /** Pre-computed tag severity for the join-mode chip (normalized: absent join_mode → invite_only). */
  joinModeSeverity: TagSeverity;
  /** Pre-computed tooltip text for the join-mode chip (normalized: absent join_mode → invite_only). */
  joinModeTooltip: string;
}

/**
 * A committee-table row decorated with template-friendly link state (mirrors the
 * `DecoratedPendingAction` precedent): the entity fields pass through untouched, and the
 * canonical view/edit router commands + `?project=` params are pre-computed once per input
 * change instead of per change-detection cycle (angular-reactive-data §3.5). `viewCommands` /
 * `editCommands` already contain the flat `/groups/:uid` fallback when the row carries no
 * `is_foundation`, so the template never branches (GH-1566).
 */
export interface CommitteeTableRowVm extends Committee {
  viewCommands: string[];
  editCommands: string[];
  /** Link for the associated-mailing-list Channels entry; `null` when the lists weren't enriched onto the row. */
  mailingListLink: CommitteeMailingListLink | null;
  /** `?project=` for the view/edit links — present only when the committee carries a `project_slug`. */
  linkQueryParams: { project: string } | null;
  /** Pre-computed tag severity for the join-mode chip. Avoids per-render method calls. */
  joinModeSeverity: TagSeverity;
  /** Pre-computed tooltip text for the join-mode chip; `undefined` when `join_mode` is absent. */
  joinModeTooltip: string | undefined;
  /**
   * Merged type label for the single "Type" chip. SIGs show `"SIG | {raw category}"`;
   * every other class shows the behavioral-class label (e.g. "Working Groups", "Boards").
   */
  typeDisplay: string;
  /** The role column's text (`getViewerGroupRoleLabel`); empty when the viewer has none. */
  roleLabel: string;
  /**
   * True when the viewing user is a member of this committee. Derived from `myCommitteeUids` in
   * the table component so the template can render the membership badge without a method call.
   * Used in the Project/Foundation lens where `my_role` is not available on the row.
   */
  isMember: boolean;
  /** True while a leave request for this committee is in flight or awaiting index propagation, so the row's Leave button can be disabled without a method call. */
  isLeaving: boolean;
}

/**
 * Data required to create a new committee
 * @description Input payload for committee creation API
 */
export interface CommitteeCreateData {
  /** Committee name (required) */
  name: string;
  /** Committee category (required) */
  category: string;
  /** Optional committee description */
  description?: string;
  /** Parent committee UID for hierarchical structure; `null` for a top-level group */
  parent_uid?: string | null;
  /** Require business email for membership */
  business_email_required?: boolean;
  /** Enable voting functionality */
  enable_voting?: boolean;
  /** Enable audit logging */
  is_audit_enabled?: boolean;
  /** Make committee publicly visible */
  public?: boolean;
  /** Display name override */
  display_name?: string;
  /** Enable SSO group integration */
  sso_group_enabled?: boolean;
  /** SSO group name for membership sync */
  sso_group_name?: string;
  /** Committee website URL */
  website?: string | null;
  /** Repository URL of the group */
  repository?: string | null;
  /** Chat channel URL of the group */
  chat_channel?: string | null;
  /** Associated project UID */
  project_uid?: string;
  /** How users can join this group */
  join_mode?: JoinMode;
  /** Member profile visibility setting */
  member_visibility?: CommitteeMemberVisibility;
  /** Whether to show meeting attendees by default */
  show_meeting_attendees?: boolean;
  /** Whether the group's members can view the foundation's Social Listening */
  members_can_view_social_listening?: boolean;
}

/** Create request body: the create data plus the calendar visibility the app sends with it. */
export interface CommitteeCreateRequest extends CommitteeCreateData {
  calendar?: { public: boolean };
}

/**
 * Data for updating existing committee
 * @description Partial update payload allowing any field from create data to be modified
 */
export interface CommitteeUpdateData extends Partial<Omit<CommitteeCreateData, 'parent_uid'>> {
  /** Re-parent the committee, or `null` to detach it from its parent */
  parent_uid?: string | null;
  /** Update or clear mailing list email */
  mailing_list?: string | null;
  /** Update or clear chat channel */
  chat_channel?: string | null;
  /** Update the list of users with manage (write) access */
  writers?: CommitteeUser[];
  /** Update the list of users with review (audit) access */
  auditors?: CommitteeUser[];
  /**
   * Set or clear the committee charter. Write-only — the read shape is {@link CommitteeCharter}.
   * `{ url: '' }` is a legal, meaningful payload (removes the charter), not an omit-this-field
   * placeholder.
   */
  charter?: { url: string };
}

/**
 * Feature toggle shown on the committee settings step and tab
 * @description Entry shape of `COMMITTEE_SETTINGS_FEATURES`; `key` is the form control name
 */
export interface CommitteeSettingsFeature {
  key: string;
  icon: string;
  title: string;
  description: string;
  note?: string;
  recommended?: boolean;
  color: string;
  /** Group categories the toggle is shown for; omitted means every category. */
  categories?: readonly string[];
}

/**
 * Committee settings update data
 * @description Specific settings that can be updated independently
 */
export interface CommitteeSettingsData {
  /** Update business email requirement */
  business_email_required?: boolean;
  /** Update audit logging setting */
  is_audit_enabled?: boolean;
  /** Update member profile visibility setting */
  member_visibility?: CommitteeMemberVisibility;
  /** Update show meeting attendees setting */
  show_meeting_attendees?: boolean;
  /** Update whether the group's members can view the foundation's Social Listening */
  members_can_view_social_listening?: boolean;
  /**
   * Update or clear the Slack incoming webhook URL (must match `hooks.slack.com/services/...`).
   * Lives on the settings sub-resource, not the base committee object, per LFXV2-3094 — the
   * webhook is deliberately kept off the base resource so it isn't visible to every committee
   * viewer. Write-only — never echoed back on any read; see {@link Committee.has_slack_webhook}.
   */
  chat_webhook_url?: string | null;
  /**
   * Whether a Slack incoming webhook is configured — computed server-side by upstream
   * (`chat_webhook_url` set to a non-empty value), never the raw URL itself. Read-only: only ever
   * present on a `GET`/`PUT .../settings` response, never accepted on a write. See
   * {@link Committee.has_slack_webhook}, which is sourced from this field.
   */
  has_chat_webhook?: boolean;
  /** Update the list of users with manage (write) access */
  writers?: CommitteeUser[];
  /** Update the list of users with review (audit) access */
  auditors?: CommitteeUser[];
}

// ── Committee Dashboard Data Types ──────────────────────────────────────────
// These interfaces describe data shapes for per-group-type dashboard cards.
// Fields reflect the current mock data; will align to real API shapes when
// the corresponding V2 endpoints are available.

/** Status of an open vote */
export type CommitteeVoteStatus = 'open' | 'closed' | 'cancelled';

/**
 * Quick-filter chip keys for the committee Members tab; `'all'` is the default. `'atRisk'` is only
 * offered when the engagement rollup is available (LFXV2-1705, behind `wg-engagement-metrics`) —
 * it filters on the per-member engagement classification, not on roster fields.
 */
export type CommitteeMemberFilterChip = 'all' | 'voting' | 'observers' | 'chairs' | 'atRisk';

/** Tab selector for the committee Members card: 'all' shows members + pending invites; 'pending' shows invites only. */
export type CommitteeMemberTab = 'all' | 'pending';

/** A single chip entry in the committee Members quick-filter row. */
export interface CommitteeMemberFilterChipConfig {
  key: CommitteeMemberFilterChip;
  label: string;
  count: number;
}

/**
 * An open or recent vote in a governing board or oversight committee.
 */
export interface CommitteeVote {
  uid: string;
  title: string;
  status: CommitteeVoteStatus;
  /** ISO date string for when voting closes */
  deadline: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  total_eligible: number;
  created_by: string;
}

/** A single budget category line item */
export interface CommitteeBudgetCategory {
  name: string;
  allocated: number;
  spent: number;
}

/**
 * Budget summary for a governing board's fiscal year.
 */
export interface CommitteeBudgetSummary {
  fiscal_year: string;
  total_budget: number;
  spent: number;
  committed: number;
  remaining: number;
  categories: CommitteeBudgetCategory[];
}

/**
 * A passed/failed resolution from a governing or oversight committee.
 */
export interface CommitteeResolution {
  uid: string;
  title: string;
  /** ISO date string */
  date: string;
  result: string;
  votes_for: number;
  votes_against: number;
}

/** Activity type for collaboration-class groups */
export type CommitteeActivityType = 'pr_merged' | 'issue_opened' | 'release' | 'discussion' | 'comment' | 'review';

/**
 * A recent activity event shown in working-group / oversight-committee dashboards.
 */
export interface CommitteeActivity {
  uid: string;
  type: CommitteeActivityType;
  title: string;
  author: string;
  repo: string;
  /** ISO date string */
  timestamp: string;
  /** FontAwesome icon class e.g. "fa-light fa-code-pull-request" */
  icon: string;
  /** Tailwind text-color class e.g. "text-emerald-600" */
  color: string;
}

/**
 * A top contributor shown in working-group / oversight-committee dashboards.
 */
export interface CommitteeContributor {
  name: string;
  commits: number;
  prs: number;
  reviews: number;
  org: string;
}

/** Status of a working-group deliverable */
export type CommitteeDeliverableStatus = 'not-started' | 'in-progress' | 'completed' | 'blocked';

/**
 * A deliverable / milestone tracked by a working group.
 */
export interface CommitteeDeliverable {
  uid: string;
  title: string;
  status: CommitteeDeliverableStatus;
  /** Completion percentage 0–100 */
  progress: number;
  owner: string;
  /** ISO date string */
  due_date: string;
}

/**
 * A discussion thread in a special-interest-group dashboard.
 */
export interface CommitteeDiscussionThread {
  uid: string;
  title: string;
  author: string;
  replies: number;
  /** ISO date string of most recent reply */
  last_activity: string;
  tags: string[];
}

/** Format of a committee-hosted event */
export type CommitteeEventType = 'Webinar' | 'In-Person' | 'Virtual' | 'Hybrid';

/**
 * An upcoming event shown in a special-interest-group dashboard.
 */
export interface CommitteeEvent {
  uid: string;
  title: string;
  type: CommitteeEventType;
  /** ISO date string */
  date: string;
  speaker: string;
  attendees: number;
}

/** Status of an ambassador outreach campaign */
export type CommitteeCampaignStatus = 'active' | 'upcoming' | 'ended' | 'paused';

/**
 * An outreach campaign shown in an ambassador-program dashboard.
 */
export interface CommitteeOutreachCampaign {
  uid: string;
  title: string;
  status: CommitteeCampaignStatus;
  reach: number;
  conversions: number;
  conversion_rate: number;
  /** FontAwesome icon class */
  icon: string;
  /** Tailwind text-color class */
  color: string;
}

/**
 * Aggregate engagement metrics for an ambassador-program dashboard.
 */
export interface CommitteeEngagementMetrics {
  total_reach: number;
  new_members_30d: number;
  event_attendance: number;
  newsletter_open_rate: number;
  social_impressions: number;
  ambassador_count: number;
}

/** Type of a committee document entry */
export type CommitteeDocumentType = 'file' | 'link' | 'folder';

/**
 * Document types accepted by the JSON `POST /committees/:id/documents` create endpoint.
 * Files are uploaded via a separate multipart endpoint, not this one — keep this union
 * narrow so misuse (sending `type: 'file'` to the JSON endpoint) is caught at compile time.
 */
export type CreateCommitteeDocumentType = 'link' | 'folder';

/**
 * Mode discriminator for the shared document form dialog. A superset of
 * `CreateCommitteeDocumentType` because the file mode dispatches to the upload endpoint.
 */
export type DocumentFormMode = CreateCommitteeDocumentType | 'file';

/** Which resource type the shared document form dialog operates against. Drives service dispatch + copy. */
export type DocumentFormEntityType = 'committee' | 'project' | 'mailing_list';

/** What the update dialog does to a document: change its name, or change its folder. */
export type DocumentUpdateMode = 'rename' | 'move';

/** What a page hands the update dialog (through the dialog config's `data`) to rename or move one document. */
export interface DocumentUpdateDialogData {
  mode: DocumentUpdateMode;
  entityType: DocumentFormEntityType;
  /** UID of the committee or project the document belongs to. */
  entityId: string;
  documentUid: string;
  documentType: 'file' | 'link' | 'folder';
  /** The name it has now. */
  name: string;
  /** The folder it is in now, or null at the root. */
  parentUid: string | null;
  /** Every folder it could be moved into. */
  folders: { label: string; value: string }[];
}

/**
 * Upload status of a single file staged in the document form dialog's multi-file file-mode flow.
 * No `'success'` state — a successfully uploaded file is removed from the pending list entirely
 * rather than rendered with a terminal status.
 */
export type PendingDocumentFileStatus = 'pending' | 'uploading' | 'error';

/**
 * A file staged for upload in the document form dialog, tracked independently through parallel
 * upload. The editable display name is not modeled here — it lives in a per-item Angular
 * `FormGroup` on the component (this package has no Angular Forms dependency, and is consumed
 * by the Express BFF too).
 */
export interface PendingDocumentFile {
  /** Client-generated identifier — not a server UID, used for list tracking before upload. */
  id: string;
  /** The actual File object to be uploaded. */
  file: File;
  status: PendingDocumentFileStatus;
  /** Set when status is 'error' — surfaced inline under this file's row. */
  errorMessage?: string;
}

/**
 * A document or resource link associated with a committee.
 */
export interface CommitteeDocument {
  uid: string;
  type: CommitteeDocumentType;
  name: string;
  /** URL for links; download URL for files */
  url?: string;
  /** Optional description */
  description?: string;
  /** MIME type or file extension (files only) */
  mime_type?: string;
  /** File size in bytes (files only) */
  file_size?: number;
  /** ISO date string of creation */
  created_at?: string;
  /** ISO date string of last update */
  updated_at?: string;
  /** UID of the user who created the document */
  created_by?: string;
  uploaded_by?: string;
  /** Parent folder UID (for nested documents) */
  parent_uid?: string;
  /** Committee UID this document belongs to */
  committee_uid?: string;
}

/** Request body for creating a committee document */
export interface CreateCommitteeDocumentRequest {
  type: CreateCommitteeDocumentType;
  name: string;
  /** Required for type 'link' */
  url?: string;
  description?: string;
  /** Parent folder UID (to place a link inside a folder) */
  parent_uid?: string;
}

/**
 * Multipart upload payload for a committee file document.
 * The actual `File` is sent separately via FormData / raw body — this interface
 * captures the metadata sent alongside it.
 */
export interface UploadCommitteeDocumentRequest {
  /** Display name for the document (max 500 chars) */
  name: string;
  /** Original file name (max 500 chars) */
  file_name: string;
  /** MIME type of the uploaded file */
  content_type: string;
  /**
   * File size in bytes. **BFF-only** — used to validate the request body
   * length against the client-reported size. Not forwarded to upstream
   * (upstream `UploadCommitteeDocumentRequestBody` has no `file_size` field).
   */
  file_size: number;
  /** Optional description (max 2000 chars) */
  description?: string;
  /**
   * Optional folder UID to nest the file inside a committee folder.
   * When omitted, the file lands at the committee root.
   */
  folder_uid?: string;
}

/** Attachment enriched with meeting context for display. */
export interface MeetingAttachmentWithContext {
  attachment: MeetingAttachment;
  meetingTitle: string;
  meetingDate: string;
  meetingId: string;
}

/** Unified display item that covers both meeting attachments and standalone documents. */
export interface DocumentDisplayItem {
  uid: string;
  name: string;
  type: CommitteeDocumentType;
  url?: string;
  description?: string;
  addedBy?: string;
  date?: string;
  fileSize?: number;
  /** Source for filtering: 'meeting', 'link', 'folder', or 'file' */
  source: CommitteeDocumentType | 'meeting';
  /** Whether this is a standalone document (supports edit/delete) */
  isStandalone: boolean;
  /** Original meeting attachment data (for download) */
  meetingAttachment?: MeetingAttachmentWithContext;
  /** Original committee document data (for edit/delete) */
  committeeDocument?: CommitteeDocument;
  /** Parent folder UID (for hierarchy display) */
  parentUid?: string;
  /** Number of child links inside this folder */
  childCount?: number;
  /** Whether this item is a child inside a folder (indent in table) */
  isChild?: boolean;
}

/**
 * Source category for a committee document entry in the Documents tab.
 * @description Distinguishes between attachments, recordings, transcripts, and AI summaries.
 */
export type CommitteeDocumentSource = 'link' | 'file' | 'recording' | 'transcript' | 'summary';

/**
 * Unified document item for the committee Documents tab.
 * @description Represents attachments, recording files, transcripts, and AI summaries
 * in a single shape suitable for table display.
 */
export interface CommitteeDocumentItem {
  /** Unique key for table dataKey (combination of source + id) */
  id: string;
  /** Display name shown in the Name column */
  name: string;
  /** Source type for filtering and icon selection */
  source: CommitteeDocumentSource;
  /** Person who created/added the item (display name or null) */
  addedBy: string | null;
  /** ISO date string for the Date column */
  date: string;
  /** File size in bytes (null for links and summaries) */
  fileSize: number | null;
  /** Meeting title for the "From: ..." subtitle */
  meetingTitle: string;
  /** Meeting date for the "From: ..." subtitle */
  meetingDate: string;
  /** Meeting UID — needed for attachment download APIs on upcoming meetings */
  meetingId: string;
  /** Past meeting UID — needed for past meeting APIs (null for upcoming meetings) */
  pastMeetingId: string | null;

  /** For source='link': the external URL */
  linkUrl?: string;
  /** For source='file': the attachment UID for download API */
  attachmentUid?: string;
  /** For source='recording': play URL from RecordingFile */
  playUrl?: string;
  /** For source='recording'|'transcript': download URL from RecordingFile */
  downloadUrl?: string;
  /** For source='recording': share URL from the largest RecordingSession */
  shareUrl?: string;
  /** For source='summary': data needed to open SummaryModal */
  summaryData?: {
    uid: string;
    content: string;
    approved: boolean;
  };
}

export interface DocumentAction {
  icon: string;
  tooltip: string;
}

/** View mode for the committee meetings tab. */
export type ViewMode = 'list' | 'calendar';

/** Time filter for the committee meetings tab. */
export type TimeFilter = 'upcoming' | 'past';

/** Dialog step for the Add Member search-first flow. */
export type DialogMode = 'search' | 'configure';

/**
 * A user with manage/audit access to a committee (writer or auditor).
 * Mirrors the CommitteeUser type from the upstream committee service.
 */
export interface CommitteeUser {
  username: string;
  email: string;
  name: string;
  avatar?: string;
}

// ── Committee Dialog Data/Result Interfaces ────────────────────────────────

export interface JoinApplicationDialogData {
  committeeName: string;
}

export interface JoinApplicationDialogResult {
  message: string | undefined;
}

export interface MailingListPickerDialogData {
  mailingLists: GroupsIOMailingList[];
  associatedUids: Set<string>;
  projectUid: string;
}

export interface MailingListPickerDialogResult {
  selectedUids: Set<string>;
  /**
   * Chosen sync direction per mailing list uid (#4026), keyed for every list in the dialog's
   * candidate set. Empty when the Mailing List Sync Settings feature flag is off (#4024) — the
   * caller should fall back to preserving each list's existing `sync_mode` in that case rather
   * than treating an empty map as "reset everything to manual".
   */
  syncModes: Map<string, MailingListSyncMode>;
  /**
   * Chosen committee voting-status filter per mailing list uid (#4026 criterion 3), keyed for every
   * list in the dialog's candidate set. Only meaningful for a list whose syncModes entry is
   * `auto_c_to_ml`; empty when the sync feature flag is off, same fallback contract as `syncModes`.
   */
  committeeFilters: Map<string, CommitteeMemberVotingStatus[]>;
  /**
   * Chosen committee role filter per mailing list uid (#4026 criterion 3), keyed for every list in
   * the dialog's candidate set. Only meaningful for a list whose syncModes entry is `auto_c_to_ml`;
   * empty when the sync feature flag is off, same fallback contract as `syncModes`.
   */
  committeeRoleFilters: Map<string, string[]>;
}

/**
 * Per-mailing-list sync-direction conflict state within MailingListPickerDialogComponent (#5786),
 * matching the backend's asymmetric CheckSyncModeConflict rule: a sibling running Mailing List →
 * Committee locks a list out of both auto directions, while a sibling running Committee → Mailing
 * List only locks out Mailing List → Committee (multiple Committee → Mailing List lists are
 * allowed per committee).
 */
export interface MailingListDirectionConflict {
  /** uid of the sibling list currently running Mailing List → Committee, if any. */
  mlToCUid: string | null;
  /** uid of a sibling list currently running Committee → Mailing List, if any. */
  cToMlUid: string | null;
}

export interface MailingListSyncPreviewDialogData {
  mailingListUid: string;
  mailingListName: string;
  committeeUid: string;
  /**
   * The mailing list's current `sync_mode`, used to decide whether the dialog needs to show a
   * direction selector — `manual`/unset has no direction of its own, an `auto_*` list always uses
   * its own configured direction and must not be prompted.
   */
  syncMode?: MailingListSyncMode;
}

export interface MailingListSyncPreviewDialogResult {
  applied: boolean;
  committeeChanged: boolean;
}

/**
 * An associated mailing list plus its per-row Settings-tab derived state, precomputed so the
 * template doesn't branch on `ml.writer`/`ml.sync_mode` or nest ternaries for button state/tooltips.
 */
export interface CommitteeAssociatedMailingListRow extends GroupsIOMailingList {
  removable: boolean;
  syncTooltip: string;
  removeTooltip: string;
}

export interface DescriptionDialogData {
  mode: 'view' | 'edit';
  description: string;
}

export interface CharterDialogData {
  /** Current charter URL, or `''` if never set / previously removed. */
  url: string;
}

export interface IcalSubscribeDialogData {
  feedUrl: string;
  name: string;
}

export interface EditChairsDialogData {
  members: { label: string; value: string }[];
  currentChairUids: string[];
  currentViceChairUids: string[];
}

export interface EditChairsDialogResult {
  chairUids: string[];
  viceChairUids: string[];
}

export type CommitteeTab = 'overview' | 'about' | 'members' | 'votes' | 'meetings' | 'surveys' | 'documents' | 'settings';

/** Label and Font Awesome icon of a tab on the redesigned group page. */
export interface GroupDetailTabDisplay {
  label: string;
  icon: string;
}

/** The group's own type as a badge in the redesigned group page header. */
export interface GroupDetailTypeBadge {
  label: string;
  icon: string;
  tone: UiTone;
}

/** One row of the Channels section in the redesigned group page's right column. */
export interface GroupDetailChannel {
  key: string;
  title: string;
  /** The address, shown under the title. */
  handle: string;
  /** Null when the address isn't a safe link. */
  href: string | null;
  icon: string;
  /** Mailing lists only: their visibility badge. */
  isPublic?: boolean;
  /** Brand fill for the icon tile; a white tile when absent. */
  tileClass?: string;
}

/** One metric row of the Engagement section in the redesigned group page's right column. */
export interface GroupDetailEngagementRow {
  key: 'attendance' | 'active' | 'at-risk';
  label: string;
  icon: string;
  /** Explains the metric in the label's tooltip. */
  tip: string;
  /** Null when there is no real value to show. */
  value: string | null;
  /** At Risk above 0 reads amber. */
  warn: boolean;
}

/** Configuration entry for a committee view tab. Visibility and badge are closures so each consumer can wire its own signals/state. */
export interface TabConfigEntry {
  key: CommitteeTab;
  label: string | (() => string);
  icon: string;
  visible: () => boolean;
  badge?: () => number | null;
}

/** Permission level for a committee member. */
export type CommitteePermissionLevel = 'manage' | 'review' | 'member';

/** A committee member's resolved roster permission, plus whether it was inherited rather than direct. */
export interface CommitteeMemberPermissionInfo {
  /** Resolved permission level shown on the roster. */
  level: CommitteePermissionLevel;
  /**
   * True when the member has no direct committee role and `level` comes from a project/foundation grant, or when the
   * formation team grant lifts a member who is not a direct writer to Manager.
   */
  inherited: boolean;
  /** Set when the inherited Manager level comes only from the formation team's global grant (#7742). */
  formationTeam?: boolean;
}

/**
 * Committee category info for card-based selection
 * @description Defines icons, descriptions, and colors for each committee category
 */
export interface CommitteeCategoryInfo {
  icon: string;
  description: string;
  examples: string;
  color: string;
}

/** Step of the Create Group composer. */
export type GroupComposerStepId = 'type' | 'basic' | 'settings' | 'members';

/** One step of the Create Group composer: rail label and icon, then the section title and description. */
export interface GroupComposerStep {
  id: GroupComposerStepId;
  label: string;
  icon: string;
  title: string;
  description: string;
}

/** Rail state of one composer step. */
export interface GroupComposerRailRow {
  step: GroupComposerStep;
  active: boolean;
  /** Visited and valid; never set on the active row. */
  complete: boolean;
  /** Visited but invalid; never set on the active row. */
  needsAttention: boolean;
  /** False while an earlier step is invalid. */
  reachable: boolean;
}

/** One tile of the composer's group type list, built from the committee category constants. */
export interface GroupTypeOption {
  value: string;
  label: string;
  description: string;
  examples: string;
  icon: string;
  checkedIcon: string;
  tone: UiChoiceboxIconTone;
}

/** Radio tile of the composer's Settings step (join mode, member visibility). */
export interface GroupComposerChoice<T extends string = string> {
  value: T;
  label: string;
  description: string;
  icon: string;
  checkedIcon: string;
  tone: UiChoiceboxIconTone;
}

/** Feature toggle row of the composer's Settings step, with its tile styled for the current state. */
export interface GroupFeatureRow {
  feature: CommitteeSettingsFeature;
  on: boolean;
  icon: string;
  tileClass: string;
}

/** Prefix icon and hint of a link field in the composer, from the platform its URL names. */
export interface GroupLinkHint {
  icon: string;
  hint: string;
}

/** Row of the Create Group composer's members list. */
export interface GroupMemberRow {
  member: StagedCommitteeMemberRequest;
  email: string;
  name: string;
  initials: string;
  subline: string;
  isSelf: boolean;
  /** What the group's settings still need from this member, such as a company. */
  missing: string[];
  /** Missing a name or a company, which only the member form can add. */
  needsDetails: boolean;
}

/** A Group settings drawer save: the changed fields plus a typed or removed Slack webhook. */
export interface GroupSettingsUpdate extends CommitteeUpdateData, Pick<CommitteeSettingsData, 'chat_webhook_url'> {}

/** One option of the group page's list toolbar switch, such as "Active" with its count. */
export interface GroupListToolbarView {
  value: string;
  label: string;
  /** Shown after the label; omit for none. */
  count?: number;
}

/** A filter of the redesigned group Members tab; `period` is the engagement window. */
export type GroupMemberFilterKey = 'role' | 'votingStatus' | 'organization' | 'period';

/** An applied filter shown as a removable chip under the group page's list toolbar. */
export interface GroupListFilterChip {
  key: string;
  /** Filter name with its colon, e.g. "Company:". */
  prefix: string;
  label: string;
}

/** Row of the redesigned group Members table, precomputed for the template. */
export interface GroupRosterRow extends Record<string, unknown> {
  uid: string;
  member: CommitteeMember;
  name: string;
  email: string;
  company: string;
  /** Null when the company has no website. */
  companyUrl: string | null;
  role: string;
  votingStatus: string;
  votingTone: UiTone;
  meetings: string;
  engagement: CommitteeEngagementClassification | null;
  engagementTone: UiTone;
  /** Tooltip of the engagement tag; empty for none. */
  engagementContext: string;
  permission: string;
  permissionTone: UiTone;
  /** Tooltip of the permission tag: the inherited-permission explanation, or empty for a direct role or a plain member (#7277). */
  permissionTooltip: string;
}

/** Row of the redesigned group Members tab's Pending invitations table, precomputed for the template. */
export interface GroupInviteRow extends Record<string, unknown> {
  uid: string;
  invite: CommitteeInvite;
  email: string;
  /** "Invited by …", or empty when the inviter isn't recorded. */
  invitedBy: string;
  expired: boolean;
  /** "Expires …", "Expired …" or "No expiration". */
  expiryText: string;
  createdAt: string;
}

/** A confirmation the redesigned group Members tab asks for before a member, invitation, application or import action. */
export interface GroupMemberConfirm {
  heading: string;
  message: string;
  confirmLabel: string;
  icon: string;
  danger: boolean;
  run: () => void;
}
