// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE,
  LINKEDIN_AUDIENCES_RESTRICTED_CODE,
  LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_CODE,
  LINKEDIN_CONVERSIONS_RESTRICTED_CODE,
  LINKEDIN_LEAD_FORMS_RESTRICTED_CODE,
  LINKEDIN_TARGETING_PROFILE_EDIT_FIELD,
} from '@lfx-one/shared/constants';
import type { LinkedInRuntimeConfig } from '@lfx-one/shared/interfaces';

import { ServiceValidationError } from '../errors';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// The LinkedIn targeting edit (#5546): the Implement tab may send the selected profile with entries
// REMOVED, and the controller forwards it to campaign-service only when it is exactly that.
const { createCampaigns, loadBrief, loadBriefById, legacyCreate, isServerFeatureEnabled, logger, linkedInConfig } = vi.hoisted(() => ({
  createCampaigns: vi.fn(),
  loadBrief: vi.fn(),
  loadBriefById: vi.fn(),
  legacyCreate: vi.fn(),
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => true),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
  linkedInConfig: { current: undefined as unknown },
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public createCampaigns = createCampaigns;
      public loadBrief = loadBrief;
      public loadBriefById = loadBriefById;
    },
  };
});
vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/server-feature-flag.helper')>();
  return { ...actual, isServerFeatureEnabled };
});
vi.mock('../services/campaign-proxy.service', () => ({
  CampaignProxyService: class {
    public createCampaign = legacyCreate;
  },
}));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../services/linkedin-ads.service', () => ({ getLinkedInConfig: () => linkedInConfig.current }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));
vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: {
    checkRootWriter: vi.fn(async () => true),
    checkRootCampaignManager: vi.fn(async () => true),
    checkProjectGlobalMarketingOpsStrict: vi.fn(async () => true),
  },
}));

import { personaDetectionService } from '../utils/persona-helper';
import { CampaignController } from './campaign.controller';

const CUTOVER_FLAGS = [ServerFeatureFlag.CampaignServiceCreate, ServerFeatureFlag.CampaignServiceBriefs, ServerFeatureFlag.CampaignServiceJobs];

/** Synthetic facet ids: two profiles, as the ConfigMap carries them. */
const CONFIG: LinkedInRuntimeConfig = {
  defaultAccountId: '500000001',
  defaultOrgId: '600000001',
  accounts: [{ accountId: '500000001', orgId: '600000001', label: 'Example account' }],
  employerExclusions: ['urn:li:company:900001'],
  targetingProfiles: [
    {
      id: 'cloud-native',
      label: 'Cloud Native',
      skills: ['urn:li:skill:101', 'urn:li:skill:102', 'urn:li:skill:103'],
      groups: ['urn:li:group:201', 'urn:li:group:202'],
    },
    { id: 'mcp', label: 'AI / MCP', skills: ['urn:li:skill:301'], groups: ['urn:li:group:401'] },
  ],
};

function buildReq(linkedInConfigBody: Record<string, unknown>): Request {
  return {
    body: { platforms: ['linkedin-ads'], linkedInConfig: { budgetUsd: 100, ...linkedInConfigBody } },
    query: { project: 'tlf', brief_id: 'b-1' },
    path: '/api/campaigns/create',
  } as unknown as Request;
}

