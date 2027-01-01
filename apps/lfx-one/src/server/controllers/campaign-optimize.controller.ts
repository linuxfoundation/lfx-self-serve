// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ADOPT_PLATFORM_CAMPAIGN_ID_PATTERN,
  CAMPAIGN_ADOPT_PLATFORMS,
  CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE,
  CAMPAIGN_AUDIENCE_NOT_ENABLED_MESSAGE,
  CAMPAIGN_AUDIENCE_PLATFORMS_PENDING_UPSTREAM,
  CAMPAIGN_AUDIENCE_WINDOWS,
  CAMPAIGN_DELIVERY_TYPES,
  CAMPAIGN_ETAG_HEADER_PATTERN,
  CAMPAIGN_EVENT_URL_MAX_LENGTH,
  CAMPAIGN_METRICS_WINDOWS,
  CAMPAIGN_REF_PLATFORMS_PENDING_UPSTREAM,
  CAMPAIGN_SEND_STAGES,
  DAILY_PERFORMANCE_RANGE_REFUSALS,
  isValidCampaignRefId,
  MAX_KEYWORD_TARGETING_KEYWORD_LENGTH,
  MAX_KEYWORD_TARGETING_REMOVALS,
  MAX_KEYWORD_TARGETING_REVISION_LENGTH,
  META_AD_ID_PATTERN,
  META_AD_PREVIEW_FORMATS,
  META_AD_SET_ID_PATTERN,
  META_AD_SET_STATUSES,
  REDDIT_KEYWORDS_WINDOWS,
  X_TARGETING_CRITERION_ID_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  CampaignAdoptableBriefsResponse,
  CampaignAdoptPlatform,
  CampaignAdoptRequest,
  CampaignAudiencePlatform,
  CampaignEventBriefsResponse,
  CampaignMetricsWindow,
  CampaignRecordResult,
  CampaignRefPlatform,
  CampaignServiceCampaignTarget,
  KeywordTargetingRemovalItem,
  KeywordTargetingRemovalsRequest,
  MetaAdAddRequest,
  MetaAdSetStatus,
  MetaAdSetStatusRequest,
  RedditEntityKind,
  RedditEntityRequestedStatus,
  RedditEntityStatusRequest,
  RedditAdCreativeChangeRequest,
  RedditKeywordsWindow,
} from '@lfx-one/shared/interfaces';
import { platformAudienceDimensionsFromQuery } from '@lfx-one/shared/utils/campaign-audience.utils';
import { campaignEventAddress } from '@lfx-one/shared/utils/campaign-event-address.utils';
import { redditAudienceReadsAdResults } from '@lfx-one/shared/utils/campaign-reddit-audience.utils';
import { isMetaAdPreviewFormat } from '@lfx-one/shared/utils/campaign-meta-ad-preview.utils';
import { dailyPerformanceRange } from '@lfx-one/shared/utils/campaign-daily-performance.utils';
import { readGoogleBidStrategyBody } from '@lfx-one/shared/utils/campaign-google-bid-strategy.utils';
import { readGoogleKeywordAddBody } from '@lfx-one/shared/utils/campaign-google-keyword-add.utils';
import { readGoogleNegativeRemovalBody, readGoogleSharedListChangeBody } from '@lfx-one/shared/utils/campaign-google-negatives.utils';
import { readMetaAdAddContent } from '@lfx-one/shared/utils/campaign-meta-ad-add.utils';
import { readRedditKeywordAddBody } from '@lfx-one/shared/utils/campaign-reddit-keyword-add.utils';
import { parseRedditAdCreativeChange } from '@lfx-one/shared/utils/campaign-reddit-ad-creative.utils';
import { isRedditEntityId } from '@lfx-one/shared/utils/campaign-reddit-entity-status.utils';
import type { NextFunction, Request, Response } from 'express';

