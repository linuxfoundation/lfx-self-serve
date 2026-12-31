// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal, Type } from '@angular/core';
import type { Observable } from 'rxjs';
import type { UiBadgeTone } from './uikit.interface';

import type {
  CLA_MANAGER_REQUEST_TYPES,
  GITHUB_CONNECTION_STATUSES,
  ORG_CLA_APPROVAL_CRITERIA,
  ORG_CLA_DESIGNEE_NOMINATION_OUTCOMES,
  ORG_CLA_DESIGNEE_REFUSALS,
  ORG_CLA_DETAIL_TABS,
  ORG_CLA_INVALIDATION_REASONS,
  ORG_CLA_MANAGER_REFUSALS,
  ORG_CLA_PERMISSION_ACTIONS,
  PROJECT_CLA_DETAIL_TABS,
  PROJECT_CLA_PAGE_TABS,
  PROJECT_REPOSITORIES_TABS,
} from '../constants/cla.constants';
import type { TagSeverity } from './components.interface';

// UI-facing shapes for the read-only "CLAs" view (Me lens → Profile tab).
// Normalized by the LFX One server from upstream EasyCLA signature records.
// See specs/001-easycla-ss-integration-fable/m1-my-cla/data-model.md.

export type ClaKind = 'ICLA' | 'ECLA';

/**
 * Agreement status shown in the UI:
 * - `valid`           — currently valid per EasyCLA's computed `valid` flag.
 * - `needs_attention` — approved, but no longer covered (ECLA only; ICLA never produces this).
 * - `revoked`         — the employer is flagged by sanctions screening. System-set, ECLA only,
 *                       and read-only: the producer already forces `valid` and `claManager`
 *                       false on these rows.
 * - `invalidated`     — the stored signature-approval flag is false or absent. This is a
 *                       different state from `revoked` and must never share its label: a CLA
 *                       manager removing someone from an approved list, a project manager
 *                       invalidating an ICLA from PCC, and a deleted CLA group all land here,
 *                       and none of them is a sanctions case.
 * - `unknown`         — coverage could not be evaluated (ECLA only; ICLA never produces this).
 *                       Rendered as plain-text "—", not a named pill.
 * - `superseded`      — reserved: an older document version than the CLA group's current.
 *                       Not produced today (the my-clas endpoint does not expose the
 *                       current version); kept for forward compatibility. If a row arrives
 *                       with this status, the UI renders a labeled "Superseded" pill.
 */
export type ClaStatus = 'valid' | 'needs_attention' | 'revoked' | 'invalidated' | 'unknown' | 'superseded';

export type ClaStatusReason = 'not_on_approval_list' | 'unknown';

/**
 * Platform the producer says this agreement was signed via (#1573).
 * `gerrit` is also the LF SSO / email-identified case — there is no separate `email` token.
 */
export type ClaSignedVia = 'github' | 'gitlab' | 'gerrit';

/** A single signed CLA shown in the CLAs list. */
export interface MyClaAgreement {
  /** EasyCLA signatureID — also the key for the PDF-URL endpoint. */
  id: string;
  kind: ClaKind;
  /**
   * CLA group name the agreement was signed against (the endpoint's `claGroupName`,
   * falling back to the CLA group UUID). This is NOT the Salesforce project name —
   * see `projectName`. Rendered as the subtext of the Project cell when a
   * `projectName` is present, and as the primary line when it is not.
   */
  claGroupName: string;
  /**
   * Salesforce project display name the CLA Group belongs to (a foundation-level CLA
   * Group resolves to its foundation). Undefined when upstream could not resolve it —
   * the Project cell then falls back to `claGroupName`. Rendered as the bold primary line.
   */
  projectName?: string;
  /** Project (or foundation) logo URL, when upstream resolved one. Undefined ⇒ show the fallback icon. */
  projectLogo?: string;
  /**
   * Salesforce project id the CLA Group maps to (producer `projectSFID`). Omitted on a
   * foundation-level group and when the mapping is unresolved.
   */
  projectSfid?: string;
  /** Salesforce foundation id (producer `foundationSFID`). Omitted when unresolved. */
  foundationSfid?: string;
  /**
   * CLA group UUID the agreement was signed against (producer `claGroupID`).
   * Omitted when upstream sent none. Display still uses `claGroupName`.
   */
  claGroupId?: string;
  /**
   * Whether the signed-in user is a CLA manager of the employer's CCLA for this CLA
   * group (producer `claManager`), always false on ICLA. This is the producer's own
   * manager resolution — do not re-derive it from the cla-managers endpoint (#1575).
   */
  claManager?: boolean;
  /** Employer company name — present for ECLA only. */
  companyName?: string;
  companySfid?: string;
  /** Signature id of the CCLA covering this ECLA — names the signing entity when one company holds several at a CLA group. */
  cclaSignatureId?: string;
  /**
   * RFC3339 instant the agreement was signed. A bare `YYYY-MM-DD` is accepted
   * and rendered as that UTC calendar day. Empty string when the producer sent
   * no date (`cla.service` normalizes the absent field).
   */
  signedOn: string;
  /**
   * Platform this agreement was signed via, when the producer sent one.
   * Omitted when the signature record has no identity, or when the token is not
   * a known `ClaSignedVia` value.
   */
  signedVia?: ClaSignedVia;
  /**
   * Username or email the agreement was signed as, when the producer sent one.
   * Empty-after-trim is treated as omitted.
   */
  signedAs?: string;
  status: ClaStatus;
  statusReason?: ClaStatusReason;
  /**
   * Producer `invalidatedAt` — stored invalidation instant. Omitted when the
   * producer sent none (legacy rows, or never invalidated). Empty after trim is
   * treated as omitted. Independent of `status`: a revoked ECLA can still carry
   * this date, because EasyCLA copies it before the sanctions override. The
   * Invalidated status note is `{Label} · {date}` only when this parses; a
   * wrong date is worse than none. Revoked notes read `flaggedAt` instead.
   */
  invalidatedAt?: string;
  /**
   * Producer `flaggedAt` — employer's stored sanctioned_date. Omitted when the
   * producer sent none. Empty after trim is treated as omitted. Feeds the
   * Revoked date note the same way `invalidatedAt` feeds Invalidated.
   */
  flaggedAt?: string;
  /** Signed document version, when exposed upstream (display only). */
  documentVersion?: string;
  /** True only for ICLA — ECLAs have no signed PDF and never offer download. */
  pdfAvailable: boolean;
}

/** Identity-resolution summary — counts and flags only, never raw EasyCLA IDs. */
export interface MyClasIdentitySummary {
  /** Number of EasyCLA user records matched to the session identity. */
  matchedUserIds: number;
  /** True when resolution found no records ⇒ show "history may be incomplete" hint. */
  unmatched: boolean;
  /** False ⇒ show "Don't see your CLAs? Link your GitHub account" CTA. */
  githubLinked: boolean;
}

/** Response for `GET /api/me/clas`. */
export interface MyClasResponse {
  /** Agreements sorted by `signedOn` descending. */
  agreements: MyClaAgreement[];
  identity: MyClasIdentitySummary;
}

/** View state for the CLAs tab: the last response (or null), plus load/error flags. */
export interface MyClasState {
  data: MyClasResponse | null;
  error: boolean;
  loaded: boolean;
}

/** Response for `GET /api/me/clas/:signatureId/pdf-url`. */
export interface PdfUrlResponse {
  /** Short-lived presigned S3 URL (~15 min TTL). */
  url: string;
  /**
   * Lifetime upstream reported for the URL. Optional because not every upstream document
   * endpoint returns one, and omitting it is honest where `0` would tell a consumer the URL
   * has already expired. Absent means unknown, not immediate expiry.
   */
  expiresInSeconds?: number;
}

/** Why a CLA Group matched the search term (#1250 `cla-search-result.matchTypes`). */
export type ClaGroupMatchType = 'claGroup' | 'project' | 'organization' | 'repository';

/** Where a CLA Group's repositories are hosted. */
export type ClaGroupOrgSource = 'github' | 'gitlab' | 'gerrit';

/**
 * A repository-hosting organization linked to a CLA Group: a GitHub organization, a GitLab
 * group, or a Gerrit instance.
 *
 * A source being **present** here is evidence, and `claSignRoute` reads it to decide which
 * identity the sign step offers. A source being **absent** is not evidence of anything: an
 * empty list means nothing is linked or nothing resolved, not "not on GitHub". CLA Groups in
 * that state are searchable by name and signable today, so a rule shaped "no GitHub
 * organization ⇒ not GitHub" would misroute them. Read presence only.
 */
export interface ClaGroupOrg {
  /** Organization, group, or Gerrit instance name. */
  name: string;
  source: ClaGroupOrgSource;
  /** Omitted when the source record carries none. */
  url?: string;
}

/**
 * A CLA Group the contributor can choose to sign against (Sign CLA hand-off, #1251).
 *
 * The hand-off needs `claGroupId`, `organizations` to pick the GitHub / Gerrit / GitLab route,
 * plus `iclaEnabled` / `cclaEnabled` on the Gerrit route, where they decide the contract type and
 * whether the contributor is asked for it (#2066). Every other field is here so the picker can
 * show which group this is and why it matched. Consumers MUST ignore unknown fields rather than
 * validate exhaustively, so the search can keep enriching this without touching the hand-off —
 * but those three are not that kind of field. When both enablement flags are absent, that reads
 * as both disabled and resolves to `none`, so a mapper that drops them makes every Gerrit
 * hand-off fail with "Could not start signing" rather than degrading the display. That is the
 * intended failure: #2066 was a wrong agreement signed silently, and stopping is the safer end.
 *
 * Both display names are optional because the producer omits each independently: `projectName`
 * when the group maps to several projects with no foundation marker, `claGroupName` when the
 * group record could not be resolved. A result with neither is still selectable.
 */