function buildRes(): Response {
  return { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
}

function sentLinkedInConfig(): Record<string, unknown> {
  return (createCampaigns.mock.calls[0][4] as Record<string, unknown>)['linkedInConfig'] as Record<string, unknown>;
}

async function create(linkedInConfigBody: Record<string, unknown>): Promise<{ res: Response; next: NextFunction }> {
  const res = buildRes();
  const next = vi.fn() as unknown as NextFunction;
  await new CampaignController().createCampaign(buildReq(linkedInConfigBody), res, next);
  return { res, next };
}

function refusal(next: NextFunction): { field: string; message: string } {
  const error = vi.mocked(next).mock.calls[0]?.[0] as unknown as ServiceValidationError;
  expect(error).toBeInstanceOf(ServiceValidationError);
  return error.validationErrors[0];
}

describe('CampaignController LinkedIn targeting edit (#5546)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkedInConfig.current = CONFIG;
    isServerFeatureEnabled.mockImplementation(() => true);
    loadBriefById.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    loadBrief.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    createCampaigns.mockResolvedValue({ enabled: true, jobId: 'job-1', error: null });
  });

  it('serves the configured profiles for the Implement tab', () => {
    const res = buildRes();
    const next = vi.fn();
    const req = {} as Request;

    new CampaignController().getLinkedInTargetingProfiles(req, res, next);

    expect(res.json).toHaveBeenCalledWith(CONFIG.targetingProfiles);
    expect(next).not.toHaveBeenCalled();
    expect(logger.startOperation).toHaveBeenCalledWith(req, 'get_linkedin_targeting_profiles', {});
    expect(logger.success).toHaveBeenCalledWith(req, 'get_linkedin_targeting_profiles', 0, { count: CONFIG.targetingProfiles.length });
  });

  it('hands a failed profile read to the error handler instead of throwing', () => {
    linkedInConfig.current = undefined as never;
    const res = buildRes();
    const next = vi.fn();

    new CampaignController().getLinkedInTargetingProfiles({} as Request, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('forwards the configured catalogue unchanged when the request carries no edit', async () => {
    const { next } = await create({ targetingProfile: 'cloud-native' });

    expect(next).not.toHaveBeenCalled();
    const sent = sentLinkedInConfig();
    expect(sent['targetingProfiles']).toBe(CONFIG.targetingProfiles);
    expect(sent).not.toHaveProperty('targetingProfileEdit');
    expect(sent['targetingProfile']).toBe('cloud-native');
  });

  it('narrows the selected profile to the kept entries, in the configured order and with the configured label', async () => {
    const { next } = await create({
      targetingProfile: 'cloud-native',
      targetingProfileEdit: { id: 'cloud-native', skills: ['urn:li:skill:103', 'urn:li:skill:101'], groups: [] },
    });

    expect(next).not.toHaveBeenCalled();
    const sent = sentLinkedInConfig();
    expect(sent['targetingProfiles']).toEqual([
      { id: 'cloud-native', label: 'Cloud Native', skills: ['urn:li:skill:101', 'urn:li:skill:103'], groups: [] },
      CONFIG.targetingProfiles[1],
    ]);
    // Not an upstream field: it shapes the catalogue and goes no further.
    expect(sent).not.toHaveProperty('targetingProfileEdit');
    expect(sent['targetingProfile']).toBe('cloud-native');
  });

  it('accepts an edit of cloud-native for a custom selection, which campaign-service reads as cloud-native', async () => {
    const { next } = await create({
      targetingProfile: 'custom',
      targetingProfileEdit: { id: 'cloud-native', skills: ['urn:li:skill:102'], groups: ['urn:li:group:202'] },
    });

    expect(next).not.toHaveBeenCalled();
    expect((sentLinkedInConfig()['targetingProfiles'] as { id: string; skills: string[] }[])[0]).toEqual({
      id: 'cloud-native',
      label: 'Cloud Native',
      skills: ['urn:li:skill:102'],
      groups: ['urn:li:group:202'],
    });
  });

  it.each([
    ['a skill the profile does not carry', { skills: ['urn:li:skill:101', 'urn:li:skill:999'], groups: [] }, 'adding targeting is not supported'],
    ['a group from another profile', { skills: [], groups: ['urn:li:group:401'] }, 'adding targeting is not supported'],
    ['a skill filed under groups', { skills: [], groups: ['urn:li:skill:101'] }, 'adding targeting is not supported'],
    [
      'more entries than the profile has',
      { skills: ['urn:li:skill:101', 'urn:li:skill:101', 'urn:li:skill:102', 'urn:li:skill:103'], groups: [] },
      'adding targeting is not supported',
    ],
    ['an entry listed twice', { skills: ['urn:li:skill:101', 'urn:li:skill:101'], groups: [] }, 'more than once'],
    ['a non-string entry', { skills: [101], groups: [] }, 'adding targeting is not supported'],
    ['skills that are not a list', { skills: 'urn:li:skill:101', groups: [] }, 'must be a list'],
    ['groups missing', { skills: [] }, 'must be a list'],
  ])('refuses %s, before anything is dispatched', async (_label, facets, message) => {
    const { next } = await create({ targetingProfile: 'cloud-native', targetingProfileEdit: { id: 'cloud-native', ...facets } });

    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();
    const reason = refusal(next);
    expect(reason.field).toBe(LINKEDIN_TARGETING_PROFILE_EDIT_FIELD);
    expect(reason.message).toContain(message);
  });

  it.each([
    ['an id that is not a profile', 'cloud-native', 'kubernetes', 'for the selected targeting profile'],
    ['an edit of a profile other than the selected one', 'cloud-native', 'mcp', 'for the selected targeting profile'],
    ['an edit of custom itself, which campaign-service never reads', 'custom', 'custom', 'for the selected targeting profile'],
  ])('refuses %s', async (_label, targetingProfile, id, message) => {
    const { next } = await create({ targetingProfile, targetingProfileEdit: { id, skills: [], groups: [] } });

    expect(createCampaigns).not.toHaveBeenCalled();
    expect(refusal(next).message).toContain(message);
  });

  it('refuses an edit of a selected profile the ConfigMap does not carry', async () => {
    linkedInConfig.current = { ...CONFIG, targetingProfiles: [CONFIG.targetingProfiles[0]] };

    const { next } = await create({ targetingProfile: 'mcp', targetingProfileEdit: { id: 'mcp', skills: [], groups: [] } });

    expect(createCampaigns).not.toHaveBeenCalled();
    expect(refusal(next).message).toContain('not configured on this deployment');
  });

  it.each([null, ['cloud-native'], 'cloud-native'])('refuses a malformed edit (%o)', async (targetingProfileEdit) => {
    const { next } = await create({ targetingProfile: 'cloud-native', targetingProfileEdit });

    expect(createCampaigns).not.toHaveBeenCalled();
    expect(refusal(next).message).toContain('must be an object');
  });

  it('refuses an edit while the cutover is dark, since the legacy creator would drop it', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => !(CUTOVER_FLAGS as unknown[]).includes(flag));
    createCampaigns.mockResolvedValue({ enabled: false, jobId: null, error: null });
    legacyCreate.mockResolvedValue({ jobId: 'job_1' });

    const { next } = await create({ targetingProfile: 'cloud-native', targetingProfileEdit: { id: 'cloud-native', skills: [], groups: [] } });

    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();
    const reason = refusal(next);
    expect(reason.field).toBe(LINKEDIN_TARGETING_PROFILE_EDIT_FIELD);
    expect(reason.message).toContain('not enabled on this deployment');
  });

  it('lets an unedited create through while the cutover is dark, as before', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => !(CUTOVER_FLAGS as unknown[]).includes(flag));
    createCampaigns.mockResolvedValue({ enabled: false, jobId: null, error: null });
    legacyCreate.mockResolvedValue({ jobId: 'job_1' });

    const { res, next } = await create({ targetingProfile: 'cloud-native' });

    expect(next).not.toHaveBeenCalled();
    expect(legacyCreate).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({ jobId: 'job_1' });
  });
});

