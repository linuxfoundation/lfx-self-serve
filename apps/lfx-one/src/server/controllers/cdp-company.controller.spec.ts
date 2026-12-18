// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { search, getPage, getSection } = vi.hoisted(() => ({ search: vi.fn(), getPage: vi.fn(), getSection: vi.fn() }));

vi.mock('../services/cdp-company-search.service', () => ({
  CdpCompanySearchService: class {
    public search = search;
  },
}));
vi.mock('../services/cdp-company.service', () => ({
  CdpCompanyService: class {
    public getPage = getPage;
    public getSection = getSection;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('../helpers/cdp-audience.helper', () => ({ resolveCdpAudience: vi.fn() }));
vi.mock('../helpers/cdp-company-view-log.helper', () => ({ logCdpCompanyViewOnFinish: vi.fn() }));

import { CdpCompanyController } from './cdp-company.controller';

import type { NextFunction, Request, Response } from 'express';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const next = vi.fn() as unknown as NextFunction;

function makeReq(extra: Partial<Request> = {}): Request {
  return { query: { name: 'acme' }, params: { cdpId: CDP_ID, section: 'profile' }, ...extra } as unknown as Request;
}

function makeRes(): Response {
  return {
    locals: {},
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
}

describe('CdpCompanyController reads for the audience the gate admitted, with no per-caller variant', () => {
  const controller = new CdpCompanyController();

  beforeEach(() => {
    vi.clearAllMocks();
    search.mockResolvedValue({ items: [] });
    getPage.mockResolvedValue({ ok: true, value: {}, outcome: 'ok' });
    getSection.mockResolvedValue({ ok: true, value: {}, outcome: 'ok' });
  });

  it('search: the term alone reaches the service', async () => {
    await controller.search(makeReq(), makeRes(), next);

    expect(search).toHaveBeenCalledWith(expect.anything(), 'acme');
  });

  it('page and section: the id alone reaches the service', async () => {
    await controller.getCompany(makeReq(), makeRes(), next);
    await controller.getSection(makeReq(), makeRes(), next);

    expect(getPage).toHaveBeenCalledWith(expect.anything(), CDP_ID);
    expect(getSection).toHaveBeenCalledWith(expect.anything(), CDP_ID, 'profile');
  });

  it.each(['overview', 'projects', 'people', 'contributions'])('section: %s is not a data section and answers 404', async (section) => {
    const res = makeRes();
    await controller.getSection(makeReq({ params: { cdpId: CDP_ID, section } as never }), res, next);

    expect(getSection).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
