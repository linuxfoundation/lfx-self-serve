// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const resolveCdpAudience = vi.fn();
const getOverviewCompany = vi.fn();
const logView = vi.fn();

vi.mock('../helpers/cdp-audience.helper', () => ({ resolveCdpAudience: (...args: unknown[]) => resolveCdpAudience(...args) }));
vi.mock('../helpers/cdp-company-view-log.helper', () => ({ logCdpCompanyViewOnFinish: (...args: unknown[]) => logView(...args) }));
vi.mock('../services/cdp-company.service', () => ({
  CdpCompanyService: class {
    public getOverviewCompany = (...args: unknown[]) => getOverviewCompany(...args);
  },
}));

import {
  cdpEventsByParam,
  cdpGroupsByOrgUidParam,
  cdpMeetingsInfluenceByOrgUidParam,
  cdpMeetingsKpiByOrgUidParam,
  cdpMeetingsSpendByOrgUidParam,
  cdpOverviewByAccountIdParam,
  cdpOverviewByOrgUidParam,
  cdpOverviewCompanyOf,
  cdpProfileByUidParam,
  cdpProjectsByOrgUidParam,
  cdpTrainingByOrgUidParam,
  cdpTrainingStatsByOrgUidParam,
} from './require-cdp-overview.middleware';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ACCOUNT_ID = '001000000000001AAA';

function buildRes() {
  const res = {
    locals: {} as Record<string, unknown>,
    headers: {} as Record<string, string>,
    statusCode: undefined as number | undefined,
    body: undefined as unknown,
    setHeader: vi.fn((name: string, value: string) => {
      res.headers[name] = value;
      return res;
    }),
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
    once: vi.fn(),
  };
  return res as typeof res & Response;
}

async function runByAccountId(accountId: string | undefined) {
  const handler = vi.fn();
  const res = buildRes();
  const next = vi.fn();
  const req = { query: accountId === undefined ? {} : { accountId } } as unknown as Request;
  await cdpOverviewByAccountIdParam(handler)(req, res, next as unknown as NextFunction);
  return { handler, res, next };
}

describe('the Overview key resolver', () => {
  beforeEach(() => {
    resolveCdpAudience.mockReset();
    getOverviewCompany.mockReset();
    logView.mockReset();
  });

  it('passes an account id on to the old check untouched, asking nothing of the CDP audience', async () => {
    const { handler, res, next } = await runByAccountId(ACCOUNT_ID);

    expect(next).toHaveBeenCalledWith();
    expect(handler).not.toHaveBeenCalled();
    expect(resolveCdpAudience).not.toHaveBeenCalled();
    expect(getOverviewCompany).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('passes a request with no id on, for the account handler to reject', async () => {
    const { next, handler } = await runByAccountId(undefined);

    expect(next).toHaveBeenCalledWith();
    expect(handler).not.toHaveBeenCalled();
  });

  it('answers a CDP id from a non-staff caller exactly as an unknown address, before any id lookup', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'out' });

    const { handler, res, next } = await runByAccountId(CDP_ID);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ code: 'NOT_FOUND' });
    expect(handler).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(getOverviewCompany).not.toHaveBeenCalled();
    expect(res.headers['Cache-Control']).toBe('private, no-store');
  });

  it('fails closed with 503 when the audience cannot be verified', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'unverifiable' });

    const { handler, res } = await runByAccountId(CDP_ID);

    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ code: 'ROLE_GRANTS_UNAVAILABLE' });
    expect(handler).not.toHaveBeenCalled();
    expect(getOverviewCompany).not.toHaveBeenCalled();
  });

  it('refuses a staff caller a CDP id that opens no page with counts', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: false, status: 404, code: 'NOT_FOUND', outcome: 'not_found' });

    const { handler, res } = await runByAccountId(CDP_ID);

    expect(res.statusCode).toBe(404);
    expect(handler).not.toHaveBeenCalled();
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('not_found');
  });

  it('leaves the logged outcome unset for a handler that fails, so the view is logged as an error', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });
    const failure = new Error('warehouse down');
    const res = buildRes();
    const next = vi.fn();
    const handler = vi.fn(async () => {
      throw failure;
    });

    await cdpOverviewByAccountIdParam(handler)({ query: { accountId: CDP_ID } } as unknown as Request, res, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBeUndefined();
  });

  it('hands a listed company to the CDP handler for a staff caller, and never to the account path', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });

    const { handler, res, next } = await runByAccountId(CDP_ID);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY]).toEqual({ cdpId: CDP_ID, name: 'Acme' });
    expect(cdpOverviewCompanyOf(res)).toEqual({ cdpId: CDP_ID, name: 'Acme' });
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'overview');
    // The audience is asked before the id is resolved.
    expect(resolveCdpAudience.mock.invocationCallOrder[0]).toBeLessThan(getOverviewCompany.mock.invocationCallOrder[0]);
  });

  it('reads the id of the org-uid routes from the path', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'out' });
    const handler = vi.fn();
    const res = buildRes();
    const next = vi.fn();

    await cdpOverviewByOrgUidParam(handler)({ params: { orgUid: CDP_ID } } as unknown as Request, res, next as unknown as NextFunction);
    await cdpOverviewByOrgUidParam(handler)({ params: { orgUid: ACCOUNT_ID } } as unknown as Request, res, next as unknown as NextFunction);

    expect(res.statusCode).toBe(404);
    expect(next).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
  });

  it('a handler reached without the resolver is a programming error, not an open door', () => {
    expect(() => cdpOverviewCompanyOf(buildRes())).toThrow();
  });
});

