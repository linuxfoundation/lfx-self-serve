// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// The Implement tab's Reddit targeting search route (D24; campaign-service #875). The rules are table rows in
// `campaign-reddit-targeting-search.utils.spec.ts`; these prove the route applies the flags and the rules, and maps the answer.
const { svcSearch, isServerFeatureEnabled, logger } = vi.hoisted(() => ({
  svcSearch: vi.fn(),
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => true),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public searchRedditTargeting = svcSearch;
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
  LinkedInMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../services/linkedin-ads.service', () => ({ getLinkedInConfig: () => ({ accounts: [], targetingProfiles: [] }) }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../utils/persona-helper', () => ({ personaDetectionService: { checkRootWriter: vi.fn(), checkRootCampaignManager: vi.fn() } }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));

import { CampaignController } from './campaign.controller';

const buildReq = (query: Record<string, unknown>): Request => ({ query, path: '/api/campaigns/reddit/targeting-search' }) as unknown as Request;
const buildRes = (): Response => ({ json: vi.fn(), status: vi.fn().mockReturnThis() }) as unknown as Response;
const nextError = (next: NextFunction): unknown => vi.mocked(next).mock.calls[0]?.[0];

describe('CampaignController.searchRedditTargeting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockImplementation(() => true);
  });

  it('searches one country with the trimmed query and serves only regions, cities and DMAs', async () => {
    svcSearch.mockResolvedValueOnce({
      type: 'location',
      options: [
        { id: 'US', name: 'United States', kind: 'country', country: 'US' },
        { id: 'US-VA', name: 'Virginia', kind: 'region', country: 'US', region: 'VA' },
      ],
      option_count: 2,
      truncated: true,
    });
    const res = buildRes();

    await new CampaignController().searchRedditTargeting(buildReq({ project: ' tlf ', type: 'location', country: 'us', query: '  vir ' }), res, vi.fn());

    expect(svcSearch).toHaveBeenCalledWith(expect.anything(), 'tlf', 'location', 'vir', 'US');
    expect(res.json).toHaveBeenCalledWith({ type: 'location', options: [{ id: 'US-VA', name: 'Virginia', kind: 'region', country: 'US' }], truncated: true });
  });

  it.each([
    ['no project', { type: 'interest', query: 'tech' }, 'project'],
    ['a location with no country', { project: 'tlf', type: 'location', query: 'vir' }, 'country'],
    ['a blank query', { project: 'tlf', type: 'interest', query: ' ' }, 'query'],
  ])('refuses %s before any upstream call', async (_name, query, field) => {
    const next = vi.fn();

    await new CampaignController().searchRedditTargeting(buildReq(query), buildRes(), next);

    expect(svcSearch).not.toHaveBeenCalled();
    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe(field);
  });

  it('answers 404 with no upstream call while the search is off, or while the list a kind fills cannot be sent', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceRedditTargetingLookup);
    const off = vi.fn();
    await new CampaignController().searchRedditTargeting(buildReq({ project: 'tlf', type: 'interest', query: 'tech' }), buildRes(), off);
    expect((nextError(off) as MicroserviceError).statusCode).toBe(404);

    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceRedditSubCountryGeo);
    const noList = vi.fn();
    await new CampaignController().searchRedditTargeting(buildReq({ project: 'tlf', type: 'location', country: 'US', query: 'vir' }), buildRes(), noList);
    expect((nextError(noList) as MicroserviceError).statusCode).toBe(404);
    expect(svcSearch).not.toHaveBeenCalled();
  });

  it('answers a Reddit throttle with a try-again 503', async () => {
    svcSearch.mockRejectedValueOnce(new MicroserviceError('throttled', 503, 'SERVICE_UNAVAILABLE', { operation: 'x', service: 'y' }));
    const next = vi.fn();

    await new CampaignController().searchRedditTargeting(buildReq({ project: 'tlf', type: 'interest', query: 'tech' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).code).toBe('REDDIT_TARGETING_SEARCH_UNAVAILABLE');
  });
});
