// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  OrgClaDesigneeRefusal,
  OrgClaDetailTab,
  OrgClaGroup,
  OrgClaManagerRefusal,
  OrgClaStatusDisplay,
  ProjectClaActivityFirstPage,
  ProjectClaGroupDetailPageState,
  ProjectClaNameLookup,
  ProjectClaPermissionKey,
  ProjectClaWizardPageState,
  ProjectClaWizardStep,
  ProjectEasyclaPageState,
  ProjectCclaFirstPage,
  ProjectClaSignatureTypeOption,
  ProjectIclaFirstPage,
  ProjectGithubOrganizationsState,
  ProjectGerritInstancesState,
  ProjectGitlabGroupsState,
} from '../interfaces/cla.interface';
import { ORG_LENS_URL_ROOT } from './org-lens-url.constants';

/** Long enough to not query on every keystroke, short enough that the CLA-group list feels live. */
export const CLA_GROUP_SEARCH_DEBOUNCE_MS = 250;

/**
 * Shortest term the CLA-group search will accept. Matches the producer's `searchTerm` minLength:
 * below this it answers 422 (or 400 once trimmed), which is the wrong thing to show someone who
 * is simply still typing.
 */
export const CLA_GROUP_SEARCH_MIN_CHARS = 3;

/** What a "Sign a CLA" step can put focus on: an enabled field or button. */
export const ACCOUNT_SIGN_DIALOG_FOCUSABLE = 'input:not([disabled]):not([aria-disabled="true"]), button:not([disabled])';

/** Stands in for a result the producer could name neither by project nor by CLA group (FR-008). */
export const UNNAMED_CLA_GROUP = 'Unnamed CLA group';

/** Why a result matched, in contributor language rather than the producer's enum. */
export const CLA_GROUP_MATCH_TYPE_LABELS = {
  claGroup: 'CLA group name',
  project: 'Project name',
  organization: 'Linked repository source',
  repository: 'Repository link',
} as const;

export const CLA_GROUP_ORG_SOURCE_LABELS = {
  github: 'GitHub',
  gitlab: 'GitLab',
  gerrit: 'Gerrit',
} as const;

export const CLA_GROUP_ORG_SOURCE_ICONS = {
  github: 'fa-brands fa-github',
  gitlab: 'fa-brands fa-gitlab',
  gerrit: 'fa-light fa-code-branch',
} as const;

/**
 * Where the Contributor Console returns a contributor after signing (#1251). Mirrors the
 * `clas` child route under /profile in profile.routes.ts.
 *
 * Shared because both hand-offs compose a return address and must not disagree on the path:
 * the BFF derives one from the request Host for prepare-sign, and the browser composes one
 * from its own origin for the Gerrit route, which has no BFF round trip (#2002).
 */
export const MY_CLAS_PATH = '/profile/clas';

/**
 * Maximum number of values `GET /v4/my-clas` accepts in each repeatable `gitlabId` and `gitlabUsername` query
 * param (`maxItems: 100` in easycla cla-backend-go/swagger/cla.v2.yaml). Exceeding it fails
 * validation and 400s the whole request, so each linked-GitLab key list is capped (#4191).
 */
export const MY_CLAS_MAX_IDENTITY_KEYS = 100;

/**
 * The Contributor Console's Gerrit signing route, as its own router declares it
 * (`cla/gerrit/project/:projectId/:contractType`). The contract-type segment is chosen on
 * the Gerrit path from the group's enablement flags (#2066).
 */
export const GERRIT_CONSOLE_ROUTE_PREFIX = '#/cla/gerrit/project';

/** Contract-type segments the Console Gerrit route accepts (#2066). */
export const GERRIT_CONTRACT_TYPE_INDIVIDUAL = 'individual';
export const GERRIT_CONTRACT_TYPE_CORPORATE = 'corporate';

/**
 * Copy for the Gerrit contract-type step (#2066), mirroring the Contributor Console decision
 * screen rather than inventing new wording.
 */
export const SIGN_CONTRACT_TYPE_COPY = {
  header: 'What type of contributor are you?',
  body: "Choose how you'll sign for this project — you'll be redirected to EasyCLA to complete it.",
  individual: {
    label: 'Individual Contributor',
    description:
      'If you are making a contribution of content that you own, and not content owned by your employer, you should proceed as an individual contributor.',
  },
  corporate: {
    label: 'Corporate Contributor',
    description: 'If you are making a contribution of content owned by your employer, you should proceed as a corporate contributor.',
  },
  /** Why a card is disabled: the identity confirmed a step earlier already holds that type. */
  alreadyHeld: 'You already have this agreement for this CLA group signed with this identity.',
} as const;

/**
 * The value the Gerrit card writes into the step's form control.
 *
 * Cannot collide with a GitHub account: those are the account *number*, which is digits only.
 */
export const GERRIT_IDENTITY_VALUE = 'gerrit';

/**
 * Copy for the sign identity step, per variant. All three sets are taken from the design
 * rather than composed here — a contributor signing under a Gerrit identity must not be told
 * the group is linked to GitHub repositories, and that sentence is the whole reason the
 * variants exist rather than one reusable string.
 */
export const SIGN_IDENTITY_COPY = {
  github: {
    header: 'Select a GitHub account',
    body: "This CLA group is linked to GitHub repositories. Choose the GitHub account you'll sign with — you'll be redirected to EasyCLA to complete it.",
  },
  gerrit: {
    header: 'Select a Gerrit account',
    body: "This CLA group is linked to Gerrit repositories. Choose the Gerrit account you'll sign with — you'll be redirected to EasyCLA to complete it.",
  },
  'github-or-gerrit': {
    header: 'Select a GitHub or Gerrit account',
    body: "This CLA group is linked to GitHub and Gerrit repositories. Choose the GitHub or Gerrit account you'll sign with — you'll be redirected to EasyCLA to complete it.",
  },
} as const;

/**
 * How a card names its platform when two platforms share one list.
 *
 * Only ever appended on the mixed variant. The two rows there carry a GitHub handle and an LF
 * username, which are routinely different strings for the same person — without the suffix
 * they read either as duplicates or as one identity listed twice. A single-source list has
 * nothing to disambiguate, and its design shows bare labels.
 */
export const SIGN_IDENTITY_PLATFORM_LABELS = {
  github: 'GitHub',
  gerrit: 'Gerrit',
} as const;

/**
 * GitLab account linking is supported in Profile → Identities, but the CLA signing flow
 * does not yet implement GitLab identity selection or the signing handoff. Linking a
 * GitLab account does not enable signing a GitLab-only CLA Group here.
 */
export const GITLAB_UNSUPPORTED_MESSAGE = 'Signing CLA using GitLab is not supported from Self Serve';

/**
 * Names the source in the block's header, so the dialog says which platform it is about before
 * the contributor reads a word of the body. Every other dialog in this flow is titled for what
 * it is asking about; a source-neutral title here would be the one screen that is entirely
 * about a source and does not say so.
 */
export const GITLAB_UNSUPPORTED_HEADER = 'GitLab CLA signing';

/**
 * Chip on a Sign a CLA search result the contributor already holds a CLA for (#1914).
 * The tooltip on that row carries the sentence that says which agreement; this is only
 * the short label that makes the grayed-out state readable without hovering.
 */
export const ALREADY_SIGNED_CLA_LABEL = 'Already signed';

/** Hover tooltips on a right-edge kebab open off-screen; keep the CCLA reason in the item. */
export const ECLA_COVERED_DOWNLOAD_LABEL = 'Download PDF<br><span class="mt-0.5 block text-xs font-normal">Covered by Corporate CLA (CCLA)</span>';

/**
 * Mirrors the producer's `message` bound (`my-cla-manager-request.yaml`: maxLength 4096).
 * Shared between the BFF validator, the modal's reactive-form validator and its counter so
 * client and server enforce one contract. Counted in code points, not UTF-16 units: go-swagger
 * validates `maxLength` with `utf8.RuneCountInString`, so counting units would reject an
 * emoji-heavy message the producer would have accepted.
 */
export const CLA_MANAGER_MESSAGE_MAX_LENGTH = 4096;

/** The `requestType` values the producer's enum accepts (`my-cla-manager-request.yaml`). */
export const CLA_MANAGER_REQUEST_TYPES = ['approval', 'removal', 'contact'] as const;

/** Approval and removal share one receipt; contact phrases it as a message. */
const CLA_MANAGER_REQUEST_RECEIPT = {
  sent: { summary: 'Request sent', detail: 'The CLA manager(s) you selected will be notified.' },
  recorded: { summary: 'Request recorded', detail: 'The request was recorded, but no CLA manager email could be delivered.' },
} as const;

/** Copy for Account & Settings › CLAs and its CCLA request dialog (#6077). */
export const ACCOUNT_CLAS_COPY = {
  subtitle:
    'Your signed ICLAs (Individual CLA) and CCLA coverage (Corporate CLA), matched to your Identities. Already-connected GitLab accounts are matched too. New GitLab linking is coming soon.',
  subtitleGitlabOpen: 'Your signed ICLAs (Individual CLA) and CCLA coverage (Corporate CLA), matched to your Identities, including GitLab accounts.',
  emptyTitle: 'No CLAs on file yet',
  emptyText: 'We haven’t found any signed ICLAs or CCLA coverage for your linked identities.',
  footerLink: 'Link your email or GitHub accounts',
  footerLinkGitlabOpen: 'Link your email, GitHub or GitLab accounts',
  requestTitles: { approval: 'Request CCLA approval', removal: 'Request removal from CCLA', contact: 'Contact CLA manager' },
  messagePlaceholder: 'Add context for the CLA manager',
} as const;

/** v17 `mgrCopy` — titles also used as DialogService headers by the kebab factory. */
export const CLA_MANAGER_MODAL_COPY = {
  approval: {
    title: 'Request approval',
    hint: (project: string) => `Ask the CLA manager(s) below to re-approve your CCLA coverage for ${project}.`,
    receipt: CLA_MANAGER_REQUEST_RECEIPT,
  },
  removal: {
    title: 'Request Removal',
    hint: (project: string) =>
      `Ask the CLA manager(s) below to remove your CCLA coverage for ${project}. This starts the process to invalidate it on your behalf.`,
    receipt: CLA_MANAGER_REQUEST_RECEIPT,
  },
  contact: {
    title: 'Contact CLA Manager',
    hint: (project: string) => `Send a message to the CLA manager(s) for ${project}.`,
    receipt: {
      sent: { summary: 'Message sent', detail: 'The CLA manager(s) you selected will be notified.' },
      recorded: { summary: 'Message recorded', detail: 'The message was recorded, but no CLA manager email could be delivered.' },
    },
  },
} as const;

/**
 * The Overview body for an agreement the organization has not signed.
 *
 * Reached only through the pre-signing preview, which builds its agreement from the picker's
 * choice. The organization's own list cannot show this state: upstream draws every row from a
 * signature its query has already filtered to signed. Before this copy existed the tab rendered a
 * heading and then nothing.
 *
 * Taken verbatim from the M3 prototype, steps and all. The three steps are the only place the
 * consequence of signing is spelled out before it happens: that whoever signs becomes the initial
 * CLA Manager, and what that role then controls. Paraphrasing them would quietly change what the
 * organization is told it is agreeing to arrange.
 */
export const ORG_CLA_NOT_STARTED_COPY = {
  /** `company` and `claGroup` are the organization's and the agreement's names. */
  lead: (company: string, claGroup: string): string => `${company} has not yet signed a CLA for ${claGroup}.`,
  stepsHeading: "Here's what the process looks like:",
  steps: [
    {
      label: 'Step 1:',
      body: 'You will identify who should be the initial CLA Manager. The CLA Manager is the person who manages the list of approved contributors. This might be you, or might be someone else at your company.',
    },
    { label: 'Step 2:', body: 'That person will be able to sign the CLA (or send it to someone else for signature).' },
    { label: 'Step 3:', body: 'Finally, the CLA Manager will be able to start approving contributors and adding other CLA Managers.' },
  ],
  downloadLabel: 'Download a copy of the CCLA for review (non-executable)',
  startLabel: 'Start the CLA process',
} as const;

/**
 * Fallback filename on the BFF `Content-Disposition` for the watermarked review copy (#2317).
 * The browser saves under `orgClaReviewCopyFilename`, which falls back to this when there is no group name.
 */
export const ORG_CLA_REVIEW_COPY_FILENAME = 'Corporate_Contributor_License_Agreement.pdf';

