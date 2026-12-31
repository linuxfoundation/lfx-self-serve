// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Raw shapes returned by the upstream EasyCLA "My CLAs" endpoints
// (via lfx-gateway /cla-service/v4). Server-only — the client sees the
// normalized @lfx-one/shared MyCla* interfaces.
//
// Field names mirror the EasyCLA swagger models (camelCase JSON):
//   swagger/common/my-cla-list.yaml, my-cla.yaml, my-cla-pdf.yaml (cla-backend-go)
// Only the fields M1 consumes are typed; the upstream payload carries more.

/** A single agreement from `GET /v4/my-clas` (`#/definitions/my-cla`). */
export interface EasyClaMyCla {
  signatureID: string;
  /** ICLA (downloadable PDF) or ECLA (employee acknowledgement, no PDF). */
  claType: 'icla' | 'ecla';
  claGroupID?: string;
  /** CLA Group display name — omitted when the record could not be resolved. */
  claGroupName?: string;
  /**
   * Salesforce project display name the CLA Group belongs to (a foundation-level CLA
   * Group resolves to its foundation) — omitted when it could not be resolved.
   */
  projectName?: string;
  /** Project (or foundation) logo URL — omitted when there is none or it could not be resolved. */
  projectLogo?: string;
  /**
   * Salesforce project id the CLA Group maps to — omitted on a foundation-level group
   * and when the mapping is unresolved.
   */
  projectSFID?: string;
  /** Salesforce foundation id — omitted when unresolved. */
  foundationSFID?: string;
  /**
   * True when the resolved user is a CLA manager of the employer's CCLA for this CLA Group.
   * Upstream declares it always-present and always false on ICLA rows; optional here so an
   * older producer that omits it reads as not-a-manager.
   */
  claManager?: boolean;
  /** Employer company name — ECLA only. */
  companyName?: string;
  companySFID?: string;
  cclaSignatureID?: string;
  /** Employer signing-entity name — ECLA only. */
  signingEntityName?: string;
  userID?: string;
  signedOn?: string;
  /**
   * Platform this agreement was signed via (`github` / `gitlab` / `gerrit`).
   * `gerrit` is also LF SSO / email. Omitted when the signature record has no identity.
   */
  signedVia?: 'github' | 'gitlab' | 'gerrit';
  /** Username or email the agreement was signed as. Omitted with `signedVia` when unknown. */
  signedAs?: string;
  /** Always true — unsigned records are not returned. */
  signed?: boolean;
  /** False when the signature was invalidated. */
  approved?: boolean;
  /**
   * Computed validity against the *current* CCLA approval lists (upstream).
   * ICLA: signed and approved. ECLA: signed, approved, employer not sanctioned,
   * employer still holds an approved CCLA, and the user still matches the CCLA
   * approval lists. This is authoritative — SS does not recompute it.
   */
  valid?: boolean;
  status: 'valid' | 'needs_attention' | 'revoked' | 'invalidated' | 'unknown';
  statusReason?: 'not_on_approval_list' | 'unknown';
  /**
   * Stored `date_invalidated`. Omitted when the producer sent none (rows
   * invalidated before the field existed, or never invalidated). Independent of
   * `status`: a sanctioned ECLA is `revoked` and can still carry this date,
   * because EasyCLA copies it before the sanctions override.
   */
  invalidatedAt?: string;
  /**
   * Employer's stored `sanctioned_date` (first live detection, then stable).
   * Present only when `status` is `revoked` and a stored date exists.
   */
  flaggedAt?: string;
  documentMajorVersion?: number;
  documentMinorVersion?: number;
  /** True when the record is a signed ICLA eligible for PDF retrieval. */
  pdfAvailable?: boolean;
}

/** Response for `GET /v4/my-clas` (`#/definitions/my-cla-list`). */
export interface EasyClaMyClaList {
  /** The LF username the list was resolved for, omitted when none was provided. */
  lfUsername?: string;
  /** EasyCLA user record IDs (UUIDs) matched from the provided identity. */
  userIds?: string[];
  /**
   * Identity params not searched because they could not be verified as belonging
   * to the authenticated user, formatted "<parameter>:<value>". Telemetry for
   * identity-mapping gaps (e.g. pre-LFID GitHub signers).
   */
  skippedIdentities?: string[];
  resultCount?: number;
  /** CLA records, sorted by signedOn descending. */
  clas?: EasyClaMyCla[];
}

/** Response for `GET /v4/my-clas/{signatureID}/pdf` (`#/definitions/my-cla-pdf`). */
export interface EasyClaMyClaPdf {
  signatureID?: string;
  /** Presigned S3 download URL for the signed PDF. */
  url?: string;
  /** Seconds the download URL remains valid. */
  expiresInSeconds?: number;
}

