// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal } from '@angular/core';

import type { ACCOUNT_SETTINGS_SECTIONS, PERSONAL_INFORMATION_FIELD_LIMITS } from '../constants/profile.constants';
import type { Badge } from './badge.interface';
import type { UiTone } from './uikit.interface';
import type { UserMetadata } from './user-profile.interface';

/**
 * Developer settings token info returned by GET /api/profile/developer.
 *
 * `token` is the user's v2 OIDC session token (audience PCC_AUTH0_AUDIENCE).
 */
export interface DeveloperTokenInfo {
  token: string;
  type: string;
}

/** One page in the Account & Settings left nav and on its landing page (#6067). */
export interface AccountSettingsNavItem {
  /** Route segment under `/account`, e.g. `identities`. */
  route: string;
  label: string;
  /** Font Awesome classes for the nav item and the landing row's tile. */
  icon: string;
  /** One-line description shown on the landing page. */
  blurb: string;
}

/** How a profile pill draws its 48px picture: `logo` sits in a ringed tile, `image` (a badge) stands on its own. */
export type ProfilePillTile = 'logo' | 'image';

/** One section of the settings page: Email settings, Password or Developer settings. */
export type AccountSettingsSection = (typeof ACCOUNT_SETTINGS_SECTIONS)[keyof typeof ACCOUNT_SETTINGS_SECTIONS];

/**
 * An Account & Settings page with fields the header save bar saves and reverts (#6070). The page registers itself with
 * `AccountUnsavedChangesService` while it is shown.
 */
/**
 * A profile change kept in session storage while a Flow C redirect authorizes it. The shell that the redirect returns to replays
 * `userMetadata`; `avatarPending` asks the user to pick the photo again, since a file can't be kept, `avatarRemovalPending`
 * asks them to select Remove photo again, and `primaryEmailPending` asks them to use Make Primary on the new email.
 */
export interface PendingProfileSave {
  savedAt: number;
  userMetadata?: Partial<UserMetadata>;
  avatarPending?: boolean;
  avatarRemovalPending?: boolean;
  primaryEmailPending?: boolean;
}

/** A Linux.com forwarding address chosen on Account & Settings, kept while its save leaves for Flow C. */
export interface PendingLinuxForward {
  savedAt: number;
  forwardTo: string;
}

/** A Personal information field that has a length limit. */
export type PersonalInformationLimitedField = keyof typeof PERSONAL_INFORMATION_FIELD_LIMITS;

export interface AccountPageForm {
  /** True while the fields differ from what is saved. */
  dirty: Signal<boolean>;
  /** True while a save is in flight. */
  saving: Signal<boolean>;
  save(): void;
  /** Puts the fields back to what is saved. */
  revert(): void;
}

/** A path plus the optional `#fragment` it lands on. */
export interface AccountSettingsTarget {
  path: string;
  fragment?: string;
}

/** A labelled group of Account & Settings pages ("Account", "Settings"). */
export interface AccountSettingsNavGroup {
  /** Stable key for tracking and test ids. */
  id: string;
  label: string;
  items: AccountSettingsNavItem[];
}

/**
 * Profile tab configuration for the profile layout navigation
 */
export interface ProfileTab {
  id: string;
  label: string;
  route: string;
  icon?: string;
  visible?: boolean; // For role-based visibility (future)
}

/**
 * Connected identity provider types
 */
export type IdentityProvider = 'github' | 'gitlab' | 'linkedin' | 'google' | 'email' | 'lfid';

/**
 * Connected identity for the Overview tab
 */
export interface ConnectedIdentity {
  id: string;
  provider: IdentityProvider;
  identifier: string;
  verified: boolean;
  icon?: string;
}

/**
 * Profile header data displayed in the profile layout card
 * Extends and normalizes the UserMetadata for display purposes
 */
export interface ProfileHeaderData {
  firstName: string;
  lastName: string;
  username: string;
  email?: string;
  jobTitle?: string;
  organization?: string;
  city?: string;
  stateProvince?: string;
  country?: string;
  address?: string;
  postalCode?: string;
  phoneNumber?: string;
  tshirtSize?: string;
  aboutMe?: string;
  /** Account join date (ISO), for the "Member since" label. See #2836/#2837. */
  createdAt?: string;
}

