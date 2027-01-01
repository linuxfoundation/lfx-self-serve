// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { proxyRequest, proxyRequestWithResponse, logger } = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  proxyRequestWithResponse: vi.fn(),
  logger: { warning: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(), success: vi.fn(), startOperation: vi.fn(() => 0) },
}));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
vi.mock('./logger.service', () => ({ logger }));

import {
  CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED,
  CAMPAIGN_AUDIENCE_CONFLICT_CODE,
  CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE,
  CAMPAIGN_AUDIENCE_FAILED_MESSAGE,
  CAMPAIGN_AUDIENCE_LOGGED_UPSTREAM_MESSAGE_MAX_LENGTH,
  CAMPAIGN_AUDIENCE_NO_CONNECTION_CODE,
  CAMPAIGN_AUDIENCE_NO_CONNECTION_MESSAGE,
  CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE,
  CAMPAIGN_AUDIENCE_NOT_ENABLED_MESSAGE,
  CAMPAIGN_AUDIENCE_UNAVAILABLE_CODE,
  CAMPAIGN_AUDIENCE_UNAVAILABLE_MESSAGE,
  CAMPAIGN_ETAG_REQUIRED_CODE,
  CAMPAIGN_ETAG_REQUIRED_MESSAGE,
  CAMPAIGN_ETAG_STALE_CODE,
  CAMPAIGN_ETAG_STALE_MESSAGE,
  KEYWORD_TARGETING_REMOVAL_OUTCOME_UNCONFIRMED,
  KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE,
  META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_ADD_INCOMPLETE_CODE,
  META_AD_ADD_TIMEOUT_MS,
  META_AD_ADD_UNCONFIRMED_CODE,
  META_AD_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  META_AD_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_STATUS_OUTCOME_UNCONFIRMED,
  META_AD_SET_STATUS_UNCONFIRMED_CODE,
  META_AD_STATUS_OUTCOME_UNCONFIRMED,
  META_AD_STATUS_UNCONFIRMED_CODE,
  REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE,
  REDDIT_AD_CREATIVE_UNCONFIRMED_CODE,
} from '@lfx-one/shared/constants';
import {
  GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED,
  GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE,
} from '@lfx-one/shared/constants/campaign-google-bid-strategy.constants';
import { GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED, GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE } from '@lfx-one/shared/constants/campaign-google-keyword-add.constants';
import { GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED, GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE } from '@lfx-one/shared/constants/campaign-google-negatives.constants';
import {
  REDDIT_ENTITIES_READ_FAILURES,
  REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
  REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE,
} from '@lfx-one/shared/constants/campaign-reddit-entity-status.constants';
import type { CampaignServiceRedditAdCreativeChange } from '@lfx-one/shared/interfaces';
import { redditAdCreativeSuccessOutcome } from '@lfx-one/shared/utils/campaign-reddit-ad-creative.utils';
import type { Request } from 'express';

import { MicroserviceError } from '../errors/microservice.error';
import { ServiceValidationError } from '../errors/service-validation.error';
import { CampaignOptimizeService } from './campaign-optimize.service';

const req = {} as unknown as Request;
const ref = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1' };

function apiResponse<T>(data: T, headers: Record<string, string> = {}): { data: T; status: number; statusText: string; headers: Record<string, string> } {
  return { data, status: 200, statusText: 'OK', headers };
}

/** A campaign-service answer: its own Goa envelope, whose `code` is the status as a string. */
function upstreamError(status: number, message: string): MicroserviceError {
  return new MicroserviceError(message, status, 'UPSTREAM', { errorBody: { code: String(status), message } });
}

/** A failure campaign-service never answered: the BFF's own transport error. */
function transportError(): MicroserviceError {
  return new MicroserviceError('fetch failed', 503, 'NETWORK_ERROR', { originalError: new Error('ECONNRESET'), transportFailure: true });
}

