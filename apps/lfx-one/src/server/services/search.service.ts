// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ApiRequestOptions,
  CommitteeMember,
  MeetingRegistrant,
  QueryServiceResponse,
  UserSearchParams,
  UserSearchResponse,
  UserSearchResult,
} from '@lfx-one/shared/interfaces';
import { dedupeUserSearchResults, isNoCompanyOrganization, matchesUserSearchQuery } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Service for handling search operations across different resource types
 */
export class SearchService {
  private microserviceProxy: MicroserviceProxyService;

  public constructor() {
    this.microserviceProxy = new MicroserviceProxyService();
  }

  /**
   * Searches for users across meeting registrants and committee members
   */
  public async searchUsers(req: Request, params: UserSearchParams, options?: ApiRequestOptions): Promise<UserSearchResponse> {
    const queryParams = {
      ...(params.name ? { name: params.name } : {}),
      ...(params.tags ? { tags: params.tags } : {}),
      // Relevance ordering for a name typeahead — without it upstream sorts `name_asc` and the
      // closest match can land on a later page (see `UserSearchParams.sort`).
      ...(params.sort ? { sort: params.sort } : {}),
      type: params.type,
    };

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant | CommitteeMember>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      queryParams,
      undefined,
      undefined,
      options
    );

    // Transform the resources to UserSearchResult format
    const mapped: UserSearchResult[] = resources.map((resource) => {
      const data = resource.data;

      if (params.type === 'v1_meeting_registrant') {
        const registrant = data as MeetingRegistrant;
        return {
          uid: registrant.uid,
          email: registrant.email,
          first_name: registrant.first_name,
          last_name: registrant.last_name,
          job_title: registrant.job_title,
          organization:
            registrant.org_name && !isNoCompanyOrganization({ name: registrant.org_name })
              ? {
                  name: registrant.org_name,
                  website: null,
                }
              : null,
          committee: null,
          type: 'v1_meeting_registrant',
          username: registrant.username,
        };
      }
      const member = data as CommitteeMember;
      return {
        uid: member.uid,
        email: member.email,
        first_name: member.first_name,
        last_name: member.last_name,
        job_title: member.job_title || null,
        // A person with no company has nothing to prefill or show; never offer the stored marker as a company.
        organization:
          member.organization && !isNoCompanyOrganization(member.organization)
            ? {
                name: member.organization.name,
                website: member.organization.website || null,
              }
            : null,
        // Committee attribution is withheld: this is a people directory, and naming the committee
        // would disclose roster membership the committee's `member_visibility` may hide.
        committee: null,
        type: 'committee_member',
        username: member.username || null,
      };
    });

    // Deduplicate by username (LFID — stable across registrations) or email
    // (fallback) — the upstream query service returns one row per registration
    // or committee membership, so the same person can appear many times. The
    // rule lives in the shared `dedupeUserSearchResults`, which the frontend
    // also applies when it merges two lookups for one query, so there is one
    // definition of "same person".
    // NOTE: r.uid is the per-row record ID (not a user ID), so it cannot be
    // used as a dedup key — two rows for the same person always have different uids.
    // NOTE: searchUsers() issues a single upstream call, so one pass correctly
    // covers the full result set. If this endpoint ever walks multiple pages
    // (page_token), the dedupe must span all pages — otherwise duplicates can
    // reappear at page boundaries.
    // Upstream indexes the committee name in every `committee_member` row's `name_and_aliases`, so a
    // name query can select a committee and return its whole roster. Keep only rows whose own
    // name or username matches the query, so a hidden roster cannot be listed by name. Email is not
    // matched: a committee named after a domain would otherwise pass every member at that domain.
    const matching =
      params.type === 'committee_member' && params.name ? mapped.filter((result) => matchesUserSearchQuery(result, params.name as string)) : mapped;
    const results = dedupeUserSearchResults(matching);

    return {
      results,
      total: results.length,
    };
  }
}