/**
 * Skill item for skill management
 */
export interface ProfileSkill {
  id: string;
  name: string;
  category?: string;
}

/**
 * Verification choice for identity verification dialog
 */
export type VerificationChoice = 'yes' | 'no' | undefined;

/**
 * Map of identity ID to verification choice
 */
export type VerificationChoices = Record<string, VerificationChoice>;

/**
 * Map of identity ID to contribution count
 */
export type ContributionCounts = Record<string, number>;

/**
 * Work experience verification status
 */
export type WorkExperienceStatus = 'Verified' | 'Unverified' | 'Suggested';

/**
 * Work experience entry for Work Experience tab
 */
export interface WorkExperience {
  id: string;
  organization: string;
  organizationId?: string;
  role?: string;
  startDate: string;
  endDate?: string;
  status: WorkExperienceStatus;
}

/**
 * Email option for email preference dropdowns
 */
export interface EmailOption {
  label: string;
  value: string | null;
}

/** What the work experience form closes with: the entered values, with the company's resolved id once it has one. */
export interface WorkExperienceFormResult {
  organization: string;
  organizationId: string;
  domain: string;
  role: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  currentlyWorkHere: boolean;
}

/**
 * Dialog data for add/edit work experience form
 */
export interface WorkExperienceFormDialogData {
  mode: 'add' | 'edit';
  experience?: WorkExperience;
}

// --- Attribution Tab Redesign Types ---

/**
 * Role types for attribution affiliations
 */
export type AffiliationRole = 'Contributor' | 'Maintainer';

/**
 * How the role was determined
 */
export type AffiliationRoleSource = 'cdp-detected' | 'repo-file' | 'user-confirmed' | 'user-overridden';

/**
 * Human-readable labels for affiliation sources
 */
export type AffiliationSourceLabel = 'Confirmed by user' | 'Derived from work experience' | 'Repository file';

/**
 * Source type for affiliations
 */
export type AffiliationSourceType = 'inferred' | 'repo-file' | 'user-confirmed' | 'user-overridden';

/**
 * Source for work experience entries
 */
export type WorkExperienceSource = 'manual' | 'cdp-enriched';

/**
 * Time-bound affiliation within a project
 */
export interface AffiliationSegment {
  id: string;
  role: AffiliationRole;
  roleSource: AffiliationRoleSource;
  organization: string;
  organizationLogo?: string;
  startDate: string;
  endDate?: string;
  sourceLabel: AffiliationSourceLabel;
  sourceType: AffiliationSourceType;
  needsConfirmation: boolean;
  /** The repository file a `repo-file` role was read from, for its Source link: only an http(s) address. */
  roleSourceUrl?: string;
}

/**
 * Groups affiliation segments under a project
 */
export interface ProjectGroup {
  id: string;
  projectName: string;
  projectLogo?: string;
  segments: AffiliationSegment[];
  disabledOrgSuggestions?: DisabledOrgSuggestion[];
}

/**
 * Flattened row for rendering affiliations in lfx-table.
 * Each row represents one segment with metadata about its position within the group.
 */
export interface FlatAffiliationRow {
  group: ProjectGroup;
  segment: AffiliationSegment;
  isFirstSegment: boolean;
  isLastSegmentInGroup: boolean;
  isLastGroup: boolean;
  isPlaceholder?: boolean;
}

/**
 * Work experience entry with source tracking
 */
export interface WorkExperienceEntry {
  id: string;
  organization: string;
  organizationId?: string;
  organizationLogo?: string;
  jobTitle: string;
  startDate: string;
  endDate?: string;
  source: WorkExperienceSource;
  cdpSource?: string;
  needsReview?: boolean;
}

/**
 * Request body sent from frontend to BFF for creating/updating work experience
 */
export interface WorkExperienceCreateUpdateBody {
  organizationId: string;
  jobTitle: string;
  source: string;
  startDate: string;
  endDate?: string | null;
}

