// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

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
  CAMPAIGN_AUDIENCE_WINDOWS,
  CAMPAIGN_ETAG_REQUIRED_CODE,
  CAMPAIGN_ETAG_REQUIRED_MESSAGE,
  CAMPAIGN_ETAG_STALE_CODE,
  CAMPAIGN_ETAG_STALE_MESSAGE,
  isValidCampaignRefId,
  KEYWORD_TARGETING_REMOVAL_OUTCOME_UNCONFIRMED,
  KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE,
  KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_OUTCOME,
  REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE,
  REDDIT_KEYWORD_ADD_UNCONFIRMED_OUTCOME,
  META_AD_ADD_EXISTS_MARKER,
  META_AD_ADD_INCOMPLETE_CODE,
  META_AD_ADD_INCOMPLETE_MESSAGE,
  META_AD_ADD_TIMEOUT_MS,
  META_AD_ADD_UNCONFIRMED_CODE,
  META_AD_ADD_UNCONFIRMED_OUTCOME,
  META_AD_ID_PATTERN,
  META_AD_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  META_AD_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_PAUSE_RECORD_UNCONFIRMED_MARKER,
  META_AD_SET_STATUS_UNCONFIRMED_OUTCOME,
  META_AD_STATUS_UNCONFIRMED_OUTCOME,
  REDDIT_AD_CREATIVE_UNCONFIRMED_OUTCOME,
} from '@lfx-one/shared/constants';
import { GOOGLE_BID_STRATEGY_UNCONFIRMED_OUTCOME } from '@lfx-one/shared/constants/campaign-google-bid-strategy.constants';
import {
  GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE,
  GOOGLE_KEYWORD_ADD_UNCONFIRMED_OUTCOME,
} from '@lfx-one/shared/constants/campaign-google-keyword-add.constants';
import {
  GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED,
  GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE,
  GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_OUTCOME,
} from '@lfx-one/shared/constants/campaign-google-negatives.constants';
import type {
  CampaignServiceGoogleCampaignNegatives,
  CampaignServiceGoogleNegativeKeywordRemovals,
  CampaignServiceGoogleSharedNegativeListChanges,
} from '@lfx-one/shared/interfaces/campaign-google-negatives.interface';
import type {
  ApiResponse,
  CampaignAdoptableBrief,
  CampaignServiceRedditEntities,
  CampaignServiceRedditEntityStatusChange,
  CampaignServiceRedditAdCreativeChange,
  RedditAdCreativeChange,
  RedditEntityKind,
  RedditEntityRequestedStatus,
  CampaignAdoptPlatform,
  CampaignDeliveryType,
  CampaignEventBriefMatch,
  CampaignAudiencePlatform,
  CampaignLeverUnconfirmedOutcome,
  CampaignMetricsWindow,
  CampaignRefPlatform,
  CampaignServiceBriefIndexDoc,
  CampaignServiceCampaign,
  CampaignServiceCampaignResolution,
  CampaignServiceCampaignTarget,
  CampaignServiceKeywordTargeting,
  CampaignServiceKeywordTargetingRemovalResult,
  CampaignServiceKeywordTargetingAdditions,
  CampaignServiceGoogleBidStrategy,
  GoogleBidStrategyUpdateRequest,
  GoogleKeywordAddEntry,
  CampaignServiceKeywordTargetingRemovals,
  CampaignServiceMetaAdPreview,
  CampaignServiceDailyPerformance,
  DailyPerformanceRange,
  CampaignServiceMetaAdAdd,
  CampaignServiceMetaAds,
  CampaignServiceMetaAdSets,
  CampaignServiceMetaAdSetStatusChange,
  CampaignServiceMetaAdStatusChange,
  CampaignServicePlatformAudienceMap,
  CampaignServiceRedditKeywords,
  CampaignServiceSettingsReadback,
  KeywordTargetingRemovalItem,
  MetaAdPreviewFormat,
  MetaAdAddContent,
  MetaAdSetStatus,
  QueryServiceResponse,
  RedditKeywordsWindow,
} from '@lfx-one/shared/interfaces';
import {
  REDDIT_ENTITIES_READ_FAILURES,
  REDDIT_ENTITY_DISABLED_MARKER,
  REDDIT_ENTITY_PAUSE_RECORD_MARKER,
  REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
  REDDIT_ENTITY_STATUS_UNCONFIRMED_OUTCOME,
} from '@lfx-one/shared/constants/campaign-reddit-entity-status.constants';
import { campaignEventBriefMatches } from '@lfx-one/shared/utils/campaign-event-brief.utils';
import { withAdoptedMarker } from '@lfx-one/shared/utils/campaign-optimize.utils';
import { toCampaignServiceRedditAdCreativeBody } from '@lfx-one/shared/utils/campaign-reddit-ad-creative.utils';
import { redditEntityStatusPathSegment } from '@lfx-one/shared/utils/campaign-reddit-entity-status.utils';
import {
  googleKeywordAddAnswerReadable,
  googleKeywordAddConflictFor,
  googleKeywordAdditionInput,
} from '@lfx-one/shared/utils/campaign-google-keyword-add.utils';
import { googleBidStrategyRequestBody } from '@lfx-one/shared/utils/campaign-google-bid-strategy.utils';
import { googleNegativeRemovalAnswerReadable, googleSharedListChangeAnswerReadable } from '@lfx-one/shared/utils/campaign-google-negatives.utils';
import { toCampaignServiceMetaAdAddBody } from '@lfx-one/shared/utils/campaign-meta-ad-add.utils';
import { redditKeywordAddAnswerReadable, redditKeywordAddConflictFor } from '@lfx-one/shared/utils/campaign-reddit-keyword-add.utils';
import type { Request } from 'express';

import { MicroserviceError } from '../errors/microservice.error';
import { ServiceValidationError } from '../errors/service-validation.error';
import { getCodeForStatus } from '../helpers/http-status.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { encodePathSegment } from '../helpers/url-validation';
import { upstreamAnswered } from './campaign-keyword-actions';
import { asUnconfirmedWriteFailure, readEtag } from './campaign-service.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Proxies the Optimize tab's campaign-service reads and levers that the BFF did not reach before:
 * per-platform audience reads, campaign-ref resolves, the Reddit keyword read, the campaign
 * settings readback, Meta ad sets (list and status) and their ads (list), keyword targeting (read and remove, Reddit
 * and X) and campaign adoption.
 *
 * Kept apart from `CampaignServiceClient` so it can grow without colliding with the monitor
 * cutover's edits there; it reuses that client's ETag and unconfirmed-write helpers rather than
 * restating them. Every call runs on the caller's own bearer token. Every path segment is encoded
 * with `encodePathSegment`; a body is always the SIXTH argument of the proxy call, after an
 * explicit `undefined` query, because a body passed one position early is sent as a query string.
 */
export class CampaignOptimizeService {
  private readonly microserviceProxy = new MicroserviceProxyService();

