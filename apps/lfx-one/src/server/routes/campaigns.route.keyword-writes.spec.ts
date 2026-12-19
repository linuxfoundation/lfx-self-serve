// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as campaigns.route.spec.ts: the import graph reaches Angular's partially-compiled packages.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the keyword writes (#7502): each must refuse an impersonated caller before its controller
 * runs, so no keyword change reaches a live campaign under the impersonated manager's access. The controllers are
 * stubbed; the real `blockDuringImpersonation` and the app's error handler answer.
 */

const handlers = vi.hoisted(() => {
  const ok = () => vi.fn((_req: unknown, res: { json: (body: unknown) => unknown }) => res.json({ ok: true }));
  return {
    executeKeywordActions: ok(),
    addNegativeKeywords: ok(),
    removeKeywordTargeting: ok(),
    addRedditKeywordTargeting: ok(),
  };
});

vi.mock('../controllers/campaign.controller', () => ({
  CampaignController: class {
    public executeKeywordActions = handlers.executeKeywordActions;
    public addNegativeKeywords = handlers.addNegativeKeywords;
  },
}));
vi.mock('../controllers/campaign-optimize.controller', () => ({
  CampaignOptimizeController: class {
    public removeKeywordTargeting = handlers.removeKeywordTargeting;
    public addRedditKeywordTargeting = handlers.addRedditKeywordTargeting;
  },
}));
vi.mock('../controllers/audience-builder.controller', () => ({ AudienceBuilderController: class {} }));
vi.mock('../middleware/require-marketing-access.middleware', () => ({
  requireCampaignManager: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleMonitorAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleConversionActionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleUserListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleSharedNegativeKeywordListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaCustomAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaLeadFormsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaPixelsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaPublisherBlockListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInConversionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInLeadFormsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireRedditCustomAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireRedditPixelsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    getLastOperation: vi.fn(() => undefined),
  },
}));

const campaignsRouter = (await import('./campaigns.route')).default;
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;
let impersonating = false;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.impersonationActive = impersonating;
    next();
  });
  app.use('/api/campaigns', campaignsRouter);
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  Object.values(handlers).forEach((handler) => handler.mockClear());
  impersonating = false;
});

const campaignId = '22222222-2222-4222-8222-222222222222';
const post = (path: string): Promise<Response> =>
  fetch(`${baseUrl}/api/campaigns${path}?project=tlf`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ briefId: 'b-1', keywords: ['kubernetes'] }),
  });

describe.each([
  { path: '/keywords/actions', handler: 'executeKeywordActions' as const },
  { path: `/${campaignId}/negative-keywords`, handler: 'addNegativeKeywords' as const },
  { path: `/${campaignId}/keyword-targeting/removals`, handler: 'removeKeywordTargeting' as const },
  { path: `/${campaignId}/keyword-targeting/additions`, handler: 'addRedditKeywordTargeting' as const },
])('POST /api/campaigns$path', ({ path, handler }) => {
  it('refuses an impersonated caller with 403 IMPERSONATION_READ_ONLY before the controller runs, and admits anyone else', async () => {
    impersonating = true;
    const refused = await post(path);
    expect(refused.status).toBe(403);
    // Both fields: the keyword panels read a refusal as definite only in the BFF's `{ error, code }` envelope.
    const body = (await refused.json()) as { error?: unknown; code?: unknown };
    expect(body.code).toBe('IMPERSONATION_READ_ONLY');
    expect(typeof body.error).toBe('string');
    expect(handlers[handler]).not.toHaveBeenCalled();

    impersonating = false;
    const admitted = await post(path);
    expect(admitted.status).toBe(200);
    expect(handlers[handler]).toHaveBeenCalledTimes(1);
  });
});
