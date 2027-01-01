// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ServiceValidationError } from '../errors';

// The Optimize tab's LinkedIn end-date change (#7462, campaign-service `update-campaign-schedule`). The date rules are
// table rows in `campaign-linkedin-schedule-update.utils.spec.ts`; these prove the route is gated, applies them, and
// passes the upstream answer on. Reddit (#7515), Google Ads (#7548, which may also send a start) and Meta (#7952) share the route,
// each behind its own flag, picked by the body's `platform`.
const { svcUpdate, gate, logger } = vi.hoisted(() => ({
  svcUpdate: vi.fn(),
  gate: { on: true, reddit: false, google: false, meta: false },
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    canUpdateLinkedInSchedule: () => gate.on,
    canUpdateRedditSchedule: () => gate.reddit,
    canUpdateGoogleSchedule: () => gate.google,
    canUpdateMetaSchedule: () => gate.meta,
    CampaignServiceClient: class {
      public updateCampaignSchedule = svcUpdate;
    },
  };
});
vi.mock('../services/campaign-proxy.service', () => ({ CampaignProxyService: class {} }));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../services/linkedin-ads.service', () => ({ getLinkedInConfig: () => ({ accounts: [], targetingProfiles: [] }) }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../utils/persona-helper', () => ({ personaDetectionService: { checkRootWriter: vi.fn(), checkRootCampaignManager: vi.fn() } }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));

import { CampaignController } from './campaign.controller';

const CAMPAIGN_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const BODY = { briefId: 'b-1', etag: '"3"', endDate: '2099-03-31' };

const buildReq = (body: unknown, campaignId = CAMPAIGN_ID): Request =>
  ({ params: { campaignId }, query: { project: 'tlf' }, body, path: `/api/campaigns/${campaignId}/schedule` }) as unknown as Request;
const buildRes = (): Response => ({ json: vi.fn(), status: vi.fn().mockReturnThis() }) as unknown as Response;
const nextError = (next: NextFunction): unknown => vi.mocked(next).mock.calls[0]?.[0];