export interface ClaGroupOption {
  /** Must be a real CLA Group UUID: the Contributor Console fetches the project by it. */
  claGroupId: string;
  /** Primary line in the picker. */
  projectName?: string;
  /** Secondary line — the CLA group within the project, when it differs from the project name. */
  claGroupName?: string;
  /** Sorted, may be empty. */
  matchTypes: ClaGroupMatchType[];
  /** All linked organizations, sorted by source then name upstream. May be empty. */
  organizations: ClaGroupOrg[];
  /** Whether the group accepts an individual (ICLA) agreement — used for Gerrit contract-type routing (#2066). */
  iclaEnabled?: boolean;
  /** Whether the group accepts a corporate (CCLA) agreement — used for Gerrit contract-type routing (#2066). */
  cclaEnabled?: boolean;
  /** Full repository name the term resolved to — set only when `matchTypes` includes `repository`. */
  matchedRepositoryName?: string;
  matchedRepositoryURL?: string;
  /**
   * Salesforce id of the project a corporate signature is requested against (#1983).
   *
   * **Set only by the Organization Lens sign-options and CLA Group catalogue routes.** The Me-lens search omits it: that
   * hand-off is keyed on `claGroupId` alone, and a field no template reads still ships to the
   * browser inside the transferred state.
   *
   * Absent on the Org Lens path too when the CLA group maps to several projects with no
   * foundation-level row — upstream declines to pick one arbitrarily. That is a real property of
   * the CLA group, not a failure, and it makes the group unsignable from here.
   */
  projectSfid?: string;
}

/**
 * The contract types a CLA group offers, resolved to a definite answer per type.
 *
 * `ClaGroupOption` leaves both flags optional because the producer omits them for a group whose
 * record it could not resolve. Anything reading them to decide something has to settle that
 * first, so this is the settled form: absent has already been read as disabled.
 */
export interface ClaGroupEnablement {
  iclaEnabled: boolean;
  cclaEnabled: boolean;
}

/**
 * Response for `GET /api/me/clas/sign-options?q=` — mirrors the producer's `cla-search-list`
 * (#1250) rather than inventing a third shape.
 *
 * Not a bare array: `truncated` describes the result *set*, so it cannot ride inside one of
 * the results. What the hand-off consumes from the selected option is described on
 * `ClaGroupOption` — it is no longer `claGroupId` alone, since the Gerrit route also reads the
 * enablement flags.
 */
export interface ClaGroupSearchResponse {
  /** Echo of the term actually searched (trimmed). */
  searchTerm: string;
  /** Count of `results`, at most the producer's limit. */
  resultCount: number;
  /** True when more groups matched than the limit — ask the contributor to refine the term. */
  truncated: boolean;
  /** Best match first, deduplicated by CLA Group upstream. */
  results: ClaGroupOption[];
}

/**
 * What the Sign a CLA group picker is given so it can tag groups the contributor already
 * holds (#1914). The list is the one already loaded on the CLAs tab — the picker does not
 * fetch it again.
 */
export interface ClaGroupSelectDialogData {
  agreements: MyClaAgreement[];
}

/** What a tagged picker row shows: the inline tag, and the sentence behind it. */
export interface AlreadySignedNote {
  /** Inline tag, naming the identity that signed it. */
  chip: string;
  /**
   * Fuller sentence: which kind, and whose employer on an ECLA. It closes by offering another
   * identity only on a route that has one to offer — never on a GitLab-only or Gerrit-only group.
   */
  tooltip: string;
}

/**
 * Which identity a card in the sign-identity step offers.
 *
 * A GitHub card carries both keys because the producer records whichever it had: it derives the
 * signed identity as the handle when there is one and the account number when there is not, so a
 * card that compared only the handle would miss every agreement recorded against the number.
 */
export type SignIdentityRef = { platform: 'github'; username?: string; githubId: string } | { platform: 'gerrit' };

/** Picker row: a search result with display fields precomputed so the template calls nothing. */
export interface ClaGroupOptionView extends ClaGroupOption {
  primaryName: string;
  secondaryName: string | null;
  matchTypeLabels: string[];
  orgViews: ClaGroupOrgView[];
  expanded: boolean;
}

/** One linked org on a picker row, with source label and icon precomputed. */
export interface ClaGroupOrgView {
  name: string;
  source: ClaGroupOrgSource;
  sourceLabel: string;
  sourceIcon: string;
}

/**
 * One GitHub account the contributor has already linked, offered in the picker (#1252).
 *
 * Presentation only, and deliberately so: the CLA service re-derives the attested set from
 * the caller's own token and refuses anything outside it, so a stale or over-broad list here
 * can only produce a refusal downstream — never an incorrect association.
 */
export interface GithubAccountOption {
  /** Immutable GitHub account number. Handles get renamed and reclaimed; this does not. */
  githubId: string;
  /**
   * Display handle, and never an identity key on its own. It has two consumers beyond display:
   * it rides alongside `githubId` on prepare-sign, where the producer resolves the pair against
   * each other, and it is compared against the handle an existing agreement recorded so the
   * identity step can gray the account that already signed. Renames and reclaims make it
   * unreliable for both, which is why `githubId` is what actually addresses the account.
   */
  githubUsername: string;
  avatarUrl?: string;
}

/** Picker row: the linked account plus the label the template binds. */
export interface GithubAccountChoice extends GithubAccountOption {
  /** `githubUsername`, or a numbered fallback when the handle is blank. */
  label: string;
  /**
   * Why this account cannot sign the chosen CLA group, when it already has (#1914). Present
   * ⇒ the card is grayed out and carries this as its tooltip.
   */
  alreadySignedTooltip?: string;
}

/**
 * Which identities the sign step offers, decided by the selected CLA Group's linked
 * organizations (#2002). Also the copy set the step is framed with, since a contributor
 * being asked for a Gerrit identity must not be told the group is linked to GitHub.
 *
 * `github-or-gerrit` is not derivable from the two lists the step receives: a mixed group
 * whose contributor has no linked GitHub account arrives with an empty account list, which
 * is indistinguishable from the Gerrit-only case unless the variant says otherwise.
 */
export type SignIdentityVariant = 'github' | 'gerrit' | 'github-or-gerrit';

/**
 * Which route a selected CLA Group takes. Every route but one opens the sign identity step;
 * GitLab is the exception: account linking is supported, but its CLA signing handoff is not.
 */
export type ClaSignRoute = SignIdentityVariant | 'gitlab-unsupported';

/** What the sign identity step is given to render (#1252, #1917, #2002). */
export interface SignIdentityDialogData {
  variant: SignIdentityVariant;
  /** Linked GitHub accounts, from the server. Empty on the `gerrit` variant, which never fetches them. */
  accounts: GithubAccountOption[];
  /**
   * The contributor's LF username, offered as their Gerrit identity. Absent ⇒ no Gerrit card.
   *
   * Unlike `accounts` this does not come from the server, and that is safe only because it is
   * never submitted — see the step's own class doc before changing it.
   */
  gerritUsername?: string;
  /**
   * What the contributor already holds for the CLA group they picked, so the step can gray out
   * an identity that has no enabled contract type left to sign (#1914). This is where the
   * already-signed block lives: one contributor can hold several identities, so the group itself
   * stays selectable and only an identity that has already signed every enabled type is refused.
   */
  claGroupAgreements?: MyClaAgreement[];
  /** Whether the chosen group accepts an ICLA — used with `cclaEnabled` by the already-signed gate. */
  iclaEnabled?: boolean;
  /** Whether the chosen group accepts a CCLA — used with `iclaEnabled` by the already-signed gate. */
  cclaEnabled?: boolean;
}

/**
 * What the sign identity step closes with, beyond `null` for a dismissal (#1917, #2002).
 *
 * Discriminated on `kind` rather than narrowed by `in`. With two members the narrowing read
 * better; with three, one of which carries no payload at all, a tag is what keeps a Gerrit
 * choice from being mistaken for a GitHub one that lost its account number.
 *
 * The link request is kept apart from a dismissal because both leave the step with no identity
 * chosen, and only one of them should move the contributor off the page they started from.
 */
export type SignIdentitySelectResult = { kind: 'github'; githubId: string } | { kind: 'gerrit' } | { linkAccounts: true };

/** Console Gerrit route contract-type segment (#2066). */
export type GerritContractType = 'individual' | 'corporate';

/**
 * What the contract-type step is opened with (#2066).
 *
 * The step opens only for a group with both types enabled, so nothing about the *group* is left
 * for it to branch on. What it does need is what the identity confirmed a step earlier already
 * holds, so the type they cannot usefully sign again is offered as held rather than as a choice.
 */
export interface SignContractTypeDialogData {
  /**
   * Types this identity already holds for the group. At most one in practice: an identity holding
   * both is grayed at the identity step, so it never reaches here.
   */
  heldKinds: readonly ClaKind[];
}

/**
 * What the contract-type step closes with, or `null` for a dismissal (#2066).
 */
export interface SignContractTypeSelectResult {
  contractType: GerritContractType;
}

/** Response for `GET /api/me/clas/github-accounts`. */
export interface GithubAccountOptions {
  accounts: GithubAccountOption[];
}

/** Request body for `POST /api/me/clas/prepare-sign`. */
export interface PrepareSignRequest {
  /**
   * The account the contributor picked. The server matches it against the accounts Auth0
   * reports as linked to this session and refuses one that is not among them.
   *
   * The handle is deliberately not accepted alongside it. The server takes that from the
   * matched account, so a caller cannot pair a number it owns with a handle it does not —
   * which matters because the CLA backend uses the handle as a GitHub lookup key.
   */
  githubId: string;
  /** The CLA Group the contributor confirmed in the picker. Required by the CLA backend. */
  claGroupId: string;
}

/**
 * Response for `POST /api/me/clas/prepare-sign` — the signing session the CLA backend
 * prepared, and the Console address it wants the contributor sent to.
 */
export interface PrepareSignResponse {
  /** The EasyCLA record the verified identity resolved to (used or created upstream). */
  userId: string;
  /**
   * Where to send the contributor. Returned by the CLA backend rather than assembled here:
   * it owns the signing session this address belongs to, so composing a second address from
   * its parts would ignore whatever that session carries.
   */
  signUrl: string;
  /**
   * The GitHub account the CLA backend verified, read from its identity keys. Compared
   * against the chosen account before the hand-off: ownership verification passes for every
   * account the contributor holds, so it cannot notice this layer having sent the wrong one.
   */
  githubId: string;
  /** Display and logs only. Never matched on — handles get renamed and reclaimed. */
  githubUsername?: string;
  /** Identity keys the CLA backend ignored. May be empty. */
  skippedIdentities: string[];
}

