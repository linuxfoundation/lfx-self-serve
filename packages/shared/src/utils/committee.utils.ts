// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CommitteeMemberVisibility } from '../enums/committee.enum';
import { CommitteeMemberAppointedBy, CommitteeMemberRole, CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import type {
  Committee,
  CommitteeFoundationGroup,
  CommitteeUpdateData,
  CommitteeMailingListLink,
  CommitteeMemberPermissionInfo,
  CommitteePermissionLevel,
  CommitteeSsoGroupNameDisplay,
  GroupBehavioralClass,
  GroupChannel,
  GroupEditLink,
  GroupNameParts,
  GroupRosterRow,
  JoinMode,
  ParentCommitteeOption,
} from '../interfaces/committee.interface';
import type { GroupsEngagementStats } from '../interfaces/groups-engagement-stats.interface';
import type { User } from '../interfaces/auth.interface';
import type {
  CommitteeMember,
  CommitteeMemberSort,
  CommitteeMemberSortField,
  CommitteeTableRow,
  CreateCommitteeMemberRequest,
  StagedCommitteeMemberRequest,
  StagedMemberBatch,
} from '../interfaces/member.interface';
import type { UiToastConfig } from '../interfaces/uikit.interface';
import type { CommitteeMemberEngagementRowView } from '../interfaces/committee-engagement.interface';
import type { BadgeSeverity, TagSeverity } from '../interfaces/components.interface';
import type { PersonaType } from '../interfaces/persona.interface';
import type { StatCardItem } from '../interfaces/stat-card.interface';
import {
  CATEGORY_BEHAVIORAL_CLASS,
  COMMITTEE_CATEGORIES,
  COMMITTEE_FORMATION_TEAM_PERMISSION_TOOLTIP,
  COMMITTEE_INHERITED_PERMISSION_TOOLTIP,
  COMMITTEE_SETTINGS_FEATURES,
  FILTERED_COMMITTEE_CATEGORIES,
  FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL,
  GROUP_PERMISSION_TONE,
  GROUP_SETTINGS_GENERAL_KEYS,
  GROUP_SETTINGS_LINK_KEYS,
  GROUPS_ENGAGEMENT_ICON_CLASS,
  MEMBER_FORM_VOTING_STATUSES,
  NO_VOTING_STATUS_LABEL,
  OTHER_GROUPS_LABEL,
  SSO_GROUP_NAME_PENDING_LABEL,
} from '../constants/committees.constants';
import { GROUP_ENGAGEMENT_TONE } from '../constants/committee-engagement.constants';
import { SOCIAL_LISTENING_GROUP_CATEGORIES } from '../constants/social-listening.constants';
import { formatRelativeTime } from './date-time.utils';
import { getMailingListCommands } from './mailing-list.utils';
import { getEntityCommands } from './entity-route.utils';
import { composeFullName } from './identity.utils';
import { slugify } from './string.utils';
import { isMailtoSafeEmail } from './email.utils';
import { normalizeToUrl, toAppUrl } from './url.utils';
import { committeeCompanyRequirementMet, getCommitteeCompanyName, isNoCompanyOrganization } from './invitation.utils';

/**
 * Determine the behavioral class for a given committee category.
 * Falls back to partial string matching if exact match not found.
 */
export function getGroupBehavioralClass(category: string | undefined): GroupBehavioralClass {
  if (!category) return 'other';

  // Exact match first
  if (CATEGORY_BEHAVIORAL_CLASS[category]) {
    return CATEGORY_BEHAVIORAL_CLASS[category];
  }

  // Partial match fallback (handles custom/variant PCC categories)
  const lower = category.toLowerCase();

  // Governing board
  if (lower.includes('board') || lower.includes('government')) {
    return 'governing-board';
  }

  // Oversight committee
  if (
    lower === 'tsc' ||
    lower === 'toc' ||
    lower === 'tac' ||
    lower.includes('technical steering') ||
    lower.includes('technical advisory') ||
    lower.includes('technical oversight') ||
    lower.includes('legal') ||
    lower.includes('finance') ||
    lower.includes('code of conduct') ||
    lower.includes('product security')
  ) {
    return 'oversight-committee';
  }

  // Working group
  if (lower.includes('working group') || lower.includes('expert') || lower.includes('maintainer') || lower.includes('committer')) {
    return 'working-group';
  }

  // Special interest group (includes marketing outreach)
  if (lower.includes('special interest') || /\bsig\b/.test(lower) || lower.includes('technical mailing') || lower.includes('marketing')) {
    return 'special-interest-group';
  }

  // Ambassador program
  if (lower.includes('ambassador')) {
    return 'ambassador-program';
  }

  return 'other';
}

/**
 * Builds the canonical Angular router commands for a group's view or edit page, prefixing the
 * path with the GROUP's own project tier (`is_foundation`) rather than the viewer's transient
 * active lens: foundation-owned groups live under `/foundation/groups/{uid}`, all other
 * projects under `/project/groups/{uid}`. Returns null when `is_foundation` is absent
 * (unenriched payload) so callers can fall back to the flat `/groups/{uid}` path handled by
 * `lensRedirectGuard`. Pass `leaf: 'edit'` for the edit route.
 *
 * Thin committee-shaped wrapper over {@link getEntityCommands} — the tier/edit/fallback contract
 * lives there alone so the two can never drift (this copy once diverged on null-tier handling);
 * its spec covers the `groups` segment, so no duplicate route-building tests live here.
 */
export function getGroupCommands(committee: Pick<Committee, 'uid' | 'is_foundation'>, leaf?: 'edit'): string[] | null {
  return getEntityCommands('groups', committee.uid, committee.is_foundation, leaf);
}

/**
 * Link target for a group's associated mailing list(s). One list links straight to its detail page;
 * several link to the group's page, where they are all listed. `null` when no lists were enriched
 * onto the committee (e.g. only the `has_mailing_list` flag is known), so callers fall back to text.
 */
export function getCommitteeMailingListLink(
  committee: Pick<Committee, 'uid' | 'is_foundation' | 'project_slug' | 'mailing_lists'>
): CommitteeMailingListLink | null {
  const lists = committee.mailing_lists ?? [];
  if (lists.length === 0) {
    return null;
  }

  const queryParams = committee.project_slug ? { project: committee.project_slug } : null;
  if (lists.length === 1) {
    // A group's lists belong to the group's project, and the list index never emits `is_foundation`, so use the committee's tier.
    const [list] = lists;
    return {
      commands: getMailingListCommands({ uid: list.uid, is_foundation: committee.is_foundation }),
      queryParams,
      target: 'list',
      label: list.title || list.group_name || null,
    };
  }

  return { commands: getGroupCommands(committee) ?? ['/groups', committee.uid], queryParams, target: 'group', label: `${lists.length} mailing lists` };
}

/**
 * A group's channels for its card: the mailing list, then the chat channel, each only when it exists.
 * Slack and Discord are told apart by the chat URL's host; an invalid chat URL shows no button.
 */
export function getGroupChannels(
  committee: Pick<Committee, 'uid' | 'is_foundation' | 'project_slug' | 'mailing_lists' | 'mailing_list' | 'chat_channel'>
): GroupChannel[] {
  const channels: GroupChannel[] = [];
  const trimmed = committee.mailing_list?.trim();
  const address = isMailtoSafeEmail(trimmed) ? trimmed : null;
  const link = address ? null : getCommitteeMailingListLink(committee);
  if (address) {
    channels.push(mailingListChannel(address, `mailto:${address}`, null));
  } else if (link) {
    channels.push(mailingListChannel(link.label || 'Mailing list', toAppUrl(link.commands, link.queryParams ?? undefined), link));
  }

  const chatUrl = committee.chat_channel ? normalizeToUrl(committee.chat_channel) : null;
  if (chatUrl) {
    const host = new URL(chatUrl).hostname;
    if (host === 'slack.com' || host.endsWith('.slack.com')) {
      channels.push({
        kind: 'slack',
        icon: 'fa-brands fa-slack',
        tooltip: 'Slack',
        ariaLabel: 'Slack (opens in new tab)',
        href: chatUrl,
        newTab: true,
        link: null,
      });
    } else if (/(^|\.)discord(app)?\.(com|gg)$/.test(host)) {
      channels.push({
        kind: 'discord',
        icon: 'fa-brands fa-discord',
        tooltip: 'Discord',
        ariaLabel: 'Discord (opens in new tab)',
        href: chatUrl,
        newTab: true,
        link: null,
      });
    } else {
      channels.push({
        kind: 'chat',
        icon: 'fa-light fa-comments',
        tooltip: 'Chat',
        ariaLabel: 'Chat (opens in new tab)',
        href: chatUrl,
        newTab: true,
        link: null,
      });
    }
  }
  return channels;
}

function mailingListChannel(name: string, href: string, link: CommitteeMailingListLink | null): GroupChannel {
  return { kind: 'mailing-list', icon: 'fa-light fa-envelope', tooltip: name, ariaLabel: `Mailing list: ${name}`, href, newTab: false, link };
}

/**
 * True when a `/groups/:id` (or lens-prefixed) route param names this committee — either by UID
 * or by vanity `sso_group_name` slug (case-insensitive). Authenticated vanity URLs keep the slug
 * in the route while the loaded payload carries the UID (GH-2072).
 */
export function committeeRouteIdMatches(
  routeId: string | null | undefined,
  committee: (Pick<Committee, 'uid'> & { sso_group_name?: string | null }) | null | undefined
): boolean {
  if (!routeId || !committee?.uid) {
    return false;
  }
  if (committee.uid === routeId) {
    return true;
  }
  const slug = committee.sso_group_name;
  return !!slug && slug.toLowerCase() === routeId.toLowerCase();
}

/**
 * Resolves the read-only SSO group name line for a group's settings. The committee service
 * generates `sso_group_name` whenever a group is public or SSO-enabled, so the line shows for
 * either toggle (PCC parity) and is hidden when both are off. A missing or blank name returns
 * the pending placeholder instead of an empty value.
 */
export function resolveSsoGroupNameDisplay(
  toggles: { public?: boolean | null; sso_group_enabled?: boolean | null },
  ssoGroupName: string | null | undefined
): CommitteeSsoGroupNameDisplay | null {
  if (!toggles.public && !toggles.sso_group_enabled) {
    return null;
  }
  const value = ssoGroupName?.trim();
  return value ? { value, pending: false } : { value: SSO_GROUP_NAME_PENDING_LABEL, pending: true };
}

/**
 * Build the query params used when navigating to create a vote or survey for a committee.
 * Always includes `committee_uid`; includes `project` only when the committee carries a project slug.
 */
export function buildCommitteeCreateQueryParams(committee: Committee): Record<string, string> {
  const params: Record<string, string> = { committee_uid: committee.uid };
  if (committee.project_slug) {
    params['project'] = committee.project_slug;
  }
  return params;
}

/** Categories a persona may pick when creating a group; Maintainers get the restricted set. */
export function getSelectableCommitteeCategories(persona: PersonaType): { label: string; value: string }[] {
  return persona === 'maintainer' ? FILTERED_COMMITTEE_CATEGORIES : COMMITTEE_CATEGORIES;
}

/**
 * Type options for editing an existing group: the persona's selectable categories, plus the group's
 * current category when it falls outside that set (e.g. a Maintainer viewing a TOC) so the select
 * never renders blank for a value the group already holds.
 */
export function getEditableCommitteeCategories(persona: PersonaType, currentCategory: string | null | undefined): { label: string; value: string }[] {
  const options = getSelectableCommitteeCategories(persona);
  return currentCategory && !options.some((option) => option.value === currentCategory)
    ? [{ label: currentCategory, value: currentCategory }, ...options]
    : options;
}

/**
 * Parent-group select options: the "No Parent" choice, then every top-level committee except
 * `excludeUid` (a group can't be its own parent). Shared by the edit wizard's Basic Info step and
 * the settings tab's General card so the eligibility rule can't drift between them.
 */
export function buildParentCommitteeOptions(committees: Committee[], excludeUid: string | null | undefined, groupLabel: string): ParentCommitteeOption[] {
  return [
    { label: `No Parent ${groupLabel}`, value: null },
    ...committees
      .filter((committee) => !committee.parent_uid && committee.uid !== excludeUid)
      .map((committee) => ({ label: committee.name, value: committee.uid })),
  ];
}

/** Edit-wizard link for a group — the same tier-aware route the groups table uses, with the flat `/groups/:uid/edit` fallback for unenriched payloads. */
export function getGroupEditLink(committee: Pick<Committee, 'uid' | 'is_foundation' | 'project_slug'>): GroupEditLink {
  const queryParams: Record<string, string> = {};
  if (committee.project_slug) {
    queryParams['project'] = committee.project_slug;
  }
  return { commands: getGroupCommands(committee, 'edit') ?? ['/groups', committee.uid, 'edit'], queryParams };
}

// ── Per-type query helpers ──────────────────────────────────────────────────

/** True for governing-board type */
export function isGoverningBoard(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'governing-board';
}

/** True for oversight-committee type */
export function isOversightCommittee(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'oversight-committee';
}

/** True for working-group type */
export function isWorkingGroup(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'working-group';
}

/** True for special-interest-group type */
export function isSpecialInterestGroup(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'special-interest-group';
}

/** True for ambassador-program type */
export function isAmbassadorProgram(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'ambassador-program';
}

/** True for other (catch-all) type */
export function isOtherClass(category: string | undefined): boolean {
  return getGroupBehavioralClass(category) === 'other';
}

// ── Backward-compatible aggregate helpers ───────────────────────────────────

/**
 * Check if a category shows governance-style dashboard cards (votes, budgets, resolutions).
 * True for: governing-board and oversight-committee.
 */
export function isGovernanceClass(category: string | undefined): boolean {
  const cls = getGroupBehavioralClass(category);
  return cls === 'governing-board' || cls === 'oversight-committee';
}

/**
 * Check if a category shows collaboration-style dashboard cards (activity, contributors).
 * True for: working-group, special-interest-group, oversight-committee, ambassador-program, and other.
 */
export function isCollaborationClass(category: string | undefined): boolean {
  const cls = getGroupBehavioralClass(category);
  return cls === 'working-group' || cls === 'special-interest-group' || cls === 'oversight-committee' || cls === 'ambassador-program' || cls === 'other';
}

// ── Member permission resolution (LFXV2-2059) ───────────────────────────────

/**
 * Match a member to a writer/auditor entry. Prefers the Auth0 username (the stable identity the
 * permission lists key on, e.g. `auth0|jdoe`) and falls back to a case-insensitive email match for
 * members or entries without a resolved username.
 */
export function matchesCommitteeUser(member: Pick<CommitteeMember, 'username' | 'email'>, candidate: { username?: string; email?: string }): boolean {
  const memberEmail = member.email?.toLowerCase();
  return (!!member.username && candidate.username === member.username) || (!!memberEmail && candidate.email?.toLowerCase() === memberEmail);
}

/**
 * Resolve a member's roster permission for the given committee.
 *
 * Committee-scoped grants (`writers` / `auditors`) take precedence; when the member holds no
 * committee-scoped role, falls back to grants inherited from the project/foundation ancestry
 * (`inherited_writers` / `inherited_auditors`) so a foundation-level "Manager" user is shown as
 * Manager rather than a plain member (LFXV2-2059). Manager outranks Reviewer at every level.
 *
 * `inherited` is true only when the member has no direct committee role but matches an inherited
 * grant — it drives the "(inherited)" label suffix. A formation team member who is not a direct writer is
 * an inherited Manager whatever direct Reviewer role they hold.
 */
export function resolveCommitteeMemberPermission(committee: Committee | null | undefined, member: CommitteeMember): CommitteeMemberPermissionInfo {
  if (!committee) return { level: 'member', inherited: false };

  const matches = (candidate: { username?: string; email?: string }): boolean => matchesCommitteeUser(member, candidate);
  const hasDirectRole = !!committee.writers?.some(matches) || !!committee.auditors?.some(matches);

  // The formation team's global grant is in no writer list, so the BFF marks it on the member (#7742).
  if (member.inherited_manager && !committee.writers?.some(matches)) {
    return { level: 'manage', inherited: true, ...(!committee.inherited_writers?.some(matches) && { formationTeam: true }) };
  }
  if (committee.writers?.some(matches) || committee.inherited_writers?.some(matches)) {
    return { level: 'manage', inherited: !hasDirectRole };
  }
  if (committee.auditors?.some(matches) || committee.inherited_auditors?.some(matches)) {
    return { level: 'review', inherited: !hasDirectRole };
  }
  return { level: 'member', inherited: false };
}

/**
 * Whether the current caller can manage this committee's members. Driven by the effective `writer`
 * flag, which the authorization model already derives from inherited project/foundation grants
 * (`committee#writer` ← `writer from project`), so a foundation-level manager resolves to true
 * without a separate inherited check (LFXV2-2059).
 */
export function canManageCommitteeMembers(committee: Committee | null | undefined): boolean {
  return !!committee?.writer;
}

/**
 * Whether the current caller may read this committee's member roster under its `member_visibility`
 * setting. Fail-closed: anything other than an explicit `basic_profile` is treated as hidden, so the
 * roster is then visible only to callers who manage (`writer`) or review (`auditor`) the committee.
 * Enforced server-side on the roster read routes and mirrored client-side to skip the fetch.
 */
export function canViewCommitteeRoster(committee: Committee | null | undefined): boolean {
  if (!committee) return false;
  return committee.member_visibility === CommitteeMemberVisibility.BASIC_PROFILE || !!committee.writer || committee.auditor === true;
}

/** Whether a member has an active "Voting Rep" status (excludes Alternate Voting Rep). */
export function isVotingRep(member: CommitteeMember): boolean {
  return member.voting?.status === CommitteeMemberVotingStatus.VOTING_REP;
}

/** Count of members with an active "Voting Rep" status (excludes Alternate Voting Rep). */
export function countVotingReps(members: CommitteeMember[]): number {
  return members.filter(isVotingRep).length;
}

/** Members table label for a roster permission; only Manager and Reviewer carry the "(inherited)" suffix. */
export function getCommitteeMemberPermissionLabel(permission: CommitteePermissionLevel, inherited = false): string {
  const suffix = inherited ? ' (inherited)' : '';
  if (permission === 'manage') return `Manager${suffix}`;
  if (permission === 'review') return `Reviewer${suffix}`;
  return 'Member';
}

/**
 * Members table tooltip for a roster permission (#7277): the inherited-permission explanation for an
 * inherited Manager or Reviewer, and `''` (no tooltip, so the tag stays unfocusable) for a direct role
 * or a plain member.
 */
export function getCommitteeMemberPermissionTooltip(info: CommitteeMemberPermissionInfo): string {
  if (info.formationTeam) return COMMITTEE_FORMATION_TEAM_PERMISSION_TOOLTIP;
  return info.inherited ? COMMITTEE_INHERITED_PERMISSION_TOOLTIP : '';
}

// ── Members table sorting (#6987) ───────────────────────────────────────────

/**
 * Sort the committee Members table rows by a column. Member rows are sorted among themselves and
 * pending-invite rows stay grouped after them, sorted within their group. Text compares
 * case-insensitively, rows with no value for the column always sort last whatever the direction,
 * and ties keep their incoming order. A `null` sort returns the rows unchanged.
 */
export function sortCommitteeTableRows(
  rows: CommitteeTableRow[],
  sort: CommitteeMemberSort | null,
  committee: Committee | null | undefined
): CommitteeTableRow[] {
  if (!sort) return rows;

  const direction = sort.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator('en', { sensitivity: 'base' });
  const sortGroup = (group: CommitteeTableRow[]): CommitteeTableRow[] =>
    group
      .map((row) => ({ row, value: getCommitteeTableRowSortValue(row, sort.field, committee) }))
      .sort((a, b) => {
        if (!a.value || !b.value) return Number(!a.value) - Number(!b.value);
        return collator.compare(a.value, b.value) * direction;
      })
      .map(({ row }) => row);

  return [...sortGroup(rows.filter((row) => row.rowType === 'member')), ...sortGroup(rows.filter((row) => row.rowType === 'invite'))];
}

/** The text a Members table row shows for a sortable column, or `''` when the cell is empty. */
function getCommitteeTableRowSortValue(row: CommitteeTableRow, field: CommitteeMemberSortField, committee: Committee | null | undefined): string {
  if (row.rowType === 'invite') {
    const invite = row.data;
    switch (field) {
      case 'email':
        return invite.invitee_email?.trim() ?? '';
      case 'organization':
        return invite.organization?.name?.trim() ?? '';
      case 'role':
        return invite.role && invite.role !== CommitteeMemberRole.NONE ? invite.role.trim() : '';
      default:
        return '';
    }
  }

  const member = row.data;
  switch (field) {
    case 'name':
      return composeFullName(member.first_name, member.last_name);
    case 'email':
      return member.email?.trim() ?? '';
    case 'organization':
      return getCommitteeCompanyName(member.organization).trim();
    case 'role':
      return member.role?.name && member.role.name !== CommitteeMemberRole.NONE ? member.role.name.trim() : '';
    case 'votingStatus':
      return member.voting?.status && member.voting.status !== CommitteeMemberVotingStatus.NONE ? member.voting.status.trim() : '';
    case 'permission': {
      const permission = resolveCommitteeMemberPermission(committee, member);
      return getCommitteeMemberPermissionLabel(permission.level, permission.inherited);
    }
  }
}

// ── Add myself (#6117) ──────────────────────────────────────────────────────

/**
 * Build the member request that adds the signed-in user to a group from their session profile.
 * Prefers the OIDC `given_name` / `family_name` claims and falls back to `first_name` / `last_name`.
 * Returns null when the user has no email, since a member cannot be added without one.
 */
export function buildSelfMemberRequest(
  user: Pick<User, 'email' | 'given_name' | 'family_name' | 'first_name' | 'last_name'> | null
): Pick<CreateCommitteeMemberRequest, 'email' | 'first_name' | 'last_name'> | null {
  const email = user?.email?.trim();
  if (!user || !email) return null;
  return {
    email,
    first_name: user.given_name?.trim() || user.first_name?.trim() || '',
    last_name: user.family_name?.trim() || user.last_name?.trim() || '',
  };
}

/**
 * Whether adding the signed-in user needs the Add with details form instead of a one-click add.
 * The member form requires names, plus company when a business email is required and role and
 * voting status when voting is enabled, so any of those routes the user to the prefilled form.
 */
export function selfMemberNeedsDetails(
  request: Pick<CreateCommitteeMemberRequest, 'first_name' | 'last_name'>,
  requirements: Pick<Committee, 'business_email_required' | 'enable_voting'>
): boolean {
  return !request.first_name?.trim() || !request.last_name?.trim() || !!requirements.business_email_required || !!requirements.enable_voting;
}

/**
 * Whether a member's seat comes from a company's membership. Where a group requires a company, the holder of such a seat
 * can't be recorded as having none (#7730). Mirrors committee-service and PCC.
 */
export function isMembershipSeat(member: Pick<CreateCommitteeMemberRequest, 'appointed_by'>): boolean {
  return member.appointed_by === CommitteeMemberAppointedBy.MEMBERSHIP_ENTITLEMENT;
}

/** Whether a staged member still needs a company: none given where one is required, or "No company" on a membership seat. */
export function isCommitteeMemberCompanyMissing(
  member: Pick<CreateCommitteeMemberRequest, 'organization' | 'appointed_by'>,
  requirements: Pick<Committee, 'business_email_required' | 'enable_voting'>
): boolean {
  if (!requirements.business_email_required && !requirements.enable_voting) {
    return false;
  }
  return !committeeCompanyRequirementMet(member.organization) || (isNoCompanyOrganization(member.organization) && isMembershipSeat(member));
}

/** Required group details still missing from a staged addition under the settings being saved. */
export function getMissingCommitteeMemberRequirements(
  member: Pick<CreateCommitteeMemberRequest, 'organization' | 'role' | 'voting' | 'appointed_by'>,
  requirements: Pick<Committee, 'business_email_required' | 'enable_voting'>
): string[] {
  const missing: string[] = [];
  if (isCommitteeMemberCompanyMissing(member, requirements)) {
    missing.push('company name and HTTPS website');
  }
  if (requirements.enable_voting) {
    if (!member.role?.name?.trim()) missing.push('role');
    if (!MEMBER_FORM_VOTING_STATUSES.some(({ value }) => value === member.voting?.status)) missing.push('voting status');
  }
  return missing;
}

/** What a member staged before the group exists still needs: a first and last name, then what the group requires. */
export function getMissingStagedMemberDetails(
  member: Pick<CreateCommitteeMemberRequest, 'first_name' | 'last_name' | 'organization' | 'role' | 'voting' | 'appointed_by'>,
  requirements: Pick<Committee, 'business_email_required' | 'enable_voting'>
): string[] {
  const names = member.first_name?.trim() && member.last_name?.trim() ? [] : ['first and last name'];
  return [...names, ...getMissingCommitteeMemberRequirements(member, requirements)];
}

/** Splits staged members into bulk-create batches: one notification choice and at most `size` rows each, staging fields removed. */
export function buildStagedMemberBatches(members: StagedCommitteeMemberRequest[], size: number): StagedMemberBatch[] {
  const batches: StagedMemberBatch[] = [];
  for (const skipNotification of [false, true]) {
    const rows = members
      .filter((member) => !!member.createOptions?.skipNotification === skipNotification)
      .map((member) => {
        const request: StagedCommitteeMemberRequest = { ...member };
        delete request.createOptions;
        delete request.isSelfAddition;
        delete request.importSource;
        delete request.pendingInviteUids;
        return request as CreateCommitteeMemberRequest;
      });
    for (let start = 0; start < rows.length; start += size) {
      batches.push({ skipNotification, rows: rows.slice(start, start + size) });
    }
  }
  return batches;
}

/** Toast after a group is created: a warning naming what failed, otherwise how many members were added. */
export function getGroupCreatedToast(name: string, total: number, linked: boolean, failed: number, linkStale = false): UiToastConfig {
  const plural = (count: number): string => `${count} member${count === 1 ? '' : 's'}`;
  const problems = [
    ...(linked
      ? []
      : [
          linkStale
            ? 'the mailing list changed after it was picked, so it wasn’t linked — link it again from the group settings'
            : 'the mailing list couldn’t be linked',
        ]),
    ...(failed ? [`${plural(failed)} couldn’t be added`] : []),
  ];
  if (problems.length) {
    return { variant: 'warning', message: 'Group created with problems', description: `“${name}” · ${problems.join(' · ')}` };
  }
  const added = total - failed;
  return { variant: 'dark', message: 'Group created', description: `“${name}” · ${added ? `${plural(added)} added` : 'no members yet'}` };
}

// ── My Groups card grid (LFXV2-1715) ────────────────────────────────────────

/**
 * Maps a caller's committee role to the badge severity used on the My Groups card grid. Extracted
 * from `MyGroupsCardGridComponent` (no Angular component-test runner exists in this repo — see
 * `apps/lfx-one/vitest.config.ts`) so the 4-branch mapping is unit-tested here instead.
 */
export function resolveGroupsCardRoleSeverity(role: CommitteeMemberRole | 'Member' | undefined): BadgeSeverity {
  switch (role) {
    case CommitteeMemberRole.CHAIR:
      return 'info';
    case CommitteeMemberRole.VICE_CHAIR:
      return 'success';
    case CommitteeMemberRole.LF_STAFF:
      return 'contrast';
    default:
      return 'secondary';
  }
}

/**
 * Maps a committee member role to a Tailwind `bgColor`/`color` pair for the inline role chip —
 * styled the same way as the behavioral-class chip (rounded-full pill with coloured background).
 *
 * Returns `null` when the role is absent, `'None'`, or an empty string so the template can use
 * `@if (committee.roleChip)` to hide the chip cleanly.
 */
export function resolveRoleChip(role: CommitteeMemberRole | 'Member' | null | undefined): { bgColor: string; color: string } | null {
  if (!role || role === CommitteeMemberRole.NONE) return null;
  switch (role) {
    case CommitteeMemberRole.CHAIR:
      return { bgColor: 'bg-purple-100', color: 'text-purple-700' };
    case CommitteeMemberRole.VICE_CHAIR:
      return { bgColor: 'bg-indigo-100', color: 'text-indigo-700' };
    case CommitteeMemberRole.LF_STAFF:
      return { bgColor: 'bg-sky-100', color: 'text-sky-700' };
    case CommitteeMemberRole.DIRECTOR:
    case CommitteeMemberRole.TAC_TOC_REPRESENTATIVE:
      return { bgColor: 'bg-blue-100', color: 'text-blue-700' };
    case CommitteeMemberRole.LEAD:
      return { bgColor: 'bg-teal-100', color: 'text-teal-700' };
    case CommitteeMemberRole.SECRETARY:
    case CommitteeMemberRole.TREASURER:
      return { bgColor: 'bg-amber-100', color: 'text-amber-700' };
    case CommitteeMemberRole.DEVELOPER_SEAT:
      return { bgColor: 'bg-cyan-100', color: 'text-cyan-700' };
    default:
      // 'Member' and any unrecognised value
      return { bgColor: 'bg-gray-100', color: 'text-gray-600' };
  }
}

/**
 * Computes the merged "Type" display label for a committee row/card chip — collapses the former
 * separate "Type" (raw category) and "Class" (behavioral class) columns into one:
 *   - SIGs: `"SIG | {raw category}"` to expose the sub-type (e.g. "SIG | Marketing Mailing List")
 *   - All others: behavioral-class label only (e.g. "Working Groups", "Boards", "Oversight")
 *
 * Shared by both `CommitteeTableComponent` and `MyGroupsCardGridComponent`.
 */
export function resolveTypeDisplay(committee: { behavioralClass?: string; category?: string; classDisplay?: { label?: string } }): string {
  if (committee.behavioralClass === 'special-interest-group' && committee.category) {
    return `SIG | ${committee.category}`;
  }
  return committee.classDisplay?.label ?? 'Other';
}

/**
 * Maps a group's `join_mode` to a tag severity so joinability is scannable at a glance.
 * Shared by both `CommitteeTableComponent` and `MyGroupsCardGridComponent` — extracted here
 * so the two views can't drift and so the 4-branch mapping is unit-tested in this package.
 */
export function resolveJoinModeSeverity(mode?: JoinMode): TagSeverity {
  switch (mode) {
    case 'open':
      return 'success';
    case 'application':
      return 'info';
    case 'invite_only':
      return 'warn';
    default:
      return 'secondary';
  }
}

// ── All Groups foundation-grouping (LFXV2-1715) ─────────────────────────────

/**
 * Groups an already-filtered All Groups list by resolved label, keyed by `project_uid` when a
 * committee is "named" — both `project_name` **and** `project_uid` resolved (a falsy `project_uid`
 * alongside a populated `project_name` is treated as degraded, not named, so it can't silently key on
 * an empty string and collapse into whichever other committee got there first) — so two genuinely
 * distinct sub-projects that happen to share a display name still render as two buckets (disambiguated
 * by testid slug), never silently merged. A degraded committee (no usable `project_name`/`project_uid`
 * pair) is keyed by its resolved label text instead, whether that label is its own `project_name`,
 * `foundation_name`, or a fallback constant. It merges into an existing named bucket only when the
 * label unambiguously belongs to exactly one named project (e.g. a project literally named "CNCF" and
 * a committee that degrades to `foundation_name: 'CNCF'`); if two distinct named projects share that
 * label, which one the committee "really" belongs to can't be determined, so it falls back to its own
 * label-keyed bucket instead of merging into an arbitrary one.
 *
 * The two source values share one string namespace — a `project_uid` and a resolved label are both
 * arbitrary strings, so a degraded committee's label could otherwise be byte-identical to some other
 * committee's `project_uid` and silently merge into that unrelated bucket. `uidKey`/`labelKey` prefix
 * each domain (`uid:…` / `label:…`) so the two can never collide; `.key` is an internal identifier
 * (expansion-state map key, `@for` track identity) that no caller parses, so the prefix is invisible
 * outside this function.
 *
 * Pure and side-effect-free: callers gate whether grouping applies at all (e.g. only in foundation
 * scope) and decide the input list (e.g. already search/filter-narrowed).
 */
export function groupCommitteesByFoundation(committees: Committee[]): CommitteeFoundationGroup[] {
  const uidKey = (uid: string): string => `uid:${uid}`;
  const labelKey = (label: string): string => `label:${label}`;

  const buckets = new Map<string, CommitteeFoundationGroup>();
  const namedKeysByLabel = new Map<string, Set<string>>();

  const addTo = (key: string, label: string, committee: Committee): void => {
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { key, label, testIdSlug: '', isFoundationLevel: false, committees: [] };
      buckets.set(key, bucket);
    }
    bucket.isFoundationLevel = bucket.isFoundationLevel || !!committee.is_foundation;
    bucket.committees.push(committee);
  };

  // A committee only counts as "named" when both project_name and project_uid resolved — a falsy
  // project_uid (upstream enrichment can leave it '' alongside a populated passthrough project_name,
  // the same failure mode the truthiness guards in committee-dashboard.component.ts already defend
  // against for this field) would otherwise key on the empty string, silently collapsing unrelated
  // committees into one bucket.
  const isNamed = (committee: Committee): committee is Committee & { project_name: string; project_uid: string } =>
    !!committee.project_name && !!committee.project_uid;

  // First pass: named projects get their own project_uid-keyed bucket. Track every distinct named
  // key seen under each label, so a degraded committee (second pass) only merges into a named bucket
  // when the label unambiguously identifies exactly one of them.
  for (const committee of committees) {
    if (!isNamed(committee)) continue;
    addTo(uidKey(committee.project_uid), committee.project_name, committee);
    const keys = namedKeysByLabel.get(committee.project_name) ?? new Set<string>();
    keys.add(committee.project_uid);
    namedKeysByLabel.set(committee.project_name, keys);
  }

  // Second pass: degraded committees (no project_name, or a project_name with no usable project_uid)
  // resolve to foundation_name or a fallback constant, merging into the unique named bucket sharing
  // that label when there is exactly one; otherwise every committee that degrades to the same text
  // shares one label-keyed bucket.
  for (const committee of committees) {
    if (isNamed(committee)) continue;
    const label = committee.project_name || committee.foundation_name || (committee.is_foundation ? FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL : OTHER_GROUPS_LABEL);
    const namedKeys = namedKeysByLabel.get(label);
    const key = namedKeys?.size === 1 ? uidKey([...namedKeys][0]) : labelKey(label);
    addTo(key, label, committee);
  }

  // Assign testid slugs in a key-ordered pass — deterministic and locale-independent (`compareCodeUnits`,
  // not `localeCompare`) — decoupled entirely from display order below. Two *different* labels can
  // collide on the same base slug (e.g. "CNCF" and "CNCF®" both slugify to "cncf"), so numbering by
  // display-sort position would route the '-2' suffix through a locale-aware label comparison; a
  // server/client ICU collation difference could then flip which bucket gets which testid between the
  // SSR HTML and the hydrated DOM. Keys are already unique, and this ordering depends only on them —
  // never on the labels or the display sort below.
  // Track slugs actually emitted (not per-base-slug occurrence counts) — a naive counter can still
  // collide when one bucket's base slug matches another's already-disambiguated suffix, e.g. labels
  // "Alpha Project", "Alpha Project", "Alpha Project 2" would otherwise emit alpha-project,
  // alpha-project-2, alpha-project-2 (duplicate). Walking candidates until one is free is unique by
  // construction regardless of input.
  const slugByKey = new Map<string, string>();
  const usedSlugs = new Set<string>();
  for (const bucket of [...buckets.values()].sort((a, b) => compareCodeUnits(a.key, b.key))) {
    const baseSlug = slugify(bucket.label) || 'group';
    let candidate = baseSlug;
    let suffix = 1;
    while (usedSlugs.has(candidate)) {
      suffix += 1;
      candidate = `${baseSlug}-${suffix}`;
    }
    usedSlugs.add(candidate);
    slugByKey.set(bucket.key, candidate);
  }

  const groups = [...buckets.values()].sort((a, b) => {
    if (a.isFoundationLevel !== b.isFoundationLevel) return a.isFoundationLevel ? -1 : 1;
    // Equal labels happen between distinct named buckets sharing a display name (the deliberate
    // non-merge case), and between those and the label-keyed bucket an ambiguous degraded lookup
    // produces. Break the tie by key — a code-unit comparison, not localeCompare, since keys are
    // opaque identifiers (a project_uid or raw label text) rather than human-readable text.
    if (a.label === b.label) return compareCodeUnits(a.key, b.key);
    if (a.label === OTHER_GROUPS_LABEL) return 1;
    if (b.label === OTHER_GROUPS_LABEL) return -1;
    // Display order is intentionally locale-aware, for correct human reading order — but pinned to a
    // fixed locale ('en') rather than each runtime's default, so this SSR-rendered @for produces the
    // same DOM order on the server and in the browser instead of depending on Node's vs. the browser's
    // default ICU collation. The testid a group gets is assigned above and never depends on this sort.
    return a.label.localeCompare(b.label, 'en');
  });

  // Every bucket key was assigned a slug in the pass above (same `buckets` map, no filtering between
  // the two), so this fallback is unreachable in practice — kept explicit rather than a `!` assertion
  // so a future refactor that breaks the invariant degrades to the raw key instead of throwing.
  return groups.map((group) => ({ ...group, testIdSlug: slugByKey.get(group.key) ?? group.key }));
}

