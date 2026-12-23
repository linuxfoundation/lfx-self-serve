// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal, WritableSignal } from '@angular/core';
import type { Subject } from 'rxjs';
import type { CdpCompanyItem } from './cdp-company.interface';

import type { Account } from './account.interface';
import type { OrgLensEmployeeViewGrant } from './org-lens-view-mode.interface';

/** Selector row. Spec 002: the org account id (18-char SFID) is the canonical identifier; `uid` and `accountId` both carry it. */
export interface OrgItem {
  /** Org account id (18-char SFID), sourced from the indexed `b2b_org` doc id. */
  uid: string;
  /** Org account id (18-char SFID); equals `uid`. Kept nullable for pre-spec-002 callers. */
  accountId: string | null;
  /** Display name; query-service strips nameless orgs so always non-empty in practice. */
  name: string;
  /** Logo URL; null when no logo configured. */
  logoUrl: string | null;
  /** Optional primary web domain (e.g. "acme-motors.example"). */
  primaryDomain?: string | null;
  /** LF member-org flag when the indexed doc exposes it. */
  isMember?: boolean;
  /** Spec 022 — populated only for inherited (cascading) rows; the parent org's display name, used to render the dropdown tooltip. */
  parentName?: string | null;
  /** LF membership status from the indexed doc; supplementary detail behind the membership chip. `omitempty` upstream, so absent for many orgs and the UI must degrade to the bare chip. */
  status?: string | null;
  /** False only for a row surfaced by LF-team catalogue search that the caller holds no role of their own on. Absent means true, preserving today's meaning for pre-existing callers. */
  isAssigned?: boolean;
  /**
   * Lowercase URL-identity slug from the indexed `b2b_org` doc (`data.slug`, derived by member-service
   * from the org name, spec 050 DR-007). Null/absent when the org has none — callers fall back to
   * `uid` for the `/org/{segment}/…` address (spec 050, DR-001). Never generated client-side.
   */
  slug?: string | null;
  /** True for an org the caller reaches only as its CLA Manager (see `OrgResolveResponse.claOnly`). Absent means false. */
  claOnly?: boolean;
  /** True on a CLA-only row when the employee-view lookup ran and answered "not an employee" for the caller (epic #5845), so the client may drop any stale employee-view or full-access mode for it. Absent when the lookup did not run or could not answer. */
  employeeViewChecked?: boolean;
  /** True for the company the caller reaches only through the all employee view (epic #5845). Absent means false. */
  employeeView?: boolean;
  /** True for a company the caller reads at full width only through the authorizer (`b2b_org#auditor`, no roster grant) and who would otherwise also qualify as an employee. Never CLA-only. Absent means false. */
  fullAccess?: boolean;
  familyRootUid?: string;
  familyRootName?: string | null;
}

/** Row projection with role-decoration + selection metadata resolved once per render. */
export interface DisplayOrgItem {
  item: OrgItem;
  isSelected: boolean;
  roleLabel: string;
  roleIcon: string;
  /** Spec 022 — non-empty only for inherited rows; rendered as a PrimeNG `pTooltip` on the role badge (Clarifications Q2). */
  roleTooltip: string;
}

/** Wire shape returned by `GET /api/nav/org-items` per `contracts/bff-org-items.md`. */
export interface OrgItemsResponse {
  items: OrgItem[];
  /** Null when no more pages remain. */
  next_page_token: string | null;
  /** True only on the deterministic-empty failure response (FR-005); false even when items is `[]` on a real-empty page. */
  upstream_failed: boolean;
  /** Optional total when upstream returns it cheaply; clients tolerate null. */
  total?: number | null;
  /**
   * M3 — the caller's CLA-only organizations are not on this page and should be fetched with
   * `cla_only=1`, then listed after the held rows. Set on a first page for a non-staff caller who
   * holds at least one grant and whose roster answered; absent otherwise.
   */
  cla_only_deferred?: boolean;
}

/** BFF → query-service shape built by `OrgNavigationService.buildQuery`. */
export interface OrgItemsQuery {
  type: 'b2b_org';
  /** Set only when caller passed a non-whitespace `name`. */
  name?: string;
  /** Set only on continuation requests. */
  page_token?: string;
  /** `best_match` when name is set; `name_asc` otherwise. */
  sort: 'name_asc' | 'best_match';
  /** Always present (possibly empty); FGA is enforced upstream without explicit filters. */
  filters: string[];
  /** Used by the `selected_uid` injection second-call path. */
  filters_or?: string[];
}

