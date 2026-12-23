// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { VALKEY_CACHE } from '@lfx-one/shared/constants';
import type { ContributionsScopeGroup, OrgLensOrgScope, OrgLensOrgScopeRow, OrgPeopleSource, OrgScopeFilter } from '@lfx-one/shared/interfaces';
import { effectiveOrgScope } from '@lfx-one/shared/utils';
import { createHash } from 'crypto';

import type { SnowflakeService } from '../services/snowflake.service';
import { withOrgCache } from '../services/valkey.service';

/**
 * The account's organization scope, from its `ORG_LENS_ACCOUNT_CONTEXT` row: its LFX Insights organization (the page
 * org, with lf-dbt's override seed; `CDEV_ORG_ID` / `CDEV_ORG_NAME`) and how many organizations have code activity on
 * it. An account with no row, or whose row does not flag an Insights organization, offers only All related
 * organizations. Cached once per account: it does not depend on the range or any filter.
 */
export async function readOrgLensOrgScope(snowflakeService: SnowflakeService, accountId: string): Promise<OrgLensOrgScope> {
  return withOrgCache<OrgLensOrgScope>(
    accountId,
    'org-scope:v1',
    VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
    async () => {
      const query = `
        SELECT CDEV_ORG_ID, CDEV_ORG_NAME, RELATED_ORG_COUNT, HAS_INSIGHTS_ORG
        FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_ACCOUNT_CONTEXT
        WHERE ACCOUNT_ID = ?
        LIMIT 1
      `;
      return toOrgLensOrgScope(accountId, (await snowflakeService.execute<OrgLensOrgScopeRow>(query, [accountId])).rows[0]);
    },
    isOrgLensOrgScope
  );
}

/** Cached per roll-up key and exact account set, so callers who read different organizations of a family never share an entry. */
export async function readOrgLensFamilyOrgScopes(
  snowflakeService: SnowflakeService,
  rollUpKey: string,
  accounts: readonly string[]
): Promise<OrgLensOrgScope[]> {
  const rows = await withOrgCache<OrgLensOrgScope[]>(
    rollUpKey,
    `org-scope:v1:family:${orgLensAccountSetSignature(accounts)}`,
    VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
    async () => {
      const query = `
        SELECT ACCOUNT_ID, CDEV_ORG_ID, CDEV_ORG_NAME, RELATED_ORG_COUNT, HAS_INSIGHTS_ORG
        FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_ACCOUNT_CONTEXT
        WHERE ACCOUNT_ID IN (${accounts.map(() => '?').join(', ')})
      `;
      const result = await snowflakeService.execute<OrgLensOrgScopeRow & { ACCOUNT_ID: string }>(query, [...accounts]);
      return accounts.map((accountId) =>
        toOrgLensOrgScope(
          accountId,
          result.rows.find((row) => row.ACCOUNT_ID === accountId)
        )
      );
    },
    (value) => Array.isArray(value) && value.every(isOrgLensOrgScope)
  );
  return accounts.map((accountId) => rows.find((row) => row.accountId === accountId) ?? toOrgLensOrgScope(accountId, undefined));
}

/** Under `insights`, an account without an Insights organization reads `all`, as its single-organization page does. */
export function groupAccountsByOrgScope(scope: OrgScopeFilter, accountScopes: readonly OrgLensOrgScope[]): ContributionsScopeGroup[] {
  const groups: ContributionsScopeGroup[] = [
    { scope: 'insights', accounts: [] },
    { scope: 'all', accounts: [] },
  ];
  for (const accountScope of accountScopes) {
    groups[effectiveOrgScope(scope, accountScope) === 'insights' ? 0 : 1].accounts.push(accountScope.accountId);
  }
  return groups.filter((group) => group.accounts.length > 0);
}

/** Order-independent, and a digest so a large family cannot grow the key. */
export function orgLensAccountSetSignature(accounts: readonly string[]): string {
  return createHash('sha256')
    .update(JSON.stringify([...accounts].sort()), 'utf8')
    .digest('hex');
}

/**
 * The scope a read serves for the `orgScope` pick: `all` as asked, and `insights` only for an account with an Insights
 * organization — otherwise `all`, the only option such an account offers. A CDP company is one crowd.dev organization,
 * so its code is already that organization's: always `all`. Callers key their cache on the result.
 */
export async function resolveOrgScope(
  snowflakeService: SnowflakeService,
  accountId: string,
  scope: OrgScopeFilter,
  source: OrgPeopleSource = 'account'
): Promise<OrgScopeFilter> {
  if (scope === 'all' || source === 'cdp') return 'all';
  return effectiveOrgScope(scope, await readOrgLensOrgScope(snowflakeService, accountId));
}

/**
 * The column a count reads under the scope (lfx-self-serve-ops#1219): the model's all-organizations column under `all`,
 * exactly as before, and its `insights_` twin under `insights` (`INSIGHTS_` for an upper-case column, so the SQL, logs
 * and missing-column matching read one case) — lf-dbt adds the Insights-scoped counts as parallel
 * columns on the same rows, recomputed over the Insights organization's activity in repositories LFX Insights counts.
 */
export function orgScopeColumn(scope: OrgScopeFilter, column: string): string {
  if (scope !== 'insights') return column;
  return column === column.toUpperCase() ? `INSIGHTS_${column}` : `insights_${column}`;
}

/**
 * The SQL predicate keeping only rows with Insights-scoped activity under `insights` (empty under `all`): an
 * Insights-scoped count `column` above zero, so a row that exists only for other organizations' code drops out.
 */
export function orgScopeRowPredicate(scope: OrgScopeFilter, column: string): string {
  return scope === 'insights' ? `AND ${column} > 0` : '';
}

/** For row-grain models (one row per commit or activity): `is_insights_scope` keeps the Insights-scoped rows under `insights`. */
export function orgScopeFlagPredicate(scope: OrgScopeFilter, column = 'is_insights_scope'): string {
  return scope === 'insights' ? `AND COALESCE(${column}, FALSE)` : '';
}

function toOrgLensOrgScope(accountId: string, row: OrgLensOrgScopeRow | undefined): OrgLensOrgScope {
  return {
    accountId,
    hasInsightsOrg: row?.HAS_INSIGHTS_ORG === true && !!row.CDEV_ORG_ID,
    insightsOrgId: row?.CDEV_ORG_ID ?? null,
    insightsOrgName: row?.CDEV_ORG_NAME ?? null,
    relatedOrgCount: Number(row?.RELATED_ORG_COUNT ?? 0),
  };
}

function isOrgLensOrgScope(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const scope = value as Partial<OrgLensOrgScope>;
  return typeof scope.accountId === 'string' && typeof scope.hasInsightsOrg === 'boolean' && typeof scope.relatedOrgCount === 'number';
}
