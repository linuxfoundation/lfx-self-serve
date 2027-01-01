// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { isImpersonating, logger, writes } = vi.hoisted(() => ({
  isImpersonating: vi.fn(() => false),
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), getLastOperation: vi.fn(() => undefined) },
  writes: Object.fromEntries(
    [
      'createService',
      'updateService',
      'deleteService',
      'createMailingList',
      'updateMailingList',
      'deleteMailingList',
      'createMember',
      'updateMember',
      'deleteMember',
      'updateArtifact',
      'deleteArtifact',
      'applySyncDiff',
      'startSyncApply',
    ].map((name) => [name, vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({ handler: name }))])
  ),
}));

vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../controllers/mailing-list.controller', () => ({
  MailingListController: class {
    public createService = writes['createService'];
    public updateService = writes['updateService'];
    public deleteService = writes['deleteService'];
    public createMailingList = writes['createMailingList'];
    public updateMailingList = writes['updateMailingList'];
    public deleteMailingList = writes['deleteMailingList'];
    public createMember = writes['createMember'];
    public updateMember = writes['updateMember'];
    public deleteMember = writes['deleteMember'];
    public updateArtifact = writes['updateArtifact'];
    public deleteArtifact = writes['deleteArtifact'];
    public applySyncDiff = writes['applySyncDiff'];
    public startSyncApply = writes['startSyncApply'];
  },
}));

const { default: router } = await import('./mailing-lists.route');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { appSession: { impersonator: { sub: 'auth0|staff' }, impersonationUser: { sub: 'auth0|target' } } });
    next();
  });
  app.use('/api/mailing-lists', router);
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

const WRITES = [
  ['POST', '/services', '/services', 'createService'],
  ['PUT', '/services/service-1', '/services/:id', 'updateService'],
  ['DELETE', '/services/service-1', '/services/:id', 'deleteService'],
  ['POST', '', '/', 'createMailingList'],
  ['PUT', '/list-1', '/:id', 'updateMailingList'],
  ['DELETE', '/list-1', '/:id', 'deleteMailingList'],
  ['POST', '/list-1/members', '/:id/members', 'createMember'],
  ['PUT', '/list-1/members/member-1', '/:id/members/:memberId', 'updateMember'],
  ['DELETE', '/list-1/members/member-1', '/:id/members/:memberId', 'deleteMember'],
  ['PUT', '/list-1/artifacts/artifact-1', '/:id/artifacts/:artifactId', 'updateArtifact'],
  ['DELETE', '/list-1/artifacts/artifact-1', '/:id/artifacts/:artifactId', 'deleteArtifact'],
  ['POST', '/list-1/sync-apply', '/:id/sync-apply', 'applySyncDiff'],
  ['POST', '/list-1/sync-apply/start', '/:id/sync-apply/start', 'startSyncApply'],
] as const;

describe('mailing list writes while impersonating', () => {
  it.each(WRITES)('%s %s reaches the controller and logs both people', async (method, path, pattern, handler) => {
    isImpersonating.mockReturnValueOnce(true);

    const res = await fetch(`${baseUrl}/api/mailing-lists${path}`, { method });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ handler });
    expect(writes[handler]).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(
      expect.anything(),
      'impersonation_write',
      expect.any(String),
      expect.objectContaining({ route: `/api/mailing-lists${pattern}`, method, impersonator_sub: 'auth0|staff', target_sub: 'auth0|target' })
    );
    expect(logger.info.mock.calls[0][3]).not.toHaveProperty('project_uid');
  });

  it.each(WRITES)('%s %s logs nothing extra otherwise', async (method, path, _pattern, handler) => {
    const res = await fetch(`${baseUrl}/api/mailing-lists${path}`, { method });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ handler });
    expect(writes[handler]).toHaveBeenCalledOnce();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
