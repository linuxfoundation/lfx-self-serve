// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NextFunction, Request, Response } from 'express';

const { updateAutoRenew } = vi.hoisted(() => ({ updateAutoRenew: vi.fn() }));

vi.mock('../services/enrollment.service', () => ({
  EnrollmentService: class {
    public updateAutoRenew = updateAutoRenew;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { warning: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import { ServiceValidationError } from '../errors';
import { EnrollmentController } from './enrollment.controller';

const MEMBERSHIP_ID = 'syntheticMember001';

function makeReq(id: string, autorenew: unknown = false): Request {
  return { params: { id }, body: { autorenew }, path: `/api/enrollments/${id}/auto-renew` } as unknown as Request;
}

describe('EnrollmentController.updateAutoRenew', () => {
  const controller = new EnrollmentController();
  let res: Response;
  let next: NextFunction;

  beforeEach(() => {
    vi.clearAllMocks();
    updateAutoRenew.mockResolvedValue(undefined);
    res = { status: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  it.each(['..', '.', 'a/b', `${MEMBERSHIP_ID}/..`])('rejects %j before any upstream call', async (id) => {
    await controller.updateAutoRenew(makeReq(id), res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(updateAutoRenew).not.toHaveBeenCalled();
  });

  it('passes a well-formed membership id to the service and returns 204', async () => {
    await controller.updateAutoRenew(makeReq(MEMBERSHIP_ID, true), res, next);

    expect(updateAutoRenew).toHaveBeenCalledWith(expect.anything(), MEMBERSHIP_ID, true);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });
});