/** A gateway error page: a real status, no campaign-service envelope. */
function gatewayError(status: number): MicroserviceError {
  return new MicroserviceError('Bad Gateway', status, 'BAD_GATEWAY', { errorBody: { message: 'Service Unavailable' } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CampaignOptimizeService.getPlatformAudience', () => {
  it.each([
    ['meta-ads', '/projects/tlf/meta-ads/audience'],
    ['twitter-ads', '/projects/tlf/twitter-ads/audience'],
    ['microsoft-ads', '/projects/tlf/microsoft-ads/audience'],
    ['reddit-ads', '/projects/tlf/reddit-ads/audience'],
    ['linkedin-ads', '/projects/tlf/linkedin-ads/audience'],
  ] as const)('GETs the %s audience read with the window as a QUERY parameter', async (platform, path) => {
    proxyRequest.mockResolvedValueOnce({ window: 'today', buckets: [], bucket_count: 0 });

    await new CampaignOptimizeService().getPlatformAudience(req, 'tlf', platform, 'today');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET', { window: 'today' });
  });

  it("sends Reddit's dimensions as a repeated QUERY parameter beside the window (#866, #879)", async () => {
    proxyRequest.mockResolvedValueOnce({ window: 'last_7_days', buckets: [], bucket_count: 0 });

    await new CampaignOptimizeService().getPlatformAudience(req, 'tlf', 'reddit-ads', 'last_7_days', ['placement', 'region', 'dma']);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/reddit-ads/audience', 'GET', {
      window: 'last_7_days',
      dimensions: ['placement', 'region', 'dma'],
    });
  });

  it('encodes the project and sends no window when none is named', async () => {
    proxyRequest.mockResolvedValueOnce({ window: 'last_30_days', buckets: [], bucket_count: 0 });

    await new CampaignOptimizeService().getPlatformAudience(req, 'a b/c', 'meta-ads');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b%2Fc/meta-ads/audience', 'GET', undefined);
  });

  it('refuses an empty project and an unknown platform without calling the proxy', async () => {
    const service = new CampaignOptimizeService();
    await expect(service.getPlatformAudience(req, '', 'meta-ads')).rejects.toBeInstanceOf(ServiceValidationError);
    // @ts-expect-error -- a platform outside the table must not reach the proxy even if a caller bug passes one.
    await expect(service.getPlatformAudience(req, 'tlf', 'google-ads')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeService.getPlatformAudience failures', () => {
  async function failureFor(error: unknown): Promise<MicroserviceError> {
    proxyRequest.mockRejectedValueOnce(error);
    const caught = await new CampaignOptimizeService().getPlatformAudience(req, 'tlf', 'linkedin-ads').catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MicroserviceError);
    return caught as MicroserviceError;
  }

  it.each([
    [404, 'no linkedin ads connection configured for this project', CAMPAIGN_AUDIENCE_NO_CONNECTION_CODE, CAMPAIGN_AUDIENCE_NO_CONNECTION_MESSAGE],
    [
      409,
      'the campaign was created under ad account 123 but the connection is bound to 456',
      CAMPAIGN_AUDIENCE_CONFLICT_CODE,
      CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE,
    ],
    [503, 'linkedin answered 429: rate limited (retry-after 30)', CAMPAIGN_AUDIENCE_UNAVAILABLE_CODE, CAMPAIGN_AUDIENCE_UNAVAILABLE_MESSAGE],
    [400, 'keyword and audience insights are not supported for this platform', CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE, CAMPAIGN_AUDIENCE_NOT_ENABLED_MESSAGE],
  ])('maps an answered %i to its own code and a fixed message, never the upstream sentence', async (status, upstreamText, code, message) => {
    const error = await failureFor(upstreamError(status, upstreamText));

    expect(error.statusCode).toBe(status);
    const body = error.toResponse();
    expect(body).toMatchObject({ code, error: message });
    expect(JSON.stringify(body)).not.toContain(upstreamText);
  });

  it("maps Reddit's 409 for mixed provenance (a foreign campaign and one recording no account) to the generic conflict message, which names both causes", async () => {
    proxyRequest.mockRejectedValueOnce(
      upstreamError(
        409,
        'campaign t2_abc was created under another ad account, and campaign t2_def does not record which ad account it was created under: reconnect the right account, or re-dispatch the campaign'
      )
    );
    const error = (await new CampaignOptimizeService().getPlatformAudience(req, 'tlf', 'reddit-ads').catch((e: unknown) => e)) as MicroserviceError;

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/reddit-ads/audience', 'GET', undefined);
    expect(error.toResponse()).toMatchObject({ code: CAMPAIGN_AUDIENCE_CONFLICT_CODE, error: CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE });
    expect(CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE).toContain('another ad account');
    expect(CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE).toContain("doesn't record its account");
    expect(JSON.stringify(error.toResponse())).not.toContain('t2_abc');
  });

  it.each([
    ['an answered 500', upstreamError(500, 'pq: connection refused at 10.0.0.1')],
    ['an unanswered gateway 503', gatewayError(503)],
    ['a transport failure', transportError()],
  ])('gives %s the generic message and keeps its status', async (_label, raw) => {
    const error = await failureFor(raw);

    expect(error.statusCode).toBe(raw.statusCode);
    expect(error.toResponse()['error']).toBe(CAMPAIGN_AUDIENCE_FAILED_MESSAGE);
    expect(error.toResponse()['code']).not.toBe(CAMPAIGN_AUDIENCE_UNAVAILABLE_CODE);
  });

  it('logs the upstream 400 sentence at DEBUG, bounded, while answering NOT_ENABLED', async () => {
    const upstreamText = `connection inactive ${'x'.repeat(500)}`;
    await failureFor(upstreamError(400, upstreamText));

    const call = logger.debug.mock.calls.find((args: unknown[]) => String(args[2]).includes('400')) as unknown[] | undefined;
    expect(call).toBeDefined();
    const fields = call?.[3] as { platform: string; upstream_message: string };
    expect(fields.platform).toBe('linkedin-ads');
    expect(fields.upstream_message.startsWith('connection inactive')).toBe(true);
    expect(fields.upstream_message).toHaveLength(CAMPAIGN_AUDIENCE_LOGGED_UPSTREAM_MESSAGE_MAX_LENGTH);
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it.each([
    ['the LinkedIn campaign cap', 'linkedin-ads', 'this project has 11 linkedin campaigns; the audience read covers at most 10'],
    ['a malformed stored Reddit id', 'reddit-ads', 'campaign c-9 stores an invalid reddit campaign id'],
    ['an unrecorded account', 'reddit-ads', 'campaign t2_def does not record which ad account it was created under; re-dispatch it'],
  ] as const)('answers %s (409, no reason) with the GENERIC conflict, logging the upstream sentence at DEBUG', async (_label, platform, upstreamText) => {
    proxyRequest.mockRejectedValueOnce(upstreamError(409, upstreamText));
    const error = (await new CampaignOptimizeService().getPlatformAudience(req, 'tlf', platform).catch((e: unknown) => e)) as MicroserviceError;

    expect(error.toResponse()).toMatchObject({ code: CAMPAIGN_AUDIENCE_CONFLICT_CODE, error: CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE });
    expect(JSON.stringify(error.toResponse())).not.toContain(upstreamText);
    const call = logger.debug.mock.calls.find((args: unknown[]) => String(args[2]).includes('409')) as unknown[] | undefined;
    expect(call?.[3]).toMatchObject({ status: 409, platform, upstream_message: upstreamText });
  });

  it('does not log an upstream sentence for a 400 nobody answered, or for another status', async () => {
    await failureFor(gatewayError(400));
    await failureFor(upstreamError(404, 'no linkedin ads connection'));

    expect(logger.debug.mock.calls.some((args: unknown[]) => String(args[2]).includes('answering a fixed message'))).toBe(false);
  });

  it('passes a non-microservice error through untouched', async () => {
    const raw = new Error('boom');
    proxyRequest.mockRejectedValueOnce(raw);
    await expect(new CampaignOptimizeService().getPlatformAudience(req, 'tlf', 'meta-ads')).rejects.toBe(raw);
  });
});

describe('CampaignOptimizeService.resolvePlatformCampaign', () => {
  it('GETs the platform campaign-ref with the id as a QUERY parameter', async () => {
    proxyRequest.mockResolvedValueOnce({ platform_campaign_id: '120210000000000001', matches: [], match_count: 0 });

    await new CampaignOptimizeService().resolvePlatformCampaign(req, 'tlf', 'meta-ads', '120210000000000001');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/meta-ads/campaign-ref', 'GET', {
      platform_campaign_id: '120210000000000001',
    });
  });

  it.each([
    ['meta-ads', '0123'],
    ['twitter-ads', 'abc_1'],
    ['reddit-ads', 'a-b'],
    ['linkedin-ads', 'urn:li:1'],
  ] as const)('refuses a %s id outside the platform id rule (%s) without calling the proxy', async (platform, id) => {
    await expect(new CampaignOptimizeService().resolvePlatformCampaign(req, 'tlf', platform, id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeService.resolvePlatformCampaign LinkedIn int64 range', () => {
  it('accepts the int64 maximum', async () => {
    proxyRequest.mockResolvedValueOnce({ platform_campaign_id: '9223372036854775807', matches: [], match_count: 0 });

    await new CampaignOptimizeService().resolvePlatformCampaign(req, 'tlf', 'linkedin-ads', '9223372036854775807');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/linkedin-ads/campaign-ref', 'GET', {
      platform_campaign_id: '9223372036854775807',
    });
  });

  it.each(['9223372036854775808', '9999999999999999999'])('refuses %s, past int64, without calling the proxy', async (id) => {
    await expect(new CampaignOptimizeService().resolvePlatformCampaign(req, 'tlf', 'linkedin-ads', id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeService.getRedditAdsKeywords', () => {
  it('GETs the Reddit keyword read with the window as a QUERY parameter', async () => {
    proxyRequest.mockResolvedValueOnce({ window: 'last_7_days', rows: [] });

    await new CampaignOptimizeService().getRedditAdsKeywords(req, 'cncf', 'last_7_days');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/reddit-ads/keywords', 'GET', { window: 'last_7_days' });
  });

  it('refuses an empty project', async () => {
    await expect(new CampaignOptimizeService().getRedditAdsKeywords(req, '')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeService per-campaign reads', () => {
  it('GETs the settings readback under the encoded campaign path', async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', fields: [] });

    await new CampaignOptimizeService().getCampaignSettings(req, { projectSlug: 'a/b', briefId: 'c d', campaignId: 'e?f' });

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%2Fb/briefs/c%20d/campaigns/e%3Ff/settings', 'GET');
  });

  it("passes the caller's disconnect signal to the upstream settings read", async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', fields: [] });
    const signal = new AbortController().signal;

    await new CampaignOptimizeService().getCampaignSettings(req, ref, signal);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', expect.stringMatching(/\/settings$/), 'GET', undefined, undefined, undefined, {
      signal,
    });
  });

  it('GETs the Meta ad sets with the window as a QUERY parameter', async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', ad_sets: [], ad_set_count: 0 });

    await new CampaignOptimizeService().listMetaAdSets(req, ref, 'last_7_days');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets', 'GET', {
      window: 'last_7_days',
    });
  });

  it('GETs the Meta preview of one ad with the placement as a QUERY parameter (#7966)', async () => {
    await new CampaignOptimizeService().getMetaAdPreview(req, { ...ref, adSetId: '888', adId: '999' }, 'facebook_reels');

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets/888/ads/999/preview',
      'GET',
      { format: 'facebook_reels' }
    );
  });

  it('GETs the daily performance of one campaign, over the range asked for or none of its own (#7965, #7969)', async () => {
    const path = '/projects/tlf/briefs/b-1/campaigns/c-1/daily-performance';
    await new CampaignOptimizeService().getDailyPerformance(req, ref, null);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET', undefined);

    await new CampaignOptimizeService().getDailyPerformance(req, ref, { startDate: '2026-11-01', endDate: '2026-11-30' });
    expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET', { start_date: '2026-11-01', end_date: '2026-11-30' });
  });

  it("GETs one ad set's Meta ads under the encoded ad-set path, with the window as a QUERY parameter", async () => {
    const data = { ad_set_id: '888', ads: [], ad_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(data);

    const result = await new CampaignOptimizeService().listMetaAds(req, { ...ref, adSetId: '888' }, 'this_month');

    expect(result).toBe(data);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets/888/ads', 'GET', {
      window: 'this_month',
    });
  });

  it('GETs the Meta ads with no query when no window is given, and lets a failure through', async () => {
    const failure = upstreamError(409, 'The ad set does not belong to this campaign.');
    proxyRequest.mockRejectedValueOnce(failure);

    await expect(new CampaignOptimizeService().listMetaAds(req, { ...ref, adSetId: '888' })).rejects.toBe(failure);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets/888/ads', 'GET', undefined);
  });

  it('GETs the keyword targeting', async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', platform: 'reddit-ads', targeting_entity_id: 't', keywords: [] });

    await new CampaignOptimizeService().getKeywordTargeting(req, ref);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/campaigns/c-1/keyword-targeting', 'GET');
  });
});