/** Internal getter param shape used by `OrgNavigationService.getOrgItems`. */
export interface GetOrgItemsParams {
  pageToken?: string;
  name?: string;
  /** Pin a uid at the top of the first page when it falls outside the natural results. Mutually exclusive with `pageToken`. */
  selectedUid?: string;
  /** M3 — answer only the caller's CLA-only organizations, unfiltered and alphabetical. Mutually exclusive with `pageToken`. */
  claOnly?: boolean;
}

/** A switcher row plus the section heading it introduces, if any. A heading is carried by the first row of its group so an empty group cannot leave a stray heading behind. */
export interface OrgSelectorRow {
  display: DisplayOrgItem;
  /** Non-null only on the first row of a section, and only when the list is sectioned at all. */
  heading: string | null;
  /** Membership chip text, precomputed so the template reads a prepared value rather than calling a method per change-detection pass. Null on assigned rows, which carry no chip. */
  membershipLabel: string | null;
  /** Finer membership status behind the chip's tooltip, repeated as screen-reader text because a tooltip on a non-focusable span is never announced. Null when upstream omits it. */
  membershipStatus: string | null;
}

/** One Salesforce family the caller holds organizations in — the unit a roll-up combines (#4125). */
export interface OrgRollUpFamily {
  /** The family's top Salesforce account id; the roll-up's address and request key are built from it. */
  rootUid: string;
  /** Display name of the family's top account, or null when it is not known yet. */
  name: string | null;
  /** The caller's organizations in this family, de-duplicated. */
  orgUids: string[];
}

/** One of the caller's organizations within a family, as `GET /api/orgs/me/roll-up-set` returns it (#4126). */
export interface OrgRollUpSetOrg {
  uid: string;
  accountId: string;
  name: string;
  logoUrl: string | null;
}

/** One Salesforce family in the roll-up set (#4126). `orgs` are flat peers; the family's top account id appears once, as `rootUid`. */
export interface OrgRollUpSetFamily {
  /** The family's top Salesforce account id. */
  rootUid: string;
  rootName: string | null;
  rootLogoUrl: string | null;
  /** Only the organizations in this family the caller can access, alphabetical by name. */
  orgs: OrgRollUpSetOrg[];
}

/** Wire shape of `GET /api/orgs/me/roll-up-set` (#4126) — the caller's organizations grouped by Salesforce family, families alphabetical by `rootName`. */
export interface OrgRollUpSetResponse {
  families: OrgRollUpSetFamily[];
  /** True when the family walk was truncated or failed, so the families are a lower bound rather than the complete set. */
  degraded: boolean;
  lookupOutcome: OrgLensLookupOutcome;
}

export interface OrgLensRollUpScope {
  rollUpKey: string;
  rootUid: string;
  members: OrgRollUpSetOrg[];
  complete: boolean;
  excludedCount: number;
}

export interface OrgLensRollUpCoverage {
  complete: boolean;
  excludedCount: number;
}

export interface OrgStaffRollUpFamily {
  family: OrgRollUpSetFamily;
  complete: boolean;
}

/** Where the caller's families stand: `pending` until the roll-up set first answers, `server` once it has (successfully or not). */
export type OrgRollUpFamiliesSource = 'pending' | 'server';

/** A family roll-up entry in the switcher, precomputed so the template reads prepared values rather than calling a method per change-detection pass. */
export interface OrgRollUpSelectorRow {
  rootUid: string;
  name: string;
  subtitle: string;
  organizationCount: number;
  isSelected: boolean;
}

export type OrgRollUpPickSource = 'family-row' | 'staff-search';

export interface OrgRelatedCompanyRow {
  org: OrgRollUpSetOrg;
  isSelected: boolean;
  roleLabel: string;
  roleIcon: string;
  roleTooltip: string;
}

/** Spec 022 — cascading-grant entry; each item carries the direct-granted parent it inherits from. */
export interface CascadingRoleGrant {
  /** Child org's uid (the inherited grant target). */
  uid: string;
  /** Direct-granted parent org's uid that propagates the role. */
  parentUid: string;
  /** Parent org's display name, used for the dropdown tooltip ("View-only access inherited from {parentName}"). */
  parentName: string;
}