/** An organization on a search result (`#/definitions/cla-search-org`). */
export interface EasyClaSearchOrg {
  name?: string;
  source?: string;
  url?: string;
}

/** One CLA Group matching the search term (`#/definitions/cla-search-result`). */
export interface EasyClaSearchResult {
  /** Note the spelling: upstream capitalizes ID, the SS-facing option does not. */
  claGroupID?: string;
  claGroupName?: string;
  projectName?: string;
  projectSFID?: string;
  foundationSFID?: string;
  projectExternalID?: string;
  iclaEnabled?: boolean;
  cclaEnabled?: boolean;
  /** Why it matched: claGroup / project / organization / repository. */
  matchTypes?: string[];
  organizations?: EasyClaSearchOrg[];
  matchedRepositoryName?: string;
  matchedRepositoryURL?: string;
}

/** Response for `GET /v4/cla-group/search` (`#/definitions/cla-search-list`). */
export interface EasyClaSearchList {
  searchTerm?: string;
  resultCount?: number;
  /** True when more groups matched than the limit and the set was capped. */
  truncated?: boolean;
  results?: EasyClaSearchResult[];
}

/**
 * Response for `POST /v4/self-serve/prepare-sign` (`#/definitions/prepare-sign`) — the signing
 * session the CLA service opened, plus the Console address it wants the contributor sent to.
 *
 * There is no `githubId` here on purpose: the verified account arrives inside `identity`, as
 * one `"<type>:<value>"` key among several. Declaring a flat field would invent a shape the
 * producer does not emit and hide the parse that recovers it.
 */
export interface EasyClaPrepareSign {
  /** The EasyCLA record the verified identity resolved to. */
  userId?: string;
  /** Absolute Contributor Console decision-screen URL, composed upstream. */
  signUrl?: string;
  /** Identity keys the service verified as the caller's, formatted `"<type>:<value>"`. */
  identity?: string[];
  /** Identity keys the service did not apply. Present only on the 200. */
  skippedIdentities?: string[];
  /** True when the record was created rather than matched. Observability only. */
  userCreated?: boolean;
  githubUsername?: string;
}

/**
 * Session-derived identity keys, resolved per request and never client-supplied.
 * Passed as query params to `GET /v4/my-clas`, which re-verifies each key belongs
 * to the authenticated user before searching (the SS server sources the keys from
 * the trusted session; EasyCLA remains the ownership-verification boundary).
 */
export interface ResolvedClaIdentity {
  lfUsername: string | null;
  emails: string[];
  githubIds: string[];
  /**
   * GitHub usernames (from Auth0 profileData.nickname) — validate via user-service
   * for pre-LFID signers whose numeric githubId has no EasyCLA LFID record.
   */
  githubUsernames: string[];
  /** True when the session has at least one linked GitHub identity. */
  githubLinked: boolean;
  /** Numeric GitLab user ids from identities linked through the GitLab Auth0 connection (#4191). */
  gitlabIds: string[];
  /** GitLab usernames (from Auth0 profileData.nickname) of those same linked identities. */
  gitlabUsernames: string[];
}

/** One manager from `GET /v4/my-clas/{signatureID}/cla-managers` (`#/definitions/my-cla-manager`). */
export interface EasyClaMyClaManager {
  lfUsername?: string;
  name?: string;
  email?: string;
}

/** Response for `GET /v4/my-clas/{signatureID}/cla-managers` (`#/definitions/my-cla-manager-list`). */
export interface EasyClaMyClaManagerList {
  signatureID?: string;
  claGroupID?: string;
  claGroupName?: string;
  projectName?: string;
  companyID?: string;
  companyName?: string;
  managers?: EasyClaMyClaManager[];
  resultCount?: number;
}

/** Body for `POST /v4/my-clas/{signatureID}/cla-manager-requests` (`#/definitions/my-cla-manager-request`). */
export interface EasyClaMyClaManagerRequest {
  requestType: 'approval' | 'removal' | 'contact';
  recipients: string[];
  /** Required and non-blank for `contact`; the producer rejects an empty one. */
  message?: string;
}

/** Response for the same POST (`#/definitions/my-cla-manager-request-result`). */
export interface EasyClaMyClaManagerRequestResult {
  requestID?: string;
  signatureID?: string;
  requestType?: 'approval' | 'removal' | 'contact';
  status?: 'sent' | 'recorded';
  recipients?: string[];
}

