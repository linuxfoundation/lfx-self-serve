// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EventEmitter } from 'node:events';

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE, MAX_KEYWORD_TARGETING_REMOVALS } from '@lfx-one/shared/constants';

import { ResourceNotFoundError, ServiceValidationError } from '../errors';

const {
  getPlatformAudience,
  getCampaign,
  resolvePlatformCampaign,
  getRedditAdsKeywords,
  getCampaignSettings,
  getMetaAdPreview,
  getDailyPerformance,
  listMetaAdSets,
  listMetaAds,
  updateMetaAdSetStatus,
  updateMetaAdStatus,
  adoptCampaign,
  getKeywordTargeting,
  removeKeywordTargeting,
  addRedditKeywordTargeting,
  addGoogleKeywords,
  getGoogleBidStrategy,
  updateGoogleBidStrategy,
  getGoogleNegatives,
  removeGoogleNegativeKeywords,
  changeGoogleSharedNegativeLists,
  listRedditEntities,
  updateRedditEntityStatus,
  changeRedditAdCreative,
  listAdoptableBriefs,
  listEventBriefs,
  addMetaAd,
  isServerFeatureEnabled,
  logger,
} = vi.hoisted(() => ({
  getPlatformAudience: vi.fn(),
  getCampaign: vi.fn(),
  resolvePlatformCampaign: vi.fn(),
  getRedditAdsKeywords: vi.fn(),
  getCampaignSettings: vi.fn(),
  getMetaAdPreview: vi.fn(),
  getDailyPerformance: vi.fn(),
  listMetaAdSets: vi.fn(),
  listMetaAds: vi.fn(),
  updateMetaAdSetStatus: vi.fn(),
  updateMetaAdStatus: vi.fn(),
  adoptCampaign: vi.fn(),
  getKeywordTargeting: vi.fn(),
  removeKeywordTargeting: vi.fn(),
  addRedditKeywordTargeting: vi.fn(),
  addGoogleKeywords: vi.fn(),
  getGoogleBidStrategy: vi.fn(),
  updateGoogleBidStrategy: vi.fn(),
  getGoogleNegatives: vi.fn(),
  removeGoogleNegativeKeywords: vi.fn(),
  changeGoogleSharedNegativeLists: vi.fn(),
  listRedditEntities: vi.fn(),
  updateRedditEntityStatus: vi.fn(),
  changeRedditAdCreative: vi.fn(),
  listAdoptableBriefs: vi.fn(),
  listEventBriefs: vi.fn(),
  addMetaAd: vi.fn(),
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => false),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../services/campaign-optimize.service', () => ({
  CampaignOptimizeService: class {
    public getPlatformAudience = getPlatformAudience;
    public getCampaign = getCampaign;
    public resolvePlatformCampaign = resolvePlatformCampaign;
    public getRedditAdsKeywords = getRedditAdsKeywords;
    public getCampaignSettings = getCampaignSettings;
    public getMetaAdPreview = getMetaAdPreview;
    public getDailyPerformance = getDailyPerformance;
    public listMetaAdSets = listMetaAdSets;
    public listMetaAds = listMetaAds;
    public updateMetaAdSetStatus = updateMetaAdSetStatus;
    public updateMetaAdStatus = updateMetaAdStatus;
    public addMetaAd = addMetaAd;
    public adoptCampaign = adoptCampaign;
    public getKeywordTargeting = getKeywordTargeting;
    public removeKeywordTargeting = removeKeywordTargeting;
    public addRedditKeywordTargeting = addRedditKeywordTargeting;
    public addGoogleKeywords = addGoogleKeywords;
    public getGoogleBidStrategy = getGoogleBidStrategy;
    public updateGoogleBidStrategy = updateGoogleBidStrategy;
    public getGoogleNegatives = getGoogleNegatives;
    public removeGoogleNegativeKeywords = removeGoogleNegativeKeywords;
    public changeGoogleSharedNegativeLists = changeGoogleSharedNegativeLists;
    public listRedditEntities = listRedditEntities;
    public updateRedditEntityStatus = updateRedditEntityStatus;
    public changeRedditAdCreative = changeRedditAdCreative;
    public listAdoptableBriefs = listAdoptableBriefs;
    public listEventBriefs = listEventBriefs;
  },
}));
vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/server-feature-flag.helper')>();
  return { ...actual, isServerFeatureEnabled };
});
vi.mock('../services/logger.service', () => ({ logger }));

import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { CampaignOptimizeController } from './campaign-optimize.controller';

const CAMPAIGN = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const BRIEF = '6f9619ff-8b86-d011-b42d-00c04fc964ff';

function buildReq(parts: { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }): Request {
  return { params: parts.params ?? {}, query: parts.query ?? { project: 'tlf' }, body: parts.body, path: '/api/campaigns/x' } as unknown as Request;
}

function buildRes(): Response {
  // An emitter, so a test can play the browser disconnecting (`close` before the response ended).
  return Object.assign(new EventEmitter(), { json: vi.fn(), status: vi.fn().mockReturnThis(), writableEnded: false }) as unknown as Response;
}

/** The single error passed to `next`, asserted to be a validation error on `field`. */
function expectFieldError(next: NextFunction, field: string): void {
  expect(next).toHaveBeenCalledTimes(1);
  const error = vi.mocked(next).mock.calls[0][0] as unknown;
  expect(error).toBeInstanceOf(ServiceValidationError);
  expect((error as ServiceValidationError).validationErrors[0].field).toBe(field);
}

let controller: CampaignOptimizeController;
let res: Response;
let next: NextFunction;

beforeEach(() => {
  vi.clearAllMocks();
  isServerFeatureEnabled.mockReturnValue(false);
  controller = new CampaignOptimizeController();
  res = buildRes();
  next = vi.fn();
});