/** Wire shape returned by `GET /api/orgs/me/role-grants` — writers/auditors are disjoint (writer-wins). */
export interface RoleGrantsResponse {
  /** Direct writer-role `b2b_org.uid` values (`writers[].username === caller && invite_status === 'accepted'`); disjoint from auditors/cascading sets. Since LFXV2-3029 this is the direct-only *persona* answer for the selector badge, NOT the edit gate. `writers` ∪ `cascadingWriters` is the caller's roster-editor set (`editorSet` / `hasEditorAccess`); Org Lens edit gates follow `writer` on the org (#3136) via `OrgEditAccessService` on the client and `resolveOrgLensEdit` on the server. */
  writers: string[];
  /** `b2b_org.uid` values where caller has direct `auditor` AND is NOT a direct writer on the same org. */
  auditors: string[];
  /** Spec 022 — uids inherited via a direct-granted parent (`data.is_parent === true`); each carries `parentUid` + `parentName` for the tooltip and is disjoint from `writers` (D-005, direct wins on tie). */
  cascadingWriters: CascadingRoleGrant[];
  /** Spec 022 — analogous to `cascadingWriters` for the auditor role. Disjoint from `auditors`. */
  cascadingAuditors: CascadingRoleGrant[];
  /** Caller's resolved username (from JWT). */
  username: string;
  /** Server-side load timestamp (ISO 8601 UTC). */
  loaded_at: string;
  /** Caller is a member of a team in `ORG_WIDE_READ_TEAM_IDS` — the teams that read every `b2b_org`, through a plain `auditor` grant (`lf-staff`) or the `global_org_admin` relation (#3077). `false` whenever the determination could not be completed, so it is fail-closed rather than unknown (see `staffCheck`). It is an affordance signal (switcher + catalogue search), never a read gate — the gate asks the authorizer per org, so an explicitly-granted caller still reads that org with this false. Distinct from `PersonaResult.isLFStaff`, which is a separate staff-only check with separate consumers. Always present, never optional, so a client cannot read "absent" as "unknown". Orthogonal to the grant arrays. */
  isStaff: boolean;
  /** #2961 — the caller is in `team:lf-contractor` and not `isStaff`. Contractors read an organization only through an explicit grant, so this only explains an empty Org Lens (`contractor-no-grant`); it grants nothing and never widens the switcher. `false` whenever the team check did not complete (see `staffCheck`). Optional for rolling deploys: absent ⇒ `false`. */
  isContractor?: boolean;
  /** LFXV2-3029 — true when the caller's inherited grants could not be fully resolved, so the arrays above are a lower bound rather than the complete set. Lets the client say the lookup broke rather than that the caller has no organizations, and tells a server gate to answer "unverifiable" (503) instead of "denied" (403) on a negative. Never invalidates an entry that IS listed: every uid present is authoritative. Always present. */
  degraded: boolean;
  /**
   * Spec 053 (FR-020) — why the arrays above may be incomplete. `failed`: the roster never loaded and
   * the answer is unknown; `partial`: direct grants loaded but the inherited roll-up is a lower bound;
   * `ok`: complete. Optional for rolling deploys: absent ⇒ derive from `degraded` (`true` → `partial`).
   */
  lookupOutcome?: OrgLensLookupOutcome;
  /**
   * Spec 053 (FR-011) — whether the LF-team membership check answered. `failed` means it threw and
   * `isStaff` is a fail-closed `false`, so the client MUST render the staff-check state and never the
   * employee no-access copy. Absent ⇒ `ok`.
   */
  staffCheck?: OrgLensStaffCheck;
  /**
   * Spec 053 (FR-011) — random per-computation UUID, present only when `staffCheck === 'failed'`; the
   * same id is logged with that computation's lookup warnings and sent as the `X-Correlation-Id`
   * response header (`ORG_ROLE_GRANTS_CORRELATION_HEADER`), so a caller quoting it can be found. Never
   * `req.id` (a per-process counter). It is the id logged by the computation that produced the result
   * — within the short failed-check cache window (`ORG_ACCESS_AWARE_FAILED_STAFF_CHECK_CACHE_TTL_MS`)
   * that may be an earlier request's, which is why it is not this request's `X-Request-Id`.
   */
  correlationId?: string;
  /**
   * Organizations (18-char SFIDs) the caller reaches only as a CLA Manager, from their own
   * `cla-manager` scopes. Filled only when every grant array above is empty and `isStaff` is false;
   * empty when the scopes could not be read. Grants the EasyCLA tab of these orgs and nothing else.
   * Optional for rolling deploys: absent ⇒ empty.
   */
  claManagerOrgs?: string[];
  /**
   * M3 — `failed` when the caller's `cla-manager` scopes were asked for and could not be read, so an
   * empty `claManagerOrgs` is unknown rather than "manages nothing" and the client renders the outage
   * state with Retry. Absent ⇒ `ok`.
   */
  claManagerLookup?: 'ok' | 'failed';
  /**
   * Epic #5845 — `failed` when the all employee view lookup was asked for and could not answer (a work-history, email, company or
   * timeout failure), so the absence of `employeeView` is unknown rather than "not an employee" and the client renders the outage
   * state with Retry. Absent ⇒ `ok` (including a flag-off server and a caller who holds something).
   */
  employeeViewLookup?: 'ok' | 'failed';
  /**
   * #4225 — the caller's own employment affiliation, used only to pick between `no-organization` and
   * `affiliated-no-grant` when the caller holds nothing. Resolved server-side because the client
   * cannot read it: the employer comes from CDP work history, and its membership from the warehouse
   * row that carries both the LF account and the crowd.dev organization behind it. Deliberately not
   * the `b2b_org` index, whose per-row read filter is the `auditor` grant this caller does not hold.
   * Computed only when every grant array is empty and the caller is neither staff nor a contractor —
   * it costs nothing for a caller who holds something. Grants nothing: it only chooses wording.
   * Optional for rolling deploys: absent ⇒ treat as `lookup: 'failed'`, i.e. keep today's copy.
   */
  affiliation?: OrgLensAffiliationVerdict;
  /**
   * Epic #5845 — the company the caller may open in the all employee view (read-only, no names or emails):
   * their current employer is an active LF member and they hold a verified email on that company's domain (the website host of its active membership for now).
   * Computed only when the caller holds no grant and is not staff, like `affiliation`, but with no affiliation
   * pre-filter: the strict lookup considers every present employer. Absent for everyone else. A lookup that could
   * not answer (an error or the lookup budget) is reported as `employeeViewLookup: 'failed'`, the retryable outage
   * state, never as "not an employee". Never widens what a grant holder sees.
   */
  employeeView?: OrgLensEmployeeViewGrant;
  /**
   * Epic #5845 — uid of a company the caller reads at FULL width through the authorizer alone (`b2b_org#auditor`, absent
   * from the roster) and who also qualifies as an employee there. The client never stores authorizer entitlements in its
   * grant sets, so without this it would classify the company CLA-only (when the caller also manages its CLAs) or
   * unaddressable. Same computation entry rule as `employeeView`; absent for everyone else.
   */
  fullAccessOrgUid?: string;
}