/** The GitHub account the CLA service verified, recovered from its identity keys. */
export interface RecordedGithubIdentity {
  /** Decimal digits, as the picker's options carry it. */
  githubId: string;
  githubUsername?: string;
}

// ---------------------------------------------------------------------------
// Organization Lens EasyCLA — `GET /v4/company/external/{companySFID}/cla-groups`
// (easycla#5188). Server-only, like everything above: only the mapped
// OrgClaGroup crosses into @lfx-one/shared. That boundary is not stylistic —
// this payload carries the CCLA managers by name, and this surface renders only
// how many there are. A type shared with the client is a type someone forwards.
// ---------------------------------------------------------------------------

/** One Salesforce project a CLA Group covers (`#/definitions/company-cla-group-project`). */
export interface EasyClaCompanyClaGroupProject {
  projectSFID?: string;
  projectName?: string;
}

/**
 * One CLA manager on the CCLA signature ACL (`#/definitions/company-cla-group-manager`).
 *
 * Typed so the count can be trusted against the array when they disagree — not so the
 * entries can be forwarded. Nothing in this file's consumers may map one of these onto a
 * shared interface; the managers surface is its own feature with its own authorization
 * argument.
 */
export interface EasyClaCompanyClaGroupManager {
  userID?: string;
  lfUsername?: string;
}

/**
 * One CCLA of one signing entity under one CLA group (`#/definitions/company-cla-group`).
 *
 * The grain is (signing entity x CLA group), not CLA group: one organization can hold
 * agreements for the same group under several company records sharing its external SFID,
 * so `claGroupID` alone does not identify an entry. `signatureID` does.
 *
 * Every field is optional here though upstream declares them present, because a producer
 * that drops one should degrade a single card rather than fail the page.
 */
export interface EasyClaCompanyClaGroup {
  companyID?: string;
  companySFID?: string;
  companyName?: string;
  /** The signing entity's name; upstream falls back to the company name when it has none. */
  signingEntityName?: string;
  claGroupID?: string;
  claGroupName?: string;
  foundationSFID?: string;
  foundationName?: string;
  /** Sorted by `projectName` upstream. */
  projects?: EasyClaCompanyClaGroupProject[];
  /**
   * Whether the CCLA is signed, taken from the signature the row was built from. It can be
   * false: an unsigned record does reach this list, which the producer's own tests pin.
   *
   * Declared `x-omitempty: false` upstream, so a deployment always sends it and a `false`
   * arrives explicitly rather than as an omission. Optional here only because the absence of
   * a field is never assumed away — and absence is read as unsigned, which understates
   * rather than overstates an organization's legal position.
   */
  signed?: boolean;
  /**
   * When the CCLA was signed — but only meaningful where `signed` is true.
   *
   * Upstream falls back to the signature's creation time when it holds no signing timestamp,
   * so an unsigned row carries a real date that is not a signing date. Read it together with
   * `signed`, never alone.
   */
  signedOn?: string;
  /**
   * Name on the CCLA signature (`SignatoryName`). Upstream omits it when that name is blank and
   * offers no CLA-manager fallback, so its absence means the signer is unknown — not that the
   * agreement is unsigned.
   */
  signedBy?: string;
  signatureID?: string;
  /** Stored sanctions flag of the *signing entity*, not of the parent organization. */
  sanctioned?: boolean;
  /**
   * Employee acknowledgements (ECLAs) under this CCLA — people covered.
   *
   * Deliberately not mapped onto the list row. This is not the count the CLA Group card
   * previews: that slot is the approval *criteria* count, the rules that decide who may be
   * covered, which this endpoint returns separately as `approvalCriteriaCount`. The two are
   * routinely confused because the surface being replaced labels its rules section as though
   * it listed contributors. Substituting this here would put a real number under a label
   * naming a different quantity — and now that the criteria count has its own field, doing so
   * would also overwrite an accurate value with an unrelated one.
   */
  approvedContributorsCount?: number;
  /**
   * Approval criteria on the CCLA — rules granting coverage, summed across all six lists
   * (email, email domain, GitHub username, GitHub org, GitLab username, GitLab group).
   * This is the count the card previews, and it is unrelated to `approvedContributorsCount`
   * above: one domain rule can cover a whole company.
   *
   * Optional because absence is meaningful. Upstream declares it `x-omitempty: false`, so a
   * deployment carrying the field always sends it — including `0`. Absent therefore means the
   * environment predates the producer change, which is a different fact from an agreement that
   * approves nobody, and the two must not collapse.
   */
  approvalCriteriaCount?: number;
  claManagersCount?: number;
  /** Sorted by `lfUsername` upstream. Counted, never forwarded. */
  claManagers?: EasyClaCompanyClaGroupManager[];
  /** Upstream-computed: signed with zero CLA managers. Taken as given, never re-derived. */
  needsClaManager?: boolean;
  autoCreateECLA?: boolean;
}

