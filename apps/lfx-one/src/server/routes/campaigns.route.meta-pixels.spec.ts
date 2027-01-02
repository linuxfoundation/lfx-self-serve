// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as campaigns.route.spec.ts: the import graph reaches Angular's partially-compiled
// @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  META_CUSTOM_CONVERSIONS_ACCESS_ERRORS,
  META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS,
  META_PIXELS_ACCESS_UNAVAILABLE_CODE,
  META_PIXELS_RESTRICTED_CODE,
  META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_CODE,
  META_PUBLISHER_BLOCK_LISTS_RESTRICTED_CODE,
  META_SPENDING_LIMIT_ACCESS_ERRORS,
} from '@lfx-one/shared/constants';

/**
 * Router-level wiring for the Meta pixel and block list (#7418), spending limit (#7967), custom conversion (#7978) and Instagram account (#8104)
 * routes, as for the lead form route (#5940): each is answered by its own guard and the controller's strict
 * `global_marketing_ops` check, not by the blanket
 * `router.use(requireCampaignManager)`, stubbed here to refuse every request. The payload rules are tested in
 * campaign-meta-pixels.utils.spec.ts, campaign-meta-create-controls.utils.spec.ts and campaign-meta-custom-conversions.utils.spec.ts.
 */

const { svcPixels, svcBlockLists, svcSpendingLimit, svcConversions, svcInstagram, isServerFeatureEnabled, checkProjectGlobalMarketingOpsStrict, blanketGuard } =
  vi.hoisted(() => ({
    svcPixels: vi.fn(),
    svcBlockLists: vi.fn(),
    svcSpendingLimit: vi.fn(),
    svcConversions: vi.fn(),
    svcInstagram: vi.fn(),
    isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => true),
    checkProjectGlobalMarketingOpsStrict: vi.fn<(req: unknown, slug: string) => Promise<boolean>>(async () => true),
    blanketGuard: vi.fn(),
  }));

vi.mock('../middleware/require-marketing-access.middleware', async () => {
  const { AuthorizationError } = await import('../errors');
  return {
    requireCampaignManager: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      blanketGuard(req.path);
      next(new AuthorizationError('campaign_manager access required for this resource', { code: 'MARKETING_ACCESS_REQUIRED', path: req.path }));
    },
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
  };
});
vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public listMetaPixels = svcPixels;
      public listMetaPublisherBlockLists = svcBlockLists;
      public getMetaSpendingLimit = svcSpendingLimit;
      public listMetaCustomConversions = svcConversions;
      public listMetaInstagramAccounts = svcInstagram;
    },
  };
});
vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/server-feature-flag.helper')>();
  return { ...actual, isServerFeatureEnabled };
});
vi.mock('../services/campaign-proxy.service', () => ({ CampaignProxyService: class {} }));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../services/linkedin-ads.service', () => ({ getLinkedInConfig: () => ({ accounts: [], targetingProfiles: [] }) }));
vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: {
    checkRootWriter: vi.fn(async () => false),
    checkRootCampaignManager: vi.fn(async () => false),
    checkProjectGlobalMarketingOpsStrict,
  },
}));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));
vi.mock('../controllers/audience-builder.controller', () => ({ AudienceBuilderController: class {} }));
vi.mock('../controllers/campaign-optimize.controller', () => ({ CampaignOptimizeController: class {} }));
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

beforeAll(async () => {
  const app = express();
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
  vi.clearAllMocks();
  isServerFeatureEnabled.mockImplementation(() => true);
  checkProjectGlobalMarketingOpsStrict.mockResolvedValue(true);
});

describe('GET /api/campaigns/meta/pixels', () => {
  const getPixels = (): Promise<Response> => fetch(`${baseUrl}/api/campaigns/meta/pixels?project=tlf`);

  it('lists the pixels camel-cased behind the controller check, not the blanket guard', async () => {
    svcPixels.mockResolvedValueOnce({
      account_id: 'act_1',
      pixels: [{ id: '111', name: 'Events site', last_fired_time: '2026-12-01T17:30:00Z' }],
      pixel_count: 1,
    });

    const res = await getPixels();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      accountId: 'act_1',
      pixels: [{ id: '111', name: 'Events site', lastFiredTime: '2026-12-01T17:30:00Z' }],
      pixelCount: 1,
    });
    expect(svcPixels).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(blanketGuard).not.toHaveBeenCalled();
  });

  it('answers a caller without global_marketing_ops with the coded 403, and 404 while the pixel list is off', async () => {
    checkProjectGlobalMarketingOpsStrict.mockResolvedValueOnce(false);
    const refused = await getPixels();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: META_PIXELS_RESTRICTED_CODE });

    isServerFeatureEnabled.mockImplementation((flag) => flag !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_PIXEL_LIST');
    expect((await getPixels()).status).toBe(404);
    expect(svcPixels).not.toHaveBeenCalled();
  });
});