export const ORG_CLA_REVIEW_COPY_FAILURE = {
  summary: 'Download failed',
  detail: 'Could not download a review copy of the CCLA. Please try again.',
} as const;

export const ORG_CLA_EASYCLA_ROLE_MISSING_ERROR_CODE = 'EASYCLA_ROLE_MISSING';

export const ORG_CLA_EASYCLA_ROLE_MISSING_COPY = {
  title: "We couldn't load your CLAs",
  reason: "You don't have an EasyCLA role at this company.",
  supportLead: 'Please',
  supportLabel: 'contact support',
  supportTail: 'if you need EasyCLA assistance.',
  signClaAriaLabel: "Sign a corporate CLA — you don't have an EasyCLA role at this company",
} as const;

export const ORG_CLA_ACCESS_REFUSED_COPY = {
  title: "You don't have access to this company's CLAs",
  retryLead: 'Just added as a CLA manager? Access can take up to a minute.',
  retryLabel: 'Try again',
  signClaAriaLabel: "Sign a corporate CLA — you don't have access to this company's CLAs",
} as const;

/**
 * The leftover EasyCLA address, `/org/easycla` (#1983). Still routed for three consumers:
 * corporate-signing returns minted before lfx-self-serve#2743 deployed, returns minted by any
 * replica still running the previous release, and — while the `ORG_EASYCLA_RETURN_IN_PATH` rollout
 * gate is off (the shipped default) — every return this release mints (`legacyOrgEasyclaReturnPath`).
 * Not used for new in-app links (those go through `OrgLensNavigationService`). Removal (#2743
 * item 4) is one release after the gate has been on for a full signing-session lifetime, not one
 * release after this deploy.
 */
export const ORG_EASYCLA_PATH = `/${ORG_LENS_URL_ROOT}/easycla`;

export const PROJECT_EASYCLA_PATH = '/project/easycla';

/**
 * Query parameter naming which corporate agreement an `/org/{org}/easycla/{claGroupId}` address is about,
 * when the group id alone does not say (#2364).
 *
 * The path segment is the CLA Group, which identifies an agreement *template* rather than one
 * organization's agreement: the upstream list grain is (signing entity × CLA group), so an
 * organization with two signing entities holds two agreements at one group id. The group id is
 * still the address, because it is the only identifier that exists before a signature does — this
 * parameter is what keeps the two rows distinct within it.
 *
 * A query parameter rather than router state or a matrix parameter, because a card link has to
 * survive being copied and reloaded, which is the reason the row is addressable at all.
 *
 * **It narrows; it does not grant.** The page resolves it inside the selected organization's own
 * list and ignores a signature absent from it, so a crafted link reaches nothing new. A signature
 * naming a different CLA Group than the path is likewise ignored — the path is authoritative.
 */
export const ORG_EASYCLA_SIGNATURE_PARAM = 'sig';

/**
 * Key the picker's chosen CLA Group travels under, in the router state of the navigation to that
 * group's `/org/{org}/easycla/{claGroupId}` address (#1983, #2364).
 *
 * State rather than the address, because the address holds nothing that could be resolved into the
 * agreement this page has to name: the CLA service exposes no fetch-a-CLA-group-by-id endpoint —
 * `/cla-group/{id}` offers only PUT and DELETE, and the search takes a term — so the display names
 * would have to ride along in the URL, leaving the page to render its heading from text taken out
 * of the address.
 *
 * The group id in the path does not make this redundant. It says *which* group the preview is for,
 * which is what stops a stale history entry driving the page; it cannot supply the names.
 */
export const ORG_CLA_SIGN_SELECTION_STATE = 'orgClaSignSelection';

/**
 * Current name of the query parameter naming the organization a corporate signing session was opened for, on
 * return addresses of the leftover shape (`legacyOrgEasyclaReturnPath`). This is the READ-side name: the BFF does
 * not write it yet. It still mints {@link ORG_EASYCLA_LEGACY_RETURN_ORG_PARAM} (`?org=`) on `/org/easycla/…`, so a
 * previous-release replica or a rollback can adopt the named company; this release 301s that to `?company=`. Spec 050 moves the
 * organization into the path (`orgEasyclaReturnPath`, lfx-self-serve#2743) behind the
 * `ORG_EASYCLA_RETURN_IN_PATH` rollout gate (`ServerFeatureFlag.OrgEasyclaReturnInPath`); until that
 * gate is on, the BFF writes the legacy `?org=` form. The Company Lens page reads this one (and the legacy one) on the leftover
 * `/org/easycla/…` mount only — never under `/org/:orgSegment/easycla`, where the path is the
 * authority — and keeps reading it for one release after the gate flips, so a signing trip opened
 * against the old shape lands on the right organization when it comes back.
 *
 * **It names an organization; it does not grant one.** The page resolves it against the viewer's
 * own authorized organizations and ignores anything absent from that list, so a crafted link cannot
 * select an organization the viewer does not hold.
 */
export const ORG_EASYCLA_RETURN_ORG_PARAM = 'company';

/**
 * The pre-rename name of {@link ORG_EASYCLA_RETURN_ORG_PARAM} (`?org=`, #5064). Still written into signing return URLs
 * (with the `/org` root) so a rollback or an older replica can route them; this release 301s them to `/company` + `?company=`.
 */
export const ORG_EASYCLA_LEGACY_RETURN_ORG_PARAM = 'org';

/**
 * Query parameter saying a corporate signing trip is in flight, carried on the CLA Group address
 * EasyCLA returns the signatory to (#2352).
 *
 * The return destination can be the agreement's own address because the page is addressed by CLA
 * Group and the group is chosen before the signing request is opened (#2364) — but the signature
 * it produced does not exist yet, and upstream takes a moment to list it. Without this flag the
 * page would see a group the organization has no signed row for and settle immediately on the
 * cannot-preview state, which is the right answer for a pasted address and the wrong one here.
 *
 * So it buys a wait, not a result: the page retries for the row on a bounded budget and settles
 * the ordinary way once the row arrives, or stays on this visit with a still-confirming empty
 * state when the wait is spent without one. **It names nothing and grants nothing** — a crafted
 * link costs one retry budget and then settles; the still-confirming state is this visit only, so
 * a reload of the stripped address resolves exactly as the bare group address would.
 */
export const ORG_EASYCLA_RETURN_SIGNED_PARAM = 'signed';

/**
 * The corporate-signing return parameters (`?org=`, `?signed=`) nulled for a `queryParamsHandling:
 * 'merge'` navigation — the one shape every strip uses (the switch off an EasyCLA address, the
 * wait's settle, the addressed-mount strip), so the set cannot drift between them.
 */
export const ORG_EASYCLA_RETURN_PARAMS_RESET: Readonly<Record<string, null>> = Object.freeze({
  [ORG_EASYCLA_RETURN_ORG_PARAM]: null,
  [ORG_EASYCLA_LEGACY_RETURN_ORG_PARAM]: null,
  [ORG_EASYCLA_RETURN_SIGNED_PARAM]: null,
});

/** The only value {@link ORG_EASYCLA_RETURN_SIGNED_PARAM} is written with; any other is ignored. */
export const ORG_EASYCLA_RETURN_SIGNED_VALUE = '1';

/**
 * Copy for the corporate signing flow (#1983), taken verbatim from the M3 prototype.
 *
 * Held here rather than inlined in the template because this is the first attestation the
 * product renders itself — every earlier CLA surface handed off to another product before any
 * attestation appeared. Wording that a signatory affirms under their own authority should not
 * be reachable by a template edit that reads as a copy tweak, and keeping it in one file gives
 * the legal review a single subject.
 *
 * Not paraphrased, not re-ordered, not shortened.
 */
export const CCLA_SIGN_COPY = {
  attestation: {
    header: 'Confirm Authorization to Sign the CLA',
    authorityHeading: 'Authorization Confirmation',
    authorityLabel: 'I am authorized to sign this Contributor License Agreement (CLA) on behalf of my company.',
    embargoHeading: 'Compliance Confirmation',
    embargoLabel: 'I hereby certify that I am not, and/or the company I am representing is not:',
    embargoConditions: [
      'located in Cuba, Iran, North Korea, Syria, the Crimea Region of Ukraine, or the Russian-controlled areas of the Donetsk or Luhansk regions of Ukraine;',
      'owned or controlled by, acting for or on behalf of, or an individual or entity that has in the past acted for or on behalf of the Government of Cuba, Iran, North Korea, Syria, or Venezuela;',
    ],
    /**
     * The third condition carries a link mid-sentence, so it cannot sit in the array above
     * without the template either rendering markup from a string or losing the link.
     */
    embargoSanctionsCondition: {
      before: "listed as a blocked person by the U.S. Department of the Treasury's ",
      linkText: 'Office of Foreign Assets Control (OFAC)',
      linkUrl: 'https://ofac.treasury.gov/sanctions-programs-and-country-information',
      after: ' or directly or indirectly owned 50 percent or more by such a listed person',
    },
    continueLabel: 'Continue',
    cancelLabel: 'Cancel',
    /** Leaves attestation for the send-by-email path (#2365). Verbatim from the M3 prototype. */
    notAuthorizedLabel: 'I am not authorized',
  },
  /**
   * Name + email the CCLA to a signatory who is not the requester (#2365).
   *
   * Verbatim from the M3 prototype, with the company name interpolated. Distinct from the
   * #1984 CLA Manager modal: this names a signatory, not a manager, and does not collect the
   * self-sign attestation checkboxes.
   */
  sendByEmail: {
    header: 'Identify who should sign',
    body: (company: string): string =>
      `Tell us who's authorized to sign this CLA for ${company}, and we'll send them an email requesting that they review and sign it as the authorized signatory. You'll remain ${company}'s Initial CLA Manager once they complete the signature.`,
    nameLabel: 'Name',
    namePlaceholder: 'Full name',
    emailLabel: 'Email address',
    emailPlaceholder: 'name@company.com',
    sendLabel: 'Send Signature Request Email',
    cancelLabel: 'Cancel',
    missingFields: 'Enter a name and email address to continue.',
    /**
     * Per-field text, shown once the field holds something that cannot be sent.
     *
     * Send is disabled while either field fails, so the form cannot be submitted to get the
     * browser's own validation — without these, a one-character name or a malformed address
     * leaves the button dead with nothing said, and nothing at all for a screen reader.
     *
     * The name text names the bound rather than saying "invalid", because the bound is the part
     * the manager cannot guess: it is the producer's, and two characters is short enough to look
     * like a working value.
     *
     * Both bounds get a message. The field carries no native `maxlength`, which would stop input
     * by UTF-16 unit and so cut a non-BMP name off at half the cap this form actually allows —
     * the length here is counted in code points, as the producer counts it.
     */
    nameError: (min: number): string => `Enter the signatory's full name — at least ${min} characters.`,
    nameTooLongError: (max: number): string => `The signatory's name must be ${max} characters or fewer.`,
    emailError: 'Enter a complete email address, like name@company.com.',
    sendingHeader: 'Sending signature request…',
    successHeader: 'Signature Request Email Sent',
    successBody: (email: string): string =>
      `An email has been sent to ${email}, requesting that they sign the CLA. You may want to follow up with them to confirm they review and sign it.`,
    closeLabel: 'Close',
    failureHeader: 'Unable to send signature request',
    /**
     * Only for a failure the CLA service did not explain. Distinct from `failure.body`, which
     * talks about preparing a CLA — the self-sign outcome this dialog is not.
     */
    failureBody: 'We could not send this signature request right now. Please try again, or contact support if the problem continues.',
  },
  preparing: {
    header: 'Configuring CLA Manager Settings…',
    body: 'Please wait while we configure the initial CLA Manager settings for this CLA.',
    /** Stated before the signatory commits, so the consequence is not first learned after signing. */
    consequence: 'When this CLA is signed, you will be the initial CLA Manager.',
  },
  /**
   * No cancel label, deliberately. By the time this state is on screen the agreement and its
   * DocuSign envelope already exist upstream, and the address below is the only way anyone reaches
   * them — so there is no exit here that does not abandon a real agreement. The one way on is
   * forward, and the copy says the envelope is already waiting rather than implying it is not.
   */
  ready: {
    header: 'Review CCLA',
    body: 'Your CCLA is ready and waiting for signature. Continue to review and sign it. After the CCLA is signed, you will be the initial CLA Manager and authorized to approve contributors and add additional CLA Managers.',
    continueLabel: 'Review and Sign CCLA',
  },
  failure: {
    header: 'Unable to prepare CLA',
    /**
     * Only for a failure the CLA service did not explain. A refusal it *did* explain is shown in
     * its own words — it names the reason and what to do next, and substituting this would
     * discard both.
     */
    body: 'We could not prepare this CLA right now. Please try again, or contact support if the problem continues.',
  },
  picker: {
    header: 'Sign a CLA',
    body: 'Choose the project, CLA group, or repository source (GitHub, GitLab, or Gerrit), for which you want to sign a CLA.',
    placeholder: 'Search projects, CLA groups, repo sources, or paste a repo link',
    empty: 'Search for a project, CLA group, repo source, or paste a repo link.',
    noMatch: 'No matching projects, CLA groups, repo sources, or repo links.',
    continueLabel: 'Continue to sign →',
    cancelLabel: 'Cancel',
    /** Why a row cannot be signed. Shown on the row, because the row stays visible. */
    multiProjectDisabledReason: 'This CLA group covers several projects and cannot be signed from here.',
    cclaDisabledReason: 'This CLA group does not offer a corporate CLA.',
    /**
     * Names the organization rather than the CLA group, because that is the true scope of the
     * refusal: the group is not spent, this organization's corporate agreement for it exists.
     */
    alreadySignedDisabledReason: 'Your company has already signed a corporate CLA for this CLA group.',
  },
  /**
   * ACS deny on attestation Continue. Toast so the dialog can stay open; EasyCLA v4 still
   * enforces the write. Not the Corporate Console 403 page — that copy read as a hard block
   * after the viewer had just affirmed they were authorized to sign.
   */
  forbidden: {
    summary: "Can't start signing",
    detail: "You aren't designated to sign this corporate CLA for your company.",
  },
  /**
   * Shown on the CLA Group detail page when the signatory has come back from signing and the
   * agreement is not in their organization's list yet.
   *
   * EasyCLA writes the signature when DocuSign calls it back, which races the return trip, so the
   * page keeps asking for about half a minute. Without this line the wait is an unexplained skeleton on
   * the one visit where the signatory is most primed to see their agreement, and a reload is the
   * obvious thing to try — which restarts the wait rather than shortening it.
   */
  returnWait: 'Confirming your signature with EasyCLA. This can take a few seconds.',
  /**
   * Shown once that wait has ended and the organization's list still has no row for this group.
   *
   * Distinct from the hasn't-signed empty state, which is true for a pasted unsigned address and
   * false for someone who just finished DocuSign. Refresh reloads the address after the return
   * parameters are gone; a later load that still lacks the row uses the hasn't-signed state.
   */
  returnPendingTitle: "We're still confirming your signature",
  returnPendingSubtitle: 'You finished signing. EasyCLA has not listed this agreement yet. Refresh this page in a moment.',
  returnPendingRefresh: 'Refresh',
} as const;

