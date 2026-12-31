// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaAudienceDimension } from './campaign-meta-audience.interface';
import type { LINKEDIN_AUDIENCE_WINDOWS, TWITTER_AUDIENCE_WINDOWS } from '../constants/campaign-optimize.constants';
import type {
  CampaignAdReviewBadge,
  CampaignMetricsWindow,
  CampaignServiceCampaign,
  CampaignServiceCampaignRef,
  MicrosoftKeywordsWindow,
} from './campaign.interface';
import type { TagSeverity } from './components.interface';

// ---------------------------------------------------------------------------
// Optimize-tab reads and levers proxied to lfx-v2-campaign-service
//
// The `CampaignService*` response types below are campaign-service WIRE shapes (snake_case, as its
// Goa design publishes them) and the BFF passes them through unchanged, like
// `CampaignServiceAudience` for Google Ads. The `*Request` types are what the browser sends the BFF
// (camelCase, like `CampaignBudgetUpdateRequest`); the BFF maps them onto the wire.
// ---------------------------------------------------------------------------

/** One campaign under its brief, as every per-campaign campaign-service route addresses it. */
export interface CampaignServiceCampaignTarget {
  projectSlug: string;
  briefId: string;
  campaignId: string;
}

/** A per-platform audience read the BFF proxies (campaign-service's own platform path segment). */
export type CampaignAudiencePlatform = 'meta-ads' | 'twitter-ads' | 'microsoft-ads' | 'reddit-ads' | 'linkedin-ads';

/** The reporting windows the X audience read accepts. */
export type TwitterAudienceWindow = (typeof TWITTER_AUDIENCE_WINDOWS)[number];

/** The reporting windows the Reddit audience read accepts (the Microsoft set). */
export type RedditAudienceWindow = MicrosoftKeywordsWindow;

/** One Meta audience bucket (`meta-ads-audience-bucket`). Age/gender fields and placement fields are exclusive by `dimension`. */
export interface CampaignServiceMetaAdsAudienceBucket {
  dimension: MetaAudienceDimension;
  age?: string;
  gender?: string;
  publisher_platform?: string;
  platform_position?: string;
  /** Country, region, device and hour buckets only, as Meta sent it. An hour is in the ad account's time zone. */
  value?: string;
  impressions: number;
  clicks: number;
  /** Micro-units of `account_currency`; no FX conversion anywhere. */
  cost_micros: number;
  ctr: number;
}

/** `meta-ads-audience`: every breakdown asked for, or a 503 — never some without the others. */
export interface CampaignServiceMetaAdsAudience {
  window: CampaignMetricsWindow;
  buckets: CampaignServiceMetaAdsAudienceBucket[];
  bucket_count: number;
  /** ABSENT when no bucket was returned. */
  account_currency?: string;
}

/** One X audience bucket (`twitter-ads-audience-bucket`). */
export interface CampaignServiceTwitterAdsAudienceBucket {
  dimension: 'age' | 'gender' | 'platform';
  value: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  ctr: number;
}

/** `twitter-ads-audience`. Days are on the ad ACCOUNT's calendar, not UTC. */
export interface CampaignServiceTwitterAdsAudience {
  window: TwitterAudienceWindow;
  buckets: CampaignServiceTwitterAdsAudienceBucket[];
  bucket_count: number;
  /** ABSENT when X was not contacted. */
  account_currency?: string;
  /** True when a dimension's rows carried no measurement at all: its zeros are not observations. */
  all_counters_null: boolean;
}

/** One Microsoft audience bucket (`microsoft-ads-audience-bucket`): one per (age group, gender). */
export interface CampaignServiceMicrosoftAdsAudienceBucket {
  age_group: string;
  gender: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  ctr: number;
}

/** `microsoft-ads-audience`, served from the last finished asynchronous report. */
export interface CampaignServiceMicrosoftAdsAudience {
  window: MicrosoftKeywordsWindow;
  buckets: CampaignServiceMicrosoftAdsAudienceBucket[];
  bucket_count: number;
  /** When the served report was requested. ABSENT when no finished report covers every campaign. */
  metrics_as_of?: string;
  metrics_pending: boolean;
  data_incomplete: boolean;
}

/**
 * A Reddit audience breakdown campaign-service reads (`dimensions`): gender, country and community by default;
 * placement, region, dma and interest behind its `REDDIT_AUDIENCE_EXTRA_DIMENSIONS_ENABLED` (#866); and date, a daily
 * trend, behind `REDDIT_AUDIENCE_DATE_DIMENSION_ENABLED` (#879); and ad_group and ad, one bucket per ad group or ad with
 * its Reddit id as the value, behind `REDDIT_AUDIENCE_AD_DIMENSIONS_ENABLED` (#890). A switched-off one is refused with a 400.
 */
export type RedditAudienceDimension = 'gender' | 'country' | 'community' | 'placement' | 'region' | 'dma' | 'interest' | 'date' | 'ad_group' | 'ad';

/** The Reddit audience panel's breakdown sets (`REDDIT_AUDIENCE_BREAKDOWN_OPTIONS`). */
export type RedditAudienceBreakdown = 'audience' | 'location' | 'interest' | 'trend' | 'ads';

/** One set of Reddit breakdowns the audience panel reads together (at most 3, campaign-service's cap). */
export interface RedditAudienceBreakdownOption {
  value: RedditAudienceBreakdown;
  label: string;
  /** The `dimensions` to send; empty sends none, so campaign-service reads its default three. */
  dimensions: readonly RedditAudienceDimension[];
}

/** One Reddit audience bucket (`reddit-ads-audience-bucket`, campaign-service #306). No age dimension: Reddit has none. */
export interface CampaignServiceRedditAdsAudienceBucket {
  dimension: RedditAudienceDimension;
  /** ABSENT when Reddit reported an explicit null: unattributed traffic, not a read failure. Never absent for date. */
  value?: string;
  /** Date buckets only (#879): the UTC day, `YYYY-MM-DD`. Date buckets arrive oldest first, and a day with no delivery is absent. */
  date?: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  ctr: number;
}

/** `reddit-ads-audience`: every requested breakdown, or a 503. Spend is in the account's own (unreported) currency. */
export interface CampaignServiceRedditAdsAudience {
  window: RedditAudienceWindow;
  buckets: CampaignServiceRedditAdsAudienceBucket[];
  /**
   * Added by the BFF, never sent by campaign-service: whether this deployment reads results by ad group and by ad
   * (`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_RESULTS`, #7494). The panel offers that breakdown set only when true.
   */
  adResultsEnabled?: boolean;
  bucket_count: number;
}

/** The LinkedIn professional-demographic pivots the LinkedIn audience read returns. */
export type LinkedInAudienceDimension = 'job_function' | 'seniority' | 'industry' | 'company_size' | 'country';

/** The reporting windows the LinkedIn audience read accepts. */
export type LinkedInAudienceWindow = (typeof LINKEDIN_AUDIENCE_WINDOWS)[number];

/**
 * One LinkedIn audience bucket (`linkedin-ads-audience-bucket`, campaign-service
 * `design/linkedin_audience.go`): one pivot value's counters, summed across the project's own
 * campaigns. Every counter is APPROXIMATE (LinkedIn's privacy approximation).
 */
export interface CampaignServiceLinkedInAdsAudienceBucket {
  dimension: LinkedInAudienceDimension;
  /** LinkedIn's pivot value VERBATIM: a URN such as `urn:li:function:8`, never replaced by a name. */
  value: string;
  /**
   * LinkedIn's display name for an industry or country `value` (lfx-v2-campaign-service#887). ABSENT on the other
   * dimensions, while campaign-service's `LINKEDIN_ADS_AUDIENCE_VALUE_NAMES_ENABLED` is off, when LinkedIn does not name
   * the URN, or when its lookup failed.
   */
  value_name?: string;
  impressions: number;
  clicks: number;
  /** Micro-units of the ad account's own currency (`costInLocalCurrency`), named by the read's `account_currency`. */
  cost_micros: number;
  ctr: number;
}

