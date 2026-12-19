// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CampaignMonitorConnections, CampaignServiceAccountMonitor } from '@lfx-one/shared/interfaces';

import { MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE, MONITOR_SHARED_ACCOUNT_RESTRICTED_MESSAGE } from '@lfx-one/shared/constants';

import { AuthorizationError, MicroserviceError, ServiceValidationError } from '../errors';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// The account-monitor routes (#2519): Google Ads, Meta and Reddit switch backend on LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR,
// and Microsoft, X and HubSpot exist only behind it. Kept out of campaign.controller.spec.ts, which is
// already 5000 lines, the way analytics.controller is split by area.
const {
  svcGoogle,
  svcLinkedIn,
  svcMeta,
  svcReddit,
  svcMicrosoft,
  svcTwitter,
  svcHubSpot,
  svcConnection,
  svcGoogleAccounts,
  svcTwitterAccounts,
  legacyMeta,
  legacyReddit,
  legacyGoogle,
  legacyKeywords,
  legacyAudience,
  svcKeywords,
  svcAudience,
  checkRootWriter,
  checkRootCampaignManager,
  checkProjectGlobalMarketingOpsStrict,
  linkedInConfig,
  isServerFeatureEnabled,
  logger,
} = vi.hoisted(() => ({
  svcGoogle: vi.fn(),
  svcLinkedIn: vi.fn(),
  svcMeta: vi.fn(),
  svcReddit: vi.fn(),
  svcMicrosoft: vi.fn(),
  svcTwitter: vi.fn(),
  svcHubSpot: vi.fn(),
  svcConnection: vi.fn(),
  svcGoogleAccounts: vi.fn(),
  svcTwitterAccounts: vi.fn(),
  legacyMeta: vi.fn(),
  legacyReddit: vi.fn(),
  legacyGoogle: vi.fn(),
  legacyKeywords: vi.fn(),
  legacyAudience: vi.fn(),
  svcKeywords: vi.fn(),
  svcAudience: vi.fn(),
  checkRootWriter: vi.fn<(req: unknown) => Promise<boolean>>(),
  checkRootCampaignManager: vi.fn<(req: unknown) => Promise<boolean>>(),
  checkProjectGlobalMarketingOpsStrict: vi.fn<(req: unknown, projectSlug: string) => Promise<boolean>>(),
  linkedInConfig: vi.fn(() => ({
    accounts: [{ accountId: '512345678', label: 'LF LinkedIn', orgId: '1' }],
    targetingProfiles: [],
    defaultAccountId: '',
  })),
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => false),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public getGoogleAdsAccountMonitor = svcGoogle;
      public getLinkedInAdsAccountMonitor = svcLinkedIn;
      public getMetaAdsAccountMonitor = svcMeta;
      public getRedditAdsAccountMonitor = svcReddit;
      public getMicrosoftAdsAccountMonitor = svcMicrosoft;
      public getTwitterAdsAccountMonitor = svcTwitter;
      public getHubSpotAccountMonitor = svcHubSpot;
      public getConnection = svcConnection;
      public listGoogleAdsAccounts = svcGoogleAccounts;
      public listTwitterAdsAccounts = svcTwitterAccounts;
      public getGoogleAdsKeywords = svcKeywords;
      public getGoogleAdsAudience = svcAudience;
    },
  };
});
vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/server-feature-flag.helper')>();
  return { ...actual, isServerFeatureEnabled };
});
vi.mock('../services/campaign-proxy.service', () => ({ CampaignProxyService: class {} }));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {
    public getMonitorData = legacyGoogle;
    public getKeywords = legacyKeywords;
    public getAudience = legacyAudience;
  },
  RedditMetricsService: class {
    public getRedditMonitorData = legacyReddit;
  },
  MetaMetricsService: class {
    public getMonitorData = legacyMeta;
  },
}));
vi.mock('../services/linkedin-ads.service', () => ({
  getLinkedInConfig: () => linkedInConfig(),
}));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../utils/persona-helper', () => ({ personaDetectionService: { checkRootWriter, checkRootCampaignManager, checkProjectGlobalMarketingOpsStrict } }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));

import { CampaignController } from './campaign.controller';

const META_ACCOUNT = 'act_193556282970417';
const REDDIT_ACCOUNT = 't2_gv9wtbfa';

function buildReq(query: Record<string, unknown>): Request {
  return { query, path: '/api/campaigns/x/monitor' } as unknown as Request;
}

function buildRes(): Response {
  return { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
}

function monitorPayload(overrides: Partial<CampaignServiceAccountMonitor> = {}): CampaignServiceAccountMonitor {
  return {
    account_id: META_ACCOUNT,
    days: 30,
    campaigns: [
      {
        platform_campaign_id: '1',
        name: 'Camp',
        status: 'ACTIVE',
        spend: 10,
        impressions: 100,
        clicks: 5,
        ctr: 5,
        budget_day: 1,
        total_budget: 0,
        start_date: '2026-09-01',
        end_date: '',
        pacing_unknown: false,
        is_search_channel: false,
        fetch_failed: false,
        pacing_pct: 50,
        pacing_label: 'normal',
      },
    ],
    action_items: [],
    totals: { spend: 10, impressions: 100, clicks: 5, campaign_count: 1 },
    ...overrides,
  };
}

function flag(on: boolean): void {
  isServerFeatureEnabled.mockImplementation((f) => on && f === ServerFeatureFlag.CampaignServiceMonitor);
}

function nextError(next: NextFunction): unknown {
  return vi.mocked(next).mock.calls[0][0];
}

/** A caller authorised for the one project it names, but neither a ROOT writer nor a ROOT `global_marketing_ops` holder. */
function nonRoot(): void {
  checkRootWriter.mockResolvedValue(false);
  checkRootCampaignManager.mockResolvedValue(false);
}

beforeEach(() => {
  vi.clearAllMocks();
  linkedInConfig.mockImplementation(() => ({
    accounts: [{ accountId: '512345678', label: 'LF LinkedIn', orgId: '1' }],
    targetingProfiles: [],
    defaultAccountId: '',
  }));
  flag(false);
  // Root by default, so the account-monitor specs below exercise the arms the gate lets through.
  checkRootWriter.mockResolvedValue(true);
  checkRootCampaignManager.mockResolvedValue(true);
});

describe.each([
  { name: 'getLinkedInMonitor', svc: svcLinkedIn, legacy: null, account: '512345678', label: 'LF LinkedIn' },
  { name: 'getMetaMonitor', svc: svcMeta, legacy: legacyMeta, account: META_ACCOUNT, label: 'LF Core' },
  { name: 'getRedditMonitor', svc: svcReddit, legacy: legacyReddit, account: REDDIT_ACCOUNT, label: 'The Linux Foundation' },
] as const)('CampaignController.$name', ({ name, svc, legacy, account, label }) => {
  // LinkedIn has no legacy read since #7528; its flag-off answer is tested on its own below.
  it.skipIf(legacy === null)('serves the legacy path untouched while the flag is off', async () => {
    const legacyData = { campaigns: [] };
    legacy?.mockResolvedValueOnce(legacyData);
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: account, days: '14', project: 'tlf' }), res, vi.fn());

    expect(legacy).toHaveBeenCalledWith(expect.anything(), account, 14);
    expect(svc).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(legacyData);
  });

  it('proxies to campaign-service with the project, account and clamped days, answering in the legacy shape', async () => {
    flag(true);
    svc.mockResolvedValueOnce(monitorPayload({ days: 90 }));
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: account, days: '365', project: ' tlf ' }), res, vi.fn());

    // LinkedIn has no legacy read since #7528, so there is nothing to assert for it.
    if (legacy) expect(legacy).not.toHaveBeenCalled();
    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', account, 90, undefined);
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['accountLabel']).toBe(label);
    expect(body['dateRange']).toEqual({ mode: 'last_90_days' });
    expect(body['accountTotals']).toEqual({ spend: 10, impressions: 100, clicks: 5, conversions: 0, campaignCount: 1, conversionsMeasured: false });
  });

  /**
   * With the cutover on, the picker offers the project's CONNECTION's account, which need not be in
   * the configured allowlist — campaign-service, not this BFF, decides whether it is the project's.
   * So an off-list account is read, and labelled by its id since the allowlist has no name for it.
   */
  it("reads the connection's account even when it is not in the allowlist, labelled by its id", async () => {
    flag(true);
    const offList = { getLinkedInMonitor: '700000001', getMetaMonitor: 'act_700000001', getRedditMonitor: 't2_offlist' }[name];
    svc.mockResolvedValueOnce(monitorPayload({ account_id: offList }));
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: offList, project: 'tlf' }), res, vi.fn());

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', offList, 30, undefined);
    expect((vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>)['accountLabel']).toBe(offList);
  });

  // A blank account is not malformed: it names none, and reads through the LF system account (#5889, below).
  it.each(['act_1/../x', '12 34'])('refuses a malformed account %j by shape before calling campaign-service', async (accountKey) => {
    flag(true);
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey, project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('accountKey');
    expect(svc).not.toHaveBeenCalled();
  });

  it('still refuses an off-allowlist account on the legacy path (flag off)', async () => {
    // LinkedIn's legacy route falls back to the first configured account instead of refusing; its
    // test is below.
    if (name === 'getLinkedInMonitor') return;
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey: 'act_999', project: 'tlf' }), buildRes(), next);

    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
    // LinkedIn has no legacy read since #7528, so there is nothing to assert for it.
    if (legacy) expect(legacy).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
  });

  it('requires a project when the flag is on', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey: account }), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(svc).not.toHaveBeenCalled();
  });

  it('keeps an upstream status but not its text', async () => {
    flag(true);
    svc.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { message: 'no connection row for project 7f3e' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey: account, project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(404);
    expect(JSON.stringify(error.toResponse())).not.toContain('7f3e');
  });
});