/**
 * Response for `GET /v4/company/external/{companySFID}/cla-groups`
 * (`#/definitions/company-cla-groups`).
 *
 * An unknown company and a company with no CCLAs both return 200 with an empty `list` —
 * the endpoint never creates a company record as a side effect of being asked about one.
 * There is no 404 on this path.
 */
export interface EasyClaCompanyClaGroupList {
  companySFID?: string;
  resultCount?: number;
  /** Sorted by `signingEntityName` then `claGroupName` upstream. */
  list?: EasyClaCompanyClaGroup[];
}

export interface EasyClaSignedDocument {
  signature_id?: string;
  signed_cla_url?: string;
  signatureID?: string;
  signedClaUrl?: string;
}

/**
 * Request body for `POST /v4/self-serve/request-corporate-signature`
 * (`#/definitions/self-serve-corporate-signature-input`).
 *
 * **snake_case in both directions**, unlike the sibling `prepare-sign` endpoint, which is
 * camelCase in both. Mirrored exactly as it goes on the wire so the spelling boundary sits in
 * one place — the mapping in `OrgClaService.requestCorporateSignature` — rather than leaking
 * into the shared contract.
 *
 * `cla_group_id` is sent ahead of linuxfoundation/easycla#5219 in a consumer-first rollout:
 * older producers ignore the unknown field, so the response echo must still be checked.
 *
 * `signing_entity_name` stays absent: that path is still out of scope. `send_as_email`,
 * `authority_name` and `authority_email` belong to send-by-email (#2365) and are set only
 * when that path asked for them. The two acks are required on self-sign and omitted on
 * send-by-email — the producer skips that gate when `send_as_email` is set (#2590).
 */
export interface EasyClaSelfServeCorporateSignatureInput {
  project_sfid: string;
  company_sfid: string;
  /** Selected agreement; pre-envelope validation requires the producer change in linuxfoundation/easycla#5219. */
  cla_group_id: string;
  /**
   * Absolute https URL. EasyCLA stores it and later redirects to it verbatim. Self-sign only —
   * the producer documents this as valid only when `send_as_email` is false, and still writes a
   * supplied value onto a mailed signature.
   */
  return_url?: string;
  /**
   * Both attestations must be literally `true` on self-sign or the CLA service refuses ahead of
   * any signing work. Omitted on send-by-email (#2590).
   */
  authority_acked?: boolean;
  embargo_acked?: boolean;
  send_as_email?: boolean;
  authority_name?: string;
  authority_email?: string;
}

/**
 * Response for `POST /v4/self-serve/request-corporate-signature`
 * (`#/definitions/self-serve-corporate-signature-output`).
 *
 * Every field is `x-omitempty: false` upstream, so a present-but-empty string is what a missing
 * value looks like — hence `sign_url` is checked for content, not for presence.
 */
export interface EasyClaSelfServeCorporateSignatureOutput {
  signature_id?: string;
  /** Empty when the request was sent as an email to a named signatory (#2365). */
  sign_url?: string;
  cla_group_id?: string;
  project_sfid?: string;
  company_id?: string;
  company_sfid?: string;
}

// ---------------------------------------------------------------------------
// Approval list (#1985)
//
// Three upstream shapes, and no two of them agree on how an approval list looks:
//
//  1. READ — `GET /v4/signatures/project/{projectSFID}/company/{companyID}` returns each list as
//     an array of `{ approval_item, date_added }` objects, in snake_case.
//  2. WRITE — `PUT .../clagroup/{claGroupID}/approval-list` takes twelve PascalCase arrays of
//     bare strings, an `Add*`/`Remove*` pair per criteria type.
//  3. WRITE RESPONSE — the same PUT answers with the post-update lists as flat camelCase string
//     arrays, dates dropped.
//
// The shared contract has one shape for all three. Every conversion lives in `org-cla.service.ts`
// so this disagreement stops at the server boundary.
// ---------------------------------------------------------------------------

/** One approval-list entry on the read path (`#/definitions/approval-item`). */
export interface EasyClaApprovalItem {
  approval_item?: string;
  /**
   * When it was added. The producer reads this from the approvals table and falls back to the
   * signature's modified date, so it can date an untouched entry to an unrelated later change.
   * Carried anyway — the design's table has an "Added On" column — but never as an audit fact.
   */
  date_added?: string;
}