/**
 * #4225 — what the BFF could establish about the caller's own employer. `lookup: 'failed'` means the
 * question was asked and not answered (CDP or the warehouse unreachable, no asserted username, the
 * employer carries no crowd.dev organization id to resolve it by, or that id is absent from the
 * account-grain `ORG_LENS_ACCOUNT_CONTEXT` view — the known gap in `lens-system.md`, which is why
 * `failed` appears even when CDP and the warehouse are healthy), which the client must treat as
 * "unknown" and fall back to `no-organization` rather than assert something new and wrong
 * (spec 053 FR-011, never fall through).
 */
export interface OrgLensAffiliationVerdict {
  /** The caller has an *ongoing* employer on their CDP work history; a job they have left does not count. */
  hasEmployer: boolean;
  /** That employer's crowd.dev organization matched an LF account flagged `IS_MEMBER`. Only meaningful when `lookup === 'ok'`. */
  employerIsMember: boolean;
  /** Whether the determination completed. */
  lookup: 'ok' | 'failed';
}

/** Spec 053 — completeness of the caller's organization-list lookup. */
export type OrgLensLookupOutcome = 'ok' | 'partial' | 'failed';

/** Spec 053 — whether the LF-team membership check answered. */
export type OrgLensStaffCheck = 'ok' | 'failed';

/**
 * Response of `GET /api/orgs/resolve/:segment` (spec 050). Resolves a `/org/{segment}/…` address
 * segment — a lowercase slug or an 18-char SFID — to the organization it names, **only** when the
 * caller can read it: resolution rides query-service with the caller's context, so an organization
 * the caller does not hold is a 404 indistinguishable from an unknown segment (DR-002).
 */