/** Copy/API mode for the shared Contact CLA Manager modal (#1372 / #1574). */
export type ClaManagerRequestMode = 'approval' | 'removal' | 'contact';

/**
 * Producer `requestType`, derived from `CLA_MANAGER_REQUEST_TYPES`. Kept separate from
 * `ClaManagerRequestMode` even though the two currently coincide: one is the modal's copy
 * set, the other is the wire contract, and a future copy mode must not silently become a
 * request type the producer never promised to accept.
 */
export type ClaManagerRequestType = (typeof CLA_MANAGER_REQUEST_TYPES)[number];

/** One CLA manager from the CCLA signature ACL covering an ECLA. */
export interface ClaManager {
  /** LF username — the recipient key for a contact request. */
  lfUsername: string;
  /** Display name, omitted when unknown. */
  name?: string;
  /** Email, omitted when the user record carries none. */
  email?: string;
}

/** Response for `GET /api/me/clas/:signatureId/cla-managers`. */
export interface ClaManagerList {
  signatureId: string;
  /** Empty when no CLA manager is currently reachable. */
  managers: ClaManager[];
  resultCount: number;
}

/** Browser body for `POST /api/me/clas/:signatureId/cla-manager-requests`. */
export interface ClaManagerRequest {
  requestType: ClaManagerRequestType;
  /** LF usernames of the checked managers. Must be non-empty. */
  recipients: string[];
  /**
   * Note included in the notification email, capped at `CLA_MANAGER_MESSAGE_MAX_LENGTH`.
   * Optional for approval and removal; required and non-blank for contact, which asks for
   * no change and so carries nothing else for the manager to read.
   */
  message?: string;
}

/** Receipt for an approval, removal, or contact request. */
export interface ClaManagerRequestResult {
  requestId: string;
  signatureId: string;
  requestType: ClaManagerRequestType;
  /**
   * `sent` — email dispatched to at least one selected manager with a resolvable address.
   * `recorded` — audit event written but no email sent.
   */
  status: 'sent' | 'recorded';
  recipients: string[];
}

/** Dialog data for the shared Contact CLA Manager modal. */
export interface ContactClaManagerDialogData {
  signatureId: string;
  projectName: string;
  mode: ClaManagerRequestMode;
}

/** Title and hint factory for one Contact CLA Manager copy mode. */
export interface ClaManagerModalCopy {
  title: string;
  hint: (project: string) => string;
}

/** Manager row in the modal, with the display label precomputed. */
export interface ClaManagerView extends ClaManager {
  label: string;
}

/** Precomputed status cell for one CLAs table row. */
export interface ClaRowStatus {
  /** True for `unknown`, which renders as a plain-text em dash rather than a fourth named pill. */
  plainText: boolean;
  label: string;
  severity: TagSeverity;
  icon: string;
  /** Explanatory sentence beneath the pill; absent on every row that has nothing to explain. */
  note?: string;
}

/**
 * One kebab item on a CLAs row. Structural subset of PrimeNG `MenuItem` so `@lfx-one/shared`
 * does not take a PrimeNG runtime dependency. Command handlers stay on the PrimeNG object
 * the component builds; they are not part of this wire shape.
 */
export interface ClaRowMenuItem {
  label?: string;
  icon?: string;
  disabled?: boolean;
  escape?: boolean;
}

/**
 * One CLAs table row, fully resolved before the template sees it. The template binds these
 * fields and calls nothing.
 */
export interface ClaRow {
  id: string;
  agreement: MyClaAgreement;
  status: ClaRowStatus;
  /**
   * Sign Date: an instant renders in the viewer's local timezone, a bare
   * `YYYY-MM-DD` as that UTC calendar day; `'—'` when empty, unparseable, or
   * an impossible calendar date.
   */
  signedOnLabel: string;
  /** Second line under the signed date; absent when the producer sent no identity. */
  signedAsLine?: string;
  menuItems: ClaRowMenuItem[];
  /** False ⇒ render no ⋮ trigger at all, rather than one that opens an empty menu. */
  hasActions: boolean;
}

/**
 * Status of one organization CCLA, derived server-side (#1978).
 *
 * All three of the approved design's status values are reachable here. Upstream exposes
 * signed-ness and the sanctions flag as two independent booleans; the card has one slot, and
 * sanctions win — presenting a sanctioned entity's agreement as ordinarily signed is the more
 * damaging of the two possible errors.
 *
 * `not-started` covers an agreement the CLA service reports as unsigned. The list is mostly
 * signed agreements, but it is not exclusively so — the producer passes the signature's own
 * signed flag through, and an unsigned record reaches the list. Rendering one as `signed`
 * would be a false statement about the organization's legal position, which is the same
 * failure the sanctions precedence and the empty-versus-failure split exist to prevent.
 *
 * Signed-ness is folded in here for display, so copy elsewhere on the card must not assert
 * signing on its own: only a `signed` status licenses the word. It is additionally carried as
 * the sibling `signed` boolean, which exists for a different question — whether a document can
 * be fetched — and which this type cannot answer, because a `sanctioned` row may be signed or
 * unsigned. Read `signed` to decide about the document; read this to decide what to say.
 */
export type OrgClaGroupStatus = 'signed' | 'not-started' | 'sanctioned';

/** One Salesforce project covered by an organization's CLA Group (#1978). */
export interface OrgClaGroupProject {
  projectSfid?: string;
  projectName: string;
}

/**
 * One corporate CLA the organization holds — one signing entity, one CLA Group (#1978).
 *
 * Every field here is organization-grain except `viewerIsClaManager`, which is per viewer. The
 * upstream payload carries the CCLA managers themselves; they are dropped at the mapper, so
 * `claManagersCount` and the viewer's own flag are all that survive.
 * That drop is at the mapper and not at the template on purpose: a template that declines to
 * render a field still ships it to the browser inside the transferred state.
 */
export interface OrgClaGroup {
  /**
   * The CCLA signature id. The row key.
   *
   * `claGroupId` is deliberately not the key: the upstream grain is (signing entity x CLA
   * group), so one organization can hold two rows for the same CLA Group under different
   * signing entities.
   */
  id: string;
  /** CLA Group display name, falling back to its UUID so a nameless row still renders. */
  claGroupName: string;
  claGroupId?: string;
  /**
   * The signing entity that actually signed. Present only when it differs from the
   * organization's own name — the common case would otherwise repeat the page title on
   * every card.
   */
  signingEntityName?: string;
  foundationName?: string;
  foundationSfid?: string;
  /** Covered projects, in the upstream's `projectName` order. May be empty. */
  projects: OrgClaGroupProject[];
  /**
   * First covered-project SFID from upstream, captured before nameless projects are dropped
   * from `projects` for display. Approval-list ACS pair — the same id `resolveClaGroupContext`
   * keys the PUT on. Absent when upstream sent no project SFID.
   */
  pairProjectSfid?: string;
  /**
   * RFC3339 instant the CCLA was signed. Carried for the agreement detail view.
   *
   * Absent on an agreement that is not signed, and the absence is load-bearing: the source
   * backfills its date field with the signature's creation time, so an unsigned agreement has
   * a date that is not a signing date. The server withholds it rather than let a consumer
   * present the moment signing began as the moment it completed.
   */
  signedOn?: string;
  /**
   * Name on the CCLA signature. Absent when the signature carries no signatory name, or when the
   * deployment predates the field — so the detail view must still be able to state a signed date
   * without naming anyone. There is no CLA-manager fallback: a manager is a different role, and
   * naming one here would attribute the signature to somebody who did not make it.
   */
  signedBy?: string;
  /**
   * Whether a signed CCLA actually exists, taken from upstream's own flag.
   *
   * Deliberately separate from `status`, which asks a different question: `status` collapses a
   * fact about the entity (sanctions) and a fact about the agreement (signing) into one slot, so
   * `status !== 'signed'` cannot be read as "there is no document".
   *
   * The list endpoint cannot currently produce a row where the two disagree — it builds every row
   * from a signature its own query has already filtered to signed — but this shape is not the
   * list's alone. The pre-signing preview constructs one for an agreement nobody has signed, and
   * the detail page's download gate serves both sources from this field. `signedOn` is not a
   * stand-in for it either: that field is additionally conditional on upstream sending a date, so
   * a signed agreement can carry no date and still have a document.
   */
  signed: boolean;
  status: OrgClaGroupStatus;
  /**
   * Upstream's own `needsClaManager` — signed with zero CLA managers — taken verbatim.
   *
   * Not re-derived from `claManagersCount`, though the two agree today. Two definitions of
   * one condition that agree now is precisely the arrangement that drifts later; the
   * producer owns this one.
   */
  needsClaManager: boolean;
  claManagersCount: number;
  /**
   * How many approval criteria (the rules deciding who may be covered) the agreement has,
   * summed across the six approval lists. This is the card's first stat.
   *
   * Optional because absence carries meaning: it says the CLA service deployment did not
   * return the count, which happens in any environment predating the producer change. That
   * is not the same as an agreement with no rules, and the two must render differently —
   * absent shows as unavailable, 0 shows as 0.
   *
   * Do not populate this from `approvedContributorsCount`, which counts the people covered
   * rather than the rules covering them; do not default it to 0; and do not fetch it per row,
   * since an approval-list call per card is an N+1 on the landing page.
   */
  approvalCriteriaCount?: number;
  /**
   * Auto ECLA (#1988): whether EasyCLA acknowledges employees on the agreement's behalf when they
   * match an individual Approval List entry (email, GitHub username, GitLab username). Per-CCLA
   * setting the CLA manager toggles from the CLA Group detail Overview; the producer stores it on
   * the corporate signature record. Turning it on also runs that step for people already on the
   * list. It never restores an invalidated acknowledgement — that contributor must acknowledge
   * again — and never acknowledges domain, GitHub org, or GitLab group matches.
   *
   * Optional because absence carries meaning: unsigned, not-started, and picker-preview rows
   * omit it. A signed row carries it even when the agreement is sanctioned. Sanctions occupy
   * the status slot and do not hide the toggle. Absent from an upstream field maps to
   * `false` at the mapper, matching the producer's own default.
   */
  autoCreateEcla?: boolean;
  /**
   * Whether the effective viewer (the impersonated user, while impersonating) is on this
   * agreement's CLA manager list. Per viewer, unlike the rest of this row, so the list response
   * is never cached. Server-decided by an exact LF username match, so the browser MUST NOT work
   * it out itself. False when there is no
   * list or no username, so the write controls fail closed: the Approval List and Invalidate
   * controls are hidden, and the Auto ECLA toggle renders disabled with the sentence naming CLA
   * Manager. The Approval List and Acknowledgments controls also need the loaded list's own
   * `canEdit`.
   */
  viewerIsClaManager: boolean;
}

