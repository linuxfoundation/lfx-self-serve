// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/stripe-payments.service', () => ({ StripePaymentsService: class {} }));
vi.mock('../services/access-check.service', () => ({ AccessCheckService: class {} }));
vi.mock('../helpers/formation-team.helper', () => ({ checkLfStaffMembership: vi.fn() }));
vi.mock('../services/logger.service', () => ({ logger: { startOperation: vi.fn(() => 1), success: vi.fn() } }));

import type { NextFunction, Request, Response } from 'express';

import { checkLfStaffMembership } from '../helpers/formation-team.helper';
import type { AccessCheckService } from '../services/access-check.service';
import type { StripePaymentsService } from '../services/stripe-payments.service';
import { EventPaymentsController } from './event-payments.controller';

const getReconciliation = vi.fn();
const payments = { isEnabled: vi.fn(), getReconciliation } as unknown as StripePaymentsService;

const call = async (query: Record<string, unknown>) => {
  const json = vi.fn();
  const next = vi.fn() as unknown as NextFunction;
  await new EventPaymentsController(payments, {} as AccessCheckService).getReconciliation(
    { query } as unknown as Request,
    { json } as unknown as Response,
    next
  );
  return { json, next: next as unknown as ReturnType<typeof vi.fn> };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(payments.isEnabled).mockResolvedValue(true);
  vi.mocked(checkLfStaffMembership).mockResolvedValue(true);
});

describe('EventPaymentsController.getReconciliation', () => {
  it('is a 404 while the flag is off', async () => {
    vi.mocked(payments.isEnabled).mockResolvedValue(false);
    const { next } = await call({ eventCode: 'EVT1', month: '2027-03' });
    expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 404 });
    expect(getReconciliation).not.toHaveBeenCalled();
  });

  it('is a 403 for a caller who is not LF staff', async () => {
    vi.mocked(checkLfStaffMembership).mockResolvedValue(false);
    const { next } = await call({ eventCode: 'EVT1', month: '2027-03' });
    expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 403 });
    expect(getReconciliation).not.toHaveBeenCalled();
  });

  it('is a 400 for a missing or malformed query and never reads Stripe', async () => {
    for (const query of [{}, { eventCode: 'EVT1', month: '2027-13' }, { eventCode: ['a', 'b'], month: '2027-03' }]) {
      const { next } = await call(query);
      expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 400 });
    }
    expect(getReconciliation).not.toHaveBeenCalled();
  });

  it('answers staff with the reconciliation', async () => {
    getReconciliation.mockResolvedValue({ eventCode: 'EVT1', month: '2027-03', rows: [] });
    const { json, next } = await call({ eventCode: 'EVT1', month: '2027-03' });
    expect(json).toHaveBeenCalledWith({ eventCode: 'EVT1', month: '2027-03', rows: [] });
    expect(next).not.toHaveBeenCalled();
  });
});
