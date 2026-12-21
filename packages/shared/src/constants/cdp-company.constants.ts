// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Company Lens — CDP companies (lfx-self-serve#2092): companies seen in crowd.dev activity that have no
 * company account. Their pages are read only by the CDP audience, LF staff; the audience itself is decided server-side
 * and never reaches the browser.
 */

import type { CdpCompanySection } from '../interfaces/cdp-company.interface';
import { ORG_LENS_URL_ROOT } from './org-lens-url.constants';

/**
 * First URL segment of a CDP company page (`/company/{CDP id}/{page}`). It is the Company Lens root since the
 * `/org` → `/company` rename (#5064): a CDP id and a company segment are told apart by format, so `isOrgSlugSegment`
 * rejects the CDP id format and the CDP route only matches it.
 */
export const CDP_COMPANY_ROUTE_PREFIX = ORG_LENS_URL_ROOT;

/** A CDP id: the crowd.dev organization id as stored, a lowercase UUID. */
export const CDP_COMPANY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The CDP id shape in any letter case — what an organization slug may never be, since slugs are matched after lowercasing. */
export const CDP_COMPANY_ID_RESERVED_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valkey namespace of every CDP cache entry (`cdp-company:v1:<cdp id>:<section>`, `cdp-company:v1:search:<digest>` for the
 * LF-staff search, `cdp-company:v1:typeahead:<digest>` for the all-users work-history typeahead).
 */
export const CDP_COMPANY_CACHE_NAMESPACE = 'cdp-company:v1';

/** Server deadline of one CDP search read, tuned from measurement. */
export const CDP_COMPANY_SEARCH_DEADLINE_MS = 1000;

/** How long one search term's rows stay cached. */
export const CDP_COMPANY_SEARCH_CACHE_TTL_SECONDS = 15 * 60;

/** Debounce of the org selector's CDP search request (at least 300 ms). */
export const CDP_COMPANY_SEARCH_DEBOUNCE_MS = 300;

/** Oldest CDP search list build that may be served, checked on every answer, cache hits included. */
export const CDP_COMPANY_SEARCH_MAX_LIST_AGE_MS = 48 * 60 * 60 * 1000;

/** Most CDP rows one search returns. */
export const CDP_COMPANY_SEARCH_MAX_ROWS = 20;

/**
 * Longest search term the CDP search accepts (no company name needs more). `GET /api/companies/search` refuses a longer
 * one with 400; the work-history typeahead (`CdpCompanySearchService.searchTypeahead`) answers a longer normalized term
 * with no rows and no read.
 */
export const CDP_COMPANY_SEARCH_MAX_CHARS = 100;

/**
 * Most CDP rows one work-history typeahead read returns (`CdpCompanySearchService.searchTypeahead`): kept below the
 * staff search's cap so CDP rows don't push the Clearbit suggestions far down the company search list.
 */
export const CDP_COMPANY_TYPEAHEAD_MAX_ROWS = 8;

/**
 * Opt-in query flag of `GET /api/organizations/search`: `cdp_partial=true` adds CDP companies matched on part of their
 * name. Only the work-history dialogs send it; every other caller keeps the exact-match-only answer.
 */
export const ORG_SEARCH_CDP_PARTIAL_PARAM = 'cdp_partial';

/**
 * Per-user budget for the warehouse-backed opt-in, per pod. Over budget, the search still answers, without the CDP
 * partial matches (`orgSearchCdpPartialRateLimiter` marks the request; the controller drops the opt-in).
 */
export const ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_MAX = 60;

/** `res.locals` flag `orgSearchCdpPartialRateLimiter` sets on an over-budget opted-in search. */
export const ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY = 'orgSearchCdpPartialRateLimited';

/**
 * Pages a CDP company can offer, in navigation order. Every page but `profile` is the Company Lens page an account gets;
 * `profile` is the one counts-only section.
 */
export const CDP_COMPANY_SECTION_KEYS = ['overview', 'projects', 'people', 'contributions', 'profile', 'events', 'training', 'meetings', 'groups'] as const;

/** The sections a listed CDP company's page carries: every CDP section, all on. */
export const CDP_COMPANY_PAGE_SECTIONS: CdpCompanySection[] = CDP_COMPANY_SECTION_KEYS.map((key) => ({ key, state: 'on' }));

/**
 * The sections `GET /api/companies/:cdpId/sections/:section` serves: every page but the Company Lens pages an account
 * gets, which read the account endpoints with the CDP id (`/api/orgs/{CDP id}/lens/*`, `/api/analytics/org-*`).
 */
export const CDP_COMPANY_DATA_SECTION_KEYS = ['profile'] as const;

/** Refusal codes of the CDP company BFF. */
export const CDP_COMPANY_ERROR_CODES = {
  NOT_FOUND: 'NOT_FOUND',
  ROLE_GRANTS_UNAVAILABLE: 'ROLE_GRANTS_UNAVAILABLE',
  SECTION_COULD_NOT_VERIFY: 'SECTION_COULD_NOT_VERIFY',
  SECTION_COULD_NOT_LOAD: 'SECTION_COULD_NOT_LOAD',
  /** The company is one the warehouse never credits engagement records to, so its Meetings and Groups counts do not exist (not even as zero). */
  SECTION_NOT_MEASURED: 'SECTION_NOT_MEASURED',
} as const;

/** What the Meetings and Groups pages of a CDP company say about the engagement figures that exist for it. */
export const CDP_COMPANY_ENGAGEMENT_ESTIMATE_NOTE =
  "These figures are estimates: community activity records are credited to this company from its people's affiliations, not from company-verified data.";

/** Shown in place of a Meetings or Groups page for a company the warehouse never credits engagement records to. */
export const CDP_COMPANY_ENGAGEMENT_NOT_MEASURED_REASON =
  'Meetings and groups are not measured for this company: no records are credited to it, so there is no count to show, not even zero.';

/** The reason every Company Lens section a CDP company cannot offer shows, greyed, in the navigation. */
export const CDP_COMPANY_OFF_BY_DESIGN_REASON = 'Not available for non-member companies';

/** Tag on a CDP row in the org selector. */
export const CDP_COMPANY_SEARCH_TAG = 'Non-member';

/** Note in place of the org selector's CDP group when the CDP search missed its deadline, failed, or its list is too old. */
export const CDP_COMPANY_SEARCH_UNAVAILABLE_MESSAGE = 'Non-member search unavailable';

/** The org selector's empty B2B list while a CDP group shows below it, scoped so it never contradicts CDP rows. */
export const CDP_COMPANY_SEARCH_NO_ACCOUNT_MATCH_MESSAGE = 'No companies with a company account found';

/** `res.locals` key under which the CDP key resolver stores the CDP company an Overview or Projects read is for (`CdpOverviewCompany`). */
export const CDP_OVERVIEW_COMPANY_LOCALS_KEY = 'cdpOverviewCompany';

/** `res.locals` key under which a CDP page or section handler records its `cdp_company_view` outcome before responding. */
export const CDP_VIEW_OUTCOME_LOCALS_KEY = 'cdpViewOutcome';

/**
 * HKDF info label of the key behind the `cdp_company_view` event's `viewer` pseudonym: derived from
 * `PCC_AUTH0_SECRET` under its own label, never the raw secret and never another feature's key.
 */
export const CDP_COMPANY_VIEW_VIEWER_HKDF_INFO = 'lfx-one:cdp-company-view:v1';
