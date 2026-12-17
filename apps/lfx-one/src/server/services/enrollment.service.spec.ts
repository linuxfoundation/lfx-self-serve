// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const { gatewayFetch, getApiGatewayBaseUrl } = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
  getApiGatewayBaseUrl: vi.fn(() => 'https://gw.test'),
}));

vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch }));
vi.mock('../helpers/api-gateway.helper', () => ({ getApiGatewayBaseUrl }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating: vi.fn(() => false) }));
vi.mock('./logger.service', () => ({
  logger: { warning: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import { EnrollmentService } from './enrollment.service';

const MEMBERSHIP_ID = 'syntheticMember001';

describe('EnrollmentService.updateAutoRenew', () => {
  const service = new EnrollmentService();
  const req = { bearerToken: 'user-session-token', apiGatewayToken: 'user-gateway-token' } as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
    gatewayFetch.mockResolvedValue(null);
  });

  it('PATCHes the owner-scoped /me path with the gateway token, never the session token', async () => {
    await service.updateAutoRenew(req, MEMBERSHIP_ID, false);

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    const [calledReq, url, options] = gatewayFetch.mock.calls[0];
    expect(calledReq).toBe(req);
    expect(url).toBe(`https://gw.test/member-service/v2/me/memberships/${MEMBERSHIP_ID}`);
    expect(options).toEqual(expect.objectContaining({ method: 'PATCH' }));
    expect(options).not.toHaveProperty('bearerToken');
  });

  it('sends a cancellation when turning auto-renew off and clears it when turning it on', async () => {
    await service.updateAutoRenew(req, MEMBERSHIP_ID, false);
    await service.updateAutoRenew(req, MEMBERSHIP_ID, true);

    const offBody = gatewayFetch.mock.calls[0][2].body;
    const onBody = gatewayFetch.mock.calls[1][2].body;
    expect(offBody).toEqual(expect.objectContaining({ AutoRenew: false, NumberOfYearsRequired: 0, CancellationReason: 'By User' }));
    expect(offBody.CancellationDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(onBody).toEqual({ AutoRenew: true, NumberOfYearsRequired: 1 });
  });
});