/** `linkedin-ads-audience`: all five pivots, or a 503. */
export interface CampaignServiceLinkedInAdsAudience {
  window: LinkedInAudienceWindow;
  buckets: CampaignServiceLinkedInAdsAudienceBucket[];
  bucket_count: number;
  /** The ad account's ISO 4217 code (#825). ABSENT when LinkedIn was not contacted or the currency could not be read. */
  account_currency?: string;
  /** Always true: every counter is an estimate, privacy-thresholded and delayed 12-24 hours. */
  approximate: boolean;
}

/** Each audience platform's wire result. */
export interface CampaignServicePlatformAudienceMap {
  'meta-ads': CampaignServiceMetaAdsAudience;
  'twitter-ads': CampaignServiceTwitterAdsAudience;
  'microsoft-ads': CampaignServiceMicrosoftAdsAudience;
  'reddit-ads': CampaignServiceRedditAdsAudience;
  'linkedin-ads': CampaignServiceLinkedInAdsAudience;
}

/** Any one platform's audience read. */
export type CampaignServicePlatformAudience = CampaignServicePlatformAudienceMap[CampaignAudiencePlatform];

/** `match` and `diverged` need both sides read; `unknown` is never folded into either. */
export type CampaignSettingsComparison = 'match' | 'diverged' | 'unknown';

/** One compared setting (`campaign-settings-field`). */
export interface CampaignServiceSettingsField {
  field: string;
  /** What the row recorded (what dispatch ASKED FOR). ABSENT when it records nothing. */
  recorded?: string;
  /** What the platform holds now. ABSENT when the platform did not return the field. */
  upstream?: string;
  comparison: CampaignSettingsComparison;
}

/** `campaign-settings-readback`: a live, never-persisted comparison of the row against the platform. */
export interface CampaignServiceSettingsReadback {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  read_at: string;
  fields: CampaignServiceSettingsField[];
  diverged_count: number;
  unknown_count: number;
}

/** A Meta ad set's status in Meta's vocabulary, as `toggle-meta-ad-set-status` accepts it. */
export type MetaAdSetStatus = 'ACTIVE' | 'PAUSED';

/** One Meta ad set (`meta-ad-set`). */
export interface CampaignServiceMetaAdSet {
  id: string;
  /** false for an ad set that delivered in the window but the listing no longer returns. */
  listed: boolean;
  name?: string;
  /** Configured status (ACTIVE, PAUSED, DELETED, ARCHIVED). */
  status?: string;
  effective_status?: string;
  bid_strategy?: string;
  /** ABSENT when the ad set holds no budget of its own (Campaign Budget Optimization). */
  budget_type?: 'daily' | 'lifetime';
  /** Whole units of `currency`, two decimals. */
  budget_amount?: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  ctr: number;
  /** true for the ONE ad set this service created; only that one may be set ACTIVE here. */
  recorded: boolean;
  /**
   * true when this is the `recorded` ad set and campaign-service holds a DELIBERATE pause of it:
   * resuming the campaign then leaves it PAUSED. campaign-service's record, not Meta's (`status`
   * is Meta's). After a pause whose outcome was unconfirmed it is normally true but NOT guaranteed,
   * so it must be re-read; always false on an adopted campaign.
   */
  deliberately_paused: boolean;
  /** lfx-v2-campaign-service#919: what Meta says keeps the ad set from delivering. ABSENT when none, or from an older campaign-service. */
  issues?: CampaignServiceMetaDeliveryIssue[];
  /** lfx-v2-campaign-service#993. ABSENT when Meta reported none: only ACTIVE ad sets have one, and not on every ad account. */
  learning_phase?: CampaignServiceMetaLearningPhase;
}

/** A Meta ad set's learning phase (`meta-learning-phase`, #993). */
export interface CampaignServiceMetaLearningPhase {
  /** LEARNING, SUCCESS (left the phase) or FAIL (too few results to leave it), as Meta sent it. */
  status: string;
  /** Conversions since the last significant edit, which restarts the phase. ABSENT when Meta sent none, and on SUCCESS. */
  conversions?: number;
}

/** One `issues_info` entry of a Meta ad or ad set (`meta-delivery-issue`, #919). Texts are Meta's, bounded. */
export interface CampaignServiceMetaDeliveryIssue {
  error_code?: number;
  error_summary?: string;
  error_message?: string;
  /** HARD_ERROR (cannot deliver) or SOFT_ERROR (delivery limited). */
  error_type?: string;
  level?: string;
}

/** One `ad_review_feedback` entry of a Meta ad (`meta-ad-review-reason`, #919): `scope` is `global` or a placement. */
export interface CampaignServiceMetaAdReviewReason {
  scope: string;
  key: string;
  description?: string;
}

/** `meta-ad-sets`: one Meta campaign's ad sets, read live. */
export interface CampaignServiceMetaAdSets {
  campaign_id: string;
  platform_campaign_id: string;
  window: CampaignMetricsWindow;
  currency: string;
  read_at: string;
  ad_sets: CampaignServiceMetaAdSet[];
  ad_set_count: number;
}

/** One Meta ad under an ad set (`meta-ad`). Every descriptive field is absent when `listed` is false. */
export interface CampaignServiceMetaAd {
  id: string;
  /** false for an ad that delivered in the window but the listing did not return (deleted, archived, or past the cap). */
  listed: boolean;
  name?: string;
  /** Configured status (ACTIVE, PAUSED, DELETED, ARCHIVED). */
  status?: string;
  /** Effective status, verbatim (e.g. ADSET_PAUSED, PENDING_REVIEW, DISAPPROVED). */
  effective_status?: string;
  creative_id?: string;
  creative_name?: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  ctr: number;
  /**
   * true when this is an ad of the campaign's recorded ad set and campaign-service holds a
   * DELIBERATE pause of it (made through `toggle-meta-ad-status`): resuming the campaign then leaves
   * it PAUSED. campaign-service's record, not Meta's. Read three-valued: absent is unknown.
   */
  deliberately_paused?: boolean;
  /** #919: why Meta's review disapproved the ad. ABSENT when none, or from an older campaign-service. */
  review_reasons?: CampaignServiceMetaAdReviewReason[];
  /** #919: what Meta says keeps the ad from delivering. ABSENT on the same terms. */
  issues?: CampaignServiceMetaDeliveryIssue[];
  /**
   * #919: Meta's ad relevance rankings over the window, verbatim (e.g. ABOVE_AVERAGE, BELOW_AVERAGE_35, UNKNOWN).
   * ABSENT when Meta ranked nothing (too few impressions) or from an older campaign-service.
   */
  quality_ranking?: string;
  engagement_rate_ranking?: string;
  conversion_rate_ranking?: string;
}

/** `meta-ads`: the ads under ONE ad set of a Meta campaign, read live. The read changes nothing; `toggle-meta-ad-status` pauses or resumes one ad. */
export interface CampaignServiceMetaAds {
  campaign_id: string;
  platform_campaign_id: string;
  ad_set_id: string;
  window: CampaignMetricsWindow;
  currency: string;
  read_at: string;
  /** true when the ad LISTING passed its page cap: `ads` holds the ads read, not every ad. Delivery is never truncated. */
  truncated: boolean;
  ads: CampaignServiceMetaAd[];
  ad_count: number;
}

