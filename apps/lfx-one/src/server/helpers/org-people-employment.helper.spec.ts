// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PEOPLE_FORMER_EMPLOYEES_TABLE } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

// A pass-through Valkey whose `accept` guard decides hits, so the fetcher's own branch is what is under test.
vi.mock('../services/valkey.service', () => ({
  withOrgCache: async (
    _org: string,
    _namespace: string,
    _ttl: number,
    fetcher: () => Promise<unknown>,
    accept?: (value: unknown) => boolean
  ): Promise<unknown> => {
    const fresh = await fetcher();
    if (accept && !accept(fresh)) throw new Error('unstorable value reached the cache');
    return fresh;
  },
}));

import type { SnowflakeService } from '../services/snowflake.service';
import { readOrgFormerUsernames } from './org-people-employment.helper';

const ACCOUNT = '001000000000000AAA';

/** The service plus the execute mock it records calls on. */
interface SnowflakeStub {
  service: SnowflakeService;
  execute: Mock<(query: string, binds?: unknown[], options?: { expectMissingObject?: unknown }) => Promise<{ rows: { LF_USERNAME: string }[] }>>;
}

/** Runs the query and, like the real service, rejects on an expected missing object too, so the fallback is exercised. */
function snowflake(rows: { LF_USERNAME: string }[], fail?: Error): SnowflakeStub {
  const execute = vi.fn(async (query: string) => {
    if (fail && query.includes('ORG_PEOPLE_FORMER_EMPLOYEES')) throw fail;
    return { rows };
  });
  return { service: { execute } as unknown as SnowflakeService, execute };
}

describe('readOrgFormerUsernames', () => {
  beforeEach(() => vi.clearAllMocks());

  // lfx-self-serve#7061: the former set drives the live roster merge, so it must not require credited code — the
  // ranges table lists only people with code, which is what left a former seat holder listed as current.
  it('reads the code-free former-employees table without a range or code filter', async () => {
    const { service, execute } = snowflake([{ LF_USERNAME: 'grace' }]);

    await expect(readOrgFormerUsernames(service, ACCOUNT)).resolves.toEqual(['grace']);

    expect(execute).toHaveBeenCalledTimes(1);
    const [query, binds, options] = execute.mock.calls[0];
    expect(query).toContain('ORG_PEOPLE_FORMER_EMPLOYEES');
    expect(query).not.toContain('ORG_PEOPLE_ALL_RANGES');
    expect(query).not.toContain('TIME_RANGE');
    expect(binds).toEqual([ACCOUNT]);
    // Named as expected, so the rollout miss is quiet and never counts toward the shared circuit breaker.
    expect(options).toEqual({ expectMissingObject: ORG_PEOPLE_FORMER_EMPLOYEES_TABLE });
  });

  it('falls back to the code-gated former roster while the table has not been built yet', async () => {
    const { service, execute } = snowflake(
      [{ LF_USERNAME: 'grace' }],
      new Error("Object 'ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_FORMER_EMPLOYEES' does not exist or not authorized.")
    );

    await expect(readOrgFormerUsernames(service, ACCOUNT)).resolves.toEqual(['grace']);

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0]).toContain('ORG_PEOPLE_ALL_RANGES');
    expect(execute.mock.calls[1][1]).toEqual([ACCOUNT]);
  });

  it('falls back when Snowflake blames only the bare table name', async () => {
    const { service, execute } = snowflake([{ LF_USERNAME: 'grace' }], new Error("Object 'ORG_PEOPLE_FORMER_EMPLOYEES' does not exist or not authorized."));

    await expect(readOrgFormerUsernames(service, ACCOUNT)).resolves.toEqual(['grace']);

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0]).toContain('ORG_PEOPLE_ALL_RANGES');
  });

  it('does not swallow a warehouse error', async () => {
    const { service } = snowflake([], new Error('SQL execution internal error'));

    await expect(readOrgFormerUsernames(service, ACCOUNT)).rejects.toThrow('SQL execution internal error');
  });
});
