// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEMBER_IMPORT_NAME_MAX_LENGTH,
  MEMBER_NAME_LOOKUP_ACCOUNT_BUDGET_MS,
  MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY,
  MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE,
  MEMBER_NAME_LOOKUP_QUERY_BUDGET_MS,
  MEMBER_NAME_LOOKUP_QUERY_MAX_PAGES,
  QUERY_SERVICE_MAX_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import { CommitteeMemberNameLookupResult, MemberNamePair, MemberNameRecord, QueryServiceResponse } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Names for a pasted email list (#7154), from sources that already exist: names recorded on group members and meeting
 * registrants the caller can read (query-service applies FGA to the caller's own token, never an application token),
 * then the LF account for the addresses still without one.
 *
 * Nothing here may log an address or a name. Upstream errors carry the query URL, so they are counted and dropped, never
 * passed to the logger. The caller must have been authorized before `lookupNames` runs.
 */
export class CommitteeMemberNameLookupService {
  private readonly microserviceProxy = new MicroserviceProxyService();
  private readonly committeeService = new CommitteeService();

  public async lookupNames(req: Request, emails: string[]): Promise<CommitteeMemberNameLookupResult[]> {
    // Lowercased address → every spelling asked for, since the indexed `email:` tag is case-sensitive.
    const requested = new Map<string, Set<string>>();
    for (const email of emails) {
      const key = email.toLowerCase();
      requested.set(key, (requested.get(key) ?? new Set([key])).add(email));
    }

    const results: CommitteeMemberNameLookupResult[] = [];
    let failedQueries = 0;
    const missing = (): string[] => {
      const found = new Set(results.map((result) => result.email));
      return [...requested.keys()].filter((email) => !found.has(email));
    };

    const deadlineAt = Date.now() + MEMBER_NAME_LOOKUP_QUERY_BUDGET_MS;
    // A failed search (an outage, or the budget running out) ends the record pass; the account lookups still run.
    for (const type of ['committee_member', 'v1_meeting_registrant'] as const) {
      const pending = missing();
      for (let start = 0; failedQueries === 0 && start < pending.length; start += MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE) {
        const batch = pending.slice(start, start + MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE);
        const spellings = batch.flatMap((email) => [...(requested.get(email) ?? [])]);
        const query =
          type === 'committee_member'
            ? { type, tags: spellings.map((email) => `email:${email}`) }
            : { type, parent: '', filters_or: [...spellings.map((email) => `email:${email}`), ...batch.map((email) => `case_insensitive_email:${email}`)] };
        const { records, failed } = await this.queryRecords(req, query, deadlineAt);
        if (failed) failedQueries++;
        results.push(...this.pickRecordNames(records, new Set(batch)));
      }
    }

    const fromRecords = results.length;
    const account = await this.lookupAccounts(req, missing());
    results.push(...account.results);

    logger.debug(req, 'lookup_committee_member_names', 'Resolved names for a pasted member list', {
      requested: requested.size,
      from_records: fromRecords,
      from_accounts: account.results.length,
      failed_queries: failedQueries,
      failed_account_lookups: account.failed,
      skipped_account_lookups: account.skipped,
    });

    return results;
  }

  /** The matching records read, and whether the search failed; a partial read is still used. */
  private async queryRecords(req: Request, query: Record<string, unknown>, deadlineAt: number): Promise<{ records: MemberNameRecord[]; failed: boolean }> {
    const records: MemberNameRecord[] = [];
    let pageToken: string | undefined;
    try {
      for (let page = 0; page < MEMBER_NAME_LOOKUP_QUERY_MAX_PAGES; page++) {
        const response = await this.microserviceProxy.proxyRequest<QueryServiceResponse<MemberNameRecord>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          { ...query, page_size: QUERY_SERVICE_MAX_PAGE_SIZE, ...(pageToken && { page_token: pageToken }) },
          undefined,
          undefined,
          { deadlineAt }
        );
        records.push(...response.resources.map((resource) => resource.data));
        pageToken = response.page_token;
        if (!pageToken) break;
      }
    } catch {
      return { records, failed: true };
    }
    return { records, failed: false };
  }

  /** One result per requested address, from the most recently updated record that has both names. */
  private pickRecordNames(records: MemberNameRecord[], wanted: ReadonlySet<string>): CommitteeMemberNameLookupResult[] {
    const best = new Map<string, MemberNamePair & { updatedAt: number }>();
    for (const record of records) {
      const email = record.email?.trim().toLowerCase() ?? '';
      const names = this.usableNames(record.first_name, record.last_name);
      if (!wanted.has(email) || !names) continue;
      // Compared as times: as strings, `12:00:00.12Z` sorts after the later `12:00:00.123Z`. A record without a time is the oldest.
      const updatedAt = Date.parse(record.updated_at ?? record.modified_at ?? '') || 0;
      const current = best.get(email);
      if (!current || updatedAt > current.updatedAt) {
        best.set(email, { ...names, updatedAt });
      }
    }
    return [...best].map(([email, names]) => ({ email, first_name: names.first_name, last_name: names.last_name, source: 'existing_record' }));
  }

  /**
   * LF account names for the addresses no record named. Each address costs directory and Auth0 calls, so a few run at a time,
   * none starts after the time budget, and a run of failures stops the rest.
   */
  private async lookupAccounts(req: Request, emails: string[]): Promise<{ results: CommitteeMemberNameLookupResult[]; failed: number; skipped: number }> {
    const results: CommitteeMemberNameLookupResult[] = [];
    const deadline = Date.now() + MEMBER_NAME_LOOKUP_ACCOUNT_BUDGET_MS;
    let next = 0;
    let failed = 0;
    let consecutiveFailures = 0;

    const worker = async (): Promise<void> => {
      while (next < emails.length && Date.now() < deadline && consecutiveFailures < MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY) {
        const email = emails[next++];
        try {
          const account = await this.committeeService.lookupMemberAccountByEmail(req, email, { quiet: true });
          consecutiveFailures = 0;
          const names = this.usableNames(account?.first_name, account?.last_name);
          if (names) {
            results.push({ email, ...names, source: 'account' });
          }
        } catch {
          failed++;
          consecutiveFailures++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY, emails.length) }, worker));

    return { results, failed, skipped: emails.length - next };
  }

  /** Both names, trimmed and within the upstream length, or null. A value holding an address is not a name. */
  private usableNames(first: string | null | undefined, last: string | null | undefined): MemberNamePair | null {
    const usable = (value: string): boolean => !!value && [...value].length <= MEMBER_IMPORT_NAME_MAX_LENGTH && !value.includes('@');
    const firstName = first?.trim() ?? '';
    const lastName = last?.trim() ?? '';
    return usable(firstName) && usable(lastName) ? { first_name: firstName, last_name: lastName } : null;
  }
}
