// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { ORG_ROLLUP_ACCESS_CHECK_CONCURRENCY } from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ assertOrgLensRead: vi.fn(), getAccessAwareOrgs: vi.fn(), toRollUpSet: vi.fn() }));

vi.mock('./org-lens-read-access.helper', () => ({ assertOrgLensRead: mocks.assertOrgLensRead }));
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getAccessAwareOrgs = mocks.getAccessAwareOrgs;
    public toRollUpSet = mocks.toRollUpSet;
  },
}));
vi.mock('../services/logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: () => 'viewer' }));

const { MicroserviceError } = await import('../errors');
const { resolveOrgLensRollUp } = await import('./org-lens-roll-up.helper');

const ROOT = '0016100000ROOTAAA1';
const orgs = Array.from({ length: 10 }, (_, index) => {
  const accountId = `0016100000ORG${String(index).padStart(4, '0')}A`;
  return { uid: accountId, accountId, name: accountId, logoUrl: null };
});

const run = () => resolveOrgLensRollUp({ path: '/x' } as unknown as Request, `family-${ROOT}`, 'op');

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAccessAwareOrgs.mockResolvedValue({});
  mocks.toRollUpSet.mockReturnValue({ families: [{ rootUid: ROOT, orgs }], lookupOutcome: 'ok', degraded: false });
});

describe('resolveOrgLensRollUp: per-company read checks', () => {
  it('runs at most the fixed number of checks at once, and checks every company in the family', async () => {
    let inFlight = 0;
    let peak = 0;
    mocks.assertOrgLensRead.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight -= 1;
      return 'org-grant';
    });

    const scope = await run();

    expect(peak).toBe(ORG_ROLLUP_ACCESS_CHECK_CONCURRENCY);
    expect(mocks.assertOrgLensRead).toHaveBeenCalledTimes(orgs.length);
    expect(scope.members.map((member) => member.accountId)).toEqual(orgs.map((org) => org.accountId));
    expect(scope).toMatchObject({ complete: true, excludedCount: 0 });
  });

  it('keeps the family order and counts the companies it was refused on, across batches', async () => {
    const refused = new Set([orgs[1].accountId, orgs[6].accountId]);
    mocks.assertOrgLensRead.mockImplementation(async (_req: unknown, orgUid: string) => {
      if (refused.has(orgUid)) throw new MicroserviceError('refused', 403, 'FORBIDDEN');
      return 'org-grant';
    });

    const scope = await run();

    expect(scope.members.map((member) => member.accountId)).toEqual(orgs.filter((org) => !refused.has(org.accountId)).map((org) => org.accountId));
    expect(scope.excludedCount).toBe(2);
  });

  it('fails the read when a check in a later batch cannot be answered', async () => {
    mocks.assertOrgLensRead.mockImplementation(async (_req: unknown, orgUid: string) => {
      if (orgUid === orgs[9].accountId) throw new MicroserviceError('unverifiable', 503, 'ROLE_GRANTS_UNAVAILABLE');
      return 'org-grant';
    });

    await expect(run()).rejects.toMatchObject({ statusCode: 503 });
  });
});
