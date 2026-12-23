// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CDP_COMPANY_ID_PATTERN,
  CDP_COMPANY_SEARCH_CACHE_TTL_SECONDS,
  CDP_COMPANY_SEARCH_DEADLINE_MS,
  CDP_COMPANY_SEARCH_MAX_LIST_AGE_MS,
  CDP_COMPANY_SEARCH_MAX_CHARS,
  CDP_COMPANY_SEARCH_MAX_ROWS,
  CDP_COMPANY_TYPEAHEAD_MAX_ROWS,
} from '@lfx-one/shared/constants';
import type { CdpCompanyItem, CdpCompanySearchCacheEntry, CdpCompanySearchResponse, CdpCompanySearchRow } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { toIsoTimestamp } from '../helpers/date-format.helper';
import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { escapeSqlLikePattern } from '../helpers/validation.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { buildCdpCompanySearchCacheKey, buildCdpCompanyTypeaheadCacheKey, valkeyService } from './valkey.service';

const SEARCH_TABLE = 'CDP_COMPANY_SEARCH';
const ACCOUNT_CONTEXT_TABLE = 'ORG_LENS_ACCOUNT_CONTEXT';

const SEARCH_OPERATION = 'search_cdp_companies';
const TYPEAHEAD_OPERATION = 'search_cdp_companies_typeahead';

/**
 * CDP company search, with two entry points:
 * - `search`: the LF-staff Company Lens selector. One read of `CDP_COMPANY_SEARCH` per uncached term, behind the CDP
 *   audience check (the route runs `requireCdpAudience` first, so nothing here is read or filled for an outsider).
 * - `searchTypeahead`: the work-history company search, for every signed-in user. A partial-name match over the
 *   non-small-group CDP companies plus the B2B-linked ones, by CDP id, name and logo only (see `readTypeahead`).
 *
 * Both:
 * - Bounded by a 1-second deadline that does not count toward the shared circuit breaker (`expectTimeout`); every
 *   other service-health error counts (see `isStatementFaultError`), and an open breaker fails the search fast.
 * - A missed deadline, an error, or a list built more than 48 hours ago answers no rows and `unavailable: true`,
 *   with a warning naming the reason. B2B search is a separate request and is never affected.
 * - Rows are cached per normalized term for 15 minutes with the list's build time; the 48-hour limit is checked on
 *   every answer, cache hits included, so a cached entry is refused once its build passes 48 hours. An `unavailable`
 *   answer is never cached. With Valkey off every search reads the warehouse.
 */
export class CdpCompanySearchService {
  private readonly snowflakeService = SnowflakeService.getInstance();

  public async search(req: Request, term: string): Promise<CdpCompanySearchResponse> {
    const normalized = normalizeTerm(term);
    const cacheKey = buildCdpCompanySearchCacheKey(normalized);

    const cached = await valkeyService.getJson<CdpCompanySearchCacheEntry>(cacheKey, isSearchCacheEntry);
    if (cached) {
      return this.answer(req, cached, 'cache');
    }

    let entry: CdpCompanySearchCacheEntry;
    try {
      entry = await this.read(normalized);
    } catch (error) {
      logger.warning(req, SEARCH_OPERATION, 'CDP search unavailable', { reason: unavailableReason(error), term_length: normalized.length, err: error });
      return { items: [], unavailable: true };
    }

    const answer = this.answer(req, entry, 'warehouse');
    if (!answer.unavailable) {
      await valkeyService.setJson(cacheKey, entry, CDP_COMPANY_SEARCH_CACHE_TTL_SECONDS);
    }
    return answer;
  }

  /**
   * Work-history company search: CDP companies whose name contains the term, for any signed-in user, under their CDP
   * name and id so a pick saves against that company with no find-or-create call.
   *
   * - Punctuation-insensitive: `.` and `,` are dropped from both the term and the name, so "Acme, Inc." matches
   *   "Acme Inc".
   * - A term longer than `CDP_COMPANY_SEARCH_MAX_CHARS`, or one with nothing left once normalized, answers no rows
   *   without a read.
   * - Same deadline, 48-hour list check, unavailable answer and caching as `search`, under its own cache key and the
   *   `search_cdp_companies_typeahead` warning. The caller treats `unavailable` as "no CDP rows".
   */
  public async searchTypeahead(req: Request, term: string): Promise<CdpCompanySearchResponse> {
    const normalized = normalizeTypeaheadTerm(term);
    if (!normalized || normalized.length > CDP_COMPANY_SEARCH_MAX_CHARS) {
      return { items: [] };
    }
    const cacheKey = buildCdpCompanyTypeaheadCacheKey(normalized);

    const cached = await valkeyService.getJson<CdpCompanySearchCacheEntry>(cacheKey, isSearchCacheEntry);
    if (cached) {
      return this.answer(req, cached, 'cache', TYPEAHEAD_OPERATION);
    }

    let entry: CdpCompanySearchCacheEntry;
    try {
      entry = await this.readTypeahead(normalized);
    } catch (error) {
      logger.warning(req, TYPEAHEAD_OPERATION, 'CDP typeahead unavailable', { reason: unavailableReason(error), term_length: normalized.length, err: error });
      return { items: [], unavailable: true };
    }

    const answer = this.answer(req, entry, 'warehouse', TYPEAHEAD_OPERATION);
    if (!answer.unavailable) {
      await valkeyService.setJson(cacheKey, entry, CDP_COMPANY_SEARCH_CACHE_TTL_SECONDS);
    }
    return answer;
  }

