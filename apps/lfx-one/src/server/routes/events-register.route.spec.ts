// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** Router and controller coverage for native registration (#6529): writes are blocked while impersonating, the session supplies the identity. */

const handler = vi.fn((_req: express.Request, res: express.Response) => {
  res.status(200).json({ ok: true });
});

vi.mock('../controllers/events.controller', () => ({
  EventsController: class {
    public registerForEvent = handler;
    public getRegistrationSetup = handler;
  },
}));
let impersonatingStub = false;
vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => impersonatingStub }));
vi.mock('../services/logger.service', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => Date.now()), success: vi.fn() },
}));

const eventsRouter = (await import('./events.route')).default;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/events', eventsRouter);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express identifies an error handler by its four parameters.
  app.use((err: { statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.statusCode ?? 500).json({ blocked: true });
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  impersonatingStub = false;
});

describe('events router: native registration', () => {
  it('routes POST /:slug/register to the controller', async () => {
    const res = await fetch(`${baseUrl}/api/events/test-one-page-form-2027/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('blocks the write while impersonating, but not the read-only setup', async () => {
    impersonatingStub = true;
    const blocked = await fetch(`${baseUrl}/api/events/test-one-page-form-2027/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(blocked.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();

    const setup = await fetch(`${baseUrl}/api/events/test-one-page-form-2027/register/setup`);
    expect(setup.status).toBe(200);
  });
});