describe('CampaignOptimizeController.getPlatformAudience', () => {
  it.each(['meta-ads', 'twitter-ads', 'microsoft-ads', 'linkedin-ads', 'reddit-ads'] as const)(
    'serves %s with the flag OFF (its upstream endpoint exists)',
    async (platform) => {
      getPlatformAudience.mockResolvedValue({ window: 'today', buckets: [], bucket_count: 0 });

      await controller.getPlatformAudience(buildReq({ query: { project: ' tlf ', window: 'today' } }), res, next, platform);

      expect(getPlatformAudience).toHaveBeenCalledWith(expect.anything(), 'tlf', platform, 'today', undefined);
      expect(res.json).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    }
  );

  it('serves reddit-ads with no window, leaving upstream its own default', async () => {
    getPlatformAudience.mockResolvedValue({ window: 'last_30_days', buckets: [], bucket_count: 0 });

    await controller.getPlatformAudience(buildReq({}), res, next, 'reddit-ads');

    expect(getPlatformAudience).toHaveBeenCalledWith(expect.anything(), 'tlf', 'reddit-ads', undefined, undefined);
    expect(next).not.toHaveBeenCalled();
    // Ungated: the optimize-reads flag is not even consulted for an audience read.
    expect(isServerFeatureEnabled).not.toHaveBeenCalledWith(ServerFeatureFlag.CampaignServiceOptimizeReads);
  });

  it("passes Reddit's checked dimensions through (#866, #879)", async () => {
    getPlatformAudience.mockResolvedValue({ window: 'last_30_days', buckets: [], bucket_count: 0 });

    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', dimensions: ['placement', 'dma'] } }), res, next, 'reddit-ads');

    expect(getPlatformAudience).toHaveBeenCalledWith(expect.anything(), 'tlf', 'reddit-ads', undefined, ['placement', 'dma']);
  });

  it("passes Meta's checked dimensions through (#7962)", async () => {
    getPlatformAudience.mockResolvedValue({ window: 'last_30_days', buckets: [], bucket_count: 0 });

    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', dimensions: ['country', 'region'] } }), res, next, 'meta-ads');

    expect(getPlatformAudience).toHaveBeenCalledWith(expect.anything(), 'tlf', 'meta-ads', undefined, ['country', 'region']);
  });

  it('reads Reddit results by ad group and by ad only while the flag is on, and says which (#7494)', async () => {
    getPlatformAudience.mockResolvedValue({ window: 'last_30_days', buckets: [], bucket_count: 0 });
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf' } }), res, next, 'reddit-ads');
    expect(res.json).toHaveBeenLastCalledWith(expect.objectContaining({ adResultsEnabled: false }));

    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceRedditAdResults);
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', dimensions: ['ad_group', 'ad'] } }), res, next, 'reddit-ads');
    expect(getPlatformAudience).toHaveBeenLastCalledWith(expect.anything(), 'tlf', 'reddit-ads', undefined, ['ad_group', 'ad']);
    expect(res.json).toHaveBeenLastCalledWith(expect.objectContaining({ adResultsEnabled: true }));
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown Reddit breakdown', 'reddit-ads', 'age'],
    ['an unknown Meta breakdown', 'meta-ads', 'dma'],
    ['dimensions on a platform without them', 'linkedin-ads', 'country'],
  ] as const)('refuses %s', async (_name, platform, dimensions) => {
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', dimensions } }), res, next, platform);

    expectFieldError(next, 'dimensions');
    expect(getPlatformAudience).not.toHaveBeenCalled();
  });

  it('refuses Reddit ad results while the flag is off as not enabled, the code the panel words as such (#7494)', async () => {
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', dimensions: 'ad' } }), res, next, 'reddit-ads');

    expect(vi.mocked(next).mock.calls[0][0]).toMatchObject({ statusCode: 400, code: CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE });
    expect(getPlatformAudience).not.toHaveBeenCalled();
  });

  it.each(['yesterday', 'last_14_days'])('refuses a window Reddit does not serve (%s)', async (window) => {
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', window } }), res, next, 'reddit-ads');

    expectFieldError(next, 'window');
    expect(getPlatformAudience).not.toHaveBeenCalled();
  });

  it.each(['yesterday', 'last_14_days'])('refuses a window LinkedIn does not serve (%s)', async (window) => {
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', window } }), res, next, 'linkedin-ads');

    expectFieldError(next, 'window');
    expect(getPlatformAudience).not.toHaveBeenCalled();
  });

  it('passes a LinkedIn window it serves through', async () => {
    getPlatformAudience.mockResolvedValue({ window: 'this_month', buckets: [], bucket_count: 0, approximate: true });

    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', window: 'this_month' } }), res, next, 'linkedin-ads');

    expect(getPlatformAudience).toHaveBeenCalledWith(expect.anything(), 'tlf', 'linkedin-ads', 'this_month', undefined);
  });

  it('refuses a window the platform does not serve (X caps at 7 days)', async () => {
    await controller.getPlatformAudience(buildReq({ query: { project: 'tlf', window: 'last_30_days' } }), res, next, 'twitter-ads');

    expectFieldError(next, 'window');
    expect(getPlatformAudience).not.toHaveBeenCalled();
  });

  it('refuses a missing project', async () => {
    await controller.getPlatformAudience(buildReq({ query: {} }), res, next, 'meta-ads');

    expectFieldError(next, 'project');
  });

  it('hands an upstream failure to the error middleware', async () => {
    const failure = new Error('upstream');
    getPlatformAudience.mockRejectedValue(failure);

    await controller.getPlatformAudience(buildReq({}), res, next, 'meta-ads');

    expect(next).toHaveBeenCalledWith(failure);
  });
});