/**
 * ACS actions the Organization Lens EasyCLA permission hop accepts (#1980).
 *
 * Keep this the single list: the BFF rejects anything else rather than interpolating a guessed
 * string, and the client posts these literals rather than assembling ACS permissions itself.
 */
export const ORG_CLA_PERMISSION_ACTIONS = ['sign', 'approval-list-update', 'cla-manager-delete', 'ecla-invalidate', 'auto-ecla-update'] as const;

export const ACS_CLA_SIGN_RESOURCE = 'self_serve_request_corporate_signature';
export const ACS_CLA_SIGN_ACTION = 'create';
export const ACS_CLA_APPROVAL_LIST_RESOURCE = 'signature_approval_list';
export const ACS_CLA_APPROVAL_LIST_ACTION = 'update';
export const ACS_CLA_ECLA_INVALIDATE_RESOURCE = 'ecla_invalidate';
export const ACS_CLA_ECLA_INVALIDATE_ACTION = 'update';
export const ACS_CLA_MANAGER_DELETE_RESOURCE = 'cla_manager_delete';
export const ACS_CLA_MANAGER_DELETE_ACTION = 'remove';
/**
 * ACS resource / verb for the Auto ECLA toggle (#1988).
 *
 * Confirmed on the dev catalog (2026-09-23): resource `ecla_auto_create`, action `update`, on
 * `PUT /cla-service/v4/signatures/company/{companyID}/clagroup/{claGroupID}/ecla-auto-create`.
 * Enable and disable share that one grant. The definition file registers the resource under
 * the project category. The live dev row is object type community and has been since the
 * resource was created in November 2022. This check asks on `project|organization`, the grain
 * the CLA manager grant is stored on.
 */
export const ACS_CLA_AUTO_ECLA_RESOURCE = 'ecla_auto_create';
export const ACS_CLA_AUTO_ECLA_ACTION = 'update';
export const ACS_CLA_PROJECT_ORG_OBJECT_TYPE = 'project|organization';

/**
 * Shown under the Auto ECLA toggle to a viewer off the agreement's CLA manager roster, who may
 * read the setting but not change it (#3406). A roster CLA manager whom ACS denies gets the
 * disabled switch without it, since it would contradict them. Wording is a placeholder pending a product pass; it lives here so that pass is a
 * one-line edit rather than a hunt through the template.
 */
export const ORG_CLA_AUTO_ECLA_LOCKED_HINT = 'Only CLA Managers can change this setting.';

/**
 * Copy for the "View only" marker on a signed CCLA the viewer is not a CLA Manager of (#3852).
 * `label` is the pill on both the card and the detail header; `reason` and `managersLink` appear
 * on the detail page only.
 */
export const ORG_CLA_VIEW_ONLY_COPY = {
  label: 'View only',
  reason: 'Only the CLA Managers named on this CLA can change it.',
  managersLink: 'See who manages it',
} as const;

/**
 * Tab order of the Organization Lens CLA Group detail page. `OrgClaDetailTab` is derived from
 * this, so the set exists once: a tab added here is a compile error everywhere that switches on
 * the union until it is handled.
 */
export const ORG_CLA_DETAIL_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'managers', label: 'CLA Managers' },
  { id: 'approval', label: 'Approval List' },
  { id: 'acknowledgments', label: 'Contributor Acknowledgments' },
  { id: 'activity', label: 'Activity Log' },
] as const;

/** Pill shown against an agreement in the Organization Lens CLA list and on its detail page. */
export const ORG_CLA_STATUS_DISPLAY: Record<OrgClaGroup['status'], OrgClaStatusDisplay | null> = {
  signed: { label: 'Signed', severity: 'success' },
  'not-started': { label: 'Not started', severity: 'secondary' },
  sanctioned: null,
};

/**
 * Status wording for the detail page's card heading. Deliberately not the pill's label: the
 * heading reads as a sentence about the agreement ("… — Not yet signed"), where the pill is a
 * terse badge, and "Unavailable" states the consequence of a sanction without repeating it.
 */
export const ORG_CLA_HEADING_STATUS: Record<OrgClaGroup['status'], string> = {
  signed: 'Signed',
  'not-started': 'Not yet signed',
  sanctioned: 'Unavailable',
};

/**
 * Why the Approval List, Contributor Acknowledgments, and Activity Log tabs hold nothing until
 * the agreement is signed, taken from the M3 prototype's locked panels. CLA Managers uses its
 * own unsigned copy.
 *
 * Each of these is a list that comes into existence with the signature: approval entries are
 * what the manager maintains, acknowledgments are what contributors place against those rules,
 * and the activity log is the record of that signing and of the changes after it. On an
 * unsigned agreement there is nothing to list, so the panel says so rather than rendering blank.
 *
 * Reached only through the pre-signing preview, since upstream's list draws every row from a
 * signature its query has already filtered to signed. That makes the preview the sole place these
 * panels render — which is why they are copy rather than an empty section.
 */
export const ORG_CLA_LOCKED_TAB_COPY: Partial<Record<OrgClaDetailTab, { title: string; subtitle: string }>> = {
  approval: {
    title: 'The approval list becomes available once this CLA is signed',
    subtitle: 'Sign this CLA first, then add approval list entries to automatically cover matching contributors.',
  },
  acknowledgments: {
    title: 'No contributor acknowledgments yet',
    subtitle: 'Once this CLA is signed, contributors who match the approval list will appear here.',
  },
  activity: {
    title: 'The activity log becomes available once this CLA is signed',
    subtitle: 'Sign this CLA first. Changes to signing, CLA Managers, and the approval list will appear here.',
  },
};

/**
 * The six approval-list criteria types (#1985), in the order the picker offers them and the
 * table sorts by.
 *
 * `OrgClaApprovalCriteriaKind` is derived from this, so the set exists once — a seventh upstream
 * list is a compile error at every exhaustive switch until it is handled.
 *
 * Order is the design's: email domain leads because it is the entry a CLA manager reaches for
 * first — one domain rule covers a whole workforce, where the per-person entries below it cover
 * one contributor each.
 */
export const ORG_CLA_APPROVAL_CRITERIA = [
  { kind: 'domain', label: 'Email domain', placeholder: 'example.com' },
  { kind: 'email', label: 'Email', placeholder: 'contributor@example.com' },
  { kind: 'github-org', label: 'GitHub org', placeholder: 'example-org' },
  { kind: 'github-username', label: 'GitHub username', placeholder: 'octocat' },
  { kind: 'gitlab-group', label: 'GitLab group', placeholder: 'https://gitlab.com/example-group' },
  { kind: 'gitlab-username', label: 'GitLab username', placeholder: 'example-user' },
] as const;

/**
 * Cap on the entries one approval-list change may carry.
 *
 * Shared so the modal stops accepting rows at the same point the server stops accepting them,
 * rather than letting someone fill in 30 entries and lose all of them to a 400.
 *
 * The producer declares no limit of its own. It updates the signature first, then writes each entry
 * to its approvals table one at a time, at about one write per second, before it responds. In dev a
 * 40-entry update took 49 s to answer, against the BFF's 30 s upstream timeout
 * (`API_GW_TIMEOUT_MS`). A request the timeout cuts off has still changed the approval list, but the
 * user sees an error. Every removal also fans out into an acknowledgement-invalidation pass. The
 * upstream fix is tracked in linuxfoundation/easycla#5360.
 */
export const ORG_CLA_APPROVAL_UPDATE_MAX_ENTRIES = 20;

/**
 * Cap on the named-signatory field for send-by-email (#2365).
 *
 * Shared so the dialog and the BFF refuse at the same length. Both count code points, as the
 * producer does — the dialog through `maxCodePointsValidator`, never a native `maxlength`, which
 * counts UTF-16 units and would halve the cap for a non-BMP name. The producer allows 255; this is
 * the Self Serve bound, and the BFF names it when a request still exceeds it.
 */
export const ORG_CLA_AUTHORITY_NAME_MAX_LENGTH = 200;

/**
 * Floor on the same field, mirroring the producer's `authority_name` `minLength: 2`.
 *
 * The producer's own handler only refuses a blank after trimming, so the minimum is enforced a
 * layer above it by generated request validation — which answers a status this BFF does not
 * relabel, so the body is dropped and the dialog falls back to its generic failure copy. Refusing
 * a single character here is what turns that dead end into a message naming the field.
 *
 * Only the minimum is mirrored, not the producer's `authority_email` pattern. That pattern caps
 * the TLD at ten letters and omits `'` from the local part, so mirroring it would reject
 * `.international` addresses and names like `o'brien@…` as *our* validation error for a
 * constraint that belongs upstream.
 */
export const ORG_CLA_AUTHORITY_NAME_MIN_LENGTH = 2;

/**
 * The heading the approval-list tab carries.
 *
 * Verbatim from the design, which takes it from the console being replaced. It is a misleading
 * label — the table lists the rules that grant coverage, not the contributors covered — but
 * renaming it here would leave a CLA manager unable to find the section they already know, and
 * would disagree with the label in the legacy console while both are live. The count beside it
 * is `approvalCriteriaCount` for the same reason the label is not trusted: it counts rules.
 */
export const ORG_CLA_APPROVAL_HEADING = 'Approved List of Contributors from My Company';

/** Toast copy for a completed approval-list write. */
export const ORG_CLA_APPROVAL_RECEIPT = {
  added: { summary: 'Approval list updated', detail: (count: number) => (count === 1 ? 'The entry was added.' : `${count} entries were added.`) },
  edited: { summary: 'Approval list updated', detail: () => 'The entry was updated. Acknowledgments matching the previous value now show as Not Authorized.' },
  removed: { summary: 'Entry removed', detail: () => 'The entry was removed. Acknowledgments it covered now show as Not Authorized.' },
} as const;