describe('CampaignOptimizeService.updateMetaAdSetStatus', () => {
  const args = { ...ref, adSetId: '120210000000000888', status: 'PAUSED' as const, etag: '"3"' };

  async function failureFor(error: unknown): Promise<MicroserviceError> {
    proxyRequestWithResponse.mockRejectedValueOnce(error);
    const caught = await new CampaignOptimizeService().updateMetaAdSetStatus(req, args).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MicroserviceError);
    return caught as MicroserviceError;
  }

  it('POSTs the status as the BODY with the etag as If-Match', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', outcome: 'APPLIED' }, { etag: '"3"' }));

    await new CampaignOptimizeService().updateMetaAdSetStatus(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets/120210000000000888/status');
    expect(call[3]).toBe('POST');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ status: 'PAUSED' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
  });

  it('returns the ETag header as the result etag, over any body value', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', outcome: 'ALREADY_IN_STATE', etag: 'body' }, { etag: '"3"' }));

    const result = await new CampaignOptimizeService().updateMetaAdSetStatus(req, args);

    expect(result.etag).toBe('"3"');
    expect(result.outcome).toBe('ALREADY_IN_STATE');
  });

  it('maps an answered 412 to PRECONDITION_FAILED with a fixed message', async () => {
    const error = await failureFor(upstreamError(412, 'etag mismatch'));
    expect(error.statusCode).toBe(412);
    expect(error.toResponse()).toMatchObject({ code: CAMPAIGN_ETAG_STALE_CODE, error: CAMPAIGN_ETAG_STALE_MESSAGE });
  });

  it('maps an answered 428 to PRECONDITION_REQUIRED with a fixed message', async () => {
    const error = await failureFor(upstreamError(428, 'If-Match header required'));
    expect(error.statusCode).toBe(428);
    expect(error.toResponse()).toMatchObject({ code: CAMPAIGN_ETAG_REQUIRED_CODE, error: CAMPAIGN_ETAG_REQUIRED_MESSAGE });
  });

  it.each([412, 428])('reports an UNANSWERED %i (a gateway page, no campaign-service envelope) as UNCONFIRMED, not as a no-op', async (status) => {
    const error = await failureFor(gatewayError(status));
    expect(error.statusCode).toBe(status);
    expect(error.toResponse()).toMatchObject({ code: META_AD_SET_STATUS_UNCONFIRMED_CODE, error: META_AD_SET_STATUS_OUTCOME_UNCONFIRMED });
  });

  it('passes a 409 through with campaign-service’s own sentence', async () => {
    const message =
      "the ad set's status was changed on Meta, but this campaign was modified or deleted by another request meanwhile; read the ad sets before retrying";
    const error = await failureFor(upstreamError(409, message));
    expect(error.statusCode).toBe(409);
    expect(error.toResponse()['error']).toBe(message);
  });

  it.each([
    'the ad set status change is unconfirmed — it may or may not have been applied on Meta; read the ad sets before retrying',
    "the ad set's status was changed on Meta, but verifying the campaign row failed; read the ad sets before retrying",
  ])('surfaces an answered UNCONFIRMED-class 503 as its own code: %s', async (message) => {
    const error = await failureFor(upstreamError(503, message));
    expect(error.statusCode).toBe(503);
    expect(error.toResponse()).toMatchObject({ code: META_AD_SET_STATUS_UNCONFIRMED_CODE, error: META_AD_SET_STATUS_OUTCOME_UNCONFIRMED });
  });

  it.each([
    'the ad set WAS paused on Meta, but whether that was recorded on the campaign could not be confirmed: read the ad sets (deliberately_paused); if it is not shown, a campaign resume would re-activate it; pause it here again',
    "the ad set is already paused on Meta (nothing was sent), but this request lost the campaign's write lock while recording that, so whether the deliberate-pause record is on the campaign could not be confirmed: read the ad sets (deliberately_paused) before retrying; if it is not shown, pause it here again",
  ])('surfaces an answered 503 whose pause RECORD could not be confirmed as its own code: %s', async (message) => {
    const error = await failureFor(upstreamError(503, message));
    expect(error.statusCode).toBe(503);
    expect(error.toResponse()).toMatchObject({ code: META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE, error: META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED });
  });

  it('does not read a record-unconfirmed sentence off an UNANSWERED 503', async () => {
    const raw = new MicroserviceError('could not be confirmed', 503, 'SERVICE_UNAVAILABLE', { errorBody: { message: 'could not be confirmed' } });
    const error = await failureFor(raw);
    expect(error.toResponse()['code']).toBe(META_AD_SET_STATUS_UNCONFIRMED_CODE);
  });

  it('keeps a DEFINITE answered 503 as SERVICE_UNAVAILABLE-class with its own sentence', async () => {
    const message = "the ad set's status could not be changed; nothing was changed on Meta";
    const upstream = upstreamError(503, message);
    const error = await failureFor(upstream);
    expect(error).toBe(upstream);
    expect(error.toResponse()['error']).toBe(message);
  });

  it.each([
    ['a transport failure', transportError()],
    ['a gateway 502 with no campaign-service envelope', gatewayError(502)],
    ['a timeout', new MicroserviceError('timed out', 504, 'TIMEOUT')],
  ])('reports %s as UNCONFIRMED, keeping its status', async (_label, raw) => {
    const error = await failureFor(raw);
    expect(error.statusCode).toBe(raw.statusCode);
    expect(error.toResponse()).toMatchObject({ code: META_AD_SET_STATUS_UNCONFIRMED_CODE, error: META_AD_SET_STATUS_OUTCOME_UNCONFIRMED });
  });

  it('passes an unanswered 4xx (never dispatched) through', async () => {
    const raw = new MicroserviceError('Forbidden', 403, 'FORBIDDEN');
    expect(await failureFor(raw)).toBe(raw);
  });
});