/**
 * Deterministic, locale-independent ordering for opaque identifier strings (not human-readable
 * text — use `localeCompare` for that). Compares UTF-16 code units, not Unicode code points, so
 * astral-plane characters don't sort in true code-point order — irrelevant here since the only
 * requirement is a stable, environment-independent order, not a "correct" one.
 */
function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// ── Groups dashboard engagement stat cards (LFXV2-1711) ─────────────────────

/**
 * Builds the Active Members / Meetings This Month stat cards from the engagement-stats rollup.
 * Extracted as a pure function (no Angular component-test runner exists in this repo — see
 * `resolveGroupsCardRoleSeverity` above) so all render states are unit-tested directly: loading
 * (em-dash, no sub-line), populated (value + relative-time freshness label), mock-sourced (value +
 * a "Sample data" marker instead of a freshness label, so fabricated fixture numbers can never be
 * mistaken for live ones), degraded (fetch failed, or the count is null — em-dash + "Unavailable",
 * never throws, never blocks the rest of the dashboard), and partial-coverage (LFXV2-2978 — Active
 * Members only, since `active_members` is the only field whose count can be real-but-incomplete:
 * its sub-line gains "· across N of M groups" alongside the freshness/mock label; Meetings This
 * Month never carries this qualifier).
 */
