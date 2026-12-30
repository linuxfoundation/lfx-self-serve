// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CommitteeMemberVisibility } from '../enums/committee.enum';
import { CommitteeMemberAppointedBy, CommitteeMemberRole, CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import type {
  BehavioralClassDisplayConfig,
  CommitteeCategoryInfo,
  CommitteeMemberFilterChip,
  CommitteeOrganizationReference,
  CommitteePermissionLevel,
  CommitteeSettingsFeature,
  CommitteeTab,
  GroupBehavioralClass,
  GroupDetailEngagementRow,
  GroupDetailTabDisplay,
  GroupListToolbarView,
  GroupComposerChoice,
  GroupComposerStep,
  GroupMemberFilterKey,
  GroupsHomeFilters,
  GroupTypeOption,
  JoinMode,
} from '../interfaces/committee.interface';
import type { MeetingAllowedVotingStatus } from '../interfaces/meeting.interface';
import type { CommitteeMemberSortField } from '../interfaces/member.interface';
import type { UiChoiceboxIconTone, UiTabItem, UiTone } from '../interfaces/uikit.interface';
import { lfxColors } from './colors.constants';
import { FORMATION_V1_PLACEHOLDER_ACCOUNT_ID } from './formation-companies.constants';
import { SOCIAL_LISTENING_GROUP_CATEGORIES } from './social-listening.constants';

// Re-export helper functions from utils for backward compatibility
export {
  getGroupBehavioralClass,
  isGoverningBoard,
  isOversightCommittee,
  isWorkingGroup,
  isSpecialInterestGroup,
  isAmbassadorProgram,
  isOtherClass,
  isGovernanceClass,
  isCollaborationClass,
} from '../utils/committee.utils';

/**
 * Valid tab keys for committee view navigation
 */
export const COMMITTEE_VALID_TABS: CommitteeTab[] = ['overview', 'about', 'members', 'votes', 'meetings', 'surveys', 'documents', 'settings'];

/**
 * Slack Incoming Webhook URLs always live under this stable, documented prefix. Enforced as a
 * hard allowlist (not just format hinting) on write (`committee.service.ts`'s `updateCommittee`) —
 * committee-service itself now owns the actual outbound POST to Slack (LFXV2-3094 /
 * lfx-v2-committee-service PR #178), enforcing the same host allowlist independently at send
 * time, but this BFF-side check still matters: it's what gives the caller an actionable 400 at
 * save time instead of a webhook that silently 422s every future share attempt.
 *
 * The `hooks.slack.com` host is duplicated as a literal in `apps/lfx-one/otel.mjs`'s
 * `ignoreRequestHook`. That carve-out predates the send moving server-side (LFXV2-3080) — this
 * BFF no longer makes any outbound request to hooks.slack.com itself, so it's dormant today, kept
 * as defense-in-depth against a future direct-fetch path being reintroduced. It checks only the
 * derived request URL's hostname — deliberately broader than this path-anchored full-URL pattern,
 * since suppressing every request to the host is the safe direction for a redaction guard. If
 * this pattern's host ever changes or a second host is added, update `otel.mjs`'s carve-out to
 * match, in case that dormant path is ever reactivated.
 */
export const SLACK_INCOMING_WEBHOOK_URL_PATTERN = /^https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

/** Mirrors upstream's `chat_webhook_url` bound (lfx-v2-committee-service's `ChatWebhookURLAttribute`, `dsl.MaxLength(500)`) — checked alongside {@link SLACK_INCOMING_WEBHOOK_URL_PATTERN} so an over-length value fails loud with an actionable 400 at the BFF boundary instead of an opaque upstream rejection. */
export const CHAT_WEBHOOK_URL_MAX_LENGTH = 500;

/**
 * Mirrors upstream's `charterURLPattern` (lfx-v2-committee-service's `cmd/committee-api/design/type.go`)
 * exactly, so a client-valid charter URL is guaranteed API-valid — no bare-host rejection
 * (`http://committee/charter` is contract-valid, unlike the general `website` field's pattern).
 */
export const CHARTER_URL_PATTERN = /^https?:\/\/[^\s/$.?#][^\s]*$/;

/** Mirrors upstream's charter `MaxLength(2048)` bound, checked alongside {@link CHARTER_URL_PATTERN}. */
export const CHARTER_URL_MAX_LENGTH = 2048;

/**
 * Configurable labels for committees displayed throughout the UI
 * @description This constant allows the user-facing labels to be changed (e.g., to "Group/Groups")
 * while keeping all code and file names as "committees"
 * @readonly
 * @example
 * // Use in templates to display the label
 * <h1>{{COMMITTEE_LABEL.plural}}</h1> // Displays "Groups"
 * <span>{{COMMITTEE_LABEL.singular}} Name</span> // Displays "Group Name"
 */
export const COMMITTEE_LABEL = {
  singular: 'Group',
  plural: 'Groups',
} as const;

/**
 * Committee category configurations with visual styling
 * @description Maps category values to their display info (follows meeting type pattern)
 */
export const COMMITTEE_CATEGORY_CONFIGS: Record<string, CommitteeCategoryInfo> = {
  Ambassador: {
    icon: 'fa-light fa-bullhorn',
    description: 'Community advocates who promote and represent the project',
    examples: 'Developer advocates, community evangelists, regional representatives',
    color: lfxColors.violet[500],
  },
  Board: {
    icon: 'fa-light fa-user-crown',
    description: 'Governance body for strategic decisions and project direction',
    examples: 'Board of directors, governing board, advisory board',
    color: lfxColors.red[500],
  },
  'Code of Conduct': {
    icon: 'fa-light fa-shield-check',
    description: 'Ensures community standards and handles conduct issues',
    examples: 'CoC committee, conduct review board, community standards team',
    color: lfxColors.red[500],
  },
  Committers: {
    icon: 'fa-light fa-code-commit',
    description: 'Contributors with commit access to project repositories',
    examples: 'Core committers, project committers, module maintainers',
    color: lfxColors.blue[500],
  },
  'Expert Group': {
    icon: 'fa-light fa-lightbulb',
    description: 'Specialized group focused on specific technical domains',
    examples: 'Security experts, performance specialists, API designers',
    color: lfxColors.amber[500],
  },
  'Finance Committee': {
    icon: 'fa-light fa-coins',
    description: 'Oversees budget, funding, and financial decisions',
    examples: 'Budget committee, finance review board, funding allocation',
    color: lfxColors.emerald[500],
  },
  'Formation Group': {
    icon: 'fa-light fa-seedling',
    description: 'Organizes people during a project’s formation, before launch',
    examples: 'Founding members, launch planning, project formation',
    color: lfxColors.emerald[500],
  },
  'Government Advisory Council': {
    icon: 'fa-light fa-landmark',
    description: 'Advises on government relations and public sector engagement',
    examples: 'Public sector advisory, government liaison, policy advisors',
    color: lfxColors.violet[500],
  },
  'Legal Committee': {
    icon: 'fa-light fa-scale-balanced',
    description: 'Handles licensing, compliance, and legal matters',
    examples: 'License review, IP committee, legal advisory',
    color: lfxColors.amber[500],
  },
  Maintainers: {
    icon: 'fa-light fa-gear',
    description: 'Core team responsible for project maintenance and releases',
    examples: 'Project maintainers, release managers, core team',
    color: lfxColors.blue[500],
  },
  Newsletter: {
    icon: 'fa-light fa-newspaper',
    description: 'Communication channel for newsletters and regular updates',
    examples: 'Project newsletter, announcement digest, community updates',
    color: lfxColors.violet[500],
  },
  'Marketing Committee/Sub Committee': {
    icon: 'fa-light fa-chart-line-up',
    description: 'Drives marketing initiatives and community growth',
    examples: 'Marketing team, growth committee, outreach group',
    color: lfxColors.emerald[500],
  },
  'Marketing Mailing List': {
    icon: 'fa-light fa-envelope',
    description: 'Communication channel for marketing discussions',
    examples: 'Marketing announcements, campaign coordination',
    color: lfxColors.emerald[500],
  },
  'Marketing Oversight Committee/Marketing Advisory Committee': {
    icon: 'fa-light fa-chart-pie',
    description: 'Strategic oversight for marketing activities',
    examples: 'Marketing strategy, brand guidelines, campaign approval',
    color: lfxColors.emerald[500],
  },
  'Product Security': {
    icon: 'fa-light fa-shield-halved',
    description: 'Handles security vulnerabilities and advisories',
    examples: 'Security response team, vulnerability disclosure, CVE handling',
    color: lfxColors.red[500],
  },
  'Special Interest Group': {
    icon: 'fa-light fa-users-viewfinder',
    description: 'Focused group for specific topics or use cases',
    examples: 'Cloud SIG, Edge SIG, Documentation SIG',
    color: lfxColors.blue[500],
  },
  'Technical Advisory Committee': {
    icon: 'fa-light fa-diagram-project',
    description: 'Advises on technical direction and architecture',
    examples: 'TAC committee, architecture review, technical guidance',
    color: lfxColors.violet[500],
  },
  'Technical Mailing List': {
    icon: 'fa-light fa-at',
    description: 'Communication channel for technical discussions',
    examples: 'Dev discussions, RFC reviews, technical Q&A',
    color: lfxColors.violet[500],
  },
  'Technical Oversight Committee': {
    icon: 'fa-light fa-sitemap',
    description: 'Oversees technical governance and standards',
    examples: 'TOC committee, project incubation, technical standards',
    color: lfxColors.violet[500],
  },
  'Technical Steering Committee': {
    icon: 'fa-light fa-compass',
    description: 'Steers technical roadmap and priorities',
    examples: 'TSC committee, roadmap planning, release decisions',
    color: lfxColors.violet[500],
  },
  'Working Group': {
    icon: 'fa-light fa-users-gear',
    description: 'Collaborative group working on specific initiatives',
    examples: 'Documentation WG, Testing WG, CI/CD WG',
    color: lfxColors.amber[500],
  },
  Other: {
    icon: 'fa-light fa-folder-open',
    description: 'Other committee types not covered by standard categories',
    examples: 'Custom committees, ad-hoc groups, temporary teams',
    color: lfxColors.gray[500],
  },
};

/**
 * Available committee category types for classification
 * @description Standard categories used across the LFX platform for organizing committees
 * @readonly
 */
export const COMMITTEE_CATEGORIES = [
  { label: 'Ambassador', value: 'Ambassador' },
  { label: 'Board', value: 'Board' },
  { label: 'Code of Conduct', value: 'Code of Conduct' },
  { label: 'Committers', value: 'Committers' },
  { label: 'Expert Group', value: 'Expert Group' },
  { label: 'Finance Committee', value: 'Finance Committee' },
  { label: 'Formation Group', value: 'Formation Group' },
  { label: 'Government Advisory Council', value: 'Government Advisory Council' },
  { label: 'Legal Committee', value: 'Legal Committee' },
  { label: 'Maintainers', value: 'Maintainers' },
  { label: 'Newsletter', value: 'Newsletter' },
  { label: 'Marketing Committee/Sub Committee', value: 'Marketing Committee/Sub Committee' },
  { label: 'Marketing Mailing List', value: 'Marketing Mailing List' },
  { label: 'Marketing Oversight Committee/Marketing Advisory Committee', value: 'Marketing Oversight Committee/Marketing Advisory Committee' },
  { label: 'Product Security', value: 'Product Security' },
  { label: 'Special Interest Group', value: 'Special Interest Group' },
  { label: 'Technical Advisory Committee', value: 'Technical Advisory Committee' },
  { label: 'Technical Mailing List', value: 'Technical Mailing List' },
  { label: 'Technical Oversight Committee', value: 'Technical Oversight Committee' },
  { label: 'Technical Steering Committee', value: 'Technical Steering Committee' },
  { label: 'Working Group', value: 'Working Group' },
  { label: 'Other', value: 'Other' },
];

// The category colours are lfxColors 500 steps; each maps to the library tone of the same hue.
const COMMITTEE_CATEGORY_TONES: Record<string, UiChoiceboxIconTone> = {
  [lfxColors.violet[500]]: 'feature',
  [lfxColors.red[500]]: 'danger',
  [lfxColors.blue[500]]: 'accent',
  [lfxColors.amber[500]]: 'warning',
  [lfxColors.emerald[500]]: 'success',
};

/** Group type tiles of the Create Group composer, in category order. */
export const GROUP_TYPE_OPTIONS: GroupTypeOption[] = COMMITTEE_CATEGORIES.map(({ label, value }) => {
  const config = COMMITTEE_CATEGORY_CONFIGS[value];
  return {
    value,
    label,
    description: config.description,
    examples: config.examples,
    icon: config.icon,
    checkedIcon: config.icon.replace('fa-light', 'fa-solid'),
    tone: COMMITTEE_CATEGORY_TONES[config.color] ?? 'neutral',
  };
});

/** Steps of the Create Group composer, in order. */
export const GROUP_COMPOSER_STEPS: GroupComposerStep[] = [
  {
    id: 'type',
    label: 'Group type',
    icon: 'fa-light fa-shapes',
    title: 'Select group type',
    description: 'Choose the type that best describes your group. This helps organize and identify your group within the project.',
  },
  {
    id: 'basic',
    label: 'Basic information',
    icon: 'fa-light fa-circle-info',
    title: 'Basic information',
    description: 'Name the group and tell people what it’s for.',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: 'fa-light fa-sliders',
    title: 'Settings',
    description: 'Decide who can join, what members can see, and which features are on.',
  },
  {
    id: 'members',
    label: 'Add members',
    icon: 'fa-light fa-user-plus',
    title: 'Add members',
    description: 'Invite the people who belong in this group. You can always add more later.',
  },
];

/** Upstream limit on a group's name (and the display name derived from it). */
export const GROUP_NAME_MAX_LENGTH = 100;

/** Tabs of the Group settings drawer. */
export const GROUP_SETTINGS_TABS: UiTabItem[] = [
  { value: 'general', label: 'General', icon: 'fa-light fa-sliders' },
  { value: 'channels', label: 'Channels', icon: 'fa-light fa-comments' },
  { value: 'features', label: 'Features', icon: 'fa-light fa-toggle-on' },
];

/** General fields of the Group settings drawer; the feature toggles follow `COMMITTEE_SETTINGS_FEATURES`. */
export const GROUP_SETTINGS_GENERAL_KEYS = ['name', 'description', 'category', 'parent_uid', 'member_visibility', 'join_mode'];

/** Link fields of the Group settings drawer's Channels tab. */
export const GROUP_SETTINGS_LINK_KEYS = ['chat_channel', 'repository', 'website'];

/** Update error codes raised by a Slack webhook in the save, which reject the whole save before any write. */
export const GROUP_WEBHOOK_SAVE_REJECT_CODES = ['FEATURE_DISABLED', 'IMPERSONATION_READ_ONLY', 'NOT_PROJECT_WRITER'];

/** Group fields stored on the committee settings resource, which list rows never carry. */
export const GROUP_SETTINGS_ONLY_KEYS = [
  'business_email_required',
  'is_audit_enabled',
  'show_meeting_attendees',
  'member_visibility',
  'members_can_view_social_listening',
  'chat_webhook_url',
];

/** Upstream limit on a group's chat channel URL. */
export const GROUP_CHAT_CHANNEL_MAX_LENGTH = 500;

/** URL shape of the composer's link fields; the scheme matches in any case. */
export const GROUP_WEBSITE_PATTERN = /^https?:\/\/[^\s.]+\.\S+$/i;

/** Join mode tiles of the composer's Settings step. */
export const GROUP_JOIN_MODE_CHOICES: GroupComposerChoice<JoinMode>[] = [
  { value: 'open', label: 'Open', description: 'Anyone can join', icon: 'fa-light fa-door-open', checkedIcon: 'fa-solid fa-door-open', tone: 'success' },
  {
    value: 'invite_only',
    label: 'Invite only',
    description: 'Members send invites',
    icon: 'fa-light fa-envelope',
    checkedIcon: 'fa-solid fa-envelope',
    tone: 'accent',
  },
  {
    value: 'application',
    label: 'Apply & review',
    description: 'People apply, managers review',
    icon: 'fa-light fa-file-pen',
    checkedIcon: 'fa-solid fa-file-pen',
    tone: 'warning',
  },
  { value: 'closed', label: 'Closed', description: 'Only admins add members', icon: 'fa-light fa-lock', checkedIcon: 'fa-solid fa-lock', tone: 'neutral' },
];

/** Member profile visibility tiles of the composer's Settings step. */
export const GROUP_MEMBER_VISIBILITY_CHOICES: GroupComposerChoice<CommitteeMemberVisibility>[] = [
  {
    value: CommitteeMemberVisibility.HIDDEN,
    label: 'Hidden',
    description: 'Members can’t see each other’s profiles',
    icon: 'fa-light fa-eye-slash',
    checkedIcon: 'fa-solid fa-eye-slash',
    tone: 'neutral',
  },
  {
    value: CommitteeMemberVisibility.BASIC_PROFILE,
    label: 'Basic profile',
    description: 'Name, photo and company are visible to members',
    icon: 'fa-light fa-id-badge',
    checkedIcon: 'fa-solid fa-id-badge',
    tone: 'accent',
  },
];

/** Tile colour of each group feature toggle in the composer and settings drawer, keyed by `COMMITTEE_SETTINGS_FEATURES` key. */
export const GROUP_FEATURE_TONES: Record<string, UiTone> = {
  business_email_required: 'accent',
  enable_voting: 'success',
  is_audit_enabled: 'feature',
  public: 'accent',
  sso_group_enabled: 'warning',
  show_meeting_attendees: 'accent',
  members_can_view_social_listening: 'feature',
};

/**
 * Committee category value used to identify newsletter-eligible groups
 * @description Only committees tagged with this category should be selectable as a newsletter's audience
 * @readonly
 */
export const NEWSLETTER_COMMITTEE_CATEGORY = 'Newsletter';

/**
 * Filtered committee categories for specific UI contexts
 * @description Subset of categories for restricted selection (e.g., forms, dashboards)
 */
export const FILTERED_COMMITTEE_CATEGORIES = [
  // Newsletter writers can be Maintainers, and a newsletter's audience must be a Newsletter group.
  { label: 'Newsletter', value: 'Newsletter' },
  { label: 'Special Interest Group', value: 'Special Interest Group' },
  { label: 'Technical Advisory Committee', value: 'Technical Advisory Committee' },
  { label: 'Technical Oversight Committee', value: 'Technical Oversight Committee' },
  { label: 'Technical Steering Committee', value: 'Technical Steering Committee' },
  { label: 'Working Group', value: 'Working Group' },
  { label: 'Other', value: 'Other' },
];

/**
 * Available member roles within committees
 * @description Standard roles that members can have within committees and working groups
 * @readonly
 * @example
 * // Use for role assignment
 * const chairRole = MEMBER_ROLES.find(role => role.value === CommitteeMemberRole.CHAIR);
 */
export const MEMBER_ROLES = [
  { label: 'Chair', value: CommitteeMemberRole.CHAIR },
  { label: 'Developer Seat', value: CommitteeMemberRole.DEVELOPER_SEAT },
  { label: 'Director', value: CommitteeMemberRole.DIRECTOR },
  { label: 'Lead', value: CommitteeMemberRole.LEAD },
  { label: 'LF Staff', value: CommitteeMemberRole.LF_STAFF },
  { label: 'Secretary', value: CommitteeMemberRole.SECRETARY },
  { label: 'TAC/TOC Representative', value: CommitteeMemberRole.TAC_TOC_REPRESENTATIVE },
  { label: 'Treasurer', value: CommitteeMemberRole.TREASURER },
  { label: 'Vice Chair', value: CommitteeMemberRole.VICE_CHAIR },
  { label: 'None', value: CommitteeMemberRole.NONE },
];

export const CHAIR_ROLES = new Set<string>([CommitteeMemberRole.CHAIR, CommitteeMemberRole.VICE_CHAIR]);

/**
 * Available voting status types for committee members
 * @description Defines the voting rights and status of committee members
 * @readonly
 * @example
 * // Check if member has voting rights
 * const canVote = [CommitteeMemberVotingStatus.VOTING_REP, CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP].includes(member.voting?.status);
 */
export const VOTING_STATUSES = [
  { label: 'Alternate Voting Rep', value: CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP },
  { label: 'Emeritus', value: CommitteeMemberVotingStatus.EMERITUS },
  { label: 'Observer', value: CommitteeMemberVotingStatus.OBSERVER },
  { label: 'Voting Rep', value: CommitteeMemberVotingStatus.VOTING_REP },
  { label: 'None', value: CommitteeMemberVotingStatus.NONE },
];

/** VOTING_STATUSES minus the legacy None value — excluded by both surfaces below, for different reasons. */
const VOTING_STATUSES_WITHOUT_NONE = VOTING_STATUSES.filter(({ value }) => value !== CommitteeMemberVotingStatus.NONE);

/**
 * Display label for a committee member with no recorded voting status (legacy null).
 * @description 'None' and 'Observer' are real assignable statuses, so a legacy null must not
 * render as either — a neutral missing-value label keeps null distinct from a recorded 'None'
 * and matches the app-wide '—' convention for absent values (GH-1831).
 */
export const NO_VOTING_STATUS_LABEL = '—';

/**
 * Voting status options for meeting committee filters.
 * Excludes None — it is not a selectable value in meeting forms but remains
 * a valid member status. None is treated as Observer for filtering purposes.
 */
export const MEETING_VOTING_STATUSES = VOTING_STATUSES_WITHOUT_NONE;

/** Meeting API voting-status vocabulary — snake_case, unlike the committee domain's display strings. */
export const MEETING_ALLOWED_VOTING_STATUSES = ['voting_rep', 'alt_voting_rep', 'observer', 'emeritus', 'none'] as const;

/** Display (committee domain) → meeting API voting status. */
export const COMMITTEE_TO_MEETING_VOTING_STATUS: Record<CommitteeMemberVotingStatus, MeetingAllowedVotingStatus> = {
  [CommitteeMemberVotingStatus.VOTING_REP]: 'voting_rep',
  [CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP]: 'alt_voting_rep',
  [CommitteeMemberVotingStatus.OBSERVER]: 'observer',
  [CommitteeMemberVotingStatus.EMERITUS]: 'emeritus',
  [CommitteeMemberVotingStatus.NONE]: 'none',
};

/** Meeting API → display voting status. 'none' hydrates as Observer: meeting filters treat None-status members as Observers. */
export const MEETING_TO_COMMITTEE_VOTING_STATUS: Record<MeetingAllowedVotingStatus, CommitteeMemberVotingStatus> = {
  voting_rep: CommitteeMemberVotingStatus.VOTING_REP,
  alt_voting_rep: CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
  observer: CommitteeMemberVotingStatus.OBSERVER,
  emeritus: CommitteeMemberVotingStatus.EMERITUS,
  none: CommitteeMemberVotingStatus.OBSERVER,
};

/**
 * Voting status options for the committee member form.
 * Excludes None — the committee service rejects it on voting-enabled committees
 * (LFXV2-2075); it persists only as a legacy value on pre-existing members.
 */
export const MEMBER_FORM_VOTING_STATUSES = VOTING_STATUSES_WITHOUT_NONE;

/** Role select of the Create Group composer's members list; the empty value is no role. */
export const GROUP_COMPOSER_ROLE_OPTIONS: { label: string; value: string }[] = [
  { label: 'No role', value: '' },
  ...[
    CommitteeMemberRole.CHAIR,
    CommitteeMemberRole.VICE_CHAIR,
    CommitteeMemberRole.SECRETARY,
    CommitteeMemberRole.TREASURER,
    CommitteeMemberRole.DIRECTOR,
    CommitteeMemberRole.LEAD,
    CommitteeMemberRole.DEVELOPER_SEAT,
    CommitteeMemberRole.TAC_TOC_REPRESENTATIVE,
    CommitteeMemberRole.LF_STAFF,
  ].map((role) => ({ label: role, value: role })),
];

/** Voting status select of the Create Group composer's members list; the empty value is no voting status. */
export const GROUP_COMPOSER_VOTING_OPTIONS: { label: string; value: string }[] = [
  { label: 'No voting status', value: '' },
  ...[
    CommitteeMemberVotingStatus.VOTING_REP,
    CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
    CommitteeMemberVotingStatus.OBSERVER,
    CommitteeMemberVotingStatus.EMERITUS,
  ].map((status) => ({ label: status, value: status })),
];

/**
 * Available appointment sources for committee members
 * @description Defines how a member was appointed to the committee
 * @readonly
 */
export const APPOINTED_BY_OPTIONS = [
  { label: 'Community', value: CommitteeMemberAppointedBy.COMMUNITY },
  { label: 'Membership Entitlement', value: CommitteeMemberAppointedBy.MEMBERSHIP_ENTITLEMENT },
  { label: 'Vote of Academic Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_ACADEMIC_MEMBER_CLASS },
  { label: 'Vote of End User Committee', value: CommitteeMemberAppointedBy.VOTE_OF_END_USER_COMMITTEE },
  { label: 'Vote of End User Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_END_USER_MEMBER_CLASS },
  { label: 'Vote of General Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_GENERAL_MEMBER_CLASS },
  { label: 'Vote of Gold Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_GOLD_MEMBER_CLASS },
  { label: 'Vote of Governing Board', value: CommitteeMemberAppointedBy.VOTE_OF_GOVERNING_BOARD },
  { label: 'Vote of Lab Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_LAB_MEMBER_CLASS },
  { label: 'Vote of Marketing Committee', value: CommitteeMemberAppointedBy.VOTE_OF_MARKETING_COMMITTEE },
  { label: 'Vote of Silver Member Class', value: CommitteeMemberAppointedBy.VOTE_OF_SILVER_MEMBER_CLASS },
  { label: 'Vote of Strategic Membership Class', value: CommitteeMemberAppointedBy.VOTE_OF_STRATEGIC_MEMBERSHIP_CLASS },
  { label: 'Vote of TAC Committee', value: CommitteeMemberAppointedBy.VOTE_OF_TAC_COMMITTEE },
  { label: 'Vote of TOC Committee', value: CommitteeMemberAppointedBy.VOTE_OF_TOC_COMMITTEE },
  { label: 'Vote of TSC Committee', value: CommitteeMemberAppointedBy.VOTE_OF_TSC_COMMITTEE },
  { label: 'None', value: CommitteeMemberAppointedBy.NONE },
];

/**
 * Internal committee type color mappings for exact match fallback
 * @private - Use getCommitteeTypeColor() function instead
 * @description Uses LFX semantic color tokens from the design system
 */
const COMMITTEE_TYPE_COLORS = {
  // Board and governance
  Board: 'bg-violet-100 text-violet-800',
  'Government Advisory Council': 'bg-violet-100 text-violet-800',

  // Legal and compliance
  'Legal Committee': 'bg-red-100 text-red-800',
  'Code of Conduct': 'bg-red-100 text-red-800',
  'Product Security': 'bg-red-100 text-red-800',

  // Special interest groups
  'Special Interest Group': 'bg-blue-100 text-blue-800',
  'Expert Group': 'bg-blue-100 text-blue-800',

  // Working groups
  'Working Group': 'bg-amber-100 text-amber-800',

  // Technical committees
  'Technical Steering Committee': 'bg-emerald-100 text-emerald-800',
  'Technical Advisory Committee': 'bg-blue-100 text-blue-700',
  'Technical Oversight Committee': 'bg-blue-100 text-blue-700',
  'Technical Mailing List': 'bg-blue-100 text-blue-700',

  // Technical roles
  Maintainers: 'bg-blue-100 text-blue-800',
  Committers: 'bg-blue-100 text-blue-800',

  // Newsletters
  Newsletter: 'bg-blue-100 text-blue-700',

  // Marketing and outreach
  'Marketing Oversight Committee/Marketing Advisory Committee': 'bg-violet-100 text-violet-700',
  'Marketing Committee/Sub Committee': 'bg-violet-100 text-violet-700',
  'Marketing Mailing List': 'bg-violet-100 text-violet-700',
  Ambassador: 'bg-violet-100 text-violet-700',

  // Finance
  'Finance Committee': 'bg-emerald-100 text-emerald-800',

  // Other/miscellaneous
  Other: 'bg-gray-100 text-gray-800',
} as const;

/**
 * Internal default color scheme for unknown committee types
 * @private
 */
const DEFAULT_COMMITTEE_TYPE_COLOR = 'bg-gray-100 text-gray-800';

/**
 * Get color classes for a committee category badge
 * Returns background and text color classes based on category name
 * Uses partial string matching to categorize committee types
 */
export function getCommitteeTypeColor(category: string | undefined): string {
  if (!category) return DEFAULT_COMMITTEE_TYPE_COLOR;

  const lowerCategory = category.toLowerCase();

  // Board and governance
  if (lowerCategory.includes('board')) return 'bg-violet-100 text-violet-800';
  if (lowerCategory.includes('government')) return 'bg-violet-100 text-violet-800';

  // Legal and compliance
  if (lowerCategory.includes('legal')) return 'bg-red-100 text-red-800';
  if (lowerCategory.includes('code of conduct')) return 'bg-red-100 text-red-800';
  if (lowerCategory.includes('product security')) return 'bg-red-100 text-red-800';

  // Special interest groups
  if (lowerCategory.includes('special interest')) return 'bg-blue-100 text-blue-800';
  if (lowerCategory.includes('expert')) return 'bg-blue-100 text-blue-800';

  // Working groups
  if (lowerCategory.includes('working group')) return 'bg-amber-100 text-amber-800';

  // Technical committees
  if (lowerCategory.includes('technical steering')) return 'bg-emerald-100 text-emerald-800';
  if (lowerCategory.includes('technical advisory')) return 'bg-blue-100 text-blue-700';
  if (lowerCategory.includes('technical oversight')) return 'bg-blue-100 text-blue-700';
  if (lowerCategory.includes('technical mailing')) return 'bg-blue-100 text-blue-700';

  // Technical roles
  if (lowerCategory.includes('maintainer')) return 'bg-blue-100 text-blue-800';
  if (lowerCategory.includes('committer')) return 'bg-blue-100 text-blue-800';

  // Marketing and outreach
  if (lowerCategory.includes('marketing oversight')) return 'bg-violet-100 text-violet-700';
  if (lowerCategory.includes('marketing committee')) return 'bg-violet-100 text-violet-700';
  if (lowerCategory.includes('marketing mailing')) return 'bg-violet-100 text-violet-700';
  if (lowerCategory.includes('ambassador')) return 'bg-violet-100 text-violet-700';

  // Finance
  if (lowerCategory.includes('finance')) return 'bg-emerald-100 text-emerald-800';

  // Other/miscellaneous
  if (lowerCategory.includes('other')) return 'bg-gray-100 text-gray-800';

  // Fallback to exact match or default
  return COMMITTEE_TYPE_COLORS[category as keyof typeof COMMITTEE_TYPE_COLORS] || DEFAULT_COMMITTEE_TYPE_COLOR;
}

// ============================================================================
// Committee Form Configuration Constants
// ============================================================================

/**
 * Step titles for the committee creation/edit stepper
 * @description Array of human-readable titles for each step in the committee form
 */
export const COMMITTEE_STEP_TITLES = [`${COMMITTEE_LABEL.singular} Type`, 'Basic Information', `${COMMITTEE_LABEL.singular} Settings`, 'Add Members'];

/**
 * Total number of steps in the committee form
 * @description Must match the length of COMMITTEE_STEP_TITLES array
 * @example 4 steps: Category → Basic Info → Settings → Add Members
 */
export const COMMITTEE_TOTAL_STEPS = COMMITTEE_STEP_TITLES.length;

/**
 * Committee form step indices
 * @description One-based step numbers for form navigation and validation
 * @readonly
 */
export const COMMITTEE_FORM_STEPS = {
  /** Step 1: Select committee category/type */
  CATEGORY: 1,
  /** Step 2: Basic information (name, parent, description, website) */
  BASIC_INFO: 2,
  /** Step 3: Configure settings (toggles for various features) */
  SETTINGS: 3,
  /** Step 4: Add members to the committee */
  ADD_MEMBERS: 4,
};

/**
 * Inline note shown on feature toggles that gate-keep the org-name/URL join requirement.
 * Extracted to avoid the two copies drifting if the wording ever changes.
 */
const ORG_REQUIRED_NOTE = 'Members joining this group will need to provide a company name and URL.';

/**
 * Committee settings features for Step 2 form
 * @description Feature toggles for committee settings
 */
export const COMMITTEE_SETTINGS_FEATURES: CommitteeSettingsFeature[] = [
  {
    key: 'business_email_required',
    icon: 'fa-light fa-shield',
    title: 'Business Email Required',
    description: 'Require members to have a business email address',
    note: ORG_REQUIRED_NOTE,
    color: lfxColors.blue[500],
  },
  {
    key: 'enable_voting',
    icon: 'fa-light fa-check-to-slot',
    title: 'Enable Voting',
    description: `Allow members to vote on ${COMMITTEE_LABEL.singular.toLowerCase()} matters`,
    note: ORG_REQUIRED_NOTE,
    recommended: true,
    color: lfxColors.violet[500],
  },
  {
    key: 'is_audit_enabled',
    icon: 'fa-light fa-file-check',
    title: 'Enable Audit',
    description: `Track and log all ${COMMITTEE_LABEL.singular.toLowerCase()} activity for compliance`,
    color: lfxColors.emerald[500],
  },
  {
    key: 'public',
    icon: 'fa-light fa-eye',
    title: `Make ${COMMITTEE_LABEL.singular} Public`,
    description: `Make ${COMMITTEE_LABEL.singular.toLowerCase()} visible to all users`,
    recommended: true,
    color: lfxColors.violet[500],
  },
  {
    key: 'sso_group_enabled',
    icon: 'fa-light fa-key',
    title: 'Enable SSO Group',
    description: 'Sync membership with Single Sign-On provider',
    color: lfxColors.red[500],
  },
  {
    key: 'show_meeting_attendees',
    icon: 'fa-light fa-users-rectangle',
    title: 'Show Meeting Attendees',
    description:
      'Let guests see who else is invited, and who has accepted, on the meeting in LFX. Also pre-selects the per-meeting Show attendees option when this committee is picked for a meeting. Board meetings never share their guest list.',
    color: lfxColors.blue[500],
  },
  {
    key: 'members_can_view_social_listening',
    icon: 'fa-light fa-ear-listen',
    title: 'Members Can View Social Listening',
    description:
      "Let this board's members view Social Listening for the whole foundation and filter it by project. Applies to the foundation's own boards, not its projects' groups. Executive Directors and LF staff always have access.",
    color: lfxColors.violet[500],
    categories: SOCIAL_LISTENING_GROUP_CATEGORIES,
  },
];

/**
 * Shown as the SSO group name when a public or SSO-enabled group has no saved name yet.
 * The committee service generates the name on the next save, so this mirrors PCC's
 * "(auto-generated on save)" copy rather than guessing a slug.
 */
export const SSO_GROUP_NAME_PENDING_LABEL = 'Generated when you save';

/**
 * Permission level options for committee member ACL dropdowns.
 * Shared across add-member-dialog and member-form components.
 */
export const COMMITTEE_PERMISSION_OPTIONS = [
  { label: 'Member', value: 'member' },
  { label: 'Reviewer', value: 'review' },
  { label: 'Manager', value: 'manage' },
] as const;

/**
 * Member visibility options for committee settings
 * @description Controls the visibility level of member profiles within a committee
 */
export const MEMBER_VISIBILITY_OPTIONS = [
  { label: 'Hidden', value: 'hidden' },
  { label: 'Basic Profile', value: 'basic_profile' },
];

/**
 * Human-readable labels for JoinMode enum values.
 * Used by JoinModeLabelPipe for template display.
 */
export const JOIN_MODE_LABELS: Record<JoinMode, string> = {
  open: 'Open',
  invite_only: 'Invite Only',
  application: 'Apply to Join',
  closed: 'Closed',
};

/**
 * Plain-language tooltip descriptions for each join mode, shown on the join-mode tag in group list/card views.
 * Tells the viewer what they can actually do, not just what the mode is called.
 */
export const JOIN_MODE_TOOLTIPS: Record<JoinMode, string> = {
  open: 'Anyone can join this group directly',
  invite_only: 'You need an invitation from a member or admin to join',
  application: 'You can apply to join; an admin will review your request',
  closed: 'Only admins can add members to this group',
};

/**
 * Join-mode options for the Group settings form (Step 3).
 * Maps to the JoinMode type in committee.interface.ts.
 */
export const JOIN_MODE_OPTIONS = [
  { label: 'Open — anyone can join', value: 'open' },
  { label: 'Invite Only — members send invites', value: 'invite_only' },
  { label: 'Apply & Review', value: 'application' },
  { label: 'Closed — admin adds members', value: 'closed' },
];

// ============================================================================
// Group-Type Behavioral Classification (6-Type Taxonomy v1.1)
// ============================================================================

/**
 * Maps PCC committee categories (20 raw types) to the 6 behavioral classes.
 * This is the single source of truth for classification.
 *
 * v2.0 taxonomy: membership-class removed → ambassador-program added.
 * Marketing types moved to special-interest-group (community/outreach).
 */
export const CATEGORY_BEHAVIORAL_CLASS: Record<string, GroupBehavioralClass> = {
  // ── governing-board ──
  Board: 'governing-board',
  'Government Advisory Council': 'governing-board',

  // ── oversight-committee (governance + technical hybrid) ──
  TSC: 'oversight-committee',
  'Technical Steering Committee': 'oversight-committee',
  'Technical Advisory Committee': 'oversight-committee',
  'Technical Oversight Committee': 'oversight-committee',
  'Legal Committee': 'oversight-committee',
  'Finance Committee': 'oversight-committee',
  'Code of Conduct': 'oversight-committee',
  'Product Security': 'oversight-committee',

  // ── working-group (task-oriented collaboration) ──
  'Working Group': 'working-group',
  'Expert Group': 'working-group',
  Committers: 'working-group',
  Maintainers: 'working-group',

  // ── special-interest-group (community / discussion / marketing outreach) ──
  'Special Interest Group': 'special-interest-group',
  'Technical Mailing List': 'special-interest-group',
  Newsletter: 'special-interest-group',
  'Marketing Committee/Sub Committee': 'special-interest-group',
  'Marketing Mailing List': 'special-interest-group',
  'Marketing Oversight Committee/Marketing Advisory Committee': 'special-interest-group',

  // ── ambassador-program (evangelism / referral / outreach campaigns) ──
  Ambassador: 'ambassador-program',

  // ── other (catch-all) ──
  Other: 'other',
  Committee: 'other',
  'Formation Group': 'other',
};

export const BEHAVIORAL_CLASS_CONFIG: Record<GroupBehavioralClass, BehavioralClassDisplayConfig> = {
  'governing-board': {
    label: 'Boards',
    icon: 'fa-light fa-gavel',
    color: 'text-violet-700',
    bgColor: 'bg-violet-50',
  },
  'oversight-committee': {
    label: 'Oversight',
    icon: 'fa-light fa-shield-check',
    color: 'text-emerald-700',
    bgColor: 'bg-emerald-50',
  },
  'working-group': {
    label: 'Working Groups',
    icon: 'fa-light fa-users-gear',
    color: 'text-amber-700',
    bgColor: 'bg-amber-50',
  },
  'special-interest-group': {
    label: 'SIGs',
    icon: 'fa-light fa-comments',
    color: 'text-blue-700',
    bgColor: 'bg-blue-50',
  },
  'ambassador-program': {
    label: 'Ambassadors',
    icon: 'fa-light fa-megaphone',
    color: 'text-rose-700',
    bgColor: 'bg-rose-50',
  },
  other: {
    label: 'Other',
    icon: 'fa-light fa-layer-group',
    color: 'text-gray-700',
    bgColor: 'bg-gray-50',
  },
};

/** Colour role of each behavioral class, matching the hues of {@link BEHAVIORAL_CLASS_CONFIG}; drives the Groups type tab dots. */
export const BEHAVIORAL_CLASS_TONE: Record<GroupBehavioralClass, UiTone> = {
  'governing-board': 'feature',
  'oversight-committee': 'success',
  'working-group': 'warning',
  'special-interest-group': 'accent',
  'ambassador-program': 'danger',
  other: 'neutral',
};

/** The redesigned group page's label and icon per tab, in its order; a tab missing here is hidden, Settings stays until the drawer ships. */
export const GROUP_DETAIL_TABS: Partial<Record<CommitteeTab, GroupDetailTabDisplay>> = {
  overview: { label: 'Activity', icon: 'fa-light fa-wave-pulse' },
  members: { label: 'Members', icon: 'fa-light fa-users' },
  meetings: { label: 'Meetings', icon: 'fa-light fa-calendar' },
  votes: { label: 'Votes', icon: 'fa-light fa-check-to-slot' },
  surveys: { label: 'Surveys', icon: 'fa-light fa-clipboard-list' },
  documents: { label: 'Documents', icon: 'fa-light fa-folder-open' },
  settings: { label: 'Settings', icon: 'fa-light fa-gear' },
};

/** Roles listed under Leadership in the redesigned group page's right column, in order. */
export const GROUP_LEADERSHIP_ROLES: CommitteeMemberRole[] = [
  CommitteeMemberRole.CHAIR,
  CommitteeMemberRole.VICE_CHAIR,
  CommitteeMemberRole.LEAD,
  CommitteeMemberRole.SECRETARY,
];

/** Engagement rows in the group page's right column, in order; the component fills in the values. */
export const GROUP_ENGAGEMENT_ROWS: Pick<GroupDetailEngagementRow, 'key' | 'label' | 'icon' | 'tip'>[] = [
  {
    key: 'attendance',
    label: 'Attendance Rate',
    icon: 'fa-light fa-chart-line',
    tip: 'Share of invited meetings attended by roster members in the selected period. Includes Emeritus seats; excludes non-voting LF Staff seats.',
  },
  {
    key: 'active',
    label: 'Active Members',
    icon: 'fa-light fa-user-check',
    tip: 'Both active count and the total shown here exclude Emeritus and non-voting LF Staff seats — see the committee roster for the full member count',
  },
  {
    key: 'at-risk',
    label: 'At Risk',
    icon: 'fa-light fa-triangle-exclamation',
    tip: 'Members with low attendance, or none despite being invited, in the selected period.',
  },
];

/** Width of the group page's info drawer, in px. */
export const GROUP_DETAIL_INFO_DRAWER_WIDTH = 400;

/** Groups shown per batch on the redesigned Groups page; scrolling near the end shows the next batch. */
export const GROUPS_HOME_PAGE_SIZE = 20;

/** No filters applied on the redesigned Groups page. */
export const GROUPS_HOME_DEFAULT_FILTERS: GroupsHomeFilters = { scope: null, voting: null, joinMode: null };

/** Join mode filter options on the redesigned project and foundation Groups pages, in order. */
export const GROUPS_JOIN_MODE_FILTER_ORDER: JoinMode[] = ['open', 'application', 'invite_only', 'closed'];

/** Width of the redesigned Groups page Filters popover above phone width, in px. */
export const GROUPS_HOME_FILTERS_PANEL_WIDTH = 344;

/** Rows per page of the redesigned group Members table. */
export const GROUP_MEMBERS_PAGE_SIZE = 10;

/** Badge tone per permission on the redesigned group Members table. */
export const GROUP_PERMISSION_TONE: Record<CommitteePermissionLevel, UiTone> = { manage: 'success', review: 'accent', member: 'neutral' };

/** Switch options of the redesigned group Members table; At Risk shows only with engagement data. */
export const GROUP_MEMBER_VIEWS: CommitteeMemberFilterChip[] = ['all', 'voting', 'observers', 'chairs', 'atRisk'];

/** Columns the redesigned group Members table sorts by; Meetings and Engagement don't sort. */
export const GROUP_MEMBER_SORT_FIELDS: CommitteeMemberSortField[] = ['name', 'organization', 'role', 'votingStatus', 'permission'];

/** Chip prefix per Members filter. */
export const GROUP_MEMBER_FILTER_PREFIX: Record<GroupMemberFilterKey, string> = {
  role: 'Role:',
  votingStatus: 'Voting Status:',
  organization: 'Company:',
  period: 'Period:',
};

/** View switch of the redesigned group Meetings tab. */
export const GROUP_MEETING_VIEWS: GroupListToolbarView[] = [
  { value: 'list', label: 'List' },
  { value: 'calendar', label: 'Calendar' },
];

/** Time filter of the redesigned group Meetings tab list. */
export const GROUP_MEETING_TIME_OPTIONS: GroupListToolbarView[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
];

/** Navigation state for links from the redesigned Groups page, so the group page shows "Groups" as its back link. */
export const GROUPS_HOME_LINK_STATE = { backLabel: 'Groups', fromMeLens: true } as const;

/** How long Undo stays offered after a withdraw or decline on the Groups page. */
export const GROUPS_HOME_UNDO_MS = 8000;

/**
 * Max concurrent requests in the committee invite and member fan-outs: the Add Member dialog's bulk invites and
 * direct adds, the member import's invite cleanup, the create/edit wizard's staged invites and CSV member lookups,
 * and the server's invite account reconcile (#7277), which runs its auth-service `email_to_username` lookups and
 * upstream revoke DELETEs in batches of this size. Those lookups spend the Auth0 Management API quota shared with
 * login and profile flows, so raising this also raises the server's burst rate against that quota.
 */
export const COMMITTEE_INVITE_CONCURRENCY = 5;

/** localStorage key persisting the My Groups list↔card view toggle. Browser-only: written behind isPlatformBrowser (persistViewMode), read from afterNextRender post-hydration (restoreViewMode) — both in committee-dashboard.component.ts. */
export const GROUPS_VIEW_MODE_STORAGE_KEY = 'lfx:groups-view-mode';

/** Fallback label for a foundation-level bucket in All Groups foundation-grouping, used only if a foundation-owned committee has neither project_name nor foundation_name populated. */
export const FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL = 'Foundation';

/** Catch-all bucket label for committees that resolve to no usable project/foundation label at all. Always sorts last. */
export const OTHER_GROUPS_LABEL = 'Other Groups';

/** Cards revealed per "Show more" click on the My Groups card grid — a grid-friendly count (divisible by 1/2/3/4 columns). */
export const GROUPS_CARD_GRID_PAGE_SIZE = 12;

/**
 * Short TTL for the committee-detail cache — just long enough for the writerGuard
 * project probe and CommitteeManageComponent's immediate refetch to share one request, without
 * serving stale data across edits (write paths evict explicitly). Mirrors MEETING_DETAIL_CACHE_TTL_MS.
 */
export const COMMITTEE_DETAIL_CACHE_TTL_MS = 10 * 1000;

/**
 * Icon-tile tints for the Groups dashboard engagement stat cards (LFXV2-1711). A dedicated constant
 * rather than reusing `ORG_MEETINGS_KPI_ICON_CLASS`'s coincidentally-identical values: this package's
 * classes aren't scanned by `apps/lfx-one/tailwind.config.js`'s `content` glob, so they must be
 * spread into its `safelist` explicitly (see the Tailwind config comment) — coupling to an unrelated
 * constant's values would silently break if that constant ever changed.
 */
export const GROUPS_ENGAGEMENT_ICON_CLASS = {
  activeMembers: 'bg-violet-100 text-violet-600',
  meetingsThisMonth: 'bg-amber-100 text-amber-600',
} as const;

/**
 * Routes a group details page can return to, including the Profile page (#6086). The page reads `backPath` from navigation
 * state, so an unknown value must fall back to `/groups` rather than navigate anywhere arbitrary.
 */
export const COMMITTEE_BACK_PATHS: readonly string[] = ['/groups', '/profile', '/surveys', '/votes', '/mailing-lists', '/meetings', '/documents'];

/** How often the Members tab re-evaluates which pending invitations have expired while it stays open. */
export const COMMITTEE_INVITE_EXPIRY_TICK_MS = 60 * 1000;

/**
 * Per-user budget for the Add Member dialog's exact-email LF account lookup
 * (`POST /api/committees/:id/members/account-lookup`, #7229). Each call is an auth-service
 * `email_to_username` request, which has no rate limit of its own and spends the Auth0 Management
 * API quota shared with login and profile flows, and a manager typing full addresses stays far
 * below this pace.
 */
export const COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX = 30;

/**
 * Wall-clock budget for one Add Member exact-email LF account lookup (#7229). The BFF answers only after
 * auth-service `email_to_username` and then `user_metadata.read`, each of which can wait up to
 * `NATS_CONFIG.REQUEST_TIMEOUT` when the responder is slow, and the dialog shows its group search results
 * only once the lookup settles. Past the budget the lookup resolves `null`, so the group rows still render
 * (same pattern as `FORMATION_PEOPLE_ENRICHMENT_BUDGET_MS`).
 */
export const COMMITTEE_MEMBER_ACCOUNT_LOOKUP_BUDGET_MS = 4000;

/**
 * Per-list cap for the Add Member dialog's invite account reconcile (#7277): `member_emails` and
 * `invite_uids` each hold at most this many entries. Every entry is one auth-service `email_to_username`
 * lookup, so the cap bounds the Auth0 Management API spend of one call.
 */
export const COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS = 100;

/**
 * Wall-clock budget for one invite account reconcile call (#7277). Past it the dialog stops waiting, warns that
 * it couldn't check every pending invitation and closes; the members are already added.
 */
export const COMMITTEE_INVITE_ACCOUNT_RECONCILE_BUDGET_MS = 15000;

/**
 * Server-side budget for one invite account reconcile call (#7277), measured from when the BFF starts it. No
 * new lookup or revoke batch starts once it has passed, and the work it skips counts as `unresolved`, so the
 * dialog warns. It sits below `COMMITTEE_INVITE_ACCOUNT_RECONCILE_BUDGET_MS` by more than one
 * `NATS_CONFIG.REQUEST_TIMEOUT` lookup batch, so the server stops issuing revokes before the dialog stops waiting.
 */
export const COMMITTEE_INVITE_ACCOUNT_RECONCILE_SERVER_BUDGET_MS = 8000;

/**
 * Per-user budget for `POST /api/committees/:id/invites/account-reconcile` (#7277). It caps requests, not
 * lookups: one call can resolve up to `COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS` member and as many invite
 * emails, so this allows up to about 2,000 directory lookups per user per minute per pod, well above the
 * single-email account lookup's 30. The call needs the group's write permission and returns counts only.
 */
export const COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_MAX = 10;

/**
 * Tooltip on the Members tab's "Manager (inherited)" and "Reviewer (inherited)" tags (#7277). The permission
 * comes from the project or foundation permissions (`inherited_writers` / `inherited_auditors`), not from
 * group membership, so the copy says adding someone to the group did not grant it.
 */
export const COMMITTEE_INHERITED_PERMISSION_TOOLTIP =
  "Comes from this person's project or foundation permissions. Adding someone to a group doesn't grant a permission.";

/** Tooltip on a "Manager (inherited)" tag that comes only from the formation team's global grant (#7742). */
export const COMMITTEE_FORMATION_TEAM_PERMISSION_TOOLTIP =
  "Comes from the LF formation team, which can manage every group. Adding someone to a group doesn't grant a permission.";

/**
 * Add Member search placeholder for a manager (#7346): names searches cover only the groups the user
 * can see, while a full email also runs the exact-email LF account lookup.
 */
export const ADD_MEMBER_SEARCH_PLACEHOLDER_MANAGER = 'Search groups you can see by name or LF username, or enter a full email…';

/** Add Member search placeholder for a member who can only invite (#7346). */
export const ADD_MEMBER_SEARCH_PLACEHOLDER = 'Search groups you can see by name, LF username or email…';

/** Add Member helper line, shown to managers only, for the exact-email LF account lookup (#7346). */
export const ADD_MEMBER_SEARCH_LOOKUP_HELP = 'Enter a full email to also find their LF account.';

/**
 * What a member with no company is stored as (#7730): committee-service accepts the v1 placeholder account id as an
 * explicit "no company", clears the id and keeps this name. Never show it; use `getCommitteeCompanyName`.
 */
export const NO_COMPANY_ORGANIZATION_NAME = 'Individual - No Account';

/** Organization payload that records a member as having no company, even in a group that requires one (#7730). */
export const NO_COMPANY_ORGANIZATION: Readonly<CommitteeOrganizationReference> = {
  id: FORMATION_V1_PLACEHOLDER_ACCOUNT_ID,
  name: NO_COMPANY_ORGANIZATION_NAME,
  website: null,
};

/** Member form note replacing the "Individual" checkbox when the seat comes from a company's membership (#7730). */
export const MEMBERSHIP_SEAT_COMPANY_NOTE = 'Members appointed by Membership Entitlement must have a company.';

/** Checkbox label, and what lists show in place of a company name, for a member with no company (#7730). */
export const NO_COMPANY_LABEL = 'Individual';