/**
 * Response of `GET /api/orgs/:orgUid/lens/cla-groups` — the Organization Lens EasyCLA list.
 *
 * `orgUid` echoes the grant-checked path parameter rather than anything the caller sent in a
 * body or query, so the client can key a cache on the org the server actually served.
 */
export interface OrgClaGroupList {
  orgUid: string;
  claGroups: OrgClaGroup[];
}

export type OrgClaDetailTab = (typeof ORG_CLA_DETAIL_TABS)[number]['id'];

/** One tab trigger as the detail page renders it. `badge` is empty when the tab carries no count. */
export interface OrgClaDetailTabView {
  id: OrgClaDetailTab;
  label: string;
  badge: string;
}

/** How one `OrgClaGroupStatus` is presented as a status pill. */
export interface OrgClaStatusDisplay {
  label: string;
  severity: TagSeverity;
}

export interface OrgClaCoverageChip {
  label: string;
  /** Whether this chip stands for a project list worth opening. Only the "Covers N projects" chip does. */
  opensCoverage: boolean;
}

export interface OrgClaCoverageDialogData {
  claGroupName: string;
  foundationName?: string;
  projects: OrgClaGroupProject[];
}

/**
 * One hand-off request for a corporate CLA (#1983 / #2365).
 *
 * The organization is deliberately absent: it comes from the grant-checked `:orgUid` path
 * segment. So is the return address, which the BFF derives from the request — EasyCLA stores it
 * and later redirects to it verbatim, so a client-supplied one would be an open redirect.
 *
 * Two shapes, discriminated by `sendAsEmail`. Self-sign carries the two attestations and never
 * the mail fields. Send-by-email carries the named signatory and never the attestations — the
 * producer skips that gate when `send_as_email` is set (#2590), and this request does not invent
 * them.
 */
export type OrgClaSignRequest = OrgClaSelfSignRequest | OrgClaSendByEmailRequest;

interface OrgClaSignRequestBase {
  /** From the chosen search result. Keys the corporate signature upstream. */
  projectSfid: string;
  claGroupId: string;
}

export interface OrgClaSelfSignRequest extends OrgClaSignRequestBase {
  sendAsEmail?: false;
  /**
   * The signatory's own checkbox state at the moment they continued — never a literal, never
   * inferred from having reached this step. The two attestations are the legally operative part
   * of this request, and the value that matters is the one the signatory actually set.
   */
  authorityAcked: boolean;
  embargoAcked: boolean;
}

export interface OrgClaSendByEmailRequest extends OrgClaSignRequestBase {
  sendAsEmail: true;
  authorityName: string;
  authorityEmail: string;
}

/**
 * The signing session EasyCLA opened, as the client consumes it (#1983).
 *
 * The address and the signature it belongs to, and nothing else. Upstream also returns the CLA
 * group, project and company identifiers, none of which has a consumer here — the hand-off
 * navigates and the page is replaced.
 *
 * The signature id is carried because the return address cannot name it. `return_url` is an
 * *input* to the upstream request, fixed before a signature exists, so the only place the id and
 * the address are ever held together is this response — and landing the signatory back on the
 * agreement they just signed needs both.
 */
export interface OrgClaSignResponse {
  /**
   * Where the signatory completes the ceremony. Navigated to as returned, never composed.
   *
   * Empty when the request was sent as an email to a named signatory (#2365). Never empty on
   * self-sign: that path treats a missing address as a failed hand-off rather than a state to
   * render, because navigating to one would send the signatory to this application's own root.
   */
  signUrl: string;
  /**
   * The corporate signature this session opened — the id that keys its row on the organization's
   * CLA list.
   *
   * Not what the return trip is built on: the return address names the CLA Group, which is known
   * before a signature exists (#2352). Kept as the record tying this request to the signature it
   * created.
   */
  signatureId: string;
}

/**
 * The two confirmations the signatory gave, as they actually stood when they continued (#1983).
 *
 * A distinct type from the request so the attestation step can close with exactly this and
 * nothing else — the step that collects them is the only place entitled to say what they were.
 */
export interface OrgClaSignAttestations {
  authorityAcked: boolean;
  embargoAcked: boolean;
}

/**
 * What attestation closes with when the viewer is not the signatory (#2365).
 *
 * Distinct from the two checkboxes: those are a legal assertion this path does not collect.
 * A boolean flag rather than `null`, because `onClose` already uses `null` for cancel.
 */
export interface OrgClaSendByEmailChoice {
  sendByEmail: true;
}

export type OrgClaAttestationClose = OrgClaSignAttestations | OrgClaSendByEmailChoice;

/** What the Org Lens attestation dialog is given so Continue can re-check the pair. */
export interface OrgClaAttestationDialogData {
  orgUid: string;
  projectSfid: string;
}
/** What the Org Lens CLA group picker is given. */
export interface OrgClaGroupSelectDialogData {
  orgUid: string;
  /**
   * The organization's corporate CLAs, so the picker can refuse a CLA Group it already holds one
   * for. The list is the one already loaded on the CLAs page the picker opens over — it is handed
   * down rather than fetched again, mirroring `ClaGroupSelectDialogData`.
   *
   * Empty is a safe value and is what the page passes when its response belongs to a different
   * organization: no row is refused, which is the behaviour before this check existed.
   */
  claGroups: OrgClaGroup[];
}

/** What the Org Lens CLA group picker closes with. */
export interface OrgClaGroupPickerResult {
  claGroupId: string;
  projectSfid: string;
  projectName: string;
}

/**
 * The chosen CLA Group as it travels from the picker to the pre-signing preview page (#1983).
 *
 * A superset of what the signing request needs, because the preview has to *name* the agreement
 * as well as key it. A pasted address with no selection loads the same names from the catalogue
 * read; this state is only the picker's hand-off, and a card click or this hand-off does not
 * call that read.
 */
export interface OrgClaSignSelection extends OrgClaGroupPickerResult {
  /**
   * The CLA Group's own name, which the preview heads the page with — distinct from
   * `projectName`, the covered project the corporate signature is keyed on. The two differ
   * routinely ("Cascade CLA" over "Cascade"), and search names them separately.
   */
  claGroupName: string;

  /**
   * The organization the choice was made under.
   *
   * Carried because the selected organization is a cookie any other tab can change, and this state
   * survives history restoration — so a preview can be re-entered under a company its CLA Group was
   * never chosen for. The receiving page cannot see that as a switch: the wrong organization is its
   * initial value, and a switch guard has nothing to compare against without this.
   */
  orgUid: string;
}

/**
 * A picker row, plus why it cannot be chosen. `disabledReason` is null when the row is selectable.
 *
 * A row the organization cannot sign keeps its place and states its reason rather than being
 * filtered out, so the reason is part of the row's shape rather than a lookup beside it.
 */
export interface OrgClaGroupOptionView extends ClaGroupOptionView {
  disabledReason: string | null;
}

/**
 * What the hand-off dialog is given: the chosen CLA group, and the confirmations behind it.
 *
 * The attestations travel as data rather than being re-collected here, because the step that
 * collected them is the only one entitled to say what the signatory set.
 */
export interface OrgClaSignHandoffDialogData {
  orgUid: string;
  projectSfid: string;
  claGroupId: string;
  attestations: OrgClaSignAttestations;
  claGroupName?: string;
}

/**
 * What the send-by-email dialog is given (#2365). No attestations: this path names a signatory
 * rather than collecting the self-sign checkboxes (#2590).
 *
 * `onRequestStarted` is how the dialog tells the opener that Send has posted. Until then the
 * opener closes this on an organization or route change, because no mail has been asked for.
 * After that a signature is being created, and closing would hide the result and allow a
 * second send.
 *
 * `onMailed` is how it tells the opener the POST succeeded.
 */
export interface OrgClaSendByEmailDialogData {
  orgUid: string;
  projectSfid: string;
  claGroupId: string;
  companyName: string;
  onRequestStarted?: () => void;
  onMailed?: () => void;
}

// ---------------------------------------------------------------------------
// Approval list (#1985)
//
// The approval list is the set of *rules* deciding who may be covered by a CCLA — not the
// people covered by it. That distinction is the one this surface exists to keep straight:
// `approvalCriteriaCount` above counts these entries, and `approvedContributorsCount` (never
// mapped into the shared contract) counts the acknowledgements they produce.
// ---------------------------------------------------------------------------

/**
 * Which of the six lists an entry belongs to.
 *
 * Derived from `ORG_CLA_APPROVAL_CRITERIA`, so the six exist once: adding a seventh upstream
 * list is a compile error at every exhaustive switch until it is handled. The ids are this
 * repo's own — the upstream field names are PascalCase and split across `Add*`/`Remove*` pairs,
 * a shape that belongs to the server's upstream types and not to a client contract.
 */
export type OrgClaApprovalCriteriaKind = (typeof ORG_CLA_APPROVAL_CRITERIA)[number]['kind'];

/** One approval-list entry as the table renders it. */
export interface OrgClaApprovalEntry {
  kind: OrgClaApprovalCriteriaKind;
  /** The rule itself — an address, a domain, an org or a username. */
  value: string;
  /**
   * When the entry was added, as the producer reported it.
   *
   * Optional because the producer falls back to the signature's modified date and omits the
   * field where it holds neither, and an absent date must render as unknown rather than as
   * today. Not a reliable audit timestamp: a fallback value dates the entry to the last change
   * of any kind on the signature, so the activity log (#1987) remains the record of who
   * changed what.
   */
  addedOn?: string;
}

/**
 * The whole approval list of one agreement.
 *
 * Flat rather than grouped by kind, because the table is one list sorted for reading and the
 * kind is a column in it. Grouping would put the presentation decision in the contract and
 * force every consumer to flatten it back.
 */