export function buildEngagementStatCards(stats: GroupsEngagementStats | null, loading: boolean): StatCardItem[] {
  const activeMembersCard: StatCardItem = {
    label: 'Active Members',
    icon: 'fa-light fa-user-group',
    iconContainerClass: GROUPS_ENGAGEMENT_ICON_CLASS.activeMembers,
    value: '—',
  };
  const meetingsThisMonthCard: StatCardItem = {
    label: 'Meetings This Month',
    icon: 'fa-light fa-calendar-check',
    iconContainerClass: GROUPS_ENGAGEMENT_ICON_CLASS.meetingsThisMonth,
    value: '—',
  };

  if (loading) {
    return [activeMembersCard, meetingsThisMonthCard];
  }

  // Mock-sourced values get "Sample data" instead of a freshness label — deliberately more visible
  // than a subtle provenance flag, since the whole point is that a fabricated fixture number must
  // never be mistaken for live data during manual validation (including against synced prod data,
  // where NODE_ENV isn't 'production' but a stray ENGAGEMENT_BACKEND=mock could still be set).
  const subLineForValue = resolveEngagementSubLine(stats);

  // Each card degrades independently: active_members and meetings_this_month are separate
  // aggregates (trailing-30-day attendance vs. current-month occurrences), so a partially-deployed
  // dbt model could plausibly resolve one without the other — neither field's availability implies
  // the other's.
  const resolveCard = (base: StatCardItem, value: number | null, subLine: string | undefined): StatCardItem =>
    value === null ? { ...base, subLine: 'Unavailable' } : { ...base, value, subLine };

  return [
    resolveCard(activeMembersCard, stats?.active_members ?? null, resolveActiveMembersSubLine(stats, subLineForValue)),
    resolveCard(meetingsThisMonthCard, stats?.meetings_this_month ?? null, subLineForValue),
  ];
}