/**
 * `meta-ad-set-status-change`. `etag` is the campaign row's version: UNCHANGED for most changes,
 * but NEW when the call wrote or cleared the deliberate-pause record of the recorded ad set, so the
 * caller must adopt it for its next write on the row. The BFF fills it from the `ETag` header.
 */
export interface CampaignServiceMetaAdSetStatusChange {
  campaign_id: string;
  ad_set_id: string;
  requested_status: MetaAdSetStatus;
  previous_status?: string;
  /** ALREADY_IN_STATE means NOTHING was sent to Meta. */
  outcome: 'APPLIED' | 'ALREADY_IN_STATE';
  etag?: string;
}

/** Body of `POST /api/campaigns/:campaignId/meta-ad-sets/:adSetId/status?project=`. */
export interface MetaAdSetStatusRequest {
  briefId: string;
  status: MetaAdSetStatus;
  /** The campaign row's ETag, sent upstream as `If-Match`. */
  etag: string;
}

/** Arguments of `CampaignService.updateMetaAdSetStatus` on the client. */
export interface MetaAdSetStatusParams extends MetaAdSetStatusRequest {
  projectSlug: string;
  campaignId: string;
  adSetId: string;
}

/** The pause or resume of ONE ad (`toggle-meta-ad-status`): the ad-set lever's params plus the ad. */
export interface MetaAdStatusParams extends MetaAdSetStatusParams {
  adId: string;
}

/** The outcome of `toggle-meta-ad-status` (`meta-ad-status-change`). */
export interface CampaignServiceMetaAdStatusChange extends CampaignServiceMetaAdSetStatusChange {
  ad_id?: string;
}

/**
 * Response of `GET /api/campaigns/:campaignId/record?project=&briefId=`: the campaign row read from
 * campaign-service itself (not the asynchronous index), with its CURRENT ETag, plus whether this
 * deployment can service a pause/resume (`CampaignListResult.statusToggleEnabled`).
 */
export interface CampaignRecordResult {
  campaign: CampaignServiceCampaign;
  statusToggleEnabled: boolean;
}

/** A platform `adopt-campaign` may be asked for through the BFF. Google Ads joined with #7380. */
export type CampaignAdoptPlatform = 'microsoft-ads' | 'meta-ads' | 'reddit-ads' | 'twitter-ads' | 'linkedin-ads' | 'google-ads';

/** Body of `POST /api/campaigns/adopt?project=`. */
export interface CampaignAdoptRequest {
  briefId: string;
  platform: CampaignAdoptPlatform;
  /** The ad platform's own id for the existing campaign. */
  platformCampaignId: string;
}

/** One keyword in a Reddit or X campaign's targeting (`keyword-targeting-entry`). */
export interface CampaignServiceKeywordTargetingEntry {
  keyword: string;
  /** X only: the criterion that holds the keyword, which a removal names. */
  criterion_id?: string;
  /** X only: BROAD_KEYWORD, PHRASE_KEYWORD, EXACT_KEYWORD or UNORDERED_KEYWORD. */
  match_type?: string;
}

/** A platform whose campaigns have keyword TARGETING that can be read and removed (`get-keyword-targeting`). */
export type KeywordTargetingPlatform = 'reddit-ads' | 'twitter-ads';

/** `keyword-targeting`: the positive keywords of a Reddit ad group or X line item, read live. */
export interface CampaignServiceKeywordTargeting {
  campaign_id: string;
  platform: KeywordTargetingPlatform;
  targeting_entity_id: string;
  keywords: CampaignServiceKeywordTargetingEntry[];
  /** Reddit only: a fingerprint of the whole targeting, which a removal must send back. */
  revision?: string;
}

/** One keyword to remove: `keyword` on Reddit, `criterionId` on X — exactly one of the two. */
export interface KeywordTargetingRemovalItem {
  keyword?: string;
  criterionId?: string;
}

/** Body of `POST /api/campaigns/:campaignId/keyword-targeting/removals?project=`. */
export interface KeywordTargetingRemovalsRequest {
  briefId: string;
  keywords: KeywordTargetingRemovalItem[];
  /** Reddit: the `revision` the read returned. Must be absent on X. */
  revision?: string;
}

/** One removal's outcome (`keyword-targeting-removal-result`); `results[i]` answers `keywords[i]`. */
export interface CampaignServiceKeywordTargetingRemovalResult {
  keyword?: string;
  criterion_id?: string;
  /** UNCONFIRMED means it may have been removed: read the targeting again before retrying. */
  outcome: 'APPLIED' | 'FAILED' | 'UNCONFIRMED';
  error_code?: string;
}

/** `keyword-targeting-removals`. */
export interface CampaignServiceKeywordTargetingRemovals {
  campaign_id: string;
  results: CampaignServiceKeywordTargetingRemovalResult[];
  applied_count: number;
}

/** One removal's outcome. UNCONFIRMED is never worded as a failure: the keyword may already be gone. */
export type KeywordTargetingRemovalOutcome = CampaignServiceKeywordTargetingRemovalResult['outcome'];

/** One keyword of the targeting panel's list, with what a removal of it would send. */
export interface KeywordTargetingListItem {
  /** Stable within one read: the X criterion id, or the Reddit keyword exactly as read. */
  key: string;
  keyword: string;
  /** X's match type in words ("Phrase"), or `''` on Reddit, whose keywords carry none. */
  matchLabel: string;
  /** What a removal names for this keyword, or `null` when the read gave it no handle (an X entry with no criterion id). */
  removalItem: KeywordTargetingRemovalItem | null;
}

/** The targeting panel's read: the list, or why it could not be shown. */
export interface KeywordTargetingReadState {
  status: 'loading' | 'loaded' | 'error';
  targeting: CampaignServiceKeywordTargeting | null;
  /** A fixed sentence for `error`, never upstream text. `''` otherwise. */
  message: string;
}

/** One SENT keyword joined, by POSITION, to the outcome the removal gave it. */
export interface KeywordTargetingRemovalOutcomeRow {
  /** The index in the request, which is also the index in `results`. */
  index: number;
  keyword: string;
  outcome: KeywordTargetingRemovalOutcome;
  label: string;
  /** What to tell the operator beyond the label (why it was not removed, or reload-to-verify), or `''`. */
  detail: string;
}

/** A removal that produced no per-keyword results at all. `unconfirmed`: any of them may have been removed. */
export interface KeywordTargetingRemovalBatchOutcome {
  state: 'failed' | 'unconfirmed';
  /** A fixed sentence, never upstream text. */
  message: string;
}

/**
 * One campaign's latest keyword-targeting removal, as `CampaignKeywordTargetingService` keeps it
 * ACROSS the panel's lifetime: the panel can be closed or unmounted while the removal runs on, and a
 * reopened panel reads this back.
 */
export interface KeywordTargetingRemovalState {
  pending: boolean;
  /** Per-keyword outcomes, in the order the keywords were SENT. */
  outcomeRows: KeywordTargetingRemovalOutcomeRow[];
  /** The removal's outcome when it produced no per-keyword results at all. */
  batchOutcome: KeywordTargetingRemovalBatchOutcome | null;
  /** The keywords sent, in order, so a batch outcome can name them. */
  sent: string[];
  /** How many removals of this campaign have settled: a change means the targeting must be read again. */
  settleCount: number;
}

/** One removal, as the panel hands it to `CampaignKeywordTargetingService`. */
export interface KeywordTargetingRemovalSubmission {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  campaignName: string;
  /** The READ's platform: decides the failure wording. */
  platform: KeywordTargetingPlatform;
  /** The request body, built by the panel (Reddit keywords with `revision`, X criterion ids without). */
  request: KeywordTargetingRemovalsRequest;
  /** The keyword text of each item, in request order: the outcomes are zipped onto this list. */
  sent: string[];
}