  /** The list-age check every answer passes, cached or not: no build time, or one older than 48 hours, is refused. */
  private answer(
    req: Request,
    entry: CdpCompanySearchCacheEntry,
    source: 'cache' | 'warehouse',
    operation: string = SEARCH_OPERATION
  ): CdpCompanySearchResponse {
    const builtAt = entry.builtAt ? Date.parse(entry.builtAt) : Number.NaN;
    if (Number.isNaN(builtAt)) {
      logger.warning(req, operation, 'CDP search unavailable', { reason: 'no_build_time', source });
      return { items: [], unavailable: true };
    }
    const ageMs = Date.now() - builtAt;
    if (ageMs > CDP_COMPANY_SEARCH_MAX_LIST_AGE_MS) {
      logger.warning(req, operation, 'CDP search unavailable', { reason: 'stale_list', source, list_age_hours: Math.floor(ageMs / 3_600_000) });
      return { items: [], unavailable: true };
    }
    return { items: entry.items };
  }

  /**
   * One statement: the list's build metadata — a single row from the whole table, so a term that matches nothing is
   * still age-checked and a fresh list with no match is told apart from an empty or stale one — left-joined to at
   * most 20 matches: names starting with the term first, then name, then id. Every listed company matches, a small group
   * included: the audience is LF staff only. No counts, domains, people or project
   * columns are selected for a company. An empty table yields no build time and so answers unavailable.
   */
  private async read(normalized: string): Promise<CdpCompanySearchCacheEntry> {
    const table = `${resolveLfxOnePlatinumSchema()}.${SEARCH_TABLE}`;
    const escaped = escapeSqlLikePattern(normalized);
    const sql = `
      WITH list AS (
        SELECT MAX(built_at) AS list_built_at FROM ${table}
      ),
      matches AS (
        SELECT
          cdp_id,
          name,
          logo_url,
          CASE WHEN name ILIKE ? ESCAPE '!' THEN 0 ELSE 1 END AS prefix_rank
        FROM ${table}
        WHERE name ILIKE ? ESCAPE '!'
        ORDER BY prefix_rank, LOWER(name), cdp_id
        LIMIT ${CDP_COMPANY_SEARCH_MAX_ROWS}
      )
      SELECT list.list_built_at AS built_at, matches.cdp_id, matches.name, matches.logo_url
      FROM list
      LEFT JOIN matches ON TRUE
      ORDER BY matches.prefix_rank, LOWER(matches.name), matches.cdp_id
    `;

    const result = await this.snowflakeService.execute<CdpCompanySearchRow>(sql, [`${escaped}%`, `%${escaped}%`], {
      timeout: CDP_COMPANY_SEARCH_DEADLINE_MS,
      expectTimeout: true,
      expectMissingObject: SEARCH_TABLE,
    });

    return toCacheEntry(result.rows);
  }