// Custom targeting (#5764 rows 8–11): wiring only. The rules are `linkedInTargetingRefusal`'s, tested in shared.
describe('CampaignController LinkedIn custom targeting (#5764)', () => {
  const targeting = { include: [{ skills: ['urn:li:skill:101'] }], exclude: { titles: ['urn:li:title:7'] } };

  beforeEach(() => {
    vi.clearAllMocks();
    linkedInConfig.current = CONFIG;
    isServerFeatureEnabled.mockImplementation(() => true);
    loadBriefById.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    loadBrief.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    createCampaigns.mockResolvedValue({ enabled: true, jobId: 'job-1', error: null });
  });

  it('forwards targeting as it came, beside the configured exclusions', async () => {
    const { next } = await create({ targetingProfile: 'cloud-native', targeting });

    expect(next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()['targeting']).toEqual(targeting);
    expect(sentLinkedInConfig()['employerExclusions']).toBe(CONFIG.employerExclusions);
  });

  it('refuses targeting while the flag is off, creating nothing', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInTargeting);

    const { next } = await create({ targetingProfile: 'cloud-native', targeting });

    expect(refusal(next).field).toBe('linkedInConfig.targeting');
    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();
  });

  it('refuses age, gender and years of experience while their flag is off, and forwards them while on (campaign-service#975)', async () => {
    const extra = { include: [{ skills: ['urn:li:skill:101'] }, { ageRanges: ['urn:li:ageRange:(25,34)'] }] };
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInExtraTargetingFacets);

    const off = await create({ targetingProfile: 'cloud-native', targeting: extra });
    expect(refusal(off.next).field).toBe('linkedInConfig.targeting.include[1]');
    expect(createCampaigns).not.toHaveBeenCalled();

    isServerFeatureEnabled.mockImplementation(() => true);
    const on = await create({ targetingProfile: 'cloud-native', targeting: extra });
    expect(on.next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()['targeting']).toEqual(extra);
  });

  it('checks an included employer against the configured exclusions', async () => {
    const { next } = await create({ targetingProfile: 'cloud-native', targeting: { include: [{ employers: ['urn:li:organization:900001'] }] } });

    expect(refusal(next).field).toBe('linkedInConfig.targeting.include');
    expect(createCampaigns).not.toHaveBeenCalled();
  });

  it('refuses an ad segment from a caller without global_marketing_ops on the project, creating nothing', async () => {
    vi.mocked(personaDetectionService.checkProjectGlobalMarketingOpsStrict).mockResolvedValueOnce(false);

    const { next } = await create({ targetingProfile: 'cloud-native', targeting: { include: [{ dynamicSegments: ['urn:li:adSegment:5'] }] } });

    expect(vi.mocked(next).mock.calls[0]?.[0]).toMatchObject({ code: LINKEDIN_AUDIENCES_RESTRICTED_CODE });
    expect(personaDetectionService.checkProjectGlobalMarketingOpsStrict).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(createCampaigns).not.toHaveBeenCalled();
  });

  it('refuses an ad segment when the check cannot be made, and sends one for a caller who holds the relation', async () => {
    const segment = { include: [{ audienceMatchingSegments: ['urn:li:adSegment:6'] }] };
    vi.mocked(personaDetectionService.checkProjectGlobalMarketingOpsStrict).mockRejectedValueOnce(new Error('access-check unavailable'));

    const unverified = await create({ targetingProfile: 'cloud-native', targeting: segment });

    expect(vi.mocked(unverified.next).mock.calls[0]?.[0]).toMatchObject({ code: LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE });
    expect(createCampaigns).not.toHaveBeenCalled();

    const allowed = await create({ targetingProfile: 'cloud-native', targeting: segment });

    expect(allowed.next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()['targeting']).toEqual(segment);
  });
});