import { InvalidRequestError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { toRedditKeywordMetricsResponse } from '../services/campaign-insights-mapper';
import { CampaignOptimizeService } from '../services/campaign-optimize.service';
import {
  canAddMetaAd,
  canChangeRedditAdCreative,
  canChangeRedditEntityStatus,
  canUseRedditCreativeAssets,
  isCampaignServiceJobId,
} from '../services/campaign-service.service';
import { logger } from '../services/logger.service';

/**
 * HTTP handlers for the Optimize tab's campaign-service reads and levers that the BFF did not reach
 * before. Mounted on `/api/campaigns` behind `requireCampaignManager`, like every sibling campaign
 * route, and every call runs on the caller's own bearer token.
 *
 * These have no legacy arm, so — following the Microsoft keyword read and the budget and bid
 * levers — they are not behind a cutover flag. A read whose upstream endpoint is not served yet
 * would answer 404 unless `LFX_CAMPAIGN_SERVICE_OPTIMIZE_READS` is on; none is pending today. The
 * adoptable-brief list needs campaign-service briefs (`LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`).
 *
 * Inputs are checked against the upstream contract before any round trip: project slug present,
 * brief and campaign ids UUIDs (`Format(FormatUUID)` upstream), enumerations and lengths as the Goa
 * design declares them. Upstream re-validates everything and owns every campaign-dependent refusal.
 */
export class CampaignOptimizeController {
  private readonly optimizeService = new CampaignOptimizeService();

  /**
   * `GET /api/campaigns/{meta|twitter|microsoft|reddit|linkedin}/audience?project=&window=`, and on Reddit
   * and Meta `&dimensions=` (repeated, 1 to 3: #866, #879 and #7962). Omitted, campaign-service reads its default breakdowns.
   */
  public async getPlatformAudience(req: Request, res: Response, next: NextFunction, platform: CampaignAudiencePlatform): Promise<void> {
    const operation = 'campaign_platform_audience';
    if (CAMPAIGN_AUDIENCE_PLATFORMS_PENDING_UPSTREAM.has(platform) && !isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceOptimizeReads)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }

    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'A project is required to read audience demographics', operation, req));
      return;
    }

    const allowed = CAMPAIGN_AUDIENCE_WINDOWS[platform];
    const rawWindow = req.query['window'];
    let window: string | undefined;
    if (rawWindow !== undefined) {
      if (typeof rawWindow !== 'string' || !allowed.includes(rawWindow)) {
        next(fieldError('window', `window must be one of: ${allowed.join(', ')}`, operation, req));
        return;
      }
      window = rawWindow;
    }

    // Only Reddit's and Meta's reads take `dimensions`; another platform's would silently ignore it, so it is refused.
    const dimensions = platformAudienceDimensionsFromQuery(platform, req.query['dimensions']);
    if (dimensions === null) {
      next(fieldError('dimensions', "dimensions must be 1 to 3 distinct breakdowns this platform's audience read takes", operation, req));
      return;
    }
    // Results by ad group and by ad (#7494) only where this deployment reads them; the panel does not offer them otherwise.
    // Refused with campaign-service's own "not enabled" code, so a panel served by a pod with the flag off during a
    // rollout says the read is not enabled rather than offering a retry that cannot help.
    const adResultsEnabled = platform === 'reddit-ads' && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAdResults);
    if (!adResultsEnabled && redditAudienceReadsAdResults(dimensions)) {
      next(
        new InvalidRequestError(CAMPAIGN_AUDIENCE_NOT_ENABLED_MESSAGE, CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE, {
          operation,
          service: 'campaign_optimize_controller',
          path: req.path,
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, operation, { platform, window, dimensions });
    try {
      const data = await this.optimizeService.getPlatformAudience(req, projectSlug, platform, window, dimensions);
      logger.success(req, operation, startTime, { platform, buckets: data.bucket_count });
      res.json(platform === 'reddit-ads' ? { ...data, adResultsEnabled } : data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/{meta|reddit|twitter|linkedin|microsoft|google}/campaign-ref?project=&platformCampaignId=`.
   * Answers campaign-service's resolution as is; an unowned id is a 200 with no matches.
   */
  public async resolvePlatformCampaign(req: Request, res: Response, next: NextFunction, platform: CampaignRefPlatform): Promise<void> {
    const operation = 'campaign_platform_ref_resolve';
    if (CAMPAIGN_REF_PLATFORMS_PENDING_UPSTREAM.has(platform) && !isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceOptimizeReads)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const platformCampaignId = req.query['platformCampaignId'];
    if (typeof platformCampaignId !== 'string' || !isValidCampaignRefId(platform, platformCampaignId)) {
      next(fieldError('platformCampaignId', `platformCampaignId is not a valid ${platform} campaign id`, operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { platform });
    try {
      const data = await this.optimizeService.resolvePlatformCampaign(req, projectSlug, platform, platformCampaignId);
      logger.success(req, operation, startTime, { platform, matchCount: data.match_count });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/reddit/keywords?project=&window=`: Reddit keyword performance from
   * campaign-service's `get-reddit-ads-keywords` (#331), read-only. Not flag-gated: upstream serves
   * it, and answers 400 itself while its `REDDIT_METRICS_ENABLED` is off.
   */
  public async getRedditKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_reddit_keywords';
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'A project is required to read keywords', operation, req));
      return;
    }
    const rawWindow = req.query['window'];
    let window: RedditKeywordsWindow | undefined;
    if (rawWindow !== undefined) {
      if (typeof rawWindow !== 'string' || !(REDDIT_KEYWORDS_WINDOWS as readonly string[]).includes(rawWindow)) {
        next(fieldError('window', `window must be one of: ${REDDIT_KEYWORDS_WINDOWS.join(', ')}`, operation, req));
        return;
      }
      window = rawWindow as RedditKeywordsWindow;
    }

    const startTime = logger.startOperation(req, operation, { window });
    try {
      const payload = await this.optimizeService.getRedditAdsKeywords(req, projectSlug, window);
      const data = toRedditKeywordMetricsResponse(payload, new Date().toISOString());
      logger.success(req, operation, startTime, { keywords: data.totalKeywords, truncated: data.truncated });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/campaigns/:campaignId/settings?project=&briefId=`. */
  public async getCampaignSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_settings_read';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, briefId: target.briefId });
    // The Optimize tab cancels its settings reads on a project switch (#7397). The response's
    // `close` before it was sent means the browser went away: abort the upstream platform read
    // too, so it stops counting against LinkedIn's request allowance. (`req`'s `close` fires once
    // the request body is read, not on a disconnect, so it is the response that is watched.)
    // A browser that left while the request was still in authentication or the role guard has
    // already fired `close`, which won't fire again: start no platform read for it at all.
    if (res.destroyed) {
      logger.debug(req, operation, 'Client disconnected before dispatch; settings read skipped', { campaignId: target.campaignId });
      return;
    }
    const disconnect = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) {
        disconnect.abort();
      }
    };
    res.once('close', onClose);
    try {
      const data = await this.optimizeService.getCampaignSettings(req, target, disconnect.signal);
      logger.success(req, operation, startTime, {
        campaignId: target.campaignId,
        platform: data.platform,
        divergedCount: data.diverged_count,
        unknownCount: data.unknown_count,
      });
      res.json(data);
    } catch (error) {
      if (disconnect.signal.aborted) {
        logger.debug(req, operation, 'Client disconnected; upstream settings read aborted', { campaignId: target.campaignId });
        return;
      }
      next(error);
    } finally {
      res.off('close', onClose);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/record?project=&briefId=`: the campaign row from campaign-service
   * with its current ETag, and whether this deployment can toggle it. Read from campaign-service, not
   * the index, which can lag a write made a moment ago. Two callers: the Optimize tab, to recover a
   * row's current ETag after an ad-set write whose outcome left the validator unknown, and the
   * act-from-Monitor dialog, whose levers send that ETag as `If-Match` (including for a campaign
   * adopted a moment ago).
   */
  public async getCampaignRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_record_read';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, briefId: target.briefId });
    try {
      const campaign = await this.optimizeService.getCampaign(req, target);
      const statusToggleEnabled = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceStatusToggle);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, platform: campaign.platform, statusToggleEnabled });
      res.json({ campaign, statusToggleEnabled } satisfies CampaignRecordResult);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/briefs?project=`: the approved paid-marketing briefs a campaign can be adopted
   * into. Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`, like the brief load: with it off no brief lives
   * in campaign-service, so there is nothing to adopt into and the route answers 404.
   */
  public async listAdoptableBriefs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_adoptable_briefs';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, {});
    try {
      const briefs = await this.optimizeService.listAdoptableBriefs(req, projectSlug);
      logger.success(req, operation, startTime, { count: briefs.length });
      res.json({ briefs } satisfies CampaignAdoptableBriefsResponse);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/briefs/by-event?project=&event_url=&delivery_type=&stage=`: the saved briefs planned from one
   * event page, for the Plan tab's saved-brief offer (#7859). 404 while campaign-service briefs are off.
   */
  public async listEventBriefs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_event_briefs';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const eventUrl = req.query['event_url'];
    if (typeof eventUrl !== 'string' || eventUrl.length > CAMPAIGN_EVENT_URL_MAX_LENGTH || campaignEventAddress(eventUrl) === null) {
      next(fieldError('event_url', 'event_url must be an http(s) event page address', operation, req));
      return;
    }
    const deliveryType = CAMPAIGN_DELIVERY_TYPES.find((type) => type.id === (req.query['delivery_type'] ?? 'paid-marketing'))?.id;
    if (deliveryType === undefined) {
      next(fieldError('delivery_type', 'delivery_type is not a known delivery type', operation, req));
      return;
    }
    const stage = req.query['stage'] ?? '';
    if (typeof stage !== 'string' || (stage !== '' && !(CAMPAIGN_SEND_STAGES as readonly string[]).includes(stage))) {
      next(fieldError('stage', 'stage is not a known send stage', operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { deliveryType });
    try {
      const briefs = await this.optimizeService.listEventBriefs(req, projectSlug, eventUrl, deliveryType, stage);
      logger.success(req, operation, startTime, { count: briefs.length });
      res.json({ briefs } satisfies CampaignEventBriefsResponse);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/daily-performance?project=&briefId=&startDate=&endDate=`: one campaign's results per day
   * (#7965), over the days asked for (#7969) or, with neither, campaign-service's default 30 days. It answers a platform other than Meta or LinkedIn with its own 400.
   */
  public async getDailyPerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_daily_performance_read';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const { startDate = '', endDate = '' } = req.query;
    if (typeof startDate !== 'string' || typeof endDate !== 'string') {
      next(fieldError('startDate', DAILY_PERFORMANCE_RANGE_REFUSALS.invalid, operation, req));
      return;
    }
    const { range, refusal } = dailyPerformanceRange(startDate, endDate, new Date());
    if (refusal !== '') {
      // Only the last day can be in the future on its own; the other refusals start at the first.
      next(fieldError(refusal === DAILY_PERFORMANCE_RANGE_REFUSALS.future ? 'endDate' : 'startDate', refusal, operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId });
    try {
      const data = await this.optimizeService.getDailyPerformance(req, target, range);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, dayCount: Array.isArray(data.daily) ? data.daily.length : 0 });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/campaigns/:campaignId/meta-ad-sets?project=&briefId=&window=`. */
  public async listMetaAdSets(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ad_sets_list';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const window = readMetricsWindow(req, operation, next);
    if (window === null) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, window });
    try {
      const data = await this.optimizeService.listMetaAdSets(req, target, window);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, adSetCount: data.ad_set_count });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/meta-ad-sets/:adSetId/ads?project=&briefId=&window=`: the ads
   * under one ad set. A read: one ad is paused or resumed through `updateMetaAdStatus`.
   */
  public async listMetaAds(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ads_list';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }
    const adSetId = readAdSetId(req, operation, next);
    if (!adSetId) {
      return;
    }
    const window = readMetricsWindow(req, operation, next);
    if (window === null) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, adSetId, window });
    try {
      const data = await this.optimizeService.listMetaAds(req, { ...target, adSetId }, window);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, adSetId, adCount: data.ad_count, truncated: data.truncated });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/meta-ad-sets/:adSetId/ads/:adId/preview?project=&briefId=&format=`: Meta's preview of
   * one existing ad (#7966). Its address may grant access to the preview, so the answer is never cached and only the ids
   * and the placement are logged.
   */
  public async getMetaAdPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ad_preview';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }
    const adSetId = readAdSetId(req, operation, next);
    if (!adSetId) {
      return;
    }
    const adId = readAdId(req, operation, next);
    if (!adId) {
      return;
    }
    const format = req.query['format'];
    if (!isMetaAdPreviewFormat(format)) {
      next(fieldError('format', `format must be one of: ${META_AD_PREVIEW_FORMATS.map(({ value }) => value).join(', ')}`, operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, adSetId, adId, format });
    try {
      const data = await this.optimizeService.getMetaAdPreview(req, { ...target, adSetId, adId }, format);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, adSetId, adId, format });
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/meta-ad-sets/:adSetId/status?project=` with
   * `{ briefId, status, etag }`. The etag is the campaign ROW's and goes upstream as `If-Match`; it is
   * required here because upstream answers its absence with 428, a guaranteed failure.
   */
  public async updateMetaAdSetStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ad_set_status';
    const change = readMetaStatusChange(req, operation, next);
    if (!change) {
      return;
    }
    const { campaignId, briefId, adSetId, status } = change;
    const startTime = logger.startOperation(req, operation, { campaignId, briefId, adSetId, status });
    try {
      const result = await this.optimizeService.updateMetaAdSetStatus(req, change);
      logger.success(req, operation, startTime, { campaignId, adSetId, status, outcome: result.outcome });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/meta-ad-sets/:adSetId/ads/:adId/status?project=` with
   * `{ briefId, status, etag }`: pause or resume ONE ad (`toggle-meta-ad-status`). Validated exactly
   * as the ad-set lever, plus the ad id, which is interpolated into the upstream path.
   */
  public async updateMetaAdStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ad_status';
    const adId = readAdId(req, operation, next);
    if (!adId) {
      return;
    }
    const change = readMetaStatusChange(req, operation, next);
    if (!change) {
      return;
    }
    const { campaignId, briefId, adSetId, status } = change;
    const startTime = logger.startOperation(req, operation, { campaignId, briefId, adSetId, adId, status });
    try {
      const result = await this.optimizeService.updateMetaAdStatus(req, { ...change, adId });
      logger.success(req, operation, startTime, { campaignId, adSetId, adId, status, outcome: result.outcome });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/meta-ads?project=` with a `MetaAdAddRequest` (#7959): add ONE ad to an ad set
   * campaign-service created for the campaign, optionally turned on and optionally replacing another ad. Behind
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD` (404 while off). The text and ids are held to campaign-service's rules
   * before a round trip; what depends on the campaign is campaign-service's to refuse. The ad's text is never logged.
   */
  public async addMetaAd(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_meta_ad_add';
    if (!canAddMetaAd()) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const body = readBody<MetaAdAddRequest>(req, operation, next);
    if (!body) {
      return;
    }
    const row = readRowAddress(req, body, operation, next);
    if (!row) {
      return;
    }
    const ad = readMetaAdAddContent(body);
    if ('field' in ad) {
      next(fieldError(ad.field, ad.message, operation, req));
      return;
    }

    const { activate, adSetId, replacesAdId } = ad;
    const startTime = logger.startOperation(req, operation, { campaignId, briefId: row.briefId, activate, adSetId, replacesAdId });
    try {
      const result = await this.optimizeService.addMetaAd(req, { ...row, campaignId, ad });
      logger.success(req, operation, startTime, { campaignId, adSetId: result.ad_set_id, adId: result.ad_id, status: result.status });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/reddit-entities?project=&briefId=` (#7524): a Reddit campaign's recorded ad groups
   * and ads with their status and LFX's deliberate pauses (cs#911). Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`
   * (404 while off). The answer carries the campaign row's ETag at read time as `etag`, for reference only: the levers
   * below are sent the row's own validator. Entity names are never logged.
   */
  public async listRedditEntities(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_reddit_entities_list';
    if (!canChangeRedditEntityStatus()) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId });
    try {
      const data = await this.optimizeService.listRedditEntities(req, target);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, entityCount: data.entity_count, truncated: data.truncated });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/reddit-ad-groups/:entityId/status?project=` (or `reddit-ads`) with
   * `{ briefId, status, etag }` (#7524): pause or resume ONE Reddit ad group or ad (cs#908). `kind` comes from the route.
   * The etag is the campaign row's current validator (the Optimize tab's, not the list's) and goes upstream as
   * `If-Match`; it is required here because
   * upstream answers its absence with 428. Behind the same flag as the list.
   */
  public async updateRedditEntityStatus(req: Request, res: Response, next: NextFunction, kind: RedditEntityKind): Promise<void> {
    const operation = kind === 'ad_group' ? 'campaign_reddit_ad_group_status' : 'campaign_reddit_ad_status';
    if (!canChangeRedditEntityStatus()) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const entityId = req.params['entityId'];
    if (!isRedditEntityId(entityId)) {
      next(fieldError('entityId', 'entityId must be a Reddit id: 1-64 letters, digits or underscores', operation, req));
      return;
    }
    const body = readBody<RedditEntityStatusRequest>(req, operation, next);
    if (!body) {
      return;
    }
    if (body.status !== 'ACTIVE' && body.status !== 'PAUSED') {
      next(fieldError('status', 'status must be one of: ACTIVE, PAUSED', operation, req));
      return;
    }
    const status: RedditEntityRequestedStatus = body.status;
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!etag) {
      next(fieldError('etag', 'etag is required so a concurrent edit cannot be overwritten', operation, req));
      return;
    }
    // A value fetch cannot send as a header would be raised as a transport failure and reported as UNCONFIRMED.
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(fieldError('etag', 'etag must be a valid HTTP header value', operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, entityId, status });
    try {
      const result = await this.optimizeService.updateRedditEntityStatus(req, { projectSlug, briefId, campaignId, kind, entityId, status, etag });
      logger.success(req, operation, startTime, { campaignId, entityId, status, outcome: result.outcome, deliberatelyPaused: result.deliberately_paused });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/reddit-ads/:adId/creative?project=` with `{ briefId, etag, headline, callToAction,
   * imageUrl | imageAssetId, clickUrl? }` (#7566): point ONE Reddit ad at a new image post (campaign-service's
   * `change-reddit-ad-creative`, linuxfoundation/lfx-v2-campaign-service#950). The etag is the campaign row's validator
   * and goes upstream as `If-Match`. Every field is checked by `parseRedditAdCreativeChange`, which mirrors
   * campaign-service's rules, before anything is sent; a stored image also needs `canUseRedditCreativeAssets`. Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE` (404 while off). The headline
   * and URLs are never logged.
   */
  public async changeRedditAdCreative(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_reddit_ad_creative';
    if (!canChangeRedditAdCreative()) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const adId = req.params['adId'];
    if (!isRedditEntityId(adId)) {
      next(fieldError('adId', 'adId must be a Reddit id: 1-64 letters, digits or underscores', operation, req));
      return;
    }
    const body = readBody<RedditAdCreativeChangeRequest>(req, operation, next);
    if (!body) {
      return;
    }
    const parsed = parseRedditAdCreativeChange(body);
    if ('field' in parsed) {
      next(fieldError(parsed.field, parsed.message, operation, req));
      return;
    }
    // A stored image needs campaign-service's asset URL signing, as on create: refused here rather than by its 400.
    if (parsed.change.imageAssetId !== undefined && !canUseRedditCreativeAssets()) {
      next(fieldError('imageAssetId', 'Stored images are not available for Reddit on this deployment; use an image URL', operation, req));
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!etag) {
      next(fieldError('etag', 'etag is required so a concurrent edit cannot be overwritten', operation, req));
      return;
    }
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(fieldError('etag', 'etag must be a valid HTTP header value', operation, req));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, adId });
    try {
      const result = await this.optimizeService.changeRedditAdCreative(req, { projectSlug, briefId, campaignId, adId, change: parsed.change, etag });
      logger.success(req, operation, startTime, { campaignId, adId, postId: result.post_id, clickUrlChanged: result.click_url_changed });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/adopt?project=` with `{ briefId, platform, platformCampaignId }`. Answers
   * 201 with the new campaign row and its ETag. Every platform `CAMPAIGN_ADOPT_PLATFORMS` lists, Google Ads included (#7380).
   */
  public async adoptCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_adopt';
    const body = readBody<CampaignAdoptRequest>(req, operation, next);
    if (!body) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }
    if (typeof body.platform !== 'string' || !CAMPAIGN_ADOPT_PLATFORMS.has(body.platform as CampaignAdoptPlatform)) {
      next(fieldError('platform', `platform must be one of: ${[...CAMPAIGN_ADOPT_PLATFORMS].join(', ')}`, operation, req));
      return;
    }
    // Not trimmed: an id with surrounding whitespace is malformed, and upstream refuses it as such.
    const platformCampaignId = body.platformCampaignId;
    if (typeof platformCampaignId !== 'string' || !ADOPT_PLATFORM_CAMPAIGN_ID_PATTERN.test(platformCampaignId)) {
      next(fieldError('platformCampaignId', 'platformCampaignId must be 1-64 letters, digits, hyphens or underscores', operation, req));
      return;
    }

    const platform = body.platform as CampaignAdoptPlatform;
    const startTime = logger.startOperation(req, operation, { briefId, platform });
    try {
      const campaign = await this.optimizeService.adoptCampaign(req, { projectSlug, briefId, platform, platformCampaignId });
      logger.success(req, operation, startTime, { briefId, platform, campaignId: campaign.id });
      res.status(201).json(campaign);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/campaigns/:campaignId/keyword-targeting?project=&briefId=` (Reddit and X). */
  public async getKeywordTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_keyword_targeting_read';
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId });
    try {
      const data = await this.optimizeService.getKeywordTargeting(req, target);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, platform: data.platform, keywords: data.keywords?.length });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/keyword-targeting/removals?project=` with
   * `{ briefId, keywords, revision? }`. Each item names exactly one of `keyword` (Reddit) or
   * `criterionId` (X), and every item the same one. Which platform the campaign is on is upstream's
   * to decide; it refuses an item naming the wrong field, a missing Reddit revision, or a revision on X.
   */
  public async removeKeywordTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_keyword_targeting_remove';
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const body = readBody<KeywordTargetingRemovalsRequest>(req, operation, next);
    if (!body) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const entries: unknown = body.keywords;
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_KEYWORD_TARGETING_REMOVALS) {
      next(fieldError('keywords', `keywords must be an array of 1 to ${MAX_KEYWORD_TARGETING_REMOVALS} entries`, operation, req));
      return;
    }
    const keywords: KeywordTargetingRemovalItem[] = [];
    let kind: 'keyword' | 'criterionId' | null = null;
    for (const [i, entry] of entries.entries()) {
      const item = readRemovalItem(entry);
      if (!item) {
        next(
          fieldError(
            `keywords[${i}]`,
            `each entry must name exactly one of keyword (1 to ${MAX_KEYWORD_TARGETING_KEYWORD_LENGTH} characters, not blank) or criterionId (1 to 32 letters or digits)`,
            operation,
            req
          )
        );
        return;
      }
      const itemKind = item.criterionId !== undefined ? 'criterionId' : 'keyword';
      if (kind !== null && itemKind !== kind) {
        next(fieldError(`keywords[${i}]`, 'every entry must name the same field: keyword on Reddit, criterionId on X', operation, req));
        return;
      }
      kind = itemKind;
      keywords.push(item);
    }

    let revision: string | undefined;
    if (body.revision !== undefined) {
      if (typeof body.revision !== 'string' || body.revision === '' || body.revision.length > MAX_KEYWORD_TARGETING_REVISION_LENGTH) {
        next(fieldError('revision', `revision must be a string of 1 to ${MAX_KEYWORD_TARGETING_REVISION_LENGTH} characters`, operation, req));
        return;
      }
      revision = body.revision;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, count: keywords.length });
    try {
      const result = await this.optimizeService.removeKeywordTargeting(req, { projectSlug, briefId, campaignId, keywords, revision });
      logger.success(req, operation, startTime, { campaignId, requested: keywords.length, appliedCount: result.applied_count });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/keyword-targeting/additions?project=` with `{ briefId, keywords }` (#7495): adds
   * positive keywords to a live Reddit campaign's keyword ad group through campaign-service's `add-keyword-targeting`
   * (cs#891). Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD` (404 while off). The keywords must already be
   * normalized as the panel sends them (`readRedditKeywordAddBody`). The service reads the campaign row first and refuses
   * any platform but Reddit. The answer is positional: `results[i]` answers `keywords[i]`.
   */
  public async addRedditKeywordTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_reddit_keyword_targeting_add';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditKeywordAdd)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const body = readRedditKeywordAddBody(req.body);
    if ('field' in body) {
      next(fieldError(body.field, body.message, operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, count: body.keywords.length });
    try {
      const result = await this.optimizeService.addRedditKeywordTargeting(req, { projectSlug, briefId, campaignId, keywords: body.keywords });
      logger.success(req, operation, startTime, { campaignId, requested: body.keywords.length, appliedCount: result.applied_count });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/google-keywords/additions?project=` with `{ briefId, adGroupId?, entries }` (G28,
   * #7543): adds keywords to an ad group of a live Google Search campaign through campaign-service's
   * `add-keyword-targeting` (cs#926). Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD` (404 while off). The
   * entries must already be normalized as the panel sends them (`readGoogleKeywordAddBody`). The service reads the
   * campaign row first and refuses any platform but Google Ads. The answer is positional: `results[i]` answers
   * `entries[i]`.
   */
  public async addGoogleKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_keyword_add';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleKeywordAdd)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const body = readGoogleKeywordAddBody(req.body);
    if ('field' in body) {
      next(fieldError(body.field, body.message, operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, count: body.entries.length });
    try {
      const result = await this.optimizeService.addGoogleKeywords(req, { projectSlug, briefId, campaignId, adGroupId: body.adGroupId, entries: body.entries });
      logger.success(req, operation, startTime, { campaignId, requested: body.entries.length, appliedCount: result.applied_count });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/google-negatives?project=&briefId=` (G29, #7573): a Google Search campaign's negative
   * keywords and attached shared negative keyword lists, through campaign-service's `get-google-campaign-negatives`
   * (cs#961). Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE` (404 while off).
   */
  public async getGoogleNegatives(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_negatives_read';
    if (!this.googleNegativesEnabled(req, operation, next)) {
      return;
    }
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId, briefId: target.briefId });
    try {
      const result = await this.optimizeService.getGoogleNegatives(req, target);
      logger.success(req, operation, startTime, {
        campaignId: target.campaignId,
        negativeKeywords: result.negative_keywords?.length ?? 0,
        sharedLists: result.shared_negative_lists?.length ?? 0,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/google-negatives/removals?project=` with `{ briefId, criterionIds }` (G29, #7573):
   * removes negative keywords from a live Google Search campaign through campaign-service's
   * `remove-google-negative-keywords` (cs#961). Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE` (404
   * while off). The answer is positional: `results[i]` answers `criterionIds[i]`.
   */
  public async removeGoogleNegativeKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_negative_keyword_removal';
    if (!this.googleNegativesEnabled(req, operation, next)) {
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const body = readGoogleNegativeRemovalBody(req.body);
    if ('field' in body) {
      next(fieldError(body.field, body.message, operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, count: body.criterionIds.length });
    try {
      const result = await this.optimizeService.removeGoogleNegativeKeywords(req, { projectSlug, briefId, campaignId, criterionIds: body.criterionIds });
      logger.success(req, operation, startTime, { campaignId, requested: body.criterionIds.length, removedCount: result.removed_count });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/:campaignId/google-negatives/shared-lists?project=` with `{ briefId, attach?, detach? }` (G29,
   * #7573): attaches and detaches shared negative keyword lists on a live Google Search campaign through
   * campaign-service's `change-google-shared-negative-lists` (cs#961), which also requires global_marketing_ops. Behind
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE` (404 while off). The answer lists the attaches in
   * request order, then the detaches.
   */
  public async changeGoogleSharedNegativeLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_shared_negative_list_change';
    if (!this.googleNegativesEnabled(req, operation, next)) {
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const body = readGoogleSharedListChangeBody(req.body);
    if ('field' in body) {
      next(fieldError(body.field, body.message, operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, attach: body.attach.length, detach: body.detach.length });
    try {
      const result = await this.optimizeService.changeGoogleSharedNegativeLists(req, {
        projectSlug,
        briefId,
        campaignId,
        attach: body.attach,
        detach: body.detach,
      });
      logger.success(req, operation, startTime, { campaignId, attach: body.attach.length, detach: body.detach.length, appliedCount: result.applied_count });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/:campaignId/google-bid-strategy?project=&briefId=` (G27, #7572): a live Google Ads campaign's
   * bidding through campaign-service's `get-google-bid-strategy` (cs#957). Behind
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE` (404 while off), since only the change card reads it.
   */
  public async getGoogleBidStrategy(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_bid_strategy_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleBidStrategyUpdate)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const target = readTargetFromQuery(req, operation, next);
    if (!target) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId: target.campaignId });
    try {
      const data = await this.optimizeService.getGoogleBidStrategy(req, target);
      logger.success(req, operation, startTime, { campaignId: target.campaignId, strategy: data.strategy, portfolio: data.portfolio });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `PATCH /api/campaigns/:campaignId/google-bid-strategy?project=` with `{ briefId, strategy, targetCpa?, targetRoas? }`
   * (G27, #7572): changes a live Google Ads campaign's bid strategy and target through campaign-service's
   * `update-google-bid-strategy` (cs#957), which applies the create path's strategy set for the channel. Behind
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE` (404 while off). The body is read by the card's own rules
   * (`readGoogleBidStrategyBody`); the service refuses any platform but Google Ads.
   */
  public async updateGoogleBidStrategy(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_google_bid_strategy_update';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleBidStrategyUpdate)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
      return;
    }
    const campaignId = readCampaignId(req, operation, next);
    if (!campaignId) {
      return;
    }
    const projectSlug = readProject(req);
    if (!projectSlug) {
      next(fieldError('project', 'project is required', operation, req));
      return;
    }
    const body = readGoogleBidStrategyBody(req.body);
    if ('field' in body) {
      next(fieldError(body.field, body.message, operation, req));
      return;
    }
    const briefId = readBriefId(body.briefId, operation, req, next);
    if (!briefId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, strategy: body.strategy });
    try {
      const result = await this.optimizeService.updateGoogleBidStrategy(req, {
        projectSlug,
        briefId,
        campaignId,
        strategy: body.strategy,
        targetCpa: body.targetCpa,
        targetRoas: body.targetRoas,
      });
      logger.success(req, operation, startTime, { campaignId, strategy: result.strategy });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /** Whether the Google negatives routes are on; reports a 404 (as if the route did not exist) and returns false when not. */
  private googleNegativesEnabled(req: Request, operation: string, next: NextFunction): boolean {
    if (isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleNegativeKeywordRemove)) {
      return true;
    }
    next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_optimize_controller', path: req.path }));
    return false;
  }
}

/** The trimmed `?project=` slug, or `''`. */
function readProject(req: Request): string {
  return typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
}

function fieldError(field: string, message: string, operation: string, req: Request): ServiceValidationError {
  return ServiceValidationError.forField(field, message, { operation, service: 'campaign_optimize_controller', path: req.path });
}

/** The `:campaignId` route parameter when it is a campaign-service UUID; otherwise reports a 400 and returns null. */
function readCampaignId(req: Request, operation: string, next: NextFunction): string | null {
  const campaignId = req.params['campaignId'];
  if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
    next(fieldError('campaignId', 'campaignId must be a campaign UUID', operation, req));
    return null;
  }
  return campaignId;
}

/**
 * The common input of the ad-set and ad status levers: the campaign and ad set from the path, the
 * project, and `{ briefId, status, etag }` from the body. Answers the first problem as a 400 and
 * returns `null`.
 */
function readMetaStatusChange(
  req: Request,
  operation: string,
  next: NextFunction
): { projectSlug: string; briefId: string; campaignId: string; adSetId: string; status: MetaAdSetStatus; etag: string } | null {
  const campaignId = readCampaignId(req, operation, next);
  if (!campaignId) {
    return null;
  }
  const adSetId = readAdSetId(req, operation, next);
  if (!adSetId) {
    return null;
  }
  const body = readBody<MetaAdSetStatusRequest>(req, operation, next);
  if (!body) {
    return null;
  }
  if (typeof body.status !== 'string' || !META_AD_SET_STATUSES.has(body.status as MetaAdSetStatus)) {
    next(fieldError('status', `status must be one of: ${[...META_AD_SET_STATUSES].join(', ')}`, operation, req));
    return null;
  }
  const row = readRowAddress(req, body, operation, next);
  return row && { ...row, campaignId, adSetId, status: body.status as MetaAdSetStatus };
}

/** The project, brief and campaign row validator a Meta lever is sent with, or null after reporting a 400. */
function readRowAddress(
  req: Request,
  body: { briefId?: unknown; etag?: unknown },
  operation: string,
  next: NextFunction
): { projectSlug: string; briefId: string; etag: string } | null {
  const projectSlug = readProject(req);
  if (!projectSlug) {
    next(fieldError('project', 'project is required', operation, req));
    return null;
  }
  const briefId = readBriefId(body.briefId, operation, req, next);
  if (!briefId) {
    return null;
  }
  const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
  if (!etag) {
    next(fieldError('etag', 'etag is required so a concurrent edit cannot be overwritten', operation, req));
    return null;
  }
  // A value fetch cannot send as a header would be raised as a transport failure, which these
  // levers report as UNCONFIRMED although nothing left the BFF. Refused as the bad input it is.
  if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
    next(fieldError('etag', 'etag must be a valid HTTP header value', operation, req));
    return null;
  }
  return { projectSlug, briefId, etag };
}

/** The `:adSetId` route parameter when it is a Meta ad set id (upstream's pattern); otherwise reports a 400 and returns null. */
function readAdSetId(req: Request, operation: string, next: NextFunction): string | null {
  const adSetId = req.params['adSetId'];
  if (typeof adSetId !== 'string' || !META_AD_SET_ID_PATTERN.test(adSetId)) {
    next(fieldError('adSetId', 'adSetId must be a Meta ad set id: 1-32 digits without a leading zero', operation, req));
    return null;
  }
  return adSetId;
}

/** The `:adId` route parameter when it is a Meta ad id (upstream's pattern); otherwise reports a 400 and returns null. */
function readAdId(req: Request, operation: string, next: NextFunction): string | null {
  const adId = req.params['adId'];
  if (typeof adId !== 'string' || !META_AD_ID_PATTERN.test(adId)) {
    next(fieldError('adId', 'adId must be a Meta ad id: 1-32 digits without a leading zero', operation, req));
    return null;
  }
  return adId;
}

/**
 * The optional `window` query parameter: `undefined` when omitted (upstream defaults it), the
 * window when it is one upstream declares, or `null` after reporting a 400.
 */
function readMetricsWindow(req: Request, operation: string, next: NextFunction): CampaignMetricsWindow | undefined | null {
  const rawWindow = req.query['window'];
  if (rawWindow === undefined) {
    return undefined;
  }
  if (typeof rawWindow !== 'string' || !(CAMPAIGN_METRICS_WINDOWS as readonly string[]).includes(rawWindow)) {
    next(fieldError('window', `window must be one of: ${CAMPAIGN_METRICS_WINDOWS.join(', ')}`, operation, req));
    return null;
  }
  return rawWindow as CampaignMetricsWindow;
}

/** A brief id from the query or body when it is a UUID (upstream `Format(FormatUUID)`); otherwise reports a 400 and returns null. */
function readBriefId(raw: unknown, operation: string, req: Request, next: NextFunction): string | null {
  const briefId = typeof raw === 'string' ? raw.trim() : '';
  if (!briefId) {
    next(fieldError('briefId', 'briefId is required', operation, req));
    return null;
  }
  if (!isCampaignServiceJobId(briefId)) {
    next(fieldError('briefId', 'briefId must be a brief UUID', operation, req));
    return null;
  }
  return briefId;
}

/** The JSON-object body, or null after reporting a 400. */
function readBody<T>(req: Request, operation: string, next: NextFunction): Partial<T> | null {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    next(fieldError('body', 'request body must be a JSON object', operation, req));
    return null;
  }
  return req.body as Partial<T>;
}

/** Campaign id (route), project and brief id (query) for a per-campaign read. */
function readTargetFromQuery(req: Request, operation: string, next: NextFunction): CampaignServiceCampaignTarget | null {
  const campaignId = readCampaignId(req, operation, next);
  if (!campaignId) {
    return null;
  }
  const projectSlug = readProject(req);
  if (!projectSlug) {
    next(fieldError('project', 'project is required', operation, req));
    return null;
  }
  const briefId = readBriefId(req.query['briefId'], operation, req, next);
  if (!briefId) {
    return null;
  }
  return { projectSlug, briefId, campaignId };
}

/**
 * One removal item, or null when it does not name exactly one valid field. A Reddit keyword is sent
 * exactly as given: upstream compares it verbatim (case and surrounding whitespace included) with
 * the keyword it read, so trimming here would make it name a different keyword.
 */
function readRemovalItem(entry: unknown): KeywordTargetingRemovalItem | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return null;
  }
  const candidate = entry as { keyword?: unknown; criterionId?: unknown };
  const hasKeyword = candidate.keyword !== undefined;
  const hasCriterion = candidate.criterionId !== undefined;
  if (hasKeyword === hasCriterion) {
    return null;
  }
  if (hasCriterion) {
    return typeof candidate.criterionId === 'string' && X_TARGETING_CRITERION_ID_PATTERN.test(candidate.criterionId)
      ? { criterionId: candidate.criterionId }
      : null;
  }
  const keyword = candidate.keyword;
  if (typeof keyword !== 'string' || keyword.trim() === '' || [...keyword].length > MAX_KEYWORD_TARGETING_KEYWORD_LENGTH) {
    return null;
  }
  return { keyword };
}