  /**
   * One statement for the work-history typeahead, shaped like `read` (the list's build metadata left-joined to the
   * matches) over two sources:
   * - `CDP_COMPANY_SEARCH` without its small groups (`IS_STAFF_ONLY`, one contributor): those stay LF-staff only.
   * - `ORG_LENS_ACCOUNT_CONTEXT` rows with a crowd.dev id: the B2B-linked companies, which the search list leaves out.
   *   Only the crowd.dev id, name and logo are selected — never an account, membership or tier column.
   *
   * Names are compared with `.` and `,` dropped and whitespace collapsed, as the term is. Keep the best-ranked
   * name per CDP id (several accounts can share one crowd.dev org): prefix matches first, then name. Limit the
   * ranked companies to `CDP_COMPANY_TYPEAHEAD_MAX_ROWS`. The term is a bound, `!`-escaped LIKE pattern.
   */
  private async readTypeahead(normalized: string): Promise<CdpCompanySearchCacheEntry> {
    const schema = resolveLfxOnePlatinumSchema();
    const searchTable = `${schema}.${SEARCH_TABLE}`;
    const accountTable = `${schema}.${ACCOUNT_CONTEXT_TABLE}`;
    const escaped = escapeSqlLikePattern(normalized);
    const sql = `
      WITH list AS (
        SELECT MAX(built_at) AS list_built_at FROM ${searchTable}
      ),
      candidates AS (
        SELECT cdp_id, name, logo_url
        FROM ${searchTable}
        WHERE NOT is_staff_only
          AND ${comparableName('name')} ILIKE ? ESCAPE '!'
        UNION ALL
        SELECT cdev_org_id AS cdp_id, cdev_org_name AS name, cdev_org_logo AS logo_url
        FROM ${accountTable}
        WHERE cdev_org_id IS NOT NULL
          AND ${comparableName('cdev_org_name')} ILIKE ? ESCAPE '!'
      ),
      ranked AS (
        SELECT
          cdp_id,
          name,
          logo_url,
          CASE WHEN ${comparableName('name')} ILIKE ? ESCAPE '!' THEN 0 ELSE 1 END AS prefix_rank
        FROM candidates
      ),
      matches AS (
        SELECT cdp_id, name, logo_url, prefix_rank
        FROM ranked
        QUALIFY ROW_NUMBER() OVER (PARTITION BY LOWER(cdp_id) ORDER BY prefix_rank, LOWER(name), name) = 1
        ORDER BY prefix_rank, LOWER(name), cdp_id
        LIMIT ${CDP_COMPANY_TYPEAHEAD_MAX_ROWS}
      )
      SELECT list.list_built_at AS built_at, matches.cdp_id, matches.name, matches.logo_url
      FROM list
      LEFT JOIN matches ON TRUE
      ORDER BY matches.prefix_rank, LOWER(matches.name), matches.cdp_id
    `;

    const result = await this.snowflakeService.execute<CdpCompanySearchRow>(sql, [`%${escaped}%`, `%${escaped}%`, `${escaped}%`], {
      timeout: CDP_COMPANY_SEARCH_DEADLINE_MS,
      expectTimeout: true,
      expectMissingObject: [SEARCH_TABLE, ACCOUNT_CONTEXT_TABLE],
    });

    return toCacheEntry(result.rows);
  }
}

/**
 * Rows to a cache entry. An ungrouped MAX always yields the one metadata row; on an empty table its BUILT_AT is NULL,
 * so `builtAt` stays null and the answer is unavailable — never a cached empty result. Rows without a valid CDP id or a
 * name (the metadata row of a term with no match) are dropped.
 */
function toCacheEntry(rows: CdpCompanySearchRow[]): CdpCompanySearchCacheEntry {
  const builtAt = toIsoTimestamp(rows[0]?.BUILT_AT ?? null);
  const items: CdpCompanyItem[] = [];
  for (const row of rows) {
    const cdpId = row.CDP_ID?.trim().toLowerCase();
    const name = row.NAME?.trim();
    if (!cdpId || !CDP_COMPANY_ID_PATTERN.test(cdpId) || !name) continue;
    items.push({ cdpId, name, ...(row.LOGO_URL ? { logoUrl: row.LOGO_URL } : {}) });
  }
  return { items, builtAt };
}

/** A name as the typeahead compares it: `.` and `,` dropped, whitespace runs collapsed to one space, trimmed. */
function comparableName(column: string): string {
  return `TRIM(REGEXP_REPLACE(TRANSLATE(${column}, '.,', ''), '\\\\s+', ' '))`;
}

/** Case- and whitespace-insensitive: one cache entry per term however it was typed. */
function normalizeTerm(term: string): string {
  return term.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The typeahead's term: as `normalizeTerm`, with `.` and `,` dropped first, so "Acme, Inc." and "acme inc" share one entry. */
function normalizeTypeaheadTerm(term: string): string {
  return normalizeTerm(term.replace(/[.,]/g, ''));
}

/** The reason a failed read is logged with: its own deadline, a missing table, or any other error. */
function unavailableReason(error: unknown): string {
  if (isDeadlineMiss(error)) return 'deadline';
  if (SnowflakeService.isMissingObjectError(error, SEARCH_TABLE) || SnowflakeService.isMissingObjectError(error, ACCOUNT_CONTEXT_TABLE)) return 'missing_table';
  return 'error';
}

/** True when the error is this query missing its own deadline (the service's timer), not any other failure. */
function isDeadlineMiss(error: unknown): boolean {
  return error instanceof Error && /query timed out after \d+ms/.test(error.message);
}

function isSearchCacheEntry(value: unknown): boolean {
  const entry = value as Partial<CdpCompanySearchCacheEntry> | null;
  return (
    !!entry &&
    Array.isArray(entry.items) &&
    (entry.builtAt === null || typeof entry.builtAt === 'string') &&
    entry.items.every((item) => !!item && typeof item.cdpId === 'string' && typeof item.name === 'string')
  );
}