export interface OrgResolveResponse {
  /** Org account id (18-char SFID). */
  uid: string;
  /** Lowercase URL-identity slug; null when the org has none (address uses `uid`). */
  slug: string | null;
  /** Display name — only ever returned for an org the caller has just proven `auditor` on, or holds a `cla-manager` scope on (`claOnly`). */
  name: string;
  /** True when the caller reaches this org only as its CLA Manager: no Org Lens read, so only its EasyCLA tab opens. Absent means false. */
  claOnly?: boolean;
  /** True on a CLA-only answer when the employee-view lookup ran and answered "not an employee" (epic #5845); absent when it did not run or could not answer, so the answer is not authoritative about the employee view. */
  employeeViewChecked?: boolean;
  /** True when the caller reaches this org only through the all employee view (epic #5845). Absent means false. */
  employeeView?: boolean;
  /** True when the caller reads this org at full width through the authorizer alone and is not CLA-only (epic #5845). Absent means false. */
  fullAccess?: boolean;
}

/** Whether an org-profile field's value was measured or is unavailable for the company (a CDP company's account fields). */
export type OrgProfileFieldState = 'measured' | 'unavailable';

/** Account-held Company Profile fields whose availability travels with the shared profile record. */
export type OrgProfileAccountField = 'description' | 'website' | 'primaryDomain' | 'numberOfEmployees' | 'industry' | 'sector' | 'crunchBaseUrl' | 'updatedAt';

/** The two addresses returned by `GET /api/orgs/uid/:uid/addresses`. */
export type OrgProfileAddressField = 'primaryAddress' | 'billingAddress';

/** Open source facts a CDP Company Profile adds; `companyKind: 'cdp'` only. */
export interface OrgProfileCdpFacts {
  topProjectName: string | null;
  topProjectState: OrgProfileFieldState;
  /** `YYYY-MM` of the latest counted activity; null when none is on record. */
  lastActiveMonth: string | null;
  lastActiveState: OrgProfileFieldState;
}

/**
 * Canonical company record returned by `GET /api/orgs/uid/:uid`: an account company's member-service record, or a
 * CDP company's profile served under the CDP id by the same endpoint (lfx-self-serve#2092, #6619).
 */
export interface OrgCanonicalRecord {
  /** Company key: the 18-char SFID for an account company, or the CDP id for a CDP company; equals `accountId`. */
  uid: string;
  /** Company key; equals `uid`. Nullable only for defensive callers. */
  accountId: string | null;
  name: string;
  description?: string | null;
  website?: string | null;
  primaryDomain?: string | null;
  logoUrl?: string | null;
  industry?: string | null;
  sector?: string | null;
  numberOfEmployees?: number | null;
  /** Crunchbase profile URL (spec 021). */
  crunchBaseUrl?: string | null;
  /** Last-modified timestamp from upstream (ISO 8601 UTC); displayed as "Last Updated" on the profile page (spec 021). */
  updatedAt?: string | null;
  /** Parent org account id (18-char SFID); null for top-level orgs. */
  parentUid?: string | null;
  /** Lowercase URL-identity slug from member-service; null when the org has none (spec 050). */
  slug?: string | null;
  isMember: boolean;
  /** `account` for a company account, `cdp` for a CDP company served by the same key. Absent means account. */
  companyKind?: 'account' | 'cdp';
  /** State of each account-held profile field; absent means measured (older servers and test fixtures). */
  fieldStates?: Record<OrgProfileAccountField, OrgProfileFieldState>;
  /** CDP-only open source facts, present when `companyKind` is `cdp`. */
  cdpFacts?: OrgProfileCdpFacts;
}

/** Partial-update payload for `PUT /api/orgs/:accountId` (spec 021/002, account-id keyed). Only changed fields are included. Excludes `name` (locked at UI) and `logoUrl` (deferred). */
export interface OrgUpdateRequest {
  description?: string;
  website?: string;
  industry?: string;
  sector?: string;
  crunchBaseUrl?: string;
  numberOfEmployees?: number | null;
}

/** Snake_case body for member-service `PUT /b2b_orgs/{uid}` — mirrors upstream Goa `B2BOrgUpdateBody` (spec 021). */
export interface MemberServiceB2bOrgUpdateBody {
  description?: string;
  website?: string;
  industry?: string;
  sector?: string;
  crunch_base_url?: string;
  number_of_employees?: number | null;
}

