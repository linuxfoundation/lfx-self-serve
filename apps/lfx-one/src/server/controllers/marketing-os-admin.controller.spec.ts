// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { ServiceValidationError } from '../errors';
import { MarketingOsService } from '../services/marketing-os.service';
import { MarketingOsController } from './marketing-os.controller';

const PROJECT_UID = 'fc540b3f-94cb-4609-a8cd-4e43b20fea31';

function makeRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown;
  const res = {
    headersSent: false,
    setHeader: vi.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
      return res;
    }),
    status: vi.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      body = payload;
      res.headersSent = true;
      return res;
    }),
    send: vi.fn((payload: unknown) => {
      body = payload;
      res.headersSent = true;
      return res;
    }),
  } as unknown as Response;
  return { res, headers, getStatus: () => statusCode, getBody: () => body };
}

function makeReq(query: Record<string, unknown> = {}): Request {
  return {
    params: { projectUid: PROJECT_UID },
    query,
    headers: {},
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    get: () => undefined,
  } as unknown as Request;
}

describe('MarketingOsController (Admin endpoints)', () => {
  it('validates and forwards model usage date ranges', async () => {
    const getModelUsage = vi.fn().mockResolvedValue({ status: 200, account: 'acct-1', data: { from: '2026-12-01', to: '2026-12-30' } });
    const controller = new MarketingOsController({ getModelUsage } as unknown as MarketingOsService);
    const { res, headers, getStatus } = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await controller.getModelUsage(makeReq({ from: '2026-12-01', to: '2026-12-30' }), res, next);
    expect(getModelUsage).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, { from: '2026-12-01', to: '2026-12-30' });
    expect(getStatus()).toBe(200);
    expect(headers.get('mos-account')).toBe('acct-1');
  });

  it('rejects reversed or over-366-day usage ranges', async () => {
    const getModelUsage = vi.fn();
    const controller = new MarketingOsController({ getModelUsage } as unknown as MarketingOsService);
    const { res } = makeRes();
    const next = vi.fn();

    await controller.getModelUsage(makeReq({ from: '2026-12-30', to: '2026-12-01' }), res, next as unknown as NextFunction);
    expect(getModelUsage).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('rejects limit/cursor on audit CSV export and sets strict download headers when valid', async () => {
    const exportAuditCsv = vi.fn().mockResolvedValue({
      csv: 'id,event\n1,audit.exported\n',
      truncatedCount: 5000,
      contentDisposition: 'attachment; filename="audit-events-2026-12-30-partial-5000.csv"',
      contentSecurityPolicy: "default-src 'none'; sandbox",
      crossOriginResourcePolicy: 'same-origin',
    });
    const controller = new MarketingOsController({ exportAuditCsv } as unknown as MarketingOsService);

    const bad = makeRes();
    const badNext = vi.fn();
    await controller.exportAuditCsv(makeReq({ limit: '50' }), bad.res, badNext as unknown as NextFunction);
    expect(badNext).toHaveBeenCalledWith(expect.any(ServiceValidationError));

    const ok = makeRes();
    const okNext = vi.fn();
    await controller.exportAuditCsv(makeReq({ search: 'brand' }), ok.res, okNext as unknown as NextFunction);
    expect(exportAuditCsv).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, { search: 'brand' });
    expect(ok.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(ok.headers.get('openbot-export-truncated')).toBe('5000');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');
    expect(ok.getBody()).toContain('audit.exported');
  });

  it('validates admin people search alphabet and bot summary days', async () => {
    const getAdminPeople = vi.fn().mockResolvedValue({ status: 200, account: null, data: { scope: 'foundation', people: [], nextCursor: null } });
    const getBotAdminSummary = vi.fn().mockResolvedValue({ status: 200, account: null, data: { days: 7, totals: { bots: 1 }, bots: [] } });
    const controller = new MarketingOsController({ getAdminPeople, getBotAdminSummary } as unknown as MarketingOsService);

    const badPeople = makeRes();
    const badPeopleNext = vi.fn();
    await controller.getAdminPeople(makeReq({ search: 'bad space!' }), badPeople.res, badPeopleNext as unknown as NextFunction);
    expect(badPeopleNext).toHaveBeenCalledWith(expect.any(ServiceValidationError));

    const okSummary = makeRes();
    await controller.getBotAdminSummary(makeReq({ days: '7' }), okSummary.res, vi.fn() as unknown as NextFunction);
    expect(getBotAdminSummary).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, 7);

    const badSummary = makeRes();
    const badSummaryNext = vi.fn();
    await controller.getBotAdminSummary(makeReq({ days: '14' }), badSummary.res, badSummaryNext as unknown as NextFunction);
    expect(badSummaryNext).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });
});