/** Extracted to avoid nesting a ternary inside another ternary's branch (`stats && source === 'mock' ? … : stats ? … : …`). */
function resolveEngagementSubLine(stats: GroupsEngagementStats | null): string | undefined {
  if (!stats) return undefined;
  if (stats.source === 'mock') return 'Sample data';
  return `Updated ${formatRelativeTime(new Date(stats.computed_at))}`;
}

/**
 * Active Members is the only card whose count can be a real-but-partial one (LFXV2-2978) — coverage
 * is a property of *which committees* fed the count, not of meetings-this-month, so this qualifier
 * is deliberately not shared with the sibling card via `resolveEngagementSubLine`. Appends to the
 * base sub-line (rather than replacing it) so the freshness/mock provenance stays visible alongside
 * the disclosure. Full coverage (`covered === total`, always true for mock) renders no qualifier —
 * identical to the sibling card's plain sub-line. `stats.coverage` is optional-chained (not just a
 * `stats` null check) — a rolling deploy can put this client bundle in front of a pre-upgrade server
 * instance whose response predates `coverage`, and that shape drift must degrade to the plain
 * sub-line, not throw inside the `computed()` this feeds (which would blank the whole stat-card row).
 */
function resolveActiveMembersSubLine(stats: GroupsEngagementStats | null, baseSubLine: string | undefined): string | undefined {
  if (!stats?.coverage || stats.coverage.covered >= stats.coverage.total) return baseSubLine;
  return `${baseSubLine} · across ${stats.coverage.covered} of ${stats.coverage.total} groups`;
}