describe('CampaignOptimizeService.updateMetaAdStatus', () => {
  const args = { ...ref, adSetId: '120210000000000888', adId: '120210000000000999', status: 'PAUSED' as const, etag: '"3"' };

  async function failureFor(error: unknown): Promise<MicroserviceError> {
    proxyRequestWithResponse.mockRejectedValueOnce(error);
    const caught = await new CampaignOptimizeService().updateMetaAdStatus(req, args).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MicroserviceError);
    return caught as MicroserviceError;
  }

  it("POSTs to the ad's own path with the etag as If-Match, and returns the ETag header", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', ad_id: '120210000000000999', outcome: 'APPLIED' }, { etag: '"4"' }));

    const result = await new CampaignOptimizeService().updateMetaAdStatus(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/meta-ad-sets/120210000000000888/ads/120210000000000999/status');
    expect(call[5]).toEqual({ status: 'PAUSED' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it("classifies with the ad's own codes: unanswered is UNCONFIRMED, a record-only 503 is PAUSE_RECORD_UNCONFIRMED", async () => {
    expect((await failureFor(gatewayError(502))).toResponse()).toMatchObject({
      code: META_AD_STATUS_UNCONFIRMED_CODE,
      error: META_AD_STATUS_OUTCOME_UNCONFIRMED,
    });
    const record = await failureFor(upstreamError(503, 'the ad WAS paused on Meta, but whether that was recorded on the campaign could not be confirmed'));
    expect(record.toResponse()).toMatchObject({ code: META_AD_PAUSE_RECORD_UNCONFIRMED_CODE, error: META_AD_PAUSE_RECORD_OUTCOME_UNCONFIRMED });
  });
});

describe('CampaignOptimizeService.addMetaAd (#7959)', () => {
  const args = { ...ref, etag: '"3"', ad: { primaryText: 'Join us', headline: 'Open source summit', activate: false } };

  it('POSTs the ad once with the etag as If-Match and time for the upload, and returns the ETag header', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ ad_id: '12', status: 'PAUSED' }, { etag: '"4"' }));

    const result = await new CampaignOptimizeService().addMetaAd(req, args);

    expect(proxyRequestWithResponse.mock.calls).toEqual([
      [
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        '/projects/tlf/briefs/b-1/campaigns/c-1/meta-ads',
        'POST',
        undefined,
        { primary_text: 'Join us', headline: 'Open source summit', activate: false },
        { 'If-Match': '"3"' },
        { timeoutMs: META_AD_ADD_TIMEOUT_MS },
      ],
    ]);
    expect(result.etag).toBe('"4"');
  });

  it.each<[string, MicroserviceError, number, string]>([
    [
      'an ad left paused',
      upstreamError(503, 'the new ad 12 (creative 13) was added but is still PAUSED: activating it failed'),
      503,
      META_AD_ADD_INCOMPLETE_CODE,
    ],
    [
      'a row changed after the add',
      upstreamError(409, 'the new ad 12 WAS added on Meta (paused), but this campaign was modified'),
      409,
      META_AD_ADD_INCOMPLETE_CODE,
    ],
    ['an unsure add', upstreamError(503, 'the creative 13 was created, but whether its ad was created is UNCONFIRMED'), 503, META_AD_ADD_UNCONFIRMED_CODE],
    ['no answer', transportError(), 503, META_AD_ADD_UNCONFIRMED_CODE],
    ['a 409 whose body was cut off', new MicroserviceError('Conflict', 409, 'CONFLICT', { transportFailure: true }), 409, META_AD_ADD_UNCONFIRMED_CODE],
    ['an unsure creative with no ad', upstreamError(503, "whether the new ad's creative was created is UNCONFIRMED: no ad was created"), 503, 'UPSTREAM'],
    ['an unsure upload with no ad', upstreamError(503, 'so no creative or ad was created; whether its upload arrived is UNCONFIRMED'), 503, 'UPSTREAM'],
    ['a stale row', upstreamError(412, 'the supplied ETag does not match the current version'), 412, CAMPAIGN_ETAG_STALE_CODE],
    ['a definite failure', upstreamError(503, "the new ad's creative was not created, so no ad was created"), 503, 'UPSTREAM'],
  ])('reports %s', async (_label, error, status, code) => {
    proxyRequestWithResponse.mockRejectedValueOnce(error);

    await expect(new CampaignOptimizeService().addMetaAd(req, args)).rejects.toMatchObject({ statusCode: status, code });
  });

  it.each([null, {}, { ad_id: '' }])('reports a success that does not name the new ad (%j) as unconfirmed', async (data) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(data));

    await expect(new CampaignOptimizeService().addMetaAd(req, args)).rejects.toMatchObject({ statusCode: 502, code: META_AD_ADD_UNCONFIRMED_CODE });
  });
});