/**
 * One CCLA on the read path (`#/definitions/corporate-signature`), narrowed to the fields this
 * surface reads.
 *
 * `signatureACL` is deliberately absent though upstream sends it: it names every CLA manager on
 * the agreement. Whether the caller is on it is answered by asking upstream (a rejected write is
 * the authoritative answer), not by shipping the roster to the server and comparing locally —
 * and a field typed here is a field someone forwards.
 */
export interface EasyClaCorporateSignature {
  signatureID?: string;
  /** `icla` | `ecla` | `ccla`. The company path returns CCLAs, but it is checked rather than assumed. */
  claType?: string;
  signatureSigned?: boolean;
  signatureApproved?: boolean;
  /** The CLA Group id, despite the name — upstream documents this field as "the CLA Group ID". */
  projectID?: string;
  emailApprovalList?: EasyClaApprovalItem[] | null;
  domainApprovalList?: EasyClaApprovalItem[] | null;
  githubUsernameApprovalList?: EasyClaApprovalItem[] | null;
  githubOrgApprovalList?: EasyClaApprovalItem[] | null;
  gitlabUsernameApprovalList?: EasyClaApprovalItem[] | null;
  gitlabOrgApprovalList?: EasyClaApprovalItem[] | null;
}

/** Response for `GET /v4/signatures/project/{projectSFID}/company/{companyID}` (`#/definitions/corporate-signatures`). */
export interface EasyClaCorporateSignatureList {
  projectID?: string;
  resultCount?: number;
  totalCount?: number;
  signatures?: EasyClaCorporateSignature[];
}

/**
 * Body of `PUT .../approval-list` (`#/definitions/approval-list`).
 *
 * PascalCase keys, which is not a mistake in this file: the producer's generated model tags them
 * that way (`json:"AddEmailApprovalList"`), so camelCase here would silently send nothing at all
 * — every array would arrive absent and the request would be rejected as empty. Every field is
 * optional and the producer requires at least one to be non-empty.
 */
export interface EasyClaApprovalListUpdateRequest {
  AddEmailApprovalList?: string[];
  RemoveEmailApprovalList?: string[];
  AddDomainApprovalList?: string[];
  RemoveDomainApprovalList?: string[];
  AddGithubUsernameApprovalList?: string[];
  RemoveGithubUsernameApprovalList?: string[];
  AddGithubOrgApprovalList?: string[];
  RemoveGithubOrgApprovalList?: string[];
  AddGitlabUsernameApprovalList?: string[];
  RemoveGitlabUsernameApprovalList?: string[];
  AddGitlabOrgApprovalList?: string[];
  RemoveGitlabOrgApprovalList?: string[];
}

/**
 * Response of `PUT .../approval-list` (`#/definitions/signature`), narrowed to the six lists.
 *
 * Flat strings, unlike the read path's objects — the write response carries no `date_added`. So
 * an addition's date is not knowable from the write alone, and the client re-reads rather than
 * rendering a row with an invented timestamp.
 */
export interface EasyClaSignatureApprovalLists {
  signatureID?: string;
  emailApprovalList?: string[] | null;
  domainApprovalList?: string[] | null;
  githubUsernameApprovalList?: string[] | null;
  githubOrgApprovalList?: string[] | null;
  gitlabUsernameApprovalList?: string[] | null;
  gitlabOrgApprovalList?: string[] | null;
}

/**
 * One entry of a company CLA manager list (`#/definitions/company-cla-manager`), snake_case as the
 * CLA service sends it. Org Lens BFF prefers
 * `GET /v4/company/{companyID}/project/{projectSFID}/cla-managers` and falls back to
 * `…/cla-group/{claGroupID}/cla-managers` on upstream 403.
 */
export interface EasyClaCompanyClaManager {
  lf_username?: string;
  name?: string;
  email?: string;
  /**
   * From a `cla_manager.added` event, when one exists. Often empty for the
   * signatory who became the first manager with the signature.
   */
  added_on?: string;
  /**
   * The CCLA's `signature_created`. Always set. Corporate Console's Added
   * column reads this (`approvedOn`), not `added_on`.
   */
  approved_on?: string;
}

export interface EasyClaCompanyClaManagerList {
  list?: EasyClaCompanyClaManager[];
}

/** `GET /v4/company/external/{companySFID}` — the designee writes read the id; the CLA-only lens entry reads the name and SFID. */
export interface EasyClaCompany {
  companyID?: string;
  companyExternalID?: string;
  companyName?: string;
}

/** One scope of a user-service `GET /v1/me/permissions` permission. PascalCase upstream. */
export interface UserServiceScopePermission {
  /** For `project|organization`, `[projectSfid, companySfid]`. */
  ID?: string[];
  Level?: string;
  Role?: string;
  Role_Priority?: number;
  Type?: string;
}