/** Whether a group of this category can grant its members Social Listening (Board only for now). */
export function canGroupGrantSocialListening(category: string | null | undefined): boolean {
  return !!category && SOCIAL_LISTENING_GROUP_CATEGORIES.includes(category);
}

/** The viewer's role label on the groups page: `Member` when they have no role, empty when they are not a member. */
export function getGroupRoleLabel(role: CommitteeMemberRole | 'Member' | undefined): string {
  if (!role) return '';
  return role === CommitteeMemberRole.NONE ? 'Member' : role;
}

/** Splits a group name before its last word, trimmed; a one-word name is all `nameLast`. */
export function splitGroupName(name: string): GroupNameParts {
  const trimmed = name.trim();
  const lastSpace = trimmed.lastIndexOf(' ');
  return { nameLead: trimmed.slice(0, lastSpace + 1), nameLast: trimmed.slice(lastSpace + 1) };
}

/**
 * The groups a meeting picker may offer: those the caller can manage, plus any in `keptUids`.
 * @description The meeting service refuses to attach a group the caller lacks `writer` on (inherited
 * project `writer` counts, which is what the list's `writer` flag resolves), so offering one only ends
 * in a 403 on save. A missing flag counts as not manageable. `keptUids` are the groups already on the
 * meeting — the live selection and the saved ones — which stay offered so a saved meeting keeps
 * rendering and a group the caller cannot manage can be put back after it is unticked, since the service
 * only checks groups added on update.
 */
