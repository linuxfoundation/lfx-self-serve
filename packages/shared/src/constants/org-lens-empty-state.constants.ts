// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Company Lens empty-state registry (lfx-self-serve#2533, phase 1).
 *
 * Every Company Lens empty state — page-level and section-level — renders from one of these entries
 * through `lfx-org-lens-empty-state`; no page or section may render an empty-state string from any
 * other source — including the `/company/not-found` dead end, which has no exception now that Company Lens
 * is always on.
 *
 * No state offers a support link (#5447): the only links are the person's own profile, the documentation, and LFX Insights.
 *
 * Product and design review this file. Wording rules: sentence-case headlines, no exclamation marks,
 * never "Oops" / "Forbidden" / "Unauthorized" / "error"; the reason never blames the caller.
 *
 * Privacy (spec 050 DR-002 / 053 DR-001): the `no-access` and `wrong-organization` entries stay on
 * "this company" — they never interpolate an addressed company's name, because the caller
 * does not hold it. `{orgName}` is accepted only by states rendered to a caller who holds the org.
 * `{employerName}` (#4314) is a different value and not covered by that rule: it is the caller's own
 * affiliated employer, read from their own profile, never an organization they addressed.
 */

import { OrgLensEmptyStateCopy, OrgLensEmptyStateName, OrgLensSectionErrorOutcome } from '../interfaces/org-lens-empty-state.interface';
import { LINKS_CONFIG } from './links.config';
import { ORG_LENS_ROLL_UP_HOME_PAGE } from './org-lens-url.constants';

/** In-app route of the LFX profile attributions page (FR-006 primary) — environment-agnostic. */
export const ORG_LENS_PROFILE_ATTRIBUTIONS_ROUTE = ['/profile', 'attributions'];

export const ORG_LENS_EMPTY_STATE_COPY: Record<OrgLensEmptyStateName, OrgLensEmptyStateCopy> = {
  'no-organization': {
    headline: 'No company linked to your account',
    reason:
      "Company Lens shows how a company shows up in open source — its projects, its people, and its membership footprint. Your account isn't linked to a company yet. Add one as an affiliation and it appears here once verified.",
    icon: 'fa-light fa-building',
    primary: { label: 'Add an affiliation', route: ORG_LENS_PROFILE_ATTRIBUTIONS_ROUTE },
    secondary: { label: 'How affiliations and access work', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
  },
  // #4314 — the caller is affiliated with a company that holds no active LF membership, so there is
  // no Org Lens behind the affiliation CTA and no administrator to ask. Names the caller's own employer
  // (`{employerName}`, from their profile), which the FR-017 withholding rule does not cover: it is not
  // an addressed organization they failed to hold. CLA state is irrelevant here — a CLA manager or
  // signatory at a non-member company reaches the EasyCLA view before this state is ever considered.
  //
  // The copy reports the lookup, not the company: employer matching is by name, so a member account
  // whose own name reduces to a different match key never enters the result set and the caller's
  // short name can land on an unrelated non-member account instead. That residual cannot be closed
  // without identity (#4225's org id or a modeled alias table), so the wording must stay inside what
  // the lookup establishes — "we could not find" — and must never state that the company holds none.
  'affiliated-non-member': {
    headline: 'We could not find a Linux Foundation membership for your employer',
    reason:
      'The "Company" section of LFX Self-Serve shows how a company is involved with LF projects. You are affiliated with {employerName}, but we could not find an active membership for that company in any of the foundations hosted by the LF. If you are affiliated with a different company that does have an LF membership, update that below.',
    icon: 'fa-light fa-building',
    primary: { label: 'Update employer affiliation', route: ORG_LENS_PROFILE_ATTRIBUTIONS_ROUTE },
  },
  'no-access': {
    headline: 'You do not have access to this company',
    reason:
      "Company Lens shows a company's open source footprint — contributions, projects, people, and membership activity. Access is granted by the company's own Company Lens administrators, not by the Linux Foundation. If you're not sure who yours are, your OSPO is a good place to start.",
    icon: 'fa-light fa-lock',
    primary: { label: 'How access to a company is granted', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
    secondary: { label: 'See public activity in LFX Insights', href: LINKS_CONFIG.INSIGHTS.BASE },
  },
  'wrong-organization': {
    headline: 'You do not have access to this company',
    reason: 'This link points to a company that is not on your list. Here is what you do have access to:',
    icon: 'fa-light fa-lock',
    primary: { label: 'Your companies', action: 'org-list' },
    secondary: { label: 'How to get access to a company', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
    noList: { reason: 'This link points to a company that is not on your list.' },
  },
  'not-found-staff': {
    headline: 'This link does not open a company',
    reason: 'Search for a company in the switcher above to open its Company Lens.',
    icon: 'fa-light fa-building-circle-xmark',
    primary: { label: 'Go to Company Lens', route: ['/company', 'overview'] },
  },
  'could-not-load': {
    headline: 'Some companies could not be loaded',
    reason: 'One or more of your companies did not load. This is a temporary problem on our side — nothing has been removed from your access.',
    icon: 'fa-light fa-rotate-right',
    primary: { label: 'Retry', action: 'retry' },
  },
  'staff-check-failed': {
    headline: 'We could not confirm your staff access',
    reason: 'The staff access check did not complete. This is a system problem on our side, not a change to your permissions. Reference: {correlationId}',
    icon: 'fa-light fa-id-badge',
    primary: { label: 'Retry', action: 'retry' },
  },
  // #2961 — an LF contractor with no grant for what is in front of them. The copy depends only on the
  // caller, never on the company in the link (it withholds its name, existence and administrators).
  'contractor-no-grant': {
    headline: 'Contractor accounts need a company grant',
    reason:
      "Company Lens shows a company's open source footprint — contributions, projects, people, and membership activity. LF contractor accounts no longer see every company automatically. Access to a specific company is granted by that company's Company Lens administrators.",
    icon: 'fa-light fa-lock',
    primary: { label: 'How access to a company is granted', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
    secondary: { label: 'See public activity in LFX Insights', href: LINKS_CONFIG.INSIGHTS.BASE },
  },
  // #4225 — the caller is affiliated with an employer that IS an LF member, but holds no grant on it.
  // Distinct from `no-organization`, whose "Add an affiliation" CTA is a promise the code cannot keep
  // for this caller: they already have the affiliation, and adding another never produces a grant.
  // The employer is deliberately not named — the copy is about the caller, so it needs no interpolation.
  'affiliated-no-grant': {
    headline: 'You do not have access to the Company Lens',
    reason:
      'The "Company" section of LFX Self-Serve shows how your company is involved with LF projects. Because this includes sensitive information, access is limited to a small set of admins. If you need access, you can contact an admin (likely your OSPO) and they can grant you access.',
    icon: 'fa-light fa-lock',
    primary: { label: 'How access to a company is granted', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
    secondary: { label: 'See public activity in LFX Insights', href: LINKS_CONFIG.INSIGHTS.BASE },
  },
  'section-empty': {
    headline: 'No {noun} in this period',
    reason: '{orgName} has no {noun} recorded for {period}. Try a wider date range.',
    icon: 'fa-light fa-calendar-xmark',
    primary: { label: 'Reset filters', action: 'reset-filters' },
    noPeriod: { headline: 'No {noun} recorded', reason: '{orgName} has no {noun} recorded yet.' },
  },
  'section-could-not-load': {
    headline: 'This section could not be loaded',
    reason: 'Something went wrong on our side. The rest of the page is unaffected.',
    icon: 'fa-light fa-triangle-exclamation',
    primary: { label: 'Retry', action: 'retry' },
  },
  'section-no-access': {
    headline: 'You do not have access to this company',
    reason: "Access is granted by the company's own Company Lens administrators. Contact them to request access.",
    icon: 'fa-light fa-lock',
    primary: { label: 'How access to a company is granted', href: LINKS_CONFIG.DOCS.COMPANY_LENS_ACCESS },
  },
  'section-could-not-verify': {
    headline: 'Access could not be verified',
    reason: 'We could not confirm your access to this company right now. This is a temporary problem — nothing has changed about your permissions.',
    icon: 'fa-light fa-rotate-right',
    primary: { label: 'Retry', action: 'retry' },
  },
  'roll-up-unavailable': {
    headline: 'This page is not available for a roll-up yet',
    reason: "This page doesn't combine your companies yet. Open Memberships for the combined view, or pick a single company in the selector to see this page.",
    icon: 'fa-light fa-layer-group',
    // The legacy form names no company; the page passes the roll-up's own address as `primaryRoute`.
    primary: { label: 'Go to Memberships', route: ['/company', ORG_LENS_ROLL_UP_HOME_PAGE] },
  },
  // A Company Lens section a CDP company cannot offer (greyed in the navigation).
  'off-by-design': {
    headline: 'Not available for non-member companies',
    reason: 'This section covers companies with a company account. Non-member companies are seen only in open source activity, so it does not apply to them.',
    icon: 'fa-light fa-ban',
  },
  // A Company Lens page a CDP company opens whose data exists only for a company account (EasyCLA, ROI Metrics).
  // It never reads as "none": the company may hold some under an account it is not linked to.
  'no-company-account': {
    headline: 'Not available: no linked company account',
    reason: '{noun} come from a company account, and this company has no linked company account, so this page cannot show any for it.',
    icon: 'fa-light fa-link-slash',
  },
  // An addressable CDP company below the search rule. No counts, by design.
  'low-activity-none': {
    headline: 'No activity in the last 2 years — last active {lastActive}',
    reason: 'This company has no counted open source activity in the last 2 years, so there is nothing to show.',
    icon: 'fa-light fa-chart-line-down',
  },
  'low-activity-not-enough': {
    headline: 'Not enough activity to show — last active {lastActive}',
    reason: 'This company has too little open source activity in the last 2 years to show its figures.',
    icon: 'fa-light fa-chart-line-down',
  },
  // Never names the requested id or any company: it reads the same for an unknown, a
  // malformed and a hidden address.
  'no-company': {
    headline: 'No company at this address',
    reason: 'This link does not open a company. Search for a company in the switcher above.',
    icon: 'fa-light fa-building-circle-xmark',
    primary: { label: 'Go to Company Lens', route: ['/company', 'overview'] },
  },
};

/** Headline of the switcher notice shown when the caller's list is a lower bound (FR-010). */
export const ORG_LENS_LIST_INCOMPLETE_NOTICE = 'Some of your companies may be missing from this list. Retry to reload.';

/** Labels of the switcher notice's Retry control: idle, and while the shared Retry is in flight (FR-010). */
export const ORG_LENS_LIST_INCOMPLETE_RETRY_LABEL = 'Retry';
export const ORG_LENS_LIST_INCOMPLETE_RETRYING_LABEL = 'Retrying…';

/**
 * Refusal codes the Company Lens read gate answers when it could not check access (503) — a section that
 * receives one renders `section-could-not-verify`, never the no-access wording (FR-015).
 */
export const ORG_LENS_UNVERIFIABLE_ACCESS_CODES: ReadonlySet<string> = new Set(['ROLE_GRANTS_UNAVAILABLE', 'ACCESS_CHECK_UNAVAILABLE']);

/**
 * Severity order (lowest number wins) for reducing a section carousel's per-pipeline outcomes to one
 * overall outcome: a gate-level `denied`/`unverifiable` always outranks a single failed pipeline.
 */
export const ORG_LENS_OUTCOME_SEVERITY: Record<OrgLensSectionErrorOutcome, number> = { denied: 0, unverifiable: 1, failed: 2, records: 3 };
