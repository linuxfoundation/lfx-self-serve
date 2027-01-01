// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { isImpersonating, info, generateBrief, saveBrief, shareBrief, shareToSlack, rateBrief } = vi.hoisted(() => ({
  info: vi.fn(),
  isImpersonating: vi.fn(() => false),
  generateBrief: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
  saveBrief: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({ saved: true })),
  shareBrief: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
  shareToSlack: vi.fn(),
  rateBrief: vi.fn(),
}));

vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({ logger: { info, warning: vi.fn(), error: vi.fn(), getLastOperation: vi.fn(() => undefined) } }));
vi.mock('../controllers/weekly-brief.controller', () => ({
  WeeklyBriefController: class {
    public generateBrief = generateBrief;
    public saveBrief = saveBrief;
    public shareBrief = shareBrief;
    public shareToSlack = shareToSlack;
    public rateBrief = rateBrief;
  },
}));

const { default: router } = await import('./weekly-brief.route');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { appSession: { impersonator: { sub: 'auth0|staff' }, impersonationUser: { sub: 'auth0|target' } } });
    next();
  });
  app.use('/api/committees', router);
  app.use((error: Error, req: Request, res: Response, next: NextFunction) => apiErrorHandler(error, req, res, next));
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => vi.clearAllMocks());

describe('weekly brief router — impersonation', () => {
  const post = (action: string) => fetch(`${baseUrl}/api/committees/c1/weekly-briefs/${action}`, { method: 'POST' });

  // Allowed for staff (owner decision, 31 Dec 2026); the controller and service run both as the real caller.
  it.each([
    ['generate', generateBrief],
    ['share', shareBrief],
  ] as const)('POST %s reaches the controller while impersonating and logs both people', async (action, handler) => {
    isImpersonating.mockReturnValue(true);

    expect((await post(action)).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith(expect.anything(), 'impersonation_write', expect.any(String), {
      route: `/api/committees/:committeeId/weekly-briefs/${action}`,
      method: 'POST',
      action,
      outcome: 'allowed',
      impersonator_sub: 'auth0|staff',
      target_sub: 'auth0|target',
    });
  });

  const put = () => fetch(`${baseUrl}/api/committees/c1/weekly-briefs/current`, { method: 'PUT' });

  it('PUT current reaches the controller while impersonating and logs both people', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await put();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: true });
    expect(saveBrief).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith(expect.anything(), 'impersonation_write', expect.any(String), {
      route: '/api/committees/:committeeId/weekly-briefs/current',
      method: 'PUT',
      action: 'current',
      outcome: 'allowed',
      impersonator_sub: 'auth0|staff',
      target_sub: 'auth0|target',
    });
  });

  it('PUT current logs nothing extra otherwise', async () => {
    isImpersonating.mockReturnValue(false);

    const res = await put();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: true });
    expect(saveBrief).toHaveBeenCalledOnce();
    expect(info).not.toHaveBeenCalled();
  });

  it.each([
    ['share-slack', shareToSlack],
    ['b1/rating', rateBrief],
  ] as const)('POST %s still refuses with 403 while impersonating', async (action, handler) => {
    isImpersonating.mockReturnValue(true);

    const res = await post(action);

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('IMPERSONATION_READ_ONLY');
    expect(handler).not.toHaveBeenCalled();
  });
});
