// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/event-company-codes.service', () => ({ EventCompanyCodesService: class {} }));
vi.mock('../services/launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({}) } }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { EventCompanyCodesController } from './event-company-codes.controller';

const KEY = '0b9f6a1e-4c1d-4e0a-9d7e-111111111111';
const CODE = 'LFX-SECRETSECRET1';
const BODY = { companyUid: '0014100000Te2QKAAZ', companyName: 'Example Corp', method: 'percent', value: 100, capacity: 5, expiresOn: '2027-03-31' };

const service = { list: vi.fn(), create: vi.fn(), addUses: vi.fn(), extendExpiry: vi.fn() };
const flags = { isFlagEnabled: vi.fn() };
const controller = new EventCompanyCodesController(service, flags);

function call(body: unknown = BODY, headers: Record<string, string> = { 'Idempotency-Key': KEY }) {
  const req = {
    params: { foundationSlug: 'acme', eventId: 'evt-1' },
    body,
    header: (name: string) => headers[name],
  } as never;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  return { req, res, next: vi.fn() };
}

function upstream(status: number, code: string, retryAfter?: string): MicroserviceError {
  return MicroserviceError.fromMicroserviceResponse(status, 'upstream', { code, message: 'upstream detail', retryAfter }, 'api_client_service', '/p', 'op');
}

/** Every argument of every log call, as one string. */
function logged(): string {
  return JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((args: unknown[]) => args.slice(1))));
}

