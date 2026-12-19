// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthorizationError, MicroserviceError, ServiceValidationError } from '../errors';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// Changing a live LinkedIn campaign's targeting from the Optimize tab (#7404): campaign-service's
// `update-campaign-targeting`, refused here first on the create's rules, the update's own and the segment role.
const { updateCampaignTargeting, getCampaignTargeting, isServerFeatureEnabled, logger, checkProjectGlobalMarketingOpsStrict } = vi.hoisted(() => ({
  updateCampaignTargeting: vi.fn(),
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
const US = 'urn:li:geo:103644278';
const VALID = { briefId: 'b-1', etag: '"4"', targeting: { include: [{ skills: ['urn:li:skill:17'] }] }, geoTargets: [US, US] };

function buildReq(body: unknown, campaignId = CAMPAIGN): Request {
  return { body, params: { campaignId }, query: { project: 'tlf' }, path: `/api/campaigns/${campaignId}/targeting` } as unknown as Request;
}

async function send(body: unknown, campaignId?: string): Promise<{ res: Response; next: NextFunction }> {
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  await new CampaignController().updateCampaignTargeting(buildReq(body, campaignId), res, next);
  return { res, next };
}

function refusal(next: NextFunction): { field: string; message: string } {
  const error = vi.mocked(next).mock.calls[0]?.[0] as unknown as ServiceValidationError;
  expect(error).toBeInstanceOf(ServiceValidationError);
  return error.validationErrors[0];
}

describe('CampaignController.updateCampaignTargeting (#7404)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockImplementation(() => true);
    checkProjectGlobalMarketingOpsStrict.mockResolvedValue(true);
    updateCampaignTargeting.mockResolvedValue({ id: CAMPAIGN, platform: 'linkedin-ads', status: 'active', version: 5, etag: '"5"' });
  });

  it('sends the whole targeting and each location once, and answers the row it got back', async () => {
    const { res, next } = await send(VALID);

    expect(next).not.toHaveBeenCalled();
    expect(updateCampaignTargeting).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: CAMPAIGN,
      targeting: VALID.targeting,
      geoTargets: [US],
      etag: '"4"',
    });
    expect(res.json).toHaveBeenCalledWith({ campaignId: CAMPAIGN, etag: '"5"', serviceStatus: 'active' });
  });

  it('is not found while this deployment cannot send custom LinkedIn targeting', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInTargeting);

    const { next } = await send(VALID);

    expect((vi.mocked(next).mock.calls[0][0] as unknown as MicroserviceError).statusCode).toBe(404);
    expect(updateCampaignTargeting).not.toHaveBeenCalled();
  });

  it.each<[string, unknown, string, string | undefined]>([
    ['a campaign id that is not a UUID', VALID, 'campaignId', 'c-1'],
    ['no etag', { ...VALID, etag: '' }, 'etag', undefined],
    ['no brief', { ...VALID, briefId: ' ' }, 'briefId', undefined],
    ['no location', { ...VALID, geoTargets: [] }, 'geoTargets', undefined],
    [
      'an excluded group, which the create refuses too',
      { ...VALID, targeting: { include: [{ skills: ['urn:li:skill:1'] }], exclude: { groups: ['urn:li:group:2'] } } },
      'targeting.exclude.groups',
      undefined,
    ],
  ])('refuses %s before any upstream call', async (_label, body, field, campaignId) => {
    const { next } = await send(body, campaignId);

    expect(refusal(next).field).toBe(field);
    expect(updateCampaignTargeting).not.toHaveBeenCalled();
  });

  it('refuses ad segments to a caller without global_marketing_ops on the project', async () => {
    checkProjectGlobalMarketingOpsStrict.mockResolvedValue(false);

    const { next } = await send({ ...VALID, targeting: { include: [{ audienceMatchingSegments: ['urn:li:adSegment:9'] }] } });

    expect(vi.mocked(next).mock.calls[0][0]).toBeInstanceOf(AuthorizationError);
    expect(updateCampaignTargeting).not.toHaveBeenCalled();
  });

  it("passes campaign-service's refusal on unchanged", async () => {
    const upstream = new MicroserviceError('campaign was adopted', 409, 'CONFLICT', { operation: 'update_campaign_targeting', service: 'campaign_service' });
    updateCampaignTargeting.mockRejectedValue(upstream);

    const { next } = await send(VALID);

    expect(next).toHaveBeenCalledWith(upstream);
  });
});

// The live targeting the panel opens on (#7505): gated as the update is, then campaign-service's answer as it came.
describe('CampaignController.getCampaignTargeting (#7505)', () => {
  const BRIEF = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const READ = { campaign_id: CAMPAIGN, version: 4, etag: '"4"', geo_targets: [US], location_facet: 'locations', targeting: { include: [] }, editable: false };

  async function read(query: Record<string, string>, campaignId = CAMPAIGN): Promise<{ res: Response; next: NextFunction }> {
    const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    const req = { params: { campaignId }, query, path: `/api/campaigns/${campaignId}/targeting` } as unknown as Request;
    await new CampaignController().getCampaignTargeting(req, res, next);
    return { res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockImplementation(() => true);
    getCampaignTargeting.mockResolvedValue(READ);
  });

  it("reads the campaign's targeting under the project slug and answers it unchanged", async () => {
    const { res, next } = await read({ project: 'tlf', briefId: BRIEF });

    expect(next).not.toHaveBeenCalled();
    expect(getCampaignTargeting).toHaveBeenCalledWith(expect.anything(), { projectSlug: 'tlf', briefId: BRIEF, campaignId: CAMPAIGN });
    expect(res.json).toHaveBeenCalledWith(READ);
  });

  it('is not found while this deployment cannot send custom LinkedIn targeting', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInTargeting);

    const { next } = await read({ project: 'tlf', briefId: BRIEF });

    expect((vi.mocked(next).mock.calls[0][0] as unknown as MicroserviceError).statusCode).toBe(404);
    expect(getCampaignTargeting).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, string>, string, string | undefined]>([
    ['a campaign id that is not a UUID', { project: 'tlf', briefId: BRIEF }, 'campaignId', 'c-1'],
    ['no project', { briefId: BRIEF }, 'project', undefined],
    ['a brief that is not a UUID', { project: 'tlf', briefId: 'b-1' }, 'briefId', undefined],
  ])('refuses %s before any upstream call', async (_label, query, field, campaignId) => {
    const { next } = await read(query, campaignId);

    expect(refusal(next).field).toBe(field);
    expect(getCampaignTargeting).not.toHaveBeenCalled();
  });

  it("passes campaign-service's 403 on unchanged", async () => {
    const upstream = new MicroserviceError('requires global_marketing_ops', 403, 'FORBIDDEN', {
      operation: 'get_campaign_targeting',
      service: 'campaign_service',
    });
    getCampaignTargeting.mockRejectedValue(upstream);

    const { next } = await read({ project: 'tlf', briefId: BRIEF });

    expect(next).toHaveBeenCalledWith(upstream);
  });
});