/**
 * Full request body sent from BFF to CDP API for creating/updating work experience
 * Includes verified/verifiedBy fields injected by the backend
 */
export interface CdpWorkExperienceRequest {
  organizationId: string;
  jobTitle: string;
  source: string;
  startDate: string;
  endDate?: string | null;
  verified: boolean;
  verifiedBy: string;
}

/**
 * Disabled org suggestion derived from non-project-type affiliations
 * Shown as toggled-off cards in the affiliation timeline dialog
 */
export interface DisabledOrgSuggestion {
  organizationName: string;
  organizationId: string;
  organizationLogo?: string;
  earliestStartDate: string;
  latestEndDate?: string;
}

/**
 * Timeline data for a single project in the affiliation timeline dialog
 */
export interface TimelineProjectData {
  projectName: string;
  segments: AffiliationSegment[];
  disabledOrgSuggestions?: DisabledOrgSuggestion[];
}

/**
 * Work experience timeline entry for the affiliation timeline dialog
 */
export interface TimelineWorkExperience {
  organization: string;
  color: string;
  startDate: string;
  endDate: string | null;
}

/**
 * Project affiliation entry in work experience confirmation dialog
 */
export interface WorkExperienceProjectAffiliation {
  id: string;
  projectName: string;
  projectLogo?: string;
  detectedRole: AffiliationRole;
  enabled: boolean;
}

/**
 * Work experience update detected by the system
 */
export interface WorkExperienceUpdate {
  id: string;
  organization: string;
  organizationLogo?: string;
  jobTitle: string;
  startDate: string;
  endDate?: string;
  status: 'New' | 'Updated';
  projectAffiliations: WorkExperienceProjectAffiliation[];
}

/**
 * A project affiliation that the user disabled during work experience confirmation
 */
export interface DisabledAffiliation {
  projectName: string;
  organization: string;
}

/**
 * Result emitted when the user confirms work experience updates
 */
export interface WorkExperienceConfirmationResult {
  disabledAffiliations: DisabledAffiliation[];
}

/**
 * Data passed to the maintainer confirmation dialog
 */
export interface MaintainerConfirmationDialogData {
  projectName: string;
}

/**
 * Result from the maintainer confirmation dialog
 */
export type MaintainerConfirmationResult = 'maintainer' | 'contributor';

/**
 * Social identity providers supported for OAuth verification flow
 */
export type SocialProvider = 'github' | 'gitlab' | 'google' | 'linkedin';

/**
 * Pending social connection stored in session during Flow C chain
 */
export interface PendingSocialConnect {
  provider: SocialProvider;
  returnTo: string;
}

/**
 * Identity provider option for the Add Account dialog
 */
export interface IdentityProviderOption {
  id: IdentityProvider;
  name: string;
  description: string;
  icon: string;
}

/**
 * Dialog data for adding a new identity account
 */
export interface AddAccountDialogData {
  existingProviders: IdentityProvider[];
  /**
   * When set, only these providers are offered. The Identities tab omits this and shows
   * every option; mentorship Connect only needs GitHub and LinkedIn, because choosing Email
   * here would send Flow C to `/profile/emails` and abandon the registration form.
   */
  allowedProviders?: IdentityProvider[];
}

/**
 * Result from the add account dialog
 */
export interface AddAccountDialogResult {
  provider: IdentityProvider;
  identifier: string;
}

/**
 * Dialog data for verifying an identity
 */
export interface VerifyIdentityDialogData {
  identity: ConnectedIdentityFull;
}

/**
 * Dialog data for removing an identity
 */
export interface RemoveIdentityDialogData {
  identity: ConnectedIdentityFull;
}

/**
 * Identity verification state
 */
export type IdentityState = 'verified' | 'unverified';

/**
 * Full connected identity for the Identities tab
 */
export interface ConnectedIdentityFull {
  id: string;
  provider: IdentityProvider;
  // CDP's identity type (distinct from `provider`, which the server can rewrite — e.g. a
  // Google-cross-matched CDP email row keeps `type: 'email'` while `provider` becomes 'google').
  type: CdpIdentityType;
  identifier: string;
  state: IdentityState;
  icon: string;
  isPrimary?: boolean;
  verifiedBy?: string;
  verifiedOn?: string;
  contributions?: number;
  auth0UserId?: string;
}