describe('CampaignOptimizeService Reddit entity status (#7524)', () => {
  const args = { ...ref, kind: 'ad' as const, entityId: 'a_1', status: 'PAUSED' as const, etag: '"3"' };

  it('reads the list and carries its ETag header as the etag', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', entities: [], entity_count: 0, truncated: false }, { etag: '"3"' }));

    const result = await new CampaignOptimizeService().listRedditEntities(req, ref);

    expect(proxyRequestWithResponse.mock.calls[0][2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/reddit-entities');
    expect(result.etag).toBe('"3"');
  });

  it.each([
    [
      'the flag-off 400',
      upstreamError(400, 'listing a Reddit campaign\'s ad groups and ads is disabled on this deployment (REDDIT_ENTITY_STATUS_ENABLED is not "true")'),
      REDDIT_ENTITIES_READ_FAILURES.disabled,
    ],
    ['a non-Reddit 400', upstreamError(400, 'ad groups and ads are listed for Reddit campaigns only'), REDDIT_ENTITIES_READ_FAILURES.refused],
    ['a 404', upstreamError(404, 'this project has no connection'), REDDIT_ENTITIES_READ_FAILURES.notFound],
    ['a 409', upstreamError(409, 'campaign is not fully provisioned'), REDDIT_ENTITIES_READ_FAILURES.conflict],
    ['a gateway page', gatewayError(502), { code: 'BAD_GATEWAY', message: REDDIT_ENTITIES_READ_FAILURES.failed.message }],
  ])("answers a failed list read (%s) in fixed words, never campaign-service's", async (_label, raw, expected) => {
    proxyRequestWithResponse.mockRejectedValueOnce(raw);
    const caught = (await new CampaignOptimizeService().listRedditEntities(req, ref).catch((e: unknown) => e)) as MicroserviceError;
    expect(caught.toResponse()).toMatchObject({ code: expected.code, error: expected.message });
    expect(caught.toResponse()['error']).not.toContain('REDDIT_ENTITY_STATUS_ENABLED');
  });

  it("POSTs to the kind's own path with the etag as If-Match, and returns the ETag header", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', entity_id: 'a_1', outcome: 'APPLIED' }, { etag: '"4"' }));

    const result = await new CampaignOptimizeService().updateRedditEntityStatus(req, { ...args, kind: 'ad_group' });

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/reddit-ad-groups/a_1/status');
    expect(call[5]).toEqual({ status: 'PAUSED' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it.each([
    ['a gateway page', gatewayError(502), REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE],
    [
      'an unconfirmed 503',
      upstreamError(503, 'the ad status change is unconfirmed — it may or may not have been applied on Reddit'),
      REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE,
    ],
    [
      'a record-only 503',
      upstreamError(503, 'the ad WAS paused on Reddit, but whether that was recorded on the campaign could not be confirmed'),
      REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
    ],
    ['a stale etag', upstreamError(412, 'etag mismatch'), CAMPAIGN_ETAG_STALE_CODE],
    ['a definite 503', upstreamError(503, "the ad's status could not be changed; nothing was changed on Reddit"), 'UPSTREAM'],
    ['a 409 refusal', upstreamError(409, 'the ad is archived or deleted on Reddit, so its status cannot be changed — nothing was changed'), 'UPSTREAM'],
  ])('classifies %s', async (_label, raw, code) => {
    proxyRequestWithResponse.mockRejectedValueOnce(raw);
    const caught = (await new CampaignOptimizeService().updateRedditEntityStatus(req, args).catch((e: unknown) => e)) as MicroserviceError;
    expect(caught.toResponse()['code']).toBe(code);
  });
});

describe('CampaignOptimizeService.changeRedditAdCreative', () => {
  const args = {
    projectSlug: 'tlf',
    briefId: 'b-1',
    campaignId: 'c-1',
    adId: 'a_1',
    etag: '"3"',
    change: { headline: 'Hi', callToAction: 'Sign Up', imageAssetId: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' },
  };

  it("POSTs campaign-service's snake_case body to the ad's creative path with the etag as If-Match, and returns the ETag header", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ campaign_id: 'c-1', ad_id: 'a_1', post_id: 't3_n', click_url_changed: false }, { etag: '"4"' })
    );

    const result = await new CampaignOptimizeService().changeRedditAdCreative(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/reddit-ads/a_1/creative');
    expect(call[3]).toBe('POST');
    expect(call[5]).toEqual({ headline: 'Hi', call_to_action: 'Sign Up', image_asset_id: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it.each([
    ['an empty', ''],
    ['a JSON-null', null],
  ])('returns %s 200 without throwing, which the panel reads as unconfirmed', async (_label, data) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(data as unknown as CampaignServiceRedditAdCreativeChange));

    const result = await new CampaignOptimizeService().changeRedditAdCreative(req, args);

    expect(result.etag).toBeUndefined();
    expect(redditAdCreativeSuccessOutcome({ id: 'a_1', name: 'Ad' }, result).state).toBe('unconfirmed');
  });

  it.each([
    ['a gateway page', gatewayError(502), REDDIT_AD_CREATIVE_UNCONFIRMED_CODE],
    [
      'an unconfirmed PATCH',
      upstreamError(503, 'the new promoted post t3_n was created, but whether the ad now shows it is UNCONFIRMED'),
      REDDIT_AD_CREATIVE_UNCONFIRMED_CODE,
    ],
    ['an unconfirmed post', upstreamError(503, 'creating the new promoted post is UNCONFIRMED — a post may exist'), REDDIT_AD_CREATIVE_UNCONFIRMED_CODE],
    ['a stale etag', upstreamError(412, 'etag mismatch'), CAMPAIGN_ETAG_STALE_CODE],
    ['a refused PATCH', upstreamError(503, 'the new promoted post t3_n was created, but Reddit refused to point the ad at it'), 'UPSTREAM'],
    [
      'a changed-but-unrecorded 503',
      upstreamError(503, "the ad's creative WAS changed on Reddit (it now shows post t3_n), but the record could not be updated"),
      'UPSTREAM',
    ],
    ['an invalid creative', upstreamError(400, 'the headline is too long — nothing was changed'), 'UPSTREAM'],
    ['a forbidden write', upstreamError(403, 'not allowed to change this campaign'), 'UPSTREAM'],
  ])('classifies %s', async (_label, raw, code) => {
    proxyRequestWithResponse.mockRejectedValueOnce(raw);
    const caught = (await new CampaignOptimizeService().changeRedditAdCreative(req, args).catch((e: unknown) => e)) as MicroserviceError;
    expect(caught.toResponse()['code']).toBe(code);
  });
});

describe('CampaignOptimizeService.adoptCampaign', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', platform: 'meta-ads' as const, platformCampaignId: '120210000000000555' };

  it('POSTs the platform and id as the BODY and returns the row with the ETag header', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-9', platform: 'meta-ads', version: 1 }, { etag: '"1"' }));

    const result = await new CampaignOptimizeService().adoptCampaign(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/adopt');
    expect(call[3]).toBe('POST');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ platform: 'meta-ads', platform_campaign_id: '120210000000000555' });
    expect(call[6]).toBeUndefined();
    expect(result.etag).toBe('"1"');
  });

  it('passes an answered refusal through and reports an unanswered failure as unconfirmed', async () => {
    const conflict = upstreamError(409, 'the brief already has a live campaign on that platform');
    proxyRequestWithResponse.mockRejectedValueOnce(conflict);
    await expect(new CampaignOptimizeService().adoptCampaign(req, args)).rejects.toBe(conflict);

    proxyRequestWithResponse.mockRejectedValueOnce(transportError());
    const caught = (await new CampaignOptimizeService().adoptCampaign(req, args).catch((e: unknown) => e)) as MicroserviceError;
    expect(caught.toResponse()['error']).toBe(CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED);
  });
});

describe('CampaignOptimizeService.removeKeywordTargeting', () => {
  const reddit = { ...ref, keywords: [{ keyword: 'kubernetes' }, { keyword: ' Cloud ' }], revision: 'sha256:abc' };

  it('POSTs Reddit keywords verbatim with the revision as the BODY', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { keyword: 'kubernetes', outcome: 'APPLIED' },
        { keyword: ' Cloud ', outcome: 'APPLIED' },
      ],
      applied_count: 2,
    });

    await new CampaignOptimizeService().removeKeywordTargeting(req, reddit);

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/keyword-targeting/removals',
      'POST',
      undefined,
      {
        keywords: [{ keyword: 'kubernetes' }, { keyword: ' Cloud ' }],
        revision: 'sha256:abc',
      }
    );
  });

  it('maps X criterion ids to criterion_id and sends no revision', async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', results: [{ criterion_id: '2kzxf', outcome: 'APPLIED' }], applied_count: 1 });

    await new CampaignOptimizeService().removeKeywordTargeting(req, { ...ref, keywords: [{ criterionId: '2kzxf' }] });

    expect(proxyRequest.mock.calls[0][5]).toEqual({ keywords: [{ criterion_id: '2kzxf' }] });
  });

  it('accepts a result that also carries the other platform’s field, comparing only the field the request used', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [{ criterion_id: '2kzxf', keyword: 'kubernetes', outcome: 'APPLIED' }],
      applied_count: 1,
    });

    const result = await new CampaignOptimizeService().removeKeywordTargeting(req, { ...ref, keywords: [{ criterionId: '2kzxf' }] });

    expect(result.applied_count).toBe(1);
  });

  it('refuses X results whose criterion ids come back in a different order', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { criterion_id: 'b2', outcome: 'APPLIED' },
        { criterion_id: 'a1', outcome: 'FAILED' },
      ],
      applied_count: 1,
    });

    const caught = (await new CampaignOptimizeService()
      .removeKeywordTargeting(req, { ...ref, keywords: [{ criterionId: 'a1' }, { criterionId: 'b2' }] })
      .catch((e: unknown) => e)) as MicroserviceError;

    expect(caught.statusCode).toBe(502);
    expect(caught.toResponse()['code']).toBe(KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE);
  });

  it.each([
    [
      'another campaign',
      {
        campaign_id: 'c-2',
        results: [
          { keyword: 'kubernetes', outcome: 'APPLIED' },
          { keyword: ' Cloud ', outcome: 'APPLIED' },
        ],
        applied_count: 2,
      },
    ],
    ['a short result set', { campaign_id: 'c-1', results: [{ keyword: 'kubernetes', outcome: 'APPLIED' }], applied_count: 1 }],
    [
      'a reordered result set',
      {
        campaign_id: 'c-1',
        results: [
          { keyword: ' Cloud ', outcome: 'APPLIED' },
          { keyword: 'kubernetes', outcome: 'APPLIED' },
        ],
        applied_count: 2,
      },
    ],
    [
      'a substituted keyword',
      {
        campaign_id: 'c-1',
        results: [
          { keyword: 'kubernetes', outcome: 'APPLIED' },
          { keyword: 'cloud', outcome: 'APPLIED' },
        ],
        applied_count: 2,
      },
    ],
    ['an entry naming nothing', { campaign_id: 'c-1', results: [{ keyword: 'kubernetes', outcome: 'APPLIED' }, { outcome: 'APPLIED' }], applied_count: 2 }],
    ['no results array', { campaign_id: 'c-1', applied_count: 0 }],
  ])('refuses a 2xx naming %s as unconfirmed', async (_label, body) => {
    proxyRequest.mockResolvedValueOnce(body);

    const caught = (await new CampaignOptimizeService().removeKeywordTargeting(req, reddit).catch((e: unknown) => e)) as MicroserviceError;

    expect(caught).toBeInstanceOf(MicroserviceError);
    expect(caught.statusCode).toBe(502);
    expect(caught.toResponse()).toMatchObject({ code: KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE, error: KEYWORD_TARGETING_REMOVAL_OUTCOME_UNCONFIRMED });
  });

  it('surfaces an answered unconfirmed 503 as its own code, and keeps a definite one', async () => {
    proxyRequest.mockRejectedValueOnce(
      upstreamError(
        503,
        'the keyword removals are unconfirmed — they may or may not have been applied on the ad platform; read the keyword targeting again before retrying'
      )
    );
    const unconfirmed = (await new CampaignOptimizeService().removeKeywordTargeting(req, reddit).catch((e: unknown) => e)) as MicroserviceError;
    expect(unconfirmed.toResponse()['code']).toBe(KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE);

    const definite = upstreamError(503, 'the keywords could not be removed');
    proxyRequest.mockRejectedValueOnce(definite);
    await expect(new CampaignOptimizeService().removeKeywordTargeting(req, reddit)).rejects.toBe(definite);
  });
});

