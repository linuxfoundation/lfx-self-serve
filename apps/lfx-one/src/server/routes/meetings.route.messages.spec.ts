// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express from 'express';
import type { Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { respond, middleware } = vi.hoisted(() => {
  const through = () => vi.fn((_req: unknown, _res: unknown, next: () => void) => next());
  return {
    respond: vi.fn((_req: unknown, res: Response) => res.json({})),
    middleware: {
      blockDuringImpersonation: through(),
      aiRateLimiter: through(),
      meetingInviteResendRateLimiter: through(),
      meetingMessageRateLimiter: through(),
      meetingMessageTestRateLimiter: through(),
      selfResendInviteRateLimiter: through(),
      uploadBodyParser: through(),
    },
  };
});

// Every controller method answers 200, so only the middleware in front of each route is under test.
vi.mock('../controllers/meeting.controller', () => ({
  MeetingController: class {
    public constructor() {
      return new Proxy({}, { get: () => respond });
    }
  },
}));
vi.mock('../middleware/impersonation-readonly.middleware', () => ({ blockDuringImpersonation: middleware.blockDuringImpersonation }));
vi.mock('../middleware/rate-limit.middleware', () => ({
  aiRateLimiter: middleware.aiRateLimiter,
  meetingInviteResendRateLimiter: middleware.meetingInviteResendRateLimiter,
  meetingMessageRateLimiter: middleware.meetingMessageRateLimiter,
  meetingMessageTestRateLimiter: middleware.meetingMessageTestRateLimiter,
  selfResendInviteRateLimiter: middleware.selfResendInviteRateLimiter,
}));
vi.mock('../middleware/upload-body.middleware', () => ({ uploadBodyParser: middleware.uploadBodyParser }));

import router from './meetings.route';

let server: Server;
let baseUrl: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/meetings', router);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
  baseUrl = `http://127.0.0.1:${address.port}/api/meetings`;
});
afterAll(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

// [path, middleware that must run in front of the controller, middleware that must not].
const ROUTES: [string, (keyof typeof middleware)[], (keyof typeof middleware)[]][] = [
  ['/m-1/messages', ['blockDuringImpersonation', 'meetingMessageRateLimiter', 'meetingMessageTestRateLimiter'], ['meetingInviteResendRateLimiter']],
  ['/m-1/registrants/resend', ['blockDuringImpersonation', 'meetingInviteResendRateLimiter'], ['meetingMessageRateLimiter', 'meetingMessageTestRateLimiter']],
  // The single-guest resend stays as it was: no impersonation block and none of the bulk limiters.
  ['/m-1/registrants/r-1/resend', [], ['blockDuringImpersonation', 'meetingInviteResendRateLimiter', 'meetingMessageRateLimiter']],
];

describe('meeting message and bulk resend routes: impersonation block and limiters (#6840)', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(ROUTES)('POST %s', async (path, runs, skips) => {
    const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(response.status).toBe(200);
    expect(respond).toHaveBeenCalledOnce();
    for (const name of runs) expect(middleware[name], name).toHaveBeenCalledOnce();
    for (const name of skips) expect(middleware[name], name).not.toHaveBeenCalled();
  });

  it('stops at the impersonation block before any limiter spends budget', async () => {
    middleware.blockDuringImpersonation.mockImplementationOnce((_req: unknown, res: unknown) => (res as Response).status(403).json({}));
    const response = await fetch(`${baseUrl}/m-1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(response.status).toBe(403);
    expect(middleware.meetingMessageRateLimiter).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });
});