export const ORG_CLA_MANAGER_REFUSALS = [
  'no-lf-login',
  'lf-username-required',
  'not-authorized',
  'last-manager',
  'already-manager',
  'has-managers',
  'unknown',
] as const;

export const ORG_CLA_MANAGER_REFUSAL_COPY: Record<OrgClaManagerRefusal, string> = {
  'no-lf-login': 'This person needs an LF Login account before they can be added as a CLA Manager. Ask them to create one, then try again.',
  'lf-username-required':
    'This person has an LF Login account but has not chosen an LF username yet. Ask them to finish setting up their LF Login username, then try again.',
  'not-authorized': 'You do not have permission to change the CLA Managers for this CLA.',
  'last-manager': 'A CLA must always have at least one CLA Manager, so this person cannot be removed. Add another CLA Manager first.',
  'already-manager': 'This person is already a CLA Manager for this CLA.',
  'has-managers': 'This CLA already has a CLA Manager on record, so only that CLA Manager can add others. Reload the list to see who it is.',
  unknown: 'Something went wrong. Please try again.',
};

export const ORG_CLA_MANAGERS_COPY = {
  heading: 'CLA Managers',
  addAction: 'Add CLA Manager',
  intro:
    "CLA Managers maintain this CLA's approval list. If a CLA Manager also plans to contribute code themselves, they should add themselves to the Approved List.",
  unsignedTitle: 'CLA Managers become available once this CLA is signed',
  unsignedBody: 'The person who coordinates signing becomes the initial CLA Manager once this CLA is signed. Additional managers can be added afterward.',
  loadFailed: 'Could not load the CLA Managers for this CLA.',
  retry: 'Try again',
  empty: 'This CLA has no CLA Managers yet.',
  emptyCanAdd: 'Use Add CLA Manager to add the first one.',
  lastManagerHint: 'A CLA must always have at least one CLA Manager.',
  addDialogTitle: 'Add CLA Manager',
  addDialogIntro: "Add someone as a CLA Manager for this CLA. They'll be able to maintain its approval list and manage contributor approvals.",
  addedTitle: 'CLA Manager added',
  removeAction: 'Remove',
  removeBlockedLabel: 'Remove. A CLA must always have at least one CLA Manager.',
  offRosterReason: 'Only a CLA Manager named on this CCLA can add or remove CLA Managers',
  firstManagerReason: 'Only someone who can edit this company can add the first CLA Manager',
} as const;

export const ORG_CLA_MANAGER_REMOVE_COPY = {
  title: (name: string): string => `Remove ${name} as CLA Manager?`,
  self: 'You are removing yourself as a CLA Manager for this CLA. You will lose the ability to manage its approval list and add or remove other CLA Managers — this takes effect immediately.',
  other: (name: string): string => `${name} will no longer be able to manage this CLA's approval list or add other CLA Managers.`,
} as const;

/** Name-part bounds, matching what the CLA service accepts. */
export const ORG_CLA_MANAGER_NAME_MIN = 2;
export const ORG_CLA_MANAGER_NAME_MAX = 30;

// ---------------------------------------------------------------------------
// Initial CLA Manager designee (#2780)
// ---------------------------------------------------------------------------

export const ORG_CLA_DESIGNEE_REFUSALS = ['already-signed', 'no-lf-login', 'sanctioned', 'not-authorized', 'unknown'] as const;

export const ORG_CLA_DESIGNEE_NOMINATION_OUTCOMES = ['assigned', 'lf-login-required'] as const;

/**
 * The CLA service's `fullName` constraint on a CLA manager request: 2–60 characters of ASCII
 * letters, digits, and underscores, separated by single spaces. Accents, hyphens, and apostrophes
 * are refused upstream, so they are refused here with a sentence rather than as a generic failure.
 */
export const ORG_CLA_DESIGNEE_NAME_PATTERN = /^[a-zA-Z0-9_]+( [a-zA-Z0-9_]+)*$/;
export const ORG_CLA_DESIGNEE_NAME_MIN = 2;
export const ORG_CLA_DESIGNEE_NAME_MAX = 60;

/**
 * Corporate Console's question before Start, asked as the dialog's title; its "No Signed CLA Found"
 * title is dropped because the overview already says so. Contact Company Admin is not offered.
 */
export const ORG_CLA_MANAGER_QUESTION_COPY = {
  question: 'Are you authorized to be a CLA Manager for your company?',
  message: 'A CLA Manager is the person who manages the list of approved contributors to this project for your company.',
  note: 'If not sure please select "No"',
  noLabel: 'No',
  yesLabel: 'Yes',
} as const;

/**
 * One state whether the viewer said Yes in this session or held the role when the page loaded: the
 * Sign pair check cannot tell the two apart after a reload, and the copy holds for both.
 */
export const ORG_CLA_DESIGNEE_RESTING_COPY = {
  identified: "You've been identified as the initial CLA Manager from your company for this project.",
  role: 'The CLA Manager is the person who manages the list of approved contributors. When this CLA is signed, you will be the initial CLA Manager.',
  proceedLabel: 'Proceed with signing',
} as const;

export const ORG_CLA_IDENTIFY_MANAGER_COPY = {
  title: 'Identify CLA Manager',
  message: 'Please enter the name and email address of the person from your company who will be the CLA Manager for this project',
  nameLabel: 'Name',
  emailLabel: 'Email address',
  submitLabel: 'Submit Request',
  cancelLabel: 'Cancel',
  /** `email` is the address the viewer entered. Neither outcome confirms an email was sent. */
  assigned: (email: string): string => `${email} is the initial CLA Manager designee.`,
  lfLoginRequired: (email: string): string => `${email} needs an LF Login before they can become the initial CLA Manager designee.`,
} as const;

/** Why a designee assignment or nomination did not go through, keyed by the BFF's upstream code. */
export const ORG_CLA_DESIGNEE_REFUSAL_COPY: Record<OrgClaDesigneeRefusal, string> = {
  'already-signed': 'This CLA has already been signed for your company. Reload the page to see it.',
  'no-lf-login': 'Your account has no LF Login the CLA service recognizes, so you cannot be made CLA Manager. Contact support.',
  sanctioned: 'Your company cannot sign this CLA at this time. Contact support for more information.',
  'not-authorized': 'You are not allowed to request a CLA Manager for this company.',
  unknown: 'We could not complete the request. Try again, or contact support if it keeps failing.',
};

// ---------------------------------------------------------------------------
// Contributor Acknowledgments (#1986)
// ---------------------------------------------------------------------------

/** The heading and subtitle over the Contributor Acknowledgments table, as the M3 prototype words them. */
export const ORG_CLA_ACKNOWLEDGMENTS_HEADING = 'Contributor Acknowledgments from My Company';
export const ORG_CLA_ACKNOWLEDGMENTS_SUBTITLE = "Employees who've acknowledged they're covered by this CLA.";

/**
 * Cap on the acknowledgment page size the BFF forwards to the producer.
 *
 * The producer sets no upper bound on `pageSize`; the BFF caps it at 100 so a single request can't
 * ask for an unbounded scan. The tab requests 50 by default and lets the CLA manager fetch more
 * with the Load-more control. A request for zero rows is clamped to 1 to prevent a runaway zero-loop.
 */
export const ORG_CLA_ACKNOWLEDGMENTS_PAGE_SIZE_DEFAULT = 50;
export const ORG_CLA_ACKNOWLEDGMENTS_PAGE_SIZE_MAX = 100;
export const ORG_CLA_ACKNOWLEDGMENTS_PAGE_SIZE_MIN = 1;

/**
 * Empty-state copy for a signed agreement with no acknowledgments yet.
 *
 * The title matches the M3 prototype's single empty state. The subtitle deliberately does NOT
 * repeat "once this CLA is signed" (that wording is reserved for the locked/unsigned state in
 * `ORG_CLA_LOCKED_TAB_COPY`) — the agreement is already signed on this path, so the answer is
 * simply "not yet". Parent story #1973 AC4 forbids the smiley icon the prototype used; render the
 * text with no decorative imagery.
 */
export const ORG_CLA_ACKNOWLEDGMENTS_EMPTY_COPY = {
  title: 'No contributor acknowledgments yet',
  subtitle: 'No employee has acknowledged this agreement yet.',
} as const;

/** Column headers for the Contributor Acknowledgments table. */
export const ORG_CLA_ACKNOWLEDGMENTS_COLUMN_HEADERS = {
  name: 'Name',
  identity: 'LF Login/GitHub or GitLab ID',
  signedOn: 'Acknowledged On',
  state: 'Status',
  actions: '',
} as const;

/**
 * The three acknowledgment states the M3 prototype shows. `acknowledged` is an approved
 * acknowledgment, which the prototype labels Authorized. `notAuthorized` is an acknowledgment whose
 * approval-list criteria were removed; `invalidated` is one a CLA manager or admin revoked.
 */
export const ORG_CLA_ACKNOWLEDGMENT_STATE_LABELS = {
  acknowledged: 'Authorized',
  notAuthorized: 'Not Authorized',
  invalidated: 'Invalidated',
} as const;

/** The explanation a Not Authorized row carries, worded as the M3 prototype words it. */
export const ORG_CLA_ACKNOWLEDGMENT_NOT_AUTHORIZED_COPY = {
  tooltip: (criteria?: string): string =>
    `Not Authorized is not the same as Invalidate. This person's approval criteria${criteria ? ` (${criteria})` : ''} were removed from the Approval List — no one purposefully revoked their access. If they should still be covered, add their criteria back to the Approval List. Use Invalidate only to deliberately revoke this acknowledgment.`,
  detail: 'No longer matches Approval List criteria.',
  approvalListLink: 'Add the user to the Approval list',
  detailSuffix: ', or Invalidate to remove for good.',
  // Standalone remedy for a reader who can invalidate but not edit the approval list, so the
  // Add-to-list link is hidden and detailSuffix's leading ", or" would be orphaned.
  invalidateOnly: 'Invalidate to remove for good.',
} as const;

/**
 * The signed-document download on a CLA Group's Overview.
 *
 * Shown disabled rather than hidden off the roster, so a reader who cannot download learns the
 * document exists and who to ask — the same read-visible, write-gated shape the Auto ECLA toggle
 * takes. The approval-list mutations and Invalidate still disappear instead, because their
 * presence says nothing about the agreement on its own.
 */
export const ORG_CLA_DOWNLOAD_COPY = {
  offRosterTooltip: 'Only a CLA Manager named on this CCLA can download the signed document',
} as const;

/** Placeholder for a row whose field is empty. Never omit the row; render this instead. */
export const ORG_CLA_ACKNOWLEDGMENTS_EM_DASH = '—';

/**
 * The reason enum values the producer accepts on an invalidate.
 *
 * The acknowledgments tab no longer offers a reason picker, so these constrain the BFF request
 * only; the free-text note is separate.
 */
export const ORG_CLA_INVALIDATION_REASONS = ['signed-in-error', 'should-be-corporate', 'compliance', 'other'] as const;

/**
 * Maximum length of the free-text note the BFF will forward, matching the producer's own
 * `maxLength: 2048`.
 *
 * Counted in code points, not UTF-16 units: go-swagger validates `maxLength` with
 * `utf8.RuneCountInString`. The acknowledgments tab no longer sends a note field, so this caps
 * the BFF request only rather than any dialog input.
 */
export const ORG_CLA_INVALIDATION_NOTE_MAX_LENGTH = 2048;

/** Confirmation-dialog copy for a row invalidate, as the M3 prototype words it. */
export const ORG_CLA_INVALIDATE_DIALOG_COPY = {
  title: (contributor: string): string => `Invalidate acknowledgment for ${contributor}?`,
  marksPrefix: 'This marks',
  marksSuffix:
    " as no longer covered by this CCLA. It's assumed they've already lost access to any email domain, GitHub org, or GitLab group this CCLA's approval list checks against.",
  reacknowledge: (contributor: string): string => `If ${contributor} still matches the approval list, they can acknowledge again themselves`,
  noAutoReadd: ". Auto Acknowledge won't re-add them.",
  removeEntries: ' Remove the matching entries below to prevent this.',
  matchedBy: (count: number): string => ` was approved by ${count > 1 ? 'entries' : 'an entry'} added specifically for them.`,
  alsoRemove: (contributor: string, count: number): string =>
    `Also remove ${count > 1 ? 'these entries' : 'this entry'} from the Approval List so ${contributor} can't acknowledge this CCLA again later.`,
  noMatch:
    "No individual approval-list entry matches this contributor. If they still match a broader entry (e.g. an email domain or GitHub org), they'll remain able to re-acknowledge this CCLA.",
  checking: 'Checking the Approval List…',
  cancel: 'Cancel',
  confirm: 'Invalidate acknowledgment',
} as const;