/**
 * A LinkedIn, Reddit or Meta read naming no account (#5889): the Monitor tab was told the panel reads
 * through the LF system account. The BFF reads the connection again and picks the account itself.
 */
describe.each([
  {
    name: 'getLinkedInMonitor',
    svc: svcLinkedIn,
    provider: 'linkedin-ads',
    platform: 'LinkedIn Ads',
    fallback: undefined,
    read: '512345678',
    label: 'LF LinkedIn',
  },
  { name: 'getMetaMonitor', svc: svcMeta, provider: 'meta-ads', platform: 'Meta Ads', fallback: META_ACCOUNT, read: META_ACCOUNT, label: 'LF Core' },
  {
    name: 'getRedditMonitor',
    svc: svcReddit,
    provider: 'reddit-ads',
    platform: 'Reddit Ads',
    fallback: REDDIT_ACCOUNT,
    read: REDDIT_ACCOUNT,
    label: 'The Linux Foundation',
  },
] as const)('CampaignController.$name through the LF system account (#5889)', ({ name, svc, provider, platform, fallback, read, label }) => {
  function typed404(): MicroserviceError {
    return MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p');
  }

  it.each([
    { state: 'no connection', setup: () => svcConnection.mockRejectedValueOnce(typed404()) },
    { state: 'a connection with no account bound', setup: () => svcConnection.mockResolvedValueOnce({ account_id: '' }) },
  ])('reads $state through the LF system account, naming the account campaign-service read', async ({ setup }) => {
    flag(true);
    setup();
    svc.mockResolvedValueOnce(monitorPayload({ account_id: read, days: 14 }));
    const res = buildRes();

    await new CampaignController()[name](buildReq({ days: '14', project: 'tlf', accountSource: 'connection' }), res, vi.fn());

    expect(svcConnection).toHaveBeenCalledWith(expect.anything(), 'tlf', provider);
    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', fallback, 14, undefined);
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['accountLabel']).toBe(label);
    expect(body['systemAccountRead']).toEqual({
      accountId: read,
      emptyMessage: expect.stringContaining(`No active or paused ${platform} campaigns for this project were found`),
    });
  });

  it('treats a blank account like an omitted one', async () => {
    flag(true);
    svcConnection.mockRejectedValueOnce(typed404());
    svc.mockResolvedValueOnce(monitorPayload({ account_id: read }));

    await new CampaignController()[name](buildReq({ accountKey: '  ', project: 'tlf' }), buildRes(), vi.fn());

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', fallback, 30, undefined);
  });

  it('names no account when campaign-service read none, so the panel shows that nothing is recorded', async () => {
    flag(true);
    svcConnection.mockRejectedValueOnce(typed404());
    svc.mockResolvedValueOnce(monitorPayload({ account_id: '', campaigns: [], totals: { spend: 0, impressions: 0, clicks: 0, campaign_count: 0 } }));
    const res = buildRes();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['campaigns']).toEqual([]);
    expect((body['systemAccountRead'] as Record<string, unknown>)['accountId']).toBeNull();
  });

  it("reads the project's own connection's account when it has one, with no system-account note", async () => {
    flag(true);
    const own = { getLinkedInMonitor: '700000001', getMetaMonitor: 'act_700000001', getRedditMonitor: 't2_own' }[name];
    svcConnection.mockResolvedValueOnce({ account_id: own, label: 'Own' });
    svc.mockResolvedValueOnce(monitorPayload({ account_id: own }));
    const res = buildRes();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), res, vi.fn());

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', own, 30, undefined);
    expect(vi.mocked(res.json).mock.calls[0][0]).not.toHaveProperty('systemAccountRead');
  });

  it.each([
    {
      state: 'forbidden',
      status: 403,
      error: () => MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'),
    },
    { state: 'unavailable', status: 503, error: () => MicroserviceError.fromMicroserviceResponse(502, 'Bad Gateway', 'x', 'LFX_V2_CAMPAIGN_SERVICE', '/p') },
  ])('answers a $state connection read with its error, never reading through the system account', async ({ status, error }) => {
    flag(true);
    svcConnection.mockRejectedValueOnce(error());
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(status);
    expect(svc).not.toHaveBeenCalled();
  });

  /**
   * No LF system account configured for the platform (or that account), or a campaign-service that
   * still requires the account (LinkedIn before 1.0.37): a refusal the tab answers with the notice for
   * the project's own state, whichever it is, so both connection states get the same code.
   */
  it.each([
    { refusal: 'typed 404', state: 'no connection', setup: () => svcConnection.mockRejectedValueOnce(typed404()), error: typed404 },
    {
      refusal: 'missing_field 400',
      state: 'no account bound',
      setup: () => svcConnection.mockResolvedValueOnce({ account_id: '' }),
      error: () =>
        MicroserviceError.fromMicroserviceResponse(400, 'Bad Request', { name: 'missing_field', message: 'x 7f3e' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'),
    },
  ])('answers a $refusal on a project with $state as system_account_refused', async ({ setup, error }) => {
    flag(true);
    setup();
    svc.mockRejectedValueOnce(error());
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), buildRes(), next);

    const answered = nextError(next) as MicroserviceError;
    expect(answered.statusCode).toBe(404);
    expect(answered.toResponse()).toMatchObject({ upstreamCode: 'system_account_refused' });
    expect(JSON.stringify(answered.toResponse())).not.toContain('7f3e');
  });

  it('keeps any other upstream failure on the shared mapping', async () => {
    flag(true);
    svcConnection.mockRejectedValueOnce(typed404());
    svc.mockRejectedValueOnce(MicroserviceError.fromMicroserviceResponse(503, 'Unavailable', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), buildRes(), next);

    const answered = nextError(next) as MicroserviceError;
    expect(answered.statusCode).toBe(503);
    expect(answered.toResponse()['upstreamCode']).toBeUndefined();
  });

  it('still requires a project', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController()[name](buildReq({}), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(svcConnection).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
  });
});

/** Reddit's and Meta's account is shared by every foundation: the system-account read keeps the root-only gate (lfx-self-serve-ops#54). */
describe.each([
  { name: 'getMetaMonitor', svc: svcMeta },
  { name: 'getRedditMonitor', svc: svcReddit },
] as const)('CampaignController.$name system-account read access', ({ name, svc }) => {
  it('refuses a non-root caller before reading the connection or the monitor', async () => {
    flag(true);
    nonRoot();
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'tlf' }), buildRes(), next);

    expect(nextError(next)).toBeInstanceOf(AuthorizationError);
    expect(svcConnection).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
  });
});