export interface OrgClaApprovalList {
  /** The CCLA signature the list belongs to — the same row key the detail route carries. */
  signatureId: string;
  entries: OrgClaApprovalEntry[];
  /**
   * Whether the caller may change the list, as opposed to only read it.
   *
   * Server-decided rather than inferred client-side, because the answer is upstream's: the
   * producer requires the caller to be named on the CCLA's own ACL and rejects an
   * organization-level admin scope outright. The client has no way to know that, and a
   * write UI offered to someone who cannot write is a control that can only fail.
   */
  canEdit: boolean;
}

/** One entry being added or removed. Carries no date: the producer stamps additions itself. */
export interface OrgClaApprovalEntryInput {
  kind: OrgClaApprovalCriteriaKind;
  value: string;
}

/**
 * A change to the approval list, expressed as a delta.
 *
 * Delta rather than the full desired list, mirroring the only write upstream offers. A
 * replace-the-list contract would read better here and be actively dangerous: the server would
 * have to compute the removals itself, and every removal invalidates the acknowledgements that
 * matched the removed rule. Two concurrent editors would then silently revoke each other's
 * additions. Naming the removals explicitly keeps that consequence in the caller's hands.
 *
 * Editing an entry is a `remove` and an `add` in one request. There is no edit primitive
 * upstream, and the removal half carries the invalidation — which is why the UI warns on an
 * edit exactly as it warns on a delete.
 */
export interface OrgClaApprovalListUpdate {
  add: OrgClaApprovalEntryInput[];
  remove: OrgClaApprovalEntryInput[];
}

/** One selectable criteria type, with the copy the picker and the table column need. */
export interface OrgClaApprovalCriteriaOption {
  kind: OrgClaApprovalCriteriaKind;
  label: string;
  /** Shown in the value field, so the expected shape is visible before validation fires. */
  placeholder: string;
}

/** What the add/edit dialog is opened with. */
export interface OrgClaApprovalEntriesDialogData {
  /**
   * `add` takes any number of new entries; `edit` reworks exactly one.
   *
   * Edit is not a distinct upstream operation — it is the removal of the old entry and the
   * addition of the new one in a single request — so the dialog warns about the removal half.
   */
  mode: 'add' | 'edit';
  /** The entry being reworked. Present only in `edit` mode. */
  entry?: OrgClaApprovalEntry;
  /**
   * The list as it currently stands, so a duplicate can be named as one.
   *
   * Without it a re-added rule is a silent no-op: the producer de-duplicates on its side and
   * answers 200, which would report success for a change that did not happen.
   */
  existing: OrgClaApprovalEntry[];
}

// ---------------------------------------------------------------------------
// Contributor Acknowledgments (#1986)
//
// The Organization Lens Contributor Acknowledgments tab lists the ECLA signatures the producer
// holds under one CCLA (company × CLA Group), with a per-row invalidate. Two invariants shape the
// contract:
//
//   1. **Never drop a row for a missing LF Login.** The identity fallback chain below is what lets
//      the column always render a visible value.
//   2. **`githubUsername` and `gitlabUsername` are display logins, not stable identifiers.** They
//      are user-changeable, so nothing in the UI keys on them. The stable identifier is
//      `signatureId` — the per-ack signature id the producer uses to address an invalidate.
// ---------------------------------------------------------------------------

/**
 * One acknowledgment as the table renders it.
 *
 * Every field except `signatureId`, `cclaVersion`, `approved`, and `removedFromApprovalList` is optional; missing
 * attributes render as an em-dash rather than dropping the row. The row is Not Authorized when
 * `removedFromApprovalList` is true. Otherwise it is Invalidated when `approved` is false OR any of
 * `invalidatedAt` / `invalidatedBy` / `invalidationReason` is populated (legacy rows can carry the
 * stamps with `approved: true`; the stamps are authoritative).
 */
export interface OrgClaContributorAcknowledgment {
  /** Per-ack signature id. Stable. Used to address an invalidate. */
  signatureId: string;
  /** LF Login username, when known. */
  lfLogin?: string;
  /** GitHub username (login). Display only; NOT a stable identifier. */
  githubUsername?: string;
  /** GitLab username (login). Display only; NOT a stable identifier. */
  gitlabUsername?: string;
  email?: string;
  /** The contributor's name as the producer records it on the acknowledgment. */
  name?: string;
  /**
   * The CCLA version the acknowledgment was recorded against.
   *
   * Normalized to a `v`-prefixed string ("v1", "v2.1", …) at the mapper; a value already prefixed
   * with `v`/`V` is returned unchanged, and an empty version stays empty.
   */
  cclaVersion: string;
  /** When the acknowledgment was recorded, when the producer reported it. */
  signedOn?: string;
  /** False when the signature is invalidated. Default true for legacy rows the producer omits. */
  approved: boolean;
  invalidatedAt?: string;
  /** Username of the acting CLA manager or admin who invalidated the acknowledgment. */
  invalidatedBy?: string;
  /** Best-effort name or email for `invalidatedBy` from the user directory; absent when the lookup fails, so fall back to `invalidatedBy`. */
  invalidatedByDisplay?: string;
  /** Reason recorded with the invalidation. Free text from the invalidator. */
  invalidationReason?: string;
  /**
   * True when the acknowledgment lost its approval only because its criteria were removed from the
   * approval list — Not Authorized, not Invalidated. Server-derived from the producer's reason or
   * note.
   */
  removedFromApprovalList: boolean;
  /** The approval-list criteria that were removed, as the producer names them. */
  removedCriteria?: string;
}

/**
 * The paginated acknowledgment list for one CCLA.
 *
 * `signatureId` is the CCLA signature id from the route parameter (the agreement this list belongs
 * to), NOT any per-row `signatureId` inside `list`. `canEdit` is server-decided from the CCLA's
 * manager roster and MUST NOT be inferred client-side.
 */
export interface OrgClaContributorAcknowledgmentList {
  signatureId: string;
  list: OrgClaContributorAcknowledgment[];
  /**
   * Whether the caller may invalidate rows on this agreement.
   *
   * Server-decided from the CCLA's manager roster (LF-username match). False when the producer
   * sent no roster at all, matching the invalidate write, which the producer does not check
   * against the roster itself.
   */
  canEdit: boolean;
  resultCount: number;
  totalCount: number;
  /** Producer's opaque cursor for the next page, or `null` when there is no next page. */
  nextKey: string | null;
}

/**
 * One rendered acknowledgment row. The producer's `signatureId` on `ack` is the stable per-ack key.
 * `identity` is the display chosen for the LF Login / GitHub or GitLab ID column.
 */
export interface OrgClaAcknowledgmentRow {
  ack: OrgClaContributorAcknowledgment;
  name: string;
  avatarIdentity: string | null;
  identity: {
    /** LF Login shown before the GitHub link when the row carries both, as `LF Login/GitHub`. */
    lfLogin: string | null;
    display: string;
    href: string | null;
    ariaLabel: string;
  };
  signedOnLabel: string;
  /** Not Authorized: its approval-list criteria were removed. Never also `invalidated`. */
  notAuthorized: boolean;
  notAuthorizedTooltip: string;
  invalidated: boolean;
  /** The invalidation date shown under the Invalidated tag, or empty when the producer stamped none. */
  invalidatedOnLabel: string;
  invalidatedTooltip: string;
  /**
   * Whether this row can be invalidated at all, independent of who is asking.
   *
   * False for a row whose `signatureId` is empty. The list mapper drops a producer row without
   * one, and an empty id would address the producer with an empty path segment.
   */
  invalidatable: boolean;
  invalidatePending: boolean;
  /** Accessible name for the per-row Invalidate control, computed while mapping the row. */
  invalidateAriaLabel: string;
}

/** Producer enum, derived from the runtime tuple in `cla.constants`. */
export type OrgClaInvalidationReason = (typeof ORG_CLA_INVALIDATION_REASONS)[number];

/**
 * Body posted to the BFF invalidate endpoint.
 *
 * Both fields are optional at the contract level — the producer accepts an empty body. `note` is
 * trimmed and length-capped at the server; anything past the cap is refused as 400, not truncated.
 */
export interface OrgClaInvalidateAcknowledgmentRequest {
  reason?: OrgClaInvalidationReason;
  note?: string;
}

/** What the acknowledgments panel hands the confirmation dialog. */
export interface OrgClaInvalidateAcknowledgmentDialogData {
  /** Identity the panel already resolved. The dialog does not repeat that fallback chain. */
  contributor: string;
  /**
   * Approval-list entries added for this contributor alone — their email, GitHub username or
   * GitLab username. `undefined` while the list is read; `null` when it could not be read, so the
   * dialog makes no claim either way.
   */
  matchingEntries: Signal<OrgClaApprovalEntry[] | null | undefined>;
  /** Whether the caller may edit the approval list, so the dialog may offer to remove those entries. */
  canRemoveEntries: Signal<boolean>;
}

/** What the confirmation dialog closes with on confirm. */
export interface OrgClaInvalidateAcknowledgmentDialogResult extends OrgClaInvalidateAcknowledgmentRequest {
  /** Entries to remove from the approval list once the invalidate succeeds. */
  removeApprovalEntries?: OrgClaApprovalEntryInput[];
}

/**
 * What the BFF returns once the producer has invalidated the acknowledgment.
 *
 * A receipt, not a row. The producer's own response echoes an identity triple — CLA Group id,
 * internal company id, EasyCLA user id — and none of the three crosses to the browser: the same
 * boundary the list mapper holds, where the row deliberately does not carry the ids the write
 * paths are addressed by. What is left is the per-ack signature id the browser already supplied,
 * which is enough to correlate the receipt with the row that was acted on.
 *
 * The producer stamps `invalidatedAt` / `invalidatedBy` and reports neither here, so the new row
 * state cannot be derived from this. The tab refetches instead.
 */
export interface OrgClaInvalidateAcknowledgmentResult {
  /** The per-ack signature id that was invalidated. */
  signatureId: string;
}

/**
 * One activity log entry for the Organization Lens EasyCLA detail page (#1987).
 *
 * Scoped to a single `(company, CLA Group)` pair. The producer already writes one event per
 * audited action against that pair, so the row is a lean projection of the producer's own event
 * with no PII beyond what the tab exists to render.
 *
 * `summary` is opaque display copy. The tab renders it as **plain text** and MUST NOT parse it
 * for identifiers, MUST NOT render it as HTML, and MUST NOT link off any substring of it. Some
 * historical rows carry a project name behind the literal label "with project SFID" (a producer-
 * side rendering bug that was later corrected and left historical rows in place); tolerating
 * that shape here is exactly the reason the field is opaque.
 */