/** Editable form fields for the Org Profile edit view — drives dirty-check + validation (spec 021). */
export interface OrgProfileEditableFields {
  description: string;
  website: string;
  numberOfEmployees: number | null;
  crunchBaseUrl: string;
  industry: string;
  sector: string;
}

/** Single physical address (spec 021). */
export interface OrgAddress {
  line1: string;
  city: string;
  stateProvince: string;
  postalCode: string;
  country: string;
}

/** Response shape for `GET /api/orgs/uid/:uid/addresses`: an account company's addresses or a CDP company's unavailable state. */
export interface OrgAddressesResponse {
  primaryAddress: OrgAddress | null;
  billingAddress: OrgAddress | null;
  /** State of each address; absent means measured (older servers and test fixtures). */
  fieldStates?: Record<OrgProfileAddressField, OrgProfileFieldState>;
}

/** Snowflake row shape returned by `ORG_LENS_ADDRESSES` lookups. */
export interface OrgLensAddressesWarehouseRow {
  BILLING_STREET: string | null;
  BILLING_CITY: string | null;
  BILLING_STATE: string | null;
  BILLING_POSTAL_CODE: string | null;
  BILLING_COUNTRY: string | null;
  SHIPPING_STREET: string | null;
  SHIPPING_CITY: string | null;
  SHIPPING_STATE: string | null;
  SHIPPING_POSTAL_CODE: string | null;
  SHIPPING_COUNTRY: string | null;
}

/** Internal page result used by the client `OrgNavigationService` reactive pipeline. `reset=true` marks a fresh first page. */
export interface OrgListPage {
  items: OrgItem[];
  nextPageToken: string | null;
  upstreamFailed: boolean;
  reset: boolean;
  /** The search term the page was fetched with. */
  term?: string;
  /** The response's `cla_only_deferred`: the caller's CLA-only rows arrive from a separate request. */
  claOnlyDeferred?: boolean;
  /** The `selected_uid` a first page was fetched with, or `null` (always `null` on next pages). */
  pinnedUid?: string | null;
}

/** Carries dispatch generation so stale responses can be filtered out of the merged stream (FR-011 race-guard). */
export interface TaggedOrgListPage {
  page: OrgListPage;
  generation: number;
}

/** Client-side reactive state container — single-state since orgs are a flat universe (no foundation/project bifurcation). */
export interface OrgListState {
  searchTerm: WritableSignal<string>;
  items: Signal<OrgItem[]>;
  loading: WritableSignal<boolean>;
  loaded: WritableSignal<boolean>;
  nextPageToken: WritableSignal<string | null>;
  hasMore: Signal<boolean>;
  /** Last response reported an upstream failure. Lets the list say the search broke rather than that nothing matched — indistinguishable otherwise for a caller with no assigned rows. */
  upstreamFailed: WritableSignal<boolean>;
  pendingDefaultSelection: WritableSignal<boolean>;
  /** Incremented on every reset; nextPage emissions tagged with the value at dispatch. */
  generation: WritableSignal<number>;
  loadMore$: Subject<string>;
  reload$: Subject<void>;
}

/** Shape of `b2b_org.data` from the query-service indexed document — only fields the selector reads. */
export interface B2bOrgIndexedDoc {
  /** Canonical 18-char Salesforce Account id (same value as `project_membership.b2b_org_uid`). */
  uid?: string;
  sfid?: string | null;
  name?: string;
  logo_url?: string | null;
  primary_domain?: string | null;
  /** Additional normalized domains of the company (Salesforce `Domain_Alias__c`). */
  domain_aliases?: string[] | null;
  is_member?: boolean;
  /** Spec 022 — true when this org has child orgs in the b2b_org index. Drives cascading-children lookup per D-004. */
  is_parent?: boolean;
  /** Member-service `LF_Membership_Status__c` (`json:"status,omitempty"`), published whole by the indexer. Frequently absent. */
  status?: string | null;
  /** LFXV2-3029 — already published by the indexer; the upward-traversal edge for the connected-component walk. Absent for top-level orgs. */
  parent_uid?: string | null;
  /** Spec 050 — lowercase URL-identity slug derived by member-service from the org name (spec 050 DR-007); absent when the name yields none. */
  slug?: string | null;
  /** LFXV2-3029 — denormalized parent name/logo, already published; avoids a second lookup for the source-organization name in the provenance tooltip. Absent for top-level orgs. */
  parent_detail?: {
    uid?: string | null;
    name?: string | null;
    logo_url?: string | null;
  } | null;
}

