// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getProjects } = vi.hoisted(() => ({ getProjects: vi.fn() }));

vi.mock('../services/cdp-projects.service', () => ({
  CdpProjectsService: class {
    public getProjects = (...args: unknown[]) => getProjects(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { ServiceValidationError } from '../errors';
import { CdpProjectsController } from './cdp-projects.controller';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme' };

function run(query: Record<string, string>) {
  const res = {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: COMPANY } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const next = vi.fn();
  const done = new CdpProjectsController().getProjects({ query } as unknown as Request, res as unknown as Response, next as unknown as NextFunction);
  return { res, next, done };
}

describe('CdpProjectsController', () => {
  beforeEach(() => {
    getProjects.mockReset();
  });

  it('answers the default list for the admitted company and records the outcome', async () => {
    const value = { orgSlug: COMPANY.cdpId, orgName: 'Acme', dataUpdatedAt: '2026-12-01T00:00:00.000Z', projects: [] };
    getProjects.mockResolvedValue({ ok: true, value, outcome: 'ok' });

    // The page's own `orgName` is ignored: the name comes from the admitted company.
    const { res, next, done } = run({ orgName: 'Someone else' });
    await done;

    expect(getProjects).toHaveBeenCalledWith(expect.anything(), COMPANY);
    expect(res.json).toHaveBeenCalledWith(value);
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('ok');
    expect(next).not.toHaveBeenCalled();
  });

  it('sends a refusal as { code } with its status and outcome', async () => {
    getProjects.mockResolvedValue({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });

    const { res, done } = run({});
    await done;

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_VERIFY' });
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_verify');
  });

  it.each(['slugs', 'orgScope', 'teamMembers', 'company'])('refuses the account-only %s parameter with 400, reading nothing', async (param) => {
    const { next, done } = run({ [param]: 'x' });
    await done;

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getProjects).not.toHaveBeenCalled();
  });
});