/**
 * The Reddit `revision` the negative-keyword editor must send, read from the campaign's keyword
 * targeting. `idle` for a platform that takes none.
 */
export interface NegativeKeywordsRevisionState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  revision: string | null;
}

/** A platform whose campaign-ref resolve the BFF exposes. */
export type CampaignRefPlatform = 'meta-ads' | 'reddit-ads' | 'twitter-ads' | 'linkedin-ads' | 'microsoft-ads' | 'google-ads';

/** The reporting windows the Reddit keyword read accepts: the Microsoft set (`yesterday` and `last_14_days` are 400 upstream). */
export type RedditKeywordsWindow = MicrosoftKeywordsWindow;

/**
 * One (campaign, keyword) row of campaign-service's `get-reddit-ads-keywords` (`reddit-ads-keyword`).
 * Reddit's KEYWORD report carries no keyword id, match type or status, so a row cannot address the
 * keyword itself; its TEXT can still be added as a negative through `add-negative-keywords`.
 */
export interface CampaignServiceRedditKeywordRow {
  /** Reddit's campaign id (map it with `/reddit-ads/campaign-ref`). */
  campaign_id: string;
  /** Reddit's keyword, verbatim. ABSENT when Reddit attributed the delivery to no keyword (community or interest targeting). */
  text?: string;
  impressions: number;
  clicks: number;
  /** Reddit SPEND, already micro-units, in the ad account's own currency. */
  cost_micros: number;
  /** A FRACTION (0.045), not a percentage. */
  ctr: number;
}

/** `reddit-ads-keywords`: the top 50 rows by impressions across the project's own Reddit campaigns, read live. */
export interface CampaignServiceRedditKeywords {
  window: RedditKeywordsWindow;
  rows: CampaignServiceRedditKeywordRow[];
  row_count: number;
  /** True when the project's campaigns have more rows than were returned: the totals are then a subtotal. */
  truncated: boolean;
}

/** A Reddit keyword row as the UI renders it: currency amounts and CTR as a percentage. */
export interface RedditKeywordMetrics {
  /** Stable within one read: the row's campaign and keyword. */
  key: string;
  /** Reddit's campaign id. */
  campaignId: string;
  /** The keyword, or `null` for delivery Reddit attributed to no keyword. */
  keyword: string | null;
  impressions: number;
  clicks: number;
  /** A percentage (4.5), not a fraction. */
  ctr: number;
  /** In the ad account's own currency. */
  spend: number;
}

/**
 * The brief campaign a Reddit keyword row's "Add as negative" writes to, keyed by Reddit's campaign
 * id: campaign-service's own campaign UUID, which `add-negative-keywords` is addressed by.
 */
export interface RedditKeywordNegativeTarget {
  campaignId: string;
  campaignName: string;
}

/**
 * Where one Reddit keyword row's "Add as negative" stands.
 *
 * - `none`: no action is offered — the keyword's campaign is not an available Reddit campaign of
 *   this brief, the delivery is attributed to no keyword, or the text is one the lever refuses.
 * - `available`: the button is offered.
 * - `busy`: a negative-keyword request of the campaign is in flight, or its revision is being read.
 * - `negative`: this session's last request for the campaign confirmed the keyword as a negative.
 */
export interface RedditKeywordNegativeAction {
  state: 'none' | 'available' | 'busy' | 'negative';
  /** True on the row whose keyword is being sent (or whose revision is being read). */
  sending: boolean;
  /** The button's accessible name, naming the keyword and the campaign. `''` when nothing is offered. */
  ariaLabel: string;
  /** This keyword's LAST write outcome on the campaign ("Added", "Not confirmed", ...), or `''`. */
  outcomeLabel: string;
  /** What to tell the operator beyond the label: the verify-first advice, the refusal, or `''`. */
  outcomeDetail: string;
  /**
   * How the outcome reads when the operator must act on it: `warning` for not confirmed (it may have
   * been added — verify first), `error` for not added, `none` otherwise.
   */
  outcomeTone: 'none' | 'warning' | 'error';
  /**
   * Why the latest attempt from the table was NOT sent (revision read failed or answered none, or
   * another keyword change started first), or `''`. Shown beside the write outcome, never instead
   * of it: the write outcome (and its verify-first advice) still describes the campaign.
   */
  notSentMessage: string;
}

/**
 * A confirmed "Add as negative" that went nowhere, kept by the table under a READ-INDEPENDENT key
 * (`redditKeywordNoteKey`: project, Reddit campaign id, keyword as sent) so it survives a re-read
 * that re-ranks or drops rows.
 */
export interface RedditKeywordNotSentNote {
  /** The keyword read current when the note was recorded: a later read clears it. */
  read: string;
  /**
   * The `seq` of the keyword's last write outcome when the note was recorded (`0` for none): only an
   * outcome with a HIGHER `seq` supersedes the note. An outcome that is merely gone (its result
   * dismissed) does not.
   */
  outcomeSeq: number;
  message: string;
  /** The keyword as it would have been sent. */
  keyword: string;
  campaignName: string;
  /** The project and Reddit campaign the add was for: a note is never shown under another project. */
  projectSlug: string;
  redditCampaignId: string;
  /** campaign-service's campaign UUID the add was for: what the keyword's outcome high-water mark is keyed by. */
  campaignId: string;
}

/** A not-sent note whose keyword is not in the report shown: listed above the table instead of on a row. */
export interface RedditKeywordUnplacedNote {
  key: string;
  testIdKey: string;
  keyword: string;
  campaignName: string;
  message: string;
}

/** What holds a Reddit keyword row's "Add as negative" besides the campaign's own negative-keyword request. */
export interface RedditKeywordNegativeHolds {
  /** The table is reading the campaign's revision (the campaign is reserved). */
  campaignReading: boolean;
  /** That read is for THIS row's keyword. */
  rowReading: boolean;
  /** A negative-keyword request of the campaign is in flight under ANOTHER brief key (the page's brief id changed under it). */
  negativeWritePending: boolean;
  /** A keyword-targeting removal of the campaign is in flight: its Reddit targeting is one domain. */
  targetingRemovalPending: boolean;
}

/** A Reddit keyword row as the table draws it: the campaign column's label and the row's action precomputed. */
export interface RedditKeywordDisplayRow extends RedditKeywordMetrics {
  /** The brief's name for the campaign, or Reddit's campaign id when the brief does not know it. */
  campaignLabel: string;
  /** `key` as a testid-safe slug, for the row's action testids. */
  testIdKey: string;
  negative: RedditKeywordNegativeAction;
}

/** Totals over the rows returned (a subtotal when the read was truncated). No conversions: Reddit's read has none. */
export interface RedditKeywordTotals {
  impressions: number;
  clicks: number;
  spend: number;
  avgCtr: number;
}

/** Response of `GET /api/campaigns/reddit/keywords?project=&window=`. */
export interface RedditKeywordMetricsResponse {
  pulledAt: string;
  window: RedditKeywordsWindow;
  totalKeywords: number;
  truncated: boolean;
  totals: RedditKeywordTotals;
  keywords: RedditKeywordMetrics[];
}

/** What the Reddit keyword table shows: the read in flight, its rows, or why there are none. */
export interface RedditKeywordsView {
  state: 'idle' | 'loading' | 'loaded' | 'unavailable' | 'error';
  data: RedditKeywordMetricsResponse | null;
  /** A fixed sentence for `unavailable` and `error`, never upstream text. `''` otherwise. */
  message: string;
}

/** One reporting-window choice of the Reddit keyword table. */
export interface RedditKeywordsWindowOption {
  value: RedditKeywordsWindow;
  label: string;
}

