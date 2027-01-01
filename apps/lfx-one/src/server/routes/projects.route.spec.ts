// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The route's import graph reaches Angular's partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { roleGate, gate, getProjectBySlug, getSummary, getList, getOrgLensLinks, exportCsv, updateFormationRecord, isImpersonating, writes } = vi.hoisted(
  () => ({
    writes: Object.fromEntries(
      [
        'addUserToProjectPermissions',
        'updateUserPermissionRole',
        'removeUserFromProjectPermissions',
        'updateProjectStaff',
        'createProjectDocument',
        'uploadProjectDocument',
        'updateProjectDocument',
        'deleteProjectDocument',
      ].map((name) => [name, vi.fn((_req: unknown, res: Response) => res.json({ handler: name }))])
    ),
    roleGate: vi.fn(),
    gate: vi.fn(),
    getProjectBySlug: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'project' })),
    getSummary: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'summary' })),
    getList: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'list' })),
    getOrgLensLinks: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'org-lens-links' })),
    exportCsv: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'export' })),
    updateFormationRecord: vi.fn((_req: unknown, res: Response) => res.json({ handler: 'formation-record' })),
    isImpersonating: vi.fn(() => false),
  })
);

vi.mock('../controllers/project.controller', () => ({
  ProjectController: class {
    public getProjectBySlug = getProjectBySlug;
    public updateFormationRecord = updateFormationRecord;
    public addUserToProjectPermissions = writes['addUserToProjectPermissions'];
    public updateUserPermissionRole = writes['updateUserPermissionRole'];
    public removeUserFromProjectPermissions = writes['removeUserFromProjectPermissions'];
    public updateProjectStaff = writes['updateProjectStaff'];
    public createProjectDocument = writes['createProjectDocument'];
    public uploadProjectDocument = writes['uploadProjectDocument'];
    public updateProjectDocument = writes['updateProjectDocument'];
    public deleteProjectDocument = writes['deleteProjectDocument'];
  },
}));
vi.mock('../controllers/project-participating-orgs.controller', () => ({
  ProjectParticipatingOrgsController: class {
    public getSummary = getSummary;
    public getList = getList;
    public getOrgLensLinks = getOrgLensLinks;
    public export = exportCsv;
  },
}));
vi.mock('../middleware/require-dashboard-access.middleware', () => ({
  requireExecutiveOrLFStaff: roleGate,
}));
vi.mock('../middleware/require-project-participating-orgs-access.middleware', () => ({
  requireProjectParticipatingOrgsAccess: gate,
}));
vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating(), getEffectiveSub: () => 'synthetic-sub' }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
    getLastOperation: vi.fn(() => undefined),
  },
}));

const router = (await import('./projects.route')).default;
const { logger } = await import('../services/logger.service');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;
beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { appSession: { impersonator: { sub: 'auth0|staff' }, impersonationUser: { sub: 'auth0|target' } } });
    next();
  });
  app.use('/api/projects', router);
  // Mounted as `server.ts` does, which leaves the handler a `req.path` of `/`.
  app.use('/api/*', apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
  baseUrl = `http://127.0.0.1:${address.port}`;
});
afterAll(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

const PATHS = [
  ['/synthetic-project/participating-orgs/summary', 'summary'],
  ['/synthetic-project/participating-orgs/export', 'export'],
  ['/synthetic-project/participating-orgs/org-lens-links', 'org-lens-links'],
  ['/synthetic-project/participating-orgs', 'list'],
] as const;

describe('participating-orgs routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    roleGate.mockImplementation((_req: Request, _res: Response, next: NextFunction) => next());
  });

  it.each(PATHS)('%s is denied by the role gate before the viewer gate runs', async (path) => {
    roleGate.mockImplementation((_req: Request, res: Response) => res.status(403).json({ denied: true }));

    const response = await fetch(`${baseUrl}/api/projects${path}`);

    expect(response.status).toBe(403);
    expect(roleGate).toHaveBeenCalledOnce();
    expect(gate).not.toHaveBeenCalled();
    expect(getSummary).not.toHaveBeenCalled();
    expect(getList).not.toHaveBeenCalled();
    expect(getOrgLensLinks).not.toHaveBeenCalled();
    expect(exportCsv).not.toHaveBeenCalled();
  });

  it.each(PATHS)('%s never reaches its handler when the gate denies', async (path) => {
    gate.mockImplementation((_req: Request, res: Response) => res.status(403).json({ denied: true }));

    const response = await fetch(`${baseUrl}/api/projects${path}`);

    expect(response.status).toBe(403);
    expect(gate).toHaveBeenCalledOnce();
    expect(getSummary).not.toHaveBeenCalled();
    expect(getList).not.toHaveBeenCalled();
    expect(getOrgLensLinks).not.toHaveBeenCalled();
    expect(exportCsv).not.toHaveBeenCalled();
  });

  it.each(PATHS)('%s reaches its own handler, not /:slug, once the gate passes', async (path, handler) => {
    gate.mockImplementation((_req: Request, _res: Response, next: NextFunction) => next());

    const response = await fetch(`${baseUrl}/api/projects${path}`);

    expect(await response.json()).toEqual({ handler });
    expect(getProjectBySlug).not.toHaveBeenCalled();
  });
});