/**
 * Data passed to the affiliation timeline dialog
 */
export interface AffiliationTimelineDialogData {
  projects: TimelineProjectData[];
  startProjectIndex?: number;
  workExperience?: WorkExperienceEntry[];
}

/**
 * What the affiliation timeline dialog closes with on save: the edited projects
 */
export interface AffiliationTimelineResult {
  projects: TimelineProjectData[];
}

/**
 * Editable period within an affiliation org card (dialog internal state)
 */
export interface AffiliationEditPeriod {
  id: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  isPresent: boolean;
  // Index into the org's weWindows that this period was seeded from. Scopes the period's
  // year dropdown to that single stint. Undefined for manually-added / segment-derived periods.
  windowIndex?: number;
}

/**
 * A single work-history stint window (one employment period at an org).
 * An org can have several when the user worked there across multiple stints.
 */
export interface AffiliationWorkWindow {
  startDate: string; // "Mon YYYY"
  endDate?: string; // "Mon YYYY"; undefined = present/ongoing
}

/**
 * Validation errors for an editable affiliation period (dialog internal state)
 */
export interface AffiliationPeriodErrors {
  outsideWorkExperience: boolean;
  startAfterEnd: boolean;
  // Period has a start but is neither "Present" nor given a complete end date — would otherwise
  // save as open-ended and bypass the work-history window constraint.
  incompleteEnd: boolean;
}

/**
 * Organization edit state for the affiliation timeline dialog
 */
export interface AffiliationEditOrg {
  organization: string;
  organizationLogo?: string;
  enabled: boolean;
  periods: AffiliationEditPeriod[];
  // One window per work-history stint at this org. Empty = no work-history constraint
  // (e.g. orgs known only from existing confirmed affiliations, or "Independent").
  weWindows: AffiliationWorkWindow[];
  // Compact "earliest start – latest end" summary across all stints, shown in the card header.
  rangeLabel?: string;
}

/**
 * Positioned segment for date-based timeline rendering
 */
export interface PositionedSegment {
  segment: AffiliationSegment;
  leftPercent: number;
  widthPercent: number;
  color: string;
}

/**
 * Profile auth status response for Flow C management token
 */
export interface ProfileAuthStatus {
  authorized: boolean;
  configured: boolean;
}

/**
 * Request body for PATCH /v1/members/{memberId}/project-affiliations/{projectId}
 * Sends the full CDP project shape so the backend can overwrite the entire project record.
 */
export interface ProjectAffiliationPatchBody {
  id: string;
  projectSlug: string;
  verified: boolean;
  verifiedBy: string;
  affiliations: CdpProjectAffiliationEntry[];
}

// --- CDP (Community Data Platform) Identity Types ---

/**
 * CDP member resolve request body
 */
export interface CdpResolveRequest {
  lfids: string[];
  emails?: string[];
}

/**
 * CDP member resolve response
 * @description `memberId` is absent when CDP has no member for the requested
 * LFID/emails — a successful (200) resolve can legitimately yield no member.
 */
export interface CdpResolveResponse {
  memberId?: string;
}

/**
 * Request body for creating a new member in CDP
 * @description Used when a resolve call finds no existing member — either a 404
 * ("Member not found") or a successful response with no member ID — so a member is
 * created seeded with the user's identities (e.g. their LFID).
 */
export interface CdpCreateMemberRequest {
  displayName: string;
  identities: CdpCreateIdentityRequest[];
}

/**
 * CDP identity type — distinguishes whether the identity's value is an email
 * address or a platform username/handle. Returned by the CDP identities API
 * and required on create.
 */
export type CdpIdentityType = 'email' | 'username';

/**
 * Raw identity from CDP API response
 */