// ---------------------------------------------------------------------------
// Optimize/Monitor UI view models over the reads above
// ---------------------------------------------------------------------------

/** An audience platform the Monitor tab shows a panel for: every one campaign-service serves. */
export type PlatformAudiencePanelPlatform = CampaignAudiencePlatform;

/** One platform choice offered by the audience insights section. */
export interface PlatformAudiencePlatformOption {
  value: PlatformAudiencePanelPlatform;
  label: string;
}

/** One reporting-window choice offered by an audience panel. */
export interface PlatformAudienceWindowOption {
  value: string;
  label: string;
}

/**
 * One breakdown row as rendered. A `null` counter is NOT MEASURED (absent on the wire, or a
 * dimension the platform reported with no measurement at all) and is never shown as `0`.
 */
export interface PlatformAudienceRow {
  key: string;
  label: string;
  impressions: number | null;
  clicks: number | null;
  /** Whole units of the section's currency (`cost_micros / 1e6`). */
  spend: number | null;
  /** A fraction (clicks / impressions), as the wire carries it. */
  ctr: number | null;
  /** Share of the largest impressions count in the section, 0-100, for the bar. 0 when not measured. */
  barPct: number;
}

/** One breakdown (age, gender, placement, job function, ...) of one platform's audience read. */
export interface PlatformAudienceSection {
  key: string;
  title: string;
  rows: PlatformAudienceRow[];
  /** True when the platform said this breakdown's counters are not a measurement. */
  notMeasured: boolean;
}

/** One platform's audience read, normalised for the panel. */
export interface PlatformAudienceView {
  sections: PlatformAudienceSection[];
  /** ISO 4217 code the spend is in, or `null` when the read does not say (shown as the ad account's currency). */
  currency: string | null;
  /** Every counter is an estimate (LinkedIn). */
  approximate: boolean;
  /** No finished report covers the project yet (Microsoft): empty sections mean "building", never "no audience". */
  reportBuilding: boolean;
  /** A newer report is building (Microsoft). */
  metricsPending: boolean;
  /** The served report may still rise (Microsoft). */
  dataIncomplete: boolean;
  /** When the served report was requested (Microsoft), or `null`. */
  metricsAsOf: string | null;
  /** At least one breakdown carried no measurement at all (X `all_counters_null`). */
  someNotMeasured: boolean;
  /** No bucket in any breakdown. */
  empty: boolean;
}

/**
 * Why an audience read failed, as the panel states it:
 * - `no-connection`: 404, the project has no connection for the platform;
 * - `conflict`: 409, the campaigns cannot be read together (another or no recorded account, a
 *   malformed stored id, too many campaigns); campaign-service does not say which;
 * - `unavailable`: 503, the platform did not confirm the read (rate-limited, unreachable, partial);
 * - `not-enabled`: 400, the read is switched off here, or the connection is inactive or has no account;
 * - `failed`: anything else.
 */
export type PlatformAudienceErrorKind = 'no-connection' | 'conflict' | 'unavailable' | 'not-enabled' | 'failed';

/**
 * Which ad-set action was asked for: the row's Pause/Resume (`toggle`), or the re-send that records
 * or clears a deliberate pause without changing Meta's status (`record`).
 */
export type MetaAdSetActionKind = 'toggle' | 'record';

/** The pause or resume of ONE ad that its Ads section asks the ad-set panel to send. */
export interface MetaAdToggleChange {
  ad: { id: string; name: string };
  status: MetaAdSetStatus;
  kind: MetaAdSetActionKind;
}

/** The pause or resume the ad-set panel asks its parent to send. */
export interface MetaAdSetToggleRequest extends Omit<MetaAdToggleChange, 'ad'> {
  adSetId: string;
  adSetName: string;
  /** Set when the change is to ONE ad of the ad set (`toggle-meta-ad-status`), not the ad set. */
  ad?: MetaAdToggleChange['ad'];
}

/**
 * A campaign row held on an UNKNOWN validator after an ad-set write that may have bumped its
 * version (the Optimize tab's `validatorHolds`).
 */
export interface CampaignValidatorHold {
  /** This hold's identity: an answer started for another hold (earlier, released, replaced) is ignored. */
  id: number;
  /** The etag the write was sent with; the index releases the hold only once it is past this. */
  preWriteEtag: string;
  /** Whether a campaign-list read has begun since THIS hold was created. */
  readStarted: boolean;
  /** The sequence of the latest authoritative row read started for this hold; only it may release the hold. */
  latestRead: number;
}

/** The ad-set change in flight on a campaign, so the panel can mark the button that is running. */
export interface MetaAdSetPendingChange {
  adSetId: string;
  /** `add`: a new ad is being added to the ad set (#7961). */
  kind: MetaAdSetActionKind | 'add';
  /** The ad whose change is in flight, when it is a per-ad change. */
  adId?: string;
}

/**
 * The follow-up check after an unconfirmed change, decided only once the re-read for that change
 * has landed: whether the created ad set's `deliberately_paused` now says what the requested
 * direction should leave (true after a PAUSE, false after a RESUME).
 * - `pending`: the re-read has not completed yet;
 * - `confirmed`: it shows the expected record;
 * - `missing`: it does not (`not-shown`), it does not list the ad set (`absent`), or it failed
 *   (`read-failed`). The last two are treated as the record being wrong, never as fine;
 * - `unknown`: the ad set is listed but carries no `deliberately_paused` value, so the re-read can
 *   say neither (matching `toMetaAdSetDisplayRow`, which offers no record action on it).
 */
export interface MetaAdSetRecordCheck {
  direction: MetaAdSetStatus;
  state: 'pending' | 'confirmed' | 'missing' | 'unknown';
  reason: 'not-shown' | 'absent' | 'read-failed' | null;
}

/**
 * How the last ad-set status change on a campaign ended, as the panel states it:
 * - `applied` / `already`: confirmed (`ALREADY_IN_STATE` means nothing was sent);
 * - `conflict`: 412, the campaign changed since it was loaded and nothing was changed;
 * - `unconfirmed`: may or may not have been applied; the ad sets are re-read;
 * - `failed`: a definite refusal (409 included), its message shown verbatim.
 */
export interface MetaAdSetToggleOutcome {
  state: 'applied' | 'already' | 'conflict' | 'unconfirmed' | 'failed';
  message: string;
  adSetId: string;
  adSetName: string;
  requestedStatus: MetaAdSetStatus;
  /** The ad the change was to, when it was a per-ad change. */
  adId?: string;
  /** Set when a new ad was asked for (#7961), not a status change: `unconfirmed` then means it exists or may exist. */
  added?: true;
}

/** One ad set as the panel renders it. */
export interface MetaAdSetDisplayRow {
  adSet: CampaignServiceMetaAdSet;
  name: string;
  /** Meta's configured status, or `null` when not reported. */
  status: string | null;
  /** The effective status when it differs from the configured one (e.g. CAMPAIGN_PAUSED), else `null`. */
  effectiveStatus: string | null;
  /** `"50.00 USD daily"`, or `null` when the ad set holds no budget of its own (or its scale is unknown). */
  budget: string | null;
  /** The action offered, or `null` when none can be sent from here. */
  action: MetaAdSetStatus | null;
  /** The button's visible word. */
  actionLabel: string;
  /** Why no action is offered, or `''`. */
  noActionReason: string;
  /**
   * A second action that re-sends the status Meta already reports, to fix the deliberate-pause
   * record without changing Meta (campaign-service answers `ALREADY_IN_STATE` and writes the record):
   * - `PAUSED` ("Pause again (record)"): the created ad set is PAUSED but `deliberately_paused` is
   *   explicitly `false` — a campaign resume would re-activate it;
   * - `ACTIVE` ("Resume again (clear record)"): it is ACTIVE but still `deliberately_paused: true`;
   * - `null` otherwise, including when `deliberately_paused` is absent (unknown is never acted on).
   */
  recordAction: MetaAdSetStatus | null;
  /** The second action's visible words, or `''`. */
  recordActionLabel: string;
  /** Why `action` cannot be sent while the CAMPAIGN is in its current state (see `MetaAdSetCampaignEligibility`), or `''`. */
  actionBlockedReason: string;
  /** Why `recordAction` cannot be sent while the campaign is in its current state, or `''`. */
  recordActionBlockedReason: string;
  /**
   * What the budget cell says when `budget` is `null`, which is NOT proof the ad set has no budget:
   * the amount, the type or the currency's minor-unit scale may simply be unreported. `''` when
   * `budget` is set.
   */
  budgetNote: string;
}