describe('CampaignOptimizeService.addRedditKeywordTargeting', () => {
  const add = { ...ref, keywords: ['kubernetes', 'service mesh'] };

  beforeEach(() => {
    proxyRequestWithResponse.mockResolvedValue(apiResponse({ id: 'c-1', platform: 'reddit-ads' }));
  });

  it('refuses a campaign on another platform before the write', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'twitter-ads' }));

    await expect(new CampaignOptimizeService().addRedditKeywordTargeting(req, add)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('posts the keywords and returns a positional answer', async () => {
    const answer = {
      campaign_id: 'c-1',
      results: [
        { keyword: 'kubernetes', outcome: 'APPLIED' },
        { keyword: 'service mesh', outcome: 'ALREADY_PRESENT' },
      ],
      applied_count: 2,
    };
    proxyRequest.mockResolvedValueOnce(answer);

    await expect(new CampaignOptimizeService().addRedditKeywordTargeting(req, add)).resolves.toEqual(answer);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/keyword-targeting/additions',
      'POST',
      undefined,
      {
        keywords: ['kubernetes', 'service mesh'],
      }
    );
  });

  it('refuses an answer it cannot read positionally, and a failure nobody answered, as unconfirmed', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { keyword: 'service mesh', outcome: 'APPLIED' },
        { keyword: 'kubernetes', outcome: 'APPLIED' },
      ],
      applied_count: 2,
    });
    const mismatched = (await new CampaignOptimizeService().addRedditKeywordTargeting(req, add).catch((e: unknown) => e)) as MicroserviceError;
    expect(mismatched.statusCode).toBe(502);
    expect(mismatched.toResponse()).toMatchObject({ code: REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE, error: REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED });

    proxyRequest.mockRejectedValueOnce(transportError());
    const unanswered = (await new CampaignOptimizeService().addRedditKeywordTargeting(req, add).catch((e: unknown) => e)) as MicroserviceError;
    expect(unanswered.toResponse()['code']).toBe(REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE);
  });

  it("gives campaign-service's known 409s their own code and keeps any other", async () => {
    proxyRequest.mockRejectedValueOnce(
      upstreamError(409, 'this campaign has no keyword-targeted ad group, so keywords cannot be added to it; nothing was changed')
    );
    const known = (await new CampaignOptimizeService().addRedditKeywordTargeting(req, add).catch((e: unknown) => e)) as MicroserviceError;
    expect(known.statusCode).toBe(409);
    expect(known.toResponse()['code']).toBe('REDDIT_KEYWORD_ADD_NO_KEYWORD_AD_GROUP');

    const other = upstreamError(409, 'another change to this ad group is still in progress');
    proxyRequest.mockRejectedValueOnce(other);
    await expect(new CampaignOptimizeService().addRedditKeywordTargeting(req, add)).rejects.toBe(other);
  });
});