/** One resource entry of user-service `GET /v1/me/permissions`. */
export interface UserServicePermission {
  Resource?: string;
  Actions?: string[];
  Allowed?: boolean;
  IsAdmin?: boolean;
  Scopes?: UserServiceScopePermission[];
}

/** user-service `GET /v1/me/permissions` (`me-user-permissions`). */
export interface UserServiceMePermissions {
  Permissions?: UserServicePermission[];
}

export interface ManagerTarget {
  /** The CLA service's internal company id — never sent to the browser. */
  companyId: string;
  claGroupId: string;
  projectSfid: string;
  signed: boolean;
}

// ---------------------------------------------------------------------------
// Contributor Acknowledgments — read (#1986)
//
// Producer endpoint (already deployed):
//   GET /v4/company/external/{companySFID}/cla-group/{claGroupID}/corporate-contributors
// Returns paginated ECLA signatures under one CCLA. Snake_case.
//
// The shared BFF contract lives in `packages/shared/src/interfaces/cla.interface.ts`. Every
// snake_case ↔ camelCase conversion stops here in `org-cla.service.ts`.
// ---------------------------------------------------------------------------

/**
 * One row on the corporate-contributor list (`#/definitions/corporate-contributor`).
 *
 * `github_id` and `gitlab_id` carry the contributor's **username (login)**, not a numeric id —
 * `fillCorporateContributorModel` in `cla-backend-go/v2/company/service.go` assigns them from the
 * signature's `UserGithubUsername` / `UserGitlabUsername`. The producer swagger example for
 * `github_id` is a stale `"123456"`; the description ("the contributor's GitHub username (login)")
 * is correct. A login is user-changeable, so nothing in this codebase may treat these as stable
 * identifiers or as client-side join keys — the stable identifier is `signatureID` below.
 */
export interface EasyClaCorporateContributor {
  /** Per-ack signature id. Stable. Needed to address an invalidate. */
  signatureID?: string;
  name?: string;
  linux_foundation_id?: string;
  /** GitHub username (login). Display only; NOT a stable identifier. */
  github_id?: string;
  /** GitLab username (login). Display only; NOT a stable identifier. */
  gitlab_id?: string;
  email?: string;
  /** The CCLA version the acknowledgment was recorded against ("v1", "v2", etc.). */
  signature_version?: string;
  /** Signature creation time (`DateCreated`). The Acknowledged On fallback when DocuSign sent no date. */
  timestamp?: string;
  userDocusignName?: string;
  userDocusignDateSigned?: string;
  signatureModified?: string;
  signatureSigned?: boolean;
  /** False when the signature was invalidated. Absent on legacy rows, treated as `true`. */
  signatureApproved?: boolean;
  /** Producer's stored date_invalidated, stamped at the first invalidation. */
  invalidatedAt?: string;
  /**
   * Username of the acting CLA manager or admin who invalidated the acknowledgment. Whichever
   * identity the invalidate call authenticated as is written here — the reason invalidate is
   * blocked while impersonating (`invalidatedBy` would name the impersonated target).
   */
  invalidatedBy?: string;
  /**
   * Invalidation reason — "approved list removal (<criteria>)" for approval-list removals, or
   * the reason given by the invalidating manager / admin for a direct invalidate.
   */
  invalidationReason?: string;
  /** Free-text invalidation note. Deliberately not surfaced on the BFF row. */
  invalidationNote?: string;
  /** Signature note; predates the invalidation attributes above on older rows. */
  note?: string;
}

/**
 * Response for `GET /v4/company/external/{companySFID}/cla-group/{claGroupID}/corporate-contributors`
 * (`#/definitions/corporate-contributors-list`).
 *
 * Paginated, with an opaque cursor. `resultCount` is the size of `list` on this page;
 * `totalCount` is the total across the paginated set. `nextKey` is empty on the last page.
 */
export interface EasyClaCorporateContributorList {
  companySFID?: string;
  claGroupID?: string;
  resultCount?: number;
  totalCount?: number;
  nextKey?: string;
  /** `null` on an empty page — the producer serializes an empty slice as `null`. */
  list?: EasyClaCorporateContributor[] | null;
}

/**
 * Body for `PUT /v4/cla-group/{claGroupID}/ecla/{signatureID}/invalidate`
 * (`#/definitions/ecla-invalidation-input`).
 *
 * Both fields are optional — omitting the body preserves the previous behaviour where the
 * producer records the invalidation without a reason or note.
 */