// Objective and conversions (#5764 rows 2 and 4): wiring only. The rules are `linkedInObjectiveRefusal`'s, tested in shared.
describe('CampaignController LinkedIn objective and conversions (#5764)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkedInConfig.current = CONFIG;
    isServerFeatureEnabled.mockImplementation(() => true);
    loadBriefById.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    loadBrief.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    createCampaigns.mockResolvedValue({ enabled: true, jobId: 'job-1', error: null });
  });

  it('forwards the objective and conversions as they came', async () => {
    const { next } = await create({ targetingProfile: 'cloud-native', objective: 'conversions', conversions: ['104012', '104012'] });

    expect(next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()['objective']).toBe('conversions');
    expect(sentLinkedInConfig()['conversions']).toEqual(['104012', '104012']);
    expect(personaDetectionService.checkProjectGlobalMarketingOpsStrict).toHaveBeenCalledWith(expect.anything(), 'tlf');
  });

  it('refuses them while the flag is off, creating nothing', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInConversions);

    const { next } = await create({ targetingProfile: 'cloud-native', objective: 'traffic' });

    expect(refusal(next).field).toBe('linkedInConfig.objective');
    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();
  });

  it('holds traffic with a manual bid to its own flag (campaign-service#676)', async () => {
    const trafficManual = { targetingProfile: 'cloud-native', objective: 'traffic', bidding: { strategy: 'manual', bidAmount: 45 } };
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInTrafficManualBid);
    expect(refusal((await create(trafficManual)).next).field).toBe('linkedInConfig.objective');
    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();

    isServerFeatureEnabled.mockImplementation(() => true);
    const { next } = await create(trafficManual);

    expect(next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()).toMatchObject({ objective: 'traffic', bidding: { strategy: 'manual', bidAmount: 45 } });
  });

  it('refuses conversions from a caller without global_marketing_ops (403) or when it cannot be checked (503), creating nothing', async () => {
    vi.mocked(personaDetectionService.checkProjectGlobalMarketingOpsStrict).mockResolvedValueOnce(false);
    const denied = await create({ targetingProfile: 'cloud-native', conversions: ['104012'] });
    expect(vi.mocked(denied.next).mock.calls[0]?.[0]).toMatchObject({ code: LINKEDIN_CONVERSIONS_RESTRICTED_CODE });

    vi.mocked(personaDetectionService.checkProjectGlobalMarketingOpsStrict).mockRejectedValueOnce(new Error('access-check unavailable'));
    const unverified = await create({ targetingProfile: 'cloud-native', conversions: ['104012'] });
    expect(vi.mocked(unverified.next).mock.calls[0]?.[0]).toMatchObject({ code: LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_CODE });
    expect(createCampaigns).not.toHaveBeenCalled();
  });
});

