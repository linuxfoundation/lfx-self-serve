// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY, ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getContributions } = vi.hoisted(() => ({ getContributions: vi.fn() }));

vi.mock('../services/cdp-contributions.service', () => ({
  CdpContributionsService: class {
    public getContributions = (...args: unknown[]) => getContributions(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { ServiceValidationError } from '../errors';
import { CdpContributionsController } from './cdp-contributions.controller';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme' };

function run(query: Record<string, string>) {
  const res = {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: COMPANY } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const next = vi.fn();
  const done = new CdpContributionsController().getContributions({ query } as unknown as Request, res as unknown as Response, next as unknown as NextFunction);
  return { res, next, done };
}

describe('CdpContributionsController', () => {
  beforeEach(() => {
    getContributions.mockReset();
  });

  it('answers the Repositories read for the admitted company and records the outcome', async () => {
    const value = { accountId: COMPANY.cdpId, repositories: [], commits: [] };
    getContributions.mockResolvedValue({ ok: true, outcome: 'ok', value });

    const { res, next, done } = run({ range: '730d', page: '2', size: '25' });
    await done;

    expect(getContributions).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY,
      expect.objectContaining({ dateRange: '730d', page: 2, size: 25, view: 'repositories' })
    );
    expect(res.json).toHaveBeenCalledWith(value);
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('ok');
    expect(next).not.toHaveBeenCalled();
  });

  it('sends a refusal as { code } with its status and outcome', async () => {
    getContributions.mockResolvedValue({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });

    const { res, done } = run({});
    await done;

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_VERIFY' });
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_verify');
  });

  it('answers the Commits feed', async () => {
    getContributions.mockResolvedValue({ ok: true, outcome: 'ok', value: { accountId: COMPANY.cdpId, repositories: [], commits: [] } });

    const { next, done } = run({ view: 'commits' });
    await done;

    expect(getContributions).toHaveBeenCalledWith(expect.anything(), COMPANY, expect.objectContaining({ view: 'commits' }));
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['an employee pick', { employees: 'm1' }],
    ['a roll-up company filter', { [ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM]: 'acct-1' }],
  ])('refuses %s with a validation error and reads nothing', async (_label, query) => {
    const { next, done } = run(query);
    await done;

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getContributions).not.toHaveBeenCalled();
  });
});