/** One accepted-or-pending member entry in the flattened `members[]` indexer view (member-service `b2bOrgMemberView`). */
export interface B2bOrgSettingsMember {
  username?: string | null;
  /** `writer` wins when a user holds both roles (member-service dedupes writer-first). */
  role?: 'writer' | 'auditor';
  /** Only `accepted` invites count as grants (D-002, FR-002). Revoked/expired are excluded from the index entirely. */
  invite_status?: 'pending' | 'accepted' | 'revoked' | 'expired';
}

/**
 * Shape of `b2b_org_settings.data` from the query-service "what can I see" pattern.
 *
 * The member-service indexer flattens writers+auditors into a single `members[]` array
 * with a `role` discriminator (see `b2bOrgSettingsIndexerView` in messaging.go). The legacy
 * `writers[]`/`auditors[]` fields are kept for backward compatibility with any docs that
 * have not yet been re-indexed.
 */
export interface B2bOrgSettingsDoc {
  /** Current indexer shape — flattened members with a `role` discriminator. */
  members?: B2bOrgSettingsMember[];
  /** @deprecated Legacy pre-flatten shape; read as a fallback only. */
  writers?: {
    username?: string | null;
    /** Spec 022 — only `accepted` invites count as grants (D-002, FR-002). */
    invite_status?: 'pending' | 'accepted' | 'revoked';
  }[];
  /** @deprecated Legacy pre-flatten shape; read as a fallback only. */
  auditors?: {
    username?: string | null;
    /** Spec 022 — only `accepted` invites count as grants (D-002, FR-002). */
    invite_status?: 'pending' | 'accepted' | 'revoked';
  }[];
}

/** Raw response from member-service `GET /b2b_orgs/{uid}` (snake_case; BFF transforms to camelCase). */
export interface MemberServiceB2bOrgResponse {
  uid: string;
  sfid?: string | null;
  name: string;
  description?: string | null;
  website?: string | null;
  primary_domain?: string | null;
  /** Normalized alternate domains registered for the company; an employee's verified email may match any of them. */
  domain_aliases?: string[] | null;
  logo_url?: string | null;
  /** Spec 050 — lowercase slug derived from the org name by member-service (DR-007); `omitempty` upstream. */
  slug?: string | null;
  industry?: string | null;
  sector?: string | null;
  number_of_employees?: number | null;
  /** Crunchbase URL on the upstream record (spec 021). */
  crunch_base_url?: string | null;
  /** Upstream last-modified timestamp (spec 021). */
  updated_at?: string | null;
  parent_uid?: string | null;
  is_member?: boolean;
}

/** Per-row caller role persona (spec 022 D-005 + FR-011a). The four variants are pairwise disjoint per uid; `direct-*` rows get the Edit button, `inherited-*` rows get a tooltip-only disclosure. */
export type OrgRolePersona = 'direct-writer' | 'direct-auditor' | 'inherited-writer' | 'inherited-auditor';

/** The four grant sets a viewer holds on organizations, direct and roll-up-derived, as `OrgRoleGrantsService` publishes them. Input to `resolveOrgRolePersona` and the default-organization ranking. */
export interface OrgRoleGrantSets {
  writerSet: ReadonlySet<string>;
  inheritedWriterSet: ReadonlySet<string>;
  auditorSet: ReadonlySet<string>;
  inheritedAuditorSet: ReadonlySet<string>;
}

/** Resolved per-uid role with source qualifier and the parent uid it inherits from (cascading rows only) — spec 022 D-005. Crossed-service payload between `OrgRoleGrantsService` and `OrgNavigationService`. */
export interface ResolvedOrgRole {
  roleSource: OrgRolePersona;
  /** Direct-granted parent's uid; present only on inherited rows. */
  parentUid?: string;
  /** Direct-granted parent's display name; present only on inherited rows. */
  parentName?: string;
}

