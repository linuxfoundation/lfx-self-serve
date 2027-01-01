// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** #7814 — `GET /api/events/company-codes/mine`: the real flag gate and impersonation guard in front of the controller. */
const mocks = vi.hoisted(() => ({ isFlagEnabled: vi.fn(), list: vi.fn() }));

vi.mock('../controllers/event-service-registration.controller', () => ({ EventServiceRegistrationController: class {} }));
vi.mock('../controllers/event-payments.controller', () => ({ EventPaymentsController: class {} }));
vi.mock('../controllers/events.controller', () => ({ EventsController: class {} }));
vi.mock('../controllers/wallet-pass.controller', () => ({ WalletPassController: class {} }));
vi.mock('../middleware/rate-limit.middleware', () => ({ orgCreateRateLimiter: vi.fn() }));
vi.mock('../services/my-company-codes.service', () => ({
  MyCompanyCodesService: class {
    public list = mocks.list;
  },
}));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: mocks.isFlagEnabled }) },
}));
vi.mock('../services/logger.service', () => ({
  logger: { warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn(), getLastOperation: vi.fn() },
}));

const { apiErrorHandler } = await import('../middleware/error-handler.middleware');
const router = (await import('./events.route')).default;
const { MicroserviceError } = await import('../errors');

let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    req.impersonationActive = req.headers['x-test-impersonating'] === 'true';
    next();
  });
  app.use('/api/events', router);
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api/events/company-codes/mine`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isFlagEnabled.mockResolvedValue(true);
  mocks.list.mockResolvedValue([]);
});

describe('my company codes route (#7814)', () => {
  it('answers the codes, uncached', async () => {
    const res = await fetch(url);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ codes: [] });
  });

  it('answers 404 without the flag', async () => {
    mocks.isFlagEnabled.mockResolvedValue(false);

    expect((await fetch(url)).status).toBe(404);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('gives an impersonated session no codes', async () => {
    expect((await fetch(url, { headers: { 'x-test-impersonating': 'true' } })).status).toBe(403);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('keeps an upstream answer, which carries codes, out of the body and the logs', async () => {
    mocks.list.mockRejectedValue(
      new MicroserviceError('secret LFX-SECRETCODE', 502, 'UPSTREAM', { service: 'api_client_service', errorBody: { code: 'LFX-SECRETCODE' } })
    );

    const res = await fetch(url);

    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('LFX-SECRETCODE');
    const { logger } = await import('../services/logger.service');
    expect(JSON.stringify([...vi.mocked(logger.warning).mock.calls, ...vi.mocked(logger.error).mock.calls].map((call) => call.slice(1)))).not.toContain(
      'LFX-SECRETCODE'
    );
  });
});