export interface CdpIdentityRaw {
  id: string;
  value: string;
  platform: string;
  // Optional to tolerate legacy CDP rows that pre-date the field; backend
  // derives a fallback by inspecting the value's shape (email vs username)
  // in cdp.service.ts when absent.
  type?: CdpIdentityType;
  verified: boolean;
  verifiedBy?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * CDP identities API response envelope
 */
export interface CdpIdentitiesResponse {
  identities: CdpIdentityRaw[];
}

/**
 * Request body for creating a new identity in CDP
 */
export interface CdpCreateIdentityRequest {
  value: string;
  platform: string;
  type: CdpIdentityType;
  source: string;
  verified: boolean;
  verifiedBy: string;
}

/**
 * Mapped identity for frontend display
 */
export interface CdpIdentity {
  id: string;
  platform: string;
  type: CdpIdentityType;
  value: string;
  verified: boolean;
  verifiedBy?: string | null;
  source: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
}

// --- Auth0 Linked Identity Types ---

/**
 * Identity linked to the user's Auth0 account
 * Represents what the logged-in user actually owns (source of truth for ownership)
 */
export interface Auth0Identity {
  provider: string;
  user_id: string;
  connection: string;
  isSocial: boolean;
  profileData?: { email?: string; nickname?: string; name?: string; [key: string]: unknown };
}

/**
 * Display state for an identity after cross-referencing CDP with Auth0
 * - verified: owned by user and confirmed
 * - unverified: needs user verification
 * - hidden: belongs to another LFID merged into CDP, not shown
 */
export type IdentityDisplayState = 'verified' | 'unverified' | 'hidden';

/**
 * CDP identity enriched with Auth0 cross-reference data
 * Returned by the identities endpoint after applying display logic
 */
export interface EnrichedIdentity extends CdpIdentity {
  displayState: IdentityDisplayState;
  inAuth0: boolean;
  auth0UserId?: string;
  /** True on the single row representing the account's primary email; display-only. */
  isPrimary?: boolean;
}

/**
 * The account's primary email as reconciled into the identities list.
 * `verified` requires an IdP-verified session email (`getEffectiveEmail`); the auth-service primary
 * is then trusted even if it differs from that possibly stale session claim. A session-only fallback
 * is verified only when it matches that verified email (the target's stored email while impersonating).
 * Display-only — never written to CDP.
 */
export interface IdentitiesPrimaryEmail {
  email: string;
  verified: boolean;
}

// --- CDP Work Experience Types ---

/**
 * Raw work experience from CDP API response
 */
export interface CdpWorkExperience {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationLogo: string;
  jobTitle: string;
  verified: boolean;
  verifiedBy: string | null;
  source: string;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * CDP work experiences API response envelope
 */
export interface CdpWorkExperiencesResponse {
  memberId: string;
  workExperiences: CdpWorkExperience[];
}

// --- Email Verification NATS Types ---

/**
 * Response from NATS email verification send-code request
 */
export interface SendEmailVerificationResponse {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Successful no-op outcome of email OTP verification: the proven address is already connected to
 * the caller's own account, so nothing is linked.
 */
export type EmailVerificationStatus = 'already_connected';

/**
 * Email outcome appended to the Flow C callback's authorization-success redirect when a pending
 * email verification was replayed. Presentation-only — it carries no email, code, or token.
 * `already_linked` means the code was proven but the address is linked to an LFX account.
 */
export type EmailVerificationCallbackStatus = EmailVerificationStatus | 'retry_required' | 'already_linked';

/** Private, short-lived callback context. Contains only the caller's proven address, never an OTP/token. */
export interface LinkedEmailSupportContext {
  email: string;
  expiresAt: number;
}

/** One-shot authenticated response; unavailable/expired context returns an empty object. */
export interface LinkedEmailSupportDraft {
  email?: string;
}

/**
 * Response from NATS email OTP verification request. A new-address success carries the identity
 * token for linking; an own-account success carries only `status` and no tokens.
 */
export interface VerifyEmailOtpNatsResponse {
  success: boolean;
  data?: {
    access_token?: string;
    id_token?: string;
    scope?: string;
    expires_in?: number;
    token_type?: string;
    /** Upstream value, unvalidated — compare against the exact `EmailVerificationStatus`. */
    status?: string;
  };
  message?: string;
  error?: string;
}

/**
 * Response from NATS user identity link request
 */
export interface LinkIdentityNatsResponse {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Response from NATS user identity unlink request
 */
export interface UnlinkIdentityNatsResponse {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Response from NATS password reset link request
 */
export interface ResetPasswordLinkNatsResponse {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Response from NATS user identity list request
 */
export interface ListIdentitiesNatsResponse {
  success: boolean;
  data?: Auth0Identity[];
  message?: string;
  error?: string;
}

/**
 * Combined response from verify OTP + link identity flow
 */
export interface VerifyAndLinkEmailResponse {
  success: boolean;
  /** Set only when the address was already connected to the caller's account; absent on a new link. */
  status?: EmailVerificationStatus;
  message?: string;
  error?: string;
  authorize_url?: string;
}

// --- CDP Project Affiliation Types ---

/**
 * Role entry within a CDP project affiliation
 */
export interface CdpProjectAffiliationRole {
  id: string;
  role: string;
  startDate: string;
  endDate: string;
  repoUrl: string;
  repoFileUrl: string;
}

/**
 * Organization affiliation entry within a CDP project affiliation
 */
export interface CdpProjectAffiliationEntry {
  id?: string;
  organizationLogo: string;
  organizationId: string;
  organizationName: string;
  verified: boolean;
  verifiedBy: string;
  source: string;
  startDate: string;
  endDate: string | null;
  type: string;
}

/**
 * CDP project affiliation grouping projects with their roles and org affiliations
 */
export interface CdpProjectAffiliation {
  id: string;
  projectSlug: string;
  projectLogo: string;
  projectName: string;
  contributionCount: number;
  roles: CdpProjectAffiliationRole[];
  affiliations: CdpProjectAffiliationEntry[];
}

/** A badge as the Profile page's Recognitions section shows it (#6084). */
export interface ProfileRecognitionItem {
  badge: Badge;
  /** The Credly link, or null when it isn't an http(s) URL. */
  href: string | null;
  /** "Mon YYYY" the badge was issued. */
  issued: string;
}

/** A role the Profile page can show for a project (#6085): the hub's two, until the data carries more. */
export type ProfileInvolvementRole = 'Maintainer' | 'Contributor';

/** A project on the Profile page's Foundations & projects involvement section (#6085). */
export interface ProfileInvolvementItem {
  id: string;
  name: string;
  logo: string;
  role: ProfileInvolvementRole;
  /** True while any role in the project is still open. */
  current: boolean;
  /** "Since 2021" or "2019 – 2022"; '' when no date is known. */
  years: string;
  /** "Since Mar 2021" or "Jan 2019 – Jun 2022", for the card; '' when no date is known. */
  period: string;
  /** ISO start date, for sorting. */
  start: string;
}

/** Load state of the Profile page's Foundations & projects involvement section (#6085). */
export interface ProfileInvolvementState {
  loading: boolean;
  error: boolean;
  items: ProfileInvolvementItem[];
}

/** A group seat on the Profile page's Group participation section (#6086). */
export interface ProfileGroupItem {
  uid: string;
  /** Router commands to the group's page, and the project it opens under, as the Groups page links it. */
  commands: string[];
  queryParams: Record<string, string> | null;
  /** The card's accessible name: the group, then its org when known. */
  ariaLabel: string;
  /** The foundation or project the group belongs to, and its logo. */
  org: string;
  orgLogo: string;
  name: string;
  description: string;
  /** Board, Technical, Committee, Working group, or the group's own category. */
  type: string;
  typeTone: UiTone;
  /** The user's role in the group, e.g. "Chair" or "Member". */
  role: string;
  /** "12 members" or "1 member". */
  members: string;
}

/** Load state of the Profile page's Group participation section (#6086). */
export interface ProfileGroupsState {
  loading: boolean;
  error: boolean;
  items: ProfileGroupItem[];
}

/** What the Profile page's openprofile card knows of the public profile (#6083): `unknown` when the read failed. */
export type ProfileOpenprofileState = 'public' | 'private' | 'unknown';
