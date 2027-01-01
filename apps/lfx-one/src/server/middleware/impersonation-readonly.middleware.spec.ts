// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express, { Router } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { logger, isImpersonating } = vi.hoisted(() => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), getLastOperation: vi.fn(() => undefined) },
  isImpersonating: vi.fn(() => true),
}));

vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({ logger }));

const { auditImpersonatedWrite, blockDuringImpersonation } = await import('./impersonation-readonly.middleware');
const { apiErrorHandler } = await import('./error-handler.middleware');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  const projects = Router();
  projects.put('/:uid/permissions/:username', blockDuringImpersonation);
  projects.delete('/:uid/permissions/:username', blockDuringImpersonation);
  projects.patch('/:uid/permissions/:username', auditImpersonatedWrite, (_req, res) => res.json({}));
  app.use((req, _res, next) => {
    Object.assign(req, { appSession: { impersonator: { sub: 'auth0|staff' }, impersonationUser: { sub: 'auth0|target' } } });
    next();
  });
  app.use('/api/projects', projects);

  const meetings = Router();
  meetings.post('/:uid/messages', blockDuringImpersonation);
  app.use('/api/meetings', meetings);

  // The EasyCLA router guards with `router.use`, so there is no matched route to name.
  const scoped = Router({ mergeParams: true });
  scoped.use(blockDuringImpersonation);
  app.use('/api/projects/:projectUid/easycla', scoped);

  app.use(apiErrorHandler);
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

/** The middleware's own log call; the error handler logs the refusal separately. */
const blockLog = (): Record<string, unknown> => logger.warning.mock.calls.find((call) => call[1] === 'impersonation_readonly')![3];

describe('blockDuringImpersonation logging (#7901)', () => {
  it.each([
    ['PUT', 'jane.doe'],
    ['DELETE', 'jane.doe%40example.com'],
  ])('logs the route pattern and project uid for a refused %s, and no username or email', async (method, username) => {
    const response = await fetch(`${baseUrl}/api/projects/project-1/permissions/${username}`, { method });

    expect(response.status).toBe(403);
    expect(blockLog()).toMatchObject({
      route: '/api/projects/:uid/permissions/:username',
      project_uid: 'project-1',
      action: 'permissions',
      method,
      outcome: 'blocked',
    });
    expect(blockLog()).not.toHaveProperty('path');
    expect(JSON.stringify(blockLog())).not.toMatch(/jane|example\.com/);
  });

  it('keeps the username out of the error it raises', async () => {
    await fetch(`${baseUrl}/api/projects/project-1/permissions/jane.doe`, { method: 'PUT' });

    const refusal = logger.warning.mock.calls.find((call) => call[1] !== 'impersonation_readonly')![3];
    expect((refusal['err'] as { path?: string }).path).toBe('/api/projects/:uid/permissions/:username');
  });

  it('does not call a meeting uid a project uid', async () => {
    await fetch(`${baseUrl}/api/meetings/meeting-1/messages`, { method: 'POST' });

    expect(blockLog()).toMatchObject({ route: '/api/meetings/:uid/messages' });
    expect(blockLog()).not.toHaveProperty('project_uid');
  });

  it('falls back to the router base when no route matched', async () => {
    await fetch(`${baseUrl}/api/projects/project-1/easycla/cla-groups/jane.doe`, { method: 'POST' });

    expect(blockLog()).toMatchObject({ route: '/api/projects/project-1/easycla', project_uid: 'project-1', action: 'easycla' });
    expect(JSON.stringify(blockLog())).not.toContain('jane');
  });
});

describe('auditImpersonatedWrite', () => {
  const patch = () => fetch(`${baseUrl}/api/projects/project-1/permissions/jane.doe`, { method: 'PATCH' });

  it('lets the write through and logs both people against the route pattern', async () => {
    expect((await patch()).status).toBe(200);

    expect(logger.info).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'impersonation_write', expect.any(String), {
      route: '/api/projects/:uid/permissions/:username',
      project_uid: 'project-1',
      method: 'PATCH',
      action: 'permissions',
      outcome: 'allowed',
      impersonator_sub: 'auth0|staff',
      target_sub: 'auth0|target',
    });
    expect(JSON.stringify(logger.info.mock.calls[0].slice(1))).not.toContain('jane');
  });

  it('does nothing when not impersonating', async () => {
    isImpersonating.mockReturnValueOnce(false);

    expect((await patch()).status).toBe(200);

    expect(logger.info).not.toHaveBeenCalled();
    expect(logger.warning).not.toHaveBeenCalled();
  });
});