describe('CampaignController.getMonitorData (Google Ads, #4526)', () => {
  const GOOGLE_ACCOUNT = '8666746580';

  function connected(): void {
    svcConnection.mockResolvedValueOnce({ account_id: GOOGLE_ACCOUNT, label: 'LF Google Ads' });
  }

  it('serves the legacy account-wide read while the flag is off, reading no connection', async () => {
    const legacyData = { campaigns: [] };
    legacyGoogle.mockResolvedValueOnce(legacyData);
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ days: '14', project: 'tlf' }), res, vi.fn());

    expect(legacyGoogle).toHaveBeenCalledWith(expect.anything(), 14);
    expect(svcConnection).not.toHaveBeenCalled();
    expect(svcGoogle).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(legacyData);
  });

  it("reads the project's own connection's account with clamped days, answering in the legacy Google shape", async () => {
    flag(true);
    connected();
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: GOOGLE_ACCOUNT, days: 90 }));
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ days: '365', project: ' tlf ' }), res, vi.fn());

    expect(svcConnection).toHaveBeenCalledWith(expect.anything(), 'tlf', 'google-ads');
    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', GOOGLE_ACCOUNT, 90, undefined);
    expect(legacyGoogle).not.toHaveBeenCalled();
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['dateRange']).toEqual({ mode: 'last_90_days' });
    expect(body['accountTotals']).toEqual({ budgetDay: 1, spend: 10, impressions: 100, clicks: 5, conversions: 0, conversionsMeasured: false });
    expect((body['campaigns'] as Record<string, unknown>[])[0]).toMatchObject({ campaignId: '1', name: 'Camp', avgCpc: 2 });
  });

  function noConnection(): void {
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
  }

  it('reads a project with no Google Ads connection of its own WITHOUT an account, naming the account campaign-service read (#5622)', async () => {
    flag(true);
    noConnection();
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: GOOGLE_ACCOUNT, days: 14 }));
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ days: '14', project: 'tlf' }), res, vi.fn());

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', undefined, 14, undefined);
    expect(legacyGoogle).not.toHaveBeenCalled();
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['accountId']).toBe(GOOGLE_ACCOUNT);
    expect(body['googleAccountOrigin']).toBe('recorded_campaigns');
    expect(body['message']).toBeUndefined();
  });

  it('reads a connection with no account bound WITHOUT an account too (#5622)', async () => {
    flag(true);
    svcConnection.mockResolvedValueOnce({ account_id: '', label: 'LF Google Ads' });
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: GOOGLE_ACCOUNT }));
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), res, vi.fn());

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', undefined, expect.any(Number), undefined);
    expect((vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>)['googleAccountOrigin']).toBe('recorded_campaigns');
  });

  it("names the project's own connection as the account source when it has one", async () => {
    flag(true);
    connected();
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: GOOGLE_ACCOUNT }));
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['accountId']).toBe(GOOGLE_ACCOUNT);
    expect(body['googleAccountOrigin']).toBe('connection');
    // The account an adoption reads under (#7380), so Monitor offers Adopt on its rows only.
    expect(body['ownConnectionAccountId']).toBe(GOOGLE_ACCOUNT);
  });

  it('says there is no account to read when the project has no campaigns recorded (empty account_id)', async () => {
    flag(true);
    noConnection();
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: '', campaigns: [], action_items: [] }));
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body['accountId']).toBeUndefined();
    expect(body['message']).toBe('This project has no Google Ads account bound of its own and no campaigns recorded yet, so there is no account to read.');
  });

  /**
   * campaign-service before 1.0.36 requires `account_id` and answers its omission with Goa's 400
   * `missing_field`. Until the release lands, the route answers exactly as it did before #5622.
   */
  it('falls back to the typed no-connection 404 when campaign-service still requires the account (before 1.0.36)', async () => {
    flag(true);
    noConnection();
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(
        400,
        'Bad Request',
        { name: 'missing_field', message: '"account_id" is missing from query string' },
        'LFX_V2_CAMPAIGN_SERVICE',
        '/p'
      )
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(404);
    expect(error.toResponse()['upstreamCode']).toBe('connection_not_found');
    expect(legacyGoogle).not.toHaveBeenCalled();
  });

  it('falls back to the no-account 409 for an account-less connection before 1.0.36', async () => {
    flag(true);
    svcConnection.mockResolvedValueOnce({ account_id: '', label: 'LF Google Ads' });
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(400, 'Bad Request', { name: 'missing_field', message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(409);
  });

  it("answers campaign-service's campaign_account_mismatch with its own sentence and code", async () => {
    flag(true);
    noConnection();
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(
        409,
        'Conflict',
        { reason: 'campaign_account_mismatch', message: 'campaign 24447438160 recorded under 1234567890' },
        'LFX_V2_CAMPAIGN_SERVICE',
        '/p'
      )
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const response = (nextError(next) as MicroserviceError).toResponse();
    expect(response['upstreamCode']).toBe('campaign_account_mismatch');
    expect(response['error']).toContain('not all created under one ad account');
    expect(JSON.stringify(response)).not.toContain('24447438160');
  });

  // The same 409 comes back when the project's own connection is bound to one account and its
  // campaigns were created under another, so the sentence must not claim there are several accounts.
  it('answers a mismatch on the connection account with a sentence that covers it', async () => {
    flag(true);
    connected();
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(
        409,
        'Conflict',
        { reason: 'campaign_account_mismatch', message: 'campaign 24447438160 recorded under 2222222222' },
        'LFX_V2_CAMPAIGN_SERVICE',
        '/p'
      )
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const response = (nextError(next) as MicroserviceError).toResponse();
    expect(response['upstreamCode']).toBe('campaign_account_mismatch');
    expect(response['error']).toContain('not under the account being monitored');
    expect(JSON.stringify(response)).not.toContain('2222222222');
  });

  /**
   * The route admits a ROOT writer before any project check, but campaign-service authorizes the read
   * with the project's `campaign_manager` relation, which a ROOT writer need not hold (#4837). Its 403
   * is a standing refusal: answered as a 403 naming the missing role, never the retryable 503.
   */
  it("answers campaign-service's refusal of a ROOT writer without the project role as a 403, not a retryable 503", async () => {
    flag(true);
    checkRootWriter.mockResolvedValue(true);
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'openfga check failed for project:7f3e' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['error']).toBe(
      "campaign-service refused to read this project's Google Ads connection. Your account needs the campaign manager role on this project."
    );
    expect(error.toResponse()['code']).not.toBe(MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE);
    expect(JSON.stringify(error.toResponse())).not.toContain('7f3e');
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  it("words campaign-service's refusal of the monitor read itself the same way", async () => {
    flag(true);
    svcConnection.mockResolvedValueOnce({ account_id: '8666746580', label: 'LF Google Ads' });
    svcGoogle.mockRejectedValueOnce(MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['error']).toBe(
      'campaign-service refused to read this Google Ads account for this project. Your account needs the campaign manager role on this project.'
    );
  });

  /**
   * The account-less read (#5622) is authorized by campaign-service like the named-account one: a
   * project with no connection of its own whose monitor read is refused gets the same role-naming
   * 403, never the pre-1.0.36 missing_field fallback and never the legacy shared-account read.
   */
  it('words a refusal of the account-less monitor read as the role 403, with no fallback (#5622)', async () => {
    flag(true);
    noConnection();
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'openfga check failed for project:7f3e' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', undefined, expect.any(Number), undefined);
    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['error']).toBe(
      'campaign-service refused to read this Google Ads account for this project. Your account needs the campaign manager role on this project.'
    );
    expect(error.toResponse()['upstreamCode']).not.toBe('connection_not_found');
    expect(JSON.stringify(error.toResponse())).not.toContain('7f3e');
    expect(legacyGoogle).not.toHaveBeenCalled();
  });

  it('answers an unreadable connection as a 503 advisory, reading no monitor', async () => {
    flag(true);
    svcConnection.mockRejectedValueOnce(MicroserviceError.fromMicroserviceResponse(500, 'boom', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(503);
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  it("keeps the monitor read's upstream status but not its text", async () => {
    flag(true);
    connected();
    svcGoogle.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(409, 'Conflict', { message: 'campaign 7f3e recorded under customer 123' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(409);
    expect(JSON.stringify(error.toResponse())).not.toContain('7f3e');
  });

  it('requires a project, reading nothing, with the flag on', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({}), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(svcConnection).not.toHaveBeenCalled();
    expect(svcGoogle).not.toHaveBeenCalled();
  });
});

describe.each([
  // `scopeArgs`: what the read passes after `days` — both take the account-wide scope (#6209, #7076), here none.
  { name: 'getMicrosoftMonitor', svc: svcMicrosoft, good: '187654321', bad: '0187654321', scopeArgs: [undefined] },
  { name: 'getTwitterMonitor', svc: svcTwitter, good: '18ce54d4x5t', bad: '18ce-54d4', scopeArgs: [undefined] },
] as const)('CampaignController.$name', ({ name, svc, good, bad, scopeArgs }) => {
  it('answers 404 while the flag is off, without calling campaign-service', async () => {
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey: good, project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svc).not.toHaveBeenCalled();
  });

  it('maps the campaign-service body with its freshness, defaulting days to 30', async () => {
    flag(true);
    const payload = monitorPayload({
      account_id: good,
      metrics_as_of: '2026-10-12T10:00:00Z',
      metrics_window_start: '2026-09-13',
      metrics_window_end: '2026-10-12',
      metrics_pending: true,
    });
    svc.mockResolvedValueOnce(payload);
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: good, project: 'tlf' }), res, vi.fn());

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', good, 30, ...scopeArgs);
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body).toMatchObject({
      accountId: good,
      metricsAsOf: '2026-10-12T10:00:00Z',
      metricsWindowStart: '2026-09-13',
      metricsWindowEnd: '2026-10-12',
      metricsPending: true,
      dateRange: { mode: 'last_30_days' },
    });
    expect((body['campaigns'] as { campaignId: string }[])[0].campaignId).toBe('1');
  });

  it("names a metrics-disabled 400 with upstreamCode 'metrics_not_enabled', and no upstream text", async () => {
    flag(true);
    svc.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(
        400,
        'Bad Request',
        { code: '400', message: 'account monitor is not supported for this platform' },
        'LFX_V2_CAMPAIGN_SERVICE',
        '/p'
      )
    );
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey: good, project: 'tlf' }), buildRes(), next);

    const response = (nextError(next) as MicroserviceError).toResponse();
    expect((nextError(next) as MicroserviceError).statusCode).toBe(400);
    expect(response['upstreamCode']).toBe('metrics_not_enabled');
    expect(JSON.stringify(response)).not.toContain('not supported');
  });

  it.each([bad, ''])('refuses account %j by shape before calling campaign-service', async (accountKey) => {
    flag(true);
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ accountKey, project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('accountKey');
    expect(svc).not.toHaveBeenCalled();
  });
});