describe('CampaignOptimizeController.resolvePlatformCampaign', () => {
  it('serves Meta/Reddit/X ungated and validates the id against the platform rule', async () => {
    resolvePlatformCampaign.mockResolvedValue({ platform_campaign_id: '8wxyz', matches: [], match_count: 0 });

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '8wxyz' } }), res, next, 'twitter-ads');
    expect(resolvePlatformCampaign).toHaveBeenCalledWith(expect.anything(), 'tlf', 'twitter-ads', '8wxyz');

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '0123' } }), res, next, 'meta-ads');
    expectFieldError(next, 'platformCampaignId');
  });

  // LinkedIn's resolve shipped upstream (campaign-service #318), so it is no longer flag-gated.
  it('serves LinkedIn with the optimize-reads flag OFF and refuses an id outside its int64 rule', async () => {
    resolvePlatformCampaign.mockResolvedValue({ platform_campaign_id: '123', matches: [], match_count: 0 });

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '123' } }), res, next, 'linkedin-ads');
    expect(resolvePlatformCampaign).toHaveBeenCalledWith(expect.anything(), 'tlf', 'linkedin-ads', '123');
    expect(next).not.toHaveBeenCalled();

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '0123' } }), res, next, 'linkedin-ads');
    expectFieldError(next, 'platformCampaignId');
    expect(resolvePlatformCampaign).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignOptimizeController.resolvePlatformCampaign LinkedIn int64 range', () => {
  it('serves the int64 maximum', async () => {
    resolvePlatformCampaign.mockResolvedValue({ platform_campaign_id: '9223372036854775807', matches: [], match_count: 0 });

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '9223372036854775807' } }), res, next, 'linkedin-ads');

    expect(resolvePlatformCampaign).toHaveBeenCalledWith(expect.anything(), 'tlf', 'linkedin-ads', '9223372036854775807');
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['9223372036854775808', '9999999999999999999'])('refuses %s, past int64, with a 400', async (id) => {
    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: id } }), res, next, 'linkedin-ads');

    expectFieldError(next, 'platformCampaignId');
    expect(resolvePlatformCampaign).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.resolvePlatformCampaign Microsoft Ads', () => {
  it('serves Microsoft with the optimize-reads flag OFF and answers the resolution as is', async () => {
    const resolution = { platform_campaign_id: '413296582', matches: [], match_count: 0 };
    resolvePlatformCampaign.mockResolvedValue(resolution);

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '413296582' } }), res, next, 'microsoft-ads');

    expect(resolvePlatformCampaign).toHaveBeenCalledWith(expect.anything(), 'tlf', 'microsoft-ads', '413296582');
    expect(res.json).toHaveBeenCalledWith(resolution);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes an upstream 404 to the error handler rather than answering', async () => {
    const notFound = new ResourceNotFoundError('Campaign');
    resolvePlatformCampaign.mockRejectedValue(notFound);

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '413296582' } }), res, next, 'microsoft-ads');

    expect(next).toHaveBeenCalledWith(notFound);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes any other upstream failure to the error handler', async () => {
    const failure = new Error('upstream down');
    resolvePlatformCampaign.mockRejectedValue(failure);

    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: '413296582' } }), res, next, 'microsoft-ads');

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each(['0413296582', '9223372036854775808', 'abc', ''])('refuses %s, outside the Microsoft int64 id rule, before any upstream call', async (id) => {
    await controller.resolvePlatformCampaign(buildReq({ query: { project: 'tlf', platformCampaignId: id } }), res, next, 'microsoft-ads');

    expectFieldError(next, 'platformCampaignId');
    expect(resolvePlatformCampaign).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.getRedditKeywords', () => {
  // campaign-service serves the read now (#331): no flag, with OPTIMIZE_READS off as the default here.
  it('reads and maps the rows with the flag OFF', async () => {
    getRedditAdsKeywords.mockResolvedValue({
      window: 'last_7_days',
      rows: [
        { campaign_id: 't3_a', text: 'service mesh', impressions: 1000, clicks: 50, cost_micros: 2_500_000, ctr: 0.05 },
        { campaign_id: 't3_a', impressions: 200, clicks: 0, cost_micros: 0, ctr: 0 },
      ],
      row_count: 2,
      truncated: true,
    });

    await controller.getRedditKeywords(buildReq({ query: { project: 'tlf', window: 'last_7_days' } }), res, next);

    expect(isServerFeatureEnabled).not.toHaveBeenCalledWith(ServerFeatureFlag.CampaignServiceOptimizeReads);
    expect(getRedditAdsKeywords).toHaveBeenCalledWith(expect.anything(), 'tlf', 'last_7_days');
    const body = vi.mocked(res.json).mock.calls[0][0];
    expect(body).toMatchObject({ window: 'last_7_days', totalKeywords: 2, truncated: true, totals: { impressions: 1200, clicks: 50, spend: 2.5 } });
    expect(body.keywords[0]).toMatchObject({ campaignId: 't3_a', keyword: 'service mesh', ctr: 5, spend: 2.5 });
    // Delivery Reddit attributed to no keyword stays keyword-less, never an empty string.
    expect(body.keywords[1].keyword).toBeNull();
  });

  it('omits the window when the caller names none', async () => {
    getRedditAdsKeywords.mockResolvedValue({ window: 'last_30_days', rows: [], row_count: 0, truncated: false });

    await controller.getRedditKeywords(buildReq({ query: { project: 'tlf' } }), res, next);

    expect(getRedditAdsKeywords).toHaveBeenCalledWith(expect.anything(), 'tlf', undefined);
  });

  it('refuses a window Reddit does not serve', async () => {
    await controller.getRedditKeywords(buildReq({ query: { project: 'tlf', window: 'last_14_days' } }), res, next);

    expectFieldError(next, 'window');
    expect(getRedditAdsKeywords).not.toHaveBeenCalled();
  });

  it('refuses a request with no project', async () => {
    await controller.getRedditKeywords(buildReq({ query: {} }), res, next);

    expectFieldError(next, 'project');
  });
});

