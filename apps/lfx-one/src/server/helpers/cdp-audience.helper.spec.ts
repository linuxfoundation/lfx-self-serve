// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The org-role-grants import graph reaches Angular's partially-compiled @angular/common through the shared logging
// chain, so the JIT compiler must be loaded before the module under test (as the other middleware specs do).
import '@angular/compiler';

import type { AccessCheckRequest } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveCdpAudience } from './cdp-audience.helper';

const checkAccessStrict = vi.fn();
let impersonating = false;

vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkAccessStrict = (...args: unknown[]) => checkAccessStrict(...args);
  },
}));
vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => impersonating }));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const req = {} as Request;

/** The authorizer answering `team:<id>#member` for a caller who is a member of exactly `teams`. */
function memberOf(...teams: string[]): void {
  checkAccessStrict.mockImplementation(async (_req: Request, requests: AccessCheckRequest[]) => {
    return new Map(requests.map((request): [string, boolean] => [`${request.id}#${request.access}`, teams.includes(request.id)]));
  });
}

/** The team ids the one strict batch asked about. */
function askedTeams(): string[] {
  expect(checkAccessStrict).toHaveBeenCalledTimes(1);
  const requests = checkAccessStrict.mock.calls[0][1] as AccessCheckRequest[];
  expect(requests.every((request) => request.resource === 'team' && request.access === 'member')).toBe(true);
  return requests.map((request) => request.id);
}

describe('resolveCdpAudience', () => {
  beforeEach(() => {
    checkAccessStrict.mockReset();
    impersonating = false;
  });

  it('asks about lf-staff alone, in one strict check', async () => {
    memberOf();
    await resolveCdpAudience(req);
    expect(askedTeams()).toEqual(['lf-staff']);
  });

  it('admits an lf-staff member', async () => {
    memberOf('lf-staff');
    await expect(resolveCdpAudience(req)).resolves.toEqual({ status: 'in' });
  });

  it.each(['global_org_admin', 'global-org-auditors', 'some-other-team'])('keeps a member of %s alone out', async (team) => {
    memberOf(team);
    await expect(resolveCdpAudience(req)).resolves.toEqual({ status: 'out' });
  });

  it('ignores the retired global org admins switch: the audience is lf-staff only whatever the environment says', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_GLOBAL_ORG_ADMINS', 'true');
    memberOf('global_org_admin');
    await expect(resolveCdpAudience(req)).resolves.toEqual({ status: 'out' });
    expect(askedTeams()).toEqual(['lf-staff']);
    vi.unstubAllEnvs();
  });

  it('refuses a session acting as another user before any check, even when that user is lf-staff', async () => {
    memberOf('lf-staff');
    impersonating = true;
    await expect(resolveCdpAudience(req)).resolves.toEqual({ status: 'out' });
    expect(checkAccessStrict).not.toHaveBeenCalled();
  });

  it('answers unverifiable, never out or in, when the authorizer fails', async () => {
    checkAccessStrict.mockRejectedValue(new Error('authorizer unavailable'));
    await expect(resolveCdpAudience(req)).resolves.toEqual({ status: 'unverifiable' });
  });
});
