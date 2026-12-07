// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAccess = vi.fn();

vi.mock('../services/social-listening-access.service', () => ({
  socialListeningAccessService: { getAccess: (...args: unknown[]) => getAccess(...args) },
}));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn() } }));
// `validation.helper` reaches the `@lfx-one/shared/utils` barrel, which cannot load in this server-only runtime.
vi.mock('@lfx-one/shared/utils', () => ({}));

const { ServiceValidationError } = await import('../errors');
const { requireSocialListeningAccess } = await import('./require-social-listening-access.middleware');

function buildReq(query: Record<string, string> = {}): Request {
  return { path: '/api/social-listening/mentions-feed', query } as unknown as Request;
}

describe('requireSocialListeningAccess', () => {
  beforeEach(() => {
    getAccess.mockReset();
  });

  it('passes the requested foundation to the access policy and allows when it admits the caller', async () => {
    getAccess.mockResolvedValue({ canView: true, reason: 'group-member' });
    const next = vi.fn();
    const req = buildReq({ foundationSlug: 'tlf' });

    await requireSocialListeningAccess(req, {} as Response, next as unknown as NextFunction);

    expect(getAccess).toHaveBeenCalledWith(req, 'tlf');
    expect(next).toHaveBeenCalledWith();
  });

  it('403s with DASHBOARD_ACCESS_REQUIRED when the policy denies', async () => {
    getAccess.mockResolvedValue({ canView: false, reason: 'none' });
    const next = vi.fn();

    await requireSocialListeningAccess(buildReq(), {} as Response, next as unknown as NextFunction);

    expect(getAccess).toHaveBeenCalledWith(expect.anything(), '');
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403, code: 'DASHBOARD_ACCESS_REQUIRED' });
  });

  it('forwards unexpected errors', async () => {
    const error = new Error('boom');
    getAccess.mockRejectedValue(error);
    const next = vi.fn();

    await requireSocialListeningAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledWith(error);
  });

  it.each([
    { method: 'GET', query: { foundationSlug: ['tlf'] }, body: undefined },
    { method: 'GET', query: { foundationSlug: { key: 'tlf' } }, body: undefined },
    { method: 'POST', query: {}, body: { foundationSlug: ['tlf'] } },
    { method: 'POST', query: {}, body: { foundationSlug: null } },
  ])('rejects a non-string $method foundationSlug with a 400 before the access check', async ({ method, query, body }) => {
    const next = vi.fn();
    const req = { ...buildReq(), method, query, body } as unknown as Request;

    await requireSocialListeningAccess(req, {} as Response, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('reads the POST body foundationSlug', async () => {
    getAccess.mockResolvedValue({ canView: true, reason: 'group-member' });
    const next = vi.fn();
    const req = { ...buildReq(), method: 'POST', body: { foundationSlug: 'tlf' } } as unknown as Request;

    await requireSocialListeningAccess(req, {} as Response, next as unknown as NextFunction);

    expect(getAccess).toHaveBeenCalledWith(req, 'tlf');
    expect(next).toHaveBeenCalledWith();
  });
});