describe('CampaignController.getLinkedInMonitor account resolution', () => {
  // #7528: the legacy BFF read is gone, so with the flag off the route answers the campaign-service-only 404.
  it('answers the flag-off 404 without reading anything, whatever the account key', async () => {
    const next = vi.fn();
    const res = buildRes();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: 'nope', project: 'tlf', days: '7' }), res, next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcLinkedIn).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  /**
   * Flag on, the fallback would silently swap the connection's account for an allowlist one that
   * campaign-service then refuses as not this connection's — so an id that is not an id is refused.
   */
  it('does NOT fall back to a configured account with the flag on', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: 'nope', project: 'tlf', days: '7' }), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('accountKey');
    expect(svcLinkedIn).not.toHaveBeenCalled();
  });

  it('keeps the configured label for an allowlisted account, and maps creatives as not read', async () => {
    flag(true);
    svcLinkedIn.mockResolvedValueOnce(monitorPayload({ account_id: '512345678' }));
    const res = buildRes();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: '512345678', project: 'tlf', days: '7' }), res, vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '512345678', 7, undefined);
    const body = vi.mocked(res.json).mock.calls[0][0] as { accountLabel: string; campaigns: { creatives: unknown[]; eventName: string }[] };
    expect(body.accountLabel).toBe('LF LinkedIn');
    expect(body.campaigns[0].creatives).toEqual([]);
    expect(body.campaigns[0].eventName).toBe('Camp');
  });
});

describe('CampaignController.getTwitterMonitor conflict', () => {
  it("forwards upstream's 409 reason as upstreamCode, and no upstream text", async () => {
    flag(true);
    svcTwitter.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(
        409,
        'Conflict',
        { message: '214 campaigns active', reason: 'account_too_many_active_campaigns' },
        'LFX_V2_CAMPAIGN_SERVICE',
        '/p'
      )
    );
    const next = vi.fn();

    await new CampaignController().getTwitterMonitor(buildReq({ accountKey: '18ce54d4x5t', project: 'tlf', accountWide: 'true' }), buildRes(), next);

    const response = (nextError(next) as MicroserviceError).toResponse();
    expect(response['upstreamCode']).toBe('account_too_many_active_campaigns');
    expect(JSON.stringify(response)).not.toContain('214');
  });
});

describe('CampaignController.getHubSpotMonitor', () => {
  it('answers 404 while the flag is off', async () => {
    const next = vi.fn();

    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcHubSpot).not.toHaveBeenCalled();
  });

  it('reads the project-scoped monitor with clamped days and maps it', async () => {
    flag(true);
    const payload = {
      days: 7,
      emails: [],
      action_items: [],
      totals: { email_count: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0, spam_reports: 0 },
      emails_checked: 2,
      emails_not_sent_in_window: 2,
      emails_unattributable: 0,
      emails_truncated: false,
    };
    svcHubSpot.mockResolvedValueOnce(payload);
    const res = buildRes();

    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf', days: '3' }), res, vi.fn());

    expect(svcHubSpot).toHaveBeenCalledWith(expect.anything(), 'tlf', 7);
    expect(vi.mocked(res.json).mock.calls[0][0]).toMatchObject({
      days: 7,
      emails: [],
      actionItems: [],
      metricsAsOf: null,
      emailsChecked: 2,
      emailsNotSentInWindow: 2,
      emailsTruncated: false,
      totals: { emailCount: 0, sent: 0, openRate: null },
    });
  });

  it('requires a project', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController().getHubSpotMonitor(buildReq({}), buildRes(), next);

    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
    expect(svcHubSpot).not.toHaveBeenCalled();
  });

  /** `totals` is required upstream; reading its absence as zeros would show "0 sent". */
  it.each([
    ['absent', undefined],
    ['empty', {}],
    ['malformed', { email_count: 1, sent: '5000' }],
  ])('fails the read with a fixed 502 when totals are %s, never zeros', async (_case, totals) => {
    flag(true);
    svcHubSpot.mockResolvedValueOnce({
      days: 30,
      emails: [],
      action_items: [],
      totals,
      emails_checked: 0,
      emails_not_sent_in_window: 0,
      emails_unattributable: 0,
      emails_truncated: false,
    });
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf' }), res, next);

    expect(res.json).not.toHaveBeenCalled();
    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(502);
    expect(error.toResponse()['error']).toBe('campaign-service returned an unreadable HubSpot monitor response.');
  });

  it('maps a 503 to fixed text with the status kept', async () => {
    flag(true);
    svcHubSpot.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(503, 'Unavailable', { message: 'hubspot 429 after 3 retries' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(503);
    expect(error.toResponse()['error']).toBe('HubSpot metrics are temporarily unavailable. Please try again shortly.');
  });
});

describe('CampaignController.getGoogleAdsAccounts', () => {
  it('answers 404 while the flag is off, reading nothing', async () => {
    const next = vi.fn();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcGoogleAccounts).not.toHaveBeenCalled();
  });

  it("maps campaign-service's accounts onto the Meta/Reddit option shape, labelling an unlabelled one by its id", async () => {
    flag(true);
    svcGoogleAccounts.mockResolvedValueOnce({
      accounts: [{ id: '1000000001', label: 'CNCF Search' }, { id: '1000000002', label: '' }, { id: '1000000003' }],
    });
    const res = buildRes();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: ' tlf ' }), res, vi.fn());

    expect(svcGoogleAccounts).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(res.json).toHaveBeenCalledWith([
      { key: '1000000001', label: 'CNCF Search' },
      { key: '1000000002', label: '1000000002' },
      { key: '1000000003', label: '1000000003' },
    ]);
  });

  it('answers an empty list as an empty list', async () => {
    flag(true);
    svcGoogleAccounts.mockResolvedValueOnce({ accounts: [] });
    const res = buildRes();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: 'tlf' }), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith([]);
  });

  it('requires a project', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController().getGoogleAdsAccounts(buildReq({}), buildRes(), next);

    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
    expect(svcGoogleAccounts).not.toHaveBeenCalled();
  });

  it('refuses a non-root caller before any upstream call, whatever the flag says', async () => {
    flag(true);
    nonRoot();
    const next = vi.fn();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as AuthorizationError;
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error.toResponse()['code']).toBe(MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE);
    expect(svcGoogleAccounts).not.toHaveBeenCalled();
  });

  it.each([
    ['absent', {}],
    ['not an array', { accounts: null }],
  ])('fails the read with a 502 when accounts is %s, never an empty list', async (_case, payload) => {
    flag(true);
    svcGoogleAccounts.mockResolvedValueOnce(payload);
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: 'tlf' }), res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect((nextError(next) as MicroserviceError).statusCode).toBe(502);
  });

  it("passes campaign-service's own failure through with its status", async () => {
    flag(true);
    const upstream = MicroserviceError.fromMicroserviceResponse(
      404,
      'Not Found',
      { name: 'NotFound', message: 'no Google Ads connection configured for this project' },
      'LFX_V2_CAMPAIGN_SERVICE',
      '/p'
    );
    svcGoogleAccounts.mockRejectedValueOnce(upstream);
    const next = vi.fn();

    await new CampaignController().getGoogleAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    expect(nextError(next)).toBe(upstream);
  });
});

/**
 * Which X ad account an X create uses (LFXV2-3319): the account list beside the project's own X
 * connection. Gated on X creation (cutover + TWITTER_CREATE), and root-only because a project with
 * no X connection of its own is answered from the LF system credential.
 */
describe('CampaignController.getTwitterCreateCapability', () => {
  it.each([
    ['off', () => false, false],
    ['on with the create cutover', () => true, true],
    ['on without the create cutover', (f: unknown) => f === ServerFeatureFlag.CampaignServiceTwitterCreate, false],
  ])('answers X creation %s as the deployment-wide capability', (_label, flags, enabled) => {
    isServerFeatureEnabled.mockImplementation(flags);
    const res = buildRes();

    new CampaignController().getTwitterCreateCapability(buildReq({}), res);

    expect(res.json).toHaveBeenCalledWith({ enabled });
  });
});

