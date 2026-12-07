// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The import graph reaches Angular's partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import companiesRouter from './companies.route';

/**
 * Router-level coverage for the CDP audience gate (lfx-self-serve#2092). The CDP services no longer ask whether the
 * caller is LF staff (small groups, search), because the audience is LF staff only: that holds only while every route
 * but `/availability` runs `requireCdpAudience` before any service. These tests drive real requests through the router,
 * so they fail if a route loses the gate or a service is reached before it.
 */

const { resolveCdpAudience, getPage, getSection, search } = vi.hoisted(() => ({
  resolveCdpAudience: vi.fn(),
  getPage: vi.fn(),
  getSection: vi.fn(),
  search: vi.fn(),
}));

vi.mock('../helpers/cdp-audience.helper', () => ({ resolveCdpAudience: (...args: unknown[]) => resolveCdpAudience(...args) }));
vi.mock('../services/cdp-company.service', () => ({
  CdpCompanyService: class {
    public getPage = getPage;
    public getSection = getSection;
  },
}));
vi.mock('../services/cdp-company-search.service', () => ({
  CdpCompanySearchService: class {
    public search = search;
  },
}));
vi.mock('../helpers/cdp-company-view-log.helper', () => ({ logCdpCompanyViewOnFinish: vi.fn() }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
  },
}));

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const GATED_PATHS = [
  ['search', '/search?name=acme'],
  ['a CDP page', `/${CDP_ID}`],
  ['a CDP section', `/${CDP_ID}/sections/contributions`],
] as const;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api/companies', companiesRouter);
  // The compile target's lib has no Promise.withResolvers; same form as the other router specs.
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('companies router — CDP audience gate', () => {
  // The helper answers `out` for every caller who is not `lf-staff`: a former global org admin, a global org auditor,
  // and any session acting as another user (its own spec covers each).
  it.each(GATED_PATHS)('answers %s to a caller outside the audience as an unknown address, reading nothing', async (_label, path) => {
    resolveCdpAudience.mockResolvedValue({ status: 'out' });

    const res = await fetch(`${baseUrl}/api/companies${path}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
    expect(search).not.toHaveBeenCalled();
    expect(getPage).not.toHaveBeenCalled();
    expect(getSection).not.toHaveBeenCalled();
  });

  it.each(GATED_PATHS)('answers %s with 503 when the audience cannot be verified, reading nothing', async (_label, path) => {
    resolveCdpAudience.mockResolvedValue({ status: 'unverifiable' });

    const res = await fetch(`${baseUrl}/api/companies${path}`);

    expect(res.status).toBe(503);
    expect(search).not.toHaveBeenCalled();
    expect(getPage).not.toHaveBeenCalled();
    expect(getSection).not.toHaveBeenCalled();
  });

  it('reaches the services only past the gate', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    search.mockResolvedValue({ items: [] });

    const res = await fetch(`${baseUrl}/api/companies/search?name=acme`);

    expect(res.status).toBe(200);
    expect(search).toHaveBeenCalledTimes(1);
    expect(resolveCdpAudience.mock.invocationCallOrder[0]).toBeLessThan(search.mock.invocationCallOrder[0]);
  });
});
