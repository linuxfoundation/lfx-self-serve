// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// Changing a live Reddit campaign's targeting from the Optimize tab (#7525): the same routes as LinkedIn's with
// `platform: reddit-ads`, behind their own flag, held to campaign-service's member rules, with no marketing-ops check.
const { updateCampaignTargeting, updateRedditCampaignTargeting, getCampaignTargeting, isServerFeatureEnabled, logger, checkProjectGlobalMarketingOpsStrict } =
  vi.hoisted(() => ({
    updateCampaignTargeting: vi.fn(),
    updateRedditCampaignTargeting: vi.fn(),
    getCampaignTargeting: vi.fn(),
    isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => true),
    logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
    checkProjectGlobalMarketingOpsStrict: vi.fn(async () => true),
  }));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public updateCampaignTargeting = updateCampaignTargeting;
      public updateRedditCampaignTargeting = updateRedditCampaignTargeting;
      public getCampaignTargeting = getCampaignTargeting;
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
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));
vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: {
    checkRootWriter: vi.fn(async () => true),
    checkRootCampaignManager: vi.fn(async () => true),
    checkProjectGlobalMarketingOpsStrict,
  },
}));

import { CampaignController } from './campaign.controller';

const CAMPAIGN = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const BRIEF = '9b2504e0-4f89-11d3-9a0c-0305e82c3301';
const VALID = { briefId: 'b-1', etag: '"4"', platform: 'reddit-ads', redditTargeting: { communities: ['r/Rust'], interests: [] } };
const REDDIT_READ = { campaign_id: CAMPAIGN, platform_campaign_id: 't2_1', version: 4, editable: true, reddit_targeting: { communities: ['rust'] } };
const LINKEDIN_READ = { campaign_id: CAMPAIGN, platform_campaign_id: '777', version: 4, editable: true, geo_targets: [], targeting: { include: [] } };
const onlyReddit = (flag: unknown): boolean => flag !== ServerFeatureFlag.CampaignServiceLinkedInTargeting;
const onlyLinkedIn = (flag: unknown): boolean => flag !== ServerFeatureFlag.CampaignServiceRedditTargetingUpdate;

async function send(body: unknown): Promise<NextFunction> {
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  const req = { body, params: { campaignId: CAMPAIGN }, query: { project: 'tlf' }, path: `/api/campaigns/${CAMPAIGN}/targeting` } as unknown as Request;
  await new CampaignController().updateCampaignTargeting(req, res, next);
  return next;
}

async function read(query: Record<string, string>): Promise<{ res: Response; next: NextFunction }> {
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  const req = { params: { campaignId: CAMPAIGN }, query, path: `/api/campaigns/${CAMPAIGN}/targeting` } as unknown as Request;
  await new CampaignController().getCampaignTargeting(req, res, next);
  return { res, next };
}

const statusOf = (next: NextFunction): number | undefined => (vi.mocked(next).mock.calls[0]?.[0] as unknown as MicroserviceError | undefined)?.statusCode;
const fieldOf = (next: NextFunction): string | undefined =>
  (vi.mocked(next).mock.calls[0]?.[0] as unknown as ServiceValidationError | undefined)?.validationErrors?.[0]?.field;

describe('CampaignController Reddit targeting (#7525)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockImplementation(onlyReddit);
    updateRedditCampaignTargeting.mockResolvedValue({ id: CAMPAIGN, platform: 'reddit-ads', status: 'active', version: 5, etag: '"5"' });
  });

  it('sends only the members given, normalized, with no marketing-ops check, behind the Reddit flag alone', async () => {
    const next = await send(VALID);

    expect(next).not.toHaveBeenCalled();
    expect(updateRedditCampaignTargeting).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: CAMPAIGN,
      redditTargeting: { communities: ['Rust'], interests: [] },
      etag: '"4"',
    });
    expect(updateCampaignTargeting).not.toHaveBeenCalled();
    expect(checkProjectGlobalMarketingOpsStrict).not.toHaveBeenCalled();
  });

  it.each<[string, (flag: unknown) => boolean, unknown, number | undefined, string | undefined]>([
    ['a Reddit change while only the LinkedIn flag is on', onlyLinkedIn, VALID, 404, undefined],
    ['a LinkedIn body sent as Reddit', onlyReddit, { ...VALID, targeting: { include: [] } }, 400, 'targeting'],
    ['cleared communities', onlyReddit, { ...VALID, redditTargeting: { communities: [] } }, 400, 'redditTargeting.communities'],
    ['another platform', onlyReddit, { ...VALID, platform: 'meta-ads' }, 400, 'platform'],
  ])('refuses %s before any upstream call', async (_label, flags, body, status, field) => {
    isServerFeatureEnabled.mockImplementation(flags);
    const next = await send(body);

    expect(statusOf(next)).toBe(status);
    expect(fieldOf(next)).toBe(field);
    expect(updateRedditCampaignTargeting).not.toHaveBeenCalled();
  });

  it.each<[string, (flag: unknown) => boolean, Record<string, string>, unknown, number | undefined, string | undefined]>([
    ['answers a Reddit read behind the Reddit flag', onlyReddit, { platform: 'reddit-ads' }, REDDIT_READ, undefined, undefined],
    ['is not found for a Reddit read while only the LinkedIn flag is on', onlyLinkedIn, { platform: 'reddit-ads' }, REDDIT_READ, 404, undefined],
    ['refuses a LinkedIn read that reaches a Reddit row', onlyLinkedIn, {}, REDDIT_READ, 400, 'platform'],
    ['refuses a Reddit read that reaches a LinkedIn row', onlyReddit, { platform: 'reddit-ads' }, LINKEDIN_READ, 400, 'platform'],
  ])('%s', async (_label, flags, platform, answer, status, field) => {
    isServerFeatureEnabled.mockImplementation(flags);
    getCampaignTargeting.mockResolvedValue(answer);

    const { res, next } = await read({ project: 'tlf', briefId: BRIEF, ...platform });

    expect(statusOf(next)).toBe(status);
    expect(fieldOf(next)).toBe(field);
    if (status === undefined) expect(res.json).toHaveBeenCalledWith(answer);
  });

  it.each<[string, 'read' | 'write', MicroserviceError]>([
    [
      "campaign-service's 400 for a Reddit body on a LinkedIn row",
      'write',
      new MicroserviceError('a linkedin-ads campaign takes targeting and geo_targets, not reddit_targeting', 400, 'BAD_REQUEST', {
        operation: 'update_reddit_campaign_targeting',
        service: 'campaign_service',
      }),
    ],
    [
      "campaign-service's 403 on a Reddit write",
      'write',
      new MicroserviceError('forbidden', 403, 'FORBIDDEN', { operation: 'x', service: 'campaign_service' }),
    ],
    ["campaign-service's 403 on a Reddit read", 'read', new MicroserviceError('forbidden', 403, 'FORBIDDEN', { operation: 'x', service: 'campaign_service' })],
  ])('passes %s on unchanged', async (_label, kind, upstream) => {
    updateRedditCampaignTargeting.mockRejectedValue(upstream);
    getCampaignTargeting.mockRejectedValue(upstream);

    const next = kind === 'write' ? await send(VALID) : (await read({ project: 'tlf', briefId: BRIEF, platform: 'reddit-ads' })).next;

    expect(next).toHaveBeenCalledWith(upstream);
  });
});