export interface OrgClaActivityLogEntry {
  /** Stable producer event id. */
  id: string;
  /**
   * Event time as the producer sent it (RFC3339 in current environments, or the producer's own
   * string format). The client renders it in the viewer's locale — no server-side re-format.
   */
  when: string;
  /**
   * Actor display, or `null` when the producer sent neither `UserName` nor `LfUsername`. A null
   * value renders as an em-dash in the By column; the row still appears.
   */
  actor: string | null;
  /**
   * Producer's human-readable summary of the event. Opaque display copy — see the interface
   * comment above.
   */
  summary: string;
}

/**
 * The paginated activity log for one CCLA (#1987, #2857).
 *
 * `signatureId` is the CCLA signature id from the route parameter (the agreement this log
 * belongs to). `nextKey` is the producer's opaque cursor: forward it verbatim on the next call
 * to fetch the next page, or `null` when no next page is available.
 *
 * The response envelope carries no `canEdit`: reading the log is a broader grant than the CCLA
 * manager write posture, so there is no per-caller write flag to surface. Write controls live on
 * other tabs.
 */
export interface OrgClaActivityLogPage {
  signatureId: string;
  list: OrgClaActivityLogEntry[];
  resultCount: number;
  /** Producer's opaque cursor for the next page, or `null` when there is no next page. */
  nextKey: string | null;
}

export interface OrgClaActivityLogDisplayRow {
  entry: OrgClaActivityLogEntry;
  actor: string;
  summary: string;
  whenLabel: string;
}

/** `key` names the org and signature the state was read for, so a state for another agreement is never shown. */
export type OrgClaRecentActivityState =
  | { status: 'idle' }
  | { status: 'loading'; key: string }
  | { status: 'loaded'; key: string; rows: OrgClaActivityLogDisplayRow[] }
  | { status: 'failed'; key: string };

/**
 * View-model row projection for the Activity Log table (#1987).
 *
 * `searchText` is a precomputed haystack of actor and summary joined with a NUL byte, so a
 * client-side filter term cannot false-positive by spanning the two fields.
 */
export interface OrgClaActivityLogRow extends OrgClaActivityLogDisplayRow {
  searchText: string;
}

/**
 * Typed ACS actions the Organization Lens EasyCLA page can ask about (#1980).
 *
 * The browser posts one of these, never a raw ACS string. The server interpolates the permission
 * the gateway already enforces.
 */
export type OrgClaPermissionAction = (typeof ORG_CLA_PERMISSION_ACTIONS)[number];

export interface OrgClaPermissionCheckRequest {
  action: OrgClaPermissionAction;
  /**
   * Project or foundation Salesforce id for the pair check. Required for every action.
   */
  projectSfid?: string;
  /**
   * The CLA Group's foundation Salesforce id, when it differs from `projectSfid`. EasyCLA grants
   * `cla-manager` on the foundation alone when the foundation is signed at foundation level, so
   * every action except `sign` is also asked on this pair. Ignored for `sign`.
   */
  foundationSfid?: string;
}

export interface OrgClaPermissionCheckResponse {
  allowed: boolean;
}

/**
 * Response of the Auto ECLA toggle write (#1988).
 *
 * The BFF echoes the state it just wrote — the caller sends the target and this returns it —
 * so a client can trust the new value without a re-read of the whole CLA list. The producer
 * itself does not answer with a body on this endpoint; the echo is added at the BFF for the
 * same reason the peer approval-list write returns the full list rather than an ACK.
 */
export interface OrgClaEclaAutoCreateResponse {
  autoCreateEcla: boolean;
}

export interface OrgClaManager {
  lfUsername: string;
  name?: string;
  email?: string;
  addedOn?: string;
  /**
   * Present, and true, on the manager list's row for the effective viewer (the impersonated user,
   * while impersonating). Server-decided with the same identity and the same exact comparison the
   * roster check uses, so the browser MUST NOT work it out from its own username.
   */
  isViewer?: true;
}

export interface OrgClaManagerList {
  signatureId: string;
  managers: OrgClaManager[];
}

export interface OrgClaManagerRow {
  manager: OrgClaManager;
  displayName: string;
  removeLabel: string;
  mailtoHref: string | null;
}

export interface OrgClaManagerAddRequest {
  firstName: string;
  lastName: string;
  email: string;
}

/** Field-level errors from {@link validateOrgClaManagerAdd}; empty keys mean valid. */
export interface OrgClaManagerAddValidation {
  firstName?: string;
  lastName?: string;
  email?: string;
}

export type OrgClaManagerAddField = keyof OrgClaManagerAddRequest;

export type OrgClaManagerRefusal = (typeof ORG_CLA_MANAGER_REFUSALS)[number];

/**
 * Yes on the "Are you authorized to be a CLA Manager?" question (#2780). The designee address is
 * deliberately absent: the BFF reads it from the session, so a caller cannot assign someone else.
 */
export interface OrgClaDesigneeRequest {
  /** The agreement's signing project — the same identifier the corporate signing request uses. */
  projectSfid: string;
}

export interface OrgClaDesigneeResponse {
  assigned: true;
}

/** No on the question: name the person who should become the initial CLA Manager designee. */
export interface OrgClaDesigneeNominationRequest {
  projectSfid: string;
  fullName: string;
  email: string;
}

/**
 * `lf-login-required` is a success: the named person needs an LF Login before they can become
 * designee. The CLA service does not say whether it emailed them, so nothing may claim it did.
 */
export type OrgClaDesigneeNominationOutcome = (typeof ORG_CLA_DESIGNEE_NOMINATION_OUTCOMES)[number];

export interface OrgClaDesigneeNominationResponse {
  outcome: OrgClaDesigneeNominationOutcome;
  email: string;
}

/** Field-level errors from {@link validateOrgClaDesigneeNomination}; empty keys mean valid. */
export interface OrgClaDesigneeNominationValidation {
  fullName?: string;
  email?: string;
}

export type OrgClaDesigneeRefusal = (typeof ORG_CLA_DESIGNEE_REFUSALS)[number];

/** Dismissing the question closes it with `undefined`, as does an assignment. */
export type OrgClaManagerQuestionResult = 'no';

export interface OrgClaManagerQuestionDialogData {
  /** Called once, on Yes. The opener performs the assignment and closes the dialog when it answers. */
  onYes: () => void;
}

export type OrgClaIdentifyManagerField = keyof OrgClaDesigneeNominationValidation;

/** What the dialog closes with. The detail page adds the signing project and sends it. */
export type OrgClaIdentifyManagerResult = Omit<OrgClaDesigneeNominationRequest, 'projectSfid'>;

/** Where Manage in Company Lens goes, as Router commands and query parameters so the Router does the URL encoding. */
export interface CompanyLensClaLink {
  commands: string[];
  queryParams?: Record<string, string>;
}

/** What a CLA row's ⋯ menu offers on Account & Settings › CLAs (#6077). */
export interface AccountClaRowActions {
  download: boolean;
  requestApproval: boolean;
  requestRemoval: boolean;
  contact: boolean;
}

/** A CLA row as Account & Settings › CLAs shows it (#6077): the hub's row, the badge tone of its status and its menu. */
export interface AccountClaRow {
  row: ClaRow;
  statusTone: UiBadgeTone;
  typeLabel: string;
  actions: AccountClaRowActions;
  hasActions: boolean;
}

/** What the Account & Settings CCLA request dialog needs (#6077): the agreement it asks about and which request it makes. */
export interface AccountClaRequestDialogData {
  agreement: MyClaAgreement;
  mode: ClaManagerRequestMode;
}

/**
 * One step of the Account & Settings "Sign a CLA" dialog (#6077): the step component it shows, and the dialog config and ref
 * the hub's signing flow gave that step. The config and ref types are the app's dialog types.
 */
export interface AccountSignDialogStep<C = unknown, R = unknown> {
  component: Type<unknown>;
  config: C;
  ref: R;
}

export interface ProjectClaGroupProject {
  projectSfid: string;
  projectName: string;
  repositoriesCount: number;
}

export interface ProjectClaGroup {
  claGroupId: string;
  claGroupName: string;
  claGroupDescription: string;
  foundationLevelCla: boolean;
  foundationSfid: string;
  foundationName: string;
  iclaEnabled: boolean;
  cclaEnabled: boolean;
  cclaRequiresIcla: boolean;
  templateId: string;
  customTemplate: boolean;
  repositoriesCount: number;
  totalSignatures: number;
  setupCompletionPct: number;
  projects: ProjectClaGroupProject[];
}

export interface ProjectClaGroupDetail extends ProjectClaGroup {
  templateName: string;
  iclaPdfUrl: string | null;
  cclaPdfUrl: string | null;
}

/** The ACS permissions behind the edit actions of a CLA Group (#6717). */
export type ProjectClaEditPermissionKey = Extract<
  ProjectClaPermissionKey,
  'claGroupUpdate' | 'enrollProjectsUpdate' | 'unenrollProjectsUpdate' | 'claGroupTemplateCreate'
>;

/** What the Edit CLA Group dialog sends. The CLA types cannot change after creation, as in PCC. */
export interface ProjectClaGroupUpdate {
  name: string;
  description: string;
}

export interface ProjectClaGroupEditDialogData {
  name: string;
  description: string;
}

/** The template and the project name are shown, not changed: they are what the documents are generated from. */
export interface ProjectClaTemplateEditDialogData {
  templateName: string;
  projectName: string;
}

/** What the Edit Template dialog sends. The template itself stays, as in PCC. */
export interface ProjectClaGroupTemplateUpdate {
  contactEmail: string;
}

/** `locked`: enrolled, but not an Active project right under the page's project, so it cannot be changed from this page. */
export type ProjectClaGroupProjectRowState = 'enrolled' | 'locked' | 'free' | 'taken' | 'unavailable';

/** One project on the Projects tab of a CLA Group whose projects can be changed from this page. */
export interface ProjectClaGroupProjectRow {
  /** A `locked` row has no v2 uid, so it carries EasyCLA's project id. */
  projectUid: string;
  name: string;
  state: ProjectClaGroupProjectRowState;
  /** The other CLA Group's name for a taken project, when EasyCLA's list has it. */
  claGroupName: string | null;
  /** Only for an enrolled or a locked project. */
  repositoriesCount: number | null;
}