/**
 * Toast copy for the outcome of an invalidate.
 *
 * The success detail names the contributor as the row displayed them, so the receipt is legible
 * on a list where several rows can otherwise look alike. The failure detail is the fallback only
 * — a message the BFF sent is preferred verbatim, because it is the producer's own sentence about
 * why this particular write was refused.
 */
export const ORG_CLA_INVALIDATE_RECEIPT_COPY = {
  successSummary: 'Acknowledgment invalidated',
  successDetail: (contributor: string): string => `${contributor} is no longer covered by this CLA.`,
  failureSummary: 'Invalidate failed',
  failureDetail: "We couldn't invalidate this acknowledgment. Try again in a moment.",
  removalFailedSummary: 'Approval List not updated',
  removalFailedDetail: "The acknowledgment was invalidated, but its approval-list entries couldn't be removed. Remove them from the Approval List tab.",
} as const;

export const ORG_CLA_INVALIDATE_CONFLICT_MESSAGE = 'This acknowledgment was already invalidated, or changed since the list loaded.';

/** Label and accessible name for the per-row Invalidate control. */
export const ORG_CLA_INVALIDATE_ACTION_COPY = {
  label: 'Invalidate',
  ariaLabel: (contributor: string): string => `Invalidate the acknowledgment for ${contributor}`,
  /** Shown instead of the control when the producer sent a row with no per-ack id to address. */
  unavailableTooltip: 'This acknowledgment has no record id, so it cannot be invalidated here.',
} as const;

// ---------------------------------------------------------------------------
// Activity Log (#1987, #2857)
// ---------------------------------------------------------------------------

/** The heading the Activity Log tab carries, matching the M3 prototype. */
export const ORG_CLA_ACTIVITY_LOG_HEADING = 'Activity log';

/**
 * Sub-header under the tab title.
 *
 * Taken verbatim from the M3 prototype. Reads as an explanation of what the log covers, not a
 * definitive list — new event types added by the producer appear alongside these categories.
 */
export const ORG_CLA_ACTIVITY_LOG_SUBHEADER = "Every change to this CLA's signing status, CLA Managers, and approval list.";

/**
 * Cap on the activity log page size the BFF forwards to the producer.
 *
 * The producer accepts up to 100 rows per page. The tab requests 50 by default and lets the
 * viewer fetch more with the Load-more control. A page above 100 is clamped silently to protect
 * the producer; a request for zero rows is clamped to 1 to prevent a runaway zero-loop. Same
 * limits the sibling acknowledgments tab uses.
 */
export const ORG_CLA_ACTIVITY_LOG_PAGE_SIZE_DEFAULT = 50;
export const ORG_CLA_ACTIVITY_LOG_PAGE_SIZE_MAX = 100;
export const ORG_CLA_ACTIVITY_LOG_PAGE_SIZE_MIN = 1;

/** Column headers for the Activity Log table. */
export const ORG_CLA_ACTIVITY_LOG_COLUMN_HEADERS = {
  action: 'Action',
  actor: 'By',
  when: 'When',
} as const;

/** Placeholder for the search input above the table. */
export const ORG_CLA_ACTIVITY_LOG_SEARCH_PLACEHOLDER = 'Search activity…';

/**
 * Empty-state copy shown when the tab's first page is empty AND the producer sent no next-page
 * cursor. Matches the M3 prototype. Distinct from the filter-empty state below — the log is
 * genuinely empty on this path.
 */
export const ORG_CLA_ACTIVITY_LOG_EMPTY_COPY = {
  title: 'No activity yet',
  subtitle: 'Changes to this CLA will appear here as they happen.',
} as const;

/**
 * In-place state shown when the fetched set is non-empty but the client-side search filter
 * matches zero rows. Deliberately different from the tab-level empty state — the log is not
 * empty; the filter matched nothing.
 */
export const ORG_CLA_ACTIVITY_LOG_FILTER_EMPTY_COPY = {
  title: 'No matching activity',
  subtitle: 'Clear the search to see every event on this CLA.',
} as const;

/** Label and busy state for the Load-more control that follows the producer's cursor. */
export const ORG_CLA_ACTIVITY_LOG_LOAD_MORE_COPY = {
  label: 'Load more',
  busyLabel: 'Loading…',
} as const;

/** Placeholder for a row whose field is empty. Never omit the row; render this instead. */
export const ORG_CLA_ACTIVITY_LOG_EM_DASH = '—';

export const ORG_CLA_RECENT_ACTIVITY_HEADING = 'Recent activity';

export const ORG_CLA_RECENT_ACTIVITY_VIEW_ALL_LABEL = 'View full activity log';

export const ORG_CLA_RECENT_ACTIVITY_PAGE_SIZE = 3;

const ORG_CLA_MANAGER_ROLE = 'cla-manager';

const ORG_CLA_MANAGER_DESIGNEE_ROLE = 'cla-manager-designee';

/**
 * M3 CLA-manager lens entry. A CLA Manager holds ACS `cla-manager`, and the initial CLA Manager
 * designee holds `cla-manager-designee` until the CCLA is signed (EasyCLA then removes it), each on
 * one `project|organization` scope per CLA Group. That scope is the only record of either role
 * readable with the caller's own token, so it is how Self Serve finds the companies whose EasyCLA
 * tab a caller without a `b2b_org` grant may open. `cla-signatory` and `company-admin` never qualify.
 */
export const ORG_CLA_LENS_ENTRY_ROLES: readonly string[] = [ORG_CLA_MANAGER_ROLE, ORG_CLA_MANAGER_DESIGNEE_ROLE];

/** The ACS scope type that pairs a project with a company; its `ID` is `[projectSfid, companySfid]`. */
export const ORG_CLA_MANAGER_SCOPE_TYPE = 'project|organization';

/** Per-user cache namespace for the caller's CLA-manager companies. Bump the version when the stored shape changes. */
export const ORG_CLA_MANAGER_SCOPES_NAMESPACE = 'org-cla-manager-scopes:v1';

/**
 * How long a non-empty answer is reused. Bounds how long a removed CLA Manager keeps the entry,
 * on top of whatever the gateway and ACS cache upstream. Empty and failed answers are never stored,
 * so a newly added CLA Manager is seen on the next request.
 */
export const ORG_CLA_MANAGER_SCOPES_TTL_SECONDS = 60;

/** Most CLA-only organizations named through EasyCLA for one selector load, so a caller holding many scopes cannot fan out unbounded upstream reads. */
export const ORG_CLA_ONLY_ORGS_MAX = 25;

/**
 * How long the CLA-only page guard waits for the role-grants answer before admitting the page. Admitting
 * is safe: the BFF refuses every non-CLA page's data to a CLA-only caller regardless.
 */
export const ORG_CLA_ONLY_GRANTS_WAIT_MS = 10_000;

export const PROJECT_CLA_ERROR_CODES = {
  lensDisabled: 'EASYCLA_PROJECT_LENS_DISABLED',
  projectUnavailable: 'EASYCLA_PROJECT_UNAVAILABLE',
  claGroupNotInProject: 'EASYCLA_CLA_GROUP_NOT_IN_PROJECT',
  forbidden: 'EASYCLA_FORBIDDEN',
  notFound: 'EASYCLA_NOT_FOUND',
  rejected: 'EASYCLA_REJECTED',
  unavailable: 'EASYCLA_UNAVAILABLE',
  orgHasEnforcedRepositories: 'EASYCLA_ORG_HAS_ENFORCED_REPOSITORIES',
  claGroupNameTaken: 'EASYCLA_CLA_GROUP_NAME_TAKEN',
  claGroupProjectTaken: 'EASYCLA_CLA_GROUP_PROJECT_TAKEN',
} as const;

export const PROJECT_CLA_ERROR_MESSAGES = {
  forbidden: "You don't have permission to do this in EasyCLA for this project.",
  notFound: 'EasyCLA could not find what was requested.',
  unavailable: 'EasyCLA is not responding right now. Please try again.',
} as const;

export const ACS_PROJECT_OBJECT_TYPE = 'project';

export const PROJECT_CLA_PERMISSION_CHECKS: Readonly<Record<ProjectClaPermissionKey, { resource: string; action: string }>> = {
  claGroupView: { resource: 'cla_group', action: 'view' },
  claGroupCreate: { resource: 'cla_group_create', action: 'create' },
  claGroupsInFoundationView: { resource: 'cla_groups_in_foundation', action: 'view_all' },
  foundationEventsView: { resource: 'foundation_events', action: 'view_all' },
  foundationEventsCsvView: { resource: 'foundation_events_csv', action: 'view_all' },
  claGroupDelete: { resource: 'delete_cla_group', action: 'remove' },
  enrollProjectsUpdate: { resource: 'enroll_projects', action: 'update' },
  unenrollProjectsUpdate: { resource: 'unenroll_projects', action: 'update' },
  claGroupUpdate: { resource: 'cla_group_update', action: 'update' },
  claGroupTemplateCreate: { resource: 'cla_group_template', action: 'create' },
  projectSignaturesView: { resource: 'project_signatures', action: 'view_all' },
  signedSignatureDocumentView: { resource: 'signed_signature_document', action: 'view_all' },
  githubOrganizationsCreate: { resource: 'github_organizations', action: 'create' },
  githubOrganizationsView: { resource: 'github_organizations', action: 'view_all' },
  githubOrganizationRemove: { resource: 'github_organization', action: 'remove' },
  githubRepositoriesCreate: { resource: 'github_repositories', action: 'create' },
  githubRepositoryRemove: { resource: 'github_repository', action: 'remove' },
  gerritsCreate: { resource: 'gerrits', action: 'create' },
  gerritsView: { resource: 'gerrits', action: 'view_all' },
  gerritRemove: { resource: 'gerrit', action: 'remove' },
  gitlabOrganizationsCreate: { resource: 'gitlab_organizations', action: 'create' },
  gitlabOrganizationsView: { resource: 'gitlab_organizations', action: 'view_all' },
  gitlabOrganizationDelete: { resource: 'gitlab_organization_delete', action: 'remove' },
  gitlabOrganizationsConfigure: { resource: 'gitlab_organizations_configure', action: 'update' },
  gitlabRepositoriesCreate: { resource: 'gitlab_repositories', action: 'create' },
  gitlabRepositoriesView: { resource: 'gitlab_repositories', action: 'view_all' },
  gitlabRepositoriesUpdate: { resource: 'gitlab_repositories', action: 'update' },
};

export const ACS_LF_STAFF_ROLE = 'lf-staff';

/** How long the browser reuses a project's EasyCLA access answer before asking again. */
export const PROJECT_CLA_ACCESS_CACHE_MS = 5 * 60 * 1000;

export const PROJECT_EASYCLA_LOADING_STATE: ProjectEasyclaPageState = { kind: 'loading' };

export const PROJECT_CLA_PAGE_COPY = {
  title: 'EasyCLA',
  description: 'CLA Groups are separate groups of Individual and Corporate CLAs required for contribution to a project repository.',
  learnMoreLabel: 'Learn more about EasyCLA',
  learnMoreUrl: 'https://docs.linuxfoundation.org/lfx/easycla',
  notActiveTitle: 'EasyCLA is only available for active projects.',
  notAvailableTitle: 'EasyCLA is not available',
  notAvailableSubtitle: 'This project could not be matched to EasyCLA.',
  noAccessTitle: "You don't have access to EasyCLA for this project",
  noAccessSubtitle: "EasyCLA uses your project role in LFX. Ask your project's program manager for access.",
  unavailableTitle: 'EasyCLA is not responding',
  retryLabel: 'Try again',
  emptyTitle: 'No CLA Groups Available',
  emptySubtitleSuffix:
    "doesn't require a CLA yet. Create a CLA Group to choose the CLA types and template, pick the projects it covers, and connect repositories.",
  claGroupsLabel: 'CLA Groups',
  tabsLabel: 'EasyCLA sections',
} as const;