describe('CampaignOptimizeService.addGoogleKeywords', () => {
  const add = {
    ...ref,
    adGroupId: '77',
    entries: [
      { text: 'kubecon', matchType: 'Exact' as const, cpcBid: 2.5 },
      { text: 'cloud native', matchType: 'Phrase' as const, cpcBid: null },
    ],
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockResolvedValue(apiResponse({ id: 'c-1', platform: 'google-ads' }));
  });

  it('refuses a campaign on another platform before the write', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'reddit-ads' }));

    await expect(new CampaignOptimizeService().addGoogleKeywords(req, add)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('posts keyword_entries and the ad group, and returns a positional answer', async () => {
    const answer = {
      campaign_id: 'c-1',
      ad_group_id: '77',
      results: [
        { keyword: 'kubecon', match_type: 'Exact', outcome: 'APPLIED', criterion_id: '1' },
        { keyword: 'cloud native', match_type: 'Phrase', outcome: 'FAILED', error_code: 'PAUSED' },
      ],
      applied_count: 1,
    };
    proxyRequest.mockResolvedValueOnce(answer);

    await expect(new CampaignOptimizeService().addGoogleKeywords(req, add)).resolves.toEqual(answer);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/keyword-targeting/additions',
      'POST',
      undefined,
      {
        keyword_entries: [
          { text: 'kubecon', match_type: 'Exact', cpc_bid: 2.5 },
          { text: 'cloud native', match_type: 'Phrase' },
        ],
        ad_group_id: '77',
      }
    );
  });

  it('refuses an unreadable answer as unconfirmed and words a known 409', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { keyword: 'kubecon', match_type: 'Phrase', outcome: 'APPLIED' },
        { keyword: 'cloud native', match_type: 'Phrase', outcome: 'APPLIED' },
      ],
      applied_count: 2,
    });
    const mismatched = (await new CampaignOptimizeService().addGoogleKeywords(req, add).catch((e: unknown) => e)) as MicroserviceError;
    expect(mismatched.toResponse()).toMatchObject({ code: GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE, error: GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED });

    proxyRequest.mockRejectedValueOnce(upstreamError(409, 'keywords can be added to a Google Ads Search campaign only; nothing was added'));
    const known = (await new CampaignOptimizeService().addGoogleKeywords(req, add).catch((e: unknown) => e)) as MicroserviceError;
    expect(known.toResponse()['code']).toBe('GOOGLE_KEYWORD_ADD_NOT_SEARCH');
  });
});

