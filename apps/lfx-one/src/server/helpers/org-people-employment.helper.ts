// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_LFX_ONE_PLATINUM_SCHEMA, ORG_PEOPLE_FORMER_EMPLOYEES_TABLE, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type {
  OrgEmploymentFilter,
  OrgLensTimeRange,
  OrgPeopleSource,
  OrgPersonEmploymentKeys,
  OrgPersonEmploymentRow,
  OrgProjectScope,
} from '@lfx-one/shared/interfaces';

import type { SnowflakeService } from '../services/snowflake.service';
import { withOrgCache } from '../services/valkey.service';
import { orgPeopleKeyColumn, orgPeopleQueryOptions, orgPeopleTable } from './org-people-source.helper';
import { isMissingObjectError } from './snowflake-error.helper';

/**
 * Person keys a People tab's Employment pick keeps (lfx-self-serve#4627), or `null` for `all`, which reads nothing.
 * Each person is classified by their ORG_PEOPLE_ALL_RANGES row for the range and project scope — the All Employees
 * roster, so every tab agrees on who is current and who left: `IS_FORMER = FALSE` is current, `TRUE` is former, and
 * someone with no row is neither, listed only under `all`. The classification is cached once per (range, scope) and
 * shared by every tab and pick, as the person keys of each class (`v2`; `v1` stored one named-field row per person).
 * Measured 2026-10-28 against prod ANALYTICS.PLATINUM_LFX_ONE: the largest entry (all time, every project) is about
 * 0.48 MiB (17,526 people), under the 1 MiB default cap; the named-field `v1` rows exceeded it on that account.
 */
export async function readOrgEmploymentPersonKeys(
  snowflakeService: SnowflakeService,
  accountId: string,
  range: OrgLensTimeRange,
  projectScope: OrgProjectScope,
  employment: OrgEmploymentFilter,
  source: OrgPeopleSource = 'account'
): Promise<ReadonlySet<string> | null> {
  if (employment === 'all') {
    return null;
  }
  const keys = await withOrgCache(
    accountId,
    `people-employment:v2:${range}:${projectScope}`,
    VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
    async () => {
      const query = `
        SELECT DISTINCT PERSON_KEY, IFF(IS_FORMER, 'former', 'current') AS EMPLOYMENT
        FROM ${orgPeopleTable(source, 'ORG_PEOPLE_ALL_RANGES')}
        WHERE ${orgPeopleKeyColumn(source)} = ? AND TIME_RANGE = ? AND PROJECT_SCOPE = ?
      `;
      const { rows } = await snowflakeService.execute<OrgPersonEmploymentRow>(
        query,
        [accountId, range, projectScope],
        orgPeopleQueryOptions(source, ['ORG_PEOPLE_ALL_RANGES'])
      );
      const classified: OrgPersonEmploymentKeys = { current: [], former: [] };
      for (const row of rows) classified[row.EMPLOYMENT].push(row.PERSON_KEY);
      return classified;
    },
    isEmploymentKeys
  );
  return new Set(keys[employment]);
}

/**
 * Lowercased LF usernames of the account's former employees — everyone whose crowd.dev employment records at the
 * account's organizations have all ended, none open — cached per account. A warehouse error rejects, so callers
 * decide how to degrade.
 *
 * Read WITHOUT a code gate, so someone who left without credited code is a former employee here too
 * (lfx-self-serve#7061): the live roster merge tags the seats they still hold with it. `ORG_PEOPLE_ALL_RANGES`, the
 * fallback while lf-dbt has not built the table yet, lists only people with code in the range, so it misses them.
 *
 * The table is named as an expected missing object, so the rollout window where lf-dbt has not built it yet is a
 * quiet compatibility event rather than a warehouse failure: an unnamed miss would log error telemetry and count
 * toward the shared circuit breaker, which the fallback is meant to avoid.
 */
export async function readOrgFormerUsernames(snowflakeService: SnowflakeService, accountId: string): Promise<string[]> {
  return withOrgCache(
    accountId,
    'people-former-usernames:v2',
    VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
    async () => {
      try {
        const query = `
          SELECT DISTINCT LOWER(TRIM(LF_USERNAME)) AS LF_USERNAME
          FROM ${DEFAULT_LFX_ONE_PLATINUM_SCHEMA}.${ORG_PEOPLE_FORMER_EMPLOYEES_TABLE}
          WHERE ACCOUNT_ID = ? AND NULLIF(TRIM(LF_USERNAME), '') IS NOT NULL
        `;
        return (
          await snowflakeService.execute<{ LF_USERNAME: string }>(query, [accountId], { expectMissingObject: ORG_PEOPLE_FORMER_EMPLOYEES_TABLE })
        ).rows.map((row) => row.LF_USERNAME);
      } catch (error) {
        if (!isMissingObjectError(error, ORG_PEOPLE_FORMER_EMPLOYEES_TABLE)) throw error;
        const query = `
          SELECT DISTINCT LOWER(TRIM(LF_USERNAME)) AS LF_USERNAME
          FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_ALL_RANGES
          WHERE ACCOUNT_ID = ? AND TIME_RANGE = 'all' AND PROJECT_SCOPE = 'all' AND IS_FORMER = TRUE
            AND NULLIF(TRIM(LF_USERNAME), '') IS NOT NULL
        `;
        return (await snowflakeService.execute<{ LF_USERNAME: string }>(query, [accountId])).rows.map((row) => row.LF_USERNAME);
      }
    },
    isStringList
  );
}

/** A stored classification holds both classes, each a list of person keys; anything else is a miss. */
function isEmploymentKeys(value: unknown): boolean {
  return !!value && typeof value === 'object' && 'current' in value && 'former' in value && isStringList(value.current) && isStringList(value.former);
}

function isStringList(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
