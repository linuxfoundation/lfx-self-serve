// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_EMBED_ERROR_CODES } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthorizationError } from '../errors';
import { logger } from '../services/logger.service';
import { requireSameOriginJsonWrite } from './require-same-origin-json-write.middleware';

describe('requireSameOriginJsonWrite', () => {
  const site = 'https://lfx.example.org';
  const res = {} as Response;

  const makeReq = (method: string, headers: Record<string, string | undefined> = {}, originalUrl = '/api/mktg-os-embed/members?foo=1'): Request => {
    const normalized = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
    return {
      method,
      path: '/members',
      originalUrl,
      get: (name: string) => normalized.get(name.toLowerCase()),
    } as unknown as Request;
  };

  beforeEach(() => {
    vi.stubEnv('PCC_BASE_URL', site);
    vi.spyOn(logger, 'warning').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('passes safe %s requests through without headers or PCC_BASE_URL', (method) => {
    delete process.env['PCC_BASE_URL'];
    const next: NextFunction = vi.fn();

    requireSameOriginJsonWrite(makeReq(method), res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it('allows a same-origin JSON POST request', () => {
    const next: NextFunction = vi.fn();

    requireSameOriginJsonWrite(
      makeReq('POST', { 'content-type': 'application/json; charset=utf-8', 'sec-fetch-site': 'same-origin', origin: site }),
      res,
      next
    );

    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it('allows a JSON POST without Sec-Fetch-Site when Origin matches PCC_BASE_URL', () => {
    const next: NextFunction = vi.fn();

    requireSameOriginJsonWrite(makeReq('POST', { 'content-type': 'application/json', origin: site }), res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'non-JSON content type',
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'sec-fetch-site': 'same-origin', origin: site },
      expectedSecFetchSite: 'same-origin',
    },
    {
      name: 'Sec-Fetch-Site: same-site',
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-site', origin: 'https://mos.example.org' },
      expectedSecFetchSite: 'same-site',
    },
    {
      name: 'Sec-Fetch-Site: cross-site',
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' },
      expectedSecFetchSite: 'cross-site',
    },
    {
      name: 'unrecognized Sec-Fetch-Site value (logged as other)',
      method: 'DELETE',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'spoofed-value', origin: site },
      expectedSecFetchSite: 'other',
    },
    {
      name: 'missing Sec-Fetch-Site and missing Origin',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      expectedSecFetchSite: null,
    },
  ])('refuses $name with 403 SAME_ORIGIN_REQUIRED and sanitized log metadata', ({ method, headers, expectedSecFetchSite }) => {
    const next = vi.fn();

    requireSameOriginJsonWrite(makeReq(method, headers, '/api/mktg-os-embed/members?secret=1'), res, next);

    expect(next).toHaveBeenCalledOnce();
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AuthorizationError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe(MKTG_OS_EMBED_ERROR_CODES.SAME_ORIGIN_REQUIRED);
    expect(logger.warning).toHaveBeenCalledWith(
      expect.anything(),
      'mktg_os_embed_write_refused',
      expect.any(String),
      expect.objectContaining({
        method,
        path: '/api/mktg-os-embed/members',
        sec_fetch_site: expectedSecFetchSite,
      })
    );
  });

  it('fails closed with 403 SAME_ORIGIN_REQUIRED when PCC_BASE_URL is missing or invalid', () => {
    vi.stubEnv('PCC_BASE_URL', 'invalid-url');
    const next = vi.fn();

    requireSameOriginJsonWrite(makeReq('POST', { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: site }), res, next);

    expect(next).toHaveBeenCalledOnce();
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AuthorizationError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe(MKTG_OS_EMBED_ERROR_CODES.SAME_ORIGIN_REQUIRED);
  });
});