export const PROJECT_CLA_GROUP_CARD_COPY = {
  corporateCla: 'Corporate CLA',
  individualCla: 'Individual CLA',
  enabled: 'Enabled',
  notEnabled: 'Not enabled',
  projectsCovered: 'Projects Covered',
  projectCovered: 'Project Covered',
  repositories: 'Repositories',
  repository: 'Repository',
  signatures: 'Signatures',
  signature: 'Signature',
  enrolledProjects: 'Enrolled projects',
} as const;

export const PROJECT_CLA_GROUP_DETAIL_LOADING_STATE: ProjectClaGroupDetailPageState = { kind: 'loading' };

export const PROJECT_EASYCLA_LIST_ROUTE = ['/project/easycla'];

export const PROJECT_CLA_WIZARD_ROUTE = ['/project/easycla/cla-groups/new'];

export const PROJECT_CLA_CREATE_COPY = {
  setUpLabel: 'Set up EasyCLA',
  addLabel: 'Add new CLA Group',
  staffOnly: 'Only LF staff can create a CLA Group. Contact the LF staff member for this project.',
} as const;

export const PROJECT_CLA_NOT_FOUND_CODES: ReadonlySet<string> = new Set([PROJECT_CLA_ERROR_CODES.claGroupNotInProject, PROJECT_CLA_ERROR_CODES.notFound]);

export const PROJECT_CLA_DETAIL_TAB_PARAM = 'tab';

export const PROJECT_CLA_DETAIL_TABS = [
  { id: 'projects', label: 'Projects' },
  { id: 'template', label: 'Template' },
  { id: 'repositories', label: 'Repositories' },
  { id: 'signatures', label: 'Signatures' },
  { id: 'activity', label: 'Activity Log' },
] as const;

export const PROJECT_CLA_PAGE_TABS = [
  { id: 'cla-groups', label: 'CLA Groups' },
  { id: 'activity', label: 'Activity Log' },
] as const;

export const PROJECT_CLA_DETAIL_COPY = {
  breadcrumbRoot: 'EasyCLA',
  tabsLabel: 'CLA Group sections',
  notFoundTitle: 'This CLA Group was not found',
  notFoundSubtitle: "It may have been removed, or it doesn't cover this project.",
  backToList: 'Back to EasyCLA',
  projectsHint: 'Projects enrolled in this CLA Group. A project can belong to only one CLA Group.',
  projectName: 'Name',
  projectRepositories: 'Repositories',
  noProjects: 'No projects are enrolled in this CLA Group.',
} as const;

export const PROJECT_CLA_TEMPLATE_COPY = {
  templateTypesLabel: 'Template type',
  iclaTab: 'ICLA Template',
  cclaTab: 'CCLA Template',
  templateLabel: 'Template',
  custom: 'Custom',
  unknownName: '—',
  customLocked: 'Custom CLA template cannot be modified. If you need a change to this template, contact support.',
  download: 'Download',
  downloadIcla: 'Download the ICLA template PDF',
  downloadCcla: 'Download the CCLA template PDF',
  staffOnly: 'Template PDFs are available to LF staff.',
  noPdf: 'No PDF is available for this template.',
  noTypes: 'This CLA Group has no CLA type enabled.',
} as const;

/** The edit actions of a CLA Group (#6717). The wording is PCC's, so nothing changes for the people who use both. */
export const PROJECT_CLA_EDIT_COPY = {
  editButton: 'Edit CLA Group',
  editTitle: 'Edit CLA Group',
  nameLabel: 'Name',
  descriptionLabel: 'Description',
  descriptionCannotBeRemoved: 'EasyCLA cannot remove a description. Enter a new one.',
  save: 'Save',
  close: 'Close',
  cancel: 'Cancel',
  updated: 'CLA Group updated',
  nameTaken: 'This group name already exists',
  updateFailed: 'Error occurred while updating the CLA Group. Please contact support for additional help.',
  selectColumn: 'Select',
  projectsTableLabel: 'Projects of this CLA Group',
  manageLabel: 'Manage',
  manageAriaLabel: 'Manage the repositories of',
  takenBy: 'In',
  takenNoName: 'In another CLA Group',
  unavailable: 'EasyCLA cannot match this project',
  locked: 'Enrolled, cannot be changed here',
  enrollLabel: 'Enroll',
  unenrollLabel: 'Unenroll',
  enrollFailed: 'Error occurred while enrolling projects',
  unenrollFailed: 'Error occurred while un-enrolling projects',
  lastProjectTitle: 'Unable to update CLA Group',
  lastProject: 'CLA Group needs to have at least one project. If you are trying to delete this CLA Group, please contact support.',
  unenrollTitle: 'Confirm Delete',
  unenrollPrompt:
    'Note: After you disassociate project from the CLA Group any repositories currently associated with this project will no longer be protected by EasyCLA. Are you sure?',
  unenrollConfirm: 'Yes, remove',
  templateButton: 'Edit Template',
  templateTitle: 'Edit Template',
  templateProjectLabel: 'Project Name',
  templateEmailLabel: 'Project CLA contact email',
  templateSave: 'Update Template',
  templateUpdated: 'CLA template modified successfully',
  templateFailed: 'Error modifying template. Please contact support for additional help.',
  templateDocumentMissing: 'A CLA document could not be generated. Please contact support.',
} as const;

export const PROJECT_GITHUB_ORGS_LOADING_STATE: ProjectGithubOrganizationsState = { kind: 'loading' };

export const GITHUB_CONNECTION_STATUSES = ['connected', 'partial_connection', 'connection_failure', 'no_connection'] as const;

export const PROJECT_GITHUB_ORG_REJECTIONS = [
  { match: 'github organization name not found', copy: 'GitHub organization name not found, please ensure it is correct' },
  { match: 'github organization already exists', copy: 'GitHub organization already exists in a project' },
] as const;

export const PROJECT_GITHUB_ORG_COPY = {
  heading: 'GitHub',
  hint: 'GitHub organizations connected to this project. Install the EasyCLA GitHub App on an organization to check its repositories.',
  addTitle: 'Add GitHub Organization',
  nameLabel: 'GitHub organization',
  namePlaceholder: 'Enter GitHub Org',
  connect: 'Connect',
  invalidName: 'The name may only contain alphanumeric characters or single hyphens, and cannot begin or end with a hyphen.',
  duplicate: 'This organization is already associated with this project.',
  rejectedFallback: 'GitHub organization name is invalid, please ensure it is correct',
  addFailed: 'The GitHub organization could not be added. Please try again.',
  listTitle: 'GitHub organizations',
  empty: 'No GitHub organizations have been added',
  noViewAccess: "You don't have access to this project's GitHub organizations.",
  loadFailed: 'GitHub organizations could not be loaded.',
  retry: 'Try again',
  loading: 'Loading GitHub organizations',
  appNotInstalled: 'App not installed',
  unreadable: "Can't read repositories",
  unreadableDetail: "EasyCLA can't read this organization's repositories from GitHub. Reinstall the EasyCLA GitHub App to reconnect it.",
  repository: 'repository',
  repositories: 'repositories',
  install: 'Install GitHub EasyCLA App',
  installFor: 'for',
  dialogTitle: 'Install the EasyCLA GitHub App',
  dialogOwnerOnly: "Only an owner of the GitHub organization can install the app. When it's installed, click I'm Done Installing.",
  notOwner: 'Not an owner?',
  copyInstructions: 'Copy instructions for an owner',
  copied: 'Instructions copied, with the organization name and app link.',
  copyFailed: 'The instructions could not be copied.',
  cancel: 'Cancel',
  done: "I'm Done Installing",
  opensInNewTab: '(opens in a new tab)',
} as const;

export const GITHUB_REPOSITORY_ENFORCE_MAX = 500;

export const PROJECT_GITHUB_REPOS_PAGE_SIZE = 20;

export const PROJECT_GITHUB_REPO_COPY = {
  organizationsLabel: 'GitHub organizations',
  notInstalledTitle: 'The GitHub app is not installed.',
  notInstalledDetail:
    'Install the EasyCLA GitHub App on this organization to see its repositories and enforce CLA checks. Only an owner of the GitHub organization can install it.',
  enforceHint:
    'Turn on Enforce CLA to require a signed CLA on pull requests to a repository. With Enable Branch Protection on, CLA checks also apply to repository administrators, on the default branch only.',
  autoEnableChip: 'Auto Enable New Repositories',
  branchProtectionChip: 'Branch Protection',
  on: 'On',
  off: 'Off',
  onForGroup: 'On for',
  additionalSettings: 'Additional settings',
  configure: 'Configure GitHub EasyCLA App',
  disassociate: 'Disassociate GitHub organization',
  repositoryColumn: 'Repository',
  statusColumn: 'Status',
  enforceColumn: 'Enforce CLA',
  enforceAllLabel: 'Enforce CLA on all repositories',
  enforceFor: 'Enforce CLA on',
  opensInNewTab: '(opens in a new tab)',
  connected: 'Connected',
  unreachable: "Can't reach",
  unreachableDetail: 'The EasyCLA GitHub App can no longer reach this repository. It may have been moved, deleted, or removed from the app.',
  noRepositories: 'This organization does not have any repositories associated to it',
  locked: 'Locked',
  lockedOtherProjectEnforced: 'CLA already enforced by another project.',
  lockedOtherProjectLinked: 'This repository is linked to another project in EasyCLA.',
  lockedOtherClaGroup: 'CLA is enforced on this repository by another CLA Group.',
  enforceTitle: 'Enforce CLA',
  unenforceTitle: 'Unenforce CLA',
  enforcePrompt: 'Require a signed CLA for pull requests to',
  unenforcePrompt: 'Stop requiring a signed CLA for pull requests to',
  enforceAllTitle: 'Enforce CLA on all repositories',
  unenforceAllTitle: 'Unenforce CLA on all repositories',
  allPromptPrefix: 'This applies to every repository in',
  allPromptSuffix: "that isn't enforced by another project or CLA Group.",
  cancel: 'Cancel',
  enforced: 'CLA enforced.',
  unenforced: 'CLA no longer enforced.',
  enforceFailed: 'CLA could not be enforced. Please try again.',
  unenforceFailed: 'CLA enforcement could not be removed. Please try again.',
  enforcedPartPrefix: 'CLA was enforced on',
  unenforcedPartPrefix: 'CLA enforcement was removed from',
  partOf: 'of',
  partSuffix: 'repositories before an error. Please try again.',
  disassociateTitle: 'Disassociate',
  disassociatePrompt: 'Disassociate',
  disassociateFrom: 'from',
  disassociateConsequence: 'Its repositories will no longer be protected by EasyCLA.',
  disassociateBlocked: 'Unenforce CLA on all repositories in this organization before disassociating it.',
  disassociateBlockedOtherProject: 'Some are enforced by another project, which has to unenforce them first.',
  disassociateOk: 'OK',
  disassociated: 'GitHub organization disassociated.',
  disassociateFailed: 'The GitHub organization could not be disassociated. Please try again.',
  configureTitle: 'Confirm redirect to GitHub',
  configurePrompt: "You'll leave LFX Self Serve to change which repositories the EasyCLA GitHub App can access.",
  configureOwnerNote: 'Only an owner of the organization can make changes. If you are not an owner, GitHub shows a 404 page.',
  configureContinue: 'Continue to GitHub',
  settingsTitle: 'Manage Organization',
  autoEnableLabel: 'Auto Enable New Repositories',
  autoEnableDetail: 'Any new repository that is added will be automatically under CLA check.',
  branchProtectionLabel: 'Enable Branch Protection',
  branchProtectionDetail:
    'By default, a repository administrator can bypass CLA checks. Enabling branch protection will enforce CLA checks on a branch for all committers, including administrators. Applies to the default branch only.',
  save: 'Save Changes',
  saved: 'Organization settings saved.',
  saveFailed: 'The organization settings could not be saved. Please try again.',
} as const;

export const PROJECT_REPOSITORIES_TABS = [
  { id: 'github', label: 'GitHub' },
  { id: 'gitlab', label: 'GitLab' },
  { id: 'gerrit', label: 'Gerrit' },
] as const;

export const PROJECT_REPOSITORIES_COPY = {
  tabsLabel: 'Repository sources',
} as const;

export const PROJECT_GITLAB_GROUPS_LOADING_STATE: ProjectGitlabGroupsState = { kind: 'loading' };

export const GITLAB_GROUP_PATH_MAX_LENGTH = 255;

export const GITLAB_GROUP_URL_MAX_LENGTH = 'https://gitlab.com/'.length + GITLAB_GROUP_PATH_MAX_LENGTH;

export const PROJECT_GITLAB_REPOS_PAGE_SIZE = 20;

