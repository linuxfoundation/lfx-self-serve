// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCdpGroups, getCdpGroupEmployees } = vi.hoisted(() => ({ getCdpGroups: vi.fn(), getCdpGroupEmployees: vi.fn() }));

vi.mock('../services/org-lens-training.service', () => ({
  OrgLensTrainingService: class {
    public getCdpGroups = (...args: unknown[]) => getCdpGroups(...args);
    public getCdpGroupEmployees = (...args: unknown[]) => getCdpGroupEmployees(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { ServiceValidationError } from '../errors';
import { CdpTrainingController } from './cdp-training.controller';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme' };
const DRAWER_QUERY = { groupBy: 'course', groupValue: 'kcna', tab: 'certifications', status: 'completed' };

function response() {
  return {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: COMPANY } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
}

describe('CdpTrainingController', () => {
  beforeEach(() => {
    getCdpGroups.mockReset();
    getCdpGroupEmployees.mockReset();
  });

  it('reads the group table of the admitted company', async () => {
    const value = { data: [], total: 0, totals: { people: 0, coursesTaken: 0, completed: 0, inProgress: 0 } };
    getCdpGroups.mockResolvedValue(value);
    const res = response();

    await new CdpTrainingController().getGroups(
      { query: { groupBy: 'course', tab: 'trainings' } } as unknown as Request,
      res as unknown as Response,
      vi.fn() as unknown as NextFunction
    );

    expect(getCdpGroups).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY.cdpId,
      expect.anything(),
      expect.objectContaining({ groupBy: 'course', tab: 'trainings' })
    );
    expect(res.json).toHaveBeenCalledWith(value);
  });

  it('passes on a group value the table does not have as a 400, not as a failed read', async () => {
    getCdpGroupEmployees.mockRejectedValue(ServiceValidationError.forField('groupValue', 'groupValue is not a group of this table'));
    const res = response();
    const next = vi.fn();

    await new CdpTrainingController().getGroupEmployees(
      { query: DRAWER_QUERY } as unknown as Request,
      res as unknown as Response,
      next as unknown as NextFunction
    );

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(res.status).not.toHaveBeenCalled();
  });

  it('answers any other failure as 503 SECTION_COULD_NOT_LOAD', async () => {
    getCdpGroupEmployees.mockRejectedValue(new Error('Object does not exist: CDP_PEOPLE_ALL_RANGES'));
    const res = response();

    await new CdpTrainingController().getGroupEmployees(
      { query: DRAWER_QUERY } as unknown as Request,
      res as unknown as Response,
      vi.fn() as unknown as NextFunction
    );

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_load');
  });
});