/** One ad as the ad-set panel's Ads section renders it (`toMetaAdDisplayRow`), with the Pause/Resume and record actions it offers. */
export interface MetaAdDisplayRow {
  id: string;
  /** The ad's name, or its id when Meta reported none. */
  name: string;
  listed: boolean;
  /** Meta's configured status, or `null` when not reported. */
  status: string | null;
  /** The effective status when it differs from the configured one (e.g. ADSET_PAUSED), else `null`. */
  effectiveStatus: string | null;
  /** The creative's name, else its id, else what is missing. */
  creative: string;
  /** Counters, or `null` when the wire value is not a finite number. */
  impressions: number | null;
  clicks: number | null;
  /** A fraction (clicks / impressions). */
  ctr: number | null;
  /** Whole units of the read's currency (`cost_micros / 1e6`). */
  spend: number | null;
  /** The action offered (Pause or Resume), or `null` when none can be sent from here. */
  action: MetaAdSetStatus | null;
  /** The button's visible word. */
  actionLabel: string;
  /** Why no action is offered, or `''`. */
  noActionReason: string;
  /** The re-send that records or clears a deliberate pause without changing Meta (see `MetaAdSetDisplayRow.recordAction`). */
  recordAction: MetaAdSetStatus | null;
  /** The second action's visible words, or `''`. */
  recordActionLabel: string;
  /** Why `action` cannot be sent while the CAMPAIGN is in its current state, or `''`. */
  actionBlockedReason: string;
  /** Why `recordAction` cannot be sent while the campaign is in its current state, or `''`. */
  recordActionBlockedReason: string;
  /** campaign-service's record of a deliberate pause: only an explicit `true` shows it. */
  deliberatelyPaused: boolean;
}

/**
 * One row of the Optimize Meta ads list: `MetaAdDisplayRow` plus Meta's review and rankings (#919), built by
 * `toMetaAdListRow`, which is deep-imported by convention (historical; see package-architecture.md § "Shared files have no import-time side effects").
 */
export interface MetaAdListRow extends MetaAdDisplayRow {
  /** The ad's review and delivery state (`metaAdReviewView`). */
  review: MetaAdReviewView;
  /** Meta's three rankings in words (`metaAdRankings`). */
  rankings: MetaAdRankingsView;
}

/** One Meta ad's review and delivery state in the Optimize ads list (lfx-v2-campaign-service#919). */
export interface MetaAdReviewView {
  /** "Disapproved", "In review" or "Delivery issues", or `null` when there is nothing to flag. */
  badge: CampaignAdReviewBadge | null;
  /** The badge's tag severity (danger, warn or info), `secondary` with no badge. */
  severity: TagSeverity;
  /** Each review reason or issue as one line, e.g. "Alcohol: Ads must not promote alcohol". At most a few. */
  reasons: string[];
  /** What to do about it, or `''` when there is no badge. */
  action: string;
}

/** Meta's three ad rankings (#919) as the ads list shows them. */
export interface MetaAdRankingsView {
  /** false when Meta sent none of the three (too few impressions, or an older campaign-service). */
  reported: boolean;
  /** Quality, Engagement and Conversion, in that order; an absent one reads "Not ranked". */
  items: MetaAdRankingView[];
}

/** One ranking in words, with its tone. */
export interface MetaAdRankingView {
  name: string;
  label: string;
  /** How the ranking reads, for its colour; the component maps it to a class, so Tailwind sees the class names. */
  tone: MetaAdRankingTone;
}

/** A Meta ranking's tone (#919): `none` for an absent or unknown token. */
export type MetaAdRankingTone = 'above' | 'average' | 'below' | 'none';

/** What Meta reports about an ad set's delivery (`metaAdSetHealth`, #7964). `null` and `[]` when it reports nothing. */
export interface MetaAdSetHealthView {
  learning: { label: string; severity: TagSeverity; detail: string } | null;
  issues: string[];
}

/**
 * A display row as the ad-set panel binds it: what Meta reports about the ad set's delivery (`health`), the ids each
 * action's `aria-describedby` points at, or `null`, and whether the row's Ads section is expanded.
 */
export interface MetaAdSetPanelRow extends MetaAdSetDisplayRow {
  health: MetaAdSetHealthView;
  actionDescribedBy: string | null;
  recordActionDescribedBy: string | null;
  adsExpanded: boolean;
}

/**
 * Which ad-set directions campaign-service accepts for a campaign in its current state, mirroring
 * `ToggleMetaAdSetStatus`: any change on a toggleable campaign (`created`, `active`, `paused`), and
 * only a PAUSE on a `created_degraded` one (it needs reconciliation, so nothing may be switched on
 * beneath it). Every other state refuses both (409). `reason` explains a refused direction, or `''`.
 */
export interface MetaAdSetCampaignEligibility {
  pause: boolean;
  resume: boolean;
  reason: string;
}

/** How a lever reports an outcome it cannot confirm: its own error code and fixed client message. */
export interface CampaignLeverUnconfirmedOutcome {
  code: string;
  message: string;
  /** Matched against an ANSWERED 503's message; a match means the write may have reached the platform. */
  marker: RegExp;
}

// ---------------------------------------------------------------------------
// Live-settings drift, act-from-monitor and adoption (lfx-self-serve#3299)
// ---------------------------------------------------------------------------

/** How the drift drawer styles a verdict; the `lfx-tag` severities it uses. */
export type CampaignSettingsVerdictSeverity = 'success' | 'warn' | 'secondary';

/**
 * One setting as the live-settings drawer renders it: the readback's field with display-ready sides.
 * `intended` and `live` are `null` when that side is ABSENT from the readback, never an empty string
 * or a zero, so the drawer can say "not recorded" / "not reported" instead of inventing a value.
 */
export interface CampaignSettingsDriftRow {
  field: string;
  label: string;
  /** What the campaign row recorded (what LFX One asked for), or `null` when it records nothing. */
  intended: string | null;
  /** What the platform holds now, or `null` when the platform did not report it. */
  live: string | null;
  comparison: CampaignSettingsComparison;
  verdictLabel: string;
  verdictSeverity: CampaignSettingsVerdictSeverity;
  /** Why an `unknown` verdict is unknown; `''` for `match` and `diverged`. */
  note: string;
}

/** The drawer's view of one readback: its rows plus the counts the header states. */
export interface CampaignSettingsDrift {
  platform: string;
  readAt: string;
  rows: CampaignSettingsDriftRow[];
  divergedCount: number;
  matchCount: number;
  unknownCount: number;
}

/** A brief as the Query Service indexes it (`campaign_brief`). Only the fields the adopt picker reads. */
export interface CampaignServiceBriefIndexDoc {
  id: string;
  project_id?: string;
  program_type?: string;
  event_slug?: string;
  /** ABSENT on a document indexed before the field existed, which means `paid-marketing`. */
  delivery_type?: string;
  stage?: string;
  url?: string;
  status?: string;
  version?: number;
  platforms?: string[];
  /** The stored event details as saved; nothing in it is validated by the index. */
  event_details?: Record<string, unknown> | null;
}

