// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { MarketingOsService } from '../services/marketing-os.service';
import { redactPersonPath } from '../utils/redact-person-path.util';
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

  it('asks for both dates of compute usage, and downloads it as a CSV', async () => {
    const adminJson = vi.fn().mockResolvedValue({ status: 200, account: null, data: { rows: [] } });
    const exportComputeCsv = vi.fn().mockResolvedValue({ csv: 'day_utc,person\n' });
    const controller = new MarketingOsController({ adminJson, exportComputeCsv } as unknown as MarketingOsService);
    for (const query of [{}, { from: '2026-12-01' }, { from: '2026-12-30', to: '2026-12-01' }]) {
      const next = vi.fn();
      await controller.getComputeUsage(makeReq(query), makeRes().res, next as unknown as NextFunction);
      await controller.exportComputeCsv(makeReq(query), makeRes().res, next as unknown as NextFunction);
      expect(next).toHaveBeenCalledTimes(2);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    }
    expect(adminJson).not.toHaveBeenCalled();
    expect(exportComputeCsv).not.toHaveBeenCalled();

    const range = { from: '2026-12-01', to: '2026-12-30' };
    await controller.getComputeUsage(makeReq(range), makeRes().res, vi.fn() as unknown as NextFunction);
    expect(adminJson).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, '/api/admin/computer-usage', 'GET', { search: range });
    const file = makeRes();
    await controller.exportComputeCsv(makeReq(range), file.res, vi.fn() as unknown as NextFunction);
    expect(file.headers.get('content-disposition')).toBe('attachment; filename="computer-usage-2026-12-01-to-2026-12-30.csv"');
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    expect(file.getBody()).toBe('day_utc,person\n');
  });

  it('sends only a small object as new limits', async () => {
    const adminJson = vi.fn().mockResolvedValue({ status: 200, account: null, data: { revision: 2 } });
    const controller = new MarketingOsController({ adminJson } as unknown as MarketingOsService);
    for (const [body, refusal] of [
      [[], 400],
      ['awake', 400],
      [{ awake: 'x'.repeat(2_100) }, 413],
    ] as const) {
      const next = vi.fn();
      await controller.saveComputerLimits({ ...makeReq(), body } as unknown as Request, makeRes().res, next as unknown as NextFunction);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: refusal }));
    }
    expect(adminJson).not.toHaveBeenCalled();
    await controller.saveComputerLimits({ ...makeReq(), body: { awake: 3 } } as unknown as Request, makeRes().res, vi.fn() as unknown as NextFunction);
    expect(adminJson).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, '/api/admin/computer-limits', 'PUT', { body: { awake: 3 } });
  });

  it('only stops a computer named by a UUID', async () => {
    const adminJson = vi.fn().mockResolvedValue({ status: 200, account: null, data: {} });
    const controller = new MarketingOsController({ adminJson } as unknown as MarketingOsService);
    const next = vi.fn();
    const bad = { ...makeReq(), params: { projectUid: PROJECT_UID, id: '../limits' } } as unknown as Request;
    await controller.stopComputer(bad, makeRes().res, next as unknown as NextFunction);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(adminJson).not.toHaveBeenCalled();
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

  it.each([
    ['saveOrgAssignments', 'assignments', 'PUT'],
    ['removeOrgPerson', 'remove', 'POST'],
    ['reactivateOrgPerson', 'reactivate', 'POST'],
  ] as const)('accepts dotted LFIDs in %s', async (handler, action, method) => {
    const adminJson = vi.fn().mockResolvedValue({ status: 200, account: 'acct-1', data: {} });
    const controller = new MarketingOsController({ adminJson } as unknown as MarketingOsService);
    const req = makeReq();
    req.params['personId'] = 'sample.user-1';
    req.body = {};
    const next = vi.fn();
    await controller[handler](req, makeRes().res, next);
    expect(next).not.toHaveBeenCalled();
    expect(adminJson).toHaveBeenCalledWith(req, PROJECT_UID, `/api/admin/org/people/sample.user-1/${action}`, method, { body: {} });
  });

  it.each(['', '.', '..', 'sample/user', 'sample%2Fuser', 'sample user', 'x'.repeat(256)])(
    'rejects invalid person paths before forwarding (%s)',
    async (value) => {
      const adminJson = vi.fn();
      const controller = new MarketingOsController({ adminJson } as unknown as MarketingOsService);
      const req = makeReq();
      req.params['personId'] = value;
      const next = vi.fn();
      await controller.removeOrgPerson(req, makeRes().res, next);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(adminJson).not.toHaveBeenCalled();
    }
  );

  it('still rejects dotted chat IDs', async () => {
    const getMessages = vi.fn();
    const controller = new MarketingOsController({ getMessages } as unknown as MarketingOsService);
    const req = makeReq({ agentId: 'agent' });
    req.params['threadId'] = 'sample.user';
    const next = vi.fn();
    await controller.getMessages(req, makeRes().res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getMessages).not.toHaveBeenCalled();
  });

  it('rejects malformed ids, non-object bodies, and oversized bodies across Packet 02 admin and connections routes', async () => {
    const controller = new MarketingOsController({ adminJson: vi.fn() } as unknown as MarketingOsService);
    const badIdCases: { name: string; fn: (req: Request, res: Response, next: NextFunction) => void; params: Record<string, string> }[] = [
      { name: 'revokeCredential', fn: controller.revokeCredential, params: { projectUid: PROJECT_UID, id: '../evil' } },
      { name: 'removeBoundaryRule', fn: controller.removeBoundaryRule, params: { projectUid: PROJECT_UID, id: 'bad/id' } },
      { name: 'patchApprovalRule', fn: controller.patchApprovalRule, params: { projectUid: PROJECT_UID, id: 'a..b' } },
      { name: 'probeComputer', fn: controller.probeComputer, params: { projectUid: PROJECT_UID, id: 'bad id' } },
      { name: 'probePlugin', fn: controller.probePlugin, params: { projectUid: PROJECT_UID, key: 'x/y' } },
      { name: 'patchSkill', fn: controller.patchSkill, params: { projectUid: PROJECT_UID, id: '../s' } },
      { name: 'saveOrgAssignments', fn: controller.saveOrgAssignments, params: { projectUid: PROJECT_UID, personId: 'a/b' } },
      { name: 'acceptOrgInvite', fn: controller.acceptOrgInvite, params: { projectUid: PROJECT_UID, id: 'a/b' } },
      { name: 'testConnection', fn: controller.testConnection, params: { projectUid: PROJECT_UID, key: '../p' } },
    ];
    for (const tc of badIdCases) {
      const { res } = makeRes();
      const next = vi.fn();
      const req = {
        params: tc.params,
        query: {},
        body: {},
        headers: {},
        log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        get: () => undefined,
      } as unknown as Request;
      await tc.fn(req, res, next as unknown as NextFunction);
      expect(next, tc.name).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    }

    const bodyHandlers: { name: string; fn: (req: Request, res: Response, next: NextFunction) => void }[] = [
      { name: 'addCredential', fn: controller.addCredential },
      { name: 'addBoundaryRule', fn: controller.addBoundaryRule },
      { name: 'saveEmailSettings', fn: controller.saveEmailSettings },
      { name: 'addPlugin', fn: controller.addPlugin },
      { name: 'addSkill', fn: controller.addSkill },
      { name: 'createOrgInvite', fn: controller.createOrgInvite },
    ];
    const huge = { pad: 'x'.repeat(40_000) };
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    for (const tc of bodyHandlers) {
      const nonObjNext = vi.fn();
      await tc.fn(
        { params: { projectUid: PROJECT_UID }, query: {}, body: ['not-an-object'], headers: {}, log, get: () => undefined } as unknown as Request,
        makeRes().res,
        nonObjNext as unknown as NextFunction
      );
      expect(nonObjNext, `${tc.name} non-object`).toHaveBeenCalledWith(expect.any(ServiceValidationError));

      const hugeNext = vi.fn();
      await tc.fn(
        { params: { projectUid: PROJECT_UID }, query: {}, body: huge, headers: {}, log, get: () => undefined } as unknown as Request,
        makeRes().res,
        hugeNext as unknown as NextFunction
      );
      expect(hugeNext, `${tc.name} oversized`).toHaveBeenCalledWith(expect.any(MicroserviceError));
    }
  });

  it('redacts Marketing OS admin person path segments and search queries in request logs', () => {
    // The shared logger uses [person] on newer branches and [redacted] on older ones.
    const path = '/api/marketing-os/projects/p1/admin';
    const person = redactPersonPath(path + '/org/people/jane.doe');
    const search = redactPersonPath(path + '/audit-events?limit=50&search=jane%40example.org&from=2026-01-01');
    expect([path + '/org/people/[person]', path + '/org/people/[redacted]']).toContain(person);
    expect(['[person]', '[redacted]'].map((mask) => path + '/audit-events?limit=50&search=' + mask + '&from=2026-01-01')).toContain(search);
  });
});