export const PROJECT_GITLAB_GROUP_COPY = {
  heading: 'GitLab',
  hint: 'GitLab groups connected to this project. Authorize the EasyCLA GitLab App on a group to check its projects.',
  addTitle: 'Add GitLab Group',
  urlLabel: 'GitLab group URL',
  urlPlaceholder: 'https://gitlab.com/example-group',
  connect: 'Connect',
  invalidUrl: 'Enter a GitLab Group URL, for example https://gitlab.com/example-group',
  duplicate: 'This group is already associated with this project.',
  rejectedFallback: 'The GitLab group could not be connected. Please check the URL and try again.',
  addFailed: 'The GitLab group could not be connected. Please try again.',
  stillConnecting: 'EasyCLA is still connecting this group. Check the list again in a minute.',
  checkAgain: 'Check again',
  otherProject: 'Not managed by this project',
  listTitle: 'GitLab groups',
  empty: 'No GitLab groups have been added',
  noViewAccess: "You don't have access to this project's GitLab groups.",
  loadFailed: 'GitLab groups could not be loaded.',
  retry: 'Try again',
  loading: 'Loading GitLab groups',
  notConnected: 'Not connected',
  unreadable: "Can't read projects",
  unreadableDetail: "EasyCLA can't read this group's projects from GitLab. Reinstall the EasyCLA GitLab App to reconnect it.",
  project: 'project',
  projects: 'projects',
  install: 'Install GitLab EasyCLA App',
  installFor: 'for',
  dialogTitle: 'Connect EasyCLA App to GitLab Group',
  dialogIntro: 'How to install the EasyCLA GitLab App:',
  dialogSteps: [
    'Make sure you are signed in to GitLab.',
    'Click Install GitLab EasyCLA App. GitLab opens its authorization page in a new tab.',
    'Review the permissions and click Authorize at the bottom of the page.',
    "When GitLab shows the success page, close that window, return here and click I'm Done Installing.",
  ],
  dialogAlreadyAuthorized: 'If you have authorized the EasyCLA GitLab App before, GitLab skips the authorization page.',
  dialogOwnerOnly: "Only an owner of the GitLab group can authorize the app. When it's done, click I'm Done Installing.",
  enforceHint: 'Turn on Enforce CLA to require a signed CLA on merge requests to a repository.',
  repositoriesTitle: 'Repositories in',
  repositoryColumn: 'Repository',
  statusColumn: 'Status',
  enforceColumn: 'Enforce CLA',
  connected: 'Connected',
  noRepositories: 'No repositories found in this group yet.',
  enforceFor: 'Enforce CLA on',
  enforceTitle: 'Enforce CLA',
  unenforceTitle: 'Unenforce CLA',
  enforcePrompt: 'Require a signed CLA for merge requests to',
  unenforcePrompt: 'Stop requiring a signed CLA for merge requests to',
  enforced: 'CLA enforced.',
  unenforced: 'CLA no longer enforced.',
  enforceFailed: 'CLA could not be enforced. Please try again.',
  unenforceFailed: 'CLA enforcement could not be removed. Please try again.',
  locked: 'Locked',
  unreachable: "Can't reach",
  unreachableDetail: 'The EasyCLA GitLab App can no longer reach this repository. It may have been moved, deleted, or removed from the group.',
  additionalSettings: 'Additional settings',
  autoEnableChip: 'Auto Enable New Repositories',
  branchProtectionChip: 'Branch Protection',
  on: 'On',
  off: 'Off',
  onForGroup: 'On for',
  settingsTitle: 'Manage Group',
  settingsSaved: 'Group settings saved.',
  settingsSaveFailed: 'The group settings could not be saved. Please try again.',
  disassociate: 'Disassociate GitLab group',
  disassociateTitle: 'Disassociate',
  disassociatePrompt: 'Disassociate',
  disassociateFrom: 'from',
  disassociateConsequence: 'Its repositories will no longer be protected by EasyCLA.',
  disassociateBlocked: 'Unenforce CLA on all repositories in this group before disassociating it.',
  disassociateOk: 'OK',
  disassociated: 'GitLab group disassociated.',
  disassociateFailed: 'The GitLab group could not be disassociated. Please try again.',
  noInstallUrl: "EasyCLA hasn't provided an authorization link for this group yet. Close this dialog and try again in a minute.",
  notOwner: 'Not an owner?',
  copyInstructions: 'Copy instructions for an owner',
  copied: 'Instructions copied, with the group and the authorization link.',
  copyFailed: 'The instructions could not be copied.',
  cancel: 'Cancel',
  done: "I'm Done Installing",
  opensInNewTab: '(opens in a new tab)',
} as const;

export const PROJECT_GERRIT_INSTANCES_LOADING_STATE: ProjectGerritInstancesState = { kind: 'loading' };

export const PROJECT_GERRIT_REPOS_PAGE_SIZE = 20;

export const PROJECT_GERRIT_INSTANCE_COPY = {
  heading: 'Gerrit',
  hint: 'Gerrit instances connected to this CLA Group. Enabling EasyCLA on an instance covers all of its repositories.',
  addTitle: 'Add Gerrit Instance',
  contactSupport: 'Note: Please contact support to complete the Gerrit setup and configuration.',
  listTitle: 'Gerrit instances',
  empty: 'No Gerrit instances have been added',
  emptyDetail: 'Gerrit instances are hosted by the LF. Enabling EasyCLA on an instance covers all of its repositories.',
  noViewAccess: "You don't have access to this CLA Group's Gerrit instances.",
  loadFailed: 'Gerrit instances could not be loaded.',
  retry: 'Try again',
  loading: 'Loading Gerrit instances',
  otherProject: 'Not managed by this project',
  repositoryColumn: 'Repository',
  claEnabledColumn: 'CLA Enabled',
  enabled: 'Enabled',
  disabled: 'Disabled',
  noRepositories: "EasyCLA couldn't read this instance's repositories.",
  emptyRepositories: 'This instance has no repositories.',
  unlink: 'Unlink',
  unlinkTitle: 'Unlink Gerrit Instance',
  unlinkPrompt: 'Unlink',
  unlinkFrom: 'from',
  unlinkConsequence: 'Its repositories will no longer be protected by EasyCLA.',
  unlinked: 'Gerrit instance unlinked.',
  unlinkFailed: 'The Gerrit instance could not be unlinked. Please try again.',
  cancel: 'Cancel',
} as const;

export const PROJECT_GITLAB_GROUP_REJECTIONS = [
  { match: 'already taken by another project', copy: 'GitLab group already exists in another project' },
  { match: 'repositories are still enabled under the gitlab group', copy: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked },
] as const;

/** Rows per ICLA signature page. EasyCLA pages forward only, so the lens loads more on demand. */
export const PROJECT_ICLA_SIGNATURES_PAGE_SIZE = 25;

/** Longest search term the BFF forwards to EasyCLA's ICLA search. */
export const PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH = 100;

export const PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH = 5;

/** The prototype caps the reason at 500; EasyCLA stores up to 2048 as the invalidation note. */
export const PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH = 500;

/** Labels for EasyCLA's invalidation reason codes, shown only when an ICLA carries a code and no note. */
export const PROJECT_ICLA_INVALIDATION_REASON_LABELS: Readonly<Record<string, string>> = {
  'signed-in-error': 'Signed in error',
  'should-be-corporate': 'Should be covered by a corporate CLA',
  compliance: 'Compliance',
  other: 'Other',
};

export const PROJECT_ICLA_SIGNATURE_ERRORS = {
  invalidateRejected: 'This ICLA could not be invalidated. It may already be invalidated.',
  staffOnly: 'Signed CLA downloads are available to LF staff only.',
} as const;

export const PROJECT_ICLA_LOADING_PAGE: ProjectIclaFirstPage = { status: 'loading', signatures: [], nextKey: null };

/** Wait after the last keystroke before the ICLA search asks the server. */
export const PROJECT_ICLA_SEARCH_DEBOUNCE_MS = 300;

export const PROJECT_ICLA_SIGNATURES_COPY = {
  heading: 'Individual CLAs',
  hint: 'Contributors who signed the Individual CLA for this CLA Group.',
  iclaDisabled: 'This CLA Group does not use an Individual CLA.',
  searchLabel: 'Search signed individual CLAs',
  searchPlaceholder: 'Search by name, email or username',
  downloadPdfs: 'Download Signed PDFs',
  downloadPdfsHint: 'A newly signed CLA takes at least 15 minutes to appear in the download.',
  exportCsv: 'Export Signed as CSV',
  downloadFailed: 'The download could not be prepared. Please try again.',
  downloadTitle: 'Download',
  loading: 'Loading signed individual CLAs',
  loadFailed: 'Signed individual CLAs could not be loaded.',
  noViewAccess: "You don't have access to view signatures for this project.",
  retry: 'Try again',
  empty: 'No signed individual CLAs',
  emptyDetail: 'No one has signed the Individual CLA for this CLA Group yet.',
  noMatches: 'No matching signed individual CLAs',
  noMatchesDetail: 'Try a different name, email or username.',
  loadMore: 'Load more',
  loadMoreFailed: 'More signed individual CLAs could not be loaded.',
  idColumn: 'ID',
  lfSsoColumn: 'LF SSO',
  nameColumn: 'Name',
  docusignNameColumn: 'DocuSign Name',
  emailColumn: 'Email',
  dateSignedColumn: 'Date Signed',
  statusColumn: 'Status',
  actionsColumn: 'Actions',
  active: 'Active',
  invalidated: 'Invalidated',
  invalidatedBy: 'by',
  invalidate: 'Invalidate',
  downloadPdf: 'Download PDF',
  invalidatedToast: 'Signature invalidated. The contributor was emailed.',
} as const;

export const PROJECT_CCLA_SIGNATURES_PAGE_SIZE = 25;

export const PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH = 100;

export const PROJECT_CCLA_NEXT_KEY_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export const PROJECT_CCLA_NEXT_KEY_MAX_LENGTH = 2048;

export const PROJECT_CCLA_CONTRIBUTORS_MAX = 1000;

export const PROJECT_CCLA_CONTRIBUTORS_CSV_MAX_PAGES = 100;

export const PROJECT_CCLA_CONTRIBUTORS_CSV_HEADER = ['Name', 'LF Username', 'GitHub Username', 'GitLab Username', 'Email', 'Date Signed'] as const;

export const PROJECT_CCLA_LOADING_PAGE: ProjectCclaFirstPage = { status: 'loading', signatures: [], nextKey: null };

export const PROJECT_CLA_SIGNATURE_TYPE_COPY = {
  label: 'Signed CLA type',
  icla: 'Signed ICLAs',
  ccla: 'Signed CCLAs',
} as const;

export const PROJECT_CLA_SIGNATURE_TYPE_OPTIONS: ProjectClaSignatureTypeOption[] = [
  { label: PROJECT_CLA_SIGNATURE_TYPE_COPY.icla, value: 'icla' },
  { label: PROJECT_CLA_SIGNATURE_TYPE_COPY.ccla, value: 'ccla' },
];

export const PROJECT_CCLA_SIGNATURES_COPY = {
  heading: 'Corporate CLAs',
  hint: 'Companies that signed the Corporate CLA for this CLA Group.',
  readOnlyNotice: 'Each company changes its CLA Managers and approval list in the Company Lens.',
  searchLabel: 'Search signed corporate CLAs',
  searchPlaceholder: 'Search by company name',
  downloadPdfs: 'Download Signed PDFs',
  downloadPdfsHint: 'A newly signed CLA takes at least 15 minutes to appear in the download.',
  exportCsv: 'Export Signed as CSV',
  downloadFailed: 'The download could not be prepared. Please try again.',
  downloadTitle: 'Download',
  loading: 'Loading signed corporate CLAs',
  loadFailed: 'Signed corporate CLAs could not be loaded.',
  noViewAccess: "You don't have access to view signatures for this project.",
  retry: 'Try again',
  empty: 'No signed company CLAs',
  emptyDetail: 'No company has signed the Corporate CLA for this CLA Group yet.',
  noMatches: 'No matching signed company CLAs',
  noMatchesDetail: 'Try a different company name.',
  loadMore: 'Load more',
  loadMoreFailed: 'More signed corporate CLAs could not be loaded.',
  companyColumn: 'Company',
  managersColumn: 'CLA Managers',
  criteriaColumn: 'Approval Criteria',
  contributorsColumn: 'Approved Contributors',
  dateSignedColumn: 'Date Signed',
  signedClaColumn: 'Signed CLA',
  viewManagers: 'View all',
  viewCriteria: 'View criteria',
  viewContributors: 'View list',
  minimize: 'Minimize',
  managersOf: 'CLA Managers of',
  criteriaOf: 'Approval criteria of',
  contributorsOf: 'Approved contributors of',
  managersHeading: 'CLA Managers',
  noManagers: 'This company has no CLA Manager.',
  nameColumn: 'Name',
  lfSsoColumn: 'LF SSO',
  emailColumn: 'Email',
  emailManager: 'Email',
  criteriaHeading: 'Approval list',
  noCriteria: 'This company has no approval criteria.',
  typeColumn: 'Type',
  valueColumn: 'Value',
  contributorsHeading: 'Approved contributors',
  contributorsLoading: 'Loading approved contributors',
  contributorsFailed: 'Approved contributors could not be loaded.',
  noContributors: 'No approved contributors.',
  contributorsTruncated: 'This company has more contributors than one read returns, so some approved contributors may be missing here.',
  contributorsTruncatedExport: 'Export the CSV to see every approved contributor.',
  contributorsCsv: 'Export as CSV',
  idColumn: 'ID',
  downloadPdf: 'Download signed CCLA',
} as const;