describe('CampaignController.getTwitterAdsAccounts', () => {
  const twitterOn = (): void => {
    isServerFeatureEnabled.mockImplementation((f) => f !== ServerFeatureFlag.CampaignServiceMonitor);
  };

  it('answers 404 while X creation is off, reading nothing', async () => {
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcTwitterAccounts).not.toHaveBeenCalled();
    expect(svcConnection).not.toHaveBeenCalled();
  });

  it('answers the accounts and the bound account of the project connection', async () => {
    twitterOn();
    svcTwitterAccounts.mockResolvedValueOnce({ accounts: [{ id: '18ce54d4x5t', label: 'Linux Foundation' }, { id: '8r7gb' }] });
    svcConnection.mockResolvedValueOnce({ id: 'c-1', project_id: 'tlf', account_id: '18ce54d4x5t', label: 'LF X', has_credentials: true, status: 'active' });
    const res = buildRes();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: ' tlf ' }), res, vi.fn());

    expect(svcTwitterAccounts).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(svcConnection).toHaveBeenCalledWith(expect.anything(), 'tlf', 'twitter-ads');
    expect(res.json).toHaveBeenCalledWith({
      accounts: [
        { key: '18ce54d4x5t', label: 'Linux Foundation' },
        { key: '8r7gb', label: '8r7gb' },
      ],
      connection: { state: 'connected', accountId: '18ce54d4x5t', label: 'LF X' },
    });
  });

  /** Both reads share campaign-service's `campaign_manager` rule (#4837): the answer is the role refusal, not the shared-account 403. */
  it('answers a ROOT writer refused on both reads with a forbidden connection, not an HTTP 403', async () => {
    twitterOn();
    const refused = (): MicroserviceError =>
      MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'openfga check failed' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p');
    svcTwitterAccounts.mockRejectedValueOnce(refused());
    svcConnection.mockRejectedValueOnce(refused());
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ accounts: [], connection: { state: 'forbidden', accountId: null, label: null } });
  });

  /** The API client answers `null` for an empty success; that is a malformed list, not a refusal. */
  it('fails an empty account-list answer as unreadable, not as forbidden', async () => {
    twitterOn();
    svcTwitterAccounts.mockResolvedValueOnce(null);
    svcConnection.mockResolvedValueOnce({ id: 'c-1', project_id: 'tlf', account_id: '18ce54d4x5t', label: 'LF X', has_credentials: true, status: 'active' });
    const next = vi.fn();
    const res = buildRes();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), res, next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(502);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('still fails the read on any other refusal of the account list', async () => {
    twitterOn();
    svcTwitterAccounts.mockRejectedValueOnce(MicroserviceError.fromMicroserviceResponse(500, 'boom', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    svcConnection.mockResolvedValueOnce({ id: 'c-1', project_id: 'tlf', account_id: '18ce54d4x5t', label: 'LF X', has_credentials: true, status: 'active' });
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(500);
  });

  it('reports a connection with no account bound, which the create would be refused for', async () => {
    twitterOn();
    svcTwitterAccounts.mockResolvedValueOnce({ accounts: [{ id: '18ce54d4x5t', label: 'Linux Foundation' }] });
    svcConnection.mockResolvedValueOnce({ id: 'c-1', project_id: 'tlf', account_id: '', has_credentials: true, status: 'active' });
    const res = buildRes();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), res, vi.fn());

    expect(vi.mocked(res.json).mock.calls[0][0]).toMatchObject({ connection: { state: 'no_account', accountId: null } });
  });

  it('refuses a non-root caller before any upstream call', async () => {
    twitterOn();
    nonRoot();
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as AuthorizationError;
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error.toResponse()['code']).toBe(MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE);
    expect(svcTwitterAccounts).not.toHaveBeenCalled();
  });

  it('fails the read with a 502 when accounts is not an array, never an empty list', async () => {
    twitterOn();
    svcTwitterAccounts.mockResolvedValueOnce({ accounts: null });
    svcConnection.mockResolvedValueOnce({ id: 'c-1', project_id: 'tlf', account_id: 'a', has_credentials: true, status: 'active' });
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({ project: 'tlf' }), res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect((nextError(next) as MicroserviceError).statusCode).toBe(502);
  });

  it('requires a project', async () => {
    twitterOn();
    const next = vi.fn();

    await new CampaignController().getTwitterAdsAccounts(buildReq({}), buildRes(), next);

    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
    expect(svcTwitterAccounts).not.toHaveBeenCalled();
  });
});