describe('the Company Profile key resolver', () => {
  async function runByUid(uid: string) {
    const handler = vi.fn();
    const res = buildRes();
    const next = vi.fn();
    await cdpProfileByUidParam(handler)({ params: { uid } } as unknown as Request, res, next as unknown as NextFunction);
    return { handler, res, next };
  }

  beforeEach(() => {
    resolveCdpAudience.mockReset();
    getOverviewCompany.mockReset();
    logView.mockReset();
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });
  });

  it('hands a listed company to the CDP profile handler, logged as a Profile view', async () => {
    const { handler, res, next } = await runByUid(CDP_ID);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(cdpOverviewCompanyOf(res)).toEqual({ cdpId: CDP_ID, name: 'Acme' });
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'profile');
  });

  it('leaves an account id to the account profile read, untouched', async () => {
    const { handler, next } = await runByUid(ACCOUNT_ID);

    expect(next).toHaveBeenCalledWith();
    expect(handler).not.toHaveBeenCalled();
    expect(resolveCdpAudience).not.toHaveBeenCalled();
  });

  it('answers a CDP id outside the audience as no company, reading no profile', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'out' });
    const { handler, res } = await runByUid(CDP_ID);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ code: 'NOT_FOUND' });
    expect(handler).not.toHaveBeenCalled();
    expect(getOverviewCompany).not.toHaveBeenCalled();
  });

  it('answers an unverifiable audience check with 503 and reads no profile', async () => {
    resolveCdpAudience.mockResolvedValue({ status: 'unverifiable' });
    const { handler, res } = await runByUid(CDP_ID);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'ROLE_GRANTS_UNAVAILABLE' });
    expect(handler).not.toHaveBeenCalled();
    expect(getOverviewCompany).not.toHaveBeenCalled();
  });
});

