// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as campaigns.route.spec.ts: the import graph reaches Angular's partially-compiled packages.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the live-campaign writes: the keyword writes (#7502) and the create, status, budget, bid,
 * targeting, abandon, adopt and Meta ad-set/ad status writes (#7508), and the Reddit ad-group/ad status writes (#7524). Each must refuse an impersonated caller before
 * its controller runs, so no change reaches an ad platform under the impersonated manager's access. The controllers
 * are stubbed; the real `blockDuringImpersonation` and the app's error handler answer.
 */

const handlers = vi.hoisted(() => {
  const ok = () => vi.fn((_req: unknown, res: { json: (body: unknown) => unknown }) => res.json({ ok: true }));
  return {
    executeKeywordActions: ok(),
    addNegativeKeywords: ok(),
    removeKeywordTargeting: ok(),
    addRedditKeywordTargeting: ok(),
    createCampaign: ok(),
    updateCampaignStatus: ok(),
    updateCampaignBudget: ok(),
    updateCampaignBid: ok(),
    updateCampaignTargeting: ok(),
    abandonCampaign: ok(),
    adoptCampaign: ok(),
    updateMetaAdSetStatus: ok(),
    updateMetaAdStatus: ok(),
    addMetaAd: ok(),
    updateRedditEntityStatus: ok(),
    updateGoogleBidStrategy: ok(),
    changeRedditAdCreative: ok(),
  };
});

vi.mock('../controllers/campaign.controller', () => ({
  CampaignController: class {
    public executeKeywordActions = handlers.executeKeywordActions;
    public addNegativeKeywords = handlers.addNegativeKeywords;
    public createCampaign = handlers.createCampaign;
    public updateCampaignStatus = handlers.updateCampaignStatus;
    public updateCampaignBudget = handlers.updateCampaignBudget;
    public updateCampaignBid = handlers.updateCampaignBid;
    public updateCampaignTargeting = handlers.updateCampaignTargeting;
    public abandonCampaign = handlers.abandonCampaign;
  },
}));
vi.mock('../controllers/campaign-optimize.controller', () => ({
  CampaignOptimizeController: class {
    public removeKeywordTargeting = handlers.removeKeywordTargeting;
    public addRedditKeywordTargeting = handlers.addRedditKeywordTargeting;
    public adoptCampaign = handlers.adoptCampaign;
    public updateMetaAdSetStatus = handlers.updateMetaAdSetStatus;
    public updateMetaAdStatus = handlers.updateMetaAdStatus;
    public addMetaAd = handlers.addMetaAd;
    public updateRedditEntityStatus = handlers.updateRedditEntityStatus;
    public updateGoogleBidStrategy = handlers.updateGoogleBidStrategy;
    public changeRedditAdCreative = handlers.changeRedditAdCreative;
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
  requireMetaInstagramAccountsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaPublisherBlockListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaSpendingLimitAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaCustomConversionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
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
const send = (method: 'POST' | 'PATCH', path: string, body: Record<string, unknown> = { briefId: 'b-1', keywords: ['kubernetes'] }): Promise<Response> =>
  fetch(`${baseUrl}/api/campaigns${path}?project=tlf`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe.each<{ method: 'POST' | 'PATCH'; path: string; handler: keyof typeof handlers }>([
  { method: 'POST', path: '/keywords/actions', handler: 'executeKeywordActions' },
  { method: 'POST', path: `/${campaignId}/negative-keywords`, handler: 'addNegativeKeywords' },
  { method: 'POST', path: `/${campaignId}/keyword-targeting/removals`, handler: 'removeKeywordTargeting' },
  { method: 'POST', path: `/${campaignId}/keyword-targeting/additions`, handler: 'addRedditKeywordTargeting' },
  { method: 'POST', path: '/create', handler: 'createCampaign' },
  { method: 'PATCH', path: `/${campaignId}/status`, handler: 'updateCampaignStatus' },
  { method: 'PATCH', path: `/${campaignId}/budget`, handler: 'updateCampaignBudget' },
  { method: 'PATCH', path: `/${campaignId}/bid`, handler: 'updateCampaignBid' },
  { method: 'PATCH', path: `/${campaignId}/targeting`, handler: 'updateCampaignTargeting' },
  { method: 'POST', path: `/${campaignId}/abandon`, handler: 'abandonCampaign' },
  { method: 'POST', path: '/adopt', handler: 'adoptCampaign' },
  { method: 'POST', path: `/${campaignId}/meta-ad-sets/as-1/status`, handler: 'updateMetaAdSetStatus' },
  { method: 'POST', path: `/${campaignId}/meta-ad-sets/as-1/ads/ad-1/status`, handler: 'updateMetaAdStatus' },
  { method: 'POST', path: `/${campaignId}/meta-ads`, handler: 'addMetaAd' },
  { method: 'POST', path: `/${campaignId}/reddit-ad-groups/g_1/status`, handler: 'updateRedditEntityStatus' },
  { method: 'POST', path: `/${campaignId}/reddit-ads/a_1/status`, handler: 'updateRedditEntityStatus' },
  { method: 'POST', path: `/${campaignId}/reddit-ads/a_1/creative`, handler: 'changeRedditAdCreative' },
  { method: 'PATCH', path: `/${campaignId}/google-bid-strategy`, handler: 'updateGoogleBidStrategy' },
])('$method /api/campaigns$path', ({ method, path, handler }) => {
  it('refuses an impersonated caller with 403 IMPERSONATION_READ_ONLY before the controller runs, and admits anyone else', async () => {
    impersonating = true;
    const refused = await send(method, path);
    expect(refused.status).toBe(403);
    // Both fields: the panels read a refusal as definite only in the BFF's `{ error, code }` envelope.
    const body = (await refused.json()) as { error?: unknown; code?: unknown };
    expect(body.code).toBe('IMPERSONATION_READ_ONLY');
    expect(typeof body.error).toBe('string');
    expect(handlers[handler]).not.toHaveBeenCalled();

    impersonating = false;
    const admitted = await send(method, path);
    expect(admitted.status).toBe(200);
    expect(handlers[handler]).toHaveBeenCalledTimes(1);
  });
});

// HubSpot email staging also posts to /create, with `platforms: ['hubspot']`; it writes to no ad platform and is
// let through while impersonating, pending the HubSpot policy decision on #7508.
it('POST /api/campaigns/create admits a HubSpot-only create while impersonating', async () => {
  impersonating = true;
  const admitted = await send('POST', '/create', { platforms: ['hubspot'] });
  expect(admitted.status).toBe(200);
  expect(handlers.createCampaign).toHaveBeenCalledTimes(1);
});
