// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_BID_OUTCOME_UNCONFIRMED,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
  CAMPAIGN_TWITTER_WEB_EVENT_TAG_ENV,
  CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED,
  CAMPAIGN_CREATE_STALE_BRIEF_MESSAGE,
  CAMPAIGN_DELIVERY_TYPES,
  CAMPAIGN_SEND_STAGES,
  LF_OWNED_EMAIL_LINK_DOMAINS,
  CAMPAIGN_FUNNEL_STAGE_OPTIONS,
  CAMPAIGN_SERVICE_MULTI_CAMPAIGN_CAPABLE_PLATFORMS,
  CAMPAIGN_TACTIC_OPTIONS,
  CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN,
  CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO_REFUSAL_PATTERN,
  CAMPAIGN_SERVICE_REDDIT_TARGETING_REFUSAL_PATTERN,
  CAMPAIGN_SERVICE_STALE_BRIEF_REFUSAL_PATTERN,
  CAMPAIGN_GOALS,
  CAMPAIGN_NEGATIVE_KEYWORD_OUTCOMES,
  CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNCONFIRMED,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_ADOPTED_REFUSAL_REASON,
  CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE,
  CAMPAIGN_RESUME_REFUSED_CODE,
  campaignResumeRefusedAdoptedMessage,
  campaignResumeRefusedMessage,
  COUNTRIES,
  GOOGLE_ADS_MAX_CALLOUTS,
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  GOOGLE_ADS_MAX_SITELINKS,
  GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES,
  GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES,
  GOOGLE_CAMPAIGN_CHANNELS,
  GOOGLE_CAMPAIGN_CHANNELS_REQUIRING_FLAG,
  GOOGLE_CAMPAIGN_CHANNEL_LABELS,
  GOOGLE_VIDEO_CREATE_SUPPORTED,
  GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON,
  googleAdsBoundExtensionText,
  googleAdsToLower,
  googleAdsTrimSpace,
  CREATIVE_ASSET_DOCUMENT_MIME_TYPE,
  CREATIVE_ASSET_VIDEO_MIME_TYPE,
  isCreativeAssetMimeType,
  isGoogleAdsServableUrl,
  JOB_LOST_MESSAGE,
  MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH,
  MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
  LINKEDIN_AD_ACCOUNT_ID_PATTERN,
  CAMPAIGN_BRIEF_STORED_COPY_FIELDS,
  CAMPAIGN_BRIEF_TYPED_COPY,
  LINKEDIN_SCHEDULE_UPDATE_PLATFORM,
  REDDIT_TARGETING_SEARCH_LIMIT,
} from '@lfx-one/shared/constants';
import { encodePathSegment } from '../helpers/url-validation';
import { normalizeTwitterWebEventTag, twitterWebsiteConversionsDeployment } from '@lfx-one/shared/utils/campaign-twitter-event-goal.utils';
import { parseNegativeKeywordInput } from '@lfx-one/shared/utils/campaign.utils';
import { coerceCampaignEventDetails } from '@lfx-one/shared/utils/campaign-event-details.utils';
import { withAdoptedMarker } from '@lfx-one/shared/utils/campaign-optimize.utils';
import { campaignReusedCampaignFacts } from '@lfx-one/shared/utils/campaign-reused-campaign.utils';
import { hubspotEventSearchTerm, relatedEventCampaigns } from '@lfx-one/shared/utils/campaign-hubspot-event-match.utils';
import { metaTargetingSearchAllowed } from '@lfx-one/shared/utils/campaign-meta-detailed-targeting.utils';
import { canonicalHttpUrl } from '@lfx-one/shared/utils/url.utils';
import { restoreGoogleStructuredSnippets } from '@lfx-one/shared/utils/campaign-google-extensions.utils';
import { isCreativeAssetRole } from '@lfx-one/shared/utils/campaign-creative-asset-role.utils';
import { campaignScheduleUpdateCopy } from '@lfx-one/shared/utils/campaign-schedule-update.utils';
import { REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED } from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import {
  briefMergeRefusal,
  briefPlatformOverlap,
  briefTypedSectionReplaced,
  definedFields,
  mergeBriefPlatforms,
} from '@lfx-one/shared/utils/campaign-brief-merge.utils';
import {
  emailLinkDestinations,
  escapeHtml,
  extractHttpLinks,
  hasVisibleHtmlText,
  sanitizeDisplayText,
  stripResourceLoadingHtml,
} from '@lfx-one/shared/utils/html-utils';
import type {
  TwitterWebsiteConversionsDeployment,
  ApiResponse,
  BriefMetrics,
  CampaignAudience,
  CampaignBriefApproveResult,
  CampaignBriefLoadResult,
  CampaignBriefMergeRequest,
  CampaignBriefOutput,
  CampaignBidUpdateParams,
  LinkedInTargetingUpdateParams,
  RedditTargetingUpdateParams,
  CampaignServiceRedditCampaignTargetingRead,
  CampaignBriefPersistResult,
  CampaignBudgetUpdateParams,
  CampaignDeliveryType,
  CampaignEventDetails,
  CampaignGoal,
  CampaignIndexDoc,
  CampaignJobStatus,
  CampaignKeyword,
  CampaignListResult,
  CampaignMetricsWindow,
  CampaignNegativeKeywordResult,
  CampaignNegativeKeywordsParams,
  CampaignNegativeKeywordsResult,
  CampaignPlatform,
  CampaignPlatformResult,
  CampaignCreateAnother,
  CampaignFunnelStage,
  CampaignTactic,
  CampaignProgramType,
  CampaignServiceAccountMonitor,
  CampaignServiceMonitorScope,
  CampaignServiceAudience,
  CampaignServiceCampaign,
  CampaignServiceAdStrength,
  CampaignServiceCreativePerformance,
  CampaignServiceConversionPerformance,
  CampaignServiceConversionsByAction,
  CampaignServiceSearchTerms,
  CampaignServiceCampaignMetrics,
  CampaignServiceCampaignResolution,
  CampaignServiceAccessibleAccounts,
  CampaignServiceGoogleAdsConversionActions,
  CampaignServiceGoogleAdsGeoTargetSuggestions,
  CampaignServiceGoogleAdsAudiences,
  CampaignServiceGoogleAdsSharedNegativeKeywordLists,
  CampaignServiceGoogleAdsUserLists,
  CampaignServiceMetaCustomAudiences,
  CampaignServiceRedditCustomAudiences,
  CampaignServiceRedditRetargetingAudience,
  CampaignServiceRedditRetargetingAudienceCreate,
  CampaignServiceRedditPixels,
  CampaignServiceLinkedInAudiences,
  CampaignServiceLinkedInConversions,
  CampaignServiceLinkedInLeadForms,
  LinkedInTargetingSearchFacet,
  CampaignServiceMetaLeadForms,
  CampaignServiceMetaAudienceEstimate,
  CampaignServiceMetaInstagramAccounts,
  CampaignServiceMetaPixels,
  CampaignServiceMetaSpendingLimit,
  CampaignServiceMetaPublisherBlockLists,
  CampaignServiceMetaCustomConversions,
  CampaignServiceLinkedInAdsCreateAccount,
  CampaignServiceConnection,
  CampaignServiceCreateResult,
  CampaignSendWorkflowRequest,
  CampaignSendWorkflowResult,
  CampaignServiceSendWorkflowResult,
  CampaignServiceCreativeAsset,
  CampaignServiceCreativeAssetList,
  CampaignServiceCreativeAssetPlan,
  CampaignServiceEmailHeroImage,
  CampaignServiceHubSpotCampaign,
  CampaignServiceHubSpotCampaigns,
  CampaignServiceHubSpotEventSearch,
  CampaignServiceHubSpotEmailMonitor,
  CampaignServiceKeywordActionInput,
  CampaignServiceKeywordActions,
  CampaignServiceKeywords,
  CampaignServiceMicrosoftKeywords,
  CampaignServiceMonitorProvider,
  CampaignServiceNegativeKeywordInput,
  CampaignServiceNegativeKeywordResult,
  CampaignServiceNegativeKeywords,
  CampaignSitelink,
  CampaignToggleStatus,
  CampaignEmailHeroImage,
  CampaignEmailHeroImageMimeType,
  CreativeAssetLibrary,
  CreativeAssetMimeType,
  CreativeAssetRole,
  CreativeAssetUploadMimeType,
  CreativeAssetPlan,
  CreativeAssetUploadResult,
  CreativeSlotAssignment,
  CreativeSlotGap,
  GenerateEmailCopyResult,
  GoogleAdsAudienceReadType,
  HubSpotEmailSearchResult,
  HubSpotMarketingEmail,
  KeywordActionPlatform,
  LinkedInBriefCopy,
  LinkedInCreateAccountRead,
  ListAudiencesResult,
  LinkedInCreativeVariant,
  MetaAdVariant,
  MetaBriefCopy,
  MicrosoftKeywordsWindow,
  QueryServiceResponse,
  RedditAdVariant,
  RedditBriefCopy,
  StoredCreativeAsset,
  StoredCreativeDocument,
  StoredCreativeVideo,
  CampaignServiceLinkedInTargetingEntities,
  CampaignServiceLinkedInTargetingRead,
  CampaignServiceMetaTargetingSearch,
  CampaignServiceRedditTargetingSearch,
  MetaTargetingSearchType,
  RedditTargetingSearchType,
  NewsletterBriefNoteLinks,
  LinkedInScheduleUpdateParams,
} from '@lfx-one/shared/interfaces';
import { MULTI_CAMPAIGN_PLATFORMS_ENV } from '../constants/campaign-multi.constants';
import { HUBSPOT_EMAIL_SEARCH_TIMEOUT_MS } from '../constants/campaign-newsletter.constants';
import type { Request } from 'express';

import { MicroserviceError } from '../errors/microservice.error';
import { ServiceValidationError } from '../errors/service-validation.error';
import { toAudienceStatus } from '../helpers/campaign-audience.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { displayableErrorCode, upstreamAnswered } from './campaign-keyword-actions';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * The 202 body from `POST /projects/{slug}/briefs/{brief_id}/campaigns`.
 *
 * Declared locally rather than in `@lfx-one/shared` for the same reason as its siblings below:
 * this is campaign-service's WIRE shape, which no browser code touches. Promoting it would
 * publish an upstream contract into the client bundle.
 */
interface CampaignServiceJobCreateResponse {
  job_id?: string;
  status?: string;
}

/**
 * `job-poll-response` as lfx-v2-campaign-service publishes it (`design/brief.go`).
 *
 * Declared here rather than in `@lfx-one/shared` on purpose: it is the WIRE shape of another
 * service, not a type this application exchanges between its own tiers. Putting it in the
 * shared package would invite a component to import it, and then a contract change upstream
 * would reach the browser instead of stopping at the adapter below.
 */
interface CampaignServiceJobPollResponse {
  job_id: string;
  status: 'queued' | 'running' | 'succeeded' | 'partial' | 'failed';
  result?: {
    platform: string;
    ok: boolean;
    campaign_id?: string;
    /** HubSpot app URL of the created draft; campaign-service builds it from the connection's portal id. */
    hubspot_url?: string;
    /** Best-effort steps of a successful create that did not apply (email channel: a hero that could not be added). */
    warnings?: string[];
    error?: string;
    /** lfx-v2-campaign-service#453: an existing campaign came back instead of a new one. */
    reused?: boolean;
    /** lfx-v2-campaign-service#722: with `reused`, what the platform reported about a campaign it found by name and kept. */
    reused_campaign?: { status?: string; budget_amount?: number; budget_type?: string; created_at?: string };
    slot_version?: number;
    variant?: string;
    funnel_stage?: CampaignFunnelStage;
    tactic?: CampaignTactic;
  }[];
  error?: string;
}

/**
 * `brief-input` as lfx-v2-campaign-service accepts it (`design/brief.go`), and `brief` as it
 * returns it. Local for the same reason as `CampaignServiceJobPollResponse` above.
 *
 * Four fields are `Any` in the Goa design — `event_details`, `copy`, `keywords`, `targeting` —
 * so the service stores whatever JSON it is handed and validates none of it. They are typed
 * `unknown`-ish here rather than mirrored from `CampaignBriefOutput`, because the adapter below
 * is the only thing that decides their shape and pinning them would make a UI-side field rename
 * look like a service contract change.
 */
interface CampaignServiceBriefInput {
  program_type: string;
  event_slug: string;
  // Identity upstream, not description: campaign-service keys a brief on
  // `(project, event_slug, delivery_type, stage)`, so these decide WHICH brief a write addresses.
  delivery_type: string;
  stage: string;
  url?: string;
  platforms?: string[];
  event_details?: Record<string, unknown>;
  copy?: Record<string, unknown>;
  keywords?: unknown;
  targeting?: Record<string, unknown>;
}

/**
 * `brief` as campaign-service returns it in the response BODY.
 *
 * No `etag` field, deliberately: the design maps it to the `ETag` HTTP header on every brief
 * response, so Goa leaves it out of the generated body struct. Declaring it here would compile
 * and read `undefined` forever. `readEtag` takes it off the headers instead.
 *
 * The four content fields are declared here as well as on the input above, because the read
 * path needs them: `Brief` inherits `event_details`, `copy`, `keywords` and `targeting` from
 * `BriefData` via `Reference`, so a find returns everything a save wrote. They stay `unknown`-ish
 * for the same reason as on the input — the service validates none of them, so a value coming
 * back is not evidence of its shape and the adapter has to check rather than trust.
 */
/**
 * Upstream email-copy shape, exactly as campaign-service returns it (LFXV2-2775).
 *
 * There is no `body`/`cta` on the wire — content lives in `sections`, one entry per
 * `rich_text`/`button`/`divider` block. `generateEmailCopy` below reconstructs the flat
 * `EmailBriefCopy.body`/`.cta` the rest of this app expects from these sections.
 */
interface CampaignServiceEmailCopy {
  subject: string;
  preheader: string;
  sections: { type: string; html?: string; text?: string; url?: string }[];
}

/**
 * The upstream audience shape, snake_case exactly as campaign-service returns it.
 *
 * Local to this file for the same reason the brief shapes are: it is a WIRE type, and exporting
 * it would invite the app to depend on upstream naming that this layer exists to translate.
 */
// Renamed from CampaignServiceAudience: the SHARED type of that name is the Google Ads
// age/gender/device breakdown, and this is the HubSpot audience LIST row -- two different shapes
// that collided when this branch began importing the shared one.
interface CampaignServiceAudienceList {
  id: string;
  project_id: string;
  brief_id: string;
  platform: string;
  platform_master_list_id?: string;
  include_list_ids?: string[];
  suppression_list_ids?: string[];
  inclusion_summary?: string;
  status: string;
  version: number;
}

/** `list-audiences` body: the rows sit under `audiences`, per the Goa `ListAudiencesResponseBody`. */
interface CampaignServiceAudienceListResponse {
  audiences?: (CampaignServiceAudienceList | null)[];
}

interface CampaignServiceBrief {
  id: string;
  project_id: string;
  program_type: string;
  event_slug: string;
  // Returned so a reader can tell WHICH brief it got. With one event holding a paid brief and
  // an email series, a response naming only the slug is ambiguous about its own row.
  delivery_type?: string;
  stage?: string;
  status: string;
  /**
   * The row's optimistic-concurrency version — and, quoted, the validator itself.
   *
   * The `ETag` header and this field are rendered from the SAME `b.Version` in one `briefResult`
   * literal upstream (`internal/service/brief.go`: `Version: b.Version` beside
   * `Etag: optStr(briefETag(b.Version))`, where `briefETag` is `"` + the decimal + `"`). The
   * `etag` attribute is header-mapped, so Goa keeps it OUT of every brief response body — the
   * version is the body's copy of it. See `readBriefValidator`, which quotes this when the
   * header does not survive the hop.
   */
  version: number;
  // Returned by every brief response: `Brief` Reference()s `BriefData` in `design/brief.go`, so
  // these come back on the find whether or not this phase renders them. Declared for the create
  // reconciliation, which has to tell THIS request's row from another writer's — not because the
  // write path reads them.
  url?: string;
  platforms?: string[];
  event_details?: unknown;
  copy?: unknown;
  keywords?: unknown;
  targeting?: unknown;
}

/**
 * The wrapper both `create-brief` and `update-brief` require around the payload.
 *
 * The body is `{"brief": {…}}`, NOT the brief object itself. Goa builds the request body from
 * the payload attributes that are not mapped to the path, headers or query, and the design
 * declares `Attribute("brief", BriefInput)` without a `Body("brief")` override — so the
 * attribute name survives into the wire format. Posting a bare brief object produces a 400 on
 * every required field at once, which reads like a mapping bug rather than a missing wrapper.
 */
interface CampaignServiceBriefEnvelope {
  brief: CampaignServiceBriefInput;
}

/**
 * True when `id` is one campaign-service could possibly know about — a bare UUID.
 *
 * TWO callers, two id spaces, one shape test. The name says "job" for its original caller and is
 * kept for that continuity, but the predicate is a UUID check and the campaign status toggle
 * (`updateCampaignStatus`) now routes on it too. Read what follows as applying to BOTH: if the
 * job-id shape ever changes, this function is also what decides where a money-affecting status
 * toggle is dispatched, and that second caller has no other guard. Do not narrow it to jobs.
 *
 * The flag alone is not a safe router, and this is the reason. Campaign CREATION has not been
 * cut over: `campaign-proxy.service.ts` still mints `job_<epoch>_<rand>` ids into an in-process
 * `Map`. campaign-service's `get-job` declares `Format(FormatUUID)` on `job_id`, so such an id
 * is rejected by the request decoder with a 400 before any lookup happens — and even without
 * that validation there is no row to find, because nothing created one. Routing purely on the
 * flag would therefore break every poll the moment the flag went on, which is the exact failure
 * the flag exists to fix.
 *
 * Routing on the id's SHAPE is safe in both directions and needs no second flag: a `job_` id can
 * only have come from this process, and a UUID can only have come from campaign-service. When
 * creation is cut over, new ids become UUIDs and start taking the new path on their own; ids
 * minted before the cutover keep resolving against the map that holds them.
 */
export function isCampaignServiceJobId(jobId: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId);
}

/**
 * Does the envelope carry the config this platform needs to dispatch?
 *
 * The mapping is the dispatcher's, not ours: each `<platform>Dispatcher.Dispatch` in
 * campaign-service reads exactly one envelope key, and `unmarshalPlatformConfig` treats an absent
 * key as a zero value rather than an error — which is why the check has to happen on this side.
 *
 * An unmapped platform is REFUSED, not waved through.
 *
 * The first version returned true for anything unmapped, reasoning that this should not police the
 * platform list. That was wrong for the same reason the LinkedIn-strategy guard was: a platform can
 * be `disabled: true` in `CAMPAIGN_PLATFORMS`, but that is a CLIENT guarantee, and the upstream
 * `CampaignCreateInput` accepts twitter/microsoft/hubspot regardless. Waving an unmapped platform
 * through queued a job whose dispatcher reads an absent key as a zero value — exactly the defect
 * the mapped platforms are protected from.
 *
 * `microsoft-ads` was one until LFXV2-3312 added `buildMicrosoftConfig` and mapped it below, and
 * `twitter-ads` until `buildTwitterConfig` did — which is the order this guard enforces, and why
 * the roster is stated as a rule rather than a list that goes stale the next time a platform is
 * enabled. Like Microsoft's, the X builder returns null for a config it would not dispatch, so an
 * invalid one is refused here by name.
 *
 * `hubspot` joined the map when `buildHubSpotConfig` landed (LFXV2-3256), which is the order this
 * guard is designed to enforce: map a platform only once something builds its config. Note that a
 * mapped `hubspot` is necessary but NOT sufficient to stage an email — the dispatcher also needs
 * the brief's audience to be BUILT (`hubspot.go:432-456`), which it resolves by `brief.ID` rather
 * than from this envelope, so that failure surfaces upstream and not here.
 *
 * The cost of refusing is a clear error when a platform is enabled before its config builder
 * exists, which is the failure you want. The cost of allowing was a dispatched, unusable job.
 */
function hasPlatformConfig(platform: string, envelope: Record<string, unknown>): boolean {
  const requiredKey: Record<string, string> = {
    'google-ads': 'googleAdsConfig',
    'linkedin-ads': 'linkedInConfig',
    'reddit-ads': 'redditConfig',
    'meta-ads': 'metaConfig',
    'microsoft-ads': 'microsoftConfig',
    'twitter-ads': 'twitterConfig',
    hubspot: 'hubspotConfig',
  };
  const key = requiredKey[platform];
  if (key === undefined) return false;
  return envelope[key] !== undefined;
}

/**
 * Did the request definitively never reach campaign-service?
 *
 * Only CONNECT-time failures qualify: the connection was never established, so the bytes never
 * left this process and nothing upstream can have started. That is as DEFINITE as a 4xx refusal,
 * and safer to retry than one.
 *
 * `ECONNRESET` is deliberately EXCLUDED even though it is a transport error. Node reports it for
 * a reset at any point, and this code cannot tell a connect-time reset from one that arrives
 * after the request was sent and processed — where the write may well have committed and only
 * the reply was lost. Calling that "nothing was created" on a path with no idempotency key is
 * the one wrong answer worth avoiding, because it invites the retry that duplicates a paid
 * campaign. The sibling approve path pins the same distinction (see its `definitelyRejected`).
 *
 * It needs its own check because a MicroserviceError alone does not distinguish a response from
 * a failure to reach the service at all: `ApiClientService.executeRequest` wraps a Node fetch
 * failure as `MicroserviceError(500, cause.code)`, so an unreachable service and a genuine 500
 * arrive as the same class. Only the `code` tells them apart — a syscall name versus an HTTP-ish
 * one — which is what `requestNeverLeft` below keys on.
 *
 * Observed 2026-08-13: with campaign-service stopped, a create answered "could not be confirmed —
 * check the ad platforms before retrying" for a request that was never sent. That is the exact
 * harm those predicates exist to prevent, told to a user who then has to go read an ad account to
 * rule out a campaign that could not exist.
 *
 * Deliberately NOT keyed on the message text, which is not a contract. `code` is the documented
 * Node.js system-error field, and an unrecognised code stays indeterminate — this widens what
 * counts as definite, and a wrong guess in that direction is the dangerous one.
 */
const NEVER_SENT_ERROR_CODES: ReadonlySet<string> = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);

function requestNeverLeft(error: unknown): boolean {
  // A MicroserviceError is NOT automatically a response. `ApiClientService.executeRequest`
  // (`api-client.service.ts`) wraps a Node fetch failure as
  // `MicroserviceError(500, cause.code)` — so the production shape of an unreachable service is a
  // 500 whose `code` is `ECONNREFUSED`, not a raw Error. An earlier revision returned false for
  // every MicroserviceError and therefore fixed nothing in production; the tests passed only
  // because they mocked a raw Error, which this client never throws. Both bots caught it.
  //
  // A REAL 500 from campaign-service carries an HTTP-ish code (`INTERNAL_ERROR`), never a
  // syscall name, so keying on the code rather than the class keeps the two apart.
  const code = error instanceof MicroserviceError ? error.code : (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && NEVER_SENT_ERROR_CODES.has(code);
}

/** The wire shape campaign-service returns for one marketing email (snake_case timestamps). */
interface CampaignServiceMarketingEmail {
  id?: string;
  name?: string;
  subject?: string;
  state?: string;
  updated_at?: string;
}

/**
 * The number of emails campaign-service returns for an UNFILTERED listing.
 *
 * Mirrors `hubspot.maxUnfilteredEmails` in campaign-service. Duplicated rather than fetched
 * because the wire result carries no pagination field at all — a capped 500 and a complete 500
 * are byte-identical — so the only way a caller can flag truncation is to know the cap.
 *
 * KNOWN GAP (LFXV2-3255): the two services deploy independently, so this constant can drift from
 * the one it mirrors, in EITHER direction. A raised cap under-reports (a 600-email portal
 * returning 600 is not flagged, failing toward silence); a LOWERED cap over-reports the opposite
 * way, calling a genuinely capped list complete — which is the false absence this flag exists to
 * prevent. The real fix is upstream returning explicit truncation metadata, so a consumer reads
 * the fact instead of re-deriving it. Not a live defect: the constants agree today.
 */
const UNFILTERED_EMAIL_CAP = 500;

/**
 * One wire email onto the shared interface.
 *
 * Only `id` is guaranteed by the service's design, so everything else is optional here rather
 * than defaulted to `''` — an empty string would render as a nameless row that looks like data,
 * where an absent field lets the template show what it actually knows.
 */
function fromMarketingEmail(email: CampaignServiceMarketingEmail): HubSpotMarketingEmail {
  return {
    id: email.id ?? '',
    name: email.name,
    subject: email.subject,
    state: email.state,
    updatedAt: email.updated_at,
  };
}

/**
 * Client for lfx-v2-campaign-service.
 *
 * Separate from `campaign-proxy.service.ts` on purpose: that file talks to the VENDOR APIs
 * (Google Ads, Meta Graph, LinkedIn, Reddit, HubSpot) with credentials held in this tier,
 * and it is what the cutover retires. Keeping the two apart means each endpoint's migration
 * is an addition here plus a branch at the call site, and a rollback is the flag alone —
 * rather than an edit tangled through the vendor code that has to be reverted by hand.
 */
/**
 * Whether this deployment can create a Demand Gen Google campaign.
 *
 * NOT simply `CampaignServiceDemandGen`. That flag gates the campaign-service create path only;
 * while the create cutover is dark the controller falls through to the LEGACY creator, whose
 * `includeGoogle` gates on platform membership alone and which creates demand-gen campaigns
 * perfectly well (see the note above `unconfigured` in `createCampaigns`).
 *
 * So the capability is missing only in the narrow window where campaign-service owns creation and
 * has not been told it understands `googleAdsConfig.channel`. Reporting the raw flag instead would
 * hide a working legacy option — including for the whole of the staged CREATE-off rollout this
 * chart prescribes, which is exactly the deployment state most likely to be in effect.
 *
 * Mirrors `createCampaigns`' own three-flag gate rather than restating it as two: a partial flag
 * set is equivalent to "cutover off" there, and it has to mean the same here or the two disagree
 * mid-rollout.
 */
function canCreateDemandGen(): boolean {
  return !cutoverOwnsCreate() || isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceDemandGen);
}

/**
 * Whether this deployment can create a Reddit campaign from an image rather than an existing post.
 *
 * Constant `true`, and the constant is the point: BOTH creators author the promoted post from
 * `imageUrl` + `callToAction` now. campaign-service always did (`CreateCampaign`); the legacy
 * vendor-direct creator gained it in #3432 (`reddit-ads.service.ts`, `createRedditPromotedPost`),
 * which is what makes the answer independent of the cutover.
 *
 * It stays a derived capability rather than a literal at the two call sites because the client
 * cannot infer it — nothing in a create request says which arm will serve, and the controls this
 * answer gates are the difference between a campaign that can serve and one that cannot. A flag
 * here again is what a THIRD creator, or a legacy regression, would look like.
 *
 * Deliberately NOT `cutoverOwnsCreate()`, which is what it was while only one arm honoured the
 * fields: reporting that now withholds the image and CTA controls on a deployment that handles
 * them perfectly well, which is the same working-option-hidden defect `canCreateDemandGen`
 * documents in the mirror-image direction. `googleCreativeEnabled` keeps the cutover gate because
 * the legacy Google creator did NOT gain the matching capability.
 */
function canCreateRedditCreative(): boolean {
  return true;
}

/**
 * Whether the campaign-service create path is the one that will serve a create.
 *
 * All THREE flags, because a partial set is equivalent to "cutover off" in `createCampaigns` and
 * has to mean the same wherever a capability is derived, or the two disagree mid-rollout.
 */
function cutoverOwnsCreate(): boolean {
  return (
    isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceCreate) &&
    isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs) &&
    isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceJobs)
  );
}

/**
 * Whether this deployment can create a Performance Max, Video or Display Google campaign.
 *
 * The INVERSE of the Demand Gen rule above, and deliberately so. Demand Gen is reported available
 * while the cutover is dark because the legacy creator serves it; these three are reported
 * UNavailable in exactly that state, because the legacy creator does not know them and would
 * build a DEMAND GEN campaign for any of them without saying so: `executeGoogleCampaignCreation`
 * in `campaign-proxy.service.ts` branches `campaignType === 'search' ? createSearchCampaign :
 * createDemandGenCampaign`, so every unknown type lands in the second arm. So the capability
 * needs the cutover to own the create AND the channel flag to be on — both, not either.
 */
function canCreateGoogleChannels(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleChannels);
}

/**
 * Whether a create may carry a per-platform `bidding` object (#3299).
 *
 * Needs the campaign-service create path to serve the create AND the bidding flag. Either alone is
 * not enough, and both failures are silent: the legacy creator never reads `bidding`, and a
 * campaign-service older than linuxfoundation/lfx-v2-campaign-service#332 drops the unknown key.
 * Both would create the campaign on automatic bidding while the operator asked for a manual bid.
 */
export function canCreateWithBidding(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBidding);
}

/**
 * Whether a Google create may carry postal-code ids in `geoTargets` or any `proximityTargets`.
 *
 * Needs only the campaign-service create path — upstream has read both since LFXV2-3283, so there
 * is no second flag. The LEGACY creator is the hazard: it resolves `geoTargets` through the
 * 30-country map and drops every other entry, and never reads `proximityTargets` at all, so a
 * postal-only or radius-only create would serve with no location limit while reporting success.
 */
export function canCreateWithFinerGoogleGeo(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a Google create may carry the criteria and ad extension fields in
 * `GOOGLE_CUTOVER_ONLY_CREATE_FIELDS` — excluded locations, languages, ad schedules, device bid
 * modifiers, demographic exclusions and the six extension lists.
 *
 * Needs only the campaign-service create path: upstream reads all of them, and each has its own
 * BFF guard on that path. The LEGACY creator reads none of them, so with the cutover dark a create
 * carrying any would serve without it while reporting success — `deviceBidModifiers` set to stop
 * mobile serving, and the campaign serves on mobile anyway (#3692).
 */
export function canCreateWithGoogleCriteria(): boolean {
  return cutoverOwnsCreate();
}

/**
 * The platforms "create another campaign" is offered on (#4983, "ss-3"): the deployment's
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS`, narrowed to the platforms campaign-service
 * accepts `new_version` and the stage/tactic labels for. Empty while the create cutover is dark, since
 * only that path can carry the request.
 */
export function multiCampaignPlatforms(): string[] {
  if (!cutoverOwnsCreate()) return [];
  const listed = (process.env[MULTI_CAMPAIGN_PLATFORMS_ENV] ?? '')
    .split(',')
    .map((platform) => platform.trim().toLowerCase())
    .filter((platform) => platform !== '');
  return CAMPAIGN_SERVICE_MULTI_CAMPAIGN_CAPABLE_PLATFORMS.filter((platform) => listed.includes(platform));
}

/**
 * Why a "create another" request cannot go upstream as it stands, or `null` when it can (#4983).
 *
 * The BFF refuses it rather than forwarding, for the cases campaign-service would refuse with a 400 and
 * one it would not: a platform outside the deployment's list. An overlapping create must carry ONLY
 * platforms that are being created again, each with the slot version the operator saw.
 */
export function createAnotherRefusal(platforms: readonly string[], another: CampaignCreateAnother): string | null {
  const allowed = multiCampaignPlatforms();
  const unsupported = platforms.filter((platform) => !allowed.includes(platform));
  if (unsupported.length > 0) {
    return `Another campaign can't be created on ${unsupported.join(', ')} yet. Create it on its own, without the other platforms, or create it again later.`;
  }
  if (!CAMPAIGN_FUNNEL_STAGE_OPTIONS.some((option) => option.id === another.funnelStage)) {
    return 'Choose a funnel stage for the new campaign.';
  }
  if (another.tactic !== undefined && !CAMPAIGN_TACTIC_OPTIONS.some((option) => option.id === another.tactic)) {
    return 'Choose a tactic from the list for the new campaign.';
  }
  const expected = another.expectedSlotVersions ?? {};
  const keys = Object.keys(expected);
  const exactKeys = keys.length === platforms.length && platforms.every((platform) => keys.includes(platform));
  // 0 is valid: "the caller saw none in the slot" (campaign-service `expected_slot_versions`).
  const validVersions = Object.values(expected).every((version) => Number.isInteger(version) && version >= 0);
  if (!exactKeys || !validVersions) {
    return 'This page could not tell which campaigns already exist, so nothing was created. Reload and try again.';
  }
  return null;
}

/**
 * Whether a Microsoft create may carry `microsoftConfig.startDate` / `endDate`.
 *
 * Needs the campaign-service create path to serve the create AND the Microsoft-schedule flag.
 * Either alone is not enough, and both failures are silent: the legacy creator never reads the
 * dates, and a campaign-service older than linuxfoundation/lfx-v2-campaign-service#409 drops the
 * unknown keys. Both would create the campaign with no flight while the operator set one.
 */
export function canCreateMicrosoftSchedule(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMicrosoftSchedule);
}

/**
 * Whether a Microsoft create may carry `microsoftConfig.negativeKeywords` (#7011): the campaign-service create path
 * serves it AND the Microsoft negative-keywords flag says the deployed campaign-service has
 * `MICROSOFT_CREATE_NEGATIVE_KEYWORDS_ENABLED` on. The legacy creator never reads the list, and campaign-service
 * refuses it with its own flag off.
 */
export function canSetMicrosoftNegativeKeywords(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMicrosoftNegativeKeywords);
}

/**
 * Whether a Meta create may carry `metaConfig.instagramUserId`, `dsaBeneficiary` and `dsaPayor`.
 *
 * Needs the campaign-service create path to serve the create AND the Meta Instagram/DSA flag. The
 * legacy creator never reads the three keys, and the flag says the deployed campaign-service
 * enforces the EU disclosure rule (linuxfoundation/lfx-v2-campaign-service#414) that the form's required inputs mirror.
 */
export function canCreateMetaInstagramDsa(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaInstagramDsa);
}

/**
 * Whether this deployment's create path can carry Google `audienceSegments` or
 * `campaignAudienceSegments` at all — the deployment half of
 * `CampaignListResult.googleAudienceSegmentsEnabled`, whose other half
 * (`global_marketing_ops` on the project) the controller decides. Only the campaign-service
 * create path reads the key: the legacy creator never does, and would create the campaign
 * without the user lists while reporting success.
 */
export function canCreateWithAudienceSegments(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether the Implement tab may search Google's geo target table for postal-code targets.
 *
 * Needs the campaign-service create path AND the geo-search flag. The path, because a picked id is a
 * postal-code `geoTargets` entry and those reach a campaign on that road only (the legacy creator
 * drops them). The flag, because a campaign-service older than linuxfoundation/lfx-v2-campaign-service#411
 * has no suggest route, so every search would fail.
 */
export function canSearchGoogleGeoTargets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleGeoSearch);
}

/**
 * Whether a Google create may carry `geoTargetType` (#6557). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_TARGET_TYPE`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#700 (not yet released after v1.0.46): an older one refuses the field, and the legacy
 * creator ignores it.
 */
export function canSetGoogleGeoTargetType(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleGeoTargetType);
}

/**
 * Whether a Google create may carry `headlineCountdown` (G12, #7529). Needs the campaign-service create path
 * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COUNTDOWN`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#916 with `GOOGLE_ADS_COUNTDOWN_ENABLED` on: otherwise it refuses
 * the field, and the legacy creator ignores it.
 */
export function canSetGoogleCountdown(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleCountdown);
}

/**
 * Whether a Google create may carry `googleLifetimeBudget` (#7574). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#958 with `GOOGLE_ADS_TOTAL_BUDGET_ENABLED` on: otherwise it refuses the
 * field, and the legacy creator ignores it.
 */
export function canSetGoogleTotalBudget(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleTotalBudget);
}

/**
 * Whether a Google Demand Gen create may carry `googleDemandGenChannels` (#7591). Needs the campaign-service create
 * path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#967 with `GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` on: otherwise it refuses
 * the field, and the legacy creator ignores it.
 */
export function canSetGoogleDemandGenChannels(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleDemandGenChannels);
}

/**
 * Whether a Google Display create may carry combined audiences (#7603). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COMBINED_AUDIENCES`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#972 with `GOOGLE_ADS_COMBINED_AUDIENCES_ENABLED` on: otherwise it refuses
 * the field, and the legacy creator ignores it.
 */
export function canSetGoogleCombinedAudiences(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleCombinedAudiences);
}

/**
 * Whether a Google Display create may carry `googleFrequencyCap` (#7531). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#920 with `GOOGLE_ADS_FREQUENCY_CAP_ENABLED` on: otherwise it refuses the
 * field, and the legacy creator ignores it.
 */
export function canSetGoogleFrequencyCap(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleFrequencyCap);
}

/**
 * Whether a Google Display or Demand Gen create may carry `googleExcludedContentLabels` (#7592). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY`, which says the deployed
 * campaign-service includes linuxfoundation/lfx-v2-campaign-service#970 with `GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED`
 * on: otherwise it refuses the field, and the legacy creator ignores it.
 */
export function canSetGoogleContentSuitability(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleContentSuitability);
}

/**
 * Whether a Google create may carry `googleTracking` (#7571). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING`, which says the deployed campaign-service includes
 * linuxfoundation/lfx-v2-campaign-service#960 with `GOOGLE_ADS_TRACKING_ENABLED` on: otherwise it refuses the fields,
 * and the legacy creator ignores them.
 */
export function canSetGoogleTracking(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleTracking);
}

/**
 * Whether a Reddit create may reference an uploaded image by `imageAssetId` (decision D3).
 *
 * Needs the campaign-service create path to serve the create AND the Reddit-assets flag, which
 * says that service's creative-asset URL signing is configured. Either alone fails: the legacy
 * creator never reads `imageAssetId` (the campaign would be created with no ad), and an unsigned
 * campaign-service refuses the field with a 400. Gates the upload route as well as the create
 * field, because an upload nothing can use is a stored image and a confused operator.
 */
export function canUseRedditCreativeAssets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAssets);
}

/**
 * Whether a Reddit create may carry a per-campaign `conversionPixelId` override (#3484).
 *
 * Needs only the campaign-service create path, which passes the field to the Reddit client as its
 * preferred pixel. The LEGACY creator never reads it, so there it would be accepted and silently
 * dropped, and the campaign would use (or fail for want of) the connection's pixel instead.
 */
export function canSetRedditConversionPixel(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a Reddit `conversions` create may carry `conversionEvent` (#6108 row 2, campaign-service #549). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CONVERSION_EVENT`, which follows campaign-service's
 * own `REDDIT_CONVERSION_EVENT_ENABLED`: campaign-service refuses the field while that is off, and the legacy creator ignores it.
 */
export function canSetRedditConversionEvent(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditConversionEvent);
}

/**
 * Whether a Reddit create may carry `customAudienceIds` / `excludedCustomAudienceIds`, and the picker's read is served
 * (#6108 row 1, campaign-service #549). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES`, which follows campaign-service's own
 * `REDDIT_CUSTOM_AUDIENCES_ENABLED`: campaign-service refuses both while that is off, and the legacy creator ignores the
 * fields. The caller also needs `global_marketing_ops` on the project, checked by the controller.
 */
export function canSetRedditCustomAudiences(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditCustomAudiences);
}

/**
 * Whether `POST /api/campaigns/reddit/retargeting-audiences` is served (#7567, campaign-service #951). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AUDIENCE_CREATE`, which follows campaign-service's
 * own `REDDIT_AUDIENCE_CREATE_ENABLED`: campaign-service refuses the create while that is off. The caller also needs
 * `global_marketing_ops` on the project, checked by the controller.
 */
export function canCreateRedditRetargetingAudience(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAudienceCreate);
}

/**
 * Whether a Reddit create may carry `excludedSubreddits` / `excludedGeoTargets` (#6108 row 3, campaign-service #549).
 * Needs the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_EXCLUSIONS`, which follows
 * campaign-service's own `REDDIT_TARGETING_EXCLUSIONS_ENABLED`: campaign-service refuses both while that is off, and the
 * legacy creator ignores them.
 */
export function canSetRedditTargetingExclusions(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditTargetingExclusions);
}

/**
 * Whether a Reddit create may carry `subCountryGeoTargets` (#6108 row 7, campaign-service #549). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO`, which follows campaign-service's
 * own `REDDIT_SUBCOUNTRY_GEO_ENABLED`: campaign-service refuses the field while that is off, and the legacy creator
 * ignores it.
 */
export function canSetRedditSubCountryGeo(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditSubCountryGeo);
}

/**
 * Whether a Reddit create may bid with a target cost or a cost cap (`redditConfig.bidding.strategy` `targetCost` or
 * `costCap`, D11, campaign-service #883). Needs the bidding capability (`canCreateWithBidding`, which already requires the
 * campaign-service create path) AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_BID_STRATEGIES`, which follows campaign-service's
 * own `REDDIT_BID_STRATEGIES_ENABLED`: campaign-service refuses both strategies while that is off.
 */
export function canSetRedditBidStrategies(): boolean {
  return canCreateWithBidding() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditBidStrategies);
}

/**
 * Whether campaign-service resolves a Reddit create's `subreddits` and `interests` before creating anything (#6108 row 4,
 * campaign-service #573), so the Implement tab may offer them for editing. Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_RESOLUTION`, which follows campaign-service's own
 * `REDDIT_TARGETING_RESOLUTION_ENABLED`.
 */
export function canResolveRedditTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditTargetingResolution);
}

/**
 * Whether the Reddit targeting search answers at all (D24, campaign-service #875): the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_LOOKUP`, which follows campaign-service's own
 * `REDDIT_TARGETING_LOOKUP_ENABLED`. Served as `redditTargetingLookupEnabled`.
 */
export function canSearchRedditTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditTargetingLookup);
}

/** Whether a Reddit targeting search of `type` may be sent: the search, and the list its options fill (locations the sub-country list, interests the resolved interests). */
export function canSearchRedditTargetingType(type: RedditTargetingSearchType): boolean {
  if (!canSearchRedditTargeting()) return false;
  return type === 'location' ? canSetRedditSubCountryGeo() : canResolveRedditTargeting();
}

/**
 * Whether a Reddit create may carry `placements` / `platforms` / `expandTargeting` (#6108 row 5, campaign-service #549).
 * Needs the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PLACEMENTS`, which follows
 * campaign-service's own `REDDIT_PLACEMENT_TARGETING_ENABLED`: campaign-service refuses all three while that is off, and
 * the legacy creator ignores them.
 */
export function canSetRedditPlacements(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditPlacements);
}

/**
 * Whether a Reddit create may carry `budgetType` (#6108 row 5, campaign-service #549). Needs the campaign-service create
 * path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DAILY_BUDGET`, which follows campaign-service's own
 * `REDDIT_DAILY_BUDGET_ENABLED`: campaign-service refuses the field while that is off, `lifetime` included, and the
 * legacy creator ignores it.
 */
export function canSetRedditBudgetType(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditDailyBudget);
}

/**
 * Whether a Reddit create that authors its post makes one ad per variant (#6108 row 6, campaign-service #549). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_PER_VARIANT`, which follows campaign-service's
 * own `REDDIT_AD_PER_VARIANT_ENABLED`: only then does campaign-service read more than the first variant, and refuse more
 * than 5 or a blank or over-long headline.
 */
export function canSetRedditAdPerVariant(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAdPerVariant);
}

/**
 * Whether a Reddit create may carry `gender` / `languages` / `schedule` (#6108 row 9, campaign-service #549). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_GENDER_LANGUAGE_DAYPARTING`, which follows
 * campaign-service's own `REDDIT_GENDER_LANGUAGE_DAYPARTING_ENABLED`: campaign-service refuses all three while that is
 * off, and the legacy creator ignores them.
 */
export function canSetRedditDemographics(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditGenderLanguageDayparting);
}

/**
 * Whether a Reddit create may carry `videoAssetId` and `thumbnailAssetId`, a video post from stored assets (#6108 row 8,
 * campaign-service #549). Needs the Reddit creative asset path (`canUseRedditCreativeAssets`, which includes the
 * campaign-service create path and says URL signing is configured), since Reddit fetches the video and its thumbnail
 * from signed URLs, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_VIDEO`, which follows campaign-service's own
 * `REDDIT_VIDEO_ENABLED`: campaign-service refuses both fields while either is missing, and the legacy creator ignores
 * them. Also admits an MP4 to the creative-asset upload.
 */
export function canSetRedditVideo(): boolean {
  return canUseRedditCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditVideo);
}

/**
 * Whether a Reddit create may carry `carouselCards` (#7481, campaign-service #661). Needs the Reddit creative asset path
 * (`canUseRedditCreativeAssets`), since Reddit fetches each card's image from a signed URL, AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CAROUSEL`, which follows campaign-service's own `REDDIT_CAROUSEL_ENABLED`.
 */
export function canSetRedditCarousel(): boolean {
  return canUseRedditCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditCarousel);
}

/**
 * Whether the Reddit pixel picker's read is served (#6108 row 5, campaign-service #549). Needs the campaign-service create
 * path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PIXEL_LIST`, which follows campaign-service's own
 * `REDDIT_PIXEL_LIST_ENABLED`: campaign-service refuses the read while that is off. The caller also needs
 * `global_marketing_ops` on the project, checked by the controller. Sending the chosen pixel stays
 * {@link canSetRedditConversionPixel}'s call.
 */
export function canListRedditPixels(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditPixelList);
}

/**
 * Whether a Reddit create may carry `allowComments`, `displayUrl` and `attributionWindow` (#7477, campaign-service #853,
 * #859, #855). Each needs the campaign-service create path AND its own `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_*` flag, which
 * follows campaign-service's own: campaign-service refuses the field while that is off, and the legacy creator ignores it.
 */
export function canSetRedditAllowComments(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAllowComments);
}

/** @see canSetRedditAllowComments — `displayUrl`. */
export function canSetRedditDisplayUrl(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditDisplayUrl);
}

/** @see canSetRedditAllowComments — `attributionWindow`. */
export function canSetRedditAttributionWindow(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAttributionWindow);
}

/**
 * Whether a Reddit traffic create may carry `trafficGoal` (#7560, campaign-service #942): the campaign-service create path
 * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TRAFFIC_GOAL`, which follows campaign-service's `REDDIT_TRAFFIC_GOAL_ENABLED`.
 */
export function canSetRedditTrafficGoal(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditTrafficGoal);
}

/**
 * Whether a Reddit create may carry `eventTrackers` (D14, campaign-service #861): the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_EVENT_TRACKERS`, which follows campaign-service's `REDDIT_EVENT_TRACKERS_ENABLED`.
 */
export function canSetRedditEventTrackers(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditEventTrackers);
}

/** @see canSetRedditEventTrackers — `excludedSubCountryGeoTargets` (D12, #865), after `REDDIT_SUBCOUNTRY_EXCLUSIONS_ENABLED`. */
export function canSetRedditSubCountryExclusions(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditSubCountryExclusions);
}

/**
 * Whether a Reddit create may carry `negativeKeywords` (cs#901): the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_NEGATIVE_KEYWORDS_AT_CREATE`, which follows `REDDIT_NEGATIVE_KEYWORDS_AT_CREATE_ENABLED`.
 */
export function canSetRedditNegativeKeywordsAtCreate(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditNegativeKeywordsAtCreate);
}

/** @see canSetRedditNegativeKeywordsAtCreate — `adGroupBudgets` (cs#902), after `REDDIT_ADGROUP_BUDGETS_ENABLED`. */
export function canSetRedditAdGroupBudgets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAdGroupBudgets);
}

/** @see canSetRedditNegativeKeywordsAtCreate — `spendCap` (cs#902), after `REDDIT_SPEND_CAP_ENABLED`. */
export function canSetRedditSpendCap(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditSpendCap);
}

/**
 * Whether a Reddit create may carry `objective` `lead_generation` (#7563, campaign-service #946): the campaign-service
 * create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_LEAD_GENERATION`, which follows campaign-service's
 * `REDDIT_LEAD_GENERATION_ENABLED`. The legacy creator never makes one.
 */
export function canSetRedditLeadGeneration(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditLeadGeneration);
}

/**
 * Whether a Reddit create with per-ad-group budgets may bid a manual CPM (awareness) or CPV15 (15-second video views) bid
 * (#7562, cs#943): the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_MANUAL_CPM_CPV`, which follows
 * campaign-service's `REDDIT_MANUAL_CPM_CPV_ENABLED`.
 */
export function canSetRedditManualCpmCpv(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditManualCpmCpv);
}

/**
 * Whether a Google create may reference uploaded images by asset id.
 *
 * Needs the campaign-service create path to serve the create AND the Google-assets flag. Unlike its
 * Reddit sibling the flag is NOT about URL signing — Google's dispatch path POSTs the stored bytes
 * to `assets:mutate` and never builds a URL — it is about whether the deployed service resolves the
 * ids at all. The legacy creator reads no Google creative key, so the cutover half missing would
 * drop the image silently; a campaign-service older than v1.0.21 types the image arrays as strings,
 * cannot decode an `{ imageAssetId }` entry, and fails the Google create.
 *
 * It gates the create field — a `{ imageAssetId }` entry in any Google creative image slot, which
 * `createCampaign` refuses by name while this is false rather than letting the normalizer forward or
 * drop it — and is served to the client as `googleAssetUploadEnabled`, which offers the library
 * controls in those slots. It also admits an upload into the brief's library alongside the Reddit
 * and Meta flags: the stored library is one library, and any platform having a use for it is reason
 * enough to let an image in.
 *
 * Every campaign-service release from v1.0.21 resolves the ids (lfx-v2-campaign-service#394), which
 * is why the chart turns the flag on.
 */
export function canUseGoogleCreativeAssets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleAssets);
}

/**
 * Whether a Meta create may reference an uploaded image by `imageAssetId` on its variants.
 *
 * Needs the campaign-service create path to serve the create AND the Meta-assets flag. Like the
 * Google sibling, the flag is not about URL signing: Meta's dispatch path uploads the stored bytes
 * to the ad account's image library. The legacy creator reads no Meta image, hence the cutover
 * half. Admits an upload into the brief's library alongside the Reddit and Google flags.
 */
export function canUseMetaCreativeAssets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAssets);
}

/**
 * Whether a LinkedIn create may reference an uploaded image by `imageAssetId` on its variants.
 *
 * Needs the campaign-service create path to serve the create AND the LinkedIn-assets flag. Like the
 * Meta sibling, the flag is not about URL signing: LinkedIn's dispatch path uploads the stored bytes
 * through the Images API and uses the image as the dark post's thumbnail. The legacy creator reads
 * no `imageAssetId`, hence the cutover half. Admits an upload into the brief's library alongside the
 * other asset flags.
 */
export function canUseLinkedInCreativeAssets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInAssets);
}

/**
 * campaign-service's `get-linkedin-ads-create-account` answer (#581), checked and camel-cased. An unreadable
 * default fails with 502 rather than naming an account the create does not use; a grant whose id is not the
 * bare account number `adAccountId` takes, the default repeated, or a repeat is dropped rather than offered.
 */
export function toLinkedInCreateAccount(payload: CampaignServiceLinkedInAdsCreateAccount, operation: string): LinkedInCreateAccountRead {
  if (typeof payload?.account_id !== 'string' || !LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(payload.account_id) || !Array.isArray(payload.selectable_accounts)) {
    throw new MicroserviceError('campaign-service returned an unreadable LinkedIn create account.', 502, 'BAD_GATEWAY', {
      operation,
      service: 'campaign_service_client',
    });
  }
  const label = (value: unknown, accountId: string): string => (typeof value === 'string' && value.trim() !== '' ? value : accountId);
  const grants = payload.selectable_accounts
    .filter(
      (a, i, all) =>
        typeof a?.account_id === 'string' &&
        LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(a.account_id) &&
        a.account_id !== payload.account_id &&
        all.findIndex((other) => other?.account_id === a.account_id) === i
    )
    .map((a) => ({ accountId: a.account_id, orgId: typeof a.org_id === 'string' ? a.org_id : '', label: label(a.label, a.account_id), isDefault: false }));
  return {
    defaultAccount: {
      accountId: payload.account_id,
      orgId: typeof payload.org_id === 'string' ? payload.org_id : '',
      label: label(payload.label, payload.account_id),
      isDefault: true,
    },
    grants,
    selectionEnabled: payload.account_selection_enabled === true,
    source: payload.source === 'project' ? 'project' : 'system',
  };
}

/**
 * Whether a LinkedIn create may name its ad account in `linkedInConfig.adAccountId` (#5809), and
 * whether `GET /api/campaigns/linkedin/create-account` answers.
 *
 * Needs the campaign-service create path AND the account-selection flag. The legacy creator reads
 * the account from the mounted `linkedin.json`, which is unrelated to the project's connection, so
 * with the cutover dark the field keeps being dropped. Whether a choice is actually offered also
 * depends on campaign-service (`account_selection_enabled`) and on the caller holding
 * `global_marketing_ops`; the controller decides those per request.
 */
export function canChooseLinkedInAdAccount(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInAccountSelection);
}

/**
 * Whether a Meta create may carry `metaConfig.targeting` (#5905), and whether
 * `GET /api/campaigns/meta/custom-audiences` answers. Needs the campaign-service create path AND the
 * audience-targeting flag: the legacy creator never reads the block. Whether the caller may name custom
 * audiences (`global_marketing_ops`) the controller decides per request.
 */
export function canSetMetaAudienceTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAudienceTargeting);
}

/**
 * Whether a Meta create may carry `metaConfig.callToAction`, `conversionEvent` and `optimizationGoal` (#5934),
 * one flag each, each also needing the campaign-service create path: the legacy creator never reads them. The goal flag
 * covers only `LINK_CLICKS` and `LANDING_PAGE_VIEWS`; `canSetMetaMoreOptimizationGoals` answers for the others.
 */
export function canSetMetaCallToAction(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCallToAction);
}
export function canSetMetaConversionEvent(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaConversionEvent);
}
export function canSetMetaOptimizationGoal(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaOptimizationGoal);
}

/** Whether a Meta create may carry the optimization goals beyond link clicks and landing page views (#8094). The same conditions, on its own flag. */
export function canSetMetaMoreOptimizationGoals(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaMoreOptimizationGoals);
}

/** Whether a Meta create may carry a conversion event on the leads objective, a website leads campaign (#8095): where the Leads objective is offered, and its own flag. */
export function canSetMetaWebsiteLeads(): boolean {
  return canSetMetaLeadForm() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaWebsiteLeads);
}

/** Whether a Meta create may carry `metaConfig.attributionSetting` (#7590), on the campaign-service create path only, as the options above. */
export function canSetMetaAttributionSetting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAttributionSetting);
}

/**
 * Whether a Meta create may carry `metaConfig.leadFormId`, and whether `GET /api/campaigns/meta/lead-forms`
 * answers (#5940). Needs the campaign-service create path AND the lead-form flag: the legacy creator never
 * reads the form. Whether the caller may use forms (`global_marketing_ops`) the controller decides per request.
 */
export function canSetMetaLeadForm(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaLeadForms);
}

/** Whether `GET /api/campaigns/meta/pixels` answers and the Implement tab offers the Meta pixel picker (#7418). */
export function canListMetaPixels(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaPixelList);
}

/** Whether `GET /api/campaigns/meta/instagram-accounts` answers and the Implement tab offers the Instagram account picker (#8104). */
export function canListMetaInstagramAccounts(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaInstagramAccountList);
}

/** Whether `POST /api/campaigns/meta/audience-estimate` answers and the Implement tab offers the estimate (#8105). */
export function canEstimateMetaAudience(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAudienceEstimate);
}

/**
 * Whether a Meta create may carry `metaConfig.spendCap`, `brandSafety` and `advantageCreative` (#7418), one flag each,
 * each also needing the campaign-service create path. The brand-safety flag also answers the block list read.
 */
export function canSetMetaSpendCap(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaSpendCap);
}
export function canSetMetaBrandSafety(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaBrandSafety);
}
export function canSetMetaAdvantageCreative(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdvantageCreative);
}
/** The same for `metaConfig.advantagePlacements` (#7972). */
export function canSetMetaAdvantagePlacements(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdvantagePlacements);
}
/** The same for `metaConfig.campaignBudget` (#7973). */
export function canSetMetaCampaignBudget(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCampaignBudget);
}
/** The same for `metaConfig.advantagePlus` (#7974). */
export function canSetMetaAdvantagePlus(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdvantagePlus);
}
/** The same for `metaConfig.specialAdCategories` (#7975). */
export function canSetMetaSpecialAdCategories(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaSpecialAdCategories);
}
/** The same for `metaConfig.valueBidding` (#7976). */
export function canSetMetaValueBidding(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaValueBidding);
}
/** The same for `metaConfig.customConversionId` (#7979), and whether `GET /api/campaigns/meta/custom-conversions` answers (#7978). */
export function canSetMetaCustomConversion(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCustomConversion);
}
/** The same for `metaConfig.dynamicCreative` (#7980). */
export function canSetMetaDynamicCreative(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaDynamicCreative);
}
/** The same for `metaConfig.boostPost` (#7981). */
export function canSetMetaBoostPost(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaBoostPost);
}
/** The same for `metaConfig.boostInstagramMedia` (#7988), which also needs `global_marketing_ops`. */
export function canSetMetaBoostInstagram(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaBoostInstagram);
}
/** The same for `metaConfig.messageApp` (#7982). */
export function canSetMetaMessageApp(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaMessageAds);
}
/** The same for `metaConfig.callPhoneNumber` (#7984). */
export function canSetMetaCallPhoneNumber(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCallAds);
}
/** The same for `metaConfig.partnerPageId` and `partnerInstagramUserId` (#7985), which also need `global_marketing_ops`. */
export function canSetMetaPartner(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaPartnerAds);
}
/** The same for `metaConfig.costCap` (#7989). */
export function canSetMetaCostCap(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCostCap);
}
/** The same for `metaConfig.morePlacements` (#7990). */
export function canSetMetaMorePlacements(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaMorePlacements);
}
/** The same for `metaConfig.storyImageUrl` (#7991). */
export function canSetMetaStoryImage(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaStoryImage);
}
/** The same for `metaConfig.storyImageAssetId` (#7992): a stored image, so stored Meta images must be on too. */
export function canSetMetaStoredStoryImage(): boolean {
  return canUseMetaCreativeAssets() && canSetMetaStoryImage();
}
/** The same for `metaConfig.adSets` (#7996). */
export function canSetMetaAdSets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdSets);
}

/**
 * Whether a Meta create may carry `metaConfig.targeting.interests`, `behaviors` with `workPositions`, and
 * `locales` (#5904 row 4), one flag each, each also needing the campaign-service create path.
 */
export function canSetMetaInterestTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaInterestTargeting);
}
export function canSetMetaBehaviorTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaBehaviorTargeting);
}
export function canSetMetaLocaleTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaLocaleTargeting);
}
/** Whether a Meta create may carry `metaConfig.targeting.regions` and `cities` (#5904 row 6; campaign-service#671). */
export function canSetMetaRegionTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaRegionTargeting);
}

/**
 * Whether a Meta create may carry `metaConfig.targeting.devicePlatforms` and `userOs` (#5904 row 6), one flag each,
 * each also needing the campaign-service create path: the legacy creator never reads them.
 */
export function canSetMetaDeviceTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaDeviceTargeting);
}
export function canSetMetaOsTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaOsTargeting);
}

/**
 * Whether a Meta create may carry `metaConfig.adSchedule` and `frequencyCap` (#5904 row 5), one flag each, each also
 * needing the campaign-service create path: the legacy creator never reads them.
 */
export function canSetMetaAdSchedule(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdSchedule);
}
export function canSetMetaFrequencyCap(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaFrequencyCap);
}

/** Whether a Meta create may carry `metaConfig.format: 'carousel'` (#6331; campaign-service#550 gap 10). */
export function canSetMetaCarousel(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCarousel);
}

/** Whether a card of a Meta carousel may open a page of its own (#8100): carousel ads, and its own flag. */
export function canSetMetaCarouselCardLinks(): boolean {
  return canSetMetaCarousel() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCarouselCardLinks);
}

/** Whether a card of a Meta carousel may play a stored video (#8101): carousel ads, video ads, and its own flag. */
export function canSetMetaCarouselVideo(): boolean {
  return canSetMetaCarousel() && canSetMetaVideo() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaCarouselVideo);
}

/** Whether a Meta lead form campaign may run video ads, or a carousel of image cards (#8102): lead forms, and its own flag. */
export function canSetMetaLeadFormMedia(): boolean {
  return canSetMetaLeadForm() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaLeadFormMedia);
}

/**
 * Whether a Meta variant may carry a `videoAssetId`, a video ad (#6332; campaign-service#550 gap 9). Needs the Meta
 * creative asset path (`canUseMetaCreativeAssets`, which includes the campaign-service create path), since the video is
 * an asset uploaded to the brief, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO`, which follows campaign-service's own
 * `META_VIDEO_ENABLED`: campaign-service refuses the field while that is off, and the legacy creator ignores it. Also
 * admits an MP4 to the creative-asset upload.
 */
export function canSetMetaVideo(): boolean {
  return canUseMetaCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaVideo);
}

/** Whether a Meta video ad may carry a stored image as its thumbnail (#8099): video ads, and its own flag. */
export function canSetMetaVideoThumbnail(): boolean {
  return canSetMetaVideo() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaVideoThumbnail);
}
/** Whether `GET /api/campaigns/meta/targeting-search` answers: only while some list it fills can be sent. */
export function canSearchMetaTargeting(): boolean {
  return canSetMetaInterestTargeting() || canSetMetaBehaviorTargeting() || canSetMetaLocaleTargeting() || canSetMetaRegionTargeting();
}

/** Whether a targeting search of `type` may be sent: the flag of the list its options fill. */
export function canSearchMetaTargetingType(type: MetaTargetingSearchType): boolean {
  return metaTargetingSearchAllowed(type, {
    interest: canSetMetaInterestTargeting(),
    behavior: canSetMetaBehaviorTargeting(),
    locale: canSetMetaLocaleTargeting(),
    region: canSetMetaRegionTargeting(),
  });
}

/**
 * Whether a LinkedIn create may carry `linkedInConfig.targetingProfileEdit` (#5546): the selected
 * targeting profile with entries removed.
 *
 * Needs only the campaign-service create path. campaign-service builds its LinkedIn runtime config
 * from the `targetingProfiles` the request carries (`internal/dispatch/linkedin.go`), so the
 * controller can hand it the edited profile. The LEGACY creator reads the mounted ConfigMap and
 * never this key, so with the cutover dark an edit would be dropped while the create still reported
 * success.
 */
export function canEditLinkedInTargeting(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a LinkedIn create may carry `linkedInConfig.dailyCapUsd` (#5774), a daily cap beside a
 * lifetime budget. `cutoverOwnsCreate()` and nothing else, like `canEditLinkedInTargeting`: only
 * campaign-service sends the cap (linuxfoundation/lfx-v2-campaign-service#607), and the LEGACY
 * creator would drop it and spend without the cap.
 */
export function canSetLinkedInDailyCap(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a LinkedIn variant may carry its ad `name` and `description` (#5764 row 17, campaign-service #588, #589).
 * `cutoverOwnsCreate()` and nothing else, like `canSetLinkedInDailyCap`: campaign-service has taken both since v1.0.38
 * with no flag of its own, and the LEGACY creator ignores them.
 */
export function canSetLinkedInVariantCopy(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a LinkedIn variant may carry a `callToAction` (#5764 row 16, campaign-service #588). Needs the campaign-service
 * create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CALL_TO_ACTION`, which follows campaign-service's own
 * `LINKEDIN_ADS_CALL_TO_ACTION_ENABLED`: campaign-service refuses the field while that is off.
 */
export function canSetLinkedInCallToAction(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInCallToAction);
}

/**
 * Whether a LinkedIn create may be a Text Ads campaign (#5764 row 19, campaign-service #586). Needs the campaign-service
 * create path with bidding (`canCreateWithBidding`), since a text create must carry a manual bid, AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TEXT_ADS`, which follows campaign-service's own `LINKEDIN_ADS_TEXT_ADS_ENABLED`:
 * campaign-service refuses the format while that is off, and the legacy creator ignores it.
 */
export function canSetLinkedInTextAds(): boolean {
  return canCreateWithBidding() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInTextAds);
}

/**
 * Whether a LinkedIn variant may carry a `videoAssetId`, a video ad (#5764 row 18, campaign-service #586). Needs the
 * LinkedIn creative asset path (`canUseLinkedInCreativeAssets`, which includes the campaign-service create path), since
 * the video is an asset uploaded to the brief, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_VIDEO`, which follows
 * campaign-service's own `LINKEDIN_ADS_VIDEO_ENABLED`: campaign-service refuses the field while that is off, and the
 * legacy creator ignores it.
 */
export function canSetLinkedInVideoAds(): boolean {
  return canUseLinkedInCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInVideo);
}

/**
 * Whether a LinkedIn create's automatic `bidding` may carry a `targetAmount`, its target cost
 * (linuxfoundation/lfx-v2-campaign-service#674). Needs bidding (`canCreateWithBidding`, which includes the campaign-service
 * create path), since the target travels inside `bidding`, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGET_COST`, which
 * follows campaign-service's own `LINKEDIN_ADS_TARGET_COST_ENABLED`: campaign-service refuses the field while that is off,
 * and the legacy creator ignores it.
 */
export function canSetLinkedInTargetCost(): boolean {
  return canCreateWithBidding() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInTargetCost);
}

/**
 * Whether a LinkedIn create may carry its own `targeting` (#5764 rows 8–11, campaign-service #552). Needs the
 * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING`, which follows campaign-service's own
 * `LINKEDIN_ADS_TARGETING_ENABLED`: campaign-service refuses the field while that is off, and the legacy creator ignores it.
 */
export function canSetLinkedInTargeting(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInTargeting);
}

/**
 * Whether a LinkedIn create may carry `objective` and `conversions` (#5764 rows 2 and 4, campaign-service #552, #582).
 * Needs the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CONVERSIONS`, which follows
 * campaign-service's own `LINKEDIN_ADS_CONVERSIONS_ENABLED`: campaign-service refuses `conversions` while that is off, and
 * the legacy creator ignores both. Bidding plays no part: only a manual bid needs it, and `bidding` is gated on its own.
 */
export function canSetLinkedInConversions(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInConversions);
}

/**
 * Whether a LinkedIn create may be a Lead Gen Form campaign: `objective: "lead_generation"`, `leadGenForm` and
 * `leadGenCallToAction` (campaign-service#664). Needs the campaign-service create path AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_LEAD_GEN`, which follows campaign-service's own `LINKEDIN_ADS_LEAD_GEN_ENABLED`:
 * campaign-service refuses all three while that is off, and the legacy creator ignores them. Bidding plays no part: a
 * lead gen create takes automatic bidding, which an omitted `bidding` already is.
 */
export function canSetLinkedInLeadGen(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInLeadGen);
}

/**
 * Whether a LinkedIn create may be a carousel: `format: "carousel"`, `carouselCards` and `carouselIntroText`
 * (campaign-service#665). Needs the LinkedIn creative asset path (`canUseLinkedInCreativeAssets`, which includes the
 * campaign-service create path), since each card's image is an asset stored for the brief, AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CAROUSEL`, which follows campaign-service's own `LINKEDIN_ADS_CAROUSEL_ENABLED`:
 * campaign-service refuses the fields while that is off, and the legacy creator ignores them.
 */
export function canSetLinkedInCarousel(): boolean {
  return canUseLinkedInCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInCarousel);
}

/**
 * Whether a LinkedIn create may be a document ad: `format: "document"`, `documentAssetId`, `documentTitle` and
 * `documentIntroText` (campaign-service#665), and whether the creative-asset upload takes a PDF. Needs the LinkedIn
 * creative asset path (`canUseLinkedInCreativeAssets`, which includes the campaign-service create path), since the PDF is
 * an asset stored for the brief, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT`, which follows campaign-service's own
 * `LINKEDIN_ADS_DOCUMENT_ENABLED`: campaign-service refuses the fields while that is off, and the legacy creator ignores them.
 */
export function canSetLinkedInDocument(): boolean {
  return canUseLinkedInCreativeAssets() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInDocument);
}

/**
 * Whether a LinkedIn create may boost an existing organization post: `format: "boost"` with `boostPost`
 * (campaign-service#673). Needs the campaign-service create path (`cutoverOwnsCreate`), since the legacy creator ignores
 * the fields, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_BOOST`, which follows campaign-service's own
 * `LINKEDIN_ADS_BOOST_POST_ENABLED`: campaign-service refuses the fields while that is off.
 */
export function canSetLinkedInBoost(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInBoost);
}

/**
 * Whether a LinkedIn create may choose Audience Expansion and the LinkedIn Audience Network: `audienceExpansionEnabled`
 * and `offsiteDeliveryEnabled` (campaign-service#667). Needs the campaign-service create path (`cutoverOwnsCreate`), since
 * the legacy creator ignores the fields, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DELIVERY_OPTIONS`, which follows
 * campaign-service's own `LINKEDIN_ADS_DELIVERY_OPTIONS_ENABLED`: campaign-service refuses the fields while that is off.
 */
export function canSetLinkedInDeliveryOptions(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInDeliveryOptions);
}

/**
 * Whether a LinkedIn create may pair `objective: "traffic"` with a manual bid (campaign-service#676). Needs the
 * campaign-service create path (`cutoverOwnsCreate`) AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TRAFFIC_MANUAL_BID`, which
 * follows campaign-service's own `LINKEDIN_ADS_TRAFFIC_MANUAL_BID_ENABLED`: campaign-service refuses the pair while that
 * is off.
 */
export function canSetLinkedInTrafficManualBid(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInTrafficManualBid);
}

/**
 * Whether a LinkedIn create may name `objective: "engagement"` for image, video and carousel ads (campaign-service#836).
 * `cutoverOwnsCreate()` and nothing else, like `canSetLinkedInVariantCopy`: campaign-service takes it with no flag of its
 * own, and the LEGACY creator ignores the objective and would create a Website visits campaign.
 */
export function canSetLinkedInEngagement(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a LinkedIn create may carry `locationFacet`, permanent location only (campaign-service#837). `cutoverOwnsCreate()`
 * and nothing else: campaign-service takes it with no flag of its own, and the LEGACY creator ignores it and would target
 * recent visitors too.
 */
export function canSetLinkedInLocationFacet(): boolean {
  return cutoverOwnsCreate();
}

/**
 * Whether a LinkedIn create may carry `creativeSelection`, the campaign's creative rotation (campaign-service#963). Needs
 * the campaign-service create path (`cutoverOwnsCreate`), since the legacy creator ignores the field, AND
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CREATIVE_ROTATION`, which follows campaign-service's own
 * `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED`: campaign-service refuses the field while that is off.
 */
export function canSetLinkedInCreativeRotation(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInCreativeRotation);
}

/**
 * Whether a LinkedIn create's `targeting` may name `ageRanges`, `genders` and `yearsOfExperienceRanges`
 * (campaign-service#975). Needs the campaign-service create path (`cutoverOwnsCreate`), since custom targeting does,
 * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_EXTRA_TARGETING_FACETS`, which follows campaign-service's own
 * `LINKEDIN_ADS_EXTRA_TARGETING_FACETS_ENABLED`: campaign-service refuses the facets while that is off.
 */
export function canSetLinkedInExtraTargetingFacets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInExtraTargetingFacets);
}

/**
 * Whether a live LinkedIn campaign's end date may be changed from the Optimize tab (LinkedIn brief row L20, #7462):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE`, which follows campaign-service's own
 * `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED`. No create-path condition: the lever addresses a campaign-service row by UUID.
 */
export function canUpdateLinkedInSchedule(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceLinkedInScheduleUpdate);
}

/**
 * Whether a live Reddit campaign's end date may be changed from the Optimize tab (#7515):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE`, which follows campaign-service's own
 * `REDDIT_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#903). No create-path condition.
 */
export function canUpdateRedditSchedule(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditScheduleUpdate);
}

/**
 * Whether a live Google Ads campaign's flight dates may be changed from the Optimize tab (#7548):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE`, which follows campaign-service's own
 * `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#925). No create-path condition.
 */
export function canUpdateGoogleSchedule(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleScheduleUpdate);
}

/**
 * Whether a live Meta campaign's end date may be changed from the Optimize tab (#7952):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE`, which follows campaign-service's own
 * `META_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#979). No create-path condition.
 */
export function canUpdateMetaSchedule(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaScheduleUpdate);
}

/**
 * Whether a live Reddit campaign's targeting may be read and changed from the Optimize tab (#7525):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE`, which follows campaign-service's own
 * `REDDIT_TARGETING_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#909, #912). No create-path condition, and
 * independent of LinkedIn's targeting flag.
 */
export function canUpdateRedditTargeting(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditTargetingUpdate);
}

/**
 * Whether one Reddit ad group or ad may be paused or resumed from the Optimize tab (#7524):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`, which follows campaign-service's own `REDDIT_ENTITY_STATUS_ENABLED`
 * (linuxfoundation/lfx-v2-campaign-service#908, #911). No create-path condition.
 */
export function canChangeRedditEntityStatus(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditEntityStatus);
}

/**
 * Whether one Reddit ad's creative may be changed from the Optimize tab (#7566):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`, which follows campaign-service's own
 * `REDDIT_AD_CREATIVE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#950), and only while campaign-service owns
 * the create. The action lives in the Ad groups panel, so it shows only where `canChangeRedditEntityStatus` holds too.
 */
export function canChangeRedditAdCreative(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditAdCreativeUpdate);
}

/**
 * Whether a live Reddit campaign's keyword-targeting panel on Optimize offers **Add keywords** (#7495):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD`, which follows campaign-service's own `REDDIT_KEYWORD_ADD_ENABLED`
 * (cs#891). No create-path condition: the lever addresses a campaign-service row by UUID.
 */
export function canAddRedditKeywords(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceRedditKeywordAdd);
}

/**
 * Whether a live Google Search row on Optimize offers **Add keywords** (G28, #7543):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD`, which follows campaign-service's own `GOOGLE_ADS_KEYWORD_ADD_ENABLED`
 * (cs#926).
 */
export function canAddGoogleKeywords(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleKeywordAdd);
}

/**
 * Whether one ad can be added to a live Meta campaign (#7959): `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD`, which follows
 * campaign-service's own `META_AD_ADD_ENABLED` (cs#1105). No create-path condition: the lever addresses a campaign-service
 * row by UUID.
 */
export function canAddMetaAd(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMetaAdAdd);
}

/**
 * Whether a live Google Ads row on Optimize offers the **Bid strategy** card (G27, #7572):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`, which follows campaign-service's own
 * `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED` (cs#957).
 */
export function canChangeGoogleBidStrategy(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleBidStrategyUpdate);
}

/**
 * Whether a live Google Search row on Optimize offers **Negatives** (G29, #7573):
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE`, which follows campaign-service's own
 * `GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` (cs#961).
 */
export function canEditGoogleNegatives(): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleNegativeKeywordRemove);
}

/**
 * Whether a create may select X (`twitter-ads`) and carry a `twitterConfig`.
 *
 * Needs the campaign-service create path to serve the create AND the X-create flag. The cutover
 * half is not a formality: the legacy creator has no X path, so with the cutover dark an X create
 * would be dropped while the rest of the request went ahead. It also admits an upload into the
 * brief's library alongside the asset flags, since the tweet image is a stored asset.
 */
export function canCreateTwitter(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceTwitterCreate);
}

/**
 * Whether an X create may carry `twitterConfig.geoTargets` (#7015): X create is open (`canCreateTwitter`) AND the X
 * locations flag says the deployed campaign-service has `TWITTER_CREATE_TARGETING_ENABLED` on, which refuses the list
 * while it is off.
 */
export function canSetTwitterGeoTargets(): boolean {
  return canCreateTwitter() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceTwitterGeoTargets);
}

/**
 * The LF X account's web event tag (#7021): `CAMPAIGN_TWITTER_WEB_EVENT_TAG`, normalised as campaign-service takes it,
 * or `null` when unset or malformed. Read per call, so an argocd change needs no restart. Never sent to the browser.
 */
export function twitterWebEventTag(): string | null {
  return normalizeTwitterWebEventTag(process.env[CAMPAIGN_TWITTER_WEB_EVENT_TAG_ENV]);
}

/**
 * Whether this deployment can send X website conversions (#7021): X create is open (`canCreateTwitter`), the flag says
 * the deployed campaign-service has `TWITTER_WEBSITE_CONVERSIONS_ENABLED` on, and a valid web event tag is configured.
 * The caller's `global_marketing_ops` is the controller's question (`twitterWebsiteConversionsForCaller`).
 */
export function canSetTwitterWebsiteConversions(): TwitterWebsiteConversionsDeployment {
  return twitterWebsiteConversionsDeployment(
    canCreateTwitter() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceTwitterWebsiteConversions),
    twitterWebEventTag()
  );
}

/**
 * Whether a Microsoft create may reference an uploaded image by `microsoftConfig.imageAssetId`.
 *
 * Needs the campaign-service create path to serve the create AND the Microsoft-assets flag. Like
 * the Meta sibling, the flag is not about URL signing: Microsoft's dispatch path uploads the stored
 * bytes to the account's media library and attaches them as an image ad extension. The legacy
 * creator reads no `imageAssetId`, hence the cutover half. Admits an upload into the brief's library
 * alongside the other asset flags.
 */
export function canUseMicrosoftCreativeAssets(): boolean {
  return cutoverOwnsCreate() && isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMicrosoftAssets);
}

/**
 * Whether an email stage may reference an uploaded image by `hubspotConfig.heroAssetId` (the header) or
 * `hubspotConfig.bodyImages[].assetId` (a newsletter's content images).
 *
 * Needs only the campaign-service create path: the email channel has no asset flag of its own, because
 * campaign-service's HubSpot dispatcher copies the stored bytes into the portal's file manager with no
 * URL signing and binds the asset store whenever its database is, so nothing else is there to assert. The
 * legacy creator has no HubSpot path at all, hence the cutover half. Admits an upload into the brief's
 * library alongside the paid-platform asset flags: without it, a deployment with every paid platform's
 * uploads off (a newsletter-only one, or a local environment) refused the newsletter header and content
 * image uploads the stage path would have honoured.
 */
export function canUseHubSpotCreativeAssets(): boolean {
  return cutoverOwnsCreate();
}

/**
 * One stored creative asset, snake_case upstream shape to the camelCase one the browser reads.
 *
 * Returns `null` rather than a partly-filled object when the answer is unusable, so the caller can
 * refuse the whole read: an asset whose id or mime type did not survive is an asset a slot grid
 * would render and an operator would then try to attach, and failing late on the ad platform is a
 * worse answer than failing here.
 *
 * `width`/`height` are carried only when upstream sent a usable pixel count. They are OPTIONAL
 * upstream and absent means UNKNOWN — the service began recording them in migration 000047, so an
 * asset stored before it has none. A fabricated 0 would read to a slot matcher as "fails every
 * minimum", which is a different and wrong answer, so an absent or unusable value stays absent.
 */
/** Raw bytes base64-encoded per chunk: a multiple of 3, so each chunk's encoding ends without padding and they join. */
const UPLOAD_BASE64_CHUNK_BYTES = 3 * 256 * 1024;

/**
 * The upload body's `"role":…,` member, written from fixed text: only `logo` and `image` exist, and anything else writes
 * nothing, so the body's size never depends on a caller's string.
 */
function creativeAssetUploadRoleField(role: CreativeAssetRole | undefined): string {
  switch (role) {
    case 'logo':
      return '"role":"logo",';
    case 'image':
      return '"role":"image",';
    default:
      return '';
  }
}

/**
 * The `upload-creative-asset` JSON body, `{"content_type":…,"role":…,"bytes":"<base64>"}`, written straight into one buffer
 * of its final size. A 30 MiB video (#5764 row 18) would otherwise sit in memory four times over (the bytes, the base64
 * string, the JSON string and its UTF-8 buffer); this holds the bytes and the body, and one chunk's string at a time.
 * `role` (lfx-v2-campaign-service#717) is written only when given.
 *
 * The email hero upload (`uploadEmailHeroImage`) sends the same body to its own route, without a role, so it takes this
 * builder too: that is why a hero image type, which can be a GIF, is accepted beside a creative-asset type.
 */
export function creativeAssetUploadBody(
  contentType: CreativeAssetUploadMimeType | CampaignEmailHeroImageMimeType,
  bytes: Buffer,
  role?: CreativeAssetRole
): Buffer {
  const roleField = creativeAssetUploadRoleField(role);
  const head = Buffer.from(`{"content_type":${JSON.stringify(contentType)},${roleField}"bytes":"`, 'utf8');
  const tail = Buffer.from('"}', 'utf8');
  const encodedLength = Math.ceil(bytes.byteLength / 3) * 4;
  const body = Buffer.allocUnsafe(head.byteLength + encodedLength + tail.byteLength);
  let offset = head.copy(body, 0);
  for (let start = 0; start < bytes.byteLength; start += UPLOAD_BASE64_CHUNK_BYTES) {
    offset += body.write(bytes.subarray(start, start + UPLOAD_BASE64_CHUNK_BYTES).toString('base64'), offset, 'latin1');
  }
  tail.copy(body, offset);
  return body;
}

/**
 * A stored MP4 (#5764 row 18) or PDF (campaign-service#665) as the library lists it, or `null` when the entry is not one
 * of this brief's. Neither records a file name or pixel size.
 */
function toStoredCreativeFile(asset: CampaignServiceCreativeAsset | undefined, briefId: string): StoredCreativeVideo | StoredCreativeDocument | null {
  const usable =
    typeof asset?.id === 'string' &&
    asset.id.length > 0 &&
    typeof asset.brief_id === 'string' &&
    asset.brief_id.toLowerCase() === briefId.toLowerCase() &&
    typeof asset.byte_size === 'number' &&
    Number.isFinite(asset.byte_size) &&
    typeof asset.checksum === 'string';
  return usable ? { id: asset.id, byteSize: asset.byte_size, checksum: asset.checksum } : null;
}

function toStoredCreativeAsset(asset: CampaignServiceCreativeAsset | undefined, briefId: string): StoredCreativeAsset | null {
  const usable =
    typeof asset?.id === 'string' &&
    asset.id.length > 0 &&
    typeof asset.project_id === 'string' &&
    asset.project_id.length > 0 &&
    typeof asset.brief_id === 'string' &&
    asset.brief_id.toLowerCase() === briefId.toLowerCase() &&
    isCreativeAssetMimeType(asset.mime_type) &&
    typeof asset.byte_size === 'number' &&
    Number.isFinite(asset.byte_size) &&
    typeof asset.checksum === 'string';
  if (!usable) {
    return null;
  }

  const stored: StoredCreativeAsset = {
    id: asset.id,
    projectId: asset.project_id,
    briefId: asset.brief_id,
    mimeType: asset.mime_type as CreativeAssetMimeType,
    byteSize: asset.byte_size,
    checksum: asset.checksum,
  };
  // `Minimum(1)` upstream, so a 0 or a negative is not a dimension this service recorded. `>= 1`
  // does NOT close the degenerate cases on its own — `Infinity >= 1` is true — so the finiteness
  // check carries its own weight here, as it does on `byte_size` above.
  if (typeof asset.width === 'number' && Number.isFinite(asset.width) && asset.width >= 1) {
    stored.width = asset.width;
  }
  if (typeof asset.height === 'number' && Number.isFinite(asset.height) && asset.height >= 1) {
    stored.height = asset.height;
  }
  // OPTIONAL upstream (#717): absent is unset, and a value this app does not know is treated the same.
  if (isCreativeAssetRole(asset.role)) {
    stored.role = asset.role;
  }
  return stored;
}

/**
 * One slot assignment, upstream shape to the browser's.
 *
 * `channel` is OPTIONAL upstream ("absent where the platform has a single ad shape") and stays
 * optional here — an empty string in its place would render as a channel named "" in a grid that
 * groups rows by it.
 */
function toCreativeSlotAssignment(entry: CampaignServiceCreativeAssetPlan['assignments'][number] | undefined): CreativeSlotAssignment | null {
  const usable =
    typeof entry?.slot_key === 'string' &&
    entry.slot_key.length > 0 &&
    typeof entry.platform === 'string' &&
    entry.platform.length > 0 &&
    typeof entry.slot === 'string' &&
    typeof entry.label === 'string' &&
    typeof entry.requirement === 'string' &&
    Array.isArray(entry.asset_ids) &&
    entry.asset_ids.every((id) => typeof id === 'string') &&
    typeof entry.min_count === 'number' &&
    Number.isFinite(entry.min_count) &&
    typeof entry.max_count === 'number' &&
    Number.isFinite(entry.max_count);
  if (!usable) {
    return null;
  }

  const assignment: CreativeSlotAssignment = {
    slotKey: entry.slot_key,
    platform: entry.platform,
    slot: entry.slot,
    label: entry.label,
    requirement: entry.requirement,
    assetIds: entry.asset_ids,
    minCount: entry.min_count,
    maxCount: entry.max_count,
  };
  if (typeof entry.channel === 'string' && entry.channel.length > 0) {
    assignment.channel = entry.channel;
  }
  return assignment;
}

/**
 * One slot gap, upstream shape to the browser's.
 *
 * Both `channel` and `slot_key` are OPTIONAL upstream, and `slot_key` is absent for a real reason
 * rather than as an omission: a requirement can span several slots with none of them required on
 * its own (Google wants Demand Gen's landscape and square marketing images only of each other), and
 * there is then no single slot to name. A banner reading such a gap shows the `label` and `reason`.
 */
function toCreativeSlotGap(entry: CampaignServiceCreativeAssetPlan['gaps'][number] | undefined): CreativeSlotGap | null {
  const usable =
    typeof entry?.platform === 'string' &&
    entry.platform.length > 0 &&
    typeof entry.label === 'string' &&
    typeof entry.need === 'number' &&
    Number.isFinite(entry.need) &&
    typeof entry.reason === 'string';
  if (!usable) {
    return null;
  }

  const gap: CreativeSlotGap = {
    platform: entry.platform,
    label: entry.label,
    need: entry.need,
    reason: entry.reason,
  };
  if (typeof entry.channel === 'string' && entry.channel.length > 0) {
    gap.channel = entry.channel;
  }
  if (typeof entry.slot_key === 'string' && entry.slot_key.length > 0) {
    gap.slotKey = entry.slot_key;
  }
  return gap;
}

export class CampaignServiceClient {
  private readonly microserviceProxy: MicroserviceProxyService;

  /**
   * Bounds on the lost-write reconciliation: how many times it reads, how long it waits between
   * attempts, and the WALL-CLOCK budget the whole loop may spend.
   *
   * Instance members rather than module constants: AGENTS.md's "all shared constants and interfaces live in `@lfx-one/shared`" rule keeps shared values in
   * `@lfx-one/shared`, and these are neither shared nor meaningful outside this client.
   *
   * The wall-clock bound is the one that actually holds. An earlier revision counted only the
   * sleeps and claimed "~2s added", which was wrong: `proxyRequestWithResponse` exposes no timeout
   * parameter, so every read carries the client default (30s, `api-client.service.ts`). Three hung
   * GETs plus the delays is ~92s of a session's save queue blocked before the original failure
   * even surfaces — and these saves are serialized, so the next Proceed waits behind it.
   */
  private readonly reconcileReadAttempts = 3;
  private readonly reconcileReadDelayMs = 1000;
  private readonly reconcileReadBudgetMs = 5000;

  public constructor(microserviceProxy?: MicroserviceProxyService) {
    this.microserviceProxy = microserviceProxy ?? new MicroserviceProxyService();
  }

  /**
   * List the campaigns belonging to a brief, from the platform's Query Service.
   *
   * NOT from campaign-service. That service has no list endpoint by DESIGN — `docs/architecture.md`
   * D5 and `docs/api-catalog.md` rule 3 give Query Service ownership of lists, and an earlier
   * attempt to add one (campaign-service PR #117) was built and withdrawn for exactly that reason.
   * The absent route is a decision, not a gap, so this reads the index instead.
   *
   * Scoped BOTH ways, and neither is redundant. `parent=project:<slug>` is what the platform
   * applies FGA against — campaign docs carry `AccessCheckRelation: campaign_manager` on that
   * project — so it is the authorization boundary, not a filter. `filters=brief_id:<id>` narrows
   * to the brief, and it has to be a filter rather than a parent because `ParentRefs` is
   * project-scoped only: there is no `brief:<id>` ref to address.
   *
   * The brief id is RE-CHECKED on every row rather than trusted from the filter. Whether
   * `data.brief_id` is a term field or an analysed one is the single assumption this read rests
   * on (LFXV2-3099), and an analysed field would match on token overlap — returning another
   * brief's campaigns for a similar id. A wrong row here would put one brief's campaigns, and
   * their spend, under another's. Cheap to verify, expensive to get wrong.
   *
   * `failOnPartial: true` because a truncated list is worse than an error: the caller cannot tell
   * a short list from a complete one, and the missing campaigns are live and spending.
   */
  public async listBriefCampaigns(req: Request, projectSlug: string, briefId: string): Promise<CampaignListResult> {
    if (projectSlug === '' || briefId === '') {
      // Refused rather than defaulted: a query missing either scope would either fail
      // authorization or, worse, widen past the brief the caller asked about.
      //
      // `possiblyStale: true` on a REFUSAL, which looks odd until you read what the field means to
      // a caller: `false` asserts the empty list is authoritative — that this brief has no
      // campaigns. Nothing was queried here, so that assertion would be manufactured from a
      // programming error, and it is exactly the false absence this field exists to prevent.
      //
      // The HTTP path reaches this on purpose for `capabilities_only=true` (#7301): the controller
      // sends a blank brief id, and this branch is the capabilities-alone answer, querying nothing.
      // A plain blank `brief_id` is still refused by the controller first.
      return {
        campaigns: [],
        possiblyStale: true,
        statusToggleEnabled: isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceStatusToggle),
        demandGenEnabled: canCreateDemandGen(),
        googleChannelsEnabled: canCreateGoogleChannels(),
        googleCreativeEnabled: cutoverOwnsCreate(),
        redditCreativeEnabled: canCreateRedditCreative(),
        redditAssetUploadEnabled: canUseRedditCreativeAssets(),
        redditConversionPixelEnabled: canSetRedditConversionPixel(),
        redditConversionEventEnabled: canSetRedditConversionEvent(),
        redditTargetingExclusionsEnabled: canSetRedditTargetingExclusions(),
        redditSubCountryGeoEnabled: canSetRedditSubCountryGeo(),
        redditTargetingLookupEnabled: canSearchRedditTargeting(),
        redditBidStrategiesEnabled: canSetRedditBidStrategies(),
        googleGeoTargetTypeEnabled: canSetGoogleGeoTargetType(),
        googleCountdownEnabled: canSetGoogleCountdown(),
        googleFrequencyCapEnabled: canSetGoogleFrequencyCap(),
        googleDemandGenChannelsEnabled: canSetGoogleDemandGenChannels(),
        googleCombinedAudiencesEnabled: canSetGoogleCombinedAudiences(),
        googleContentSuitabilityEnabled: canSetGoogleContentSuitability(),
        googleTrackingEnabled: canSetGoogleTracking(),
        googleTotalBudgetEnabled: canSetGoogleTotalBudget(),
        redditTargetingResolutionEnabled: canResolveRedditTargeting(),
        redditPlacementsEnabled: canSetRedditPlacements(),
        redditBudgetTypeEnabled: canSetRedditBudgetType(),
        redditAdPerVariantEnabled: canSetRedditAdPerVariant(),
        redditDemographicsEnabled: canSetRedditDemographics(),
        redditVideoEnabled: canSetRedditVideo(),
        redditCarouselEnabled: canSetRedditCarousel(),
        redditPixelListEnabled: canListRedditPixels(),
        redditRetargetingAudienceCreateEnabled: canCreateRedditRetargetingAudience(),
        redditAllowCommentsEnabled: canSetRedditAllowComments(),
        redditDisplayUrlEnabled: canSetRedditDisplayUrl(),
        redditAttributionWindowEnabled: canSetRedditAttributionWindow(),
        redditEventTrackersEnabled: canSetRedditEventTrackers(),
        redditExcludedSubCountryGeoEnabled: canSetRedditSubCountryExclusions(),
        redditNegativeKeywordsAtCreateEnabled: canSetRedditNegativeKeywordsAtCreate(),
        redditAdGroupBudgetsEnabled: canSetRedditAdGroupBudgets(),
        redditSpendCapEnabled: canSetRedditSpendCap(),
        redditLeadGenerationEnabled: canSetRedditLeadGeneration(),
        redditManualCpmCpvEnabled: canSetRedditManualCpmCpv(),
        googleAssetUploadEnabled: canUseGoogleCreativeAssets(),
        metaCreativeEnabled: cutoverOwnsCreate(),
        metaAssetUploadEnabled: canUseMetaCreativeAssets(),
        linkedInAssetUploadEnabled: canUseLinkedInCreativeAssets(),
        linkedInTargetingEditEnabled: canEditLinkedInTargeting(),
        linkedInAccountSelectionEnabled: canChooseLinkedInAdAccount(),
        linkedInDailyCapEnabled: canSetLinkedInDailyCap(),
        linkedInVariantCopyEnabled: canSetLinkedInVariantCopy(),
        linkedInCallToActionEnabled: canSetLinkedInCallToAction(),
        linkedInTextAdsEnabled: canSetLinkedInTextAds(),
        linkedInVideoAdsEnabled: canSetLinkedInVideoAds(),
        linkedInTargetCostEnabled: canSetLinkedInTargetCost(),
        linkedInTargetingEnabled: canSetLinkedInTargeting(),
        linkedInConversionsEnabled: canSetLinkedInConversions(),
        linkedInLeadGenEnabled: canSetLinkedInLeadGen(),
        linkedInCarouselEnabled: canSetLinkedInCarousel(),
        linkedInDocumentEnabled: canSetLinkedInDocument(),
        linkedInBoostEnabled: canSetLinkedInBoost(),
        linkedInDeliveryOptionsEnabled: canSetLinkedInDeliveryOptions(),
        linkedInTrafficManualBidEnabled: canSetLinkedInTrafficManualBid(),
        linkedInEngagementEnabled: canSetLinkedInEngagement(),
        linkedInLocationFacetEnabled: canSetLinkedInLocationFacet(),
        linkedInCreativeRotationEnabled: canSetLinkedInCreativeRotation(),
        linkedInExtraTargetingFacetsEnabled: canSetLinkedInExtraTargetingFacets(),
        linkedInScheduleUpdateEnabled: canUpdateLinkedInSchedule(),
        redditScheduleUpdateEnabled: canUpdateRedditSchedule(),
        googleScheduleUpdateEnabled: canUpdateGoogleSchedule(),
        metaScheduleUpdateEnabled: canUpdateMetaSchedule(),
        redditTargetingUpdateEnabled: canUpdateRedditTargeting(),
        redditEntityStatusEnabled: canChangeRedditEntityStatus(),
        redditAdCreativeUpdateEnabled: canChangeRedditAdCreative(),
        redditKeywordAddEnabled: canAddRedditKeywords(),
        googleKeywordAddEnabled: canAddGoogleKeywords(),
        metaAdAddEnabled: canAddMetaAd(),
        googleBidStrategyUpdateEnabled: canChangeGoogleBidStrategy(),
        googleNegativeKeywordRemoveEnabled: canEditGoogleNegatives(),
        microsoftAssetUploadEnabled: canUseMicrosoftCreativeAssets(),
        biddingEnabled: canCreateWithBidding(),
        microsoftScheduleEnabled: canCreateMicrosoftSchedule(),
        microsoftNegativeKeywordsEnabled: canSetMicrosoftNegativeKeywords(),
        twitterCreateEnabled: canCreateTwitter(),
        twitterGeoTargetsEnabled: canSetTwitterGeoTargets(),
        metaInstagramDsaEnabled: canCreateMetaInstagramDsa(),
        metaAudienceTargetingEnabled: canSetMetaAudienceTargeting(),
        metaCallToActionEnabled: canSetMetaCallToAction(),
        metaConversionEventEnabled: canSetMetaConversionEvent(),
        metaOptimizationGoalEnabled: canSetMetaOptimizationGoal(),
        metaMoreOptimizationGoalsEnabled: canSetMetaMoreOptimizationGoals(),
        metaWebsiteLeadsEnabled: canSetMetaWebsiteLeads(),
        metaAttributionSettingEnabled: canSetMetaAttributionSetting(),
        metaInterestTargetingEnabled: canSetMetaInterestTargeting(),
        metaBehaviorTargetingEnabled: canSetMetaBehaviorTargeting(),
        metaLocaleTargetingEnabled: canSetMetaLocaleTargeting(),
        metaRegionTargetingEnabled: canSetMetaRegionTargeting(),
        metaDeviceTargetingEnabled: canSetMetaDeviceTargeting(),
        metaOsTargetingEnabled: canSetMetaOsTargeting(),
        metaAdScheduleEnabled: canSetMetaAdSchedule(),
        metaFrequencyCapEnabled: canSetMetaFrequencyCap(),
        metaCarouselEnabled: canSetMetaCarousel(),
        metaCarouselCardLinksEnabled: canSetMetaCarouselCardLinks(),
        metaCarouselVideoEnabled: canSetMetaCarouselVideo(),
        metaLeadFormMediaEnabled: canSetMetaLeadFormMedia(),
        metaPixelListEnabled: canListMetaPixels(),
        metaInstagramAccountListEnabled: canListMetaInstagramAccounts(),
        metaAudienceEstimateEnabled: canEstimateMetaAudience(),
        metaSpendCapEnabled: canSetMetaSpendCap(),
        metaBrandSafetyEnabled: canSetMetaBrandSafety(),
        metaAdvantageCreativeEnabled: canSetMetaAdvantageCreative(),
        metaAdvantagePlacementsEnabled: canSetMetaAdvantagePlacements(),
        metaCampaignBudgetEnabled: canSetMetaCampaignBudget(),
        metaAdvantagePlusEnabled: canSetMetaAdvantagePlus(),
        metaSpecialAdCategoriesEnabled: canSetMetaSpecialAdCategories(),
        metaValueBiddingEnabled: canSetMetaValueBidding(),
        metaCustomConversionEnabled: canSetMetaCustomConversion(),
        metaDynamicCreativeEnabled: canSetMetaDynamicCreative(),
        metaBoostPostEnabled: canSetMetaBoostPost(),
        metaMessageAppEnabled: canSetMetaMessageApp(),
        metaCallAdsEnabled: canSetMetaCallPhoneNumber(),
        metaCostCapEnabled: canSetMetaCostCap(),
        metaMorePlacementsEnabled: canSetMetaMorePlacements(),
        metaStoryImageEnabled: canSetMetaStoryImage(),
        metaAdSetsEnabled: canSetMetaAdSets(),
        metaVideoEnabled: canSetMetaVideo(),
        metaVideoThumbnailEnabled: canSetMetaVideoThumbnail(),
        // Per caller, so never granted here: `CampaignController.listBriefCampaigns` sets it.
        googleAudienceSegmentsEnabled: false,
        googleGeoSearchEnabled: canSearchGoogleGeoTargets(),
        multiCampaignPlatforms: multiCampaignPlatforms(),
      };
    }

    const docs = await fetchAllQueryResources<CampaignIndexDoc>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CampaignIndexDoc>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'campaign',
          parent: `project:${projectSlug}`,
          filters: [`brief_id:${briefId}`],
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    // Derive the ETag here, where the wire contract lives. The index stores `version` only, but a
    // write against a campaign needs `If-Match`, and campaign-service's ETag is exactly
    // `"<version>"` — quotes included (`briefETag` in internal/service/brief.go). Deriving it once
    // beats leaving each caller to rediscover a quoting rule that only Go source states; a caller
    // that got it wrong would see a 412 and read it as someone else's concurrent edit.
    // `adopted` is kept only as a literal `true` (`withAdoptedMarker`): it withholds Resume on the row.
    const campaigns = docs
      .filter((d) => d?.brief_id === briefId)
      .map((d) => withAdoptedMarker({ ...d, etag: typeof d.version === 'number' ? `"${d.version}"` : undefined }));
    if (campaigns.length !== docs.length) {
      // The filter matched rows this brief does not own — the field is analysed, not a term, or
      // the contract moved. Report it loudly: the rows are dropped here, but every other consumer
      // of this filter has the same exposure.
      logger.warning(req, 'list_brief_campaigns', 'query returned campaigns belonging to another brief', {
        briefId,
        returned: docs.length,
        kept: campaigns.length,
      });
    }

    // An empty result is ambiguous by construction: indexing is asynchronous, so "not indexed
    // yet" and "none exist" are the same answer here. Say so rather than letting the caller read
    // absence as proof.
    // Reported with the list because the client cannot infer it: this read is ungated, while the
    // toggle route refuses every UUID when the flag is off. The chart now ships the flag on, but
    // it is read per request from the environment, so a values override or a not-yet-rolled pod
    // still answers off — and that deployment would render controls that can only fail. Read at
    // request time rather than cached, so a flag flip does not need a redeploy of this process to
    // take effect on the next list.
    //
    // `demandGenEnabled` rides along for the same reason and is read the same way: the create
    // route refuses `demand-gen` unless its own flag is on, and nothing in the create request
    // tells the client that in advance.
    return {
      campaigns,
      possiblyStale: campaigns.length === 0,
      statusToggleEnabled: isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceStatusToggle),
      demandGenEnabled: canCreateDemandGen(),
      googleChannelsEnabled: canCreateGoogleChannels(),
      googleCreativeEnabled: cutoverOwnsCreate(),
      redditCreativeEnabled: canCreateRedditCreative(),
      redditAssetUploadEnabled: canUseRedditCreativeAssets(),
      redditConversionPixelEnabled: canSetRedditConversionPixel(),
      redditConversionEventEnabled: canSetRedditConversionEvent(),
      redditTargetingExclusionsEnabled: canSetRedditTargetingExclusions(),
      redditSubCountryGeoEnabled: canSetRedditSubCountryGeo(),
      redditTargetingLookupEnabled: canSearchRedditTargeting(),
      redditBidStrategiesEnabled: canSetRedditBidStrategies(),
      googleGeoTargetTypeEnabled: canSetGoogleGeoTargetType(),
      googleCountdownEnabled: canSetGoogleCountdown(),
      googleFrequencyCapEnabled: canSetGoogleFrequencyCap(),
      googleDemandGenChannelsEnabled: canSetGoogleDemandGenChannels(),
      googleCombinedAudiencesEnabled: canSetGoogleCombinedAudiences(),
      googleContentSuitabilityEnabled: canSetGoogleContentSuitability(),
      googleTrackingEnabled: canSetGoogleTracking(),
      googleTotalBudgetEnabled: canSetGoogleTotalBudget(),
      redditTargetingResolutionEnabled: canResolveRedditTargeting(),
      redditPlacementsEnabled: canSetRedditPlacements(),
      redditBudgetTypeEnabled: canSetRedditBudgetType(),
      redditAdPerVariantEnabled: canSetRedditAdPerVariant(),
      redditDemographicsEnabled: canSetRedditDemographics(),
      redditVideoEnabled: canSetRedditVideo(),
      redditCarouselEnabled: canSetRedditCarousel(),
      redditPixelListEnabled: canListRedditPixels(),
      redditRetargetingAudienceCreateEnabled: canCreateRedditRetargetingAudience(),
      redditAllowCommentsEnabled: canSetRedditAllowComments(),
      redditDisplayUrlEnabled: canSetRedditDisplayUrl(),
      redditAttributionWindowEnabled: canSetRedditAttributionWindow(),
      redditEventTrackersEnabled: canSetRedditEventTrackers(),
      redditExcludedSubCountryGeoEnabled: canSetRedditSubCountryExclusions(),
      redditNegativeKeywordsAtCreateEnabled: canSetRedditNegativeKeywordsAtCreate(),
      redditAdGroupBudgetsEnabled: canSetRedditAdGroupBudgets(),
      redditSpendCapEnabled: canSetRedditSpendCap(),
      redditLeadGenerationEnabled: canSetRedditLeadGeneration(),
      redditManualCpmCpvEnabled: canSetRedditManualCpmCpv(),
      googleAssetUploadEnabled: canUseGoogleCreativeAssets(),
      metaCreativeEnabled: cutoverOwnsCreate(),
      metaAssetUploadEnabled: canUseMetaCreativeAssets(),
      linkedInAssetUploadEnabled: canUseLinkedInCreativeAssets(),
      linkedInTargetingEditEnabled: canEditLinkedInTargeting(),
      linkedInAccountSelectionEnabled: canChooseLinkedInAdAccount(),
      linkedInDailyCapEnabled: canSetLinkedInDailyCap(),
      linkedInVariantCopyEnabled: canSetLinkedInVariantCopy(),
      linkedInCallToActionEnabled: canSetLinkedInCallToAction(),
      linkedInTextAdsEnabled: canSetLinkedInTextAds(),
      linkedInVideoAdsEnabled: canSetLinkedInVideoAds(),
      linkedInTargetCostEnabled: canSetLinkedInTargetCost(),
      linkedInTargetingEnabled: canSetLinkedInTargeting(),
      linkedInConversionsEnabled: canSetLinkedInConversions(),
      linkedInLeadGenEnabled: canSetLinkedInLeadGen(),
      linkedInCarouselEnabled: canSetLinkedInCarousel(),
      linkedInDocumentEnabled: canSetLinkedInDocument(),
      linkedInBoostEnabled: canSetLinkedInBoost(),
      linkedInDeliveryOptionsEnabled: canSetLinkedInDeliveryOptions(),
      linkedInTrafficManualBidEnabled: canSetLinkedInTrafficManualBid(),
      linkedInEngagementEnabled: canSetLinkedInEngagement(),
      linkedInLocationFacetEnabled: canSetLinkedInLocationFacet(),
      linkedInCreativeRotationEnabled: canSetLinkedInCreativeRotation(),
      linkedInExtraTargetingFacetsEnabled: canSetLinkedInExtraTargetingFacets(),
      linkedInScheduleUpdateEnabled: canUpdateLinkedInSchedule(),
      redditScheduleUpdateEnabled: canUpdateRedditSchedule(),
      googleScheduleUpdateEnabled: canUpdateGoogleSchedule(),
      metaScheduleUpdateEnabled: canUpdateMetaSchedule(),
      redditTargetingUpdateEnabled: canUpdateRedditTargeting(),
      redditEntityStatusEnabled: canChangeRedditEntityStatus(),
      redditAdCreativeUpdateEnabled: canChangeRedditAdCreative(),
      redditKeywordAddEnabled: canAddRedditKeywords(),
      googleKeywordAddEnabled: canAddGoogleKeywords(),
      metaAdAddEnabled: canAddMetaAd(),
      googleBidStrategyUpdateEnabled: canChangeGoogleBidStrategy(),
      googleNegativeKeywordRemoveEnabled: canEditGoogleNegatives(),
      microsoftAssetUploadEnabled: canUseMicrosoftCreativeAssets(),
      biddingEnabled: canCreateWithBidding(),
      microsoftScheduleEnabled: canCreateMicrosoftSchedule(),
      microsoftNegativeKeywordsEnabled: canSetMicrosoftNegativeKeywords(),
      twitterCreateEnabled: canCreateTwitter(),
      twitterGeoTargetsEnabled: canSetTwitterGeoTargets(),
      metaInstagramDsaEnabled: canCreateMetaInstagramDsa(),
      metaAudienceTargetingEnabled: canSetMetaAudienceTargeting(),
      metaCallToActionEnabled: canSetMetaCallToAction(),
      metaConversionEventEnabled: canSetMetaConversionEvent(),
      metaOptimizationGoalEnabled: canSetMetaOptimizationGoal(),
      metaMoreOptimizationGoalsEnabled: canSetMetaMoreOptimizationGoals(),
      metaWebsiteLeadsEnabled: canSetMetaWebsiteLeads(),
      metaAttributionSettingEnabled: canSetMetaAttributionSetting(),
      metaInterestTargetingEnabled: canSetMetaInterestTargeting(),
      metaBehaviorTargetingEnabled: canSetMetaBehaviorTargeting(),
      metaLocaleTargetingEnabled: canSetMetaLocaleTargeting(),
      metaRegionTargetingEnabled: canSetMetaRegionTargeting(),
      metaDeviceTargetingEnabled: canSetMetaDeviceTargeting(),
      metaOsTargetingEnabled: canSetMetaOsTargeting(),
      metaAdScheduleEnabled: canSetMetaAdSchedule(),
      metaFrequencyCapEnabled: canSetMetaFrequencyCap(),
      metaCarouselEnabled: canSetMetaCarousel(),
      metaCarouselCardLinksEnabled: canSetMetaCarouselCardLinks(),
      metaCarouselVideoEnabled: canSetMetaCarouselVideo(),
      metaLeadFormMediaEnabled: canSetMetaLeadFormMedia(),
      metaPixelListEnabled: canListMetaPixels(),
      metaInstagramAccountListEnabled: canListMetaInstagramAccounts(),
      metaAudienceEstimateEnabled: canEstimateMetaAudience(),
      metaSpendCapEnabled: canSetMetaSpendCap(),
      metaBrandSafetyEnabled: canSetMetaBrandSafety(),
      metaAdvantageCreativeEnabled: canSetMetaAdvantageCreative(),
      metaAdvantagePlacementsEnabled: canSetMetaAdvantagePlacements(),
      metaCampaignBudgetEnabled: canSetMetaCampaignBudget(),
      metaAdvantagePlusEnabled: canSetMetaAdvantagePlus(),
      metaSpecialAdCategoriesEnabled: canSetMetaSpecialAdCategories(),
      metaValueBiddingEnabled: canSetMetaValueBidding(),
      metaCustomConversionEnabled: canSetMetaCustomConversion(),
      metaDynamicCreativeEnabled: canSetMetaDynamicCreative(),
      metaBoostPostEnabled: canSetMetaBoostPost(),
      metaMessageAppEnabled: canSetMetaMessageApp(),
      metaCallAdsEnabled: canSetMetaCallPhoneNumber(),
      metaCostCapEnabled: canSetMetaCostCap(),
      metaMorePlacementsEnabled: canSetMetaMorePlacements(),
      metaStoryImageEnabled: canSetMetaStoryImage(),
      metaAdSetsEnabled: canSetMetaAdSets(),
      metaVideoEnabled: canSetMetaVideo(),
      metaVideoThumbnailEnabled: canSetMetaVideoThumbnail(),
      // Per caller, so never granted here: `CampaignController.listBriefCampaigns` sets it.
      googleAudienceSegmentsEnabled: false,
      googleGeoSearchEnabled: canSearchGoogleGeoTargets(),
      multiCampaignPlatforms: multiCampaignPlatforms(),
    };
  }

  /**
   * Read a campaign-creation job's status.
   *
   * The path this replaces keeps jobs in an in-process `Map`
   * (`campaign-proxy.service.ts`), which only works while every poll happens to land on the
   * pod that started the job — the code already logs that symptom by name. campaign-service
   * persists jobs, so this survives a replica switch.
   *
   * An upstream 404 becomes `not_found`, not a thrown error, because that is what the path
   * being replaced returns for an unknown job — and the poller has an arm for it
   * (`campaign.service.ts` renders "Lost connection to the campaign creation process"). A
   * flagged cutover whose two sides disagree on a reachable outcome is not a cutover; it is a
   * second behavior hidden behind an environment variable, and the difference would surface
   * only for the expired-job case nobody exercises before shipping.
   *
   * ONLY campaign-service's OWN 404, and the distinction matters most during the cutover this
   * flag gates. A bare `statusCode === 404` also catches a 404 the GATEWAY produced because the
   * campaign-service route is absent or misrouted — the single most likely way the cutover fails
   * on first deploy. Because `not_found` is terminal for the poller, that misconfiguration would
   * be reported to the user as a lost campaign and the real fault would never surface. So the
   * translation requires the typed body campaign-service returns for an unknown job,
   * `{"code":"404","message":...}` (its Goa `not-found-error`, populated at
   * `internal/service/brief.go`: `&briefs.NotFoundError{Code: "404", ...}`). Traefik's own 404 is
   * plain text, which `api-client.service.ts` leaves as a null `errorBody`, so it cannot pass.
   *
   * Every other failure — a 401, a 503, a gateway timeout, an untyped 404 — is rethrown, because
   * those mean the status is UNKNOWN, and reporting unknown as `not_found` would tell the user
   * their campaign creation was lost when it may be running perfectly well. Note the asymmetry is
   * deliberate: if campaign-service ever changes that body shape, a real expired job surfaces as
   * an error rather than as a false "lost" — loud instead of quietly wrong.
   *
   * ## Scoped to the project that owns the job
   *
   * `projectSlug` is a REQUIRED parameter rather than a module constant, and that change is the
   * other half of the creation cutover rather than a tidy-up. The constant was `'tlf'`, and its
   * comment said exactly why it was survivable: `isCampaignServiceJobId` only routes UUIDs here,
   * and no UUID job could exist until creation went through campaign-service. Creating through
   * campaign-service is precisely what makes UUID jobs real, so a CNCF user's poll would have
   * been issued under TLF's scope — and `GetJob` joins `b.project_id = $2` with an EXACT
   * comparison, so it would answer `not_found` for a job that exists and is running.
   *
   * `not_found` is TERMINAL for the poller, so that would be reported to the user as a lost
   * campaign. Hence both halves in one change (LFXV2-3195).
   *
   * Still a SLUG on the wire, never a uid: `campaign_briefs.project_id` stores the slug the
   * create was made with, and the poll's join is an exact string comparison.
   */
  public async getJobStatus(req: Request, jobId: string, projectSlug: string): Promise<CampaignJobStatus> {
    try {
      const response = await this.microserviceProxy.proxyRequest<CampaignServiceJobPollResponse>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `/projects/${encodePathSegment(projectSlug)}/jobs/${encodePathSegment(jobId)}`,
        'GET'
      );
      return adaptJobPollResponse(response);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody)) {
        return { status: 'not_found', error: JOB_LOST_MESSAGE };
      }
      throw error;
    }
  }

  /**
   * Save the generated brief, creating it the first time and replacing it thereafter.
   *
   * campaign-service has no upsert, so this is find-then-create-or-update, and the find is not
   * an optimisation — it is how the second save of an event reaches `update-brief` at all.
   * `create-brief` cannot produce a duplicate: migration 000003 puts a partial unique index on
   * `(project_id, event_slug) WHERE status <> 'archived'`, and `CreateBrief` maps that violation
   * to `ErrConflict` -> 409. Without the find, every save after the first would simply 409. The
   * 404 arm is the documented happy path, not an error: `design/brief.go:302` calls it "the
   * ordinary first-time-generation case".
   *
   * The 404 is gated on campaign-service's own typed body for the same reason `getJobStatus`
   * gates its own, and the consequence here is worse. A gateway 404 — the campaign-service route
   * absent or misrouted, the single most likely first-deploy failure — read as "no brief yet"
   * would send this to `create-brief` on every save, and the moment the route came up the user
   * would have one brief row per attempt.
   *
   * There is no retry on `PreconditionFailed`. A 412 means another writer replaced this brief
   * between the find and the PUT; re-reading and overwriting would silently discard their work.
   * The user is told instead — see the caller.
   *
   * A 409 from `create-brief` is NOT retried as a replace either, for a reason that is easy to
   * get backwards. Two saves of the same event can both find 404 and both POST; the one that
   * collides is whichever POST landed second, and that is not the one that STARTED second. A
   * retry would make the collision's loser the final writer unconditionally, so a slow earlier
   * save would overwrite a newer brief that had already succeeded — after the UI had shown the
   * user "Brief saved." Nothing on this side of the connection can order the two. The conflict
   * is reported instead, and the concurrency it comes from is removed where it is actually
   * knowable: `campaigns.component.ts` runs a session's saves strictly one at a time, so the
   * second save finds the first one's brief and takes the replace path — which it is entitled
   * to, because the first save recorded the created id and the second sends it back as proof of
   * ownership. Without that hand-back the guard below would refuse a user re-proceeding on their
   * own brief.
   *
   * `projectSlug` is the foundation the user has selected, NOT a constant. `/foundation/campaigns`
   * is reachable by an ED of any foundation (`campaignAccessGuard` gates on persona, and
   * `projectQueryParamGuard` seeds the context from `?project=`), while campaign-service scopes
   * and authorises every brief on its project. Hard-coding `tlf` would either 403 a CNCF ED or —
   * for an LF staffer who also holds TLF access — file their CNCF work in TLF's brief table,
   * where the partial unique index on `(project_id, event_slug)` then collides it with unrelated
   * TLF work for the same event.
   */
  public async saveBrief(
    req: Request,
    brief: CampaignBriefOutput,
    eventSlug: string,
    projectSlug: string,
    knownBriefId: string | null = null,
    knownEtag: string | null = null,
    allowEtagFallback = false,
    merge: CampaignBriefMergeRequest | null = null
  ): Promise<CampaignBriefPersistResult> {
    const basePath = `/projects/${encodePathSegment(projectSlug)}/briefs`;
    const envelope: CampaignServiceBriefEnvelope = { brief: toBriefInput(brief, eventSlug) };
    // Keyed on the brief's OWN identity, so a save looks for the row it is about to replace rather
    // than for whatever brief this event happens to have. Without the delivery type an email save
    // would find the paid brief, decide it already owns the event, and PUT over it.
    const existing = await this.findBrief(req, basePath, eventSlug, brief.deliveryType ?? 'paid-marketing', brief.emailStage ?? '');

    // A merge save (#7313) writes its platforms' sections INTO the stored brief, so it never replaces content the caller
    // was not shown and needs no ownership proof; see `mergeIntoBrief`. With no stored brief it is an ordinary create.
    if (merge !== null && existing !== null) {
      return this.mergeIntoBrief(req, basePath, brief, existing, merge, { owned: knownBriefId === existing.brief.id, etag: knownEtag }, eventSlug);
    }

    // A row exists that the caller cannot prove it owns: REFUSE rather than replace. (A merge save returned above:
    // `mergeIntoBrief` writes only what the caller generated and confirmed, so it needs no ownership proof.)
    //
    // This is the guard for LFXV2-3200. Without it the update branch below is reachable by a
    // caller that never saw the stored brief, and it overwrites content the user was never
    // shown.
    //
    // `knownBriefId` defaults to null, and there are two ways a caller comes to hold one.
    //
    // By having created the brief itself. `CampaignsComponent` records the id a
    // successful save returns, so the second Proceed of a session sends it and takes the ordinary
    // replace path. Note this parameter is NOT reliably null here: recording the created id
    // populates it, so any logic must read the value rather than assume its absence.
    //
    // After a RELOAD: by restoring. `loadBrief` finds the stored brief, the user accepts the
    // Restore offer, and `onRestoreSavedBrief` records the id and ETag — so a fresh session or a
    // second tab CAN come to own a brief it did not write, which is how the refusal below is
    // escapable at all, exactly as its user-facing message says.
    //
    // A caller still arrives with null whenever that offer never ran. Two routes lead there and
    // only one involves a slug mismatch:
    //
    //   1. The lookup's slug (last path segment of the pasted URL) and the save's slug
    //      (`brief.eventDetails.slug`, from the scrape) diverge, so the Restore offer never
    //      appears, the user regenerates, and THIS find hits the row the offer missed.
    //   2. No divergence at all — a reload, or a second tab, where the offer never ran because
    //      the page starts empty and `loadBrief` fires only once the event URL is re-entered.
    //      The page holds no brief id, the slugs match perfectly, and the save would still
    //      replace a brief whose contents the caller never read.
    //
    // Route 2 is why normalizing the two slug derivations is not the fix: it would close route
    // 1 and leave route 2 wide open. Ownership is the property that actually distinguishes
    // "the user is editing the brief they are looking at" from "a fresh session happens to
    // collide on the same event", and `knownBriefId` is how the caller asserts it — it comes
    // from `loadBrief`, so it exists only when the brief on screen came out of storage.
    if (existing !== null && knownBriefId !== existing.brief.id) {
      // The id is deliberately WITHHELD on this refusal. Returning it told a caller the id of a
      // brief it was just told it does not own — and `etag_fallback` then let it replay that id
      // as proof of ownership, overwriting content it had never opened. Omit the id and the
      // replay has nothing to replay.
      //
      // Nothing needs it: the UI renders only the message for this conflict, never the id, and a
      // caller that legitimately owns the brief already holds its id from the save that created
      // or loaded it.
      return {
        enabled: true,
        briefId: '',
        etag: null,
        created: false,
        approved: false,
        conflict: 'unowned-brief-exists',
      };
    }

    if (existing === null) {
      let created;
      try {
        created = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(
          req,
          'LFX_V2_CAMPAIGN_SERVICE',
          basePath,
          'POST',
          undefined,
          envelope
        );
      } catch (error) {
        // An INDETERMINATE create is the one failure this phase cannot walk away from. If the
        // POST committed but its response was lost — a timeout, a reset, a gateway 5xx — the
        // caller never learns the id, and with no read path every later save finds that row with
        // no id to name it and is refused as `unowned-brief-exists`. The user's work is stranded
        // behind a row they created seconds earlier.
        //
        // campaign-service declares no idempotency key on the brief endpoints, so the only
        // reconciliation available is to look again.
        const reconciled = await this.reconcileLostCreate(req, basePath, eventSlug, envelope, error);
        if (reconciled === null) {
          throw error;
        }
        created = reconciled;
      }
      return this.approveBrief(req, basePath, created, true);
    }

    return this.replaceBrief(req, basePath, envelope, existing, knownEtag, allowEtagFallback, eventSlug);
  }

  /**
   * Read back the brief saved for this event slug.
   *
   * The inverse of `saveBrief`, and it reuses the same find so the two agree on what "no brief"
   * means — including the 404 gating. A gateway 404 read as "none" would be worse here than a
   * thrown error: the page would silently offer a blank Planning tab for an event that already
   * has an approved brief, and the first save after that is an UPDATE that replaces it.
   *
   * `unreadable` rather than `none` when the row cannot be mapped back, for the same reason. The
   * three outcomes are the caller's to render; see `CampaignBriefLoadResult`.
   *
   * `projectSlug` is the selected foundation, and it has to be the SAME one `saveBrief` filed
   * under or the two halves of persistence disagree about which brief belongs to this event.
   * A constant here would be worse than on the write side: reading TLF's table for a CNCF ED
   * either finds nothing — a blank Planning tab for an event that already has an approved brief,
   * whose next save is an UPDATE that replaces it — or finds TLF's brief and offers to restore
   * another foundation's work into theirs.
   */
  public async loadBrief(
    req: Request,
    eventSlug: string,
    projectSlug: string,
    deliveryType: CampaignDeliveryType = 'paid-marketing',
    // Which send in an email series to open. Empty addresses the paid brief, which has no series.
    stage = ''
  ): Promise<CampaignBriefLoadResult> {
    const basePath = `/projects/${encodePathSegment(projectSlug)}/briefs`;
    const found = await this.findBrief(req, basePath, eventSlug, deliveryType, stage);

    if (found === null) {
      return { status: 'none', briefId: null, brief: null, etag: null, approved: false };
    }

    // `found.etag` is CARRIED, and the reason is the hazard it closes (LFXV2-3204).
    //
    // An earlier revision dropped it, reasoning that this read hands its result to a component
    // which may sit on it for minutes, so the validator would usually be stale by the time it
    // was used — and `replaceBrief` re-reads the current one anyway. The second half is what
    // made dropping it unsafe: re-reading means the PUT carries whatever version is current at
    // SAVE time, not the one the user was shown. That find runs inside the save, so its
    // validator always matches and the precondition can never fire. A concurrent editor's change
    // was therefore overwritten rather than rejected — last-write-wins between two people
    // editing the same brief.
    //
    // Staleness was never the failure mode to design against: a validator that is stale because
    // someone else moved the row is exactly the case that SHOULD 412. `replaceBrief` prefers a
    // caller-supplied ETag over its own read for this reason, and the restore path now supplies
    // this one, so the first save after a restore is refused as `stale-brief` instead of
    // silently replacing the other writer's content.
    //
    // This remains NARROWER than the hazard LFXV2-3200 closes. That ownership guard stops a
    // caller replacing a brief it never saw at all — the case a reload or a second tab reaches
    // with no coordination. This one needs two editors who have both deliberately loaded the
    // same brief, and layers on top of that guard rather than replacing it.
    const brief = fromBriefResponse(found.brief);
    // Only the exact `approved` token counts. A brief left in `draft` by a failed approve step is
    // stored but unusable -- `build-audience` and campaign creation both gate on `approved` -- and
    // restoring it suppresses the save that would otherwise retry. So this value is what the
    // restore path ACTS on: a `false` here is what makes it approve the stored row through
    // `approveStoredBrief`, writing nothing. Any other or unreadable value is treated as NOT
    // approved; claiming approval we cannot see is the one answer that silently strands the brief,
    // because it skips that approval and leaves campaign creation refusing a brief the UI calls
    // ready.
    const approved = found.brief.status === 'approved';

    // Defence in depth, and no longer the thing that keeps the surfaces apart. Since LFXV2-3198's
    // schema half, campaign-service keys a brief on `(project, event_slug, delivery_type, stage)`
    // and the lookup above sends all four, so a mismatched row cannot come back from a correct
    // service. This stays because the consequence of one arriving anyway — a paid brief opened on
    // the email planner, carrying RSA headlines and a keyword list — is bad enough to be worth a
    // second check that costs one comparison, and because a stale upstream during a rollout is
    // exactly when the wrong row would arrive.
    //
    // `none` rather than a distinct status: the row is not this surface's to open, so the offer it
    // drives should simply not appear. NOT `unreadable`, which promises a row that exists and
    // could not be parsed — here parsing succeeded.
    // The STAGE too, not only the surface. Both are identity upstream, and a mixed rollout is
    // precisely when a service that ignores `stage` answers with a sibling send -- which would put
    // another stage's copy behind this stage's Restore offer.
    const storedDelivery = brief?.deliveryType ?? 'paid-marketing';
    const storedStage = brief?.emailStage ?? '';
    if (brief !== null && (storedDelivery !== deliveryType || storedStage !== stage)) {
      return { status: 'none', briefId: null, brief: null, etag: null, approved: false };
    }

    return brief === null
      ? { status: 'unreadable', briefId: found.brief.id, brief: null, etag: found.etag, approved }
      : { status: 'loaded', briefId: found.brief.id, brief, etag: found.etag, approved, storedEventName: briefDispatchEventName(found.brief) };
  }

  /**
   * Read back one brief BY ID — `get-brief` (`GET /projects/{project_id}/briefs/{brief_id}`).
   *
   * The counterpart to `loadBrief`, for the callers that already hold an id. The distinction is
   * not a convenience: `loadBrief` resolves `(project, event_slug, delivery_type, stage)` to
   * whichever row that key names today, while this reads the row a request is actually about. A
   * caller that holds a `brief_id` and asks by slug is asking a question whose answer can differ
   * from the brief it is acting on — and when that caller is a pre-dispatch guard, the difference
   * is a create refused over a different brief's contents.
   *
   * Returns the same three outcomes as `loadBrief` so the two are interchangeable at the call
   * site. No delivery-type or stage check: an id is exact identity upstream, so there is no
   * sibling row for it to have matched by mistake — that check exists in `loadBrief` only because
   * a key lookup can answer with one.
   */
  public async loadBriefById(req: Request, projectSlug: string, briefId: string): Promise<CampaignBriefLoadResult> {
    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}`;

    let response;
    try {
      response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET');
    } catch (error) {
      // Gated on the service's own not-found body for the same reason `findBrief` is: a gateway
      // 404 means "this deployment could not route the call", which is not evidence the brief is
      // absent, and reading it as `none` would let a guard draw a conclusion from an outage.
      if (error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody)) {
        return { status: 'none', briefId: null, brief: null, etag: null, approved: false };
      }
      throw error;
    }

    const brief = fromBriefResponse(response.data);
    const approved = response.data.status === 'approved';

    // `readBriefValidator`, not `readEtag`: the validator this returns is what the caller's next
    // version-gated write is checked against, and `approveStoredBrief` below refuses outright on
    // a null one. Recovering it from the body keeps that refusal out of reach whenever upstream
    // answered at all.
    return brief === null
      ? { status: 'unreadable', briefId: response.data.id, brief: null, etag: readBriefValidator(response), approved }
      : {
          status: 'loaded',
          briefId: response.data.id,
          brief,
          etag: readBriefValidator(response),
          approved,
          storedEventName: briefDispatchEventName(response.data),
        };
  }

  /**
   * The addresses a NEWSLETTER brief's notes carry: the only links its issue may keep.
   *
   * Read from the stored brief by id, so the list is the one campaign-service wrote the issue
   * from rather than one a request supplied. `null` ONLY for a brief that was read and is not a
   * newsletter's: that body keeps the host rule it always had. A brief that was not found, could
   * not be opened or could not be read answers `[]`, which vouches for nothing. It may be a
   * newsletter, and answering `null` there would hand its body the looser host rule (the button's
   * host and LF-owned links) at the very boundary the preview judged by the notes: a transient
   * read failure must lose links, never gain them. A failed read is not thrown, because the
   * callers are a copy generation and a draft staging that are still correct with fewer links.
   */
  public async newsletterNoteLinks(req: Request, projectSlug: string, briefId: string): Promise<string[] | null> {
    const read = await this.newsletterBriefNoteLinks(req, projectSlug, briefId);
    return read === null ? null : read.links;
  }

  /**
   * `newsletterNoteLinks`, also saying whether the stored brief was READ as a newsletter's
   * (`NewsletterBriefNoteLinks.newsletter`): `null` for a brief read as another delivery type, the
   * notes' links with `newsletter: true` for a newsletter's, and no links with `newsletter: false`
   * and `unconfirmed: true` for a read that failed. A create gates what only a newsletter may send (its image slots, its
   * subject-only A/B test) on `newsletter`, the stored delivery type, never on the request's own
   * claim: a direct request naming `deliveryType: 'newsletter'` for an event brief must not get them.
   */
  public async newsletterBriefNoteLinks(req: Request, projectSlug: string, briefId: string): Promise<NewsletterBriefNoteLinks | null> {
    try {
      const loaded = await this.loadBriefById(req, projectSlug, briefId);
      if (loaded.status !== 'loaded' || loaded.brief === null) {
        return { links: [], newsletter: false, unconfirmed: true };
      }
      if (loaded.brief.deliveryType !== 'newsletter') {
        return null;
      }
      return { links: extractHttpLinks(loaded.brief.eventDetails?.sourceText), newsletter: true, unconfirmed: false };
    } catch (error) {
      logger.warning(req, 'newsletter_note_links', 'Could not read the brief for its notes; no link is vouched for', { err: error });
      return { links: [], newsletter: false, unconfirmed: true };
    }
  }

  /**
   * Approve a brief that is ALREADY STORED, writing nothing.
   *
   * The sibling of `approveBrief` above, and deliberately a separate method rather than a
   * parameter on it: that one approves the response of a write it just made and reports a SAVE
   * (`CampaignBriefPersistResult`, `created` and all), while this one is handed only an id and
   * reports an approval. Folding them together would mean a result whose `created` field is a
   * lie on one of the two paths.
   *
   * It exists because of the one state nothing else could leave. A stored brief sits in `draft`
   * whenever the save's own approval failed, and `replaceBriefQuery` resets `status` to `draft`
   * on every PUT — yet campaign creation and audience building both refuse an unapproved brief.
   * RESTORING such a brief suppresses the save on purpose (re-saving would PUT
   * `fromBriefResponse`'s lossy reconstruction over the stored `event_details`, `copy`,
   * `keywords` and `targeting`), so before this method the only route back to `approved` was the
   * one route the restore must never take, and Create Campaign stayed disabled forever.
   *
   * `knownEtag` is the validator the caller already holds — the one the restore read carried.
   * `knownEtag` is REQUIRED in substance: when it holds none, this refuses as
   * `unverified-validator` rather than fetching one itself.
   *
   * An earlier revision re-read the row by id and approved with whatever validator that read
   * returned, reasoning that approval sends no content so a self-read validator can only approve
   * "exactly what is stored". That reasoning does not survive the restore path it serves. The
   * restore approves AUTOMATICALLY, one round trip after its own read, and campaign-service
   * refuses a create from an unapproved brief — so the row this service approves is the row
   * Create then builds from. A writer who replaced the brief between those two GETs gets their
   * content approved and built on, while the user looks at the content the restore put on their
   * screen and is told the approval succeeded. "Exactly what is stored" is the wrong unit: the
   * question is whether what is stored is what was SHOWN, and a validator the caller did not
   * bring is precisely the thing that cannot answer it. The same reasoning `replaceBrief` makes
   * for `unverified-validator`, reached from the same direction.
   *
   * This is not the dead end refusing it used to be, because the caller now almost always has
   * one: `readBriefValidator` recovers the validator from the body's `version` when the `ETag`
   * header does not survive the hop, so a null here means upstream answered with neither — and
   * re-reading would have yielded neither too. The remedy the UI names, reloading and re-entering
   * the event URL, is a fresh read, which is the only thing that can produce a validator at all.
   */
  public async approveStoredBrief(req: Request, projectSlug: string, briefId: string, knownEtag: string | null): Promise<CampaignBriefApproveResult> {
    const basePath = `/projects/${encodePathSegment(projectSlug)}/briefs`;
    const refused = { enabled: true as const, briefId, etag: null, approved: false };

    // No validator, no approval — see the docblock. Classified rather than indeterminate: this
    // is a decision, not a lost answer, and `approve-brief` declares `PreconditionRequired` so
    // an `If-Match`-less approval would be refused upstream in any case.
    if (knownEtag === null) {
      logger.warning(req, 'campaign_approve_stored_brief', 'the caller holds no validator for the stored brief; refusing to approve it unverified', {
        briefId,
      });
      return { ...refused, conflict: 'unverified-validator' };
    }

    try {
      const approved = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `${basePath}/${encodePathSegment(briefId)}/approve`,
        'POST',
        undefined,
        undefined,
        { 'If-Match': knownEtag }
      );
      // The NEW validator, never the one we approved with. `approve-brief` does
      // `version = version + 1` and the ETag mirrors the version, so the caller's existing
      // validator is stale the instant this succeeds — keeping it would have the caller's next
      // save refused with a 412 by its own approval.
      return { enabled: true, briefId, etag: readEtag(approved), approved: true };
    } catch (error) {
      // The same classification `approveBrief` makes, for the same reasons, mapped onto this
      // result's own conflicts. The one difference is that nothing was written here, so there is
      // no `superseded-after-write`: a 412 is simply a stale validator, and a typed 404 is simply
      // a brief that is gone.
      //
      // 408 is excluded from the 4xx arm because `ApiClientService` turns a local `AbortError`
      // into `MicroserviceError(408, 'TIMEOUT')` — our own deadline, not a refusal, and the
      // approval may have committed with its reply lost.
      const staleValidator = error instanceof MicroserviceError && error.statusCode === 412;
      const briefRemoved = error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody);
      const definitelyRejected =
        error instanceof MicroserviceError &&
        error.statusCode >= 400 &&
        error.statusCode < 500 &&
        error.statusCode !== 412 &&
        error.statusCode !== 408 &&
        !briefRemoved;

      logger.warning(req, 'campaign_approve_stored_brief', 'the stored brief could not be approved', {
        briefId,
        definitelyRejected,
        error: error instanceof Error ? error.message : String(error),
      });

      if (staleValidator) {
        return { ...refused, conflict: 'stale-brief' };
      }
      if (briefRemoved) {
        return { ...refused, conflict: 'brief-not-found' };
      }
      if (definitelyRejected) {
        return { ...refused, conflict: 'rejected' };
      }
      // Indeterminate: a 5xx, a timeout, a reset. No conflict — the approval may have landed, and
      // naming a reason the user could act on would be inventing one.
      return refused;
    }
  }

  /**
   * Generate email copy for a brief through campaign-service.
   *
   * A THIN PROXY, not a second generator. campaign-service owns this (LFXV2-2775, merged): it
   * composes the prompt from the brief's own persisted event details and calls the same LiteLLM
   * proxy this app would have. Generating here as well would mean two prompts producing two
   * shapes for one feature, and the architecture's "AI generation eventually moves to this
   * service" has already happened for email copy.
   *
   * Takes no body: `project_id` and `brief_id` are the whole input, and the brief supplies the
   * event facts. Upstream does NOT persist the result — regenerating is safe and cheap.
   *
   * A 503 is a deployment state, not a bug: the AI model is optional upstream, and a service
   * without one configured refuses rather than inventing copy.
   */
  public async generateEmailCopy(
    req: Request,
    projectSlug: string,
    briefId: string,
    stage?: string,
    variant?: string,
    segment?: string
  ): Promise<GenerateEmailCopyResult> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      return { enabled: false };
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/email-copy`;
    try {
      // Fifth argument is `query`, sixth is `data`. The stage is a QUERY parameter upstream, so
      // it goes in the FIFTH -- putting it sixth would send it as a body, which upstream does not
      // read, and no type error would say so because both slots are optional and loosely typed.
      //
      // It is a query param rather than a body attribute because declaring it in the body made
      // the body REQUIRED upstream, so a caller sending none got a 400 instead of default-stage
      // copy.
      //
      // `variant` is also a query param upstream (same reasoning as `stage`), so it joins `stage`
      // in the same query object rather than the sixth (body) argument. `segment` is the third of
      // the same kind -- declared as `Param("segment")` in the service's Goa design, not a body
      // attribute -- so all three ride the fifth argument together.
      const query = { ...(stage ? { stage } : {}), ...(variant ? { variant } : {}), ...(segment ? { segment } : {}) };
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceEmailCopy>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        Object.keys(query).length > 0 ? query : undefined,
        undefined
      );

      const copy = response.data;
      if (!copy?.subject) {
        return { enabled: true, error: 'The generator returned no email copy.' };
      }

      // Upstream returns `sections` (LFXV2-2775), not `body`/`cta` — fold them back into the flat
      // shape `EmailBriefCopy` declares. `body` carries only the `rich_text` sections' html: the
      // `button` section rides along as `cta` (and, at the call site, `buttonText`/`buttonUrl` on
      // `hubspotConfig`) so it renders as its own native HubSpot button widget, matching the hero
      // image/sponsors treatment. Baking it into `body` as well as an anchor tag used to render
      // the CTA twice — once inline in the rich text, once as the native button — in both the
      // operator preview and the live HubSpot draft.
      // A response with NO `sections` is the legacy flat shape (`body`/`cta` on the wire). The
      // type declares sections-only, but a type is an assertion about the wire, not a guarantee
      // from it -- and the empty-body guard turns "no sections" into a hard error, so a legacy
      // response would be REFUSED rather than passed through.
      //
      // Falling back to the flat fields keeps that path working. They still go through the same
      // sanitizers as the assembled body, so the legacy shape is not a way around them.
      const legacy = copy as { body?: unknown; cta?: unknown; ctaUrl?: unknown };
      const sections = copy.sections ?? [];
      // Dividers become `<hr />` rather than being dropped. They carry no content of their own
      // ("divider (no other fields)" in campaign-service's own generator), so the only thing a
      // filter loses is their POSITION -- and position is exactly what a divider is for. The
      // body is rendered with innerHTML here and lands in a rich-text widget upstream, so an
      // `<hr />` survives both.
      //
      // This does NOT solve the ordered-sections gap: `bodyHtml` is one flat rich-text field on
      // the wire (`BodyHTML string` in internal/dispatch/hubspot.go), so a second button and any
      // button URL are still lost. That needs a contract change on both sides and is tracked
      // separately.
      //
      // A button with NO url keeps its label, as text, in place. The generator omits `url` for
      // the stages where registration is the wrong destination ("Submit Your Proposal",
      // "Share Feedback", "See You There") -- and since the UI correctly withholds a native
      // button with no destination, filtering the section out too made the call to action
      // vanish from the email entirely. The label is the content; only the link is missing.
      //
      // Escaped, because `body` is rendered through `[innerHTML]` and lands in a rich-text
      // widget: the label is model output and must not become markup.
      // The destinations the GENERATION vouches for, judged where the value is produced rather
      // than at one downstream call site.
      //
      // campaign-service's api-catalog says of `/email-copy` that the model "is INSTRUCTED that
      // every href in the generated body must be the brief's url", but that this is "a prompt
      // instruction, NOT an enforced guarantee ... a caller needing certainty must check the
      // returned body itself." The button section's own `url` is the destination the generation
      // declared, so it is what a body anchor may point at.
      //
      // An EMPTY list is meaningful, not a missing value: the stages that withhold a button
      // (CFP Launch, Post-Event, Final Countdown) legitimately have no destination, and they are
      // the ones a model is most likely to invent an address for. Those bodies keep their words
      // and lose every link.
      // The FIRST button only, matching `buttonSection` below (`sections.find`). `bodyHtml` is one
      // flat field on the wire, so a second button's url is discarded everywhere else -- letting
      // it vouch for a host here would whitelist a destination the draft never carries, leaving a
      // clickable unvouched link in the operator preview.
      //
      // This vouches for the MODEL'S OWN url, which is all this layer can do: `generateEmailCopy`
      // receives `briefId`, not the brief, so it has no registration url to compare against. A
      // model that invents a destination therefore gets its invented host past THIS filter while
      // losing the legitimate one -- the inverse of what is wanted.
      //
      // That is safe only because this body goes straight out of the HTTP response to the client
      // and is consumed nowhere else (`campaign.controller.ts:586` is the only caller). The
      // client re-filters it against `emailCtaDestination()`, which DOES compare with the brief,
      // and the controller re-filters again at the request boundary. If a server-side consumer is
      // ever added, it must not treat this output as vouched.
      const firstButtonUrl = sections.find((section) => section.type === 'button')?.url;
      // The button's own destination, plus the LF-owned domains (#3306). This pass has only the brief
      // id, not the event page's links, so it cannot tell an extracted CFP or agenda link from an
      // invented one; it keeps any link on the button's host or an LF-owned domain, and the client
      // preview and the stage request then narrow that to the event page's own links
      // (`emailLinkDestinations` with `eventDetails`). A stripped href cannot be put back downstream,
      // so this first pass must not be the narrower one.
      const generatedDestinations = emailLinkDestinations(
        typeof firstButtonUrl === 'string' ? firstButtonUrl : '',
        LF_OWNED_EMAIL_LINK_DOMAINS.map((domain) => `https://${domain}/`)
      );
      // A NEWSLETTER issue is the exception to all of the above. It has no button destination and
      // no event page: its links are the addresses in the operator's notes, each on whatever site
      // the item lives on. Judged by the host rule, every one of them lost its href, and the issue
      // reached the preview and the draft as a newsletter with no links. So a newsletter body is
      // held to the notes' own addresses instead, one by one, read from the stored brief.
      //
      // Which rule applies is the STORED brief's call, never the requested stage's: upstream writes
      // a newsletter brief's copy as a newsletter whatever stage the request names (or none), so a
      // stage test let an omitted or mismatched stage put a newsletter through the host rule and
      // strip its links. `null` is a brief read and found not to be a newsletter (the host rule);
      // `[]` is one that could not be read, which vouches for nothing.
      const noteLinks = await this.newsletterNoteLinks(req, projectSlug, briefId);

      const body = sections
        .filter(
          (section) =>
            (section.type === 'rich_text' && section.html) || section.type === 'divider' || (section.type === 'button' && !section.url && section.text)
        )
        .map((section) => {
          if (section.type === 'divider') return '<hr />';
          // A URL-LESS button renders as TEXT, never as `href="#"` -- the same rule
          // campaign-service applies in `internal/service/email_wizard_sections.go`, where a
          // button with no destination is written as a label rather than a link.
          //
          // `<div><strong>` and nothing more. No class attribute: `stripResourceLoadingHtml`
          // allows none, and this body is sanitized twice more downstream (the client preview
          // and the request boundary), so a class written here could never reach the wire. The
          // wizard renderer does carry `lfx-block lfx-button`, but that is a separate path that
          // builds and keeps its own markup; mirroring those names here only produced a string
          // that looked like a contract and was stripped three lines later.
          //
          // `<strong>` is the load-bearing part: it carries the emphasis a call to action needs
          // in a mail client that drops CSS.
          //
          // sanitizeDisplayText BEFORE escapeHtml, and both: they defend against different
          // things and neither covers the other. escapeHtml encodes `&<>"'` so the text cannot
          // break out of the markup; it does nothing to a BIDI override or a zero-width
          // character, which need no markup to render the label as something it is not. This is
          // the SAME generator-supplied `section.text` that rides on `cta`, so sanitizing only
          // that field left the identical value unsanitised one branch away.
          if (section.type === 'button') return `<div><strong>${escapeHtml(sanitizeDisplayText(section.text ?? ''))}</strong></div>`;
          // Resource-loading elements stripped HERE, where body is assembled.
          //
          // Angular's `[innerHTML]` sanitizer removes scripts, event handlers and
          // `javascript:` urls -- but deliberately KEEPS an ordinary `<img src="https://…">`,
          // which is safe for XSS and is exactly the browser-side fetch the preview must not
          // make. This html comes from a model, and campaign-service's `/email-copy` path
          // applies no sanitizer of its own, so there is nothing upstream to rely on. An
          // earlier comment in this file claimed an upstream allow-list covered it; that
          // allow-list exists only on the wizard path, which this is not.
          // The button is the only base a relative href may resolve against (#3306).
          if (noteLinks !== null) {
            return stripResourceLoadingHtml(section.html, [], '', noteLinks);
          }
          return stripResourceLoadingHtml(section.html, generatedDestinations, typeof firstButtonUrl === 'string' ? firstButtonUrl : '');
        })
        .join('');
      const buttonSection = sections.find((section) => section.type === 'button');
      // Sanitised for the same reason a sponsor NAME is, and it reaches the same kind of sink:
      // model-generated display text rendered in a sent email. A BIDI override in a button label
      // renders as something other than what it contains, and nothing else on the CTA path --
      // not `emailCtaLabel` in the component, not `rawButtonText.trim()` in the controller --
      // sanitizes it. Doing it HERE, where the value is produced, covers every consumer rather
      // than a single call path.
      const cta = sanitizeDisplayText(buttonSection?.text ?? '');
      // The generator OMITS `url` when registration is not the right destination for the stage,
      // so an absent value must stay absent rather than be replaced downstream.
      const ctaUrl = buttonSection?.url ?? '';

      // REFUSED when sanitization emptied the body, rather than returned as a success with
      // nothing in it. A generator response consisting only of resource-loading markup -- a
      // tracking pixel and no copy -- leaves nothing a recipient can read, and an empty body
      // reads downstream as "blank this field", so a staged draft would lose the body it was
      // meant to set. An error the operator can retry is the honest answer; a silent blank is not.
      //
      // Judged with the SHARED predicate, `hasVisibleHtmlText`. A bespoke check here drifts:
      // `!== ''` admits an empty paragraph, `.trim() === ''` admits a lone `<br>`, and
      // `stripHtml(...).trim()` admits a body of only zero-width spaces. The shared predicate
      // strips markup first and then asks by Unicode category, so there is one definition to
      // keep right.
      //
      // The fallback is chosen ONCE, by SHAPE, not per field.
      //
      // Deciding it per field mixed the two response shapes: `cta || legacy.cta` refilled a button
      // an operator had deliberately left with no destination, and a sections body that is
      // image-only -- which is supposed to fail the empty-body guard below -- could be refilled
      // from a leftover flat field and pass. An empty value in a sections response is an ANSWER.
      // ABSENT sections AND a no-stage request. Both halves are load-bearing, and
      // `sections.length === 0` expressed neither.
      //
      // `copy.sections === undefined` distinguishes ABSENT from PRESENT-BUT-EMPTY, which
      // `sections.length === 0` cannot: a valid `sections: []` response is an ANSWER, and
      // treating it as the legacy shape let stale flat `body`/`cta` fields resurrect over it.
      //
      // `stage === undefined` is campaign-service's own rule, stated in its api-catalog: "the
      // legacy repackaging is applied only on this no-stage path -- a stage-aware request whose
      // model output regresses to the flat shape is REFUSED rather than silently converted."
      // Accepting a flat response to a stage-aware call returned copy written without the stage
      // the caller asked for, under a 200. It now falls through to the empty-body error, which
      // is the controlled refusal the contract describes.
      const isLegacyShape = copy.sections === undefined && stage === undefined;
      const legacyText = (value: unknown): string => (typeof value === 'string' ? value : '');
      // The LEGACY shape's own declared destination, not `generatedDestinations`. That list is
      // derived from `sections`, and `isLegacyShape` IS `sections.length === 0` -- so passing it
      // here vouches for nothing by construction and strips every link in a legacy body. The
      // flat shape carries its destination in `ctaUrl`, which is what this branch must judge
      // against, exactly as the sections branch judges against its button url.
      // Widened the same way as `generatedDestinations` above, for the same reason (#3306).
      const legacyDestinations = emailLinkDestinations(
        legacyText(legacy.ctaUrl),
        LF_OWNED_EMAIL_LINK_DOMAINS.map((domain) => `https://${domain}/`)
      );
      const legacyBody = isLegacyShape ? stripResourceLoadingHtml(legacyText(legacy.body), legacyDestinations, legacyText(legacy.ctaUrl)) : '';
      const effectiveBody = isLegacyShape ? legacyBody : body;
      const effectiveCta = isLegacyShape ? sanitizeDisplayText(legacyText(legacy.cta)) : cta;
      const effectiveCtaUrl = isLegacyShape ? legacyText(legacy.ctaUrl) : ctaUrl;
      if (!hasVisibleHtmlText(effectiveBody)) {
        logger.warning(req, 'generate_email_copy', 'Generated body was empty after sanitization', {});
        return { enabled: true, error: 'The generated email body contained no usable content. Try again.' };
      }
      return {
        enabled: true,
        copy: {
          // Sanitized for the same reason `cta` is, and they reach the same sink: model-authored
          // display text rendered in a sent email. A BIDI override in a subject line renders as
          // something other than what it contains.
          subject: sanitizeDisplayText(copy.subject ?? ''),
          preheader: sanitizeDisplayText(copy.preheader ?? ''),
          body: effectiveBody,
          cta: effectiveCta,
          ctaUrl: effectiveCtaUrl,
        },
      };
    } catch (error) {
      logger.warning(req, 'generate_email_copy', 'Email copy generation failed, returning an error result', { err: error });
      return { enabled: true, error: upstreamMessageOr(error, 'The email copy could not be generated. Try again.') };
    }
  }

  /**
   * Read back the audiences campaign-service already holds for a brief.
   *
   * This exists because `emailAudience` was in-memory only: a page reload lost a built audience
   * and pushed the operator into a rebuild, which mints a DUPLICATE HubSpot contact list. The
   * upstream list has always been there; nothing consumed it.
   *
   * Returns rows newest-first, exactly as upstream orders them — the caller's "current audience"
   * is the first row for the platform it cares about, and re-sorting here would hide a change in
   * that upstream ordering behind a local one.
   *
   * No etag, on ANY row: `list-audiences` declares no `Header("etag:ETag")`, so there is no
   * concurrency token to take. A caller that means to PATCH must re-read the single audience
   * first. Leaving the field undefined is deliberate — a fabricated token would be rejected
   * upstream at best, and at worst would make a stale write look safe.
   */
  public async listAudiences(req: Request, projectSlug: string, briefId: string): Promise<ListAudiencesResult> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      // Same steady state as saveBrief: the flag being off is not a failure.
      return { enabled: false };
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/audiences`;
    try {
      // Wrapped, not a bare array: Goa generates `ListAudiencesResponseBody { audiences: [...] }`
      // for `list-audiences`, so reading `response.data` as the array would always see nothing.
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceAudienceListResponse>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET');

      // An absent array is MALFORMED, not empty. `design/audience.go` declares
      // `Required("audiences")` on list-audiences and the implementation returns `[]` when a
      // brief has no rows -- so the ordinary first-visit state arrives as an explicit empty
      // array, and a missing field means the response is not the one this contract promises.
      //
      // Coercing it to `[]` reported an unreadable response as a successful empty read, which
      // CLEARED the restore failure guard and re-permitted a non-idempotent HubSpot compose --
      // the exact duplicate-master path that guard exists to close.
      if (!Array.isArray(response.data?.audiences)) {
        logger.warning(req, 'list_audiences', 'Audience read-back returned no audiences array', {});
        return { enabled: true, error: 'The saved audience for this brief could not be read. Reload to try again.' };
      }
      const rows = response.data.audiences;
      const usable = rows.filter((row): row is CampaignServiceAudienceList => this.isReadableAudienceRow(row));
      // A row that is not a row is malformed too, for the same reason as the missing array above.
      // Filtering `[null]` or `[{ id: '' }]` down to `[]` reported a response that DID carry an
      // audience -- just not a readable one -- as a verified absence, and that re-opened compose.
      // An `id` alone is not a row either: `{ id: 'a' }` mapped to an audience with no platform, so
      // the restore found no HubSpot row and read the malformed response as a verified absence.
      // Partial loss counts: the newest row is the one dispatch uses, and it may be the dropped one.
      if (usable.length !== rows.length) {
        logger.warning(req, 'list_audiences', 'Audience read-back returned unreadable rows', { total: rows.length, usable: usable.length });
        return { enabled: true, error: 'The saved audience for this brief could not be read. Reload to try again.' };
      }
      return { enabled: true, audiences: usable.map((row) => this.toCampaignAudience(row)) };
    } catch (error) {
      logger.warning(req, 'list_audiences', 'Audience read-back failed, returning an error result', { err: error });
      return { enabled: true, error: upstreamMessageOr(error, 'The saved audience for this brief could not be read. Reload to try again.') };
    }
  }

  /**
   * Ask campaign-service to create campaigns for a brief it already stores.
   *
   * Returns the job id and NOTHING else, because that is all a 202 carries. The legacy path
   * inline-waits up to 45s and can hand back a finished `result`; this one cannot, and pretending
   * otherwise would mean waiting on a dispatcher the request has no relationship with.
   *
   * `briefId` is REQUIRED and comes from the save that preceded this call. The route is
   * `/projects/{slug}/briefs/{brief_id}/campaigns` — there is no create-without-a-brief path, by
   * design: the brief is what the dispatcher reads the copy and targeting from, so a campaign
   * with no stored brief would have nothing to dispatch.
   *
   * `projectSlug` must be the SLUG, never a UUID. The design says why in two places at once: the
   * project id is stamped into the campaign name upstream, and it is the exact-match key for the
   * dispatch connection lookup. A UUID produces a campaign named after a UUID AND fails to find
   * the project's ad-platform credentials, so the failure is both cosmetic and total.
   */
  public async createCampaigns(
    req: Request,
    briefId: string,
    projectSlug: string,
    platforms: string[],
    config: Record<string, unknown>,
    // Named-optional rather than a sixth positional string[], which would sit next to `platforms`
    // and be silently swappable with it — both are string arrays, so a transposition would type-
    // check and only surface as a wrong refusal. Read only for the Demand Gen check below.
    opts: { campaignTypes?: string[]; another?: CampaignCreateAnother } = {}
  ): Promise<CampaignServiceCreateResult> {
    const campaignTypes = opts.campaignTypes;
    const another = opts.another;
    // CREATE has TWO prerequisites, and neither is an independent switch. Treating them as
    // independent is the difference between a dark cutover and a broken page, because a
    // half-set pair answers `enabled: true` — the one result the controller may NOT fall
    // through on — so creation stops working rather than quietly staying on the legacy path.
    //
    // BRIEFS, because creation posts to `/briefs/{id}/campaigns` and only that flag stores a
    // brief to post against; without it there is never a brief id and every request takes the
    // refusal below.
    //
    // JOBS, because creation mints a UUID job id and only that flag routes UUIDs to
    // campaign-service. With JOBS off the poll takes the in-process branch, which holds no such
    // job, so the user is told the campaign is lost while it is in fact running and spending —
    // strictly worse than not cutting over. There is no id-shape backstop in that direction:
    // the shape check tells a UUID from a `job_...` id, it cannot conjure the flag.
    //
    // Reporting either as `enabled: false` keeps a partial flag set equivalent to "cutover off".
    const enabled =
      isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceCreate) &&
      isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs) &&
      isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceJobs);
    if (!enabled) {
      return { enabled: false, jobId: null, error: null };
    }
    // Both are the caller's to get right, but a missing one must not reach the wire as an empty
    // path segment: `/projects//briefs//campaigns` is a DIFFERENT route that would 404 from the
    // gateway, and a gateway 404 is not the service saying "no such brief".
    if (briefId === '' || projectSlug === '') {
      return { enabled: true, jobId: null, error: 'This campaign could not be created because its brief has not been saved yet.' };
    }
    if (platforms.length === 0) {
      return { enabled: true, jobId: null, error: 'Select at least one platform before creating campaigns.' };
    }

    // A deliberate "create another" (#4983) is refused here, before anything leaves, when it cannot be
    // served as asked; see `createAnotherRefusal`. Definite, so the user may simply try again.
    if (another !== undefined) {
      const refusal = createAnotherRefusal(platforms, another);
      if (refusal !== null) {
        return { enabled: true, jobId: null, error: refusal };
      }
    }

    // A selected platform with no config in the envelope is refused, rather than dispatched.
    //
    // Not a cosmetic omission upstream: `unmarshalPlatformConfig` in campaign-service returns nil
    // for an absent key — "no per-platform config supplied; zero value is fine" — so the
    // dispatcher would proceed with a ZERO-VALUE config and call Google Ads with budget 0 and no
    // headlines. Nothing upstream refuses it -- confirmed against the dispatcher, not assumed.
    //
    // The reachable case is google-ads selected with NEITHER supported campaign type: the
    // builder returns null only when it can name no channel at all. Demand-Gen-only no longer
    // reaches it — since LFXV2-3257 `buildGoogleAdsConfig` returns a full-budget
    // `{budget, channel: 'demand-gen'}` config for that selection.
    //
    // This check belongs HERE and not in the controller. It tests for a campaign-service envelope
    // key, so it must only apply once the cutover is on — the legacy path needs no
    // `googleAdsConfig` at all (its `includeGoogle` gates on platform membership alone) and
    // creates demand-gen campaigns perfectly well. An earlier revision put it in the controller
    // above this call, where it ran with the flags OFF and broke that legacy capability.
    //
    // Refusing the whole create rather than filtering the platform out: a silent partial success
    // is the same class of bug this cutover exists to prevent — the user asked for Google, would
    // get no Google, and nothing would say so. Returning `enabled: true` with an error also blocks
    // the controller's legacy fall-through, so a refusal cannot become a duplicate create.
    const unconfigured = platforms.filter((p) => !hasPlatformConfig(p, config));
    if (unconfigured.length > 0) {
      return {
        enabled: true,
        jobId: null,
        error: `No configuration was built for: ${unconfigured.join(', ')}. Check the campaign types selected for each platform.`,
      };
    }

    // MORE THAN ONE Google channel together is refused. Any one of the five alone is not — Demand
    // Gen stopped being refused with LFXV2-3257, which ported the legacy `createDemandGenCampaign`
    // into campaign-service and gave `googleAdsConfig` a `channel` field to select it, and the
    // added Performance Max, Video and Display through that same field.
    //
    // What still cannot be served is TWO OR MORE in one create, and the reason is THIS SERVICE,
    // not the schema. campaign-service #130 widened the slot key to
    // `(brief_id, platform, variant)`, so a brief CAN hold a Search row and a Demand Gen row
    // simultaneously — the database no longer forbids the pair.
    //
    // The limit is here: `buildGoogleAdsConfig` emits ONE `googleAdsConfig` with ONE `channel`,
    // so a create carrying two of them would dispatch a single campaign and silently drop the
    // rest. Stating the real constraint matters — someone reading the old rationale after the
    // migration landed would remove this guard as obsolete and reintroduce the silent partial
    // create. Serving the pair needs this BFF to send two configs, not a schema change.
    //
    // Letting the pair through is the dangerous option, because it LOOKS like success: the
    // config carries one channel, so the create would succeed having silently dropped half of
    // what the user asked for and half their budget. Refusing keeps them on a path that can
    // actually serve the request until this BFF can send several channels in one envelope.
    //
    // Gated on google-ads being SELECTED, not on `campaignTypes` alone. `campaignTypes` is a
    // Google concept but the Implementation tab sends it unconditionally (implementation-tab
    // :1327-1338), and nothing clears it when Google is deselected. The form now defaults
    // `includeDemandGen` to false, so this is no longer the untouched-form case — it is RETAINED
    // state: a user who ticks Demand Gen and then deselects Google, or a saved draft restoring
    // the old default through `persistBrief`. Either way a LinkedIn-only create arrives carrying
    // `demand-gen`, and refusing on the type alone rejected creates that have no Google campaign
    // in them at all.
    const selectedGoogleChannels = platforms.includes('google-ads') ? GOOGLE_CAMPAIGN_CHANNELS.filter((c) => campaignTypes?.includes(c)) : [];
    if (selectedGoogleChannels.length > 1) {
      const names = selectedGoogleChannels.map((c) => GOOGLE_CAMPAIGN_CHANNEL_LABELS[c]);
      // "A and B" for two, "A, B and C" for more — one expression, because `slice(0, -1)` on a
      // two-element list is a single name and needs no comma.
      const listed = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      return {
        enabled: true,
        jobId: null,
        // Names BOTH escapes now, because either one works: Search alone and Demand Gen alone
        // are each servable, and only the pair is not. The previous wording said "Deselect
        // Demand Gen", which was the only option when Demand Gen could not be created at all
        // and would now send a user who wants Demand Gen to the one channel they did not ask
        // for. No internal vocabulary — "campaign-service" and "the cutover" name controls the
        // reader does not have.
        // Does NOT promise that creating them one after another works, which an earlier
        // wording did. Whether a second Google campaign can be added to the same brief
        // depends on the campaign-service version deployed: the widened
        // (brief_id, platform, variant) slot key ships with LFXV2-3257, and against an older
        // deployment the second create is refused by the narrower (brief_id, platform)
        // uniqueness AFTER the first has already spent budget. Telling a user to retry into
        // that is worse than telling them nothing.
        // Names every channel the user actually ticked rather than a fixed pair, so the message
        // identifies the controls in front of them.
        error: `${listed} cannot be created together. Keep one and create it; adding another to the same brief may not be supported yet.`,
      };
    }

    // Demand Gen requires a campaign-service that understands `googleAdsConfig.channel`
    // (LFXV2-3257). Against an older deployment the field is silently DROPPED — Go's decoder
    // ignores unknown keys — and the dispatcher builds its default SEARCH campaign instead:
    // real budget, no keywords, and per `googleAdsConfig.Keywords` it "can never serve".
    //
    // That is the worst outcome available here. It is not a visible failure the user can
    // react to; it is a paid campaign created under the wrong channel with the wrong budget,
    // reported as success. Refusing costs a user one create; the alternative costs money and
    // is discovered later in Google Ads.
    //
    // Gated on the CAPABILITY flag rather than a version probe: the service exposes no
    // version endpoint, and inferring support from a successful create is exactly the
    // ambiguity that makes the silent-Search case dangerous.
    if (platforms.includes('google-ads') && campaignTypes?.includes('demand-gen') && !isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceDemandGen)) {
      return {
        enabled: true,
        jobId: null,
        error: 'Demand Gen campaigns are not available yet. Select Search instead, or ask an administrator to enable Demand Gen support.',
      };
    }

    // Video is refused UNCONDITIONALLY, before the capability flag is even consulted.
    //
    // The flag answers "has this deployment been cut over to the newer channels?", and for
    // Performance Max and Display that is the whole question. Video has a second one stacked on
    // top of it that no deployment can answer yes to: `CreateVideoCampaign` returns
    // `ErrVideoCreateUnsupported` as its FIRST statement, because the Google Ads API has no
    // mutate that creates a Video campaign. So a caller that reaches this method with `video` —
    // a direct API client, or a UI whose disabled tick-box was worked around — is handed a job id
    // for a dispatch that is already certain to fail, and learns that only when the job dies.
    //
    // The usual objection to a second guard here is over-refusal: a local rule can refuse a create
    // the server would have accepted. That objection cannot apply to this one. The server accepts
    // `video` creates NEVER, so there is no accepted create for this to take away, and
    // `GOOGLE_VIDEO_CREATE_SUPPORTED` is the same constant the tick-box is disabled from — when
    // Google ships the API, flipping it re-opens the UI and this guard in one edit rather than
    // leaving a stale refusal behind.
    if (!GOOGLE_VIDEO_CREATE_SUPPORTED && selectedGoogleChannels.includes('video')) {
      return {
        enabled: true,
        jobId: null,
        // The SAME constant the legacy road and the disabled tick-box use. Three surfaces answer
        // the same permanent limitation; wording them separately is three places to miss when Google
        // ships the API, and three slightly different answers to the same user question today.
        error: GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON,
      };
    }

    // Performance Max and Display reach campaign-service through the same `googleAdsConfig.channel`
    // field Demand Gen uses, and the flag asks the same question — "does the DEPLOYED service know
    // these channel values?" — but the failure it prevents depends on how old that service is, and
    // the two cases are NOT the same:
    //
    //   - A service predating the `channel` field itself (before LFXV2-3257) has no such field to
    //     decode. Go's decoder drops it silently, the dispatcher builds its default SEARCH
    //     campaign, and a paid campaign is created under the wrong channel and reported as
    //     SUCCESS. This is the silent, expensive case, and it is the one the Demand Gen flag above
    //     was written for.
    //   - A service that HAS the field but not these values refuses the dispatch by name —
    //     `unsupported channel "performance-max" (want "search" or "demand-gen")` — before it
    //     contacts Google at all, so nothing is created and nothing is charged. Noisy, not silent.
    //
    // The flag default-denies both, because nothing on this side can tell the two apart: the
    // service exposes no version endpoint, and a successful create proves nothing about WHICH
    // channel was created. That is also why this is a capability flag rather than a version probe.
    //
    // A SEPARATE flag from Demand Gen's, deliberately: a deployment that has had Demand Gen since
    // LFXV2-3257 is not thereby ready for the newer channels, and reusing the flag would turn them
    // on everywhere Demand Gen is already on.
    const flaggedChannel = selectedGoogleChannels.find((c) => (GOOGLE_CAMPAIGN_CHANNELS_REQUIRING_FLAG as readonly string[]).includes(c));
    if (flaggedChannel && !isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceGoogleChannels)) {
      return {
        enabled: true,
        jobId: null,
        error: `${GOOGLE_CAMPAIGN_CHANNEL_LABELS[flaggedChannel]} campaigns are not available yet. Select Search instead, or ask an administrator to enable Google channel support.`,
      };
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns`;
    try {
      // `undefined` for the fifth argument, NOT the envelope: `proxyRequestWithResponse` takes
      // `query` fifth and `data` sixth. Passing the envelope fifth serializes it into the query
      // string and sends NO body, which campaign-service rejects — every create would fail
      // before a job existed. `saveBrief` above has the same shape; keep the two aligned.
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceJobCreateResponse>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'POST',
        undefined,
        {
          input: {
            platforms,
            config,
            // Only on a confirmed "create another" (#4983). Without `new_version` campaign-service treats a
            // repeat create as a retry and returns the existing campaign, which is the safe default.
            ...(another === undefined
              ? {}
              : {
                  new_version: true,
                  expected_slot_versions: another.expectedSlotVersions,
                  funnel_stage: another.funnelStage,
                  ...(another.tactic === undefined ? {} : { tactic: another.tactic }),
                }),
          },
        }
      );
      const jobId = response.data?.job_id ?? '';
      if (jobId === '') {
        // A 202 with no job id is unusable: the caller has no way to poll, and reporting success
        // would leave a dispatch running that nothing can observe. Say so rather than returning
        // an empty id the poller would treat as a legacy in-process job.
        return {
          enabled: true,
          jobId: null,
          error: 'Campaign creation was accepted but returned no job to track. Check the ad platforms before retrying.',
          indeterminate: true,
        };
      }
      return { enabled: true, jobId, error: null };
    } catch (error: unknown) {
      logger.warning(req, 'campaign_service_create', 'campaign-service refused the campaign-create request', {
        briefId,
        projectSlug,
        error: error instanceof Error ? error.message : String(error),
      });
      // Deliberately generic about the CAUSE. The upstream message can name a connection, an
      // account id or a platform error body, none of which the user can act on and some of which
      // should not be rendered at all.
      //
      // But it must NOT be generic about whether retrying is safe. This endpoint answers 202 and
      // dispatches work the request does not wait for, and neither it nor `/campaigns` declares
      // an idempotency key — the same reason `saveBrief` reconciles instead of retrying. So on an
      // indeterminate failure the POST may already have committed and real ad spend may already
      // be running. Telling the user to "try again" there is an instruction to double-spend,
      // which is the exact outcome this cutover exists to prevent.
      //
      // Same predicate as `reconcileLostWrite`, deliberately: a 4xx that is not 408 is a definite
      // refusal — campaign-service decided, nothing was committed, and retrying is safe. Anything
      // else (5xx, connection reset, and the 408 the client synthesises for a timeout) is
      // indeterminate, and gets the non-retry wording the 202-no-job branch above already uses.
      //
      // Wording rather than reconciliation: a reconcile needs a lookup keyed by brief that would
      // tell us whether a job exists, and the create endpoints expose no such route today. That
      // is the better fix and belongs with an idempotency key on the service side; this stops the
      // active harm of instructing the retry.
      // A request that never left this process is definite too — see `requestNeverLeft`. Without
      // it, campaign-service simply being unreachable answered "it may have started, check the ad
      // platforms", which is the retry-inducing wording this branch exists to avoid.
      if (requestNeverLeft(error)) {
        return {
          enabled: true,
          jobId: null,
          error: 'Could not reach the campaign service, so nothing was created. Please try again.',
        };
      }
      const definitelyRejected = error instanceof MicroserviceError && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408;
      if (definitelyRejected) {
        // The brief moved since this page read it (#4983): edited and saved in another tab, which
        // resets it to `draft` and bumps its version. "Please try again" would be wrong here, because
        // a retry from this tab is refused identically; only a refresh brings back the stored brief.
        // Matched on the service's own wording and on the two statuses it uses for it, so nothing
        // else upstream sends is relabelled — see `CAMPAIGN_SERVICE_STALE_BRIEF_REFUSAL_PATTERN`.
        if (
          error instanceof MicroserviceError &&
          (error.statusCode === 409 || error.statusCode === 400) &&
          CAMPAIGN_SERVICE_STALE_BRIEF_REFUSAL_PATTERN.test(error.message)
        ) {
          return { enabled: true, jobId: null, error: CAMPAIGN_CREATE_STALE_BRIEF_MESSAGE };
        }
        // The refusals worth naming: an invalid bid (#3299), a Reddit community or interest Reddit does not know
        // (#6108 row 4), and a Reddit region, city or DMA Reddit cannot target (row 7). Matched on the service's own
        // wording, so nothing else upstream sends is rendered — see `CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN`,
        // `CAMPAIGN_SERVICE_REDDIT_TARGETING_REFUSAL_PATTERN` and `CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO_REFUSAL_PATTERN`.
        const namedRefusal =
          error instanceof MicroserviceError && error.statusCode === 400
            ? (CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN.exec(error.message) ??
              CAMPAIGN_SERVICE_REDDIT_TARGETING_REFUSAL_PATTERN.exec(error.message) ??
              CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO_REFUSAL_PATTERN.exec(error.message))
            : null;
        if (namedRefusal !== null) {
          return { enabled: true, jobId: null, error: `Campaign creation was rejected and nothing was created: ${namedRefusal[0]}` };
        }
        return { enabled: true, jobId: null, error: 'Campaign creation was rejected and nothing was created. Please try again.' };
      }
      return {
        enabled: true,
        jobId: null,
        error: 'Campaign creation could not be confirmed. It may have started — check the ad platforms before retrying.',
        indeterminate: true,
      };
    }
  }

  /**
   * Pause or resume a campaign on its ad platform, then persist the confirmed state.
   *
   * This is a DISPATCHING write, not a row update: campaign-service calls the platform first and
   * writes the row only once the platform confirms, so a 200 here means the ad platform actually
   * changed state. That is the whole value of routing through the service — the legacy BFF path
   * this replaces called the Meta and Reddit SDKs directly and could only ever reach those two,
   * while six dispatchers implement the toggle UPSTREAM (Google Ads, LinkedIn, Meta, Reddit,
   * Microsoft, X). That six is campaign-service's capability, NOT this app's reach: the caller
   * is gated on `CAMPAIGN_SERVICE_STATUS_PLATFORMS`, which admits only the platforms whose
   * campaigns this app creates or adopts. HubSpot is absent from both and always will be: an
   * email send has no run state.
   *
   * `If-Match` is REQUIRED, not optional — `toggle-campaign-status` answers a missing header with
   * 428, so an omitted etag is a guaranteed failure rather than a lenient write. Passing the
   * caller's etag is what makes a pause safe against a concurrent editor: a 412 means the row
   * moved since the caller last read it, and the toggle is REFUSED rather than applied to a
   * campaign whose platform or id the caller may no longer be looking at. Since this dispatches
   * money-affecting state to an ad platform, refusing is the only correct answer.
   *
   * `created_degraded` is the one case where a 200 does NOT carry a changed status. Pausing such a
   * campaign pauses it upstream and returns the status and ETag UNCHANGED, because that status
   * records that the campaign's wiring was never verified and the schema has one status column —
   * writing 'paused' would spend the reconciliation marker to record a run state the platform
   * already holds. The caller must therefore read the pause's effect from the ad platform, not
   * from this result. Resuming a degraded campaign is refused outright with 409.
   */
  public async toggleCampaignStatus(
    req: Request,
    params: { projectSlug: string; briefId: string; campaignId: string; status: CampaignToggleStatus; etag: string }
  ): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/status`;

    // The upstream enum is lowercase ('active' | 'paused'); the shared client type is uppercase.
    // Converting here rather than at the caller keeps the wire spelling in the one file that owns
    // the wire contract — a caller that had to know it would be a second place to get it wrong.
    const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'PATCH',
      // `query` is the FIFTH argument and `data` the SIXTH. A body passed one position early is
      // sent as a query string with NO body and no type error, which upstream reads as a missing
      // required `status` — so the explicit `undefined` here is load-bearing, not noise.
      undefined,
      { status: params.status.toLowerCase() },
      { 'If-Match': params.etag }
    );
    // The HEADER is the authoritative validator for the NEXT toggle, and it must not be dropped:
    // `etag` is an attribute on the upstream `Campaign` type but is NOT in its `Required` list, so
    // the body may legitimately carry none while `Response(StatusOK, Header("etag:ETag"))` always
    // does. Discarding it breaks precisely the interaction this feature enables — pause, then
    // resume — because after a successful toggle the caller's own etag is stale, and a stale
    // If-Match is answered with 412. Preferring the header over the body is deliberate for the
    // same reason: where both exist they mirror the same version, and where they disagree the
    // header is the one the response contract guarantees.
    return { ...response.data, etag: readEtag(response) ?? response.data.etag };
  }

  /**
   * Change a live LinkedIn, Reddit, Google Ads or Meta campaign's END DATE (`update-campaign-schedule`; LinkedIn brief row
   * L20, linuxfoundation/lfx-v2-campaign-service#877; Reddit, #903; Google Ads, #925; Meta, #979), then campaign-service records it on the row.
   *
   * The bid change's sibling, with the same wire facts: a DISPATCHING write that campaign-service sends to the platform
   * first and persists only once the platform confirms, `If-Match` required (428 missing, 412 stale), and the fresh ETag taken off
   * the response header. `end_date` is `YYYY-MM-DD`; a LinkedIn campaign runs through 23:59:59.999 UTC of that day, and
   * a Reddit campaign (and every ad group it recorded) stops at 00:00 UTC of it; a Google Ads campaign runs through the
   * end of it in the ad account's time zone, and may also take `start_date` (#925); a Meta campaign's recorded ad sets
   * run through 23:59:59 UTC of it. `params.platform` is not sent:
   * campaign-service routes by the row's own platform. It only picks the unconfirmed wording.
   *
   * Upstream owns every refusal (its per-platform gates `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED`,
   * `REDDIT_SCHEDULE_UPDATE_ENABLED`, `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` and `META_SCHEDULE_UPDATE_ENABLED`, a start change once a campaign started, a past date or one not after the start, each platform's lifetime floor, an ended,
   * archived, adopted or daily-capped lifetime campaign) and its message passes through
   * untouched. A failure nobody answered is rewritten as the platform's `outcomeUnconfirmed`, as for the bid.
   */
  public async updateCampaignSchedule(req: Request, params: LinkedInScheduleUpdateParams): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/schedule`;

    logger.debug(req, 'update_campaign_schedule', 'Sending end-date change to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      end_date: params.endDate,
      start_date: params.startDate,
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        // `query` is the FIFTH argument and `data` the SIXTH, as for the budget change.
        undefined,
        // `start_date` only when a Google Ads start is moved (#7548): campaign-service refuses it on any other platform.
        params.startDate === undefined ? { end_date: params.endDate } : { end_date: params.endDate, start_date: params.startDate },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      const unconfirmed = campaignScheduleUpdateCopy(params.platform ?? LINKEDIN_SCHEDULE_UPDATE_PLATFORM).outcomeUnconfirmed;
      throw asUnconfirmedWriteFailure(error, 'update_campaign_schedule', unconfirmed);
    }
  }

  /**
   * Change how much a campaign may spend on its ad platform, then persist the new amount.
   *
   * Same shape as `toggleCampaignStatus`: a DISPATCHING write that campaign-service sends to the
   * platform first and persists only once the platform confirms. `If-Match` is required (428 when
   * missing, 412 when stale). The fresh ETag is taken off the response header for the same reason
   * as the toggle: the caller's own validator is stale the moment this commits.
   *
   * The amount is in the AD ACCOUNT's own currency and is sent exactly as given. Nothing here
   * converts or rounds it. Upstream owns every refusal (unsupported platform, the platform's own
   * minimum, shared budget, pacing mismatch, CBO, currency), and its message is passed through
   * untouched so the operator reads the actual reason.
   *
   * campaign-service answers 503 for both a DEFINITE failure and an UNCONFIRMED one, and its
   * message tells them apart, so an answered 503 is left alone. The one rewrite here is for a
   * failure nobody answered: a BFF timeout, a lost connection, or a gateway error page.
   * There the mutate may already have reached the platform, so the generic "please try again"
   * transport text is replaced with `CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED`. Status, code and the
   * `transport` marker are kept.
   */
  public async updateCampaignBudget(req: Request, params: CampaignBudgetUpdateParams): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/budget`;

    logger.debug(req, 'update_campaign_budget', 'Sending budget change to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      budget_type: params.budgetType,
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        // `query` is the FIFTH argument and `data` the SIXTH. See `toggleCampaignStatus`: a body
        // one position early goes out as a query string with no body and no type error.
        undefined,
        { budget: params.budget, budget_type: params.budgetType },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      throw asUnconfirmedWriteFailure(error, 'update_campaign_budget', CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED);
    }
  }

  /**
   * Change a campaign's manual max cost-per-click bid on its ad platform, then persist it.
   *
   * The budget change's sibling, with the same wire facts: a DISPATCHING write that
   * campaign-service sends to the platform first and persists only once the platform confirms,
   * `If-Match` required (428 missing, 412 stale), and the fresh ETag taken off the response
   * header. The amount is in the AD ACCOUNT's own currency and is sent exactly as given.
   *
   * Upstream owns every refusal (an unsupported platform, an automated bid strategy that would
   * ignore the bid, an adopted campaign with no recorded ad group, the platform's own floor and
   * ceiling) and its message passes through untouched. A failure nobody answered is rewritten as
   * `CAMPAIGN_BID_OUTCOME_UNCONFIRMED`, as for the budget.
   */
  public async updateCampaignBid(req: Request, params: CampaignBidUpdateParams): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/bid`;

    logger.debug(req, 'update_campaign_bid', 'Sending bid change to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      bid_type: params.bidType,
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        // `query` is the FIFTH argument and `data` the SIXTH, as for the budget change.
        undefined,
        { bid: params.bid, bid_type: params.bidType },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      throw asUnconfirmedWriteFailure(error, 'update_campaign_bid', CAMPAIGN_BID_OUTCOME_UNCONFIRMED);
    }
  }

  /**
   * A LinkedIn campaign's live targeting (`get-campaign-targeting`, lfx-v2-campaign-service#896, #7505), in the update's
   * request shape, for the Optimize panel to open on. A pure read: campaign-service reads LinkedIn once and writes nothing.
   * Addressed by the project slug like the update, since its `global_marketing_ops` check is keyed by it (403 without the
   * role, 503 when it cannot be checked). The ETag comes off the response header, as the update's does.
   */
  public async getCampaignTargeting(
    req: Request,
    params: Pick<LinkedInTargetingUpdateParams, 'projectSlug' | 'briefId' | 'campaignId'>
  ): Promise<CampaignServiceLinkedInTargetingRead | CampaignServiceRedditCampaignTargetingRead> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/targeting`;

    logger.debug(req, 'get_campaign_targeting', 'Reading live targeting from campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
    });

    const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceLinkedInTargetingRead | CampaignServiceRedditCampaignTargetingRead>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'GET'
    );
    return { ...response.data, etag: readEtag(response) ?? response.data.etag };
  }

  /**
   * Replace a LinkedIn campaign's whole audience targeting and locations (`update-campaign-targeting`, cs#666, #7404).
   *
   * The bid change's sibling, with the same wire facts: campaign-service writes LinkedIn first and records the change
   * only once LinkedIn confirms, `If-Match` is required (428 missing, 412 stale) and the fresh ETag comes off the
   * response header. The project goes upstream as its slug, which campaign-service's segment-role check is keyed by.
   * Upstream owns every refusal (another platform, its own flag off, an adopted or unprovisioned campaign, LinkedIn's
   * refusal of the targeting, 403 for segments without `global_marketing_ops`) and its message passes through
   * untouched. A failure nobody answered is rewritten as `LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED`.
   */
  public async updateCampaignTargeting(req: Request, params: LinkedInTargetingUpdateParams): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/targeting`;

    logger.debug(req, 'update_campaign_targeting', 'Sending targeting change to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      clause_count: params.targeting.include.length,
      geo_target_count: params.geoTargets.length,
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        // `query` is the FIFTH argument and `data` the SIXTH, as for the budget change.
        undefined,
        { targeting: params.targeting, geo_targets: params.geoTargets },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      throw asUnconfirmedWriteFailure(error, 'update_campaign_targeting', LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED);
    }
  }

  /**
   * Change a live Reddit campaign's targeting (the Reddit arm of `update-campaign-targeting`,
   * linuxfoundation/lfx-v2-campaign-service#909, #7525): `{reddit_targeting}` with only the members to replace.
   *
   * The LinkedIn change's sibling, with the same wire facts: `If-Match` required (428 missing, 412 stale) and the fresh
   * ETag taken off the response header. campaign-service writes each ad group, re-reads it to confirm, and answers 503
   * when a write was unconfirmed or partially applied; its message passes through. A failure nobody answered is
   * rewritten as `REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED`, which says to verify in Reddit Ads Manager.
   */
  public async updateRedditCampaignTargeting(req: Request, params: RedditTargetingUpdateParams): Promise<CampaignServiceCampaign> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/targeting`;

    logger.debug(req, 'update_reddit_campaign_targeting', 'Sending Reddit targeting change to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      members: Object.keys(params.redditTargeting),
    });

    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCampaign>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'PATCH',
        // `query` is the FIFTH argument and `data` the SIXTH, as for the budget change.
        undefined,
        { reddit_targeting: params.redditTargeting },
        { 'If-Match': params.etag }
      );
      return { ...response.data, etag: readEtag(response) ?? response.data.etag };
    } catch (error) {
      throw asUnconfirmedWriteFailure(error, 'update_reddit_campaign_targeting', REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED);
    }
  }

  /**
   * Add negative keywords to one live Google Ads, Microsoft Advertising, Reddit or X campaign: as
   * campaign criteria on Google, at campaign level on Microsoft, in the excluded keywords of the
   * campaign's one ad group on Reddit, and as negated keyword targeting on its one line item on X.
   *
   * NOT ATOMIC and POSITIONAL: upstream answers one result per requested keyword, in request
   * order, each with its own outcome. The response is therefore mapped index for index and never
   * filtered, sorted or de-duplicated, because a caller zips `results[i]` onto the keyword it sent
   * at `i`, and a shifted entry would show a keyword that was not added as added.
   *
   * `revision` (Reddit's compare-and-set token from the keyword-targeting read) goes in the body
   * ONLY when the caller passed one: Google Ads, Microsoft Advertising and X refuse the field
   * whenever it is present, even empty.
   *
   * No `If-Match` and no ETag: upstream persists nothing for this lever. Upstream's own refusals
   * (400 malformed batch or unsupported platform, 409, 503) pass through unchanged. A transport
   * failure is left as the proxy raised it, because re-adding a negative the campaign already has
   * answers `ALREADY_PRESENT`, so a retry converges.
   *
   * A 2xx that cannot be read positionally (no results array, a different number of results than
   * keywords sent, another campaign's id, or ANY entry naming a different keyword or match type
   * than the one sent at its index) is refused as unconfirmed rather than mapped: the negatives may
   * have been added, and nothing in such a body says which. Checking only the count would let two
   * results swapped in place show a negative that was not added as APPLIED.
   */
  public async addNegativeKeywords(req: Request, params: CampaignNegativeKeywordsParams): Promise<CampaignNegativeKeywordsResult> {
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/negative-keywords`;

    logger.debug(req, 'add_negative_keywords', 'Sending negative keywords to campaign-service', {
      campaign_id: params.campaignId,
      brief_id: params.briefId,
      count: params.negativeKeywords.length,
    });

    const response = await this.microserviceProxy.proxyRequest<CampaignServiceNegativeKeywords>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'POST',
      // The body is the SIXTH argument: a payload in the query position goes out with no body.
      undefined,
      {
        negative_keywords: params.negativeKeywords.map((kw): CampaignServiceNegativeKeywordInput => ({ text: kw.text, match_type: kw.matchType })),
        ...(params.revision !== undefined && { revision: params.revision }),
      }
    );

    const readable =
      response?.campaign_id === params.campaignId && Array.isArray(response.results) && response.results.length === params.negativeKeywords.length;
    // Every entry, not just the count: results[i] must name the keyword and match type sent at i.
    const mismatchedIndex = readable ? response.results.findIndex((entry, i) => answersAnotherNegativeKeyword(entry, params.negativeKeywords[i])) : -1;
    if (!readable || mismatchedIndex !== -1) {
      logger.warning(req, 'add_negative_keywords', 'Upstream answered with a result set that cannot be read positionally', {
        campaign_id: params.campaignId,
        echoed_campaign_id: response?.campaign_id,
        requested: params.negativeKeywords.length,
        returned: Array.isArray(response?.results) ? response.results.length : null,
        mismatched_index: mismatchedIndex === -1 ? null : mismatchedIndex,
      });
      throw new MicroserviceError('Negative keyword confirmation did not match the request', 502, 'BAD_GATEWAY', {
        operation: 'add_negative_keywords',
        service: 'campaign_service_client',
        path,
        clientMessage: CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNCONFIRMED,
      });
    }

    // Index for index. An unreadable ENTRY becomes UNCONFIRMED at its own position rather than
    // being dropped, which would shift every later result onto the wrong keyword.
    const results = response.results.map((entry, i) => toNegativeKeywordResult(entry, params.negativeKeywords[i]));
    return {
      campaignId: params.campaignId,
      results,
      // Recounted from the mapped results rather than copied, so it cannot disagree with them
      // when an entry above was downgraded to UNCONFIRMED.
      appliedCount: results.filter((r) => r.outcome === 'APPLIED' || r.outcome === 'ALREADY_PRESENT').length,
    };
  }

  /**
   * Store an image against a brief (`upload-creative-asset`) and return its asset id, which a
   * Reddit create then names as `redditConfig.imageAssetId` (decision D3).
   *
   * The wire is JSON with the image base64-encoded in `bytes` — not multipart — because that is
   * what the endpoint declares (`design/brief.go`). The body is serialized HERE and handed to the
   * API client as a Buffer, which is the one shape it sends with an explicit `Content-Length`:
   * campaign-service's upload admission prices a request by its declared length and charges an
   * undeclared (chunked) one the whole upload budget, so undeclared uploads run one at a time and
   * a concurrent one is shed with a 503 (campaign-service #183/#343, `pkg/uploadclient`).
   *
   * The caller has already bounded the image (`CREATIVE_ASSET_MAX_BYTES`) and checked its type;
   * campaign-service re-sniffs, re-bounds and decodes it in full, and its 400s carry a readable
   * reason that passes through. 201 and 200 are both success: 200 is an identical image already
   * stored for this brief, returned unchanged.
   *
   * The answer is VALIDATED, not cast: its id is what the create will send, and an id that is not
   * the asset just stored would fail the Reddit platform later, after the operator has moved on.
   */
  public async uploadCreativeAsset(
    req: Request,
    projectSlug: string,
    briefId: string,
    contentType: CreativeAssetUploadMimeType,
    image: Buffer,
    role?: CreativeAssetRole
  ): Promise<CreativeAssetUploadResult> {
    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/creative-assets`;
    const body = creativeAssetUploadBody(contentType, image, role);

    logger.debug(req, 'upload_creative_asset', 'Uploading creative asset to campaign-service', {
      brief_id: briefId,
      content_type: contentType,
      byte_size: image.byteLength,
      role,
    });

    const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceCreativeAsset>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'POST',
      // The body is the SIXTH argument: a payload in the query position goes out with no body.
      undefined,
      body,
      // A Buffer body carries no Content-Type of its own (the client only defaults JSON for
      // non-Buffer data), so it is stated here.
      { 'Content-Type': 'application/json' }
    );

    const asset = response.data;
    const usable =
      typeof asset?.id === 'string' &&
      asset.id.length > 0 &&
      typeof asset.brief_id === 'string' &&
      asset.brief_id.toLowerCase() === briefId.toLowerCase() &&
      // The type stored must be the type sent: an MP4 named as an image, or the reverse, would fail the create later.
      asset.mime_type === contentType &&
      typeof asset.byte_size === 'number' &&
      typeof asset.checksum === 'string';
    if (!usable) {
      logger.warning(req, 'upload_creative_asset', 'Upstream answered the upload with an unusable asset', {
        brief_id: briefId,
        echoed_brief_id: asset?.brief_id,
        status: response.status,
      });
      throw new MicroserviceError('Creative asset upload answer was unusable', 502, 'BAD_GATEWAY', {
        operation: 'upload_creative_asset',
        service: 'campaign_service_client',
        path,
        clientMessage: 'The upload could not be confirmed. Please try again.',
      });
    }

    return {
      id: asset.id,
      mimeType: contentType,
      byteSize: asset.byte_size,
      checksum: asset.checksum,
      // The STATUS is authoritative upstream (201 stored, 200 already existed); `created` mirrors it.
      created: response.status === 201,
      // The role stored, which a re-upload of the same bytes does not change once set (#717).
      ...(isCreativeAssetRole(asset.role) ? { role: asset.role } : {}),
    };
  }

  /**
   * Upload an email hero image to the project's HubSpot file manager (`POST .../connection-hubspot/images`) and return
   * the hosted copy, which a survey or report email then stages as `hubspotConfig.heroImageUrl`.
   *
   * Project-scoped, not brief-scoped: nothing is stored on a brief, and the hosted URL is the whole result. Which HubSpot
   * portal receives the file is the PROJECT's connection's, resolved by campaign-service from `projectSlug`, exactly as
   * for the template search and the campaign lookups above.
   *
   * The wire is the same two-field JSON as `uploadCreativeAsset` (`{"content_type":…,"bytes":"<base64>"}`), built by the
   * same `creativeAssetUploadBody` and sent as a Buffer for the same reason: a declared `Content-Length`. The caller has
   * already bounded the image (`CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES`, 2 MiB, which keeps the base64 body inside
   * campaign-service's 4 MiB cap on a non-asset JSON body) and checked its type; campaign-service re-sniffs and decodes it
   * in full, and its 400, 404 and 503 answers carry a readable reason that passes through.
   *
   * The answer is VALIDATED, not cast: the URL is what gets staged into a sent email and fetched by HubSpot, so a 2xx
   * with a missing, private or non-http(s) address is refused here as a gateway fault rather than handed to the browser.
   */
  public async uploadEmailHeroImage(
    req: Request,
    projectSlug: string,
    contentType: CampaignEmailHeroImageMimeType,
    image: Buffer
  ): Promise<CampaignEmailHeroImage> {
    const path = `/projects/${encodePathSegment(projectSlug)}/connection-hubspot/images`;
    const body = creativeAssetUploadBody(contentType, image);

    logger.debug(req, 'upload_email_hero_image', 'Uploading email hero image to campaign-service', {
      content_type: contentType,
      byte_size: image.byteLength,
    });

    const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceEmailHeroImage>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'POST',
      // The body is the SIXTH argument: a payload in the query position goes out with no body.
      undefined,
      body,
      // A Buffer body carries no Content-Type of its own, so it is stated here.
      { 'Content-Type': 'application/json' }
    );

    const hosted = response.data;
    const url = canonicalHttpUrl(hosted?.url);
    const byteSize = hosted?.byte_size;
    const width = hosted?.width;
    const height = hosted?.height;
    if (
      url === '' ||
      // The type stored must be the type sent: a different one means the answer is not about the bytes that were uploaded.
      hosted?.content_type !== contentType ||
      typeof byteSize !== 'number' ||
      !Number.isInteger(byteSize) ||
      byteSize <= 0 ||
      typeof width !== 'number' ||
      !Number.isInteger(width) ||
      width <= 0 ||
      typeof height !== 'number' ||
      !Number.isInteger(height) ||
      height <= 0
    ) {
      logger.warning(req, 'upload_email_hero_image', 'Upstream answered the hero upload with an unusable image', { status: response.status });
      throw new MicroserviceError('Email hero image upload answer was unusable', 502, 'BAD_GATEWAY', {
        operation: 'upload_email_hero_image',
        service: 'campaign_service_client',
        path,
        clientMessage: 'The image upload could not be confirmed. Please try again.',
      });
    }

    return { url, contentType, byteSize, width, height };
  }

  /**
   * The brief's stored creative-asset library, with the quota the next upload will be judged
   * against (`list-creative-assets`).
   *
   * Metadata only — the image bytes are never returned inline, which is why `byte_size`, `width`
   * and `height` exist: a caller can size and classify an asset without pulling a blob.
   *
   * The LIMITS travel with the list rather than only in the 409 an upload returns, so a caller
   * planning a multi-file upload knows before it starts how many assets and bytes the brief may
   * still take, instead of discovering the brief is full by sending the file that is refused.
   *
   * Each asset is VALIDATED, not cast, and one unusable entry refuses the whole read: a partly
   * decoded library would show an operator an image they could then try to attach, and the failure
   * would land later, on the ad platform, where it is far more expensive to understand.
   */
  public async listCreativeAssets(req: Request, projectSlug: string, briefId: string): Promise<CreativeAssetLibrary> {
    if (projectSlug === '') {
      // Same refusal as the keyword reads: an empty segment addresses a different route.
      throw ServiceValidationError.forField('project', 'A creative-asset read requires the project it is scoped to.', {
        operation: 'list_creative_assets',
        service: 'campaign_service_client',
      });
    }
    if (briefId === '') {
      throw ServiceValidationError.forField('brief_id', 'A creative-asset read requires the brief it is scoped to.', {
        operation: 'list_creative_assets',
        service: 'campaign_service_client',
      });
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/creative-assets`;
    logger.debug(req, 'list_creative_assets', 'Reading the brief creative-asset library', { brief_id: briefId });

    const list = await this.microserviceProxy.proxyRequest<CampaignServiceCreativeAssetList>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET');

    const countable =
      Array.isArray(list?.assets) &&
      typeof list.count === 'number' &&
      Number.isFinite(list.count) &&
      typeof list.count_limit === 'number' &&
      Number.isFinite(list.count_limit) &&
      typeof list.bytes_used === 'number' &&
      Number.isFinite(list.bytes_used) &&
      typeof list.bytes_limit === 'number' &&
      Number.isFinite(list.bytes_limit);
    // A LinkedIn video (#5764 row 18) or a Reddit video post's MP4 (#6108 row 8) shares the brief's store but is no image any image slot can use, so it is listed
    // apart, as `videos`, where it can be deleted to free the quota. `count` and `bytesUsed` stay upstream's.
    const isVideo = (asset: CampaignServiceCreativeAsset | undefined) => asset?.mime_type === CREATIVE_ASSET_VIDEO_MIME_TYPE;
    // Likewise a PDF (campaign-service#665), which only a LinkedIn document ad uses, listed as `documents`.
    const isDocument = (asset: CampaignServiceCreativeAsset | undefined) => asset?.mime_type === CREATIVE_ASSET_DOCUMENT_MIME_TYPE;
    const assets = countable ? list.assets.filter((asset) => !isVideo(asset) && !isDocument(asset)).map((asset) => toStoredCreativeAsset(asset, briefId)) : [];
    // An unusable video or PDF entry is dropped and logged rather than failing the read: the images every slot needs come first.
    const listedFiles = (kind: string, isKind: (asset: CampaignServiceCreativeAsset | undefined) => boolean) => {
      const listed = countable ? list.assets.filter(isKind).map((asset) => toStoredCreativeFile(asset, briefId)) : [];
      const usable = listed.filter((file): file is StoredCreativeVideo | StoredCreativeDocument => file !== null);
      if (usable.length < listed.length) {
        logger.warning(req, 'list_creative_assets', `Upstream listed a ${kind} entry this app cannot use; it is left out`, {
          brief_id: briefId,
          dropped: listed.length - usable.length,
        });
      }
      return usable;
    };
    const videos = listedFiles('video', isVideo);
    const documents = listedFiles('document', isDocument);
    if (!countable || assets.some((asset) => asset === null)) {
      logger.warning(req, 'list_creative_assets', 'Upstream answered the asset list with an unusable body', {
        brief_id: briefId,
        countable,
        returned: Array.isArray(list?.assets) ? list.assets.length : null,
      });
      throw new MicroserviceError('Creative asset list answer was unusable', 502, 'BAD_GATEWAY', {
        operation: 'list_creative_assets',
        service: 'campaign_service_client',
        path,
        clientMessage: 'The stored images could not be read. Please try again.',
      });
    }

    return {
      assets: assets as StoredCreativeAsset[],
      videos,
      documents,
      count: list.count,
      countLimit: list.count_limit,
      bytesUsed: list.bytes_used,
      bytesLimit: list.bytes_limit,
    };
  }

  /**
   * One stored creative asset's metadata (`get-creative-asset`).
   *
   * The image bytes are not served here. An asset belonging to another project or brief, or to an
   * archived brief, is a 404 upstream exactly as one that does not exist — so this never becomes a
   * way to probe which asset ids exist elsewhere.
   */
  public async getCreativeAsset(req: Request, projectSlug: string, briefId: string, assetId: string): Promise<StoredCreativeAsset> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A creative-asset read requires the project it is scoped to.', {
        operation: 'get_creative_asset',
        service: 'campaign_service_client',
      });
    }
    // Each field reports ITSELF. Folding the two into one `asset_id` refusal told a caller who
    // omitted the brief to go and look at the asset id, which is the one thing they got right.
    if (briefId === '') {
      throw ServiceValidationError.forField('brief_id', 'A creative-asset read requires the brief it is scoped to.', {
        operation: 'get_creative_asset',
        service: 'campaign_service_client',
      });
    }
    if (assetId === '') {
      throw ServiceValidationError.forField('asset_id', 'A creative-asset read requires the asset it names.', {
        operation: 'get_creative_asset',
        service: 'campaign_service_client',
      });
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/creative-assets/${encodePathSegment(assetId)}`;
    logger.debug(req, 'get_creative_asset', 'Reading one stored creative asset', { brief_id: briefId, asset_id: assetId });

    const asset = await this.microserviceProxy.proxyRequest<CampaignServiceCreativeAsset>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'GET');

    // The brief match inside the mapper is the one that matters here: a 200 carrying another
    // brief's asset would otherwise be handed back as this brief's.
    const stored = toStoredCreativeAsset(asset, briefId);
    if (!stored) {
      logger.warning(req, 'get_creative_asset', 'Upstream answered the asset read with an unusable body', {
        brief_id: briefId,
        asset_id: assetId,
        echoed_brief_id: asset?.brief_id,
      });
      throw new MicroserviceError('Creative asset read answer was unusable', 502, 'BAD_GATEWAY', {
        operation: 'get_creative_asset',
        service: 'campaign_service_client',
        path,
        clientMessage: 'The stored image could not be read. Please try again.',
      });
    }

    return stored;
  }

  /**
   * Match the brief's stored assets against each platform's image slots (`get-asset-plan`).
   *
   * A pure READ: nothing is stored and no asset is attached to anything, so an unchanged library
   * always produces the same plan. Assets stored before the service recorded dimensions come back
   * under `unclassified` rather than being judged against a shape they never declared.
   *
   * `platforms` is a REPEATABLE query parameter upstream (`?platforms=a&platforms=b`), which is what
   * the API client produces for an array value — a comma-joined string would be read as one
   * platform named "a,b" and silently match nothing. An EMPTY array appends no parameter at all,
   * and absent means every platform the service publishes slot rules for, which is the answer an
   * operator asking "is my library ready" wants. An unknown platform is ignored upstream, not
   * refused, so a client asking for one a deployment has not shipped still gets the rest.
   */
  public async getCreativeAssetPlan(req: Request, projectSlug: string, briefId: string, platforms: string[] = []): Promise<CreativeAssetPlan> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An asset plan requires the project it is scoped to.', {
        operation: 'get_creative_asset_plan',
        service: 'campaign_service_client',
      });
    }
    if (briefId === '') {
      throw ServiceValidationError.forField('brief_id', 'An asset plan requires the brief it is scoped to.', {
        operation: 'get_creative_asset_plan',
        service: 'campaign_service_client',
      });
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/creative-assets/plan`;
    logger.debug(req, 'get_creative_asset_plan', 'Computing the brief creative-asset plan', {
      brief_id: briefId,
      platforms: platforms.length === 0 ? null : platforms,
    });

    const plan = await this.microserviceProxy.proxyRequest<CampaignServiceCreativeAssetPlan>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      path,
      'GET',
      platforms.length === 0 ? undefined : { platforms }
    );

    const shaped =
      Array.isArray(plan?.platforms) &&
      plan.platforms.every((platform) => typeof platform === 'string') &&
      Array.isArray(plan.assignments) &&
      Array.isArray(plan.gaps) &&
      Array.isArray(plan.unclassified) &&
      plan.unclassified.every((id) => typeof id === 'string') &&
      Array.isArray(plan.unused) &&
      plan.unused.every((id) => typeof id === 'string');
    const assignments = shaped ? plan.assignments.map(toCreativeSlotAssignment) : [];
    const gaps = shaped ? plan.gaps.map(toCreativeSlotGap) : [];
    if (!shaped || assignments.some((entry) => entry === null) || gaps.some((entry) => entry === null)) {
      logger.warning(req, 'get_creative_asset_plan', 'Upstream answered the asset plan with an unusable body', {
        brief_id: briefId,
        shaped,
        assignments: Array.isArray(plan?.assignments) ? plan.assignments.length : null,
        gaps: Array.isArray(plan?.gaps) ? plan.gaps.length : null,
      });
      throw new MicroserviceError('Creative asset plan answer was unusable', 502, 'BAD_GATEWAY', {
        operation: 'get_creative_asset_plan',
        service: 'campaign_service_client',
        path,
        clientMessage: 'The image slot coverage could not be read. Please try again.',
      });
    }

    return {
      platforms: plan.platforms,
      assignments: assignments as CreativeSlotAssignment[],
      gaps: gaps as CreativeSlotGap[],
      unclassified: plan.unclassified,
      unused: plan.unused,
    };
  }

  /**
   * Permanently delete a stored creative asset, freeing its bytes against the brief's quota
   * (`delete-creative-asset`).
   *
   * A HARD delete — unlike a campaign or a brief, which are retired by a status flip — because
   * reclaiming the storage is the whole reason the endpoint exists. Upstream refuses with 409
   * `reason=creative_asset_in_use` while any live campaign on the brief could still need the image,
   * and that refusal carries its own remedy text, so it is left to pass through rather than being
   * restated here.
   *
   * The 204 needs no special handling: the API client parses an empty body as `null` rather than
   * attempting JSON on it (`api-client.service.ts`), so there is nothing to validate and nothing
   * to return.
   */
  public async deleteCreativeAsset(req: Request, projectSlug: string, briefId: string, assetId: string): Promise<void> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A creative-asset delete requires the project it is scoped to.', {
        operation: 'delete_creative_asset',
        service: 'campaign_service_client',
      });
    }
    // Split for the same reason as the read above: the field named in the refusal is the field the
    // caller has to fix.
    if (briefId === '') {
      throw ServiceValidationError.forField('brief_id', 'A creative-asset delete requires the brief it is scoped to.', {
        operation: 'delete_creative_asset',
        service: 'campaign_service_client',
      });
    }
    if (assetId === '') {
      throw ServiceValidationError.forField('asset_id', 'A creative-asset delete requires the asset it names.', {
        operation: 'delete_creative_asset',
        service: 'campaign_service_client',
      });
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/creative-assets/${encodePathSegment(assetId)}`;
    logger.debug(req, 'delete_creative_asset', 'Deleting a stored creative asset', { brief_id: briefId, asset_id: assetId });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'DELETE');
  }

  /**
   * Microsoft Advertising keyword performance for the project's OWN campaigns.
   *
   * The Google keyword read's sibling, in the same row shape, but served from the last FINISHED
   * asynchronous Microsoft report rather than live: `metrics_as_of` says when that report was
   * requested, and `metrics_pending` that a newer one is building. The first read returns no rows
   * with `metrics_pending: true`. The window is a QUERY parameter (fifth argument); omitted, upstream
   * applies `last_30_days`.
   */
  public async getMicrosoftAdsKeywords(req: Request, projectSlug: string, window?: MicrosoftKeywordsWindow): Promise<CampaignServiceMicrosoftKeywords> {
    if (projectSlug === '') {
      // Same refusal as getGoogleAdsKeywords: an empty segment addresses a different route.
      throw ServiceValidationError.forField('project', 'A keyword read requires the project it is scoped to.', {
        operation: 'get_microsoft_ads_keywords',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMicrosoftKeywords>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/microsoft-ads/keywords`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * Search the project's HubSpot marketing emails, so a user can pick the template to clone.
   *
   * This read is what makes the email channel usable at all: `hubspotConfig.sourceEmailId` is
   * REQUIRED with no default, and staging clones a template, so a user who cannot choose one
   * cannot stage anything.
   *
   * A SEARCH rather than a dropdown, deliberately. campaign-service caps an unfiltered listing at
   * 500 and the wire result has no pagination field, so a portal with more would show a truncated
   * list indistinguishable from a complete one — the exact shape of falsehood a picker must not
   * have. `possiblyTruncated` below is how the caller can tell.
   *
   * `q` does NOT reach HubSpot. Its list endpoint cannot be queried by name or subject, so
   * campaign-service walks every page and matches in-process. Do not describe this as server-side
   * search: the service's own design warns that reading it that way invites optimising the walk
   * away, reintroducing the false absence the cap exists to prevent.
   *
   * The filtered walk is BOUNDED, not complete. `SearchEmails` and `SearchEmailsAnyPhrase`
   * (campaign-service `internal/platform/hubspot/email.go`) read at most `maxFilteredScan` rows
   * (`maxFilteredPages` pages), newest first: about a year of mail on a busy portal. Reaching the
   * bound WITH matches returns them; reaching it with NONE is a 503 (`ErrSearchIncomplete`)
   * rather than an empty list, so a filtered search never reports a false absence. A narrower
   * query reads the same rows, which is why `possiblyTruncated` ("search to narrow it") is only
   * meaningful for the EMPTY unscoped query and its 500-row cap.
   *
   * `enabled: false` for a project with no usable HubSpot connection, matching `saveBrief` and
   * `createCampaigns`: an absent connection is the steady state everywhere the channel is not set
   * up, so it must not surface as an error. The caller renders "connect HubSpot" for it.
   */
  public async searchHubSpotEmails(req: Request, projectSlug: string, query: string, match: readonly string[] = []): Promise<HubSpotEmailSearchResult> {
    if (projectSlug === '') {
      // Refused rather than defaulted, for the reason `loadBrief` refuses: `/projects//…` is a
      // DIFFERENT route that 404s at the gateway, and a gateway 404 is not the service saying
      // "no such project".
      return { enabled: true, emails: [], error: 'A HubSpot template search requires the project it is scoped to.', possiblyTruncated: false };
    }

    const path = `/projects/${encodePathSegment(projectSlug)}/connection-hubspot/emails`;
    // `match` is the picker's brand-and-event scope: whole-word phrases, ANY of which an email's
    // name or subject must carry. Sent as a repeated param (`match=a&match=b`), which is how
    // campaign-service reads an array. Upstream refuses `q` and `match` together, so a scoped
    // search never carries a query.
    const scoped = match.length > 0;
    let params: Record<string, unknown> | undefined;
    if (scoped) {
      params = { match: [...match] };
    } else if (query !== '') {
      params = { q: query };
    }
    try {
      // Query params go in the FIFTH argument. `proxyRequestWithResponse(req, service, path,
      // method, query, data)` — passing them sixth would send them as a body, which a GET
      // discards, and the search would silently return the unfiltered list.
      //
      // The 45s budget is above campaign-service's own 40s search deadline: a filtered walk reads
      // 20 pages sequentially (15-16s on the LF portal), and the shared 30s default could abort a
      // slow walk the service was about to answer.
      const response = await this.microserviceProxy.proxyRequestWithResponse<{ emails?: CampaignServiceMarketingEmail[] }>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        path,
        'GET',
        params,
        undefined,
        undefined,
        { timeoutMs: HUBSPOT_EMAIL_SEARCH_TIMEOUT_MS }
      );
      // Rows without an id are DROPPED, not mapped to `id: ''`. This is the value the staging
      // config's required `sourceEmailId` takes, so an id-less row is a choice the user cannot
      // make — rendering it would offer a template that fails on submit.
      // A 200 with no `emails` ARRAY is malformed, not an empty portal, and the difference is the
      // whole point of this component. `?? []` reported it as `enabled: true` with zero templates
      // — indistinguishable from a portal that genuinely has none, which is the false absence this
      // search exists to avoid. campaign-service draws the same line one layer up: `SearchEmails`
      // treats a nil results array as a decode error precisely because a genuinely empty portal
      // returns `[]`, not nothing. Thrown so the catch below reports a read failure.
      const wire = response.data?.emails;
      if (!Array.isArray(wire)) {
        throw new Error('campaign-service returned a 2xx with no emails array');
      }

      // The WIRE count, taken BEFORE the id filter below. Truncation is a property of what
      // campaign-service sent, not of what survived our filtering: a genuinely capped 500 carrying
      // one id-less row filters to 499, and `499 >= 500` would report a truncated listing as
      // complete — the precise falsehood this flag exists to prevent.
      const wireCount = wire.length;
      const emails = wire.filter((email) => typeof email.id === 'string' && email.id !== '').map(fromMarketingEmail);
      // Derived here because the wire cannot express it: a capped 500 and a complete 500 are the
      // same bytes. Only an EMPTY query is capped, so a filtered search is never flagged.
      // A scoped search is FILTERED, so it is never the capped first screen, whatever its size.
      return { enabled: true, emails, error: null, possiblyTruncated: !scoped && query === '' && wireCount >= UNFILTERED_EMAIL_CAP };
    } catch (error) {
      // A missing connection is not a failure of this request: campaign-service answers its own
      // typed 404 — "no HubSpot connection configured for this project" — which is exactly the
      // state the picker should render as "connect HubSpot".
      //
      // The BODY is checked, not just the status, and that is the same distinction `findBrief`
      // draws: a gateway 404 is not the service's 404. `/projects//connection-hubspot/emails`
      // with an empty slug, a routing change, or an ingress miss all produce a bare 404 too, and
      // reporting those as "no connection" would tell the user to connect something that is
      // already connected while hiding a real outage.
      if (error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody)) {
        return { enabled: false, emails: [], error: null, possiblyTruncated: false };
      }
      logger.warning(req, 'hubspot_email_search', 'campaign-service refused the HubSpot template search', {
        projectSlug,
        err: error instanceof Error ? error.message : String(error),
      });
      return {
        enabled: true,
        emails: [],
        error: 'HubSpot templates could not be loaded. Try again, or check the HubSpot connection.',
        possiblyTruncated: false,
      };
    }
  }

  /**
   * Read live metrics for EVERY campaign on a brief, in one request.
   *
   * This is the read that makes campaign-service's `action_items` reachable at all. Until now
   * nothing in this app called it: the Optimize tab derived its action items from FOUR separate
   * rule engines in this BFF (`campaign-metrics.service.ts`, `linkedin-ads.service.ts` — whose analytics
   * read was removed in #7528 — `reddit-ads.service.ts`, `meta-ads.service.ts`), which disagree with each other and with
   * campaign-service on the low-CTR threshold, the impression floor beneath which CTR is not
   * judged, and whether a paused campaign raises anything at all.
   *
   * Nothing is cut over here. This adds the read; the tab keeps its existing source until a
   * caller is wired, because the two are not equivalent in SCOPE — see below.
   *
   * ## Brief-scoped, where the existing engines are account-scoped
   *
   * The BFF engines query each ad platform directly and report on every campaign in the ad
   * account. This reports on the campaigns campaign-service has adopted onto ONE brief. Swapping
   * one for the other narrows what an operator sees, so a consumer must pass the brief it means
   * — there is no "all campaigns" call here, and constructing one by fanning out over briefs
   * needs the brief ids from the Query Service, which owns brief lists (rule 3).
   *
   * ## Failures are per-row, and are not measurements
   *
   * A brief spans several platforms and each read can fail independently, so one campaign's
   * failure must not fail the request. Every campaign gets a row; only `status === 'ok'` carries
   * `metrics`, and a failed row omits it rather than zero-filling. Callers MUST NOT default a
   * missing `metrics` to zeroes — that is precisely the substitution that renders an outage as a
   * performance result, and it is the defect this row shape exists to prevent.
   *
   * For the same reason `ok_count` travels alongside `rows`: an empty `action_items` is not an
   * all-clear if half the rows could not be read.
   *
   * ## The window is a QUERY parameter
   *
   * Passed as the proxy's fifth argument, which is `query` — the sixth is the request body. A
   * window sent in the body position would reach the wire as no window at all, with no type
   * error, and campaign-service would silently apply per-platform defaults instead.
   *
   * Omitted when the caller does not specify one, rather than defaulted here, because upstream
   * resolves the default PER ROW: `defaultMetricsWindowFor` runs inside the fan-out and gives
   * X Ads `last_7_days` (its stats endpoint caps a query at 7 days) and everything else
   * `last_30_days`. An explicit window overrides that for every row.
   *
   * Defaulting here would therefore DISCARD the per-platform fallback rather than fail: an X row
   * that would have been served at 7 days comes back `unsupported`, and the other rows report
   * normally. The lost row is quiet, which is why the default belongs upstream.
   */
  public async getBriefMetrics(req: Request, projectSlug: string, briefId: string, window?: CampaignMetricsWindow): Promise<BriefMetrics> {
    if (projectSlug === '' || briefId === '') {
      // Refused rather than sent, for the reason `loadBrief` and `searchHubSpotEmails` refuse: an
      // empty segment makes `/projects//briefs//metrics`, a DIFFERENT route that 404s at the
      // gateway. A gateway 404 is not campaign-service saying the brief does not exist, and a
      // caller cannot tell the two apart from the status code alone.
      throw new Error('A brief metrics read requires both the project and the brief it is scoped to.');
    }
    return this.microserviceProxy.proxyRequest<BriefMetrics>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/metrics`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * Read live metrics for ONE campaign on a brief: `get-campaign-metrics`.
   *
   * The single-campaign sibling of `getBriefMetrics`, and the two differ in how a failure arrives.
   * There is no per-row `status` here: every failure mode the brief-wide read folds into a row is
   * its own HTTP status on this one — 400 when the platform has no metrics read (or cannot serve
   * the window), 409 when the campaign has no platform id yet, reported no data for the window, or
   * belongs to another account, 404 when the project has no connection for the channel, and
   * 500/503 for an unusable connection or a failed platform read. They are thrown, not mapped, so
   * the error middleware relays campaign-service's own status and sentence.
   *
   * A pure read upstream; nothing is persisted. `cost_micros` is in the ad account's own currency;
   * LinkedIn names it in `currency` (lfx-v2-campaign-service#825), every other platform names none.
   *
   * The Optimize tab shows a row's counters from the brief-wide read it already makes, and calls
   * this only when the operator refreshes one row, or asks about a row the brief-wide read could not
   * measure (to get this read's precise 400/409 reason).
   *
   * The window is a QUERY parameter and is omitted unless the caller names one, for the reason
   * `getBriefMetrics` gives: upstream picks a per-platform default (`last_7_days` on X Ads), and an
   * explicit `last_30_days` sent on the caller's behalf would turn that X read into a 400.
   */
  public async getCampaignMetrics(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    window?: CampaignMetricsWindow
  ): Promise<CampaignServiceCampaignMetrics> {
    // Refused rather than sent, as `getBriefMetrics` refuses: an empty segment makes a different
    // route that 404s at the gateway, which a caller cannot tell from campaign-service's own 404.
    // Named per field, so the 400 says which one was missing.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'A campaign metrics read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_metrics_read',
          service: 'campaign_service',
        });
      }
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceCampaignMetrics>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/metrics`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * Abandons ONE campaign whose create was left unresolved (#7148, `abandon-campaign`,
   * lfx-v2-campaign-service#774): campaign-service soft-deletes the row so its slot can be created
   * again, and touches nothing on the ad platform. `If-Match` is required (428 missing, 412 stale).
   * campaign-service answers 403 unless the caller is global_marketing_ops, 503 when it cannot
   * check, and 409 for a row that is not unresolved or whose create is still running. They are
   * thrown, not mapped, so the error middleware relays campaign-service's own status and sentence.
   * A 204 has no body to return. `X-Sync` makes campaign-service wait for the search index to drop
   * the row, so the list the caller reads next no longer shows it; when the index does not confirm in
   * time the abandon is still saved, and campaign-service answers 502 or 504 saying so; the controller
   * answers those with 204 (`campaignAbandonSaved`).
   */
  public async abandonCampaign(req: Request, params: { projectSlug: string; briefId: string; campaignId: string; etag: string }): Promise<void> {
    // Refused rather than sent: an empty segment makes a different route, and an empty If-Match is a 428.
    for (const [field, value] of [
      ['project', params.projectSlug],
      ['briefId', params.briefId],
      ['campaignId', params.campaignId],
      ['etag', params.etag],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'Abandoning a campaign requires the project, the brief, the campaign and its etag.', {
          operation: 'campaign_abandon',
          service: 'campaign_service',
        });
      }
    }
    const path =
      `/projects/${encodePathSegment(params.projectSlug)}` +
      `/briefs/${encodePathSegment(params.briefId)}` +
      `/campaigns/${encodePathSegment(params.campaignId)}/abandon`;
    logger.debug(req, 'campaign_abandon', 'Abandoning an unresolved campaign', { brief_id: params.briefId, campaign_id: params.campaignId });
    // `query` is the FIFTH argument and `data` the SIXTH; the headers are the SEVENTH.
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_CAMPAIGN_SERVICE', path, 'POST', undefined, undefined, {
      'If-Match': params.etag,
      'X-Sync': 'true',
    });
  }

  /**
   * Google's Ad Strength for ONE Google Ads campaign on a brief (#7137, lfx-v2-campaign-service#768):
   * the rating of every live ad, or Performance Max asset group, with Google's own suggestions. Read
   * live on every call and never persisted. campaign-service answers 400 for any other platform, 409
   * for an unprovisioned campaign or one under another account, 404 with no connection, and 5xx for
   * a connection or platform failure. They are thrown, not mapped, so the error middleware relays
   * campaign-service's own status and sentence.
   */
  public async getCampaignAdStrength(req: Request, projectSlug: string, briefId: string, campaignId: string): Promise<CampaignServiceAdStrength> {
    // Refused rather than sent, as `getCampaignMetrics` refuses: an empty segment makes a different
    // route that 404s at the gateway.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'An ad strength read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_ad_strength_read',
          service: 'campaign_service',
        });
      }
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceAdStrength>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/ad-strength`,
      'GET'
    );
  }

  /**
   * One LinkedIn campaign's performance per creative over the trailing `days` (lfx-v2-campaign-service#917):
   * one live LinkedIn Ad Analytics read, never persisted. campaign-service answers 400 for any other
   * platform or a `days` outside 7..90, 409 for an unprovisioned campaign or one under another
   * account, 404 with no connection, and 5xx for a connection or platform failure. A campaign-service
   * that predates the route answers its router's plain 404; the controller tells that one apart.
   * They are thrown, not mapped, so the error middleware relays campaign-service's status and sentence.
   */
  public async getCampaignCreativePerformance(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    days?: number
  ): Promise<CampaignServiceCreativePerformance> {
    // Refused rather than sent, as `getCampaignAdStrength` refuses: an empty segment makes a different route.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'A creative performance read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_creative_performance_read',
          service: 'campaign_service',
        });
      }
    }
    // `days` goes in the proxy's query argument, as `getCampaignMetrics` sends `window`: the proxy refuses a path holding `?`.
    return this.microserviceProxy.proxyRequest<CampaignServiceCreativePerformance>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/creative-performance`,
      'GET',
      days === undefined ? undefined : { days }
    );
  }

  /**
   * One LinkedIn campaign's conversions per conversion rule over the trailing `days` (lfx-v2-campaign-service#938):
   * one live LinkedIn Ad Analytics read, never persisted. campaign-service answers 400 for any other
   * platform or a `days` outside 7..90, 409 for an unprovisioned campaign or one under another
   * account, 404 with no connection, and 5xx for a connection or platform failure. A campaign-service
   * that predates the route answers its router's plain 404; the controller tells that one apart.
   * They are thrown, not mapped, so the error middleware relays campaign-service's status and sentence.
   */
  public async getCampaignConversionPerformance(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    days?: number
  ): Promise<CampaignServiceConversionPerformance> {
    // Refused rather than sent, as `getCampaignAdStrength` refuses: an empty segment makes a different route.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'A conversion performance read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_conversion_performance_read',
          service: 'campaign_service',
        });
      }
    }
    // `days` goes in the proxy's query argument, as `getCampaignMetrics` sends `window`: the proxy refuses a path holding `?`.
    return this.microserviceProxy.proxyRequest<CampaignServiceConversionPerformance>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/conversion-performance`,
      'GET',
      days === undefined ? undefined : { days }
    );
  }

  /**
   * One Google Ads campaign's conversions per conversion action over the trailing `days`
   * (lfx-v2-campaign-service#952): live Google Ads reads, never persisted. campaign-service answers 400 for any other platform or a `days`
   * outside 7..90, 409 for an unprovisioned campaign or one under another customer, 404 with no connection or
   * when Google no longer holds the campaign, and 5xx for a connection or platform failure. A campaign-service
   * that predates the route answers its router's plain 404; the controller tells that one apart. They are
   * thrown, not mapped, so the error middleware relays campaign-service's status and sentence.
   */
  public async getCampaignConversionsByAction(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    days?: number
  ): Promise<CampaignServiceConversionsByAction> {
    // Refused rather than sent, as `getCampaignSearchTerms` refuses: an empty segment makes a different route.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'A conversions by action read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_conversions_by_action_read',
          service: 'campaign_service',
        });
      }
    }
    // `days` goes in the proxy's query argument: the proxy refuses a path holding `?`.
    return this.microserviceProxy.proxyRequest<CampaignServiceConversionsByAction>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/conversions-by-action`,
      'GET',
      days === undefined ? undefined : { days }
    );
  }

  /**
   * One Google Ads campaign's search terms over the trailing `days` (lfx-v2-campaign-service#935): one live
   * search_term_view read, never persisted. campaign-service answers 400 for any other platform or a `days`
   * outside 7..90, 409 for an unprovisioned campaign or one under another customer, 404 with no connection or
   * when Google no longer holds the campaign, and 5xx for a connection or platform failure. A campaign-service
   * that predates the route answers its router's plain 404; the controller tells that one apart. They are
   * thrown, not mapped, so the error middleware relays campaign-service's status and sentence.
   */
  public async getCampaignSearchTerms(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    days?: number
  ): Promise<CampaignServiceSearchTerms> {
    // Refused rather than sent, as `getCampaignCreativePerformance` refuses: an empty segment makes a different route.
    for (const [field, value] of [
      ['project', projectSlug],
      ['briefId', briefId],
      ['campaignId', campaignId],
    ] as const) {
      if (value === '') {
        throw ServiceValidationError.forField(field, 'A search terms read requires the project, the brief and the campaign it is scoped to.', {
          operation: 'campaign_search_terms_read',
          service: 'campaign_service',
        });
      }
    }
    // `days` goes in the proxy's query argument: the proxy refuses a path holding `?`.
    return this.microserviceProxy.proxyRequest<CampaignServiceSearchTerms>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/search-terms`,
      'GET',
      days === undefined ? undefined : { days }
    );
  }

  /**
   * Google Ads keyword performance for the project's OWN campaigns.
   *
   * ## This is narrower than the read it replaces
   *
   * The BFF's own query (`campaign-metrics.service.ts`) carries no campaign filter, so it
   * reports the entire shared Google Ads customer — every foundation's keywords. This one is
   * scoped upstream by `campaignScopePredicate`, so a project sees only its own. Fewer rows
   * here is the correct answer, not a partial one.
   *
   * ## The window is a QUERY parameter
   *
   * Fifth argument, which is `query`; the sixth is the body. A window passed in the body
   * position reaches the wire as no window at all — no type error, and campaign-service
   * silently applies its own default instead of the one the caller asked for.
   *
   * ## `truncated` is not decoration
   *
   * Upstream caps the row set and reports whether more exist. A caller that totals the rows
   * while ignoring the flag presents the top slice as the project's whole spend, so the flag
   * travels with the rows rather than being dropped in conversion.
   */
  public async getGoogleAdsKeywords(req: Request, projectSlug: string, window?: CampaignMetricsWindow): Promise<CampaignServiceKeywords> {
    if (projectSlug === '') {
      // Refused rather than sent, for the reason getBriefMetrics refuses: an empty segment
      // makes `/projects//google-ads/keywords`, a different route that 404s at the
      // gateway — and a gateway 404 is not campaign-service saying the project has no keywords.
      throw new Error('A keyword read requires the project it is scoped to.');
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceKeywords>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/keywords`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * Find LF HubSpot campaigns by name, to read back an existing campaign's utm token.
   *
   * THE ANSWER IS PORTAL-WIDE: HubSpot's campaign namespace is the whole portal, so this
   * returns every campaign in it regardless of which project scoped the request.
   *
   * `projectSlug` gates permission AND selects WHICH portal is visible — campaign-service
   * resolves the HubSpot credential from it, and connections are stored per project with their
   * own token and portal_id. Two projects therefore see the same campaigns only when they point
   * at the same portal, which is common under the LF umbrella but is not a guarantee. Calling
   * this LF-global would have a future caller ignore a real connection-selection boundary.
   *
   * An empty `campaigns` array is a 200, not a 404 — "nothing is named that" is the answer the
   * caller acts on by offering to create one, so callers must check the array rather than
   * relying on this to throw.
   */
  public async searchHubSpotCampaigns(req: Request, projectSlug: string, query: string): Promise<CampaignServiceHubSpotCampaigns> {
    if (projectSlug === '' || query === '') {
      throw new Error('A HubSpot campaign search requires both the project and a search term.');
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceHubSpotCampaigns>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-hubspot/campaigns`,
      'GET',
      { q: query }
    );
  }

  /**
   * The event's own HubSpot campaign search, and the campaigns a broad search finds that name the
   * event word by word (#6505). HubSpot needs every query word in the name, so "Kubecon Cloudnativecon
   * Europe" never returns `KubeCon-EU-2027`, the way LF names its campaigns.
   *
   * The two run together. The event search's answer is returned as it came and still decides what
   * was found, whether the search was complete and whether Create is offered; the related campaigns
   * are only extra choices (`withRelatedMatches`). The event search's failure is this call's, while a
   * failed broad search leaves no related campaigns.
   */
  public async searchHubSpotCampaignsForEvent(req: Request, projectSlug: string, eventName: string): Promise<CampaignServiceHubSpotEventSearch> {
    const term = hubspotEventSearchTerm(eventName);
    const broadSearch =
      term === null
        ? Promise.resolve(null)
        : this.searchHubSpotCampaigns(req, projectSlug, term).catch((error: unknown) => {
            logger.warning(req, 'hubspot_utm_lookup', 'Broad HubSpot campaign search failed; no related campaigns are offered', { err: error });
            return null;
          });
    const payload = await this.searchHubSpotCampaigns(req, projectSlug, eventName);
    const broad = await broadSearch;
    if (!Array.isArray(payload?.campaigns) || !Array.isArray(broad?.campaigns)) return { payload, related: [] };
    return { payload, related: relatedEventCampaigns(payload.campaigns, broad.campaigns, eventName) };
  }

  /**
   * Build ONE HubSpot workflow that sends an already-staged series.
   *
   * Upstream does every check that matters -- each brief staged, none on the paid surface, no
   * repeats, and the source workflow's step counts matching -- because only it can see the briefs
   * and the workflow. This proxies rather than re-deciding, so the two cannot drift into
   * disagreeing about what is buildable.
   *
   * The result is a NON-IDEMPOTENT create, so a 2xx carrying an unusable body is treated as a
   * failure rather than reported as a workflow: an operator told it worked, with no link to open,
   * would go looking in HubSpot for something that may not be there.
   */
  public async createSendWorkflow(req: Request, projectSlug: string, body: CampaignSendWorkflowRequest): Promise<CampaignSendWorkflowResult> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A send workflow requires the project.', {
        operation: 'send_workflow_create',
        service: 'campaign_service_client',
      });
    }
    const created = await this.microserviceProxy.proxyRequest<CampaignServiceSendWorkflowResult>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/send-workflows`,
      'POST',
      undefined,
      {
        // WRAPPED in `input`, which is how Goa publishes this request: the design declares one
        // `input` attribute carrying the whole shape, so a flat body is rejected with
        // `"input" is missing from body` before any handler runs.
        input: {
          // Omitted rather than sent empty when the caller named none: upstream reads ABSENCE as
          // "use the configured workflow", and an empty string is a value it would try to parse.
          ...(body.sourceWorkflowUrl && body.sourceWorkflowUrl.trim() !== '' ? { source_workflow_url: body.sourceWorkflowUrl.trim() } : {}),
          name: body.name,
          brief_ids: body.briefIds,
          ...(body.sendDates && body.sendDates.length > 0 ? { send_dates: body.sendDates } : {}),
        },
      }
    );
    // MAPPED from the wire, not cast to it. Upstream publishes snake_case (`flow_id`, `edit_url`),
    // and reading camelCase off that body found undefined on every field -- so a workflow that had
    // ALREADY been created in HubSpot was reported to the operator as a 500, with no link to the
    // thing that now existed. The proxy types a body without checking it, which is what let the
    // mismatch compile.
    //
    // VALIDATED too, for the reason createHubSpotCampaign below is: `edit_url` is what the
    // operator needs most, since the workflow is created DISABLED and does nothing until they open
    // it and turn it on, so a response without one is not a usable success.
    if (typeof created?.flow_id !== 'string' || created.flow_id.trim() === '' || typeof created?.edit_url !== 'string' || created.edit_url.trim() === '') {
      // 502: the upstream answered 2xx with a body this layer cannot use -- a gateway failure,
      // not the caller's mistake and not an unexplained 500.
      throw new MicroserviceError('The campaign service reported a workflow but returned no usable workflow link.', 502, 'BAD_GATEWAY', {
        operation: 'send_workflow_create',
        service: 'campaign_service_client',
      });
    }
    return {
      flowId: created.flow_id,
      name: created.name ?? '',
      editUrl: created.edit_url,
      sourceFlowId: created.source_flow_id ?? '',
      ...(created.source_flow_name ? { sourceFlowName: created.source_flow_name } : {}),
      isEnabled: created.is_enabled ?? false,
      sendEmailSteps: created.send_email_steps ?? 0,
      datedSteps: created.dated_steps ?? 0,
      enrollmentListIds: Array.isArray(created.enrollment_list_ids) ? created.enrollment_list_ids : [],
      suppressionListIds: Array.isArray(created.suppression_list_ids) ? created.suppression_list_ids : [],
    };
  }

  /**
   * Create a portal-wide HubSpot campaign, returning the token when the response carries one.
   *
   * Which portal is the project's connection's, not necessarily the LF's own — see
   * searchHubSpotCampaigns above.
   *
   * IT ALWAYS CREATES and performs no duplicate check — upstream documents why: a
   * search-then-create still races a concurrent caller and cannot prevent a duplicate, so the
   * check belongs with the operator who can read the candidate names. Search first, warn, then
   * create.
   *
   * The created campaign lands in a PORTAL-WIDE namespace: visible to everyone working in the
   * HubSpot portal this project's connection points at, whatever project scoped the request.
   * That is the boundary — not "every foundation", which overstates it, and not "this project",
   * which understates it. Two projects connected to the same portal share the namespace; two
   * connected to different portals do not.
   *
   * The name is the SIXTH argument (body), not the fifth (query): a POST payload in the query
   * position sends no body at all, and upstream would reject it as a request naming no campaign.
   */
  public async createHubSpotCampaign(req: Request, projectSlug: string, name: string): Promise<CampaignServiceHubSpotCampaign> {
    if (projectSlug === '' || name === '') {
      throw new Error('A HubSpot campaign creation requires both the project and a campaign name.');
    }
    const created = await this.microserviceProxy.proxyRequest<CampaignServiceHubSpotCampaign>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-hubspot/campaigns`,
      'POST',
      undefined,
      { name }
    );
    // VALIDATED, not merely cast. proxyRequest types the body it returns but does not check it,
    // and this is a non-idempotent create: `toUtmCreateResult` hard-codes `created: true`, so a
    // 2xx carrying `{}` -- a rewritten gateway body, a contract drift -- would report a campaign
    // that may not exist, with an undefined name, and the UI would then block Create for it. The
    // operator is told it worked and left unable to try again.
    //
    // `id` and `name` are both required by the contract (`CampaignServiceHubSpotCampaign`). Failing
    // here surfaces as a create error, which is recoverable, rather than a fabricated success.
    // TRIMMED, and `name` length-checked too. `created.id === ''` let a whitespace-only id
    // through, and `name` was only type-checked -- so a malformed 2xx became `created: true`,
    // permanently suppressing another create while showing a blank campaign name. Upstream's
    // contract is non-whitespace for both (Copilot).
    if (typeof created?.id !== 'string' || created.id.trim() === '' || typeof created?.name !== 'string' || created.name.trim() === '') {
      throw new Error('The campaign service reported a create but returned no usable campaign.');
    }
    return created;
  }

  /**
   * Resolve one Google Ads campaign id to campaign-service's own campaign and brief.
   *
   * A keyword row carries GOOGLE's numeric campaign id; the keyword-actions route is keyed by
   * campaign-service's campaign UUID under its brief. This is the only bridge between them.
   *
   * An unowned id comes back as a 200 with an empty `matches`, NOT a 404 — so callers must check
   * `match_count` rather than relying on this to throw. That is deliberate upstream: "not your
   * campaign" is an answer to act on, while a 404 would mean the request itself was wrong.
   */
  public async resolveGoogleAdsCampaign(
    req: Request,
    projectSlug: string,
    platformCampaignID: string,
    // Same caller-supplied budget as `applyKeywordActions`. A fan-out that bounds only the
    // mutation still lets THIS call overrun the request window one step earlier.
    timeoutMs?: number
  ): Promise<CampaignServiceCampaignResolution> {
    return this.resolveCampaignRef(req, 'google-ads', projectSlug, platformCampaignID, timeoutMs);
  }

  /**
   * Resolve one Microsoft Advertising campaign id to campaign-service's own campaign and brief.
   *
   * The Microsoft twin of `resolveGoogleAdsCampaign` (`resolve-microsoft-ads-campaign`): a Microsoft
   * keyword row carries Microsoft's numeric CampaignId, and the keyword-actions route is keyed by
   * campaign-service's UUID under its brief. Same contract — an unowned id is a 200 with an empty
   * `matches` — with one difference the caller must handle: MORE THAN ONE match is reachable here,
   * because Microsoft ids are per ad account and no upstream index makes them single.
   */
  public async resolveMicrosoftAdsCampaign(
    req: Request,
    projectSlug: string,
    platformCampaignID: string,
    timeoutMs?: number
  ): Promise<CampaignServiceCampaignResolution> {
    return this.resolveCampaignRef(req, 'microsoft-ads', projectSlug, platformCampaignID, timeoutMs);
  }

  /**
   * Apply keyword actions to ONE campaign, atomically.
   *
   * The batch either applies in full or not at all — upstream sends it as a single mutate with
   * partial failure disabled — so a rejected action rolls back the rest. That is why the caller
   * groups by campaign rather than sending one flat list: each campaign is its own atomic unit
   * and its own permission-evaluated target.
   *
   * The actions are the SIXTH argument, which is the body. The fifth is the query, and a POST
   * payload passed there would go out as a query string with no body at all — the mirror of the
   * trap the read methods above document.
   */
  public async applyKeywordActions(
    req: Request,
    projectSlug: string,
    briefId: string,
    campaignId: string,
    actions: CampaignServiceKeywordActionInput[],
    // Caller-supplied budget, so a fan-out can BOUND this call rather than only checking a
    // clock before starting it. Omitted falls back to the client's 30s default.
    timeoutMs?: number
  ): Promise<CampaignServiceKeywordActions> {
    if (projectSlug === '' || briefId === '' || campaignId === '') {
      throw new Error('A keyword action requires the project, brief and campaign it applies to.');
    }
    if (actions.length === 0) {
      // Refused rather than sent: upstream declares MinLength(1), so an empty batch is a 400
      // round-trip, and answering it as a success would tell a caller their keywords were paused
      // when no request was ever made.
      throw new Error('A keyword action request must carry at least one action.');
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceKeywordActions>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/briefs/${encodePathSegment(briefId)}/campaigns/${encodePathSegment(campaignId)}/keyword-actions`,
      'POST',
      undefined,
      { actions },
      undefined,
      timeoutMs === undefined ? undefined : { timeoutMs }
    );
  }

  /**
   * Google Ads age/gender/device breakdowns for the project's OWN campaigns.
   *
   * Same scoping and same query-parameter placement as `getGoogleAdsKeywords` above, and the
   * same narrowing against the legacy account-wide read.
   *
   * The three breakdowns arrive as ONE flat array discriminated by `dimension`, not as three
   * arrays. They are also not independently failable: upstream fails the whole request if any
   * one breakdown fails, rather than returning the two that loaded — a partial demographic
   * picture presented as a whole one is how a campaign gets re-targeted on half the data.
   */
  public async getGoogleAdsAudience(req: Request, projectSlug: string, window?: CampaignMetricsWindow): Promise<CampaignServiceAudience> {
    if (projectSlug === '') {
      throw new Error('An audience read requires the project it is scoped to.');
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceAudience>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/audience`,
      'GET',
      window ? { window } : undefined
    );
  }

  /**
   * The Google Ads account monitor (`monitor-google-ads-account`). Upstream returns only the campaigns
   * campaign-service recorded for the project, and refuses with a 409 `campaign_account_mismatch` when
   * one of them was created under a different customer than the one read.
   *
   * `accountId` UNDEFINED omits `account_id` (#5622, campaign-service #592): upstream then reads the
   * customer the project's campaigns were created under, through the project's own row when it is
   * configured for that customer and otherwise the LF system account, and returns it as `account_id`
   * (empty, with no campaigns, when the project has none). campaign-service before 1.0.36 requires
   * `account_id` and answers its omission with a 400 `missing_field`.
   *
   * `days` is sent as given: upstream REJECTS a value outside 7–90 rather than clamping, so the
   * caller clamps (the controller does).
   */
  public async getGoogleAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string | undefined,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'google-ads', projectSlug, accountId, days, scope);
  }

  /**
   * The Meta Ads account monitor (`monitor-meta-ads-account`).
   *
   * PROJECT-scoped: only the campaigns campaign-service recorded for the project come back, and a
   * project with none gets an empty monitor. `accountId` is required upstream (an omitted one is
   * refused here, before any request). It is read with the project's own connection when that is
   * configured for it, and otherwise with the LF system credential, which reads only the account it
   * is configured for (linuxfoundation/lfx-v2-campaign-service#616, from 1.0.37); any other account,
   * for a project with no usable connection of its own, is a 404.
   *
   * `days` is sent as given: upstream REJECTS a value outside 7–90 rather than clamping, so the
   * caller clamps (the controller does).
   */
  public async getMetaAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string | undefined,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'meta-ads', projectSlug, accountId, days, scope);
  }

  /**
   * The LinkedIn Ads account monitor (`monitor-linkedin-ads-account`). Its `pacing_pct` is
   * deliberately unrounded upstream.
   *
   * PROJECT-scoped like Meta's. `accountId` is optional from campaign-service 1.0.37
   * (linuxfoundation/lfx-v2-campaign-service#628, #5889): omitted, campaign-service reads the account
   * the project's campaigns were created under, through the LF system credential when the project has
   * no usable connection of its own, and names it as `account_id` (empty, with no campaigns, when the
   * project has none recorded). An older campaign-service answers the omission with a 400 `missing_field`.
   */
  public async getLinkedInAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string | undefined,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'linkedin-ads', projectSlug, accountId, days, scope);
  }

  /** The Reddit Ads account monitor (`monitor-reddit-ads-account`). Same scoping and account rules as `getMetaAdsAccountMonitor`. */
  public async getRedditAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string | undefined,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'reddit-ads', projectSlug, accountId, days, scope);
  }

  /**
   * The Microsoft Advertising account monitor (`monitor-microsoft-ads-account`).
   *
   * REPORT-backed: the campaign list is live but the metrics come from the last finished
   * asynchronous report, so the first read for an account and window returns every campaign
   * `fetch_failed` with `metrics_pending: true`. Upstream answers 400 while its Microsoft metrics
   * are disabled.
   */
  public async getMicrosoftAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'microsoft-ads', projectSlug, accountId, days, scope);
  }

  /**
   * The X Ads account monitor (`monitor-twitter-ads-account`). Report-backed like Microsoft's, and
   * the one monitor with a 409: more than 200 campaigns active in the window, or an account timezone
   * off the whole UTC hour (`reason` says which).
   */
  public async getTwitterAdsAccountMonitor(
    req: Request,
    projectSlug: string,
    accountId: string,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    return this.getAccountMonitor(req, 'twitter-ads', projectSlug, accountId, days, scope);
  }

  /**
   * The HubSpot email monitor (`monitor-hubspot-account`).
   *
   * PROJECT-scoped, so there is no account id: the scope is the marketing emails campaign-service
   * recorded for the project. A project with none gets an empty 200 without HubSpot being called.
   */
  public async getHubSpotAccountMonitor(req: Request, projectSlug: string, days: number): Promise<CampaignServiceHubSpotEmailMonitor> {
    if (projectSlug === '') {
      // Refused rather than sent: `/projects//…` is a different route that 404s at the gateway,
      // which a caller would read as "no HubSpot connection".
      throw ServiceValidationError.forField('project', 'An account monitor read requires the project it is scoped to.', {
        operation: 'get_hubspot_account_monitor',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceHubSpotEmailMonitor>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-hubspot/account-monitor`,
      'GET',
      { days }
    );
  }

  /**
   * The project's OWN connection for one ad provider (`get-<provider>` on campaign-service), read so
   * the Monitor tab can offer the account it is bound to — the only account the account monitor
   * will read for this project. Credentials are redacted upstream.
   *
   * campaign-service answers its typed 404 when the project has no connection of this provider;
   * that is left to the caller to classify (see `isCampaignServiceNotFound`), because a gateway 404
   * is not the same statement.
   */
  public async getConnection(req: Request, projectSlug: string, provider: CampaignServiceMonitorProvider): Promise<CampaignServiceConnection> {
    if (projectSlug === '') {
      // `/projects//connection-…` 404s at the gateway, which a caller would read as "no connection".
      throw ServiceValidationError.forField('project', 'A connection read requires the project it belongs to.', {
        operation: `get_${provider.replace('-', '_')}_connection`,
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceConnection>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-${provider}`,
      'GET'
    );
  }

  /**
   * The Google Ads accounts the project's connection credential can reach (`list-google-ads-accounts`
   * on campaign-service): account discovery, the step between a credentials-first create and the PUT
   * that binds an account. A project with no connection of its own is answered from the LF system
   * credential upstream, so the list can be the LF's own accounts.
   *
   * Upstream failures are left to the caller: campaign-service's discovery messages are fixed
   * sentences (a 404 for no connection, a 503 for a platform failure) that never echo platform text.
   */
  public async listGoogleAdsAccounts(req: Request, projectSlug: string): Promise<CampaignServiceAccessibleAccounts> {
    if (projectSlug === '') {
      // `/projects//connection-…` 404s at the gateway, which a caller would read as "no connection".
      throw ServiceValidationError.forField('project', 'An account discovery read requires the project it belongs to.', {
        operation: 'list_google_ads_accounts',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceAccessibleAccounts>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-google-ads/accounts`,
      'GET'
    );
  }

  /**
   * The enabled conversion actions on the Google Ads account a create for this project uses
   * (`list-google-ads-conversion-actions`), for the Implement tab's picker (#4991). Upstream answers
   * only a caller holding `global_marketing_ops` on the path project (lfx-v2-campaign-service#486); a
   * 503 there includes an account holding more than 500 enabled actions.
   * Failures are left to the caller, which falls back to the free-text box.
   */
  public async listGoogleAdsConversionActions(req: Request, projectSlug: string): Promise<CampaignServiceGoogleAdsConversionActions> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A conversion action read requires the project it belongs to.', {
        operation: 'list_google_ads_conversion_actions',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleAdsConversionActions>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/conversion-actions`,
      'GET'
    );
  }

  /**
   * The LinkedIn ad account a create for this project uses, and the accounts `linkedInConfig.adAccountId`
   * may name (`get-linkedin-ads-create-account`, linuxfoundation/lfx-v2-campaign-service#581). A database
   * read on campaign-service: nothing is sent to LinkedIn. Answered on `campaign_manager`. Failures are left
   * to the caller.
   */
  public async getLinkedInAdsCreateAccount(req: Request, projectSlug: string): Promise<CampaignServiceLinkedInAdsCreateAccount> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A LinkedIn ad account read requires the project it belongs to.', {
        operation: 'get_linkedin_ads_create_account',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceLinkedInAdsCreateAccount>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/linkedin-ads/create-account`,
      'GET'
    );
  }

  /**
   * The user lists on the Google Ads account a create for this project uses (`list-google-ads-user-lists`,
   * linuxfoundation/lfx-v2-campaign-service#508), for the Implement tab's audience segment picker (#5244).
   * Upstream answers it on `global_marketing_ops` of the path project, the relation the BFF checks first;
   * it returns up to 500 lists sorted by name, with `truncated` set when the account holds more.
   * Failures are left to the caller, which falls back to the typed box.
   */
  public async listGoogleAdsUserLists(req: Request, projectSlug: string): Promise<CampaignServiceGoogleAdsUserLists> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A user list read requires the project it belongs to.', {
        operation: 'list_google_ads_user_lists',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleAdsUserLists>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/user-lists`,
      'GET'
    );
  }

  /**
   * The ENABLED shared negative keyword lists on the Google Ads account a create for this project uses
   * (`list-google-ads-shared-negative-keyword-lists`, linuxfoundation/lfx-v2-campaign-service#715), for the Implement
   * tab's Search picker (#6837). Upstream answers it on `global_marketing_ops` of the path project, the relation the BFF
   * checks first; at most 500 sorted by name, `truncated` when the account holds more. Failures are left to the caller,
   * which then shows no picker.
   */
  public async listGoogleAdsSharedNegativeKeywordLists(req: Request, projectSlug: string): Promise<CampaignServiceGoogleAdsSharedNegativeKeywordLists> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A shared negative keyword list read requires the project it belongs to.', {
        operation: 'list_google_ads_shared_negative_keyword_lists',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleAdsSharedNegativeKeywordLists>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/shared-negative-keyword-lists`,
      'GET'
    );
  }

  /**
   * The custom audiences (lookalikes included) of the Meta ad account a create for this project uses
   * (`list-meta-custom-audiences`, linuxfoundation/lfx-v2-campaign-service#550), for the Implement tab's
   * Meta audience picker (#5905). `q`, when given, keeps names containing it, ignoring case. Upstream answers
   * it on `global_marketing_ops` of the path project, the relation the BFF checks first; at most 500 sorted by
   * name, with `truncated`. Failures are left to the caller, which falls back to typed ids.
   */
  public async listMetaCustomAudiences(req: Request, projectSlug: string, q?: string): Promise<CampaignServiceMetaCustomAudiences> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A custom audience read requires the project it belongs to.', {
        operation: 'list_meta_custom_audiences',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaCustomAudiences>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/custom-audiences`,
      'GET',
      q === undefined ? undefined : { q }
    );
  }

  /**
   * The custom audiences on the Reddit ad account a create for this project uses (`list-reddit-ads-custom-audiences`,
   * linuxfoundation/lfx-v2-campaign-service#549), for the Implement tab's Reddit audience picker (#6108 row 1). Upstream
   * answers it on `global_marketing_ops` of the path project, the relation the BFF checks first, and takes no search:
   * every audience, sorted by name, with `truncated` when Reddit had more pages. Failures are left to the caller.
   */
  public async listRedditCustomAudiences(req: Request, projectSlug: string): Promise<CampaignServiceRedditCustomAudiences> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A custom audience read requires the project it belongs to.', {
        operation: 'list_reddit_custom_audiences',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceRedditCustomAudiences>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/reddit-ads/custom-audiences`,
      'GET'
    );
  }

  /**
   * Create a Reddit retargeting audience on the ad account a create for this project uses
   * (`create-reddit-ads-retargeting-audience`, linuxfoundation/lfx-v2-campaign-service#951), for the custom-audience
   * picker's "Create audience" (#7567). Upstream answers it on `global_marketing_ops` of the path project, the relation the
   * BFF checks first. Sent once and never retried: campaign-service's 503 says the audience may exist, and every failure
   * is left to the caller as it came.
   */
  public async createRedditRetargetingAudience(
    req: Request,
    projectSlug: string,
    payload: CampaignServiceRedditRetargetingAudienceCreate
  ): Promise<CampaignServiceRedditRetargetingAudience> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A Reddit audience create requires the project it belongs to.', {
        operation: 'create_reddit_retargeting_audience',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceRedditRetargetingAudience>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/reddit-ads/retargeting-audiences`,
      'POST',
      undefined,
      payload
    );
  }

  /**
   * The conversion pixels on the Reddit ad account a create for this project uses (`list-reddit-ads-pixels`,
   * linuxfoundation/lfx-v2-campaign-service#549), for the `conversionPixelId` picker (#6108 row 5). Upstream answers it on
   * `global_marketing_ops` of the path project, the relation the BFF checks first: every pixel, with `truncated` when
   * Reddit had more pages. Failures are left to the caller.
   */
  public async listRedditPixels(req: Request, projectSlug: string): Promise<CampaignServiceRedditPixels> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A pixel read requires the project it belongs to.', {
        operation: 'list_reddit_pixels',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceRedditPixels>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/reddit-ads/pixels`,
      'GET'
    );
  }

  /**
   * The Instant Forms of the Facebook Page a Meta create for this project uses (`list-meta-lead-forms`,
   * linuxfoundation/lfx-v2-campaign-service#550), for the Implement tab's lead form picker (#5940). Every
   * status is listed, sorted by name. Upstream answers it on `global_marketing_ops` of the path project, the
   * relation the BFF checks first. Failures are left to the caller.
   */
  public async listMetaLeadForms(req: Request, projectSlug: string): Promise<CampaignServiceMetaLeadForms> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A lead form read requires the project it belongs to.', {
        operation: 'list_meta_lead_forms',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaLeadForms>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/lead-forms`,
      'GET'
    );
  }

  /**
   * The pixels of the Meta ad account a create for this project uses (`list-meta-pixels`, lfx-v2-campaign-service#846), for
   * the Implement tab's pixel picker (#7418). Upstream answers it on `global_marketing_ops` of the path project, the
   * relation the BFF checks first. Failures are left to the caller.
   */
  public async listMetaPixels(req: Request, projectSlug: string): Promise<CampaignServiceMetaPixels> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A pixel read requires the project it belongs to.', {
        operation: 'list_meta_pixels',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaPixels>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/pixels`,
      'GET'
    );
  }

  /**
   * The Instagram accounts of the Meta ad account a create for this project uses (`list-meta-instagram-accounts`,
   * lfx-v2-campaign-service#1130), for the Implement tab's picker (#8104). Upstream answers it on `global_marketing_ops` of
   * the path project, the relation the BFF checks first. Failures are left to the caller.
   */
  public async listMetaInstagramAccounts(req: Request, projectSlug: string): Promise<CampaignServiceMetaInstagramAccounts> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An Instagram account read requires the project it belongs to.', {
        operation: 'list_meta_instagram_accounts',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaInstagramAccounts>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/instagram-accounts`,
      'GET'
    );
  }

  /**
   * Meta's estimate of the audience a create with this `metaConfig` would target (`estimate-meta-ads-audience`,
   * lfx-v2-campaign-service#1128; #8105). A POST that reads only. Upstream checks the config as a create's, and the
   * shared-account inputs on `global_marketing_ops`, as the BFF does first. Failures are left to the caller.
   */
  public async estimateMetaAudience(req: Request, projectSlug: string, metaConfig: Record<string, unknown>): Promise<CampaignServiceMetaAudienceEstimate> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An audience estimate requires the project it is for.', {
        operation: 'estimate_meta_audience',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaAudienceEstimate>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/audience-estimate`,
      'POST',
      undefined,
      { metaConfig }
    );
  }

  /**
   * The spending limit of the Meta ad account a create for this project uses (`get-meta-account-spending-limit`,
   * lfx-v2-campaign-service#1036), for Monitor's Meta panel (#7967). Upstream answers it on `global_marketing_ops` of the
   * path project, the relation the BFF checks first. Failures are left to the caller.
   */
  public async getMetaSpendingLimit(req: Request, projectSlug: string): Promise<CampaignServiceMetaSpendingLimit> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A spending limit read requires the project it belongs to.', {
        operation: 'get_meta_spending_limit',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaSpendingLimit>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/spending-limit`,
      'GET'
    );
  }

  /**
   * The Publisher Block Lists of the Meta ad account a create for this project uses (`list-meta-publisher-block-lists`,
   * lfx-v2-campaign-service#848), for the brand-safety picker (#7418). Upstream answers it on `global_marketing_ops` of
   * the path project, and with a 400 while `META_BRAND_SAFETY_ENABLED` is off. Failures are left to the caller.
   */
  public async listMetaPublisherBlockLists(req: Request, projectSlug: string): Promise<CampaignServiceMetaPublisherBlockLists> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A block list read requires the project it belongs to.', {
        operation: 'list_meta_publisher_block_lists',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaPublisherBlockLists>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/publisher-block-lists`,
      'GET'
    );
  }

  /**
   * The custom conversions of the Meta ad account a create for this project uses (`list-meta-custom-conversions`,
   * lfx-v2-campaign-service#1138), archived and unavailable ones included. Upstream answers it on `global_marketing_ops` of
   * the path project. More than 500 is a 503 that does not clear on retry. Failures are left to the caller.
   */
  public async listMetaCustomConversions(req: Request, projectSlug: string): Promise<CampaignServiceMetaCustomConversions> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A custom conversion read requires the project it belongs to.', {
        operation: 'list_meta_custom_conversions',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaCustomConversions>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/custom-conversions`,
      'GET'
    );
  }

  /**
   * LinkedIn targeting entities matching `query` for one facet (`search-linkedin-ads-targeting-entities`, #585, #643):
   * the Implement tab's location search uses `facet=locations` (#5545), and its targeting editor the other searchable
   * facets (`LINKEDIN_TARGETING_SEARCH_FACETS`, #5764 rows 8–11). Unflagged upstream; answered on
   * `campaign_manager` of the path project, with the project's LinkedIn connection or LF's system credential. At most
   * 100 entities, cached upstream for 6 hours per facet and query. A LinkedIn throttle answers 503 and is not retried.
   * Failures are left to the caller.
   */
  public async searchLinkedInTargetingEntities(
    req: Request,
    projectSlug: string,
    facet: 'locations' | LinkedInTargetingSearchFacet,
    query: string
  ): Promise<CampaignServiceLinkedInTargetingEntities> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A targeting search requires the project it is made for.', {
        operation: 'search_linkedin_targeting_entities',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceLinkedInTargetingEntities>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/linkedin-ads/targeting-entities`,
      'GET',
      { facet, query }
    );
  }

  /**
   * The ad segments on the LinkedIn ad account a create for this project uses (`list-linkedin-ads-audiences`, #585), for
   * the Implement tab's targeting editor (#5764 rows 8–11). Answered upstream only on `global_marketing_ops` of the
   * path project; EXPIRED and FAILED segments are left out, and the rest come sorted by name. `accountId`, when given,
   * names the ad account (sent as `account_id`; campaign-service refuses one the project cannot create in), and omitted
   * it is the project's default account. Failures are left to the caller.
   */
  public async listLinkedInAudiences(req: Request, projectSlug: string, accountId?: string): Promise<CampaignServiceLinkedInAudiences> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An audience read requires the project it is made for.', {
        operation: 'list_linkedin_audiences',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceLinkedInAudiences>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/linkedin-ads/audiences`,
      'GET',
      accountId === undefined ? undefined : { account_id: accountId }
    );
  }

  /**
   * The conversion rules on the LinkedIn ad account a create for this project uses (`list-linkedin-ads-conversions`,
   * #552), for the Implement tab's conversion picker (#5764 row 4). Answered upstream only on `global_marketing_ops` of
   * the path project; disabled rules are listed with `enabled: false`, all sorted by name. `accountId`, when given, names
   * the ad account (sent as `account_id`), and omitted it is the project's default account. Failures are left to the
   * caller.
   */
  public async listLinkedInConversions(req: Request, projectSlug: string, accountId?: string): Promise<CampaignServiceLinkedInConversions> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A conversion rule read requires the project it is made for.', {
        operation: 'list_linkedin_conversions',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceLinkedInConversions>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/linkedin-ads/conversions`,
      'GET',
      accountId === undefined ? undefined : { account_id: accountId }
    );
  }

  /**
   * The Lead Gen Forms on the LinkedIn ad account a create for this project uses (`list-linkedin-ads-lead-forms`, #664),
   * for the Implement tab's form picker. Answered upstream only on `global_marketing_ops` of the path project; archived
   * forms are left out, the rest sorted by name. `accountId`, when given, names the ad account (sent as `account_id`), and
   * omitted it is the project's default account. Failures are left to the caller.
   */
  public async listLinkedInLeadForms(req: Request, projectSlug: string, accountId?: string): Promise<CampaignServiceLinkedInLeadForms> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A lead form read requires the project it is made for.', {
        operation: 'list_linkedin_lead_forms',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceLinkedInLeadForms>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/linkedin-ads/lead-forms`,
      'GET',
      accountId === undefined ? undefined : { account_id: accountId }
    );
  }

  /**
   * One page of Meta's targeting taxonomy for the Implement tab's detailed-targeting picker (#5904 row 4):
   * `search-meta-targeting-options` (linuxfoundation/lfx-v2-campaign-service#612), at most 50 options, cached
   * upstream for an hour per query. Upstream answers it on `campaign_manager` of the path project, with the same
   * credentials a create uses. A Meta throttle answers 503 and is not retried. Failures are left to the caller.
   */
  public async searchMetaTargetingOptions(
    req: Request,
    projectSlug: string,
    type: MetaTargetingSearchType,
    query: string
  ): Promise<CampaignServiceMetaTargetingSearch> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A targeting search requires the project it is made for.', {
        operation: 'search_meta_targeting_options',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceMetaTargetingSearch>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/meta-ads/targeting-search`,
      'GET',
      { type, query }
    );
  }

  /**
   * Reddit's targeting taxonomy for the Implement tab's Reddit pickers (D24): `search-reddit-ads-targeting`
   * (linuxfoundation/lfx-v2-campaign-service#875). `location` searches regions, cities and DMAs in `country`; `interest`
   * searches interests (cached upstream for 10 minutes). Upstream answers it on `campaign_manager` of the path project,
   * with the same credentials a create uses, and never logs the query. Failures are left to the caller.
   */
  public async searchRedditTargeting(
    req: Request,
    projectSlug: string,
    type: RedditTargetingSearchType,
    query: string,
    country?: string
  ): Promise<CampaignServiceRedditTargetingSearch> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'A targeting search requires the project it is made for.', {
        operation: 'search_reddit_targeting',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceRedditTargetingSearch>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/reddit-ads/targeting-search`,
      'GET',
      country === undefined ? { type, query, limit: REDDIT_TARGETING_SEARCH_LIMIT } : { type, query, country, limit: REDDIT_TARGETING_SEARCH_LIMIT }
    );
  }

  /**
   * One kind of audience resource on the account a create for this project uses (`list-google-ads-audiences`,
   * linuxfoundation/lfx-v2-campaign-service#504, #517): Audiences (`type=audience`) for the Implement tab's
   * Demand Gen audience and Performance Max audience signal pickers (#5244, #5262), or custom audiences,
   * custom affinity segments or user interests for its Display audience pickers (#5262). `q`, when given,
   * keeps entries whose name contains it, ignoring case. Upstream answers it on `global_marketing_ops` of the
   * path project, the relation the BFF checks first; it returns up to 500 usable entries sorted by name, with
   * `truncated` set when more matched. Failures are left to the caller.
   */
  public async listGoogleAdsAudiences(
    req: Request,
    projectSlug: string,
    type: GoogleAdsAudienceReadType = 'audience',
    q?: string
  ): Promise<CampaignServiceGoogleAdsAudiences> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An Audience read requires the project it belongs to.', {
        operation: 'list_google_ads_audiences',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleAdsAudiences>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/audiences`,
      'GET',
      q === undefined ? { type } : { type, q }
    );
  }

  /**
   * The X Ads accounts the project's connection credential can reach (`list-twitter-ads-accounts`,
   * LFXV2-3319) — `listGoogleAdsAccounts`'s X sibling, on the same resolution: a project with no X
   * connection of its own is answered from the LF system credential upstream (`creds.resolve`), so
   * the list can be the LF's own accounts. Upstream failures are left to the caller.
   */
  public async listTwitterAdsAccounts(req: Request, projectSlug: string): Promise<CampaignServiceAccessibleAccounts> {
    if (projectSlug === '') {
      throw ServiceValidationError.forField('project', 'An account discovery read requires the project it belongs to.', {
        operation: 'list_twitter_ads_accounts',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceAccessibleAccounts>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-twitter-ads/accounts`,
      'GET'
    );
  }

  /**
   * Search Google's geo target table (`suggest-google-ads-geo-targets` on campaign-service,
   * linuxfoundation/lfx-v2-campaign-service#411) for the Implement tab's location picker.
   *
   * Public data, not account data, so upstream answers it from the LF system credential when the
   * project has no Google Ads connection of its own — the same fallback account discovery uses. The
   * parameters arrive validated by the controller; `target_types` repeats on the query string, which
   * is how Goa decodes an array parameter, and an absent `limit` is omitted so upstream's default of
   * 20 applies (its generated client must not send `limit=0`).
   */
  public async suggestGoogleAdsGeoTargets(
    req: Request,
    projectSlug: string,
    params: { q: string; country_code?: string; target_types?: string[]; limit?: number }
  ): Promise<CampaignServiceGoogleAdsGeoTargetSuggestions> {
    if (projectSlug === '') {
      // `/projects//google-ads/…` 404s at the gateway, which a caller would read as "not found".
      throw ServiceValidationError.forField('project', 'A geo target search requires the project it is made for.', {
        operation: 'suggest_google_ads_geo_targets',
        service: 'campaign_service_client',
      });
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceGoogleAdsGeoTargetSuggestions>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/google-ads/geo-targets`,
      'GET',
      {
        q: params.q,
        ...(params.country_code ? { country_code: params.country_code } : {}),
        ...(params.target_types && params.target_types.length > 0 ? { target_types: params.target_types } : {}),
        ...(params.limit !== undefined ? { limit: params.limit } : {}),
      }
    );
  }

  /**
   * The shared account-monitor GET. The provider segment comes from the calling method, never the request.
   * `scope: 'account'` asks for every campaign on the account (linuxfoundation/lfx-v2-campaign-service#672; any
   * campaign manager since #749); absent, the read is project-scoped as before. Microsoft's monitor declares `scope`
   * only from campaign-service#755; before that it ignores it and reads account-wide as it always has.
   */
  private async getAccountMonitor(
    req: Request,
    provider: CampaignServiceMonitorProvider,
    projectSlug: string,
    accountId: string | undefined,
    days: number,
    scope?: CampaignServiceMonitorScope
  ): Promise<CampaignServiceAccountMonitor> {
    // Only Google Ads (#5622) and LinkedIn (#5889) may omit the account; every other monitor reads a named account.
    if (projectSlug === '' || accountId === '' || (accountId === undefined && provider !== 'google-ads' && provider !== 'linkedin-ads')) {
      throw ServiceValidationError.forField(
        projectSlug === '' ? 'project' : 'accountKey',
        'An account monitor read requires both the project and the account it reads.',
        { operation: `get_${provider.replace('-', '_')}_account_monitor`, service: 'campaign_service_client' }
      );
    }
    // Query parameters in the FIFTH argument; the sixth is a body, which a GET discards.
    return this.microserviceProxy.proxyRequest<CampaignServiceAccountMonitor>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/connection-${provider}/account-monitor`,
      'GET',
      {
        ...(accountId === undefined ? { days } : { account_id: accountId, days }),
        ...(scope === undefined ? {} : { scope }),
      }
    );
  }

  /** The shared campaign-ref GET. The platform segment comes from the calling method, never the request. */
  private async resolveCampaignRef(
    req: Request,
    platform: KeywordActionPlatform,
    projectSlug: string,
    platformCampaignID: string,
    timeoutMs?: number
  ): Promise<CampaignServiceCampaignResolution> {
    if (projectSlug === '' || platformCampaignID === '') {
      throw new Error('A campaign reference lookup requires both the project and the platform campaign id.');
    }
    return this.microserviceProxy.proxyRequest<CampaignServiceCampaignResolution>(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      `/projects/${encodePathSegment(projectSlug)}/${platform}/campaign-ref`,
      'GET',
      { platform_campaign_id: platformCampaignID },
      undefined,
      undefined,
      timeoutMs === undefined ? undefined : { timeoutMs }
    );
  }

  /**
   * Whether a `list-audiences` row carries every field the wire contract REQUIRES, with the right
   * type. Anything less is unreadable, not "a row with blanks": the restore keys on `platform` and
   * `brief_id`, so a partial row read as a verified absence and re-opened a non-idempotent compose.
   * `status` only has to be a non-empty string -- an unrecognised value is mapped to `failed` below.
   */
  private isReadableAudienceRow(row: CampaignServiceAudienceList | null | undefined): boolean {
    if (!row || typeof row !== 'object') {
      return false;
    }
    const requiredStrings = [row.id, row.project_id, row.brief_id, row.platform, row.status];
    return requiredStrings.every((value) => typeof value === 'string' && value !== '') && typeof row.version === 'number' && Number.isFinite(row.version);
  }

  /**
   * Map one upstream audience row onto the shared shape.
   *
   * `etag` is NOT set here: `listAudiences` has none to take, and a mapper that guessed one would
   * hand the caller a token that means nothing upstream.
   */
  private toCampaignAudience(row: CampaignServiceAudienceList): CampaignAudience {
    return {
      id: row.id,
      projectId: row.project_id,
      briefId: row.brief_id,
      platform: row.platform,
      platformMasterListId: row.platform_master_list_id,
      ...(row.include_list_ids?.length ? { includeListIds: row.include_list_ids } : {}),
      suppressionListIds: row.suppression_list_ids,
      inclusionSummary: row.inclusion_summary,
      status: toAudienceStatus(row.status),
      version: row.version,
    };
  }

  /**
   * After an ambiguous create failure, find out whether the POST actually committed.
   *
   * Returns the row when it is provably THIS request's, and `null` when the create did not happen
   * or the row cannot be claimed — in which case the caller rethrows the original error, which is
   * the honest outcome for a save whose fate is unknown.
   *
   * Two conditions have to hold before adopting a row, and both matter:
   *
   * - `version === 1`. A higher version means the row has been written more than once, so it is
   *   not the untouched product of this POST, and adopting it would hand this session ownership
   *   of edits it never made.
   * - the stored payload matches what this request sent. Without it, a row another writer created
   *   in the same window would be adopted, and the next save would replace THEIR brief under this
   *   caller's id — the precise overwrite the ownership guard exists to prevent.
   *
   * A 4xx is never reconciled: it is a refusal, so nothing committed and the original error is
   * the accurate answer. Only genuinely indeterminate failures reach the lookup.
   */
  private async reconcileLostCreate(
    req: Request,
    basePath: string,
    eventSlug: string,
    envelope: CampaignServiceBriefEnvelope,
    error: unknown
  ): Promise<ApiResponse<CampaignServiceBrief> | null> {
    // version === 1: the row must be the untouched product of THIS POST. A higher version carries
    // edits this request never made, so adopting it would claim someone else's work.
    return this.reconcileLostWrite(req, basePath, eventSlug, envelope, error, (version) => version === 1);
  }

  /**
   * After an ambiguous write failure, find out whether it actually committed.
   *
   * Shared by the create and replace paths, which differ only in what version the row may carry.
   * A create must find version 1 — anything higher is not its own row. A replace has no such
   * bound: it does not know what version its PUT produced, and the payload comparison is what
   * establishes the row is the one it wrote.
   *
   * Returns the row when it is provably THIS request's, and `null` when the write did not happen
   * or the row cannot be claimed, in which case the caller rethrows the original error.
   */
  private async reconcileLostWrite(
    req: Request,
    basePath: string,
    eventSlug: string,
    envelope: CampaignServiceBriefEnvelope,
    error: unknown,
    versionIsAcceptable: (version: number) => boolean
  ): Promise<ApiResponse<CampaignServiceBrief> | null> {
    // A request that never left this process cannot have committed, so there is nothing to
    // reconcile — skip the reads rather than spending them proving a negative. Same class as the
    // `definitelyRejected` case below; see `requestNeverLeft`.
    if (requestNeverLeft(error)) {
      return null;
    }
    const definitelyRejected = error instanceof MicroserviceError && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408;
    if (definitelyRejected) {
      return null;
    }

    // Read more than once, with a delay between attempts, because a single immediate GET does not
    // settle an ambiguous POST. Aborting our local fetch does not stop campaign-service: the
    // request may still be in flight upstream, so the first read can legitimately 404 and the
    // commit land a moment later. Returning on that 404 would leave the caller without the id and
    // every later save refused as unowned — the exact stranding this function exists to prevent,
    // just moved to a narrower window.
    //
    // BOUNDED by attempts AND by wall clock. This runs inside a request that has already spent
    // part of its own budget on the POST that failed, and each read here carries the client's own
    // 30s timeout that this layer cannot shorten — so counting only the sleeps, as an earlier
    // revision did, understated the worst case by an order of magnitude. Two extra reads a second
    // apart cover a commit that lands just after the abort; a read that hangs instead consumes
    // the budget and stops the loop rather than being followed by two more.
    let found: ApiResponse<CampaignServiceBrief> | null = null;
    const startedAt = Date.now();
    for (let attempt = 0; attempt < this.reconcileReadAttempts; attempt++) {
      if (attempt > 0) {
        // Checked BEFORE the sleep and again AFTER it. Before, because a read that hung for the
        // client's full 30s has already outlived any window a late commit was going to land in.
        // After, because the sleep itself can carry the loop past the budget: an attempt passing
        // the first check at 4.5s would otherwise wake at 5.5s and still launch a fresh 30s read,
        // which is exactly the amplification the budget exists to stop.
        if (Date.now() - startedAt >= this.reconcileReadBudgetMs) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, this.reconcileReadDelayMs));
        if (Date.now() - startedAt >= this.reconcileReadBudgetMs) {
          break;
        }
      }
      try {
        // The recovery read must name the SAME brief the lost write targeted, which means all
        // four parts of the upstream key -- not just the slug. Sending the slug alone let
        // campaign-service apply its defaults (`paid-marketing`, `''`), so a timed-out EMAIL
        // write reconciled against the paid brief: either a 404 that rethrew the original
        // failure, or worse, a 200 for a row this request never wrote, whose version could
        // satisfy `versionIsAcceptable` and hand back the wrong brief's id and ETag.
        //
        // Taken from the ENVELOPE rather than from parameters, so it cannot drift from the write
        // being reconciled: this is by definition the identity that write used.
        const read = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(req, 'LFX_V2_CAMPAIGN_SERVICE', basePath, 'GET', {
          event_slug: eventSlug,
          delivery_type: envelope.brief.delivery_type ?? 'paid-marketing',
          stage: envelope.brief.stage ?? '',
        });
        found = read ?? null;
        // A successful read is not the same as a settled write, and this is where create and
        // replace differ. A create has no row until it commits, so any 200 answers the question.
        // A REPLACE always has a row: the first read can return 200 carrying the PRE-PUT payload
        // while the timed-out write is still in flight, and breaking there rethrows the timeout
        // moments before the PUT lands — leaving the client holding a stale ETag for a row that
        // did change.
        //
        // So stop only once the row LOOKS LIKE this request's write. If it never does, the loop
        // runs out of attempts or budget and the original error is reported, which is the same
        // honest answer as before.
        if (read?.data !== undefined && versionIsAcceptable(read.data.version) && storedBriefMatches(read.data, envelope.brief)) {
          break;
        }
      } catch (readError) {
        // A 404 is "not there YET" on this path, not "not there": the write may still be in
        // flight upstream. Any other read failure says nothing at all. Both are worth another
        // look while attempts remain; when they run out, report the ORIGINAL failure rather than
        // one describing the recovery attempt.
        void readError;
      }
    }
    if (found === null) {
      return null;
    }
    if (found.data === undefined || !versionIsAcceptable(found.data.version) || !storedBriefMatches(found.data, envelope.brief)) {
      return null;
    }
    // "write", not "create": this helper now serves the replace path too, and labelling a
    // recovered PUT as a create points production diagnostics at the wrong operation.
    logger.warning(req, 'campaign_persist_brief_reconciled', 'a write whose response was lost had in fact committed', {
      briefId: found.data.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return found;
  }

  /**
   * Merge a generated brief's platform sections into the stored brief (#7313).
   *
   * One paid brief per event holds every platform as a section. Adding a platform used to mean replacing the whole brief
   * (the other platforms' copy lost) or being refused as `unowned-brief-exists`. Here the merge is computed onto THIS
   * request's fresh read and written with that read's ETag, so a writer in between is a 412, never a lost section. That
   * 412, and an approval refused because the row moved after the write, come back as `merge-refused: moved`, NOT as
   * `stale-brief` or `superseded-after-write`: their remedy is to save the caller's brief over the row, which for a merge
   * would write the generated platforms over every other section. A merge's remedy is to merge again.
   *
   * Why no ownership proof: the ownership guard exists so a caller cannot write over content it never saw, and a merge
   * by a caller that never opened the brief writes over nothing saved without being told to. Sections the stored brief
   * holds come back as `platform-exists` until the user confirms them in `replace` (`mergeBriefPlatforms` keeps every
   * other saved field), and the generated event-level fields are taken only from an owner (`unowned-event-fields`).
   * The row's id is withheld on every refusal to an unowned caller, as `saveBrief` withholds it.
   *
   * Ownership here means CURRENT ownership: the caller names the row and its last-seen ETag is the one this request
   * read. An owner holding an older version is reading content someone else has since replaced, so its merge is
   * refused as `moved` (it would otherwise write its event fields or confirmed sections over theirs), and an owner
   * with no validator is treated as a non-owner.
   *
   * Approval: every save approves what it wrote, because the user has just reviewed it. A merge's caller reviewed only
   * its own platforms, so it approves only when the caller currently owns the brief or the stored row was already
   * approved: a `draft` row's kept sections were never approved, and a merge must not promote them to dispatchable.
   * Otherwise the row stays `draft` and the result says `approved: false`, for the caller to open and approve it.
   *
   * A merge that wrote returns `mergedBrief`, which the caller must adopt before it treats the returned id as its own;
   * see `CampaignBriefPersistResult.mergedBrief`.
   *
   * What the merge KEEPS is written back as the stored bytes rather than as `fromBriefResponse`'s cleaned reading of
   * them, so a merge never drops a variant or a key this build does not model: the base's structured copy is the raw
   * stored copy, and every field `mergeBriefPlatforms` took from the base is replaced by its stored value.
   */
  private async mergeIntoBrief(
    req: Request,
    basePath: string,
    incoming: CampaignBriefOutput,
    existing: { brief: CampaignServiceBrief; etag: string | null },
    merge: CampaignBriefMergeRequest,
    caller: { owned: boolean; etag: string | null },
    eventSlug: string
  ): Promise<CampaignBriefPersistResult> {
    const owned = caller.owned;
    const refused = (fields: Partial<CampaignBriefPersistResult>): CampaignBriefPersistResult => ({
      enabled: true,
      briefId: owned ? existing.brief.id : '',
      etag: null,
      created: false,
      approved: false,
      ...fields,
    });

    const read = fromBriefResponse(existing.brief);
    if (read === null) {
      return refused({ conflict: 'merge-refused', mergeRefusal: 'unreadable-brief' });
    }
    if (owned && caller.etag !== null && caller.etag !== existing.etag) {
      return refused({ conflict: 'merge-refused', mergeRefusal: 'moved' });
    }
    const current = owned && caller.etag !== null;
    const rawCopy = asRecord(existing.brief.copy) ?? {};
    const base: CampaignBriefOutput = { ...read, structuredCopy: asRecord(rawCopy['structured']) };
    const saved = storedBriefFields(read, existing.brief);

    const refusal = briefMergeRefusal(base, incoming, merge, current);
    if (refusal !== null) {
      return refused({ conflict: 'merge-refused', mergeRefusal: refusal });
    }
    const unconfirmed = briefPlatformOverlap(base, incoming, merge.take, saved).filter((platform) => !merge.replace.includes(platform));
    if (unconfirmed.length > 0) {
      return refused({ conflict: 'platform-exists', conflictPlatforms: unconfirmed });
    }

    const merged = mergeBriefPlatforms(base, incoming, merge, saved);
    const replaced = new Set(CAMPAIGN_BRIEF_TYPED_COPY.map(([, field]) => field).filter((field) => briefTypedSectionReplaced(incoming, merge, saved, field)));
    const envelope: CampaignServiceBriefEnvelope = { brief: storedWhereKept(toBriefInput(merged, eventSlug), merged, base, existing.brief, replaced) };
    logger.info(req, 'merge_campaign_brief', 'Merging generated platforms into the saved brief', {
      take: merge.take,
      replace: merge.replace,
      event_fields: merge.eventFields,
      owned,
    });

    const approve = current || existing.brief.status === 'approved';
    const result = await this.replaceBrief(req, basePath, envelope, existing, existing.etag, false, eventSlug, approve);
    if (result.conflict === 'stale-brief' || result.conflict === 'superseded-after-write') {
      return refused({ conflict: 'merge-refused', mergeRefusal: 'moved' });
    }
    // Cleaned as `loadBrief` cleans a read, so the caller adopts what a reload would show: the write kept the raw bytes.
    return { ...result, mergedBrief: { ...merged, structuredCopy: asStructuredCopy(merged.structuredCopy) } };
  }

  /**
   * Replace an existing brief and approve the result.
   *
   * `update-brief` declares `PreconditionRequired` (428) for a missing `If-Match`, and the
   * version number is NOT a substitute: the design says the ETag "mirrors" the version, which
   * fixes the correspondence but not the serialisation — quoting, weak-validator prefix and
   * all. Synthesising one would be a guess that either 428s or, worse, matches the wrong
   * revision. Fail loudly instead.
   */
  private async replaceBrief(
    req: Request,
    basePath: string,
    envelope: CampaignServiceBriefEnvelope,
    existing: { brief: CampaignServiceBrief; etag: string | null },
    knownEtag: string | null,
    allowEtagFallback: boolean,
    eventSlug: string,
    // False only for a merge into a row whose sections this caller did not review; see `mergeIntoBrief`.
    approve = true
  ): Promise<CampaignBriefPersistResult> {
    if (existing.etag === null) {
      throw new Error(`campaign-service returned brief ${existing.brief.id} with no ETag; cannot safely replace it`);
    }

    // The caller's LAST-SEEN validator when it has one, and only the freshly-read one as a
    // fallback. Using the find's ETag unconditionally made this header ceremonial: that find runs
    // inside this very save, so its validator always matches and the 412 can never fire. It looks
    // like optimistic concurrency and provides none — if another writer updated the row after
    // this tab last saw it, the PUT would re-fetch THEIR validator and silently overwrite their
    // content.
    //
    // The fallback is now conditional, and the earlier reasoning for making it unconditional was
    // wrong: it said refusing a validator-less save "would be worse than a race it cannot yet
    // detect", which is true for one of the two reasons a validator can be missing and false for
    // the other.
    //
    // `allowEtagFallback` — the caller has no validator BY CHOICE, and taking the freshly read
    // one is exactly what that choice means. Two client paths set it: the user proceeded past a
    // stale-brief warning, or they restored a brief whose read carried no ETag. This layer does
    // not distinguish them, and must not start to: both assert that stored content was displayed
    // and acted on, which is the whole of what the flag claims.
    //
    // Without it, the absence is UNKNOWN: the write returned no ETag, or its approval outcome was
    // indeterminate. Nobody was warned and nothing was decided, so substituting a validator this
    // request read itself would bypass the precondition silently and could overwrite an
    // intervening writer with no conflict ever shown. Refuse instead — the caller can retry, and
    // a retry that is refused again is visible, which a silent overwrite is not.
    if (knownEtag === null && !allowEtagFallback) {
      return { enabled: true, briefId: existing.brief.id, etag: null, created: false, approved: false, conflict: 'unverified-validator' };
    }
    const validator = knownEtag ?? existing.etag;

    let updated;
    try {
      updated = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `${basePath}/${encodePathSegment(existing.brief.id)}`,
        'PUT',
        undefined,
        envelope,
        { 'If-Match': validator }
      );
    } catch (error) {
      // A 412 is the validator doing its job: this caller owns the brief but another writer moved
      // it since the caller last saw it. Reported as a conflict rather than an error because the
      // save was REFUSED, not failed — nothing was overwritten, which is the outcome the header
      // exists to produce. It is a distinct value from `unowned-brief-exists` because the remedy
      // differs: this caller may replace the brief once it has seen the newer version.
      //
      // Only when the caller supplied its own validator. With the fallback, the ETag came from
      // the find inside this same save, so a 412 means something changed in the microseconds
      // between the two calls — indistinguishable to the user from an ordinary failure, and not
      // a stale-view story worth telling.
      if (knownEtag !== null && error instanceof MicroserviceError && error.statusCode === 412) {
        return { enabled: true, briefId: existing.brief.id, etag: null, created: false, approved: false, conflict: 'stale-brief' };
      }

      // A non-412 failure is not necessarily a failed WRITE. A timeout, a reset, or a gateway 5xx
      // can all follow a replacement that committed — the same ambiguity the create path
      // reconciles and the approval path reasons about, and this one was left rethrowing.
      //
      // The cost of getting it wrong is worse here than on create, because it is silent: the
      // client is told the brief "could not be saved" while the new payload is durable, keeps its
      // now-stale ETag, and the next attempt is deterministically refused as `stale-brief`. The
      // user sees a failure, retries, and is told someone else changed their brief — when the
      // someone else was them.
      // Any version: unlike a create, a replace does not know which version its PUT produced.
      // The payload comparison is what establishes the row is the one this request wrote.
      // NEWER than the version the find observed, not merely "any version". A save whose content
      // is unchanged — re-proceeding without editing — looks identical before and after the PUT,
      // so a payload match alone accepts the PRE-PUT row as proof the write landed. The code then
      // approves that old version while the real PUT may still commit afterwards and reset it to
      // `draft`, having already reported `approved: true`.
      //
      // A committed replace always bumps the version, so `> existing.brief.version` is what
      // actually distinguishes "the write landed" from "the row never changed".
      const reconciled = await this.reconcileLostWrite(req, basePath, eventSlug, envelope, error, (version) => version > existing.brief.version);
      if (reconciled === null) {
        throw error;
      }
      updated = reconciled;
    }
    if (!approve) {
      return { enabled: true, briefId: updated.data.id, etag: readBriefValidator(updated), created: false, approved: false };
    }
    return this.approveBrief(req, basePath, updated, false);
  }

  /**
   * Move the brief just written from `draft` to `approved`, and report the result of the save.
   *
   * campaign-service creates every brief as `draft`, and `replaceBriefQuery` deliberately resets
   * an existing one to `draft` on every PUT — its comment says why: "a modified brief cannot
   * silently retain status='approved' (which would let changed ad inputs be treated as approved
   * and dispatched without re-review)". So a save on its own always leaves the row unapproved.
   *
   * That is not a durable record of what happened. This save is triggered by the user reviewing
   * the generated brief and choosing to proceed to Implementation — an approval, in the product's
   * own terms — and downstream campaign-service refuses to act on anything else: `create-campaigns`
   * and `build-audience` both gate on `status = 'approved'` at a specific version. Leaving the row
   * in `draft` would mean Phase 3 could not create a campaign from the very brief the user
   * approved. Approving immediately after the write is also exactly the case the repo's warning
   * permits: the content being approved is the content just sent, not a stale snapshot.
   *
   * `If-Match` is the validator from the write, which is why this takes the whole response rather
   * than an id: `approve-brief` declares `PreconditionRequired` for a missing one, and every write
   * response carries the fresh ETag in its header. A write that answered without one cannot be
   * approved — reported as `approved: false` rather than guessed at, for the same reason
   * `saveBrief` refuses to synthesise an `If-Match` above.
   *
   * A failed approval is NOT a failed save, and is not reported as one. The brief is durable at
   * this point; telling the user it could not be saved would be false, and would push them to
   * regenerate a brief that is sitting in the database. It is surfaced instead as `approved:
   * false` on the result plus a warning log, and Phase 3 — which has to re-check approval at a
   * version anyway, since anyone may have edited the brief in between — can re-approve.
   */
  private async approveBrief(
    req: Request,
    basePath: string,
    written: ApiResponse<CampaignServiceBrief>,
    created: boolean
  ): Promise<CampaignBriefPersistResult> {
    const briefId = written.data.id;
    const writeEtag = readEtag(written);
    const saved = { enabled: true as const, briefId, created };

    if (writeEtag === null) {
      logger.warning(req, 'campaign_persist_brief_approve', 'campaign-service returned no ETag for the written brief; leaving it in draft', {
        briefId,
      });
      return { ...saved, etag: null, approved: false };
    }

    try {
      const approved = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        `${basePath}/${encodePathSegment(briefId)}/approve`,
        'POST',
        undefined,
        undefined,
        { 'If-Match': writeEtag }
      );
      return { ...saved, etag: readEtag(approved), approved: true };
    } catch (error) {
      // Whether the write's ETag is still the current one depends on whether the approval
      // definitely did NOT happen, and only a 4xx says that. A 4xx is a refusal: something that
      // understood the request declined it, so no version was bumped and `writeEtag` still
      // describes the brief in the database.
      //
      // 412 is the exception, and it is the exception for the opposite reason to the 5xx below.
      // The approval carries `If-Match: writeEtag`, so a 412 is the server saying that validator
      // does NOT match what it holds — the brief moved between the write and the approval. The
      // approval did not commit, but `writeEtag` is still known-stale, which is the one thing a
      // returned validator must never be.
      //
      // Everything else is indeterminate, and reporting `writeEtag` for it would be a guess
      // dressed as a fact. A local timeout (surfaced as 408, see below), a connection reset, or
      // a 5xx from the gateway can all follow a commit whose response was lost —
      // `approve-brief` does `version = version + 1`,
      // so if it did commit, the validator being returned here is one version stale. Report no
      // validator at all rather than a wrong one; `null` already means "none available" on this
      // result (see the no-ETag branch above), and the read path re-reads the ETag from the
      // server before every write, so nothing downstream is left without one.
      // 408 is EXCLUDED even though it is a 4xx. `ApiClientService` turns a local `AbortError`
      // into `MicroserviceError(408, 'TIMEOUT')` (`api-client.service.ts`, `request`/`executeRequest`), so a
      // 408 here is our own deadline firing, not campaign-service refusing anything — the
      // request may well have committed upstream with its response lost, which is precisely the
      // indeterminate case this branch exists to keep out of `writeEtag`. A 408 that genuinely
      // came from the gateway is indistinguishable at this boundary and means the same thing:
      // the request may or may not have been processed.
      // A TYPED 404 means campaign-service itself says the row is gone — deleted or archived
      // between the write and the approval — not that a gateway lost the request. Left in
      // `definitelyRejected` it returned the write ETag with no conflict, so the component
      // rendered "Brief saved." for a brief that no longer exists.
      //
      // It joins 412 as `superseded-after-write` rather than getting its own value: to the user
      // the situation is the same one that message already describes — the write landed, and what
      // is stored now may not be theirs. The distinction between "someone replaced it" and
      // "someone removed it" changes nothing they can act on.
      const removedAfterWrite = error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody);
      // Deliberately NOT widened with `requestNeverLeft` the way the create path is. The two
      // look alike and are not: this arm runs after the write already SUCCEEDED, on the
      // follow-up approve. `ECONNRESET` here means the approve was sent and its reply was lost —
      // campaign-service may have committed it and bumped the version — so the outcome is
      // genuinely unknown, which is what the sibling test at "reports no validator when the
      // approval outcome is unknown" pins. `requestNeverLeft` answers "did the bytes leave", and
      // only a connect-time failure makes that a proof; a mid-flight reset does not.
      const definitelyRejected =
        error instanceof MicroserviceError &&
        error.statusCode >= 400 &&
        error.statusCode < 500 &&
        error.statusCode !== 412 &&
        error.statusCode !== 408 &&
        !removedAfterWrite;
      logger.warning(
        req,
        'campaign_persist_brief_approve',
        definitelyRejected ? 'brief was saved but the approval was rejected' : 'brief was saved but the approval outcome is unknown',
        { briefId, error: error instanceof Error ? error.message : String(error) }
      );
      // `approved: false` in BOTH cases, and it is not a claim that the brief is in draft — it is
      // the absence of a confirmation. It only ever costs a re-approval, which Phase 3 has to be
      // able to do regardless: it re-checks approval at a version, since anyone may have edited
      // the brief in between.
      // A 412 is reported as a CONFLICT, not merely as an unapproved save. Same premise as the
      // validator reasoning above, followed through to what it means for the user: the brief
      // moved between the write and the approval, so another writer replaced it after this save
      // committed. The write is durable, but the row may no longer HOLD it — and the component
      // renders any non-conflict result as "Brief saved.", which would confirm durability for
      // content that is no longer there. That is the one thing this banner must never say.
      //
      // Distinct from `stale-brief`, which is a refusal BEFORE anything was written. Here the
      // write did land, so the honest message is that it may have been overwritten since rather
      // than that it was not saved.
      const supersededAfterWrite = (error instanceof MicroserviceError && error.statusCode === 412) || removedAfterWrite;
      return {
        ...saved,
        etag: definitelyRejected ? writeEtag : null,
        approved: false,
        ...(supersededAfterWrite ? { conflict: 'superseded-after-write' as const } : {}),
      };
    }
  }

  /**
   * The saved brief for this event slug and its ETag, or `null` when there is none.
   *
   * `proxyRequestWithResponse`, not `proxyRequest`, and that is the whole point of this helper:
   * the ETag is NOT in the JSON body. Every brief response in the design maps it to the HTTP
   * header instead — `Response(StatusOK, func() { Header("etag:ETag") })` — so Goa omits it from
   * the generated response body struct (`gen/http/.../server/types.go`,
   * `FindBriefResponseBody` has no ETag field). Reading `data.etag` yields `undefined` every
   * time, which would make the second save of any event throw on the guard above rather than
   * issue its PUT.
   *
   * `readBriefValidator`, not `readEtag`, for exactly that reason taken one step further: the
   * body has no `etag`, but it does have the `version` the header is rendered from, so when the
   * header itself does not survive the hop the validator is still recoverable. Both consumers
   * are better for it. `loadBrief` hands it to the restore, whose `approveStoredBrief` refuses
   * outright on a null validator; `saveBrief` hands it to `replaceBrief`, whose
   * `etag_fallback` arm would otherwise fall back to a SAVE-TIME read — the validator that
   * always matches and can never 412, which is the last-write-wins hazard `loadBrief`'s own
   * comment above describes.
   */
  // `deliveryType` and `stage` are part of the LOOKUP KEY upstream, not a filter applied to its
  // result. Omitting them does not widen the search; it addresses the paid brief with no stage,
  // which is what every caller predating the widened key meant. Passing them is how a caller
  // reaches one particular send in an email series rather than whichever row answers first.
  private async findBrief(
    req: Request,
    basePath: string,
    eventSlug: string,
    deliveryType: CampaignDeliveryType = 'paid-marketing',
    stage = ''
  ): Promise<{ brief: CampaignServiceBrief; etag: string | null } | null> {
    try {
      const response = await this.microserviceProxy.proxyRequestWithResponse<CampaignServiceBrief>(req, 'LFX_V2_CAMPAIGN_SERVICE', basePath, 'GET', {
        event_slug: eventSlug,
        delivery_type: deliveryType,
        stage,
      });
      return { brief: response.data, etag: readBriefValidator(response) };
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody)) {
        return null;
      }
      throw error;
    }
  }
}

/**
 * Whether a stored brief is the one this request sent.
 *
 * Compares the WHOLE payload, opaque blobs included. Two rounds of review narrowed this: first
 * The four `Any` fields are INCLUDED in the comparison. Excluding them on the grounds that the
 * service round-trips them without interpreting — so key order or whitespace might not survive,
 * and a mismatch would reject a row that really is ours — does not hold: the columns are `JSONB`
 * (`000002_create_brief_campaign_tables.up.sql`), which normalizes key order and strips
 * whitespace on storage. A STRUCTURAL comparison — parsed values, not serialized text — is
 * therefore stable across the round trip.
 *
 * It matters because the first-class columns alone do not discriminate: two briefs for the same
 * event normally share program, slug, url AND platform selection, differing only in the generated
 * copy. Without the blobs, a lost create could adopt another writer's row, approve it, and report
 * this caller's unsaved content as saved.
 */
function storedBriefMatches(stored: CampaignServiceBrief, sent: CampaignServiceBriefInput): boolean {
  const storedPlatforms = stored.platforms ?? [];
  const sentPlatforms = sent.platforms ?? [];
  const samePlatforms = storedPlatforms.length === sentPlatforms.length && storedPlatforms.every((p, i) => p === sentPlatforms[i]);
  // IDENTITY first, then content. Two sends in one event's series can carry identical base
  // payloads -- same program, slug, url, platforms and even the same generated copy before either
  // is edited -- so comparing content alone lets reconciliation accept a SIBLING STAGE as this
  // request's committed write and hand back that row's id and ETag. Every later save then targets
  // the wrong send. The recovery GET already asks for the full key; a stale or rolling upstream
  // that ignores the new parameters is exactly when it answers with a sibling anyway, which is the
  // case this comparison exists to catch.
  //
  // Both sides are normalized the same way: absent means paid with an empty stage. What matters
  // here is only that the two sides AGREE, so a missing field never reads as a mismatch -- not
  // where such a row originated. Pre-field email briefs share that identity after the backfill
  // (linuxfoundation/lfx-self-serve#2214).
  const storedDelivery = stored.delivery_type ?? 'paid-marketing';
  const sentDelivery = sent.delivery_type ?? 'paid-marketing';
  const storedStage = stored.stage ?? '';
  const sentStage = sent.stage ?? '';
  return (
    storedDelivery === sentDelivery &&
    storedStage === sentStage &&
    stored.program_type === sent.program_type &&
    stored.event_slug === sent.event_slug &&
    (stored.url ?? '') === (sent.url ?? '') &&
    samePlatforms &&
    deepEqual(stored.event_details, sent.event_details) &&
    deepEqual(stored.copy, sent.copy) &&
    deepEqual(stored.keywords, sent.keywords) &&
    deepEqual(stored.targeting, sent.targeting)
  );
}

/**
 * Structural equality over parsed JSON values.
 *
 * Key ORDER is deliberately ignored — that is the whole point, since it is the property the
 * round trip does not preserve and the reason a text comparison would be wrong. Arrays stay
 * order-SENSITIVE: a reordered platform or keyword list is a different payload, not the same one
 * written differently.
 */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  // `null` and `undefined` both mean "absent" here: `toBriefInput` omits a field the UI left
  // empty, and the service stores SQL NULL for it, so the two sides spell the same absence
  // differently on a row that really is ours.
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a ?? null) === (b ?? null);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  // The UNION of keys, not a length match. `toBriefInput` builds fields like `url` and
  // `event_details` as `undefined` when the brief omits them; `JSON.stringify` drops those keys
  // on the way out, so the stored row comes back with FEWER keys than the in-memory payload. A
  // length check therefore rejects this request's own write and strands the row the
  // reconciliation exists to recover.
  //
  // Comparing the union defers to the null/undefined rule above, which already treats an absent
  // key and an explicit undefined as the same absence.
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  return [...keys].every((k) => deepEqual(ao[k], bo[k]));
}

/**
 * The `ETag` response header, or `null` when the response carried none.
 *
 * Lower-case key without a fallback: `api-client.service.ts` builds this map with
 * `Object.fromEntries(response.headers.entries())` over a fetch `Headers`, and the Fetch
 * standard requires that iteration to yield lower-cased names. A `headers['ETag']` fallback
 * would be unreachable code that implies the casing is uncertain.
 */
export function readEtag(response: ApiResponse<unknown>): string | null {
  const etag = response.headers['etag'];
  return typeof etag === 'string' && etag.length > 0 ? etag : null;
}

/**
 * The validator for a BRIEF read: the `ETag` header, or the body's `version` quoted when the
 * header did not reach us.
 *
 * The brief body does NOT carry an `etag` field — `design/brief.go` maps that attribute to the
 * response header (`Header("etag:ETag")`), so Goa omits it from every generated brief response
 * body (`FindBriefResponseBody` and `GetBriefResponseBody` have no such field). What the body
 * does carry is `version`, and upstream renders both from the same value in one literal:
 * `briefResult` sets `Version: b.Version` beside `Etag: optStr(briefETag(b.Version))`, and
 * `briefETag` is nothing but `"` + `strconv.FormatInt(version, 10)` + `"`. Quoting the version
 * here therefore reconstructs the header's own string rather than guessing at a second one, and
 * `parseBriefIfMatch` upstream accepts the quoted form explicitly so it round-trips.
 *
 * Why bother: a read that hands its caller a validator means the caller's next version-gated
 * write is CHECKED. An absent validator is not a weaker check, it is the absence of one, and
 * the paths that cope with it either approve or overwrite a row nobody proved was still the row
 * on screen — which is why `approveStoredBrief` now refuses instead of coping, and why
 * `replaceBrief`'s `etag_fallback` arm is the weakest check in this file. Recovering the
 * validator here keeps both out of reach for any row upstream actually answered with, which is a
 * stronger fix than hardening each of them.
 *
 * `Number.isSafeInteger` is the guard, not a truthiness test. `version` is an int64 upstream:
 * one past 2^53 has already lost digits in `JSON.parse` by the time it reaches this line, and a
 * quoted wrong number is worse than no validator — it is an `If-Match` that cannot match, which
 * surfaces as a stale-brief conflict the user never caused. Zero is a legitimate value and is
 * kept: it is what the header would have said.
 *
 * READS only. The write paths keep bare `readEtag`: a write's own response is reconciled against
 * what that write sent, a different question from "which row am I looking at", and one this
 * change has no evidence about.
 */
export function readBriefValidator(response: ApiResponse<CampaignServiceBrief>): string | null {
  const header = readEtag(response);
  if (header !== null) {
    return header;
  }

  const version = response.data?.version;
  return Number.isSafeInteger(version) ? `"${version}"` : null;
}

/**
 * The error a failed budget or bid change should surface.
 *
 * campaign-service's own answers, at any status, pass through unchanged. That covers a 400 naming
 * a platform minimum, a 409 refusal, a 412 or 428, and a 503 whose message already separates
 * "nothing changed" from "verify upstream". A 4xx other than 408 that it did not answer is a
 * boundary refusal that never dispatched, so it also passes through.
 *
 * What is left (a BFF transport failure, a timeout, or a gateway 5xx) is a write that may have
 * reached the ad platform. Its client message becomes the lever's own unconfirmed message
 * (`CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED`, `CAMPAIGN_BID_OUTCOME_UNCONFIRMED`) rather than a bare
 * "please try again". `message` stays as it was, so the log keeps the cause.
 *
 * Exported for `campaign-optimize.service.ts`, whose adopt and lever writes share the problem.
 */
export function asUnconfirmedWriteFailure(error: unknown, operation: string, clientMessage: string): unknown {
  if (!(error instanceof MicroserviceError) || upstreamAnswered(error)) {
    return error;
  }
  if (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408) {
    return error;
  }
  return new MicroserviceError(error.message, error.statusCode, error.code, {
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

/**
 * The error a refused RESUME should surface: campaign-service's own 409, re-coded with a message
 * that says what to do.
 *
 * - `reason: "campaign_adopted"` (lfx-v2-campaign-service#366): the campaign was adopted, which
 *   campaign-service never resumes. Re-coded `CAMPAIGN_RESUME_REFUSED_ADOPTED` with a message that
 *   says so plainly.
 * - Any other answered 409 (no `reason`, or another one): re-coded `CAMPAIGN_RESUME_REFUSED`. The
 *   message states adoption as a condition, because a service deployed before #366 refuses an
 *   adopted campaign without a `reason`, and keeps campaign-service's sentence for the others.
 *
 * Decided by the status and the `reason` field alone, never the wording. Everything else passes
 * through unchanged. `message` stays as it was, so the log keeps the upstream text.
 *
 * `platform` is the caller's label: it names the console in the message and is never sent upstream.
 */
export function asResumeRefusal(error: unknown, platform: string, operation: string): unknown {
  if (!(error instanceof MicroserviceError) || error.statusCode !== 409 || !upstreamAnswered(error)) {
    return error;
  }
  const label = CAMPAIGN_PLATFORMS.find((p) => p.id === platform)?.label ?? 'the ad platform';
  const adopted = error.errorBody?.reason === CAMPAIGN_ADOPTED_REFUSAL_REASON;
  const reason = typeof error.errorBody?.message === 'string' ? error.errorBody.message : undefined;
  return new MicroserviceError(error.message, error.statusCode, adopted ? CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE : CAMPAIGN_RESUME_REFUSED_CODE, {
    operation,
    service: error.service,
    path: error.path,
    errorBody: error.errorBody,
    originalMessage: error.originalMessage,
    originalError: error,
    transportFailure: error.transportFailure,
    clientMessage: adopted ? campaignResumeRefusedAdoptedMessage(label) : campaignResumeRefusedMessage(label, reason),
  });
}

/**
 * Negative-keyword text as campaign-service sends it to the platform: trimmed, internal whitespace
 * collapsed to one space. Case is kept, as upstream keeps it (it case-folds only to detect duplicates).
 */
function normalizeNegativeKeywordText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Whether an upstream result names a different keyword than the one sent at its index: another
 * match type, or text that differs from the sent text once both are normalised as upstream
 * normalises it. Such an entry means the response is shifted or misordered, so the CALLER treats
 * the whole response as unreadable. An entry that is not an object names nothing and is left to
 * `toNegativeKeywordResult`, which reports it UNCONFIRMED in place.
 */
function answersAnotherNegativeKeyword(
  entry: CampaignServiceNegativeKeywordResult | null | undefined,
  sent: CampaignNegativeKeywordsParams['negativeKeywords'][number]
): boolean {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  return (
    entry.match_type !== sent.matchType ||
    typeof entry.text !== 'string' ||
    normalizeNegativeKeywordText(entry.text) !== normalizeNegativeKeywordText(sent.text)
  );
}

/**
 * One upstream negative-keyword result in the UI's vocabulary, at the position it answers.
 *
 * The caller has already checked that the entry names the keyword sent here, so the result reports
 * the SENT keyword (normalised as upstream sends it), never upstream's echo. An entry that is not an
 * object, or names an outcome outside the contract, cannot say what happened to its keyword: it is
 * reported as UNCONFIRMED, never dropped and never guessed as applied. `error_code` is untrusted
 * wire data the UI renders, so it is relayed only when it looks like an identifier.
 */
function toNegativeKeywordResult(
  entry: CampaignServiceNegativeKeywordResult | null | undefined,
  sent: CampaignNegativeKeywordsParams['negativeKeywords'][number]
): CampaignNegativeKeywordResult {
  const text = normalizeNegativeKeywordText(sent.text);
  if (!entry || typeof entry !== 'object' || !CAMPAIGN_NEGATIVE_KEYWORD_OUTCOMES.has(entry.outcome)) {
    return { text, matchType: sent.matchType, outcome: 'UNCONFIRMED' };
  }
  const result: CampaignNegativeKeywordResult = { text, matchType: sent.matchType, outcome: entry.outcome };
  if (typeof entry.negative_keyword_id === 'string' && entry.negative_keyword_id !== '') {
    result.negativeKeywordId = entry.negative_keyword_id;
  }
  const errorCode = displayableErrorCode(entry.error_code);
  if (errorCode) {
    result.errorCode = errorCode;
  }
  return result;
}

/**
 * The event slug to file this brief under, or `null` when the brief carries none.
 *
 * `find-brief` and `BriefInput` both declare `MinLength(1)` on `event_slug`, and the Planning
 * tab can reach here with an empty one: when the scrape produced no `eventDetails`, it
 * synthesises them and derives the slug from the pasted URL's last path segment, which is `''`
 * for a bare origin or an unparseable string. Posting that is a 400 whose message names a field
 * the user never filled in. Catching it here lets the caller say what actually went wrong.
 *
 * Trimming DETECTS an empty slug; it deliberately does not rewrite the value sent upstream. The
 * slug is the lookup key for every later find, so normalizing it here and not in whatever writes
 * the next one would make the two disagree.
 */
export function deriveEventSlug(brief: CampaignBriefOutput): string | null {
  const slug = brief.eventDetails?.slug ?? '';
  return slug.trim().length > 0 ? slug : null;
}

/**
 * Add the field names campaign-service's consumers actually decode.
 *
 * The UI's own names are KEPT -- other consumers key on them, and dropping one would be a silent
 * regression -- so this only ADDS aliases. Each was found by running the stack end to end:
 *
 * - `eventName`: `email_copy.go` REQUIRES it and 400s without it ("provide at least eventName");
 *   `audience_build.go` prefers it and falls back to `name`. The UI persists `name`.
 * - `country`: the audience builder matches it against a HubSpot country property and needs the
 *   NAME, not the ISO-2 code the UI carries. See `countryNameFor`.
 * - `location`: both consumers read it; the UI persists the same value as `city`.
 *
 * These are aliases rather than a rename because the wire shape is shared with the paid path,
 * whose consumers read the UI's names. A rename would fix email and break paid.
 */
function toUpstreamEventDetails(details: CampaignEventDetails): Record<string, unknown> {
  return {
    ...details,
    eventName: details.name,
    location: details.city,
    country: countryNameFor(details.countryCode),
  };
}

/**
 * The upstream's own message when it is a CONTROLLED 4xx, otherwise the caller's generic fallback.
 *
 * Collapsing every failure to "Try again" told the operator the wrong thing about the failures
 * that will never succeed on a retry: a 503 for an unconfigured AI model, a 409 naming which
 * precondition is unmet. Those messages are written for a human and name the remedy, and this
 * layer has nothing better to say than they do.
 *
 * 5xx OTHER than a deliberate 503 stays generic: an unexpected server error can carry stack or
 * infrastructure detail that is not the operator's to read, and "try again" is honest advice for
 * it.
 *
 * A TRANSPORT failure falls through too, and now needs saying explicitly. It used to be a 500,
 * so the 5xx rule caught it; it is now a 503 (a lost connection is an unconfirmed outcome, not a
 * proof nothing happened), which would otherwise make it "controlled" and surface a BFF-raised
 * message where an operator-facing remedy belongs. The interpolated transport text this once
 * quoted is gone — every such site now emits the fixed "The request could not be completed.
 * Please try again." — but the exclusion still stands: that message is about the BFF's own
 * failure to reach the service, not an answer the service gave. Those are
 * distinguished from a 503 the service deliberately returned by their ORIGIN, tested as
 * `transportFailure === true` — a flag the throwing site DECLARES. Not `originalError`, which
 * seven non-transport services also populate from a caught error, and not the syscall code,
 * which an ingress 503 mimics exactly.
 *
 * NOT the `NETWORK_ERROR` code, which executeRequest emits only as a fallback when `cause.code`
 * is absent — see the guard's own comment below.
 *
 * The 502 'Upstream returned no response body' is deliberately NOT suppressed: upstream replied,
 * so that is a response-shape fault rather than a transport one, and its message is already
 * operator-facing.
 */
function upstreamMessageOr(error: unknown, fallback: string): string {
  if (!(error instanceof MicroserviceError)) {
    return fallback;
  }
  // A BFF-raised transport failure is not an upstream message, whatever its status.
  //
  // Matched by ORIGIN, not by a code string. The first attempt keyed on 'NETWORK_ERROR', which
  // executeRequest only emits `NETWORK_ERROR` as a fallback when `cause.code` is absent — real
  // failures arrive as ECONNRESET, ENOTFOUND or UND_ERR_SOCKET, so keying on that string missed
  // the common case and the leak it existed to stop was still live.
  //
  // Keyed on `transportFailure`, which the throwing site DECLARES, not on `originalError`. Those
  // are different questions: seven non-transport sites attach a caught error to originalError
  // (committee-access, org-lens x2, guild, snowflake x2, project), so inferring from it calls a
  // genuine service fault a lost connection. Only ApiClientService reaches this function today,
  // which made the inference harmless by COINCIDENCE rather than by construction -- not what a
  // guard against leaking transport text should rest on.
  if (error.transportFailure === true) {
    return fallback;
  }
  const controlled = error.statusCode === 503 || (error.statusCode >= 400 && error.statusCode < 500);
  const message = typeof error.message === 'string' ? error.message.trim() : '';
  return controlled && message !== '' ? message : fallback;
}

/**
 * The ISO-2 code's country NAME, or an empty string when it is absent or unrecognised.
 *
 * Deliberately NOT `getCountryByCode` from the shared constants, which falls back to the raw CODE.
 * That fallback is the silent-empty-list bug: campaign-service matches this against a HubSpot
 * country property, so a literal `ZZ` matches nothing and the build SUCCEEDS with an empty
 * inclusion list. Empty makes it fail loudly instead. Do not "simplify" this into the shared
 * helper.
 *
 * The loud-failure guarantee covers an UNKNOWN code, not a known code whose label HubSpot spells
 * differently. `COUNTRIES` uses `&` (Antigua & Barbuda) and diacritics (São Tomé & Príncipe); only
 * Kenya has been checked against a live portal. A mismatch there lands back on the silent
 * empty-list path, so verify the label before relying on one of those.
 *
 * Empty rather than the raw code: campaign-service fails loudly on a missing country and would
 * silently build an EMPTY inclusion list for an unmatched one, and an empty send list is the
 * worse of the two outcomes on a list that decides who receives an email.
 */
function countryNameFor(countryCode: string | undefined): string {
  const code = (countryCode ?? '').trim().toUpperCase();
  if (code === '') {
    return '';
  }
  return COUNTRIES.find((c) => c.value === code)?.label ?? '';
}

/**
 * Map the UI's brief onto `brief-input`.
 *
 * `event_details`, `copy`, `keywords` and `targeting` are `Any` in the design — the service
 * stores them opaquely — so this is the only place their shape is decided, and it is chosen to
 * round-trip: everything the Implementation tab reads off `CampaignBriefOutput` must survive a
 * save and a reload.
 *
 * `targeting` carries the campaign-level planning fields — goal, budget and the HubSpot UTM.
 * Briefs saved before the Drive folder field was removed may still hold `driveFolderUrl` here;
 * nothing reads it. `BriefInput` has no first-class home for them, and dropping them would make a
 * reloaded brief quietly less complete than the one the user approved. They are grouped under
 * `targeting` because it is the only opaque slot whose meaning ("how this campaign is aimed and
 * paid for") they fit; if the design later grows real fields for them, this is the one function
 * that moves.
 */
function toBriefInput(brief: CampaignBriefOutput, eventSlug: string): CampaignServiceBriefInput {
  return {
    // `CampaignProgramType` is `events | education`; the service's enum is
    // `events | education | membership`. Every UI value is accepted as-is and `membership` is
    // simply unreachable from here. The default matches the Planning tab's own default.
    program_type: brief.programType ?? 'events',
    event_slug: eventSlug,
    // Sent as top-level fields, not inside `targeting`, now that campaign-service stores them as
    // columns and keys on them. An earlier revision of this feature smuggled `deliveryType` into
    // the free-form `targeting` blob to avoid a migration; that made the value invisible to the
    // storage key, so one event could still hold only one brief. LFXV2-3198's schema half moved
    // it to where it can actually discriminate.
    delivery_type: brief.deliveryType ?? 'paid-marketing',
    // Empty for paid, which has no series. The column is NOT NULL and participates in the unique
    // index, where NULL would never collide and would let duplicates accumulate unchecked.
    stage: brief.emailStage ?? '',
    url: brief.eventDetails?.registrationUrl || undefined,
    platforms: brief.selectedPlatforms,
    // `country` alongside `countryCode`, because campaign-service's audience builder reads
    // `json:"country"` and needs the NAME, not the ISO-2 code: its inclusion lists are matched
    // against a HubSpot country property, and it documents that a raw `KE` "would pass through
    // literally, match no HubSpot country property, and the build would SUCCEED while storing an
    // empty inclusion list". Without this every audience build fails with "has no country in its
    // details" -- observed end to end against a live local campaign-service.
    event_details: brief.eventDetails ? toUpstreamEventDetails(brief.eventDetails) : undefined,
    copy: {
      structured: brief.structuredCopy,
      linkedIn: brief.linkedInCopy ?? null,
      reddit: brief.redditCopy ?? null,
      meta: brief.metaCopy ?? null,
      // Written as `null` when the brief has no list, NOT as `[]`, and the difference is load-bearing
      // on the way back: `populateFromBrief` seeds these three on `!== undefined`. `null` restores as
      // absent — the generator produced nothing, or ran before these fields existed — and leaves an
      // editor the operator may have typed into alone. `[]` says something narrower and reaches here
      // from one producer only: `briefWithCarriedExtensions`, which carries the operator's own
      // emptied list forward, and whose `[]` restores as a cleared editor because that is what they
      // asked for. `fromBriefResponse` below is the half that holds up this end of the contract.
      //
      // Under `copy` rather than a new top-level field because `BriefInput` has no first-class home
      // for them and `copy` is the opaque slot whose meaning — "the creative this brief generated" —
      // these fit; the same reasoning `targeting` carries for the planning fields.
      googleCallouts: brief.googleCallouts ?? null,
      googleSitelinks: brief.googleSitelinks ?? null,
      googleStructuredSnippets: brief.googleStructuredSnippets ?? null,
      // Stored beside them, and read back on the same `null`-is-absent rule, though nothing here
      // CLEARS an editor: the Optimize tab's negative-keyword editor opens pre-filled from this
      // list, and an absent or empty one simply leaves it blank, as it was before this field.
      negativeKeywords: brief.negativeKeywords ?? null,
    },
    keywords: brief.keywords,
    targeting: {
      campaignGoal: brief.campaignGoal,
      totalBudget: brief.totalBudget,
      hsUtm: brief.hsUtm,
    },
  };
}

/**
 * The brief fields a stored row holds a value for (#7313): those `read` holds (`definedFields`), plus every value the
 * defensive reading dropped: a typed copy, Google extension or negative-keyword list in `copy`, a goal, budget or UTM
 * token in `targeting`, and a non-empty keyword list. A merge must not treat a value this build cannot parse as absent
 * and write over it unconfirmed.
 */
function storedBriefFields(read: CampaignBriefOutput, stored: CampaignServiceBrief): ReadonlySet<keyof CampaignBriefOutput> {
  const fields = new Set(definedFields(read));
  const present = (value: unknown): boolean => value !== undefined && value !== null;
  const storedCopy = asRecord(stored.copy) ?? {};
  for (const [field, key] of CAMPAIGN_BRIEF_STORED_COPY_FIELDS) {
    if (present(storedCopy[key])) fields.add(field);
  }
  const storedTargeting = asRecord(stored.targeting) ?? {};
  for (const field of ['campaignGoal', 'totalBudget', 'hsUtm'] as const) {
    if (present(storedTargeting[field])) fields.add(field);
  }
  if (Array.isArray(stored.keywords) && stored.keywords.length > 0) fields.add('keywords');
  return fields;
}

/**
 * `input` with every field the merge kept from `base` put back as `stored` holds it (#7313).
 *
 * `mergeBriefPlatforms` keeps a field by passing the base's own value through, so identity with `base` is what marks
 * one as kept. `fromBriefResponse` reads the stored row defensively (malformed variants dropped, unknown keys and
 * planning fields it does not model left out), so writing its reading back would quietly lose those; the stored
 * value is written instead. Unknown `copy` and `targeting` keys always survive. `replaced` names the typed copy the merge
 * replaced whole: both sides can be absent there (the stored one unparsed), and it is not restored.
 */
function storedWhereKept(
  input: CampaignServiceBriefInput,
  merged: CampaignBriefOutput,
  base: CampaignBriefOutput,
  stored: CampaignServiceBrief,
  replaced: ReadonlySet<keyof CampaignBriefOutput>
): CampaignServiceBriefInput {
  const storedCopy = asRecord(stored.copy) ?? {};
  const storedTargeting = asRecord(stored.targeting) ?? {};
  const copy: Record<string, unknown> = { ...storedCopy, ...asRecord(input.copy) };
  for (const [field, key] of CAMPAIGN_BRIEF_STORED_COPY_FIELDS) {
    // A typed copy the merge replaced stays as written, even where the reader could not parse the stored one.
    if (merged[field] === base[field] && key in storedCopy && !replaced.has(field)) copy[key] = storedCopy[key];
  }
  const targeting: Record<string, unknown> = { ...storedTargeting };
  for (const field of ['campaignGoal', 'totalBudget', 'hsUtm'] as const) {
    if (merged[field] !== base[field]) targeting[field] = merged[field];
  }
  const keptEvent = merged.eventDetails === base.eventDetails;
  // The stored list first, unknown ids included: `fromBriefResponse` drops ids this build does not recognise, and a
  // merge must not remove a platform whose copy it keeps.
  const platforms = [...new Set([...(stored.platforms ?? []), ...(input.platforms ?? [])])];
  return {
    ...input,
    platforms,
    url: keptEvent ? stored.url : input.url,
    event_details: keptEvent ? (asRecord(stored.event_details) ?? undefined) : input.event_details,
    keywords: merged.keywords === base.keywords ? stored.keywords : input.keywords,
    copy,
    targeting,
  };
}

/**
 * The event name campaign-service composes a create's names from, read off a stored brief the way
 * `decodeBriefFields` (`internal/dispatch/reddit.go`, v1.0.31) reads it: `event_details`, then `copy`;
 * in each, the trimmed `eventName`, else the trimmed `name`, else the raw `name`, each only while
 * nothing earlier has set a value. A blob that is not an object, or whose `eventName`, `name`,
 * `registrationUrl` or `hsToken` is neither a string nor null, fails Go's decode and is skipped
 * whole. Keys match ignoring case, as `encoding/json` matches them, and a later key wins.
 *
 * Returned untrimmed, as Go keeps it, which differs from trimmed only for a whitespace-only `name`,
 * a brief upstream then refuses outright. `fromBriefResponse` reads `event_details.name` only, so its
 * name can differ from this one, and this one is what the Google ad group names are built on.
 */
export function briefDispatchEventName(found: Pick<CampaignServiceBrief, 'event_details' | 'copy'>): string {
  let eventName = '';
  for (const blob of [found.event_details, found.copy]) {
    if (blob === undefined) continue;
    const fields = goBriefFields(blob);
    if (fields === null) continue;
    if (eventName === '') eventName = googleAdsTrimSpace(fields.eventName);
    if (eventName === '') eventName = googleAdsTrimSpace(fields.name);
    if (googleAdsTrimSpace(eventName) === '') eventName = fields.name;
  }
  return eventName;
}

/** The two name fields of `briefFields` as `json.Unmarshal` fills them, or `null` where it errors. */
function goBriefFields(blob: unknown): { eventName: string; name: string } | null {
  const fields = { eventName: '', name: '' };
  if (blob === null) return fields;
  if (typeof blob !== 'object' || Array.isArray(blob)) return null;
  for (const [key, value] of Object.entries(blob as Record<string, unknown>)) {
    const field = ['eventname', 'name', 'registrationurl', 'hstoken'].find((tag) => tag === key.toLowerCase());
    if (field === undefined || value === null) continue;
    if (typeof value !== 'string') return null;
    if (field === 'eventname') fields.eventName = value;
    if (field === 'name') fields.name = value;
  }
  return fields;
}

/**
 * Rebuild the UI's brief from a stored one — the exact inverse of `toBriefInput`.
 *
 * Returns `null` for a row this build cannot represent, which the caller reports as
 * `unreadable`. Everything here is defensive because the four fields it reads are `Any`
 * upstream: the service validated none of them on the way in, so a value coming back is not
 * evidence of its shape. It may also have been written by an OLDER build of this file.
 *
 * The line between "coerce" and "give up" is drawn at what the Implementation tab requires.
 * `eventDetails` is non-optional on `CampaignBriefOutput` and every tab reads off it, so a row
 * without a usable one is genuinely unopenable — that is the only `null` this returns for a
 * brief that came from this UI. A missing keyword list, on the other hand, costs the user a
 * section, not the brief, so it degrades to `[]`.
 *
 * The other `null` is `program_type`: the service's enum has `membership`, `CampaignProgramType`
 * does not, and the whole page is built around the two it has. Silently rendering a membership
 * brief as an events one would show the wrong labels, the wrong URL help and the wrong goal
 * list for a brief someone else's client wrote. Unreachable from here today — `toBriefInput`
 * can only ever send `events` or `education` — which is exactly why it must not be assumed.
 */
export function fromBriefResponse(found: CampaignServiceBrief): CampaignBriefOutput | null {
  // The top-level `event_slug` participates in the identity check, not only in constructing the
  // result below. It is the REQUIRED, authoritative key — the one this row was retrieved by — so
  // a blob carrying neither name nor slug is still identifiable when the column has one. Checking
  // the blob alone reported `{ event_slug: 'event-a', event_details: { city: 'Paris' } }` as
  // unreadable, discarding a brief the Implementation tab could name perfectly well.
  const eventDetails = asEventDetails(found.event_details, asText(found.event_slug));
  if (eventDetails === null) {
    return null;
  }

  // The top-level `url` wins over the one inside the opaque `event_details` blob, mirroring the
  // write: `toBriefInput` sends `url: brief.eventDetails?.registrationUrl`, so the first-class
  // field is the one campaign-service is guaranteed to hold. `event_details` is opaque JSON the
  // service stores without interpreting, so a brief written by any other client may carry the
  // destination ONLY in `url` — reading just the blob would drop the registration URL from an
  // otherwise valid brief, and the Implementation tab would restore a campaign pointing nowhere.
  const registrationUrl = asText(found.url) || eventDetails.registrationUrl;

  // Same precedence for the slug, and here the first-class field is not merely guaranteed —
  // it is the REQUIRED key this brief was found by (`Brief` declares event_slug required;
  // find-brief matches on it). The copy inside the opaque `event_details` blob is whatever
  // the writing client happened to nest there, so a brief written by anything other than
  // this adapter may carry the authoritative slug ONLY at the top level. Preferring the blob
  // would rebuild a brief whose slug disagrees with the key it was just retrieved with.
  const eventSlug = asText(found.event_slug) || eventDetails.slug;

  if (found.program_type !== 'events' && found.program_type !== 'education') {
    return null;
  }

  const copy = asRecord(found.copy) ?? {};
  const targeting = asRecord(found.targeting) ?? {};

  // Narrowed against the union rather than passed through: an unknown platform id reaches a
  // template that indexes icon and label maps by it, and renders blank rather than erroring.
  //
  // Narrowed to `CampaignPlatform`, NOT `CampaignAnyPlatform`, deliberately: this feeds the PAID
  // planner's channel selection, and `hubspot` is not one of its channels. That means a stored
  // email brief's `hubspot` is filtered out here and — because of the guard below — would read as
  // UNREADABLE rather than as an email brief.
  //
  // No client sends such a brief TODAY (the email planner omits `platforms`), but that is a client
  // guarantee and this is a server reading whatever campaign-service stored, so it does not bound
  // what can arrive — the same reasoning `campaign-proxy.service.ts` applies to its own inputs.
  // The case is deferred rather than dismissed: restoring an email brief needs a different shape,
  // not a wider filter here, and widening this one would hand `hubspot` to a paid channel picker
  // that has no such channel. That is LFXV2-3224's to solve deliberately.
  const selectedPlatforms = (found.platforms ?? []).filter((p): p is CampaignPlatform => CAMPAIGN_PLATFORMS.some((o) => o.id === p));

  // A stored brief that names platforms, none of which this build recognises, is UNREADABLE —
  // not a brief with no platforms. `populateFromBrief` applies the selection only when it is
  // non-empty (`if (brief.selectedPlatforms?.length)`), so an empty array leaves its default of
  // `google-ads` standing: a Reddit-only brief would restore as a Google Ads campaign, with the
  // user's real choice silently replaced by one they never made. Reporting it unreadable puts
  // that in front of them instead.
  //
  // Only when platforms were STORED. A brief that genuinely lists none is a different case and
  // stays readable — nothing is being contradicted, and the default is then the ordinary one.
  if ((found.platforms ?? []).length > 0 && selectedPlatforms.length === 0) {
    return null;
  }

  return {
    eventDetails: { ...eventDetails, slug: eventSlug, registrationUrl },
    programType: found.program_type as CampaignProgramType,
    selectedPlatforms,
    structuredCopy: asStructuredCopy(copy['structured']),
    // Each platform requires exactly the string fields ITS variant interface declares, because
    // those are the ones consumers dereference without checking:
    //   LinkedIn — `variant.introText.length` (implementation-tab.component.html:338)
    //   Meta     — `v.primaryText.trim()` and `v.headline.trim()` (…component.ts)
    // Requiring only the shared `headline` was not enough, and a per-platform list that is not
    // the interface's own field set is a claim that goes stale the moment a field is added.
    linkedInCopy: asVariantCopy<LinkedInBriefCopy>(copy['linkedIn'], LINKEDIN_VARIANT_FIELDS),
    redditCopy: asVariantCopy<RedditBriefCopy>(copy['reddit'], REDDIT_VARIANT_FIELDS),
    metaCopy: asVariantCopy<MetaBriefCopy>(copy['meta'], META_VARIANT_FIELDS),
    keywords: asKeywords(found.keywords),
    // `undefined` rather than `[]` for anything that is not an array, which is what makes a brief
    // written before extension generation shipped restore as ABSENT instead of as an empty list —
    // see the write side for why the Implementation tab needs those to stay distinguishable.
    googleCallouts: asCallouts(copy['googleCallouts']),
    googleSitelinks: asSitelinks(copy['googleSitelinks']),
    googleStructuredSnippets: restoreGoogleStructuredSnippets(copy['googleStructuredSnippets']),
    negativeKeywords: asNegativeKeywords(copy['negativeKeywords']),
    campaignGoal: CAMPAIGN_GOALS.some((o) => o.id === targeting['campaignGoal']) ? (targeting['campaignGoal'] as CampaignGoal) : null,
    totalBudget: typeof targeting['totalBudget'] === 'number' && Number.isFinite(targeting['totalBudget']) ? targeting['totalBudget'] : null,
    hsUtm: typeof targeting['hsUtm'] === 'string' ? targeting['hsUtm'] : null,
    // Read from the COLUMN, not from `targeting`. An earlier revision stored it in that free-form
    // blob to avoid a migration, which kept it invisible to the storage key — so one event could
    // hold only one brief. Validated against the union rather than cast, for the reason
    // `campaignGoal` above is: this value decides which surface may open the row, so an
    // unrecognised string must read as "no delivery type recorded" (paid, per the field's
    // contract) rather than as a surface matching nothing. Rows predating the field land here too.
    deliveryType: CAMPAIGN_DELIVERY_TYPES.find((d) => d.id === found.delivery_type)?.id,
    // Same shape as the line above, deliberately: `typeof` first, then membership. Relying on
    // `includes` alone to reject `undefined` works, but only by accident of `Array.includes`
    // returning false for it — and this is the presence-vs-value boundary this feature already got
    // wrong once. An absent stage and the empty string are different things upstream (`''` is the
    // PAID brief's real stage), so the check that distinguishes them should be explicit.
    // Either send surface's vocabulary: a survey brief's stage names its asset, and dropping it
    // here restored the row with no stage -- the identity it is stored under.
    emailStage: typeof found.stage === 'string' ? CAMPAIGN_SEND_STAGES.find((stage) => stage === found.stage) : undefined,
  };
}

/** A plain JSON object, or `null` for anything else — arrays and `null` included. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * `event_details` as a `CampaignEventDetails`, or `null` when there is nothing usable.
 *
 * Every field is coerced rather than required, because `CampaignEventDetails` is what the SCRAPE
 * produced and the scrape is best-effort — a brief saved from a page with no listed speakers has
 * an empty `speakers`, and a brief saved by an older build may not have `formatNotes` at all.
 * Rejecting those would report a perfectly good brief as unreadable.
 *
 * The one thing that IS required is a name or a slug. With neither, the object carries no
 * identity: the Implementation tab's campaign names are built from them, and the reload would
 * present an unnamed event the user cannot recognise as theirs.
 */
function asEventDetails(value: unknown, topLevelSlug: string): CampaignEventDetails | null {
  const details = asRecord(value);
  if (details === null) {
    return null;
  }

  const name = asText(details['name']);
  const slug = asText(details['slug']);
  // The top-level slug counts as identity: it is the required column this row was found by, so a
  // blob with neither name nor slug is unidentifiable only when that column is empty too.
  if (name.trim().length === 0 && slug.trim().length === 0 && topLevelSlug.trim().length === 0) {
    return null;
  }

  // Coerced by the SHARED helper, not a second allow-list here. A write path that spreads and a
  // read path that allow-lists diverge by construction: the previous local literal silently
  // stopped carrying `heroImageUrl` and `sponsors`, so a reloaded brief lost the hero and logo
  // modules. One conversion, used by both the client and this reader, cannot drift that way.
  return coerceCampaignEventDetails(details);
}

/**
 * One of the three per-platform copy blocks, or `undefined` when it is absent or unusable.
 *
 * `variants` is the discriminator: all three types have one, every consumer iterates it, and a
 * block without it would reach a template that does `@for (v of copy.variants)`. Their INNER
 * shape is mostly not validated — restating the generator's schema here would put it in a second
 * place — but every ARRAY field is coerced, because those are not merely rendered. An earlier
 * version of this comment claimed a missing field is "a blank line rather than a crash"; that
 * holds for text, and does not hold for a field a consumer calls `.map()` or `.length` on.
 * `populateFromBrief` assigns `recommendedGeoTargets` straight into a signal whose type says
 * `LinkedInGeoTarget[]`, and `canSubmit` then maps over it — so a stored block without that key
 * throws on Restore rather than showing a gap.
 *
 * Coercing to `[]` rather than rejecting the block: an absent array is a brief saved before that
 * field existed, which is ordinary, and an empty list renders as "none selected" — the truthful
 * answer. Rejecting would turn a readable brief into `unreadable` over a field the user may not
 * even use.
 *
 * `undefined` and not `null`: all three are optional on `CampaignBriefOutput`, and absent is
 * exactly what a brief generated for a different platform set looks like.
 */
/**
 * Keep only the ELEMENTS whose type the consumers actually dereference.
 *
 * Checking that a field is an array is not enough to make it safe to cast. These blocks come out
 * of campaign-service's opaque `Any` columns, which nothing validates on the way in, so an older
 * or hand-edited row can hold `[null]` as easily as objects — and the Implementation tab
 * dereferences elements directly (`v.primaryText.trim()` at implementation-tab.component.ts,
 * `g.urn` at :243), so one bad element crashes Restore rather than degrading it.
 *
 * The element type differs BY FIELD and getting that backwards is its own bug: `variants` and
 * `recommendedGeoTargets` hold objects, while the other seven recommendation fields are
 * `string[]`. Filtering the string fields for objects would silently empty every restored
 * keyword, skill and subreddit — a worse outcome than the crash, because it looks like success.
 *
 * Bad elements are DROPPED rather than failing the whole block: one unusable element carries no
 * recoverable content while the rest of the brief still does, and an empty array is what an
 * absent field already produces and what the consumers already handle
 * (`variants().length === 0` disables submit).
 */
/**
 * The snake_case per-platform blocks the Implementation tab actually restores from.
 *
 * This is the path this app's OWN round-trip takes, and it was the one left unhardened. Planning's
 * Proceed emits `structuredCopy` and never sets `metaCopy`/`redditCopy`, and
 * `populateFromBrief` reads `structuredCopy['meta_ads']` FIRST and only falls back to the
 * camelCase blocks — so every element guard added to `asVariantCopy` sat on a branch that this
 * app's own briefs never reach.
 *
 * The dereferences are the same shape as the camelCase side, on differently-named fields:
 * `v.primary_text` (implementation-tab.component.ts) on Meta variants, and Reddit variants
 * cast straight into a typed signal the template then reads. A `null` element throws.
 *
 * Unknown keys are preserved untouched: this blob is opaque and another client may store blocks
 * this build does not render, so dropping them would lose content the next writer still owns.
 */
function asStructuredCopy(value: unknown): Record<string, unknown> | null {
  const structured = asRecord(value);
  if (structured === null) {
    return null;
  }
  const cleaned: Record<string, unknown> = { ...structured };
  for (const [key, required] of STRUCTURED_VARIANT_BLOCKS) {
    const block = asRecord(cleaned[key]);
    if (block === null) {
      continue;
    }
    cleaned[key] = { ...block, variants: objectElementsWith(block['variants'], required) };
  }
  for (const [key, fields] of STRUCTURED_STRING_LISTS) {
    const block = asRecord(cleaned[key]);
    if (block === null) {
      continue;
    }
    const coerced: Record<string, unknown> = { ...block };
    for (const field of fields) {
      if (field in coerced) {
        coerced[field] = stringElements(coerced[field]);
      }
    }
    cleaned[key] = coerced;
  }
  return cleaned;
}

/**
 * Which snake_case block carries variants, and the fields its consumer dereferences.
 *
 * `google_search` is absent deliberately: it has no variants array, only `headlines` and
 * `descriptions`, which are string lists handled below.
 */
const STRUCTURED_VARIANT_BLOCKS: readonly (readonly [string, readonly string[]])[] = [
  ['meta_ads', ['primary_text', 'headline']],
  ['reddit_promoted', ['headline']],
];

/**
 * The string-list fields inside structured blocks, by block.
 *
 * `google_search.headlines` reaches a `for...of` in `populateFromBrief`
 * (implementation-tab.component.ts), so a stored `42` throws "is not iterable" rather than
 * degrading — a different failure from the variant case, and one the variant filter does not
 * touch. The others are cast straight into typed signals the template iterates.
 */
const STRUCTURED_STRING_LISTS: readonly (readonly [string, readonly string[]])[] = [
  ['google_search', ['headlines', 'descriptions', 'recommended_geos']],
  ['meta_ads', ['recommended_geos']],
  ['reddit_promoted', ['recommended_subreddits', 'recommended_interests', 'recommended_keywords', 'recommended_geos']],
];

/**
 * The required string fields of each platform's variant interface.
 *
 * Typed as `(keyof X)[]` so adding a required string to the interface without adding it here is a
 * COMPILE error rather than a crash on someone's Restore — the failure mode the first version of
 * this filter had, where object-ness alone let `{}` through and `v.primaryText.trim()` threw.
 */
const LINKEDIN_VARIANT_FIELDS: readonly (keyof LinkedInCreativeVariant)[] = ['introText', 'headline'];
const REDDIT_VARIANT_FIELDS: readonly (keyof RedditAdVariant)[] = ['headline'];
const META_VARIANT_FIELDS: readonly (keyof MetaAdVariant)[] = ['primaryText', 'headline'];

function objectElements(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((el): el is Record<string, unknown> => asRecord(el) !== null) : [];
}

/**
 * Object elements that actually carry the string fields the consumers dereference.
 *
 * Object-ness alone is not enough, which the first version of this filter got wrong: a stored
 * `{}` is a plain object, survives `objectElements`, and is then cast to `MetaAdVariant` — where
 * `canSubmit` calls `v.primaryText.trim()` (implementation-tab.component.ts) and throws. The
 * same holds for a geo target with no `urn` (`hasPlatformConfig`).
 *
 * Requiring the fields the consumer READS is the check that matches the hazard. An element
 * missing them cannot be rendered or submitted, so dropping it loses nothing recoverable.
 */
function objectElementsWith(value: unknown, required: readonly string[]): Record<string, unknown>[] {
  return objectElements(value).filter((el) => required.every((k) => typeof el[k] === 'string'));
}

function stringElements(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((el): el is string => typeof el === 'string') : [];
}

function asVariantCopy<T>(value: unknown, variantRequiredFields: readonly string[]): T | undefined {
  const block = asRecord(value);
  if (block === null || !Array.isArray(block['variants'])) {
    return undefined;
  }
  const coerced: Record<string, unknown> = { ...block };
  // `variants` is NOT in VARIANT_COPY_ARRAY_FIELDS — that list is the RECOMMENDATION fields — so
  // it is filtered explicitly here. It is also the field the crash reports named.
  // Which fields are required depends on the PLATFORM, because the dereferences do. `canSubmit`
  // reads `v.primaryText.trim()` on Meta variants (implementation-tab.component.ts), so a
  // Meta variant carrying only `headline` still throws — requiring the shared field alone was not
  // enough, and reasoning that such a variant "has nothing to submit anyway" missed that the
  // dereference happens BEFORE any such judgement.
  coerced['variants'] = objectElementsWith(coerced['variants'], variantRequiredFields);
  for (const key of VARIANT_COPY_ARRAY_FIELDS) {
    coerced[key] = key === 'recommendedGeoTargets' ? objectElementsWith(coerced[key], ['urn']) : stringElements(coerced[key]);
  }
  return coerced as T;
}

/**
 * The array-valued fields across the three per-platform copy blocks.
 *
 * Listed rather than derived, because the type system cannot enumerate keys of an interface at
 * runtime — but the list must be COMPLETE, and the first version of it was not: it named four
 * fields and missed `recommendedGeos`, `recommendedGroups`, `recommendedJobFunctions` and
 * `recommendedSkills`, each of which is a `string[]` a consumer iterates. A partial list here
 * is worse than none, because it reads as exhaustive.
 *
 * Kept honest by `TestVariantCopyArrayFieldsCoversEveryArrayField`-style coverage in the spec,
 * which asserts every one of these coerces — add a field to either brief-copy interface and the
 * grep that finds `recommended*: string[]` should find it here too. Grouped by owning platform
 * so a new field lands beside its siblings; a key absent from a given platform's block is simply
 * coerced to `[]` there and never read.
 */
const VARIANT_COPY_ARRAY_FIELDS = [
  // LinkedIn (`LinkedInBriefCopy`)
  'recommendedGeoTargets',
  'recommendedJobFunctions',
  'recommendedSkills',
  'recommendedGroups',
  // Reddit (`RedditBriefCopy`)
  'recommendedSubreddits',
  'recommendedInterests',
  'recommendedKeywords',
  'recommendedGeos',
] as const;

/**
 * The keyword table, dropping entries that carry no term.
 *
 * `matchType` and `intentLevel` fall back to their broadest values rather than dropping the row:
 * they drive a filter chip and a sort, so a wrong one costs ordering, while a dropped keyword
 * costs the user research they already paid for.
 */
function asKeywords(value: unknown): CampaignKeyword[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.reduce<CampaignKeyword[]>((keywords, entry) => {
    const record = asRecord(entry);
    const term = asText(record?.['term']);
    if (record === null || term.trim().length === 0) {
      return keywords;
    }

    const matchType = record['matchType'];
    const intentLevel = record['intentLevel'];
    keywords.push({
      term,
      matchType: matchType === 'Exact' || matchType === 'Phrase' ? matchType : 'Broad',
      intentLevel: intentLevel === 'High' || intentLevel === 'Low' ? intentLevel : 'Medium',
      notes: asText(record['notes']),
    });
    return keywords;
  }, []);
}

/**
 * A stored negative-keyword suggestion list, or `undefined` when the field is absent or not an
 * array.
 *
 * Re-validated rather than trusted, and through the EDITOR'S own parser
 * ({@link parseNegativeKeywordInput}) rather than a reimplementation, because that is the thing
 * this list has to satisfy: a stored row can carry anything a past client wrote, and a suggestion
 * the editor would refuse the operator for typing must never arrive pre-filled in it. Google Ads'
 * 80-character cap is applied for the reason the generator applies it — the narrowest of the four
 * platforms, since the brief does not know which campaign these will be sent to — and the count is
 * bounded to what one request may carry.
 *
 * `undefined` and `[]` both leave the editor empty here, unlike {@link asCallouts}, where `[]` is
 * an operator-emptied list and clears an editor. Nothing is lost either way: the operator's own
 * text has never been stored in this field.
 */
function asNegativeKeywords(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const lines = value.filter((entry): entry is string => typeof entry === 'string');
  const { keywords } = parseNegativeKeywordInput(lines.join('\n'), MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH);
  return keywords.slice(0, MAX_NEGATIVE_KEYWORDS_PER_REQUEST);
}

/**
 * A stored callout list, or `undefined` when the field is absent or not an array.
 *
 * `undefined` and `[]` are NOT interchangeable here, unlike in `asKeywords` above: the
 * Implementation tab seeds `googleCallouts` on `!== undefined`, so returning `[]` for a brief
 * written before this feature existed would clear an editor rather than leave it untouched.
 *
 * A stored `[]` is a list the OPERATOR emptied. It reaches the row from one producer only —
 * `briefWithCarriedExtensions` on the client, which carries an emptied draft list forward — because
 * the generator yields its `callouts` event only when it shaped at least one entry, so a generation
 * that produced nothing writes no field at all. So `[]` returns as `[]` and re-clears the editor,
 * which is what the operator asked for, while the generation-produced-nothing and
 * written-before-this-feature cases both arrive as the `null` `toBriefInput` writes, restore as
 * absent, and leave the editor alone.
 *
 * Bounded and de-duplicated by the editor's own rules, so a row written by an older or foreign
 * client cannot open the editor holding a list it would refuse the operator for typing. Where the
 * generator's `shapeGoogleCallouts` (shared `campaign-google-extensions.utils`) DROPS an over-long entry, this one TRUNCATES it: there the entry is
 * one the model just produced and the next candidate can take its place, here it is one the
 * operator typed and the only alternative is losing it.
 */
function asCallouts(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const callouts: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const text = googleAdsBoundExtensionText(entry, GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES);
    if (text === '') {
      continue;
    }
    // Case-insensitive under Go's rules, matching the editor's own add-guard
    // (`googleAdsToLower(c) === key`): it refuses a second "Free Admission" for an existing
    // "free admission", so a restore that seeded both would leave the operator holding a pair
    // they could not have created.
    const key = googleAdsToLower(text);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    callouts.push(text);
    if (callouts.length === GOOGLE_ADS_MAX_CALLOUTS) {
      break;
    }
  }
  return callouts;
}

/** Hoisted out of {@link asSitelinks}' loop — one encoder for the whole module, not one per row. */
const SITELINK_URL_ENCODER = new TextEncoder();

/**
 * A stored sitelink list, or `undefined` when the field is absent or not an array.
 *
 * Held on the same `undefined`-vs-`[]` terms as {@link asCallouts}, and dropping an entry rather
 * than the list for anything unusable — a sitelink with no text, no servable destination, or a
 * `finalUrl` past the byte cap is one the operator could not have saved and campaign-service would
 * refuse.
 *
 * Every guard below is re-applied here because a stored list has three possible producers and only
 * one of them page-verified anything:
 *
 * - the GENERATOR, whose destinations came from `verifyPageLink` — every URL was fetched and found
 *   servable on the event's own page;
 * - this RESTORE path, whose output is only ever as good as the checks in this function, since what
 *   it reads is whatever the opaque `copy` blob holds;
 * - the CARRY (`briefWithCarriedExtensions` on the client), which re-persists the operator's EDITED
 *   list — vetted by the editor's add-guards alone, so a destination typed or pasted there was
 *   never fetched and is not known to resolve.
 *
 * So "this app only ever writes verified URLs" is not a premise this function may rest on, and the
 * value lands in an `href` the operator clicks and in an ad's destination.
 *
 * The two description lines are ALL-OR-NOTHING, as upstream requires: a lone `description1` is
 * dropped rather than carried, so the editor never opens on a pair that `googleads/assets.go`
 * would reject on dispatch.
 */
function asSitelinks(value: unknown): CampaignSitelink[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const sitelinks: CampaignSitelink[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const record = asRecord(entry);
    if (record === null) {
      continue;
    }

    const text = googleAdsBoundExtensionText(record['text'], GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES);
    // Trimmed with Go's space set, not JS's, for the same reason `text` above is: the editor's
    // `addGoogleSitelink` trims the destination with `googleAdsTrimSpace`, and the two disagree on
    // characters this field really can carry. JS `trim` leaves U+0085 in place, `new URL()` then
    // throws on it, and the guard below would drop a row the editor itself would accept.
    const finalUrl = googleAdsTrimSpace(asText(record['finalUrl']));
    // The same accept set the editor's add guard and the controller's dispatch refusal use, not a
    // scheme check: a stored row carrying embedded credentials, a `;` in its query or a stray `%`
    // parses fine under `new URL()` and is refused by `googleSitelinkUrlRefusal` at create. Seeding
    // it would open the editor holding a chip the operator cannot have typed and cannot submit, and
    // the only refusal they would ever see names a row they never added.
    if (text === '' || !isGoogleAdsServableUrl(finalUrl)) {
      continue;
    }
    // The byte cap is checked here and not only at dispatch, because the three other places that
    // know about it all sit AFTER this one: `addGoogleSitelink` refuses an over-long URL on the
    // add path, and the controller refuses the create. A restored row that skipped this would open
    // the editor holding a chip the operator cannot have typed and cannot submit — a dead end whose
    // only exit is deleting a row they did not add. Bytes, not runes: the limit is Google's and it
    // counts the encoded URL.
    if (SITELINK_URL_ENCODER.encode(finalUrl).length > GOOGLE_ADS_MAX_FINAL_URL_BYTES) {
      continue;
    }
    // Keyed on the LABEL, not the destination, because that is the editor's guard
    // (`googleAdsToLower(s.text)`) and upstream's: Google Ads refuses duplicate sitelink TEXT and
    // is indifferent to two labels sharing one URL, which a combined "venue and agenda" page
    // legitimately produces.
    const key = googleAdsToLower(text);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const description1 = googleAdsBoundExtensionText(record['description1'], GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES);
    const description2 = googleAdsBoundExtensionText(record['description2'], GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES);
    const descriptions = description1 !== '' && description2 !== '' ? { description1, description2 } : {};

    sitelinks.push({ text, finalUrl, ...descriptions });
    if (sitelinks.length === GOOGLE_ADS_MAX_SITELINKS) {
      break;
    }
  }
  return sitelinks;
}

/**
 * Whether a 404's body is campaign-service's own typed not-found rather than someone else's 404.
 *
 * Its Goa `not-found-error` requires both `code` and `message` as strings, and the service
 * populates `code` with the literal `"404"`. Anything that fails this test — a null body from a
 * plain-text Traefik 404, or a differently shaped JSON error from another hop — is NOT evidence
 * that the job is gone. Exported for the spec.
 */
export function isCampaignServiceNotFound(errorBody: unknown): boolean {
  if (typeof errorBody !== 'object' || errorBody === null) {
    return false;
  }
  const body = errorBody as { code?: unknown; message?: unknown };
  return body.code === '404' && typeof body.message === 'string';
}

/**
 * The warnings campaign-service attached to one platform result, reduced to non-blank strings and bounded.
 *
 * They are rendered as text in the UI, so only the shape is policed here: a non-array, a non-string element or a
 * blank one is dropped, duplicates are collapsed, and the count and each entry's length are capped so a malformed upstream response cannot
 * flood the banner.
 */
function cleanWarnings(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
    .map((entry) => entry.trim().slice(0, 500))
    .filter((entry, index, all) => all.indexOf(entry) === index) // the UI keys warnings by their text
    .slice(0, 10);
}

/**
 * Translate campaign-service's `job-poll-response` into the shape the poller expects.
 *
 * This is NOT a pass-through, and the difference matters more than it looks. The Angular
 * poller terminates on `takeWhile((s) => s.status === 'running', true)`
 * (`campaign.service.ts`), so the status vocabulary is load-bearing:
 *
 *   - `queued` is the state a job is in for its first tick. Forwarded raw it is not
 *     `'running'`, so the poll STOPS on the first response and the UI reports a finished
 *     create with no campaigns — for a job that has not started yet.
 *   - `succeeded` forwarded raw is likewise not `'running'`, and `takeWhile`'s inclusive form
 *     emits that final value before completing — so the poll ends promptly, but on a status
 *     `getCreateResult` matches none of its arms. It falls through to the last `throw` and
 *     reports "Campaign creation is taking longer than expected" for a job that finished
 *     immediately and successfully. The failure is not a hang; it is a completed create
 *     reported as a timeout, with the campaigns it made never rendered.
 *
 * Both failures are silent, which is why the mapping is explicit and tested rather than
 * inferred. `partial` maps to `done`: some platforms succeeded, and each platform's own `ok`
 * flag carries the per-platform truth, so reporting the JOB as failed would hide the
 * campaigns that were really created.
 */
export function adaptJobPollResponse(response: CampaignServiceJobPollResponse): CampaignJobStatus {
  // Stays `undefined` when campaign-service sent no `result` — it is NOT defaulted to `[]`.
  // An empty array would assert "the job reported on zero platforms", which is a different
  // claim from "the job reported nothing yet"; the poller reaches here for terminal states
  // that legitimately carry no result (a job that failed before dispatch). The component
  // coalesces to `[]` at the point of rendering, where the distinction no longer matters.
  const platformResults: CampaignPlatformResult[] | undefined = response.result?.map((r) => {
    const warnings = cleanWarnings(r.warnings);
    // lfx-v2-campaign-service#722: read only beside `reused`, so a stray field on a created campaign is never shown.
    const reusedCampaign = r.reused === true ? campaignReusedCampaignFacts(r.reused_campaign) : undefined;
    return {
      platform: r.platform,
      ok: r.ok,
      campaignId: r.campaign_id,
      hubspotUrl: r.hubspot_url,
      ...(warnings.length > 0 ? { warnings } : {}),
      error: r.error,
      // lfx-v2-campaign-service#453. Copied only when sent, so an older service's result is unchanged.
      ...(r.reused === true ? { reused: true } : {}),
      ...(reusedCampaign ? { reusedCampaign } : {}),
      ...(typeof r.slot_version === 'number' ? { slotVersion: r.slot_version } : {}),
      ...(typeof r.variant === 'string' && r.variant !== '' ? { variant: r.variant } : {}),
      ...(r.funnel_stage ? { funnelStage: r.funnel_stage } : {}),
      ...(r.tactic ? { tactic: r.tactic } : {}),
    };
  });

  switch (response.status) {
    case 'queued':
    case 'running':
      return { status: 'running' };
    case 'succeeded':
    case 'partial':
      return { status: 'done', platformResults, error: response.error };
    case 'failed':
      return { status: 'error', platformResults, error: response.error ?? 'campaign creation failed' };
    default:
      // An unrecognised status is a contract change, not a terminal state. Reporting it as
      // `done` would claim campaigns exist that nobody verified; `error` at least stops the
      // poll and says so out loud.
      return { status: 'error', error: `unrecognised job status '${response.status}' from campaign-service` };
  }
}
