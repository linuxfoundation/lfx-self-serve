// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { isImpersonating, generateBrief, shareBrief } = vi.hoisted(() => ({
  isImpersonating: vi.fn(() => false),
  generateBrief: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
  shareBrief: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
}));

vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn(), error: vi.fn(), getLastOperation: vi.fn(() => undefined) } }));
vi.mock('../controllers/weekly-brief.controller', () => ({
  WeeklyBriefController: class {
    public generateBrief = generateBrief;
    public shareBrief = shareBrief;
  },
}));

const { default: router } = await import('./weekly-brief.route');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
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

describe('weekly brief router — generate and email while impersonating (#7927)', () => {
  const WRITES = [
    ['generate', generateBrief],
    ['share', shareBrief],
  ] as const;
  const post = (action: string) => fetch(`${baseUrl}/api/committees/c1/weekly-briefs/${action}`, { method: 'POST' });

  it.each(WRITES)('POST %s refuses with 403 before the controller is called', async (action, handler) => {
    isImpersonating.mockReturnValueOnce(true);

    const res = await post(action);

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('IMPERSONATION_READ_ONLY');
    expect(handler).not.toHaveBeenCalled();
  });

  it.each(WRITES)('POST %s reaches the controller otherwise', async (action, handler) => {
    expect((await post(action)).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });
});