describe('CampaignOptimizeController per-campaign reads', () => {
  it('reads settings with the campaign from the route and the brief from the query', async () => {
    getCampaignSettings.mockResolvedValue({ platform: 'meta-ads', diverged_count: 0, unknown_count: 1 });

    await controller.getCampaignSettings(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(getCampaignSettings).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN }, expect.any(AbortSignal));
    expect(next).not.toHaveBeenCalled();
  });

  it('aborts the upstream settings read when the browser disconnects', async () => {
    let upstreamSignal: AbortSignal | undefined;
    getCampaignSettings.mockImplementation(
      (_req: unknown, _target: unknown, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          upstreamSignal = signal;
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );

    const pending = controller.getCampaignSettings(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    (res as unknown as EventEmitter).emit('close');
    await pending;

    expect(upstreamSignal?.aborted).toBe(true);
    // Nobody is left to answer: no error is handed on for a response that cannot be sent.
    expect(next).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('starts no upstream settings read when the browser left before dispatch', async () => {
    Object.assign(res, { destroyed: true });

    await controller.getCampaignSettings(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(getCampaignSettings).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('leaves the upstream read alone once the response was sent', async () => {
    let upstreamSignal: AbortSignal | undefined;
    getCampaignSettings.mockImplementation(async (_req: unknown, _target: unknown, signal: AbortSignal) => {
      upstreamSignal = signal;
      return { platform: 'linkedin-ads', diverged_count: 0, unknown_count: 0 };
    });

    await controller.getCampaignSettings(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    (res as unknown as EventEmitter).emit('close');

    expect(upstreamSignal?.aborted).toBe(false);
  });

  it.each([
    ['campaignId', { campaignId: '123' }, { project: 'tlf', briefId: BRIEF }],
    ['briefId', { campaignId: CAMPAIGN }, { project: 'tlf', briefId: 'not-a-uuid' }],
    ['briefId', { campaignId: CAMPAIGN }, { project: 'tlf' }],
    ['project', { campaignId: CAMPAIGN }, { briefId: BRIEF }],
  ])('refuses a bad %s before any round trip', async (field, params, query) => {
    await controller.getKeywordTargeting(buildReq({ params, query }), res, next);

    expectFieldError(next, field);
    expect(getKeywordTargeting).not.toHaveBeenCalled();
  });

  it('lists Meta ad sets with a validated window', async () => {
    listMetaAdSets.mockResolvedValue({ ad_set_count: 0 });

    await controller.listMetaAdSets(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF, window: 'this_month' } }), res, next);
    expect(listMetaAdSets).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN }, 'this_month');

    await controller.listMetaAdSets(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF, window: 'forever' } }), res, next);
    expectFieldError(next, 'window');
  });
});

describe('CampaignOptimizeController.getMetaAdPreview (#7966)', () => {
  const params = { campaignId: CAMPAIGN, adSetId: '888', adId: '999' };
  const query = { project: 'tlf', briefId: BRIEF, format: 'instagram_feed' };

  it('reads one ad in one placement, uncached, and keeps the address out of the logs', async () => {
    const data = { ad_id: '999', format: 'instagram_feed', preview_url: 'https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE' };
    getMetaAdPreview.mockResolvedValue(data);
    const setHeader = vi.fn();
    const response = { json: vi.fn(), setHeader } as unknown as Response;

    await controller.getMetaAdPreview(buildReq({ params, query }), response, next);

    expect(getMetaAdPreview).toHaveBeenCalledWith(
      expect.anything(),
      { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN, adSetId: '888', adId: '999' },
      'instagram_feed'
    );
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(response.json).toHaveBeenCalledWith(data);
    expect(
      JSON.stringify([logger.startOperation.mock.calls, logger.success.mock.calls].map((calls) => calls.map((call: unknown[]) => call.slice(1))))
    ).not.toContain('preview_iframe');
  });

  it.each([
    ['format', { params, query: { ...query, format: 'messenger' } }],
    ['adId', { params: { ...params, adId: '0' }, query }],
    ['adSetId', { params: { ...params, adSetId: 'x' }, query }],
  ])('refuses a bad %s before any upstream call', async (field, request) => {
    await controller.getMetaAdPreview(buildReq(request), res, next);

    expect(getMetaAdPreview).not.toHaveBeenCalled();
    expectFieldError(next, field);
  });
});