describe('CampaignOptimizeService Google negatives (G29)', () => {
  const list = 'customers/123/sharedSets/55';

  beforeEach(() => {
    proxyRequestWithResponse.mockResolvedValue(apiResponse({ id: 'c-1', platform: 'google-ads' }));
  });

  it('refuses a campaign on another platform before the write', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'reddit-ads' }));

    await expect(new CampaignOptimizeService().removeGoogleNegativeKeywords(req, { ...ref, criterionIds: ['11'] })).rejects.toBeInstanceOf(
      ServiceValidationError
    );
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('posts the criterion ids and the list changes, and returns positional answers', async () => {
    const removal = { campaign_id: 'c-1', results: [{ criterion_id: '11', outcome: 'APPLIED' }], removed_count: 1 };
    proxyRequest.mockResolvedValueOnce(removal);
    await expect(new CampaignOptimizeService().removeGoogleNegativeKeywords(req, { ...ref, criterionIds: ['11'] })).resolves.toEqual(removal);
    expect(proxyRequest).toHaveBeenLastCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/negative-keywords/removals',
      'POST',
      undefined,
      {
        criterion_ids: ['11'],
      }
    );

    const change = { campaign_id: 'c-1', results: [{ resource_name: list, action: 'detach', outcome: 'APPLIED' }], applied_count: 1 };
    proxyRequest.mockResolvedValueOnce(change);
    await expect(new CampaignOptimizeService().changeGoogleSharedNegativeLists(req, { ...ref, attach: [], detach: [list] })).resolves.toEqual(change);
    expect(proxyRequest).toHaveBeenLastCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/shared-negative-lists',
      'POST',
      undefined,
      {
        attach: [],
        detach: [list],
      }
    );
  });

  it('refuses an unreadable answer as unconfirmed, and words an unconfirmed 503', async () => {
    proxyRequest.mockResolvedValueOnce({ campaign_id: 'c-1', results: [{ criterion_id: '12', outcome: 'APPLIED' }], removed_count: 1 });
    const mismatched = (await new CampaignOptimizeService()
      .removeGoogleNegativeKeywords(req, { ...ref, criterionIds: ['11'] })
      .catch((e: unknown) => e)) as MicroserviceError;
    expect(mismatched.toResponse()).toMatchObject({ code: GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE, error: GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED });

    proxyRequest.mockRejectedValueOnce(upstreamError(503, 'the change is unconfirmed — it may or may not have been applied in Google Ads'));
    const unconfirmed = (await new CampaignOptimizeService()
      .changeGoogleSharedNegativeLists(req, { ...ref, attach: [list], detach: [] })
      .catch((e: unknown) => e)) as MicroserviceError;
    expect(unconfirmed.toResponse()['code']).toBe(GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE);
  });
});

describe('CampaignOptimizeService.getCampaign', () => {
  it('GETs the campaign row and takes the ETag from the header', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ id: 'c-1', platform: 'reddit-ads', status: 'active', version: 4, etag: '"3"' }, { etag: '"4"' })
    );

    const result = await new CampaignOptimizeService().getCampaign(req, ref);

    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/campaigns/c-1', 'GET');
    expect(result.etag).toBe('"4"');
  });

  it('falls back to the body ETag when the header is absent', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', etag: '"3"' }));

    expect((await new CampaignOptimizeService().getCampaign(req, ref)).etag).toBe('"3"');
  });

  // lfx-v2-campaign-service#366: `adopted` is `true` or absent; only a literal `true` is carried.
  it.each([
    [true, true],
    ['true', undefined],
    [false, undefined],
  ])('carries adopted %s as %s', async (sent, expected) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', etag: '"3"', adopted: sent }));

    const result = await new CampaignOptimizeService().getCampaign(req, ref);

    expect(result.adopted).toBe(expected);
    expect('adopted' in result).toBe(expected === true);
  });
});

describe('CampaignOptimizeService.listAdoptableBriefs', () => {
  const page = (data: unknown[]) => ({ resources: data.map((d) => ({ type: 'campaign_brief', id: 'x', data: d })) });

  it('reads campaign_brief and keeps approved paid briefs: absent and paid-marketing included, email excluded', async () => {
    proxyRequest.mockResolvedValueOnce(
      page([
        { id: 'b-1', event_slug: 'kubecon', program_type: 'events', delivery_type: 'paid-marketing', status: 'approved', platforms: ['linkedin-ads', 7] },
        { id: 'b-2', event_slug: 'legacy', status: 'approved' },
        { id: 'b-3', event_slug: 'draft', delivery_type: 'paid-marketing', status: 'draft' },
        { id: 'b-4', event_slug: 'mail', delivery_type: 'email', status: 'approved' },
        { event_slug: 'no-id', status: 'approved' },
      ])
    );

    const briefs = await new CampaignOptimizeService().listAdoptableBriefs(req, 'tlf');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { type: 'campaign_brief', parent: 'project:tlf' });
    // campaign-service's BriefDoc contract: an ABSENT delivery_type predates the widening and means
    // paid-marketing; email briefs always publish theirs.
    expect(briefs).toEqual([
      { id: 'b-1', eventSlug: 'kubecon', programType: 'events', platforms: ['linkedin-ads'] },
      { id: 'b-2', eventSlug: 'legacy', programType: '', platforms: [] },
    ]);
  });

  it('refuses an empty project without calling the Query Service', async () => {
    await expect(new CampaignOptimizeService().listAdoptableBriefs(req, '')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignOptimizeService.listEventBriefs', () => {
  it('reads every page of the index and returns the briefs planned from that event page', async () => {
    const doc = (eventSlug: string, eventPageUrl: string) => ({
      type: 'campaign_brief',
      id: eventSlug,
      data: { id: eventSlug, event_slug: eventSlug, status: 'approved', delivery_type: 'paid-marketing', stage: '', event_details: { eventPageUrl } },
    });
    proxyRequest
      .mockResolvedValueOnce({ resources: [doc('day-2027', 'https://events.example.org/con/day/')], page_token: 'p2' })
      .mockResolvedValueOnce({ resources: [doc('con-2027', 'https://events.example.org/con/'), doc('day-con-2027', 'https://events.example.org/con/day')] });

    const briefs = await new CampaignOptimizeService().listEventBriefs(req, 'tlf', 'https://events.example.org/con/day/', 'paid-marketing', '');

    expect(briefs.map((brief) => brief.eventSlug)).toEqual(['day-2027', 'day-con-2027']);
    expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      type: 'campaign_brief',
      parent: 'project:tlf',
      page_token: 'p2',
    });
  });
});

describe('CampaignOptimizeService.updateGoogleBidStrategy', () => {
  const change = { ...ref, strategy: 'target-cpa' as const, targetCpa: 25 };

  beforeEach(() => {
    proxyRequestWithResponse.mockResolvedValue(apiResponse({ id: 'c-1', platform: 'google-ads' }));
  });

  it('refuses a campaign on another platform before the write', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'reddit-ads' }));

    await expect(new CampaignOptimizeService().updateGoogleBidStrategy(req, change)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('patches the strategy with its target, and words an unconfirmed 503', async () => {
    const answer = { campaign_id: 'c-1', strategy: 'target-cpa', target_cpa: 25, portfolio: false, allowed_strategies: ['target-cpa'] };
    proxyRequest.mockResolvedValueOnce(answer);

    await expect(new CampaignOptimizeService().updateGoogleBidStrategy(req, change)).resolves.toEqual(answer);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/tlf/briefs/b-1/campaigns/c-1/google-bid-strategy',
      'PATCH',
      undefined,
      {
        strategy: 'target-cpa',
        target_cpa: 25,
      }
    );

    proxyRequest.mockRejectedValueOnce(upstreamError(503, 'the bid strategy change is unconfirmed; re-read the campaign before retrying'));
    const unconfirmed = (await new CampaignOptimizeService().updateGoogleBidStrategy(req, change).catch((e: unknown) => e)) as MicroserviceError;
    expect(unconfirmed.toResponse()).toMatchObject({ code: GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE, error: GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED });
  });
});