export function getSelectableMeetingCommittees<T extends Pick<Committee, 'uid' | 'writer'>>(options: readonly T[], keptUids: Iterable<string>): T[] {
  const kept = new Set(keptUids);
  return options.filter((committee) => committee.writer === true || kept.has(committee.uid));
}

/** The Group settings drawer's form values for a saved group: General and link fields trimmed, then every feature toggle. */
export function seedGroupSettings(committee: Committee): Record<string, unknown> {
  return {
    name: (committee.name ?? '').trim(),
    description: (committee.description ?? '').trim(),
    category: committee.category ?? '',
    parent_uid: committee.parent_uid ?? '',
    member_visibility: committee.member_visibility || CommitteeMemberVisibility.HIDDEN,
    join_mode: committee.join_mode || 'invite_only',
    ...Object.fromEntries(GROUP_SETTINGS_LINK_KEYS.map((key) => [key, String(committee[key as keyof Committee] ?? '').trim()])),
    ...Object.fromEntries(COMMITTEE_SETTINGS_FEATURES.map((feature) => [feature.key, committee[feature.key as keyof Committee] === true])),
  };
}

/**
 * The Group settings drawer's values that differ from `seeded`, so a stale drawer never reverts another writer's edit.
 * Names are trimmed, an empty type is never sent, an empty parent detaches the group, and a non-Board type turns social listening off.
 * A link goes up trimmed with a lowercase scheme, which upstream matches case-sensitively; an empty one clears it.
 */
