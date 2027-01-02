// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal } from '@angular/core';
import type { Observable } from 'rxjs';

import type {
  META_AUDIENCE_ESTIMATE_REQUEST_KEYS,
  ACCOUNT_MONITOR_CONFLICT_REASONS,
  CAMPAIGN_BIDDING_PLATFORMS,
  CAMPAIGN_BIDDING_STRATEGIES,
  CAMPAIGN_EMAIL_SEGMENTS,
  CAMPAIGN_EMAIL_STAGES,
  CAMPAIGN_NEWSLETTER_STAGES,
  CAMPAIGN_SURVEY_STAGES,
  CAMPAIGN_EMAIL_VARIANTS,
  CAMPAIGN_METRICS_WINDOWS,
  CREATIVE_ASSET_MIME_TYPES,
  CREATIVE_ASSET_ROLES,
  CREATIVE_ASSET_UPLOAD_MIME_TYPES,
  GOOGLE_ADS_AGE_RANGE_MAP,
  GOOGLE_ADS_AUDIENCE_READ_TYPES,
  GOOGLE_ADS_DEMAND_GEN_DEVICES,
  GOOGLE_ADS_GENDERS,
  GOOGLE_ADS_GEO_TARGET_TYPES,
  GOOGLE_ADS_INCOME_RANGES,
  GOOGLE_ADS_OBSERVED_DEMOGRAPHICS,
  GOOGLE_ADS_PARENTAL_STATUSES,
  GOOGLE_ADS_RADIUS_UNITS,
  GOOGLE_ADS_SCHEDULE_DAYS,
  GOOGLE_ADS_SCHEDULE_MINUTES,
  GOOGLE_BIDDING_STRATEGIES,
  GOOGLE_BRIEF_AUDIENCE_APPROACHES,
  GOOGLE_CAMPAIGN_CHANNELS,
  GOOGLE_CAMPAIGN_TARGETINGS,
  GOOGLE_CHANNELS_WITH_CREATIVE,
  GOOGLE_USER_LIST_TYPE_FILTER_ALL,
  GOOGLE_USER_LIST_TYPE_GROUPS,
  LINKEDIN_AD_FORMAT_CHOICES,
  LINKEDIN_AD_FORMATS,
  LINKEDIN_CREATIVE_SELECTIONS,
  LINKEDIN_ENGAGEMENT_OBJECTIVE,
  LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS,
  LINKEDIN_LEAD_GEN_OBJECTIVE,
  LINKEDIN_LOCATION_FACETS,
  LINKEDIN_OBJECTIVES,
  LINKEDIN_TARGETING_SEARCH_FACETS,
  META_AD_FORMATS,
  META_MESSAGE_APPS,
  MICROSOFT_KEYWORDS_WINDOWS,
  MONITOR_DATE_RANGE_OPTIONS,
  REDDIT_ATTRIBUTION_WINDOWS,
  REDDIT_TRAFFIC_GOALS,
  REDDIT_EVENT_TRACKER_TYPES,
  REDDIT_ADGROUP_BUDGET_KEYS,
  REDDIT_BUDGET_TYPES,
  REDDIT_CALL_TO_ACTIONS,
  REDDIT_CONVERSION_EVENTS,
  REDDIT_DEVICE_PLATFORMS,
  REDDIT_GENDERS,
  REDDIT_LANGUAGES,
  REDDIT_PLACEMENTS,
  REDDIT_BID_STRATEGIES,
  REDDIT_MANUAL_BID_TYPES,
  REDDIT_SELECTABLE_OBJECTIVES,
  REDDIT_VIDEO_GOALS,
  TWITTER_GOAL_WEBSITE_CONVERSIONS,
} from '../constants/campaign.constants';
import type { GOOGLE_DEMAND_GEN_CHANNELS } from '../constants/campaign-google-demand-gen-channels.constants';
import type { GOOGLE_FREQUENCY_CAP_TIME_UNITS } from '../constants/campaign-google-frequency-cap.constants';
import type { GOOGLE_CONTENT_LABELS } from '../constants/campaign-google-content-suitability.constants';
import type { KeywordTargetingPlatform, MetaAdSetCampaignEligibility } from './campaign-optimize.interface';
import type { RedditEntityCampaignEligibility } from './campaign-reddit-entity-status.interface';
import type { CampaignSchedulePlatform } from './campaign-schedule-update.interface';

// ---------------------------------------------------------------------------
// Platform & Phase
// ---------------------------------------------------------------------------

export type CampaignPlatform = 'google-ads' | 'microsoft-ads' | 'linkedin-ads' | 'meta-ads' | 'reddit-ads' | 'twitter-ads';

/**
 * Any platform a campaign can dispatch to — the paid ad channels plus the email channel.
 *
 * `'hubspot'` is spelled out here rather than added to `CampaignPlatform`. Upstream the two are
 * interchangeable (`docs/api-catalog.md` records the platform enum as `"hubspot"`, and `campaigns`
 * is unique on `(brief_id, platform)`), but here they are not: `CampaignPlatform`'s members are
 * enumerated by `CAMPAIGN_PLATFORMS`, which renders the paid Ad Channels picker
 * (`planning-tab.component.ts`). Widening that union would offer HubSpot as an ad channel a
 * paid brief could select — email is not an ad channel, it is a different delivery type that
 * happens to dispatch through one.
 */
export type CampaignAnyPlatform = CampaignPlatform | 'hubspot';

export type CampaignPhase = 'planning' | 'implementation' | 'insights' | 'optimization';

export type LinkedInTargetingProfile = 'cloud-native' | 'mcp' | 'custom';

export interface LinkedInTargetingProfileConfig {
  id: LinkedInTargetingProfile;
  label: string;
  skills: readonly string[];
  groups: readonly string[];
}

/**
 * A set of LinkedIn targeting facet URNs, with no claim about which side of an edit it is on (#5546).
 * Empty lists mean no entries in the set, so what that implies depends on the extending type or the
 * value holding it: the KEPT facets of an edited profile, or the REMOVED ones.
 */
export interface LinkedInTargetingFacets {
  skills: string[];
  groups: string[];
}

/**
 * The facet URNs an operator took OUT of the selected LinkedIn targeting profile on the Implement tab
 * (#5546). Removal only: nothing can be added until campaign-service offers a name-to-URN lookup
 * (linuxfoundation/lfx-v2-campaign-service#585). Empty lists mean nothing was removed, i.e. the
 * profile as configured. For the entries that are KEPT, use `LinkedInTargetingFacets`.
 */
export interface LinkedInTargetingRemovals extends LinkedInTargetingFacets {}

/**
 * The selected profile as edited, sent as `linkedInConfig.targetingProfileEdit` (#5546) only when
 * the operator removed something. `id` is the profile campaign-service resolves the selection to
 * (`custom` resolves to `cloud-native`); `skills` and `groups` are the entries KEPT, not removed. The
 * BFF accepts it only when every URN is one the configured profile already carries.
 */
export interface LinkedInTargetingProfileEdit extends LinkedInTargetingFacets {
  id: LinkedInTargetingProfile;
}

export type CampaignStatus = 'draft' | 'paused' | 'enabled' | 'removed' | 'limited' | 'unknown';

/**
 * The campaign shapes a brief can ask for.
 *
 * The first five are GOOGLE ADS channels and map one-to-one onto `googleAdsConfig.channel`
 * upstream (`internal/dispatch/googleads.go`); `sponsored` and `social` name the LinkedIn and
 * Meta/Reddit shapes and never reach that field. `performance-max`, `video` and `display` are
 * servable only through campaign-service — the legacy in-process create path branches on
 * `search` alone (`executeGoogleCampaignCreation` in `campaign-proxy.service.ts`) and would
 * build a DEMAND GEN campaign for any other value rather than rejecting it.
 */
export type CampaignType = 'search' | 'demand-gen' | 'performance-max' | 'video' | 'display' | 'sponsored' | 'social';

export type GoogleCampaignChannel = (typeof GOOGLE_CAMPAIGN_CHANNELS)[number];

/** The Targeting segment chosen for a Google create's convention names (#7193). */
export type GoogleCampaignTargeting = (typeof GOOGLE_CAMPAIGN_TARGETINGS)[number];

/** One ticked Google channel's share of the daily budget when several are created together. */
export interface GoogleChannelBudgetShare {
  channel: GoogleCampaignChannel;
  /** Whole percent of the daily budget, 1–99 when there are two or more channels. */
  pct: number;
  /** The channel's daily budget: the total × `pct` / 100, rounded to the cent. */
  budgetUsd: number;
  /** What the channel spends over the flight: `budgetUsd` × the flight's days, rounded to the cent; null when the flight length or the daily budget is unusable (#6823). */
  flightTotalUsd: number | null;
}

/** One Google type's settled create in a multi-type create: its outcome, its label, and whether a job started. */
export interface GoogleChannelCreateOutcome {
  outcome: CampaignJobOutcome;
  /** How the outcome's errors are prefixed, e.g. "Display campaign". */
  label: string;
  /** False only when the create was refused before any job started. */
  started: boolean;
}

/** One platform's budget as the Implement tab holds it, for the budget across channels (#6869). */
export interface CampaignBudgetOverviewChannel {
  platform: CampaignPlatform;
  /** The amount as entered; null, zero or negative reads as not entered (a cleared field holds 0). */
  amount: number | null;
  /** Whether `amount` is spent each day or once over the whole flight. */
  period: 'daily' | 'lifetime';
  /** A daily budget with no end date runs until it is stopped, so it has no flight total. */
  openEnded?: boolean;
  /**
   * The platform stops at the start of the end date, so a daily budget spends one day fewer than the
   * inclusive count: X and Reddit, whose end time campaign-service sends as midnight UTC on the end date.
   */
  endDayExcluded?: boolean;
}

/** A daily budget the brief's total does not seed, for the line under it (`dailyBudgetFlightLine`; MS6, TW6). */
export interface DailyBudgetFlightLineInput {
  /** The daily amount as entered, in the ad account's currency; null, zero or negative shows no line. */
  daily: number | null;
  /** The flight's first and last days, `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  /** The budget runs with no end date (Microsoft without a schedule), so it has no flight total. */
  openEnded: boolean;
  /** The platform stops at the start of the end date (X), so the budget spends one day fewer. */
  endDayExcluded: boolean;
}

/** One row of the budget across channels. */
export interface CampaignBudgetOverviewRow {
  platform: CampaignPlatform;
  label: string;
  amount: number | null;
  period: 'daily' | 'lifetime';
  /** What the row spends over the flight; null when the amount, the flight or an end date is missing. */
  flightTotal: number | null;
  /** A daily budget is set but has no end date, so it has no flight total. */
  noEndDate: boolean;
  /** A daily budget is set on a platform that stops at the start of the end date, so it spends one day fewer. */
  endDayExcluded: boolean;
  /** `flightTotal` as a whole percent of the brief's total; null without either. */
  sharePct: number | null;
}

/** The brief's total against what every platform's budget spends over the flight (A2, #6869). */
export interface CampaignBudgetOverview {
  rows: CampaignBudgetOverviewRow[];
  /** Start and end days counted; null without a valid flight. */
  flightDays: number | null;
  briefTotal: number | null;
  /** The rows' flight totals added up; null when any row has none, so a partial sum is never shown as the whole. */
  plannedTotal: number | null;
  /** `briefTotal - plannedTotal`: left for other channels when positive, over the plan when negative. Null without both. */
  remaining: number | null;
  /** The footer's sentence naming the rows whose daily budget stops at the start of the end date; null when none does. */
  endDayExcludedNote: string | null;
  /** `remaining` when zero or more: left for other channels. Null otherwise. */
  left: number | null;
  /** `-remaining` when below zero: how far the rows go over the brief's total. Null otherwise. */
  overBy: number | null;
}

/** The split of the Google daily budget across the ticked channels, and why it can't be used, if it can't. */
export interface GoogleChannelBudgetSplit {
  shares: GoogleChannelBudgetShare[];
  /** Null when every share is usable; otherwise one sentence naming what to fix. */
  error: string | null;
}

/**
 * How a Google campaign bids, named in the Google Ads UI's own vocabulary.
 *
 * Which of these a given channel will actually accept is not uniform — see
 * `GOOGLE_BIDDING_STRATEGIES_BY_CHANNEL`, which reproduces campaign-service's five per-channel
 * sets. Being a member of this union says only that the name exists, not that it is valid
 * anywhere it can be typed.
 */
export type GoogleBiddingStrategy = (typeof GOOGLE_BIDDING_STRATEGIES)[number];

/** Which list of a responsive search ad a pin is about. */
export type GoogleRsaPinKind = 'headline' | 'description';

/**
 * One pinned responsive search ad line as campaign-service takes it (`headlinePins`/`descriptionPins`,
 * lfx-v2-campaign-service#872): `text` names the line by its exact text after trimming.
 */
export interface GoogleRsaTextPin {
  text: string;
  pinnedField: string;
}

/**
 * A responsive search ad headline counting down to the event, as campaign-service takes it
 * (`googleAdsConfig.headlineCountdown`, lfx-v2-campaign-service#916). `text` holds `{COUNTDOWN}` once
 * (default "Starts in {COUNTDOWN}"); `daysBefore` defaults to Google's 5; `global` sends
 * `GLOBAL_COUNTDOWN` instead of `COUNTDOWN`.
 */
export interface GoogleHeadlineCountdown {
  eventStartDate: string;
  text?: string;
  daysBefore?: number;
  global?: boolean;
}

/** Who a brief's Google targeting recommends reaching (#6560): new people, known people, or both. */
export type GoogleBriefAudienceApproach = (typeof GOOGLE_BRIEF_AUDIENCE_APPROACHES)[number];

/** One country a brief's Google targeting recommends (#6560): the ISO 3166-1 alpha-2 code and its display name. */
export interface GoogleBriefLocation {
  code: string;
  name: string;
}

/** The audience a brief's Google targeting recommends (#6560), read from `google_search.recommended_audience`. */
export interface GoogleBriefAudience {
  /** `null` when the model gave no approach or one outside `GOOGLE_BRIEF_AUDIENCE_APPROACHES`. */
  approach: GoogleBriefAudienceApproach | null;
  /** Short descriptions of audience segment types usable in Google Ads, e.g. "Customer list: past attendees". */
  segments: string[];
  rationale: string;
}

/**
 * What the Plan tab's Targeting block shows for a Google brief (#6560): where it targets, who it targets and what
 * creative assets it needs. Read from the brief's Google Search copy, so a saved brief carries it with the rest.
 */
export interface GoogleBriefTargeting {
  locations: GoogleBriefLocation[];
  /** `null` when the brief recommends no audience. */
  audience: GoogleBriefAudience | null;
  /** `''` when the brief has no assets note. */
  assetsNote: string;
}

/**
 * What the generated Google copy is checked against (#6679): the event's name, its human-readable
 * dates, its city and, when known, its ISO 3166-1 alpha-2 country, whose English name counts as a
 * place like the city. Build it with `googleBriefEventFacts`, which turns anything not a string into ''.
 */
export interface GoogleBriefEventFacts {
  name: string;
  dates: string;
  city: string;
  countryCode: string;
}

/** A word in an event's name that says which foundation presents it, and that foundation's slug (#7401). */
export interface GoogleBusinessNameEventFoundation {
  pattern: RegExp;
  slug: string;
}

/**
 * The brief's lines a Demand Gen video ad is filled from (#7092), each list in the order the Implement tab tries them.
 * Width, repeats and the count are left to the caller, which fits and caps each list to its field.
 */
export interface GoogleDemandGenVideoSeedSource {
  headlines: unknown[];
  longHeadlines: unknown[];
  descriptions: unknown[];
  /** The business names to try, in order (#7401): the caller takes the first that fits its field. */
  businessNames: unknown[];
  /** One of `GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION`'s values, or '' when the brief's is not on that list. */
  callToAction: string;
}

/** A hard-fail rule of the paid-media reviewer's Google ad copy rules (#6995). */
export type GoogleCopyRule = 'urgency' | 'scholarship' | 'other-event' | 'other-year' | 'punctuation' | 'parent-org';

/** One rule a line of Google ad copy breaks, with the words that break it (#6995). */
export interface GoogleCopyRuleBreak {
  rule: GoogleCopyRule;
  match: string;
}

/** A warning rule of the paid-media reviewer's Google ad copy rules (#7013): the copy can go to Google, but should be looked at first. */
export type GoogleCopyWarningRule = 'near-duplicate' | 'event-name-repeated' | 'restates-headline' | 'clipped' | 'job-promise' | 'under-cap' | 'few-sitelinks';

/** One warning about a Google ad's copy (#7013), with the sentence the Implement tab shows. */
export interface GoogleCopyWarning {
  rule: GoogleCopyWarningRule;
  message: string;
}

/** One Google ad's copy as the Implement tab holds it, and the widths its lines are held to (#7013). */
export interface GoogleCopyWarningInput {
  /** The brief's program type: a course's copy is exempt, as from the hard-fail rules (#6995). Unknown is judged as an event. */
  programType?: CampaignProgramType;
  /** The event's name as the tab holds it; years in it are ignored. Empty when unknown. */
  eventName: string;
  headlines: readonly unknown[];
  descriptions: readonly unknown[];
  /**
   * The ad's long headlines: the responsive display ad's one (#7399); left out for ads that take none. Judged for clipped
   * forms and job promises, as a line a description must not repeat, and for length when `widths.longHeadline` is given;
   * never paired with the headlines, which it stands in for.
   */
  longHeadlines?: readonly unknown[];
  /** Whether Google tries the headlines as alternatives for one slot (a responsive display ad, #7399) rather than showing several together. */
  headlinesAlternate?: boolean;
  /** The Search ad's display paths, path 1 first; empty for other ads. Path 2 is judged only beside a path 1, as Google shows it. */
  paths?: readonly unknown[];
  /** How many sitelinks the Search campaign carries; left out for ads that take none, which are not judged on it (#7084). */
  sitelinkCount?: number;
  widths: { headline: number; description: number; path?: number; longHeadline?: number };
}

/** One responsive display ad for `googleDisplayCopyWarnings` (#7399): the single ad, or a named ad group's with its name. */
export interface GoogleDisplayCopyWarningAd {
  /** The named ad group's name as the create sends it; left out for the single Display ad. */
  groupName?: string;
  /** The ad as the create sends it (`displayCreative` or a group's `creative`); anything else reads as no copy. */
  creative: unknown;
}

/** A Display campaign's ads as Create would send them, and the widths their lines are held to (#7399). */
export interface GoogleDisplayCopyWarningInput {
  /** As {@link GoogleCopyWarningInput.programType}. */
  programType?: CampaignProgramType;
  /** As {@link GoogleCopyWarningInput.eventName}. */
  eventName: string;
  ads: readonly GoogleDisplayCopyWarningAd[];
  widths: { headline: number; longHeadline: number; description: number };
  /** The most headlines and descriptions an ad takes; a list over its count is not judged, as Create refuses it anyway. */
  maxCounts: { headline: number; description: number };
}

/**
 * The event's first and last day as comparable keys (month × 100 + day), read by
 * `parseGoogleEventDayRange`. `wraps` marks a range over New Year, whose January keys are shifted by
 * 1200 so the range stays in order.
 */
export interface GoogleEventDayRange {
  start: number;
  end: number;
  wraps: boolean;
}

/** Where `googleShortDescriptionCut` found a short Google description, and the line it becomes (#6850). */
export interface GoogleShortDescriptionCut {
  /** The copy the line is in: the Search ad's descriptions or the Demand Gen ad's. */
  list: 'search' | 'demandGen';
  /** The line's index in that list. */
  index: number;
  /** The line cut back to its last whole sentence that fits. */
  text: string;
}

/** What `fitGoogleDescriptions` needs besides the lines (#6794). */
export interface GoogleDescriptionFitOptions {
  maxWidth: number;
  /** The fewest descriptions the ad must keep (Search 2, Demand Gen its own minimum). */
  minLines: number;
  /** A character's width (Google's display width for Google lines); UTF-16 units when absent. */
  charWidth?: (char: string) => number;
  /** The event's days, to check the dates each fitted line names; `null` or absent when unknown. */
  eventDays?: GoogleEventDayRange | null;
}

/** The span the copy prompt asks a Google description to land in, in characters and in words (#7088). */
export interface GoogleDescriptionSpan {
  floor: number;
  ceiling: number;
  floorWords: number;
  ceilingWords: number;
}

/** One ad's Google descriptions, and the limit they are held to, for `googleDescriptionsToRewrite` (#7088). */
export interface GoogleDescriptionRewriteList {
  lines: readonly unknown[];
  maxWidth: number;
}

/** A description to send back to the model: where it sits, what it says, and the limit its rewrite must fit (#7088). */
export interface GoogleDescriptionRewriteTarget {
  /** The copy the line is in: the Search ad's descriptions or the Demand Gen ad's. */
  list: 'search' | 'demandGen';
  /** Its index in that list's lines. */
  index: number;
  text: string;
  maxWidth: number;
}

/** A generated Reddit headline to send back to the model: the index of its variant and what it says (#7476). */
export interface RedditHeadlineRewriteTarget {
  /** Its variant's index in the brief's `reddit_promoted.variants`. */
  index: number;
  text: string;
}

/** A line of the brief's Google copy that breaks an ad copy rule and is sent back to be rewritten, up to `GOOGLE_COPY_RULE_REWRITE_ATTEMPTS` times (#7096, #7145). */
export interface GoogleCopyRuleRewriteTarget {
  /** The copy the line is in: the Search ad's or the Demand Gen ad's. */
  list: 'search' | 'demandGen';
  field: 'headlines' | 'long_headlines' | 'descriptions';
  /** Its index in that field's lines. */
  index: number;
  text: string;
  maxWidth: number;
  /** The rules it breaks, after the punctuation repair. */
  breaks: GoogleCopyRuleBreak[];
}

/** The Search and Demand Gen copy blocks a brief's Google lines are read from and rewritten in (#7096). */
export interface GoogleCopyRuleRewriteBlocks {
  search?: Record<string, unknown>;
  demandGen?: Record<string, unknown>;
}

/** One text field of a LinkedIn, Meta or Reddit ad variant, as `checkSocialAdVariants` holds it (#6860). */
export interface SocialAdCopyField {
  /** The field's key on the variant, such as `headline`, `intro_text`, `primary_text` or `description`. */
  key: string;
  /** The platform's limit for the field, in characters. */
  maxWidth: number;
  /** Whether a variant without this field cannot run, so one left empty is only kept when nothing better remains. */
  required: boolean;
  /**
   * Whether the event's name in this field counts as the ad naming the event; `true` when absent. `false` for a field
   * the published ad does not show.
   */
  namesEvent?: boolean;
}

/** What `checkSocialAdVariants` needs besides the variants (#6860). */
export interface SocialAdVariantCheckOptions {
  /** The variant's text fields, the headline first: an event name, when one is missing, goes into the first. */
  fields: readonly SocialAdCopyField[];
  /** The fewest variants the platform's ad takes; lines that read badly are kept only to reach it. */
  minVariants: number;
  /** The event's facts, for the date and name checks; absent when the brief has none. */
  event?: Partial<GoogleBriefEventFacts> | null;
}

export type DateRangeOption = 7 | 14 | 30;

export type CampaignGoal = 'conversions' | 'brand-awareness' | 'traffic' | 'lead-generation' | 'engagement';

export type CampaignProgramType = 'events' | 'education';

/** One job a generated Google event headline can do, and how many of an ad's headlines may do it (#7002). */
export interface GoogleHeadlineJob {
  /** What the headline says, as the prompt names it. */
  job: string;
  /** How many headlines do this job: one, or a range such as "1-2". */
  count: string;
}

/**
 * How a campaign reaches its audience — the second selector after the program type.
 *
 * `survey` is a SURFACE, not a kind of email: its brief is authored from a pasted source document
 * and a promoted URL rather than a scraped event page, and its stages name which ASSET is promoted
 * rather than which send in a series it is. Upstream keys a brief on `(project, slug, delivery,
 * stage)`, so modelling it as an email stage would put a survey brief in the same identity slot as
 * that event's sends and let one displace the other.
 */
export type CampaignDeliveryType = 'paid-marketing' | 'email' | 'survey' | 'newsletter';

/**
 * `lead_generation` (#7563, linuxfoundation/lfx-v2-campaign-service#946) is Reddit's LEAD_GENERATION objective as an offsite
 * lead campaign, optimizing toward the pixel's LEAD event. Offered only while `CampaignListResult.redditLeadGenerationEnabled`.
 */
export type RedditObjective = 'awareness' | 'traffic' | 'conversions' | 'video_views' | 'lead_generation';

/** A Reddit campaign bid strategy (D11, lfx-v2-campaign-service#883) — see `REDDIT_BID_STRATEGIES`. */
export type RedditBidStrategy = (typeof REDDIT_BID_STRATEGIES)[number];

/** The Reddit bid strategy as edited: `null` is "No target", the default; `amount` is `null` until a number is entered. */
export interface RedditBidStrategyDraft {
  strategy: RedditBidStrategy | null;
  amount: number | null;
}

/** The bid type a Reddit manual bid is in (`reddit.ManualBidSupported`, lfx-v2-campaign-service#943) — see `REDDIT_MANUAL_BID_TYPES`. */
export type RedditManualBidType = (typeof REDDIT_MANUAL_BID_TYPES)[number];

/** What the Reddit Bidding control's manual bid depends on (#7562). */
export interface RedditManualBidInput {
  objective: RedditObjective;
  /** The video goal the create sends, or `null` when it sends none. */
  videoGoal: RedditVideoGoal | null;
  /** Whether the create sends per-ad-group budgets (`redditAdGroupBudgetsField`), turning campaign budget optimization off. */
  adGroupBudgets: boolean;
  /** Whether the tab offers per-ad-group budgets (`CampaignListResult.redditAdGroupBudgetsEnabled`), so a refusal can name them as the fix. */
  adGroupBudgetsOffered: boolean;
  /** `CampaignListResult.redditManualCpmCpvEnabled`: `null` until a read has answered. */
  enabled: boolean | null;
}

/** One choice in the Reddit target cost or cost cap picker (`REDDIT_BID_STRATEGY_OPTIONS`). */
export interface RedditBidStrategyOption {
  value: RedditBidStrategy;
  label: string;
  description: string;
}

/** What `redditBidStrategyRefusal` and `redditBiddingWithStrategy` read: the strategy draft and what it depends on. */
export interface RedditBidStrategyInput {
  draft: RedditBidStrategyDraft;
  /** `CampaignListResult.redditBidStrategiesEnabled`: `null` until a read has answered. */
  enabled: boolean | null;
  /** The Reddit Bidding control's choice: a strategy needs Automatic. */
  baseStrategy: CampaignBiddingStrategy;
  objective: RedditObjective;
}

/**
 * `redditConfig.bidding`: {@link CampaignBiddingConfig}, or a Reddit bid strategy with its amount (D11,
 * lfx-v2-campaign-service#883). `bidAmount` is the max CPC for `manual`, and the target cost or cost cap per result, in
 * the ad account's currency, for `targetCost` and `costCap`. Only while `CampaignListResult.redditBidStrategiesEnabled`.
 */
export interface RedditBiddingConfig {
  strategy: CampaignBiddingStrategy | RedditBidStrategy;
  bidAmount?: number;
}

/** An objective the picker currently offers — a subset of `RedditObjective`, see that constant. */
export type SelectableRedditObjective = (typeof REDDIT_SELECTABLE_OBJECTIVES)[number];

/** One of the promoted-post CTA labels Reddit accepts — see `REDDIT_CALL_TO_ACTIONS`. */
export type RedditCallToAction = (typeof REDDIT_CALL_TO_ACTIONS)[number];

/** An image type a creative-asset upload accepts — see `CREATIVE_ASSET_MIME_TYPES`. */
export type CreativeAssetMimeType = (typeof CREATIVE_ASSET_MIME_TYPES)[number];

/** A type the creative-asset upload route accepts: an image, the MP4 video (#5764 row 18) or the PDF (campaign-service#665) — see `CREATIVE_ASSET_UPLOAD_MIME_TYPES`. */
export type CreativeAssetUploadMimeType = (typeof CREATIVE_ASSET_UPLOAD_MIME_TYPES)[number];

/** What a creative asset is for (lfx-v2-campaign-service#717): a `logo` fills only logo slots, an `image` never does. */
export type CreativeAssetRole = (typeof CREATIVE_ASSET_ROLES)[number];

/** Where an image upload in the create form stands; a finished upload is its asset id being set. */
export type CreativeAssetUploadStatus = 'idle' | 'uploading' | 'error';
/**
 * Which Implement-tab control a creative-asset upload belongs to. `CampaignService` keeps the latest
 * upload per owner, so a pick on one platform never cancels or takes over another's.
 * `google` is ONE owner across every Google image slot: a new pick in any slot replaces a Google
 * upload still running in another, as a second Meta pick replaces the first. `meta-video` is ONE owner across the Meta
 * variants' videos (#6332), apart from the Meta image's, so a video pick never cancels the image upload.
 * `hubspot` is the newsletter header image on the email surface.
 */
export type CreativeAssetUploadOwner =
  | 'reddit'
  | 'meta'
  | 'meta-video'
  | 'linkedin'
  | 'google'
  | 'microsoft'
  | 'twitter'
  | 'hubspot'
  /** A newsletter issue's image slot N: each slot's upload is its own, so two slots' do not abort each other. */
  | `hubspot-image-${number}`;

/**
 * The one non-image type a library upload pick takes (`enqueueCreativeAssetUploads`): a PDF for a LinkedIn document ad
 * (campaign-service#665) or an MP4 for a Reddit video post (#6108 row 8). `null` where it is used means images only.
 */
export type CreativeAssetQueueKind = Exclude<CreativeAssetUploadMimeType, CreativeAssetMimeType>;

/**
 * A creative asset campaign-service stored for a brief (`upload-creative-asset`), as the BFF
 * returns it to the browser.
 *
 * `created` is false when an identical image had already been uploaded to the same brief:
 * campaign-service dedupes on the content checksum and returns the existing row (200 rather than
 * 201), so the `id` is equally usable either way.
 */
export interface CreativeAssetUploadResult {
  id: string;
  /** The verified type: an image, or `video/mp4` for a LinkedIn video ad (#5764 row 18). */
  mimeType: CreativeAssetUploadMimeType;
  byteSize: number;
  checksum: string;
  created: boolean;
  /** The role campaign-service stored (#6839); absent when it has none. */
  role?: CreativeAssetRole;
}

/**
 * campaign-service's `CreativeAsset` as the upload answers it (`design/brief.go`). `created` is
 * the string `"true"`/`"false"` upstream, mirroring its 201/200 split.
 */
export interface CampaignServiceCreativeAsset {
  id: string;
  project_id: string;
  brief_id: string;
  mime_type: string;
  byte_size: number;
  checksum: string;
  /**
   * Pixel dimensions as read from the image header at upload. OPTIONAL upstream, and absent means
   * UNKNOWN rather than 0: the service began recording them in migration 000047, so an asset stored
   * before it has none and never will until a backfill runs. Carrying a fabricated 0 would read to a
   * slot matcher as "fails every minimum", which is a different and wrong answer.
   */
  width?: number;
  height?: number;
  /** OPTIONAL upstream (lfx-v2-campaign-service#717): absent means unset, placed by shape alone. */
  role?: string;
  created?: 'true' | 'false';
}

/** campaign-service's `creative-asset-list` — the brief's library plus the quota an upload is judged against. */
export interface CampaignServiceCreativeAssetList {
  assets: CampaignServiceCreativeAsset[];
  count: number;
  count_limit: number;
  bytes_used: number;
  bytes_limit: number;
}

/** campaign-service's `creative-slot-assignment` — one platform image slot and the assets that fill it. */
export interface CampaignServiceCreativeSlotAssignment {
  slot_key: string;
  platform: string;
  /** Absent where the platform has a single ad shape. */
  channel?: string;
  slot: string;
  label: string;
  requirement: string;
  asset_ids: string[];
  min_count: number;
  max_count: number;
}

/** campaign-service's `creative-slot-gap` — one required rule the library cannot meet. */
export interface CampaignServiceCreativeSlotGap {
  platform: string;
  channel?: string;
  /** Absent when the requirement spans several slots and no single one is required on its own. */
  slot_key?: string;
  label: string;
  need: number;
  reason: string;
}

/** campaign-service's `creative-asset-plan` — which stored assets fit which slots, and what is missing. */
export interface CampaignServiceCreativeAssetPlan {
  platforms: string[];
  assignments: CampaignServiceCreativeSlotAssignment[];
  gaps: CampaignServiceCreativeSlotGap[];
  unclassified: string[];
  unused: string[];
}

/**
 * One stored creative asset as the browser sees it.
 *
 * `width`/`height` stay optional here for the same reason they are optional upstream — absent means
 * the dimensions were never recorded, which a slot grid must render as "unknown", not as "0".
 */
export interface StoredCreativeAsset {
  id: string;
  projectId: string;
  briefId: string;
  mimeType: CreativeAssetMimeType;
  byteSize: number;
  checksum: string;
  width?: number;
  height?: number;
  /** What campaign-service stored the asset as (#6839); absent means unset. */
  role?: CreativeAssetRole;
}

/**
 * A stored MP4 (#5764 row 18): listed apart from the images, which every image slot draws from, so it can be deleted to
 * free the brief's quota. campaign-service records no file name or pixel size for it.
 */
export interface StoredCreativeVideo {
  id: string;
  byteSize: number;
  checksum: string;
}

/**
 * A stored PDF (linuxfoundation/lfx-v2-campaign-service#665): the source of a LinkedIn document ad, listed apart from the
 * images, which every image slot draws from. campaign-service records no file name or pixel size for it.
 */
export interface StoredCreativeDocument {
  id: string;
  byteSize: number;
  checksum: string;
}

/** One stored video as the library lists it (#5764 row 18), and whether it may be deleted now. */
export interface LinkedInStoredVideoRow {
  id: string;
  /** "Video 1 (ab12cd34)": the library's order and the checksum's start, since campaign-service records no file name. */
  label: string;
  byteSize: number;
  /** Whether an ad on the tab names it, which offers "Remove from ads" and holds Delete. */
  inUse: boolean;
  deleteDisabled: boolean;
  /** Why Delete is off, or `''`. */
  note: string;
}

/** One stored PDF as the library lists it (campaign-service#665), and whether it may be deleted now. */
export interface LinkedInStoredDocumentRow {
  id: string;
  /** "PDF 1 (ab12cd34)": the library's order and the checksum's start, since campaign-service records no file name. */
  label: string;
  byteSize: number;
  /** Whether the LinkedIn document ad on the tab names it, which offers "Remove from ad" and holds Delete. */
  inUse: boolean;
  deleteDisabled: boolean;
  /** Why Delete is off, or `''`. */
  note: string;
}

/**
 * A brief's creative-asset library plus its quota.
 *
 * The limits travel with the list rather than only in the 409 an upload returns, so a folder upload
 * knows before it starts how many assets and bytes it may still add — instead of discovering the
 * brief is full by sending file 51 and being refused.
 */
export interface CreativeAssetLibrary {
  /** The stored images. Never a video: every image slot and picker reads this list. */
  assets: StoredCreativeAsset[];
  /** The stored videos (#5764 row 18), shown only so they can be deleted. `count` and `bytesUsed` include them. */
  videos: StoredCreativeVideo[];
  /** The stored PDFs (campaign-service#665), which only a LinkedIn document ad uses. `count` and `bytesUsed` include them. */
  documents: StoredCreativeDocument[];
  count: number;
  countLimit: number;
  bytesUsed: number;
  bytesLimit: number;
}

/**
 * Where one file of a library upload stands.
 *
 * Every file an operator picks ends in exactly one of the four outcomes — `uploaded`, `present`
 * (identical bytes were already stored, so nothing was added), `refused` (the file can never be
 * stored as it is) or `failed` (it might be on another try) — or in `cancelled`. None is ever
 * dropped from the list: a file that was skipped without saying so is the one an operator later
 * hunts for in six ad managers.
 */
export type CreativeAssetQueueItemStatus = 'waiting' | 'uploading' | 'uploaded' | 'present' | 'refused' | 'failed' | 'cancelled';

/** Why a file was refused. `quota` is campaign-service's 409; the rest are checked before sending. */
export type CreativeAssetQueueRefusal = 'type' | 'size' | 'quota' | 'subfolder' | 'other';

/** One file of a library upload, as `CampaignService` reports it. */
export interface CreativeAssetQueueItem {
  /** Unique within the queue — two files can share a name when picked from different folders. */
  id: string;
  /**
   * The brief the file is stored against. The queue is one serial lane across briefs, so a pick on
   * a second brief waits its turn rather than erasing what the first brief's run reported.
   */
  briefId: string;
  projectSlug: string;
  name: string;
  byteSize: number;
  status: CreativeAssetQueueItemStatus;
  /** Set only on `refused`. */
  refusal: CreativeAssetQueueRefusal | null;
  /** The outcome as a sentence for the operator; empty while waiting or uploading. */
  message: string;
  /** The stored asset's id on `uploaded` and `present`; empty otherwise. */
  assetId: string;
}

/** How one library upload outcome reads: its label and its badge's Tailwind classes. */
export interface CreativeAssetQueueStatusView {
  label: string;
  badge: string;
}

/** A library upload item as the upload list renders it, its outcome's label and badge resolved. */
export interface CreativeAssetQueueRow extends CreativeAssetQueueItem {
  statusLabel: string;
  statusBadge: string;
  retryable: boolean;
}

/** The library upload's read of the brief's quota. `error` keeps no library: a guessed headroom would mislead. */
export interface CreativeAssetLibraryQuotaState {
  status: 'loading' | 'ready' | 'error';
  library: CreativeAssetLibrary | null;
}

/** One quota read tagged with the brief it was for, so a re-read can keep showing that brief's last answer. */
export interface CreativeAssetLibraryQuotaRead {
  briefId: string;
  quota: CreativeAssetLibraryQuotaState;
}

/** One platform image slot and the stored assets that fill it, best fit first. */
export interface CreativeSlotAssignment {
  slotKey: string;
  platform: string;
  channel?: string;
  slot: string;
  label: string;
  /** The slot's rule as an operator-readable sentence, carried even on a full slot. */
  requirement: string;
  assetIds: string[];
  minCount: number;
  maxCount: number;
}

/** One required slot or cross-slot rule the library leaves short. */
export interface CreativeSlotGap {
  platform: string;
  channel?: string;
  slotKey?: string;
  label: string;
  need: number;
  reason: string;
}

/** The computed slot grid for a brief's library. A pure read — nothing is attached to anything. */
export interface CreativeAssetPlan {
  platforms: string[];
  assignments: CreativeSlotAssignment[];
  gaps: CreativeSlotGap[];
  unclassified: string[];
  unused: string[];
}

/**
 * One row of the slot-coverage grid: a slot the plan filled, a slot it left short, or a
 * cross-slot requirement that names no single slot.
 *
 * Assembled from a plan's `assignments` and `gaps` TOGETHER, because the two describe the same
 * slot from opposite sides — a slot holding one of the two images it needs appears in both, and
 * rendering them as separate rows would show an operator the same slot twice with contradictory
 * answers.
 */
export interface CreativeSlotCoverageRow {
  key: string;
  label: string;
  /** The slot's rule as a sentence, when the plan carried an assignment for it. */
  requirement: string;
  /** How many stored assets the plan placed here. Zero for a slot with no assignment at all. */
  filled: number;
  /** How many more this slot or rule still needs. Zero when nothing is missing, including a row the form already fills. */
  need: number;
  /** The plan's own words for why it is short. Empty when nothing is missing. */
  reason: string;
  status: 'filled' | 'short' | 'missing';
  statusLabel: string;
  /**
   * The count as a phrase: `filled` against the slot's minimum where the plan carried an
   * assignment and that minimum is above zero, a bare stored count where the slot states no
   * minimum, `0` against the outstanding need where the plan carried only a gap, and empty for a
   * cross-slot requirement, which has no single slot to count in. A row the host's form already
   * fills (#4833) reads `N in the form` instead, summed across a cross-slot rule's member slots.
   */
  countText: string;
}

/** The coverage rows for one platform, or for one channel within a platform. */
export interface CreativeSlotCoverageGroup {
  key: string;
  /** The platform's display label, with its channel appended when the plan named one. */
  label: string;
  rows: CreativeSlotCoverageRow[];
  /** Rows still short or missing — what an operator has to act on in this group. */
  openCount: number;
}

/**
 * The slot grid's own read of `get-asset-plan`.
 *
 * `idle` is NOT `ready` with an empty plan: before a brief is saved there is nothing to plan
 * against, and an empty plan rendered as a result would read as "no gaps — this library can
 * launch", which is the one thing it does not mean.
 */
export interface CreativeSlotCoverageState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  plan: CreativeAssetPlan | null;
  message: string;
}

/** One of the concrete video optimization goals Reddit accepts — see `REDDIT_VIDEO_GOALS`. */
export type RedditVideoGoal = (typeof REDDIT_VIDEO_GOALS)[number];

/** A pixel event a Reddit `conversions` campaign may optimize toward (#6108 row 2) — see `REDDIT_CONVERSION_EVENTS`. */
export type RedditConversionEvent = (typeof REDDIT_CONVERSION_EVENTS)[number];

/** Why part of `redditConfig` cannot be sent: the field it names (`redditConfig.conversionEvent`) and a sentence. Never echoes a caller value. */
export interface RedditConfigRefusal {
  field: string;
  message: string;
}

/**
 * What `redditCreateRefusal` reads (#5980): the Reddit section's state as the Implement tab holds it, one flat object of
 * plain values, like `LinkedInCreateRefusalInput`.
 */
export interface RedditCreateRefusalInput {
  budgetUsd: number;
  /** How many geo targets and regions, cities and DMAs the request would carry (`redditSentGeoTargets`, #6108 row 7). */
  geoTargetCount: number;
  videoGoalError: string | null;
  videoPostError: string | null;
  /** Why the stored video post cannot be sent (`redditVideoPostCreateRefusal`, #6108 row 8), or `null`. */
  videoAssetRefusal: string | null;
  /** Why the carousel cannot be sent (`redditCarouselCreateRefusal`, #7481), or `null`; absent reads as `null`. */
  carouselRefusal?: string | null;
  /** Why the conversion event cannot be sent yet (`redditConversionEventBlock`), or `null`. */
  conversionEventBlock: string | null;
  /** Why the custom audiences cannot be sent yet (`redditCustomAudiencesBlock`), or `null`. */
  customAudiencesBlock: string | null;
  /** Why the custom audience lists break campaign-service's rules (`redditCustomAudiencesRefusal`), or `null`. */
  customAudiencesRefusal: string | null;
  /** Why the excluded communities and countries cannot be sent yet (`redditTargetingExclusionsBlock`), or `null`. */
  targetingExclusionsBlock: string | null;
  /** Why the exclusion lists break campaign-service's rules (`redditTargetingExclusionsDraftRefusal`), or `null`. */
  targetingExclusionsRefusal: string | null;
  /** Why the regions, cities and DMAs break campaign-service's rules (`redditSubCountryGeoDraftRefusal`, #6108 row 7), or `null`. */
  subCountryGeoRefusal: string | null;
  /** Why the excluded regions, cities and DMAs break campaign-service's rules (`redditExcludedSubCountryGeoDraftRefusal`, D12), or `null`. */
  excludedSubCountryGeoRefusal: string | null;
  /** Why the target cost or cost cap cannot be sent (`redditBidStrategyRefusal`, D11), or `null`. */
  bidStrategyRefusal: string | null;
  /** Why the placements or devices cannot be sent (`redditDeliveryRefusal`), or `null`. */
  deliveryRefusal: string | null;
  /** Why the gender, languages or schedule cannot be sent yet (`redditDemographicsBlock`, #6108 row 9), or `null`. */
  demographicsBlock: string | null;
  /** Why the display URL would be refused: a shape campaign-service rejects, or off the registration URL's domain (`redditPostOptionsDraftRefusal`, #7477); else `null`. */
  postOptionsRefusal: string | null;
  /** Why the third-party trackers would be refused (`redditEventTrackersDraftRefusal`, D14), or `null`. */
  eventTrackersRefusal: string | null;
  /** Why the negative keywords would be refused, or are held while this deployment cannot send them (`redditNegativeKeywordsDraftRefusal`, cs#901), or `null`. */
  negativeKeywordsRefusal: string | null;
  /** Why the per-ad-group budgets would be refused, or are held (`redditAdGroupBudgetsDraftRefusal`, cs#902), or `null`. */
  adGroupBudgetsRefusal: string | null;
  /** Why the spend cap would be refused, or is held (`redditSpendCapDraftRefusal`, cs#902), or `null`. */
  spendCapRefusal: string | null;
  /** Why the gender, languages or schedule break campaign-service's rules (`redditDemographicsDraftRefusal`, #6108 row 9), or `null`. */
  demographicsRefusal: string | null;
  /** Why the variants break campaign-service's one ad per variant rules (`redditAdPerVariantRefusal`), or `null`. */
  variantsRefusal: string | null;
  /** Why the budget is below Reddit's $5 a day over the flight (`redditBudgetFloorWarning`, cs#703), or `null` (#6877). */
  budgetFloorWarning: string | null;
  /** Why the create would make no ad (`redditNoAdWarning`), or `null` (#6877). */
  noAdWarning: string | null;
  /** The image and authored-post controls are offered (`redditCreativeAvailable`), so an image is a remedy for no ad. */
  creativeAvailable: boolean;
  /** Why the pasted image is not a size Reddit image ads work in (`redditImageSizeRefusal`, #7304), or `null`. */
  imageSizeRefusal: string | null;
  /** The objective is one the picker does not offer now (`redditObjectiveIsUnavailable`), such as a draft's Lead Generation with its flag off (#7563); absent reads as `false`. */
  objectiveUnavailable?: boolean;
}

/** One image size Reddit image ads work in (#7304, `REDDIT_IMAGE_SIZES`). */
export interface RedditImageSize {
  /** The shape's name, such as `Portrait`. */
  label: string;
  /** The aspect ratio as written, such as `4:5`. */
  ratio: string;
  width: number;
  height: number;
}

/** What `redditCreateCapabilityBlock` reads (#6877), on the terms of `GoogleCreateCapabilityFacts`. */
export interface RedditCreateCapabilityFacts {
  /** The Reddit section is shown: Reddit Ads is among the selected platforms. */
  redditSelected: boolean;
  /** The Reddit create capability (`redditCreativeEnabled`): `null` until a read has answered. */
  redditCreativeEnabled: boolean | null;
  /** Where the create-capability read stands. */
  read: CampaignCapabilityReadState;
  /** The brief has been saved, so a read has a brief id to run against. */
  briefSaved: boolean;
  /** Briefs are not persisted on this deployment, so no read can run (see `GoogleCreateCapabilityFacts.persistenceOff`). */
  persistenceOff: boolean;
}

/** What `microsoftCreateCapabilityBlock` reads (#7003), on the terms of `RedditCreateCapabilityFacts`. */
export interface MicrosoftCreateCapabilityFacts {
  /** The Microsoft section is shown: Microsoft Ads is among the selected platforms. */
  microsoftSelected: boolean;
  /** The Microsoft schedule capability (`microsoftScheduleEnabled`): `null` until a read has answered. */
  microsoftScheduleEnabled: boolean | null;
  /** Where the create-capability read stands. */
  read: CampaignCapabilityReadState;
  /** The brief has been saved, so a read has a brief id to run against. */
  briefSaved: boolean;
  /** Briefs are not persisted on this deployment, so no read can run (see `GoogleCreateCapabilityFacts.persistenceOff`). */
  persistenceOff: boolean;
}

/** A platform whose budget the brief's total seeds (#6993). */
export type CampaignBriefBudgetPlatform = 'google-ads' | 'linkedin-ads' | 'meta-ads' | 'reddit-ads';

/** Each seeded platform's weight in the split of the brief's total (`campaignBriefBudgetWeights`, #6993). */
export type CampaignBriefBudgetWeights = Partial<Record<CampaignBriefBudgetPlatform, number>>;

/** The brief's total split across the selected platforms (`campaignBriefBudgetSplit`, #6993). */
export interface CampaignBriefBudgetSplit {
  /** Each selected platform's share for the flight, to the cent. The shares add up to the brief's total. */
  shares: Partial<Record<CampaignBriefBudgetPlatform, number>>;
  /** Where the figures came from, shown under each budget while it still holds its seed. */
  note: string;
}

/** What `redditBriefBudgetSeed` reads (#6877, #6993). */
export interface RedditBriefBudgetSeedInput {
  /** Reddit's share of the brief's total (`campaignBriefBudgetSplit`), or `null` when the brief names no total. */
  share: number | null;
  /** The flight the seed opens with, `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  /** Now, in milliseconds, passed in so the rule stays a pure function. */
  nowMs: number;
}

/**
 * Whether this deployment can send each Reddit create field the create route holds to campaign-service's rules
 * (`redditCreateConfigRefusal`, #6108 rows 1-3 and 5-9, plus bidding, the uploaded image and the per-campaign pixel),
 * one flag read each.
 */
export interface RedditCreateConfigCapabilities {
  bidding: boolean;
  /** `targetCost` and `costCap` as `bidding.strategy` (D11). */
  bidStrategies: boolean;
  conversionEvent: boolean;
  customAudiences: boolean;
  targetingExclusions: boolean;
  subCountryGeo: boolean;
  placements: boolean;
  demographics: boolean;
  budgetType: boolean;
  video: boolean;
  /** Reddit carousel posts (#7481, `canSetRedditCarousel`). */
  carousel: boolean;
  imageAsset: boolean;
  adPerVariant: boolean;
  conversionPixel: boolean;
  allowComments: boolean;
  displayUrl: boolean;
  attributionWindow: boolean;
  /** #7560: `redditConfig.trafficGoal`. */
  trafficGoal: boolean;
  /** D14: `redditConfig.eventTrackers`. */
  eventTrackers: boolean;
  /** D12: `redditConfig.excludedSubCountryGeoTargets`. */
  excludedSubCountryGeo: boolean;
  /** cs#901: `redditConfig.negativeKeywords`. */
  negativeKeywords: boolean;
  /** cs#902: `redditConfig.adGroupBudgets`. */
  adGroupBudgets: boolean;
  /** cs#902: `redditConfig.spendCap`. */
  spendCap: boolean;
  /** cs#946: `redditConfig.objective` `lead_generation` (#7563). */
  leadGeneration: boolean;
  /** cs#943: a manual CPM (awareness) or CPV15 (15-second video views) bid with per-ad-group budgets (#7562). */
  manualCpmCpv: boolean;
}

/** The three inputs needed to author a promoted post, once a creator has decided to author one. */
export interface RedditAuthoredPostInput {
  imageUrl: string;
  headline: string;
  callToAction: RedditCallToAction;
}

export interface RedditObjectiveParams {
  readonly redditObjective: string;
  readonly bidType: 'CPM' | 'CPC';
  /** Reserved for future manual-bid support; unused while campaign strategy is BIDLESS. */
  readonly bidValue: number;
  /**
   * The goal this objective always optimizes toward, where it has one.
   *
   * Optional because `video_views` does not: Reddit has no bare `VIDEO_VIEWS` goal, so the concrete
   * goal is resolved per campaign from the request's `videoGoal` rather than baked into the table.
   * Read it through `resolveRedditOptimizationGoal`, never directly — the direct read is what sent
   * an unacceptable goal to Reddit (#3449).
   */
  readonly optimizationGoal?: string;
  readonly viewThroughConversionType?: string;
}

export interface CampaignDeliveryTypeOption {
  id: CampaignDeliveryType;
  label: string;
  breadcrumbLabel: string;
  /** Disabled options render but can't be selected (e.g. a channel still in build). */
  disabled?: boolean;
}

export interface CampaignProgramTypeOption {
  id: CampaignProgramType;
  label: string;
  breadcrumbLabel: string;
  urlLabel: string;
  urlPlaceholder: string;
  urlHelp: string;
  goalLabel: string;
  audiencePlaceholder: string;
  valuePropPlaceholder: string;
}

/**
 * A tab in the PAID flow's tablist. Identical to `CampaignPhase`: every paid tab is a phase.
 *
 * Kept as its own name rather than using `CampaignPhase` directly at the call sites, so the two
 * flows' tab types read symmetrically and a future paid-only tab has somewhere to go.
 */
export type CampaignPaidTab = CampaignPhase;

/**
 * A tab in the EMAIL flow's tablist.
 *
 * Widened past `CampaignPhase` rather than widening the phase union, because `'audience'` is not
 * a phase: it is a tool that operates on the brief the phases produce. Nothing upstream reports
 * `"audience"` as a brief's phase.
 */
export type CampaignEmailTab = CampaignPhase | 'audience';

/**
 * Any tab id, for the shared `CampaignTabOption` shape the two lists both use.
 *
 * Deliberately NOT the type of `selectedTab`/`selectTab`: typing those with the union let
 * `selectTab('audience', 'paid-marketing')` compile, which leaves the paid flow selected on a
 * tab it renders no panel for. Each flow's signal carries its own narrower type so the compiler
 * rejects a cross-flow id.
 */
export type CampaignTab = CampaignPaidTab | CampaignEmailTab;

export interface CampaignTabOption {
  id: CampaignTab;
  label: string;
  icon: string;
}

export interface CampaignPlatformOption {
  id: CampaignPlatform;
  label: string;
  icon: string;
  /** CREATE is off for the platform: the Ad Channels picker and the Implement tab do not offer it. */
  disabled?: boolean;
  /**
   * Whether the Monitoring tab offers the platform's monitor, independently of `disabled`. Omitted,
   * it follows create (offered unless `disabled`); see `campaignPlatformMonitorable`.
   */
  monitorable?: boolean;
}

export interface CampaignGoalOption {
  id: CampaignGoal;
  label: string;
}

// ---------------------------------------------------------------------------
// Campaign Name Structure
// ---------------------------------------------------------------------------

export interface ParsedCampaignName {
  program: string;
  baseName: string;
  region: string;
  objective: string;
  targeting: string;
  adFormat: string;
  project: string;
  funnelStage: string;
  dateSuffix: string;
  raw: string;
}

// ---------------------------------------------------------------------------
// Brief Pipeline (Planning Phase)
// ---------------------------------------------------------------------------

export type CampaignSSEEventType =
  | 'status'
  | 'event'
  | 'hubspot_utm'
  | 'copy_token'
  | 'copy_done'
  | 'copy_structured'
  | 'keywords'
  | 'negativeKeywords'
  | 'callouts'
  | 'sitelinks'
  | 'structuredSnippets'
  | 'linkedin_strategy'
  | 'error'
  | 'done'
  | 'shutdown';

export interface CampaignBriefRequest {
  url: string;
  platforms?: CampaignPlatform[];
  /**
   * The Google campaign types the brief plans copy for, when `platforms` includes `google-ads` (#6828, Google Ads
   * reviewer A1). Absent means both, as before this field existed. Demand Gen can be planned alone (#6901), and its
   * block then carries the brief's targeting. See `googleBriefCampaignTypes` for how the server reads it.
   */
  googleCampaignTypes?: GoogleBriefCampaignType[];
  /**
   * Which delivery channel the brief is for. Absent means `paid-marketing`.
   *
   * Explicit rather than inferred from `platforms` being absent. That inference does not work:
   * the generator treats an absent platform list as the paid DEFAULT (`['google-ads']`), so
   * "no platforms" and "the caller did not say" are the same value on the wire and cannot mean
   * two different things. This field is what distinguishes them.
   */
  deliveryType?: CampaignDeliveryType;
  /**
   * The SURVEY surface's source document: the survey instrument or report text the copy is written
   * from. Required when `deliveryType` is `survey` and ignored otherwise.
   *
   * It replaces the scrape rather than supplementing it. A survey's facts live in the document the
   * operator pasted, not on the page the call-to-action opens -- that page is often a bare form --
   * so the survey path skips fetching and extraction entirely and takes this as the whole truth.
   */
  sourceText?: string;
  /**
   * The NEWSLETTER surface's brand, as it appears in the brand's HubSpot newsletter names
   * ("OpenSSF"). With `newsletterIssue` it names and keys the brief. Ignored on other surfaces.
   */
  newsletterBrand?: string;
  /** The newsletter issue this brief is for, e.g. "November 2026". Newsletter surface only. */
  newsletterIssue?: string;
  /**
   * Previous issues of the brand's newsletter chosen as content references, newest first: the
   * first is the template the issue is cloned from. Newsletter surface only.
   */
  referenceEmailIds?: string[];
  programType?: CampaignProgramType;
  campaignGoal?: CampaignGoal;
  targetAudience?: string;
  valueProp?: string;
  totalBudget?: number;
  /**
   * The HubSpot UTM token the Plan tab holds for the event, picked, typed or matched to the edition (#7041). Generation
   * uses it instead of looking the event up again by its scraped name. Absent when the Plan tab has none.
   */
  hsUtm?: string;
  refineFeedback?: string;
  previousCopy?: Record<string, unknown>;
}

/**
 * The event's terms, split by how much authority each kind carries when suggesting a template.
 *
 * Three kinds rather than one list, because they answer different questions and conflating them
 * produced two real false positives:
 *
 * - `decisive` (event name and slug) is the ONLY kind that may push a template over the
 *   suggestion threshold. These identify the event itself.
 * - `ranking` (city) orders results but can never justify a suggestion on its own. Operators do
 *   name templates by city, so the terms are worth sorting by -- but "Salt Lake City visitor
 *   guide" matched `salt`, `lake` and `city` for a KubeCon brief and cleared the threshold with
 *   no event term at all.
 * - `year` breaks ties and nothing more. Dropping it made annual editions score identically, so
 *   the server's order chose between "KubeCon NA 2025" and "KubeCon NA 2026"; counting it toward
 *   the threshold would let "Open newsletter 2028" match an "Open Source Summit 2028" brief.
 */
export interface EventTemplateTerms {
  /** Name and slug tokens. The only kind that can reach the suggestion threshold. */
  decisive: string[];
  /** City tokens. Improve ordering; never sufficient for a suggestion. */
  ranking: string[];
  /** The event's year, if it names one. A tie-break between otherwise-equal templates. */
  year: string;
}

export interface CampaignEventSponsor {
  name: string;
  logoUrl: string;
}

/**
 * One send of a survey series, as the page holds it between generating and building.
 *
 * Carries the brief id because each send is its own brief upstream, and the copy because the
 * operator reviews all of them together before anything reaches HubSpot.
 */
export interface CampaignSequenceSend {
  stage: CampaignSurveyStage;
  /** The send's operator-facing name, e.g. "Survey Reminder". */
  label: string;
  briefId: string;
  copy: EmailBriefCopy;
  /** The HubSpot draft this send was staged as: its link, and its id for pasting into search. */
  draftUrl?: string;
  draftId?: string;
  /**
   * What HubSpot said about this send's draft when it was created -- above all that the generated copy could not be
   * written. Kept on the row, not in the staging run, so a draft staged by an earlier attempt still has its warnings
   * shown after a later send fails and the retry skips it.
   */
  warnings?: readonly string[];
}

/** One written send as the series panel renders it: the send, its staged body, button and state. */
export interface CampaignSequenceSendRow {
  send: CampaignSequenceSend;
  bodyHtml: string;
  button: { text: string; url: string } | null;
  staged: boolean;
}

/**
 * What a send workflow is built from: the series' briefs, in SEND ORDER, and the workflow whose
 * schedule and enrollment it copies.
 *
 * Brief ids rather than HubSpot email ids, because which draft a brief produced is
 * campaign-service's own record -- a client that looked that up could pair a brief with another
 * campaign's email, and a workflow is exactly where that goes unnoticed: every step looks filled in.
 */
export interface CampaignSendWorkflowRequest {
  /**
   * The workflow to copy. Its HubSpot editor URL, or its bare numeric id. Only ever READ.
   *
   * OPTIONAL: omitted, campaign-service uses the deployment's configured survey-sequence
   * workflow, which is the ordinary case -- an operator should not have to find a URL in HubSpot
   * to do the usual thing.
   */
  sourceWorkflowUrl?: string;
  /** Name for the new workflow. */
  name: string;
  /** The briefs this workflow sends, in send order. At least two -- one email needs no workflow. */
  briefIds: string[];
  /**
   * Calendar dates (YYYY-MM-DD), one per wait-until-date step of the source workflow, in flow
   * order, each after today and after the one before it. Required by campaign-service whenever the
   * source has dated steps -- its own dates belong to another campaign. Each step's time of day is
   * always the source's.
   */
  sendDates?: string[];
}

/** The created workflow, which is always disabled until a human enables it in HubSpot. */
export interface CampaignSendWorkflowResult {
  flowId: string;
  name: string;
  /** Where the operator reviews and enables it. */
  editUrl: string;
  sourceFlowId: string;
  sourceFlowName?: string;
  /** Always false on create. Reported rather than assumed, so a portal that ignored it is visible. */
  isEnabled: boolean;
  /** How many of the source's send steps were pointed at this campaign's drafts. */
  sendEmailSteps: number;
  /** How many wait-until-date steps had their date replaced. */
  datedSteps: number;
  /**
   * The HubSpot lists the new workflow enrolls: the series' shared audience (its master list, or
   * every list it was attached from). The source workflow's own enrollment is always replaced.
   */
  enrollmentListIds: string[];
  /** The new workflow's whole suppression set: the source workflow's own lists plus the audience's. */
  suppressionListIds: string[];
}

/**
 * campaign-service's `send-workflow-result`, as it arrives on the wire (snake_case). The BFF maps
 * it to `CampaignSendWorkflowResult`; nothing outside the BFF reads this shape.
 */
export interface CampaignServiceSendWorkflowResult {
  flow_id?: string;
  name?: string;
  edit_url?: string;
  source_flow_id?: string;
  source_flow_name?: string;
  is_enabled?: boolean;
  send_email_steps?: number;
  dated_steps?: number;
  enrollment_list_ids?: string[];
  suppression_list_ids?: string[];
}

/** One choice in the survey surface's "How many emails?" picker. */
export interface CampaignSurveyEmailCountOption {
  count: number;
  label: string;
  description: string;
  /** The stages this count's sends occupy, in send order. */
  stages: readonly CampaignSurveyStage[];
}

/** Where a survey series' generate, stage or workflow build stands. */
export type CampaignSurveySequenceGenerateState = 'idle' | 'generating' | 'done' | 'error';
export type CampaignSurveySequenceStagingState = 'idle' | 'staging' | 'done' | 'error';
export type CampaignSurveySendWorkflowState = 'idle' | 'building' | 'done' | 'error';

export interface CampaignEventDetails {
  /**
   * The SURVEY surface's primary input: the survey instrument or report text the copy is written
   * from, pasted by the operator rather than scraped. Empty on every event brief.
   *
   * It rides in this blob rather than in a column of its own because upstream stores
   * `event_details` as an opaque JSON document, so carrying it costs no migration -- the
   * generator reads it back as `sourceText` and renders it into the prompt as "Source document".
   */
  sourceText: string;
  name: string;
  dates: string;
  city: string;
  countryCode: string;
  audience: string;
  themes: string[];
  registrationUrl: string;
  speakers: string[];
  slug: string;
  formatNotes: string;
  /**
   * The event's own summary of itself, 1-3 sentences.
   *
   * This is the single richest fact the scrape produces, and email copy generation is its main
   * consumer: campaign-service's generator refuses to invent facts, so without a description it
   * can only write from the name, dates and location and the resulting email is three lines long.
   */
  description: string;
  /**
   * Links the event page itself publishes, beyond `registrationUrl`.
   *
   * Empty string means "the page did not state one", which is NOT the same as "the model could
   * not find one": every value here survived `verifyPageLink`, so it is a URL the fetched HTML
   * actually links to. A link the extraction invented is dropped before it reaches this type.
   * See `event-links.helper.ts` for why that check exists rather than trusting the extraction.
   */
  agendaUrl: string;
  cfpUrl: string;
  venueUrl: string;
  sponsorshipUrl: string;
  heroImageUrl?: string;
  sponsors?: CampaignEventSponsor[];
  /**
   * The event page the brief was planned from: the one picked or pasted on the Plan tab.
   *
   * Kept beside `registrationUrl` because the two differ. `registrationUrl` is the page's
   * call-to-action link, often a registration vendor's site or empty, while the Audience tab needs
   * the event page itself to draft from and to find that page's visitors. Absent on a brief saved
   * before this field existed; the Audience tab then falls back to `registrationUrl`.
   */
  eventPageUrl?: string;
  /** Newsletter surface only: the brand and issue the brief was planned for. */
  newsletterBrand?: string;
  newsletterIssue?: string;
  /**
   * Newsletter surface only: the previous issues chosen as content references, newest first.
   * campaign-service reads them back as `referenceEmailIds` and styles the copy on them, and the
   * first is the HubSpot email the issue is cloned from.
   */
  referenceEmailIds?: string[];
}

/** What the edition rules (`campaignEventEditionYear` and the rest, #6654) read from a brief's event details. */
export type CampaignBriefEditionFacts = Pick<CampaignEventDetails, 'dates' | 'name' | 'slug' | 'eventPageUrl'>;

export interface CampaignKeyword {
  term: string;
  matchType: 'Exact' | 'Phrase' | 'Broad';
  intentLevel: 'High' | 'Medium' | 'Low';
  notes: string;
}

/**
 * A Search keyword as the create request carries it: the brief's keyword, plus its own manual max CPC
 * (G8, lfx-v2-campaign-service#872) when the operator set one under Manual CPC. In whole units of the
 * ad account's currency; absent bids the ad group's bid.
 */
export interface CampaignCreateKeyword extends CampaignKeyword {
  cpcBid?: number;
}

/** The sections a combined brief adds to the event's saved brief (`CampaignBriefOutput.mergeAdds`, #7313). */
export interface CampaignBriefMergeAdds {
  /** The platforms the generated brief brought. */
  platforms: CampaignPlatform[];
  /** Its structured-copy keys, top level after `flatBriefCopy`. */
  copyKeys: string[];
  /**
   * The fields several platforms share (search keywords, negatives, Google extensions) that the combined brief took from
   * the saved one, as they were then. A save leaves one out while it still holds that value, so a reading the loader
   * trimmed, or one a newer save has since changed, is never written back; a generated, carried or edited value goes.
   */
  inherited: Partial<Pick<CampaignBriefOutput, 'keywords' | 'negativeKeywords' | 'googleCallouts' | 'googleSitelinks' | 'googleStructuredSnippets'>>;
}

export interface CampaignBriefOutput {
  eventDetails: CampaignEventDetails;
  structuredCopy: Record<string, unknown> | null;
  keywords: CampaignKeyword[];
  /**
   * Negative keywords the brief generated from the event page, as suggestions for two editors: the
   * Implement tab's create-time negatives on a Search campaign (#4991), and the Optimize tab's
   * negative-keyword editor once the campaign is live.
   *
   * A SUGGESTION: each editor opens with this text. On a Search create it is sent as shown unless the
   * operator edits or clears it; on Optimize nothing leaves until they press the button.
   *
   * Text only, no match type. The match type is one choice for the whole request and belongs to the
   * platform the operator is sending to — Google offers three, Microsoft two, Reddit none — so the
   * editor picks it at send time and a brief that guessed one would be guessing for a campaign that
   * did not exist when it was written.
   *
   * Absent and empty are interchangeable here, UNLIKE {@link googleCallouts}, where `[]` is a list
   * the operator emptied and clears an editor. Both leave this editor empty and nothing is lost
   * either way, because the operator's own text is never stored in this field — a suggestion is all
   * it ever holds, and the consumer seeds only on a non-empty one.
   *
   * Already bounded by the generator to {@link MAX_NEGATIVE_KEYWORDS_PER_REQUEST} entries of at
   * most {@link MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH} characters — Google's cap, the narrowest
   * of the four platforms that take negatives, since the brief cannot know which campaign these
   * will be sent to — and every entry has already passed `parseNegativeKeywordInput`. A stored brief
   * is still runtime-arbitrary, so the Implement tab filters its seed through the same rules again
   * (`googleSuggestedNegativeKeywordsText`) and never opens holding a line it would refuse.
   */
  negativeKeywords?: string[];
  hsUtm: string | null;
  totalBudget: number | null;
  campaignGoal: CampaignGoal | null;
  programType?: CampaignProgramType;
  /**
   * Which delivery surface this brief was authored for.
   *
   * Part of the brief's IDENTITY upstream, alongside `emailStage`: campaign-service keys a brief
   * on `(project, event_slug, delivery_type, stage)`, so an event's paid brief and its email
   * series are different rows rather than one shared row. An earlier revision smuggled this value
   * into the free-form `targeting` blob to avoid a migration, back when storage had no delivery
   * dimension and the two surfaces genuinely collided; it is a top-level wire field now.
   *
   * `loadBrief` still compares it against the surface asking. That is defence in depth rather than
   * the separation itself -- the storage key does that -- but a paid brief opened on the email
   * planner carries RSA headlines and a keyword list, and a stale upstream mid-rollout is exactly
   * when a mismatched row would arrive.
   *
   * Optional, and absence defaults to paid. That default is right for anything THIS client writes,
   * which always sends the field — but it is a default, not a fact about the stored data, and an
   * earlier revision of this comment claimed otherwise.
   *
   * It is not true that every pre-field row is paid: the email flow persisted briefs before this
   * field existed (`ensureEmailBriefId` on Build Audience, Generate Copy and Stage Send), and those
   * writes carried no delivery type either. Such a row backfills to `paid-marketing` with an empty
   * stage, so it becomes restorable on the paid planner and unreachable from the email stage it was
   * actually authored for. The same ambiguity exists mid-rollout while an older client is still
   * writing. Tracked in linuxfoundation/lfx-self-serve#2214 — it needs a data decision, not a
   * client-side guess, and nothing here can distinguish the two cases after the fact.
   */
  deliveryType?: CampaignDeliveryType;
  /**
   * Which send in an email series this brief is. Absent for paid, which has no series.
   *
   * Part of the brief's IDENTITY upstream rather than a label on it: campaign-service keys a
   * brief on `(project, event_slug, delivery_type, stage)`, so two email briefs for one event
   * differing only in stage are different briefs, not two versions of one. That is what lets a
   * campaign be the series it actually is -- a CFP Launch and a Final Countdown for the same
   * event, both live at once.
   */
  emailStage?: CampaignSendStage;
  selectedPlatforms?: CampaignPlatform[];
  /**
   * Client-only, never stored: what this brief adds to the event's saved brief, set when the Plan tab combined a
   * generated brief with it (`briefCombinedWithSaved`, #7313). This brief is what Implement shows, the saved sections
   * included; a save that does not own the saved brief sends only these sections of it (`briefSaveBody`), with the
   * operator's edits, so the saved ones are never offered back as new.
   */
  mergeAdds?: CampaignBriefMergeAdds;
  linkedInCopy?: LinkedInBriefCopy;
  redditCopy?: RedditBriefCopy;
  metaCopy?: MetaBriefCopy;
  /**
   * Google callout extensions the brief generated, for the Implementation tab's editor to open on.
   *
   * A SEED, not a decision: the operator adds, edits and removes entries there exactly as before,
   * and {@link CampaignImplementationDraft.googleCallouts} is what survives a tab leave.
   *
   * Absent and empty do NOT agree, and the difference is load-bearing. `undefined` means the brief
   * carries no list at all — a brief generated before this feature shipped, or restored from a row
   * written then — and the Implementation tab leaves its editor untouched for it, so entries the
   * operator typed by hand survive. `[]` is a list, and assigning it CLEARS that editor. The brief
   * restore path is written to the same rule: it returns `undefined`, never `[]`, for a stored row
   * that carries no list.
   *
   * Already capped to `GOOGLE_BRIEF_CALLOUT_COUNT` (six, under the editor's `GOOGLE_ADS_MAX_CALLOUTS`) by the
   * generator (`shapeGoogleCallouts`), which also DROPS an entry
   * past {@link GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} rather than shortening it — so the editor never
   * opens holding a list it would refuse the operator for typing, and never holding a phrase cut
   * mid-word that nobody wrote. (The restore path bounds instead, because there the alternative is
   * losing an entry the operator typed.)
   */
  googleCallouts?: string[];
  /**
   * Google sitelink extensions the brief derived from the event page's own links.
   *
   * Held on exactly the same terms as {@link googleCallouts}: a seed the operator edits, with
   * absent and empty meaning different things.
   *
   * Three producers, and they guarantee different things about `finalUrl`. The GENERATOR builds
   * each one from a URL `verifyPageLink` already confirmed the scraped page carries, so a generated
   * sitelink cannot point at a destination the model composed. The brief RESTORE path rebuilds the
   * list from campaign-service's opaque `copy` blob, which carries no page provenance to check; it
   * guarantees only what it can enforce on the value itself — an absolute http(s) URL within
   * {@link GOOGLE_ADS_MAX_FINAL_URL_BYTES}, a bounded label, and no duplicate labels. The CARRY
   * (the Implementation tab's `briefWithCarriedExtensions`) re-attaches the operator's own edited
   * list, which the editor's add-guards vetted on the same value-only terms — a destination the
   * operator typed or pasted there was never fetched and is not known to resolve. Do not treat a
   * value read off this field as page-verified.
   *
   * The URLs are UNTAGGED here, and deliberately. campaign-service tags every sitelink
   * destination itself (`googleads/assets.go` calls the same `buildTaggedFinalURL` the ad's own
   * final URL goes through, with the channel's own `utm_medium`: `paid-search` on Search,
   * `display` on Demand Gen), so a click on one attributes under this campaign's `utm_campaign`
   * with no help from this app. Tagging here as well would hand that builder a
   * pre-tagged URL whose `utm_campaign` it preserves rather than sets, which is how a sitelink
   * would end up attributed to a campaign other than the one that bought the click.
   */
  googleSitelinks?: CampaignSitelink[];
  /**
   * Google structured snippets the brief drafted (#6737, Google Ads reviewer B9), for the Implementation tab's editor
   * to open on.
   *
   * Held on exactly the same terms as {@link googleCallouts}: a seed the operator edits, with absent and empty meaning
   * different things. The generator (`shapeGoogleStructuredSnippets`) keeps up to `GOOGLE_BRIEF_SNIPPET_COUNT`, each
   * under a header from `GOOGLE_BRIEF_SNIPPET_HEADERS` and each one the editor's own add-guard accepts; the restore
   * path (`restoreGoogleStructuredSnippets`) holds a stored list to the add-guard alone, because it may carry the
   * operator's edits under any header.
   */
  googleStructuredSnippets?: CampaignStructuredSnippet[];
}

/**
 * What `POST /api/campaigns/brief/persist` reports back.
 *
 * `enabled: false` is a first-class outcome, not a failure: it is what the endpoint returns
 * when `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS` is off. The chart enables it since #1881, but the
 * flag is read per request, so any override or un-rolled deployment still answers this way. The client must distinguish it from a failure, because
 * the two want opposite treatment — a disabled flag is the expected steady state and warrants
 * no UI at all, while a failure means the user's brief is NOT durable and they should be told
 * before they spend an afternoon on it.
 *
 * `created` distinguishes a first save from an update of an existing brief for the same
 * `event_slug`. It is reported rather than inferred because the client cannot tell: the
 * find-then-create-or-update decision happens server-side against campaign-service.
 */
export interface CampaignBriefPersistResult {
  enabled: boolean;
  briefId: string;
  etag: string | null;
  created: boolean;
  /**
   * Whether the saved brief reached `approved`, the state campaign-service requires before it
   * will create campaigns or build an audience from it.
   *
   * Separate from the save's own success because the two really can differ: campaign-service
   * writes every brief as `draft` and resets an existing one to `draft` on replace, so approval
   * is a second call that can fail on its own. When it does, the brief IS durable — which is why
   * this is a field rather than an error.
   */
  approved: boolean;
  /**
   * Why the save was REFUSED, when it was. Absent means the save happened.
   *
   * `unverified-validator`: this caller owns the brief but holds no trustworthy last-seen
   * version — its previous write returned no ETag, or that write's approval outcome was
   * indeterminate. The save is refused rather than sent with a validator this request read
   * itself, which would bypass the precondition and could overwrite an intervening writer
   * silently. Distinct from `stale-brief`, where a validator WAS sent and the server rejected it.
   *
   * `superseded-after-write`: the PUT committed, but the approval that follows it was refused
   * with a 412 — the row's version moved in between, so another writer replaced the brief after
   * this save wrote it. The write is durable but may no longer be what the row HOLDS, so it must
   * not be confirmed as saved.
   *
   * `stale-brief`: the caller named the row and owns it, but another writer changed it since the
   * caller last saw it, so the replace was refused with a 412 rather than overwriting their work.
   * Distinct from `unowned-brief-exists` because the remedy differs: this caller may replace the
   * brief, it just needs to see the newer version first.
   *
   * `unowned-brief-exists`: a brief already exists for this event slug and the caller could not
   * prove it owns it — it never loaded that brief, so it holds no `briefId` matching the stored
   * row. Replacing would overwrite content the user was never shown, and a reload or a second tab
   * is enough to reach that: the page generates from scratch, the slug matches perfectly, and the
   * server's find hits a row nobody read.
   *
   * `briefId` is deliberately EMPTY on this refusal, and that is a security property rather than
   * an omission. Returning the blocking row's id would hand an unowned caller the one value the
   * ownership check asks for: read the id off the refusal, replay it with `etag_fallback`, and
   * the overwrite this conflict exists to prevent succeeds. The id is withheld at the source --
   * the ownership check runs before the fallback -- so no caller can offer to "open the blocking
   * brief" from this response, by design.
   *
   * LFXV2-3098 introduced this while persistence was write-only, where it refused EVERY
   * collision — with no read path, nothing could hand a caller an id at all. LFXV2-3108 adds the
   * read, so a restored brief now carries its own id and replaces its own row; everything else
   * still refuses.
   *
   * A discriminated field rather than a thrown error: the brief is not lost, nothing is broken,
   * and the caller's next step is a CHOICE (open the existing one, replace it explicitly — the paid
   * surface's Replace saved brief, #4731 — or file under a different event) rather than a retry.
   */
  conflict?: 'unowned-brief-exists' | 'stale-brief' | 'superseded-after-write' | 'unverified-validator' | 'platform-exists' | 'merge-refused';
  /**
   * On `platform-exists` (a merge save, #7313): the platforms whose sections the saved brief already holds and the save
   * would write over. Nothing was written. The Implementation tab offers to save over exactly these after a confirm
   * (rule 4): the save is sent again with them in `replace` (`briefSaveMergeRequest`'s `confirmed`).
   * Names only platforms, never the row's id, so an unowned caller learns no more than which sections exist.
   */
  conflictPlatforms?: CampaignPlatform[];
  /** On `merge-refused`: why the generated brief was not merged into the saved one. */
  mergeRefusal?: CampaignBriefMergeRefusal;
  /**
   * On a merge save that wrote (#7313): the brief the row now holds. The caller's own brief is only the generated
   * platforms, so it MUST replace what it holds with this before it records `briefId` and `etag` as its own: a plain
   * save of the pre-merge brief under that id would write the generated platforms over every other section.
   */
  mergedBrief?: CampaignBriefOutput;
}

/**
 * Why a merge save (#7313) did not merge.
 *
 * - `program-type`: the saved brief is for another program.
 * - `unparsed-copy`: the generated copy could not be parsed into platform blocks.
 * - `unreadable-brief`: the saved brief cannot be read back.
 * - `unowned-event-fields`: the caller asked to take the generated event fields without having opened the saved brief.
 * - `moved`: another writer changed the saved brief during the merge. The remedy is to merge again, never to save the
 *   generated brief over it; the merge may have written before the row moved on.
 */
export type CampaignBriefMergeRefusal = 'program-type' | 'unparsed-copy' | 'unreadable-brief' | 'unowned-event-fields' | 'moved';

/** What a merge save (#7313) asks of `saveBrief`; see `mergeBriefPlatforms` for the rules it applies. */
export interface CampaignBriefMergeRequest {
  /** The platforms whose sections the generated brief writes. */
  take: CampaignPlatform[];
  /** The platforms the user confirmed may be written over. */
  replace: CampaignPlatform[];
  /** `base` keeps the saved event-level fields (adding a platform); `incoming` takes the generated ones. */
  eventFields: 'base' | 'incoming';
}

/**
 * What `POST /api/campaigns/brief/:briefId/approve` reports back.
 *
 * Approval used to exist only as the tail of a save: `saveBrief` writes the row, then calls
 * campaign-service's `approve-brief` with the write's own ETag. That left one state with no way
 * out — a stored brief sitting in `draft`, because the write's approval failed or because a later
 * replace reset it (campaign-service resets `status` to `draft` on every PUT). RESTORING such a
 * brief deliberately suppresses the save, since re-saving would PUT a lossy reconstruction over
 * the stored bytes, so the only path back to `approved` was also the one path the restore must
 * not take. Campaign creation and audience building both refuse an unapproved brief, so the brief
 * was durable and unusable at once. This endpoint approves the STORED row and writes nothing.
 *
 * Deliberately NOT `CampaignBriefPersistResult`: `created` is meaningless here (nothing is
 * written), and the conflicts a save can hit are not the ones an approve can.
 */
export interface CampaignBriefApproveResult {
  /** `false` when `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS` is off — see `CampaignBriefPersistResult.enabled`. */
  enabled: boolean;
  /** The brief that was approved, echoed back so a caller holding several can match the answer to one. */
  briefId: string;
  /**
   * The approved row's new validator, or `null` when the outcome left it unknowable.
   *
   * Approval bumps the row's `version` upstream, and the ETag mirrors the version — so the
   * validator the caller approved WITH is stale the moment this succeeds, and a caller that
   * keeps it would have its next save refused with a 412. Re-record this one.
   */
  etag: string | null;
  /** Whether the stored brief is now `approved`. `false` with no `conflict` means the outcome is unknown. */
  approved: boolean;
  /**
   * Why approval did not happen, when it did not. Absent means it did.
   *
   * `stale-brief`: the `If-Match` validator was rejected with a 412 — the row moved since the
   * caller read it. The remedy is to reload the brief and approve the version that is actually
   * stored, never to retry with the same validator.
   *
   * `brief-not-found`: the row is gone — a typed 404 on the approve itself.
   *
   * `rejected`: campaign-service refused the approval outright (a 4xx that is neither of the
   * above) — the brief is stored but campaign-service will not approve it as it stands.
   *
   * `unverified-validator`: the caller held no validator, so nothing was sent. The same name and
   * the same meaning as `CampaignBriefPersistResult`'s: an approval the server would accept is
   * not the same as an approval that is about the row the user was SHOWN, and without a
   * validator from the read that filled the screen, nothing can tell the two apart. Reading one
   * here rather than refusing is what made this path able to approve an intervening writer's
   * content — the restore approves automatically, one round trip after its own read, and
   * campaign creation then builds from the approved row. The remedy is a fresh read: reload and
   * re-enter the event URL.
   *
   * An indeterminate outcome (5xx, timeout) carries NO conflict and `approved: false`: the
   * approval may or may not have landed, and claiming either way would be a guess.
   */
  conflict?: 'stale-brief' | 'brief-not-found' | 'rejected' | 'unverified-validator';
}

/**
 * The Implementation tab's view of whether the brief behind it is durable.
 *
 * `off` renders nothing — see `CampaignBriefPersistResult.enabled`. `error` carries a message
 * and is the reason this state exists at all: a persist failure that is swallowed leaves the
 * user believing their brief is saved when it is not, and this repo has already been bitten by
 * a graceful degradation that hid a 100% failure rate behind a clean UI.
 */
export interface CampaignBriefPersistenceState {
  status: 'off' | 'saving' | 'saved' | 'error';
  briefId: string | null;
  /**
   * The banner text, or `null` when the state needs none.
   *
   * Set on `error`, and also on `saved` when the write landed but the APPROVAL did not — a
   * durable row that campaign creation and audience building both refuse, because they gate on
   * `approved`. That case stays `saved` rather than becoming `error`: describing a write that
   * really did land as failed would be its own falsehood, and the honest report is that the
   * brief is stored but not yet usable.
   */
  message: string | null;

  /**
   * Is the stored brief APPROVED, and therefore usable for campaign creation?
   *
   * Explicit rather than inferred from `message` being non-null. campaign-service refuses a create
   * from an unapproved brief outright — `BriefService.CreateCampaigns` returns 400 "brief must be
   * approved before creating campaigns" — so the Implementation tab has to know, and matching on
   * banner prose to find out would break the first time the copy is edited.
   *
   * Load-bearing on `saved` AND on `off`-with-a-briefId, which is the RESTORE state. An earlier
   * version of this line said "meaningful only on `saved`; `false` elsewhere, where there is no
   * stored brief to approve" — every clause of that became false once restore began carrying the
   * stored brief's own approval through (`onRestoreSavedBrief` → `onProceedToImplementation`).
   *
   * So the two states that gate creation on it are:
   *   `saved`            — this session wrote the brief; `approved` is that write's approval.
   *   `off` + a briefId  — a brief was RESTORED; `approved` is the stored row's.
   *
   * `off` with a NULL briefId is the genuinely-not-applicable case (cutover dark, or nothing
   * saved yet), and `false` there means "no opinion", not "unapproved". The Implementation tab
   * reads it exactly that way — see `canSubmit`, which checks the brief id before the flag.
   */
  approved: boolean;

  /**
   * Why the save was refused, on an `error` whose refusal still stands — set by a conflict, and kept
   * by a failed Replace read, which leaves the `unowned-brief-exists` refusal unresolved. Absent on
   * an ordinary save failure.
   *
   * Read for the refusals the Implementation tab offers a way out of: `unowned-brief-exists` and `platform-exists`
   * offer "Replace saved brief" (#4731, #7313), and `platform-exists` with `conflictPlatforms` also offers to save over
   * just those sections after a confirm (rule 4). Retry cannot clear it — the same save is refused for as long
   * as the page holds no id for the stored row — and Restore discards the brief on screen, so
   * without this the generated brief and its extensions have no way to be saved at all.
   */
  conflict?: CampaignBriefPersistResult['conflict'];
  /**
   * On `platform-exists` (#7313): the saved sections the save would write over, offered to save over after a confirm.
   * Includes the sections already confirmed for this brief (`briefSaveOverPlatforms`), so confirms add up.
   */
  conflictPlatforms?: CampaignPlatform[];
}

/** The Implementation tab's Google budget and flight controls, read together (#4847). */
export interface GoogleBudgetInputs {
  /** The daily budget control's value; `null` once the number input is emptied, whatever the control's declared type. */
  daily: number | null;
  /** The flight's first day, `YYYY-MM-DD`. */
  start: string;
  /** The flight's last day, `YYYY-MM-DD`. */
  end: string;
}

/**
 * The Google daily budget's flight on the Implementation tab: how many days it runs and what the
 * daily figure spends over them, shown beside the field so the operator sees both numbers (#4847).
 */
export interface GoogleBudgetFlight {
  /** Flight length in days, start and end days both counted (`campaignFlightDays`). */
  days: number;
  /** The daily budget times {@link GoogleBudgetFlight.days}. */
  total: number;
}

/** What a Meta budget comes to over the flight (#6879): a daily budget's total, or a lifetime budget's amount a day. */
export interface MetaBudgetFlight {
  /** Flight length in days, start and end days both counted (`campaignFlightDays`), as Meta runs to the end day's 23:59:59. */
  days: number;
  /** What the flight spends: the daily budget times {@link MetaBudgetFlight.days}, or the lifetime budget. */
  total: number;
  /** About what a day spends: the daily budget, or the lifetime budget spread over the flight, rounded down to the cent. */
  perDay: number;
}

/**
 * The Implementation tab's in-progress edits, held by the PARENT so they survive a tab switch.
 *
 * `ImplementationTabComponent` lives inside a structural `@switch`, so leaving the tab destroys
 * it and everything it owns locally. LFXV2-3202 (PR #1437, not yet merged) proposes keeping the
 * planner mounted for the Plan tab, but the same treatment is wrong here: this component fetches
 * the LinkedIn ad-account list in `ngOnInit`, so mounting it eagerly would issue that request on
 * every page load for a tab the user may never open. Lifting the edits out instead keeps the
 * component cheap to destroy while the user's typing survives (LFXV2-3229).
 *
 * Deliberately a SNAPSHOT of the fields a user EDITS, not the whole component state. That is
 * broader than typing: it covers the dropdown, chip list and toggle the LinkedIn picks are chosen
 * through, because a choice made with the mouse is lost by a tab switch exactly as a typed one is.
 * Anything re-derived from a fetch (results, progress, the LinkedIn account LIST itself) is left
 * to re-derive — restoring those would be restoring a cache, and a stale one.
 *
 * `eventSlug` is the one carried field that is NOT restored: it is the draft's key, compared
 * against the brief on screen so one event's edits cannot replay onto another's.
 *
 * The LinkedIn ad account, geo targets and targeting profile are carried too (LFXV2-3230). They
 * were moved from component signals onto `campaignForm`, which is what makes the RESTORE work:
 * `applyDraft`'s existing `patchValue` replays them, and `valueChanges` emits on every pick with
 * no per-handler plumbing. They were form state in everything but name — three controls the user
 * picks from, whose only distinction was living in a signal.
 *
 * Moving them onto the form did NOT save this interface three members, and it is worth being
 * precise about why. `emitDraft` builds an object LITERAL rather than spreading `getRawValue()`,
 * so a control that is not named there never reaches the draft at all. The form buys the restore
 * half and the emission trigger; the snapshot still has to list what it carries. Anyone extending
 * this pays one line here either way.
 *
 * What the form DOES buy is that the value has exactly one home. A signal-backed field is written
 * in a handler, read in `submit`, seeded in `populateFromBrief` and mirrored here — four places to
 * keep in step. A form-backed one is stored once and derived everywhere else.
 *
 * The per-platform BUDGETS and the Meta controls ARE carried, by a different mechanism from the
 * form controls above: they remain component signals, so `valueChanges` cannot see them and each
 * mutation handler calls `emitDraft` itself. Two mechanisms therefore coexist in this file. The
 * form is the better target — it needs no per-handler emission and so cannot be forgotten when a
 * control is added — so unifying on it is worth doing rather than deferring again.
 *
 * Any per-platform value not named on this interface is NOT carried across a tab switch, and the
 * test for whether that is a bug is whether a USER CAN CHANGE IT:
 *
 *   - Values with no editor — the creative variants and the Reddit targeting lists, all rendered
 *     read-only for review — are correctly absent. `populateFromBrief` re-seeds them from the
 *     brief on every mount, so they re-derive identically and carrying them would only let a
 *     stale copy overwrite a fresh seed.
 *   - Values a user CAN edit and that are not carried are simply still broken.
 *
 * Membership is deliberately not enumerated here — it changes as tickets land and as controls gain
 * editors, and a list of members is exactly the kind of claim a later change falsifies with
 * nothing to catch it. The per-field docblocks below carry the current answer.
 *
 * `null` means "nothing to restore", which is the state on first mount and after a reset. It is
 * NOT the same as an empty draft: an empty draft would mean the user deliberately cleared every
 * field, and replaying that over a freshly generated brief would erase it.
 */
export interface CampaignImplementationDraft {
  /**
   * Event identity as edited. All three are plain text inputs the user types into, and
   * `registrationUrl` carries `Validators.required` — it is where the paid traffic lands, so a
   * silently reverted one sends spend at a stale scraped URL.
   */
  eventName: string;
  countryCode: string;
  registrationUrl: string;
  /** Search ad copy as edited. Empty arrays are meaningful — the user removed every entry. */
  headlines: string[];
  descriptions: string[];
  /**
   * Budget and flight, which the brief seeds but the user routinely overrides. `budgetUsd` is the
   * Google DAILY budget (#4847), the same figure {@link CampaignCreateRequest.budgetUsd} sends.
   */
  budgetUsd: number;
  searchBudgetPct: number;
  /**
   * Each ticked Google type's share of the daily budget, as typed (whole percent; blank takes the even share).
   * Optional: drafts saved before multi-type creates have none.
   */
  googleChannelBudgetPcts?: Partial<Record<GoogleCampaignChannel, string>>;
  startDate: string;
  endDate: string;
  includeSearch: boolean;
  includeDemandGen: boolean;
  /**
   * The three channels gated behind `googleChannelsEnabled`.
   *
   * Persisted like `includeDemandGen` and restored by the same rule: cleared only when the
   * deployment has explicitly answered that it cannot create them, never on an unanswered `null`.
   * REQUIRED rather than optional so "not selected" and "not yet saved" stay distinguishable at
   * the restore site, which is what `includeDemandGen` already relies on.
   */
  includePerformanceMax: boolean;
  includeVideo: boolean;
  includeDisplay: boolean;
  /**
   * The three LinkedIn controls the user picks rather than types (LFXV2-3230): the ad account,
   * the geo target list, and the targeting profile.
   *
   * REQUIRED, not optional, and an empty `linkedInGeoTargets` is a meaningful value rather than a
   * hole — the user removed every chip, and `canSubmit` blocks a LinkedIn campaign on exactly
   * that. Optional members would make "cleared" and "not set" indistinguishable at the restore
   * site, and the natural `?? recommendedGeoTargets` fallback would then put the AI's list back
   * over a deliberate clearance, which is the defect rather than the fix.
   *
   * `linkedInAccountId` is '' before the ad-account fetch resolves, and is carried as-is. Note the
   * restored value is NOT preserved unconditionally: the account list is refetched on every mount,
   * and `ngOnInit` reconciles the restored id against it — keeping it when the catalog still
   * offers it, replacing it with the first account otherwise, and clearing it when the catalog is
   * empty. A choice that is still valid survives; one pointing at a revoked account does not,
   * because the alternative is dispatching to an account the page cannot display.
   */
  linkedInAccountId: string;
  linkedInGeoTargets: LinkedInGeoTarget[];
  linkedInTargetingProfile: LinkedInTargetingProfile;
  /**
   * The URNs removed from the selected targeting profile (#5546). Optional because absent and empty
   * mean the same thing here: the profile as configured.
   */
  linkedInTargetingRemovals?: LinkedInTargetingRemovals;
  /**
   * The event this draft belongs to, so a draft cannot be replayed onto a different brief.
   * Without it, generating a brief for event B and opening Implement would restore event A's
   * copy over it — the same class of bug the `(project, event)` ownership keys exist to prevent.
   */
  eventSlug: string;
  /**
   * Platforms the brief gained since this draft was taken (#7313): a save over one section of a saved brief that holds
   * others, or a platform someone saved in between. Set by `implementationDraftForAdoption` and read once by
   * `implementationDraftForReplay`: those platforms' fields and the budget split come from the brief's seed, and the
   * rest of the draft is replayed as usual. Absent on every draft the Implementation tab emits.
   */
  reseedPlatforms?: CampaignPlatform[];
  /**
   * The event-level draft keys whose seed the adopted brief changes (#7313), set by `implementationDraftForAdoption`
   * and read once by `implementationDraftForReplay`, which takes them from the brief's seed: the event identity when
   * the event details differ, the budget split and flight when the total or dates differ, and the keyword fields
   * seeded from the shared keywords or negatives when those lists differ (a scoped save keeps the saved ones). Absent
   * on every draft the Implementation tab emits.
   */
  reseedKeys?: string[];
  /**
   * Meta settings as edited, and the reason this snapshot is not "the form fields only".
   *
   * These live in component SIGNALS rather than in `campaignForm`, so the
   * `campaignForm.valueChanges` subscription that drives every other field here never sees them.
   * The parent destroys this component on a tab switch (`@switch`/`@case` in
   * `campaigns.component.html`), so without them a user who selects Conversions, enters a pixel,
   * turns off a placement or edits a geo chip, then glances at Insights, returns to Traffic and
   * the defaults — silently, and the eventual paid request changes with it.
   *
   * `placements` is a full object rather than a list of enabled keys: the "at least one enabled"
   * guard reads every member, and reconstructing the disabled half from an allow-list would
   * reintroduce the omission `META_SELECTABLE_PLACEMENTS` exists to prevent.
   *
   * OPTIONAL, because a draft persisted before this shipped has none of them. Absent means "this
   * draft predates Meta fields, keep the seeded values" — never "the user cleared them"; a
   * present-but-empty `pixelId` is what records a deliberate clear.
   */
  metaObjective?: MetaObjective;
  metaPlacements?: MetaPlacement;
  metaPixelId?: string;
  metaGeoTargets?: string[];
  /**
   * The Meta Instagram account id and EU DSA beneficiary/payor, as typed. Optional on the same
   * present-only rule as the fields above: absent means the draft predates them.
   */
  metaInstagramUserId?: string;
  metaDsaBeneficiary?: string;
  metaDsaPayor?: string;
  /** The Meta audience targeting as edited (#5905). Absent means the draft predates it. */
  metaAudienceTargeting?: MetaAudienceTargetingDraft;
  /**
   * The foundation slug {@link metaAudienceTargeting} was edited under: restored only under the same one,
   * because custom audience ids belong to the ad account that foundation's connection resolves to.
   */
  metaAudienceTargetingProject?: string;
  /**
   * The Meta interests, behaviors and job titles as picked (#5904 row 4), with names so a restored chip reads the
   * same. Not stamped with a foundation: Meta's targeting taxonomy is the same for every ad account.
   */
  metaDetailedTargeting?: MetaDetailedTargetingPicks;
  /** The Meta ad schedule as edited (#5904 row 5); `null` is none. Not foundation-scoped. Absent means the draft predates it. */
  metaAdSchedule?: MetaAdSchedule | null;
  /** The Meta frequency cap as edited (#5904 row 5); `null` is none. */
  metaFrequencyCap?: MetaFrequencyCap | null;
  /** The Meta devices as ticked (#5904 row 6): `mobile` and/or `desktop`. Not foundation-scoped. Absent means the draft predates it. */
  metaDevicePlatforms?: string[];
  /** The Meta operating systems as ticked (#5904 row 6): Meta `user_os` values, families only from the tab. */
  metaUserOs?: string[];
  /** The Meta call to action, conversion event and optimization goal as chosen (#5934); an absent key is "Not set". */
  metaAdOptions?: MetaAdOptions;
  /** The foundation slug {@link metaAdOptions} was chosen under: restored only under the same one, like the targeting. */
  metaAdOptionsProject?: string;
  /** The Meta lead form id as picked or typed (#5940); absent means the draft predates it. */
  metaLeadFormId?: string;
  /** The foundation slug {@link metaLeadFormId} was picked under: a form belongs to that foundation's Page, so restored only under the same one. */
  metaLeadFormProject?: string;
  /**
   * The Meta ad format, carousel cards and the carousel's one message as edited (#6331). Restored only when present;
   * the tab sends a carousel only while `metaCarouselEnabled` is on and the carousel format is chosen.
   */
  metaFormat?: MetaAdFormat;
  metaCarouselCards?: MetaCarouselCardDraft[];
  metaCarouselMessage?: string;
  /**
   * Each Meta variant's video as chosen (#6332), by the variant's position in the brief's copy, plus the one video upload
   * still in flight. Round-trips whatever `metaVideoEnabled` says: the capability decides what is sent, not what is kept.
   */
  metaVariantVideos?: MetaVariantVideoDraft[];
  metaVideoUploadPending?: MetaVideoUploadPending | null;
  /** The videos uploaded on the tab with their file names (#6332), so a video keeps its name in the picker once no variant holds it. */
  metaUploadedVideos?: MetaVariantVideoDraft[];
  /** Each Meta variant's own stored image (#8097), by the variant's position. Kept whatever the capability says, as the videos are. */
  metaVariantImages?: MetaVariantImageDraft[];
  /**
   * The Meta budget and its mode, which `submit()` sends as `budgetUsd`/`lifetimeBudget`.
   *
   * Here for the same reason as the four above — signal-backed, so `campaignForm.valueChanges`
   * never sees them — and called out separately because this pair is the one whose loss is
   * measured in money: a silent revert puts the campaign back to $500/day, which is a spend
   * decision the operator did not make and the form does not show them re-making.
   */
  metaBudgetUsd?: number;
  metaLifetimeBudget?: boolean;
  /**
   * The LinkedIn budget pair, signal-backed for the same reason as the Meta block above:
   * `campaignForm.valueChanges` never sees them, so they reach the draft only because
   * `emitDraft` names them.
   *
   * The template binds `(input)` to `onLinkedInBudgetInput` and `(change)` to
   * `onLinkedInLifetimeBudgetChange`, so this pair is genuinely editable — an operator types a
   * figure the brief never recommended. Its loss is the money-shaped half of LFXV2-3315.
   */
  linkedInBudgetUsd?: number;
  linkedInLifetimeBudget?: boolean;
  /** The optional daily cap beside a LinkedIn lifetime budget (#5774); null or absent is no cap. */
  linkedInDailyCapUsd?: number | null;
  /**
   * The Reddit budget (LFXV2-3315, which named exactly this field).
   *
   * Reddit is the platform with NO field on `campaignForm` at all, so every value it dispatches
   * lives in a signal. `onRedditBudgetInput` is the one Reddit control the template binds, which
   * makes this the one Reddit value a user can actually change — and before it was carried, a tab
   * switch reset a Reddit campaign to $500.
   *
   * WHAT IS DELIBERATELY ABSENT, and why, because the obvious next edit is to add it back:
   *
   * The brief-derived arrays — Reddit's variants, subreddits, interests, keywords and geos, plus
   * `metaVariants` — are NOT carried. They have no user mutation path: the complete set of event
   * bindings in the implementation tab's template contains no handler that writes any of them, and
   * `populateFromBrief` is now their ONLY writer — `applyDraft` has no restore arm for any of the
   * six, which is precisely what this change removed. A draft that carried them round-tripped the
   * brief's own recommendation back to itself. (`linkedInVariants` was one of them until it gained
   * an editor, #5547; it is carried below.)
   *
   * That single-writer fact is the reason the exclusion is safe, so do not "restore" them here on
   * the assumption that `applyDraft` still writes them: re-adding them re-creates the bug below.
   *
   * Carrying them was also actively worse than not, which is the part that has to be measured
   * rather than argued, since the argument runs the wrong way twice:
   *
   *   - `applyDraft` restores on `!== undefined`, and an empty array IS defined. Carrying them
   *     therefore let a stale copy overwrite the brief's fresh seed on every remount. With the
   *     fields absent the restore does not look, and `populateFromBrief` re-seeds them from the
   *     brief the parent still holds.
   *   - "The seed is conditional, so a brief with no `redditCopy` re-seeds nothing and an
   *     unrestored value is gone" does not survive being run: with no `redditCopy` the seed
   *     leaves those arrays EMPTY, so the draft carried `[]` and there was no value to lose.
   *
   * If a real editor is added for any of them, it belongs back here — with a test that drives the
   * new binding rather than one that writes the signal and calls `emitDraft` by hand.
   */
  redditBudgetUsd?: number;
  /**
   * The Reddit objective, carried for the reason the block above reserves: it is a real editor,
   * so a tab switch would otherwise revert a chosen objective to the default and change the
   * campaign that gets bought without saying so.
   *
   * Typed `RedditObjective`, not `SelectableRedditObjective`: a draft written while an objective
   * was offered must still round-trip after it is withdrawn, which is the case
   * `redditObjectiveIsUnavailable` exists to render.
   */
  redditObjective?: RedditObjective;
  /**
   * The Reddit promoted-post fields, carried for the same reason as the objective.
   *
   * All three round-trip regardless of `redditCreativeEnabled`. A capability answer decides what
   * the REQUEST carries, never what the draft remembers: withholding the controls already stops
   * the values reaching a creator that would discard them, and dropping them from the draft as
   * well would destroy an operator's text on a capability read they never saw.
   *
   * `redditCallToAction` is typed to allow `''` — the empty choice is a real selection meaning
   * "let upstream apply `DEFAULT_REDDIT_CALL_TO_ACTION`", distinct from the key being absent.
   */
  redditPostUrl?: string;
  redditImageUrl?: string;
  redditCallToAction?: RedditCallToAction | '';
  /**
   * The per-campaign conversion pixel override (`RedditCampaignCreateRequest.conversionPixelId`).
   * Round-trips regardless of `redditConversionPixelEnabled`, for the reason the three above do.
   */
  redditConversionPixelId?: string;
  /**
   * An uploaded Reddit image (`RedditCampaignCreateRequest.imageAssetId`), the file name it was
   * chosen as, and the brief it was uploaded to, so a tab switch keeps the upload rather than
   * asking for it again. The asset exists upstream for that ONE brief, so it is sent only while the
   * brief being created from is still that brief. Round-trips regardless of
   * `redditAssetUploadEnabled`, for the reason the three above do.
   */
  redditImageAssetId?: string;
  redditImageAssetName?: string;
  redditImageAssetBriefId?: string;
  /**
   * The file name of a Reddit image upload still in flight when the draft was taken. The request
   * outlives the tab (`CampaignService.uploadCreativeAsset`), so a remount resumes it by brief
   * instead of losing the image the operator picked; empty when nothing is uploading.
   */
  redditImageUploadPendingName?: string;
  /** The brief that upload was started for, so a remount resumes that upload, not the current brief's. */
  redditImageUploadPendingBriefId?: string;
  /**
   * A failed upload's reason and the brief it was for, kept until the operator removes or replaces
   * the image, so a tab switch cannot lift the block it raises (`uploadFailed`) and let Create send
   * the campaign without the image they chose. Empty when no upload has failed.
   */
  redditImageUploadFailedMessage?: string;
  redditImageUploadFailedBriefId?: string;
  /**
   * The Reddit video goal, carried for the same reason as the objective. Kept whatever the
   * objective is, so switching away from Video Views and back does not lose the choice; only the
   * REQUEST is gated on the objective. `''` is "not chosen yet", which blocks a Video Views create.
   */
  redditVideoGoal?: RedditVideoGoal | '';
  /**
   * The Reddit video post from stored assets (#6108 row 8): the MP4 and its thumbnail, each with the brief it was picked
   * for. Carried only once either is picked, and kept whatever the capability says; only the REQUEST is gated on it.
   */
  redditVideoPost?: RedditVideoPostDraft;
  /**
   * The Reddit carousel's cards (#7481), each with the brief its image was picked for. Carried only once a carousel is
   * started, and kept whatever the capability says; only the REQUEST is gated on it.
   */
  redditCarouselCards?: RedditCarouselCardDraft[];
  /**
   * The Reddit conversion event (#6108 row 2), kept whatever the objective and the capability say, as the video goal is;
   * only the REQUEST is gated on them. A non-default event the capability no longer confirms holds Create, never dropped.
   */
  redditConversionEvent?: RedditConversionEvent;
  /**
   * The Reddit custom audiences to target and to exclude (#6108 row 1), kept whatever the capability says; only the
   * REQUEST is gated on it. Picks the capability no longer confirms hold Create, never dropped.
   */
  redditCustomAudienceIds?: string[];
  redditExcludedCustomAudienceIds?: string[];
  /**
   * The subreddits and countries to exclude (#6108 row 3), on the same terms as the custom audiences above: kept whatever
   * the capability says, and held for Create when it no longer confirms them.
   */
  redditExcludedSubreddits?: string[];
  redditExcludedGeoTargets?: string[];
  /**
   * The Reddit regions, cities and DMAs to target (#6108 row 7), as Reddit geolocation ids (`US-CA`, `CA:6167865`, `662`).
   * Kept whatever the capability says, and carried only when non-empty; only the REQUEST is gated on the capability.
   */
  redditSubCountryGeoTargets?: string[];
  /**
   * The Reddit regions, cities and DMAs to exclude (D12), on the same terms as `redditSubCountryGeoTargets`: kept whatever
   * the capability says and carried only when non-empty.
   */
  redditExcludedSubCountryGeoTargets?: string[];
  /**
   * The names of the Reddit locations and interests picked from the search (D24), by the id the draft holds, so a restored
   * chip reads as a name. Carried only for ids still held.
   */
  redditTargetingSearchNames?: Record<string, string>;
  /**
   * The Reddit target cost or cost cap (D11). Kept whatever the capability says, and carried only once a strategy is
   * chosen; only the REQUEST is gated on the capability.
   */
  redditBidStrategy?: RedditBidStrategyDraft;
  /**
   * The Reddit gender, languages and schedule (#6108 row 9). Kept whatever the capability says, and carried only once one
   * is set; only the REQUEST is gated on the capability.
   */
  redditDemographics?: RedditDemographicsDraft;
  /**
   * The Reddit subreddits and interests as the operator edited them (#6108 row 4). Carried once they gained an editor,
   * as `linkedInVariants` is: restored over the brief's seed. Absent (an older draft), the brief's seed stands. Not the
   * `redditSubreddits` / `redditInterests` keys an older build wrote: those were stale copies of the brief's seed, which
   * a restore deliberately ignores.
   */
  redditEditedSubreddits?: string[];
  redditEditedInterests?: string[];
  /**
   * The Reddit keywords as the operator edited them (#7419), on the terms of the edited subreddits above: carried only
   * once edited, and restored over what the brief seeds (its Reddit keywords, else its generic keywords).
   */
  redditEditedKeywords?: string[];
  /**
   * The Reddit target countries as the operator edited them (#7423), on the terms of the edited subreddits above:
   * carried only once edited, and restored over the brief's seed (its recommended countries, else the form's country).
   */
  redditEditedGeoTargets?: string[];
  /**
   * The Reddit ad variants as the operator edited them (#6108 row 6), on the terms of the edited subreddits above: carried
   * only once edited, and restored over the brief's seed. Not the `redditVariants` key an older build wrote: that was a
   * stale copy of the brief's seed, which a restore deliberately ignores. Sent only while one ad per variant is offered.
   */
  redditEditedVariants?: RedditAdVariant[];
  /**
   * The Reddit budget type, placements, devices and audience expansion (#6108 row 5), kept whatever the capabilities say;
   * only the REQUEST is gated on them. A choice the capability no longer confirms is not sent: the create then runs on
   * campaign-service's defaults, which is what the screen shows with the controls withheld.
   */
  redditBudgetType?: RedditBudgetType;
  redditPlacements?: RedditPlacement[];
  redditPlatforms?: RedditDevicePlatform[];
  redditExpandTargeting?: boolean;
  /**
   * The Reddit comments, display URL and attribution window (#7477), carried only once one differs
   * from its default and kept whatever the capabilities say; only the request is gated on them.
   */
  redditPostOptions?: RedditPostOptionsDraft;
  /** The Reddit third-party trackers (D14), carried only when non-empty and kept whatever the capability says. */
  redditEventTrackers?: RedditEventTracker[];
  /** The Reddit negative keywords (cs#901), carried only when non-empty and kept whatever the capability says. */
  redditNegativeKeywords?: string[];
  /** The Reddit per-ad-group budgets (cs#902), carried only while turned on and kept whatever the capability says. */
  redditAdGroupBudgets?: RedditAdGroupBudgetsDraft;
  /**
   * The Reddit campaign spend cap (cs#902), carried only when set and kept whatever the capability says; `'unreadable'`
   * (`REDDIT_SPEND_CAP_UNREADABLE`) when the box holds text that is not a number, which still holds Create.
   */
  redditSpendCapUsd?: number | 'unreadable';
  /**
   * The Meta ad image, on the same terms as the Reddit image fields above: a pasted URL, or an
   * upload made for ONE brief (its asset id, file name and brief), plus an upload still in flight
   * and a failed upload's reason, so a tab switch neither loses the image nor lifts the block a
   * failure raises. Round-trips regardless of `metaCreativeEnabled` and `metaAssetUploadEnabled`.
   */
  metaImageUrl?: string;
  metaImageAssetId?: string;
  metaImageAssetName?: string;
  metaImageAssetBriefId?: string;
  metaImageUploadPendingName?: string;
  metaImageUploadPendingBriefId?: string;
  metaImageUploadFailedMessage?: string;
  metaImageUploadFailedBriefId?: string;
  /**
   * The LinkedIn ad variants as edited (#5547): each one's intro text, headline and its own uploaded
   * image. A real editor, so carried and restored over the brief's seed, as the Search copy is.
   * Restored only when present; an empty list is the operator's own (Create then asks for a variant).
   */
  linkedInVariants?: LinkedInVariantDraft[];
  /**
   * The LinkedIn image upload in flight or failed, on the Meta upload fields' terms above, and the
   * `key` of the variant it is for. One at a time: a second LinkedIn upload would cancel the first
   * (`CampaignService.uploadCreativeAsset`). Round-trips regardless of `linkedInAssetUploadEnabled`.
   */
  linkedInImageUploadVariantKey?: string;
  linkedInImageUploadPendingName?: string;
  linkedInImageUploadPendingBriefId?: string;
  linkedInImageUploadFailedMessage?: string;
  linkedInImageUploadFailedBriefId?: string;
  /**
   * The LinkedIn ad format chosen (#5764 row 19) and the Text Ads as edited. Restored only when present, so a draft
   * written before Text Ads keeps the single-image default. The format is restored whatever the flags; the Implement
   * tab sends text only while `linkedInTextAdsEnabled` is on, and video (#5764 row 18) only while `linkedInVideoAdsEnabled` is.
   */
  linkedInFormat?: LinkedInAdFormatChoice;
  linkedInTextAds?: LinkedInTextAdDraft[];
  /**
   * The LinkedIn carousel cards and intro text as edited (campaign-service#665). Restored only when present; the tab sends
   * them only while `linkedInCarouselEnabled` is on and the carousel format is chosen.
   */
  linkedInCarouselCards?: LinkedInCarouselCardDraft[];
  linkedInCarouselIntroText?: string;
  /**
   * The LinkedIn document ad as edited (campaign-service#665): the PDF picked from the brief's library, its title and
   * intro text. Restored only when present; the tab sends it only while `linkedInDocumentEnabled` is on and the document
   * format is chosen.
   */
  linkedInDocument?: LinkedInDocumentDraft;
  /**
   * The post URN a LinkedIn boost sponsors, as typed (campaign-service#673). Restored only when present; the tab sends it
   * only while `linkedInBoostEnabled` is on and the boost format is chosen.
   */
  linkedInBoostPost?: string;
  /**
   * Whether custom targeting replaces the targeting profile (#5764 rows 8–11), and the clauses as edited. Restored only
   * when present; the tab sends `targeting` only while `linkedInTargetingEnabled` is on.
   */
  linkedInCustomTargeting?: boolean;
  linkedInTargetingDraft?: LinkedInTargetingDraft;
  /**
   * The LinkedIn objective and conversion rules as edited (#5764 rows 2 and 4). Restored only when present; the tab
   * sends them only while `linkedInConversionsEnabled` is on, and holds Create while they are chosen and it is off. Its
   * target cost (campaign-service#674) is sent only while offered, and otherwise kept but neither sent nor held.
   */
  linkedInObjectiveDraft?: LinkedInObjectiveDraft;
  /**
   * Whether an events brief may still seed its LinkedIn objective (#6881) from the ad account's conversion rules: true
   * until the operator changes the objective. Saved so that leaving Implement while the rules load does not read the
   * untouched objective as the operator's answer. Absent on drafts saved before #6881.
   */
  linkedInEventObjectiveSeedPending?: boolean;
  /**
   * Whether a Lead Generation brief may still seed its LinkedIn objective (#7204): true until the seed applies or the
   * operator changes the objective. Saved so that an objective the operator set back to the default (`null`) is not
   * reseeded on reopen. Absent on drafts saved before #7204.
   */
  linkedInLeadGenGoalSeedPending?: boolean;
  /**
   * Whether an events brief may still seed its Meta objective (#6976) from the Meta Pixel ID and the conversion event
   * capability: true until the operator changes the objective or the conversion event. Saved so that a reopened draft
   * keeps following the seed. Absent on drafts saved before #6976.
   */
  metaEventObjectiveSeedPending?: boolean;
  /**
   * The LinkedIn Audience Expansion and Audience Network toggles as set (campaign-service#667). Restored only when
   * present; sent only while `linkedInDeliveryOptionsEnabled` is on, and otherwise kept but neither sent nor held.
   */
  linkedInDeliveryOptions?: LinkedInDeliveryOptionsDraft;
  /**
   * The LinkedIn location facet chosen (campaign-service#837): `'profileLocations'` is permanent location only, and
   * `'locations'` (the default) recent or permanent. Restored only when present; sent only as `'profileLocations'` and
   * only while `linkedInLocationFacetEnabled` is on.
   */
  linkedInLocationFacet?: LinkedInLocationFacet;
  /**
   * The LinkedIn creative rotation chosen (campaign-service#963), `null` for LinkedIn's default. Restored only when
   * present; sent only while `linkedInCreativeRotationEnabled` is on.
   */
  linkedInCreativeSelection?: LinkedInCreativeSelection | null;
  /**
   * The X section as edited: the daily budget and the authored tweet's copy as RAW text, so a
   * blank budget stays blank rather than turning into 0, and the tweet image upload on the LinkedIn
   * upload fields' terms above. All optional and restored only when present, so a draft written
   * before the section existed changes nothing. Round-trips regardless of `twitterCreateEnabled`.
   */
  twitterBudget?: string;
  twitterTweetText?: string;
  twitterImageAssetId?: string;
  twitterImageAssetName?: string;
  twitterImageAssetBriefId?: string;
  twitterImageUploadPendingName?: string;
  twitterImageUploadPendingBriefId?: string;
  twitterImageUploadFailedMessage?: string;
  twitterImageUploadFailedBriefId?: string;
  /**
   * The X locations as edited (#7015), ISO codes. Restored when present, even empty, over the brief's seed
   * (`twitterBriefGeoSeed`); sent only while `twitterGeoTargetsEnabled` is an explicit yes.
   */
  twitterGeoTargets?: string[];
  /**
   * The X goal as chosen or seeded (#7021). Restored when present; sent as `twitterConfig.goal` only while
   * `twitterWebsiteConversions` is `on` (`twitterConfigGoal`).
   */
  twitterGoal?: TwitterGoal;
  /**
   * Whether an events brief may still seed its X goal (#7021): true until the operator picks a goal. Saved so that a
   * reopened draft keeps following the seed. Absent on drafts saved before #7021.
   */
  twitterEventGoalSeedPending?: boolean;
  /**
   * The Microsoft image extension, an upload only, on the Meta upload fields' terms above.
   * Round-trips regardless of `microsoftAssetUploadEnabled`.
   */
  microsoftImageAssetId?: string;
  microsoftImageAssetName?: string;
  microsoftImageAssetBriefId?: string;
  microsoftImageUploadPendingName?: string;
  microsoftImageUploadPendingBriefId?: string;
  microsoftImageUploadFailedMessage?: string;
  microsoftImageUploadFailedBriefId?: string;
  /**
   * Microsoft's four editable controls (LFXV2-3312): budget, the geo chip list, the keyword list
   * and the optional CPC bid.
   *
   * `microsoftKeywords` and `microsoftGeoTargets` are ARRAYS carried here, which is the exception
   * to the "brief-derived arrays are deliberately absent" rule stated above — and the exception is
   * principled rather than convenient. That rule rests on those arrays having a SINGLE writer
   * (`populateFromBrief`), so a draft could only ever replay the brief's own seed back over
   * itself. These two have a real editor: the template binds add/remove handlers for both, so an
   * operator genuinely mutates them and the value exists nowhere but this component.
   *
   * That editability is also why losing them is not merely untidy. Microsoft is the platform
   * where an empty list is a SILENT failure rather than a validation error upstream: with no
   * keywords the campaign can never serve and cannot be activated, and with no geo targets
   * Microsoft serves it everywhere. A tab switch that reverted either would hand the operator a
   * campaign that looks configured and is not.
   *
   * OPTIONAL for the same reason as the Meta block: a draft persisted before this shipped has
   * none of them, and absent means "keep the seeded values" — never "the user cleared them". A
   * present-but-empty array records a deliberate clear, and `applyDraft` replays it verbatim
   * rather than refilling from the brief.
   *
   * The two arrays then DIVERGE on what an empty list means at submit time, which is worth stating
   * because they look symmetric:
   *
   * - `microsoftKeywords` empty BLOCKS the submit. There is no fallback — a campaign with no
   *   keywords can never serve.
   * - `microsoftGeoTargets` empty does NOT block on its own: `microsoftEffectiveGeoTargets` falls
   *   back to the form's country code, and the section renders that fallback explicitly. Submit is
   *   blocked only when that fallback is empty too, i.e. nothing usable was supplied anywhere.
   */
  microsoftBudgetUsd?: number;
  microsoftGeoTargets?: string[];
  microsoftKeywords?: MicrosoftKeyword[];
  /** The Microsoft create-time negatives as TYPED and their one match type (#7011); restored over the brief's seed. */
  microsoftNegativeKeywordsText?: string;
  microsoftNegativeKeywordMatchType?: CampaignNegativeKeywordMatchType;
  /** Empty string records "unset", which is the serve-capable default — see `cpcBid`. */
  microsoftCpcBid?: string;
  /**
   * The per-platform Bidding choice (#3299), keyed by platform. Absent for a draft written before
   * the control shipped, and absent per platform until the operator touches that platform's
   * control — both mean "the default, automatic". Restored only when present, like every field
   * here, so an older draft cannot overwrite a choice with nothing.
   */
  bidding?: CampaignBiddingDrafts;
  /**
   * The per-channel Google creative sections, as RAW form text rather than the wire shape: keyed
   * by the creative's request key, then by field, with list fields still one entry per line.
   *
   * Raw deliberately. A draft's job is to give the operator back exactly the form they left,
   * including the blank line they were about to type into and the entry order they chose;
   * round-tripping through the split-and-trim that `submit` applies would quietly rewrite their
   * text every time they switched tabs.
   *
   * Optional and restored only when present, on the same rule as the Meta and Microsoft fields
   * above: a draft saved before these sections shipped has none of them, and absence must leave
   * the form alone rather than clear it.
   */
  googleCreatives?: Record<string, Record<string, string>>;
  /**
   * Which Demand Gen ad format was chosen — the image ad or the video ad. Both formats' text rides in
   * {@link googleCreatives} either way, so switching back restores what was typed; this says which
   * one the create would send. Absent restores the default, `image`.
   */
  demandGenAdFormat?: GoogleDemandGenAdFormat;
  /** The Targeting segment chosen for the Google campaign names (#7193). Absent restores the default, Prospecting. */
  googleTargeting?: GoogleCampaignTargeting;
  /**
   * Whether the Demand Gen campaign is split into named ad groups (#5226). Absent restores the
   * default, off, which sends the single ad exactly as before.
   */
  demandGenAdGroupsSplit?: boolean;
  /**
   * The named Demand Gen ad groups as typed, both formats of each, kept whether or not the split is
   * on, so turning it off and on again restores them. Absent leaves the form's groups alone.
   */
  demandGenAdGroups?: GoogleDemandGenAdGroupDraft[];
  /** The single Demand Gen ad group's first ad's name, used once it has more than one ad. Absent leaves it alone. */
  demandGenAdName?: string;
  /** The single Demand Gen ad group's second and later ads, both formats raw. Absent leaves the form's alone. */
  demandGenAds?: GoogleDemandGenAdDraft[];
  /** The single Demand Gen ad group's picked Audience resource name (#5244). Absent leaves it alone. */
  demandGenAudience?: string;
  /**
   * The single Demand Gen ad group's demographics (linuxfoundation/lfx-v2-campaign-service#498), kept
   * whether or not the split is on. Absent leaves the form's alone.
   */
  demandGenDemographics?: GoogleDemandGenDemographics;
  /** Whether the Display campaign is split into named ad groups (#475). Absent restores the default, off. */
  displayAdGroupsSplit?: boolean;
  /** The named Display ad groups as typed, kept whether or not the split is on. Absent leaves the form's groups alone. */
  displayAdGroups?: GoogleDisplayAdGroupDraft[];
  /**
   * The single Display ad group's picked audiences and the campaign's excluded user lists (#5262), kept
   * whether or not the split is on, so turning it off restores them. Absent leaves the form's alone.
   */
  displayAudiences?: GoogleDisplayCampaignAudiences;
  /**
   * The name each Display audience was picked under, by resource name (#5262), so a restored pick is shown by
   * name though the picker's current list (an interest search, or the first 500 by name) no longer holds it.
   * Display only, never sent. Absent leaves the names the tab holds alone.
   */
  displayAudienceNames?: Record<string, string>;
  /**
   * The stored images held in the Google image slots, keyed `<request key>.<control>` — the same
   * key `GoogleCreativeImageSlotView.key` carries — beside the pasted URLs in
   * {@link googleCreatives}. Each records the brief it was stored for, so a brief switch blocks
   * rather than sends another brief's asset.
   *
   * With them, an upload still in flight (its file name, brief and slot) and a failed upload's
   * reason, on the Meta image fields' terms: a tab switch neither loses the images nor lifts the
   * block a failure raises. Round-trips regardless of `googleAssetUploadEnabled`, and restored only
   * when present.
   */
  googleImageAssets?: Record<string, GoogleCreativeHeldImage[]>;
  googleImageUploadPendingName?: string;
  googleImageUploadPendingBriefId?: string;
  googleImageUploadPendingSlot?: string;
  googleImageUploadFailedMessage?: string;
  googleImageUploadFailedBriefId?: string;
  googleImageUploadFailedSlot?: string;
  /**
   * Google's own geo targets, separate from {@link countryCode} rather than a widening of it.
   *
   * Empty means "use the event country", which is what this path did before the list existed — so
   * an absent field and an empty list agree, and neither is a silent change of target.
   */
  googleGeoTargets?: string[];
  /** Demand Gen's own countries (#6899); `null` or absent while "Use different countries for Demand Gen" is off. */
  googleDemandGenGeoTargets?: string[] | null;
  /**
   * Google's postal-code targets, as the raw geo target constant ids the operator typed.
   *
   * Ids rather than postal codes because that is what the wire takes: upstream's `resolveGeoList`
   * reads a numeric entry in `geoTargets` as a constant id from Google's published geo-targets
   * table, and neither campaign-service nor this application exposes a lookup from a postal code to
   * its id. Sent in the same `geoTargets` list as {@link googleGeoTargets}, after the countries.
   *
   * Empty means "no postal codes", so an absent field and an empty list agree. Restored whatever the
   * capability says: the section and the payload both gate on the campaign-service road, so a list
   * restored on the legacy road is held rather than sent.
   */
  googlePostalGeoTargets?: string[];
  /**
   * Display labels for {@link googlePostalGeoTargets}, by id — Google's canonical name, recorded when
   * an id was PICKED from the geo target search rather than typed. Display only: the request carries
   * the ids alone, so an id with no label here still renders (as itself) and still dispatches.
   */
  googlePostalGeoLabels?: Record<string, string>;
  /**
   * Google's radius targets, as the operator added them — already validated, because an entry only
   * reaches this list once it has passed the add guards.
   *
   * Held and restored on the same rule as {@link googleLanguages}: absent and empty agree, and a list
   * saved under a channel that takes no radius targets (Demand Gen) is kept rather than discarded.
   */
  googleProximityTargets?: CampaignProximityTarget[];
  /**
   * Google's campaign languages, as ISO 639-1 codes the operator picked.
   *
   * Empty means "every language", which is Google's own default and what this path did before the
   * list existed — so an absent field and an empty list agree, and neither narrows anything the
   * operator did not ask to narrow. Same rule as {@link googleGeoTargets} above.
   */
  googleLanguages?: string[];
  /**
   * Google's ad-schedule windows, as the operator set them in the editor. Absent and empty agree:
   * no windows means the campaign serves all day, every day. Held and restored on the same rule as
   * {@link googleLanguages}, so a list saved under a channel that takes none is kept, not sent.
   */
  googleAdSchedules?: CampaignAdSchedule[];
  /**
   * Google's device bid adjustments and exclusions, one entry per device the operator changed from
   * the default. Held and restored on the same rule as {@link googleAdSchedules}.
   */
  googleDeviceBidModifiers?: CampaignDeviceBidModifier[];
  /**
   * Google's excluded age ranges and genders, as the operator ticked them. Absent and empty agree:
   * nothing is excluded. Held and restored on the same rule as {@link googleAdSchedules}, so a list
   * saved under a channel that takes no demographic exclusions is kept, not sent.
   */
  googleExcludedAgeRanges?: GoogleAdsAgeRange[];
  googleExcludedGenders?: GoogleAdsGender[];
  /**
   * Google's excluded income ranges and parental statuses, observed Search dimensions and Display
   * demographic targeting, as the operator set them. Held and restored on the same rule as
   * {@link googleAdSchedules}: a list saved under a channel that does not take it is kept, not sent.
   */
  googleExcludedIncomeRanges?: GoogleAdsIncomeRange[];
  googleExcludedParentalStatuses?: GoogleAdsParentalStatus[];
  googleObservedDemographics?: GoogleAdsObservedDemographic[];
  googleDisplayDemographics?: GoogleDisplayDemographics;
  /**
   * Google's excluded locations — country codes and numeric geo target constant ids. Countries
   * picked from the list come first; an entry typed into the geo id box is appended after them.
   * Absent and empty agree: the campaign excludes nowhere.
   */
  googleExcludedGeoTargets?: string[];
  /**
   * Display labels for {@link googleExcludedGeoTargets}, by id — Google's name, recorded when a place
   * was PICKED from the location search (#6554). Display only, as {@link googlePostalGeoLabels} is.
   */
  googleExcludedGeoLabels?: Record<string, string>;
  /**
   * Who the Google locations reach, as the operator picked it (#6557). Held while the deployment does not
   * send it (`CampaignListResult.googleGeoTargetTypeEnabled`), as the lists above are; absent restores
   * the default, `presence`.
   */
  googleGeoTargetType?: GoogleAdsGeoTargetType;
  /**
   * The first Search ad's display paths and the second and third ads, as the operator left them.
   * Held and restored on the same rule as {@link googleAdSchedules}, so they are kept, not sent,
   * while a channel other than Search is selected.
   */
  googleSearchPath1?: string;
  googleSearchPath2?: string;
  googleAdditionalSearchAds?: CampaignSearchAd[];
  /**
   * The pin chosen beside each first-ad headline and description (G11, #7469), parallel to
   * {@link headlines} and {@link descriptions} by index, `''` for none. Restored after the copy, so
   * each pin lands on the line it was chosen for. Absent restores nothing pinned.
   */
  googleHeadlinePins?: string[];
  googleDescriptionPins?: string[];
  /**
   * Each Search keyword's own max CPC as typed (G8, #7469), keyed by `googleKeywordBidKey` (match type
   * and folded text), blank for unset. A key no keyword of the brief has any more is held, not sent.
   */
  googleKeywordBids?: Record<string, string>;
  /** The Search partners toggle as the operator left it, held on the same rule as the ads above. */
  googleSearchPartners?: boolean;
  /** The Display optimized targeting and Performance Max final URL expansion toggles (#7421), held on the same rule. */
  googleDisplayOptimizedTargeting?: boolean;
  /**
   * Whether the Google budget is a total for the flight rather than a daily amount (#7574). Held while the deployment
   * does not send it (`CampaignListResult.googleTotalBudgetEnabled`): Create waits rather than spend the total daily.
   */
  googleLifetimeBudget?: boolean;
  /**
   * The Demand Gen channels as the operator picked them (#7591), `null` for all channels. Held while the deployment does
   * not send them (`CampaignListResult.googleDemandGenChannelsEnabled`), and restored through
   * `googleDemandGenChannelsFromDraft`.
   */
  googleDemandGenChannels?: GoogleDemandGenChannel[] | null;
  /**
   * The Display frequency cap as the operator set it (#7531), `null` for none. Held while the deployment does not send
   * it (`CampaignListResult.googleFrequencyCapEnabled`), and restored only when `isGoogleFrequencyCap` accepts it.
   */
  googleFrequencyCap?: GoogleAdsFrequencyCap | null;
  /**
   * The Google content labels picked for exclusion (#7592). Held while the deployment does not send them
   * (`CampaignListResult.googleContentSuitabilityEnabled`), and restored through `googleContentLabelsFromDraft`.
   */
  googleExcludedContentLabels?: GoogleAdsContentLabel[];
  /**
   * The campaign tracking fields as the operator typed them (#7571). Held while the deployment does not send them
   * (`CampaignListResult.googleTrackingEnabled`), and restored through `googleTrackingDraftFromStored`.
   */
  googleTracking?: GoogleAdsTrackingDraft | null;
  googlePerformanceMaxFinalUrlExpansion?: boolean;
  /**
   * The create-time negative keywords as TYPED — the editor's raw text, one keyword per line — and
   * the one match type they are all sent with. Raw so a reopened draft shows the line a refusal
   * names; restored over the brief's suggestions.
   */
  googleNegativeKeywordsText?: string;
  googleNegativeKeywordMatchType?: CampaignNegativeKeywordMatchType;
  /**
   * Google's callout extensions, as the operator typed them — already trimmed, because a callout
   * only becomes a chip once it has passed the add guards.
   *
   * Empty means "no callouts", which is what this path sent before the list existed, so an absent
   * field and an empty list agree. Restored whatever channel the draft was saved under: the section
   * and the payload both gate on the dispatched channel, so a list restored under Demand Gen or
   * Display is held rather than sent, and is still there if the operator switches back to Search or
   * Performance Max (`GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS`).
   */
  googleCallouts?: string[];
  /**
   * Google's sitelink extensions, as the operator typed them.
   *
   * Held and restored on exactly the same rule as {@link googleCallouts}: absent and empty agree,
   * and a list saved under a channel that takes no sitelinks is kept rather than discarded. Unlike
   * the callouts, it is SENT on Demand Gen too (`GOOGLE_CHANNELS_WITH_SITELINKS`: Search, Demand Gen
   * and Performance Max).
   */
  googleSitelinks?: CampaignSitelink[];
  /**
   * Google's structured snippets, as the operator typed them.
   *
   * Held and restored on the same rule as {@link googleCallouts} and {@link googleSitelinks}: absent
   * and empty agree, and a list saved under a channel that takes no snippets is kept rather than
   * discarded.
   *
   * Its LIFETIME is shorter than theirs, and deliberately so. This draft is in-memory scratch on the
   * campaigns page: it survives switching away from the Implement tab and back, and nothing else. It
   * is cleared on every hand-over from Planning and on Start Over, and a reload never had it.
   *
   * Since #6737 the brief drafts snippets too (`CampaignBriefOutput.googleStructuredSnippets`), so
   * they join callouts and sitelinks in outliving that clear: `briefWithCarriedExtensions` replays
   * the operator's edits onto an incoming brief whose generated list is the one those edits were
   * typed over (absent matching absent when neither brief drafted any). A Start Over still drops
   * them, as it drops the other two.
   */
  googleStructuredSnippets?: CampaignStructuredSnippet[];
  /**
   * Google's audience segments, as the user-list resource names the operator entered — already
   * trimmed, because an entry only becomes a chip once it has passed the add guards. A create sends
   * them as `campaignAudienceSegments`, observed on the whole Search campaign (#5244); a draft saved
   * while they went out as `audienceSegments` holds the same names under this same key, so it
   * restores unchanged and sends them at the campaign level too.
   *
   * Held and restored on the same rule as {@link googleCallouts}: absent and empty agree, and a list
   * saved under a non-Search channel is kept rather than discarded. Typed by hand, with no brief
   * counterpart, so a re-generate or a Start Over drops them.
   */
  googleAudienceSegments?: string[];
  /**
   * The name each audience segment was added under, by resource name (#5493), so a restored segment is shown
   * by name though the user list read is loading, unavailable or no longer lists it. Never sent. Absent
   * leaves the names the tab holds alone.
   */
  googleAudienceSegmentNames?: Record<string, string>;
  /**
   * The user lists the Search campaign excludes (#7134), sent as `searchExcludedAudienceSegments`. Held
   * and restored on the same rule as {@link googleAudienceSegments}; their names are kept in
   * {@link googleAudienceSegmentNames}.
   */
  googleSearchExcludedUserLists?: string[];
  /**
   * Google's call, promotion and price extensions, as the operator added them.
   *
   * Held and restored on exactly the rule {@link googleCallouts} is: absent and empty agree, and a
   * list saved under a non-Search channel is kept rather than discarded. Being typed by hand with no
   * brief counterpart, none of the three outlives a re-generate or a Start Over.
   */
  googleCallExtensions?: CampaignCallExtension[];
  googlePromotions?: CampaignPromotion[];
  googlePrices?: CampaignPriceExtension[];
  /**
   * The Google Search lead form (#7420) as the operator left it in the editor, raw. Held and restored
   * on {@link googlePrices}' rule; absent and `null` both mean "no lead form".
   */
  googleLeadForm?: CampaignGoogleLeadForm | null;
  /**
   * The Google bidding section, as RAW form text — the same choice `googleCreatives` and
   * {@link microsoftCpcBid} make, and for the same reason: a draft hands the operator back the
   * form they left, and an empty string is "they have not filled this in", which is a different
   * state from a zero they typed.
   *
   * `googleBiddingStrategy` empty means "the channel default", exactly as it does in the form;
   * `googleConversionActions` is the textarea verbatim, one action per line, unsplit and untrimmed.
   *
   * Optional and restored only when present: a draft saved before this section shipped carries
   * none of these, and absence must leave the form alone rather than clear it.
   */
  googleBiddingStrategy?: string;
  googleTargetCpa?: string;
  googleTargetRoas?: string;
  googleCpcBid?: string;
  googleConversionActions?: string;
  /**
   * Whether an events brief still waits to pick its Event Registrations conversion action (#6522) when the account's list
   * loads: true until the pick is tried or the operator edits the box. Saved so that leaving Implement while the list
   * loads does not read the untouched empty box as the operator's answer. Absent on drafts saved before #6522.
   */
  googleEventConversionSeedPending?: boolean;
  /**
   * The Display placement exclusions box verbatim, one domain per line, unsplit and untrimmed, kept
   * whichever channel is picked. Absent leaves the form alone.
   */
  googleExcludedPlacements?: string;
  /**
   * The Performance Max search themes box, as RAW text, one theme per line, unsplit and untrimmed, as
   * {@link googleConversionActions} is. Restored whatever channel the draft was saved under: the
   * section and the payload both gate on Performance Max, so text restored under another channel is
   * held rather than sent. Optional and restored only when present.
   */
  googlePerformanceMaxSearchThemes?: string;
  /**
   * The Performance Max audience signal's picked Audience resource name (#5262), raw. Restored whatever
   * channel the draft was saved under: the picker and the payload both gate on Performance Max, so a
   * value restored under another channel is held rather than sent. Absent leaves it alone.
   */
  googlePerformanceMaxAudienceSignal?: string;
}

/**
 * What `GET /api/campaigns/brief` reports back — the read half of brief persistence.
 *
 * The outcome is a single `status` rather than the `enabled` + payload pair
 * `CampaignBriefPersistResult` uses, because there are FOUR outcomes here and only two of them
 * are "no brief". Collapsing them loses the distinction that matters:
 *
 * - `off` — the cutover flag is not set. Nothing was looked up. An ordinary deployment state,
 *   not a fault, and warrants no UI.
 * - `none` — campaign-service was asked and has no brief for this event slug. The ordinary
 *   first-time case; the user generates one.
 * - `loaded` — a brief was found and reconstructed. `brief` is non-null.
 * - `unreadable` — a row EXISTS for this slug but this build cannot reconstruct a
 *   `CampaignBriefOutput` from it. Reporting that as `none` would be a lie with consequences:
 *   the user would generate a replacement, and the save path is find-then-UPDATE, so the
 *   unreadable brief would be silently overwritten rather than repaired or reported. Kept
 *   distinct so the UI can say "a saved brief exists but could not be opened" and the id is
 *   available to whoever investigates.
 *
 * `briefId` is populated for `loaded` and `unreadable` alike, and null for the other two.
 */
export interface CampaignBriefLoadResult {
  status: 'off' | 'none' | 'loaded' | 'unreadable';
  briefId: string | null;
  brief: CampaignBriefOutput | null;
  /**
   * The ETag of the row this read observed, carried so a save can send it as `If-Match`.
   *
   * This is the LAST-SEEN validator, and carrying it is the whole point: `replaceBrief` prefers
   * a caller-supplied ETag over the one its own find reads, so a validator from here produces a
   * 412 when another writer moved the row since this page loaded it. Re-reading at save time
   * cannot do that -- the find runs inside the save, so its validator always matches.
   *
   * Guaranteed `null` on `off` and `none` — nothing was read, so there is no validator to
   * report. `loaded` and `unreadable` both carry whatever the read observed, which may itself
   * be `null` when the response had no ETag header. `unreadable` carries one deliberately: the
   * row exists and was observed, it simply could not be mapped back, so its validator is as
   * real as a loaded one.
   *
   * Null is NOT permission to overwrite: it is an absent validator, and what a caller may do
   * without one is decided by the `absence` it records alongside, never by the null itself.
   */
  etag: string | null;
  /**
   * Whether the STORED row is already approved.
   *
   * campaign-service creates every brief as `draft` and approval is a second call, so a save
   * whose approve step failed leaves an approved-looking brief sitting in `draft`. Restoring it
   * suppresses the next save (the content is already stored), and without this flag the row
   * would never reach `approved` — while `build-audience` and campaign creation both gate on
   * `status = 'approved'`. Surfaced so the restore path can re-approve instead of assuming a
   * stored brief is a finished one.
   *
   * `false` whenever the status could not be read, so the fallback is to re-approve rather than
   * to assume approval.
   */
  approved: boolean;
  /**
   * The event name campaign-service will compose this brief's create names from, read off the stored
   * row the way its dispatcher reads it (`briefDispatchEventName`). Set on `loaded` only; the server's
   * pre-dispatch name checks read it, and the UI does not.
   */
  storedEventName?: string;
}

/**
 * A saved-brief lookup's answer together with the slug that produced it (#5492). The Plan tab tries
 * the URL's segment and then year-suffixed variants of it, so the slug a found or unreadable answer
 * is stored under is not always the one the URL names. `result` is null for a failed request.
 */
export interface CampaignBriefLookupHit {
  result: CampaignBriefLoadResult | null;
  matchedSlug: string;
  /** Several saved briefs share the event's page address (#7859), so none is offered until the operator picks one. */
  matches?: CampaignEventBriefMatch[];
}

/** An event page's address, split into what names the event (`campaignEventAddressParts`, #7859). */
export interface CampaignEventAddressParts {
  host: string;
  segments: string[];
  /** The query without tracking parameters, sorted; `''` when the path alone names the event. */
  query: string;
}

/** A saved brief planned from the same event page, whatever slug it was filed under (#7859). */
export interface CampaignEventBriefMatch {
  eventSlug: string;
  name: string;
  dates: string;
  platforms: string[];
}

/** Response of `GET /api/campaigns/briefs/by-event`. */
export interface CampaignEventBriefsResponse {
  briefs: CampaignEventBriefMatch[];
}

/**
 * A saved brief the Plan tab offers, with the provenance the page needs to take ownership of its row.
 *
 * Emitted by both the restore offer and its Open to edit action (#4983).
 */
export interface CampaignSavedBriefOffer {
  brief: CampaignBriefOutput;
  briefId: string;
  etag: string | null;
  approved: boolean;
  /**
   * The `savedBriefRefreshToken` this offer's lookup was DISPATCHED under.
   *
   * The page keeps its own record of the row and has to decide, on every restore, whether that record
   * or this offer is the newer account. Neither is reliably newer on its own: the offer loses to a
   * record written by an approval the Plan tab's cache has not seen, and the record loses to a read
   * that happened after it. The id cannot separate those, since it is the same row in both.
   *
   * This token can, because the page bumps it on every write it makes to the row. An offer carrying a
   * token ABOVE the one stamped on the record was read after that write and is the newer account; one
   * at or below it is a replay of what the page already held. Emitted rather than inferred, because
   * only the Plan tab knows which token its cached answer belongs to.
   */
  readAt: number;
}

/**
 * Asks the Plan tab to open a brief in its editor (#4983): the saved brief from Open to edit, or the
 * brief on the Implement tab from Edit brief.
 *
 * `requestId` makes each request distinct, so asking again for the same brief re-opens it, and a
 * Plan tab re-created by a program change does not re-apply a request it already handled.
 */
export interface CampaignBriefEditRequest {
  brief: CampaignBriefOutput;
  requestId: number;
}

// ---------------------------------------------------------------------------
// LinkedIn Ads
// ---------------------------------------------------------------------------

export interface LinkedInGeoTarget {
  label: string;
  urn: string;
}

/** A LinkedIn geo target the old shared map resolved wrongly: its label, the URN it sent, and the URN it should send. */
export interface LinkedInGeoUrnCorrection {
  label: string;
  from: string;
  to: string;
}

/**
 * campaign-service's LinkedIn targeting typeahead (`search-linkedin-ads-targeting-entities`, #585, #643), as the wire
 * carries it: up to 100 entities in LinkedIn's relevance order, de-duplicated by URN.
 */
export interface CampaignServiceLinkedInTargetingEntities {
  facet: string;
  entities: { urn: string; name: string }[];
  entity_count: number;
}

/** A facet `GET /api/campaigns/linkedin/targeting-entities` searches (`LINKEDIN_TARGETING_SEARCH_FACETS`). */
export type LinkedInTargetingSearchFacet = (typeof LINKEDIN_TARGETING_SEARCH_FACETS)[number];

/** One LinkedIn targeting value a search or audience read offers: its URN and the name to show. */
export interface LinkedInTargetingEntity {
  urn: string;
  name: string;
}

/** `GET /api/campaigns/linkedin/targeting-entities` (#5764 rows 8–11): the values of one facet matching a query. */
export interface LinkedInTargetingSearchResult {
  facet: LinkedInTargetingSearchFacet;
  entities: LinkedInTargetingEntity[];
}

/** campaign-service's `list-linkedin-ads-audiences` body (`LinkedInAdsAudienceSegments`), as it sends it. */
export interface CampaignServiceLinkedInAudiences {
  account_id: string;
  audiences: {
    id: string;
    urn: string;
    name: string;
    type: string;
    status: string;
    facet?: string;
    approximate_member_count?: number;
  }[];
  audience_count: number;
  truncated: boolean;
}

/** One ad segment the Implement tab may target, under the facet campaign-service names for its type. */
export interface LinkedInAudienceSegment extends LinkedInTargetingEntity {
  facet: LinkedInTargetingSegmentFacet;
  type: string;
  /** LinkedIn's segment status. Only `READY` serves; `BUILDING`, `UPDATING` and `ARCHIVED` are listed but will not. */
  status: string;
  approximateMemberCount: number | null;
}

/** `GET /api/campaigns/linkedin/audiences` (#5764 rows 8–11): the ad segments on the ad account a create uses. */
export interface LinkedInAudiencesResult {
  accountId: string;
  audiences: LinkedInAudienceSegment[];
}

/** campaign-service's `list-linkedin-ads-conversions` body (`LinkedInAdsConversionRules`), as it sends it. */
export interface CampaignServiceLinkedInConversions {
  account_id: string;
  conversions: { id: string; urn: string; name: string; type: string; enabled: boolean }[];
  conversion_count: number;
}

/** One conversion rule a LinkedIn create may name in `linkedInConfig.conversions`. */
export interface LinkedInConversionRule {
  /** The rule's numeric id, exactly as `conversions` takes it. */
  id: string;
  name: string;
  /** LinkedIn's conversion type, verbatim (e.g. `REGISTRATION`); empty when LinkedIn sent none. */
  type: string;
}

/** `GET /api/campaigns/linkedin/conversions` (#5764 row 4): the enabled conversion rules on the ad account a create uses. */
export interface LinkedInConversionsResult {
  accountId: string;
  conversions: LinkedInConversionRule[];
}

/** campaign-service's `list-linkedin-ads-lead-forms` body (`LinkedInAdsLeadForms`, #664), as it sends it. */
export interface CampaignServiceLinkedInLeadForms {
  account_id: string;
  forms: { id: string; urn: string; name: string; state: string }[];
  form_count: number;
}

/** One Lead Gen Form a LinkedIn create may name in `linkedInConfig.leadGenForm`. */
export interface LinkedInLeadForm {
  /** The form's numeric id, exactly as `leadGenForm` takes it. */
  id: string;
  name: string;
  /** LinkedIn's form state, verbatim: `DRAFT` or `PUBLISHED` (archived forms are never listed). */
  state: string;
}

/** `GET /api/campaigns/linkedin/lead-forms` (campaign-service#664): the Lead Gen Forms on the ad account a create uses. */
export interface LinkedInLeadFormsResult {
  accountId: string;
  forms: LinkedInLeadForm[];
}

/** `GET /api/campaigns/linkedin/geo-targets` (#5545): the locations matching a query, ready to add as geo targets. */
export interface LinkedInGeoSearchResult {
  locations: LinkedInGeoTarget[];
}

/** One row of the Implement tab's LinkedIn location search: a location, `disabled` once it is already a target. */
export interface LinkedInGeoSearchOption extends LinkedInGeoTarget {
  disabled: boolean;
}

/** Where the LinkedIn location search stands: its rows, and whether it failed or is still waiting. */
export interface LinkedInGeoSearchState {
  locations: LinkedInGeoTarget[];
  failed: boolean;
  pending: boolean;
}

export interface LinkedInCreativeVariant {
  introText: string;
  headline: string;
  /** An existing `urn:li:image` used verbatim as the dark post's thumbnail. Never sent with `imageAssetId`. */
  imageUrn?: string;
  /**
   * A creative asset uploaded to the brief, which campaign-service uploads through LinkedIn's Images
   * API at dispatch and uses as the dark post's article thumbnail. Mutually exclusive with
   * `imageUrn`: campaign-service refuses a variant carrying both. The Implement tab sends each
   * variant its own upload, and campaign-service uploads each distinct asset once
   * (`resolveLinkedInImages`, `internal/dispatch/linkedin_creative.go`).
   */
  imageAssetId?: string;
  /**
   * An MP4 uploaded to the brief, which makes this a video ad, LF's "Motion" (#5764 row 18, campaign-service #586).
   * campaign-service uploads it through LinkedIn's Videos API and creates a SINGLE_VIDEO campaign. Every variant of a
   * campaign carries one or none does; a video variant carries no image and no description. See
   * `linkedInVideoVariantsRefusal`.
   */
  videoAssetId?: string;
  /**
   * The ad's name in Campaign Manager and reporting (#5764 row 17, campaign-service #589). Omitted keeps
   * "<event> | variant-N". No two variants of one campaign may share one. Only on the campaign-service road.
   */
  name?: string;
  /** The article description under the headline (#5764 row 16, campaign-service #588), at most 300 characters. */
  description?: string;
  /** One of `LINKEDIN_CALL_TO_ACTION_LABELS` (campaign-service #588). Omitted sends no button. */
  callToAction?: string;
}

/** One LinkedIn carousel card as the Implement tab edits it (campaign-service#665). `key` is the tab's own and is never sent. */
export interface LinkedInCarouselCardDraft {
  key: string;
  /** A stored image picked from the brief's library, `''` for none, and the brief it was picked for. */
  imageAssetId: string;
  imageAssetBriefId: string;
  headline: string;
  /** `''` sends none: the card links to the registration URL. */
  destinationUrl: string;
}

/** The LinkedIn document ad as the Implement tab edits it (campaign-service#665). */
export interface LinkedInDocumentDraft {
  /** A stored PDF picked from the brief's library, `''` for none, and the brief it was picked for. */
  assetId: string;
  assetBriefId: string;
  title: string;
  introText: string;
}

/** The LinkedIn document editor's state: counters, the error or hint under each field (`''` for none), and the PDF picker. */
export interface LinkedInDocumentView {
  titleLength: number;
  titleError: string;
  introLength: number;
  introError: string;
  /** LinkedIn's recommended intro length, suggested and never refused (decision 2026-11-25), or `''` while within it. */
  introHint: string;
  /** Why the picked PDF cannot be used (another brief, no longer stored), or `''`. */
  assetProblem: string;
  /** Why the picker offers nothing (unsaved brief, loading, failed, no PDF stored), or `''`. */
  pdfNote: string;
  pdfOptions: LinkedInDocumentPdfOption[];
}

/** One stored PDF the LinkedIn document picker offers. */
export interface LinkedInDocumentPdfOption {
  value: string;
  label: string;
}

/** One stored image a carousel card's picker offers. */
export interface LinkedInCarouselImageOption {
  value: string;
  label: string;
}

/** One carousel card as the editor shows it: its 1-based position, its counter, the error under each field (`''` for none) and its image picker. */
export interface LinkedInCarouselCardView extends LinkedInCarouselCardDraft {
  position: number;
  headlineLength: number;
  headlineError: string;
  destinationError: string;
  /** Why the picked image cannot be used (not square, too large, another brief, deleted), or `''`. */
  imageProblem: string;
  imageOptions: LinkedInCarouselImageOption[];
}

/** One LinkedIn Text Ad as the Implement tab edits it (#5764 row 19). `key` is the tab's own and is never sent. */
export interface LinkedInTextAdDraft {
  key: string;
  headline: string;
  description: string;
  /**
   * The ad's 100x100 image uploaded to the brief, `''` or absent for none, and the file name and brief it was made for.
   * Sent only when made for the open brief and the LinkedIn upload capability is an explicit yes. Absent on a draft saved
   * before images existed.
   */
  imageAssetId?: string;
  imageAssetName?: string;
  imageAssetBriefId?: string;
}

/**
 * One text ad as the editor shows it: the copy, its length after normalization, the error under each field (`''` for
 * none), and the state of its own image, as `LinkedInVariantView` has it for a variant.
 */
export interface LinkedInTextAdView extends LinkedInTextAdDraft {
  headlineLength: number;
  descriptionLength: number;
  headlineError: string;
  descriptionError: string;
  /** "Uploading image…", "Uploaded: <name>", or `''`. */
  imageStatusMessage: string;
  imageUploading: boolean;
  /** Whether the ad holds an upload (for any brief), so Remove is offered. */
  imageHeld: boolean;
  /** Why this ad's last pick or upload failed, or `''`. */
  imageError: string;
  imagePickerDisabled: boolean;
  /** Why the picker is disabled while another upload is running or failed, or `''`. */
  imagePickerNote: string;
  /** Why Create is blocked for this ad's image, or `null`. */
  imageBlock: CampaignLinkedInImageAssetBlock | null;
}

/** What one LinkedIn image rule reads of a variant or text ad: its key, and its upload and the brief it was made for. */
export interface LinkedInImageHolder {
  key: string;
  imageAssetId?: string;
  imageAssetBriefId?: string;
}

/**
 * The image state `linkedInTextAdViews` reads (#5764 row 19): the one LinkedIn upload slot, shared with the single
 * image variants, and the brief and capability state, as `LinkedInVariantViewsInput` has them.
 */
export type LinkedInTextAdImageInput = Omit<LinkedInVariantViewsInput, 'variants' | 'eventName'>;

/** What the Text Ads add to the LinkedIn create refusal (#5764 row 19), given only while Text Ads are chosen. */
export interface LinkedInTextAdsRefusalInput {
  count: number;
  /** A headline or description is blank or over its limit. */
  textInvalid: boolean;
  /** The LinkedIn bid is manual, which Text Ads require. */
  manualBid: boolean;
}

/**
 * One LinkedIn Text Ad (#5764 row 19, campaign-service #586): a headline and description on LinkedIn's desktop right
 * rail, sent in `LinkedInCampaignCreateRequest.textAds` with `format: 'text'`.
 */
export interface LinkedInTextAd {
  /** At most 25 characters after normalization (`LINKEDIN_TEXT_AD_LIMITS`). */
  headline: string;
  /** At most 75 characters after normalization. */
  description: string;
  /** An existing `urn:li:image`. Never sent with `imageAssetId`. */
  imageUrn?: string;
  /** A 100x100 PNG or JPEG of at most 2 MB uploaded to the brief. Never sent with `imageUrn`. */
  imageAssetId?: string;
}

/**
 * One LinkedIn ad variant as the Implement tab edits it: the copy, plus the image uploaded for this
 * variant alone. Mapped to a {@link LinkedInCreativeVariant} at create; `key` and the asset's name
 * and brief are never sent.
 */
export interface LinkedInVariantDraft {
  /** Stable for the variant's life in the tab, so an upload lands on the variant it was chosen for after another is removed. */
  key: string;
  introText: string;
  headline: string;
  /** The brief's own `imageUrn`, sent while the variant has no upload of its own. */
  imageUrn?: string;
  /** The upload for this variant, or `''`. Sent only when made for the open brief and the upload capability is an explicit yes. */
  imageAssetId: string;
  imageAssetName: string;
  /** The brief the upload was made for. */
  imageAssetBriefId: string;
  /** The ad's name (#5764 row 17), `''` or absent for none. Absent on a draft saved before it existed. */
  name?: string;
  /** The article description (#5764 row 16), `''` or absent for none. */
  description?: string;
  /** One of `LINKEDIN_CALL_TO_ACTION_LABELS`, `''` or absent for none. */
  callToAction?: string;
  /**
   * The MP4 uploaded for this variant (#5764 row 18), its file name and the brief it was made for; `''` or absent for
   * none. Sent, in place of any image and the description, only while video ads are chosen and offered.
   */
  videoAssetId?: string;
  videoAssetName?: string;
  videoAssetBriefId?: string;
}

/** One call to action the LinkedIn variant editor offers: campaign-service's label and how it reads. */
export interface LinkedInCallToActionOption {
  value: string;
  label: string;
}

export interface LinkedInTargetingStrategy {
  targetingProfile: LinkedInTargetingProfile;
  targetingRationale: string;
  recommendedSkills: string[];
  recommendedGroups: string[];
  recommendedJobFunctions: string[];
  geoTargets: { name: string; rationale: string }[];
  budgetRecommendation: {
    dailyBudgetUsd: number;
    lifetimeBudgetUsd: number;
    rationale: string;
  };
  audienceEstimate: string;
  campaignStructureNotes: string;
}

/**
 * The audience build's lifecycle, closed because upstream declares it closed:
 * `Enum("building", "built", "failed")` in campaign-service's `design/audience.go`.
 *
 * A union rather than `string` because six sites branch on these literals across two files, and
 * `canStageEmail` admits ONLY `built` -- a typo in any branch would silently mean "not built" and
 * disable staging with no error.
 */
export type CampaignAudienceStatus = 'building' | 'built' | 'failed';

/**
 * A brief's built send audience, as campaign-service returns it.
 *
 * The email channel CANNOT dispatch until this exists: `HubSpotDispatcher` resolves the brief's
 * built audience by `brief.ID` (`hubspot.go:293`) rather than reading anything off the create
 * request. That is why the audience is not part of `hubspotConfig`.
 *
 * `inclusionSummary` is human-readable provenance ("how this audience was built") — what an
 * operator checks before sending to a list they did not assemble by hand.
 */
export interface CampaignAudience {
  id: string;
  /**
   * Optional because one producer genuinely cannot know it. A recorded compose
   * (`AudienceComposeMasterResult.audience`) returns a deliberately slim row — id, status,
   * version and master list — and the BFF that fills the rest holds the project SLUG, not its id.
   * Fabricating one there would put an unusable value on a field callers are entitled to trust.
   *
   * Nothing in the UI reads it today; it is carried because the build and read-back paths do
   * return it and dropping it would lose real information those paths have.
   */
  projectId?: string;
  briefId: string;
  platform: string;
  platformMasterListId?: string;
  /**
   * Every list the send includes, when the audience was attached from several existing lists
   * rather than one composed master. Absent on a composed or single-list audience, where
   * `platformMasterListId` alone is the send list.
   */
  includeListIds?: string[];
  suppressionListIds?: string[];
  inclusionSummary?: string;
  status: CampaignAudienceStatus;
  version: number;
  etag?: string;
}

/**
 * Result of reading back the audiences campaign-service already holds for a brief.
 *
 * `enabled: false` is a steady state rather than a failure: the flag being dark is an ordinary
 * deployment state, and the caller branches on it the same way as on an empty list.
 *
 * `audiences` is newest-first, as upstream returns it. No `etag`: `list-audiences` declares no
 * `Header("etag:ETag")`, so a caller that means to PATCH one of these rows must re-read the
 * SINGLE audience first to obtain a concurrency token — a row from this list carries none, and
 * inventing one here would be a token that means nothing upstream.
 */
export interface ListAudiencesResult {
  enabled: boolean;
  audiences?: CampaignAudience[];
  error?: string;
}

/**
 * AI-generated email copy for a brief, in the BFF-ADAPTED shape the UI consumes.
 *
 * NOT the upstream type. campaign-service returns an ordered `sections` array (rich_text /
 * button / divider), and `CampaignServiceClient.generateEmailCopy` flattens it into the
 * `body` / `cta` / `ctaUrl` fields here.
 *
 * The adaptation is deliberate: the UI renders `body` through a single `[innerHTML]` binding
 * and the CTA as its own control, so the flat shape is what the template needs.
 *
 * It is LOSSY, and precisely so: `body` keeps every `rich_text` section and every `divider`,
 * while `cta`/`ctaUrl` take the FIRST `button` section only. A second or later button is
 * dropped entirely — not reordered, not merged. Preserving them is a contract change on both
 * sides of the pair, so it is tracked as a follow-up rather than done here.
 *
 * `body` is therefore assembled HERE, not generated upstream as one string.
 */
export interface EmailBriefCopy {
  subject: string;
  preheader: string;
  body: string;
  cta: string;
  /**
   * The button's destination as the GENERATOR supplied it, or '' when it omitted one.
   *
   * Carried separately from `cta` (the label) because omission is MEANINGFUL. The generator is
   * told "a button's url must be the Registration URL, copied exactly. If no Registration URL is
   * given, omit url -- never href='#', never invented" -- and for CFP Launch, Post-Event and
   * Final Countdown the running button says "Submit Your Proposal" / "Share Feedback" / "See You
   * There", where registration is the WRONG destination.
   *
   * Dropping this field let staging substitute the registration URL for every stage, so a
   * "Submit Your Proposal" button silently pointed at the registration page.
   */
  ctaUrl: string;
}

/**
 * Result of asking campaign-service to generate email copy.
 *
 * `enabled: false` mirrors the other campaign-service reads: the cutover flag being off is a
 * steady state, not a failure. `error` carries the upstream refusal — notably the 503 when no AI
 * model is configured, which is a deployment state rather than a bug.
 */
export interface GenerateEmailCopyResult {
  enabled: boolean;
  copy?: EmailBriefCopy;
  error?: string;
}

export interface LinkedInBriefCopy {
  variants: LinkedInCreativeVariant[];
  recommendedGeoTargets: LinkedInGeoTarget[];
  recommendedTargetingProfile: LinkedInTargetingProfile;
  strategy?: LinkedInTargetingStrategy;
}

/**
 * One ad account / org pairing in the runtime LinkedIn config.
 *
 * Values (accountId, orgId, label, status) are loaded server-side from the
 * mounted ConfigMap and never embedded in the client bundle. The type itself
 * lives in the shared package because the client consumes it as the response
 * shape of `GET /api/campaigns/linkedin/accounts` (see CampaignService.
 * getLinkedInAccounts and the campaigns dashboard tabs).
 *
 * `status` is optional to preserve graceful degradation if the ConfigMap
 * omits it; production ConfigMaps always supply it.
 */
export interface LinkedInAccount {
  accountId: string;
  label: string;
  orgId: string;
  status?: 'ACTIVE' | 'BILLING_HOLD';
}

/**
 * Shape of /etc/lfx-self-serve/linkedin/linkedin.json (configurable via the
 * LINKEDIN_CONFIG_PATH env var). Mounted by the chart's `staticConfigMaps`
 * hook; populated from the private GitOps repo.
 */
export interface LinkedInRuntimeConfig {
  defaultAccountId: string;
  defaultOrgId: string;
  accounts: readonly LinkedInAccount[];
  employerExclusions: readonly string[];
  targetingProfiles: readonly LinkedInTargetingProfileConfig[];
}

// ---------------------------------------------------------------------------
// Campaign Creation (Implementation Phase)
// ---------------------------------------------------------------------------

/** One LinkedIn ad account the create may use (#5809), camel-cased from campaign-service's `selectable_accounts`. */
export interface LinkedInCreateAccountOption {
  accountId: string;
  /** The LinkedIn page the campaign's posts are authored by. Empty when the connection stores none. */
  orgId: string;
  label: string;
  /** The account a create uses when `linkedInConfig.adAccountId` is omitted. */
  isDefault: boolean;
}

/**
 * `GET /api/campaigns/linkedin/create-account` (#5809): where a LinkedIn create for the project goes, and
 * whether this caller may choose another account. `accounts` lists the default first and always holds it.
 */
export interface LinkedInCreateAccountResult {
  /** The default account: where a create goes when it sends no `adAccountId`. */
  accountId: string;
  orgId: string;
  label: string;
  /** `project` (the project's own LinkedIn connection) or `system` (LF's shared connection). */
  source: 'project' | 'system';
  /**
   * Whether this caller may name an account: campaign-service's account selection is on, there is more
   * than the default to choose from, and the caller holds `global_marketing_ops` on the project.
   */
  canChoose: boolean;
  accounts: LinkedInCreateAccountOption[];
}

/** campaign-service's LinkedIn create-account read (#5809), checked and camel-cased; see the server's `toLinkedInCreateAccount`. */
export interface LinkedInCreateAccountRead {
  defaultAccount: LinkedInCreateAccountOption;
  /** The non-default accounts `adAccountId` may name, each once, as bare account numbers. */
  grants: LinkedInCreateAccountOption[];
  /** campaign-service's own `account_selection_enabled`. */
  selectionEnabled: boolean;
  source: 'project' | 'system';
}

/** Where the Implement tab's LinkedIn ad account read stands (#5809). `idle` while the read does not apply. */
export interface LinkedInCreateAccountState {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  account: LinkedInCreateAccountResult | null;
}

/** What `linkedInDailyCapError` and `linkedInDailyCapField` read (#5774): the cap beside a lifetime budget. */
export interface LinkedInDailyCapInput {
  capUsd: number | null;
  lifetimeBudget: boolean;
  /** Whether this deployment offers the cap (`linkedInDailyCapEnabled`). */
  available: boolean;
  budgetUsd: number;
}

/** What `linkedInAccountFields` reads (#5809) to choose the account fields a LinkedIn create sends. */
export interface LinkedInAccountFieldsInput {
  /** The connection decides the account (`linkedInAccountSetByConnection`), so the legacy `adAccountId` is not sent. */
  setByConnection: boolean;
  /** The account picker applies on this deployment (`linkedInAccountSelectionAvailable`). */
  selectionAvailable: boolean;
  /** The account the create goes to, from `linkedInEffectiveAccount`, or `null` when the read has no answer. */
  effectiveAccount: LinkedInCreateAccountOption | null;
  canChoose: boolean;
  /** The legacy form's account, sent only when the connection does not decide it. */
  legacyAccountId: string;
}

/**
 * What `linkedInCreateRefusal` reads (#5980): the LinkedIn section's state as the Implement tab holds it. One flat
 * object of plain values, like `MetaCreateRefusalInput`, so the rules are tested without the component.
 */
export interface LinkedInCreateRefusalInput {
  budgetUsd: number;
  dailyCapError: string | null;
  geoTargetCount: number;
  variantCount: number;
  variantTextInvalid: boolean;
  /** Targeting entries removed from the selected profile (#5546). */
  removalsHeld: boolean;
  targetingEditAvailable: boolean;
  /** The selected profile's details are loaded, so removals can be applied. */
  profileLoaded: boolean;
  accountSetByConnection: boolean;
  /** The legacy form's account is one the catalog lists. */
  accountInCatalog: boolean;
  accountSelectionAvailable: boolean;
  createAccountStatus: LinkedInCreateAccountState['status'];
  /** An ad name or description the create would send but campaign-service would refuse (#5764 rows 16–17). */
  variantFieldsInvalid?: boolean;
  /** Present only while Text Ads are chosen (#5764 row 19): they replace the variant checks. */
  textAds?: LinkedInTextAdsRefusalInput;
  /** Text Ads are chosen but this deployment no longer offers them (#5764 row 19). */
  textAdsUnavailable?: boolean;
  /** Text Ads are chosen beside the lead generation objective, which has none (campaign-service#664). */
  textAdsWithLeadGen?: boolean;
  /** Text Ads are chosen beside the Engagement objective, which takes none (campaign-service#836). */
  textAdsWithEngagement?: boolean;
  /** Video ads are chosen but this deployment no longer offers them (#5764 row 18). */
  videoAdsUnavailable?: boolean;
  /** A carousel is chosen but this deployment no longer offers it (campaign-service#665). */
  carouselUnavailable?: boolean;
  /** A carousel is chosen beside the lead generation objective, which builds none (campaign-service#665). */
  carouselWithLeadGen?: boolean;
  /** Present only while a carousel is chosen (campaign-service#665): why its cards cannot be sent, or `null`. They replace the variant checks. */
  carousel?: { refusal: string | null };
  /** A document is chosen but this deployment no longer offers it (campaign-service#665). */
  documentUnavailable?: boolean;
  /** Present only while a document is chosen (campaign-service#665): why it cannot be sent, or `null`. It replaces the variant checks. */
  document?: { refusal: string | null };
  /** A boost is chosen but this deployment no longer offers it (campaign-service#673). */
  boostUnavailable?: boolean;
  /** Present only while a boost is chosen (campaign-service#673): why its post cannot be sent, or `null`. It replaces the variant checks. */
  boost?: { refusal: string | null };
  /** Present only while video ads are chosen (#5764 row 18): an ad with no video for the open brief. */
  videoMissing?: boolean;
  /**
   * Present only while custom targeting is on (#5764 rows 8–11): why its clauses cannot be sent, or `null`. Custom
   * targeting replaces the profile, so profile removals then hold nothing.
   */
  customTargeting?: { refusal: string | null };
  /** Custom targeting is on but this deployment no longer offers it (#5764 rows 8–11). */
  customTargetingUnavailable?: boolean;
  /** Why the objective or conversion rules chosen cannot be sent (#5764 rows 2 and 4), or `null`; see `linkedInObjectiveCreateRefusal`. */
  objectiveRefusal?: string | null;
  /** Why the target cost entered cannot be sent (campaign-service#674), or `null`; see `linkedInTargetCostCreateRefusal`. */
  targetCostRefusal?: string | null;
  /** Why the delivery options set cannot be sent yet (campaign-service#667), or `null`; see `linkedInDeliveryOptionsCreateRefusal`. */
  deliveryOptionsRefusal?: string | null;
  /** Why permanent location only cannot be sent (campaign-service#837), or `null`; see `linkedInLocationFacetCreateRefusal`. */
  locationFacetRefusal?: string | null;
  /** Why the even creative rotation cannot be sent (campaign-service#963), or `null`; see `linkedInCreativeSelectionCreateRefusal`. */
  creativeSelectionRefusal?: string | null;
  /** Why the budget is under LinkedIn's minimum for its type and flight (#6880), or `null`; see `linkedInBudgetPlan`. */
  budgetFloorRefusal?: string | null;
}

/** What `linkedInBudgetPlan` reads (#6880): the LinkedIn budget as the Implement tab holds it, and the flight it is sent with. */
export interface LinkedInBudgetPlanInput {
  budgetUsd: number;
  /** A lifetime (total) budget rather than a daily one. */
  lifetimeBudget: boolean;
  /** A daily cap is sent beside the lifetime budget (`linkedInDailyCapField`), so campaign-service runs it on a continuous schedule. */
  dailyCapped: boolean;
  /** The flight's start and end, `YYYY-MM-DD`, as the create sends them. */
  startDate: string;
  endDate: string;
  /** Now, passed in so the rule stays a pure function. */
  nowMs: number;
}

/** The LinkedIn budget over its flight (#6880): the per-day figure, LinkedIn's minimum, and why Create is held below it. */
export interface LinkedInBudgetPlan {
  /** UTC start day through end day, inclusive, as campaign-service counts them; null for unusable dates or an ended flight. */
  flightDays: number | null;
  /** LinkedIn's minimum for this budget type and flight, in US dollars. */
  minimumUsd: number;
  /** Why the budget is under `minimumUsd`, or `null`. */
  refusal: string | null;
  /** The line under the budget, e.g. "About $10 a day over 45 days."; null without a flight, or beside a daily cap, which sets the daily spend instead. */
  perDayLine: string | null;
}

export interface LinkedInCampaignCreateRequest {
  eventName: string;
  eventSlug: string;
  dates: string;
  registrationUrl: string;
  hsToken?: string;
  budgetUsd: number;
  lifetimeBudget: boolean;
  /**
   * Optional daily spending cap, in USD, beside a LIFETIME budget (#5774): campaign-service sends it
   * as the campaign's dailyBudget next to its totalBudget (linuxfoundation/lfx-v2-campaign-service#607).
   * Omitted means no cap. Only with `lifetimeBudget: true`; at least LinkedIn's $10 daily minimum and
   * no more than `budgetUsd`.
   */
  dailyCapUsd?: number;
  startDate: string;
  endDate: string;
  geoTargets: LinkedInGeoTarget[];
  targetingProfile: LinkedInTargetingProfile;
  variants: LinkedInCreativeVariant[];
  project?: string;
  /** The legacy creator's ad account, from `linkedin.json`. Never forwarded on the campaign-service road. */
  adAccountId?: string;
  /**
   * The ad account picked in the Implement tab's account picker (#5809), sent only for a non-default pick.
   * The server forwards it to campaign-service as `adAccountId` when it is a listed grant and the caller holds
   * `global_marketing_ops`, and refuses the create otherwise, rather than creating in another account.
   */
  selectedAdAccountId?: string;
  /** Optional bidding choice (#3299) — see {@link LinkedInBiddingConfig}. Omitted means automatic. */
  bidding?: LinkedInBiddingConfig;
  /** The selected targeting profile with entries removed (#5546). Omitted when nothing was removed. */
  targetingProfileEdit?: LinkedInTargetingProfileEdit;
  /**
   * `'text'` creates a LinkedIn Text Ads campaign from `textAds` (#5764 row 19, campaign-service #586). Omitted, or
   * `'single_image'`, is the single-image create from `variants`. Text needs manual bidding and an empty `variants`.
   */
  format?: LinkedInAdFormat;
  /** The text ads of a `format: 'text'` create, 1 to 100. Only with that format. */
  textAds?: LinkedInTextAd[];
  /**
   * The cards of a `format: 'carousel'` create (campaign-service#665), 2 to 10, in order: ONE sponsored post of swipeable
   * images, sent with an empty `variants`. Only while `linkedInCarouselEnabled`.
   */
  carouselCards?: LinkedInCarouselCard[];
  /** The carousel post's intro text, at most 255 characters. Only with `format: 'carousel'`. */
  carouselIntroText?: string;
  /**
   * The PDF of a `format: 'document'` create (campaign-service#665): a creative asset stored for THIS brief, sent with an
   * empty `variants`. Only while `linkedInDocumentEnabled`. A document create is an engagement ad unless `objective` is
   * `lead_generation` (a gated document); it takes no other objective and no manual bid.
   */
  documentAssetId?: string;
  /** The document's title, at most 70 characters. Only with `format: 'document'`. */
  documentTitle?: string;
  /** The document post's intro text, at most 600 characters (LinkedIn recommends about 150). Only with `format: 'document'`. */
  documentIntroText?: string;
  /**
   * The existing organization post a `format: 'boost'` create sponsors (campaign-service#673): exactly
   * `urn:li:share:<id>` or `urn:li:ugcPost:<id>`, sent with an empty `variants`. Only while `linkedInBoostEnabled`.
   */
  boostPost?: string;
  /**
   * LinkedIn Audience Expansion (campaign-service#667): widens some targeting criteria to similar members. Omitted is
   * LinkedIn's default, off. Only while `linkedInDeliveryOptionsEnabled`.
   */
  audienceExpansionEnabled?: boolean;
  /**
   * The LinkedIn Audience Network (campaign-service#667): also serves the ads on third-party apps and sites. Omitted is
   * off. Not with `format: 'text'` or the `lead_generation` objective. Only while `linkedInDeliveryOptionsEnabled`.
   */
  offsiteDeliveryEnabled?: boolean;
  /**
   * The campaign's own LinkedIn targeting (#5764 rows 8–11, campaign-service #552). Set, it REPLACES `targetingProfile`,
   * so it is refused with `targetingProfileEdit`. Only while `linkedInTargetingEnabled`.
   */
  targeting?: LinkedInTargeting;
  /**
   * The campaign's goal (#5764 row 2, campaign-service #582). Omitted lets `bidding` decide. `'conversions'` on automatic
   * bidding needs `conversions`; `'traffic'` takes automatic bidding, or a manual CPC bid only while
   * `linkedInTrafficManualBidEnabled` (campaign-service#676). Only while `linkedInConversionsEnabled`. `'engagement'`
   * (campaign-service#836) is an image, video or carousel Engagement campaign on automatic bidding with no target cost,
   * only while `linkedInEngagementEnabled`.
   */
  objective?: LinkedInObjective | LinkedInLeadGenObjective | LinkedInEngagementObjective;
  /**
   * The facet `geoTargets` are sent under (campaign-service#837): `'profileLocations'` targets a member's permanent
   * location only. Omitted is `'locations'`, recent or permanent, which is what the tab sends by leaving it out. Only
   * while `linkedInLocationFacetEnabled`.
   */
  locationFacet?: LinkedInLocationFacet;
  /**
   * How LinkedIn rotates the campaign's creatives (campaign-service#963): `'OPTIMIZED'` shows the best performers more,
   * `'ROUND_ROBIN'` rotates them evenly. Omitted is LinkedIn's default (`'OPTIMIZED'`). Only while
   * `linkedInCreativeRotationEnabled`.
   */
  creativeSelection?: LinkedInCreativeSelection;
  /**
   * The Lead Gen Form the creatives open (campaign-service#664): its numeric id or `urn:li:adForm:<id>`, from
   * `GET /api/campaigns/linkedin/lead-forms`. Required with the `lead_generation` objective, refused without it. Only
   * while `linkedInLeadGenEnabled`, and only for a caller holding `global_marketing_ops` on the project.
   */
  leadGenForm?: string;
  /** The form's button label (`LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS`); omitted is `REGISTER`. Only with `leadGenForm`. */
  leadGenCallToAction?: LinkedInLeadGenCallToAction;
  /**
   * Conversion rule ids on the campaign's ad account to associate once it exists (#5764 row 4, campaign-service #552),
   * from `GET /api/campaigns/linkedin/conversions`. Only while `linkedInConversionsEnabled`, and only for a caller
   * holding `global_marketing_ops` on the project.
   */
  conversions?: string[];
}

/** A goal `linkedInConfig.objective` may name (`LINKEDIN_OBJECTIVES`). */
export type LinkedInObjective = (typeof LINKEDIN_OBJECTIVES)[number];

/** The `linkedInConfig.objective` of a Lead Gen Form campaign (`LINKEDIN_LEAD_GEN_OBJECTIVE`, campaign-service#664). */
export type LinkedInLeadGenObjective = typeof LINKEDIN_LEAD_GEN_OBJECTIVE;

/** The `linkedInConfig.objective` of an image, video or carousel Engagement campaign (`LINKEDIN_ENGAGEMENT_OBJECTIVE`, campaign-service#836). */
export type LinkedInEngagementObjective = typeof LINKEDIN_ENGAGEMENT_OBJECTIVE;

/** A facet `linkedInConfig.locationFacet` may name (`LINKEDIN_LOCATION_FACETS`, campaign-service#837). */
export type LinkedInLocationFacet = (typeof LINKEDIN_LOCATION_FACETS)[number];

/** A rotation `linkedInConfig.creativeSelection` may name (`LINKEDIN_CREATIVE_SELECTIONS`, campaign-service#963). */
export type LinkedInCreativeSelection = (typeof LINKEDIN_CREATIVE_SELECTIONS)[number];

/** A lead gen creative's button label (`LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS`). */
export type LinkedInLeadGenCallToAction = (typeof LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS)[number];

/**
 * Custom LinkedIn targeting in campaign-service's shape (`linkedin.Targeting`): `include` clauses are ANDed (after the
 * geo clause) and the facets inside one clause are ORed; `exclude` facets are ORed. Each facet maps to LinkedIn URNs.
 */
export interface LinkedInTargeting {
  include: Record<string, string[]>[];
  exclude?: Record<string, string[]>;
}

/**
 * A facet the Implement tab's custom targeting editor offers (#5764 rows 8–11): searched, picked from a fixed list, or
 * an ad segment on the ad account.
 */
export type LinkedInTargetingEditorFacet = LinkedInTargetingSearchFacet | LinkedInTargetingStaticFacet | LinkedInTargetingSegmentFacet;

/**
 * A create-only fixed-list facet (campaign-service#975): age ranges, genders and years of experience. Offered only while
 * `linkedInExtraTargetingFacetsEnabled`; the live targeting update never carries them.
 */
export type LinkedInTargetingExtraFacet = 'ageRanges' | 'genders' | 'yearsOfExperienceRanges';

/**
 * A facet whose values are a fixed list rather than a search: seniorities, job functions, company sizes, interface
 * languages, and the create-only extra facets.
 */
export type LinkedInTargetingStaticFacet = 'seniorities' | 'jobFunctions' | 'staffCountRanges' | 'interfaceLocales' | LinkedInTargetingExtraFacet;

/** A facet whose values are ad segments (`urn:li:adSegment:<id>`) from `GET /api/campaigns/linkedin/audiences`. */
export type LinkedInTargetingSegmentFacet = 'audienceMatchingSegments' | 'dynamicSegments';

/** Where an editor facet's values come from: the targeting search, a fixed list, or the ad account's segments. */
export type LinkedInTargetingFacetKind = 'search' | 'static' | 'segment';

/** One editor facet: its key, the label shown, and where its values come from. */
export interface LinkedInTargetingEditorFacetOption {
  key: LinkedInTargetingEditorFacet;
  label: string;
  kind: LinkedInTargetingFacetKind;
}

/** The values picked for each facet of one clause or of the exclusions, with names so a restored chip reads the same. */
export type LinkedInTargetingFacetPicks = Partial<Record<LinkedInTargetingEditorFacet, LinkedInTargetingEntity[]>>;

/**
 * Custom LinkedIn targeting as the Implement tab edits it (#5764 rows 8–11): the include clauses (ANDed; a clause's
 * values ORed) and the exclusions. `linkedInTargetingForCreate` turns it into `linkedInConfig.targeting`.
 */
export interface LinkedInTargetingDraft {
  clauses: LinkedInTargetingFacetPicks[];
  exclude: LinkedInTargetingFacetPicks;
  /**
   * Whose ad account the segment picks were made for: the foundation and ad account, as `linkedInSegmentsOwnerKey`
   * builds it (`null` once no segment is picked). Segments belong to one account, and every foundation's default
   * account differs, so a create for another owner is held (`linkedInTargetingSegmentsAccountRefusal`). Never sent.
   */
  segmentsAccountId: string | null;
}

/** Where a facet's values go: an include clause or the exclusions. */
export type LinkedInTargetingPlacement = 'include' | 'exclude';

/** The state of the editor's typeahead for one facet: the values offered, and whether it is waiting or failed (the message). */
export interface LinkedInTargetingSearchState {
  facet: LinkedInTargetingSearchFacet | null;
  entities: LinkedInTargetingEntity[];
  pending: boolean;
  failure: string | null;
}

/**
 * The custom targeting editor's read of the ad account's segments (#5764 rows 8–11): loading, loaded, refused to a
 * caller without `global_marketing_ops` (`restricted`), or failed (`unavailable`), with the message to show.
 */
export interface LinkedInAudiencesState {
  status: 'loading' | 'loaded' | 'restricted' | 'unavailable';
  audiences: LinkedInAudienceSegment[];
  failure: string | null;
}

/** One ad segment the editor's segment select offers: its URN and name, and the label with its size and status. */
export interface LinkedInTargetingSegmentChoice extends LinkedInTargetingEntity {
  label: string;
}

/** A `linkedInConfig` the create route refuses for its keys (#5764): the field to name, and why. Never echoes a caller key. */
export interface LinkedInConfigKeyRefusal {
  field: string;
  message: string;
}

/** The Implement tab's LinkedIn delivery options as set (linuxfoundation/lfx-v2-campaign-service#667), carried in the draft. */
export interface LinkedInDeliveryOptionsDraft {
  /** Audience Expansion on: sent as `audienceExpansionEnabled: true`. Off sends nothing (LinkedIn's default). */
  audienceExpansion: boolean;
  /**
   * The LinkedIn Audience Network on: sent as `offsiteDeliveryEnabled: true`, but only while offered (not with Text Ads
   * or lead generation). Off sends nothing (campaign-service sends it off).
   */
  audienceNetwork: boolean;
}

/**
 * The Implement tab's LinkedIn objective and conversion rules as edited (#5764 rows 2 and 4), and the automatic-bidding
 * target cost beside them (linuxfoundation/lfx-v2-campaign-service#674), carried in the draft.
 */
export interface LinkedInObjectiveDraft {
  /** The objective chosen, or `null`: none is sent, so the bidding decides, as every create did before. */
  objective: LinkedInObjective | LinkedInLeadGenObjective | LinkedInEngagementObjective | null;
  /** The conversion rule ids picked, sent only with the `conversions` objective. */
  conversions: string[];
  /**
   * Who the rules were picked for (`linkedInSegmentsOwnerKey`: the foundation and ad account), or `null` with none
   * picked. Rules belong to one ad account, so a create for another owner is held. Never sent.
   */
  conversionsOwner: string | null;
  /**
   * The target cost as typed (USD), raw so a half-typed value survives a remount; absent or blank means no target. Sent
   * as `bidding.targetAmount` only while `linkedInTargetCostOffered`; see `linkedInBiddingWithTargetCost`.
   */
  targetCost?: string;
  /** The Lead Gen Form picked (its numeric id), sent only with the `lead_generation` objective (campaign-service#664). */
  leadGenForm?: string;
  /**
   * Who the form was picked for (`linkedInSegmentsOwnerKey`), as `conversionsOwner` is for rules: a form belongs to one ad
   * account, so a create for another owner is held. Never sent.
   */
  leadGenFormOwner?: string;
  /** The form's button label; absent is `LINKEDIN_LEAD_GEN_DEFAULT_CALL_TO_ACTION` (Register). */
  leadGenCallToAction?: LinkedInLeadGenCallToAction;
}

/**
 * The lead form picker's read of the ad account's Lead Gen Forms (campaign-service#664): loading, loaded, refused to a
 * caller without `global_marketing_ops` (`restricted`), or failed (`unavailable`), with the message to show.
 */
export interface LinkedInLeadFormsState {
  status: 'loading' | 'loaded' | 'restricted' | 'unavailable';
  forms: LinkedInLeadForm[];
  failure: string | null;
}

/** What `linkedInTargetCostOffered` reads: whether the Implement tab offers a LinkedIn target cost now. */
export interface LinkedInTargetCostOfferInput {
  /** `CampaignListResult.linkedInTargetCostEnabled`, `null` until read. */
  enabled: boolean | null;
  /** The Bidding control is offered, so the create sends `bidding` at all. */
  biddingAvailable: boolean;
  /** LinkedIn's Bidding choice, or `undefined` while untouched (automatic). */
  strategy: CampaignBiddingStrategy | undefined;
}

/**
 * The objective picker's read of the ad account's conversion rules (#5764 row 4): loading, loaded, refused to a caller
 * without `global_marketing_ops` (`restricted`), or failed (`unavailable`), with the message to show.
 */
export interface LinkedInConversionsState {
  status: 'loading' | 'loaded' | 'restricted' | 'unavailable';
  conversions: LinkedInConversionRule[];
  failure: string | null;
}

/** A conversion rule read with the project and account it was made for (#6881), so a read for another account is dropped. */
export interface LinkedInConversionsRead {
  projectSlug: string;
  /** The ad account named, or `null` for the default. */
  accountId: string | null;
  state: LinkedInConversionsState;
}

/** What decides an events brief's LinkedIn objective (#6881, `linkedInEventDefaultObjective`). */
export interface LinkedInEventObjectiveInput {
  /** The brief's `programType`: only an explicit `'events'` counts, so courses and unknown briefs keep today's default. */
  programType: unknown;
  /** `linkedInConversionsEnabled`: `null` while the capability is unread. */
  conversionsEnabled: boolean | null;
  /** The ad account's conversion rule read (the objective picker's), or `null` before it reports. */
  rules: LinkedInConversionsState | null;
}

/** What seeding the objective draft from the events default gives: `settled` false while it still waits on a read. */
export interface LinkedInEventObjectiveSeed {
  settled: boolean;
  draft: LinkedInObjectiveDraft;
}

/** What `linkedInEventObjectiveCreateRefusal` reads (#6881): the events input, the seed's state and the objective as chosen. */
export interface LinkedInEventObjectiveHoldInput extends LinkedInEventObjectiveInput {
  /** The events seed still waits on a read for the current project and ad account. */
  seedPending: boolean;
  /** The objective as chosen, or `null` while it is untouched (a seed's own choice, not yet edited, counts as untouched). */
  objective: LinkedInObjectiveDraft['objective'];
  /** A document ad is chosen: it is never seeded, so nothing waits on the read. */
  documentChosen: boolean;
  /** Where the create-capability read stands (`createCapabilityRead`), for a `null` `conversionsEnabled`. */
  capabilityRead: CampaignCapabilityReadState;
}

/** What the clicks note reads beside the events default: the objective as chosen and whether LinkedIn bids manually. */
export interface LinkedInEventClicksNoteInput extends LinkedInEventObjectiveInput {
  objective: LinkedInObjectiveDraft['objective'];
  manualBid: boolean;
  /** A document ad is chosen: an engagement ad by default, so the note does not apply. */
  documentChosen: boolean;
}

/** What decides an events brief's Meta objective (#6976, `metaEventDefaultObjective`). */
export interface MetaEventObjectiveInput {
  /** The brief's `programType`: only an explicit `'events'` counts, so courses and unknown briefs keep today's default. */
  programType: unknown;
  /** `metaAdOptionsEnabled.conversionEvent` (`metaConversionEventEnabled`): `null` or absent while unanswered. */
  conversionEventEnabled: boolean | null | undefined;
  /** The Meta Pixel ID as typed. */
  pixelId: string;
}

/** What decides whether the Meta Pixel ID box is offered under `traffic` (#6976, `metaEventPixelOffered`). */
export interface MetaEventPixelOfferInput extends Omit<MetaEventObjectiveInput, 'pixelId'> {
  /** The events seed still decides the objective: the operator has not chosen one. */
  seedPending: boolean;
  objective: MetaObjective;
}

/** The X section's optimization goal (#7021): website clicks (no `goal` sent) or website conversions. */
export type TwitterGoal = 'clicks' | 'conversions';

/**
 * Whether this deployment can send X website conversions (#7021, `twitterWebsiteConversionsDeployment`): `off` while X
 * create or `LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_WEBSITE_CONVERSIONS` is off, `no-tag` while
 * `CAMPAIGN_TWITTER_WEB_EVENT_TAG` holds no valid tag, `on` otherwise.
 */
export type TwitterWebsiteConversionsDeployment = 'on' | 'off' | 'no-tag';

/**
 * Whether THIS caller can send X website conversions (#7021): the deployment's answer, narrowed on `on` by
 * `global_marketing_ops` on the project (`restricted` on a denial, `unverified` when the check failed).
 */
export type TwitterWebsiteConversionsState = TwitterWebsiteConversionsDeployment | 'restricted' | 'unverified';

/** What decides an events brief's X goal (#7021, `twitterEventGoalSeed`, `twitterEventClicksNote`). */
export interface TwitterEventGoalInput {
  programType: unknown;
  /** `CampaignListResult.twitterWebsiteConversions`: `null` while unanswered. */
  conversions: TwitterWebsiteConversionsState | null;
  /** The events seed still decides the goal: the operator has not picked one. */
  seedPending: boolean;
}

/** What the X clicks note reads (#7021, `twitterEventClicksNote`): the seed's input and the goal now. */
export interface TwitterEventClicksNoteInput extends TwitterEventGoalInput {
  goal: TwitterGoal;
}

/** What the Meta clicks note reads beside the events default: whether the seed still decides, and the objective now. */
export interface MetaEventClicksNoteInput extends MetaEventObjectiveInput {
  /** The events seed still decides the objective: the operator has not chosen one. */
  seedPending: boolean;
  objective: MetaObjective;
}

/** What `linkedInObjectiveCreateRefusal` reads (#5764 rows 2 and 4): the draft, the capability, the create's owner and bidding. */
export interface LinkedInObjectiveCreateInput {
  draft: LinkedInObjectiveDraft;
  /** `linkedInConversionsEnabled` is an explicit yes. */
  available: boolean;
  /** The owner the create uses now (`linkedInSegmentsOwnerKey`). */
  owner: string;
  /** The `bidding` the create sends, if any. */
  bidding?: CampaignBiddingConfig;
  /** `linkedInLeadGenEnabled` is an explicit yes (campaign-service#664). */
  leadGenAvailable?: boolean;
  /** The `format` the create sends, if any: a lead gen create cannot be Text Ads. */
  format?: string;
  /** `linkedInTrafficManualBidEnabled` is an explicit yes (campaign-service#676): traffic may take a manual bid. */
  trafficManualBidAvailable?: boolean;
  /** `linkedInEngagementEnabled` is an explicit yes (campaign-service#836). */
  engagementAvailable?: boolean;
}

/** Which of a LinkedIn variant's optional fields this deployment sends (#5764 rows 16–17). */
export interface LinkedInVariantFieldsEnabled {
  /** The ad name and description (`linkedInVariantCopyEnabled`). */
  copy: boolean;
  /** The call to action (`linkedInCallToActionEnabled`). */
  callToAction: boolean;
}

/**
 * One card of a LinkedIn carousel (campaign-service#665). campaign-service tags each card's link with the create's UTM
 * parameters and `utm_content=card-<k>`, so the card carries none of its own.
 */
export interface LinkedInCarouselCard {
  /** A stored PNG or JPEG of THIS brief, exactly square, at most 10 MB and 4320x4320. */
  imageAssetId: string;
  /** At most 45 characters after the creative normalization; refused, never cut. */
  headline: string;
  /** An absolute http(s) link; omitted is the brief's registration URL. */
  destinationUrl?: string;
}

/** A LinkedIn ad format (#5764 row 19): one of `LINKEDIN_AD_FORMATS`. */
export type LinkedInAdFormat = (typeof LINKEDIN_AD_FORMATS)[number];

/**
 * The LinkedIn ad format the Implement tab offers: a request format, or `video` (#5764 row 18). A video campaign is not
 * a request `format`: it is the single-image request with a `videoAssetId` on every variant, which campaign-service
 * creates as SINGLE_VIDEO.
 */
export type LinkedInAdFormatChoice = (typeof LINKEDIN_AD_FORMAT_CHOICES)[number];

export interface LinkedInCampaignCreateResult {
  platform: 'linkedin-ads';
  campaignGroupName: string;
  campaignGroupId: string;
  campaignName: string;
  campaignId: string;
  creativeCount: number;
  linkedInUrl: string;
  steps: string[];
}

// ---------------------------------------------------------------------------
// Reddit Ads — Campaign Creation
// ---------------------------------------------------------------------------

export interface RedditAdVariant {
  headline: string;
  body?: string;
}

/**
 * Which headlines a Reddit create reads (#6108 row 6, `redditAdVariantsCheck`): `every` when each variant becomes its own
 * ad, `first` on the one-ad create that authors its post (variant 1 heads the post), `none` when an existing post is
 * promoted or the editor is not offered.
 */
export type RedditAdVariantsCheck = 'every' | 'first' | 'none';

/** One variant as the Reddit variants editor shows it (#6108 row 6, `redditAdVariantViews`). */
export interface RedditAdVariantView {
  headline: string;
  /** The trimmed headline's length in code points, as Reddit counts it. */
  length: number;
  /** How to fix the headline, or `''`: only for a headline the create reads (`RedditAdVariantsCheck`). */
  error: string;
}

/**
 * The Reddit video post as the Implement tab edits it (#6108 row 8): a stored MP4 and a stored PNG or JPEG thumbnail
 * picked from the brief's library, `''` for none, each with the brief it was picked for.
 */
export interface RedditVideoPostDraft {
  videoAssetId: string;
  videoBriefId: string;
  thumbnailAssetId: string;
  thumbnailBriefId: string;
}

/** One stored asset a Reddit video post picker offers (#6108 row 8): its id, `''` for the "none" option, and its label. */
export interface RedditVideoPostOption {
  value: string;
  label: string;
}

/** The Reddit video post editor's state (#6108 row 8, `redditVideoPostView`): both pickers, and what is wrong with each pick (`''` for nothing). */
export interface RedditVideoPostView {
  videoOptions: RedditVideoPostOption[];
  thumbnailOptions: RedditVideoPostOption[];
  videoProblem: string;
  thumbnailProblem: string;
  /** Why the pickers offer nothing yet (the brief unsaved, the library loading or empty), `''` otherwise. */
  libraryNote: string;
}

/**
 * One card of a Reddit carousel as the Implement tab edits it (#7481): a stored PNG or JPEG picked from the brief's
 * library (`''` for none) with the brief it was picked for, the card's headline and where it links.
 */
export interface RedditCarouselCardDraft {
  key: string;
  imageAssetId: string;
  imageAssetBriefId: string;
  headline: string;
  destinationUrl: string;
}

/** One card as `redditConfig.carouselCards` carries it (campaign-service #661). */
export interface RedditCarouselCard {
  imageAssetId: string;
  headline: string;
  destinationUrl: string;
}

/** One card as the carousel editor shows it (#7481): its 1-based position, the stored images it may pick, and what is wrong with its pick (`''` for nothing). */
export interface RedditCarouselCardView extends RedditCarouselCardDraft {
  position: number;
  imageOptions: RedditVideoPostOption[];
  imageProblem: string;
  /** The image picker's error: {@link imageProblem}, or that no image is picked yet; bound so the picker is marked invalid. */
  imageError: string;
  /** Why the headline cannot be sent, or `''`; bound to the field so it is marked invalid. */
  headlineError: string;
  /** Why the link cannot be sent, or `''`; bound to the field so it is marked invalid. */
  destinationUrlError: string;
}

export interface RedditBriefCopy {
  variants: RedditAdVariant[];
  recommendedSubreddits: string[];
  /** Read from stored briefs only; never seeds the interest list (#6977, `redditBriefInterestSeed`), and new briefs carry none. */
  recommendedInterests: string[];
  recommendedKeywords: string[];
  recommendedGeos: string[];
}

/**
 * What the Reddit section may ask for when creating a campaign.
 *
 * Reaches lfx-v2-campaign-service's Reddit wire struct (`internal/dispatch/reddit.go`) by JSON tag
 * alone: the controller forwards `redditConfig` verbatim, so a field named to match a tag there
 * needs no server-layer mapping here. Every field below is spelled to match one.
 *
 * BOTH creators honour `objective`, `postUrl`, `imageUrl` and `callToAction`. The LEGACY
 * vendor-direct creator (`server/services/reddit-ads.service.ts`) is what serves a create while the
 * three-flag create cutover is dark — the deployment state `canCreateDemandGen`
 * (`campaign-service.service.ts`) documents as the most likely one in effect — and #3432 extended it
 * to author the promoted post from `imageUrl` the way campaign-service does, so the creative fields
 * no longer depend on which arm serves. `redditCreativeEnabled` reports that, and reports it as a
 * capability rather than a literal because nothing in a create request tells the client which arm
 * will serve.
 *
 * `videoGoal` joined that list in #3449 — both creators now read it, and both refuse a
 * `video_views` create without it rather than sending Reddit an optimization goal it does not have.
 * `conversionPixelId` is still campaign-service only: the legacy creator does not read it, so the
 * control is offered and the field accepted only while campaign-service serves the create (#3484).
 */
export interface RedditCampaignCreateRequest {
  eventName: string;
  eventSlug: string;
  registrationUrl: string;
  hsToken?: string;
  budgetUsd: number;
  startDate: string;
  endDate: string;
  geoTargets: string[];
  subreddits: string[];
  interests: string[];
  keywords: string[];
  /**
   * The ad copy. Only `headline` reaches Reddit; campaign-service never reads `body`. One ad is made from `variants[0]`,
   * unless campaign-service's `REDDIT_AD_PER_VARIANT_ENABLED` is on: then a create that authors its post (`imageUrl` or
   * `imageAssetId`, no `postUrl`) with 2 to 5 variants makes one promoted post and one ad per variant (#6108 row 6). With
   * `CampaignListResult.redditAdPerVariantEnabled`, the create route refuses such a create with more than 5 variants or a
   * blank or over-300-character headline (`redditAdPerVariantRefusal`).
   */
  variants: RedditAdVariant[];
  project?: string;
  objective?: RedditObjective;
  /** An existing Reddit post to promote. Set it and BOTH creators ignore `imageUrl`/`callToAction`. */
  postUrl?: string;
  /**
   * Image for a post the creator authors itself. The author-a-post path: without either this or
   * `postUrl` the campaign is created with no ad and cannot serve.
   *
   * Must be a public absolute http(s) URL with no embedded credentials — Reddit ingests and
   * re-hosts it at post-create time, so there is no upload step and a URL it cannot fetch fails the
   * create. Both arms refuse a bad one before anything upstream is created.
   */
  imageUrl?: string;
  /**
   * The alternative to `imageUrl`: the id of an image uploaded to THIS brief through
   * `POST /api/campaigns/brief/creative-assets`. campaign-service serves it to Reddit at a
   * short-lived signed URL (LFXV2-2665). Exactly one of `imageUrl` / `imageAssetId`, and never with
   * `postUrl` — upstream refuses any such combination with a 400.
   *
   * campaign-service only: the legacy creator does not read it, and campaign-service refuses it
   * unless its URL signing is configured. Hence `CampaignListResult.redditAssetUploadEnabled`, and
   * the create route refuses this field while that capability is off rather than dropping it.
   */
  imageAssetId?: string;
  /**
   * A video post instead (#6108 row 8): the id of an MP4 uploaded to THIS brief through
   * `POST /api/campaigns/brief/creative-assets`, served to Reddit at a short-lived signed URL like `imageAssetId`. Needs
   * `thumbnailAssetId`, and is never sent with `postUrl`, `imageUrl` or `imageAssetId`, nor with 2 or more `variants`
   * while one ad per variant is on: a video post is one post and one ad.
   *
   * campaign-service only, while its `REDDIT_VIDEO_ENABLED` is on and its URL signing configured. Hence
   * `CampaignListResult.redditVideoEnabled`; the create route refuses this field while that is off, never dropping it
   * (`redditVideoRefusal`).
   */
  videoAssetId?: string;
  /**
   * The video post's thumbnail (#6108 row 8): the id of a PNG or JPEG uploaded to THIS brief, never the video's own id.
   * Reddit requires one for a video post, and campaign-service cannot cut a frame, so it is never derived. Only with
   * `videoAssetId`.
   */
  thumbnailAssetId?: string;
  /**
   * A carousel post instead (#7481, campaign-service #661): 2 to 6 cards, each a PNG or JPEG uploaded to THIS brief, a
   * headline of at most 180 characters and an absolute http or https destination URL. Never with `postUrl`, `imageUrl`,
   * `imageAssetId` or a video, nor with 2 or more `variants` while one ad per variant is on: a carousel is one post and
   * one ad. campaign-service only, while its `REDDIT_CAROUSEL_ENABLED` is on and its URL signing configured, hence
   * `CampaignListResult.redditCarouselEnabled`; the create route refuses this field while that is off
   * (`redditCarouselRefusal`).
   */
  carouselCards?: RedditCarouselCard[];
  /**
   * Button label on an authored post, matched case-insensitively against `REDDIT_CALL_TO_ACTIONS`.
   * Empty resolves on either arm to `DEFAULT_REDDIT_CALL_TO_ACTION`.
   */
  callToAction?: RedditCallToAction;
  /**
   * Overrides the ad account's own conversion pixel for this campaign.
   *
   * Upstream prefers this campaign-level value and falls back to the connection's pixel, refusing
   * the create when neither supplies one — for EVERY objective, not just conversions. So it is an
   * optional override, normally left blank, and it matters when the connection carries no pixel
   * or the campaign needs a different one.
   *
   * The implementation tab collects it only while `CampaignListResult.redditConversionPixelEnabled`
   * says campaign-service serves the create, and omits the key when blank: upstream reads empty as
   * "use the connection's pixel", the same thing an absent key means (#3484). The create route
   * refuses the field on the legacy arm rather than dropping it.
   */
  conversionPixelId?: string;
  /**
   * Required by BOTH creators for, and only for, the `video_views` objective — Reddit has no bare
   * `VIDEO_VIEWS` goal, so a video-view campaign has to name a concrete duration goal and neither
   * arm can invent one. Read it through `resolveRedditOptimizationGoal` (#3449).
   *
   * The implementation tab collects it with a goal picker shown only for `video_views`, sends it
   * only with that objective, and blocks the create until one is chosen.
   */
  videoGoal?: RedditVideoGoal;
  /**
   * The pixel event a `conversions` campaign optimizes toward (#6108 row 2, campaign-service #549), one of
   * `REDDIT_CONVERSION_EVENTS`; absent is PURCHASE. Only while `CampaignListResult.redditConversionEventEnabled`, and
   * only with the conversions objective: the create route refuses it otherwise, never dropping it.
   */
  conversionEvent?: RedditConversionEvent;
  /**
   * Reddit custom audiences to target and to exclude (#6108 row 1, campaign-service #549), ids from
   * `GET /api/campaigns/reddit/custom-audiences`. Only while `CampaignListResult.redditCustomAudiencesEnabled`: the
   * create route refuses them otherwise, never dropping them, and holds them to campaign-service's rules
   * (`redditCustomAudiencesRefusal`).
   */
  customAudienceIds?: string[];
  excludedCustomAudienceIds?: string[];
  /**
   * Communities and countries the ad group excludes (#6108 row 3, campaign-service #549): subreddit names (an `r/` prefix
   * is allowed) and ISO 3166-1 alpha-2 codes. Neither may also be targeted. Only while
   * `CampaignListResult.redditTargetingExclusionsEnabled`: the create route refuses them otherwise, never dropping them.
   */
  excludedSubreddits?: string[];
  excludedGeoTargets?: string[];
  /**
   * Regions, cities and DMAs the ad group targets beside its countries (#6108 row 7, campaign-service #549): Reddit
   * geolocation ids such as `US-CA` (region), `CA:6167865` (city) and `662` (DMA). None may lie inside a country
   * `geoTargets` targets or `excludedGeoTargets` excludes. Only while `CampaignListResult.redditSubCountryGeoEnabled`: the
   * create route refuses it otherwise, never dropping it.
   */
  subCountryGeoTargets?: string[];
  /**
   * Regions, cities and DMAs to exclude inside a country the create targets as a whole (D12, campaign-service #865): the
   * same id shapes as `subCountryGeoTargets`, at most 50, none also in `subCountryGeoTargets` or inside a country
   * `excludedGeoTargets` excludes. Only while `CampaignListResult.redditExcludedSubCountryGeoEnabled`
   * (`redditExcludedSubCountryGeoRefusal`).
   */
  excludedSubCountryGeoTargets?: string[];
  /**
   * Where the ads run, on which devices, and whether Reddit may widen the audience (#6108 row 5, campaign-service #549).
   * An omitted or empty list means every placement (`FEED` and `COMMENTS_PAGE`) or every device; `ALL` is not a device
   * value, omit the list for it. `expandTargeting` omitted means `true`. Only while
   * `CampaignListResult.redditPlacementsEnabled`: the create route refuses all three otherwise, never dropping them
   * (`redditPlacementsRefusal`).
   */
  placements?: RedditPlacement[];
  platforms?: RedditDevicePlatform[];
  expandTargeting?: boolean;
  /**
   * Whether `budgetUsd` is spent over the flight (`lifetime`, the default when omitted) or per day (`daily`) (#6108 row 5,
   * campaign-service #549). Only while `CampaignListResult.redditBudgetTypeEnabled`: the create route refuses it otherwise,
   * `lifetime` included, never dropping it (`redditBudgetTypeRefusal`).
   */
  budgetType?: RedditBudgetType;
  /**
   * Whether people may comment on the post the service authors for the ad (#7477, campaign-service #853); omitted is off.
   * Never beside `postUrl`. Only while `CampaignListResult.redditAllowCommentsEnabled`: the create route refuses it
   * otherwise, `false` included (`redditPostOptionsRefusal`).
   */
  allowComments?: boolean;
  /**
   * The URL Reddit shows in place of the destination on the authored post (#7477, campaign-service #859): absolute http(s),
   * no credentials, on the registration URL's domain. Never beside `postUrl`. Only while
   * `CampaignListResult.redditDisplayUrlEnabled` (`redditPostOptionsRefusal`).
   */
  displayUrl?: string;
  /**
   * The conversions objective's attribution window (#7477, campaign-service #855); omitted is
   * `SEVEN_DAY_CLICKS_ONE_DAY_VIEW`, and Reddit does not let it change after publish. Only while
   * `CampaignListResult.redditAttributionWindowEnabled` (`redditPostOptionsRefusal`).
   */
  attributionWindow?: RedditAttributionWindow;
  /**
   * The traffic objective's optimization goal (#7560, campaign-service #942), sent as the campaign's and the ad group's
   * `optimization_goal`; omitted is `CLICKS`, the only value. Traffic only. The Implement tab never sends it, and the create
   * route refuses it while `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TRAFFIC_GOAL` is off (`redditPostOptionsRefusal`).
   */
  trafficGoal?: RedditTrafficGoal;
  /**
   * Third-party click and impression trackers sent on every ad the create makes (D14, campaign-service #861): at most 10,
   * each an absolute https URL with no credentials, at most 2048 characters. Reddit must accept each URL's domain, which
   * campaign-service checks before it creates anything. Only while `CampaignListResult.redditEventTrackersEnabled`
   * (`redditEventTrackersRefusal`).
   */
  eventTrackers?: RedditEventTracker[];
  /**
   * Negative keywords (cs#901): 1 to 60, each `matchType` `Broad`, sent as the excluded keywords of the keyword ad group.
   * Only on a create with `keywords` and no `subreddits`, none also a keyword. Only while
   * `CampaignListResult.redditNegativeKeywordsAtCreateEnabled` (`redditNegativeKeywordsRefusal`).
   */
  negativeKeywords?: RedditNegativeKeyword[];
  /**
   * Per-ad-group budgets (cs#902), turning campaign budget optimization off: `{communities, keywords}` on a create with
   * both subreddits and keywords, else `{adGroup}`, totalling `budgetUsd`. Never with `attributionWindow`, `schedule` or a
   * target cost or cost cap. Only while `CampaignListResult.redditAdGroupBudgetsEnabled` (`redditAdGroupBudgetsRefusal`).
   */
  adGroupBudgets?: RedditAdGroupBudgets;
  /** The campaign's spend cap in the ad account's currency (cs#902). Only while `CampaignListResult.redditSpendCapEnabled`. */
  spendCap?: number;
  /**
   * Gender, language and dayparting targeting (#6108 row 9, campaign-service #549). `gender` omitted is every gender;
   * `languages` omitted or empty is every language; `schedule` omitted or empty is any time, and otherwise replaces every
   * ad group's schedule (at most `REDDIT_MAX_SCHEDULE_WINDOWS` windows, in the campaign's time zone). Only while
   * `CampaignListResult.redditDemographicsEnabled`: the create route refuses all three otherwise, never dropping them
   * (`redditDemographicsRefusal`).
   */
  gender?: RedditGender;
  languages?: RedditLanguage[];
  schedule?: RedditScheduleWindow[];
  /** Optional bidding choice (#3299, D11) — see {@link RedditBiddingConfig}. Omitted means automatic. */
  bidding?: RedditBiddingConfig;
}

export interface RedditCampaignCreateResult {
  platform: 'reddit-ads';
  campaignName: string;
  campaignId: string;
  adGroupName: string;
  adGroupId: string;
  adCount: number;
  adId?: string;
  redditUrl: string;
  steps: string[];
}

// ---------------------------------------------------------------------------
// Meta Ads — Campaign Creation
// ---------------------------------------------------------------------------

/** A Meta creative format (`metaConfig.format`, #6331): one ad per variant (or one mixed from them all with `dynamicCreative`), or one carousel ad whose cards are the variants. A `boostPost` or `boostInstagramMedia` create sends campaign-service `boost` instead. */
export type MetaAdFormat = (typeof META_AD_FORMATS)[number];

/**
 * One Meta ad, or one card of a carousel (`format: 'carousel'`, #6331; campaign-service#550 gap 10). As a card, it shows
 * its own image, or plays a stored video where `metaCarouselVideoEnabled` is a yes (#8101), with its `headline` (the
 * card's name), `description` and UTM-tagged link. A carousel has ONE message, variant 1's `primaryText`: every later card leaves `primaryText` empty or repeats it verbatim.
 */
export interface MetaAdVariant {
  primaryText: string;
  headline: string;
  description?: string;
  /**
   * The ad's image, as ONE of a public https URL Meta fetches or a creative asset uploaded to the
   * brief (campaign-service resolves the asset's bytes and uploads them to the ad account's image
   * library at dispatch). Never both: campaign-service refuses a variant carrying the two. Absent
   * is a link ad with no image of its own. The Implement tab sets the
   * shared image on every variant without a video or an image of its own (#8097).
   */
  imageUrl?: string;
  imageAssetId?: string;
  /**
   * A video ad (#6332; campaign-service#550 gap 9): the UUID of a `video/mp4` creative asset uploaded to the brief, which
   * campaign-service uploads to the ad account and waits for Meta to process during the create. A video variant carries
   * no `imageUrl`, and an `imageAssetId` only as its thumbnail where `metaVideoThumbnailEnabled` is a yes (#8099; else Meta
   * uses one of the video's own thumbnails), rides on a create with a
   * `leadFormId` only when `metaLeadFormMediaEnabled` is a yes (#8102), and is a carousel card only when `CampaignListResult.metaCarouselVideoEnabled` is a yes (#8101). Sent ONLY when `CampaignListResult.metaVideoEnabled` is a yes; the create
   * route refuses it with a 400 otherwise.
   */
  videoAssetId?: string;
  /**
   * The page a carousel card opens in place of the registration page (#8100; campaign-service#1032): an absolute https URL
   * without credentials, which campaign-service tags with the same UTM parameters. Only on a carousel's variant, and ONLY
   * when `CampaignListResult.metaCarouselCardLinksEnabled` is a yes; the create route refuses it with a 400 otherwise.
   */
  linkUrl?: string;
}

/**
 * One Meta variant's video as the Implement tab holds it (#6332): a stored MP4 picked or uploaded for ONE brief, `''` for
 * none. Only a video stored for the open brief is ever sent, as that variant's `videoAssetId`.
 */
export interface MetaVariantVideoDraft {
  assetId: string;
  /** The uploaded file's name, `''` when picked from the library (campaign-service records none for a video). */
  assetName: string;
  assetBriefId: string;
}

/** One Meta variant's own image (#8097): a stored image of a brief, `''` ids for the image every ad shares. */
export interface MetaVariantImageDraft {
  assetId: string;
  assetBriefId: string;
}

/** What a variant's own image is sent under (#8097): stored images offered, the open brief, and whether a video ad takes one as its thumbnail (#8099). */
export interface MetaVariantImageContext {
  available: boolean;
  briefId: string;
  thumbnails?: boolean;
}

/** One Meta variant's image control as the Implement tab shows it (#8097). */
export interface MetaVariantImageView {
  assetId: string;
  options: LinkedInCarouselImageOption[];
  /** Why the picked image cannot be sent, `''` for none. */
  problem: string;
}

/** The one Meta video upload still in flight (#6332): the variant it is for, the file's name and the brief it is stored for. */
export interface MetaVideoUploadPending {
  variant: number;
  name: string;
  briefId: string;
}

/** One Meta variant's video control as the Implement tab shows it (#6332). */
export interface MetaVariantVideoView {
  /** The picker's value: the video stored for the open brief, `''` for none. */
  assetId: string;
  options: LinkedInCarouselImageOption[];
  /** Why the chosen video cannot be sent, `''` for none. */
  problem: string;
  uploading: boolean;
  /** The upload's status line, `''` for none. */
  status: string;
  /** Why this variant's last upload failed, `''` for none. */
  error: string;
}

/** A video stored on the Implement tab (#6332), and the tab's library revision once it was stored (see `metaVideosNewerThanRead`). */
export interface MetaVideoStoredAt {
  id: string;
  revision: number;
}

/** The one Meta video upload as the Implement tab tracks it (#6332). */
export interface MetaVideoUploadState {
  status: CreativeAssetUploadStatus;
  variant: number;
  name: string;
  error: string;
}

/** One Meta carousel card as the Implement tab edits it (#6331). `key` is the tab's own and is never sent. */
export interface MetaCarouselCardDraft {
  key: string;
  /** A stored image picked from the brief's library, `''` for none, and the brief it was picked for. */
  imageAssetId: string;
  imageAssetBriefId: string;
  /** A pasted public image URL, `''` for none; a picked stored image wins over it. */
  imageUrl: string;
  /** The card's name on Meta. */
  headline: string;
  /** Optional; `''` sends none. */
  description: string;
  /** The page this card opens, `''` for the registration page (#8100). */
  linkUrl: string;
  /** A stored video the card plays in place of its image (#8101), `''` for none, and the brief it was picked for. */
  videoAssetId: string;
  videoAssetBriefId: string;
}

/** What a Meta carousel may carry beyond image cards with the registration link: each is its own capability, off unless it is a yes. */
export interface MetaCarouselOptions {
  /** Whether a card may open a page of its own (`canSetMetaCarouselCardLinks()`, #8100). */
  cardLinks?: boolean;
  /** Whether a card may play a stored video (`canSetMetaCarouselVideo()`, #8101). */
  videoCards?: boolean;
  /** Whether a lead form campaign may run a carousel of image cards (`canSetMetaLeadFormMedia()`, #8102). */
  leadForm?: boolean;
}

/** What a Meta video ad may carry beyond the video: each is its own capability, off unless it is a yes. */
export interface MetaVideoOptions {
  /** Whether it may carry a stored image as its thumbnail (`canSetMetaVideoThumbnail()`, #8099). */
  thumbnails?: boolean;
  /** Whether a lead form campaign may run it (`canSetMetaLeadFormMedia()`, #8102). */
  leadForm?: boolean;
}

/** One Meta carousel card as the editor shows it: its 1-based position, why its picked image cannot be used, and its picker. */
export interface MetaCarouselCardView extends MetaCarouselCardDraft {
  position: number;
  imageProblem: string;
  /** Why its link cannot be sent, or `''` (#8100). */
  linkProblem: string;
  /** A warning that does not hold Create, or `''`: the picked image was stored as a logo (#6879). */
  imageWarning: string;
  imageOptions: LinkedInCarouselImageOption[];
  /** Why its video cannot be sent, or `''`, and its video picker (#8101). */
  videoProblem: string;
  videoOptions: LinkedInCarouselImageOption[];
  /** Why a video card's image URL is in the way, or `''` (#8101): it takes none, and the URL is not dropped without a word. */
  imageUrlProblem: string;
}

/** What the Meta carousel request reads: the capabilities and the brief its stored images must belong to. */
export interface MetaCarouselImageContext {
  uploadAvailable: boolean;
  creativeAvailable: boolean;
  briefId: string;
  options?: MetaCarouselOptions;
  /** Whether a video card may carry a stored image as its thumbnail (#8099). */
  thumbnails?: boolean;
  /** The videos stored after the library read (`metaVideosNewerThanRead`), which that read cannot say are gone (#8101). */
  fresh?: readonly string[];
}

export interface MetaBriefCopy {
  variants: MetaAdVariant[];
  recommendedGeos: string[];
}

/** The Instagram account and DSA text as the operator typed it. */
export interface MetaInstagramDsaInput {
  instagramUserId: string;
  dsaBeneficiary: string;
  dsaPayor: string;
}

/** The Instagram and EU DSA state `metaInstagramDsaBlock` (`campaign-meta-form.utils.ts`) reads, as plain values. */
export interface MetaInstagramDsaBlockInput {
  draft: MetaInstagramDsaInput;
  /** Whether an Instagram placement is on: the Instagram id is sent only then, so only then can it be dropped. */
  usesInstagram: boolean;
  /** `CampaignListResult.metaInstagramDsaEnabled`: `null` while unanswered. */
  enabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** The Meta copy a brief seeds the form with: its variants and its eligible recommended geos. */
export interface MetaBriefSeed {
  variants: MetaAdVariant[];
  geoTargets: string[];
}

/** The Meta state `metaCreateRefusal` (`campaign-meta-form.utils.ts`) reads. Each `string | null` is a section's message, `null` when clear. */
export interface MetaCreateRefusalInput {
  variants: readonly Pick<MetaAdVariant, 'primaryText' | 'headline'>[];
  hasPlacement: boolean;
  pixelValid: boolean;
  /** Whether the Instagram id or either EU DSA disclosure has an error. */
  instagramDsaInvalid: boolean;
  /** Why Create is held for an Instagram id or EU DSA disclosure the capability has not confirmed (`metaInstagramDsaBlock`). */
  instagramDsaBlock: string | null;
  audienceTargetingBlock: string | null;
  audienceTargetingError: string | null;
  detailedTargetingBlock: string | null;
  detailedTargetingError: string | null;
  deliveryBlock: string | null;
  deliveryError: string | null;
  deviceOsBlock: string | null;
  deviceOsError: string | null;
  adOptionsBlock: string | null;
  adOptionsError: string | null;
  leadFormError: string | null;
  /** Why a Meta create control (`MetaCreateControlKey`) cannot be sent, or `null`/absent when clear. */
  createControlsError?: string | null;
  /** Dynamic creative is on (#7980): its one ad pools the variants' texts, so no single variant has to be complete. */
  dynamicCreative?: boolean;
  /** The ads open an Instagram chat (#7982), which needs an image or a video in every ad. */
  instagramChat?: boolean;
  /** The Meta image notice holds Create (`metaImageAssetBlock`): where the ads need an image, it is named before that need, which it explains. */
  imageHeld?: boolean;
  /** A carousel is chosen but this deployment no longer offers it (#6331). */
  carouselUnavailable?: boolean;
  /** Why the variants' videos hold Create (#6332), `null` when clear; read only while no carousel is chosen. */
  video?: string | null;
  /** Why the variants' own images hold Create (#8097), `null` when clear; read where `video` is. */
  variantImage?: string | null;
  /** Whether the campaign promotes an existing post (#7981, #7988), which takes the place of the variants and their videos. */
  boostPost?: boolean;
  /** Present only while a carousel is chosen (#6331): why its cards cannot be sent, or `null`. It replaces the variant check. */
  carousel?: { refusal: string | null };
}

export type MetaObjective = 'awareness' | 'traffic' | 'engagement' | 'leads' | 'conversions';

/**
 * Objectives withheld from the objective selector unless a condition holds.
 *
 * `leads` dispatches as a website-traffic campaign without a lead form, a conversion event, a custom conversion or a phone number (see `META_OBJECTIVE_PARAMS`),
 * so it is offered only to a caller who may send a lead form (`metaObjectiveChoices`, #5940).
 *
 * Declared as a type so `SelectableMetaObjective` can be DERIVED rather than restated: a new member
 * of `MetaObjective` is then a compile error in `META_SELECTABLE_OBJECTIVES` unless it is named
 * here, instead of silently never rendering.
 */
export type HiddenMetaObjective = 'leads';

/** The objectives the selector may offer — every `MetaObjective` that is not deliberately hidden. */
export type SelectableMetaObjective = Exclude<MetaObjective, HiddenMetaObjective>;

export interface MetaPlacement {
  facebookFeed: boolean;
  instagramFeed: boolean;
  stories: boolean;
  reels: boolean;
  audienceNetwork: boolean;
  messengerInbox: boolean;
}

export interface MetaObjectiveParams {
  readonly campaignObjective: string;
  readonly optimizationGoal: string;
  readonly promotedObjectType: 'page_id' | 'pixel_id' | 'none';
}

export interface MetaCampaignCreateRequest {
  eventName: string;
  eventSlug: string;
  registrationUrl: string;
  hsToken?: string;
  budgetUsd: number;
  lifetimeBudget: boolean;
  startDate: string;
  endDate: string;
  geoTargets: string[];
  variants: MetaAdVariant[];
  /**
   * The creative format (#6331; campaign-service#550 gap 10). Absent, blank or `single` is one ad per variant, or one mixed from them all with `dynamicCreative`;
   * `carousel` is ONE ad whose 2 to 10 cards are `variants`, in order, each with an image (`imageUrl` or
   * `imageAssetId`) or, where `metaCarouselVideoEnabled` is a yes, a stored video (#8101), with variant 1's `primaryText`
   * as the one message. It goes with `leadFormId` only where `metaLeadFormMediaEnabled` is a yes (#8102), and then on
   * image cards without links. Sent as anything but single ONLY when `CampaignListResult.metaCarouselEnabled` is a yes; the create route refuses it with a
   * 400 otherwise.
   */
  format?: MetaAdFormat;
  project?: string;
  objective?: MetaObjective;
  /**
   * When the ad set runs (#5904 row 5; campaign-service#612): one window of whole hours on the chosen days, in the
   * Meta ad account's time zone. Needs `lifetimeBudget: true`. Sent ONLY when `CampaignListResult.metaAdScheduleEnabled`
   * is a yes; the create route refuses it with a 400 otherwise.
   */
  adSchedule?: MetaAdSchedule;
  /**
   * At most `maxImpressions` impressions per person every `intervalDays` days (#5904 row 5), on the awareness objective
   * only. Sent ONLY when `CampaignListResult.metaFrequencyCapEnabled` is a yes; the create route refuses it otherwise.
   */
  frequencyCap?: MetaFrequencyCap;
  placements?: Partial<MetaPlacement>;
  pixelId?: string;
  /**
   * The Instagram account id (IGSID, numeric) campaign-service binds to each ad creative as
   * `instagram_user_id` when an Instagram placement is enabled. Meta will not publish an Instagram
   * placement without it. Sent ONLY when `CampaignListResult.metaInstagramDsaEnabled` is an explicit
   * yes; the create route refuses it while the capability is off.
   */
  instagramUserId?: string;
  /**
   * EU Digital Services Act "advertiser": who the ads benefit, set on the ad set as
   * `dsa_beneficiary`. Sent together with {@link dsaPayor} or not at all, and REQUIRED with it when
   * `geoTargets` include an EU country (`META_DSA_TERRITORIES`). At most
   * `META_DSA_NAME_MAX_LENGTH` characters, one line. Same capability gate as {@link instagramUserId}.
   */
  dsaBeneficiary?: string;
  /** EU DSA "payer": who pays for the ads, set on the ad set as `dsa_payor`. Same rules as {@link dsaBeneficiary}. */
  dsaPayor?: string;
  /** Optional bidding choice (#3299) — see {@link CampaignBiddingConfig}. Omitted means automatic. */
  bidding?: CampaignBiddingConfig;
  /**
   * Ad set targeting: the audience fields (#5905; linuxfoundation/lfx-v2-campaign-service#550) and the detailed
   * fields (#5904 row 4; campaign-service #612), each sent ONLY when its own capability is an explicit yes:
   * `metaAudienceTargetingEnabled` for age, gender, custom audiences and Advantage+, `metaInterestTargetingEnabled`
   * for `interests`, `metaBehaviorTargetingEnabled` for `behaviors` and `workPositions`, `metaLocaleTargetingEnabled`
   * for `locales`, `metaRegionTargetingEnabled` for `regions` and `cities`. The create route refuses a field whose capability is off with a 400, so a tab opened while it
   * was on must reload. A block with only detailed fields needs no audience capability.
   */
  targeting?: MetaTargeting;
  /**
   * The button on every ad (#5934; campaign-service #550), one of `META_CALL_TO_ACTIONS`. Absent means
   * campaign-service's default, LEARN_MORE. Sent ONLY when `CampaignListResult.metaCallToActionEnabled` is
   * an explicit yes; the create route refuses it with a 400 otherwise.
   */
  callToAction?: string;
  /**
   * The pixel event a `conversions` create optimizes toward, one of `META_CONVERSION_EVENTS`; absent is PURCHASE. Same gate, on
   * `metaConversionEventEnabled`. On `leads` it makes a website leads campaign in place of a lead form (#8095): one of
   * `META_WEBSITE_LEAD_EVENTS`, with a `pixelId`, on `metaWebsiteLeadsEnabled`.
   */
  conversionEvent?: string;
  /**
   * The attribution window of a `conversions` ad set (#7590), one of `META_ATTRIBUTION_SETTING_CHOICES`' values; absent is
   * Meta's default. Same gate, on `metaAttributionSettingEnabled`. The create route sends campaign-service the choice's
   * `setting` object (campaign-service #964).
   */
  attributionSetting?: string;
  /**
   * The ad set optimization goal, one of `META_OPTIMIZATION_GOALS_BY_OBJECTIVE`; absent is the objective's own. Same gate: link clicks and
   * landing page views on `metaOptimizationGoalEnabled`, every other goal on `metaMoreOptimizationGoalsEnabled` (#8094).
   */
  optimizationGoal?: string;
  /**
   * An existing Instant Form on the connection's Page (#5940; campaign-service #550), for the `leads` objective
   * only: campaign-service then creates a lead ad (OUTCOME_LEADS) instead of a website-traffic campaign. Sent
   * ONLY when `CampaignListResult.metaLeadFormsEnabled` is an explicit yes; the create route refuses it with a
   * 400 while the capability is off, and with a 403 for a caller without `global_marketing_ops`.
   */
  leadFormId?: string;
  /**
   * The campaign's spend cap (#7418, brief E7; campaign-service v1.0.69, #848), in whole units of the ad account's currency
   * like the budget. Sent ONLY when `CampaignListResult.metaSpendCapEnabled` is an explicit yes; the create route refuses
   * it with a 400 otherwise.
   */
  spendCap?: number;
  /**
   * The ad set's brand-safety content filter levels and excluded Publisher Block Lists (#7418, brief E7). Same gate, on
   * `metaBrandSafetyEnabled`; block lists also need `global_marketing_ops` on the project (403 without it).
   */
  brandSafety?: MetaBrandSafety;
  /**
   * Advantage+ creative (#7418, brief E8; campaign-service #844): `true` opts every creative's Advantage+ features in. Absent
   * opts them out, which is what the tab sends unless the operator turns it on. Create only. Same gate, on
   * `metaAdvantageCreativeEnabled`.
   */
  advantageCreative?: boolean;
  /**
   * Advantage+ placements (#7972; campaign-service #1037): `true` lets Meta choose among all its placements, and is refused
   * beside any entry of `placements`. Same gate, on `metaAdvantagePlacementsEnabled`.
   */
  advantagePlacements?: boolean;
  /**
   * Advantage campaign budget (#7973; campaign-service #1205): `true` puts the budget and the bidding on the campaign, which
   * Meta shares out across its ad sets. Refused beside `spendCap`, `adSchedule` or `frequencyCap`. Same gate, on
   * `metaCampaignBudgetEnabled`.
   */
  campaignBudget?: boolean;
  /**
   * An Advantage+ sales or leads campaign (#7974; campaign-service #1233). Meta decides that from the other settings, so `true`
   * changes nothing it is sent: campaign-service refuses a create that would not count.
   * Same gate, on `metaAdvantagePlusEnabled`.
   */
  advantagePlus?: boolean;
  /**
   * The special ad categories the campaign declares (#7975; campaign-service #1029). Each limits the targeting. The countries are
   * left out, so campaign-service declares the targeted ones. Same gate, on `metaSpecialAdCategoriesEnabled`.
   */
  specialAdCategories?: string[];
  /**
   * Aim for the highest purchase value rather than the most conversions (#7976; campaign-service #1187), with an optional minimum
   * return on ad spend. The create route sends it as `optimizationGoal: "VALUE"` and `minRoas`. Same gate, on `metaValueBiddingEnabled`.
   */
  valueBidding?: MetaValueBidding;
  /**
   * The custom conversion of the ad account the ad set optimizes for (#7979; campaign-service #1139), in place of a pixel and its
   * conversion event, or of a lead form. Only `global_marketing_ops` may send one. Same gate, on `metaCustomConversionEnabled`.
   */
  customConversionId?: string;
  /**
   * One ad that Meta mixes from the variants' image and texts (#7980; campaign-service #1154), instead of one ad per variant. The
   * create route sends campaign-service's `dynamicCreative` object in place of `variants`. Same gate, on `metaDynamicCreativeEnabled`.
   */
  dynamicCreative?: boolean;
  /**
   * An existing post of the connected Facebook Page to promote (#7981; campaign-service #1136), as `<page id>_<post id>`, in place
   * of `variants`, which must then be empty. The create route adds `format: "boost"`. Same gate, on `metaBoostPostEnabled`.
   */
  boostPost?: string;
  /**
   * An existing Instagram post of `instagramUserId` to promote (#7988; campaign-service #1202), as its numeric id, instead of a
   * `boostPost`. Needs a placement on Instagram and `global_marketing_ops`; same gate, on `metaBoostInstagramEnabled`.
   */
  boostInstagramMedia?: string;
  /**
   * The app the ads' button opens a chat in (#7982; campaign-service #1228), on the Engagement objective: Messenger with the
   * connection's Page, or Instagram with `instagramUserId`. Same gate, on `metaMessageAppEnabled`.
   */
  messageApp?: MetaMessageApp;
  /**
   * The number the ads' button calls (#7984; campaign-service #1226), with its country code, on the Leads objective in place of a
   * lead form or a custom conversion. Same gate, on `metaCallAdsEnabled`.
   */
  callPhoneNumber?: string;
  /**
   * The Facebook Page of a partner every ad names beside the connection's own (#7985; campaign-service #1224). Without the partner's
   * permission Meta holds the ads and asks for it. Needs `global_marketing_ops`; same gate, on `metaPartnerAdsEnabled`.
   */
  partnerPageId?: string;
  /** The same partner's Instagram account, never `instagramUserId`. Either id may be sent alone. */
  partnerInstagramUserId?: string;
  /**
   * The average cost per result to aim for (#7989; campaign-service #1038), in whole units of the ad account's currency like the
   * budget, which it must be below. Meta may pay more for some results. Same gate, on `metaCostCapEnabled`.
   */
  costCap?: number;
  /**
   * Placements beyond `placements` (#7990; campaign-service #1145), each once. The create route turns them on in `placements`, where
   * campaign-service reads them. Same gate, on `metaMorePlacementsEnabled`.
   */
  morePlacements?: MetaMorePlacement[];
  /**
   * The https address of a second image, shown in Stories in place of each image ad's own (#7991; campaign-service #1167). The create
   * route sets it on the variants, where campaign-service reads it. Same gate, on `metaStoryImageEnabled`.
   */
  storyImageUrl?: string;
  /** The same second image as one stored for the brief (#7992), in place of `storyImageUrl`: one or the other. Same gate, and `metaAssetUploadEnabled`. */
  storyImageAssetId?: string;
  /**
   * 2 to 5 ad sets in the one campaign, all running the same ads (#7996; campaign-service #1161), in place of `budgetUsd` (then 0),
   * `geoTargets` (then empty) and `targeting`. With `campaignBudget` the campaign's `budgetUsd` stays and no ad set has its own. Sent
   * ONLY when `CampaignListResult.metaAdSetsEnabled` is a yes; the create route refuses it with a 400 otherwise.
   */
  adSets?: MetaAdSet[];
}

/** One of a Meta campaign's several ad sets (#7996). `budgetUsd` is daily or lifetime as the campaign's `lifetimeBudget` says. */
export interface MetaAdSet {
  name: string;
  budgetUsd?: number;
  geoTargets?: string[];
  targeting?: MetaTargeting;
}

/** A chat app a Meta ad's button can open. */
export type MetaMessageApp = (typeof META_MESSAGE_APPS)[number]['value'];

/** campaign-service's `metaConfig.dynamicCreative`: every image and text of the one ad Meta mixes. No `descriptions` lets Meta take it from the linked page. */
export interface MetaDynamicCreative {
  images: Pick<MetaAdVariant, 'imageAssetId' | 'imageUrl'>[];
  primaryTexts: string[];
  headlines: string[];
  descriptions?: string[];
}

/** The optional Meta ad choices of #5934, and the attribution setting of #7590, each a `metaConfig` key of its own. */
export type MetaAdOptionKey = 'callToAction' | 'conversionEvent' | 'attributionSetting' | 'optimizationGoal';

/** The Meta ad choices as edited or sent: an absent key is "Not set", which sends nothing and leaves campaign-service's default. */
export type MetaAdOptions = Partial<Record<MetaAdOptionKey, string>>;

/** One Meta ad choice as the Implement tab offers it and the create route checks it. */
export interface MetaAdOptionField {
  key: MetaAdOptionKey;
  label: string;
  /**
   * Every value the create route accepts, upper case; the first is campaign-service's default unless `notSetLabel` names
   * it. Sent as is, except the attribution setting, which the route sends as its windows object (`metaAdOptionsToSend`).
   */
  values: readonly string[];
  /** The objectives it applies to, or `null` for every objective. */
  objectives: readonly MetaObjective[] | null;
  /** How the dropdown names each value, where the value's own words do not read well; absent uses them. */
  optionLabels?: Readonly<Record<string, string>>;
  /** The "Not set" option's text, where campaign-service's default is none of `values`. */
  notSetLabel?: string;
}

/** `metaConfig.attributionSetting` as campaign-service takes it (#964): windows in days, 0 or absent for none. */
export interface MetaAttributionSetting {
  clickThroughDays: number;
  viewThroughDays?: number;
  engagedViewDays?: number;
}

/** One attribution window the Implement tab offers (#7590): its dropdown value, its label and what it sends. */
export interface MetaAttributionSettingChoice {
  value: string;
  label: string;
  setting: MetaAttributionSetting;
}

/** One Meta ad choice's dropdown as the Implement tab renders it. */
export interface MetaAdOptionView {
  key: MetaAdOptionKey;
  label: string;
  /** The "Not set" option's text, naming campaign-service's default. */
  notSetLabel: string;
  options: { value: string; label: string; disabled: boolean }[];
}

/** A Meta gender campaign-service accepts in `metaConfig.targeting.genders`. */
export type MetaAudienceGender = 'male' | 'female';

/**
 * `metaConfig.targeting`, the keys this app sends (campaign-service `docs/api-catalog.md`, `MetaConfig`).
 * Every key is optional and an absent one is Meta's default: ages 18–65, every gender, no custom
 * audience, Advantage+ audience as campaign-service decides it.
 */
export interface MetaAudienceTargeting {
  ageMin?: number;
  ageMax?: number;
  genders?: MetaAudienceGender[];
  /** Numeric Meta custom-audience ids (lookalikes included); needs `global_marketing_ops`. */
  customAudiences?: string[];
  excludedCustomAudiences?: string[];
  /**
   * Advantage+ audience (`targeting_automation.advantage_audience`), a tri-state as campaign-service reads
   * it: absent is "not said" (campaign-service sends 0 only when an inclusion is set, else nothing), `false`
   * always sends 0 and `true` sends 1. So an explicit `false` is an instruction, never a default.
   */
  advantageAudience?: boolean;
}

/**
 * Meta detailed targeting (#5904 row 4; linuxfoundation/lfx-v2-campaign-service#612), carried in the same
 * `metaConfig.targeting` block as {@link MetaAudienceTargeting}. Interests, behaviors and work positions are
 * Meta taxonomy ids from the targeting search, sent as one `flexible_spec` entry (a person matching any one
 * qualifies); locales are Meta `adlocale` keys, a hard constraint. Each field has its own campaign-service flag.
 */
export interface MetaDetailedTargeting {
  interests?: string[];
  behaviors?: string[];
  workPositions?: string[];
  locales?: number[];
  /** `mobile` and/or `desktop` (#5904 row 6); one device restricts the ad set, both or none is Meta's default. */
  devicePlatforms?: string[];
  /** Meta `user_os` values (#5904 row 6): `iOS`, `Android`, or either with a listed minimum version or version range. */
  userOs?: string[];
  /**
   * Meta `adgeolocation` region and city keys (#5904 row 6; campaign-service#671), added to the country targeting as
   * `geo_locations.regions` / `cities`. With no `geoTargets`, they are the whole location targeting.
   */
  regions?: string[];
  cities?: string[];
}

/** The whole `metaConfig.targeting` block a Meta create may send: the audience fields and the detailed ones. */
export type MetaTargeting = MetaAudienceTargeting & MetaDetailedTargeting;

/** Which Meta targeting fields this deployment accepts on create, one answer per campaign-service flag. */
export interface MetaTargetingFlags {
  audience: boolean;
  interest: boolean;
  behavior: boolean;
  locale: boolean;
  region: boolean;
  device: boolean;
  os: boolean;
}

/** One Meta `user_os` value, parsed: its spelling as Meta takes it, its family, and whether it names a version. */
export interface MetaUserOsValue {
  canonical: string;
  family: 'iOS' | 'Android';
  versioned: boolean;
}

/** A kind the Meta targeting search answers (`GET /api/campaigns/meta/targeting-search?type=`). */
export type MetaTargetingSearchType = 'interest' | 'behavior' | 'work_position' | 'locale' | 'location';

/** A Meta location type the targeting search keeps: a region fills `regions`, a city `cities`. */
export type MetaLocationType = 'region' | 'city';

/** One option of the Meta targeting search, camel-cased from campaign-service's answer. */
export interface MetaTargetingSearchOption {
  id: string;
  name: string;
  /** The taxonomy path, e.g. ["Interests", "Technology"]; empty when Meta gives none. */
  path: string[];
  description?: string;
  audienceSizeLowerBound?: number;
  audienceSizeUpperBound?: number;
  /** Set for work positions only. */
  coverage?: number;
  /** Set for locations only: which list the key fills. A region and a city may share a key, so a picker keys on both. */
  locationType?: MetaLocationType;
  /** Set for locations only: the ISO country code the location is in. */
  countryCode?: string;
  /** Set for cities only: the name of the region the city is in. */
  region?: string;
}

/** The BFF's answer for a Meta targeting search. */
export interface MetaTargetingSearchResult {
  type: MetaTargetingSearchType;
  options: MetaTargetingSearchOption[];
}

/** A detailed-targeting id list on `metaConfig.targeting`. */
export type MetaDetailedTargetingKey = 'interests' | 'behaviors' | 'workPositions';

/** A list of picks the Implement tab keeps: the three id lists, languages (#5904 row 4), and regions and cities (row 6). */
export type MetaTargetingPickKey = MetaDetailedTargetingKey | 'locales' | 'regions' | 'cities';

/**
 * One search box of the Meta targeting picker: the search kind behind it, the lists its picks fill (one, or regions
 * and cities for the location box, by each row's location type), its label and each list's cap.
 */
export interface MetaTargetingBox {
  type: MetaTargetingSearchType;
  /** Names the box in test ids: a list key, or `locations` for the box that fills regions and cities. */
  key: MetaDetailedTargetingKey | 'locales' | 'locations';
  lists: readonly MetaTargetingPickKey[];
  label: string;
  max: number;
  /** Whether the box's picks join the "match any one" group (interests, behaviors, job titles); languages and places narrow instead. */
  matchAny: boolean;
  /** What the box's picks do, shown under its heading when they are not in the "match any one" group. */
  hint?: string;
}

/** The detailed-targeting capability answers, one per flag: `true` yes, `false` no, `null` while unanswered. */
export interface MetaDetailedTargetingEnabled {
  interest: boolean | null;
  behavior: boolean | null;
  locale: boolean | null;
  region: boolean | null;
}

/** One picked targeting option: the id sent, and the name kept so its chip reads the same after a restore. */
export interface MetaTargetingPick {
  id: string;
  name: string;
  /** Set on region and city picks only: the ISO country the location is in, from the search row (#5904). */
  countryCode?: string;
}

/**
 * The detailed-targeting picks of a Meta create, one list per field. Language picks hold the Meta locale key as a
 * digit string (made a number only for the request); a region or city pick's name carries its region and country.
 */
export type MetaDetailedTargetingPicks = Record<MetaTargetingPickKey, MetaTargetingPick[]>;

/** A search result row as the picker lists it: disabled when already picked or when its list is full. */
export interface MetaTargetingSearchChoice extends MetaTargetingSearchOption {
  disabled: boolean;
}

/** One search row as the detailed-targeting picker draws it, with its secondary line (taxonomy path, or a location's type and place). */
export interface MetaDetailedTargetingChoiceView extends MetaTargetingSearchChoice {
  pathLabel: string;
}

/** One chip of a search box: the list it sits in (regions or cities share a box), its id, and what it reads. */
export interface MetaTargetingChipView {
  list: MetaTargetingPickKey;
  id: string;
  label: string;
}

/** One search box as the picker draws it. */
export interface MetaDetailedTargetingListView extends MetaTargetingBox {
  /** E.g. "Interests (2 of 25)", or both counts for the location box. */
  countLabel: string;
  chips: MetaTargetingChipView[];
  choices: MetaDetailedTargetingChoiceView[];
  /** Every list the box fills is at its cap. */
  full: boolean;
  /** What the search popup says while it has no rows. */
  emptyMessage: string;
  /** Why this list's last search failed, or `null`. */
  failure: string | null;
}

/** The picker's targeting search: the kind it answers, its rows, whether it is waiting, and why it failed. */
export interface MetaTargetingSearchState {
  type: MetaTargetingSearchType | null;
  options: MetaTargetingSearchOption[];
  pending: boolean;
  failure: string | null;
}

/**
 * A Meta ad set schedule (#5904 row 5; campaign-service#612): it runs only on `days` (0 Sunday to 6 Saturday, Meta's
 * numbering) between `startMinute` and `endMinute` of the day, whole hours with 0 <= start < end <= 1440, in the
 * ad account's time zone. One window for every chosen day.
 */
export interface MetaAdSchedule {
  days: number[];
  startMinute: number;
  endMinute: number;
}

/** A Meta frequency cap (#5904 row 5): at most `maxImpressions` impressions per person every `intervalDays` days, each 1–90. */
export interface MetaFrequencyCap {
  maxImpressions: number;
  intervalDays: number;
}

/** The Meta delivery options a create sends, each only once checked. */
export interface MetaDeliveryOptions {
  adSchedule?: MetaAdSchedule;
  frequencyCap?: MetaFrequencyCap;
}

/** The Meta delivery options as edited on the Implement tab (#5904 row 5): `null` is "not set". */
export interface MetaDeliveryDraft {
  adSchedule: MetaAdSchedule | null;
  frequencyCap: MetaFrequencyCap | null;
}

/** The Meta devices and operating systems as ticked on the Implement tab (#5904 row 6); an empty list is Meta's default (all). */
export interface MetaDeviceOsDraft {
  devicePlatforms: string[];
  userOs: string[];
}

/** One device or OS checkbox the Implement tab offers: the value a create sends and its label. */
export interface MetaDeviceOsOption {
  value: string;
  label: string;
}

/** One device or OS checkbox as the options component draws it: on when the draft holds its value. */
export interface MetaDeviceOsOptionView extends MetaDeviceOsOption {
  on: boolean;
}

/** The Meta device and OS state `metaDeviceOsBlock` (`campaign-meta-device-os.utils.ts`) reads, as plain values. */
export interface MetaDeviceOsBlockInput {
  draft: MetaDeviceOsDraft;
  /** `CampaignListResult.metaDeviceTargetingEnabled`: `null` while unanswered. */
  deviceEnabled: boolean | null;
  /** `CampaignListResult.metaOsTargetingEnabled`: `null` while unanswered. */
  osEnabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** One day toggle of the ad schedule: Meta's day number and its short label. */
export interface MetaAdScheduleDayOption {
  value: number;
  label: string;
}

/** One day toggle as the delivery options component draws it: on when the schedule names the day. */
export interface MetaAdScheduleDayView extends MetaAdScheduleDayOption {
  on: boolean;
}

/** One hour of the ad schedule's start or end select: minutes of the day and a 24-hour label. */
export interface MetaAdScheduleHourOption {
  value: number;
  label: string;
}

/** The Meta delivery state `metaDeliveryBlock` (`campaign-meta-delivery.utils.ts`) reads, as plain values. */
export interface MetaDeliveryBlockInput {
  draft: MetaDeliveryDraft;
  /** `CampaignListResult.metaAdScheduleEnabled`: `null` while unanswered. */
  adScheduleEnabled: boolean | null;
  /** `CampaignListResult.metaFrequencyCapEnabled`: `null` while unanswered. */
  frequencyCapEnabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** Which Meta delivery options this deployment accepts on create, one answer per flag. */
export interface MetaDeliveryFlags {
  adSchedule: boolean;
  frequencyCap: boolean;
}

/** What the Reddit targeting search looks up (D24): geolocations in one country, or interests. */
export type RedditTargetingSearchType = 'location' | 'interest';

/** What a Reddit location option is, read by campaign-service from its id's shape. */
export type RedditTargetingLocationKind = 'country' | 'region' | 'dma' | 'city';

/** One option of the Reddit targeting search, as the BFF serves it: `id` is exactly what the create takes. */
export interface RedditTargetingSearchOption {
  id: string;
  name: string;
  /** Locations only. */
  kind?: RedditTargetingLocationKind;
  /** Locations only: the ISO 3166-1 alpha-2 country the location is in. */
  country?: string;
}

/** The BFF's answer for a Reddit targeting search. `truncated`: more matched than are listed, so the query should be narrowed. */
export interface RedditTargetingSearchResult {
  type: RedditTargetingSearchType;
  options: RedditTargetingSearchOption[];
  truncated: boolean;
}

/** One row of the Reddit targeting search popup: what a pick adds (`entry`) and the label it is shown with. */
export interface RedditTargetingSearchChoice {
  id: string;
  label: string;
  entry: string;
}

/** The Reddit targeting search box's state: the last answer, whether one is pending, and why the last one failed. */
export interface RedditTargetingSearchState {
  choices: RedditTargetingSearchChoice[];
  truncated: boolean;
  pending: boolean;
  failure: string | null;
}

/** campaign-service's raw answer for `search-reddit-ads-targeting` (snake_case, as on the wire). */
export interface CampaignServiceRedditTargetingSearch {
  type?: string;
  options?: { id?: unknown; name?: unknown; kind?: unknown; country?: unknown; region?: unknown; dma?: unknown }[];
  option_count?: number;
  truncated?: boolean;
}

/** campaign-service's raw answer for `search-meta-targeting-options` (snake_case, as on the wire). */
export interface CampaignServiceMetaTargetingSearch {
  type?: string;
  options?: {
    id?: unknown;
    name?: unknown;
    path?: unknown;
    description?: unknown;
    audience_size_lower_bound?: unknown;
    audience_size_upper_bound?: unknown;
    coverage?: unknown;
    location_type?: unknown;
    country_code?: unknown;
    region?: unknown;
  }[];
  option_count?: number;
}

/**
 * The Implement tab's Meta audience targeting as edited: every key present, defaults included, except
 * `advantageAudience`, which stays absent until the operator ticks or unticks the box.
 */
export type MetaAudienceTargetingDraft = Required<Omit<MetaAudienceTargeting, 'advantageAudience'>> & Pick<MetaAudienceTargeting, 'advantageAudience'>;

/** The Meta keys of the Implement tab draft: what the Meta draft helpers (`campaign-meta-draft.utils.ts`) read and write. */
export type MetaDraftSnapshot = Pick<
  CampaignImplementationDraft,
  | 'metaObjective'
  | 'metaPlacements'
  | 'metaPixelId'
  | 'metaGeoTargets'
  | 'metaInstagramUserId'
  | 'metaDsaBeneficiary'
  | 'metaDsaPayor'
  | 'metaAudienceTargeting'
  | 'metaAudienceTargetingProject'
  | 'metaDetailedTargeting'
  | 'metaAdSchedule'
  | 'metaFrequencyCap'
  | 'metaDevicePlatforms'
  | 'metaUserOs'
  | 'metaAdOptions'
  | 'metaAdOptionsProject'
  | 'metaLeadFormId'
  | 'metaLeadFormProject'
  | 'metaFormat'
  | 'metaCarouselCards'
  | 'metaCarouselMessage'
  | 'metaBudgetUsd'
  | 'metaLifetimeBudget'
  | 'metaImageUrl'
  | 'metaImageAssetId'
  | 'metaImageAssetName'
  | 'metaImageAssetBriefId'
  | 'metaImageUploadPendingName'
  | 'metaImageUploadPendingBriefId'
  | 'metaImageUploadFailedMessage'
  | 'metaImageUploadFailedBriefId'
>;

/** The Meta form's state `metaDraftFields` (`campaign-meta-draft.utils.ts`) snapshots into the Implement tab draft. */
export interface MetaDraftState {
  objective: MetaObjective;
  placements: MetaPlacement;
  pixelId: string;
  geoTargets: readonly string[];
  instagramUserId: string;
  dsaBeneficiary: string;
  dsaPayor: string;
  audienceTargeting: MetaAudienceTargetingDraft;
  detailedTargeting: MetaDetailedTargetingPicks;
  delivery: MetaDeliveryDraft;
  deviceOs: MetaDeviceOsDraft;
  adOptions: MetaAdOptions;
  leadFormId: string;
  /** The foundation the choices were made under; targeting, ad options and the lead form restore only under it. */
  foundation: string;
  /** The ad format, the carousel cards and the carousel's one message (#6331). */
  format: MetaAdFormat;
  carouselCards: readonly MetaCarouselCardDraft[];
  carouselMessage: string;
  budgetUsd: number;
  lifetimeBudget: boolean;
}

/** The Meta image state `metaImageDraftFields` snapshots into the draft. */
export interface MetaImageDraftState {
  imageUrl: string;
  assetId: string;
  assetName: string;
  assetBriefId: string;
  uploadPendingName: string;
  uploadPendingBriefId: string;
  uploadError: string;
  uploadFailedBriefId: string;
}

/**
 * What a restored draft sets on the Meta form. A field left `undefined` (or `leadFormId: null`) keeps the
 * form's current value, which is how a draft saved before that field shipped leaves the brief's seed standing.
 */
export interface MetaDraftRestore {
  /** Always set: the restored objective, after the lead form rule (`leads` without a form for this foundation falls back). */
  objective: MetaObjective;
  placements?: MetaPlacement;
  pixelId?: string;
  /** The Instagram id and DSA disclosures to patch, one emitting patch; empty when the draft carries none. */
  instagramDsaPatch: Partial<Record<'instagramUserId' | 'dsaBeneficiary' | 'dsaPayor', string>>;
  audienceTargeting?: MetaAudienceTargetingDraft;
  detailedTargeting?: MetaDetailedTargetingPicks;
  delivery?: MetaDeliveryDraft;
  deviceOs?: MetaDeviceOsDraft;
  adOptions?: MetaAdOptions;
  /** `null` keeps the current form; `''` clears it. */
  leadFormId: string | null;
  format?: MetaAdFormat;
  carouselCards?: MetaCarouselCardDraft[];
  carouselMessage?: string;
  geoTargets?: string[];
  budgetUsd?: number;
  lifetimeBudget?: boolean;
}

/** The LinkedIn keys of the Implement tab draft that `linkedInDraftRestore` reads (#5980). Every one is optional. */
export type LinkedInDraftSnapshot = Pick<
  CampaignImplementationDraft,
  | 'linkedInTargetingRemovals'
  | 'linkedInBudgetUsd'
  | 'linkedInLifetimeBudget'
  | 'linkedInDailyCapUsd'
  | 'linkedInVariants'
  | 'linkedInImageUploadVariantKey'
  | 'linkedInImageUploadPendingName'
  | 'linkedInImageUploadPendingBriefId'
  | 'linkedInImageUploadFailedMessage'
  | 'linkedInImageUploadFailedBriefId'
  | 'linkedInFormat'
  | 'linkedInTextAds'
  | 'linkedInCarouselCards'
  | 'linkedInCarouselIntroText'
  | 'linkedInDocument'
  | 'linkedInBoostPost'
  | 'linkedInCustomTargeting'
  | 'linkedInTargetingDraft'
  | 'linkedInObjectiveDraft'
  | 'linkedInDeliveryOptions'
  | 'linkedInLocationFacet'
  | 'linkedInCreativeSelection'
>;

/** The LinkedIn signals `linkedInDraftFields` snapshots into the draft (#5980): budget, cap, variants and the upload slot. */
export interface LinkedInDraftState {
  budgetUsd: number;
  lifetimeBudget: boolean;
  dailyCapUsd: number | null;
  variants: readonly LinkedInVariantDraft[];
  uploadVariantKey: string;
  uploadPendingName: string;
  uploadPendingBriefId: string;
  uploadError: string;
  uploadFailedBriefId: string;
  /** The ad format chosen (#5764 rows 18–19) and the Text Ads as edited. */
  format: LinkedInAdFormatChoice;
  textAds: readonly LinkedInTextAdDraft[];
  /** The carousel cards and intro text as edited (campaign-service#665). */
  carouselCards: readonly LinkedInCarouselCardDraft[];
  carouselIntroText: string;
  /** The document ad as edited (campaign-service#665). */
  document: LinkedInDocumentDraft;
  /** The post URN a boost sponsors, as typed (campaign-service#673). */
  boostPost: string;
  /** Whether custom targeting is on, and its clauses as edited (#5764 rows 8–11). */
  customTargeting: boolean;
  targetingDraft: LinkedInTargetingDraft;
  /** The objective and conversion rules as edited (#5764 rows 2 and 4). */
  objectiveDraft: LinkedInObjectiveDraft;
  /** The Audience Expansion and Audience Network toggles as set (campaign-service#667). */
  deliveryOptions: LinkedInDeliveryOptionsDraft;
  /** The location facet chosen (campaign-service#837): `'locations'` is the default, recent or permanent location. */
  locationFacet: LinkedInLocationFacet;
  /** The creative rotation chosen (campaign-service#963), or `null` for LinkedIn's default. */
  creativeSelection: LinkedInCreativeSelection | null;
}

/** What a restored draft does to the LinkedIn section (#5980): values to set, and at most one upload step for the component to run. */
export interface LinkedInDraftRestore {
  /** Absent on a draft saved before #5546, which removed nothing: empty. */
  targetingRemovals: LinkedInTargetingRemovals;
  budgetUsd?: number;
  lifetimeBudget?: boolean;
  dailyCapUsd?: number | null;
  variants?: LinkedInVariantDraft[];
  uploadVariantKey: string;
  failedUpload?: { message: string; briefId: string };
  pendingUpload?: { name: string; briefId: string };
  format?: LinkedInAdFormatChoice;
  textAds?: LinkedInTextAdDraft[];
  carouselCards?: LinkedInCarouselCardDraft[];
  carouselIntroText?: string;
  document?: LinkedInDocumentDraft;
  boostPost?: string;
  customTargeting?: boolean;
  targetingDraft?: LinkedInTargetingDraft;
  objectiveDraft?: LinkedInObjectiveDraft;
  deliveryOptions?: LinkedInDeliveryOptionsDraft;
  locationFacet?: LinkedInLocationFacet;
  creativeSelection?: LinkedInCreativeSelection | null;
}

/** What a brief's LinkedIn copy seeds (#5980): variants, geos and profile, and a lifetime budget when the strategy names one. */
export interface LinkedInBriefSeed {
  variants: LinkedInVariantDraft[];
  geoTargets: LinkedInGeoTarget[];
  targetingProfile: LinkedInTargetingProfile;
  lifetimeBudgetUsd?: number;
}

/** The Reddit keys of the Implement tab draft that `redditDraftFields` writes and `redditDraftRestore` reads (#5980). Every one is optional. */
export type RedditDraftSnapshot = Pick<
  CampaignImplementationDraft,
  | 'redditBudgetUsd'
  | 'redditObjective'
  | 'redditPostUrl'
  | 'redditImageUrl'
  | 'redditCallToAction'
  | 'redditConversionPixelId'
  | 'redditImageAssetId'
  | 'redditImageAssetName'
  | 'redditImageAssetBriefId'
  | 'redditImageUploadPendingName'
  | 'redditImageUploadPendingBriefId'
  | 'redditImageUploadFailedMessage'
  | 'redditImageUploadFailedBriefId'
  | 'redditVideoGoal'
  | 'redditVideoPost'
  | 'redditCarouselCards'
  | 'redditConversionEvent'
  | 'redditCustomAudienceIds'
  | 'redditExcludedCustomAudienceIds'
  | 'redditExcludedSubreddits'
  | 'redditExcludedGeoTargets'
  | 'redditSubCountryGeoTargets'
  | 'redditTargetingSearchNames'
  | 'redditBidStrategy'
  | 'redditDemographics'
  | 'redditEditedSubreddits'
  | 'redditEditedInterests'
  | 'redditEditedKeywords'
  | 'redditEditedGeoTargets'
  | 'redditEditedVariants'
  | 'redditBudgetType'
  | 'redditPlacements'
  | 'redditPlatforms'
  | 'redditExpandTargeting'
  | 'redditPostOptions'
  | 'redditExcludedSubCountryGeoTargets'
  | 'redditEventTrackers'
  | 'redditNegativeKeywords'
  | 'redditAdGroupBudgets'
  | 'redditSpendCapUsd'
>;

/** The Reddit values `redditDraftFields` snapshots into the draft (#5980): the typed fields, the pixel and the image upload slot. */
export interface RedditDraftState {
  budgetUsd: number;
  objective: RedditObjective;
  postUrl: string;
  imageUrl: string;
  callToAction: RedditCallToAction | '';
  conversionPixelId: string;
  assetId: string;
  assetName: string;
  assetBriefId: string;
  uploadPendingName: string;
  uploadPendingBriefId: string;
  uploadError: string;
  uploadFailedBriefId: string;
  videoGoal: RedditVideoGoal | '';
  /** The stored video post (#6108 row 8), kept whatever the capability says. */
  videoPost: RedditVideoPostDraft;
  /** The carousel's cards (#7481), kept whatever the capability says; none while no carousel is started. */
  carouselCards?: RedditCarouselCardDraft[];
  conversionEvent: RedditConversionEvent;
  customAudiences: RedditCustomAudiencesDraft;
  targetingExclusions: RedditTargetingExclusionsDraft;
  /** The regions, cities and DMAs to target (#6108 row 7), kept whatever the capability says. */
  subCountryGeoTargets: string[];
  /** The regions, cities and DMAs to exclude (D12), kept whatever the capability says. */
  excludedSubCountryGeoTargets: string[];
  /** The names of the locations and interests picked from the search (D24), by id. */
  targetingSearchNames: Record<string, string>;
  /** The gender, languages and schedule (#6108 row 9), kept whatever the capability says. */
  demographics: RedditDemographicsDraft;
  /** The target cost or cost cap (D11), kept whatever the capability says. */
  bidStrategy: RedditBidStrategyDraft;
  /** The subreddits and interests once the operator edited them, else `null`: an unedited list stays the brief's, out of the draft. */
  editedTargetingLists: RedditTargetingListsDraft | null;
  /** The keywords once the operator edited them (#7419), else `null`: unedited keywords stay the brief's, out of the draft. */
  editedKeywords: string[] | null;
  /** The target countries once the operator edited them (#7423), else `null`: unedited countries stay the brief's, out of the draft. */
  editedGeoTargets: string[] | null;
  delivery: RedditDeliveryDraft;
  /** The comments, display URL and attribution window (#7477), kept whatever the capabilities say. */
  postOptions: RedditPostOptionsDraft;
  /** The third-party trackers (D14), kept whatever the capability says. */
  eventTrackers: RedditEventTracker[];
  /** The negative keywords (cs#901), kept whatever the capability says. */
  negativeKeywords: string[];
  /** The per-ad-group budgets (cs#902), kept whatever the capability says. */
  adGroupBudgets: RedditAdGroupBudgetsDraft;
  /** The campaign spend cap (cs#902), or `null` for none, kept whatever the capability says. */
  spendCapUsd: number | null;
  /** The ad variants once the operator edited them (#6108 row 6), else `null`: unedited variants stay the brief's, out of the draft. */
  editedVariants: RedditAdVariant[] | null;
}

/** What a restored draft does to the Reddit section (#5980): values to set, and at most one upload step for the component to run. */
export interface RedditDraftRestore {
  budgetUsd?: number;
  objective?: RedditObjective;
  postUrl?: string;
  imageUrl?: string;
  callToAction?: RedditCallToAction | '';
  conversionPixelId?: string;
  asset?: { id: string; name: string; briefId: string };
  /** Show a failed upload, as the draft recorded it. */
  failedUpload?: { message: string; briefId: string };
  /** Resume an upload the draft recorded as still running. */
  pendingUpload?: { name: string; briefId: string };
  videoGoal?: RedditVideoGoal | '';
  /** The stored video post (#6108 row 8); absent when the draft carries none. */
  videoPost?: RedditVideoPostDraft;
  /** The carousel's cards (#7481); absent when the draft carries none. */
  carouselCards?: RedditCarouselCardDraft[];
  conversionEvent?: RedditConversionEvent;
  customAudiences?: RedditCustomAudiencesDraft;
  targetingExclusions?: RedditTargetingExclusionsDraft;
  /** The regions, cities and DMAs (#6108 row 7); absent when the draft carries none. */
  subCountryGeoTargets?: string[];
  /** The excluded regions, cities and DMAs (D12); absent when the draft carries none. */
  excludedSubCountryGeoTargets?: string[];
  /** The picked locations' and interests' names (D24); absent when the draft carries none. */
  targetingSearchNames?: Record<string, string>;
  /** The gender, languages and schedule (#6108 row 9); absent when the draft carries none. */
  demographics?: RedditDemographicsDraft;
  /** The target cost or cost cap (D11); absent when the draft carries none. */
  bidStrategy?: RedditBidStrategyDraft;
  /** Both lists as edited, set over the brief's seed; absent when the draft carries neither. */
  editedTargetingLists?: RedditTargetingListsDraft;
  /** The keywords as edited (#7419), set over the brief's seed; absent when the draft carries none. */
  editedKeywords?: string[];
  /** The target countries as edited (#7423), set over the brief's seed; absent when the draft carries none. */
  editedGeoTargets?: string[];
  /** The budget type, placements, devices and expansion; absent when the draft carries none of them. */
  delivery?: RedditDeliveryDraft;
  /** The comments, display URL and attribution window (#7477); absent when the draft carries none. */
  postOptions?: RedditPostOptionsDraft;
  /** The third-party trackers (D14); absent when the draft carries none. */
  eventTrackers?: RedditEventTracker[];
  /** The negative keywords (cs#901); absent when the draft carries none. */
  negativeKeywords?: string[];
  /** The per-ad-group budgets (cs#902); absent when the draft carries none. */
  adGroupBudgets?: RedditAdGroupBudgetsDraft;
  /** The campaign spend cap (cs#902); absent when the draft carries none. */
  spendCapUsd?: number;
  /** The ad variants as edited, set over the brief's seed; absent when the draft carries none. */
  editedVariants?: RedditAdVariant[];
}

/** The Reddit lists a brief seeds (#5980): the variants and the four targeting lists. */
export interface RedditBriefSeed {
  variants: RedditAdVariant[];
  subreddits: string[];
  interests: string[];
  keywords: string[];
  geoTargets: string[];
}

/** The Reddit values a brief switch resets (#5980): the typed fields at their defaults, and the brief's lists empty. */
export interface RedditBriefReset extends RedditBriefSeed {
  postUrl: string;
  imageUrl: string;
  callToAction: '';
  objective: RedditObjective;
  videoGoal: '';
  /** The video post with nothing picked (#6108 row 8). */
  videoPost: RedditVideoPostDraft;
  /** No carousel (#7481). */
  carouselCards: RedditCarouselCardDraft[];
  conversionEvent: RedditConversionEvent;
  customAudiences: RedditCustomAudiencesDraft;
  targetingExclusions: RedditTargetingExclusionsDraft;
  subCountryGeoTargets: string[];
  excludedSubCountryGeoTargets: string[];
  /** No picked names (D24). */
  targetingSearchNames: Record<string, string>;
  /** Every gender, every language, any time (#6108 row 9). */
  demographics: RedditDemographicsDraft;
  /** No target cost or cost cap (D11). */
  bidStrategy: RedditBidStrategyDraft;
  delivery: RedditDeliveryDraft;
  /** Comments off, no display URL and Reddit's default attribution window (#7477). */
  postOptions: RedditPostOptionsDraft;
  /** No third-party trackers (D14). */
  eventTrackers: RedditEventTracker[];
  /** No negative keywords (cs#901). */
  negativeKeywords: string[];
  /** Per-ad-group budgets off (cs#902). */
  adGroupBudgets: RedditAdGroupBudgetsDraft;
  /** No spend cap (cs#902). */
  spendCapUsd: number | null;
  budgetUsd: number;
}

/** What a restored draft does to the Meta image: values to set, and at most one upload step for the component to run. */
export interface MetaImageDraftRestore {
  imageUrl?: string;
  asset?: { id: string; name: string; briefId: string };
  /** Show a failed upload, as the draft recorded it. */
  failedUpload?: { message: string; briefId: string };
  /** Resume an upload the draft recorded as still running. */
  pendingUpload?: { name: string; briefId: string };
}

/** The two custom-audience lists of {@link MetaAudienceTargeting}. */
export type MetaCustomAudienceListKey = 'customAudiences' | 'excludedCustomAudiences';

/** One custom-audience list as the Implement tab renders it. */
export interface MetaCustomAudienceListView {
  key: MetaCustomAudienceListKey;
  label: string;
}

/** One custom audience as a picker row or a chip: its id and the label it is shown with. */
export interface MetaCustomAudienceChipView {
  id: string;
  label: string;
}

/** One custom-audience list with its current picks, as the Meta targeting component renders it. */
export interface MetaCustomAudienceListState extends MetaCustomAudienceListView {
  /** The box's label, with the count against the cap. */
  heading: string;
  chips: MetaCustomAudienceChipView[];
}

/** Why part of `metaConfig` cannot be sent: the field it names (`metaConfig.targeting.ageMin`, `metaConfig.callToAction`, ...) and a sentence. */
export interface MetaConfigRefusal {
  field: string;
  message: string;
}

/** One custom audience on the Meta ad account a create uses, camel-cased from campaign-service's `meta-custom-audience`. */
export interface MetaCustomAudienceOption {
  id: string;
  name: string;
  /** Meta's kind, verbatim (CUSTOM, WEBSITE, LOOKALIKE, ...). */
  subtype: string;
  description: string | null;
  approximateCountLowerBound: number | null;
  approximateCountUpperBound: number | null;
}

/** The custom-audience read: the ad account, its audiences sorted by name, and whether more matched than were returned. */
export interface MetaCustomAudiencesResult {
  accountId: string;
  audiences: MetaCustomAudienceOption[];
  truncated: boolean;
}

/** One custom audience on the Reddit ad account a create uses (#6108 row 1), camel-cased from campaign-service's `reddit-ads-custom-audience`. */
export interface RedditCustomAudienceOption {
  id: string;
  name: string;
  /** Reddit's type, verbatim (CUSTOMER_LIST, LOOKALIKE, PIXEL_RETARGETING, ...); empty when Reddit sent none. */
  type: string;
  /** Reddit's processing status, verbatim (VALID, PENDING, ...); every status is listed. */
  status: string;
  /** Reddit's estimated matched-user bounds; `null` when Reddit sent none, which is not a size of 0. */
  sizeLower: number | null;
  sizeUpper: number | null;
}

/** The Reddit custom-audience read: the ad account, its audiences sorted by name, and whether Reddit had more pages. */
export interface RedditCustomAudiencesResult {
  accountId: string;
  audiences: RedditCustomAudienceOption[];
  truncated: boolean;
}

/** A Reddit ad placement (`REDDIT_PLACEMENTS`, #6108 row 5). */
export type RedditPlacement = (typeof REDDIT_PLACEMENTS)[number];

/** A Reddit device platform (`REDDIT_DEVICE_PLATFORMS`, #6108 row 5). `ALL` is not one: omit the list for every device. */
export type RedditDevicePlatform = (typeof REDDIT_DEVICE_PLATFORMS)[number];

/** How a Reddit budget is spent (`REDDIT_BUDGET_TYPES`, #6108 row 5): over the flight or per day. */
export type RedditBudgetType = (typeof REDDIT_BUDGET_TYPES)[number];

/** A Reddit gender target (`REDDIT_GENDERS`, #6108 row 9). Omit `redditConfig.gender` for every gender. */
export type RedditGender = (typeof REDDIT_GENDERS)[number];

/** A Reddit language target, an upper-case ISO 639-1 code (`REDDIT_LANGUAGES`, #6108 row 9). */
export type RedditLanguage = (typeof REDDIT_LANGUAGES)[number];

/**
 * One recurring weekly delivery window of `redditConfig.schedule` (#6108 row 9): days 0 (Sunday) to 6 (Saturday), hours
 * 0 to 23, every field required. A window may wrap the week and may overlap another, but may not start where it ends or
 * repeat another exactly.
 */
export interface RedditScheduleWindow {
  startDay: number;
  startHour: number;
  endDay: number;
  endHour: number;
}

/** One field of a {@link RedditScheduleWindow} (`REDDIT_SCHEDULE_WINDOW_KEYS`). */
export type RedditScheduleWindowKey = keyof RedditScheduleWindow;

/** One day or hour a schedule window's select offers (#6108 row 9): the number as text, and how it reads. */
export interface RedditScheduleOption {
  value: string;
  label: string;
}

/**
 * The Reddit gender, language and dayparting choices on the Implement tab (#6108 row 9), kept whatever the capability
 * says; only the request is gated (`redditDemographicsField`). Each starts on its default, which sends nothing.
 */
export interface RedditDemographicsDraft {
  /** `''` targets every gender. */
  gender: RedditGender | '';
  /** Empty targets every language. */
  languages: RedditLanguage[];
  /** Empty runs the ads at any time. */
  schedule: RedditScheduleWindow[];
}

/** The `redditConfig` keys the gender, language and dayparting choices add to a create (#6108 row 9), each only when set. */
export type RedditDemographicsField = Pick<RedditCampaignCreateRequest, 'gender' | 'languages' | 'schedule'>;

/**
 * Why Create is held for Reddit gender, language or dayparting choices the draft holds but the request cannot carry
 * (#6108 row 9), as `CampaignRedditTargetingExclusionsBlock` is for exclusions. `restricted` when the deployment says no
 * (`redditDemographicsEnabled === false`), and the capability read's own states while it is unanswered.
 */
export interface CampaignRedditDemographicsBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'restricted';
  message: string;
}

/** The state `redditDemographicsBlock` (`campaign-reddit-demographics.utils.ts`) reads, as plain values. */
export interface RedditDemographicsBlockInput {
  demographics: RedditDemographicsDraft;
  enabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** One conversion pixel on the Reddit ad account, for the `conversionPixelId` picker (#6108 row 5). */
export interface RedditPixelOption {
  id: string;
  /** Reddit's display name; may be empty. Not an identifier. */
  name: string;
  /** The Reddit business that owns the pixel, when Reddit sent one. */
  businessId?: string;
}

/** The Reddit pixel read (#6108 row 5): the ad account, its pixels, how many, and whether Reddit had more pages. */
export interface RedditPixelsResult {
  accountId: string;
  pixels: RedditPixelOption[];
  pixelCount: number;
  truncated: boolean;
}

/**
 * The Reddit delivery choices as the Implement tab holds them (#6108 row 5): how the budget is spent, where and on which
 * devices the ads run, and whether Reddit may widen the audience. Every value is campaign-service's default until changed.
 */
export interface RedditDeliveryDraft {
  budgetType: RedditBudgetType;
  placements: RedditPlacement[];
  platforms: RedditDevicePlatform[];
  expandTargeting: boolean;
}

/** The two capabilities the Reddit delivery choices answer to (#6108 row 5); `null` is unanswered, read as no. */
export interface RedditDeliveryCapabilities {
  /** `CampaignListResult.redditPlacementsEnabled`: placements, devices and expansion. */
  placements: boolean | null;
  /** `CampaignListResult.redditBudgetTypeEnabled`: the budget type. */
  budgetType: boolean | null;
}

/** A Reddit attribution window (`REDDIT_ATTRIBUTION_WINDOWS`, #7477). */
export type RedditAttributionWindow = (typeof REDDIT_ATTRIBUTION_WINDOWS)[number];

/** A Reddit traffic objective's optimization goal (`REDDIT_TRAFFIC_GOALS`, #7560). */
export type RedditTrafficGoal = (typeof REDDIT_TRAFFIC_GOALS)[number];

/** The Reddit post options as the Implement tab holds them (#7477). Every value is campaign-service's default until changed. */
export interface RedditPostOptionsDraft {
  allowComments: boolean;
  displayUrl: string;
  attributionWindow: RedditAttributionWindow;
}

/** The capabilities the Reddit post options answer to (#7477); `null` is unanswered, read as no. */
export interface RedditPostOptionsCapabilities {
  allowComments: boolean | null;
  displayUrl: boolean | null;
  attributionWindow: boolean | null;
}

/** The budget choices a Reddit spend cap depends on (`redditSpendCapDraftRefusal`), as the create sends them, and which the tab offers. */
export interface RedditSpendCapBudget {
  budgetType: RedditBudgetType;
  /** Whether the create sends per-ad-group budgets (`redditAdGroupBudgetsField`). */
  adGroupBudgets: boolean;
  dailyOffered: boolean;
  adGroupBudgetsOffered: boolean;
}

/** What the Reddit post options depend on elsewhere in the Reddit section (#7477): the existing post, and the objective. */
export interface RedditPostOptionsContext {
  postUrl: string;
  objective: RedditObjective;
}

/** Which Reddit post options the Implement tab offers (#7477, `redditPostOptionsOffered`). */
export interface RedditPostOptionsOffered {
  allowComments: boolean;
  displayUrl: boolean;
  attributionWindow: boolean;
}

/** The `redditConfig` keys a Reddit create carries for the post options (#7477); each omitted at its default. */
export type RedditPostOptionsField = Pick<RedditCampaignCreateRequest, 'allowComments' | 'displayUrl' | 'attributionWindow'>;

/** When a Reddit third-party tracker is called (`REDDIT_EVENT_TRACKER_TYPES`, D14): on a click, or on an impression. */
export type RedditEventTrackerType = (typeof REDDIT_EVENT_TRACKER_TYPES)[number];

/** One Reddit third-party tracker (D14): the event that calls it, and its https URL. */
export interface RedditEventTracker {
  type: RedditEventTrackerType;
  url: string;
}

/** One Reddit negative keyword as a create sends it (cs#901): its text, and always the `Broad` match type. */
export interface RedditNegativeKeyword {
  text: string;
  matchType: string;
}

/** An `adGroupBudgets` key (`REDDIT_ADGROUP_BUDGET_KEYS`, cs#902). */
export type RedditAdGroupBudgetKey = (typeof REDDIT_ADGROUP_BUDGET_KEYS)[number];

/** Reddit per-ad-group budgets as a create sends them (cs#902), in the ad account's currency: split keys or `adGroup`. */
export type RedditAdGroupBudgets = Partial<Record<RedditAdGroupBudgetKey, number>>;

/**
 * The Implement tab's per-ad-group budgets (cs#902): whether campaign budget optimization is turned off, and the
 * communities ad group's share of the budget on a split create (the keywords ad group gets the rest); `null` until set.
 */
export interface RedditAdGroupBudgetsDraft {
  enabled: boolean;
  communitiesUsd: number | null;
}

/** What decides the per-ad-group budgets a create sends and whether Create is held for them (cs#902). */
export interface RedditAdGroupBudgetsContext {
  /** `CampaignListResult.redditAdGroupBudgetsEnabled`: `null` until answered. */
  enabled: boolean | null;
  /** Whether the create makes the split Communities and Keywords ad groups (`redditSplitsAdGroups`). */
  split: boolean;
  budgetUsd: number;
}

/** The create choices per-ad-group budgets cannot be sent with (cs#902), as the request carries them. */
export type RedditAdGroupBudgetsConflictInput = Pick<RedditCampaignCreateRequest, 'attributionWindow' | 'schedule'> & {
  bidding?: { strategy?: string };
};

/** The flight a per-ad-group budget must clear Reddit's $5 daily floor over (cs#902), as `redditBudgetFloorWarning` reads it. */
export interface RedditAdGroupBudgetsFlight {
  budgetType: RedditBudgetType;
  startDate: string;
  endDate: string;
  nowMs: number;
}

/** The `redditConfig` keys a Reddit create carries for the delivery choices (#6108 row 5); each omitted at its default. */
export type RedditDeliveryField = Pick<RedditCampaignCreateRequest, 'placements' | 'platforms' | 'expandTargeting' | 'budgetType'>;

/** One placement or device checkbox (#6108 row 5); `locked` when it is the last one ticked, which must stay ticked. */
export interface RedditDeliveryOptionView<T extends string> {
  value: T;
  label: string;
  on: boolean;
  locked: boolean;
}

/** The Reddit budget box's label and hint (#6108 row 5). */
export interface RedditBudgetCopy {
  label: string;
  hint: string;
}

/** The Reddit pixel read as the picker holds it (#6108 row 5). */
export interface RedditPixelPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  pixels: RedditPixelOption[];
  truncated: boolean;
  /** Why the list cannot be offered, shown with the typed-id box; `null` once read. */
  reason: string | null;
}

/** What the Reddit pixel picker shows (#6108 row 5): a select over the read list, or the typed-id box with why. */
export interface RedditPixelPickerView {
  mode: 'loading' | 'select' | 'text';
  choices: { value: string; label: string }[];
  /** A held id the list does not hold (typed earlier, or restored), kept as its own option so it stays visible. */
  heldIdUnlisted: boolean;
  /** The line under the control, or `null`. */
  note: string | null;
}

/** The two Reddit custom-audience lists, keyed as `redditConfig` spells them (`REDDIT_CUSTOM_AUDIENCE_KEYS`). */
export type RedditCustomAudienceListKey = 'customAudienceIds' | 'excludedCustomAudienceIds';

/** The two Reddit targeting exclusion lists, keyed as `redditConfig` spells them (`REDDIT_TARGETING_EXCLUSION_KEYS`, #6108 row 3). */
export type RedditTargetingExclusionKey = 'excludedSubreddits' | 'excludedGeoTargets';

/** The two Reddit targeting lists the Implement tab can edit once campaign-service resolves them (#6108 row 4). */
export type RedditTargetingListKey = 'subreddits' | 'interests';

/** The Reddit subreddits and interests as the Implement tab holds them once edited (#6108 row 4). */
export type RedditTargetingListsDraft = Record<RedditTargetingListKey, string[]>;

/** One editable Reddit targeting list as the Implement tab renders it (#6108 row 4). */
export interface RedditTargetingListView {
  key: RedditTargetingListKey;
  label: string;
  placeholder: string;
}

/** One editable Reddit targeting list with its entries: the box's label with the count against the cap, and the chips (`id` is the entry as held). */
export interface RedditTargetingListState extends RedditTargetingListView {
  heading: string;
  chips: MetaCustomAudienceChipView[];
}

/** The Reddit targeting exclusions the Implement tab holds (#6108 row 3): subreddit names without `r/`, and country codes. */
export type RedditTargetingExclusionsDraft = Record<RedditTargetingExclusionKey, string[]>;

/** One Reddit targeting exclusion list as the Implement tab renders it. */
export interface RedditTargetingExclusionListView {
  key: RedditTargetingExclusionKey;
  label: string;
  placeholder: string;
  emptyText: string;
}

/** One Reddit targeting exclusion list with its entries: the box's label with the count against the cap, and the chips. */
export interface RedditTargetingExclusionListState extends RedditTargetingExclusionListView {
  heading: string;
  chips: MetaCustomAudienceChipView[];
}

/**
 * The targeting a create sends, which the exclusions must not overlap: the subreddits and the geo targets as sent, and
 * the sub-country locations when sent (#6108 row 7), which replace the US default an empty geo list would otherwise mean.
 */
export interface RedditTargetedLists {
  subreddits: string[];
  geoTargets: string[];
  subCountryGeoTargets?: string[];
}

/**
 * Why Create is held for Reddit exclusions the draft holds but the request cannot carry (#6108 row 3). `restricted` when
 * the deployment says no (`redditTargetingExclusionsEnabled === false`), and the capability read's own states while it
 * is unanswered.
 */
export interface CampaignRedditTargetingExclusionsBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'restricted';
  message: string;
}

/** The state `redditTargetingExclusionsBlock` (`campaign-reddit-targeting-exclusions.utils.ts`) reads, as plain values. */
export interface RedditTargetingExclusionsBlockInput {
  exclusions: RedditTargetingExclusionsDraft;
  enabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** The Reddit custom audiences the Implement tab holds (#6108 row 1): the ids to target and to exclude, as picked or typed. */
export type RedditCustomAudiencesDraft = Record<RedditCustomAudienceListKey, string[]>;

/** One Reddit custom-audience list as the Implement tab renders it. */
export interface RedditCustomAudienceListView {
  key: RedditCustomAudienceListKey;
  label: string;
}

/** One Reddit custom-audience list with its current picks: the box's label with the count against the cap, and the chips. */
export interface RedditCustomAudienceListState extends RedditCustomAudienceListView {
  heading: string;
  chips: MetaCustomAudienceChipView[];
}

/** Where the Reddit custom-audience picker stands; `unavailable` carries the sentence the typed boxes are offered with. */
export interface RedditCustomAudiencePickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  audiences: RedditCustomAudienceOption[];
  truncated: boolean;
  reason: string | null;
}

/**
 * Why Create is held for Reddit custom audiences the draft holds but the request cannot carry (#6108 row 1).
 * `restricted` when the answer is no (`redditCustomAudiencesEnabled === false`: the deployment or the caller's
 * `global_marketing_ops`, one answer), and the capability read's own states while it is unanswered.
 */
export interface CampaignRedditCustomAudiencesBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'restricted';
  message: string;
}

/** The state `redditCustomAudiencesBlock` (`campaign-reddit-custom-audiences.utils.ts`) reads, as plain values. */
export interface RedditCustomAudiencesBlockInput {
  audiences: RedditCustomAudiencesDraft;
  enabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** One Instant Form of the Page a Meta create uses (#5940). Only an ACTIVE form passes a create. */
export interface MetaLeadFormOption {
  id: string;
  name: string;
  /** Meta's status, verbatim (ACTIVE, ARCHIVED, DELETED, DRAFT, ...). */
  status: string;
}

/** The lead form read: the Facebook Page the forms were read from, and its forms sorted by name. */
export interface MetaLeadFormsResult {
  pageId: string;
  forms: MetaLeadFormOption[];
}

/** One row of the Implement tab's lead form picker (#5940): only an ACTIVE form with a valid id can be picked. */
export interface MetaLeadFormChoice {
  value: string;
  label: string;
  disabled: boolean;
}

/** Where the lead form picker stands; `unavailable` carries the sentence the typed form id box is offered with. */
export interface MetaLeadFormPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  choices: MetaLeadFormChoice[];
  reason: string | null;
}

/**
 * How the Implement tab's foundation changed (#6107): `resolved` when it first becomes known (from `''`), which
 * restores what a draft held for it; `switched` when it changes from one foundation to another, which resets the
 * foundation-scoped Meta choices; `same` otherwise.
 */
export type MetaFoundationChange = 'resolved' | 'switched' | 'same';

/** What a saved Implement-tab draft restores for the Meta lead form (#5940); `leadFormId` `null` keeps the current one. */
export interface MetaLeadFormRestore {
  objective: MetaObjective;
  leadFormId: string | null;
}
/** What the lead form picker shows once the forms are read (#5940). */
export interface MetaLeadFormPickerView {
  /** The Page has no forms: show the empty text. */
  empty: boolean;
  /** Show the select: there are forms, or a held id the list does not show. */
  select: boolean;
  /** The held id is not in the list, so it gets its own option. */
  heldIdUnlisted: boolean;
}
/** What the Implement tab's lead form check reads: the Meta draft as the screen holds it (#5940). */
export interface MetaLeadFormDraft {
  /** Whether this caller may send a lead form: `CampaignListResult.metaLeadFormsEnabled` is an explicit yes. */
  leadFormsEnabled: boolean;
  objective: MetaObjective;
  /** The picked or typed form id; blank is none. */
  leadFormId: string;
  manualBidding: boolean;
  /** The chosen call to action; absent or blank is "Not set". */
  callToAction?: string;
  /** Whether a custom conversion (#7979), a phone number (#7984) or a conversion event (#8095, `metaWebsiteLeadsChosen`) takes the form's place. */
  formReplaced?: boolean;
  /** Whether a conversion event is offered in the form's place (#8095), so the message names it. */
  websiteLeadsOffered?: boolean;
  /** `false` when the ads can't carry a form (a carousel), so the message doesn't ask for one. Absent is `true`. */
  formTaken?: boolean;
}

/** The Meta create controls of #7418 (brief E7 and E8), each a `metaConfig` key of its own. */
/** Where the capability check stands for a held #7418 control: running, impossible until the brief is saved, or failed. */
export type MetaCreateControlsCheck = 'pending' | 'unsaved' | 'failed';

export type MetaCreateControlKey =
  | 'spendCap'
  | 'brandSafety'
  | 'advantageCreative'
  | 'advantagePlacements'
  | 'campaignBudget'
  | 'advantagePlus'
  | 'specialAdCategories'
  | 'valueBidding'
  | 'customConversionId'
  | 'dynamicCreative'
  | 'boostPost'
  | 'boostInstagramMedia'
  | 'messageApp'
  | 'callPhoneNumber'
  | 'partnerPageId'
  | 'partnerInstagramUserId'
  | 'costCap'
  | 'morePlacements'
  | 'storyImageUrl'
  | 'storyImageAssetId'
  | 'adSets';
/** A Meta placement offered beyond the main ones (#7990), as `metaConfig.placements` spells it. */
export type MetaMorePlacement =
  | 'facebookRightColumn'
  | 'facebookMarketplace'
  | 'facebookVideoFeeds'
  | 'facebookSearch'
  | 'facebookInstreamVideo'
  | 'facebookReelsOverlay'
  | 'facebookProfileFeed'
  | 'facebookNotification'
  | 'instagramExploreHome'
  | 'instagramProfileFeed'
  | 'instagramSearch'
  | 'instagramProfileReels'
  | 'threadsFeed';
/** One of them as the Implement tab shows it. `needs` is the main placement Meta accepts it only with. */
export interface MetaMorePlacementView {
  value: MetaMorePlacement;
  label: string;
  needs?: 'facebookFeed' | 'instagramFeed';
}
/** Whether this deployment sends each #7418 control: `CampaignListResult.metaSpendCapEnabled` and its siblings. `null` is unanswered. */
export type MetaCreateControlsEnabled = Record<MetaCreateControlKey, boolean | null>;
/** Every Meta create capability #7418 adds, read together from `CampaignListResult`: the controls and the pixel list. */
export interface MetaCreateCapabilities extends MetaCreateControlsEnabled {
  pixelList: boolean | null;
  /** The Instagram account list (#8104). */
  instagramAccountList: boolean | null;
  /** The audience estimate (#8105). */
  audienceEstimate: boolean | null;
}
/** A Meta brand-safety tier: in-content (Facebook in-stream and Reels), Audience Network, or feeds. */
export type MetaBrandSafetyTier = 'FACEBOOK' | 'AN' | 'FEED';
/** A Meta content filter level: Expanded, Moderate or Limited inventory. */
export type MetaBrandSafetyLevel = 'RELAXED' | 'STANDARD' | 'STRICT';
/** A Meta special ad category campaign-service takes. */
export type MetaSpecialAdCategory = 'HOUSING' | 'EMPLOYMENT' | 'FINANCIAL_PRODUCTS_SERVICES';
/** `metaConfig.valueBidding`: `minRoas` is a ratio, so 2 asks for two units of purchase value per unit spent. Absent is no minimum. */
export interface MetaValueBidding {
  minRoas?: number;
}
/** One brand-safety tier as the Implement tab shows it. */
export interface MetaBrandSafetyTierView {
  tier: MetaBrandSafetyTier;
  label: string;
  hint: string;
}
/** `metaConfig.brandSafety` as campaign-service takes it (#848): `<TIER>_<LEVEL>` values, at most one per tier, and block list ids. */
export interface MetaBrandSafety {
  contentFilterLevels?: string[];
  excludedPublisherListIds?: string[];
}
/** The #7418 fields a Meta create sends: only the ones set, each only on its explicit yes. */
export type MetaCreateControls = Pick<MetaCampaignCreateRequest, MetaCreateControlKey>;
/** The rest of a Meta create that the controls' rules read: what a campaign budget, an Advantage+ campaign, a special ad category, value bidding, dynamic creative, a promoted post, a chat app, a phone number, a partner, a cost per result goal, more placements or a Stories image depends on. */
export type MetaCreateControlsContext = Partial<
  Pick<
    MetaCampaignCreateRequest,
    | 'objective'
    | 'adSchedule'
    | 'frequencyCap'
    | 'targeting'
    | 'leadFormId'
    | 'conversionEvent'
    | 'bidding'
    | 'variants'
    | 'format'
    | 'callToAction'
    | 'placements'
    | 'instagramUserId'
    | 'geoTargets'
    | 'budgetUsd'
  >
>;
/** One of several Meta ad sets as typed on the Implement tab (#7998): the budget as text, the countries as codes with commas or spaces between. */
export interface MetaAdSetDraft {
  /** Tells this ad set from the others on the page, whatever is removed; never sent. */
  key: number;
  name: string;
  budget: string;
  countries: string;
  /** An audience of its own (#8034), in place of the tab's; absent for the tab's. */
  audience?: MetaAdSetAudienceDraft;
}
/** One ad set's own audience as edited (#8034). Region and city picks are never in it: each ad set names its countries. */
export interface MetaAdSetAudienceDraft {
  targeting: MetaAudienceTargetingDraft;
  picks: MetaDetailedTargetingPicks;
}
/**
 * What is known of the parts of an own audience (#8034) this deployment, and for custom audiences this caller, may send: the tab's
 * own answers, `null` while unanswered, and what the audience blocks need to say why.
 */
export type MetaAdSetAudienceOffer = Omit<MetaAudienceTargetingBlockInput, 'targeting'> & { detailedEnabled: MetaDetailedTargetingEnabled };
/** The #7418 controls as the Implement tab holds them. Every value starts empty, which sends nothing. */
export interface MetaCreateControlsDraft {
  /** The spend cap as typed; blank is none. */
  spendCap: string;
  /** The content filter level picked on each tier; an absent tier is "Not set". */
  contentFilterLevels: Partial<Record<MetaBrandSafetyTier, MetaBrandSafetyLevel>>;
  /** The Publisher Block List ids picked, in the order picked. */
  excludedPublisherListIds: string[];
  /** Advantage+ creative: off (opted out) unless turned on. */
  advantageCreative: boolean;
  /** Advantage+ placements (#7972): off, so the placements ticked are used, unless turned on. */
  advantagePlacements: boolean;
  /** Advantage campaign budget (#7973): off, so the ad set holds the budget, unless turned on. */
  campaignBudget: boolean;
  /** Advantage+ sales or leads (#7974): off, so the settings are not held to Meta's list, unless turned on. */
  advantagePlus: boolean;
  /** Special ad categories (#7975): none. */
  specialAdCategories: string[];
  /** Value bidding (#7976): off, so the ad set aims for the most conversions, unless turned on. */
  valueBidding: boolean;
  /** The minimum ROAS as typed; read only while `valueBidding` is on. */
  minRoas: string;
  /** The custom conversion picked (#7979); blank is none. */
  customConversionId: string;
  /** Dynamic creative (#7980): off, so each variant is an ad of its own, unless turned on. */
  dynamicCreative: boolean;
  /** The Page post to promote as typed (#7981); blank is none. */
  boostPost: string;
  /** The Instagram post to promote as typed (#7988); blank is none. */
  boostInstagramMedia: string;
  /** The app the ads open a chat in (#7982); blank is none, so they lead to the registration page. */
  messageApp: MetaMessageApp | '';
  /** The number the ads call as typed (#7984); blank is none. */
  callPhoneNumber: string;
  /** The partner's Facebook Page and Instagram account as typed (#7985); blank is none. */
  partnerPageId: string;
  partnerInstagramUserId: string;
  /** The cost per result goal as typed (#7989); blank is none. */
  costCap: string;
  /** The placements picked beyond the main ones (#7990): none. */
  morePlacements: string[];
  /** The Stories image's address as typed (#7991); blank is none. */
  storyImageUrl: string;
  /** The Stories image picked from the brief's stored ones (#7992); blank is none. */
  storyImageAssetId: string;
  /** The campaign's several ad sets (#7998): none, so it has the one the rest of the form describes. */
  adSets: MetaAdSetDraft[];
}

/** One pixel of the Meta ad account (#7418, brief E6), camel-cased from campaign-service's `meta-pixel`. */
export interface MetaPixelOption {
  id: string;
  /** The name in Events Manager; may be empty. Not an identifier. */
  name: string;
  /** When the pixel last fired, in UTC; absent for a pixel that never fired. */
  lastFiredTime?: string;
}
/** The Meta pixel read (`GET /api/campaigns/meta/pixels`): the ad account, its pixels and how many. */
export interface MetaPixelsResult {
  accountId: string;
  pixels: MetaPixelOption[];
  pixelCount: number;
}
/** Where the Meta pixel picker stands; `unavailable` carries why the typed box is offered instead. */
export interface MetaPixelPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  pixels: MetaPixelOption[];
  reason: string | null;
}
/** What the Meta pixel picker shows: a select over the read list, or the typed-id box with why. */
export interface MetaPixelPickerView {
  mode: 'loading' | 'select' | 'text';
  choices: { value: string; label: string }[];
  /** A held id the list does not hold (typed earlier, or restored), kept as its own option so it stays visible. */
  heldIdUnlisted: boolean;
  /** The line under the control, or `null`. */
  note: string | null;
}

/** One Instagram account of the Meta ad account (#8104). */
export interface MetaInstagramAccountOption {
  id: string;
  /** The account's username; may be empty. Not an identifier. */
  username: string;
}
/** The Meta Instagram account read (`GET /api/campaigns/meta/instagram-accounts`). */
export interface MetaInstagramAccountsResult {
  accountId: string;
  instagramAccounts: MetaInstagramAccountOption[];
}
/** Where the Instagram account picker stands; `unavailable` carries why the typed box is offered instead. */
export interface MetaInstagramPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  accounts: MetaInstagramAccountOption[];
  reason: string | null;
}
/** What the Instagram account picker shows: a select over the read list, or the typed-id box with why. */
export interface MetaInstagramPickerView {
  mode: 'loading' | 'select' | 'text';
  choices: { value: string; label: string }[];
  /** The line beside the typed box, or `null`. */
  note: string | null;
  /** Whether the typed box can be left for the list. */
  canList: boolean;
}

/** A request body as the Meta create's checks read it: a create's, or an estimate's (#8105), which carries only part of `metaConfig`. */
export interface MetaConfigBody {
  metaConfig?: Partial<MetaCampaignCreateRequest>;
}
/** The part of a Meta create an audience estimate is made from (#8105), as the page sends it. */
export type MetaAudienceEstimateConfig = Partial<Pick<MetaCampaignCreateRequest, (typeof META_AUDIENCE_ESTIMATE_REQUEST_KEYS)[number]>>;
/** Meta's audience estimate (`POST /api/campaigns/meta/audience-estimate`): a size only when `available`. */
export type MetaAudienceEstimate =
  | { status: 'available'; lower: number; upper: number; countries: string[] }
  | { status: 'not_ready' | 'unavailable'; countries: string[] };
/** Where the estimate panel stands; `key` is the audience it was asked for. */
export type MetaAudienceEstimateState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; key: string; estimate: MetaAudienceEstimate };

/** One Publisher Block List of the Meta ad account (#7418, brief E7). */
export interface MetaPublisherBlockListOption {
  id: string;
  /** The block list's name; may be empty. Not an identifier. */
  name: string;
}
/** The Meta block list read (`GET /api/campaigns/meta/publisher-block-lists`). */
export interface MetaPublisherBlockListsResult {
  accountId: string;
  blockLists: MetaPublisherBlockListOption[];
  blockListCount: number;
}
/** One custom conversion of the Meta ad account a new campaign may optimize for (#7978). */
export interface MetaCustomConversionOption {
  id: string;
  /** The custom conversion's name; may be empty. Not an identifier. */
  name: string;
  /** The event it counts as, in Meta's own words, e.g. `COMPLETE_REGISTRATION`. Absent when Meta sent none. */
  eventType?: string;
}
/** The Meta custom conversion read (`GET /api/campaigns/meta/custom-conversions`). */
export interface MetaCustomConversionsResult {
  accountId: string;
  customConversions: MetaCustomConversionOption[];
}
/** Where the Meta custom conversion picker stands; `unavailable` carries why. */
export interface MetaCustomConversionPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  customConversions: MetaCustomConversionOption[];
  reason: string | null;
}
/** What the custom conversion picker shows: a select over the read list (a held id it lacks kept as its own option), or why not. */
export interface MetaCustomConversionPickerView {
  mode: 'loading' | 'select' | 'note';
  choices: { value: string; label: string }[];
  note: string | null;
}
/** Where the Meta block list picker stands; `unavailable` carries why. */
export interface MetaPublisherBlockListPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  blockLists: MetaPublisherBlockListOption[];
  reason: string | null;
}
/** What the block list picker shows: a multi-select over the read list (held ids it lacks kept as their own options), or why not. */
export interface MetaPublisherBlockListPickerView {
  mode: 'loading' | 'select' | 'note';
  choices: { value: string; label: string }[];
  note: string | null;
}

/** Where the Meta custom-audience picker stands; `unavailable` carries the sentence the typed boxes are offered with. */
export interface MetaCustomAudiencePickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  audiences: MetaCustomAudienceOption[];
  truncated: boolean;
  reason: string | null;
}

export interface MetaCampaignCreateResult {
  platform: 'meta-ads';
  campaignName: string;
  campaignId: string;
  adSetName: string;
  adSetId: string;
  adCount: number;
  metaUrl: string;
  steps: string[];
}

// ---------------------------------------------------------------------------
// Microsoft Ads — Campaign Creation
// ---------------------------------------------------------------------------

/**
 * One positive Search keyword attached to the created ad group.
 *
 * `matchType` reuses the SAME PascalCase vocabulary as `CampaignKeyword.matchType`
 * ('Exact' | 'Phrase' | 'Broad') rather than Google's SCREAMING_CASE, matching
 * `microsoftKeywordConfig` upstream (`internal/dispatch/microsoft.go`). That is what lets the
 * brief's generated keywords feed this config without a translation step.
 */
export interface MicrosoftKeyword {
  text: string;
  matchType: CampaignKeyword['matchType'];
}

/**
 * Microsoft's per-platform config, typed to the FIVE fields `microsoftConfig` actually reads
 * (`internal/dispatch/microsoft.go:57-83`).
 *
 * Two of the five are load-bearing in the dispatcher's own words, and both failures are silent
 * at create time — which is why the UI blocks the submit rather than letting the campaign be
 * created and discovered broken later:
 *
 * - `keywords` — "Left empty, the campaign is created but can NEVER SERVE, and ToggleStatus
 *   refuses to activate it". Activation returns `ErrCampaignNotProvisioned` LOCALLY, without
 *   calling Microsoft, so the operator only finds out at launch.
 * - `geoTargets` — "Left EMPTY … Microsoft serves it EVERYWHERE once enabled". Uncontrolled
 *   spend, the same hazard Meta's section already guards.
 *
 * `budgetUsd` carries the legacy request's name here and is renamed to the `budget` key the
 * dispatcher reads by `buildMicrosoftConfig` — the same translation `buildMetaConfig` performs,
 * and for the same reason: passing it through unchanged leaves `budget` at its zero value, which
 * the client rejects during dispatch.
 *
 * KNOWN GAP (LFXV2-3251, shared with Google Ads and Meta): the budget is whole units of the ad
 * ACCOUNT's currency with no FX conversion, and it is a DAILY budget with no lifetime
 * alternative — unlike Meta and LinkedIn, which is why there is no `lifetimeBudget` here.
 */
export interface MicrosoftCampaignCreateRequest {
  eventName: string;
  eventSlug: string;
  registrationUrl: string;
  hsToken?: string;
  /** Daily budget, whole units of the account currency. Must be finite and > 0. */
  budgetUsd: number;
  /**
   * OPTIONAL flight start, `"YYYY-MM-DD"` — the same key and format as `metaConfig.startDate`.
   * campaign-service sets it on the Microsoft ad group (linuxfoundation/lfx-v2-campaign-service#409),
   * and either date may be sent alone. Sent ONLY when `CampaignListResult.microsoftScheduleEnabled`
   * is an explicit yes: an older service discards both keys and creates the campaign with NO flight,
   * which is why the create route refuses them while the capability is off. A malformed date fails
   * the platform job rather than the request.
   *
   * Without it the campaign is created PAUSED with no automatic stop, which is why the UI states
   * that rather than hiding it — see the note on the implementation tab's Microsoft section.
   */
  startDate?: string;
  /** OPTIONAL flight end, `"YYYY-MM-DD"`. Same rules as {@link startDate}. */
  endDate?: string;
  /** ISO 3166-1 alpha-2 codes. REQUIRED, >= 1 — see the interface note on uncontrolled spend. */
  geoTargets: string[];
  /** REQUIRED, >= 1 — see the interface note on unservable campaigns. */
  keywords: MicrosoftKeyword[];
  project?: string;
  /**
   * OPTIONAL ad-group max cost-per-click, whole units of the account currency. Omitted or zero
   * means unset, and Microsoft then applies the account-currency minimum — a documented,
   * serve-capable floor, so omitting it is safe.
   */
  cpcBid?: number;
  /**
   * OPTIONAL Microsoft `Campaign.TimeZone` enum value. Microsoft marks it deprecated but still
   * requires it on Add; the client supplies its default when empty.
   */
  timeZone?: string;
  /**
   * Optional bidding choice (#3299) — see {@link CampaignBiddingConfig}. When it is sent,
   * `cpcBid` is not: campaign-service refuses an automatic `bidding` beside any `cpcBid`, and a
   * manual one beside a different `cpcBid`.
   */
  bidding?: CampaignBiddingConfig;
  /**
   * OPTIONAL creative asset uploaded to the brief. At dispatch campaign-service uploads it to the ad
   * account's media library and attaches it to the campaign as an image ad extension. Refused
   * pre-create over 76,800 bytes or outside 40x20..2592x2048 pixels; its alt text defaults to the
   * event name.
   */
  imageAssetId?: string;
  /**
   * OPTIONAL campaign-level negative keywords (#7011), `{ text, matchType }` with matchType Exact or Phrase, at most 60,
   * each up to 100 characters. Sent ONLY when `CampaignListResult.microsoftNegativeKeywordsEnabled` is an explicit yes:
   * campaign-service refuses the list while its `MICROSOFT_CREATE_NEGATIVE_KEYWORDS_ENABLED` is off, and the create
   * route refuses it while the capability is off. Judged by `campaignCreateNegativeKeywordsRefusal`.
   */
  negativeKeywords?: CampaignNegativeKeywordInput[];
}

/**
 * X's per-platform config, typed to the wire: the `twitterConfig` campaign-service decodes
 * (`internal/dispatch/twitter.go`, `type twitterConfig`), less the two fields this app never sends.
 *
 * Unlike the Meta and Microsoft requests it carries the service's own field names, so the BFF's
 * `buildTwitterConfig` validates and projects rather than renames. What the wire does NOT have is
 * as load-bearing as what it does:
 *
 * - Geo only behind a capability. `geoTargets` is sent only while `twitterGeoTargetsEnabled` says
 *   campaign-service's `TWITTER_CREATE_TARGETING_ENABLED` is on (#7015). Without it the line item has
 *   no location targeting and can serve in every market X serves once enabled, and the Implement tab
 *   says so.
 * - No destination URL and no objective. The destination is the SAVED brief's registration URL,
 *   which campaign-service tags with UTM parameters and appends to the tweet; every campaign's
 *   objective is `WEBSITE_CLICKS`, optimized for website conversions only when `goal` says so (#7021).
 * - No `tweetId` / `asUserId`. This app always authors a new promoted-only (nullcast) tweet from
 *   `tweetText`, which never posts to the public timeline, and leaves the publishing handle to the
 *   connection: campaign-service prefers the connection's `as_user_id` over a caller's for exactly
 *   that reason.
 *
 * Every X campaign is created PAUSED (campaign and line item), so nothing spends until a human
 * enables it.
 */
export interface TwitterCampaignCreateRequest {
  /**
   * DAILY budget in the ad ACCOUNT's currency, not USD — sent as `daily_budget_amount_local_micro`,
   * with no FX conversion (the known gap LFXV2-3251 shares with Meta and Microsoft). Finite, at
   * least 1 and at most `TWITTER_MAX_BUDGET`.
   */
  budgetAmount: number;
  /**
   * Flight start, `"YYYY-MM-DD"`, REQUIRED. Sent to X as UTC midnight, which X requires to be in
   * the future (with five minutes' headroom), so today's date is always refused: the earliest
   * start is tomorrow, UTC.
   */
  startDate: string;
  /** Flight end, `"YYYY-MM-DD"`, REQUIRED and strictly after `startDate`. */
  endDate: string;
  /**
   * The authored tweet's copy, REQUIRED. campaign-service appends the UTM-tagged destination link
   * (unless the copy already carries it) and refuses the composed text above
   * `TWITTER_MAX_TWEET_WEIGHTED_CHARS` weighted characters, every link counting
   * `TWITTER_TCO_URL_WEIGHT`.
   */
  tweetText: string;
  /**
   * OPTIONAL creative asset uploaded to THIS brief, attached to the authored tweet as its image. At
   * most `TWITTER_IMAGE_MAX_BYTES`; refused at dispatch otherwise.
   */
  imageAssetId?: string;
  /**
   * OPTIONAL countries the line item targets (#7015), ISO 3166-1 alpha-2, at most `TWITTER_MAX_GEO_TARGETS`. Sent ONLY
   * when `CampaignListResult.twitterGeoTargetsEnabled` is an explicit yes: campaign-service refuses the list while its
   * `TWITTER_CREATE_TARGETING_ENABLED` is off, and the create route refuses it while the capability is off. Each code is
   * resolved against X's own country list before anything is created. Judged by `twitterGeoTargetsRefusal`.
   */
  geoTargets?: string[];
  /**
   * OPTIONAL `WEBSITE_CONVERSIONS` (#7021): the line item optimizes for the LF X account's web event tag rather than
   * website clicks. Sent ONLY while `CampaignListResult.twitterWebsiteConversions` is `on`; the create route refuses it
   * otherwise (`twitterGoalRefusal`) and checks `global_marketing_ops`, as campaign-service does for the tag.
   */
  goal?: typeof TWITTER_GOAL_WEBSITE_CONVERSIONS;
  /**
   * NEVER sent by the browser (#7021): the create route refuses it, and `buildTwitterConfig` fills it from the server's
   * `CAMPAIGN_TWITTER_WEB_EVENT_TAG` when `goal` is set. Declared so the BFF's projection to campaign-service names it.
   */
  primaryWebEventTag?: string;
  /**
   * Optional bidding choice (#3299) — see {@link CampaignBiddingConfig}. Omitted means X AUTO; a
   * manual bid must be at most `budgetAmount`, since X does not accept a line-item bid above its
   * campaign's daily budget.
   */
  bidding?: CampaignBiddingConfig;
}

// ---------------------------------------------------------------------------
// Meta Ads Monitoring
// ---------------------------------------------------------------------------

export type MetaPacingLabel = 'underspending' | 'normal' | 'constrained' | 'overspending';

export type MetaActionPriority = 'HIGH' | 'MED' | 'LOW';

export interface MetaCampaignMetrics {
  /**
   * Account-wide reads only (#6209): the project campaign-service records the campaign for, or `null`
   * when it was created outside LFX. ABSENT on a project-scoped read, whose rows are all the project's.
   */
  recordedProjectId?: string | null;
  campaignId: string;
  campaignName: string;
  status: string;
  totalBudget: number;
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  pacingPct: number;
  /**
   * ABSENT only on the campaign-service path, when `pacingUnknown` or `fetchFailed` is set: there
   * is no label to show, and campaign-service's placeholder ("normal") is not passed on.
   */
  pacingLabel?: MetaPacingLabel;
  startDate: string;
  endDate: string;
  /**
   * Set ONLY by the campaign-service monitor path (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`); the
   * legacy path never sets them. `pacingUnknown`: pacing could not be computed (no flight dates
   * or no usable budget), so `pacingPct` is a 0 placeholder. `fetchFailed`: this row's upstream
   * metrics could not be trusted, so its numbers are zero placeholders. `conversionsMeasured`:
   * false when the platform did not measure conversions, so `conversions` is a 0 placeholder,
   * not a measured zero.
   */
  pacingUnknown?: boolean;
  fetchFailed?: boolean;
  conversionsMeasured?: boolean;
  /**
   * Campaign-service path only (lfx-v2-campaign-service#919): the campaign's ad review, mapped by
   * `metaAdReviewFromWire`. ABSENT when campaign-service did not read it: the Monitor shows nothing. Named apart from Reddit's `adReview` so the two row types stay call-compatible.
   */
  metaAdReview?: MetaAdReview;
  /** Campaign-service path only (#919): Meta's effective status of the campaign, e.g. WITH_ISSUES. ABSENT when not sent. */
  effectiveStatus?: string;
}

/**
 * A Meta campaign's ad review (lfx-v2-campaign-service#919): campaign-service's `ads_rejected` (DISAPPROVED),
 * `ads_pending_review`, `ads_with_issues`, `ad_rejection_reasons` and `ad_issue_summaries`.
 */
export interface MetaAdReview {
  rejected: number;
  pendingReview: number;
  /** `null` when campaign-service did not send the count (a release before it read issues). */
  withIssues: number | null;
  /** Meta's reason names, verbatim and sorted. */
  rejectionReasons: string[];
  /** Meta's issue summaries, verbatim and sorted. */
  issueSummaries: string[];
}

export interface MetaAccountTotals {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  campaignCount: number;
  /** Campaign-service path only: false when no row measured conversions, so `conversions` is a 0 placeholder. */
  conversionsMeasured?: boolean;
}

export interface MetaActionItem {
  priority: MetaActionPriority;
  campaignName: string;
  issue: string;
  action: string;
}

export interface MetaAccountOption {
  key: string;
  label: string;
}

/**
 * One Google Ads account the project's own connection can reach, as `GET /api/campaigns/google/accounts`
 * answers it: the Meta/Reddit picker option shape. `key` is the upstream id verbatim (bare digits).
 */
export interface GoogleAdsAccountOption {
  key: string;
  label: string;
}

/**
 * One entry of a Monitor or Optimize ad-account picker (#7076): the account id sent as `accountKey` (empty for the
 * "Default account" entry, which names none), and its label. The Meta/Reddit/Google option shape.
 */
export interface MonitorAccountPickerOption {
  key: string;
  label: string;
}

/**
 * An Optimize action item with the project its campaign is managed under when that is another project (#7076), from
 * `campaignMonitorActionItemManagedElsewhere`. `null` keeps the item's suggested action; a project id withholds it.
 */
export type OptimizeActionItemView<T> = T & { managedUnder: string | null };

/** One Microsoft Ads or X panel of the Optimize tab (#7076): its ad-account picker and the action items of the picked account. */
export interface OptimizeReportBackedPanelState {
  options: MonitorAccountPickerOption[];
  selected: string;
  loading: boolean;
  data: ReportBackedMonitorResponse | null;
  error: string | null;
}

/** The two report-backed monitor panels (Microsoft Ads and X), which share one panel's code on Monitor and Optimize. */
export type ReportBackedMonitorPlatform = 'microsoft' | 'twitter';

/** One Microsoft/X panel of the Optimize tab, as it is rendered: its key, name and brand icon (#7076). */
export interface OptimizeReportBackedPanelDef {
  key: ReportBackedMonitorPlatform;
  label: string;
  icon: string;
  color: string;
}

/** One X Ads account the connection's credential can reach, in the same option shape. `key` is X's alphanumeric account id verbatim. */
export interface TwitterAdsAccountOption {
  key: string;
  label: string;
}

/** `GET /api/campaigns/twitter/create-capability`: the deployment-wide `canCreateTwitter` answer, with no brief. */
export interface TwitterCreateCapability {
  enabled: boolean;
}

/**
 * `GET /api/campaigns/twitter/accounts` (LFXV2-3319): which X ad account an X create will use, and
 * what the credential can reach.
 *
 * `twitterConfig` takes no account id: campaign-service creates under the account bound on the
 * project's X connection (`account_id`), and refuses the create with `ErrAccountNotSelected` when
 * that is empty. So `connection` is the answer that matters — `connected` names the account,
 * `no_account` is a create that will be refused, and `no_connection` means campaign-service falls
 * back to the LF system X connection. One case this cannot see: a campaign-service running with
 * `LFX_FORCE_SYSTEM_ADS_ACCOUNT` creates every paid campaign on the LF system connection whatever
 * the project's says, so the UI states the project connection's account and never blocks on it. `accounts` is `list-twitter-ads-accounts`, the choices an
 * administrator can bind the connection to.
 */
export interface TwitterAdsAccountsResult {
  accounts: TwitterAdsAccountOption[];
  connection: MonitorConnectionAccount;
}

/**
 * One Google Ads location, as `GET /api/campaigns/google/geo-targets` answers it: campaign-service's
 * suggestion in this app's camelCase vocabulary. `id` goes into `geoTargets` as-is.
 */
export interface GoogleAdsGeoTargetSuggestion {
  id: string;
  name: string;
  canonicalName: string;
  countryCode: string;
  targetType: string;
  status: string;
  reach?: number;
}

/** `GET /api/campaigns/google/geo-targets`. `truncated` says more locations matched than were returned. */
export interface GoogleAdsGeoTargetSearchResult {
  suggestions: GoogleAdsGeoTargetSuggestion[];
  truncated: boolean;
}

/** One excluded-location chip (#6554): the entry the request carries, and the text the chip shows. */
export interface GoogleGeoChipView {
  id: string;
  label: string;
}

/**
 * One row of a Google location picker on the Implement tab: a suggestion plus `disabled`, set when
 * the row cannot be picked again — in the targeted-locations picker because its id is already a
 * postal-code target, in the excluded-locations picker because it is already excluded.
 */
export interface GoogleAdsGeoTargetOption extends GoogleAdsGeoTargetSuggestion {
  disabled: boolean;
}

/**
 * Where the location picker's search stands. `failed` is a search that did not come back — not an
 * empty answer, which is `suggestions: []` with `failed: false`. `pending` is a search waiting out
 * its debounce or its request: its rows are already cleared, but "nothing matched" is not yet true.
 */
export interface GoogleAdsGeoTargetSearchState {
  suggestions: GoogleAdsGeoTargetSuggestion[];
  truncated: boolean;
  failed: boolean;
  pending: boolean;
}

/** Inputs for `createGoogleGeoSearchState`, the debounced search both Google location pickers share (#6554). */
export interface GoogleGeoSearchOptions {
  /** The picker's latest query text, already trimmed and cut to upstream's length. */
  query: Signal<string>;
  /** The active project; blank means no search. */
  projectSlug: Signal<string>;
  /** Whether the picker is offered at all. */
  available: Signal<boolean>;
  /** Runs one search for the project and query. */
  search: (projectSlug: string, query: string) => Observable<GoogleAdsGeoTargetSearchResult>;
}

/**
 * One enabled conversion action on the Google Ads account a create uses, as the Implement tab's
 * picker offers it (campaign-service `list-google-ads-conversion-actions`, camel-cased). `id` is the
 * short form `conversionActions` accepts and the one the picker writes; `name` and `category` are
 * labels only.
 */
export interface GoogleAdsConversionActionOption {
  id: string;
  resourceName: string;
  name: string;
  category: string;
  /**
   * Google's ConversionOrigin, such as WEBSITE (lfx-v2-campaign-service#770). An account goal is a
   * category and origin pair. Absent from a campaign-service that predates #770, and empty when
   * Google does not report it.
   */
  origin?: string;
  /** Counts toward the account's Conversions column and so drives bidding by default. */
  primaryForGoal: boolean;
}

/**
 * Which conversion goal a conversion-action pick makes the campaign use (#7140): the account goal it is exactly, or a custom
 * goal campaign-service creates for the campaign. Shown under the picker.
 */
export interface GoogleConversionGoalNote {
  kind: 'account-goal' | 'custom-goal';
  message: string;
}

/**
 * One action as the picker lists it: the action, and the label it is shown with, built once when
 * the list is read.
 */
export interface GoogleConversionActionPickerOption extends GoogleAdsConversionActionOption {
  label: string;
}

/** The conversion-action read: the account it came from and its enabled actions, sorted by name. */
export interface GoogleAdsConversionActionsResult {
  accountId: string;
  actions: GoogleAdsConversionActionOption[];
}

/**
 * Where the Implement tab's conversion-action picker stands. `unavailable` is a list that could not
 * load — the caller lacks `global_marketing_ops` on the project, the route is off on this deployment,
 * the access check could not be made, or Google failed —
 * and `reason` says which in one sentence; the free-text box is the way in then, as it always was.
 */
export interface GoogleConversionActionPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  actions: GoogleConversionActionPickerOption[];
  reason: string | null;
}

/**
 * One user list on the Google Ads account a create uses, as the Implement tab's audience segment
 * picker offers it (campaign-service `list-google-ads-user-lists`, camel-cased). `resourceName` is the
 * `customers/{customerId}/userLists/{id}` form `campaignAudienceSegments` accepts and the one the picker adds;
 * the rest are labels only. `eligibleForSearch` is `null` when Google reported nothing.
 */
export interface GoogleAdsUserListOption {
  resourceName: string;
  id: string;
  name: string;
  /** Google's UserListType, verbatim (CRM_BASED, RULE_BASED, LOGICAL, SIMILAR, ...). */
  type: string;
  eligibleForSearch: boolean | null;
}

/** One user list as the picker lists it: the list, and the label it is shown with, built once when the list is read. */
export interface GoogleUserListPickerOption extends GoogleAdsUserListOption {
  label: string;
}

/** One of the audience segment picker's type filter groups (#6558): an `id` of `GOOGLE_USER_LIST_TYPE_GROUPS`. */
export type GoogleUserListTypeGroup = (typeof GOOGLE_USER_LIST_TYPE_GROUPS)[number]['id'];

/** The type filter's value: one group, or `all`. A view choice only: it is never drafted or sent. */
export type GoogleUserListTypeFilter = GoogleUserListTypeGroup | (typeof GOOGLE_USER_LIST_TYPE_FILTER_ALL)['value'];

/**
 * What the type filter reads of a list: its Google UserListType. Optional, because the Display pickers' entries
 * (#6591) carry it only for user lists; one without it falls under "other".
 */
export interface GoogleTypedUserList {
  readonly type?: string;
}

/** One row of the type filter's select. */
export interface GoogleUserListTypeFilterOption {
  value: GoogleUserListTypeFilter;
  label: string;
}

/**
 * One user list picker's type filter, worked out from its unpicked lists and the value chosen (#6591): the
 * select's rows (empty, and the filter hidden, while the lists hold one group), the value that applies, and
 * the lists of that group, the rows the picker offers.
 */
export interface GoogleUserListTypeFilterView<T> {
  options: GoogleUserListTypeFilterOption[];
  inEffect: GoogleUserListTypeFilter;
  lists: T[];
}

/**
 * One shared negative keyword list on the Google Ads account a create uses (#6837), camel-cased. `resourceName` is the
 * `customers/{customerId}/sharedSets/{id}` form `sharedNegativeKeywordLists` accepts; `memberCount` is how many keywords
 * the list holds, `null` when Google reported none.
 */
export interface GoogleAdsSharedNegativeKeywordList {
  resourceName: string;
  id: string;
  name: string;
  memberCount: number | null;
}

/** The shared negative keyword list read: the account it came from, its lists sorted by name, and whether more exist. */
export interface GoogleAdsSharedNegativeKeywordListsResult {
  accountId: string;
  lists: GoogleAdsSharedNegativeKeywordList[];
  truncated: boolean;
}

/** One row of the Search campaign's shared negative keyword list picker: the list's resource name and its label. */
export interface GoogleSharedNegativeKeywordListPickerOption {
  resourceName: string;
  label: string;
}

/**
 * Where the shared negative keyword list picker stands (#6837). Only `loaded` shows the picker: any other state,
 * a refused or unserved read included, shows nothing.
 */
export interface GoogleSharedNegativeKeywordListPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  options: GoogleSharedNegativeKeywordListPickerOption[];
  truncated: boolean;
}

/** The user list read: the account it came from, its lists sorted by name, and whether more exist than were returned. */
export interface GoogleAdsUserListsResult {
  accountId: string;
  userLists: GoogleAdsUserListOption[];
  truncated: boolean;
}

/**
 * Where the Implement tab's audience segment picker stands. `unavailable` is a list that could not
 * load — the route is off or refused, or Google failed — and `reason` says which in one sentence; the
 * typed box is the way in then, as it always was. `truncated` is upstream's word that the account
 * holds more lists than were returned.
 */
export interface GoogleUserListPickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  lists: GoogleUserListPickerOption[];
  truncated: boolean;
  reason: string | null;
}

/**
 * One entry of campaign-service `list-google-ads-audiences`, camel-cased, as the Implement tab's pickers offer
 * it: an Audience (`type=audience`, the Demand Gen audience and Performance Max audience signal pickers) or,
 * for the Display audience pickers (#5262), a custom audience, custom affinity segment or user interest.
 * `resourceName` is the `customers/{customerId}/<collection>/{id}` form the create input of that kind accepts
 * (`demandGenAudience` and `performanceMaxAudienceSignal` take the `audiences` form) and the one the picker
 * sets; `name` and `description` are labels only.
 */
export interface GoogleAdsAudienceOption {
  resourceName: string;
  id: string;
  name: string;
  description: string | null;
  /**
   * Google's UserListType, verbatim, on a user list the Display user list pickers offer (#6591), so they can be
   * filtered by list type. Absent on the audience read's entries, which have no list type.
   */
  type?: string;
}

/** The read type of `GET /api/campaigns/google/audiences`: one of `GOOGLE_ADS_AUDIENCE_READ_TYPES` (#5262). */
export type GoogleAdsAudienceReadType = (typeof GOOGLE_ADS_AUDIENCE_READ_TYPES)[number];

/** The audience read: the account it came from, its entries sorted by name, and whether more exist than were returned. */
export interface GoogleAdsAudiencesResult {
  accountId: string;
  audiences: GoogleAdsAudienceOption[];
  truncated: boolean;
}

/**
 * Where one of the Implement tab's audience pickers stands: the Audience list the Demand Gen audience picker
 * and the Performance Max audience signal picker both offer, or one Display audience kind's (#5262).
 * `unavailable` is a list that could not load (the route is off or refused, or Google failed) and `reason`
 * says which in one sentence. `accountId` is the customer the entries were read from, which a picked or
 * restored one must name; `''` until the list has loaded.
 */
export interface GoogleAudiencePickerState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable';
  audiences: GoogleAdsAudienceOption[];
  accountId: string;
  truncated: boolean;
  reason: string | null;
}

/** The optional narrowing a geo target search may carry beside its query text. */
export interface GoogleAdsGeoTargetSearchOptions {
  countryCode?: string;
  targetTypes?: string[];
  limit?: number;
}

export interface MetaMonitorResponse {
  accountLabel: string;
  pulledAt: string;
  dateRange: { mode: string };
  campaigns: MetaCampaignMetrics[];
  accountTotals: MetaAccountTotals;
  actionItems: MetaActionItem[];
  /**
   * Campaign-service path only: the ad account's ISO 4217 code, set only when campaign-service
   * named one in the expected shape. ABSENT on the legacy path and whenever it is unknown.
   */
  currency?: string;
  /** Campaign-service path only: see `MonitorSystemAccountRead`. */
  systemAccountRead?: MonitorSystemAccountRead;
}

export interface CampaignBriefRefineRequest {
  currentCopy: Record<string, unknown>;
  currentKeywords: CampaignKeyword[];
  feedback: string;
  eventDetails?: CampaignEventDetails | null;
  platforms?: CampaignPlatform[];
  /** See `CampaignBriefRequest.deliveryType`. Refine re-runs the same generators. */
  deliveryType?: CampaignDeliveryType;
  programType?: CampaignProgramType;
  /** The brief's goal, so a refine keeps a conversions brief to High-intent keywords as generation does (#6447). */
  campaignGoal?: CampaignGoal;
}

// ---------------------------------------------------------------------------
// Campaign Creation (Implementation Phase)
// ---------------------------------------------------------------------------

/**
 * The email channel's per-platform config, typed to what campaign-service's `hubspotConfig`
 * actually reads (`internal/dispatch/hubspot.go:47-56`) rather than to the legacy request shape
 * the ad platforms carry.
 *
 * The send list is deliberately NOT here: the dispatcher resolves the brief's BUILT audience by
 * `brief.ID` (`hubspot.go:293`), so passing one would be a second, divergent source of truth for
 * something the service already owns.
 */
export interface HubSpotCampaignCreateRequest {
  /**
   * The HubSpot marketing-email id to clone. REQUIRED upstream — there is no default template,
   * and `hubspot.go:281-283` refuses the dispatch when it is blank. Sourced from the template
   * picker that `searchHubSpotEmails` feeds.
   */
  sourceEmailId: string;
  /**
   * Optional override for the `utm_campaign` applied to the email's links. When unset the service
   * derives one from the deterministic email name, so links stay attributable either way — set it
   * only to roll several briefs' emails up to one campaign in reporting.
   */
  utmCampaign?: string;
  /**
   * Generated subject line to write onto the cloned draft (LFXV2-2775). Unset leaves the
   * template's own subject, which is what every campaign did before that shipped.
   */
  subject?: string;
  /**
   * Generated body HTML to write onto the cloned draft (LFXV2-2775).
   *
   * Upstream always applies this via a FULL content rebuild (`applyEmailContentWithHero` ->
   * `RebuildEmailContent`, `internal/dispatch/hubspot.go`), not a narrow patch of the clone's
   * first rich-text widget — every widget the cloned template carried over (hero image, buttons,
   * sponsor logos, extra body sections) is replaced, so nothing stale leaks into the new draft.
   * `buttonText`/`buttonUrl` below render as a real HubSpot CTA button widget in that same
   * rebuild; there is no need to embed an `<a>` tag inside this HTML for a button to appear.
   */
  bodyHtml?: string;
  /**
   * Generated preheader (preview) text to write onto the cloned draft. Unset carries the clone
   * source's own `preview_text` widget across unchanged — set this whenever generated copy exists
   * so the clone source's preheader never reaches a real send (LFXV2-2775 follow-up).
   */
  preheader?: string;
  /**
   * Opt in to a native HubSpot A/B test on the cloned draft (`internal/dispatch/hubspot.go:79`).
   * Best-effort on the upstream side — a failure creating the variant never blocks or fails the
   * overall dispatch, it just leaves the clone without a variant B.
   */
  abTestEnabled?: boolean;
  /**
   * Variant B subject line, applied to the HubSpot-created A/B variant, not the clone itself
   * (`internal/dispatch/hubspot.go:80`). Ignored when `abTestEnabled` is not set.
   */
  subjectB?: string;
  /**
   * Variant B body HTML, applied to the HubSpot-created A/B variant (`internal/dispatch/hubspot.go:81`).
   * Ignored when `abTestEnabled` is not set.
   */
  bodyHtmlB?: string;
  /**
   * Variant B preview text, applied to the HubSpot-created A/B variant. Ignored when
   * `abTestEnabled` is not set.
   *
   * Named `preheaderB` here and renamed to `previewTextB` on the wire, exactly as `preheader`
   * becomes `previewText` -- the Go struct tag is `previewTextB`
   * (`internal/dispatch/hubspot.go`), and the controller owns that boundary.
   *
   * OMITTED rather than sent empty when the operator has none: upstream preserves the parent's
   * preview text for an absent value, so an empty string would BLANK B's preheader instead of
   * leaving it alone. Without this field B silently inherited A's preheader, which biases an
   * A/B test whose winner is judged on opens.
   */
  preheaderB?: string;
  /**
   * CTA button label, rendered as a native HubSpot button widget immediately after the body
   * during the same full content rebuild (`internal/dispatch/hubspot.go`'s `ButtonText`).
   * OPTIONAL; ignored unless `buttonUrl` is also set. Upstream defaults to "Register Now" when
   * `buttonUrl` is set but this is empty.
   */
  buttonText?: string;
  /**
   * CTA button destination (`internal/dispatch/hubspot.go`'s `ButtonURL`). OPTIONAL: empty skips
   * the button section entirely, on both the clone and any A/B variant.
   */
  buttonUrl?: string;
  /**
   * The links the event page published (CFP, agenda, venue, sponsorship), sent by the client so the BFF
   * can judge the body's secondary links the way the preview did (#3306). BFF-ONLY: never forwarded to
   * campaign-service. Not trusted either: the BFF keeps only those on `buttonUrl`'s host or an LF-owned
   * domain (`emailLinkDestinations`), so an off-host url sent here is refused like any other.
   */
  secondaryLinkUrls?: string[];
  /**
   * Hero banner image URL, rendered as its own image module ABOVE the body during the same full
   * content rebuild (`internal/dispatch/hubspot.go`'s `HeroImageURL`). Upstream re-hosts it to
   * HubSpot's file manager via `UploadImage` before attaching it; a failed upload degrades to no
   * hero section rather than failing the dispatch. OPTIONAL.
   */
  heroImageUrl?: string;
  /**
   * Destination the hero image links to (`internal/dispatch/hubspot.go`'s `HeroLinkURL`). OPTIONAL;
   * ignored when neither `heroImageUrl` nor `heroAssetId` is set.
   */
  heroLinkUrl?: string;
  /**
   * A creative asset stored for this brief (`POST /api/campaigns/brief/creative-assets`) to use as
   * the hero or, for a newsletter, the header image: the operator's own file, uploaded by
   * campaign-service to HubSpot's file manager (`internal/dispatch/hubspot.go`'s `HeroAssetID`).
   * OPTIONAL; when set, `heroImageUrl` is not forwarded. A newsletter writes it into the previous
   * issue's header module in place of that issue's banner.
   */
  heroAssetId?: string;
  /**
   * The hero or header image's alt text, read by screen readers (`internal/dispatch/hubspot.go`'s `HeroImageAlt`).
   * OPTIONAL; ignored when no hero image is set. The survey and report surface sends the campaign's name, because
   * upstream's own fallback for a survey is the generic "Survey banner"; a newsletter keeps the previous issue's alt
   * text when this is empty. The BFF trims it, strips invisible characters and caps it at
   * `CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH`.
   */
  heroImageAlt?: string;
  /**
   * NEWSLETTER only: the issue's image slots, slot N at index N-1 (`internal/dispatch/hubspot.go`'s
   * `BodyImages`). The staged draft keeps the previous issue's content images in their slots, at
   * the `[Image N]` / `[Image N: caption]` lines in `bodyHtml`; an entry naming an image (a stored
   * asset or a hosted URL) replaces that slot's image, an empty entry keeps the previous one. At most
   * `NEWSLETTER_BODY_IMAGE_LIMIT` entries. OPTIONAL.
   */
  bodyImages?: HubSpotBodyImageRequest[];
  /**
   * Sponsor logos, each rendered as its own image module in tiered rows during the same full
   * content rebuild (`internal/dispatch/hubspot.go`'s `Sponsors`). Capped upstream at 10, split
   * into two tiers of up to 5. OPTIONAL.
   */
  sponsors?: CampaignEventSponsor[];
}

/**
 * One collectable field of one Google channel's creative.
 *
 * The creative interfaces below say what MAY be sent; this says what a form should ask for,
 * in what order, under what name, and inside what bounds — the same facts a server-side normalizer
 * needs to decide which keys to copy off an unvalidated body and whether a value is a list or a
 * scalar. Both sides read {@link GOOGLE_CREATIVE_FIELD_SPECS}, so a field added to a channel reaches
 * the form and the wire together instead of being added to one and forgotten in the other.
 *
 * `control` is both the property name on the creative object and the form-control name under that
 * channel's group; they are deliberately the same string so neither side needs a mapping table.
 */
export interface GoogleCreativeFieldSpec {
  control:
    | keyof GoogleDemandGenCreative
    | keyof GoogleDemandGenVideoCreative
    | keyof GooglePerformanceMaxCreative
    | keyof GoogleDisplayCreative
    | keyof GoogleSearchAssets;
  /** Field label as shown to an operator. */
  label: string;
  /**
   * `list` is an array of strings on the wire and one entry per line in the form; `text` is a single
   * string on both. The distinction is not cosmetic — `display.longHeadline` is a scalar while
   * `performance-max.longHeadlines` is a list, and sending the wrong shape is refused upstream.
   */
  kind: 'list' | 'text';
  /**
   * Minimum non-empty entries upstream requires ONCE A CREATIVE IS SUPPLIED for this channel. A
   * channel with no creative at all is accepted (see `GOOGLE_CREATIVE_REQUIRED_NOTICE` for what that
   * costs), so this is a floor within a creative, never a reason to block a create outright.
   *
   * No control validator carries it, for that reason — a validator sees one control and cannot
   * tell a half-filled creative from an empty one. The Implementation tab checks it at submit
   * instead, over the whole assembled creative.
   */
  min?: number;
  /** Maximum entries upstream accepts. Omitted where upstream sets no bound. */
  max?: number;
  /**
   * Per-entry character bound. Google states these as display WIDTH, which counts a double-width
   * character twice; this application measures LENGTH, which is the permissive direction — a form
   * that refused what Google accepts is the costlier error, and the upstream preflight still
   * measures width before anything is created.
   */
  width?: number;
  /**
   * A `text` field Google marks required ONCE A CREATIVE IS SUPPLIED for this channel — the scalar
   * counterpart of {@link min}, and bounded by the same rule: a channel with no creative at all is
   * accepted upstream, so this is a floor within a creative and never a reason to block a create.
   *
   * Machine-readable rather than stated only in {@link hint}, because the submit-time check reads
   * it. Set where campaign-service refuses the creative without the field:
   * `demandgen_creative.go`, `display_creative.go` and `pmax_creative.go` each require a business
   * name, and a responsive display ad additionally requires its single long headline.
   */
  requiredOnce?: boolean;
  /** Anything true of this field that its bounds do not say, shown beneath the control. */
  hint?: string;
  /**
   * Set on an IMAGE slot, and only there: the shape Google requires of every image in it. Its
   * presence is also what marks the list as one whose entries may name a stored asset
   * ({@link GoogleCreativeImageRef}) rather than only a URL — `youtubeVideoIds` is a list too, and
   * an asset ref there would be refused upstream.
   */
  image?: GoogleCreativeImageShape;
  /**
   * Set on a `text` field whose value is one of a closed list, and only there: the form offers the
   * list as a select, the empty value sends nothing, and a value outside the list is refused before
   * the create. Every Google call to action is one: the Demand Gen video ad's takes a `CallToActionType`
   * from the short list campaign-service has probed (`demandGenVideoCallToActions`), and the responsive
   * display ad's and Demand Gen image ad's take the text a 13 Nov 2026 validateOnly probe found Google
   * accepts on each
   * (`GOOGLE_DISPLAY_CALLS_TO_ACTION`, `GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION`).
   */
  options?: readonly GoogleCreativeFieldOption[];
}

/** Why a creative field would be refused, and which field: the control name the BFF reports it against. */
export interface GoogleCreativeFieldRefusal {
  field: string;
  message: string;
}

/** One choice of a closed-list creative field ({@link GoogleCreativeFieldSpec.options}). */
export interface GoogleCreativeFieldOption {
  value: string;
  label: string;
}

/** The Plan tab's Google call-to-action select for one brief (#7378): see `googleBriefCallToActionChoices`. */
export interface GoogleBriefCallToActionChoices {
  /** The value to select: the list's own spelling when the saved one matches it, else the saved value as written. */
  selected: string;
  /** The select's options, in order: none, the saved value when it is off the list, then the list. */
  options: GoogleCreativeFieldOption[];
  /** True when a saved, non-empty call to action is not on the list, so the tab flags it instead of dropping it. */
  unlisted: boolean;
  /**
   * True when the value is one the Implement tab still seeds on some Google ad (Display, Demand Gen image or Demand Gen
   * video); false for an off-list value no ad takes, which Implement drops. True for an empty value.
   */
  acceptedByGoogle: boolean;
}

/**
 * The shape one Google image slot requires: a target aspect ratio, held to
 * `GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE`, and a floor on each side with no ceiling.
 *
 * The numbers are campaign-service's own (`demandGenImageSlots`, `performanceMaxImageSlots` and
 * `displayImageSlots` in `internal/platform/googleads/`), which publish them as the slot catalogue
 * `get-asset-plan` classifies against. They are restated here rather than read from the plan
 * because the plan answers a different question: it PLACES only as many assets as a slot's minimum
 * (one, for an optional slot), so an image that fits but ranks below another is reported unused,
 * and a picker built on it could never offer the operator their second-best fit.
 */
export interface GoogleCreativeImageShape {
  ratioW: number;
  ratioH: number;
  minWidth: number;
  minHeight: number;
}

/**
 * One stored creative asset named in a Google image slot, in place of a URL — campaign-service's
 * `googleAdsImageRef` (`internal/dispatch/googleads_image_ref.go`).
 *
 * An OBJECT and not a bare id, and in the SAME array as the URLs rather than a parallel
 * `*AssetIds` list, because that is the wire: upstream decodes each slot entry as either a bare
 * string (a URL, today's shape) or an object, and finds an asset reference only under the
 * `imageAssetId` key — the key its dangling-reference guard scans a stored config for. A bare id
 * would be fetched as a URL and refused.
 */
export interface GoogleCreativeImageAssetRef {
  imageAssetId: string;
}

/** One entry in a Google image slot: a hosted image URL, or a stored asset of the brief's. */
export type GoogleCreativeImageRef = string | GoogleCreativeImageAssetRef;

/**
 * One stored image the Implement tab holds in one Google image slot.
 *
 * `briefId` is the brief the asset was stored for, kept per image because an asset belongs to one
 * brief's library and campaign-service refuses it under another ("does not exist for this brief").
 * `name` is the uploaded file's name, or `''` for an image picked from the library, which records
 * no file name — the label then falls back to the library's own description of it.
 */
export interface GoogleCreativeHeldImage {
  id: string;
  name: string;
  briefId: string;
}

/** One held image as a slot renders it, with the reason it cannot be sent when there is one. */
export interface GoogleCreativeHeldImageView {
  id: string;
  label: string;
  problem: string;
}

/** One library image offered for a slot — already narrowed to the images that fit it. */
export interface GoogleCreativeImageOption {
  label: string;
  value: string;
}

/**
 * What the browser learned about one pasted Google image URL, by loading it as an image: still
 * loading, its natural size, or that it could not be loaded here. Advisory only — campaign-service
 * downloads and checks every pasted URL itself before anything is created.
 */
export interface GoogleTypedImageProbe {
  state: 'checking' | 'loaded' | 'failed';
  width?: number;
  height?: number;
  /** A settled answer being probed again. It stays the answer shown until the new probe settles. */
  rechecking?: boolean;
}

/**
 * One Google image slot's library controls, assembled by the Implement tab for
 * `lfx-google-creative-image-library`. `key` is `<request key>.<control>`, the key the held images
 * and the draft are stored under.
 */
export interface GoogleCreativeImageSlotView {
  key: string;
  label: string;
  /** The shape as a sentence an operator can take to a designer. */
  requirement: string;
  held: GoogleCreativeHeldImageView[];
  options: GoogleCreativeImageOption[];
  /** Why no option is offered, or `''` when some are. */
  optionsNote: string;
  /** False once the slot's URLs and held images reach its catalogued `max`. */
  canAdd: boolean;
  uploading: boolean;
  /** A failed upload into this slot, or `''`. */
  error: string;
  /** The slot's own shape, which an uploaded file is measured against before it goes up (#7459). */
  shape: GoogleCreativeImageShape;
  /**
   * The slots of this channel that a file which misfits this one may be cropped into (#7459): see
   * `googleCreativeCropTargets`. Empty when no crop is offered here.
   */
  cropTargets: GoogleCreativeCropTarget[];
}

/** One Google image slot a misfit upload may be cropped into (#7459). `key` is the Implement tab's `<request key>.<control>`. */
export interface GoogleCreativeCropTarget {
  key: string;
  label: string;
  shape: GoogleCreativeImageShape;
}

/** A crop rectangle in source pixels, whole numbers, inside the source. */
export interface GoogleCreativeCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One crop the operator may choose for a misfit upload: the slot it goes into and the centred rectangle kept. */
export interface GoogleCreativeCropOption {
  target: GoogleCreativeCropTarget;
  rect: GoogleCreativeCropRect;
  /** The target's ratio as an operator reads it, e.g. `1.91:1`. */
  ratio: string;
}

/** A crop as the slot offers it: the option, with a small preview of what it keeps as a data URL. */
export interface GoogleCreativeCropChoice extends GoogleCreativeCropOption {
  preview: string;
}

/** A cropped image ready to upload into `slotKey`, which may be another slot of the channel than the one it was chosen in (#7459). */
export interface GoogleCreativeCropUpload {
  slotKey: string;
  file: File;
}

/**
 * What to do with a file chosen for a Google image slot, by its pixel size (#7459): upload it as it
 * is, offer the centred crops that would fit, or refuse it as too small for any of them.
 */
export type GoogleCreativeCropPlan = { kind: 'fits' } | { kind: 'crop'; options: GoogleCreativeCropOption[] } | { kind: 'tooSmall'; message: string };

/** The Implement tab's read of the brief's creative-asset library, for every picker of a stored image, PDF or video. */
export interface CreativeAssetLibraryState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  assets: StoredCreativeAsset[];
  /** The stored PDFs (campaign-service#665), carried by a `ready` read only; a LinkedIn document ad picks one. */
  documents?: StoredCreativeDocument[];
  /** The stored MP4s, carried by a `ready` read only; a Reddit video post (#6108 row 8) or a Meta video ad (#6332) picks one. */
  videos?: StoredCreativeVideo[];
  /** The Implement tab's library revision a `ready` read was made at (#6332), so a video stored after it is not judged by it. */
  revision?: number;
}

/**
 * One "at least one of these" rule over a channel's list fields.
 *
 * Not expressible as a per-field {@link GoogleCreativeFieldSpec.min}: the requirement is on the
 * PAIR, and putting `min: 1` on either member would refuse a creative that supplied only the other
 * one — which upstream accepts. Demand Gen states it over the two marketing-image arrays
 * (`demandgen_creative.go`). Performance Max and Display have no such rule because they require
 * both arrays independently, which their two `min: 1` entries already carry (#4848).
 */
export interface GoogleCreativeEitherOrRule {
  /** The `control` names of the list fields, at least one of which must be non-empty. */
  controls: readonly string[];
  /** What is missing, as a clause that follows the channel's label in the submit-time message. */
  message: string;
}

/**
 * One ceiling Google states across SEVERAL of a channel's image fields (#4848).
 *
 * Not expressible as a per-field {@link GoogleCreativeFieldSpec.max}: each field can sit under its
 * own cap while the group is over the shared one, which campaign-service refuses before anything
 * is created (`demandgen_creative.go`, `pmax_creative.go`, `display_creative.go`).
 */
export interface GoogleCreativeSharedCap {
  /** The `control` names of the image fields the ceiling spans. */
  controls: readonly string[];
  /** The most entries, pasted URLs and stored images together, across all of them. */
  max: number;
  /** The group's name in the submit-time message, e.g. `marketing images`. */
  label: string;
}

/**
 * The Google channels that carry a creative object — the four `GOOGLE_CHANNELS_WITH_CREATIVE` names.
 *
 * Derived from the constant rather than spelled out, so the creative catalogues keyed by it and
 * anything that indexes them stay provably the same set. Narrower than `GoogleCampaignChannel` on
 * purpose: Video cannot be created at all, so it has no entry in `GOOGLE_CREATIVE_FIELD_SPECS` to
 * index. Search's object is its campaign assets ({@link GoogleSearchAssets}), not its ad copy.
 */
export type GoogleCreativeChannel = (typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number];

/**
 * One creative catalogue reduced to what the BFF's normalizer needs: the `googleAdsConfig` key it is
 * sent under, which of its fields are lists or scalars, and which lists are image slots that may carry
 * a stored-asset ref. Derived from a field catalogue, never restated.
 */
export interface GoogleCreativeWireFields {
  key: string;
  lists: readonly string[];
  images: readonly string[];
  scalars: readonly string[];
}

/**
 * One creative the Implement tab can collect: a nested form group, the request key it is sent under,
 * and its field catalogue. Each Google channel with a creative has one, and Demand Gen has a second
 * for its video ad (#5226), so a group is named by its {@link groupName}, never by its channel.
 */
export interface GoogleCreativeGroup {
  channel: GoogleCreativeChannel;
  format: GoogleDemandGenAdFormat;
  /** The nested `campaignForm` group and the `googleAdsConfig` key, which are the same name. */
  groupName: string;
  /** The section heading. */
  label: string;
  fields: readonly GoogleCreativeFieldSpec[];
}

/**
 * One channel's creative section, resolved for rendering.
 *
 * Everything a template needs to draw the section and bind it to the right nested form group,
 * assembled once in a computed rather than by indexing constants from the template — Angular
 * templates may only read signals, computed values and pipes, and a template that indexed
 * `GOOGLE_CREATIVE_REQUEST_KEYS` by channel would also be a second place the group-name mapping
 * lives.
 */
export interface GoogleCreativeSection {
  channel: GoogleCreativeChannel;
  /**
   * Which of the channel's ad formats this section collects. Only Demand Gen has two — an image ad
   * (`demandGenCreative`) or a video ad (`demandGenVideoCreative`), one per create — so every other
   * section is `image`.
   */
  format: GoogleDemandGenAdFormat;
  /** The channel's own display label, as the channel checkboxes name it. */
  label: string;
  /** The nested `campaignForm` group holding this channel's controls. */
  groupName: string;
  fields: readonly GoogleCreativeSectionField[];
}

/**
 * One field of a resolved creative section: its catalogue entry plus the sentence shown under it.
 *
 * The guidance line is assembled when the section is resolved rather than read from a template
 * method call, because a method on the render path is re-run on every change-detection pass to
 * produce a string that cannot change — the bounds it states come from the static catalogue.
 */
export interface GoogleCreativeSectionField extends GoogleCreativeFieldSpec {
  /**
   * The bounds sentence, followed by anything the catalogue entry's own `hint` adds.
   *
   * Named apart from `hint` because it SUBSUMES it: `hint` is the catalogue's extra clause, this is
   * the whole line an operator reads.
   */
  guidance: string;
  /**
   * A closed-list field's choices for `lfx-select`, with "None" first so an empty value sends nothing.
   * Resolved with the section, like {@link guidance}, so the template binds a property instead of
   * calling a method on every change-detection pass. Absent on a free-text or list field.
   */
  selectOptions?: GoogleCreativeFieldOption[];
}

/**
 * One entry in the bidding-strategy picker, already narrowed to the selected channel.
 *
 * The picker is a closed list rather than a free field precisely because the valid set is
 * per-channel — see `GOOGLE_BIDDING_STRATEGIES_BY_CHANNEL`. The empty-value "channel default"
 * entry is not one of these; the template renders it separately, because it names no strategy.
 */
export interface GoogleBiddingOption {
  value: GoogleBiddingStrategy;
  label: string;
}

/**
 * The Demand Gen ad's creative, typed to `googleAdsConfig.demandGenCreative`
 * (`internal/dispatch/googleads.go`'s `googleAdsDemandGenCreativeConfig`).
 *
 * Each image is a URL the caller already hosts, or a stored asset of the brief's named by
 * {@link GoogleCreativeImageAssetRef} in the same array. Google is the one platform that will not
 * fetch a URL itself, so campaign-service downloads each URL and uploads the bytes — which is why a
 * URL that 404s fails the create rather than producing an ad with a missing image. A stored asset
 * skips the download: its bytes are read from the library and POSTed to `assets:mutate`, after the
 * same size and shape checks a fetched image gets. Asset refs are sent only while
 * `CampaignListResult.googleAssetUploadEnabled` is true; the BFF refuses them otherwise.
 *
 * Counts and widths are Demand Gen's own and are NOT the Search ad's. See
 * `GOOGLE_CREATIVE_FIELD_SPECS['demand-gen']`.
 */
export interface GoogleDemandGenCreative {
  /**
   * The four marketing-image shapes, each with its own aspect ratio and minimum size enforced by
   * the upstream preflight. At least one of `marketingImages` or `squareMarketingImages` is
   * required; the four share a COMBINED cap.
   */
  marketingImages?: GoogleCreativeImageRef[];
  squareMarketingImages?: GoogleCreativeImageRef[];
  portraitImages?: GoogleCreativeImageRef[];
  tallPortraitImages?: GoogleCreativeImageRef[];
  /** REQUIRED upstream: 1-5 square images. A Demand Gen ad with no logo is refused. */
  logoImages?: GoogleCreativeImageRef[];
  headlines?: string[];
  descriptions?: string[];
  /** REQUIRED by Google when a creative is supplied. */
  businessName?: string;
  callToActionText?: string;
}

/**
 * The two ad formats a Demand Gen ad can take: the image multi-asset ad ({@link GoogleDemandGenCreative})
 * or the video responsive ad ({@link GoogleDemandGenVideoCreative}). One per create — campaign-service
 * refuses a Demand Gen create carrying both (`errDemandGenTwoCreatives`).
 */
export type GoogleDemandGenAdFormat = 'image' | 'video';

/**
 * The Demand Gen VIDEO responsive ad, typed to `googleAdsConfig.demandGenVideoCreative`
 * (`internal/dispatch/googleads.go`'s `googleAdsDemandGenVideoCreativeConfig`, #460/#481).
 *
 * Set INSTEAD of {@link GoogleDemandGenCreative}, never beside it. The bounds are this ad type's own
 * and differ from the image ad's: headlines are 40 wide, not 30, and the ad carries long headlines
 * the image ad does not have. See `GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS`.
 */
export interface GoogleDemandGenVideoCreative {
  /** REQUIRED: 1-5 bare YouTube video ids. A watch URL is refused upstream rather than parsed. */
  youtubeVideoIds?: string[];
  /** REQUIRED: exactly one square logo, a URL or a stored asset of the brief's. */
  logoImages?: GoogleCreativeImageRef[];
  headlines?: string[];
  longHeadlines?: string[];
  descriptions?: string[];
  /** REQUIRED by Google once a creative is supplied. */
  businessName?: string;
  /** Optional; one of `GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION`. Absent sends none. */
  callToAction?: string;
}

/**
 * One named Demand Gen ad group (#5226), typed to an entry of `googleAdsConfig.demandGenAdGroups`
 * (`internal/dispatch/googleads.go`'s `googleAdsDemandGenAdGroupConfig`, #460). campaign-service names
 * the group by `<name>` alone on a convention-named campaign (linuxfoundation/lfx-v2-campaign-service#767),
 * `<event name> - Demand Gen | <name>` otherwise, and gives it one ad from exactly one of the two
 * creatives, or several from {@link ads} instead.
 *
 * `audience` is the group's one Google Ads Audience (#5244), sent only when one was picked.
 * `demographics` (linuxfoundation/lfx-v2-campaign-service#518) is built into an Audience of the group's
 * own instead, so upstream refuses the two together.
 */
export interface GoogleDemandGenAdGroup {
  name: string;
  /** The group's Audience resource name, `customers/{customerId}/audiences/{id}`, under the same rules as {@link CampaignCreateRequest.demandGenAudience}. */
  audience?: string;
  /** The group's own demographics, the same object as {@link CampaignCreateRequest.demandGenDemographics}; they replace those for this group. */
  demographics?: GoogleDemandGenDemographics;
  /** The group's image ad, the same shape as {@link CampaignCreateRequest.demandGenCreative}. */
  creative?: GoogleDemandGenCreative;
  /** The group's video ad, the same shape as {@link CampaignCreateRequest.demandGenVideoCreative}. */
  videoCreative?: GoogleDemandGenVideoCreative;
  /** The group's several named ads (#474 upstream), sent INSTEAD of both creatives above. At most 5. */
  ads?: GoogleDemandGenAd[];
}

/**
 * One of several named ads of a Demand Gen ad group, typed to an entry of `googleAdsConfig.demandGenAds`
 * or of a group's `ads` (`googleAdsDemandGenAdConfig`, lfx-v2-campaign-service#482): a name and exactly
 * one of the two creatives. campaign-service names a video ad `<ad group name> - <name>`; an image ad's
 * name is not sent to Google.
 */
export interface GoogleDemandGenAd {
  name: string;
  creative?: GoogleDemandGenCreative;
  videoCreative?: GoogleDemandGenVideoCreative;
}

/** One Demand Gen ad as the Implement tab's draft keeps it: its name, the raw text of both formats, and which is chosen. */
export interface GoogleDemandGenAdDraft {
  name: string;
  format: GoogleDemandGenAdFormat;
  creative: Record<string, string>;
  videoCreative: Record<string, string>;
}

/**
 * One Demand Gen ad group as the Implement tab's draft keeps it: its name, its first ad's raw text in
 * both formats and which is chosen, and, when it has several ads, the first ad's name and the others.
 */
export interface GoogleDemandGenAdGroupDraft extends GoogleDemandGenAdDraft {
  /** The group's picked Audience resource name (#5244). Absent restores none. */
  audience?: string;
  /** The group's own demographics (linuxfoundation/lfx-v2-campaign-service#518). Absent restores none. */
  demographics?: GoogleDemandGenDemographics;
  /** The first ad's name, used once the group has more than one ad. Absent restores blank. */
  adName?: string;
  /** The group's second and later ads. Absent restores none. */
  ads?: GoogleDemandGenAdDraft[];
}

/** The form controls of one Demand Gen ad on the Implement tab: {@link GoogleDemandGenAdDraft}, live. */
export interface GoogleDemandGenAdControls {
  name: import('@angular/forms').FormControl<string>;
  format: import('@angular/forms').FormControl<GoogleDemandGenAdFormat>;
  creative: import('@angular/forms').FormGroup<Record<string, import('@angular/forms').FormControl<string>>>;
  videoCreative: import('@angular/forms').FormGroup<Record<string, import('@angular/forms').FormControl<string>>>;
}

/**
 * A form holding one Demand Gen ad's controls: an ad's own form group, or a named group's, whose
 * first ad it holds. Structural, because a `FormGroup` of the group's wider controls is not assignable
 * to a `FormGroup` of the ad's.
 */
export interface GoogleDemandGenAdForm {
  controls: GoogleDemandGenAdControls;
}

/**
 * The form controls of one Demand Gen ad group on the Implement tab: {@link GoogleDemandGenAdGroupDraft},
 * live. `name` is the group's name; `format` and the two creatives are its first ad.
 */
export interface GoogleDemandGenAdGroupControls extends GoogleDemandGenAdControls {
  adName: import('@angular/forms').FormControl<string>;
  audience: import('@angular/forms').FormControl<string>;
  demographics: import('@angular/forms').FormControl<GoogleDemandGenDemographics>;
  ads: import('@angular/forms').FormArray<import('@angular/forms').FormGroup<GoogleDemandGenAdControls>>;
}

/**
 * The audience lists one Display ad group targets (campaign-service v1.0.35, #472 and #480), keyed by
 * their `googleAdsConfig` field: existing resources on the campaign's own Google Ads account, each a
 * `customers/<id>/<collection>/<id>` resource name, attached as targeting criteria (`validateDisplayTargeting`
 * and `validateDisplayAudienceList` in `display_targeting.go`). At most `GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS`
 * entries each. Every list but `userInterests` names an account-owned resource, so campaign-service requires
 * `global_marketing_ops` on the project for it (`GoogleAdsMarketingOpsInputs`, #505).
 */
export interface GoogleDisplayAudienceLists {
  /** User lists, `customers/<id>/userLists/<id>`. */
  audienceSegments?: string[];
  /** Custom audiences, `customers/<id>/customAudiences/<id>`. */
  customAudiences?: string[];
  /** Custom affinity segments, `customers/<id>/customInterests/<id>`. */
  customAffinities?: string[];
  /** Google's affinity and in-market categories, `customers/<id>/userInterests/<id>`. */
  userInterests?: string[];
  /**
   * Combined audiences, `customers/<id>/combinedAudiences/<id>` (#7603, lfx-v2-campaign-service#972). Only while
   * `CampaignListResult.googleCombinedAudiencesEnabled`: the create route refuses them otherwise, never dropping them.
   */
  combinedAudiences?: string[];
}

/** The `googleAdsConfig` field of one Display audience list: a key of {@link GoogleDisplayAudienceLists}. */
export type GoogleDisplayAudienceKind = keyof GoogleDisplayAudienceLists;

/**
 * The Display audiences a create carries beside the ad groups (#5262), as `CampaignCreateRequest.displayAudiences`:
 * the single ad group's five lists, and the user lists the whole campaign excludes. The BFF sends each as the
 * top-level `googleAdsConfig` field of the same name, on Display alone.
 */
export interface GoogleDisplayCampaignAudiences extends GoogleDisplayAudienceLists {
  /**
   * User lists excluded from the whole campaign, as campaign-level negative criteria (#475), so they cover
   * every ad group, split or not. User lists only (`validateDisplayExcludedUserLists`).
   */
  excludedAudienceSegments?: string[];
}

/**
 * One named Display ad group (#475), typed to an entry of `googleAdsConfig.displayAdGroups`
 * (`internal/dispatch/googleads.go`'s `googleAdsDisplayAdGroupConfig`). campaign-service names the group
 * `<event name> - Display Network | <name>` and requires its responsive display ad.
 *
 * Its audience lists (#5262) are the group's own, under the upstream names. Upstream also takes a group's
 * own `excludedAudienceSegments`; it is not sent: this application excludes user lists at the campaign
 * level only ({@link GoogleDisplayCampaignAudiences.excludedAudienceSegments}), which covers every group.
 */
export interface GoogleDisplayAdGroup extends GoogleDisplayAudienceLists {
  name: string;
  /** The group's responsive display ad, the same shape as {@link CampaignCreateRequest.displayCreative}. */
  creative?: GoogleDisplayCreative;
}

/** One Display ad group as the Implement tab's draft keeps it: the name, the ad's raw text and its audiences (#5262). */
export interface GoogleDisplayAdGroupDraft {
  name: string;
  creative: Record<string, string>;
  audiences?: GoogleDisplayAudienceLists;
}

/** The form controls of one Display audience target on the Implement tab: one list of resource names per kind (#5262). */
export interface GoogleDisplayAudienceControls {
  audienceSegments: import('@angular/forms').FormControl<string[]>;
  customAudiences: import('@angular/forms').FormControl<string[]>;
  customAffinities: import('@angular/forms').FormControl<string[]>;
  userInterests: import('@angular/forms').FormControl<string[]>;
  combinedAudiences: import('@angular/forms').FormControl<string[]>;
}

/** The form controls of one Display ad group on the Implement tab: {@link GoogleDisplayAdGroupDraft}, live. */
export interface GoogleDisplayAdGroupControls {
  name: import('@angular/forms').FormControl<string>;
  creative: import('@angular/forms').FormGroup<Record<string, import('@angular/forms').FormControl<string>>>;
  audiences: import('@angular/forms').FormGroup<GoogleDisplayAudienceControls>;
}

/**
 * The Performance Max ASSET GROUP, typed to `googleAdsConfig.performanceMaxCreative`.
 *
 * A Performance Max campaign has no ad groups and no ads — its creative lives in a named asset
 * group, and Google assembles ads from the parts. The counts here are emphatically not Demand Gen's
 * beside them: three headlines against one, a separate long-headline FIELD TYPE rather than a
 * headline that happens to be long, and a two-description minimum with a short-description rule.
 *
 * This is also the channel where omitting creative is not merely weak but terminal: campaign-service
 * accepts the create, flags the empty asset group, and then REFUSES the activation
 * (`internal/platform/googleads/pmax.go`), so the campaign can never serve.
 */
export interface GooglePerformanceMaxCreative {
  /**
   * `marketingImages` (1.91:1) and `squareMarketingImages` (1:1) are BOTH required here — unlike
   * Demand Gen, where either satisfies the other. `portraitImages` (4:5) is optional, and the three
   * share a combined cap. Every image list here, as on Demand Gen, carries URLs and asset refs alike.
   */
  marketingImages?: GoogleCreativeImageRef[];
  squareMarketingImages?: GoogleCreativeImageRef[];
  portraitImages?: GoogleCreativeImageRef[];
  /** `logoImages` (1:1) is REQUIRED, 1-5. `landscapeLogoImages` (4:1) is optional. */
  logoImages?: GoogleCreativeImageRef[];
  landscapeLogoImages?: GoogleCreativeImageRef[];
  headlines?: string[];
  /** A DISTINCT asset field type (`LONG_HEADLINE`), not a long `headlines` entry. 1-5 required. */
  longHeadlines?: string[];
  /** 2-5, and at least one must fit the short slot Google renders on constrained surfaces. */
  descriptions?: string[];
  businessName?: string;
  /** BARE YouTube video ids, never watch URLs — upstream refuses a URL rather than parsing it. */
  youtubeVideoIds?: string[];
  /** Defaults upstream to the event name plus " - Asset Group" when blank. */
  assetGroupName?: string;
  /** Optional display-path segments rendered after the domain; `path2` renders only after `path1`. */
  path1?: string;
  path2?: string;
}

/** A responsive display ad text field, in the words campaign-service's editorial-policy refusal uses (#7421, cs#842). */
export type GoogleDisplayCopyField = 'headline' | 'long headline' | 'description' | 'business name';

/**
 * The responsive display ad, typed to `googleAdsConfig.displayCreative`.
 *
 * One shape here departs from both siblings and is the single most likely thing to get wrong:
 * `longHeadline` is a SINGLE STRING, not a list. Performance Max and Video both take a list of long
 * headlines; a responsive display ad carries exactly one, and the field is spelled as a scalar
 * upstream so the envelope cannot carry a second that Google would reject after the ad group exists.
 */
export interface GoogleDisplayCreative {
  /**
   * Both marketing arrays are required — Google's `ResponsiveDisplayAdInfo` needs a landscape AND a
   * square marketing image (#4848) — and share a combined cap of 15. Both logo arrays are optional
   * and share a combined cap of 5. Their
   * ratios and minimums are this channel's own, not the same-named Demand Gen or Performance Max
   * slots'. Each list carries URLs and asset refs alike, as on the siblings.
   */
  marketingImages?: GoogleCreativeImageRef[];
  squareMarketingImages?: GoogleCreativeImageRef[];
  logoImages?: GoogleCreativeImageRef[];
  squareLogoImages?: GoogleCreativeImageRef[];
  headlines?: string[];
  /** Scalar. See the interface docblock. */
  longHeadline?: string;
  descriptions?: string[];
  /** REQUIRED by Google when a creative is supplied. */
  businessName?: string;
  callToActionText?: string;
}

/**
 * The Search campaign's image, business-logo and business-name assets (#5262), typed to
 * `googleAdsConfig.searchAssets` (`internal/dispatch/googleads.go`'s `googleAdsSearchAssetsConfig`,
 * lfx-v2-campaign-service#477, #538). campaign-service links each one to the CAMPAIGN, after the
 * campaign exists, in one atomic `googleAds:mutate` (`createSearchCampaignAssets`).
 *
 * Every field is optional and each stands alone: a Search campaign serves on its ads without any of
 * them, so leaving all four empty sends no key. SEARCH ONLY: campaign-service refuses the object on
 * every other channel, and the BFF sends it only on a Search create. Each image entry is a URL or a
 * stored asset of the brief's, as on the other creatives. See `GOOGLE_CREATIVE_FIELD_SPECS.search`.
 */
export interface GoogleSearchAssets {
  /** Square (1:1) ad images, at least 300x300. At most 20 together with {@link landscapeAdImages}. */
  adImages?: GoogleCreativeImageRef[];
  /** Landscape (1.91:1) ad images, at least 600x314, linked as the same AD_IMAGE field type. */
  landscapeAdImages?: GoogleCreativeImageRef[];
  /** The business logo: at most one square (1:1) image, at least 128x128. A list on the wire. */
  businessLogoImages?: GoogleCreativeImageRef[];
  /** The business name, at most 25 display-width units. */
  businessName?: string;
}

/**
 * One Google sitelink extension: a label, its destination, and an optional two-line description.
 *
 * `finalUrl` is REQUIRED. Upstream (`assets.go`'s `validateSitelinks`) treats a sitelink with no
 * destination as unservable rather than as a lesser sitelink, and refuses the whole create.
 *
 * The two description lines are ALL-OR-NOTHING: Google renders them together and rejects an asset
 * carrying only one, so upstream refuses a sitelink that has exactly one of them. They are
 * optional together, which is why both are optional here rather than required.
 */
export interface CampaignSitelink {
  text: string;
  description1?: string;
  description2?: string;
  finalUrl: string;
}

/**
 * One attendee page a brief may fill a sitelink from when the extracted page keys give fewer than six (#6835, Google Ads
 * reviewer B7): the page's path below the event's own path, and the fixed label it is given.
 */
export interface GoogleBriefFillSitelinkPage {
  /** Matched against the link's path below the event page's path, with no leading or trailing slash. */
  path: RegExp;
  text: string;
}

/**
 * One Google structured snippet: a header and the list of things it enumerates, rendered under the
 * text ad as a single "Header: value, value, value" line.
 *
 * Both fields are REQUIRED. A snippet carries no link of its own, so unlike {@link CampaignSitelink}
 * there is no destination; what makes it servable is having a header and enough values, and upstream
 * (`assets.go`'s `validateStructuredSnippets`) refuses the whole create when either is missing.
 *
 * `values` is bounded at BOTH ends — see {@link GOOGLE_ADS_MIN_SNIPPET_VALUES}, which is counted
 * after blanks and case-folded repeats are removed, so the length of this array is not the number
 * upstream judges.
 *
 * `header` must be one of Google's predefined headers FOR THE CAMPAIGN'S LANGUAGE, a list Google
 * publishes per locale; neither upstream nor this app checks membership. See
 * {@link GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES}.
 */
export interface CampaignStructuredSnippet {
  header: string;
  values: string[];
}

/**
 * The structured-snippet sub-form as the operator is filling it in, before it becomes a
 * {@link CampaignStructuredSnippet}.
 *
 * `values` is ONE STRING here, not a list: the box is a textarea taking one value per line, the
 * same shape the Google conversion-action textarea uses. Keeping the raw text rather than a parsed
 * list is what lets a refused snippet stay on screen exactly as it was typed — trailing blank
 * lines, repeats and all — so the warning the operator is being asked to act on still describes
 * what they can see.
 */
export interface CampaignStructuredSnippetDraft {
  header: string;
  values: string;
}

/**
 * One Google call extension: a phone number shown with the Search ad, and the country it belongs to.
 *
 * Both fields are REQUIRED. `countryCode` is the ISO alpha-2 country, because Google interprets the
 * number against it and has no default to pick; upstream (`assets_extended.go`'s
 * `validateCallExtensions`) upper-cases it before judging it, and this app sends it upper-cased.
 * `phoneNumber` is the number as a human writes it for that country — Google normalises it, and
 * neither upstream nor this app tries to.
 */
export interface CampaignCallExtension {
  countryCode: string;
  phoneNumber: string;
}

/**
 * One Google promotion extension: what is on sale, the discount, and where a click lands.
 *
 * Mirrors `googleAdsPromotionConfig` (`internal/dispatch/googleads.go`) field for field. Every
 * money and percentage field is a NUMBER in whole units and is OMITTED when unset — upstream decodes
 * an absent field to `0`, which is its own "unset", so sending `0` and omitting the key mean the
 * same thing there.
 *
 * Two oneofs, both Google's. `discountPercent` and `discountAmount` — EXACTLY one. `promotionCode`
 * and `ordersOverAmount` — AT MOST one. `currencyCode` is required whenever either money field is
 * set. `occasion` is Google's `PromotionExtensionOccasion` name, checked for shape and not for
 * membership. The four dates are optional `YYYY-MM-DD` pairs — a serving window and a redemption
 * window, each ordered on its own.
 *
 * `finalUrl` is REQUIRED and UNTAGGED here, as a sitelink's is: campaign-service tags it exactly as
 * it tags the ad's own final URL.
 */
export interface CampaignPromotion {
  promotionTarget: string;
  discountPercent?: number;
  discountAmount?: number;
  ordersOverAmount?: number;
  currencyCode?: string;
  promotionCode?: string;
  occasion?: string;
  languageCode?: string;
  startDate?: string;
  endDate?: string;
  redemptionStartDate?: string;
  redemptionEndDate?: string;
  finalUrl: string;
}

/**
 * One row of a {@link CampaignPriceExtension}, mirroring `googleAdsPriceOfferingConfig`.
 *
 * Each row carries its OWN destination: Google serves the rows as separate clickable entries.
 * `amount` must be greater than zero in `currencyCode` units — a free row is not a price row, and
 * `0` reaches Google as unset. `unit` is Google's `PriceExtensionPriceUnit` name, optional.
 */
export interface CampaignPriceOffering {
  header: string;
  description: string;
  amount: number;
  currencyCode: string;
  unit?: string;
  finalUrl: string;
}

/**
 * One Google price extension: a typed table of 3-8 priced rows, mirroring `googleAdsPriceConfig`.
 *
 * `type` (Google's `PriceExtensionType`) and `languageCode` are REQUIRED — upstream refuses a price
 * asset without a language rather than picking one. `priceQualifier` (`FROM`, `UP_TO`, `AVERAGE`) is
 * optional. Row headers must be distinct, case-folded: Google serves one row per header.
 */
export interface CampaignPriceExtension {
  type: string;
  priceQualifier?: string;
  languageCode: string;
  offerings: CampaignPriceOffering[];
}

/**
 * A Google Search lead form asset, mirroring campaign-service's `googleAdsLeadFormConfig` (#7420).
 *
 * The one extension that changes WHERE THE LEAD GOES: the person's details are collected inside
 * Google rather than on the registration page. `privacyPolicyUrl` is required by Google and is not
 * UTM-tagged. `fields` are Google's `LeadFormFieldUserInputType` names, in the order shown. The
 * thank-you screen's headline and description are both-or-neither. At most one per campaign, Search
 * only. The optional background image is a known campaign-service gap and is not carried.
 */
export interface CampaignGoogleLeadForm {
  businessName: string;
  headline: string;
  description: string;
  callToActionType: string;
  callToActionDescription: string;
  privacyPolicyUrl: string;
  fields: string[];
  postSubmitHeadline?: string;
  postSubmitDescription?: string;
  postSubmitCallToActionType?: string;
  desiredIntent?: string;
  customDisclosure?: string;
}

/** A lead form refusal with the field it is about, so the editor can mark that box invalid (#7420). */
export interface CampaignGoogleLeadFormIssue {
  field: keyof CampaignGoogleLeadForm;
  message: string;
}

/**
 * The call-extension sub-form as the operator is filling it in — the two boxes' raw text, before
 * trimming, so a refused entry stays on screen exactly as typed.
 */
export interface CampaignCallExtensionDraft {
  countryCode: string;
  phoneNumber: string;
}

/**
 * Which arm of the promotion's discount oneof the sub-form is filling in. A select, not two boxes,
 * because Google takes exactly one of the two.
 */
export type CampaignPromotionDiscountKind = 'percent' | 'amount';

/**
 * Which arm of the promotion's eligibility oneof the sub-form is filling in — `none` being the
 * legal third state, since Google takes AT MOST one of the two.
 */
export type CampaignPromotionEligibilityKind = 'none' | 'code' | 'ordersOver';

/**
 * The promotion sub-form as the operator is filling it in. Every box is RAW TEXT, numbers included —
 * the same choice the bidding controls make: an empty box is "not filled in", a different state from
 * a zero, and a refused entry must stay on screen as typed.
 */
export interface CampaignPromotionDraft {
  promotionTarget: string;
  discountKind: CampaignPromotionDiscountKind;
  discount: string;
  eligibilityKind: CampaignPromotionEligibilityKind;
  promotionCode: string;
  ordersOverAmount: string;
  currencyCode: string;
  occasion: string;
  languageCode: string;
  startDate: string;
  endDate: string;
  redemptionStartDate: string;
  redemptionEndDate: string;
  finalUrl: string;
}

/** One price row as the operator is filling it in, raw text throughout. */
export interface CampaignPriceOfferingDraft {
  header: string;
  description: string;
  amount: string;
  unit: string;
  finalUrl: string;
}

/**
 * The price sub-form as the operator is filling it in. `currencyCode` is ONE box for the whole
 * table — every row of a price extension is in the same currency in practice — and is copied onto
 * each row's `currencyCode`, which is where the wire carries it.
 */
export interface CampaignPriceExtensionDraft {
  type: string;
  priceQualifier: string;
  languageCode: string;
  currencyCode: string;
  offerings: CampaignPriceOfferingDraft[];
}

/**
 * The radius unit a {@link CampaignProximityTarget} is measured in.
 *
 * Derived from {@link GOOGLE_ADS_RADIUS_UNITS} rather than written out again, so a unit added to
 * the constant cannot leave this type behind.
 */
export type GoogleAdsRadiusUnit = (typeof GOOGLE_ADS_RADIUS_UNITS)[number];

/**
 * One Google proximity target: a point in decimal degrees and a radius around it.
 *
 * Every field is REQUIRED, `radiusUnit` emphatically so — upstream (`geo.go`'s
 * `validateProximityTargets`) supplies no default because "a radius of 50 means two very different
 * campaigns depending on the unit, and guessing one would silently buy ~2.5x the intended area (or
 * 0.4x)". Refusing costs the caller one explicit word, before anything paid exists.
 *
 * Latitude and longitude are DECIMAL DEGREES (37.7749, -122.4194), the form every mapping tool
 * emits; upstream converts them to the microdegrees Google's `GeoPoint` actually carries. `radius`
 * must be greater than zero and within {@link GOOGLE_ADS_MAX_RADIUS} for its own unit — the two
 * ceilings are not a converted pair.
 */
export interface CampaignProximityTarget {
  latitude: number;
  longitude: number;
  radius: number;
  radiusUnit: GoogleAdsRadiusUnit;
}

/**
 * The Implementation tab's radius sub-form as TYPED, before it becomes a
 * {@link CampaignProximityTarget}.
 *
 * The three numbers are raw text for the reason {@link CampaignStructuredSnippetDraft.values} is: an
 * empty box is "not filled in yet", which is a different state from a zero, and a zero latitude is
 * a real point in the Gulf of Guinea that nothing downstream would refuse. `radiusUnit` admits `''`
 * because upstream supplies no default and neither does the form — the operator picks one.
 */
export interface CampaignProximityTargetDraft {
  latitude: string;
  longitude: string;
  radius: string;
  radiusUnit: GoogleAdsRadiusUnit | '';
}

/**
 * The day a {@link CampaignAdSchedule} runs on.
 *
 * Derived from {@link GOOGLE_ADS_SCHEDULE_DAYS} rather than written out again, so a day spelled
 * differently in the constant cannot leave this type behind.
 */
export type GoogleAdsScheduleDay = (typeof GOOGLE_ADS_SCHEDULE_DAYS)[number];

/**
 * The minute a {@link CampaignAdSchedule} window starts or ends on.
 *
 * A UNION of the four values rather than `number`, because Google models minutes as an enum: `:10`
 * is unrepresentable rather than merely unusual, and a caller honouring this type cannot write one.
 */
export type GoogleAdsScheduleMinute = (typeof GOOGLE_ADS_SCHEDULE_MINUTES)[number];

/**
 * One "serve during this window on this day" interval.
 *
 * The window is HALF-OPEN — [start, end) — which is why `endHour` admits 24 and `startHour` does
 * not: a window running to midnight ends at hour 24, and one starting at midnight starts at hour 0.
 * It is also what makes 09:00-12:00 and 12:00-17:00 two non-overlapping windows rather than a
 * clash, so the ordinary split-day schedule is accepted.
 *
 * `bidModifier` is OPTIONAL and its absence is meaningful: an interval with no modifier restricts
 * WHEN the campaign serves without changing what it bids, which is the ordinary case. It cannot
 * default to 0: upstream reads 0 as the -100% modifier, which Google refuses on an ad schedule (it
 * reserves 0 for device exclusions), so an entry written as "listed but unadjusted" would fail the
 * create. Upstream carries the field as a pointer so absence stays distinguishable from 0, so an
 * absent modifier must be OMITTED on the wire rather than sent as a zero. A present value must be between
 * {@link GOOGLE_ADS_MIN_BID_MODIFIER} and {@link GOOGLE_ADS_MAX_BID_MODIFIER}, and is sent only under
 * a strategy in {@link GOOGLE_BIDDING_SCHEDULE_ADJUSTMENT_STRATEGIES}, and never on a channel in
 * {@link GOOGLE_CHANNELS_WITHOUT_SCHEDULE_BID_MODIFIERS}.
 */
export interface CampaignAdSchedule {
  dayOfWeek: GoogleAdsScheduleDay;
  startHour: number;
  startMinute: GoogleAdsScheduleMinute;
  endHour: number;
  endMinute: GoogleAdsScheduleMinute;
  bidModifier?: number;
}

/**
 * A device a campaign may adjust its bid on, or exclude.
 *
 * Derived from {@link GOOGLE_ADS_DEMAND_GEN_DEVICES}, the widest channel vocabulary, rather than
 * written out again, so a device added to it cannot leave this type behind. Which of these a channel
 * takes is `googleAdsDevicesOn`'s answer: `CONNECTED_TV` is Demand Gen's and Performance Max's alone.
 */
export type GoogleAdsDevice = (typeof GOOGLE_ADS_DEMAND_GEN_DEVICES)[number];

/**
 * An age range a campaign may exclude, in either spelling upstream accepts — the friendly `18-24`
 * or Google's own `AGE_RANGE_18_24`. Derived from {@link GOOGLE_ADS_AGE_RANGE_MAP}'s keys, so the
 * type admits exactly what the lookup resolves.
 */
export type GoogleAdsAgeRange = keyof typeof GOOGLE_ADS_AGE_RANGE_MAP;

/**
 * A gender a campaign may exclude. Derived from {@link GOOGLE_ADS_GENDERS}.
 */
export type GoogleAdsGender = (typeof GOOGLE_ADS_GENDERS)[number];

/** Who a Google campaign's targeted locations reach. Derived from {@link GOOGLE_ADS_GEO_TARGET_TYPES}. */
export type GoogleAdsGeoTargetType = (typeof GOOGLE_ADS_GEO_TARGET_TYPES)[number];

/** A channel a Google Demand Gen ad group can serve on (#7591). Derived from {@link GOOGLE_DEMAND_GEN_CHANNELS}. */
export type GoogleDemandGenChannel = (typeof GOOGLE_DEMAND_GEN_CHANNELS)[number];

/**
 * A Google Display frequency cap (#7531, campaign-service `googleAdsConfig.frequencyCap`): at most `impressions` ads of
 * the campaign shown to one person per `timeUnit`. `impressions` is a whole number from 1 to 1000.
 */
export interface GoogleAdsFrequencyCap {
  impressions: number;
  timeUnit: GoogleAdsFrequencyCapTimeUnit;
}

/** A frequency cap's time unit. Derived from {@link GOOGLE_FREQUENCY_CAP_TIME_UNITS}. */
export type GoogleAdsFrequencyCapTimeUnit = (typeof GOOGLE_FREQUENCY_CAP_TIME_UNITS)[number];

/** A Google content label a campaign can exclude (#7592). Derived from {@link GOOGLE_CONTENT_LABELS}. */
export type GoogleAdsContentLabel = (typeof GOOGLE_CONTENT_LABELS)[number];

/** One Google campaign custom parameter (#7571), used in a tracking template as `{_key}`. */
export interface GoogleAdsCustomParameter {
  key: string;
  value: string;
}

/**
 * A Google campaign's tracking (#7571, campaign-service `googleAdsConfig.trackingUrlTemplate`, `finalUrlSuffix` and
 * `urlCustomParameters`) as a create request carries it. Each field is optional; the automatic UTMs stay on every
 * final URL either way.
 */
export interface GoogleAdsTracking {
  trackingUrlTemplate?: string;
  finalUrlSuffix?: string;
  urlCustomParameters?: GoogleAdsCustomParameter[];
}

/** The tracking inputs as typed on the Implement tab (#7571): `customParameters` is one `key=value` per line. */
export interface GoogleAdsTrackingDraft {
  trackingUrlTemplate: string;
  finalUrlSuffix: string;
  customParameters: string;
}

/** A household income range the Implementation tab offers. Derived from {@link GOOGLE_ADS_INCOME_RANGES}. */
export type GoogleAdsIncomeRange = (typeof GOOGLE_ADS_INCOME_RANGES)[number];

/** A parental status. Derived from {@link GOOGLE_ADS_PARENTAL_STATUSES}. */
export type GoogleAdsParentalStatus = (typeof GOOGLE_ADS_PARENTAL_STATUSES)[number];

/** A demographic dimension a Search campaign can observe. Derived from {@link GOOGLE_ADS_OBSERVED_DEMOGRAPHICS}. */
export type GoogleAdsObservedDemographic = (typeof GOOGLE_ADS_OBSERVED_DEMOGRAPHICS)[number];

/**
 * Positive demographic targeting on every Display ad group (linuxfoundation/lfx-v2-campaign-service#499),
 * `googleAdsConfig.displayDemographics` on the wire. Each non-empty list narrows the campaign to the
 * values it names; an empty or absent list leaves that dimension open. Each list takes the vocabulary
 * of its exclusion counterpart.
 */
export interface GoogleDisplayDemographics {
  ageRanges?: GoogleAdsAgeRange[];
  genders?: GoogleAdsGender[];
  incomeRanges?: GoogleAdsIncomeRange[];
  parentalStatuses?: GoogleAdsParentalStatus[];
}

/**
 * A Demand Gen ad group's demographics (linuxfoundation/lfx-v2-campaign-service#498, #518),
 * `googleAdsConfig.demandGenDemographics` or a `demandGenAdGroups` entry's `demographics` on the wire:
 * the same four lists as {@link GoogleDisplayDemographics}, in the same vocabularies. Upstream builds
 * them into one new Audience the ad group targets, so each non-empty list narrows the ad group to the
 * values it names. Unknown (`UNDETERMINED`) adds the people Google could not classify and needs a real
 * value beside it; a list naming every value and Unknown narrows nothing, and upstream leaves it out.
 * Upstream also takes user lists and custom audiences in this object; this application sends neither.
 */
export type GoogleDemandGenDemographics = GoogleDisplayDemographics;

/** What the "create another campaign" confirmation shows (#4983, "ss-3"). */
export interface CampaignCreateAnotherDialogData {
  /** "This creates a separate, separately budgeted … campaign on …", built by the Implement tab. */
  summary: string;
  /** The live campaigns those platforms already have for this event. */
  existing: CampaignExistingRow[];
}

/** A campaign's funnel stage, as campaign-service stores it (lfx-v2-campaign-service#453). */
export type CampaignFunnelStage = 'top' | 'mid' | 'lower';

/** A campaign's tactic label: campaign-service's controlled list (lfx-v2-campaign-service#453). */
export type CampaignTactic = 'prospecting' | 'retargeting' | 'lookalike' | 'keyword' | 'competitor' | 'content-promotion';

/**
 * What the Implement tab's Reddit preview is composed from (#7303): the values campaign-service's Reddit create reads,
 * so the preview names the campaign and links the ads campaign-service will create.
 */
export interface RedditCreatePreviewInput {
  /** The stored brief's event name, as campaign-service decodes it. */
  eventName: string;
  /** The stored brief's event slug. */
  eventSlug: string;
  /** The stored brief's registration URL (its top-level `url`). */
  registrationUrl: string;
  /** The HubSpot UTM token the create sends; blank for none. */
  hsToken: string;
  /** The project slug the brief is filed under. */
  project: string;
  /** The objective the create sends. */
  objective: string;
  /** The countries the create sends. */
  geoTargets: readonly string[];
  /** The regions, cities and DMAs the create sends. */
  subCountryGeoTargets: readonly string[];
  /** How many ad variants the create sends; with none, one ad is still made. */
  variantCount: number;
  /**
   * Whether each variant becomes its own ad (campaign-service's `AdPerVariantApplies`, `redditAdVariantsCheck` is
   * `'every'`); otherwise the create makes one ad, so one final URL.
   */
  adPerVariant: boolean;
  /** A "create another" campaign's funnel stage; absent for an unlabelled campaign. */
  funnelStage?: CampaignFunnelStage;
  /** A "create another" campaign's tactic. */
  tactic?: CampaignTactic;
  /** The slot version the create claims; absent or 1 for the first campaign. */
  slotVersion?: number;
}

/** The Reddit preview (#7303): the campaign name and each ad's final URL campaign-service will use. */
export interface RedditCreatePreview {
  campaignName: string;
  /** Whether the name is longer than campaign-service sends, so the create would be refused. */
  campaignNameTooLong: boolean;
  /** One final URL per ad, in variant order: one per variant when each becomes its own ad, else one; none without a registration URL. */
  finalUrls: string[];
}

/** One option of a funnel-stage or tactic picker. */
export interface CampaignLabelOption<T extends string> {
  id: T;
  label: string;
}

/**
 * A confirmed "create another campaign" (#4983, "ss-3"): what turns a repeat create into a deliberate
 * second (or third) campaign on platforms that already have one.
 *
 * `expectedSlotVersions` is the compare-and-set: for each platform, the latest slot version the
 * operator SAW for the slot being created (for Google, the same channel). campaign-service claims the
 * next slot only while that is still the latest, so a double click, a reload, a second tab or a late
 * replay returns the existing campaign (`reused`) instead of creating another.
 */
export interface CampaignCreateAnother {
  funnelStage: CampaignFunnelStage;
  tactic?: CampaignTactic;
  expectedSlotVersions: Record<string, number>;
}

/**
 * One "bid this much more, or less, on this device" adjustment.
 *
 * `bidModifier` is REQUIRED here, and the contrast with {@link CampaignAdSchedule}'s optional one is
 * deliberate rather than an inconsistency. Upstream carries the schedule modifier as a `*float64`,
 * so an omitted one stays distinguishable from `0`; it carries THIS one as a plain `float64`, where
 * an omitted key decodes to `0` — and `0` is the -100% "do not serve on this device at all" opt-out.
 * A caller who forgets the field would be asking, in upstream's reading, for the device to be
 * switched off entirely on a paid campaign, and would be told the create succeeded.
 *
 * So there is no safe default to supply and nothing to omit on the wire: the field is required, and
 * the BFF refuses an entry that leaves it out rather than guessing which of the two the caller
 * meant. Any value other than the `0` opt-out must be between {@link GOOGLE_ADS_MIN_BID_MODIFIER}
 * and {@link GOOGLE_ADS_MAX_BID_MODIFIER}.
 */
export interface CampaignDeviceBidModifier {
  device: GoogleAdsDevice;
  bidModifier: number;
}

/**
 * One ad schedule as normalized for judgement and dispatch.
 *
 * Widened from {@link CampaignAdSchedule} in three places: `dayOfWeek` is the caller's own string
 * rather than one of the seven Google accepts, and the two minute fields are plain numbers rather
 * than the four-value enum, because the BFF judges an unvalidated body and narrowing a type before
 * the value has been judged would mean casting a lie. The BFF's `createCampaign` refuses each by
 * name through `googleAdScheduleRefusal`, so what it dispatches always carries a real day and real
 * quarter-hours.
 *
 * `bidModifier` stays OPTIONAL rather than being zero-filled like every other field: upstream reads
 * an absent modifier as "listed but unadjusted" and `0` as the -100% modifier Google refuses on a
 * schedule, so the two must stay distinguishable all the way to the wire.
 */
export interface NormalizedGoogleAdSchedule extends Omit<CampaignAdSchedule, 'dayOfWeek' | 'startMinute' | 'endMinute'> {
  dayOfWeek: string;
  startMinute: number;
  endMinute: number;
}

/**
 * One device bid modifier as normalized for judgement and dispatch.
 *
 * `device` is widened from {@link CampaignDeviceBidModifier}'s enum to the caller's own string, for
 * the same reason {@link NormalizedGoogleAdSchedule} widens its day of week: the body is unvalidated
 * there and narrowing a type before the value has been judged would mean casting a lie.
 *
 * `bidModifier` is widened the other way — from REQUIRED to optional — and that is the one place
 * this type must not be read as a copy of its ad-schedule sibling. There an absent modifier is the
 * ordinary case and must survive all the way to the wire; here an absent modifier is a REFUSAL, and
 * it is optional only so the BFF can see the absence and name it.
 * Upstream's wire type carries a `*float64` for exactly this reason and `googleAdsDeviceBidModifiers`
 * (`internal/dispatch/googleads.go`) refuses the nil, because the client type it maps onto holds a
 * plain `float64` where `0` is the -100% opt-out — so an omitted modifier flattened to a zero would
 * stop the campaign serving on that device while reporting a successful create.
 */
export interface NormalizedGoogleDeviceBidModifier extends Omit<CampaignDeviceBidModifier, 'device' | 'bidModifier'> {
  device: string;
  bidModifier?: number;
}

/**
 * One ad-schedule window as the Implementation tab's editor renders it: the day, the start and end
 * as minutes since midnight (24:00 is 1440), the bid adjustment as a whole percentage, or `null`
 * when the window carries no adjustment, and whether that adjustment is HELD — kept, read-only and
 * clearable, because the bidding strategy in force is one Google ignores it under.
 */
export interface GoogleAdScheduleRowView {
  dayOfWeek: GoogleAdsScheduleDay;
  start: number;
  end: number;
  adjustment: number | null;
  held: boolean;
}

/**
 * What the device control does with one device: leave Google's default bid, adjust it, or exclude
 * the device (a `0` bid modifier, which stops the campaign serving there).
 */
export type GoogleDeviceBidMode = 'default' | 'adjust' | 'exclude';

/** A Search campaign's keywords split by theme (#6872): those that name the event, and the rest. */
export interface GoogleSearchKeywordGroups<T> {
  event: T[];
  topics: T[];
}

/**
 * One responsive search ad on a Google Search campaign (#4991): its copy and its optional display
 * paths. Blank lines are dropped before sending; an ad that sets neither path inherits the
 * campaign-level pair upstream.
 */
export interface CampaignSearchAd {
  headlines: string[];
  descriptions: string[];
  path1?: string;
  path2?: string;
  /**
   * The pin chosen beside each line on the Implement tab (#7469), parallel to {@link headlines} and
   * {@link descriptions} by index, `''` for none. Editor and draft state only: the request carries
   * them as {@link CampaignSearchAdRequest.headlinePins} (`googleAdditionalSearchAdRequest`).
   * Absent means nothing is pinned.
   */
  headlinePinFields?: string[];
  descriptionPinFields?: string[];
}

/**
 * One further responsive search ad as the create request carries it (#4991, #7469): its copy, its
 * paths and its own pinned lines, which campaign-service takes on `adGroups[].ads[]`
 * (lfx-v2-campaign-service#872). Each pin list is absent when nothing is pinned.
 */
export interface CampaignSearchAdRequest {
  headlines: string[];
  descriptions: string[];
  path1?: string;
  path2?: string;
  headlinePins?: GoogleRsaTextPin[];
  descriptionPins?: GoogleRsaTextPin[];
}

/** One demographic checkbox on the Implementation tab (an exclusion, an observed dimension or a targeted value): the value it writes, its label and whether it is ticked. */
export interface GoogleExclusionOptionView {
  value: string;
  label: string;
  checked: boolean;
}

/** A refusal naming the request field it is about, so the BFF can attach it to that field. */
export interface GoogleDemographicFieldRefusal {
  field: string;
  message: string;
}

/** One demographic exclusion list the Implement tab shows, named as its Unknown warning names it (#6542). */
export interface GoogleExcludedDemographicList {
  label: string;
  /** As the list holds them: a restored draft can carry a non-string entry, which the warning skips. */
  values: readonly unknown[];
}

/** The exclusion lists a targeted or observed demographic is compared with, as the request carries them. */
export interface GoogleDemographicExclusionLists {
  ageRanges?: unknown;
  genders?: unknown;
  incomeRanges?: unknown;
  parentalStatuses?: unknown;
}

/** One dimension of Display's demographic targeting on the Implementation tab: the list it writes, its legend and its checkboxes. */
export interface GoogleDemographicTargetingGroupView {
  key: keyof GoogleDisplayDemographics;
  legend: string;
  rows: GoogleExclusionOptionView[];
}

/**
 * One choice in a device's mode picker. `disabled` is set only on an Adjust bid choice shown for a
 * device that already holds an adjustment the bidding strategy refuses: it keeps the held value
 * visible without offering it as something to pick.
 */
export interface GoogleDeviceBidModeOption {
  value: GoogleDeviceBidMode;
  label: string;
  disabled: boolean;
}

/**
 * One device as the Implementation tab's device control renders it; `adjustment` is a whole percentage.
 *
 * `held` is true for an adjustment the effective bidding strategy refuses (anything but Manual CPC):
 * it stays in the list, and so blocks Create through the shared refusal, until the operator changes
 * it or switches back. Its percentage box is read-only, not disabled, so keyboard and screen-reader
 * users can still reach the value. `modeOptions` is what this device's picker offers.
 */
export interface GoogleDeviceBidRowView {
  device: GoogleAdsDevice;
  label: string;
  mode: GoogleDeviceBidMode;
  adjustment: number | null;
  held: boolean;
  modeOptions: GoogleDeviceBidModeOption[];
}

/** One option of an ad-schedule `lfx-ui-select`: a day, or a time as minutes since midnight written as a string. */
export interface GoogleAdScheduleSelectOption {
  value: string;
  label: string;
}

/** Which end of an ad-schedule window a time picker sets. */
export type GoogleAdScheduleEdge = 'start' | 'end';

/** One window on one day as minutes since midnight, half-open: 24:00 is 1440. */
export interface GoogleAdScheduleSpan {
  start: number;
  end: number;
}

/**
 * Where the ad-schedule editor's "Add window" would put a new window, and, when it found nowhere,
 * why. `slot` is `null` when no day has a gap a window can fill. `fullDays` are the days skipped
 * because they already hold the per-day maximum; `earlyOnlyDays` are the days whose only free time
 * ends before 01:00, which no window can fill because an end hour of 0 is refused. Every other day is
 * covered from 00:00 to 24:00.
 */
export interface GoogleAdScheduleFreeSlot {
  slot: CampaignAdSchedule | null;
  fullDays: GoogleAdsScheduleDay[];
  earlyOnlyDays: GoogleAdsScheduleDay[];
}

export interface CampaignCreateRequest {
  eventName: string;
  eventSlug: string;
  /**
   * The event's year, `YYYY`, read from the brief's event dates (#7126). The BFF adds it to the Google
   * campaign name's event segment when the event name has none. The start day's year, or the first
   * year the dates write when no start day can be placed. Absent when the dates name no year.
   */
  eventYear?: string;
  /**
   * The Targeting segment of the Google campaign names (#7193): one of `GOOGLE_CAMPAIGN_TARGETINGS`,
   * Prospecting, Retargeting, Intent (#7198) or Other. The BFF reads an absent or unknown value as
   * Prospecting.
   */
  googleTargeting?: GoogleCampaignTargeting;
  countryCode: string;
  registrationUrl: string;
  hsToken?: string;
  /**
   * Which send surface staged this request; absent means an event email (or a paid campaign).
   * A hint only, never forwarded and never trusted: what only a newsletter may send (its image
   * slots, its subject-only A/B test, where `hubspotConfig.bodyHtmlB` is not required) is gated
   * by the BFF on the STORED brief's delivery type, which campaign-service also knows.
   */
  deliveryType?: CampaignDeliveryType;
  campaignTypes: CampaignType[];
  /**
   * The Google DAILY budget. campaign-service creates the Google budget with no period, which
   * Google treats as daily, so this is never a flight total (#4847). Spent in the ad account's
   * currency despite the name (LFXV2-3251).
   */
  budgetUsd: number;
  searchBudgetPct: number;
  startDate: string;
  endDate: string;
  keywords: CampaignCreateKeyword[];
  headlines: string[];
  descriptions: string[];
  /**
   * The first responsive search ad's pinned lines (G11, lfx-v2-campaign-service#872), Search only.
   * Absent when nothing is pinned, so the request is the one sent before pins existed.
   */
  headlinePins?: GoogleRsaTextPin[];
  descriptionPins?: GoogleRsaTextPin[];
  /**
   * The countdown-to-the-event headline (G12, lfx-v2-campaign-service#916), Search only, added to every
   * responsive search ad. Absent when the toggle is off. Sent only while the deployment says the
   * deployed campaign-service takes it (`CampaignListResult.googleCountdownEnabled`).
   */
  headlineCountdown?: GoogleHeadlineCountdown;
  /**
   * The selected Google channel's creative, one key per channel exactly as `googleAdsConfig` names
   * them upstream. At most one is populated per create, because the BFF emits one config carrying
   * one `channel` and campaign-service refuses a multi-channel Google create outright.
   *
   * `videoCreative` is deliberately absent: {@link GOOGLE_VIDEO_CREATE_SUPPORTED} is `false`, so no
   * Video campaign is created here for a creative to attach to.
   *
   * These replace a `displayHeadlines`/`displayDescriptions`/`displayBusinessName`/
   * `displayCallToAction` quartet that was declared on this request and read by nothing — no
   * producer, no consumer, and a 40-character headline bound that does not match Google's 30 for a
   * responsive display ad. A half-shaped field that no code honours is worse than an absent one:
   * the next person to need display copy finds it, fills it in, and it goes nowhere.
   */
  demandGenCreative?: GoogleDemandGenCreative;
  /**
   * The Demand Gen VIDEO ad, sent INSTEAD of {@link demandGenCreative} when the operator picks the
   * video format. The BFF refuses a Demand Gen create carrying both, as campaign-service would.
   */
  demandGenVideoCreative?: GoogleDemandGenVideoCreative;
  /**
   * The Demand Gen campaign split into named ad groups (#5226), sent INSTEAD of both creatives above:
   * campaign-service refuses the list beside either of them. At most `GOOGLE_DEMAND_GEN_MAX_AD_GROUPS`.
   */
  demandGenAdGroups?: GoogleDemandGenAdGroup[];
  /**
   * Several named ads for the single Demand Gen ad group (lfx-v2-campaign-service#482), sent INSTEAD
   * of both creatives above and never beside {@link demandGenAdGroups}. At most
   * `GOOGLE_DEMAND_GEN_MAX_ADS_PER_GROUP`.
   */
  demandGenAds?: GoogleDemandGenAd[];
  /**
   * The single Demand Gen ad group's one Google Ads Audience (#5244), a full
   * `customers/{customerId}/audiences/{id}` resource name on the campaign's own account. Never beside
   * {@link demandGenAdGroups}, whose groups each carry their own `audience`; campaign-service refuses the
   * pair. campaign-service also requires `global_marketing_ops` on the project to send one (#501).
   */
  demandGenAudience?: string;
  /**
   * The single Demand Gen ad group's demographics (linuxfoundation/lfx-v2-campaign-service#498), which
   * upstream builds into one new Audience before the budget. DEMAND GEN ONLY
   * (`GOOGLE_CHANNELS_WITH_DEMAND_GEN_DEMOGRAPHICS`). Never beside {@link demandGenAudience} or a group's
   * `audience`, since an ad group takes one Audience; a named group's own `demographics` replace these for
   * that group. Upstream refuses an object naming nothing. Not gated on `global_marketing_ops`: the four
   * lists name no account resource.
   */
  demandGenDemographics?: GoogleDemandGenDemographics;
  performanceMaxCreative?: GooglePerformanceMaxCreative;
  /**
   * The Performance Max asset group's search themes (campaign-service v1.0.31, linuxfoundation/lfx-v2-campaign-service#461): free text naming
   * the searches the campaign is for. A signal, not targeting, so Google may serve beyond them.
   *
   * Omitted when empty, on the same rule as {@link callouts}. PERFORMANCE MAX ONLY
   * (`GOOGLE_CHANNELS_WITH_SEARCH_THEMES`), and only beside a {@link performanceMaxCreative}: a theme
   * attaches to the asset group that creative creates. At most
   * `GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES`, each non-blank, at most
   * `GOOGLE_ADS_MAX_SEARCH_THEME_RUNES` runes and not repeated (case-folded). The UI withholds them on
   * any other channel and the BFF refuses every breach by name.
   */
  performanceMaxSearchThemes?: string[];
  /**
   * The Performance Max asset group's ONE audience signal (#5262; linuxfoundation/lfx-v2-campaign-service#461):
   * an existing Google Ads Audience Google treats as likely converters, as a bare audience id or a
   * `customers/{customerId}/audiences/{id}` resource name on the campaign's own account. A signal, not
   * targeting, so Google may serve beyond it.
   *
   * Omitted when blank. PERFORMANCE MAX ONLY (`GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL`), and only beside a
   * {@link performanceMaxCreative}, whose asset group it attaches to. campaign-service requires
   * `global_marketing_ops` on the project to send one (#501) and refuses it unless its deployment opts in
   * (`GOOGLE_ADS_PMAX_AUDIENCE_SIGNAL_ENABLED`).
   */
  performanceMaxAudienceSignal?: string;
  displayCreative?: GoogleDisplayCreative;
  /**
   * The Display campaign split into named ad groups (#475), sent INSTEAD of {@link displayCreative}:
   * campaign-service refuses the list beside it. At most `GOOGLE_DISPLAY_MAX_AD_GROUPS`.
   */
  displayAdGroups?: GoogleDisplayAdGroup[];
  /**
   * The Search campaign's ad images, business logo and business name (#5262), sent only on a Search
   * create and omitted when every field is empty. See {@link GoogleSearchAssets}.
   */
  searchAssets?: GoogleSearchAssets;
  /**
   * The Display campaign's audiences outside the named groups (#5262): the single ad group's five lists,
   * never beside {@link displayAdGroups} (campaign-service refuses them there), and the user lists excluded
   * from the whole campaign, which cover every group. DISPLAY ONLY: the BFF refuses it on any other channel.
   * Optional and OMITTED when every list is empty.
   */
  displayAudiences?: GoogleDisplayCampaignAudiences;
  /**
   * The places the Google campaign serves in, as ISO 3166-1 alpha-2 country codes or raw numeric
   * Google geo target constant ids — the two spellings upstream's `resolveGeoList` tells apart by
   * shape. The Implementation tab sends its country chips first and its postal-code ids after them.
   *
   * Bounded by {@link GOOGLE_ADS_MAX_GEO_TARGETS} across both spellings together.
   */
  geoTargets: string[];
  /**
   * The places the Google campaign must NOT serve in, as ISO 3166-1 alpha-2 country codes or raw
   * numeric Google geo target constant ids (which is how a CITY, region, metro or postal code is
   * addressed — the curated country map cannot express those).
   *
   * Optional and OMITTED when empty, on the same rule as {@link geoTargets}: an absent list and an
   * empty one both mean "exclude nowhere".
   *
   * Accepted on EVERY Google channel, Demand Gen included — `validateGeoPlan` puts no channel fence
   * on exclusions, unlike {@link proximityTargets}. Bounded by
   * {@link GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS}, which is counted separately from the targeted
   * list's own bound.
   *
   * A place named in BOTH lists is refused rather than resolved: the exclusion would win and the
   * campaign would not serve there at all, so a caller who wrote both did not get what either list
   * says. The two are compared by RESOLVED id, so `US` in one list and `2840` in the other clash.
   */
  excludedGeoTargets?: string[];
  /**
   * Who the targeted locations reach (`googleAdsConfig.geoTargetType`, campaign-service #700): one of
   * {@link GOOGLE_ADS_GEO_TARGET_TYPES}. Omitted means `presence`, so the Implement tab sends only
   * `presence-or-interest`. Accepted on every Google channel. Only while
   * `CampaignListResult.googleGeoTargetTypeEnabled`: the create route refuses it otherwise, never dropping
   * it, and refuses any other value by name (`googleGeoTargetTypeRefusal`).
   */
  geoTargetType?: GoogleAdsGeoTargetType;
  /**
   * `budgetUsd` is the total for the whole flight, not a daily amount (`googleAdsConfig.lifetimeBudget`,
   * lfx-v2-campaign-service#958). Search, Performance Max and Demand Gen only, with a start and end date. Only while
   * `CampaignListResult.googleTotalBudgetEnabled`: the create route refuses it otherwise, never dropping it, and refuses
   * a bad channel or flight by name (`googleTotalBudgetRefusal`).
   */
  googleLifetimeBudget?: boolean;
  /**
   * The channels every Demand Gen ad group serves on (`googleAdsConfig.demandGenChannels`, lfx-v2-campaign-service#967).
   * Demand Gen only; absent means all channels. Only while `CampaignListResult.googleDemandGenChannelsEnabled`: the
   * create route refuses it otherwise, never dropping it, and refuses a bad list or channel by name
   * (`googleDemandGenChannelsRefusal`).
   */
  googleDemandGenChannels?: GoogleDemandGenChannel[];
  /**
   * The Display campaign's frequency cap (`googleAdsConfig.frequencyCap`, lfx-v2-campaign-service#920). Display only.
   * Only while `CampaignListResult.googleFrequencyCapEnabled`: the create route refuses it otherwise, never dropping it,
   * and refuses a bad range, unit or channel by name (`googleFrequencyCapRefusal`).
   */
  googleFrequencyCap?: GoogleAdsFrequencyCap;
  /**
   * Google content labels the campaign's ads stay away from (`googleAdsConfig.excludedContentLabels`,
   * lfx-v2-campaign-service#970). Display and Demand Gen only. Only while
   * `CampaignListResult.googleContentSuitabilityEnabled`: the create route refuses them otherwise, never dropping them,
   * and refuses an unknown label or another channel by name (`googleContentLabelsRefusal`).
   */
  googleExcludedContentLabels?: GoogleAdsContentLabel[];
  /**
   * The Google campaign's tracking template, final URL suffix and custom parameters (#7571, lfx-v2-campaign-service
   * #960), on every Google channel. Only while `CampaignListResult.googleTrackingEnabled`: the create route refuses it
   * otherwise, never dropping it, and refuses a malformed value by name (`googleTrackingRefusal`).
   */
  googleTracking?: GoogleAdsTracking;
  /**
   * Websites a Display campaign must never appear on, as bare domains (`example.com`), attached
   * upstream as campaign-level negative placement criteria (campaign-service v1.0.31,
   * `googleAdsConfig.excludedPlacements`, #462). DISPLAY ONLY: campaign-service refuses the list on
   * every other channel (`validateDisplayTargeting`). Optional and OMITTED when empty. At most
   * `GOOGLE_ADS_MAX_EXCLUDED_PLACEMENTS`; a scheme, path or port is refused rather than stripped
   * (`validateExcludedPlacements`).
   */
  excludedPlacements?: string[];
  /**
   * Radius targeting around points — "everyone within N miles of the venue" — which is the one
   * location shape that is not a place in Google's geo table.
   *
   * Optional and OMITTED when empty. Refused by upstream on Demand Gen (see
   * {@link GOOGLE_CHANNELS_WITH_PROXIMITY}), so the BFF refuses a Demand Gen create carrying one by
   * name rather than letting it fail after the fact, and the builder withholds the list on any
   * channel that cannot take it. Bounded by {@link GOOGLE_ADS_MAX_PROXIMITY_TARGETS}.
   *
   * Two entries that render to the same criterion are COLLAPSED, not refused — unlike a repeated ad
   * schedule, a proximity target carries no bid modifier, so two spellings of one target cannot
   * disagree about anything.
   */
  proximityTargets?: CampaignProximityTarget[];
  /**
   * The languages the Google campaign serves in, as ISO 639-1 codes (`EN`, `DE`, `JA`) or raw
   * numeric Google language constant ids.
   *
   * Optional, and OMITTED rather than sent empty when unset — upstream reads an absent list as
   * Google's own default, which is to serve in EVERY language. So this is a narrowing, and an empty
   * array and an absent key mean the same thing, exactly as they do for `geoTargets`.
   *
   * Accepted on every Google channel — see {@link GOOGLE_CHANNELS_WITH_LANGUAGES}; on Demand Gen
   * campaign-service attaches it to the ad group. Bounded by {@link GOOGLE_ADS_MAX_LANGUAGES}. Upstream
   * resolves each ISO code against its own `languageConstants` table — which
   * {@link GOOGLE_ADS_LANGUAGE_MAP} mirrors — and refuses an unknown one rather than dropping it; a
   * numeric id skips that table and is resolved by Google.
   */
  languages?: string[];
  /**
   * When the Google campaign serves, as one or more intervals per day of the week. Left unset it
   * runs around the clock, which is Google's own default — so this list is a narrowing and an
   * absent key means the same as an empty one, exactly as {@link languages} does.
   *
   * Accepted on every Google channel — see {@link GOOGLE_CHANNELS_WITH_AD_SCHEDULES} — but on Demand
   * Gen only without a bid modifier ({@link GOOGLE_CHANNELS_WITHOUT_SCHEDULE_BID_MODIFIERS}). Bounded by {@link GOOGLE_ADS_MAX_AD_SCHEDULES}
   * overall and {@link GOOGLE_ADS_MAX_AD_SCHEDULES_PER_DAY} on any one day; both are Google's own
   * limits rather than local opinions.
   *
   * Two intervals that OVERLAP on the same day are refused, because Google rejects them — but
   * touching intervals do not overlap, so a day split at noon is two ordinary entries. An exact
   * repeat carrying the SAME bid modifier is collapsed; a repeat carrying a DIFFERENT one is
   * refused, because Google accepts one criterion per interval and the second value would be the
   * one silently dropped. That is the difference from {@link proximityTargets}, which has no field
   * two spellings could disagree about.
   */
  adSchedules?: CampaignAdSchedule[];
  /**
   * How much more, or less, the Google campaign bids on each device. Left unset it bids the same
   * everywhere, which is Google's own default — so this list is an adjustment and an absent key
   * means the same as an empty one, exactly as {@link adSchedules} does.
   *
   * Accepted on the channels in {@link GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS}, every Google
   * channel. Demand Gen and Performance Max take a device only as an exclusion, a modifier of `0`
   * ({@link GOOGLE_CHANNELS_WITH_DEVICE_EXCLUSIONS_ONLY}), and are the two channels that take
   * `CONNECTED_TV`. Performance Max also refuses a list that excludes all four devices, since the
   * campaign could then serve nowhere.
   *
   * A NON-ZERO modifier also needs the effective bidding strategy to be `manual-cpc`: Google would
   * ignore it under any other, so campaign-service refuses it (see `googleDeviceBidModifierRefusal`).
   * `0`, the exclusion, is accepted under every strategy.
   *
   * Bounded by the size of the channel's device vocabulary (`googleAdsDevicesOn`), as upstream's
   * `validateDeviceBidModifiers` bounds it: a longer list necessarily REPEATS a device, and a repeat is refused rather than
   * collapsed, because Google accepts one criterion per device and the second value would be the one
   * silently dropped. That is the same rule {@link adSchedules} applies to a repeated interval with
   * a different modifier — here every repeat qualifies, since a device has nothing else to agree on.
   */
  deviceBidModifiers?: CampaignDeviceBidModifier[];
  /**
   * The age ranges the Google campaign excludes. Left unset it serves to every age, which is
   * Google's own default, so an absent key and an empty list agree.
   *
   * EXCLUSION-ONLY is Google's shape rather than a narrowing here: campaign-level demographic
   * criteria are negative. Positive demographic targeting lives on the ad group
   * ({@link displayDemographics}), so this field cannot be mistaken for one that targets.
   *
   * Accepted on the channels in {@link GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS}; Performance Max
   * takes demographics as asset-group signals, which this client does not create, so upstream
   * refuses rather than leaving an operator to read "campaign created" with their exclusion nowhere.
   * Bounded by {@link GOOGLE_ADS_MAX_DEMOGRAPHIC_EXCLUSIONS}, applied to this list on its own.
   *
   * A repeated range is COLLAPSED, not refused — an exclusion carries no second field two spellings
   * could disagree about, so the same range written twice says one thing twice.
   */
  excludedAgeRanges?: GoogleAdsAgeRange[];
  /**
   * The genders the Google campaign excludes, on the same terms as {@link excludedAgeRanges}:
   * exclusion-only, the same channel fence, its own copy of
   * {@link GOOGLE_ADS_MAX_DEMOGRAPHIC_EXCLUSIONS}, and a repeat collapsed rather than refused.
   *
   * `UNDETERMINED` — the bucket Google puts users it could not classify into — is an ordinary
   * member: excluding it is a real choice a campaign makes.
   */
  excludedGenders?: GoogleAdsGender[];
  /**
   * The household income ranges every ad group of the campaign excludes
   * (linuxfoundation/lfx-v2-campaign-service#473). Search and Display only
   * ({@link GOOGLE_CHANNELS_WITH_INCOME_EXCLUSIONS}); capped at
   * {@link GOOGLE_ADS_MAX_DEMOGRAPHIC_EXCLUSIONS}, and a repeat is collapsed upstream.
   */
  excludedIncomeRanges?: GoogleAdsIncomeRange[];
  /** The parental statuses every ad group excludes, on the same terms as {@link excludedIncomeRanges} but Display only ({@link GOOGLE_CHANNELS_WITH_PARENTAL_EXCLUSIONS}). */
  excludedParentalStatuses?: GoogleAdsParentalStatus[];
  /**
   * The demographic dimensions every Search ad group observes (linuxfoundation/lfx-v2-campaign-service#497):
   * reported and open to a bid adjustment, with no narrowing. Search only; upstream observes every
   * value of a dimension except those its exclusions already exclude.
   */
  observedDemographics?: GoogleAdsObservedDemographic[];
  /** Display's positive demographic targeting (linuxfoundation/lfx-v2-campaign-service#499). Display only. */
  displayDemographics?: GoogleDisplayDemographics;
  /**
   * The first responsive search ad's display paths — the segments Google shows after the final
   * URL's domain, as in `example.com/kubecon/na`. Search only ({@link GOOGLE_CHANNELS_WITH_SEARCH_ADS});
   * each at most {@link GOOGLE_ADS_MAX_SEARCH_AD_PATH_WIDTH} wide, `path2` only with `path1`. Sent
   * as the campaign-level pair, which every ad that sets neither path inherits upstream.
   */
  path1?: string;
  path2?: string;
  /**
   * The Search ad group's second and third responsive search ads (#4991). The first ad stays
   * {@link headlines}, {@link descriptions}, {@link path1} and {@link path2}; with any entry here the
   * BFF sends all of them as ONE named ad group (`adGroups`), so up to
   * {@link GOOGLE_ADS_MAX_SEARCH_ADS_PER_AD_GROUP} ads in total. Absent or empty sends the single ad
   * exactly as before.
   */
  additionalSearchAds?: CampaignSearchAdRequest[];
  /**
   * Whether the Search campaign also serves on Google's Search partner network, beside Google Search
   * (campaign-service's `searchPartners`, 1.0.24). Search only; sent only when `true`, so absent and
   * `false` both mean Google Search only, as every create before this field.
   */
  searchPartners?: boolean;
  /**
   * Display only (campaign-service's `displayOptimizedTargeting`, lfx-v2-campaign-service#843): every Display ad group
   * is created with Google's optimized targeting on, so Google may reach beyond the named audiences. Sent only when
   * `true`; absent is today's behaviour (off). campaign-service refuses `true` on any other channel.
   */
  displayOptimizedTargeting?: boolean;
  /**
   * Performance Max only (campaign-service's `performanceMaxFinalUrlExpansion`, #843): the campaign opts in to final
   * URL expansion, so Google may send people to other pages of the site. Sent only when `true`; absent keeps today's
   * opt-out. campaign-service refuses `true` on any other channel.
   */
  performanceMaxFinalUrlExpansion?: boolean;
  /**
   * Campaign-level negative keywords created with the Search campaign (#4991): queries it must
   * never pay for. Search only, at most {@link MAX_NEGATIVE_KEYWORDS_PER_REQUEST}, each text on the
   * rules `parseNegativeKeywordInput` applies with Google's 80-character cap. The BFF sends the match
   * type upper-cased, as it sends {@link keywords}.
   */
  negativeKeywords?: CampaignNegativeKeywordInput[];
  /**
   * The Google campaign's callout extensions — short claims appended to the text ad, carrying no
   * link of their own.
   *
   * Optional and OMITTED when empty, not sent as `[]`. Upstream treats an absent list as "this
   * campaign has no extensions", which is what every create on this path did before the field
   * existed, so an absent key and an empty list agree — the same rule as {@link geoTargets}.
   *
   * SEARCH AND PERFORMANCE MAX (`GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS`; campaign-service
   * v1.0.31 takes them on Performance Max, linuxfoundation/lfx-v2-campaign-service#461, linked to the campaign). On Demand Gen, Display and
   * Video upstream refuses the create outright rather than dropping the list, so the UI withholds it
   * there and the BFF refuses it by name.
   */
  callouts?: string[];
  /**
   * The Google campaign's sitelink extensions — extra links rendered with the ad.
   *
   * Omitted when empty, on the same rule as {@link callouts}. SEARCH, DEMAND GEN AND PERFORMANCE MAX
   * (`GOOGLE_CHANNELS_WITH_SITELINKS`): campaign-service v1.0.31 accepts sitelinks alone on Demand
   * Gen and beside callouts and snippets on Performance Max, under the same per-entry rules as
   * Search. On Display and Video the UI withholds them and the BFF refuses them by name.
   */
  sitelinks?: CampaignSitelink[];
  /**
   * The Google campaign's structured snippets — one "Header: value, value, value" line each,
   * enumerating what the campaign offers rather than claiming anything about it.
   *
   * Omitted when empty, and Search and Performance Max only, on the same rule as {@link callouts}.
   */
  structuredSnippets?: CampaignStructuredSnippet[];
  /**
   * The existing Google Ads user lists the Search ad group targets, as full resource names
   * (`customers/{customerId}/userLists/{id}`, see `GOOGLE_ADS_USER_LIST_RESOURCE_PATTERN`).
   *
   * Upstream attaches them to the ad group under an observation-only (bid-only) audience targeting
   * setting, by design reporting on an audience rather than narrowing reach. Omitted when empty, on
   * the same rule as {@link callouts}, and SEARCH ONLY (`GOOGLE_CHANNELS_WITH_AUDIENCE_SEGMENTS`):
   * upstream refuses the create on any other channel, and the BFF refuses it by name.
   *
   * The Implement tab no longer sends this key: its lists go out as {@link campaignAudienceSegments}.
   * The BFF still accepts it, and refuses it beside that field.
   */
  audienceSegments?: string[];
  /**
   * The existing Google Ads user lists the Search CAMPAIGN observes, as full resource names
   * (`customers/{customerId}/userLists/{id}`), dispatched as `googleAdsConfig.campaignAudienceSegments`
   * (linuxfoundation/lfx-v2-campaign-service#525). Upstream adds one campaign criterion per list under
   * the campaign's targeting setting AUDIENCE bid-only, so the lists report without narrowing reach and
   * cover every ad group, including one added later.
   *
   * Omitted when empty. SEARCH ONLY, never beside {@link audienceSegments}, each entry a user list on
   * the campaign's own account with a canonical id, at most `GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS` distinct
   * lists; repeats are collapsed upstream. The BFF refuses each of those by name, except the account
   * match, which it cannot see. Needs `global_marketing_ops` on the project, as `audienceSegments` does.
   */
  campaignAudienceSegments?: string[];
  /**
   * Existing user lists the Search campaign EXCLUDES (#7134), as full resource names, sent as the Search
   * campaign's `excludedAudienceSegments` (lfx-v2-campaign-service#765): people on them, such as the
   * event's registrant list, never see its ads. Omitted when empty. SEARCH ONLY, never a list the
   * campaign also observes ({@link campaignAudienceSegments}). Needs `global_marketing_ops`, as the
   * observed lists do.
   */
  searchExcludedAudienceSegments?: string[];
  /**
   * The account's existing shared negative keyword lists to attach to the Search campaign, as full
   * resource names (`customers/{customerId}/sharedSets/{id}`), dispatched as
   * `googleAdsConfig.sharedNegativeKeywordLists` (linuxfoundation/lfx-v2-campaign-service#477, #536, #548).
   * Omitted when empty. SEARCH ONLY, at most `GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS` distinct lists;
   * repeats are collapsed. Needs `global_marketing_ops` on the project, which campaign-service checks (#6837).
   */
  sharedNegativeKeywordLists?: string[];
  /**
   * The Google campaign's call extensions — a phone number shown with the text ad.
   *
   * Omitted when empty, on the same rule as {@link callouts}, and SEARCH ONLY
   * (`GOOGLE_CHANNELS_WITH_AD_EXTENSIONS`): upstream refuses it on Performance Max too. The key is
   * campaign-service's own (`googleAdsConfig.callExtensions`), forwarded unrenamed.
   */
  callExtensions?: CampaignCallExtension[];
  /**
   * The Google campaign's promotion extensions — a discount shown with the text ad.
   *
   * Omitted when empty, on the same rule as {@link callouts}, and SEARCH ONLY
   * (`GOOGLE_CHANNELS_WITH_AD_EXTENSIONS`): upstream refuses it on Performance Max too.
   */
  promotions?: CampaignPromotion[];
  /**
   * The Google campaign's price extensions — a table of priced rows shown with the text ad.
   *
   * Omitted when empty, on the same rule as {@link callouts}, and SEARCH ONLY
   * (`GOOGLE_CHANNELS_WITH_AD_EXTENSIONS`): upstream refuses it on Performance Max too.
   */
  prices?: CampaignPriceExtension[];
  /**
   * The Google campaign's lead form asset (#7420) — a form shown with the text ad that collects the
   * lead inside Google.
   *
   * Omitted when empty, SEARCH ONLY (`GOOGLE_CHANNELS_WITH_AD_EXTENSIONS`), at most
   * `GOOGLE_ADS_MAX_LEAD_FORMS` (one). The key is campaign-service's own (`googleAdsConfig.leadForms`).
   */
  leadForms?: CampaignGoogleLeadForm[];
  /**
   * How the Google campaign bids, and the numbers that go with the strategy it names.
   *
   * All five are optional and all five are OMITTED when unset rather than sent as zero. Absent
   * `biddingStrategy` means the channel's own default (`GOOGLE_BIDDING_DEFAULT_BY_CHANNEL`), and
   * campaign-service — not this request — is what applies it. The three numbers are refused
   * upstream when they do not belong to the named strategy or channel, so sending a zero to mean
   * "none" would be sending a value, not omitting one. The conversion list is accepted on every
   * channel and under every strategy (`validateConversionActions`, `applyCampaignConversionGoal`);
   * the tab sends it only where `GOOGLE_CONVERSION_ACTION_CHANNELS` says.
   *
   * `targetRoas` is a RATIO, not a percentage: 4 is 400% return on ad spend. `cpcBid` and
   * `targetCpa` are in whole units of the ad ACCOUNT's currency.
   *
   * `conversionActions` entries are either a bare numeric id or a full
   * `customers/<id>/conversionActions/<id>` resource name — see
   * {@link GOOGLE_ADS_CONVERSION_ACTION_PATTERN}.
   */
  biddingStrategy?: GoogleBiddingStrategy;
  targetCpa?: number;
  targetRoas?: number;
  cpcBid?: number;
  conversionActions?: string[];
  project?: string;
  /**
   * Widened to `CampaignAnyPlatform` — this is the ONE request where the email channel is a legal
   * platform, because it is the only one that dispatches. The planning/refine requests keep the
   * narrow `CampaignPlatform[]`: those drive ad-copy and keyword generation, which email does not
   * use, so accepting `hubspot` there would type-check a request the generators cannot serve.
   */
  platforms?: CampaignAnyPlatform[];
  /**
   * Present ONLY when the operator confirmed creating ANOTHER campaign on platforms that already have
   * one (#4983, "ss-3"). Without it a repeat create is a retry and campaign-service returns the
   * existing campaign. See `CampaignCreateAnother`.
   */
  another?: CampaignCreateAnother;
  linkedInConfig?: LinkedInCampaignCreateRequest;
  redditConfig?: RedditCampaignCreateRequest;
  metaConfig?: MetaCampaignCreateRequest;
  microsoftConfig?: MicrosoftCampaignCreateRequest;
  /** Sent only while `CampaignListResult.twitterCreateEnabled` is an explicit yes; see {@link TwitterCampaignCreateRequest}. */
  twitterConfig?: TwitterCampaignCreateRequest;
  hubspotConfig?: HubSpotCampaignCreateRequest;
}

/**
 * The INTERNAL result of `CampaignServiceClient.createCampaigns` — not a wire shape.
 *
 * `POST /api/campaigns/create` never sends this. The controller translates it: `{ jobId }` on
 * success, `{ jobId: '', error }` on refusal, and on `enabled: false` it falls through to the
 * legacy path and answers with that path's response instead. `enabled` is a routing signal
 * between these two layers and is stripped before anything reaches the client, so a client coded
 * against it would read `undefined` forever.
 *
 * Deliberately NOT the legacy `{ jobId, result?, error? }` shape. The legacy path inline-waits up
 * to 45s and can return a finished `result`; campaign-service answers 202 with a job id and
 * nothing else, because dispatch is genuinely asynchronous there — the platforms are called by a
 * dispatcher the request does not wait for.
 *
 * `enabled: false` is a first-class outcome, not a failure: it is the steady state everywhere the
 * cutover is dark, and the caller must fall through to the legacy path rather than showing an
 * error.
 */
export interface CampaignServiceCreateResult {
  enabled: boolean;
  /** The campaign-service job id (a UUID). Poll it through the existing job-status route. */
  jobId: string | null;
  /**
   * Why the cutover could not be used for this request, when `enabled` is true but `jobId` is
   * null. Never a raw upstream error — the caller renders this.
   */
  error: string | null;
  /**
   * The create MAY have started upstream although no job can be followed: accepted with no job id,
   * or a failure after the request left that cannot be classified as a rejection. The caller must
   * treat the outcome as unresolved -- a retry could create a duplicate -- rather than as a refusal.
   */
  indeterminate?: boolean;
}

export interface CampaignCreateResult {
  platform: CampaignPlatform;
  type: CampaignType;
  campaignName: string;
  campaignId: string;
  adGroupCount: number;
  keywordCount: number;
  adCount: number;
  campaignUrl: string;
  steps: string[];
}

export interface CampaignCreateResponse {
  success: boolean;
  campaigns: CampaignCreateResult[];
  errors: string[];
}

/**
 * One platform's outcome as lfx-v2-campaign-service reports it.
 *
 * Deliberately NOT a `CampaignCreateResult`. That interface carries `type`, `campaignName`,
 * `adGroupCount`, `keywordCount`, `adCount`, `campaignUrl` and `steps`, and campaign-service's
 * `platform-result` carries none of them — it knows the platform, whether the create
 * succeeded, the upstream campaign id, the failure reason, and for HubSpot a link to the draft
 * when it could build one. Widening this into a
 * `CampaignCreateResult` with zeros and empty strings would make the implementation tab
 * render "0 ad groups · 0 keywords · 0 ads" and an empty link for a campaign that really has
 * them, which reports a successful create as an empty one. A separate, smaller type keeps the
 * absent fields absent, so nothing can render a number nobody measured.
 */
export interface CampaignPlatformResult {
  platform: string;
  ok: boolean;
  /**
   * campaign-service returned an EXISTING campaign instead of creating one (lfx-v2-campaign-service#453):
   * an idempotent retry, a "create another" whose expectation was stale (a double click, a reload,
   * a second tab), or a claim lost to a completed row. Absent from an older campaign-service.
   */
  reused?: boolean;
  /**
   * With `reused`, when the ad platform found the campaign by name and kept it instead of campaign-service returning its
   * own record (LinkedIn's same-name campaign in the campaign group, lfx-v2-campaign-service#722): what the platform
   * reported about that campaign. The brief's campaign list describes campaign-service's new record, not that older
   * campaign, so the reuse note reads these instead. Absent otherwise, and from an older campaign-service.
   */
  reusedCampaign?: CampaignReusedCampaignFacts;
  /** Which campaign on its slot this is (1 for the first). Absent from an older campaign-service. */
  slotVersion?: number;
  /** The slot's variant (Google channel, or `default`). Absent from an older campaign-service. */
  variant?: string;
  /** The funnel stage stored on the campaign. Absent for an unlabelled campaign. */
  funnelStage?: CampaignFunnelStage;
  /** The tactic stored on the campaign. Absent when none was set. */
  tactic?: CampaignTactic;
  /** Upstream platform campaign id. Present when ok, and also when the create succeeded but recording it did not — so the orphaned id is not lost. */
  campaignId?: string;
  /** HubSpot app link to the created draft. Absent when campaign-service could not build one (unknown portal id). */
  hubspotUrl?: string;
  /**
   * Operator-readable notes about best-effort steps of a SUCCESSFUL create that did not apply. For the email
   * channel this reports a hero image that could not be re-hosted: the draft exists but has no hero banner.
   */
  warnings?: string[];
  error?: string;
}

/**
 * What the UI makes of one failed platform's `error` (see `describeCampaignDispatchFailure`).
 *
 * `message` is the backend sentence to show, with the `(reason: <token>)` fragment removed when
 * `nextStep` replaces it. `nothingCreated` is true only for the fixed pre-create sentence endings
 * in `CAMPAIGN_DISPATCH_NOTHING_CREATED_SUFFIXES`.
 */
export interface CampaignDispatchFailureDescription {
  message: string;
  nextStep: string | null;
  nothingCreated: boolean;
}

/**
 * What a finished creation job left behind, normalized across both sources.
 *
 * `campaigns` is populated by the vendor-direct path and `platformResults` by the
 * campaign-service path — never both. Neither is a guarantee of content: the vendor-direct path
 * calls `completeJob` unconditionally (`campaign-proxy.service.ts`), so a run in which every
 * platform failed finishes as `done` with an empty `campaigns` and a populated `errors`. Read
 * `errors` and each result's own flag; do not treat "the job is over" as "a campaign exists".
 *
 * Kept as one type so the caller has a single "the job is over, here is what happened" value
 * rather than a nullable `CampaignCreateResponse` that reads as "nothing happened" on the
 * campaign-service path.
 */
export interface CampaignJobOutcome {
  campaigns: CampaignCreateResult[];
  errors: string[];
  platformResults?: CampaignPlatformResult[];
}

export interface CampaignJobStatus {
  status: 'running' | 'done' | 'error' | 'not_found';
  /** Populated by the in-process (vendor-direct) path only. */
  result?: CampaignCreateResponse;
  /** Populated by the campaign-service path only. See `CampaignPlatformResult` for why the two differ. */
  platformResults?: CampaignPlatformResult[];
  error?: string;
}

// ---------------------------------------------------------------------------
// Monitoring
// ---------------------------------------------------------------------------

export type PacingLabel = 'underspending' | 'normal' | 'constrained' | 'overspending';

export type ActionPriority = 'HIGH' | 'MED' | 'LOW';

export interface CampaignMetrics {
  /**
   * Account-wide reads only (#6209): the project campaign-service records the campaign for, or `null`
   * when it was created outside LFX. ABSENT on a project-scoped read, whose rows are all the project's.
   */
  recordedProjectId?: string | null;
  name: string;
  shortName: string;
  eventName: string;
  adFormat: string;
  targeting: string;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  budgetDay: number;
  totalBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  avgCpc: number;
  conversions: number;
  pacingPct: number;
  pacingLabel: PacingLabel;
  campaignId: string;
  googleAdsUrl: string;
  /**
   * Set ONLY by the campaign-service monitor path (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`); see
   * `RedditCampaignMetrics` for their meaning. On that path `pacingPct` is 0 and `pacingLabel` a
   * placeholder whenever `pacingUnknown` or `fetchFailed` is set.
   */
  pacingUnknown?: boolean;
  fetchFailed?: boolean;
  conversionsMeasured?: boolean;
  /** Campaign-service path only (#7398): the conversions' value in the account's currency. ABSENT when not reported, never 0. */
  conversionValue?: number;
  /** Campaign-service path only (#7398): Google's `campaign.primary_status`. ABSENT when not read. */
  primaryStatus?: GooglePrimaryStatus;
  /** Campaign-service path only (#7398): Google's primary status reasons, verbatim. ABSENT when Google gave none. */
  primaryStatusReasons?: string[];
  /** Campaign-service path, Search campaigns only (#7398): impression share fractions 0–1. ABSENT when not reported. */
  searchImpressionShare?: number;
  searchBudgetLostImpressionShare?: number;
  searchRankLostImpressionShare?: number;
}

export interface CampaignActionItem {
  eventName: string;
  campaigns: string[];
  /**
   * Campaign-service path only: the platform id of the one campaign the item is about, when campaign-service named it
   * and the read returned it. Lets Optimize tell which project manages it (#7076) where sibling campaigns share a name.
   */
  campaignId?: string;
  campaignUrls: Record<string, string>;
  priority: ActionPriority;
  issue: string;
  action: string;
  metrics: {
    spend: number;
    budget: number;
    pacingPct: number;
    impressions: number;
    clicks: number;
    conversions: number;
    /**
     * Campaign-service path only: true when `pacingPct` is a 0 placeholder — the item's campaign could not
     * be read or paced, or the item names no campaign at all.
     */
    pacingUnknown?: boolean;
  };
}

export interface CampaignAccountTotals {
  budgetDay: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  /** Campaign-service path only: false when no row measured conversions, so `conversions` is a 0 placeholder. */
  conversionsMeasured?: boolean;
  /** Campaign-service path only (#7398): the conversions' value in the account's currency. ABSENT when not reported, never 0. */
  conversionValue?: number;
}

export interface CampaignMonitorResponse {
  pulledAt: string;
  dateRange: { mode: string };
  campaigns: CampaignMetrics[];
  accountTotals: CampaignAccountTotals;
  actionItems: CampaignActionItem[];
  message?: string;
  /**
   * Campaign-service path only: true when the amounts are those of the account that was read (the
   * project's own connection's, or the one its recorded campaigns were created under; see
   * `googleAccountOrigin`), unconverted, in a currency nobody named — campaign-service sets no
   * `currency` for Google. The legacy read is the LF's own USD account and leaves it unset.
   */
  amountsInAccountCurrency?: boolean;
  /**
   * Campaign-service path only: the Google Ads customer that was read. ABSENT on the legacy read, and
   * on a campaign-service read that had no account to read (no campaigns recorded for the project).
   */
  accountId?: string;
  /**
   * Campaign-service path only: where the Google account that was read came from. `connection` is
   * the project's own Google Ads connection; `recorded_campaigns` means the project has no connection
   * with an account bound of its own and campaign-service read the customer its campaigns were
   * created under, through the LF system account when needed (#5622, campaign-service #592).
   * `shared_account` means an account-wide read (#6209) of the LF shared account, named because the
   * project has neither an account of its own nor campaigns recorded to take one from.
   *
   * Unrelated to the `MonitorAccountSource` request marker (`accountSource`), which says where a
   * client's account picker got its account; that marker is never set from this field.
   */
  googleAccountOrigin?: 'connection' | 'recorded_campaigns' | 'shared_account';
  /** True on an account-wide read (#6209): every campaign on the account is listed, not only the project's. */
  accountWide?: boolean;
  /**
   * Campaign-service path only: the Google Ads customer bound to the project's OWN connection, the account an
   * adoption reads its campaign under (#7380). ABSENT when the project has no connection with an account bound,
   * so a row on it can never be adopted from Monitor.
   */
  ownConnectionAccountId?: string;
}

// ---------------------------------------------------------------------------
// Keywords
// ---------------------------------------------------------------------------

export interface KeywordMetrics {
  keyword: string;
  matchType: string;
  qualityScore: number | null;
  status: string;
  adGroup: string;
  adGroupId: string;
  criterionId: string;
  campaign: string;
  campaignId: string;
  googleAdsUrl: string;
  impressions: number;
  clicks: number;
  ctr: number;
  avgCpc: number;
  spend: number;
  conversions: number;
}

export interface KeywordTotals {
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  avgCtr: number;
}

export interface KeywordMetricsResponse {
  pulledAt: string;
  days: number;
  totalKeywords: number;
  /**
   * True when the project has MORE keywords than `keywords` carries.
   *
   * The rows are the top N by impressions, so when this is set `totals` is a subtotal over that
   * slice and not the project's figures. A consumer must say so rather than render the numbers
   * flat — "Spend: $412" for a project whose real spend is higher is a wrong number, not merely
   * an incomplete one. Optional because the legacy Google Ads path cannot know: it issues a bare
   * `LIMIT 50` with no probe for a further row, so absence means "unknown", not "complete".
   */
  truncated?: boolean;
  totals: KeywordTotals;
  keywords: KeywordMetrics[];
  /**
   * Campaign-service path only: true when spend and CPC are the project's own connected account's,
   * unconverted, in a currency nobody named (`cost_micros` is "the account's native currency", with
   * no FX). The legacy read is the LF's own USD account and leaves it unset (#4807).
   */
  amountsInAccountCurrency?: boolean;
}

// ---------------------------------------------------------------------------
// Audience Demographics
// ---------------------------------------------------------------------------

export interface AudienceBucket {
  label: string;
  impressions: number;
  clicks: number;
  ctr: number;
  spend: number;
  conversions: number;
}

export interface AudienceDemographics {
  pulledAt: string;
  days: number;
  age: AudienceBucket[];
  gender: AudienceBucket[];
  device: AudienceBucket[];
}

// ---------------------------------------------------------------------------
// Campaign-service insight reads (wire shapes)
//
// These mirror campaign-service's `google-ads-keywords` and `google-ads-audience` types
// exactly, in ITS vocabulary rather than the UI's: snake_case keys, `cost_micros` instead of
// a currency amount, a `window` token instead of a day count, and CTR as a FRACTION rather
// than a percentage. They exist so the conversion into `KeywordMetricsResponse` /
// `AudienceDemographics` is one explicit, testable step instead of an inline cast.
//
// Do not widen these toward the UI shapes. The gap between the two is exactly where the unit
// conversions live, and collapsing them would let a micro-unit or a fraction reach a template
// that formats it as a currency amount or a percentage — a wrong number that renders
// perfectly.
// ---------------------------------------------------------------------------

export interface CampaignServiceKeywordRow {
  criterion_id: string;
  ad_group_id: string;
  campaign_id: string;
  ad_group_name: string;
  campaign_name: string;
  text: string;
  match_type: string;
  status: string;
  impressions: number;
  clicks: number;
  /** Micro-units of the account's native currency: divide by 1e6 for a currency amount. */
  cost_micros: number;
  /** A FRACTION (0.045), not a percentage. */
  ctr: number;
  conversions: number;
  /**
   * ABSENT when Google has not rated the keyword yet — normal for one with few impressions.
   * Optional rather than nullable because campaign-service omits the key entirely, and 0 is
   * off the 1-10 scale, so a caller must render absence as unknown and never as a low score.
   */
  quality_score?: number;
}

export interface CampaignServiceKeywords {
  window: CampaignMetricsWindow;
  rows: CampaignServiceKeywordRow[];
  row_count: number;
  /**
   * True when the project has more keywords than were returned. The rows are the TOP ones by
   * impressions, so totalling them does not give the project's whole spend.
   */
  truncated: boolean;
}

/**
 * The reporting windows campaign-service's Microsoft keyword read accepts: the subset of
 * `CampaignMetricsWindow` the Microsoft client maps to a date range (`microsoftKeywordsWindowEnum`).
 */
export type MicrosoftKeywordsWindow = (typeof MICROSOFT_KEYWORDS_WINDOWS)[number];

/**
 * campaign-service's `microsoft-ads-keywords` result, in its own vocabulary.
 *
 * The rows are the Google row shape: `criterion_id` is Microsoft's KeywordId and `ad_group_id` its
 * AdGroupId, `cost_micros` is Spend (account currency) times 10^6, and `ctr` is a fraction. Unlike
 * the Google read they come from the last FINISHED asynchronous report, not a live query.
 */
export interface CampaignServiceMicrosoftKeywords {
  window: CampaignMetricsWindow;
  /** Empty while no finished report covers every campaign the project owns (`metrics_as_of` absent). */
  rows: CampaignServiceKeywordRow[];
  row_count: number;
  truncated: boolean;
  /**
   * When the served report was REQUESTED (RFC 3339). ABSENT when no finished report covers every
   * campaign this project now owns; `rows` is then empty rather than a partial picture.
   */
  metrics_as_of?: string;
  /** True while a newer report is building, so a later read will return newer (or the first) rows. */
  metrics_pending: boolean;
  /**
   * False when Microsoft left at least one returned row's conversion count blank. Those rows carry
   * `conversions: 0`, which is then NOT a measurement, so CPA must not be computed from them.
   */
  conversions_complete: boolean;
  /** True when Microsoft flagged the served report's last day as possibly still aggregating. */
  data_incomplete: boolean;
}

/** A Microsoft keyword row as the UI renders it: the Google row without the Google Ads deep link. */
export type MicrosoftKeywordMetrics = Omit<KeywordMetrics, 'googleAdsUrl'>;

/**
 * Response of `GET /api/campaigns/microsoft/keywords`.
 *
 * Currency amounts, CTR as a percentage, like `KeywordMetricsResponse`. The report-freshness
 * fields travel with the rows so the UI can say "metrics as of ..." and "building".
 */
export interface MicrosoftKeywordMetricsResponse {
  pulledAt: string;
  /** The window the counters cover, as campaign-service reports it. */
  window: CampaignMetricsWindow;
  totalKeywords: number;
  /** True when the project has MORE keywords than `keywords` carries; `totals` is then a subtotal. */
  truncated: boolean;
  /** When the served report was requested, or `null` when no finished report covers the project yet. */
  metricsAsOf: string | null;
  /** True while a newer report is building. With `metricsAsOf: null` it means the first one is. */
  metricsPending: boolean;
  /**
   * False when at least one row's conversions were not reported (shown as 0, not measured). A
   * consumer must not present a CPA or a conversions total as complete when this is false.
   */
  conversionsComplete: boolean;
  /** True when Microsoft flagged the report's last day as still aggregating, so counters may rise. */
  dataIncomplete: boolean;
  totals: KeywordTotals;
  keywords: MicrosoftKeywordMetrics[];
}

export interface CampaignServiceAudienceBucket {
  dimension: 'age' | 'gender' | 'device';
  /** Google's own enum literal, e.g. `AGE_RANGE_25_34`. */
  value: string;
  impressions: number;
  clicks: number;
  cost_micros: number;
  /** A FRACTION (0.045), not a percentage. */
  ctr: number;
  conversions: number;
}

export interface CampaignServiceCampaignRef {
  campaign_id: string;
  brief_id: string;
}

/**
 * The answer to "which of my campaigns is this platform id?".
 *
 * An EMPTY array is a 200, not an error: the project genuinely owns no campaign with that id,
 * which is an answer a caller acts on by refusing rather than retrying.
 *
 * `matches` is an array, but on the ONE platform that has a resolver today it should never hold
 * more than one. campaign-service migration 000020 puts a unique index on
 * `(platform, platform_campaign_id)` scoped `WHERE platform = 'google-ads'`, because Google Ads
 * is a single shared customer id across every foundation — two bindings would fight over the
 * same paid campaign. So a second google-ads match is an INVARIANT VIOLATION, not a normal
 * state, and callers refuse it rather than designing around it.
 *
 * The array shape is still right, for two reasons. It makes that violation representable and
 * therefore refusable instead of silently taking the first row. And the constraint is
 * deliberately NOT global: Microsoft campaign ids are account-scoped and legitimately collide
 * across per-project connections, so when a second platform gets a resolver, multiplicity there
 * is real rather than a defect.
 */
export interface CampaignServiceCampaignResolution {
  platform_campaign_id: string;
  matches: CampaignServiceCampaignRef[];
  match_count: number;
}

/**
 * One outcome together with the request entry it belongs to.
 *
 * The pairing is what makes a keyword-action response re-orderable: the BFF groups the request
 * by campaign before dispatching, so the grouped sequence is not the request sequence — and the
 * client reads `results` POSITIONALLY against the list it sent.
 */
export interface OrderedKeywordResult {
  source: KeywordActionRequest;
  response: KeywordActionResponse;
}

/**
 * One campaign's worth of a keyword-action request, keyed by the platform AND its campaign id.
 *
 * The platform is part of the key because Google and Microsoft mint campaign ids in unrelated
 * spaces: the same digits can name one campaign on each, and folding them into one group would
 * resolve and mutate the wrong platform's campaign.
 */
export interface KeywordActionGroup {
  platform: KeywordActionPlatform;
  platformCampaignId: string;
  keywords: KeywordActionRequest[];
}

export interface CampaignServiceKeywordActionInput {
  ad_group_id: string;
  criterion_id: string;
  /** UPPERCASE upstream, unlike the UI's lowercase `KeywordActionType`. */
  action: 'PAUSE' | 'REMOVE';
}

/**
 * A Microsoft Advertising keyword action's own outcome. Mirrors `keywordItemOutcomeEnum` in
 * campaign-service's `design/brief.go`. Google's batch is atomic and its results carry none.
 */
export type CampaignServiceKeywordItemOutcome = 'APPLIED' | 'FAILED' | 'UNCONFIRMED';

export interface CampaignServiceKeywordActionResult {
  ad_group_id: string;
  criterion_id: string;
  action: 'PAUSE' | 'REMOVE';
  /**
   * Google Ads only: the criterion resource name Google returned. Present on every Google result;
   * absent on Microsoft Advertising, which has no resource names.
   */
  resource_name?: string;
  /**
   * Microsoft Advertising only: this action's own outcome, because a Microsoft batch is applied
   * item by item. ABSENT on Google, where every result on a 200 was applied.
   */
  outcome?: CampaignServiceKeywordItemOutcome;
  /** Microsoft Advertising only: the platform's error code for a FAILED or UNCONFIRMED action, when it named one. */
  error_code?: string;
}

/**
 * The outcome of one campaign's keyword batch.
 *
 * Google Ads: there is NO partial success within a batch. Upstream sends it as a single atomic
 * mutate with partial failure disabled, so `applied_count` always equals the number requested or
 * the whole request failed. Microsoft Advertising: each result carries its own `outcome`, and
 * `applied_count` counts only `APPLIED`, so it can be fewer than requested. Either way `results[i]`
 * answers `actions[i]` of the request.
 */
export interface CampaignServiceKeywordActions {
  campaign_id: string;
  results: CampaignServiceKeywordActionResult[];
  applied_count: number;
}

export interface CampaignServiceAudience {
  window: CampaignMetricsWindow;
  /** Every bucket across all three breakdowns, discriminated by `dimension`. */
  buckets: CampaignServiceAudienceBucket[];
  bucket_count: number;
}

// ---------------------------------------------------------------------------
// campaign-service account monitors (`GET /projects/{id}/connection-*/account-monitor`)
//
// campaign-service's WIRE shapes, in its vocabulary (snake_case, currency amounts in the account's
// currency, `ctr` as a PERCENTAGE). The Google Ads, LinkedIn, Meta and Reddit routes map these onto the legacy
// `CampaignMonitorResponse` / `LinkedInMonitorResponse` / `MetaMonitorResponse` / `RedditMonitorResponse`; the
// Microsoft, X and HubSpot routes have no legacy shape and return these unchanged.
// ---------------------------------------------------------------------------

/**
 * The ad platforms with an account-scoped monitor this app proxies. `google-ads` is read by the Google
 * Ads monitor route itself, from the project's own connection, and is not a Monitor tab connection
 * picker (`MonitorConnectionPlatform`), because the Google panel has no account picker.
 */
export type CampaignServiceMonitorProvider = 'google-ads' | 'linkedin-ads' | 'meta-ads' | 'reddit-ads' | 'microsoft-ads' | 'twitter-ads';

export type CampaignServiceMonitorPacingLabel = 'normal' | 'underspending' | 'constrained' | 'overspending';

export type CampaignServiceMonitorPriority = 'HIGH' | 'MED' | 'LOW';

/** The X monitor's 409 `reason`, forwarded to the client as `upstreamCode`. */
export type AccountMonitorConflictReason = (typeof ACCOUNT_MONITOR_CONFLICT_REASONS)[number];

/**
 * The account-monitor scope campaign-service is asked for (linuxfoundation/lfx-v2-campaign-service#672).
 * `account` returns every campaign on the shared ad account, whoever created it, to any campaign manager of the
 * project (#7076, campaign-service#749); `undefined` is the project-scoped read.
 */
export type CampaignServiceMonitorScope = 'account' | undefined;

/** Any mapped account-monitor response: its rows carry the platform campaign id an account-wide read labels by. */
export interface MonitorResponseWithCampaigns {
  campaigns: { campaignId: string; recordedProjectId?: string | null }[];
}

/** campaign-service `account-monitor-campaign`. */
export interface CampaignServiceAccountMonitorCampaign {
  platform_campaign_id: string;
  name: string;
  /** The platform's own status string, verbatim. */
  status: string;
  spend: number;
  impressions: number;
  clicks: number;
  /** clicks / impressions * 100 — a percentage, 0 with no impressions. */
  ctr: number;
  /** ABSENT when the platform/row could not measure conversions — not a measured 0. */
  conversions?: number;
  budget_day: number;
  total_budget: number;
  /** `YYYY-MM-DD`, empty when the platform reported none. */
  start_date: string;
  end_date: string;
  /** When true, `pacing_pct` is meaningless. */
  pacing_unknown: boolean;
  is_search_channel: boolean;
  /** When true, the row's numbers are placeholders and it was excluded from the rules. */
  fetch_failed: boolean;
  pacing_pct: number;
  /** A placeholder `normal` when `pacing_unknown` or `fetch_failed` is true. */
  pacing_label: CampaignServiceMonitorPacingLabel;
  campaign_url?: string;
  /**
   * `scope=account` reads only (linuxfoundation/lfx-v2-campaign-service#672): the project campaign-service
   * records this campaign for; absent when none does (created outside LFX).
   */
  recorded_project_id?: string;
  /**
   * Google Ads only (lfx-v2-campaign-service#818): `metrics.conversions_value` over the window, in the account's
   * currency. ABSENT when not reported — never a measured 0.
   */
  conversion_value?: number;
  /**
   * Google Ads only (lfx-v2-campaign-service#814): `campaign.primary_status`, Google's verdict on whether and how
   * the campaign serves (`status` only ever holds ENABLED, PAUSED or REMOVED). A value outside the enum arrives as
   * `UNKNOWN`. Absent when not read.
   */
  primary_status?: GooglePrimaryStatus;
  /** Google Ads only (#814): Google's `CampaignPrimaryStatusReason` names, verbatim. Absent when Google gave none. */
  primary_status_reasons?: string[];
  /**
   * Google Ads Search campaigns only (lfx-v2-campaign-service#817): fractions 0–1 over the window. Absent on every
   * other channel and when not reported.
   */
  search_impression_share?: number;
  search_budget_lost_impression_share?: number;
  search_rank_lost_impression_share?: number;
  /**
   * LinkedIn only (lfx-v2-campaign-service#825): how many creatives the campaign holds. ABSENT when it was
   * not read (a paused campaign, the creative read off, or a failed listing) — not read, never 0.
   */
  creative_count?: number;
  /** LinkedIn only (#825): lead gen form submissions over the window. ABSENT when LinkedIn did not report the metric — never 0. */
  leads?: number;
  /**
   * LinkedIn only (lfx-v2-campaign-service#931): engagement counts, reach and frequency over the window. ABSENT on an
   * older campaign-service and when nothing was measured; each field is absent when not measured, never 0.
   */
  engagement?: CampaignServiceLinkedInEngagement;
  /**
   * LinkedIn only (lfx-v2-campaign-service#874): whether the campaign's ads are serving, and why not (LinkedIn's
   * review status, rejection reasons and serving holds). Present exactly when `creative_count` is above 0; ABSENT
   * otherwise: not read, never "serving".
   */
  creative_review?: CampaignServiceLinkedInCreativeReview;
  /**
   * Reddit (lfx-v2-campaign-service#862) and Meta (#919): how many of the campaign's ads the platform's review
   * rejected (Meta: DISAPPROVED) and still holds, and the distinct rejection reasons (at most 10). Reddit's are enum
   * tokens (e.g. `BROKEN_URL`; an unknown one arrives as `OTHER`); Meta's are its own reason names, free text.
   * ABSENT when the ad review read is off or failed: not read, never 0.
   */
  ads_rejected?: number;
  ads_pending_review?: number;
  ad_rejection_reasons?: string[];
  /**
   * Meta only (lfx-v2-campaign-service#919): how many of the campaign's ads Meta reports WITH_ISSUES, and the distinct
   * issue summaries of those ads (free text, at most 10). ABSENT on the same terms as `ads_rejected`.
   */
  ads_with_issues?: number;
  ad_issue_summaries?: string[];
  /**
   * Meta only (#919): the campaign's effective status (ACTIVE, PAUSED, DELETED, ARCHIVED, IN_PROCESS, WITH_ISSUES).
   * `status` is the configured one, which reads ACTIVE for a campaign Meta will not deliver. ABSENT from an older
   * campaign-service.
   */
  effective_status?: string;
}

/**
 * campaign-service `linkedin-creative-review` (#874): what keeps a LinkedIn campaign's ads off LinkedIn, if anything.
 * `serving_state` is the first that applies over the campaign's creatives that are not archived: `serving`, `unknown`,
 * `all_rejected`, `ads_held` (each ad rejected, in review or held by LinkedIn), `campaign_hold` (held only by its
 * campaign, group or account) and `ads_paused`. Typed as `string` because a later campaign-service may add a state.
 */
export interface CampaignServiceLinkedInCreativeReview {
  serving_state: string;
  serving: number;
  rejected: number;
  in_review: number;
  held: number;
  paused: number;
  campaign_hold: number;
  archived: number;
  unknown: number;
  /** The creatives that are neither serving nor archived, rejected first; at most 20. */
  creatives?: CampaignServiceLinkedInCreativeStatus[];
  creatives_truncated: boolean;
}

/** campaign-service `linkedin-creative-status` (#874): one LinkedIn creative that is not serving. */
export interface CampaignServiceLinkedInCreativeStatus {
  creative_id: string;
  /** `rejected`, `in_review`, `held`, `paused`, `campaign_hold` or `unknown`. */
  state: string;
  /** review.status in lower case (`pending`, `approved`, `rejected`, `needs_review`, `other`); ABSENT with no review. */
  review_status?: string;
  review_status_raw?: string;
  /** LinkedIn's rejection reasons as it sent them (e.g. `MISLEADING_CLAIMS`). */
  rejection_reasons?: string[];
  is_serving?: boolean;
  /** servingHoldReasons in lower case (`form_hold`), or `other`, index for index with `serving_hold_reasons_raw`. */
  serving_hold_reasons?: string[];
  serving_hold_reasons_raw?: string[];
  intended_status?: string;
}

/** Google's `CampaignPrimaryStatus` as campaign-service passes it (lfx-v2-campaign-service#814). */
export type GooglePrimaryStatus =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'ELIGIBLE'
  | 'PAUSED'
  | 'REMOVED'
  | 'ENDED'
  | 'PENDING'
  | 'MISCONFIGURED'
  | 'LIMITED'
  | 'LEARNING'
  | 'NOT_ELIGIBLE';

/** campaign-service `account-monitor-action-item`, shared by the ad monitors and the HubSpot one. */
export interface CampaignServiceAccountMonitorActionItem {
  /** Platform campaign id on the ad monitors; campaign-service's campaign UUID on HubSpot. Empty for an account-wide item. */
  campaign_id?: string;
  /** HubSpot monitor only: the email the item is about. */
  email_id?: string;
  campaign_name?: string;
  priority: CampaignServiceMonitorPriority;
  issue: string;
  action: string;
}

/** campaign-service `account-monitor-totals`: always the sum of the `campaigns` beside it. */
export interface CampaignServiceAccountMonitorTotals {
  spend: number;
  impressions: number;
  clicks: number;
  /** ABSENT when no row measured conversions. */
  conversions?: number;
  /**
   * Google Ads only (lfx-v2-campaign-service#818): the conversions' value in the account's currency; with
   * `scope=account`, the account's own figure. ABSENT when not reported — never a measured 0.
   */
  conversion_value?: number;
  campaign_count: number;
}

/** campaign-service `account-monitor`. */
export interface CampaignServiceAccountMonitor {
  account_id: string;
  /** The REQUESTED window, echoed. */
  days: number;
  campaigns: CampaignServiceAccountMonitorCampaign[];
  action_items: CampaignServiceAccountMonitorActionItem[];
  totals: CampaignServiceAccountMonitorTotals;
  /**
   * Report-backed platforms (Microsoft Ads, X) only: when the served report was requested
   * (RFC 3339). ABSENT before the first report finishes, when every campaign is `fetch_failed`.
   */
  metrics_as_of?: string;
  /** Report-backed platforms only: first/last calendar day (inclusive) the metrics cover. */
  metrics_window_start?: string;
  metrics_window_end?: string;
  /** Report-backed platforms only: a newer report is building. */
  metrics_pending?: boolean;
  /**
   * The ad account's ISO 4217 code (`^[A-Z]{3}$`): spend and budgets are in it, unconverted.
   * ABSENT when the platform did not report one (always on Google Ads) — unknown, never a default.
   */
  currency?: string;
}

/** campaign-service `hubspot-email-monitor-email`. Rates are FRACTIONS, absent on a zero denominator. */
export interface CampaignServiceHubSpotEmailMonitorEmail {
  campaign_id: string;
  email_id: string;
  name: string;
  ab_variant: boolean;
  deleted: boolean;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  unsubscribes: number;
  spam_reports: number;
  open_rate?: number;
  click_rate?: number;
  bounce_rate?: number;
  unsubscribe_rate?: number;
  spam_rate?: number;
}

/** campaign-service `hubspot-email-monitor-totals`: the sum of the emails, rates from the sums. */
export interface CampaignServiceHubSpotEmailMonitorTotals {
  email_count: number;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  unsubscribes: number;
  spam_reports: number;
  open_rate?: number;
  click_rate?: number;
  bounce_rate?: number;
  unsubscribe_rate?: number;
  spam_rate?: number;
}

/**
 * campaign-service `hubspot-email-monitor`: PROJECT-scoped (no account id) — the marketing emails
 * campaign-service itself recorded for the project and HubSpot reports as sent in the window.
 */
export interface CampaignServiceHubSpotEmailMonitor {
  days: number;
  emails: CampaignServiceHubSpotEmailMonitorEmail[];
  action_items: CampaignServiceAccountMonitorActionItem[];
  totals: CampaignServiceHubSpotEmailMonitorTotals;
  /** ABSENT when HubSpot was not called because the project has recorded no HubSpot email. */
  metrics_as_of?: string;
  metrics_window_start?: string;
  metrics_window_end?: string;
  emails_checked: number;
  emails_not_sent_in_window: number;
  emails_unattributable: number;
  /** True when only the 50 most recently recorded campaigns were checked. */
  emails_truncated: boolean;
}

/**
 * campaign-service's connection read model (`GET /projects/{id}/connection-{provider}`), reduced to
 * the fields the Monitor tab reads. Credentials are never returned by that endpoint.
 */
export interface CampaignServiceConnection {
  id: string;
  project_id: string;
  label?: string;
  /**
   * The ad account the connection is bound to. EMPTY on a connection created credentials-first
   * (Meta allows this) whose account has not been chosen yet.
   */
  account_id: string;
  has_credentials: boolean;
  status: 'active' | 'inactive' | 'error' | 'deleted';
}

/**
 * One element of campaign-service's account discovery (`AccessibleAccount`). `id` is opaque and
 * per-provider; `label` is optional on the wire.
 */
export interface CampaignServiceAccessibleAccount {
  id: string;
  label?: string;
}

/** `GET /projects/{id}/connection-google-ads/accounts` (`list-google-ads-accounts`). */
export interface CampaignServiceAccessibleAccounts {
  accounts: CampaignServiceAccessibleAccount[];
}

/** One entry of campaign-service's `google-ads-conversion-actions` result, as it is on the wire. */
export interface CampaignServiceGoogleAdsConversionAction {
  id: string;
  resource_name: string;
  name: string;
  status: string;
  type: string;
  category: string;
  /** Absent from a campaign-service that predates lfx-v2-campaign-service#770. */
  origin?: string;
  primary_for_goal: boolean;
}

/** campaign-service `GET /projects/{project_id}/google-ads/conversion-actions` (`global_marketing_ops` on the project only, lfx-v2-campaign-service#486). */
export interface CampaignServiceGoogleAdsConversionActions {
  account_id: string;
  conversion_actions: CampaignServiceGoogleAdsConversionAction[];
  conversion_action_count: number;
}

/** One account `linkedInConfig.adAccountId` may name (`LinkedinAdsSelectableAccount`, linuxfoundation/lfx-v2-campaign-service#581). */
export interface CampaignServiceLinkedInAdsSelectableAccount {
  account_id: string;
  org_id: string;
  label: string;
  default: boolean;
}

/**
 * campaign-service `GET /projects/{project_id}/linkedin-ads/create-account` (`campaign_manager`;
 * linuxfoundation/lfx-v2-campaign-service#581): the account and organization page a LinkedIn create for the
 * project uses when `linkedInConfig.adAccountId` is omitted, and the accounts it may name, the default first.
 */
export interface CampaignServiceLinkedInAdsCreateAccount {
  account_id: string;
  org_id: string;
  label: string;
  source: 'project' | 'system';
  status: string;
  account_selection_enabled: boolean;
  selectable_accounts: CampaignServiceLinkedInAdsSelectableAccount[];
}

/** One element of campaign-service's user list read (`google-ads-user-list`, linuxfoundation/lfx-v2-campaign-service#508). */
export interface CampaignServiceGoogleAdsUserList {
  resource_name: string;
  id: string;
  name: string;
  type: string;
  membership_status?: string;
  account_status?: string;
  size_for_search?: number;
  size_range_for_search?: string;
  eligible_for_search?: boolean;
}

/** One element of campaign-service's Audience read (`google-ads-audience-resource`, linuxfoundation/lfx-v2-campaign-service#504). */
export interface CampaignServiceGoogleAdsAudience {
  resource_name: string;
  id: string;
  name: string;
  type: string;
  subtype?: string;
  status?: string;
  description?: string;
}

/**
 * campaign-service `GET /projects/{project_id}/google-ads/audiences?type=` (`global_marketing_ops` on the
 * project; linuxfoundation/lfx-v2-campaign-service#504): at most 500 entries sorted by name, `truncated`
 * when more matched.
 */
export interface CampaignServiceGoogleAdsAudiences {
  account_id: string;
  type: string;
  audiences: CampaignServiceGoogleAdsAudience[];
  audience_count: number;
  truncated: boolean;
}

/** One element of campaign-service's custom-audience read (`meta-custom-audience`, linuxfoundation/lfx-v2-campaign-service#550). */
export interface CampaignServiceMetaCustomAudience {
  id: string;
  name: string;
  subtype: string;
  description?: string;
  approximate_count_lower_bound?: number;
  approximate_count_upper_bound?: number;
}

/** campaign-service `GET /projects/{project_id}/meta-ads/custom-audiences` (`global_marketing_ops` on the project): at most 500, `truncated` when more matched. */
export interface CampaignServiceMetaCustomAudiences {
  account_id: string;
  audiences: CampaignServiceMetaCustomAudience[];
  audience_count: number;
  truncated: boolean;
}

/** One element of campaign-service's custom-audience read (`reddit-ads-custom-audience`, linuxfoundation/lfx-v2-campaign-service#549). */
export interface CampaignServiceRedditCustomAudience {
  id: string;
  name: string;
  type: string;
  status: string;
  size_lower?: number;
  size_upper?: number;
}

/**
 * campaign-service `GET /projects/{project_id}/reddit-ads/custom-audiences` (`global_marketing_ops` on the project): every
 * audience on the shared ad account, sorted by name, `truncated` when Reddit had more than 10 pages. No search upstream.
 */
export interface CampaignServiceRedditCustomAudiences {
  account_id: string;
  audiences: CampaignServiceRedditCustomAudience[];
  audience_count: number;
  truncated: boolean;
}

/** One element of campaign-service's `reddit-ads/pixels` read. */
export interface CampaignServiceRedditPixel {
  id: string;
  name: string;
  business_id?: string;
}

/**
 * campaign-service `GET /projects/{project_id}/reddit-ads/pixels` (`global_marketing_ops` on the project, #549): the
 * conversion pixels on the shared ad account, `truncated` when Reddit had more than 10 pages.
 */
export interface CampaignServiceRedditPixels {
  account_id: string;
  pixels: CampaignServiceRedditPixel[];
  pixel_count: number;
  truncated: boolean;
}

/** One element of campaign-service's `meta-lead-forms` read. */
export interface CampaignServiceMetaLeadForm {
  id: string;
  name: string;
  status: string;
}

/** campaign-service `GET /projects/{project_id}/meta-ads/lead-forms` (`global_marketing_ops` on the project): every form of the Page, at most 1000. */
export interface CampaignServiceMetaLeadForms {
  page_id: string;
  forms: CampaignServiceMetaLeadForm[];
  form_count: number;
}

/** campaign-service `GET /projects/{project_id}/meta-ads/pixels` (`global_marketing_ops`; lfx-v2-campaign-service#846). */
export interface CampaignServiceMetaPixels {
  account_id: string;
  pixels: { id: string; name: string; last_fired_time?: string }[];
  pixel_count: number;
}

/** campaign-service `GET /projects/{project_id}/meta-ads/instagram-accounts` (`global_marketing_ops`; lfx-v2-campaign-service#1130). */
export interface CampaignServiceMetaInstagramAccounts {
  account_id: string;
  instagram_accounts: { id: string; username: string }[];
  instagram_account_count: number;
}

/** campaign-service `POST /projects/{project_id}/meta-ads/audience-estimate` (lfx-v2-campaign-service#1128). The bounds only when `available`. */
export interface CampaignServiceMetaAudienceEstimate {
  account_id: string;
  status: 'available' | 'not_ready' | 'unavailable';
  audience_size_lower_bound?: number;
  audience_size_upper_bound?: number;
  countries: string[];
}

/** campaign-service `GET /projects/{project_id}/meta-ads/publisher-block-lists` (`global_marketing_ops`; 400 while brand safety is off; #848). */
export interface CampaignServiceMetaPublisherBlockLists {
  account_id: string;
  block_lists: { id: string; name: string }[];
  block_list_count: number;
}

/** campaign-service `GET /projects/{project_id}/meta-ads/custom-conversions` (`global_marketing_ops`; #1138). A state Meta did not report is absent. */
export interface CampaignServiceMetaCustomConversions {
  account_id: string;
  custom_conversions: {
    id: string;
    name: string;
    custom_event_type?: string;
    pixel_id?: string;
    last_fired_time?: string;
    is_archived?: boolean;
    is_unavailable?: boolean;
  }[];
  custom_conversion_count: number;
}

/**
 * One element of campaign-service's shared negative keyword list read (`google-ads-shared-negative-keyword-list`,
 * linuxfoundation/lfx-v2-campaign-service#715). `member_count` is absent when Google sent none.
 */
export interface CampaignServiceGoogleAdsSharedNegativeKeywordList {
  resource_name: string;
  id: string;
  name: string;
  member_count?: number;
  status: string;
}

/**
 * campaign-service `GET /projects/{project_id}/google-ads/shared-negative-keyword-lists` (`global_marketing_ops` on the
 * project; linuxfoundation/lfx-v2-campaign-service#715): the account's ENABLED negative keyword lists, sorted by name,
 * at most 500.
 */
export interface CampaignServiceGoogleAdsSharedNegativeKeywordLists {
  account_id: string;
  lists: CampaignServiceGoogleAdsSharedNegativeKeywordList[];
  list_count: number;
  truncated: boolean;
}

/** campaign-service `GET /projects/{project_id}/google-ads/user-lists` (`global_marketing_ops` on the project; linuxfoundation/lfx-v2-campaign-service#508). */
export interface CampaignServiceGoogleAdsUserLists {
  account_id: string;
  user_lists: CampaignServiceGoogleAdsUserList[];
  user_list_count: number;
  truncated: boolean;
}

/**
 * One element of campaign-service's geo target suggest (`google-ads-geo-target-suggestion`,
 * linuxfoundation/lfx-v2-campaign-service#411). `id` is the bare numeric geo target constant id, in
 * exactly the form `googleAdsConfig.geoTargets` accepts; `reach` is absent when Google sent none.
 */
export interface CampaignServiceGoogleAdsGeoTargetSuggestion {
  id: string;
  name: string;
  canonical_name: string;
  country_code: string;
  target_type: string;
  status: string;
  reach?: number;
}

/** `GET /projects/{id}/google-ads/geo-targets` (`suggest-google-ads-geo-targets`). */
export interface CampaignServiceGoogleAdsGeoTargetSuggestions {
  suggestions: CampaignServiceGoogleAdsGeoTargetSuggestion[];
  suggestion_count: number;
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// The Monitor tab's campaign-service shapes (#2519)
//
// What the BFF answers with LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR on: the account each platform's
// picker offers (the project's OWN connection's bound account), and the Microsoft Ads / X /
// HubSpot monitors mapped into this app's camelCase vocabulary.
// ---------------------------------------------------------------------------

/** The Monitor tab's ad platforms whose account picker comes from the project's own connection. */
export type MonitorConnectionPlatform = 'linkedin' | 'meta' | 'reddit' | 'microsoft' | 'twitter';

/**
 * What the project's own connection says about one platform's monitor:
 * - `connected`: a connection exists and is bound to `accountId`;
 * - `no_connection`: campaign-service has no connection of this provider for the project;
 * - `no_account`: a connection exists but no ad account is bound to it;
 * - `unavailable`: the connection could not be read, so neither of the above is known;
 * - `forbidden`: campaign-service refused the read (403). It authorizes every connection and monitor
 *   read with the project's `campaign_manager` relation, which a ROOT writer this app admits need not
 *   hold (#4837) — a standing refusal, so never reported as the retryable `unavailable`;
 * - `system_account`: the project has no connection with an account bound of its own (`no_connection`
 *   or `no_account` above), and campaign-service reads this platform's monitor through the LF system
 *   account instead, scoped to the campaigns it recorded for the project (#5889). The tab reads the
 *   monitor WITHOUT an account and the BFF picks it, so `accountId` and `label` are null.
 */
export type MonitorConnectionState = 'connected' | 'no_connection' | 'no_account' | 'unavailable' | 'forbidden' | 'system_account';

/** One platform's connection, as the Monitor tab's account picker consumes it. */
export interface MonitorConnectionAccount {
  state: MonitorConnectionState;
  /** The bound account id. Set only when `state` is `connected`. */
  accountId: string | null;
  /** The connection's own label, else the account id. Set only when `state` is `connected`. */
  label: string | null;
  /**
   * Set only when `state` is `system_account`: the project's own state behind the fallback, so a
   * refused system-account read shows the notice that state calls for ("connect" or "choose the
   * ad account").
   */
  fallbackFrom?: 'no_connection' | 'no_account';
}

/**
 * A LinkedIn, Reddit or Meta monitor read through the LF system account (#5889): the project has no
 * connection with an account bound of its own, so campaign-service read the LF account its campaigns
 * were created in, scoped to the campaigns it recorded for the project. ABSENT on a read through the
 * project's own connection, and on the legacy path.
 */
export interface MonitorSystemAccountRead {
  /** The ad account campaign-service read; NULL when it read none (no campaigns recorded for the project). */
  accountId: string | null;
  /** The panel's empty state when no campaign came back: no campaigns are recorded for the project yet. */
  emptyMessage: string;
  /** True when the read was account-wide (#6209): every campaign on the account, not only the project's. */
  accountWide?: boolean;
}

/**
 * Where the Monitor tab's LinkedIn/Reddit/Meta read got its account: the project's connection
 * (`/monitor/connections`, a pod with the cutover ON) or a legacy allowlist picker (cutover OFF).
 * Sent as `accountSource` so a pod whose flag disagrees refuses the read instead of misserving it.
 */
export type MonitorAccountSource = 'connection' | 'legacy';

/** `GET /api/campaigns/monitor/connections`. */
export interface CampaignMonitorConnections {
  /**
   * Whether the monitors are served by campaign-service (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`).
   * False means the tab keeps its legacy account lists, and `platforms` is empty.
   */
  viaCampaignService: boolean;
  platforms: Partial<Record<MonitorConnectionPlatform, MonitorConnectionAccount>>;
}

/** A Monitor panel that can show a `MonitorPanelNotice`: the connection-backed ad platforms, and the HubSpot email section. */
export type MonitorPanelKey = MonitorConnectionPlatform | 'hubspot';

/** Every panel the Monitor tab can show: Google Ads (the aggregate view) plus each `MonitorPanelKey`. */
export type MonitorTabPlatform = 'google' | MonitorPanelKey;

/** The Monitor tab's trailing-days choices; a member of `MONITOR_DATE_RANGE_OPTIONS`. */
export type MonitorDateRangeOption = (typeof MONITOR_DATE_RANGE_OPTIONS)[number];

/**
 * Why a Monitor panel shows an empty state instead of data: a connection state, the platform's metrics
 * switched off upstream, or `restricted` — the read was refused because its ad account is shared by
 * every foundation (`MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE`).
 */
export type MonitorPanelNoticeState = Exclude<MonitorConnectionState, 'connected' | 'system_account'> | 'metrics_disabled' | 'restricted';

/** The empty state a Monitor panel renders in place of its data, with the action that resolves it. */
export interface MonitorPanelNotice {
  state: MonitorPanelNoticeState;
  title: string;
  message: string;
}

/**
 * The Microsoft Ads / X account monitor as the Monitor tab renders it. The rows, totals and action
 * items are the shape the Reddit/Meta panels already render; the four freshness fields are what a
 * report-backed platform adds — its metrics come from the last finished platform report, not a
 * live read.
 */
export interface ReportBackedMonitorResponse {
  accountId: string;
  pulledAt: string;
  /** The REQUESTED window; the days the metrics actually cover are `metricsWindowStart`–`metricsWindowEnd`. */
  dateRange: { mode: string };
  campaigns: RedditCampaignMetrics[];
  accountTotals: RedditAccountTotals;
  actionItems: RedditActionItem[];
  /** When the served report was requested (RFC 3339). NULL before the first report finishes, when every row is `fetchFailed`. */
  metricsAsOf: string | null;
  /** First/last calendar day (inclusive, `YYYY-MM-DD`) the metrics cover; null with `metricsAsOf`. */
  metricsWindowStart: string | null;
  metricsWindowEnd: string | null;
  /** A newer report is building on the platform, so a later refresh returns newer (or the first) metrics. */
  metricsPending: boolean;
  /** The ad account's ISO 4217 code when campaign-service named one in the expected shape; ABSENT when unknown. */
  currency?: string;
}

/** One HubSpot marketing email on the Monitor tab. Rates are FRACTIONS (0.3 = 30%), NULL when their denominator is 0 — unknown, not 0. */
export interface HubSpotEmailMonitorRow {
  campaignId: string;
  emailId: string;
  name: string;
  abVariant: boolean;
  deleted: boolean;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  unsubscribes: number;
  spamReports: number;
  openRate: number | null;
  clickRate: number | null;
  bounceRate: number | null;
  unsubscribeRate: number | null;
  spamRate: number | null;
}

/** The sum of the emails, rates from the sums; same null rule as the rows. */
export interface HubSpotEmailMonitorTotals {
  emailCount: number;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  unsubscribes: number;
  spamReports: number;
  openRate: number | null;
  clickRate: number | null;
  bounceRate: number | null;
  unsubscribeRate: number | null;
  spamRate: number | null;
}

/** One finding of campaign-service's email rules. `emailId` joins it to its row; null for a project-wide finding. */
export interface HubSpotEmailMonitorActionItem {
  priority: CampaignServiceMonitorPriority;
  emailId: string | null;
  emailName: string;
  issue: string;
  action: string;
}

/** The HubSpot email monitor as the Monitor tab renders it. PROJECT-scoped: there is no account. */
export interface HubSpotEmailMonitorResponse {
  pulledAt: string;
  days: number;
  emails: HubSpotEmailMonitorRow[];
  totals: HubSpotEmailMonitorTotals;
  actionItems: HubSpotEmailMonitorActionItem[];
  /** Upper bound on when every email's counters were read. NULL when the project has recorded no HubSpot email, so HubSpot was not called. */
  metricsAsOf: string | null;
  /** The send-date window (UTC days, inclusive); null with `metricsAsOf`. */
  metricsWindowStart: string | null;
  metricsWindowEnd: string | null;
  emailsChecked: number;
  /** Recorded emails HubSpot reported no send of inside the window. */
  emailsNotSentInWindow: number;
  /** Recorded emails not read because their HubSpot portal is unrecorded or no longer the token's. */
  emailsUnattributable: number;
  /** Only the 50 most recently recorded campaigns were checked, so the totals may omit an email. */
  emailsTruncated: boolean;
}

// ---------------------------------------------------------------------------
// Monitor tab view models: what the Microsoft/X and HubSpot sections render, formatted once in
// computed signals so the template only reads fields (frontend checklist §4, no template functions).
// ---------------------------------------------------------------------------

/** One rendered value and the text class it is shown with (grey for a value nobody measured). */
export interface MonitorCellView {
  text: string;
  className: string;
}

/** The CPC and CPM cells of one row on the shared ad-platform Monitor panel (LinkedIn, Reddit, Meta, Microsoft Ads, X). */
export interface CampaignMonitorCostRateCells {
  cpc: MonitorCellView;
  cpm: MonitorCellView;
}

/** The fields of a monitor row its cost per conversion is computed from (#7970). */
export interface CampaignMonitorConversionCostRow {
  spend: number;
  conversions: number;
  /** `false` when `conversions` is a placeholder, not a count. */
  conversionsMeasured?: boolean;
  fetchFailed?: boolean;
}

/** An ad-platform panel's KPI tiles (LinkedIn, Reddit, Meta, Microsoft Ads, X). */
export interface AccountMonitorKpisView {
  impressions: string;
  clicks: string;
  ctr: string;
  spend: string;
  conversions: MonitorCellView;
  /** LinkedIn only: the Leads tile; null on every other platform. */
  leads: AccountMonitorLeadsKpiView | null;
}

/* LinkedIn monitor lead figures (#7397), computed by `campaign-linkedin-monitor.utils`. */
/** One LinkedIn campaign's lead figures, as the Monitor needs them. */
export interface LinkedInLeadsSummary {
  /** Lead gen form submissions, or `null` when LinkedIn did not report the metric. */
  leads: number | null;
  /** Spend over leads, or `null` when there are no leads to divide by (unreported, or a measured 0). */
  costPerLead: number | null;
}

/** The LinkedIn Monitor's lead totals, summed from the campaign rows. */
export interface LinkedInLeadsTotals extends LinkedInLeadsSummary {
  /** How many rows reported leads, and how many rows there are: the totals cover only the first. */
  reportedCount: number;
  rowCount: number;
}

/** The fields of a LinkedIn monitor row the lead figures are computed from. */
export interface LinkedInLeadsRow {
  spend: number;
  leads?: number;
  fetchFailed?: boolean;
}

/** The LinkedIn Leads tile: the summed leads, their cost per lead, and which rows they cover. */
export interface AccountMonitorLeadsKpiView {
  leads: MonitorCellView;
  /** "Cost per lead …", or null when there are no leads to divide by. */
  costPerLead: string | null;
  /** Which campaigns the tile covers: always the listed ones, which an account-wide read limits to enabled campaigns. */
  coverage: string;
}

/** The read state of one LinkedIn/Reddit/Meta/Microsoft Ads/X Monitor panel, as its screen-reader status describes it. */
export interface AccountMonitorPanelReadState {
  label: string;
  loading: boolean;
  error: string | null;
  /** A read has answered, so `campaigns` and `note` describe what the panel shows. */
  loaded: boolean;
  campaigns: number;
  /**
   * What the panel's visible empty state says, repeated verbatim so both audiences hear the same claim: its empty
   * message, or the note under the KPI strip when the totals show delivery with no campaign listed (#7189).
   */
  emptyMessage: string;
  /** The panel's totals-coverage note, or null when the totals cover every campaign. */
  note: string | null;
}

/** One campaign row of an ad-platform panel. Every metric cell is a dash when `fetchFailed`. */
export interface AccountMonitorCampaignRowView {
  /** Account-wide reads only: the other project this row is managed under, whose levers the tab withholds; null otherwise. */
  managedUnder: string | null;
  /** The account-wide read's provenance tag ("Created outside LFX", or the recording project); null otherwise. */
  provenance: string | null;
  /** LinkedIn (#874) and Reddit (#862) only: the ad review badge with its classes; null when there is nothing to flag, and on every other platform. */
  reviewBadge: (CampaignAdReviewBadge & { className: string }) | null;
  campaignId: string;
  /** The row's heading: the event name on LinkedIn, the campaign name elsewhere. */
  title: string;
  /** The full campaign name under the heading (LinkedIn only); null elsewhere. */
  subtitle: string | null;
  campaignName: string;
  status: string;
  statusClass: string;
  fetchFailed: boolean;
  flight: string;
  budget: string;
  spend: MonitorCellView;
  pacing: MonitorCellView;
  impressions: MonitorCellView;
  clicks: MonitorCellView;
  ctr: MonitorCellView;
  /** Cost per click and per thousand impressions (`campaignMonitorCostRates`); a dash when not computable. */
  cpc: CampaignMonitorCostRateCells['cpc'];
  cpm: CampaignMonitorCostRateCells['cpm'];
  conversions: MonitorCellView;
  /** Meta only (#7970): spend over conversions, or a dash; absent when no row measured conversions, and on every other platform. */
  costPerConversion?: MonitorCellView;
  /** LinkedIn only: the creative count, or "Not read". Null on every other platform. */
  creatives: MonitorCellView | null;
  /** LinkedIn only: the lead count, or "Not measured". Null on every other platform. */
  leads: MonitorCellView | null;
  /** LinkedIn only: spend over leads, or a dash when there are no leads to divide by. Null on every other platform. */
  costPerLead: MonitorCellView | null;
  /** LinkedIn only (#7549): one cell per column of the panel's `engagementColumns`, in order. Absent elsewhere. */
  engagement?: MonitorCellView[];
}

/** An ad-platform panel, rendered. `kpis` is null when no totals arrived. */
export interface AccountMonitorPanelView {
  kpis: AccountMonitorKpisView | null;
  rows: AccountMonitorCampaignRowView[];
  /** No rows and no delivery in the totals: the panel shows its empty state instead of the KPI strip (#7189). */
  empty: boolean;
  /** No rows, but the totals show delivery: the note shown under the KPI strip in place of the table (#7189); else null. */
  emptyListNote: string | null;
  /** Meta only (#7970): the rows carry `costPerConversion`, so the table shows its column. */
  showCostPerConversion?: boolean;
  /** LinkedIn only (#7549): the engagement columns this table shows, empty when campaign-service sent none. Absent elsewhere. */
  engagementColumns?: LinkedInEngagementColumn[];
}

/** The Google Ads panel's KPI tiles. */
export interface GoogleMonitorKpisView {
  impressions: string;
  clicks: string;
  /** An em dash, never 0.0%, when CTR is not computable. */
  ctr: string;
  spend: string;
  conversions: string;
  /** The account's conversion value (#7398), or `null` when campaign-service reported none: the tile is hidden, never 0. */
  conversionValue: string | null;
  /** Conversion value over spend (#7398), or `null` when either is missing or nothing was spent. */
  roas: string | null;
}

/** How a Google status is shown (#7398): the same four tones as Ad Strength. */
export type GoogleStatusTone = 'good' | 'warn' | 'bad' | 'neutral';

/** A Google Monitor row's status badge (#7398), from Google's `campaign.primary_status` and its reasons. */
export interface GoogleCampaignStatusBadge {
  label: string;
  tone: GoogleStatusTone;
  className: string;
  /** Google's reasons, in words and comma-separated, or empty when it gave none. */
  reasons: string;
}

/** Which Google Monitor table a CSV export holds (#7382). */
export type GoogleMonitorCsvTable = 'campaigns' | 'keywords';

/**
 * A rule of the legacy Google monitor (`campaign-metrics.service.ts`) whose advice differs by channel (#7379):
 * keyword advice only applies to Search, so Display, Demand Gen and the other channels get advice without it.
 */
export type GoogleLegacyAdviceRule = 'limited' | 'underspending' | 'high_cpc';

/** A legacy rule's advice for a Search campaign and for any other channel. */
export interface GoogleLegacyAdvice {
  search: string;
  nonSearch: string;
}

/** How a Google Ads row of the Monitor campaign table is named (#7246): see `googleMonitorRowName`. */
export interface GoogleMonitorRowName {
  /** The event name parsed from the campaign name, or the full name when it has none. */
  title: string;
  /** The full campaign name, or `null` when `title` already is it. */
  fullName: string | null;
}

/** One row of the Google Ads campaign table. */
export interface GoogleMonitorCampaignRowView {
  /** The account-wide read's provenance tag ("Created outside LFX", or the recording project); null otherwise. */
  provenance: string | null;
  /** Whether the row offers Adopt (#7380): an account-wide row created outside LFX, with a platform campaign id. */
  adoptable: boolean;
  campaignId: string;
  title: string;
  /** The full campaign name, copied by the row's copy button. */
  name: string;
  /** The full campaign name shown under the title (#7246), or `null` when the title already is the full name. */
  fullName: string | null;
  /** The READ WINDOW's first and last days, the same on every row: Google reports no flight dates (#7246). */
  startDate: string;
  endDate: string;
  totalBudget: string;
  spend: string;
  impressions: string;
  clicks: string;
  ctr: string;
  avgCpc: string;
  conversions: string;
  /** Google's primary status (#7398), or `null` when it was not read: no badge. */
  statusBadge: GoogleCampaignStatusBadge | null;
  /** Conversion value and ROAS (#7398): an em dash when not reported, never 0. */
  conversionValue: string;
  roas: string;
  /** Search impression share and the shares lost to budget and rank (#7398): an em dash off Search or when not reported. */
  impressionShare: string;
  budgetLostImpressionShare: string;
  rankLostImpressionShare: string;
  pacingBarClass: string;
  /** Bar width in percent, capped at 100. */
  pacingBarWidth: number;
  pacingText: string;
}

/** The Google Ads keyword totals strip. */
export interface KeywordTotalsView {
  impressions: string;
  clicks: string;
  avgCtr: string;
  spend: string;
  conversions: string;
}

/** One row of the visible keyword page. */
export interface KeywordRowView {
  trackKey: string;
  keyword: string;
  /** The full campaign name, copied by the row's copy button. */
  campaign: string;
  campaignLabel: string;
  matchType: string;
  matchTypeClass: string;
  qualityScore: string;
  qualityScoreClass: string;
  impressions: string;
  clicks: string;
  ctr: string;
  avgCpc: string;
  spend: string;
  conversions: string;
}

/** One platform button on the Monitor tab, styled for its selected state. */
export interface MonitorPlatformButtonView {
  className: string;
  /** The brand background when selected, null otherwise. */
  background: string | null;
}

/** A platform's selected-button colours: its brand background and a foreground that clears WCAG AA (4.5:1) on it. */
export interface MonitorPlatformButtonColors {
  background: string;
  foreground: string;
  /** The Tailwind text class that renders `foreground`. */
  textClass: 'text-white' | 'text-gray-950';
}

/** The HubSpot section's KPI tiles; rates are `MonitorCellView`s so an unknown one renders grey. */
export interface HubSpotKpisView {
  emails: string;
  sent: string;
  delivered: string;
  opens: string;
  clicks: string;
  bounces: string;
  openRate: MonitorCellView;
  clickRate: MonitorCellView;
  bounceRate: MonitorCellView;
}

export interface HubSpotEmailRowView {
  emailId: string;
  name: string;
  abVariant: boolean;
  deleted: boolean;
  sent: string;
  delivered: string;
  opens: string;
  clicks: string;
  spamReports: string;
  openRate: MonitorCellView;
  clickRate: MonitorCellView;
  bounceRate: MonitorCellView;
  unsubscribeRate: MonitorCellView;
}

export interface HubSpotActionItemView {
  priority: CampaignServiceMonitorPriority;
  priorityClass: string;
  heading: string;
  action: string;
}

/**
 * The HubSpot section, rendered. `emptyMessage` is set exactly when there are no rows, and says
 * "nothing was sent" only when the coverage counts show nothing was skipped.
 */
export interface HubSpotMonitorView {
  emptyMessage: string | null;
  kpis: HubSpotKpisView;
  rows: HubSpotEmailRowView[];
  actionItems: HubSpotActionItemView[];
}

// ---------------------------------------------------------------------------
// Optimization Actions
// ---------------------------------------------------------------------------

export type KeywordActionType = 'pause' | 'remove';

/**
 * The ad platforms whose keywords can be paused or removed from the Optimize tab: campaign-service's
 * `apply-keyword-actions` serves Google Ads and Microsoft Advertising only.
 */
export type KeywordActionPlatform = Extract<CampaignPlatform, 'google-ads' | 'microsoft-ads'>;

export interface KeywordActionRequest {
  /** The ad platform's own campaign id (Google's or Microsoft's numeric id), not campaign-service's UUID. */
  campaignId: string;
  adGroupId: string;
  /** Google Ads: the criterion id. Microsoft Advertising: the KeywordId (`criterion_id` on its keyword rows). */
  criterionId: string;
  action: KeywordActionType;
  /**
   * The platform the ids belong to. OPTIONAL and defaulting to `google-ads`, so every request sent
   * before Microsoft keyword actions existed keeps its meaning. Microsoft is reachable only through
   * campaign-service (the legacy keyword path is Google-only).
   */
  platform?: KeywordActionPlatform;
}

export interface KeywordActionResponse {
  success: boolean;
  action: KeywordActionType;
  keyword: string;
  message: string;
}

export interface BulkKeywordActionRequest {
  keywords: KeywordActionRequest[];
  action: KeywordActionType;
}

export interface BulkKeywordActionResponse {
  success: boolean;
  total: number;
  succeeded: number;
  failed: number;
  results: KeywordActionResponse[];
}

// ---------------------------------------------------------------------------
// LinkedIn Ads Monitoring
// ---------------------------------------------------------------------------

export type LinkedInPacingLabel = 'underspending' | 'normal' | 'constrained' | 'overspending';
export type LinkedInActionPriority = 'HIGH' | 'MED' | 'LOW';

export interface LinkedInCreativeMetrics {
  creativeId: string;
  creativeName: string;
  impressions: number;
  clicks: number;
  ctr: number;
  spend: number;
  conversions: number;
  status: string;
}

/** A LinkedIn campaign's ad review and serving status (#874), campaign-service's `creative_review` in this app's vocabulary. */
export interface LinkedInCreativeReview {
  /** campaign-service's `serving_state`, verbatim (`serving`, `all_rejected`, `ads_held`, `ads_paused`, `campaign_hold`, `unknown`). */
  servingState: string;
  serving: number;
  rejected: number;
  inReview: number;
  held: number;
  paused: number;
  campaignHold: number;
  /** The distinct rejection reasons of the listed creatives, as LinkedIn sent them (`MISLEADING_CLAIMS`), sorted. */
  rejectionReasons: string[];
  /** The distinct LinkedIn-own hold reasons of the listed held creatives, lower case (`form_hold`), sorted. */
  holdReasons: string[];
  /**
   * campaign-service lists at most 20 non-serving creatives, rejected first, then held. These say its list left out
   * some of the rejected (or held) ones, so `rejectionReasons` (or `holdReasons`) may be missing some. The counts still
   * cover every creative.
   */
  rejectionReasonsPartial: boolean;
  holdReasonsPartial: boolean;
}

/** How an ad review badge reads: `danger` the platform will not serve the ads, `warning` some are rejected, `info` in review, `neutral` paused. */
export type CampaignAdReviewTone = 'danger' | 'warning' | 'info' | 'neutral';

/**
 * The Monitor's ad review badge on a LinkedIn (#874), Reddit (#862) or Meta (#919) campaign row, from
 * `linkedInCreativeReviewBadge`, `redditAdReviewBadge` or `metaAdReviewBadge`; also one Meta ad's badge in the
 * Optimize ads list (`metaAdReviewView`).
 */
export interface CampaignAdReviewBadge {
  label: string;
  tone: CampaignAdReviewTone;
  /** The reason in a sentence, e.g. "All 2 ads rejected by LinkedIn's review: Misleading claims". */
  detail: string;
}

/** The LinkedIn names of the ad review tone and badge (#874), kept for their existing callers. */
export type LinkedInCreativeReviewTone = CampaignAdReviewTone;
export type LinkedInCreativeReviewBadge = CampaignAdReviewBadge;

export interface LinkedInCampaignMetrics {
  /**
   * Account-wide reads only (#6209): the project campaign-service records the campaign for, or `null`
   * when it was created outside LFX. ABSENT on a project-scoped read, whose rows are all the project's.
   */
  recordedProjectId?: string | null;
  /**
   * Campaign-service path only (lfx-v2-campaign-service#874): the campaign's ad review and serving status, mapped
   * by `linkedInCreativeReviewFromWire`. ABSENT when campaign-service did not read it: the Monitor shows nothing.
   */
  creativeReview?: LinkedInCreativeReview;
  campaignId: string;
  campaignName: string;
  eventName: string;
  status: string;
  totalBudget: number;
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  pacingPct: number;
  /** ABSENT only on the campaign-service path, when `pacingUnknown` or `fetchFailed` is set — see `RedditCampaignMetrics`. */
  pacingLabel?: LinkedInPacingLabel;
  creatives: LinkedInCreativeMetrics[];
  startDate: string;
  endDate: string;
  /**
   * Set ONLY by the campaign-service monitor path (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`); see
   * `RedditCampaignMetrics` for their meaning. On that path `creatives` is always empty —
   * campaign-service does not read LinkedIn creative analytics.
   */
  pacingUnknown?: boolean;
  fetchFailed?: boolean;
  conversionsMeasured?: boolean;
  /**
   * Campaign-service path only: whether campaign-service read the creative count (`creativeCount`).
   * `false` when it did not (a paused campaign, or the creative read off), so the empty `creatives`
   * is not a count of zero. Absent on the legacy path, which counts `creatives`.
   */
  creativesMeasured?: boolean;
  /** Campaign-service path only: the creative count campaign-service read. Present exactly when `creativesMeasured` is true. */
  creativeCount?: number;
  /** Campaign-service path only: lead gen form submissions over the window. ABSENT when LinkedIn did not report them — never 0. */
  leads?: number;
  /** Campaign-service path only (#7549): engagement counts, reach and frequency; ABSENT when campaign-service sent none. */
  engagement?: LinkedInEngagement;
}

export interface LinkedInAccountTotals {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  campaignCount: number;
  /** Campaign-service path only: false when no row measured conversions, so `conversions` is a 0 placeholder. */
  conversionsMeasured?: boolean;
}

export interface LinkedInActionItem {
  priority: LinkedInActionPriority;
  campaignName: string;
  issue: string;
  action: string;
}

export interface LinkedInMonitorResponse {
  accountLabel: string;
  pulledAt: string;
  dateRange: { mode: string };
  campaigns: LinkedInCampaignMetrics[];
  accountTotals: LinkedInAccountTotals;
  actionItems: LinkedInActionItem[];
  /**
   * Campaign-service path only: the ad account's ISO 4217 code, set only when campaign-service
   * named one in the expected shape. ABSENT on the legacy path and whenever it is unknown.
   */
  currency?: string;
  /** Campaign-service path only: see `MonitorSystemAccountRead`. */
  systemAccountRead?: MonitorSystemAccountRead;
}

// ---------------------------------------------------------------------------
// Reddit Ads Monitoring
// ---------------------------------------------------------------------------

export type RedditPacingLabel = 'underspending' | 'normal' | 'constrained' | 'overspending';
export type RedditActionPriority = 'HIGH' | 'MED' | 'LOW';

export interface RedditCampaignMetrics {
  /**
   * Account-wide reads only (#6209): the project campaign-service records the campaign for, or `null`
   * when it was created outside LFX. ABSENT on a project-scoped read, whose rows are all the project's.
   */
  recordedProjectId?: string | null;
  campaignId: string;
  campaignName: string;
  status: string;
  totalBudget: number;
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  pacingPct: number;
  /**
   * ABSENT only on the campaign-service path, when `pacingUnknown` or `fetchFailed` is set: there
   * is no label to show, and campaign-service's placeholder ("normal") is not passed on.
   */
  pacingLabel?: RedditPacingLabel;
  startDate: string;
  endDate: string;
  /**
   * Set ONLY by the campaign-service monitor path (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`); the
   * legacy path never sets them. `pacingUnknown`: pacing could not be computed (no flight dates
   * or no usable budget), so `pacingPct` is a 0 placeholder. `fetchFailed`: this row's upstream
   * metrics could not be trusted, so its numbers are zero placeholders. `conversionsMeasured`:
   * false when the platform did not measure conversions, so `conversions` is a 0 placeholder,
   * not a measured zero.
   */
  pacingUnknown?: boolean;
  fetchFailed?: boolean;
  conversionsMeasured?: boolean;
  /**
   * Campaign-service path only (lfx-v2-campaign-service#862): the campaign's ad review, mapped by
   * `redditAdReviewFromWire`. ABSENT when campaign-service did not read it: the Monitor shows nothing.
   */
  adReview?: RedditAdReview;
}

/** A Reddit campaign's ad review (lfx-v2-campaign-service#862), campaign-service's `ads_rejected`, `ads_pending_review` and `ad_rejection_reasons`. */
export interface RedditAdReview {
  rejected: number;
  pendingReview: number;
  /** Reddit's rejection reasons, verbatim and sorted, e.g. `BROKEN_URL`. */
  rejectionReasons: string[];
}

export interface RedditAccountTotals {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  campaignCount: number;
  /** Campaign-service path only: false when no row measured conversions, so `conversions` is a 0 placeholder. */
  conversionsMeasured?: boolean;
}

export interface RedditActionItem {
  priority: RedditActionPriority;
  campaignName: string;
  issue: string;
  action: string;
}

export interface RedditAccountOption {
  key: string;
  label: string;
}

export interface RedditMonitorResponse {
  accountLabel: string;
  pulledAt: string;
  dateRange: { mode: string };
  campaigns: RedditCampaignMetrics[];
  accountTotals: RedditAccountTotals;
  actionItems: RedditActionItem[];
  /**
   * Campaign-service path only: the ad account's ISO 4217 code, set only when campaign-service
   * named one in the expected shape. ABSENT on the legacy path and whenever it is unknown.
   */
  currency?: string;
  /** Campaign-service path only: see `MonitorSystemAccountRead`. */
  systemAccountRead?: MonitorSystemAccountRead;
}

// ---------------------------------------------------------------------------
// HubSpot Email Templates
// ---------------------------------------------------------------------------

/**
 * One HubSpot marketing email, as the template picker lists it.
 *
 * `id` is the only field campaign-service guarantees, and it is the one that matters: it is what
 * `hubspotConfig.sourceEmailId` takes, and that field is REQUIRED with no default — staging an
 * email clones a template, so without a choice here the email channel cannot dispatch at all.
 *
 * `state` is worth rendering. A template can be a DRAFT, and cloning one is legitimate but worth
 * seeing first. Note it can never say ARCHIVED: HubSpot models archival as a separate flag rather
 * than a lifecycle state, and this search does not request archived rows, so they are absent from
 * the result entirely rather than present with a different `state`.
 *
 * `updatedAt` earns its place because two templates routinely share a name — the date is what
 * tells them apart. The service already returns the list most-recently-updated first.
 */
export interface HubSpotMarketingEmail {
  /**
   * Never empty in practice — the service declares it Required — but a row that somehow arrives
   * without one is not selectable, because this is the value `sourceEmailId` takes. Callers
   * should drop such a row rather than render it as a choice that cannot be made.
   */
  id: string;
  name?: string;
  subject?: string;
  state?: string;
  updatedAt?: string;
}

/**
 * What the template search returns.
 *
 * `enabled: false` is a first-class outcome rather than a failure, matching the other
 * campaign-service reads: it means **no HubSpot connection resolved for this project id**, which
 * is the steady state until someone connects one. The picker renders a "connect HubSpot" empty
 * state for it, not an error.
 *
 * It does NOT isolate "not connected yet". campaign-service reaches that typed 404 whenever the
 * connection row is absent, and a project id that does not exist has no row either — so a
 * mistyped slug produces the same answer as an unconfigured project. The empty state should name
 * the project it queried, so a typo is visible rather than reported as a missing integration.
 * A bad or undecryptable credential is a DIFFERENT status (400/500/503) and is not swallowed
 * here.
 *
 * **An empty query returns a BOUNDED first screen, not the whole portal.** campaign-service caps
 * an unfiltered listing at 500 because an empty needle matches every row, and it takes the first
 * N in SERVER order before sorting them — so the screen is "recent emails to pick from", NOT a
 * guarantee of the newest in the portal. `possiblyTruncated` says when that cap may have bitten,
 * because the wire result carries no pagination field and a capped 500 is byte-identical to a
 * complete 500.
 *
 * A FILTERED search is exempt from that 500-row cap — truncating one would report an email that
 * exists as absent — but it is NOT unbounded, which an earlier version of this comment claimed.
 * campaign-service walks at most `maxListPages = 200` and returns an error on exhausting them
 * rather than a partial list, so a filtered search is COMPLETE-OR-ERROR: it either matched across
 * every page or it failed. That is why `possiblyTruncated` is always false for one.
 *
 * The cost is latency: `q` never reaches HubSpot — its list endpoint cannot be queried by name or
 * subject — so campaign-service walks the pages and matches name-or-subject case-insensitively
 * in-process. On a large portal a typed query is a slow call, which is why the picker must
 * debounce rather than search per keystroke, and why callers should not assume unlimited
 * traversal time.
 */
export interface HubSpotEmailSearchResult {
  enabled: boolean;
  emails: HubSpotMarketingEmail[];
  /**
   * Whether this list may have been cut off by the unfiltered cap.
   *
   * True only for an EMPTY query that came back exactly at the cap — the one case where a
   * complete portal listing and a truncated first screen are indistinguishable on the wire.
   *
   * A filtered search is COMPLETE-OR-ERROR rather than truncatable: campaign-service's walk is
   * capped at 200 pages and returns an error on exhausting it, never a partial list. So this is
   * always false for a filtered search — not because the walk is unbounded, but because a partial
   * one fails instead of answering.
   *
   * The picker should say "showing the first 500 — type to search the rest" rather than
   * presenting the list as everything. NOT "the 500 most recent": the service takes the first 500
   * rows in server order and sorts them AFTER truncating, so the set is not the portal's newest
   * 500 and telling the user otherwise would be a second falsehood on top of the first.
   */
  possiblyTruncated: boolean;

  /** Why the search could not run, when `enabled` is true but the list is empty for a reason. */
  error: string | null;
}

// ---------------------------------------------------------------------------
// Keyword actions
// ---------------------------------------------------------------------------

/**
 * One keyword action's outcome as the UI stores it.
 *
 * `state` is derived ONCE when the result is recorded, not in the template: a keyword action has
 * THREE outcomes and `success` can only express two. An UNCONFIRMED action may already have
 * applied, and a retried REMOVE is irreversible — so rendering it as "failed" invites exactly
 * the retry that must not happen.
 */
export interface KeywordActionOutcome {
  success: boolean;
  message: string;
  state: 'done' | 'unconfirmed' | 'failed';
  /**
   * The action this outcome answers, recorded when the response lands — not looked up from what was
   * last asked, which a re-read or a newer click can change while the request is out. The Optimize
   * tab's removed-keyword set is derived from this field, so it is the one record of a confirmed REMOVE.
   */
  action?: KeywordActionType;
}

// ---------------------------------------------------------------------------
// HubSpot UTM
// ---------------------------------------------------------------------------

/**
 * One campaign as campaign-service returns it.
 *
 * `utm` is OPTIONAL because a campaign can exist with no token configured — a real state, not a
 * missing answer. The legacy BFF path fabricated a token from the id and name when HubSpot had
 * none; upstream does not, and neither does the conversion, because a fabricated token attributes
 * traffic to a campaign HubSpot cannot report on.
 */
export interface CampaignServiceHubSpotCampaign {
  id: string;
  name: string;
  utm?: string;
  start_date?: string;
}

export interface CampaignServiceHubSpotCampaigns {
  campaigns: CampaignServiceHubSpotCampaign[];
  /**
   * Mirrors campaign-service's `capped` on `GET /projects/{id}/connection-hubspot/campaigns`.
   *
   * True when the search could NOT be shown to be COMPLETE — which is broader than "truncated".
   * It covers HubSpot reporting more matches than it returned, and equally the cases where
   * completeness is simply unknown: an absent `total`, or one that contradicts the rows (negative,
   * or fewer than were returned). All of them fail CLOSED, because "we cannot tell" must not be
   * reported as the proven absence a caller acts on.
   *
   * While it is true, absence from `campaigns` is NOT proof the campaign does not exist, and the
   * UI must not offer an unqualified create — that would duplicate a campaign in a namespace
   * shared by everyone on the portal.
   */
  capped: boolean;
}

/**
 * The UTM lookup's HubSpot searches (#6505): the event's own search, whose answer decides what was
 * found and whether Create is offered, and the campaigns a broad search found that name the event,
 * offered as extra choices only.
 */
export interface CampaignServiceHubSpotEventSearch {
  payload: CampaignServiceHubSpotCampaigns;
  related: CampaignServiceHubSpotCampaign[];
}

export interface HubSpotUtmLookupResult {
  found: boolean;
  hs_utm: string | null;
  campaign_name: string;
  all_matches: { name: string; hs_utm: string }[];
  /**
   * True when the search cannot be PROVEN complete.
   *
   * Not strictly truncation, which is what an earlier version of this comment claimed. Both
   * producers set it more broadly: campaign-service reports it when HubSpot's `total` is absent
   * or contradicts the returned count (`resp.Total == nil || *resp.Total != len(out)`), and the
   * legacy path did the same for an omitted or unusable total. A response that cannot describe
   * its own completeness must not resolve to the proven absence that licenses a create.
   *
   * So a consumer may use this to SUPPRESS a create, but must not tell the operator that HubSpot
   * matched more than it returned — that is only one of the reasons this is set, and stating it
   * for an absent total sends them to narrow a term when the real remedy is to check the name.
   */
  capped: boolean;

  /**
   * True when a match may exist that this result does not show — for ANY reason.
   *
   * The union of `capped` and "upstream returned rows that local scoring rejected". Both mean
   * absence is not proof of non-existence, which is what the UI acts on: it offers the create
   * only when this is false, because creating on an inconclusive search duplicates a campaign
   * in a shared namespace. Kept separate from `capped` so the UI never claims HubSpot truncated
   * a result it did not truncate — the two answers differ in what the operator should DO
   * (narrow the term vs check the name), and one flag could not say both.
   */
  inconclusive: boolean;
}

/** A HubSpot UTM token the operator typed (#6552): the token to use, or why it cannot be used. */
export interface HubSpotUtmTokenInput {
  token: string | null;
  error: string | null;
}

export interface HubSpotUtmCreateResult {
  created: boolean;
  hs_utm: string | null;
  campaign_name: string;
}

// ---------------------------------------------------------------------------
// Campaign List (Query Service)
// ---------------------------------------------------------------------------

/**
 * One platform's line in the Implement tab's "Already created for this event" panel (#4983): how
 * many live campaigns the event already has there, and the sentence that says so.
 */
export interface CampaignExistingPlatformNotice {
  platform: string;
  label: string;
  count: number;
  message: string;
}

/** One live campaign in that panel, with its display values resolved for the template. */
export interface CampaignExistingRow {
  id: string;
  /** The platform id (`google-ads`, …), for matching; `platformLabel` is what is shown. */
  platform: string;
  platformLabel: string;
  name: string;
  status: string;
  /** The slot as text: the number, or '—' when the index does not record it. */
  slot: string;
  /** Channel, stage, tactic and created date as text, '—' when absent. */
  labels: CampaignLabelColumns;
  /**
   * The campaign-service brief the campaign belongs to, which the per-row Ad Strength read is scoped
   * to. Absent on a row for a campaign just created in this session and not indexed yet.
   */
  briefId?: string;
  /**
   * True for a live Google Ads campaign (created on Google and not removed there), whose Ad Strength
   * can be read (#7137). Absent (false) on a just-created row until the index lists it.
   */
  adStrengthReadable?: boolean;
  /**
   * The `If-Match` for abandoning this row (#7148): set only on a row whose create was left
   * unresolved and that carries its brief and etag, which is when the Abandon control is shown.
   */
  abandonEtag?: string;
}

/**
 * A campaign as the platform's Query Service indexes it.
 *
 * Mirrors campaign-service's `CampaignDoc` (`internal/infrastructure/indexer/contract.go`)
 * field for field, in the SNAKE_CASE the index stores — this is a wire shape, not a UI model,
 * and renaming here would hide drift rather than absorb it.
 *
 * Read from Query Service rather than campaign-service deliberately: `docs/architecture.md` D5
 * and `docs/api-catalog.md` rule 3 give Query Service ownership of lists, and campaign-service
 * has no list endpoint by DESIGN. An earlier attempt to add one (campaign-service PR #117) was
 * withdrawn for exactly this reason — the absent route is a decision, not a gap.
 *
 * `platform_campaign_id` is optional because it is absent until the ad platform confirms the
 * create; a campaign row exists before its upstream id does.
 */
export interface CampaignIndexDoc {
  id: string;
  project_id: string;
  brief_id: string;
  platform: string;
  platform_campaign_id?: string;
  campaign_name: string;
  status: string;
  version: number;
  /**
   * The `If-Match` validator for a write against this campaign, DERIVED from `version`.
   *
   * Not an indexed field — the index stores `version` alone. campaign-service's ETag is exactly
   * `"<version>"`, quotes included (`briefETag`), so the server derives it once here rather than
   * leaving every caller to re-derive a wire format they would have to read Go source to learn.
   * A caller that quoted it differently would get a 412 that looks like a concurrent edit.
   */
  etag?: string;
  /**
   * How the campaign was CREATED to bid, as campaign-service recorded it (#3299,
   * linuxfoundation/lfx-v2-campaign-service#332). ABSENT when not recorded — a campaign created
   * before the field existed, an adopted one, or a Google Ads one — and never read as `automatic`.
   * Typed `string` because it is read from the index, which this app does not control; only the
   * two documented values are rendered.
   */
  bidding_strategy?: string;
  /**
   * The manual max cost-per-click bid campaign-service most recently set — the starting bid, then
   * whatever the bid lever set. USD on LinkedIn; the ad account's own currency everywhere else.
   * ABSENT when the service never set one.
   */
  max_cpc_bid?: number;
  /**
   * The budget campaign-service recorded for this campaign: the create's, then whatever the budget
   * lever set, in whole units of the currency the platform budgets in: USD for LinkedIn and Reddit,
   * the ad account's own currency for Google Ads, Meta, Microsoft Advertising and X. Indexed from campaign-service v1.0.49
   * (lfx-v2-campaign-service#712), together with `budget_type` or not at all. ABSENT on a document
   * indexed before that release, or when the service recorded no budget.
   */
  budget_amount?: number;
  /** The pacing of `budget_amount`. Typed `string` because it is read from the index, which this app does not control. */
  budget_type?: string;
  /**
   * `true` when campaign-service bound this campaign by adopting it rather than creating it
   * (lfx-v2-campaign-service#366), ABSENT otherwise — never `false`. Absent also means "not
   * recorded": a deployment before #366, or a campaign adopted before the marker existed on its
   * platform. An adopted campaign can be paused from LFX One but never resumed (campaign-service
   * refuses with 409 `reason: "campaign_adopted"`). The BFF keeps only a literal `true`.
   */
  adopted?: boolean;
  /**
   * Which campaign on its `(brief, platform, variant)` slot this is: 1 for the first, 2+ for a
   * deliberate second (`new_version`). campaign-service's indexer always emits it
   * (`CampaignDoc.SlotVersion`, `internal/infrastructure/indexer/contract.go`), but documents indexed
   * before the field existed lack it until the campaign's next write, so absence means "not
   * recorded", not slot 1. Unrelated to `version`, the optimistic-concurrency counter (#4983).
   */
  slot_version?: number;
  /**
   * The slot's sub-division of the platform: Google's channel (`default` for Search, `demand-gen`,
   * `performance-max`, `video`, `display`); `default` everywhere else (lfx-v2-campaign-service#453).
   * Absent on a document indexed before that release.
   */
  variant?: string;
  /** The campaign's funnel stage, set when it was created (#453). Absent for an unlabelled or older campaign. */
  funnel_stage?: CampaignFunnelStage;
  /** The campaign's tactic label, set when it was created (#453). Absent for an unlabelled or older campaign. */
  tactic?: CampaignTactic;
  /**
   * When campaign-service made this campaign, as an RFC 3339 timestamp: its indexer's `CampaignDoc.CreatedAt`
   * (`internal/infrastructure/indexer/contract.go`, multi-campaign cs-1). Absent on a document indexed
   * before the field existed, until the campaign's next write, and on a row never read back. Shown as "—"
   * then, never guessed.
   */
  created_at?: string;
}

/**
 * What an ad platform reported about a campaign it found by name and kept (`reused_campaign` on a campaign-service job
 * result, lfx-v2-campaign-service#722). Each field is absent when the platform did not report it.
 */
export interface CampaignReusedCampaignFacts {
  /** The platform's status, lower-cased (`active`, `paused`, `draft`, ...). */
  status?: string;
  /** Whole units of USD (LinkedIn budgets in USD), present exactly with `budgetType`. */
  budgetAmount?: number;
  budgetType?: CampaignBudgetType;
  /** When the platform created the campaign, RFC 3339. */
  createdAt?: string;
}

/** The brief-campaign index fields `campaignReusedCampaignNote` reads to describe a campaign a create handed back (#6833). */
export type CampaignReusedNoteSource = Pick<CampaignIndexDoc, 'platform' | 'platform_campaign_id' | 'created_at' | 'status' | 'budget_amount' | 'budget_type'>;

/**
 * The labels that tell a brief's several campaigns on one platform apart, as display text: the Google
 * channel, funnel stage, tactic and created date. Each is "—" when the index does not record it (a
 * legacy or adopted campaign) or records a value this build does not know (#4983).
 */
export interface CampaignLabelColumns {
  channel: string;
  stage: string;
  tactic: string;
  created: string;
}

/**
 * One campaign as the Optimize tab's row renders it: the indexed document plus what the UI has
 * CONFIRMED about it this session.
 *
 * `status` is not `campaign.status`. The index is asynchronous, so a row re-read moments after a
 * pause still reports the old status; showing that back to whoever just paused a campaign reads as
 * the pause having failed. The overlay wins when present, and it is only ever set from a confirmed
 * response.
 */
export interface CampaignRow {
  campaign: CampaignIndexDoc;
  /**
   * The recorded bidding (`bidding_strategy` / `max_cpc_bid`) as one read-only line, or `''` when
   * the index records neither. Carried on the row so the template only reads it.
   */
  biddingSummary: string;
  /**
   * The bid this session confirmed for the row, or `null`. `null` too once the index carries a
   * NEWER version than the write that confirmed it, so the "set here" note and the recorded-bidding
   * line both give way to the indexed value together.
   */
  confirmedBidAmount: number | null;
  /** What the row displays: this session's confirmed status, else the indexed one. */
  status: string;
  /**
   * What the row's button offers, derived from `status` via `campaignToggleAction`.
   *
   * Three states, not a boolean. A boolean can only say "Pause or Resume", and upstream has a
   * third answer: `pending`, `group_created` and `unconfirmed` are all refused by
   * `model.CampaignStatusToggleable`, so a two-state row files them under Resume and offers an
   * action that is guaranteed to 409. `unavailable` is that third answer, and any status this UI
   * has not seen falls into it rather than into a doomed button.
   */
  action: CampaignToggleAction;
  /**
   * The row offers Resume, but the campaign was ADOPTED (`campaign.adopted === true`), which
   * campaign-service never resumes. The button stays labelled Resume and focusable, rendered
   * `aria-disabled` with `resumeAdoptedReason` as its description, and a click does nothing.
   * `action` stays `resume`: the campaign is paused, and Pause is not on offer.
   */
  resumeAdopted: boolean;
  /** Why an adopted campaign cannot be resumed here, naming its platform — set when `resumeAdopted`, empty otherwise. */
  resumeAdoptedReason: string;
  /**
   * Why the toggle is disabled — set for `unavailable` rows only, empty otherwise.
   *
   * Carried on the row rather than looked up in the template, so the reason is rendered from the
   * same `status` the action was derived from and the two cannot disagree.
   */
  unavailableReason: string;
  /** Channel, stage, tactic and created date as text, '—' when absent (#4983). */
  labels: CampaignLabelColumns;
  /**
   * Whether a 412 refused this row's validator and no re-read has yet proved it advanced.
   *
   * Distinct from `unavailable`, which is about what the row IS — its status, platform, or the
   * deployment's capability. This is about what this session KNOWS: the exact `If-Match` the next
   * click would send has already been rejected, so the click is a round trip to a certain 412
   * while the conflict banner is telling the operator to refresh first. It clears when a delivered
   * list shows this row's indexed etag has moved, per row rather than for the list.
   */
  conflicted: boolean;
  /**
   * The button's visible word, and the verb inside its accessible name.
   *
   * One field for both so speech input ("click Pause") keeps matching the visible text — the
   * accessible name CONTAINS this word rather than replacing it. Carried on the row rather than
   * ternaried in the template because there are now three cases, and a nested ternary in a
   * template is exactly the construct this repo forbids.
   */
  toggleLabel: string;
  /**
   * The button's `aria-describedby` value, or `null` when there is nothing to point at.
   *
   * Carried on the row rather than computed by a template method: templates may only read
   * signals, computed values and pipes (`docs/reviews/frontend-checklist.md` §4), and the method
   * form re-ran for every row on every change detection pass. Space-separated because
   * `aria-describedby` takes a LIST and a row can hold both an error and an unavailable reason.
   */
  describedBy: string | null;
  /**
   * Whether the row offers the budget editor. False when the platform has no budget-write support
   * in campaign-service or the campaign was never created on its platform (no
   * `platform_campaign_id`), both of which upstream refuses whatever the amount.
   *
   * Independent of `action`: the budget route has no deployment flag and a paused campaign's
   * budget can still be changed, so neither the toggle's status nor its cutover gate applies.
   */
  budgetAvailable: boolean;
  /** Why the budget editor is disabled — set when `budgetAvailable` is false, empty otherwise. */
  budgetUnavailableReason: string;
  /**
   * Why the budget editor cannot submit RIGHT NOW although the row supports it, or `''`.
   *
   * Transient, unlike `budgetUnavailableReason`: a pause/resume on the row is in flight (both
   * writes need the same validator, so the second would 412), or a 412 has already proved the
   * row's validator stale and only a refresh can replace it.
   */
  budgetBlockedReason: string;
  /**
   * The row's platform takes a DAILY budget only (X — `DAILY_ONLY_BUDGET_CAMPAIGN_PLATFORMS`), so
   * its editor offers no lifetime pacing.
   */
  budgetDailyOnly: boolean;
  /**
   * Whether the row offers the bid editor: a platform campaign-service can write a manual max CPC
   * bid on (`BID_WRITABLE_CAMPAIGN_PLATFORMS`) and a campaign that exists on it. Whether the
   * campaign's bid STRATEGY takes a manual bid is only known upstream, which refuses with 409.
   */
  bidAvailable: boolean;
  /** Why the bid editor is disabled — set when `bidAvailable` is false, empty otherwise. */
  bidUnavailableReason: string;
  /** Why an available bid editor cannot submit RIGHT NOW (stale validator, another write in flight), or `''`. */
  bidBlockedReason: string;
  /**
   * The platform whose **Change end date** the row shows (`campaignScheduleUpdatePlatform`), each platform
   * while the deployment turns it on; `null` when the row shows none.
   */
  schedulePlatform: CampaignSchedulePlatform | null;
  /** The short key in the end-date control's DOM ids and `data-testid`s (`domKey` of `CAMPAIGN_SCHEDULE_UPDATE_COPY`), or `''`. */
  scheduleDomKey: string;
  /** Why that control is disabled (`campaignScheduleUpdateUnavailableReason`) when offered but not available, else `''`. */
  scheduleUnavailableReason: string;
  /** Why an open end-date panel cannot submit RIGHT NOW (stale validator, another write in flight), or `''`. */
  scheduleBlockedReason: string;
  /** Whether the row shows the negative-keyword control at all: Google Ads, Microsoft Advertising, Reddit and X campaigns (`NEGATIVE_KEYWORD_CAMPAIGN_PLATFORMS`). */
  negativeKeywordsOffered: boolean;
  /** Whether that control can be used (the campaign exists on the platform and is not deleted). */
  negativeKeywordsAvailable: boolean;
  /** Why the negative-keyword control is disabled — set when offered but not available, empty otherwise. */
  negativeKeywordsUnavailableReason: string;
  /** Whether the row shows **Add keywords** (G28): the flag on and a Google Ads Search or unrecorded-variant campaign. */
  googleKeywordAddOffered: boolean;
  /** Whether the row shows **Bid strategy** (G27): the flag on and a Google Ads campaign. */
  googleBidStrategyOffered: boolean;
  /** Google Search rows with the negatives editor on (G29, #7573): remove negative keywords, attach or detach shared lists. */
  googleNegativesOffered: boolean;
  /** Whether the row shows the ad-set control at all: Meta campaigns only. */
  adSetsOffered: boolean;
  /** Whether that control can be opened (the campaign exists on Meta and is not deleted). */
  adSetsAvailable: boolean;
  /** Why the ad-set control is disabled — set when offered but not available, empty otherwise. */
  adSetsUnavailableReason: string;
  /** Why an open ad-set panel cannot change an ad set RIGHT NOW (stale validator, another write in flight), or `''`. */
  adSetsBlockedReason: string;
  /** Which ad-set directions the campaign's own state allows (`metaAdSetCampaignEligibility`); the read panel stays available either way. */
  adSetEligibility: MetaAdSetCampaignEligibility;
  /** Whether the row shows the Reddit **Ad groups** control at all (#7524): Reddit campaigns, with the flag on. */
  redditEntitiesOffered: boolean;
  /** Why that control is disabled (`redditEntitiesUnavailableReason`) when offered but not available, else `''`. */
  redditEntitiesUnavailableReason: string;
  /** Why an open Reddit ad-group panel cannot change anything RIGHT NOW (stale validator, another write in flight), or `''`. */
  redditEntitiesBlockedReason: string;
  /** Which directions campaign-service accepts for this campaign's ad groups and ads in its current state (`redditEntityCampaignEligibility`). */
  redditEntityEligibility: RedditEntityCampaignEligibility;
  /** The row's platform when it is offered negative keywords, which decides what the editor offers and sends; `null` otherwise. */
  negativeKeywordsPlatform: NegativeKeywordCampaignPlatform | null;
  /** Whether the row shows the keyword-targeting control at all: Reddit and X campaigns (`KEYWORD_TARGETING_CAMPAIGN_PLATFORMS`). */
  keywordTargetingOffered: boolean;
  /** Whether that control can be used (the campaign exists on the platform and is not deleted). */
  keywordTargetingAvailable: boolean;
  /** Why the keyword-targeting control is disabled — set when offered but not available, empty otherwise. */
  keywordTargetingUnavailableReason: string;
  /** The row's platform when it is offered keyword targeting; `null` otherwise. */
  keywordTargetingPlatform: KeywordTargetingPlatform | null;
  /** Whether the row shows the LinkedIn targeting control at all (#7404): LinkedIn campaigns, while this deployment sends custom targeting. */
  linkedInTargetingOffered: boolean;
  /** Why that control is disabled (`linkedInTargetingUpdateUnavailableReason`) — set when offered but not available, empty otherwise. */
  linkedInTargetingUnavailableReason: string;
  /** Why an open targeting panel cannot submit RIGHT NOW (stale validator, another write in flight), or `''`. */
  linkedInTargetingBlockedReason: string;
  /** The row's newest known ETag: one a write this session returned, else the index's (#7505). The targeting panel's staleness check. */
  latestEtag: string | undefined;
}

/** The bid the Optimize tab's bid editor submits, or that a change confirmed. */
export interface CampaignBidChange {
  /** Manual max cost-per-click, in the AD ACCOUNT's own currency, exactly as entered. Never converted or rounded. */
  bid: number;
}

/**
 * A bid change this session CONFIRMED, with the campaign version the successful write returned
 * (from its ETag). The confirmed bid stands only while the index has not moved past that version:
 * a newer indexed version may carry a bid someone else set since. `null` when the ETag could not
 * be parsed, in which case the confirmed bid stands as before.
 */
export interface CampaignConfirmedBid extends CampaignBidChange {
  version: number | null;
}

/**
 * How a bid change that did not succeed is reported. The budget change's three states, for the
 * same reasons: `failed` (a refusal, shown verbatim — including upstream's neutral 409 about the
 * bidding setup), `conflict` (a 412) and `unconfirmed` (may have applied; verify before retrying).
 */
export type CampaignBidOutcome = CampaignBudgetOutcome;

/** One match-type choice offered by the negative-keyword editor. */
export interface CampaignNegativeKeywordMatchTypeOption {
  value: CampaignNegativeKeywordMatchType;
  label: string;
}

/** One line of the negative-keyword editor that cannot be sent, and why. */
export interface NegativeKeywordInputProblem {
  /** 1-based line number in the editor, as the operator sees it. */
  line: number;
  text: string;
  reason: string;
}

/**
 * The negative-keyword editor's text parsed into what would be sent.
 *
 * Blank lines are dropped; every other line is one keyword, kept as typed (upstream trims and
 * collapses whitespace itself). `keywords[i]` is what `results[i]` of the response will answer.
 */
export interface ParsedNegativeKeywordInput {
  keywords: string[];
  problems: NegativeKeywordInputProblem[];
}

/** One sent negative keyword joined, by POSITION, to the outcome the response gave it. */
export interface CampaignNegativeKeywordOutcomeRow {
  /** The index in the request, which is also the index in `results`. */
  index: number;
  text: string;
  matchType: CampaignNegativeKeywordMatchType;
  outcome: CampaignNegativeKeywordOutcome;
  label: string;
  /** What to tell the operator beyond the label: the error code, or the verify-first advice. */
  detail: string;
}

/**
 * A negative-keywords request that produced no per-keyword results at all.
 *
 * `unconfirmed` when the request may have reached the platform (the BFF could not read the
 * confirmation, or nobody answered): every keyword sent may or may not have been added.
 */
export interface CampaignNegativeKeywordsBatchOutcome {
  state: 'failed' | 'unconfirmed';
  message: string;
}

/**
 * One campaign's latest negative-keyword request, as the Optimize tab keeps it ACROSS the editor's
 * lifetime. A tab switch or a campaign-list re-read destroys the editor while the request runs on;
 * this is what the editor (and the row) read back when they are drawn again.
 */
export interface CampaignNegativeKeywordsRequestState {
  pending: boolean;
  /** Per-keyword outcomes, in the order the keywords were SENT: never filtered or re-sorted. */
  outcomeRows: CampaignNegativeKeywordOutcomeRow[];
  /** The request's outcome when it produced no per-keyword results at all. */
  batchOutcome: CampaignNegativeKeywordsBatchOutcome | null;
  /** The keywords the batch outcome is about, so an unconfirmed batch can name them. */
  batchKeywords: string[];
  /** Every keyword sent, in order, so a remounted editor can restore the ones not confirmed added. */
  sent: string[];
  /** The match type the request was sent with, restored with them. */
  matchType: CampaignNegativeKeywordMatchType;
  /** The campaign's ad platform, which words its outcomes ("Reddit refused it"). */
  platform: NegativeKeywordCampaignPlatform;
  /** How many requests of this campaign have settled: a change means Reddit's revision must be read again. */
  settleCount: number;
  /**
   * Each keyword's LAST outcome on this campaign, by the text sent, across requests: a later request
   * for other keywords does not erase it, so a keyword that was not confirmed keeps its
   * verify-first advice until it is itself sent again.
   */
  keywordOutcomes: Record<string, CampaignNegativeKeywordLastOutcome>;
}

/** One keyword's last outcome on a campaign (`CampaignNegativeKeywordsRequestState.keywordOutcomes`). */
export interface CampaignNegativeKeywordLastOutcome {
  /** A batch with no per-keyword results counts as FAILED (refused) or UNCONFIRMED for each keyword sent. */
  outcome: CampaignNegativeKeywordOutcome;
  label: string;
  /** The per-keyword detail, or the batch's message. */
  detail: string;
  /**
   * When it was recorded, as a sequence number that only grows across every settled request
   * (`CampaignNegativeKeywordsService`): what decides whether an outcome is NEWER than something
   * recorded against an earlier one, such as the Reddit keyword table's not-sent note.
   */
  seq: number;
}

/** One negative-keyword request, as the editor hands it to `CampaignNegativeKeywordsService`. */
export interface CampaignNegativeKeywordsSubmission {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  campaignName: string;
  /** The campaign's ad platform. Decides whether `revision` is sent: Reddit only. */
  platform: NegativeKeywordCampaignPlatform;
  /** Parsed once by the editor and sent as-is: the outcomes are zipped onto this exact list. */
  keywords: string[];
  matchType: CampaignNegativeKeywordMatchType;
  /**
   * Reddit's compare-and-set token, from the campaign's keyword-targeting read. Sent ONLY for a
   * Reddit campaign: Google Ads, Microsoft Advertising and X refuse the field whenever it is
   * present, even empty.
   */
  revision?: string;
}

/** A platform whose campaigns take negative keywords through `add-negative-keywords`. */
export type NegativeKeywordCampaignPlatform = 'google-ads' | 'microsoft-ads' | 'reddit-ads' | 'twitter-ads';

/**
 * Negative keywords sent when a search campaign is created, on the two platforms that take them there: Google Ads
 * (`negativeKeywords`, #4991) and Microsoft Advertising (`microsoftConfig.negativeKeywords`, #7011). One editor text
 * and one match type per platform; the platform's own `CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES` entry sets the cap,
 * the text length and the match types, which are campaign-service's (`validateNegativeKeywords` in
 * `internal/platform/googleads`, `ValidateNegativeKeywords` in `internal/platform/microsoft`).
 */
export type CreateNegativeKeywordPlatform = 'google-ads' | 'microsoft-ads';

/** What the negative-keyword editor offers and sends for one platform (`CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES`). */
export interface CampaignNegativeKeywordPlatformRules {
  /** The platform's name in outcome text ("Reddit refused it"). */
  label: string;
  /** The match types the platform takes for a negative, in display order. */
  matchTypes: readonly CampaignNegativeKeywordMatchTypeOption[];
  /** The match type the editor opens on. */
  defaultMatchType: CampaignNegativeKeywordMatchType;
  /** Most keywords one request may carry on this platform. */
  maxKeywords: number;
  /**
   * Longest a keyword's text may be on this platform, in characters (code points). Google Ads'
   * limit is shorter than the shared one the BFF enforces, and the BFF cannot apply it: the add
   * route is addressed by campaign id alone and never learns the campaign's platform. So this is
   * the editor's own cap, exactly as `maxKeywords` is for X's 20.
   */
  maxTextLength: number;
  /** Whether a request must carry the keyword-targeting read's `revision` (Reddit). */
  requiresRevision: boolean;
  /** Where the negatives land, for the field hint. */
  destination: string;
  /** The match-type hint under the choice. */
  matchTypeHint: string;
}

/** One reporting-window choice of the Microsoft keyword table. */
export interface MicrosoftKeywordsWindowOption {
  value: MicrosoftKeywordsWindow;
  label: string;
}

/** A pause/remove asked for on one Microsoft keyword row. */
export interface MicrosoftKeywordActionRequest {
  keyword: MicrosoftKeywordMetrics;
  action: KeywordActionType;
}

/** A Microsoft keyword row as the table renders it, with its action state already looked up. */
export interface MicrosoftKeywordDisplayRow {
  /** The action-state key: platform-qualified, so a Microsoft id can never collide with a Google one. */
  key: string;
  keyword: MicrosoftKeywordMetrics;
  inProgress: boolean;
  result: KeywordActionOutcome | null;
  /**
   * True once a REMOVE of this keyword was confirmed on this page: it no longer exists, so no action
   * is offered on it — even when a finished report read afterwards still lists it.
   */
  removed: boolean;
  /**
   * False when this row's `0` conversions may not be a measurement: the report left some rows'
   * conversions blank (`conversionsComplete: false`) and Microsoft reports a blank as `0`.
   */
  conversionsMeasured: boolean;
}

/** The amount and pacing the Optimize tab's budget editor submits, or that a change confirmed. */
export interface CampaignBudgetChange {
  /** In the AD ACCOUNT's own currency, exactly as entered. Never converted or rounded. */
  budget: number;
  budgetType: CampaignBudgetType;
}

/**
 * How a budget change that did not succeed is reported.
 *
 * Three states, because the operator has to act differently on each:
 * - `failed`: campaign-service (or the BFF) answered with a refusal. Its message is shown verbatim.
 * - `conflict`: a 412. The row's validator is stale, so the list must be re-read before retrying.
 * - `unconfirmed`: nobody can say whether the platform applied the change. The operator must check
 *   the ad platform before retrying, and nothing retries on their behalf.
 */
export interface CampaignBudgetOutcome {
  state: 'failed' | 'conflict' | 'unconfirmed';
  message: string;
}

/**
 * The per-lever wording `classifyCampaignWriteFailure` reports an Optimize-tab write failure with.
 * The classification itself is shared, so the budget, bid and negative-keyword levers cannot drift.
 */
export interface CampaignWriteFailureMessages {
  /** What a 412 says. Omitted for a write sent without a validator, where a 412 is a plain refusal. */
  conflict?: string;
  /** What an outcome nobody could confirm says when the response carried no usable message. */
  unconfirmed: string;
  /** What a refusal says when the response carried no readable message. */
  failureFallback: string;
  /**
   * When set, a BFF-relayed 503 is `failed` only when its message contains this wording; every other
   * 503 is unconfirmed (the bid lever, whose unconfirmed and definite 503s share a status).
   */
  definiteFailureMarker?: string;
}

/** One pacing choice offered by the budget editor. */
export interface CampaignBudgetTypeOption {
  value: CampaignBudgetType;
  label: string;
}

/**
 * What a campaign row's toggle offers.
 *
 * `unavailable` is not "we do not know" — it is a positive statement that campaign-service will
 * refuse a run-state change for this status, which is why the row disables the button and states
 * a reason instead of hiding it.
 */
export type CampaignToggleAction = 'pause' | 'resume' | 'unavailable';

/**
 * What `GET /api/campaigns/list` reports back.
 *
 * `campaigns` is what the index currently holds for the brief. That is NOT the same as what
 * exists: indexing is asynchronous, so a campaign created seconds ago may not appear yet. The
 * caller must not read an empty list as "no campaigns were created" — the create job's own
 * per-platform results are the authority immediately after a create, and this read is for
 * later sessions. `possiblyStale` marks the window where the two can disagree.
 */
export interface CampaignListResult {
  campaigns: CampaignIndexDoc[];
  /**
   * True when the list may not yet reflect a very recent create.
   *
   * Set when the query succeeded but returned nothing, which is indistinguishable at this layer
   * from "indexed and genuinely empty". Reported rather than resolved because the caller knows
   * something this layer does not — whether it just created campaigns.
   */
  possiblyStale: boolean;
  /**
   * Whether THIS deployment can actually service a pause/resume.
   *
   * Returned with the list because the two routes are gated differently and the client cannot
   * infer it: `/list` is ungated (it reads the Query Service index), while the toggle route
   * refuses every UUID unless `LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE` is on. The chart now
   * ships that flag `"true"`, but the field is not therefore redundant: the flag is read per
   * request from the environment, so any deployment that overrides it — a values override, a
   * chart that has not rolled yet, local dev — still turns the toggle off underneath a client
   * that cannot see the change. Without this field such a deployment renders a row of buttons
   * whose every click fails, which reads to an operator as the campaign refusing to stop rather
   * than as a capability that was never switched on.
   *
   * A server fact, so it is reported by the server rather than mirrored into a client-side flag
   * that would drift from the deployment it describes.
   */
  statusToggleEnabled: boolean;
  /**
   * Whether THIS deployment can actually create a Demand Gen Google campaign.
   *
   * Same reasoning as `statusToggleEnabled`, for a different capability. Nothing in the create
   * request tells the client in advance, so without this field the Implementation tab offers a
   * Demand Gen checkbox whose every submission is refused.
   *
   * NOT the `LFX_CUTOVER_CAMPAIGN_SERVICE_DEMAND_GEN` flag, and the difference matters. That flag
   * gates the campaign-service create path only; while the CREATE/BRIEFS/JOBS cutover is dark the
   * legacy creator owns creation and makes Demand Gen campaigns regardless of it. So this is
   * `true` across the whole staged CREATE-off rollout, and `false` only in the narrow window
   * where campaign-service owns creation and has not been told it understands
   * `googleAdsConfig.channel`. See `canCreateDemandGen` in `campaign-service.service.ts`, which
   * is the authoritative computation — simplifying this back to the raw flag would hide a
   * working legacy option for the entire rollout.
   *
   * Worse than a plain dead end, because the two refusals disagree: selecting Search AND Demand
   * Gen is refused with "deselect one and create it", and following that advice lands on the
   * capability refusal saying Demand Gen is not available at all. The first message walks the
   * user into the second.
   *
   * Always present on a successful read, and never a fallback: an error produces no
   * `CampaignListResult` at all, so there is no arm of this type that means "we could not tell".
   * The client models that separately — it holds the capability as `boolean | null` and uses
   * `null` for unanswered or failed, because a false negative there would clear a user's saved
   * Demand Gen selection rather than merely withhold a control. Do not read this field's type as
   * licence to treat `false` as a safe default for "unknown"; `false` is a server statement that
   * the capability is off.
   */
  demandGenEnabled: boolean;

  /**
   * Whether this deployment can create a Performance Max, Video or Display Google campaign.
   *
   * Read the same way as `demandGenEnabled` and modelled the same way on the client (`boolean |
   * null`, `null` for unanswered), but derived by the opposite rule: these three channels exist
   * only on the campaign-service create path, so this is `false` whenever the cutover is dark —
   * where `demandGenEnabled` is `true`, because the legacy creator serves Demand Gen.
   */
  googleChannelsEnabled: boolean;

  /**
   * Whether a Google creative object supplied with the create will actually reach Google.
   *
   * The creative objects ride on `googleAdsConfig`, which only the campaign-service create path
   * builds. The LEGACY creator composes a Demand Gen ad from `headlines`/`descriptions` alone and
   * reads no creative key at all, so with the cutover dark everything an operator typed into the
   * creative section — images, logos, business name, call to action — is discarded in silence and
   * the create still reports success.
   *
   * This is therefore `cutoverOwnsCreate()` and nothing else. It is NOT a third way of saying
   * `googleChannelsEnabled`: that one additionally requires the Google-channels flag, and the
   * window where the cutover owns the create with that flag off is one where Demand Gen creative
   * works perfectly well. Deriving this from that would withhold a working control.
   *
   * Read the same way as the two above and modelled the same way on the client (`boolean | null`,
   * `null` for unanswered).
   */
  googleCreativeEnabled: boolean;

  /**
   * Whether a Reddit promoted post AUTHORED from `imageUrl`/`callToAction` will actually be
   * created.
   *
   * Unlike its Google sibling this is NOT the cutover gate, and the difference is in the creators
   * rather than in how the question is asked. `postUrl` — promote an EXISTING post — was always
   * read by both: the legacy path extracts the post id and creates the ad from it
   * (`reddit-ads.service.ts`), exactly as campaign-service does. The author-a-post path — no
   * `postUrl`, an `imageUrl`, a new promoted post carrying `callToAction` — was campaign-service's
   * alone (`internal/platform/reddit/client.go`) until #3432 gave the legacy creator the same
   * capability. Both arms now author the post, so the answer is a constant `true`
   * (`canCreateRedditCreative` in `campaign-service.service.ts`).
   *
   * Still carried on the wire, and still a capability rather than a literal on the client, because
   * nothing in a create request says which arm will serve — this is how a third creator, or a
   * legacy regression, would report itself. Read the same way as the three above and modelled the
   * same way on the client (`boolean | null`, `null` for unanswered), so a deployment that has not
   * answered yet still withholds the controls rather than guessing.
   */
  redditCreativeEnabled: boolean;
  /**
   * Whether the Reddit section may offer an image UPLOAD, sent as `redditConfig.imageAssetId`.
   *
   * Needs the campaign-service create path to serve the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS` flag, which says the deployed campaign-service has
   * its creative-asset URL signing configured (signing key + public base URL). Neither alone is
   * enough: the legacy creator never reads `imageAssetId`, and a campaign-service without signing
   * refuses it ("stored creative assets are not enabled for Reddit"). Modelled on the client like
   * the capabilities above (`boolean | null`, `null` for unanswered), which withholds the control;
   * the pasted image URL stays offered either way.
   */
  redditAssetUploadEnabled: boolean;
  /**
   * Whether the Reddit section may offer a per-campaign conversion pixel override, sent as
   * `redditConfig.conversionPixelId` (#3484).
   *
   * Exactly the campaign-service create path: upstream prefers this value over the connection's own
   * pixel (`internal/platform/reddit/client.go`), while the legacy creator never reads it, so a
   * pixel typed while the cutover is dark would be accepted and silently dropped. Modelled on the
   * client like the capabilities above (`boolean | null`, `null` for unanswered), which withholds
   * the control.
   */
  redditConversionPixelEnabled: boolean;
  /**
   * Whether a Reddit `conversions` create may carry `redditConfig.conversionEvent` (#6108 row 2). Needs the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CONVERSION_EVENT`, which follows
   * campaign-service's own `REDDIT_CONVERSION_EVENT_ENABLED`.
   */
  redditConversionEventEnabled: boolean;
  /**
   * Whether the Google creative section may offer a stored-image LIBRARY — uploading images to the
   * brief and naming them by asset id in the Google creative fields.
   *
   * Needs the campaign-service create path to serve the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_ASSETS` flag. The claim the flag makes is deliberately NOT
   * its Reddit sibling's: Google's dispatch path reads the stored BYTES and POSTs them to
   * `assets:mutate`, so no URL signing is involved and none is asserted
   * (`internal/dispatch/googleads_creative_assets.go` holds no signer reference). What it asserts is
   * that the deployed campaign-service resolves Google creative asset ids, which every release from
   * v1.0.21 does — an older one types the image arrays as strings and cannot decode an asset entry,
   * so its Google create fails. The legacy creator never reads them at all, hence the cutover half.
   *
   * The Implement tab reads it as `boolean | null`, `null` for unanswered, like the Reddit and Meta
   * siblings: only an explicit `true` offers the library controls in each Google image slot — upload
   * into the brief's library, or pick a stored image that fits — and sends the picks as
   * {@link GoogleCreativeImageAssetRef} entries beside the pasted URLs. Anything else withholds the
   * controls and blocks Create while a stored image is still held, rather than dropping it. The
   * pasted image URLs are offered either way.
   */
  googleAssetUploadEnabled: boolean;
  /**
   * Whether a Meta ad image (`MetaAdVariant.imageUrl`) will actually be used.
   *
   * `cutoverOwnsCreate()` and nothing else, like `googleCreativeEnabled`: campaign-service reads
   * the image on every variant, the legacy Meta creator reads none. Modelled on the client the
   * same way (`boolean | null`, `null` for unanswered), which withholds the image controls.
   */
  metaCreativeEnabled: boolean;
  /**
   * Whether the Meta section may offer an image UPLOAD, sent as `MetaAdVariant.imageAssetId`.
   *
   * Needs the campaign-service create path to serve the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS` flag. Like its Google sibling and unlike Reddit's it
   * asserts no URL signing: Meta's dispatch path uploads the stored bytes to the ad account's image
   * library, so no URL leaves the service. What it asserts is that the deployed campaign-service
   * resolves Meta asset ids. Modelled on the client like the capabilities above.
   */
  metaAssetUploadEnabled: boolean;
  /**
   * Whether the LinkedIn section may offer an image UPLOAD, sent as
   * `LinkedInCreativeVariant.imageAssetId`, each variant its own upload.
   *
   * Needs the campaign-service create path to serve the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS` flag. Like the Meta sibling it asserts no URL
   * signing: LinkedIn's dispatch path uploads the stored bytes through the Images API. There is no
   * pasted-URL alternative, so there is no LinkedIn `…CreativeEnabled` to pair it with. Modelled on
   * the client like the capabilities above.
   */
  linkedInAssetUploadEnabled: boolean;
  /**
   * Whether the LinkedIn section may offer removing entries from the selected targeting profile,
   * sent as `linkedInConfig.targetingProfileEdit` (#5546).
   *
   * `cutoverOwnsCreate()` and nothing else, like `metaCreativeEnabled`: campaign-service builds the
   * targeting from the profiles the request carries, while the legacy creator reads the mounted
   * ConfigMap and would drop the edit. Modelled on the client like the capabilities above, which
   * shows the profile read-only.
   */
  linkedInTargetingEditEnabled: boolean;
  /**
   * Whether the LinkedIn section reads the create's ad account from campaign-service and, for a
   * caller holding `global_marketing_ops`, offers choosing another (#5809), sent as
   * `linkedInConfig.adAccountId`. `cutoverOwnsCreate()` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ACCOUNT_SELECTION`. Whether this caller may choose is answered
   * by `GET /api/campaigns/linkedin/create-account`, not here. Modelled on the client like the
   * capabilities above.
   */
  linkedInAccountSelectionEnabled: boolean;
  /**
   * Whether the LinkedIn section may offer a daily cap beside a lifetime budget, sent as
   * `linkedInConfig.dailyCapUsd` (#5774). `cutoverOwnsCreate()` and nothing else, like
   * `linkedInTargetingEditEnabled`: only campaign-service sends the cap, and the legacy creator would
   * drop it and spend uncapped.
   */
  linkedInDailyCapEnabled: boolean;
  /**
   * Whether a LinkedIn variant may carry its ad `name` and `description` (#5764 row 17). `cutoverOwnsCreate()` and nothing
   * else, like `linkedInDailyCapEnabled`: campaign-service takes both unflagged, and the legacy creator ignores them.
   */
  linkedInVariantCopyEnabled: boolean;
  /**
   * Whether a LinkedIn variant may carry a `callToAction` (#5764 row 16). `cutoverOwnsCreate()` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CALL_TO_ACTION`, which follows campaign-service's
   * `LINKEDIN_ADS_CALL_TO_ACTION_ENABLED`.
   */
  linkedInCallToActionEnabled: boolean;
  /**
   * Whether a LinkedIn create may be a Text Ads campaign (`format: 'text'` with `textAds`, #5764 row 19). Needs the
   * campaign-service create path with bidding (`canCreateWithBidding`, since a text create carries a manual bid) AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TEXT_ADS`, which follows campaign-service's own `LINKEDIN_ADS_TEXT_ADS_ENABLED`.
   */
  linkedInTextAdsEnabled: boolean;
  /**
   * Whether a LinkedIn variant may carry a `videoAssetId`, a video ad (#5764 row 18). Needs the LinkedIn creative asset
   * path (`canUseLinkedInCreativeAssets`) AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_VIDEO`, which follows
   * campaign-service's own `LINKEDIN_ADS_VIDEO_ENABLED`.
   */
  linkedInVideoAdsEnabled: boolean;
  /**
   * Whether a LinkedIn create's automatic `bidding` may carry a `targetAmount`, its target cost
   * (linuxfoundation/lfx-v2-campaign-service#674). Needs bidding (`canCreateWithBidding`), since the target travels inside
   * `bidding`, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGET_COST`, which follows campaign-service's own
   * `LINKEDIN_ADS_TARGET_COST_ENABLED`.
   */
  linkedInTargetCostEnabled: boolean;
  /**
   * Whether a LinkedIn create may carry its own `targeting` (#5764 rows 8–11). Needs the campaign-service create path
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING`, which follows campaign-service's own
   * `LINKEDIN_ADS_TARGETING_ENABLED`.
   */
  linkedInTargetingEnabled: boolean;
  /**
   * Whether a LinkedIn create may carry `objective` and `conversions` (#5764 rows 2 and 4). Needs the campaign-service
   * create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CONVERSIONS`, which follows campaign-service's own
   * `LINKEDIN_ADS_CONVERSIONS_ENABLED`.
   */
  linkedInConversionsEnabled: boolean;
  /**
   * Whether a LinkedIn create may be a Lead Gen Form campaign: `objective: "lead_generation"`, `leadGenForm` and
   * `leadGenCallToAction` (campaign-service#664). Needs the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_LEAD_GEN`, which follows campaign-service's own `LINKEDIN_ADS_LEAD_GEN_ENABLED`.
   */
  linkedInLeadGenEnabled: boolean;
  /**
   * Whether a LinkedIn create may be a carousel (`format: 'carousel'` with `carouselCards` and `carouselIntroText`,
   * campaign-service#665). Needs the LinkedIn creative asset path (`canUseLinkedInCreativeAssets`), since each card's image
   * is a brief asset, AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CAROUSEL`, which follows campaign-service's own
   * `LINKEDIN_ADS_CAROUSEL_ENABLED`.
   */
  linkedInCarouselEnabled: boolean;
  /**
   * Whether a LinkedIn create may be a document ad (`format: 'document'` with `documentAssetId`, `documentTitle` and
   * `documentIntroText`, campaign-service#665), and the creative-asset upload takes a PDF. Needs the LinkedIn creative
   * asset path (`canUseLinkedInCreativeAssets`), since the PDF is a brief asset, AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT`, which follows campaign-service's own `LINKEDIN_ADS_DOCUMENT_ENABLED`.
   */
  linkedInDocumentEnabled: boolean;
  /**
   * Whether a LinkedIn create may boost an existing organization post (`format: 'boost'` with `boostPost`,
   * campaign-service#673). Needs the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_BOOST`, which
   * follows campaign-service's own `LINKEDIN_ADS_BOOST_POST_ENABLED`.
   */
  linkedInBoostEnabled: boolean;
  /**
   * Whether a LinkedIn create may choose Audience Expansion and the LinkedIn Audience Network (`audienceExpansionEnabled`,
   * `offsiteDeliveryEnabled`, campaign-service#667). Needs the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DELIVERY_OPTIONS`, which follows campaign-service's own
   * `LINKEDIN_ADS_DELIVERY_OPTIONS_ENABLED`.
   */
  linkedInDeliveryOptionsEnabled: boolean;
  /**
   * Whether a LinkedIn create may pair the `traffic` objective with a manual bid: a Website visits campaign with a manual
   * CPC (linuxfoundation/lfx-v2-campaign-service#676). Needs the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TRAFFIC_MANUAL_BID`, which follows campaign-service's own
   * `LINKEDIN_ADS_TRAFFIC_MANUAL_BID_ENABLED`.
   */
  linkedInTrafficManualBidEnabled: boolean;
  /**
   * Whether a LinkedIn create may name the `engagement` objective for image, video and carousel ads
   * (linuxfoundation/lfx-v2-campaign-service#836). Needs the campaign-service create path only: campaign-service takes it
   * with no flag of its own, and the legacy creator ignores it.
   */
  linkedInEngagementEnabled: boolean;
  /**
   * Whether a LinkedIn create may carry `locationFacet` (linuxfoundation/lfx-v2-campaign-service#837), permanent location
   * only. Needs the campaign-service create path only: campaign-service takes it with no flag of its own, and the legacy
   * creator ignores it.
   */
  linkedInLocationFacetEnabled: boolean;
  /**
   * Whether a LinkedIn create may carry `creativeSelection` (linuxfoundation/lfx-v2-campaign-service#963), the campaign's
   * creative rotation. Needs the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CREATIVE_ROTATION`,
   * which follows campaign-service's own `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED`. Optional, so a BFF that predates it
   * reads as unanswered.
   */
  linkedInCreativeRotationEnabled?: boolean;
  /**
   * Whether a LinkedIn create's custom targeting may name age ranges, genders and years of experience
   * (campaign-service#975). Needs the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_EXTRA_TARGETING_FACETS`, which follows campaign-service's own
   * `LINKEDIN_ADS_EXTRA_TARGETING_FACETS_ENABLED`. Optional, so a BFF that predates it reads as unanswered.
   */
  linkedInExtraTargetingFacetsEnabled?: boolean;
  /**
   * Whether LinkedIn rows on the Optimize tab offer **Change end date** (LinkedIn brief row L20, #7462):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE`, which follows campaign-service's own
   * `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED`. Optional, so a BFF that predates it reads as off.
   */
  linkedInScheduleUpdateEnabled?: boolean;
  /**
   * Whether Reddit rows on the Optimize tab offer **Change end date** (#7515):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE`, which follows campaign-service's own
   * `REDDIT_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#903). Optional, so a BFF that predates it
   * reads as off.
   */
  redditScheduleUpdateEnabled?: boolean;
  /**
   * Whether Google Ads rows on the Optimize tab offer **Change end date**, with an optional start date (#7548):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE`, which follows campaign-service's own
   * `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#925). Optional, so a BFF that predates
   * it reads as off.
   */
  googleScheduleUpdateEnabled?: boolean;
  /**
   * Whether Meta rows on the Optimize tab offer **Change end date** (#7952):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE`, which follows campaign-service's own
   * `META_SCHEDULE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#979). Optional, so a BFF that predates it
   * reads as off.
   */
  metaScheduleUpdateEnabled?: boolean;
  /**
   * Whether Reddit rows on the Optimize tab offer **Change targeting** (#7525):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE`, which follows campaign-service's own
   * `REDDIT_TARGETING_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#909, #912). Optional, so a BFF that
   * predates it reads as off.
   */
  redditTargetingUpdateEnabled?: boolean;
  /**
   * Whether Reddit rows on the Optimize tab offer **Ad groups**, to pause or resume one ad group or ad (#7524):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`, which follows campaign-service's own `REDDIT_ENTITY_STATUS_ENABLED`
   * (linuxfoundation/lfx-v2-campaign-service#908, #911). Optional, so a BFF that predates it reads as off.
   */
  redditEntityStatusEnabled?: boolean;
  /**
   * Whether ads in a Reddit row's **Ad groups** panel offer **Change creative** (#7566):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`, which follows campaign-service's own
   * `REDDIT_AD_CREATIVE_UPDATE_ENABLED` (linuxfoundation/lfx-v2-campaign-service#950), while campaign-service owns the
   * create. Optional, so a BFF that predates it reads as off.
   */
  redditAdCreativeUpdateEnabled?: boolean;
  /**
   * Whether a Reddit row's keyword-targeting panel on the Optimize tab offers **Add keywords** (#7495):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD`, which follows campaign-service's own `REDDIT_KEYWORD_ADD_ENABLED`
   * (cs#891). Optional, so a BFF that predates it reads as off.
   */
  redditKeywordAddEnabled?: boolean;
  /**
   * Whether a Google Search row on the Optimize tab offers **Add keywords** (G28, #7543):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD`, which follows campaign-service's own `GOOGLE_ADS_KEYWORD_ADD_ENABLED`
   * (cs#926). Optional, so a BFF that predates it reads as off.
   */
  googleKeywordAddEnabled?: boolean;
  /**
   * Whether one ad can be added to a live Meta campaign (#7959): `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD`, which
   * follows campaign-service's own `META_AD_ADD_ENABLED` (cs#1105). Optional, so a BFF that predates it reads as off.
   */
  metaAdAddEnabled?: boolean;
  /**
   * Whether a Google Ads row on the Optimize tab offers the **Bid strategy** card (G27, #7572):
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`, which follows campaign-service's own
   * `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED` (cs#957). Optional, so a BFF that predates it reads as off.
   */
  googleBidStrategyUpdateEnabled?: boolean;
  /**
   * Whether a Google Search row on the Optimize tab offers **Negatives** (G29, #7573): remove negative keywords, detach and
   * attach shared negative keyword lists. `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE`, which follows
   * campaign-service's own `GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` (cs#961). Optional, so a BFF that predates it reads as off.
   */
  googleNegativeKeywordRemoveEnabled?: boolean;
  /**
   * Whether the Microsoft section may offer an image UPLOAD, sent as
   * `MicrosoftCampaignCreateRequest.imageAssetId` and attached as an image ad extension.
   *
   * Needs the campaign-service create path to serve the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_ASSETS` flag. Like the Meta sibling it asserts no URL
   * signing: Microsoft's dispatch path uploads the stored bytes to the account's media library.
   * Modelled on the client like the capabilities above.
   */
  microsoftAssetUploadEnabled: boolean;
  /**
   * Whether the create flow may offer the per-platform Bidding control (#3299).
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING` flag says the deployed campaign-service understands
   * `bidding` (linuxfoundation/lfx-v2-campaign-service#332). An older service ignores the unknown
   * key and creates every campaign on automatic bidding, and the legacy creator never reads it — so
   * either way a Manual choice would be silently dropped. Modelled on the client like the
   * capabilities above (`boolean | null`, `null` for unanswered), which withholds the control.
   */
  biddingEnabled: boolean;
  /**
   * Whether a Microsoft create may carry the flight dates, as `microsoftConfig.startDate` / `endDate`.
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_SCHEDULE` flag says the deployed campaign-service
   * understands the two keys (linuxfoundation/lfx-v2-campaign-service#409). An older service
   * ignores them and creates the campaign with no flight, and the legacy creator never reads them.
   * Modelled on the client like the capabilities above (`boolean | null`, `null` for unanswered),
   * which sends no dates and keeps the "ignores the flight dates" warning.
   */
  microsoftScheduleEnabled: boolean;
  /**
   * Whether a Microsoft create may carry the reviewed negative keywords, as `microsoftConfig.negativeKeywords` (#7011).
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_NEGATIVE_KEYWORDS` flag says the deployed campaign-service has
   * `MICROSOFT_CREATE_NEGATIVE_KEYWORDS_ENABLED` on. Modelled on the client like the capabilities above
   * (`boolean | null`, `null` for unanswered), which shows no editor and sends no list.
   */
  microsoftNegativeKeywordsEnabled: boolean;
  /**
   * Whether the create flow may offer X (`twitter-ads`) at all, sent as `twitterConfig`.
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_CREATE` flag is on. The cutover half is not optional:
   * the legacy creator has no X path. `CAMPAIGN_PLATFORMS` keeps X `disabled: true` as the static
   * default, and the Plan picker and the Implement tab consult this instead, on an explicit yes
   * only. Modelled on the client like the capabilities above (`boolean | null`, `null` for
   * unanswered), which keeps X unselectable and blocks a create that still holds it.
   */
  twitterCreateEnabled: boolean;
  /**
   * Whether an X create may carry the section's locations, as `twitterConfig.geoTargets` (#7015).
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_GEO_TARGETS` flag says the deployed campaign-service has
   * `TWITTER_CREATE_TARGETING_ENABLED` on. Answered in the same read as `twitterCreateEnabled`. `null` and `false` show
   * no location chips and send no list: the X campaign is created with no location targeting, as before.
   */
  twitterGeoTargetsEnabled: boolean;
  /**
   * Whether THIS caller can send X website conversions (#7021): `canSetTwitterWebsiteConversions()` (X create open,
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_WEBSITE_CONVERSIONS` on, and a valid `CAMPAIGN_TWITTER_WEB_EVENT_TAG`) and,
   * on `on`, `global_marketing_ops` on the listed project, the relation campaign-service checks before it accepts the
   * tag. The tag itself never leaves the server. Optional, so a BFF that predates it reads as unanswered.
   */
  twitterWebsiteConversions?: TwitterWebsiteConversionsState | null;
  /**
   * Whether a Meta create may carry `metaConfig.instagramUserId`, `dsaBeneficiary` and `dsaPayor`.
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_DSA` flag says the deployed campaign-service
   * refuses an EU-targeted Meta create without the disclosures (linuxfoundation/lfx-v2-campaign-service#414). Modelled on the
   * client like the capabilities above (`boolean | null`, `null` for unanswered), which hides the
   * inputs and sends none of the three keys.
   */
  metaInstagramDsaEnabled: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.targeting` (#5905): age, gender and Advantage+
   * audience for every campaign manager. `cutoverOwnsCreate()` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_TARGETING`. Optional, so a BFF that predates it reads
   * as unanswered and the tab hides the section.
   */
  metaAudienceTargetingEnabled?: boolean;
  /**
   * Whether THIS caller may pick Meta custom audiences, through `GET /api/campaigns/meta/custom-audiences`,
   * and send `customAudiences` / `excludedCustomAudiences`: {@link metaAudienceTargetingEnabled} AND
   * `global_marketing_ops` on the listed project, the relation campaign-service checks (the Meta ad account
   * is shared by every foundation). `null` when that check cannot be made. Optional, as above.
   */
  metaCustomAudiencesEnabled?: boolean | null;
  /**
   * Whether THIS caller may pick Reddit custom audiences, through `GET /api/campaigns/reddit/custom-audiences`, and send
   * `redditConfig.customAudienceIds` / `excludedCustomAudienceIds` (#6108 row 1): `canSetRedditCustomAudiences()` (the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES`) AND `global_marketing_ops` on
   * the listed project, the relation campaign-service checks (the Reddit ad account is shared by every foundation).
   * `null` when that check cannot be made. Optional, so a BFF that predates it reads as unanswered.
   */
  redditCustomAudiencesEnabled?: boolean | null;
  /**
   * Whether a Reddit create may carry `redditConfig.excludedSubreddits` and `excludedGeoTargets` (#6108 row 3): the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_EXCLUSIONS`, which follows
   * campaign-service's own `REDDIT_TARGETING_EXCLUSIONS_ENABLED`. Optional, so a BFF that predates it reads as unanswered.
   */
  redditTargetingExclusionsEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.subCountryGeoTargets` (#6108 row 7): the campaign-service create path
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO`, which follows campaign-service's own
   * `REDDIT_SUBCOUNTRY_GEO_ENABLED`. Optional, so a BFF that predates it reads as unanswered.
   */
  redditSubCountryGeoEnabled?: boolean;
  /**
   * Whether the Reddit targeting search answers (D24): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_LOOKUP`, which follows campaign-service's own
   * `REDDIT_TARGETING_LOOKUP_ENABLED`. The Implement tab offers location search beside the regions, cities and DMAs, and
   * interest search beside the interests, only on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  redditTargetingLookupEnabled?: boolean;
  /**
   * Whether a Reddit create may bid with a target cost or a cost cap (`redditConfig.bidding.strategy` `targetCost` or
   * `costCap`, D11): the campaign-service create path, the bidding capability AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_BID_STRATEGIES`, which follows campaign-service's own `REDDIT_BID_STRATEGIES_ENABLED`.
   * Optional, so a BFF that predates it reads as unanswered.
   */
  redditBidStrategiesEnabled?: boolean;
  /**
   * Whether a Google create may carry `geoTargetType` (#6557): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_TARGET_TYPE`, which says the deployed campaign-service accepts
   * the field (linuxfoundation/lfx-v2-campaign-service#700). The Implement tab offers the choice
   * only on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleGeoTargetTypeEnabled?: boolean;
  /**
   * Whether a Google Search create may carry `headlineCountdown` (G12, #7529): the campaign-service create
   * path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COUNTDOWN`, which says the deployed campaign-service takes
   * the field (linuxfoundation/lfx-v2-campaign-service#916). The Implement tab offers the toggle only on an
   * explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleCountdownEnabled?: boolean;
  /**
   * Whether a Google create may set a total budget for the flight (#7574): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET`, which says the deployed campaign-service accepts it with
   * `GOOGLE_ADS_TOTAL_BUDGET_ENABLED` on (lfx-v2-campaign-service#958). The Implement tab offers the choice only on an
   * explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleTotalBudgetEnabled?: boolean;
  /**
   * Whether a Google Demand Gen create may choose its channels (#7591): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS`, which says the deployed campaign-service accepts them with
   * `GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` on (lfx-v2-campaign-service#967). The Implement tab offers the input only
   * on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleDemandGenChannelsEnabled?: boolean;
  /**
   * Whether a Google Display create may target combined audiences (#7603): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COMBINED_AUDIENCES`, which says the deployed campaign-service accepts them with
   * `GOOGLE_ADS_COMBINED_AUDIENCES_ENABLED` on (lfx-v2-campaign-service#972). The Implement tab offers the picker only
   * on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleCombinedAudiencesEnabled?: boolean;
  /**
   * Whether a Google Display create may carry a frequency cap (#7531): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP`, which says the deployed campaign-service accepts it with
   * `GOOGLE_ADS_FREQUENCY_CAP_ENABLED` on (lfx-v2-campaign-service#920). The Implement tab offers the input only on an
   * explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleFrequencyCapEnabled?: boolean;
  /**
   * Whether a Google Display or Demand Gen create may exclude content labels (#7592): the campaign-service create path
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY`, which says the deployed campaign-service accepts them
   * with `GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED` on (lfx-v2-campaign-service#970). The Implement tab offers the picker
   * only on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleContentSuitabilityEnabled?: boolean;
  /**
   * Whether a Google create may carry campaign tracking (#7571): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING`, which says the deployed campaign-service accepts it with
   * `GOOGLE_ADS_TRACKING_ENABLED` on (lfx-v2-campaign-service#960). The Implement tab offers the inputs only on an
   * explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  googleTrackingEnabled?: boolean;
  /**
   * Whether campaign-service resolves a Reddit create's `subreddits` and `interests` before creating anything (#6108 row 4):
   * the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_RESOLUTION`, which follows
   * campaign-service's own `REDDIT_TARGETING_RESOLUTION_ENABLED`. The Implement tab offers the subreddits and interests for
   * editing, and sends the edits, only on an explicit yes. Optional, so a BFF that predates it reads as unanswered.
   */
  redditTargetingResolutionEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.placements`, `platforms` and `expandTargeting` (#6108 row 5): the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PLACEMENTS`, which follows campaign-service's
   * own `REDDIT_PLACEMENT_TARGETING_ENABLED`. Optional, so a BFF that predates it reads as unanswered.
   */
  redditPlacementsEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.budgetType` (#6108 row 5): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DAILY_BUDGET`, which follows campaign-service's own `REDDIT_DAILY_BUDGET_ENABLED`.
   * Optional, so a BFF that predates it reads as unanswered.
   */
  redditBudgetTypeEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.gender`, `languages` and `schedule` (#6108 row 9): the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_GENDER_LANGUAGE_DAYPARTING`, which follows
   * campaign-service's own `REDDIT_GENDER_LANGUAGE_DAYPARTING_ENABLED`. Optional, so a BFF that predates it reads as
   * unanswered.
   */
  redditDemographicsEnabled?: boolean;
  /**
   * Whether `GET /api/campaigns/reddit/pixels` is served (#6108 row 5): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PIXEL_LIST`, which follows campaign-service's own `REDDIT_PIXEL_LIST_ENABLED`.
   * The read also needs `global_marketing_ops` on the project, and sending the chosen pixel needs
   * `redditConversionPixelEnabled`. Optional, so a BFF that predates it reads as unanswered.
   */
  redditPixelListEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.allowComments`, `displayUrl` and `attributionWindow` (#7477): the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ALLOW_COMMENTS`, `_DISPLAY_URL` and
   * `_ATTRIBUTION_WINDOW`, which follow campaign-service's `REDDIT_ALLOW_COMMENTS_ENABLED`, `REDDIT_DISPLAY_URL_ENABLED` and
   * `REDDIT_ATTRIBUTION_WINDOW_ENABLED`. Optional, so a BFF that predates them reads as unanswered.
   */
  redditAllowCommentsEnabled?: boolean;
  redditDisplayUrlEnabled?: boolean;
  redditAttributionWindowEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.eventTrackers` (D14) and `excludedSubCountryGeoTargets` (D12): the
   * campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_EVENT_TRACKERS` and
   * `_SUBCOUNTRY_EXCLUSIONS`, which follow campaign-service's `REDDIT_EVENT_TRACKERS_ENABLED` and
   * `REDDIT_SUBCOUNTRY_EXCLUSIONS_ENABLED`. Optional, so a BFF that predates them reads as unanswered.
   */
  redditEventTrackersEnabled?: boolean;
  redditExcludedSubCountryGeoEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.negativeKeywords` (cs#901), `adGroupBudgets` and `spendCap` (cs#902):
   * the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_NEGATIVE_KEYWORDS_AT_CREATE`,
   * `_ADGROUP_BUDGETS` and `_SPEND_CAP`, which follow campaign-service's `REDDIT_NEGATIVE_KEYWORDS_AT_CREATE_ENABLED`,
   * `REDDIT_ADGROUP_BUDGETS_ENABLED` and `REDDIT_SPEND_CAP_ENABLED`. Optional, so a BFF that predates them reads as unanswered.
   */
  redditNegativeKeywordsAtCreateEnabled?: boolean;
  redditAdGroupBudgetsEnabled?: boolean;
  redditSpendCapEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.objective` `lead_generation` (#7563): the campaign-service create path
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_LEAD_GENERATION`, which follows campaign-service's `REDDIT_LEAD_GENERATION_ENABLED`
   * (cs#946). Optional, so a BFF that predates it reads as unanswered.
   */
  redditLeadGenerationEnabled?: boolean;
  /**
   * Whether a Reddit create with per-ad-group budgets may bid a manual CPM (awareness) or CPV15 (15-second video views)
   * bid (#7562): the campaign-service create path AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_MANUAL_CPM_CPV`, which follows
   * campaign-service's `REDDIT_MANUAL_CPM_CPV_ENABLED` (lfx-v2-campaign-service#943). Optional, so a BFF that predates it
   * reads as unanswered.
   */
  redditManualCpmCpvEnabled?: boolean;
  /**
   * Whether `POST /api/campaigns/reddit/retargeting-audiences` is served (#7567): the campaign-service create path AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AUDIENCE_CREATE`, which follows campaign-service's `REDDIT_AUDIENCE_CREATE_ENABLED`
   * (lfx-v2-campaign-service#951). The create also needs `global_marketing_ops` on the project, so the picker offers it
   * only beside `redditCustomAudiencesEnabled`. Optional, so a BFF that predates it reads as unanswered.
   */
  redditRetargetingAudienceCreateEnabled?: boolean;
  /**
   * Whether a Reddit create that authors its post makes one ad per variant (#6108 row 6): the campaign-service create path
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_PER_VARIANT`, which follows campaign-service's own
   * `REDDIT_AD_PER_VARIANT_ENABLED`. On, the variants' headlines may be edited and the create route holds them to
   * campaign-service's rules. Optional, so a BFF that predates it reads as unanswered.
   */
  redditAdPerVariantEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.videoAssetId` and `thumbnailAssetId`, a video post from stored assets
   * (#6108 row 8): `redditAssetUploadEnabled` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_VIDEO`, which follows
   * campaign-service's own `REDDIT_VIDEO_ENABLED`. On, the creative-asset upload also takes an MP4. Off, the create route
   * refuses either field. Optional, so a BFF that predates it reads as unanswered.
   */
  redditVideoEnabled?: boolean;
  /**
   * Whether a Reddit create may carry `redditConfig.carouselCards` (#7481): `redditAssetUploadEnabled` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CAROUSEL`, which follows campaign-service's own `REDDIT_CAROUSEL_ENABLED`. Off,
   * the create route refuses the field. Optional, so a BFF that predates it reads as unanswered.
   */
  redditCarouselEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.callToAction`, `conversionEvent` and `optimizationGoal`
   * (#5934), one flag each: `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_TO_ACTION`,
   * `..._META_CONVERSION_EVENT`, `..._META_OPTIMIZATION_GOAL`. Optional, so a BFF that predates them reads as unanswered.
   */
  metaCallToActionEnabled?: boolean;
  metaConversionEventEnabled?: boolean;
  metaOptimizationGoalEnabled?: boolean;
  /** The same for the further optimization goals (#8094), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_MORE_OPTIMIZATION_GOALS`. */
  metaMoreOptimizationGoalsEnabled?: boolean;
  /** The same for a conversion event on the `leads` objective, a website leads campaign (#8095), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_WEBSITE_LEADS`. */
  metaWebsiteLeadsEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.attributionSetting` (#7590): `cutoverOwnsCreate()` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ATTRIBUTION_SETTING`. Optional, so a BFF that predates it reads as unanswered.
   */
  metaAttributionSettingEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.targeting.interests`, `behaviors` with `workPositions`, and
   * `locales` (#5904 row 4), one flag each: `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_INTEREST_TARGETING`,
   * `..._META_BEHAVIOR_TARGETING`, `..._META_LOCALE_TARGETING`. Deployment-wide (Meta taxonomy, no account
   * resource). Optional, so a BFF that predates them reads as unanswered.
   */
  metaInterestTargetingEnabled?: boolean;
  metaBehaviorTargetingEnabled?: boolean;
  metaLocaleTargetingEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.targeting.regions` and `cities` (#5904 row 6; campaign-service#671):
   * `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_REGION_TARGETING`. Deployment-wide, as above.
   */
  metaRegionTargetingEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.targeting.devicePlatforms` and `userOs` (#5904 row 6), one flag each:
   * `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_DEVICE_TARGETING` / `..._META_OS_TARGETING`.
   */
  metaDeviceTargetingEnabled?: boolean;
  metaOsTargetingEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.adSchedule` and `frequencyCap` (#5904 row 5), one flag each:
   * `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_SCHEDULE` / `..._META_FREQUENCY_CAP`. Deployment-wide.
   */
  metaAdScheduleEnabled?: boolean;
  metaFrequencyCapEnabled?: boolean;
  /**
   * Whether a Meta create may carry `metaConfig.format: 'carousel'` (#6331; campaign-service#550 gap 10):
   * `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL`. Deployment-wide.
   */
  metaCarouselEnabled?: boolean;
  /** Whether a Meta carousel card may open a page of its own (#8100): `metaCarouselEnabled` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_CARD_LINKS`. */
  metaCarouselCardLinksEnabled?: boolean;
  /** Whether a Meta carousel card may play a stored video (#8101): `metaCarouselEnabled` AND `metaVideoEnabled` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_VIDEO`. */
  metaCarouselVideoEnabled?: boolean;
  /** Whether a Meta lead form campaign may run video ads or a carousel of image cards (#8102): the lead form's own flag AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORM_MEDIA`. */
  metaLeadFormMediaEnabled?: boolean;
  /**
   * Whether a Meta variant may carry `videoAssetId`, a video ad (#6332; campaign-service#550 gap 9): the Meta creative
   * asset path (`cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS`) AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO`. Deployment-wide.
   */
  metaVideoEnabled?: boolean;
  /** Whether a Meta video ad may carry a stored image as its thumbnail (#8099): `metaVideoEnabled` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO_THUMBNAIL`. */
  metaVideoThumbnailEnabled?: boolean;
  /**
   * Whether THIS caller may offer the `leads` objective with an Instant Form, through
   * `GET /api/campaigns/meta/lead-forms`, and send `metaConfig.leadFormId` (#5940): `cutoverOwnsCreate()` AND
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORMS` AND `global_marketing_ops` on the listed project, the relation
   * campaign-service checks (a project without its own connection uses the shared LF Page). `null` when that
   * check cannot be made. Optional, so a BFF that predates it reads as unanswered.
   */
  metaLeadFormsEnabled?: boolean | null;
  /**
   * Whether a Meta create may carry `metaConfig.spendCap`, `brandSafety` and `advantageCreative` (#7418): `cutoverOwnsCreate()`
   * AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SPEND_CAP`, `..._META_BRAND_SAFETY` and `..._META_ADVANTAGE_CREATIVE`, one each.
   * Deployment-wide. Optional, so a BFF that predates them reads as unanswered.
   */
  metaSpendCapEnabled?: boolean;
  /** Whether the Implement tab offers the Meta pixel picker (#7418): `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_PIXEL_LIST`. */
  metaPixelListEnabled?: boolean;
  /** Whether the Implement tab offers the Instagram account picker (#8104): `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_ACCOUNT_LIST`. */
  metaInstagramAccountListEnabled?: boolean;
  /** Whether the Implement tab offers the Meta audience estimate (#8105): `cutoverOwnsCreate()` AND `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_ESTIMATE`. */
  metaAudienceEstimateEnabled?: boolean;
  metaBrandSafetyEnabled?: boolean;
  metaAdvantageCreativeEnabled?: boolean;
  /** The same for `metaConfig.advantagePlacements` (#7972), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ADVANTAGE_PLACEMENTS`. */
  metaAdvantagePlacementsEnabled?: boolean;
  /** The same for `metaConfig.campaignBudget` (#7973), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAMPAIGN_BUDGET`. */
  metaCampaignBudgetEnabled?: boolean;
  /** The same for `metaConfig.advantagePlus` (#7974), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ADVANTAGE_PLUS`. */
  metaAdvantagePlusEnabled?: boolean;
  /** The same for `metaConfig.specialAdCategories` (#7975), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SPECIAL_AD_CATEGORIES`. */
  metaSpecialAdCategoriesEnabled?: boolean;
  /** The same for `metaConfig.valueBidding` (#7976), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_VALUE_BIDDING`. */
  metaValueBiddingEnabled?: boolean;
  /** The same for `metaConfig.customConversionId` (#7979), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CUSTOM_CONVERSION`. */
  metaCustomConversionEnabled?: boolean;
  /** The same for `metaConfig.dynamicCreative` (#7980), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_DYNAMIC_CREATIVE`. */
  metaDynamicCreativeEnabled?: boolean;
  /** The same for `metaConfig.boostPost` (#7981), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_BOOST_POST`. */
  metaBoostPostEnabled?: boolean;
  /**
   * Whether THIS caller may promote an existing Instagram post on a Meta create (#7988), `metaConfig.boostInstagramMedia`: on
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_BOOST_INSTAGRAM` and `global_marketing_ops`. `null` when that check cannot be made.
   */
  metaBoostInstagramEnabled?: boolean | null;
  /** The same for `metaConfig.messageApp` (#7982), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_MESSAGE_ADS`. */
  metaMessageAppEnabled?: boolean;
  /** The same for `metaConfig.callPhoneNumber` (#7984), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_ADS`. */
  metaCallAdsEnabled?: boolean;
  /** The same for `metaConfig.costCap` (#7989), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_COST_CAP`. */
  metaCostCapEnabled?: boolean;
  /** The same for `metaConfig.morePlacements` (#7990), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_MORE_PLACEMENTS`. */
  metaMorePlacementsEnabled?: boolean;
  /** The same for `metaConfig.storyImageUrl` (#7991) and `storyImageAssetId` (#7992), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_STORY_IMAGE`. */
  metaStoryImageEnabled?: boolean;
  /** The same for `metaConfig.adSets` (#7996), on `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_SETS`. */
  metaAdSetsEnabled?: boolean;
  /**
   * Whether THIS caller may name a partner on a Meta create (#7985), `metaConfig.partnerPageId` and `partnerInstagramUserId`: on
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_PARTNER_ADS` and `global_marketing_ops`. `null` when that check cannot be made.
   */
  metaPartnerAdsEnabled?: boolean | null;
  /**
   * Whether THIS caller may send Google audience segments (`audienceSegments` or
   * `campaignAudienceSegments`) on a create.
   *
   * Per CALLER, unlike every capability above: true only when the campaign-service create path
   * serves the create AND the caller holds `global_marketing_ops` on the listed project (the LF
   * marketing team; `campaign_manager` alone, which admits foundation EDs, is not enough). Every
   * foundation's Google Ads connection points at one shared LF customer, so a foundation operator
   * could otherwise target another foundation's list. campaign-service checks the same relation on
   * the same project (linuxfoundation/lfx-v2-campaign-service#501, #505). `null` when that check
   * cannot be made: unverified, not denied, so the Implement tab offers a Retry rather than the
   * restricted block. The create route refuses such a caller's segments with a 403
   * `GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_CODE`, or a 503 when the check cannot be made. Modelled on the client like the
   * capabilities above (`boolean | null`, `null` for unanswered): only an explicit yes shows the section.
   */
  googleAudienceSegmentsEnabled: boolean | null;
  /**
   * Whether THIS caller may read the Implement tab's conversion-action picker list (#4991), through
   * `GET /api/campaigns/google/conversion-actions`. Per caller: true only when the campaign-service
   * create path serves the create AND the caller holds `global_marketing_ops` on the listed project —
   * the two checks that route makes, and the relation campaign-service checks before it answers
   * (linuxfoundation/lfx-v2-campaign-service#486) — because the shared LF Google Ads account lists
   * every foundation's actions. Its own field rather than {@link googleAudienceSegmentsEnabled}: the
   * relation is the same, but the deployment test differs (the create road here, the audience-segment
   * gate there). Optional, so a BFF that predates it reads as unanswered (`null` on the client) and
   * the tab keeps its free-text box without asking.
   */
  googleConversionActionsEnabled?: boolean;
  /**
   * Whether THIS caller may pick a Demand Gen audience on the Implement tab (#5244), through
   * `GET /api/campaigns/google/audiences`, and send it. Per caller: true only when the campaign-service
   * create path serves the create AND the caller holds `global_marketing_ops` on the listed project, the
   * two checks that route makes and the relation campaign-service checks both before it answers the read
   * (#504) and before it creates with an Audience (#501). `null` when that check cannot be made, as
   * {@link googleAudienceSegmentsEnabled} answers it: unverified, not denied, so the Implement tab holds a
   * retained audience with a Retry rather than the restricted block. Optional, so a BFF that predates it
   * reads as unanswered (`null` on the client) and the tab offers no picker.
   */
  googleDemandGenAudienceEnabled?: boolean | null;
  /**
   * Whether THIS caller may pick Display audiences on the Implement tab (#5262), through
   * `GET /api/campaigns/google/user-lists` and `GET /api/campaigns/google/audiences`, and send them. On the
   * same two checks as {@link googleDemandGenAudienceEnabled}: the campaign-service create path serves the
   * create, and the caller holds `global_marketing_ops` on the listed project, which campaign-service checks
   * before it answers either read and before it creates with an account-owned Display list (#505). `null`
   * when that check cannot be made. Optional, so a BFF that predates it reads as unanswered.
   */
  googleDisplayAudiencesEnabled?: boolean | null;
  /**
   * Whether THIS caller may pick a Performance Max audience signal on the Implement tab (#5262), through
   * the same `GET /api/campaigns/google/audiences` read, and send it. Answered on the same two checks as
   * {@link googleDemandGenAudienceEnabled}: the campaign-service create path serves the create, and the
   * caller holds `global_marketing_ops` on the listed project, the relation campaign-service checks before
   * it creates with a signal (#501). `null` when that check cannot be made: unverified, not denied.
   * Optional, so a BFF that predates it reads as unanswered (`null` on the client) and the tab offers no
   * picker.
   */
  googlePerformanceMaxAudienceSignalEnabled?: boolean | null;
  /**
   * Whether the Implement tab may SEARCH Google's geo target table for postal-code targets, through
   * `GET /api/campaigns/google/geo-targets`, instead of asking for a typed constant id.
   *
   * True only when the campaign-service create path serves the create AND the
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_SEARCH` flag says the deployed campaign-service has the
   * suggest endpoint (linuxfoundation/lfx-v2-campaign-service#411). An older service answers it 404.
   * Modelled on the client like the capabilities above (`boolean | null`, `null` for unanswered),
   * which keeps the typed-id box.
   */
  googleGeoSearchEnabled: boolean;
  /**
   * The platforms on which this deployment may deliberately create ANOTHER campaign for a brief that
   * already has one there, labelled by funnel stage and tactic (#4983, "ss-3").
   *
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS` (comma-separated, default empty), narrowed
   * to the platforms campaign-service accepts the labels and `new_version` for
   * (`CAMPAIGN_SERVICE_MULTI_CAMPAIGN_CAPABLE_PLATFORMS`, cs `ProviderNamesByStage`). Empty means the
   * feature is off. Each campaign-service release that adds a platform is paired with an argocd values
   * change adding it here, and removing it is the rollback lever. OPTIONAL because a BFF from before
   * this field sends none mid-deploy; absent reads as empty, which is off.
   */
  multiCampaignPlatforms?: string[];
}

// ---------------------------------------------------------------------------
// Campaign Status Toggle
// ---------------------------------------------------------------------------

/** Supported statuses for the campaign status toggle endpoint. */
export type CampaignToggleStatus = 'ACTIVE' | 'PAUSED';

export interface CampaignStatusUpdateRequest {
  platform: CampaignPlatform;
  status: CampaignToggleStatus;
  accountId?: string;
  /**
   * Parent brief, required by campaign-service's toggle route
   * (`PATCH /projects/{p}/briefs/{brief_id}/campaigns/{c}/status`).
   *
   * Optional on this type only because the legacy Meta/Reddit path did not need it. A request
   * without it cannot address the campaign-service endpoint at all, so the controller refuses it
   * rather than defaulting — see `updateCampaignStatus`.
   */
  briefId?: string;
  /**
   * The campaign row's current ETag, sent as `If-Match`.
   *
   * campaign-service answers a missing header with 428, so this is required in practice. It is
   * what makes a pause safe against a concurrent editor: a 412 means the row moved since the
   * caller read it, and the toggle is refused rather than dispatched to an ad platform on the
   * strength of a stale view.
   */
  etag?: string;
}

/**
 * Everything needed to address and authorize one status toggle.
 *
 * Named rather than inline because it is an app-facing contract: campaign-service addresses a
 * campaign by `(project, brief, campaign)` and gates the write on `If-Match`, so a caller that
 * gets any one of these wrong gets a 404, a 428 or a 412 rather than a type error. Every field
 * is required — there is nothing safe to default, which is the point.
 */
export interface CampaignStatusToggleParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  platform: CampaignPlatform;
  status: CampaignToggleStatus;
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
}

/**
 * A campaign row as campaign-service returns it.
 *
 * Mirrors the `Campaign` schema in the service's generated OpenAPI contract; `etag` mirrors
 * `version` and is what a subsequent toggle must send back as `If-Match`.
 */
export interface CampaignServiceCampaign {
  id: string;
  brief_id: string;
  project_id: string;
  platform: string;
  campaign_name: string;
  /** Absent until the ad platform confirms the create, so optional per the contract. */
  platform_campaign_id?: string;
  status: string;
  version: number;
  etag?: string;
  /**
   * `true` when campaign-service bound this campaign by adopting it rather than creating it
   * (lfx-v2-campaign-service#366), ABSENT otherwise — never `false`. Absent also means "not
   * recorded": a deployment before #366, or a campaign adopted before the marker existed on its
   * platform. An adopted campaign can be paused from LFX One but never resumed (campaign-service
   * refuses with 409 `reason: "campaign_adopted"`). The BFF keeps only a literal `true`.
   */
  adopted?: boolean;
}

export interface CampaignStatusUpdateResult {
  platform: CampaignPlatform;
  campaignId: string;
  /**
   * The status the campaign held BEFORE this toggle, as OBSERVED — never inferred.
   *
   * Present only on the legacy per-platform path, which issues a read before the write and can
   * therefore report a fact. campaign-service's toggle returns the post-toggle row alone, so on
   * that path there is nothing to observe and the field is OMITTED rather than guessed. Inferring
   * it as "the opposite of what was requested" would be wrong exactly where it matters most: a
   * `created_degraded` campaign is pausable, and its true prior status is `created_degraded`, not
   * `ACTIVE`. A caller wanting the prior state on that path must read the row before toggling.
   */
  previousStatus?: string;
  newStatus: CampaignToggleStatus;
  success: boolean;
  /**
   * The campaign row's NEW ETag, for chaining a follow-up toggle.
   *
   * Without it, pause-then-resume is impossible: the second call needs a fresh `If-Match`, and
   * the caller's own etag went stale the moment the first toggle committed. Absent on the legacy
   * per-platform path, which has no row and no version.
   */
  etag?: string;
  /**
   * The status the SERVICE reports after the toggle, which is not always the one requested.
   *
   * Pausing a `created_degraded` campaign pauses it upstream and deliberately leaves the row's
   * status unchanged, so `newStatus` — an echo of the request — would claim a transition the
   * service declined to record. Read this field to render actual state; read `newStatus` only as
   * "what was asked for". Absent on the legacy path, whose SDK calls return no row.
   */
  serviceStatus?: string;
}

// ---------------------------------------------------------------------------
// Campaign Bidding at create time (#3299)
// ---------------------------------------------------------------------------

/** The two bidding strategies a create may ask for, spelled exactly as campaign-service takes them. */
export type CampaignBiddingStrategy = (typeof CAMPAIGN_BIDDING_STRATEGIES)[number];

/** The platforms whose create config accepts a `bidding` object. Google Ads has its own bidding plan. */
export type CampaignBiddingPlatform = (typeof CAMPAIGN_BIDDING_PLATFORMS)[number];

/**
 * The optional `bidding` object of a per-platform create config, mirroring
 * linuxfoundation/lfx-v2-campaign-service#332 (`internal/dispatch/bidding.go`).
 *
 * camelCase, like the config envelope it sits in. Exactly these two keys: campaign-service refuses
 * any other key, any case variant, an explicit `null` and an empty string with a 400. Omitting the
 * whole object means automatic. `bidAmount` is present only for `manual`; an automatic object that
 * names an amount is refused too.
 */
export interface CampaignBiddingConfig {
  strategy: CampaignBiddingStrategy;
  /** Max cost-per-click bid, in the currency the provider expects (USD on LinkedIn). Manual only. */
  bidAmount?: number;
}

/** `linkedInConfig.bidding`: {@link CampaignBiddingConfig} plus LinkedIn's own automatic-bidding target. */
export interface LinkedInBiddingConfig extends CampaignBiddingConfig {
  /**
   * Automatic bidding's target cost, in USD like the budget (linuxfoundation/lfx-v2-campaign-service#674), sent to
   * LinkedIn as the campaign's `unitCost` beside `MAX_CLICK` or `MAX_CONVERSION`. Omitted means no target. Refused with
   * `strategy: "manual"`, and unless above zero, at most 1,000,000 and a whole number of cents. Only while
   * `linkedInTargetCostEnabled`. See `linkedInTargetCostRefusal`.
   */
  targetAmount?: number;
}

/** One platform's Bidding control as edited. `bidAmount` is `null` until a number is entered. */
export interface CampaignBiddingDraft {
  strategy: CampaignBiddingStrategy;
  bidAmount: number | null;
}

/** The Bidding control's state per platform, as the implementation draft carries it. */
export type CampaignBiddingDrafts = Partial<Record<CampaignBiddingPlatform, CampaignBiddingDraft>>;

/**
 * Where the create-capability read stands, for a choice the form cannot send without its answer:
 * `pending` only while a read is IN FLIGHT, `failed` after an error, `ready` once it answered, and
 * `unknown` when no read is out and none has answered — initially, after a foundation switch, or
 * when there was no brief to read against. `unknown` must offer a way to start a read; nothing
 * else will. The answer itself travels separately (`biddingEnabled`).
 */
export type CampaignCapabilityReadState = 'unknown' | 'pending' | 'ready' | 'failed';

/**
 * A Google campaign type the Plan step can plan copy for (#6828): `search` is the Google Search block
 * (`google_search`) and `demand-gen` the Demand Gen block (`google_display`). Performance Max is not one yet.
 */
export type GoogleBriefCampaignType = 'search' | 'demand-gen';

/** The Google channels a brief's copy plans, as the Implement tab's channel boxes take them (#6655). */
export interface GoogleBriefChannelSeed {
  includeSearch: boolean;
  includeDemandGen: boolean;
}

/** What `googleCreateCapabilityBlock` reads (#6655). */
export interface GoogleCreateCapabilityFacts {
  /** Google Ads is among the selected platforms. */
  googleSelected: boolean;
  /** The Google create capability (`googleCreativeEnabled`): `null` until a read has answered. */
  googleCreativeEnabled: boolean | null;
  /** Where the create-capability read stands. */
  read: CampaignCapabilityReadState;
  /** The brief has been saved, so a read has a brief id to run against. */
  briefSaved: boolean;
  /**
   * Briefs are not persisted on this deployment (`off` with no brief id: the campaign-service cutover
   * is dark). No read can run, and the legacy creator reads none of the settings the read unlocks.
   */
  persistenceOff: boolean;
}

/**
 * Why Create is blocked while the create-capability read cannot confirm something the form would send:
 * a retained Manual bidding choice (#3299), or any Google create at all while the read has not
 * answered (`googleCreateCapabilityBlock`, #6655).
 */
export interface CampaignBiddingCapabilityBlock {
  /**
   * `pending`: a read is in flight. `failed`: a read failed, or none is out but there is a brief to
   * read against — Retry starts one. `unsaved`: none is out and there is no brief id yet, so a Retry
   * could not read anything; saving the brief starts the read. `unsupported`: the answer is no.
   */
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported';
  message: string;
}

/**
 * Why generated Google callouts and sitelinks are being WITHHELD from the create because the
 * create-capability answer is not an explicit yes. The kinds mean what they do on
 * `CampaignBiddingCapabilityBlock`: the same capability read answers both.
 *
 * It does not block Create itself. While the read has not answered, the Google create gate
 * (`googleCreateCapabilityBlock`, #6655) already holds every Google create. Once it answers no,
 * withheld extensions cost only the extensions, so the campaign is created and this says so.
 */
export interface CampaignGoogleExtensionsCapabilityBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported';
  message: string;
}

/**
 * Why Create is blocked for postal-code or radius targets the draft holds but the request cannot
 * carry, because the campaign-service create capability is unanswered or answered no. The kinds
 * mean what they do on {@link CampaignGoogleExtensionsCapabilityBlock}.
 *
 * Unlike that block this one GATES Create: a withheld location list does not shrink the campaign, it
 * WIDENS it — the request falls back to the event country, so a 25-mile radius would become a
 * nationwide campaign. The operator retries the check, or removes the targets explicitly where that
 * unblocks Create (not while the Google create gate, #6655, holds it too).
 */
export interface CampaignGoogleLocationsCapabilityBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported';
  message: string;
}

/**
 * Why upstream refuses one trimmed `campaignAudienceSegments` entry, in the order
 * `validateCampaignAudienceSegments` checks it (`search_campaign_audiences.go`): `blank`, then `shape`
 * (not `customers/{digits}/{kind}/{digits}`), then `notUserList` (a well-formed name of another kind,
 * such as a custom audience), then `id` (a list id that is not the canonical base-10 spelling of a
 * positive int64). The account match comes between the last two upstream; this client cannot see the
 * campaign's account, so it is not judged here.
 */
export type GoogleCampaignAudienceSegmentFault = 'blank' | 'shape' | 'notUserList' | 'id';

/**
 * Why upstream refuses a trimmed `campaignAudienceSegments` list after its channel and level checks:
 * `entries`, more than `GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES` raw entries; `entry`, the
 * first bad entry (1-based `position`); `lists`, more than `GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS` distinct
 * lists. `count` is the raw or distinct count the rule judged.
 */
export type GoogleCampaignAudienceSegmentsRefusal =
  | { rule: 'entries'; count: number }
  | { rule: 'entry'; position: number; fault: GoogleCampaignAudienceSegmentFault }
  | { rule: 'lists'; count: number };

/**
 * Why Create is blocked for Google audience segments the draft still holds but the request cannot
 * carry. `restricted`: the caller does not hold `global_marketing_ops` on the project, so the
 * segments would be refused (`CampaignListResult.googleAudienceSegmentsEnabled`). `unsupported`: the
 * campaign-service create path does not serve this deployment. The other kinds mean what they do on
 * `CampaignBiddingCapabilityBlock`: the same capability read answers all of them.
 */
export interface CampaignGoogleAudienceSegmentsBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'restricted';
  message: string;
}

/**
 * Why Create is blocked for Meta audience targeting (#5905) the draft holds but the request cannot carry,
 * on {@link CampaignGoogleAudienceSegmentsBlock}'s kinds: `unsupported` when this deployment answered no
 * (`metaAudienceTargetingEnabled === false`), `restricted` when the caller answered no for custom audiences
 * (`metaCustomAudiencesEnabled === false`), and the read's own states while either is unanswered.
 */
export interface CampaignMetaAudienceTargetingBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'restricted';
  message: string;
}

/** The Meta audience-targeting state `metaAudienceTargetingBlock` (`campaign-meta-audience-targeting.utils.ts`) reads, as plain values. */
export interface MetaAudienceTargetingBlockInput {
  /** The targeting the draft holds. */
  targeting: MetaAudienceTargeting | null;
  targetingEnabled: boolean | null;
  customAudiencesEnabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/** The Meta detailed-targeting state `metaDetailedTargetingBlock` (`campaign-meta-detailed-targeting.utils.ts`) reads, as plain values. */
export interface MetaDetailedTargetingBlockInput {
  picks: MetaDetailedTargetingPicks;
  /** `CampaignListResult.metaInterestTargetingEnabled`, `metaBehaviorTargetingEnabled` (behaviors and job titles), `metaLocaleTargetingEnabled` and `metaRegionTargetingEnabled`. */
  enabled: MetaDetailedTargetingEnabled;
  createCapabilityRead: CampaignCapabilityReadState;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
}

/**
 * The per-option capability answers for the Meta ad choices: `true` yes, `false` no, `null` or absent unanswered.
 * `optimizationGoal` answers for link clicks and landing page views, `moreOptimizationGoals` for every other goal (#8094).
 * `conversionEvent` answers for Conversions, `websiteLeads` for the same field on Leads (#8095, `metaAdOptionsEnabledFor`).
 */
export type MetaAdOptionsEnabled = Partial<Record<MetaAdOptionKey | 'moreOptimizationGoals' | 'websiteLeads', boolean | null>>;

/**
 * Why Create is blocked for Demand Gen audiences (#5244) the draft still holds but the request cannot
 * carry. The kinds mean what they do on {@link CampaignGoogleAudienceSegmentsBlock}: `restricted` is an
 * explicit no from `CampaignListResult.googleDemandGenAudienceEnabled`, and `unsupported` the
 * campaign-service create path not serving this deployment.
 */
export interface CampaignGoogleDemandGenAudienceBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'restricted';
  message: string;
}

/**
 * Why Create is blocked for Demand Gen demographics the draft still holds but the request cannot carry,
 * because the campaign-service create path is not serving the create. The kinds mean what they do on
 * {@link CampaignGoogleDemandGenAudienceBlock}; there is no `restricted`, because no role gates them.
 */
export interface CampaignGoogleDemandGenDemographicsBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported';
  message: string;
}

/**
 * Why Create is blocked for Display audiences (#5262) the draft still holds but the request cannot carry.
 * The kinds mean what they do on {@link CampaignGoogleDemandGenAudienceBlock}, with `restricted` an explicit
 * no from `CampaignListResult.googleDisplayAudiencesEnabled`.
 */
export interface CampaignGoogleDisplayAudiencesBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'restricted';
  message: string;
}

/**
 * Why Create is blocked for a Performance Max audience signal (#5262) the draft still holds but the
 * request cannot carry, on {@link CampaignGoogleDemandGenAudienceBlock}'s kinds: `restricted` is an
 * explicit no from `CampaignListResult.googlePerformanceMaxAudienceSignalEnabled`, and `unsupported` the
 * campaign-service create path not serving this deployment.
 */
export interface CampaignGooglePerformanceMaxAudienceSignalBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'restricted';
  message: string;
}

/**
 * Why Create is blocked for an uploaded Reddit image the draft still holds but the request cannot
 * carry, because the upload capability is unanswered or answered no. The kinds mean what they do on
 * `CampaignBiddingCapabilityBlock`: the same capability read answers both. `otherBrief`: the upload
 * was made for a different brief than the one now open, so it is never sent whatever the capability.
 */
export interface CampaignRedditImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed';
  message: string;
}

/** The image a Reddit create carries: an uploaded asset, a pasted URL, or none. Never both. */
export type RedditImageField = { imageAssetId: string } | { imageUrl: string } | Record<string, never>;

/** The Reddit image state `redditImageAssetBlock` (`campaign-reddit-image.utils.ts`) reads, as plain values. */
export interface RedditImageBlockInput {
  /** Whether the Reddit section is shown (Reddit is a selected platform). */
  showRedditSection: boolean;
  /** The existing post's URL; while set, the asset is withheld by design and nothing blocks. */
  postUrl: string;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
  assetId: string;
  assetBriefId: string;
  uploadStatus: CreativeAssetUploadStatus;
  uploadFailedBriefId: string;
  uploadError: string;
  creativeEnabled: boolean | null;
  assetUploadEnabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
}

/** The Reddit state `redditNoAdWarning` (`campaign-reddit-image.utils.ts`) reads, as plain values. */
export interface RedditNoAdWarningInput {
  /** Whether the Reddit section is shown (Reddit is a selected platform). */
  showRedditSection: boolean;
  postUrl: string;
  /** The image the request carries (`redditImageField`). */
  image: RedditImageField;
  /** Whether the authored-post controls (the image URL) are offered: an explicit yes. */
  creativeAvailable: boolean;
}

/**
 * Why Create is blocked for an uploaded Meta image the draft still holds but the request cannot
 * carry. The kinds mean what they do on `CampaignRedditImageAssetBlock`.
 */
export interface CampaignMetaImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed';
  message: string;
}

/** The image a Meta create puts on every variant without a video or an image of its own: an uploaded asset, a pasted URL, or none. Never both. */
export type MetaImageField = { imageAssetId: string } | { imageUrl: string } | Record<string, never>;

/** What `metaImageUploadHoldsCreate` (`campaign-meta-image.utils.ts`) reads, as plain values. */
export interface MetaImageUploadHoldInput {
  /** Whether the Meta section is shown (Meta is a selected platform). */
  showMetaSection: boolean;
  /** Whether Meta image uploads are offered: an explicit yes from the upload capability. */
  uploadAvailable: boolean;
  /** Whether a carousel is chosen (#6331): it hides the one image's upload control and does not send it. */
  carouselSelected: boolean;
  /** The one image's upload status. */
  uploadStatus: CreativeAssetUploadStatus;
}

/** The Meta image state `metaImageAssetBlock` (`campaign-meta-image.utils.ts`) reads, as plain values. */
export interface MetaImageBlockInput {
  /** Whether the Meta section is shown (Meta is a selected platform). */
  showMetaSection: boolean;
  /** The open brief's id, or `null` while the brief is unsaved. */
  briefId: string | null;
  assetId: string;
  assetBriefId: string;
  uploadStatus: CreativeAssetUploadStatus;
  uploadFailedBriefId: string;
  uploadError: string;
  assetWithheld: boolean;
  urlWithheld: boolean;
  creativeEnabled: boolean | null;
  assetUploadEnabled: boolean | null;
  createCapabilityRead: CampaignCapabilityReadState;
}

/**
 * Why Create is blocked for a stored image held in a Google image slot that the request cannot
 * carry, or that campaign-service would refuse. The first six kinds mean what they do on
 * `CampaignMetaImageAssetBlock`. `missing`: the asset is no longer in the brief's library (it was
 * deleted). `misfit`: its recorded dimensions do not meet the slot's shape.
 */
export interface CampaignGoogleImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed' | 'missing' | 'misfit';
  message: string;
}

/** `CampaignMetaImageAssetBlock`'s LinkedIn sibling, with the same kinds. */
export interface CampaignLinkedInImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed';
  message: string;
}

/**
 * What the Implement tab shows for one LinkedIn ad variant (#5547): its copy with the lengths and
 * refusals campaign-service would apply, and the state of its own image. Errors and messages are
 * `''` when there is none.
 */
export interface LinkedInVariantView {
  key: string;
  introText: string;
  headline: string;
  introTextLength: number;
  headlineLength: number;
  introTextError: string;
  headlineError: string;
  /** The ad name, description and call to action as edited (#5764 rows 16–17), `''` for none. */
  name: string;
  description: string;
  callToAction: string;
  descriptionLength: number;
  /** Why the name or description cannot be sent (too long, or a name another variant has), or `''`. */
  nameError: string;
  descriptionError: string;
  /** "Uploading image…", "Uploaded: <name>", or `''`. */
  imageStatusMessage: string;
  imageUploading: boolean;
  /** Whether the variant holds an upload (for any brief), so Remove is offered. */
  imageHeld: boolean;
  /** Why this variant's last pick or upload failed, or `''`. */
  imageError: string;
  imagePickerDisabled: boolean;
  /** Why the picker is disabled while another variant's upload is running or failed, or `''`. */
  imagePickerNote: string;
  /** Why Create is blocked for this variant's image, or `null`. */
  imageBlock: CampaignLinkedInImageAssetBlock | null;
}

/**
 * The one LinkedIn image upload slot (#5547): the variant it belongs to (`''` for none), where it stands, and for a
 * failed upload the brief it failed for and why. Read by the `campaign-linkedin-image.utils` rules (#5980).
 */
export interface LinkedInImageSlot {
  variantKey: string;
  status: CreativeAssetUploadStatus;
  failedBriefId: string;
  error: string;
}

/** What `linkedInVariantViews` reads (#5980): the variants, the upload slot, and the brief and capability state. */
export interface LinkedInVariantViewsInput {
  variants: readonly LinkedInVariantDraft[];
  slot: LinkedInImageSlot;
  /** The open brief's id, `''` while it is unsaved. */
  briefId: string;
  briefSaving: boolean;
  /** Whether the pickers are held for another reason: a stored video being deleted (#5764 row 18). */
  pickerHeld?: boolean;
  /** Whether the LinkedIn section is shown; no image block applies while it is not. */
  showSection: boolean;
  /** `linkedInAssetUploadEnabled` as the page holds it: `null` while unknown. */
  uploadEnabled: boolean | null;
  capabilityRead: CampaignCapabilityReadState;
  /** The stored brief's event name, which campaign-service builds an unnamed ad's default name from (#5764 row 17). */
  eventName?: string;
  /**
   * `video` while video ads are chosen (#5764 row 18): each view's upload fields then describe the variant's video, and
   * `uploadEnabled` is `linkedInVideoAdsEnabled`. Absent, they describe its image.
   */
  media?: 'image' | 'video';
}

/** `CampaignLinkedInImageAssetBlock`'s X sibling, for the authored tweet's image, with the same kinds. */
export interface CampaignTwitterImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed';
  message: string;
}

/**
 * The X section's typed fields, carried across a Plan → Implement round trip for the SAME event
 * (a refine), when the rest of the draft is cleared. Nothing the generator produces feeds X, so a
 * refine has nothing to regenerate there and clearing would only lose what the operator typed.
 */
export type CampaignTwitterDraft = Pick<
  CampaignImplementationDraft,
  | 'eventSlug'
  | 'twitterBudget'
  | 'twitterTweetText'
  | 'twitterImageAssetId'
  | 'twitterImageAssetName'
  | 'twitterImageAssetBriefId'
  | 'twitterImageUploadPendingName'
  | 'twitterImageUploadPendingBriefId'
  | 'twitterImageUploadFailedMessage'
  | 'twitterImageUploadFailedBriefId'
  | 'twitterGeoTargets'
  | 'twitterGoal'
  | 'twitterEventGoalSeedPending'
>;

/** The X section's read of which ad account an X create uses (LFXV2-3319). */
export interface CampaignTwitterAccountState {
  /**
   * The X account read for the open X section (`GET /api/campaigns/twitter/accounts`): `idle` while
   * X is not offered, `restricted` for the non-root 403 (the shared-credential rule), `forbidden` when
   * campaign-service refused to read the project's X connection for lack of its `campaign_manager` role
   * (#4837), `error` for any other failure. Only `loaded` carries a `result`.
   */
  status: 'idle' | 'loading' | 'loaded' | 'restricted' | 'forbidden' | 'error';
  result: TwitterAdsAccountsResult | null;
}

/**
 * Why Create is blocked while the Implement tab holds X (`twitter-ads`) but this deployment has not
 * said, with an explicit yes, that it can create there (`CampaignListResult.twitterCreateEnabled`).
 * The kinds are the bidding capability block's: the read is pending, failed, impossible before the
 * brief is saved, or answered no.
 */
export interface CampaignTwitterCreateBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported';
  message: string;
}

/** `CampaignMetaImageAssetBlock`'s Microsoft sibling, with the same kinds. */
export interface CampaignMicrosoftImageAssetBlock {
  kind: 'pending' | 'failed' | 'unsaved' | 'unsupported' | 'otherBrief' | 'uploadFailed';
  message: string;
}

/** The rest of a platform's config that its bidding rules read. */
export interface CampaignBiddingContext {
  /** The config's objective, where the platform has one. Manual bidding needs particular objectives on Meta and Reddit. */
  objective?: string;
  /** The DAILY budget, or `null` when the budget is a lifetime one. Meta and X compare the bid with it. */
  dailyBudget?: number | null;
  /** Why the config's other choices take automatic bidding only (a LinkedIn lead gen create), or absent when manual can be sent. */
  manualRefusal?: string;
  /**
   * The manual bid's kind when the config's other choices make it something other than a max CPC (Reddit's CPM and CPV15
   * bids, #7562), or absent for a max CPC. Present, the objective is already settled, and the kind's range applies.
   */
  manualBid?: CampaignManualBidKind;
}

/** A manual bid other than a max CPC (Reddit's CPM and CPV15 bids, #7562): how it reads and the range its platform documents. */
export interface CampaignManualBidKind {
  /** The bid in a sentence, lower case: `CPM bid`. */
  noun: string;
  /** The Manual option's label. */
  manualLabel: string;
  /** The amount field's label. */
  amountLabel: string;
  /** What Manual creates. */
  manualDescription: string;
  /** The limits line under the amount. */
  limitText: string;
  /** The documented range, inclusive, with how a message names it, or `null` when the platform's own rule is the only one. */
  range: { min: number; max: number; text: string } | null;
}

/** What one platform accepts as a manual bid, and how the control describes it. */
export interface CampaignBiddingPlatformRule {
  /** The platform's display name, used in the control's accessible names. */
  label: string;
  /** Where the bid's currency comes from: LinkedIn takes USD, every other platform the ad account's currency. */
  currency: 'USD' | 'account';
  /** The bid's precision: 100 for whole cents, 1,000,000 for whole micro-units. Finer amounts are refused, never rounded. */
  scale: number;
  /** Lowest bid this app lets through, in the platform's currency. */
  minBid: number;
  /** Highest bid campaign-service sets on this platform. */
  maxBid: number;
  /** Objectives manual bidding needs, or `null` when any objective will do. */
  manualObjectives: readonly string[] | null;
  /** Objective campaign-service assumes when none is sent; `null` when the platform has no objective. */
  defaultObjective: string | null;
  /** Meta: the daily budget must be at least this many times the bid. `null` when there is no such rule. */
  dailyBudgetMultiple: number | null;
  /** X: the bid may not exceed the daily budget. */
  bidAtMostDailyBudget: boolean;
  /** What Automatic does on this platform. */
  automaticDescription: string;
  /** What Manual creates on this platform. */
  manualDescription: string;
  /** The currency hint shown beside the bid input. */
  currencyHint: string;
  /** The platform's limits, in words. */
  limitText: string;
}

/** Everything one platform's Bidding control renders, computed once by the implementation tab. */
export interface CampaignBiddingControlView {
  platform: CampaignBiddingPlatform;
  value: CampaignBiddingDraft;
  /** Why the choice cannot be sent, or `null` when it can. Blocks the create. */
  error: string | null;
  /** What Manual creates, when the platform's other choices change it from `CampaignBiddingPlatformRule.manualDescription`. */
  manualDescription?: string;
  /** The Manual option's label, when it is not `Manual max CPC bid` (#7562). */
  manualLabel?: string;
  /** The amount field's label, when it is not the max CPC bid's (#7562). */
  amountLabel?: string;
  /** The limits line, when the platform's other choices change it from `CampaignBiddingPlatformRule.limitText` (#7562). */
  limitText?: string;
}

// ---------------------------------------------------------------------------
// Campaign Budget Change
// ---------------------------------------------------------------------------

/**
 * The pacing a budget amount is expressed in. Mirrors the `budget_type` enum of campaign-service's
 * `update-campaign-budget` (`design/brief.go`).
 *
 * It must name the pacing the campaign ALREADY has upstream: that endpoint changes the amount,
 * never the pacing, and refuses a mismatch with 409 rather than translating it.
 */
export type CampaignBudgetType = 'daily' | 'lifetime';

/**
 * Body of `PATCH /api/campaigns/:campaignId/budget`.
 *
 * Every field is required, and there is nothing safe to default. campaign-service addresses the
 * campaign by `(project, brief, campaign)` and requires `If-Match`. A defaulted `budgetType` would
 * turn an omission into a 409 about a pacing the caller never named.
 */
export interface CampaignBudgetUpdateRequest {
  /** Parent brief of the campaign being changed. */
  briefId: string;
  /** The campaign row's current ETag, sent as `If-Match`. A missing one is a 428 upstream and a stale one a 412. */
  etag: string;
  /**
   * The new amount, in the AD ACCOUNT's own currency (not USD). Sent upstream exactly as given:
   * this app never converts or rounds it. The platform's own floor (LinkedIn's minimums, Meta's
   * minor unit) is enforced upstream, and a 400 from there names it.
   */
  budget: number;
  budgetType: CampaignBudgetType;
  /**
   * The row's platform as the caller read it from the index. A HINT for the BFF's wording only — it
   * is never sent upstream, which decides platform support from the row itself — used to explain an
   * X refusal in X's terms (`CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE`). Optional: absent, every
   * upstream message passes through unchanged.
   */
  platform?: CampaignPlatform;
}

/**
 * Everything needed to address and authorize one budget change, as the server client takes it.
 * Every field but `platform` is required. A wrong one is a 404, 428 or 412 upstream rather than a
 * type error.
 */
export interface CampaignBudgetUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  budget: number;
  budgetType: CampaignBudgetType;
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
  /** The row's platform, forwarded to the BFF as `CampaignBudgetUpdateRequest.platform`. Never sent to campaign-service. */
  platform?: CampaignPlatform;
}

/**
 * What the Optimize tab knows about a daily-only platform's CURRENT budget pacing, from the
 * campaign's live settings readback: `pending` while that read is out, `daily` or `lifetime` once
 * the platform reported one, and `unknown` when it reported neither or the read failed — in which
 * case the editor stays usable and upstream remains the authority.
 */
export type CampaignBudgetPacingRead = 'pending' | 'daily' | 'lifetime' | 'unknown';

export interface CampaignBudgetUpdateResult {
  /**
   * The ROW's platform as campaign-service reports it, in the hyphenated paid-platform vocabulary
   * (`google-ads`, …). The request does not name one, and upstream refuses unsupported platforms.
   * `null` when the row carried a value outside `CampaignPlatform`: checked at runtime by the BFF,
   * never cast, so an unknown value is not passed off as a known platform.
   */
  platform: CampaignPlatform | null;
  campaignId: string;
  /**
   * The amount requested, which the platform accepted; the platform may hold it rounded to its
   * smallest settable unit (LinkedIn cents, Meta the account currency's minor unit). A 200 is only
   * returned after the platform accepted the write, but campaign-service persists the requested
   * amount, not a readback of what the platform holds, and this is an echo of the request.
   */
  budget: number;
  budgetType: CampaignBudgetType;
  /** The row's NEW ETag. The caller's own validator went stale when this write committed. */
  etag?: string;
  /**
   * The row's status, which a budget change leaves exactly as found. This is how a
   * `created_degraded` campaign keeps its reconciliation marker while its spend is cut.
   */
  serviceStatus: string;
}

// ---------------------------------------------------------------------------
// Campaign Bid Change
// ---------------------------------------------------------------------------

/**
 * The unit a bid is expressed in. Mirrors the `bid_type` enum of campaign-service's
 * `update-campaign-bid` (`design/brief.go`), which has one value today: a manual max
 * cost-per-click. It must match how the ad group bids upstream, which refuses a mismatch with 409
 * rather than re-bidding in a unit the caller never named.
 */
export type CampaignBidType = 'cpc';

/**
 * Body of `PATCH /api/campaigns/:campaignId/bid`.
 *
 * The bid route's sibling of `CampaignBudgetUpdateRequest`. `bidType` alone is optional, because
 * upstream defaults it to its only value; everything else is required for the same reasons as the
 * budget change.
 */
export interface CampaignBidUpdateRequest {
  /** Parent brief of the campaign being changed. */
  briefId: string;
  /** The campaign row's current ETag, sent as `If-Match`. A missing one is a 428 upstream and a stale one a 412. */
  etag: string;
  /**
   * The new max cost-per-click bid, in the AD ACCOUNT's own currency (not USD). Sent upstream
   * exactly as given: this app never converts or rounds it. Each platform's own floor and ceiling
   * (Microsoft's 0.01-1000) is enforced upstream, and a 400 from there names it.
   */
  bid: number;
  bidType?: CampaignBidType;
}

/** Everything needed to address and authorize one bid change, as the server client takes it. */
export interface CampaignBidUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  bid: number;
  bidType: CampaignBidType;
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
}

export interface CampaignBidUpdateResult {
  /**
   * The ROW's platform as campaign-service reports it, in the hyphenated paid-platform vocabulary
   * (`google-ads`, …). The request does not name one, and upstream refuses unsupported platforms.
   * `null` when the row carried a value outside `CampaignPlatform`: checked at runtime by the BFF,
   * never cast, so an unknown value is not passed off as a known platform.
   */
  platform: CampaignPlatform | null;
  campaignId: string;
  /**
   * The bid requested, which the platform accepted. An echo of the request, like
   * `CampaignBudgetUpdateResult.budget`: campaign-service persists the requested amount, not a
   * readback of what the platform holds.
   */
  bid: number;
  bidType: CampaignBidType;
  /** The row's NEW ETag. The caller's own validator went stale when this write committed. */
  etag?: string;
  /** The row's status, which a bid change leaves exactly as found. */
  serviceStatus: string;
}

// ---------------------------------------------------------------------------
// LinkedIn targeting change on Optimize (#7404)
// ---------------------------------------------------------------------------

/**
 * What the Optimize tab's LinkedIn targeting panel edits (#7404): the create-time editor's draft and the locations. The
 * whole audience, never a delta, because campaign-service's `update-campaign-targeting` replaces LinkedIn's
 * targetingCriteria wholesale.
 */
export interface LinkedInTargetingUpdateChange {
  draft: LinkedInTargetingDraft;
  geoTargets: LinkedInGeoTarget[];
}

/** `PATCH /api/campaigns/:campaignId/targeting?project=` body. */
export interface LinkedInTargetingUpdateRequest {
  /** Parent brief of the campaign being changed. */
  briefId: string;
  /** The campaign row's current ETag, sent as `If-Match`. A missing one is a 428 upstream and a stale one a 412. */
  etag: string;
  /** The complete targeting, in `linkedInConfig.targeting`'s shape. */
  targeting: LinkedInTargeting;
  /** The complete locations: 1 to 100 `urn:li:geo:<id>` URNs. */
  geoTargets: string[];
}

/** Everything needed to address and authorize one targeting change, as the browser and server clients take it. */
export interface LinkedInTargetingUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  targeting: LinkedInTargeting;
  geoTargets: string[];
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
}

/** The BFF's answer to a confirmed targeting change. */
export interface LinkedInTargetingUpdateResult {
  campaignId: string;
  /** The row's NEW ETag. The caller's own validator went stale when this write committed. */
  etag?: string;
  /** The row's status, which a targeting change leaves exactly as found. */
  serviceStatus: string;
}

/** The last non-success targeting change of a row, classified like a bid change. */
export type LinkedInTargetingUpdateOutcome = CampaignBudgetOutcome;

/** What the targeting panel's Save hands its parent: the change, and the ETag of the read it was opened on, for If-Match. */
export interface LinkedInTargetingUpdateSubmission {
  change: LinkedInTargetingUpdateChange;
  etag: string;
}

/**
 * `GET /api/campaigns/:campaignId/targeting?project=&briefId=` (#7505): campaign-service's `get-campaign-targeting`
 * (lfx-v2-campaign-service#896), passed through. A LinkedIn campaign's live targeting in the update's request shape.
 */
export interface CampaignServiceLinkedInTargetingRead {
  campaign_id: string;
  platform_campaign_id: string;
  /** The row's version: sent back as If-Match (`"<version>"`) on the update. */
  version: number;
  /** The ETag header, which mirrors `version`; the BFF sets it from the response header when one came. */
  etag?: string;
  /** The location clause's `urn:li:geo:<id>` URNs, in LinkedIn's order. */
  geo_targets: string[];
  /** The facet LinkedIn matches the locations by. Shown, never sent: the update sends the facet the create recorded. */
  location_facet: LinkedInLocationFacet;
  /** Every other include clause (an `interfaceLocales` one included) and the exclusions, without the staff exclusions. */
  targeting: LinkedInTargeting;
  interface_locales?: string[];
  campaign_locale?: string;
  /** The staff employer exclusions the create recorded. Every update merges them back, so they are shown, not edited. */
  employer_exclusions?: string[];
  /** Whether the update would accept the read sent back unchanged with `version`. */
  editable: boolean;
  /** Why not, when `editable` is false. */
  not_editable_reason?: string;
}

/** What the targeting panel opens on, built from a read by `linkedInTargetingUpdateStartFromRead`. */
export interface LinkedInTargetingUpdateStart {
  change: LinkedInTargetingUpdateChange;
  /** The If-Match a save sends: the read's ETag. */
  etag: string;
  version: number;
  locationFacet: LinkedInLocationFacet;
  /** The staff employer exclusions, shown read-only. */
  staffExclusions: LinkedInTargetingEntity[];
  /** The live targeting as text, every facet included: shown in place of the editor when the read cannot be changed. */
  summary: LinkedInTargetingSummarySection[];
  /** Why Save is held, or `''` when the read can be edited and sent back. */
  notEditableReason: string;
}

/** One section of the read-only targeting summary (#7505): its heading, and each facet's label with its values' names. */
export interface LinkedInTargetingSummarySection {
  heading: string;
  facets: { label: string; values: string }[];
}

/** The targeting panel's read of the live targeting: `start` only once loaded, `failure` only once failed. */
export interface LinkedInTargetingReadState {
  status: 'loading' | 'failed' | 'loaded';
  start: LinkedInTargetingUpdateStart | null;
  failure: string | null;
}

// ---------------------------------------------------------------------------
// Campaign Negative Keywords
// ---------------------------------------------------------------------------

/**
 * The match types a negative keyword may carry. Mirrors `negativeKeywordMatchTypeEnum` in
 * campaign-service's `design/brief.go`. Each platform takes a subset and upstream refuses the rest
 * with 400: Microsoft Advertising Exact or Phrase, X Broad, Phrase or Exact, Reddit Broad only
 * (Reddit's excluded keywords carry no match type).
 */
export type CampaignNegativeKeywordMatchType = 'Exact' | 'Phrase' | 'Broad';

/**
 * One negative keyword's outcome. Mirrors `negativeKeywordOutcomeEnum`.
 *
 * - `APPLIED`: added by this request.
 * - `ALREADY_PRESENT`: the campaign already had it, so the requested state holds. A success.
 * - `FAILED`: definitely not added (see `errorCode`).
 * - `UNCONFIRMED`: may have been added. Verify in the ad platform before retrying.
 */
export type CampaignNegativeKeywordOutcome = 'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED';

export interface CampaignNegativeKeywordInput {
  /** Letters, digits, spaces and `& ' - .` only; at most 100 characters. */
  text: string;
  matchType: CampaignNegativeKeywordMatchType;
}

/**
 * Body of `POST /api/campaigns/:campaignId/negative-keywords`.
 *
 * No etag: campaign-service persists nothing for this lever (the negatives live on the platform),
 * so it takes no `If-Match`.
 */
export interface CampaignNegativeKeywordsRequest {
  briefId: string;
  /** 1 to 60 entries (1 to 20 on X). `results[i]` in the response answers `negativeKeywords[i]`. */
  negativeKeywords: CampaignNegativeKeywordInput[];
  /**
   * Reddit only, and required there: the `revision` the keyword-targeting read returned. Microsoft
   * Advertising and X refuse the field (400) whenever it is present, even empty, so it is omitted
   * rather than sent blank.
   */
  revision?: string;
}

/** Everything the server client needs to add negative keywords to one campaign. */
export interface CampaignNegativeKeywordsParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  negativeKeywords: CampaignNegativeKeywordInput[];
  /** Sent upstream only when defined (Reddit). */
  revision?: string;
}

export interface CampaignNegativeKeywordResult {
  /** The text as sent to the platform: upstream trims it and collapses whitespace. */
  text: string;
  matchType: CampaignNegativeKeywordMatchType;
  outcome: CampaignNegativeKeywordOutcome;
  /** The platform's id for a negative keyword this request added. Absent for every other outcome. */
  negativeKeywordId?: string;
  /** Why a keyword is FAILED: Microsoft's machine-readable code when it named one; NOT_SENT or REJECTED on Google Ads, Reddit and X. */
  errorCode?: string;
}

/**
 * The outcome of one negative-keywords request.
 *
 * NOT ATOMIC and POSITIONAL: Microsoft and X add each negative independently (Reddit's new ones share
 * one write's outcome), and `results[i]` answers `negativeKeywords[i]` of the request. The BFF never filters or reorders `results`, so a caller
 * may zip them onto the list it sent.
 */
export interface CampaignNegativeKeywordsResult {
  campaignId: string;
  results: CampaignNegativeKeywordResult[];
  /** How many requested negatives are now on the campaign: outcomes `APPLIED` or `ALREADY_PRESENT`. */
  appliedCount: number;
}

/** One negative keyword as campaign-service's `negative-keyword-input` takes it. */
export interface CampaignServiceNegativeKeywordInput {
  text: string;
  match_type: CampaignNegativeKeywordMatchType;
}

/** One entry of campaign-service's `negative-keywords` result, in its own vocabulary. */
export interface CampaignServiceNegativeKeywordResult {
  text: string;
  match_type: CampaignNegativeKeywordMatchType;
  outcome: CampaignNegativeKeywordOutcome;
  negative_keyword_id?: string;
  error_code?: string;
}

/** campaign-service's `negative-keywords` result: one entry per requested keyword, in request order. */
export interface CampaignServiceNegativeKeywords {
  campaign_id: string;
  results: CampaignServiceNegativeKeywordResult[];
  applied_count: number;
}

/**
 * The reporting windows campaign-service accepts. Mirrors `metricsWindowEnum` in
 * `design/brief.go` — the seven values of `model.MetricsWindow`.
 *
 * An explicit window always wins, for EVERY row. Omit it and campaign-service picks the default
 * per row, per platform — `last_7_days` for X Ads, whose stats endpoint caps a query at 7 days,
 * and `last_30_days` for everything else.
 *
 * That fallback applies ONLY to an omitted window. An explicit window a platform cannot serve is
 * not silently narrowed: on the single-campaign read it is a 400, and on the brief-wide read it
 * comes back as that row's `status: 'unsupported'` while the other rows still report.
 */
export type CampaignMetricsWindow = (typeof CAMPAIGN_METRICS_WINDOWS)[number];

/**
 * Whether a row in a brief-wide metrics read carries a measurement. ONLY `ok` does.
 *
 * Mirrors `briefMetricsRowStatusEnum`. The values are the failure modes the single-campaign
 * endpoint expresses as distinct HTTP responses, which an aggregate cannot do — one campaign's
 * 409 must not fail the other five:
 *
 * - `ok` — the read succeeded.
 * - `unsupported` — no metrics dispatcher for the platform, or the window is unservable there.
 *   Retrying is pointless; a narrower window may help.
 * - `not_ready` — no platform campaign id yet, or no data for the window. Common and benign: a
 *   staged email draft reads this way until a human sends it. NOT a failure to surface as one.
 * - `connection_problem` — the connection cannot serve this campaign. An operator repairs it;
 *   retrying never helps.
 * - `failed` — the platform read itself failed. Transient; retrying may succeed.
 */
export type BriefMetricsRowStatus = 'ok' | 'unsupported' | 'not_ready' | 'connection_problem' | 'failed';

/**
 * The pacing band `pct` falls into. `unknown` means no pacing could be derived — NOT "on plan".
 *
 * `CampaignService*` prefixed, matching its siblings here, because it is the ONLY five-member
 * variant: `PacingLabel`, `MetaPacingLabel`, `LinkedInPacingLabel` and `RedditPacingLabel` are
 * all four-member BFF types with no `unknown`. Under the generic `Campaign` name this is the one
 * a reader grabs by mistake, and `unknown` is precisely the member whose absence causes a
 * non-computable pacing to be rendered as a number.
 */
export type CampaignServicePacingLabel = 'underspending' | 'normal' | 'constrained' | 'overspending' | 'unknown';

/** Email-channel counters. Present only for the email channel (HubSpot); absent for ad platforms. */
export interface CampaignServiceEmailMetrics {
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  unsubscribes: number;
}

/** campaign-service's `conversions_status` on a metrics read (lfx-v2-campaign-service#452, issue #175). */
export type CampaignConversionsStatus = 'reported' | 'unavailable' | 'incomplete' | 'no_conversions';

/**
 * Google's Ad Strength rating (`AdStrengthEnum`), as campaign-service's `get-campaign-ad-strength`
 * returns it (lfx-v2-campaign-service#768). campaign-service reports any value outside this set as
 * `UNKNOWN`.
 */
export type GoogleAdStrength = 'UNSPECIFIED' | 'UNKNOWN' | 'PENDING' | 'NO_ADS' | 'POOR' | 'AVERAGE' | 'GOOD' | 'EXCELLENT';

/** One ad's rating. `ad_strength` is ABSENT when Google returned none: not rated, never Poor. */
export interface CampaignServiceAdStrengthAd {
  ad_group_id: string;
  ad_group_name: string;
  ad_id: string;
  /** Google's ad type, verbatim (e.g. `RESPONSIVE_SEARCH_AD`). */
  ad_type: string;
  status: string;
  ad_strength?: GoogleAdStrength;
  /** Google's own suggestions for raising the rating, in its order and wording. */
  action_items: string[];
  /** Google's policy approval of the ad (lfx-v2-campaign-service#814). ABSENT when Google returned none. */
  approval_status?: GoogleAdApprovalStatus;
  /** Where Google's policy review of the ad stands (#814). ABSENT when Google returned none. */
  review_status?: GoogleAdReviewStatus;
}

/** Google's `PolicyApprovalStatus` as campaign-service passes it; a value outside the enum arrives as `UNKNOWN`. */
export type GoogleAdApprovalStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'DISAPPROVED' | 'APPROVED_LIMITED' | 'APPROVED' | 'AREA_OF_INTEREST_ONLY';

/** Google's `PolicyReviewStatus` as campaign-service passes it; a value outside the enum arrives as `UNKNOWN`. */
export type GoogleAdReviewStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'REVIEW_IN_PROGRESS' | 'REVIEWED' | 'UNDER_APPEAL' | 'ELIGIBLE_MAY_SERVE';

/** One Performance Max asset group's rating; Google returns no suggestions for these. */
export interface CampaignServiceAdStrengthAssetGroup {
  asset_group_id: string;
  asset_group_name: string;
  status: string;
  ad_strength?: GoogleAdStrength;
}

/** A live, never-persisted read of one Google campaign's Ad Strength (#7137). */
export interface CampaignServiceAdStrength {
  campaign_id: string;
  platform_campaign_id: string;
  platform: 'google-ads';
  read_at: string;
  ads: CampaignServiceAdStrengthAd[];
  asset_groups: CampaignServiceAdStrengthAssetGroup[];
  /** More than 50 ads or asset groups: the extra ones are not listed. */
  truncated: boolean;
}

/** How one Ad Strength value is shown. `needsWork` follows the ad copy rule: anything below Excellent. */
export interface AdStrengthVerdict {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  needsWork: boolean;
}

/** One rated item (ad or asset group) in a campaign summary. */
export interface AdStrengthSummaryItem {
  key: string;
  /** The ad group or asset group name, which is what an operator finds in Google Ads. */
  name: string;
  verdict: AdStrengthVerdict;
  actionItems: string[];
  /** Google's policy approval of an ad (#7398), or `null` when Google returned none (and always on an asset group). */
  approval: GoogleAdApprovalVerdict | null;
}

/** How an ad's policy approval is shown (#7398). `disapproved` ads do not serve. */
export interface GoogleAdApprovalVerdict {
  label: string;
  tone: GoogleStatusTone;
  disapproved: boolean;
}

/** The campaign-level view of a read: its weakest rating, every item, and the suggestions de-duplicated. */
export interface AdStrengthSummary {
  /** The weakest RATED item's verdict, or the neutral one when nothing is rated yet. */
  overall: AdStrengthVerdict;
  items: AdStrengthSummaryItem[];
  needsWorkCount: number;
  /** How many listed ads Google disapproved (#7398): they do not serve. */
  disapprovedCount: number;
  /**
   * The campaign's approval badge (#7398): the worst approval among its ads (Disapproved, then a limited approval,
   * then Under review, then Approved), or `null` when no ad carried one.
   */
  approval: GoogleAdApprovalVerdict | null;
  /** Every suggestion once, in first-seen order (compared trimmed and case-insensitively). */
  actionItems: string[];
  truncated: boolean;
}

/**
 * The Abandon control on an "Already created" row (#7148): idle, asking the operator to confirm,
 * sending, or showing why abandon failed (`message`).
 */
export interface CampaignAbandonControlState {
  status: 'idle' | 'confirming' | 'working' | 'error';
  message: string;
}

/** The Ad Strength panel's state on one "Already created" row. */
export interface CampaignAdStrengthPanelState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  summary: AdStrengthSummary | null;
  message: string;
}

/**
 * LinkedIn engagement over a monitor window as campaign-service sends it (lfx-v2-campaign-service#931). Every
 * field is ABSENT when LinkedIn did not report it: not measured, never 0. `reach` and `frequency` are present only
 * where the deployment reads reach. Which counts mean anything depends on the ad's format.
 */
export interface CampaignServiceLinkedInEngagement {
  video_views?: number;
  video_completions?: number;
  landing_page_clicks?: number;
  total_engagements?: number;
  /** Document ad reads to 25%; LinkedIn has no "document opened" metric. */
  document_first_quartile_completions?: number;
  document_completions?: number;
  /** LinkedIn's estimate of unique members reached. */
  reach?: number;
  /** Impressions per member reached. */
  frequency?: number;
}

/** {@link CampaignServiceLinkedInEngagement} checked and in the UI's names; a field is absent when not measured. */
export interface LinkedInEngagement {
  videoViews?: number;
  videoCompletions?: number;
  landingPageClicks?: number;
  totalEngagements?: number;
  documentReads?: number;
  documentCompletions?: number;
  reach?: number;
  frequency?: number;
}

/** One engagement column of a LinkedIn table (#7549). */
export type LinkedInEngagementColumnKey = keyof LinkedInEngagement;

/** A row an engagement table is built from: its counts, and the ad format its name states when known. */
export interface LinkedInEngagementRowSource {
  engagement?: LinkedInEngagement;
  /** Free text (the campaign name's format segment, for one); only "video" and "document" in it are read. */
  adFormat?: string;
}

/** An engagement column as a table heads it. */
export interface LinkedInEngagementColumn {
  key: LinkedInEngagementColumnKey;
  label: string;
  /** Read by screen readers after the label, e.g. what "Doc. 25%" means; empty when the label says it all. */
  srLabel: string;
}

/**
 * One LinkedIn creative's delivery over the window (lfx-v2-campaign-service#917). Counts LinkedIn did
 * not report are ABSENT, never 0; `spend` is absent when LinkedIn's value was null or would not parse.
 */
export interface CampaignServiceCreativePerformanceRow {
  /** LinkedIn's numeric creative id (the tail of `urn:li:sponsoredCreative:<id>`). */
  creative_id: string;
  impressions: number;
  clicks: number;
  /** Click-through rate in PERCENT, the account monitor rows' unit. */
  ctr: number;
  /** In the ad account's own currency, named by the read's `currency`. */
  spend?: number;
  conversions?: number;
  leads?: number;
  lead_form_opens?: number;
  /** lfx-v2-campaign-service#931: the creative's engagement counts, reach and frequency; ABSENT when nothing was measured or on an older campaign-service. */
  engagement?: CampaignServiceLinkedInEngagement;
}

/**
 * campaign-service's `get-campaign-creative-performance` (lfx-v2-campaign-service#917): one LinkedIn
 * campaign's performance per creative over the trailing `days`. A creative that did not deliver is
 * absent (LinkedIn omits it).
 */
export interface CampaignServiceCreativePerformance {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  days: number;
  window_start: string;
  window_end: string;
  /** ISO 4217 code of `spend`; absent when the ad account's currency could not be read. */
  currency?: string;
  read_at: string;
  creatives: CampaignServiceCreativePerformanceRow[];
}

/** One row of the creative table, every figure already as display text. */
export interface CreativePerformanceTableRow {
  creativeId: string;
  impressions: string;
  clicks: string;
  ctr: string;
  /** "Not measured" when LinkedIn reported no spend, never 0. */
  spend: string;
  conversions: string;
  leads: string;
  /** #7549: one text per column of the table's `engagementColumns`, in order. */
  engagement: string[];
}

/** The creative table for one campaign: its rows plus what they cover. */
export interface CreativePerformanceTable {
  rows: CreativePerformanceTableRow[];
  /** #7549: the engagement columns shown, by the creatives' format; empty when campaign-service sent none. */
  engagementColumns: LinkedInEngagementColumn[];
  /** "Spend (EUR)", or "Spend (currency not reported)". */
  spendLabel: string;
  /** "1 Dec – 30 Dec 2026 (UTC)" style caption of the window read. */
  windowLabel: string;
}

/**
 * The creative table's state on one Optimize-tab LinkedIn row. `unavailable` is a deployment whose
 * campaign-service does not serve the read yet: the panel says so quietly and offers no button.
 */
export interface CampaignCreativePerformancePanelState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  table: CreativePerformanceTable | null;
  message: string;
}

/**
 * One conversion rule's results for a LinkedIn campaign over the window (lfx-v2-campaign-service#938).
 * A figure LinkedIn did not report is ABSENT, never 0; `rule_name` is absent when it could not be resolved.
 */
export interface CampaignServiceConversionRuleRow {
  /** LinkedIn's numeric conversion rule id (the tail of `urn:lla:llaPartnerConversion:<id>`). */
  rule_id: string;
  rule_name?: string;
  /** Post-click and post-view together. */
  conversions?: number;
  post_click_conversions?: number;
  post_view_conversions?: number;
  /** In the ad account's own currency, named by the read's `currency`. */
  conversion_value?: number;
}

/**
 * campaign-service's `get-campaign-conversion-performance` (lfx-v2-campaign-service#938): one LinkedIn
 * campaign's conversions per conversion rule over the trailing `days`. A rule with nothing to report is
 * absent (LinkedIn omits it).
 */
export interface CampaignServiceConversionPerformance {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  days: number;
  window_start: string;
  window_end: string;
  /** ISO 4217 code of `conversion_value`; absent when the ad account's currency could not be read. */
  currency?: string;
  read_at: string;
  conversion_rules: CampaignServiceConversionRuleRow[];
}

/** One row of the conversions-by-rule table, every figure already as display text. */
export interface ConversionPerformanceTableRow {
  ruleId: string;
  /** The rule's name, or "Rule <id>" when campaign-service could not resolve it. */
  rule: string;
  conversions: string;
  postClick: string;
  postView: string;
  /** "Not measured" when LinkedIn reported no value, never 0. */
  value: string;
}

/** The conversions-by-rule table for one campaign: its rows plus what they cover. */
export interface ConversionPerformanceTable {
  rows: ConversionPerformanceTableRow[];
  /** "Value (EUR)", or "Value (currency not reported)". */
  valueLabel: string;
  /** "1 Dec – 30 Dec 2026 (UTC)" style caption of the window read. */
  windowLabel: string;
}

/**
 * The sentences one per-campaign performance read (LinkedIn's creative and conversions-by-rule tables, Google's
 * conversions-by-action table, Meta's daily table) shows when it fails: its copy, and its not-served code if it has one.
 */
export interface PerCampaignPerformanceReadCopy {
  /** The BFF's not-served code; absent on a read every deployment serves (Meta's daily table, #7965). */
  notServedCode?: string;
  unavailable: string;
  errors: Readonly<Record<number, string>>;
  fallback: string;
  conflictFallback: string;
}

/**
 * The conversions-by-rule table's state on one Optimize-tab LinkedIn row. `unavailable` is a deployment
 * whose campaign-service does not serve the read yet: the panel says so quietly and offers no button.
 */
export interface CampaignConversionPerformancePanelState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  table: ConversionPerformanceTable | null;
  message: string;
}

/**
 * One conversion action's results for a Google Ads campaign over the window (lfx-v2-campaign-service#952).
 * `conversion_action_name` is absent when Google returned none.
 */
export interface CampaignServiceConversionActionRow {
  /** Google's numeric conversion action id. */
  conversion_action_id: string;
  conversion_action_name?: string;
  /** The conversions Google counts toward bidding; fractional under data-driven attribution. */
  conversions: number;
  /** Every conversion, including ones not counted in `conversions`. */
  all_conversions: number;
  /** In the Google Ads customer's own currency, named by the read's `currency`. */
  conversions_value: number;
}

/**
 * campaign-service's `get-campaign-conversions-by-action` (lfx-v2-campaign-service#952): one Google Ads
 * campaign's conversions per conversion action over the trailing `days`, plus its view-through conversions,
 * which Google reports for the campaign only. An action with nothing to report is absent.
 */
export interface CampaignServiceConversionsByAction {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  days: number;
  window_start: string;
  window_end: string;
  /** ISO 4217 code of `conversions_value`; absent when Google did not name one consistently. */
  currency?: string;
  read_at: string;
  view_through_conversions: number;
  actions: CampaignServiceConversionActionRow[];
  /** True when the campaign had more than 100 actions; `actions` holds the first 100 by conversions. */
  truncated: boolean;
}

/** One row of the Google conversions-by-action table, every figure already as display text. */
export interface GoogleConversionsByActionTableRow {
  actionId: string;
  /** The action's name, or "Conversion action <id>" when Google returned none. */
  action: string;
  conversions: string;
  allConversions: string;
  /** "Not reported" when the figure was not a usable number. */
  value: string;
}

/** The Google conversions-by-action table for one campaign: its rows plus what they cover. */
export interface GoogleConversionsByActionTable {
  rows: GoogleConversionsByActionTableRow[];
  /** "Value (USD)", or "Value (currency not reported)". */
  valueLabel: string;
  /** "1 Dec – 30 Dec 2026 (UTC)" style caption of the window read. */
  windowLabel: string;
  /** The campaign's view-through conversions as display text: Google does not split them by action. */
  viewThrough: string;
  truncated: boolean;
}

/**
 * The conversions-by-action table's state on one Optimize-tab Google row. `unavailable` is a deployment
 * whose campaign-service does not serve the read yet: the panel says so quietly and offers no button.
 */
export interface CampaignGoogleConversionsByActionPanelState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  table: GoogleConversionsByActionTable | null;
  message: string;
}

/**
 * One row of campaign-service's `get-campaign-search-terms` (lfx-v2-campaign-service#935): a query that
 * triggered the campaign's ads in one ad group over the window.
 */
export interface CampaignServiceSearchTermRow {
  search_term: string;
  ad_group_id: string;
  /** Google's targeting status: ADDED, EXCLUDED, ADDED_EXCLUDED, NONE or UNKNOWN. */
  status: string;
  /** Already a targeted keyword. */
  added: boolean;
  /** Already matches a negative keyword: adding it again changes nothing. */
  excluded: boolean;
  impressions: number;
  clicks: number;
  /** In micro-units of the customer's own currency, named by the read's `currency`. */
  cost_micros: number;
  /** Fractional under data-driven attribution. */
  conversions: number;
}

/**
 * campaign-service's `get-campaign-search-terms` (lfx-v2-campaign-service#935): one Google Ads campaign's
 * search terms over the trailing `days`, at most 200 by impressions.
 */
export interface CampaignServiceSearchTerms {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  days: number;
  window_start: string;
  window_end: string;
  /** ISO 4217 code of `cost_micros`; absent when Google did not name one consistently. */
  currency?: string;
  read_at: string;
  terms: CampaignServiceSearchTermRow[];
  /** More terms than `terms` holds were read. */
  truncated: boolean;
}

/** Whether, and why not, a search term can be added as a negative keyword from its row. */
export type GoogleSearchTermNegativeState = 'available' | 'excluded' | 'unsendable';

/** One row of the search terms table, every figure already as display text. */
export interface GoogleSearchTermsTableRow {
  /** Unique in the table: the ad group and the term. */
  key: string;
  searchTerm: string;
  /** The term as a negative keyword would be sent (spaces collapsed); `''` when it cannot be sent. */
  negativeText: string;
  status: string;
  impressions: string;
  clicks: string;
  cost: string;
  conversions: string;
  negative: GoogleSearchTermNegativeState;
  /** Already a targeted keyword: an Exact negative for it stops that keyword serving for this search. */
  added: boolean;
  /** Why the term cannot be sent as a negative keyword, for `unsendable`. */
  unsendableReason: string;
}

/** The search terms table for one campaign. */
export interface GoogleSearchTermsTable {
  rows: GoogleSearchTermsTableRow[];
  /** "Cost (USD)", or "Cost (currency not reported)". */
  costLabel: string;
  /** "20 Nov – 19 Dec 2026 (UTC)" style caption of the window read. */
  windowLabel: string;
  truncated: boolean;
}

/**
 * The search terms panel's state on one Optimize-tab Google Ads row. `unavailable` is a deployment whose
 * campaign-service does not serve the read yet: the panel says so quietly and offers no button.
 */
export interface CampaignGoogleSearchTermsPanelState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  table: GoogleSearchTermsTable | null;
  message: string;
  /**
   * The newest negative-keyword outcome sequence number when the read on screen began: outcomes up to it are
   * superseded by the read, so only later ones change a row. Absent (0) before a read.
   */
  readAfterSeq?: number;
}

/** One search terms table row with its "Add as negative" action, as the panel renders it. */
export interface GoogleSearchTermsDisplayRow extends GoogleSearchTermsTableRow {
  action: GoogleSearchTermNegativeAction;
}

/** The "Add as negative" action of one search terms row, from the negative-keyword request state. */
export interface GoogleSearchTermNegativeAction {
  /** `none`: no button (already excluded or unsendable); `busy`: a write of the campaign is out. */
  state: 'none' | 'available' | 'busy' | 'negative';
  /** This term is in the request in flight. */
  sending: boolean;
  /** The last outcome's label ("Added", "Not confirmed"…), `''` before one. */
  outcomeLabel: string;
  outcomeDetail: string;
  outcomeTone: 'none' | 'warning' | 'error';
}

/** One campaign's measurement, as campaign-service reports it. */
export interface CampaignServiceCampaignMetrics {
  campaign_id: string;
  platform_campaign_id: string;
  window: CampaignMetricsWindow;
  /** Impressions over the window on an ad platform; opens to date on the email channel. */
  impressions: number;
  clicks: number;
  /**
   * Cost in MICRO-UNITS of the ad ACCOUNT's own currency: on LinkedIn its `costInLocalCurrency`, named
   * in `currency` (lfx-v2-campaign-service#825); on Google Ads, Meta, Microsoft, Reddit (its report's
   * "microcurrency") and X (`billed_charge_local_micro`), unnamed. campaign-service performs no FX conversion, so these must never be
   * summed across platforms: the result would carry no currency and no meaning. Always 0 on the
   * email channel, which bills no per-send cost; do not blend that 0 into a cross-channel CPA.
   */
  cost_micros: number;
  /** Clicks/Impressions, 0 when impressions is 0. */
  ctr: number;
  /**
   * Conversions attributed to this campaign over the window.
   *
   * FRACTIONAL, and deliberately not an integer: Google Ads and Microsoft both type this as a
   * double and credit PARTIAL conversions under data-driven, position-based and offline
   * attribution, so 0.4 of a conversion is a real value. Do not round it, and in particular do
   * not treat a value below 1 as zero.
   *
   * ABSENT means "not measured here", which is NOT a measured 0. X and the email channel never
   * report a campaign-level conversion count; Meta and Reddit report one only for a conversions
   * campaign campaign-service created, while their deployment flag is on
   * (lfx-v2-campaign-service#550, #860); and Microsoft omits it whenever the ConversionsQualified
   * column is missing or any row's cell is blank — that column is only populated for accounts
   * wired for Universal Event Tracking, and a partial column summed as though it were complete
   * would understate the campaign. So a consumer must not render an
   * absent value as zero or fold it into a conversion total.
   *
   * Present ONLY when `conversions_status` is `reported` (lfx-v2-campaign-service#452). Read the
   * status for WHY it is absent, never the absence itself.
   */
  conversions?: number;
  /**
   * Why `conversions` is or is not there (required upstream since lfx-v2-campaign-service#452):
   * `reported` (a complete measurement, the only status with a total), `unavailable` (the channel or
   * this account reports none), `incomplete` (part of the window came back without it), or
   * `no_conversions` (a zero-click window with no conversion reported, and no total). OPTIONAL here
   * because an older campaign-service sends none, and that case keeps the previous behaviour.
   */
  conversions_status?: CampaignConversionsStatus;
  /**
   * Summed value of the conversions over the window, in WHOLE units of the ad account's own currency
   * (not micros), which the read does not name. Present only when `conversions_status` is `reported`,
   * and today only on Google Ads. ABSENT means "not measured here", never a measured 0.
   */
  conversion_value?: number;
  /**
   * Return on ad spend: `conversion_value` over cost in the same currency, a dimensionless RATIO (2.41
   * means 2.41 per unit spent). ABSENT when that division is not a measurement (no value, no spend);
   * a present 0 is a real measurement (spent, earned no value). Never render absent as 0.
   */
  roas?: number;
  /**
   * LinkedIn only (#825): the ISO 4217 code `cost_micros` is in. ABSENT on every other channel, and on
   * LinkedIn when the account's currency could not be read; absence says nothing about the currency.
   */
  currency?: string;
  /**
   * On-Facebook leads over the window: Meta, for a campaign created with an Instant Form, while
   * META_EXTENDED_METRICS_ENABLED is on (lfx-v2-campaign-service#987); LinkedIn, lead gen form submissions (#820).
   * ABSENT when not measured; a present 0 is a measured zero.
   */
  leads?: number;
  /** Meta only (#987, same flag): landing page views over the window. ABSENT when Meta lists none, never a measured 0. */
  landing_page_views?: number;
  /*
   * Reddit Ads only (lfx-v2-campaign-service#871, while REDDIT_EXTENDED_METRICS_ENABLED is on), except that
   * Meta also sends its own estimates as `reach` and `frequency` (#987, META_EXTENDED_METRICS_ENABLED). Every
   * one is OPTIONAL and ABSENT when not measured, never a measured 0. `reach` and `frequency` are
   * present only when Reddit's report was a single row for the window (unique users do not add up
   * across rows); `frequency` is Reddit's own figure, never impressions over reach. The rest are sums
   * over the report rows, absent when any row lacked the value.
   */
  /** Unique users who saw the ad over the window (REACH). */
  reach?: number;
  /** Average times each user saw the ad over the window (FREQUENCY), as Reddit reports it; on Meta, Meta's own estimate. */
  frequency?: number;
  /** Engaged clicks, such as RSVPs (ENGAGED_CLICK). */
  engaged_clicks?: number;
  /** Times the video began playing (VIDEO_STARTED). */
  video_started?: number;
  /** Times at least 3 seconds of the video played (VIDEO_WATCHED_3_SECONDS). */
  video_watched_3_seconds?: number;
  /** Times at least 25% of the video played. */
  video_watched_25_percent?: number;
  /** Times at least 50% of the video played. */
  video_watched_50_percent?: number;
  /** Times at least 75% of the video played. */
  video_watched_75_percent?: number;
  /** Times the whole video was watched. */
  video_watched_100_percent?: number;
  email?: CampaignServiceEmailMetrics;
}

/** Spend against the flight-prorated plan, for ONE campaign. Never total or average across rows. */
export interface CampaignServicePacing {
  /**
   * Spend as a percentage of what this campaign should have spent BY NOW.
   *
   * ABSENT when pacing is not computable — never zero-filled, because 0% is a claim about spend.
   * Read `label === 'unknown'` for that case rather than defaulting this to 0.
   */
  pct?: number;
  label: CampaignServicePacingLabel;
}

/**
 * One campaign's slot in a brief-wide metrics read.
 *
 * Every campaign on the brief gets a row, INCLUDING ones that could not be read — that is the
 * point of the type. `metrics` is present if and only if `status === 'ok'`, and absent otherwise
 * rather than zero-filled, so a consumer can tell "measured zero" from "could not measure". A
 * zero-filled row is the exact substitution that turns a failed read into a performance result.
 */
export interface BriefMetricsRow {
  campaign_id: string;
  /**
   * `string`, not `CampaignPlatform`: upstream's platform enum includes `hubspot` (the email
   * channel) alongside the six ad channels, and `CampaignPlatform` has no member for it. The
   * union would be wrong here rather than merely loose.
   */
  platform: string;
  status: BriefMetricsRowStatus;
  /** Present if and ONLY if `status` is `ok`. Never zero-filled — a zero is a claim. */
  metrics?: CampaignServiceCampaignMetrics;
  /** Why this row carries no measurement, in consumer-safe wording. Absent when `status` is `ok`. */
  reason?: string;
  /** Absent unless `status` is `ok`. On an `ok` row it is always present. */
  pacing?: CampaignServicePacing;
}

/**
 * How urgently an action item wants attention.
 *
 * Deliberately TWO members where the four BFF siblings (`ActionPriority`, `MetaActionPriority`,
 * `LinkedInActionPriority`, `RedditActionPriority`) carry three: campaign-service emits only
 * HIGH and MED, so a `'LOW'` here would declare a value the endpoint cannot return. Named rather
 * than inlined so the narrowing reads as intentional instead of as an omission.
 */
export type BriefMetricsActionPriority = 'HIGH' | 'MED';

/**
 * The stable rule tokens campaign-service's brief rule engine emits
 * (`internal/service/rules/actions.go`, `Evaluate`).
 *
 * Closed here because the Optimize tab maps each one to the control that resolves it
 * (`CAMPAIGN_ACTION_RULE_LEVERS`), and a `Record` over this union is what makes that mapping
 * exhaustive at compile time. The WIRE is not closed: a token added upstream later still arrives,
 * so every consumer that reads `rule` off a response must treat an unlisted value as unknown
 * rather than trusting this union (see `campaignActionRuleLever`).
 */
export type BriefMetricsActionRule = 'zero_delivery' | 'underspending' | 'budget_constrained' | 'low_ctr' | 'no_conversions';

/**
 * One thing an operator should look at, derived by campaign-service from the readable rows.
 *
 * `rule` is a STABLE TOKEN — group, filter or link on it. `issue` and `action` are for humans and
 * may be reworded, so keying on that prose would break silently when it is.
 *
 * Distinct from the BFF's own `CampaignActionItem`, which four platform services derive
 * independently and which disagree with each other and with this one on CTR thresholds,
 * impression floors and how paused campaigns are treated. This is the single-source version.
 */
export interface BriefMetricsActionItem {
  rule: BriefMetricsActionRule;
  priority: BriefMetricsActionPriority;
  campaign_id: string;
  /** `string` for the same reason as `BriefMetricsRow.platform` — `hubspot` is in scope. */
  platform: string;
  issue: string;
  action: string;
}

/**
 * The Optimize tab control that resolves a monitor finding.
 *
 * - `budget`: the row's budget editor, opened and focused, never submitted on the operator's behalf.
 * - `pause_resume`: the row's pause/resume toggle, through the same method and guards as the row.
 * - `keywords`: the keyword actions (pause/remove per keyword) of the campaign's platform, Google Ads or Microsoft Advertising.
 * - `none`: nothing in LFX One resolves it; the finding is shown with its advice only.
 */
export type CampaignOptimizeLever = 'budget' | 'pause_resume' | 'keywords' | 'none';

/** A lever that maps to an actual control, i.e. every `CampaignOptimizeLever` except `none`. */
export type CampaignOptimizeControlLever = Exclude<CampaignOptimizeLever, 'none'>;

/**
 * One monitor finding as the Optimize tab renders it: the rule engine's item joined to the brief
 * campaign row it is about, with the one lever that resolves it already decided.
 */
export interface CampaignOptimizeFinding {
  /** Unique within a read: a rule fires at most once per campaign. */
  key: string;
  item: BriefMetricsActionItem;
  /** The row the item is about, or `null` when the campaign is not in the loaded list. */
  row: CampaignRow | null;
  /** The row's campaign name, or a neutral placeholder when the row is not in the list. */
  campaignName: string;
  /** The platform's display label, or the raw token when this UI does not know it. */
  platformLabel: string;
  /** `none` whenever the rule has no lever, the platform does not support it, or there is no row. */
  lever: CampaignOptimizeLever;
  /** Visible text of the lever's button, `''` when `lever` is `none`. */
  leverLabel: string;
  /** Accessible name of the lever's button: the visible text plus the campaign it acts on. */
  leverAriaLabel: string;
  /** Why the lever cannot be used right now (the row control's own reason), or `''`. */
  leverBlockedReason: string;
}

/**
 * A brief-wide metrics read: `GET /projects/{projectId}/briefs/{briefId}/metrics`.
 *
 * There is deliberately NO cross-channel cost total — see `cost_micros`. Impressions and clicks
 * are unitless and could be summed, but campaign-service leaves that to the consumer alongside
 * `ok_count` rather than presenting a whole-brief figure the row set may not support.
 */
export interface BriefMetrics {
  brief_id: string;
  /**
   * The window REQUESTED for this read. Per-platform defaults still apply when it is omitted, so
   * an individual row may cover a NARROWER window than this — each row's own `metrics.window`
   * records what that row actually covers.
   */
  window: CampaignMetricsWindow;
  /** One row per campaign on the brief, in a stable order. Includes rows that could not be read. */
  rows: BriefMetricsRow[];
  /**
   * How many rows carry a measurement. Compare against `rows.length` before presenting ANY
   * cross-campaign total — a total over 2 of 6 campaigns is not the brief's performance.
   */
  ok_count: number;
  /**
   * What an operator should look at, derived from the READABLE rows.
   *
   * Empty means nothing was flagged among those rows. It is NOT a claim that every row was
   * readable — unreadable rows raise no items — so check `ok_count` against `rows.length` before
   * rendering an empty list as an all-clear.
   */
  action_items: BriefMetricsActionItem[];
}

/**
 * The event-lifecycle stage an email belongs to, as campaign-service enumerates it.
 *
 * Closed because brief STORAGE declares it closed. A stage is part of a brief's identity, so
 * `find-brief` enums it, `BriefInput` enums it, and the column carries a CHECK -- a value outside
 * this list writes a row no lookup can name.
 *
 * `generate-email-copy` is deliberately the OPPOSITE and is not what this type constrains: its
 * `stage` is free text, and `emailstage.Resolve` falls back to Registration Push under a 200
 * rather than erroring, so copy generation is never blocked by a misspelling. Do not expect a 400
 * from that endpoint -- it does not produce one.
 *
 * Derived from `CAMPAIGN_EMAIL_STAGES` rather than restated, so the runtime list that validates a
 * wire value and the type that describes it cannot drift apart.
 */
export type CampaignEmailStage = (typeof CAMPAIGN_EMAIL_STAGES)[number];

/**
 * A stage on the SURVEY surface. Derived from `CAMPAIGN_SURVEY_STAGES` for the same reason
 * `CampaignEmailStage` is derived from its list: the runtime value that goes on the wire and the
 * type that describes it cannot then drift apart.
 */
export type CampaignSurveyStage = (typeof CAMPAIGN_SURVEY_STAGES)[number];

/**
 * A stage on any send surface. The wire field is one column upstream, so the places that merely
 * carry a stage — the brief payload, the copy request — take this union, while the places that
 * OFFER a choice take the surface's own list.
 */
export type CampaignSendStage = CampaignEmailStage | CampaignSurveyStage | CampaignNewsletterStage;

/** A stage on the NEWSLETTER surface: one issue of a brand's recurring newsletter. */
export type CampaignNewsletterStage = (typeof CAMPAIGN_NEWSLETTER_STAGES)[number];

/**
 * Requests a differently-styled draft of the same stage's copy from `generate-email-copy` --
 * currently just `'urgency-fomo'`, an urgency/FOMO-forward structure instead of the stage's normal
 * copy. Free text upstream, same lenient-fallback shape as `CampaignEmailStage`: an unrecognised
 * or absent value produces the normal stage-based copy under a 200 rather than an error.
 *
 * Derived from `CAMPAIGN_EMAIL_VARIANTS` rather than restated, so the UI's selector and this type
 * cannot drift apart.
 */
export type CampaignEmailVariant = (typeof CAMPAIGN_EMAIL_VARIANTS)[number];

/**
 * Narrows which of a `generate-email-copy` draft's content blocks are relevant to a named
 * audience -- `'developer'`, `'business-decision-maker'`, `'alumni'` or `'prospect'`.
 *
 * Orthogonal to `CampaignEmailVariant`: variant restyles the whole draft's framing, segment
 * narrows which blocks within that draft matter to this audience. Both may be set together,
 * either alone, or neither. Same free-text, lenient-fallback shape as `CampaignEmailStage` and
 * `CampaignEmailVariant`: an unrecognised or absent value produces the normal stage-based copy
 * under a 200 rather than an error.
 *
 * Derived from `CAMPAIGN_EMAIL_SEGMENTS` rather than restated, so the UI's selector and this type
 * cannot drift apart.
 */
export type CampaignEmailSegment = (typeof CAMPAIGN_EMAIL_SEGMENTS)[number];

/**
 * One selectable email type.
 *
 * The TYPE is what an operator recognises ("Thank You + Survey"); the STAGE is what
 * campaign-service generates from. Several types map to one stage -- a CFP launch and a
 * co-located CFP reminder are both CFP Launch -- which is why these are two fields rather than
 * one. `keywords` rank clone templates (#1942); they live here so the taxonomy has a single home.
 */
export interface CampaignEmailTypeOption {
  id: string;
  label: string;
  stage: CampaignEmailStage;
  keywords: readonly string[];
}

/**
 * What the operator picks on the survey surface. Structurally the same as
 * `CampaignEmailTypeOption` but carrying a survey stage, so the two cannot be assigned to each
 * other by accident -- the stage is what upstream keys the brief on.
 */
export interface CampaignSurveyTypeOption {
  id: string;
  label: string;
  stage: CampaignSurveyStage;
  keywords: readonly string[];
}

/** What the newsletter surface's type picker offers. Same shape as the email and survey options. */
export interface CampaignNewsletterTypeOption {
  id: string;
  label: string;
  stage: CampaignNewsletterStage;
  keywords: readonly string[];
}

// ---------------------------------------------------------------------------
// Audience Builder
// ---------------------------------------------------------------------------

/**
 * Why an already-existing HubSpot list qualifies a contact for this event's audience.
 *
 * Seven of these nine are real classifications the discovery pass assigns; `last_sent` and
 * `added` are provenance buckets that never come out of the classifier — `last_sent` marks a
 * list recovered from a prior send that matched none of the signals, and `added` marks a list
 * the operator attached by hand through the typeahead. They share the union because the grid
 * renders all nine identically and a card carries exactly one of them.
 *
 * `uncertain` is a first-class member, not an error state. A list that references the event but
 * whose `filterBranch` does not commit to a signal MUST surface for review rather than being
 * dropped or guessed into a bucket — the whole point of the review step is that a
 * wrongly-classified list silently changes who gets an email.
 */
export type AudienceSignal =
  | 'last_sent'
  | 'event_registration'
  | 'event_speakers'
  | 'project_opt_in'
  | 'lf_newsletter_opt_in'
  | 'education_enrollment'
  | 'page_view'
  | 'uncertain'
  | 'added';

/**
 * Which edition(s) of a recurring event a speaker list covers.
 *
 * Only meaningful when the signal is `event_speakers`. Speakers are scoped by edition because
 * the three groups are targeted differently — a "thanks for speaking" email goes to past
 * speakers, a logistics email to current ones — so they are three independently selectable rows
 * rather than one bucket.
 *
 * `current_past` is the safe default for a list whose scope cannot be determined: it is a
 * superset of either narrow scope, so treating an unknown list as covering both risks including
 * a contact rather than silently excluding one.
 */
export type AudienceSpeakerScope = 'current' | 'past' | 'current_past';

/**
 * An existing HubSpot list the discovery pass found and classified.
 *
 * `listType` carries HubSpot's own `processingType` (DYNAMIC | MANUAL | SNAPSHOT) verbatim and is
 * empty for a list that was never fetched — it is a real field, not a derived label, and it
 * matters at review time because a MANUAL list's membership is frozen and will not pick up
 * contacts who register after it was built.
 *
 * `size` is optional rather than defaulted to 0: HubSpot omits it on some search results, and a
 * displayed "0 contacts" for a list that simply did not report its size is a lie an operator
 * would act on.
 */
export interface AudienceDiscoveredList {
  listId: string;
  name: string;
  signal: AudienceSignal;
  size?: number;
  /** Why the classifier put this list in this bucket — shown verbatim on the card. */
  reason: string;
  /** HubSpot `processingType`, verbatim. Empty when the list was not inspected. */
  listType: string;
  /** Only set when `signal === 'event_speakers'`. */
  scope?: AudienceSpeakerScope;
  hubspotUrl: string;
}

/** The three sections the review grid sorts its signals into. */
export type AudienceSignalGroupId = 'event' | 'opt_ins' | 'other';

/** One section of the review grid: a heading over the signals that belong together. */
export interface AudienceSignalGroup {
  id: AudienceSignalGroupId;
  label: string;
  description: string;
  signals: readonly AudienceSignal[];
}

/** One bucket in the review grid: a signal plus the lists classified into it. */
export interface AudienceCardBucket {
  signal: AudienceSignal;
  label: string;
  description: string;
  /** Tailwind border-color class for the bucket's left accent. */
  accentClass: string;
  lists: AudienceDiscoveredList[];
}

/**
 * How a suppression list was found, which is also its order in the UI.
 *
 * `current_registrants` comes first (the edition's own registrants are the exclusion a
 * registration push most needs), then `event_specific` (carried over from a prior edition),
 * `brand`, and `standard`: the portfolio-wide hygiene lists, shown as one entry because they are
 * applied through the project's one shared standard suppression list.
 */
export type AudienceSuppressionCategory = 'standard' | 'brand' | 'event_specific' | 'current_registrants';

export interface AudienceSuppressionList {
  /** Stable key for the category that resolved this list (e.g. `lf_events_gdpr`). */
  key: string;
  label: string;
  listId: string;
  name: string;
  size?: number;
  category: AudienceSuppressionCategory;
  hubspotUrl: string;
  /**
   * The list does not exist yet: attach or compose creates it by name when the row is applied.
   * Only the `current_registrants` row sets it, and such a row has an empty `listId`.
   */
  willCreate?: boolean;
}

/**
 * The suppression rows for a scope, and the project's standing standard suppression list when it
 * already exists. `standardList` is absent until the first attach or compose that applies every
 * resolved standard row creates it, so its absence is how the tab knows that write will CREATE it.
 */
export interface AudienceSuppressionListsResult {
  lists: AudienceSuppressionList[];
  standardList?: AudienceComposedList;
}

/**
 * A list referenced by a past send, resolved to something displayable.
 *
 * `missing: true` means the recovery path failed and the list is genuinely gone or unmatchable —
 * NOT merely that the id 404'd. A send's `to.contactLists` freezes the list id attached at send
 * time, and HubSpot carries a rebuilt list forward under a new v3 id while the old one keeps
 * resolving only through the legacy v1 endpoint, so a 404 alone is not evidence of deletion.
 * `resolvedFromLegacyId` records the original frozen id when that recovery succeeded.
 */
export interface AudienceListBrief {
  listId: string;
  name: string;
  size?: number;
  missing: boolean;
  /**
   * The read of this list failed (a throttle, a timeout), so whether it exists is unknown. Never
   * true together with `missing`. A list in this state is not reused automatically.
   */
  unresolved?: boolean;
  resolvedFromLegacyId?: string;
  /** Deep link to the list in HubSpot; absent when the list no longer resolves. */
  hubspotUrl?: string;
}

/**
 * A list returned by the manual typeahead.
 *
 * Deliberately not `AudienceListBrief`: that shape carries `missing` and `resolvedFromLegacyId`,
 * which only mean something for a list referenced by a past send. A search result is a list that
 * demonstrably exists right now, so those fields would be dead weight the UI has to ignore.
 */
export interface AudienceListSearchResult {
  listId: string;
  name: string;
  size?: number;
  hubspotUrl: string;
}

/** A past marketing email for this event, with its recipient lists resolved. */
export interface AudienceLastSentEmail {
  emailId: string;
  emailName: string;
  /** ISO timestamp; HubSpot's `publishDate`, falling back to `updatedAt`. */
  sentAt: string;
  hubspotUrl: string;
  includedLists: AudienceListBrief[];
  suppressionLists: AudienceListBrief[];
  /**
   * True when this email's list selection could not be read. Both arrays are then empty because
   * they are UNKNOWN, not because the send targeted nothing — without this the two cases have the
   * identical shape, and an outage reads as verified precedent for the operator's own selection.
   */
  listsUnavailable?: boolean;
  subject?: string;
  /** Why this send is listed — a brand-only row is weaker precedent than one named for the event. */
  matchReason?: AudienceLastSentMatchReason;
  /**
   * Brand newsletters only, on the newest issue: the brand site or blog that issue links to, where
   * the next issue's offers and news are found.
   */
  sourceUrl?: string;
  /**
   * Brand newsletters only, on the newest issue: the image that issue opens with, which the next
   * issue keeps unless it supplies its own (`HubSpotStagingConfig.heroAssetId` / `heroImageUrl`).
   */
  headerImage?: AudienceHeaderImage;
  /**
   * Brand newsletters only, on the newest issue: the images in that issue's content, between its
   * header and footer, in reading order. Each is an image slot the next issue keeps or fills
   * (`HubSpotCampaignCreateRequest.bodyImages`); `position` says where in the copy its slot line goes.
   */
  bodyImages?: AudienceContentImage[];
}

/** The image a sent email opens with, as campaign-service read it from the email's draft. */
export interface AudienceHeaderImage {
  /** Where HubSpot hosts the image. */
  src: string;
  alt?: string;
  /** Where the image links, when it does. */
  link?: string;
}

/**
 * An image in a sent newsletter's content, as campaign-service read it from the email's draft:
 * image slot N is the Nth of these in reading order.
 */
export interface AudienceContentImage extends AudienceHeaderImage {
  /**
   * How far through the issue's content the image sat, 0 (before any block) to 1 (after all of
   * them): the share of the content blocks above it, as campaign-service reports it. The next
   * issue's copy gets the slot line at the matching share of its own sections.
   */
  position: number;
}

/** The hero fields of a staging config a newsletter's header choice fills (`newsletterHeaderStagingConfig`). */
export type NewsletterHeaderStagingConfig = Pick<HubSpotCampaignCreateRequest, 'heroAssetId' | 'heroImageUrl' | 'heroLinkUrl' | 'heroImageAlt'>;

/** The `bodyImages` field of a staging config a newsletter's image-slot choices fill (`newsletterBodyImagesStagingConfig`). */
export type NewsletterBodyImagesStagingConfig = Pick<HubSpotCampaignCreateRequest, 'bodyImages'>;

/**
 * What the BFF learned about a staged email's STORED brief for a create (`CampaignServiceClient.newsletterBriefNoteLinks`):
 * the addresses a newsletter's notes carry, and whether the brief was READ as a newsletter. `newsletter` is false for a read
 * that failed: such a brief may be a newsletter, so its links are judged by an empty notes list (nothing vouched for), but
 * nothing a newsletter alone may send (its image slots, its subject-only A/B test) is let through on a guess.
 */
export interface NewsletterBriefNoteLinks {
  links: string[];
  newsletter: boolean;
  /**
   * True when the brief could not be read (not found, unreadable, or the read failed), so whether it is a newsletter's
   * is unknown rather than known to be no. A create that carries newsletter-only settings is then refused rather than
   * staged without them: see `CampaignController.emailNoteLinksToVouch`.
   */
  unconfirmed: boolean;
}

/** One image slot as the newsletter images control mounts it: its number, the previous issue's image there, and the notes link offered for it. */
export interface NewsletterBodyImageSlotInput {
  slot: number;
  previous: AudienceContentImage | null;
  noteLink: string;
  /** The slot's choice to restore when the control mounts again for the same brief; null for none. */
  restore: NewsletterBodyImageChoice | null;
}

/** How a newsletter issue's header image is chosen on Implement: `keep` the previous issue's, `upload` a file, or `link` to a hosted image. */
export type NewsletterHeaderImageMode = 'keep' | 'upload' | 'link';

/**
 * The header-image choice the newsletter header control reports, already normalised for the
 * staging payload: `assetId` is set for `upload` once the file is stored, `imageUrl` for `link`
 * (a Google Drive share link already turned into its download form), and `ready` says whether a
 * stage may proceed with it (`keep` always; the others once they name an image).
 *
 * `previewUrl` and `previewName` are for the email preview, not the payload: the picture the
 * operator's browser may load for the choice (the previous header on a HubSpot host, an uploaded
 * file as a local `blob:` URL, a link on a trusted host; `''` otherwise) and what to call it when
 * it is named rather than loaded (the previous header's label, the file name, the link's host).
 */
export interface NewsletterHeaderImageChoice {
  mode: NewsletterHeaderImageMode;
  assetId: string;
  imageUrl: string;
  alt: string;
  link: string;
  ready: boolean;
  previewUrl: string;
  previewName: string;
}

/**
 * How one of a newsletter issue's image slots is filled on Implement: `keep` the previous issue's
 * image in it, `notes` an image link found in the issue's notes, `upload` a file, or `link` a pasted
 * image address.
 */
export type NewsletterBodyImageMode = 'keep' | 'notes' | 'upload' | 'link';

/**
 * One image slot's choice, as the newsletter body-images control reports it: the same shape as
 * `NewsletterHeaderImageChoice`, for the slot numbered `slot` (1-based, the order of the previous
 * issue's images and of the `[Image N]` lines in the copy). `assetId` is set for `upload` once the
 * file is stored, `imageUrl` for `notes` and `link` (a Google Drive share link already in its
 * download form), and `ready` says whether a stage may proceed with it. `previous` is the previous
 * issue's image in this slot, when it had one, so the control can show what `keep` keeps.
 */
export interface NewsletterBodyImageChoice {
  slot: number;
  mode: NewsletterBodyImageMode;
  assetId: string;
  imageUrl: string;
  alt: string;
  link: string;
  ready: boolean;
  previewUrl: string;
  previewName: string;
  previous?: AudienceContentImage;
  /**
   * On a `keep`, the notes image link the operator turned down for this slot, if any: a re-mounted
   * control keeps it turned down rather than choosing it again while the notes still name it.
   */
  declinedNoteLink?: string;
}

/**
 * One image slot as the email preview shows it, beside the body: the picture the operator's
 * browser may load for the slot's choice (`src`, `''` when the image is named rather than
 * loaded), its alt text, and the preview's one-line account of the choice (`caption`).
 */
export interface NewsletterBodyImagePreview {
  slot: number;
  src: string;
  alt: string;
  caption: string;
}

/**
 * One image slot of a newsletter issue in the staging payload (`HubSpotCampaignCreateRequest.bodyImages`):
 * the Nth entry is slot N. An empty entry keeps the previous issue's image in that slot.
 */
export interface HubSpotBodyImageRequest {
  /** A hosted image to copy into the slot. Ignored beside `assetId`. */
  imageUrl?: string;
  /** A creative asset stored for this brief to put in the slot. */
  assetId?: string;
  /** The image's alt text; empty keeps the previous issue's. */
  alt?: string;
  /** Where the image links; empty keeps the previous issue's. */
  link?: string;
}

export type AudienceLastSentMatchReason = 'event_name' | 'subject' | 'related_words' | 'brand_only';

/** A master list already built for this event, offered for reuse instead of a rebuild. */
export interface AudienceMasterListBrief {
  listId: string;
  name: string;
  size?: number;
  hubspotUrl: string;
}

/**
 * A de-duplicated count across several lists.
 *
 * `exact: false` is not a soft qualifier — it means `count` is a SUM that double-counts every
 * contact belonging to more than one selected list, so it is an upper bound and must be rendered
 * as an approximation. HubSpot has no API to count an arbitrary OR-of-lists, so an exact figure
 * requires paginating each list's membership and unioning client-side; above
 * `AUDIENCE_UNION_EXACT_CAP` that sweep is refused and this falls back to the sum.
 */
export interface AudiencePreviewCount {
  exact: boolean;
  /** Naive sum of the individual list sizes. */
  estimate: number;
  /** The number to display: the true union when `exact`, otherwise `estimate`. */
  count: number;
  /** Why the count is not exact. Empty when it is. */
  reason: string;
}

export interface AudiencePreviewCountRequest {
  listIds: string[];
}

/**
 * Which outcome a list description reports.
 *
 * `static` is an answer, not a failure: a MANUAL or SNAPSHOT list has members added by hand or by
 * import and no rules to describe. `not_found` is HubSpot's 404; `unreadable` is any other read
 * failure, so the list may well still exist.
 */
export type AudienceListDescriptionStatus = 'described' | 'static' | 'not_found' | 'unreadable';

/** One group of a list's rules: a contact is in the group when every condition holds. */
export interface AudienceRuleGroup {
  conditions: string[];
}

/**
 * A plain-English reading of who a HubSpot contact list contains, rendered by campaign-service
 * from the list's filter tree. Deterministic, not model-written, so each condition says exactly
 * what one HubSpot filter does.
 */
/** One rule group of a list description, as campaign-service sends it (`POST /audience-builder/lists/describe`). */
export interface AudienceWireRuleGroup {
  conditions?: string[];
}

/** One list description, as campaign-service sends it; the BFF maps it onto `AudienceListDescription`. */
export interface AudienceWireListDescription {
  list_id: string;
  name?: string;
  size?: number;
  processing_type?: string;
  hubspot_url?: string;
  status?: string;
  summary?: string;
  match?: string;
  groups?: AudienceWireRuleGroup[];
  complete?: boolean;
}

/** `GET /audience-builder/newsletter-brands`, as campaign-service sends it. */
export interface AudienceWireNewsletterBrandsResponse {
  brands?: { brand: string; latest_email_name: string; latest_sent_at?: string; issues: number }[];
}

export interface AudienceListDescription {
  listId: string;
  /** Empty when the list could not be read. */
  name: string;
  /** Absent when HubSpot reported no size, which is not the same as an empty list. */
  size?: number;
  /** HubSpot's processingType as reported: DYNAMIC, MANUAL or SNAPSHOT. */
  processingType?: string;
  hubspotUrl: string;
  status: AudienceListDescriptionStatus;
  /** One sentence on who the list contains. */
  summary: string;
  /** How the groups combine: `any` (in ANY group) or `all` (in EVERY group). */
  match: 'any' | 'all';
  /** Empty unless `status` is `described`. */
  groups: AudienceRuleGroup[];
  /** False when some rule had a shape campaign-service does not model and is named only generically. */
  complete: boolean;
}

export interface AudienceDescribeListsRequest {
  listIds: string[];
}

/**
 * One list in the Audience tab's "What this audience means" panel: the list as the tab knows it
 * (name, size, link) and campaign-service's description of its rules once it has arrived.
 */
export interface AudienceSelectionSummaryItem {
  listId: string;
  name: string;
  /** Known size, from the description or anything the tab has seen; absent when unknown. */
  size?: number;
  hubspotUrl: string;
  /** Null until the description arrives (or when it could not be fetched). */
  description: AudienceListDescription | null;
}

/** A summary item as the "What this audience means" panel renders it. */
export interface AudienceSelectionSummaryRow {
  item: AudienceSelectionSummaryItem;
  /**
   * The description to show, or null when there is none to show: not read yet, or a placeholder for
   * a list the describe call did not answer for (it carries no summary), which reads as "could not be read".
   */
  shownDescription: AudienceListDescription | null;
  /** HubSpot's processingType in HubSpot's own words ("Active list"); '' when unknown. */
  kindLabel: string;
  /** Whether the rules are worth expanding: more than the one sentence the summary already says. */
  expandable: boolean;
  ruleCount: number;
}

/**
 * The brand-and-event scope the email template picker searches with before anyone has typed.
 *
 * Derived from the brief's event details by `deriveEmailTemplateScope`. `phrases` go to
 * campaign-service's `match` search (whole words, ANY phrase); `editionTerms` and `year` are
 * matched here, on the rows that come back, to tell THIS edition's templates from the brand's
 * other editions.
 */
export interface CampaignEmailTemplateScope {
  /** Display name of the brand, e.g. "KubeCon + CloudNativeCon". */
  label: string;
  /** Display name of this edition, e.g. "North America 2026". Empty when nothing names one. */
  editionLabel: string;
  /** Brand phrases for the server-side search, lower-cased. Never empty when a scope exists. */
  phrases: string[];
  /** Lower-cased location words naming this edition ("north america", "na", "salt lake city"). */
  editionTerms: string[];
  /** The edition's year, or '' when the event names none. */
  year: string;
  /**
   * The edition's first day as `YYYY-MM-DD`, read from the brief's free-text dates; '' when they
   * name none. With it, a template edited too long before or after the edition counts as another
   * edition even when its name carries no year; without it, the year alone bounds the edit date.
   */
  editionStart: string;
}

/** Where a template sits relative to the event the email is for. */
export type CampaignEmailTemplateFit = 'this-edition' | 'other-edition' | 'excluded';

export interface AudienceComposeMasterRequest {
  listIds: string[];
  /** Overrides the derived `<YYQN> - <Brand> - <Event> - Master` name when non-empty. */
  name?: string;
  eventUrl?: string;
  brandShort?: string;
  eventName?: string;
  /** ISO dates; the first parseable one supplies the name's `YYQN` segment. */
  eventDates?: string[];
  excludeListIds?: string[];
  /** Edition (event name with year) whose current registrants the master also excludes. */
  currentRegistrantsEvent?: string;
  /** Further editions (e.g. a co-located event) whose current registrants the master also excludes, one list each. */
  currentRegistrantsEvents?: string[];
  /**
   * Attach the composed master to this brief, as its built send audience.
   *
   * Optional because the builder is deliberately usable with no campaign to attach to — the
   * routes are project-scoped for exactly that reason. When it is set, campaign-service records
   * the audience row itself INSIDE the compose: that is the only point at which the HubSpot
   * portal the lists were created in is provably known, and an audience with no recorded portal
   * is refused at dispatch and cannot be repaired by a later PATCH.
   */
  briefId?: string;
}

/** A list this request created in HubSpot. */
export interface AudienceComposedList {
  listId: string;
  name: string;
  hubspotUrl: string;
  /**
   * Absent rather than 0 when HubSpot did not report a size. A freshly created DYNAMIC list is
   * processed asynchronously, so it very often has no size yet — rendering that as "0 contacts"
   * would read as "this audience is empty", which is the opposite of the truth.
   */
  size?: number;
}

/**
 * A confirmed master list that a compose created but did not record as the brief's send audience.
 *
 * Carries the brief and project the compose was DISPATCHED with. The list alone could not be scoped:
 * a reply landing after the operator switched briefs was filed under the brief they had moved to,
 * telling them to use the previous brief's list for the current email.
 */
export interface AudienceComposeUnattachedEvent {
  master: AudienceComposedList;
  /** The brief the compose was sent for; empty for an exploratory compose with no saved plan. */
  briefId: string;
  projectSlug: string;
  /** The parent's brief-state generation at dispatch; scopes a brief-less event. */
  scope: number;
}

/**
 * Result of composing a master list.
 *
 * `suppression` is the project's standing standard suppression list, which the master excludes
 * directly beside every other selected suppression. It is reused across composes, never created
 * per compose, and absent unless every resolved standard list was selected.
 *
 * This operation is NOT idempotent: the master is a real HubSpot create. An unconfirmed master
 * create is reported as a partial error carrying the master's name. (Older deployments could
 * also report a combined suppression list created before a failed master.) Do not offer a bare
 * retry on failure.
 */
export interface AudienceComposeMasterResult {
  master: AudienceComposedList;
  suppression?: AudienceComposedList;
  /** The inclusion list ids the master was built from, in the order applied. */
  sourceListIds: string[];
  /**
   * The suppression list ids the master actually excludes: the standing list first (in place of
   * the standard rows), then the other exclusions, then the edition's current-registrants list.
   * Not the ids sent. Absent from an upstream that predates it, so every reader needs a fallback.
   */
  suppressionListIds?: string[];
  /**
   * Whether the master was recorded as the brief's built send audience.
   *
   * Explicit rather than inferred from `audience` being present, and it is not the same question
   * as "was a `briefId` sent": an upstream that predates this field composes normally and returns
   * nothing, which the proxy reads as `false`. A caller that inferred "attached" from an absent
   * object would tell the operator their send is wired up against a deployment that never wired
   * anything.
   */
  recorded: boolean;
  /**
   * The recorded audience row, present exactly when `recorded` is true.
   *
   * The same `CampaignAudience` the build path returns, so the parent can set it on the one signal
   * that gates staging without an adapter. It carries no `etag` — upstream does not return one on
   * this response, and a PATCH would have to re-read the single audience first.
   */
  audience?: CampaignAudience;
}

/** A partial `compose-master` failure: what was created before the failure, and why it failed. */
/**
 * A compose that did not complete. FIVE shapes are reachable and the field that is set tells the
 * caller which (`docs/api-catalog.md` in campaign-service):
 *
 *  - `suppression` alone — the suppression list definitely exists and the master create failed.
 *  - `suppressionName` alone — the suppression create itself is UNCONFIRMED: HubSpot may have
 *    created it under that deterministic name, but no id came back to confirm it.
 *  - `masterName` alone — no exclusions were requested (or the suppression create failed
 *    outright) and the master create is unconfirmed.
 *  - `suppression` + `masterName` — the suppression list exists and the master is unconfirmed.
 *  - `master` (with `suppression` when one was created) — BOTH lists exist and are confirmed, and
 *    the attempt to record them as the brief's audience failed. Reachable only on a compose that
 *    asked to attach. It is a partial rather than a 500 precisely because a 500 invites the retry
 *    that would mint a second master list for one send.
 *
 * `suppression` and `suppressionName` are never both set: an id is only reported once a create is
 * confirmed, at which point there is no unconfirmed name left to report. None of these is a bare
 * retry — whichever list the message names may already exist, so retrying either collides on a
 * duplicate name or leaves a second list behind.
 */
export interface AudienceComposeMasterPartial {
  /** The orphaned suppression list, when one was created before the master create failed. */
  suppression?: AudienceComposedList;
  /** Deterministic name of a suppression list whose creation could not be confirmed. */
  suppressionName?: string;
  /** Deterministic name of a master list whose creation could not be confirmed. */
  masterName?: string;
  /**
   * The confirmed master list, when the lists exist but attaching them to the brief failed.
   *
   * Never set together with `masterName`: one says the master is confirmed, the other says it is
   * not. This is the one shape whose lists are both real and usable — the operator's route out is
   * attaching this list by hand, not composing again.
   */
  master?: AudienceComposedList;
  error: string;
}

/**
 * Record lists that ALREADY exist as a brief's send audience — "send to the same lists as this
 * earlier email" — without composing a new master list.
 *
 * Nothing is created in HubSpot. Upstream reads every id back from the project's portal before
 * recording it, so a mistyped or foreign id is a 404 rather than a send that fails at dispatch.
 */
export type AudienceAttachExistingRequest = AudienceAttachExistingRequestBase &
  (
    | {
        /** A single include list the send goes to. */
        masterListId: string;
        includeListIds?: never;
      }
    | {
        /** Several existing include lists the send goes to directly — no master list is composed. */
        includeListIds: string[];
        masterListId?: never;
      }
  );

/**
 * The fields every attach carries. The BFF refuses a request with both include forms or neither,
 * and one with no suppression list, so the type states the same contract: exactly one of
 * `masterListId` / `includeListIds`, and `suppressionListIds` always present.
 */
export interface AudienceAttachExistingRequestBase {
  briefId: string;
  /** Existing lists the send suppresses. At least one: every send keeps a suppression list. */
  suppressionListIds: string[];
  /**
   * Edition (event name with year) whose current registrants the send also suppresses, through a
   * `<edition> - Current Registrants` list campaign-service finds or creates by name.
   */
  currentRegistrantsEvent?: string;
  /** Further editions (e.g. a co-located event) whose current registrants the send also suppresses, one list each. */
  currentRegistrantsEvents?: string[];
  /** Human-readable note recorded on the audience row; upstream derives one when omitted. */
  inclusionSummary?: string;
}

/** The result of attaching existing lists: the verified include list and the recorded audience. */
export interface AudienceAttachExistingResult {
  master: AudienceComposedList;
  suppressionListIds: string[];
  /**
   * The project's standing standard suppression list, reused across audiences and recorded in
   * place of the standard lists. Absent unless every resolved standard list was sent.
   */
  standardSuppression?: AudienceComposedList;
  audience: CampaignAudience;
}

/**
 * Where the email's saved plan (brief) stands, as far as attaching lists to it is concerned.
 *
 * The brief is saved automatically when the Audience tab opens, so an empty brief id is almost
 * never "no plan yet": it is a save still running, a save that failed, or a plan that is saved but
 * not approved. Each needs different copy, and only `failed` can be retried from the Audience tab.
 * `unopened` is a save refused because this send already has a saved brief the page never loaded;
 * retrying cannot help, only restoring that brief can. `none` is the exploratory path -- no email
 * plan to attach to at all.
 */
export type AudienceBriefState = 'none' | 'resolving' | 'ready' | 'unapproved' | 'unopened' | 'failed';

/** A list identified by id and display name, as the Audience tab's include/exclude actions carry it. */
export interface AudienceListRef {
  listId: string;
  name: string;
}

// --- Audience QA -----------------------------------------------------------

export type AudienceQaVerdict = 'PASS' | 'NEEDS VERIFY' | 'FAIL';

/**
 * One check's verdict. `NOT APPLICABLE` is check-level only and only the current-registrants
 * check returns it -- for a Post-Event send, whose intended audience IS this edition's attendees
 * (lfx-v2-campaign-service#244). `overall` never takes it.
 */
export type AudienceQaCheckVerdict = AudienceQaVerdict | 'NOT APPLICABLE';

export type AudienceQaSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM';

export interface AudienceQaFinding {
  severity: AudienceQaSeverity;
  message: string;
  /** The concrete remediation. Always populated — a finding with no fix is not actionable. */
  fix: string;
}

export interface AudienceQaCheck {
  verdict: AudienceQaVerdict;
  findings: AudienceQaFinding[];
}

export interface AudienceQaChecks {
  /** Does the list select on a real engagement signal, or only on firmographics? */
  signalMapping: AudienceQaCheck;
  /** Are the GDPR / global-opt-out suppressions actually applied as exclusions? */
  suppression: AudienceQaCheck & { applied: { gdpr: boolean; optOut: boolean } };
  /**
   * Does the list exclude anything at all?
   *
   * `exclusionCount` includes send-time suppressions; `sendTimeCount` is their share, when any were counted.
   */
  exclusionCompleteness: AudienceQaCheck & { exclusionCount: number; sendTimeCount?: number };
  /**
   * Is this edition's own registration list suppressed rather than included? Absent when the
   * request named no event or the event name could not decide it — absent is "not checked",
   * never a pass. `NOT APPLICABLE` (with `note`) when the request's stage was Post-Event.
   */
  currentRegistrants?: AudienceQaStageScopedCheck;
}

/** A check whose question depends on the send's stage, so it can also be `NOT APPLICABLE`. */
export interface AudienceQaStageScopedCheck {
  verdict: AudienceQaCheckVerdict;
  findings: AudienceQaFinding[];
  /** Why the check does not apply; set only with `NOT APPLICABLE`. */
  note?: string;
}

export interface AudienceQaCandidate {
  listId: string;
  name: string;
  size?: number;
}

/**
 * The QA outcome, as a discriminated union on `needsDisambiguation`.
 *
 * A name search that matched several lists produces candidates and NO verdict. Modelling that as
 * one shape with optional fields would let the UI read `overall` off an ambiguous result and
 * render `undefined` as a pass — the union makes the ambiguous branch structurally incapable of
 * carrying verdicts or counts.
 */
export type AudienceQaResult =
  | { needsDisambiguation: true; candidates: AudienceQaCandidate[] }
  | {
      needsDisambiguation: false;
      listId: string;
      name: string;
      hubspotUrl: string;
      checks: AudienceQaChecks;
      /** Flattened union of every check's findings, in check order. */
      findings: AudienceQaFinding[];
      overall: AudienceQaVerdict;
    };

/** The resolved arm of {@link AudienceQaResult} — a real list with verdicts. */
export type AudienceQaReport = Extract<AudienceQaResult, { needsDisambiguation: false }>;

/**
 * One check flattened for rendering and for the CSV export.
 *
 * The three checks in {@link AudienceQaChecks} are deliberately distinct types — only suppression
 * carries `applied`, only exclusion completeness carries `exclusionCount` — so a UI that wants to
 * iterate them needs a common row shape. `note` carries whichever of those extras the check has,
 * already rendered, and is `null` for the check that has none.
 */
export interface AudienceQaCheckRow {
  key: keyof AudienceQaChecks;
  name: string;
  verdict: AudienceQaCheckVerdict;
  findings: readonly AudienceQaFinding[];
  note: string | null;
}

export interface AudienceQaRunRequest {
  /** A HubSpot list URL, a bare numeric id, or a list name. */
  listRef: string;
  targetsEu?: boolean;
  targetsCa?: boolean;
  /** This edition's event name; enables the current-registrants check. */
  eventName?: string;
  /**
   * The send's email stage. `Post-Event` marks the current-registrants check NOT APPLICABLE --
   * that send is FOR this edition's attendees. Absent or any other stage runs it as before.
   */
  stage?: CampaignEmailStage;
  /**
   * Suppression lists the send applies on top of the list. Custom lists and directly attached
   * lists carry none of their own, so without these QA judges them on their filters alone.
   */
  sendSuppressionListIds?: string[];
}

// --- Custom audiences --------------------------------------------------------

/** Operators an extra property filter can use. */
export type AudienceCustomOperator = 'is_equal_to' | 'contains' | 'is_any_of' | 'is_not_any_of' | 'is_known' | 'is_unknown';

/** One extra condition ANDed into every branch of a custom list. */
export interface AudienceCustomPropertyFilter {
  /** HubSpot internal contact property name; the service verifies it exists. */
  property: string;
  operator: AudienceCustomOperator;
  /** Ignored for `is_known` / `is_unknown`. */
  values: string[];
}

/** Restricts a custom audience to event speakers. */
export interface AudienceCustomSpeakers {
  scope: AudienceSpeakerScope;
  /** An existing speakers list; preferred over `eventNames` when set. */
  listId?: string;
  /** Exact event names, including co-located tracks. */
  eventNames: string[];
}

/**
 * The reviewed definition of a custom audience. The service builds the HubSpot filter from this
 * — no endpoint accepts filter JSON.
 */
export interface AudienceCustomCriteria {
  cities: string[];
  countries: string[];
  /** City/country contact branches; always gated by `gateListId`. */
  contactLocation: boolean;
  /** Registered for an event held in the location. */
  eventRegistered: boolean;
  /** Enrolled in education from the location. */
  educationEnrolled: boolean;
  /** Exact event names: contacts registered for any of them. */
  registeredFor: string[];
  /** Also gate the event-history branches by the brand master list. */
  gateEventHistory: boolean;
  /** The brand master list gated branches must be in. */
  gateListId?: string;
  propertyFilters: AudienceCustomPropertyFilter[];
  speakers?: AudienceCustomSpeakers;
  ambassadors: boolean;
  /** Course/topic keywords narrowing education enrolment to the brand's own courses. */
  educationTopics: string[];
  /**
   * The education event's course/topic property. The service resolves it; a value sent back is
   * honoured only when it is one of the portal's own candidates.
   */
  educationTopicProperty?: string;
  /** Contacts who viewed a page whose URL contains any of these. */
  pageViewUrls: string[];
  /** The event(s) the audience is for; feeds the list name. */
  label?: string;
}

/** What the model suggests doing with an existing list that resembles the request. */
export type AudienceCustomReuseRecommendation = 'reuse' | 'update' | 'unrelated';

/** An existing list that may already be the requested audience. */
export interface AudienceCustomSimilarList {
  list: AudienceListSearchResult;
  /** Absent when the model could not assess it. */
  recommendation?: AudienceCustomReuseRecommendation;
  reason?: string;
}

export interface AudienceCustomAnswer {
  questionId?: string;
  question?: string;
  answer: string;
}

export interface AudienceCustomQuestion {
  id: string;
  question: string;
  why?: string;
  options: string[];
}

export interface AudienceCustomInterpretRequest {
  request: string;
  answers?: AudienceCustomAnswer[];
  /** An event page: makes this an event audience planned from the page itself. */
  eventUrl?: string;
}

export interface AudienceCustomInterpretResult {
  criteria: AudienceCustomCriteria;
  brandShort?: string;
  /** The brand master list found for the gate; already filled into `criteria.gateListId`. */
  gate?: AudienceListSearchResult;
  /** An existing speakers list; already filled into `criteria.speakers.listId`. */
  speakersList?: AudienceListSearchResult;
  questions: AudienceCustomQuestion[];
  notes: string[];
  /** Existing lists found by name search and ranked by the model; it never adds one. */
  similar: AudienceCustomSimilarList[];
  /** The event an event audience was planned from; absent for a plain custom request. */
  event?: AudienceDiscoveredEvent;
}

export interface AudienceCustomRequest {
  criteria: AudienceCustomCriteria;
  /** Explicit list name; derived when omitted. A taken name is versioned, never reused. */
  name?: string;
}

/**
 * What an attach or compose expected to create, captured at dispatch so its result can say what
 * actually happened: whether the standing standard list existed, and the name of the
 * current-registrants list it was asked to create ('' when none).
 */
export interface AudienceWriteDispatchContext {
  standingExisted: boolean;
  registrantsName: string;
}

/**
 * A 409 from compose or attach: a HubSpot list already holds the name of the standing standard
 * suppression list or of the edition's current-registrants list. `message` is upstream's, naming
 * the list and its id; `fromCompose` says whether the compose latch waits on the operator's fix.
 */
export interface AudienceListNameConflict {
  message: string;
  fromCompose: boolean;
}

/**
 * A step-4 reuse attach (an existing master list, or a past send's lists) waiting for the operator
 * to confirm the lists it would create in HubSpot.
 */
export interface AudiencePendingReuseAttach {
  kind: 'master' | 'send';
  /** The master list id, or the past send's email id. */
  id: string;
  /** What the operator is attaching, for the confirmation. */
  label: string;
  /** The lists this attach would create, as one phrase: it can differ from the step-6 attach's. */
  creates: string;
}

/**
 * The project's standing standard list and the standard rows it stands for, so a past send that
 * excluded the standing list is compared with a recorded audience in the same terms.
 */
export interface AudienceStandingExpansion {
  listId: string;
  rowIds: readonly string[];
}

/** An action that starts the Audience tab over and so waits for the operator to confirm it. */
export type AudienceStartOverAction = 'discover' | 'draft' | 'pick' | 'survey';

/** A survey or report audience redraft waiting for the operator to confirm it over the audience already drafted. */
export interface AudienceSurveyRedraft {
  stage: CampaignSurveyStage;
  sourceText: string;
}

/** The suppression grid's standard-entry toggle: tick or untick these standard row keys together. */
export interface AudienceStandardSuppressionToggle {
  keys: readonly string[];
  selected: boolean;
}

/** How the Audience tab sets the send audience: build a new list, or use existing lists. */
export type AudienceBuildMode = 'build' | 'reuse';

/** The Audience tab's numbered steps, in page order. Numbers are assigned to the visible ones only. */
export type AudienceStepKey = 'discover' | 'include' | 'exclude' | 'reuse' | 'gaps' | 'compose' | 'qa';

/** The two opt-in signals an event draft adds as existing lists rather than as new filters. */
export type AudienceOptInSignal = 'project_opt_in' | 'lf_newsletter_opt_in';

/**
 * The existing opt-in lists looked up for an event draft. Opt-ins are HubSpot subscription types
 * spread over many portal-specific properties, so they are never built as filters: the lists the
 * portal already keeps for them are found by discovery and joined to Include instead.
 */
export interface AudienceOptInLookup {
  status: 'idle' | 'loading' | 'done' | 'failed';
  /**
   * Lists this lookup actually inserted into Include: one per signal, the largest found. A list
   * the operator had already included, or had marked Exclude, is never counted here, so a later
   * draft's clean-up cannot take out a list the operator chose.
   */
  added: AudienceDiscoveredList[];
  /**
   * Picked lists waiting for the drafted list to be created. Added before it, they enabled the main
   * attach with only the portfolio-wide newsletter list in the send.
   */
  pending: AudienceDiscoveredList[];
  /** Further opt-in lists found, offered but not added. */
  others: AudienceDiscoveredList[];
  /** Opt-in signals discovery found no list for. */
  missing: AudienceOptInSignal[];
}

/** The follow-up a readiness notice offers, emitted back to the tab that raised it. */
export type AudienceReadinessAction = 'retry-audience-read' | 'retry-brief';

/**
 * One reason the Audience tab is paused or limited. The tab raises several at once (a staging
 * pause, an unread audience, an unsaved plan, a degraded connection); the banner shows the most
 * urgent first and folds the rest behind a toggle.
 */
export interface AudienceReadinessNotice {
  /** The notice's `data-testid`, unchanged from when each was its own banner. */
  testId: string;
  /** `busy` shows a spinner; `warn` is amber and announced as an alert. */
  tone: 'busy' | 'info' | 'warn';
  title?: string;
  message: string;
  /** A `data-testid` for the message itself, when the copy variant matters to a test. */
  messageTestId?: string;
  action?: { kind: AudienceReadinessAction; label: string; testId: string };
}

/** Opens the custom-audience builder pre-filled, e.g. from a missing-signal "Create list" action. */
export interface AudienceCustomPreset {
  /** Free text to interpret, when the preset needs the model (e.g. an opt-in signal). */
  request?: string;
  /** Criteria to start from directly, when the preset is fully deterministic. */
  criteria?: Partial<AudienceCustomCriteria>;
  /** An event page: the request is planned as an event audience from this page. */
  eventUrl?: string;
  /** Bumped by the container so the same preset can be applied twice. */
  version: number;
}

export interface AudienceCustomPreview {
  /** The name the list would be created under. */
  name: string;
  criteria: AudienceCustomCriteria;
  branchCount: number;
  /** Education event properties that could hold a course topic, best first. */
  educationTopicCandidates: string[];
  gate?: AudienceListSearchResult;
  /** The gate list's size when every branch is gated, so the list can only be smaller. */
  upperBound?: number;
  warnings: string[];
}

// --- Discovery stream ------------------------------------------------------

/**
 * SSE event types the discovery stream emits.
 *
 * Separate from `CampaignSSEEventType` rather than merged into it: the two streams share no
 * payloads, and one union would let a `switch` over brief-generation events silently accept a
 * discovery event (and the reverse) with no compile error at either handler.
 *
 * `progress` carries the step ticker, `event` the extracted event identity (name / brand /
 * dates) as soon as it is known — the UI needs those before discovery finishes so it can label
 * the panel and fetch suppression lists — and `discovered` the classified buckets.
 */
export type AudienceDiscoverySSEEventType = 'progress' | 'event' | 'discovered' | 'error' | 'done' | 'shutdown';

/** `progress` payload: one line of the discovery ticker. */
export interface AudienceDiscoveryProgress {
  message: string;
  /** Lists inspected so far, against `AUDIENCE_DISCOVERY_MAX_INSPECTIONS`. */
  inspected?: number;
}

/** `event` payload: the event identity extracted from the page. */
export interface AudienceDiscoveredEvent {
  eventName: string;
  brandShort: string;
  /** ISO dates when the page stated them; empty when it did not. */
  eventDates: string[];
}

/** `discovered` payload: the terminal classification result. */
export interface AudienceDiscoveryResult {
  lists: AudienceDiscoveredList[];
  /** Signals for which nothing qualified — drives the "not found" section. */
  missingSignals: AudienceSignal[];
  /** Lists found but never offered for inclusion: suppressions, masters, test and staff lists. */
  hidden?: number;
}

export interface AudienceDiscoverRequest {
  eventUrl: string;
}

/**
 * What the Audience Builder can do in this environment.
 *
 * `hubspotConfigured` off means the tab still renders, with one explanatory banner and every
 * action disabled — an operator who sees the tab and gets an opaque 500 per click learns nothing.
 */
export interface AudienceBuilderCapabilities {
  hubspotConfigured: boolean;
  /**
   * Operator-facing reason the connection is unusable, when upstream supplies one.
   *
   * `hubspotConfigured: false` covers BOTH "no credentials exist" and "a connection exists but
   * cannot produce a client" (inactive, undecryptable). Those need different remediation, and
   * without this the UI states the first one for both — sending an administrator to configure
   * credentials that are already there.
   */
  detail?: string;
}

/**
 * How a custom-audience create settled, kept per project by the client service so a builder
 * remounted after navigation still knows: `created` (the list exists but was never added to step 2)
 * or `unconfirmed` (it may exist; search before creating again).
 */
export type AudienceCustomCreateOutcome = { kind: 'created'; list: AudienceComposedList } | { kind: 'unconfirmed'; name: string };

/** One upcoming Linux Foundation event, as the events site lists it, for the event picker. */
export interface CampaignUpcomingEvent {
  /** The events site's id for the event. */
  id: string;
  /** Name as the events site lists it. It carries no year. */
  name: string;
  /** The event's page. */
  url: string;
  /** First and last day, `YYYY-MM-DD`; absent when the site lists no date. */
  startDate?: string;
  endDate?: string;
  /** Absent for a virtual event. */
  city?: string;
  country?: string;
  virtual: boolean;
}

/** The upcoming events, soonest first. */
export interface CampaignUpcomingEventsResult {
  events: CampaignUpcomingEvent[];
  /** True when the events site could not be re-read and an earlier copy is returned. */
  stale: boolean;
}

/** How the Plan tab takes the event page: picked from the upcoming events, or typed as a URL. */
export type CampaignEventEntryMode = 'pick' | 'url';

/** Where the event picker's read of the upcoming events stands. */
export interface CampaignUpcomingEventsState {
  status: 'loading' | 'loaded' | 'failed';
  events: CampaignUpcomingEvent[];
  stale: boolean;
}

/** One row of the event picker: the event's page and the text shown and searched. */
export interface CampaignUpcomingEventOption {
  url: string;
  label: string;
}

/** A brand that has sent at least one HubSpot newsletter, for the newsletter brand picker. */
export interface AudienceNewsletterBrand {
  brand: string;
  latestEmailName: string;
  /** RFC 3339; absent when the portal reported no send date. */
  latestSentAt?: string;
  issues: number;
}

/**
 * What the campaigns page's FIRST selector offers: the program types, plus Newsletter. Newsletter
 * is a UI-only choice, not a `CampaignProgramType`: a newsletter brief is stored under the default
 * program upstream, and choosing it switches the send surface to `newsletter`.
 */
export type CampaignProgramPickerId = CampaignProgramType | 'newsletter';

export interface CampaignProgramPickerOption {
  id: CampaignProgramPickerId;
  label: string;
}

/** Where a newsletter's recipients stand on Implement. */
export type CampaignNewsletterAudienceState = 'idle' | 'loading' | 'attached' | 'suggested' | 'failed';

/** Where one step of a newsletter's preparation stands, as `lfx-newsletter-progress` draws it. */
export type NewsletterProgressStepState = 'pending' | 'active' | 'done' | 'failed' | 'skipped';

/**
 * One step of a newsletter's portal reads or staging, for the progress panel. The steps are the
 * page's own account of what it is waiting on, not a progress channel from campaign-service.
 */
export interface NewsletterProgressStep {
  key: string;
  label: string;
  state: NewsletterProgressStepState;
  /** One line under the step, such as what a failure or a skip means for the operator. */
  hint?: string;
}

/** One list in a newsletter audience suggestion. */
export interface CampaignNewsletterAudienceList {
  listId: string;
  name: string;
  size?: number;
}

/**
 * The recipients suggested for a newsletter whose previous issue could not be reused as it was:
 * the brand's newsletter subscription lists and the suppressions every send keeps.
 */
export interface CampaignNewsletterAudienceSuggestion {
  includeLists: CampaignNewsletterAudienceList[];
  suppressionLists: CampaignNewsletterAudienceList[];
  /** Name of the previous issue, when there was one but its lists could not be read or reused. */
  precedentName?: string;
}

/** What a newsletter suggestion is: an offer or discount, a call for papers, an event, a free report, or a post. */
export type CampaignNewsletterSuggestionKind = 'offer' | 'cfp' | 'event' | 'report' | 'post';

/** One item found on the brand's site that the next newsletter issue could carry. */
export interface CampaignNewsletterSuggestion {
  kind: CampaignNewsletterSuggestionKind;
  title: string;
  /** One line: what it is, the code or price, who it is for, as the page states it. */
  detail: string;
  /** The deadline or end date the page states, YYYY-MM-DD; '' when it states none. */
  deadline: string;
  /** The item's link, verified to appear on the page it came from. */
  url: string;
  /** The page the item was found on. */
  sourceUrl: string;
}

/** Ask for suggestions from up to `CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS` pages of the brand's site. */
export interface CampaignNewsletterSuggestionsRequest {
  urls: string[];
  brand: string;
  /** Drop items whose deadline is before this date (YYYY-MM-DD): the issue's planned send date. Defaults to today. */
  notBefore?: string;
}

export interface CampaignNewsletterSuggestionsResult {
  items: CampaignNewsletterSuggestion[];
  /** Pages that could not be read or understood; the items come from the rest. */
  failedUrls: string[];
}