describe('formation record write while impersonating (#7864)', () => {
  const put = () =>
    fetch(`${baseUrl}/api/projects/synthetic-uid/formation-record`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'Formation - Engaged' }),
    });

  beforeEach(() => vi.clearAllMocks());

  it('reaches the controller and logs the write while impersonating', async () => {
    isImpersonating.mockReturnValueOnce(true);

    const response = await put();

    expect(response.status).toBe(200);
    expect(updateFormationRecord).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(expect.anything(), 'impersonation_write', expect.any(String), {
      route: '/api/projects/:uid/formation-record',
      project_uid: 'synthetic-uid',
      method: 'PUT',
      action: 'formation-record',
      outcome: 'allowed',
      impersonator_sub: 'auth0|staff',
      target_sub: 'auth0|target',
    });
  });

  it('reaches the controller otherwise', async () => {
    expect((await put()).status).toBe(200);
    expect(updateFormationRecord).toHaveBeenCalledOnce();
  });
});

describe('project writes while impersonating', () => {
  const WRITES = [
    ['POST', '/permissions', 'addUserToProjectPermissions'],
    ['PUT', '/permissions/synthetic-user', 'updateUserPermissionRole'],
    ['DELETE', '/permissions/synthetic-user', 'removeUserFromProjectPermissions'],
    ['PUT', '/staff', 'updateProjectStaff'],
    ['POST', '/documents', 'createProjectDocument'],
    ['POST', '/documents/upload', 'uploadProjectDocument'],
    ['PATCH', '/documents/synthetic-doc', 'updateProjectDocument'],
    ['DELETE', '/documents/synthetic-doc', 'deleteProjectDocument'],
  ] as const;
  const send = (method: string, path: string) =>
    fetch(`${baseUrl}/api/projects/synthetic-uid${path}`, {
      method,
      headers: { 'Content-Type': 'application/octet-stream' },
      ...(method !== 'DELETE' && { body: 'x' }),
    });

  beforeEach(() => vi.clearAllMocks());

  it.each(WRITES)('%s %s reaches the controller and logs the write while impersonating', async (method, path, handler) => {
    isImpersonating.mockReturnValueOnce(true);

    expect((await send(method, path)).status).toBe(200);

    expect(writes[handler]).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(
      expect.anything(),
      'impersonation_write',
      expect.any(String),
      expect.objectContaining({ method, outcome: 'allowed', impersonator_sub: 'auth0|staff', target_sub: 'auth0|target' })
    );
  });

  it.each(WRITES)('%s %s reaches the controller otherwise', async (method, path, handler) => {
    expect((await send(method, path)).status).toBe(200);
    expect(writes[handler]).toHaveBeenCalledOnce();
  });

  it.each([
    ['PUT', 'synthetic-user'],
    ['PUT', 'synthetic.person%40example.com'],
    ['DELETE', 'synthetic-user'],
    ['DELETE', 'synthetic.person%40example.com'],
  ])('%s /permissions/%s logs the route pattern and no username or email', async (method, person) => {
    isImpersonating.mockReturnValueOnce(true);

    expect((await send(method, `/permissions/${person}`)).status).toBe(200);

    // Everything each logger call was given, apart from the request itself; `req.url` is `reqSerializer`'s to redact.
    const logged = JSON.stringify(Object.values(logger).flatMap((log) => vi.mocked(log).mock.calls.map((call: unknown[]) => call.slice(1))));
    expect(logged).toContain('/api/projects/:uid/permissions/:username');
    expect(logged).not.toMatch(/synthetic-user|synthetic\.person|example\.com/);
  });
});