describe('GET /api/campaigns/meta/publisher-block-lists', () => {
  const getLists = (): Promise<Response> => fetch(`${baseUrl}/api/campaigns/meta/publisher-block-lists?project=tlf`);

  it('lists the block lists camel-cased, and answers 404 while brand safety is off', async () => {
    svcBlockLists.mockResolvedValueOnce({ account_id: 'act_1', block_lists: [{ id: '7', name: 'Gambling' }], block_list_count: 1 });
    const res = await getLists();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accountId: 'act_1', blockLists: [{ id: '7', name: 'Gambling' }], blockListCount: 1 });

    isServerFeatureEnabled.mockImplementation((flag) => flag !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_BRAND_SAFETY');
    expect((await getLists()).status).toBe(404);
    expect(svcBlockLists).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/campaigns/meta/custom-conversions', () => {
  const getConversions = (): Promise<Response> => fetch(`${baseUrl}/api/campaigns/meta/custom-conversions?project=tlf`);

  it('lists the usable custom conversions, and answers 404 while they are off', async () => {
    svcConversions.mockResolvedValueOnce({
      account_id: 'act_1',
      custom_conversions: [
        { id: '7', name: 'Registration', custom_event_type: 'LEAD' },
        { id: '8', name: 'Old', is_archived: true },
      ],
      custom_conversion_count: 2,
    });
    const res = await getConversions();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accountId: 'act_1', customConversions: [{ id: '7', name: 'Registration', eventType: 'LEAD' }] });
    expect(blanketGuard).not.toHaveBeenCalled();

    isServerFeatureEnabled.mockImplementation((flag) => flag !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CUSTOM_CONVERSION');
    expect((await getConversions()).status).toBe(404);
    expect(svcConversions).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/campaigns/meta/instagram-accounts', () => {
  const getAccounts = (): Promise<Response> => fetch(`${baseUrl}/api/campaigns/meta/instagram-accounts?project=tlf`);

  it('lists the accounts, and answers 404 while the list is off', async () => {
    svcInstagram.mockResolvedValueOnce({ account_id: 'act_1', instagram_accounts: [{ id: '11', username: 'cncf' }], instagram_account_count: 1 });
    const res = await getAccounts();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accountId: 'act_1', instagramAccounts: [{ id: '11', username: 'cncf' }] });
    expect(blanketGuard).not.toHaveBeenCalled();

    isServerFeatureEnabled.mockImplementation((flag) => flag !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_ACCOUNT_LIST');
    expect((await getAccounts()).status).toBe(404);
    expect(svcInstagram).toHaveBeenCalledTimes(1);
  });
});

/** The fail-closed branches these reads share: a refused or unanswerable access check, and an answer that cannot be read. */
describe.each([
  ['pixels', 'pixels', () => svcPixels, META_PIXELS_RESTRICTED_CODE, META_PIXELS_ACCESS_UNAVAILABLE_CODE],
  ['publisher-block-lists', 'block lists', () => svcBlockLists, META_PUBLISHER_BLOCK_LISTS_RESTRICTED_CODE, META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_CODE],
  [
    'spending-limit',
    'spending limit',
    () => svcSpendingLimit,
    META_SPENDING_LIMIT_ACCESS_ERRORS.restricted.code,
    META_SPENDING_LIMIT_ACCESS_ERRORS.unavailable.code,
  ],
  [
    'custom-conversions',
    'custom conversions',
    () => svcConversions,
    META_CUSTOM_CONVERSIONS_ACCESS_ERRORS.restricted.code,
    META_CUSTOM_CONVERSIONS_ACCESS_ERRORS.unavailable.code,
  ],
  [
    'instagram-accounts',
    'Instagram accounts',
    () => svcInstagram,
    META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS.restricted.code,
    META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS.unavailable.code,
  ],
])('GET /api/campaigns/meta/%s fails closed', (path, _label, svc, restricted, unavailable) => {
  const get = (): Promise<Response> => fetch(`${baseUrl}/api/campaigns/meta/${path}?project=tlf`);

  it('answers 403 when refused, 503 when the check cannot be made, and 502 on an unreadable answer', async () => {
    checkProjectGlobalMarketingOpsStrict.mockResolvedValueOnce(false);
    const refused = await get();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: restricted });

    checkProjectGlobalMarketingOpsStrict.mockRejectedValueOnce(new Error('access check unavailable'));
    const unchecked = await get();
    expect(unchecked.status).toBe(503);
    expect(await unchecked.json()).toMatchObject({ code: unavailable });
    expect(svc()).not.toHaveBeenCalled();

    svc().mockResolvedValueOnce({ account_id: 'act_1' });
    expect((await get()).status).toBe(502);
  });
});