export function buildGroupSettingsChanges(values: Record<string, unknown>, seeded: Record<string, unknown>): CommitteeUpdateData {
  const next: Record<string, unknown> = { ...values, name: String(values['name'] ?? '').trim(), description: String(values['description'] ?? '').trim() };
  GROUP_SETTINGS_LINK_KEYS.forEach((key) => (next[key] = String(values[key] ?? '').trim()));
  if (!canGroupGrantSocialListening(String(next['category'] || seeded['category'] || ''))) next['members_can_view_social_listening'] = false;
  const keys = [...GROUP_SETTINGS_GENERAL_KEYS, ...GROUP_SETTINGS_LINK_KEYS, ...COMMITTEE_SETTINGS_FEATURES.map((feature) => feature.key)];
  const changes: Record<string, unknown> = Object.fromEntries(keys.filter((key) => next[key] !== seeded[key]).map((key) => [key, next[key]]));
  if (!changes['category']) delete changes['category'];
  if ('parent_uid' in changes) changes['parent_uid'] = changes['parent_uid'] || null;
  GROUP_SETTINGS_LINK_KEYS.filter((key) => key in changes).forEach(
    (key) => (changes[key] = String(changes[key]).replace(/^https?:/i, (scheme) => scheme.toLowerCase()) || null)
  );
  return changes as CommitteeUpdateData;
}

