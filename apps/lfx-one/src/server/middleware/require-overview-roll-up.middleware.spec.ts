// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { OrgLensRollUpScope } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ServiceValidationError } from '../errors';

const resolveOrgLensRollUp = vi.fn();

vi.mock('../helpers/org-lens-roll-up.helper', () => ({ resolveOrgLensRollUp: (...args: unknown[]) => resolveOrgLensRollUp(...args) }));

import { overviewFamilyScopeOf, overviewRollUpByAccountIdParam } from './require-overview-roll-up.middleware';

const ROLL_UP_KEY = 'family-001000000000001AAA';
const ACCOUNT_ID = '001000000000001AAA';
const ZETA = { uid: '001000000000003AAA', accountId: '001000000000003AAA', name: 'Zeta Corp', logoUrl: null };
const ALPHA = { uid: '001000000000002AAA', accountId: '001000000000002AAA', name: 'Alpha Inc', logoUrl: null };

function rollUpScope(overrides: Partial<OrgLensRollUpScope> = {}): OrgLensRollUpScope {
  return { rollUpKey: ROLL_UP_KEY, rootUid: ACCOUNT_ID, members: [ZETA, ALPHA], complete: true, excludedCount: 0, ...overrides };
}

function buildRes() {
  const res = {
    locals: {} as Record<string, unknown>,
    headers: {} as Record<string, string>,
    setHeader: vi.fn((name: string, value: string) => {
      res.headers[name] = value;
      return res;
    }),
  };
  return res as typeof res & Response;
}

async function run(query: Record<string, unknown>, handler?: RequestHandler) {
  const res = buildRes();
  const next = vi.fn();
  const req = { query } as unknown as Request;
  await overviewRollUpByAccountIdParam(handler)(req, res, next as unknown as NextFunction);
  return { res, next };
}

describe('the Overview roll-up resolver', () => {
  beforeEach(() => {
    resolveOrgLensRollUp.mockReset();
    resolveOrgLensRollUp.mockResolvedValue(rollUpScope());
  });

  it.each([[{ accountId: ACCOUNT_ID }], [{}], [{ accountId: ['family-001000000000001AAA'] }]])(
    'passes %j on untouched, without the roll-up gate',
    async (query) => {
      const handler = vi.fn();

      const { next } = await run(query, handler);

      expect(next).toHaveBeenCalledWith();
      expect(handler).not.toHaveBeenCalled();
      expect(resolveOrgLensRollUp).not.toHaveBeenCalled();
    }
  );

  it('authorizes a family key through the roll-up gate and hands the handler the family, sorted by name', async () => {
    const handler = vi.fn();

    const { res, next } = await run({ accountId: ROLL_UP_KEY }, handler);

    expect(resolveOrgLensRollUp).toHaveBeenCalledWith(expect.anything(), ROLL_UP_KEY, 'require_overview_roll_up');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(overviewFamilyScopeOf(res)).toEqual({
      rollUpKey: ROLL_UP_KEY,
      members: [ALPHA, ZETA],
      organizations: [ALPHA, ZETA],
      coverage: { complete: true, excludedCount: 0 },
    });
  });

  it('narrows the members to the company the filter names, keeping every organization for the filter', async () => {
    const handler = vi.fn();

    const { res } = await run({ accountId: ROLL_UP_KEY, company: ZETA.accountId }, handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(overviewFamilyScopeOf(res).members).toEqual([ZETA]);
    expect(overviewFamilyScopeOf(res).organizations).toEqual([ALPHA, ZETA]);
  });

  it('carries an incomplete family through to the handler', async () => {
    resolveOrgLensRollUp.mockResolvedValue(rollUpScope({ members: [ALPHA], complete: false, excludedCount: 1 }));

    const { res } = await run({ accountId: ROLL_UP_KEY }, vi.fn());

    expect(overviewFamilyScopeOf(res).coverage).toEqual({ complete: false, excludedCount: 1 });
  });

  it.each([
    ['a company outside the roll-up', { company: '001000000000009AAA' }],
    ['an empty company', { company: '' }],
    ['a repeated company', { company: [ALPHA.accountId, ZETA.accountId] }],
  ])('refuses %s with a 400, never widening to the family', async (_label, extra) => {
    const handler = vi.fn();

    const { next } = await run({ accountId: ROLL_UP_KEY, ...extra }, handler);

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(handler).not.toHaveBeenCalled();
  });

  it('refuses a family key with a 400 after the gate on a row with no family read', async () => {
    const { res, next } = await run({ accountId: ROLL_UP_KEY });

    expect(resolveOrgLensRollUp).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(res.locals[ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY]).toBeUndefined();
  });

  it.each([403, 503])('passes the gate refusal (%i) on and never runs the handler', async (statusCode) => {
    const refusal = new MicroserviceError('refused', statusCode, 'FORBIDDEN', { operation: 'require_overview_roll_up', service: 'LFX_V2_SERVICE' });
    resolveOrgLensRollUp.mockRejectedValue(refusal);
    const handler = vi.fn();

    const { next } = await run({ accountId: ROLL_UP_KEY }, handler);

    expect(next).toHaveBeenCalledWith(refusal);
    expect(handler).not.toHaveBeenCalled();
  });

  it('throws when a family handler is reached without the resolver', () => {
    expect(() => overviewFamilyScopeOf(buildRes())).toThrow('Overview family handler reached without the roll-up resolver');
  });
});
