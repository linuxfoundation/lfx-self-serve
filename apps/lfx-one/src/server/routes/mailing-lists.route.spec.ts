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
    ['createMember', 'updateMember', 'deleteMember', 'updateArtifact', 'deleteArtifact', 'applySyncDiff', 'startSyncApply'].map((name) => [
      name,
      vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
    ])
  ),
}));

vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../controllers/mailing-list.controller', () => ({
  MailingListController: class {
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
  ['POST', '/members', '/:id/members', 'createMember'],
  ['PUT', '/members/member-1', '/:id/members/:memberId', 'updateMember'],
  ['DELETE', '/members/member-1', '/:id/members/:memberId', 'deleteMember'],
  ['PUT', '/artifacts/artifact-1', '/:id/artifacts/:artifactId', 'updateArtifact'],
  ['DELETE', '/artifacts/artifact-1', '/:id/artifacts/:artifactId', 'deleteArtifact'],
  ['POST', '/sync-apply', '/:id/sync-apply', 'applySyncDiff'],
  ['POST', '/sync-apply/start', '/:id/sync-apply/start', 'startSyncApply'],
] as const;

describe('mailing list writes while impersonating', () => {
  it.each(WRITES)('%s %s reaches the controller and logs both people', async (method, path, pattern, handler) => {
    isImpersonating.mockReturnValueOnce(true);

    const res = await fetch(`${baseUrl}/api/mailing-lists/list-1${path}`, { method });

    expect(res.status).toBe(200);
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
    expect((await fetch(`${baseUrl}/api/mailing-lists/list-1${path}`, { method })).status).toBe(200);
    expect(writes[handler]).toHaveBeenCalledOnce();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