  /**
   * One platform's audience demographics for the project's OWN campaigns.
   *
   * `platform` is the campaign-service path segment and comes from the BFF route, never from the
   * request; it is still checked against the table so a caller bug cannot address another route.
   * The window is a QUERY parameter, omitted when the caller names none so upstream applies its own
   * default. Upstream fails the whole read when any one breakdown fails, so there is no partial arm.
   *
   * A failure is answered with a fixed message per status (`asAudienceReadFailure`), never with
   * campaign-service's own sentence.
   */
  public async getPlatformAudience<P extends CampaignAudiencePlatform>(
    req: Request,
    projectSlug: string,
    platform: P,
    window?: string,
    dimensions?: readonly string[]
  ): Promise<CampaignServicePlatformAudienceMap[P]> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An audience read requires the project it is scoped to.', {
        operation: 'get_platform_audience',
        service: 'campaign_optimize_service',
      });
    }
    if (!Object.prototype.hasOwnProperty.call(CAMPAIGN_AUDIENCE_WINDOWS, platform)) {
      throw ServiceValidationError.forField('platform', 'This platform has no audience read.', {
        operation: 'get_platform_audience',
        service: 'campaign_optimize_service',
      });
    }
    logger.debug(req, 'get_platform_audience', 'Reading audience demographics from campaign-service', { platform, window, dimensions });
    // `dimensions` (Reddit #866/#879, Meta #7962) goes out as a repeated query parameter, as campaign-service's design reads it.
    const query: Record<string, string | string[]> = {};
    if (window) query['window'] = window;
    if (dimensions && dimensions.length > 0) query['dimensions'] = [...dimensions];
    try {
      return await this.microserviceProxy.proxyRequest<CampaignServicePlatformAudienceMap[P]>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `/projects/${encodePathSegment(projectSlug)}/${platform}/audience`,
        'GET',
        Object.keys(query).length > 0 ? query : undefined
      );
    } catch (error) {
      // An answered 400 or 409 each becomes ONE fixed message although campaign-service means
      // several things by it (400: switched off, an inactive connection, no ad account; 409: another
      // or no recorded account, a malformed stored id, too many campaigns) and its error carries no
      // `reason` for any of them. Its own sentence is kept in the log (bounded, scrubbed like every
      // log field, never sent to the browser) so the cause stays diagnosable.
      if (error instanceof MicroserviceError && (error.statusCode === 400 || error.statusCode === 409) && upstreamAnswered(error)) {
        const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
        logger.debug(req, 'get_platform_audience', `campaign-service refused the audience read with ${error.statusCode}; answering a fixed message`, {
          status: error.statusCode,
          platform,
          window,
          upstream_message: typeof upstreamMessage === 'string' ? upstreamMessage.slice(0, CAMPAIGN_AUDIENCE_LOGGED_UPSTREAM_MESSAGE_MAX_LENGTH) : undefined,
        });
      }
      throw asAudienceReadFailure(error, 'get_platform_audience');
    }
  }

  /**
   * Resolve one platform campaign id to campaign-service's own campaign and brief, as
   * `CampaignServiceClient.resolveMicrosoftAdsCampaign` does for Microsoft: the bridge from a
   * platform-keyed row (a keyword, an ad set) to the UUID-keyed levers. An unowned id is a 200 with
   * an empty `matches`, and MORE THAN ONE match is reachable (a re-pointed connection), so the
   * caller must check `match_count` and refuse rather than choose.
   *
   * The id is a QUERY parameter (fifth argument) and is checked against the platform's id rule first.
   */
  public async resolvePlatformCampaign(
    req: Request,
    projectSlug: string,
    platform: CampaignRefPlatform,
    platformCampaignId: string
  ): Promise<CampaignServiceCampaignResolution> {
    if (projectSlug === '' || !isValidCampaignRefId(platform, platformCampaignId)) {
      throw ServiceValidationError.forField('platformCampaignId', 'A campaign reference lookup requires the project and a valid platform campaign id.', {
        operation: 'resolve_platform_campaign',
        service: 'campaign_optimize_service',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceCampaignResolution>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/${platform}/campaign-ref`,
      'GET',
      { platform_campaign_id: platformCampaignId }
    );
  }

  /**
   * Reddit keyword performance for the project's OWN campaigns (`get-reddit-ads-keywords`,
   * campaign-service #331): the top 50 (campaign, keyword) rows by impressions, read live and
   * read-only. The window is a QUERY parameter, omitted when the caller names none so upstream
   * applies `last_30_days`.
   */
  public async getRedditAdsKeywords(req: Request, projectSlug: string, window?: RedditKeywordsWindow): Promise<CampaignServiceRedditKeywords> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A keyword read requires the project it is scoped to.', {
        operation: 'get_reddit_ads_keywords',
        service: 'campaign_optimize_service',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceRedditKeywords>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/reddit-ads/keywords`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * One campaign row read from campaign-service itself, with its CURRENT ETag (header first, body
   * second, as `adoptCampaign` takes it). Used where the asynchronous index could lag a write the
   * caller needs to see at once: a campaign adopted a moment ago, or a validator for `If-Match`.
   */
  public async getCampaign(req: Request, ref: CampaignServiceCampaignTarget): Promise<CampaignServiceCampaign> {
    logger.debug(req, 'get_campaign', 'Reading campaign row from campaign-service', { campaign_id: ref.campaignId });
    const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(req, 'LFX_V2_CAMPAIGN_SERVICE', campaignPath(ref), 'GET');
    // `adopted` is kept only as a literal `true`: the act dialog withholds Resume on it.
    return withAdoptedMarker({ ...response.data, etag: readEtag(response) ?? response.data.etag });
  }

  /**
   * The campaign's current configuration on its platform, compared field by field with what the
   * row recorded. A pure read upstream: nothing is written to the platform or the row. `signal`
   * aborts it when the browser that asked has gone (#7397), so it stops holding a platform read.
   */
  public async getCampaignSettings(req: Request, ref: CampaignServiceCampaignTarget, signal?: AbortSignal): Promise<CampaignServiceSettingsReadback> {
    logger.debug(req, 'get_campaign_settings', 'Reading campaign settings from campaign-service', { campaign_id: ref.campaignId });
    const path = `${campaignPath(ref)}/settings`;
    return signal
      ? this.microserviceProxy.proxyRequest<CampaignServiceSettingsReadback>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET', undefined, undefined, undefined, {
          signal,
        })
      : this.microserviceProxy.proxyRequest<CampaignServiceSettingsReadback>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET');
  }

  /**
   * One campaign's results per day (lfx-v2-campaign-service#1009), read live: over `range` (#7969), or campaign-service's
   * default 30 days.
   */
  public async getDailyPerformance(
    req: Request,
    ref: CampaignServiceCampaignTarget,
    range: DailyPerformanceRange | null
  ): Promise<CampaignServiceDailyPerformance> {
    logger.debug(req, 'get_daily_performance', 'Reading daily performance from campaign-service', { campaign_id: ref.campaignId });
    return this.microserviceProxy.proxyRequest<CampaignServiceDailyPerformance>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(ref)}/daily-performance`,
      'GET',
      range ? { start_date: range.startDate, end_date: range.endDate } : undefined
    );
  }

  /** A Meta campaign's ad sets with their delivery over `window`, read live. */
  public async listMetaAdSets(req: Request, ref: CampaignServiceCampaignTarget, window?: CampaignMetricsWindow): Promise<CampaignServiceMetaAdSets> {
    logger.debug(req, 'list_meta_ad_sets', 'Reading Meta ad sets from campaign-service', { campaign_id: ref.campaignId, window });
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaAdSets>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(ref)}/meta-ad-sets`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * The ads under ONE ad set of a Meta campaign with their delivery over `window`, read live.
   * A read: nothing is changed upstream (one ad is paused or resumed by `updateMetaAdStatus`). `truncated` says the listing
   * passed its page cap; delivery is never truncated.
   */
  public async listMetaAds(
    req: Request,
    params: CampaignServiceCampaignTarget & { adSetId: string },
    window?: CampaignMetricsWindow
  ): Promise<CampaignServiceMetaAds> {
    logger.debug(req, 'list_meta_ads', 'Reading Meta ads of an ad set from campaign-service', {
      campaign_id: params.campaignId,
      ad_set_id: params.adSetId,
      window,
    });
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaAds>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(params)}/meta-ad-sets/${encodePathSegment(params.adSetId)}/ads`,
      'GET',
      window ? { window } : undefined
    );
  }

  /** Meta's preview of one existing ad in one placement (lfx-v2-campaign-service#1132), read live. Its address may grant access: never log it. */
  public async getMetaAdPreview(
    req: Request,
    params: CampaignServiceCampaignTarget & { adSetId: string; adId: string },
    format: MetaAdPreviewFormat
  ): Promise<CampaignServiceMetaAdPreview> {
    logger.debug(req, 'get_meta_ad_preview', 'Reading a Meta ad preview from campaign-service', { campaign_id: params.campaignId, ad_id: params.adId, format });
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaAdPreview>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(params)}/meta-ad-sets/${encodePathSegment(params.adSetId)}/ads/${encodePathSegment(params.adId)}/preview`,
      'GET',
      { format }
    );
  }

  /**
   * Pause or resume ONE ad set of a Meta campaign.
   *
   * A dispatching write on a live paid campaign, guarded like the campaign status toggle: `If-Match`
   * carries the campaign ROW's ETag (upstream answers 428 without it and 412 when it is stale). The
   * ETag in the answer is taken off the response header, which the contract guarantees, as for the
   * toggle. It is the row's version UNCHANGED for most changes, but a NEW one when the call wrote or
   * cleared the recorded ad set's deliberate-pause record, so the caller must always adopt it.
   *
   * Failures are classified by `asLeverFailure`: 412/428 get their own codes and fixed messages; a
   * 503 that says the change is unconfirmed, and any failure nobody answered, become
   * `META_AD_SET_STATUS_UNCONFIRMED`; a 409 (including "the status WAS changed on Meta, but the
   * campaign changed meanwhile") passes through with campaign-service's own fixed sentence. Before
   * that, an answered 503 saying the status changed but its deliberate-pause RECORD "could not be
   * confirmed" becomes `META_AD_SET_PAUSE_RECORD_UNCONFIRMED`, so the UI asks for
   * `deliberately_paused` to be re-read rather than showing it as a definite failure.
   */
  public async updateMetaAdSetStatus(
    req: Request,
    params: CampaignServiceCampaignTarget & { adSetId: string; status: MetaAdSetStatus; etag: string }
  ): Promise<CampaignServiceMetaAdSetStatusChange> {
    return this.sendMetaStatusChange(req, `${campaignPath(params)}/meta-ad-sets/${encodePathSegment(params.adSetId)}/status`, params, {
      operation: 'update_meta_ad_set_status',
      unconfirmed: META_AD_SET_STATUS_UNCONFIRMED_OUTCOME,
      recordCode: META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
      recordMessage: META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
    });
  }

  /**
   * Pause or resume ONE ad of one ad set of a Meta campaign (`toggle-meta-ad-status`). The ad-set
   * lever's sibling with its guards, outcomes and failures, so it is sent and classified by the same
   * code, with the ad's own codes: `META_AD_STATUS_UNCONFIRMED` and `META_AD_PAUSE_RECORD_UNCONFIRMED`.
   */
  public async updateMetaAdStatus(
    req: Request,
    params: CampaignServiceCampaignTarget & { adSetId: string; adId: string; status: MetaAdSetStatus; etag: string }
  ): Promise<CampaignServiceMetaAdStatusChange> {
    const path = `${campaignPath(params)}/meta-ad-sets/${encodePathSegment(params.adSetId)}/ads/${encodePathSegment(params.adId)}/status`;
    return this.sendMetaStatusChange<CampaignServiceMetaAdStatusChange>(req, path, params, {
      operation: 'update_meta_ad_status',
      unconfirmed: META_AD_STATUS_UNCONFIRMED_OUTCOME,
      recordCode: META_AD_PAUSE_RECORD_UNCONFIRMED_CODE,
      recordMessage: META_AD_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
    });
  }

  /**
   * Add ONE ad to an ad set of a live Meta campaign (`add-meta-ad`, #7959). Sent once with the row's ETag as `If-Match`,
   * and never retried, because a repeat adds another ad. The answer's ETag is new when the add also paused a replaced ad.
   *
   * An answered failure that says the new ad exists (it could not be turned on, the replaced ad could not be paused, the
   * row changed meanwhile) becomes `META_AD_ADD_INCOMPLETE` whatever its status, so nobody adds it again. Every other one
   * is classified by `asLeverFailure`, a write that may have reached Meta as `META_AD_ADD_UNCONFIRMED`. So are a 409 whose
   * body never arrived and a success that does not name the new ad.
   */
  public async addMetaAd(req: Request, params: CampaignServiceCampaignTarget & { etag: string; ad: MetaAdAddContent }): Promise<CampaignServiceMetaAdAdd> {
    const operation = 'add_meta_ad';
    logger.debug(req, operation, 'Sending a new Meta ad to campaign-service', { campaign_id: params.campaignId, activate: params.ad.activate });
    const path = `${campaignPath(params)}/meta-ads`;
    let response: ApiResponse<CampaignServiceMetaAdAdd>;
    try {
      response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceMetaAdAdd>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        toCampaignServiceMetaAdAddBody(params.ad),
        { 'If-Match': params.etag },
        { timeoutMs: META_AD_ADD_TIMEOUT_MS }
      );
    } catch (error) {
      if (error instanceof MicroserviceError && upstreamAnswered(error)) {
        const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
        if (typeof upstreamMessage === 'string' && META_AD_ADD_EXISTS_MARKER.test(upstreamMessage)) {
          throw rewrap(error, operation, META_AD_ADD_INCOMPLETE_CODE, META_AD_ADD_INCOMPLETE_MESSAGE);
        }
      }
      // campaign-service can answer 409 after the ad exists, so a 409 whose body never arrived says nothing either way.
      if (error instanceof MicroserviceError && error.statusCode === 409 && !upstreamAnswered(error)) {
        throw rewrap(error, operation, META_AD_ADD_UNCONFIRMED_CODE, META_AD_ADD_UNCONFIRMED_OUTCOME.message);
      }
      throw asLeverFailure(error, operation, META_AD_ADD_UNCONFIRMED_OUTCOME);
    }
    // A success that does not name the new ad cannot be passed on as one, and a retry could add a second ad.
    const added: Partial<CampaignServiceMetaAdAdd> | null = response.data;
    if (typeof added?.ad_id !== 'string' || !META_AD_ID_PATTERN.test(added.ad_id)) {
      throw new MicroserviceError('Meta ad confirmation did not name the new ad', 502, META_AD_ADD_UNCONFIRMED_CODE, {
        operation,
        service: 'campaign_optimize_service',
        path,
        clientMessage: META_AD_ADD_UNCONFIRMED_OUTCOME.message,
      });
    }
    return { ...response.data, etag: readEtag(response) ?? response.data.etag };
  }

  /**
   * Bind a campaign that already exists on its ad platform to a brief. Nothing is created on the
   * platform; upstream reads the campaign under the project's own connection and writes the row.
   * Answers 201 with the new row and its ETag (header).
   *
   * Upstream's refusals (400 malformed or unsupported, 404 proven absent, 409 already bound or a
   * foreign account, 503 not verifiable) pass through with its fixed sentences. A failure nobody
   * answered may still have written the row, so it is reported as `CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED`.
   */
  public async adoptCampaign(
    req: Request,
    params: { projectSlug: string; briefId: string; platform: CampaignAdoptPlatform; platformCampaignId: string }
  ): Promise<CampaignServiceCampaign> {
    const path = `/projects/${encodePathSegment(params.projectSlug)}/briefs/${encodePathSegment(params.briefId)}/campaigns/adopt`;
    logger.debug(req, 'adopt_campaign', 'Sending campaign adoption to campaign-service', {
      brief_id: params.briefId,
      platform: params.platform,
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'POST', undefined, {
        platform: params.platform,
        platform_campaign_id: params.platformCampaignId,
      });
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      throw asUnconfirmedWriteFailure(error, 'adopt_campaign', CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED);
    }
  }

  /**
   * The project's briefs a campaign can be ADOPTED into: approved, paid-marketing, from the Query
   * Service (campaign-service exposes no brief list; `campaign_brief` is indexed instead).
   *
   * Filtered HERE, not with a query filter: an index filter on `status` is unverified, and a filter
   * that silently matched nothing would read as "no approved briefs".
   *
   * `delivery_type` follows campaign-service's index contract (`BriefDoc`,
   * `internal/infrastructure/indexer/contract.go`): a document indexed before the field existed keeps
   * its old shape, and an ABSENT field means "written before the widening", which for every such row
   * is paid-marketing with an empty stage. Email briefs exist only after the widening and always
   * publish `delivery_type` (the field has no `omitempty`). So an absent value or `'paid-marketing'` is
   * offered, and `'email'` or any other explicit value is not. `adopt-campaign` itself refuses a brief
   * of the wrong channel with 400.
   */
  public async listAdoptableBriefs(req: Request, projectSlug: string): Promise<CampaignAdoptableBrief[]> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A brief list requires the project it is scoped to.', {
        operation: 'list_adoptable_briefs',
        service: 'campaign_optimize_service',
      });
    }
    const docs = await this.readIndexedBriefs(req, projectSlug);
    const briefs = docs
      .filter(
        (d) => typeof d?.id === 'string' && d.id !== '' && d.status === 'approved' && (d.delivery_type === undefined || d.delivery_type === 'paid-marketing')
      )
      .map((d) => ({
        id: d.id,
        eventSlug: typeof d.event_slug === 'string' ? d.event_slug : '',
        programType: typeof d.program_type === 'string' ? d.program_type : '',
        platforms: Array.isArray(d.platforms) ? d.platforms.filter((p): p is string => typeof p === 'string') : [],
      }));
    logger.debug(req, 'list_adoptable_briefs', 'Filtered indexed briefs to approved paid briefs', { indexed: docs.length, adoptable: briefs.length });
    return briefs;
  }

  /**
   * The project's saved briefs planned from one event page, whatever slug each was filed under (#7859), from the Query
   * Service: campaign-service finds a brief only by its exact slug. The rule is `campaignEventBriefMatches`. The index
   * trails a write by a moment, so the caller still opens a match through campaign-service.
   */
  public async listEventBriefs(
    req: Request,
    projectSlug: string,
    eventUrl: string,
    deliveryType: CampaignDeliveryType,
    stage: string
  ): Promise<CampaignEventBriefMatch[]> {
    const docs = await this.readIndexedBriefs(req, projectSlug);
    const briefs = campaignEventBriefMatches(docs, eventUrl, deliveryType, stage);
    logger.debug(req, 'list_event_briefs', 'Matched indexed briefs on the event page address', { indexed: docs.length, matched: briefs.length });
    return briefs;
  }

  /** The positive keywords of a Reddit ad group or X line item, read live. Any other platform is upstream's 400. */
  public async getKeywordTargeting(req: Request, ref: CampaignServiceCampaignTarget): Promise<CampaignServiceKeywordTargeting> {
    logger.debug(req, 'get_keyword_targeting', 'Reading keyword targeting from campaign-service', { campaign_id: ref.campaignId });
    return this.microserviceProxy.proxyRequest<CampaignServiceKeywordTargeting>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(ref)}/keyword-targeting`,
      'GET'
    );
  }

  /**
   * Remove keywords from a Reddit or X campaign's keyword targeting.
   *
   * No `If-Match`: upstream persists nothing for this lever. Reddit instead requires the `revision`
   * the read returned and refuses (409) when the targeting changed since. The answer is POSITIONAL
   * (`results[i]` answers `keywords[i]`); one that cannot be read that way (another campaign's id, a
   * different number of results, or ANY entry naming a different keyword or criterion than the one
   * sent at its index) is refused as unconfirmed rather than passed on, because the removals may have
   * happened and nothing in such a body says which. Checking only the count would let a reordered or
   * substituted set show a keyword that was not removed as APPLIED.
   */
  public async removeKeywordTargeting(
    req: Request,
    params: CampaignServiceCampaignTarget & { keywords: KeywordTargetingRemovalItem[]; revision?: string }
  ): Promise<CampaignServiceKeywordTargetingRemovals> {
    const path = `${campaignPath(params)}/keyword-targeting/removals`;
    const body: { keywords: { keyword?: string; criterion_id?: string }[]; revision?: string } = {
      keywords: params.keywords.map((item) => (item.criterionId !== undefined ? { criterion_id: item.criterionId } : { keyword: item.keyword })),
    };
    if (params.revision !== undefined) {
      body.revision = params.revision;
    }
    logger.debug(req, 'remove_keyword_targeting', 'Sending keyword targeting removals to campaign-service', {
      campaign_id: params.campaignId,
      count: params.keywords.length,
    });

    let response: CampaignServiceKeywordTargetingRemovals;
    try {
      response = await this.microserviceProxy.proxyRequest<CampaignServiceKeywordTargetingRemovals>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        body
      );
    } catch (error) {
      throw asLeverFailure(error, 'remove_keyword_targeting', KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_OUTCOME);
    }

    const readable = response?.campaign_id === params.campaignId && Array.isArray(response.results) && response.results.length === params.keywords.length;
    // Every entry, not just the count. Compared exactly: campaign-service echoes each keyword and
    // criterion id as requested (it never trims or case-folds them), so any difference is a mismatch.
    const mismatchedIndex = readable ? response.results.findIndex((entry, i) => !answersRemovalItem(entry, params.keywords[i])) : -1;
    if (!readable || mismatchedIndex !== -1) {
      logger.warning(req, 'remove_keyword_targeting', 'Upstream answered with a result set that cannot be read positionally', {
        campaign_id: params.campaignId,
        echoed_campaign_id: response?.campaign_id,
        requested: params.keywords.length,
        returned: Array.isArray(response?.results) ? response.results.length : null,
        mismatched_index: mismatchedIndex === -1 ? null : mismatchedIndex,
      });
      throw new MicroserviceError('Keyword targeting removal confirmation did not match the request', 502, KEYWORD_TARGETING_REMOVAL_UNCONFIRMED_CODE, {
        operation: 'remove_keyword_targeting',
        service: 'campaign_optimize_service',
        path,
        clientMessage: KEYWORD_TARGETING_REMOVAL_OUTCOME_UNCONFIRMED,
      });
    }
    return response;
  }

  /**
   * Add positive keywords to a live Reddit campaign's keyword ad group (#7495, campaign-service `add-keyword-targeting`,
   * cs#891). The keywords arrive already normalized (`readRedditKeywordAddBody`), so campaign-service names exactly
   * these, in this order. The campaign row is read first and a campaign on any other platform is refused (400), so this
   * Reddit flag never opens upstream's X add.
   *
   * No `If-Match` and no revision: upstream persists nothing for this lever and serializes its writes per ad group
   * itself. A failure nobody answered, or an answered 503 that says the additions are unconfirmed, becomes
   * `REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE`. An answered 409 with one of campaign-service's known sentences gets its own
   * code (`redditKeywordAddConflictFor`), so the panel can word it without showing upstream text. An answer that cannot
   * be read positionally (another campaign, another count, or any result naming another keyword) is refused as
   * unconfirmed, because the keywords may have been added and nothing in such a body says which.
   */
  public async addRedditKeywordTargeting(
    req: Request,
    params: CampaignServiceCampaignTarget & { keywords: string[] }
  ): Promise<CampaignServiceKeywordTargetingAdditions> {
    const operation = 'add_reddit_keyword_targeting';
    const path = `${campaignPath(params)}/keyword-targeting/additions`;
    // The upstream operation also serves X behind campaign-service's own X gate. This route and its flag are Reddit's,
    // so the campaign row is read first and anything else is refused before the write.
    const campaign = await this.getCampaign(req, params);
    if (campaign.platform !== 'reddit-ads') {
      throw ServiceValidationError.forField('campaignId', 'Keywords can be added here only to a Reddit campaign.', {
        operation,
        service: 'campaign_optimize_service',
        path,
      });
    }
    logger.debug(req, operation, 'Sending keyword additions to campaign-service', { campaign_id: params.campaignId, count: params.keywords.length });

    let response: CampaignServiceKeywordTargetingAdditions;
    try {
      response = await this.microserviceProxy.proxyRequest<CampaignServiceKeywordTargetingAdditions>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'POST', undefined, {
        keywords: params.keywords,
      });
    } catch (error) {
      const failure = asLeverFailure(error, operation, REDDIT_KEYWORD_ADD_UNCONFIRMED_OUTCOME);
      if (failure === error && error instanceof MicroserviceError && error.statusCode === 409 && upstreamAnswered(error)) {
        const known = redditKeywordAddConflictFor((error.errorBody as { message?: unknown } | undefined)?.message);
        if (known) {
          throw rewrap(error, operation, known.code, known.message);
        }
      }
      throw failure;
    }

    if (!redditKeywordAddAnswerReadable(params.campaignId, params.keywords, response)) {
      logger.warning(req, operation, 'Upstream answered with a result set that cannot be read positionally', {
        campaign_id: params.campaignId,
        echoed_campaign_id: response?.campaign_id,
        requested: params.keywords.length,
        returned: Array.isArray(response?.results) ? response.results.length : null,
      });
      throw new MicroserviceError('Keyword addition confirmation did not match the request', 502, REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE, {
        operation,
        service: 'campaign_optimize_service',
        path,
        clientMessage: REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
      });
    }
    return response;
  }

  /**
   * Add keywords to an ad group of a live Google Ads Search campaign (G28, #7543; campaign-service `add-keyword-targeting`
   * with `keyword_entries`, cs#926). The entries arrive already normalized (`readGoogleKeywordAddBody`), so
   * campaign-service answers exactly these, in this order. The campaign row is read first and a campaign on any other
   * platform is refused (400), so this Google flag never opens the X or Reddit add.
   *
   * No `If-Match`: upstream persists nothing for this lever. A failure nobody answered, or an answered 503 that says the
   * additions are unconfirmed, becomes `GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE`. An answered 409 with one of
   * campaign-service's known sentences gets its own code (`googleKeywordAddConflictFor`). An answer that cannot be read
   * positionally is refused as unconfirmed, because keywords may have been added and nothing in such a body says which.
   */
  public async addGoogleKeywords(
    req: Request,
    params: CampaignServiceCampaignTarget & { adGroupId?: string; entries: GoogleKeywordAddEntry[] }
  ): Promise<CampaignServiceKeywordTargetingAdditions> {
    const operation = 'add_google_keywords';
    const path = `${campaignPath(params)}/keyword-targeting/additions`;
    const campaign = await this.getCampaign(req, params);
    if (campaign.platform !== 'google-ads') {
      throw ServiceValidationError.forField('campaignId', 'Keywords can be added here only to a Google Ads campaign.', {
        operation,
        service: 'campaign_optimize_service',
        path,
      });
    }
    logger.debug(req, operation, 'Sending Google keyword additions to campaign-service', { campaign_id: params.campaignId, count: params.entries.length });

    let response: CampaignServiceKeywordTargetingAdditions;
    try {
      response = await this.microserviceProxy.proxyRequest<CampaignServiceKeywordTargetingAdditions>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'POST', undefined, {
        keyword_entries: params.entries.map(googleKeywordAdditionInput),
        ...(params.adGroupId ? { ad_group_id: params.adGroupId } : {}),
      });
    } catch (error) {
      const failure = asLeverFailure(error, operation, GOOGLE_KEYWORD_ADD_UNCONFIRMED_OUTCOME);
      if (failure === error && error instanceof MicroserviceError && error.statusCode === 409 && upstreamAnswered(error)) {
        const known = googleKeywordAddConflictFor((error.errorBody as { message?: unknown } | undefined)?.message);
        if (known) {
          throw rewrap(error, operation, known.code, known.message);
        }
      }
      throw failure;
    }

    if (!googleKeywordAddAnswerReadable(params.campaignId, params.entries, response)) {
      logger.warning(req, operation, 'Upstream answered with a result set that cannot be read positionally', {
        campaign_id: params.campaignId,
        echoed_campaign_id: response?.campaign_id,
        requested: params.entries.length,
        returned: Array.isArray(response?.results) ? response.results.length : null,
      });
      throw new MicroserviceError('Keyword addition confirmation did not match the request', 502, GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE, {
        operation,
        service: 'campaign_optimize_service',
        path,
        clientMessage: GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
      });
    }
    return response;
  }

  /**
   * A Google Search campaign's negatives (G29, #7573; campaign-service `get-google-campaign-negatives`, cs#961): its
   * campaign-level negative keywords and the shared negative keyword lists attached to it, read live from Google. The
   * campaign row is read first and any other platform is refused (400). A failure passes through as campaign-service
   * answered it.
   */
  public async getGoogleNegatives(req: Request, ref: CampaignServiceCampaignTarget): Promise<CampaignServiceGoogleCampaignNegatives> {
    await this.requireGoogleCampaign(req, ref, 'get_google_negatives');
    logger.debug(req, 'get_google_negatives', 'Reading Google negatives from campaign-service', { campaign_id: ref.campaignId });
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleCampaignNegatives>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(ref)}/google-negatives`,
      'GET'
    );
  }

  /**
   * Remove negative keyword criteria from a live Google Search campaign (G29, #7573; `remove-google-negative-keywords`,
   * cs#961). No `If-Match`: upstream persists nothing for this lever. A failure nobody answered, or an answered 503 that
   * says the change is unconfirmed, becomes `GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE`. An answer that cannot be read
   * positionally (`results[i]` answers `criterionIds[i]`) is refused as unconfirmed, since criteria may have been removed
   * and nothing in such a body says which.
   */
  public async removeGoogleNegativeKeywords(
    req: Request,
    params: CampaignServiceCampaignTarget & { criterionIds: string[] }
  ): Promise<CampaignServiceGoogleNegativeKeywordRemovals> {
    const operation = 'remove_google_negative_keywords';
    const path = `${campaignPath(params)}/negative-keywords/removals`;
    await this.requireGoogleCampaign(req, params, operation);
    let response: CampaignServiceGoogleNegativeKeywordRemovals;
    try {
      response = await this.microserviceProxy.proxyRequest<CampaignServiceGoogleNegativeKeywordRemovals>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        {
          criterion_ids: params.criterionIds,
        }
      );
    } catch (error) {
      throw asLeverFailure(error, operation, GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_OUTCOME);
    }
    if (!googleNegativeRemovalAnswerReadable(params.campaignId, params.criterionIds, response)) {
      throw unreadableGoogleNegativeEdit(req, operation, path, params.campaignId, params.criterionIds.length, response);
    }
    return response;
  }

  /**
   * Attach and detach shared negative keyword lists on a live Google Search campaign (G29, #7573;
   * `change-google-shared-negative-lists`, cs#961). campaign-service requires global_marketing_ops for it (403), since the
   * lists belong to the Google Ads account every foundation shares. Failures and unreadable answers are classified as for
   * the removal; the answer lists the attaches in request order, then the detaches.
   */
  public async changeGoogleSharedNegativeLists(
    req: Request,
    params: CampaignServiceCampaignTarget & { attach: string[]; detach: string[] }
  ): Promise<CampaignServiceGoogleSharedNegativeListChanges> {
    const operation = 'change_google_shared_negative_lists';
    const path = `${campaignPath(params)}/shared-negative-lists`;
    await this.requireGoogleCampaign(req, params, operation);
    let response: CampaignServiceGoogleSharedNegativeListChanges;
    try {
      response = await this.microserviceProxy.proxyRequest<CampaignServiceGoogleSharedNegativeListChanges>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        {
          attach: params.attach,
          detach: params.detach,
        }
      );
    } catch (error) {
      throw asLeverFailure(error, operation, GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_OUTCOME);
    }
    if (!googleSharedListChangeAnswerReadable(params.campaignId, params, response)) {
      throw unreadableGoogleNegativeEdit(req, operation, path, params.campaignId, params.attach.length + params.detach.length, response);
    }
    return response;
  }

  /**
   * A live Google Ads campaign's bidding (G27, #7572; campaign-service `get-google-bid-strategy`, cs#957): the strategy,
   * its target, whether a portfolio strategy governs it, and the strategies a change may set on its channel.
   */
  public async getGoogleBidStrategy(req: Request, ref: CampaignServiceCampaignTarget): Promise<CampaignServiceGoogleBidStrategy> {
    logger.debug(req, 'get_google_bid_strategy', 'Reading the Google bid strategy from campaign-service', { campaign_id: ref.campaignId });
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleBidStrategy>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `${campaignPath(ref)}/google-bid-strategy`,
      'GET'
    );
  }

  /**
   * Change a live Google Ads campaign's bid strategy and target (G27, #7572; campaign-service `update-google-bid-strategy`,
   * cs#957). The change arrives already checked by the card's rules (`readGoogleBidStrategyBody`); campaign-service applies
   * the channel's strategy set. The campaign row is read first and a campaign on any other platform is refused (400), so
   * this Google flag opens nothing elsewhere.
   *
   * No `If-Match`: upstream persists nothing for this lever. A failure nobody answered, or an answered 503 that says the
   * change is unconfirmed, becomes `GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE`.
   */
  public async updateGoogleBidStrategy(
    req: Request,
    params: CampaignServiceCampaignTarget & Omit<GoogleBidStrategyUpdateRequest, 'briefId'>
  ): Promise<CampaignServiceGoogleBidStrategy> {
    const operation = 'update_google_bid_strategy';
    const path = `${campaignPath(params)}/google-bid-strategy`;
    const campaign = await this.getCampaign(req, params);
    if (campaign.platform !== 'google-ads') {
      throw ServiceValidationError.forField('campaignId', 'The bid strategy can be changed here only on a Google Ads campaign.', {
        operation,
        service: 'campaign_optimize_service',
        path,
      });
    }
    logger.debug(req, operation, 'Sending a Google bid strategy change to campaign-service', { campaign_id: params.campaignId, strategy: params.strategy });
    try {
      return await this.microserviceProxy.proxyRequest<CampaignServiceGoogleBidStrategy>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        undefined,
        googleBidStrategyRequestBody(params)
      );
    } catch (error) {
      throw asLeverFailure(error, operation, GOOGLE_BID_STRATEGY_UNCONFIRMED_OUTCOME);
    }
  }

  /**
   * A Reddit campaign's recorded ad groups and ads (`list-reddit-entities`, cs#911), each with Reddit's configured status
   * and whether LFX holds it paused on purpose. A read. The response's ETag header (the campaign row's version when it was
   * read) is carried in the body as `etag` for reference only: the Optimize tab sends each lever its row's own validator,
   * never this one. A failure is answered with a fixed
   * sentence (`asRedditEntitiesReadFailure`), never campaign-service's own, which names its env var.
   */
  public async listRedditEntities(req: Request, ref: CampaignServiceCampaignTarget): Promise<CampaignServiceRedditEntities> {
    const operation = 'list_reddit_entities';
    logger.debug(req, operation, 'Reading Reddit ad groups and ads from campaign-service', { campaign_id: ref.campaignId });
    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceRedditEntities>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `${campaignPath(ref)}/reddit-entities`,
        'GET'
      );
      return { ...response.data, etag: readEtag(response) ?? undefined };
    } catch (error) {
      throw asRedditEntitiesReadFailure(error, operation);
    }
  }

  /**
   * Pause or resume ONE ad group or ad of a Reddit campaign (`toggle-reddit-ad-group-status` / `toggle-reddit-ad-status`,
   * cs#908). Guarded like the Meta levers: the campaign row's ETag goes as `If-Match` (428 without it, 412 when stale),
   * and the answer's ETag header is the row's version after the call (new when the deliberate-pause record changed).
   *
   * Failures are classified by `asLeverFailure` with the Reddit marker: a write that may have reached Reddit becomes
   * `REDDIT_ENTITY_STATUS_UNCONFIRMED`. After that, an answered 503 saying Reddit holds the status but the pause record
   * "could not be confirmed" (or failed) becomes `REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED`: partially applied. Every
   * other answer, a 409 included, keeps campaign-service's own fixed sentence.
   */
  public async updateRedditEntityStatus(
    req: Request,
    params: CampaignServiceCampaignTarget & { kind: RedditEntityKind; entityId: string; status: RedditEntityRequestedStatus; etag: string }
  ): Promise<CampaignServiceRedditEntityStatusChange> {
    const operation = params.kind === 'ad_group' ? 'update_reddit_ad_group_status' : 'update_reddit_ad_status';
    const path = `${campaignPath(params)}/${redditEntityStatusPathSegment(params.kind)}/${encodePathSegment(params.entityId)}/status`;
    logger.debug(req, operation, 'Sending a Reddit entity status change to campaign-service', {
      campaign_id: params.campaignId,
      entity_id: params.entityId,
      status: params.status,
    });
    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceRedditEntityStatusChange>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        { status: params.status },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      const failure = asLeverFailure(error, operation, REDDIT_ENTITY_STATUS_UNCONFIRMED_OUTCOME);
      if (failure === error && error instanceof MicroserviceError && error.statusCode === 503 && upstreamAnswered(error)) {
        const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
        if (typeof upstreamMessage === 'string' && REDDIT_ENTITY_PAUSE_RECORD_MARKER.test(upstreamMessage)) {
          throw rewrap(error, operation, REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE, REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED);
        }
      }
      throw failure;
    }
  }

  /**
   * Change ONE Reddit ad's creative (`change-reddit-ad-creative`, linuxfoundation/lfx-v2-campaign-service#950):
   * campaign-service authors a new image post (comments off, no display URL) and points the ad at it. Guarded like the
   * status levers: the campaign row's ETag goes as `If-Match`, and the answer's ETag header is the row's version after
   * the call (new only when the row records the ad's post).
   *
   * Failures are classified by `asLeverFailure`: a write that may have reached Reddit (campaign-service's "UNCONFIRMED"
   * 503s, or no answer at all) becomes `REDDIT_AD_CREATIVE_UNCONFIRMED`. Every other answer keeps campaign-service's own
   * sentence, including a 409 or 503 saying the creative WAS changed on Reddit, which the panel reads as partial.
   */
  public async changeRedditAdCreative(
    req: Request,
    params: CampaignServiceCampaignTarget & { adId: string; change: RedditAdCreativeChange; etag: string }
  ): Promise<CampaignServiceRedditAdCreativeChange> {
    const operation = 'change_reddit_ad_creative';
    const path = `${campaignPath(params)}/reddit-ads/${encodePathSegment(params.adId)}/creative`;
    // Ids and which fields are sent only: never the headline or URLs.
    logger.debug(req, operation, 'Sending a Reddit ad creative change to campaign-service', {
      campaign_id: params.campaignId,
      ad_id: params.adId,
      image_asset: params.change.imageAssetId !== undefined,
      click_url_supplied: params.change.clickUrl !== undefined,
    });
    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceRedditAdCreativeChange>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        toCampaignServiceRedditAdCreativeBody(params.change),
        { 'If-Match': params.etag }
      );
      // An empty or JSON-null 200 still returns: the missing answer is classified as unconfirmed by
      // `redditAdCreativeSuccessOutcome`, never as a failure, since Reddit may already have changed the ad.
      return { ...response.data, etag: readEtag(response) ?? response.data?.etag };
    } catch (error) {
      throw asLeverFailure(error, operation, REDDIT_AD_CREATIVE_UNCONFIRMED_OUTCOME);
    }
  }

  /** Every indexed brief of the project. A listing cut short is an error, never a shorter list. */
  private readIndexedBriefs(req: Request, projectSlug: string): Promise<CampaignServiceBriefIndexDoc[]> {
    return fetchAllQueryResources<CampaignServiceBriefIndexDoc>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CampaignServiceBriefIndexDoc>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'campaign_brief',
          parent: `project:${projectSlug}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  /**
   * Sends one ad-set or ad status change with the row's ETag as `If-Match`, and classifies its
   * failure: `asLeverFailure` first, then an answered 503 that says only the deliberate-pause record
   * "could not be confirmed" becomes `kind.recordCode`, so the UI asks for it to be re-read.
   */
  private async sendMetaStatusChange<T extends CampaignServiceMetaAdSetStatusChange>(
    req: Request,
    path: string,
    params: { campaignId: string; adSetId: string; adId?: string; status: MetaAdSetStatus; etag: string },
    kind: { operation: string; unconfirmed: CampaignLeverUnconfirmedOutcome; recordCode: string; recordMessage: string }
  ): Promise<T> {
    logger.debug(req, kind.operation, 'Sending a Meta status change to campaign-service', {
      campaign_id: params.campaignId,
      ad_set_id: params.adSetId,
      ad_id: params.adId,
      status: params.status,
    });
    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<T>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        { status: params.status },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      const failure = asLeverFailure(error, kind.operation, kind.unconfirmed);
      if (failure === error && error instanceof MicroserviceError && error.statusCode === 503 && upstreamAnswered(error)) {
        const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
        if (typeof upstreamMessage === 'string' && META_AD_SET_PAUSE_RECORD_UNCONFIRMED_MARKER.test(upstreamMessage)) {
          throw rewrap(error, kind.operation, kind.recordCode, kind.recordMessage);
        }
      }
      throw failure;
    }
  }

  /** Reads the campaign row and refuses (400) any campaign not on Google Ads, so this Google flag opens nothing else. */
  private async requireGoogleCampaign(req: Request, ref: CampaignServiceCampaignTarget, operation: string): Promise<void> {
    const campaign = await this.getCampaign(req, ref);
    if (campaign.platform !== 'google-ads') {
      throw ServiceValidationError.forField('campaignId', 'Negatives can be edited here only on a Google Ads campaign.', {
        operation,
        service: 'campaign_optimize_service',
        path: campaignPath(ref),
      });
    }
  }
}

/**
 * Whether a removal result names the item sent at its index, compared on the field the REQUEST
 * used: the same criterion id on X, the same keyword on Reddit. The other field is not required to
 * be absent. campaign-service's `keyword-targeting-removal-result` declares both as optional and
 * neither as exclusive; today the X adapter fills only `criterion_id` and the Reddit adapter only
 * `keyword`, but an X result that also echoed the keyword text would still answer its criterion,
 * and refusing it would turn every successful removal into a 502. A non-object entry names nothing.
 */
function answersRemovalItem(entry: CampaignServiceKeywordTargetingRemovalResult | null | undefined, sent: KeywordTargetingRemovalItem): boolean {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  if (sent.criterionId !== undefined) {
    return entry.criterion_id === sent.criterionId;
  }
  return entry.keyword === sent.keyword;
}

/** `/projects/{p}/briefs/{b}/campaigns/{c}`, every segment encoded. */
function campaignPath(ref: CampaignServiceCampaignTarget): string {
  return `/projects/${encodePathSegment(ref.projectSlug)}/briefs/${encodePathSegment(ref.briefId)}/campaigns/${encodePathSegment(ref.campaignId)}`;
}

/**
 * The error a failed lever write should surface, so the UI can branch on `code` alone.
 *
 * - An ANSWERED 412 (stale ETag) or 428 (no ETag) gets its own code and a fixed "nothing was
 *   changed" message; `getCodeForStatus` would otherwise collapse both to `CLIENT_ERROR`. Only
 *   campaign-service's own answer (its JSON error envelope, `upstreamAnswered`) proves the write was
 *   refused before dispatch, so these are mapped inside the answered branch.
 * - An ANSWERED 503 whose message matches the lever's unconfirmed marker gets the lever's
 *   UNCONFIRMED code and message. campaign-service answers 503 for both a definite and an
 *   unconfirmed failure and tells them apart only in the message (see `campaign-keyword-actions.ts`).
 * - A failure nobody answered (transport, timeout, a gateway 5xx, 408) may have reached the platform,
 *   so it is UNCONFIRMED too. So is an unanswered 412 or 428: a gateway or proxy page carrying that
 *   status says nothing about whether campaign-service dispatched the write, and calling it a
 *   definite no-op could invite a duplicate change. Any other unanswered 4xx never reached the
 *   service and passes through.
 * - Every other answer, a definite 503 included, passes through with campaign-service's own fixed
 *   sentence; its service code never puts platform text in a client message.
 *
 * `message` keeps the original cause for the log; only the client-facing text is replaced.
 */
export function asLeverFailure(error: unknown, operation: string, unconfirmed: CampaignLeverUnconfirmedOutcome): unknown {
  if (!(error instanceof MicroserviceError)) {
    return error;
  }
  if (upstreamAnswered(error)) {
    if (error.statusCode === 412) {
      return rewrap(error, operation, CAMPAIGN_ETAG_STALE_CODE, CAMPAIGN_ETAG_STALE_MESSAGE);
    }
    if (error.statusCode === 428) {
      return rewrap(error, operation, CAMPAIGN_ETAG_REQUIRED_CODE, CAMPAIGN_ETAG_REQUIRED_MESSAGE);
    }
    const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
    if (error.statusCode === 503 && typeof upstreamMessage === 'string' && unconfirmed.marker.test(upstreamMessage)) {
      return rewrap(error, operation, unconfirmed.code, unconfirmed.message);
    }
    return error;
  }
  const unansweredMayHaveDispatched = error.statusCode === 408 || error.statusCode === 412 || error.statusCode === 428;
  if (error.statusCode >= 400 && error.statusCode < 500 && !unansweredMayHaveDispatched) {
    return error;
  }
  return rewrap(error, operation, unconfirmed.code, unconfirmed.message);
}

/**
 * The error a failed audience read should surface: a fixed message per status, so campaign-service's
 * own sentence never reaches the browser and the UI can branch on `code` alone.
 *
 * Only campaign-service's own answer (`upstreamAnswered`) earns a specific code: 404 is "no
 * connection for the platform", 409 campaigns that cannot be read together (campaign-service's
 * `conflict-error` carries no `reason` on these reads, so the message names every cause), 503 a
 * read the platform did not confirm (rate-limited, unreachable, partial), and 400 a read switched
 * off in this environment, or a connection that is inactive or has no ad account. Everything else, answered or
 * not (an auth refusal, a server error, a gateway page, a transport failure), keeps its status and
 * the code that status maps to, with a generic message.
 */
export function asAudienceReadFailure(error: unknown, operation: string): unknown {
  if (!(error instanceof MicroserviceError)) {
    return error;
  }
  if (upstreamAnswered(error)) {
    switch (error.statusCode) {
      case 404:
        return rewrap(error, operation, CAMPAIGN_AUDIENCE_NO_CONNECTION_CODE, CAMPAIGN_AUDIENCE_NO_CONNECTION_MESSAGE);
      case 409:
        return rewrap(error, operation, CAMPAIGN_AUDIENCE_CONFLICT_CODE, CAMPAIGN_AUDIENCE_CONFLICT_MESSAGE);
      case 503:
        return rewrap(error, operation, CAMPAIGN_AUDIENCE_UNAVAILABLE_CODE, CAMPAIGN_AUDIENCE_UNAVAILABLE_MESSAGE);
      case 400:
        return rewrap(error, operation, CAMPAIGN_AUDIENCE_NOT_ENABLED_CODE, CAMPAIGN_AUDIENCE_NOT_ENABLED_MESSAGE);
    }
  }
  return rewrap(error, operation, getCodeForStatus(error.statusCode), CAMPAIGN_AUDIENCE_FAILED_MESSAGE);
}

/**
 * The error a failed Reddit entity list read should surface, in fixed words so campaign-service's sentence (which names
 * its env var on a flag-off 400) never reaches the browser. Only campaign-service's own answer earns a specific code:
 * 400 is the flag off (`REDDIT_ENTITY_DISABLED_MARKER`) or not a Reddit campaign, 404 a missing campaign or Reddit connection, 409 a
 * campaign or connection that cannot be read together. Everything else keeps its status and the code that status maps
 * to, with a generic message.
 */
export function asRedditEntitiesReadFailure(error: unknown, operation: string): unknown {
  if (!(error instanceof MicroserviceError)) {
    return error;
  }
  if (upstreamAnswered(error)) {
    const upstreamMessage = (error.errorBody as { message?: unknown } | undefined)?.message;
    switch (error.statusCode) {
      case 400: {
        const known =
          typeof upstreamMessage === 'string' && REDDIT_ENTITY_DISABLED_MARKER.test(upstreamMessage)
            ? REDDIT_ENTITIES_READ_FAILURES.disabled
            : REDDIT_ENTITIES_READ_FAILURES.refused;
        return rewrap(error, operation, known.code, known.message);
      }
      case 404:
        return rewrap(error, operation, REDDIT_ENTITIES_READ_FAILURES.notFound.code, REDDIT_ENTITIES_READ_FAILURES.notFound.message);
      case 409:
        return rewrap(error, operation, REDDIT_ENTITIES_READ_FAILURES.conflict.code, REDDIT_ENTITIES_READ_FAILURES.conflict.message);
    }
  }
  return rewrap(error, operation, getCodeForStatus(error.statusCode), REDDIT_ENTITIES_READ_FAILURES.failed.message);
}

/** The error for a negatives write whose answer cannot be read positionally: unconfirmed, after logging what came back. */
function unreadableGoogleNegativeEdit(
  req: Request,
  operation: string,
  path: string,
  campaignId: string,
  requested: number,
  response: { campaign_id?: unknown; results?: unknown } | null | undefined
): MicroserviceError {
  logger.warning(req, operation, 'Upstream answered with a result set that cannot be read positionally', {
    campaign_id: campaignId,
    echoed_campaign_id: response?.campaign_id,
    requested,
    returned: Array.isArray(response?.results) ? response.results.length : null,
  });
  return new MicroserviceError('Google negatives confirmation did not match the request', 502, GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE, {
    operation,
    service: 'campaign_optimize_service',
    path,
    clientMessage: GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED,
  });
}

function rewrap(error: MicroserviceError, operation: string, code: string, clientMessage: string): MicroserviceError {
  return new MicroserviceError(error.message, error.statusCode, code, {
    operation,
    service: error.service,
    path: error.path,
    errorBody: error.errorBody,
    originalMessage: error.originalMessage,
    originalError: error,
    transportFailure: error.transportFailure,
    clientMessage,
  });
}
