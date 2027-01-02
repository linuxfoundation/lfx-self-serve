// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  NewsletterHeaderImageChoice,
  AudienceBuildMode,
  AudienceCustomOperator,
  AudienceCustomReuseRecommendation,
  AudienceLastSentMatchReason,
  AudienceListDescriptionStatus,
  AudienceOptInLookup,
  AudienceOptInSignal,
  AudienceSignal,
  AudienceSignalGroup,
  AudienceSpeakerScope,
  AudienceStepKey,
  BriefMetricsActionRule,
  CampaignBiddingPlatform,
  CampaignBiddingPlatformRule,
  CampaignManualBidKind,
  CampaignBidType,
  CampaignBudgetType,
  CampaignBudgetTypeOption,
  CampaignCreateRequest,
  CampaignDeliveryTypeOption,
  CampaignEmailSegment,
  CampaignEmailTypeOption,
  CampaignNewsletterSuggestionKind,
  CampaignNewsletterTypeOption,
  CampaignProgramPickerOption,
  CampaignFunnelStage,
  CampaignGoalOption,
  CampaignKeyword,
  CampaignLabelOption,
  CampaignNegativeKeywordMatchType,
  CampaignNegativeKeywordMatchTypeOption,
  CampaignNegativeKeywordOutcome,
  CampaignNegativeKeywordPlatformRules,
  CampaignOptimizeControlLever,
  CampaignOptimizeLever,
  CampaignPlatform,
  CampaignPlatformOption,
  CampaignProgramTypeOption,
  CampaignServiceMonitorProvider,
  CampaignStatus,
  CampaignSurveyEmailCountOption,
  CampaignSurveyTypeOption,
  CampaignTabOption,
  CampaignTactic,
  CampaignToggleAction,
  CampaignToggleStatus,
  CreativeAssetMimeType,
  CreativeAssetUploadMimeType,
  CreativeAssetQueueItemStatus,
  CreativeAssetQueueStatusView,
  GoogleBriefAudienceApproach,
  GoogleBriefFillSitelinkPage,
  GoogleCreativeEitherOrRule,
  GoogleCreativeFieldOption,
  GoogleCreativeFieldSpec,
  GoogleCreativeGroup,
  GoogleCreativeSharedCap,
  GoogleDeviceBidMode,
  GoogleDisplayAudienceLists,
  GoogleDisplayDemographics,
  KeywordActionOutcome,
  KeywordActionPlatform,
  LinkedInCallToActionOption,
  LinkedInGeoTarget,
  LinkedInGeoUrnCorrection,
  LinkedInLocationFacet,
  LinkedInTargetingEditorFacet,
  LinkedInTargetingEditorFacetOption,
  LinkedInTargetingExtraFacet,
  LinkedInTargetingEntity,
  LinkedInTargetingStaticFacet,
  LinkedInTargetingProfile,
  MetaAdOptionField,
  MetaAttributionSettingChoice,
  MetaBrandSafetyLevel,
  MetaBrandSafetyTierView,
  MetaSpecialAdCategory,
  MetaCreateControlKey,
  MetaAdSchedule,
  MetaAdScheduleDayOption,
  MetaAudienceGender,
  MetaAudienceTargetingDraft,
  MetaCustomAudienceListView,
  MetaDeviceOsOption,
  MetaFrequencyCap,
  MetaObjective,
  MetaObjectiveParams,
  MetaMorePlacement,
  MetaMorePlacementView,
  MetaPlacement,
  MetaTargetingBox,
  MetaTargetingPickKey,
  MicrosoftKeywordsWindow,
  MicrosoftKeywordsWindowOption,
  MonitorAccountPickerOption,
  MonitorConnectionPlatform,
  MonitorPlatformButtonColors,
  MonitorTabPlatform,
  NegativeKeywordCampaignPlatform,
  ParsedCampaignName,
  RedditBudgetCopy,
  RedditImageSize,
  RedditBudgetType,
  RedditConversionEvent,
  RedditCustomAudienceListView,
  RedditDeliveryDraft,
  RedditAttributionWindow,
  RedditEventTrackerType,
  RedditAdGroupBudgetsDraft,
  RedditPostOptionsDraft,
  RedditDevicePlatform,
  RedditGender,
  RedditLanguage,
  RedditPlacement,
  RedditScheduleOption,
  RedditScheduleWindow,
  RedditCustomAudiencesDraft,
  RedditTargetingExclusionListView,
  RedditTargetingExclusionsDraft,
  RedditTargetingListView,
  RedditBidStrategy,
  RedditBidStrategyOption,
  RedditManualBidType,
  RedditObjective,
  RedditObjectiveParams,
  RedditVideoGoal,
  SelectableMetaObjective,
  GoogleBusinessNameEventFoundation,
  GoogleHeadlineJob,
  GoogleCampaignChannel,
  GoogleAdApprovalStatus,
  GoogleLegacyAdvice,
  GoogleLegacyAdviceRule,
  GooglePrimaryStatus,
  GoogleStatusTone,
} from '../interfaces/campaign.interface';
import { lfxColors } from './colors.constants';
import { COUNTRIES } from './countries.constants';
import { LF_FOUNDATION_ROOT_SLUG } from './persona.constants';

/** Tab definitions for the Campaigns page tab navigation. */
export const CAMPAIGN_TABS: readonly CampaignTabOption[] = [
  { id: 'planning', label: 'Plan', icon: 'fa-light fa-clipboard-list' },
  { id: 'implementation', label: 'Implement', icon: 'fa-light fa-rocket' },
  { id: 'insights', label: 'Monitor', icon: 'fa-light fa-chart-mixed' },
  { id: 'optimization', label: 'Optimize', icon: 'fa-light fa-gauge-high' },
] as const;

export const CAMPAIGN_PLATFORMS: readonly CampaignPlatformOption[] = [
  { id: 'google-ads', label: 'Google Ads', icon: 'fa-brands fa-google' },
  { id: 'microsoft-ads', label: 'Microsoft Ads', icon: 'fa-brands fa-microsoft' },
  { id: 'linkedin-ads', label: 'LinkedIn Ads', icon: 'fa-brands fa-linkedin' },
  { id: 'meta-ads', label: 'Meta Ads', icon: 'fa-brands fa-meta' },
  { id: 'reddit-ads', label: 'Reddit Ads', icon: 'fa-brands fa-reddit' },
  { id: 'twitter-ads', label: 'X / Twitter Ads', icon: 'fa-brands fa-x-twitter', disabled: true, monitorable: true },
] as const;

/** The platform tiles a new Plan tab brief starts on, and the ones untouched tiles go back to when no saved brief seeds them (#7313). */
export const CAMPAIGN_PLANNING_DEFAULT_PLATFORMS: readonly CampaignPlatform[] = ['google-ads'];

/**
 * The campaign status campaign-service gives a soft-deleted row. A deleted campaign frees its slot
 * and no longer exists on the ad platform, so the Implement tab's "Already created for this event"
 * list leaves it out (#4983).
 */
export const CAMPAIGN_STATUS_DELETED = 'deleted';

/**
 * The platforms whose campaigns the Implement tab's "Already created for this event" panel checks for removal on the
 * platform itself (#7107). Google Ads only: campaign-service frees a removed Google campaign's slot at the next create
 * (lfx-v2-campaign-service#739), so a removed one is not "already created". Other platforms still reuse the row.
 */
export const CAMPAIGN_UPSTREAM_REMOVAL_PLATFORMS: readonly string[] = ['google-ads'];

/** The status Google Ads reports, in the live settings read, for a campaign removed in Google Ads. */
export const GOOGLE_ADS_CAMPAIGN_STATUS_REMOVED = 'REMOVED';

/**
 * The platforms campaign-service accepts `new_version` and the funnel-stage/tactic labels for: cs
 * `ProviderNamesByStage` and `ProviderSupportsSlotVersions`, pinned together upstream (Microsoft in
 * lfx-v2-campaign-service#453, Google in #456, Reddit and Meta in #465, LinkedIn and X in #467). A
 * platform must be on this list AND on the deployment's `LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS`
 * before "create another" is offered for it: the env list is what tracks which campaign-service
 * release a deployment actually runs, so a platform is listed there only once that release is out.
 */
export const CAMPAIGN_SERVICE_MULTI_CAMPAIGN_CAPABLE_PLATFORMS: readonly string[] = [
  'microsoft-ads',
  'google-ads',
  'reddit-ads',
  'meta-ads',
  'linkedin-ads',
  'twitter-ads',
];

/** The funnel stages a campaign can be labelled with (lfx-v2-campaign-service#453). */
export const CAMPAIGN_FUNNEL_STAGE_OPTIONS: readonly CampaignLabelOption<CampaignFunnelStage>[] = [
  { id: 'top', label: 'Top of funnel (awareness)' },
  { id: 'mid', label: 'Middle of funnel (consideration)' },
  { id: 'lower', label: 'Lower funnel (conversion)' },
];

/** A funnel stage as a results line names it ("Existing top-of-funnel campaign returned"). */
export const CAMPAIGN_FUNNEL_STAGE_SHORT_LABELS: Readonly<Record<CampaignFunnelStage, string>> = {
  top: 'top-of-funnel',
  mid: 'mid-funnel',
  lower: 'lower-funnel',
};

/** A funnel stage as a campaign list's Stage column names it (#4983). */
export const CAMPAIGN_FUNNEL_STAGE_COLUMN_LABELS: Readonly<Record<CampaignFunnelStage, string>> = {
  top: 'Top of funnel',
  mid: 'Mid funnel',
  lower: 'Lower funnel',
};

/** What a campaign list shows for a label the index does not record (#4983). */
export const CAMPAIGN_LABEL_ABSENT = '—';

/** The tactic labels a campaign can carry: campaign-service's controlled list (#453). */
export const CAMPAIGN_TACTIC_OPTIONS: readonly CampaignLabelOption<CampaignTactic>[] = [
  { id: 'prospecting', label: 'Prospecting' },
  { id: 'retargeting', label: 'Retargeting' },
  { id: 'lookalike', label: 'Lookalike' },
  { id: 'keyword', label: 'Keyword' },
  { id: 'competitor', label: 'Competitor' },
  { id: 'content-promotion', label: 'Content promotion' },
];

/**
 * A funnel stage's token in the names campaign-service composes for Reddit, Meta, LinkedIn and X campaigns (#7303):
 * campaign-service's `FunnelStage.NameToken` (`internal/domain/model/campaign.go`).
 */
export const CAMPAIGN_FUNNEL_STAGE_NAME_TOKENS: Readonly<Record<CampaignFunnelStage, string>> = {
  top: 'ToFU',
  mid: 'MoFU',
  lower: 'BoFU',
};

/**
 * A tactic's token in those names (#7303): campaign-service's `Tactic.NameToken`. The slug, except `content-promotion`,
 * which is `content-promo` so the data pipeline does not read "motion" as an ad format.
 */
export const CAMPAIGN_TACTIC_NAME_TOKENS: Readonly<Record<CampaignTactic, string>> = {
  prospecting: 'prospecting',
  retargeting: 'retargeting',
  lookalike: 'lookalike',
  keyword: 'keyword',
  competitor: 'competitor',
  'content-promotion': 'content-promo',
};

/**
 * Statuses of a row campaign-service does NOT hand back on a repeat create. Its `isReusableCampaign`
 * (`internal/service/orchestrator.go`) reuses only a row with a platform id that is past `pending` and
 * not a partial orphan: a `pending` claim is reported as skipped, and `group_created` / `unconfirmed`
 * come back as an error asking for reconciliation. The Create Another notice leaves these out (#4983).
 */
export const CAMPAIGN_STATUSES_NOT_REUSED: readonly string[] = ['pending', 'group_created', 'unconfirmed'];

/**
 * Whether the Monitoring tab offers this platform's monitor.
 *
 * Deliberately separate from `disabled`, which gates the CREATE flow only. X is the case that splits
 * them: its create stays off, but its adopted campaigns are live and spending, and campaign-service
 * serves their metrics (`TWITTER_METRICS_ENABLED`) through the monitor cutover
 * (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`). Tying the monitor to create would keep that spend out of
 * sight whatever ops enable. So an explicit `monitorable` wins, and only an omitted one falls back
 * to "offered unless create is disabled". Whether the read is then served is the server's answer: the
 * panel shows its "metrics not enabled" or "restricted" notice when it is not.
 */
export function campaignPlatformMonitorable(platform: CampaignPlatform): boolean {
  const option = CAMPAIGN_PLATFORMS.find((p) => p.id === platform);
  return option !== undefined && (option.monitorable ?? !option.disabled);
}

/**
 * Delivery types — the second campaign selector (after the program type). Both are selectable.
 *
 * Email has Plan; its Implement and Monitor panels are pending (LFXV2-3197 for the template
 * picker the staging form needs, and a UI route to the HubSpot metrics read for Monitor). It has
 * no Optimize tab at all — `HubSpotDispatcher` implements no `StatusToggler`, because staging
 * produces a draft a human sends and nothing is left running to pause.
 */
export const CAMPAIGN_DELIVERY_TYPES: readonly CampaignDeliveryTypeOption[] = [
  { id: 'paid-marketing', label: 'Paid Marketing', breadcrumbLabel: 'Paid Marketing' },
  { id: 'email', label: 'Email', breadcrumbLabel: 'Email' },
  { id: 'survey', label: 'Survey & Report', breadcrumbLabel: 'Survey & Report' },
  // The wire value of the newsletter surface. Never offered in the delivery picker: the page
  // reaches it through the first selector's Newsletter entry (CAMPAIGN_NEWSLETTER_PROGRAM_OPTION).
  { id: 'newsletter', label: 'Newsletter', breadcrumbLabel: 'Newsletter Campaigns' },
] as const;

export const CAMPAIGN_PROGRAM_TYPES: readonly CampaignProgramTypeOption[] = [
  {
    id: 'events',
    label: 'Events Campaigns',
    breadcrumbLabel: 'Events Campaigns',
    urlLabel: 'Event Page URL',
    urlPlaceholder: 'https://events.linuxfoundation.org/your-event/',
    urlHelp: 'Paste any LF event page — dates and details are scraped live, not from AI memory.',
    goalLabel: 'Conversions / Registrations',
    audiencePlaceholder: 'e.g., Cloud-native developers, DevOps engineers',
    valuePropPlaceholder: 'e.g., Free registration, 200+ sessions, hands-on labs with industry experts',
  },
  {
    id: 'education',
    label: 'Education Campaigns',
    breadcrumbLabel: 'Education Campaigns',
    urlLabel: 'Course / Training Page URL',
    urlPlaceholder: 'https://training.linuxfoundation.org/training/your-course/',
    urlHelp: 'Paste any LF Training page — course details are scraped live, not from AI memory.',
    goalLabel: 'Conversions / Enrollments',
    audiencePlaceholder: 'e.g., IT professionals seeking certifications, career changers',
    valuePropPlaceholder: 'e.g., Industry-recognized certification, self-paced learning, exam bundle discounts',
  },
] as const;

export const CAMPAIGN_GOALS: readonly CampaignGoalOption[] = [
  { id: 'conversions', label: 'Conversions / Registrations' },
  { id: 'brand-awareness', label: 'Brand Awareness' },
  { id: 'traffic', label: 'Traffic / Clicks' },
  { id: 'lead-generation', label: 'Lead Generation' },
  { id: 'engagement', label: 'Engagement' },
] as const;

/**
 * Reddit's own budget ceiling, mirrored from campaign-service.
 *
 * `internal/platform/reddit/client.go` caps `BudgetUSD` at this value to stay below the int64
 * micro-dollar overflow, rejecting anything larger during dispatch. Creation is async, so an
 * unguarded over-cap budget becomes a dead job rather than a refused request.
 */
export const REDDIT_MAX_BUDGET_USD = 1_000_000_000;

/**
 * Reddit's minimum spend per day, mirrored from campaign-service (`internal/platform/reddit/budget_floor.go`, cs#703).
 * Reddit refuses a lifetime budget that works out below it over the flight, and a daily budget below it.
 */
export const REDDIT_MIN_DAILY_SPEND_USD = 5;

/** Milliseconds in a UTC day, for measuring a campaign flight between two `YYYY-MM-DD` dates. */
export const CAMPAIGN_DAY_MS = 24 * 60 * 60 * 1000;

/** A campaign form's `YYYY-MM-DD` start or end date. */
export const CAMPAIGN_ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The Reddit budget the Implementation tab starts from. Not derived from the brief, so a brief switch
 * on a live mount resets the field to this rather than keeping the previous brief's figure (#4589).
 */
export const DEFAULT_REDDIT_BUDGET_USD = 500;

/**
 * The image sizes Reddit image ads work in (#7304, from the Reddit reviewer's walkthrough of 16 Dec): portrait 4:5,
 * square 1:1 and landscape 16:9, with 1200×628 (about 1.91:1) also accepted as landscape. Reddit offers vertical
 * placements too, but they do not perform, so a vertical image is not accepted. Checked by shape, within
 * {@link REDDIT_IMAGE_RATIO_TOLERANCE_PERCENT}; the sizes are the ones to ask a designer for.
 */
export const REDDIT_IMAGE_SIZES: readonly RedditImageSize[] = [
  { label: 'Portrait', ratio: '4:5', width: 1080, height: 1350 },
  { label: 'Square', ratio: '1:1', width: 1080, height: 1080 },
  { label: 'Landscape', ratio: '16:9', width: 1920, height: 1080 },
  { label: 'Landscape', ratio: '1.91:1', width: 1200, height: 628 },
];

/**
 * How far a Reddit image's aspect ratio may sit from one of {@link REDDIT_IMAGE_SIZES}, in percent of it (#7304). A whole
 * number, so the check compares integer cross-products and an image exactly at the limit is not lost to rounding.
 */
export const REDDIT_IMAGE_RATIO_TOLERANCE_PERCENT = 1;

/**
 * The Meta, LinkedIn and Microsoft budgets the Implementation tab starts from, on the Reddit budget's
 * terms: a brief switch on a live mount resets each to this (#4624). A brief with a total then seeds
 * Meta and LinkedIn with their share of it (#6993); without one, LinkedIn takes the strategy's lifetime budget when there is one.
 */
export const DEFAULT_META_BUDGET_USD = 500;
export const DEFAULT_LINKEDIN_BUDGET_USD = 500;
export const DEFAULT_MICROSOFT_BUDGET_USD = 500;

/**
 * The platforms whose budget the brief's total seeds (#6993), in the order they take any leftover cent. Microsoft and X
 * take no share: Microsoft's daily budget may run with no end date, and X's budget is typed, never generated.
 */
export const CAMPAIGN_BRIEF_BUDGET_PLATFORMS = ['google-ads', 'linkedin-ads', 'meta-ads', 'reddit-ads'] as const;

/**
 * The Google daily budget the Implementation tab starts from when the brief carries no total to
 * divide over the flight (#4847). A DAILY figure, like the Microsoft budget and the Meta and LinkedIn
 * budgets in their default mode, and unlike Reddit's lifetime cap: campaign-service creates the
 * Google budget with no period, which Google treats as an average daily budget.
 */
export const DEFAULT_GOOGLE_DAILY_BUDGET_USD = 500;

/**
 * The smallest Google daily budget the Implementation tab accepts (its `budgetUsd` control's
 * `Validators.min`), and so the floor the brief seed holds a divided total to (#1614): a seed below it
 * would open the tab with Create blocked on a value nobody typed.
 */
export const GOOGLE_MIN_DAILY_BUDGET_USD = 1;

/** The LinkedIn targeting profile the Implementation tab starts from, and resets to when a brief carries no LinkedIn copy (#4624). */
export const DEFAULT_LINKEDIN_TARGETING_PROFILE: LinkedInTargetingProfile = 'cloud-native';

/** The create request field an edited LinkedIn targeting profile rides in (#5546), as a refusal names it. */
export const LINKEDIN_TARGETING_PROFILE_EDIT_FIELD = 'linkedInConfig.targetingProfileEdit';

/** The request field a refused LinkedIn daily cap (#5774) is reported against. */
export const LINKEDIN_DAILY_CAP_FIELD = 'linkedInConfig.dailyCapUsd';

/**
 * Selections campaign-service resolves to another configured profile before reading its facets:
 * `custom` reads `cloud-native` (`internal/platform/linkedin/targeting.go` `buildTargetingCriteria`,
 * and `validatePrerequisites` in `client.go`). The Implement tab shows, and the BFF checks an edit
 * against, the profile the selection resolves to.
 */
export const LINKEDIN_TARGETING_PROFILE_ALIASES: Readonly<Partial<Record<LinkedInTargetingProfile, LinkedInTargetingProfile>>> = {
  custom: 'cloud-native',
};

export const CAMPAIGN_JOB_POLL_INTERVAL_MS = 2000;

/**
 * Pacing thresholds (percentage of budget spent).
 *   pacingPct < 50  → underspending
 *   pacingPct <= 90 → normal
 *   pacingPct <= 100 → constrained
 *   pacingPct > 100 → overspending (130 marks severe)
 */
export const CAMPAIGN_PACING_THRESHOLDS = {
  underspending: 50,
  normal: 90,
  constrained: 100,
  overspending: 130,
} as const;

/**
 * Per-platform thresholds for the Optimize tab's action items.
 *
 * These values are EXACTLY what each platform's service used before they were named — this
 * constant changes no behavior. It exists because the same two rules carry three different
 * numbers, and the divergence is accidental: nothing in the code or the tickets states a reason
 * why LinkedIn should flag a click-through rate Meta considers healthy, or why Reddit should
 * tolerate five times as many unconverted clicks as Meta.
 *
 * Naming them here makes the drift greppable and reviewable in one place. Converging them is a
 * separate decision (LFXV2-3314) precisely because it CHANGES which alerts fire on live
 * campaigns, and that is not a change to make silently while extracting constants.
 *
 * Units, since the three fields are not in the same kind of quantity:
 *
 *   lowCtrPct                — PERCENTAGE POINTS, not a ratio. `0.3` means 0.3%, and the rule
 *                              fires when a campaign's `ctr` is below it. Each service builds
 *                              that `ctr` itself as `(clicks / impressions) * 100` — it is not
 *                              read from the platform — so the scale is set locally and a
 *                              builder switching to the raw ratio would silence every one of
 *                              these rules rather than error.
 *   clicksWithoutConversions — a COUNT of clicks. The rule fires above it, with zero
 *                              conversions.
 *   minImpressions           — a COUNT of impressions. Consumers guard with `impressions >
 *                              minImpressions`, so a campaign AT the value is suppressed too —
 *                              the rule needs strictly more. Exists because a click-through rate
 *                              over a handful of impressions is noise.
 *
 * LinkedIn's rule (the BFF's legacy monitor read, removed in #7528) had no impression floor and
 * instead required `ctr > 0`; the entry is kept as the record of it. The two are not
 * equivalent, and the difference is visible on any campaign whose CTR is genuinely low on thin
 * volume. One click on 400 impressions is 0.25%: under LinkedIn's rule that clears `ctr > 0` and
 * sits below `lowCtrPct`, so it alerts on a sample of 400; under Meta's it never reaches the
 * predicate, because 400 is not `> 500`. Neither is wrong — they are different bets about when a
 * rate is worth believing — and recording `null` states what LinkedIn actually has rather than
 * inventing a floor for it.
 */
export const CAMPAIGN_ALERT_THRESHOLDS = {
  'linkedin-ads': { lowCtrPct: 0.3, clicksWithoutConversions: 50, minImpressions: null },
  'meta-ads': { lowCtrPct: 0.5, clicksWithoutConversions: 20, minImpressions: 500 },
  'reddit-ads': { lowCtrPct: 0.3, clicksWithoutConversions: 100, minImpressions: 1000 },
} as const;

/** Official vendor brand colors — external to the LFX design system (not in lfxColors). */
export const PLATFORM_BRAND_COLORS: Readonly<Record<CampaignPlatform, string>> = {
  'google-ads': '#4285F4',
  'linkedin-ads': '#0077B5',
  'reddit-ads': '#FF4500',
  'meta-ads': '#1877F2',
  'microsoft-ads': '#00A4EF',
  'twitter-ads': '#000000',
};

export const PLATFORM_DEFAULT_COLOR = '#6B7280';

/**
 * Character bounds for the SEARCH ad's copy and for sitelink extensions.
 *
 * The three Google DISPLAY entries this used to carry — `displayHeadline: 40`,
 * `displayDescription`, `displayBusinessName` — are gone, and not merely because nothing read them.
 * A responsive display ad's headline is bounded at **30** upstream
 * (`internal/platform/googleads/display_creative.go`'s `maxDisplayHeadlineWeight`), so the 40 here
 * was a figure no code enforced and no platform accepts. Google's display, Demand Gen and
 * Performance Max bounds now live per channel in {@link GOOGLE_CREATIVE_FIELD_SPECS}, where the fact
 * that they DIFFER between channels is visible instead of flattened into one shared name.
 */
export const CAMPAIGN_CHAR_LIMITS = {
  searchHeadline: 30,
  searchDescription: 90,
  sitelinkHeadline: 25,
  sitelinkDescription: 35,
} as const;

/**
 * The query parameter the paid campaigns page keeps the event URL in (#4756), so a reload, a second
 * tab or a shared link can prefill Planning and offer the saved brief again instead of opening blank.
 */
export const CAMPAIGN_EVENT_URL_QUERY_PARAM = 'event';

/**
 * The longest `?event=` value Planning will take from the address. The parameter is caller-supplied
 * input, so it is bounded before it is parsed or put in the form; real event URLs are far shorter.
 */
export const CAMPAIGN_EVENT_URL_MAX_LENGTH = 2048;

export const CAMPAIGN_BUDGET_DEFAULTS = {
  searchBudgetPct: 70,
  displayBudgetPct: 30,
} as const;

/**
 * Each platform's short name, as a sentence or a table row names it ("Not reported by LinkedIn", the budget across
 * channels in #6869). Separate from the picker's labels ("LinkedIn Ads").
 */
export const CAMPAIGN_PLATFORM_SHORT_NAMES: Readonly<Record<CampaignPlatform, string>> = {
  'google-ads': 'Google Ads',
  'microsoft-ads': 'Microsoft Advertising',
  'linkedin-ads': 'LinkedIn',
  'meta-ads': 'Meta',
  'reddit-ads': 'Reddit',
  'twitter-ads': 'X',
};

export const VALID_CAMPAIGN_STATUSES: ReadonlySet<CampaignStatus> = new Set<CampaignStatus>(['enabled', 'paused', 'removed', 'limited', 'draft']);

/**
 * The indexed campaign statuses that mean "running upstream", and therefore offer PAUSE.
 *
 * `created_degraded` belongs here even though it reads like a failure: it records that the
 * campaign's wiring was never verified, NOT that the campaign is stopped. Such a campaign is live
 * and spending, campaign-service accepts a pause for it, and it REFUSES a resume with 409. Leaving
 * it out is therefore the expensive mistake in both directions — the UI would offer the one action
 * upstream rejects, on exactly the campaign where an operator most needs the pause lever.
 *
 * `enabled` is deliberately ABSENT. It is a Google Ads platform-level status word, never a value
 * campaign-service writes to `campaigns.status` — the service's status vocabulary is the
 * `CampaignStatus*`/`CampaignRun*` constants in `internal/domain/model/campaign.go`, and the
 * string `"enabled"` does not appear in that package at all. Listing it here mapped a value the
 * index never produces onto Pause, which is the fail-OPEN direction this pair exists to avoid: an
 * unknown status must land on `unavailable`, not on a button. `RESUMABLE_CAMPAIGN_STATUSES` never
 * listed it, so the two sets now agree about which vocabulary they are speaking.
 *
 * Compared case-insensitively against `CampaignIndexDoc.status`, which is a free string sourced
 * from the index rather than a closed enum.
 */
export const RUNNING_CAMPAIGN_STATUSES: ReadonlySet<string> = new Set<string>(['created', 'created_degraded', 'active']);

/**
 * The statuses campaign-service will accept a RESUME (`ACTIVE`) for.
 *
 * Mirrors `model.CampaignStatusToggleable` in lfx-v2-campaign-service, which returns true for
 * exactly `created`, `active` and `paused` — every other status is refused with a 409. This is the
 * ALLOW-list half of the pair, and it is deliberately an allow-list rather than the complement of
 * a deny-list: `campaigns.status` is unconstrained TEXT upstream, so a status this file has never
 * seen (a typo, an addition, upstream drift) must fail CLOSED — rendered as unavailable — rather
 * than fail open into a Resume button that is guaranteed to 409.
 *
 * `created_degraded` is absent on purpose, and that is not the same statement as
 * RUNNING_CAMPAIGN_STATUSES including it. The service's exception for that status is PAUSE-ONLY
 * and lives at its `ToggleCampaignStatus` call site, not in the direction-blind predicate: such a
 * campaign is spending (so it must offer Pause) and cannot be resumed until it is reconciled (so
 * it must never offer Resume). The two sets answer different questions and legitimately differ.
 */
export const RESUMABLE_CAMPAIGN_STATUSES: ReadonlySet<string> = new Set<string>(['created', 'active', 'paused']);

/**
 * The wire `status` reduced to something string methods are safe on.
 *
 * `status` is typed `string`, but that is a compile-time claim about a shape nothing validates:
 * the BFF spreads index docs through untouched (`listBriefCampaigns`), so a missing or non-string
 * status reaches the UI intact. Every consumer that lowercases one needs the same guard, so it
 * lives here once rather than being re-derived per call site — `campaignToggleAction` had it and
 * `unavailableReasonFor` did not, which put the crash back one function over.
 *
 * `''` is the deliberate result for a non-string: it misses every status set and every key in
 * `CAMPAIGN_UNAVAILABLE_REASONS`, so callers land on their existing unknown-status arm instead of
 * gaining a new branch. See [[absence-cannot-carry-new-meaning]] — this is a normalizer, not a
 * signal that something is wrong.
 */
export function normalizeCampaignStatus(status: string): string {
  return typeof status === 'string' ? status.toLowerCase() : '';
}

/**
 * The status each campaign row is in, as the toggle button must present it.
 *
 * Three states rather than a boolean, because a boolean can only ever mean "Pause or Resume" and
 * upstream has a third answer. `pending`, `group_created`, `unconfirmed` and any status not yet
 * known here are all rejected by `model.CampaignStatusToggleable`, so a two-state UI silently
 * files them under Resume and offers an action guaranteed to fail with a 409.
 *
 * Derived from the two status sets rather than hand-listed, so adding a status upstream cannot
 * quietly re-expose the doomed button: anything outside both sets lands on `unavailable`.
 *
 * `platform` is the second, independent reason to refuse: a campaign on a platform this app does
 * not offer is unavailable at ANY status, because the BFF rejects the platform before the status
 * is ever consulted. It is optional so the status-only question remains askable, and an omitted
 * platform is not read as an unsupported one.
 */
export function campaignToggleAction(status: string, platform?: string): CampaignToggleAction {
  // Platform is checked FIRST and independently of status, because it is the stronger refusal:
  // a `created` row on a platform outside `TOGGLEABLE_CAMPAIGN_PLATFORMS` is refused by the BFF's
  // platform check, so deciding on status alone would hand it an enabled button whose every click
  // 400s.
  //
  // An ABSENT platform is not treated as unsupported. `platform` is optional so the status-only
  // question stays askable, and a row whose platform this UI cannot read must not be silently
  // demoted to `unavailable` — that would fail closed on a campaign that is probably fine. The
  // row-building caller always passes it; the BFF remains the enforcing boundary either way.
  if (platform !== undefined && !TOGGLEABLE_CAMPAIGN_PLATFORMS.has(platform)) {
    return 'unavailable';
  }
  // Total in `status`, matching how the platform check above is already total. `status` is typed
  // `string`, but that is a compile-time claim about a wire shape nothing validates: the BFF
  // spreads index docs through untouched (`listBriefCampaigns`), so a missing or non-string
  // `status` reaches here intact and `.toLowerCase()` would throw a TypeError.
  //
  // The blast radius is what makes this worth a guard rather than a cast. The call sits inside the
  // `campaignRows` computed, so one malformed doc takes out the ENTIRE campaigns section for every
  // row — and Angular re-throws on each change-detection pass. That is a fail-OPEN blank panel on
  // campaigns that are live and spending, which is the direction this pair exists to prevent.
  //
  // `''` already lands on `unavailable` through the two misses below, so no other arm changes.
  const normalized = normalizeCampaignStatus(status);
  if (RUNNING_CAMPAIGN_STATUSES.has(normalized)) {
    return 'pause';
  }
  if (RESUMABLE_CAMPAIGN_STATUSES.has(normalized)) {
    return 'resume';
  }
  return 'unavailable';
}

/**
 * Why a row's toggle is disabled, in words the operator can act on.
 *
 * Named per status rather than a single "cannot be changed": these cases have genuinely different
 * remedies. `pending` resolves itself when the dispatch settles; the partial-orphan statuses need
 * reconciliation before the platform will accept anything; `deleted` is terminal. A generic
 * message would send someone to look for a problem that is about to disappear on its own.
 *
 * Deliberately not enumerated by count here — a doc that says "the three cases" goes stale the
 * moment a key is added, and the keys below are the list.
 */
export const CAMPAIGN_UNAVAILABLE_REASONS: Readonly<Record<string, string>> = {
  pending: 'Still being created. Pause and resume become available once it finishes.',
  group_created: 'Only partly created upstream. It needs to be reconciled before it can be paused or resumed.',
  unconfirmed: 'Its creation outcome is unconfirmed. It needs to be reconciled before it can be paused or resumed.',
  deleted: 'This campaign has been removed.',
};

/** Fallback for a status this UI has never seen — see `campaignToggleAction` on failing closed. */
export const CAMPAIGN_UNAVAILABLE_DEFAULT_REASON = 'This campaign is not in a state that can be paused or resumed.';

/**
 * The platforms whose campaigns this app can actually toggle.
 *
 * Deliberately NOT derived from `CAMPAIGN_PLATFORMS`' `disabled` flag. That flag gates the CREATE
 * flow, and a campaign reaches this app either by being created here or by being ADOPTED
 * (`CAMPAIGN_ADOPT_PLATFORMS`). X is the case that splits them: its create stays disabled, but an
 * adopted X campaign is live and spending, and campaign-service's status toggle serves X. Tying
 * pause to create would leave that spend with no stop button in LFX One.
 *
 * So the set is the create-enabled platforms plus the adoptable ones, listed explicitly because
 * `CAMPAIGN_ADOPT_PLATFORMS` lives in `campaign-optimize.constants`, which imports this file. The
 * shared constants spec pins it to exactly that union, so enabling a create platform or adding an
 * adopt platform without updating this list goes red. The BFF's `CAMPAIGN_SERVICE_STATUS_PLATFORMS`
 * (`campaign.controller.ts`) is derived from this set, so the control the UI offers and the
 * request the server accepts cannot drift apart.
 *
 * Note an adopted row can be PAUSED but not resumed through LFX One: campaign-service refuses
 * `ACTIVE` on every adopted row with 409 `campaign_adopted` (it never recorded the child ids its
 * cascade flips). A row it marks `adopted` withholds Resume per row (`campaignResumeAdoptedReason`);
 * an older adopted row without the field offers Resume, and the refusal is shown when it 409s. X
 * rows created from LFX One resume like any other platform's (TW4).
 */
export const TOGGLEABLE_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<string>([
  'google-ads',
  'microsoft-ads',
  'linkedin-ads',
  'meta-ads',
  'reddit-ads',
  'twitter-ads',
] satisfies CampaignPlatform[]);

/**
 * Why a row's toggle is disabled because of its PLATFORM rather than its status.
 *
 * Separate from `CAMPAIGN_UNAVAILABLE_REASONS` because the remedy is different in kind: a status
 * reason describes something that changes on its own or after reconciliation, whereas this one
 * will not change until the platform ships in this app. Telling an operator to wait would be
 * false.
 */
export const CAMPAIGN_UNAVAILABLE_PLATFORM_REASON = 'Pause and resume are not available for this platform in LFX One yet.';

/**
 * Why the toggle is disabled when the DEPLOYMENT has not enabled status changes.
 *
 * A third kind of reason, and the only one that is about the environment rather than the campaign:
 * `/list` is ungated while the toggle route refuses every UUID with
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE` unset. Worded as a deployment capability so an
 * operator escalates to whoever owns the flag instead of hunting for a fault in the campaign.
 */
export const CAMPAIGN_UNAVAILABLE_DEPLOYMENT_REASON = 'Pause and resume are not enabled for this deployment.';

/**
 * What a toggle refused with 412 tells the operator to do: REFRESH, not retry.
 *
 * A 412 means another editor moved this campaign since the list was read, so the validator this
 * row holds is dead. Retrying replays the same dead validator and earns the same 412 — the fresh
 * etag is only written on the success arm, so a failed toggle leaves the row falling back to the
 * one it was read with. "Try again", which is what every failure used to say, therefore names the
 * one action that provably cannot work here.
 *
 * Says nothing about which way the campaign is now pointing, unlike the per-direction copy below.
 * That is the honest answer: after a concurrent edit this view no longer knows the campaign's
 * status, and the direction wording is only true when the toggle failed WITHOUT anything moving.
 */
export const CAMPAIGN_TOGGLE_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it. Refresh the campaign list to see its current status before trying again.';

/**
 * Why a toggle failed when the campaign did NOT move — worded per direction.
 *
 * The outcome differs by direction and both are about money. A failed pause leaves the campaign
 * RUNNING; a failed resume leaves it PAUSED. Stating "it has not been paused" after a failed
 * resume is the exact inversion of the truth: it describes a campaign that is spending when the
 * campaign is in fact dark.
 *
 * Only correct for failures where nothing moved — a transport drop, a 5xx, a refusal upstream.
 * The 412 case gets `CAMPAIGN_TOGGLE_CONFLICT_MESSAGE` instead, because there the premise of both
 * sentences ("it is still …") is exactly what stopped being true.
 *
 * Keyed on `CampaignToggleAction` minus `'unavailable'`, not on a re-spelled literal union: this
 * map is only ever read for a DIRECTION that was actually attempted, and `unavailable` never is —
 * `toggleCampaign` returns before dispatching for it. Deriving the key set with `Exclude` keeps
 * that relationship checked, so renaming a direction on the type breaks this map instead of
 * silently leaving it keyed on a word nothing produces.
 */
export const CAMPAIGN_TOGGLE_FAILURE_MESSAGES: Readonly<Record<Exclude<CampaignToggleAction, 'unavailable'>, string>> = {
  pause: 'Could not pause this campaign. It is still running — try again.',
  resume: 'Could not resume this campaign. It is still paused — try again.',
};

/**
 * Why a toggle's outcome is UNKNOWN — worded per direction. Used when nothing the BFF wrote says the
 * toggle was refused: no answer at all, a proxy's or gateway's own response, or campaign-service's
 * "unconfirmed" wording. The change may have reached the ad platform, so this never says the
 * campaign "is still" anything; the operator checks the platform before trying again.
 */
export const CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES: Readonly<Record<Exclude<CampaignToggleAction, 'unavailable'>, string>> = {
  pause: 'The pause could not be confirmed. The campaign may already be paused — verify its status in the ad platform before trying again.',
  resume: 'The resume could not be confirmed. The campaign may already be running and spending — verify its status in the ad platform before trying again.',
};

/**
 * The button's visible word per action. `unavailable` still names an action — the button is
 * disabled, not blank.
 *
 * Keyed on `CampaignToggleAction` rather than on a re-spelled literal union so this map cannot
 * drift from the type `campaignToggleAction` returns. A member added to or renamed in the type
 * fails to compile HERE; the hand-written copy would have kept compiling and produced `undefined`
 * on the new action at runtime — a blank button on a campaign that is spending.
 */
export const CAMPAIGN_TOGGLE_LABELS: Readonly<Record<CampaignToggleAction, string>> = {
  pause: 'Pause',
  resume: 'Resume',
  unavailable: 'Unavailable',
};

/**
 * Why a `zero_delivery` finding offers no lever for a campaign that is already paused. The finding
 * only ever offers Pause: resuming a campaign from a "not delivering" finding would restart spend.
 */
export const CAMPAIGN_FINDING_ALREADY_PAUSED_REASON = 'This campaign is already paused.';

/**
 * Shown beside a Microsoft keyword's actions when the previous one is UNCONFIRMED. The actions stay
 * offered — pausing or removing a keyword only reduces spend — but the operator checks first.
 */
export const MICROSOFT_KEYWORD_PREVIOUS_UNCONFIRMED_NOTE = 'Previous attempt not confirmed — verify in Microsoft Advertising before retrying.';

/**
 * campaign-service's exact sentences (lower case) for a Microsoft keyword read that is unavailable
 * rather than failed, by HTTP status. Compared whole, never by pattern; see `isNotConnectedError`
 * in the Microsoft keyword table for where each comes from upstream.
 */
export const MICROSOFT_KEYWORDS_NOT_CONNECTED_MESSAGES: Readonly<Record<404 | 400, readonly string[]>> = {
  404: ['no microsoft ads connection configured for this project'],
  400: ['keyword and audience insights are not supported for this platform', 'keyword insights is not supported for this platform'],
};

/**
 * Visible label of each keyword action outcome state, shared by the Google and Microsoft keyword
 * tables. An UNCONFIRMED action may already have applied, and a retried REMOVE is irreversible, so
 * it is never worded as a failure.
 */
export const KEYWORD_ACTION_OUTCOME_LABELS: Readonly<Record<KeywordActionOutcome['state'], string>> = {
  done: 'Done',
  unconfirmed: 'Unconfirmed',
  failed: 'Failed',
};

/** Text colour of each keyword action outcome state, on the brand scales. */
export const KEYWORD_ACTION_OUTCOME_CLASSES: Readonly<Record<KeywordActionOutcome['state'], string>> = {
  done: 'text-emerald-600',
  unconfirmed: 'text-amber-600',
  failed: 'text-red-600',
};

/**
 * What the toggle is DOING, worded for an assistive-technology announcement, per direction.
 *
 * Present progressive because this is announced while the request is out — "Pausing" is a claim
 * about an attempt in progress, which is exactly what is true at that moment. The completed forms
 * live in `CAMPAIGN_TOGGLE_DONE_VERBS` and are announced only from a CONFIRMED response.
 *
 * Split out of the template because the pending state is now announced from a live region rather
 * than an `aria-label` swap on the button: a native `disabled` button leaves the focus order, and
 * screen readers do not reliably announce attribute changes on an unfocused, disabled element.
 */
export const CAMPAIGN_TOGGLE_PENDING_VERBS: Readonly<Record<Exclude<CampaignToggleAction, 'unavailable'>, string>> = {
  pause: 'Pausing',
  resume: 'Resuming',
};

/**
 * What the toggle DID, for the completion announcement.
 *
 * Only ever used on a confirmed response arm. The service's reported status is what decides the
 * wording at the call site — a `created_degraded` campaign is paused upstream while its row status
 * deliberately does not move, so the announcement must not promise a transition the service
 * declined to record.
 */
export const CAMPAIGN_TOGGLE_DONE_VERBS: Readonly<Record<Exclude<CampaignToggleAction, 'unavailable'>, string>> = {
  pause: 'Paused',
  resume: 'Resumed',
};

export const GADS_STATUS_ENUM: Partial<Record<number, CampaignStatus>> = {
  2: 'enabled',
  3: 'paused',
  4: 'removed',
};

// ---------------------------------------------------------------------------
// Campaign Name Convention
// ---------------------------------------------------------------------------
// Format: "Program | Base Name | Region | Objective | Targeting | Ad Format | Project | Funnel | Date"
// Example: "Events | KubeCon NA 2025 | EMEA | Conversions | Intent | Search | CNCF | MoFU | 2025-06-01"

export const CAMPAIGN_NAME_FIELDS = ['program', 'baseName', 'region', 'objective', 'targeting', 'adFormat', 'project', 'funnelStage', 'dateSuffix'] as const;

export const CAMPAIGN_NAME_DELIMITER = ' | ';

export function parseCampaignName(raw: string): ParsedCampaignName {
  const parts = raw.split(CAMPAIGN_NAME_DELIMITER);
  return {
    program: parts[0] || '',
    baseName: parts[1] || '',
    region: parts[2] || '',
    objective: parts[3] || '',
    targeting: parts[4] || '',
    adFormat: parts[5] || '',
    project: parts[6] || '',
    funnelStage: parts[7] || '',
    dateSuffix: parts[8] || '',
    raw,
  };
}

// ---------------------------------------------------------------------------
// LinkedIn Ads Constants
// ---------------------------------------------------------------------------

export const LINKEDIN_API_VERSION = '202602';

/**
 * LinkedIn single image ad text limits, in characters (code points). campaign-service's
 * `createDarkPost` (`internal/platform/linkedin/client.go`) cuts the normalized intro text at 600
 * runes and the headline at 200 without saying so, so the Implement tab refuses longer copy rather
 * than let campaign-service shorten it (`linkedInVariantTextError`).
 */
export const LINKEDIN_CHAR_LIMITS = {
  introText: 600,
  headline: 200,
} as const;

/**
 * The fewest ad variants a LinkedIn create takes: campaign-service refuses an empty set before
 * anything is created (`len(cfg.Variants) == 0`, `internal/dispatch/linkedin.go`).
 */
export const LINKEDIN_MIN_VARIANTS = 1;

/**
 * The most ad variants the Implement tab offers. campaign-service sets no cap of its own, and every
 * variant becomes one creative, so this is LinkedIn's: at most 15 ACTIVE creatives per campaign
 * (LinkedIn Marketing API, "Account Structure and Hierarchy").
 */
export const LINKEDIN_MAX_VARIANTS = 15;

/**
 * The calls to action a LinkedIn variant may carry (#5764 rows 16–17), campaign-service's `CallToActionLabels`
 * (`internal/platform/linkedin/variants.go`, v1.0.38): the Posts API's `ContentCallToActionLabel` values. campaign-service
 * matches them exactly, so the create route sends each upper-cased.
 */
export const LINKEDIN_CALL_TO_ACTION_LABELS = [
  'APPLY',
  'DOWNLOAD',
  'VIEW_QUOTE',
  'LEARN_MORE',
  'SIGN_UP',
  'SUBSCRIBE',
  'REGISTER',
  'JOIN',
  'ATTEND',
  'REQUEST_DEMO',
  'SEE_MORE',
  'BUY_NOW',
  'SHOP_NOW',
] as const;

/** How each of `LINKEDIN_CALL_TO_ACTION_LABELS` reads in the LinkedIn variant editor; a missing or misspelt label fails type-checking. */
const LINKEDIN_CALL_TO_ACTION_TEXT: Record<(typeof LINKEDIN_CALL_TO_ACTION_LABELS)[number], string> = {
  APPLY: 'Apply',
  DOWNLOAD: 'Download',
  VIEW_QUOTE: 'View quote',
  LEARN_MORE: 'Learn more',
  SIGN_UP: 'Sign up',
  SUBSCRIBE: 'Subscribe',
  REGISTER: 'Register',
  JOIN: 'Join',
  ATTEND: 'Attend',
  REQUEST_DEMO: 'Request demo',
  SEE_MORE: 'See more',
  BUY_NOW: 'Buy now',
  SHOP_NOW: 'Shop now',
};

/** The calls to action the LinkedIn variant editor offers, in `LINKEDIN_CALL_TO_ACTION_LABELS` order. */
export const LINKEDIN_CALL_TO_ACTION_OPTIONS: readonly LinkedInCallToActionOption[] = LINKEDIN_CALL_TO_ACTION_LABELS.map((value) => ({
  value,
  label: LINKEDIN_CALL_TO_ACTION_TEXT[value],
}));

/**
 * The longest LinkedIn ad name and description, in runes after campaign-service's normalization (`maxCreativeNameLen`,
 * `maxDescriptionLen`). campaign-service cuts longer ones without saying so, so the create route refuses them instead.
 */
export const LINKEDIN_VARIANT_FIELD_LIMITS = {
  name: 255,
  description: 300,
} as const;

/**
 * The ad formats a LinkedIn create may name (#5764 row 19), campaign-service's `FormatSingleImage`, `FormatText`
 * (`internal/platform/linkedin/text_ads.go`, #586), `FormatCarousel` (`carousel.go`, #665), `FormatDocument`
 * (`documents.go`, #665) and `FormatBoost` (`boost.go`, #673). Omitted is the single-image default.
 */
export const LINKEDIN_AD_FORMATS = ['single_image', 'text', 'carousel', 'document', 'boost'] as const;

/** The formats the Implement tab's LinkedIn picker offers: every request format, plus `video` (#5764 row 18). */
export const LINKEDIN_AD_FORMAT_CHOICES = [...LINKEDIN_AD_FORMATS, 'video'] as const;

/** The field a LinkedIn boost refusal names (linuxfoundation/lfx-v2-campaign-service#673). */
export const LINKEDIN_BOOST_POST_FIELD = 'linkedInConfig.boostPost';

/**
 * A post a LinkedIn boost may sponsor, campaign-service's `postURNRe` (`internal/platform/linkedin/client.go`): exactly
 * `urn:li:share:<digits>` or `urn:li:ugcPost:<digits>`, the two references a creative accepts. Go's `\d` is ASCII only.
 */
export const LINKEDIN_BOOST_POST_URN_PATTERN = /^urn:li:(share|ugcPost):[0-9]+$/;

/** The field a LinkedIn Audience Expansion refusal names (linuxfoundation/lfx-v2-campaign-service#667). */
export const LINKEDIN_AUDIENCE_EXPANSION_FIELD = 'linkedInConfig.audienceExpansionEnabled';

/** The field a LinkedIn Audience Network refusal names (linuxfoundation/lfx-v2-campaign-service#667). */
export const LINKEDIN_OFFSITE_DELIVERY_FIELD = 'linkedInConfig.offsiteDeliveryEnabled';

/**
 * LinkedIn Text Ads limits (#5764 row 19), campaign-service's `TextAdHeadlineMaxChars`, `TextAdDescriptionMaxChars`
 * and `maxTextAds`: characters after the creative normalization, and text ads per campaign.
 */
export const LINKEDIN_TEXT_AD_LIMITS = {
  headline: 25,
  description: 75,
  ads: 100,
} as const;

/** The keys one LinkedIn text ad may carry, spelled exactly (`LinkedInTextAd`). */
export const LINKEDIN_TEXT_AD_REQUEST_KEYS = ['headline', 'description', 'imageUrn', 'imageAssetId'] as const;

/**
 * LinkedIn carousel limits (linuxfoundation/lfx-v2-campaign-service#665), campaign-service's `MinCarouselCards`,
 * `MaxCarouselCards`, `CarouselHeadlineMaxChars`, `CarouselIntroTextMaxChars` and `MaxCarouselLandingPageChars`
 * (`internal/platform/linkedin/carousel.go`): cards per carousel, characters after the creative normalization, bytes
 * of a card's destination link, and a card image's bytes and longest side (`MaxCarouselImageBytes`, `carouselImageMaxSide`).
 */
export const LINKEDIN_CAROUSEL_LIMITS = {
  minCards: 2,
  maxCards: 10,
  headline: 45,
  introText: 255,
  destinationBytes: 2000,
  imageBytes: 10_000_000,
  imageMaxSide: 4320,
} as const;

/** The keys one LinkedIn carousel card may carry, spelled exactly (`LinkedInCarouselCard`). */
export const LINKEDIN_CAROUSEL_CARD_REQUEST_KEYS = ['imageAssetId', 'headline', 'destinationUrl'] as const;

/**
 * The serving hold reasons LinkedIn holds an ad for on its own account (lfx-v2-campaign-service#874: the creative
 * state `held`), in campaign-service's lower case, with the words the Monitor's review badge names them by. A hold
 * of the campaign, group or account (a budget, a date) is not listed: the pacing figures already tell that story.
 */
export const LINKEDIN_CREATIVE_HOLD_REASON_LABELS: Readonly<Record<string, string>> = {
  form_hold: 'Lead form hold',
  processing_failed: 'Media processing failed',
  referred_content_quality_hold: 'Content quality hold',
  job_posting_on_hold: 'Job posting on hold',
  job_posting_invalid: 'Job posting invalid',
};

/** How many reasons the LinkedIn review badge names before it says how many more there are. */
export const LINKEDIN_CREATIVE_REVIEW_MAX_REASONS = 5;

/** How many reasons the Reddit ad review badge names before it says how many more there are (#862). */
export const REDDIT_AD_REVIEW_MAX_REASONS = 5;

/** The field a LinkedIn carousel card list refusal names (campaign-service#665). */
export const LINKEDIN_CAROUSEL_CARDS_FIELD = 'linkedInConfig.carouselCards';

/** The field a LinkedIn carousel intro text refusal names (campaign-service#665). */
export const LINKEDIN_CAROUSEL_INTRO_TEXT_FIELD = 'linkedInConfig.carouselIntroText';

/**
 * LinkedIn document ad limits (linuxfoundation/lfx-v2-campaign-service#665), campaign-service's `DocumentTitleMaxChars`
 * and `DocumentIntroTextMaxChars` (`internal/platform/linkedin/documents.go`): characters after the creative
 * normalization. `recommendedIntroText` is LinkedIn's recommended length for a document's intro text, which the Implement
 * tab suggests without refusing a longer one (decision 2026-11-25: the limit stays 600).
 */
export const LINKEDIN_DOCUMENT_LIMITS = {
  title: 70,
  introText: 600,
  recommendedIntroText: 150,
} as const;

/** The field a LinkedIn document asset refusal names (campaign-service#665). */
export const LINKEDIN_DOCUMENT_ASSET_FIELD = 'linkedInConfig.documentAssetId';

/** The field a LinkedIn document title refusal names (campaign-service#665). */
export const LINKEDIN_DOCUMENT_TITLE_FIELD = 'linkedInConfig.documentTitle';

/** The field a LinkedIn document intro text refusal names (campaign-service#665). */
export const LINKEDIN_DOCUMENT_INTRO_TEXT_FIELD = 'linkedInConfig.documentIntroText';

/** A LinkedIn document's request keys, spelled exactly, with the field each refusal names, in the order they are checked. */
export const LINKEDIN_DOCUMENT_REQUEST_FIELDS = [
  ['documentAssetId', LINKEDIN_DOCUMENT_ASSET_FIELD],
  ['documentTitle', LINKEDIN_DOCUMENT_TITLE_FIELD],
  ['documentIntroText', LINKEDIN_DOCUMENT_INTRO_TEXT_FIELD],
] as const;

/** The field a LinkedIn targeting refusal names (#5764 rows 8–11). */
export const LINKEDIN_TARGETING_FIELD = 'linkedInConfig.targeting';

/**
 * LinkedIn custom targeting limits (#5764 rows 8–11), campaign-service's `MaxTargetingClauses`, `maxFacetValues` and
 * `maxEmployerFacetValues` (`internal/platform/linkedin/targeting_criteria.go`, #552): include clauses, distinct values
 * per facet, and distinct employers (by id) per employers list, including the merged `employerExclusions`.
 */
export const LINKEDIN_TARGETING_LIMITS = {
  clauses: 10,
  facetValues: 100,
  employerValues: 200,
} as const;

/** LinkedIn's nine company-size buckets, campaign-service's `staffCountRangeValues`: the only `staffCountRanges` values. */
export const LINKEDIN_STAFF_COUNT_RANGES = [
  'urn:li:staffCountRange:(1,1)',
  'urn:li:staffCountRange:(2,10)',
  'urn:li:staffCountRange:(11,50)',
  'urn:li:staffCountRange:(51,200)',
  'urn:li:staffCountRange:(201,500)',
  'urn:li:staffCountRange:(501,1000)',
  'urn:li:staffCountRange:(1001,5000)',
  'urn:li:staffCountRange:(5001,10000)',
  'urn:li:staffCountRange:(10001,2147483647)',
] as const;

/**
 * The facets `linkedInConfig.targeting` accepts, campaign-service's `targetingFacets`: each value's shape (a pattern,
 * or `null` for `LINKEDIN_STAFF_COUNT_RANGES`) and whether LinkedIn takes it only under `include`. Ids are numeric with
 * no leading zero. `employers` is recognised by its key, not by an attribute here: its values compare by id and are
 * capped at `LINKEDIN_TARGETING_LIMITS.employerValues` (see `linkedInTargetingRefusal`).
 */
export const LINKEDIN_TARGETING_FACETS: Readonly<Record<string, { pattern: RegExp | null; includeOnly: boolean }>> = {
  skills: { pattern: /^urn:li:skill:[1-9][0-9]{0,18}$/, includeOnly: false },
  groups: { pattern: /^urn:li:group:[1-9][0-9]{0,18}$/, includeOnly: true },
  industries: { pattern: /^urn:li:industry:[1-9][0-9]{0,18}$/, includeOnly: false },
  titles: { pattern: /^urn:li:title:[1-9][0-9]{0,18}$/, includeOnly: false },
  seniorities: { pattern: /^urn:li:seniority:[1-9][0-9]{0,18}$/, includeOnly: false },
  jobFunctions: { pattern: /^urn:li:function:[1-9][0-9]{0,18}$/, includeOnly: false },
  employers: { pattern: /^urn:li:(organization|company):[1-9][0-9]{0,18}$/, includeOnly: false },
  staffCountRanges: { pattern: null, includeOnly: false },
  interfaceLocales: { pattern: /^urn:li:locale:[a-z]{2}_[A-Z]{2}$/, includeOnly: true },
  interests: { pattern: /^urn:li:interest:[1-9][0-9]{0,18}$/, includeOnly: false },
  audienceMatchingSegments: { pattern: /^urn:li:adSegment:[1-9][0-9]{0,18}$/, includeOnly: false },
  dynamicSegments: { pattern: /^urn:li:adSegment:[1-9][0-9]{0,18}$/, includeOnly: false },
};

/**
 * The create-only facets (campaign-service#975, its `createOnly` `targetingFacets`): LinkedIn's fixed values, whether
 * LinkedIn takes the facet only under `include` (its "Special Note" names ageRanges and genders), and how many distinct
 * values one list takes. yearsOfExperienceRanges takes at most two: a lower limit and an optional upper one.
 */
export const LINKEDIN_TARGETING_EXTRA_FACETS: Readonly<Record<LinkedInTargetingExtraFacet, { values: readonly string[]; includeOnly: boolean; max: number }>> =
  {
    ageRanges: {
      values: ['urn:li:ageRange:(18,24)', 'urn:li:ageRange:(25,34)', 'urn:li:ageRange:(35,54)', 'urn:li:ageRange:(55,2147483647)'],
      includeOnly: true,
      max: 4,
    },
    genders: { values: ['urn:li:gender:FEMALE', 'urn:li:gender:MALE'], includeOnly: true, max: 2 },
    yearsOfExperienceRanges: {
      values: Array.from({ length: 12 }, (_, index) => `urn:li:yearsOfExperience:${index + 1}`),
      includeOnly: false,
      max: 2,
    },
  };

/**
 * The notice shown beside the age, gender and years-of-experience pickers (campaign-service#975): LinkedIn requires apps
 * that offer demographic targeting to state that its tools may not be used to discriminate.
 */
export const LINKEDIN_TARGETING_NON_DISCRIMINATION_NOTICE =
  'LinkedIn tools may not be used to discriminate based on personal characteristics like gender, age, race, or ethnicity.';

/**
 * The error `code` (HTTP 403) of a LinkedIn audience read, or a create whose `targeting` names an ad segment, refused
 * because the caller does not hold `global_marketing_ops` on the project: the ad account is shared by every foundation,
 * so campaign-service answers both on that relation.
 */
export const LINKEDIN_AUDIENCES_RESTRICTED_CODE = 'LINKEDIN_AUDIENCES_RESTRICTED';
export const LINKEDIN_AUDIENCES_RESTRICTED_MESSAGE =
  'LinkedIn audiences can only be used by the LF marketing team, because every foundation shares one LinkedIn ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE = 'LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE';
export const LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to LinkedIn audiences could not be verified. Try again in a few minutes.';

/**
 * The goals `linkedInConfig.objective` may name (#5764 row 2), campaign-service's `linkedinObjectiveTraffic` and
 * `linkedinObjectiveConversions` (`internal/dispatch/linkedin.go`, #582), spelled exactly. Omitted lets the bidding decide.
 */
export const LINKEDIN_OBJECTIVES = ['traffic', 'conversions'] as const;

/** The fields a LinkedIn objective or conversions refusal names (#5764 rows 2 and 4). */
export const LINKEDIN_OBJECTIVE_FIELD = 'linkedInConfig.objective';
export const LINKEDIN_CONVERSIONS_FIELD = 'linkedInConfig.conversions';

/**
 * campaign-service's `linkedin.MaxConversions` (#552): distinct conversion rule ids per create. A list longer than twice
 * that is refused before any id is read.
 */
export const LINKEDIN_MAX_CONVERSIONS = 20;

/** The field a LinkedIn target cost refusal names (linuxfoundation/lfx-v2-campaign-service#674). */
export const LINKEDIN_TARGET_AMOUNT_FIELD = 'linkedInConfig.bidding.targetAmount';

/**
 * The error `code` (HTTP 403) of a LinkedIn conversion rule read, or a create naming `conversions`, refused because the
 * caller does not hold `global_marketing_ops` on the project: conversion rules belong to the shared ad account, so
 * campaign-service answers both on that relation.
 */
export const LINKEDIN_CONVERSIONS_RESTRICTED_CODE = 'LINKEDIN_CONVERSIONS_RESTRICTED';
export const LINKEDIN_CONVERSIONS_RESTRICTED_MESSAGE =
  'LinkedIn conversion tracking can only be set by the LF marketing team, because every foundation shares one LinkedIn ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_CODE = 'LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE';
export const LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to LinkedIn conversion tracking could not be verified. Try again in a few minutes.';

/** What the objective picker says while the ad account's conversion rules load (#5764 row 4). */
export const LINKEDIN_CONVERSIONS_LOADING_MESSAGE = 'Loading LinkedIn conversion rules…';

/** What Create says while an events brief's LinkedIn objective waits on the ad account's conversion rules (#6881). */
export const LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE =
  "LinkedIn Ads: the ad account's conversion rules are still loading, to set this event campaign's objective. Wait, or choose an objective.";

/** What Create says while an events brief's LinkedIn objective waits on the conversions capability read (#6881). */
export const LINKEDIN_EVENT_OBJECTIVE_CAPABILITY_PENDING_MESSAGE =
  'LinkedIn Ads: still checking whether this event campaign can optimize for website conversions. Wait a moment.';

/** What it says when the conversion rule read failed another way than the coded 403 or 503. */
export const LINKEDIN_CONVERSIONS_FAILED_MESSAGE = "LinkedIn conversion rules didn't load. Try again.";

/** Why a create is held while the draft's conversion rules were picked for another foundation or ad account than its own. */
export const LINKEDIN_CONVERSIONS_OWNER_MESSAGE = 'Conversion rules were picked for another LinkedIn ad account. Remove them, then pick them again.';

/**
 * The `linkedInConfig.objective` of a Lead Gen Form campaign (linuxfoundation/lfx-v2-campaign-service#664),
 * campaign-service's `linkedinObjectiveLeadGeneration`, spelled exactly. Gated on its own flag, apart from
 * `LINKEDIN_OBJECTIVES`.
 */
export const LINKEDIN_LEAD_GEN_OBJECTIVE = 'lead_generation';

/**
 * The `linkedInConfig.objective` of a LinkedIn Engagement campaign for image, video and carousel ads
 * (linuxfoundation/lfx-v2-campaign-service#836): ENGAGEMENT, optimising for engagement clicks with automatic bidding only.
 * campaign-service's `linkedinObjectiveEngagement`, spelled exactly. Apart from `LINKEDIN_OBJECTIVES`: it rides its own
 * capability (`linkedInEngagementEnabled`), not the conversions one.
 */
export const LINKEDIN_ENGAGEMENT_OBJECTIVE = 'engagement';

/**
 * The Implement tab's format choices the Engagement objective goes with (campaign-service#836): image, video and
 * carousel. A document ad is already an engagement ad with the objective omitted, and Text Ads and boosted posts take none.
 */
export const LINKEDIN_ENGAGEMENT_FORMAT_CHOICES = ['single_image', 'video', 'carousel'] as const;

/**
 * The facets `linkedInConfig.locationFacet` may name (linuxfoundation/lfx-v2-campaign-service#837), spelled exactly:
 * `locations` (a member's recent or permanent location, LinkedIn's default and what an omitted facet sends) or
 * `profileLocations` (permanent location only).
 */
export const LINKEDIN_LOCATION_FACETS = ['locations', 'profileLocations'] as const;

/** The location facet that targets a member's permanent location only (campaign-service#837). */
export const LINKEDIN_PERMANENT_LOCATION_FACET = 'profileLocations';

/** The field a LinkedIn location facet refusal names (campaign-service#837). */
export const LINKEDIN_LOCATION_FACET_FIELD = 'linkedInConfig.locationFacet';

/**
 * The creative rotations `linkedInConfig.creativeSelection` may name (linuxfoundation/lfx-v2-campaign-service#963), spelled
 * exactly: `OPTIMIZED` (the best-performing creatives are shown more, LinkedIn's default and what an omitted field gets)
 * or `ROUND_ROBIN` (the creatives are rotated evenly).
 */
export const LINKEDIN_CREATIVE_SELECTIONS = ['OPTIMIZED', 'ROUND_ROBIN'] as const;

/** The creative rotation that rotates a campaign's creatives evenly (campaign-service#963). */
export const LINKEDIN_EVEN_CREATIVE_ROTATION = 'ROUND_ROBIN';

/** The field a LinkedIn creative rotation refusal names (campaign-service#963). */
export const LINKEDIN_CREATIVE_SELECTION_FIELD = 'linkedInConfig.creativeSelection';

/** The fields a LinkedIn lead gen refusal names (campaign-service#664). */
export const LINKEDIN_LEAD_GEN_FORM_FIELD = 'linkedInConfig.leadGenForm';
export const LINKEDIN_LEAD_GEN_CALL_TO_ACTION_FIELD = 'linkedInConfig.leadGenCallToAction';

/**
 * The button labels a lead gen creative may carry, campaign-service's `LeadGenCallToActionLabels`
 * (`internal/platform/linkedin/lead_gen.go`, li-lms-2026-11), in its order and matched exactly. Unlike a variant's call to
 * action it includes `UNLOCK_FULL_DOCUMENT`.
 */
export const LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS = [
  'APPLY',
  'DOWNLOAD',
  'VIEW_QUOTE',
  'LEARN_MORE',
  'SIGN_UP',
  'SUBSCRIBE',
  'REGISTER',
  'REQUEST_DEMO',
  'JOIN',
  'ATTEND',
  'UNLOCK_FULL_DOCUMENT',
  'SHOP_NOW',
  'BUY_NOW',
  'SEE_MORE',
] as const;

/** campaign-service's `DefaultLeadGenCallToAction`: the button a lead gen create gets when it names none. */
export const LINKEDIN_LEAD_GEN_DEFAULT_CALL_TO_ACTION = 'REGISTER';

/** How each of `LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS` reads in the button select; a missing label fails type-checking. */
const LINKEDIN_LEAD_GEN_CALL_TO_ACTION_TEXT: Record<(typeof LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS)[number], string> = {
  ...LINKEDIN_CALL_TO_ACTION_TEXT,
  UNLOCK_FULL_DOCUMENT: 'Unlock full document',
};

/** The button labels the lead gen select offers, in `LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS` order. */
export const LINKEDIN_LEAD_GEN_CALL_TO_ACTION_OPTIONS: readonly LinkedInCallToActionOption[] = LINKEDIN_LEAD_GEN_CALL_TO_ACTION_LABELS.map((value) => ({
  value,
  label: LINKEDIN_LEAD_GEN_CALL_TO_ACTION_TEXT[value],
}));

/**
 * The error `code` (HTTP 403) of a LinkedIn lead form read, or a create naming `leadGenForm`, refused because the caller
 * does not hold `global_marketing_ops` on the project: a form is a resource of the shared ad account, so campaign-service
 * answers both on that relation (#664).
 */
export const LINKEDIN_LEAD_FORMS_RESTRICTED_CODE = 'LINKEDIN_LEAD_FORMS_RESTRICTED';
export const LINKEDIN_LEAD_FORMS_RESTRICTED_MESSAGE =
  'LinkedIn lead gen forms can only be picked by the LF marketing team, because every foundation shares one LinkedIn ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const LINKEDIN_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE = 'LINKEDIN_LEAD_FORMS_ACCESS_UNAVAILABLE';
export const LINKEDIN_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to LinkedIn lead gen forms could not be verified. Try again in a few minutes.';

/** What the lead form picker says while the ad account's forms load. */
export const LINKEDIN_LEAD_FORMS_LOADING_MESSAGE = 'Loading LinkedIn lead gen forms…';

/** What it says when the lead form read failed another way than the coded 403 or 503. */
export const LINKEDIN_LEAD_FORMS_FAILED_MESSAGE = "LinkedIn lead gen forms didn't load. Try again.";

/** Why a create is held while the draft's form was picked for another foundation or ad account than its own. */
export const LINKEDIN_LEAD_FORM_OWNER_MESSAGE = 'The lead gen form was picked for another LinkedIn ad account. Pick a form again.';

/**
 * The coded 403 and 503 of each LinkedIn ad account resource answered on `global_marketing_ops`: audience segments,
 * conversion rules and Lead Gen Forms. Read by the campaign controller's `requireLinkedInAudienceAccess`.
 */
export const LINKEDIN_MARKETING_OPS_ACCESS_ERRORS = {
  audiences: {
    restricted: { code: LINKEDIN_AUDIENCES_RESTRICTED_CODE, message: LINKEDIN_AUDIENCES_RESTRICTED_MESSAGE },
    unavailable: { code: LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE, message: LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE },
  },
  conversions: {
    restricted: { code: LINKEDIN_CONVERSIONS_RESTRICTED_CODE, message: LINKEDIN_CONVERSIONS_RESTRICTED_MESSAGE },
    unavailable: { code: LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_CODE, message: LINKEDIN_CONVERSIONS_ACCESS_UNAVAILABLE_MESSAGE },
  },
  leadForms: {
    restricted: { code: LINKEDIN_LEAD_FORMS_RESTRICTED_CODE, message: LINKEDIN_LEAD_FORMS_RESTRICTED_MESSAGE },
    unavailable: { code: LINKEDIN_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE, message: LINKEDIN_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE },
  },
} as const;

/**
 * The facets campaign-service's targeting typeahead searches for `linkedInConfig.targeting` (`search-linkedin-ads-targeting-entities`,
 * #585): its `locations` answer `geoTargets`, and seniorities, job functions, company sizes, locales and segments are
 * not searched (segments come from `GET /api/campaigns/linkedin/audiences`).
 */
export const LINKEDIN_TARGETING_SEARCH_FACETS = ['employers', 'groups', 'industries', 'interests', 'skills', 'titles'] as const;

/** The message a LinkedIn targeting search answers while LinkedIn throttles or fails it (an upstream 503, not retried). */
export const LINKEDIN_TARGETING_SEARCH_BUSY_MESSAGE = "LinkedIn targeting search isn't available right now. Wait a few seconds, then search again.";

/** The message a LinkedIn targeting search answers when it fails another way. */
export const LINKEDIN_TARGETING_SEARCH_FAILED_MESSAGE = "LinkedIn search didn't answer. Search again.";

/** How long the custom targeting typeahead waits after the last keystroke before it searches (#5764 rows 8–11). */
export const LINKEDIN_TARGETING_SEARCH_DEBOUNCE_MS = 400;

/**
 * The facets the Implement tab's custom targeting editor offers (#5764 rows 8–11), in the order shown: the searched
 * ones (`LINKEDIN_TARGETING_SEARCH_FACETS`), the four fixed lists and the two ad segment facets.
 */
export const LINKEDIN_TARGETING_EDITOR_FACETS: readonly LinkedInTargetingEditorFacetOption[] = [
  { key: 'skills', label: 'Skills', kind: 'search' },
  { key: 'titles', label: 'Job titles', kind: 'search' },
  { key: 'seniorities', label: 'Seniorities', kind: 'static' },
  { key: 'jobFunctions', label: 'Job functions', kind: 'static' },
  { key: 'employers', label: 'Employers', kind: 'search' },
  { key: 'industries', label: 'Industries', kind: 'search' },
  { key: 'staffCountRanges', label: 'Company sizes', kind: 'static' },
  { key: 'groups', label: 'Member groups', kind: 'search' },
  { key: 'interests', label: 'Interests', kind: 'search' },
  { key: 'interfaceLocales', label: 'Interface languages', kind: 'static' },
  { key: 'audienceMatchingSegments', label: 'Matched audiences', kind: 'segment' },
  { key: 'dynamicSegments', label: 'Retargeting audiences', kind: 'segment' },
];

/**
 * The create-only facets the editor adds after `LINKEDIN_TARGETING_EDITOR_FACETS` while
 * `linkedInExtraTargetingFacetsEnabled` (campaign-service#975). Not in that list, so the live targeting update never
 * offers or carries them.
 */
export const LINKEDIN_TARGETING_EXTRA_EDITOR_FACETS: readonly LinkedInTargetingEditorFacetOption[] = [
  { key: 'ageRanges', label: 'Age ranges', kind: 'static' },
  { key: 'genders', label: 'Genders', kind: 'static' },
  { key: 'yearsOfExperienceRanges', label: 'Years of experience (a minimum, and optionally a maximum)', kind: 'static' },
];

/** What the editor's segment area says while the ad account's segments load (#5764 rows 8–11). */
export const LINKEDIN_AUDIENCES_LOADING_MESSAGE = 'Loading LinkedIn audiences…';

/** What it says when the segment read failed another way than the coded 403 or 503. */
export const LINKEDIN_AUDIENCES_FAILED_MESSAGE = "LinkedIn audiences didn't load. Try again.";

/** Why a create is held while the draft's segments were picked for another ad account than the one it uses. */
export const LINKEDIN_TARGETING_SEGMENTS_ACCOUNT_MESSAGE = 'Audience segments were picked for another LinkedIn ad account. Remove them or pick them again.';

function numbered(prefix: string, names: readonly string[]): LinkedInTargetingEntity[] {
  return names.map((name, index) => ({ urn: `${prefix}${index + 1}`, name }));
}

/**
 * The values of the fixed-list facets, with LinkedIn's names: seniorities, job functions, company sizes, the languages
 * LinkedIn's interface is offered in (`urn:li:locale:<language>_<COUNTRY>`, include-only), and the create-only age
 * ranges, genders and years of experience (campaign-service#975, `LINKEDIN_TARGETING_EXTRA_FACETS`).
 */
export const LINKEDIN_TARGETING_STATIC_VALUES: Readonly<Record<LinkedInTargetingStaticFacet, readonly LinkedInTargetingEntity[]>> = {
  seniorities: numbered('urn:li:seniority:', ['Unpaid', 'Training', 'Entry', 'Senior', 'Manager', 'Director', 'VP', 'CXO', 'Partner', 'Owner']),
  jobFunctions: numbered('urn:li:function:', [
    'Accounting',
    'Administrative',
    'Arts and Design',
    'Business Development',
    'Community and Social Services',
    'Consulting',
    'Education',
    'Engineering',
    'Entrepreneurship',
    'Finance',
    'Healthcare Services',
    'Human Resources',
    'Information Technology',
    'Legal',
    'Marketing',
    'Media and Communication',
    'Military and Protective Services',
    'Operations',
    'Product Management',
    'Program and Project Management',
    'Purchasing',
    'Quality Assurance',
    'Real Estate',
    'Research',
    'Sales',
    'Support',
  ]),
  staffCountRanges: LINKEDIN_STAFF_COUNT_RANGES.map((urn, index) => ({
    urn,
    name: ['1 employee', '2–10', '11–50', '51–200', '201–500', '501–1,000', '1,001–5,000', '5,001–10,000', '10,001+'][index],
  })),
  // The interface locales LinkedIn accepts for ads targeting, with its names: the live
  // `adTargetingEntities?q=adTargetingFacet&facet=urn:li:adTargetingFacet:interfaceLocales` answer (26 Nov 2026).
  // LinkedIn's older docs table differs (Finnish, Thai, Tagalog, Ukrainian and Chinese are not offered for targeting).
  interfaceLocales: (
    [
      ['ar_AE', 'Arabic'],
      ['cs_CZ', 'Czech'],
      ['da_DK', 'Danish'],
      ['nl_NL', 'Dutch'],
      ['en_US', 'English'],
      ['fr_FR', 'French'],
      ['de_DE', 'German'],
      ['hi_IN', 'Hindi'],
      ['in_ID', 'Indonesian'],
      ['it_IT', 'Italian'],
      ['ja_JP', 'Japanese'],
      ['ko_KR', 'Korean'],
      ['ms_MY', 'Malaysian'],
      ['no_NO', 'Norwegian'],
      ['pl_PL', 'Polish'],
      ['pt_BR', 'Portuguese'],
      ['ro_RO', 'Romanian'],
      ['ru_RU', 'Russian'],
      ['es_ES', 'Spanish'],
      ['sv_SE', 'Swedish'],
      ['tr_TR', 'Turkish'],
    ] as const
  ).map(([locale, name]) => ({ urn: `urn:li:locale:${locale}`, name })),
  // The create-only facets (campaign-service#975), named as Campaign Manager names them.
  ageRanges: [
    { urn: 'urn:li:ageRange:(18,24)', name: '18–24' },
    { urn: 'urn:li:ageRange:(25,34)', name: '25–34' },
    { urn: 'urn:li:ageRange:(35,54)', name: '35–54' },
    { urn: 'urn:li:ageRange:(55,2147483647)', name: '55+' },
  ],
  genders: [
    { urn: 'urn:li:gender:FEMALE', name: 'Female' },
    { urn: 'urn:li:gender:MALE', name: 'Male' },
  ],
  yearsOfExperienceRanges: LINKEDIN_TARGETING_EXTRA_FACETS.yearsOfExperienceRanges.values.map((urn, index) => {
    if (index === 11) return { urn, name: '12+ years' };
    return { urn, name: index === 0 ? '1 year' : `${index + 1} years` };
  }),
};

/** An Images-API image URN as campaign-service accepts it (`imageURNRE`, `internal/platform/linkedin/targeting.go`). */
export const LINKEDIN_IMAGE_URN_PATTERN = /^urn:li:image:[A-Za-z0-9_-]+$/;

export const META_CHAR_LIMITS = {
  primaryText: 125,
  headline: 40,
  description: 30,
} as const;

/** Maps internal objective identifiers to Meta Marketing API campaign objective, optimization goal, and promoted object type. */
export const META_OBJECTIVE_PARAMS: Readonly<Record<MetaObjective, MetaObjectiveParams>> = {
  awareness: { campaignObjective: 'OUTCOME_AWARENESS', optimizationGoal: 'REACH', promotedObjectType: 'none' },
  traffic: { campaignObjective: 'OUTCOME_TRAFFIC', optimizationGoal: 'LINK_CLICKS', promotedObjectType: 'none' },
  engagement: { campaignObjective: 'OUTCOME_ENGAGEMENT', optimizationGoal: 'POST_ENGAGEMENT', promotedObjectType: 'page_id' },
  // `leads` runs a WEBSITE-TRAFFIC campaign, matching `objectiveParams` in
  // `lfx-v2-campaign-service` (`internal/platform/meta/client.go`) rather than the name.
  //
  // OUTCOME_LEADS + LEAD_GENERATION requires the ad's creative to reference an instant form via
  // `call_to_action.value.lead_gen_form_id`. Neither path builds one — this service creates only
  // a website-click creative (`object_story_spec.link_data` pointing at the registration URL) —
  // so LEAD_GENERATION creates the campaign and then fails at the ad set, orphaning a billable
  // resource. That is the exact create-then-orphan shape the pixel and placement guards exist to
  // prevent, and the objective selector shipped in this branch is what first makes it reachable.
  //
  // OUTCOME_TRAFFIC + LINK_CLICKS with no promoted object is the pairing that always succeeds
  // end-to-end. OUTCOME_LEADS + LINK_CLICKS is deliberately NOT used: Meta requires a pixel and
  // `custom_event_type` for it, which this flow does not supply.
  //
  // This mapping is for `leads` WITHOUT a form, a conversion event, a custom conversion or a phone number only (a brief or draft saved before lead forms). With
  // `metaConfig.leadFormId` (#5940) campaign-service builds the real lead ad itself: OUTCOME_LEADS,
  // LEAD_GENERATION and the form on the ad's call to action. With `metaConfig.conversionEvent` and a pixel (#8095) or `metaConfig.customConversionId` (#7979) it builds a
  // website leads campaign, and with `metaConfig.callPhoneNumber` (#7984) a phone call campaign.
  leads: { campaignObjective: 'OUTCOME_TRAFFIC', optimizationGoal: 'LINK_CLICKS', promotedObjectType: 'none' },
  conversions: { campaignObjective: 'OUTCOME_SALES', optimizationGoal: 'OFFSITE_CONVERSIONS', promotedObjectType: 'pixel_id' },
} as const;

/**
 * The Meta objective the Implementation tab starts from: `traffic`, what campaign-service assumes when
 * the field is absent. A brief switch on a live mount resets the picker to it (#4624).
 */
export const DEFAULT_META_OBJECTIVE: MetaObjective = 'traffic';

/** Default Meta ad placement toggles — Facebook and Instagram feeds enabled, all others off. */
export const META_DEFAULT_PLACEMENTS: Readonly<MetaPlacement> = {
  facebookFeed: true,
  instagramFeed: true,
  stories: false,
  reels: false,
  audienceNetwork: false,
  messengerInbox: false,
} as const;

/**
 * The `META_OBJECTIVE_PARAMS` row for an objective, or a refusal.
 *
 * The Meta twin of `redditObjectiveParamsFor`, and the same defect: `META_OBJECTIVE_PARAMS` is a
 * plain object literal, so an unvalidated objective of `constructor`, `toString`, `valueOf`,
 * `hasOwnProperty` or `__proto__` resolves to a truthy inherited `Object.prototype` member and
 * passes a `!objParams` test. `config.objective` is spread unvalidated out of `body.metaConfig` by
 * `executeMetaDispatch`, so those values do arrive. Past the test, `objParams.campaignObjective`
 * is `undefined`, `JSON.stringify` drops `objective` from the body, and
 * `POST /{accountId}/campaigns` is sent by the very block whose job is to refuse before it (#3504).
 *
 * Exported so both Meta call sites read the table the same way — including `buildPromotedObject`,
 * which indexed it with no check at all and was safe only by virtue of running second.
 */
export function metaObjectiveParamsFor(objective: MetaObjective): MetaObjectiveParams {
  if (!Object.hasOwn(META_OBJECTIVE_PARAMS, objective)) {
    throw new Error(`Unknown Meta objective: '${objective}'. Valid objectives: ${Object.keys(META_OBJECTIVE_PARAMS).join(', ')}`);
  }

  return META_OBJECTIVE_PARAMS[objective];
}

/**
 * Display labels for the Meta campaign objectives.
 *
 * TOTAL over `MetaObjective` — every objective that can reach a display path has a label here,
 * INCLUDING `leads`. This map is no longer what the selector renders; that is
 * `META_SELECTABLE_OBJECTIVES` below. The split exists because the two questions are different:
 * "what may a user choose?" and "what do we call the thing this campaign already is?".
 *
 * Keeping `leads` here is load-bearing, not tidiness. Every display path in `meta-ads.service.ts`
 * — the campaign name, the ad-set name, the progress steps — indexes this map with whatever
 * objective the REQUEST carries, and a brief or draft persisted before `leads` was hidden still
 * carries it. Dropping the key would put the literal string `undefined` into a campaign name Meta
 * then bills against. Described as a shape rather than a list of call sites, which drifts.
 */
export const META_OBJECTIVE_LABELS: Readonly<Record<MetaObjective, string>> = {
  awareness: 'Awareness',
  traffic: 'Traffic',
  engagement: 'Engagement',
  leads: 'Leads',
  conversions: 'Conversions',
} as const;

/**
 * The objectives every user may choose, in the order the objective selector renders them.
 *
 * `leads` is absent here. Without a lead form, a conversion event, a custom conversion or a phone number it dispatches as a website-traffic campaign — see
 * the comment on `META_OBJECTIVE_PARAMS.leads` — so offering it to everyone would label a traffic
 * campaign "Leads". `metaObjectiveChoices` adds it back only for a caller who may send a lead form
 * (`CampaignListResult.metaLeadFormsEnabled`, #5940), and the Implement tab then requires one, or a conversion
 * event (#8095), a custom conversion (#7979) or a phone number (#7984) in its place.
 *
 * `leads` stays in `MetaObjective`, in `META_OBJECTIVE_PARAMS` and in `META_OBJECTIVE_LABELS`, so a
 * persisted `leads` brief without any of them still dispatches — as traffic — and still renders a name.
 */
export const META_SELECTABLE_OBJECTIVES = ['awareness', 'traffic', 'engagement', 'conversions'] as const satisfies readonly SelectableMetaObjective[];

/**
 * Compile-time exhaustiveness: every `SelectableMetaObjective` must appear in the list above.
 *
 * The element type alone only stops a WRONG entry; it cannot catch a MISSING one. Without this,
 * adding an objective to `MetaObjective` compiles cleanly and passes every test while never
 * appearing in the picker — the two sibling maps are total and hard-fail, so this list would be
 * the only one that drifts silently.
 *
 * Written as an assignment FROM a union of the array's members TO the full union: no cast, no
 * `Object.fromEntries`. Both defeat the check by widening the type back to something assignable.
 * A missing objective makes the target union unsatisfied and TypeScript names it.
 */
const _assertEverySelectableObjectiveIsListed: (typeof META_SELECTABLE_OBJECTIVES)[number] extends SelectableMetaObjective
  ? SelectableMetaObjective extends (typeof META_SELECTABLE_OBJECTIVES)[number]
    ? true
    : { ERROR: 'META_SELECTABLE_OBJECTIVES is missing an objective'; missing: Exclude<SelectableMetaObjective, (typeof META_SELECTABLE_OBJECTIVES)[number]> }
  : { ERROR: 'META_SELECTABLE_OBJECTIVES contains a hidden or unknown objective' } = true;
void _assertEverySelectableObjectiveIsListed;

/**
 * The placements a user may actually toggle.
 *
 * `messengerInbox` is deliberately absent. Meta removed Messenger Inbox as an ad placement in
 * November 2025, and campaign-service's `buildPlacementTargeting` refuses any request that
 * enables it outright rather than letting the ad-set call fail after the campaign — a paid
 * resource — already exists. Excluding the key here means the UI cannot construct that request:
 * the toggle is rendered permanently disabled from this list's complement, never bound to a
 * control that could send `true`.
 *
 * Derived lists (the selector, the "at least one enabled" guard) MUST read this rather than
 * re-listing the members, so a future placement added to `MetaPlacement` is a compile-time
 * decision here instead of a silent omission there.
 */
export const META_SELECTABLE_PLACEMENTS: readonly (keyof MetaPlacement)[] = ['facebookFeed', 'instagramFeed', 'stories', 'reels', 'audienceNetwork'] as const;

/** Display labels for every Meta placement, including the retired one the UI renders disabled. */
export const META_PLACEMENT_LABELS: Readonly<Record<keyof MetaPlacement, string>> = {
  facebookFeed: 'Facebook Feed',
  instagramFeed: 'Instagram Feed',
  stories: 'Stories',
  reels: 'Reels',
  audienceNetwork: 'Audience Network',
  messengerInbox: 'Messenger Inbox',
} as const;

/** Why `messengerInbox` is not selectable — rendered beside the disabled toggle. */
export const META_MESSENGER_INBOX_RETIRED_REASON = 'Removed by Meta in November 2025';

/** Meta object ids (Pixel, Page) are numeric strings; mirrors campaign-service's `numericIDRE`. */
export const META_NUMERIC_ID_PATTERN = /^[0-9]+$/;

/**
 * Meta ad set audience targeting (#5905), mirroring campaign-service's `NormalizeAudienceTargeting`
 * (`internal/platform/meta/targeting.go`, linuxfoundation/lfx-v2-campaign-service#550).
 */
export const META_AUDIENCE_MIN_AGE = 18;
export const META_AUDIENCE_MAX_AGE = 65;
/** With Advantage+ audience on, Meta accepts an `ageMin` of at most this and fixes `ageMax` at {@link META_AUDIENCE_MAX_AGE}. */
export const META_ADVANTAGE_AUDIENCE_MAX_AGE_MIN = 25;
/** At most this many distinct ids in each of `customAudiences` and `excludedCustomAudiences`. */
export const META_MAX_CUSTOM_AUDIENCES = 25;
/** A canonical Meta custom-audience id: digits with no leading zero (campaign-service's `canonicalCampaignIDRe`). */
export const META_CUSTOM_AUDIENCE_ID_PATTERN = /^[1-9][0-9]*$/;
/** At most this many distinct ids in each of `interests`, `behaviors` and `workPositions` (#5904 row 4; campaign-service#612). */
export const META_MAX_DETAILED_TARGETING_IDS = 25;
/** At most this many distinct `locales` (Meta `adlocale` keys). */
export const META_MAX_LOCALES = 50;
/** At most this many distinct keys in each of `regions` and `cities` (Meta `adgeolocation` keys; #5904 row 6, campaign-service#671). */
export const META_MAX_GEO_LOCATIONS = 25;
/** The Meta location types the targeting search keeps and a create takes, each with its own `metaConfig.targeting` list. */
export const META_LOCATION_TYPES = ['region', 'city'] as const;
/**
 * The Meta creative formats `metaConfig.format` takes (#6331; campaign-service#550 gap 10, `meta.NormalizeFormat`): `single`
 * (one ad per variant, or one mixed from them all with `dynamicCreative`; the default for an absent or blank format) or `carousel` (one ad whose cards are the variants).
 */
export const META_AD_FORMATS = ['single', 'carousel'] as const;
/** A Meta carousel's card count, one card per variant (Meta `child_attachments`; campaign-service `MinCarouselCards`/`MaxCarouselCards`). */
export const META_CAROUSEL_MIN_CARDS = 2;
export const META_CAROUSEL_MAX_CARDS = 10;
/** The Meta device platforms a create may name (#5904 row 6; campaign-service#612). */
export const META_DEVICE_PLATFORMS = ['mobile', 'desktop'] as const;
/** The device checkboxes the Implement tab offers, as a create sends them. */
export const META_DEVICE_PLATFORM_OPTIONS: readonly MetaDeviceOsOption[] = [
  { value: 'mobile', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
];
/** The operating-system checkboxes the Implement tab offers: the two families, in Meta's `user_os` spelling, no versions (v1). */
export const META_OS_FAMILY_OPTIONS: readonly MetaDeviceOsOption[] = [
  { value: 'iOS', label: 'iOS' },
  { value: 'Android', label: 'Android' },
];
/** At most this many distinct Meta `user_os` values. */
export const META_MAX_USER_OS = 10;
/** The OS versions Meta's Advanced Targeting reference lists, per family, as campaign-service checks them. */
export const META_USER_OS_VERSIONS: Readonly<Record<'iOS' | 'Android', readonly string[]>> = {
  iOS: ['2.0', '3.0', '4.0', '4.3', '5.0', '6.0', '7.0', '8.0', '9.0'],
  Android: ['2.0', '2.1', '2.2', '2.3', '3.0', '3.1', '3.2', '4.0', '4.1', '4.2', '4.3', '4.4', '5.0', '5.1', '6.0', '7.0', '7.1', '8.0'],
};
/** A Meta frequency cap's impressions and days are each 1–90, as Meta documents them (#5904 row 5; campaign-service#612). */
export const META_FREQUENCY_CAP_MIN = 1;
export const META_FREQUENCY_CAP_MAX = 90;
/** A Meta ad schedule is whole hours (multiples of 60) of a 1440-minute day, days 0 (Sunday) to 6 (Saturday). */
export const META_AD_SCHEDULE_MINUTES_PER_DAY = 1440;
export const META_AD_SCHEDULE_STEP_MINUTES = 60;
export const META_AD_SCHEDULE_MAX_DAY = 6;
/** The ad schedule's day toggles, in Meta's numbering, Monday first as most calendars show a week. */
export const META_AD_SCHEDULE_DAY_OPTIONS: readonly MetaAdScheduleDayOption[] = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];
/** What turning the ad schedule on starts from: weekdays, 09:00 to 17:00. */
export const DEFAULT_META_AD_SCHEDULE: MetaAdSchedule = { days: [1, 2, 3, 4, 5], startMinute: 540, endMinute: 1020 };
/** What turning the frequency cap on starts from: 2 impressions per person every 7 days. */
export const DEFAULT_META_FREQUENCY_CAP: MetaFrequencyCap = { maxImpressions: 2, intervalDays: 7 };
/** The Meta targeting search's kinds, as campaign-service names them (`locale` and `location` since campaign-service#671). */
export const META_TARGETING_SEARCH_TYPES = ['interest', 'behavior', 'work_position', 'locale', 'location'] as const;
/** A targeting search query is 2–100 characters after trimming, as campaign-service checks it. */
export const META_TARGETING_QUERY_MIN_LENGTH = 2;
export const META_TARGETING_QUERY_MAX_LENGTH = 100;
/** How long the Implement tab's targeting search waits after the last keystroke before it asks Meta. */
export const META_TARGETING_SEARCH_DEBOUNCE_MS = 300;
/**
 * The search boxes the Implement tab's Meta targeting picker offers, in order, with the search kind behind each and
 * the lists it fills: one location box fills regions and cities by each row's location type (#5904 rows 4 and 6).
 */
export const META_TARGETING_BOXES: readonly MetaTargetingBox[] = [
  { type: 'interest', key: 'interests', lists: ['interests'], label: 'Interests', max: META_MAX_DETAILED_TARGETING_IDS, matchAny: true },
  { type: 'behavior', key: 'behaviors', lists: ['behaviors'], label: 'Behaviors', max: META_MAX_DETAILED_TARGETING_IDS, matchAny: true },
  { type: 'work_position', key: 'workPositions', lists: ['workPositions'], label: 'Job titles', max: META_MAX_DETAILED_TARGETING_IDS, matchAny: true },
  {
    type: 'locale',
    key: 'locales',
    lists: ['locales'],
    label: 'Languages',
    max: META_MAX_LOCALES,
    matchAny: false,
    hint: 'Only people who use one of these languages are reached.',
  },
  {
    type: 'location',
    key: 'locations',
    lists: ['regions', 'cities'],
    label: 'Regions and cities',
    max: META_MAX_GEO_LOCATIONS,
    matchAny: false,
    hint: 'Ads also reach these places. Meta refuses a place inside a chosen country, or a city inside a chosen region, when the campaign is created.',
  },
];
/** Every list of Meta targeting picks the Implement tab keeps, in the order a draft and a create read them. */
export const META_TARGETING_PICK_KEYS: readonly MetaTargetingPickKey[] = ['interests', 'behaviors', 'workPositions', 'locales', 'regions', 'cities'];
export const META_AUDIENCE_GENDERS: readonly MetaAudienceGender[] = ['male', 'female'];
/** The custom-audience lists the Implement tab offers, in order. */
export const META_CUSTOM_AUDIENCE_LISTS: readonly MetaCustomAudienceListView[] = [
  { key: 'customAudiences', label: 'Include custom audiences' },
  { key: 'excludedCustomAudiences', label: 'Exclude custom audiences' },
];
/** The Meta audience targeting a fresh form starts from, which sends nothing: Advantage+ audience is left unsaid. */
export const DEFAULT_META_AUDIENCE_TARGETING: Readonly<MetaAudienceTargetingDraft> = {
  ageMin: META_AUDIENCE_MIN_AGE,
  ageMax: META_AUDIENCE_MAX_AGE,
  genders: [],
  customAudiences: [],
  excludedCustomAudiences: [],
};

/**
 * The Meta call to action, conversion event and optimization goal (#5934), as campaign-service v1.0.38
 * accepts them in `metaConfig` (`docs/api-catalog.md`, MetaConfig; linuxfoundation/lfx-v2-campaign-service#550).
 * Each list starts with campaign-service's default. With a lead form (`leadFormId`, #5940) only
 * `META_LEAD_FORM_CALL_TO_ACTIONS` may be sent. GET_OFFER, GET_DETAILS and FIND_OUT_MORE joined the call-to-action
 * list in campaign-service v1.0.69 (lfx-v2-campaign-service#844, #7418); campaign-service takes them on every
 * objective except a lead form create.
 */
export const META_CALL_TO_ACTIONS = [
  'LEARN_MORE',
  'SIGN_UP',
  'BUY_TICKETS',
  'APPLY_NOW',
  'BOOK_NOW',
  'SUBSCRIBE',
  'DOWNLOAD',
  'WATCH_MORE',
  'CONTACT_US',
  'GET_OFFER',
  'GET_DETAILS',
  'FIND_OUT_MORE',
] as const;
export const META_CONVERSION_EVENTS = ['PURCHASE', 'COMPLETE_REGISTRATION', 'LEAD', 'SUBMIT_APPLICATION', 'SUBSCRIBE'] as const;

/**
 * The conversion event a switch to `conversions` starts on (#6879). Event registration is usually free, so an event
 * campaign optimizes toward the registration, not campaign-service's absent-value default of PURCHASE.
 */
export const META_EVENT_CONVERSION_EVENT: (typeof META_CONVERSION_EVENTS)[number] = 'COMPLETE_REGISTRATION';
/**
 * The events a website leads campaign may optimize for (#8095; lfx-v2-campaign-service#1134): `META_CONVERSION_EVENTS` without PURCHASE.
 * Its own list, as in campaign-service, so an event added to Conversions isn't offered on Leads too. `LEAD` comes first in the dropdown.
 */
export const META_WEBSITE_LEAD_EVENTS: readonly string[] = [
  'LEAD',
  'COMPLETE_REGISTRATION',
  'SUBMIT_APPLICATION',
  'SUBSCRIBE',
] satisfies (typeof META_CONVERSION_EVENTS)[number][];
/**
 * The traffic goals that answer to `metaOptimizationGoalEnabled`. Manual bidding takes only LINK_CLICKS, which campaign-service
 * creates as a link-click bid cap.
 */
export const META_CLICK_OPTIMIZATION_GOALS = ['LINK_CLICKS', 'LANDING_PAGE_VIEWS'] as const;
/**
 * The optimization goals campaign-service takes on each objective (#8094; lfx-v2-campaign-service#1159), its default first.
 * Leads takes them only with a lead form. Every goal but the two `META_CLICK_OPTIMIZATION_GOALS` answers to
 * `metaMoreOptimizationGoalsEnabled`.
 */
export const META_OPTIMIZATION_GOALS_BY_OBJECTIVE: Readonly<Partial<Record<MetaObjective, readonly string[]>>> = {
  traffic: [...META_CLICK_OPTIMIZATION_GOALS, 'REACH', 'IMPRESSIONS'],
  awareness: ['REACH', 'IMPRESSIONS', 'AD_RECALL_LIFT', 'THRUPLAY'],
  leads: ['LEAD_GENERATION', 'QUALITY_LEAD'],
};
/**
 * The attribution windows a `conversions` ad set may count conversions over (#7590; campaign-service #964,
 * `metaConfig.attributionSetting`): click-through 1 or 7 days, then optionally 1-day view-through and 1-day engaged-view,
 * the combinations Ads Manager offers. The tab offers each as one dropdown value; the create route sends its `setting`.
 */
export const META_ATTRIBUTION_SETTING_CHOICES: readonly MetaAttributionSettingChoice[] = [
  { value: '1D_CLICK', label: '1-day click', setting: { clickThroughDays: 1 } },
  { value: '7D_CLICK', label: '7-day click', setting: { clickThroughDays: 7 } },
  { value: '1D_CLICK_1D_VIEW', label: '1-day click, 1-day view', setting: { clickThroughDays: 1, viewThroughDays: 1 } },
  { value: '7D_CLICK_1D_VIEW', label: '7-day click, 1-day view', setting: { clickThroughDays: 7, viewThroughDays: 1 } },
  {
    value: '1D_CLICK_1D_VIEW_1D_ENGAGED_VIEW',
    label: '1-day click, 1-day view, 1-day engaged-view',
    setting: { clickThroughDays: 1, viewThroughDays: 1, engagedViewDays: 1 },
  },
  {
    value: '7D_CLICK_1D_VIEW_1D_ENGAGED_VIEW',
    label: '7-day click, 1-day view, 1-day engaged-view',
    setting: { clickThroughDays: 7, viewThroughDays: 1, engagedViewDays: 1 },
  },
];
export const META_AD_OPTION_FIELDS: readonly MetaAdOptionField[] = [
  { key: 'callToAction', label: 'Call to action', values: META_CALL_TO_ACTIONS, objectives: null },
  { key: 'conversionEvent', label: 'Conversion event', values: META_CONVERSION_EVENTS, objectives: ['conversions', 'leads'] },
  {
    key: 'attributionSetting',
    label: 'Attribution setting',
    values: META_ATTRIBUTION_SETTING_CHOICES.map((choice) => choice.value),
    objectives: ['conversions'],
    optionLabels: Object.fromEntries(META_ATTRIBUTION_SETTING_CHOICES.map((choice) => [choice.value, choice.label])),
    notSetLabel: "Not set (Meta's default)",
  },
  {
    key: 'optimizationGoal',
    label: 'Optimization goal',
    values: [...new Set(Object.values(META_OPTIMIZATION_GOALS_BY_OBJECTIVE).flat())],
    objectives: Object.keys(META_OPTIMIZATION_GOALS_BY_OBJECTIVE) as MetaObjective[],
    optionLabels: { THRUPLAY: 'ThruPlay' },
  },
];

/**
 * Meta Instant Forms (lead forms) on the `leads` objective (#5940), as campaign-service v1.0.38 accepts
 * `metaConfig.leadFormId` (`docs/api-catalog.md`, MetaConfig; linuxfoundation/lfx-v2-campaign-service#550):
 * a numeric string of at most 20 digits, the id of an existing form on the connection's Page.
 */
export const META_LEAD_FORM_ID_PATTERN = /^[0-9]{1,20}$/;
/** A pixel id as a website leads campaign takes it (`CheckWebsiteLeads`, #8095). */
export const META_WEBSITE_LEADS_PIXEL_ID_PATTERN = /^[0-9]{1,20}$/;
/** The only buttons campaign-service accepts on a lead form create, a subset of `META_CALL_TO_ACTIONS`. */
export const META_LEAD_FORM_CALL_TO_ACTIONS = ['LEARN_MORE', 'SIGN_UP', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD'] as const;
/** What the Implement tab's lead form picker says while it has no list, one sentence each; the typed box still takes a form id. */
export const META_LEAD_FORM_PICKER_REASONS = {
  unavailable: "The lead form picker isn't available here. Enter the form id from Meta Ads Manager instead.",
  failed: "The lead forms couldn't be read from this project's Facebook Page. Enter the form id from Meta Ads Manager instead.",
} as const;
/** Why a `leads` draft holding a form is held when lead forms are off for this caller or foundation (#5940). */
export const META_LEAD_FORM_UNAVAILABLE_REFUSAL = "Lead forms aren't available for this foundation. Choose another objective.";
/** Why a Leads carousel is held while nothing takes the place of the lead form it can't use (#8095). */
export const META_LEAD_FORM_CAROUSEL_REFUSAL = "A carousel can't use a lead form. Use single-image ads for the Leads objective.";
export const META_LEAD_FORM_CAROUSEL_EVENT_REFUSAL = "A carousel can't use a lead form. Choose a conversion event, or use single-image ads.";
export const META_LEAD_FORM_PICKER_LOADING = "Loading the Page's lead forms…";
/** Why a held lead form (restored, or kept after its status changed) holds Create once the Page's forms show it is not ACTIVE (#6107). */
export const META_LEAD_FORM_INACTIVE_REFUSAL = 'This lead form is no longer active on the Facebook Page. Choose another one.';
export const META_LEAD_FORM_PICKER_EMPTY = 'This Facebook Page has no lead forms. Create one in Meta Ads Manager, then reload.';

/**
 * The Meta pixel picker (#7418, brief E6): campaign-service's `GET /projects/{project_id}/meta-ads/pixels`
 * (lfx-v2-campaign-service#846), served as `GET /api/campaigns/meta/pixels`, fills `metaConfig.pixelId`. The ad account
 * is shared by every foundation, so the read is answered only on `global_marketing_ops`; anyone else types the id.
 */
export const META_PIXEL_PICKER_LOADING = "Loading the Meta ad account's pixels…";
export const META_PIXEL_PICKER_REASONS = {
  restricted: "Only the LF marketing team can list the Meta ad account's pixels. Enter the Pixel ID from Meta Events Manager instead.",
  failed: "Couldn't load the Meta ad account's pixels. Enter the Pixel ID from Meta Events Manager instead.",
  empty: 'The Meta ad account has no pixels to pick from. Enter the Pixel ID from Meta Events Manager instead.',
} as const;
/** The typed Pixel ID box's hint, and the line shown under it while a create that optimizes for a pixel's event holds no numeric ID. */
export const META_PIXEL_ID_HINT = 'Find it in Meta Events Manager under Data sources.';
export const META_PIXEL_ID_REQUIRED = 'A numeric Meta Pixel ID is required to optimize for conversions on your website.';
/** The same line for a website leads campaign, whose Pixel ID also has a length limit (`META_WEBSITE_LEADS_PIXEL_ID_PATTERN`). */
export const META_WEBSITE_LEADS_PIXEL_ID_REQUIRED = 'A Meta Pixel ID of 1 to 20 digits is required to count leads on your website.';
export const META_PIXELS_RESTRICTED_CODE = 'META_PIXELS_RESTRICTED';
export const META_PIXELS_RESTRICTED_MESSAGE =
  "The Meta ad account's pixels can only be listed by the LF marketing team, because every foundation shares one ad account.";
export const META_PIXELS_ACCESS_UNAVAILABLE_CODE = 'META_PIXELS_ACCESS_UNAVAILABLE';
export const META_PIXELS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to the Meta pixel list could not be verified. Try again in a few minutes.';
export const META_PIXELS_ACCESS_ERRORS = {
  restricted: { code: META_PIXELS_RESTRICTED_CODE, message: META_PIXELS_RESTRICTED_MESSAGE },
  unavailable: { code: META_PIXELS_ACCESS_UNAVAILABLE_CODE, message: META_PIXELS_ACCESS_UNAVAILABLE_MESSAGE },
} as const;

/**
 * The Meta Instagram account picker (#8104): campaign-service's `GET /projects/{project_id}/meta-ads/instagram-accounts`
 * (lfx-v2-campaign-service#1130), served as `GET /api/campaigns/meta/instagram-accounts`, fills `metaConfig.instagramUserId`.
 * The ad account is shared by every foundation, so the read is answered only on `global_marketing_ops`; anyone else types
 * the id. An account connected only to the Facebook Page may be missing, so a typed id stays possible beside a list.
 */
export const META_INSTAGRAM_PICKER_LOADING = "Loading the Meta ad account's Instagram accounts…";
export const META_INSTAGRAM_PICKER_REASONS = {
  restricted: "Only the LF marketing team can list the Meta ad account's Instagram accounts. Enter the account's ID instead.",
  failed: "Couldn't load the Meta ad account's Instagram accounts. Enter the account's ID instead.",
  empty: "Meta lists no Instagram account on the ad account. Enter the account's ID instead.",
  typing: 'An account connected only to the Facebook Page may not be listed.',
} as const;
/** The picker's option for an account that is not listed. Never an id: those are numeric. */
export const META_INSTAGRAM_PICKER_OTHER = 'other';
export const META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS = {
  restricted: {
    code: 'META_INSTAGRAM_ACCOUNTS_RESTRICTED',
    message: "The Meta ad account's Instagram accounts can only be listed by the LF marketing team, because every foundation shares one ad account.",
  },
  unavailable: {
    code: 'META_INSTAGRAM_ACCOUNTS_ACCESS_UNAVAILABLE',
    message: 'Your access to the Instagram account list could not be verified. Try again in a few minutes.',
  },
} as const;

/**
 * The Meta audience estimate (#8105): campaign-service's `POST /projects/{project_id}/meta-ads/audience-estimate`
 * (lfx-v2-campaign-service#1128), served as `POST /api/campaigns/meta/audience-estimate`.
 */
/** The `metaConfig` fields that decide the audience, all campaign-service v1.0.80 reads of an estimate. */
export const META_AUDIENCE_ESTIMATE_KEYS = [
  'objective',
  'geoTargets',
  'targeting',
  'placements',
  'advantagePlacements',
  'optimizationGoal',
  'pixelId',
  'conversionEvent',
  'customConversionId',
  'leadFormId',
  'specialAdCategories',
  'brandSafety',
] as const;
/** What the page sends: those, and the fields that become them (`morePlacements`) or that a goal is judged by. Not the whole create: its bidding, format, cost goal and button are left out. */
export const META_AUDIENCE_ESTIMATE_REQUEST_KEYS = [...META_AUDIENCE_ESTIMATE_KEYS, 'morePlacements', 'valueBidding', 'variants'] as const;
export const META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE = 'The estimate covers one ad set, and this campaign has several.';
/** Both change the goal Meta is asked about, which campaign-service v1.0.80 doesn't read for an estimate: it would size another ad set. */
export const META_AUDIENCE_ESTIMATE_OTHER_GOAL_KEYS = ['callPhoneNumber', 'messageApp'] as const;
export const META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE = "The estimate doesn't cover ads that call a number or open a chat.";
/** Create leaves the choice out of the request and is held on it, so an estimate would size a wider audience than the page shows. */
export const META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE =
  "A choice above that shapes the audience can't be sent yet, so an estimate would leave it out. Clear it, or wait until it is confirmed.";
export const META_AUDIENCE_ESTIMATE_NO_PLACE_MESSAGE = 'Add a geo target to estimate the audience.';
export const META_AUDIENCE_ESTIMATE_FAILED_MESSAGE = "Couldn't get an estimate from Meta. Try again in a few minutes.";
export const META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE = 'Meta is still preparing this audience. Try again in a few minutes.';
export const META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE = "Meta gives no size for this audience. That doesn't mean nobody matches.";

/**
 * The Meta campaign spend cap (#7418, brief E7): `metaConfig.spendCap`, in whole units of the ad account's currency like
 * the budget (lfx-v2-campaign-service#848). campaign-service sends it as Meta's `spend_cap` in minor units, refuses one
 * finer than a cent, and refuses Meta's "remove the cap" value, 922337203685478 minor units, or more.
 */
export const META_SPEND_CAP_MAX_MINOR_UNITS = 922337203685478;
/**
 * Meta's published minimum spend cap on a USD account; campaign-service refuses less on one before anything is created.
 * The tab applies it to every cap because its Meta form is in USD throughout (`budgetUsd`): the LF Meta ad account bills
 * in USD.
 */
export const META_SPEND_CAP_MIN_USD = 100;

/** The Meta ad set's brand-safety tiers (#7418, brief E7), one content filter level each, in the order the tab shows them. */
export const META_BRAND_SAFETY_TIERS: readonly MetaBrandSafetyTierView[] = [
  { tier: 'FEED', label: 'Feeds', hint: 'Facebook and Instagram feeds.' },
  { tier: 'FACEBOOK', label: 'In-content', hint: 'Facebook in-stream video and Reels ads.' },
  { tier: 'AN', label: 'Audience Network', hint: 'Apps and sites outside Meta.' },
];
/** The content filter levels Meta offers on every tier, from the widest inventory to the narrowest. */
export const META_BRAND_SAFETY_LEVELS: readonly { level: MetaBrandSafetyLevel; label: string }[] = [
  { level: 'RELAXED', label: 'Expanded' },
  { level: 'STANDARD', label: 'Moderate' },
  { level: 'STRICT', label: 'Limited' },
];
/** The special ad categories a Meta create may declare (campaign-service `specialAdCategories`). Meta's political one is not supported. */
export const META_SPECIAL_AD_CATEGORIES: readonly { value: MetaSpecialAdCategory; label: string }[] = [
  { value: 'HOUSING', label: 'Housing' },
  { value: 'EMPLOYMENT', label: 'Employment' },
  { value: 'FINANCIAL_PRODUCTS_SERVICES', label: 'Financial products and services' },
];
/** The minimum ROAS Meta takes, a ratio (campaign-service `CheckMinROAS`), in steps of 1 / `META_MIN_ROAS_STEPS_PER_UNIT`. */
export const META_MIN_ROAS_LOWEST = 0.01;
export const META_MIN_ROAS_HIGHEST = 1000;
export const META_MIN_ROAS_STEPS_PER_UNIT = 10_000;
/** At most this many Publisher Block List ids: a business owns at most 200 block lists (campaign-service `MaxExcludedPublisherLists`). */
export const META_MAX_EXCLUDED_PUBLISHER_LISTS = 200;
/** The keys of `metaConfig.brandSafety`, spelled exactly; any other key is refused. */
export const META_BRAND_SAFETY_KEYS = ['contentFilterLevels', 'excludedPublisherListIds'] as const;
export const META_PUBLISHER_BLOCK_LISTS_LOADING = "Loading the Meta ad account's block lists…";
export const META_PUBLISHER_BLOCK_LISTS_REASONS = {
  restricted: 'Only the LF marketing team can choose block lists, because every foundation shares one Meta ad account.',
  failed: "Couldn't load the Meta ad account's block lists. Reload the page to try again.",
  empty: 'The Meta ad account has no block lists. Make one in Meta Business Settings, then reload.',
} as const;
export const META_PUBLISHER_BLOCK_LISTS_RESTRICTED_CODE = 'META_PUBLISHER_BLOCK_LISTS_RESTRICTED';
export const META_PUBLISHER_BLOCK_LISTS_RESTRICTED_MESSAGE = META_PUBLISHER_BLOCK_LISTS_REASONS.restricted;
export const META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_CODE = 'META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE';
export const META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to the Meta block lists could not be verified. Try again in a few minutes.';
export const META_PUBLISHER_BLOCK_LISTS_ACCESS_ERRORS = {
  restricted: { code: META_PUBLISHER_BLOCK_LISTS_RESTRICTED_CODE, message: META_PUBLISHER_BLOCK_LISTS_RESTRICTED_MESSAGE },
  unavailable: { code: META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_CODE, message: META_PUBLISHER_BLOCK_LISTS_ACCESS_UNAVAILABLE_MESSAGE },
} as const;
/** The coded 403 and 503 of the Meta custom conversion read (#7978), and of a create that names one (#7979). */
export const META_CUSTOM_CONVERSIONS_ACCESS_ERRORS = {
  restricted: {
    code: 'META_CUSTOM_CONVERSIONS_RESTRICTED',
    message: 'Only the LF marketing team can choose a custom conversion, because every foundation shares one Meta ad account.',
  },
  unavailable: {
    code: 'META_CUSTOM_CONVERSIONS_ACCESS_UNAVAILABLE',
    message: 'Your access to the Meta custom conversions could not be verified. Try again in a few minutes.',
  },
} as const;
/** The coded 403 and 503 of a website leads create (#8095), which names a pixel of the shared ad account. */
export const META_WEBSITE_LEADS_ACCESS_ERRORS = {
  restricted: {
    code: 'META_WEBSITE_LEADS_RESTRICTED',
    message: 'Only the LF marketing team can count leads on a website with a Meta pixel, because every foundation shares one Meta ad account.',
  },
  unavailable: {
    code: 'META_WEBSITE_LEADS_ACCESS_UNAVAILABLE',
    message: 'Your access to Meta website leads could not be verified. Try again in a few minutes.',
  },
} as const;
/** The coded 403 and 503 of a create whose ads call a phone number (#7984): its Leads objective is offered only to that team. */
export const META_CALL_ADS_ACCESS_ERRORS = {
  restricted: { code: 'META_CALL_ADS_RESTRICTED', message: 'Only the LF marketing team can create Meta ads that call a phone number.' },
  unavailable: {
    code: 'META_CALL_ADS_ACCESS_UNAVAILABLE',
    message: 'Your access to Meta ads that call a phone number could not be verified. Try again in a few minutes.',
  },
} as const;
export const META_CUSTOM_CONVERSIONS_LOADING = "Loading the Meta ad account's custom conversions…";
export const META_CUSTOM_CONVERSIONS_REASONS = {
  restricted: META_CUSTOM_CONVERSIONS_ACCESS_ERRORS.restricted.message,
  failed: "Couldn't load the Meta ad account's custom conversions. Reload the page to try again.",
  empty: 'The Meta ad account has no custom conversion to use. Make one in Meta Events Manager, then reload.',
} as const;

/** A Facebook Page post id (#7981), `<page id>_<post id>`, as campaign-service's `boostPostRE` has it. */
export const META_BOOST_POST_PATTERN = /^[1-9][0-9]{0,19}_[1-9][0-9]{0,19}$/;
/** The objectives a promoted post may have: it can be given neither a form nor a registration link. */
export const META_BOOST_OBJECTIVES = ['awareness', 'engagement', 'traffic'] as const;

/** The two ways the check for an Instagram post on a Meta create fails (#7988): promoting one needs `global_marketing_ops`. */
export const META_BOOST_INSTAGRAM_ACCESS_ERRORS = {
  restricted: {
    code: 'META_BOOST_INSTAGRAM_RESTRICTED',
    message: 'Only the LF marketing team can promote an existing Instagram post.',
  },
  unavailable: {
    code: 'META_BOOST_INSTAGRAM_ACCESS_UNAVAILABLE',
    message: 'Your access to promote an existing Instagram post could not be verified. Try again in a few minutes.',
  },
} as const;

/** The apps a Meta ad's button can open a chat in (#7982), as campaign-service's `messageApps` has them. */
export const META_MESSAGE_APPS = [
  { value: 'messenger', label: 'Messenger, with the connected Facebook Page' },
  { value: 'instagram', label: "Instagram, with the campaign's Instagram account" },
] as const;

/** A phone number a Meta ad's button can call (#7984), as campaign-service's `callPhoneNumberRE` has it: a plus sign, then the country code and the number, digits only. */
export const META_CALL_PHONE_NUMBER_PATTERN = /^\+[1-9][0-9]{6,14}$/;

/** The two ways a partner check on a Meta create fails (#7985): naming one needs `global_marketing_ops`. */
export const META_PARTNER_ADS_ACCESS_ERRORS = {
  restricted: {
    code: 'META_PARTNER_ADS_RESTRICTED',
    message: 'Only the LF marketing team can name a partner on Meta ads, because Meta may ask the partner for permission.',
  },
  unavailable: {
    code: 'META_PARTNER_ADS_ACCESS_UNAVAILABLE',
    message: 'Your access to name a partner on Meta ads could not be verified. Try again in a few minutes.',
  },
} as const;

/** The largest cost per result goal campaign-service takes on a Meta create (#7989), its `metaMaxBid`. */
export const META_COST_CAP_MAX = 1_000_000;

/**
 * The Meta placements offered beyond `META_SELECTABLE_PLACEMENTS` (#7990), as campaign-service's `MorePlacements` has them. Its
 * `InstagramExplore` is left out ({@link META_REMOVED_PLACEMENT}).
 */
export const META_MORE_PLACEMENTS: readonly MetaMorePlacementView[] = [
  { value: 'facebookMarketplace', label: 'Facebook Marketplace', needs: 'facebookFeed' },
  { value: 'facebookVideoFeeds', label: 'Facebook video feeds' },
  { value: 'facebookRightColumn', label: 'Facebook right column' },
  { value: 'facebookSearch', label: 'Facebook search results', needs: 'facebookFeed' },
  { value: 'facebookInstreamVideo', label: 'Facebook in-stream videos', needs: 'facebookFeed' },
  { value: 'facebookReelsOverlay', label: 'Ads on Facebook Reels' },
  { value: 'facebookProfileFeed', label: 'Facebook profile feed', needs: 'facebookFeed' },
  { value: 'facebookNotification', label: 'Facebook notifications', needs: 'facebookFeed' },
  { value: 'instagramExploreHome', label: 'Instagram Explore home' },
  { value: 'instagramProfileFeed', label: 'Instagram profile feed' },
  { value: 'instagramSearch', label: 'Instagram search results' },
  { value: 'instagramProfileReels', label: 'Instagram profile Reels' },
  { value: 'threadsFeed', label: 'Threads feed', needs: 'instagramFeed' },
];

/** The placement Meta removed that campaign-service still reads in `metaConfig.placements`: never offered, and refused when sent (#7990). */
export const META_REMOVED_PLACEMENT = 'instagramExplore';

/** How many ad sets one Meta campaign may have when it has several (#7996), and how long a name may be: campaign-service's `MinAdSets`, `MaxAdSets` and `MaxAdSetNameChars`. */
export const META_MIN_AD_SETS = 2;
export const META_MAX_AD_SETS = 5;
export const META_AD_SET_NAME_MAX_LENGTH = 100;

/** The more placements Meta can't give an image of their own (#7991), so none runs beside a separate Stories image: campaign-service's `storyRulePositions` lacks them. */
export const META_PLACEMENTS_WITHOUT_OWN_IMAGE: readonly MetaMorePlacement[] = [
  'facebookInstreamVideo',
  'facebookReelsOverlay',
  'facebookProfileFeed',
  'instagramProfileReels',
  'threadsFeed',
];

/** What one dynamic creative (#7980) holds at most, as campaign-service's `NormalizeDynamicCreative` has it. Texts are counted in characters. */
export const META_DYNAMIC_CREATIVE_MAX_IMAGES = 10;
export const META_DYNAMIC_CREATIVE_MAX_TEXTS = 5;
export const META_DYNAMIC_CREATIVE_MAX_PRIMARY_TEXT_CHARS = 1024;
/** For a headline and for a description. */
export const META_DYNAMIC_CREATIVE_MAX_HEADLINE_CHARS = 255;

/**
 * What the create route says when a Meta create carries one of the #7418 controls this deployment does not send. The
 * form never sends one in that state, so it comes from a tab opened while it was on: reload, then create again.
 */
export const META_CREATE_CONTROL_OFF_MESSAGES: Readonly<Record<MetaCreateControlKey, string>> = {
  spendCap: 'A Meta spend cap is not available on this deployment. Clear it to create the campaign without one.',
  brandSafety: 'Meta brand safety is not available on this deployment. Clear it to create the campaign without it.',
  advantageCreative: 'Meta Advantage+ creative is not available on this deployment. Turn it off to create the campaign.',
  advantagePlacements: 'Meta Advantage+ placements are not available on this deployment. Turn them off to create the campaign.',
  campaignBudget: 'A Meta campaign budget is not available on this deployment. Turn it off to create the campaign.',
  advantagePlus: 'A Meta Advantage+ campaign is not available on this deployment. Turn it off to create the campaign.',
  specialAdCategories: 'Meta special ad categories are not available on this deployment. Create this campaign in Meta Ads Manager.',
  valueBidding: 'Aiming for purchase value is not available for Meta on this deployment. Turn it off to create the campaign.',
  customConversionId: 'A Meta custom conversion is not available on this deployment. Clear it to create the campaign.',
  dynamicCreative: 'Meta dynamic creative is not available on this deployment. Turn it off to create the campaign.',
  boostPost: 'Promoting an existing Facebook post is not available on this deployment. Clear it to create the campaign.',
  boostInstagramMedia: 'Promoting an existing Instagram post is not available to you on this deployment. Clear it to create the campaign.',
  messageApp: 'Meta ads that open a chat are not available on this deployment. Choose no chat to create the campaign.',
  callPhoneNumber: 'Meta ads that call a phone number are not available to you on this deployment. Clear the number to create the campaign.',
  partnerPageId: 'Naming a partner on Meta ads is not available to you on this deployment. Clear the partner to create the campaign.',
  partnerInstagramUserId: 'Naming a partner on Meta ads is not available to you on this deployment. Clear the partner to create the campaign.',
  costCap: 'A Meta cost per result goal is not available on this deployment. Clear it to create the campaign.',
  morePlacements: 'More Meta placements are not available on this deployment. Clear them to create the campaign.',
  storyImageUrl: 'A separate Stories image is not available for Meta on this deployment. Clear it to create the campaign.',
  storyImageAssetId: 'A stored Stories image is not available for Meta on this deployment. Clear it to create the campaign.',
  adSets: 'Several Meta ad sets are not available on this deployment. Remove the extra ad sets to create the campaign.',
};
/** Held while the page has not yet heard whether the deployment takes a control the draft holds (a re-read or a failed one). */
export const META_CREATE_CONTROL_PENDING_MESSAGES: Readonly<Record<MetaCreateControlKey, string>> = {
  spendCap: 'Checking whether a Meta spend cap can be sent.',
  brandSafety: 'Checking whether Meta brand safety can be sent.',
  advantageCreative: 'Checking whether Meta Advantage+ creative can be sent.',
  advantagePlacements: 'Checking whether Meta Advantage+ placements can be sent.',
  campaignBudget: 'Checking whether a Meta campaign budget can be sent.',
  advantagePlus: 'Checking whether a Meta Advantage+ campaign can be created.',
  specialAdCategories: 'Checking whether a Meta special ad category can be sent.',
  valueBidding: 'Checking whether Meta can aim for purchase value.',
  customConversionId: 'Checking whether a Meta custom conversion can be sent.',
  dynamicCreative: 'Checking whether Meta dynamic creative can be sent.',
  boostPost: 'Checking whether an existing Facebook post can be promoted.',
  boostInstagramMedia: 'Checking whether an existing Instagram post can be promoted.',
  messageApp: 'Checking whether Meta ads can open a chat.',
  callPhoneNumber: 'Checking whether Meta ads can call a phone number.',
  partnerPageId: 'Checking whether Meta ads can name a partner.',
  partnerInstagramUserId: 'Checking whether Meta ads can name a partner.',
  costCap: 'Checking whether a Meta cost per result goal can be sent.',
  morePlacements: 'Checking whether more Meta placements can be sent.',
  storyImageUrl: 'Checking whether a separate Meta Stories image can be sent.',
  storyImageAssetId: 'Checking whether a stored Meta Stories image can be sent.',
  adSets: 'Checking whether several Meta ad sets can be sent.',
};
/** Held while the brief is unsaved, since the check reads the saved brief. */
export const META_CREATE_CONTROL_UNSAVED_MESSAGES: Readonly<Record<MetaCreateControlKey, string>> = {
  spendCap: "A Meta spend cap can't be checked until this brief is saved. Save the brief, or clear it.",
  brandSafety: "Meta brand safety can't be checked until this brief is saved. Save the brief, or clear it.",
  advantageCreative: "Meta Advantage+ creative can't be checked until this brief is saved. Save the brief, or turn it off.",
  advantagePlacements: "Meta Advantage+ placements can't be checked until this brief is saved. Save the brief, or turn them off.",
  campaignBudget: "A Meta campaign budget can't be checked until this brief is saved. Save the brief, or turn it off.",
  advantagePlus: "A Meta Advantage+ campaign can't be checked until this brief is saved. Save the brief, or turn it off.",
  specialAdCategories: "A Meta special ad category can't be checked until this brief is saved. Save the brief first.",
  valueBidding: "Aiming for purchase value on Meta can't be checked until this brief is saved. Save the brief, or turn it off.",
  customConversionId: "A Meta custom conversion can't be checked until this brief is saved. Save the brief, or clear it.",
  dynamicCreative: "Meta dynamic creative can't be checked until this brief is saved. Save the brief, or turn it off.",
  boostPost: "Promoting an existing Facebook post can't be checked until this brief is saved. Save the brief, or clear the post.",
  boostInstagramMedia: "Promoting an existing Instagram post can't be checked until this brief is saved. Save the brief, or clear the post.",
  messageApp: "Meta ads that open a chat can't be checked until this brief is saved. Save the brief, or choose no chat.",
  callPhoneNumber: "Meta ads that call a phone number can't be checked until this brief is saved. Save the brief, or clear the number.",
  partnerPageId: "A partner on Meta ads can't be checked until this brief is saved. Save the brief, or clear the partner.",
  partnerInstagramUserId: "A partner on Meta ads can't be checked until this brief is saved. Save the brief, or clear the partner.",
  costCap: "A Meta cost per result goal can't be checked until this brief is saved. Save the brief, or clear it.",
  morePlacements: "More Meta placements can't be checked until this brief is saved. Save the brief, or clear them.",
  storyImageUrl: "A separate Meta Stories image can't be checked until this brief is saved. Save the brief, or clear it.",
  storyImageAssetId: "A stored Meta Stories image can't be checked until this brief is saved. Save the brief, or clear it.",
  adSets: "Several Meta ad sets can't be checked until this brief is saved. Save the brief, or remove the extra ad sets.",
};
/** Held when that check failed, or was cleared with none in flight: the tab offers Retry, so the values entered stay. */
export const META_CREATE_CONTROL_FAILED_MESSAGES: Readonly<Record<MetaCreateControlKey, string>> = {
  spendCap: 'Could not confirm that a Meta spend cap can be sent. Retry the check, or clear it.',
  brandSafety: 'Could not confirm that Meta brand safety can be sent. Retry the check, or clear it.',
  advantageCreative: 'Could not confirm that Meta Advantage+ creative can be sent. Retry the check, or turn it off.',
  advantagePlacements: 'Could not confirm that Meta Advantage+ placements can be sent. Retry the check, or turn them off.',
  campaignBudget: 'Could not confirm that a Meta campaign budget can be sent. Retry the check, or turn it off.',
  advantagePlus: 'Could not confirm that a Meta Advantage+ campaign can be created. Retry the check, or turn it off.',
  specialAdCategories: 'Could not confirm that a Meta special ad category can be sent. Retry the check.',
  valueBidding: 'Could not confirm that Meta can aim for purchase value. Retry the check, or turn it off.',
  customConversionId: 'Could not confirm that a Meta custom conversion can be sent. Retry the check, or clear it.',
  dynamicCreative: 'Could not confirm that Meta dynamic creative can be sent. Retry the check, or turn it off.',
  boostPost: 'Could not confirm that an existing Facebook post can be promoted. Retry the check, or clear the post.',
  boostInstagramMedia: 'Could not confirm that an existing Instagram post can be promoted. Retry the check, or clear the post.',
  messageApp: 'Could not confirm that Meta ads can open a chat. Retry the check, or choose no chat.',
  callPhoneNumber: 'Could not confirm that Meta ads can call a phone number. Retry the check, or clear the number.',
  partnerPageId: 'Could not confirm that Meta ads can name a partner. Retry the check, or clear the partner.',
  partnerInstagramUserId: 'Could not confirm that Meta ads can name a partner. Retry the check, or clear the partner.',
  costCap: 'Could not confirm that a Meta cost per result goal can be sent. Retry the check, or clear it.',
  morePlacements: 'Could not confirm that more Meta placements can be sent. Retry the check, or clear them.',
  storyImageUrl: 'Could not confirm that a separate Meta Stories image can be sent. Retry the check, or clear it.',
  storyImageAssetId: 'Could not confirm that a stored Meta Stories image can be sent. Retry the check, or clear it.',
  adSets: 'Could not confirm that several Meta ad sets can be sent. Retry the check, or remove the extra ad sets.',
};

/**
 * The countries for which Meta requires the EU Digital Services Act disclosures
 * (`dsa_beneficiary` / `dsa_payor` on the ad set): "For ad sets targeting the EU and/or associated
 * territories, the dsa_payor and dsa_beneficiary fields are required." The 27 member states, the
 * parts of the EU that carry their own ISO code (Åland and France's outermost regions), and the
 * non-EU EEA states (IS, LI, NO) — inclusive on purpose. Mirrors campaign-service's
 * `dsaTerritories` (linuxfoundation/lfx-v2-campaign-service#414), which refuses a create targeting
 * any of these without both disclosures. GB and CH are not in it.
 */
export const META_DSA_TERRITORIES: ReadonlySet<string> = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'AX',
  'GF',
  'GP',
  'MQ',
  'RE',
  'YT',
  'MF',
  'IS',
  'LI',
  'NO',
]);

/** Longest DSA beneficiary or payor name campaign-service accepts (runes). Mirrors `maxDSANameRunes`. */
export const META_DSA_NAME_MAX_LENGTH = 256;

/**
 * Input bounds the Microsoft client enforces BEFORE its first create call, mirrored here so the
 * form and the BFF refuse synchronously instead of enqueuing a job that cannot succeed.
 *
 * Verified against `origin/main` of campaign-service:
 * - `maxKeywords = 60` (`internal/platform/microsoft/targeting.go:86`)
 * - `maxKeywordTextRunes = 100` (`targeting.go:75`) — measured in RUNES, matching Microsoft's
 *   character-based limit; a byte count would reject a valid CJK keyword.
 * - `maxGeoTargets = 30` (`internal/platform/microsoft/geo.go:109`)
 *
 * Each is a hard error upstream, and because `CreateCampaigns` is asynchronous that error is a
 * FAILED JOB the operator has to go and read rather than a refusal of the request they made — the
 * same class as the CPC bid range below.
 */
export const MICROSOFT_MAX_KEYWORDS = 60;
export const MICROSOFT_MAX_KEYWORD_TEXT_LENGTH = 100;
export const MICROSOFT_MAX_GEO_TARGETS = 30;

/**
 * The {@link COUNTRIES} codes Microsoft cannot target (#7004): those missing from the "Country Codes" table campaign-service
 * resolves against (`isoCountryNames`, `internal/platform/microsoft/geo_countries.go`, cs main `a54258ccf`). A create
 * carrying one fails before anything is made, so the brief's seed leaves them out. Keep it in step with that file and
 * with {@link COUNTRIES} (a spec pins both). Hand-typed chips are not filtered: a typed code Microsoft refuses fails
 * the create before anything is made, with Microsoft's own error, rather than vanishing from the list.
 */
export const MICROSOFT_UNTARGETABLE_COUNTRY_CODES: ReadonlySet<string> = new Set([
  'AX',
  'BL',
  'BQ',
  'BV',
  'CU',
  'CW',
  'EH',
  'GG',
  'GS',
  'HM',
  'IM',
  'IO',
  'IR',
  'JE',
  'KP',
  'MF',
  'SD',
  'SJ',
  'SS',
  'SX',
  'SY',
  'TF',
  'UM',
]);

/**
 * Maximum keyword rows one bulk pause/remove request may carry.
 *
 * This bounds SERVER FAN-OUT, not a platform limit. Each distinct campaign in the body costs a
 * resolver call and then a mutation call, made sequentially while the request is held open, so
 * an unbounded array turns one authenticated request into thousands of upstream calls against
 * a live ad account — the shape most likely to trip upstream rate limiting and fail campaigns
 * for a reason that has nothing to do with the request. 50 is the most rows this UI's keyword
 * table exposes at once, so it cannot be reached by the product's own flows.
 */
export const MAX_BULK_KEYWORD_ACTIONS = 50;

/**
 * Google Ads resource ids are the canonical base-10 spelling of a positive int64.
 *
 * Mirrors campaign-service's own declaration on `keyword-action-input` — `Pattern("^[0-9]+$")`
 * with `MaxLength(19)` — and its design states why the digits-only rule is load-bearing rather
 * than cosmetic: these ids are concatenated into a Google Ads resource NAME, so the same
 * injection reasoning that governs the customer id applies. 19 rather than 20 because
 * `math.MaxInt64` ("9223372036854775807") has nineteen digits.
 *
 * Shape only. Kept as the first gate because these ids are concatenated into a Google Ads
 * resource NAME, so the same injection reasoning that governs the customer id applies; the RANGE
 * check lives in `isCanonicalGoogleAdsResourceId` below, because the int64 ceiling is arithmetic
 * a regex states badly — an attempt to spell it as alternation silently rejected
 * `math.MaxInt64` itself.
 */
export const GOOGLE_ADS_RESOURCE_ID_RE = /^[0-9]{1,19}$/;

/**
 * Whether an id is a CANONICAL positive int64, which is what callers' error messages promise.
 *
 * The regex above admits "0", the leading-zero spelling "0305729261", and the out-of-range
 * "9999999999999999999". Those were deferred to campaign-service, so the controller refused
 * malformed ids with a message it did not actually enforce, and these three reached upstream to
 * be rejected there instead.
 *
 * Ruling them out BEFORE any fan-out is what keeps the batch all-or-nothing: the controller
 * validates every row before mutating anything, and a keyword REMOVE is irreversible, so a
 * half-applied batch cannot be undone by retrying.
 *
 * BigInt, not Number: `math.MaxInt64` exceeds `Number.MAX_SAFE_INTEGER`, so a Number comparison
 * cannot distinguish the ceiling from the values just past it.
 */
const MAX_INT64 = 9223372036854775807n;

export function isCanonicalGoogleAdsResourceId(value: unknown): boolean {
  return isCanonicalPositiveInt64(value);
}

/**
 * Whether a value is a string spelling a positive int64 canonically: digits only, no leading zero,
 * at most `math.MaxInt64`. Shared by the Google Ads resource ids above and LinkedIn campaign ids.
 */
export function isCanonicalPositiveInt64(value: unknown): boolean {
  // `unknown`, not `string`: the caller validates req.body, which is CAST rather than parsed, so
  // a JSON number reaches here as a number. RE.test() coerces it and passes, and the
  // startsWith() below then threw a TypeError -- turning malformed input into a 500 instead of
  // the 400 the validation exists to produce.
  if (typeof value !== 'string') {
    return false;
  }
  if (!GOOGLE_ADS_RESOURCE_ID_RE.test(value)) {
    return false;
  }
  // Rejects "0" and every leading-zero spelling: a canonical id never starts with '0'.
  if (value.startsWith('0')) {
    return false;
  }
  return BigInt(value) <= MAX_INT64;
}

/**
 * The match type a newly added keyword starts at.
 *
 * `Phrase` is the middle of Microsoft's three: `Broad` can spend on loosely related queries and
 * `Exact` can starve a new campaign of volume, so the default is wrong in neither direction and
 * the operator can change it on the row afterwards.
 *
 * Named rather than inlined because the add-time duplicate check has to agree with it. Uniqueness
 * is `(matchType, case-folded text)` upstream, so the check can only refuse a new row against
 * EXISTING rows at the match type the new row will actually carry — if the two drift apart, the
 * check either refuses a keyword upstream accepts or admits one it rejects.
 */
export const MICROSOFT_NEW_KEYWORD_MATCH_TYPE = 'Phrase' as const;

/**
 * Upper bound on Microsoft's DAILY budget (`internal/platform/microsoft/campaign.go:59`,
 * `maxBudget`), rejected during dispatch and therefore a dead job rather than a refused request —
 * the same reasoning as `REDDIT_MAX_BUDGET_USD`, which caps the sibling platform for the same
 * class of reason.
 *
 * The LOWER bound is deliberately not a constant. This app's floor is 1 across every paid
 * platform (Meta, LinkedIn and Reddit all gate on `< 1`, and all five budget inputs declare
 * `min="1"`), which is STRICTER than the client's `> 0`. A sub-unit daily budget is not a spend
 * plan any of these channels can execute meaningfully, and diverging from the house floor for
 * Microsoft alone would be a surprise rather than a feature.
 */
export const MICROSOFT_MAX_BUDGET = 1_000_000_000;

/**
 * Control characters Microsoft's `Keyword.Text` rejects, mirroring Go's `unicode.IsControl`
 * (`internal/platform/microsoft/targeting.go` checks every keyword with it, PRE-trim).
 *
 * Covers C0 (U+0000-U+001F), DEL (U+007F) AND C1 (U+0080-U+009F). The C1 half is easy to miss and
 * was: an earlier version stopped at DEL, so U+0085 (NEL) passed this preflight, was queued, and
 * was then rejected upstream — after the campaign hierarchy may already have been created, which
 * is the partial-create this guard exists to prevent.
 *
 * U+00A0 (NBSP) is deliberately OUTSIDE the range: Go reports `IsControl(U+00A0) == false`, so
 * rejecting it here would refuse a keyword Microsoft accepts. Verified by running both.
 */
// eslint-disable-next-line no-control-regex
export const MICROSOFT_CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F]/;

/**
 * The match types Microsoft's `Keyword.MatchType` accepts, in the PascalCase vocabulary the client
 * canonicalises (`canonicalMatchType`) — deliberately not Google's SCREAMING_CASE.
 *
 * DERIVED from a `Record` keyed by the union rather than written as a `Set` literal, and the
 * difference is the whole point: `ReadonlySet<CampaignKeyword['matchType']>` only checks that the
 * values listed BELONG to the union, so adding a member to the union and forgetting it here would
 * compile silently and reject a keyword Microsoft accepts. A `Record<Union, true>` is exhaustive —
 * omitting a member is a compile error — so the union stays the single source of truth.
 */
const MICROSOFT_MATCH_TYPE_MAP: Record<CampaignKeyword['matchType'], true> = { Exact: true, Phrase: true, Broad: true };

const MICROSOFT_MATCH_TYPE_KEYS: ReadonlySet<string> = new Set(Object.keys(MICROSOFT_MATCH_TYPE_MAP).map((k) => k.toLowerCase()));

/**
 * Canonicalise a match type to the PascalCase vocabulary, or null when it is not one.
 *
 * Mirrors the client's `canonicalMatchType`, and exists for the UI rather than the wire: the
 * match-type `<select>` offers only `Exact`/`Phrase`/`Broad`, so a chip seeded with the brief's raw
 * `EXACT` rendered with NO option selected — the operator saw an empty dropdown on a keyword that
 * would nonetheless dispatch fine.
 *
 * The BFF still forwards whatever it receives, since upstream canonicalises anyway. Canonicalising
 * at the SEED is what keeps the rendered control and the stored value in agreement.
 */
export function canonicalMicrosoftMatchType(value: unknown): CampaignKeyword['matchType'] | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  const match = (Object.keys(MICROSOFT_MATCH_TYPE_MAP) as CampaignKeyword['matchType'][]).find((k) => k.toLowerCase() === key);
  return match ?? null;
}

/**
 * Is `value` a match type Microsoft accepts?
 *
 * CASE-INSENSITIVE and trimming, mirroring the client's `canonicalMatchType`, which does
 * `strings.ToLower(strings.TrimSpace(in))`. An exact-case `Set.has` was stricter than upstream and
 * refused `EXACT` or ` exact ` — rejecting a request the service would have accepted, and reporting
 * the platform as unconfigured rather than naming the real problem.
 *
 * The ORIGINAL value is still forwarded on the wire: upstream canonicalises it anyway, so rewriting
 * it there would be a second normalization that could only drift. Use `canonicalMicrosoftMatchType`
 * when the PascalCase form is needed for DISPLAY.
 */
export function isMicrosoftMatchType(value: unknown): boolean {
  return typeof value === 'string' && MICROSOFT_MATCH_TYPE_KEYS.has(value.trim().toLowerCase());
}

/**
 * The inclusive bounds Microsoft's ad-group `CpcBid` must fall within when one is SUPPLIED
 * (`internal/platform/microsoft/targeting.go:116-117`, `minCpcBid`/`maxCpcBid`).
 *
 * In whole units of the ad ACCOUNT's currency — no micros, no FX — the same unit rule as the
 * budget. Out-of-range is a HARD refusal in the client, and because `CreateCampaigns` is
 * asynchronous that refusal surfaces as a dead job rather than an error on the request, which is
 * why both the UI and the BFF check it before dispatch.
 *
 * Note that ZERO is NOT in range and is still valid input: it means UNSET, and unset is a
 * documented serve-capable state (Microsoft applies the account-currency minimum). So the test is
 * "if a bid is supplied, it must be within these bounds", not "the value must be within them".
 *
 * Shared rather than duplicated per layer so the UI guard and `buildMicrosoftConfig` cannot drift.
 */
export const MICROSOFT_MIN_CPC_BID = 0.01;
export const MICROSOFT_MAX_CPC_BID = 1000;

// ---------------------------------------------------------------------------
// Campaign Bidding at create time (#3299)
// ---------------------------------------------------------------------------

/**
 * The bidding strategies a per-platform create config accepts, spelled exactly — campaign-service
 * does no case folding (linuxfoundation/lfx-v2-campaign-service#332, `internal/dispatch/bidding.go`).
 * The first is the default.
 */
export const CAMPAIGN_BIDDING_STRATEGIES = ['automatic', 'manual'] as const;

/**
 * Every platform whose create config takes a `bidding` object. Google Ads is NOT one: it has its
 * own bidding plan (`googleAdsConfig.biddingStrategy`), and campaign-service refuses
 * `googleAdsConfig.bidding` with a 400.
 */
export const CAMPAIGN_BIDDING_PLATFORMS = ['linkedin-ads', 'meta-ads', 'microsoft-ads', 'reddit-ads', 'twitter-ads'] as const;

/**
 * The bidding platforms the create flow renders a control for, in section order. X's section, and
 * so its control, exists only while `CampaignListResult.twitterCreateEnabled` is an explicit yes;
 * every reader of this list also requires the platform to be selected.
 */
export const CAMPAIGN_BIDDING_CREATE_PLATFORMS: readonly CampaignBiddingPlatform[] = ['linkedin-ads', 'meta-ads', 'microsoft-ads', 'reddit-ads', 'twitter-ads'];

/**
 * campaign-service's own synchronous refusal of a `bidding` object, e.g.
 * `invalid campaign config: metaConfig.bidding: bidAmount must be greater than zero` (`biddingInvalid`,
 * `internal/dispatch/bidding.go`). Its text is the service's own: the only caller input it can echo is
 * the amount, or an unknown key quoted and cut to 40 characters, and nothing comes from an ad
 * platform. So unlike the other create refusals the BFF may show it — it is the one that tells the
 * operator which bid to fix. Google's `googleAdsConfig.bidding` refusal is deliberately not matched.
 */
export const CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN = /invalid campaign config: (?:linkedIn|meta|microsoft|reddit|twitter)Config\.bidding: .+/;

/**
 * campaign-service's synchronous refusal of a Reddit community or interest it could not resolve (#6108 row 4,
 * `internal/dispatch/reddit_targeting_resolution.go`, #573), e.g.
 * `invalid campaign config: redditConfig.interests: entry 2 names 3 Reddit interests; send the interest id instead`.
 * The entry is named by position, and the only caller value it can echo passes `domain.CallerValue` (letters, digits and
 * `._:-`, at most 64, quoted; anything else is withheld). So, like the bidding refusal, the BFF may show it: it tells
 * the operator which entry to fix.
 */
export const CAMPAIGN_SERVICE_REDDIT_TARGETING_REFUSAL_PATTERN = /invalid campaign config: redditConfig\.(?:subreddits|interests): entry \d+ .+/;

/**
 * campaign-service's synchronous refusal of a Reddit region, city or DMA (#6108 row 7, `ValidateSubCountryGeoTargets` in
 * `internal/platform/reddit/subcountry_geo.go`, mapped by `redditLookupPreflightError`, #549), e.g.
 * `invalid campaign config: redditConfig.subCountryGeoTargets: entry 2 ("US-ZZ") is not a targetable Reddit geolocation`.
 * Reddit's own reason is not quoted: the entry is named by position, and the only caller value it can echo passes
 * `domain.CallerValue`. So, like the community and interest refusal, the BFF may show it: it tells the operator which
 * location to fix. It also matches campaign-service's config-only `NormalizeSubCountryGeoTargets` refusals, which the
 * create route refuses first anyway.
 */
export const CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO_REFUSAL_PATTERN = /invalid campaign config: redditConfig\.subCountryGeoTargets: entry \d+ .+/;

/**
 * campaign-service's two refusals of a create whose brief is no longer the approved version this page
 * read (#4983). Both mean the stored brief moved since this tab loaded it, most often because it was
 * edited and saved in another tab: a replace resets it to `draft` and bumps its version.
 *
 * - 409 `brief is no longer approved at the expected version; refresh and re-approve, then retry`
 *   (`domain.ErrStaleApproval` from the row-locked job insert, `mapBriefErr` in `internal/service/brief.go`)
 * - 400 `brief must be approved before creating campaigns` (`BriefService.CreateCampaigns`, read before
 *   the job is started)
 *
 * Matched on the service's own wording, as {@link CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN} is, so no
 * other refusal is relabelled.
 */
export const CAMPAIGN_SERVICE_STALE_BRIEF_REFUSAL_PATTERN =
  /brief is no longer approved at the expected version|brief must be approved before creating campaigns/;

/**
 * What the create flow says for {@link CAMPAIGN_SERVICE_STALE_BRIEF_REFUSAL_PATTERN}. Retrying from
 * this tab cannot clear it: the brief on screen is not the one stored, so the remedy is a refresh.
 *
 * States the fact and names another tab only as the likely cause, because the 400 also follows an
 * approval in this tab that failed or never finished, and another person can replace the brief too.
 */
export const CAMPAIGN_CREATE_STALE_BRIEF_MESSAGE =
  'This brief is no longer the approved version this page loaded (it may have been edited in another tab or window), so nothing was created. Refresh the page and open the brief again before creating campaigns.';

/**
 * The paid save refusal `unowned-brief-exists`, worded for the Implement tab, which offers both ways
 * out right under it: Open to edit (load the saved brief into the Plan editor) and Replace saved brief
 * (#4983). The email surface keeps its own wording, which has neither button.
 */
export const CAMPAIGN_PAID_UNOWNED_BRIEF_MESSAGE =
  'This event already has a saved brief that was not opened here, so this one was not saved over it. Open the saved brief to edit it, or replace it with this one.';

/** The largest starting bid campaign-service sets on any platform (`maxCreateBid`), in the platform's currency. */
export const CAMPAIGN_BIDDING_MAX_BID = 1_000_000;

/** One micro-unit per major unit: the finest unit any of these platforms bids in, so every bid is a whole number of them. */
export const CAMPAIGN_BIDDING_MICRO_SCALE = 1_000_000;

/** Whole cents. LinkedIn, Microsoft and Meta bids are refused with a third decimal rather than rounded. */
export const CAMPAIGN_BIDDING_CENT_SCALE = 100;

/**
 * What each platform accepts as a manual create-time bid, mirroring the checks campaign-service
 * runs before it accepts a create (linuxfoundation/lfx-v2-campaign-service#332):
 *
 * - LinkedIn (`linkedinBidPlan`, `linkedin.ValidateBidAmount`): USD, whole cents, 0.01–1,000,000.
 *   Automatic is a WEBSITE_VISIT campaign bidding MAX_CLICK; manual a WEBSITE_CONVERSION campaign
 *   with a CPC `unitCost`.
 * - Meta (`metaBidPlan`, `meta.ManualBidSupported`, `meta.BidCapDailyBudgetMultiple`): two
 *   decimals at most; only the traffic or leads objective (the ad set must optimise for link
 *   clicks); and a DAILY budget of at least 5× the bid, checked by the Meta client before anything
 *   is created. A lifetime budget has no such rule.
 * - Microsoft (`microsoftBidPlan`, `microsoft.ValidateMaxCPCBid`): two decimals at most, 0.01–1,000.
 * - Reddit (`redditBidPlan`, `reddit.ManualCPCBidSupported`): whole micro-units; only the traffic
 *   objective, the one Reddit objective here that bids per click. campaign-service assumes
 *   `conversions` when no objective is sent.
 * - X (`twitterBidPlan`): whole micro-units; the bid may not exceed the campaign's daily budget.
 *
 * Every platform but LinkedIn bids in the ad ACCOUNT's own currency, which neither this app nor
 * campaign-service converts. A platform's own floor (LinkedIn's depends on the audience) is checked
 * when the campaign is created, so a bid inside these limits can still be refused there.
 */
export const CAMPAIGN_BIDDING_RULES: Readonly<Record<CampaignBiddingPlatform, CampaignBiddingPlatformRule>> = {
  'linkedin-ads': {
    label: 'LinkedIn',
    currency: 'USD',
    scale: CAMPAIGN_BIDDING_CENT_SCALE,
    minBid: 0.01,
    maxBid: CAMPAIGN_BIDDING_MAX_BID,
    manualObjectives: null,
    defaultObjective: null,
    dailyBudgetMultiple: null,
    bidAtMostDailyBudget: false,
    automaticDescription: 'LinkedIn optimizes for website visits and sets every bid (maximum clicks).',
    manualDescription: 'Creates a website-conversion campaign with a manual cost-per-click bid.',
    currencyHint: 'In USD, whole cents (for example 2.50).',
    limitText: "LinkedIn's own minimum depends on the audience and is checked when the campaign is created.",
  },
  'meta-ads': {
    label: 'Meta',
    currency: 'account',
    scale: CAMPAIGN_BIDDING_CENT_SCALE,
    minBid: 0.01,
    maxBid: CAMPAIGN_BIDDING_MAX_BID,
    manualObjectives: ['traffic', 'leads'],
    defaultObjective: 'traffic',
    dailyBudgetMultiple: 5,
    bidAtMostDailyBudget: false,
    automaticDescription: 'Meta bids for the lowest cost, with no cap.',
    manualDescription: 'Caps the cost per link click on the ad set.',
    currencyHint: "In the ad account's currency, at most two decimal places. Not converted from USD.",
    limitText: 'Needs the Traffic or Leads objective, and a daily budget of at least 5× the bid.',
  },
  'microsoft-ads': {
    label: 'Microsoft Ads',
    currency: 'account',
    scale: CAMPAIGN_BIDDING_CENT_SCALE,
    minBid: MICROSOFT_MIN_CPC_BID,
    maxBid: MICROSOFT_MAX_CPC_BID,
    manualObjectives: null,
    defaultObjective: null,
    dailyBudgetMultiple: null,
    bidAtMostDailyBudget: false,
    automaticDescription: 'Microsoft Advertising maximizes clicks within the budget.',
    manualDescription: 'Uses Enhanced CPC with this max CPC bid on the ad group.',
    currencyHint: "In the ad account's currency, at most two decimal places. Not converted from USD.",
    limitText: `Between ${MICROSOFT_MIN_CPC_BID} and ${MICROSOFT_MAX_CPC_BID}.`,
  },
  'reddit-ads': {
    label: 'Reddit',
    currency: 'account',
    scale: CAMPAIGN_BIDDING_MICRO_SCALE,
    minBid: 0.000001,
    maxBid: CAMPAIGN_BIDDING_MAX_BID,
    manualObjectives: ['traffic'],
    defaultObjective: 'conversions',
    dailyBudgetMultiple: null,
    bidAtMostDailyBudget: false,
    automaticDescription: 'Reddit sets every bid.',
    manualDescription: 'Bids a manual cost per click on each ad group.',
    currencyHint: "In the ad account's currency. Not converted from USD.",
    limitText: 'Needs the Traffic objective and per-ad-group budgets.',
  },
  'twitter-ads': {
    label: 'X',
    currency: 'account',
    scale: CAMPAIGN_BIDDING_MICRO_SCALE,
    minBid: 0.000001,
    maxBid: CAMPAIGN_BIDDING_MAX_BID,
    manualObjectives: null,
    defaultObjective: null,
    dailyBudgetMultiple: null,
    bidAtMostDailyBudget: true,
    automaticDescription: 'X sets every bid.',
    manualDescription: 'Bids a maximum amount, charged per link click.',
    currencyHint: "In the ad account's currency. Not converted from USD.",
    limitText: 'May not exceed the daily budget.',
  },
};

/** ISO 3166-1 alpha-2 shape for a Meta geo target, after normalization. */
export const META_GEO_CODE_PATTERN = /^[A-Z]{2}$/;

/**
 * Account-id shapes campaign-service's report-backed account monitors accept
 * (`monitor-microsoft-ads-account` / `monitor-twitter-ads-account` in its `design/connection.go`).
 *
 * Checked in the BFF so a malformed id is a named 400 here rather than a Goa pattern error from
 * upstream. Microsoft's is a positive int64 with no leading zero; X's is the connection's own
 * alphanumeric handle rule, at most 64 characters.
 */
export const MICROSOFT_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^[1-9][0-9]{0,17}$/;
export const TWITTER_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

/**
 * The account monitors' trailing-days bounds, inclusive. Campaign-service REJECTS a value outside
 * them with a 400 rather than clamping, so the BFF clamps first — the behaviour the legacy Meta and
 * Reddit monitor routes already had.
 */
export const ACCOUNT_MONITOR_MIN_DAYS = 7;
export const ACCOUNT_MONITOR_MAX_DAYS = 90;
export const ACCOUNT_MONITOR_DEFAULT_DAYS = 30;

/**
 * The `reason` values campaign-service's X account monitor answers its 409 with — a closed enum
 * upstream (`AccountMonitorConflictError`). The BFF forwards a reason only when it is one of these,
 * so no other upstream text reaches the client.
 */
export const ACCOUNT_MONITOR_CONFLICT_REASONS = ['account_too_many_active_campaigns', 'account_timezone_unsupported', 'campaign_account_mismatch'] as const;

/**
 * The message campaign-service's account monitors answer their 400 with when the platform's
 * metrics are switched off in that deployment (`MICROSOFT_METRICS_ENABLED` / `TWITTER_METRICS_ENABLED`
 * not "true") or the platform has no monitor at all: `ErrAccountMetricsUnsupported`, classified by
 * its `classifyDiscoveryError` as `"<operation> is not supported for this platform"`. The other
 * 400s (an unusable connection, an account the connection does not manage) carry other text, so
 * this exact string is what tells "not enabled" apart from "misconfigured".
 */
export const ACCOUNT_MONITOR_UNSUPPORTED_UPSTREAM_MESSAGE = 'account monitor is not supported for this platform';

/** The `upstreamCode` the BFF puts on that 400, so the Monitor tab can show "not enabled" rather than an error. */
export const ACCOUNT_MONITOR_METRICS_DISABLED_CODE = 'metrics_not_enabled';

/**
 * The `upstreamCode` the BFF puts on an account-monitor 404 only when it is campaign-service's own
 * typed not-found (the project has no connection for the platform). Any other 404 — a gateway or
 * routing miss — carries no code, so the Monitor tab shows it as a retryable error rather than
 * claiming the connection is absent.
 */
export const ACCOUNT_MONITOR_NO_CONNECTION_CODE = 'connection_not_found';

/**
 * The `upstreamCode` the BFF puts on a LinkedIn, Reddit or Meta monitor read through the LF system
 * account (#5889) that campaign-service could not serve that way: its typed "no connection" 404 (no
 * system account configured for the platform or account), or a 400 `missing_field` from a release
 * that still requires LinkedIn's account. The Monitor tab then shows the notice for the state behind
 * the fallback (`MonitorConnectionAccount.fallbackFrom`), as it did before the fallback existed.
 */
export const ACCOUNT_MONITOR_SYSTEM_ACCOUNT_REFUSED_CODE = 'system_account_refused';

/**
 * The Monitor tab's connection-backed platforms, each with the campaign-service provider whose
 * connection binds its account. Ordered as the tab's buttons are.
 */
export const MONITOR_CONNECTION_PROVIDERS: Readonly<Record<MonitorConnectionPlatform, CampaignServiceMonitorProvider>> = {
  linkedin: 'linkedin-ads',
  reddit: 'reddit-ads',
  meta: 'meta-ads',
  microsoft: 'microsoft-ads',
  twitter: 'twitter-ads',
};

/**
 * Account-id shapes campaign-service's LIVE-read account monitors accept (`monitor-linkedin-ads-account`,
 * `monitor-meta-ads-account`, `monitor-reddit-ads-account`). With the monitor cutover on, the picker
 * offers the connection's bound account rather than an allowlist entry, so the BFF checks the id's
 * shape instead — the same patterns, and the same 64-character cap the connections store.
 */
export const LINKEDIN_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^[0-9]{1,64}$/;
/** A Google Ads customer id as the Monitor and Optimize pickers send it (#7076): ten bare digits, as account discovery lists it. */
export const GOOGLE_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^[0-9]{10}$/;

/**
 * A LinkedIn ad account as `linkedInConfig.adAccountId` and the `account_id` of campaign-service's
 * LinkedIn reads take it: the bare account number, no `urn:li:sponsoredAccount:` prefix (#5809,
 * linuxfoundation/lfx-v2-campaign-service#581).
 */
export const LINKEDIN_AD_ACCOUNT_ID_PATTERN = LINKEDIN_ADS_MONITOR_ACCOUNT_ID_PATTERN;

/** A LinkedIn create naming a granted ad account from a caller without `global_marketing_ops` on the project (#5809). */
export const LINKEDIN_AD_ACCOUNT_RESTRICTED_MESSAGE = 'Only the LF marketing team can create a LinkedIn campaign in another ad account.';

/** A LinkedIn create naming a granted ad account, refused because the caller's `global_marketing_ops` could not be checked (#5809). */
export const LINKEDIN_AD_ACCOUNT_ACCESS_UNAVAILABLE_MESSAGE = "The LinkedIn ad account choice couldn't be checked right now. Try again in a moment.";
export const META_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^act_[0-9]{1,60}$/;
export const REDDIT_ADS_MONITOR_ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_]{1,64}$/;

/**
 * The shape of campaign-service's optional account-monitor `currency` (`Pattern ^[A-Z]{3}$`): the ad
 * account's ISO 4217 code, in which its spend and budgets are reported unconverted. The BFF passes
 * on only a value of this shape; anything else is treated as absent, so the panel stays neutral.
 */
export const ACCOUNT_MONITOR_CURRENCY_PATTERN = /^[A-Z]{3}$/;

/**
 * The Monitor tab's date-range buttons, in trailing days (#7384). Every platform's monitor read takes 7 to 90 days, at the
 * BFF (`ACCOUNT_MONITOR_MIN_DAYS`/`ACCOUNT_MONITOR_MAX_DAYS`) and in campaign-service (`monitorDaysMin`/`monitorDaysMax`).
 * Google's keyword and audience reads stop at 30 days, so past that they say which window they cover
 * (`googleInsightsWindowNote`). The legacy Google monitor read (`LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` off, root-only)
 * also snaps to 30 days; that flag is on in every environment.
 */
export const MONITOR_DATE_RANGE_OPTIONS = [7, 14, 30, 60, 90] as const;

/** Rows per page in the Monitor tab's Google Ads keyword table. */
export const MONITOR_KEYWORD_PAGE_SIZE = 10;

/**
 * The query parameter, and its one value, the Monitor tab sends on a monitor read whose account (or
 * panel) came from `/api/campaigns/monitor/connections` — i.e. from a pod with the monitor cutover
 * ON. The flag is per pod and the two reads are separately load-balanced, so during a rolling flag
 * change the monitor read can land on a pod with it OFF. That pod refuses the read with
 * `MONITOR_CUTOVER_MISMATCH_CODE` rather than serve it from the legacy path, which would swap the
 * account (LinkedIn's default) or refuse it as off the allowlist (Reddit, Meta).
 */
export const MONITOR_ACCOUNT_SOURCE_PARAM = 'accountSource';

/** The ad-account picker entry that names no account (#7076): the server reads the account it would pick itself (#5889, #5622). */
export const MONITOR_DEFAULT_ACCOUNT_OPTION: MonitorAccountPickerOption = { key: '', label: 'Default account' };

/**
 * The monitor-read query parameter the Monitor and Optimize tabs send, as `true`, to ask for every campaign on the
 * account (#6209, #7076). Optimize withholds its suggestions for a campaign another project manages.
 */
export const MONITOR_ACCOUNT_WIDE_PARAM = 'accountWide';
export const MONITOR_ACCOUNT_SOURCE_CONNECTION = 'connection';
/**
 * The inverse marker: the Monitor tab's read whose account came from a LEGACY picker, i.e. from a
 * pod with the cutover OFF (or before discovery settled). A pod with it ON refuses such a read with
 * `MONITOR_CUTOVER_LEGACY_MISMATCH_CODE` rather than hand the allowlist account to campaign-service,
 * which reads only the project's own connection's account and would refuse it. Other callers of the
 * monitor reads (the Optimize tab) send no marker and are served exactly as before.
 */
export const MONITOR_ACCOUNT_SOURCE_LEGACY = 'legacy';

/** The error `code` (HTTP 409) of that refusal; retryable once the rollout settles. */
export const MONITOR_CUTOVER_MISMATCH_CODE = 'MONITOR_CUTOVER_MISMATCH';
/** The error `code` (HTTP 409) of the inverse refusal, by a pod with the cutover ON; also retryable. */
export const MONITOR_CUTOVER_LEGACY_MISMATCH_CODE = 'MONITOR_CUTOVER_LEGACY_MISMATCH';
export const MONITOR_CUTOVER_MISMATCH_MESSAGE = 'The monitor is switching data sources; refresh in a moment.';
/**
 * The error `code` (HTTP 403) of a monitor read refused because its ad account is shared by every
 * foundation (Google Ads, Meta, Reddit, X, and LinkedIn's legacy allowlist account). Account-scoped
 * reads on such an account return every foundation's campaigns, so only LF administrators (a ROOT
 * writer or a ROOT `global_marketing_ops` holder) can monitor it here. lfx-self-serve-ops#54.
 */
export const MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE = 'MONITOR_SHARED_ACCOUNT_RESTRICTED';

/** The user-facing message of that refusal: the account is shared by every foundation, so only LF administrators can monitor it. */
export const MONITOR_SHARED_ACCOUNT_RESTRICTED_MESSAGE =
  'This ad account is shared by every foundation, so its campaigns and spend can only be monitored by LF administrators.';

/**
 * The Monitor tab's detail line when the Google Ads monitor is refused for the caller's project role
 * (#4837) and the 403 carries no reason of its own. The campaign-service arm answers only the project's
 * `campaign_manager` holders.
 */
export const MONITOR_GOOGLE_ROLE_REFUSAL_FALLBACK_MESSAGE = 'Your account needs the campaign manager role on this project to see its Google Ads campaigns.';

/**
 * The note under a Monitor panel's KPI strip when the account delivered in the window but lists no campaign (#7189).
 * An account-wide read (campaign-service#788) lists only the enabled campaigns while its totals cover every campaign
 * that ran in the window, so an account whose campaigns all ended has real totals and no rows.
 */
export const MONITOR_NO_ENABLED_CAMPAIGNS_NOTE = 'No campaigns are enabled right now. Totals include campaigns that ran in this window.';

/** The BFF's own Google Ads account read is missing a credential or account setting (#4526). */
export const GOOGLE_ADS_NOT_CONFIGURED_MESSAGE = 'Google Ads is not configured on this server. Ask an LF administrator to check its credentials.';

/** Leads a failed read of the BFF's own Google Ads account, before the Google Ads error code when there is one (#4526). */
export const GOOGLE_ADS_READ_FAILED_MESSAGE = 'Google Ads did not return the account data.';

/**
 * The error `code` (HTTP 403) of a create refused because it carries Google audience segments and the
 * caller does not hold `global_marketing_ops` on the project — the LF marketing team. Every
 * foundation's Google Ads connection points at one shared LF customer, so a foundation operator could
 * otherwise target another foundation's list. campaign-service enforces the same relation on the
 * same project (linuxfoundation/lfx-v2-campaign-service#501, #505).
 */
export const GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_CODE = 'GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED';
/** The user-facing message of that refusal. */
export const GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_MESSAGE =
  'Google audience segments can only be added by the LF marketing team, because every foundation shares one Google Ads account. Remove the audience segments and create again, or ask the LF marketing team to add them.';
/** The error `code` (HTTP 503) of a create refused because the caller's audience segment access could not be verified. */
export const GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to Google audience segments could not be verified, so nothing was created. Try again in a few minutes, or remove the audience segments and create again.';
/**
 * The error `code` (HTTP 403) of a conversion-action list read refused because the caller lacks
 * `global_marketing_ops` on the project: the relation campaign-service checks on the same project
 * before it answers (linuxfoundation/lfx-v2-campaign-service#486), since the shared Google Ads account
 * lists every foundation's conversion actions.
 */
export const GOOGLE_CONVERSION_ACTIONS_RESTRICTED_CODE = 'GOOGLE_CONVERSION_ACTIONS_RESTRICTED';
/** The user-facing message of that refusal. */
export const GOOGLE_CONVERSION_ACTIONS_RESTRICTED_MESSAGE =
  'The conversion action list can only be read by the LF marketing team, because every foundation shares one Google Ads account. Enter the conversion action ids instead.';
/** The error `code` (HTTP 503) of a conversion-action list read refused because the caller's access could not be verified. */
export const GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. */
export const GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to the conversion action list could not be verified. Try again in a few minutes, or enter the conversion action ids instead.';

/**
 * The error `code` (HTTP 403) of a user list read refused because the caller does not hold
 * `global_marketing_ops` on the project. The list names every foundation's audiences on the shared LF
 * Google Ads account, so campaign-service answers it on that relation of the path project
 * (linuxfoundation/lfx-v2-campaign-service#486, #508), as it does the audience segments a create sends.
 */
export const GOOGLE_USER_LISTS_RESTRICTED_CODE = 'GOOGLE_USER_LISTS_RESTRICTED';
/** The user-facing message of that refusal. */
export const GOOGLE_USER_LISTS_RESTRICTED_MESSAGE =
  "This Google Ads account's user lists can only be listed by the LF marketing team, because every foundation shares one Google Ads account.";
/** The 400 a create gets for `metaConfig.targeting` while Meta audience targeting is off on this deployment (#5905). */
export const META_AUDIENCE_TARGETING_OFF_MESSAGE =
  'Meta audience targeting is not available on this deployment. Reload the page, then create again without it.';

/**
 * The error `code` (HTTP 403) of a Meta custom-audience read, or a create naming custom audiences, refused
 * because the caller does not hold `global_marketing_ops` on the project: the Meta ad account is shared
 * by every foundation, so campaign-service answers both on that relation (linuxfoundation/lfx-v2-campaign-service#550).
 */
export const META_CUSTOM_AUDIENCES_RESTRICTED_CODE = 'META_CUSTOM_AUDIENCES_RESTRICTED';
export const META_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE =
  'Meta custom audiences can only be used by the LF marketing team, because every foundation shares one Meta ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE = 'META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE';
export const META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to Meta custom audiences could not be verified. Try again in a few minutes.';
/** The two together, as the create route's access check takes them. */
export const META_CUSTOM_AUDIENCES_ACCESS_ERRORS = {
  restricted: { code: META_CUSTOM_AUDIENCES_RESTRICTED_CODE, message: META_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE },
  unavailable: { code: META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE, message: META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE },
} as const;
/** The 400 a create gets for `metaConfig.leadFormId` while Meta lead forms are off on this deployment (#5940). */
export const META_LEAD_FORMS_OFF_MESSAGE = 'Meta lead forms are not available on this deployment. Reload the page, then create again without one.';
/** The 400 a create gets for Meta interests while interest targeting is off on this deployment (#5904 row 4). */
export const META_INTEREST_TARGETING_OFF_MESSAGE =
  'Meta interest targeting is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for Meta behaviors or job titles while behavior targeting is off on this deployment. */
export const META_BEHAVIOR_TARGETING_OFF_MESSAGE =
  'Meta behavior and job title targeting is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for Meta languages while language targeting is off on this deployment. */
export const META_LOCALE_TARGETING_OFF_MESSAGE = 'Meta language targeting is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for Meta regions or cities while region targeting is off on this deployment. */
export const META_REGION_TARGETING_OFF_MESSAGE =
  'Meta region and city targeting is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for Meta device targeting while it is off on this deployment. */
export const META_DEVICE_TARGETING_OFF_MESSAGE = 'Meta device targeting is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for Meta operating-system targeting while it is off on this deployment. */
export const META_OS_TARGETING_OFF_MESSAGE =
  'Meta operating system targeting is not available on this deployment. Reload the page, then create again without it.';
/**
 * The 400 a create gets for a Meta `format` other than single while carousel ads are off on this deployment. It names no
 * format, as campaign-service's own refusal, so it never advertises one the deployment cannot build.
 */
export const META_CAROUSEL_OFF_MESSAGE = 'This Meta ad format is not available on this deployment. Reload the page, then create again with single-image ads.';
/** The 400 a create gets for a carousel card's own link while this deployment cannot send one (#8100). */
export const META_CAROUSEL_LINKS_OFF_MESSAGE =
  'A link of its own for a Meta carousel card is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for a Meta variant's `videoAssetId` while video ads are off on this deployment (#6332). */
export const META_VIDEO_OFF_MESSAGE = 'Meta video ads are not available on this deployment. Reload the page, then create again with image ads.';
/** The 400 a create gets for a video ad's own thumbnail while this deployment cannot send one (#8099). */
export const META_VIDEO_THUMBNAIL_OFF_MESSAGE =
  'A chosen thumbnail for a Meta video ad is not available on this deployment. Reload the page, then create again without it.';
/** Why a picked thumbnail cannot be sent where video ads take none (#8099), on a single ad or a carousel card (#8101). */
export const META_THUMBNAILS_OFF_PROBLEM = 'Thumbnails for video ads are not available right now. Let Meta choose.';
/** The 400 a create gets for a Meta ad schedule while scheduling is off on this deployment. */
export const META_AD_SCHEDULE_OFF_MESSAGE = 'Meta ad scheduling is not available on this deployment. Reload the page, then create again without it.';
/** The 400 a create gets for a Meta frequency cap while it is off on this deployment. */
export const META_FREQUENCY_CAP_OFF_MESSAGE = 'The Meta frequency cap is not available on this deployment. Reload the page, then create again without it.';
/** A targeting search refused with a 404: the search is off on this deployment. */
export const META_TARGETING_SEARCH_UNAVAILABLE_MESSAGE = 'Meta targeting search is not available on this deployment.';
/** A targeting search that failed for any other reason. */
export const META_TARGETING_SEARCH_FAILED_MESSAGE = "Meta search didn't answer. Search again.";
/** What the targeting search popup says while it waits, when the typed text cannot be searched, and when nothing matched. */
export const META_TARGETING_SEARCH_PENDING_MESSAGE = 'Searching…';
export const META_TARGETING_SEARCH_TOO_SHORT_MESSAGE = `Type at least ${META_TARGETING_QUERY_MIN_LENGTH} characters, on one line.`;
export const META_TARGETING_SEARCH_NO_MATCH_MESSAGE = 'Nothing matches. Try another word.';
/** The 503 a Meta targeting search gets when Meta or campaign-service cannot answer it (a throttle is not retried upstream). */
export const META_TARGETING_SEARCH_BUSY_MESSAGE = "Meta targeting search isn't available right now. Wait a few seconds, then search again.";
/**
 * The error `code` (HTTP 403) of a Meta lead form read, or a create naming a form, refused because the caller
 * does not hold `global_marketing_ops` on the project: a project without its own Meta connection uses the
 * shared LF Page, which holds every foundation's forms, so campaign-service answers both on that relation.
 */
export const META_LEAD_FORMS_RESTRICTED_CODE = 'META_LEAD_FORMS_RESTRICTED';
export const META_LEAD_FORMS_RESTRICTED_MESSAGE =
  'Meta lead forms can only be used by the LF marketing team, because every foundation shares one Facebook Page.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const META_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE = 'META_LEAD_FORMS_ACCESS_UNAVAILABLE';
export const META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to Meta lead forms could not be verified. Try again in a few minutes.';
/** The error `code` (HTTP 503) of a user list read refused because the caller's access could not be verified. */
export const GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was read. */
export const GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to the Google Ads user lists could not be verified. Try again in a few minutes, or enter user list resource names instead.';

/**
 * The error `code` (HTTP 403) of a Google Ads Audience read refused because the caller does not hold
 * `global_marketing_ops` on the project. The read names every foundation's Audiences on the shared LF
 * Google Ads account, so campaign-service answers it on that relation of the path project
 * (linuxfoundation/lfx-v2-campaign-service#486, #504), as it does the Demand Gen audience a create sends (#501).
 */
export const GOOGLE_AUDIENCES_RESTRICTED_CODE = 'GOOGLE_AUDIENCES_RESTRICTED';
/** The user-facing message of that refusal. */
export const GOOGLE_AUDIENCES_RESTRICTED_MESSAGE =
  "This Google Ads account's Audiences can only be listed by the LF marketing team, because every foundation shares one Google Ads account.";
/** The error `code` (HTTP 503) of an Audience read refused because the caller's access could not be verified. */
export const GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was read. */
export const GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to the Google Ads Audiences could not be verified. Try again in a few minutes.';

/**
 * The error `code` (HTTP 403) of a Google create refused because it names a Demand Gen audience
 * (`demandGenAudience`, or an ad group's `audience`) and the caller does not hold `global_marketing_ops`
 * on the project. campaign-service refuses the same create on the same relation
 * (`GoogleAdsMarketingOpsInputs`, linuxfoundation/lfx-v2-campaign-service#501).
 */
export const GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_CODE = 'GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_MESSAGE =
  'Only the LF marketing team can target a Google Ads Audience on Demand Gen, because every foundation shares one Google Ads account. Remove the audience and create again.';
/** The error `code` (HTTP 503) of that create refused because the caller's access could not be verified. */
export const GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to Demand Gen audiences could not be verified, so nothing was created. Try again in a few minutes, or remove the audience.';

/**
 * The error `code` (HTTP 403) of a Google create refused because it names an account-owned Display audience
 * (#5262): a user list, custom audience, custom affinity segment or combined audience (#7603) targeted by the
 * single ad group or a named one, or a user list the campaign excludes, while the caller does not hold `global_marketing_ops` on the
 * project. campaign-service refuses the same create on the same relation (`GoogleAdsMarketingOpsInputs`,
 * linuxfoundation/lfx-v2-campaign-service#505). User interests are Google's own categories and are not gated.
 */
export const GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_CODE = 'GOOGLE_DISPLAY_AUDIENCES_RESTRICTED';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_MESSAGE =
  'Only the LF marketing team can target or exclude user lists, custom audiences or custom affinity segments on Display, because every foundation shares one Google Ads account. Remove them and create again.';
/** The error `code` (HTTP 503) of that create refused because the caller's access could not be verified. */
export const GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to Display audiences could not be verified, so nothing was created. Try again in a few minutes, or remove the audiences.';

/**
 * The error `code` (HTTP 403) of a Google create refused because it names a Performance Max audience
 * signal (`performanceMaxAudienceSignal`) and the caller does not hold `global_marketing_ops` on the
 * project. campaign-service refuses the same create on the same relation (`GoogleAdsMarketingOpsInputs`,
 * linuxfoundation/lfx-v2-campaign-service#501).
 */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_CODE = 'GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_MESSAGE =
  'Only the LF marketing team can add a Google Ads Audience as a Performance Max audience signal, because every foundation shares one Google Ads account. Remove the audience signal and create again.';
/** The error `code` (HTTP 503) of that create refused because the caller's access could not be verified. */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. Nothing was created. */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to Performance Max audience signals could not be verified, so nothing was created. Try again in a few minutes, or remove the audience signal.';

/** HubSpot's brand orange, for the Monitor tab's email button (HubSpot is not a `CampaignPlatform`). */
export const HUBSPOT_BRAND_COLOR = '#FF7A59';

/**
 * Each Monitor tab platform button's SELECTED colours. The background is the brand colour; the
 * foreground is whichever of white and gray-950 clears WCAG AA (4.5:1) for 12px text on it. White
 * fails on Google (3.6:1), Reddit (3.4:1), Meta (4.2:1), Microsoft (2.8:1) and HubSpot (2.6:1), so
 * those take gray-950 (5.7, 5.9, 4.8, 7.3, 7.8:1); LinkedIn (4.9:1) and X (21:1) keep white. The
 * spec recomputes every ratio, so a brand-colour change that breaks AA fails there.
 */
export const MONITOR_PLATFORM_BUTTON_COLORS: Readonly<Record<MonitorTabPlatform, MonitorPlatformButtonColors>> = {
  google: { background: PLATFORM_BRAND_COLORS['google-ads'], foreground: lfxColors.gray[950], textClass: 'text-gray-950' },
  linkedin: { background: PLATFORM_BRAND_COLORS['linkedin-ads'], foreground: lfxColors.white, textClass: 'text-white' },
  reddit: { background: PLATFORM_BRAND_COLORS['reddit-ads'], foreground: lfxColors.gray[950], textClass: 'text-gray-950' },
  meta: { background: PLATFORM_BRAND_COLORS['meta-ads'], foreground: lfxColors.gray[950], textClass: 'text-gray-950' },
  microsoft: { background: PLATFORM_BRAND_COLORS['microsoft-ads'], foreground: lfxColors.gray[950], textClass: 'text-gray-950' },
  twitter: { background: PLATFORM_BRAND_COLORS['twitter-ads'], foreground: lfxColors.white, textClass: 'text-white' },
  hubspot: { background: HUBSPOT_BRAND_COLOR, foreground: lfxColors.gray[950], textClass: 'text-gray-950' },
};

/**
 * Zero-padded `YYYY-MM-DD` shape for a campaign flight date.
 *
 * Shape only — it says nothing about whether the day named actually exists, so a caller that is
 * about to act on the result must still round-trip the parsed date (see
 * `CampaignController.isReversedFlightWindow`, which this pattern exists for).
 */
export const ISO_CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Country code to Google Ads geo target constant id.
 *
 * A curated list, NOT every assigned alpha-2 code: campaign-service ports the same 30 entries in
 * `internal/platform/googleads/geo.go` (`geoTargetConstants`) and refuses anything absent from it —
 * "geo target %q is not a supported country code". A well-formed but unlisted code such as `PT` or
 * `ZA` therefore fails the create upstream, which is why callers gate on this map rather than on
 * `META_GEO_CODE_PATTERN` alone.
 *
 * Shared so the create adapter and the legacy proxy resolve against one list. Keep it in step with
 * `geo.go` — a code present here and absent there becomes an over-refusal at dispatch.
 */
export const GOOGLE_ADS_GEO_TARGET_MAP: Record<string, string> = {
  US: '2840',
  CA: '2124',
  GB: '2826',
  DE: '2276',
  FR: '2250',
  JP: '2392',
  AU: '2036',
  IN: '2356',
  BR: '2076',
  CN: '2156',
  KR: '2410',
  NL: '2528',
  SE: '2752',
  CH: '2756',
  IL: '2376',
  SG: '2702',
  IE: '2372',
  ES: '2724',
  IT: '2380',
  AT: '2040',
  FI: '2246',
  NO: '2578',
  DK: '2208',
  BE: '2056',
  PL: '2616',
  CZ: '2203',
  NZ: '2554',
  TW: '2158',
  HK: '2344',
  MX: '2484',
};

/**
 * The region each {@link GOOGLE_ADS_GEO_TARGET_MAP} country belongs to, for the brief's venue-region rule (#6734,
 * Google Ads reviewer B4): a brief suggests only countries in the venue's own region, because a Japan event's budget
 * spent in the US or UK reaches few likely buyers. India is a region of its own, so an India event is not padded with
 * East Asia and an East Asia event is not padded with India. Keep it in step with the map above: a country missing
 * here is kept only for an event held there.
 */
export const GOOGLE_GEO_REGION: Readonly<Record<string, string>> = {
  US: 'north-america',
  CA: 'north-america',
  MX: 'north-america',
  BR: 'south-america',
  GB: 'europe',
  DE: 'europe',
  FR: 'europe',
  NL: 'europe',
  SE: 'europe',
  CH: 'europe',
  IE: 'europe',
  ES: 'europe',
  IT: 'europe',
  AT: 'europe',
  FI: 'europe',
  NO: 'europe',
  DK: 'europe',
  BE: 'europe',
  PL: 'europe',
  CZ: 'europe',
  IL: 'middle-east',
  IN: 'south-asia',
  JP: 'east-asia-pacific',
  KR: 'east-asia-pacific',
  CN: 'east-asia-pacific',
  TW: 'east-asia-pacific',
  HK: 'east-asia-pacific',
  SG: 'east-asia-pacific',
  AU: 'east-asia-pacific',
  NZ: 'east-asia-pacific',
};

/**
 * Countries a brief never suggests unless the event is held there (#6734, B4): clicks in India cost so much less that
 * they take the whole budget, and China is served by its own sites. An operator can still add either by hand.
 */
export const GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST: readonly string[] = ['IN', 'CN'];

/**
 * The region of each country a LinkedIn, Meta or Reddit brief may suggest, for the venue-region rule on those platforms
 * (#6861, Google Ads reviewer B4). {@link GOOGLE_GEO_REGION} plus the countries those platforms target that Google's
 * curated list leaves out, so a Portugal or Malaysia venue is held to its region too. A country missing here is kept
 * only for an event held there.
 */
export const BRIEF_GEO_REGION: Readonly<Record<string, string>> = {
  ...GOOGLE_GEO_REGION,
  PT: 'europe',
  GR: 'europe',
  HU: 'europe',
  RO: 'europe',
  BG: 'europe',
  HR: 'europe',
  SI: 'europe',
  SK: 'europe',
  LT: 'europe',
  LV: 'europe',
  EE: 'europe',
  LU: 'europe',
  IS: 'europe',
  MT: 'europe',
  CY: 'europe',
  RS: 'europe',
  UA: 'europe',
  MY: 'east-asia-pacific',
  TH: 'east-asia-pacific',
  ID: 'east-asia-pacific',
  PH: 'east-asia-pacific',
  VN: 'east-asia-pacific',
  AR: 'south-america',
  CL: 'south-america',
  CO: 'south-america',
  PE: 'south-america',
  UY: 'south-america',
  CR: 'north-america',
  PA: 'north-america',
  AE: 'middle-east',
  SA: 'middle-east',
  QA: 'middle-east',
  TR: 'middle-east',
  JO: 'middle-east',
  ZA: 'africa',
  NG: 'africa',
  KE: 'africa',
  EG: 'africa',
  MA: 'africa',
  GH: 'africa',
  PK: 'south-asia',
  BD: 'south-asia',
  LK: 'south-asia',
};

/**
 * Country names a model writes that are not {@link COUNTRIES} labels, mapped to their ISO code (#6861): LinkedIn's own
 * spellings ("Hong Kong", "USA", `LINKEDIN_GEO_RESOLVE_MAP`) and other common short forms. Keys are lower case.
 */
export const BRIEF_GEO_NAME_ALIASES: Readonly<Record<string, string>> = {
  usa: 'US',
  'united states of america': 'US',
  us: 'US',
  uk: 'GB',
  'great britain': 'GB',
  britain: 'GB',
  england: 'GB',
  'hong kong': 'HK',
  korea: 'KR',
  'republic of korea': 'KR',
  czechia: 'CZ',
  'czech republic': 'CZ',
  holland: 'NL',
  'the netherlands': 'NL',
  vietnam: 'VN',
  turkiye: 'TR',
  uae: 'AE',
};

/**
 * Segment types a brief never recommends (#6734, Google Ads reviewer B8): Google retired similar audiences
 * (lookalikes) in 2023, so a segment naming one cannot be built. The words may be joined by spaces, an ASCII
 * hyphen or a Unicode hyphen or dash ("Look alike", "Look‑alike", "Similar-audiences"), or not at all.
 */
export const GOOGLE_BRIEF_RETIRED_SEGMENT_PATTERN = /\bsimilar[\s\-\u2010-\u2015]*audiences?\b|\blook[\s\-\u2010-\u2015]*alikes?\b/iu;

/**
 * A clause of a brief's assets note that speaks of sitelinks or callouts (#7084, F8). The model writes the note before
 * the sitelinks are drafted from the page's links, so it cannot know whether any exist: a save-the-date page drafts none.
 * The Implement tab shows both lists as they are, so the note leaves them out. "Callout" is matched with no space, so the
 * verb "call out" is not.
 */
export const GOOGLE_BRIEF_ASSETS_NOTE_EXTENSION_PATTERN = /\bsite[\s-]*links?\b|\bcall-?outs?\b/iu;

/**
 * Upstream's bound on the TARGETED Google Ads geo list (`geo.go`'s `maxGeoTargets`, 500 since
 * campaign-service v1.0.32).
 *
 * The list holds country codes AND raw geo target constant ids together — the Implementation tab
 * puts the countries picked from {@link GOOGLE_ADS_GEO_TARGET_MAP} and the postal-code ids typed
 * beside them into the one `geoTargets` array, because that is the one list upstream's
 * `resolveGeoList` reads both spellings from. So the bound is the combined count, and it is
 * upstream's own number rather than the 30 it used to be: that 30 dated from when every entry had
 * to be a key of the 30-entry country map, and a list longer than it could only repeat a country.
 * Once postal ids ride in the same list, keeping 30 would refuse creates upstream accepts. The same
 * reason moved it from 60 to 500 (campaign-service #515): a live Demand Gen campaign targets 63
 * locations (the US states and the Canadian provinces), and a US campaign by metro area needs about
 * 210, so 60 refused creates Google accepts.
 *
 * Checked BEFORE de-duplication upstream, so the guard that mirrors it counts the submitted
 * entries, not the surviving ones.
 *
 * {@link GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS} is the same number for the exclusion list, which
 * upstream counts separately.
 */
export const GOOGLE_ADS_MAX_GEO_TARGETS = 500;

/**
 * Upstream's own bound on ONE Google Ads geo target list (`geo.go`'s `maxGeoTargets`, 500 since
 * campaign-service v1.0.32).
 *
 * PER LIST, not per campaign: `validateGeoPlan` calls `resolveGeoList` once for the targeted list
 * and once for the excluded one, each with its own counter, so 500 targeted alongside 500 excluded
 * is accepted and must not be refused here.
 *
 * Checked BEFORE de-duplication upstream — a list that is only over the cap because it repeats an
 * entry is still refused — so the guard that mirrors it counts the submitted entries, not the
 * surviving ones.
 */
export const GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS = 500;

/**
 * Who a Google campaign's targeted locations reach (`googleAdsConfig.geoTargetType`, I8 part 2, #6557;
 * linuxfoundation/lfx-v2-campaign-service#700, in the first release after v1.0.46). `presence` is people in or
 * regularly in the locations; `presence-or-interest` also reaches people searching for or interested
 * in them. campaign-service accepts exactly these two spellings, on every Google channel, and refuses
 * any other value before anything is created. Omitted means `presence`, Google's narrower choice and
 * the only one this path sent before the option existed.
 */
export const GOOGLE_ADS_GEO_TARGET_TYPES = ['presence', 'presence-or-interest'] as const;

/** The default {@link GOOGLE_ADS_GEO_TARGET_TYPES} value: what campaign-service applies when the field is omitted. */
export const GOOGLE_ADS_DEFAULT_GEO_TARGET_TYPE = 'presence';

/** What the Implementation tab calls each {@link GOOGLE_ADS_GEO_TARGET_TYPES} value. */
export const GOOGLE_ADS_GEO_TARGET_TYPE_LABELS = {
  presence: 'Presence',
  'presence-or-interest': 'Presence or interest',
} as const;

/**
 * A Google Ads geo target entry that is a raw geo target constant id rather than a country code.
 *
 * The exact geo twin of {@link GOOGLE_ADS_LANGUAGE_ID_PATTERN}, and `resolveGeoEntry` splits its two
 * accepted forms the same way that function's language sibling does: "an ISO alpha-2 code is two
 * letters and a constant id is all digits, so no input is ambiguous". A numeric id is how a caller
 * addresses a CITY, region, metro or postal code — none of which the curated country map can
 * express — so it must NOT be tested against {@link GOOGLE_ADS_GEO_TARGET_MAP}; refusing an id
 * absent from that table would be an over-refusal of something upstream accepts.
 *
 * Digits-only rather than a bounded run, matching Go's `numericID`: a 21-digit entry is CLASSIFIED
 * as an id here and then refused as non-canonical by {@link isCanonicalGoogleAdsResourceId}, which
 * is the message upstream gives it. A bounded pattern would misclassify it as a country code and
 * refuse it for the wrong reason.
 */
export const GOOGLE_ADS_GEO_TARGET_ID_PATTERN = /^[0-9]+$/;

/**
 * The fewest digits a Google Ads POSTAL-CODE geo target constant id has.
 *
 * Postal-code criteria in Google's geo-targets table carry seven-digit ids (`9031945`); countries
 * carry four (`2840`) and regions five. A shorter numeric entry in the postal-code box is therefore
 * far more likely to be a ZIP or postcode typed as itself than the id it should have been looked up
 * as. That entry is still well-formed and upstream still accepts it — it names SOME criterion, or
 * nothing — so this drives a non-blocking warning only, never a refusal.
 */
export const GOOGLE_ADS_POSTAL_GEO_ID_MIN_DIGITS = 7;

/**
 * campaign-service's bounds on a geo target search (`suggest-google-ads-geo-targets`,
 * linuxfoundation/lfx-v2-campaign-service#411): the query is 1-100 characters with at least one
 * non-space, the optional country is ISO alpha-2, at most 10 location types of 1-40 characters each
 * (each with a letter or digit), and `limit` is 1-50 — upstream defaults an omitted one to 20.
 * Mirrored by the BFF so a malformed search is refused by name rather than as an opaque upstream 400.
 */
export const GOOGLE_ADS_GEO_SEARCH_BOUNDS = {
  maxQueryLength: 100,
  maxTargetTypes: 10,
  maxTargetTypeLength: 40,
  maxLimit: 50,
} as const;

/** The country code shape a geo target search accepts — `^[A-Za-z]{2}$` upstream. */
export const GOOGLE_ADS_GEO_SEARCH_COUNTRY_PATTERN = /^[A-Za-z]{2}$/;

/**
 * A suggestion id the BFF will pass on: upstream's own pattern for the field, `^[1-9][0-9]{0,18}$`.
 * A row that fails it cannot be sent as a `geoTargets` entry, so it is dropped rather than offered.
 */
export const GOOGLE_ADS_GEO_SUGGESTION_ID_PATTERN = /^[1-9][0-9]{0,18}$/;

/** How many suggestions the Implement tab's location picker asks for. */
export const GOOGLE_ADS_GEO_SEARCH_PICKER_LIMIT = 20;

/** How long the location picker waits after the last keystroke before it searches, in milliseconds. */
export const GOOGLE_ADS_GEO_SEARCH_DEBOUNCE_MS = 400;

/**
 * A plain decimal number as typed into the radius sub-form: optional sign, digits, optional
 * fraction (`-33.8688`, `25`, `.5`, `-33.`).
 *
 * Checked BEFORE `Number()`, which also accepts `0x1A`, `0b11` and `1e2` — finite, in range, and
 * shown back on the chip as a value the operator never typed. The wire takes decimal degrees, and
 * so does the form.
 */
export const GOOGLE_ADS_DECIMAL_NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/**
 * Upstream's bound on the proximity list (`geo.go`'s `maxProximityTargets`).
 *
 * Checked against the SUBMITTED count, before any collapsing of exact repeats, for the reason the
 * geo cap is: "a caller handing over a list longer than this has lost track of what it is asking
 * for, and silently shrinking it into the cap would hide that rather than report it".
 *
 * An exact repeat is COLLAPSED upstream, not refused — unlike a repeated ad schedule, which carries
 * a bid modifier two entries could disagree on. A proximity target carries no such field, so two
 * entries rendering to the same wire tuple say the same thing and nothing is lost by keeping one.
 * Callers must therefore not refuse a repeat either; it is not an error upstream would report.
 */
export const GOOGLE_ADS_MAX_PROXIMITY_TARGETS = 20;

/**
 * The only two `ProximityInfo.radiusUnits` values Google accepts (`geo.go`'s `radiusUnitMiles` /
 * `radiusUnitKilometers`).
 *
 * There is deliberately NO default upstream, and callers must not invent one: "a radius of 50 means
 * two very different campaigns depending on the unit, and guessing one would silently buy ~2.5x the
 * intended area (or 0.4x)". The unit is compared after trimming and upper-casing, so `" miles "` and
 * `"Miles"` are the same unit.
 */
export const GOOGLE_ADS_RADIUS_UNITS = ['MILES', 'KILOMETERS'] as const;

/**
 * Google's documented radius ceiling for each unit (`geo.go`'s `maxRadiusMiles` /
 * `maxRadiusKilometers`), keyed by the unit it applies to.
 *
 * The two are NOT a converted pair — 800 km is about 497 miles, not 500 — so each unit is checked
 * against its own ceiling rather than against a single distance. A radius exactly equal to the
 * ceiling is ACCEPTED: upstream refuses only `radius > max`.
 */
export const GOOGLE_ADS_MAX_RADIUS = { MILES: 500, KILOMETERS: 800 } as const;

/**
 * The Google channels whose campaign criteria accept proximity (radius) targeting.
 *
 * Every channel EXCEPT Demand Gen. {@link GOOGLE_CHANNELS_WITH_LANGUAGES} named the same four until
 * campaign-service v1.0.31 opened languages on Demand Gen (#459) and left this fence where it was,
 * which is why the two are separate constants: this one is `validateGeoPlan`'s own, the language
 * fence is `validateCriteriaPlan`'s. Demand Gen attaches location criteria at the AD GROUP level, where this
 * client has not verified that a proximity criterion is accepted, so upstream refuses it on that
 * channel before any mutate rather than creating a paid campaign to find out.
 *
 * EXCLUDED geo targets are deliberately NOT gated this way — `validateGeoPlan` applies no channel
 * fence to them at all, so they go to every channel including Demand Gen. Gating the two together
 * would refuse exclusions upstream accepts.
 *
 * Video is listed because upstream accepts it there, not because this client can reach it — the
 * Google Ads API has no mutate that creates a Video campaign.
 */
export const GOOGLE_CHANNELS_WITH_PROXIMITY = ['search', 'performance-max', 'video', 'display'] as const;

/**
 * ISO 639-1 language code to Google Ads language constant id.
 *
 * The SIBLING of {@link GOOGLE_ADS_GEO_TARGET_MAP} and curated for the same reason: campaign-service
 * holds the same table in `internal/platform/googleads/campaign_criteria.go` (`languageConstants`)
 * and refuses anything absent from it — "language %q is neither a supported ISO 639-1 code (e.g. EN,
 * DE, JA) nor a numeric language constant id from Google's language-constants table". These ids are
 * Google's and are NOT derivable from the ISO code by any rule, so a wrong transcription targets the
 * WRONG LANGUAGE while looking perfectly valid.
 *
 * Keep it in step with `campaign_criteria.go` — a code present here and absent there becomes an
 * over-refusal at dispatch, which is the one failure this mirroring exists to prevent.
 *
 * A language the operator needs that is absent from both tables is still reachable upstream as a raw
 * numeric constant id, exactly as a city is on the geo side; this map is what the UI offers, not the
 * limit of what the dispatcher accepts.
 */
export const GOOGLE_ADS_LANGUAGE_MAP: Record<string, string> = {
  EN: '1000',
  DE: '1001',
  FR: '1002',
  ES: '1003',
  IT: '1004',
  JA: '1005',
  DA: '1009',
  NL: '1010',
  FI: '1011',
  KO: '1012',
  NO: '1013',
  PT: '1014',
  SV: '1015',
  AR: '1019',
  BG: '1020',
  CS: '1021',
  EL: '1022',
  HI: '1023',
  HU: '1024',
  ID: '1025',
  IS: '1026',
  HE: '1027',
  LV: '1028',
  LT: '1029',
  PL: '1030',
  RU: '1031',
  RO: '1032',
  SK: '1033',
  SL: '1034',
  SR: '1035',
  UK: '1036',
  TR: '1037',
  CA: '1038',
  HR: '1039',
  VI: '1040',
  UR: '1041',
  TL: '1042',
  ET: '1043',
  TH: '1044',
};

/**
 * English names for the codes in {@link GOOGLE_ADS_LANGUAGE_MAP}, for the picker's labels.
 *
 * A separate map rather than a `{ code, label }` object so {@link GOOGLE_ADS_LANGUAGE_MAP} keeps the
 * exact shape its geo sibling has and stays a line-for-line mirror of `languageConstants` — the
 * property that makes drift against campaign-service visible in a diff. That same `Record<string,
 * string>` shape means the type system cannot tie the two maps' keys together, so
 * `campaign.constants.spec.ts` does: a code added to one map and not the other fails there rather
 * than leaving the picker silently short of a language upstream accepts.
 */
export const GOOGLE_ADS_LANGUAGE_LABELS = {
  EN: 'English',
  DE: 'German',
  FR: 'French',
  ES: 'Spanish',
  IT: 'Italian',
  JA: 'Japanese',
  DA: 'Danish',
  NL: 'Dutch',
  FI: 'Finnish',
  KO: 'Korean',
  NO: 'Norwegian',
  PT: 'Portuguese',
  SV: 'Swedish',
  AR: 'Arabic',
  BG: 'Bulgarian',
  CS: 'Czech',
  EL: 'Greek',
  HI: 'Hindi',
  HU: 'Hungarian',
  ID: 'Indonesian',
  IS: 'Icelandic',
  HE: 'Hebrew',
  LV: 'Latvian',
  LT: 'Lithuanian',
  PL: 'Polish',
  RU: 'Russian',
  RO: 'Romanian',
  SK: 'Slovak',
  SL: 'Slovenian',
  SR: 'Serbian',
  UK: 'Ukrainian',
  TR: 'Turkish',
  CA: 'Catalan',
  HR: 'Croatian',
  VI: 'Vietnamese',
  UR: 'Urdu',
  TL: 'Filipino',
  ET: 'Estonian',
  TH: 'Thai',
} as const satisfies Record<string, string>;

/**
 * Upstream's own bound on a Google Ads language list (`campaign_criteria.go`'s `maxLanguages`),
 * checked there BEFORE de-duplication — so a list that is only over the cap because it repeats a
 * code is still refused, exactly as {@link GOOGLE_ADS_MAX_GEO_TARGETS} is.
 */
export const GOOGLE_ADS_MAX_LANGUAGES = 40;

/**
 * The languages a Google campaign starts with (#6451): English, so an untouched campaign does not serve in every
 * language. The operator can remove it or add others; a restored draft keeps what it saved.
 */
export const GOOGLE_DEFAULT_LANGUAGES: readonly string[] = ['EN'];

/** The most countries a brief's Google recommendation seeds (#6451); the reviewer asked for the top 10–15. */
export const GOOGLE_MAX_SEEDED_GEO_TARGETS = 15;

/**
 * The audience approaches a brief's Google targeting can recommend (#6560): new people through audience segments
 * (`prospecting`), people already known through customer lists and remarketing (`target_lists`), or both. The prompt
 * asks for one of these, and anything else is dropped rather than shown.
 */
export const GOOGLE_BRIEF_AUDIENCE_APPROACHES = ['prospecting', 'target_lists', 'both'] as const;

/** How the Plan tab's Targeting block names each audience approach (#6560). */
export const GOOGLE_BRIEF_AUDIENCE_APPROACH_LABELS: Record<GoogleBriefAudienceApproach, string> = {
  prospecting: 'Prospecting: reach new people',
  target_lists: 'Target lists: people we already know',
  both: 'Both: target lists and prospecting',
};

/**
 * The bounds a brief's Google targeting is held to (#6560). The prompt asks for 3–6 segments and a rationale and assets
 * note of up to 200 characters each; the parser keeps at most these, so a long answer cannot flood the review step.
 */
export const GOOGLE_BRIEF_TARGETING_LIMITS = {
  maxSegments: 6,
  segmentLength: 120,
  rationaleLength: 200,
  assetsNoteLength: 200,
} as const;

/**
 * A Google Ads language entry that is a raw language constant id rather than an ISO 639-1 code.
 *
 * `resolveLanguageList` tells its two accepted forms apart by SHAPE — "an ISO 639-1 code is letters,
 * a constant id is all digits, so no input is ambiguous" — and the two are judged differently from
 * there: a code must appear in {@link GOOGLE_ADS_LANGUAGE_MAP}, while a numeric id must NOT be tested
 * against it — upstream accepts an id for a language the curated table does not carry, so refusing
 * one would be an over-refusal. A numeric id must instead be the canonical spelling of a positive
 * int64 (`0` and `01000` are refused), which {@link isCanonicalGoogleAdsResourceId} tests.
 */
export const GOOGLE_ADS_LANGUAGE_ID_PATTERN = /^[0-9]+$/;

/**
 * The Google channels that accept a language list.
 *
 * Every channel. `validateCriteriaPlan` (campaign-service v1.0.31) refuses no language on any of
 * them. On Demand Gen the list does not become a campaign criterion: the campaign refuses one, so
 * campaign-service attaches the languages to the AD GROUP instead (#459,
 * `createDemandGenAdGroupTargeting`). The request field is the same `languages` either way.
 *
 * Video is listed because upstream accepts it there, not because this client can reach it — the
 * Google Ads API has no mutate that creates a Video campaign, so the create is refused earlier.
 *
 * Kept as a list although it names every channel, so the control, the payload and the BFF still
 * gate on one place if upstream fences a channel again.
 */
export const GOOGLE_CHANNELS_WITH_LANGUAGES = ['search', 'demand-gen', 'performance-max', 'video', 'display'] as const;

/**
 * The Google channels whose campaign-level criteria accept an ad schedule.
 *
 * Every channel (campaign-service v1.0.31). Demand Gen takes ad schedules as campaign criteria since
 * #474, but only WITHOUT a bid modifier: see {@link GOOGLE_CHANNELS_WITHOUT_SCHEDULE_BID_MODIFIERS}.
 * Performance Max keeps them because Google documents them as a PMax campaign criterion.
 *
 * It is a separate constant rather than a reuse of the language list for the reason the proximity
 * fence is separate: the two happen to name the same channels today, and upstream is free to move
 * either without the other. A reader who finds one list doing two jobs cannot tell which rule a
 * future edit is meant to change.
 *
 * Video is listed because upstream accepts it there, not because this client can reach it — the
 * Google Ads API has no mutate that creates a Video campaign, so the create is refused earlier.
 */
export const GOOGLE_CHANNELS_WITH_AD_SCHEDULES = ['search', 'demand-gen', 'performance-max', 'video', 'display'] as const;

/**
 * The channels that take an ad schedule only WITHOUT a bid modifier: Demand Gen. `validateCriteriaPlan`
 * (campaign-service v1.0.31) refuses any schedule carrying a `bidModifier` there, under every bidding
 * strategy, because the validateOnly probe that opened Demand Gen schedules (#474) sent none.
 */
export const GOOGLE_CHANNELS_WITHOUT_SCHEDULE_BID_MODIFIERS = ['demand-gen'] as const;

/**
 * Upstream's own bound on a Google Ads ad-schedule list (`campaign_criteria.go`'s `maxAdSchedules`).
 *
 * 42 is 6x7 — Google's own per-day limit across all seven days — so it is the UPSTREAM ceiling
 * rather than a tighter local opinion, and nothing Google would accept is refused by it. Checked
 * against the SUBMITTED count, before any exact repeat is collapsed, on the same rule as every other
 * cap here: a list over the cap only because it repeats an interval is still refused.
 */
export const GOOGLE_ADS_MAX_AD_SCHEDULES = 42;

/**
 * Google's own limit on intervals for ONE day of the week
 * (`campaign_criteria.go`'s `maxAdSchedulesPerDay`).
 *
 * {@link GOOGLE_ADS_MAX_AD_SCHEDULES} cannot express this: 42 is satisfied by a list that puts seven
 * intervals on Monday and none on Sunday, which Google refuses — and refuses only at the criteria
 * mutate, after the budget and campaign are already committed. The limit is Google's, so enforcing
 * it early refuses nothing Google would have accepted; it only moves the refusal to where it is free.
 *
 * Counted over ACCEPTED intervals, so a collapsed exact repeat does not count twice.
 */
export const GOOGLE_ADS_MAX_AD_SCHEDULES_PER_DAY = 6;

/**
 * The `DayOfWeek` enum Google accepts on an `AdScheduleInfo` (`campaign_criteria.go`'s
 * `adScheduleDays`).
 *
 * Compared after trimming and upper-casing, so `" monday "` is MONDAY. Weekend days are ordinary
 * members — there is no working-week narrowing here.
 */
export const GOOGLE_ADS_SCHEDULE_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;

/**
 * The only four minute values Google's `MinuteOfHour` enum admits
 * (`campaign_criteria.go`'s `adScheduleMinutes`).
 *
 * Google models minutes as an ENUM, not an integer, so a schedule starting at :10 is not a near miss
 * to be rounded — it is unrepresentable, and saying so by name is clearer than the upstream
 * enum-parse error a caller would otherwise get after the campaign exists.
 */
export const GOOGLE_ADS_SCHEDULE_MINUTES = [0, 15, 30, 45] as const;

/** What the Implementation tab's ad-schedule editor calls each {@link GOOGLE_ADS_SCHEDULE_DAYS} value. */
export const GOOGLE_ADS_SCHEDULE_DAY_LABELS = {
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
  SUNDAY: 'Sunday',
} as const;

/**
 * Every quarter-hour of the day as minutes since midnight, 00:00 through 24:00, for the ad-schedule
 * editor's time pickers. Every entry's minute is a {@link GOOGLE_ADS_SCHEDULE_MINUTES} value, so a
 * pick never writes a minute Google refuses. Not every entry is a valid time at both ends, though:
 * 24:00 is only an end (the only way to end a window at midnight), and 00:00 through 00:45 are only
 * starts, since an end hour of 0 is refused. The editor offers starts up to 23:45 and ends from
 * 01:00. A pick can still make an empty or inverted window, which `googleAdScheduleRefusal` reports.
 */
export const GOOGLE_ADS_SCHEDULE_TIME_OPTIONS = Array.from({ length: 24 * 4 + 1 }, (_, i) => ({
  value: i * 15,
  label: `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`,
}));

/**
 * Google's documented bid-adjustment range for an ad schedule or device criterion
 * (`campaign_criteria.go`'s `minBidModifier` / `maxBidModifier`): a multiplier of 0.1 through 10.0,
 * which is -90%..+900% (Google's "About bid adjustments",
 * https://support.google.com/google-ads/answer/2732132).
 *
 * On a DEVICE, 0 is NOT below the minimum — it is the -100% "do not serve on this device" exclusion,
 * and it sits outside the range above rather than at its bottom end: upstream accepts it on its own,
 * before the range is ever tested, and a device guard that simply tested `value < 0.1` would refuse
 * the exclusion. On an AD SCHEDULE it is below the minimum: Google's `CampaignCriterion` contract
 * reserves 0 for device exclusions and takes only 0.1 through 10.0 on a schedule, so
 * `googleAdScheduleRefusal` refuses it even though campaign-service's shared `validateBidModifier`
 * would forward it (#5088 review). A window is switched off by leaving it out of the schedule.
 */
export const GOOGLE_ADS_MIN_BID_MODIFIER = 0.1;
export const GOOGLE_ADS_MAX_BID_MODIFIER = 10.0;

/**
 * The Google channels whose campaign-level criteria accept a device bid modifier.
 *
 * Every Google channel: Search, Video, Display, and Demand Gen and Performance Max, which
 * `validateCriteriaPlan` (campaign-service v1.0.33) takes only as an exclusion — see
 * {@link GOOGLE_CHANNELS_WITH_DEVICE_EXCLUSIONS_ONLY}. Performance Max joined with linuxfoundation/lfx-v2-campaign-service#500: upstream
 * sends its exclusion as a bid modifier of 0 on the device row Google creates on every Performance
 * Max campaign. Kept as a list rather than dropped, so a channel added to
 * {@link GOOGLE_CAMPAIGN_CHANNELS} starts outside it until someone confirms upstream takes devices there.
 *
 * Kept separate from {@link GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS} because upstream fences the
 * two in separate branches, for separate reasons, and they already differ on Demand Gen, which takes
 * device exclusions and refuses demographic exclusions.
 *
 * NOT a rule about automated bidding, which is a different rule with a different shape:
 * `validateBiddingPlan` refuses a NON-ZERO device modifier under every strategy but Manual CPC, on
 * every channel, and `googleDeviceBidModifierRefusal` judges that with the effective strategy.
 * Widening this fence to every automated channel would refuse the device EXCLUSIONS (the 0 opt-out)
 * that Google honours. So on Display and Video, which offer no Manual CPC here, this list carries
 * exclusions only, as it does on Demand Gen for the channel reason above.
 *
 * Video is listed because upstream accepts it there, not because this client can reach it — the
 * Google Ads API has no mutate that creates a Video campaign, so the create is refused earlier.
 */
export const GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS = ['search', 'demand-gen', 'performance-max', 'video', 'display'] as const;

/**
 * The channels that take a device only as an EXCLUSION (a bid modifier of 0): Demand Gen and
 * Performance Max. `validateCriteriaPlan` (campaign-service v1.0.33) refuses any other modifier on
 * both, under every bidding strategy, for two different reasons: the validateOnly probe that opened
 * Demand Gen devices (linuxfoundation/lfx-v2-campaign-service#474) sent only 0, and on Performance Max Google itself refuses an adjustment
 * (OPERATION_NOT_PERMITTED_FOR_CAMPAIGN_TYPE, linuxfoundation/lfx-v2-campaign-service#500).
 */
export const GOOGLE_CHANNELS_WITH_DEVICE_EXCLUSIONS_ONLY = ['demand-gen', 'performance-max'] as const;

/**
 * The Google channels whose campaign-level criteria accept a demographic exclusion.
 *
 * {@link GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS} without Demand Gen, and a separate constant
 * because upstream fences the two in separate branches, for separate reasons. `validateCriteriaPlan`
 * refuses demographic exclusions on Demand Gen, where Google refuses them on the audience-grouped ad
 * group. Performance Max excludes demographics through asset-group signals, which this client does
 * not create, so a campaign-level exclusion is refused rather than silently absent from a paid campaign.
 */
export const GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS = ['search', 'video', 'display'] as const;

/**
 * The `Device` enum this client accepts on a bid modifier on every channel but Demand Gen and
 * Performance Max (`campaign_criteria.go`'s `deviceTypes`).
 *
 * Compared after trimming and upper-casing, so `" mobile "` is MOBILE.
 *
 * Two of Google's values are deliberately absent. `OTHER` is a reporting bucket rather than
 * something a campaign bids on. `CONNECTED_TV` is a NAMED GAP on these channels: Google accepts TV
 * screens on Display and Video campaigns, so there the omission is campaign-service's limitation
 * rather than Google's, and upstream states it as one. Demand Gen and Performance Max take it: see
 * {@link GOOGLE_ADS_DEMAND_GEN_DEVICES} and {@link GOOGLE_ADS_PERFORMANCE_MAX_DEVICES}.
 *
 * Its length is also upstream's cap on the list (`validateDeviceBidModifiers` caps at the size of
 * the channel's vocabulary): a longer list must repeat a device.
 */
export const GOOGLE_ADS_DEVICES = ['MOBILE', 'DESKTOP', 'TABLET'] as const;

/**
 * Demand Gen's device vocabulary (`campaign_criteria.go`'s `demandGenDeviceTypes`): {@link
 * GOOGLE_ADS_DEVICES} plus `CONNECTED_TV`, which a validateOnly probe accepted as a Demand Gen
 * exclusion (#474). Every entry on Demand Gen is an exclusion — see
 * {@link GOOGLE_CHANNELS_WITH_DEVICE_EXCLUSIONS_ONLY}. Also the order the device control lists rows
 * and keeps entries in, since it is the widest vocabulary.
 */
export const GOOGLE_ADS_DEMAND_GEN_DEVICES = ['MOBILE', 'DESKTOP', 'TABLET', 'CONNECTED_TV'] as const;

/**
 * Performance Max's device vocabulary (`campaign_criteria.go`'s `performanceMaxDeviceCriterionIDs`,
 * linuxfoundation/lfx-v2-campaign-service#500): the same four devices as {@link GOOGLE_ADS_DEMAND_GEN_DEVICES}, each the row Google creates
 * on every Performance Max campaign. Its own list, as upstream keeps its own map, because the two
 * channels reached the same four by different probes. Every entry is an exclusion
 * ({@link GOOGLE_CHANNELS_WITH_DEVICE_EXCLUSIONS_ONLY}), and excluding all four is refused, since the
 * campaign could then serve nowhere.
 */
export const GOOGLE_ADS_PERFORMANCE_MAX_DEVICES = ['MOBILE', 'DESKTOP', 'TABLET', 'CONNECTED_TV'] as const;

/** What the Implementation tab's device control calls each {@link GOOGLE_ADS_DEMAND_GEN_DEVICES} value, in Google's own words. */
export const GOOGLE_ADS_DEVICE_LABELS = {
  MOBILE: 'Mobile phones',
  DESKTOP: 'Computers',
  TABLET: 'Tablets',
  CONNECTED_TV: 'TV screens',
} as const;

/**
 * What the Implementation tab's device mode picker calls each choice, in the order it offers them.
 * Adjust bid is offered only while the effective bidding strategy is Manual CPC: campaign-service
 * refuses a non-zero device bid modifier under any other (`validateBiddingPlan`).
 */
export const GOOGLE_DEVICE_BID_MODE_LABELS = {
  default: 'Default bid',
  adjust: 'Adjust bid',
  exclude: 'Exclude',
} as const satisfies Record<GoogleDeviceBidMode, string>;

/**
 * Upstream's bound on EACH demographic exclusion list
 * (`campaign_criteria.go`'s `maxDemographicExclusions`).
 *
 * Both vocabularies are closed enums far smaller than this, so the cap refuses nothing a sane caller
 * writes; it exists so a malformed one cannot push an unbounded payload into the mutate. Applied to
 * each list on its own, not to the two added together.
 */
export const GOOGLE_ADS_MAX_DEMOGRAPHIC_EXCLUSIONS = 20;

/**
 * The Google channels that take responsive search ads, their display paths, campaign-level negative
 * keywords and the Search partners opt-in: Search alone. campaign-service refuses `adGroups`,
 * `path1`/`path2`, `negativeKeywords` and `searchPartners` on every other channel
 * (`preflightCampaignKind`) rather than dropping them.
 */
export const GOOGLE_CHANNELS_WITH_SEARCH_ADS = ['search'] as const;

/** Google's limit of enabled responsive search ads in one ad group (campaign-service's `maxAdsPerAdGroup`). */
export const GOOGLE_ADS_MAX_SEARCH_ADS_PER_AD_GROUP = 3;

/**
 * Most headlines and descriptions one responsive search ad takes (`ad_copy.go`'s `maxHeadlines` and
 * `maxDescriptions`). Upstream drops the rows past these with a note; the shared judge
 * (`googleAdditionalSearchAdsRefusal`) deliberately refuses them instead, stricter than upstream, so
 * no line the operator wrote is silently left out. The Implement tab stops offering Add at the cap.
 */
export const GOOGLE_ADS_MAX_SEARCH_HEADLINES = 15;
export const GOOGLE_ADS_MAX_SEARCH_DESCRIPTIONS = 4;

/**
 * The positions a responsive search ad line can be pinned to (G11, lfx-v2-campaign-service#872), as
 * `AdTextAsset.pinnedField` takes them (`ad_pins.go`). Google's other served-field values are
 * output-only and refused on a create, so they are not offered.
 */
export const GOOGLE_RSA_HEADLINE_PIN_FIELDS = ['HEADLINE_1', 'HEADLINE_2', 'HEADLINE_3'] as const;
export const GOOGLE_RSA_DESCRIPTION_PIN_FIELDS = ['DESCRIPTION_1', 'DESCRIPTION_2'] as const;

/** What the pin picker calls each position. */
export const GOOGLE_RSA_PIN_FIELD_LABELS = {
  HEADLINE_1: 'Position 1',
  HEADLINE_2: 'Position 2',
  HEADLINE_3: 'Position 3',
  DESCRIPTION_1: 'Position 1',
  DESCRIPTION_2: 'Position 2',
} as const;

/**
 * The countdown-to-the-event headline (G12, lfx-v2-campaign-service#916; `ad_countdown.go`). The marker
 * is where the countdown goes in the headline text; campaign-service replaces it with Google's
 * `{COUNTDOWN(yyyy-MM-dd 00:00:00,N)}` ad customizer.
 */
export const GOOGLE_COUNTDOWN_MARKER = '{COUNTDOWN}';
/** The headline when the operator writes none: "Starts in 3 days". */
export const GOOGLE_COUNTDOWN_DEFAULT_TEXT = 'Starts in {COUNTDOWN}';
/**
 * What the countdown counts toward the 30-character headline limit. Google's help page: "The countdown
 * customizer code could generate a string that's 8 characters long."
 */
export const GOOGLE_COUNTDOWN_RENDERED_WIDTH = 8;
/** How many days before the event the countdown starts showing, Google's default. */
export const GOOGLE_COUNTDOWN_DEFAULT_DAYS_BEFORE = 5;

/**
 * Most display width each responsive search ad display path takes (`ad_copy.go`'s
 * `maxSearchAdPathWeight`), counted as Google counts it: CJK and full-width characters count double
 * (see `googleAdsTextWeight`).
 */
export const GOOGLE_ADS_MAX_SEARCH_AD_PATH_WIDTH = 15;

/**
 * The characters a display path may not hold besides whitespace and control characters
 * (`pmax_creative.go`'s `displayPathPunctuation`): each would break the visible URL Google renders.
 */
export const GOOGLE_ADS_SEARCH_AD_PATH_REFUSED_CHARACTERS = '/?#&=';

/**
 * The theme label of the one ad group a Search campaign with several responsive search ads is sent
 * as. campaign-service requires a name on every `adGroups` entry; on a campaign sent with its convention
 * name the group is named by it alone ("Main", lfx-v2-campaign-service#767), otherwise it is appended to the
 * composed ad group name ("LFX | Ad Group | <project> | <event> | <suffix> | Main"); a campaign with one ad is
 * sent without `adGroups` and keeps the name it has always had.
 */
export const GOOGLE_SEARCH_AD_GROUP_NAME = 'Main';

/**
 * The theme labels of a Search campaign whose keywords are split by theme (#6872): keywords that name
 * the event, and the topic keywords. Appended to the composed ad group name, as `Main` is, and distinct
 * from each other, as campaign-service requires.
 */
export const GOOGLE_SEARCH_EVENT_AD_GROUP_NAME = 'Event';
export const GOOGLE_SEARCH_TOPICS_AD_GROUP_NAME = 'Topics';

/**
 * Words that place or date an event edition rather than name the event (#6872), dropped from the end of
 * each part of the event's name before its keywords are matched: "KubeCon + CloudNativeCon Europe" is
 * named by "kubecon" and "cloudnativecon", "Open Source Summit North America" by "open source summit".
 */
export const GOOGLE_SEARCH_EVENT_NAME_PLACE_WORDS: ReadonlySet<string> = new Set([
  'africa',
  'america',
  'apac',
  'asia',
  'australia',
  'china',
  'east',
  'emea',
  'eu',
  'europe',
  'hong',
  'india',
  'japan',
  'kong',
  'korea',
  'latam',
  'latin',
  'middle',
  'na',
  'north',
  'pacific',
  'singapore',
  'south',
  'virtual',
]);

/**
 * The age ranges accepted on a campaign-level exclusion, mapped to Google's `AgeRangeType` enum
 * (`campaign_criteria.go`'s `ageRangeTypes`).
 *
 * BOTH SPELLINGS are keys — the friendly `18-24` a human writes into a brief and Google's own
 * `AGE_RANGE_18_24` — because upstream accepts both, and `18-24` failing while `AGE_RANGE_18_24`
 * succeeds is a trap with no upside. Looked up after trimming and upper-casing; every key here is
 * already upper-case, so the friendly spellings survive that unchanged.
 *
 * `UNDETERMINED` is the bucket Google puts users it could not classify into. Excluding it is a real
 * choice a campaign makes, so it is a member rather than a non-value.
 *
 * READ FOR MEMBERSHIP, NOT FOR RESOLUTION: the BFF tests a key with `Object.hasOwn` and then
 * dispatches the caller's OWN spelling, upper-cased — `18-24` goes on the wire as `18-24`, not as
 * `AGE_RANGE_18_24`. The values are here so the enum each friendly spelling denotes is written down
 * beside it; nothing reads them, and {@link GOOGLE_ADS_AGE_RANGES} derives from the KEYS alone.
 * Resolving through them instead would be a behaviour change, not a tidy-up:
 * upstream accepts both spellings, so the wire is correct either way, and the spec pins the
 * pass-through.
 */
export const GOOGLE_ADS_AGE_RANGE_MAP = {
  '18-24': 'AGE_RANGE_18_24',
  AGE_RANGE_18_24: 'AGE_RANGE_18_24',
  '25-34': 'AGE_RANGE_25_34',
  AGE_RANGE_25_34: 'AGE_RANGE_25_34',
  '35-44': 'AGE_RANGE_35_44',
  AGE_RANGE_35_44: 'AGE_RANGE_35_44',
  '45-54': 'AGE_RANGE_45_54',
  AGE_RANGE_45_54: 'AGE_RANGE_45_54',
  '55-64': 'AGE_RANGE_55_64',
  AGE_RANGE_55_64: 'AGE_RANGE_55_64',
  '65+': 'AGE_RANGE_65_UP',
  AGE_RANGE_65_UP: 'AGE_RANGE_65_UP',
  UNDETERMINED: 'AGE_RANGE_UNDETERMINED',
  AGE_RANGE_UNDETERMINED: 'AGE_RANGE_UNDETERMINED',
} as const;

/**
 * The friendly age-range spellings, for a message that offers a caller the shorter vocabulary rather
 * than reciting both halves of {@link GOOGLE_ADS_AGE_RANGE_MAP}. Derived from the map so a range
 * added there cannot be missed here.
 */
export const GOOGLE_ADS_AGE_RANGES = Object.keys(GOOGLE_ADS_AGE_RANGE_MAP).filter((range) => !range.startsWith('AGE_RANGE_'));

/**
 * The `Gender` enum accepted on a campaign-level exclusion (`campaign_criteria.go`'s `genderTypes`).
 *
 * `UNDETERMINED` is a member for the same reason it is one in {@link GOOGLE_ADS_AGE_RANGE_MAP}.
 */
export const GOOGLE_ADS_GENDERS = ['MALE', 'FEMALE', 'UNDETERMINED'] as const;

/**
 * What the Implementation tab's demographic exclusion checkboxes call each friendly
 * {@link GOOGLE_ADS_AGE_RANGES} spelling, in Google's own words. `UNDETERMINED` is Google's "Unknown".
 */
export const GOOGLE_ADS_AGE_RANGE_LABELS: Readonly<Record<string, string>> = {
  '18-24': '18 to 24',
  '25-34': '25 to 34',
  '35-44': '35 to 44',
  '45-54': '45 to 54',
  '55-64': '55 to 64',
  '65+': '65 or more',
  UNDETERMINED: 'Unknown',
};

/** What the Implementation tab's demographic exclusion checkboxes call each {@link GOOGLE_ADS_GENDERS} value. */
export const GOOGLE_ADS_GENDER_LABELS = {
  MALE: 'Male',
  FEMALE: 'Female',
  UNDETERMINED: 'Unknown',
} as const;

/**
 * Every spelling upstream accepts for a household income range, mapped to Google's
 * `IncomeRangeType` enum (`campaign_criteria.go`'s `incomeRangeTypes`). The enum names are
 * percentile buckets, not amounts, so there is no friendly spelling beside them; bare
 * `UNDETERMINED` is the one alias. Read for membership with `Object.hasOwn`, and for the resolved
 * enum when a targeted value is compared with an excluded one.
 */
export const GOOGLE_ADS_INCOME_RANGE_MAP = {
  INCOME_RANGE_0_50: 'INCOME_RANGE_0_50',
  INCOME_RANGE_50_60: 'INCOME_RANGE_50_60',
  INCOME_RANGE_60_70: 'INCOME_RANGE_60_70',
  INCOME_RANGE_70_80: 'INCOME_RANGE_70_80',
  INCOME_RANGE_80_90: 'INCOME_RANGE_80_90',
  INCOME_RANGE_90_UP: 'INCOME_RANGE_90_UP',
  UNDETERMINED: 'INCOME_RANGE_UNDETERMINED',
  INCOME_RANGE_UNDETERMINED: 'INCOME_RANGE_UNDETERMINED',
} as const;

/** The income ranges the Implementation tab offers and sends, in Google's enum order, with bare `UNDETERMINED` for Unknown. */
export const GOOGLE_ADS_INCOME_RANGES = [
  'INCOME_RANGE_0_50',
  'INCOME_RANGE_50_60',
  'INCOME_RANGE_60_70',
  'INCOME_RANGE_70_80',
  'INCOME_RANGE_80_90',
  'INCOME_RANGE_90_UP',
  'UNDETERMINED',
] as const;

/** What the Implementation tab calls each {@link GOOGLE_ADS_INCOME_RANGES} value: Google Ads' own household income labels. */
export const GOOGLE_ADS_INCOME_RANGE_LABELS = {
  INCOME_RANGE_90_UP: 'Top 10%',
  INCOME_RANGE_80_90: '11-20%',
  INCOME_RANGE_70_80: '21-30%',
  INCOME_RANGE_60_70: '31-40%',
  INCOME_RANGE_50_60: '41-50%',
  INCOME_RANGE_0_50: 'Lower 50%',
  UNDETERMINED: 'Unknown',
} as const;

/** Google's `ParentalStatusType` enum (`campaign_criteria.go`'s `parentalStatusTypes`), whose names are already what a caller writes. */
export const GOOGLE_ADS_PARENTAL_STATUSES = ['PARENT', 'NOT_A_PARENT', 'UNDETERMINED'] as const;

/** What the Implementation tab calls each {@link GOOGLE_ADS_PARENTAL_STATUSES} value. */
export const GOOGLE_ADS_PARENTAL_STATUS_LABELS = {
  PARENT: 'Parent',
  NOT_A_PARENT: 'Not a parent',
  UNDETERMINED: 'Unknown',
} as const;

/**
 * The Google channels that take income-range exclusions (linuxfoundation/lfx-v2-campaign-service#473).
 * Upstream attaches them to every ad group it creates, and `validateAdGroupDemographicExclusions`
 * refuses them on every other channel: Demand Gen and Video build ad groups it never probed, and
 * Performance Max has none.
 */
export const GOOGLE_CHANNELS_WITH_INCOME_EXCLUSIONS = ['search', 'display'] as const;

/**
 * The Google channels that take parental-status exclusions: Display alone. Google refuses a
 * parental-status criterion on a Search ad group (OPERATION_NOT_PERMITTED_FOR_CONTEXT), so
 * upstream refuses it there by name, and on the other channels for the reason above.
 */
export const GOOGLE_CHANNELS_WITH_PARENTAL_EXCLUSIONS = ['display'] as const;

/**
 * The Google channels that observe demographics (linuxfoundation/lfx-v2-campaign-service#497): Search
 * alone. Each observed dimension is reported and can take a bid adjustment on every Search ad group
 * without narrowing who sees the ad (`validateObservedDemographics`).
 */
export const GOOGLE_CHANNELS_WITH_OBSERVED_DEMOGRAPHICS = ['search'] as const;

/**
 * The Google channels that take positive demographic targeting on the ad group
 * (linuxfoundation/lfx-v2-campaign-service#499): Display alone (`validateDisplayDemographics`).
 */
export const GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_TARGETING = ['display'] as const;

/**
 * The Google channels that build demographics into a new Audience (linuxfoundation/lfx-v2-campaign-service#498,
 * #518): Demand Gen alone. A Demand Gen ad group is audience-grouped, so Google refuses demographic
 * criteria on it; upstream puts the demographics inside an Audience it creates before the budget and
 * attaches that Audience to the ad group (`validateDemandGenDemographics`).
 */
export const GOOGLE_CHANNELS_WITH_DEMAND_GEN_DEMOGRAPHICS = ['demand-gen'] as const;

/** The demographic dimensions a Search campaign can observe, in the order the tab lists them (`validateObservedDemographics`). */
export const GOOGLE_ADS_OBSERVED_DEMOGRAPHICS = ['AGE_RANGE', 'GENDER', 'INCOME_RANGE'] as const;

/** What the Implementation tab calls each {@link GOOGLE_ADS_OBSERVED_DEMOGRAPHICS} dimension. */
export const GOOGLE_ADS_OBSERVED_DEMOGRAPHIC_LABELS = {
  AGE_RANGE: 'Age',
  GENDER: 'Gender',
  INCOME_RANGE: 'Household income',
} as const;

/**
 * Upstream's bound on the observed demographic list (`maxObservedDemographicEntries`): three
 * distinct values exist, and the slack admits a list that repeats one, which upstream collapses.
 */
export const GOOGLE_ADS_MAX_OBSERVED_DEMOGRAPHIC_ENTRIES = 6;

/**
 * Upstream's own bound on a Google Ads callout list (`assets.go`'s `maxCallouts`).
 *
 * Unlike {@link GOOGLE_ADS_MAX_GEO_TARGETS}, this one is checked BEFORE any entry: `validateCallouts`
 * compares the raw slice length first, so a list that is only over the cap because it repeats a
 * phrase is refused on the cap, not on the duplicate.
 */
export const GOOGLE_ADS_MAX_CALLOUTS = 20;

/**
 * Upstream's per-callout character bound (`assets.go`'s `maxCalloutTextRunes`), counted in RUNES.
 *
 * Count it with the spread (`[...text].length`), never `.length`: `utf8.RuneCountInString` counts
 * code points, and `.length` counts UTF-16 units, so a 13-character emoji or astral-plane callout
 * would be refused here while upstream accepts it — the over-refusal these mirrors exist to avoid.
 *
 * Upstream counts runes rather than the double-width WEIGHT its responsive-search-ad copy uses, and
 * says so deliberately: Google applies CJK doubling to extension text too, so a 25-rune Japanese
 * callout is refused upstream. That is upstream's chosen under-refusal, and mirroring the rune
 * count keeps this app refusing exactly what it refuses and no more.
 */
export const GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES = 25;

/**
 * Whether a UTF-16 code unit is one Go's `unicode.IsSpace` matches: `\t`–`\r`, space, U+0085, U+00A0,
 * and the White_Space code points above U+00FF (all of category Z). A numeric test rather than a
 * regex per character, because the trims below can walk a whitespace-only string up to the body
 * limit. Every such code point is a single UTF-16 unit, so testing units is exact.
 */
export function isGoSpaceCode(code: number): boolean {
  if (code <= 0x00ff) return (code >= 0x09 && code <= 0x0d) || code === 0x20 || code === 0x85 || code === 0xa0;
  return code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000;
}

/**
 * Go's `strings.TrimSpace`, which upstream applies to each callout before judging it.
 *
 * Not `String.prototype.trim`: the two disagree on U+0085, which Go trims and JS keeps, and on
 * U+FEFF, which JS trims and Go keeps. A JS-trimmed callout could then pass the duplicate or rune
 * test here and fail it upstream.
 */
export function googleAdsTrimSpace(text: string): string {
  // An index walk, not a `[ws]+$` regex: that pattern backtracks quadratically over a long
  // interior whitespace run, and the text comes from an unvalidated body.
  let start = 0;
  let end = text.length;
  while (start < end && isGoSpaceCode(text.charCodeAt(start))) start++;
  while (end > start && isGoSpaceCode(text.charCodeAt(end - 1))) end--;
  return text.slice(start, end);
}

/**
 * `text` as Go's `encoding/json` decodes it: every unpaired UTF-16 surrogate replaced with U+FFFD.
 *
 * `JSON.stringify` escapes a lone surrogate as `\ud800`, and Go's decoder reads every such escape as
 * U+FFFD. So `\ud800` and `\ud801` are two strings here and one string upstream, and a duplicate check
 * run on the raw text would pass a list that `validateSitelinks` then refuses after dispatch (#3644).
 * A well-formed pair is kept as it is. An index walk rather than a lookbehind regex, for the reason
 * {@link googleAdsTrimSpace} gives; it returns `text` itself when there is nothing to replace.
 */
export function googleAdsWellFormed(text: string): string {
  let out = '';
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0xd800 || code > 0xdfff) continue;
    if (code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
        continue;
      }
    }
    out += `${text.slice(last, i)}\ufffd`;
    last = i + 1;
  }
  return last === 0 ? text : out + text.slice(last);
}

/**
 * An ad extension's text as upstream judges it: decoded as Go decodes it ({@link googleAdsWellFormed}),
 * then trimmed with Go's rules ({@link googleAdsTrimSpace}). This is the one normalisation the BFF applies
 * to sitelinks, callouts, structured snippets and the call, promotion and price extensions before their
 * duplicate checks and before it forwards them. Applying it once to all of them means no list can
 * disagree with upstream about which two entries are the same.
 */
export function googleAdsDecodedText(text: string): string {
  return googleAdsTrimSpace(googleAdsWellFormed(text));
}

/**
 * Whether a URL fails upstream's `validateServableURL` in a way `new URL()` does not catch, so the
 * refusal is named here instead of arriving as "platform campaign creation failed". Each rule was
 * found by running both parsers over the same generated corpus; `new URL()` repairs or accepts all
 * of these, Go's `url.Parse` / `url.ParseQuery` refuse them:
 *
 * - no `http(s)://` prefix (Go reads `https:example.com` and `https:\\example.com` as hostless;
 *   any other scheme fails the scheme check there anyway);
 * - a C0 control character or DEL before the fragment ("invalid control character in URL");
 * - in the authority (between `//` and the first `/`, `?` or `#`): nothing at all, any `@` (even an
 *   empty userinfo, which Go still refuses), any `%`, or any of `\\ { } \``;
 * - a `%` not followed by two hex digits, anywhere;
 * - a `;` in the query.
 *
 * The parsers also disagree the other way: `new URL()` refuses some hosts Go accepts (`<`, `>`, `]`,
 * U+0085, a no-break or line separator, a lone surrogate, a port over 65535, an out-of-range IPv4
 * address, an IPv6 zone id). No site can have those hosts and Google would refuse them anyway, so
 * refusing them here is kept as the safer direction.
 */
export function googleAdsUrlGoParseFlaw(url: string): boolean {
  const prefix = /^https?:\/\//i.exec(url);
  if (!prefix) return true;
  // Go cuts the fragment off at the first `#` before it checks for control characters.
  const withoutFragment = url.split('#')[0];
  for (let i = 0; i < withoutFragment.length; i++) {
    const code = withoutFragment.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  const rest = url.slice(prefix[0].length);
  const authority = rest.slice(0, rest.search(/[/?#]|$/));
  if (authority === '' || /[@%\\{}`]/.test(authority)) return true;

  const queryStart = withoutFragment.indexOf('?');
  const query = queryStart === -1 ? '' : withoutFragment.slice(queryStart + 1);
  return /%(?![0-9A-Fa-f]{2})/.test(url) || query.includes(';');
}

/** A host byte Go's `url.Parse` accepts below 0x80 (`shouldEscape(c, encodeHost)` is false): letters, digits, `-._~`, the sub-delims and `:[]<>"`. */
const GO_URL_HOST_BYTE = /[A-Za-z0-9\-._~!$&'()*+,;=:[\]<>"]/;
/** A userinfo byte Go's `validUserinfo` accepts below 0x80. `%` is judged separately as an escape. */
const GO_URL_USERINFO_BYTE = /[A-Za-z0-9\-._:~!$&'()*+,;=%@]/;

/**
 * Whether `url` is malformed for Go's `net/url` `url.Parse` — the parse campaign-service runs on an
 * image URL before it checks the scheme and host (`validateImageEntries`). Only `Parse` itself:
 * unlike {@link googleAdsUrlGoParseFlaw} it applies none of `validateServableURL`'s extra rules (a
 * `;` in the query, any `@` or `%` in the authority), which image URLs are not held to.
 *
 * For an absolute `scheme://` URL, as Go parses it:
 * - the fragment (after the first `#`) is cut off first; before it, a C0 control byte or DEL fails;
 * - in the path and the fragment, a `%` must start a two-hex-digit escape;
 * - the query is not judged at all by `Parse`;
 * - the authority runs to the first `/` or `?`. Userinfo (before its last `@`) may hold only
 *   `validUserinfo`'s bytes, with valid escapes; `validUserinfo` walks runes and takes only its ASCII
 *   set, so a raw non-ASCII character there fails too. The host may hold only the bytes in
 *   {@link GO_URL_HOST_BYTE} below 0x80, and a `%` there must escape a non-ASCII byte (high nibble 8
 *   or more) or be `%25`. Outside `[...]` the port starts at the host's FIRST `:` and is digits
 *   only, so a second `:` fails (Go 1.26+ `urlstrictcolons`), and a `[` anywhere but first fails.
 *   A bracketed host must close, only a port may follow it, and what it holds must parse as an IPv6
 *   address (`netip.ParseAddr`, never IPv4); from its first `%25` on, the zone identifier follows Go's
 *   `encodeZone` rules instead (an escape must decode to `%`, a space or a byte a host may hold raw)
 *   and must not be empty.
 *
 * Elsewhere, code units at or above 0x80 are allowed where Go allows any non-ASCII byte. A value with no
 * `scheme://` prefix is not judged here; the caller's scheme check refuses it.
 */
export function googleAdsUrlParseFlaw(url: string): boolean {
  const prefix = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.exec(url);
  if (!prefix) return false;
  const hashAt = url.indexOf('#');
  const beforeFragment = hashAt === -1 ? url : url.slice(0, hashAt);
  const fragment = hashAt === -1 ? '' : url.slice(hashAt + 1);
  for (let i = 0; i < beforeFragment.length; i++) {
    const code = beforeFragment.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  const queryAt = beforeFragment.indexOf('?');
  const beforeQuery = queryAt === -1 ? beforeFragment : beforeFragment.slice(0, queryAt);
  const rest = beforeQuery.slice(prefix[0].length);
  const slashAt = rest.indexOf('/');
  const authority = slashAt === -1 ? rest : rest.slice(0, slashAt);
  const path = slashAt === -1 ? '' : rest.slice(slashAt);
  if (badPercentEscape(path) || badPercentEscape(fragment)) return true;

  const atAt = authority.lastIndexOf('@');
  if (atAt !== -1) {
    const userinfo = authority.slice(0, atAt);
    for (const ch of userinfo) {
      if (!GO_URL_USERINFO_BYTE.test(ch)) return true;
    }
    if (badPercentEscape(userinfo)) return true;
  }
  return goHostFlaw(atAt === -1 ? authority : authority.slice(atAt + 1));
}

/** Whether `text` has a `%` not followed by two hex digits (Go's `unescape` fails on it). */
function badPercentEscape(text: string): boolean {
  return /%(?![0-9A-Fa-f]{2})/.test(text);
}

/** Go's `parseHost` plus `unescape` for one authority's host (and port): `encodeHost`, or `encodeZone` for an IPv6 zone. */
function goHostFlaw(host: string): boolean {
  if (host.lastIndexOf('[') > 0) return true;
  if (host.startsWith('[')) {
    const close = host.lastIndexOf(']');
    if (close === -1) return true;
    if (!/^(:[0-9]*)?$/.test(host.slice(close + 1))) return true;
    const inner = host.slice(1, close);
    const zoneAt = inner.indexOf('%25');
    const address = zoneAt === -1 ? inner : inner.slice(0, zoneAt);
    if (goUnescapeFlaw(address, 'host')) return true;
    if (zoneAt !== -1 && (goUnescapeFlaw(inner.slice(zoneAt), 'zone') || inner.length === zoneAt + 3)) return true;
    // `netip.ParseAddr` on the unescaped text: it must read as IPv6 (its first `.`, `:` or `%` is a `:`).
    // An escape left in the address part decodes to a non-ASCII byte, which no IPv6 address holds.
    return !/^[^.:%]*:/.test(address) || address.includes('%') || !goIpv6Address(address);
  }
  const colonAt = host.indexOf(':');
  if (colonAt !== -1 && !/^:[0-9]*$/.test(host.slice(colonAt))) return true;
  return goUnescapeFlaw(colonAt === -1 ? host : host.slice(0, colonAt), 'host');
}

/** Go's `netip` `parseIPv6` on an address whose zone is already split off: hex groups of at most four digits, at most one `::` standing for at least one group, an optional dotted IPv4 tail. */
function goIpv6Address(text: string): boolean {
  let rest = text;
  let ellipsis = -1;
  if (rest.startsWith('::')) {
    ellipsis = 0;
    rest = rest.slice(2);
    if (rest === '') return true;
  }
  let filled = 0;
  while (filled < 16) {
    const digits = /^[0-9A-Fa-f]*/.exec(rest)?.[0] ?? '';
    if (digits.length === 0 || digits.length > 4) return false;
    if (rest[digits.length] === '.') {
      if ((ellipsis < 0 && filled !== 12) || filled + 4 > 16) return false;
      if (!/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/.test(rest) || rest.split('.').some((octet) => Number(octet) > 255)) return false;
      rest = '';
      filled += 4;
      break;
    }
    filled += 2;
    rest = rest.slice(digits.length);
    if (rest === '') break;
    if (rest[0] !== ':' || rest.length === 1) return false;
    rest = rest.slice(1);
    if (rest[0] === ':') {
      if (ellipsis >= 0) return false;
      ellipsis = filled;
      rest = rest.slice(1);
      if (rest === '') break;
    }
  }
  if (rest !== '') return false;
  return filled < 16 ? ellipsis >= 0 : ellipsis < 0;
}

/**
 * Go's `unescape(s, encodeHost)` or `unescape(s, encodeZone)` failing. A raw byte below 0x80 must be one
 * a host may hold ({@link GO_URL_HOST_BYTE}; Go's `shouldEscape` treats the two modes alike there). A `%`
 * must start two hex digits; in a host it may escape only a non-ASCII byte (high nibble 8 or more) or be
 * `%25`, and in a zone only `%25`, a space, or a byte a host may hold raw.
 */
function goUnescapeFlaw(text: string, mode: 'host' | 'zone'): boolean {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '%') {
      const escape = text.slice(i, i + 3);
      if (!/^%[0-9A-Fa-f]{2}$/.test(escape)) return true;
      if (escape !== '%25') {
        const value = parseInt(escape.slice(1), 16);
        if (mode === 'host' && value < 0x80) return true;
        if (mode === 'zone' && value !== 0x20 && (value >= 0x80 || !GO_URL_HOST_BYTE.test(String.fromCharCode(value)))) return true;
      }
      i += 2;
      continue;
    }
    if (text.charCodeAt(i) < 0x80 && !GO_URL_HOST_BYTE.test(ch)) return true;
  }
  return false;
}

/**
 * Whether a destination URL is one upstream's `validateServableURL` will serve: absolute, http(s),
 * with a hostname, no embedded credentials, and none of the Go parser flaws
 * {@link googleAdsUrlGoParseFlaw} names.
 *
 * The accept set lived in three hand-written copies before this existed — the Implementation tab's
 * add guard, the controller's dispatch refusal, and the brief-restore path — and the third had
 * drifted to a scheme check alone, so a URL with embedded credentials or a `;` in its query was
 * seeded into the editor and then refused at create with no way to see why from the editor. One
 * definition is the only arrangement in which "the same accept set" stays a fact rather than a
 * comment, since the tiers cannot call each other's private methods.
 *
 * The argument must ALREADY be trimmed, with {@link googleAdsTrimSpace} rather than
 * `String.prototype.trim` — the two disagree on U+0085 and U+FEFF, and the trimmed value is the one
 * the caller goes on to store, so trimming here instead would judge a string no caller keeps.
 *
 * `describeDestinationUrl` (`campaign.controller.ts`) deliberately stays separate: it reports WHICH
 * refusal a URL hits, as a token the error messages name, and it judges brief destinations for all
 * five platforms rather than Google sitelinks. Its accept set is this one: `ok`/`ok-http`, with the
 * same flaw test layered on by `googleSitelinkUrlRefusal` at the sitelink site, and the two must
 * move together.
 */
export function isGoogleAdsServableUrl(trimmedUrl: string): boolean {
  if (trimmedUrl === '' || googleAdsUrlGoParseFlaw(trimmedUrl)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.hostname === '') return false;
  return parsed.username === '' && parsed.password === '';
}

/**
 * Caller-supplied text cut short for an error message, by code point so an emoji is never split
 * into a lone surrogate. The text comes from an unvalidated body, so the echo is bounded.
 */
export function googleAdsEchoed(text: string, max = 32): string {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

/**
 * Go's `strings.ToLower`, the key upstream's callout duplicate check uses.
 *
 * Go lower-cases rune by rune with no context. JS `toLowerCase` on a whole string applies the
 * final-sigma rule (`Σ` → `ς` at a word end) and expands `İ` to two code points, so it would call
 * `ΟΔΟΣ` and `οδοσ` different where upstream calls them the same. Mapping each code point alone,
 * with `İ` sent to `i` as Go does, removes both differences.
 */
export function googleAdsToLower(text: string): string {
  return [...text].map((ch) => (ch === '\u0130' ? 'i' : ch.toLowerCase())).join('');
}

/**
 * An untrusted extension string — a callout, a sitelink label, a sitelink description — trimmed and
 * bounded to `maxRunes`, or `''` when there is nothing usable in it.
 *
 * Shared rather than written twice because two places take extension text from outside this app and
 * must agree with the editor's own guard to the character: the brief generator shaping a model
 * response, and the brief restore reading a row campaign-service stored opaquely. A list either of
 * them seeds must be one the operator could have typed, or the editor opens holding entries it
 * would refuse them for adding.
 *
 * {@link googleAdsTrimSpace} rather than `String.prototype.trim`, and the spread rather than
 * `.slice`, for the reasons those two carry: JS and Go disagree about U+0085 and U+FEFF at the
 * edges, and `.slice` counts UTF-16 units where upstream counts runes, so it can both cut an astral
 * character's string shorter than needed and leave a lone surrogate behind.
 *
 * The trailing re-trim matters: cutting at a rune boundary can land immediately after a space, and a
 * trailing space is a difference upstream's duplicate check sees.
 */
export function googleAdsBoundExtensionText(value: unknown, maxRunes: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = googleAdsTrimSpace(value);
  const runes = [...trimmed];
  return runes.length > maxRunes ? googleAdsTrimSpace(runes.slice(0, maxRunes).join('')) : trimmed;
}

/**
 * Upstream's own bound on a Google Ads sitelink list (`assets.go`'s `maxSitelinks`), checked on the
 * raw slice before any entry is inspected — the same shape as {@link GOOGLE_ADS_MAX_CALLOUTS}.
 */
export const GOOGLE_ADS_MAX_SITELINKS = 20;

/**
 * How many sitelinks a brief drafts (#6736, Google Ads reviewer B7): six, the count Google wants for a good ad
 * strength. Below {@link GOOGLE_ADS_MAX_SITELINKS}, which stays the editor's and upstream's bound.
 */
export const GOOGLE_BRIEF_SITELINK_COUNT = 6;

/**
 * The fewest sitelinks an event's Search campaign should carry, per the paid-media reviewer's rules doc (#7084, G4):
 * "every Search campaign has sitelinks: at least 4". Fewer is a warning on the Implement tab, never a block.
 */
export const GOOGLE_COPY_MIN_SITELINKS = 4;

/**
 * How many callouts a brief drafts (#6736, C3): up to six. The callout prompt asks for more candidates than this,
 * so dropping the over-long ones still leaves five or six. Below {@link GOOGLE_ADS_MAX_CALLOUTS}, the editor's bound.
 */
export const GOOGLE_BRIEF_CALLOUT_COUNT = 6;

/**
 * How many structured snippets a brief drafts (#6737, Google Ads reviewer B9): up to three, one per header in
 * {@link GOOGLE_BRIEF_SNIPPET_HEADERS}. Below {@link GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS}, the editor's bound.
 */
export const GOOGLE_BRIEF_SNIPPET_COUNT = 3;

/**
 * The structured-snippet headers a brief may draft (#6737, B9), from Google's predefined English list.
 *
 * A membership list HERE, unlike the editor and upstream (see {@link GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES}), because
 * the generator writes English copy and only these three fit an event or a course: "Types" for session formats,
 * "Courses" for trainings and "Amenities" for what the venue or program provides. A header a model invents
 * ("Speakers", "Topics") is not one Google serves, so a drafted snippet under it is dropped rather than seeded.
 */
export const GOOGLE_BRIEF_SNIPPET_HEADERS: readonly string[] = ['Types', 'Courses', 'Amenities'];

/**
 * Event pages a brief never drafts a sitelink to (#6736, B7), matched on the URL path or fragment: sponsorship, calls
 * for papers, proposals or speakers, talk or speaker submission and volunteering. None of them serves an attendee
 * deciding to register, and Japan's only sitelink was "Become a Sponsor". Scholarship, financial-aid, fee-waiver and
 * travel-fund pages too (#7079): the paid-media reviewer's copy rules forbid that framing in every sitelink. Matched on the path rather than trusted to
 * the source key, so a page the extraction step files under the wrong key is still left out. `sponsor-hosted` is
 * exempt: that names an attendee page (sponsor-hosted co-located events), not a page selling sponsorship.
 */
export const GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH =
  /(?:^|[/_.#-])(?:sponsor(?:s|ing|ships?)?(?![-_]hosted)|cfp|call[-_]?for[-_]?(?:papers|proposals|speakers|talks)|submit[-_]?a[-_]?talk|(?:speaker|talk)[-_]?submissions?|volunteer(?:s|ing)?|scholarships?|financial[-_]?aid|fee[-_]?waivers?|travel[-_]?fund(?:s|ing)?)(?:$|[/_.-])/i;

/**
 * Attendee pages a brief fills sitelinks from when the extracted page keys give fewer than six (#6835, Google Ads
 * reviewer B7), in the order they are tried, each with the fixed label it is given. A path is matched below the event
 * page's own path, so `program/schedule` is `/kubecon-cloudnativecon-europe/program/schedule/` on a site that hosts
 * many events. The paths are the ones LF event sites use: on 8 Dec 2026 KubeCon EU linked `program/schedule-at-a-glance`,
 * `attend/convince-your-boss` and `attend/visa-request`, and KubeCon NA linked
 * `program/keynote-speakers`, `program/explore-the-tracks` and `attend/see-whos-attending`. Only a link the page
 * really carries is ever used, so an entry a site does not have simply fills nothing. Labels are well inside
 * {@link GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES}.
 */
export const GOOGLE_BRIEF_FILL_SITELINK_PAGES: readonly GoogleBriefFillSitelinkPage[] = [
  { path: /^program\/schedule(?:-at-a-glance)?$/i, text: 'View the Schedule' },
  { path: /^program\/keynote-speakers$/i, text: 'Keynote Speakers' },
  { path: /^program\/(?:explore-the-)?tracks$/i, text: 'Explore the Tracks' },
  { path: /^attend\/venue-travel$/i, text: 'Venue & Travel' },
  { path: /^attend\/faq$/i, text: 'Event FAQ' },
  { path: /^co-located-events(?:\/about-co-located-events)?$/i, text: 'Co-located Events' },
  { path: /^attend\/convince-your-boss$/i, text: 'Convince Your Boss' },
  { path: /^attend\/see-whos-attending$/i, text: 'Who Attends' },
  { path: /^attend\/visa-request$/i, text: 'Visa Letters' },
];

/**
 * Upstream's per-sitelink link-text bound (`assets.go`'s `maxSitelinkTextRunes`), in RUNES.
 *
 * Count it with the spread (`[...text].length`), never `.length` — see
 * {@link GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} for why a UTF-16 count over-refuses here.
 */
export const GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES = 25;

/**
 * Upstream's per-line bound on a sitelink description (`assets.go`'s
 * `maxSitelinkDescriptionRunes`), in RUNES, applied to each of the two lines separately rather than
 * to their total.
 */
export const GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES = 35;

/**
 * Upstream's byte bound on a final URL (`adgroup_ad.go`'s `maxFinalURLBytes`).
 *
 * BYTES, not runes and not UTF-16 units: upstream measures `len(finalURL)` on a Go string, which is
 * its UTF-8 byte length. Mirror it with `utf8ByteLength(url)` from `string.utils`.
 *
 * It is also measured on the TAGGED url — upstream appends `utm_source`, `utm_medium` and,
 * when absent, `utm_campaign` and `utm_content` before checking. A guard here therefore cannot be
 * exact without rebuilding that tagging, so this app checks the untagged URL only, which refuses
 * strictly less than upstream does. A URL within this bound untagged can still be refused upstream
 * once tagged; that is an under-refusal, and the safe direction.
 */
export const GOOGLE_ADS_MAX_FINAL_URL_BYTES = 2084;

/**
 * Upstream's own bound on a Google Ads structured-snippet list (`assets.go`'s
 * `maxStructuredSnippets`), checked on the raw slice before any entry is inspected — the same shape
 * as {@link GOOGLE_ADS_MAX_CALLOUTS}, at half the count.
 */
export const GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS = 10;

/**
 * Upstream's per-snippet header bound (`assets.go`'s `maxSnippetHeaderRunes`), in RUNES.
 *
 * Count it with the spread (`[...header].length`), never `.length` — see
 * {@link GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} for why a UTF-16 count over-refuses here.
 *
 * The LENGTH is all that is bounded. Google also requires the header to be one of its predefined
 * ones, but that list is PER LOCALE — "Brands" in English, "Marcas" in Spanish — so upstream
 * validates the header's shape and not its membership, and this mirror does the same. A hardcoded
 * English list would refuse every correct non-English header, and refusing a create Google would
 * have accepted is the more expensive error. Same reasoning as the numeric geo-target constant ids.
 */
export const GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES = 25;

/**
 * Upstream's per-value bound (`assets.go`'s `maxSnippetValueRunes`), in RUNES, applied to each value
 * separately rather than to their total.
 */
export const GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES = 25;

/**
 * How many values upstream requires on a snippet (`assets.go`'s `minSnippetValues`), counted AFTER
 * blanks are dropped and case-folded repeats are collapsed.
 *
 * The order matters and is upstream's own: "three values of which two are the same renders as two,
 * which is below what Google accepts". So a snippet listing `Go`, `go` and `Rust` is refused for
 * having two values, not for repeating one — and a guard that counted the raw list would report it
 * as acceptable and let the create fail upstream as the opaque "platform campaign creation failed".
 */
export const GOOGLE_ADS_MIN_SNIPPET_VALUES = 3;

/**
 * Upstream's ceiling on one snippet's values (`assets.go`'s `maxSnippetValues`), counted on the same
 * de-duplicated list as {@link GOOGLE_ADS_MIN_SNIPPET_VALUES} — so a list over the ceiling only
 * because it repeats a value is NOT refused.
 */
export const GOOGLE_ADS_MAX_SNIPPET_VALUES = 10;

/**
 * Upstream's own bound on a Google Ads call-extension list (`assets_extended.go`'s
 * `maxCallExtensions`), checked on the raw slice before any entry is inspected — the same shape as
 * {@link GOOGLE_ADS_MAX_CALLOUTS}.
 *
 * Upstream calls this "a bound on this request's payload, not an upstream limit", and so does this
 * mirror: Google's own per-campaign ceiling is higher. Refusing past it here refuses exactly what
 * campaign-service refuses, which is the only line this constant exists to hold.
 */
export const GOOGLE_ADS_MAX_CALL_EXTENSIONS = 20;

/**
 * Upstream's ceiling on the characters of a call extension's phone number
 * (`assets_extended.go`'s `maxPhoneNumberRunes`), in RUNES.
 *
 * A payload ceiling, not a format rule: Google validates the number against its country and
 * neither upstream nor this app tries to, so the only other checks are the loose character set and
 * the digit floor below.
 */
export const GOOGLE_ADS_MAX_PHONE_NUMBER_RUNES = 35;

/**
 * The fewest digits upstream accepts in a phone number (`assets_extended.go`'s `minPhoneDigits`).
 *
 * Four is below any real number anywhere, which is the point: it catches an empty or
 * punctuation-only "number" without taking a position on national formats.
 */
export const GOOGLE_ADS_MIN_PHONE_DIGITS = 4;

/**
 * Every character a call extension's phone number may contain (`assets_extended.go`'s
 * `phoneAllowedRE`). Letters are refused because Google rejects vanity numbers on call assets.
 */
export const GOOGLE_ADS_PHONE_NUMBER_PATTERN = /^[0-9+\-(). ]+$/;

/**
 * Upstream's own bound on a Google Ads promotion list (`assets_extended.go`'s
 * `maxPromotionExtensions`) — a payload bound, as {@link GOOGLE_ADS_MAX_CALL_EXTENSIONS} is.
 */
export const GOOGLE_ADS_MAX_PROMOTIONS = 20;

/**
 * Upstream's bound on what a promotion says is on sale (`maxPromotionTargetRunes`), in RUNES.
 * Count it with the spread — see {@link GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES}.
 */
export const GOOGLE_ADS_MAX_PROMOTION_TARGET_RUNES = 25;

/** Upstream's bound on a promotion's coupon code (`maxPromotionCodeRunes`), in RUNES. */
export const GOOGLE_ADS_MAX_PROMOTION_CODE_RUNES = 20;

/**
 * How a human percentage becomes Google's `PromotionAsset.percent_off` (`percentOffScale`), where
 * 1,000,000 means 100%: 25% is 250,000.
 *
 * Mirrored only so a percentage that ROUNDS to zero is refused here as it is upstream. The wire
 * carries the human percentage (`discountPercent: 25`); campaign-service does the scaling.
 */
export const GOOGLE_ADS_PERCENT_OFF_SCALE = 10_000;

/**
 * Upstream's own bound on a Google Ads price-extension list (`maxPriceExtensions`) — a payload
 * bound, at half the count of {@link GOOGLE_ADS_MAX_PROMOTIONS}.
 */
export const GOOGLE_ADS_MAX_PRICE_EXTENSIONS = 10;

/**
 * How many rows one price extension must carry (`minPriceOfferings`), and the most it may
 * (`maxPriceOfferings`). These two ARE Google's own: a price table of two rows or of nine is refused
 * by Google, not just by campaign-service.
 */
export const GOOGLE_ADS_MIN_PRICE_OFFERINGS = 3;
export const GOOGLE_ADS_MAX_PRICE_OFFERINGS = 8;

/** Upstream's bound on a price row's header (`maxPriceHeaderRunes`), in RUNES. */
export const GOOGLE_ADS_MAX_PRICE_HEADER_RUNES = 25;

/** Upstream's bound on a price row's description (`maxPriceDescRunes`), in RUNES. */
export const GOOGLE_ADS_MAX_PRICE_DESCRIPTION_RUNES = 25;

/**
 * The ceiling on any money amount a promotion or price row carries, in whole currency units —
 * upstream's `validateMoney` reuses the campaign budget's own `maxBudget` for it.
 */
export const GOOGLE_ADS_MAX_ASSET_AMOUNT = 1_000_000_000;

/**
 * The shape every Google enum name has (`assets_extended.go`'s `enumShapeRE`): upper-case ASCII,
 * digits and underscores, starting with a letter.
 *
 * A SHAPE test and never a membership test, for the reason {@link GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES}
 * gives for snippet headers: Google adds occasions, price types, qualifiers and units without
 * campaign-service's involvement, and a hardcoded list would refuse a create Google accepts. The
 * Implementation tab's selects offer the lists below; the BFF judges only this shape.
 */
export const GOOGLE_ADS_ENUM_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/** The ISO 4217 shape upstream's `currencyCodeRE` checks, after it upper-cases the code. */
export const GOOGLE_ADS_CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

/**
 * The language-tag shape upstream's `languageCodeRE` checks — loose on purpose, so `en`, `pt-BR`
 * and `zh-Hant` all pass.
 */
export const GOOGLE_ADS_ASSET_LANGUAGE_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/**
 * The `YYYY-MM-DD` shape upstream's `campaignDateRE` checks on a promotion's serving and redemption
 * dates, before it parses them as calendar dates. ASCII digits only, as Go's `\d` is.
 */
export const GOOGLE_ADS_ASSET_DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * Google's `PriceExtensionType` names, for the Implementation tab's type select. The BFF does not
 * test membership — see {@link GOOGLE_ADS_ENUM_NAME_PATTERN}.
 */
export const GOOGLE_ADS_PRICE_TYPES = [
  'BRANDS',
  'EVENTS',
  'LOCATIONS',
  'NEIGHBORHOODS',
  'PRODUCT_CATEGORIES',
  'PRODUCT_TIERS',
  'SERVICES',
  'SERVICE_CATEGORIES',
  'SERVICE_TIERS',
] as const;

/** Google's `PriceExtensionPriceQualifier` names, optional on a price extension. */
export const GOOGLE_ADS_PRICE_QUALIFIERS = ['FROM', 'UP_TO', 'AVERAGE'] as const;

/** Google's `PriceExtensionPriceUnit` names, optional on each price row. */
export const GOOGLE_ADS_PRICE_UNITS = ['PER_HOUR', 'PER_DAY', 'PER_WEEK', 'PER_MONTH', 'PER_YEAR', 'PER_NIGHT'] as const;

/**
 * Micros per whole currency unit, the denomination google-ads bills budgets in.
 *
 * Shared rather than inlined at the guard because the guard's whole purpose is to compute the
 * SAME integer campaign-service computes and refuse exactly what it refuses. campaign-service
 * scales the budget by this factor, rounds, and rejects a campaign whose rounded budget is zero
 * micros ("campaign budget must be > 0"). A guard that compared the raw float against zero
 * instead would pass a positive-but-sub-micro budget straight into that refusal, where the
 * orchestrator reports it as the opaque "platform campaign creation failed".
 */
export const GOOGLE_ADS_MICROS_PER_UNIT = 1_000_000;

/**
 * LinkedIn's per-campaign budget floors, in USD.
 *
 * Mirrored from `internal/platform/linkedin/config.go` (`minDailyBudgetUSD` / `minLifetimeBudgetUSD`),
 * which the client enforces before any POST. Which floor applies flips with the budget-type toggle,
 * and nothing in the Implementation tab says the floor exists or that it moves tenfold — hence the
 * named refusal that reads these.
 */
export const LINKEDIN_MIN_DAILY_BUDGET_USD = 10;
export const LINKEDIN_MIN_LIFETIME_BUDGET_USD = 100;

/**
 * How far campaign-service moves a LinkedIn start that has already begun into the future (`startTimeBuffer` in
 * lfx-v2-campaign-service `internal/platform/linkedin/config.go`), which decides the first day of the flight its
 * budget floor counts (#6880).
 */
export const LINKEDIN_START_TIME_BUFFER_MS = 10 * 60 * 1000;

/**
 * The officially assigned ISO 3166-1 alpha-2 codes, derived from `COUNTRIES`.
 *
 * A Set rather than a repeated `.some()` scan: `normalizeGeoTargets` runs per code per keystroke
 * on the chip path, and `COUNTRIES` holds 249 entries. Derived rather than re-listed so it cannot
 * fall out of step with the dropdown the user picks from.
 */
export const ASSIGNED_COUNTRY_CODES: ReadonlySet<string> = new Set<string>(COUNTRIES.map((c) => c.value));

/**
 * Assigned countries Meta will not accept as an ad-targeting geo.
 *
 * Mirrors `metaIneligibleCountries` in `lfx-v2-campaign-service`
 * (`internal/platform/meta/client.go`), which is the path this app is cutting over to. Kept in
 * step with it deliberately: while the cutover is dark the legacy TypeScript service handles the
 * create, and without this list it would accept a code the Go path refuses — so the SAME user
 * input would succeed or fail depending only on a flag.
 *
 * These are ASSIGNED codes, so `ASSIGNED_COUNTRY_CODES` passes them; ineligibility is a separate,
 * Meta-specific fact and is checked separately. Two groups, both non-targetable: comprehensively
 * sanctioned or policy-prohibited markets, and ISO territories with no resident population and so
 * no Meta ad market.
 *
 * Best-effort rather than authoritative, exactly as the Go list documents itself. A still-eligible
 * code that slips through is rejected by Meta at the ad-set POST — after the campaign exists — so
 * this list reduces that window rather than closing it.
 */
export const META_INELIGIBLE_COUNTRIES: ReadonlySet<string> = new Set<string>([
  // Comprehensively sanctioned or prohibited by Meta ads policy.
  'CU',
  'IR',
  'KP',
  'RU',
  'SY',
  // Uninhabited / non-targetable ISO territories (no Meta ad market).
  'AQ',
  'BV',
  'HM',
  'TF',
  'GS',
  'UM',
]);

/**
 * Normalize a list of Meta geo targets: trim, uppercase, drop mis-shaped codes, de-dupe.
 *
 * The single owner of geo normalization. Every entry point — the chip add path, the brief seed
 * path, and the server's pre-flight validation — routes through this so the same input can never
 * mean two different things depending on which door it came through. That split is exactly what
 * let a stored `us` and a typed `US` become two chips AND two wire entries: the add path
 * normalized, the seed path did not, and the server uppercased without de-duping, so `["us","US"]`
 * reached Meta as `["US","US"]`.
 *
 * De-duping is FIRST-SEEN order, matching campaign-service.
 *
 * Validation is ASSIGNMENT, not eligibility, and the line between them is deliberate. A code must
 * be an officially assigned ISO 3166-1 alpha-2 value (`COUNTRIES`, which excludes the
 * user-assigned `AA`/`QM-QZ`/`XA-XZ`/`ZZ` ranges and the reserved `EU`/`UK`/... codes and
 * documents itself as safe for exactly this use). A shape-only `/^[A-Z]{2}$/` check accepted `ZZ`,
 * which no ad platform can ever target: `executeMetaCampaignCreation` filters only the regulated
 * markets, so `ZZ` survived to `geo_locations` and Meta rejected it at AD-SET creation — after the
 * campaign POST had already created a billable resource. Assignment is a closed, stable fact, so
 * checking it here cannot drift.
 *
 * Which of the assigned countries Meta will actually accept remains the service's call, since it
 * additionally drops sanctioned and regulated markets; duplicating THAT list here would drift.
 */
export function normalizeGeoTargets(codes: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const code of codes ?? []) {
    if (typeof code !== 'string') continue;
    const upper = code.trim().toUpperCase();
    if (!META_GEO_CODE_PATTERN.test(upper) || !ASSIGNED_COUNTRY_CODES.has(upper) || seen.has(upper)) continue;
    seen.add(upper);
    normalized.push(upper);
  }
  return normalized;
}

/**
 * Normalize geo codes for MICROSOFT: trim, upper-case and de-duplicate, WITHOUT applying Meta's
 * assigned-country allowlist.
 *
 * Separate from `normalizeGeoTargets` because that helper gates on `ASSIGNED_COUNTRY_CODES`, which
 * is derived from this app's own `COUNTRIES` list and does NOT match the table Microsoft validates
 * against (`internal/platform/microsoft/geo_countries.go`). The two genuinely diverge — `AN` is in
 * Microsoft's table and not in ours, so typing it was silently dropped, and with no other chip the
 * request fell back to the event country and targeted a DIFFERENT MARKET than the operator asked
 * for. That silent substitution is the defect; the divergence itself is expected, since the lists
 * have different owners.
 *
 * Membership is deliberately left to campaign-service, which checks Microsoft's own table and
 * FAILS THE CREATE before anything is created when a code is unknown. Duplicating that list here
 * could only drift from it. This helper therefore enforces SHAPE only, matching what
 * `buildMicrosoftConfig` enforces on the same values.
 */
export function normalizeMicrosoftGeoTargets(codes: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const code of codes ?? []) {
    if (typeof code !== 'string') continue;
    const upper = code.trim().toUpperCase();
    if (!META_GEO_CODE_PATTERN.test(upper) || seen.has(upper)) continue;
    seen.add(upper);
    normalized.push(upper);
  }
  return normalized;
}

/** Valid statuses for the campaign status toggle endpoint. */
export const VALID_CAMPAIGN_TOGGLE_STATUSES: ReadonlySet<CampaignToggleStatus> = new Set<CampaignToggleStatus>(['ACTIVE', 'PAUSED']);

/** Valid `budgetType` values for the campaign budget change endpoint (campaign-service's `budget_type` enum). */
export const VALID_CAMPAIGN_BUDGET_TYPES: ReadonlySet<CampaignBudgetType> = new Set<CampaignBudgetType>(['daily', 'lifetime']);

/**
 * The run states campaign-service's status toggle writes on a campaign (`CampaignRunActive`/`CampaignRunPaused`), as the
 * Implement tab's reused-campaign note words them (#6833). The provisioning states (`created` and the rest) are not
 * here, because they say nothing about whether the campaign delivers.
 */
export const CAMPAIGN_REUSED_RUN_STATE_WORDS: Readonly<Record<string, string>> = { active: 'running', paused: 'paused' };

/**
 * The statuses an ad platform reports for a campaign it found by name and kept (LinkedIn's, lower-cased,
 * lfx-v2-campaign-service#722), as the reused-campaign note words them. Wider than
 * {@link CAMPAIGN_REUSED_RUN_STATE_WORDS}: a draft or ended campaign is the likeliest leftover to be found, and the ads
 * just added to it will not run, so the note says so. Archived and deleted campaigns are never found.
 */
export const CAMPAIGN_REUSED_PLATFORM_STATUS_WORDS: Readonly<Record<string, string>> = {
  active: 'running',
  paused: 'paused',
  draft: 'a draft and not running',
  completed: 'completed and no longer running',
  canceled: 'cancelled and not running',
};

/** The budget pacings campaign-service records, as the Implement tab's reused-campaign note words them (#6833). */
export const CAMPAIGN_REUSED_BUDGET_PACING_WORDS: Readonly<Record<CampaignBudgetType, string>> = { daily: 'a day', lifetime: 'in total' };

/**
 * Platforms whose recorded `budget_amount` is in USD rather than the ad account's own currency
 * (campaign-service `design/brief.go`, `budget_amount`): LinkedIn and Reddit budget in USD.
 */
export const CAMPAIGN_REUSED_USD_BUDGET_PLATFORMS: ReadonlySet<string> = new Set(['linkedin-ads', 'reddit-ads']);

/**
 * An etag the BFF can send as `If-Match`: visible ASCII only, which keeps `"3"` and `W/"3"` valid.
 * Node's fetch rejects a header value holding CR/LF or a character above U+00FF before any network
 * I/O, and that rejection is classified as a transport failure. On a budget write a transport
 * failure is reported as UNCONFIRMED, so such an etag would tell the operator a request that never
 * left the BFF "may already have been applied". It is refused as a 400 instead.
 */
export const CAMPAIGN_ETAG_HEADER_PATTERN = /^[\x21-\x7e]+$/;

/**
 * What a budget change reports when no campaign-service answer came back, such as a timeout, a
 * lost connection or a gateway error page.
 *
 * The write may already have reached the ad platform, so "nothing changed" cannot be claimed.
 * Re-applying the same amount converges and is safe, but the operator is still told to verify
 * first. campaign-service's OWN 503 answers are passed through untouched instead, because their
 * message already says whether the outcome was definite or unconfirmed.
 */
export const CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED =
  'The budget change could not be confirmed and may already have been applied. Verify the campaign budget in the ad platform before retrying.';

/** The platforms a keyword pause/remove may name (campaign-service's `apply-keyword-actions`). */
export const KEYWORD_ACTION_PLATFORMS: ReadonlySet<KeywordActionPlatform> = new Set<KeywordActionPlatform>(['google-ads', 'microsoft-ads']);

/** The platform a keyword action means when it names none: every pre-Microsoft request was Google Ads. */
export const DEFAULT_KEYWORD_ACTION_PLATFORM: KeywordActionPlatform = 'google-ads';

/**
 * What a Microsoft keyword action reports when it may or may not have been applied: the Microsoft
 * twin of the BFF's Google-worded unconfirmed message. A retried REMOVE is irreversible, so the
 * operator is sent to Microsoft Advertising to check first.
 */
export const MICROSOFT_KEYWORD_ACTION_OUTCOME_UNCONFIRMED =
  'The change was sent but could not be confirmed. Check the keyword in Microsoft Advertising before retrying.';

/** Valid `bidType` values for the campaign bid change endpoint (campaign-service's `bid_type` enum). */
export const VALID_CAMPAIGN_BID_TYPES: ReadonlySet<CampaignBidType> = new Set<CampaignBidType>(['cpc']);

/** The `bidType` sent when the caller names none: upstream's own default and only value. */
export const DEFAULT_CAMPAIGN_BID_TYPE: CampaignBidType = 'cpc';

/**
 * What a bid change reports when no campaign-service answer came back. The bid-lever twin of
 * `CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED`: the write may already have reached the ad platform, so the
 * operator is told to verify the bid there first. campaign-service's OWN 503 answers pass through
 * untouched, because their message already says whether the outcome was definite or unconfirmed.
 */
export const CAMPAIGN_BID_OUTCOME_UNCONFIRMED =
  'The bid change could not be confirmed and may already have been applied. Verify the bid in the ad platform before retrying.';

/**
 * Match types a negative keyword may carry (campaign-service's `negativeKeywordMatchTypeEnum`),
 * across the four platforms. Which of them a campaign's platform takes is upstream's to decide: it
 * refuses any other with 400 before the platform is contacted.
 */
export const VALID_CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPES: ReadonlySet<CampaignNegativeKeywordMatchType> = new Set<CampaignNegativeKeywordMatchType>([
  'Exact',
  'Phrase',
  'Broad',
]);

/** Per-keyword outcomes of the negative-keywords lever (campaign-service's `negativeKeywordOutcomeEnum`). */
export const CAMPAIGN_NEGATIVE_KEYWORD_OUTCOMES: ReadonlySet<CampaignNegativeKeywordOutcome> = new Set<CampaignNegativeKeywordOutcome>([
  'APPLIED',
  'ALREADY_PRESENT',
  'FAILED',
  'UNCONFIRMED',
]);

/** Most negative keywords one request may carry (the upstream payload's `MaxLength(60)`). */
export const MAX_NEGATIVE_KEYWORDS_PER_REQUEST = 60;

/**
 * The fewest High-intent keywords a conversions brief keeps before falling back to the whole list
 * (`keywordsForCampaignGoal`). Below it, dropping the rest would leave a Search campaign too thin to serve.
 */
export const MIN_HIGH_INTENT_KEYWORDS = 5;

/** Most negative keywords one request may carry on X: one write per keyword, paced at one a second, so upstream caps it at 20. */
export const MAX_X_NEGATIVE_KEYWORDS_PER_REQUEST = 20;

/**
 * Microsoft's limit on a negative keyword's text, in characters (code points, not bytes). Upstream
 * admits this length on every platform, so it is also what the BFF enforces — a platform with a
 * shorter limit narrows it in `CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES.maxTextLength`.
 */
export const MAX_NEGATIVE_KEYWORD_TEXT_LENGTH = 100;

/**
 * Google Ads' limit on a negative keyword's text (`KeywordInfo.text`), in characters. Shorter than
 * the shared limit above, and campaign-service applies it in its Google dispatcher: a longer text
 * is refused with 400 before Google is contacted, taking the whole request with it. The editor
 * therefore refuses it first, so the UI never submits a Google batch upstream will reject whole.
 *
 * Enforced in the editor and in what the brief suggests, NOT at the BFF route, which guards the
 * shared 100: `POST /:campaignId/negative-keywords` is given a campaign id and a brief id and no
 * platform, so it would have to fetch the campaign to know which limit applies. A caller that
 * bypasses the editor can still earn upstream's 400 — which is upstream's to give, and loses
 * nothing, since the request is refused before Google is contacted.
 */
export const MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH = 80;

/**
 * The characters a negative keyword's text may hold: letters, combining marks, digits, spaces and
 * `& ' - .`. The same pattern as campaign-service's `NegativeKeywordInput.text`, so a request this
 * admits is not refused upstream on its character set. Upstream additionally refuses adjacent
 * punctuation and duplicate keywords, and names the reason in its 400.
 */
export const NEGATIVE_KEYWORD_TEXT_PATTERN = /^[\p{L}\p{M}\p{N} &'.-]+$/u;

/**
 * What a negative-keywords request reports when campaign-service answered 2xx with a body that
 * cannot be read positionally (no results array, the wrong number of results, or another
 * campaign's id). Negatives may have been added, so nothing is claimed either way.
 */
export const CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNCONFIRMED =
  "The negative keywords were sent but the confirmation could not be read. Check the campaign's negative keywords in the ad platform before retrying.";

/**
 * The reporting windows the Microsoft keyword read accepts: `CAMPAIGN_METRICS_WINDOWS` without
 * `yesterday` and `last_14_days`, which the Microsoft client cannot map to a report date range
 * (`microsoftKeywordsWindowEnum`, campaign-service `design/connection.go`).
 */
export const MICROSOFT_KEYWORDS_WINDOWS = ['today', 'last_7_days', 'last_30_days', 'this_month', 'last_month'] as const;

/**
 * The platforms whose campaign budget campaign-service can change (`update-campaign-budget`).
 *
 * Hand-listed rather than derived from `CAMPAIGN_PLATFORMS`, because budget writing is wired per
 * platform upstream and is a separate capability from pause/resume: X has a budget writer but no
 * status toggle here, and a platform can be toggleable long before its budget model is. Upstream
 * refuses any other platform with 400, so the Optimize tab withholds the editor for them rather
 * than offering a doomed form.
 */
export const BUDGET_WRITABLE_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<string>([
  'google-ads',
  'linkedin-ads',
  'meta-ads',
  'microsoft-ads',
  'reddit-ads',
  'twitter-ads',
]);

/**
 * The budget-writable platforms whose budget campaign-service writes as a DAILY amount only.
 *
 * X: `update-campaign-budget` writes only the campaign's `daily_budget_amount_local_micro`, and a
 * `lifetime` request is always refused 409 — so the editor offers no lifetime pacing for these
 * platforms, and a campaign read as lifetime-budgeted has its editor withheld instead. Applied by
 * every surface that mounts the budget form (the Optimize tab and the Monitor act dialog) through
 * `isDailyOnlyBudgetPlatform` / `readCampaignBudgetPacing` in `campaign-budget-pacing.utils`.
 */
export const DAILY_ONLY_BUDGET_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<string>(['twitter-ads']);

/** The pacing choices the budget editor offers, in display order. Mirrors `VALID_CAMPAIGN_BUDGET_TYPES`. */
export const CAMPAIGN_BUDGET_TYPE_OPTIONS: readonly CampaignBudgetTypeOption[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'lifetime', label: 'Lifetime' },
] as const;

/** Why the budget editor is disabled for a platform campaign-service cannot write budgets on. */
export const CAMPAIGN_BUDGET_UNAVAILABLE_PLATFORM_REASON = 'Budget changes are not available for this platform in LFX One yet.';

/**
 * Why the budget editor is disabled for a campaign with no `platform_campaign_id`: it was never
 * created on its ad platform, so there is no budget there to change. Upstream refuses it with 409.
 */
export const CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON = 'This campaign has not been created on its ad platform, so its budget cannot be changed.';

/**
 * What a budget change refused with 412 tells the operator: another write moved this campaign
 * since the list was read, so the validator is dead and only a re-read can produce a live one.
 * Nothing was changed. Retrying without a refresh earns the same 412.
 */
export const CAMPAIGN_BUDGET_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so the budget was not changed. Refresh the campaign list, then make the change again.';

/** Why the budget editor cannot submit while a 412 has proved the row's validator stale. */
export const CAMPAIGN_BUDGET_BLOCKED_STALE_REASON = 'This campaign changed since the list was read. Refresh the campaign list before changing its budget.';

/** Why the budget editor cannot submit while a pause or resume of the same row is in flight. */
export const CAMPAIGN_BUDGET_BLOCKED_TOGGLE_REASON = 'A pause or resume of this campaign is still in progress. Change the budget once it finishes.';

/** Why the budget editor cannot submit while a bid change of the same row is in flight (both need the row's validator). */
export const CAMPAIGN_BUDGET_BLOCKED_BID_REASON = 'A bid change of this campaign is still in progress. Change the budget once it finishes.';

/** Why the budget editor cannot submit while it reads a daily-only campaign's current pacing from its platform. */
export const CAMPAIGN_BUDGET_BLOCKED_PACING_CHECK_REASON = "Checking this campaign's current budget on X…";

/**
 * Why the budget editor is withheld for an X campaign the platform reports as lifetime-budgeted
 * (a total budget with no daily one). LFX One writes only X daily budgets, and campaign-service
 * refuses anything else with 409, so the operator is told where the change can be made instead.
 */
export const CAMPAIGN_BUDGET_X_LIFETIME_REASON =
  'This X campaign has a lifetime (total) budget. LFX One can change only a daily X budget, so change this one in X Ads Manager.';

/**
 * The opening of campaign-service's 409 for a budget it cannot address for a write
 * (`ErrBudgetUnwritable`, `internal/service/brief_budget.go`). Its sentence is platform-neutral and
 * tells the operator to change the pacing — advice that does not apply to X, so the BFF replaces it
 * for an X campaign with `CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE`. Matched as a prefix; any other 409
 * (provenance, account mismatch) passes through unchanged.
 */
export const CAMPAIGN_SERVICE_BUDGET_UNWRITABLE_MESSAGE_PREFIX = "this campaign's budget could not be changed as requested";

/** What an X budget change refused 409 as unwritable tells the operator, in place of the platform-neutral sentence. */
export const CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE =
  "This X campaign's budget can't be changed from LFX One. LFX One can change only the daily budget of an X campaign that uses campaign budget optimization and has no total (lifetime) budget cap. Change this campaign's budget in X Ads Manager.";

/**
 * HTTP statuses that, when the response carries no message, mean nobody answered for a budget
 * write: the browser lost the connection (0), something timed out (408, 504), or a gateway in front
 * of the BFF replied instead (502, 503). The request may already have reached the ad platform, so
 * the Optimize tab reports these as unconfirmed rather than failed.
 */
export const CAMPAIGN_BUDGET_UNANSWERED_STATUSES: ReadonlySet<number> = new Set<number>([0, 408, 502, 503, 504]);

/** Shown for a refusal whose response carried no readable message. */
export const CAMPAIGN_BUDGET_FAILURE_FALLBACK = 'The budget could not be changed.';

/**
 * The Optimize-tab lever that resolves each monitor finding, keyed by the brief rule engine's
 * stable `rule` token (`BriefMetricsActionItem.rule`).
 *
 * The ONE place this decision is made. A `Record` over `BriefMetricsActionRule`, so adding a rule
 * to that union without deciding its lever is a compile error rather than a silent fall-through.
 * An unknown token on the wire is not in this map and resolves to `none` (`campaignActionRuleLever`).
 *
 * - `zero_delivery` → pause/resume: an active campaign that is not delivering. No budget change
 *   fixes it (the rule engine suppresses the pacing item for exactly that reason), so the lever is
 *   the run state.
 * - `underspending` / `budget_constrained` → budget: the pacing findings; the engine's own advice
 *   for both is to raise or right-size the budget.
 * - `low_ctr` / `no_conversions` → none: the remedy is creative, targeting, landing page or
 *   tracking work in the ad platform, which LFX One has no control for. The engine emits these per
 *   CAMPAIGN, not per keyword, so the keyword actions are not a resolution of them.
 *
 * Deliberately NOT mapped to the bid or negative-keyword levers. Neither is what the rule engine
 * advises for any of these rules: a bid change does not fix a campaign that delivers nothing (that
 * is the run state, or a bid strategy LFX One never changes), the pacing findings are resolved by
 * the budget, and negatives for `low_ctr` / `no_conversions` would need search-term evidence the
 * finding does not carry. Both levers stay reachable from the campaign row itself.
 */
export const CAMPAIGN_ACTION_RULE_LEVERS: Readonly<Record<BriefMetricsActionRule, CampaignOptimizeLever>> = {
  zero_delivery: 'pause_resume',
  underspending: 'budget',
  budget_constrained: 'budget',
  low_ctr: 'none',
  no_conversions: 'none',
};

/**
 * Platforms with per-keyword pause/remove in LFX One: Google Ads, and Microsoft Advertising through
 * campaign-service's `apply-keyword-actions` (`KEYWORD_ACTION_PLATFORMS`). Kept as its own `string`
 * set because the lever gate is asked about any row's platform, not only a keyword platform.
 */
export const KEYWORD_ACTION_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<string>([...KEYWORD_ACTION_PLATFORMS]);

/**
 * Which platforms each lever works on. The SAME sets the row controls are gated on, so a finding
 * can never offer a lever whose control would refuse the platform: the budget editor's
 * `BUDGET_WRITABLE_CAMPAIGN_PLATFORMS` (X included, daily only) and the toggle's
 * `TOGGLEABLE_CAMPAIGN_PLATFORMS`.
 */
export const CAMPAIGN_OPTIMIZE_LEVER_PLATFORMS: Readonly<Record<CampaignOptimizeControlLever, ReadonlySet<string>>> = {
  budget: BUDGET_WRITABLE_CAMPAIGN_PLATFORMS,
  pause_resume: TOGGLEABLE_CAMPAIGN_PLATFORMS,
  keywords: KEYWORD_ACTION_CAMPAIGN_PLATFORMS,
};

/** Visible label of each lever's button on a finding. The toggle's is the row's own action word. */
export const CAMPAIGN_OPTIMIZE_LEVER_LABELS: Readonly<Record<Exclude<CampaignOptimizeControlLever, 'pause_resume'>, string>> = {
  budget: 'Change budget',
  keywords: 'Review keywords',
};

/**
 * The platforms whose manual max CPC bid campaign-service can change (`update-campaign-bid`):
 * Microsoft Advertising, Reddit, Meta, X and LinkedIn (its campaign `unitCost`, campaign-service
 * #318). Google Ads is refused upstream with 400, so the Optimize tab withholds the bid editor for
 * it rather than offering a doomed form.
 *
 * Hand-listed for the reason `BUDGET_WRITABLE_CAMPAIGN_PLATFORMS` is: bid writing is wired per
 * platform upstream, and Google Ads has a budget write while it has no bid write here.
 */
export const BID_WRITABLE_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<string>(['microsoft-ads', 'reddit-ads', 'meta-ads', 'twitter-ads', 'linkedin-ads']);

/** Why the bid editor is disabled for a platform campaign-service cannot write bids on. */
export const CAMPAIGN_BID_UNAVAILABLE_PLATFORM_REASON = 'Bid changes are available for Microsoft Advertising, Reddit, Meta, X and LinkedIn campaigns only.';

/** Why the bid editor is disabled for a campaign never created on its ad platform (upstream 409). */
export const CAMPAIGN_BID_UNAVAILABLE_UNPROVISIONED_REASON = 'This campaign has not been created on its ad platform, so its bid cannot be changed.';

/**
 * Why the bid editor is disabled for an X campaign campaign-service marks adopted (`adopted: true`).
 * Adoption records the campaign only, not its line item, and the X bid lives on the line item, so
 * campaign-service refuses the write (409). Pause and Budget act on the campaign and stay offered.
 */
export const CAMPAIGN_BID_UNAVAILABLE_X_ADOPTED_REASON =
  'This X campaign was adopted rather than created here, so its bid cannot be changed here. Change it in X Ads Manager.';

/**
 * What the bid editor says about bidding strategies, always, before anything is sent. Upstream
 * refuses an automated or non-per-click strategy with a neutral 409 rather than switching it.
 */
export const CAMPAIGN_BID_STRATEGY_NOTE =
  'Applies only to campaigns LFX One created that are on a manual per-click bid. Campaigns on automated bidding, and adopted campaigns, are refused, and LFX One never changes a bid strategy.';

/** What a bid change refused with 412 tells the operator. Nothing was changed. */
export const CAMPAIGN_BID_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so the bid was not changed. Refresh the campaign list, then make the change again.';

/** Why the bid editor cannot submit while a 412 has proved the row's validator stale. */
export const CAMPAIGN_BID_BLOCKED_STALE_REASON = 'This campaign changed since the list was read. Refresh the campaign list before changing its bid.';

/** Why the bid editor cannot submit while another change (pause/resume or budget) of the row is in flight. */
export const CAMPAIGN_BID_BLOCKED_BUSY_REASON = 'Another change to this campaign is still in progress. Change the bid once it finishes.';

/** Shown for a bid refusal whose response carried no readable message. */
export const CAMPAIGN_BID_FAILURE_FALLBACK = 'The bid could not be changed.';

/**
 * campaign-service's wording for a DEFINITE 503 on a bid change ("... the campaign was not
 * modified"). Every other 503 on the bid route is reported as unconfirmed, because a 503 is also
 * how an unconfirmed outcome and an unanswered gateway arrive.
 */
export const CAMPAIGN_BID_DEFINITE_FAILURE_MARKER = 'was not modified';

// ---------------------------------------------------------------------------
// LinkedIn targeting change on Optimize (#7404, campaign-service `update-campaign-targeting`, cs#666)
// ---------------------------------------------------------------------------

/** The platform whose targeting the Optimize tab can replace after launch. */
export const LINKEDIN_TARGETING_UPDATE_PLATFORM = 'linkedin-ads';

/**
 * A location `update-campaign-targeting` takes: `urn:li:geo:<id>`, the id without a leading zero and at most 19 digits,
 * campaign-service's own pattern for `geo_targets` (stricter than `LINKEDIN_GEO_URN_PATTERN`, which a create uses).
 */
export const LINKEDIN_TARGETING_UPDATE_GEO_URN_PATTERN = /^urn:li:geo:[1-9][0-9]{0,18}$/;

/** How many distinct locations a targeting change may send: campaign-service's `geo_targets` takes 1 to 100. */
export const LINKEDIN_TARGETING_UPDATE_MAX_GEO_TARGETS = 100;

/** The facet campaign-service adds as its own include clause when no clause names one (the create's `en_US` locale). */
export const LINKEDIN_TARGETING_UPDATE_LOCALE_FACET = 'interfaceLocales';

/** What the Optimize panel says before anything is sent: the change replaces the whole targeting. */
export const LINKEDIN_TARGETING_UPDATE_NOTE =
  'This replaces the whole audience of the campaign on LinkedIn: every clause, exclusion and location below. Anything not listed here stops being targeted. Status, budget and bid are not changed.';

/** Why a LinkedIn row cannot change its targeting: it does not exist on LinkedIn yet. */
export const LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON = 'This campaign has not been created on LinkedIn, so its targeting cannot be changed.';

/** Why a LinkedIn row cannot change its targeting: campaign-service adopted it, and refuses to change an adopted campaign's targeting. */
export const LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON = 'This campaign was adopted, so its targeting is changed in LinkedIn Campaign Manager.';

/** What a targeting change refused with 412 tells the operator. Nothing was changed. */
export const LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so the targeting was not changed. Refresh the campaign list, then make the change again.';

/** Why the targeting panel cannot submit while a 412 has proved the row's validator stale. */
export const LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON =
  'This campaign changed since the list was read. Refresh the campaign list before changing its targeting.';

/** Why the targeting panel cannot submit while another change of the row is in flight. */
export const LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON = 'Another change to this campaign is still in progress. Change the targeting once it finishes.';
/** An open panel whose read of the live targeting is older than a write on the row seen since (#7505). */
export const LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON =
  'This campaign changed since you opened the panel, so the targeting shown may be out of date. Close the panel and open it again to load the current targeting.';

/** Why the panel holds Save when the live targeting read says it is not editable but gives no reason (#7505). */
export const LINKEDIN_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK = "This campaign's targeting can't be changed here. Change it in LinkedIn Campaign Manager.";

/** What the panel says when the live targeting read failed without a message of its own (#7505). */
export const LINKEDIN_TARGETING_READ_FAILURE_FALLBACK = "The campaign's current targeting could not be read from LinkedIn. Try again.";

/** How the panel names the facet the live locations are matched by (#7505). */
export const LINKEDIN_LOCATION_FACET_LABELS: Readonly<Record<LinkedInLocationFacet, string>> = {
  locations: 'Recent or permanent location',
  profileLocations: 'Permanent location only',
};

/** What the panel says when the read is refused for the role: reading and changing live targeting is marketing ops only (#7505). */
export const LINKEDIN_TARGETING_READ_FORBIDDEN_MESSAGE = "Only global marketing ops can read and change a live campaign's targeting.";

/**
 * How a targeting value with no known name reads, per facet, as `<kind> #<id>` (#7505): the live targeting read returns
 * URNs only, and only the fixed-list facets and the geo map carry names.
 */
export const LINKEDIN_TARGETING_VALUE_KINDS: Readonly<Record<LinkedInTargetingEditorFacet, string>> = {
  skills: 'Skill',
  titles: 'Job title',
  seniorities: 'Seniority',
  jobFunctions: 'Job function',
  employers: 'Company',
  industries: 'Industry',
  staffCountRanges: 'Company size',
  groups: 'Member group',
  interests: 'Interest',
  interfaceLocales: 'Interface language',
  ageRanges: 'Age range',
  genders: 'Gender',
  yearsOfExperienceRanges: 'Years of experience',
  audienceMatchingSegments: 'Matched audience',
  dynamicSegments: 'Retargeting audience',
};

/** The BFF's wording for a targeting change nobody answered: it may already be live on LinkedIn. */
export const LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED =
  'The targeting change could not be confirmed and may already have been applied. Verify the targeting in LinkedIn Campaign Manager before retrying.';

/** Shown for a targeting refusal whose response carried no readable message. */
export const LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK = 'The targeting could not be changed.';
/**
 * Why the Optimize panel offers no ad segments. campaign-service writes on the account the campaign was created on, and
 * the campaign list does not say which one that is, so the project's default account's segments could be the wrong ones.
 */
export const LINKEDIN_TARGETING_UPDATE_SEGMENTS_WITHHELD =
  'Ad segments are not offered here, because the campaign may be on another ad account. Add segments in LinkedIn Campaign Manager.';

/** The platforms a negative keyword can be added on (`add-negative-keywords`). */
export const NEGATIVE_KEYWORD_CAMPAIGN_PLATFORMS: ReadonlySet<string> = new Set<NegativeKeywordCampaignPlatform>([
  'google-ads',
  'microsoft-ads',
  'reddit-ads',
  'twitter-ads',
]);

/** Why the negative-keyword editor is disabled for a campaign never created on its ad platform. */
export const CAMPAIGN_NEGATIVE_KEYWORDS_UNAVAILABLE_UNPROVISIONED_REASON =
  'This campaign has not been created on its ad platform, so negative keywords cannot be added to it.';

/** The match types the negative-keyword editor offers, in display order. Mirrors `VALID_CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPES`. */
export const CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPE_OPTIONS: readonly CampaignNegativeKeywordMatchTypeOption[] = [
  { value: 'Exact', label: 'Exact' },
  { value: 'Phrase', label: 'Phrase' },
] as const;

/** Words of an event name too common to say a negative names the event ("open", "the"). Lower case; read by `eventSafeNegativeKeywords`. */
export const EVENT_NAME_COMMON_WORDS: ReadonlySet<string> = new Set([
  'and',
  'for',
  'the',
  'open',
  'source',
  'day',
  'days',
  'north',
  'america',
  'europe',
  'asia',
]);

/**
 * What the negative-keyword editor offers and sends per platform, from campaign-service's
 * `add-negative-keywords` contract:
 * - Google Ads: Broad, Phrase or Exact, as campaign criteria, up to 60, and a keyword's text is
 *   capped at 80 characters rather than the shared 100.
 * - Microsoft Advertising: Exact or Phrase, at campaign level, up to 60.
 * - Reddit: Broad only (its excluded keywords carry no match type), on the campaign's one ad group,
 *   up to 60, and the keyword-targeting read's `revision` is REQUIRED.
 * - X: Broad, Phrase or Exact, as negated targeting on the campaign's one line item, up to 20.
 */
export const CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES: Readonly<Record<NegativeKeywordCampaignPlatform, CampaignNegativeKeywordPlatformRules>> = {
  'google-ads': {
    label: 'Google Ads',
    matchTypes: [
      { value: 'Exact', label: 'Exact' },
      { value: 'Phrase', label: 'Phrase' },
      { value: 'Broad', label: 'Broad' },
    ],
    // Exact is the narrowest a negative can be, so it is the default that blocks the least traffic.
    defaultMatchType: 'Exact',
    maxKeywords: MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
    // Google's own mutate is ATOMIC, so one over-long keyword would take the whole batch with it.
    maxTextLength: MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH,
    requiresRevision: false,
    destination: 'Added to this campaign in Google Ads.',
    matchTypeHint: 'Applies to every keyword in this request. Google Ads supports Exact, Phrase and Broad for negatives.',
  },
  'microsoft-ads': {
    label: 'Microsoft Advertising',
    matchTypes: CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPE_OPTIONS,
    // Exact is the narrowest a negative can be, so it is the default that blocks the least traffic.
    defaultMatchType: 'Exact',
    maxKeywords: MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
    maxTextLength: MAX_NEGATIVE_KEYWORD_TEXT_LENGTH,
    requiresRevision: false,
    destination: 'Added to this campaign in Microsoft Advertising.',
    matchTypeHint: 'Applies to every keyword in this request. Microsoft supports Exact and Phrase for negatives.',
  },
  'reddit-ads': {
    label: 'Reddit',
    matchTypes: [{ value: 'Broad', label: 'Broad' }],
    defaultMatchType: 'Broad',
    maxKeywords: MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
    maxTextLength: MAX_NEGATIVE_KEYWORD_TEXT_LENGTH,
    requiresRevision: true,
    destination: "Added to the excluded keywords of this campaign's ad group on Reddit.",
    matchTypeHint: "Reddit's excluded keywords carry no match type, so Broad is the only choice.",
  },
  'twitter-ads': {
    label: 'X',
    matchTypes: [
      { value: 'Exact', label: 'Exact' },
      { value: 'Phrase', label: 'Phrase' },
      { value: 'Broad', label: 'Broad' },
    ],
    defaultMatchType: 'Exact',
    maxKeywords: MAX_X_NEGATIVE_KEYWORDS_PER_REQUEST,
    maxTextLength: MAX_NEGATIVE_KEYWORD_TEXT_LENGTH,
    requiresRevision: false,
    destination: "Added as negative keyword targeting on this campaign's line item on X.",
    matchTypeHint: 'Applies to every keyword in this request. X supports Exact, Phrase and Broad for negatives.',
  },
};

/** Visible label of each per-keyword outcome. UNCONFIRMED is never worded as a failure. */
export const CAMPAIGN_NEGATIVE_KEYWORD_OUTCOME_LABELS: Readonly<Record<CampaignNegativeKeywordOutcome, string>> = {
  APPLIED: 'Added',
  ALREADY_PRESENT: 'Already present',
  FAILED: 'Not added',
  UNCONFIRMED: 'Not confirmed',
};

/**
 * The label of a negative keyword the UI held back before any request: nothing was sent, so it is
 * none of the platform's outcomes. Kept OUT of `CAMPAIGN_NEGATIVE_KEYWORD_OUTCOME_LABELS` on
 * purpose: that record is also the set of outcomes accepted from upstream and counted in summaries,
 * and an upstream "NOT_SENT" must never be read as one of them.
 */
export const CAMPAIGN_NEGATIVE_KEYWORD_NOT_SENT_LABEL = 'Not sent';

/** What an UNCONFIRMED negative keyword tells the operator to do before trying it again. */
export const CAMPAIGN_NEGATIVE_KEYWORD_UNCONFIRMED_ADVICE =
  "This keyword may have been added. Check the campaign's negative keywords in Microsoft Advertising before retrying.";

/**
 * What a negative-keywords request that failed with no documented refusal reports (a 5xx, a timeout,
 * a lost connection): the add may have reached the platform for any of its keywords.
 */
export const CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNKNOWN =
  "The negative keywords may or may not have been added. Check the campaign's negative keywords in the ad platform before retrying.";

/** Shown for a negative-keywords refusal whose response carried no readable message. */
export const CAMPAIGN_NEGATIVE_KEYWORDS_FAILURE_FALLBACK = 'The negative keywords could not be added.';

/**
 * How long a panel's persistent read-status live region sits EMPTY after its first render before
 * it may carry text. A role="status" region inserted and filled within the same task is, to a
 * screen reader, inserted pre-filled — not reliably announced. The panels that own such a region
 * are mounted conditionally, so their first read would otherwise go unannounced. 100ms matches the
 * delay the Angular CDK's LiveAnnouncer leaves between clearing and setting its region.
 */
export const LIVE_REGION_MOUNT_DELAY_MS = 100;

/** The window selector of the Microsoft keyword table, in display order, over `MICROSOFT_KEYWORDS_WINDOWS`. */
export const MICROSOFT_KEYWORDS_WINDOW_OPTIONS: readonly MicrosoftKeywordsWindowOption[] = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: '7d' },
  { value: 'last_30_days', label: '30d' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
] as const;

/** The window the Microsoft keyword table opens on: upstream's own default. */
export const DEFAULT_MICROSOFT_KEYWORDS_WINDOW: MicrosoftKeywordsWindow = 'last_30_days';

// NOTE: LinkedIn ad accounts, default account/org IDs, employer exclusions, and
// targeting profile URN lists are loaded at runtime from a mounted ConfigMap
// (see apps/lfx-one/src/server/services/linkedin-ads.service.ts → loadLinkedInConfig).
// They are kept out of source control entirely so vendor IDs never ship in the
// client bundle or the public chart repo.

/**
 * The LinkedIn location search query bounds (#5545): campaign-service's `search-linkedin-ads-targeting-entities` takes
 * 2 to 100 characters with no control characters, so the BFF checks the same before any upstream call.
 */
export const LINKEDIN_GEO_SEARCH_BOUNDS = { minQueryLength: 2, maxQueryLength: 100 } as const;

/** How long the Implement tab's LinkedIn location search waits after the last keystroke, as Google's picker does. */
export const LINKEDIN_GEO_SEARCH_DEBOUNCE_MS = 400;

/** A LinkedIn geo URN as campaign-service accepts it in `linkedInConfig.geoTargets` (`internal/platform/linkedin/targeting.go`). */
export const LINKEDIN_GEO_URN_PATTERN = /^urn:li:geo:[0-9]+$/;

/** The message a LinkedIn location search answers while LinkedIn throttles or fails it (an upstream 503, not retried). */
export const LINKEDIN_GEO_SEARCH_BUSY_MESSAGE = "LinkedIn location search isn't available right now. Wait a few seconds, then search again.";

export const LINKEDIN_GEO_RESOLVE_MAP: Readonly<Record<string, LinkedInGeoTarget>> = {
  japan: { label: 'Japan', urn: 'urn:li:geo:101355337' },
  india: { label: 'India', urn: 'urn:li:geo:102713980' },
  singapore: { label: 'Singapore', urn: 'urn:li:geo:102454443' },
  'south korea': { label: 'South Korea', urn: 'urn:li:geo:105149562' },
  australia: { label: 'Australia', urn: 'urn:li:geo:101452733' },
  taiwan: { label: 'Taiwan', urn: 'urn:li:geo:104441761' },
  'hong kong': { label: 'Hong Kong', urn: 'urn:li:geo:103291313' },
  'united states': { label: 'United States', urn: 'urn:li:geo:103644278' },
  usa: { label: 'United States', urn: 'urn:li:geo:103644278' },
  // Corrected (campaign-service LFXV2-2665): 101165590 is the United Kingdom and 106693272 Switzerland, which this map
  // used to send for Germany and the United Kingdom. `LINKEDIN_GEO_URN_CORRECTIONS` fixes briefs and drafts saved before.
  germany: { label: 'Germany', urn: 'urn:li:geo:101282230' },
  'united kingdom': { label: 'United Kingdom', urn: 'urn:li:geo:101165590' },
} as const;

/**
 * The LinkedIn geo targets `LINKEDIN_GEO_RESOLVE_MAP` used to resolve wrongly, by label and URN, and the URN each
 * should send. A brief or draft saved before the fix still carries them, so the create route corrects them
 * (`correctLinkedInGeoTargets`). Keyed on the pair, so a genuine United Kingdom (101165590) or Switzerland (106693272)
 * target is left alone.
 */
export const LINKEDIN_GEO_URN_CORRECTIONS: readonly LinkedInGeoUrnCorrection[] = [
  { label: 'Germany', from: 'urn:li:geo:101165590', to: 'urn:li:geo:101282230' },
  { label: 'United Kingdom', from: 'urn:li:geo:106693272', to: 'urn:li:geo:101165590' },
];

// ---------------------------------------------------------------------------
// Reddit Ads — Objective Parameters
// ---------------------------------------------------------------------------

export const REDDIT_OBJECTIVE_PARAMS: Readonly<Record<RedditObjective, RedditObjectiveParams>> = {
  awareness: { redditObjective: 'IMPRESSIONS', bidType: 'CPM', bidValue: 3_000_000, optimizationGoal: 'IMPRESSIONS' },
  traffic: { redditObjective: 'CLICKS', bidType: 'CPC', bidValue: 500_000, optimizationGoal: 'CLICKS' },
  conversions: {
    redditObjective: 'CONVERSIONS',
    bidType: 'CPM',
    bidValue: 3_000_000,
    optimizationGoal: 'PURCHASE',
    viewThroughConversionType: 'SEVEN_DAY_CLICKS_ONE_DAY_VIEW',
  },
  // `video_views` carries no `optimizationGoal`: `VIDEO_VIEWS` is not a Reddit video optimization
  // goal, so the concrete goal is resolved from the request's `videoGoal` by
  // `resolveRedditOptimizationGoal` rather than baked in here. Mirrors the same deliberate omission
  // in `redditObjectiveParams` upstream (`internal/platform/reddit/client.go`).
  video_views: { redditObjective: 'VIDEO_VIEWABLE_IMPRESSIONS', bidType: 'CPM', bidValue: 3_000_000 },
  // An offsite lead campaign (cs#946): no lead form, since Reddit retired form create; it optimizes toward, and its
  // metrics count, the pixel's LEAD event, bidding CPM like conversions. Created only through campaign-service.
  lead_generation: { redditObjective: 'LEAD_GENERATION', bidType: 'CPM', bidValue: 3_000_000, optimizationGoal: 'LEAD' },
} as const;

export const REDDIT_OBJECTIVE_LABELS: Readonly<Record<RedditObjective, string>> = {
  awareness: 'Awareness',
  traffic: 'Traffic',
  conversions: 'Conversions',
  video_views: 'Video Views',
  lead_generation: 'Lead Generation',
} as const;

/**
 * The objective both creators fall back to when a request omits one.
 *
 * Stated here because it has to be what the picker starts on. Nothing has ever sent `objective`,
 * so every Reddit campaign created to date was built from this default on whichever arm served it
 * — `defaultRedditObjective` upstream and `config.objective ?? 'conversions'` in
 * the legacy creator (`reddit-ads.service.ts`), which agree. Seeding the control with anything
 * else would quietly change what an operator who touches nothing gets.
 */
export const DEFAULT_REDDIT_OBJECTIVE: RedditObjective = 'conversions';

/**
 * The objectives the picker always offers, as distinct from the five `RedditObjective` admits.
 *
 * Today that is the first four. `lead_generation` (#7563) is added by `redditObjectiveOptions` only while
 * `CampaignListResult.redditLeadGenerationEnabled`, since campaign-service refuses it with its gate off.
 *
 * `video_views` was withheld until the form could collect the `videoGoal` it requires — Reddit has no bare `VIDEO_VIEWS` optimization goal, so both creators refuse that
 * objective without a goal from `REDDIT_VIDEO_GOALS`. The implementation tab now shows a goal picker
 * for it and blocks the create until one is chosen, so it is offered.
 *
 * Kept as its own list rather than read off `REDDIT_OBJECTIVE_LABELS`, so a later objective can be
 * withheld without narrowing the labels: those stay total over `RedditObjective`, so a draft
 * holding a withheld objective still renders a name instead of `undefined` — the same split, for
 * the same reason, as `META_SELECTABLE_OBJECTIVES` and `META_OBJECTIVE_LABELS`.
 */
export const REDDIT_SELECTABLE_OBJECTIVES = ['awareness', 'traffic', 'conversions', 'video_views'] as const;

/**
 * Reddit's campaign bid strategies (D11, linuxfoundation/lfx-v2-campaign-service#883), sent as `redditConfig.bidding.strategy`
 * with `bidAmount`, spelled exactly as campaign-service takes them: `targetCost` is Reddit's TARGET_CPX, `costCap` its
 * MAXIMIZE_VOLUME. Both sit on top of automatic bidding.
 */
export const REDDIT_BID_STRATEGIES = ['targetCost', 'costCap'] as const;

/**
 * The objectives each Reddit bid strategy may go with (`campaignBidStrategyObjectives` in campaign-service's
 * `reddit/bid_strategy.go`). Reddit refuses a target cost on Traffic (lfx-v2-campaign-service#1192) and a cost cap on
 * Conversions (#1196); campaign-service refuses both on Video Views and Lead Generation.
 */
export const REDDIT_BID_STRATEGY_OBJECTIVES: Readonly<Record<RedditBidStrategy, readonly RedditObjective[]>> = {
  targetCost: ['awareness', 'conversions'],
  costCap: ['awareness', 'traffic'],
};

/**
 * The bid types a Reddit manual bid can be in (`reddit.ManualBidSupported`, lfx-v2-campaign-service#943), each only with
 * per-ad-group budgets (#881): `CPC` on the Traffic objective, and, with `REDDIT_MANUAL_CPM_CPV_ENABLED`, `CPM` on
 * Awareness and `CPV15` on Video Views with the 15-second goal.
 */
export const REDDIT_MANUAL_BID_TYPES = ['CPC', 'CPM', 'CPV15'] as const;

/** Reddit's documented manual CPM bid range, inclusive, in the ad account's currency (`reddit.CheckManualBidRange`, cs#943). */
export const REDDIT_MANUAL_CPM_MIN_BID = 3.5;
export const REDDIT_MANUAL_CPM_MAX_BID = 100;

/** How the Reddit Bidding control reads for a manual bid other than a max CPC (#7562). */
export const REDDIT_MANUAL_BID_KINDS: Readonly<Record<Exclude<RedditManualBidType, 'CPC'>, CampaignManualBidKind>> = {
  CPM: {
    noun: 'CPM bid',
    manualLabel: 'Manual CPM bid',
    amountLabel: 'CPM bid per 1,000 impressions (ad account currency)',
    manualDescription: 'Bids a manual cost per 1,000 impressions on each ad group.',
    limitText: 'Between 3.50 and 100 per 1,000 impressions, as Reddit documents.',
    range: { min: REDDIT_MANUAL_CPM_MIN_BID, max: REDDIT_MANUAL_CPM_MAX_BID, text: '3.50 and 100 per 1,000 impressions' },
  },
  CPV15: {
    noun: 'CPV bid',
    manualLabel: 'Manual CPV bid',
    amountLabel: 'CPV bid per 15-second view (ad account currency)',
    manualDescription: 'Bids a manual cost per 15-second video view on each ad group.',
    limitText: 'Charged per 15-second view. Reddit checks its own minimum when the campaign is created.',
    range: null,
  },
};

/** The Reddit Bidding control's limits line while manual CPM and CPV bids are offered and the choices make a max CPC (#7562). */
export const REDDIT_MANUAL_BID_LIMIT_TEXT =
  'Needs per-ad-group budgets, with the Traffic objective (per click), Awareness (per 1,000 impressions) or Video Views with the 15-second goal (per 15-second view).';

/** The Reddit bid strategy choices, with what each does, in picker order. */
export const REDDIT_BID_STRATEGY_OPTIONS: readonly RedditBidStrategyOption[] = [
  { value: 'targetCost', label: 'Target cost', description: 'Reddit aims for this average cost per result.' },
  { value: 'costCap', label: 'Cost cap', description: 'Reddit gets as many results as it can without paying more than this per result.' },
];

/**
 * The call-to-action button labels Reddit accepts on a promoted post.
 *
 * Mirrors `redditCTAs` in lfx-v2-campaign-service `internal/platform/reddit/client.go`, which
 * captured them live from the Reddit Ads API v3 post-create validation on 2026-08-20. The values
 * are Reddit's exact title-case labels — that casing is what must be sent — and the order here is
 * upstream's textual order so the two lists diff against each other directly.
 *
 * Upstream matches case-insensitively and rejects anything outside the set, so this list is what
 * bounds the choice offered here: a label absent from it cannot be sent at all, whether or not
 * Reddit would accept it. Re-capture both sides together if upstream's set changes.
 *
 * Only consulted on the author-a-post path (an `imageUrl` with no `postUrl`); upstream ignores the
 * CTA entirely when the campaign points at an existing post.
 */
export const REDDIT_CALL_TO_ACTIONS = [
  'Apply Now',
  'Contact Us',
  'Download',
  'Get a Quote',
  'Get Showtimes',
  'Install',
  'Learn More',
  'Order Now',
  'Play Now',
  'Pre-order Now',
  'See Menu',
  'Shop Now',
  'Sign Up',
  'View More',
  'Watch Now',
  'Book Now',
  'Buy Tickets',
  'Get Directions',
  'Listen Now',
  'Read More',
  'Subscribe',
  'Visit Store',
  'Donate Now',
  'Remind Me',
] as const;

/**
 * The CTA upstream falls back to when none is sent — `defaultRedditCTA` in the same upstream file
 * (`defaultRedditCTA`). Stated here so the control can pre-select what an empty field would produce
 * rather than presenting a blank that silently resolves to something else.
 *
 * Must stay a member of `REDDIT_CALL_TO_ACTIONS`, exactly as upstream requires of its own default;
 * `campaign.constants.spec.ts` pins that.
 */
export const DEFAULT_REDDIT_CALL_TO_ACTION = 'Learn More';

/**
 * The longest headline Reddit accepts on a promoted post — `maxRedditHeadlineRunes` in the same
 * upstream file (`maxRedditHeadlineRunes`).
 *
 * Counted in CODE POINTS, not UTF-16 units: upstream measures with `utf8.RuneCountInString`, so an
 * emoji or an astral character is one unit there and two in a JavaScript `.length`. Measuring the
 * JS way would refuse headlines Reddit accepts, and over-refusal is the one failure mode a guard
 * mirroring upstream must not have. Use `[...headline].length`.
 */
export const MAX_REDDIT_HEADLINE_LENGTH = 300;

/**
 * The longest headline the brief generator writes for a Reddit promoted post (#7302): the prompt asks for 100 characters
 * or fewer, and the BFF cuts at it. Reddit accepts up to `MAX_REDDIT_HEADLINE_LENGTH` but shows only about the first 120
 * beside an image, so generated copy stays well inside what is shown. A hand-edited headline is still held to Reddit's own limit.
 */
export const REDDIT_GENERATED_HEADLINE_MAX_CHARS = 100;

/**
 * The fewest LinkedIn, Meta or Reddit variants a generated brief keeps (#6860). Each platform's ad runs with one, so a
 * variant whose copy reads badly (cut mid-sentence, a date taken out) is dropped while a better one remains.
 */
export const SOCIAL_AD_MIN_VARIANTS = 1;

/**
 * The image types a creative-asset upload accepts — campaign-service's `upload-creative-asset`
 * `content_type` enum (`design/brief.go`), which re-sniffs the bytes and refuses anything else.
 *
 * The one list both sides of this app check against: the browser's file picker and pre-upload
 * check, and the BFF route that refuses a body before it is base64-encoded and forwarded.
 */
export const CREATIVE_ASSET_MIME_TYPES = ['image/png', 'image/jpeg'] as const;

/**
 * The largest image this app uploads as a creative asset, in bytes (10 MiB).
 *
 * Deliberately BELOW campaign-service's own 30 MiB decoded ceiling. The BFF buffers the whole
 * image, then a base64 JSON body a third larger, to send upstream with a declared `Content-Length`
 * (campaign-service's upload admission prices a request by that header and runs undeclared uploads
 * one at a time), so this bound is what keeps one upload's memory on this tier small. It is also
 * comfortably above any ad image an operator would hand Reddit, which re-hosts the image itself.
 */
export const CREATIVE_ASSET_MAX_BYTES = 10 * 1024 * 1024;

/** Shown, and answered by the BFF, when an image exceeds `CREATIVE_ASSET_MAX_BYTES`. */
export const CREATIVE_ASSET_TOO_LARGE_MESSAGE = 'The image is larger than 10 MB. Choose a smaller PNG or JPEG.';

/** Shown, and answered by the BFF, when a file is not one of `CREATIVE_ASSET_MIME_TYPES`. */
export const CREATIVE_ASSET_WRONG_TYPE_MESSAGE = 'Only PNG and JPEG images can be uploaded.';

/**
 * The video type a creative-asset upload accepts (#5764 row 18): campaign-service's `MimeTypeMP4`, checked structurally
 * there (`validateMP4Upload`). Only a LinkedIn video ad, a Reddit video post (#6108 row 8) or a Meta video ad (#6332)
 * consumes one here, so the BFF admits it only while `canSetLinkedInVideoAds() || canSetRedditVideo() || canSetMetaVideo()`.
 * Kept apart from `CREATIVE_ASSET_MIME_TYPES`, which every image slot and the image library check against.
 */
export const CREATIVE_ASSET_VIDEO_MIME_TYPE = 'video/mp4';

/**
 * The document type a creative-asset upload accepts (linuxfoundation/lfx-v2-campaign-service#665): campaign-service's
 * `MimeTypePDF`, checked structurally there (`validatePDFUpload`). Only a LinkedIn document ad consumes one, so the BFF
 * admits it only while `canSetLinkedInDocument()`. Kept apart from `CREATIVE_ASSET_MIME_TYPES`, like the video.
 */
export const CREATIVE_ASSET_DOCUMENT_MIME_TYPE = 'application/pdf';

/** Every type the creative-asset upload route parses: the images, the MP4 video and the PDF document. */
export const CREATIVE_ASSET_UPLOAD_MIME_TYPES = [...CREATIVE_ASSET_MIME_TYPES, CREATIVE_ASSET_VIDEO_MIME_TYPE, CREATIVE_ASSET_DOCUMENT_MIME_TYPE] as const;

/**
 * What a creative asset is for (linuxfoundation/lfx-v2-campaign-service#717): campaign-service's asset plan keeps a
 * `logo` in logo slots and an `image` out of them. Absent means unset: the asset is placed by shape alone, as before.
 */
export const CREATIVE_ASSET_ROLES = ['logo', 'image'] as const;

/**
 * The largest video this app uploads as a creative asset, in bytes (30 MiB): campaign-service's own decoded ceiling for
 * any asset. Images keep `CREATIVE_ASSET_MAX_BYTES`, so a 30 MiB PNG is still refused. The BFF buffers the video and
 * writes a base64 body a third larger straight into one buffer (`creativeAssetUploadBody`): about 70 MiB for one upload,
 * only on the upload route, and only while a video can be used.
 */
export const CREATIVE_ASSET_VIDEO_MAX_BYTES = 30 * 1024 * 1024;

/** Shown, and answered by the BFF, when a video exceeds `CREATIVE_ASSET_VIDEO_MAX_BYTES`. */
export const CREATIVE_ASSET_VIDEO_TOO_LARGE_MESSAGE = 'The video is larger than 30 MB. Choose a smaller MP4.';

/** Shown, and answered by the BFF, when a video is not an MP4, or is one while this deployment takes no video. */
export const CREATIVE_ASSET_VIDEO_WRONG_TYPE_MESSAGE = 'Only MP4 videos can be uploaded.';

/**
 * The largest PDF this app uploads as a creative asset, in bytes (30 MiB): campaign-service's own decoded ceiling for any
 * asset, as for the video. Images keep `CREATIVE_ASSET_MAX_BYTES`. LinkedIn's own 100 MB document limit is above it.
 */
export const CREATIVE_ASSET_DOCUMENT_MAX_BYTES = 30 * 1024 * 1024;

/** Shown, and answered by the BFF, when a PDF exceeds `CREATIVE_ASSET_DOCUMENT_MAX_BYTES`. */
export const CREATIVE_ASSET_DOCUMENT_TOO_LARGE_MESSAGE = 'The PDF is larger than 30 MB. Choose a smaller PDF.';

/** Shown, and answered by the BFF, when a file declared as a PDF is not a complete one. */
export const CREATIVE_ASSET_DOCUMENT_WRONG_TYPE_MESSAGE = 'Only complete PDF documents can be uploaded.';

/**
 * Answered by the BFF with its 415 when a PDF is uploaded while LinkedIn document ads are off on this deployment
 * (`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT`), so a sound PDF is not reported as a broken one.
 */
export const CREATIVE_ASSET_DOCUMENT_DISABLED_MESSAGE =
  'PDF uploads are turned off on this deployment because LinkedIn document ads are not enabled. Reload the page, or choose another ad format.';

/**
 * campaign-service's structural PDF check (`pdfStructurally`, `internal/service/creative_asset_document.go`): the
 * smallest file worth a look (`minPDFBytes`), and how far from the end the final `%%EOF` may sit (`pdfTrailerWindow`).
 */
export const CREATIVE_ASSET_PDF_LIMITS = {
  minBytes: 64,
  trailerWindow: 1024,
} as const;

/**
 * The smallest video LinkedIn takes as a video ad, in bytes (75 KiB): campaign-service's `linkedin.MinVideoBytes`, which
 * it checks only at dispatch, after the campaign exists. The Implement tab refuses a smaller one before uploading.
 */
export const LINKEDIN_VIDEO_MIN_BYTES = 75 * 1024;

/** Shown when a LinkedIn video is under `LINKEDIN_VIDEO_MIN_BYTES`. */
export const LINKEDIN_VIDEO_TOO_SMALL_MESSAGE = 'LinkedIn video ads need a video of at least 75 KB. Choose a longer or higher-quality MP4.';

/**
 * The ftyp major brands campaign-service accepts as MP4 (`mp4MajorBrands`, `internal/service/creative_asset_video.go`).
 * QuickTime (`qt  `) and the HEIF/AVIF still-image brands also open with ftyp and are refused.
 */
export const CREATIVE_ASSET_MP4_MAJOR_BRANDS: readonly string[] = [
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'mmp4',
  'dash',
  'MSNV',
];

/** A library upload's refusal when campaign-service answers 409: the brief's count or byte quota is spent. */
export const CREATIVE_ASSET_QUOTA_MESSAGE = "This brief's image library is full. Delete an image it no longer needs, then try again.";

/** A library upload's refusal for a file a folder pick found below the folder's top level. */
export const CREATIVE_ASSET_SUBFOLDER_MESSAGE = 'In a subfolder. Only images at the top level of the folder are uploaded.';

/** A library upload's answer for identical bytes the brief already holds — nothing new is stored. */
export const CREATIVE_ASSET_PRESENT_MESSAGE = 'Already in the library. Nothing new was stored.';

/** A library upload's answer for a file that added a new asset to the brief. */
export const CREATIVE_ASSET_UPLOADED_MESSAGE = 'Uploaded.';

/** A library upload's refusal for a zero-byte file, checked before sending. */
export const CREATIVE_ASSET_EMPTY_MESSAGE = 'The file is empty.';

/** A library upload's outcome for a file that was still waiting when the run was cancelled. */
export const CREATIVE_ASSET_CANCELLED_WAITING_MESSAGE = 'Cancelled before it was sent.';

/** A library upload's outcome for the file whose request the cancel aborted. */
export const CREATIVE_ASSET_CANCELLED_UPLOADING_MESSAGE = 'Cancelled while it was uploading.';

/** Shown for a 400 refusal that carries no readable message of its own. */
export const CREATIVE_ASSET_REFUSED_FALLBACK_MESSAGE = 'campaign-service refused this image.';

/** Shown for a failure that carries no readable message of its own. */
export const CREATIVE_ASSET_FAILED_FALLBACK_MESSAGE = 'The upload failed. Try again.';

/**
 * How many more times a library upload re-sends a file after a transient failure (a 503 from
 * campaign-service's upload admission, a dropped connection) before reporting it as failed.
 * Safe to re-send because an upload is idempotent: identical bytes return the stored asset.
 */
export const CREATIVE_ASSET_QUEUE_RETRIES = 3;

/** The first re-send's delay; each later one doubles it (1 s, 2 s, 4 s). */
export const CREATIVE_ASSET_QUEUE_RETRY_BASE_MS = 1000;

/**
 * How many more times the creative-asset library and plan reads are sent after a transient failure
 * (a 503, a dropped connection) before the read is reported as failed (#5385). Both are re-read after
 * every stored file, so an upload run is exactly when one meets a busy service. Safe to re-send: both
 * are reads. Each wait is {@link CREATIVE_ASSET_QUEUE_RETRY_BASE_MS} doubled per retry (1 s, then 2 s).
 */
export const CREATIVE_ASSET_READ_RETRIES = 2;

/**
 * Each library upload outcome as it reads, and its badge classes. One table, so the label and the
 * colour cannot disagree.
 */
export const CREATIVE_ASSET_QUEUE_STATUS_VIEW: Readonly<Record<CreativeAssetQueueItemStatus, CreativeAssetQueueStatusView>> = {
  waiting: { label: 'Waiting', badge: 'bg-gray-100 text-gray-700' },
  uploading: { label: 'Uploading', badge: 'bg-blue-100 text-blue-800' },
  uploaded: { label: 'Uploaded', badge: 'bg-emerald-100 text-emerald-800' },
  present: { label: 'Already in library', badge: 'bg-emerald-50 text-emerald-700' },
  refused: { label: 'Refused', badge: 'bg-red-100 text-red-700' },
  failed: { label: 'Failed', badge: 'bg-amber-100 text-amber-800' },
  cancelled: { label: 'Cancelled', badge: 'bg-gray-100 text-gray-700' },
};

/** The order a library upload's outcomes are counted in on its summary line. */
export const CREATIVE_ASSET_QUEUE_SUMMARY_ORDER: readonly CreativeAssetQueueItemStatus[] = [
  'uploaded',
  'present',
  'refused',
  'failed',
  'cancelled',
  'uploading',
  'waiting',
];

/**
 * The largest image LinkedIn takes as a dark post's article thumbnail, in bytes. campaign-service
 * refuses anything larger at dispatch (`linkedin.MaxImageBytes`, the decimal reading of the single
 * image ad spec's "5 MB"), so the Implement tab checks it before uploading rather than storing an
 * image the create would then fail on.
 */
export const LINKEDIN_IMAGE_MAX_BYTES = 5_000_000;

/** Shown when a LinkedIn image exceeds `LINKEDIN_IMAGE_MAX_BYTES`. */
export const LINKEDIN_IMAGE_TOO_LARGE_MESSAGE = 'LinkedIn accepts images up to 5 MB. Choose a smaller PNG or JPEG.';

/**
 * A LinkedIn Text Ad image's limits (#5764 row 19): campaign-service's `MaxTextAdImageBytes` (the decimal reading of
 * "<= 2MB") and the exact `100 x 100` pixels it requires. campaign-service checks them only while it creates the
 * campaign, after the campaign group exists, so the Implement tab checks them before uploading.
 */
export const LINKEDIN_TEXT_AD_IMAGE_LIMITS = {
  maxBytes: 2_000_000,
  side: 100,
} as const;

/** Shown when a LinkedIn Text Ad image exceeds `LINKEDIN_TEXT_AD_IMAGE_LIMITS.maxBytes`. */
export const LINKEDIN_TEXT_AD_IMAGE_TOO_LARGE_MESSAGE = 'LinkedIn text ad images can be up to 2 MB. Choose a smaller PNG or JPEG.';

/**
 * The largest image X takes on an authored tweet, in bytes: campaign-service's
 * `twitter.MaxImageBytes` (`5 << 20`, X's simple-upload limit). It refuses a larger stored asset at
 * dispatch, so the Implement tab checks it before uploading rather than storing an image the create
 * would then fail on.
 */
export const TWITTER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Shown when an X image exceeds `TWITTER_IMAGE_MAX_BYTES`. */
export const TWITTER_IMAGE_TOO_LARGE_MESSAGE = 'X accepts images up to 5 MB. Choose a smaller PNG or JPEG.';

/**
 * X's per-tweet cap, in WEIGHTED characters (`maxTweetWeightedChars`,
 * `internal/platform/twitter/client.go`). campaign-service counts the COMPOSED tweet: the operator's
 * copy plus the destination link it appends, so the copy alone has less room than this.
 */
export const TWITTER_MAX_TWEET_WEIGHTED_CHARS = 280;

/**
 * The fixed weight X gives any http(s) link, whatever its length, because it is wrapped to a t.co
 * link at post time (`tcoURLWeight`). The appended destination counts this plus one space.
 */
export const TWITTER_TCO_URL_WEIGHT = 23;

/**
 * The longest tweet the brief generator writes (#7017): X's cap less the space and t.co link campaign-service appends,
 * so a generated tweet of plain text always fits once the registration link is added.
 */
export const TWITTER_GENERATED_TWEET_MAX_CHARS = TWITTER_MAX_TWEET_WEIGHTED_CHARS - 1 - TWITTER_TCO_URL_WEIGHT;

/**
 * campaign-service's bound on the RAW size of the composed tweet (`maxTweetRawBytes`, 8 KiB), far
 * above any real tweet. Checked before the weighted count, so the BFF never weighs an absurd body.
 */
export const TWITTER_MAX_TWEET_RAW_BYTES = 8 * 1024;

/** How far ahead of now X's UTC-midnight start must be, in ms (`minStartLead`, five minutes). */
export const TWITTER_MIN_START_LEAD_MS = 5 * 60 * 1000;

/**
 * Upper bound on an X daily budget (`maxBudgetUsd`, `internal/platform/twitter/client.go`), in the
 * ad ACCOUNT's currency. Refused by the client before any request, so a larger value is a dead job
 * rather than a refused request — the same reasoning as `MICROSOFT_MAX_BUDGET`. The floor is this
 * app's house floor of 1, as for every other paid platform.
 */
export const TWITTER_MAX_BUDGET = 1_000_000_000;

/**
 * The most countries one X create targets (#7015): campaign-service's `twitter.MaxGeoTargets`
 * (`internal/platform/twitter/create_targeting.go`), which refuses a longer `twitterConfig.geoTargets`
 * before anything is made. The brief's seed is capped here and the X section stops adding at it.
 */
export const TWITTER_MAX_GEO_TARGETS = 50;

/**
 * The {@link COUNTRIES} codes the brief's X seed leaves out (#7015). campaign-service resolves each code live against
 * X's own country list (`resolveCountry`, `GET targeting_criteria/locations`, exactly one COUNTRIES entry) and refuses
 * the create before anything is made when X offers none, so there is no fixed table to mirror. These are the countries
 * under comprehensive US sanctions, and Russia, where X has paused advertising since 2022: X sells no ads in any of
 * them. A code typed by hand is not filtered, so X's own answer decides it.
 */
export const TWITTER_UNTARGETABLE_COUNTRY_CODES: ReadonlySet<string> = new Set(['CU', 'IR', 'KP', 'RU', 'SY']);

/**
 * The only `twitterConfig.goal` campaign-service sends (#7021, `twitter.GoalWebsiteConversions`): the line item's goal
 * under the `WEBSITE_CLICKS` objective, which needs a `primaryWebEventTag`. No goal is X's default for website clicks.
 */
export const TWITTER_GOAL_WEBSITE_CONVERSIONS = 'WEBSITE_CONVERSIONS';

/**
 * A web event tag id as campaign-service takes it once trimmed and lower-cased (`twitter.NormalizeConversionGoal`,
 * `isWebEventTagID`): 1-32 ASCII letters or digits, the id `GET accounts/:account_id/web_event_tags` lists (not the
 * tw-...-... event id Events Manager shows).
 */
export const TWITTER_WEB_EVENT_TAG_PATTERN = /^[a-z0-9]{1,32}$/;

/**
 * The server config value holding the LF X account's web event tag (#7021), set per environment in lfx-v2-argocd. The
 * BFF fills `twitterConfig.primaryWebEventTag` from it; the browser never sends or sees it.
 */
export const CAMPAIGN_TWITTER_WEB_EVENT_TAG_ENV = 'CAMPAIGN_TWITTER_WEB_EVENT_TAG';

/**
 * The 403 and 503 an X create asking for website conversions answers (#7021) when the caller does not hold, or could not
 * be checked for, `global_marketing_ops` on the project: the web event tag belongs to the X ad account every foundation
 * shares, so campaign-service accepts `primaryWebEventTag` only on that relation (`TwitterMarketingOpsInputs`).
 * Shaped like `REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS`.
 */
export const TWITTER_WEBSITE_CONVERSIONS_ACCESS_ERRORS = {
  restricted: {
    code: 'TWITTER_WEBSITE_CONVERSIONS_RESTRICTED',
    message: 'X website conversions can only be set by the LF marketing team, because every foundation shares one X ad account.',
  },
  unavailable: {
    code: 'TWITTER_WEBSITE_CONVERSIONS_ACCESS_UNAVAILABLE',
    message: 'Your access to X website conversions could not be verified. Try again in a few minutes.',
  },
} as const;

/**
 * The largest image Microsoft Advertising takes as an image ad extension, in bytes. campaign-service
 * refuses anything larger at dispatch (`microsoft.MaxImageBytes`: the Image `Data` field holds at
 * most 102,400 base64 characters, which is 76,800 bytes) and never resizes it. Far below
 * `CREATIVE_ASSET_MAX_BYTES`, so the Implement tab checks it before uploading rather than storing an
 * image the create would then fail on.
 */
export const MICROSOFT_IMAGE_MAX_BYTES = 76_800;

/**
 * The pixel bounds Microsoft takes for an image ad extension (GenericImage: 40x20 minimum, 2592x2048
 * maximum), which campaign-service checks at dispatch (`microsoft.ValidateImage`). The Implement tab
 * reads the picked image's size and refuses one outside them before uploading.
 */
export const MICROSOFT_IMAGE_PIXEL_BOUNDS = { minWidth: 40, minHeight: 20, maxWidth: 2592, maxHeight: 2048 } as const;

/** Shown when a Microsoft image exceeds `MICROSOFT_IMAGE_MAX_BYTES`. */
export const MICROSOFT_IMAGE_TOO_LARGE_MESSAGE =
  'Microsoft Advertising accepts images up to 75 KB (76,800 bytes), far smaller than other platforms. Choose a smaller or more compressed PNG or JPEG.';

/**
 * The creative-asset type the leading bytes of an image actually are, or `null`.
 *
 * Checked by the BFF before forwarding, because a declared `Content-Type` is the caller's claim:
 * campaign-service re-sniffs and refuses a mismatch anyway, so this only turns that upstream 400
 * into the same readable refusal the wrong-type case gets, without a round trip. PNG is its fixed
 * eight-byte signature; JPEG is the SOI marker followed by the start of the next marker.
 */
export function sniffCreativeAssetMimeType(bytes: unknown): CreativeAssetMimeType | null {
  // Only a real byte buffer is read: the BFF hands this a request body, which a tampered request
  // could make an array or a string whose `length`/indexes would be read as bytes.
  if (Array.isArray(bytes) || !(bytes instanceof Uint8Array)) return null;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

/**
 * Whether `bytes` pass campaign-service's structural PDF check (`pdfStructurally`): at least
 * `CREATIVE_ASSET_PDF_LIMITS.minBytes`, a `%PDF-` header with a 1.x or 2.x version, and a final `%%EOF` within the last
 * `CREATIVE_ASSET_PDF_LIMITS.trailerWindow` bytes followed only by CR, LF, space, tab or NUL, so a truncated upload is
 * refused here rather than by campaign-service's 400. Nothing is rendered: whether LinkedIn can use it is LinkedIn's call.
 */
function pdfStructurally(bytes: Uint8Array): boolean {
  const { minBytes, trailerWindow } = CREATIVE_ASSET_PDF_LIMITS;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < minBytes || ascii(0, 5) !== '%PDF-') return false;
  // "%PDF-1.7" or "%PDF-2.0": a major version of 1 or 2, a dot, a digit.
  if (!/^[12]\.[0-9]$/.test(ascii(5, 8))) return false;
  // The FINAL marker must end the file. Only the trailer window is read: an earlier marker does not count.
  const tail = ascii(Math.max(0, bytes.length - trailerWindow), bytes.length);
  const last = tail.lastIndexOf('%%EOF');
  return last !== -1 && /^[\r\n \t\0]*$/.test(tail.slice(last + 5));
}

/**
 * The upload type the leading bytes actually are, or `null`: an image as `sniffCreativeAssetMimeType` reads it, an MP4,
 * which opens with an ftyp box whose major brand is one of `CREATIVE_ASSET_MP4_MAJOR_BRANDS`, or a PDF that passes
 * `pdfStructurally`. Only an MP4's opening box is read; campaign-service walks the whole file and refuses a truncated one
 * with a readable 400.
 */
export function sniffCreativeAssetUploadMimeType(bytes: unknown): CreativeAssetUploadMimeType | null {
  // Only a real byte buffer is read, as in `sniffCreativeAssetMimeType`: a request body tampered into an array or a
  // string would otherwise have its `length` and indexes read as bytes.
  if (Array.isArray(bytes) || !(bytes instanceof Uint8Array)) return null;
  const image = sniffCreativeAssetMimeType(bytes);
  if (image !== null) return image;
  // A PDF (campaign-service#665) opens with `%PDF-`, which no image or MP4 does.
  if (pdfStructurally(bytes)) return CREATIVE_ASSET_DOCUMENT_MIME_TYPE;
  if (bytes.length < 12) return null;
  const ascii = (from: number) => String.fromCharCode(...bytes.subarray(from, from + 4));
  // A box whose 32-bit size is 1 carries a 64-bit size after its type, which moves the brand to offset 16.
  const largeSize = bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1;
  const brandAt = largeSize ? 16 : 8;
  if (bytes.length < brandAt + 4) return null;
  return ascii(4) === 'ftyp' && CREATIVE_ASSET_MP4_MAJOR_BRANDS.includes(ascii(brandAt)) ? CREATIVE_ASSET_VIDEO_MIME_TYPE : null;
}

/** Whether a declared MIME type is one `CREATIVE_ASSET_UPLOAD_MIME_TYPES` admits: an image, the MP4 video or the PDF document. */
export function isCreativeAssetUploadMimeType(value: unknown): value is CreativeAssetUploadMimeType {
  return typeof value === 'string' && (CREATIVE_ASSET_UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * The largest upload of `type`, in bytes: `CREATIVE_ASSET_VIDEO_MAX_BYTES` for the video, `CREATIVE_ASSET_DOCUMENT_MAX_BYTES`
 * for the PDF, `CREATIVE_ASSET_MAX_BYTES` otherwise.
 */
export function creativeAssetUploadMaxBytes(type: CreativeAssetUploadMimeType): number {
  if (type === CREATIVE_ASSET_VIDEO_MIME_TYPE) return CREATIVE_ASSET_VIDEO_MAX_BYTES;
  if (type === CREATIVE_ASSET_DOCUMENT_MIME_TYPE) return CREATIVE_ASSET_DOCUMENT_MAX_BYTES;
  return CREATIVE_ASSET_MAX_BYTES;
}

/** The 413 message for an upload of `type`: each kind names its own limit. */
export function creativeAssetTooLargeMessage(type: unknown): string {
  if (type === CREATIVE_ASSET_VIDEO_MIME_TYPE) return CREATIVE_ASSET_VIDEO_TOO_LARGE_MESSAGE;
  if (type === CREATIVE_ASSET_DOCUMENT_MIME_TYPE) return CREATIVE_ASSET_DOCUMENT_TOO_LARGE_MESSAGE;
  return CREATIVE_ASSET_TOO_LARGE_MESSAGE;
}

/** The 415 message for an upload declared as `type`: a video or a PDF is named as such, anything else as an image. */
export function creativeAssetWrongTypeMessage(type: unknown): string {
  if (type === CREATIVE_ASSET_VIDEO_MIME_TYPE) return CREATIVE_ASSET_VIDEO_WRONG_TYPE_MESSAGE;
  if (type === CREATIVE_ASSET_DOCUMENT_MIME_TYPE) return CREATIVE_ASSET_DOCUMENT_WRONG_TYPE_MESSAGE;
  return CREATIVE_ASSET_WRONG_TYPE_MESSAGE;
}

/** Whether a declared MIME type is one `CREATIVE_ASSET_MIME_TYPES` admits. */
export function isCreativeAssetMimeType(value: unknown): value is CreativeAssetMimeType {
  return typeof value === 'string' && (CREATIVE_ASSET_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * The concrete video optimization goals Reddit accepts — `validVideoGoals` in the same upstream
 * file (`validVideoGoals`).
 *
 * Required for, and only for, the `video_views` objective: Reddit has no bare `VIDEO_VIEWS` goal,
 * so a video-view campaign must name one of these, and both creators validate it before any
 * mutating call — see `resolveRedditOptimizationGoal`. Sending one with any other objective is
 * pointless, not fatal.
 */
export const REDDIT_VIDEO_GOALS = ['VIDEO_VIEW_6S', 'VIDEO_VIEW_15S'] as const;

/**
 * Readable names for `REDDIT_VIDEO_GOALS`, for the goal picker. Total over `RedditVideoGoal`, so
 * adding a goal without a label is a type error rather than a blank option.
 */
export const REDDIT_VIDEO_GOAL_LABELS: Readonly<Record<RedditVideoGoal, string>> = {
  VIDEO_VIEW_6S: '6-second video views',
  VIDEO_VIEW_15S: '15-second video views',
} as const;

/**
 * The pixel events a Reddit `conversions` campaign may optimize toward (#6108 row 2), sent as
 * `redditConfig.conversionEvent`. Mirrors `conversionEvents` in lfx-v2-campaign-service
 * `internal/platform/reddit/client.go` (#549), in its order; upstream matches case-insensitively and
 * refuses anything else.
 */
export const REDDIT_CONVERSION_EVENTS = ['PURCHASE', 'SIGN_UP', 'LEAD', 'PAGE_VISIT', 'VIEW_CONTENT', 'ADD_TO_CART', 'ADD_TO_WISHLIST', 'SEARCH'] as const;

/** The event a conversions campaign optimizes toward when none is sent: campaign-service's own, so the picker starts on it and a create leaves it out. */
export const DEFAULT_REDDIT_CONVERSION_EVENT: RedditConversionEvent = 'PURCHASE';

/** Readable names for `REDDIT_CONVERSION_EVENTS`, for the picker. Total over `RedditConversionEvent`. */
export const REDDIT_CONVERSION_EVENT_LABELS: Readonly<Record<RedditConversionEvent, string>> = {
  PURCHASE: 'Purchase',
  SIGN_UP: 'Sign up',
  LEAD: 'Lead',
  PAGE_VISIT: 'Page visit',
  VIEW_CONTENT: 'View content',
  ADD_TO_CART: 'Add to cart',
  ADD_TO_WISHLIST: 'Add to wishlist',
  SEARCH: 'Search',
} as const;

/** The create field a Reddit conversion event refusal names. */
export const REDDIT_CONVERSION_EVENT_FIELD = 'redditConfig.conversionEvent';

/**
 * The two Reddit targeting exclusion lists a create may carry (#6108 row 3), as campaign-service spells the `redditConfig`
 * keys (`redditExclusionFields`, lfx-v2-campaign-service `internal/dispatch/reddit_targeting_exclusions.go`, #549).
 */
export const REDDIT_TARGETING_EXCLUSION_KEYS = ['excludedSubreddits', 'excludedGeoTargets'] as const;

/**
 * Reddit targeting exclusion caps (#6108 row 3), campaign-service's `MaxExcludedSubreddits` and `MaxExcludedGeoTargets`
 * (`internal/platform/reddit/targeting_exclusions.go`), counted on the raw list.
 */
export const REDDIT_TARGETING_EXCLUSION_LIMITS = { excludedSubreddits: 100, excludedGeoTargets: 50 } as const;

/** A subreddit name campaign-service accepts (`subredditNameRE`): 2 to 21 ASCII letters, digits or underscores. */
export const REDDIT_SUBREDDIT_NAME_PATTERN = /^[A-Za-z0-9_]{2,21}$/;

/** What the Reddit targeting search (D24, linuxfoundation/lfx-v2-campaign-service#875) looks up: geolocations in one country, or interests. */
export const REDDIT_TARGETING_SEARCH_TYPES = ['location', 'interest'] as const;

/** campaign-service's query bound for the Reddit targeting search, counted in code points after trimming (`NormalizeTargetingSearch`). */
export const REDDIT_TARGETING_QUERY_MAX_LENGTH = 100;

/** How many options the picker asks for; campaign-service's default, within its 1–100. */
export const REDDIT_TARGETING_SEARCH_LIMIT = 25;

/** Keystrokes settle this long before a search is sent: a location query is two Reddit calls on a shared rate limit. */
export const REDDIT_TARGETING_SEARCH_DEBOUNCE_MS = 300;

export const REDDIT_TARGETING_SEARCH_UNAVAILABLE_MESSAGE = 'Reddit targeting search is not available on this deployment.';
export const REDDIT_TARGETING_SEARCH_BUSY_MESSAGE = "Reddit targeting search isn't available right now. Wait a few seconds, then search again.";
export const REDDIT_TARGETING_SEARCH_FAILED_MESSAGE = "Reddit search didn't answer. Search again.";
export const REDDIT_TARGETING_SEARCH_PENDING_MESSAGE = 'Searching…';
export const REDDIT_TARGETING_SEARCH_NO_MATCH_MESSAGE = 'Nothing matches. Try another word.';
export const REDDIT_TARGETING_SEARCH_TRUNCATED_MESSAGE = 'More matched than are shown. Type more to narrow the list.';

/** The create field a Reddit sub-country location refusal names (#6108 row 7). */
export const REDDIT_SUBCOUNTRY_GEO_FIELD = 'redditConfig.subCountryGeoTargets';

/**
 * The most Reddit sub-country locations a create may carry (#6108 row 7), campaign-service's `MaxSubCountryGeoTargets`
 * (`internal/platform/reddit/subcountry_geo.go`), counted on the raw list.
 */
export const REDDIT_MAX_SUBCOUNTRY_GEO_TARGETS = 50;

/** The create field a Reddit excluded region, city or DMA refusal names (D12). */
export const REDDIT_EXCLUDED_SUBCOUNTRY_GEO_FIELD = 'redditConfig.excludedSubCountryGeoTargets';

/**
 * The most Reddit regions, cities and DMAs a create may exclude (D12), campaign-service's
 * `MaxExcludedSubCountryGeoTargets` (`internal/platform/reddit/subcountry_exclusions.go`), counted on the raw list.
 */
export const REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS = 50;

/**
 * Reddit sub-country geolocation id shapes campaign-service accepts (`subCountryRegionRE`, `subCountryCityRE`,
 * `subCountryDMARE`), matched on the trimmed, upper-cased id. A region is a country, a hyphen and an ISO 3166-2
 * subdivision part (`US-CA`; a longer digit run is a postal code, refused); a city is a country, a colon and a positive
 * numeric id (`CA:6167865`); a DMA is a three-digit Nielsen market code (`662`), always in the US. The first group is the
 * country.
 */
export const REDDIT_SUBCOUNTRY_REGION_PATTERN = /^([A-Z]{2})-([A-Z0-9]{1,3})$/;
export const REDDIT_SUBCOUNTRY_CITY_PATTERN = /^([A-Z]{2}):[1-9][0-9]{0,9}$/;
export const REDDIT_SUBCOUNTRY_DMA_PATTERN = /^[1-9][0-9]{2}$/;

/** The Reddit targeting exclusion lists the Implement tab offers, in order (#6108 row 3). */
export const REDDIT_TARGETING_EXCLUSION_LISTS: readonly RedditTargetingExclusionListView[] = [
  { key: 'excludedSubreddits', label: 'Exclude communities', placeholder: 'Enter a subreddit, e.g. r/politics', emptyText: 'Press Enter to add it' },
  { key: 'excludedGeoTargets', label: 'Exclude countries', placeholder: 'Search countries or enter a country code', emptyText: 'No country matches' },
];
/**
 * Reddit's targeting list caps while campaign-service resolves them (#6108 row 4): `MaxResolvedSubreddits` and
 * `MaxResolvedInterests` (lfx-v2-campaign-service `internal/platform/reddit/targeting_resolution.go`, #573).
 */
export const REDDIT_TARGETING_LIST_LIMITS = { subreddits: 100, interests: 200 } as const;

/**
 * The longest Reddit keyword the Implement tab adds, in characters (#7419): campaign-service's `maxKeywordTextLen`, which
 * its keyword read and removal apply (lfx-v2-campaign-service `internal/platform/reddit/keyword_performance.go`), so a
 * keyword created here can later be read and removed there.
 */
export const REDDIT_KEYWORD_MAX_LENGTH = 200;

/** The Reddit targeting lists the Implement tab can edit, in order (#6108 row 4). */
export const REDDIT_TARGETING_LISTS: readonly RedditTargetingListView[] = [
  { key: 'subreddits', label: 'Subreddits', placeholder: 'Enter a subreddit, e.g. r/kubernetes' },
  { key: 'interests', label: 'Interests', placeholder: 'Enter a Reddit interest name or id' },
];
/** The Reddit targeting exclusions a fresh form starts from, which sends nothing. */
export const DEFAULT_REDDIT_TARGETING_EXCLUSIONS: Readonly<RedditTargetingExclusionsDraft> = { excludedSubreddits: [], excludedGeoTargets: [] };

/**
 * The two Reddit custom audience lists a create may carry (#6108 row 1), as campaign-service spells the
 * `redditConfig` keys (`redditCustomAudienceFields`, lfx-v2-campaign-service `internal/dispatch/reddit_custom_audiences.go`, #549).
 */
export const REDDIT_CUSTOM_AUDIENCE_KEYS = ['customAudienceIds', 'excludedCustomAudienceIds'] as const;

/**
 * One Reddit custom audience id: 1–64 letters, digits and underscores in dot-separated runs, compared exactly (never
 * trimmed). Live ids are dotted, like `ca.129482487242828` (#7265); a dot only sits between two runs, so a leading,
 * trailing or doubled dot is refused. Mirrors `ValidCustomAudienceID` (`maxCustomAudienceIDLen` and
 * `customAudienceIDRe`) in lfx-v2-campaign-service `internal/platform/reddit/custom_audiences.go` (#549, cs #802).
 */
export const REDDIT_CUSTOM_AUDIENCE_ID_PATTERN = /^(?=.{1,64}$)[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/;

/** At most this many ids in EACH list: campaign-service's `MaxCustomAudienceIDs` (#549). */
export const MAX_REDDIT_CUSTOM_AUDIENCE_IDS = 100;

/** The Reddit custom-audience lists the Implement tab offers, in order (#6108 row 1). */
export const REDDIT_CUSTOM_AUDIENCE_LISTS: readonly RedditCustomAudienceListView[] = [
  { key: 'customAudienceIds', label: 'Target custom audiences' },
  { key: 'excludedCustomAudienceIds', label: 'Exclude custom audiences' },
];
/** The Reddit custom audiences a fresh form starts from, which sends nothing. */
export const DEFAULT_REDDIT_CUSTOM_AUDIENCES: Readonly<RedditCustomAudiencesDraft> = { customAudienceIds: [], excludedCustomAudienceIds: [] };
/** What the Reddit custom-audience picker says while it loads, finds none, lists only part, or cannot read the account. */
export const REDDIT_CUSTOM_AUDIENCE_PICKER_LOADING = "Loading the Reddit ad account's custom audiences…";
export const REDDIT_CUSTOM_AUDIENCE_PICKER_EMPTY = 'The Reddit ad account has no custom audiences to pick from. Enter audience ids instead.';
export const REDDIT_CUSTOM_AUDIENCE_PICKER_TRUNCATED =
  "The Reddit ad account has more custom audiences than the picker shows. If one isn't listed, enter its id.";
export const REDDIT_CUSTOM_AUDIENCE_PICKER_REASONS = {
  unavailable: "The Reddit ad account's custom audiences can't be listed here. Enter audience ids instead.",
  failed: "Couldn't load the Reddit ad account's custom audiences. Enter audience ids instead, or reload the page to try again.",
} as const;

/**
 * The error `code` (HTTP 403) of a Reddit custom-audience read, or a create naming custom audiences, refused because the
 * caller does not hold `global_marketing_ops` on the project: the Reddit ad account is shared by every foundation, so
 * campaign-service answers both on that relation (linuxfoundation/lfx-v2-campaign-service#549).
 */
export const REDDIT_CUSTOM_AUDIENCES_RESTRICTED_CODE = 'REDDIT_CUSTOM_AUDIENCES_RESTRICTED';
export const REDDIT_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE =
  'Reddit custom audiences can only be used by the LF marketing team, because every foundation shares one Reddit ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read or created. */
export const REDDIT_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE = 'REDDIT_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE';
export const REDDIT_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to Reddit custom audiences could not be verified. Try again in a few minutes.';
/** The 403 and 503 a Reddit custom-audience read or create answers, shaped like `LINKEDIN_MARKETING_OPS_ACCESS_ERRORS`. */
export const REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS = {
  restricted: { code: REDDIT_CUSTOM_AUDIENCES_RESTRICTED_CODE, message: REDDIT_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE },
  unavailable: { code: REDDIT_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE, message: REDDIT_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE },
} as const;

/**
 * The Reddit ad placements a create may name in `redditConfig.placements` (#6108 row 5), campaign-service's
 * `placementValues` (`internal/platform/reddit/placement_targeting.go`, #549), in its order. Omitted or empty is both.
 */
export const REDDIT_PLACEMENTS = ['FEED', 'COMMENTS_PAGE'] as const;

/**
 * The Reddit device platforms a create may name in `redditConfig.platforms` (#6108 row 5), campaign-service's
 * `platformValues`, in its order. Omitted or empty is every device; `ALL` itself is refused there, so it is not listed.
 */
export const REDDIT_DEVICE_PLATFORMS = ['DESKTOP', 'MOBILE_NATIVE', 'MOBILE_WEB'] as const;

/** The `redditConfig.budgetType` values campaign-service accepts (#6108 row 5, `ResolveBudgetGoalType`). Omitted is `lifetime`. */
export const REDDIT_BUDGET_TYPES = ['lifetime', 'daily'] as const;

/** The three `redditConfig` keys of the Reddit placement choices (#6108 row 5), as campaign-service spells them. */
export const REDDIT_PLACEMENT_KEYS = ['placements', 'platforms', 'expandTargeting'] as const;

/**
 * The most variants a Reddit create that authors its post may carry while one ad per variant is on (#6108 row 6):
 * campaign-service's `MaxAdVariants` (`internal/platform/reddit/ad_variants.go`, #549). Each headline is held to
 * `MAX_REDDIT_HEADLINE_LENGTH`.
 */
export const MAX_REDDIT_AD_VARIANTS = 5;

/**
 * A Reddit carousel's limits (#7481), as campaign-service checks them (`internal/platform/reddit/carousel.go`, #661):
 * 2 to 6 cards, each headline at most 180 characters (counted as Go counts runes).
 */
export const REDDIT_CAROUSEL_MIN_CARDS = 2;
export const REDDIT_CAROUSEL_MAX_CARDS = 6;
export const REDDIT_CAROUSEL_HEADLINE_MAX = 180;

/**
 * The `redditConfig.gender` values campaign-service accepts (#6108 row 9), its `genderValues`
 * (`internal/platform/reddit/demographic_targeting.go`, #549). Read trimmed and upper-cased; omitted is every gender.
 */
export const REDDIT_GENDERS = ['FEMALE', 'MALE'] as const;

/**
 * The `redditConfig.languages` codes campaign-service accepts (#6108 row 9), its `languageValues`: Reddit's
 * `components_enum_targeting_language_codes` (ISO 639-1, upper-case), in that order. Omitted or empty is every language.
 */
export const REDDIT_LANGUAGES = [
  'AR',
  'CS',
  'DA',
  'DE',
  'EL',
  'EN',
  'ES',
  'FI',
  'FR',
  'HU',
  'IT',
  'JA',
  'KO',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'SV',
  'VI',
  'ZH',
] as const;

/** The most `redditConfig.schedule` windows one create may carry (#6108 row 9): campaign-service's `MaxScheduleWindows`. */
export const REDDIT_MAX_SCHEDULE_WINDOWS = 50;

/** The three `redditConfig` keys of the Reddit gender, language and dayparting choices (#6108 row 9), as campaign-service spells them. */
export const REDDIT_DEMOGRAPHIC_KEYS = ['gender', 'languages', 'schedule'] as const;

/** The four fields of one `redditConfig.schedule` window (#6108 row 9), as campaign-service's `ScheduleWindow` spells them. */
export const REDDIT_SCHEDULE_WINDOW_KEYS = ['startDay', 'startHour', 'endDay', 'endHour'] as const;

/**
 * The two `redditConfig` keys of a Reddit video post (#6108 row 8), as campaign-service spells them: the stored MP4 and
 * its stored PNG or JPEG thumbnail (`internal/dispatch/reddit_video.go`, #549).
 */
export const REDDIT_VIDEO_KEYS = ['videoAssetId', 'thumbnailAssetId'] as const;

/** What the Implement tab calls each Reddit gender target (#6108 row 9). */
export const REDDIT_GENDER_LABELS: Readonly<Record<RedditGender, string>> = { FEMALE: 'Female', MALE: 'Male' };

/** What the Implement tab calls each Reddit language target (#6108 row 9), by its ISO 639-1 code. */
export const REDDIT_LANGUAGE_LABELS: Readonly<Record<RedditLanguage, string>> = {
  AR: 'Arabic',
  CS: 'Czech',
  DA: 'Danish',
  DE: 'German',
  EL: 'Greek',
  EN: 'English',
  ES: 'Spanish',
  FI: 'Finnish',
  FR: 'French',
  HU: 'Hungarian',
  IT: 'Italian',
  JA: 'Japanese',
  KO: 'Korean',
  NL: 'Dutch',
  NO: 'Norwegian',
  PL: 'Polish',
  PT: 'Portuguese',
  RO: 'Romanian',
  SV: 'Swedish',
  VI: 'Vietnamese',
  ZH: 'Chinese',
};

/** The days a Reddit schedule window offers (#6108 row 9), Reddit's day numbers: 0 is Sunday, 6 is Saturday. */
export const REDDIT_SCHEDULE_DAY_OPTIONS: readonly RedditScheduleOption[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
  (label, day) => ({ value: String(day), label })
);

/** The hours a Reddit schedule window offers (#6108 row 9), 0 to 23, shown on a 24-hour clock. */
export const REDDIT_SCHEDULE_HOUR_OPTIONS: readonly RedditScheduleOption[] = Array.from({ length: 24 }, (_unused, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, '0')}:00`,
}));

/** The window a Reddit schedule starts from (#6108 row 9): Monday 09:00 to Monday 17:00. Each added window moves one day on. */
export const DEFAULT_REDDIT_SCHEDULE_WINDOW: Readonly<RedditScheduleWindow> = { startDay: 1, startHour: 9, endDay: 1, endHour: 17 };

/** A Reddit pixel id campaign-service offers (`ValidPixelID`): 1 to 64 letters, digits or underscores. */
export const REDDIT_PIXEL_ID_PATTERN = /^[A-Za-z0-9_]{1,64}$/;

/**
 * The error `code` (HTTP 403) of a Reddit pixel read refused because the caller does not hold `global_marketing_ops` on
 * the project: the Reddit ad account is shared by every foundation, so campaign-service answers the read on that relation
 * (linuxfoundation/lfx-v2-campaign-service#549).
 */
export const REDDIT_PIXELS_RESTRICTED_CODE = 'REDDIT_PIXELS_RESTRICTED';
export const REDDIT_PIXELS_RESTRICTED_MESSAGE =
  'Reddit pixels can only be listed by the LF marketing team, because every foundation shares one Reddit ad account.';
/** The error `code` (HTTP 503) when that relation could not be checked. Nothing was read. */
export const REDDIT_PIXELS_ACCESS_UNAVAILABLE_CODE = 'REDDIT_PIXELS_ACCESS_UNAVAILABLE';
export const REDDIT_PIXELS_ACCESS_UNAVAILABLE_MESSAGE = 'Your access to Reddit pixels could not be verified. Try again in a few minutes.';
/** The 403 and 503 a Reddit pixel read answers, shaped like `REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS`. */
export const REDDIT_PIXELS_ACCESS_ERRORS = {
  restricted: { code: REDDIT_PIXELS_RESTRICTED_CODE, message: REDDIT_PIXELS_RESTRICTED_MESSAGE },
  unavailable: { code: REDDIT_PIXELS_ACCESS_UNAVAILABLE_CODE, message: REDDIT_PIXELS_ACCESS_UNAVAILABLE_MESSAGE },
} as const;

/** What the Implement tab calls each Reddit placement (#6108 row 5). */
export const REDDIT_PLACEMENT_LABELS: Readonly<Record<RedditPlacement, string>> = { FEED: 'Feed', COMMENTS_PAGE: 'Conversation pages' };
/** What the Implement tab calls each Reddit device platform (#6108 row 5). */
export const REDDIT_DEVICE_PLATFORM_LABELS: Readonly<Record<RedditDevicePlatform, string>> = {
  DESKTOP: 'Desktop',
  MOBILE_NATIVE: 'Mobile app',
  MOBILE_WEB: 'Mobile web',
};
/** What the Implement tab calls each Reddit budget type (#6108 row 5). */
export const REDDIT_BUDGET_TYPE_LABELS: Readonly<Record<RedditBudgetType, string>> = { lifetime: 'Lifetime (whole flight)', daily: 'Daily' };
/**
 * The Reddit delivery choices a fresh form starts from (#6108 row 5): every placement, every device, expansion on and a
 * lifetime budget, campaign-service's defaults, so a create that sends none of them builds the same campaign.
 */
export const DEFAULT_REDDIT_DELIVERY: Readonly<RedditDeliveryDraft> = {
  budgetType: 'lifetime',
  placements: [...REDDIT_PLACEMENTS],
  platforms: [...REDDIT_DEVICE_PLATFORMS],
  expandTargeting: true,
};
/** The Reddit budget box's label and hint for each budget type (#6108 row 5); `lifetime` is what the box always said. */
export const REDDIT_BUDGET_COPY: Readonly<Record<RedditBudgetType, RedditBudgetCopy>> = {
  lifetime: {
    label: 'Reddit Budget (USD, lifetime)',
    hint: 'A lifetime cap for the whole flight, not a daily spend — unlike the Meta and LinkedIn budgets above, which default to daily. Reddit campaigns are created paused.',
  },
  daily: {
    label: 'Reddit Budget (USD, daily)',
    hint: 'Spent each day of the flight, like the Meta and LinkedIn daily budgets above. Reddit campaigns are created paused.',
  },
};
/**
 * The Reddit attribution windows a conversions create may choose (#7477, linuxfoundation/lfx-v2-campaign-service#855), as
 * campaign-service's `reddit.AttributionWindows` lists them: the first is Reddit's default.
 */
export const REDDIT_ATTRIBUTION_WINDOWS = ['SEVEN_DAY_CLICKS_ONE_DAY_VIEW', 'SEVEN_DAY_CLICKS'] as const;
/** What the Implement tab calls each Reddit attribution window (#7477). */
export const REDDIT_ATTRIBUTION_WINDOW_LABELS: Readonly<Record<RedditAttributionWindow, string>> = {
  SEVEN_DAY_CLICKS_ONE_DAY_VIEW: '7 days after a click, 1 day after a view',
  SEVEN_DAY_CLICKS: '7 days after a click only',
};
/**
 * The optimization goals a Reddit traffic create may carry (#7560, linuxfoundation/lfx-v2-campaign-service#942), as
 * campaign-service's `reddit.TrafficGoals` lists them: only the default, so the Implement tab offers no choice.
 */
export const REDDIT_TRAFFIC_GOALS = ['CLICKS'] as const;
/** In Reddit's enum, but Reddit refuses it on every traffic campaign (lfx-v2-campaign-service#1175), so it has its own refusal. */
export const REDDIT_REFUSED_TRAFFIC_GOAL = 'LANDING_PAGE_VISIT';
/** Campaign-service's longest Reddit display URL, in characters (`reddit.MaxDisplayURLRunes`, #7477). */
export const REDDIT_DISPLAY_URL_MAX_LENGTH = 2048;
/**
 * The Reddit post options a fresh form starts from (#7477): comments off, no display URL and Reddit's default
 * attribution window, which is what campaign-service sends when a create carries none of them.
 */
export const DEFAULT_REDDIT_POST_OPTIONS: Readonly<RedditPostOptionsDraft> = {
  allowComments: false,
  displayUrl: '',
  attributionWindow: 'SEVEN_DAY_CLICKS_ONE_DAY_VIEW',
};
/** When a Reddit third-party tracker is called (D14), campaign-service's `reddit.EventTrackerTypes`. */
export const REDDIT_EVENT_TRACKER_TYPES = ['CLICK', 'VIEW'] as const;
/** What the Implement tab calls each Reddit tracker type (D14). */
export const REDDIT_EVENT_TRACKER_TYPE_LABELS: Readonly<Record<RedditEventTrackerType, string>> = {
  CLICK: 'On click',
  VIEW: 'On impression',
};
/** The create field a Reddit third-party tracker refusal names (D14). */
export const REDDIT_EVENT_TRACKERS_FIELD = 'redditConfig.eventTrackers';
/** Campaign-service's most Reddit third-party trackers (`reddit.MaxEventTrackers`, D14). */
export const REDDIT_MAX_EVENT_TRACKERS = 10;
/** Campaign-service's longest Reddit tracker URL, in characters (`reddit.MaxEventTrackerURLRunes`, D14). */
export const REDDIT_EVENT_TRACKER_URL_MAX_LENGTH = 2048;
/** The create field a Reddit negative keyword refusal names (cs#901). */
export const REDDIT_NEGATIVE_KEYWORDS_FIELD = 'redditConfig.negativeKeywords';
/** Campaign-service's most Reddit negative keywords on one create (`maxNegativeKeywordsPerRequest`, cs#901). */
export const REDDIT_MAX_NEGATIVE_KEYWORDS = 60;
/** The only match type a Reddit negative keyword takes (cs#901): Reddit's excluded keywords are a plain list. */
export const REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE = 'Broad';
/** The create field a Reddit per-ad-group budget refusal names (cs#902). */
export const REDDIT_ADGROUP_BUDGETS_FIELD = 'redditConfig.adGroupBudgets';
/** The `adGroupBudgets` keys (cs#902): the split create's two ad groups, else the one ad group. Exact spelling. */
export const REDDIT_ADGROUP_BUDGET_KEYS = ['communities', 'keywords', 'adGroup'] as const;
/** The create field a Reddit spend cap refusal names (cs#902). */
export const REDDIT_SPEND_CAP_FIELD = 'redditConfig.spendCap';
/** Micro-units in one unit of the ad account's currency, as campaign-service encodes Reddit amounts (`toMicrodollars`). */
export const REDDIT_MICROS_PER_UNIT = 1_000_000;
/** How a draft keeps a spend cap box holding text that is not a number (cs#902): held, so only clearing the box means no cap. */
export const REDDIT_SPEND_CAP_UNREADABLE = 'unreadable';
/** A fresh Reddit section's per-ad-group budgets (cs#902): off, campaign budget optimization on. */
export const DEFAULT_REDDIT_ADGROUP_BUDGETS: Readonly<RedditAdGroupBudgetsDraft> = { enabled: false, communitiesUsd: null };
/** What the Reddit pixel picker says while it loads, lists only part, or falls back to a typed pixel id (#6108 row 5). */
export const REDDIT_PIXEL_PICKER_LOADING = "Loading the Reddit ad account's pixels…";
export const REDDIT_PIXEL_PICKER_TRUNCATED = 'The Reddit ad account has more pixels than this list shows.';
export const REDDIT_PIXEL_PICKER_REASONS = {
  restricted: "Only the LF marketing team can list the Reddit ad account's pixels. Enter a pixel id instead, or leave it blank.",
  failed: "Couldn't load the Reddit ad account's pixels. Enter a pixel id instead, or leave it blank.",
  empty: 'The Reddit ad account has no pixels to pick from. Enter a pixel id instead, or leave it blank.',
} as const;

/**
 * The `REDDIT_OBJECTIVE_PARAMS` row for an objective, or a refusal.
 *
 * The single place any caller reads that table, because reading it safely is not a plain index.
 * `REDDIT_OBJECTIVE_PARAMS` is a plain object literal and so inherits `Object.prototype`: an
 * unvalidated objective of `constructor`, `toString`, `valueOf`, `hasOwnProperty` or `__proto__`
 * resolves to a truthy inherited member and sails past a `!objParams` test. In the Reddit creator
 * that meant `resolveRedditOptimizationGoal` returning `undefined` through its cast and the caller
 * reading `redditObjective` and `bidType` as `undefined` too, so `JSON.stringify` dropped
 * `objective`, `bid_type` and `optimization_goal` and the campaign POST went to Reddit carrying a
 * real budget and dates — a request made by the very block whose job is to refuse before one is.
 *
 * `Object.hasOwn` is the same runtime-key pattern `withheldTooltipFor` uses in
 * `org-leaderboard-detail.utils.ts`. Exported rather than inlined at each site so the refusal and
 * its message exist once and cannot drift between the shared resolver and the service (#3504).
 */
export function redditObjectiveParamsFor(objective: RedditObjective): RedditObjectiveParams {
  if (!Object.hasOwn(REDDIT_OBJECTIVE_PARAMS, objective)) {
    throw new Error(`Unsupported Reddit objective: ${objective}`);
  }

  return REDDIT_OBJECTIVE_PARAMS[objective];
}

/**
 * The optimization goal to send for an objective — the table's own, or the campaign's video goal.
 *
 * Mirrors the resolution step in `Client.CreateCampaign` upstream
 * (`lfx-v2-campaign-service`, `internal/platform/reddit/client.go`), branch for branch: an
 * objective outside the table is refused; every objective but `video_views` carries a static goal;
 * `video_views` takes its goal from the request, trimmed and upper-cased, and is refused when that
 * goal is empty or outside `REDDIT_VIDEO_GOALS`.
 *
 * **Call this before anything is created.** Both the refusals here are for input that Reddit would
 * reject at the campaign POST or, worse, at the ad group — after a PAUSED campaign already exists
 * and has to be cleaned up by hand. Upstream resolves at the top of its create for that reason, and
 * the legacy creator refuses before its first upstream call, beside the budget and date checks.
 *
 * `videoGoal` is typed loosely because the legacy creator reaches this from
 * `POST /api/campaigns/create`, which forwards `redditConfig` without validating it — the declared
 * `RedditVideoGoal` is what a caller is supposed to send, not what one always does (#3449).
 */
export function resolveRedditOptimizationGoal(objective: RedditObjective, videoGoal?: string): string {
  const objParams = redditObjectiveParamsFor(objective);

  if (objective !== 'video_views') {
    // Total over the other three objectives by construction. What makes the cast sound at runtime
    // is NOT the own-property check inside the accessor — that only proves `objective` is one of
    // the table's four own keys, and `optimizationGoal` is optional on `RedditObjectiveParams`, so
    // a fifth goal-less objective would reintroduce `undefined as string` with the check intact.
    // The guarantor is the table itself: `video_views` is the only entry that omits the field.
    // `campaign.constants.spec.ts` pins the other three goals by value and walks every key of the
    // table, requiring a goal on each one except `video_views` — so adding a goal-less objective
    // fails that spec, which is the signal to revisit this cast.
    return objParams.optimizationGoal as string;
  }

  const requested = (videoGoal ?? '').trim();
  const normalized = requested.toUpperCase();
  if (!(REDDIT_VIDEO_GOALS as readonly string[]).includes(normalized)) {
    // Echoes the trimmed request the way the call-to-action refusal does, and for the same reason:
    // an operator who sent a near-miss needs to see which value was rejected. Safe to quote where
    // an image URL is not — this field is a short enum, never a pasted URL carrying a signature.
    throw new Error(`Invalid Reddit video goal "${requested}" for objective video_views: must be one of ${REDDIT_VIDEO_GOALS.join(', ')}`);
  }
  return normalized;
}

/**
 * Shown when a creation job can no longer be found on either polling source.
 *
 * Lives in shared constants rather than in `campaign-proxy.service.ts` because both tiers
 * render it: the Express `not_found` outcome and the Angular poller's `not_found` arm. Keeping
 * it beside the vendor-direct service would also point the campaign-service client at the very
 * module the cutover exists to retire.
 */
export const JOB_LOST_MESSAGE = 'Lost connection to the campaign creation process. Please try again.';

/**
 * How many HubSpot template rows the picker will RENDER at once.
 *
 * The upstream 500-row cap does not bound this list. `HubSpotEmailSearchResult` documents that a
 * FILTERED search is exempt from that cap — truncating one would report an email that exists as
 * absent — so a broad query ("a") walks up to 200 pages and can answer with thousands of rows,
 * each of which the template renders as a button.
 *
 * This caps the RENDER, not the result: `emailTemplates` keeps every row it was given, so the
 * count the picker reports is the true total. The list is not silently shortened — the template
 * states "Showing N of M" whenever this bites, because a list that is quietly cut off
 * reads as a complete answer and sends someone hunting for a template that was fetched but never
 * drawn.
 *
 * A cap rather than virtual scrolling: nothing in this repo virtualises a list today (no
 * `cdk-virtual-scroll-viewport` anywhere in `apps/lfx-one`), and introducing the first one here
 * would be a new pattern rather than a followed one. Narrowing the search is also the action the
 * user actually wants — scrolling 4,000 rows is not.
 */
export const HUBSPOT_TEMPLATE_RENDER_LIMIT = 100;

/**
 * Every reporting window campaign-service accepts, as a runtime list.
 *
 * `CampaignMetricsWindow` is a compile-time type and cannot check a query string, so a BFF route
 * taking `?window=` needs this to reject a value before it reaches the wire. Kept beside the type
 * and derived from the same source (`metricsWindowEnum`, `design/brief.go`) so the two cannot
 * drift: a value accepted here but absent from the type — or the reverse — would be a 400 the
 * caller cannot predict from the published contract.
 *
 * Order is the enum's, widening then calendar-relative; nothing depends on it.
 */
export const CAMPAIGN_METRICS_WINDOWS = ['today', 'yesterday', 'last_7_days', 'last_14_days', 'last_30_days', 'this_month', 'last_month'] as const;

/**
 * Told to an operator wherever an email action needs a brief that does not exist yet.
 *
 * Shared because it appears at three points in the email flow (copy generation, audience build,
 * staging) and it is the copy that tells someone how to unblock themselves -- three literals drift
 * apart, and the one that drifts is the one nobody re-reads.
 */
export const EMAIL_BRIEF_REQUIRED_HINT = 'Generate a brief on the Plan tab first.';

/**
 * How much harder an EVENT term counts than an email-type keyword when ranking clone templates.
 *
 * Within one portal that runs several events, "which event is this" discriminates far harder than
 * "which stage of the sequence": a KubeCon registration push and an MCP Dev Summit registration
 * push score identically on type keywords, and only the event term tells them apart.
 *
 * It does NOT guarantee an event hit outranks every type-only match, and an earlier version of this
 * comment wrongly claimed it did on the grounds that "types carry at most three keywords" -- they
 * carry four to seven (`final-countdown` has seven), so a type-only match can reach 7 and outrank a
 * single short event hit at 3. What the weight buys is that a template matching BOTH sorts above one
 * matching only the type, which is the ordering that matters. The suggestion does not rely on rank
 * at all: it scores the event alone and is spliced into the rendered list if ranking cuts it.
 */
export const EVENT_TERM_WEIGHT = 3;

/**
 * The lowest event score that may PRE-SELECT a template rather than merely rank it.
 *
 * Two independent event hits, or one weighted hit. Below this the suggestion is withheld entirely
 * and the operator picks by hand, which is the honest outcome: a confidently wrong pre-selection
 * clones another event's branding into a real HubSpot draft, and because it looks decided nobody
 * re-reads it. Ranking still applies -- a weak signal is worth ordering by, just not deciding by.
 */
export const EVENT_TEMPLATE_SUGGESTION_MIN_SCORE = 6;

/**
 * Length at which a matched event term is treated as evidence on its own.
 *
 * Corroboration by a second term is the usual bar, but it is the wrong bar for a distinctive brand
 * token. Verified against the live portal: "KubeCon North America" reduces to
 * `kubecon | salt | lake | city`, and "KubeCon NA 2026 - Registration" matches only `kubecon` --
 * one hit, withheld, despite naming the event unambiguously. Meanwhile a short token like `dev`
 * or `mcp` really does need corroboration, because it occurs in unrelated template names.
 *
 * Six characters is where the two groups separate in practice (`kubecon`, `nairobi`, `pytorch`,
 * `zephyr` above it; `dev`, `mcp`, `city`, `salt`, `lake` below), so a single long-token hit is
 * scored double and clears the threshold alone while a short one still cannot.
 */
export const EVENT_TERM_DISTINCTIVE_LENGTH = 6;

/**
 * Words that are long enough to look distinctive but carry no event identity.
 *
 * `EVENT_TERM_DISTINCTIVE_LENGTH` uses length as a proxy for distinctiveness, and the proxy is
 * wrong for a whole class of words: `register`, `webinar`, `keynote`, `session`, `speaker`,
 * `reminder` are all six-plus characters and all generic, so each cleared the suggestion threshold
 * on a SINGLE hit and pre-selected an unrelated template.
 *
 * These are excluded from the distinctive DOUBLE weight rather than dropped from matching
 * entirely: they still order templates that already name the event, they just cannot be the reason
 * one is suggested. Distinct from EVENT_TERM_STOPWORDS, which removes a token from matching
 * altogether.
 *
 * A vocabulary is still a list and still needs appending, and an UN-LISTED generic word still
 * produces a confidently wrong suggestion -- it takes the double weight and clears the threshold
 * alone, exactly as before. An earlier version of this note claimed the opposite (a missed
 * suggestion rather than a wrong one), which inverted the actual failure mode.
 *
 * What listing a word changes is that word: it drops to single weight, so it can rank but cannot
 * justify a suggestion by itself. The remaining limit is pinned by the spec test
 * "still pre-selects on an un-enumerated generic long word (known limit)", so it is measured
 * rather than assumed away.
 */
export const EVENT_TERM_GENERIC: ReadonlySet<string> = new Set([
  'register',
  'registration',
  'webinar',
  'keynote',
  'session',
  'sessions',
  'speaker',
  'speakers',
  'reminder',
  'newsletter',
  'announcement',
  'invitation',
  'schedule',
  'agenda',
  'program',
  'update',
  'updates',
  'welcome',
  'community',
  'training',
  'workshop',
]);

/**
 * Words dropped from an event name before it is used to match template names.
 *
 * Every one of these appears in ordinary event titles AND in unrelated template names, so keeping
 * them manufactures hits that mean nothing -- "2026" matches every template written this year, and
 * "summit" matches every summit in the portal. Short tokens are dropped separately by length.
 */
export const EVENT_TERM_STOPWORDS: readonly string[] = [
  'the',
  'and',
  'for',
  'con',
  'conference',
  'summit',
  'event',
  'events',
  'day',
  'days',
  'annual',
  'north',
  'south',
  'america',
  'europe',
  'asia',
  // GENERIC, whatever their length. Length was standing in for distinctiveness, and the six-plus
  // character ones broke that proxy outright: a single hit scored double and cleared the
  // threshold alone, so "Open Source Summit" reduced to `open` + `source` and `source`
  // pre-selected an unrelated "Source newsletter". A confident wrong pick is the one outcome the
  // suggestion must never produce.
  //
  // `forum` (5) and `expo` (4) are shorter than that and do NOT clear the threshold alone. They
  // are here because they are just as generic and still inflate a score toward it -- the list is
  // about the words carrying no event identity, not about their length. An earlier version of
  // this note said they were all six-plus characters, which two of them are not.
  'source',
  'global',
  'online',
  'virtual',
  'storage',
  'meetup',
  'forum',
  'expo',
];

/**
 * Matches a year-shaped token, which is dropped from event terms whatever the year.
 *
 * Years were originally enumerated in the stopword list, which made the protection EXPIRE: in 2028
 * an `Open Source Summit 2028` brief and an unrelated `Open newsletter 2028` template would match
 * `open` plus `2028`, reach the threshold, and be pre-selected. A pattern cannot go stale.
 *
 * Deliberately narrow — four digits beginning 19 or 20. A bare `\d{4}` would also drop conference
 * numbers and venue codes that really do identify an event.
 */
export const EVENT_TERM_YEAR_PATTERN = /^(19|20)\d{2}$/;

/**
 * The twelve email types an event programme sends, in lifecycle order, each mapped to the stage
 * campaign-service generates from.
 *
 * Ported from the LF-Marketing-Ops reference (prasad/skills, 3bca85c2). Several types share a
 * stage on purpose: a CFP launch and a co-located CFP reminder differ in when they are sent, not
 * in how the copy is written.
 *
 * `Thank You + Survey` is where a post-event survey ask lives. It is an email type, not a separate
 * campaign or audience -- the survey is a CTA inside a post-event email to the same registrants.
 *
 * `keywords` rank clone templates (#1942) and are the reference's own matchers.
 */
export const CAMPAIGN_EMAIL_TYPES: readonly CampaignEmailTypeOption[] = [
  { id: 'cfp-launch', label: 'CFP Launch', stage: 'CFP Launch', keywords: ['cfp', 'call for proposals', 'call for speakers', 'speak'] },
  {
    id: 'registration-launch',
    label: 'Registration Launch',
    stage: 'Registration Push',
    keywords: ['registration', 'register', 'cfp open', 'registration live'],
  },
  { id: 'colocated-cfp-reminder', label: 'Co-Located Events + CFP Reminder', stage: 'CFP Launch', keywords: ['cfp', 'co-located', 'colocated', 'reminder'] },
  { id: 'dei-travel-fund', label: 'DEI & Travel Fund', stage: 'Discount Offer', keywords: ['dei', 'travel fund', 'scholarship', 'diversity'] },
  { id: 'schedule-announcement', label: 'Schedule Announcement', stage: 'Schedule Announcement', keywords: ['schedule', 'keynote', 'sessions', 'agenda'] },
  { id: 'main-registration-push', label: 'Main Registration Push', stage: 'Registration Push', keywords: ['register', 'reminder', 'registration', 'push'] },
  {
    id: 'final-countdown',
    label: 'Final Countdown',
    stage: 'Final Countdown',
    keywords: ['last chance', 'last call', 'final', 'countdown', 'closing', 'closes', 'deadline'],
  },
  { id: 'event-week', label: 'Event Week', stage: 'Final Countdown', keywords: ['reminder', 'event week', 'logistics', 'venue', 'join us'] },
  { id: 'thank-you-survey', label: 'Thank You + Survey', stage: 'Post-Event', keywords: ['thank you', 'thanks', 'survey', 'feedback', 'post-event'] },
  { id: 'content-recordings', label: 'Content & Recordings Release', stage: 'Post-Event', keywords: ['recording', 'content', 'recap', 'slides', 'session'] },
  { id: 'next-event-teaser', label: 'Next Event CFP Teaser', stage: 'CFP Launch', keywords: ['cfp', 'upcoming', 'next event', 'teaser', 'save the date'] },
  { id: 'community-nurture', label: 'Community Nurture', stage: 'Post-Event', keywords: ['community', 'newsletter', 'update', 'nurture'] },
];

/**
 * The type selected when the operator has not chosen one.
 *
 * Main Registration Push, because its stage is what the generator produced before stages existed
 * -- so an operator who ignores the selector gets exactly the copy they get today.
 */
export const DEFAULT_CAMPAIGN_EMAIL_TYPE_ID = 'main-registration-push';

/**
 * Every stage an email campaign can occupy, in the order a series runs.
 *
 * A runtime list rather than only a type, because the values are validated at the wire boundary:
 * campaign-service keys a brief on its stage, so a stage the UI does not recognise must be
 * rejected there rather than silently addressing a different brief.
 */
export const CAMPAIGN_EMAIL_STAGES = ['CFP Launch', 'Schedule Announcement', 'Registration Push', 'Discount Offer', 'Final Countdown', 'Post-Event'] as const;

/**
 * Every stage a SURVEY campaign can occupy — a separate vocabulary from `CAMPAIGN_EMAIL_STAGES`,
 * not an extension of it.
 *
 * An email stage names WHICH SEND in an event's series it is; a survey stage names WHICH ASSET is
 * being promoted. Upstream enforces the split in both directions (`briefIdentityPairProblem` and
 * the column's own pair CHECK), so `(email, 'Survey Promo')` and `(survey, 'Final Countdown')` are
 * both refused — pooling the two lists here would offer the operator a pair the server rejects.
 */
export const CAMPAIGN_SURVEY_STAGES = ['Survey Promo', 'Survey Reminder', 'Survey Closing', 'Report Promo'] as const;

/**
 * What the operator picks on the survey surface: which SEND of which asset this is.
 *
 * The counterpart of `CAMPAIGN_EMAIL_TYPES`, and deliberately the same shape, so the stage picker
 * renders from either list without a second code path. `keywords` rank clone templates the same
 * way they do for email.
 *
 * A survey's promotion is a SERIES — an opening send, a reminder while it is still in field, and a
 * closing push — so three of the four entries promote the same instrument at different points.
 * Each is its own brief with its own audience and its own draft, exactly as the six event stages
 * are. Report promotion has no series: a published report does not close, so there is no reminder
 * or closing send to write.
 */
export const CAMPAIGN_SURVEY_TYPES: readonly CampaignSurveyTypeOption[] = [
  {
    id: 'survey-promo',
    label: 'Survey Promotion',
    stage: 'Survey Promo',
    keywords: ['survey', 'participate', 'research', 'questionnaire'],
  },
  {
    id: 'survey-reminder',
    label: 'Survey Reminder',
    stage: 'Survey Reminder',
    keywords: ['survey', 'reminder', 'still open', 'research', 'participate'],
  },
  {
    id: 'survey-closing',
    label: 'Survey Closing',
    stage: 'Survey Closing',
    keywords: ['survey', 'closing', 'last chance', 'deadline', 'final'],
  },
  {
    id: 'report-promo',
    label: 'Report Promotion',
    stage: 'Report Promo',
    keywords: ['report', 'findings', 'research', 'insights', 'study'],
  },
] as const;

/**
 * Every stage a NEWSLETTER campaign can occupy: one. A newsletter brief is ONE ISSUE of a brand's
 * recurring newsletter, and issues are told apart by their slug (brand + issue), not by stage.
 * Upstream keeps it as its own vocabulary, so `(newsletter, 'Final Countdown')` is refused.
 */
export const CAMPAIGN_NEWSLETTER_STAGES = ['Newsletter'] as const;

/** The newsletter surface's type picker: a single entry, so the picker reads the same on every surface. */
export const CAMPAIGN_NEWSLETTER_TYPES: readonly CampaignNewsletterTypeOption[] = [
  { id: 'newsletter-issue', label: 'Newsletter Issue', stage: 'Newsletter', keywords: ['newsletter'] },
] as const;

/** The newsletter type a fresh selection starts on. */
export const DEFAULT_CAMPAIGN_NEWSLETTER_TYPE_ID = 'newsletter-issue';

/**
 * The Newsletter entry of the campaigns page's first selector, after the program types; choosing
 * it switches the send surface to newsletter.
 */
export const CAMPAIGN_NEWSLETTER_PROGRAM_OPTION: CampaignProgramPickerOption = { id: 'newsletter', label: 'Newsletter Campaigns' };

/** How many pages of the brand's site one suggestions request may read. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS = 3;

/** Longest newsletter brand name the BFF accepts; campaign-service's `MaxLength(120)` on `brand`. */
export const CAMPAIGN_NEWSLETTER_BRAND_MAX_LENGTH = 120;

/** Longest brand name a suggestions request may carry; the same bound the brand-newsletter listing uses. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_BRAND_MAX_LENGTH = CAMPAIGN_NEWSLETTER_BRAND_MAX_LENGTH;

/** Response types a suggestions page may answer with. Anything else is not a web page to read. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_CONTENT_TYPES = ['text/html', 'application/xhtml+xml'] as const;

/** How many suggestions are returned at most, newest deadline-bound offers first. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_LIMIT = 12;

/** Operator-facing label per suggestion kind. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_KIND_LABELS: Readonly<Record<CampaignNewsletterSuggestionKind, string>> = {
  offer: 'Offer',
  cfp: 'Call for papers',
  event: 'Event',
  report: 'Free report',
  post: 'Post',
};

/**
 * How long the campaigns page reuses a brand's previous-issue read and the newsletter-brand list.
 * Long enough to cover the planner and Implement asking for the same brand in one sitting, short
 * enough that an issue sent in HubSpot meanwhile appears without a browser reload.
 */
export const CAMPAIGN_NEWSLETTER_CACHE_TTL_MS = 5 * 60 * 1000;

/** The suggestion kinds a newsletter suggestion may carry, derived from the labels so the two cannot drift; anything else is dropped. */
export const CAMPAIGN_NEWSLETTER_SUGGESTION_KINDS: ReadonlySet<CampaignNewsletterSuggestionKind> = new Set(
  Object.keys(CAMPAIGN_NEWSLETTER_SUGGESTION_KIND_LABELS) as CampaignNewsletterSuggestionKind[]
);

/** localStorage key prefix for the pages last checked for a brand's suggestions (per viewer, per brand). */
export const CAMPAIGN_NEWSLETTER_SOURCE_STORAGE_PREFIX = 'lfx-campaign-newsletter-sources:';

/** How many previous issues the newsletter planner offers as references (upstream reads at most three). */
export const CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT = 3;

/** The steps `lfx-newsletter-progress` names while a newsletter's portal reads and staging run. */
export const CAMPAIGN_NEWSLETTER_PROGRESS_LABELS = {
  brands: 'Reading newsletter brands',
  issues: 'Finding previous issues',
  recipients: "Attaching the last issue's recipients",
  draft: 'Writing the draft',
  staging: 'Creating the HubSpot draft',
} as const;

/** After this long on one step, the progress panel says that large portals take up to a minute. */
export const CAMPAIGN_NEWSLETTER_PROGRESS_SLOW_AFTER_MS = 45_000;

/** A HubSpot marketing-email id: digits only. Anything else cannot name an email upstream reads. */
export const CAMPAIGN_HUBSPOT_EMAIL_ID_PATTERN = /^\d{1,20}$/;

/** The survey type a fresh selection starts on. */
export const DEFAULT_CAMPAIGN_SURVEY_TYPE_ID = 'survey-promo';

/**
 * Every stage a SEND surface can carry, email and survey together. For the places that only
 * CARRY a stage (restoring a stored brief); a picker offers its own surface's list instead.
 */
export const CAMPAIGN_SEND_STAGES = [...CAMPAIGN_EMAIL_STAGES, ...CAMPAIGN_SURVEY_STAGES, ...CAMPAIGN_NEWSLETTER_STAGES] as const;

/**
 * Last URL path segments that name a survey tool's PAGE rather than the survey (Google Forms ends
 * every form in `viewform`). A survey brief is keyed on its slug, so these fall back to the asset's
 * own name instead of making every form in a project one brief.
 */
export const CAMPAIGN_SURVEY_GENERIC_PAGE_SEGMENTS: ReadonlySet<string> = new Set([
  'viewform',
  'formresponse',
  'responsepage',
  'edit',
  'index',
  'form',
  'survey',
  's',
  'r',
]);

/**
 * How many years AFTER the current one the saved-brief lookup also tries as a slug suffix (#5492).
 *
 * A brief is stored under the slug the generator writes (`eventDetails.slug`), which often adds the
 * event's year to the URL's last segment: the KubeCon Europe page `/kubecon-cloudnativecon-europe/`
 * is stored as `kubecon-cloudnativecon-europe-2027`. Before generating, the page knows only the
 * URL, so the lookup tries the bare segment, then the segment with this year and each of the next
 * `CAMPAIGN_BRIEF_SLUG_YEAR_LOOKAHEAD` years, nearest first (`briefSlugYearCandidates`).
 * Events are planned up to about two years out.
 */
export const CAMPAIGN_BRIEF_SLUG_YEAR_LOOKAHEAD = 2;

/**
 * The longest survey source document campaign-service accepts, in characters, counted as
 * `campaignSurveySourceTextLength` counts them. Longer is a 400 at brief save and at copy
 * generation upstream: the copy would otherwise be written from a cut document, silently losing a
 * finding, date or incentive.
 */
export const CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS = 3000;

/**
 * A raw-length ceiling checked BEFORE the source is normalised and counted, so an oversized body
 * is refused without copying it. Generous on purpose: collapsing whitespace can shrink a pasted
 * document, so the raw text may run well past the counted limit and still be within it.
 */
export const CAMPAIGN_SURVEY_SOURCE_TEXT_RAW_MAX_CHARS = CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS * 8;

/** The longest send-workflow name campaign-service accepts. */
export const CAMPAIGN_SEND_WORKFLOW_NAME_MAX_CHARS = 200;

/** The most briefs (and dates) one send workflow can carry upstream. */
export const CAMPAIGN_SEND_WORKFLOW_MAX_SENDS = 10;

/**
 * sessionStorage key prefix for how many times a survey series was started over, per project and
 * survey slug. A restarted series writes NEW briefs (`<slug>-r2`, `-r3`...) so campaign-service
 * creates new drafts; remembering the count across a reload keeps the page from writing the
 * ORIGINAL briefs again, whose drafts campaign-service would hand back unchanged.
 */
export const CAMPAIGN_SURVEY_SERIES_RESTART_STORAGE_PREFIX = 'lfx-campaigns-survey-series-restart:';

/** A send-workflow date as campaign-service takes it: a calendar date, YYYY-MM-DD. */
export const CAMPAIGN_SEND_WORKFLOW_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * How many emails a survey can be promoted by: one, sent on its own, or the full three-send
 * series (promo, reminder, closing).
 *
 * There is no two-send option. A series is sent by copying ONE configured HubSpot workflow, and
 * campaign-service requires that workflow's send-step count to equal the number of briefs -- so a
 * second series length would need a second source workflow, which the deployment does not have.
 */
export const CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS: readonly CampaignSurveyEmailCountOption[] = [
  { count: 1, label: 'One email', description: 'A single send, scheduled on its own', stages: ['Survey Promo'] },
  { count: 3, label: 'Three emails', description: 'Opening, reminder, then closing', stages: ['Survey Promo', 'Survey Reminder', 'Survey Closing'] },
] as const;

// ---------------------------------------------------------------------------
// Audience Builder
// ---------------------------------------------------------------------------

/**
 * How long the BFF waits on an audience-builder call to the campaign service.
 *
 * Far above the 30s default (`api-client.service.ts`) because these endpoints are not
 * database reads — each one walks the HubSpot Marketing API. `last-sent` alone pages up to
 * 2000 emails (20 sequential requests) to rule out a false absence, then fans out one GET per
 * shortlisted send plus one per referenced list. Measured against the live TLF portal on
 * 2026-09-24: 32s at `limit=3` (what the panel asks for) and 58s at the design's `limit=10`.
 *
 * At 30s the call was aborted mid-flight and "Recent sends for this event" rendered as a
 * failure on every load, even though upstream went on to answer 200. The ceiling is a
 * giving-up point, not a budget: raising it costs nothing on the calls that return quickly.
 */
export const AUDIENCE_BUILDER_REQUEST_TIMEOUT_MS = 120_000;

/**
 * The Audience Builder tab.
 *
 * Declared on its own rather than added to `CAMPAIGN_TABS` because it is email-only: the paid
 * flow's four phases are unchanged, and pushing this into the shared list would render an
 * Audience tab beside Optimize where nothing behind it exists.
 */
export const CAMPAIGN_AUDIENCE_TAB: CampaignTabOption = { id: 'audience', label: 'Audience', icon: 'fa-light fa-users-viewfinder' };

/**
 * The email flow's tabs: Plan -> Audience -> Implement -> Monitor.
 *
 * Audience sits second because it is a precondition for Implement, not a follow-up to it — you
 * assemble who the email goes to before you write and stage it.
 *
 * The three shared entries are looked up from `CAMPAIGN_TABS` rather than restated, so a label
 * or icon change there reaches both flows. A missing id would silently drop a tab, so the lookup
 * hard-fails instead of filtering: this list is built once at module load, and a thrown error at
 * startup is a far cheaper failure than a tab that is quietly absent in production.
 */
export const CAMPAIGN_EMAIL_TABS: readonly CampaignTabOption[] = ['planning', 'audience', 'implementation', 'insights'].map((id) => {
  if (id === CAMPAIGN_AUDIENCE_TAB.id) {
    return CAMPAIGN_AUDIENCE_TAB;
  }
  const tab = CAMPAIGN_TABS.find((t) => t.id === id);
  if (!tab) {
    throw new Error(`CAMPAIGN_EMAIL_TABS references unknown tab id "${id}"`);
  }
  return tab;
});

/**
 * Bucket render order for the discovery review grid.
 *
 * Ordered by how much an operator trusts the bucket, not alphabetically: what was actually sent
 * before comes first, then the strongest first-party engagement signals (registration,
 * speakers), then opt-ins, then the weaker inferred signals, and finally the two buckets that
 * demand a human decision.
 */
export const AUDIENCE_SIGNAL_ORDER = [
  'last_sent',
  'event_registration',
  'event_speakers',
  'project_opt_in',
  'lf_newsletter_opt_in',
  'education_enrollment',
  'page_view',
  'uncertain',
  'added',
] as const satisfies readonly AudienceSignal[];

/**
 * Bucket heading, caption, and accent per signal.
 *
 * `accentClass` is a Tailwind border utility, not a hex value: the accent has to invert with the
 * theme, and a literal color baked in here would be the one thing on the page that does not.
 *
 * Typed as a total `Record` so adding a member to `AudienceSignal` is a compile error here rather
 * than a bucket that renders with a blank heading.
 */
export const AUDIENCE_SIGNAL_INFO: Record<AudienceSignal, { label: string; description: string; accentClass: string }> = {
  last_sent: {
    label: 'Used In Past Sends',
    description: 'Used in a past send for this event but not classified under the signals below',
    accentClass: 'border-l-blue-700',
  },
  event_registration: {
    label: 'Event Registration',
    description: 'All-time registrants for this event',
    accentClass: 'border-l-green-700',
  },
  event_speakers: {
    label: 'Event Speakers',
    description: 'Speakers for this event specifically',
    accentClass: 'border-l-orange-600',
  },
  project_opt_in: {
    label: 'Project Opt-In',
    description: "Opted into this project's own subscription type",
    accentClass: 'border-l-blue-500',
  },
  lf_newsletter_opt_in: {
    label: 'LF Newsletter Opt-In',
    description: 'Opted into the Linux Foundation newsletter',
    accentClass: 'border-l-violet-700',
  },
  education_enrollment: {
    label: 'Education Enrollment',
    description: 'Enrolled in related education content',
    accentClass: 'border-l-amber-500',
  },
  page_view: {
    label: 'Page View',
    description: "Viewed this event's page",
    accentClass: 'border-l-pink-700',
  },
  uncertain: {
    label: 'Uncertain',
    description: 'Needs manual review before including',
    accentClass: 'border-l-gray-400',
  },
  added: {
    label: 'Manually Added',
    description: 'Manually added via search',
    accentClass: 'border-l-gray-500',
  },
};

/**
 * Compile-time exhaustiveness: every `AudienceSignal` must appear in `AUDIENCE_SIGNAL_ORDER`.
 *
 * The element type alone only rejects a WRONG entry; it cannot catch a MISSING one. Without this,
 * adding a signal compiles cleanly, `AUDIENCE_SIGNAL_INFO` hard-fails and names it, but the order
 * list would silently drop the bucket from the grid — lists classified into it would be
 * discovered, held in state, and never rendered.
 *
 * Written as an assignment FROM the array's member union TO the full union: no cast, no
 * `Object.fromEntries`. Both defeat the check by widening the type back to something assignable.
 */
const _assertEveryAudienceSignalIsOrdered: (typeof AUDIENCE_SIGNAL_ORDER)[number] extends AudienceSignal
  ? AudienceSignal extends (typeof AUDIENCE_SIGNAL_ORDER)[number]
    ? true
    : { ERROR: 'AUDIENCE_SIGNAL_ORDER is missing a signal'; missing: Exclude<AudienceSignal, (typeof AUDIENCE_SIGNAL_ORDER)[number]> }
  : { ERROR: 'AUDIENCE_SIGNAL_ORDER contains a hidden or unknown signal' } = true;
void _assertEveryAudienceSignalIsOrdered;

/**
 * The review grid's sections. Every list built for the event (its past sends, registrants, page
 * visitors, speakers and course enrollees) sits under one heading instead of five unrelated
 * cards, with the opt-in lists beside them and whatever needs a human look last.
 *
 * A signal missing from every group would not be rendered, so the grid's spec asserts that the
 * groups cover `AUDIENCE_SIGNAL_ORDER` exactly once.
 */
export const AUDIENCE_SIGNAL_GROUPS: readonly AudienceSignalGroup[] = [
  {
    id: 'event',
    label: 'This event',
    description: "Lists built for this event: who it was sent to before, its registrants, its page's visitors, its speakers and course enrollees.",
    signals: ['last_sent', 'event_registration', 'page_view', 'event_speakers', 'education_enrollment'],
  },
  {
    id: 'opt_ins',
    label: 'Opt-ins',
    description: 'People who asked to hear from the project or from the Linux Foundation.',
    signals: ['project_opt_in', 'lf_newsletter_opt_in'],
  },
  {
    id: 'other',
    label: 'Other lists',
    description: 'Lists you added by hand, and lists that could not be classified and need a look before use.',
    signals: ['added', 'uncertain'],
  },
] as const;

/**
 * Speaker-list scopes, as three independently selectable rows.
 *
 * Speakers are split by edition rather than pooled because the three groups get different email:
 * a call-for-papers reminder is for prospective speakers, a logistics email for confirmed
 * current-edition ones, and a "speak again" email for past ones.
 */
export const AUDIENCE_SPEAKER_SCOPES: readonly { key: AudienceSpeakerScope; label: string }[] = [
  { key: 'current', label: 'Current event speakers' },
  { key: 'past', label: 'Past event speakers' },
  { key: 'current_past', label: 'Current + Past event speakers' },
] as const;

/**
 * Missing signals the custom builder can be opened for — every classified signal, as in the legacy
 * builder. Speakers, registrants and page views are deterministic presets; education enrolment and
 * the two opt-ins are drafted by the model, and the service verifies every property it names.
 */
export const AUDIENCE_CUSTOM_CREATABLE_SIGNALS: readonly AudienceSignal[] = [
  'event_speakers',
  'event_registration',
  'page_view',
  'education_enrollment',
  'project_opt_in',
  'lf_newsletter_opt_in',
] as const;

/** The Audience tab's two modes: build a new list, or use lists that already exist. */
export const AUDIENCE_BUILD_MODES: readonly { mode: AudienceBuildMode; label: string }[] = [
  { mode: 'build', label: 'Build a new audience' },
  { mode: 'reuse', label: 'Use existing lists' },
] as const;

/** The opt-in signals an event draft takes from existing lists, in display order. */
export const AUDIENCE_OPT_IN_SIGNALS: readonly AudienceOptInSignal[] = ['project_opt_in', 'lf_newsletter_opt_in'] as const;

/** An opt-in lookup that has not run: nothing found, nothing added. */
export const AUDIENCE_OPT_IN_LOOKUP_EMPTY: AudienceOptInLookup = { status: 'idle', added: [], pending: [], others: [], missing: [] };

/** The Audience tab's steps in page order; each visible one is numbered by its place here. */
export const AUDIENCE_STEP_ORDER: readonly AudienceStepKey[] = ['discover', 'include', 'exclude', 'reuse', 'gaps', 'compose', 'qa'] as const;

/** Operators the custom-audience builder offers for an extra property filter, in display order. */
export const AUDIENCE_CUSTOM_OPERATORS: readonly { value: AudienceCustomOperator; label: string }[] = [
  { value: 'is_equal_to', label: 'is equal to' },
  { value: 'contains', label: 'contains' },
  { value: 'is_any_of', label: 'is any of' },
  { value: 'is_not_any_of', label: 'is not any of' },
  { value: 'is_known', label: 'is known' },
  { value: 'is_unknown', label: 'is unknown' },
] as const;

/**
 * HTTP statuses that prove a custom-audience create did nothing: the request itself was refused.
 * Every other outcome (a 502 partial, a timeout, a lost connection, any 5xx) may mean HubSpot
 * created the list, so it is unconfirmed and must not be retried.
 */
export const AUDIENCE_CUSTOM_CREATE_DEFINITE_FAILURES: readonly number[] = [400, 401, 403, 404, 409, 422];

/** How the model judged an existing list against the audience being built, with its label. */
export const AUDIENCE_CUSTOM_REUSE_RECOMMENDATIONS: Readonly<Record<AudienceCustomReuseRecommendation, string>> = {
  reuse: 'Likely the same audience',
  update: 'Close — consider building a new version',
  unrelated: 'Probably a different audience',
};

/**
 * Every outcome a list description can report, as a runtime list, so the BFF can refuse a status a
 * newer campaign-service adds before the UI has copy for it.
 */
export const AUDIENCE_LIST_DESCRIPTION_STATUSES: readonly AudienceListDescriptionStatus[] = ['described', 'static', 'not_found', 'unreadable'];

/** Why a prior send is listed, with its label; brand-only and related-word rows are weaker precedent. */
export const AUDIENCE_LAST_SENT_MATCH_REASONS: Readonly<Record<AudienceLastSentMatchReason, string>> = {
  event_name: 'Matched on the event name',
  subject: 'Matched on the subject line',
  related_words: 'Matched on related words only — check it',
  brand_only: 'Matched on the brand only — check it',
};

/**
 * Above this combined estimated size, an exact union count is refused.
 *
 * HubSpot exposes no way to count an arbitrary OR-of-lists, so the only exact answer comes from
 * paginating every selected list's membership and unioning the ids in memory. The cap bounds that
 * sweep: without it, one click on "Get exact count" over a few large lists is an unbounded
 * pagination run against a rate-limited API.
 *
 * Enforced by lfx-v2-campaign-service, which owns the sweep. Kept here because the client renders
 * the refusal as `25,000+`, and that label must name the same number the service capped at.
 */
export const AUDIENCE_UNION_EXACT_CAP = 25_000;

/** Debounce on the list typeahead, so a keystroke is not a HubSpot search. */
export const AUDIENCE_LIST_TYPEAHEAD_DEBOUNCE_MS = 300;

/**
 * Recognised `variant` values for `generate-email-copy`. Currently just the one: a differently
 * styled draft of the same stage's copy (urgency/FOMO-forward structure) instead of the stage's
 * normal copy. Like `stage`, campaign-service treats an unrecognised or absent value as "no
 * variant requested" rather than an error, so this list is for the UI's own selector rather than
 * wire validation.
 */
export const CAMPAIGN_EMAIL_VARIANTS = ['urgency-fomo'] as const;

/**
 * Recognised `segment` values for `generate-email-copy`: narrows which content blocks appear for a
 * named audience within the same stage's copy, orthogonal to `variant` (which restyles the whole
 * draft). Both may be set together, either alone, or neither. Like `stage` and `variant`,
 * campaign-service treats an unrecognised or absent value as "no segment requested" rather than an
 * error, so this list is for the UI's own selector rather than wire validation.
 */
export const CAMPAIGN_EMAIL_SEGMENTS = ['developer', 'business-decision-maker', 'alumni', 'prospect'] as const;

/**
 * The selector's visible label per segment.
 *
 * Keyed on `CampaignEmailSegment` rather than on a re-spelled literal union so this map cannot
 * drift from the type `CAMPAIGN_EMAIL_SEGMENTS` derives -- a member added to or renamed in the
 * list fails to compile HERE.
 */
export const CAMPAIGN_EMAIL_SEGMENT_LABELS: Readonly<Record<CampaignEmailSegment, string>> = {
  developer: 'Developer',
  'business-decision-maker': 'Business Decision-Maker',
  alumni: 'Alumni (Past Attendee)',
  prospect: 'Prospect (First-Time)',
};

/**
 * Most sponsor logos carried on a brief.
 *
 * Shared rather than helper-local because THREE sites enforce it — the scrape path, the
 * controller's allow-list, and the client preview — and each entry is a server-side image fetch
 * downstream. A cap that lives in one of them can silently diverge from the others, and the
 * preview would then promise a logo the draft drops.
 */
export const MAX_SPONSORS = 10;

/**
 * Longest sponsor name forwarded, in CODE POINTS.
 *
 * Shared for the same reason as MAX_SPONSORS: the controller truncates and the preview must show
 * the truncated form, or the preview promises a name the sent email does not carry. The name
 * reaches a sent email as alt text and is caller-supplied display text with no upstream cap.
 */
export const MAX_SPONSOR_NAME_LENGTH = 100;

/**
 * Longest HubSpot email body (`bodyHtml` / `bodyHtmlB`) the campaign create route will sanitise,
 * in UTF-16 code units.
 *
 * The route has no body validator, so without this the only bound on what reaches
 * `stripResourceLoadingHtml` is express.json's 15 MB limit, and any super-linear step in the
 * sanitiser or its HTML parser is reachable at that size before any upstream or ownership check.
 * The ceiling (131,072 code units) is a resource bound, not a content rule: it sits above the
 * ~102 KB message size at which Gmail starts clipping, so typical campaign bodies fit with room
 * to spare.
 */
export const MAX_HUBSPOT_BODY_HTML_LENGTH = 128 * 1024;

/**
 * The domains the Linux Foundation owns, for links in a generated email body (#3306).
 *
 * A link the event page itself published (CFP, agenda, venue, sponsorship) keeps its `href` when its
 * host is the call-to-action's host or one of these, or a subdomain of either: the event's own site,
 * or LF's. Every other host keeps the link text and loses the `href`, as an unknown host always has.
 */
export const LF_OWNED_EMAIL_LINK_DOMAINS: readonly string[] = ['linuxfoundation.org'];

/**
 * The Privacy Policy address in the PRIVACY / VISIBILITY / QUESTIONS block that campaign-service
 * writes onto every survey participation email (`SurveyDisclosureHTML`).
 *
 * The event page's links are what a body anchor may otherwise point at, and a survey has no event
 * page, so without this the address lost its `href` in the preview and again in the staged draft,
 * and a recipient saw it as plain text. It is an LF-owned address, so `emailLinkDestinations` admits
 * it on the same host rule as any other LF link. The component sends it with the stage request as one
 * of `secondaryLinkUrls`, which the controller judges, so the preview and the draft agree.
 */
export const SURVEY_DISCLOSURE_LINKS: readonly string[] = ['https://linuxfoundation.org/privacy'];

/** At most this many event-page links are vouched for in one email body: all a brief carries (CFP, agenda, venue, sponsorship). */
export const EMAIL_SECONDARY_LINK_LIMIT = 4;

/**
 * At most this many addresses are read from a newsletter issue's notes as the links its body may
 * keep (`extractHttpLinks`). Far above any real issue: the notes are held to
 * `CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS` characters, and an address with its item's words takes
 * well over thirty of them.
 */
export const EMAIL_NOTE_LINK_LIMIT = 100;

/**
 * The most image slots a newsletter issue stages with (`HubSpotCampaignCreateRequest.bodyImages`):
 * campaign-service refuses a longer list (`maxBodyImages` in `internal/dispatch/hubspot_body_images.go`).
 */
export const NEWSLETTER_BODY_IMAGE_LIMIT = 10;

/** What a newsletter's header or image-slot upload says when it fails with no message of the server's own. */
export const NEWSLETTER_IMAGE_UPLOAD_FALLBACK_MESSAGE = 'The image could not be uploaded. Try again.';

/**
 * The file extensions an image link in a newsletter's notes is recognised by, lower-case and
 * without the dot. They are exactly the formats campaign-service can re-host into HubSpot (the
 * decoders registered in `internal/platform/hubspot/files.go`: JPEG, PNG and GIF). WebP, AVIF and
 * SVG are left out on purpose: campaign-service refuses them, so a slot filled with one would keep
 * the previous issue's image instead.
 */
export const NEWSLETTER_IMAGE_LINK_EXTENSIONS: readonly string[] = ['png', 'jpg', 'jpeg', 'gif'];

/**
 * What the Implement step says in place of the header and image controls when the issue is cloned
 * from a newsletter other than the brand's latest. campaign-service reads the header and content
 * images of the latest issue only (`header_image` / `body_images` in `design/audience_builder.go`),
 * so for any other issue there is nothing to show or replace, and the draft keeps that issue's
 * images where they were. `{name}` is the cloned issue's name.
 */
export const NEWSLETTER_IMAGES_LATEST_ONLY_NOTE =
  "Images can be changed when the issue is cloned from the latest issue. This issue keeps {name}'s header and images where they were.";

/**
 * A newsletter header choice that keeps the previous issue's header: what the header control starts
 * at, and what the page stages with when no choice applies (another issue's, or an issue cloned
 * from an older newsletter). Ready, with nothing to preview or send.
 */
export const NEWSLETTER_HEADER_KEEP_CHOICE: Readonly<NewsletterHeaderImageChoice> = Object.freeze({
  mode: 'keep',
  assetId: '',
  imageUrl: '',
  alt: '',
  link: '',
  ready: true,
  previewUrl: '',
  previewName: '',
});

/**
 * The preview's header caption for an issue cloned from a newsletter other than the brand's latest:
 * the header kept is that issue's, named rather than called "the previous issue's". `{name}` is the
 * cloned issue's name.
 */
export const NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION = "{name}'s header is kept";

/** `NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION` when the listing does not name the cloned issue. */
export const NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION_UNNAMED = "The chosen issue's header is kept";

/** The cloned issue's name in `NEWSLETTER_IMAGES_LATEST_ONLY_NOTE` when the listing does not name it. */
export const NEWSLETTER_IMAGES_UNNAMED_TEMPLATE = 'the chosen issue';

/**
 * What creating a newsletter answers when its stored brief could not be read to confirm it is a
 * newsletter, while the request carries newsletter-only settings (content images, or the
 * `deliveryType: 'newsletter'` hint). Nothing is created, so a retry is safe.
 */
export const NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE = 'This issue could not be confirmed as a newsletter, so nothing was created. Try again in a moment.';

/** The error code of `NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE`'s 503. */
export const NEWSLETTER_BRIEF_UNCONFIRMED_CODE = 'NEWSLETTER_BRIEF_UNCONFIRMED';

/**
 * The inline-style properties a generated email body may keep (#3306). campaign-service styles every
 * generated section inline (`internal/service/email_body_style.go`), because mail clients drop most
 * other CSS, so stripping `style` previewed and staged the email unstyled. Only typography, colour,
 * alignment, spacing, borders and widths are kept. THIS LIST is the control: none of these properties
 * takes a `<url>` or `<image>`, so none can load a resource, and none positions an element.
 * `EMAIL_BODY_STYLE_VALUE_PATTERN` is defence in depth on top, and the margins are further held to
 * non-negative values (`EMAIL_BODY_MARGIN_VALUE_PATTERN`) so a block cannot be pulled up over the copy
 * above it.
 */
export const EMAIL_BODY_ALLOWED_STYLE_PROPERTIES: readonly string[] = [
  'color',
  'background-color',
  'font',
  'font-family',
  'font-size',
  'font-style',
  'font-variant',
  'font-weight',
  'text-align',
  'text-decoration',
  'line-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-style',
  'border-width',
  'border-radius',
  'border-collapse',
  'width',
  'max-width',
];

/**
 * A kept style declaration's VALUE must not contain any of these (#3306). Defence in depth behind the
 * property allow-list, which is the actual control: `url(`, `image(`, `image-set(` load a resource,
 * `expression(` and `behavior` run code in old engines, `javascript:` is a script URL, `@import` pulls in
 * a stylesheet, `position` is refused in a value as well as a property, and a backslash is refused
 * outright because a CSS escape (`u\72 l(`) would spell any of the others past a substring match.
 */
export const EMAIL_BODY_STYLE_VALUE_PATTERN = /^(?!.*(?:url\s*\(|image(?:-set)?\s*\(|expression\s*\(|@import|behavior|javascript:|position|\\)).*$/i;

/**
 * The margins additionally refuse any `-` and any `(` (#3306), so a block cannot be pulled up or
 * sideways over the copy around it. Refusing the characters, not particular forms, is what closes it:
 * a negative length (`-20px`) and every CSS math function (`calc(`, `min(`, `max(`, `clamp(`, which can
 * compute a negative from `0px - (100vh)`) both need one of them, and a legitimate margin needs neither.
 */
export const EMAIL_BODY_MARGIN_VALUE_PATTERN = /^[^()-]*$/;

/**
 * The exact hosts whose hero image the email preview may LOAD in the operator's browser. Every
 * other host is named, never loaded. Exact hosts, not the `linuxfoundation.org` zone: LFX One and
 * the SSO host sit under that zone, so a zone-wide rule let a scraped page point the preview at a
 * same-site, cookie-carrying GET such as the app's own `/logout`.
 */
export const EMAIL_HERO_PREVIEW_HOSTS: ReadonlySet<string> = new Set(['linuxfoundation.org', 'www.linuxfoundation.org', 'events.linuxfoundation.org']);

/** The image file extensions the hero preview may load; matched on the URL path, case-insensitively. */
export const EMAIL_HERO_PREVIEW_IMAGE_PATH = /\.(?:png|jpe?g|gif|webp|svg)$/i;

/** HubSpot's app hosts (`app.hubspot.com`, regional `app-eu1.hubspot.com`): where a staged draft link may point. */
export const HUBSPOT_APP_HOST_PATTERN = /^app(?:-[a-z0-9]+)?\.hubspot\.com$/;

/**
 * The hosts HubSpot serves a portal's files from (`*.hubspotusercontent-na1.net`, `f.hubspotusercontent10.net`,
 * `cdn2.hubspot.net`, a portal's `*.hs-sites.com`): where a sent email's header image lives, and so the one class of
 * image URL the newsletter header control lets the operator's browser load as a thumbnail. Any other host is named,
 * never fetched, for the reason `emailHeroImageHost` on the Campaigns page gives.
 */
export const HUBSPOT_CONTENT_HOST_PATTERN = /^(?:[a-z0-9-]+\.)+(?:hubspotusercontent(?:-[a-z0-9]+|[0-9]+)?\.net|hubspot\.net|hubspot\.com|hs-sites\.com)$/;

/**
 * The most list ids one audience-builder request may carry per array (include, suppression,
 * exclude). campaign-service's own bound for every one of those arrays (attach-existing includes
 * and suppressions, compose-master exclusions, QA send suppressions); a narrower one here refused
 * sends the service records. The BFF refuses more; the Audience tab checks the same bound before
 * offering an action.
 */
export const AUDIENCE_ATTACH_MAX_LIST_IDS = 200;

/**
 * The most include and suppression lists one attach-existing may name together. campaign-service
 * reads every one back from HubSpot with its own call, so it caps the two arrays together as well
 * as each alone; without the same check here such an attach only failed upstream.
 */
export const AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS = 200;

/** The most list ids campaign-service's preview-count unions in one request (a 400 past it). */
export const AUDIENCE_PREVIEW_MAX_LIST_IDS = 50;

/**
 * How many lists one describe request may carry: campaign-service's `list_ids` MaxLength. Each id
 * is a HubSpot read plus the lookups its rules need, so the bound is a fan-out budget.
 */
export const AUDIENCE_DESCRIBE_MAX_LIST_IDS = 25;

/**
 * How long the Audience tab waits after the selection last changed before asking what the newly
 * selected lists mean. Ticking several lists in a row is one request, not one per tick.
 */
export const AUDIENCE_DESCRIBE_DEBOUNCE_MS = 400;

/**
 * HubSpot's processingType in the words HubSpot's own UI uses: a DYNAMIC list is an "active" list
 * whose members change as contacts start or stop matching its rules.
 */
export const AUDIENCE_LIST_PROCESSING_TYPE_LABELS: Readonly<Record<string, string>> = {
  DYNAMIC: 'Active list',
  MANUAL: 'Static list',
  SNAPSHOT: 'Snapshot list',
};

/** The longest `inclusionSummary` the BFF accepts on an attach; it is stored on the audience row. */
export const AUDIENCE_INCLUSION_SUMMARY_MAX_LENGTH = 2_000;

/** The longest current-registrants edition name campaign-service accepts (its `MaxLength`). */
export const AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH = 200;

/**
 * An edition's year: a 19xx/20xx run of exactly four digits bounded by NON-digits, campaign-service's
 * `RegistrantsEditionOK` rule. A word boundary missed "Summit2026", hiding its registrants row and
 * appending a second year to the name. No `g` flag, so `test`/`exec` carry no state between calls.
 */
export const AUDIENCE_EDITION_YEAR_PATTERN = /(?<!\d)(?:19|20)\d{2}(?!\d)/;

/**
 * The longest explicit custom list name campaign-service accepts: HubSpot's list-search limit. A
 * longer one is a 400, never cut, so the builder and the BFF hold to it too.
 */
export const AUDIENCE_CUSTOM_LIST_NAME_MAX_LENGTH = 200;

/** The BFF's refusal for a `currentRegistrantsEvent` that is not a string or is too long. */
export const AUDIENCE_REGISTRANTS_EVENT_MESSAGE = `currentRegistrantsEvent must be a string of at most ${AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH} characters when provided`;
/** At most this many further editions (`currentRegistrantsEvents`) per request, the upstream cap. */
export const AUDIENCE_REGISTRANTS_EVENTS_MAX = 20;
export const AUDIENCE_REGISTRANTS_EVENTS_MESSAGE = `currentRegistrantsEvents must be an array of at most ${AUDIENCE_REGISTRANTS_EVENTS_MAX} edition names of at most ${AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH} characters each`;

/**
 * The name prefix of the project's standing standard suppression list, which every email in the
 * project reuses: the UI must never call it an orphan to delete.
 */
export const AUDIENCE_STANDARD_SUPPRESSION_NAME_PREFIX = 'LFX Standard Suppressions - ';

/**
 * The review step's key for the standard suppression rows shown as one chip. The grid treats them
 * as one entry, so removing one from the review removes the group, never a single standard row.
 */
export const AUDIENCE_STANDARD_SUPPRESSION_GROUP_KEY = 'group:standard';

/**
 * Resource bounds on the Google creative and bidding strings the create route normalises.
 *
 * The same hazard `MAX_HUBSPOT_BODY_HTML_LENGTH` answers, reached through the other half of the same
 * handler: the route has no body validator, so a 15 MB body of two hundred thousand headline strings
 * is filtered, trimmed and re-allocated before any upstream or ownership check runs.
 *
 * Deliberately FAR above anything legitimate, because these are resource bounds and not content
 * rules — every width and count in `GOOGLE_CREATIVE_FIELD_SPECS` is the upstream client's preflight
 * to enforce, and this layer stays shape-only. Neither Google geo list is bounded here: their caps
 * are 500 each, so they take their own {@link MAX_GOOGLE_GEO_LIST_ENTRIES}. Every list this one does bound
 * has an upstream cap of at most 100 (the widest is `conversionActions`,
 * {@link GOOGLE_ADS_MAX_CONVERSION_ACTIONS}; the widest creative list holds 20), and the widest text
 * field is 256 characters (`assetGroupName`), so a list at its cap or a field at its width is never
 * refused here.
 */
export const MAX_GOOGLE_CREATIVE_LIST_ENTRIES = 100;
export const MAX_GOOGLE_CREATIVE_FIELD_LENGTH = 2048;

/**
 * The same resource bound for the targeted and excluded Google geo lists, the two lists on the
 * create route whose upstream caps ({@link GOOGLE_ADS_MAX_GEO_TARGETS} and
 * {@link GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS}, 500 each) are wider than
 * {@link MAX_GOOGLE_CREATIVE_LIST_ENTRIES}.
 *
 * Its own constant rather than a raised shared one, so the hundred-entry ceiling on every creative,
 * extension and criteria list stays where it is. Four times the wider cap, so a list at or a little past
 * it reaches the named cap refusal an operator can act on ("accepts at most 500 excluded
 * locations") instead of this generic one, while a pathological body is still stopped before
 * `createConfigEnvelope` walks it. Upstream counts the list BEFORE de-duplication, so no list longer
 * than the cap is one upstream accepts, and this bound can never refuse a create upstream would take.
 */
export const MAX_GOOGLE_GEO_LIST_ENTRIES = 4 * Math.max(GOOGLE_ADS_MAX_GEO_TARGETS, GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS);

/**
 * The same resource bound for a list nested INSIDE a list entry, where the widest legitimate list
 * is not the one a cap names.
 *
 * `structuredSnippets[].values` is the only such list today, and upstream puts no cap on its raw
 * length at all: `validateStructuredSnippets` skips blanks and collapses case-folded repeats
 * BEFORE counting, so its 3..10 bound is on DISTINCT values
 * ({@link GOOGLE_ADS_MIN_SNIPPET_VALUES}, {@link GOOGLE_ADS_MAX_SNIPPET_VALUES}) and a hundred
 * lines of `Alpha` / `Beta` / `Gamma` is a valid three-value snippet. The Implementation tab
 * stores what the operator typed rather than the collapsed list, so a duplicate-heavy paste
 * reaches the BFF at its raw length — which is why the 100 above, sized against lists whose caps
 * are at most 100, would refuse a create upstream would have accepted.
 *
 * Far above any paste an operator produces, so the invariant the bound above states — a resource
 * ceiling never refuses what upstream accepts — holds here too, while a pathological body is still
 * stopped before `createConfigEnvelope` walks it. Only the one field named above is measured against
 * it. The other nested LISTS are `additionalSearchAds[].headlines` and `.descriptions` (#4991), each a
 * `[]string` upstream: they are bounded at {@link MAX_GOOGLE_CREATIVE_LIST_ENTRIES}, far above the
 * 15 headlines and 4 descriptions one ad takes, so that bound refuses nothing upstream accepts. Every
 * other nested name upstream decodes as a plain `string`, so an array under one of those is a body
 * upstream refuses outright and has no over-refusal to relax.
 */
export const MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES = 1000;

/**
 * The ceiling on nested entries SUMMED across one list, because per-list ceilings multiply: the
 * outer list is bounded at {@link MAX_GOOGLE_CREATIVE_LIST_ENTRIES}, so the bound above on its own
 * would admit a hundred thousand nested strings for the normalisers to trim and re-allocate one at
 * a time — the hazard the flat ceiling above names, back at the same order of magnitude.
 *
 * Derived rather than chosen, so it cannot refuse what upstream accepts: `validateStructuredSnippets`
 * refuses more than {@link GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS} snippets on the RAW `len()`, before it
 * reads a single one, so no body upstream accepts can carry more than that many snippets — and with
 * each snippet's values bounded above, this product is the most nested entries such a body can hold.
 * A smaller round number would not be: three snippets of a thousand-line duplicate-heavy paste is a
 * create upstream takes, and a bound of a few thousand would refuse it, which is the very
 * over-refusal this file exists to prevent.
 */
export const MAX_GOOGLE_CREATIVE_NESTED_LIST_TOTAL = MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES * GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS;

/**
 * The Google channels this application can ask campaign-service to create, in the order the
 * Implementation tab offers them. Each maps one-to-one onto `googleAdsConfig.channel` upstream
 * (`internal/dispatch/googleads.go`).
 *
 * Exactly ONE may be selected per create today. The BFF emits a single `googleAdsConfig`
 * carrying a single `channel`, so a second selection would be dispatched as one campaign with
 * the other silently dropped — along with its share of the budget. `createCampaigns` refuses the
 * pair rather than letting that look like success.
 */
export const GOOGLE_CAMPAIGN_CHANNELS = ['search', 'demand-gen', 'performance-max', 'video', 'display'] as const;

/**
 * Display names for the Google channels, for error messages and form controls.
 *
 * Google's own product names, not the wire values: a user who reads "performance-max cannot be
 * created together with video" has to work out that those are the two boxes they ticked. The
 * refusal in `createCampaigns` and the Implementation tab's labels both read from here so the
 * two never drift apart.
 */
export const GOOGLE_CAMPAIGN_CHANNEL_LABELS = {
  search: 'Search',
  'demand-gen': 'Demand Gen',
  'performance-max': 'Performance Max',
  video: 'Video',
  display: 'Display',
} as const;

/**
 * The `campaign.advertising_channel_type` enum value Google Ads reports for each of our channels.
 *
 * GAQL names the channel with Google's own enum, not our wire value, so a monitoring query cannot
 * reuse {@link GOOGLE_CAMPAIGN_CHANNELS} directly. Every value here is mirrored from the
 * `advertisingChannel*` constants in campaign-service's `internal/platform/googleads` package
 * (`campaign.go`, `demandgen.go`, `pmax.go`, `video.go`, `display.go`) — the same literals it
 * sends on create — so a campaign this application created is guaranteed to match the filter that
 * reads it back.
 *
 * Keyed by channel rather than written inline so the create side and the read side cannot drift:
 * a channel added to `GOOGLE_CAMPAIGN_CHANNELS` without an entry here fails to compile.
 */
export const GOOGLE_ADS_CHANNEL_TYPE_ENUMS = {
  search: 'SEARCH',
  'demand-gen': 'DEMAND_GEN',
  'performance-max': 'PERFORMANCE_MAX',
  video: 'VIDEO',
  display: 'DISPLAY',
} as const satisfies Record<(typeof GOOGLE_CAMPAIGN_CHANNELS)[number], string>;

/**
 * The Google channels gated behind `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CHANNELS`.
 *
 * `search` needs no flag — it is the dispatcher's default. `demand-gen` has carried its own flag
 * since LFXV2-3257 and keeps it, so enabling the three newer channels cannot silently enable
 * Demand Gen on a deployment that was not ready for it.
 */
export const GOOGLE_CAMPAIGN_CHANNELS_REQUIRING_FLAG = ['performance-max', 'video', 'display'] as const;

/**
 * The Google criteria and ad extension fields that only the campaign-service create path reads,
 * each with the name the operator knows it by.
 *
 * With the cutover dark the legacy creator (`campaign-proxy.service.ts`) serves the create, and it
 * reads `geoTargets`, `keywords`, `headlines` and `descriptions` and nothing else Google-specific.
 * Every field here would be dropped there while the create reports success, so the BFF refuses a
 * non-empty one by name instead (#3692, and #3568 for the bidding plan and creative). `geoTargets` postal-code ids and `proximityTargets` have
 * their own refusal (`canCreateWithFinerGoogleGeo`), as do `audienceSegments` and `campaignAudienceSegments`
 * (`canCreateWithAudienceSegments`).
 *
 * In `validateGeoPlan`, `validateCriteriaPlan` then `validateAssetPlan` order, so a request
 * carrying several is refused by the one upstream would have judged first.
 */
export const GOOGLE_CUTOVER_ONLY_CREATE_FIELDS = [
  { field: 'excludedGeoTargets', label: 'excluded locations' },
  { field: 'languages', label: 'languages' },
  { field: 'adSchedules', label: 'ad schedules' },
  { field: 'deviceBidModifiers', label: 'device bid modifiers' },
  { field: 'excludedAgeRanges', label: 'excluded age ranges' },
  { field: 'excludedGenders', label: 'excluded genders' },
  // The ad-group demographics (linuxfoundation/lfx-v2-campaign-service#473, #497, #499), judged right
  // after the criteria plan upstream. `displayDemographics` is an object: it counts when one of its
  // lists is non-empty or not a list (`unservedGoogleCriteriaField`).
  { field: 'excludedIncomeRanges', label: 'excluded income ranges' },
  { field: 'excludedParentalStatuses', label: 'excluded parental statuses' },
  { field: 'observedDemographics', label: 'observed demographics' },
  { field: 'displayDemographics', label: 'demographic targeting' },
  { field: 'sitelinks', label: 'sitelinks' },
  { field: 'callouts', label: 'callouts' },
  { field: 'structuredSnippets', label: 'structured snippets' },
  { field: 'callExtensions', label: 'call extensions' },
  { field: 'promotions', label: 'promotions' },
  { field: 'prices', label: 'price extensions' },
  { field: 'leadForms', label: 'lead forms' },
  // The Performance Max asset group's search themes (linuxfoundation/lfx-v2-campaign-service#461), judged after the extensions upstream.
  { field: 'performanceMaxSearchThemes', label: 'Performance Max search themes' },
  // The asset group's audience signal (#5262), judged after the themes by the same validator upstream.
  { field: 'performanceMaxAudienceSignal', label: 'Performance Max audience signal' },
  // The Search ad group's further ads, every ad's display paths, the create-time negatives and the
  // Search partners opt-in (#4991): the legacy creator builds one ad from `headlines`/`descriptions`
  // on Google Search alone, and nothing else.
  { field: 'path1', label: 'display path 1' },
  { field: 'path2', label: 'display path 2' },
  { field: 'additionalSearchAds', label: 'additional search ads' },
  { field: 'negativeKeywords', label: 'negative keywords' },
  // The account's shared negative keyword lists (#6837), attached on the Search cascade alone.
  { field: 'sharedNegativeKeywordLists', label: 'shared negative keyword lists' },
  // `false` asks for nothing (Google Search only), like an empty list: see `unservedGoogleCriteriaField`.
  { field: 'searchPartners', label: 'Search partners' },
  // The first ad's pinned headlines and descriptions (G11, linuxfoundation/lfx-v2-campaign-service#872).
  { field: 'headlinePins', label: 'pinned headlines' },
  { field: 'descriptionPins', label: 'pinned descriptions' },
  // The countdown-to-the-event headline (G12, linuxfoundation/lfx-v2-campaign-service#916).
  { field: 'headlineCountdown', label: 'countdown headline' },
  // Display optimized targeting and Performance Max final URL expansion (#7421, cs#843): `false` asks for nothing.
  { field: 'displayOptimizedTargeting', label: 'optimized targeting' },
  { field: 'performanceMaxFinalUrlExpansion', label: 'final URL expansion' },
  // Display placement exclusions (#462), judged in `validateDisplayTargeting`.
  { field: 'excludedPlacements', label: 'placement exclusions' },
  // The bidding plan and the per-channel creative (#3568), judged by what the cutover's own
  // normalizers would SEND rather than by presence: `googleBidding` drops a blank strategy, a zero
  // or non-numeric bid and blank conversion actions, and `googleCreative` drops a creative whose
  // every field trims to nothing. A value campaign-service would never receive is not a request
  // the legacy creator fails, so refusing it would be over-refusal. The exception is a raw value the
  // cutover's own refusals name though the normalizers drop it (a malformed `demandGenDemographics`, or
  // an ad group or ad list that is not a list): that one counts (`unservedGoogleCriteriaField`).
  { field: 'biddingStrategy', label: 'bidding strategy', normalized: true },
  { field: 'cpcBid', label: 'max CPC bid', normalized: true },
  { field: 'targetCpa', label: 'target CPA', normalized: true },
  { field: 'targetRoas', label: 'target ROAS', normalized: true },
  { field: 'conversionActions', label: 'conversion actions', normalized: true },
  { field: 'demandGenCreative', label: 'Demand Gen creative', normalized: true },
  { field: 'demandGenVideoCreative', label: 'Demand Gen video ad', normalized: true },
  { field: 'demandGenAds', label: 'Demand Gen ads', normalized: true },
  { field: 'demandGenAdGroups', label: 'Demand Gen ad groups', normalized: true },
  { field: 'demandGenAudience', label: 'Demand Gen audience', normalized: true },
  // The single Demand Gen ad group's demographic Audience (linuxfoundation/lfx-v2-campaign-service#498).
  // A named group's own demographics (#518) ride inside `demandGenAdGroups`, which counts already.
  { field: 'demandGenDemographics', label: 'Demand Gen demographics', normalized: true },
  { field: 'performanceMaxCreative', label: 'Performance Max creative', normalized: true },
  { field: 'displayCreative', label: 'Display creative', normalized: true },
  { field: 'displayAdGroups', label: 'Display ad groups', normalized: true },
  // The Search campaign's assets (#5262), which campaign-service judges after the creatives
  // (`validateSearchAssets`).
  { field: 'searchAssets', label: 'Search images, logo and business name', normalized: true },
  // The Display audiences outside the named groups (#5262), counted when `googleDisplayAudiences` would send a list.
  { field: 'displayAudiences', label: 'Display audiences', normalized: true },
  // Each keyword's own bid (G8, #872). The legacy creator reads `keywords` but not `cpcBid` in them, so
  // the list counts only when a keyword carries a bid the cutover would send (`googleBidAmount`).
  { field: 'keywords', label: 'keyword bids', normalized: true },
] as const satisfies readonly { field: keyof CampaignCreateRequest; label: string; normalized?: true }[];

/**
 * Whether this application offers Video as a CREATABLE channel.
 *
 * `false` — and not because of a deployment flag or a gap on our side. The Google Ads API has no
 * call that creates a Video campaign at all: campaign-service's `CreateVideoCampaign` returns the
 * `ErrVideoCreateUnsupported` sentinel in its FIRST statement, before any request is sent, so a
 * `video` create can only ever come back as a refusal. No flag anywhere can make it succeed.
 *
 * The rest of the channel exists upstream in campaign-service — fetching, adoption of a campaign
 * built by hand in Google Ads, the activation gate — which is why `video` keeps its place in
 * {@link GOOGLE_CAMPAIGN_CHANNELS}, its label, its name token and its form control. None of that
 * is reachable from LFX One today: there is no adoption route or screen here, so a Video campaign
 * built by hand cannot be brought under management from this product. The monitoring GAQL in
 * `campaign-metrics.service.ts` does now ask for every channel type including VIDEO, so such a
 * campaign is at least reported on — but being listed in Monitoring is not adoption, and a user
 * must be told nothing about those upstream capabilities until this application exposes them.
 *
 * Flipping this to `true` is the whole change on the day Google ships the API.
 */
export const GOOGLE_VIDEO_CREATE_SUPPORTED = false;

/**
 * What the Implementation tab tells a user who finds the Video box greyed out.
 *
 * Named rather than hidden: the three capability-gated channels above DISAPPEAR when a deployment
 * cannot serve them, because a disabled box there would advertise something the deployment might
 * genuinely gain later and invites a support question nobody can answer. This one is the opposite
 * case — the limitation is Google's, it is permanent until Google changes it, and a user who sees
 * Search, Performance Max and Display but no Video has no way to learn why. Saying so costs one
 * line and closes the question.
 *
 * It states the limitation and points at the system that can do the thing. It deliberately does
 * NOT promise that a Video campaign built in Google Ads can then be adopted, reported on or
 * optimized here — see {@link GOOGLE_VIDEO_CREATE_SUPPORTED} for why none of that is reachable
 * from this application. A refusal message is a claim about what this product will do; extend it
 * only when the code behind each clause exists at this surface.
 */
export const GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON = 'The Google Ads API cannot create Video campaigns. Build the campaign directly in Google Ads.';

/**
 * The region segment of a campaign name, by the event's country (#6508). The marketing team's reporting
 * groups by region, so a name carries `EMEA` rather than `ES`. A country not listed is `Global`. Moved
 * here from the legacy create path's name builder so both create paths and the preview agree.
 */
export const CAMPAIGN_NAME_REGION_BY_COUNTRY: Readonly<Record<string, string>> = {
  US: 'NA',
  CA: 'NA',
  MX: 'NA',
  GB: 'EMEA',
  DE: 'EMEA',
  FR: 'EMEA',
  NL: 'EMEA',
  SE: 'EMEA',
  CH: 'EMEA',
  ES: 'EMEA',
  IT: 'EMEA',
  AT: 'EMEA',
  BE: 'EMEA',
  IL: 'EMEA',
  IN: 'India',
  JP: 'Japan',
  KR: 'APAC',
  SG: 'APAC',
  AU: 'APAC',
  CN: 'APAC',
  BR: 'LATAM',
};

/**
 * The Region segment of the names campaign-service composes for Reddit, Meta and LinkedIn campaigns (#7303), by ISO
 * 3166-1 alpha-2 code. A copy of campaign-service's `internal/platform/nameregion/nameregion.go` table, row for row and
 * in its order, so the Reddit name the Implement tab previews is the one campaign-service creates. Not
 * {@link CAMPAIGN_NAME_REGION_BY_COUNTRY}: that is Google's convention, which lists fewer countries and names Japan
 * `Japan` where this table says `APAC`. A code not listed is passed over ({@link campaignPlatformNameRegion}).
 */
export const CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY: Readonly<Record<string, string>> = {
  US: 'NA',
  CA: 'NA',
  MX: 'NA',
  CR: 'NA',
  PA: 'NA',
  BR: 'LATAM',
  AR: 'LATAM',
  CL: 'LATAM',
  CO: 'LATAM',
  PE: 'LATAM',
  UY: 'LATAM',
  GB: 'EMEA',
  DE: 'EMEA',
  FR: 'EMEA',
  NL: 'EMEA',
  SE: 'EMEA',
  CH: 'EMEA',
  IE: 'EMEA',
  ES: 'EMEA',
  IT: 'EMEA',
  AT: 'EMEA',
  FI: 'EMEA',
  NO: 'EMEA',
  DK: 'EMEA',
  BE: 'EMEA',
  PL: 'EMEA',
  CZ: 'EMEA',
  PT: 'EMEA',
  GR: 'EMEA',
  HU: 'EMEA',
  RO: 'EMEA',
  BG: 'EMEA',
  HR: 'EMEA',
  SI: 'EMEA',
  SK: 'EMEA',
  LT: 'EMEA',
  LV: 'EMEA',
  EE: 'EMEA',
  LU: 'EMEA',
  IS: 'EMEA',
  MT: 'EMEA',
  CY: 'EMEA',
  RS: 'EMEA',
  UA: 'EMEA',
  IL: 'EMEA',
  AE: 'EMEA',
  SA: 'EMEA',
  QA: 'EMEA',
  TR: 'EMEA',
  JO: 'EMEA',
  ZA: 'EMEA',
  NG: 'EMEA',
  KE: 'EMEA',
  EG: 'EMEA',
  MA: 'EMEA',
  GH: 'EMEA',
  IN: 'India',
  PK: 'APAC',
  BD: 'APAC',
  LK: 'APAC',
  JP: 'APAC',
  KR: 'APAC',
  CN: 'APAC',
  TW: 'APAC',
  HK: 'APAC',
  SG: 'APAC',
  AU: 'APAC',
  NZ: 'APAC',
  MY: 'APAC',
  TH: 'APAC',
  ID: 'APAC',
  PH: 'APAC',
  VN: 'APAC',
};

/** The Region segment campaign-service names a campaign with when none of its countries is listed (`nameregion.Global`). */
export const CAMPAIGN_PLATFORM_NAME_REGION_GLOBAL = 'Global';

/**
 * The longest Reddit campaign name campaign-service sends, in characters (`redditMaxNameRunes`, client.go). A longer
 * composed name is refused before anything is created.
 */
export const REDDIT_CAMPAIGN_NAME_MAX_LENGTH = 200;

/**
 * The channel token the generated campaign NAME carries, per Google channel.
 *
 * Deliberately not `GOOGLE_CAMPAIGN_CHANNEL_LABELS`. These strings go into the pipe-delimited
 * campaign name the marketing team reads and filters on in Google Ads, where `demand-gen` has
 * always appeared as `DG Display` — a convention that predates this map and must not drift just
 * because a nicer product name exists. A name is also written once and then lives in reporting
 * for the life of the campaign, so renaming a token later splits a campaign's history in two.
 *
 * A selection of two or more channels gets one name per channel (`googleCampaignConventionName`, #6508).
 */
export const GOOGLE_CAMPAIGN_NAME_TOKENS = {
  search: 'Search',
  'demand-gen': 'DG Display',
  'performance-max': 'PMax',
  video: 'Video',
  display: 'Display',
} as const;

/**
 * The Google channels the Optimize tab's "Display / Demand Gen Campaign Performance" table lists (#7379), read
 * from the campaign name's channel token (`GOOGLE_CAMPAIGN_NAME_TOKENS`). Performance Max, Video and Search
 * are left out, and so is a name outside the convention, whose channel nobody can tell.
 */
export const GOOGLE_DISPLAY_TABLE_CHANNELS: ReadonlySet<GoogleCampaignChannel> = new Set<GoogleCampaignChannel>(['demand-gen', 'display']);

/**
 * The closing row of a Google keyword CSV export when the read returned only the top keywords
 * (`KeywordMetricsResponse.truncated === true`, #7382), so the file never reads as the full report.
 */
export const GOOGLE_KEYWORD_CSV_PARTIAL_NOTE =
  'Partial export: Google Ads returned only the top keywords by impressions for this window, so these rows and their totals do not cover every keyword.';

/**
 * The closing row of a Google keyword CSV export when completeness is UNKNOWN (`truncated` absent: the
 * legacy account-wide read, which may be capped and may hold other foundations' keywords), #7382.
 */
export const GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE =
  "Completeness not confirmed: this read could not say whether every keyword was returned, and it covers the whole ad account, which may include other foundations' campaigns.";

/**
 * The legacy Google monitor's advice for the rules whose Search advice is about keywords (#7379). A Display,
 * Demand Gen, Performance Max or Video campaign has no keywords to change, so it gets advice without them.
 */
export const GOOGLE_LEGACY_ACTION_ADVICE: Readonly<Record<GoogleLegacyAdviceRule, GoogleLegacyAdvice>> = {
  limited: {
    search: 'Switch bid strategy to Maximize Clicks, or expand keyword match types to increase eligible auctions',
    nonSearch: 'Raise the bid or the daily budget, or widen the audience and placements to increase eligible auctions',
  },
  underspending: {
    search: 'Broaden targeting (locations, audiences), add broad match keywords, or increase bids to win more auctions',
    nonSearch: 'Broaden targeting (locations, audiences, placements) or increase bids to win more auctions',
  },
  high_cpc: {
    search: 'Switch to a Target CPA or Maximize Clicks bid strategy, add long-tail keywords with lower competition',
    nonSearch: 'Switch to a Target CPA or Maximize Clicks bid strategy, or widen the audience so each click costs less',
  },
};

/** The tailwind classes of a Google status badge (#7398), by tone. */
export const GOOGLE_STATUS_TONE_CLASSES: Readonly<Record<GoogleStatusTone, string>> = {
  good: 'bg-green-50 text-green-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-red-50 text-red-700',
  neutral: 'bg-gray-100 text-gray-600',
};

/**
 * How Google's `campaign.primary_status` reads on a Monitor row (#7398). UNSPECIFIED and UNKNOWN are not a
 * verdict on the campaign, so they get no badge, as an absent status does not.
 */
export const GOOGLE_PRIMARY_STATUS_BADGES: Readonly<Partial<Record<GooglePrimaryStatus, { label: string; tone: GoogleStatusTone }>>> = {
  ELIGIBLE: { label: 'Eligible', tone: 'good' },
  LIMITED: { label: 'Limited', tone: 'warn' },
  LEARNING: { label: 'Learning', tone: 'neutral' },
  PENDING: { label: 'Pending', tone: 'neutral' },
  PAUSED: { label: 'Paused', tone: 'neutral' },
  ENDED: { label: 'Ended', tone: 'neutral' },
  REMOVED: { label: 'Removed', tone: 'neutral' },
  MISCONFIGURED: { label: 'Misconfigured', tone: 'bad' },
  NOT_ELIGIBLE: { label: 'Not eligible', tone: 'bad' },
};

/** How an ad's policy approval reads in the Ad Strength panel (#7398). UNSPECIFIED and UNKNOWN say nothing. */
export const GOOGLE_AD_APPROVAL_LABELS: Readonly<Partial<Record<GoogleAdApprovalStatus, { label: string; tone: GoogleStatusTone }>>> = {
  APPROVED: { label: 'Approved', tone: 'good' },
  APPROVED_LIMITED: { label: 'Approved (limited)', tone: 'warn' },
  AREA_OF_INTEREST_ONLY: { label: 'Approved (area of interest only)', tone: 'warn' },
  DISAPPROVED: { label: 'Disapproved', tone: 'bad' },
};

/** The `CampaignPrimaryStatusReason` Google gives a campaign with at least one disapproved ad (#7398). */
export const GOOGLE_DISAPPROVED_ADS_REASON = 'HAS_ADS_DISAPPROVED';

/** Google's markers for a capped impression share (#7398): a won share under 10%, a lost share over 90%. */
export const GOOGLE_IMPRESSION_SHARE_FLOOR = 0.0999;
export const GOOGLE_LOST_IMPRESSION_SHARE_CEILING = 0.9001;

/** Primary statuses of a Google campaign that is not serving anyway, so a disapproved ad on it is no action item (#7398). */
export const GOOGLE_NOT_SERVING_PRIMARY_STATUSES: ReadonlySet<string> = new Set(['PAUSED', 'REMOVED', 'ENDED']);

/** How campaign-service's Google "limited by Google" action item begins (lfx-v2-campaign-service rules/monitor_google.go). */
export const GOOGLE_LIMITED_ITEM_ISSUE_PREFIX = 'Campaign limited by Google';

/** The Optimize action item for a Google campaign with a disapproved ad (#7398). */
export const GOOGLE_DISAPPROVED_ADS_ACTION_ITEM = {
  issue: 'Google disapproved at least one ad in this campaign, so that ad does not serve',
  action:
    "Open the campaign's ads in Google Ads, read the policy reason on the disapproved ad, then fix and resubmit it or appeal. Check Ad Strength on Implement lists each ad's approval.",
} as const;

/**
 * The Targeting segment of a Google convention campaign name (#7193): the marketing naming doc's list,
 * `Prospecting | Retargeting | Other`, plus `Intent` (#7198), which marketing uses for a campaign that
 * both prospects and retargets. Chosen on the Google create. Prospecting is the default, because it is
 * what an event campaign does unless told otherwise.
 */
export const GOOGLE_CAMPAIGN_TARGETINGS = ['prospecting', 'retargeting', 'intent', 'other'] as const;

/** The default Targeting segment (#7193). */
export const GOOGLE_CAMPAIGN_TARGETING_DEFAULT = 'prospecting';

/** Each Targeting choice's label, which is also its name segment (#7193). */
export const GOOGLE_CAMPAIGN_TARGETING_LABELS = {
  prospecting: 'Prospecting',
  retargeting: 'Retargeting',
  intent: 'Intent',
  other: 'Other',
} as const;

/** The Targeting choices as the Implement tab's picker offers them (#7193), in the naming doc's order, Intent before Other (#7198). */
export const GOOGLE_CAMPAIGN_TARGETING_OPTIONS = GOOGLE_CAMPAIGN_TARGETINGS.map((id) => ({ id, label: GOOGLE_CAMPAIGN_TARGETING_LABELS[id] }));

/**
 * The Google channels whose creative this application can COLLECT and send.
 *
 * `search` is here for its campaign assets alone (#5262): the ad images, business logo and business
 * name campaign-service links to a Search campaign under `searchAssets` (lfx-v2-campaign-service#477).
 * Its ad copy is not a creative object — it is the `headlines`/`descriptions`/`keywords` the
 * Implementation tab has always collected, which the BFF sends as top-level `googleAdsConfig` fields.
 * Unlike the other three, every Search asset is optional and a Search campaign serves without any
 * of them, so the empty-shell warning does not apply to it ({@link GOOGLE_CHANNELS_SERVING_WITHOUT_CREATIVE}).
 *
 * `video` is absent for the harder reason: {@link GOOGLE_VIDEO_CREATE_SUPPORTED} is `false`, so no
 * Video campaign is ever created here and there is nothing for a `videoCreative` to attach to.
 * campaign-service declares `videoCreative` and maps it, which is why it is easy to assume the
 * field is reachable — it is not, from this application, and collecting it would build a form whose
 * only possible outcome is `ErrVideoCreateUnsupported`.
 */
export const GOOGLE_CHANNELS_WITH_CREATIVE = ['demand-gen', 'performance-max', 'display', 'search'] as const;

/**
 * Why the image coverage panel reads a Google logo slot as short (#7224): the plan picked images for it, but too few of
 * them are stored as logos for "Use suggested images" to fill it.
 */
export const GOOGLE_LOGO_SLOT_NOT_STORED_REASON =
  'Too few of the images suggested for this slot are stored as logos. Upload a logo into a logo field, or pick one in the form.';

/**
 * campaign-service's asset-plan `slot` for each Google image field, per channel, mapped to the
 * Implement tab's creative control it fills (#4825). An explicit table, not an identity, because the
 * plan's slot is the PLATFORM layer's name: Performance Max uses Google's asset field types
 * (`MARKETING_IMAGE`, `LOGO`, …; `internal/platform/googleads/pmax_creative.go`), and Demand Gen
 * names its portrait shapes `portraitMarketingImages` / `tallPortraitMarketingImages`
 * (`demandgen_creative.go`) where the request carries `portraitImages` / `tallPortraitImages`.
 * Display's and Search's names already match (Search's from `searchImageSlots`, `search_assets.go`).
 * A slot absent here is not applied.
 */
export const GOOGLE_ASSET_PLAN_SLOT_CONTROLS: Readonly<Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], Readonly<Record<string, string>>>> = {
  'performance-max': {
    MARKETING_IMAGE: 'marketingImages',
    SQUARE_MARKETING_IMAGE: 'squareMarketingImages',
    PORTRAIT_MARKETING_IMAGE: 'portraitImages',
    LOGO: 'logoImages',
    LANDSCAPE_LOGO: 'landscapeLogoImages',
  },
  'demand-gen': {
    marketingImages: 'marketingImages',
    squareMarketingImages: 'squareMarketingImages',
    portraitMarketingImages: 'portraitImages',
    tallPortraitMarketingImages: 'tallPortraitImages',
    logoImages: 'logoImages',
  },
  display: {
    marketingImages: 'marketingImages',
    squareMarketingImages: 'squareMarketingImages',
    logoImages: 'logoImages',
    squareLogoImages: 'squareLogoImages',
  },
  search: {
    adImages: 'adImages',
    landscapeAdImages: 'landscapeAdImages',
    businessLogoImages: 'businessLogoImages',
  },
};

/**
 * The Google image controls that hold a logo (#6839): the fields campaign-service's logo slots fill — Performance Max
 * `LOGO` and `LANDSCAPE_LOGO`, Demand Gen and Display `logoImages`, Display `squareLogoImages`, Search
 * `businessLogoImages` (`internal/platform/googleads/slot_catalog.go`). An upload into one is sent with role `logo`.
 */
export const GOOGLE_LOGO_SLOT_CONTROLS: readonly string[] = ['logoImages', 'landscapeLogoImages', 'squareLogoImages', 'businessLogoImages'];

/**
 * The member `slot_key`s of each Google channel's cross-slot "any of" rule, keyed `platform/CHANNEL`
 * (#4833). campaign-service reports a shortfall on such a rule with no `slot_key` (it spans several
 * slots), so the slot grid needs the members to tell whether the form already satisfies it. Mirrors
 * the `AnyOf` rules in `internal/platform/googleads/slot_catalog.go`: Demand Gen needs a landscape OR
 * a square marketing image; Performance Max has no such rule. Display's entry is for campaign-service
 * releases before lfx-v2-campaign-service#437, which still report Display's pair as an "any of";
 * from that release on Display requires each shape on its own slot and reports no such rule, so the
 * entry is never matched (#4848). A channel absent here has no rule the form can be matched against.
 */
export const GOOGLE_ASSET_PLAN_ANY_OF_SLOT_KEYS: Readonly<Record<string, readonly string[]>> = {
  'google-ads/DEMAND_GEN': ['google-ads/DEMAND_GEN/marketingImages', 'google-ads/DEMAND_GEN/squareMarketingImages'],
  'google-ads/DISPLAY': ['google-ads/DISPLAY/marketingImages', 'google-ads/DISPLAY/squareMarketingImages'],
};

/**
 * The Google channels this application sends call extensions, promotions and prices on — the three
 * extensions upstream takes on Search alone. Sitelinks, callouts and structured snippets have their
 * own fences, {@link GOOGLE_CHANNELS_WITH_SITELINKS} and {@link GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS}.
 *
 * Search only. Upstream's `validateAssetPlan` (`internal/platform/googleads/assets.go`, campaign-service
 * v1.0.31) refuses all three on Demand Gen ("ad extensions other than sitelinks ... are not supported on
 * DEMAND_GEN"), on Display and Video, and on Performance Max ("call extensions, promotions, prices and
 * lead forms are supported on Search campaigns only"), because no probe has confirmed their campaign
 * link there. Every refusal happens at preflight, before the budget mutate, so sending a call extension
 * on a Performance Max create does not produce a campaign without it — it produces no campaign.
 */
export const GOOGLE_CHANNELS_WITH_AD_EXTENSIONS = ['search'] as const;

/**
 * The Google channels this application sends callouts and structured snippets on: Search and
 * Performance Max.
 *
 * Upstream's `validateAssetPlan` (campaign-service v1.0.31) takes both on Performance Max (linuxfoundation/lfx-v2-campaign-service#461),
 * through the same `validateCallouts` and `validateStructuredSnippets` rules as Search and the same
 * `createCampaignAssets` link, which attaches each asset to the CAMPAIGN (a `campaignAsset`), not to
 * the asset group. It refuses both on Demand Gen, Display and Video.
 *
 * Its own list because upstream fences these two apart from calls, promotions and prices
 * ({@link GOOGLE_CHANNELS_WITH_AD_EXTENSIONS}), which it still refuses on Performance Max.
 */
export const GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS = ['search', 'performance-max'] as const;

/**
 * The Google channels this application sends sitelink extensions on: Search, Demand Gen and
 * Performance Max.
 *
 * Upstream's `validateAssetPlan` (`internal/platform/googleads/assets.go`, campaign-service v1.0.31)
 * accepts sitelinks alone on Demand Gen (linuxfoundation/lfx-v2-campaign-service#474): the live KubeCon NA 2026 Demand Gen campaigns carry
 * them, and a `validateOnly` probe accepted the asset and its SITELINK campaign link. It accepts them
 * on Performance Max beside callouts and structured snippets (linuxfoundation/lfx-v2-campaign-service#461). Every channel's sitelinks go
 * through the same `validateSitelinks` rules (cap, text and description widths, both description
 * lines or neither, final URL) and the same `createCampaignAssets` campaign link; the only difference
 * is the `utm_medium` upstream tags the destination with (linuxfoundation/lfx-v2-campaign-service#479). This application sends the raw URL.
 *
 * A separate list from {@link GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS} because upstream fences the
 * two differently on Demand Gen, which takes sitelinks alone.
 */
export const GOOGLE_CHANNELS_WITH_SITELINKS = ['search', 'demand-gen', 'performance-max'] as const;

/**
 * The Google channels this application sends placement exclusions on: Display alone. campaign-service
 * v1.0.31 attaches `excludedPlacements` only on the Display cascade and refuses a non-empty list on
 * every other channel (`validateDisplayTargeting`, `internal/platform/googleads/display_targeting.go`).
 */
export const GOOGLE_CHANNELS_WITH_PLACEMENT_EXCLUSIONS = ['display'] as const;

/**
 * The most placement exclusions one Display campaign takes: campaign-service's `maxExcludedPlacements`
 * (`display_targeting.go`), a service sanity cap on the one `campaignCriteria:mutate`, not Google's.
 * Counted on the list as sent, before upstream folds repeats.
 */
export const GOOGLE_ADS_MAX_EXCLUDED_PLACEMENTS = 500;

/** The longest domain a placement exclusion may name, in bytes: campaign-service's `maxPlacementDomainBytes`, the DNS limit. */
export const GOOGLE_ADS_MAX_PLACEMENT_DOMAIN_BYTES = 253;

/**
 * The Google channels that accept audience segments — Search and nothing else.
 *
 * Upstream attaches audience criteria to the ad group the Search cascade builds, and refuses them
 * on every other channel rather than dropping them (`internal/platform/googleads/campaign.go`:
 * "audience segments are not supported on %s"): Demand Gen's ad group is audience-grouped, so Google
 * refuses a user list attached to it directly (it takes one Audience and languages instead, #459), and
 * Performance Max has no ad group to hang them on. A separate list from
 * {@link GOOGLE_CHANNELS_WITH_AD_EXTENSIONS} although it holds the same one channel, because the two
 * fences are upstream's for different reasons and either could move without the other.
 *
 * It fences the campaign-level `campaignAudienceSegments` too: upstream refuses them on any channel
 * but Search (`search_campaign_audiences.go` `validateCampaignAudienceSegments`), where the tab's
 * lists now go (linuxfoundation/lfx-v2-campaign-service#525).
 */
export const GOOGLE_CHANNELS_WITH_AUDIENCE_SEGMENTS = ['search'] as const;

/**
 * The channels that attach shared negative keyword lists (#6837): Search alone. Upstream refuses a non-empty
 * `sharedNegativeKeywordLists` on every other channel rather than dropping it
 * (`internal/platform/googleads/shared_negative_lists.go` `validateSharedNegativeKeywordLists`).
 */
export const GOOGLE_CHANNELS_WITH_SHARED_NEGATIVE_KEYWORD_LISTS = ['search'] as const;

/** Upstream's cap on the DISTINCT shared negative keyword lists one Search campaign attaches (`maxSharedNegativeKeywordLists`). */
export const GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS = 20;

/**
 * The error `code` (HTTP 403) of a shared negative keyword list read refused because the caller does not hold
 * `global_marketing_ops` on the project (#6837). The account is shared, so the read lists every foundation's lists.
 */
export const GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_CODE = 'GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED';
/** The user-facing message of that refusal. */
export const GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_MESSAGE =
  "This Google Ads account's shared negative keyword lists can only be listed by the LF marketing team, because every foundation shares one Google Ads account.";
/** The error `code` (HTTP 503) of that read when the caller's access could not be verified. Nothing was read. */
export const GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_CODE = 'GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE';
/** The user-facing message of that refusal. */
export const GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE =
  'Your access to the Google Ads shared negative keyword lists could not be verified. Try again in a few minutes.';

/**
 * Upstream's own bound on a Google Ads audience segment list (`targeting.go`'s
 * `maxAudienceSegments`), checked against the RAW list before any entry — so a list that is only
 * over the cap because it repeats a segment is refused on the cap, as {@link GOOGLE_ADS_MAX_CALLOUTS} is.
 *
 * The same constant bounds the Search campaign-level lists (`campaignAudienceSegments`), but there
 * upstream applies it to the DISTINCT lists, after its dedupe
 * (`search_campaign_audiences.go` `validateCampaignAudienceSegments`), with
 * {@link GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES} as the looser bound on the raw list.
 */
export const GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS = 20;

/**
 * Upstream's loose bound on the RAW `campaignAudienceSegments` list, `4*maxAudienceSegments`, checked
 * before any entry is parsed (`search_campaign_audiences.go` `validateCampaignAudienceSegments`). The
 * real cap, {@link GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS}, is on the distinct lists, so repeats that collapse
 * to 20 or fewer are accepted.
 */
export const GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES = 4 * GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS;

/**
 * The one audience segment shape upstream attaches: a Customer Match or remarketing user list the
 * advertiser already built, named by its full resource name, `customers/{customerId}/userLists/{id}`
 * with both ids all ASCII digits (`audienceCriterionField` in `targeting.go`). The customer id is
 * written without dashes — `123-456-7890` is the Google Ads UI's display form and is refused.
 *
 * This client creates no audiences and has no listing of them, so the resource name is the input.
 */
export const GOOGLE_ADS_USER_LIST_RESOURCE_PATTERN = /^customers\/[0-9]+\/userLists\/[0-9]+$/;

/**
 * A well-formed custom audience resource name, recognized only so it can be refused with its real
 * reason. Upstream parses the shape and then refuses it ("custom audiences are not supported for
 * SEARCH campaigns; only userLists are accepted"), so naming it here keeps an operator from hunting
 * for a typo in a resource name that is perfectly well formed.
 */
export const GOOGLE_ADS_CUSTOM_AUDIENCE_RESOURCE_PATTERN = /^customers\/[0-9]+\/customAudiences\/[0-9]+$/;

/**
 * The call-to-action texts a responsive display ad accepts (#1614, F13), each one accepted by a
 * validateOnly `adGroupAds:mutate` against the live API on 13 November 2026 (v23), copying a live ad and
 * varying only this field. The API types `ResponsiveDisplayAdInfo.callToActionText` as free text
 * (https://developers.google.com/google-ads/api/reference/rpc/latest/ResponsiveDisplayAdInfo), but Google
 * refuses text outside a fixed set with `INVALID_CALL_TO_ACTION_TEXT` at `adGroupAds:mutate`, after the
 * campaign, ad group and image assets exist. "Register" failed exactly there on 7 and 9 November 2026.
 *
 * Spelled as probed. Google's matching is not plain case-insensitive: "Try Now" was REFUSED where
 * "Try now" was accepted, so that one value keeps Google's lower-case spelling. From v1.0.36,
 * campaign-service (#595, `displayCallToActions`) checks the same set before any write and sends its own
 * probed spelling; until then the BFF's check is the only one. Refused on this ad: Register, Get Started, Watch Now, Buy Tickets, Join Now, Donate Now.
 * Leaving it empty sends none, and Google chooses the button (the UI's "Automated").
 */
export const GOOGLE_DISPLAY_CALLS_TO_ACTION = [
  { value: 'Apply Now', label: 'Apply Now' },
  { value: 'Book Now', label: 'Book Now' },
  { value: 'Call Now', label: 'Call Now' },
  { value: 'Contact Us', label: 'Contact Us' },
  { value: 'Download', label: 'Download' },
  { value: 'Explore', label: 'Explore' },
  { value: 'Get Offer', label: 'Get Offer' },
  { value: 'Get Quote', label: 'Get Quote' },
  { value: 'Install', label: 'Install' },
  { value: 'Learn More', label: 'Learn More' },
  { value: 'Order Now', label: 'Order Now' },
  { value: 'Read More', label: 'Read More' },
  { value: 'See More', label: 'See More' },
  { value: 'Shop Now', label: 'Shop Now' },
  { value: 'Sign Up', label: 'Sign Up' },
  { value: 'Subscribe', label: 'Subscribe' },
  { value: 'Try now', label: 'Try now' },
  { value: 'Visit Site', label: 'Visit Site' },
] as const;

/**
 * The call-to-action texts the Demand Gen IMAGE (multi-asset) ad accepts (#1614, F13), each one
 * accepted by the same validateOnly probe on 13 November 2026 against `DemandGenMultiAssetAdInfo`.
 * It is NOT the Display set: Demand Gen refused Install, Order Now, Try Now, Read More and Explore, and
 * accepted Donate Now, which Display refused. From v1.0.36, campaign-service (#595,
 * `demandGenCallToActions`) checks the same set before any write. Refused on this ad as well: Register, Get Started, Watch Now, Buy
 * Tickets, Join Now. Leaving it empty sends none, and Google chooses the button.
 */
export const GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION: readonly GoogleCreativeFieldOption[] = [
  { value: 'Apply Now', label: 'Apply Now' },
  { value: 'Book Now', label: 'Book Now' },
  { value: 'Call Now', label: 'Call Now' },
  { value: 'Contact Us', label: 'Contact Us' },
  { value: 'Donate Now', label: 'Donate Now' },
  { value: 'Download', label: 'Download' },
  { value: 'Get Offer', label: 'Get Offer' },
  { value: 'Get Quote', label: 'Get Quote' },
  { value: 'Learn More', label: 'Learn More' },
  { value: 'See More', label: 'See More' },
  { value: 'Shop Now', label: 'Shop Now' },
  { value: 'Sign Up', label: 'Sign Up' },
  { value: 'Subscribe', label: 'Subscribe' },
  { value: 'Visit Site', label: 'Visit Site' },
];

/**
 * The calls to action BOTH the responsive display ad and the Demand Gen image ad accept, in the Display
 * list's order. The brief generator writes one `google_display.call_to_action` that seeds both ads, so
 * it is asked for one of these, and whichever it picks seeds both.
 */
export const GOOGLE_SHARED_CALLS_TO_ACTION: readonly GoogleCreativeFieldOption[] = GOOGLE_DISPLAY_CALLS_TO_ACTION.filter((display) =>
  GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION.some((demandGen) => demandGen.value === display.value)
);

/**
 * The registration-oriented calls to action an event brief's Demand Gen and Display ads may carry (#7079), from
 * {@link GOOGLE_SHARED_CALLS_TO_ACTION}. The paid-media reviewer's copy rules ask for one of these rather than a
 * generic "Learn More"; the first is the default. Google refuses "Register" itself.
 */
export const GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION: readonly string[] = ['Sign Up', 'Book Now'];

/**
 * What each Google channel's creative is made of — one ordered catalogue, read by the form that
 * collects a creative and by the BFF normalizer that puts one on the wire.
 *
 * Every field and every number has a named counterpart in `internal/platform/googleads/` —
 * `demandgen_creative.go`, `pmax_creative.go`, `display_creative.go` and `search_assets.go` — and the
 * whole point of separate channel entries is that they DO NOT travel together. The traps the upstream
 * comments call out, repeated here because this is what a form reads:
 *
 * - Headline COUNTS differ sharply. Demand Gen and Display need one; Performance Max needs
 *   **three**, and allows fifteen. Nothing about the shared field name says so.
 * - Performance Max requires **two** descriptions, and at least one of them must fit a SHORT slot
 *   the other channels do not have at all.
 * - `longHeadline` is a LIST on Performance Max and a SINGLE STRING on Display. Same name, two
 *   shapes — which is why {@link GoogleCreativeFieldSpec} carries `kind` rather than letting a
 *   caller infer the shape from the name.
 * - The marketing-image arrays are reciprocal on Demand Gen (either one satisfies the requirement,
 *   so neither carries a `min`) and BOTH required on Performance Max and Display (so both do, #4848).
 * - `max` on a marketing-image field is that channel's COMBINED cap across its marketing arrays,
 *   not a per-array allowance; logos never count toward the marketing total, and Display's two logo
 *   arrays share a cap of their own. Stating the combined cap on each field is the permissive
 *   direction; {@link GOOGLE_CREATIVE_SHARED_CAPS} checks the real sum, as upstream's preflight does.
 * - `image` is each image slot's SHAPE, copied from the channel's slot table upstream
 *   (`demandGenImageSlots`, `performanceMaxImageSlots`, `displayImageSlots`, `searchImageSlots`). Same-named slots do
 *   NOT share it: Display's `logoImages` is 4:1 at 512x128 where the other two channels' are 1:1 at
 *   128x128. The Implement tab offers a stored image for a slot only when it fits that shape, and
 *   the BFF forwards an asset ref only in a field that has one.
 *
 * Ordering is the order a section renders in: the ad's words first, then its images, because the
 * copy is what an operator writes and the images are what they paste links to.
 *
 * One catalogue rather than a table per consumer is deliberate. The same numbers previously existed
 * as a limits object here and a field list in `campaign.controller.ts`, and a third copy was about
 * to appear in the Implementation tab; three copies of a bound is three chances for the form to ask
 * for something the wire will not carry.
 */
export const GOOGLE_CREATIVE_FIELD_SPECS = {
  'demand-gen': [
    { control: 'headlines', label: 'Headlines', kind: 'list', min: 1, max: 5, width: 30 },
    { control: 'descriptions', label: 'Descriptions', kind: 'list', min: 1, max: 5, width: 90 },
    { control: 'businessName', label: 'Business name', kind: 'text', width: 25, requiredOnce: true, hint: 'Required by Google once a creative is supplied.' },
    {
      control: 'callToActionText',
      label: 'Call to action',
      kind: 'text',
      width: 30,
      options: GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION,
      hint: 'Optional. Leave it on none and Google chooses the button.',
    },
    {
      control: 'marketingImages',
      label: 'Marketing images (1.91:1)',
      kind: 'list',
      max: 20,
      hint: 'One image URL per line. At least one marketing or square marketing image is required. The cap of 20 is shared across all four marketing shapes.',
      image: { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 },
    },
    {
      control: 'squareMarketingImages',
      label: 'Square marketing images (1:1)',
      kind: 'list',
      max: 20,
      image: { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 },
    },
    { control: 'portraitImages', label: 'Portrait images (4:5)', kind: 'list', max: 20, image: { ratioW: 4, ratioH: 5, minWidth: 480, minHeight: 600 } },
    {
      control: 'tallPortraitImages',
      label: 'Tall portrait images (9:16)',
      kind: 'list',
      max: 20,
      image: { ratioW: 9, ratioH: 16, minWidth: 600, minHeight: 1067 },
    },
    {
      control: 'logoImages',
      label: 'Logo images (1:1)',
      kind: 'list',
      min: 1,
      max: 5,
      hint: 'Required. A Demand Gen ad with no logo is refused.',
      image: { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 },
    },
  ],
  'performance-max': [
    { control: 'headlines', label: 'Headlines', kind: 'list', min: 3, max: 15, width: 30 },
    {
      control: 'longHeadlines',
      label: 'Long headlines',
      kind: 'list',
      min: 1,
      max: 5,
      width: 90,
      hint: 'A separate Google asset type, not a headline that happens to be long.',
    },
    {
      control: 'descriptions',
      label: 'Descriptions',
      kind: 'list',
      min: 2,
      max: 5,
      width: 90,
      hint: 'At least one must be 60 characters or fewer — Google renders it in a short slot the other channels do not have.',
    },
    {
      control: 'businessName',
      label: 'Business name',
      kind: 'text',
      width: 25,
      requiredOnce: true,
      hint: 'Required by Google once an asset group is supplied.',
    },
    {
      control: 'assetGroupName',
      label: 'Asset group name',
      kind: 'text',
      // 256 is campaign-service's `maxAssetGroupNameRunes`, which is `maxCampaignNameRunes`
      // (`internal/platform/googleads/campaign.go`) — Google documents no separate asset-group
      // limit. Counted in RUNES on the trimmed value there, which is why this entry could not be
      // stated until the validators measured code points rather than UTF-16 units.
      width: 256,
      hint: 'Defaults to the event name plus " - Asset Group" when blank.',
    },
    { control: 'path1', label: 'Display path 1', kind: 'text', width: 15 },
    { control: 'path2', label: 'Display path 2', kind: 'text', width: 15, hint: 'Renders only when display path 1 is also set.' },
    {
      control: 'marketingImages',
      label: 'Marketing images (1.91:1)',
      kind: 'list',
      min: 1,
      max: 20,
      hint: 'One image URL per line. Required here, unlike on Demand Gen. The cap of 20 is shared across all three marketing shapes.',
      image: { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 },
    },
    {
      control: 'squareMarketingImages',
      label: 'Square marketing images (1:1)',
      kind: 'list',
      min: 1,
      max: 20,
      hint: 'Also required.',
      image: { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 },
    },
    { control: 'portraitImages', label: 'Portrait images (4:5)', kind: 'list', max: 20, image: { ratioW: 4, ratioH: 5, minWidth: 480, minHeight: 600 } },
    {
      control: 'logoImages',
      label: 'Logo images (1:1)',
      kind: 'list',
      min: 1,
      max: 5,
      hint: 'Required.',
      image: { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 },
    },
    {
      control: 'landscapeLogoImages',
      label: 'Landscape logo images (4:1)',
      kind: 'list',
      max: 5,
      image: { ratioW: 4, ratioH: 1, minWidth: 512, minHeight: 128 },
    },
    {
      control: 'youtubeVideoIds',
      label: 'YouTube video IDs',
      kind: 'list',
      max: 5,
      hint: 'Bare video IDs, one per line, such as dQw4w9WgXcQ. Paste the ID, not a YouTube link.',
    },
  ],
  display: [
    { control: 'headlines', label: 'Headlines', kind: 'list', min: 1, max: 5, width: 30 },
    {
      control: 'longHeadline',
      label: 'Long headline',
      kind: 'text',
      width: 90,
      requiredOnce: true,
      hint: 'Required. A responsive display ad carries exactly one.',
    },
    { control: 'descriptions', label: 'Descriptions', kind: 'list', min: 1, max: 5, width: 90 },
    { control: 'businessName', label: 'Business name', kind: 'text', width: 25, requiredOnce: true, hint: 'Required by Google once a creative is supplied.' },
    {
      control: 'callToActionText',
      label: 'Call to action',
      kind: 'text',
      width: 30,
      options: GOOGLE_DISPLAY_CALLS_TO_ACTION,
      hint: 'Optional. Leave it on none and Google chooses the button.',
    },
    {
      control: 'marketingImages',
      label: 'Marketing images (1.91:1)',
      kind: 'list',
      min: 1,
      max: 15,
      hint: 'One image URL per line. Required, as on Performance Max: a responsive display ad needs a landscape and a square marketing image. The cap of 15 is shared across both.',
      image: { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 },
    },
    {
      control: 'squareMarketingImages',
      label: 'Square marketing images (1:1)',
      kind: 'list',
      min: 1,
      max: 15,
      hint: 'Also required.',
      image: { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 },
    },
    {
      control: 'logoImages',
      label: 'Logo images (4:1)',
      kind: 'list',
      max: 5,
      hint: 'Optional. The cap of 5 is shared with the square logos.',
      image: { ratioW: 4, ratioH: 1, minWidth: 512, minHeight: 128 },
    },
    {
      control: 'squareLogoImages',
      label: 'Square logo images (1:1)',
      kind: 'list',
      max: 5,
      hint: 'Optional. The cap of 5 is shared with the landscape logos.',
      image: { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 },
    },
  ],
  // The Search campaign's assets (#5262): `searchImageSlots` and the caps beside it in
  // `search_assets.go` (campaign-service v1.0.35). Every field is optional and none is required once
  // another is set — `validateSearchAssets` accepts any of the four alone — so no entry has a `min`
  // or `requiredOnce`. The business name is 25 wide, as on the other channels.
  search: [
    { control: 'businessName', label: 'Business name', kind: 'text', width: 25, hint: 'Optional.' },
    {
      control: 'adImages',
      label: 'Square ad images (1:1)',
      kind: 'list',
      max: 20,
      hint: 'One image URL per line. Optional. The cap of 20 is shared with the landscape ad images.',
      image: { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 },
    },
    {
      control: 'landscapeAdImages',
      label: 'Landscape ad images (1.91:1)',
      kind: 'list',
      max: 20,
      hint: 'Optional. The cap of 20 is shared with the square ad images.',
      image: { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 },
    },
    {
      control: 'businessLogoImages',
      label: 'Business logo (1:1)',
      kind: 'list',
      max: 1,
      hint: 'Optional. At most one.',
      image: { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 },
    },
  ],
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], readonly GoogleCreativeFieldSpec[]>;

/**
 * The calls to action a Demand Gen video ad accepts: campaign-service's `demandGenVideoCallToActions`
 * (`internal/platform/googleads/demandgen_video_creative.go`), in the same order, each a Google
 * `CallToActionType` a validateOnly probe accepted (the last six by the 14 Nov 2026 probe,
 * campaign-service #604 / #606). Deliberately short rather than Google's whole enum — an earlier
 * probe refused `REGISTER` and `GET_STARTED` — so anything else is refused before the budget. The
 * upper-case value is what is sent; campaign-service refuses the label spelling.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION = [
  { value: 'SIGN_UP', label: 'Sign up' },
  { value: 'LEARN_MORE', label: 'Learn more' },
  { value: 'BOOK_NOW', label: 'Book now' },
  { value: 'VISIT_SITE', label: 'Visit site' },
  { value: 'WATCH_NOW', label: 'Watch now' },
  { value: 'APPLY_NOW', label: 'Apply now' },
  { value: 'CONTACT_US', label: 'Contact us' },
  { value: 'DOWNLOAD', label: 'Download' },
  { value: 'GET_QUOTE', label: 'Get quote' },
  { value: 'SUBSCRIBE', label: 'Subscribe' },
  { value: 'SHOP_NOW', label: 'Shop now' },
] as const;

/**
 * Why a Demand Gen video ad's call to action is refused: it is not one of
 * {@link GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION}. One sentence, so the BFF can tell that an enclosing
 * refusal (the video ad, an ad, an ad group) is about the call to action and report it against that
 * field (#1614).
 */
export const GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL = `The Demand Gen video ad's call to action is not one Google Ads takes for this ad. Choose ${GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION.map((option) => option.label).join(', ')}, or none.`;

/**
 * The most YouTube videos one Demand Gen video ad carries: campaign-service's `maxVideoAdVideos`
 * (`video_creative.go`), which `validateDemandGenVideoSpec` applies to this ad too.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS = 5;

/**
 * The Demand Gen VIDEO responsive ad's fields (#460/#481), in render order — the
 * {@link GOOGLE_CREATIVE_FIELD_SPECS} entry for the format Demand Gen offers beside its image ad.
 *
 * Every bound is `validateDemandGenVideoSpec`'s (`demandgen_video_creative.go`), and several differ
 * from the image ad's on purpose:
 *
 * - Headlines are **40** wide, not 30: a validateOnly probe accepted 40 and refused 41 for this ad
 *   type (`maxDemandGenVideoHeadlineWeight`).
 * - Long headlines are required (1-5 at 90); the image ad has none.
 * - Exactly **one** square logo, where the image ad takes 1-5: no source states this ad type's
 *   range, so campaign-service caps it conservatively.
 * - The call to action is a closed list ({@link GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION}), not the
 *   image ad's free text.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS = [
  {
    control: 'youtubeVideoIds',
    label: 'YouTube video IDs',
    kind: 'list',
    min: 1,
    max: GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS,
    hint: 'Bare video IDs, one per line, such as dQw4w9WgXcQ. Paste the ID, not a YouTube link.',
  },
  { control: 'headlines', label: 'Headlines', kind: 'list', min: 1, max: 5, width: 40 },
  { control: 'longHeadlines', label: 'Long headlines', kind: 'list', min: 1, max: 5, width: 90 },
  { control: 'descriptions', label: 'Descriptions', kind: 'list', min: 1, max: 5, width: 90 },
  { control: 'businessName', label: 'Business name', kind: 'text', width: 25, requiredOnce: true, hint: 'Required by Google once a creative is supplied.' },
  {
    control: 'callToAction',
    label: 'Call to action',
    kind: 'text',
    options: GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION,
    hint: 'Optional. Leave it on none to send no call to action.',
  },
  {
    control: 'logoImages',
    label: 'Logo image (1:1)',
    kind: 'list',
    min: 1,
    max: 1,
    hint: 'Required: exactly one square logo.',
    image: { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 },
  },
] as const satisfies readonly GoogleCreativeFieldSpec[];

/** The `googleAdsConfig` key the Demand Gen video ad rides under, beside {@link GOOGLE_CREATIVE_REQUEST_KEYS}. */
export const GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY = 'demandGenVideoCreative' satisfies keyof CampaignCreateRequest;

/** The `googleAdsConfig` key the named Demand Gen ad groups ride under (#5226), INSTEAD of both creative keys. */
export const GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY = 'demandGenAdGroups' satisfies keyof CampaignCreateRequest;

/**
 * The most named ad groups one Demand Gen campaign takes: campaign-service's `maxDemandGenAdGroups`
 * (`internal/platform/googleads/demandgen_adgroups.go`). A service bound, not Google's: every group's
 * images are fetched before the budget, and every group adds its own mutates after the campaign exists.
 */
export const GOOGLE_DEMAND_GEN_MAX_AD_GROUPS = 5;

/**
 * The `googleAdsConfig` key several named ads of the single Demand Gen ad group ride under (#5226),
 * INSTEAD of both creative keys. A named group's ads ride under its own `ads`.
 */
export const GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY = 'demandGenAds' satisfies keyof CampaignCreateRequest;

/**
 * The most ads one Demand Gen ad group takes: campaign-service's `maxDemandGenAdsPerGroup`
 * (`internal/platform/googleads/demandgen_ads.go`). A service bound, not Google's, as the ad group cap is.
 */
export const GOOGLE_DEMAND_GEN_MAX_ADS_PER_GROUP = 5;

/**
 * Why the Implement tab holds Create when Demand Gen is split into ad groups but none is left. Upstream
 * reads an empty `demandGenAdGroups` as no split, so the campaign would be created with no ad at all.
 */
export const GOOGLE_DEMAND_GEN_AD_GROUPS_EMPTY = 'Add at least one ad group, or turn the split off to send the single ad instead.';

/**
 * The `googleAdsConfig` key the single Demand Gen ad group's Audience rides under (#5244): one Google Ads
 * Audience resource name. A named group's Audience rides under its own `audience` instead, and
 * campaign-service refuses this key beside {@link GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY}.
 */
export const GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY = 'demandGenAudience' satisfies keyof CampaignCreateRequest;

/**
 * The one spelling campaign-service takes for a Demand Gen audience: a full Audience resource name,
 * `customers/{customerId}/audiences/{id}` (`demandGenAudienceRE` in `demandgen_targeting.go`). The id must
 * also be a canonical positive int64 and the customer the campaign's own account, which
 * `googleDemandGenAudienceRefusal` checks after the match.
 */
export const GOOGLE_DEMAND_GEN_AUDIENCE_RESOURCE_PATTERN = /^customers\/([0-9]+)\/audiences\/([0-9]+)$/;

/** Why the single ad group's Audience is refused beside named ad groups, as campaign-service refuses it. */
export const GOOGLE_DEMAND_GEN_AUDIENCE_BESIDE_AD_GROUPS =
  'The Demand Gen audience for the single ad group cannot be sent with named ad groups. Pick an audience on each ad group instead.';

/**
 * Why Create is held when a Demand Gen create names no audience (#7193, #7219): no Audience and no
 * demographics on the single ad group, or on a named ad group. LF Ads will not launch a Demand Gen
 * campaign that targets its locations alone, so the Implement tab's Create waits for one. The hold is the
 * tab's only: the BFF and campaign-service do not refuse such a create.
 */
export const GOOGLE_DEMAND_GEN_NO_AUDIENCE_HOLD =
  'Every Demand Gen ad group needs an audience: with none, only the locations limit who sees its ads. Pick an Audience or set demographics on each ad group to create the campaign.';

/**
 * {@link GOOGLE_DEMAND_GEN_NO_AUDIENCE_HOLD} for a creator the Audience picker is not offered to (#7193,
 * #7219): anyone who can create the campaign can set demographics, so the advice names those first.
 */
export const GOOGLE_DEMAND_GEN_NO_AUDIENCE_HOLD_DEMOGRAPHICS_ONLY =
  'Every Demand Gen ad group needs an audience: with none, only the locations limit who sees its ads. Set demographics on each ad group to create the campaign, or ask the LF marketing team to create it with an Audience.';

/** The note under the split when the single ad group's Audience is kept but not sent because the campaign is split (#5244). */
export const GOOGLE_DEMAND_GEN_AUDIENCE_HELD_WHILE_SPLIT =
  'The audience you picked for the single ad group is kept but not sent while the campaign is split into ad groups. Pick an audience on each ad group, or turn the split off to send it.';

/**
 * The `googleAdsConfig` key the single Demand Gen ad group's demographics ride under
 * (linuxfoundation/lfx-v2-campaign-service#498): age ranges, genders, income ranges and parental statuses
 * that upstream builds into one new Audience. A named group's demographics ride under its own
 * `demographics` (#518).
 */
export const GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY = 'demandGenDemographics' satisfies keyof CampaignCreateRequest;

/** The note under the split when the single ad group's demographics are kept but not sent because the campaign is split. */
export const GOOGLE_DEMAND_GEN_DEMOGRAPHICS_HELD_WHILE_SPLIT =
  'The demographics you set for the single ad group are kept but not sent while the campaign is split into ad groups. Set demographics on each ad group, or turn the split off to send them.';

/** Google's limit on an ad group's name, in characters: campaign-service's `maxAdGroupNameRunes` (`adgroup_ad.go`). */
export const GOOGLE_ADS_MAX_AD_GROUP_NAME_RUNES = 255;

/**
 * What campaign-service appends to the event name to name a Demand Gen ad group (`demandGenAdGroupName`
 * in `demandgen.go`): ` - Demand Gen` since lfx-v2-campaign-service#781 (v1.0.65), ` - Display` before.
 * Since lfx-v2-campaign-service#767 a named group of a convention-named campaign is called by its name
 * alone, and since #7206 the single group by its Targeting label; this tab still holds
 * `<event name> - Demand Gen | <its name>` to Google's limit, the stricter bound, which also covers a
 * campaign sent without a convention name.
 */
export const GOOGLE_DEMAND_GEN_AD_GROUP_NAME_SUFFIX = ' - Demand Gen';

/** The `googleAdsConfig` key the named Display ad groups ride under (#475), INSTEAD of `displayCreative`. */
export const GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY = 'displayAdGroups' satisfies keyof CampaignCreateRequest;

/**
 * The `CampaignCreateRequest` key the Display audiences outside the named groups ride under (#5262): the
 * single ad group's five lists and the campaign's excluded user lists. The BFF sends each list as the
 * top-level `googleAdsConfig` field of the same name, on Display alone.
 */
export const GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY = 'displayAudiences' satisfies keyof CampaignCreateRequest;

/**
 * The five Display audience kinds an ad group targets (#5262; combined audiences #7603), in the order campaign-service judges them
 * (`validateDisplayTargeting`): the `googleAdsConfig` field, the resource collection its entries must name
 * (`displayAudienceCollections` in `display_targeting.go`), the audience read that lists them (`null` for
 * user lists, which `GET /api/campaigns/google/user-lists` lists), and the words the tab and refusals use
 * (`addLabel` is the picker's label).
 * `gated` is whether the kind names an account-owned resource, which campaign-service creates with only for
 * `global_marketing_ops` (`GoogleAdsMarketingOpsInputs`); user interests are Google's own categories.
 */
export const GOOGLE_DISPLAY_AUDIENCE_KINDS = [
  { kind: 'audienceSegments', collection: 'userLists', readType: null, addLabel: 'Add to user lists', label: 'User lists', noun: 'user list', gated: true },
  {
    kind: 'customAudiences',
    collection: 'customAudiences',
    readType: 'custom_audience',
    addLabel: 'Add to custom audiences',
    label: 'Custom audiences',
    noun: 'custom audience',
    gated: true,
  },
  {
    kind: 'customAffinities',
    collection: 'customInterests',
    readType: 'custom_interest',
    label: 'Custom affinity segments',
    addLabel: 'Add to custom affinity segments',
    noun: 'custom affinity segment',
    gated: true,
  },
  {
    kind: 'userInterests',
    collection: 'userInterests',
    readType: 'user_interest',
    addLabel: 'Add to interests',
    label: 'Interests',
    noun: 'interest',
    gated: false,
  },
  {
    kind: 'combinedAudiences',
    collection: 'combinedAudiences',
    readType: 'combined_audience',
    addLabel: 'Add to combined audiences',
    label: 'Combined audiences',
    noun: 'combined audience',
    gated: true,
  },
] as const satisfies readonly {
  kind: keyof GoogleDisplayAudienceLists;
  collection: string;
  readType: (typeof GOOGLE_ADS_AUDIENCE_READ_TYPES)[number] | null;
  label: string;
  addLabel: string;
  noun: string;
  gated: boolean;
}[];

/** What a create carrying combined audiences is refused with while this deployment cannot send them (#7603). */
export const GOOGLE_COMBINED_AUDIENCES_DISABLED_MESSAGE =
  'Combined audiences are not enabled on this deployment, so they cannot be sent. Remove them and create again.';

/** The note under the split when the single ad group's Display audiences are kept but not sent because the campaign is split (#5262). */
export const GOOGLE_DISPLAY_AUDIENCES_HELD_WHILE_SPLIT =
  'The audiences you picked for the single ad group are kept but not sent while the campaign is split into ad groups. Pick audiences on each ad group, or turn the split off to send them.';

/** The note when the named ad groups' Display audiences are kept but not sent because the campaign is not split (#5262). */
export const GOOGLE_DISPLAY_AUDIENCES_HELD_WHILE_NOT_SPLIT =
  'The audiences you picked for named ad groups are kept but not sent while the campaign is not split. Turn the split on to send them.';

/**
 * The most named ad groups one Display campaign takes: campaign-service's `maxDisplayAdGroups`
 * (`internal/platform/googleads/display_adgroups.go`), a service bound for the reasons the Demand Gen one has.
 */
export const GOOGLE_DISPLAY_MAX_AD_GROUPS = 5;

/**
 * Why the Implement tab holds Create when Display is split into ad groups but none is left. Upstream reads
 * an empty `displayAdGroups` as no split (`validateDisplayAdGroups`), so the campaign would get no ad at all.
 */
export const GOOGLE_DISPLAY_AD_GROUPS_EMPTY = 'Add at least one ad group, or turn the split off to send the single Display ad instead.';

/**
 * What campaign-service appends to the event name to name a Display ad group (`displayAdGroupName` in
 * `display_creative.go`). Since lfx-v2-campaign-service#767 a named group of a convention-named campaign is
 * called by its name alone; this tab still holds `<event name> - Display Network | <its name>` to Google's
 * limit, the stricter bound.
 */
export const GOOGLE_DISPLAY_AD_GROUP_NAME_SUFFIX = ' - Display Network';

/**
 * What campaign-service appends to a named Demand Gen ad group's full name to name its video ad
 * (`demandGenVideoAdNameSuffix`, `internal/platform/googleads/demandgen_video_creative.go`). The ad's
 * name is held to Google's 255 characters too (`validateDemandGenVideoAdName`), so a video group's
 * full name has 11 fewer to spare than an image group's.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_AD_NAME_SUFFIX = ' - Video ad';

/**
 * How far a stored image's aspect ratio may sit from its Google slot's target, as a fraction of the
 * target — campaign-service's `demandGenAspectTolerance`, which every Google slot is held to (Google
 * documents ±1%). Measured as `ShapeRule.ratioDrift` measures it: `|got - want| / want`.
 */
export const GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE = 0.01;

/**
 * How long the Implement tab waits for a pasted Google image URL to load in the browser before it
 * reports the size as unchecked. A slow host is not a wrong image, so the timeout only ever produces
 * "could not check", never a refusal.
 */
export const GOOGLE_TYPED_IMAGE_PROBE_TIMEOUT_MS = 10_000;

/**
 * The most bytes one Google creative image may carry — campaign-service's `googleads.MaxImageBytes`
 * (5 MiB), which every Google slot states and both the fetch and the stored-asset paths enforce
 * before anything is created. Tighter than {@link CREATIVE_ASSET_MAX_BYTES}, the library's own
 * upload cap: an image the library accepts for Reddit or Meta can still be too large for Google.
 */
export const GOOGLE_CREATIVE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * The ratios an upload may be cropped to (#7459): Google's three photo shapes, 1.91:1, 1:1 and 4:5,
 * as campaign-service states them (`demandGenImageSlots`, `performanceMaxImageSlots`,
 * `displayImageSlots`). The 9:16 portrait and 4:1 logo slots take only an image made for them, so
 * no crop is offered into those.
 */
export const GOOGLE_CROPPABLE_RATIOS: readonly (readonly [number, number])[] = [
  [191, 100],
  [1, 1],
  [4, 5],
];

/** The longest side of a Google crop preview (#7459), in canvas pixels: enough to judge what the crop keeps. */
export const GOOGLE_CREATIVE_CROP_PREVIEW_EDGE = 160;

/**
 * The "at least one of" rules a channel's creative carries, which no per-field bound can state.
 *
 * Demand Gen requires a marketing image OR a square marketing image, refusing a creative that has
 * neither and accepting one that has either (`demandgen_creative.go`). Putting `min: 1` on both
 * members would refuse the half upstream takes, and putting it on one would name the wrong field —
 * so the rule lives here, over the pair.
 *
 * Performance Max and Display are deliberately empty: each requires both marketing arrays
 * SEPARATELY, which their two `min: 1` catalogue entries already express (#4848). The authority
 * for Display is Google's `ResponsiveDisplayAdInfo`, which refuses an ad missing either shape;
 * campaign-service mirrors it in `display_creative.go` from the release carrying
 * lfx-v2-campaign-service#437, and `pmax_creative.go` already does for Performance Max. An empty
 * list is the honest statement of that, and it keeps every creative-bearing channel indexable here.
 * Search is empty for another reason: each of its assets is optional and stands alone
 * (`validateSearchAssets`, `search_assets.go`).
 *
 * The messages are clauses, completed by the channel's section title at the point of use, so one
 * sentence names both the channel and what it is missing.
 */
export const GOOGLE_CREATIVE_EITHER_OR_RULES = {
  'demand-gen': [
    {
      controls: ['marketingImages', 'squareMarketingImages'],
      message: 'needs at least one marketing image or one square marketing image.',
    },
  ],
  'performance-max': [],
  display: [],
  search: [],
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], readonly GoogleCreativeEitherOrRule[]>;

/**
 * The ceilings Google states across several of a channel's image fields (#4848), which no
 * per-field `max` can state: every field can sit under its own cap while the group is over this
 * one. Google states each, and campaign-service refuses each before the budget mutate
 * (`maxDemandGenMarketingImages`, `maxPerformanceMaxMarketingImages`, `maxDisplayMarketingImages`,
 * `maxSearchAdImages` over Search's square and landscape ad images together, #538;
 * Display's shared `maxDisplayLogos` from the release carrying lfx-v2-campaign-service#437, before
 * which Google refuses the ad itself), so the operator would otherwise learn of it only as a
 * failed create.
 *
 * Each member's own `max` in {@link GOOGLE_CREATIVE_FIELD_SPECS} equals its group's ceiling, so a
 * single field over it is reported there first, under that field's name.
 */
export const GOOGLE_CREATIVE_SHARED_CAPS = {
  'demand-gen': [{ controls: ['marketingImages', 'squareMarketingImages', 'portraitImages', 'tallPortraitImages'], max: 20, label: 'marketing images' }],
  'performance-max': [{ controls: ['marketingImages', 'squareMarketingImages', 'portraitImages'], max: 20, label: 'marketing images' }],
  display: [
    { controls: ['marketingImages', 'squareMarketingImages'], max: 15, label: 'marketing images' },
    { controls: ['logoImages', 'squareLogoImages'], max: 5, label: 'logo images' },
  ],
  search: [{ controls: ['adImages', 'landscapeAdImages'], max: 20, label: 'ad images' }],
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], readonly GoogleCreativeSharedCap[]>;

/**
 * The `CampaignCreateRequest` key each channel's creative is sent under.
 *
 * Separate from {@link GOOGLE_CREATIVE_FIELD_SPECS} because it is about the envelope, not the
 * fields: campaign-service names the creative objects `demandGenCreative`, `performanceMaxCreative`,
 * `displayCreative` and `searchAssets`, and that spelling has nothing to do with the channel's wire
 * value. A missing entry is a compile error, so a channel with a creative cannot be half-wired.
 */
export const GOOGLE_CREATIVE_REQUEST_KEYS = {
  'demand-gen': 'demandGenCreative',
  'performance-max': 'performanceMaxCreative',
  display: 'displayCreative',
  search: 'searchAssets',
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], keyof CampaignCreateRequest>;

/**
 * The heading each creative section carries in the Implementation tab.
 *
 * Deliberately NOT {@link GOOGLE_CAMPAIGN_NAME_TOKENS}, which is Google Ads' own reporting
 * shorthand (`DG Display`) and belongs in a campaign name, not above a form an operator is
 * filling in. These spell the channel the way its own checkbox does, so the section a user opens
 * is named the same as the box they ticked to open it.
 */
export const GOOGLE_CREATIVE_SECTION_TITLES = {
  'demand-gen': 'Demand Gen',
  'performance-max': 'Performance Max',
  display: 'Display',
  search: 'Search',
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], string>;

/**
 * Every creative the Implement tab collects, one entry per form group: each channel's image creative,
 * then Demand Gen's video ad (#5226). The tab finds a group's catalogue here by its name, so a slot key
 * (`<group>.<control>`) resolves the same way whichever of Demand Gen's two formats it belongs to.
 */
export const GOOGLE_CREATIVE_GROUPS: readonly GoogleCreativeGroup[] = [
  ...GOOGLE_CHANNELS_WITH_CREATIVE.map(
    (channel): GoogleCreativeGroup => ({
      channel,
      format: 'image',
      groupName: GOOGLE_CREATIVE_REQUEST_KEYS[channel],
      label: GOOGLE_CREATIVE_SECTION_TITLES[channel],
      fields: GOOGLE_CREATIVE_FIELD_SPECS[channel],
    })
  ),
  {
    channel: 'demand-gen',
    format: 'video',
    groupName: GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY,
    // The same heading as the image ad: the section is "Demand Gen" whichever format is chosen, and the
    // "Ad format" choice inside it says which.
    label: GOOGLE_CREATIVE_SECTION_TITLES['demand-gen'],
    fields: GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS,
  },
];

/**
 * The short-description width Performance Max needs at least one description to fit: Google renders
 * it in a short slot the other channels do not have (see the `descriptions` hint in
 * {@link GOOGLE_CREATIVE_FIELD_SPECS}). The prefill picks one that fits when the brief has one (#4784).
 */
export const GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH = 60;

/**
 * The widths the brief generator writes Google copy to (the BFF's copy prompt and `truncateAdCopy`),
 * read from the catalogues the Implement tab validates against so the generator cannot ask for copy
 * the seed then drops. Demand Gen headlines are the IMAGE ad's 30 (#5384, campaign-service
 * `maxHeadlineWeight`): it is the only Demand Gen ad the brief seeds, and the video ad's 40 would hand
 * it headlines it cannot use. `shortDescription` is the width of the one description the prompt asks every brief to
 * write for Performance Max's short slot (#5494); the BFF cuts a line back to whole sentences that fit when the model
 * writes none, so a brief can still lack it (#6850). `displayLongHeadline` is the display ad's one long headline (#7041),
 * which the Demand Gen block's `long_headlines` are written for; Performance Max's long headlines are as wide (#7086).
 */
export const GENERATED_GOOGLE_COPY_WIDTHS = {
  searchHeadline: CAMPAIGN_CHAR_LIMITS.searchHeadline,
  searchDescription: CAMPAIGN_CHAR_LIMITS.searchDescription,
  demandGenHeadline: creativeFieldWidth('demand-gen', 'headlines'),
  demandGenDescription: creativeFieldWidth('demand-gen', 'descriptions'),
  businessName: creativeFieldWidth('demand-gen', 'businessName'),
  shortDescription: GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH,
  displayLongHeadline: creativeFieldWidth('display', 'longHeadline'),
} as const;

/**
 * How many long headlines the brief writes in its Demand Gen block (#7086, rules doc G2): the most Performance Max takes,
 * read from its catalogue so the prompt cannot ask for more than the seed keeps. The Demand Gen image ad takes none in
 * Google's API, so these seed Performance Max's long headlines and the display ad picks one.
 */
export const GOOGLE_BRIEF_LONG_HEADLINE_COUNT = creativeFieldMax('performance-max', 'longHeadlines');

/** One image ad's catalogue width for one field, failing loudly if the catalogue loses it. */
function creativeFieldWidth(channel: 'demand-gen' | 'display', control: string): number {
  const width = (GOOGLE_CREATIVE_FIELD_SPECS[channel] as readonly GoogleCreativeFieldSpec[]).find((field) => field.control === control)?.width;
  if (width === undefined) throw new Error(`GOOGLE_CREATIVE_FIELD_SPECS['${channel}'] has no width for ${control}`);
  return width;
}

/** One channel's catalogue count bound for one field, failing loudly if the catalogue loses it. */
function creativeFieldMax(channel: 'performance-max', control: string): number {
  const max = (GOOGLE_CREATIVE_FIELD_SPECS[channel] as readonly GoogleCreativeFieldSpec[]).find((field) => field.control === control)?.max;
  if (max === undefined) throw new Error(`GOOGLE_CREATIVE_FIELD_SPECS['${channel}'] has no max for ${control}`);
  return max;
}

/**
 * The fewest headlines and descriptions a Google responsive search ad can be created with. The brief
 * check (#6679) removes a generated line naming a wrong date only while at least these many remain.
 */
export const GOOGLE_SEARCH_AD_MIN_LINES = { headlines: 3, descriptions: 2 } as const;

/**
 * The Demand Gen image ad's headline and description counts, read from its catalogue: the brief check
 * (#6679) fills the headlines up to `maxHeadlines` and keeps at least the minimums.
 */
export const GOOGLE_DEMAND_GEN_IMAGE_AD_LINES = {
  minHeadlines: demandGenFieldCount('headlines', 'min'),
  maxHeadlines: demandGenFieldCount('headlines', 'max'),
  minDescriptions: demandGenFieldCount('descriptions', 'min'),
} as const;

/** The Demand Gen image ad's catalogue count for one list field, failing loudly if the catalogue loses it. */
function demandGenFieldCount(control: string, bound: 'min' | 'max'): number {
  const count = (GOOGLE_CREATIVE_FIELD_SPECS['demand-gen'] as readonly GoogleCreativeFieldSpec[]).find((field) => field.control === control)?.[bound];
  if (count === undefined) throw new Error(`GOOGLE_CREATIVE_FIELD_SPECS['demand-gen'] has no ${bound} for ${control}`);
  return count;
}

/**
 * Early bird, discount, urgency and scarcity framing, which LF event copy never uses (#6995, the paid-media reviewer's
 * ad copy rules, review item A6). Taken as they stand from LF Ads' own checker; case-insensitive.
 */
export const GOOGLE_COPY_URGENCY_PATTERNS: readonly RegExp[] = [
  /\bearly[\s-]?bird\b/i,
  /\bearly[\s-]?rate\b/i,
  /\bregister\s+early\b/i,
  /\bsave\s+(?:\$|\d|up\s+to)/i,
  /\b\d{1,2}%\s*off\b/i,
  /\bdiscount(?:ed|s)?\b/i,
  /\bprices?\s+(?:go|goes|going)\s+up\b/i,
  /\brates?\s+increase[sd]?\b/i,
  /\blast\s+chance\b/i,
  /\bfinal\s+(?:days?|hours?|call)\b/i,
  /\bbefore\s+(?:it|they|seats?|spots?)\s+(?:fills?|sells?|runs?)\b/i,
  /\b(?:seats?|spots?)\s+(?:are\s+)?(?:filling|limited|running\s+out)\b/i,
  /\bwhile\s+(?:seats?|spots?|supplies)\s+last\b/i,
  /\bdeadline\s+(?:approaching|nears?|is\s+near)\b/i,
];

/** The most tokens each call that rewrites Google lines breaking the ad copy rules may answer with (#7096). */
export const GOOGLE_COPY_RULE_REWRITE_MAX_TOKENS = 1024;

/**
 * The most calls that rewrite Google lines breaking the ad copy rules one brief makes (#7145): the paid-media reviewer's
 * rules send a failing line back up to three times before it is dropped. Each later call carries only the lines
 * that still break a rule.
 */
export const GOOGLE_COPY_RULE_REWRITE_ATTEMPTS = 3;

/**
 * Quantifiers before a 20xx that make it a count, not a year (#6995): "Over 2025 attendees", "Nearly 2030 sessions".
 * Matched against the text before the number, so it ends at the number. "Join", "meet" and "with" are not cues: "Join
 * 2026 KubeCon" names an edition.
 */
export const GOOGLE_COPY_COUNT_CUE_BEFORE = /(?<![\p{L}\p{N}])(?:over|more\s+than|nearly|almost|about|around|up\s+to)\s+$/iu;

/**
 * People or things counted after a 20xx, with up to two words between (#6995): "2000 engineers", "2000 Cloud Native
 * Engineers". Only read as a count when the number is also below {@link GOOGLE_COPY_COUNT_NOUN_BELOW_YEAR}, so "Meet 2026
 * Speakers" and "KubeCon 2016 Speakers" stay edition years. Matched against the text after the number.
 */
export const GOOGLE_COPY_COUNT_NOUN_AFTER =
  /^(?:\s+[\p{L}-]+){0,2}?\s+(?:engineers|developers|attendees|people|participants|members|speakers|sessions|talks|contributors|maintainers|companies|organizations|practitioners|leaders|technologists|experts|peers)(?![\p{L}\p{N}])/iu;

/**
 * A 20xx below this, followed by a counted noun, is a count (#6995). Copy for an LF event never names an edition before
 * it (LinuxCon began in 2009, KubeCon in 2015), so "2000 engineers" is a headcount and "2016 Speakers" an old edition.
 */
export const GOOGLE_COPY_COUNT_NOUN_BELOW_YEAR = 2010;

/**
 * A CJK or Korean counter after a 20xx that makes it a count, not a year (#6995): "2000人", "2000以上", "2000명". The
 * year suffix 年 is not one, so "2026年" stays a year. Matched against the text after the number.
 */
export const GOOGLE_COPY_COUNT_COUNTER_AFTER = /^\s*(?:人|名|社|件|以上|超|余|万|명|개)/u;

/** Scholarship and financial-aid framing (#6995). A bare "grant" is left out on purpose, as in LF Ads' checker. */
export const GOOGLE_COPY_SCHOLARSHIP_PATTERNS: readonly RegExp[] = [
  /\bscholarships?\b/i,
  /\bfinancial\s+aid\b/i,
  /\btuition\s+(?:assistance|support|waiver)\b/i,
  /\bneed[\s-]based\b/i,
  /\bfee\s+waiver\b/i,
  /\bfree\s+tuition\b/i,
  /\bdiversity\s+(?:scholarship|stipend)s?\b/i,
];

/**
 * Event names a line may not mention unless they are this event's own (#6995): campaigns are cloned from earlier
 * editions and their copy carries the old event along. LF Ads' list. A name is this event's own when the event's name
 * holds it, so "CloudNativeCon" passes in KubeCon + CloudNativeCon copy.
 */
export const GOOGLE_COPY_KNOWN_EVENT_NAMES: readonly string[] = [
  'KubeCon',
  'CloudNativeCon',
  'OpenSearchCon',
  'PyTorch Conference',
  'AGNTCon',
  'MCPCon',
  'MCP Dev Summit',
  'Open Source Summit',
  'LF Member Summit',
  'RISC-V Summit',
  'Valkey Summit',
];

/**
 * Cities of LF events a line may not mention unless the event is held there (#6995): a stale city from an earlier
 * edition is the miss LF Ads sees most. LF Ads' list, plus the cities of editions the brief generator has been run on
 * (Barcelona, Berlin, San Jose, Yokohama). Judged only when the event's own city is known.
 */
export const GOOGLE_COPY_KNOWN_EVENT_CITIES: readonly string[] = [
  'Amsterdam',
  'Atlanta',
  'Barcelona',
  'Bengaluru',
  'Berlin',
  'Chicago',
  'Copenhagen',
  'Hyderabad',
  'London',
  'Mumbai',
  'Paris',
  'Salt Lake City',
  'San Jose',
  'Seattle',
  'Seoul',
  'Singapore',
  'Tokyo',
  'Toronto',
  'Vancouver',
  'Yokohama',
];

/**
 * The events a project presents, by a word their name holds (#6995). Their copy names the project, never the Linux
 * Foundation ("Linux Foundation" may sit in keyword lists, not in copy). An event not listed here is not checked, so
 * the check never flags an event whose presenter it does not know.
 */
export const GOOGLE_COPY_PROJECT_EVENT_NAMES: readonly string[] = [
  'KubeCon',
  'CloudNativeCon',
  'OpenSearchCon',
  'PyTorch',
  'AGNTCon',
  'MCPCon',
  'MCP Dev Summit',
  'RISC-V',
];

/**
 * The events the Linux Foundation itself presents, by a word their name holds (#7079), as the paid-media reviewer's
 * brand table lists them. Such an event can still carry a project's name: Open Nexus India features KubeCon, PyTorch
 * Conference and Open Source Summit. Its business name and copy say "Linux Foundation", so it is not judged as a
 * project's event ({@link GOOGLE_COPY_PROJECT_EVENT_NAMES}).
 */
export const GOOGLE_COPY_LINUX_FOUNDATION_EVENT_NAMES: readonly string[] = ['Open Source Summit', 'LF Member Summit', 'Open Nexus'];

/**
 * The name a Google ad's business name falls back to when the brief's is too wide or missing, by the foundation's slug
 * (#7401): the foundation's full name where it fits Google's 25 characters, otherwise its short name. A foundation
 * missing here has no fallback, and a name too wide for the field is then left empty for the operator to fill in.
 */
export const GOOGLE_BUSINESS_NAME_BY_FOUNDATION: Readonly<Record<string, string>> = {
  aaif: 'Agentic AI Foundation',
  cncf: 'CNCF',
  openssf: 'OpenSSF',
  pytorch: 'PyTorch Foundation',
  [LF_FOUNDATION_ROOT_SLUG]: 'Linux Foundation',
};

/**
 * Words in an event's name that say which foundation presents it, by that foundation's slug in
 * {@link GOOGLE_BUSINESS_NAME_BY_FOUNDATION} (#7401), whatever foundation the brief was planned under: a KubeCon
 * planned under the Linux Foundation is still CNCF's.
 */
export const GOOGLE_BUSINESS_NAME_EVENT_FOUNDATIONS: readonly GoogleBusinessNameEventFoundation[] = [
  { pattern: /\b(?:kubecon|cloudnativecon|cncf)\b/i, slug: 'cncf' },
  { pattern: /\bpytorch\b/i, slug: 'pytorch' },
  { pattern: /\bopenssf\b/i, slug: 'openssf' },
  { pattern: /\b(?:agntcon|mcpcon|mcp dev summit)\b/i, slug: 'aaif' },
];

/**
 * The comparison shapes that mark a generated EVENT keyword as competitor intent (#5383): "KubeCon
 * alternative", "alternatives to KubeCon", "ArgoCon vs KubeCon", "competitor", "instead of". Someone
 * searching them is shopping away from an event, and for a Linux Foundation event the event named is
 * usually the foundation's own. Shapes rather than bare words, so a topic keyword that merely holds
 * one is kept: "alternative energy summit" (an adjective before its noun) and "vs code conference".
 * "X alternative" also skips an alternative-topic noun after it ("energy", "fuels", "medicine"), so
 * "open source alternative energy summit" stays a topic keyword wherever the phrase falls in the term.
 */
export const COMPETITOR_KEYWORD_PATTERN =
  /\S\s+alternatives?\b(?!\s+(?:energy|fuels?|medicine|investments?|assets?|proteins?|data|music|rock|credit|dispute)\b)|\balternatives?\s+(?:to|for)\b|\S\s+(?:vs\.?|versus)\s+(?!code\b)\S|\bcompetitors?\b|\binstead of\b/iu;

/**
 * The Google creative text fields campaign-service bounds by RUNE count rather than by display width:
 * the call to action (`maxDemandGenCallToActionRunes`, `maxDisplayCallToActionRunes`), the Performance
 * Max asset group name (`maxAssetGroupNameRunes`) and its display paths (`maxDisplayPathRunes`). Every
 * other bounded creative field — headlines, long headlines, descriptions, business name — is judged by
 * `textWeight`, where a double-width character counts twice. Read by `googleCreativeFieldWidth`.
 */
export const GOOGLE_CREATIVE_RUNE_COUNTED_CONTROLS: readonly string[] = ['callToActionText', 'assetGroupName', 'path1', 'path2'];

/**
 * Why a Performance Max create with no short description is held, as the clause the Implement tab's
 * creative error follows its section name with, worded once for the tab and the BFF's refusal (#5219). campaign-service
 * refuses that create before the budget (`validatePerformanceMaxCreative`, `pmax_creative.go`), but
 * the job reports only "platform campaign creation failed", so the reason has to be said here.
 */
export const GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_SHORTFALL = `needs at least one description of ${GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH} characters or fewer, which Google shows on small placements. Shorten one or add a short one; CJK and full-width characters count double.`;

/** {@link GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_SHORTFALL} as a whole sentence, the form the tab's creative error takes. */
export const GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_REFUSAL = `Performance Max creative ${GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_SHORTFALL}`;

/**
 * The Google channels that take search themes: Performance Max alone.
 *
 * A search theme is an asset group SIGNAL (campaign-service v1.0.31, linuxfoundation/lfx-v2-campaign-service#461): `validatePerformanceMaxSignals`
 * (`internal/platform/googleads/pmax_signals.go`) refuses it on every other channel, because only
 * Performance Max has asset groups. Refused there at preflight, before the budget mutate, so a theme
 * sent on Search produces no campaign at all. Not behind a deployment flag: the themes are free text
 * naming no account resource (`googleAdsPMaxAudienceSignalEnabled` gates the audience signal only).
 */
export const GOOGLE_CHANNELS_WITH_SEARCH_THEMES = ['performance-max'] as const;

/**
 * Upstream's per-asset-group search-theme ceiling (`pmax_signals.go`'s `maxSearchThemes`), checked on
 * the SUBMITTED list before any entry, as `validatePerformanceMaxSignals` checks it. Google's help page
 * still says 25; a `validateOnly` probe found 50.
 */
export const GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES = 50;

/**
 * Upstream's per-theme bound (`pmax_signals.go`'s `maxSearchThemeRunes`), counted in RUNES on the
 * trimmed text, as {@link GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} is.
 */
export const GOOGLE_ADS_MAX_SEARCH_THEME_RUNES = 80;

/**
 * Why search themes on a Performance Max create with no creative are held, worded once for the tab
 * and the BFF. A theme attaches to the asset group, and campaign-service creates the asset group only
 * from `performanceMaxCreative`, so `validatePerformanceMaxSignals` refuses themes without one before
 * the budget.
 */
export const GOOGLE_PERFORMANCE_MAX_SEARCH_THEMES_NEED_CREATIVE_REFUSAL =
  'Performance Max search themes attach to the asset group, and Google creates the asset group only from the Performance Max creative. Fill in the creative or remove the search themes, then create again.';

/**
 * The channels that take an audience signal (#5262): Performance Max alone. Like a search theme, the
 * signal is an asset group signal, and `validatePerformanceMaxSignals` (`pmax_signals.go`) refuses it on
 * every other channel before the budget mutate. Unlike the themes it names an existing Audience on the
 * shared account, so campaign-service also needs `global_marketing_ops` on the project and its own
 * deployment opt-in (`GOOGLE_ADS_PMAX_AUDIENCE_SIGNAL_ENABLED`).
 */
export const GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL = ['performance-max'] as const;

/**
 * The `googleAdsConfig` key the Performance Max audience signal rides under (#5262): ONE Google Ads
 * Audience for the asset group, as a bare audience id or a `customers/{customerId}/audiences/{id}`
 * resource name (`resolvePerformanceMaxAudience` in `pmax_signals.go`).
 */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_REQUEST_KEY = 'performanceMaxAudienceSignal' satisfies keyof CampaignCreateRequest;

/**
 * Why an audience signal on a Performance Max create with no creative is held, worded once for the tab
 * and the BFF: the signal attaches to the asset group, which campaign-service creates only from
 * `performanceMaxCreative`, so `validatePerformanceMaxSignals` refuses it without one before the budget.
 */
export const GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_NEED_CREATIVE_REFUSAL =
  'A Performance Max audience signal attaches to the asset group, and Google creates the asset group only from the Performance Max creative. Fill in the creative or remove the audience signal, then create again.';

/**
 * Shown on the Performance Max creative while some of its copy is still what the brief prefilled
 * (#4784). That copy makes the creative a started one, which Google refuses without its required
 * images, so the note says both ways forward.
 */
export const GOOGLE_PERFORMANCE_MAX_PREFILL_NOTICE =
  'Headlines, long headlines, descriptions and the business name are filled in from the brief where it has them. Add the required images below to create this asset group, or clear the copy to create the campaign without one.';

/**
 * The prefill notice per Google channel whose image creative the brief seeds (#4784, #1614): shown
 * on a section while some of its copy is still what the brief put there. Like Performance Max's, the
 * seeded copy makes the Demand Gen image ad and the responsive display ad started creatives, which
 * campaign-service refuses without their required images, and each channel still creates with no
 * creative at all ({@link GOOGLE_CREATIVE_REQUIRED_NOTICE}), so each note gives both ways forward.
 * Search's entry names only its business name, the one Search asset seeded (#6483). Its images are
 * never seeded (#5262), because campaign-service links them before the ad groups and a refusal there
 * leaves the campaign without its ads, so they are sent only when the operator adds them.
 */
export const GOOGLE_CREATIVE_PREFILL_NOTICES = {
  'demand-gen':
    'Headlines, descriptions and the business name are filled in from the brief where it has them. Add the required images below to create this ad, or clear the copy to create the campaign without one.',
  'performance-max': GOOGLE_PERFORMANCE_MAX_PREFILL_NOTICE,
  display:
    'Headlines, the long headline, descriptions, the business name and a call to action Google accepts are filled in from the brief where it has them. Add the required images below to create this ad, or clear the copy to create the campaign without one.',
  search: 'The business name is filled in from the brief where it has one. Ad images and a business logo are left for you to add below.',
} as const satisfies Partial<Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], string>>;

/**
 * The note over the Demand Gen video ad while copy the brief filled into it is still there (#7092). The video ad is
 * filled when the operator switches to it, never when the brief loads; YouTube videos and the logo stay theirs.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_PREFILL_NOTICE =
  'Headlines, long headlines, descriptions, the business name and a call to action Google accepts are filled in from the brief where it has them. Add a YouTube video and the square logo below to create this ad, or clear the copy to create the campaign without one.';

/**
 * Why a Google channel's creative is worth filling in, stated per channel.
 *
 * Not decoration. campaign-service ACCEPTS a create with no creative on all three of these
 * channels — the campaign and its budget are made, and the call returns success — so nothing
 * UPSTREAM tells an operator at create time that what they just made cannot serve. On all three
 * the refusal arrives later and elsewhere, at activation: an empty creative leaves `AdID` blank
 * (`demandgen.go:326`, `display.go:298`), the toggle finds no targets, and the activation gate
 * returns `ErrCampaignNotProvisioned` (`internal/dispatch/googleads.go:2561`, `:2687`). Performance
 * Max gets there by its own route, the asset-group check in `ToggleStatus`
 * (`internal/platform/googleads/pmax.go`). Either way it is discovered at launch.
 *
 * And the refusal is PERMANENT, which is why this sentence does not offer "add the ad" as the
 * remedy. Both inputs to the gate come from the persisted `Result` blob — `googleAdsToggleTargets`
 * (`internal/dispatch/googleads.go:2687`) and `googleAdsToggleAssetGroup` (`:2614`) each return
 * early on an empty `Result` and unmarshal nothing else, and the call site says so outright
 * (`:2083-2089`). Nothing re-reads Google. So an ad an operator adds by hand in the Ads UI is
 * never discovered, and activation from LFX stays refused for the life of the campaign. The
 * service's own gate message says the same of an adopted row: un-pausing "happens in Google Ads"
 * (`:2559-2560`).
 *
 * This is the standing line, shown on a section before anything is typed. The form also says it
 * about the current state, naming the channels that are actually empty, in the Implementation
 * tab's `googleCreativeEmptyWarning` — which is a warning and not a refusal, precisely because
 * upstream accepts this shape.
 */
export const GOOGLE_CREATIVE_REQUIRED_NOTICE =
  'Without creative this campaign is created as an empty shell: it has no ad and it cannot serve. Activating it from LFX is then refused permanently — adding the ad in Google Ads afterwards does not lift the refusal — so it has to be finished and launched in Google Ads, or recreated here with creative.';

/**
 * The Google channels whose campaign serves with its creative section left empty: Search (#5262).
 * Its ad is the headlines and descriptions above the section, and its campaign assets are each
 * optional (`validateSearchAssets` accepts none of them), so the Implementation tab neither shows
 * {@link GOOGLE_CREATIVE_REQUIRED_NOTICE} on it nor names it in the empty-creative warning.
 */
export const GOOGLE_CHANNELS_SERVING_WITHOUT_CREATIVE = ['search'] as const;

/**
 * The standing line on the Search creative section (#5262), in place of
 * {@link GOOGLE_CREATIVE_REQUIRED_NOTICE}. campaign-service links these assets to the campaign after
 * it exists (`createSearchCampaignAssets`, `search_assets.go`), in one request that either links them
 * all or none of them, and BEFORE the ad groups: `CreateCampaign` returns on a refusal there before
 * `createAdGroupsAndAds` runs (`campaign.go`, v1.0.35), so a refused asset leaves the campaign with
 * no ad group, ad or keyword. The line says so, because nothing else at create time does. The
 * Implementation tab seeds only the business name (#6483): campaign-service accepts it on its own and
 * checks its 25-unit width before any request, and the seed is fitted to that width, so it cannot be
 * refused for its width. Google can still refuse a name on its editorial rules, which is why the
 * section keeps this line and the prefill notice says the name came from the brief. The images are
 * sent only when the operator adds them.
 */
export const GOOGLE_SEARCH_ASSETS_NOTICE =
  'Optional. Ad images, a business logo and a business name are linked to the Search campaign after it is created and before its ads are added. If Google Ads refuses them, the campaign is left without its ads and keywords, and has to be finished in Google Ads or recreated. Leave them empty and the campaign serves on its ads alone.';

/** The standing line on each Google creative section: the empty-shell warning, except on Search ({@link GOOGLE_SEARCH_ASSETS_NOTICE}). */
export const GOOGLE_CREATIVE_SECTION_NOTICES = {
  'demand-gen': GOOGLE_CREATIVE_REQUIRED_NOTICE,
  'performance-max': GOOGLE_CREATIVE_REQUIRED_NOTICE,
  display: GOOGLE_CREATIVE_REQUIRED_NOTICE,
  search: GOOGLE_SEARCH_ASSETS_NOTICE,
} as const satisfies Record<(typeof GOOGLE_CHANNELS_WITH_CREATIVE)[number], string>;

/**
 * The bidding strategies campaign-service accepts, in the caller vocabulary it accepts them in.
 *
 * These are the Google Ads UI's own labels, lower-cased and hyphenated — not Google's proto names
 * — because that is the vocabulary `googleAdsConfig.biddingStrategy` is defined in
 * (`internal/dispatch/googleads.go`) and the one an operator reading the Ads UI already has.
 *
 * `target-cpa` and `target-roas` are not separate strategies upstream: Google folded them into
 * `maximize-conversions` and `maximize-conversion-value` with a target attached, and the client
 * keeps both spellings because the target-bearing one REQUIRES its number while the maximize- one
 * treats it as optional (`internal/platform/googleads/bidding.go`).
 */
export const GOOGLE_BIDDING_STRATEGIES = [
  'manual-cpc',
  'maximize-clicks',
  'maximize-conversions',
  'target-cpa',
  'maximize-conversion-value',
  'target-roas',
] as const;

/**
 * How each strategy is named in the picker — the Google Ads UI's own capitalisation.
 */
export const GOOGLE_BIDDING_STRATEGY_LABELS = {
  'manual-cpc': 'Manual CPC',
  'maximize-clicks': 'Maximize Clicks',
  'maximize-conversions': 'Maximize Conversions',
  'target-cpa': 'Target CPA',
  'maximize-conversion-value': 'Maximize Conversion Value',
  'target-roas': 'Target ROAS',
} as const satisfies Record<(typeof GOOGLE_BIDDING_STRATEGIES)[number], string>;

/**
 * Which strategies each channel will accept, copied set-for-set from campaign-service.
 *
 * Reproduced rather than widened, and the five sets genuinely disagree:
 * `searchBiddingStrategies` is every name; `demandGenBiddingStrategies` (campaign-service v1.0.31,
 * #474) is Maximize Clicks, Maximize Conversions, Target CPA and Maximize Conversion Value, each
 * accepted by a validateOnly probe with the non-shared budget every LFX create makes, and NOT Target
 * ROAS, which was not probed (a target ROAS is refused there under any strategy too — see
 * {@link GOOGLE_CHANNELS_WITHOUT_TARGET_ROAS}); `performanceMaxBiddingStrategies` is the four conversion-oriented ones, since
 * Performance Max has no manual bidding at all; `videoBiddingStrategies` is the two Google's
 * VIDEO_ACTION documentation names; and `displayBiddingStrategies` is the five automated ones —
 * manual CPC is omitted there because the client's Display ad-group payload carries no bid field,
 * not because Google refuses it.
 *
 * This is a picker's option list, so it cannot over-refuse: every entry is a value the dispatcher
 * accepts on that channel, and the refusals upstream still owns stay upstream's to make.
 */
export const GOOGLE_BIDDING_STRATEGIES_BY_CHANNEL = {
  search: GOOGLE_BIDDING_STRATEGIES,
  'demand-gen': ['maximize-clicks', 'maximize-conversions', 'target-cpa', 'maximize-conversion-value'],
  'performance-max': ['maximize-conversions', 'target-cpa', 'maximize-conversion-value', 'target-roas'],
  video: ['maximize-conversions', 'target-cpa'],
  display: ['maximize-clicks', 'maximize-conversions', 'target-cpa', 'maximize-conversion-value', 'target-roas'],
} as const satisfies Record<(typeof GOOGLE_CAMPAIGN_CHANNELS)[number], readonly (typeof GOOGLE_BIDDING_STRATEGIES)[number][]>;

/**
 * The strategy a channel bids with when the request names none.
 *
 * Shown as guidance only — the request still omits `biddingStrategy`, so the DISPATCHER picks the
 * default and these labels can never be the thing that chose it. They exist because "leave it to
 * the channel default" is a real answer an operator should be able to give knowingly, and
 * `defaultBiddingStrategy` (`internal/platform/googleads/bidding.go`) is where the answer lives.
 */
export const GOOGLE_BIDDING_DEFAULT_BY_CHANNEL = {
  search: 'manual-cpc',
  'demand-gen': 'maximize-clicks',
  'performance-max': 'maximize-conversions',
  video: 'maximize-conversions',
  display: 'maximize-conversions',
} as const satisfies Record<(typeof GOOGLE_CAMPAIGN_CHANNELS)[number], (typeof GOOGLE_BIDDING_STRATEGIES)[number]>;

/**
 * The strategy an events brief seeds the Google bidding picker with (#6522): Maximize Conversions,
 * what the paid team bids event campaigns with "across the board". Every channel accepts it
 * (`GOOGLE_BIDDING_STRATEGIES_BY_CHANNEL`), so one seed fits whichever types are ticked.
 */
export const GOOGLE_EVENT_BIDDING_STRATEGY = 'maximize-conversions' satisfies (typeof GOOGLE_BIDDING_STRATEGIES)[number];

/**
 * The LF Google Ads account's conversion action for event registrations, by name (#6522, #7217): the one action of the
 * account's "Event Registrations" goal, which the paid team optimises every event campaign for. An events brief picks
 * it once the account's list loads. That pick is not an account goal, so campaign-service makes it a campaign goal and,
 * because Google holds one goal per action list, reuses Event Registrations rather than creating another. Matched by
 * name because its id belongs to the account, not to this code.
 */
export const GOOGLE_EVENT_CONVERSION_ACTION_NAME = 'Events site - GA4 (web) confirmation_page_reached';

/** Under the conversion-action picker when the pick sets a campaign-level goal (#7140), reused or new (#7217). */
export const GOOGLE_CUSTOM_CONVERSION_GOAL_NOTE =
  'This pick is not one of the account goals, so LFX sets a campaign-level conversion goal in Google Ads: the goal that already holds exactly these actions (such as Event Registrations), or a new one. To use an account goal instead, pick every primary action of one category and source.';

/**
 * The strategies that carry a target CPA, and the ones that carry a target ROAS.
 *
 * Upstream REFUSES a target on a strategy that cannot carry it rather than dropping it, so these
 * two sets decide which field is even offered: a target CPA typed under Manual CPC would fail the
 * create, and one left behind after switching strategies would fail it just as surely.
 */
export const GOOGLE_BIDDING_CPA_STRATEGIES = ['maximize-conversions', 'target-cpa'] as const;
export const GOOGLE_BIDDING_ROAS_STRATEGIES = ['maximize-conversion-value', 'target-roas'] as const;

/**
 * The channels that take no target ROAS under any strategy: Demand Gen. `validateBiddingPlan`
 * (campaign-service v1.0.31) refuses a `targetRoas` there even under Maximize Conversion Value,
 * because the probe that opened that strategy on Demand Gen (#474) sent no target. A target CPA is
 * accepted there and sent in the same `targetCpa` field; campaign-service builds Demand Gen's
 * standalone `targetCpa` strategy from it.
 */
export const GOOGLE_CHANNELS_WITHOUT_TARGET_ROAS = ['demand-gen'] as const;

/**
 * The two spellings whose target is REQUIRED rather than optional.
 *
 * `target-cpa` with no CPA is not the same request as `maximize-conversions` — the operator named
 * the label whose whole content is the number — and upstream refuses it by name.
 */
export const GOOGLE_BIDDING_TARGET_REQUIRED_STRATEGIES = ['target-cpa', 'target-roas'] as const;

/**
 * The strategies under which Google Ads does not apply a device bid adjustment, apart from a -100%
 * device exclusion: Maximize Conversions, Maximize Conversion Value and Target ROAS (Google's "About
 * bid adjustments", https://support.google.com/google-ads/answer/2732132). Target CPA is NOT here:
 * Google applies a device adjustment there as an adjustment of the device's CPA target
 * (https://support.google.com/google-ads/answer/6268632), so a device adjustment is withheld under it
 * only by campaign-service's Manual-CPC-only rule (`validateBiddingPlan`), as under Maximize Clicks.
 * Names which of the two reasons `googleDeviceAdjustmentNotSentSentence` gives. Not the ad-schedule
 * rule, which is {@link GOOGLE_BIDDING_SCHEDULE_ADJUSTMENT_STRATEGIES} and refuses Target CPA as well.
 */
export const GOOGLE_DEVICE_ADJUSTMENT_IGNORED_STRATEGIES = [
  'maximize-conversions',
  'maximize-conversion-value',
  'target-roas',
] as const satisfies readonly (typeof GOOGLE_BIDDING_STRATEGIES)[number][];

/**
 * The strategies under which Google Ads applies an ad-schedule bid adjustment: Manual CPC and
 * Maximize Clicks. Google's "About bid adjustments"
 * (https://support.google.com/google-ads/answer/2732132) lists Maximize Clicks as honouring ad
 * schedule adjustments, and Smart Bidding (Maximize Conversions, Target CPA, Maximize Conversion
 * Value, Target ROAS) as not supporting them.
 *
 * Under Smart Bidding Google stores a schedule's bid modifier and does not bid it, so a window
 * adjusted under one of them would report a successful create and never bid differently.
 * campaign-service accepts such a modifier (its `validateBiddingPlan` refuses only device
 * adjustments), so LFX One refuses it in `googleAdScheduleRefusal`, which the Implementation tab and
 * the BFF both judge by. The windows themselves are honoured under every strategy; only the
 * percentage is held.
 */
export const GOOGLE_BIDDING_SCHEDULE_ADJUSTMENT_STRATEGIES = [
  'manual-cpc',
  'maximize-clicks',
] as const satisfies readonly (typeof GOOGLE_BIDDING_STRATEGIES)[number][];

/**
 * The channels LFX One sends a conversion-action list on at create time.
 *
 * campaign-service v1.0.31 applies the list as a campaign-level custom conversion goal after the
 * campaign exists (`applyCampaignConversionGoal`, `internal/platform/googleads/conversion_goal.go`),
 * on every channel, under any strategy: under a conversion strategy the campaign bids toward it,
 * and under Manual CPC or Maximize Clicks it decides what the campaign counts as a conversion
 * (`biddingOptimizesConversions`). With no list the campaign uses the account's own conversion
 * goals.
 *
 * Performance Max is left out by choice, not by an upstream refusal: its live reference campaign
 * uses the account's goals, and offering the list there is a separate decision. The section is
 * withheld on it, and a list entered on another channel is held with a notice rather than sent.
 */
export const GOOGLE_CONVERSION_ACTION_CHANNELS = ['search', 'demand-gen', 'video', 'display'] as const;

/** `maxConversionActions` in `internal/platform/googleads/bidding.go`. */
export const GOOGLE_ADS_MAX_CONVERSION_ACTIONS = 100;

/**
 * The two spellings a conversion action may be given in: a bare numeric id as read off the Google
 * Ads UI, or the full `customers/<id>/conversionActions/<id>` resource name a GAQL read returns.
 *
 * Mirrors `conversionActionIDRE` and `conversionActionResourceRE`. The CUSTOMER in a resource name
 * is deliberately not checked here — this application does not know the campaign's ad account, and
 * upstream refuses a foreign one by name before any mutate.
 */
export const GOOGLE_ADS_CONVERSION_ACTION_PATTERN = /^(?:\d+|customers\/\d+\/conversionActions\/\d+)$/;

/**
 * The bare numeric conversion action id — the short form of {@link
 * GOOGLE_ADS_CONVERSION_ACTION_PATTERN}.
 */
export const GOOGLE_ADS_CONVERSION_ACTION_ID_PATTERN = /^\d+$/;

/**
 * The full `customers/<id>/conversionActions/<id>` resource name ONLY — the long form of
 * {@link GOOGLE_ADS_CONVERSION_ACTION_PATTERN}, which also accepts a bare id. Group 1 is the trailing
 * conversion action id, so a reader can check it names the same action as the row's own `id`.
 */
export const GOOGLE_ADS_CONVERSION_ACTION_RESOURCE_PATTERN = /^customers\/\d+\/conversionActions\/(\d+)$/;

/**
 * Why the Implement tab's conversion-action picker offers no list. Each ends by pointing at the
 * free-text box, which works exactly as it did before the picker:
 * - `forbidden`: the BFF said this caller may not read the list
 *   (`CampaignListResult.googleConversionActionsEnabled` is false), so no request is made. The list
 *   names every foundation's actions on the shared account, so only a caller holding
 *   `global_marketing_ops` on the project (the LF marketing team) is answered, as campaign-service
 *   answers (linuxfoundation/lfx-v2-campaign-service#486).
 * - `unavailable`: the read was made and answered 403 or 404. The BFF had already said the caller may
 *   read it, so a 403 means the relation changed between the two checks or campaign-service's gateway
 *   refused it; a 404 is the BFF route off, or campaign-service's NotFound for the project.
 * - `failed`: anything else — the BFF's own coded 503 when the access check could not be made
 *   (`GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_CODE`), campaign-service's 400, 500 or 503 (including an
 *   account holding more than 500 enabled actions, which does not clear on retry), or no answer at all.
 */
export const GOOGLE_CONVERSION_ACTION_PICKER_REASONS = {
  forbidden: "Your account can't list this Google Ads account's conversion actions. Enter their ids below instead.",
  unavailable: "The conversion action list isn't available here yet. Enter their ids below instead.",
  failed: "The conversion action list couldn't be read for this project's Google Ads account. Enter their ids below instead.",
} as const;

/** What the picker says while its list is being read. */
export const GOOGLE_CONVERSION_ACTION_PICKER_LOADING = "Loading this account's conversion actions…";

/**
 * What the picker says when the account has no enabled conversion action. A blank box sends no
 * `conversionActions`, so the campaign uses the account's own conversion goals.
 */
export const GOOGLE_CONVERSION_ACTION_PICKER_EMPTY =
  "This Google Ads account has no enabled conversion actions. Enter ids below or leave the box blank to use the account's own goals.";

/** Why the Meta custom-audience picker has no list, one sentence each; the typed id boxes still add an id. */
export const META_CUSTOM_AUDIENCE_PICKER_REASONS = {
  unavailable: "The custom audience picker isn't available here. Enter audience ids instead.",
  failed: "The custom audiences couldn't be read for this project's Meta ad account. Enter audience ids instead.",
} as const;
export const META_CUSTOM_AUDIENCE_PICKER_LOADING = "Loading this ad account's custom audiences…";
export const META_CUSTOM_AUDIENCE_PICKER_EMPTY = 'This Meta ad account has no custom audiences to pick from. Enter audience ids instead.';
export const META_CUSTOM_AUDIENCE_PICKER_TRUNCATED = "This ad account has more custom audiences than the picker shows. If one isn't listed, enter its id.";

/**
 * Why the Implement tab's audience segment picker has no list, one sentence each; the typed box below
 * it still adds a resource name. The section only shows for a caller the route admits, so a 403 or 404
 * after that is the deployment or the gateway, not the caller.
 */
export const GOOGLE_USER_LIST_PICKER_REASONS = {
  unavailable: "The user list picker isn't available here. Enter a user list resource name below instead.",
  failed: "The user lists couldn't be read for this project's Google Ads account. Enter a user list resource name below instead.",
} as const;

/** What the audience segment picker says while its list is being read. */
export const GOOGLE_USER_LIST_PICKER_LOADING = "Loading this account's user lists…";

/** What the audience segment picker says when the account has no user list to offer. */
export const GOOGLE_USER_LIST_PICKER_EMPTY = 'This Google Ads account has no user lists to pick from. Enter a resource name below instead.';

/** What the audience segment picker says when upstream returned only part of the account's lists. */
export const GOOGLE_USER_LIST_PICKER_TRUNCATED = "This account has more user lists than the picker shows. If one isn't listed, enter its resource name below.";

/**
 * Why the Implement tab's Audience pickers (the Demand Gen audience and the Performance Max audience
 * signal, #5262) have no list, one sentence each. The picker shows
 * only for a caller the route admits, so a 403 or 404 after that is the deployment or the gateway, not
 * the caller.
 */
export const GOOGLE_AUDIENCE_PICKER_REASONS = {
  unavailable: "The Audience picker isn't available here, so no Audience can be picked.",
  failed: "The Audiences couldn't be read for this project's Google Ads account, so no Audience can be picked.",
} as const;

/** What an Audience picker says while its list is being read. */
export const GOOGLE_AUDIENCE_PICKER_LOADING = "Loading this account's Audiences…";

/** What an Audience picker says when the account has no Audience to offer. */
export const GOOGLE_AUDIENCE_PICKER_EMPTY = 'This Google Ads account has no Audiences to pick from. Build one in Google Ads first.';

/** What an Audience picker says when upstream returned only part of the account's Audiences. */
export const GOOGLE_AUDIENCE_PICKER_TRUNCATED = 'This account has more Audiences than the picker shows: only the first 500 by name are listed.';

/**
 * The kinds `GET /api/campaigns/google/audiences` reads (#5262), each one `type` of campaign-service
 * `list-google-ads-audiences` (#504, #517): `audience` for the Demand Gen audience picker, the default, and
 * the four Display audience kinds that are not user lists, `combined_audience` among them (#7603,
 * lfx-v2-campaign-service#972).
 */
export const GOOGLE_ADS_AUDIENCE_READ_TYPES = ['audience', 'custom_audience', 'custom_interest', 'user_interest', 'combined_audience'] as const;

/**
 * The resource collection each read type's entries name, `customers/<id>/<collection>/<id>`: the only rows
 * the BFF passes on for that type, as campaign-service's create refuses any other in the field it fills.
 */
export const GOOGLE_ADS_AUDIENCE_READ_COLLECTIONS = {
  audience: 'audiences',
  custom_audience: 'customAudiences',
  custom_interest: 'customInterests',
  user_interest: 'userInterests',
  combined_audience: 'combinedAudiences',
} as const satisfies Record<(typeof GOOGLE_ADS_AUDIENCE_READ_TYPES)[number], string>;

/** The longest `q` campaign-service's audience read accepts (`list-google-ads-audiences`, `MaxLength(100)`). */
export const GOOGLE_ADS_AUDIENCE_QUERY_MAX_LENGTH = 100;

/** Google's UserListType values in the words the Google Ads UI uses for them; the picker shows any other value in sentence case. */
export const GOOGLE_USER_LIST_TYPE_LABELS: Readonly<Record<string, string>> = {
  CRM_BASED: 'Customer list',
  RULE_BASED: 'Website visitors',
  LOGICAL: 'Combined list',
  SIMILAR: 'Similar audience',
  BASIC: 'Remarketing list',
  LOOKALIKE: 'Lookalike',
};

/**
 * The groups the audience segment picker's type filter narrows by (#6558), in the order it offers them.
 * One account mixes customer lists, visitor remarketing and combined lists in one long list, and operators
 * look for one kind at a time. `types` are the Google UserListType values in the group; a type in no group
 * falls under `other`, so a type Google adds later is still listed.
 */
export const GOOGLE_USER_LIST_TYPE_GROUPS = [
  { id: 'crm', label: 'Customer lists (CRM, HubSpot)', types: ['CRM_BASED'] },
  { id: 'rule', label: 'Website and app visitors', types: ['RULE_BASED', 'BASIC'] },
  { id: 'combined', label: 'Combined lists', types: ['LOGICAL'] },
  { id: 'other', label: 'Other', types: [] },
] as const satisfies readonly { id: string; label: string; types: readonly string[] }[];

/** The type filter's value that narrows nothing, and its label. */
export const GOOGLE_USER_LIST_TYPE_FILTER_ALL = { value: 'all', label: 'All types' } as const;

/** The picker's empty text while the type filter narrows the list, so an empty result reads as the filter's doing. */
export const GOOGLE_USER_LIST_PICKER_NO_MATCH_OF_TYPE = 'No user list of this type matches';

/**
 * The numeric bounds campaign-service applies to the three money/ratio fields, in whole units of
 * the ad ACCOUNT's currency (no FX anywhere in this path) except `targetRoas`, which is a RATIO:
 * 4 means four units of conversion value per unit spent, not 400%.
 *
 * Reproduced from `minCPCBid`/`maxCPCBid` (`adgroup_ad.go`) and `minTargetCPA`/`maxTargetCPA` /
 * `minTargetROAS`/`maxTargetROAS` (`bidding.go`). Equal, never tighter: a bound narrower than
 * upstream's would refuse a create Google would have accepted.
 */
export const GOOGLE_ADS_BIDDING_BOUNDS = {
  cpcBid: { min: 0.01, max: 100_000 },
  targetCpa: { min: 0.01, max: 1_000_000 },
  targetRoas: { min: 0.01, max: 1000 },
} as const;

/**
 * The one dispatch-failure sentence whose reason token this application turns into a next step:
 * a PROJECT connection that exists but cannot be used. Mirrors the `ErrConnectionNotUsable` arm
 * of `DispatchFailureMessage` (`internal/service/dispatch_failure.go` in
 * lfx-v2-campaign-service, issue #208) completed by `reasonSuffix`:
 * `this project's <provider> connection cannot be used as configured (reason: <token>); nothing was sent`.
 *
 * Anchored at both ends and the token restricted to `[a-z_]`, so only that fixed sentence
 * matches. The backend builds it from a fixed format, its own provider name and a token from
 * `unusableConnectionReason`'s fixed vocabulary (`internal/service/connection.go`) — never from
 * upstream text — so nothing a platform said can reach the capture groups. The LF SYSTEM
 * connection's sentence is deliberately not matched: that connection is not the project's to
 * repair, so a project-level next step would send the operator to the wrong place.
 */
export const CAMPAIGN_DISPATCH_CONNECTION_NOT_USABLE_PATTERN =
  /^this project's ([a-z][a-z-]*) connection cannot be used as configured \(reason: ([a-z_]+)\); nothing was sent$/;

/**
 * Operator next step per connection reason token, `{platform}` standing for the platform's label.
 *
 * Covers only the tokens whose remedy an operator can apply to the project connection. The
 * service-side tokens (`token_request_rejected`, `account_discovery_rejected`, the `*_unwired`
 * probes) and the ambiguous ones (`provider_config_invalid`, `application_credentials_invalid`)
 * are left out on purpose: a missing entry renders the backend's sentence verbatim, which is the
 * honest answer when this application has no remedy to offer.
 *
 * Every step is a handoff naming who can apply it: campaign users have no controls for project
 * connections in this application, so each one reads "Ask an LFX administrator to …" — the same
 * phrasing the Monitoring tab's connection notices use (`monitoring-tab.component.ts`).
 */
export const CAMPAIGN_DISPATCH_CONNECTION_REASON_NEXT_STEPS: Readonly<Record<string, string>> = {
  account_not_selected: "Ask an LFX administrator to choose an ad account on this project's {platform} connection, then create again.",
  connection_inactive: "Ask an LFX administrator to reactivate this project's {platform} connection, then create again.",
  credentials_undecodable: "Ask an LFX administrator to reconnect this project's {platform} connection to save fresh credentials, then create again.",
  credentials_incomplete: "Ask an LFX administrator to reconnect this project's {platform} connection to save fresh credentials, then create again.",
  credential_blob_malformed: "Ask an LFX administrator to reconnect this project's {platform} connection to save fresh credentials, then create again.",
  credentials_absent: "Ask an LFX administrator to reconnect this project's {platform} connection to save fresh credentials, then create again.",
  credentials_expired: "Ask an LFX administrator to re-authorize this project's {platform} connection, then create again.",
};

/**
 * Endings of the dispatch-failure sentences that campaign-service emits ONLY once it has proved
 * nothing was created on the platform and released the claim (`preCreate` in
 * `DispatchFailureMessage`, `internal/service/dispatch_failure.go` in lfx-v2-campaign-service).
 * Each is the fixed tail of a `fmt.Sprintf` format whose only variables are the provider name, a
 * reason token and an HTTP status number — never upstream text:
 *
 * - `; nothing was sent` — no project connection, undecryptable credentials, an unusable project
 *   or LF system connection, a missing LF system connection;
 * - `so nothing was sent; the connection may need re-authorizing` — a token refresh failure;
 * - `; nothing was created` — the platform answered a non-2xx before anything was created;
 * - `; the connection is not at fault` — a defect in campaign-service stopped the create before
 *   anything was sent.
 *
 * The one verbatim text that arm can return, a service-authored pre-flight refusal, is likewise
 * returned only on the `preCreate` path, so even a refusal that happened to end in one of these
 * still describes a create that never happened. Every sentence for the opposite case (`preCreate`
 * false) reads "could not be confirmed … verify on the platform before retrying" and matches none
 * of them, and none of the orchestrator's other fixed `res.Error` strings does either.
 *
 * A match is a FACT (nothing was created), not advice: whether the operator can fix the cause is
 * what `CAMPAIGN_DISPATCH_CONNECTION_REASON_NEXT_STEPS` answers, row by row.
 *
 * Text, not a field: the wire carries no machine-readable pre-create flag yet. A reworded
 * backend sentence stops matching and the row falls back to "could not be confirmed" — the
 * over-warning direction — so drift can never upgrade an unconfirmed row to "nothing created".
 */
export const CAMPAIGN_DISPATCH_NOTHING_CREATED_SUFFIXES: readonly string[] = [
  '; nothing was sent',
  'so nothing was sent; the connection may need re-authorizing',
  '; nothing was created',
  '; the connection is not at fault',
];

/** {@link GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS}' entries; `satisfies` refuses a key the interface does not have. */
const DISPLAY_DEMOGRAPHIC_KEY_TUPLE = [
  'ageRanges',
  'genders',
  'incomeRanges',
  'parentalStatuses',
] as const satisfies readonly (keyof GoogleDisplayDemographics)[];

/**
 * The keys of a demographic targeting object — Display's (`displayDemographics`) and a Demand Gen ad
 * group's (`demandGenDemographics`, a group's `demographics`), which take the same four lists — in the
 * order campaign-service v1.0.35's `validateDisplayDemographics` judges them. Exhaustive against
 * `GoogleDisplayDemographics` both ways: the tuple's `satisfies` refuses a key the interface lacks, and
 * this declared type collapses to `never` when the interface has a key the tuple lacks, so a renamed or
 * added key fails to compile here.
 */
export const GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS: [Exclude<keyof GoogleDisplayDemographics, (typeof DISPLAY_DEMOGRAPHIC_KEY_TUPLE)[number]>] extends [never]
  ? typeof DISPLAY_DEMOGRAPHIC_KEY_TUPLE
  : never = DISPLAY_DEMOGRAPHIC_KEY_TUPLE;

/** The longest HubSpot UTM token the planning tab accepts when typed by hand (#6552). */
export const HUBSPOT_UTM_TOKEN_MAX_LENGTH = 256;

/**
 * The paid-media reviewer's job lists for Google event ad copy (#7002, review item A6, "Event Ad Copy Rules for Google
 * Ads"). Google can show any two headlines side by side, so each of the Search ad's 15 headlines does one job and no two
 * do the same one. The counts add up to 11 at least and 15 at most, so 15 headlines fit without doubling a one-off job.
 */
export const GOOGLE_SEARCH_HEADLINE_JOBS: readonly GoogleHeadlineJob[] = [
  { job: 'event name (its own headline; it and the register headline are the only two that name the event)', count: '1' },
  { job: 'register call to action', count: '1' },
  { job: 'date', count: '1' },
  { job: 'venue or city', count: '1' },
  { job: 'format (keynotes, workshops, hands-on labs)', count: '1-2' },
  { job: 'speaker groups (maintainers, end users, project leads)', count: '1-2' },
  { job: 'topics', count: '1-2' },
  { job: 'positioning (what sets it apart, as a concrete fact)', count: '1-2' },
  { job: 'what it is (a conference, a summit, a hackathon)', count: '1' },
  { job: 'community', count: '1' },
  { job: 'host or organizer', count: '1' },
];

/**
 * How far under its limit the copy prompt asks a Google description to start (#7031, #7088): 80 of Search's and Demand
 * Gen's 90, the low end of the paid-media reviewer's "80 to 88 out of 90".
 */
export const GOOGLE_DESCRIPTION_PROMPT_FLOOR_MARGIN = 10;

/**
 * How far under its limit the copy prompt asks a Google description to stop (#7088): 88 of 90, the high end of the
 * reviewer's span. The two characters left are what keeps a line the model miscounts slightly from being cut; a line
 * that still runs past the limit is sent back once to be rewritten (`googleDescriptionsToRewrite`).
 */
export const GOOGLE_DESCRIPTION_PROMPT_CEILING_MARGIN = 2;

/** The most tokens the one call that rewrites over-long Google descriptions may answer with (#7088). */
export const GOOGLE_DESCRIPTION_REWRITE_MAX_TOKENS = 1024;

/** The most tokens the one call that rewrites generated Reddit headlines with no whole sentence in the limit may answer with (#7476). */
export const REDDIT_HEADLINE_REWRITE_MAX_TOKENS = 512;

/** The most tokens the one call that writes the drafted sitelinks' description lines may answer with (#7093). */
export const GOOGLE_SITELINK_DESCRIPTION_MAX_TOKENS = 1024;

/** Characters per word, space included, that turn the description ceiling into a word count for the prompt (#7031). */
export const GOOGLE_DESCRIPTION_PROMPT_CHARS_PER_WORD = 6.5;

/** The Search ad's four descriptions: four different reasons, in this order (#7002). */
export const GOOGLE_SEARCH_DESCRIPTION_REASONS: readonly string[] = [
  'who it is for and the outcome',
  'what you will learn, and from whom',
  'logistics (date and place) and a call to action',
  'team and community value',
];

/**
 * The direct-response line of an event brief's Demand Gen copy prompt (#7218): LF Ads asked for stronger, event-specific
 * headlines for the prospecting audience Demand Gen reaches. Concrete lines beat positioning claims by far on click rate
 * ("Event Ad Copy Rules for Google Ads").
 */
export const GOOGLE_DEMAND_GEN_DIRECT_RESPONSE_PROMPT =
  'Direct response: these ads reach people who have not heard of the event, so every headline and long headline says something concrete that only this event offers (a format, speaker group, topic or community, in concrete words; this does not mean naming the event in more headlines) and gives a reason to register. Never generic positioning such as "The Premier Event" or "Where Innovation Happens". At least one long headline is a plain invitation to register that names the event and its dates, and its city, or that it is online for a virtual event.';

/**
 * The Demand Gen ad's five headlines take one job each from this list (#7002): short forms of
 * {@link GOOGLE_SEARCH_HEADLINE_JOBS}, keep the two in step. These reach people who are not searching for the event, so
 * only one names it.
 */
export const GOOGLE_DEMAND_GEN_HEADLINE_JOBS: readonly string[] = [
  'event name, with its date or place',
  'format',
  'speaker groups',
  'topics',
  'community',
  'host or organizer',
];

/**
 * Words that do not count when two lines of Google ad copy are compared for overlap (#7013): the paid-media reviewer's
 * stopword list from "Event Ad Copy Rules for Google Ads", as their checker has it.
 */
export const GOOGLE_COPY_WARNING_STOPWORDS: readonly string[] = [
  'the',
  'a',
  'an',
  'and',
  '&',
  '+',
  'for',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'with',
  'from',
  'your',
  'our',
  'is',
  'are',
  'it',
  'this',
  'that',
];

/**
 * Clipped forms the reviewer asks to spell out (#7013): "NA" for North America, a short month ("Oct 22"), "cert" for
 * certification, "conf" for conference, and a count of days ("2 Days"). Audience-standard short forms (AI, MCP, API) are
 * not listed, so they pass. Case matters for "NA" and the months, so "na" inside a word or "Mar" as a name's start is
 * not caught by accident.
 */
export const GOOGLE_COPY_CLIPPED_FORMS: readonly RegExp[] = [
  /\bNA\b/u,
  /\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b\.?(?=\s*\d)/u,
  /\bcerts?\b/iu,
  /\bconfs?\b/iu,
  /\b\d+\s+days?\b/iu,
];

/** Job, salary or hiring promises (#7013), from the reviewer's phrase list: hired, salary, resume, employers, hiring managers. */
export const GOOGLE_COPY_JOB_PROMISE_PATTERNS: readonly RegExp[] = [
  /\bhired\b/iu,
  /\bsalar(?:y|ies)\b/iu,
  /\bresumes?\b/iu,
  /\bemployers?\b/iu,
  /\bhiring\s+managers?\b/iu,
  /\bhigher[\s-]paying\b/iu,
];

/**
 * The share of its limit a line of Google ad copy has to reach before it is no longer well under it (#7013), as the
 * reviewer set them: a headline 24 of 30, a description 80 of 90 (their "write to the limit" range starts there) and a
 * path 12 of 15. A display ad's long headline (#7399) is as wide as a description, so it is held to the description's share.
 */
export const GOOGLE_COPY_NEAR_CAP_SHARE: Readonly<Record<'headline' | 'description' | 'longHeadline' | 'path', number>> = {
  headline: 0.8,
  description: 80 / 90,
  longHeadline: 80 / 90,
  path: 0.8,
};

/** The platform each structured-copy block of a brief belongs to (#7313, `campaign-brief-merge.utils`). Microsoft has no block: its content is the shared search keywords. */
export const CAMPAIGN_BRIEF_COPY_KEY_PLATFORM: Readonly<Record<string, CampaignPlatform>> = {
  google_search: 'google-ads',
  google_display: 'google-ads',
  demand_gen: 'google-ads',
  linkedin_sponsored: 'linkedin-ads',
  reddit_promoted: 'reddit-ads',
  meta_ads: 'meta-ads',
  x_promoted: 'twitter-ads',
};

/** Each platform with typed copy on a brief, and the field holding it: a merge replaces the two together (#7313). */
export const CAMPAIGN_BRIEF_TYPED_COPY = [
  ['linkedin-ads', 'linkedInCopy'],
  ['reddit-ads', 'redditCopy'],
  ['meta-ads', 'metaCopy'],
] as const;

/** Each brief field the BFF stores under the stored brief's `copy`, with its key there (#7313, `toBriefInput`). */
export const CAMPAIGN_BRIEF_STORED_COPY_FIELDS = [
  ['linkedInCopy', 'linkedIn'],
  ['redditCopy', 'reddit'],
  ['metaCopy', 'meta'],
  ['googleCallouts', 'googleCallouts'],
  ['googleSitelinks', 'googleSitelinks'],
  ['googleStructuredSnippets', 'googleStructuredSnippets'],
  ['negativeKeywords', 'negativeKeywords'],
] as const;