/** The Projects tab of a CLA Group: every project with its action, or the enrolled list alone. */
export type ProjectClaGroupProjectsState = { kind: 'loading' } | { kind: 'read-only' } | { kind: 'editable'; rows: ProjectClaGroupProjectRow[] };

export interface ProjectClaGroupProjects {
  claGroupId: string;
  /** False on the page of a project the CLA Group is not filed under, and for a CLA Group that holds the project itself. */
  editable: boolean;
  rows: ProjectClaGroupProjectRow[];
}

export interface ProjectClaGroupList {
  projectUid: string;
  claGroups: ProjectClaGroup[];
}

export type ProjectGithubConnectionStatus = (typeof GITHUB_CONNECTION_STATUSES)[number];

export type ProjectGithubRepositoryOwnership = 'available' | 'this-project' | 'other-project';

export interface ProjectGithubRepository {
  repositoryId: string;
  githubId: string;
  name: string;
  enforced: boolean;
  reachable: boolean;
  ownership: ProjectGithubRepositoryOwnership;
  claGroupId: string | null;
}

export interface ProjectGithubOrganization {
  organizationName: string;
  installed: boolean;
  connectionStatus: ProjectGithubConnectionStatus;
  autoEnabled: boolean;
  autoEnabledClaGroupId: string;
  autoEnabledClaGroupName: string;
  branchProtectionEnabled: boolean;
  repositoryCount: number;
  configureUrl: string | null;
  repositories: ProjectGithubRepository[];
}

export interface ProjectGithubOrganizationList {
  projectUid: string;
  organizations: ProjectGithubOrganization[];
}

export interface ProjectGithubOrganizationCreate {
  organizationName: string;
}

export type ProjectGithubOrganizationRowState = 'installed' | 'not-installed' | 'unreadable';

export interface ProjectGithubOrganizationRow extends ProjectGithubOrganization {
  rowState: ProjectGithubOrganizationRowState;
  repositoryLabel: string;
  installLabel: string;
}

export interface ProjectGithubOrganizationsReadyState {
  kind: 'ready';
  organizations: ProjectGithubOrganization[];
  canCreate: boolean;
  canEnforce: boolean;
  canDisassociate: boolean;
}

export type ProjectGithubOrganizationsState = { kind: 'loading' } | { kind: 'no-access' } | { kind: 'unavailable' } | ProjectGithubOrganizationsReadyState;

export interface ProjectGithubRepositoriesEnforce {
  organizationName: string;
  githubIds: string[];
}

export interface ProjectGithubOrganizationConfig {
  autoEnabled: boolean;
  branchProtectionEnabled: boolean;
}

export type ProjectGithubRepositoryRowState = 'enforceable' | 'enforced' | 'locked' | 'unreachable';

export interface ProjectGithubRepositoryRow extends ProjectGithubRepository {
  rowState: ProjectGithubRepositoryRowState;
  lockReason: string;
  url: string;
  switchLabel: string;
}

export interface ProjectGithubEnforceAllPlan {
  enforceGithubIds: string[];
  unenforceRepositoryIds: string[];
  allEnforced: boolean;
  disabled: boolean;
}

export interface ProjectGithubOrgSettingsDialogData {
  organizationName: string;
  host?: string;
  header?: string;
  saveFailed?: string;
  config: ProjectGithubOrganizationConfig;
  save: (config: ProjectGithubOrganizationConfig) => Observable<void>;
}

export interface ProjectGithubInstallInstructionsInput {
  organizationName: string;
  projectName: string;
  appUrl: string;
}

export type ProjectRepositoriesTab = (typeof PROJECT_REPOSITORIES_TABS)[number]['id'];

export interface ProjectGitlabGroup {
  groupId: number;
  fullPath: string;
  url: string;
  installed: boolean;
  connectionStatus: ProjectGithubConnectionStatus;
  autoEnabled: boolean;
  autoEnabledClaGroupId: string;
  autoEnabledClaGroupName: string;
  branchProtectionEnabled: boolean;
  repositoryCount: number;
  ownedByProject: boolean;
  installUrl: string | null;
  repositories: ProjectGitlabRepository[];
}

export interface ProjectGitlabRepository {
  gitlabId: string;
  name: string;
  url: string;
  enforced: boolean;
  reachable: boolean;
  ownership: ProjectGithubRepositoryOwnership;
  claGroupId: string | null;
}

export interface ProjectGitlabRepositoriesEnforce {
  gitlabIds: string[];
  enforced: boolean;
}

export interface ProjectGitlabRepositoryRow extends ProjectGitlabRepository {
  rowState: ProjectGithubRepositoryRowState;
  lockReason: string;
  switchLabel: string;
}

export interface ProjectGitlabGroupList {
  projectUid: string;
  groups: ProjectGitlabGroup[];
}

export interface ProjectGitlabGroupCreate {
  groupUrl: string;
}

export interface ProjectGitlabGroupRow extends ProjectGitlabGroup {
  rowState: ProjectGithubOrganizationRowState;
  repositoryLabel: string;
  installLabel: string;
  autoEnableLabel: string;
  branchProtectionLabel: string;
  repositoryRows: ProjectGitlabRepositoryRow[];
}

export interface ProjectGitlabGroupsReadyState {
  kind: 'ready';
  groups: ProjectGitlabGroup[];
  canCreate: boolean;
  canEnforce: boolean;
  canConfigure: boolean;
  canDisassociate: boolean;
}

export type ProjectGitlabGroupsState = { kind: 'loading' } | { kind: 'no-access' } | { kind: 'unavailable' } | ProjectGitlabGroupsReadyState;

export interface ProjectGitlabInstallInstructionsInput {
  fullPath: string;
  projectName: string;
  installUrl: string | null;
}

export interface ProjectGerritRepository {
  name: string;
  claEnabled: boolean;
}

export interface ProjectGerritInstance {
  gerritId: string;
  name: string;
  url: string;
  ownedByProject: boolean;
  repositoriesReadable: boolean;
  repositories: ProjectGerritRepository[];
}

export interface ProjectGerritInstanceList {
  projectUid: string;
  claGroupId: string;
  instances: ProjectGerritInstance[];
}

export interface ProjectGerritInstancesReadyState {
  kind: 'ready';
  instances: ProjectGerritInstance[];
  canCreate: boolean;
  canRemove: boolean;
}

export type ProjectGerritInstancesState = { kind: 'loading' } | { kind: 'no-access' } | { kind: 'unavailable' } | ProjectGerritInstancesReadyState;

export type ProjectIclaSignatureStatus = 'active' | 'invalidated';

export interface ProjectIclaSignature {
  signatureId: string;
  userId: string;
  lfUsername: string;
  githubUsername: string;
  gitlabUsername: string;
  name: string;
  docusignName: string;
  email: string;
  signedOn: string;
  status: ProjectIclaSignatureStatus;
  invalidatedAt: string | null;
  /** LF username of whoever invalidated the ICLA, as EasyCLA stores it. */
  invalidatedBy: string | null;
  /** The free-text note given at the invalidation, else a label for EasyCLA's reason code. */
  invalidationReason: string | null;
}

export interface ProjectIclaSignaturePage {
  projectUid: string;
  claGroupId: string;
  signatures: ProjectIclaSignature[];
  /** Pass back as `nextKey` for the following page; `null` on the last page. EasyCLA gives no total. */
  nextKey: string | null;
}

export interface ProjectIclaSignatureQuery {
  searchTerm?: string;
  nextKey?: string;
}

export interface ProjectIclaInvalidate {
  reason: string;
}

export interface ProjectClaDownloadLink {
  url: string;
}

export type ProjectIclaSignaturesStatus = 'loading' | 'no-access' | 'unavailable' | 'ready';

/** The Signatures tab's first page of a search, or the state shown instead of one. */
export interface ProjectIclaFirstPage {
  status: ProjectIclaSignaturesStatus;
  signatures: ProjectIclaSignature[];
  nextKey: string | null;
}

/** A row of the Signatures table, with the display values computed once rather than per render. */
export interface ProjectIclaSignatureRow {
  signature: ProjectIclaSignature;
  handle: string;
  signedOnLabel: string;
}

/** An invalidation confirmed in this session, applied over list pages that EasyCLA may not have caught up with. */
export interface ProjectIclaInvalidation {
  signatureId: string;
  reason: string;
  invalidatedAt: string;
}

export interface ProjectIclaInvalidateDialogData {
  signature: ProjectIclaSignature;
}

/** What the invalidate dialog closes with on confirm; it closes with `null` on cancel or dismiss. */
export interface ProjectIclaInvalidateDialogResult {
  reason: string;
}

export interface ProjectCclaManager {
  name: string;
  lfUsername: string;
  email: string;
}

export interface ProjectCclaApprovalCriterion {
  kind: OrgClaApprovalCriteriaKind;
  value: string;
}

export interface ProjectCclaSignature {
  signatureId: string;
  companyId: string;
  companyName: string;
  signedOn: string;
  managers: ProjectCclaManager[];
  approvalCriteria: ProjectCclaApprovalCriterion[];
}

export interface ProjectCclaSignaturePage {
  projectUid: string;
  claGroupId: string;
  signatures: ProjectCclaSignature[];
  nextKey: string | null;
}

export interface ProjectCclaSignatureQuery {
  searchTerm?: string;
  nextKey?: string;
}

export interface ProjectCclaContributor {
  signatureId: string;
  name: string;
  lfUsername: string;
  githubUsername: string;
  gitlabUsername: string;
  email: string;
  signedOn: string;
}

export type ProjectClaSignatureType = 'icla' | 'ccla';

export interface ProjectClaSignatureTypeOption {
  label: string;
  value: ProjectClaSignatureType;
}

export interface ProjectCclaFirstPage {
  status: ProjectIclaSignaturesStatus;
  signatures: ProjectCclaSignature[];
  nextKey: string | null;
}

export type ProjectCclaPanel = 'managers' | 'criteria' | 'contributors';

export interface ProjectCclaExpandedRow {
  signatureId: string;
  companyId: string;
  panel: ProjectCclaPanel;
}