export interface EasyClaEclaInvalidationInput {
  /** Enum: `signed-in-error | should-be-corporate | compliance | other`. */
  reason?: EasyClaEclaInvalidationReason;
  /** Free-text note, ≤ 2048 chars. */
  note?: string;
}

export type EasyClaEclaInvalidationReason = 'signed-in-error' | 'should-be-corporate' | 'compliance' | 'other';

/**
 * Response for `PUT /v4/cla-group/{claGroupID}/ecla/{signatureID}/invalidate`
 * (`#/definitions/ecla-invalidate-result`).
 *
 * Identifies the invalidated employee acknowledgment. The response carries no timestamps or
 * caller identity — those are stamped upstream from the request and are read back through the
 * corporate-contributors list.
 */
export interface EasyClaEclaInvalidateResult {
  signature_id?: string;
  cla_group_id?: string;
  company_id?: string;
  user_id?: string;
}

/**
 * One producer event row from `GET /v4/company/{companyID}/project/{projectSFID}/events`
 * (`#/definitions/event`).
 *
 * The producer writes one event per audited action against a `(company, CLA Group)` pair. The
 * DynamoDB partition key is `company_sfid_cla_group_id`; each event carries the CLA Group id it
 * belongs to plus the acting user, a timestamp, and a human-readable summary.
 *
 * Field names match the producer swagger (`swagger/common/event.yaml`) exactly. The BFF surfaces
 * only a lean projection of these fields — see `OrgClaActivityLogEntry`.
 */
export interface EasyClaEvent {
  EventID?: string;
  EventType?: string;
  UserID?: string;
  UserName?: string;
  LfUsername?: string;
  EventCLAGroupID?: string;
  EventCLAGroupName?: string;
  EventCLAGroupNameLower?: string;
  EventProjectID?: string;
  EventProjectSFID?: string;
  EventProjectSFName?: string;
  EventProjectName?: string;
  EventParentProjectSFID?: string;
  EventParentProjectName?: string;
  EventCompanyID?: string;
  EventCompanySFID?: string;
  EventCompanyName?: string;
  EventTime?: string;
  EventTimeEpoch?: number;
  EventData?: string;
  EventSummary?: string;
  ContainsPII?: boolean;
}

/**
 * Response for `GET /v4/company/{companyID}/project/{projectSFID}/events`
 * (`#/definitions/event-list`).
 *
 * Paginated, with an opaque cursor. `ResultCount` is the size of `Events` on this page; `NextKey`
 * is empty on the last page.
 */
export interface EasyClaEventList {
  NextKey?: string;
  ResultCount?: number;
  Events?: EasyClaEvent[];
}

export interface EasyClaGroupProject {
  project_sfid?: string;
  project_name?: string;
  repositories_count?: number;
}

export interface EasyClaGroupSummary {
  foundationLevelCLA?: boolean;
  cla_group_id?: string;
  cla_group_name?: string;
  cla_group_description?: string;
  ccla_enabled?: boolean;
  ccla_requires_icla?: boolean;
  icla_enabled?: boolean;
  template_id?: string;
  foundation_sfid?: string;
  foundation_name?: string;
  repositories_count?: number;
  total_signatures?: number;
  setup_completion_pct?: number;
  project_list?: EasyClaGroupProject[];
  icla_pdf_url?: string;
  ccla_pdf_url?: string;
}

/** `POST /v4/clagroup/{id}/template`: the address of each document EasyCLA generated. */
export interface EasyClaTemplatePdfs {
  individualPDFURL?: string;
  corporatePDFURL?: string;
}

export interface EasyClaGroupSummaryList {
  list?: EasyClaGroupSummary[];
}

/** One CLA Group in `GET /v4/foundation-mapping`: its id and the projects enrolled in it. It carries no name. */
export interface EasyClaGroupProjects {
  cla_group_id?: string;
  project_sfid_list?: string[];
}

/** `GET /v4/foundation-mapping?foundationSFID=`: the CLA Groups filed under one project, from the table EasyCLA's own enrollment check reads. */
export interface EasyClaFoundationMappingList {
  list?: { foundation_sfid?: string; cla_groups?: EasyClaGroupProjects[] }[];
}

export interface EasyClaTemplateMetaField {
  name?: string;
  description?: string;
  templateVariable?: string;
  value?: string;
}

export interface EasyClaTemplate {
  ID?: string;
  Name?: string;
  description?: string;
  metaFields?: EasyClaTemplateMetaField[];
}

/** Body of `POST /v4/cla-group`. PCC sends the same shape. */
export interface EasyClaGroupCreateInput {
  cla_group_name: string;
  cla_group_description?: string;
  icla_enabled: boolean;
  ccla_enabled: boolean;
  ccla_requires_icla: boolean;
  foundation_sfid: string;
  project_sfid_list: string[];
  template_fields: { TemplateID: string; MetaFields: EasyClaTemplateMetaField[] };
}