describe('EventCompanyCodesController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.isFlagEnabled.mockResolvedValue(true);
  });

  it('answers 404 without the flag, before any upstream call, and is never cached', async () => {
    flags.isFlagEnabled.mockResolvedValue(false);
    const { req, res, next } = call();
    await controller.requireOffered(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(flags.isFlagEnabled).toHaveBeenCalledWith(req, 'event-company-codes', false);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(service.list).not.toHaveBeenCalled();
    expect(service.create).not.toHaveBeenCalled();
  });

  it('lets a flagged caller through', async () => {
    const { req, res, next } = call();
    await controller.requireOffered(req, res as never, next);
    expect(next).toHaveBeenCalledWith();
  });

  it('forwards the Idempotency-Key and only the named fields, and never logs the code', async () => {
    service.create.mockResolvedValue({ companyName: 'Example Corp', code: CODE });
    const { req, res, next } = call({ ...BODY, event_slug: 'spoofed', eventName: 'spoofed' });
    await controller.create(req, res as never, next);
    expect(service.create).toHaveBeenCalledWith(req, { foundationSlug: 'acme', eventId: 'evt-1' }, KEY, BODY);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ companyName: 'Example Corp', code: CODE });
    expect(logged()).not.toContain(CODE);
  });

  it.each([
    ['a missing key', BODY, {}],
    ['no company', { ...BODY, companyUid: 'short' }, undefined],
    ['a percentage above 100', { ...BODY, value: 101 }, undefined],
    ['an amount with three decimals', { ...BODY, method: 'amount', value: 1.005 }, undefined],
    ['zero uses', { ...BODY, capacity: 0 }, undefined],
    ['fractional uses', { ...BODY, capacity: 1.5 }, undefined],
    ['a date in another shape', { ...BODY, expiresOn: '31/03/2027' }, undefined],
  ])('refuses %s without calling the service', async (_name, body, headers) => {
    const { req, res, next } = call(body, headers);
    await controller.create(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(service.create).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'invalid_request', "Check the expiry date: it can't be earlier than today in the event's time zone. Also check the discount and number of uses."],
    [403, 'impersonation_not_allowed', "You don't have permission to issue codes for this event."],
    [404, 'not_found', "Company codes aren't available for this event."],
    [409, 'idempotency_conflict', 'This code was already requested with different details.'],
    [429, 'rate_limited', 'Too many tries. Wait a minute and try again.'],
    [503, 'upstream_unavailable', "We couldn't reach the registration system. Try again shortly."],
  ])('passes an upstream %i through with our copy', async (status, code, message) => {
    service.create.mockRejectedValue(upstream(status, code));
    const { req, res, next } = call();
    await controller.create(req, res as never, next);
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith({ error: message, code });
    expect(next).not.toHaveBeenCalled();
    expect(logged()).not.toContain('upstream detail');
  });

  it("passes the list's 403 through, so the panel hides", async () => {
    service.list.mockRejectedValue(upstream(403, 'forbidden'));
    const { req, res, next } = call();
    await controller.list(req, res as never, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves a warehouse failure to the error handler', async () => {
    const warehouse = new MicroserviceError('unavailable', 503, 'UNAVAILABLE', { service: 'snowflake' });
    service.list.mockRejectedValue(warehouse);
    const { req, res, next } = call();
    await controller.list(req, res as never, next);
    expect(next).toHaveBeenCalledWith(warehouse);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('hands any other failure to the error handler', async () => {
    const boom = new Error('boom');
    service.list.mockRejectedValue(boom);
    const { req, res, next } = call();
    await controller.list(req, res as never, next);
    expect(next).toHaveBeenCalledWith(boom);
  });

  it('adds uses with the key, the code UID and a whole number of uses', async () => {
    service.addUses.mockResolvedValue({ uid: KEY, capacity: 9 });
    const { req, res, next } = call({ capacity: 9 });
    (req as { params: Record<string, string> }).params['codeUid'] = KEY;
    await controller.addUses(req, res as never, next);
    expect(service.addUses).toHaveBeenCalledWith(req, { foundationSlug: 'acme', eventId: 'evt-1' }, KEY, KEY, 9);
    expect(res.json).toHaveBeenCalledWith({ uid: KEY, capacity: 9 });
  });

  it.each([{ capacity: 0 }, { capacity: 1.5 }, {}])('refuses adding uses with %j', async (body) => {
    const { req, res, next } = call(body);
    (req as { params: Record<string, string> }).params['codeUid'] = KEY;
    await controller.addUses(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(service.addUses).not.toHaveBeenCalled();
  });

  it('says why uses could not be added', async () => {
    service.addUses.mockRejectedValue(upstream(409, 'capacity_below_in_use'));
    const { req, res, next } = call({ capacity: 9 });
    (req as { params: Record<string, string> }).params['codeUid'] = KEY;
    await controller.addUses(req, res as never, next);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: "That's fewer than the uses already taken or held.", code: 'capacity_below_in_use' });
  });

  const extend = (body: Record<string, unknown>) => {
    const request = call(body);
    (request.req as { params: Record<string, string> }).params['codeUid'] = KEY;
    return request;
  };

  it('extends an expiry with the key, the code UID and the new date', async () => {
    service.extendExpiry.mockResolvedValue({ uid: KEY, expiresOn: '2027-04-30' });
    const { req, res, next } = extend({ expiresOn: '2027-04-30' });
    await controller.extendExpiry(req, res as never, next);
    expect(service.extendExpiry).toHaveBeenCalledWith(req, { foundationSlug: 'acme', eventId: 'evt-1' }, KEY, KEY, '2027-04-30');
    expect(res.json).toHaveBeenCalledWith({ uid: KEY, expiresOn: '2027-04-30' });
  });

  it.each([{ expiresOn: '30/04/2027' }, { expiresOn: 20270430 }, {}])('refuses extending with %j', async (body) => {
    const { req, res, next } = extend(body);
    await controller.extendExpiry(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(service.extendExpiry).not.toHaveBeenCalled();
  });

  it.each([
    ['expiry_not_later', 'Pick a date after the current expiry date.'],
    ['expiry_after_event_end', "The code can't expire after the event ends."],
  ])('says why an expiry could not be extended: %s', async (code, message) => {
    service.extendExpiry.mockRejectedValue(upstream(409, code));
    const { req, res, next } = extend({ expiresOn: '2027-04-30' });
    await controller.extendExpiry(req, res as never, next);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: message, code });
  });

  it.each([
    ['a UID', KEY, { codeUid: KEY }],
    ['anything else', 'SECRET-CODE', {}],
  ])('passes on the existing code of a second issue only when it is %s', async (_name, uid, forwarded) => {
    service.create.mockRejectedValue(
      MicroserviceError.fromMicroserviceResponse(409, 'upstream', { code: 'company_code_exists', uid }, 'api_client_service', '/p', 'op')
    );
    const { req, res, next } = call();
    await controller.create(req, res as never, next);
    expect(res.json).toHaveBeenCalledWith({ error: expect.any(String), code: 'company_code_exists', ...forwarded });
  });
});
