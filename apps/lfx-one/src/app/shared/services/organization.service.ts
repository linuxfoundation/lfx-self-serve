// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { OrganizationResolveResponse, OrganizationSearchOptions, OrganizationSuggestion, OrganizationSuggestionsResponse } from '@lfx-one/shared';
import { ORG_SEARCH_CDP_PARTIAL_PARAM, ORG_SEARCH_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { matchesOrgQuery, mergeOrgSuggestions, normalizeOrgKey } from '@lfx-one/shared/utils';
import { catchError, map, Observable, of, timeout } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class OrganizationService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/organizations';

  /**
   * Organizations the user has created or selected during this browser session.
   * The upstream typeahead is served from a third-party company database that
   * never contains user-invented orgs, so without this a freshly created org
   * (e.g. an inline "create" in the meetings guest flow) would vanish from
   * search and force re-creation for every subsequent guest. Root-provided, so
   * the list persists across every modal and form for the whole session.
   */
  private readonly sessionOrgs: OrganizationSuggestion[] = [];
  private readonly sessionCdpPartialOrgs: OrganizationSuggestion[] = [];

  /** Cap the session list so a long editing session can't grow it without bound. Most-recent-first, so older entries drop off. */
  private readonly maxSessionOrgs = 25;

  /**
   * Search for organizations by name
   * @param searchTerm - The search term to look for
   * @param options - Opt-ins; `includeCdpPartial` (forms that store the CDP id) sends `cdp_partial=true` so CDP
   *   companies matched on part of their name are listed too. Without it the request carries `query` alone.
   * @returns Observable of organization suggestions
   */
  public searchOrganizations(searchTerm: string, options: OrganizationSearchOptions = {}): Observable<OrganizationSuggestion[]> {
    const trimmed = searchTerm?.trim() || '';
    if (trimmed.length < 2) {
      return of([]);
    }

    const sessionOrgs = options.includeCdpPartial ? [...this.sessionOrgs, ...this.sessionCdpPartialOrgs] : this.sessionOrgs;
    const localMatches = sessionOrgs.filter((org) => matchesOrgQuery(org, trimmed));

    return this.http
      .get<OrganizationSuggestionsResponse>(`${this.baseUrl}/search`, {
        params: { query: trimmed, ...(options.includeCdpPartial ? { [ORG_SEARCH_CDP_PARTIAL_PARAM]: 'true' } : {}) },
      })
      .pipe(
        map((response) => mergeOrgSuggestions(localMatches, response.suggestions || [], options.includeCdpPartial)),
        // PrimeNG's autocomplete only clears its own internal loading spinner when
        // [suggestions] is reassigned, so an upstream hang anywhere in the request
        // path would otherwise spin forever with no recovery.
        timeout(ORG_SEARCH_TIMEOUT_MS),
        // Even if the upstream call fails, surface the session's remembered orgs
        // so a just-created org stays selectable. Run them through the same merge
        // so the collapse/dedupe applies on the error path too.
        catchError((error) => {
          console.error('Error searching organizations:', error);
          return of(mergeOrgSuggestions(localMatches, [], options.includeCdpPartial));
        })
      );
  }

  /**
   * Remember an organization the user created or selected so it stays selectable
   * for the rest of the session. Partial CDP picks are kept separately by CDP ID
   * so non-opted-in searches still surface only the ordinary remembered picks.
   */
  public registerSessionOrg(org: OrganizationSuggestion): void {
    if (!org.name?.trim()) {
      return;
    }

    const remembered = org.cdpPartial ? this.sessionCdpPartialOrgs : this.sessionOrgs;
    const keyFor = (suggestion: OrganizationSuggestion) => (org.cdpPartial && suggestion.id ? suggestion.id : normalizeOrgKey(suggestion));
    const key = keyFor(org);
    const existingIndex = remembered.findIndex((existing) => keyFor(existing) === key);
    if (existingIndex !== -1) {
      remembered.splice(existingIndex, 1);
    }
    remembered.unshift(org);
    if (remembered.length > this.maxSessionOrgs) {
      remembered.length = this.maxSessionOrgs;
    }
  }

  /**
   * Resolve (find or create) an organization in CDP
   * @param name - Organization name
   * @param domain - Organization domain
   * @returns Observable of the resolved CDP organization
   */
  public resolveOrganization(name: string, domain: string, logo?: string): Observable<OrganizationResolveResponse> {
    // Drop empty-string logos — they're not meaningful URLs
    return this.http.post<OrganizationResolveResponse>(`${this.baseUrl}/resolve`, { name, domain, ...(logo ? { logo } : {}) });
  }
}
