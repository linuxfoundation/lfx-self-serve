// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/stripe-payments.service', () => ({ StripePaymentsService: class {} }));
vi.mock('../services/logger.service', () => ({ logger: { startOperation: vi.fn(() => 1), success: vi.fn() } }));

import type { NextFunction, Request, Response } from 'express';

import type { StripePaymentsService } from '../services/stripe-payments.service';
import { StripeWebhookController } from './stripe-webhook.controller';

const run = async (payments: Partial<StripePaymentsService>) => {
  const json = vi.fn();
  const res = { status: vi.fn(() => ({ json })) } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  const req = { body: Buffer.from('{}'), header: () => 't=1,v1=sig' } as unknown as Request;
  await new StripeWebhookController(payments as StripePaymentsService).handle(req, res, next);
  return { res, next, json };
};

describe('StripeWebhookController', () => {
  it('answers 200 once the event is verified and handled', async () => {
    const { res, json, next } = await run({
      verifyWebhook: vi.fn(() => ({ id: 'e', type: 'x', data: { object: {} } })),
      handleWebhookEvent: vi.fn(async () => 'processed' as const),
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ received: true, outcome: 'processed' });
    expect(next).not.toHaveBeenCalled();
  });

  it('hands a bad signature to the error handler and acts on nothing', async () => {
    const error = new Error('bad signature');
    const handleWebhookEvent = vi.fn();
    const { next, res } = await run({
      verifyWebhook: vi.fn(() => {
        throw error;
      }),
      handleWebhookEvent,
    });
    expect(next).toHaveBeenCalledWith(error);
    expect(handleWebhookEvent).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});
