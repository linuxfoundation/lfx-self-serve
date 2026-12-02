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

import { CDP_AUDIENCE_LOCALS_KEY } from '@lfx-one/shared/constants';

import { CdpCompanyController } from './cdp-company.controller';

import type { CdpAudienceAnswer } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const next = vi.fn() as unknown as NextFunction;

function makeReq(extra: Partial<Request> = {}): Request {
  return { query: { name: 'acme' }, params: { cdpId: CDP_ID, section: 'dashboard' }, ...extra } as unknown as Request;
}

/** A response whose `res.locals` holds what `requireCdpAudience` would have stored; none when the gate did not run. */
function makeRes(audience?: CdpAudienceAnswer): Response {
  return {
    locals: audience ? { [CDP_AUDIENCE_LOCALS_KEY]: audience } : {},
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
}

describe('CdpCompanyController hands the gate answer, not a guess, to every small-group read', () => {
  const controller = new CdpCompanyController();

  beforeEach(() => {
    vi.clearAllMocks();
    search.mockResolvedValue({ items: [] });
    getPage.mockResolvedValue({ ok: true, value: {}, outcome: 'ok' });
    getSection.mockResolvedValue({ ok: true, value: {}, outcome: 'ok' });
  });

  it.each([
    [{ status: 'in', lfStaff: true } as CdpAudienceAnswer, true],
    [{ status: 'in', lfStaff: false } as CdpAudienceAnswer, false],
    [undefined, false],
  ])('search: the audience %j reaches the service as lfStaff=%s', async (audience, expected) => {
    await controller.search(makeReq(), makeRes(audience), next);

    expect(search).toHaveBeenCalledWith(expect.anything(), 'acme', expected);
  });

  it.each([[{ status: 'in', lfStaff: true } as CdpAudienceAnswer], [{ status: 'in', lfStaff: false } as CdpAudienceAnswer]])(
    'page and section: the gate answer %j is the audience the service reads',
    async (audience) => {
      await controller.getCompany(makeReq(), makeRes(audience), next);
      await controller.getSection(makeReq(), makeRes(audience), next);

      expect(getPage).toHaveBeenCalledWith(expect.anything(), audience, CDP_ID);
      expect(getSection).toHaveBeenCalledWith(expect.anything(), audience, CDP_ID, 'dashboard');
    }
  );

  it('page: a request the gate did not stamp is read as outside the audience, never as staff', async () => {
    await controller.getCompany(makeReq(), makeRes(), next);

    expect(getPage).toHaveBeenCalledWith(expect.anything(), { status: 'out', lfStaff: false }, CDP_ID);
  });
});
