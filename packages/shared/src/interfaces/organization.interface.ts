// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Organization suggestion from search results
 * @description Individual organization entry returned from typeahead search
 */
export interface OrganizationSuggestion {
  /** Organization display name */
  name: string;
  /** Organization domain name */
  domain: string;
  /** Organization logo URL */
  logo?: string;
  /** CDP organization ID, present only for suggestions sourced from CDP: an exact name or domain match, or (with
   *  `cdp_partial=true`) a partial-name match, which carries an empty `domain`.
   *  When set, the org is already resolved — selecting it can skip POST /organizations/resolve. */
  id?: string;
  /** True only for a warehouse partial-name hit; the picker remembers it only for opted-in searches. */
  cdpPartial?: boolean;
}

/**
 * Options of the company search (`GET /api/organizations/search`)
 * @description Opt-ins a caller sends with its search term; every option defaults off
 */
export interface OrganizationSearchOptions {
  /** Also list CDP companies matched on part of their name (`cdp_partial=true`). Rows carry a CDP id and no domain. */
  includeCdpPartial?: boolean;
}

/**
 * Response containing organization suggestions
 * @description API response format for organization typeahead search
 */
export interface OrganizationSuggestionsResponse {
  /** Array of organization suggestions */
  suggestions: OrganizationSuggestion[];
}

/**
 * Organization record from the CDP (Community Data Platform)
 * @description Raw shape returned by the CDP API when finding or creating an organization
 */
export interface CdpOrganization {
  /** CDP internal organization ID (not a Salesforce SFID — never forward to v1 Project Service) */
  id: string;
  /** Organization display name */
  name: string;
  /** Organization logo URL */
  logo: string;
  /** Primary organization domain (e.g. "google.com"), when known to CDP */
  domain?: string;
}

/**
 * Response from the BFF POST /api/organizations/resolve endpoint
 */
export interface OrganizationResolveResponse {
  /**
   * Raw CDP org ID. Work-experience consumers may store this; committee-service
   * consumers must NOT forward it — buildCommitteeOrganizationPayload strips it to null.
   */
  id: string | null;
  /** Organization display name (may differ from what the user searched) */
  name: string;
  /** Organization logo URL */
  logo: string;
}

/**
 * Result of resolving an organization through CDP
 * @description Enriched form of OrganizationResolveResponse with name-change metadata
 */
export interface OrganizationResolveResult {
  /**
   * Raw CDP org ID (sourced from OrganizationResolveResponse.id). Do not forward to
   * committee-service — buildCommitteeOrganizationPayload strips it to null.
   */
  id: string | null;
  /** CDP display name (may differ from what the user searched) */
  name: string;
  /** Organization logo URL */
  logo: string;
  /** The name the user originally searched/selected */
  originalName: string;
  /** Whether the CDP display name differs from the original search name */
  nameChanged: boolean;
}

/**
 * Request body for creating an organization in CDP
 */
export interface CdpOrganizationCreateRequest {
  /** Organization name */
  name: string;
  /** Organization domain */
  domain: string;
  /** Source system that created this record */
  source: string;
  /** Organization logo URL */
  logo?: string;
}