export interface ProjectCclaManagerRow {
  manager: ProjectCclaManager;
  mailto: string | null;
}

export interface ProjectCclaCriterionRow {
  label: string;
  value: string;
}

export interface ProjectCclaSignatureRow {
  signature: ProjectCclaSignature;
  signedOnLabel: string;
  managers: ProjectCclaManagerRow[];
  criteria: ProjectCclaCriterionRow[];
  contributorsCsvUrl: string;
}

export interface ProjectCclaContributorRow {
  contributor: ProjectCclaContributor;
  handle: string;
  signedOnLabel: string;
}

export interface ProjectCclaReadyContributors {
  status: 'ready';
  contributors: ProjectCclaContributorRow[];
  truncated: boolean;
}

export type ProjectCclaContributorsState = { status: 'loading' } | { status: 'no-access' } | { status: 'unavailable' } | ProjectCclaReadyContributors;

export interface ProjectCclaContributorList {
  projectUid: string;
  claGroupId: string;
  companyId: string;
  contributors: ProjectCclaContributor[];
  truncated: boolean;
}

export type ProjectClaPermissionKey =
  | 'claGroupView'
  | 'claGroupCreate'
  | 'claGroupsInFoundationView'
  | 'foundationEventsView'
  | 'foundationEventsCsvView'
  | 'claGroupDelete'
  | 'enrollProjectsUpdate'
  | 'unenrollProjectsUpdate'
  | 'claGroupUpdate'
  | 'claGroupTemplateCreate'
  | 'projectSignaturesView'
  | 'signedSignatureDocumentView'
  | 'githubOrganizationsCreate'
  | 'githubOrganizationsView'
  | 'githubOrganizationRemove'
  | 'githubRepositoriesCreate'
  | 'githubRepositoryRemove'
  | 'gerritsCreate'
  | 'gerritsView'
  | 'gerritRemove'
  | 'gitlabOrganizationsCreate'
  | 'gitlabOrganizationsView'
  | 'gitlabOrganizationDelete'
  | 'gitlabOrganizationsConfigure'
  | 'gitlabRepositoriesCreate'
  | 'gitlabRepositoriesView'
  | 'gitlabRepositoriesUpdate';

export type ProjectClaPermissions = Record<ProjectClaPermissionKey, boolean>;

export type ProjectClaCreateState = 'enabled' | 'staff-only' | 'hidden';

export type ProjectEasyclaPageState =
  | { kind: 'loading' }
  | { kind: 'not-active'; detail: string }
  | { kind: 'not-available' }
  | { kind: 'no-access' }
  | { kind: 'unavailable' }
  | { kind: 'empty'; detail: string; create: ProjectClaCreateState }
  | { kind: 'ready'; claGroups: ProjectClaGroup[]; canViewActivity: boolean; isLfStaff: boolean; create: ProjectClaCreateState };

export type ProjectClaDetailTab = (typeof PROJECT_CLA_DETAIL_TABS)[number]['id'];

export type ProjectClaTemplateType = 'icla' | 'ccla';

export type ProjectClaFailureState = { kind: 'not-available' } | { kind: 'no-access' } | { kind: 'unavailable' };

export interface ProjectClaGroupDetailReadyState {
  kind: 'ready';
  group: ProjectClaGroupDetail;
  isLfStaff: boolean;
  canViewActivity: boolean;
  permissions: ProjectClaPermissions;
}

export type ProjectClaGroupDetailPageState =
  | Exclude<ProjectEasyclaPageState, { kind: 'empty' } | { kind: 'ready' }>
  | { kind: 'not-found' }
  | ProjectClaGroupDetailReadyState;

export interface ProjectClaAccess {
  projectUid: string;
  permissions: ProjectClaPermissions;
  isLfStaff: boolean;
}

/** A project's shared access request in the browser cache, and when it stops being reused. */
export interface ProjectClaCachedAccess {
  request: Observable<ProjectClaAccess>;
  expiresAt: number;
}

export type ProjectClaActivityScope = 'foundation' | 'cla-group';

export interface ProjectClaActivityEntry {
  id: string;
  when: string;
  actor: string | null;
  summary: string;
  companyName: string;
  projectName: string;
  claGroupName: string;
}

export interface ProjectClaActivityQuery {
  searchTerm?: string;
  nextKey?: string;
}

export interface ProjectClaActivityPage {
  projectUid: string;
  claGroupId: string | null;
  scope: ProjectClaActivityScope;
  entries: ProjectClaActivityEntry[];
  nextKey: string | null;
}

export type ProjectEasyclaPageTab = (typeof PROJECT_CLA_PAGE_TABS)[number]['id'];

export interface ProjectClaActivityRow {
  entry: ProjectClaActivityEntry;
  whenLabel: string;
  actor: string;
  summary: string;
  companyName: string;
  projectName: string;
  claGroupName: string;
}

export interface ProjectClaActivityFirstPage {
  status: ProjectIclaSignaturesStatus;
  scope: ProjectClaActivityScope;
  entries: ProjectClaActivityEntry[];
  nextKey: string | null;
}

/** The legal entity printed on a new CLA Group's documents, or why it cannot be named. */
export type ProjectClaWizardEntity = { status: 'ok'; name: string } | { status: 'missing-name'; legalProjectName: string } | { status: 'not-found' };

export interface ProjectClaWizardTemplate {
  id: string;
  name: string;
  description: string;
}

/** `children-covered` is for a top-level project the wizard was opened on: a project under it already has a CLA Group. */
export type ProjectClaWizardRowState = 'free' | 'taken' | 'unavailable' | 'children-covered';

export interface ProjectClaWizardProjectRow {
  projectUid: string;
  name: string;
  /** 0 is the project the wizard was opened on, 1 a project directly under it. */
  level: 0 | 1;
  /** Active projects directly under the row. Counted for level 0 only. */
  activeChildren: number | null;
  state: ProjectClaWizardRowState;
  /** The CLA Group a `taken` row belongs to. */
  claGroupName: string | null;
}

export type ProjectClaWizardBlockReason = 'project-in-cla-group' | 'projects-in-cla-groups' | 'no-active-projects';

export interface ProjectClaWizardContext {
  projectUid: string;
  projectName: string;
  /** The project has no parent, or its parent is The Linux Foundation: a CLA Group that holds it is at Project Group level. */
  topLevel: boolean;
  entity: ProjectClaWizardEntity;
  templates: ProjectClaWizardTemplate[];
  rows: ProjectClaWizardProjectRow[];
  blocked: ProjectClaWizardBlockReason | null;
}

export type ProjectClaGroupTextError = 'required' | 'first-character' | 'length' | 'characters';

export type ProjectClaWizardSelectionError = 'empty' | 'unknown-project' | 'not-free' | 'siblings' | 'both-levels';

/** The project a new CLA Group is filed under: the project the wizard was opened on, or its parent. */
export type ProjectClaWizardFilingParent = 'project' | 'parent';

export interface ProjectClaNameCheck {
  status: 'available' | 'taken';
  message: string | null;
}

export interface ProjectClaPreviewRequest {
  templateId: string;
  contactEmail: string;
}

export interface ProjectClaGroupCreate {
  name: string;
  description: string;
  iclaEnabled: boolean;
  cclaEnabled: boolean;
  templateId: string;
  contactEmail: string;
  projectUids: string[];
}

export interface ProjectClaGroupCreated {
  claGroupId: string;
  /** Chosen CLA types EasyCLA returned no document for. Empty in the normal case. */
  missingDocuments: ProjectClaTemplateType[];
}

export type ProjectClaWizardStep = 'details' | 'template' | 'projects';

export type ProjectClaWizardPageState =
  | { kind: 'loading' }
  | { kind: 'not-active'; detail: string }
  | { kind: 'no-access' }
  | { kind: 'unavailable' }
  | { kind: 'blocked'; reason: ProjectClaWizardBlockReason }
  /** The server refused this project for good and says why; trying again gets the same answer. */
  | { kind: 'refused'; detail: string }
  | { kind: 'ready'; context: ProjectClaWizardContext };

/** The wizard's entries. Nothing is stored: they live in the page's form until Finish. */
export interface ProjectClaWizardFormValue {
  name: string;
  description: string;
  iclaEnabled: boolean;
  cclaEnabled: boolean;
  templateId: string;
  contactEmail: string;
  /** One entry per listed project, by uid: ticked or not. */
  projects: Record<string, boolean>;
}

/** Step 1 reads the form as one snapshot. `nameDirty` tells a name that was removed from one never typed. */
export interface ProjectClaWizardDetailsSnapshot {
  value: ProjectClaWizardFormValue;
  nameDirty: boolean;
}

/** `refused`: the name passes the lens's rules but not EasyCLA's own; asking again gets the same answer. */
export type ProjectClaNameLookupStatus = 'idle' | 'checking' | 'available' | 'taken' | 'refused' | 'unavailable';

/** `name` is the name the answer is for, so an answer is never read for a newer name. `message` is EasyCLA's sentence for `taken`. */
export interface ProjectClaNameLookup {
  status: ProjectClaNameLookupStatus;
  name: string;
  message: string | null;
}

/** `url` is a blob address the page made from the PDF bytes; it is released when replaced. */
export type ProjectClaPreviewState = { kind: 'loading' } | { kind: 'ready'; url: string } | { kind: 'failed' };

export interface ProjectClaWizardPreview {
  claType: ProjectClaTemplateType;
  state: ProjectClaPreviewState;
}

export type ProjectClaTypeWarning = 'none' | 'ccla-only' | 'icla-only';

/** Why a row of step 3 cannot be ticked now. The first three are the row's own state; the last two lift when the other row is unticked. */
export type ProjectClaWizardRowLock = Exclude<ProjectClaWizardRowState, 'free'> | 'sibling-ticked' | 'other-level-ticked';

export type ProjectClaWizardSubmitPhase = 'idle' | 'submitting' | 'done';

/**
 * What the page does with a refused or failed create. `projects-changed`: the projects on the screen are out of date, so they are
 * read again. Both it and `failed` carry the text shown above the project table.
 */
export type ProjectClaWizardCreateFailure =
  | { kind: 'name-taken' }
  | { kind: 'projects-changed'; message: string }
  | { kind: 'no-access' }
  | { kind: 'failed'; message: string };