/** Cross-service payload — the resolved access-aware map plus the org-details lookup needed to materialise wire rows. */
export interface AccessAwareOrgsResult {
  /** Per-uid resolved role; iteration order matches insertion (direct first, then cascading per parent). */
  resolved: Map<string, ResolvedOrgRole>;
  /** uid → b2b_org indexed doc; covers both direct grants and cascading children. */
  orgDocByUid: Map<string, B2bOrgIndexedDoc>;
  /** True when any upstream dependency failed while building the access-aware set. */
  upstreamFailed: boolean;
  /** ISO 8601 UTC timestamp set when this resolution started; surfaces in `RoleGrantsResponse.loaded_at`. */
  loadedAt: string;
  /** Caller's resolved username (echoed back through `RoleGrantsResponse.username`). */
  username: string;
  /** Caller is a member of a team in `ORG_WIDE_READ_TEAM_IDS`. Resolved independently of the roster, so it is meaningful even when `resolved` is empty or `upstreamFailed` is true. */
  isStaff: boolean;
  /** #2961 — caller is in `team:lf-contractor` and not `isStaff`; resolved in the same batched team check as `isStaff`, fail-closed `false`. */
  isContractor: boolean;
  /** LFXV2-3029 — true when the inherited portion of the set is a lower bound: the connected-component walk hit a hard cap or failed outright, authoritative classification of discovered candidates could not be completed, or a direct grant's `b2b_org` doc never landed so its component was never walked. Distinct from `upstreamFailed`: the direct-grant roster still loaded, and every entry in `resolved` is still authoritative — this flags what is *missing*, so it must never be read as invalidating an org that is present. Surfaces on `RoleGrantsResponse.degraded`. */
  degraded: boolean;
  /** Spec 053 — whether `resolveIsStaff` answered; `failed` results are cached only under `ORG_ACCESS_AWARE_FAILED_STAFF_CHECK_CACHE_TTL_MS` (see `getAccessAwareOrgs`). */
  staffCheck: OrgLensStaffCheck;
  familyRoots: Map<string, OrgFamilyRoot>;
  /** Spec 053 — per-computation UUID echoed into that computation's warnings. Set on every computed result; surfaced on the wire (`RoleGrantsResponse.correlationId`) only when `staffCheck === 'failed'`. */
  correlationId?: string;
}

export interface OrgFamilyRoot {
  rootUid: string;
  rootName: string | null;
  rootLogoUrl: string | null;
}

/** Serializable form of `AccessAwareOrgsResult` for the shared cache — Maps stored as ordered entry arrays. */
export interface AccessAwareOrgsCacheEntry {
  resolved: [string, ResolvedOrgRole][];
  orgDocByUid: [string, B2bOrgIndexedDoc][];
  upstreamFailed: boolean;
  loadedAt: string;
  username: string;
  /** Required, so an entry written before this field existed fails the shape guard and is recomputed rather than answering `undefined` for an LF-team caller. */
  isStaff: boolean;
  /** #2961 — required, so an entry written before this field existed fails the shape guard and is recomputed rather than hiding the contractor state for the rest of the TTL. */
  isContractor: boolean;
  /** Required, so an entry written by the direct/downward-only resolver fails the shape guard and is recomputed rather than presenting an incomplete legacy result as a complete connected-component classification. */
  degraded: boolean;
  /** Required, so an entry written before spec 053 fails the shape guard and is recomputed rather than answering `undefined` for the staff-check state. */
  staffCheck: OrgLensStaffCheck;
  familyRoots: [string, OrgFamilyRoot][];
  /** Stored with a `failed` staff check so a short-TTL hit renders the reference that was logged; a `failed` entry without it (or with `isStaff: true` or `isContractor: true`) fails the shape guard. */
  correlationId?: string;
}

/** One CDP row in the org selector: the search item plus the logo fallback initial, computed once when mapped. */
export interface OrgSelectorCdpRow extends CdpCompanyItem {
  initial: string;
}

/**
 * The org selector's CDP group for the current search term: `loading` until the CDP
 * search settles, then its rows, or `unavailable` when the read missed its deadline, failed, or its list was stale.
 */
export interface OrgSelectorCdpGroup {
  /** The trimmed term the group answers; the group renders only while it is still the search box's term. */
  term: string;
  status: 'loading' | 'settled';
  items: OrgSelectorCdpRow[];
  unavailable: boolean;
}

/**
 * What the org selector's trigger card shows on a CDP company page instead of the selected B2B company. `pending` while
 * the page has not answered yet (also the server render), so the card carries no name, logo or tag until it does.
 */
export interface OrgSelectorCdpTrigger {
  name: string;
  logoUrl: string;
  pending: boolean;
}

/** A catalogue organization resolved from an address, with the access answers its selector row carries. */
export interface NamedOrganization {
  account: Account;
  claOnly: boolean;
  employeeViewChecked?: boolean;
  employeeView?: boolean;
  fullAccess?: boolean;
}