// Lead Gen Form campaigns (campaign-service#664): wiring only. The rules are `linkedInLeadGenRefusal`'s, tested in shared.
describe('CampaignController LinkedIn lead gen (campaign-service#664)', () => {
  const leadGen = { targetingProfile: 'cloud-native', objective: 'lead_generation', leadGenForm: '6755260984438374400', leadGenCallToAction: 'ATTEND' };

  beforeEach(() => {
    vi.clearAllMocks();
    linkedInConfig.current = CONFIG;
    // Conversions off: the lead generation objective rides its own flag, not the conversions one.
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInConversions);
    loadBriefById.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    loadBrief.mockResolvedValue({ status: 'none', briefId: null, brief: null, etag: null, approved: false });
    createCampaigns.mockResolvedValue({ enabled: true, jobId: 'job-1', error: null });
  });

  it('forwards the objective, form and button as they came, on global_marketing_ops', async () => {
    const { next } = await create(leadGen);

    expect(next).not.toHaveBeenCalled();
    expect(sentLinkedInConfig()).toMatchObject({ objective: 'lead_generation', leadGenForm: '6755260984438374400', leadGenCallToAction: 'ATTEND' });
    expect(personaDetectionService.checkProjectGlobalMarketingOpsStrict).toHaveBeenCalledWith(expect.anything(), 'tlf');
  });

  it('refuses them while the flag is off, or with a manual bid, creating nothing', async () => {
    isServerFeatureEnabled.mockImplementation((flag) => flag !== ServerFeatureFlag.CampaignServiceLinkedInLeadGen);
    expect(refusal((await create(leadGen)).next).field).toBe('linkedInConfig.leadGenForm');

    isServerFeatureEnabled.mockImplementation(() => true);
    expect(refusal((await create({ ...leadGen, bidding: { strategy: 'manual', bidAmount: 4.5 } })).next).field).toBe('linkedInConfig.objective');
    expect(createCampaigns).not.toHaveBeenCalled();
    expect(legacyCreate).not.toHaveBeenCalled();
  });

  it('refuses a form from a caller without global_marketing_ops (403), creating nothing', async () => {
    vi.mocked(personaDetectionService.checkProjectGlobalMarketingOpsStrict).mockResolvedValueOnce(false);

    const { next } = await create(leadGen);

    expect(vi.mocked(next).mock.calls[0]?.[0]).toMatchObject({ code: LINKEDIN_LEAD_FORMS_RESTRICTED_CODE });
    expect(createCampaigns).not.toHaveBeenCalled();
  });
});