/** One brief a campaign can be adopted into: approved and paid-marketing. */
export interface CampaignAdoptableBrief {
  id: string;
  eventSlug: string;
  programType: string;
  platforms: string[];
}

/** Response of `GET /api/campaigns/briefs?project=`. */
export interface CampaignAdoptableBriefsResponse {
  briefs: CampaignAdoptableBrief[];
}

/** The platforms whose Monitor rows offer actions: each has a campaign-ref resolve and adoption. */
export type CampaignMonitorActPlatform = 'linkedin-ads' | 'reddit-ads' | 'meta-ads' | 'microsoft-ads' | 'twitter-ads';

/** The lever a Monitor row action opens. */
export type CampaignMonitorActLever = 'pause_resume' | 'budget' | 'bid';

/** `DialogService` data of the act-from-monitor dialog. */
export interface CampaignActDialogData {
  projectSlug: string;
  platform: CampaignMonitorActPlatform;
  /** The platform's own campaign id, as the Monitor row carries it. */
  platformCampaignId: string;
  campaignName: string;
  lever: CampaignMonitorActLever;
}

/** What the act dialog closes with: a request to adopt the unmanaged campaign, or nothing. */
export interface CampaignActDialogResult {
  adopt: true;
}

/**
 * `DialogService` data of the adopt dialog. An adoptable platform, every one of which is also resolvable to check an
 * unconfirmed adoption: a Monitor act platform, or Google Ads, whose Monitor rows open the dialog directly (#7380).
 */
export interface CampaignAdoptDialogData {
  projectSlug: string;
  platform: CampaignAdoptPlatform;
  platformCampaignId: string;
  campaignName: string;
}

/** Where the act dialog is: resolving the id, refusing, or holding the one campaign it resolved to. */
export type CampaignActDialogState = 'resolving' | 'resolve-failed' | 'unowned' | 'ambiguous' | 'loading-record' | 'record-failed' | 'ready';

/** A failed adoption, classified for the dialog. `unconfirmed` may already have been recorded. */
export interface CampaignAdoptFailure {
  state: 'failed' | 'unconfirmed';
  title: string;
  message: string;
  /** campaign-service's own sentence, shown under the mapped message when it adds a reason. */
  detail: string;
}

/** The live-settings drawer's read: nothing asked yet, in flight, answered, or refused. */
export interface CampaignSettingsDrawerState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  drift: CampaignSettingsDrift | null;
  /** What to show for `error`; `''` otherwise. */
  message: string;
}

/**
 * One campaign's live counters as its Optimize-tab row shows them, built from campaign-service's
 * `get-campaign-metrics` read by `buildCampaignLiveCounters`.
 */
export interface CampaignLiveCounters {
  /**
   * The HubSpot email channel. Its first counter is OPENS to date (campaign-service mirrors opens
   * into `impressions`), its window selects emails by SEND date rather than scoping the counters,
   * and it bills nothing per send, so there is no cost to show.
   */
  isEmail: boolean;
  /** Impressions over the window on an ad platform; opens to date on the email channel. */
  impressions: number;
  clicks: number;
  /**
   * Cost in whole units, to two decimals, without a symbol: USD on LinkedIn, the ad ACCOUNT's own
   * currency (which the read does not name) everywhere else — see `costLabel`. campaign-service
   * performs no FX. `null` on the email channel, whose upstream 0 is not a cost.
   */
  cost: string | null;
  /** The cost counter's label, naming its currency as far as the read lets it be named. */
  costLabel: string;
  /** Click-through rate as a percentage (upstream sends a fraction), for the `adsPct` pipe. */
  ctrPct: number;
  /** The window the counters cover, as campaign-service reports it, in words. */
  windowLabel: string;
  /**
   * The Conversions counter (lfx-v2-campaign-service#175): the total when `conversions_status` is
   * `reported`, otherwise the reason there is none ("Not reported by LinkedIn", "Incomplete data for
   * this window", "No conversions in this window") — never a 0 or a blank standing in for one. `null`
   * hides the counter: the email channel, and a read with no status from a campaign-service older
   * than that release, which keeps the counters exactly as they were.
   */
  conversions: string | null;
  /** Whether `conversions` is a measured total (shown as a number) rather than a reason. */
  conversionsReported: boolean;
  /**
   * The conversion value (#7381), in whole units of the ad account's own currency, to two decimals and
   * without a symbol. `null` hides the counter: conversions not `reported`, or the read carried no value
   * (every platform but Google Ads today). Never a 0 standing in for an absent value.
   */
  conversionValue: string | null;
  /** Return on ad spend as a ratio (`2.41x`); `null`, so hidden, whenever campaign-service sent none. */
  roas: string | null;
  /**
   * Platform-specific counters after the shared ones, in display order (#7470): Reddit's CPA, reach,
   * frequency, engaged clicks and video counters, and Meta's CPA, reach, frequency, landing page views,
   * leads and cost per lead (#7968). Only measured values are listed, so an absent one is hidden rather
   * than shown as 0. Empty on every other platform.
   */
  extras: CampaignLiveCounterExtra[];
}

/** One platform-specific live counter, already formatted for display. */
export interface CampaignLiveCounterExtra {
  /** Stable kebab-case key, used for the counter's test id (`optimization-campaign-live-<key>-<id>`). */
  key: string;
  label: string;
  value: string;
}

/**
 * A row's on-demand live counters read: not asked yet, in flight, answered, not offered for the
 * campaign's platform (upstream's 400), or refused. `unsupported` is a standing property of the
 * platform, not a failure, so it is kept apart from `error` and offers no retry.
 */
export interface CampaignLiveMetricsState {
  status: 'idle' | 'loading' | 'ready' | 'unsupported' | 'error';
  counters: CampaignLiveCounters | null;
  /** What to show for `unsupported` and `error`; `''` otherwise. */
  message: string;
}

/**
 * A row's OWN `get-campaign-metrics` read, tagged with the generation of the brief-wide row it
 * settled against. A newer brief-wide result (a tab Refresh) outranks a read that settled before it.
 */
export interface CampaignLiveMetricsOwnRead {
  state: CampaignLiveMetricsState;
  /** The brief-wide row generation current when the read settled; meaningless while loading. */
  generation: number;
}

/** The adopt dialog's brief picker read. */
export interface CampaignAdoptBriefsState {
  status: 'loading' | 'ready' | 'error';
  briefs: CampaignAdoptableBrief[];
  /** What to show for `error`; `''` otherwise. */
  message: string;
}

/** One entry of the adopt dialog's brief select. */
export interface CampaignAdoptBriefOption {
  label: string;
  value: string;
}

/**
 * What a campaign-ref answer may be acted on as. `unexpected` is an answer that contradicts itself
 * (a count that differs from the list, another id echoed back, a malformed match): it names no
 * campaign the operator asked about, so nothing is done on its strength.
 */
export type CampaignRefVerdict =
  | { kind: 'none' }
  | { kind: 'one'; match: CampaignServiceCampaignRef }
  | { kind: 'several'; count: number }
  | { kind: 'unexpected' };

/**
 * An adoption kept per (project, platform, platform campaign id) beyond the dialog that sent it:
 * `pending` while the write is in flight, `unconfirmed` once it ended without an answer anyone could
 * trust, `adopted` once it succeeded but no dialog has shown that yet. Every state locks Adopt for that
 * campaign; `adopted` is cleared by the dialog that shows it.
 */