describe('the Projects key resolver', () => {
  async function runByOrgUid(orgUid: string) {
    const handler = vi.fn();
    const res = buildRes();
    const next = vi.fn();
    await cdpProjectsByOrgUidParam(handler)({ params: { orgUid } } as unknown as Request, res, next as unknown as NextFunction);
    return { handler, res, next };
  }

  beforeEach(() => {
    resolveCdpAudience.mockReset();
    getOverviewCompany.mockReset();
    logView.mockReset();
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });
  });

  it('hands a listed company to the CDP handler, logged as a Projects view', async () => {
    const { handler, res, next } = await runByOrgUid(CDP_ID);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(cdpOverviewCompanyOf(res)).toEqual({ cdpId: CDP_ID, name: 'Acme' });
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'projects');
  });

  it('leaves an account id to the account Projects read, untouched', async () => {
    const { handler, res, next } = await runByOrgUid(ACCOUNT_ID);

    expect(next).toHaveBeenCalledWith();
    expect(handler).not.toHaveBeenCalled();
    expect(resolveCdpAudience).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('the training stats key resolver', () => {
  async function runStats(orgUid: string, query: Record<string, string>) {
    const overview = vi.fn();
    const people = vi.fn();
    const res = buildRes();
    const next = vi.fn();
    await cdpTrainingStatsByOrgUidParam(overview, people)({ params: { orgUid }, query } as unknown as Request, res, next as unknown as NextFunction);
    return { overview, people, res, next };
  }

  beforeEach(() => {
    resolveCdpAudience.mockReset();
    getOverviewCompany.mockReset();
    logView.mockReset();
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });
  });

  it('sends a read without the people view to the Overview handler, logged as an Overview view', async () => {
    const { overview, people, res } = await runStats(CDP_ID, {});

    expect(overview).toHaveBeenCalledTimes(1);
    expect(people).not.toHaveBeenCalled();
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'overview');
  });

  it('sends the people view to the People handler, logged as a People view', async () => {
    const { overview, people, res } = await runStats(CDP_ID, { view: 'people' });

    expect(people).toHaveBeenCalledTimes(1);
    expect(overview).not.toHaveBeenCalled();
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'people');
  });

  it('sends the Training & Certification view to the page handler, logged as a Training view', async () => {
    const { overview, people, res } = await runStats(CDP_ID, { view: 'training' });

    expect(people).toHaveBeenCalledTimes(1);
    expect(overview).not.toHaveBeenCalled();
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'training');
  });

  it('leaves an account id to the account read whatever the view', async () => {
    const { overview, people, next } = await runStats(ACCOUNT_ID, { view: 'people' });

    expect(next).toHaveBeenCalledWith();
    expect(overview).not.toHaveBeenCalled();
    expect(people).not.toHaveBeenCalled();
    expect(resolveCdpAudience).not.toHaveBeenCalled();
  });
});

describe('the Events and Training page key resolvers', () => {
  beforeEach(() => {
    resolveCdpAudience.mockReset();
    getOverviewCompany.mockReset();
    logView.mockReset();
    resolveCdpAudience.mockResolvedValue({ status: 'in' });
    getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme' }, outcome: 'ok' });
  });

  it.each(['accountId', 'orgUid'] as const)('answers a CDP id in :%s for the Events page, logged as an Events view', async (param) => {
    const handler = vi.fn();
    const res = buildRes();
    await cdpEventsByParam(param, handler)({ params: { [param]: CDP_ID }, query: {} } as unknown as Request, res, vi.fn() as unknown as NextFunction);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, 'events');
  });

  it.each([
    ['kpi', cdpMeetingsKpiByOrgUidParam, 'meetings'],
    ['spend', cdpMeetingsSpendByOrgUidParam, 'meetings'],
    ['influence', cdpMeetingsInfluenceByOrgUidParam, 'meetings'],
    ['groups', cdpGroupsByOrgUidParam, 'groups'],
  ] as const)(
    'answers a CDP id on the %s read, logged as a %s view, and passes the company on with its credit eligibility',
    async (_read, resolver, section) => {
      getOverviewCompany.mockResolvedValue({ ok: true, value: { cdpId: CDP_ID, name: 'Acme', creditEligible: false }, outcome: 'ok' });
      const handler = vi.fn();
      const res = buildRes();
      await resolver(handler)({ params: { orgUid: CDP_ID }, query: {} } as unknown as Request, res, vi.fn() as unknown as NextFunction);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, section);
      expect(cdpOverviewCompanyOf(res)).toEqual({ cdpId: CDP_ID, name: 'Acme', creditEligible: false });
    }
  );

  it('leaves an account id to the account Events reads, untouched', async () => {
    const handler = vi.fn();
    const next = vi.fn();
    await cdpEventsByParam('accountId', handler)(
      { params: { accountId: ACCOUNT_ID }, query: {} } as unknown as Request,
      buildRes(),
      next as unknown as NextFunction
    );

    expect(next).toHaveBeenCalledWith();
    expect(handler).not.toHaveBeenCalled();
    expect(resolveCdpAudience).not.toHaveBeenCalled();
  });

  it.each([
    [{ view: 'people' }, 'people'],
    [{ view: 'training' }, 'training'],
    [{}, 'training'],
  ])('logs the other training reads with %j as a %s view', async (query, section) => {
    const handler = vi.fn();
    const res = buildRes();
    await cdpTrainingByOrgUidParam(handler)({ params: { orgUid: CDP_ID }, query } as unknown as Request, res, vi.fn() as unknown as NextFunction);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(logView).toHaveBeenCalledWith(expect.anything(), res, CDP_ID, section);
  });
});