describe('CampaignOptimizeController.getDailyPerformance (#7965)', () => {
  it('reads the campaign named by the route and query, and refuses one without a brief', async () => {
    const data = { campaign_id: CAMPAIGN, daily: [] };
    getDailyPerformance.mockResolvedValue(data);

    await controller.getDailyPerformance(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    expect(getDailyPerformance).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN }, null);
    expect(res.json).toHaveBeenCalledWith(data);

    await controller.getDailyPerformance(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf' } }), res, next);
    expect(getDailyPerformance).toHaveBeenCalledTimes(1);
    expectFieldError(next, 'briefId');
  });

  it('reads the days asked for, and refuses a range that cannot be read before any upstream call (#7969)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T10:00:00Z') });
    onTestFinished(() => void vi.useRealTimers());
    getDailyPerformance.mockResolvedValue({ campaign_id: CAMPAIGN, daily: [] });
    const readDays = (days: Record<string, unknown>): Promise<void> =>
      controller.getDailyPerformance(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF, ...days } }), res, next);

    await readDays({ startDate: '2026-11-01', endDate: '2026-11-30' });
    expect(getDailyPerformance).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), { startDate: '2026-11-01', endDate: '2026-11-30' });

    getDailyPerformance.mockClear();
    await readDays({ startDate: '2026-11-01' });
    expectFieldError(next, 'startDate');
    vi.mocked(next).mockClear();
    await readDays({ startDate: ['2026-11-01'], endDate: '2026-11-30' });
    expectFieldError(next, 'startDate');
    vi.mocked(next).mockClear();
    await readDays({ startDate: '2026-11-01', endDate: '2999-01-01' });
    expectFieldError(next, 'endDate');
    expect(getDailyPerformance).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.listMetaAds', () => {
  const params = { campaignId: CAMPAIGN, adSetId: '120210000000000888' };

  it("reads one ad set's ads with the target from the route and query, and answers them as is", async () => {
    const data = { ad_set_id: '120210000000000888', ads: [], ad_count: 0, truncated: true };
    listMetaAds.mockResolvedValue(data);

    await controller.listMetaAds(buildReq({ params, query: { project: 'tlf', briefId: BRIEF, window: 'last_14_days' } }), res, next);

    expect(listMetaAds).toHaveBeenCalledWith(
      expect.anything(),
      { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN, adSetId: '120210000000000888' },
      'last_14_days'
    );
    expect(res.json).toHaveBeenCalledWith(data);
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves the window to upstream when it is omitted', async () => {
    listMetaAds.mockResolvedValue({ ads: [], ad_count: 0, truncated: false });

    await controller.listMetaAds(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(listMetaAds).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ adSetId: '120210000000000888' }), undefined);
  });

  it.each([
    ['campaignId', { ...params, campaignId: '123' }, { project: 'tlf', briefId: BRIEF }],
    ['project', params, { briefId: BRIEF }],
    ['project', params, { project: '', briefId: BRIEF }],
    ['briefId', params, { project: 'tlf' }],
    ['briefId', params, { project: 'tlf', briefId: 'not-a-uuid' }],
    ['adSetId', { ...params, adSetId: '0123' }, { project: 'tlf', briefId: BRIEF }],
    ['adSetId', { ...params, adSetId: '12a34' }, { project: 'tlf', briefId: BRIEF }],
    ['adSetId', { ...params, adSetId: '1'.repeat(33) }, { project: 'tlf', briefId: BRIEF }],
    ['window', params, { project: 'tlf', briefId: BRIEF, window: 'last_9_days' }],
    ['window', params, { project: 'tlf', briefId: BRIEF, window: ['today'] }],
  ])('refuses a bad %s with a 400 field error before any round trip', async (field, p, query) => {
    await controller.listMetaAds(buildReq({ params: p, query }), res, next);

    expectFieldError(next, field);
    expect(vi.mocked(next).mock.calls[0][0]).toMatchObject({ statusCode: 400 });
    expect(listMetaAds).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('hands an upstream failure to the error handler', async () => {
    const failure = new Error('upstream 409');
    listMetaAds.mockRejectedValue(failure);

    await controller.listMetaAds(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.updateMetaAdSetStatus', () => {
  const params = { campaignId: CAMPAIGN, adSetId: '120210000000000888' };
  const body = { briefId: BRIEF, status: 'PAUSED', etag: '"4"' };

  it('passes the etag through for If-Match and answers the upstream result', async () => {
    updateMetaAdSetStatus.mockResolvedValue({ outcome: 'APPLIED', etag: '"4"' });

    await controller.updateMetaAdSetStatus(buildReq({ params, body }), res, next);

    expect(updateMetaAdSetStatus).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      adSetId: '120210000000000888',
      status: 'PAUSED',
      etag: '"4"',
    });
    expect(res.json).toHaveBeenCalledWith({ outcome: 'APPLIED', etag: '"4"' });
  });

  it.each([
    ['adSetId', { ...params, adSetId: '0123' }, body],
    ['adSetId', { ...params, adSetId: '1/2' }, body],
    ['status', params, { ...body, status: 'paused' }],
    ['etag', params, { ...body, etag: '' }],
    ['etag', params, { ...body, etag: '"4"\r\nX: y' }],
    ['briefId', params, { ...body, briefId: 'b-1' }],
    ['body', params, [body]],
  ])('refuses a bad %s before any round trip', async (field, p, b) => {
    await controller.updateMetaAdSetStatus(buildReq({ params: p, body: b }), res, next);

    expectFieldError(next, field);
    expect(updateMetaAdSetStatus).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController Reddit entity status (#7524)', () => {
  const params = { campaignId: CAMPAIGN, entityId: 'g_1' };
  const body = { briefId: BRIEF, status: 'PAUSED', etag: '"7"' };
  const flagOn = (): void => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceRedditEntityStatus);
  };

  it('answers 404 for the list and the levers while the flag is off', async () => {
    await controller.listRedditEntities(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    await controller.updateRedditEntityStatus(buildReq({ params, body }), res, next, 'ad');

    expect(vi.mocked(next).mock.calls.map((call) => (call[0] as unknown) instanceof ResourceNotFoundError)).toEqual([true, true]);
    expect(listRedditEntities).not.toHaveBeenCalled();
    expect(updateRedditEntityStatus).not.toHaveBeenCalled();
  });

  it('reads the list, and sends one lever with its kind and the etag for If-Match', async () => {
    flagOn();
    listRedditEntities.mockResolvedValue({ entity_count: 0, truncated: false, entities: [], etag: '"7"' });
    updateRedditEntityStatus.mockResolvedValue({ outcome: 'APPLIED', deliberately_paused: true, etag: '"8"' });

    await controller.listRedditEntities(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    await controller.updateRedditEntityStatus(buildReq({ params, body }), res, next, 'ad_group');

    expect(listRedditEntities).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN });
    expect(updateRedditEntityStatus).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      kind: 'ad_group',
      entityId: 'g_1',
      status: 'PAUSED',
      etag: '"7"',
    });
    expect(res.json).toHaveBeenLastCalledWith({ outcome: 'APPLIED', deliberately_paused: true, etag: '"8"' });
  });

  it.each([
    ['entityId', { ...params, entityId: '../x' }, body],
    ['entityId', { ...params, entityId: 'a'.repeat(65) }, body],
    ['status', params, { ...body, status: 'paused' }],
    ['status', params, { ...body, status: 'ARCHIVED' }],
    ['etag', params, { briefId: BRIEF, status: 'PAUSED' }],
    ['etag', params, { ...body, etag: '' }],
    ['etag', params, { ...body, etag: '"7"\r\nX-Injected: y' }],
    ['briefId', params, { ...body, briefId: 'b-1' }],
  ])('refuses a bad %s before any round trip', async (field, p, b) => {
    flagOn();
    await controller.updateRedditEntityStatus(buildReq({ params: p, body: b }), res, next, 'ad');

    expectFieldError(next, field);
    expect(updateRedditEntityStatus).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController Reddit ad creative (#7566)', () => {
  const params = { campaignId: CAMPAIGN, adId: 'a_1' };
  const body = { briefId: BRIEF, etag: '"7"', headline: ' Register now ', callToAction: 'sign up', imageUrl: 'https://events.example.org/b.png' };
  // The gate is the create cutover AND the lever's own flag.
  const flagsOn = (): void => {
    isServerFeatureEnabled.mockImplementation(
      (flag) =>
        flag === ServerFeatureFlag.CampaignServiceRedditAdCreativeUpdate ||
        flag === ServerFeatureFlag.CampaignServiceCreate ||
        flag === ServerFeatureFlag.CampaignServiceBriefs ||
        flag === ServerFeatureFlag.CampaignServiceJobs
    );
  };

  it('answers 404 while the flag is off, or without the create cutover', async () => {
    await controller.changeRedditAdCreative(buildReq({ params, body }), res, next);
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceRedditAdCreativeUpdate);
    await controller.changeRedditAdCreative(buildReq({ params, body }), res, next);

    expect(vi.mocked(next).mock.calls.map((call) => (call[0] as unknown) instanceof ResourceNotFoundError)).toEqual([true, true]);
    expect(changeRedditAdCreative).not.toHaveBeenCalled();
  });

  it('sends the checked change with the etag for If-Match', async () => {
    flagsOn();
    changeRedditAdCreative.mockResolvedValue({ ad_id: 'a_1', post_id: 't3_n', click_url_changed: false, etag: '"7"' });

    await controller.changeRedditAdCreative(buildReq({ params, body }), res, next);

    expect(changeRedditAdCreative).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      adId: 'a_1',
      etag: '"7"',
      change: { headline: 'Register now', callToAction: 'Sign Up', imageUrl: 'https://events.example.org/b.png' },
    });
    expect(res.json).toHaveBeenCalledWith({ ad_id: 'a_1', post_id: 't3_n', click_url_changed: false, etag: '"7"' });
  });

  it.each([
    ['adId', { ...params, adId: '../x' }, body],
    ['headline', params, { ...body, headline: '' }],
    ['imageUrl', params, { ...body, imageAssetId: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' }],
    ['clickUrl', params, { ...body, clickUrl: 'javascript:alert(1)' }],
    ['etag', params, { ...body, etag: '' }],
    ['etag', params, { ...body, etag: '"7"\r\nX-Injected: y' }],
    ['briefId', params, { ...body, briefId: 'b-1' }],
    // The Reddit assets flag is off in flagsOn, so a stored image is refused.
    ['imageAssetId', params, { briefId: BRIEF, etag: '"7"', headline: 'Hi', imageAssetId: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' }],
  ])('refuses a bad %s before any round trip', async (field, p, b) => {
    flagsOn();
    await controller.changeRedditAdCreative(buildReq({ params: p, body: b }), res, next);

    expectFieldError(next, field);
    expect(changeRedditAdCreative).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.updateMetaAdStatus', () => {
  const params = { campaignId: CAMPAIGN, adSetId: '120210000000000888', adId: '120210000000000999' };
  const body = { briefId: BRIEF, status: 'ACTIVE', etag: '"4"' };

  it('validates as the ad-set lever does and forwards the ad id', async () => {
    updateMetaAdStatus.mockResolvedValue({ outcome: 'APPLIED', etag: '"5"' });

    await controller.updateMetaAdStatus(buildReq({ params, body }), res, next);

    expect(updateMetaAdStatus).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      adSetId: '120210000000000888',
      adId: '120210000000000999',
      status: 'ACTIVE',
      etag: '"4"',
    });
    expect(res.json).toHaveBeenCalledWith({ outcome: 'APPLIED', etag: '"5"' });
  });

  it.each([
    ['adId', { ...params, adId: '0999' }, body],
    ['adId', { ...params, adId: '9/9' }, body],
    ['adSetId', { ...params, adSetId: '0123' }, body],
    ['status', params, { ...body, status: 'active' }],
  ])('refuses a bad %s before any round trip', async (field, p, b) => {
    await controller.updateMetaAdStatus(buildReq({ params: p, body: b }), res, next);

    expectFieldError(next, field);
    expect(updateMetaAdStatus).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.addMetaAd (#7959)', () => {
  const params = { campaignId: CAMPAIGN };
  const body = { briefId: BRIEF, etag: '"4"', primaryText: ' Join us ', headline: 'Open source summit' };

  it('sends the ad with the row etag behind its own flag, and answers the upstream result', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceMetaAdAdd);
    addMetaAd.mockResolvedValue({ ad_id: '12', status: 'PAUSED', etag: '"4"' });

    await controller.addMetaAd(buildReq({ params, body }), res, next);

    const ad = { primaryText: 'Join us', headline: 'Open source summit', activate: false };
    expect(addMetaAd).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN, etag: '"4"', ad });
    expect(res.json).toHaveBeenCalledWith({ ad_id: '12', status: 'PAUSED', etag: '"4"' });
  });

  it('is not found while its flag is off, whatever other flags say', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceMetaAdAdd);

    await controller.addMetaAd(buildReq({ params, body }), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(addMetaAd).not.toHaveBeenCalled();
  });

  it.each([
    ['campaignId', { campaignId: 'c-1' }, body],
    ['etag', params, { ...body, etag: '' }],
    ['headline', params, { ...body, headline: '' }],
  ])('refuses a bad %s before any round trip', async (field, p, b) => {
    isServerFeatureEnabled.mockReturnValue(true);

    await controller.addMetaAd(buildReq({ params: p, body: b }), res, next);

    expectFieldError(next, field);
    expect(addMetaAd).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.adoptCampaign', () => {
  const body = { briefId: BRIEF, platform: 'reddit-ads', platformCampaignId: 't2_abc123' };

  it('answers 201 with the adopted row', async () => {
    adoptCampaign.mockResolvedValue({ id: CAMPAIGN, etag: '"1"' });

    await controller.adoptCampaign(buildReq({ body }), res, next);

    expect(adoptCampaign).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      platform: 'reddit-ads',
      platformCampaignId: 't2_abc123',
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: CAMPAIGN, etag: '"1"' });
  });

  it('accepts LinkedIn now that campaign-service adopts it', async () => {
    adoptCampaign.mockResolvedValue({ id: CAMPAIGN });

    await controller.adoptCampaign(buildReq({ body: { ...body, platform: 'linkedin-ads', platformCampaignId: '123456' } }), res, next);

    expect(adoptCampaign).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ platform: 'linkedin-ads', platformCampaignId: '123456' }));
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('accepts Google Ads, which campaign-service adopts (#7380)', async () => {
    adoptCampaign.mockResolvedValue({ id: CAMPAIGN });

    await controller.adoptCampaign(buildReq({ body: { ...body, platform: 'google-ads', platformCampaignId: '24183781329' } }), res, next);

    expect(adoptCampaign).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ platform: 'google-ads', platformCampaignId: '24183781329' }));
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it.each([
    ['platform', { ...body, platform: 'hubspot' }],
    ['platformCampaignId', { ...body, platformCampaignId: ' 123' }],
    ['platformCampaignId', { ...body, platformCampaignId: 'x'.repeat(65) }],
  ])('refuses a bad %s', async (field, b) => {
    await controller.adoptCampaign(buildReq({ body: b }), res, next);

    expectFieldError(next, field);
    expect(adoptCampaign).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.removeKeywordTargeting', () => {
  const params = { campaignId: CAMPAIGN };

  it('sends Reddit keywords verbatim with the revision', async () => {
    removeKeywordTargeting.mockResolvedValue({ applied_count: 1 });

    await controller.removeKeywordTargeting(
      buildReq({ params, body: { briefId: BRIEF, keywords: [{ keyword: ' Cloud ' }], revision: 'sha256:abc' } }),
      res,
      next
    );

    expect(removeKeywordTargeting).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      keywords: [{ keyword: ' Cloud ' }],
      revision: 'sha256:abc',
    });
  });

  it('sends X criterion ids with no revision', async () => {
    removeKeywordTargeting.mockResolvedValue({ applied_count: 1 });

    await controller.removeKeywordTargeting(buildReq({ params, body: { briefId: BRIEF, keywords: [{ criterionId: '2kzxf' }] } }), res, next);

    expect(removeKeywordTargeting).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ keywords: [{ criterionId: '2kzxf' }], revision: undefined })
    );
  });

  it.each([
    ['keywords', { briefId: BRIEF, keywords: [] }],
    ['keywords', { briefId: BRIEF, keywords: Array.from({ length: MAX_KEYWORD_TARGETING_REMOVALS + 1 }, () => ({ keyword: 'k' })) }],
    ['keywords[0]', { briefId: BRIEF, keywords: [{ keyword: 'k', criterionId: '1' }] }],
    ['keywords[0]', { briefId: BRIEF, keywords: [{ keyword: '   ' }] }],
    ['keywords[0]', { briefId: BRIEF, keywords: [{ criterionId: '../x' }] }],
    ['keywords[1]', { briefId: BRIEF, keywords: [{ keyword: 'k' }, { criterionId: '1' }] }],
    ['revision', { briefId: BRIEF, keywords: [{ keyword: 'k' }], revision: '' }],
  ])('refuses a bad %s before any round trip', async (field, body) => {
    await controller.removeKeywordTargeting(buildReq({ params, body }), res, next);

    expectFieldError(next, field);
    expect(removeKeywordTargeting).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.getCampaignRecord', () => {
  it('answers the row with whether this deployment can toggle it', async () => {
    getCampaign.mockResolvedValue({ id: CAMPAIGN, platform: 'linkedin-ads', etag: '"4"' });
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceStatusToggle);

    await controller.getCampaignRecord(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(getCampaign).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN });
    expect(res.json).toHaveBeenCalledWith({ campaign: { id: CAMPAIGN, platform: 'linkedin-ads', etag: '"4"' }, statusToggleEnabled: true });
  });

  it.each([
    ['campaignId', { campaignId: 'not-a-uuid' }, { project: 'tlf', briefId: BRIEF }],
    ['briefId', { campaignId: CAMPAIGN }, { project: 'tlf', briefId: 'nope' }],
    ['project', { campaignId: CAMPAIGN }, { project: ' ', briefId: BRIEF }],
  ])('refuses a bad %s before any upstream call', async (field, params, query) => {
    await controller.getCampaignRecord(buildReq({ params, query }), res, next);

    expectFieldError(next, field);
    expect(getCampaign).not.toHaveBeenCalled();
  });

  it('hands an upstream failure to the error middleware', async () => {
    const failure = new Error('upstream');
    getCampaign.mockRejectedValue(failure);

    await controller.getCampaignRecord(buildReq({ params: { campaignId: CAMPAIGN }, query: { project: 'tlf', briefId: BRIEF } }), res, next);

    expect(next).toHaveBeenCalledWith(failure);
  });
});