export interface EasyClaGroupValidation {
  valid?: boolean;
  validation_errors?: string[];
}

export interface EasyClaProjectGithubRepository {
  repository_id?: string;
  repository_github_id?: number;
  repository_name?: string;
  cla_group_id?: string;
  project_id?: string;
  enabled?: boolean;
  connection_status?: string;
}

export interface EasyClaProjectGithubOrganization {
  github_organization_name?: string;
  connection_status?: string;
  auto_enabled?: boolean;
  autoEnableCLAGroupID?: string;
  autoEnabledCLAGroupName?: string;
  branchProtectionEnabled?: boolean;
  installationURL?: string | null;
  repositories?: EasyClaProjectGithubRepository[] | null;
}

export interface EasyClaProjectGithubOrganizationList {
  list?: EasyClaProjectGithubOrganization[];
}

export interface EasyClaGithubOrganization {
  organizationName?: string;
  organizationInstallationID?: number;
  autoEnabled?: boolean;
  branchProtectionEnabled?: boolean;
}

export interface EasyClaProjectGitlabRepository {
  repository_id?: string;
  repository_gitlab_id?: number;
  repository_name?: string;
  repository_url?: string;
  cla_group_id?: string;
  project_id?: string;
  parent_project_id?: string;
  enabled?: boolean;
  connection_status?: string;
}

export interface EasyClaProjectGitlabOrganization {
  project_sfid?: string;
  organization_full_path?: string;
  organization_external_id?: number;
  organization_name?: string;
  connection_status?: string;
  auto_enabled?: boolean;
  auto_enable_cla_group_id?: string;
  auto_enabled_cla_group_name?: string;
  branch_protection_enabled?: boolean;
  installation_url?: string | null;
  repositories?: EasyClaProjectGitlabRepository[] | null;
}

export interface EasyClaProjectGitlabOrganizationList {
  list?: EasyClaProjectGitlabOrganization[] | null;
}

export interface EasyClaGerritRepository {
  name?: string;
  claEnabled?: boolean;
}

export interface EasyClaGerrit {
  gerritId?: string;
  gerritName?: string;
  gerritUrl?: string;
  projectSFID?: string;
  projectId?: string;
  'gerrit-repo-list'?: { repos?: EasyClaGerritRepository[] | null } | null;
}

export interface EasyClaGerritList {
  list?: EasyClaGerrit[] | null;
}

export interface EasyClaIclaSignature {
  signature_id?: string;
  user_id?: string;
  github_username?: string;
  gitlab_username?: string;
  lf_username?: string;
  user_name?: string;
  user_email?: string;
  signed_on?: string;
  userDocusignName?: string;
  userDocusignDateSigned?: string;
  signatureApproved?: boolean;
  signatureSigned?: boolean;
  invalidatedAt?: string;
  invalidatedBy?: string;
  invalidationReason?: string;
  invalidationNote?: string;
}

export interface EasyClaIclaSignatureList {
  lastKeyScanned?: string;
  pageSize?: number;
  resultCount?: number;
  list?: EasyClaIclaSignature[] | null;
}

/** The fields the lens reads from EasyCLA `GET /v4/signatures/id/{signatureID}`; `projectID` is the CLA Group id. */
export interface EasyClaSignatureRecord {
  signatureID?: string;
  projectID?: string;
  signatureType?: string;
}

export interface EasyClaSignatureAclUser {
  username?: string;
  lfUsername?: string;
  lfEmail?: string;
}

export interface EasyClaCclaSignature {
  signatureID?: string;
  signatureType?: string;
  signatureSigned?: boolean;
  signatureApproved?: boolean;
  signatureReferenceID?: string;
  signatureReferenceName?: string;
  companyName?: string;
  signingEntityName?: string;
  signedOn?: string;
  userDocusignDateSigned?: string;
  signatureCreated?: string;
  signatureACL?: EasyClaSignatureAclUser[] | null;
  emailApprovalList?: string[] | null;
  domainApprovalList?: string[] | null;
  githubUsernameApprovalList?: string[] | null;
  githubOrgApprovalList?: string[] | null;
  gitlabUsernameApprovalList?: string[] | null;
  gitlabOrgApprovalList?: string[] | null;
}

export interface EasyClaCclaSignatureList {
  lastKeyScanned?: string;
  resultCount?: number;
  signatures?: EasyClaCclaSignature[] | null;
}

export interface EasyClaUrlObject {
  url?: string;
}