describe('CampaignController.updateCampaignSchedule', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svcUpdate.mockReset();
    gate.on = true;
    gate.reddit = false;
    gate.google = false;
    gate.meta = false;
  });

  it('answers 404 while the deployment flag is off, before any upstream call', async () => {
    gate.on = false;
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq(BODY), buildRes(), next);

    expect(svcUpdate).not.toHaveBeenCalled();
    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
  });

  it("answers 404 for a LinkedIn change while only Reddit's flag is on", async () => {
    gate.on = false;
    gate.reddit = true;
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq(BODY), buildRes(), next);

    expect(svcUpdate).not.toHaveBeenCalled();
    expect((nextError(next) as MicroserviceError).statusCode).toBe(404);
  });

  it('sends the trimmed end date with If-Match and answers the fresh etag', async () => {
    svcUpdate.mockResolvedValueOnce({ id: CAMPAIGN_ID, platform: 'linkedin-ads', status: 'active', etag: '"4"' });
    const res = buildRes();

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, endDate: ' 2099-03-31 ' }), res, vi.fn());

    expect(svcUpdate).toHaveBeenCalledWith(expect.anything(), {
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: CAMPAIGN_ID,
      endDate: '2099-03-31',
      etag: '"3"',
      platform: 'linkedin-ads',
    });
    expect(res.json).toHaveBeenCalledWith({ campaignId: CAMPAIGN_ID, endDate: '2099-03-31', etag: '"4"', serviceStatus: 'active' });
  });

  it('forwards a past end date, which campaign-service accepts when LinkedIn already holds it (a retry)', async () => {
    svcUpdate.mockResolvedValueOnce({ id: CAMPAIGN_ID, platform: 'linkedin-ads', status: 'active', etag: '"4"' });

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, endDate: '2020-01-01' }), buildRes(), vi.fn());

    expect(svcUpdate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ endDate: '2020-01-01' }));
  });

  it.each<[string, boolean, boolean, number | null]>([
    ['Reddit flag off, LinkedIn on: 404', true, false, 404],
    ['Reddit flag on, LinkedIn off: forwarded', false, true, null],
  ])("a Reddit change follows Reddit's own flag: %s", async (_label, linkedIn, reddit, status) => {
    gate.on = linkedIn;
    gate.reddit = reddit;
    svcUpdate.mockResolvedValue({ id: CAMPAIGN_ID, platform: 'reddit-ads', status: 'active', etag: '"4"' });
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, platform: 'reddit-ads' }), buildRes(), next);

    if (status === null) {
      expect(svcUpdate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ platform: 'reddit-ads', endDate: '2099-03-31' }));
    } else {
      expect(svcUpdate).not.toHaveBeenCalled();
      expect((nextError(next) as MicroserviceError).statusCode).toBe(status);
    }
  });

  it.each<[string, boolean, number | null]>([
    ['Meta flag off, every other on: 404', false, 404],
    ['Meta flag on, every other off: forwarded', true, null],
  ])("a Meta change follows Meta's own flag: %s", async (_label, meta, status) => {
    gate.on = gate.reddit = gate.google = !meta;
    gate.meta = meta;
    svcUpdate.mockResolvedValue({ id: CAMPAIGN_ID, platform: 'meta-ads', status: 'active', etag: '"4"' });
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, platform: 'meta-ads' }), buildRes(), next);

    expect(svcUpdate.mock.calls.map(([, params]) => params.platform)).toEqual(status === null ? ['meta-ads'] : []);
    expect((nextError(next) as MicroserviceError | undefined)?.statusCode ?? null).toBe(status);
  });

  it.each<[string, Request, string]>([
    ['a platform without an end-date change', buildReq({ ...BODY, platform: 'microsoft-ads' }), 'platform'],
    ['a non-UUID id', buildReq(BODY, 'abc'), 'campaignId'],
    ['a day that does not exist', buildReq({ ...BODY, endDate: '2099-02-30' }), 'endDate'],
    ['no etag', buildReq({ ...BODY, etag: '' }), 'etag'],
    ['no brief', buildReq({ ...BODY, briefId: ' ' }), 'briefId'],
    ['a start date on LinkedIn, whose start cannot move here', buildReq({ ...BODY, startDate: '2099-03-01' }), 'startDate'],
  ])('refuses %s before any upstream call', async (_label, req, field) => {
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(req, buildRes(), next);

    expect(svcUpdate).not.toHaveBeenCalled();
    expect((nextError(next) as ServiceValidationError).validationErrors[0].field).toBe(field);
  });

  it("forwards a Google Ads change with its start date under Google's own flag, and echoes both", async () => {
    gate.on = false;
    gate.google = true;
    svcUpdate.mockResolvedValueOnce({ id: CAMPAIGN_ID, platform: 'google-ads', status: 'active', etag: '"4"' });
    const res = buildRes();

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, platform: 'google-ads', startDate: ' 2099-03-01 ' }), res, vi.fn());

    expect(svcUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ platform: 'google-ads', startDate: '2099-03-01', endDate: '2099-03-31' })
    );
    expect(res.json).toHaveBeenCalledWith({ campaignId: CAMPAIGN_ID, endDate: '2099-03-31', startDate: '2099-03-01', etag: '"4"', serviceStatus: 'active' });
  });

  it('keeps the start when a Google Ads request sends a blank start date', async () => {
    gate.google = true;
    svcUpdate.mockResolvedValueOnce({ id: CAMPAIGN_ID, platform: 'google-ads', status: 'active', etag: '"4"' });

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, platform: 'google-ads', startDate: '  ' }), buildRes(), vi.fn());

    expect(svcUpdate.mock.calls[0][1]).not.toHaveProperty('startDate');
  });

  it.each<[string, Record<string, unknown>, boolean, string | number]>([
    ['a Google Ads change while its flag is off', { platform: 'google-ads' }, false, 404],
    ['a Google Ads start that is not a day', { platform: 'google-ads', startDate: '2099-02-30' }, true, 'startDate'],
  ])('refuses %s before any upstream call', async (_label, extra, google, expected) => {
    gate.google = google;
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq({ ...BODY, ...extra }), buildRes(), next);

    expect(svcUpdate).not.toHaveBeenCalled();
    const error = nextError(next);
    if (typeof expected === 'number') expect((error as MicroserviceError).statusCode).toBe(expected);
    else expect((error as ServiceValidationError).validationErrors[0].field).toBe(expected);
  });

  it("passes campaign-service's refusal on unchanged", async () => {
    const refusal = new MicroserviceError('the requested end date is not accepted: end_date 2099-03-31 is not after the campaign start', 400, 'BAD_REQUEST', {
      operation: 'x',
      service: 'y',
    });
    svcUpdate.mockRejectedValueOnce(refusal);
    const next = vi.fn();

    await new CampaignController().updateCampaignSchedule(buildReq(BODY), buildRes(), next);

    expect(nextError(next)).toBe(refusal);
  });
});