export const PROJECT_ICLA_INVALIDATE_DIALOG_COPY = {
  title: 'Invalidate Record',
  prompt: 'Are you sure you want to invalidate the following record?',
  reasonLabel: 'Reason for invalidating',
  reasonHint:
    "Saved on the signature record and in the Activity Log. It isn't sent to the contributor. The most common case: someone at a company with a CCLA signed an ICLA instead of being covered under the company's CCLA.",
  reasonTooShort: `Enter at least ${PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH} characters.`,
  emailNotice: "EasyCLA automatically emails the contributor that their ICLA is no longer valid. You don't need to send anything. Your reason stays internal.",
  cancel: 'Cancel',
  confirm: 'Invalidate',
} as const;

export const PROJECT_CLA_ACTIVITY_PAGE_SIZE = 25;

export const PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH = 100;

export const PROJECT_CLA_ACTIVITY_CSV_MAX_PAGES = 20;

export const PROJECT_CLA_ACTIVITY_CSV_HEADER = ['Date-Time', 'Activity', 'Performed By', 'Company Name', 'Project'] as const;

export const PROJECT_CLA_ACTIVITY_CSV_CLA_GROUP_COLUMN = 'CLA Group';

export const PROJECT_CLA_ACTIVITY_ERRORS = {
  staffOnly: 'The activity log export is available to LF staff only.',
} as const;

export const PROJECT_CLA_ACTIVITY_LOADING_PAGE: ProjectClaActivityFirstPage = { status: 'loading', scope: 'cla-group', entries: [], nextKey: null };

export const PROJECT_CLA_ACTIVITY_COPY = {
  heading: 'Activity Log',
  searchLabel: 'Search activity',
  searchPlaceholder: ORG_CLA_ACTIVITY_LOG_SEARCH_PLACEHOLDER,
  exportCsv: 'Export Activity Log to CSV',
  whenColumn: 'Date-Time',
  activityColumn: 'Activity',
  actorColumn: 'Performed By',
  companyColumn: 'Company Name',
  projectColumn: 'Project',
  claGroupColumn: 'CLA Group',
  loading: 'Loading activity',
  noViewAccess: "You don't have access to the EasyCLA activity log for this project.",
  loadFailed: "The activity log couldn't be loaded.",
  retry: 'Try again',
  empty: ORG_CLA_ACTIVITY_LOG_EMPTY_COPY.title,
  emptyDetail: 'EasyCLA changes will appear here as they happen.',
  noMatches: ORG_CLA_ACTIVITY_LOG_FILTER_EMPTY_COPY.title,
  noMatchesDetail: 'Search looks through the full EasyCLA record of each change. Try a different term.',
  loadMore: ORG_CLA_ACTIVITY_LOG_LOAD_MORE_COPY.label,
  loadMoreFailed: "More activity couldn't be loaded. Try again.",
} as const;

export const PROJECT_CLA_GROUP_NAME_MIN_LENGTH = 2;
export const PROJECT_CLA_GROUP_NAME_MAX_LENGTH = 100;
export const PROJECT_CLA_GROUP_DESCRIPTION_MAX_LENGTH = 256;

export const PROJECT_CLA_GROUP_TEXT_START_PATTERN = /^[\w\p{L}]/iu;

/**
 * PCC's check for a CLA Group name and description, kept as it is so a name PCC accepts is accepted here.
 * `\u002B-\u005F` is PCC's `+-_`: a range from `+` to `_`, so it also lets through `, - . / : ; < = > ? @ [ \ ] ^`.
 * Do not narrow it to the characters the message names.
 */
export const PROJECT_CLA_GROUP_TEXT_PATTERN = /^[\w\p{L}][\w\s\p{L}()\u002B-\u005F]*$/iu;

export const PROJECT_CLA_LEGAL_ENTITY_TYPES: readonly string[] = ['Incorporated Entity', 'Series LLC'];

/** How far up the legal parents the wizard looks for the entity printed on the CLA. */
export const PROJECT_CLA_LEGAL_PARENT_MAX_HOPS = 5;

export const PROJECT_CLA_TEMPLATE_VARIABLES = {
  projectName: 'PROJECT_NAME',
  entityName: 'PROJECT_ENTITY_NAME',
  contactEmail: 'CONTACT_EMAIL',
} as const;

export const PROJECT_CLA_WIZARD_ERRORS = {
  staffOnly: PROJECT_CLA_CREATE_COPY.staffOnly,
  linuxFoundation: 'A CLA Group cannot be created for The Linux Foundation itself. Open the project it is for.',
  entityMissing: "The project's legal entity name could not be found. Contact the LF legal team at legal@linuxfoundation.org.",
  templateUnavailable: 'This template is not available. Choose another one.',
  selectionInvalid: 'These projects cannot be in one new CLA Group.',
  nameTaken: 'A CLA Group with this name already exists. Check the CLA Groups list before choosing another name.',
  projectTaken: 'One of the projects was added to another CLA Group in the meantime.',
  createFailed: 'Error occurred while creating CLA group. Check the CLA Groups list before trying again. Please contact support for additional help.',
  createUnconfirmed: 'EasyCLA did not confirm the new CLA Group. Check the CLA Groups list before trying again.',
  previewFailed: 'Error previewing template. Please contact support for additional help.',
} as const;

export const PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS = 300;
export const PROJECT_CLA_PREVIEW_DEBOUNCE_MS = 1000;

export const PROJECT_CLA_WIZARD_LOADING_STATE: ProjectClaWizardPageState = { kind: 'loading' };

export const PROJECT_CLA_NAME_LOOKUP_IDLE: ProjectClaNameLookup = { status: 'idle', name: '', message: null };

export const PROJECT_CLA_WIZARD_STEPS: readonly { id: ProjectClaWizardStep; title: string; subtitle: string }[] = [
  { id: 'details', title: 'CLA Group Name', subtitle: 'Name CLA type' },
  { id: 'template', title: 'Edit/Review Template', subtitle: 'Template, Info, PDF' },
  { id: 'projects', title: 'Select Projects', subtitle: 'Projects under CLA Group' },
];

export const PROJECT_CLA_WIZARD_COPY = {
  title: 'Add new CLA Group',
  breadcrumbRoot: 'EasyCLA',
  stepsLabel: 'Steps to add a CLA Group',
  loadingLabel: 'Loading',
  blockedTitle: 'Cannot create CLA Group',
  blocked: {
    'project-in-cla-group': 'CLA group already available for this project',
    'projects-in-cla-groups': 'All projects here are already in a CLA Group',
    'no-active-projects': 'No active projects are available',
  },
  backToEasycla: 'Back to EasyCLA',
  goBack: 'Go Back',
  next: 'Next',
  retry: 'Try again',
  nameLabel: 'CLA Group Name',
  nameTip: 'CLA Group Names are internal group names used in the EasyCLA system and only visible to you in the administration system.',
  descriptionLabel: 'Description',
  descriptionTip: 'The Description will be used in the internal EasyCLA administration, and should be used to describe the purpose and scope of the CLA Group.',
  nameErrors: {
    required: 'This field is required.',
    'first-character': 'CLA group name cannot start with a special character',
    length: 'CLA group name must be between 2-100 characters',
    characters: 'CLA group name can only contain + _ () [] - . , special characters',
  },
  descriptionErrors: {
    'first-character': 'CLA group description cannot start with a special character',
    length: 'CLA group description must be between 2-256 characters',
    characters: 'CLA group description can only contain + _ () [] - . , special characters',
  },
  nameValid: 'Valid CLA Group Name',
  nameChecking: 'Checking the name',
  nameCheckFailed: 'The name could not be checked. EasyCLA is not responding right now.',
  nameRefused: 'EasyCLA does not accept this CLA Group name. Use at least two letters or numbers.',
  typesLabel: 'Select CLA type applicable to contributors of projects',
  cclaLabel: 'Corporate CLA (Signed by Companies)',
  iclaLabel: 'Individual CLA (Signed by Individuals)',
  typeWarnings: {
    none: 'Select at least one CLA type.',
    'ccla-only': 'Warning: Your current selection only allows corporate contributors, individuals will not be allowed to contribute',
    'icla-only': 'Warning: Your current selection only allows individual contributors. Companies will not be allowed to approve their employees',
  },
  supportNote: 'If you want to use a different template than the ones listed, please contact support.',
  templateLabel: 'Template',
  templatePlaceholder: 'Select Template',
  projectNameLabel: 'Project Name',
  entityNameLabel: 'Project Full Entity Name',
  legalGuidance: "If the project name or full entity name is wrong, stop here. Don't create the CLA Group. Contact the LF legal team at",
  legalEmail: 'legal@linuxfoundation.org',
  legalLearnMoreLabel: 'Learn more about creating a CLA Group',
  legalLearnMoreUrl: 'https://docs.linuxfoundation.org/lfx/easycla/v2-current/project-managers/create-new-cla-group',
  entityNameMissing: 'has no formal entity name. Contact the LF legal team at legal@linuxfoundation.org.',
  emailLabel: 'Project CLA contact email',
  emailHelper: "Use a shared project address, not a personal email. It's printed on the CLA as the contact for questions.",
  emailInvalid: 'Please enter a valid email',
  previewHeadings: { ccla: 'CCLA Template', icla: 'ICLA Template' },
  previewNotReady: 'Preview available once all fields are provided.',
  previewLoading: 'Generating the preview',
  previewOpen: 'Open in a new tab',
  download: 'Download Reviewed Template',
  downloadNames: { ccla: 'ccla.pdf', icla: 'icla.pdf' },
  finish: 'Finish',
  cancel: 'Cancel',
  projectsIntro: 'Select the projects this CLA Group covers. A project can belong to only one CLA Group.',
  projectsSingleIntro: 'This CLA Group will cover',
  projectsTableLabel: 'Projects this CLA Group can cover',
  nameColumn: 'Name',
  totalProjectsColumn: 'Total Projects',
  selectColumn: 'Select',
  projectGroupTag: 'Project Group',
  projectGroupTip: 'Please select this box if you want to create a CLA Group at Project Group Level',
  rowLocks: {
    taken: 'Already in',
    unavailable: 'Not available in EasyCLA',
    'children-covered': "A Project Group level CLA Group isn't available because some of its projects already belong to another CLA Group.",
    'sibling-ticked': 'Only one of these projects can be in a new CLA Group.',
    'other-level-ticked': 'Only one of these projects can be in a new CLA Group.',
  },
  /** A taken project whose CLA Group name EasyCLA's list did not give. */
  rowTakenNoName: 'Already in a CLA Group',
  groupLevelTitle: 'Foundation Level CLA group',
  groupLevelMessage: 'By creating a project level CLA group for all sub-projects are not reversible. Are you sure you wish to continue?',
  groupLevelAccept: 'Create Group',
  created: 'CLA group created successfully',
  missingDocumentTitle: 'CLA document missing',
  missingDocuments: {
    ccla: 'The CLA Group was created, but its Corporate CLA document could not be generated. Please contact support.',
    icla: 'The CLA Group was created, but its Individual CLA document could not be generated. Please contact support.',
  },
  leaveTitle: 'Cancel',
  leaveMessage: 'Are you sure you wish to cancel?',
  leaveYes: 'Yes',
  leaveNo: 'No',
} as const;
