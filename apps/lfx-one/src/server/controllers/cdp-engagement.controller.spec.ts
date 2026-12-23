// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getKpiSummary, getInfluenceRows, getSpendBreakdown, getCdpGroups, sources } = vi.hoisted(() => ({
  getKpiSummary: vi.fn(),
  getInfluenceRows: vi.fn(),
  getSpendBreakdown: vi.fn(),
  getCdpGroups: vi.fn(),
  sources: [] as string[],
}));

vi.mock('../services/org-lens-meetings.service', () => ({
  OrgLensMeetingsService: class {
    public constructor(source: string) {
      sources.push(source);
    }
    public getKpiSummary = (...args: unknown[]) => getKpiSummary(...args);
    public getSpendBreakdown = (...args: unknown[]) => getSpendBreakdown(...args);
    public getInfluenceRows = (...args: unknown[]) => getInfluenceRows(...args);
  },
}));
vi.mock('../services/org-lens-groups.service', () => ({
  OrgLensGroupsService: class {
    public getCdpGroups = (...args: unknown[]) => getCdpGroups(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { CdpGroupsController } from './cdp-groups.controller';
import { CdpMeetingsController } from './cdp-meetings.controller';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function response(creditEligible: boolean) {
  return {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: { cdpId: CDP_ID, name: 'Acme', creditEligible } } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
}

const request = (query: Record<string, string> = {}) => ({ query }) as unknown as Request;

describe('the CDP Meetings and Groups pages of a company the credit layer credits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sources.length = 0;
  });

  it('answers the Meetings reads from the CDP twin tables, keyed by the admitted company', async () => {
    const kpi = { meetingsAttended: 4 };
    getKpiSummary.mockResolvedValue(kpi);
    const res = response(true);
    const next = vi.fn();

    await new CdpMeetingsController().getKpi(request({ range: 'past90d' }), res as unknown as Response, next as unknown as NextFunction);

    expect(sources).toEqual(['cdp']);
    expect(getKpiSummary).toHaveBeenCalledWith(expect.anything(), CDP_ID, 'past90d');
    expect(res.json).toHaveBeenCalledWith(kpi);
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('ok');
    expect(next).not.toHaveBeenCalled();
  });

  it('answers a measured empty Groups list as an answer, not a refusal', async () => {
    const empty = { groups: [], total_groups: 0, total_seats: 0 };
    getCdpGroups.mockResolvedValue(empty);
    const res = response(true);

    await new CdpGroupsController().getGroups(request(), res as unknown as Response, vi.fn() as unknown as NextFunction);

    expect(getCdpGroups).toHaveBeenCalledWith(expect.anything(), CDP_ID);
    expect(res.json).toHaveBeenCalledWith(empty);
  });

  it('answers 503 SECTION_COULD_NOT_LOAD when the warehouse read fails, never an empty list', async () => {
    getCdpGroups.mockRejectedValue(new Error('warehouse down'));
    const res = response(true);

    await new CdpGroupsController().getGroups(request(), res as unknown as Response, vi.fn() as unknown as NextFunction);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
  });
});

describe('the CDP Meetings and Groups pages of a company the credit layer never credits (activity lane only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['kpi', (res: Response) => new CdpMeetingsController().getKpi(request({ range: 'past365d' }), res, vi.fn() as unknown as NextFunction)],
    ['spend', (res: Response) => new CdpMeetingsController().getSpend(request({ range: 'past365d' }), res, vi.fn() as unknown as NextFunction)],
    ['influence', (res: Response) => new CdpMeetingsController().getInfluence(request({ range: 'past365d' }), res, vi.fn() as unknown as NextFunction)],
    ['groups', (res: Response) => new CdpGroupsController().getGroups(request(), res, vi.fn() as unknown as NextFunction)],
  ])('answers the %s read as not measured, without reading the warehouse', async (_read, call) => {
    const res = response(false);

    await call(res as unknown as Response);

    expect(getKpiSummary).not.toHaveBeenCalled();
    expect(getSpendBreakdown).not.toHaveBeenCalled();
    expect(getInfluenceRows).not.toHaveBeenCalled();
    expect(getCdpGroups).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_NOT_MEASURED' });
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('not_measured');
  });
});
