// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as campaigns.route.spec.ts: the import graph reaches Angular's partially-compiled packages.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the LinkedIn end-date change (#7462): the route must refuse an impersonated caller before
 * the controller runs, so no LinkedIn write is made under the impersonated manager's token. The controller is stubbed;
 * the real `blockDuringImpersonation` and the app's error handler answer.
 */

const { updateCampaignSchedule } = vi.hoisted(() => ({
  updateCampaignSchedule: vi.fn((_req: express.Request, res: express.Response) => res.json({ ok: true })),
}));

vi.mock('../controllers/campaign.controller', () => ({
  CampaignController: class {
    public updateCampaignSchedule = updateCampaignSchedule;
  },
}));
vi.mock('../controllers/campaign-optimize.controller', () => ({ CampaignOptimizeController: class {} }));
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
  updateCampaignSchedule.mockClear();
  impersonating = false;
});

const patch = (): Promise<Response> =>
  fetch(`${baseUrl}/api/campaigns/22222222-2222-4222-8222-222222222222/schedule?project=tlf`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ briefId: 'b-1', etag: '"3"', endDate: '2099-03-31' }),
  });

describe('PATCH /api/campaigns/:campaignId/schedule', () => {
  it('refuses an impersonated caller with 403 IMPERSONATION_READ_ONLY before the controller runs, and admits anyone else', async () => {
    impersonating = true;
    const refused = await patch();
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code?: string }).code).toBe('IMPERSONATION_READ_ONLY');
    expect(updateCampaignSchedule).not.toHaveBeenCalled();

    impersonating = false;
    const admitted = await patch();
    expect(admitted.status).toBe(200);
    expect(updateCampaignSchedule).toHaveBeenCalledTimes(1);
  });
});