export interface CampaignAdoptionInFlight {
  state: 'pending' | 'unconfirmed' | 'adopted';
  /** The brief the adoption was sent for: a check confirms it only on a match bound to THIS brief. */
  briefId: string;
  /** For `unconfirmed`: what the dialog shows. */
  failure: CampaignAdoptFailure | null;
  /** For `adopted`: when the success landed (ISO 8601). */
  adoptedAt?: string;
}

/** One LinkedIn bid-currency settings read waiting in the Optimize tab's page-scoped cache (#7397). */
export interface CampaignLinkedInBidCurrencyRead {
  projectSlug: string;
  briefId: string;
  campaignId: string;
}

// ---------------------------------------------------------------------------
// Reddit keyword add on Optimize (#7495, campaign-service `add-keyword-targeting`, cs#891)
// ---------------------------------------------------------------------------

/** Body of `POST /api/campaigns/:campaignId/keyword-targeting/additions?project=`. */
export interface RedditKeywordAddRequest {
  briefId: string;
  /** 1 to 20 distinct keywords, as `redditKeywordAddRequestKeywords` builds them. */
  keywords: string[];
}

/** One add's outcome (`keyword-targeting-addition-result`); `results[i]` answers `keywords[i]`. */
export interface CampaignServiceKeywordTargetingAdditionResult {
  keyword: string;
  /** X and Google Ads. */
  criterion_id?: string;
  /** Google Ads only: `Exact`, `Phrase` or `Broad`. */
  match_type?: string;
  outcome: 'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED';
  error_code?: string;
}

/** `keyword-targeting-additions`. */
export interface CampaignServiceKeywordTargetingAdditions {
  campaign_id: string;
  /** Google Ads only: the ad group the keywords went to. */
  ad_group_id?: string;
  results: CampaignServiceKeywordTargetingAdditionResult[];
  applied_count: number;
}

/** One SENT keyword joined, by position, to the outcome the add gave it. */
export interface RedditKeywordAddOutcomeRow {
  keyword: string;
  outcome: CampaignServiceKeywordTargetingAdditionResult['outcome'];
  label: string;
  /** What to tell the operator beyond the label, or `''`. */
  detail: string;
}

/** An add that produced no per-keyword results. `unconfirmed`: any of them may have been added. */
export interface RedditKeywordAddBatchOutcome {
  state: 'failed' | 'unconfirmed';
  /** A fixed sentence, never upstream text. */
  message: string;
}

/** One campaign's latest add, as `CampaignKeywordTargetingService` keeps it across the panel's lifetime. */
export interface RedditKeywordAddState {
  pending: boolean;
  outcomeRows: RedditKeywordAddOutcomeRow[];
  batchOutcome: RedditKeywordAddBatchOutcome | null;
  /** The keywords sent, in order. */
  sent: string[];
}

/** One add, as the panel hands it to `CampaignKeywordTargetingService`. */
export interface RedditKeywordAddSubmission {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  campaignName: string;
  keywords: string[];
}

// ---------------------------------------------------------------------------
// Google keyword add on Optimize (G28, #7543; campaign-service #926)
// ---------------------------------------------------------------------------

/** A Google keyword match type, in campaign-service's `keyword-addition-input.match_type` vocabulary. */
export type GoogleKeywordMatchType = 'Exact' | 'Phrase' | 'Broad';

/** One keyword staged for a Google add: `cpcBid` is the keyword's own max CPC, `null` for the ad group's bid. */
export interface GoogleKeywordAddEntry {
  text: string;
  matchType: GoogleKeywordMatchType;
  cpcBid: number | null;
}

/** campaign-service's `keyword-addition-input`. */
export interface CampaignServiceKeywordAdditionInput {
  text: string;
  match_type: GoogleKeywordMatchType;
  cpc_bid?: number;
}

/** The BFF's reading of a Google add's body. `adGroupId` omitted: campaign-service uses the campaign's only ad group. */
export interface GoogleKeywordAddRequest {
  briefId: string;
  adGroupId?: string;
  entries: GoogleKeywordAddEntry[];
}

/** One SENT keyword joined, by position, to the outcome the add gave it. */
export interface GoogleKeywordAddOutcomeRow {
  keyword: string;
  matchType: GoogleKeywordMatchType;
  outcome: CampaignServiceKeywordTargetingAdditionResult['outcome'];
  label: string;
  /** What to tell the operator beyond the label, or `''`. */
  detail: string;
}

/** One campaign's latest Google add, as `CampaignKeywordTargetingService` keeps it across the panel's lifetime. */
export interface GoogleKeywordAddState {
  pending: boolean;
  outcomeRows: GoogleKeywordAddOutcomeRow[];
  batchOutcome: RedditKeywordAddBatchOutcome | null;
  /** The keywords sent, in order. */
  sent: GoogleKeywordAddEntry[];
  /**
   * The ad group: while pending or after a whole-add failure, the one the request named; after an answer, the one
   * campaign-service says it added to. Absent when neither names one.
   */
  adGroupId?: string;
  /** The campaign's Google id, so a pause or removal of its keywords can wait for this add whatever brief is open. */
  platformCampaignId?: string;
}

/** One Google add, as the panel hands it to `CampaignKeywordTargetingService`. */
export interface GoogleKeywordAddSubmission {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  campaignName: string;
  adGroupId?: string;
  /** The campaign's Google id (`platform_campaign_id`), kept with the add's state. */
  platformCampaignId?: string;
  entries: GoogleKeywordAddEntry[];
}

/** One ad group a Google keyword add can target, as the Optimize tab's keyword read names it. */
export interface GoogleKeywordAddAdGroupOption {
  id: string;
  name: string;
}

/**
 * A Google Ads bidding strategy, in campaign-service's create-path vocabulary (`googleAdsConfig.biddingStrategy`), as the
 * Optimize bid strategy card reads and changes it (G27, #7572).
 */
export type GoogleBidStrategyName = 'manual-cpc' | 'maximize-clicks' | 'maximize-conversions' | 'target-cpa' | 'maximize-conversion-value' | 'target-roas';

/** campaign-service's `google-bid-strategy` (cs#957): a Google Ads campaign's bidding as Google reports it. */
export interface CampaignServiceGoogleBidStrategy {
  campaign_id: string;
  platform_campaign_id: string;
  channel_type: string;
  google_type?: string;
  /** Absent for a strategy the create path does not offer, or a portfolio strategy. */
  strategy?: GoogleBidStrategyName;
  portfolio: boolean;
  target_cpa?: number;
  target_roas?: number;
  /** The strategies a change may set on this campaign's channel; empty when it cannot be changed here. */
  allowed_strategies: string[];
}

/** The BFF's reading of a bid strategy change body (G27). A target is sent only with the strategy that carries it. */
export interface GoogleBidStrategyUpdateRequest {
  briefId: string;
  strategy: GoogleBidStrategyName;
  targetCpa?: number;
  targetRoas?: number;
}

/** A field a Google bid strategy change names wrongly, and what to say about it (G27). */
export interface GoogleBidStrategyFieldError {
  field: 'strategy' | 'targetCpa' | 'targetRoas' | 'briefId';
  message: string;
}

/** A Google bid strategy change as the card holds it: the strategy and the two targets, `undefined` when blank (G27). */
export interface GoogleBidStrategyChange {
  strategy: string;
  targetCpa?: number;
  targetRoas?: number;
}

/**
 * How a campaign's last bid strategy change settled (G27), kept per campaign on the Optimize tab's write state so a
 * reopened card still shows it: applied, refused (`failed`), or possibly applied (`unconfirmed`), with what to say.
 */
export interface GoogleBidStrategySaveOutcome {
  state: 'saved' | 'failed' | 'unconfirmed';
  message: string;
}