describe('CampaignOptimizeController.listAdoptableBriefs', () => {
  it('answers 404 while campaign-service briefs are OFF', async () => {
    await controller.listAdoptableBriefs(buildReq({}), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(listAdoptableBriefs).not.toHaveBeenCalled();
  });

  it('lists the briefs once the flag is ON, and requires a project', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceBriefs);
    listAdoptableBriefs.mockResolvedValue([{ id: BRIEF, eventSlug: 'kubecon', programType: 'events', platforms: [] }]);

    await controller.listAdoptableBriefs(buildReq({ query: { project: ' tlf ' } }), res, next);
    expect(listAdoptableBriefs).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(res.json).toHaveBeenCalledWith({ briefs: [{ id: BRIEF, eventSlug: 'kubecon', programType: 'events', platforms: [] }] });

    await controller.listAdoptableBriefs(buildReq({ query: {} }), res, next);
    expectFieldError(next, 'project');
    expect(listAdoptableBriefs).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignOptimizeController.listEventBriefs', () => {
  const query = { project: 'tlf', event_url: 'https://events.example.org/con/' };

  it('answers 404 while campaign-service briefs are OFF', async () => {
    await controller.listEventBriefs(buildReq({ query }), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(listEventBriefs).not.toHaveBeenCalled();
  });

  it('lists the briefs of the page, defaulting to the paid brief', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceBriefs);
    listEventBriefs.mockResolvedValue([]);

    await controller.listEventBriefs(buildReq({ query }), res, next);
    expect(listEventBriefs).toHaveBeenCalledWith(expect.anything(), 'tlf', query.event_url, 'paid-marketing', '');
    expect(res.json).toHaveBeenCalledWith({ briefs: [] });
  });

  it.each([
    ['project', { project: '' }],
    ['event_url', { event_url: 'not a url' }],
    ['event_url', { event_url: [query.event_url, query.event_url] }],
    ['delivery_type', { delivery_type: 'fax' }],
    ['stage', { stage: 'Never' }],
  ])('refuses a bad %s before the read', async (field, change) => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceBriefs);

    await controller.listEventBriefs(buildReq({ query: { ...query, ...change } }), res, next);

    expectFieldError(next, field);
    expect(listEventBriefs).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.addRedditKeywordTargeting', () => {
  const params = { campaignId: CAMPAIGN };

  it('answers 404 while LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD is off', async () => {
    await controller.addRedditKeywordTargeting(buildReq({ params, body: { briefId: BRIEF, keywords: ['ebpf'] } }), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(addRedditKeywordTargeting).not.toHaveBeenCalled();
  });

  it('sends a normalized list and refuses one the panel would not have sent', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceRedditKeywordAdd);
    addRedditKeywordTargeting.mockResolvedValue({ applied_count: 1 });

    await controller.addRedditKeywordTargeting(buildReq({ params, body: { briefId: BRIEF, keywords: ['ebpf', 'service mesh'] } }), res, next);
    expect(addRedditKeywordTargeting).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      keywords: ['ebpf', 'service mesh'],
    });

    addRedditKeywordTargeting.mockClear();
    await controller.addRedditKeywordTargeting(buildReq({ params, body: { briefId: BRIEF, keywords: [' ebpf'] } }), res, next);
    expectFieldError(next, 'keywords');
    expect(addRedditKeywordTargeting).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController.addGoogleKeywords', () => {
  const params = { campaignId: CAMPAIGN };
  const entry = { text: 'kubecon', matchType: 'Exact', cpcBid: 1.5 };

  it('answers 404 while LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD is off', async () => {
    await controller.addGoogleKeywords(buildReq({ params, body: { briefId: BRIEF, entries: [entry] } }), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(addGoogleKeywords).not.toHaveBeenCalled();
  });

  it('sends normalized entries with the ad group, and refuses one the panel would not have sent', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceGoogleKeywordAdd);
    addGoogleKeywords.mockResolvedValue({ applied_count: 1 });

    await controller.addGoogleKeywords(buildReq({ params, body: { briefId: BRIEF, adGroupId: '11', entries: [entry] } }), res, next);
    expect(addGoogleKeywords).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      adGroupId: '11',
      entries: [entry],
    });

    addGoogleKeywords.mockClear();
    await controller.addGoogleKeywords(buildReq({ params, body: { briefId: BRIEF, entries: [{ ...entry, text: 'c++' }] } }), res, next);
    expectFieldError(next, 'entries');
    expect(addGoogleKeywords).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController Google negatives (G29)', () => {
  const params = { campaignId: CAMPAIGN };
  const list = 'customers/123/sharedSets/55';

  it('answers 404 on every route while LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE is off', async () => {
    await controller.getGoogleNegatives(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    await controller.removeGoogleNegativeKeywords(buildReq({ params, body: { briefId: BRIEF, criterionIds: ['11'] } }), res, next);
    await controller.changeGoogleSharedNegativeLists(buildReq({ params, body: { briefId: BRIEF, attach: [list] } }), res, next);

    expect(vi.mocked(next).mock.calls.map((call) => call[0])).toEqual([
      expect.any(ResourceNotFoundError),
      expect.any(ResourceNotFoundError),
      expect.any(ResourceNotFoundError),
    ]);
    expect(getGoogleNegatives).not.toHaveBeenCalled();
    expect(removeGoogleNegativeKeywords).not.toHaveBeenCalled();
    expect(changeGoogleSharedNegativeLists).not.toHaveBeenCalled();
  });

  it('passes the read bodies on, and refuses one the panel would not have sent', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceGoogleNegativeKeywordRemove);
    removeGoogleNegativeKeywords.mockResolvedValue({ removed_count: 1 });
    changeGoogleSharedNegativeLists.mockResolvedValue({ applied_count: 1 });

    await controller.removeGoogleNegativeKeywords(buildReq({ params, body: { briefId: BRIEF, criterionIds: ['11'] } }), res, next);
    expect(removeGoogleNegativeKeywords).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      criterionIds: ['11'],
    });

    await controller.changeGoogleSharedNegativeLists(buildReq({ params, body: { briefId: BRIEF, detach: [list] } }), res, next);
    expect(changeGoogleSharedNegativeLists).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      attach: [],
      detach: [list],
    });

    removeGoogleNegativeKeywords.mockClear();
    await controller.removeGoogleNegativeKeywords(buildReq({ params, body: { briefId: BRIEF, criterionIds: ['11', '11'] } }), res, next);
    expectFieldError(next, 'criterionIds');
    expect(removeGoogleNegativeKeywords).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeController google bid strategy (G27)', () => {
  const params = { campaignId: CAMPAIGN };

  it('answers 404 on both routes while LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE is off', async () => {
    await controller.getGoogleBidStrategy(buildReq({ params, query: { project: 'tlf', briefId: BRIEF } }), res, next);
    await controller.updateGoogleBidStrategy(buildReq({ params, body: { briefId: BRIEF, strategy: 'manual-cpc' } }), res, next);

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(vi.mocked(next).mock.calls[1][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(getGoogleBidStrategy).not.toHaveBeenCalled();
    expect(updateGoogleBidStrategy).not.toHaveBeenCalled();
  });

  it('sends a change the card would send, and refuses one it would not', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceGoogleBidStrategyUpdate);
    updateGoogleBidStrategy.mockResolvedValue({ strategy: 'target-cpa' });

    await controller.updateGoogleBidStrategy(buildReq({ params, body: { briefId: BRIEF, strategy: 'target-cpa', targetCpa: 25 } }), res, next);
    expect(updateGoogleBidStrategy).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: BRIEF,
      campaignId: CAMPAIGN,
      strategy: 'target-cpa',
      targetCpa: 25,
      targetRoas: undefined,
    });

    updateGoogleBidStrategy.mockClear();
    await controller.updateGoogleBidStrategy(buildReq({ params, body: { briefId: BRIEF, strategy: 'manual-cpc', targetCpa: 25 } }), res, next);
    expectFieldError(next, 'targetCpa');
    expect(updateGoogleBidStrategy).not.toHaveBeenCalled();
  });
});
