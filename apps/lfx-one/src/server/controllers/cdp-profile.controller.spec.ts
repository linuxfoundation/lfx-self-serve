// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE, ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE } from '@lfx-one/shared/constants';
import type { OrgCanonicalRecord } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { cdpOverviewCompanyOf, getProfile } = vi.hoisted(() => ({ cdpOverviewCompanyOf: vi.fn(), getProfile: vi.fn() }));

vi.mock('../middleware/require-cdp-overview.middleware', () => ({ cdpOverviewCompanyOf: (...args: unknown[]) => cdpOverviewCompanyOf(...args) }));
vi.mock('../services/cdp-company.service', () => ({
  CdpCompanyService: class {
    public getProfile = getProfile;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { CdpProfileController } from './cdp-profile.controller';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const next = vi.fn() as unknown as NextFunction;

const RECORD: OrgCanonicalRecord = {
  uid: CDP_ID,
  accountId: CDP_ID,
  name: 'CDP Co',
  logoUrl: 'https://cdn.example.com/cdp.png',
  companyKind: 'cdp',
  fieldStates: ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE,
  cdpFacts: { topProjectName: 'Kubernetes', topProjectState: 'measured', lastActiveMonth: '2026-10', lastActiveState: 'measured' },
  isMember: false,
};

function makeRes(): Response {
  return {
    locals: {},
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
}

const req = {} as Request;

describe('CdpProfileController', () => {
  const controller = new CdpProfileController();

  beforeEach(() => {
    vi.clearAllMocks();
    cdpOverviewCompanyOf.mockReturnValue({ cdpId: CDP_ID, name: 'CDP Co', creditEligible: true });
  });

  it('answers the shared profile record returned by the service', async () => {
    getProfile.mockResolvedValue({ ok: true, value: RECORD, outcome: 'ok' });
    const res = makeRes();

    await controller.getProfile(req, res, next);

    expect(getProfile).toHaveBeenCalledWith(req, CDP_ID);
    expect(res.json).toHaveBeenCalledWith(RECORD);
    expect(res.locals['cdpViewOutcome']).toBe('ok');
  });

  it('forwards a profile read refusal with its status and code', async () => {
    getProfile.mockResolvedValue({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
    const res = makeRes();

    await controller.getProfile(req, res, next);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
    expect(res.locals['cdpViewOutcome']).toBe('could_not_load');
  });

  it('answers both addresses unavailable, never empty measured addresses', async () => {
    const res = makeRes();

    await controller.getAddresses(req, res, next);

    expect(res.json).toHaveBeenCalledWith({
      primaryAddress: null,
      billingAddress: null,
      fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE,
    });
    expect(res.locals['cdpViewOutcome']).toBe('ok');
  });
});