// Upstream declares these arrays required, but the success log must not be what turns a malformed
// body into a 500: the mapper already tolerates an absent array, so the log has to as well.
describe('CampaignController monitor success logs tolerate null upstream arrays', () => {
  it.each([
    ['getLinkedInMonitor', svcLinkedIn, { accountKey: '512345678', project: 'tlf' }],
    ['getMetaMonitor', svcMeta, { accountKey: META_ACCOUNT, project: 'tlf' }],
    ['getRedditMonitor', svcReddit, { accountKey: REDDIT_ACCOUNT, project: 'tlf' }],
    ['getMicrosoftMonitor', svcMicrosoft, { accountKey: '187654321', project: 'tlf' }],
    ['getTwitterMonitor', svcTwitter, { accountKey: '18ce54d4x5t', project: 'tlf' }],
  ] as const)('%s answers 200 when campaigns is null', async (name, svc, query) => {
    flag(true);
    svc.mockResolvedValueOnce(monitorPayload({ campaigns: null as unknown as [] }));
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController()[name](buildReq(query), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  it('getHubSpotMonitor answers 200 when emails and action_items are null', async () => {
    flag(true);
    svcHubSpot.mockResolvedValueOnce({
      days: 30,
      emails: null,
      action_items: null,
      totals: { email_count: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0, spam_reports: 0 },
      emails_checked: 0,
      emails_not_sent_in_window: 0,
      emails_unattributable: 0,
      emails_truncated: false,
    });
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignController.getMonitorConnections', () => {
  function connection(accountId: string, label?: string): Record<string, unknown> {
    return { id: 'c1', project_id: 'tlf', account_id: accountId, label, has_credentials: true, status: 'active', version: 1, etag: '"1"' };
  }

  function notFound(): MicroserviceError {
    return MicroserviceError.fromMicroserviceResponse(
      404,
      'Not Found',
      { code: '404', message: 'no linkedin ads connection configured for this project' },
      'LFX_V2_CAMPAIGN_SERVICE',
      '/p'
    );
  }

  it('answers viaCampaignService false while the flag is off, reading nothing', async () => {
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: 'tlf' }), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({ viaCampaignService: false, platforms: {} });
    expect(svcConnection).not.toHaveBeenCalled();
  });

  it("reads each provider's own connection and reports its account, or why there is none", async () => {
    flag(true);
    svcConnection.mockImplementation(async (_req: unknown, _project: string, provider: string) => {
      switch (provider) {
        case 'linkedin-ads':
          return connection('512345678', 'CNCF LinkedIn');
        case 'meta-ads':
          return connection('');
        case 'reddit-ads':
          throw notFound();
        case 'microsoft-ads':
          return connection('187654321');
        default:
          throw MicroserviceError.fromMicroserviceResponse(503, 'Unavailable', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p');
      }
    });
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: ' cncf ' }), res, vi.fn());

    expect(svcConnection).toHaveBeenCalledTimes(5);
    expect(svcConnection).toHaveBeenCalledWith(expect.anything(), 'cncf', 'linkedin-ads');
    const body = vi.mocked(res.json).mock.calls[0][0] as CampaignMonitorConnections;
    expect(body).toEqual({
      viaCampaignService: true,
      platforms: {
        linkedin: { state: 'connected', accountId: '512345678', label: 'CNCF LinkedIn' },
        // No account bound of their own: read through the LF system account (#5889).
        meta: { state: 'system_account', accountId: null, label: null, fallbackFrom: 'no_account' },
        reddit: { state: 'system_account', accountId: null, label: null, fallbackFrom: 'no_connection' },
        microsoft: { state: 'connected', accountId: '187654321', label: '187654321' },
        twitter: { state: 'unavailable', accountId: null, label: null },
      },
    });
  });

  /**
   * campaign-service 1.0.37 falls back to the LF system account on LinkedIn, Reddit and Meta only
   * (#5889). Microsoft and X still read the project's own connection only, so they keep the state
   * that shows the "no connection" notice.
   */
  it('reports system_account for LinkedIn, Reddit and Meta only, keeping Microsoft and X as they are', async () => {
    flag(true);
    svcConnection.mockImplementation(async (_req: unknown, _project: string, provider: string) => {
      if (provider === 'twitter-ads') return connection('');
      throw notFound();
    });
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as CampaignMonitorConnections;
    expect(body.platforms).toEqual({
      linkedin: { state: 'system_account', accountId: null, label: null, fallbackFrom: 'no_connection' },
      reddit: { state: 'system_account', accountId: null, label: null, fallbackFrom: 'no_connection' },
      meta: { state: 'system_account', accountId: null, label: null, fallbackFrom: 'no_connection' },
      microsoft: { state: 'no_connection', accountId: null, label: null },
      twitter: { state: 'no_account', accountId: null, label: null },
    });
  });

  /**
   * Only campaign-service's own typed 404 says the connection does not exist. A bare gateway 404
   * (no `code`) is an outage or a routing miss, and calling it "no connection" would tell an
   * operator to connect something that is already connected.
   */
  it("offers a legacy Meta connection's bare numeric id in the act_ form the Meta monitor takes", async () => {
    flag(true);
    svcConnection.mockImplementation(async (_req: unknown, _project: string, provider: string) =>
      provider === 'meta-ads' ? connection('193556282970417', 'CNCF Meta') : connection('187654321')
    );
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: 'cncf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as CampaignMonitorConnections;
    expect(body.platforms.meta).toEqual({ state: 'connected', accountId: 'act_193556282970417', label: 'CNCF Meta' });
    // Every other provider's numeric id is offered exactly as stored.
    expect(body.platforms.linkedin?.accountId).toBe('187654321');
    expect(body.platforms.microsoft?.accountId).toBe('187654321');
  });

  /** The pickers' read gets the same standing refusal as the Google monitor (#4837), never the retryable `unavailable`. */
  it("reports campaign-service's 403 as forbidden on the connections read", async () => {
    flag(true);
    svcConnection.mockRejectedValue(MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as CampaignMonitorConnections;
    expect(body.platforms.linkedin?.state).toBe('forbidden');
  });

  it('reports a bare gateway 404 as unavailable, not as a missing connection', async () => {
    flag(true);
    svcConnection.mockRejectedValue(MicroserviceError.fromMicroserviceResponse(404, 'Not Found', 'Not Found', 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const res = buildRes();

    await new CampaignController().getMonitorConnections(buildReq({ project: 'tlf' }), res, vi.fn());

    const body = vi.mocked(res.json).mock.calls[0][0] as CampaignMonitorConnections;
    expect(body.platforms.linkedin?.state).toBe('unavailable');
  });

  it('requires a project when the flag is on', async () => {
    flag(true);
    const next = vi.fn();

    await new CampaignController().getMonitorConnections(buildReq({}), buildRes(), next);

    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(svcConnection).not.toHaveBeenCalled();
  });
});

/**
 * A rolling flag change (#2519): `/monitor/connections` can land on a pod with the cutover ON and
 * the follow-up monitor read on one with it OFF. That pod must refuse a read marked
 * `accountSource=connection` with a retryable 409 — never serve LinkedIn's default account, refuse
 * Reddit's or Meta's as off the allowlist, or answer the campaign-service-only routes with a 404.
 */
describe('CampaignController monitor reads during a mixed rollout', () => {
  it.each([
    ['getLinkedInMonitor', null, svcLinkedIn, '700000001'],
    ['getRedditMonitor', legacyReddit, svcReddit, 't2_offlist'],
    ['getMetaMonitor', legacyMeta, svcMeta, 'act_700000001'],
  ] as const)('%s refuses a connection-path read on a flag-OFF pod, with no legacy fallback', async (name, legacy, svc, account) => {
    const next = vi.fn();
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: account, project: 'tlf', accountSource: 'connection' }), res, next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(409);
    expect(error.toResponse()).toMatchObject({ code: 'MONITOR_CUTOVER_MISMATCH', error: 'The monitor is switching data sources; refresh in a moment.' });
    // LinkedIn has no legacy read since #7528, so there is nothing to assert for it.
    if (legacy) expect(legacy).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each([
    ['getMicrosoftMonitor', svcMicrosoft, { accountKey: '187654321' }],
    ['getTwitterMonitor', svcTwitter, { accountKey: '18ce54d4x5t' }],
    ['getHubSpotMonitor', svcHubSpot, {}],
  ] as const)('%s answers the mismatch 409, not its flag-off 404, for a marked read', async (name, svc, query) => {
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ ...query, project: 'tlf', accountSource: 'connection' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe('MONITOR_CUTOVER_MISMATCH');
    expect(svc).not.toHaveBeenCalled();
  });

  it('serves a marked read normally on a flag-ON pod', async () => {
    flag(true);
    svcReddit.mockResolvedValueOnce(monitorPayload({ account_id: 't2_offlist' }));
    const res = buildRes();

    await new CampaignController().getRedditMonitor(buildReq({ accountKey: 't2_offlist', project: 'tlf', accountSource: 'connection' }), res, vi.fn());

    expect(svcReddit).toHaveBeenCalledWith(expect.anything(), 'tlf', 't2_offlist', 30, undefined);
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  /**
   * The inverse direction: the tab discovered its pickers on a flag-OFF pod (legacy allowlist
   * accounts), and the read lands on a flag-ON pod. campaign-service would refuse the allowlist
   * account as not this project's connection's, so the pod answers a typed 409 of its own, which
   * the tab's Retry turns into a fresh discovery.
   */
  it.each([
    ['getLinkedInMonitor', null, svcLinkedIn, '512345678'],
    ['getRedditMonitor', legacyReddit, svcReddit, REDDIT_ACCOUNT],
    ['getMetaMonitor', legacyMeta, svcMeta, META_ACCOUNT],
  ] as const)('%s refuses a legacy-picker read on a flag-ON pod with the legacy mismatch 409', async (name, legacy, svc, account) => {
    flag(true);
    const next = vi.fn();
    const res = buildRes();

    await new CampaignController()[name](buildReq({ accountKey: account, project: 'tlf', accountSource: 'legacy' }), res, next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(409);
    expect(error.toResponse()).toMatchObject({ code: 'MONITOR_CUTOVER_LEGACY_MISMATCH', error: 'The monitor is switching data sources; refresh in a moment.' });
    expect(svc).not.toHaveBeenCalled();
    // LinkedIn has no legacy read since #7528, so there is nothing to assert for it.
    if (legacy) expect(legacy).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('serves a legacy-marked read normally on a flag-OFF pod', async () => {
    legacyMeta.mockResolvedValueOnce({ campaigns: [] });
    const res = buildRes();

    await new CampaignController().getMetaMonitor(buildReq({ accountKey: META_ACCOUNT, project: 'tlf', accountSource: 'legacy' }), res, vi.fn());

    expect(legacyMeta).toHaveBeenCalledWith(expect.anything(), META_ACCOUNT, 30);
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  it('serves an unmarked read (the Optimize tab) on a flag-ON pod as before', async () => {
    flag(true);
    svcLinkedIn.mockResolvedValueOnce(monitorPayload({ account_id: '512345678' }));
    const res = buildRes();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: '512345678', project: 'tlf' }), res, vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '512345678', 30, undefined);
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  it('answers an unmarked read on a flag-OFF pod with the flag-off 404 (#7528)', async () => {
    const next = vi.fn();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: 'nope', project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcLinkedIn).not.toHaveBeenCalled();
  });
});

/**
 * lfx-self-serve-ops#54: the Google Ads, Meta, Reddit and X accounts are shared by every foundation,
 * as is LinkedIn's legacy allowlist account, so their account monitors would hand one foundation's
 * campaign manager every foundation's campaigns. Meta, Reddit and X are root-only on every arm,
 * refused before any upstream call and before the cutover's own 409/404 answers. Google is root-only
 * on its legacy account-wide arm only: its campaign-service arm returns just the project's own
 * campaigns and is left to campaign-service's project `campaign_manager` check (#4837).
 */
describe('shared-account monitor access (lfx-self-serve-ops#54)', () => {
  function expectRestricted(next: NextFunction): void {
    const error = nextError(next) as AuthorizationError;
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error.statusCode).toBe(403);
    expect(error.toResponse()).toMatchObject({ code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE, error: MONITOR_SHARED_ACCOUNT_RESTRICTED_MESSAGE });
  }

  it.each([
    { name: 'getRedditMonitor', legacy: legacyReddit, svc: svcReddit, account: REDDIT_ACCOUNT },
    { name: 'getMetaMonitor', legacy: legacyMeta, svc: svcMeta, account: META_ACCOUNT },
  ] as const)('$name refuses a non-root caller with the flag on and off, reading nothing', async ({ name, legacy, svc, account }) => {
    nonRoot();
    for (const on of [false, true]) {
      flag(on);
      const next = vi.fn();
      const res = buildRes();

      await new CampaignController()[name](buildReq({ accountKey: account, project: 'tlf' }), res, next);

      expectRestricted(next);
      expect(res.json).not.toHaveBeenCalled();
    }
    expect(legacy).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
    expect(svcConnection).not.toHaveBeenCalled();
  });

  it("refuses the Google monitor's legacy account-wide arm to a non-root caller, reading nothing", async () => {
    nonRoot();
    const next = vi.fn();
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), res, next);

    expectRestricted(next);
    expect(res.json).not.toHaveBeenCalled();
    expect(legacyGoogle).not.toHaveBeenCalled();
    expect(svcConnection).not.toHaveBeenCalled();
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  /**
   * #4837: the campaign-service arm reads only the project's own campaigns, and campaign-service answers
   * the project's `campaign_manager` holders, so the BFF adds no root gate there — as on LinkedIn's arm.
   */
  it("serves the Google monitor's campaign-service arm to a non-root project campaign manager, consulting no root gate", async () => {
    nonRoot();
    flag(true);
    svcConnection.mockResolvedValueOnce({ account_id: '8666746580', label: 'LF Google Ads' });
    svcGoogle.mockResolvedValueOnce(monitorPayload({ account_id: '8666746580' }));
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(svcConnection).toHaveBeenCalledWith(expect.anything(), 'tlf', 'google-ads');
    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', '8666746580', 30, undefined);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(checkRootWriter).not.toHaveBeenCalled();
    expect(checkRootCampaignManager).not.toHaveBeenCalled();
  });

  it('answers a non-root caller campaign-service refuses on the Google arm with the role 403, not the shared-account restriction', async () => {
    nonRoot();
    flag(true);
    svcConnection.mockRejectedValueOnce(MicroserviceError.fromMicroserviceResponse(403, 'Forbidden', { message: 'x' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p'));
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf' }), buildRes(), next);

    const error = nextError(next) as MicroserviceError;
    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['code']).not.toBe(MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE);
    expect(String(error.toResponse()['error'])).toContain('campaign manager role on this project');
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  it.each([false, true])('getTwitterMonitor refuses a non-root caller with the flag %s, not with the flag-off 404', async (on) => {
    nonRoot();
    flag(on);
    const next = vi.fn();

    await new CampaignController().getTwitterMonitor(buildReq({ accountKey: '18ce54d4x5t', project: 'tlf', accountWide: 'true' }), buildRes(), next);

    expectRestricted(next);
    expect(svcTwitter).not.toHaveBeenCalled();
  });

  // #7528: LinkedIn's legacy allowlist arm is gone, so there is no shared-account read left to gate;
  // with the flag off a non-root caller gets the same 404 as anyone.
  it('answers a non-root caller on a flag-OFF pod with the flag-off 404, reading nothing', async () => {
    nonRoot();
    const next = vi.fn();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: '512345678', project: 'tlf' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
    expect(svcLinkedIn).not.toHaveBeenCalled();
  });

  it("serves LinkedIn's campaign-service arm, the project's own account, to a non-root caller", async () => {
    nonRoot();
    flag(true);
    svcLinkedIn.mockResolvedValueOnce(monitorPayload({ account_id: '512345678' }));
    const res = buildRes();

    await new CampaignController().getLinkedInMonitor(buildReq({ accountKey: '512345678', project: 'tlf' }), res, vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '512345678', 30, undefined);
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  it.each([
    { who: 'a ROOT writer', rootWriter: true, rootCampaignManager: false },
    { who: 'a ROOT global_marketing_ops holder', rootWriter: false, rootCampaignManager: true },
  ])('serves the Google monitor to $who', async ({ rootWriter, rootCampaignManager }) => {
    checkRootWriter.mockResolvedValue(rootWriter);
    checkRootCampaignManager.mockResolvedValue(rootCampaignManager);
    const data = { campaigns: [] };
    legacyGoogle.mockResolvedValueOnce(data);
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', days: '7' }), res, vi.fn());

    expect(legacyGoogle).toHaveBeenCalledWith(expect.anything(), 7);
    expect(res.json).toHaveBeenCalledWith(data);
    expect(checkRootCampaignManager).toHaveBeenCalledTimes(rootWriter ? 0 : 1);
  });

  it.each([true, false])('getMonitorData answers a missing project with a 400 before the gate (root: %s)', async (root) => {
    checkRootWriter.mockResolvedValue(root);
    checkRootCampaignManager.mockResolvedValue(root);
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: '  ' }), buildRes(), next);

    const error = nextError(next) as ServiceValidationError;
    expect(error).toBeInstanceOf(ServiceValidationError);
    expect(error.validationErrors[0].field).toBe('project');
    expect(checkRootWriter).not.toHaveBeenCalled();
    expect(legacyGoogle).not.toHaveBeenCalled();
  });

  it('refuses a non-root connection-marked Reddit read on a flag-OFF pod with the 403, not the retryable 409', async () => {
    nonRoot();
    const next = vi.fn();

    await new CampaignController().getRedditMonitor(buildReq({ accountKey: REDDIT_ACCOUNT, project: 'tlf', accountSource: 'connection' }), buildRes(), next);

    expectRestricted(next);
    expect(legacyReddit).not.toHaveBeenCalled();
  });

  it('leaves the Microsoft and HubSpot monitors open to a non-root caller', async () => {
    nonRoot();
    flag(true);
    svcMicrosoft.mockResolvedValueOnce(monitorPayload({ account_id: '187654321' }));
    svcHubSpot.mockResolvedValueOnce({
      days: 30,
      emails: [],
      action_items: [],
      totals: { email_count: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0, spam_reports: 0 },
    });
    const msRes = buildRes();
    const hsRes = buildRes();

    await new CampaignController().getMicrosoftMonitor(buildReq({ accountKey: '187654321', project: 'tlf' }), msRes, vi.fn());
    await new CampaignController().getHubSpotMonitor(buildReq({ project: 'tlf' }), hsRes, vi.fn());

    expect(svcMicrosoft).toHaveBeenCalledWith(expect.anything(), 'tlf', '187654321', 30, undefined);
    expect(svcHubSpot).toHaveBeenCalledWith(expect.anything(), 'tlf', 30);
    expect(msRes.json).toHaveBeenCalledTimes(1);
    expect(hsRes.json).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  { name: 'getKeywords', legacy: legacyKeywords, svc: svcKeywords, payload: { window: 'last_30_days', row_count: 0, truncated: false, rows: [] } },
  { name: 'getAudience', legacy: legacyAudience, svc: svcAudience, payload: { window: 'last_30_days', bucket_count: 0, buckets: [] } },
] as const)('shared-account legacy insights: $name', ({ name, legacy, svc, payload }) => {
  it.each([false, true])('refuses non-root legacy reads before any upstream call, monitor cutover: %s', async (monitorOn) => {
    flag(monitorOn);
    nonRoot();
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'acme-foundation', days: '30' }), res, next);

    expect(nextError(next)).toBeInstanceOf(AuthorizationError);
    expect((nextError(next) as AuthorizationError).toResponse()).toMatchObject({ code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE });
    expect(legacy).not.toHaveBeenCalled();
    expect(svc).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each([true, false])('serves legacy insights to a ROOT caller, writer: %s', async (writer) => {
    checkRootWriter.mockResolvedValue(writer);
    checkRootCampaignManager.mockResolvedValue(!writer);
    const data = { legacy: true };
    legacy.mockResolvedValueOnce(data);
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'acme-foundation', days: '7' }), res, next);

    expect(legacy).toHaveBeenCalledWith(expect.anything(), 7);
    expect(res.json).toHaveBeenCalledWith(data);
    expect(next).not.toHaveBeenCalled();
    expect(checkRootCampaignManager).toHaveBeenCalledTimes(writer ? 0 : 1);
  });

  it('keeps campaign-service project-scoped insights available to a non-root caller', async () => {
    nonRoot();
    isServerFeatureEnabled.mockImplementation((f) => f === ServerFeatureFlag.CampaignServiceInsights);
    svc.mockResolvedValueOnce(payload);
    const res = buildRes();
    const next = vi.fn();

    await new CampaignController()[name](buildReq({ project: 'acme-foundation', days: '30' }), res, next);

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'acme-foundation', 'last_30_days');
    expect(legacy).not.toHaveBeenCalled();
    expect(checkRootWriter).not.toHaveBeenCalled();
    expect(checkRootCampaignManager).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});

// The account-wide read (#6209, campaign-service#672): with LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR_ACCOUNT_SCOPE on, any
// campaign manager the route admits reads every campaign on the account, each row labeled (#7076: no global_marketing_ops check).
describe('account-wide monitor scope', () => {
  function flags(accountScope: boolean): void {
    isServerFeatureEnabled.mockImplementation(
      (f) => f === ServerFeatureFlag.CampaignServiceMonitor || (accountScope && f === ServerFeatureFlag.CampaignServiceMonitorAccountScope)
    );
  }
  function labeledPayload(): CampaignServiceAccountMonitor {
    const base = monitorPayload();
    return {
      ...base,
      campaigns: [
        { ...base.campaigns[0], platform_campaign_id: '1', recorded_project_id: 'cncf' },
        { ...base.campaigns[0], platform_campaign_id: '2' },
      ],
    };
  }

  it('asks for scope=account and labels each row, checking no marketing-ops role', async () => {
    flags(true);
    svcMeta.mockResolvedValueOnce(labeledPayload());
    const res = buildRes();

    await new CampaignController().getMetaMonitor(buildReq({ accountKey: META_ACCOUNT, project: 'tlf', accountWide: 'true' }), res, vi.fn());

    expect(checkProjectGlobalMarketingOpsStrict).not.toHaveBeenCalled();
    expect(svcMeta).toHaveBeenCalledWith(expect.anything(), 'tlf', META_ACCOUNT, 30, 'account');
    const rows = (vi.mocked(res.json).mock.calls[0][0] as { campaigns: { campaignId: string; recordedProjectId?: string | null }[] }).campaigns;
    expect(rows.map((r) => [r.campaignId, r.recordedProjectId])).toEqual([
      ['1', 'cncf'],
      ['2', null],
    ]);
  });

  it('keeps the project-scoped read when the request does not opt in', async () => {
    flags(true);
    svcMeta.mockResolvedValueOnce(monitorPayload());

    await new CampaignController().getMetaMonitor(buildReq({ accountKey: META_ACCOUNT, project: 'tlf' }), buildRes(), vi.fn());

    expect(checkProjectGlobalMarketingOpsStrict).not.toHaveBeenCalled();
    expect(svcMeta).toHaveBeenCalledWith(expect.anything(), 'tlf', META_ACCOUNT, 30, undefined);
  });

  it('does not check the role while the flag is off', async () => {
    flags(false);
    svcMeta.mockResolvedValueOnce(monitorPayload());

    await new CampaignController().getMetaMonitor(buildReq({ accountKey: META_ACCOUNT, project: 'tlf', accountWide: 'true' }), buildRes(), vi.fn());

    expect(checkProjectGlobalMarketingOpsStrict).not.toHaveBeenCalled();
    expect(svcMeta).toHaveBeenCalledWith(expect.anything(), 'tlf', META_ACCOUNT, 30, undefined);
  });

  it.each([
    { name: 'getLinkedInMonitor', svc: svcLinkedIn, account: '512345678' },
    { name: 'getRedditMonitor', svc: svcReddit, account: REDDIT_ACCOUNT },
  ] as const)('forwards scope=account from $name', async ({ name, svc, account }) => {
    flags(true);
    svc.mockResolvedValueOnce(labeledPayload());

    await new CampaignController()[name](buildReq({ accountKey: account, project: 'tlf', accountWide: 'true' }), buildRes(), vi.fn());

    expect(svc).toHaveBeenCalledWith(expect.anything(), 'tlf', account, 30, 'account');
  });

  it('forwards scope=account from the Google monitor, naming the configured LF customer when the project has no account', async () => {
    flags(true);
    vi.stubEnv('GADS_CUSTOMER_ID', '866-674-6580');
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcGoogle.mockResolvedValueOnce(labeledPayload());

    const res = buildRes();
    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountWide: 'true' }), res, vi.fn());

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', '8666746580', expect.any(Number), 'account');
    // Labelled as the LF shared account, not as the account this project's campaigns were created under.
    expect(vi.mocked(res.json).mock.calls[0][0]).toMatchObject({ accountId: '8666746580', googleAccountOrigin: 'shared_account' });
    vi.unstubAllEnvs();
  });

  it('marks an account-wide Google read with no LF customer configured as account-wide, keeping its recorded origin', async () => {
    flags(true);
    vi.stubEnv('GADS_CUSTOMER_ID', '');
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcGoogle.mockResolvedValueOnce({ ...labeledPayload(), account_id: '8666746580' });
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountWide: 'true' }), res, vi.fn());

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', undefined, expect.any(Number), 'account');
    expect(vi.mocked(res.json).mock.calls[0][0]).toMatchObject({ googleAccountOrigin: 'recorded_campaigns', accountWide: true });
    vi.unstubAllEnvs();
  });

  it("names LinkedIn's configured default account, not the first listed one, on an account-wide system-account read", async () => {
    flags(true);
    // Every read of the config in this request sees the two accounts (the route reads it too).
    linkedInConfig.mockReturnValue({
      accounts: [
        { accountId: '500000001', label: 'Other', orgId: '2' },
        { accountId: '512345678', label: 'LF LinkedIn', orgId: '1' },
      ],
      targetingProfiles: [],
      defaultAccountId: '512345678',
    });
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcLinkedIn.mockResolvedValueOnce({ ...labeledPayload(), account_id: '512345678' });

    await new CampaignController().getLinkedInMonitor(buildReq({ project: 'tlf', accountWide: 'true' }), buildRes(), vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '512345678', 30, 'account');
  });

  it('prefers LINKEDIN_AD_ACCOUNT_ID over the configured default on an account-wide system-account read', async () => {
    flags(true);
    vi.stubEnv('LINKEDIN_AD_ACCOUNT_ID', '533333333');
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcLinkedIn.mockResolvedValueOnce({ ...labeledPayload(), account_id: '533333333' });

    await new CampaignController().getLinkedInMonitor(buildReq({ project: 'tlf', accountWide: 'true' }), buildRes(), vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '533333333', 30, 'account');
    vi.unstubAllEnvs();
  });

  it("names LinkedIn's configured LF account on an account-wide system-account read, and drops the project-only wording", async () => {
    flags(true);
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcLinkedIn.mockResolvedValueOnce({ ...labeledPayload(), account_id: '512345678' });
    const res = buildRes();

    await new CampaignController().getLinkedInMonitor(buildReq({ project: 'tlf', accountWide: 'true' }), res, vi.fn());

    expect(svcLinkedIn).toHaveBeenCalledWith(expect.anything(), 'tlf', '512345678', 30, 'account');
    const read = (vi.mocked(res.json).mock.calls[0][0] as { systemAccountRead: Record<string, unknown> }).systemAccountRead;
    expect(read).toMatchObject({ accountId: '512345678', accountWide: true, emptyMessage: 'No active campaigns found on this account.' });
  });

  it('forwards scope=account from the Microsoft monitor too (#7076)', async () => {
    flags(true);
    svcMicrosoft.mockResolvedValueOnce(labeledPayload());

    await new CampaignController().getMicrosoftMonitor(buildReq({ accountKey: '187654321', project: 'tlf', accountWide: 'true' }), buildRes(), vi.fn());

    expect(svcMicrosoft).toHaveBeenCalledWith(expect.anything(), 'tlf', '187654321', 30, 'account');
  });

  it('reads the Google Ads account picked in the tab, account-wide, with no origin note (#7076)', async () => {
    flags(true);
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    svcGoogle.mockResolvedValueOnce(labeledPayload());
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountWide: 'true', accountKey: '1234567890' }), res, vi.fn());

    expect(svcGoogle).toHaveBeenCalledWith(expect.anything(), 'tlf', '1234567890', expect.any(Number), 'account');
    const body = vi.mocked(res.json).mock.calls[0][0] as Record<string, unknown>;
    expect(body).toMatchObject({ accountId: '1234567890' });
    expect(body).not.toHaveProperty('googleAccountOrigin');
    // No connection of its own: nothing on this account can be adopted from Monitor (#7380).
    expect(body).not.toHaveProperty('ownConnectionAccountId');
  });

  it("names the project's own connected Google account on a picked-account read, for Adopt (#7380)", async () => {
    flags(true);
    svcConnection.mockResolvedValueOnce({ account_id: '9876543210', label: 'Own Google Ads' });
    svcGoogle.mockResolvedValueOnce(labeledPayload());
    const res = buildRes();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountWide: 'true', accountKey: '1234567890' }), res, vi.fn());

    expect(vi.mocked(res.json).mock.calls[0][0]).toMatchObject({ accountId: '1234567890', ownConnectionAccountId: '9876543210' });
  });

  it('refuses a picked Google Ads account on a pod with the cutover off, instead of reading the shared account', async () => {
    isServerFeatureEnabled.mockReturnValue(false);
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountKey: '1234567890', accountSource: 'connection' }), buildRes(), next);

    expect((nextError(next) as MicroserviceError).statusCode).toBe(409);
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  it('refuses a malformed picked Google Ads account with a 400 before any read', async () => {
    flags(true);
    svcConnection.mockRejectedValueOnce(
      MicroserviceError.fromMicroserviceResponse(404, 'Not Found', { code: '404', message: 'not found' }, 'LFX_V2_CAMPAIGN_SERVICE', '/p')
    );
    const next = vi.fn();

    await new CampaignController().getMonitorData(buildReq({ project: 'tlf', accountKey: '866-674-6580' }), buildRes(), next);

    expect((nextError(next) as { statusCode?: number }).statusCode).toBe(400);
    expect(svcGoogle).not.toHaveBeenCalled();
  });

  it("labels X's report-backed rows too", async () => {
    flags(true);
    svcTwitter.mockResolvedValueOnce(labeledPayload());
    const res = buildRes();

    await new CampaignController().getTwitterMonitor(buildReq({ accountKey: '18ce54d4x5t', project: 'tlf', accountWide: 'true' }), res, vi.fn());

    expect(svcTwitter).toHaveBeenCalledWith(expect.anything(), 'tlf', '18ce54d4x5t', 30, 'account');
    const rows = (vi.mocked(res.json).mock.calls[0][0] as { campaigns: { recordedProjectId?: string | null }[] }).campaigns;
    expect(rows.map((r) => r.recordedProjectId)).toEqual(['cncf', null]);
  });
});