/** Adds `display_name` to a rename when the group's current display name is empty or mirrors its name, as the edit page does. */
export function withFollowedDisplayName(changes: CommitteeUpdateData, current: Committee): CommitteeUpdateData {
  if (!changes.name || (current.display_name && current.display_name !== current.name)) return changes;
  return { ...changes, display_name: changes.name };
}

// ── Redesigned group Members table ──────────────────────────────────────────

/** Builds a redesigned Members table row; the engagement tag shows only with real (non-degraded) engagement data. */
export function toGroupRosterRow(
  committee: Committee | null | undefined,
  member: CommitteeMember,
  engagement: CommitteeMemberEngagementRowView | undefined,
  dataAvailable: boolean
): GroupRosterRow {
  const permission = resolveCommitteeMemberPermission(committee, member);
  const role = member.role?.name ?? '';
  const status = member.voting?.status ?? '';
  const classification = dataAvailable ? (engagement?.row?.classification ?? null) : null;
  const website = isNoCompanyOrganization(member.organization) ? '' : (member.organization?.website ?? '');
  return {
    uid: member.uid,
    member,
    name: composeFullName(member.first_name, member.last_name) || '-',
    email: member.email ?? '',
    company: getCommitteeCompanyName(member.organization),
    // Only web links: a stored javascript: or data: value never becomes an href.
    companyUrl: /^https?:\/\//i.test(website) ? website : null,
    role: role === CommitteeMemberRole.NONE ? '' : role,
    votingStatus: status || NO_VOTING_STATUS_LABEL,
    votingTone: status === CommitteeMemberVotingStatus.VOTING_REP ? 'success' : 'neutral',
    meetings: engagement?.meetingsLabel ?? '—',
    engagement: classification,
    // A tier added server-side before this UI knows it degrades to neutral.
    engagementTone: (classification && GROUP_ENGAGEMENT_TONE[classification]) || 'neutral',
    engagementContext: engagement?.context ?? '',
    permission: getCommitteeMemberPermissionLabel(permission.level, permission.inherited),
    permissionTone: GROUP_PERMISSION_TONE[permission.level],
    permissionTooltip: getCommitteeMemberPermissionTooltip(permission),
  };
}
