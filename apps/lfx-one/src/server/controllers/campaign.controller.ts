// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Deep path, NOT the `@lfx-one/shared/utils` barrel, and deliberately so: the barrel
// re-exports `form.utils`, which imports `@angular/forms`. A server spec that pulls the
// barrel in dies with "PlatformLocation needs to be compiled using the JIT compiler".
// Verified by switching to the barrel and watching the suite fail.
import { campaignListBriefScope } from '@lfx-one/shared/utils/campaign-capability-read.utils';
import { parseBriefMergeQuery } from '@lfx-one/shared/utils/campaign-brief-merge.utils';
import { emailLinkDestinations, emailLinkMatchKey, hasVisibleHtmlText, sanitizeDisplayText, stripResourceLoadingHtml } from '@lfx-one/shared/utils/html-utils';
import { campaignAbandonSaved } from '@lfx-one/shared/utils/campaign-abandon.utils';
import { normalizeDriveShareLink } from '@lfx-one/shared/utils/drive-link.utils';
import { isUuid } from '@lfx-one/shared/utils/string.utils';
import { canonicalHttpUrl } from '@lfx-one/shared/utils/url.utils';
import {
  isCampaignEmailHeroImageMimeType,
  normalizeCampaignEmailHeroAlt,
  sniffCampaignEmailHeroImageMimeType,
} from '@lfx-one/shared/utils/campaign-email-hero-image.utils';
import { campaignSurveySourceTextTooLong, deriveNewsletterSlug, normalizeSponsors } from '@lfx-one/shared/utils/campaign.utils';
import { campaignMonitorScope, withAccountWideSystemAccountRead, withRecordedProjects } from '@lfx-one/shared/utils/campaign-monitor-scope.utils';
import { refineKeywordsRequired } from '@lfx-one/shared/utils/campaign-social-copy-check.utils';
import { withRelatedMatches } from '@lfx-one/shared/utils/campaign-hubspot-event-match.utils';
import {
  redditRetargetingAudienceCheck,
  redditRetargetingAudienceCreatePayload,
  redditRetargetingAudienceFromPayload,
} from '@lfx-one/shared/utils/campaign-reddit-retargeting-audience.utils';
import {
  googleCampaignConventionName,
  googleDemandGenAdGroupNameField,
  googleDemandGenSingleAdGroupBoundName,
  googleDisplayAdGroupNameField,
} from '@lfx-one/shared/utils/campaign-google-name.utils';
import { googleSearchKeywordGroups } from '@lfx-one/shared/utils/campaign-google-keyword-groups.utils';
import {
  googleSharedNegativeKeywordListsPayload,
  googleSharedNegativeKeywordListsRefusal,
  isGoogleSharedNegativeKeywordListResourceName,
} from '@lfx-one/shared/utils/campaign-google-shared-negative-lists.utils';
import { normalizeTwitterGeoTargets, twitterGeoTargetsRefusal, twitterTweetTextError } from '@lfx-one/shared/utils/campaign-twitter.utils';
import { twitterGoalRefusal, twitterWebsiteConversionsForCaller } from '@lfx-one/shared/utils/campaign-twitter-event-goal.utils';
import { resolveLinkedInTargetingProfileId, roundUsdToCentsLikeGo } from '@lfx-one/shared/utils/campaign-linkedin.utils';
import { correctLinkedInGeoTargets, linkedInConfigKeyRefusal } from '@lfx-one/shared/utils/campaign-linkedin-config.utils';
import { linkedInGeoSearchLocations, linkedInGeoSearchQueryRefusal } from '@lfx-one/shared/utils/campaign-linkedin-geo.utils';
import {
  isLinkedInTargetingSearchFacet,
  linkedInAudienceSegments,
  linkedInTargetingSearchEntities,
} from '@lfx-one/shared/utils/campaign-linkedin-targeting-lookup.utils';
import { linkedInConfigNamesLeadGenForm, linkedInLeadForms, linkedInLeadGenRefusal } from '@lfx-one/shared/utils/campaign-linkedin-lead-gen.utils';
import { linkedInConfigNamesConversions, linkedInConversionRules, linkedInObjectiveRefusal } from '@lfx-one/shared/utils/campaign-linkedin-objective.utils';
import { linkedInScheduleEndDateShapeRefusal } from '@lfx-one/shared/utils/campaign-linkedin-schedule-update.utils';
import { isCampaignSchedulePlatform } from '@lfx-one/shared/utils/campaign-schedule-update.utils';
import { linkedInTargetingNamesSegments, linkedInTargetingRefusal } from '@lfx-one/shared/utils/campaign-linkedin-targeting.utils';
import { linkedInTargetingUpdateGeoUrns, linkedInTargetingUpdateRefusal } from '@lfx-one/shared/utils/campaign-linkedin-targeting-update.utils';
import { redditTargetingUpdateBodyFromRequest } from '@lfx-one/shared/utils/campaign-reddit-targeting-update.utils';
import { REDDIT_TARGETING_UPDATE_PLATFORM } from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import { redditCreateConfigRefusal } from '@lfx-one/shared/utils/campaign-reddit-create.utils';
import { redditPixelsFromPayload } from '@lfx-one/shared/utils/campaign-reddit-pixels.utils';
import {
  redditConfigNamesCustomAudiences,
  redditCustomAudienceQuery,
  redditCustomAudiencesFromPayload,
} from '@lfx-one/shared/utils/campaign-reddit-custom-audiences.utils';
import { linkedInTextAdAssetField, linkedInTextAdsRefusal } from '@lfx-one/shared/utils/campaign-linkedin-text-ads.utils';
import { compactLinkedInVariantFields, linkedInVariantFieldsRefusal } from '@lfx-one/shared/utils/campaign-linkedin-variant-fields.utils';
import { linkedInVideoVariantsRefusal } from '@lfx-one/shared/utils/campaign-linkedin-video.utils';
import { linkedInCarouselRefusal } from '@lfx-one/shared/utils/campaign-linkedin-carousel.utils';
import { linkedInBoostRefusal } from '@lfx-one/shared/utils/campaign-linkedin-boost.utils';
import { linkedInDeliveryOptionsRefusal } from '@lfx-one/shared/utils/campaign-linkedin-delivery-options.utils';
import { linkedInConfigIsDocument, linkedInDocumentRefusal } from '@lfx-one/shared/utils/campaign-linkedin-document.utils';
import { linkedInTargetCostRefusal } from '@lfx-one/shared/utils/campaign-linkedin-target-cost.utils';
import { linkedInEngagementRefusal } from '@lfx-one/shared/utils/campaign-linkedin-engagement.utils';
import { linkedInLocationFacetRefusal } from '@lfx-one/shared/utils/campaign-linkedin-location-facet.utils';
import { linkedInCreativeSelectionRefusal } from '@lfx-one/shared/utils/campaign-linkedin-creative-rotation.utils';
import { isCreativeAssetRole } from '@lfx-one/shared/utils/campaign-creative-asset-role.utils';
import {
  googleAdScheduleRefusal,
  googleAdsDevicesOn,
  googleDeviceBidModifierRefusal,
  googleEffectiveBiddingStrategy,
  googleExcludedAgeRangesRefusal,
  googleExcludedGendersRefusal,
  googleExcludedGeoListRefusal,
  googleUpperCodeList,
} from '@lfx-one/shared/utils/campaign-google-criteria.utils';
import { googleGeoTargetTypeField, googleGeoTargetTypeRefusal } from '@lfx-one/shared/utils/campaign-google-geo-target-type.utils';
import {
  googleAdGroupDemographicExclusionsRefusal,
  googleDemandGenDemographicsMalformed,
  googleDemandGenDemographicsRefusal,
  googleDisplayDemographicsCarried,
  googleDisplayDemographicsRefusal,
  googleObservedDemographicsRefusal,
} from '@lfx-one/shared/utils/campaign-google-demographics.utils';
import { campaignCreateNegativeKeywordsRefusal } from '@lfx-one/shared/utils/campaign-create-negative-keywords.utils';
import {
  googleAdditionalSearchAdsRefusal,
  googleCreateNegativeKeywordsRefusal,
  googleSearchAdCopyWidthRefusal,
  googleSearchAdPathsRefusal,
} from '@lfx-one/shared/utils/campaign-google-search-ads.utils';
import { googleKeywordBidsRefusal } from '@lfx-one/shared/utils/campaign-google-keyword-bids.utils';
import { googleAdditionalSearchAdsPinsRefusal, googleRsaPinsRefusal } from '@lfx-one/shared/utils/campaign-google-rsa-pins.utils';
import { googleCountdownDisabledRefusal, googleCountdownRefusal, googleCountdownWire } from '@lfx-one/shared/utils/campaign-google-countdown.utils';
import {
  GOOGLE_CREATIVE_WIRE_FIELDS,
  GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS,
  googleCallToActionRefusal,
  googleCreativeEntriesRefusal,
  googlePerformanceMaxSearchThemesRefusal,
  googlePerformanceMaxShortDescriptionMissing,
} from '@lfx-one/shared/utils/campaign-google-creative.utils';
import { googleDemandGenAdGroupsRefusal, googleDemandGenAdsRefusal } from '@lfx-one/shared/utils/campaign-google-demand-gen-ad-groups.utils';
import { googleDisplayAdGroupsRefusal } from '@lfx-one/shared/utils/campaign-google-display-ad-groups.utils';
import { googleChannelSettingsFields, googleChannelSettingsRefusal } from '@lfx-one/shared/utils/campaign-google-channel-settings.utils';
import { googleDemandGenChannelsField, googleDemandGenChannelsRefusal } from '@lfx-one/shared/utils/campaign-google-demand-gen-channels.utils';
import { googleFrequencyCapField, googleFrequencyCapRefusal } from '@lfx-one/shared/utils/campaign-google-frequency-cap.utils';
import { googleContentLabelsField, googleContentLabelsRefusal } from '@lfx-one/shared/utils/campaign-google-content-suitability.utils';
import { googleTrackingFields, googleTrackingRefusal } from '@lfx-one/shared/utils/campaign-google-tracking.utils';
import { googleTotalBudgetField, googleTotalBudgetRefusal } from '@lfx-one/shared/utils/campaign-google-total-budget.utils';
import {
  googleCombinedAudiencesRefusal,
  googleDisplayAudiencesCarried,
  googleDisplayAudiencesRefusal,
  googleDisplayAudiencesTypeRefusal,
} from '@lfx-one/shared/utils/campaign-google-display-audiences.utils';
import { googleExcludedPlacementsRefusal } from '@lfx-one/shared/utils/campaign-google-placements.utils';
import {
  isRedditTargetingSearchType,
  redditTargetingSearchOptions,
  redditTargetingSearchRefusal,
} from '@lfx-one/shared/utils/campaign-reddit-targeting-search.utils';
import { googleDemandGenVideoCreativeRefusal } from '@lfx-one/shared/utils/campaign-google-demand-gen-video.utils';
import {
  googleCampaignAudienceSegmentFault,
  googleCampaignAudienceSegmentsRefusal,
  googleSearchExcludedUserListsRefusal,
} from '@lfx-one/shared/utils/campaign-google-user-lists.utils';
import { compactMetaTargeting, metaAdSetsRuleRefusal } from '@lfx-one/shared/utils/campaign-meta-ad-sets.utils';
import { metaAudienceTargetingRefusal, metaTargetingNamesCustomAudiences } from '@lfx-one/shared/utils/campaign-meta-audience-targeting.utils';
import {
  compactMetaAdOptions,
  metaAdOptionAnswer,
  metaAdOptionOffMessage,
  metaAdOptionsEnabledFor,
  metaAdOptionsRefusal,
  metaAdOptionsToSend,
  metaConfigKeyVariant,
  metaConfigRecord,
  metaValueHeld,
} from '@lfx-one/shared/utils/campaign-meta-ad-options.utils';
import { metaOptimizationGoalConflict } from '@lfx-one/shared/utils/campaign-meta-optimization-goal.utils';
import { metaWebsiteLeadsNamed, metaWebsiteLeadsPixelRefusal, metaWebsiteLeadsRefusal } from '@lfx-one/shared/utils/campaign-meta-website-leads.utils';
import { hasMetaLeadFormKeyVariant, metaLeadFormId, metaLeadFormRefusal } from '@lfx-one/shared/utils/campaign-meta-lead-form.utils';
import { metaAdFormatToSend, metaCarouselRefusal } from '@lfx-one/shared/utils/campaign-meta-carousel.utils';
import { metaDynamicCreativeFromVariants } from '@lfx-one/shared/utils/campaign-meta-dynamic-creative.utils';
import { metaPlacementsWithMore } from '@lfx-one/shared/utils/campaign-meta-more-placements.utils';
import { metaVariantsWithStoryImage } from '@lfx-one/shared/utils/campaign-meta-story-image.utils';
import { metaVariantsToSend, metaVideoRefusal } from '@lfx-one/shared/utils/campaign-meta-video.utils';
import {
  metaAudienceEstimateConfig,
  metaAudienceEstimateFromPayload,
  metaAudienceEstimateRefusal,
  metaAudienceEstimateToSend,
} from '@lfx-one/shared/utils/campaign-meta-audience-estimate.utils';
import { metaInstagramAccountsFromPayload } from '@lfx-one/shared/utils/campaign-meta-instagram-accounts.utils';
import { metaPixelsFromPayload } from '@lfx-one/shared/utils/campaign-meta-pixels.utils';
import { metaSpendingLimitFromPayload } from '@lfx-one/shared/utils/campaign-meta-spending-limit.utils';
import {
  compactMetaCreateControls,
  metaCreateControlsNameBlockLists,
  metaCreateControlsRefusal,
  metaCreateControlsToSend,
  metaPublisherBlockListsFromPayload,
} from '@lfx-one/shared/utils/campaign-meta-create-controls.utils';
import { metaCustomConversionsFromPayload } from '@lfx-one/shared/utils/campaign-meta-custom-conversions.utils';
import {
  compactMetaDeliveryOptions,
  metaAdScheduleRefusal,
  metaDeliveryFlagRefusal,
  metaDeliveryKeyVariant,
  metaFrequencyCapRefusal,
} from '@lfx-one/shared/utils/campaign-meta-delivery.utils';
import {
  isMetaTargetingSearchType,
  metaDetailedTargetingRefusal,
  metaDeviceOsRefusal,
  metaTargetingFlagRefusal,
  metaTargetingQueryRefusal,
  metaTargetingSearchOptions,
} from '@lfx-one/shared/utils/campaign-meta-detailed-targeting.utils';
import {
  googleDemandGenAudienceCarried,
  googleDemandGenAudiencesRefusal,
  googleDemandGenAudienceTypeRefusal,
} from '@lfx-one/shared/utils/campaign-google-demand-gen-audience.utils';
import {
  googlePerformanceMaxAudienceSignalCarried,
  googlePerformanceMaxAudienceSignalRefusal,
  googlePerformanceMaxAudienceSignalTypeRefusal,
} from '@lfx-one/shared/utils/campaign-google-performance-max-signal.utils';
import {
  googleAdsToUpperCode,
  googleCallExtensionRefusal,
  googlePriceExtensionRefusal,
  googlePromotionRefusal,
} from '@lfx-one/shared/utils/campaign-google-assets.utils';
import { googleLeadFormRefusal, normalizeGoogleLeadForm } from '@lfx-one/shared/utils/campaign-google-lead-form.utils';

import { NextFunction, Request, Response } from 'express';

import type {
  BulkKeywordActionRequest,
  CampaignBidType,
  CampaignBidUpdateRequest,
  CampaignBidUpdateResult,
  LinkedInTargeting,
  LinkedInTargetingUpdateRequest,
  LinkedInTargetingUpdateResult,
  RedditTargetingUpdateResult,
  CampaignBriefApproveResult,
  CampaignBriefLoadResult,
  CampaignBriefOutput,
  CampaignBriefRefineRequest,
  CampaignBriefRequest,
  CampaignBudgetType,
  CampaignBudgetUpdateRequest,
  CampaignBudgetUpdateResult,
  CampaignCreateRequest,
  CampaignDeliveryType,
  CampaignNewsletterSuggestionsRequest,
  CampaignListResult,
  CampaignMetricsWindow,
  CampaignNegativeKeywordInput,
  CampaignNegativeKeywordMatchType,
  CampaignNegativeKeywordsRequest,
  CampaignPlatform,
  CampaignProximityTarget,
  CampaignSendWorkflowRequest,
  CampaignCallExtension,
  CampaignGoogleLeadForm,
  CampaignPriceExtension,
  CampaignPromotion,
  CampaignSitelink,
  CampaignStructuredSnippet,
  CampaignSSEEventType,
  CampaignMonitorConnections,
  CampaignServiceAccountMonitor,
  CampaignServiceMonitorScope,
  MonitorResponseWithCampaigns,
  MonitorSystemAccountRead,
  CampaignServiceMonitorProvider,
  CampaignStatusUpdateRequest,
  CampaignStatusUpdateResult,
  CampaignToggleStatus,
  FlushableResponse,
  GoogleAdsAccountOption,
  GoogleAdsConversionActionsResult,
  GoogleAdsAudienceReadType,
  GoogleAdsAudiencesResult,
  GoogleAdsSharedNegativeKeywordListsResult,
  GoogleAdsUserListsResult,
  TwitterAdsAccountOption,
  TwitterAdsAccountsResult,
  TwitterCreateCapability,
  GoogleAdsGeoTargetSearchResult,
  GoogleAdsGeoTargetSuggestion,
  GoogleAdsRadiusUnit,
  GoogleCampaignChannel,
  GoogleRsaTextPin,
  GoogleHeadlineCountdown,
  CampaignSearchAdRequest,
  GoogleCreativeImageRef,
  GoogleCreativeWireFields,
  GoogleDisplayAudienceLists,
  GoogleDisplayCampaignAudiences,
  LinkedInTargetingProfile,
  LinkedInCreateAccountResult,
  LinkedInTargetingProfileConfig,
  LinkedInTargetingProfileEdit,
  MicrosoftCampaignCreateRequest,
  MicrosoftKeyword,
  TwitterCampaignCreateRequest,
  MicrosoftKeywordsWindow,
  MonitorConnectionAccount,
  MonitorConnectionPlatform,
  NormalizedGoogleAdSchedule,
  NormalizedGoogleDeviceBidModifier,
  MetaAdFormat,
  MetaAdOptions,
  MetaAdOptionsEnabled,
  MetaDeliveryOptions,
  MetaConfigRefusal,
  MetaTargeting,
  LinkedInGeoSearchResult,
  LinkedInAudiencesResult,
  LinkedInConversionsResult,
  LinkedInLeadFormsResult,
  LinkedInTargetingSearchResult,
  MetaTargetingSearchResult,
  RedditTargetingSearchResult,
  MetaCustomAudiencesResult,
  RedditCustomAudiencesResult,
  RedditRetargetingAudienceResult,
  RedditPixelsResult,
  MetaLeadFormsResult,
  MetaConfigBody,
  MetaCreateControls,
  MetaInstagramAccountsResult,
  MetaPixelsResult,
  MetaPublisherBlockListsResult,
  LinkedInScheduleUpdateRequest,
  LinkedInScheduleUpdateResult,
  CampaignSchedulePlatform,
} from '@lfx-one/shared/interfaces';
import {
  CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE,
  EMAIL_SECONDARY_LINK_LIMIT,
  ACCOUNT_MONITOR_DEFAULT_DAYS,
  ACCOUNT_MONITOR_MAX_DAYS,
  ACCOUNT_MONITOR_MIN_DAYS,
  CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE,
  CAMPAIGN_DELIVERY_TYPES,
  CAMPAIGN_EMAIL_STAGES,
  CAMPAIGN_EVENT_URL_MAX_LENGTH,
  CAMPAIGN_SEND_STAGES,
  CAMPAIGN_SEND_WORKFLOW_DATE_PATTERN,
  CAMPAIGN_SEND_WORKFLOW_MAX_SENDS,
  CAMPAIGN_SEND_WORKFLOW_NAME_MAX_CHARS,
  CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS,
  CAMPAIGN_SURVEY_STAGES,
  CAMPAIGN_HUBSPOT_EMAIL_ID_PATTERN,
  CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT,
  CAMPAIGN_NEWSLETTER_SUGGESTION_BRAND_MAX_LENGTH,
  CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS,
  CAMPAIGN_NEWSLETTER_STAGES,
  CAMPAIGN_ETAG_HEADER_PATTERN,
  CAMPAIGN_METRICS_WINDOWS,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_SERVICE_BUDGET_UNWRITABLE_MESSAGE_PREFIX,
  CREATIVE_ASSET_DOCUMENT_DISABLED_MESSAGE,
  CREATIVE_ASSET_DOCUMENT_MIME_TYPE,
  CREATIVE_ASSET_VIDEO_MIME_TYPE,
  DEFAULT_CAMPAIGN_BID_TYPE,
  GOOGLE_ADS_CUSTOM_AUDIENCE_RESOURCE_PATTERN,
  GOOGLE_ADS_GEO_SEARCH_BOUNDS,
  GOOGLE_ADS_GEO_SEARCH_COUNTRY_PATTERN,
  GOOGLE_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  GOOGLE_ADS_GEO_SUGGESTION_ID_PATTERN,
  GOOGLE_ADS_CONVERSION_ACTION_ID_PATTERN,
  GOOGLE_ADS_CONVERSION_ACTION_RESOURCE_PATTERN,
  GOOGLE_ADS_GEO_TARGET_ID_PATTERN,
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_ADS_LANGUAGE_ID_PATTERN,
  GOOGLE_ADS_LANGUAGE_MAP,
  GOOGLE_ADS_MAX_AD_SCHEDULES,
  GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS,
  GOOGLE_ADS_MAX_EXCLUDED_PLACEMENTS,
  GOOGLE_ADS_MAX_CALLOUTS,
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  GOOGLE_ADS_MAX_GEO_TARGETS,
  GOOGLE_ADS_MAX_LANGUAGES,
  GOOGLE_ADS_MAX_PROXIMITY_TARGETS,
  GOOGLE_ADS_MAX_RADIUS,
  GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES,
  GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES,
  GOOGLE_ADS_MAX_SITELINKS,
  GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_VALUES,
  GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS,
  GOOGLE_ADS_MAX_CALL_EXTENSIONS,
  GOOGLE_ADS_MAX_LEAD_FORMS,
  GOOGLE_ADS_MAX_PRICE_EXTENSIONS,
  GOOGLE_ADS_MAX_PROMOTIONS,
  GOOGLE_ADS_MICROS_PER_UNIT,
  GOOGLE_ADS_MIN_SNIPPET_VALUES,
  GOOGLE_ADS_RADIUS_UNITS,
  GOOGLE_ADS_USER_LIST_RESOURCE_PATTERN,
  GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_AUDIENCES_RESTRICTED_CODE,
  GOOGLE_AUDIENCES_RESTRICTED_MESSAGE,
  GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_CODE,
  NEWSLETTER_BRIEF_UNCONFIRMED_CODE,
  NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE,
  GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_CODE,
  GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_MESSAGE,
  GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_CONVERSION_ACTIONS_RESTRICTED_CODE,
  GOOGLE_CONVERSION_ACTIONS_RESTRICTED_MESSAGE,
  GOOGLE_CAMPAIGN_CHANNELS,
  GOOGLE_CAMPAIGN_CHANNELS_REQUIRING_FLAG,
  GOOGLE_CAMPAIGN_CHANNEL_LABELS,
  GOOGLE_CHANNELS_WITH_AD_EXTENSIONS,
  GOOGLE_CHANNELS_WITH_AD_SCHEDULES,
  GOOGLE_CHANNELS_WITH_AUDIENCE_SEGMENTS,
  GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS,
  GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS,
  GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_TARGETING,
  GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS,
  GOOGLE_CHANNELS_WITH_INCOME_EXCLUSIONS,
  GOOGLE_CHANNELS_WITH_LANGUAGES,
  GOOGLE_CHANNELS_WITH_OBSERVED_DEMOGRAPHICS,
  GOOGLE_CHANNELS_WITH_PARENTAL_EXCLUSIONS,
  GOOGLE_CHANNELS_WITH_PROXIMITY,
  GOOGLE_CHANNELS_WITH_PLACEMENT_EXCLUSIONS,
  GOOGLE_CHANNELS_WITH_SEARCH_ADS,
  GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL,
  GOOGLE_CHANNELS_WITH_SEARCH_THEMES,
  GOOGLE_CHANNELS_WITH_SITELINKS,
  GOOGLE_CREATIVE_REQUEST_KEYS,
  GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_CODE,
  GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_MESSAGE,
  GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY,
  GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL,
  GOOGLE_ADS_AUDIENCE_QUERY_MAX_LENGTH,
  GOOGLE_ADS_AUDIENCE_READ_COLLECTIONS,
  GOOGLE_ADS_AUDIENCE_READ_TYPES,
  GOOGLE_DISPLAY_AUDIENCE_KINDS,
  GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY,
  GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_CODE,
  GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_MESSAGE,
  GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY,
  GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS,
  GOOGLE_CUTOVER_ONLY_CREATE_FIELDS,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_NEED_CREATIVE_REFUSAL,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_REQUEST_KEY,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_CODE,
  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_MESSAGE,
  GOOGLE_PERFORMANCE_MAX_SEARCH_THEMES_NEED_CREATIVE_REFUSAL,
  GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_REFUSAL,
  GOOGLE_SEARCH_AD_GROUP_NAME,
  GOOGLE_SEARCH_EVENT_AD_GROUP_NAME,
  GOOGLE_SEARCH_TOPICS_AD_GROUP_NAME,
  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_CODE,
  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_MESSAGE,
  GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_CODE,
  GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
  GOOGLE_USER_LISTS_RESTRICTED_CODE,
  GOOGLE_USER_LISTS_RESTRICTED_MESSAGE,
  GOOGLE_VIDEO_CREATE_SUPPORTED,
  GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON,
  ISO_CALENDAR_DATE_PATTERN,
  KEYWORD_ACTION_PLATFORMS,
  LINKEDIN_AD_ACCOUNT_ACCESS_UNAVAILABLE_MESSAGE,
  LINKEDIN_AD_ACCOUNT_RESTRICTED_MESSAGE,
  LINKEDIN_AD_ACCOUNT_ID_PATTERN,
  LINKEDIN_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  LINKEDIN_DAILY_CAP_FIELD,
  LINKEDIN_MIN_DAILY_BUDGET_USD,
  LINKEDIN_MIN_LIFETIME_BUDGET_USD,
  LINKEDIN_TARGETING_PROFILE_EDIT_FIELD,
  MAX_BULK_KEYWORD_ACTIONS,
  MAX_GOOGLE_CREATIVE_FIELD_LENGTH,
  MAX_GOOGLE_CREATIVE_LIST_ENTRIES,
  MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES,
  MAX_GOOGLE_CREATIVE_NESTED_LIST_TOTAL,
  MAX_GOOGLE_GEO_LIST_ENTRIES,
  MAX_HUBSPOT_BODY_HTML_LENGTH,
  MAX_KEYWORD_TARGETING_REVISION_LENGTH,
  MAX_NEGATIVE_KEYWORD_TEXT_LENGTH,
  MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
  META_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  META_GEO_CODE_PATTERN,
  MICROSOFT_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  MICROSOFT_CONTROL_CHAR_RE,
  MICROSOFT_KEYWORDS_WINDOWS,
  MICROSOFT_MAX_BUDGET,
  MICROSOFT_MAX_CPC_BID,
  MICROSOFT_MAX_GEO_TARGETS,
  MICROSOFT_MAX_KEYWORDS,
  MICROSOFT_MAX_KEYWORD_TEXT_LENGTH,
  MICROSOFT_MIN_CPC_BID,
  MONITOR_ACCOUNT_SOURCE_CONNECTION,
  MONITOR_ACCOUNT_SOURCE_LEGACY,
  MONITOR_ACCOUNT_SOURCE_PARAM,
  MONITOR_ACCOUNT_WIDE_PARAM,
  MONITOR_CONNECTION_PROVIDERS,
  MONITOR_CUTOVER_LEGACY_MISMATCH_CODE,
  MONITOR_CUTOVER_MISMATCH_CODE,
  MONITOR_CUTOVER_MISMATCH_MESSAGE,
  MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE,
  MONITOR_SHARED_ACCOUNT_RESTRICTED_MESSAGE,
  NEGATIVE_KEYWORD_TEXT_PATTERN,
  REDDIT_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  TOGGLEABLE_CAMPAIGN_PLATFORMS,
  TWITTER_ADS_MONITOR_ACCOUNT_ID_PATTERN,
  TWITTER_GOAL_WEBSITE_CONVERSIONS,
  TWITTER_MAX_BUDGET,
  VALID_CAMPAIGN_BID_TYPES,
  VALID_CAMPAIGN_BUDGET_TYPES,
  VALID_CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPES,
  VALID_CAMPAIGN_TOGGLE_STATUSES,
  googleAdsEchoed,
  googleAdsToLower,
  googleAdsDecodedText,
  googleAdsTrimSpace,
  googleAdsUrlGoParseFlaw,
  isCanonicalGoogleAdsResourceId,
  creativeAssetTooLargeMessage,
  creativeAssetUploadMaxBytes,
  creativeAssetWrongTypeMessage,
  isCreativeAssetUploadMimeType,
  isGoSpaceCode,
  isMicrosoftMatchType,
  sniffCreativeAssetUploadMimeType,
  META_CUSTOM_AUDIENCE_ID_PATTERN,
  META_CUSTOM_AUDIENCES_ACCESS_ERRORS,
  META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE,
  META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
  META_CUSTOM_AUDIENCES_RESTRICTED_CODE,
  REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS,
  TWITTER_WEBSITE_CONVERSIONS_ACCESS_ERRORS,
  REDDIT_PIXELS_ACCESS_ERRORS,
  LINKEDIN_MARKETING_OPS_ACCESS_ERRORS,
  LINKEDIN_GEO_SEARCH_BUSY_MESSAGE,
  LINKEDIN_TARGETING_SEARCH_BUSY_MESSAGE,
  META_TARGETING_SEARCH_BUSY_MESSAGE,
  REDDIT_TARGETING_SEARCH_BUSY_MESSAGE,
  META_AD_OPTION_FIELDS,
  META_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE,
  META_LEAD_FORM_ID_PATTERN,
  META_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE,
  META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE,
  META_LEAD_FORMS_OFF_MESSAGE,
  META_LEAD_FORMS_RESTRICTED_CODE,
  META_LEAD_FORMS_RESTRICTED_MESSAGE,
  META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS,
  META_PIXELS_ACCESS_ERRORS,
  META_SPENDING_LIMIT_ACCESS_ERRORS,
  META_PUBLISHER_BLOCK_LISTS_ACCESS_ERRORS,
  META_CUSTOM_CONVERSIONS_ACCESS_ERRORS,
  META_WEBSITE_LEADS_ACCESS_ERRORS,
  META_CALL_ADS_ACCESS_ERRORS,
  META_PARTNER_ADS_ACCESS_ERRORS,
  META_BOOST_INSTAGRAM_ACCESS_ERRORS,
  EMAIL_TEMPLATE_SCOPE_MAX_PHRASE_LENGTH,
  EMAIL_TEMPLATE_SCOPE_MAX_PHRASES,
  CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE,
  NEWSLETTER_BODY_IMAGE_LIMIT,
  CAMPAIGN_ABANDON_NOT_SERVED_CODE,
  CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE,
  CAMPAIGN_SCHEDULE_UPDATE_COPY,
  LINKEDIN_SCHEDULE_UPDATE_PLATFORM,
  REDDIT_SCHEDULE_UPDATE_PLATFORM,
  GOOGLE_SCHEDULE_UPDATE_PLATFORM,
  GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE,
  META_SCHEDULE_UPDATE_PLATFORM,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE,
} from '@lfx-one/shared/constants';
import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE } from '@lfx-one/shared/constants/campaign-creative-performance.constants';

import { META_ACCOUNTS, REDDIT_ACCOUNTS } from '../constants';
import { AuthorizationError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { CampaignMetricsService, MetaMetricsService, RedditMetricsService } from '../services/campaign-metrics.service';
import { validateScrapeUrl } from '../helpers/url-validation';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { getLinkedInConfig } from '../services/linkedin-ads.service';
import { CampaignProxyService } from '../services/campaign-proxy.service';
import { toAudienceDemographics, toKeywordMetricsResponse, toMicrosoftKeywordMetricsResponse, windowForDays } from '../services/campaign-insights-mapper';
import { applyKeywordActionsViaCampaignService } from '../services/campaign-keyword-actions';
import {
  isAccountIdRequiredByUpstream,
  isSystemAccountRefusal,
  toAccountMonitorClientError,
  toGoogleMonitorResponse,
  toHubSpotEmailMonitorResponse,
  toLinkedInMonitorResponse,
  toMetaMonitorResponse,
  toMonitorConnectionAccount,
  toMonitorConnectionError,
  toRecordedCampaignsGoogleMonitorResponse,
  toRedditMonitorResponse,
  toReportBackedMonitorResponse,
  toSystemAccountRead,
  toSystemAccountRefusedError,
} from '../services/campaign-monitor-mapper';
import { toUtmCreateResult, toUtmLookupResult } from '../services/campaign-utm-mapper';
import {
  asResumeRefusal,
  CampaignServiceClient,
  canCreateMetaInstagramDsa,
  canCreateMicrosoftSchedule,
  canSetMicrosoftNegativeKeywords,
  canSetTwitterGeoTargets,
  canSetTwitterWebsiteConversions,
  twitterWebEventTag,
  canCreateTwitter,
  canCreateWithAudienceSegments,
  canCreateWithBidding,
  canCreateWithFinerGoogleGeo,
  canCreateWithGoogleCriteria,
  canChooseLinkedInAdAccount,
  canEditLinkedInTargeting,
  canSetLinkedInCallToAction,
  canSetLinkedInCarousel,
  canSetLinkedInBoost,
  canSetLinkedInDeliveryOptions,
  canSetLinkedInTrafficManualBid,
  canSetLinkedInEngagement,
  canSetLinkedInLocationFacet,
  canSetLinkedInCreativeRotation,
  canSetLinkedInExtraTargetingFacets,
  canSetLinkedInDocument,
  canSetLinkedInConversions,
  canSetLinkedInLeadGen,
  canSetLinkedInTargeting,
  canSetLinkedInTextAds,
  canSetLinkedInDailyCap,
  canSetLinkedInVariantCopy,
  canSetLinkedInVideoAds,
  canSetLinkedInTargetCost,
  canUpdateLinkedInSchedule,
  canUpdateRedditSchedule,
  canUpdateGoogleSchedule,
  canUpdateMetaSchedule,
  canUpdateRedditTargeting,
  canSearchGoogleGeoTargets,
  canSetGoogleGeoTargetType,
  canSetGoogleCountdown,
  canSetGoogleDemandGenChannels,
  canSetGoogleCombinedAudiences,
  canSetGoogleFrequencyCap,
  canSetGoogleContentSuitability,
  canSetGoogleTracking,
  canSetGoogleTotalBudget,
  canSetMetaAudienceTargeting,
  canSetMetaCallToAction,
  canSetMetaConversionEvent,
  canSetMetaLeadForm,
  canSetMetaLeadFormMedia,
  canEstimateMetaAudience,
  canListMetaInstagramAccounts,
  canListMetaPixels,
  canSetMetaSpendCap,
  canSetMetaValueBidding,
  canSetMetaSpecialAdCategories,
  canSetMetaBrandSafety,
  canSetMetaAdvantageCreative,
  canSetMetaAdvantagePlacements,
  canSetMetaCampaignBudget,
  canSetMetaCustomConversion,
  canSetMetaDynamicCreative,
  canSetMetaAdvantagePlus,
  canSearchMetaTargeting,
  canSetMetaBehaviorTargeting,
  canSetMetaBoostPost,
  canSetMetaBoostInstagram,
  canSetMetaCallPhoneNumber,
  canSetMetaInterestTargeting,
  canSetMetaLocaleTargeting,
  canSetMetaMessageApp,
  canSetMetaPartner,
  canSetMetaCostCap,
  canSetMetaMorePlacements,
  canSetMetaStoryImage,
  canSetMetaAdSets,
  canSetMetaStoredStoryImage,
  canSetMetaRegionTargeting,
  canSearchMetaTargetingType,
  canSearchRedditTargeting,
  canSearchRedditTargetingType,
  canSetMetaDeviceTargeting,
  canSetMetaOsTargeting,
  canSetMetaAdSchedule,
  canSetMetaFrequencyCap,
  canSetMetaCarousel,
  canSetMetaCarouselCardLinks,
  canSetMetaCarouselVideo,
  canSetMetaVideo,
  canSetMetaVideoThumbnail,
  canSetMetaMoreOptimizationGoals,
  canSetMetaWebsiteLeads,
  canSetMetaOptimizationGoal,
  canSetMetaAttributionSetting,
  canSetRedditConversionEvent,
  canSetRedditCustomAudiences,
  canCreateRedditRetargetingAudience,
  canSetRedditTargetingExclusions,
  canSetRedditSubCountryGeo,
  canSetRedditBidStrategies,
  canSetRedditPlacements,
  canSetRedditAllowComments,
  canSetRedditAttributionWindow,
  canSetRedditDisplayUrl,
  canSetRedditTrafficGoal,
  canSetRedditEventTrackers,
  canSetRedditSubCountryExclusions,
  canSetRedditNegativeKeywordsAtCreate,
  canSetRedditAdGroupBudgets,
  canSetRedditSpendCap,
  canSetRedditLeadGeneration,
  canSetRedditManualCpmCpv,
  canSetRedditBudgetType,
  canSetRedditAdPerVariant,
  canSetRedditDemographics,
  canSetRedditVideo,
  canSetRedditCarousel,
  canListRedditPixels,
  canSetRedditConversionPixel,
  canUseGoogleCreativeAssets,
  canUseHubSpotCreativeAssets,
  canUseLinkedInCreativeAssets,
  canUseMetaCreativeAssets,
  canUseMicrosoftCreativeAssets,
  canUseRedditCreativeAssets,
  deriveEventSlug,
  isCampaignServiceJobId,
  isCampaignServiceNotFound,
  toLinkedInCreateAccount,
} from '../services/campaign-service.service';
import { logger } from '../services/logger.service';
import { personaDetectionService } from '../utils/persona-helper';
import { addShutdownHook, isShuttingDown } from '../utils/shutdown';

/** Platforms that support the campaign status toggle endpoint. */
const SUPPORTED_STATUS_PLATFORMS: ReadonlySet<CampaignPlatform> = new Set<CampaignPlatform>(['meta-ads', 'reddit-ads']);

/**
 * Platforms whose status toggle campaign-service can serve.
 *
 * DERIVED from the shared `TOGGLEABLE_CAMPAIGN_PLATFORMS` rather than listed, so the control the
 * UI offers and the request this route accepts cannot drift apart. That set is the create-enabled
 * platforms plus the ADOPTABLE ones, deliberately independent of `CAMPAIGN_PLATFORMS`' `disabled`
 * flag: the flag gates create, and X's create stays off while an adopted X campaign is live and
 * spending and campaign-service's `ToggleStatus` serves X. Excluding it would leave that spend
 * with no stop button here.
 *
 * Filtered through `CAMPAIGN_PLATFORMS` only to narrow the type to `CampaignPlatform`. HubSpot is
 * absent because it is in neither list: an email send has no run state to pause.
 */
const CAMPAIGN_SERVICE_STATUS_PLATFORMS: ReadonlySet<CampaignPlatform> = new Set<CampaignPlatform>(
  CAMPAIGN_PLATFORMS.filter((p) => TOGGLEABLE_CAMPAIGN_PLATFORMS.has(p.id)).map((p) => p.id)
);

/** Derived from the shared constant so the validation and its error message cannot drift apart. */
const SUPPORTED_DELIVERY_TYPES: ReadonlySet<string> = new Set(CAMPAIGN_DELIVERY_TYPES.map((d) => d.id));

const NUMERIC_ID_RE = /^\d+$/;

/**
 * One radius target as normalized for judgement and dispatch.
 *
 * Identical to {@link CampaignProximityTarget} except that `radiusUnit` is the caller's own string
 * rather than one of the two Google accepts — the body is unvalidated at that point, and narrowing
 * the type before the value has been judged would mean casting a lie. `createCampaign` refuses an
 * unknown unit by name, so what the builder dispatches always carries one of the two.
 */
type NormalizedProximityTarget = Omit<CampaignProximityTarget, 'radiusUnit'> & { radiusUnit: string };

export class CampaignController {
  private readonly proxyService = new CampaignProxyService();
  private readonly campaignServiceClient = new CampaignServiceClient();
  private readonly metricsService = new CampaignMetricsService();
  private readonly redditMetricsService = new RedditMetricsService();
  private readonly metaMetricsService = new MetaMetricsService();
  private readonly activeStreams = new Set<Response>();

  public constructor() {
    addShutdownHook(() => this.closeAllStreams());
  }

  public async generateBrief(req: Request, res: Response, _next: NextFunction): Promise<void> {
    if (isShuttingDown()) {
      res.status(503).json({ status: 'shutting_down' });
      return;
    }

    // Same reason as the create route's guard, and the shapes divide in two. An absent or null
    // body makes the field read below throw a TypeError, turning a malformed request into a 500
    // where every sibling returns a named 400. An array or a string does NOT throw — `[].url` and
    // `'x'.url` are both `undefined` — so it already reached the `url` guard and was refused, just
    // with a message about a missing field rather than a malformed body. Never over-refusal either
    // way: neither shape can carry a `url`.
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      _next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_generate_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const body = req.body as CampaignBriefRequest;

    // The NEWSLETTER surface has no page and no link: an issue is planned from the brand, the
    // issue name and the operator's notes, and styled on the brand's previous issues. Validated as
    // its own branch, before the url rule every other surface shares.
    if (body.deliveryType === 'newsletter') {
      const newsletterProblem = newsletterBriefRequestProblem(body);
      if (newsletterProblem !== null) {
        _next(
          ServiceValidationError.forField(newsletterProblem.field, newsletterProblem.message, {
            operation: 'campaign_generate_brief',
            service: 'campaign_controller',
            path: req.path,
          })
        );
        return;
      }
      body.url = '';
    } else if (!body.url || typeof body.url !== 'string' || !body.url.trim()) {
      const validationError = ServiceValidationError.forField('url', 'url is required', {
        operation: 'campaign_generate_brief',
        service: 'campaign_controller',
        path: req.path,
      });
      _next(validationError);
      return;
    }

    // The SSRF guard protects a SERVER-SIDE FETCH: it resolves the host and refuses one that
    // points at a private address, because this service would otherwise retrieve that page.
    //
    // The survey surface fetches nothing. Its brief is written from the document the operator
    // pasted, and the URL is only the destination the call-to-action opens in the reader's own
    // browser. Running the guard there made a DNS lookup a precondition for writing an email --
    // and a resolver that could not answer for a perfectly ordinary public host ("DNS resolution
    // failed — cannot verify host safety") blocked the whole flow for a page nobody was going to
    // request. The link is still checked for shape below, so a malformed one cannot reach a draft.
    if (body.deliveryType === 'newsletter') {
      // Validated above; nothing to fetch.
    } else if (body.deliveryType === 'survey') {
      // Parsed here rather than run through `validateAndSanitizeUrl`, which prefixes a
      // protocol-less value with the PCC base URL and so accepts `surveys.example.com/x` or a
      // relative path as a link on the PCC host. The link becomes the brief's slug and the email's
      // button, so it has to be a real absolute http(s) URL as typed.
      let surveyUrl: URL | null = null;
      try {
        surveyUrl = new URL(body.url.trim());
      } catch {
        surveyUrl = null;
      }
      // And the ONE policy the button is built under (`canonicalHttpUrl`: no private host, no
      // non-default port), so a link the email would silently drop is refused here instead.
      if (
        surveyUrl === null ||
        (surveyUrl.protocol !== 'http:' && surveyUrl.protocol !== 'https:') ||
        surveyUrl.hostname === '' ||
        canonicalHttpUrl(surveyUrl.href) === ''
      ) {
        _next(
          ServiceValidationError.forField('url', 'url must be a valid public http(s) link on the standard port', {
            operation: 'campaign_generate_brief',
            service: 'campaign_controller',
            path: req.path,
          })
        );
        return;
      }
      body.url = surveyUrl.href;
      // The 3,000-character limit campaign-service enforces at save and at copy generation, checked
      // before anything is streamed so the operator reads it as a field error.
      // The raw length is checked first (inside the helper), so an oversized body is refused
      // without being copied or counted.
      if (typeof body.sourceText === 'string' && campaignSurveySourceTextTooLong(body.sourceText)) {
        _next(
          ServiceValidationError.forField('sourceText', `sourceText is longer than the ${CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS}-character limit`, {
            operation: 'campaign_generate_brief',
            service: 'campaign_controller',
            path: req.path,
          })
        );
        return;
      }
    } else {
      try {
        await validateScrapeUrl(body.url);
      } catch (error) {
        const validationError = ServiceValidationError.forField('url', error instanceof Error ? error.message : 'Invalid URL', {
          operation: 'campaign_generate_brief',
          service: 'campaign_controller',
          path: req.path,
        });
        _next(validationError);
        return;
      }
    }

    const startTime = logger.startOperation(req, 'campaign_generate_brief', {});

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.socket?.setNoDelay(true);

    const abortController = new AbortController();
    let clientDisconnected = false;

    this.activeStreams.add(res);
    res.on('close', () => {
      clientDisconnected = true;
      this.activeStreams.delete(res);
      abortController.abort();
    });

    const sendEvent = (type: CampaignSSEEventType, data: unknown): void => {
      if (clientDisconnected || isShuttingDown()) return;
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      (res as FlushableResponse).flush?.();
    };

    try {
      // The project `requireCampaignManager` authorized the caller on; it scopes the brief's keyword history (#6559).
      // Untrimmed: exactly the value the middleware authorized.
      const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'] : '';
      for await (const event of this.proxyService.streamBrief(req, body, abortController.signal, projectSlug)) {
        if (clientDisconnected) return;
        sendEvent(event.type, event.data);
      }

      logger.success(req, 'campaign_generate_brief', startTime, {});
    } catch (error) {
      if (clientDisconnected) return;
      logger.error(req, 'campaign_generate_brief', startTime, error, {});
      sendEvent('error', 'Brief generation failed. Please try again.');
    } finally {
      this.activeStreams.delete(res);
      if (!clientDisconnected) {
        res.end();
      }
    }
  }

  /**
   * Offers and news on the brand's site for the next newsletter issue (POST /newsletter/suggestions).
   * Read-only: it fetches public pages and writes nothing.
   */
  public async suggestNewsletterItems(req: Request, res: Response, next: NextFunction): Promise<void> {
    // Up to CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS page fetches and as many model calls: not work
    // to start on a server that is draining, as the other generation routes already refuse it.
    if (isShuttingDown()) {
      res.status(503).json({ status: 'shutting_down' });
      return;
    }
    const body = (req.body ?? {}) as Partial<CampaignNewsletterSuggestionsRequest>;
    const urls = Array.isArray(body.urls) ? body.urls.filter((u): u is string => typeof u === 'string' && u.trim() !== '').map((u) => u.trim()) : [];
    const brand = typeof body.brand === 'string' ? body.brand.trim() : '';
    const fail = (field: string, message: string): void =>
      next(ServiceValidationError.forField(field, message, { operation: 'campaign_newsletter_suggestions', service: 'campaign_controller', path: req.path }));
    if (urls.length === 0 || urls.length > CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS) {
      fail('urls', `urls must hold 1 to ${CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS} page links`);
      return;
    }
    if (urls.some((u) => u.length > CAMPAIGN_EVENT_URL_MAX_LENGTH)) {
      fail('urls', `each page link must be ${CAMPAIGN_EVENT_URL_MAX_LENGTH} characters or fewer`);
      return;
    }
    if (brand === '') {
      fail('brand', 'brand is required');
      return;
    }
    if (brand.length > CAMPAIGN_NEWSLETTER_SUGGESTION_BRAND_MAX_LENGTH) {
      fail('brand', `brand must be ${CAMPAIGN_NEWSLETTER_SUGGESTION_BRAND_MAX_LENGTH} characters or fewer`);
      return;
    }
    const startTime = logger.startOperation(req, 'campaign_newsletter_suggestions', { pages: urls.length });
    const abortController = new AbortController();
    res.on('close', () => abortController.abort());
    try {
      const result = await this.proxyService.suggestNewsletterItems(
        req,
        { urls, brand, ...(typeof body.notBefore === 'string' ? { notBefore: body.notBefore } : {}) },
        abortController.signal
      );
      logger.success(req, 'campaign_newsletter_suggestions', startTime, { items: result.items.length, failed: result.failedUrls.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async refineBrief(req: Request, res: Response, _next: NextFunction): Promise<void> {
    if (isShuttingDown()) {
      res.status(503).json({ status: 'shutting_down' });
      return;
    }

    // See the create route's guard. An absent or null body makes the field read below throw a
    // TypeError and return a 500 instead of a named 400; an array or a string does not throw and
    // was already refused by the `feedback` guard, only less legibly. Not over-refusal — neither
    // shape carries a `feedback`.
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      _next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_refine_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const body = req.body as CampaignBriefRefineRequest;

    if (!body.feedback || typeof body.feedback !== 'string' || !body.feedback.trim()) {
      const validationError = ServiceValidationError.forField('feedback', 'feedback is required', {
        operation: 'campaign_refine_brief',
        service: 'campaign_controller',
        path: req.path,
      });
      _next(validationError);
      return;
    }

    const MAX_FEEDBACK_LENGTH = 2000;
    if (body.feedback.trim().length > MAX_FEEDBACK_LENGTH) {
      _next(
        ServiceValidationError.forField('feedback', `feedback must be ${MAX_FEEDBACK_LENGTH} characters or fewer`, {
          operation: 'campaign_refine_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // Both delivery-type checks run BEFORE the paid-only field checks below, deliberately. An
    // email brief has no generated copy and no keywords — `structuredCopy` is null and
    // `currentKeywords` is empty — so those checks fire first and answer "currentCopy is
    // required": true, but useless, because it names a field the caller cannot supply and hides
    // the actual reason.
    //
    // VALIDATED first, not just matched. An exact `=== 'email'` test lets a typo through:
    // `'emial'` falls past it into those same paid-only checks and produces the same misleading
    // message, for a caller whose only mistake was a misspelling.
    //
    // Derived from the shared `CAMPAIGN_DELIVERY_TYPES`, and so is the MESSAGE below — the sibling
    // `platform` check already interpolates its own Set for exactly this reason. An error string
    // is the copy a reader trusts most, because it is what the API actually says, so a hardcoded
    // tail there outlives every other duplicate. The two `Unsupported deliveryType` messages in
    // `campaign-proxy.service.ts` are interpolated from the same constant for the same reason.
    if (body.deliveryType !== undefined && !SUPPORTED_DELIVERY_TYPES.has(body.deliveryType)) {
      _next(
        ServiceValidationError.forField('deliveryType', `deliveryType must be one of: ${[...SUPPORTED_DELIVERY_TYPES].join(', ')}`, {
          operation: 'campaign_refine_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // The service refuses email refines too — that guard stays, since this controller is not its
    // only caller — but only this path is reached over HTTP, so only this one decides what the
    // user reads.
    // Every SEND surface, not just email: neither generates ad copy, so there is nothing for the
    // refine path to re-write. Checked as "not paid" so a later send surface is refused by default
    // rather than reaching a generator that has no copy to refine.
    if (body.deliveryType !== undefined && body.deliveryType !== 'paid-marketing') {
      // `ServiceValidationError`, not a manual `res.status().json()` — the sibling checks below
      // all use it, and `docs/reviews/backend-checklist.md` §8 forbids the manual form. Going
      // around the error middleware would have skipped the standard error shape and its
      // centralized log line, so the one refusal a caller is most likely to hit would have been
      // the one the logs never recorded.
      _next(
        ServiceValidationError.forField('deliveryType', 'refining email copy is not supported yet', {
          operation: 'campaign_refine_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    if (!body.currentCopy || typeof body.currentCopy !== 'object' || Array.isArray(body.currentCopy)) {
      const validationError = ServiceValidationError.forField('currentCopy', 'currentCopy is required', {
        operation: 'campaign_refine_brief',
        service: 'campaign_controller',
        path: req.path,
      });
      _next(validationError);
      return;
    }

    const MAX_COPY_JSON_LENGTH = 50_000;
    if (JSON.stringify(body.currentCopy).length > MAX_COPY_JSON_LENGTH) {
      _next(
        ServiceValidationError.forField('currentCopy', 'currentCopy payload too large', {
          operation: 'campaign_refine_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // An X-only brief (#7017) has no generated keywords, so its refine sends an empty list (`refineKeywordsRequired`).
    if (!body.currentKeywords || !Array.isArray(body.currentKeywords) || (refineKeywordsRequired(body.platforms) && body.currentKeywords.length === 0)) {
      const validationError = ServiceValidationError.forField('currentKeywords', 'currentKeywords must be a non-empty array', {
        operation: 'campaign_refine_brief',
        service: 'campaign_controller',
        path: req.path,
      });
      _next(validationError);
      return;
    }

    const startTime = logger.startOperation(req, 'campaign_refine_brief', {});

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.socket?.setNoDelay(true);

    const abortController = new AbortController();
    let clientDisconnected = false;

    this.activeStreams.add(res);
    res.on('close', () => {
      clientDisconnected = true;
      this.activeStreams.delete(res);
      abortController.abort();
    });

    const sendEvent = (type: CampaignSSEEventType, data: unknown): void => {
      if (clientDisconnected || isShuttingDown()) return;
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      (res as FlushableResponse).flush?.();
    };

    try {
      let hadError = false;
      // The project `requireCampaignManager` authorized the caller on; it names the foundation a too-wide business name
      // falls back to (#7401).
      const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'] : '';
      for await (const event of this.proxyService.streamRefinedBrief(req, body, abortController.signal, projectSlug)) {
        if (clientDisconnected) return;
        if (event.type === 'error') hadError = true;
        sendEvent(event.type, event.data);
      }

      if (hadError) {
        logger.warning(req, 'campaign_refine_brief', 'Refine stream completed with error event', {});
      } else {
        logger.success(req, 'campaign_refine_brief', startTime, {});
      }
    } catch (error) {
      if (clientDisconnected) return;
      logger.error(req, 'campaign_refine_brief', startTime, error, {});
      sendEvent('error', 'Brief refinement failed. Please try again.');
    } finally {
      this.activeStreams.delete(res);
      if (!clientDisconnected) {
        res.end();
      }
    }
  }

  public async createCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'campaign_create', {});

    try {
      // Try the cutover FIRST, and fall through to the legacy path ONLY when the cutover is dark
      // (`enabled: false`). "Anything short of an accepted job" would be the wrong rule and the
      // dangerous one: an enabled-but-REFUSED create is terminal, because the legacy path has
      // side effects on the ad platforms and would create the campaigns for real while the user
      // is being told creation failed. Both branches below are explicit about which case they
      // are, and the distinction is safety-critical for paid campaigns.
      //
      // `?project=` and `?brief_id=` mirror the persist route's convention rather than moving
      // them into the body, so a caller that already knows how to save a brief knows how to
      // create from it.
      const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
      const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';

      // The same guard the other write handlers on this controller open with, and for the same
      // reason: `express.json()` leaves `req.body` UNDEFINED for a request that is not
      // `application/json` (and an array body survives it intact), so the cast below is a
      // statement about a value nothing has checked. Everything downstream that reads a field
      // off it is optional-chained, but the resource bound walks its keys — `Object.values(...)
      // .map((key) => [key, raw[key]])` — and that throws on undefined, turning a malformed
      // request into a 500 where every sibling returns a named 400. Not over-refusal: a body
      // that is not an object carries no `platforms`, so neither the cutover nor the legacy path
      // could have created anything from it.
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        next(
          ServiceValidationError.forField('body', 'request body must be a JSON object', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      const body = req.body as CampaignCreateRequest;
      const platforms = Array.isArray(body?.platforms) ? body.platforms : [];
      // Whether this request creates on Google Ads, as the legacy creator reads it: an omitted or empty
      // `platforms` list is a Google create there (`campaign-proxy.service.ts`, as `unservedGoogleCriteriaField`
      // records). The audience guards below key on it, not on an explicit `google-ads`, or a request that
      // names no platform would skip them and the legacy creator would drop the lists it carries.
      const googleImplied = platforms.length === 0 || platforms.includes('google-ads');

      // Google audience segments need `global_marketing_ops` on the project the request names — the
      // LF marketing team, not every campaign manager. `campaign_manager` is `executive_director or
      // global_marketing_ops`, so it admits foundation EDs, but every foundation's Google Ads
      // connection points at one shared LF customer, where a segment is a resource name on THAT
      // account and an ED could name another foundation's list (paid-marketing owner decision,
      // 2026-11-05). campaign-service enforces the same relation on the same project
      // (linuxfoundation/lfx-v2-campaign-service#501, #505): this is the early, named refusal, so
      // the request is never built or sent. A ROOT writer without the relation is refused too, as
      // campaign-service would refuse it. First of every guard, so nothing is normalised, judged or
      // created for a caller who may not send the field at all, and on either path: the legacy
      // creator drops the list, but the request still asked for it.
      //
      // A 403 with a code, not a 400 naming the field: the body is well formed and the refusal is
      // about WHO is asking. A check that cannot be made is a 503, never an admission. Any present
      // value other than an empty list counts as carrying segments, so a malformed one cannot slip
      // past to a shape refusal an unauthorised caller could probe with.
      //
      // Both audience fields: `audienceSegments` and the Search campaign-level
      // `campaignAudienceSegments`, which campaign-service gates on the same relation
      // (`internal/service/create_marketing_ops.go:58,147-148` at v1.0.33, lfx-v2-campaign-service#525).
      const carriesList = (raw: unknown): boolean => raw !== undefined && raw !== null && !(Array.isArray(raw) && raw.length === 0);
      const carriesAdGroupSegments = carriesList(body?.audienceSegments as unknown);
      const carriesCampaignSegments = carriesList(body?.campaignAudienceSegments as unknown);
      // The Search campaign's excluded user lists (#7134), which campaign-service gates on the same relation
      // (lfx-v2-campaign-service#765).
      const carriesSearchExclusions = carriesList(body?.searchExcludedAudienceSegments as unknown);
      const carriesSegments = carriesAdGroupSegments || carriesCampaignSegments || carriesSearchExclusions;
      if (googleImplied && carriesSegments) {
        const access = await this.googleMarketingOpsAccess(req, projectSlug, 'check_google_audience_segments_access', 'audience segments');
        if (access !== 'granted') {
          next(
            access === 'denied'
              ? new AuthorizationError(GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_MESSAGE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  code: GOOGLE_AUDIENCE_SEGMENTS_RESTRICTED_CODE,
                })
              : new MicroserviceError(GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_CODE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  clientMessage: GOOGLE_AUDIENCE_SEGMENTS_ACCESS_UNAVAILABLE_MESSAGE,
                })
          );
          return;
        }
      }
      // Shared negative keyword lists (#6837) on the same terms: each names a shared set on the one shared LF account,
      // so campaign-service attaches them only for `global_marketing_ops` on the path project (`GoogleAdsMarketingOpsInputs`,
      // `sharedNegativeKeywordLists`, linuxfoundation/lfx-v2-campaign-service#477). Counted as the segments are: any value but
      // an absent, null or empty list, a malformed one included, so a shape refusal is never a probe.
      if (googleImplied && carriesList(body?.sharedNegativeKeywordLists as unknown)) {
        const access = await this.googleMarketingOpsAccess(
          req,
          projectSlug,
          'check_google_shared_negative_keyword_lists_access',
          'shared negative keyword lists'
        );
        if (access !== 'granted') {
          next(
            access === 'denied'
              ? new AuthorizationError(GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_MESSAGE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  code: GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_CODE,
                })
              : new MicroserviceError(
                  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
                  503,
                  GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_CODE,
                  {
                    operation: 'campaign_create',
                    service: 'campaign_controller',
                    path: req.path,
                    clientMessage: GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
                  }
                )
          );
          return;
        }
      }
      // A Demand Gen audience (#5244) on the same terms: `demandGenAudience`, or any named group's
      // `audience`, names an existing Audience on the shared account, so campaign-service creates with
      // one only for `global_marketing_ops` on the path project (`GoogleAdsMarketingOpsInputs`,
      // linuxfoundation/lfx-v2-campaign-service#501). Counted as upstream counts it: any value but an
      // absent, null or empty one, whitespace and a malformed value included, on any channel.
      if (googleImplied && googleDemandGenAudienceCarried(body?.demandGenAudience, body?.demandGenAdGroups)) {
        const access = await this.googleMarketingOpsAccess(req, projectSlug, 'check_google_demand_gen_audience_access', 'a Demand Gen audience');
        if (access !== 'granted') {
          next(
            access === 'denied'
              ? new AuthorizationError(GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_MESSAGE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  code: GOOGLE_DEMAND_GEN_AUDIENCE_RESTRICTED_CODE,
                })
              : new MicroserviceError(GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_CODE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  clientMessage: GOOGLE_DEMAND_GEN_AUDIENCE_ACCESS_UNAVAILABLE_MESSAGE,
                })
          );
          return;
        }
        // Then, for a caller who MAY send one, a raw value that is not a string is refused by name before
        // any check that depends on the cutover. The normalizer drops it (`googleDemandGenAudience`), so
        // with the cutover dark `unservedGoogleCriteriaField` would see nothing and the legacy creator
        // would create without the audience asked for. Absent, `null` and blank strings still ask for
        // nothing here; a non-blank string is refused by name there.
        const malformedAudience = googleDemandGenAudienceTypeRefusal(body?.demandGenAudience, body?.demandGenAdGroups);
        if (malformedAudience !== null) {
          next(
            ServiceValidationError.forField(GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY, malformedAudience, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }
      // Display audiences (#5262) on the same terms: a user list, custom audience, custom affinity segment or
      // combined audience (#7603) targeted by the single ad group (`displayAudiences`) or a named one (`displayAdGroups`), or a
      // user list the campaign excludes, names a resource on the shared account, so campaign-service creates
      // with one only for `global_marketing_ops` on the path project (`GoogleAdsMarketingOpsInputs`,
      // linuxfoundation/lfx-v2-campaign-service#505). Counted as upstream counts it, whatever the channel; a
      // malformed value counts too. User interests are Google's own categories and are not gated.
      const rawDisplayAudiences: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY];
      const rawDisplayAdGroups: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
      if (googleImplied && googleDisplayAudiencesCarried(rawDisplayAudiences, rawDisplayAdGroups)) {
        const access = await this.googleMarketingOpsAccess(req, projectSlug, 'check_google_display_audiences_access', 'Display audiences');
        if (access !== 'granted') {
          next(
            access === 'denied'
              ? new AuthorizationError(GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_MESSAGE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  code: GOOGLE_DISPLAY_AUDIENCES_RESTRICTED_CODE,
                })
              : new MicroserviceError(GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_CODE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  clientMessage: GOOGLE_DISPLAY_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
                })
          );
          return;
        }
      }
      // Then, for any caller, a raw Display audience list Go cannot decode, or a named group's own exclusions,
      // which this application does not send, is refused by name: the normalizer reads only lists of strings
      // and the five targeting lists of a group, so nothing after it would see either, and the create would
      // go out without what was asked for. Asked of every caller because user interests need no access.
      if (googleImplied) {
        const malformedDisplayAudiences = googleDisplayAudiencesTypeRefusal(rawDisplayAudiences, rawDisplayAdGroups);
        if (malformedDisplayAudiences !== null) {
          next(
            ServiceValidationError.forField(GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY, malformedDisplayAudiences, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
        // Combined audiences (#7603): refused, never dropped, while this deployment cannot send them, at either level.
        // Every other rule of the list is the shared Display audience judge's, below.
        const combinedAudiencesRefused = googleCombinedAudiencesRefusal(rawDisplayAudiences, rawDisplayAdGroups, canSetGoogleCombinedAudiences());
        if (combinedAudiencesRefused !== null) {
          next(
            ServiceValidationError.forField(GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY, combinedAudiencesRefused, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }
      // A Performance Max audience signal (#5262) on the same terms: `performanceMaxAudienceSignal` names an
      // existing Audience on the shared account, so campaign-service creates with one only for
      // `global_marketing_ops` on the path project (`GoogleAdsMarketingOpsInputs`,
      // linuxfoundation/lfx-v2-campaign-service#501). Counted as upstream counts it: any value but an absent,
      // null or empty one, whitespace and a malformed value included, on any channel, and on a request that
      // names no platform (`googleImplied`), which the legacy creator reads as a Google create.
      const rawAudienceSignal: unknown = body?.performanceMaxAudienceSignal;
      if (googleImplied && googlePerformanceMaxAudienceSignalCarried(rawAudienceSignal)) {
        const access = await this.googleMarketingOpsAccess(
          req,
          projectSlug,
          'check_google_performance_max_audience_signal_access',
          'a Performance Max audience signal'
        );
        if (access !== 'granted') {
          next(
            access === 'denied'
              ? new AuthorizationError(GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_MESSAGE, {
                  operation: 'campaign_create',
                  service: 'campaign_controller',
                  path: req.path,
                  code: GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_RESTRICTED_CODE,
                })
              : new MicroserviceError(
                  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_MESSAGE,
                  503,
                  GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_CODE,
                  {
                    operation: 'campaign_create',
                    service: 'campaign_controller',
                    path: req.path,
                    clientMessage: GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_ACCESS_UNAVAILABLE_MESSAGE,
                  }
                )
          );
          return;
        }
        // Then, for a caller who MAY send one, a value that is not a string is refused by name before any
        // check that depends on the cutover: Go cannot decode it into the string field, and the normalizer
        // (`googlePerformanceMaxAudienceSignal`) would drop it, so the legacy creator would create without it.
        // An empty list asks for nothing (`googlePerformanceMaxAudienceSignalTypeRefusal`); the normalizer omits it.
        const malformedSignal = googlePerformanceMaxAudienceSignalTypeRefusal(rawAudienceSignal);
        if (malformedSignal !== null) {
          next(
            ServiceValidationError.forField(GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_REQUEST_KEY, malformedSignal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }
      // Then, for a caller who MAY send them, refused rather than dropped when the serving create
      // path cannot carry them — the `bidding` reasoning below. Only campaign-service reads the key;
      // the legacy creator would create the campaign without the user lists and report success. The
      // form never sends them in that state (`googleAudienceSegmentsEnabled` is false there), but a
      // capability read and a create can land on pods with different flags mid-rollout.
      if (googleImplied && carriesSegments && !canCreateWithAudienceSegments()) {
        // The field the caller actually sent, the observed ones first (#7134: exclusions alone name themselves).
        let field = 'searchExcludedAudienceSegments';
        if (carriesAdGroupSegments) field = 'audienceSegments';
        else if (carriesCampaignSegments) field = 'campaignAudienceSegments';
        next(
          ServiceValidationError.forField(field, `Google audience segments are not enabled on this deployment; omit ${field}`, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // BEFORE `createConfigEnvelope`, which sanitises both HubSpot bodies unconditionally. This
      // route validates the body's SHAPE only — no field schema — so the only other bound on that
      // input is express.json's
      // 15 MB limit — refusing an oversized body here keeps the sanitiser's cost bounded
      // independently of it.
      for (const field of ['bodyHtml', 'bodyHtmlB'] as const) {
        const value = body?.hubspotConfig?.[field];
        if (typeof value === 'string' && value.length > MAX_HUBSPOT_BODY_HTML_LENGTH) {
          next(
            ServiceValidationError.forField(`hubspotConfig.${field}`, `the email body exceeds the maximum length of ${MAX_HUBSPOT_BODY_HTML_LENGTH}`, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }

      // The same bound for the other half of this handler. `googleCreative`, `googleBidding` and
      // `googleCallouts` filter, trim and re-allocate every string they are handed, and nothing upstream of them
      // bounds the count — so this runs before `createConfigEnvelope` for the reason the HubSpot
      // check above does.
      const oversizedGoogleField = this.oversizedGoogleCreativeField(body);
      if (oversizedGoogleField !== null) {
        next(
          ServiceValidationError.forField(oversizedGoogleField.field, oversizedGoogleField.message, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // A `bidding` object (#3299) is refused, not dropped, when this deployment cannot honour it.
      // Neither creator that would serve it reads the key — the legacy one never did, and a
      // campaign-service without linuxfoundation/lfx-v2-campaign-service#332 ignores it — so either
      // would create the campaign on automatic bidding while the request asked for a manual bid.
      // The form never sends it in that state (`biddingEnabled` hides the control); this protects
      // the endpoint from a caller that is not the form. Forwarded untouched otherwise:
      // campaign-service validates it and answers a broken one with a 400 naming the field.
      const unservedBiddingField = this.unservedBiddingField(body);
      if (unservedBiddingField !== null) {
        next(
          ServiceValidationError.forField(unservedBiddingField, 'bidding options are not enabled on this deployment; omit bidding to use automatic bidding', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // Postal-code ids and radius targets are refused, not dropped, on the same terms as `bidding`
      // above — and dropping them is worse than dropping a bid. The legacy creator resolves
      // `geoTargets` through the 30-country map and skips every other entry, and never reads
      // `proximityTargets`, so a postal-only or radius-only campaign would be created with NO
      // location limit. The form never sends them in that state (`googleCreativeEnabled` hides both
      // controls and the create is blocked while any are held); this protects the endpoint.
      const unservedGoogleGeoField = this.unservedGoogleGeoField(body);
      if (unservedGoogleGeoField !== null) {
        next(
          ServiceValidationError.forField(
            unservedGoogleGeoField,
            'Google postal-code and radius targeting is not enabled on this deployment; target countries instead',
            {
              operation: 'campaign_create',
              service: 'campaign_controller',
            }
          )
        );
        return;
      }

      // X is refused, not dropped, while this deployment cannot create there — the same rule as
      // `bidding` above, applied to a whole platform. The legacy creator has no X path, so with the
      // cutover dark the X half of a request would vanish while the rest went ahead, and
      // `CampaignServiceTwitterCreate` off is a product answer that X creation is not open. The form
      // never sends either in that state (`twitterCreateEnabled` keeps X unselectable and blocks a
      // held one); this protects the endpoint from a caller that is not the form.
      const unservedTwitterField = this.unservedTwitterField(body);
      if (unservedTwitterField !== null) {
        next(
          ServiceValidationError.forField(unservedTwitterField, 'X campaign creation is not enabled on this deployment; remove twitter-ads and twitterConfig', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // With X enabled, each `twitterConfig` field is judged here by name, before anything is
      // queued, for the reason Microsoft's are judged by its builder: campaign-service refuses every
      // one of these during dispatch, after the job exists, which reaches the operator as a failed
      // job rather than as an error on the request they just made.
      const twitterRefusal = this.twitterConfigRefusal(body);
      if (twitterRefusal !== null) {
        next(
          ServiceValidationError.forField(twitterRefusal.field, twitterRefusal.message, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // The rest of the Google criteria and ad extensions, refused, not dropped, on the same terms as
      // the postal-code ids above (#3692). The legacy creator reads none of them, so a create carrying
      // `deviceBidModifiers: [{ device: 'MOBILE', bidModifier: 0 }]` would serve on mobile anyway and
      // report success. Every guard that judges these fields sits behind `cutoverOn` below, so this
      // is the only check they get with the cutover dark — a supported state during a safe deploy
      // or a rollback. The form never sends them in that state (`googleCreativeAvailable` hides
      // every one of these sections); this protects the endpoint.
      const unservedGoogleCriteria = this.unservedGoogleCriteriaField(body);
      if (unservedGoogleCriteria !== null) {
        next(
          ServiceValidationError.forField(
            unservedGoogleCriteria.field,
            `Google ${unservedGoogleCriteria.label} cannot be applied while campaign creation is not served by campaign-service on this deployment; omit ${unservedGoogleCriteria.field}`,
            {
              operation: 'campaign_create',
              service: 'campaign_controller',
            }
          )
        );
        return;
      }

      // Microsoft flight dates are refused, not dropped, on the same terms as `bidding` above.
      // Neither creator that would serve them reads the keys — the legacy one never did, and a
      // campaign-service without linuxfoundation/lfx-v2-campaign-service#409 ignores them — so
      // either would create the campaign with no flight while the request set one. The form never
      // sends them in that state (`microsoftScheduleEnabled` withholds them). Forwarded untouched
      // otherwise, as Meta's are: campaign-service judges the format and fails the job on a bad one.
      const unservedMicrosoftScheduleField = this.unservedMicrosoftScheduleField(body);
      if (unservedMicrosoftScheduleField !== null) {
        next(
          ServiceValidationError.forField(
            unservedMicrosoftScheduleField,
            'Microsoft flight dates are not enabled on this deployment; omit startDate and endDate from microsoftConfig',
            {
              operation: 'campaign_create',
              service: 'campaign_controller',
            }
          )
        );
        return;
      }

      // The Meta Instagram id and EU DSA disclosures are refused, not dropped, on the same terms.
      // Off means either the legacy creator serves (it never reads them) or the deployed
      // campaign-service predates linuxfoundation/lfx-v2-campaign-service#414's EU rule; the form never sends them in that state
      // (`metaInstagramDsaEnabled` hides the inputs). Forwarded untouched otherwise: campaign-service
      // judges them, and answers a missing or malformed one with a 400 before any job exists.
      const unservedMetaInstagramDsaField = this.unservedMetaInstagramDsaField(body);
      if (unservedMetaInstagramDsaField !== null) {
        next(
          ServiceValidationError.forField(
            unservedMetaInstagramDsaField,
            'The Meta Instagram account and EU DSA fields are not enabled on this deployment; omit instagramUserId, dsaBeneficiary and dsaPayor from metaConfig',
            {
              operation: 'campaign_create',
              service: 'campaign_controller',
            }
          )
        );
        return;
      }

      // A stored Google image is refused, not dropped, on the same terms as the Meta one below: the
      // normalizer would otherwise forward it to a service that ignores it, or drop it, and either
      // way the campaign would launch without the image the operator picked.
      const unservedGoogleAssetField = this.unservedGoogleAssetField(body);
      if (unservedGoogleAssetField !== null) {
        next(
          ServiceValidationError.forField(unservedGoogleAssetField, 'uploaded Google images are not enabled on this deployment; supply an image URL instead', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // An uploaded Meta image is refused, not dropped, on the same terms as the Reddit one (`redditCreateConfigRefusal`).
      const unservedMetaAssetField = this.unservedMetaAssetField(body);
      if (unservedMetaAssetField !== null) {
        next(
          ServiceValidationError.forField(unservedMetaAssetField, 'uploaded Meta images are not enabled on this deployment; supply an image URL instead', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // An uploaded LinkedIn image, likewise.
      const unservedLinkedInAssetField = this.unservedLinkedInAssetField(body);
      if (unservedLinkedInAssetField !== null) {
        next(
          ServiceValidationError.forField(unservedLinkedInAssetField, 'uploaded LinkedIn images are not enabled on this deployment; remove the image', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // An edited LinkedIn targeting profile (#5546), refused rather than dropped when the legacy creator
      // would serve, and refused unless it only REMOVES entries from the configured profile the
      // selection resolves to. Adding needs a name-to-URN lookup campaign-service does not offer yet
      // (linuxfoundation/lfx-v2-campaign-service#585), so a URN the ConfigMap does not already carry
      // is never forwarded: the Implement tab cannot produce one, and a direct caller must not.
      const linkedInTargetingEditRefused = this.linkedInTargetingEditRefusal(body);
      if (linkedInTargetingEditRefused !== null) {
        next(
          ServiceValidationError.forField(LINKEDIN_TARGETING_PROFILE_EDIT_FIELD, linkedInTargetingEditRefused, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // An uploaded Microsoft image, likewise.
      if (this.unservedMicrosoftAssetField(body)) {
        next(
          ServiceValidationError.forField('microsoftConfig.imageAssetId', 'uploaded Microsoft images are not enabled on this deployment; remove the image', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // Microsoft's create-time negatives (#7011), refused rather than dropped while this deployment cannot send them,
      // and held to campaign-service's rules (`microsoft.ValidateNegativeKeywords`) so a bad list is this request's 400
      // rather than a failed job.
      const microsoftNegativesRefusal = this.microsoftNegativeKeywordsRefusal(body);
      if (microsoftNegativesRefusal !== null) {
        next(
          ServiceValidationError.forField('microsoftConfig.negativeKeywords', microsoftNegativesRefusal, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // Reddit's config refusals (#6108 rows 1-3 and 5-9, #7477's post options, the lead generation objective (#7563), trackers, sub-country exclusions, negative keywords, ad-group budgets and spend cap, a manual CPM or CPV15 bid (#7562), plus `bidding`, the uploaded image and the per-campaign pixel):
      // each feature refused, never dropped, while this deployment cannot send it, and held to campaign-service's rules,
      // in its PreflightCreate order. Only for a create that selects Reddit: campaign-service pre-checks and dispatches
      // only the selected platforms, so these refusals never block another platform's create. The rules are table rows
      // in `campaign-reddit-create.utils.spec.ts` and each feature's own spec.
      // Not gated, on purpose: the custom-audiences access check below, because a permission check is never loosened.
      // Those ids on the shared ad account are named only by a caller holding `global_marketing_ops` on the project, as
      // campaign-service requires (403), and never on a check that failed (503).
      const redditConfigRefused = redditCreateConfigRefusal(platforms, body?.redditConfig, {
        bidding: canCreateWithBidding(),
        bidStrategies: canSetRedditBidStrategies(),
        conversionEvent: canSetRedditConversionEvent(),
        customAudiences: canSetRedditCustomAudiences(),
        targetingExclusions: canSetRedditTargetingExclusions(),
        subCountryGeo: canSetRedditSubCountryGeo(),
        placements: canSetRedditPlacements(),
        demographics: canSetRedditDemographics(),
        budgetType: canSetRedditBudgetType(),
        video: canSetRedditVideo(),
        carousel: canSetRedditCarousel(),
        imageAsset: canUseRedditCreativeAssets(),
        adPerVariant: canSetRedditAdPerVariant(),
        conversionPixel: canSetRedditConversionPixel(),
        allowComments: canSetRedditAllowComments(),
        displayUrl: canSetRedditDisplayUrl(),
        attributionWindow: canSetRedditAttributionWindow(),
        trafficGoal: canSetRedditTrafficGoal(),
        eventTrackers: canSetRedditEventTrackers(),
        excludedSubCountryGeo: canSetRedditSubCountryExclusions(),
        negativeKeywords: canSetRedditNegativeKeywordsAtCreate(),
        adGroupBudgets: canSetRedditAdGroupBudgets(),
        spendCap: canSetRedditSpendCap(),
        leadGeneration: canSetRedditLeadGeneration(),
        manualCpmCpv: canSetRedditManualCpmCpv(),
      });
      if (redditConfigRefused !== null) {
        throw ServiceValidationError.forField(redditConfigRefused.field, redditConfigRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      if (redditConfigNamesCustomAudiences(body?.redditConfig)) {
        await this.requireMarketingOpsAccess(req, projectSlug, 'campaign_create', 'the Reddit custom audiences', REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS);
      }
      // X website conversions (#7021): `buildTwitterConfig` fills the shared X account's web event tag, which
      // campaign-service accepts only from `global_marketing_ops` on the project (403), so the same check is made here,
      // before anything is queued, and never passes on a check that failed (503).
      if (this.twitterConfigAsksForConversions(body)) {
        await this.requireMarketingOpsAccess(req, projectSlug, 'campaign_create', 'X website conversions', TWITTER_WEBSITE_CONVERSIONS_ACCESS_ERRORS);
      }

      // Any top-level or variant LinkedIn key the create route does not check is refused before any LinkedIn
      // read or create, whatever the flags (#5764): `buildLinkedInConfig` forwards the rest of `linkedInConfig`
      // as it comes, and campaign-service decodes keys ignoring case. See `linkedInConfigKeyRefusal`.
      const linkedInKeyRefusal = linkedInConfigKeyRefusal(body?.linkedInConfig);
      if (linkedInKeyRefusal !== null) {
        throw ServiceValidationError.forField(linkedInKeyRefusal.field, linkedInKeyRefusal.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // Germany and the United Kingdom as the old shared map resolved them, corrected in the request itself (LFXV2-2665),
      // so the legacy creator, which is handed `req.body` while the cutover is off, targets the right country too.
      // An object only: `in` throws on a primitive, which campaign-service refuses on its own.
      const linkedInConfigBody: unknown = body?.linkedInConfig;
      if (linkedInConfigBody !== null && typeof linkedInConfigBody === 'object' && !Array.isArray(linkedInConfigBody) && 'geoTargets' in linkedInConfigBody) {
        const config = linkedInConfigBody as { geoTargets: unknown };
        config.geoTargets = correctLinkedInGeoTargets(config.geoTargets);
      }
      // A variant's ad name, description and call to action (#5764 rows 16–17): refused, never dropped, while this
      // deployment cannot send them, and held to campaign-service's rules. See `linkedInVariantFieldsRefusal`.
      const linkedInVariantRefusal = linkedInVariantFieldsRefusal(body?.linkedInConfig, {
        copy: canSetLinkedInVariantCopy(),
        callToAction: canSetLinkedInCallToAction(),
      });
      if (linkedInVariantRefusal !== null) {
        throw ServiceValidationError.forField(linkedInVariantRefusal.field, linkedInVariantRefusal.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn Text Ads (#5764 row 19): refused, never dropped, while this deployment cannot send them, and held to
      // campaign-service's rules. See `linkedInTextAdsRefusal`.
      const linkedInTextAdsRefused = linkedInTextAdsRefusal(body?.linkedInConfig, canSetLinkedInTextAds());
      if (linkedInTextAdsRefused !== null) {
        throw ServiceValidationError.forField(linkedInTextAdsRefused.field, linkedInTextAdsRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn video ads (#5764 row 18): refused, never dropped, while this deployment cannot send them, and held to
      // campaign-service's rules. See `linkedInVideoVariantsRefusal`.
      const linkedInVideoRefused = linkedInVideoVariantsRefusal(body?.linkedInConfig, canSetLinkedInVideoAds());
      if (linkedInVideoRefused !== null) {
        throw ServiceValidationError.forField(linkedInVideoRefused.field, linkedInVideoRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn carousel ads (campaign-service#665): refused, never dropped, while this deployment cannot send them, and
      // held to campaign-service's rules. See `linkedInCarouselRefusal`.
      const linkedInCarouselRefused = linkedInCarouselRefusal(body?.linkedInConfig, canSetLinkedInCarousel());
      if (linkedInCarouselRefused !== null) {
        throw ServiceValidationError.forField(linkedInCarouselRefused.field, linkedInCarouselRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn document ads (campaign-service#665): refused, never dropped, while this deployment cannot send them, and
      // held to campaign-service's rules. See `linkedInDocumentRefusal`.
      const linkedInDocumentRefused = linkedInDocumentRefusal(body?.linkedInConfig, canSetLinkedInDocument());
      if (linkedInDocumentRefused !== null) {
        throw ServiceValidationError.forField(linkedInDocumentRefused.field, linkedInDocumentRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // Boosting an existing LinkedIn post (campaign-service#673): refused, never dropped, while this deployment cannot send
      // it, and held to campaign-service's rules. See `linkedInBoostRefusal`.
      const linkedInBoostRefused = linkedInBoostRefusal(body?.linkedInConfig, canSetLinkedInBoost());
      if (linkedInBoostRefused !== null) {
        throw ServiceValidationError.forField(linkedInBoostRefused.field, linkedInBoostRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn Audience Expansion and Audience Network (campaign-service#667): refused, never dropped, while this
      // deployment cannot send them, and held to campaign-service's rules. See `linkedInDeliveryOptionsRefusal`.
      const linkedInDeliveryOptionsRefused = linkedInDeliveryOptionsRefusal(body?.linkedInConfig, canSetLinkedInDeliveryOptions());
      if (linkedInDeliveryOptionsRefused !== null) {
        throw ServiceValidationError.forField(linkedInDeliveryOptionsRefused.field, linkedInDeliveryOptionsRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn target cost (linuxfoundation/lfx-v2-campaign-service#674): refused, never dropped, while this deployment
      // cannot send it, and held to campaign-service's rules. See `linkedInTargetCostRefusal`.
      const linkedInTargetCostRefused = linkedInTargetCostRefusal(body?.linkedInConfig, canSetLinkedInTargetCost());
      if (linkedInTargetCostRefused !== null) {
        throw ServiceValidationError.forField(linkedInTargetCostRefused.field, linkedInTargetCostRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn custom targeting (#5764 rows 8–11): refused, never dropped, while this deployment cannot send it, and
      // held to campaign-service's rules against the same `employerExclusions` `buildLinkedInConfig` sends. See
      // `linkedInTargetingRefusal`. Age ranges, genders and years of experience (campaign-service#975) are unknown facets
      // while this deployment cannot send them.
      const linkedInTargetingRefused = linkedInTargetingRefusal(
        body?.linkedInConfig,
        canSetLinkedInTargeting(),
        getLinkedInConfig().employerExclusions,
        canSetLinkedInExtraTargetingFacets()
      );
      if (linkedInTargetingRefused !== null) {
        throw ServiceValidationError.forField(linkedInTargetingRefused.field, linkedInTargetingRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // An ad segment is an audience on the ad account every foundation shares: named only by a caller holding
      // `global_marketing_ops` on the project, as campaign-service requires (403), and never on a check that failed (503).
      if (linkedInTargetingNamesSegments(body?.linkedInConfig)) {
        await this.requireLinkedInAudienceAccess(req, projectSlug, 'campaign_create', 'the LinkedIn audience segments');
      }
      // LinkedIn objective and conversions (#5764 rows 2 and 4): refused, never dropped, while this deployment cannot send
      // them, and held to campaign-service's rules; traffic with a manual bid only while its own flag is on
      // (campaign-service#676). See `linkedInObjectiveRefusal`.
      const linkedInObjectiveRefused = linkedInObjectiveRefusal(body?.linkedInConfig, canSetLinkedInConversions(), canSetLinkedInTrafficManualBid());
      if (linkedInObjectiveRefused !== null) {
        throw ServiceValidationError.forField(linkedInObjectiveRefused.field, linkedInObjectiveRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // Conversion rules belong to the ad account every foundation shares: named only by a caller holding
      // `global_marketing_ops` on the project, as campaign-service requires (403), and never on a check that failed (503).
      if (linkedInConfigNamesConversions(body?.linkedInConfig)) {
        await this.requireLinkedInAudienceAccess(req, projectSlug, 'campaign_create', 'the LinkedIn conversion rules', 'conversions');
      }
      // The LinkedIn Engagement objective for image, video and carousel ads (campaign-service#836): refused, never dropped,
      // while this deployment cannot send it, and held to campaign-service's rules (automatic bidding, no target cost, no
      // Text Ads, boost or document). See `linkedInEngagementRefusal`.
      const linkedInEngagementRefused = linkedInEngagementRefusal(body?.linkedInConfig, canSetLinkedInEngagement());
      if (linkedInEngagementRefused !== null) {
        throw ServiceValidationError.forField(linkedInEngagementRefused.field, linkedInEngagementRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // The LinkedIn location facet, permanent location only (campaign-service#837): refused, never dropped, while this
      // deployment cannot send it, and held to campaign-service's two values. See `linkedInLocationFacetRefusal`.
      const linkedInLocationFacetRefused = linkedInLocationFacetRefusal(body?.linkedInConfig, canSetLinkedInLocationFacet());
      if (linkedInLocationFacetRefused !== null) {
        throw ServiceValidationError.forField(linkedInLocationFacetRefused.field, linkedInLocationFacetRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // The LinkedIn creative rotation (campaign-service#963): refused, never dropped, while this deployment cannot send
      // it, and held to campaign-service's two values. See `linkedInCreativeSelectionRefusal`.
      const linkedInCreativeSelectionRefused = linkedInCreativeSelectionRefusal(body?.linkedInConfig, canSetLinkedInCreativeRotation());
      if (linkedInCreativeSelectionRefused !== null) {
        throw ServiceValidationError.forField(linkedInCreativeSelectionRefused.field, linkedInCreativeSelectionRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // LinkedIn Lead Gen Form campaigns (campaign-service#664): refused, never dropped, while this deployment cannot send
      // them, and held to campaign-service's rules. See `linkedInLeadGenRefusal`.
      const linkedInLeadGenRefused = linkedInLeadGenRefusal(body?.linkedInConfig, canSetLinkedInLeadGen());
      if (linkedInLeadGenRefused !== null) {
        throw ServiceValidationError.forField(linkedInLeadGenRefused.field, linkedInLeadGenRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // A Lead Gen Form belongs to the ad account every foundation shares: named only by a caller holding
      // `global_marketing_ops` on the project, as campaign-service requires (403), and never on a check that failed (503).
      if (linkedInConfigNamesLeadGenForm(body?.linkedInConfig)) {
        await this.requireLinkedInAudienceAccess(req, projectSlug, 'campaign_create', 'the LinkedIn lead gen form', 'leadForms');
      }
      // The LinkedIn ad account to name: only the picker's explicit choice, checked against
      // campaign-service's own list (#5809) and refused when it cannot be honoured. See
      // `linkedInAdAccountToForward`.
      const linkedInAdAccountId = await this.linkedInAdAccountToForward(req, projectSlug, body);
      // Any Meta field under another spelling of its key is refused first, whatever the flags: campaign-service
      // decodes keys ignoring case, so it would reach it past every gate below. See `metaConfigKeyVariant`.
      this.refuseMetaKeyVariant(body?.metaConfig, 'campaign_create');
      // The Meta audience targeting to send (#5905), or none. See `metaTargetingToForward`.
      const metaTargeting = await this.metaTargetingToForward(req, projectSlug, body);
      // The Meta call to action, conversion event and optimization goal (#5934). See `metaAdOptionsToForward`.
      const metaAdOptions = this.metaAdOptionsToForward(body);
      // A conversion event on the Leads objective (#8095) names a pixel of the ad account every foundation shares, which
      // campaign-service takes only from a caller holding `global_marketing_ops`.
      await this.requireMetaWebsiteLeadsAccess(req, projectSlug, body, 'campaign_create');
      // The Meta ad schedule and frequency cap (#5904 row 5), checked here, before the lead form's upstream reads,
      // so a bad one fails fast. See `metaDeliveryOptionsToForward`.
      const metaDelivery = this.metaDeliveryOptionsToForward(body);
      // A Meta video ad (#6332): each variant's `videoAssetId` refused, never dropped, while this deployment cannot send
      // one (`canSetMetaVideo`, which needs the Meta assets flag too), and held to campaign-service's rules
      // (`checkMetaVideoVariants`), which it checks before the format. See `metaVideoRefusal`. Only when Meta is
      // selected, as the Reddit refusals: a create that does not select Meta never forwards a video (`buildMetaConfig`).
      const metaVideoRefused = platforms.includes('meta-ads')
        ? metaVideoRefusal(body?.metaConfig, canSetMetaVideo(), { thumbnails: canSetMetaVideoThumbnail(), leadForm: canSetMetaLeadFormMedia() })
        : null;
      if (metaVideoRefused !== null) {
        throw ServiceValidationError.forField(metaVideoRefused.field, metaVideoRefused.message, {
          operation: 'campaign_create',
          service: 'campaign_controller',
        });
      }
      // The Meta creative format and a carousel's cards (#6331), checked here for the same reason. See `metaFormatToForward`.
      const metaFormat = this.metaFormatToForward(body);
      // The Meta Instant Form of a `leads` create (#5940), or none. See `metaLeadFormToForward`.
      const metaLeadFormIdToSend = await this.metaLeadFormToForward(req, projectSlug, body);
      // The Meta create controls (`MetaCreateControlKey`), such as the spend cap. See `metaCreateControlsToForward`.
      const metaCreateControls = await this.metaCreateControlsToForward(req, projectSlug, body);
      // The addresses a NEWSLETTER brief's notes carry, or null for every other create, and
      // whether the stored brief was read as a newsletter. See `emailNoteLinksToVouch`.
      const { noteLinks: emailNoteLinks, storedIsNewsletter } = await this.emailNoteLinksToVouch(req, projectSlug, briefId, body);
      const configEnvelope = this.createConfigEnvelope(
        body,
        linkedInAdAccountId,
        metaTargeting,
        metaAdOptions,
        metaLeadFormIdToSend,
        metaDelivery,
        metaFormat,
        emailNoteLinks,
        storedIsNewsletter,
        metaCreateControls
      );

      // The channel the Google config resolved to, read ONCE for every channel fence below rather
      // than re-read and re-cast by each of them. `unknown`, not the channel union: it is whatever
      // `buildGoogleAdsConfig` put there, and each fence checks it is a string before using it.
      const googleChannel: unknown = (configEnvelope['googleAdsConfig'] as { channel?: unknown } | undefined)?.channel;

      // Validated here, matching the `jobId` and `project` checks in `getJobStatus`, rather than
      // being left to `createCampaigns`.
      //
      // Left to fall through, a missing slug produced "this campaign could not be created because
      // its brief has not been saved yet" — which is wrong (the brief may be saved; the caller
      // just omitted the param) and, worse, is a TERMINAL refusal that blocks legacy fall-through,
      // so with the cutover dark a missing slug failed a create the legacy path could have served.
      // A missing query param is a client 400.
      //
      // Only when the cutover is on: with the flags off the legacy path neither reads nor needs
      // these params, so requiring them there would be the same category error as the
      // unconfigured-platform guard was.
      //
      // All THREE flags, matching `createCampaigns` exactly. Checking CREATE alone was a narrower
      // version of that same mistake: with CREATE on but BRIEFS or JOBS off the cutover is dark,
      // `createCampaigns` returns `enabled: false`, and the request is served by the legacy path —
      // which needs no slug. Rejecting it here would 400 a request that path handles fine.
      const cutoverOn =
        isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceCreate) &&
        isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs) &&
        isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceJobs);
      // The stored brief, read at most once per create and only when first needed: by the Demand Gen
      // and Display ad group name checks (`googleAdGroupEventName`) or the destination check further down.
      let storedBrief: Promise<{ read: boolean; url: string; eventName: string }> | undefined;
      const readStoredBrief = (): Promise<{ read: boolean; url: string; eventName: string }> =>
        (storedBrief ??= this.readBriefDestinationUrl(req, typeof body?.eventSlug === 'string' ? body.eventSlug : '', projectSlug, briefId));
      if (cutoverOn && projectSlug === '') {
        next(
          ServiceValidationError.forField('project', 'creating through campaign-service requires the project the brief was saved under', {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // Every pre-dispatch refusal below goes out as a bare `next(ServiceValidationError.forField(
      // ...))`, with no `logger.warning` beside it. `apiErrorHandler` already logs each one at WARN
      // — `getSeverity()` maps a validation error there, and `ServiceValidationError.getLogContext`
      // puts the field and the operator-facing reason in `validation_errors` — so a local warning
      // would be a second WARN line for one event. Bare `next` is also how the rest of this server
      // raises a named refusal (e.g. `meeting.controller.ts`'s `generate_agenda`).
      if (cutoverOn && platforms.includes('google-ads')) {
        // A gate google-ads fails before its first mutate, and one this request is responsible
        // for: `preflightCampaign` refuses a budget that rounds to zero micros ("campaign budget
        // must be > 0"). `buildGoogleAdsConfig` derives it from `budgetUsd` times the Search
        // share, so a zero (or absent) budget — or a share that multiplies out to zero — produces
        // exactly that refusal, reported as the opaque "platform campaign creation failed".
        // Named here so the operator sees the field instead.
        // Compared in MICROS, not as the raw float, because micros is the denomination upstream
        // actually judges: it scales by GOOGLE_ADS_MICROS_PER_UNIT, ROUNDS, and refuses a zero.
        // A positive budget below half a micro therefore survives a naive `> 0` test and is still
        // refused upstream — reachable here because `buildGoogleAdsConfig` derives this value from
        // `budgetUsd` TIMES the Search share, so a small budget on a small share multiplies down
        // into exactly that gap. Rounding the same way upstream does makes the refused set
        // identical to upstream's rather than a subset of it.
        //
        // `Math.round(NaN)` is `NaN` and every comparison against it is false, so a NaN budget
        // passes through rather than being refused here — deliberate, and the same choice the
        // LinkedIn guard below makes with its explicit `Number.isFinite` test. Meta's guard does
        // refuse a NaN, because its `!(budget > 0)` form mirrors the `> 0` test Meta itself
        // applies; that is the upstream contract differing, not these two guards disagreeing.
        // Either way no guard may be the only reason a create fails.
        const googleBudget = (configEnvelope['googleAdsConfig'] as { budget?: unknown } | undefined)?.budget;
        if (typeof googleBudget === 'number' && Math.round(googleBudget * GOOGLE_ADS_MICROS_PER_UNIT) < 1) {
          next(
            ServiceValidationError.forField(
              'budgetUsd',
              'the Google Ads budget must be greater than 0 — this one resolves to no spend at all once the Search share is applied. Set a larger budget and create again.',
              { operation: 'campaign_create', service: 'campaign_controller' }
            )
          );
          return;
        }
      }

      // LinkedIn enforces platform MINIMUMS, not just a positive budget: $10 for a daily budget
      // and $100 for a lifetime (total) one — `minDailyBudgetUSD` / `minLifetimeBudgetUSD` in
      // `internal/platform/linkedin/config.go`, enforced inside `CreateCampaign`
      // (`internal/platform/linkedin/client.go`) under the comment "Enforce LinkedIn's
      // per-campaign budget minimums BEFORE any POST". A $25 total budget is therefore a certain,
      // silent, pre-spend refusal today — and an entirely plausible thing for an operator to
      // enter, since nothing in the Implementation tab says the floor exists or that it moves
      // tenfold with the budget-type toggle.
      //
      // Both inputs are first-class on the request (`LinkedInCampaignCreateRequest.budgetUsd` /
      // `.lifetimeBudget`) and `buildLinkedInConfig` passes them through untouched, so the value
      // judged here is exactly the one the Go validator will see.
      if (cutoverOn && platforms.includes('linkedin-ads')) {
        const linkedInEnvelope = configEnvelope['linkedInConfig'] as { budgetUsd?: unknown; lifetimeBudget?: unknown } | undefined;
        const linkedInBudget = linkedInEnvelope?.budgetUsd;
        if (typeof linkedInBudget === 'number' && Number.isFinite(linkedInBudget)) {
          const isLifetime = linkedInEnvelope?.lifetimeBudget === true;
          const minimum = isLifetime ? LINKEDIN_MIN_LIFETIME_BUDGET_USD : LINKEDIN_MIN_DAILY_BUDGET_USD;
          // Compared against the ROUNDED value, matching the Go side, which validates the amount
          // it is about to put on the wire (`strconv.FormatFloat(.., 'f', 2, 64)`) rather than the
          // raw float. Comparing the raw value instead would refuse 99.999 on a lifetime budget —
          // a value Go rounds to 100.00 and accepts.
          const rounded = Math.round(linkedInBudget * 100) / 100;
          if (rounded < minimum) {
            next(
              ServiceValidationError.forField(
                'budgetUsd',
                `LinkedIn requires at least $${minimum} for a ${isLifetime ? 'total (lifetime)' : 'daily'} budget, and this campaign is set to $${rounded}. Raise the budget${isLifetime ? ` or switch it to a daily budget, which has a $${LINKEDIN_MIN_DAILY_BUDGET_USD} minimum` : ''} and create again.`,
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }
        }
      }

      // A LinkedIn daily cap beside a lifetime budget (#5774), refused rather than dropped when the
      // legacy creator would serve, and held to campaign-service's own rules otherwise
      // (`linkedin.ValidateDailyCap`), so the operator gets this field's sentence instead of a
      // generic refusal. See `linkedInDailyCapRefusal`.
      const linkedInDailyCapRefusal = this.linkedInDailyCapRefusal(body);
      if (linkedInDailyCapRefusal !== null) {
        next(
          ServiceValidationError.forField(LINKEDIN_DAILY_CAP_FIELD, linkedInDailyCapRefusal, {
            operation: 'campaign_create',
            service: 'campaign_controller',
          })
        );
        return;
      }

      // Google's location targeting mode (#6557), for a create that selects Google or names no platform
      // (`googleImplied`, which the legacy creator reads as a Google create): refused, never dropped, while this
      // deployment cannot send it (dropping it would quietly narrow the campaign to `presence`), and anything but
      // campaign-service's two spellings refused by name, as its preflight refuses it. The rules are table rows in
      // `campaign-google-geo-target-type.utils.spec.ts`.
      if (googleImplied) {
        const geoTargetTypeRefused = googleGeoTargetTypeRefusal(body?.geoTargetType, canSetGoogleGeoTargetType());
        if (geoTargetTypeRefused !== null) {
          next(ServiceValidationError.forField('geoTargetType', geoTargetTypeRefused, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
        // The countdown headline (G12, #7529) on the same terms: refused, never dropped, while this deployment
        // cannot send it. Its own rules are judged with the other Search fields (`googleSearchAdsRefusal`).
        const countdownDisabled = googleCountdownDisabledRefusal(body?.headlineCountdown, canSetGoogleCountdown());
        if (countdownDisabled !== null) {
          next(ServiceValidationError.forField('headlineCountdown', countdownDisabled, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // The Demand Gen channels (#7591), on the same terms: refused, never dropped, while this deployment cannot send
      // them (dropping them would serve on channels the operator turned off), and off Demand Gen or malformed refused by
      // name, as campaign-service's preflight refuses them. The rules are table rows in
      // `campaign-google-demand-gen-channels.utils.spec.ts`.
      if (googleImplied) {
        const demandGenChannelsRefused = googleDemandGenChannelsRefusal(body?.googleDemandGenChannels, canSetGoogleDemandGenChannels(), googleChannel);
        if (demandGenChannelsRefused !== null) {
          next(
            ServiceValidationError.forField('googleDemandGenChannels', demandGenChannelsRefused, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }

      // The Display frequency cap (#7531), on the same terms: refused, never dropped, while this deployment cannot send
      // it (dropping it would show the ads more often than asked), and a bad range, unit or channel refused by name, as
      // campaign-service's preflight refuses it. The rules are table rows in `campaign-google-frequency-cap.utils.spec.ts`.
      if (googleImplied) {
        const frequencyCapRefused = googleFrequencyCapRefusal(body?.googleFrequencyCap, canSetGoogleFrequencyCap(), googleChannel);
        if (frequencyCapRefused !== null) {
          next(ServiceValidationError.forField('googleFrequencyCap', frequencyCapRefused, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // Content exclusions (#7592), on the same terms: refused, never dropped, while this deployment cannot send them
      // (dropping them would show the ads beside the excluded content), and an unknown label or another channel refused
      // by name, as campaign-service's preflight refuses them. The rules are table rows in
      // `campaign-google-content-suitability.utils.spec.ts`.
      if (googleImplied) {
        const contentLabelsRefused = googleContentLabelsRefusal(body?.googleExcludedContentLabels, canSetGoogleContentSuitability(), googleChannel);
        if (contentLabelsRefused !== null) {
          next(
            ServiceValidationError.forField('googleExcludedContentLabels', contentLabelsRefused, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }

      // Advanced tracking (#7571), on the same terms: refused, never dropped, while this deployment cannot send it, and a
      // malformed template, suffix or custom parameter refused by name, as campaign-service's preflight refuses it. The
      // rules are table rows in `campaign-google-tracking.utils.spec.ts`.
      if (googleImplied) {
        const trackingRefused = googleTrackingRefusal(body?.googleTracking, canSetGoogleTracking());
        if (trackingRefused !== null) {
          next(ServiceValidationError.forField('googleTracking', trackingRefused, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // The total budget (#7574), on the same terms: refused, never dropped, while this deployment cannot send it
      // (dropping it would spend the total every day), and a channel or flight campaign-service would refuse named
      // first. The rules are table rows in `campaign-google-total-budget.utils.spec.ts`.
      if (googleImplied) {
        const totalBudgetRefused = googleTotalBudgetRefusal(
          body?.googleLifetimeBudget,
          canSetGoogleTotalBudget(),
          googleChannel,
          body?.startDate,
          body?.endDate
        );
        if (totalBudgetRefused !== null) {
          next(ServiceValidationError.forField('googleLifetimeBudget', totalBudgetRefused, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // Google Ads resolves every country code against a CURATED map before its first mutate and
      // hard-errors on a miss — `validateGeoTargets` (`internal/platform/googleads/geo.go`):
      // "geo target %q is not a supported country code". The map holds 30 entries, and
      // `GOOGLE_ADS_GEO_TARGET_MAP` is the same 30 (verified code-for-code), so no COUNTRY CODE this
      // guard rejects is one the dispatcher would accept.
      //
      // Upstream's `resolveGeoEntry` also accepts a raw NUMERIC geo target constant id in this list —
      // how a caller addresses a city, region, metro or postal code — and the Implementation tab now
      // sends one for every postal-code target the operator adds, after the country chips. Such an
      // id is judged the way upstream judges it: for its canonical SHAPE only, never against the
      // country map. Whether 9031945 names a real postal code needs Google, and upstream's own
      // comment declines that lookup ("a well-formed id naming nothing is refused by Google at the
      // criteria mutate"), so this guard cannot do better than the shape either.
      //
      // The shape test in `buildGoogleAdsConfig` is not enough on its own. It admits any two-letter
      // code, so `PT` or `ZA` — well-formed, assigned, and offered nowhere in this map — passes the
      // builder, reaches Go, and comes back as the orchestrator's opaque "platform campaign
      // creation failed" with the real reason only in the pod log. Naming the code here is the
      // whole point of the guard; the builder stays shape-only so the two judgements do not drift.
      //
      // The count cap is upstream's too, counted across BOTH spellings together because upstream
      // counts the one list, and is checked BEFORE de-duplication there, so this one is too: a list
      // that is only over the cap because it repeats an entry is still refused, which is what the
      // dispatcher does.
      if (cutoverOn && platforms.includes('google-ads')) {
        const googleGeoTargets = (configEnvelope['googleAdsConfig'] as { geoTargets?: unknown } | undefined)?.geoTargets;
        if (Array.isArray(googleGeoTargets)) {
          const entries = googleGeoTargets.filter((g): g is string => typeof g === 'string');
          // A numeric entry that is not the canonical spelling of a positive id — `02840`, `0`, a
          // 21-digit run — is refused by upstream before any mutate, with its own message, so it is
          // named here with that message rather than reported as an unsupported country.
          const nonCanonical = entries.find((g) => GOOGLE_ADS_GEO_TARGET_ID_PATTERN.test(g) && !isCanonicalGoogleAdsResourceId(g));
          if (nonCanonical !== undefined) {
            next(
              ServiceValidationError.forField(
                'geoTargets',
                `Google Ads location ${googleAdsEchoed(nonCanonical)} is not the canonical spelling of a positive geo target constant id. Use the id with no leading zeros and create again.`,
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }

          const unsupported = entries.filter((g) => !GOOGLE_ADS_GEO_TARGET_ID_PATTERN.test(g) && !(g in GOOGLE_ADS_GEO_TARGET_MAP));
          if (unsupported.length > 0) {
            next(
              ServiceValidationError.forField(
                'countryCode',
                `Google Ads cannot target ${unsupported.join(', ')} on this path. Pick a different country and create again.`,
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }

          if (googleGeoTargets.length > GOOGLE_ADS_MAX_GEO_TARGETS) {
            next(
              // `geoTargets`, not `countryCode`: the list now holds postal-code ids as well as countries.
              ServiceValidationError.forField(
                'geoTargets',
                `Google Ads accepts at most ${GOOGLE_ADS_MAX_GEO_TARGETS} countries and postal codes together on one campaign, and this one has ${googleGeoTargets.length}. Remove some and create again.`,
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }
        }

        // `validateGeoPlan`'s remaining steps, in ITS order: the EXCLUSION list resolves after the
        // targeted one, then the both-lists clash, then the Demand Gen proximity fence, then the
        // radius targets themselves. Every one of these would otherwise reach the operator as the
        // orchestrator's opaque "platform campaign creation failed", with the real reason only in
        // the pod log.
        const rawExcludedGeoTargets = body?.excludedGeoTargets;
        if (rawExcludedGeoTargets !== undefined && rawExcludedGeoTargets !== null) {
          const refuseExcluded = (message: string): void =>
            next(ServiceValidationError.forField('excludedGeoTargets', message, { operation: 'campaign_create', service: 'campaign_controller' }));
          // Go decodes `excludedGeoTargets` into a `[]string`, so a non-list or a non-string entry
          // is refused before `resolveGeoList` runs. Reading either as absent would create a
          // campaign that serves in a market the operator explicitly asked it to stay out of.
          if (!Array.isArray(rawExcludedGeoTargets) || rawExcludedGeoTargets.some((g) => typeof g !== 'string')) {
            refuseExcluded('Google Ads excluded locations must be a list of country codes or numeric geo target constant ids.');
            return;
          }

          const excluded = googleUpperCodeList(rawExcludedGeoTargets);
          // NO CHANNEL FENCE, and the omission is deliberate: `validateGeoPlan` applies none to the
          // exclusion list, so exclusions reach every channel including Demand Gen. Gating them the
          // way languages and proximity are gated would refuse creates upstream accepts.
          //
          // Then the shared judge, in `validateGeoPlan`'s order: the cap on the SUBMITTED length (per
          // list, so a full exclusion list beside a full targeted list is accepted), each entry with
          // the first bad one winning, then the targeted-and-excluded clash. The clash is judged on
          // the DISPATCHED targeted list — the same value the guard above judged and the builder
          // sends — and by RESOLVED id, so `US` and `2840` clash however each half is spelled.
          const dispatchedGeoTargets = Array.isArray(googleGeoTargets) ? googleUpperCodeList(googleGeoTargets) : [];
          const excludedRefusal = googleExcludedGeoListRefusal(excluded, dispatchedGeoTargets);
          if (excludedRefusal) {
            refuseExcluded(excludedRefusal);
            return;
          }
        }

        // Radius targets, after the two id lists, as `validateGeoPlan` orders them.
        const rawProximityTargets = body?.proximityTargets;
        if (rawProximityTargets !== undefined && rawProximityTargets !== null) {
          const refuseProximity = (message: string): void =>
            next(ServiceValidationError.forField('proximityTargets', message, { operation: 'campaign_create', service: 'campaign_controller' }));
          // The Go decode into `[]googleAdsProximityConfig` refuses a non-list, a non-object entry,
          // a non-numeric coordinate or radius, or a non-string unit. A null entry or field decodes
          // to a zero, which the entry checks below refuse by name.
          if (!Array.isArray(rawProximityTargets) || !rawProximityTargets.every((entry) => this.isProximityShape(entry))) {
            refuseProximity('Google Ads radius targets must be a list of objects with a numeric latitude, longitude and radius and a radius unit.');
            return;
          }

          if (rawProximityTargets.length > 0 && typeof googleChannel === 'string') {
            // REFUSED by name, not withheld, and checked BEFORE the cap because `validateGeoPlan`
            // checks it before it calls `validateProximityTargets`. Demand Gen attaches location
            // criteria at the ad group level, where upstream has not verified that a proximity
            // criterion is accepted, so it refuses rather than creating a paid campaign to find out.
            if (!(GOOGLE_CHANNELS_WITH_PROXIMITY as readonly string[]).includes(googleChannel)) {
              refuseProximity(
                `Google Ads does not accept radius targets on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns, which target locations at the ad group level. Remove the radius targets or pick a different channel, then create again.`
              );
              return;
            }

            // Upstream's cap, checked against the SUBMITTED count before any exact repeat is
            // collapsed — "a caller handing over a list longer than this has lost track of what it
            // is asking for, and silently shrinking it into the cap would hide that".
            if (rawProximityTargets.length > GOOGLE_ADS_MAX_PROXIMITY_TARGETS) {
              refuseProximity(
                `Google Ads accepts at most ${GOOGLE_ADS_MAX_PROXIMITY_TARGETS} radius targets on one campaign, and this one has ${rawProximityTargets.length}. Remove some and create again.`
              );
              return;
            }

            // Entry by entry, refusing on the FIRST bad one, in `validateProximityTargets`' order.
            // A REPEAT is not among the refusals: upstream collapses an exact repeat rather than
            // refusing it, so refusing one here would be an over-refusal of a create that works.
            const targets = this.googleProximityList(rawProximityTargets);
            for (const [index, target] of targets.entries()) {
              const refusal = this.googleProximityRefusal(target, index);
              if (refusal) {
                refuseProximity(refusal);
                return;
              }
            }
          }
        }

        // The language twin of the two guards above: a list that fails in Go comes back as the
        // orchestrator's opaque "platform campaign creation failed". So every upstream refusal is
        // made here first, by name, in UPSTREAM'S OWN ORDER — JSON decode, `validateCriteriaPlan`'s
        // Demand Gen fence, then `resolveLanguageList`'s cap and per-entry tests — so a request that
        // breaks two rules is refused for the one upstream would name. Judged on the dispatched list.
        const rawLanguages = body?.languages;
        if (rawLanguages !== undefined && rawLanguages !== null) {
          // Upstream decodes `languages` into a Go `[]string`, so a non-array or a non-string entry
          // is refused before any validator runs. Reading either as absent would dispatch an
          // every-language campaign the caller never asked for.
          if (!Array.isArray(rawLanguages) || rawLanguages.some((l) => typeof l !== 'string')) {
            next(
              ServiceValidationError.forField('languages', 'Google Ads languages must be a list of language codes or numeric language constant ids.', {
                operation: 'campaign_create',
                service: 'campaign_controller',
              })
            );
            return;
          }

          const languages = googleUpperCodeList(rawLanguages);
          if (languages.length > 0 && typeof googleChannel === 'string') {
            // REFUSED by name, not dropped, for a channel the list leaves out: upstream's contract for
            // the field is "refused, never silently dropped". None is left out since campaign-service
            // v1.0.31 (Demand Gen takes them on its ad group, #459), so this arm is dormant; it stays so
            // a channel fenced again needs only the constant changed, as the ad schedule arm does.
            if (!(GOOGLE_CHANNELS_WITH_LANGUAGES as readonly string[]).includes(googleChannel)) {
              next(
                ServiceValidationError.forField(
                  'languages',
                  `Google Ads does not accept campaign languages on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the languages or pick a different channel, then create again.`,
                  { operation: 'campaign_create', service: 'campaign_controller' }
                )
              );
              return;
            }

            // Upstream's cap, checked BEFORE de-duplication there and so here too: a list over the
            // cap only because it repeats a code is still refused.
            if (languages.length > GOOGLE_ADS_MAX_LANGUAGES) {
              next(
                ServiceValidationError.forField(
                  'languages',
                  `Google Ads accepts at most ${GOOGLE_ADS_MAX_LANGUAGES} languages on one campaign, and this one has ${languages.length}. Remove some and create again.`,
                  { operation: 'campaign_create', service: 'campaign_controller' }
                )
              );
              return;
            }

            // Entry by entry, refusing on the FIRST bad one, as `resolveLanguageList` does.
            for (const language of languages) {
              const refusal = this.googleLanguageRefusal(language);
              if (refusal) {
                next(ServiceValidationError.forField('languages', refusal, { operation: 'campaign_create', service: 'campaign_controller' }));
                return;
              }
            }
          }
        }

        // Ad schedules last of the criteria, as `validateCriteriaPlan` runs `validateAdSchedules`
        // after it has resolved the language list. Same reason as the three guards above: an entry
        // Go refuses comes back as the orchestrator's opaque "platform campaign creation failed",
        // so every refusal is made here first, by name, in upstream's own order.
        // The channel and EFFECTIVE bidding strategy both criteria judges below read: the
        // `biddingStrategy` `googleBidding` forwards, read from it so the two cannot drift (it
        // JS-trims, so a U+FEFF pad is already gone), or the channel default upstream picks when it
        // forwards none. Resolved once, and only for a known channel: the schedule and device
        // blocks use it only after their channel fences have passed.
        const criteriaChannel = (GOOGLE_CAMPAIGN_CHANNELS as readonly unknown[]).includes(googleChannel) ? (googleChannel as GoogleCampaignChannel) : null;
        const criteriaStrategy = criteriaChannel === null ? '' : googleEffectiveBiddingStrategy(this.googleBidding(body)['biddingStrategy'], criteriaChannel);

        const rawAdSchedules = body?.adSchedules;
        if (rawAdSchedules !== undefined && rawAdSchedules !== null) {
          const refuseAdSchedules = (message: string): void =>
            next(ServiceValidationError.forField('adSchedules', message, { operation: 'campaign_create', service: 'campaign_controller' }));
          // The Go decode into `[]googleAdsAdScheduleConfig` refuses a non-list, a non-object entry,
          // a non-string day or a non-numeric hour, minute or bid modifier. A null FIELD decodes to
          // a zero, which the entry checks below refuse by name. A null ENTRY is refused here
          // instead, unlike a null radius target — see {@link isAdScheduleShape} for why.
          if (!Array.isArray(rawAdSchedules) || !rawAdSchedules.every((entry) => this.isAdScheduleShape(entry))) {
            refuseAdSchedules('Google Ads ad schedules must be a list of objects with a day of week and numeric start and end hours and minutes.');
            return;
          }

          if (rawAdSchedules.length > 0 && typeof googleChannel === 'string') {
            // REFUSED by name, not withheld, for a channel the list leaves out — none since
            // campaign-service v1.0.31, which takes ad schedules on Demand Gen too (#474). A Demand
            // Gen window carrying a bid modifier is refused by `googleAdScheduleRefusal` below, as
            // `validateCriteriaPlan` refuses it there under every strategy.
            if (!(GOOGLE_CHANNELS_WITH_AD_SCHEDULES as readonly string[]).includes(googleChannel)) {
              refuseAdSchedules(
                `Google Ads does not accept ad schedules on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the ad schedules or pick a different channel, then create again.`
              );
              return;
            }

            // Upstream's cap, checked against the SUBMITTED count before any exact repeat is
            // collapsed, exactly where `validateAdSchedules` checks its own.
            if (rawAdSchedules.length > GOOGLE_ADS_MAX_AD_SCHEDULES) {
              refuseAdSchedules(
                `Google Ads accepts at most ${GOOGLE_ADS_MAX_AD_SCHEDULES} ad schedules on one campaign, and this one has ${rawAdSchedules.length}. Remove some and create again.`
              );
              return;
            }

            // One call, not a per-entry loop: three of upstream's refusals — an exact repeat with a
            // different bid modifier, an overlap, and the per-day limit — are about an entry's
            // relationship to the entries before it and cannot be decided from the entry alone.
            // Judged under the EFFECTIVE strategy (`criteriaStrategy`): a schedule bid modifier is
            // refused under Smart Bidding, where Google would store it and never bid it
            // (campaign-service forwards it).
            const scheduleRefusal = googleAdScheduleRefusal(
              this.googleAdScheduleList(rawAdSchedules),
              criteriaStrategy,
              criteriaChannel as GoogleCampaignChannel
            );
            if (scheduleRefusal) {
              refuseAdSchedules(scheduleRefusal);
              return;
            }
          }
        }

        // Device bid modifiers then the two demographic exclusion lists, in `validateCriteriaPlan`'s
        // own order — languages, ad schedules, devices, age ranges, genders. Same reason as every
        // guard above: an entry Go refuses comes back as the orchestrator's opaque "platform
        // campaign creation failed", so every refusal is made here first, by name.
        const rawDeviceBidModifiers = body?.deviceBidModifiers;
        if (rawDeviceBidModifiers !== undefined && rawDeviceBidModifiers !== null) {
          const refuseDevices = (message: string): void =>
            next(ServiceValidationError.forField('deviceBidModifiers', message, { operation: 'campaign_create', service: 'campaign_controller' }));
          // The Go decode into `[]googleAdsDeviceBidModifierConfig` refuses a non-list, a non-object
          // entry, a non-string device or a non-numeric bid modifier. A null MODIFIER is accepted by
          // the decode because Go reads it as the same nil pointer an omitted key gives — the
          // omitted-modifier check below is what refuses both. A null ENTRY is refused here instead,
          // on the same reasoning as {@link isAdScheduleShape}: upstream refuses it too, as an entry
          // that omits its modifier, so only the wording differs — and this wording says the entry is
          // malformed rather than blaming a device the caller never wrote.
          if (!Array.isArray(rawDeviceBidModifiers) || !rawDeviceBidModifiers.every((entry) => this.isDeviceBidModifierShape(entry))) {
            refuseDevices('Google Ads device bid modifiers must be a list of objects with a device and a numeric bid modifier.');
            return;
          }

          const devices = this.googleDeviceBidModifierList(rawDeviceBidModifiers);
          // OUTSIDE the channel fence, and before it, because upstream checks it outside its own:
          // `googleAdsDeviceBidModifiers` runs in the DISPATCHER, before the channel switch, so that
          // the create and adoption paths refuse a malformed entry identically. An entry that omits
          // its modifier is therefore named even on a channel that would have refused the whole list
          // a moment later.
          for (const [index, device] of devices.entries()) {
            if (device.bidModifier === undefined) {
              refuseDevices(
                `The Google Ads device bid modifier ${index + 1} names ${googleAdsEchoed(device.device)} but no bid modifier. Supply one — 0 is not "no adjustment" but a -100% modifier that stops the campaign serving on that device — then create again.`
              );
              return;
            }
          }

          if (devices.length > 0 && typeof googleChannel === 'string') {
            // REFUSED by name, not withheld, on a channel outside the fence. Every Google channel is
            // inside it today; Demand Gen and Performance Max take a device only as an exclusion, and
            // `googleDeviceBidModifierRefusal` below refuses any modifier but 0 there, and on
            // Performance Max a list excluding every device, as `validateCriteriaPlan` does.
            if (!(GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS as readonly string[]).includes(googleChannel)) {
              refuseDevices(
                `Google Ads does not accept device bid modifiers on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove them or pick a different channel, then create again.`
              );
              return;
            }

            // Upstream's cap, checked against the SUBMITTED count exactly where
            // `validateDeviceBidModifiers` checks its own: the size of the channel's device
            // vocabulary (`deviceTypesFor`), four on Demand Gen and Performance Max and three
            // elsewhere. A longer list necessarily repeats a device — the per-entry pass would refuse
            // it anyway, but `validateDeviceBidModifiers` names the cap first and so does this. One
            // order difference: on those two channels `validateCriteriaPlan` refuses a non-zero
            // modifier, and on Performance Max an every-device exclusion, BEFORE the cap, so an
            // over-long list carrying one is refused here for the cap and upstream for the other.
            // Either way it is refused before any upstream call.
            const maxDevices = googleAdsDevicesOn(criteriaChannel as GoogleCampaignChannel).length;
            if (devices.length > maxDevices) {
              refuseDevices(
                `Google Ads accepts at most ${maxDevices} device bid modifiers on one ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[criteriaChannel as GoogleCampaignChannel]} campaign, one per device, and this one has ${devices.length}. Remove some and create again.`
              );
              return;
            }

            // One call, not a per-entry loop: the repeated-device refusal is about an entry's
            // relationship to the entries before it and cannot be decided from the entry alone.
            // Judged under the EFFECTIVE strategy (`criteriaStrategy`), because `validateBiddingPlan`
            // refuses any non-zero device modifier under all but Manual CPC, and Display's default is
            // automated.
            const deviceRefusal = googleDeviceBidModifierRefusal(devices, criteriaStrategy, criteriaChannel as GoogleCampaignChannel);
            if (deviceRefusal) {
              refuseDevices(deviceRefusal);
              return;
            }
          }
        }

        // Age ranges then genders. Both lists are capped INDEPENDENTLY at the same number, and both
        // COLLAPSE a repeat rather than refusing it — the opposite of the device list above. The
        // asymmetry is upstream's and it is about what a repeat costs: a repeated device carries a
        // second bid modifier, one of which Google would silently drop, while a repeated exclusion
        // asks twice for the one thing it already said.
        //
        // Age ranges first. The channel fence here is the second half of Performance Max's split: it
        // takes demographics as asset-group signals, which this client does not create, so a
        // campaign-level exclusion there is refused rather than created somewhere the operator
        // cannot see it.
        const ageRangeRefusal = googleExcludedAgeRangesRefusal(body?.excludedAgeRanges, googleChannel);
        if (ageRangeRefusal) {
          next(ServiceValidationError.forField('excludedAgeRanges', ageRangeRefusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }

        // Then genders, through the same helper. The cap is PER LIST upstream, not shared with the
        // age ranges: `validateExcludedGenders` checks `maxDemographicExclusions` against its own
        // length, so a request at the cap on BOTH lists is accepted — which is why this is a second
        // call and not a second field folded into the first.
        const genderRefusal = googleExcludedGendersRefusal(body?.excludedGenders, googleChannel);
        if (genderRefusal) {
          next(ServiceValidationError.forField('excludedGenders', genderRefusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }

        // The ad-group demographics (linuxfoundation/lfx-v2-campaign-service#473, #497, #499), right after
        // the criteria plan as `preflightCampaignKind` judges them: the income and parental exclusions,
        // then Search's observed dimensions, then Display's positive targeting — the last two compared
        // with the exclusions above, which upstream has accepted by then.
        const demographicExclusions = {
          ageRanges: body?.excludedAgeRanges,
          genders: body?.excludedGenders,
          incomeRanges: body?.excludedIncomeRanges,
          parentalStatuses: body?.excludedParentalStatuses,
        };
        const adGroupDemographicRefusal = googleAdGroupDemographicExclusionsRefusal(body?.excludedIncomeRanges, body?.excludedParentalStatuses, googleChannel);
        if (adGroupDemographicRefusal) {
          next(
            ServiceValidationError.forField(adGroupDemographicRefusal.field, adGroupDemographicRefusal.message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
        const observedRefusal = googleObservedDemographicsRefusal(body?.observedDemographics, googleChannel, demographicExclusions);
        if (observedRefusal) {
          next(ServiceValidationError.forField('observedDemographics', observedRefusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
        const displayDemographicsRefusal = googleDisplayDemographicsRefusal(body?.displayDemographics, googleChannel, demographicExclusions);
        if (displayDemographicsRefusal) {
          next(
            ServiceValidationError.forField('displayDemographics', displayDemographicsRefusal, { operation: 'campaign_create', service: 'campaign_controller' })
          );
          return;
        }

        // The Search ad group's further ads, every ad's display paths and the create-time negatives
        // (#4991). Each is refused BY NAME off Search rather than withheld, as upstream refuses it
        // (`preflightCampaignKind`); on Search each goes through the same shared judge the Implement
        // tab holds Create on, so an entry Go would refuse after dispatch — as the orchestrator's
        // opaque "platform campaign creation failed" — is named here first.
        const searchAdsRefusal = this.googleSearchAdsRefusal(body, googleChannel);
        if (searchAdsRefusal) {
          next(
            ServiceValidationError.forField(searchAdsRefusal.field, searchAdsRefusal.message, { operation: 'campaign_create', service: 'campaign_controller' })
          );
          return;
        }

        // Display optimized targeting and Performance Max final URL expansion (#7421): each refused by name
        // off its own channel, as campaign-service's preflight refuses it (#843), and when not a boolean.
        const channelSettingsRefusal = googleChannelSettingsRefusal(body, googleChannel);
        if (channelSettingsRefusal) {
          next(
            ServiceValidationError.forField(channelSettingsRefusal.field, channelSettingsRefusal.message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // Display placement exclusions (#462): refused by name off Display, as `validateDisplayTargeting`
        // refuses them, and on Display through the same shared judge the Implement tab holds Create on.
        const placementsRefusal = this.googleExcludedPlacementsRefusal(body, googleChannel);
        if (placementsRefusal) {
          next(ServiceValidationError.forField('excludedPlacements', placementsRefusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }

        // Performance Max's short description (#5219), judged on the descriptions the built config will
        // carry. campaign-service refuses a started creative with none of 60 or less before the budget,
        // but the job reports that only as "platform campaign creation failed", so it is named here.
        const performanceMaxCreative = (configEnvelope['googleAdsConfig'] as { performanceMaxCreative?: { descriptions?: unknown } } | undefined)
          ?.performanceMaxCreative;
        if (googleChannel === 'performance-max' && googlePerformanceMaxShortDescriptionMissing(performanceMaxCreative?.descriptions)) {
          next(
            ServiceValidationError.forField('performanceMaxCreative.descriptions', GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_REFUSAL, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The Demand Gen audiences (#5244), first because `validateDemandGenAdGroups` opens with the
        // single ad group's audience beside the list: through the same shared judge the Implement tab
        // holds Create on, on the shape only (the account is not known here; upstream judges it before
        // anything is created).
        const audienceRefusal = this.googleDemandGenAudienceRefusal(body, googleChannel);
        if (audienceRefusal) {
          next(
            ServiceValidationError.forField(GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY, audienceRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The named Demand Gen ad groups (#5226), first because upstream judges the list before any
        // creative: through the same shared judge the Implement tab holds Create on.
        const adGroupEventName = await this.googleAdGroupEventName(body, googleChannel, readStoredBrief);
        const adGroupsRefusal = this.googleDemandGenAdGroupsRefusal(body, googleChannel, adGroupEventName);
        if (adGroupsRefusal) {
          next(
            ServiceValidationError.forField(this.googleCallToActionField(GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY, adGroupsRefusal), adGroupsRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // Several ads for the single Demand Gen ad group (#5226), which upstream judges inside the same
        // ad group step, after the list above: through the same shared judge the Implement tab holds
        // Create on.
        const adsRefusal = this.googleDemandGenAdsRefusal(body, googleChannel, adGroupEventName);
        if (adsRefusal) {
          next(
            ServiceValidationError.forField(this.googleCallToActionField(GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY, adsRefusal), adsRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The Demand Gen demographics (linuxfoundation/lfx-v2-campaign-service#498, #518), after the ad
        // groups as `preflightCampaignKind` judges them: the single ad group's, then each group's own,
        // through the same shared judge the Implement tab holds Create on. Judged on the RAW body, since
        // the normalizer drops a value Go could not decode.
        const demandGenDemographicsRefusal = googleDemandGenDemographicsRefusal(
          body?.demandGenDemographics,
          body?.demandGenAdGroups,
          body?.demandGenAudience,
          googleChannel
        );
        if (demandGenDemographicsRefusal) {
          next(
            ServiceValidationError.forField(demandGenDemographicsRefusal.field, demandGenDemographicsRefusal.message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The named Display ad groups (#475), through the same shared judge the Implement tab holds Create on.
        const displayAdGroupsRefusal = this.googleDisplayAdGroupsRefusal(body, googleChannel, adGroupEventName);
        if (displayAdGroupsRefusal) {
          next(
            ServiceValidationError.forField(GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY, displayAdGroupsRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The Display audiences (#5262): refused by name off Display, as `validateDisplayTargeting` refuses
        // them, and on Display through the same shared judge the Implement tab holds Create on, on the shape
        // only (the account is not known here; upstream judges it before anything is created).
        const displayAudiencesRefusal = this.googleDisplayAudiencesRefusal(body, googleChannel);
        if (displayAudiencesRefusal) {
          next(
            ServiceValidationError.forField(GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY, displayAudiencesRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // The Demand Gen video ad (#5226), through the same shared judge the Implement tab holds
        // Create on, so a video ad Go would refuse after dispatch is named here first.
        const videoRefusal = this.googleDemandGenVideoRefusal(body, googleChannel);
        if (videoRefusal) {
          next(
            ServiceValidationError.forField(this.googleCallToActionField(GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY, videoRefusal), videoRefusal, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // Repeated headlines, long headlines and descriptions, malformed or repeated pasted image URLs,
        // and one stored image held twice in a slot (#7376, #7377): campaign-service refuses each (`validateCreativeText`,
        // `validateImageEntries`) only after dispatch, as the opaque "platform campaign creation
        // failed". The Implement tab flags the field on the same shared judge.
        const entriesRefusal = googleCreativeEntriesRefusal(body, googleChannel);
        if (entriesRefusal) {
          next(
            ServiceValidationError.forField(entriesRefusal.field, entriesRefusal.message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }

        // Every Google call to action held to its list (#1614): Google refuses an unlisted Demand Gen
        // image or Display call to action only at `adGroupAds:mutate`, after the campaign exists, and
        // campaign-service checks the text only from v1.0.36 (#595; earlier releases check its length).
        // The Implement tab holds Create on the same judge.
        const callToActionRefusal = googleCallToActionRefusal(body as unknown as Record<string, unknown>, googleChannel);
        if (callToActionRefusal) {
          next(
            ServiceValidationError.forField(callToActionRefusal.field, callToActionRefusal.message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
          return;
        }
      }

      // Audience segments, in `validateAudienceSegments`' own order: JSON decode, the cap on the RAW
      // list, then each entry, first bad one wins — and only THEN the Search-only fence, because
      // upstream validates the list in `precomputeAdGroupAdInputs` before `preflightCampaignKind`
      // refuses it off Search. Each would otherwise fail in Go as the opaque "platform campaign
      // creation failed". A repeat is not refused: upstream collapses it.
      const rawAudienceSegments = body?.audienceSegments;
      if (cutoverOn && platforms.includes('google-ads') && rawAudienceSegments !== undefined && rawAudienceSegments !== null) {
        const refuse = (message: string): void =>
          next(ServiceValidationError.forField('audienceSegments', message, { operation: 'campaign_create', service: 'campaign_controller' }));
        // Upstream decodes `audienceSegments` into a Go `[]string`, so either fault is refused there
        // before any validator runs. Reading it as absent would create the campaign untargeted.
        if (!Array.isArray(rawAudienceSegments) || rawAudienceSegments.some((s) => typeof s !== 'string')) {
          refuse('Google Ads audience segments must be a list of user list resource names.');
          return;
        }
        const segments = this.googleAudienceSegmentList(rawAudienceSegments);
        if (segments.length > 0 && typeof googleChannel === 'string') {
          if (segments.length > GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS) {
            refuse(
              `Google Ads accepts at most ${GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS} audience segments on one campaign, and this one has ${segments.length}. Remove some and create again.`
            );
            return;
          }
          for (const [index, segment] of segments.entries()) {
            const refusal = this.googleAudienceSegmentRefusal(segment, index);
            if (refusal) {
              refuse(refusal);
              return;
            }
          }
          // REFUSED by name, not withheld: upstream fails the whole create on any channel but
          // Search. The UI never sends this — its section and payload gate on the same list.
          if (!(GOOGLE_CHANNELS_WITH_AUDIENCE_SEGMENTS as readonly string[]).includes(googleChannel)) {
            refuse(
              `Google Ads only accepts audience segments on Search campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the segments or pick Search, then create again.`
            );
            return;
          }
        }
      }

      // The Search campaign-level user lists (lfx-v2-campaign-service#525), in
      // `validateCampaignAudienceSegments`' own order (`search_campaign_audiences.go:63-115` at
      // v1.0.33): the Go decode into `[]string`, then nothing at all for an empty list (`:65`), the
      // Search-only fence (`:68`), the one-level rule beside `audienceSegments` (`:71`), the raw bound
      // (`:82`), each entry (`:87-104`), and the cap on the distinct lists (`:111`). Upstream runs it
      // in the job, after the `audienceSegments` checks above, so a request that breaks both is
      // refused for those first. Every refusal names the entry by position, never by its text.
      //
      // Two upstream rules are not repeated here. The account match (`:99`): the BFF cannot see the
      // campaign's account without an upstream call, so that refusal arrives as the job's own
      // result. And `adGroups[].audienceSegments` (`:74-78`): no request field reaches it, because the
      // Search ad group this BFF names (`googleSearchAds`) never carries segments of its own.
      const rawCampaignSegments = body?.campaignAudienceSegments as unknown;
      if (cutoverOn && platforms.includes('google-ads') && rawCampaignSegments !== undefined && rawCampaignSegments !== null) {
        const refusal = this.googleCampaignAudienceSegmentsRefusal(body, rawCampaignSegments, googleChannel);
        if (refusal !== null) {
          next(ServiceValidationError.forField('campaignAudienceSegments', refusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // The Search campaign's excluded user lists (#7134): Search only, each entry a user list resource name,
      // and none the campaign also observes on either observation field (`googleSearchExcludedUserListsRefusal`), as
      // upstream's `search_audience_exclusions.go` refuses overlap with both. The account match is upstream's.
      const rawSearchExclusions = body?.searchExcludedAudienceSegments as unknown;
      if (cutoverOn && platforms.includes('google-ads') && rawSearchExclusions !== undefined && rawSearchExclusions !== null) {
        const offSearch =
          typeof googleChannel === 'string' && googleChannel !== 'search' && Array.isArray(rawSearchExclusions) && rawSearchExclusions.length > 0;
        const refusal = offSearch
          ? 'Google Ads excludes user lists from this form on Search campaigns only. Remove the excluded user lists or pick Search, then create again.'
          : googleSearchExcludedUserListsRefusal(rawSearchExclusions, [
              ...this.googleAudienceSegmentList(body?.campaignAudienceSegments),
              ...this.googleAudienceSegmentList(body?.audienceSegments),
            ]);
        if (refusal !== null) {
          next(ServiceValidationError.forField('searchExcludedAudienceSegments', refusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // The Search campaign's shared negative keyword lists (#6837), in `validateSharedNegativeKeywordLists`' order
      // (`internal/platform/googleads/shared_negative_lists.go`): the decode, nothing for an empty list, the Search-only
      // fence, each entry, then the cap on the distinct lists. The account match and the list's type are upstream's.
      const rawSharedNegativeLists = body?.sharedNegativeKeywordLists as unknown;
      if (cutoverOn && platforms.includes('google-ads') && rawSharedNegativeLists !== undefined && rawSharedNegativeLists !== null) {
        const refusal = googleSharedNegativeKeywordListsRefusal(rawSharedNegativeLists, typeof googleChannel === 'string' ? googleChannel : null);
        if (refusal !== null) {
          next(ServiceValidationError.forField('sharedNegativeKeywordLists', refusal, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // Sitelinks next, BEFORE callouts, as `validateAssetPlan` runs `validateSitelinks` first: JSON
      // decode, the sitelink fence (Search, Demand Gen, Performance Max), the cap, then each entry in
      // `validateSitelinks`' order, first bad one wins. Each would otherwise fail in Go as the opaque
      // "platform campaign creation failed". On Demand Gen and Performance Max the entries are judged
      // exactly as on Search: upstream runs the same `validateSitelinks` on all three. One order
      // difference: on Demand Gen upstream refuses any other extension list, and on Performance Max a
      // call, promotion or price, BEFORE it judges a sitelink, so a request carrying both a bad
      // sitelink and one of those is refused here for the sitelink and upstream for the other. Either
      // way it is refused before any upstream call, and the UI never sends the other there.
      const rawSitelinks = body?.sitelinks;
      if (cutoverOn && platforms.includes('google-ads') && rawSitelinks !== undefined && rawSitelinks !== null) {
        const refuse = (message: string): void =>
          next(ServiceValidationError.forField('sitelinks', message, { operation: 'campaign_create', service: 'campaign_controller' }));
        // The Go decode into `[]googleAdsSitelinkConfig` refuses a non-list, a non-object entry or a
        // non-string field. A null entry or field decodes to blanks, which the entry checks refuse.
        if (!Array.isArray(rawSitelinks) || !rawSitelinks.every((entry) => this.isSitelinkShape(entry))) {
          refuse('Google Ads sitelinks must be a list of objects with text fields.');
          return;
        }
        if (rawSitelinks.length > 0 && typeof googleChannel === 'string') {
          // REFUSED by name, not withheld: `validateAssetPlan` fails the whole create on Display and
          // Video, counting every entry. The UI never sends this — its section and payload gate on the
          // same list.
          if (!(GOOGLE_CHANNELS_WITH_SITELINKS as readonly string[]).includes(googleChannel)) {
            refuse(
              `Google Ads sitelinks are only sent on Search, Demand Gen and Performance Max campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the sitelinks or pick Search, Demand Gen or Performance Max, then create again.`
            );
            return;
          }
          if (rawSitelinks.length > GOOGLE_ADS_MAX_SITELINKS) {
            refuse(
              `Google Ads accepts at most ${GOOGLE_ADS_MAX_SITELINKS} sitelinks on one campaign, and this one has ${rawSitelinks.length}. Remove some and create again.`
            );
            return;
          }
          const seen = new Set<string>();
          for (const [index, sitelink] of this.googleSitelinkList(rawSitelinks).entries()) {
            const refusal = this.googleSitelinkRefusal(sitelink, index, seen);
            if (refusal) {
              refuse(refusal);
              return;
            }
          }
        }
      }

      // The callout twin of the language guard above, in UPSTREAM'S OWN ORDER and after it, as
      // `validateAssetPlan` runs after `validateCriteriaPlan`: JSON decode, the Search-and-Performance-Max fence,
      // `validateCallouts`' cap, then each entry (blank, rune bound, case-folded repeat), first bad
      // one wins. Each would otherwise fail in Go as the opaque "platform campaign creation failed".
      const rawCallouts = body?.callouts;
      if (cutoverOn && platforms.includes('google-ads') && rawCallouts !== undefined && rawCallouts !== null) {
        const refuse = (message: string): void =>
          next(ServiceValidationError.forField('callouts', message, { operation: 'campaign_create', service: 'campaign_controller' }));
        // Upstream decodes `callouts` into a Go `[]string`, so either fault is refused there before
        // any validator runs. Reading it as absent would create the campaign without them.
        if (!Array.isArray(rawCallouts) || rawCallouts.some((c) => typeof c !== 'string')) {
          refuse('Google Ads callouts must be a list of text.');
          return;
        }
        const callouts = this.googleCalloutList(rawCallouts);
        if (callouts.length > 0 && typeof googleChannel === 'string') {
          // REFUSED by name, not withheld: `validateAssetPlan` fails the whole create on Demand Gen,
          // Display and Video. The UI never sends this — its section and payload gate on the same list.
          if (!(GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS as readonly string[]).includes(googleChannel)) {
            refuse(
              `Google Ads only accepts callouts on Search and Performance Max campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the callouts or pick Search or Performance Max, then create again.`
            );
            return;
          }
          if (callouts.length > GOOGLE_ADS_MAX_CALLOUTS) {
            refuse(
              `Google Ads accepts at most ${GOOGLE_ADS_MAX_CALLOUTS} callouts on one campaign, and this one has ${callouts.length}. Remove some and create again.`
            );
            return;
          }
          const seen = new Set<string>();
          for (const [index, callout] of callouts.entries()) {
            const refusal = this.googleCalloutRefusal(callout, index, seen);
            if (refusal) {
              refuse(refusal);
              return;
            }
          }
        }
      }

      // Structured snippets LAST of the three, as `validateAssetPlan` runs `validateStructuredSnippets`
      // after `validateCallouts`: JSON decode, the Search-and-Performance-Max fence, the cap, then each entry in
      // `validateStructuredSnippets`' order, first bad one wins. Each would otherwise fail in Go as
      // the opaque "platform campaign creation failed".
      const rawSnippets = body?.structuredSnippets;
      if (cutoverOn && platforms.includes('google-ads') && rawSnippets !== undefined && rawSnippets !== null) {
        const refuse = (message: string): void =>
          next(ServiceValidationError.forField('structuredSnippets', message, { operation: 'campaign_create', service: 'campaign_controller' }));
        // The Go decode into `[]googleAdsStructuredSnippetConfig` refuses a non-list, a non-object
        // entry, a non-string header or a `values` holding anything but text. A null entry, field
        // or VALUE decodes to a blank instead — the entry checks refuse the first two by name, and
        // upstream's value loop skips the third exactly as it skips a typed blank.
        if (!Array.isArray(rawSnippets) || !rawSnippets.every((entry) => this.isStructuredSnippetShape(entry))) {
          refuse('Google Ads structured snippets must be a list of objects with a header and a list of values.');
          return;
        }
        if (rawSnippets.length > 0 && typeof googleChannel === 'string') {
          // REFUSED by name, not withheld: `validateAssetPlan` fails the whole create on Demand Gen,
          // Display and Video, counting every entry. The UI never sends this.
          if (!(GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS as readonly string[]).includes(googleChannel)) {
            refuse(
              `Google Ads only accepts structured snippets on Search and Performance Max campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the snippets or pick Search or Performance Max, then create again.`
            );
            return;
          }
          if (rawSnippets.length > GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS) {
            refuse(
              `Google Ads accepts at most ${GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS} structured snippets on one campaign, and this one has ${rawSnippets.length}. Remove some and create again.`
            );
            return;
          }
          const seenHeaders = new Set<string>();
          for (const [index, snippet] of this.googleStructuredSnippetList(rawSnippets).entries()) {
            const refusal = this.googleStructuredSnippetRefusal(snippet, index, seenHeaders);
            if (refusal) {
              refuse(refusal);
              return;
            }
          }
        }
      }

      // Call extensions, promotions, prices and the lead form, after the snippets and in that order, as
      // `validateAssetPlan` runs `validateCallExtensions`, `validatePromotionExtensions`,
      // `validatePriceExtensions` and `validateLeadFormExtensions` after `validateStructuredSnippets`. Each
      // list takes the same four steps the three above do — JSON decode, a channel fence (here Search only), the raw-slice cap, then each
      // entry in upstream's own order, first bad one wins — so they share one walk rather than
      // four copies of it. The per-entry rules live in `campaign-google-assets.utils` and `campaign-google-lead-form.utils`, the one copy
      // the Implementation tab's add guard also judges by.
      if (cutoverOn && platforms.includes('google-ads')) {
        const assetRefusal =
          this.googleAssetListRefusal(body?.callExtensions, googleChannel, {
            plural: 'call extensions',
            singular: 'call extension',
            max: GOOGLE_ADS_MAX_CALL_EXTENSIONS,
            shapeMessage: 'Google Ads call extensions must be a list of objects with a country code and a phone number.',
            isShape: (entry) => this.isCallExtensionShape(entry),
            entryRefusal: (raw) => {
              const calls = this.googleCallExtensionList(raw);
              return this.firstAssetRefusal(calls, (call, i) => googleCallExtensionRefusal(call, calls.slice(0, i)));
            },
          }) ??
          this.googleAssetListRefusal(body?.promotions, googleChannel, {
            plural: 'promotions',
            singular: 'promotion',
            max: GOOGLE_ADS_MAX_PROMOTIONS,
            shapeMessage: 'Google Ads promotions must be a list of objects whose amounts are numbers and whose other fields are text.',
            isShape: (entry) => this.isPromotionShape(entry),
            entryRefusal: (raw) => {
              const promotions = this.googlePromotionList(raw);
              return this.firstAssetRefusal(promotions, (promotion, i) => googlePromotionRefusal(promotion, promotions.slice(0, i)));
            },
          }) ??
          this.googleAssetListRefusal(body?.prices, googleChannel, {
            plural: 'price extensions',
            singular: 'price extension',
            max: GOOGLE_ADS_MAX_PRICE_EXTENSIONS,
            shapeMessage: 'Google Ads price extensions must be a list of objects with text fields and a list of rows whose amounts are numbers.',
            isShape: (entry) => this.isPriceExtensionShape(entry),
            entryRefusal: (raw) => this.firstAssetRefusal(this.googlePriceExtensionList(raw), (price) => googlePriceExtensionRefusal(price)),
          }) ??
          // The lead form (#7420), last, as `validateAssetPlan` runs `validateLeadFormExtensions` after the
          // prices. One per campaign (`GOOGLE_ADS_MAX_LEAD_FORMS`), Search only, rules in `campaign-google-lead-form.utils`.
          this.googleAssetListRefusal(body?.leadForms, googleChannel, {
            plural: 'lead forms',
            singular: 'lead form',
            max: GOOGLE_ADS_MAX_LEAD_FORMS,
            shapeMessage: 'Google Ads lead forms must be a list of objects whose fields are text and whose questions are a list of text.',
            isShape: (entry) => this.isLeadFormShape(entry),
            entryRefusal: (raw) => this.firstAssetRefusal(this.googleLeadFormList(raw), (form) => googleLeadFormRefusal(form)),
          });
        if (assetRefusal) {
          next(ServiceValidationError.forField(assetRefusal.field, assetRefusal.message, { operation: 'campaign_create', service: 'campaign_controller' }));
          return;
        }
      }

      // Performance Max search themes (linuxfoundation/lfx-v2-campaign-service#461), after the extensions and the creative, as
      // `preflightCampaignKind` runs `validatePerformanceMaxSignals` after `validateAssetPlan` and
      // `validatePerformanceMaxCreative`: JSON decode, the Performance-Max-only fence, the asset group
      // the themes attach to, then the shared judge (the cap on the submitted list, then each entry).
      // Each would otherwise fail in Go as the opaque "platform campaign creation failed".
      const rawSearchThemes: unknown = body?.performanceMaxSearchThemes;
      if (cutoverOn && platforms.includes('google-ads') && rawSearchThemes !== undefined && rawSearchThemes !== null) {
        const refuse = (message: string): void =>
          next(ServiceValidationError.forField('performanceMaxSearchThemes', message, { operation: 'campaign_create', service: 'campaign_controller' }));
        // Upstream decodes the field into a Go `[]string`, so a non-list or a non-string entry is
        // refused there before any validator runs. Reading it as absent would drop the themes.
        if (!Array.isArray(rawSearchThemes) || rawSearchThemes.some((t) => typeof t !== 'string')) {
          refuse('Google Ads search themes must be a list of text.');
          return;
        }
        const themes = this.googleSearchThemeList(rawSearchThemes);
        if (themes.length > 0 && typeof googleChannel === 'string') {
          // REFUSED by name, not withheld: upstream fails the whole create on any channel but
          // Performance Max, the one channel with asset groups. The UI never sends this.
          if (!(GOOGLE_CHANNELS_WITH_SEARCH_THEMES as readonly string[]).includes(googleChannel)) {
            refuse(
              `Google Ads only accepts search themes on Performance Max campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the search themes or pick Performance Max, then create again.`
            );
            return;
          }
          // The asset group is created only from the creative the built config carries, so the test
          // is on that config: a creative that empties out under the normalizer creates no group.
          if (!('performanceMaxCreative' in ((configEnvelope['googleAdsConfig'] as Record<string, unknown> | undefined) ?? {}))) {
            refuse(GOOGLE_PERFORMANCE_MAX_SEARCH_THEMES_NEED_CREATIVE_REFUSAL);
            return;
          }
          const themesRefusal = googlePerformanceMaxSearchThemesRefusal(themes);
          if (themesRefusal) {
            refuse(themesRefusal);
            return;
          }
        }
      }

      // The Performance Max audience signal (#5262), after the themes, as `validatePerformanceMaxSignals`
      // judges the audience after them: the Performance-Max-only fence, the asset group it attaches to, then
      // the shared judge on the value as dispatched (trimmed with Go's rules; a blank one is omitted, never
      // sent). A value that is not a string was refused right after the access check. The account is not
      // known here; upstream judges it before anything is created.
      const audienceSignal = typeof rawAudienceSignal === 'string' ? googleAdsTrimSpace(rawAudienceSignal) : '';
      if (cutoverOn && platforms.includes('google-ads') && audienceSignal !== '' && typeof googleChannel === 'string') {
        const refuse = (message: string): void =>
          next(
            ServiceValidationError.forField(GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_REQUEST_KEY, message, {
              operation: 'campaign_create',
              service: 'campaign_controller',
            })
          );
        // REFUSED by name, not withheld: upstream fails the whole create on any channel but Performance Max.
        if (!(GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL as readonly string[]).includes(googleChannel)) {
          refuse(
            `Google Ads only accepts an audience signal on Performance Max campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel} campaigns. Remove the audience signal or pick Performance Max, then create again.`
          );
          return;
        }
        if (!('performanceMaxCreative' in ((configEnvelope['googleAdsConfig'] as Record<string, unknown> | undefined) ?? {}))) {
          refuse(GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_NEED_CREATIVE_REFUSAL);
          return;
        }
        const signalRefusal = googlePerformanceMaxAudienceSignalRefusal(audienceSignal);
        if (signalRefusal) {
          refuse(signalRefusal);
          return;
        }
      }

      // Meta refuses a non-positive budget before its first mutate ("invalid budget: must be a
      // positive number", `internal/platform/meta/client.go`), exactly as google-ads does above.
      // Microsoft's equivalent is already covered — `buildMicrosoftConfig` returns null for a
      // non-positive budget and `hasPlatformConfig` then names it — but Meta's builder only
      // RENAMES the key (`budgetUsd` becomes `budget`) and forwards whatever it was given, so
      // nothing between the form and the ad platform judges this value today.
      if (cutoverOn && platforms.includes('meta-ads')) {
        const metaBudget = (configEnvelope['metaConfig'] as { budget?: unknown } | undefined)?.budget;
        if (typeof metaBudget === 'number' && !(metaBudget > 0)) {
          next(
            // States the CONSTRAINT rather than reporting the submitted value. This route has no
            // body validator, so a direct caller can reach this branch with a negative budget,
            // and a message asserting it "is 0" would then describe a value the caller did not
            // send and hand them a remedy that does not match what they did.
            //
            // Judged as a raw float, where google-ads above is judged in micros. Meta's own floor
            // is one MINOR currency unit, whose scale depends on the ad account's currency — 100
            // for USD, 1 for JPY — and this application cannot see that currency (same gap the
            // builder's FX note describes). Mirroring the arithmetic would mean guessing the
            // offset, and guessing high refuses creates Meta accepts. Non-positive is the part
            // that is refused under every currency, so it is the only part asserted here.
            ServiceValidationError.forField(
              'budgetUsd',
              'the Meta Ads budget must be greater than 0 to fund a campaign. Set a budget above 0 and create again.',
              {
                operation: 'campaign_create',
                service: 'campaign_controller',
              }
            )
          );
          return;
        }
      }

      // Meta and Reddit both require the flight to END AFTER it starts, and both refuse before
      // their first mutate — `!endDate.After(startDate)` in each `CreateCampaign`
      // (`internal/platform/meta/client.go`, `internal/platform/reddit/client.go`). The
      // comparison is STRICT on both sides, so a one-day campaign entered as the same date twice
      // is refused, which is the likeliest way an operator trips this.
      //
      // Only these two are checked. LinkedIn takes no flight window on this path, and Microsoft's
      // (`microsoftConfig.startDate`/`endDate`, linuxfoundation/lfx-v2-campaign-service#409) is
      // left to campaign-service: either date may be sent alone, and a bad one fails the platform
      // job there, so this predicate is not its rule to borrow.
      //
      // Google carries one too (`googleFlightWindow`) but is judged separately below, because its
      // test is a DIFFERENT one: `validateFlightWindow` refuses on `end.Before(start)`, not on
      // `!end.After(start)`, so Google accepts a same-day flight that Meta and Reddit refuse.
      //
      // Meta additionally refuses a start date already in the past, which is NOT replicated: it
      // compares against the pod's current UTC calendar day, so a create submitted near the date
      // boundary could be judged differently here than upstream. Refusing a create the platform
      // would have accepted is the one failure mode these guards must not have, so that case is
      // left to Go.
      for (const platform of ['meta-ads', 'reddit-ads'] as const) {
        if (!cutoverOn || !platforms.includes(platform)) continue;

        const envelopeKey = platform === 'meta-ads' ? 'metaConfig' : 'redditConfig';
        const schedule = configEnvelope[envelopeKey] as { startDate?: unknown; endDate?: unknown } | undefined;
        if (!this.isReversedFlightWindow(schedule?.startDate, schedule?.endDate)) continue;

        next(
          ServiceValidationError.forField(
            'endDate',
            `the campaign end date must be after its start date, and ${platform === 'meta-ads' ? 'Meta' : 'Reddit'} will refuse this flight. Set an end date at least one day after the start date and create again.`,
            { operation: 'campaign_create', service: 'campaign_controller' }
          )
        );
        return;
      }

      // Google (#4848): campaign-service's `validateFlightWindow` refuses an end BEFORE the start,
      // before its first mutate, but the operator saw only the orchestrator's "platform campaign
      // creation failed". A same-day flight is legal there, so it stays legal here. The window is
      // the request's top-level pair, which is what `googleFlightWindow` forwards.
      if (cutoverOn && platforms.includes('google-ads') && this.isReversedFlightWindow(body?.startDate, body?.endDate, { sameDayAllowed: true })) {
        next(
          ServiceValidationError.forField(
            'endDate',
            `the campaign end date (${String(body.endDate).trim()}) is before its start date (${String(body.startDate).trim()}), and Google will refuse this flight. Set an end date on or after the start date and create again.`,
            { operation: 'campaign_create', service: 'campaign_controller' }
          )
        );
        return;
      }

      // Google Search with no keyword left (#4848). The builder drops blank terms, so a list of
      // only blanks arrives here empty. campaign-service accepts an empty list but creates an ad
      // group with no criteria, which never serves, and its activation gate refuses it later
      // ("at least one keyword criterion is required"). The Implement tab refuses this case with
      // `googleSearchKeywordsError`, and this keeps an older bundle or a direct call from creating
      // the shell. Judged on the built config, so it covers exactly what would be dispatched.
      const googleSearchConfig = configEnvelope['googleAdsConfig'] as { channel?: unknown; keywords?: unknown } | undefined;
      if (cutoverOn && googleSearchConfig?.channel === 'search' && Array.isArray(googleSearchConfig.keywords) && googleSearchConfig.keywords.length === 0) {
        next(
          ServiceValidationError.forField(
            'keywords',
            'Google Search needs at least one keyword to serve, and this create has none. Add a keyword to the brief, or choose another campaign type, and create again.',
            { operation: 'campaign_create', service: 'campaign_controller' }
          )
        );
        return;
      }

      // EVERY enabled platform refuses a create whose STORED BRIEF has no usable registration
      // URL, and each refuses BEFORE its first mutate — so nothing is created on the ad account
      // and the operator sees only the orchestrator's opaque "platform campaign creation failed".
      // This is not a google-ads quirk; it was verified across all five:
      // google-ads `buildAdFinalURL` (`internal/platform/googleads/ad_copy.go`); microsoft's
      // `validateAdURL`, called from `campaign.go` with the comment "BEFORE the campaign is
      // created"; and the three `validateRegistrationURL` siblings in linkedin, meta and reddit,
      // each called from `CreateCampaign` ahead of any POST. The guard is therefore keyed on the
      // cutover arm, not on a platform selection.
      //
      // The Implementation tab makes Registration URL a `Validators.required` field, which reads
      // as "this value is being sent". It is not: the cutover create request below carries only
      // (briefId, projectSlug, platforms, configEnvelope, campaignTypes), and campaign-service
      // reads the destination exclusively from the brief it already stores — `decodeBriefFields`
      // takes `brief.url` and falls back to the nested `event_details.registrationUrl`
      // (`internal/dispatch/reddit.go`). Only the PLANNING tab ever persists that field: the paid
      // brief editor's Registration URL (#5490), reached from the Implement tab by Edit brief, which
      // is the remedy each message below names.
      //
      // Refuse here instead, naming the field. This is a READ and a refusal, deliberately: the
      // brief is NOT patched from `body.registrationUrl`, because replacing a brief moves its
      // version and campaign-service gates the create on the brief still being approved AT the
      // version approval was read at (`internal/service/brief.go`, "brief is no longer approved
      // at the expected version"). A write here would trade one confusing failure for another.
      //
      // Refusing the WHOLE create rather than dropping the affected platform matches the contract
      // this file already keeps: `hasPlatformConfig` refuses every platform when ONE is
      // unconfigurable ("No configuration was built for: …") rather than quietly creating the
      // rest. A platform that cannot be satisfied is an operator input error, not a partial
      // outcome to absorb.
      //
      // Gated on an AD platform being selected, not on `cutoverOn` alone. Every platform surveyed
      // above is an ad platform; `hubspot` is also legal on this request, and its dispatcher never
      // reads the brief's destination at all — `internal/dispatch/hubspot.go` takes only an
      // OPTIONAL `ButtonURL` from `hubspotConfig`. The `platforms.includes('hubspot')` refusal
      // further down sits on the LEGACY arm, after this one, so an email-only create does reach
      // here. Without the predicate it would be refused for a field campaign-service would never
      // have looked at — refusing a create the platform would have accepted, which is the one
      // failure mode these guards must not have.
      //
      // Nor is it read for a LinkedIn document ad (campaign-service#665): its post carries the PDF and no landing page, so
      // campaign-service skips the registration URL check for it, and a document-only create needs none.
      const linkedInDocument = linkedInConfigIsDocument(body?.linkedInConfig);
      if (cutoverOn && platforms.some((p) => p !== 'hubspot' && !(p === 'linkedin-ads' && linkedInDocument))) {
        const briefDestination = await readStoredBrief();
        // `read: false` means the brief lookup could not be ESTABLISHED, which is explicitly not a
        // refusal — this guard exists to name a knowable input error, never to add a new way for a
        // create to fail. Only a brief that was read and judged is acted on.
        if (briefDestination.read) {
          // Shape, not just emptiness. Each platform's validator requires an absolute http/https
          // URL with a hostname and no userinfo, so a registration URL typed without a scheme
          // ("agenticsday.org") is PRESENT and still refused upstream — invisible to a
          // present/absent check, and the likeliest way an operator-typed URL reaches here looking
          // fine. `describeDestinationUrl` mirrors those validators' judgement, so this can only
          // refuse what upstream was already going to refuse.
          const shape = this.describeDestinationUrl(briefDestination.url);
          if (shape !== 'ok' && shape !== 'ok-http') {
            next(
              ServiceValidationError.forField(
                'registrationUrl',
                shape === 'empty'
                  ? 'the saved brief has no registration URL, so the ad platforms have no destination for the paid traffic. Select Edit brief, enter the Registration URL, then Save & Proceed to Implement and create again.'
                  : "the saved brief's registration URL is not a complete web address, so the ad platforms will refuse it. Select Edit brief, enter a full https:// Registration URL, then Save & Proceed and create again.",
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }

          // Meta alone requires HTTPS (`internal/platform/meta/client.go`, "registration URL must
          // use HTTPS"); the other four accept either scheme. So a plain-http brief URL is a
          // certain refusal for a create that selects Meta and a perfectly good one otherwise —
          // which is why the scheme is judged here, against the selection, rather than folded
          // into the shape check above and applied to everyone.
          if (shape === 'ok-http' && platforms.includes('meta-ads')) {
            next(
              ServiceValidationError.forField(
                'registrationUrl',
                "Meta Ads only accepts an https:// destination, and the saved brief's registration URL uses http://. Select Edit brief, change the Registration URL to https://, then Save & Proceed and create again.",
                { operation: 'campaign_create', service: 'campaign_controller' }
              )
            );
            return;
          }
        }
      }

      // The unconfigured-platform refusal lives INSIDE `createCampaigns`, deliberately, so that it
      // is gated by the cutover flags along with everything else there.
      //
      // It was here for one revision, above this call, and that was a regression: the guard tests
      // for a CAMPAIGN-SERVICE envelope key, but sitting here it ran unconditionally and refused
      // demand-gen-only Google creates even with every flag OFF — a case the legacy path has
      // always supported, because `includeGoogle` gates on platform membership alone and Google's
      // inputs live on the request root rather than in a config object. Gating the legacy path on
      // a concept it does not have is a category error.
      const viaService = await this.campaignServiceClient.createCampaigns(req, briefId, projectSlug, platforms, configEnvelope, {
        campaignTypes: body?.campaignTypes,
        // A confirmed "create another" (#4983). Judged in `createCampaigns`, not trusted.
        ...(body?.another ? { another: body.another } : {}),
      });

      if (viaService.enabled && viaService.jobId !== null) {
        logger.success(req, 'campaign_create', startTime, { jobId: viaService.jobId, via: 'campaign-service' });
        // The SAME response shape as the legacy path, so the client polls one way. The job id is
        // a UUID here and `job_...` there, which is exactly what lets the poll route send each
        // one back to the system that owns it.
        res.json({ jobId: viaService.jobId });
        return;
      }
      // A confirmed "create another" (#4983) exists only on the cutover path. With create dark the legacy
      // creator would drop `another` and send an unconditional create, so refuse it terminally instead.
      if (!viaService.enabled && body?.another) {
        logger.warning(req, 'campaign_create', 'create-another requested while the campaign-service create cutover is dark', { briefId, projectSlug });
        res.json({ jobId: '', error: "Creating another campaign isn't available right now, so nothing was created. Reload the page and try again." });
        return;
      }
      if (viaService.enabled && viaService.error !== null) {
        // Enabled but refused: do NOT fall through. The legacy path would create campaigns on the
        // platforms while the user is being told creation failed, which is the one outcome worth
        // more than a confusing error message.
        logger.warning(req, 'campaign_create', 'campaign-service refused the create; not falling back', { briefId, projectSlug });
        // `indeterminate` travels with it: a create that MAY have started must not read as a refusal.
        res.json({ jobId: '', error: viaService.error, ...(viaService.indeterminate ? { indeterminate: true } : {}) });
        return;
      }

      // The email channel exists ONLY on the cutover path, so it must not fall through here.
      //
      // Widening `platforms` to `CampaignAnyPlatform` is what makes this reachable: before it,
      // `platforms: ['hubspot']` was a type error at every caller. The legacy path has no HubSpot
      // client and no `includeHubspot` arm — it pushes "Unsupported platform(s): hubspot" into its
      // `errors` array and then completes with an EMPTY promise list. That is the shape this
      // cutover exists to prevent: a job that finishes, after the inline 45s wait, having created
      // nothing, reported through a partial-success envelope rather than as a refusal.
      //
      // `hasPlatformConfig` cannot catch it — that guard lives inside `createCampaigns`,
      // deliberately gated by the flags, so with the cutover dark it never runs.
      //
      // Refused terminally rather than passed through, matching the `viaService.error` arm above:
      // when we know the create cannot succeed, saying so beats a 45-second wait for a result that
      // names zero campaigns.
      if (platforms.includes('hubspot')) {
        logger.warning(req, 'campaign_create', 'email campaign requested while the campaign-service cutover is dark', { briefId, projectSlug });
        res.json({
          jobId: '',
          error: 'Email campaigns require the campaign-service cutover to be enabled. The legacy creation path cannot stage email.',
        });
        return;
      }

      // Performance Max, Video and Display exist ONLY on the cutover path, for the same reason
      // HubSpot does — but with a worse failure mode, so this guard is not optional.
      //
      // The legacy in-process path branches on ONE type. `executeGoogleCampaignCreation`
      // (`campaign-proxy.service.ts`) dispatches `campaignType === 'search' ? createSearchCampaign
      // : createDemandGenCampaign`, and nothing between here and that loop filters the list. It
      // does not reject an unknown type; it BUILDS A DEMAND GEN CAMPAIGN for it, funded, and
      // reports success. (`normalizeBudgetSplit` does not choose the type — it only splits the
      // budget, and for a Performance-Max-only request neither of its branches matches, so the
      // campaign is funded from the raw `displayPct`.) A user who ticked Performance Max while
      // the cutover was dark would get a Demand Gen campaign they never asked for and no error
      // saying so.
      //
      // The cutover road fails differently, which is why the two are not described in one
      // sentence: `CampaignServiceGoogleChannels` guards a path where an unknown channel is a
      // silent SEARCH campaign only against a campaign-service predating LFXV2-3257, and a named
      // refusal against any later one. On THIS path it is a silent Demand Gen against every
      // version. Different wrong campaign, same silence, same bill.
      //
      // `demand-gen` and `search` are deliberately NOT refused here: the legacy path serves both.
      const legacyUnsupported = GOOGLE_CAMPAIGN_CHANNELS_REQUIRING_FLAG.find((c) => body?.campaignTypes?.includes(c));
      if (platforms.includes('google-ads') && legacyUnsupported) {
        logger.warning(req, 'campaign_create', 'google channel requested while the campaign-service cutover is dark', {
          briefId,
          projectSlug,
          channel: legacyUnsupported,
        });
        // Video gets the API-limit reason, not the cutover one. The cutover message tells an
        // operator that enabling something will fix this; for Video nothing will, because
        // `CreateVideoCampaign` refuses unconditionally upstream and `GOOGLE_VIDEO_CREATE_SUPPORTED`
        // is `false`. The cutover road already declines to say "ask an administrator" for Video
        // for exactly this reason; the two roads must not give contradictory answers for the same
        // channel. Reusing the shared constant rather than writing a second string keeps them one
        // edit apart when Google ships the API.
        res.json({
          jobId: '',
          error:
            legacyUnsupported === 'video' && !GOOGLE_VIDEO_CREATE_SUPPORTED
              ? GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON
              : `${GOOGLE_CAMPAIGN_CHANNEL_LABELS[legacyUnsupported]} campaigns require the campaign-service cutover to be enabled. The legacy creation path can only create Search and Demand Gen.`,
        });
        return;
      }

      const result = await this.proxyService.createCampaign(req, req.body);
      logger.success(req, 'campaign_create', startTime, { jobId: result.jobId, via: 'legacy' });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async getJobStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const jobId = req.params['jobId'];

    if (!jobId) {
      next(ServiceValidationError.forField('jobId', 'jobId is required', { operation: 'campaign_job_status', service: 'campaign_controller' }));
      return;
    }

    // First endpoint of the campaign-service cutover. The flag selects the SOURCE; the two
    // sources do NOT speak the same shape, so `CampaignServiceClient` adapts one onto the
    // other (see `adaptJobPollResponse` — the status vocabularies differ, and campaign-service
    // reports per-platform results rather than the vendor-direct path's `CampaignCreateResponse`).
    // The client therefore sees one `CampaignJobStatus` either way, with `result` set on the
    // in-process path and `platformResults` on the campaign-service path.
    //
    // The flag is necessary but NOT sufficient to route. With CREATE off — an ordinary
    // deployment state, whether from a staged rollout override or a pod that has not rolled yet —
    // `createCampaign` above mints `job_<epoch>_<rand>` into the in-process map, and
    // campaign-service's `get-job` declares `Format(FormatUUID)` on `job_id`, so it would answer
    // 400 for every one of them. Flag-only routing would therefore break all polling the moment
    // the JOBS flag went on, which is the failure the flag exists to fix. With CREATE on, both id
    // shapes are in flight at once — which is the case the id check really serves.
    // `isCampaignServiceJobId`
    // adds the second condition, and it needs no separate flag of its own: a `job_` id can only
    // have come from this process and a UUID can only have come from campaign-service, so ids
    // minted either side of the create cutover keep resolving against the store that holds them.
    // Rollback stays an env change (plus the pod rollout that applies it) rather than a deploy.
    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceJobs) && isCampaignServiceJobId(jobId);
    const startTime = logger.startOperation(req, 'campaign_job_status', { jobId, source: viaCampaignService ? 'campaign_service' : 'in_process' });

    try {
      // No try/catch fallback to the in-process map when the proxied call fails. The
      // in-process map does not hold this job unless this same pod created it, so a
      // fallback would answer "not found" for a job that campaign-service knows is
      // running — turning a transient outage into a spurious terminal state the client
      // stops polling on. Letting the error through keeps the failure visible and the
      // flag is the way back.
      // The slug the create was made under. campaign-service stores it on the brief and `GetJob`
      // joins on it with an EXACT comparison, so polling under a different project answers
      // `not_found` for a job that exists — and `not_found` is terminal for the poller.
      const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
      if (viaCampaignService && projectSlug === '') {
        // Refuse rather than guess. The old module constant guessed 'tlf' for everyone, which was
        // survivable only while no UUID job could exist; creation through campaign-service is what
        // makes them real. Guessing here would answer "campaign lost" for another foundation's job.
        // `ServiceValidationError`, matching the `jobId` check above and every other validation
        // failure in this file. A bare `Error` is not a `BaseApiError`, so the error middleware
        // falls through to a generic 500 `{ error: 'Internal server error' }` — the message below
        // never reaches the client, and a missing query param is reported as a server fault.
        next(
          ServiceValidationError.forField('project', 'a campaign-service job poll requires the project it was created under', {
            operation: 'campaign_job_status',
            service: 'campaign_controller',
          })
        );
        return;
      }
      const status = viaCampaignService
        ? await this.campaignServiceClient.getJobStatus(req, jobId, projectSlug)
        : await this.proxyService.getJobStatus(req, jobId);
      // On a FAILED job, carry the reason into the log and not just the verdict. `status` is
      // returned to the browser whole, so `error` and `platformResults` were always on the wire;
      // logging `status.status` alone left the server log saying `"error"` and nothing else, which
      // is what sends an operator to the pod logs for a reason the BFF already had in hand.
      logger.success(req, 'campaign_job_status', startTime, {
        jobId,
        status: status.status,
        source: viaCampaignService ? 'campaign_service' : 'in_process',
        ...(status.status === 'error' ? { job_error: status.error, platform_results: status.platformResults } : {}),
      });
      res.json(status);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Read back the audiences campaign-service already holds for this brief.
   *
   * `project` and `brief_id` are PATH segments upstream and travel here as query params.
   */
  public async listAudiences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';

    if (projectSlug === '' || briefId === '') {
      next(
        ServiceValidationError.forField('project', 'project and brief_id are required', {
          operation: 'list_audiences',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'list_audiences', { projectSlug });

    try {
      const result = await this.campaignServiceClient.listAudiences(req, projectSlug, briefId);
      logger.success(req, 'list_audiences', startTime, { enabled: result.enabled, count: result.audiences?.length ?? 0 });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Generate email copy for a brief.
   *
   * A thin proxy to campaign-service, which owns generation (LFXV2-2775). `project` and
   * `brief_id` travel as query params because both are PATH segments upstream.
   */
  public async generateEmailCopy(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';

    if (projectSlug === '' || briefId === '') {
      next(
        ServiceValidationError.forField('project', 'project and brief_id are required', {
          operation: 'generate_email_copy',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'generate_email_copy', { projectSlug });

    try {
      // Forwarded, NOT validated here. Duplicating the stage's valid set in this layer would give
      // two sources of truth that drift -- the BFF is a thin proxy.
      //
      // An unknown stage is NOT rejected: LFXV2-1940 specifies a fallback, and the Goa enum that
      // would have refused a typo was removed for it, so campaign-service resolves an
      // unrecognised value to Registration Push and answers 200. This comment previously said it
      // "comes back as upstream's 400 naming the valid values", which contradicted the frontend's
      // comment on the same path and is no longer true of the contract.
      const rawStage = (req.body as { stage?: unknown } | undefined)?.stage;
      const stage = typeof rawStage === 'string' && rawStage.trim() !== '' ? rawStage.trim() : undefined;
      // `variant` follows the same forward-without-validating shape as `stage` above.
      const rawVariant = (req.body as { variant?: unknown } | undefined)?.variant;
      const variant = typeof rawVariant === 'string' && rawVariant.trim() !== '' ? rawVariant.trim() : undefined;
      // `segment` likewise. Independent of `variant` -- neither implies nor excludes the other.
      const rawSegment = (req.body as { segment?: unknown } | undefined)?.segment;
      const segment = typeof rawSegment === 'string' && rawSegment.trim() !== '' ? rawSegment.trim() : undefined;
      const result = await this.campaignServiceClient.generateEmailCopy(req, projectSlug, briefId, stage, variant, segment);
      logger.success(req, 'generate_email_copy', startTime, { enabled: result.enabled });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Persist the generated brief so it outlives the browser tab.
   *
   * Today the approved brief lives only in a `CampaignsComponent` signal: a reload loses it and
   * the whole Planning pass has to be redone. This writes it to campaign-service, which is also
   * what later phases need — campaign creation, metrics and status writes are all nested under
   * `/briefs/{brief_id}` and cannot be cut over until a persisted brief id exists.
   *
   * With the flag off this answers `{ enabled: false }` at 200 rather than 404 or 501. It is not
   * an error for the cutover to be dark — an ordinary deployment state, not a fault — and a
   * non-2xx would make the client's error arm fire on that case,
   * training whoever sees it to ignore the one signal that matters.
   *
   * A FAILURE, by contrast, is reported as one. The temptation is to swallow it, because the
   * handoff to the Implementation tab works perfectly well without persistence; this repo has
   * already shipped one graceful degradation that hid a 100%-failure integration behind a clean
   * UI. A user who is not told keeps working on a brief they believe is saved.
   */
  public async persistBrief(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      // Every field is present rather than omitted so the response satisfies
      // CampaignBriefPersistResult on both arms, and the client needs exactly one branch.
      // `enabled: false` is the whole signal; the remaining values are the empty ones the
      // client already ignores when it is false, not placeholders standing in for a real save.
      res.json({ enabled: false, briefId: '', etag: null, created: false, approved: false });
      return;
    }

    // The foundation the user has selected, from the same `?project=<slug>` the page itself is
    // scoped by. NOT defaulted: `/foundation/campaigns` is reachable by an ED of any foundation,
    // and campaign-service files briefs per project, so falling back to a constant would put one
    // foundation's work in another's table. An unresolved context is a bug worth surfacing here
    // rather than a reason to guess.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const brief = req.body as CampaignBriefOutput;
    if (!brief || typeof brief !== 'object') {
      next(ServiceValidationError.forField('brief', 'brief is required', { operation: 'campaign_persist_brief', service: 'campaign_controller' }));
      return;
    }

    // The cast above is a compile-time claim about untrusted JSON, so the shapes the server path
    // actually DEREFERENCES have to be checked at runtime. `deriveEventSlug` calls `.trim()` on
    // `eventDetails.slug`, which throws a TypeError on a number or an object — turning malformed
    // input into a 500 instead of the controlled 400 sitting right below it — and
    // `selectedPlatforms` is forwarded to campaign-service as `platforms`, where a non-array
    // becomes an upstream contract violation rather than a local one.
    //
    // Deliberately narrow: this validates the two fields whose types this request path relies on,
    // not the whole brief. The rest is stored opaquely in `Any` columns that nothing validates on
    // either side, so checking them here would claim a guarantee the system does not make — and
    // `fromBriefResponse` already treats every one of them as untrusted when reading back.
    const eventDetails: unknown = (brief as { eventDetails?: unknown }).eventDetails;
    if (eventDetails !== undefined && eventDetails !== null && typeof eventDetails !== 'object') {
      next(
        ServiceValidationError.forField('eventDetails', 'eventDetails must be an object', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }
    const rawSlug: unknown = (eventDetails as { slug?: unknown } | null | undefined)?.slug;
    if (rawSlug !== undefined && rawSlug !== null && typeof rawSlug !== 'string') {
      next(
        ServiceValidationError.forField('eventDetails.slug', 'eventDetails.slug must be a string', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }
    const rawPlatforms: unknown = (brief as { selectedPlatforms?: unknown }).selectedPlatforms;
    if (rawPlatforms !== undefined && rawPlatforms !== null && !Array.isArray(rawPlatforms)) {
      next(
        ServiceValidationError.forField('selectedPlatforms', 'selectedPlatforms must be an array', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // Checked here rather than left to campaign-service because its 400 names `event_slug`, a
    // field the user never typed. The slug is derived from the event page URL, so an empty one
    // means the URL had no usable last path segment — which is what the message should say.
    const eventSlug = deriveEventSlug(brief);
    if (eventSlug === null) {
      next(
        ServiceValidationError.forField('eventDetails.slug', 'the brief has no event slug; check the event page URL', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // A merge save (#7313) adds the brief's platforms to the event's saved brief instead of replacing it.
    const merge = parseBriefMergeQuery(req.query, brief);
    if (merge === 'invalid') {
      next(
        ServiceValidationError.forField('merge_take', 'merge_take must list platforms the brief plans, merge_replace only taken ones', {
          operation: 'campaign_persist_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'campaign_persist_brief', { eventSlug, projectSlug });

    try {
      // The brief id the CLIENT holds, when this session has established ownership of that row —
      // either by loading the brief or by having created it on an earlier save. Absent on a first
      // save of a brief nobody has seen, which is the ordinary case and must CREATE. It is the
      // caller's proof of ownership — see saveBrief's guard (LFXV2-3200): without it a save can
      // replace a stored brief the user never saw, which a reload or a second tab reaches.
      const knownBriefId = typeof req.query['brief_id'] === 'string' && req.query['brief_id'].trim() !== '' ? req.query['brief_id'] : null;
      // Paired with brief_id: an ETag without the id it belongs to cannot be checked against
      // anything, and the id without the ETag is the ceremonial-header case this fixes.
      const knownEtag = typeof req.query['etag'] === 'string' && req.query['etag'].trim() !== '' ? req.query['etag'] : null;
      // Only meaningful without an etag: it says the absence is DELIBERATE — the user proceeded
      // past a stale-brief warning, or restored a brief whose read carried no validator — rather
      // than "the write returned no validator", where nothing was shown and nothing was chosen.
      const allowEtagFallback = req.query['etag_fallback'] === '1';
      const result = await this.campaignServiceClient.saveBrief(req, brief, eventSlug, projectSlug, knownBriefId, knownEtag, allowEtagFallback, merge);
      logger.success(req, 'campaign_persist_brief', startTime, {
        eventSlug,
        projectSlug,
        briefId: result.briefId,
        created: result.created,
        approved: result.approved,
        merge: merge !== null,
        conflict: result.conflict,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Approve a brief that is already stored, without rewriting it.
   *
   * The missing third verb beside `persistBrief` and `loadBrief`. Until now approval existed only
   * as the tail of a save, so a stored brief sitting in `draft` — the state every failed approval
   * and every replace leaves behind — could be restored and read but never made usable, because
   * campaign creation refuses an unapproved brief and the restore path deliberately does not
   * re-save. The Restore offer led to a disabled Create Campaign button with no action that could
   * enable it.
   *
   * `POST` with an EMPTY body, which is the honest shape: this sends no content at all, it moves a
   * status. The brief is named by the path, the foundation by `?project=`, and the validator by
   * the request's own `If-Match` header — a header rather than a query parameter because that is
   * what it is, and because `approve-brief` upstream requires one.
   *
   * Flag-gated with `persistBrief` and `loadBrief`, on the same flag for the same reason: all
   * three are the one cutover.
   */
  public async approveBrief(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      // Every field present so the response satisfies `CampaignBriefApproveResult` on both arms —
      // the client branches on `enabled` alone. No `conflict`: nothing was refused, the cutover
      // is simply dark.
      res.json({ enabled: false, briefId: '', etag: null, approved: false } satisfies CampaignBriefApproveResult);
      return;
    }

    // Same rule as `persistBrief`: never defaulted. A brief is approved inside one foundation's
    // project, and guessing which would approve a row in a foundation the user did not choose.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation: 'campaign_approve_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const briefId = typeof req.params['briefId'] === 'string' ? req.params['briefId'].trim() : '';
    if (briefId.length === 0) {
      next(
        ServiceValidationError.forField('briefId', 'brief id is required', {
          operation: 'campaign_approve_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'campaign_approve_brief', { briefId, projectSlug });

    try {
      // The validator the caller already holds, from the read that put this brief on their
      // screen. Absent is a classified outcome, not an error: `approveStoredBrief` refuses to
      // approve a brief it cannot verify and returns `conflict: 'unverified-validator'`, which
      // the response below carries to the client like any other conflict.
      const ifMatch = req.get('If-Match');
      const knownEtag = typeof ifMatch === 'string' && ifMatch.trim() !== '' ? ifMatch : null;
      const result = await this.campaignServiceClient.approveStoredBrief(req, projectSlug, briefId, knownEtag);
      logger.success(req, 'campaign_approve_brief', startTime, {
        briefId,
        projectSlug,
        approved: result.approved,
        conflict: result.conflict ?? null,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Read back the brief saved for an event slug — the other half of `persistBrief`.
   *
   * Gated on the SAME flag, not a new one. Read and write have to flip together: a read enabled
   * while the write is dark would find nothing and look broken, and a write enabled while the
   * read is dark is what shipped in the previous phase — briefs going into Postgres that nothing
   * ever brings back. One flag makes "the cutover is on" a single, checkable fact.
   *
   * The slug arrives as a query parameter because there is nothing else to key on: the page has
   * only the event URL the user pasted, and the slug derived from it is what `persistBrief`
   * filed the brief under.
   */
  public async loadBrief(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      // `approved: false` is not a claim about any stored row -- with the flag off nothing was
      // read. It is the safe default the field documents: never assert approval that was not
      // observed.
      res.json({ status: 'off', briefId: null, brief: null, etag: null, approved: false } satisfies CampaignBriefLoadResult);
      return;
    }

    // Rejected rather than passed through: `find-brief` declares MinLength(1) on `event_slug`,
    // so an empty one is a 400 from campaign-service naming a field the user never typed — the
    // same reason `persistBrief` checks its own slug before sending.
    // Trimmed to TEST for emptiness, never to rewrite the key — mirroring `deriveEventSlug`,
    // which does exactly the same and stores the ORIGINAL slug. Querying with a trimmed key
    // while the write stored an untrimmed one makes a padded slug unreadable: find-brief misses
    // and the caller is told `none` for a brief that exists, which the next save then PUTs over.
    const eventSlug = typeof req.query['event_slug'] === 'string' ? req.query['event_slug'] : '';
    if (eventSlug.trim().length === 0) {
      next(
        ServiceValidationError.forField('event_slug', 'event_slug is required', {
          operation: 'campaign_load_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // Refused, not defaulted, for exactly the reason `persistBrief` refuses: `/foundation/campaigns`
    // is reachable by an ED of any foundation, and a constant here would read TLF's brief table on
    // their behalf — offering to restore another foundation's brief, or finding nothing and letting
    // the next save silently replace the one that does exist.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation: 'campaign_load_brief',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // ABSENT means paid; an explicit unrecognised value is REJECTED. A caller predating this
    // parameter cannot say which surface it wants, and defaulting to paid is what keeps those
    // callers restoring exactly as before.
    //
    // The default is a wire convention, not a statement about the stored row: pre-field email
    // briefs exist and share this identity after the backfill
    // (linuxfoundation/lfx-self-serve#2214).
    //
    // An earlier revision also narrowed an explicit typo to paid, reasoning that failing closed
    // toward the pre-existing behavior could not expose a brief that was hidden before. True, and
    // beside the point: `?delivery_type=emial` then returns the PAID brief under a 200, which is a
    // confident answer to a question the caller did not ask. Upstream's `find-brief` restricts this
    // param to `paid-marketing | email`, so honouring a third value was never the contract — and
    // `stage` two lines below already rejects rather than narrows. The two now agree.
    // PRESENT-but-not-a-string is rejected before the absent-value default, matching
    // `getBriefMetrics`' handling of `window`. A repeated `?delivery_type=a&delivery_type=b`
    // arrives as an ARRAY, and a bare `typeof === 'string'` test collapses that to `''` — which is
    // indistinguishable from "omitted" and therefore silently answered with the PAID brief. The
    // same applies to `stage` below.
    for (const key of ['delivery_type', 'stage']) {
      if (req.query[key] !== undefined && typeof req.query[key] !== 'string') {
        next(
          ServiceValidationError.forField(key, `${key} must be a single value`, {
            operation: 'campaign_load_brief',
            service: 'campaign_controller',
            path: req.path,
          })
        );
        return;
      }
    }
    // PRESENCE, not emptiness. `?delivery_type=` is a parameter the caller SENT, and an empty
    // string is not one of the values upstream accepts -- treating it as "omitted" answered a
    // malformed request with the paid brief. Absence is `undefined`; anything present must be a
    // known surface. Same rule as `stage` below, where `''` IS a legal value (the paid brief's
    // stage) and so is checked differently -- the asymmetry is in the contract, not the handling.
    //
    // Derived from `CAMPAIGN_DELIVERY_TYPES` like its sibling checks, not spelled out again: the
    // hand-written pair here kept rejecting `survey` after the constant had grown, so the surface
    // existed everywhere except the one lookup that opens its brief.
    const deliveryTypeRaw = req.query['delivery_type'];
    const deliveryTypeParam = typeof deliveryTypeRaw === 'string' ? deliveryTypeRaw : '';
    if (deliveryTypeRaw !== undefined && !SUPPORTED_DELIVERY_TYPES.has(deliveryTypeParam)) {
      next(
        ServiceValidationError.forField('delivery_type', `delivery_type must be one of: ${[...SUPPORTED_DELIVERY_TYPES].join(', ')}`, {
          operation: 'campaign_load_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // `stage` completes the key. Without it every lookup asked upstream for the empty stage, which
    // is the PAID brief's stage — so an email caller naming a real stage was answered `none` for a
    // brief sitting right there.
    //
    // A non-empty stage outside the list is REJECTED, not narrowed. An earlier revision folded it
    // to `''` and claimed that addressed the paid slot; it did not — `delivery_type` stayed
    // `email`, so the lookup addressed `(email, '')`, a real and different key, and the caller got
    // a confident answer about a brief it never asked for. Unlike `delivery_type` above, where
    // every unknown value collapses toward the one pre-existing surface and can expose nothing
    // that was hidden before, there is no "narrower" stage to fall back to: they are siblings, not
    // a hierarchy. Campaign-service rejects a bad stage at its own edge for the same reason, so
    // answering here keeps the two ends agreeing.
    //
    // The EMPTY string stays valid and means the paid brief's stage — that is an omitted `stage`,
    // not a malformed one.
    const stageParam = typeof req.query['stage'] === 'string' ? req.query['stage'] : '';
    if (stageParam !== '' && !(CAMPAIGN_SEND_STAGES as readonly string[]).includes(stageParam)) {
      next(
        ServiceValidationError.forField('stage', `stage must be one of: ${CAMPAIGN_SEND_STAGES.join(', ')}`, {
          operation: 'campaign_load_brief',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const stage = stageParam;

    // Narrowed by lookup, so the survey surface keeps its own identity rather than collapsing to
    // paid -- which would answer a survey caller with the event's paid brief.
    const deliveryType: CampaignDeliveryType = CAMPAIGN_DELIVERY_TYPES.find((d) => d.id === deliveryTypeParam)?.id ?? 'paid-marketing';
    // Each send surface has its OWN stage vocabulary, and upstream refuses a cross-surface pair.
    const surfaceStages: readonly string[] = sendSurfaceStages(deliveryType);
    // The PAIR, matching campaign-service exactly. Each value is valid alone and the COMBINATION
    // is not: paid has no series, so its stage must be empty, and an email send is always some
    // stage. Upstream refuses both with a 400 (`campaign_briefs_delivery_stage_pair_valid` and the
    // service guard above it), so without this check the BFF forwards a request that cannot
    // succeed and relays an upstream error for something it could have named here.
    const pairIsValid = deliveryType === 'paid-marketing' ? stage === '' : surfaceStages.includes(stage);
    if (!pairIsValid) {
      next(
        ServiceValidationError.forField(
          'stage',
          deliveryType === 'paid-marketing'
            ? 'a paid-marketing brief has no series, so stage must be empty'
            : `a ${deliveryType} brief names one send, so stage must be one of: ${surfaceStages.join(', ')}`,
          { operation: 'campaign_load_brief', service: 'campaign_controller', path: req.path }
        )
      );
      return;
    }

    const startTime = logger.startOperation(req, 'campaign_load_brief', { eventSlug, projectSlug, deliveryType });

    try {
      const result = await this.campaignServiceClient.loadBrief(req, eventSlug, projectSlug, deliveryType, stage);
      // `status` is logged on every arm, `unreadable` included: it is the one outcome that says
      // a stored brief exists and this build cannot open it, and nothing else would record it.
      logger.success(req, 'campaign_load_brief', startTime, { eventSlug, projectSlug, status: result.status, briefId: result.briefId });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Read campaign-service's own metrics and action items for one brief.
   *
   * Distinct from `getMonitorData` and its three per-platform siblings below, which query the ad
   * platforms directly and derive action items from FOUR rule engines in this BFF. Those engines
   * disagree with each other and with campaign-service on the low-CTR threshold, the impression
   * floor beneath which CTR is judged at all, and whether a paused campaign raises anything. This
   * route exposes the single-source version; nothing is cut over to it yet.
   *
   * The two are NOT interchangeable. The monitor routes are account- or project-scoped — every
   * campaign in the ad account, or every campaign recorded for the project — while this is BRIEF-scoped. A consumer swapping one for the other narrows
   * what an operator sees, which is why `brief` is required rather than defaulted. Because the
   * Google Ads, Meta, Reddit and X accounts are shared by
   * every foundation, those account monitors are root-only — see `requireSharedAccountMonitorAccess`
   * (lfx-self-serve-ops#54) — except the campaign-service arms of the Google Ads and LinkedIn monitors,
   * which read only the project's own campaigns and are left to campaign-service's project check (#4837).
   *
   * `window` is optional and is NOT defaulted here, so campaign-service can resolve the default
   * PER ROW, PER PLATFORM: `defaultMetricsWindowFor` (`internal/service/brief.go`) runs inside
   * the fan-out and yields `last_7_days` for X Ads — whose stats endpoint caps a query at 7 days
   * — and `last_30_days` for everything else. An explicit window overrides that for EVERY row.
   *
   * So sending `last_30_days` on the caller's behalf would not fail the request; it would
   * DISCARD the per-platform fallback and turn a servable X row into an `unsupported` one, while
   * the other rows carried on unchanged. Losing a row quietly is the cost, not an error.
   *
   * An unrecognised value is refused rather than dropped: dropping it would silently serve a
   * different window than the caller asked for, and a caller cannot detect that from the
   * response, whose `window` field would report the default as though it had been requested.
   */
  public async getBriefMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    // `brief_id`, matching `listBriefCampaigns`, `createCampaign` and `persistBrief` — and matching
    // what `campaign.service.ts` already sends for `/api/campaigns/list`. A lone `brief` here would
    // give the first UI integration a spurious 400 for copying the established param pair.
    const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';
    if (briefId.length === 0) {
      next(
        ServiceValidationError.forField('brief_id', 'a brief is required to read its campaign metrics', {
          operation: 'campaign_brief_metrics',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // Refused, not defaulted, for the reason `loadBrief` refuses: `/foundation/campaigns` is
    // reachable by an ED of any foundation, and a constant here would read another foundation's
    // brief on their behalf.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation: 'campaign_brief_metrics',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const window = this.readMetricsWindow(req, 'campaign_brief_metrics', next);
    if (window === null) {
      return;
    }

    const startTime = logger.startOperation(req, 'campaign_brief_metrics', { briefId, projectSlug, window });

    try {
      const result = await this.campaignServiceClient.getBriefMetrics(req, projectSlug, briefId, window);
      // `okCount` beside `rowCount` deliberately: they are the pair that says whether an empty
      // `action_items` is an all-clear or a blind spot, and a log carrying only the row count
      // would answer the easier question.
      logger.success(req, 'campaign_brief_metrics', startTime, {
        briefId,
        projectSlug,
        rowCount: result.rows.length,
        okCount: result.ok_count,
        actionItemCount: result.action_items.length,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/brief/creative-assets?project=&brief_id=&role=` — the raw image bytes, typed
   * `image/png` or `image/jpeg`, the raw video bytes typed `video/mp4` (#5764 row 18, #6108 row 8), or a PDF typed `application/pdf`
   * (campaign-service#665), stored against the brief by campaign-service's
   * `upload-creative-asset`. Answers `{ id, mimeType, byteSize, checksum, created }` with 201 when
   * the asset was stored and 200 when an identical one already was (the id is usable either way).
   *
   * Refused before anything is sent upstream: EVERY capability off (`canUseRedditCreativeAssets`,
   * `canUseGoogleCreativeAssets`, `canUseMetaCreativeAssets`, `canUseLinkedInCreativeAssets`,
   * `canUseMicrosoftCreativeAssets`, `canCreateTwitter` (the tweet image) and `canUseHubSpotCreativeAssets` (an email's
   * header or a newsletter's content images) — nothing could use the asset; any one alone admits the upload), a missing `project` or `brief_id`,
   * a `role` other than `logo` or `image` (optional, #6839; 400), a type outside
   * `CREATIVE_ASSET_UPLOAD_MIME_TYPES`, an MP4 while `canSetLinkedInVideoAds()`, `canSetRedditVideo()` and `canSetMetaVideo()` are
   * all off (only a LinkedIn video ad, a Reddit video post or a Meta video ad uses one), a PDF while `canSetLinkedInDocument()` is off (only a LinkedIn document ad uses one, campaign-service#665), or
   * bytes that are not the type they claim (415), an empty body (400). Over the type's own limit
   * (`creativeAssetUploadMaxBytes`: 10 MiB for an image, 30 MiB for a video or a PDF) is a 413 from the route's raw parsers
   * before this runs; the length is re-checked here so a direct caller of this method gets the same answer.
   * Upstream 4xx/5xx pass through with campaign-service's own message. Only ids, type and size are
   * logged, never the bytes.
   */
  public async uploadCreativeAsset(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_upload_creative_asset';
    const fail = (field: string, message: string): void => {
      next(ServiceValidationError.forField(field, message, { operation, service: 'campaign_controller' }));
    };

    // ANY capability admits an upload: the stored library is one library, and a deployment that
    // can use an image on any platform is reason enough to let it in. Refusing unless Reddit's
    // flag were on would mean a Google-only deployment could read and delete the library it is not
    // allowed to add to. On GOOGLE_ASSETS the upload is what the Google image slots name as
    // `{ imageAssetId }` in a create. The email channel counts too: an email stage names a stored
    // header or content image, and it needs no flag beyond the create cutover.
    if (
      !canUseRedditCreativeAssets() &&
      !canUseGoogleCreativeAssets() &&
      !canUseMetaCreativeAssets() &&
      !canUseLinkedInCreativeAssets() &&
      !canUseMicrosoftCreativeAssets() &&
      !canCreateTwitter() &&
      !canUseHubSpotCreativeAssets()
    ) {
      fail('file', 'image uploads are not enabled on this deployment; paste an image URL instead');
      return;
    }

    const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';
    if (briefId.length === 0) {
      fail('brief_id', 'save the brief before uploading an image for it');
      return;
    }
    // Refused, not defaulted, for the reason `getBriefMetrics` refuses: a constant here would
    // write into another foundation's brief.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      fail('project', 'no foundation is selected; reload the campaigns page from the sidebar');
      return;
    }
    // Optional (#6839): absent sends none, and anything but `logo` or `image` is refused rather than dropped, so a
    // caller is never told its upload is stored as a logo when it is not.
    const role: unknown = req.query['role'];
    if (role !== undefined && !isCreativeAssetRole(role)) {
      fail('role', 'role must be logo or image');
      return;
    }

    // `express.raw` skips a body whose type is not on its list, so a wrong type arrives here with
    // no Buffer — told apart from an empty file by the declared type, not by the body.
    const declaredType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const image: unknown = req.body;
    // A video is stored only where something can use it: a LinkedIn video ad (#5764 row 18), a Reddit video post
    // (#6108 row 8) or a Meta video ad (#6332). The route does not even read its body otherwise.
    const video = declaredType === CREATIVE_ASSET_VIDEO_MIME_TYPE;
    if (video && !canSetLinkedInVideoAds() && !canSetRedditVideo() && !canSetMetaVideo()) {
      next(this.unsupportedCreativeAsset(req, operation, declaredType));
      return;
    }
    // Likewise a PDF: only a LinkedIn document ad uses one (campaign-service#665). Its 415 says the feature is off, not
    // that the PDF is broken: the page offered the upload, so the flag changed after it loaded.
    const document = declaredType === CREATIVE_ASSET_DOCUMENT_MIME_TYPE;
    if (document && !canSetLinkedInDocument()) {
      next(this.unsupportedCreativeAsset(req, operation, declaredType, CREATIVE_ASSET_DOCUMENT_DISABLED_MESSAGE));
      return;
    }
    // Narrowed where it enters: only a raw parser's Buffer is a body, never a parsed array or string.
    if (!isCreativeAssetUploadMimeType(declaredType) || Array.isArray(image) || !Buffer.isBuffer(image)) {
      next(this.unsupportedCreativeAsset(req, operation, declaredType));
      return;
    }
    if (image.byteLength === 0) {
      let kind = 'image';
      if (video) kind = 'video';
      else if (document) kind = 'PDF';
      fail('file', `the ${kind} is empty`);
      return;
    }
    if (image.byteLength > creativeAssetUploadMaxBytes(declaredType)) {
      next(
        new MicroserviceError(creativeAssetTooLargeMessage(declaredType), 413, 'PAYLOAD_TOO_LARGE', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // The declared type is the browser's claim; campaign-service re-sniffs and would refuse a
    // mismatch with a 400. Checking the magic bytes here gives that the wrong-type answer without
    // a base64 round trip.
    if (sniffCreativeAssetUploadMimeType(image) !== declaredType) {
      next(this.unsupportedCreativeAsset(req, operation, declaredType));
      return;
    }

    const startTime = logger.startOperation(req, operation, { briefId, projectSlug, contentType: declaredType, byteSize: image.byteLength, role });
    try {
      const asset = await this.campaignServiceClient.uploadCreativeAsset(req, projectSlug, briefId, declaredType, image, role);
      logger.success(req, operation, startTime, { briefId, assetId: asset.id, created: asset.created });
      res.status(asset.created ? 201 : 200).json(asset);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `POST /api/campaigns/email/hero-image?project=` — the raw bytes of an image the operator picked as a survey or report
   * email's hero, typed `image/png`, `image/jpeg` or `image/gif`. campaign-service uploads it to the project's HubSpot file
   * manager and the answer is `{ url, contentType, byteSize, width, height }` with 201; `url` is what the staged draft
   * then carries as `hubspotConfig.heroImageUrl`, rendered at the top of the email under the logo.
   *
   * Project-scoped, not brief-scoped: nothing is stored on a brief, and a hero is chosen before or after copy is written,
   * so no brief id exists to ask for. Behind the same `requireCampaignManager` guard as every campaign route and, like
   * `/email-copy` beside it, not behind an ad-platform capability flag: those flags describe ad assets.
   *
   * Refused before anything is sent upstream: a missing `project` (400), a type outside
   * `CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES` or bytes that are not the type they claim (415), an empty body (400), and a
   * body over `CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES` (413, from the route's raw parser before this runs; the length is
   * re-checked here so a direct caller of this method gets the same answer). Upstream 4xx/5xx pass through with
   * campaign-service's own message. Only the type and size are logged, never the bytes.
   */
  public async uploadEmailHeroImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_upload_email_hero_image';
    const fail = (field: string, message: string): void => {
      next(ServiceValidationError.forField(field, message, { operation, service: 'campaign_controller' }));
    };

    // Refused, not defaulted, for the reason `uploadCreativeAsset` refuses: a constant here would put
    // one foundation's image in another foundation's HubSpot portal.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      fail('project', 'no foundation is selected; reload the campaigns page from the sidebar');
      return;
    }

    // `express.raw` skips a body whose type is not on its list, so a wrong type arrives here with no
    // Buffer — told apart from an empty file by the declared type, not by the body.
    const declaredType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const image: unknown = req.body;
    // Narrowed where it enters: only a raw parser's Buffer is a body, never a parsed array or string.
    if (!isCampaignEmailHeroImageMimeType(declaredType) || Array.isArray(image) || !Buffer.isBuffer(image)) {
      next(this.unsupportedEmailHeroImage(req, operation));
      return;
    }
    if (image.byteLength === 0) {
      fail('file', CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE);
      return;
    }
    if (image.byteLength > CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES) {
      next(
        new MicroserviceError(CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE, 413, 'PAYLOAD_TOO_LARGE', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // The declared type is the browser's claim; campaign-service re-sniffs and would refuse a mismatch with a 400.
    // Checking the magic bytes here gives that the wrong-type answer without a base64 round trip.
    if (sniffCampaignEmailHeroImageMimeType(image) !== declaredType) {
      next(this.unsupportedEmailHeroImage(req, operation));
      return;
    }

    const startTime = logger.startOperation(req, operation, { projectSlug, contentType: declaredType, byteSize: image.byteLength });
    try {
      const hero = await this.campaignServiceClient.uploadEmailHeroImage(req, projectSlug, declaredType, image);
      logger.success(req, operation, startTime, { projectSlug, contentType: hero.contentType, byteSize: hero.byteSize });
      res.status(201).json(hero);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/brief/creative-assets?project=&brief_id=` — the brief's stored image
   * library with the quota the next upload is judged against.
   *
   * Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`, like `getCampaignMetrics`: the route is addressed
   * by a campaign-service BRIEF, and with the flag off no such brief exists here, so it answers 404
   * rather than reaching upstream. It is deliberately NOT behind either creative-asset capability
   * flag — reading and pruning a library a deployment already holds must not depend on whether a
   * platform may currently consume it, or images uploaded under one flag would become unreachable
   * the moment it was turned off.
   *
   * Query parameters are `project` and `brief_id`, matching the upload sibling above rather than
   * the camelCase the Optimize metrics reads use.
   */
  public async listCreativeAssets(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_list_creative_assets';
    const scope = this.creativeAssetScope(req, operation, next);
    if (!scope) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { briefId: scope.briefId, projectSlug: scope.projectSlug });
    try {
      const library = await this.campaignServiceClient.listCreativeAssets(req, scope.projectSlug, scope.briefId);
      logger.success(req, operation, startTime, { briefId: scope.briefId, count: library.count, bytesUsed: library.bytesUsed });
      res.json(library);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/brief/creative-assets/plan?project=&brief_id=&platforms=` — which stored
   * images fit which platform slots, and what is still missing.
   *
   * Registered BEFORE the `:assetId` route, and gated the same way as the list above.
   *
   * `platforms` is repeatable (`?platforms=google-ads&platforms=reddit`), which Express surfaces as
   * a string for one value and an array for several; both are normalized to an array here. Absent
   * or empty means every platform the service publishes slot rules for, which is what an operator
   * asking "is my library ready" wants. An unknown platform is IGNORED upstream rather than
   * refused, so it is passed through rather than validated against a list this tier would have to
   * keep in step with the service.
   */
  public async getCreativeAssetPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_creative_asset_plan';
    const scope = this.creativeAssetScope(req, operation, next);
    if (!scope) {
      return;
    }

    const raw = req.query['platforms'];
    const platforms = (Array.isArray(raw) ? raw : [raw]).filter((value): value is string => typeof value === 'string').map((value) => value.trim());
    const requested = [...new Set(platforms.filter((value) => value.length > 0))];

    const startTime = logger.startOperation(req, operation, { briefId: scope.briefId, projectSlug: scope.projectSlug, platforms: requested });
    try {
      const plan = await this.campaignServiceClient.getCreativeAssetPlan(req, scope.projectSlug, scope.briefId, requested);
      logger.success(req, operation, startTime, { briefId: scope.briefId, assignments: plan.assignments.length, gaps: plan.gaps.length });
      res.json(plan);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/campaigns/brief/creative-assets/:assetId?project=&brief_id=` — one stored image's
   * metadata. Gated like the list above.
   *
   * `assetId` is validated as a UUID here as well as being registered after the literal `plan`
   * route: the ordering is what keeps `/plan` off this handler, and the shape check is what makes
   * that safe to rely on, so a later reordering fails loudly rather than reading `plan` as an id.
   */
  public async getCreativeAsset(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_get_creative_asset';
    const scope = this.creativeAssetScope(req, operation, next);
    if (!scope) {
      return;
    }
    const assetId = this.creativeAssetId(req, operation, next);
    if (!assetId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { briefId: scope.briefId, projectSlug: scope.projectSlug, assetId });
    try {
      const asset = await this.campaignServiceClient.getCreativeAsset(req, scope.projectSlug, scope.briefId, assetId);
      logger.success(req, operation, startTime, { briefId: scope.briefId, assetId: asset.id });
      res.json(asset);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `DELETE /api/campaigns/brief/creative-assets/:assetId?project=&brief_id=` — permanently remove
   * a stored image and free its bytes against the brief's quota. Answers 204.
   *
   * Gated like the list above, and for the same reason: pruning a full library must stay possible
   * on a deployment where no platform may currently consume it.
   *
   * Upstream refuses with 409 `reason=creative_asset_in_use` while a live campaign on the brief
   * could still need the image, and that refusal carries its own remedy text; it passes through
   * untouched rather than being restated here.
   */
  public async deleteCreativeAsset(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_delete_creative_asset';
    const scope = this.creativeAssetScope(req, operation, next);
    if (!scope) {
      return;
    }
    const assetId = this.creativeAssetId(req, operation, next);
    if (!assetId) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { briefId: scope.briefId, projectSlug: scope.projectSlug, assetId });
    try {
      await this.campaignServiceClient.deleteCreativeAsset(req, scope.projectSlug, scope.briefId, assetId);
      logger.success(req, operation, startTime, { briefId: scope.briefId, assetId });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * Read campaign-service's live metrics for ONE campaign: impressions, clicks, cost and CTR, read
   * from its platform on every request. The Optimize tab shows each row's counters from the
   * brief-wide read (`getBriefMetrics`) it already makes on open, and calls this only when the
   * operator refreshes one row, or clicks a row the brief-wide read could not measure, to get this
   * read's precise reason. Each call reaches an ad platform whose rate budget is shared across
   * foundations.
   *
   * Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`, like the adoptable-brief list: the route is
   * addressed by a campaign-service brief, and with the flag off none exists here, so it answers
   * 404 rather than reaching upstream.
   *
   * The query takes `project` and `briefId` (camelCase, like the sibling per-campaign Optimize reads)
   * and an optional `window` refused rather than defaulted or dropped, as `getBriefMetrics` does.
   * Both ids are checked as UUIDs, which upstream declares them.
   * Upstream's refusals are relayed as they come: 400 for a platform with no metrics read, 409 for
   * a campaign that cannot be measured yet or belongs to another account, 404 for a missing
   * connection, 5xx for a connection or platform failure.
   */
  public async getCampaignMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_metrics_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's metrics", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // Refused, not defaulted, for the reason `getBriefMetrics` gives.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const window = this.readMetricsWindow(req, operation, next);
    if (window === null) {
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug, window });

    try {
      const result = await this.campaignServiceClient.getCampaignMetrics(req, projectSlug, briefId, campaignId, window);
      // The window upstream SERVED, which can be narrower than the one asked for (X Ads), and the
      // counters themselves are not logged: they are the response, not a diagnostic.
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, window: result.window });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Abandon ONE campaign whose create was left unresolved (#7148), so its slot can be created again.
   * Query `?project=`, body `{ briefId, etag }`. Gated like `getCampaignAdStrength`: behind
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS` (404 while off), the campaign and `briefId` checked as
   * UUIDs, `project` and `etag` required. campaign-service decides who may abandon
   * (global_marketing_ops) and which rows qualify; its refusals are relayed as they come, except a
   * 404 with no campaign-service body, which is the route not being there: "not served here".
   */
  public async abandonCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_abandon';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_controller', path: req.path, code: CAMPAIGN_ABANDON_NOT_SERVED_CODE })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const body: Record<string, unknown> = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const briefId = typeof body['briefId'] === 'string' ? body['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', 'the brief UUID is required to abandon a campaign', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // On the query, as on every sibling campaign write, so requireCampaignManager scopes the caller to it.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const etag = typeof body['etag'] === 'string' ? body['etag'].trim() : '';
    if (etag.length === 0) {
      next(
        ServiceValidationError.forField('etag', "the campaign's etag is required to abandon it", { operation, service: 'campaign_controller', path: req.path })
      );
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug });
    try {
      await this.campaignServiceClient.abandonCampaign(req, { projectSlug, briefId, campaignId, etag });
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug });
      res.status(204).end();
    } catch (error) {
      // campaign-service's own 502/504 after an X-Sync wait: the abandon is saved, only the index is behind.
      if (error instanceof MicroserviceError && campaignAbandonSaved(error.statusCode, error.errorBody)) {
        logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, index_confirmed: false });
        res.status(204).end();
        return;
      }
      next(notServedOr(error, operation, req, CAMPAIGN_ABANDON_NOT_SERVED_CODE));
    }
  }

  /**
   * Read Google's Ad Strength for ONE Google Ads campaign on a brief (#7137): the Implement tab's
   * "Already created" panel asks for it per row, on demand, because every read reaches Google.
   *
   * Gated and validated exactly as `getCampaignMetrics`: behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`
   * (404 while off), the campaign and `briefId` checked as UUIDs, `project` required. Upstream's
   * refusals are relayed as they come.
   */
  public async getCampaignAdStrength(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_ad_strength_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_controller', path: req.path, code: CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's ad strength", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug });
    try {
      const result = await this.campaignServiceClient.getCampaignAdStrength(req, projectSlug, briefId, campaignId);
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, ads: result.ads.length, asset_groups: result.asset_groups.length });
      res.json(result);
    } catch (error) {
      next(notServedOr(error, operation, req, CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE));
    }
  }

  /**
   * Read ONE LinkedIn campaign's performance per creative on a brief (#7535, lfx-v2-campaign-service#917):
   * the Optimize tab's creative table asks for it per row, on demand, because every read reaches LinkedIn.
   *
   * Gated and validated exactly as `getCampaignAdStrength`: behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`
   * (404 while off), the campaign and `briefId` checked as UUIDs, `project` required. `?days=` is
   * optional and, when given, must be a whole number from 7 to 90, campaign-service's own bounds; it picks
   * 30 when it is absent. Upstream's refusals are relayed as they come, except a campaign-service that
   * predates the route: its router's plain 404 becomes this route's not-served 404, which the tab reads
   * as "not available yet" rather than an error.
   */
  public async getCampaignCreativePerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_creative_performance_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, {
          operation,
          service: 'campaign_controller',
          path: req.path,
          code: CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE,
        })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's performance per creative", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // Absent selects campaign-service's default; anything PRESENT must be one whole number within the
    // account monitor's bounds, which campaign-service uses for this read too. A repeated or bracketed `days` (qs makes it an array or object) is
    // refused, never read as absent, and a bad value is this route's own 400 with its own sentence
    // rather than an upstream 400 the tab reads as "LinkedIn campaigns only".
    const daysParam: unknown = req.query['days'];
    const rawDays = typeof daysParam === 'string' ? daysParam.trim() : '';
    if (daysParam !== undefined && (!/^\d{1,2}$/.test(rawDays) || Number(rawDays) < 7 || Number(rawDays) > 90)) {
      next(ServiceValidationError.forField('days', 'days must be a whole number from 7 to 90', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    const days = rawDays === '' ? undefined : Number(rawDays);

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug, days });
    try {
      const result = await this.campaignServiceClient.getCampaignCreativePerformance(req, projectSlug, briefId, campaignId, days);
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, creatives: Array.isArray(result.creatives) ? result.creatives.length : 0 });
      res.json(result);
    } catch (error) {
      next(notServedOr(error, operation, req, CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE));
    }
  }

  /**
   * Read ONE LinkedIn campaign's conversions per conversion rule on a brief (#7556, lfx-v2-campaign-service#938):
   * the Optimize tab's conversions-by-rule table asks for it per row, on demand, because every read reaches LinkedIn.
   *
   * Gated and validated exactly as `getCampaignAdStrength`: behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`
   * (404 while off), the campaign and `briefId` checked as UUIDs, `project` required. `?days=` is
   * optional and, when given, must be a whole number from 7 to 90, campaign-service's own bounds; it picks
   * 30 when it is absent. Upstream's refusals are relayed as they come, except a campaign-service that
   * predates the route: its router's plain 404 becomes this route's not-served 404, which the tab reads
   * as "not available yet" rather than an error.
   */
  public async getCampaignConversionPerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_conversion_performance_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, {
          operation,
          service: 'campaign_controller',
          path: req.path,
          code: CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE,
        })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's conversions per conversion rule", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // Absent selects campaign-service's default; anything PRESENT must be one whole number from 7 to 90,
    // campaign-service's own bounds. A repeated or bracketed `days` (qs makes it an array or object) is
    // refused, never read as absent, and a bad value is this route's own 400 with its own sentence
    // rather than an upstream 400 the tab reads as "LinkedIn campaigns only".
    const daysParam: unknown = req.query['days'];
    const rawDays = typeof daysParam === 'string' ? daysParam.trim() : '';
    if (daysParam !== undefined && (!/^\d+$/.test(rawDays) || Number(rawDays) < ACCOUNT_MONITOR_MIN_DAYS || Number(rawDays) > ACCOUNT_MONITOR_MAX_DAYS)) {
      next(
        ServiceValidationError.forField('days', `days must be a whole number from ${ACCOUNT_MONITOR_MIN_DAYS} to ${ACCOUNT_MONITOR_MAX_DAYS}`, {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const days = rawDays === '' ? undefined : Number(rawDays);

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug, days });
    try {
      const result = await this.campaignServiceClient.getCampaignConversionPerformance(req, projectSlug, briefId, campaignId, days);
      // `conversion_rules` is required upstream; an empty body or one without the list is an unreadable
      // answer, never "no conversions", which only a real empty list may say.
      if (!Array.isArray(result?.conversion_rules)) {
        throw new MicroserviceError('campaign-service returned an unreadable conversions-by-rule read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, rules: result.conversion_rules.length });
      res.json(result);
    } catch (error) {
      next(notServedOr(error, operation, req, CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE));
    }
  }

  /**
   * Read ONE Google Ads campaign's conversions per conversion action on a brief (#7570, lfx-v2-campaign-service#952):
   * the Optimize tab's conversions-by-action table asks for it per row, on demand, because every read reaches Google.
   *
   * Gated and validated exactly as `getCampaignSearchTerms`: behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`
   * (404 while off), the campaign and `briefId` checked as UUIDs, `project` required, and an optional
   * `?days=` a whole number from 7 to 90. A campaign-service that predates the route answers its router's
   * plain 404, which becomes this route's not-served 404: the tab reads it as "not available yet".
   */
  public async getCampaignConversionsByAction(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_conversions_by_action_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, {
          operation,
          service: 'campaign_controller',
          path: req.path,
          code: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE,
        })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's conversions by action", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // As on the search terms read: absent selects campaign-service's default, and anything PRESENT must be one
    // whole number from 7 to 90; a repeated or bracketed `days` is refused, never read as absent.
    const daysParam: unknown = req.query['days'];
    const rawDays = typeof daysParam === 'string' ? daysParam.trim() : '';
    if (daysParam !== undefined && (!/^\d{1,2}$/.test(rawDays) || Number(rawDays) < 7 || Number(rawDays) > 90)) {
      next(ServiceValidationError.forField('days', 'days must be a whole number from 7 to 90', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    const days = rawDays === '' ? undefined : Number(rawDays);

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug, days });
    try {
      const result = await this.campaignServiceClient.getCampaignConversionsByAction(req, projectSlug, briefId, campaignId, days);
      // `actions` is required upstream; an empty body or one without the list is an unreadable answer, never
      // "no conversions", which only a real empty list may say.
      if (!Array.isArray(result?.actions)) {
        throw new MicroserviceError('campaign-service returned an unreadable conversions-by-action read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, actions: result.actions.length });
      res.json(result);
    } catch (error) {
      next(notServedOr(error, operation, req, CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE));
    }
  }

  /**
   * Read ONE Google Ads campaign's search terms on a brief (#7555, lfx-v2-campaign-service#935): the Optimize
   * tab's search terms table asks for it per row, on demand, because every read reaches Google.
   *
   * Gated and validated exactly as `getCampaignCreativePerformance`: behind `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`
   * (404 while off), the campaign and `briefId` checked as UUIDs, `project` required, and an optional
   * `?days=` a whole number from 7 to 90. A campaign-service that predates the route answers its router's
   * plain 404, which becomes this route's not-served 404: the tab reads it as "not available yet".
   */
  public async getCampaignSearchTerms(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_search_terms_read';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(
        new ResourceNotFoundError('Route', undefined, {
          operation,
          service: 'campaign_controller',
          path: req.path,
          code: CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE,
        })
      );
      return;
    }

    const campaignId = req.params['campaignId'];
    if (typeof campaignId !== 'string' || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }

    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's search terms", {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    // As on the creative read: absent selects campaign-service's default, and anything PRESENT must be one
    // whole number from 7 to 90; a repeated or bracketed `days` is refused, never read as absent.
    const daysParam: unknown = req.query['days'];
    const rawDays = typeof daysParam === 'string' ? daysParam.trim() : '';
    if (daysParam !== undefined && (!/^\d{1,2}$/.test(rawDays) || Number(rawDays) < 7 || Number(rawDays) > 90)) {
      next(ServiceValidationError.forField('days', 'days must be a whole number from 7 to 90', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    const days = rawDays === '' ? undefined : Number(rawDays);

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, projectSlug, days });
    try {
      const result = await this.campaignServiceClient.getCampaignSearchTerms(req, projectSlug, briefId, campaignId, days);
      logger.success(req, operation, startTime, { campaignId, briefId, projectSlug, terms: Array.isArray(result.terms) ? result.terms.length : 0 });
      res.json(result);
    } catch (error) {
      next(notServedOr(error, operation, req, CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE));
    }
  }

  /**
   * Google Ads account monitor. The project is required, so a request naming none is a 400 for every
   * caller.
   *
   * With `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` on, it is read from campaign-service through the
   * project's OWN Google Ads connection (#4526): the account is the one that connection is bound to,
   * resolved here because the Google panel has no account picker. campaign-service returns only the
   * campaigns recorded for the project and authorizes both reads with the project's `campaign_manager`
   * relation, so this arm is open to whoever the route's guard admits, as LinkedIn's campaign-service
   * arm is (#4837). A caller campaign-service refuses — a ROOT writer or ROOT `global_marketing_ops`
   * holder without the project role, which `requireGoogleMonitorAccess` admits for the legacy arm —
   * gets a non-retryable 403 naming that role (`toMonitorConnectionError`,
   * `toAccountMonitorClientError`), never a 503.
   *
   * Off, it is the legacy account-wide read through the BFF's own `GADS_*` credentials, which fails
   * wherever those were deactivated. That read covers the shared customer, every foundation's campaigns
   * at once, so it stays root-only (`requireSharedAccountMonitorAccess`, lfx-self-serve-ops#54).
   */
  public async getMonitorData(req: Request, res: Response, next: NextFunction): Promise<void> {
    const days = Number(req.query['days']) || 14;
    const projectSlug = this.requireMonitorProject(req, next, 'campaign_monitor');
    if (projectSlug === null) {
      return;
    }
    if (isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      await this.serveGoogleConnectionMonitor(req, res, next, projectSlug);
      return;
    }
    // A picked account (#7076) comes from a pod with the cutover ON; the legacy read below ignores it, so it is refused.
    if (this.refuseCutoverMismatch(req, next, 'campaign_monitor')) {
      return;
    }
    if (!(await this.requireSharedAccountMonitorAccess(req, next, 'campaign_monitor', 'Google Ads'))) {
      return;
    }
    const startTime = logger.startOperation(req, 'campaign_monitor', { days, projectSlug });

    try {
      const data = await this.metricsService.getMonitorData(req, days);
      logger.success(req, 'campaign_monitor', startTime, {});
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Keyword performance for the campaigns table.
   *
   * Behind `CampaignServiceInsights` this reads from campaign-service, scoped to the
   * project's OWN campaigns; with the flag off it keeps the legacy account-wide Google Ads
   * query, restricted to ROOT callers because it cannot isolate one foundation's data.
   *
   * The project is REQUIRED on the campaign-service arm and not defaulted: campaign-service
   * scopes by project, and `/foundation/campaigns` is reachable by an ED of any foundation,
   * so a fallback constant would report one foundation's keywords to another. The legacy arm
   * ignores the project entirely and therefore requires the shared-account ROOT gate.
   */
  public async getKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const days = Number(req.query['days']) || 14;
    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceInsights);
    const startTime = logger.startOperation(req, 'campaign_keywords', { days, viaCampaignService });

    try {
      if (viaCampaignService) {
        const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
        if (projectSlug === '') {
          next(
            ServiceValidationError.forField('project', 'A project is required to read keywords', {
              operation: 'campaign_keywords',
              service: 'campaign_controller',
              path: req.path,
            })
          );
          return;
        }

        // The window is what campaign-service actually applies; effectiveDays is what the
        // response reports. They must come from the same call — deriving the label separately
        // is how a 30-day figure ends up labelled as 20 days.
        const { window, effectiveDays } = windowForDays(days);
        const payload = await this.campaignServiceClient.getGoogleAdsKeywords(req, projectSlug, window);
        const data = toKeywordMetricsResponse(payload, effectiveDays, new Date().toISOString());

        // `truncated` reaches the client through the response as well as this log line — the
        // totals are a subtotal over the capped slice, and both keyword consumers qualify what
        // they claim when it is set. It is logged too because the log is where a capped result
        // is visible to whoever is investigating a number, not just to whoever is looking at it.
        logger.success(req, 'campaign_keywords', startTime, {
          viaCampaignService: true,
          keywords: data.totalKeywords,
          // Upstream's own count alongside the converted one. They should agree; logging both
          // means a conversion that silently drops rows shows up as a disagreement here rather
          // than as a quietly shorter table.
          rowCount: payload.row_count,
          truncated: payload.truncated,
        });
        res.json(data);
        return;
      }

      if (!(await this.requireSharedAccountMonitorAccess(req, next, 'campaign_keywords', 'Google Ads'))) {
        return;
      }
      const data = await this.metricsService.getKeywords(req, days);
      logger.success(req, 'campaign_keywords', startTime, { viaCampaignService: false });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * List the campaigns a brief created, so a later session can address them.
   *
   * This is the read that makes every per-campaign operation reachable after the creating tab is
   * closed. The create job returns campaign ids in its per-platform results, but only to the
   * session that ran it — reload the page and those ids are gone, which is why pause/resume and
   * per-campaign metrics have no way to name a campaign today.
   *
   * Both scopes are REQUIRED and neither is defaulted: `project` is the authorization boundary
   * the platform applies FGA against, and `brief_id` is what narrows to this brief. Guessing
   * either would widen the read past what the caller asked for.
   *
   * The one exception is `capabilities_only=true` (#7301): it lists no brief and answers the create
   * capabilities alone, for a page whose brief could not be saved and so has no id (`campaignListBriefScope`).
   */
  public async listBriefCampaigns(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const requestedBriefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';
    const capabilitiesOnly = typeof req.query['capabilities_only'] === 'string' ? req.query['capabilities_only'] : '';
    const briefId = campaignListBriefScope(requestedBriefId, capabilitiesOnly);

    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'project is required', {
          operation: 'list_brief_campaigns',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    if (briefId === null) {
      next(
        ServiceValidationError.forField('brief_id', 'brief_id is required', {
          operation: 'list_brief_campaigns',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'list_brief_campaigns', { projectSlug, briefId });

    try {
      const listed = await this.campaignServiceClient.listBriefCampaigns(req, projectSlug, briefId);
      // The PER-CALLER capabilities, decided here where the caller is known rather than in the
      // service. Each runs its deployment test first, so a deployment that cannot serve it asks no
      // persona question at all.
      // Both answer on `global_marketing_ops` on THIS project, the relation campaign-service checks:
      // audience segments at create (the create route's own test) and the conversion-action picker's
      // read (#4991, linuxfoundation/lfx-v2-campaign-service#486). Asked once, and only when a
      // deployment test passes. A check that cannot be made is not a denial for audience segments: it
      // answers `null`, so the tab holds Create with a Retry (its `failed` block) rather than the
      // `restricted` one (#5240). The picker answers no on it and keeps its free-text box; its route
      // would answer 503.
      const segmentsDeployed = canCreateWithAudienceSegments();
      const conversionsDeployed = canCreateWithGoogleCriteria();
      const metaTargetingDeployed = canSetMetaAudienceTargeting();
      const metaLeadFormsDeployed = canSetMetaLeadForm();
      const metaPartnerDeployed = canSetMetaPartner();
      const metaBoostInstagramDeployed = canSetMetaBoostInstagram();
      const redditCustomAudiencesDeployed = canSetRedditCustomAudiences();
      const twitterConversionsDeployment = canSetTwitterWebsiteConversions();
      const marketingOps =
        segmentsDeployed ||
        conversionsDeployed ||
        metaTargetingDeployed ||
        metaLeadFormsDeployed ||
        metaPartnerDeployed ||
        metaBoostInstagramDeployed ||
        redditCustomAudiencesDeployed ||
        twitterConversionsDeployment === 'on'
          ? await this.googleMarketingOpsAccess(req, projectSlug, 'list_brief_campaigns', 'Google marketing-ops capabilities')
          : 'denied';
      let googleAudienceSegmentsEnabled: boolean | null = false;
      if (segmentsDeployed) {
        googleAudienceSegmentsEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      const googleConversionActionsEnabled = conversionsDeployed && marketingOps === 'granted';
      // The Demand Gen audience (#5244) on the same two checks as the conversion-action picker: the
      // create road (`canCreateWithGoogleCriteria`) its route and the create gate both need, and the
      // relation campaign-service checks before it reads the Audiences (#504) or creates with one (#501).
      // A check that cannot be made answers `null`, as for audience segments: a retained audience is
      // then held with a Retry, not refused as if the caller were denied.
      let googleDemandGenAudienceEnabled: boolean | null = false;
      if (conversionsDeployed) {
        googleDemandGenAudienceEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // The Display audiences (#5262) on the same two checks: the create road both reads need and the relation
      // campaign-service checks before it answers them and before it creates with an account-owned list (#505).
      const googleDisplayAudiencesEnabled = googleDemandGenAudienceEnabled;
      // The Performance Max audience signal (#5262) on exactly the same two checks: the same create road,
      // and the same relation campaign-service checks before it creates with one (#501).
      const googlePerformanceMaxAudienceSignalEnabled = googleDemandGenAudienceEnabled;
      // The Meta custom audiences (#5905) on the deployment test and the same relation, which
      // campaign-service checks before it lists them and before it creates with one (#550).
      let metaCustomAudiencesEnabled: boolean | null = false;
      if (metaTargetingDeployed) {
        metaCustomAudiencesEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // The Meta lead forms (#5940) on the deployment test and the same relation, which campaign-service checks
      // before it lists them and before it creates with one (#550).
      let metaLeadFormsEnabled: boolean | null = false;
      if (metaLeadFormsDeployed) {
        metaLeadFormsEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // A partner on Meta ads (#7985) on the deployment test and the same relation, which campaign-service checks before it
      // creates with one (#1224).
      let metaPartnerAdsEnabled: boolean | null = false;
      if (metaPartnerDeployed) {
        metaPartnerAdsEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // An existing Instagram post to promote (#7988) on the deployment test and the same relation, which campaign-service checks
      // before it creates with one (#1202).
      let metaBoostInstagramEnabled: boolean | null = false;
      if (metaBoostInstagramDeployed) {
        metaBoostInstagramEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // The Reddit custom audiences (#6108 row 1) on the deployment test and the same relation, which campaign-service
      // checks before it lists them and before it creates with one (#549).
      let redditCustomAudiencesEnabled: boolean | null = false;
      if (redditCustomAudiencesDeployed) {
        redditCustomAudiencesEnabled = marketingOps === 'unverified' ? null : marketingOps === 'granted';
      }
      // X website conversions (#7021) on the deployment's answer and, when it is `on`, the same relation, which
      // campaign-service checks before it accepts the shared X account's web event tag. The tag itself is not sent.
      const twitterWebsiteConversions = twitterWebsiteConversionsForCaller(twitterConversionsDeployment, marketingOps);
      const result: CampaignListResult = {
        ...listed,
        twitterWebsiteConversions,
        metaCustomAudiencesEnabled,
        metaLeadFormsEnabled,
        metaPartnerAdsEnabled,
        metaBoostInstagramEnabled,
        redditCustomAudiencesEnabled,
        googleAudienceSegmentsEnabled,
        googleConversionActionsEnabled,
        googleDemandGenAudienceEnabled,
        googleDisplayAudiencesEnabled,
        googlePerformanceMaxAudienceSignalEnabled,
      };
      logger.success(req, 'list_brief_campaigns', startTime, { count: result.campaigns.length, possiblyStale: result.possiblyStale });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Search the project's HubSpot marketing emails for the template picker.
   *
   * `?project=` is required rather than defaulted, for the same reason every other
   * campaign-service read here requires it: a HubSpot connection is per-project, and guessing the
   * project would list one foundation's templates to another.
   *
   * `?q=` is optional — an empty query lists the most recently updated templates, which is the
   * useful default when a user does not yet know what they are looking for.
   */
  public async searchHubSpotEmails(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'project is required', {
          operation: 'hubspot_email_search',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const rawQuery = req.query['q'];
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';

    // `?match=` (repeatable) is the picker's brand-and-event scope. Express hands a repeated param
    // over as an array and a single one as a string, so both shapes are read. Blank phrases are
    // dropped and the set is capped at upstream's limits (8 phrases of 120 characters) here, so
    // an over-long scope degrades to its first phrases instead of failing the whole search.
    const rawMatch = req.query['match'];
    let matchValues: unknown[] = [];
    if (Array.isArray(rawMatch)) {
      matchValues = rawMatch;
    } else if (rawMatch !== undefined) {
      matchValues = [rawMatch];
    }
    const match = matchValues
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().slice(0, EMAIL_TEMPLATE_SCOPE_MAX_PHRASE_LENGTH))
      .filter((value) => value !== '')
      .slice(0, EMAIL_TEMPLATE_SCOPE_MAX_PHRASES);
    if (match.length > 0 && query !== '') {
      next(
        ServiceValidationError.forField('match', 'match and q cannot be combined', {
          operation: 'hubspot_email_search',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'hubspot_email_search', { projectSlug, scoped: match.length > 0 });

    try {
      const result = await this.campaignServiceClient.searchHubSpotEmails(req, projectSlug, query, match);
      logger.success(req, 'hubspot_email_search', startTime, { enabled: result.enabled, count: result.emails.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async lookupHubSpotUtm(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rawEventName = req.query['event_name'];
    const eventName = typeof rawEventName === 'string' ? rawEventName : undefined;
    if (!eventName) {
      next(ServiceValidationError.forField('event_name', 'event_name is required', { operation: 'hubspot_utm_lookup', service: 'campaign_controller' }));
      return;
    }

    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceHubSpotUtm);
    // Read ONCE, above the branch, because BOTH producers emit the tokenless `found: true` shape
    // and both must gate it identically -- otherwise flipping the feature flag would change
    // whether an old bundle can be told a campaign is absent when it is not.
    const clientUnderstandsTokenlessFound = req.query['tokenless_found'] === '1';
    const startTime = logger.startOperation(req, 'hubspot_utm_lookup', { eventName, viaCampaignService });

    try {
      if (viaCampaignService) {
        const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
        if (projectSlug === '') {
          next(
            ServiceValidationError.forField('project', 'A project is required for HubSpot campaign lookup', {
              operation: 'hubspot_utm_lookup',
              service: 'campaign_controller',
              path: req.path,
            })
          );
          return;
        }

        const { payload, related } = await this.campaignServiceClient.searchHubSpotCampaignsForEvent(req, projectSlug, eventName);
        // The event search decides the answer; the related campaigns only join its choices (#6505).
        const result = withRelatedMatches(toUtmLookupResult(payload, eventName, clientUnderstandsTokenlessFound), related);
        // `matches` is upstream's raw fuzzy count; `found` is whether one candidate was
        // CONFIDENT enough to auto-apply -- an exact normalized match, alone in that, from a
        // result set proven complete.
        //
        // Both are logged because the gap is diagnostic, but NOT as "noise". A large gap is the
        // normal shape for a weak, tied or capped search: candidates scored, none earned an
        // unattended apply. Reading it as noise would send someone tuning the scorer when the
        // right answer is that the operator picks (Copilot).
        logger.success(req, 'hubspot_utm_lookup', startTime, {
          viaCampaignService: true,
          // Guarded: `toUtmLookupResult` fail-closes on a malformed envelope (`{}` or a body with
          // no `campaigns` array) and returns `inconclusive: true` -- a TESTED safe path. Reading
          // `.length` off it unguarded threw a TypeError before `res.json(result)`, converting
          // that deliberate safe answer into a 500 (dealako, blocking).
          matches: Array.isArray(payload?.campaigns) ? payload.campaigns.length : null,
          found: result.found,
        });
        res.json(result);
        return;
      }

      const result = await this.proxyService.lookupHubSpotUtm(req, eventName, clientUnderstandsTokenlessFound);
      logger.success(req, 'hubspot_utm_lookup', startTime, { viaCampaignService: false, found: result.found });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Build the HubSpot workflow that sends a staged series.
   *
   * Only the two things this layer can judge are checked here -- that a project was named and that
   * the body is shaped like a request. Everything else (each brief staged, the surface, repeats,
   * the source workflow's step counts) needs the briefs and the workflow, which only
   * campaign-service can see; re-deciding any of it here would create a second opinion about what
   * is buildable, and the layers would drift.
   */
  public async createSendWorkflow(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'A project is required to build a send workflow', {
          operation: 'send_workflow_create',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const body = req.body as Partial<CampaignSendWorkflowRequest> | undefined;
    // REFUSED, not filtered. Both arrays are matched to the workflow's steps BY POSITION -- brief
    // n to send step n, date n to wait step n -- so dropping a malformed entry from the middle
    // would shift every later one onto the wrong step of a schedule that sends real email.
    const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
    const refuse = (field: string, message: string): void =>
      next(ServiceValidationError.forField(field, message, { operation: 'send_workflow_create', service: 'campaign_controller', path: req.path }));
    if (body?.briefIds !== undefined && (!Array.isArray(body.briefIds) || !body.briefIds.every(isNonEmptyString))) {
      refuse('briefIds', 'briefIds must be a list of brief ids');
      return;
    }
    if (
      body?.sendDates !== undefined &&
      (!Array.isArray(body.sendDates) || !body.sendDates.every((date) => isNonEmptyString(date) && CAMPAIGN_SEND_WORKFLOW_DATE_PATTERN.test(date.trim())))
    ) {
      refuse('sendDates', 'sendDates must be a list of YYYY-MM-DD dates');
      return;
    }
    // Bounded here as campaign-service bounds them (`MaxLength(10)`), so an oversized body is a
    // field error at this hop rather than a list proxied upstream to be refused there.
    if ((body?.briefIds?.length ?? 0) > CAMPAIGN_SEND_WORKFLOW_MAX_SENDS) {
      refuse('briefIds', `a send workflow carries at most ${CAMPAIGN_SEND_WORKFLOW_MAX_SENDS} sends`);
      return;
    }
    // Capped on its own, not against the brief count: campaign-service matches dates to the
    // workflow's DATED wait steps, which can outnumber its send steps.
    if ((body?.sendDates?.length ?? 0) > CAMPAIGN_SEND_WORKFLOW_MAX_SENDS) {
      refuse('sendDates', `a send workflow carries at most ${CAMPAIGN_SEND_WORKFLOW_MAX_SENDS} dates`);
      return;
    }
    const briefIds = (body?.briefIds ?? []).map((id) => id.trim());
    const name = typeof body?.name === 'string' ? body.name.trim() : '';

    // The source workflow is NOT required here. It is optional upstream -- a series is normally
    // built from the deployment's configured workflow, and the UI therefore sends none -- so
    // requiring it at this hop refused every ordinary request before it reached the service that
    // knows the default.
    if (name.length > CAMPAIGN_SEND_WORKFLOW_NAME_MAX_CHARS) {
      refuse('name', `name must be at most ${CAMPAIGN_SEND_WORKFLOW_NAME_MAX_CHARS} characters`);
      return;
    }
    if (name === '' || briefIds.length === 0) {
      next(
        ServiceValidationError.forField('body', 'A send workflow needs a name and the briefs it sends', {
          operation: 'send_workflow_create',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'send_workflow_create', { projectSlug, sends: briefIds.length });
    try {
      // No `sourceWorkflowUrl` from the caller: the UI never sends one, and campaign-service then
      // copies the deployment's own survey workflow. Forwarding a client-chosen one only widens
      // what a request can ask for.
      const created = await this.campaignServiceClient.createSendWorkflow(req, projectSlug, {
        name,
        briefIds,
        sendDates: body?.sendDates?.map((date) => date.trim()),
      });
      logger.success(req, 'send_workflow_create', startTime, { flowId: created.flowId, sends: created.sendEmailSteps });
      res.json(created);
    } catch (error) {
      next(error);
    }
  }

  public async createHubSpotUtm(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rawEventName = req.query['event_name'];
    const eventName = typeof rawEventName === 'string' ? rawEventName : undefined;
    if (!eventName) {
      next(ServiceValidationError.forField('event_name', 'event_name is required', { operation: 'hubspot_utm_create', service: 'campaign_controller' }));
      return;
    }

    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceHubSpotUtm);
    const startTime = logger.startOperation(req, 'hubspot_utm_create', { eventName, viaCampaignService });

    try {
      if (viaCampaignService) {
        const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
        if (projectSlug === '') {
          next(
            ServiceValidationError.forField('project', 'A project is required to create a HubSpot campaign', {
              operation: 'hubspot_utm_create',
              service: 'campaign_controller',
              path: req.path,
            })
          );
          return;
        }

        // ALWAYS creates: upstream performs no duplicate check, deliberately, because a
        // search-then-create still races a concurrent caller. The UI searches and warns first.
        const created = await this.campaignServiceClient.createHubSpotCampaign(req, projectSlug, eventName);
        logger.success(req, 'hubspot_utm_create', startTime, { viaCampaignService: true, campaignId: created.id });
        res.json(toUtmCreateResult(created));
        return;
      }

      const result = await this.proxyService.createHubSpotUtm(req, eventName);
      logger.success(req, 'hubspot_utm_create', startTime, { viaCampaignService: false, created: result.created });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public getLinkedInAccounts(_req: Request, res: Response): void {
    const config = getLinkedInConfig();
    // Return default account first so clients defaulting to accounts[0] honour the configured default.
    const sorted = [
      ...config.accounts.filter((a) => a.accountId === config.defaultAccountId),
      ...config.accounts.filter((a) => a.accountId !== config.defaultAccountId),
    ];
    res.json(sorted);
  }

  /**
   * The configured LinkedIn targeting profiles (#5546), from the same mounted ConfigMap
   * `getLinkedInAccounts` and `buildLinkedInConfig` read, so the Implement tab shows exactly the
   * facets a create would send. Each entry is a URN only: the ConfigMap carries no display names.
   */
  public getLinkedInTargetingProfiles(req: Request, res: Response, next: NextFunction): void {
    const operation = 'get_linkedin_targeting_profiles';
    const startTime = logger.startOperation(req, operation, {});
    try {
      const profiles = getLinkedInConfig().targetingProfiles;
      logger.success(req, operation, startTime, { count: profiles.length });
      res.json(profiles);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The LinkedIn ad account a create for the project uses, and whether this caller may choose another
   * (#5809), camel-cased from campaign-service's `get-linkedin-ads-create-account`
   * (linuxfoundation/lfx-v2-campaign-service#581). That read resolves the account exactly as a create
   * does and lists exactly the accounts `linkedInConfig.adAccountId` may name, so the Implement tab never
   * offers a choice the create would refuse or ignore.
   *
   * `canChoose` needs campaign-service's account selection on, more than the default to choose from, and
   * `global_marketing_ops` on the project: campaign-service refuses ANY `adAccountId` from anyone else
   * while its selection is on. A failed relation check answers `false` (the read-only default), never
   * `true`. 404, as if not mounted, unless the create cutover and the account-selection flag are both on.
   */
  public async getLinkedInCreateAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_create_account';
    if (!canChooseLinkedInAdAccount()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { projectSlug });

    try {
      const read = toLinkedInCreateAccount(await this.campaignServiceClient.getLinkedInAdsCreateAccount(req, projectSlug), operation);
      const canChoose =
        read.selectionEnabled &&
        read.grants.length > 0 &&
        (await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the LinkedIn ad account choice')) === 'granted';
      const result: LinkedInCreateAccountResult = {
        accountId: read.defaultAccount.accountId,
        orgId: read.defaultAccount.orgId,
        label: read.defaultAccount.label,
        source: read.source,
        canChoose,
        // Someone who cannot choose is shown only the default, so the grants are not listed to them.
        accounts: canChoose ? [read.defaultAccount, ...read.grants] : [read.defaultAccount],
      };
      logger.success(req, operation, startTime, { source: result.source, canChoose, count: result.accounts.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async getLinkedInMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rawDays = String(req.query['days'] ?? '30');
    const parsedDays = /^\d+$/.test(rawDays) ? Number(rawDays) : NaN;
    const days = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 7), 90) : 30;
    const config = getLinkedInConfig();

    // With the cutover on, the picker offers the project's OWN connection's account (#2519), which
    // need not be in the configured list, so the id is checked by shape rather than against that
    // list, and campaign-service decides whether it is this project's.
    if (isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      // A read whose account came from a legacy picker was picked on a pod with the flag OFF; see `refuseLegacyReadOnCutover`.
      if (this.refuseLegacyReadOnCutover(req, next, 'linkedin_monitor')) {
        return;
      }
      // No account: the panel reads through the LF system account (#5889), and campaign-service
      // picks the account this project's campaigns were created under.
      if (this.isMonitorAccountOmitted(req)) {
        await this.serveSystemAccountMonitor(req, res, next, {
          operation: 'linkedin_monitor',
          platformLabel: 'LinkedIn Ads',
          provider: 'linkedin-ads',
          days,
          read: (projectSlug, accountId, scope) => this.campaignServiceClient.getLinkedInAdsAccountMonitor(req, projectSlug, accountId, days, scope),
          toResponse: (payload) =>
            toLinkedInMonitorResponse(
              payload,
              config.accounts.find((a) => a.accountId === payload.account_id)?.label || payload.account_id || 'LinkedIn Ads',
              new Date().toISOString()
            ),
        });
        return;
      }
      const accountId = this.requireMonitorAccountId(req, next, 'linkedin_monitor', 'LinkedIn Ads', LINKEDIN_ADS_MONITOR_ACCOUNT_ID_PATTERN);
      if (accountId === null) {
        return;
      }
      const label = config.accounts.find((a) => a.accountId === accountId)?.label ?? accountId;
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation: 'linkedin_monitor',
        platformLabel: 'LinkedIn Ads',
        days,
        accountId,
        read: (projectSlug, scope) => this.campaignServiceClient.getLinkedInAdsAccountMonitor(req, projectSlug, accountId, days, scope),
        toResponse: (payload) => toLinkedInMonitorResponse(payload, label, new Date().toISOString()),
      });
      return;
    }

    // Flag OFF here. A read whose account came from the connection path was picked on a pod with it
    // ON; it gets the retryable mismatch 409, as on the other monitor routes.
    if (this.refuseCutoverMismatch(req, next, 'linkedin_monitor')) {
      return;
    }
    // The legacy BFF read this branch used to serve (a direct LinkedIn Ad Analytics read with the
    // BFF's own credentials) was removed (#7528): the flag is on in every environment, so with it off
    // the route answers like the other campaign-service-only monitor routes.
    next(this.monitorDisabledError('linkedin_monitor'));
  }

  /**
   * Age/gender/device breakdowns for the campaigns table.
   *
   * Same flag, project requirement and legacy shared-account ROOT gate as `getKeywords` above.
   *
   * Campaign-service fails the whole read if any one breakdown fails rather than returning
   * the two that loaded, so there is no partial-success arm to handle here: an error is an
   * error, and a rendered pair of breakdowns is never a silently-missing third.
   */
  public async getAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
    const days = Number(req.query['days']) || 14;
    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceInsights);
    const startTime = logger.startOperation(req, 'campaign_audience', { days, viaCampaignService });

    try {
      if (viaCampaignService) {
        const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
        if (projectSlug === '') {
          next(
            ServiceValidationError.forField('project', 'A project is required to read audience demographics', {
              operation: 'campaign_audience',
              service: 'campaign_controller',
              path: req.path,
            })
          );
          return;
        }

        const { window, effectiveDays } = windowForDays(days);
        const payload = await this.campaignServiceClient.getGoogleAdsAudience(req, projectSlug, window);
        const data = toAudienceDemographics(payload, effectiveDays, new Date().toISOString());

        logger.success(req, 'campaign_audience', startTime, {
          viaCampaignService: true,
          buckets: payload.bucket_count,
        });
        res.json(data);
        return;
      }

      if (!(await this.requireSharedAccountMonitorAccess(req, next, 'campaign_audience', 'Google Ads'))) {
        return;
      }
      const data = await this.metricsService.getAudience(req, days);
      logger.success(req, 'campaign_audience', startTime, { viaCampaignService: false });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  public async executeKeywordActions(req: Request, res: Response, next: NextFunction): Promise<void> {
    // See the create route's guard. An absent or null body makes the field read below throw a
    // TypeError and return a 500 instead of a named 400; an array or a string does not throw and
    // was already refused by the `keywords` guard, only less legibly. Not over-refusal — neither
    // shape carries a `keywords`.
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(ServiceValidationError.forField('body', 'request body must be a JSON object', { operation: 'keyword_actions', service: 'campaign_controller' }));
      return;
    }

    const body = req.body as BulkKeywordActionRequest;

    if (!body.keywords || !Array.isArray(body.keywords) || body.keywords.length === 0) {
      next(ServiceValidationError.forField('keywords', 'keywords array is required', { operation: 'keyword_actions', service: 'campaign_controller' }));
      return;
    }

    // Bounded before grouping, because the cost is per CAMPAIGN in the body: each one is a
    // resolver call and then a mutation call, made sequentially while the request is held open.
    // Only a non-empty array was required here, so one authenticated request could amplify into
    // thousands of upstream calls against a live ad account and trip rate limiting that fails
    // campaigns for reasons unrelated to the request. The cap is above anything this UI can
    // produce, so it bounds abuse rather than the product.
    if (body.keywords.length > MAX_BULK_KEYWORD_ACTIONS) {
      next(
        ServiceValidationError.forField('keywords', `keywords array must contain at most ${MAX_BULK_KEYWORD_ACTIONS} rows`, {
          operation: 'keyword_actions',
          service: 'campaign_controller',
        })
      );
      return;
    }

    if (!body.action || !['pause', 'remove'].includes(body.action)) {
      next(ServiceValidationError.forField('action', 'action must be "pause" or "remove"', { operation: 'keyword_actions', service: 'campaign_controller' }));
      return;
    }

    for (const kw of body.keywords) {
      if (!kw || typeof kw !== 'object' || !kw.campaignId || !kw.adGroupId || !kw.criterionId) {
        next(
          ServiceValidationError.forField('keywords', 'each keyword must include campaignId, adGroupId, and criterionId', {
            operation: 'keyword_actions',
            service: 'campaign_controller',
          })
        );
        return;
      }
      // FORMAT too, not just presence. Campaign-service declares these ids as `^[0-9]+$`, so a
      // malformed one was refused upstream instead — and by then the rows AHEAD of it in the same
      // request have already been mutated, because the fan-out below is sequential. A keyword
      // REMOVE is irreversible, so a half-applied batch is not recoverable by retrying.
      //
      // Refusing the whole request here is what keeps it all-or-nothing, and matches the
      // reject-all rule the Microsoft keyword path already states: a partial application that
      // reports success is worse than a refusal the operator can act on.
      if (!isCanonicalGoogleAdsResourceId(kw.campaignId) || !isCanonicalGoogleAdsResourceId(kw.adGroupId) || !isCanonicalGoogleAdsResourceId(kw.criterionId)) {
        next(
          ServiceValidationError.forField('keywords', 'campaignId, adGroupId, and criterionId must each be a positive integer id', {
            operation: 'keyword_actions',
            service: 'campaign_controller',
          })
        );
        return;
      }
      // OPTIONAL, defaulting to Google Ads, so a body that names no platform means what it always
      // meant. A value that is present must be one campaign-service's keyword lever serves: an
      // unknown one silently treated as Google would resolve and mutate the wrong platform's campaign.
      // Microsoft ids are positive int64s too, so the format check above holds for both.
      if (kw.platform !== undefined && !KEYWORD_ACTION_PLATFORMS.has(kw.platform)) {
        next(
          ServiceValidationError.forField('keywords', `platform must be one of: ${[...KEYWORD_ACTION_PLATFORMS].join(', ')} when given`, {
            operation: 'keyword_actions',
            service: 'campaign_controller',
          })
        );
        return;
      }
    }

    const viaCampaignService = isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceKeywordActions);

    // Microsoft keyword actions exist ONLY through campaign-service. The legacy path talks to Google
    // Ads directly and would read a Microsoft id as a Google one, so the whole request is refused —
    // before anything is sent — rather than half-applied.
    if (!viaCampaignService && body.keywords.some((kw) => kw.platform === 'microsoft-ads')) {
      next(
        ServiceValidationError.forField('keywords', 'Microsoft Advertising keyword actions are not available', {
          operation: 'keyword_actions',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const startTime = logger.startOperation(req, 'keyword_actions', { action: body.action, count: body.keywords.length, viaCampaignService });

    try {
      if (viaCampaignService) {
        const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
        if (projectSlug === '') {
          next(
            ServiceValidationError.forField('project', 'A project is required to change keywords', {
              operation: 'keyword_actions',
              service: 'campaign_controller',
              path: req.path,
            })
          );
          return;
        }

        const result = await applyKeywordActionsViaCampaignService(req, this.campaignServiceClient, projectSlug, body);
        logger.success(req, 'keyword_actions', startTime, {
          viaCampaignService: true,
          succeeded: result.succeeded,
          failed: result.failed,
        });
        res.json(result);
        return;
      }

      const result = await this.proxyService.executeKeywordActions(req, body);
      logger.success(req, 'keyword_actions', startTime, { viaCampaignService: false, succeeded: result.succeeded, failed: result.failed });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public getRedditAccounts(_req: Request, res: Response): void {
    const accounts = REDDIT_ACCOUNTS.map((a) => ({ key: a.accountId, label: a.label }));
    res.json(accounts);
  }

  public async getRedditMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rawDays = String(req.query['days'] ?? '30');
    const parsedDays = /^\d+$/.test(rawDays) ? Number(rawDays) : NaN;
    const days = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 7), 90) : 30;
    const rawKey = String(req.query['accountKey'] ?? '');

    // Reddit's account is shared by every foundation, so both arms below are root-only.
    if (!(await this.requireSharedAccountMonitorAccess(req, next, 'reddit_monitor', 'Reddit Ads'))) {
      return;
    }

    // Cutover on: the connection's account, checked by shape — see the LinkedIn route.
    if (isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      // A legacy picker's account, picked on a pod with the flag OFF, is refused — see the LinkedIn route.
      if (this.refuseLegacyReadOnCutover(req, next, 'reddit_monitor')) {
        return;
      }
      // No account: the panel reads through the LF system account (#5889), on LF's own Reddit account.
      if (this.isMonitorAccountOmitted(req)) {
        await this.serveSystemAccountMonitor(req, res, next, {
          operation: 'reddit_monitor',
          platformLabel: 'Reddit Ads',
          provider: 'reddit-ads',
          days,
          read: (projectSlug, accountId, scope) => this.campaignServiceClient.getRedditAdsAccountMonitor(req, projectSlug, accountId, days, scope),
          toResponse: (payload) =>
            toRedditMonitorResponse(
              payload,
              REDDIT_ACCOUNTS.find((a) => a.accountId === payload.account_id)?.label || payload.account_id,
              new Date().toISOString()
            ),
        });
        return;
      }
      const accountId = this.requireMonitorAccountId(req, next, 'reddit_monitor', 'Reddit Ads', REDDIT_ADS_MONITOR_ACCOUNT_ID_PATTERN);
      if (accountId === null) {
        return;
      }
      const label = REDDIT_ACCOUNTS.find((a) => a.accountId === accountId)?.label ?? accountId;
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation: 'reddit_monitor',
        platformLabel: 'Reddit Ads',
        days,
        accountId,
        read: (projectSlug, scope) => this.campaignServiceClient.getRedditAdsAccountMonitor(req, projectSlug, accountId, days, scope),
        toResponse: (payload) => toRedditMonitorResponse(payload, label, new Date().toISOString()),
      });
      return;
    }

    // Flag OFF here. A read whose account came from the connection path was picked on a pod with it
    // ON; serving it from the legacy path would swap or refuse that account, so it is refused instead.
    if (this.refuseCutoverMismatch(req, next, 'reddit_monitor')) {
      return;
    }

    const account = rawKey ? REDDIT_ACCOUNTS.find((a) => a.accountId === rawKey) : REDDIT_ACCOUNTS[0];
    if (!account) {
      next(
        ServiceValidationError.forField('accountKey', 'Invalid Reddit account key', {
          operation: 'reddit_monitor',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const accountId = account.accountId;

    const startTime = logger.startOperation(req, 'reddit_monitor', { days, accountKey: rawKey });

    try {
      const data = await this.redditMetricsService.getRedditMonitorData(req, accountId, days);
      logger.success(req, 'reddit_monitor', startTime, { campaigns: data.campaigns.length });
      res.json(data);
    } catch (error) {
      logger.error(req, 'reddit_monitor', startTime, error, { days, accountKey: rawKey });
      next(error);
    }
  }

  public getMetaAccounts(_req: Request, res: Response): void {
    const accounts = META_ACCOUNTS.map((a) => ({ key: a.accountId, label: a.label }));
    res.json(accounts);
  }

  /**
   * The Google Ads accounts the project's connection can reach, from campaign-service's account
   * discovery, in the Meta/Reddit option shape. campaign-service only: there is no legacy list to
   * fall back to, so with `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` off the route answers 404 as if it
   * were not mounted — the HubSpot monitor route's gating.
   *
   * Root-only, unlike the Google Ads monitor's campaign-service arm (#4837): a project with no
   * connection of its own is answered from the LF system credential upstream, so the list is then
   * every account the LF can reach.
   */
  public async getGoogleAdsAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_accounts';
    if (!(await this.requireSharedAccountMonitorAccess(req, next, operation, 'Google Ads'))) {
      return;
    }
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.listGoogleAdsAccounts(req, projectSlug);
      // `accounts` is required upstream; reading its absence as an empty list would say the
      // connection reaches nothing, so an unreadable body fails the read instead.
      if (!Array.isArray(payload?.accounts)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads account list.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const accounts: GoogleAdsAccountOption[] = payload.accounts
        .filter((a) => typeof a?.id === 'string' && a.id !== '')
        .map((a) => ({ key: a.id, label: typeof a.label === 'string' && a.label.trim() !== '' ? a.label : a.id }));
      logger.success(req, operation, startTime, { count: accounts.length });
      res.json(accounts);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The enabled conversion actions on the Google Ads account a create for this project uses, for the
   * Implement tab's picker (#4991), camel-cased. The account is shared by every foundation, so the list
   * names all of their actions: it is answered only to a caller holding `global_marketing_ops` on the
   * project the request names (the LF marketing team), the relation campaign-service checks on the same
   * project before it answers (linuxfoundation/lfx-v2-campaign-service#486). Not `campaign_manager`,
   * which also admits the project's `executive_director`, and not a ROOT writer without the relation,
   * whom campaign-service would refuse. A denied caller gets a 403 with a code and a check that cannot be
   * made a 503, both before any upstream call. With marketing FGA on, this check is the route's whole gate:
   * the route is registered ahead of the blanket `requireCampaignManager`, behind its own
   * `requireGoogleConversionActionsAccess`, because the blanket guard's non-strict check would otherwise
   * answer an outage with an uncoded 403 first (#5239). Answers 404, as if it were not mounted, while the
   * campaign-service Google create road (`canCreateWithGoogleCriteria`) is off — the only road that sends
   * `conversionActions` — which says nothing about the caller. Every refusal leaves the tab on its
   * free-text box.
   */
  public async getGoogleAdsConversionActions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_conversion_actions';
    if (!canCreateWithGoogleCriteria()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the conversion action list');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(GOOGLE_CONVERSION_ACTIONS_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: GOOGLE_CONVERSION_ACTIONS_RESTRICTED_CODE,
            })
          : new MicroserviceError(GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_CODE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              clientMessage: GOOGLE_CONVERSION_ACTIONS_ACCESS_UNAVAILABLE_MESSAGE,
            })
      );
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.listGoogleAdsConversionActions(req, projectSlug);
      // `conversion_actions` is required upstream; reading its absence as an empty list would say the
      // account has none, so an unreadable body fails the read and the tab falls back to typing.
      if (!Array.isArray(payload?.conversion_actions)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads conversion action list.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: GoogleAdsConversionActionsResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        // A row whose id is not the bare numeric id `conversionActions` accepts, or whose resource name
        // is neither empty nor the full `customers/<id>/conversionActions/<id>` form naming that same id,
        // cannot be trusted to send, so it is dropped rather than offered; a repeated id is offered once,
        // since the picker keys its rows by id. Upstream names the fields this way; this is the belt.
        actions: payload.conversion_actions
          .filter(
            (a, i, all) =>
              typeof a?.id === 'string' &&
              GOOGLE_ADS_CONVERSION_ACTION_ID_PATTERN.test(a.id) &&
              (a.resource_name === '' ||
                (typeof a.resource_name === 'string' && GOOGLE_ADS_CONVERSION_ACTION_RESOURCE_PATTERN.exec(a.resource_name)?.[1] === a.id)) &&
              all.findIndex((other) => other?.id === a.id) === i
          )
          .map((a) => ({
            id: a.id,
            resourceName: a.resource_name,
            name: typeof a.name === 'string' && a.name.trim() !== '' ? a.name : a.id,
            category: typeof a.category === 'string' ? a.category : '',
            ...(typeof a.origin === 'string' ? { origin: a.origin } : {}),
            primaryForGoal: a.primary_for_goal === true,
          })),
      };
      logger.success(req, operation, startTime, { count: result.actions.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The user lists on the Google Ads account a create for this project uses, for the Implement tab's
   * audience segment picker (#5244), camel-cased. The list names every foundation's audiences on the
   * shared LF account, so it is answered on the relation campaign-service checks before it serves it
   * and before it sends the segments a create carries: `global_marketing_ops` on the project the request
   * names (linuxfoundation/lfx-v2-campaign-service#486, #508). A refusal is a coded 403; a check that
   * cannot be made is a coded 503, never an admission; both come before any upstream call. With marketing
   * FGA on, this check is the route's whole gate: the route is registered ahead of the blanket
   * `requireCampaignManager`, behind its own `requireGoogleUserListsAccess`, for the same reason as the
   * conversion-action list's (#5239). Answers 404, as if it were not mounted, while the create road that
   * sends `campaignAudienceSegments` (`canCreateWithAudienceSegments`) is off. Every refusal leaves the tab on its
   * typed box.
   */
  public async getGoogleAdsUserLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_user_lists';
    if (!canCreateWithAudienceSegments()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the user list read');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(GOOGLE_USER_LISTS_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: GOOGLE_USER_LISTS_RESTRICTED_CODE,
            })
          : new MicroserviceError(GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_CODE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              clientMessage: GOOGLE_USER_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
            })
      );
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.listGoogleAdsUserLists(req, projectSlug);
      // `user_lists` is required upstream; reading its absence as an empty list would say the account
      // has none, so an unreadable body fails the read and the tab falls back to typing.
      if (!Array.isArray(payload?.user_lists)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads user list read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: GoogleAdsUserListsResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        // A row whose resource name is not a `customers/<id>/userLists/<id>` entry `campaignAudienceSegments`
        // accepts (canonical list id included, `googleCampaignAudienceSegmentFault`) cannot be trusted to
        // send, so it is dropped rather than offered; a repeated resource name is offered once, since the
        // picker keys its rows by it.
        userLists: payload.user_lists
          .filter(
            (l, i, all) =>
              typeof l?.resource_name === 'string' &&
              googleCampaignAudienceSegmentFault(l.resource_name) === null &&
              all.findIndex((other) => other?.resource_name === l.resource_name) === i
          )
          .map((l) => ({
            resourceName: l.resource_name,
            id: typeof l.id === 'string' ? l.id : '',
            name: typeof l.name === 'string' && l.name.trim() !== '' ? l.name : l.resource_name,
            type: typeof l.type === 'string' ? l.type : '',
            eligibleForSearch: typeof l.eligible_for_search === 'boolean' ? l.eligible_for_search : null,
          })),
        truncated: payload.truncated === true,
      };
      logger.success(req, operation, startTime, { count: result.userLists.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The ENABLED shared negative keyword lists on the Google Ads account a create for this project uses, for the
   * Implement tab's Search picker (#6837), camel-cased. Like the user list read, the account is shared, so it is
   * answered on `global_marketing_ops` on the project, the relation campaign-service checks first
   * (linuxfoundation/lfx-v2-campaign-service#715): a coded 403 when refused, a coded 503 when the check cannot be made,
   * both before any upstream call. Answers 404, as if it were not mounted, while the campaign-service Google create
   * road is off; campaign-service answers 404 itself until it serves the read. The tab shows no picker on any failure.
   */
  public async getGoogleAdsSharedNegativeKeywordLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_shared_negative_keyword_lists';
    if (!canCreateWithGoogleCriteria()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the shared negative keyword list read');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_RESTRICTED_CODE,
            })
          : new MicroserviceError(
              GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
              503,
              GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_CODE,
              {
                operation,
                service: 'campaign_controller',
                path: req.path,
                clientMessage: GOOGLE_SHARED_NEGATIVE_KEYWORD_LISTS_ACCESS_UNAVAILABLE_MESSAGE,
              }
            )
      );
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.listGoogleAdsSharedNegativeKeywordLists(req, projectSlug);
      // `lists` is required upstream; reading its absence as an empty list would say the account has none.
      if (!Array.isArray(payload?.lists)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads shared negative keyword list read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: GoogleAdsSharedNegativeKeywordListsResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        // A row whose resource name a create would refuse is dropped rather than offered; a repeat is offered once,
        // since the picker keys its rows by it.
        lists: payload.lists
          .filter(
            (l, i, all) =>
              typeof l?.resource_name === 'string' &&
              isGoogleSharedNegativeKeywordListResourceName(l.resource_name) &&
              all.findIndex((other) => other?.resource_name === l.resource_name) === i
          )
          .map((l) => ({
            resourceName: l.resource_name,
            id: typeof l.id === 'string' ? l.id : '',
            name: typeof l.name === 'string' && l.name.trim() !== '' ? l.name : l.resource_name,
            memberCount: typeof l.member_count === 'number' && Number.isFinite(l.member_count) ? l.member_count : null,
          })),
        truncated: payload.truncated === true,
      };
      logger.success(req, operation, startTime, { count: result.lists.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The Instant Forms of the Facebook Page a Meta create for this project uses, for the Implement tab's lead
   * form picker (#5940), camel-cased. A project without its own connection uses the shared LF Page, which holds
   * every foundation's forms, so it is answered on the relation campaign-service checks first:
   * `global_marketing_ops` on the project — a coded 403 when refused, a coded 503 when the check cannot be made,
   * both before any upstream call. Registered ahead of the blanket `requireCampaignManager`, behind its own
   * `requireMetaLeadFormsAccess`. 404 while Meta lead forms are off. Every status is listed; only ACTIVE passes a
   * create, which the tab shows.
   */
  public async getMetaLeadForms(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_lead_forms';
    if (!canSetMetaLeadForm()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the Meta lead form read');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(META_LEAD_FORMS_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: META_LEAD_FORMS_RESTRICTED_CODE,
            })
          : new MicroserviceError(META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE, 503, META_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              clientMessage: META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE,
            })
      );
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.listMetaLeadForms(req, projectSlug);
      // `forms` is required upstream; reading its absence as an empty list would say the Page has none.
      if (!Array.isArray(payload?.forms)) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta lead form read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: MetaLeadFormsResult = {
        pageId: typeof payload.page_id === 'string' ? payload.page_id : '',
        // A row whose id is not one `leadFormId` accepts cannot be sent, so it is dropped rather than offered;
        // a repeated id is offered once.
        forms: payload.forms
          .filter((f, i, all) => typeof f?.id === 'string' && META_LEAD_FORM_ID_PATTERN.test(f.id) && all.findIndex((other) => other?.id === f.id) === i)
          .map((f) => ({
            id: f.id,
            name: typeof f.name === 'string' && f.name.trim() !== '' ? f.name : f.id,
            status: typeof f.status === 'string' ? f.status.toUpperCase() : '',
          })),
      };
      logger.success(req, operation, startTime, { count: result.forms.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The Instagram accounts of the Meta ad account a create for this project uses, for the Implement tab's picker (#8104),
   * answered as {@link getMetaPixels} is: `global_marketing_ops` checked before any upstream call, 404 while the list is off
   * (`canListMetaInstagramAccounts`), and a 502 on an unreadable answer, never an empty list.
   */
  public async getMetaInstagramAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_instagram_accounts';
    if (!canListMetaInstagramAccounts()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta Instagram account read', META_INSTAGRAM_ACCOUNTS_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result: MetaInstagramAccountsResult | null = metaInstagramAccountsFromPayload(
        await this.campaignServiceClient.listMetaInstagramAccounts(req, projectSlug)
      );
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Instagram account read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.instagramAccounts.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The pixels of the Meta ad account a create for this project uses, for the Implement tab's pixel picker (#7418),
   * camel-cased (`metaPixelsFromPayload`). The ad account is shared by every foundation, so it is answered on the relation
   * campaign-service checks first: `global_marketing_ops` on the project (lfx-v2-campaign-service#846), a coded 403 when
   * refused and a coded 503 when the check cannot be made, both before any upstream call. 404 while the pixel list is
   * off (`canListMetaPixels`); the picker falls back to a typed id on any failure. campaign-service's own 404 and 503
   * pass through; an unreadable answer is a 502, never an empty list.
   */
  public async getMetaPixels(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_pixels';
    if (!canListMetaPixels()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta pixel read', META_PIXELS_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result: MetaPixelsResult | null = metaPixelsFromPayload(await this.campaignServiceClient.listMetaPixels(req, projectSlug));
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta pixel read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.pixelCount });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The spending limit of the Meta ad account a create for this project uses, for Monitor's Meta panel (#7967). Its
   * figures cover every foundation on the shared account, so it is answered on `global_marketing_ops` like
   * {@link getMetaPixels}. 404 while the campaign-service monitor is off. campaign-service's own 4xx and 503 pass
   * through; an unreadable answer is a 502, never "no limit".
   */
  public async getMetaSpendingLimit(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_spending_limit';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta spending limit read', META_SPENDING_LIMIT_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result = metaSpendingLimitFromPayload(await this.campaignServiceClient.getMetaSpendingLimit(req, projectSlug));
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta spending limit.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { hasLimit: result.limit !== null });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The Publisher Block Lists of the Meta ad account a create for this project uses, for the brand-safety picker
   * (#7418), camel-cased (`metaPublisherBlockListsFromPayload`). Answered on `global_marketing_ops` like
   * {@link getMetaPixels}, and 404 while Meta brand safety is off (`canSetMetaBrandSafety`), since campaign-service
   * answers the read with a 400 while its own flag is.
   */
  public async getMetaPublisherBlockLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_publisher_block_lists';
    if (!canSetMetaBrandSafety()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta block list read', META_PUBLISHER_BLOCK_LISTS_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result: MetaPublisherBlockListsResult | null = metaPublisherBlockListsFromPayload(
        await this.campaignServiceClient.listMetaPublisherBlockLists(req, projectSlug)
      );
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta block list read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.blockListCount });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The custom conversions a Meta create for this project may optimize for, for the Implement tab's picker (#7978), without the
   * archived and unavailable ones (`metaCustomConversionsFromPayload`). Answered on `global_marketing_ops` like
   * {@link getMetaPublisherBlockLists}: every foundation shares the ad account. 404 while `canSetMetaCustomConversion` is off.
   */
  public async getMetaCustomConversions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_custom_conversions';
    if (!canSetMetaCustomConversion()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta custom conversion read', META_CUSTOM_CONVERSIONS_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result = metaCustomConversionsFromPayload(await this.campaignServiceClient.listMetaCustomConversions(req, projectSlug));
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta custom conversion read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.customConversions.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * LinkedIn locations matching `?q=` for the Implement tab's location search (#5545), through campaign-service's
   * targeting typeahead (`search-linkedin-ads-targeting-entities`, `facet=locations`, #643). Unflagged upstream, and any
   * geo URN it returns is one a create accepts on either road, so there is no capability gate; `requireCampaignManager`
   * on the router is the gate, as campaign-service's. The query is checked here first, so a bad one costs no upstream
   * call. An upstream 503 (a LinkedIn throttle, not retried) answers a "try again" 503 that keeps the original error.
   */
  public async searchLinkedInGeoTargets(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_geo_search';
    const context = { operation, service: 'campaign_controller', path: req.path };
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(ServiceValidationError.forField('project', 'A project is required to search LinkedIn locations.', context));
      return;
    }
    const refusal = linkedInGeoSearchQueryRefusal(req.query['q']);
    if (refusal !== null) {
      next(ServiceValidationError.forField('q', refusal, context));
      return;
    }
    const query = String(req.query['q']).trim();
    // This handler does not log the query text; the request logger records the URL as for every route.
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
    try {
      const payload = await this.campaignServiceClient.searchLinkedInTargetingEntities(req, projectSlug, 'locations', query);
      // `entities` is required upstream; reading its absence as an empty list would say nothing matched.
      if (!Array.isArray(payload?.entities)) {
        throw new MicroserviceError('campaign-service returned an unreadable LinkedIn location search.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: LinkedInGeoSearchResult = { locations: linkedInGeoSearchLocations(payload.entities) };
      logger.success(req, operation, startTime, { count: result.locations.length });
      res.json(result);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 503 && error.transportFailure !== true) {
        next(
          new MicroserviceError(LINKEDIN_GEO_SEARCH_BUSY_MESSAGE, 503, 'LINKEDIN_GEO_SEARCH_UNAVAILABLE', {
            operation,
            service: 'campaign_controller',
            clientMessage: LINKEDIN_GEO_SEARCH_BUSY_MESSAGE,
            originalError: error,
          })
        );
        return;
      }
      next(error);
    }
  }

  /**
   * The values of one LinkedIn targeting facet matching `?q=`, for the Implement tab's targeting editor (#5764 rows
   * 8–11), through campaign-service's targeting typeahead (`search-linkedin-ads-targeting-entities`, #585). 404 while a
   * create cannot carry `targeting`, so the editor never offers a value a create would refuse. LinkedIn taxonomy, so
   * `requireCampaignManager` on the router is the gate, as campaign-service's. `?facet=` must be one of
   * `LINKEDIN_TARGETING_SEARCH_FACETS`; the facet and query are checked here first, so a bad one costs no upstream call.
   * Only values that facet accepts in `targeting` are offered. An upstream 503 (a LinkedIn throttle, not retried)
   * answers a "try again" 503 that keeps the original error.
   */
  public async searchLinkedInTargetingEntities(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_targeting_search';
    if (!canSetLinkedInTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const context = { operation, service: 'campaign_controller', path: req.path };
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(ServiceValidationError.forField('project', 'A project is required to search LinkedIn targeting.', context));
      return;
    }
    const facet = req.query['facet'];
    if (!isLinkedInTargetingSearchFacet(facet)) {
      next(ServiceValidationError.forField('facet', 'Choose what kind of LinkedIn targeting to search for.', context));
      return;
    }
    const refusal = typeof req.query['q'] === 'string' ? linkedInGeoSearchQueryRefusal(req.query['q']) : 'Enter text to search for.';
    if (refusal !== null) {
      next(ServiceValidationError.forField('q', refusal, context));
      return;
    }
    const query = String(req.query['q']).trim();
    // This handler does not log the query text (only its facet); the request logger records the URL as for every route.
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, facet });
    try {
      const payload = await this.campaignServiceClient.searchLinkedInTargetingEntities(req, projectSlug, facet, query);
      // `entities` is required upstream; reading its absence as an empty list would say nothing matched.
      if (!Array.isArray(payload?.entities)) {
        throw new MicroserviceError('campaign-service returned an unreadable LinkedIn targeting search.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: LinkedInTargetingSearchResult = { facet, entities: linkedInTargetingSearchEntities(facet, payload.entities) };
      logger.success(req, operation, startTime, { count: result.entities.length, facet });
      res.json(result);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 503 && error.transportFailure !== true) {
        next(
          new MicroserviceError(LINKEDIN_TARGETING_SEARCH_BUSY_MESSAGE, 503, 'LINKEDIN_TARGETING_SEARCH_UNAVAILABLE', {
            operation,
            service: 'campaign_controller',
            clientMessage: LINKEDIN_TARGETING_SEARCH_BUSY_MESSAGE,
            originalError: error,
          })
        );
        return;
      }
      next(error);
    }
  }

  /**
   * The ad segments on the LinkedIn ad account a create for this project uses, for the Implement tab's targeting editor
   * (#5764 rows 8–11), camel-cased: matched audiences and retargeting segments, each under the facet `targeting` names
   * it with. The ad account is shared by every foundation, so it is answered on the relation campaign-service checks
   * first: `global_marketing_ops` on the project — a coded 403 when refused, a coded 503 when the check cannot be made,
   * both before any upstream call. Registered ahead of the blanket `requireCampaignManager`, behind its own
   * `requireLinkedInAudiencesAccess`, as the Meta and Google pickers are. 404 while a create cannot carry `targeting`.
   * Optional `?accountId=` names the ad account the create will use (`selectedAdAccountId`); omitted, campaign-service
   * reads the project's default account. The answer's `accountId` says which account the segments belong to.
   */
  public async getLinkedInAudiences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_audiences';
    if (!canSetLinkedInTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const context = { operation, service: 'campaign_controller', path: req.path };
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(ServiceValidationError.forField('project', 'A project is required to read LinkedIn audiences.', context));
      return;
    }
    const rawAccountId = req.query['accountId'];
    if (rawAccountId !== undefined && !(typeof rawAccountId === 'string' && LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(rawAccountId))) {
      next(ServiceValidationError.forField('accountId', 'The LinkedIn ad account must be a numeric account id.', context));
      return;
    }
    const accountId = rawAccountId === undefined ? undefined : String(rawAccountId);
    try {
      await this.requireLinkedInAudienceAccess(req, projectSlug, operation, 'the LinkedIn audience read');
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true, accountNamed: accountId !== undefined });
      const payload = await this.campaignServiceClient.listLinkedInAudiences(req, projectSlug, accountId);
      // `audiences` is required upstream; reading its absence as an empty list would say the account has none.
      if (!Array.isArray(payload?.audiences)) {
        throw new MicroserviceError('campaign-service returned an unreadable LinkedIn audience read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: LinkedInAudiencesResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        audiences: linkedInAudienceSegments(payload.audiences),
      };
      logger.success(req, operation, startTime, { count: result.audiences.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The conversion rules on the LinkedIn ad account a create for this project uses, for the Implement tab's conversion
   * picker (#5764 row 4), camel-cased: only enabled rules whose id a create accepts (`linkedInConversionRules`). Conversion
   * rules belong to the shared ad account, so it is answered on `global_marketing_ops` on the project, as
   * `getLinkedInAudiences` is, behind its own `requireLinkedInConversionsAccess`. 404 while a create cannot carry
   * `conversions`. Optional `?accountId=` names the ad account the create will use; the answer's `accountId` says which.
   */
  public async getLinkedInConversions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_conversions';
    if (!canSetLinkedInConversions()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const context = { operation, service: 'campaign_controller', path: req.path };
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(ServiceValidationError.forField('project', 'A project is required to read LinkedIn conversion rules.', context));
      return;
    }
    const rawAccountId = req.query['accountId'];
    if (rawAccountId !== undefined && !(typeof rawAccountId === 'string' && LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(rawAccountId))) {
      next(ServiceValidationError.forField('accountId', 'The LinkedIn ad account must be a numeric account id.', context));
      return;
    }
    const accountId = rawAccountId === undefined ? undefined : String(rawAccountId);
    try {
      await this.requireLinkedInAudienceAccess(req, projectSlug, operation, 'the LinkedIn conversion rule read', 'conversions');
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true, accountNamed: accountId !== undefined });
      const payload = await this.campaignServiceClient.listLinkedInConversions(req, projectSlug, accountId);
      // `conversions` is required upstream; reading its absence as an empty list would say the account has none.
      if (!Array.isArray(payload?.conversions)) {
        throw new MicroserviceError('campaign-service returned an unreadable LinkedIn conversion rule read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: LinkedInConversionsResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        conversions: linkedInConversionRules(payload.conversions),
      };
      logger.success(req, operation, startTime, { count: result.conversions.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The Lead Gen Forms on the LinkedIn ad account a create for this project uses, for the Implement tab's form picker
   * (campaign-service#664), camel-cased: only unarchived forms whose id a create accepts (`linkedInLeadForms`). A form
   * belongs to the shared ad account, so it is answered on `global_marketing_ops` on the project, as
   * `getLinkedInConversions` is, behind its own `requireLinkedInLeadFormsAccess`. 404 while a create cannot be lead gen.
   * Optional `?accountId=` names the ad account the create will use; the answer's `accountId` says which.
   */
  public async getLinkedInLeadForms(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'linkedin_lead_forms';
    if (!canSetLinkedInLeadGen()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const context = { operation, service: 'campaign_controller', path: req.path };
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(ServiceValidationError.forField('project', 'A project is required to read LinkedIn lead gen forms.', context));
      return;
    }
    const rawAccountId = req.query['accountId'];
    if (rawAccountId !== undefined && !(typeof rawAccountId === 'string' && LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(rawAccountId))) {
      next(ServiceValidationError.forField('accountId', 'The LinkedIn ad account must be a numeric account id.', context));
      return;
    }
    const accountId = rawAccountId === undefined ? undefined : String(rawAccountId);
    try {
      await this.requireLinkedInAudienceAccess(req, projectSlug, operation, 'the LinkedIn lead form read', 'leadForms');
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true, accountNamed: accountId !== undefined });
      const payload = await this.campaignServiceClient.listLinkedInLeadForms(req, projectSlug, accountId);
      // `forms` is required upstream; reading its absence as an empty list would say the account has none.
      if (!Array.isArray(payload?.forms)) {
        throw new MicroserviceError('campaign-service returned an unreadable LinkedIn lead form read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: LinkedInLeadFormsResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        forms: linkedInLeadForms(payload.forms),
      };
      logger.success(req, operation, startTime, { count: result.forms.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Meta's estimate of the audience the `metaConfig` in the body would target (#8105), asked before anything is created.
   * 404 while it is off (`canEstimateMetaAudience`). The fields of `META_AUDIENCE_ESTIMATE_REQUEST_KEYS` are held to the
   * create's own checks, 403s for the shared ad account's audiences, lead forms, block lists, custom conversions and website
   * leads pixel included, and built as a create builds them. What a create also judges by its bidding, format, cost goal or
   * button is left to the create. Only what decides the audience is then sent (`metaAudienceEstimateToSend`). campaign-service's own
   * 4xx pass through, and an answer without a readable size is a 502, never a 0.
   */
  public async estimateMetaAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_audience_estimate';
    if (!canEstimateMetaAudience()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
    try {
      const raw: unknown = (req.body as { metaConfig?: unknown } | undefined)?.metaConfig;
      const refusal = metaAudienceEstimateRefusal(raw);
      if (refusal !== null) {
        throw ServiceValidationError.forField(refusal.field, refusal.message, { operation, service: 'campaign_controller' });
      }
      this.refuseMetaKeyVariant(raw, operation);
      const body: MetaConfigBody = { metaConfig: metaAudienceEstimateConfig(raw as object) };
      const targeting = await this.metaTargetingToForward(req, projectSlug, body, operation);
      const adOptions = this.metaAdOptionsToForward(body, operation);
      await this.requireMetaWebsiteLeadsAccess(req, projectSlug, body, operation);
      const leadFormId = await this.metaLeadFormToForward(req, projectSlug, body, operation);
      const controls = await this.metaCreateControlsToForward(req, projectSlug, body, operation);
      const config = metaAudienceEstimateToSend(this.buildMetaConfig(body, targeting, adOptions, leadFormId, {}, null, controls) ?? {});
      const estimate = metaAudienceEstimateFromPayload(await this.campaignServiceClient.estimateMetaAudience(req, projectSlug, config));
      if (estimate === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta audience estimate.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { status: estimate.status });
      res.json(estimate);
    } catch (error) {
      next(error);
    }
  }

  /**
   * One page of Meta's targeting taxonomy for the Implement tab's detailed targeting (#5904 rows 4 and 6), camel-cased:
   * interests, behaviors, job titles, languages (`locale`) or regions and cities (`location`) matching `?query=`,
   * through campaign-service's `search-meta-targeting-options` (linuxfoundation/lfx-v2-campaign-service#612, #671).
   * 404 unless some list it fills can be sent. Meta taxonomy, so `requireCampaignManager` is the gate, as upstream's.
   * Each kind answers only while the flag of the list it fills is on (`canSearchMetaTargetingType`). The kind and query are checked here first, so a bad one
   * costs no upstream call. An upstream 503 (a Meta throttle or failure, which campaign-service does not retry)
   * answers a "try again" 503 that keeps the original error; a failure to reach campaign-service at all is left
   * as it is.
   */
  public async searchMetaTargetingOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_targeting_search';
    if (!canSearchMetaTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'A project is required to search Meta targeting.', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const type = req.query['type'];
    const queryRefusal = metaTargetingQueryRefusal(type, req.query['query']);
    if (queryRefusal !== null || !isMetaTargetingSearchType(type)) {
      next(
        ServiceValidationError.forField(isMetaTargetingSearchType(type) ? 'query' : 'type', queryRefusal ?? 'Unknown search type.', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // Each kind answers only while the list it fills can be sent, so the search never offers an option a create would refuse.
    if (!canSearchMetaTargetingType(type)) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const query = String(req.query['query']).trim();
    // This handler does not log the query text (only its kind); the request logger records the URL as for every route.
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, type });
    try {
      const payload = await this.campaignServiceClient.searchMetaTargetingOptions(req, projectSlug, type, query);
      // `options` is required upstream; reading its absence as an empty list would say nothing matched.
      if (!Array.isArray(payload?.options)) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta targeting search.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      // Ids a create would refuse, and locations that are neither a region nor a city, are dropped; see `metaTargetingSearchOptions`.
      const result: MetaTargetingSearchResult = { type, options: metaTargetingSearchOptions(type, payload.options) };
      logger.success(req, operation, startTime, { count: result.options.length, type });
      res.json(result);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 503 && error.transportFailure !== true) {
        next(
          new MicroserviceError(META_TARGETING_SEARCH_BUSY_MESSAGE, 503, 'META_TARGETING_SEARCH_UNAVAILABLE', {
            operation,
            service: 'campaign_controller',
            clientMessage: META_TARGETING_SEARCH_BUSY_MESSAGE,
            originalError: error,
          })
        );
        return;
      }
      next(error);
    }
  }

  /**
   * Reddit's targeting taxonomy for the Implement tab's Reddit pickers (D24): regions, cities and DMAs in `?country=`
   * (`type=location`) or interests (`type=interest`) matching `?query=`, through campaign-service's
   * `search-reddit-ads-targeting` (linuxfoundation/lfx-v2-campaign-service#875). 404 unless the search is on and the
   * list the kind fills can be sent (`canSearchRedditTargetingType`). Reddit's own taxonomy, so upstream's
   * `campaign_manager` is the gate. The kind, country and query are checked here first, so a bad one costs no upstream
   * call, and the query is never logged or repeated in an error. An upstream 503 (a Reddit throttle or failure) answers a
   * "try again" 503 that keeps the original error; a failure to reach campaign-service at all is left as it is.
   */
  public async searchRedditTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'reddit_targeting_search';
    if (!canSearchRedditTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'A project is required to search Reddit targeting.', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const type = req.query['type'];
    const country = req.query['country'];
    const refusal = redditTargetingSearchRefusal(type, country, req.query['query']);
    if (refusal !== null || !isRedditTargetingSearchType(type)) {
      let field = 'query';
      if (!isRedditTargetingSearchType(type)) field = 'type';
      else if (refusal?.includes('country')) field = 'country';
      next(
        ServiceValidationError.forField(field, refusal ?? 'Unknown search type.', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // Each kind answers only while the list it fills can be sent, so the search never offers an option a create would refuse.
    if (!canSearchRedditTargetingType(type)) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const query = String(req.query['query']).trim();
    const searchCountry = type === 'location' ? String(country).trim().toUpperCase() : undefined;
    // The query text is never logged here (only its kind); the request logger records the URL as for every route.
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, type });
    try {
      const payload = await this.campaignServiceClient.searchRedditTargeting(req, projectSlug, type, query, searchCountry);
      // `options` is required upstream; reading its absence as an empty list would say nothing matched.
      if (!Array.isArray(payload?.options)) {
        throw new MicroserviceError('campaign-service returned an unreadable Reddit targeting search.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const result: RedditTargetingSearchResult = { type, options: redditTargetingSearchOptions(type, payload.options), truncated: payload.truncated === true };
      logger.success(req, operation, startTime, { count: result.options.length, type });
      res.json(result);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 503 && error.transportFailure !== true) {
        next(
          new MicroserviceError(REDDIT_TARGETING_SEARCH_BUSY_MESSAGE, 503, 'REDDIT_TARGETING_SEARCH_UNAVAILABLE', {
            operation,
            service: 'campaign_controller',
            clientMessage: REDDIT_TARGETING_SEARCH_BUSY_MESSAGE,
            originalError: error,
          })
        );
        return;
      }
      next(error);
    }
  }

  /**
   * The custom audiences on the Meta ad account a create for this project uses, for the Implement tab's
   * Meta audience targeting (#5905), camel-cased. The ad account is shared by every foundation, so it is
   * answered on the relation campaign-service checks first: `global_marketing_ops` on the project
   * (linuxfoundation/lfx-v2-campaign-service#550) — a coded 403 when refused, a coded 503 when the check
   * cannot be made, both before any upstream call. Registered ahead of the blanket `requireCampaignManager`,
   * behind its own `requireMetaCustomAudiencesAccess`, as the Google pickers are (#5239). 404 while Meta
   * audience targeting is off. Optional `?q=` (1–100 characters, not blank) filters by name upstream.
   */
  public async getMetaCustomAudiences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'meta_custom_audiences';
    if (!canSetMetaAudienceTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const rawQ = req.query['q'];
    const q = typeof rawQ === 'string' ? rawQ.trim() : undefined;
    if (rawQ !== undefined && (q === undefined || q === '' || q.length > 100)) {
      next(ServiceValidationError.forField('q', 'Search with 1 to 100 characters.', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the Meta custom audience read');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(META_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: META_CUSTOM_AUDIENCES_RESTRICTED_CODE,
            })
          : new MicroserviceError(META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE, 503, META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_CODE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              clientMessage: META_CUSTOM_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
            })
      );
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, searched: q !== undefined });

    try {
      const payload = await this.campaignServiceClient.listMetaCustomAudiences(req, projectSlug, q);
      // `audiences` is required upstream; reading its absence as an empty list would say the account has
      // none, so an unreadable body fails the read and the tab falls back to typed ids.
      if (!Array.isArray(payload?.audiences)) {
        throw new MicroserviceError('campaign-service returned an unreadable Meta custom audience read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
      const result: MetaCustomAudiencesResult = {
        accountId: typeof payload.account_id === 'string' ? payload.account_id : '',
        // A row whose id is not the canonical numeric id `targeting.customAudiences` accepts cannot be
        // sent, so it is dropped rather than offered; a repeated id is offered once.
        audiences: payload.audiences
          .filter((a, i, all) => typeof a?.id === 'string' && META_CUSTOM_AUDIENCE_ID_PATTERN.test(a.id) && all.findIndex((other) => other?.id === a.id) === i)
          .map((a) => ({
            id: a.id,
            name: typeof a.name === 'string' && a.name.trim() !== '' ? a.name : a.id,
            subtype: typeof a.subtype === 'string' ? a.subtype : '',
            description: typeof a.description === 'string' && a.description.trim() !== '' ? a.description : null,
            approximateCountLowerBound: count(a.approximate_count_lower_bound),
            approximateCountUpperBound: count(a.approximate_count_upper_bound),
          })),
        truncated: payload.truncated === true,
      };
      logger.success(req, operation, startTime, { count: result.audiences.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The custom audiences on the Reddit ad account a create for this project uses, for the Implement tab's Reddit audience
   * picker (#6108 row 1), camel-cased (`redditCustomAudiencesFromPayload`). The ad account is shared by every foundation,
   * so it is answered on the relation campaign-service checks first: `global_marketing_ops` on the project
   * (linuxfoundation/lfx-v2-campaign-service#549) — a coded 403 when refused, a coded 503 when the check cannot be made,
   * both before any upstream call. Registered ahead of the blanket `requireCampaignManager`, behind its own
   * `requireRedditCustomAudiencesAccess`, as the Meta picker is. 404 while Reddit custom audiences are off
   * (`canSetRedditCustomAudiences`). Optional `?q=` (1–100 characters, not blank) filters by name here, since
   * campaign-service takes no search; an unreadable answer is a 502, never an empty list.
   */
  public async getRedditCustomAudiences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'reddit_custom_audiences';
    if (!canSetRedditCustomAudiences()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const query = redditCustomAudienceQuery(req.query['q']);
    if (!query.valid) {
      next(ServiceValidationError.forField('q', 'Search with 1 to 100 characters.', { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Reddit custom audience read', REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true, searched: query.q !== undefined });
      const result: RedditCustomAudiencesResult | null = redditCustomAudiencesFromPayload(
        await this.campaignServiceClient.listRedditCustomAudiences(req, projectSlug),
        query.q
      );
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Reddit custom audience read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.audiences.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Creates a Reddit retargeting audience on the ad account a create for this project uses, for "Create audience" beside
   * the Reddit custom-audience picker (#7567), through campaign-service's `create-reddit-ads-retargeting-audience`
   * (linuxfoundation/lfx-v2-campaign-service#951). 404 while it is off (`canCreateRedditRetargetingAudience`). The body is
   * checked first by `redditRetargetingAudienceCheck`, campaign-service's own rules, as a 400 naming the field. The audience
   * lands on the ad account every foundation shares, so the caller needs `global_marketing_ops` on the project, as
   * campaign-service's gateway requires: a coded 403 when refused, a coded 503 when the check cannot be made, both before
   * anything is sent. Registered ahead of the blanket `requireCampaignManager`, behind `requireRedditCustomAudiencesAccess`.
   * Sent once, never retried; campaign-service's answers pass through as they came (its 400s are definite refusals, its
   * 503 says the audience may exist). A 201 this side cannot read is a 502, never a success: the audience may exist.
   */
  public async createRedditRetargetingAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'create_reddit_retargeting_audience';
    if (!canCreateRedditRetargetingAudience()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const checked = redditRetargetingAudienceCheck(req.body);
    if (checked.request === null) {
      next(ServiceValidationError.forField(checked.field, checked.error, { operation, service: 'campaign_controller', path: req.path }));
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Reddit retargeting audience create', REDDIT_CUSTOM_AUDIENCES_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true, type: checked.request.type });
      const result: RedditRetargetingAudienceResult | null = redditRetargetingAudienceFromPayload(
        await this.campaignServiceClient.createRedditRetargetingAudience(req, projectSlug, redditRetargetingAudienceCreatePayload(checked.request))
      );
      if (result === null) {
        throw new MicroserviceError(
          'campaign-service answered the Reddit audience create with an unreadable audience; it may have been created.',
          502,
          'BAD_GATEWAY',
          {
            operation,
            service: 'campaign_controller',
          }
        );
      }
      logger.success(req, operation, startTime, { audienceId: result.id, type: result.type });
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The conversion pixels on the Reddit ad account a create for this project uses, for a picker that fills
   * `redditConfig.conversionPixelId` (#6108 row 5), camel-cased (`redditPixelsFromPayload`). The ad account is shared by
   * every foundation, so it is answered on the relation campaign-service's gateway checks first: `global_marketing_ops`
   * on the project (linuxfoundation/lfx-v2-campaign-service#549) — a coded 403 when refused, a coded 503 when the check
   * cannot be made, both before any upstream call. Registered ahead of the blanket `requireCampaignManager`, behind its
   * own `requireRedditPixelsAccess`, as the custom-audience picker is. 404 while the pixel list is off
   * (`canListRedditPixels`). campaign-service's own 404 (no connection) and 503 (Reddit's answer cannot be trusted) pass
   * through; an unreadable answer is a 502, never an empty list.
   */
  public async getRedditPixels(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'reddit_pixels';
    if (!canListRedditPixels()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    try {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Reddit pixel read', REDDIT_PIXELS_ACCESS_ERRORS);
      const startTime = logger.startOperation(req, operation, { viaCampaignService: true });
      const result: RedditPixelsResult | null = redditPixelsFromPayload(await this.campaignServiceClient.listRedditPixels(req, projectSlug));
      if (result === null) {
        throw new MicroserviceError('campaign-service returned an unreadable Reddit pixel read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      logger.success(req, operation, startTime, { count: result.pixelCount, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * One kind of audience resource on the Google Ads account a create for this project uses, camel-cased.
   * `?type=` picks it (`GOOGLE_ADS_AUDIENCE_READ_TYPES`): `audience`, the default, for the Demand Gen
   * audience picker (#5244) and the Performance Max audience signal picker (#5262), the enabled,
   * account-scoped Audience resources `demandGenAudience`, a group's `audience` and
   * `performanceMaxAudienceSignal` take; `custom_audience`, `custom_interest`, `user_interest` or
   * `combined_audience` for the Display audience pickers (#5262, #7603), the kinds `customAudiences`,
   * `customAffinities`, `userInterests` and `combinedAudiences` take.
   * `?q=` is passed on trimmed, and left out when blank: campaign-service keeps entries whose name contains
   * it, which is how the user interest taxonomy, larger than its 500-entry cap, is searched. Any other
   * type, or a `q` over 100 characters, is a 400 before any upstream call.
   * The list names every foundation's audiences on the shared LF account, so it is answered on the
   * relation campaign-service checks before it serves it and before it creates with one:
   * `global_marketing_ops` on the project the request names (linuxfoundation/lfx-v2-campaign-service#504,
   * #501). A refusal is a coded 403; a check that cannot be made is a coded 503, never an admission; both
   * come before any upstream call. With marketing FGA on, this check is the route's whole gate: the route
   * is registered ahead of the blanket `requireCampaignManager`, behind its own
   * `requireGoogleAudiencesAccess`, for the same reason as the conversion-action list's (#5239). Answers
   * 404, as if it were not mounted, while the campaign-service create road (`canCreateWithGoogleCriteria`),
   * the only road that sends a Demand Gen audience or a Performance Max audience signal, is off.
   */
  public async getGoogleAdsAudiences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_audiences';
    if (!canCreateWithGoogleCriteria()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the Audience read');
    if (access !== 'granted') {
      next(
        access === 'denied'
          ? new AuthorizationError(GOOGLE_AUDIENCES_RESTRICTED_MESSAGE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              code: GOOGLE_AUDIENCES_RESTRICTED_CODE,
            })
          : new MicroserviceError(GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE, 503, GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_CODE, {
              operation,
              service: 'campaign_controller',
              path: req.path,
              clientMessage: GOOGLE_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
            })
      );
      return;
    }
    const rawType = req.query['type'];
    let type: GoogleAdsAudienceReadType | null = 'audience';
    if (rawType !== undefined) {
      type = (GOOGLE_ADS_AUDIENCE_READ_TYPES as readonly unknown[]).includes(rawType) ? (rawType as GoogleAdsAudienceReadType) : null;
    }
    if (type === null) {
      next(
        ServiceValidationError.forField('type', `type must be one of ${GOOGLE_ADS_AUDIENCE_READ_TYPES.join(', ')}`, {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const rawQuery = req.query['q'];
    if (rawQuery !== undefined && (typeof rawQuery !== 'string' || rawQuery.trim().length > GOOGLE_ADS_AUDIENCE_QUERY_MAX_LENGTH)) {
      next(
        ServiceValidationError.forField('q', `q must be one string of at most ${GOOGLE_ADS_AUDIENCE_QUERY_MAX_LENGTH} characters`, {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const query = typeof rawQuery === 'string' && rawQuery.trim() !== '' ? rawQuery.trim() : undefined;
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, type });

    try {
      const payload = await this.campaignServiceClient.listGoogleAdsAudiences(req, projectSlug, type, query);
      // `audiences` is required upstream; reading its absence as an empty list would say the account has
      // none, so an unreadable body fails the read.
      if (!Array.isArray(payload?.audiences)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads Audience read.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const accountId = typeof payload.account_id === 'string' ? payload.account_id : '';
      // A row the create would refuse is dropped rather than offered: a resource name that is not a
      // `customers/<id>/<collection>/<id>` of the type's own collection with a canonical id, or that names
      // another customer than the account the list was read from (`validateDemandGenAudienceField`,
      // `validateDisplayAudienceList`). A repeated resource name is offered once, since the picker keys
      // its rows by it.
      const collection = GOOGLE_ADS_AUDIENCE_READ_COLLECTIONS[type];
      const usable = (resourceName: unknown): resourceName is string => {
        if (typeof resourceName !== 'string') return false;
        const parts = resourceName.split('/');
        return (
          parts.length === 4 &&
          parts[0] === 'customers' &&
          parts[1] === accountId &&
          /^[0-9]+$/.test(parts[1]) &&
          parts[2] === collection &&
          isCanonicalGoogleAdsResourceId(parts[3])
        );
      };
      const result: GoogleAdsAudiencesResult = {
        accountId,
        audiences: payload.audiences
          .filter((a, i, all) => usable(a?.resource_name) && all.findIndex((other) => other?.resource_name === a.resource_name) === i)
          .map((a) => ({
            resourceName: a.resource_name,
            id: typeof a.id === 'string' ? a.id : '',
            name: typeof a.name === 'string' && a.name.trim() !== '' ? a.name : a.resource_name,
            description: typeof a.description === 'string' && a.description.trim() !== '' ? a.description : null,
          })),
        truncated: payload.truncated === true,
      };
      logger.success(req, operation, startTime, { count: result.audiences.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Whether this deployment can create X campaigns at all (`canCreateTwitter`), with no brief.
   *
   * The Plan picker needs the answer BEFORE a brief exists: `CampaignListResult.twitterCreateEnabled`
   * rides on a brief's campaign list, so a fresh Plan page would keep X "Coming soon" until a brief
   * without X had been saved. The answer is deployment-wide — flags only, no project or brief —
   * which is why it can be read up front. Answered as `{ enabled }` and never refused.
   */
  public getTwitterCreateCapability(_req: Request, res: Response): void {
    const result: TwitterCreateCapability = { enabled: canCreateTwitter() };
    res.json(result);
  }

  /**
   * Which X ad account an X create will use, and the accounts the credential reaches (LFXV2-3319):
   * campaign-service's `list-twitter-ads-accounts` beside the project's own X connection.
   *
   * `twitterConfig` names no account — the create runs under the connection's bound `account_id` and
   * is refused with `ErrAccountNotSelected` when it is empty — so the Implement tab shows this rather
   * than offering a choice the request could not carry.
   *
   * Root-only, as the Google Ads accounts route is and for the same reason: campaign-service resolves
   * a project with no X connection of its own to the LF system credential, so the list is then every
   * account the LF can reach. Gated on `canCreateTwitter` (404 while X creation is off, as if it were
   * not mounted): the read exists for the create flow only.
   */
  public async getTwitterAdsAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'twitter_ads_accounts';
    if (!canCreateTwitter()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    if (!(await this.requireSharedAccountMonitorAccess(req, next, operation, 'X Ads'))) {
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      // A sentinel of its own, not `null`: the API client answers `null` for an empty success, which
      // must still fail the 502 check below rather than read as a refusal.
      const refused = Symbol('refused');
      const [payload, connection] = await Promise.all([
        // Both reads sit behind campaign-service's `campaign_manager` rule, so a ROOT writer without the
        // project's role is refused on both (#4837). The list's 403 is caught to `refused` rather than
        // failing the whole read, so the answer is the connection's `forbidden` — named as the missing
        // role on the tab — not an HTTP 403 the tab would read as the shared-account restriction.
        this.campaignServiceClient.listTwitterAdsAccounts(req, projectSlug).catch((error: unknown) => {
          if (error instanceof MicroserviceError && !error.transportFailure && error.statusCode === 403) return refused;
          throw error;
        }),
        this.readMonitorConnection(req, projectSlug, 'twitter-ads'),
      ]);
      // `refused` is the only symbol the list read can settle with; `typeof` is what narrows the union.
      if (typeof payload === 'symbol') {
        const forbiddenResult: TwitterAdsAccountsResult = { accounts: [], connection: { state: 'forbidden', accountId: null, label: null } };
        logger.success(req, operation, startTime, { count: 0, connection: 'forbidden' });
        res.json(forbiddenResult);
        return;
      }
      // `accounts` is required upstream; reading its absence as an empty list would say the
      // credential reaches nothing, so an unreadable body fails the read instead.
      if (!Array.isArray(payload?.accounts)) {
        throw new MicroserviceError('campaign-service returned an unreadable X Ads account list.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      const accounts: TwitterAdsAccountOption[] = payload.accounts
        .filter((a) => typeof a?.id === 'string' && a.id !== '')
        .map((a) => ({ key: a.id, label: typeof a.label === 'string' && a.label.trim() !== '' ? a.label : a.id }));
      const result: TwitterAdsAccountsResult = { accounts, connection };
      logger.success(req, operation, startTime, { count: accounts.length, connection: connection.state });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Search Google's geo target table for the Implement tab's location picker, proxied to
   * campaign-service's `suggest-google-ads-geo-targets` (linuxfoundation/lfx-v2-campaign-service#411)
   * and answered in this app's camelCase vocabulary.
   *
   * Behind `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_SEARCH` and the create cutover
   * (`canSearchGoogleGeoTargets`): off, the route answers 404 as if it were not mounted, the gating
   * the Google accounts route uses, because an older campaign-service has no suggest route to call.
   *
   * NOT root-only, unlike the accounts route beside it: the geo target table is Google's public
   * location data, not anything an ad account holds, so the LF system credential upstream falls back
   * to exposes nothing about any foundation. The router's `requireCampaignManager` still applies.
   *
   * Every parameter is checked against upstream's own bounds first, so a malformed search is a named
   * 400 here rather than a Goa validation error from campaign-service.
   */
  public async searchGoogleAdsGeoTargets(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'google_ads_geo_target_search';
    if (!canSearchGoogleGeoTargets()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const refuse = (field: string, message: string): void =>
      next(ServiceValidationError.forField(field, message, { operation, service: 'campaign_controller', path: req.path }));

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      refuse('project', 'A project is required to search Google Ads locations.');
      return;
    }
    const q = typeof req.query['q'] === 'string' ? googleAdsTrimSpace(req.query['q']) : '';
    if (q === '' || [...q].length > GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxQueryLength) {
      refuse('q', `Enter a place name or postal code of 1 to ${GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxQueryLength} characters.`);
      return;
    }

    const rawCountry = req.query['countryCode'];
    let countryCode: string | undefined;
    if (rawCountry !== undefined && rawCountry !== '') {
      if (typeof rawCountry !== 'string' || !GOOGLE_ADS_GEO_SEARCH_COUNTRY_PATTERN.test(rawCountry.trim())) {
        refuse('countryCode', 'A country to search within must be a two-letter ISO country code.');
        return;
      }
      countryCode = rawCountry.trim().toUpperCase();
    }

    // Repeated `?targetTypes=` arrives as an array and a single one as a string; anything else
    // (an object from `targetTypes[a]=…`) is refused rather than read as "no filter".
    const rawTypes = req.query['targetTypes'];
    let typeList: unknown[] = [];
    if (Array.isArray(rawTypes)) typeList = rawTypes;
    else if (rawTypes !== undefined) typeList = [rawTypes];
    if (!typeList.every((t): t is string => typeof t === 'string')) {
      refuse('targetTypes', 'Location types must be a list of type names.');
      return;
    }
    const targetTypes = typeList.map((t) => t.trim()).filter((t) => t !== '');
    if (targetTypes.length > GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxTargetTypes) {
      refuse('targetTypes', `At most ${GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxTargetTypes} location types can be searched at once.`);
      return;
    }
    if (targetTypes.some((t) => t.length > GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxTargetTypeLength || !/[A-Za-z0-9]/.test(t))) {
      refuse(
        'targetTypes',
        `Each location type must be a name of at most ${GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxTargetTypeLength} characters, such as Postal Code.`
      );
      return;
    }

    const rawLimit = req.query['limit'];
    let limit: number | undefined;
    if (rawLimit !== undefined && rawLimit !== '') {
      const parsed = typeof rawLimit === 'string' && /^\d+$/.test(rawLimit) ? Number(rawLimit) : NaN;
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxLimit) {
        refuse('limit', `The number of locations to return must be from 1 to ${GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxLimit}.`);
        return;
      }
      limit = parsed;
    }

    const startTime = logger.startOperation(req, operation, { viaCampaignService: true, hasCountry: countryCode !== undefined, typeCount: targetTypes.length });
    try {
      const payload = await this.campaignServiceClient.suggestGoogleAdsGeoTargets(req, projectSlug, {
        q,
        ...(countryCode ? { country_code: countryCode } : {}),
        ...(targetTypes.length > 0 ? { target_types: targetTypes } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      // `suggestions` is required upstream; reading its absence as an empty list would say nothing
      // matched, so an unreadable body fails the search instead — the accounts route's rule.
      if (!Array.isArray(payload?.suggestions)) {
        throw new MicroserviceError('campaign-service returned an unreadable Google Ads location list.', 502, 'BAD_GATEWAY', {
          operation,
          service: 'campaign_controller',
        });
      }
      // A row whose id is not the shape `geoTargets` accepts cannot be added to a campaign, so it is
      // dropped rather than offered. Upstream patterns the field the same way; this is the belt.
      const suggestions: GoogleAdsGeoTargetSuggestion[] = payload.suggestions
        .filter((s) => typeof s?.id === 'string' && GOOGLE_ADS_GEO_SUGGESTION_ID_PATTERN.test(s.id) && typeof s.name === 'string')
        .map((s) => ({
          id: s.id,
          name: s.name,
          canonicalName: typeof s.canonical_name === 'string' && s.canonical_name.trim() !== '' ? s.canonical_name : s.name,
          countryCode: typeof s.country_code === 'string' ? s.country_code : '',
          targetType: typeof s.target_type === 'string' ? s.target_type : '',
          status: typeof s.status === 'string' ? s.status : '',
          ...(typeof s.reach === 'number' && Number.isFinite(s.reach) ? { reach: s.reach } : {}),
        }));
      const result: GoogleAdsGeoTargetSearchResult = { suggestions, truncated: payload.truncated === true };
      logger.success(req, operation, startTime, { count: suggestions.length, truncated: result.truncated });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async getMetaMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rawDays = String(req.query['days'] ?? '30');
    const parsedDays = /^\d+$/.test(rawDays) ? Number(rawDays) : NaN;
    const days = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 7), 90) : 30;
    const rawKey = String(req.query['accountKey'] ?? '');

    // Meta's account is shared by every foundation, so both arms below are root-only.
    if (!(await this.requireSharedAccountMonitorAccess(req, next, 'meta_monitor', 'Meta Ads'))) {
      return;
    }

    // Cutover on: the connection's account, checked by shape — see the LinkedIn route.
    if (isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      // A legacy picker's account, picked on a pod with the flag OFF, is refused — see the LinkedIn route.
      if (this.refuseLegacyReadOnCutover(req, next, 'meta_monitor')) {
        return;
      }
      // No account: the panel reads through the LF system account (#5889), on LF's own Meta account.
      if (this.isMonitorAccountOmitted(req)) {
        await this.serveSystemAccountMonitor(req, res, next, {
          operation: 'meta_monitor',
          platformLabel: 'Meta Ads',
          provider: 'meta-ads',
          days,
          read: (projectSlug, accountId, scope) => this.campaignServiceClient.getMetaAdsAccountMonitor(req, projectSlug, accountId, days, scope),
          toResponse: (payload) =>
            toMetaMonitorResponse(
              payload,
              META_ACCOUNTS.find((a) => a.accountId === payload.account_id)?.label || payload.account_id,
              new Date().toISOString()
            ),
        });
        return;
      }
      const accountId = this.requireMonitorAccountId(req, next, 'meta_monitor', 'Meta Ads', META_ADS_MONITOR_ACCOUNT_ID_PATTERN);
      if (accountId === null) {
        return;
      }
      const label = META_ACCOUNTS.find((a) => a.accountId === accountId)?.label ?? accountId;
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation: 'meta_monitor',
        platformLabel: 'Meta Ads',
        days,
        accountId,
        read: (projectSlug, scope) => this.campaignServiceClient.getMetaAdsAccountMonitor(req, projectSlug, accountId, days, scope),
        toResponse: (payload) => toMetaMonitorResponse(payload, label, new Date().toISOString()),
      });
      return;
    }

    // Flag OFF here. A read whose account came from the connection path was picked on a pod with it
    // ON; serving it from the legacy path would swap or refuse that account, so it is refused instead.
    if (this.refuseCutoverMismatch(req, next, 'meta_monitor')) {
      return;
    }

    const account = rawKey ? META_ACCOUNTS.find((a) => a.accountId === rawKey) : META_ACCOUNTS[0];
    if (!account) {
      next(
        ServiceValidationError.forField('accountKey', 'Invalid Meta account key', {
          operation: 'meta_monitor',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    const accountId = account.accountId;

    const startTime = logger.startOperation(req, 'meta_monitor', { days, accountKey: rawKey });

    try {
      const data = await this.metaMetricsService.getMonitorData(req, accountId, days);
      logger.success(req, 'meta_monitor', startTime, { campaigns: data.campaigns.length });
      res.json(data);
    } catch (error) {
      logger.error(req, 'meta_monitor', startTime, error, { days, accountKey: rawKey });
      next(error);
    }
  }

  /**
   * Which account each connection-backed Monitor panel offers, from the project's OWN connections
   * (#2519), and whether the monitors are served by campaign-service at all.
   *
   * With `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` off this answers `viaCampaignService: false` and
   * reads nothing, and the tab keeps its legacy account lists — a 200, not the 404 the
   * campaign-service-only routes answer, because the tab must be able to tell "off" from "no
   * connection". On, it reads the five providers' connections in parallel. One provider's failure
   * is that provider's `unavailable` state, never the whole answer: the other panels still work.
   * LinkedIn, Reddit and Meta without an account bound of their own are `system_account` (#5889).
   */
  public async getMonitorConnections(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'monitor_connections';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      const off: CampaignMonitorConnections = { viaCampaignService: false, platforms: {} };
      res.json(off);
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const startTime = logger.startOperation(req, operation, { viaCampaignService: true });

    try {
      const entries = await Promise.all(
        (Object.entries(MONITOR_CONNECTION_PROVIDERS) as [MonitorConnectionPlatform, CampaignServiceMonitorProvider][]).map(
          async ([platform, provider]) =>
            [platform, this.withSystemAccountFallback(provider, await this.readMonitorConnection(req, projectSlug, provider))] as const
        )
      );
      const body: CampaignMonitorConnections = { viaCampaignService: true, platforms: Object.fromEntries(entries) };
      logger.success(req, operation, startTime, {
        states: Object.fromEntries(entries.map(([platform, account]) => [platform, account.state])),
      });
      res.json(body);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Microsoft Advertising account monitor, from campaign-service only (#2519).
   *
   * No legacy path exists, so with `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` off the route answers 404
   * as if it were not mounted. On, it maps campaign-service's `account-monitor` body onto
   * `ReportBackedMonitorResponse`: the Reddit/Meta row shape, plus the report-backed freshness
   * (`metricsAsOf`, `metricsPending`, `metricsWindow*`) a renderer needs to say how fresh the figures are.
   *
   * `accountKey` is the Microsoft account id itself — there is no LF allowlist for this platform —
   * so its shape is checked here, against the same pattern upstream enforces.
   */
  public async getMicrosoftMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.serveReportBackedMonitor(req, res, next, {
      operation: 'microsoft_monitor',
      platformLabel: 'Microsoft Ads',
      accountIdPattern: MICROSOFT_ADS_MONITOR_ACCOUNT_ID_PATTERN,
      read: (projectSlug, accountId, days, scope) => this.campaignServiceClient.getMicrosoftAdsAccountMonitor(req, projectSlug, accountId, days, scope),
    });
  }

  /**
   * X (Twitter) Ads account monitor, from campaign-service only (#2519). The Microsoft route's
   * sibling; additionally a 409 when the account cannot be monitored as it stands, with the
   * upstream `reason` forwarded as `upstreamCode`. Unlike Microsoft's, X's account is shared by
   * every foundation, so the read is root-only — refused before the flag-off 404 too.
   */
  public async getTwitterMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!(await this.requireSharedAccountMonitorAccess(req, next, 'twitter_monitor', 'X Ads'))) {
      return;
    }
    await this.serveReportBackedMonitor(req, res, next, {
      operation: 'twitter_monitor',
      platformLabel: 'X Ads',
      accountIdPattern: TWITTER_ADS_MONITOR_ACCOUNT_ID_PATTERN,
      read: (projectSlug, accountId, days, scope) => this.campaignServiceClient.getTwitterAdsAccountMonitor(req, projectSlug, accountId, days, scope),
    });
  }

  /**
   * HubSpot email monitor, from campaign-service only (#2519). PROJECT-scoped — there is no account
   * to pick — so it takes only `?project=` and `?days=`. Gated as the Microsoft route is, and mapped
   * onto `HubSpotEmailMonitorResponse`.
   */
  public async getHubSpotMonitor(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'hubspot_monitor';
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      if (!this.refuseCutoverMismatch(req, next, operation)) {
        next(this.monitorDisabledError(operation));
      }
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, operation);
    if (projectSlug === null) {
      return;
    }
    const days = this.parseMonitorDays(req);
    const startTime = logger.startOperation(req, operation, { days, viaCampaignService: true });

    try {
      const payload = await this.campaignServiceClient.getHubSpotAccountMonitor(req, projectSlug, days);
      const data = toHubSpotEmailMonitorResponse(payload, new Date().toISOString());
      logger.success(req, operation, startTime, {
        emails: data.emails.length,
        actionItems: data.actionItems.length,
        truncated: data.emailsTruncated,
      });
      res.json(data);
    } catch (error) {
      next(toAccountMonitorClientError(error, 'HubSpot', operation));
    }
  }

  public async updateCampaignStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const campaignId = req.params['campaignId'];

    if (!campaignId) {
      next(
        ServiceValidationError.forField('campaignId', 'campaignId route parameter is required', {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // Which backend owns this campaign is decided by the id's SHAPE, not by the flag alone. The
    // two id spaces are disjoint — campaign-service keys campaigns by UUID, the legacy per-platform
    // path by the ad platform's own numeric id — so no request can be claimed by both, and a
    // rolling deploy with mixed flag states cannot misroute one. See the flag's own doc.
    const viaCampaignService = isCampaignServiceJobId(campaignId);

    if (!viaCampaignService && !NUMERIC_ID_RE.test(campaignId)) {
      next(
        ServiceValidationError.forField('campaignId', 'campaignId must be a numeric string or a campaign UUID', {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }
    // A UUID can only be served by campaign-service. Refusing when the flag is off is deliberate:
    // the alternative is handing a UUID to the legacy `switch`, whose `default` arm throws a
    // platform error that names the wrong cause entirely. Say which capability is off instead.
    if (viaCampaignService && !isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceStatusToggle)) {
      next(
        // Filed under `campaignId` because that is the field that made this request unservable —
        // a UUID names a campaign only campaign-service can address. Lowercase to match every
        // sibling message in this handler.
        ServiceValidationError.forField('campaignId', 'campaign status changes are not enabled for this deployment', {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const body = req.body as Partial<CampaignStatusUpdateRequest>;

    // The allowlist is per-PATH because reach genuinely differs, and collapsing the two would be
    // wrong in both directions. The legacy path is a switch over meta/reddit whose default arm
    // throws, so widening it would turn a clear refusal into a confusing platform error;
    // keeping the campaign-service set at two would refuse Google Ads and LinkedIn, which this app
    // does offer. Note these are two different sets and must not be conflated: campaign-service
    // implements a toggle dispatcher for every paid platform upstream, while this set is the
    // shared TOGGLEABLE_CAMPAIGN_PLATFORMS (create-enabled plus adoptable) — so X is accepted for
    // its adopted campaigns although its create stays disabled. Deliberately not stated as a
    // count: the roster changes as platforms are enabled or become adoptable, and a number here
    // goes stale silently. HubSpot is in NEITHER set — an email send has no run state to pause.
    //
    // On the campaign-service path this check is a FAST REJECT, not the policy boundary, and the
    // distinction is load-bearing. `platform` is caller-supplied and never sent upstream — the
    // service loads the dispatcher from the campaign ROW — so a caller could label a Microsoft
    // campaign `google-ads` and pass here. What actually enforces the narrowing is the row check
    // after the toggle returns; this one exists to refuse an obviously-unsupported request before
    // spending a round trip. It is NOT the exclusion boundary -- that is `supportedPlatforms`
    // just below.
    const supportedPlatforms = viaCampaignService ? CAMPAIGN_SERVICE_STATUS_PLATFORMS : SUPPORTED_STATUS_PLATFORMS;
    if (!body.platform || !supportedPlatforms.has(body.platform)) {
      next(
        ServiceValidationError.forField('platform', `platform must be one of: ${[...supportedPlatforms].join(', ')}`, {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!body.status || !VALID_CAMPAIGN_TOGGLE_STATUSES.has(body.status as CampaignToggleStatus)) {
      next(
        ServiceValidationError.forField('status', 'status must be ACTIVE or PAUSED', {
          operation: 'campaign_status_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // campaign-service addresses a campaign by (project, brief, campaign) and requires If-Match,
    // so both are refused here rather than defaulted. There is nothing safe to default them TO:
    // a guessed brief id addresses a different route that 404s at the gateway, and an absent
    // If-Match is answered upstream with 428. Failing here names the missing field instead.
    let briefId = '';
    let etag = '';
    let projectSlug = '';
    if (viaCampaignService) {
      briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
      etag = typeof body.etag === 'string' ? body.etag.trim() : '';
      projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
      if (!projectSlug) {
        next(
          ServiceValidationError.forField('project', 'project is required', {
            operation: 'campaign_status_update',
            service: 'campaign_controller',
          })
        );
        return;
      }
      if (!briefId) {
        next(
          ServiceValidationError.forField('briefId', 'briefId is required to change a campaign-service campaign status', {
            operation: 'campaign_status_update',
            service: 'campaign_controller',
          })
        );
        return;
      }
      if (!etag) {
        next(
          ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', {
            operation: 'campaign_status_update',
            service: 'campaign_controller',
          })
        );
        return;
      }
    }

    const startTime = logger.startOperation(req, 'campaign_status_update', { campaignId, platform: body.platform, status: body.status });

    try {
      if (viaCampaignService) {
        const campaign = await this.campaignServiceClient.toggleCampaignStatus(req, {
          projectSlug,
          briefId,
          campaignId,
          status: body.status as CampaignToggleStatus,
          etag,
        });
        // Observed against the AUTHORITATIVE value. The pre-check above tested the caller's claim;
        // this reads the row campaign-service actually toggled, which is the only thing that
        // decides which dispatcher ran.
        //
        // Deliberately a LOG, not a refusal, and the reason is the ordering: by this point the
        // toggle HAS happened upstream — the ad platform moved — so an error here would tell the
        // caller nothing occurred, which is the false-absence failure this codebase keeps paying
        // for. Nor can it be moved earlier: the row's platform is not knowable until the toggle
        // returns it, because nothing in this BFF reads a campaign row (LFXV2-3099). So the honest
        // options are "log that it happened" or "read the row first", and the second needs an
        // endpoint that does not exist yet.
        //
        // What makes this acceptable rather than a hole: the platform label is cosmetic on this
        // path. It is never sent upstream, so it cannot cause the wrong dispatcher to run — the
        // worst a mislabelled request achieves is toggling a campaign the caller could already
        // toggle by naming it correctly. The response reports the ROW's platform below, so the
        // caller is not told their label was accepted.
        const rowPlatform = campaign.platform as CampaignPlatform | undefined;
        if (rowPlatform && !CAMPAIGN_SERVICE_STATUS_PLATFORMS.has(rowPlatform)) {
          logger.warning(req, 'campaign_status_update', 'toggled a campaign whose platform this app does not offer', {
            campaignId,
            requestedPlatform: body.platform,
            rowPlatform,
          });
        }

        // `previousStatus` is OMITTED, not inferred. The legacy path reports it as a fact — it
        // GETs the campaign before writing — so filling it here with "the opposite of what was
        // requested" would put a guess and an observation behind one field name. It would also be
        // wrong where it matters most: a `created_degraded` campaign is pausable, and its true
        // prior status is `created_degraded`, not ACTIVE. Absence is the honest answer, and the
        // caller already holds the row it read.
        //
        // `etag` and `serviceStatus` come from the ROW, and dropping them is not cosmetic. The
        // fresh etag is the only way a caller can chain pause→resume: its own validator went
        // stale the moment this toggle committed, and a stale If-Match is answered with 412. And
        // `newStatus` is an echo of the REQUEST, which the `created_degraded` case makes false —
        // pausing such a campaign pauses it upstream while deliberately leaving the row's status
        // unchanged, so echoing "PAUSED" would render a transition the service declined to
        // record. `serviceStatus` is what actually happened; `newStatus` is what was asked.
        const result: CampaignStatusUpdateResult = {
          // The ROW's platform, not the caller's. `platform` never reaches campaign-service — the
          // path is built from (project, brief, campaign) and the service resolves the platform
          // from the stored row — so echoing the request would let a caller who paused a Reddit
          // campaign while sending `google-ads` receive a 200 that agrees with them. Same class of
          // falsehood as the `serviceStatus` case below, in the field beside it.
          platform: (campaign.platform as CampaignPlatform) ?? body.platform,
          campaignId,
          newStatus: body.status as CampaignToggleStatus,
          success: true,
          etag: campaign.etag,
          serviceStatus: campaign.status,
        };
        logger.success(req, 'campaign_status_update', startTime, {
          campaignId,
          newStatus: result.newStatus,
          serviceStatus: result.serviceStatus,
          via: 'campaign-service',
        });
        res.json(result);
        return;
      }

      const result = await this.proxyService.updateCampaignStatus(req, campaignId, {
        platform: body.platform,
        status: body.status as CampaignToggleStatus,
        accountId: typeof body.accountId === 'string' ? body.accountId : undefined,
      });
      logger.success(req, 'campaign_status_update', startTime, { campaignId, newStatus: result.newStatus });
      res.json(result);
    } catch (error) {
      // A resume campaign-service refused (409) gets a message naming where an adopted campaign is
      // resumed, instead of a bare "try again". See `asResumeRefusal`.
      next(viaCampaignService && body.status === 'ACTIVE' ? asResumeRefusal(error, body.platform, 'campaign_status_update') : error);
    }
  }

  /**
   * Change a live LinkedIn, Reddit, Google Ads or Meta campaign's end date through campaign-service's `update-campaign-schedule`
   * (linuxfoundation/lfx-v2-campaign-service#877, LinkedIn brief row L20, #7462; Reddit, #903, #7515; Google Ads, #925,
   * #7548, which may also move a start that has not come: the optional `startDate`, refused here for any other platform
   * and shape-checked like the end; Meta, #979, #7952), for the Optimize tab.
   *
   * Validated like the bid change. The end date is refused here only when it is not a date
   * (`linkedInScheduleEndDateShapeRefusal`: a `YYYY-MM-DD` calendar date), as campaign-service refuses it before resolving
   * credentials. A past date is NOT refused here: campaign-service records an end the platform already holds without a
   * write, even once it has passed, which is how a retry repairs its record after an unconfirmed change, and it refuses
   * any other past date itself. Everything that depends on the campaign (its platform, its start, the lifetime
   * floor, an ended or adopted campaign, its own gate) is decided upstream, and its status and message reach the caller
   * unchanged through `apiErrorHandler`.
   *
   * GATES. The body's optional `platform` (`linkedin-ads` when absent, so a browser bundle that predates Reddit keeps
   * working) picks this app's flag: `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE`,
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE`, `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE` or
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE`, 404
   * while the picked one is off. That flag is a ROLLOUT gate
   * only: it decides which rows show the control and which requests this route forwards. It is not an enforcement
   * boundary, because the platform is the caller's claim (this BFF reads no campaign row) and is never sent upstream; a
   * request without `platform` reaches a Reddit row under the LinkedIn flag alone. The ENFORCING gate is
   * campaign-service's per-platform flag (`LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED`, `REDDIT_SCHEDULE_UPDATE_ENABLED`,
   * `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED`, `META_SCHEDULE_UPDATE_ENABLED`),
   * applied to the row's own platform, which answers 400 while it is off. A claim that does not match the row is logged
   * once the row comes back.
   */
  public async updateCampaignSchedule(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_schedule_update';
    if (!canUpdateLinkedInSchedule() && !canUpdateRedditSchedule() && !canUpdateGoogleSchedule() && !canUpdateMetaSchedule()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const campaignId = req.params['campaignId'];
    const context = { operation, service: 'campaign_controller' };

    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', { ...context, path: req.path }));
      return;
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(ServiceValidationError.forField('body', 'request body must be a JSON object', context));
      return;
    }

    const body = req.body as Partial<LinkedInScheduleUpdateRequest>;
    if (body.platform !== undefined && !isCampaignSchedulePlatform(body.platform)) {
      next(ServiceValidationError.forField('platform', `platform must be one of: ${Object.keys(CAMPAIGN_SCHEDULE_UPDATE_COPY).join(', ')}`, context));
      return;
    }
    const platform = body.platform ?? LINKEDIN_SCHEDULE_UPDATE_PLATFORM;
    // Each platform behind its own flag: no platform's flag opens another's.
    const platformEnabled = scheduleUpdateFlagFor(platform);
    if (!platformEnabled) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const endDateRefusal = linkedInScheduleEndDateShapeRefusal(body.endDate);
    if (endDateRefusal !== null) {
      next(ServiceValidationError.forField('endDate', endDateRefusal, context));
      return;
    }
    const endDate = (body.endDate as string).trim();
    // A start moves only on Google Ads (#7548); campaign-service would refuse it anyway, but say so before the write.
    let startDate: string | undefined;
    // Absent, empty or blank keeps the start.
    if (body.startDate !== undefined && !(typeof body.startDate === 'string' && body.startDate.trim() === '')) {
      if (platform !== GOOGLE_SCHEDULE_UPDATE_PLATFORM) {
        next(ServiceValidationError.forField('startDate', 'startDate can be changed for Google Ads campaigns only', context));
        return;
      }
      if (linkedInScheduleEndDateShapeRefusal(body.startDate) !== null) {
        next(ServiceValidationError.forField('startDate', GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE, context));
        return;
      }
      startDate = (body.startDate as string).trim();
    }

    // Refused rather than defaulted, as for the bid: a guessed brief addresses a route that 404s, and a missing
    // If-Match is a 428 upstream.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!projectSlug) {
      next(ServiceValidationError.forField('project', 'project is required', context));
      return;
    }
    if (!briefId) {
      next(ServiceValidationError.forField('briefId', 'briefId is required to change a campaign end date', context));
      return;
    }
    if (!etag) {
      next(ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', context));
      return;
    }
    // Same reason as the bid change: an etag fetch cannot send as a header would surface as an UNCONFIRMED write
    // although nothing left the BFF.
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(ServiceValidationError.forField('etag', 'etag must be a valid HTTP header value', context));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, endDate, startDate, platform });
    try {
      const campaign = await this.campaignServiceClient.updateCampaignSchedule(req, {
        projectSlug,
        briefId,
        campaignId,
        endDate,
        etag,
        platform,
        ...(startDate === undefined ? {} : { startDate }),
      });
      // A log, not a refusal: the platform already moved. See the docblock.
      if (campaign.platform && campaign.platform !== platform) {
        logger.warning(req, operation, 'changed the end date of a campaign whose platform differs from the one requested', {
          campaignId,
          requestedPlatform: platform,
          rowPlatform: campaign.platform,
        });
      }
      // `etag` and `serviceStatus` come from the ROW; `endDate` echoes the request, which the platform confirmed.
      const result: LinkedInScheduleUpdateResult = {
        campaignId,
        endDate,
        ...(startDate === undefined ? {} : { startDate }),
        etag: campaign.etag,
        serviceStatus: campaign.status,
      };
      logger.success(req, operation, startTime, { campaignId, endDate, startDate, platform });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Change a campaign's budget through campaign-service's `update-campaign-budget`, for the
   * Optimize tab.
   *
   * Only campaign-service can do this, so there is no legacy arm and no cutover flag. A campaign
   * is addressed by its campaign-service UUID alone. The checks below refuse what is malformed on
   * its face. Everything that depends on the campaign (platform support, the platform's own
   * minimum, shared budget, pacing mismatch, currency) is decided upstream, and its status and
   * message reach the caller unchanged through `apiErrorHandler`.
   */
  public async updateCampaignBudget(req: Request, res: Response, next: NextFunction): Promise<void> {
    const campaignId = req.params['campaignId'];

    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(
        ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const body = req.body as Partial<CampaignBudgetUpdateRequest>;

    // A real JSON number only. A numeric string is refused rather than coerced, and the value is
    // never rounded: it is in the ad account's own currency and goes upstream exactly as sent.
    // Upstream enforces the range and each platform's own minimum, and names the reason.
    if (typeof body.budget !== 'number' || !Number.isFinite(body.budget) || body.budget <= 0) {
      next(
        ServiceValidationError.forField('budget', 'budget must be a finite number greater than zero', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (typeof body.budgetType !== 'string' || !VALID_CAMPAIGN_BUDGET_TYPES.has(body.budgetType as CampaignBudgetType)) {
      next(
        ServiceValidationError.forField('budgetType', `budgetType must be one of: ${[...VALID_CAMPAIGN_BUDGET_TYPES].join(', ')}`, {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // The platform is a wording hint only (see `CampaignBudgetUpdateRequest.platform`), never sent
    // upstream. Optional, but a present value must be a known platform rather than silently ignored.
    if (body.platform !== undefined && !CAMPAIGN_PLATFORMS.some((p) => p.id === body.platform)) {
      next(
        ServiceValidationError.forField('platform', `platform must be one of: ${CAMPAIGN_PLATFORMS.map((p) => p.id).join(', ')}`, {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    // Refused rather than defaulted, for the same reasons as the status toggle: a guessed brief
    // addresses a route that 404s, and a missing If-Match is a 428 upstream.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!projectSlug) {
      next(
        ServiceValidationError.forField('project', 'project is required', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!briefId) {
      next(
        ServiceValidationError.forField('briefId', 'briefId is required to change a campaign budget', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!etag) {
      next(
        ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    // The etag becomes the If-Match header. One fetch cannot send (an internal CR/LF, a character
    // above U+00FF) is rejected before any network I/O, and would surface as an UNCONFIRMED budget
    // write although nothing left the BFF. Refused here as the malformed input it is.
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(
        ServiceValidationError.forField('etag', 'etag must be a valid HTTP header value', {
          operation: 'campaign_budget_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const budgetType = body.budgetType as CampaignBudgetType;
    const startTime = logger.startOperation(req, 'campaign_budget_update', { campaignId, briefId, budgetType });

    try {
      const campaign = await this.campaignServiceClient.updateCampaignBudget(req, {
        projectSlug,
        briefId,
        campaignId,
        budget: body.budget,
        budgetType,
        etag,
      });
      // `platform`, `etag` and `serviceStatus` come from the ROW. The fresh etag is what lets the
      // caller make a second change without a 412. `budget` and `budgetType` echo the request: the
      // amount requested, which the platform accepted; the platform may hold it rounded to its
      // smallest settable unit.
      const result: CampaignBudgetUpdateResult = {
        platform: this.knownCampaignPlatform(req, 'campaign_budget_update', campaign.platform),
        campaignId,
        budget: body.budget,
        budgetType,
        etag: campaign.etag,
        serviceStatus: campaign.status,
      };
      logger.success(req, 'campaign_budget_update', startTime, { campaignId, budgetType, platform: result.platform });
      res.json(result);
    } catch (error) {
      next(body.platform === 'twitter-ads' ? this.explainTwitterBudgetConflict(error) : error);
    }
  }

  /**
   * Change a campaign's manual max cost-per-click bid through campaign-service's
   * `update-campaign-bid`, for the Optimize tab.
   *
   * The budget change's sibling, validated the same way. Only campaign-service can do this, so a
   * campaign is addressed by its campaign-service UUID alone. Everything that depends on the
   * campaign (platform support, the bid strategy, a recorded ad group, the platform's own floor and
   * ceiling) is decided upstream, and its status and message reach the caller unchanged through
   * `apiErrorHandler`.
   */
  public async updateCampaignBid(req: Request, res: Response, next: NextFunction): Promise<void> {
    const campaignId = req.params['campaignId'];

    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(
        ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const body = req.body as Partial<CampaignBidUpdateRequest>;

    // A real JSON number only, never coerced or rounded: it is in the ad account's own currency
    // and goes upstream exactly as sent. Upstream enforces the range and each platform's own
    // floor and ceiling, and names the reason.
    if (typeof body.bid !== 'number' || !Number.isFinite(body.bid) || body.bid <= 0) {
      next(
        ServiceValidationError.forField('bid', 'bid must be a finite number greater than zero', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    // Optional, unlike budgetType: upstream defaults it to its only value. A value that IS sent
    // must be that value, so a typo is refused rather than silently replaced.
    if (body.bidType !== undefined && (typeof body.bidType !== 'string' || !VALID_CAMPAIGN_BID_TYPES.has(body.bidType as CampaignBidType))) {
      next(
        ServiceValidationError.forField('bidType', `bidType must be one of: ${[...VALID_CAMPAIGN_BID_TYPES].join(', ')}`, {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!projectSlug) {
      next(
        ServiceValidationError.forField('project', 'project is required', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!briefId) {
      next(
        ServiceValidationError.forField('briefId', 'briefId is required to change a campaign bid', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!etag) {
      next(
        ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }
    // Same reason as the budget change: an etag fetch cannot send as a header would surface as an
    // UNCONFIRMED bid write although nothing left the BFF.
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(
        ServiceValidationError.forField('etag', 'etag must be a valid HTTP header value', {
          operation: 'campaign_bid_update',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const bidType: CampaignBidType = (body.bidType as CampaignBidType | undefined) ?? DEFAULT_CAMPAIGN_BID_TYPE;
    const startTime = logger.startOperation(req, 'campaign_bid_update', { campaignId, briefId, bidType });

    try {
      const campaign = await this.campaignServiceClient.updateCampaignBid(req, {
        projectSlug,
        briefId,
        campaignId,
        bid: body.bid,
        bidType,
        etag,
      });
      // `platform`, `etag` and `serviceStatus` come from the ROW; `bid` and `bidType` echo the
      // request, which the platform accepted.
      const result: CampaignBidUpdateResult = {
        platform: this.knownCampaignPlatform(req, 'campaign_bid_update', campaign.platform),
        campaignId,
        bid: body.bid,
        bidType,
        etag: campaign.etag,
        serviceStatus: campaign.status,
      };
      logger.success(req, 'campaign_bid_update', startTime, { campaignId, bidType, platform: result.platform });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * A live LinkedIn campaign's targeting through campaign-service's `get-campaign-targeting` (lfx-v2-campaign-service#896),
   * for the Optimize panel to open on (#7505). Gated exactly as the update it prefills: 404 while this deployment cannot
   * send custom LinkedIn targeting. `?project=` the slug and `?briefId=` the brief UUID. campaign-service decides the rest
   * (marketing ops only, LinkedIn only, whether the read can be sent back) and its status and message pass through.
   */
  public async getCampaignTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_targeting_read';
    const context = { operation, service: 'campaign_controller', path: req.path };
    // `?platform=reddit-ads` reads a Reddit campaign (#7525) behind its own flag; absent, the LinkedIn read as before.
    // Each flag opens only its own platform, and the answer's shape is checked against the platform asked for below.
    const platformParam = req.query['platform'];
    if (platformParam !== undefined && platformParam !== REDDIT_TARGETING_UPDATE_PLATFORM) {
      next(ServiceValidationError.forField('platform', `platform must be ${REDDIT_TARGETING_UPDATE_PLATFORM} or absent`, context));
      return;
    }
    const reddit = platformParam === REDDIT_TARGETING_UPDATE_PLATFORM;
    if (reddit ? !canUpdateRedditTargeting() : !canSetLinkedInTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const campaignId = req.params['campaignId'];
    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', context));
      return;
    }
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof req.query['briefId'] === 'string' ? req.query['briefId'].trim() : '';
    if (!projectSlug) {
      next(ServiceValidationError.forField('project', 'project is required', context));
      return;
    }
    if (!isCampaignServiceJobId(briefId)) {
      next(ServiceValidationError.forField('briefId', "the brief UUID is required to read a campaign's targeting", context));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId });
    try {
      const read = await this.campaignServiceClient.getCampaignTargeting(req, { projectSlug, briefId, campaignId });
      // A Reddit row answers with `reddit_targeting`, a LinkedIn row without it: a read of the other platform's row is
      // refused, so the LinkedIn flag never opens a Reddit campaign's targeting and the Reddit flag never a LinkedIn one.
      if (('reddit_targeting' in read && read.reddit_targeting != null) !== reddit) {
        next(
          ServiceValidationError.forField('platform', reddit ? 'this campaign is not a Reddit campaign' : 'this campaign is not a LinkedIn campaign', context)
        );
        return;
      }
      logger.success(req, operation, startTime, { campaignId, editable: read.editable, platform: reddit ? REDDIT_TARGETING_UPDATE_PLATFORM : 'linkedin' });
      res.json(read);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Replace a live LinkedIn campaign's whole targeting and locations through campaign-service's
   * `update-campaign-targeting` (cs#666), for the Optimize tab (#7404).
   *
   * The bid change's sibling: addressed by the campaign-service UUID, `?project=` the slug, `briefId` and `etag` in the
   * body. 404 while this deployment cannot send custom LinkedIn targeting (`canSetLinkedInTargeting`), as the editor's
   * facet search is, so the panel never offers a value a write would refuse. The targeting is held to the create's own
   * rules plus the update's (`linkedInTargetingUpdateRefusal`) before a round trip, and ad segments need
   * `global_marketing_ops` on the project, checked here first as the create checks them (campaign-service checks again).
   * Everything that depends on the campaign (LinkedIn only, provisioned, not adopted, its ad account) is decided
   * upstream, and its status and message reach the caller unchanged.
   */
  public async updateCampaignTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_targeting_update';
    const context = { operation, service: 'campaign_controller', path: req.path };
    const platform: unknown = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as { platform?: unknown }).platform : undefined;
    if (platform === REDDIT_TARGETING_UPDATE_PLATFORM) {
      await this.updateRedditCampaignTargeting(req, res, next);
      return;
    }
    if (platform !== undefined) {
      next(ServiceValidationError.forField('platform', `platform must be ${REDDIT_TARGETING_UPDATE_PLATFORM} or absent`, context));
      return;
    }
    if (!canSetLinkedInTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const campaignId = req.params['campaignId'];
    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', context));
      return;
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(ServiceValidationError.forField('body', 'request body must be a JSON object', context));
      return;
    }
    const body = req.body as Partial<Record<keyof LinkedInTargetingUpdateRequest, unknown>>;
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!projectSlug) {
      next(ServiceValidationError.forField('project', 'project is required', context));
      return;
    }
    if (!briefId) {
      next(ServiceValidationError.forField('briefId', 'briefId is required to change a campaign targeting', context));
      return;
    }
    if (!etag) {
      next(ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', context));
      return;
    }
    // Same reason as the budget change: an etag fetch cannot send as a header would surface as an UNCONFIRMED write
    // although nothing left the BFF.
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(ServiceValidationError.forField('etag', 'etag must be a valid HTTP header value', context));
      return;
    }
    const refusal = linkedInTargetingUpdateRefusal({ targeting: body.targeting, geoTargets: body.geoTargets });
    if (refusal !== null) {
      next(ServiceValidationError.forField(refusal.field, refusal.message, context));
      return;
    }
    const targeting = body.targeting as LinkedInTargeting;
    const geoTargets = linkedInTargetingUpdateGeoUrns(body.geoTargets as string[]);

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, clauseCount: targeting.include.length, geoTargetCount: geoTargets.length });
    try {
      // An ad segment is an audience on the ad account every foundation shares: named only by a caller holding
      // `global_marketing_ops` on the project, as campaign-service requires (403), and never on a check that failed (503).
      if (linkedInTargetingNamesSegments({ targeting })) {
        await this.requireLinkedInAudienceAccess(req, projectSlug, operation, 'the LinkedIn audience segments');
      }
      const campaign = await this.campaignServiceClient.updateCampaignTargeting(req, { projectSlug, briefId, campaignId, targeting, geoTargets, etag });
      const result: LinkedInTargetingUpdateResult = { campaignId, etag: campaign.etag, serviceStatus: campaign.status };
      logger.success(req, operation, startTime, { campaignId });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Add campaign-level negative keywords through campaign-service's `add-negative-keywords`.
   *
   * The checks below mirror the upstream payload's own rules (1-60 entries, text 1-100 characters
   * in the allowed set, Exact, Phrase or Broad), so a malformed batch is refused before a round trip.
   * Upstream re-validates and adds what a pattern states badly (adjacent punctuation, duplicates),
   * and what depends on the campaign's platform, which only it knows: the match types that platform
   * takes, X's cap of 20, and whether `revision` belongs (required on Reddit, refused elsewhere).
   *
   * `revision` is forwarded only when the body carries one, and a present one must be a non-blank
   * string within upstream's length: an empty or blank revision is upstream's 400 on every platform,
   * so it is refused here rather than sent.
   *
   * The response is POSITIONAL: `results[i]` answers `negativeKeywords[i]`, and is passed on
   * index for index. Nothing here filters, sorts or de-duplicates it.
   */
  public async addNegativeKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const campaignId = req.params['campaignId'];

    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(
        ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      next(
        ServiceValidationError.forField('body', 'request body must be a JSON object', {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const body = req.body as Partial<CampaignNegativeKeywordsRequest>;
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    if (!projectSlug) {
      next(
        ServiceValidationError.forField('project', 'project is required', {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
        })
      );
      return;
    }
    if (!briefId) {
      next(
        ServiceValidationError.forField('briefId', 'briefId is required to add negative keywords', {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const entries: unknown = body.negativeKeywords;
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_NEGATIVE_KEYWORDS_PER_REQUEST) {
      next(
        ServiceValidationError.forField('negativeKeywords', `negativeKeywords must be an array of 1 to ${MAX_NEGATIVE_KEYWORDS_PER_REQUEST} entries`, {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
        })
      );
      return;
    }

    const negativeKeywords: CampaignNegativeKeywordInput[] = [];
    for (const [i, entry] of entries.entries()) {
      const field = `negativeKeywords[${i}]`;
      const candidate = entry as Partial<CampaignNegativeKeywordInput> | null;
      const text = typeof candidate?.text === 'string' ? candidate.text : '';
      // Characters, not UTF-16 units: Microsoft counts characters, and upstream counts runes.
      if (text.trim() === '' || [...text].length > MAX_NEGATIVE_KEYWORD_TEXT_LENGTH || !NEGATIVE_KEYWORD_TEXT_PATTERN.test(text)) {
        next(
          ServiceValidationError.forField(
            `${field}.text`,
            `text must be 1 to ${MAX_NEGATIVE_KEYWORD_TEXT_LENGTH} characters of letters, digits, spaces and & ' - . only`,
            { operation: 'campaign_negative_keywords_add', service: 'campaign_controller' }
          )
        );
        return;
      }
      const matchType = candidate?.matchType;
      if (typeof matchType !== 'string' || !VALID_CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPES.has(matchType as CampaignNegativeKeywordMatchType)) {
        next(
          ServiceValidationError.forField(`${field}.matchType`, `matchType must be one of: ${[...VALID_CAMPAIGN_NEGATIVE_KEYWORD_MATCH_TYPES].join(', ')}`, {
            operation: 'campaign_negative_keywords_add',
            service: 'campaign_controller',
          })
        );
        return;
      }
      // Sent as given. Upstream trims and collapses whitespace, and echoes the text it sent.
      negativeKeywords.push({ text, matchType: matchType as CampaignNegativeKeywordMatchType });
    }

    const rawRevision: unknown = body.revision;
    if (
      rawRevision !== undefined &&
      (typeof rawRevision !== 'string' || rawRevision.trim() === '' || rawRevision.length > MAX_KEYWORD_TARGETING_REVISION_LENGTH)
    ) {
      next(
        ServiceValidationError.forField('revision', `revision must be a non-blank string of at most ${MAX_KEYWORD_TARGETING_REVISION_LENGTH} characters`, {
          operation: 'campaign_negative_keywords_add',
          service: 'campaign_controller',
        })
      );
      return;
    }
    // Exactly as read: it is a fingerprint, compared byte for byte upstream.
    const revision = rawRevision as string | undefined;

    const startTime = logger.startOperation(req, 'campaign_negative_keywords_add', {
      campaignId,
      briefId,
      count: negativeKeywords.length,
      hasRevision: revision !== undefined,
    });

    try {
      const result = await this.campaignServiceClient.addNegativeKeywords(req, {
        projectSlug,
        briefId,
        campaignId,
        negativeKeywords,
        ...(revision !== undefined && { revision }),
      });
      logger.success(req, 'campaign_negative_keywords_add', startTime, {
        campaignId,
        requested: negativeKeywords.length,
        appliedCount: result.appliedCount,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Microsoft Advertising keyword performance for the campaigns table, from campaign-service.
   *
   * The Google read's sibling (`getKeywords`), with two differences. It has no legacy arm, so no
   * cutover flag: upstream answers 400 itself while its Microsoft metrics are off. And it takes
   * `?window=` rather than `?days=`, because Microsoft offers no 14-day window, so snapping a day
   * count would label one window's figures as another's. Omitted, upstream applies `last_30_days`.
   *
   * The project is REQUIRED and not defaulted, for the reason `getKeywords` gives.
   */
  public async getMicrosoftKeywords(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'A project is required to read keywords', {
          operation: 'campaign_microsoft_keywords',
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return;
    }

    const rawWindow = req.query['window'];
    let window: MicrosoftKeywordsWindow | undefined;
    if (rawWindow !== undefined) {
      if (typeof rawWindow !== 'string' || !(MICROSOFT_KEYWORDS_WINDOWS as readonly string[]).includes(rawWindow)) {
        next(
          ServiceValidationError.forField('window', `window must be one of: ${MICROSOFT_KEYWORDS_WINDOWS.join(', ')}`, {
            operation: 'campaign_microsoft_keywords',
            service: 'campaign_controller',
            path: req.path,
          })
        );
        return;
      }
      window = rawWindow as MicrosoftKeywordsWindow;
    }

    const startTime = logger.startOperation(req, 'campaign_microsoft_keywords', { window });

    try {
      const payload = await this.campaignServiceClient.getMicrosoftAdsKeywords(req, projectSlug, window);
      const data = toMicrosoftKeywordMetricsResponse(payload, new Date().toISOString());
      logger.success(req, 'campaign_microsoft_keywords', startTime, {
        keywords: data.totalKeywords,
        rowCount: payload.row_count,
        truncated: payload.truncated,
        metricsAsOf: data.metricsAsOf,
        metricsPending: data.metricsPending,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The campaign-service arm of the Google Ads, LinkedIn, Meta and Reddit monitor routes: read the account monitor and
   * answer in the legacy shape the Monitor and Optimize panels already render.
   */
  private async serveLegacyShapedMonitor<T extends MonitorResponseWithCampaigns & { systemAccountRead?: MonitorSystemAccountRead }>(
    req: Request,
    res: Response,
    next: NextFunction,
    opts: {
      operation: string;
      platformLabel: string;
      days: number;
      /** The account asked for, for the log; NULL when campaign-service picks it (#5622). */
      accountId: string | null;
      read: (projectSlug: string, scope: CampaignServiceMonitorScope) => Promise<CampaignServiceAccountMonitor>;
      toResponse: (payload: CampaignServiceAccountMonitor) => T;
      /** A failure this caller answers itself; return undefined to use the shared mapping. */
      mapError?: (error: unknown) => unknown;
    }
  ): Promise<void> {
    const projectSlug = this.requireMonitorProject(req, next, opts.operation);
    if (projectSlug === null) {
      return;
    }
    const scope = this.accountMonitorScope(req);
    const startTime = logger.startOperation(req, opts.operation, { days: opts.days, accountId: opts.accountId, viaCampaignService: true, scope });

    try {
      const payload = await opts.read(projectSlug, scope);
      const mapped = opts.toResponse(payload);
      const data = scope === 'account' ? withAccountWideSystemAccountRead(withRecordedProjects(mapped, payload)) : mapped;
      logger.success(req, opts.operation, startTime, {
        viaCampaignService: true,
        campaigns: payload.campaigns?.length ?? 0,
        fetchFailed: (payload.campaigns ?? []).filter((c) => c.fetch_failed).length,
        // When campaign-service picked the account (#5622), record which one it read, so "why am I
        // seeing account X" can be answered from the log. An ad-account id, not personal data.
        ...(opts.accountId === null ? { resolvedAccountId: payload.account_id || null } : {}),
      });
      res.json(data);
    } catch (error) {
      next(opts.mapError?.(error) ?? toAccountMonitorClientError(error, opts.platformLabel, opts.operation));
    }
  }

  /**
   * The campaign-service arm of the Google Ads monitor (#4526).
   *
   * A project whose own connection has an ad account bound reads that account, as before. A project
   * with no connection of its own, or one with no account bound, omits the account (#5622): its
   * campaigns may have been created through the LF system account, and campaign-service (#592, from
   * 1.0.36) then reads the customer those campaigns were created under and names it in the response.
   * A connection read that was refused or failed is still the panel's error, never a fallback to the
   * legacy account-wide read.
   *
   * Against campaign-service before 1.0.36, which requires the account, the omitted read is answered
   * with a 400 `missing_field`; that becomes the connection-state error this route returned before,
   * so nothing changes until the release lands.
   */
  private async serveGoogleConnectionMonitor(req: Request, res: Response, next: NextFunction, projectSlug: string): Promise<void> {
    const operation = 'campaign_monitor';
    const connection = await this.readMonitorConnection(req, projectSlug, 'google-ads', operation);
    if (connection.state === 'forbidden' || connection.state === 'unavailable') {
      next(toMonitorConnectionError(connection.state, 'Google Ads', operation));
      return;
    }
    const days = this.parseMonitorDays(req);
    const ownAccountId = connection.state === 'connected' ? connection.accountId : null;
    // The account an adoption would read its campaign under (#7380), so the tab offers Adopt only on rows of it.
    const own = ownAccountId ? { ownConnectionAccountId: ownAccountId } : {};
    // The account picked in the Monitor or Optimize tab (#7076): read as named, and campaign-service decides whether
    // this project's connection, or the LF system row, may read it. No origin is set, so no note says where it came from.
    if (!this.isMonitorAccountOmitted(req)) {
      const pickedAccountId = this.requireMonitorAccountId(req, next, operation, 'Google Ads', GOOGLE_ADS_MONITOR_ACCOUNT_ID_PATTERN);
      if (pickedAccountId === null) {
        return;
      }
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation,
        platformLabel: 'Google Ads',
        days,
        accountId: pickedAccountId,
        read: (slug, scope) => this.campaignServiceClient.getGoogleAdsAccountMonitor(req, slug, pickedAccountId, days, scope),
        toResponse: (payload) => ({ ...toGoogleMonitorResponse(payload, new Date().toISOString()), accountId: pickedAccountId, ...own }),
      });
      return;
    }
    if (ownAccountId !== null) {
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation,
        platformLabel: 'Google Ads',
        days,
        accountId: ownAccountId,
        read: (slug, scope) => this.campaignServiceClient.getGoogleAdsAccountMonitor(req, slug, ownAccountId, days, scope),
        toResponse: (payload) => ({
          ...toGoogleMonitorResponse(payload, new Date().toISOString()),
          accountId: ownAccountId,
          googleAccountOrigin: 'connection' as const,
          ...own,
        }),
      });
      return;
    }
    const priorState = connection.state === 'no_account' ? 'no_account' : 'no_connection';
    // The LF account an account-wide read named, if any: its response is labelled `shared_account`, not as the
    // account this project's campaigns were created under (set by `read`, which runs before `toResponse`).
    let sharedAccount: string | undefined;
    let accountWide = false;
    await this.serveLegacyShapedMonitor(req, res, next, {
      operation,
      platformLabel: 'Google Ads',
      days,
      accountId: null,
      // Project-scoped, campaign-service names the account the project's campaigns were created under. Account-wide,
      // that is empty for a project with none recorded, so the LF account is named when it is configured.
      read: (slug, scope) => {
        accountWide = scope === 'account';
        sharedAccount = accountWide ? this.accountWideFallbackAccount('google-ads') : undefined;
        return this.campaignServiceClient.getGoogleAdsAccountMonitor(req, slug, sharedAccount, days, scope);
      },
      // An account-wide read with no LF account configured still reads the customer the project's campaigns were
      // created under, but every campaign on it: `accountWide` makes the note say so.
      toResponse: (payload) =>
        sharedAccount === undefined
          ? { ...toRecordedCampaignsGoogleMonitorResponse(payload, new Date().toISOString()), ...(accountWide ? { accountWide: true } : {}) }
          : {
              ...toGoogleMonitorResponse(payload, new Date().toISOString()),
              accountId: sharedAccount,
              googleAccountOrigin: 'shared_account' as const,
              accountWide: true,
            },
      mapError: (error) => (isAccountIdRequiredByUpstream(error) ? toMonitorConnectionError(priorState, 'Google Ads', operation) : undefined),
    });
  }

  /**
   * The account LinkedIn, Reddit or Meta monitors read through the LF system account when a project
   * has no connection with an account bound of its own (#5889), or `null` for a platform with no such
   * read. campaign-service 1.0.37 falls back to the system account on these three only
   * (linuxfoundation/lfx-v2-campaign-service#616, #628); Microsoft and X still read the project's own
   * connection only, so their panels keep the "no connection" notice.
   *
   * - LinkedIn: `account_id` is optional, so none is named (`accountId` undefined) and campaign-service
   *   reads the account the project's campaigns were created under.
   * - Reddit and Meta: `account_id` is required, so it is LF's own shared account, the one this app
   *   already lists for those platforms. campaign-service reads it with the system credential only when
   *   the system row is configured for it; any other account is a typed 404, shown as "no connection".
   */
  private systemAccountFallback(provider: CampaignServiceMonitorProvider): { accountId: string | undefined } | null {
    switch (provider) {
      case 'linkedin-ads':
        return { accountId: undefined };
      case 'reddit-ads':
        return REDDIT_ACCOUNTS[0] ? { accountId: REDDIT_ACCOUNTS[0].accountId } : null;
      case 'meta-ads':
        return META_ACCOUNTS[0] ? { accountId: META_ACCOUNTS[0].accountId } : null;
      default:
        return null;
    }
  }

  /**
   * The LF account an ACCOUNT-WIDE read names when the project has no account of its own and the platform's fallback
   * names none (#6209): campaign-service otherwise picks the account the project's campaigns were created under, which
   * a project with none recorded does not have, so the read would come back empty. Google Ads: the configured
   * `GADS_CUSTOMER_ID`; LinkedIn: `LINKEDIN_AD_ACCOUNT_ID`, then the configured default, then the first listed. `undefined`
   * (campaign-service picks) when unset.
   */
  private accountWideFallbackAccount(provider: CampaignServiceMonitorProvider): string | undefined {
    if (provider === 'google-ads') {
      const customer = (process.env['GADS_CUSTOMER_ID'] ?? '').replace(/-/g, '').trim();
      return /^[0-9]+$/.test(customer) ? customer : undefined;
    }
    if (provider === 'linkedin-ads') {
      // Resolved as the LinkedIn service resolves an unspecified account (getAccountId): LINKEDIN_AD_ACCOUNT_ID, then
      // the configured default, and only then the first listed account.
      const fromEnv = (process.env['LINKEDIN_AD_ACCOUNT_ID'] ?? '').trim();
      if (/^[0-9]+$/.test(fromEnv)) {
        return fromEnv;
      }
      const config = getLinkedInConfig();
      return config.defaultAccountId || config.accounts[0]?.accountId || undefined;
    }
    return undefined;
  }

  /** A connection with no account bound of its own, as `system_account` where the platform has that read (#5889). */
  private withSystemAccountFallback(provider: CampaignServiceMonitorProvider, account: MonitorConnectionAccount): MonitorConnectionAccount {
    if ((account.state === 'no_connection' || account.state === 'no_account') && this.systemAccountFallback(provider) !== null) {
      return { state: 'system_account', accountId: null, label: null, fallbackFrom: account.state };
    }
    return account;
  }

  /** Whether a Google/LinkedIn/Reddit/Meta monitor read named no account: absent or blank, never a malformed one. */
  private isMonitorAccountOmitted(req: Request): boolean {
    const raw = req.query['accountKey'];
    return raw === undefined || (typeof raw === 'string' && raw.trim() === '');
  }

  /**
   * The campaign-service arm of the LinkedIn, Reddit and Meta monitors when the read named no account
   * (#5889): the Monitor tab was told the panel reads through the LF system account (`system_account`).
   *
   * The connection is read again here, as the Google Ads route does, so the account is never the
   * client's choice. A project whose own connection has an account bound reads that account, as a
   * read naming it would. One with no connection, or no account bound, reads `systemAccountFallback`'s
   * account, and the response names the account campaign-service read (`systemAccountRead`).
   * campaign-service scopes that read to the campaigns it recorded for the project. A connection read
   * that was refused or failed is the panel's error, never a fallback.
   *
   * A typed 404 (no LF system account configured for it), or a 400 `missing_field` from a
   * campaign-service that still requires LinkedIn's account, is `toSystemAccountRefusedError`: the tab
   * then shows the notice for the project's own state behind the fallback, as it did before.
   */
  private async serveSystemAccountMonitor<T extends MonitorResponseWithCampaigns>(
    req: Request,
    res: Response,
    next: NextFunction,
    opts: {
      operation: string;
      platformLabel: string;
      provider: CampaignServiceMonitorProvider;
      days: number;
      read: (projectSlug: string, accountId: string | undefined, scope: CampaignServiceMonitorScope) => Promise<CampaignServiceAccountMonitor>;
      toResponse: (payload: CampaignServiceAccountMonitor) => T;
    }
  ): Promise<void> {
    const projectSlug = this.requireMonitorProject(req, next, opts.operation);
    if (projectSlug === null) {
      return;
    }
    const connection = await this.readMonitorConnection(req, projectSlug, opts.provider, opts.operation);
    if (connection.state === 'forbidden' || connection.state === 'unavailable') {
      next(toMonitorConnectionError(connection.state, opts.platformLabel, opts.operation));
      return;
    }
    const ownAccountId = connection.state === 'connected' ? connection.accountId : null;
    if (ownAccountId !== null) {
      await this.serveLegacyShapedMonitor(req, res, next, {
        operation: opts.operation,
        platformLabel: opts.platformLabel,
        days: opts.days,
        accountId: ownAccountId,
        read: (slug, scope) => opts.read(slug, ownAccountId, scope),
        toResponse: opts.toResponse,
      });
      return;
    }
    const priorState = connection.state === 'no_account' ? 'no_account' : 'no_connection';
    const fallback = this.systemAccountFallback(opts.provider);
    if (fallback === null) {
      next(toMonitorConnectionError(priorState, opts.platformLabel, opts.operation));
      return;
    }
    await this.serveLegacyShapedMonitor(req, res, next, {
      operation: opts.operation,
      platformLabel: opts.platformLabel,
      days: opts.days,
      accountId: fallback.accountId ?? null,
      read: (slug, scope) => opts.read(slug, fallback.accountId ?? (scope === 'account' ? this.accountWideFallbackAccount(opts.provider) : undefined), scope),
      toResponse: (payload) => ({ ...opts.toResponse(payload), systemAccountRead: toSystemAccountRead(payload, opts.platformLabel) }),
      mapError: (error) => (isSystemAccountRefusal(error) ? toSystemAccountRefusedError(error, opts.platformLabel, opts.operation) : undefined),
    });
  }

  /** The Microsoft and X routes: flag gate, account-id shape check, then the body mapped with its freshness. */
  private async serveReportBackedMonitor(
    req: Request,
    res: Response,
    next: NextFunction,
    opts: {
      operation: string;
      platformLabel: string;
      accountIdPattern: RegExp;
      read: (projectSlug: string, accountId: string, days: number, scope: CampaignServiceMonitorScope) => Promise<CampaignServiceAccountMonitor>;
    }
  ): Promise<void> {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitor)) {
      if (!this.refuseCutoverMismatch(req, next, opts.operation)) {
        next(this.monitorDisabledError(opts.operation));
      }
      return;
    }
    const projectSlug = this.requireMonitorProject(req, next, opts.operation);
    if (projectSlug === null) {
      return;
    }
    const accountId = this.requireMonitorAccountId(req, next, opts.operation, opts.platformLabel, opts.accountIdPattern);
    if (accountId === null) {
      return;
    }
    const days = this.parseMonitorDays(req);
    const scope = this.accountMonitorScope(req);
    const startTime = logger.startOperation(req, opts.operation, { days, accountId, viaCampaignService: true, scope });

    try {
      const payload = await opts.read(projectSlug, accountId, days, scope);
      const mapped = toReportBackedMonitorResponse(payload, new Date().toISOString());
      const data = scope === 'account' ? withRecordedProjects(mapped, payload) : mapped;
      logger.success(req, opts.operation, startTime, {
        campaigns: data.campaigns.length,
        metricsAsOf: data.metricsAsOf,
        metricsPending: data.metricsPending,
      });
      res.json(data);
    } catch (error) {
      next(toAccountMonitorClientError(error, opts.platformLabel, opts.operation));
    }
  }

  /**
   * The optional `?window=` of a campaign-service metrics read: the window, `undefined` when it was
   * OMITTED, or `null` once a malformed value has been reported to `next`. Shared by the brief-wide
   * and single-campaign reads, which accept the same seven values and refuse the same shapes.
   */
  private readMetricsWindow(req: Request, operation: string, next: NextFunction): CampaignMetricsWindow | undefined | null {
    // ABSENT and MALFORMED are separated before the enum check, because collapsing them makes the
    // malformed case fail OPEN. A repeated `?window=a&window=b` arrives as an ARRAY, and a
    // `typeof === 'string'` test alone turns that into `''` — indistinguishable from "no window
    // given", so the enum check is skipped and the read proceeds on the per-platform default.
    // That is the substitution this method refuses by design: the response's own `window` field
    // would then report a period the caller never asked for, as though it had. `project` and
    // `brief` are safe from the same shape only because an array collapses to `''` and THEIR
    // guard refuses empty; `window` is legitimately optional, so it has no such backstop.
    // Matches the repeated-param handling `persistBrief`, `loadBrief` and `searchHubSpotEmails`
    // already carry.
    const windowParam = req.query['window'];
    if (windowParam !== undefined && typeof windowParam !== 'string') {
      next(
        ServiceValidationError.forField('window', 'window must be given at most once', {
          operation,
          service: 'campaign_controller',
        })
      );
      return null;
    }
    // PRESENT-BUT-EMPTY is malformed, not absent. `?window=` and `?window=%20` arrive as a string,
    // and treating them as "no window given" would skip the enum check and serve the default —
    // the same fail-open shape as the array case above, one layer in. Only an OMITTED parameter
    // may default; every supplied value must be in the enum.
    const rawWindow = windowParam === undefined ? undefined : windowParam.trim();
    if (rawWindow !== undefined && !CAMPAIGN_METRICS_WINDOWS.includes(rawWindow as CampaignMetricsWindow)) {
      next(
        ServiceValidationError.forField('window', `window must be one of: ${CAMPAIGN_METRICS_WINDOWS.join(', ')}`, {
          operation,
          service: 'campaign_controller',
        })
      );
      return null;
    }
    return rawWindow as CampaignMetricsWindow | undefined;
  }

  /**
   * `?days=`, clamped to the account monitors' 7–90 range rather than refused — the behaviour the
   * Meta and Reddit routes already had. Upstream rejects an out-of-range value, so the clamp is
   * what keeps a stray `?days=365` a read instead of a 400.
   */
  private parseMonitorDays(req: Request): number {
    const rawDays = String(req.query['days'] ?? ACCOUNT_MONITOR_DEFAULT_DAYS);
    const parsedDays = /^\d+$/.test(rawDays) ? Number(rawDays) : NaN;
    return Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, ACCOUNT_MONITOR_MIN_DAYS), ACCOUNT_MONITOR_MAX_DAYS) : ACCOUNT_MONITOR_DEFAULT_DAYS;
  }

  /**
   * The project whose connection reads the account, or `null` after reporting a 400. Required, not
   * defaulted: campaign-service resolves the credential from it, and a guessed project would read
   * another foundation's connection.
   */
  private requireMonitorProject(req: Request, next: NextFunction, operation: string): string | null {
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug === '') {
      next(
        ServiceValidationError.forField('project', 'A project is required to read an account monitor', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return null;
    }
    return projectSlug;
  }

  /**
   * The `?accountKey=` a campaign-service monitor reads, or `null` after reporting a 400. Checked by
   * the provider's own shape, the pattern campaign-service enforces, so a malformed id is a named
   * 400 here rather than a Goa pattern error from upstream.
   */
  private requireMonitorAccountId(req: Request, next: NextFunction, operation: string, platformLabel: string, pattern: RegExp): string | null {
    const accountId = typeof req.query['accountKey'] === 'string' ? req.query['accountKey'].trim() : '';
    if (!pattern.test(accountId)) {
      next(
        ServiceValidationError.forField('accountKey', `A valid ${platformLabel} account id is required`, {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return null;
    }
    return accountId;
  }

  /**
   * Whether the caller holds `global_marketing_ops` on `projectSlug`: the relation campaign-service
   * checks on the same project before it lets a request name or read resources on the shared LF
   * Google Ads account — audience segments at create (linuxfoundation/lfx-v2-campaign-service#501,
   * #505) and the conversion action list (#486). Not `campaign_manager`, which also admits the
   * project's `executive_director`, and not a ROOT writer. `unverified` when the slug lookup or access
   * check fails: callers refuse on it, never admit. `subject` names the guarded input in the log.
   */
  private async googleMarketingOpsAccess(req: Request, projectSlug: string, operation: string, subject: string): Promise<'granted' | 'denied' | 'unverified'> {
    try {
      return (await personaDetectionService.checkProjectGlobalMarketingOpsStrict(req, projectSlug)) ? 'granted' : 'denied';
    } catch (error) {
      logger.warning(req, operation, `Project global_marketing_ops check failed; refusing ${subject}`, {
        err: error,
        projectSlug,
      });
      return 'unverified';
    }
  }

  /**
   * Throws unless the caller holds `global_marketing_ops` on `projectSlug`, the relation campaign-service answers a
   * resource of a shared ad account on: a coded 403 (`errors.restricted`) when refused, a coded 503
   * (`errors.unavailable`) when it cannot be checked.
   */
  private async requireMarketingOpsAccess(
    req: Request,
    projectSlug: string,
    operation: string,
    subject: string,
    errors: { restricted: { code: string; message: string }; unavailable: { code: string; message: string } }
  ): Promise<void> {
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, subject);
    if (access === 'denied') {
      throw new AuthorizationError(errors.restricted.message, { operation, service: 'campaign_controller', path: req.path, code: errors.restricted.code });
    }
    if (access === 'unverified') {
      const { message, code } = errors.unavailable;
      throw new MicroserviceError(message, 503, code, { operation, service: 'campaign_controller', path: req.path, clientMessage: message });
    }
  }

  /**
   * {@link requireMarketingOpsAccess} for a LinkedIn audience segment (#5764 rows 8–11), a conversion rule (row 4) or a
   * Lead Gen Form (campaign-service#664). `kind` picks the codes and messages (`LINKEDIN_MARKETING_OPS_ACCESS_ERRORS`).
   */
  private async requireLinkedInAudienceAccess(
    req: Request,
    projectSlug: string,
    operation: string,
    subject: string,
    kind: keyof typeof LINKEDIN_MARKETING_OPS_ACCESS_ERRORS = 'audiences'
  ): Promise<void> {
    await this.requireMarketingOpsAccess(req, projectSlug, operation, subject, LINKEDIN_MARKETING_OPS_ACCESS_ERRORS[kind]);
  }

  /**
   * The scope of a campaign-service account-monitor read (#6209): `account` — every campaign on the ad account,
   * whoever created it (linuxfoundation/lfx-v2-campaign-service#672) — while
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR_ACCOUNT_SCOPE` is on and the request opts in (`accountWide=true`, sent by
   * the Monitor and Optimize tabs). Open to every campaign manager the route admits (#7076, campaign-service#749): the
   * paid-marketing owners decided on 10–11 Dec that the account-wide view is not limited to `global_marketing_ops`.
   */
  private accountMonitorScope(req: Request): CampaignServiceMonitorScope {
    return campaignMonitorScope(isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceMonitorAccountScope), req.query[MONITOR_ACCOUNT_WIDE_PARAM] === 'true');
  }

  /**
   * Whether the caller is a cross-foundation principal: a ROOT writer, or a holder of ROOT
   * `global_marketing_ops`. The test for the shared-account monitor reads (the conversion-action
   * picker answers on the project's own `global_marketing_ops` instead, as campaign-service does). Both
   * checks are request-cached and fail closed, and a ROOT writer
   * returns without a second lookup.
   */
  private async isRootCampaignPrincipal(req: Request): Promise<boolean> {
    return (await personaDetectionService.checkRootWriter(req)) || (await personaDetectionService.checkRootCampaignManager(req));
  }

  /**
   * Whether the caller may read shared-account monitor data or legacy Google insights, or `false`
   * after reporting a 403 `MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE` (lfx-self-serve-ops#54).
   *
   * `requireCampaignManager` authorises the caller for the ONE project it names, but an account
   * monitor on a shared account (Google Ads' legacy account-wide read, Meta, Reddit and X)
   * returns every foundation's campaigns. Only a cross-foundation principal may see that: a ROOT
   * writer, or a holder of ROOT `global_marketing_ops`. LF staff membership is not enough. Both checks
   * are request-cached and fail closed, and the refusal runs before any upstream call. A ROOT writer
   * returns immediately without a second ROOT marketing lookup.
   */
  private async requireSharedAccountMonitorAccess(req: Request, next: NextFunction, operation: string, platformLabel: string): Promise<boolean> {
    if (await this.isRootCampaignPrincipal(req)) {
      return true;
    }
    // `apiErrorHandler` logs the 403 itself; this only names the platform for tracing.
    logger.debug(req, operation, 'Refusing a shared-account monitor read for a non-root caller', { platform: platformLabel });
    next(
      new AuthorizationError(MONITOR_SHARED_ACCOUNT_RESTRICTED_MESSAGE, {
        operation,
        service: 'campaign_controller',
        path: req.path,
        code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE,
      })
    );
    return false;
  }

  /**
   * One provider's connection as the Monitor tab's picker state. Never throws: campaign-service's own
   * 404 is `no_connection`, its 403 is `forbidden`, and anything else — a gateway 404, a transport
   * failure — is `unavailable`, because only the service's typed 404 says the connection does not exist.
   */
  private async readMonitorConnection(
    req: Request,
    projectSlug: string,
    provider: CampaignServiceMonitorProvider,
    operation = 'monitor_connections'
  ): Promise<MonitorConnectionAccount> {
    try {
      return toMonitorConnectionAccount(await this.campaignServiceClient.getConnection(req, projectSlug, provider), provider);
    } catch (error) {
      if (error instanceof MicroserviceError && !error.transportFailure && error.statusCode === 404 && isCampaignServiceNotFound(error.errorBody)) {
        return { state: 'no_connection', accountId: null, label: null };
      }
      // campaign-service authorizes every connection read with the project's `campaign_manager`
      // relation, which a ROOT writer admitted by this app's guards (`requireGoogleMonitorAccess`,
      // and `requireCampaignManager`'s ROOT writer branch) need not hold (#4837). A standing refusal.
      if (error instanceof MicroserviceError && !error.transportFailure && error.statusCode === 403) {
        return { state: 'forbidden', accountId: null, label: null };
      }
      logger.warning(req, operation, 'campaign-service connection read failed; reporting the platform as unavailable', {
        provider,
        status: error instanceof MicroserviceError ? error.statusCode : undefined,
        err: error,
      });
      return { state: 'unavailable', accountId: null, label: null };
    }
  }

  /**
   * On a pod with the monitor cutover OFF: refuse, with a retryable 409, a read the client marked as
   * coming from the connection path (`accountSource=connection`), and report whether it did.
   *
   * The marker means the tab learned its account — or that the panel exists at all — from a pod
   * with the cutover ON. The flag is per pod, so during a rolling change the follow-up read can
   * land here, where the legacy path would refuse Reddit's or Meta's account as off the allowlist,
   * or the campaign-service-only routes (LinkedIn's among them since #7528) would answer with a 404
   * the panel would read as "no connection". None of that may be shown, so the
   * read is refused with a fixed message instead, and no legacy fallback runs. Unmarked requests
   * (a legacy picker) are untouched.
   */
  private refuseCutoverMismatch(req: Request, next: NextFunction, operation: string): boolean {
    if (req.query[MONITOR_ACCOUNT_SOURCE_PARAM] !== MONITOR_ACCOUNT_SOURCE_CONNECTION) {
      return false;
    }
    next(new MicroserviceError(MONITOR_CUTOVER_MISMATCH_MESSAGE, 409, MONITOR_CUTOVER_MISMATCH_CODE, { operation, service: 'campaign_controller' }));
    return true;
  }

  /**
   * The inverse of `refuseCutoverMismatch`, on a pod with the monitor cutover ON: refuse, with a
   * retryable 409 of its own code, a LinkedIn/Reddit/Meta read the Monitor tab marked as coming from
   * a LEGACY picker (`accountSource=legacy`), and report whether it did.
   *
   * That marker means the tab discovered its pickers on a pod with the cutover OFF, so the account is
   * an allowlist entry, not necessarily the project's connection's. campaign-service reads only the
   * connection's account, so serving it here would fail with an error that names the connection,
   * and a plain Retry would repeat it. The typed code tells the tab to rediscover its source instead.
   * Unmarked reads (the Optimize tab's) are served as before.
   */
  private refuseLegacyReadOnCutover(req: Request, next: NextFunction, operation: string): boolean {
    if (req.query[MONITOR_ACCOUNT_SOURCE_PARAM] !== MONITOR_ACCOUNT_SOURCE_LEGACY) {
      return false;
    }
    next(new MicroserviceError(MONITOR_CUTOVER_MISMATCH_MESSAGE, 409, MONITOR_CUTOVER_LEGACY_MISMATCH_CODE, { operation, service: 'campaign_controller' }));
    return true;
  }

  /**
   * Change a live Reddit campaign's targeting (#7525) through the Reddit arm of campaign-service's
   * `update-campaign-targeting` (linuxfoundation/lfx-v2-campaign-service#909): the body's `platform` is `reddit-ads` and
   * `redditTargeting` carries only the members to replace. 404 while `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE`
   * is off, whatever LinkedIn's flag says. The members are held to campaign-service's rules
   * (`redditTargetingUpdateBodyFromRequest`) before a round trip; a LinkedIn body sent for a Reddit row, or this one for a
   * LinkedIn row, is campaign-service's 400. No marketing-ops check: campaign-service requires none for Reddit.
   * The route's `blockDuringImpersonation` refuses the write while impersonating.
   */
  private async updateRedditCampaignTargeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'campaign_reddit_targeting_update';
    if (!canUpdateRedditTargeting()) {
      next(this.monitorDisabledError(operation));
      return;
    }
    const context = { operation, service: 'campaign_controller', path: req.path };
    const campaignId = req.params['campaignId'];
    if (!campaignId || !isCampaignServiceJobId(campaignId)) {
      next(ServiceValidationError.forField('campaignId', 'campaignId must be a campaign UUID', context));
      return;
    }
    const body = req.body as Partial<Record<'briefId' | 'etag' | 'redditTargeting' | 'targeting' | 'geoTargets', unknown>>;
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    const briefId = typeof body.briefId === 'string' ? body.briefId.trim() : '';
    const etag = typeof body.etag === 'string' ? body.etag.trim() : '';
    if (!projectSlug) {
      next(ServiceValidationError.forField('project', 'project is required', context));
      return;
    }
    if (!briefId) {
      next(ServiceValidationError.forField('briefId', 'briefId is required to change a campaign targeting', context));
      return;
    }
    if (!etag) {
      next(ServiceValidationError.forField('etag', 'etag is required so a concurrent edit cannot be overwritten', context));
      return;
    }
    if (!CAMPAIGN_ETAG_HEADER_PATTERN.test(etag)) {
      next(ServiceValidationError.forField('etag', 'etag must be a valid HTTP header value', context));
      return;
    }
    if (body.targeting !== undefined || body.geoTargets !== undefined) {
      next(ServiceValidationError.forField('targeting', 'a Reddit change takes redditTargeting only', context));
      return;
    }
    const parsed = redditTargetingUpdateBodyFromRequest(body.redditTargeting);
    if ('refusal' in parsed) {
      next(ServiceValidationError.forField(parsed.refusal.field, parsed.refusal.message, context));
      return;
    }

    const startTime = logger.startOperation(req, operation, { campaignId, briefId, members: Object.keys(parsed.body) });
    try {
      const campaign = await this.campaignServiceClient.updateRedditCampaignTargeting(req, {
        projectSlug,
        briefId,
        campaignId,
        redditTargeting: parsed.body,
        etag,
      });
      const result: RedditTargetingUpdateResult = { campaignId, etag: campaign.etag, serviceStatus: campaign.status };
      logger.success(req, operation, startTime, { campaignId });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /** A 404 for a campaign-service-only monitor route while its flag is off — as if it were not mounted. */
  private monitorDisabledError(operation: string): MicroserviceError {
    return new MicroserviceError('Not found', 404, 'NOT_FOUND', { operation, service: 'campaign_controller' });
  }

  /**
   * Rewords campaign-service's platform-neutral "budget could not be addressed" 409 for an X
   * campaign. Its sentence tells the operator to change the pacing in the ad platform, which is not
   * the remedy on X: LFX One writes only the daily budget of a campaign-budget-optimized X campaign
   * with no total cap, and anything else has to be changed in X Ads Manager. The status, code and
   * upstream body are kept, and the upstream text stays on `message` for the log; only what the
   * client reads changes. Any other error — another 409 (provenance, account mismatch), a 412, an
   * unconfirmed 503 — is returned untouched.
   */
  private explainTwitterBudgetConflict(error: unknown): unknown {
    if (!(error instanceof MicroserviceError) || error.transportFailure || error.statusCode !== 409) {
      return error;
    }
    const upstreamMessage = typeof error.errorBody?.['message'] === 'string' ? (error.errorBody['message'] as string) : error.message;
    if (!upstreamMessage.trim().toLowerCase().startsWith(CAMPAIGN_SERVICE_BUDGET_UNWRITABLE_MESSAGE_PREFIX)) {
      return error;
    }
    return new MicroserviceError(error.message, error.statusCode, error.code, {
      operation: error.operation,
      service: error.service,
      path: error.path,
      errorBody: error.errorBody,
      originalMessage: error.originalMessage,
      originalError: error,
      clientMessage: CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE,
    });
  }

  /**
   * The row's platform as one of `CampaignPlatform`, checked against `CAMPAIGN_PLATFORMS` rather
   * than cast. campaign-service's own vocabulary is that list; a value outside it (a contract change
   * upstream, a malformed row) is logged and reported as `null`, never passed off as a known one.
   */
  private knownCampaignPlatform(req: Request, operation: string, platform: unknown): CampaignPlatform | null {
    const known = CAMPAIGN_PLATFORMS.find((p) => p.id === platform);
    if (known) {
      return known.id;
    }
    logger.warning(req, operation, 'campaign-service reported a platform outside CampaignPlatform; returning null', {
      platform: typeof platform === 'string' ? platform : typeof platform,
    });
    return null;
  }

  private async closeAllStreams(): Promise<void> {
    const streams = [...this.activeStreams];
    this.activeStreams.clear();
    const STREAM_CLOSE_TIMEOUT_MS = 2_000;
    await Promise.all(
      streams.map(
        (res) =>
          new Promise<void>((resolve) => {
            let done = false;
            const finish = (): void => {
              if (!done) {
                done = true;
                resolve();
              }
            };
            const timer = setTimeout(() => {
              logger.debug(undefined, 'campaign_sse_shutdown_timeout', 'SSE stream close timed out; force-closing', {});
              try {
                if (!res.writableEnded) res.end();
              } catch {
                /* already ended */
              }
              res.socket?.destroy();
              finish();
            }, STREAM_CLOSE_TIMEOUT_MS);
            try {
              if (!res.writableEnded) {
                res.write('event: shutdown\ndata: {"reason":"server_shutdown"}\n\n', () => {
                  clearTimeout(timer);
                  res.end(finish);
                });
              } else {
                clearTimeout(timer);
                finish();
              }
            } catch (error) {
              clearTimeout(timer);
              const isExpected = error instanceof Error && (error.message.includes('write after end') || error.message.includes('Cannot call end'));
              if (isExpected) {
                logger.debug(undefined, 'campaign_sse_shutdown_close', 'Stream already closed during shutdown', { err: error });
              } else {
                logger.warning(undefined, 'campaign_sse_shutdown_close', 'Unexpected error closing SSE stream', { err: error });
              }
              finish();
            }
          })
      )
    );
  }

  /**
   * 415 for an upload that is not a PNG, JPEG, MP4 or PDF, or whose bytes are not the type declared. The message names
   * the declared kind (`creativeAssetWrongTypeMessage`): a video or PDF while this deployment takes none, or one whose
   * bytes are not that type. `message` replaces it where the refusal is not about the bytes (a PDF while document ads
   * are off).
   */
  private unsupportedCreativeAsset(req: Request, operation: string, declaredType: string, message?: string): MicroserviceError {
    return new MicroserviceError(message ?? creativeAssetWrongTypeMessage(declaredType), 415, 'UNSUPPORTED_MEDIA_TYPE', {
      operation,
      service: 'campaign_controller',
      path: req.path,
    });
  }

  /** 415 for an email hero upload that is not a PNG, JPEG or GIF, or whose bytes are not the type declared. */
  private unsupportedEmailHeroImage(req: Request, operation: string): MicroserviceError {
    return new MicroserviceError(CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE, 415, 'UNSUPPORTED_MEDIA_TYPE', {
      operation,
      service: 'campaign_controller',
      path: req.path,
    });
  }

  /**
   * The first `metaConfig.variants[i].imageAssetId` when this deployment cannot honour it, else
   * `null`. `in`, as for `bidding`: an explicit `imageAssetId: null` is still the field.
   */
  private unservedMetaAssetField(body: CampaignCreateRequest): string | null {
    if (canUseMetaCreativeAssets()) return null;
    const config: unknown = body?.metaConfig;
    if (config === null || typeof config !== 'object' || !('variants' in config) || !Array.isArray(config.variants)) return null;
    const index = config.variants.findIndex((variant: unknown) => variant !== null && typeof variant === 'object' && 'imageAssetId' in variant);
    return index === -1 ? null : `metaConfig.variants[${index}].imageAssetId`;
  }

  /**
   * The first stored-image entry in a Google creative image field when this deployment cannot
   * honour it, as `<creative key>.<field>[i].imageAssetId`, else `null`.
   *
   * Every channel's creative key is scanned, not only the selected channel's: a stored image the
   * request carries anywhere is one the operator chose, and naming it is cheaper than reasoning about
   * which key the normalizer would have read. `in`, as for the Meta field: an explicit
   * `imageAssetId: null` is still the field.
   */
  private unservedGoogleAssetField(body: CampaignCreateRequest): string | null {
    if (canUseGoogleCreativeAssets()) return null;
    const raw = body as unknown as Record<string, unknown>;
    for (const spec of [...Object.values(GOOGLE_CREATIVE_WIRE_FIELDS), GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS]) {
      const found = this.storedImageIn(raw?.[spec.key], spec);
      if (found !== null) return `${spec.key}.${found}`;
    }
    // Each named Demand Gen ad group's two creatives and its `ads`, and the single group's
    // `demandGenAds` (#5226), on the same terms.
    return (
      this.storedImageInAdList(GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY, raw?.[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY], true) ??
      this.storedImageInAdList(GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY, raw?.[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY], false) ??
      // Each named Display ad group's ad (#475), on the same terms.
      this.storedImageInDisplayAdGroups(raw?.[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY])
    );
  }

  /**
   * The first stored-image entry in a Demand Gen ad group or ad list (#5226), as
   * `<field>[i].<creative key>.…`, or `null`. `groups` is true only for `demandGenAdGroups`: a group's
   * `ads` is walked one level down, and an ad's own `ads` never, because nothing that deep is sent.
   */
  private storedImageInAdList(field: string, list: unknown, groups: boolean): string | null {
    if (!Array.isArray(list)) return null;
    for (const [index, entry] of list.entries()) {
      if (entry === null || typeof entry !== 'object') continue;
      const source = entry as Record<string, unknown>;
      for (const [key, spec] of [
        ['creative', GOOGLE_CREATIVE_WIRE_FIELDS['demand-gen']],
        ['videoCreative', GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS],
      ] as const) {
        const found = this.storedImageIn(source[key], spec);
        if (found !== null) return `${field}[${index}].${key}.${found}`;
      }
      if (!groups) continue;
      const nested = this.storedImageInAdList(`${field}[${index}].ads`, source['ads'], false);
      if (nested !== null) return nested;
    }
    return null;
  }

  /**
   * {@link oversizedGoogleCreativeField} for one Demand Gen ad group or ad list (#5226): the list's
   * length, then each entry's name, its two creatives and, on a group (`groups` true), its `audience`
   * (#5244), its `demographics` (linuxfoundation/lfx-v2-campaign-service#518) and its own `ads`, one level down only: an ad has no `audience`, and an ad's own `ads` is
   * never sent, so neither is judged nor walked. The named Display ad groups (#475) are bounded through
   * it too, as a list with `groups` false.
   */
  private oversizedDemandGenAdList(field: string, list: unknown, groups: boolean): { field: string; message: string } | null {
    if (!Array.isArray(list)) return null;
    if (list.length > MAX_GOOGLE_CREATIVE_LIST_ENTRIES)
      return { field, message: `the list exceeds the maximum of ${MAX_GOOGLE_CREATIVE_LIST_ENTRIES} entries` };
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const { name, creative, videoCreative, ads, audience, demographics } = entry as Record<string, unknown>;
      if (typeof name === 'string' && this.boundedLength(name) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH) {
        return { field: `${field}.name`, message: `the value exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
      }
      // A group's Audience (#5244), which `googleDemandGenAudience` trims.
      if (groups && typeof audience === 'string' && this.boundedLength(audience) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH) {
        return { field: `${field}.audience`, message: `the value exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
      }
      const found =
        this.oversizedBoundableField(`${field}.creative`, creative) ??
        this.oversizedBoundableField(`${field}.videoCreative`, videoCreative) ??
        (groups ? this.oversizedBoundableField(`${field}.demographics`, demographics) : null) ??
        (groups ? this.oversizedDemandGenAdList(`${field}.ads`, ads, false) : null);
      if (found !== null) return found;
    }
    return null;
  }

  /** The first stored-image entry in a named Display ad group's ad (#475), as `displayAdGroups[i].creative.…`, or `null`. */
  private storedImageInDisplayAdGroups(list: unknown): string | null {
    if (!Array.isArray(list)) return null;
    for (const [index, group] of list.entries()) {
      if (group === null || typeof group !== 'object') continue;
      const found = this.storedImageIn((group as Record<string, unknown>)['creative'], GOOGLE_CREATIVE_WIRE_FIELDS['display']);
      if (found !== null) return `${GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY}[${index}].creative.${found}`;
    }
    return null;
  }

  /** The first stored-image entry in one creative's image fields, as `<field>[i].imageAssetId`, or `null`. */
  private storedImageIn(creative: unknown, spec: GoogleCreativeWireFields): string | null {
    if (creative === null || typeof creative !== 'object' || Array.isArray(creative)) return null;
    for (const field of spec.images) {
      const value = (creative as Record<string, unknown>)[field];
      if (!Array.isArray(value)) continue;
      const index = value.findIndex((entry: unknown) => entry !== null && typeof entry === 'object' && 'imageAssetId' in entry);
      if (index !== -1) return `${field}[${index}].imageAssetId`;
    }
    return null;
  }

  /**
   * Why `linkedInConfig.dailyCapUsd` (#5774) cannot be forwarded, or `null` when it is absent or
   * acceptable.
   *
   * - Only campaign-service creates a capped campaign (linuxfoundation/lfx-v2-campaign-service#607);
   *   the legacy creator would drop the field and spend without the cap (`canSetLinkedInDailyCap`).
   *   The Implement tab hides the field on such a deployment, so this is the backstop.
   * - The rest mirrors `linkedin.ValidateDailyCap`: a JSON number, beside `lifetimeBudget: true`, at
   *   least LinkedIn's $10 daily minimum, and no more than `budgetUsd`, each at two-decimal wire
   *   precision. campaign-service repeats every check.
   *
   * Messages never echo a caller value.
   */
  private linkedInDailyCapRefusal(body: CampaignCreateRequest): string | null {
    const config: unknown = body?.linkedInConfig;
    if (config === null || typeof config !== 'object' || !('dailyCapUsd' in config)) return null;
    if (!canSetLinkedInDailyCap()) {
      return 'LinkedIn daily caps are not enabled on this deployment; remove the daily cap to create the campaign';
    }
    const { dailyCapUsd, lifetimeBudget, budgetUsd } = config as Record<string, unknown>;
    if (typeof dailyCapUsd !== 'number' || !Number.isFinite(dailyCapUsd)) {
      return 'the daily cap must be a number of US dollars';
    }
    if (lifetimeBudget !== true) {
      return 'a daily cap applies only to a lifetime budget; with a daily budget, the budget is already the daily amount';
    }
    // Both amounts rounded exactly as campaign-service rounds them (`roundUsdToCentsLikeGo`).
    const cap = roundUsdToCentsLikeGo(dailyCapUsd);
    if (cap < LINKEDIN_MIN_DAILY_BUDGET_USD) {
      return `the daily cap must be at least $${LINKEDIN_MIN_DAILY_BUDGET_USD}, LinkedIn's daily minimum`;
    }
    if (typeof budgetUsd === 'number' && Number.isFinite(budgetUsd) && budgetUsd > 0 && cap > roundUsdToCentsLikeGo(budgetUsd)) {
      return "the daily cap can't be more than the lifetime budget";
    }
    return null;
  }

  /**
   * Why `linkedInConfig.targetingProfileEdit` (#5546) cannot be forwarded, or `null` when it is
   * absent or acceptable.
   *
   * campaign-service uses the profiles the request carries as they come (`internal/dispatch/linkedin.go`
   * `linkedinConfig.TargetingProfiles` into `linkedin.RuntimeConfig`), checking only that each URN is
   * shaped `urn:li:skill:<n>` / `urn:li:group:<n>` (`targeting.go` `validFacets`). So this is the one
   * place an edit is held to removal only:
   *
   * - the deployment must route the create through campaign-service (`canEditLinkedInTargeting`);
   * - `id` must be the profile the selection resolves to (`custom` reads `cloud-native`), since an
   *   edit to any other profile would never be read, and that profile must be configured;
   * - `skills` and `groups` must each be a list of URNs the configured profile already carries, each
   *   at most once.
   *
   * An empty list is accepted. campaign-service refuses a profile only when skills, groups AND its
   * fixed job functions are all empty (`client.go` `validatePrerequisites`), and the job functions
   * never are (`config.go` `jobFunctions`).
   *
   * Messages never echo a caller value.
   */
  private linkedInTargetingEditRefusal(body: CampaignCreateRequest): string | null {
    const config: unknown = body?.linkedInConfig;
    if (config === null || typeof config !== 'object' || !('targetingProfileEdit' in config)) return null;
    if (!canEditLinkedInTargeting()) {
      return 'LinkedIn targeting changes are not enabled on this deployment; omit targetingProfileEdit to use the profile as configured';
    }
    const { targetingProfile, targetingProfileEdit } = config as Record<string, unknown>;
    if (targetingProfileEdit === null || typeof targetingProfileEdit !== 'object' || Array.isArray(targetingProfileEdit)) {
      return 'the targeting profile edit must be an object with id, skills and groups';
    }
    const { id, skills, groups } = targetingProfileEdit as Record<string, unknown>;
    if (typeof targetingProfile !== 'string' || id !== resolveLinkedInTargetingProfileId(targetingProfile as LinkedInTargetingProfile)) {
      return 'the targeting profile edit must be for the selected targeting profile';
    }
    const configured = getLinkedInConfig().targetingProfiles.find((profile) => profile.id === id);
    if (!configured) return 'the selected targeting profile is not configured on this deployment';
    return this.linkedInFacetRemovalRefusal('skills', skills, configured.skills) ?? this.linkedInFacetRemovalRefusal('groups', groups, configured.groups);
  }

  /**
   * Why one edited facet list is not a removal from `configured`, or `null`. The length is checked
   * first so an oversized list costs no more than the configured profile's size.
   */
  private linkedInFacetRemovalRefusal(kind: 'skills' | 'groups', value: unknown, configured: readonly string[]): string | null {
    if (!Array.isArray(value)) return `the targeting profile edit's ${kind} must be a list`;
    const notCarried = `the targeting profile edit's ${kind} may only keep entries the configured profile already carries; adding targeting is not supported`;
    if (value.length > configured.length) return notCarried;
    const seen = new Set<string>();
    for (const urn of value) {
      if (typeof urn !== 'string' || !configured.includes(urn)) return notCarried;
      if (seen.has(urn)) return `the targeting profile edit's ${kind} lists an entry more than once`;
      seen.add(urn);
    }
    return null;
  }

  /**
   * The configured catalogue with the edited profile's facets narrowed to the ones the edit kept
   * (#5546). Built FROM the configured lists, in their order and with their label, so what is sent
   * is a subset of the ConfigMap by construction as well as by `linkedInTargetingEditRefusal`.
   */
  private linkedInProfilesWithEdit(
    profiles: readonly LinkedInTargetingProfileConfig[],
    edit: LinkedInTargetingProfileEdit
  ): readonly LinkedInTargetingProfileConfig[] {
    return profiles.map((profile) =>
      profile.id === edit.id
        ? { ...profile, skills: profile.skills.filter((urn) => edit.skills.includes(urn)), groups: profile.groups.filter((urn) => edit.groups.includes(urn)) }
        : profile
    );
  }

  /**
   * `unservedMetaAssetField`'s LinkedIn sibling: the first `linkedInConfig.variants[i].imageAssetId`, or else
   * `linkedInConfig.textAds[i].imageAssetId` (#5764 row 19), this deployment cannot honour.
   */
  private unservedLinkedInAssetField(body: CampaignCreateRequest): string | null {
    if (canUseLinkedInCreativeAssets()) return null;
    const config: unknown = body?.linkedInConfig;
    if (config === null || typeof config !== 'object') return null;
    if ('variants' in config && Array.isArray(config.variants)) {
      const index = config.variants.findIndex((variant: unknown) => variant !== null && typeof variant === 'object' && 'imageAssetId' in variant);
      if (index !== -1) return `linkedInConfig.variants[${index}].imageAssetId`;
    }
    return linkedInTextAdAssetField(config);
  }

  /**
   * Whether `microsoftConfig.imageAssetId` is present while this deployment cannot honour it. `in`,
   * as for `bidding`: an explicit `imageAssetId: null` is still the field.
   */
  private unservedMicrosoftAssetField(body: CampaignCreateRequest): boolean {
    if (canUseMicrosoftCreativeAssets()) return false;
    const config: unknown = body?.microsoftConfig;
    return config !== null && typeof config === 'object' && 'imageAssetId' in config;
  }

  /**
   * Why `microsoftConfig.negativeKeywords` cannot be sent (#7011), or `null`. An absent, `null` or empty list asks for
   * nothing. Otherwise refused while `canSetMicrosoftNegativeKeywords` is off (campaign-service would refuse it with
   * its own flag off, and the legacy creator never reads it), then judged by `campaignCreateNegativeKeywordsRefusal`.
   */
  private microsoftNegativeKeywordsRefusal(body: CampaignCreateRequest): string | null {
    const config: unknown = body?.microsoftConfig;
    if (config === null || typeof config !== 'object') return null;
    const negatives: unknown = (config as Record<string, unknown>)['negativeKeywords'];
    if (negatives === undefined || negatives === null || (Array.isArray(negatives) && negatives.length === 0)) return null;
    if (!canSetMicrosoftNegativeKeywords()) {
      return 'Microsoft negative keywords at create are not enabled on this deployment; clear them, or add them from Optimize once the campaign is live';
    }
    return campaignCreateNegativeKeywordsRefusal(negatives, 'microsoft-ads');
  }

  /**
   * The first lane config carrying `bidding` while this deployment cannot honour it (see `createCampaign`), or `null`.
   * Reddit's is `redditCreateConfigRefusal`'s, judged only when the create selects Reddit.
   */
  private unservedBiddingField(body: CampaignCreateRequest): string | null {
    if (canCreateWithBidding()) return null;
    for (const key of ['linkedInConfig', 'metaConfig', 'microsoftConfig', 'twitterConfig'] as const) {
      const config: unknown = body?.[key];
      // `in`, not a truthiness test: an explicit `bidding: null` is still a bidding field, and
      // campaign-service would refuse it rather than read it as automatic.
      if (config !== null && typeof config === 'object' && 'bidding' in config) return `${key}.bidding`;
    }
    return null;
  }

  /**
   * `geoTargets` or `proximityTargets` when a Google create carries a postal-code id or a radius target
   * this deployment cannot honour (see `createCampaign`), else `null`.
   *
   * A numeric `geoTargets` entry is judged after Go's trim, as the builder judges it, so a padded id
   * cannot slip past. An EMPTY `proximityTargets` list carries nothing to drop and is let through.
   */
  private unservedGoogleGeoField(body: CampaignCreateRequest): string | null {
    if (canCreateWithFinerGoogleGeo()) return null;
    if (!Array.isArray(body?.platforms) || !body.platforms.includes('google-ads')) return null;
    const geoTargets: unknown = body?.geoTargets;
    if (Array.isArray(geoTargets) && geoTargets.some((g) => typeof g === 'string' && GOOGLE_ADS_GEO_TARGET_ID_PATTERN.test(googleAdsTrimSpace(g)))) {
      return 'geoTargets';
    }
    const proximityTargets: unknown = body?.proximityTargets;
    if (proximityTargets !== undefined && proximityTargets !== null && !(Array.isArray(proximityTargets) && proximityTargets.length === 0)) {
      return 'proximityTargets';
    }
    return null;
  }

  /**
   * `twitterConfig` or `platforms` when a request asks for X while this deployment cannot create
   * there (`canCreateTwitter`), else `null`.
   *
   * `in` for the config, as for bidding: an explicit `twitterConfig: null` is still the field. The
   * config is named first because it is the more specific answer; a bare `twitter-ads` in the
   * platform list, with no config, is named as `platforms`.
   */
  private unservedTwitterField(body: CampaignCreateRequest): string | null {
    if (canCreateTwitter()) return null;
    if (body !== null && typeof body === 'object' && 'twitterConfig' in body) return 'twitterConfig';
    if (Array.isArray(body?.platforms) && body.platforms.includes('twitter-ads')) return 'platforms';
    return null;
  }

  /**
   * The first `twitterConfig` field campaign-service would refuse, by name, or `null`.
   *
   * Only for a request that selects X with X enabled; otherwise `unservedTwitterField` has already
   * answered. Each rule is the X client's own (`CreateCampaign`, `internal/platform/twitter/client.go`)
   * except the budget floor, which is this app's house floor of 1:
   *
   * - `budgetAmount`: a finite number, at least 1 and at most `TWITTER_MAX_BUDGET`.
   * - `startDate` / `endDate`: real `YYYY-MM-DD` dates, untrimmed as Go reads them, the end strictly
   *   after the start. That the start is in the future is left to campaign-service, for the
   *   clock-boundary reason Meta's past-start check is.
   * - `tweetText`: non-blank, and within X's weighted cap once the destination link is appended
   *   (copy that carries a link of its own is judged on its own weight, see `twitterTweetTextError`).
   * - `imageAssetId`: when present, a non-blank string; whether it names an asset is upstream's call.
   * - `geoTargets` (#7015): a non-empty list only while `canSetTwitterGeoTargets` (campaign-service refuses it with
   *   its `TWITTER_CREATE_TARGETING_ENABLED` off), then `twitterGeoTargetsRefusal`, the `NormalizeCreateTargeting`
   *   rules. Whether X offers a location for a code is X's answer at create, before anything is made.
   * - `goal` / `primaryWebEventTag` (#7021): `twitterGoalRefusal`. The tag is never the request's (the BFF fills it from
   *   `CAMPAIGN_TWITTER_WEB_EVENT_TAG`), and a goal needs `canSetTwitterWebsiteConversions` to answer `on`.
   *
   * A missing `twitterConfig` with `twitter-ads` selected is NOT refused here: `hasPlatformConfig`
   * already refuses an unconfigured platform by name inside `createCampaigns`.
   */
  private twitterConfigRefusal(body: CampaignCreateRequest): { field: string; message: string } | null {
    if (!Array.isArray(body?.platforms) || !body.platforms.includes('twitter-ads')) return null;
    const config: unknown = body?.twitterConfig;
    if (config === undefined) return null;
    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
      return { field: 'twitterConfig', message: 'twitterConfig must be an object' };
    }
    const raw = config as Partial<Record<keyof TwitterCampaignCreateRequest, unknown>>;
    const budget = raw.budgetAmount;
    if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 1 || budget > TWITTER_MAX_BUDGET) {
      return {
        field: 'twitterConfig.budgetAmount',
        message: `the X daily budget must be a number from 1 to ${TWITTER_MAX_BUDGET.toLocaleString('en-US')} in the ad account's currency`,
      };
    }
    for (const key of ['startDate', 'endDate'] as const) {
      if (!this.isCalendarDate(raw[key])) {
        return { field: `twitterConfig.${key}`, message: `the X ${key === 'startDate' ? 'start' : 'end'} date must be a real date written YYYY-MM-DD` };
      }
    }
    if ((raw.endDate as string) <= (raw.startDate as string)) {
      return {
        field: 'twitterConfig.endDate',
        message:
          'the X end date must be after its start date, and X will refuse this flight. Set an end date at least one day after the start date and create again.',
      };
    }
    // Lenient: copy carrying its own link may not get the destination appended upstream, and only
    // campaign-service knows the tagged link it compares, so that case is left to it.
    const tweetError = typeof raw.tweetText === 'string' ? twitterTweetTextError(raw.tweetText, true) : 'Enter the tweet text.';
    if (tweetError !== null) return { field: 'twitterConfig.tweetText', message: tweetError };
    if ('imageAssetId' in raw && (typeof raw.imageAssetId !== 'string' || raw.imageAssetId.trim() === '')) {
      return {
        field: 'twitterConfig.imageAssetId',
        message: 'the X image must be the id of an image uploaded to this brief; omit imageAssetId for a tweet with no image',
      };
    }
    const geoTargets = raw.geoTargets;
    if (Array.isArray(geoTargets) && geoTargets.length > 0 && !canSetTwitterGeoTargets()) {
      return {
        field: 'twitterConfig.geoTargets',
        message: 'X location targeting is not enabled on this deployment; remove geoTargets, and the campaign targets every market X serves',
      };
    }
    const geoRefusal = twitterGeoTargetsRefusal(geoTargets);
    if (geoRefusal !== null) return { field: 'twitterConfig.geoTargets', message: geoRefusal };
    return twitterGoalRefusal(raw, canSetTwitterWebsiteConversions());
  }

  /** Whether an X create asks for website conversions (#7021): X selected and a non-blank `twitterConfig.goal`. */
  private twitterConfigAsksForConversions(body: CampaignCreateRequest): boolean {
    if (!Array.isArray(body?.platforms) || !body.platforms.includes('twitter-ads')) return false;
    const goal = (body?.twitterConfig as { goal?: unknown } | undefined)?.goal;
    return typeof goal === 'string' && goal.trim() !== '';
  }

  /** A real `YYYY-MM-DD` date, exactly as written: Go's `validateDate` does not trim, so neither does this. */
  private isCalendarDate(value: unknown): value is string {
    if (typeof value !== 'string' || !ISO_CALENDAR_DATE_PATTERN.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  /**
   * The first of `GOOGLE_CUTOVER_ONLY_CREATE_FIELDS` a Google create carries while this deployment
   * cannot honour it (see `createCampaign`), else `null`.
   *
   * The bidding plan and creative entries (`normalized`) count when the cutover's own normalizers
   * would send them (see the constant), or when the raw value is one the cutover's refusals name on
   * the raw body though the normalizers drop it (a malformed Demand Gen demographics object, or a
   * Demand Gen or Display ad group or ad list that is not a list). For every other entry, only a NON-EMPTY value
   * counts: absent, `null`, an empty string, `false` and an empty list ask for nothing, and the
   * legacy creator serves those
   * requests exactly as asked, so refusing one would be over-refusal. Any other present value — a
   * malformed non-list included — is a request for something the legacy creator cannot do, and is
   * named rather than dropped, as `unservedGoogleGeoField` treats a radius target.
   */
  private unservedGoogleCriteriaField(body: CampaignCreateRequest): (typeof GOOGLE_CUTOVER_ONLY_CREATE_FIELDS)[number] | null {
    if (canCreateWithGoogleCriteria()) return null;
    // The legacy creator's own platform default (`campaign-proxy.service.ts`): an omitted or empty
    // `platforms` list is a Google create there, so it is one here too, or exactly that request
    // would slip past every refusal below.
    const platforms = Array.isArray(body?.platforms) && body.platforms.length > 0 ? body.platforms : ['google-ads'];
    if (!platforms.includes('google-ads')) return null;
    const raw = body as unknown as Record<string, unknown>;
    // The keys the cutover would actually send for the `normalized` entries: its own bidding plan,
    // and every channel's creative, so a creative left behind under an unselected channel is judged
    // the way `unservedGoogleAssetField` judges it — present in the request, so asked for.
    const sent: Record<string, unknown> = { ...this.googleBidding(body) };
    for (const channel of Object.keys(GOOGLE_CREATIVE_REQUEST_KEYS) as GoogleCampaignChannel[]) {
      Object.assign(sent, this.googleCreative(body, channel));
    }
    // The Display audiences (#5262) under their request key, whenever the builder would send a list.
    if (Object.keys(this.googleDisplayAudiences(body)).length > 0) sent[GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY] = true;
    // A keyword's own bid (G8), whenever the cutover would send one: the keywords alone the legacy creator serves.
    if (Array.isArray(body?.keywords) && body.keywords.some((k) => this.googleBidAmount(k?.cpcBid) !== undefined)) sent['keywords'] = true;
    // A raw value the normalizers drop but the cutover's own refusals name on the RAW body counts too: a
    // `demandGenDemographics` that is malformed or names user lists, and a split or ad list that is not a
    // list (`googleDemandGenAdGroupsRefusal`, `googleDemandGenAdsRefusal`, `googleDisplayAdGroupsRefusal`).
    // Read only from what would be sent, each would vanish here and the legacy creator would create
    // without what was asked for. The Demand Gen audience and the Display audiences are refused on their
    // raw shape before this runs, whatever the cutover.
    // An empty string asks for nothing too: the display paths are the only string fields here. So
    // does `false`: `searchPartners` is the only boolean, and false is Google Search alone.
    const asked = (value: unknown): boolean =>
      value !== undefined && value !== null && value !== '' && value !== false && !(Array.isArray(value) && value.length === 0);
    // Each on `asked`'s terms first, so an empty list or string still asks for nothing here.
    const demographics = raw[GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY];
    if (asked(demographics) && googleDemandGenDemographicsMalformed(demographics)) sent[GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY] = true;
    for (const key of [GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY, GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY, GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY]) {
      if (asked(raw[key]) && !Array.isArray(raw[key])) sent[key] = true;
    }
    return (
      GOOGLE_CUTOVER_ONLY_CREATE_FIELDS.find((entry) => {
        if ('normalized' in entry) return entry.field in sent;
        const value = raw[entry.field];
        // The one object field asks for something when any of its four lists is asked for by the same
        // test — a malformed non-list included, named as the flat lists are.
        if (entry.field === 'displayDemographics' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
          return GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS.some((key) => asked((value as Record<string, unknown>)[key]));
        }
        return asked(value);
      }) ?? null
    );
  }

  /**
   * `metaConfig.instagramUserId`, `dsaBeneficiary` or `dsaPayor` when this deployment cannot honour
   * them, else `null`. `in`, as for the Microsoft dates below: an explicit `null` is still the field.
   */
  private unservedMetaInstagramDsaField(body: CampaignCreateRequest): string | null {
    if (canCreateMetaInstagramDsa()) return null;
    const config: unknown = body?.metaConfig;
    if (config === null || typeof config !== 'object') return null;
    for (const key of ['instagramUserId', 'dsaBeneficiary', 'dsaPayor'] as const) {
      if (key in config) return `metaConfig.${key}`;
    }
    return null;
  }

  /**
   * `microsoftConfig.startDate` or `endDate` when this deployment cannot honour them, else `null`.
   *
   * `in`, as for bidding: an explicit `startDate: null` is still the field. Off means either the
   * legacy creator serves (it never reads the dates) or campaign-service predates
   * linuxfoundation/lfx-v2-campaign-service#409 (it drops them) — a campaign with no flight either way.
   */
  private unservedMicrosoftScheduleField(body: CampaignCreateRequest): string | null {
    if (canCreateMicrosoftSchedule()) return null;
    const config: unknown = body?.microsoftConfig;
    if (config === null || typeof config !== 'object') return null;
    for (const key of ['startDate', 'endDate'] as const) {
      if (key in config) return `microsoftConfig.${key}`;
    }
    return null;
  }

  /**
   * The per-platform config envelope campaign-service expects, built from the legacy request.
   *
   * The service's `config` is an object keyed by `googleAdsConfig` / `linkedInConfig` /
   * `redditConfig` / `metaConfig` with `hsToken` as a top-level sibling. LinkedIn and Reddit carry
   * the service's own field names already, so those are projections; Google and Meta are
   * translations, because the legacy request stores their inputs in a different shape (see each
   * builder). Keys with no config are omitted rather than sent as null: the dispatcher treats an
   * absent config as "not selected", and a null one as a malformed selection.
   */
  private createConfigEnvelope(
    body: CampaignCreateRequest,
    linkedInAdAccountId: string | null = null,
    metaTargeting: MetaTargeting | null = null,
    metaAdOptions: MetaAdOptions = {},
    metaLeadFormIdToSend: string | null = null,
    metaDelivery: MetaDeliveryOptions = {},
    metaFormat: MetaAdFormat | null = null,
    emailNoteLinks: readonly string[] | null = null,
    storedIsNewsletter = false,
    metaCreateControls: MetaCreateControls = {}
  ): Record<string, unknown> {
    const envelope: Record<string, unknown> = {};
    if (body?.hsToken) envelope['hsToken'] = body.hsToken;

    const googleAdsConfig = this.buildGoogleAdsConfig(body);
    if (googleAdsConfig) envelope['googleAdsConfig'] = googleAdsConfig;

    const linkedInConfig = this.buildLinkedInConfig(body, linkedInAdAccountId);
    if (linkedInConfig) envelope['linkedInConfig'] = linkedInConfig;
    if (body?.redditConfig) envelope['redditConfig'] = body.redditConfig;

    const metaConfig = this.buildMetaConfig(body, metaTargeting, metaAdOptions, metaLeadFormIdToSend, metaDelivery, metaFormat, metaCreateControls);
    if (metaConfig) envelope['metaConfig'] = metaConfig;

    const microsoftConfig = this.buildMicrosoftConfig(body);
    if (microsoftConfig) envelope['microsoftConfig'] = microsoftConfig;

    const twitterConfig = this.buildTwitterConfig(body);
    if (twitterConfig) envelope['twitterConfig'] = twitterConfig;

    const hubspotConfig = this.buildHubSpotConfig(body, emailNoteLinks, storedIsNewsletter);
    if (hubspotConfig) envelope['hubspotConfig'] = hubspotConfig;

    return envelope;
  }

  /**
   * The addresses a staged NEWSLETTER issue may link to: the ones in its brief's notes, read from
   * the stored brief. `null` for every other create, which keeps the host rule it always had.
   *
   * A newsletter's links are on whatever sites its items live on, so the host rule (the button's
   * host, or an LF-owned domain) took the href off every one of them at this boundary, after the
   * preview had shown them. The stored notes are the authority rather than a list the request
   * carries: they are what campaign-service wrote the issue from, and a caller cannot widen them.
   *
   * Asked only for a create that stages a HubSpot email with a body, and only when the request
   * names its brief: nothing else has a body to judge. A brief that cannot be read answers `[]`,
   * so the body loses every link and its button rather than falling back to the host rule.
   *
   * `storedIsNewsletter` is the same read's answer to whether the STORED brief is a newsletter's.
   * What only a newsletter may send (its image slots, its subject-only A/B test) is gated on it,
   * not on the request's `deliveryType`: a direct request must not claim a newsletter for an
   * event brief, and a newsletter request without the hint must not lose its images.
   *
   * A failed read is not a newsletter here, which keeps the stricter event rules for a request
   * that asks for nothing a newsletter alone may send. One that does ask for it (content images, or
   * the `deliveryType` hint) is refused with a 503 instead, creating
   * nothing: staging it without those settings would give the operator a draft different from the
   * one they previewed and approved, without a word. A retry reads the brief again.
   */
  private async emailNoteLinksToVouch(
    req: Request,
    projectSlug: string,
    briefId: string,
    body: CampaignCreateRequest
  ): Promise<{ noteLinks: string[] | null; storedIsNewsletter: boolean }> {
    const none = { noteLinks: null, storedIsNewsletter: false };
    const stagesEmail = Array.isArray(body?.platforms) && body.platforms.includes('hubspot');
    const rawBody: unknown = body?.hubspotConfig?.bodyHtml;
    if (!stagesEmail || typeof rawBody !== 'string' || rawBody.trim() === '' || projectSlug === '' || !isCampaignServiceJobId(briefId)) {
      return none;
    }
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      return none;
    }
    const read = await this.campaignServiceClient.newsletterBriefNoteLinks(req, projectSlug, briefId);
    if (read?.unconfirmed && this.asksForNewsletterOnlySettings(body)) {
      throw new MicroserviceError(NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE, 503, NEWSLETTER_BRIEF_UNCONFIRMED_CODE, {
        operation: 'campaign_create',
        service: 'campaign_controller',
        path: req.path,
        clientMessage: NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE,
      });
    }
    return read ? { noteLinks: read.links, storedIsNewsletter: read.newsletter } : none;
  }

  /**
   * Whether a create asks for anything only a newsletter may stage: the request's own
   * `deliveryType: 'newsletter'` hint, or content images. Used only when the stored brief could
   * not be read, to refuse rather than stage without them. An A/B test with a subject B and no
   * body B is NOT one: an event email's test sends that shape while variant B is unfinished, and
   * the A/B gate already drops it there, as it always has.
   */
  private asksForNewsletterOnlySettings(body: CampaignCreateRequest): boolean {
    const images = body?.hubspotConfig?.bodyImages;
    return body?.deliveryType === 'newsletter' || (Array.isArray(images) && images.length > 0);
  }

  /**
   * Read the destination URL the STORED brief carries, for the pre-dispatch guard in
   * `createCampaign`.
   *
   * BY BRIEF ID whenever the request carries one, because that is the brief this create dispatches
   * against — `POST /projects/{project}/briefs/{brief_id}/campaigns`. The slug read is the
   * fallback, and only the fallback: `loadBrief` resolves `(project, event_slug, 'paid-marketing',
   * '')` to whichever row that key names now, which is normally the same brief and is not
   * guaranteed to be. Judging the slug's brief while dispatching the id's would let this guard
   * refuse a create over a URL belonging to a brief the request never mentioned — an over-refusal,
   * the one failure mode these guards must not have.
   *
   * Either read merges campaign-service's first-class `url` column over the copy nested in the
   * opaque `event_details` blob (`fromBriefResponse`), which is the same precedence the dispatcher
   * applies upstream — so what this returns is what google-ads' preflight will see.
   *
   * Also returns the event name campaign-service will compose the create's names from
   * (`CampaignBriefLoadResult.storedEventName`), for the Demand Gen name checks, so one read serves both.
   *
   * `read: false` means "could not be established", NOT "empty": nothing to look the brief up by,
   * no brief stored, a brief this build cannot open, or an upstream failure. The caller acts only
   * on `read: true`, so this guard can never invent a new failure for a create that would
   * otherwise have been dispatched.
   */
  private async readBriefDestinationUrl(
    req: Request,
    eventSlug: string,
    projectSlug: string,
    briefId = ''
  ): Promise<{ read: boolean; url: string; eventName: string }> {
    const slug = eventSlug.trim();
    const id = briefId.trim();
    if ((slug === '' && id === '') || projectSlug === '') {
      // Worth a line rather than a silent `read: false`: an absent event slug means the create
      // request itself cannot identify the brief to check, which is a different problem from a
      // brief that exists and has no URL.
      logger.warning(req, 'campaign_create', 'cannot check the brief registration URL: no brief id or event slug, or no project, on the request', {
        hasBriefId: id !== '',
        hasEventSlug: slug !== '',
        hasProjectSlug: projectSlug !== '',
      });
      return { read: false, url: '', eventName: '' };
    }

    try {
      const stored =
        id !== ''
          ? await this.campaignServiceClient.loadBriefById(req, projectSlug, id)
          : await this.campaignServiceClient.loadBrief(req, slug, projectSlug, 'paid-marketing', '');
      if (stored.status !== 'loaded' || stored.brief === null) {
        logger.warning(req, 'campaign_create', 'cannot check the brief registration URL: no readable stored brief', {
          briefId: id,
          eventSlug: slug,
          projectSlug,
          // 'off' (briefs flag off), 'none' (nothing stored), or 'unreadable' (this build cannot
          // open what is stored) — each points somewhere different.
          loadStatus: stored.status,
        });
        return { read: false, url: '', eventName: '' };
      }

      return { read: true, url: (stored.brief.eventDetails?.registrationUrl ?? '').trim(), eventName: stored.storedEventName ?? '' };
    } catch (error) {
      logger.warning(req, 'campaign_create', 'could not read the saved brief to check its registration URL; dispatching anyway', {
        briefId: id,
        eventSlug: slug,
        projectSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return { read: false, url: '', eventName: '' };
    }
  }

  /**
   * Whether a flight window is one Meta and Reddit will refuse for ending on or before its start,
   * or, with `sameDayAllowed`, one Google will refuse for ending before it.
   *
   * Answers only the question those platforms ask — Meta's and Reddit's `!endDate.After(startDate)`,
   * Google's `end.Before(start)` (#4848) — and answers `false` for anything it cannot judge with
   * certainty. That asymmetry is the point: a `true` here refuses an operator's create, so it is
   * returned ONLY for a window whose two ends are both unambiguous and genuinely reversed.
   *
   * Hence the deliberately narrow accept: both values must be strings matching `YYYY-MM-DD` with
   * real calendar components (the round-trip check rejects `2026-02-31`, which `new Date` would
   * silently roll forward to March 3 and compare as a valid date). A value this cannot parse —
   * `2026-1-2`, a number, a timestamp with a time part — returns `false` and travels on to Go
   * rather than being refused here, because a malformed date is refused upstream anyway with a
   * message that names it, and judging it here could only ever turn a named refusal into this
   * guard's different one or, worse, refuse a shape Go would have accepted.
   *
   * Once both ends are known-valid zero-padded ISO dates, a lexicographic comparison orders them
   * identically to the `time.Time` comparison upstream, so no date arithmetic is needed.
   */
  private isReversedFlightWindow(rawStart: unknown, rawEnd: unknown, options: { sameDayAllowed?: boolean } = {}): boolean {
    const asCalendarDate = (value: unknown): string | null => {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      if (!ISO_CALENDAR_DATE_PATTERN.test(trimmed)) return null;
      // Round-trip through UTC to reject a well-formed string naming a day that does not exist.
      const parsed = new Date(`${trimmed}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return null;
      return parsed.toISOString().slice(0, 10) === trimmed ? trimmed : null;
    };

    const start = asCalendarDate(rawStart);
    const end = asCalendarDate(rawEnd);
    if (start === null || end === null) return false;

    return options.sameDayAllowed === true ? end < start : end <= start;
  }

  /**
   * Describe a destination URL the way google-ads' `buildAdFinalURL` judges it, for the guard in
   * `createCampaign`.
   *
   * Returns a short shape token rather than the URL itself, because the interesting question is
   * never "what is it" but "which of the platforms' refusals does it hit": each requires an
   * absolute http/https URL with a hostname and no userinfo
   * (`internal/platform/googleads/ad_copy.go`, and the `validateAdURL` /
   * `validateRegistrationURL` siblings in microsoft, linkedin, meta and reddit). A registration
   * URL saved without a scheme is PRESENT and non-empty yet still refused, and a present/absent
   * check cannot see that.
   *
   * `ok` and `ok-http` are BOTH accepted by four of the five platforms; they are reported apart
   * only because Meta additionally requires https (`internal/platform/meta/client.go`). Callers
   * that are not deciding for Meta must treat them the same, or a plain-http brief URL would be
   * refused for platforms that would have taken it.
   */
  private describeDestinationUrl(raw: string): string {
    const value = raw.trim();
    if (value === '') return 'empty';

    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      // No scheme, or otherwise not absolute — the single most likely way an operator-typed URL
      // reaches this point looking fine and fails upstream.
      return 'not-absolute';
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return `bad-scheme:${parsed.protocol}`;
    if (parsed.hostname === '') return 'no-hostname';
    if (parsed.username !== '' || parsed.password !== '') return 'has-userinfo';
    return parsed.protocol === 'https:' ? 'ok' : 'ok-http';
  }

  /**
   * Why upstream would refuse one entry of a trimmed sitelink list, or `null` when it would not.
   *
   * `validateSitelinks`' per-entry branches in order: link text blank, over 25 runes, then a repeat
   * keyed on Go's `strings.ToLower`; the description lines both-or-neither, then each over 35 runes;
   * then the destination, judged by {@link googleSitelinkUrlRefusal}. The echo is cut short.
   */
  private googleSitelinkRefusal(sitelink: CampaignSitelink, index: number, seen: Set<string>): string | null {
    const { text, description1 = '', description2 = '', finalUrl } = sitelink;
    if (text === '') return `Google Ads sitelink ${index + 1} has no link text. Fill it in or remove the sitelink, then create again.`;
    const shown = googleAdsEchoed(text);
    const runes = [...text].length;
    if (runes > GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES) {
      return `Google Ads accepts sitelink link text of at most ${GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES} characters, and ${shown} has ${runes}. Shorten it and create again.`;
    }
    const key = googleAdsToLower(text);
    if (seen.has(key)) return `Google Ads refuses a campaign that lists the sitelink ${shown} more than once. Remove the repeat and create again.`;
    seen.add(key);

    if ((description1 === '') !== (description2 === '')) {
      return `Google Ads needs both description lines on the sitelink ${shown} or neither, and this one has just one. Fill in the other or clear both, then create again.`;
    }
    if ([description1, description2].some((line) => [...line].length > GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES)) {
      return `Google Ads accepts sitelink description lines of at most ${GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES} characters, and one on ${shown} is longer. Shorten it and create again.`;
    }
    return this.googleSitelinkUrlRefusal(finalUrl, shown);
  }

  /**
   * Why upstream would refuse a sitelink destination, or `null` when it would not.
   *
   * `validateServableURL`, then the byte bound: {@link describeDestinationUrl} plus the Go parser
   * rules `new URL()` does not share ({@link googleAdsUrlGoParseFlaw}).
   *
   * The byte bound is measured on the URL as sent. Upstream measures it after `buildTaggedFinalURL`
   * adds the utm parameters, which this does not rebuild, so a URL just under the bound can still be
   * refused upstream: a known under-refusal, documented on {@link GOOGLE_ADS_MAX_FINAL_URL_BYTES}.
   */
  private googleSitelinkUrlRefusal(finalUrl: string, shown: string): string | null {
    if (finalUrl === '') return `The Google Ads sitelink ${shown} has no destination URL. Fill it in or remove the sitelink, then create again.`;
    const shape = this.describeDestinationUrl(finalUrl);
    if ((shape !== 'ok' && shape !== 'ok-http') || googleAdsUrlGoParseFlaw(finalUrl)) {
      return `The destination URL on the Google Ads sitelink ${shown} is not a web address Google accepts. Use a full https:// address with no embedded credentials, no semicolons in the query and no stray % signs, then create again.`;
    }
    const bytes = new TextEncoder().encode(finalUrl).length;
    if (bytes > GOOGLE_ADS_MAX_FINAL_URL_BYTES) {
      return `The destination URL on the Google Ads sitelink ${shown} is ${bytes} bytes, over Google's ${GOOGLE_ADS_MAX_FINAL_URL_BYTES}-byte limit. Shorten it and create again.`;
    }
    return null;
  }

  /**
   * Whether one raw sitelink entry survives the Go decode into `googleAdsSitelinkConfig`: an object
   * (or null, which decodes to a blank sitelink) whose four fields are absent, null or text.
   */
  private isSitelinkShape(entry: unknown): boolean {
    if (entry === null) return true;
    if (typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    return (['text', 'description1', 'description2', 'finalUrl'] as const).every(
      (f) => fields[f] === undefined || fields[f] === null || typeof fields[f] === 'string'
    );
  }

  /**
   * The sitelink list as judged and dispatched: each field trimmed with Go's rules as
   * `validateSitelinks` trims it, an absent or null field read as blank. Nothing is dropped, so a
   * blank entry is refused by name. Callers have checked the shape with {@link isSitelinkShape}.
   */
  private googleSitelinkList(raw: unknown): CampaignSitelink[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const field = (name: string): string => (typeof fields[name] === 'string' ? googleAdsDecodedText(fields[name] as string) : '');
      return { text: field('text'), description1: field('description1'), description2: field('description2'), finalUrl: field('finalUrl') };
    });
  }

  /**
   * Google's config, translated from the flat legacy request.
   *
   * Google is the one platform whose inputs live on the request root rather than in a
   * `<platform>Config` object, because the legacy path had a dedicated Google endpoint. Every
   * field below is one the dispatcher reads from `config` and cannot recover from the stored
   * brief: sending nothing creates a campaign with no budget and an ad group with no criteria,
   * which per `googleAdsConfig.Keywords` "can never serve". `adoptExisting` is omitted because it
   * must default to false so a re-dispatch cannot silently rebind an existing upstream campaign.
   *
   * Budget depends on WHICH channel this config is for, and the two cases differ.
   *
   * For a SEARCH create, budget is the Search SHARE rather than the whole request budget: the
   * dispatcher creates exactly one Search campaign, so handing it the combined figure would
   * spend the demand-gen half on Search.
   *
   * For a SINGLE NON-SEARCH selection — demand-gen, performance-max, video or display — this
   * returns a config carrying the FULL budget and that `channel` — not null. Since LFXV2-3257
   * ported `createDemandGenCampaign` into campaign-service there is no Search campaign to split
   * the budget with, so the whole amount funds the one campaign being created; the same holds
   * for the three channels added alongside Demand Gen.
   *
   * A MULTI-CHANNEL selection is refused DOWNSTREAM, not before this point: the controller builds
   * the envelope (line ~304) and only then calls `createCampaigns` (line ~346), where the
   * one-Google-channel guard lives. So a multi-channel selection DOES reach this builder and
   * produces a config for whichever channel it picks, which `createCampaigns` then refuses — see
   * the inline comment below for why one-config-one-channel is a limit of this builder rather
   * than of campaign-service's schema.
   *
   * Null means UNCONFIGURED, and `createCampaign` refuses the whole create when a selected
   * platform lands here — see `hasPlatformConfig`. The refusal must happen HERE: the caller
   * passes `platforms` through unfiltered, and campaign-service reads an absent config key as a
   * zero value, so an unrefused google-ads would dispatch with budget 0 and no headlines.
   */
  private buildGoogleAdsConfig(body: CampaignCreateRequest): Record<string, unknown> | null {
    if (!body?.platforms?.includes('google-ads')) return null;

    const types = body.campaignTypes ?? [];
    // The Google channels the operator selected, in the catalogue's own order so the choice of
    // which one to build is stable rather than a function of how the form happened to emit them.
    // `sponsored` and `social` name the LinkedIn and Meta shapes and are filtered out here: they
    // are not values `googleAdsConfig.channel` accepts, and a brief that carries them alongside a
    // Google selection is ordinary.
    const selectedChannels = GOOGLE_CAMPAIGN_CHANNELS.filter((c) => types.includes(c));
    const includesSearch = selectedChannels.includes('search');

    // No Google channel selected: nothing to build. Returning null marks the platform
    // UNCONFIGURED, and `hasPlatformConfig` refuses the create rather than dispatching
    // a zero-value config.
    if (selectedChannels.length === 0) return null;

    // The operator's geo selection, which this builder used to DROP on the floor.
    //
    // campaign-service has carried `googleAdsConfig.geoTargets` since LFXV2-3283
    // (`internal/dispatch/googleads.go`), and the dispatcher passes it straight into the campaign's
    // location criteria. Omitting it is not neutral: the service ACCEPTS the empty case (so
    // pre-LFXV2-3283 callers keep working), logs "google ads campaign created with NO geo
    // targeting (it will serve wherever the ad account allows once enabled)", and creates a
    // campaign that serves worldwide. That warning is in the pod log, not in front of the operator
    // who picked a country on the Implementation tab and was never told it went nowhere.
    //
    // Normalized the way `buildMicrosoftConfig` normalizes its own list — same `META_GEO_CODE_PATTERN`,
    // same trim-and-uppercase, same `Array.isArray` guard, same shape-only judgement (whether a
    // well-formed code is one Google targets stays the upstream client's call). TWO deliberate
    // divergences, both of them the same cause: Microsoft's list is REQUIRED by its dispatcher and
    // arrives already normalized by the frontend, while Google's is OPTIONAL upstream and arrives
    // raw. So Google drops blanks (below) and accepts the empty result (further below); Microsoft
    // refuses both.
    //
    // `Array.isArray`, not `?? []`: this route has no body validator, so `geoTargets: {}` or a bare
    // `"US"` would otherwise reach `.map` and answer a malformed request with a 500. The Microsoft
    // sibling guards the same hazard the same way. A non-array takes the empty path rather than
    // `return null` — the divergence below applies here too, and an unreadable list is not grounds
    // to refuse a create Google accepts untargeted.
    const rawGeoTargets = Array.isArray(body.geoTargets) ? body.geoTargets : [];
    // Blanks are dropped BEFORE the shape test, which is the whole reason this is a filter and not
    // just a map. `countryCode` carries no validator on the Implementation tab and `canSubmit` does
    // not gate it, so a cleared or half-typed field arrives as `['']` — and `['']` failing the
    // pattern would refuse the entire create ("No configuration was built for: google-ads") for a
    // campaign that is simply untargeted, which upstream accepts (`dispatch/googleads.go:341`).
    //
    // Only BLANK STRINGS are dropped. A non-string survives the filter, maps to `''`, and fails the
    // shape test — a malformed body is still refused rather than quietly becoming an untargeted
    // campaign.
    const cleanGeoTargets = rawGeoTargets
      .filter((g) => typeof g !== 'string' || g.trim() !== '')
      .map((g) => (typeof g === 'string' ? g.trim().toUpperCase() : ''));

    // DIVERGENCE FROM THE MICROSOFT SIBLING, and it is the empty case only.
    //
    // Microsoft returns null on an empty list because its dispatcher REQUIRES geo targets, so an
    // empty list there is an unconfigurable platform. Google's does not: empty is a documented,
    // accepted input upstream. Refusing it here would convert every create that works today —
    // untargeted, but created — into "No configuration was built for: google-ads", which is a
    // regression dressed as a fix. Empty therefore omits the key and leaves today's behaviour
    // exactly as it is.
    //
    // A MALFORMED code is refused like the sibling refuses it. Dropping it silently would leave
    // the campaign untargeted while the operator believes they picked a market — the same
    // wrong-market defect, reached by a different road.
    //
    // A numeric entry passes the shape test as well: it is a raw geo target constant id, which is how
    // the Implementation tab sends a postal-code target, and upstream's `resolveGeoEntry` tells the two
    // spellings apart by exactly this shape. Whether the id is canonical is `createCampaign`'s call,
    // made by name before this config is dispatched.
    if (!cleanGeoTargets.every((g) => META_GEO_CODE_PATTERN.test(g) || GOOGLE_ADS_GEO_TARGET_ID_PATTERN.test(g))) return null;

    // A SINGLE NON-SEARCH channel gets the WHOLE budget: there is no Search campaign to fund, so
    // the split does not apply. campaign-service creates the campaign with no ad and no keywords
    // (LFXV2-3257 for Demand Gen; the same shell shape for Performance Max, Video and Display).
    //
    // TWO OR MORE Google channels together are refused DOWNSTREAM in `createCampaigns`, not before
    // this builder runs, deliberately — and the
    // reason is THIS function, not campaign-service's schema. #130 widened the slot key to
    // (brief_id, platform, variant), so a brief can now hold a Search row and a Demand Gen row
    // at once; the database does not forbid the pair.
    //
    // What forbids it is that this builder returns ONE config with ONE channel. A mixed create
    // would dispatch a single campaign and silently drop the other half — and half the budget.
    // Serving the pair means emitting two configs, which is a change here rather than a schema
    // decision. Until then a loud refusal beats a silent partial create.
    if (!includesSearch) {
      // A NON-SEARCH channel on its own: Demand Gen, Performance Max, Video or Display. All four
      // take the same shape and the WHOLE budget, for the same reason — there is no Search
      // campaign beside them to fund, so the split does not apply.
      //
      // Headlines, descriptions and keywords are deliberately ABSENT, not empty. Upstream
      // REFUSES `keywords` and `audienceSegments` on every channel but Search rather than
      // dropping them (`validateCampaignKind`, `internal/platform/googleads`), so forwarding the
      // Implementation tab's keyword list here would turn a servable create into a refusal.
      //
      // The CREATIVE is the one thing these channels take that Search's fields cannot express, and
      // it is now forwarded — `demandGenCreative`, `performanceMaxCreative` or `displayCreative`,
      // whichever matches the single selected channel. Before this it had no source on the request
      // and every non-Search create produced a campaign with no ad: billable, un-servable, and
      // reported as a success. A creative that is absent or empty still takes the old road, so an
      // operator who skips the section gets exactly the shell they got before rather than a refusal.
      //
      // `videoCreative` is NOT built, and the omission is not an oversight to be tidied up later:
      // `GOOGLE_VIDEO_CREATE_SUPPORTED` is false because the Google Ads API has no call that
      // creates a Video campaign, so `createCampaigns` refuses a `video` channel before this config
      // is ever dispatched. There is nothing for a video creative to attach to.
      const creative = this.googleCreative(body, selectedChannels[0]);
      // Normalized only — `createCampaign` names every language refusal before this is dispatched.
      const languages = this.googleLanguages(body, selectedChannels[0]);
      return {
        budget: body.budgetUsd ?? 0,
        channel: selectedChannels[0],
        // The marketing convention name (#6508), the same the Implement tab previews; campaign-service
        // builds the campaign, budget and ad group names from it and adds a short brief id
        // (lfx-v2-campaign-service#697). An older campaign-service ignores it. Left out with no event
        // name, so campaign-service keeps its own names.
        ...this.googleCampaignName(body, selectedChannels[0]),
        ...this.googleFlightWindow(body),
        ...this.googleBidding(body),
        ...(cleanGeoTargets.length > 0 ? { geoTargets: cleanGeoTargets } : {}),
        // Exclusions reach EVERY channel, radius targets every channel but Demand Gen — the two
        // halves of the same location plan are gated differently because `validateGeoPlan` gates
        // them differently. Both normalized only; `createCampaign` names every refusal first.
        ...this.googleExcludedGeoTargets(body),
        ...this.googleGeoTargetType(body),
        ...this.googleProximityTargets(body, selectedChannels[0]),
        ...this.googleAdSchedules(body, selectedChannels[0]),
        // The two halves of Performance Max's split, gated separately because upstream fences them
        // in two branches for two different reasons — either could move without the other. Both
        // normalized only; `createCampaign` names every refusal first.
        ...this.googleDeviceBidModifiers(body, selectedChannels[0]),
        ...this.googleDemographicExclusions(body, selectedChannels[0]),
        ...this.googleAdGroupDemographics(body, selectedChannels[0]),
        ...languages,
        // Sitelinks reach Demand Gen and Performance Max as well as Search, and callouts and snippets
        // Performance Max (campaign-service v1.0.31); the gate inside each helper withholds them on
        // every other channel. Normalized only — `createCampaign` names every refusal first.
        ...this.googleSitelinks(body, selectedChannels[0]),
        ...this.googleCallouts(body, selectedChannels[0]),
        ...this.googleStructuredSnippets(body, selectedChannels[0]),
        // Display alone takes placement exclusions (#462); the gate inside the helper withholds them
        // elsewhere. Normalized only — `createCampaign` names every refusal first.
        ...this.googleExcludedPlacements(body, selectedChannels[0]),
        // Display alone takes the campaign-level audiences (#5262); off Display they are refused by name
        // before this config is dispatched, so none is built there.
        ...(selectedChannels[0] === 'display' ? this.googleDisplayAudiences(body) : {}),
        ...creative,
        // After the creative they attach to. Performance Max only; normalized only — `createCampaign`
        // names every search-theme refusal first.
        ...this.googleSearchThemes(body, selectedChannels[0]),
        // The asset group's audience signal (#5262), after the themes, on the same gate.
        ...this.googlePerformanceMaxAudienceSignal(body, selectedChannels[0]),
        // Display optimized targeting and Performance Max final URL expansion (#7421): only `true`, only on
        // their own channel; omitted is today's behaviour.
        ...googleChannelSettingsFields(selectedChannels[0], body),
        // The Demand Gen channels (#7591): only on Demand Gen; `createCampaign` names every refusal first.
        ...googleDemandGenChannelsField(selectedChannels[0], body?.googleDemandGenChannels),
        // The Display frequency cap (#7531): only on Display; `createCampaign` names every refusal first.
        ...googleFrequencyCapField(selectedChannels[0], body?.googleFrequencyCap),
        // Content exclusions (#7592): only on Display and Demand Gen; `createCampaign` names every refusal first.
        ...googleContentLabelsField(selectedChannels[0], body?.googleExcludedContentLabels),
        // Advanced tracking (#7571): every channel; `createCampaign` names every refusal first.
        ...googleTrackingFields(body?.googleTracking),
        // The total budget (#7574): only on a channel that takes one; `createCampaign` names every refusal first.
        ...googleTotalBudgetField(selectedChannels[0], body?.googleLifetimeBudget),
      };
    }

    // The Search SHARE applies only when a second channel is funded alongside it. One channel
    // selected means `pct` is 100 whichever channel it is.
    const pct = selectedChannels.length > 1 ? (body.searchBudgetPct ?? 100) : 100;
    // KNOWN GAP (LFXV2-3251) — read before enabling this cutover on a non-USD account.
    //
    // `budget` is whole units of the AD ACCOUNT'S currency, not USD: "Budget is in whole units of
    // the ad ACCOUNT's currency (NOT USD — the client does no FX)" (campaign-service
    // `internal/dispatch/googleads.go:49`; `meta.go:29` says the same). This field is fed from
    // `budgetUsd`, so on a non-USD account 5000 becomes 5000 EUR/JPY rather than $5000.
    //
    // NOT fixable here: no FX conversion exists anywhere in campaign-service, and the account's
    // currency is not exposed to this application — the connection read returns no currency field,
    // so there is nothing to convert against. The real fix is either to surface the account
    // currency on the connection and convert, or to collect an account-currency amount in the UI
    // and stop calling it USD. campaign-service already made that second choice for X/Twitter
    // (`twitter.go:42`: "The old `budgetUsd` name was misleading").
    //
    // Left as-is deliberately rather than silently renamed: renaming the variable would not change
    // the denomination, and would make the gap harder to find. Every account in play today is USD.
    const budget = ((body.budgetUsd ?? 0) * pct) / 100;

    // Search always takes languages — it is the channel upstream's own header calls the one these
    // criteria were written for — so the channel gate inside the helper can only pass here. The call
    // is still made through the same helper so the two branches cannot normalize differently.
    const searchLanguages = this.googleLanguages(body, 'search');

    // Normalized only — `createCampaign` names every callout refusal before this is dispatched.
    const callouts = this.googleCallouts(body, 'search');
    // Normalized only, as the callouts are — `createCampaign` names every sitelink refusal first.
    const sitelinks = this.googleSitelinks(body, 'search');
    // Normalized only, as the extensions are — `createCampaign` names every segment refusal first.
    const audienceSegments = this.googleAudienceSegments(body);
    // Normalized only, likewise — `createCampaign` names every campaign-level list refusal first.
    const campaignAudienceSegments = this.googleCampaignAudienceSegments(body);
    // Normalized only, likewise: `createCampaign` names every excluded user list refusal first (#7134).
    const searchExclusions = this.googleSearchExcludedUserLists(body);
    // Normalized only, as the two above are — `createCampaign` names every snippet refusal first.
    const structuredSnippets = this.googleStructuredSnippets(body, 'search');
    // Normalized only, as the three above are — `createCampaign` names every call, promotion and
    // price refusal first.
    const assetExtensions = this.googleAssetExtensions(body);
    // The campaign's ad images, business logo and business name (#5262), the one creative Search
    // takes. Normalized only, as every creative is: campaign-service judges each count, shape and
    // width before the budget mutate (`validateSearchAssets`), and the Implement tab first.
    const searchAssets = this.googleCreative(body, 'search');
    // The service's keyword shape is `{text, matchType}` with an upper-case enum; the UI carries
    // `{term, matchType}` in title case alongside brief-only fields (intentLevel, notes) the
    // dispatcher has no field for.
    // A blank term is dropped, as the Implement tab drops it (#4848): campaign-service refuses it,
    // and the operator would see only the generic failure.
    const searchKeywords = (body.keywords ?? [])
      .filter((k) => typeof k?.term === 'string' && k.term.trim() !== '')
      // A keyword's own bid (G8, lfx-v2-campaign-service#872) only when one is set, so a create without
      // bids carries the keywords it always did. `createCampaign` names every bid refusal first.
      .map((k) => {
        const cpcBid = this.googleBidAmount(k.cpcBid);
        return cpcBid === undefined ? { text: k.term, matchType: k.matchType.toUpperCase() } : { text: k.term, matchType: k.matchType.toUpperCase(), cpcBid };
      });

    return {
      budget,
      // Explicit rather than relying on the upstream default. Absent means Search there
      // too, but naming it keeps the two branches of this function symmetrical and makes
      // a future default change unable to repoint this one silently.
      channel: 'search',
      // The convention campaign name (#6508), as on every other channel above.
      ...this.googleCampaignName(body, 'search'),
      ...this.googleFlightWindow(body),
      // The total budget (#7574), as on every other channel above.
      ...googleTotalBudgetField('search', body?.googleLifetimeBudget),
      ...this.googleBidding(body),
      headlines: body.headlines ?? [],
      descriptions: body.descriptions ?? [],
      // The first ad's pins (G11), here only while the campaign-level copy is the ad: with further
      // ads every group brings its own `ads`, and the pins ride on the first of them instead.
      ...(Array.isArray(body.additionalSearchAds) && body.additionalSearchAds.length > 0 ? {} : this.googleRsaPins(body)),
      // The countdown headline (G12, #7529): campaign-level, added upstream to every responsive search ad.
      ...this.googleHeadlineCountdown(body),
      // Still sent with the ad groups below: a group's own list replaces it upstream, so it only
      // matters when the campaign is one ad group.
      keywords: searchKeywords,
      ...this.googleSearchAds(body, searchKeywords),
      ...this.googleCreateNegativeKeywords(body),
      // Only `true` is sent: absent and `false` both mean Google Search only upstream (#4991).
      ...(body.searchPartners === true ? { searchPartners: true } : {}),
      // Omitted rather than sent empty, so the upstream default is reached by the same absent-key
      // route pre-LFXV2-3283 callers take. `geoTargets: []` and no key at all mean the same thing
      // to the dispatcher today; only one of them stays true if that default is ever tightened.
      ...(cleanGeoTargets.length > 0 ? { geoTargets: cleanGeoTargets } : {}),
      // Both location lists reach Search: it is the channel upstream's campaign-level geo criteria
      // were written for, so the proximity gate inside the helper can only pass here. The call is
      // still made through the same helper so the two branches cannot normalize differently.
      ...this.googleExcludedGeoTargets(body),
      ...this.googleGeoTargetType(body),
      ...this.googleProximityTargets(body, 'search'),
      ...this.googleAdSchedules(body, 'search'),
      // Search takes both halves of the criteria set — it is the channel upstream's own header calls
      // the one these criteria were written for — so the gates inside the helpers can only pass
      // here. The calls are still made through the same helpers so the two branches cannot normalize
      // differently.
      ...this.googleDeviceBidModifiers(body, 'search'),
      ...this.googleDemographicExclusions(body, 'search'),
      ...this.googleAdGroupDemographics(body, 'search'),
      ...searchLanguages,
      ...audienceSegments,
      ...campaignAudienceSegments,
      ...searchExclusions,
      // Normalized only — `createCampaign` names every shared negative keyword list refusal first.
      ...googleSharedNegativeKeywordListsPayload('search', Array.isArray(body?.sharedNegativeKeywordLists) ? body.sharedNegativeKeywordLists : []),
      ...callouts,
      ...sitelinks,
      ...structuredSnippets,
      ...assetExtensions,
      ...searchAssets,
      // Advanced tracking (#7571), as on every other channel above.
      ...googleTrackingFields(body?.googleTracking),
    };
  }

  /**
   * The Search campaign's Search partners shape, display paths, the first ad's copy width, the
   * further ads and the create-time negatives, judged in that order, or `null`. Off Search a
   * non-empty one is refused by name; on Search each goes through its shared judge. An empty path,
   * an empty list, `false` Search partners or an absent key asks for nothing on any channel.
   */
  private googleSearchAdsRefusal(body: CampaignCreateRequest, googleChannel: unknown): { field: string; message: string } | null {
    const raw = body as unknown as Record<string, unknown>;
    const asked = (value: unknown): boolean =>
      value !== undefined && value !== null && value !== '' && value !== false && !(Array.isArray(value) && value.length === 0);
    // Go decodes `searchPartners` into a `bool`, so anything else fails the whole create there.
    if (raw['searchPartners'] !== undefined && raw['searchPartners'] !== null && typeof raw['searchPartners'] !== 'boolean') {
      return { field: 'searchPartners', message: 'Google Ads Search partners must be true or false.' };
    }
    const onSearch = typeof googleChannel === 'string' && (GOOGLE_CHANNELS_WITH_SEARCH_ADS as readonly string[]).includes(googleChannel);
    // Each with what it asks for and how to take it back, so a checkbox is not told to be removed.
    const fields = [
      ['path1', 'display paths', 'Clear the display path'],
      ['path2', 'display paths', 'Clear the display path'],
      ['additionalSearchAds', 'more than one responsive search ad', 'Remove the extra ads'],
      ['negativeKeywords', 'negative keywords at create', 'Clear the negative keywords'],
      ['searchPartners', 'Search partners', 'Untick Search partners'],
      ['headlinePins', 'pinned headlines', 'Unpin the headlines'],
      ['descriptionPins', 'pinned descriptions', 'Unpin the descriptions'],
      ['headlineCountdown', 'a countdown headline', 'Turn the countdown off'],
    ] as const;
    if (!onSearch) {
      const offSearch = fields.find(([field]) => asked(raw[field]));
      if (offSearch === undefined) return null;
      const channelLabel =
        typeof googleChannel === 'string' ? (GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel) : 'this';
      return {
        field: offSearch[0],
        message: `Google Ads takes ${offSearch[1]} only on Search campaigns, not on ${channelLabel} campaigns. ${offSearch[2]} or pick Search, then create again.`,
      };
    }
    // Path 1 judged alone first, so a refusal is filed under the field it is about.
    const path1Refusal = googleSearchAdPathsRefusal(raw['path1'], undefined);
    if (path1Refusal) return { field: 'path1', message: path1Refusal };
    const path2Refusal = googleSearchAdPathsRefusal(raw['path1'], raw['path2']);
    if (path2Refusal) return { field: 'path2', message: path2Refusal };
    // The first ad's campaign-level copy, for display width: campaign-service's `callerCopy` refuses
    // an over-wide line on every Search ad, with one ad or three, and the form's maxlength counts
    // characters rather than Google's width. Filed under the field the line is in.
    const headlineRefusal = googleSearchAdCopyWidthRefusal(raw['headlines'], [], 'ad 1');
    if (headlineRefusal) return { field: 'headlines', message: headlineRefusal };
    const descriptionRefusal = googleSearchAdCopyWidthRefusal([], raw['descriptions'], 'ad 1');
    if (descriptionRefusal) return { field: 'descriptions', message: descriptionRefusal };
    const adsRefusal = googleAdditionalSearchAdsRefusal(raw['additionalSearchAds']);
    if (adsRefusal) return { field: 'additionalSearchAds', message: adsRefusal };
    // The further ads' own pins (#7469), each judged on that ad's lines.
    const adsPinsRefusal = googleAdditionalSearchAdsPinsRefusal(raw['additionalSearchAds']);
    if (adsPinsRefusal) return { field: 'additionalSearchAds', message: adsPinsRefusal };
    const negativesRefusal = googleCreateNegativeKeywordsRefusal(raw['negativeKeywords']);
    if (negativesRefusal) return { field: 'negativeKeywords', message: negativesRefusal };
    // The first ad's pins (G11), on the lines it sends, and each keyword's own bid (G8) under the plan's strategy.
    const headlinePinsRefusal = googleRsaPinsRefusal('headline', raw['headlines'], raw['headlinePins']);
    if (headlinePinsRefusal) return { field: 'headlinePins', message: headlinePinsRefusal };
    const descriptionPinsRefusal = googleRsaPinsRefusal('description', raw['descriptions'], raw['descriptionPins']);
    if (descriptionPinsRefusal) return { field: 'descriptionPins', message: descriptionPinsRefusal };
    // The countdown headline (G12), judged against every ad it is added to: the first ad's campaign-level
    // copy, then each further ad's own.
    const extraAds = Array.isArray(raw['additionalSearchAds']) ? (raw['additionalSearchAds'] as Record<string, unknown>[]) : [];
    const adHeadlines = [raw['headlines'], ...extraAds.map((ad) => ad?.['headlines'])].map((lines) => (Array.isArray(lines) ? lines : []));
    const adHeadlinePins = [raw['headlinePins'], ...extraAds.map((ad) => ad?.['headlinePins'])];
    const countdownRefusal = googleCountdownRefusal(raw['headlineCountdown'], new Date().toISOString().slice(0, 10), adHeadlines, adHeadlinePins);
    if (countdownRefusal) return { field: 'headlineCountdown', message: countdownRefusal };
    const keywords = Array.isArray(raw['keywords']) ? (raw['keywords'] as Record<string, unknown>[]) : [];
    const wireKeywords = keywords.map((k) => ({
      text: k?.['term'],
      matchType: typeof k?.['matchType'] === 'string' ? k['matchType'] : '',
      cpcBid: k?.['cpcBid'],
    }));
    // Judged on the strategy `googleBidding` forwards, as upstream receives it, not on the raw body.
    const keywordBidsRefusal = googleKeywordBidsRefusal(wireKeywords, this.googleBidding(body)['biddingStrategy']);
    if (keywordBidsRefusal) return { field: 'keywords', message: keywordBidsRefusal };
    return null;
  }

  /**
   * Why campaign-service would refuse this create's named Display ad groups (#475), or `null`.
   *
   * Judged only on a Display create and only on what {@link googleCreative} would SEND. First the
   * campaign-level refusal `validateDisplayAdGroups` opens with: the list replaces the single ad group, so
   * it is refused beside `displayCreative`. Then every rule of the list itself through
   * `googleDisplayAdGroupsRefusal`. The campaign-level Display audience lists upstream also refuses beside
   * it are judged with the audiences, after this (`googleDisplayAudiencesRefusal`).
   *
   * `eventName` is {@link googleAdGroupEventName}'s: the stored brief's, which campaign-service composes
   * each full name from (`decodeBriefFields`), or the request's when the brief cannot be read.
   */
  private googleDisplayAdGroupsRefusal(body: CampaignCreateRequest, googleChannel: unknown, eventName: string): string | null {
    if (googleChannel !== 'display') return null;
    // Judged on the RAW value first: normalization drops anything that is not a list, which would read a
    // malformed `displayAdGroups` as no split rather than refusing it as campaign-service does.
    const raw: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
    if (raw !== undefined && raw !== null && !Array.isArray(raw)) return googleDisplayAdGroupsRefusal(eventName, raw);
    const sent = this.googleCreative(body, 'display');
    const groups = sent[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
    if (groups === undefined) return null;
    if (sent[GOOGLE_CREATIVE_REQUEST_KEYS['display']] !== undefined) {
      return 'Display ad groups replace the single Display ad, so the campaign-level Display ad must be empty. Set the ad on each ad group instead.';
    }
    return googleDisplayAdGroupsRefusal(eventName, groups);
  }

  /**
   * Why campaign-service would refuse this create's Display placement exclusions (#462), or `null`.
   * An absent, `null` or empty list asks for nothing on any channel. Anything else that is not a list
   * of strings is refused on every channel, as Go's decode into `[]string` refuses it. Off Display a
   * non-empty list is refused by name (`validateDisplayTargeting`); on Display every entry goes through
   * `googleExcludedPlacementsRefusal`, which mirrors `validateExcludedPlacements`.
   */
  private googleExcludedPlacementsRefusal(body: CampaignCreateRequest, googleChannel: unknown): string | null {
    const raw: unknown = (body as unknown as Record<string, unknown>)['excludedPlacements'];
    if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) return null;
    if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) return googleExcludedPlacementsRefusal(raw);
    if (typeof googleChannel === 'string' && !(GOOGLE_CHANNELS_WITH_PLACEMENT_EXCLUSIONS as readonly string[]).includes(googleChannel)) {
      const channelLabel = GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel;
      return `Google Ads takes placement exclusions only on Display campaigns, not on ${channelLabel} campaigns. Clear them or pick Display, then create again.`;
    }
    return googleExcludedPlacementsRefusal(raw);
  }

  /**
   * The convention campaign name for one Google channel (#6508), or nothing without an event name. Its
   * Targeting segment is the create's choice (#7193); an absent or unknown one reads as Prospecting.
   */
  private googleCampaignName(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { campaignName?: string } {
    const campaignName = googleCampaignConventionName({
      eventName: body.eventName,
      countryCode: body.countryCode,
      channel,
      eventYear: body.eventYear,
      targeting: body.googleTargeting,
    });
    return campaignName === '' ? {} : { campaignName };
  }

  /**
   * `excludedPlacements` as dispatched (#462), spread-ready, on Display alone: strings only, each
   * trimmed as Go trims it. Blanks are KEPT so they are refused by name, and repeats are kept for
   * upstream to fold. `{}` when empty, so a create without the list is byte-identical to one made
   * before it existed.
   */
  private googleExcludedPlacements(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { excludedPlacements?: string[] } {
    if (!(GOOGLE_CHANNELS_WITH_PLACEMENT_EXCLUSIONS as readonly string[]).includes(channel)) return {};
    const raw: unknown = body?.excludedPlacements;
    if (!Array.isArray(raw)) return {};
    const placements = raw.filter((entry): entry is string => typeof entry === 'string').map((entry) => googleAdsTrimSpace(entry));
    return placements.length > 0 ? { excludedPlacements: placements } : {};
  }

  /**
   * Why campaign-service would refuse this create's Display audiences (#5262), or `null`. Judged on what
   * the builder would SEND: off Display a `displayAudiences` holding any entry, or a `displayAdGroups` entry
   * holding a list, is refused by name (`validateDisplayTargeting` refuses `customAudiences`,
   * `customAffinities`, `userInterests` and `excludedAudienceSegments` off Display, the BFF never sends its
   * Display user lists there, and it builds no named Display group there, so a group's lists would be dropped); on
   * Display the campaign-level lists and each named group's go through `googleDisplayAudiencesRefusal`.
   */
  private googleDisplayAudiencesRefusal(body: CampaignCreateRequest, googleChannel: unknown): string | null {
    const campaign = this.googleDisplayAudiences(body);
    if (googleChannel !== 'display') {
      // A named Display ad group's lists count too: off Display no group is built, so they would be dropped.
      const rawGroups: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
      const groupLists = Array.isArray(rawGroups) && rawGroups.some((group: unknown) => Object.keys(this.googleDisplayAudienceLists(group, false)).length > 0);
      if ((Object.keys(campaign).length === 0 && !groupLists) || typeof googleChannel !== 'string') return null;
      const channelLabel = GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel;
      return `Google Ads takes these audiences only on Display campaigns, not on ${channelLabel} campaigns. Remove them or pick Display, then create again.`;
    }
    const groups = this.googleCreative(body, 'display')[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY] as GoogleDisplayAudienceLists[] | undefined;
    return googleDisplayAudiencesRefusal(campaign, groups);
  }

  /**
   * `displayAudiences` as dispatched (#5262), spread-ready under the top-level `googleAdsConfig` names: each
   * list a string list, each entry trimmed as Go trims it, blanks KEPT so they are refused by name and
   * repeats kept for upstream to fold, and an empty list omitted. `{}` when nothing is left, so a create
   * without them is byte-identical to one made before they existed. The channel fence is the caller's.
   */
  private googleDisplayAudiences(body: CampaignCreateRequest): GoogleDisplayCampaignAudiences {
    return this.googleDisplayAudienceLists((body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY], true);
  }

  /**
   * The Display audience lists of one raw object, normalized as {@link googleDisplayAudiences} says: the
   * five targeting lists, and the campaign's `excludedAudienceSegments` when `withExclusions`.
   */
  private googleDisplayAudienceLists(raw: unknown, withExclusions: boolean): GoogleDisplayCampaignAudiences {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const source = raw as Record<string, unknown>;
    const keys: (keyof GoogleDisplayCampaignAudiences)[] = GOOGLE_DISPLAY_AUDIENCE_KINDS.map((entry) => entry.kind);
    if (withExclusions) keys.push('excludedAudienceSegments');
    const out: GoogleDisplayCampaignAudiences = {};
    for (const key of keys) {
      const list = source[key];
      if (!Array.isArray(list)) continue;
      const entries = list.filter((entry): entry is string => typeof entry === 'string').map((entry) => googleAdsTrimSpace(entry));
      if (entries.length > 0) out[key] = entries;
    }
    return out;
  }

  /**
   * Why campaign-service would refuse this create's Demand Gen video ad (#5226), or `null`.
   *
   * Judged only on a Demand Gen create, and only on what {@link googleCreative} would SEND: on any
   * other channel the video ad is not put on the wire, as an image creative left under an unselected
   * channel is not. Two refusals: an image ad beside the video ad — upstream builds ONE ad from the
   * pair and refuses both (`errDemandGenTwoCreatives`) — and every rule of the ad itself, through
   * `googleDemandGenVideoCreativeRefusal`, which mirrors `validateDemandGenVideoSpec`.
   */
  private googleDemandGenVideoRefusal(body: CampaignCreateRequest, googleChannel: unknown): string | null {
    if (googleChannel !== 'demand-gen') return null;
    const sent = this.googleCreative(body, 'demand-gen');
    const video = sent[GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY];
    if (video === undefined) return null;
    if (sent[GOOGLE_CREATIVE_REQUEST_KEYS['demand-gen']] !== undefined) {
      return 'A Demand Gen campaign takes an image ad or a video ad, not both. Clear one of them and create again.';
    }
    return googleDemandGenVideoCreativeRefusal(video);
  }

  /**
   * The event name the Demand Gen ad group and ad names (#5226) and the named Display ad group names
   * (#475) are judged on: the one campaign-service composes them from, which is the STORED brief's
   * (`decodeBriefFields`), not the request's `eventName`. Read on a Demand Gen or Display create only,
   * through the one read the destination check below makes on every cutover create anyway. When the
   * brief cannot be read, the request's name is used, as before, so this never adds a refusal of its own.
   */
  private async googleAdGroupEventName(
    body: CampaignCreateRequest,
    googleChannel: unknown,
    readStoredBrief: () => Promise<{ read: boolean; eventName: string }>
  ): Promise<string> {
    const requested = typeof body?.eventName === 'string' ? body.eventName : '';
    if (googleChannel !== 'demand-gen' && googleChannel !== 'display') return requested;
    const stored = await readStoredBrief();
    return stored.read ? stored.eventName : requested;
  }

  /**
   * Why campaign-service would refuse this create's `demandGenAds` (#5226), several named ads for the
   * single Demand Gen ad group, or `null`. Judged on the RAW value first, as the ad groups are, then on
   * what {@link googleCreative} would SEND: the list replaces the single ad, so it is refused beside
   * either creative (beside `demandGenAdGroups`, {@link googleDemandGenAdGroupsRefusal} has refused it
   * already), then every rule of the list through `googleDemandGenAdsRefusal`.
   */
  private googleDemandGenAdsRefusal(body: CampaignCreateRequest, googleChannel: unknown, eventName: string): string | null {
    if (googleChannel !== 'demand-gen') return null;
    const owner = 'the Demand Gen ad group';
    const raw: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY];
    if (raw !== undefined && raw !== null && !Array.isArray(raw)) return googleDemandGenAdsRefusal(owner, '', raw);
    const sent = this.googleCreative(body, 'demand-gen');
    const ads = sent[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY];
    if (ads === undefined) return null;
    if (sent[GOOGLE_CREATIVE_REQUEST_KEYS['demand-gen']] !== undefined || sent[GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY] !== undefined) {
      return "Demand Gen ads replace the single Demand Gen ad, so the campaign-level image ad and video ad must be empty. Set each ad's creative instead.";
    }
    // The group is named by its Targeting label alone on a convention-named campaign, and
    // `<event> - Demand Gen | <label>` without one (#7206): bound each ad by the name it will get.
    const conventionNamed = this.googleCampaignName(body, 'demand-gen').campaignName !== undefined;
    return googleDemandGenAdsRefusal(owner, googleDemandGenSingleAdGroupBoundName(eventName, conventionNamed, body.googleTargeting), ads);
  }

  /**
   * Why campaign-service would refuse this create's Demand Gen audiences (#5244), or `null`: on a Demand
   * Gen create only, as the ad groups are. A RAW value that is not a string was refused before this runs,
   * right after the access check (`googleDemandGenAudienceTypeRefusal`), so this judges what
   * {@link googleCreative} would SEND (the single ad group's beside the groups, then each value's shape)
   * through `googleDemandGenAudiencesRefusal`.
   */
  private googleDemandGenAudienceRefusal(body: CampaignCreateRequest, googleChannel: unknown): string | null {
    if (googleChannel !== 'demand-gen') return null;
    const sent = this.googleCreative(body, 'demand-gen');
    const groups = sent[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY];
    return googleDemandGenAudiencesRefusal(sent[GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY], Array.isArray(groups) ? groups : undefined);
  }

  /**
   * The field a Demand Gen refusal is reported against (#1614): the video ad's `callToAction` when the
   * refusal is about it, else the enclosing key it was judged under. The video ad, ad and ad group
   * judges each check the call to action LAST, as campaign-service's `validateDemandGenVideoSpec` does,
   * and end their sentence with {@link GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL}, so keeping their
   * order and naming the field here reports the control to change without reordering upstream's checks.
   */
  private googleCallToActionField(enclosing: string, refusal: string): string {
    return refusal.endsWith(GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL) ? 'callToAction' : enclosing;
  }

  /**
   * Why campaign-service would refuse this create's named Demand Gen ad groups (#5226), or `null`.
   *
   * Judged, like the video ad, only on a Demand Gen create and only on what {@link googleCreative}
   * would SEND. First the campaign-level refusal `validateDemandGenAdGroups` opens with: the list
   * replaces the single ad group, so it is refused beside either creative and beside `demandGenAds`.
   * Then every rule of the list itself through `googleDemandGenAdGroupsRefusal`: the cap of 5, a blank,
   * over-long or repeated name, and each group's one ad or several `ads`. `demandGenAudience`, which
   * upstream refuses beside the list too, is judged first, by {@link googleDemandGenAudienceRefusal}.
   *
   * `eventName` is {@link googleAdGroupEventName}'s, which the full names are measured on.
   */
  private googleDemandGenAdGroupsRefusal(body: CampaignCreateRequest, googleChannel: unknown, eventName: string): string | null {
    if (googleChannel !== 'demand-gen') return null;
    // Judged on the RAW value first: normalization drops anything that is not a list, which would read
    // a malformed `demandGenAdGroups` as no split rather than refusing it as campaign-service does.
    const raw: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY];
    if (raw !== undefined && raw !== null && !Array.isArray(raw)) return googleDemandGenAdGroupsRefusal(eventName, raw);
    // A group's `ads` on the same terms: normalization drops one that is not a list.
    if (Array.isArray(raw)) {
      for (const [index, group] of raw.entries()) {
        const ads: unknown = group !== null && typeof group === 'object' ? (group as Record<string, unknown>)['ads'] : undefined;
        if (ads !== undefined && ads !== null && !Array.isArray(ads)) return googleDemandGenAdsRefusal(`Demand Gen ad group ${index + 1}`, '', ads);
      }
    }
    const sent = this.googleCreative(body, 'demand-gen');
    const groups = sent[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY];
    if (groups === undefined) return null;
    if (
      sent[GOOGLE_CREATIVE_REQUEST_KEYS['demand-gen']] !== undefined ||
      sent[GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY] !== undefined ||
      sent[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY] !== undefined
    ) {
      return 'Demand Gen ad groups replace the single Demand Gen ad group, so the campaign-level image ad, video ad and ads must be empty. Set the ads on each ad group instead.';
    }
    return googleDemandGenAdGroupsRefusal(eventName, groups);
  }

  /**
   * The Search campaign's ads as campaign-service takes them, spread-ready.
   *
   * The first ad's display paths go out as the campaign-level `path1`/`path2`, trimmed and omitted
   * when blank. With no further ad that is all: `headlines`/`descriptions` build the one ad exactly as
   * before. With one or two more, every ad goes into ONE named ad group, the first built from the
   * campaign-level copy, so the campaign is one ad group of up to three ads; its keywords, bid and
   * audiences are not repeated there because upstream inherits each from the campaign level. An ad
   * that sets no path of its own inherits the campaign-level pair upstream.
   *
   * When the keywords split by theme (#6872, `googleSearchKeywordGroups`), the campaign is instead two
   * named ad groups, `Event` and `Topics`, each with its own keywords and every ad, so the copy is the
   * same in both. With no further ad a group carries no `ads`, and upstream builds its one ad from the
   * campaign-level copy, as it does for the single group.
   *
   * Normalized only — blank lines dropped, text trimmed — as `createCampaign` names every refusal first.
   */
  private googleSearchAds(body: CampaignCreateRequest, keywords: readonly { text: string; matchType: string }[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const path1 = typeof body.path1 === 'string' ? googleAdsTrimSpace(body.path1) : '';
    const path2 = typeof body.path2 === 'string' ? googleAdsTrimSpace(body.path2) : '';
    if (path1 !== '') out['path1'] = path1;
    if (path2 !== '') out['path2'] = path2;
    const extra = Array.isArray(body.additionalSearchAds) ? body.additionalSearchAds : [];
    const groups = googleSearchKeywordGroups(keywords, (keyword) => keyword.text, body.eventName);
    if (extra.length === 0 && groups === null) return out;
    const lines = (list: unknown): string[] =>
      Array.isArray(list)
        ? list
            .filter((line): line is string => typeof line === 'string')
            .map((line) => googleAdsTrimSpace(line))
            .filter((line) => line !== '')
        : [];
    const ad = (headlines: unknown, descriptions: unknown, adPath1: unknown, adPath2: unknown): Record<string, unknown> => {
      const p1 = typeof adPath1 === 'string' ? googleAdsTrimSpace(adPath1) : '';
      const p2 = typeof adPath2 === 'string' ? googleAdsTrimSpace(adPath2) : '';
      return { headlines: lines(headlines), descriptions: lines(descriptions), ...(p1 !== '' ? { path1: p1 } : {}), ...(p2 !== '' ? { path2: p2 } : {}) };
    };
    const ads =
      extra.length === 0
        ? {}
        : {
            ads: [
              { ...ad(body.headlines, body.descriptions, body.path1, body.path2), ...this.googleRsaPins(body) },
              // Each further ad with its own pins (#7469); an ad never inherits the first ad's.
              ...extra.map((entry) => ({ ...ad(entry?.headlines, entry?.descriptions, entry?.path1, entry?.path2), ...this.googleRsaPins(entry) })),
            ],
          };
    out['adGroups'] =
      groups === null
        ? [{ name: GOOGLE_SEARCH_AD_GROUP_NAME, ...ads }]
        : [
            { name: GOOGLE_SEARCH_EVENT_AD_GROUP_NAME, keywords: groups.event, ...ads },
            { name: GOOGLE_SEARCH_TOPICS_AD_GROUP_NAME, keywords: groups.topics, ...ads },
          ];
    return out;
  }

  /** `headlineCountdown` spread-ready (G12, #7529): the key only when the body asks for a countdown. */
  private googleHeadlineCountdown(body: CampaignCreateRequest): { headlineCountdown?: GoogleHeadlineCountdown } {
    const countdown = googleCountdownWire(body.headlineCountdown);
    return countdown === null ? {} : { headlineCountdown: countdown };
  }

  /**
   * One responsive search ad's pins (G11, lfx-v2-campaign-service#872) — the first ad's on the body, or a
   * further ad's on its entry (#7469) — spread-ready: each list only when it has an entry, trimmed, so a
   * create with no pins is the request it was before. `createCampaign` names every pin refusal first
   * (`googleRsaPinsRefusal`, `googleAdditionalSearchAdsPinsRefusal`).
   */
  private googleRsaPins(source: Pick<CampaignSearchAdRequest, 'headlinePins' | 'descriptionPins'> | null | undefined): {
    headlinePins?: GoogleRsaTextPin[];
    descriptionPins?: GoogleRsaTextPin[];
  } {
    const clean = (list: unknown): GoogleRsaTextPin[] =>
      Array.isArray(list)
        ? list
            .filter((p): p is GoogleRsaTextPin => typeof p?.text === 'string' && typeof p?.pinnedField === 'string')
            .map((p) => ({ text: googleAdsTrimSpace(p.text), pinnedField: p.pinnedField.trim().toUpperCase() }))
        : [];
    const headlinePins = clean(source?.headlinePins);
    const descriptionPins = clean(source?.descriptionPins);
    return { ...(headlinePins.length > 0 ? { headlinePins } : {}), ...(descriptionPins.length > 0 ? { descriptionPins } : {}) };
  }

  /**
   * The create-time negative keywords as campaign-service takes them — `{ text, matchType }` with the
   * match type upper-cased, as `keywords` is — or `{}` when there are none. Each text has its
   * whitespace collapsed and trimmed, as `parseNegativeKeywordInput` normalises it.
   */
  private googleCreateNegativeKeywords(body: CampaignCreateRequest): Record<string, unknown> {
    const list = Array.isArray(body.negativeKeywords) ? body.negativeKeywords : [];
    const negativeKeywords = list
      .filter((kw) => typeof kw?.text === 'string' && typeof kw?.matchType === 'string')
      .map((kw) => ({ text: kw.text.replace(/\s+/g, ' ').trim(), matchType: kw.matchType.toUpperCase() }))
      .filter((kw) => kw.text !== '');
    return negativeKeywords.length > 0 ? { negativeKeywords } : {};
  }

  /**
   * The Search ad group's audience segments, spread-ready, or `{}` when the request names none.
   *
   * Search only, so only the Search branch calls it: `createCampaign` refuses segments on any other
   * channel by name, because upstream fails the whole create there. Omitted rather than sent empty,
   * the absent-key route every caller predating the field takes.
   */
  private googleAudienceSegments(body: CampaignCreateRequest): { audienceSegments?: string[] } {
    const clean = this.googleAudienceSegmentList(body?.audienceSegments);
    return clean.length > 0 ? { audienceSegments: clean } : {};
  }

  /**
   * The Search campaign's campaign-level user lists, spread-ready, or `{}` when the request names none
   * (lfx-v2-campaign-service#525). Search only, as {@link googleAudienceSegments} is: `createCampaign`
   * refuses them on any other channel by name. Trimmed as that list is; repeats are kept for upstream
   * to collapse (`search_campaign_audiences.go:105-107`). Omitted rather than sent empty, so a create
   * without lists is the request it was before the field existed.
   */
  private googleCampaignAudienceSegments(body: CampaignCreateRequest): { campaignAudienceSegments?: string[] } {
    const clean = this.googleAudienceSegmentList(body?.campaignAudienceSegments);
    return clean.length > 0 ? { campaignAudienceSegments: clean } : {};
  }

  /**
   * The Search campaign's excluded user lists (#7134), spread-ready as upstream's `excludedAudienceSegments`
   * (lfx-v2-campaign-service#765), or `{}` when the request names none. Search only: only the Search branch
   * calls it, and `createCampaign` refuses the field on any other channel. Trimmed as the observed lists are.
   */
  private googleSearchExcludedUserLists(body: CampaignCreateRequest): { excludedAudienceSegments?: string[] } {
    const clean = this.googleAudienceSegmentList(body?.searchExcludedAudienceSegments);
    return clean.length > 0 ? { excludedAudienceSegments: clean } : {};
  }

  /**
   * Why upstream would refuse the request's `campaignAudienceSegments`, or `null`: each branch of
   * `validateCampaignAudienceSegments` it can judge, in its order (see the call site). `raw` is the
   * present, non-null value.
   */
  private googleCampaignAudienceSegmentsRefusal(body: CampaignCreateRequest, raw: unknown, googleChannel: unknown): string | null {
    // The Go decode into `[]string` refuses a non-list or a non-string entry before any rule runs.
    if (!Array.isArray(raw) || raw.some((s) => typeof s !== 'string')) {
      return 'Google Ads campaign audience lists must be a list of user list resource names.';
    }
    const segments = this.googleAudienceSegmentList(raw);
    if (segments.length === 0 || typeof googleChannel !== 'string') return null;
    if (!(GOOGLE_CHANNELS_WITH_AUDIENCE_SEGMENTS as readonly string[]).includes(googleChannel)) {
      const label = GOOGLE_CAMPAIGN_CHANNEL_LABELS[googleChannel as GoogleCampaignChannel] ?? googleChannel;
      return `Google Ads observes user lists on the whole campaign only on Search campaigns, not on ${label} campaigns. Remove the lists or pick Search, then create again.`;
    }
    if (this.googleAudienceSegmentList(body?.audienceSegments).length > 0) {
      return 'Google Ads observes a user list at one level only, so a campaign cannot carry campaign-level lists (campaignAudienceSegments) and ad group audience segments (audienceSegments) together. Keep the lists in one of them and create again.';
    }
    const refusal = googleCampaignAudienceSegmentsRefusal(segments);
    if (refusal === null) return null;
    if (refusal.rule === 'entries') {
      return `Google Ads accepts at most ${GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES} campaign audience list entries (${GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS} different lists), and this one has ${refusal.count}. Remove some and create again.`;
    }
    if (refusal.rule === 'lists') {
      return `Google Ads accepts at most ${GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS} different user lists on one campaign, and this one has ${refusal.count}. Remove some and create again.`;
    }
    const at = `campaign audience list ${refusal.position}`;
    switch (refusal.fault) {
      case 'blank':
        return `Google Ads campaign audience lists cannot include a blank entry (${at}). Remove it and create again.`;
      case 'shape':
        return `The Google Ads ${at} is not a user list resource name. Use the form customers/{customerId}/userLists/{id}, with the customer id written without dashes, and create again.`;
      case 'notUserList':
        return `The Google Ads ${at} is not a user list. A Search campaign observes only user lists, customers/{customerId}/userLists/{id}; Google refuses a custom audience there. Replace it with a user list and create again.`;
      case 'id':
        return `The Google Ads ${at} has a list id that is not written as Google returns it: a positive number with no leading zeros. Pick the list again, or correct its id, and create again.`;
    }
  }

  /**
   * The segment list as dispatched: strings only (`createCampaign` refuses anything else first),
   * each trimmed with Go's rules as `validateAudienceSegments` trims it. Blanks are KEPT so they are
   * refused by name, and repeats are kept for upstream to collapse.
   */
  private googleAudienceSegmentList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((s): s is string => typeof s === 'string').map((s) => googleAdsTrimSpace(s));
  }

  /**
   * Why upstream would refuse one entry of a trimmed segment list, or `null` when it would not.
   *
   * `validateAudienceSegments`' per-entry branches in order: blank, then a resource name that is not
   * `customers/{id}/userLists/{id}`, with a well-formed custom audience named for what it is —
   * upstream parses one and refuses it on Search. The echo is cut short: the text comes from an
   * unvalidated body.
   */
  private googleAudienceSegmentRefusal(segment: string, index: number): string | null {
    if (segment === '') return `Google Ads audience segments cannot include a blank entry (segment ${index + 1}). Remove it and create again.`;
    if (GOOGLE_ADS_USER_LIST_RESOURCE_PATTERN.test(segment)) return null;
    const shown = googleAdsEchoed(segment);
    if (GOOGLE_ADS_CUSTOM_AUDIENCE_RESOURCE_PATTERN.test(segment)) {
      return `Google Ads cannot target the custom audience ${shown} on a Search campaign — only user lists are accepted. Replace it with a user list and create again.`;
    }
    return `The Google Ads audience segment ${shown} is not a user list resource name. Use the form customers/{customerId}/userLists/{id}, with the customer id written without dashes, and create again.`;
  }

  /**
   * The campaign's callout extensions, spread-ready, or `{}` when the request names none or the
   * channel cannot take them.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS}: Search and Performance Max,
   * where `validateAssetPlan` accepts them. For any other channel `createCampaign` refuses callouts by
   * name first, because `validateAssetPlan` fails the whole create there. Omitted rather than sent
   * empty, the absent-key route every caller predating the field takes.
   */
  private googleCallouts(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { callouts?: string[] } {
    if (!(GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS as readonly string[]).includes(channel)) return {};
    const clean = this.googleCalloutList(body?.callouts);
    return clean.length > 0 ? { callouts: clean } : {};
  }

  /**
   * The callout list as dispatched: strings only (`createCampaign` refuses anything else first),
   * each trimmed with Go's rules as `validateCallouts` trims it. Blanks are KEPT so they are refused
   * by name; upstream refuses them too ("callout %d is empty").
   */
  private googleCalloutList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((c): c is string => typeof c === 'string').map((c) => googleAdsDecodedText(c));
  }

  /**
   * Why upstream would refuse one entry of a trimmed callout list, or `null` when it would not.
   *
   * `validateCallouts`' per-entry branches in order: blank, then the rune bound (`[...text]`, which
   * counts code points as `utf8.RuneCountInString` does), then a repeat keyed on Go's
   * `strings.ToLower`. `seen` carries the keys across entries. The echo is cut short: the text comes
   * from an unvalidated body.
   */
  private googleCalloutRefusal(callout: string, index: number, seen: Set<string>): string | null {
    if (callout === '') return `Google Ads callouts cannot include a blank entry (callout ${index + 1}). Remove it and create again.`;
    const shown = googleAdsEchoed(callout);
    const runes = [...callout].length;
    if (runes > GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES) {
      return `Google Ads accepts callouts of at most ${GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} characters, and ${shown} has ${runes}. Shorten it and create again.`;
    }
    const key = googleAdsToLower(callout);
    if (seen.has(key)) return `Google Ads refuses a campaign that lists the callout ${shown} more than once. Remove the repeat and create again.`;
    seen.add(key);
    return null;
  }

  /**
   * The Performance Max asset group's search themes, spread-ready, or `{}` when the request names none
   * or the channel takes none.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_SEARCH_THEMES}: Performance Max alone, the one channel
   * with asset groups (`validatePerformanceMaxSignals`). For any other channel the `{}` is never
   * dispatched either: `createCampaign` refuses search themes there by name, and every per-entry
   * refusal, before this is dispatched.
   */
  private googleSearchThemes(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { performanceMaxSearchThemes?: string[] } {
    if (!(GOOGLE_CHANNELS_WITH_SEARCH_THEMES as readonly string[]).includes(channel)) return {};
    const clean = this.googleSearchThemeList(body?.performanceMaxSearchThemes);
    return clean.length > 0 ? { performanceMaxSearchThemes: clean } : {};
  }

  /**
   * The Performance Max asset group's audience signal (#5262), spread-ready: the string trimmed as Go trims,
   * or `{}` when it is absent, not a string, blank, or the channel takes none, so a create without one is
   * byte-identical to one made before it existed.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL}, Performance Max alone. For any other
   * channel the `{}` is never dispatched either: `createCampaign` refuses a non-blank signal there by name,
   * and a value that is not a string on every channel, before this is dispatched.
   */
  private googlePerformanceMaxAudienceSignal(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { performanceMaxAudienceSignal?: string } {
    if (!(GOOGLE_CHANNELS_WITH_AUDIENCE_SIGNAL as readonly string[]).includes(channel)) return {};
    const raw: unknown = body?.performanceMaxAudienceSignal;
    if (typeof raw !== 'string') return {};
    const trimmed = googleAdsTrimSpace(raw);
    return trimmed === '' ? {} : { performanceMaxAudienceSignal: trimmed };
  }

  /**
   * The search-theme list as dispatched: strings only (`createCampaign` refuses anything else first),
   * each decoded and trimmed with Go's rules as `validatePerformanceMaxSignals` trims it. Blanks are
   * KEPT so they are refused by name; upstream refuses them too ("search theme %d is empty").
   */
  private googleSearchThemeList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((t): t is string => typeof t === 'string').map((t) => googleAdsDecodedText(t));
  }

  /**
   * The campaign's sitelink extensions, spread-ready, or `{}` when the request names none or the
   * channel cannot take them.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_SITELINKS}: Search, Demand Gen and Performance Max,
   * where `validateAssetPlan` accepts them (since campaign-service v1.0.31; sitelinks alone on Demand
   * Gen).
   * For a channel outside it the `{}` is never dispatched either: `createCampaign` refuses sitelinks
   * there by name, and every per-entry refusal, before this is dispatched. An empty description pair
   * is omitted rather than sent as two empty strings; both absent is one of upstream's two legal
   * states. The final URL is sent untagged on every channel; upstream tags it with the channel's own
   * `utm_medium`.
   */
  private googleSitelinks(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { sitelinks?: CampaignSitelink[] } {
    if (!(GOOGLE_CHANNELS_WITH_SITELINKS as readonly string[]).includes(channel)) return {};
    const clean = this.googleSitelinkList(body?.sitelinks).map(({ text, description1 = '', description2 = '', finalUrl }) => ({
      text,
      ...(description1 !== '' ? { description1, description2 } : {}),
      finalUrl,
    }));
    return clean.length > 0 ? { sitelinks: clean } : {};
  }

  /**
   * The campaign's structured snippets, spread-ready, or `{}` when the request names none or the
   * channel cannot take them.
   *
   * Gated as {@link googleCallouts} is: `createCampaign` refuses snippets on any other channel by
   * name, and every per-entry refusal, before this is dispatched. Sent as trimmed — blanks and
   * case-folded repeats among the values are left in place for upstream to collapse, as it would
   * collapse them anyway and dropping them here would make the dispatched list disagree with the one
   * this app judged.
   */
  private googleStructuredSnippets(body: CampaignCreateRequest, channel: GoogleCampaignChannel): { structuredSnippets?: CampaignStructuredSnippet[] } {
    if (!(GOOGLE_CHANNELS_WITH_CALLOUTS_AND_SNIPPETS as readonly string[]).includes(channel)) return {};
    const clean = this.googleStructuredSnippetList(body?.structuredSnippets);
    return clean.length > 0 ? { structuredSnippets: clean } : {};
  }

  /**
   * Whether one raw snippet entry survives the Go decode into `googleAdsStructuredSnippetConfig`: an
   * object (or null, which decodes to a blank snippet) whose `header` is absent, null or text and
   * whose `values` is absent, null or a list of text.
   *
   * A `null` ELEMENT of `values` is text as far as the decode is concerned: `Values` is a plain
   * `[]string` (`internal/dispatch/googleads.go`), and Go's `encoding/json` leaves a null element
   * at its zero value `""` — which `validateStructuredSnippets` then skips exactly as it skips a
   * blank one. Refusing it here would refuse a create upstream accepts, so it is admitted and
   * {@link googleStructuredSnippetList} drops it, which is what its `typeof v === 'string'` filter
   * has always done.
   */
  private isStructuredSnippetShape(entry: unknown): boolean {
    if (entry === null) return true;
    if (typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    const { header, values } = fields;
    if (!(header === undefined || header === null || typeof header === 'string')) return false;
    if (values === undefined || values === null) return true;
    return Array.isArray(values) && values.every((v) => v === null || typeof v === 'string');
  }

  /**
   * The snippet list as judged and dispatched: header and each value trimmed with Go's rules as
   * `validateStructuredSnippets` trims them, an absent or null field read as blank or empty. Nothing
   * but a null VALUE is dropped, so a blank header is still refused by name; upstream decodes that
   * null to a blank and skips it where this drops it, which leaves both walks judging and
   * dispatching the same values. Callers have checked the shape with
   * {@link isStructuredSnippetShape}.
   */
  private googleStructuredSnippetList(raw: unknown): CampaignStructuredSnippet[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const header = typeof fields['header'] === 'string' ? googleAdsDecodedText(fields['header']) : '';
      const rawValues = Array.isArray(fields['values']) ? (fields['values'] as unknown[]) : [];
      const values = rawValues.filter((v): v is string => typeof v === 'string').map((v) => googleAdsDecodedText(v));
      return { header, values };
    });
  }

  /**
   * Why upstream would refuse one entry of a trimmed snippet list, or `null` when it would not.
   *
   * `validateStructuredSnippets`' per-entry branches in order: header blank, header over 25 runes,
   * then a header repeat keyed on Go's `strings.ToLower` (`seenHeaders` carries those keys across
   * entries). Then the values, in ITS loop's order: a blank value is skipped, an over-long one is
   * refused, a case-folded repeat is skipped — so an over-long value that merely repeats an earlier
   * one is still refused, because the bound is checked before the repeat is collapsed. Only what
   * survives that loop is counted against the minimum and the maximum. The echo is cut short: the
   * header comes from an unvalidated body.
   */
  private googleStructuredSnippetRefusal(snippet: CampaignStructuredSnippet, index: number, seenHeaders: Set<string>): string | null {
    const { header, values } = snippet;
    if (header === '') {
      return `Google Ads structured snippet ${index + 1} has no header. Fill it in or remove the snippet, then create again.`;
    }
    const shown = googleAdsEchoed(header);
    const headerRunes = [...header].length;
    if (headerRunes > GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES) {
      return `Google Ads accepts structured snippet headers of at most ${GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES} characters, and ${shown} has ${headerRunes}. Shorten it and create again.`;
    }
    const headerKey = googleAdsToLower(header);
    if (seenHeaders.has(headerKey)) {
      return `Google Ads serves one line per structured snippet header and this campaign lists ${shown} twice, so the second would be dropped. Merge them into one snippet and create again.`;
    }
    seenHeaders.add(headerKey);

    const distinct = new Set<string>();
    for (const value of values) {
      if (value === '') continue;
      const valueRunes = [...value].length;
      if (valueRunes > GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES) {
        return `Google Ads accepts structured snippet values of at most ${GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES} characters, and one under ${shown} has ${valueRunes}. Shorten it and create again.`;
      }
      distinct.add(googleAdsToLower(value));
    }
    if (distinct.size < GOOGLE_ADS_MIN_SNIPPET_VALUES) {
      return `Google Ads needs at least ${GOOGLE_ADS_MIN_SNIPPET_VALUES} different values under the structured snippet header ${shown}, and this one has ${distinct.size} — blanks and repeats do not count. Add more and create again.`;
    }
    if (distinct.size > GOOGLE_ADS_MAX_SNIPPET_VALUES) {
      return `Google Ads accepts at most ${GOOGLE_ADS_MAX_SNIPPET_VALUES} values under one structured snippet header, and ${shown} has ${distinct.size}. Remove some and create again.`;
    }
    return null;
  }

  /**
   * Why upstream would refuse one of the call, promotion or price lists, as the field to name and the
   * message, or `null` when it would not.
   *
   * The four steps the sitelink, callout and snippet guards each spell out, in their order: an
   * absent or null list is "none asked for"; anything the Go decode refuses is refused by shape; a
   * non-empty list on a channel outside the guard's list is refused by name, because
   * `validateAssetPlan` fails the whole create there (Search alone for these three, which upstream
   * still refuses on Performance Max; Search and Performance Max for callouts and snippets; those two
   * and Demand Gen for sitelinks); then the raw-slice cap,
   * and only then the entries. `entryRefusal` returns the first bad entry's sentence already
   * numbered.
   */
  private googleAssetListRefusal(
    raw: unknown,
    channel: unknown,
    spec: {
      plural: 'call extensions' | 'promotions' | 'price extensions' | 'lead forms';
      singular: string;
      max: number;
      shapeMessage: string;
      isShape: (entry: unknown) => boolean;
      entryRefusal: (raw: unknown[]) => { index: number; message: string } | null;
    }
  ): { field: string; message: string } | null {
    if (raw === undefined || raw === null) return null;
    const field = ({ 'call extensions': 'callExtensions', promotions: 'promotions', 'price extensions': 'prices', 'lead forms': 'leadForms' } as const)[
      spec.plural
    ];
    if (!Array.isArray(raw) || !raw.every((entry) => spec.isShape(entry))) return { field, message: spec.shapeMessage };
    if (raw.length === 0 || typeof channel !== 'string') return null;
    if (!(GOOGLE_CHANNELS_WITH_AD_EXTENSIONS as readonly string[]).includes(channel)) {
      return {
        field,
        message: `Google Ads only accepts ${spec.plural} on Search campaigns, not on ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as GoogleCampaignChannel] ?? channel} campaigns. Remove the ${spec.plural} or pick Search, then create again.`,
      };
    }
    if (raw.length > spec.max) {
      return {
        field,
        message: `Google Ads accepts at most ${spec.max} ${spec.plural} on one campaign, and this one has ${raw.length}. Remove some and create again.`,
      };
    }
    const refusal = spec.entryRefusal(raw);
    if (!refusal) return null;
    return { field, message: `Google Ads ${spec.singular} ${refusal.index + 1}: ${refusal.message} Fix it and create again.` };
  }

  /** The first entry `refusalOf` refuses, with its index, or `null` when every entry passes. */
  private firstAssetRefusal<T>(entries: T[], refusalOf: (entry: T, index: number) => string | null): { index: number; message: string } | null {
    for (const [index, entry] of entries.entries()) {
      const message = refusalOf(entry, index);
      if (message) return { index, message };
    }
    return null;
  }

  /**
   * The Search campaign's call, promotion and price extensions and its lead form (#7420), spread-ready,
   * each key omitted when its list is empty — the absent-key route {@link googleCallouts} takes.
   *
   * Search only (`GOOGLE_CHANNELS_WITH_AD_EXTENSIONS`; upstream refuses them on Performance Max):
   * `createCampaign` refuses all four on any other channel by name, and every per-entry refusal, before this is dispatched. The keys are
   * campaign-service's own (`googleAdsConfig.callExtensions`, `.promotions`, `.prices`, `.leadForms`), so nothing
   * is renamed on the way through.
   */
  private googleAssetExtensions(body: CampaignCreateRequest): {
    callExtensions?: CampaignCallExtension[];
    promotions?: CampaignPromotion[];
    prices?: CampaignPriceExtension[];
    leadForms?: CampaignGoogleLeadForm[];
  } {
    const callExtensions = this.googleCallExtensionList(body?.callExtensions);
    const promotions = this.googlePromotionList(body?.promotions);
    const prices = this.googlePriceExtensionList(body?.prices);
    const leadForms = this.googleLeadFormList(body?.leadForms);
    return {
      ...(callExtensions.length > 0 ? { callExtensions } : {}),
      ...(promotions.length > 0 ? { promotions } : {}),
      ...(prices.length > 0 ? { prices } : {}),
      ...(leadForms.length > 0 ? { leadForms } : {}),
    };
  }

  /**
   * Whether one raw entry survives the Go decode into its config struct: an object (or null, which
   * decodes to a blank entry the per-entry checks then refuse by name) whose `text` fields are
   * absent, null or text and whose `numeric` fields are absent, null or a number. A number sent as a
   * string is a decode error upstream, so it is a shape refusal here rather than a coercion.
   */
  private isAssetEntryShape(entry: unknown, text: readonly string[], numeric: readonly string[] = []): boolean {
    if (entry === null) return true;
    if (typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    const absent = (f: string): boolean => fields[f] === undefined || fields[f] === null;
    return text.every((f) => absent(f) || typeof fields[f] === 'string') && numeric.every((f) => absent(f) || typeof fields[f] === 'number');
  }

  private isCallExtensionShape(entry: unknown): boolean {
    return this.isAssetEntryShape(entry, ['countryCode', 'phoneNumber']);
  }

  private isPromotionShape(entry: unknown): boolean {
    return this.isAssetEntryShape(
      entry,
      [
        'promotionTarget',
        'currencyCode',
        'promotionCode',
        'occasion',
        'languageCode',
        'startDate',
        'endDate',
        'redemptionStartDate',
        'redemptionEndDate',
        'finalUrl',
      ],
      ['discountPercent', 'discountAmount', 'ordersOverAmount']
    );
  }

  /** A price extension's own text fields, plus `offerings` as absent, null or a list of row-shaped entries. */
  private isPriceExtensionShape(entry: unknown): boolean {
    if (!this.isAssetEntryShape(entry, ['type', 'priceQualifier', 'languageCode'])) return false;
    const offerings = (entry as Record<string, unknown> | null)?.['offerings'];
    if (offerings === undefined || offerings === null) return true;
    return (
      Array.isArray(offerings) &&
      offerings.every((row) => this.isAssetEntryShape(row, ['header', 'description', 'currencyCode', 'unit', 'finalUrl'], ['amount']))
    );
  }

  /** One field of a shape-checked raw entry, decoded and trimmed as Go does ({@link googleAdsDecodedText}), or `''` when absent or null. */
  private assetText(fields: Record<string, unknown>, name: string): string {
    return typeof fields[name] === 'string' ? googleAdsDecodedText(fields[name] as string) : '';
  }

  /** One numeric field of a shape-checked raw entry, or `0` — upstream's own "unset" — when absent or null. */
  private assetNumber(fields: Record<string, unknown>, name: string): number {
    return typeof fields[name] === 'number' ? (fields[name] as number) : 0;
  }

  /**
   * The call-extension list as judged and dispatched: both fields trimmed, the country upper-cased
   * as `validateCallExtensions` upper-cases it. Nothing is dropped, so a blank entry is refused by
   * name. Callers have checked the shape with {@link isCallExtensionShape}.
   */
  private googleCallExtensionList(raw: unknown): CampaignCallExtension[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      return { countryCode: googleAdsToUpperCode(this.assetText(fields, 'countryCode')), phoneNumber: this.assetText(fields, 'phoneNumber') };
    });
  }

  /**
   * The promotion list as judged and dispatched. Every text field trimmed, the currency upper-cased
   * as `validateMoney` upper-cases it; an empty optional field and a zero amount are OMITTED — upstream
   * decodes an absent key to that same zero value, so the wire stays the shape a caller would write.
   */
  private googlePromotionList(raw: unknown): CampaignPromotion[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const promotion: CampaignPromotion = { promotionTarget: this.assetText(fields, 'promotionTarget'), finalUrl: this.assetText(fields, 'finalUrl') };
      for (const name of ['discountPercent', 'discountAmount', 'ordersOverAmount'] as const) {
        const value = this.assetNumber(fields, name);
        if (value !== 0) promotion[name] = value;
      }
      const currency = googleAdsToUpperCode(this.assetText(fields, 'currencyCode'));
      if (currency !== '') promotion.currencyCode = currency;
      for (const name of ['promotionCode', 'occasion', 'languageCode', 'startDate', 'endDate', 'redemptionStartDate', 'redemptionEndDate'] as const) {
        const value = this.assetText(fields, name);
        if (value !== '') promotion[name] = value;
      }
      return promotion;
    });
  }

  /**
   * The price-extension list as judged and dispatched, on {@link googlePromotionList}'s rules: text
   * trimmed, currency upper-cased, an empty optional field omitted. Each row keeps its own currency
   * and destination, which is where the wire carries them.
   */
  private googlePriceExtensionList(raw: unknown): CampaignPriceExtension[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const rows = Array.isArray(fields['offerings']) ? (fields['offerings'] as unknown[]) : [];
      const qualifier = this.assetText(fields, 'priceQualifier');
      return {
        type: this.assetText(fields, 'type'),
        ...(qualifier !== '' ? { priceQualifier: qualifier } : {}),
        languageCode: this.assetText(fields, 'languageCode'),
        offerings: rows.map((row) => {
          const cells = (row ?? {}) as Record<string, unknown>;
          const unit = this.assetText(cells, 'unit');
          return {
            header: this.assetText(cells, 'header'),
            description: this.assetText(cells, 'description'),
            amount: this.assetNumber(cells, 'amount'),
            currencyCode: googleAdsToUpperCode(this.assetText(cells, 'currencyCode')),
            ...(unit !== '' ? { unit } : {}),
            finalUrl: this.assetText(cells, 'finalUrl'),
          };
        }),
      };
    });
  }

  /** A lead form's text fields, plus `fields` as absent, null or a list of text (#7420). */
  private isLeadFormShape(entry: unknown): boolean {
    const text = [
      'businessName',
      'headline',
      'description',
      'callToActionType',
      'callToActionDescription',
      'privacyPolicyUrl',
      'postSubmitHeadline',
      'postSubmitDescription',
      'postSubmitCallToActionType',
      'desiredIntent',
      'customDisclosure',
    ];
    if (!this.isAssetEntryShape(entry, text)) return false;
    const fields = (entry as Record<string, unknown> | null)?.['fields'];
    return fields === undefined || fields === null || (Array.isArray(fields) && fields.every((field) => typeof field === 'string'));
  }

  /**
   * The lead form list as judged and dispatched: each text decoded and trimmed as Go does, then
   * {@link normalizeGoogleLeadForm} (blank optional fields omitted, the question list kept in order with
   * its blanks so they are refused by name). The privacy policy URL is NOT tagged, as upstream leaves it.
   */
  private googleLeadFormList(raw: unknown): CampaignGoogleLeadForm[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const questions = Array.isArray(fields['fields']) ? (fields['fields'] as unknown[]) : [];
      return normalizeGoogleLeadForm({
        businessName: this.assetText(fields, 'businessName'),
        headline: this.assetText(fields, 'headline'),
        description: this.assetText(fields, 'description'),
        callToActionType: this.assetText(fields, 'callToActionType'),
        callToActionDescription: this.assetText(fields, 'callToActionDescription'),
        privacyPolicyUrl: this.assetText(fields, 'privacyPolicyUrl'),
        fields: questions.map((question) => (typeof question === 'string' ? googleAdsDecodedText(question) : '')),
        postSubmitHeadline: this.assetText(fields, 'postSubmitHeadline'),
        postSubmitDescription: this.assetText(fields, 'postSubmitDescription'),
        postSubmitCallToActionType: this.assetText(fields, 'postSubmitCallToActionType'),
        desiredIntent: this.assetText(fields, 'desiredIntent'),
        customDisclosure: this.assetText(fields, 'customDisclosure'),
      });
    });
  }

  /**
   * The first Google creative or bidding field that breaks a resource bound, or null when none does.
   *
   * Walks the raw body rather than the normalised output, because the allocation this bounds happens
   * DURING normalisation — a check on the result would run after the work it is meant to prevent.
   * Each string is measured by {@link boundedLength}, after trimming: every field here is trimmed
   * before it is sent, and upstream trims again, so measuring the raw length would refuse a short
   * value padded with whitespace that upstream accepts. Shape-only, like everything else on this
   * road: a non-string entry is left for the normalisers to drop and is not counted — except for the
   * lists of objects handled by `nestedStringFields` at the end, whose entries are legitimately
   * objects, so the strings inside them are measured rather than skipped.
   *
   * Names the offending field in the refusal so an operator who somehow reaches it is told which one,
   * matching the HubSpot sibling rather than failing the create anonymously.
   */
  private oversizedGoogleCreativeField(body: CampaignCreateRequest): { field: string; message: string } | null {
    const raw = body as unknown as Record<string, unknown>;
    // Every creative key the normalizer reads: each channel's image creative and Demand Gen's video ad.
    // Each entry may name its own list-length bound; without one it takes the shared one.
    const candidates: [string, unknown, number?][] = [...Object.values(GOOGLE_CREATIVE_REQUEST_KEYS), GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY].map((key) => [
      key,
      raw[key],
    ]);
    candidates.push(['conversionActions', raw['conversionActions']]);
    candidates.push(['callouts', raw['callouts']]);
    candidates.push(['audienceSegments', raw['audienceSegments']]);
    candidates.push(['campaignAudienceSegments', raw['campaignAudienceSegments']]);
    // The geo lists, the ad schedules and the three criteria lists are bounded here and not only by
    // their own caps further down, because `createConfigEnvelope` runs BEFORE those caps and
    // normalizes whatever it is handed — `googleProximityList`, `googleAdScheduleList` and
    // `googleDeviceBidModifierList` each allocating a fresh object per entry as they go. The named
    // caps (500 exclusions, 20 radius targets, 42 schedules, 3 devices, 20 per demographic list)
    // still make the refusal an operator can act on; this one only stops a 15mb body from being
    // walked before they are reached. Both geo lists take their own, wider bound
    // (MAX_GOOGLE_GEO_LIST_ENTRIES): at the shared 100 a legitimate 500-entry list would be refused
    // here, generically, before its named cap was ever reached. The targeted list is trimmed and
    // mapped entry by entry in `createConfigEnvelope` too, so it is bounded here as the exclusions are.
    candidates.push(['geoTargets', raw['geoTargets'], MAX_GOOGLE_GEO_LIST_ENTRIES]);
    candidates.push(['excludedGeoTargets', raw['excludedGeoTargets'], MAX_GOOGLE_GEO_LIST_ENTRIES]);
    candidates.push(['proximityTargets', raw['proximityTargets']]);
    candidates.push(['adSchedules', raw['adSchedules']]);
    candidates.push(['deviceBidModifiers', raw['deviceBidModifiers']]);
    candidates.push(['excludedAgeRanges', raw['excludedAgeRanges']]);
    candidates.push(['excludedGenders', raw['excludedGenders']]);
    candidates.push(['excludedIncomeRanges', raw['excludedIncomeRanges']]);
    candidates.push(['excludedParentalStatuses', raw['excludedParentalStatuses']]);
    candidates.push(['observedDemographics', raw['observedDemographics']]);
    // Objects of four lists, each bounded as a creative's fields are; a named Demand Gen group's own
    // demographics are bounded with the group (`oversizedDemandGenAdList`).
    candidates.push(['displayDemographics', raw['displayDemographics']]);
    candidates.push([GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY, raw[GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY]]);
    // The first ad's display paths are bare strings, which `boundableEntries` yields nothing for, so
    // they are measured here; the trim the Search branch applies runs over them during normalisation.
    // So is the single Demand Gen ad group's Audience (#5244), which `googleDemandGenAudience` trims, and
    // the Performance Max audience signal (#5262), which `googlePerformanceMaxAudienceSignal` trims.
    for (const key of ['path1', 'path2', GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY, GOOGLE_PERFORMANCE_MAX_AUDIENCE_SIGNAL_REQUEST_KEY]) {
      const value = raw[key];
      if (typeof value === 'string' && this.boundedLength(value) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH) {
        return { field: key, message: `the value exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
      }
    }

    for (const [key, source, listMax] of candidates) {
      const found = this.oversizedBoundableField(key, source, listMax);
      if (found !== null) return found;
    }

    // Display placement exclusions (#462), bounded at upstream's own cap of 500 rather than the creative
    // lists' 100, which would refuse a list campaign-service accepts; each entry like any other string.
    const placements = raw['excludedPlacements'];
    if (Array.isArray(placements)) {
      if (placements.length > GOOGLE_ADS_MAX_EXCLUDED_PLACEMENTS) {
        return { field: 'excludedPlacements', message: `the list exceeds the maximum of ${GOOGLE_ADS_MAX_EXCLUDED_PLACEMENTS} entries` };
      }
      if (placements.some((entry) => typeof entry === 'string' && this.boundedLength(entry) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH)) {
        return { field: 'excludedPlacements', message: `an entry exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
      }
    }

    // The named Demand Gen ad groups and the single group's several ads (#5226): each list, each name,
    // each entry's two creatives on the creative keys' own terms, and each group's own `ads`, because
    // `googleDemandGenAdGroups` and `googleDemandGenAdList` normalize them all.
    const adEntries =
      this.oversizedDemandGenAdList(GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY, raw[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY], true) ??
      this.oversizedDemandGenAdList(GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY, raw[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY], false) ??
      // The named Display ad groups (#475) on the same terms: the list, each name and each group's one ad.
      this.oversizedDemandGenAdList(GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY, raw[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY], false);
    if (adEntries !== null) return adEntries;

    // The Display audience lists (#5262), at the campaign level and on each named group (already bounded
    // above), because `googleDisplayAudienceLists` trims every entry of each as it goes.
    const displayAudienceSources: [string, unknown][] = [];
    const campaignAudiences = raw[GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY];
    const listsOf = (prefix: string, source: unknown, keys: readonly string[]): void => {
      if (source === null || typeof source !== 'object' || Array.isArray(source)) return;
      for (const key of keys) displayAudienceSources.push([`${prefix}.${key}`, (source as Record<string, unknown>)[key]]);
    };
    const audienceKeys = GOOGLE_DISPLAY_AUDIENCE_KINDS.map((entry) => entry.kind);
    listsOf(GOOGLE_DISPLAY_AUDIENCES_REQUEST_KEY, campaignAudiences, [...audienceKeys, 'excludedAudienceSegments']);
    const displayGroups = raw[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
    if (Array.isArray(displayGroups)) {
      for (const [index, group] of displayGroups.entries()) listsOf(`${GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY}[${index}]`, group, audienceKeys);
    }
    for (const [key, source] of displayAudienceSources) {
      const found = this.oversizedBoundableField(key, source);
      if (found !== null) return found;
    }

    // Nine request fields are lists of OBJECTS, and the loop above measures only the string ENTRIES
    // of a list — an object entry is left for the normalisers, so the strings nested inside it are
    // never reached by `boundableEntries`. They are bounded here instead, each at the limit upstream
    // already refuses it past: the sitelink URL at its byte limit, which no longer trimmed string can
    // be under, and every other field at the shared length. One table rather than a block each,
    // because `deviceBidModifiers` is the second list-of-objects to need this and a third bespoke
    // copy is how the two drift apart.
    //
    // `sitelinks`, `structuredSnippets`, the three asset lists, `additionalSearchAds` and
    // `negativeKeywords` are the ones that are not already `candidates` keys, so their list lengths
    // are checked here. For the other two (`adSchedules`, `deviceBidModifiers`) the check above has already refused an
    // over-long list with the same field and message, which is why this one re-states rather than
    // contradicts.
    //
    // `structuredSnippets.values` is a nested list of STRINGS rather than a string, which is why a
    // named field is measured either way below. Its own caps — ten snippets, ten values, 25 runes
    // each — are the refusals an operator can act on, but they sit behind `cutoverOn`, the
    // `google-ads` platform and a resolvable `googleAdsConfig.channel`, all of which are read out of
    // `createConfigEnvelope`'s output and so are decided AFTER the normalisation this bounds. A body
    // that resolves none of them still reaches `googleStructuredSnippetList`, which allocates a
    // fresh object and a fresh trimmed string per value as it walks. That is the same reason the geo
    // lists and schedules are listed above, and the same reason the `callouts` and `sitelinks`
    // siblings are bounded here rather than left to their own caps.
    const nestedStringFields: readonly (readonly [string, readonly string[]])[] = [
      ['sitelinks', ['text', 'description1', 'description2', 'finalUrl']],
      ['structuredSnippets', ['header', 'values']],
      ['callExtensions', ['countryCode', 'phoneNumber']],
      [
        'promotions',
        [
          'promotionTarget',
          'currencyCode',
          'promotionCode',
          'occasion',
          'languageCode',
          'startDate',
          'endDate',
          'redemptionStartDate',
          'redemptionEndDate',
          'finalUrl',
        ],
      ],
      ['prices', ['type', 'priceQualifier', 'languageCode', 'offerings']],
      [
        'leadForms',
        [
          'businessName',
          'headline',
          'description',
          'callToActionType',
          'callToActionDescription',
          'privacyPolicyUrl',
          'fields',
          'postSubmitHeadline',
          'postSubmitDescription',
          'postSubmitCallToActionType',
          'desiredIntent',
          'customDisclosure',
        ],
      ],
      ['adSchedules', ['dayOfWeek']],
      ['deviceBidModifiers', ['device']],
      ['additionalSearchAds', ['headlines', 'descriptions', 'path1', 'path2']],
      ['negativeKeywords', ['text', 'matchType']],
    ];
    for (const [key, names] of nestedStringFields) {
      const list = raw[key];
      if (!Array.isArray(list)) continue;
      if (list.length > MAX_GOOGLE_CREATIVE_LIST_ENTRIES) {
        return { field: key, message: `the list exceeds the maximum of ${MAX_GOOGLE_CREATIVE_LIST_ENTRIES} entries` };
      }
      let nestedTotal = 0;
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        for (const name of names) {
          const value = (entry as Record<string, unknown>)[name];
          const max = name === 'finalUrl' || name === 'privacyPolicyUrl' ? GOOGLE_ADS_MAX_FINAL_URL_BYTES : MAX_GOOGLE_CREATIVE_FIELD_LENGTH;
          // A nested list is bounded on both axes, as the top-level loop bounds a list of strings:
          // its length first, then each string in it. Measured with the same `max` as a plain field,
          // so one named field cannot be bounded two different ways depending on how it is shaped.
          //
          // Only `values` is bounded at the nested ceiling, because it has no raw-count cap upstream
          // at all: blanks and case-folded repeats are collapsed before the 3..10 bound is counted, so
          // a duplicate-heavy paste is a valid three-value snippet at any raw length, and the 100
          // above would refuse it. The only other names upstream decodes as a LIST are
          // `additionalSearchAds`' `headlines` and `descriptions` (#4991), each a `[]string` that one
          // ad caps at 15 and 4, and `leadForms`' `fields` (#7420), a `[]string` upstream bounds at 64, so the
          // 100 above refuses nothing upstream accepts. Every other name
          // decodes as a plain `string`, so an array under one of them is a body upstream refuses
          // outright — no over-refusal to relax, and raising its ceiling would only widen what this
          // walk admits. See MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES.
          const listMax = name === 'values' ? MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES : MAX_GOOGLE_CREATIVE_LIST_ENTRIES;
          if (Array.isArray(value)) {
            if (value.length > listMax) {
              return { field: `${key}.${name}`, message: `the list exceeds the maximum of ${listMax} entries` };
            }
            // Per-list ceilings multiply against the outer bound above, so the sum is bounded too —
            // see MAX_GOOGLE_CREATIVE_NESTED_LIST_TOTAL, which is derived from the raw snippet count
            // upstream refuses past and so cannot refuse a body upstream accepts.
            nestedTotal += value.length;
            if (nestedTotal > MAX_GOOGLE_CREATIVE_NESTED_LIST_TOTAL) {
              return { field: key, message: `its nested lists exceed the maximum of ${MAX_GOOGLE_CREATIVE_NESTED_LIST_TOTAL} entries in total` };
            }
            const long = value.find((nested) => typeof nested === 'string' && this.boundedLength(nested) > max);
            if (long !== undefined) {
              return { field: `${key}.${name}`, message: `an entry exceeds the maximum length of ${max}` };
            }
            continue;
          }
          if (typeof value === 'string' && this.boundedLength(value) > max) {
            return { field: `${key}.${name}`, message: `a value exceeds the maximum length of ${max}` };
          }
        }
      }
    }

    // `prices.offerings` is the one nested list of OBJECTS, so the walk above bounds its length
    // (at the shared 100, against upstream's own 3..8) but skips the strings inside each row. They
    // are bounded here on the same terms, because `googlePriceExtensionList` trims every one of them
    // during `createConfigEnvelope`, before the caps an operator can act on are reached.
    const prices = raw['prices'];
    if (Array.isArray(prices)) {
      for (const price of prices) {
        const rows = price && typeof price === 'object' ? (price as Record<string, unknown>)['offerings'] : undefined;
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          for (const name of ['header', 'description', 'currencyCode', 'unit', 'finalUrl']) {
            const value = (row as Record<string, unknown>)[name];
            const max = name === 'finalUrl' ? GOOGLE_ADS_MAX_FINAL_URL_BYTES : MAX_GOOGLE_CREATIVE_FIELD_LENGTH;
            if (typeof value === 'string' && this.boundedLength(value) > max) {
              return { field: `prices.offerings.${name}`, message: `a value exceeds the maximum length of ${max}` };
            }
          }
        }
      }
    }
    return null;
  }

  /**
   * A string's length once every character JS's `trim` OR Go's `strings.TrimSpace` would strip is
   * gone from both ends — the shortest any trim on the way to upstream can make it. The creative
   * and conversion normalisers use JS `trim` (which strips U+FEFF), the sitelink and callout ones
   * Go's (which strips U+0085), and upstream trims with Go's again; measuring the union means the
   * bound never refuses what any of them would shorten below it. A numeric index walk, so linear,
   * with no copy of the string.
   */
  private boundedLength(value: string): number {
    let start = 0;
    let end = value.length;
    // JS's `trim` set is Go's minus U+0085 plus U+FEFF, so the union is Go's plus U+FEFF.
    while (start < end && (isGoSpaceCode(value.charCodeAt(start)) || value.charCodeAt(start) === 0xfeff)) start++;
    while (end > start && (isGoSpaceCode(value.charCodeAt(end - 1)) || value.charCodeAt(end - 1) === 0xfeff)) end--;
    return end - start;
  }

  /**
   * The first field of one bounded source that breaks a resource bound, or null: a creative key's
   * object of fields, or a bare list such as `conversionActions`. {@link oversizedGoogleCreativeField}'s
   * per-key walk, shared with each named Demand Gen ad group's two creatives (#5226). `listMax` is
   * the list-length bound, the shared one unless the caller names a wider one (both Google geo
   * lists take MAX_GOOGLE_GEO_LIST_ENTRIES).
   */
  private oversizedBoundableField(key: string, source: unknown, listMax: number = MAX_GOOGLE_CREATIVE_LIST_ENTRIES): { field: string; message: string } | null {
    // A creative key holds an object of fields; `conversionActions` and `callouts` are bare lists.
    for (const [field, value] of this.boundableEntries(key, source)) {
      if (Array.isArray(value)) {
        if (value.length > listMax) {
          return { field, message: `the list exceeds the maximum of ${listMax} entries` };
        }
        // A stored-image ref is an object entry, so its id is measured here too: the normalizer
        // trims and forwards it, and an unbounded id is the same unbounded string a URL would be.
        const long = value.find((entry) => {
          const text = typeof entry === 'string' ? entry : this.imageAssetIdOf(entry);
          return text !== null && this.boundedLength(text) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH;
        });
        if (long !== undefined) {
          return { field, message: `an entry exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
        }
        continue;
      }
      if (typeof value === 'string' && this.boundedLength(value) > MAX_GOOGLE_CREATIVE_FIELD_LENGTH) {
        return { field, message: `the value exceeds the maximum length of ${MAX_GOOGLE_CREATIVE_FIELD_LENGTH}` };
      }
    }
    return null;
  }

  /**
   * The one source above, flattened into the `[label, value]` pairs the bound is applied to.
   *
   * A creative key holds an object whose fields are each bounded under their own `key.field` label;
   * `conversionActions` and `callouts` are bare lists on the body, each bounded as one value under
   * its own key.
   * Anything else — absent, a scalar, a shape the normaliser will drop — yields nothing to check.
   */
  private boundableEntries(key: string, source: unknown): [string, unknown][] {
    if (Array.isArray(source)) return [[key, source]];
    if (!source || typeof source !== 'object') return [];
    return Object.entries(source as Record<string, unknown>).map(([field, value]) => [`${key}.${field}`, value]);
  }

  /**
   * The selected channel's creative, normalized and spread-ready, or `{}` when there is nothing to
   * send.
   *
   * Three judgements, all of them the permissive one, and all of them for the same reason this
   * file's geo normalizer gives: this route has no body validator, and a BFF that refuses a create
   * campaign-service would have accepted is the costlier mistake of the two.
   *
   * 1. **Shape, never content.** Blank and non-string list entries are dropped and strings are
   *    trimmed; nothing counts anything. Every count, width and aspect-ratio rule lives in the
   *    upstream client's preflight (`internal/platform/googleads/*_creative.go`), which runs before
   *    the budget mutate, so a creative that is short a headline is refused there with a message
   *    naming the field — not here, where a second copy of those rules could only drift.
   * 2. **A field that empties out is OMITTED, not sent empty.** Upstream distinguishes "no creative
   *    asked for" (nil, the pre-existing shell behaviour) from "a creative with an empty logo
   *    list" (a validation failure). Sending `[]` would convert an operator who left the section
   *    alone into a refused create.
   * 3. **The same applies to the whole creative.** If no field survives, no creative key is emitted
   *    and the create behaves exactly as it did before this existed.
   *
   * Search's creative is its campaign assets, `searchAssets` (#5262). Unknown channels — `video`,
   * anything a future catalogue adds — return `{}` rather than throwing, so a channel gaining a
   * creative upstream is one table entry here and not a crash in the meantime.
   */
  private googleCreative(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    const spec = GOOGLE_CREATIVE_WIRE_FIELDS[channel];
    if (!spec) return {};
    // Demand Gen carries one of two creatives: the image ad, or the video ad (#5226). Both are
    // normalized and emitted when present, so a request carrying both reaches `createCampaign`'s
    // refusal (`googleDemandGenVideoRefusal`) rather than having one silently dropped here.
    // The named ad groups and the single group's several ads (#5226) ride beside them on the same
    // terms, for the same refusals (`googleDemandGenAdGroupsRefusal`, `googleDemandGenAdsRefusal`), and
    // so do the single ad group's Audience (#5244, `googleDemandGenAudienceRefusal`) and its
    // demographics (`googleDemandGenDemographicsRefusal`).
    if (channel === 'demand-gen') {
      return {
        ...this.googleCreativeFrom(body, spec),
        ...this.googleCreativeFrom(body, GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS),
        ...this.googleDemandGenAdGroups(body),
        ...this.googleDemandGenAdList(GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY, (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY]),
        ...this.googleDemandGenAudience(
          GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY,
          (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_AUDIENCE_REQUEST_KEY]
        ),
        ...this.googleDemandGenDemographics(
          GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY,
          (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_DEMOGRAPHICS_REQUEST_KEY]
        ),
        // The single ad group named by the create's Targeting choice (#7206); left out beside named groups.
        ...googleDemandGenAdGroupNameField(body.googleTargeting, (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY]),
      };
    }
    // The named Display ad groups (#475) ride beside the single Display ad on the same terms, for
    // `googleDisplayAdGroupsRefusal`. The single ad group is named by the Targeting choice (#7400); left out beside named groups.
    if (channel === 'display') {
      const groups = this.googleDisplayAdGroups(body);
      return {
        ...this.googleCreativeFrom(body, spec),
        ...groups,
        ...googleDisplayAdGroupNameField(body.googleTargeting, groups[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY]),
      };
    }
    return this.googleCreativeFrom(body, spec);
  }

  /**
   * `displayAdGroups` normalized and spread-ready (#475), or `{}` when the list is absent or empty, so a
   * create without it is byte-identical to one made before it existed. Each group keeps its position; an
   * entry that is not an object, or a name that is not a string, becomes a blank name the refusal names.
   * The name is trimmed as Go trims; the ad is normalized as the campaign-level one is, and omitted when
   * it empties out; the group's five audience lists (#5262) as {@link googleDisplayAudiences} normalizes them.
   */
  private googleDisplayAdGroups(body: CampaignCreateRequest): Record<string, unknown> {
    const list: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY];
    if (!Array.isArray(list) || list.length === 0) return {};
    const groups = list.map((entry: unknown) => {
      const group: Record<string, unknown> = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>) : {};
      const creative = this.googleCreativeFields(group['creative'], GOOGLE_CREATIVE_WIRE_FIELDS['display']);
      return {
        name: typeof group['name'] === 'string' ? googleAdsTrimSpace(group['name']) : '',
        ...(creative === null ? {} : { creative }),
        // The group's audience lists (#5262), normalized as the campaign-level ones are; its own exclusions
        // are refused before this runs (`googleDisplayAudiencesTypeRefusal`).
        ...this.googleDisplayAudienceLists(group, false),
      };
    });
    return { [GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY]: groups };
  }

  /**
   * `demandGenAdGroups` normalized and spread-ready (#5226), or `{}` when the list is absent or empty,
   * so a create without it is byte-identical to one made before it existed.
   *
   * Each group keeps its position, so a refusal names the group the operator sees: an entry that is
   * not an object, or a name that is not a string, becomes a blank name the refusal then names. The
   * name is trimmed as Go trims; campaign-service sanitizes it further. Each creative is normalized
   * exactly as the campaign-level one is, and omitted when it empties out, and so are its `audience`
   * ({@link googleDemandGenAudience}) and its `demographics` ({@link googleDemandGenDemographics}). A group's several `ads` are
   * normalized as `demandGenAds` is ({@link googleDemandGenAdList}), and omitted when absent or empty.
   */
  private googleDemandGenAdGroups(body: CampaignCreateRequest): Record<string, unknown> {
    const list: unknown = (body as unknown as Record<string, unknown>)[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY];
    if (!Array.isArray(list) || list.length === 0) return {};
    const groups = list.map((entry: unknown) => {
      const group = this.googleDemandGenAdEntry(entry);
      const raw = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>)['ads'] : undefined;
      const audience = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>)['audience'] : undefined;
      const demographics =
        entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>)['demographics'] : undefined;
      return {
        ...group,
        ...this.googleDemandGenAudience('audience', audience),
        ...this.googleDemandGenDemographics('demographics', demographics),
        ...this.googleDemandGenAdList('ads', raw),
      };
    });
    return { [GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY]: groups };
  }

  /**
   * One Demand Gen Audience (#5244), `demandGenAudience` or a group's `audience`, under `key` and
   * spread-ready: a string trimmed as Go trims, or `{}` when it is absent, not a string or blank, so a
   * create without one is byte-identical to one made before it existed. A value that is not a string is
   * refused before this runs (`googleDemandGenAudienceTypeRefusal`), and the gate counts it (#501).
   */
  private googleDemandGenAudience(key: string, value: unknown): Record<string, string> {
    if (typeof value !== 'string') return {};
    const trimmed = googleAdsTrimSpace(value);
    return trimmed === '' ? {} : { [key]: trimmed };
  }

  /**
   * One Demand Gen demographics object (linuxfoundation/lfx-v2-campaign-service#498, #518),
   * `demandGenDemographics` or a group's `demographics`, under `key` and spread-ready: each of the four
   * lists trimmed and upper-cased, repeats kept, and omitted when empty; `{}` when none is left or the
   * value is not an object, so a create without one is byte-identical to one made before it existed.
   * Normalizes only: `createCampaign` has named every refusal through `googleDemandGenDemographicsRefusal`
   * first, an object naming nothing included, and upstream collapses a repeat itself.
   */
  private googleDemandGenDemographics(key: string, value: unknown): Record<string, Record<string, string[]>> {
    if (!googleDisplayDemographicsCarried(value)) return {};
    const lists = value as Record<string, unknown>;
    const out: Record<string, string[]> = {};
    for (const list of GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS) {
      const normalized = googleUpperCodeList(lists[list]);
      if (normalized.length > 0) out[list] = normalized;
    }
    return Object.keys(out).length === 0 ? {} : { [key]: out };
  }

  /**
   * A list of several named Demand Gen ads (#5226), `demandGenAds` or a group's `ads`, normalized under
   * `key` and spread-ready, or `{}` when the list is absent or empty, so a create without it is
   * byte-identical to one made before it existed. Each ad keeps its position, as each group does.
   */
  private googleDemandGenAdList(key: string, list: unknown): Record<string, unknown> {
    if (!Array.isArray(list) || list.length === 0) return {};
    return { [key]: list.map((entry: unknown) => this.googleDemandGenAdEntry(entry)) };
  }

  /**
   * One Demand Gen ad group or ad entry's name and two creatives: an entry that is not an object, or a
   * name that is not a string, becomes a blank name the refusal then names.
   */
  private googleDemandGenAdEntry(entry: unknown): Record<string, unknown> {
    const source: Record<string, unknown> = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>) : {};
    const creative = this.googleCreativeFields(source['creative'], GOOGLE_CREATIVE_WIRE_FIELDS['demand-gen']);
    const videoCreative = this.googleCreativeFields(source['videoCreative'], GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS);
    return {
      name: typeof source['name'] === 'string' ? googleAdsTrimSpace(source['name']) : '',
      ...(creative === null ? {} : { creative }),
      ...(videoCreative === null ? {} : { videoCreative }),
    };
  }

  /** {@link googleCreative} for one catalogue: that creative's key, normalized, or `{}`. */
  private googleCreativeFrom(body: CampaignCreateRequest, spec: GoogleCreativeWireFields): Record<string, unknown> {
    const creative = this.googleCreativeFields((body as unknown as Record<string, unknown>)[spec.key], spec);
    return creative === null ? {} : { [spec.key]: creative };
  }

  /** One creative object normalized against its catalogue, or `null` when nothing in it survives. */
  private googleCreativeFields(source: unknown, spec: GoogleCreativeWireFields): Record<string, unknown> | null {
    // `as Record<string, unknown>` rather than the typed interface: the value arrives off an
    // unvalidated request body, so every field has to be re-tested at runtime anyway and the
    // declared type would only make the tests look redundant.
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    const raw = source as Record<string, unknown>;

    const creative: Record<string, unknown> = {};
    for (const field of spec.lists) {
      const value = raw[field];
      if (!Array.isArray(value)) continue;
      const clean = spec.images.includes(field) ? this.googleImageRefList(value) : this.googleStringList(value);
      if (clean.length > 0) creative[field] = clean;
    }
    for (const field of spec.scalars) {
      const value = raw[field];
      if (typeof value !== 'string') continue;
      const clean = googleAdsTrimSpace(value);
      if (clean !== '') creative[field] = clean;
    }

    return Object.keys(creative).length > 0 ? creative : null;
  }

  /**
   * A creative list's non-blank strings, trimmed, in order.
   *
   * Trimmed as Go's `strings.TrimSpace` trims (`googleAdsTrimSpace`), not `String.prototype.trim`:
   * the shared creative judges trim that way, and campaign-service does too, so an entry such as a
   * lone U+0085 is dropped here exactly as it is dropped when judged, instead of reaching the wire
   * and being refused upstream as blank.
   */
  private googleStringList(value: unknown[]): string[] {
    return value
      .filter((v): v is string => typeof v === 'string')
      .map((v) => googleAdsTrimSpace(v))
      .filter((v) => v !== '');
  }

  /**
   * An image slot's entries as campaign-service's `googleAdsImageRef` decodes them: a URL stays a
   * bare string, and a stored asset is forwarded as `{ imageAssetId }` with the id trimmed — the
   * object form, never a bare id, because upstream finds an asset only under that key and would
   * fetch a bare id as a URL.
   *
   * Shape-only like the string lists: a blank id, or an object naming no id, is dropped rather than
   * refused, and a `url` key on the object is never forwarded — this application sends a URL as a
   * string. Whether the asset exists, belongs to the brief and fits the slot is upstream's preflight
   * to decide, by name, before the budget mutate. `createCampaign` has already refused every ref
   * when `canUseGoogleCreativeAssets()` is false, so reaching here means the deployment honours them.
   */
  private googleImageRefList(value: unknown[]): GoogleCreativeImageRef[] {
    const clean: GoogleCreativeImageRef[] = [];
    for (const entry of value) {
      if (typeof entry === 'string') {
        const url = googleAdsTrimSpace(entry);
        if (url !== '') clean.push(url);
        continue;
      }
      const id = this.imageAssetIdOf(entry);
      const trimmedId = id === null ? '' : googleAdsTrimSpace(id);
      if (trimmedId !== '') clean.push({ imageAssetId: trimmedId });
    }
    return clean;
  }

  /** The `imageAssetId` string of an object entry, or `null` for anything else. */
  private imageAssetIdOf(entry: unknown): string | null {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const id = (entry as Record<string, unknown>)['imageAssetId'];
    return typeof id === 'string' ? id : null;
  }

  /**
   * The campaign's flight window, for whichever Google channel is being built.
   *
   * `googleAdsConfig` has carried `startDate`/`endDate` all along — `internal/dispatch/googleads.go`
   * declares both and `applyCampaignConfig` writes them, and the client's `validateFlightWindow`
   * turns them into `campaign.start_date_time` / `end_date_time` for EVERY kind, not only Search.
   * This builder was the only thing not sending them, so the dates the operator entered on the
   * Implementation tab were dropped at this boundary and Google applied its own defaults instead:
   * the campaign starts when someone enables it and then runs until someone stops it. The form
   * REQUIRES both fields (`canSubmit`), so the operator has no way to know their schedule was
   * ignored — which is what makes this worth fixing rather than documenting.
   *
   * Emitted on BOTH branches of `buildGoogleAdsConfig`. The gap was never specific to the
   * non-Search channels this PR adds; Search has had it since the cutover, and splitting the fix
   * would leave the two branches disagreeing about whether a flight window is a thing Google takes.
   *
   * Forwarded VERBATIM rather than validated. `<input type="date">` yields exactly the
   * `YYYY-MM-DD` upstream wants, and anything else is refused by `validateFlightWindow` BEFORE the
   * first mutate — named, with the offending value in the message, and with no budget stranded.
   * Judging the shape here could only turn that named refusal into this method's vaguer one, or
   * refuse a value Go would have taken. Note also that Google's comparison is `end.Before(start)`,
   * NOT the strict `!end.After(start)` Meta and Reddit use, so `createCampaign` judges this window
   * with `isReversedFlightWindow`'s `sameDayAllowed` form: a same-day flight is legal here.
   *
   * An absent or blank value omits the key, matching how `geoTargets` reaches its upstream default.
   */
  private googleFlightWindow(body: CampaignCreateRequest): Record<string, string> {
    const window: Record<string, string> = {};
    const startDate = typeof body?.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body?.endDate === 'string' ? body.endDate.trim() : '';
    if (startDate) window['startDate'] = startDate;
    if (endDate) window['endDate'] = endDate;
    return window;
  }

  /**
   * The campaign's language list, normalized and spread-ready, or `{}` when the request names none.
   *
   * Omitting the key is NOT neutral in the direction the other omissions here are. An absent list
   * means Google's own default, which is to serve in EVERY language — so this field narrows, and
   * leaving it out leaves the campaign exactly as wide as it is today. That is why an empty result
   * omits rather than refuses, as `geoTargets` does.
   *
   * CHANNEL-GATED, which `geoTargets` is not, on {@link GOOGLE_CHANNELS_WITH_LANGUAGES}. That list
   * names every channel since campaign-service v1.0.31, whose `validateCriteriaPlan` takes Demand Gen
   * languages and attaches them to the ad group (#459). The gate stays so a channel fenced again
   * upstream needs only the constant changed. This helper never forwards a list for a channel
   * outside the list, and the `{}` it
   * returns there is never dispatched either: `createCampaign` reads the request's own list and
   * refuses such a create by name before anything is sent, on upstream's "refused, never silently
   * dropped" rule for this field.
   *
   * NORMALIZES ONLY. Every refusal is made by name in `createCampaign`, in upstream's order, before
   * this config is dispatched; judging one here too would answer it twice, and less precisely.
   */
  private googleLanguages(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    if (!(GOOGLE_CHANNELS_WITH_LANGUAGES as readonly string[]).includes(channel)) return {};
    const clean = googleUpperCodeList(body?.languages);
    return clean.length > 0 ? { languages: clean } : {};
  }

  /**
   * Why upstream would refuse one entry of a normalized language list, or `null` when it would not.
   *
   * Mirrors `resolveLanguageList`'s per-entry branches in order. A blank entry is refused. A
   * NUMERIC entry is a raw language constant id: it must be canonical (`canonicalCampaignID`
   * upstream, {@link isCanonicalGoogleAdsResourceId} here) but is NOT tested against
   * {@link GOOGLE_ADS_LANGUAGE_MAP}, since upstream accepts ids outside the curated table. Anything
   * else must be a code in the map. The echo is cut short: the entry comes from an unvalidated body.
   */
  private googleLanguageRefusal(language: string): string | null {
    if (language === '') return 'Google Ads languages cannot include a blank entry. Remove it and create again.';
    const shown = googleAdsEchoed(language);
    if (GOOGLE_ADS_LANGUAGE_ID_PATTERN.test(language)) {
      return isCanonicalGoogleAdsResourceId(language)
        ? null
        : `Google Ads language ${shown} is not the canonical spelling of a positive language constant id. Use the id with no leading zeros, or pick a language from the list, and create again.`;
    }
    return Object.hasOwn(GOOGLE_ADS_LANGUAGE_MAP, language)
      ? null
      : `Google Ads cannot target ${shown} on this path. Pick a different language and create again.`;
  }

  /**
   * The campaign's excluded locations, normalized and spread-ready, or `{}` when the request names
   * none.
   *
   * NOT channel-gated, unlike {@link googleLanguages} and {@link googleProximityTargets}:
   * `validateGeoPlan` applies no channel fence to the exclusion list, so it is forwarded on every
   * channel including Demand Gen. Gating it with its two neighbours would withhold a list upstream
   * accepts and leave the campaign serving in a market the operator excluded.
   *
   * Empty omits the key rather than sending `[]`, as `geoTargets` does — the two mean the same
   * thing to the dispatcher today, and only the absent key stays true if that ever tightens.
   *
   * NORMALIZES ONLY. Every refusal is made by name in `createCampaign`, in upstream's order, before
   * this config is dispatched.
   */
  private googleExcludedGeoTargets(body: CampaignCreateRequest): Record<string, unknown> {
    const clean = googleUpperCodeList(body?.excludedGeoTargets);
    return clean.length > 0 ? { excludedGeoTargets: clean } : {};
  }

  /**
   * Who the targeted locations reach (#6557), spread-ready: `{ geoTargetType: 'presence-or-interest' }`, or
   * `{}`. NOT channel-gated: campaign-service accepts it on every Google channel. `presence` is omitted, since
   * campaign-service applies it when the field is absent.
   *
   * NORMALIZES ONLY. `createCampaign` refuses an unknown value, and any value while the flag is off, before
   * this config is dispatched.
   */
  private googleGeoTargetType(body: CampaignCreateRequest): Record<string, unknown> {
    return googleGeoTargetTypeField(body?.geoTargetType);
  }

  /**
   * The campaign's radius targets, normalized and spread-ready, or `{}` when the request names none
   * or the channel cannot take them.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_PROXIMITY}, which is every channel but Demand Gen.
   * The `{}` returned there is never dispatched either: `createCampaign` reads the request's own
   * list and refuses such a create by name first, on upstream's "refused, never silently dropped"
   * rule — a campaign that serves nationwide when the operator asked for a 25-mile radius is the
   * same wrong-market defect the country guard exists to prevent.
   *
   * NORMALIZES ONLY, and does not collapse an exact repeat: upstream collapses repeats itself, and
   * doing it here as well would make the dispatched list disagree with the one judged.
   */
  private googleProximityTargets(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    if (!(GOOGLE_CHANNELS_WITH_PROXIMITY as readonly string[]).includes(channel)) return {};
    const clean = this.googleProximityList(body?.proximityTargets);
    return clean.length > 0 ? { proximityTargets: clean } : {};
  }

  /**
   * Whether one raw proximity entry survives the Go decode into `googleAdsProximityConfig`: an
   * object (or null, which decodes to an all-zero target) carrying a numeric `latitude` and
   * `longitude`, and a `radius` and `radiusUnit` that are absent, null or of the right type.
   *
   * The two halves are judged differently on purpose, and the difference is what an absent field
   * COSTS. An absent `radius` or `radiusUnit` decodes to a zero or an empty string that
   * {@link googleProximityRefusal} refuses by name a moment later, in upstream's own words — so
   * tolerating them here loses nothing and keeps the better message.
   *
   * An absent or null LATITUDE or LONGITUDE decodes to `0`, which is a real point in the Gulf of
   * Guinea and is refused by nothing: upstream would create a paid campaign targeting a radius
   * around it. On a PARTIALLY filled entry that is refused here — the one place this guard is
   * deliberately STRICTER than the Go decoder, on the same reasoning that makes `radiusUnit`
   * required upstream: a coordinate it has to invent is a coordinate the caller never chose, and
   * silently buying the wrong hemisphere is worse than naming the malformed entry.
   * {@link CampaignProximityTarget} declares both fields required, so no caller honouring the
   * contract can reach this.
   *
   * A WHOLLY null entry is the exception and returns `true`, because it needs no extra strictness:
   * it decodes to an all-zero target whose zero RADIUS {@link googleProximityRefusal} refuses by
   * name, in upstream's own words, before the invented coordinate can reach a mutate.
   */
  private isProximityShape(entry: unknown): boolean {
    if (entry === null) return true;
    if (typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    const coordinates = (['latitude', 'longitude'] as const).every((f) => typeof fields[f] === 'number');
    const radius = fields['radius'] === undefined || fields['radius'] === null || typeof fields['radius'] === 'number';
    const unit = fields['radiusUnit'] === undefined || fields['radiusUnit'] === null || typeof fields['radiusUnit'] === 'string';
    return coordinates && radius && unit;
  }

  /**
   * The radius targets as judged and dispatched: each absent or null field read as the zero Go
   * decodes it to, so a target missing its radius is refused by name rather than silently dropped.
   * Callers have checked the shape with {@link isProximityShape}.
   *
   * The unit is left exactly as the caller wrote it; {@link googleProximityRefusal} trims and
   * upper-cases it the way `validateProximityTargets` does before comparing.
   */
  private googleProximityList(raw: unknown): NormalizedProximityTarget[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const coordinate = (name: string): number => (typeof fields[name] === 'number' ? (fields[name] as number) : 0);
      return {
        latitude: coordinate('latitude'),
        longitude: coordinate('longitude'),
        radius: coordinate('radius'),
        radiusUnit: typeof fields['radiusUnit'] === 'string' ? fields['radiusUnit'] : '',
      };
    });
  }

  /**
   * Why upstream would refuse one normalized radius target, or `null` when it would not.
   *
   * Mirrors `validateProximityTargets`' branches in order: non-finite coordinates, latitude range,
   * longitude range, radius finite and above zero, then the unit, then the radius against THAT
   * unit's own ceiling. The two ceilings are not a converted pair — 800 km is about 497 miles — so
   * each unit is judged against its own, and a radius exactly equal to one is ACCEPTED, since
   * upstream refuses only `radius > max`.
   *
   * `index` is the caller's position in the list, reported from 1 so it matches what an operator
   * counts; upstream's own message numbers from 0. The coordinates are echoed alongside it so the
   * entry is identifiable either way.
   */
  private googleProximityRefusal(target: NormalizedProximityTarget, index: number): string | null {
    const shown = `radius target ${index + 1} (${target.latitude}, ${target.longitude})`;
    if (!Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) {
      return `The Google Ads ${shown} needs a finite latitude and longitude. Fix the coordinates and create again.`;
    }
    if (target.latitude < -90 || target.latitude > 90) {
      return `The Google Ads ${shown} has a latitude outside -90 to 90. Fix it and create again.`;
    }
    if (target.longitude < -180 || target.longitude > 180) {
      return `The Google Ads ${shown} has a longitude outside -180 to 180. Fix it and create again.`;
    }
    if (!Number.isFinite(target.radius) || target.radius <= 0) {
      return `The Google Ads ${shown} needs a radius greater than 0. Set one and create again.`;
    }
    const unit = googleAdsTrimSpace(target.radiusUnit).toUpperCase();
    if (!(GOOGLE_ADS_RADIUS_UNITS as readonly string[]).includes(unit)) {
      // No default is invented, upstream's rule: "a radius of 50 means two very different campaigns
      // depending on the unit, and guessing one would silently buy ~2.5x the intended area".
      return `The Google Ads ${shown} needs a radius unit of ${GOOGLE_ADS_RADIUS_UNITS.join(' or ')}. Pick one and create again.`;
    }
    const maxRadius = GOOGLE_ADS_MAX_RADIUS[unit as GoogleAdsRadiusUnit];
    if (target.radius > maxRadius) {
      return `The Google Ads ${shown} has a radius of ${target.radius} ${unit}, over Google's maximum of ${maxRadius}. Reduce it and create again.`;
    }
    return null;
  }

  /**
   * The campaign's ad schedules, normalized and spread-ready, or `{}` when the request names none or
   * the channel cannot take them.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_AD_SCHEDULES}, which is every channel since
   * campaign-service v1.0.31 (Demand Gen without a bid modifier, #474). For a channel outside it the
   * `{}` returned is never dispatched either: `createCampaign` reads the request's
   * own list and refuses such a create by name first, on upstream's "refused, never silently
   * dropped" rule — a campaign that serves around the clock when the operator asked for weekday
   * evenings spends the whole budget in the hours they excluded.
   *
   * NORMALIZES ONLY, and does not collapse an exact repeat: upstream collapses repeats itself, and
   * doing it here as well would make the dispatched list disagree with the one judged.
   */
  private googleAdSchedules(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    if (!(GOOGLE_CHANNELS_WITH_AD_SCHEDULES as readonly string[]).includes(channel)) return {};
    const clean = this.googleAdScheduleList(body?.adSchedules);
    return clean.length > 0 ? { adSchedules: clean } : {};
  }

  /**
   * The campaign's device bid modifiers, spread-ready, or `{}` when the request names none or the
   * channel cannot take them.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS}, which holds every Google
   * channel: Demand Gen and Performance Max (campaign-service v1.0.33, linuxfoundation/lfx-v2-campaign-service#474 and linuxfoundation/lfx-v2-campaign-service#500) take exclusions
   * only. A `{}` for a channel outside it would never be dispatched either — `createCampaign` reads the
   * request's own list and refuses such a create by name first, on upstream's "refused, never
   * silently dropped" rule.
   *
   * NORMALIZES ONLY, and does not collapse a repeated device: upstream refuses a repeat rather than
   * collapsing it, and `createCampaign` names that refusal before this is dispatched.
   */
  private googleDeviceBidModifiers(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    if (!(GOOGLE_CHANNELS_WITH_DEVICE_BID_MODIFIERS as readonly string[]).includes(channel)) return {};
    const clean = this.googleDeviceBidModifierList(body?.deviceBidModifiers);
    return clean.length > 0 ? { deviceBidModifiers: clean } : {};
  }

  /**
   * The campaign's demographic EXCLUSIONS, spread-ready, or `{}` when the request names none or the
   * channel cannot take them. One helper for both lists because upstream normalizes them identically
   * — trim, upper-case, and nothing else — and the per-list reasons live on the callers.
   *
   * Exclusion-only is Google's own shape at campaign level, not a narrowing this application chose:
   * positive demographic targeting lives on the ad group — see {@link googleAdGroupDemographics}.
   *
   * CHANNEL-GATED on {@link GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS}, the other half of
   * Performance Max's split — it takes demographics as asset-group signals, which this client does
   * not create. Same `{}`-is-never-dispatched reasoning as {@link googleDeviceBidModifiers}.
   *
   * NORMALIZES ONLY, and does not collapse a repeated entry: upstream collapses repeats itself, and
   * doing it here as well would make the dispatched list disagree with the one judged.
   */
  private googleDemographicExclusions(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    if (!(GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_EXCLUSIONS as readonly string[]).includes(channel)) return {};
    const ageRanges = googleUpperCodeList(body?.excludedAgeRanges);
    const genders = googleUpperCodeList(body?.excludedGenders);
    return {
      ...(ageRanges.length > 0 ? { excludedAgeRanges: ageRanges } : {}),
      ...(genders.length > 0 ? { excludedGenders: genders } : {}),
    };
  }

  /**
   * The ad-group demographics, spread-ready, or `{}`: the income and parental-status exclusions
   * (linuxfoundation/lfx-v2-campaign-service#473), Search's observed dimensions (#497) and Display's
   * positive targeting (#499). Each is CHANNEL-GATED on its own shared fence, so a list kept on the
   * tab under a channel that does not take it is not dispatched. Normalizes only — trim and
   * upper-case, repeats kept — because `createCampaign` has already named every refusal through the
   * shared judges, and upstream collapses a repeat itself. A Display list left empty is omitted.
   */
  private googleAdGroupDemographics(body: CampaignCreateRequest, channel: GoogleCampaignChannel): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const incomes = googleUpperCodeList(body?.excludedIncomeRanges);
    const parents = googleUpperCodeList(body?.excludedParentalStatuses);
    const observed = googleUpperCodeList(body?.observedDemographics);
    if (incomes.length > 0 && (GOOGLE_CHANNELS_WITH_INCOME_EXCLUSIONS as readonly string[]).includes(channel)) out['excludedIncomeRanges'] = incomes;
    if (parents.length > 0 && (GOOGLE_CHANNELS_WITH_PARENTAL_EXCLUSIONS as readonly string[]).includes(channel)) out['excludedParentalStatuses'] = parents;
    if (observed.length > 0 && (GOOGLE_CHANNELS_WITH_OBSERVED_DEMOGRAPHICS as readonly string[]).includes(channel)) out['observedDemographics'] = observed;
    const display = body?.displayDemographics as unknown;
    if (googleDisplayDemographicsCarried(display) && (GOOGLE_CHANNELS_WITH_DEMOGRAPHIC_TARGETING as readonly string[]).includes(channel)) {
      const lists = display as Record<string, unknown>;
      const targeting: Record<string, string[]> = {};
      for (const key of GOOGLE_DISPLAY_DEMOGRAPHIC_KEYS) {
        const list = googleUpperCodeList(lists[key]);
        if (list.length > 0) targeting[key] = list;
      }
      out['displayDemographics'] = targeting;
    }
    return out;
  }

  /**
   * Whether one raw ad-schedule entry survives the Go decode into `googleAdsAdScheduleConfig`: an
   * object carrying a string `dayOfWeek`, four INTEGER hour and minute fields, and a `bidModifier`
   * that is absent, null or a number.
   *
   * The four time fields are decoded into Go `int`s, so `9.5` is a decode error upstream rather than
   * a near miss — refusing it here reports the same thing in the caller's own words. An absent one
   * decodes to `0`, which is a real hour and a real minute, so it is tolerated here and judged by
   * {@link googleAdScheduleRefusal} alongside the fields the caller did write — and either answer
   * is upstream's. A lone `endHour` leaves an ordinary window starting at 00:00, which that guard
   * accepts exactly as upstream does; a MISSING `endHour` decodes to the 0 that the same guard
   * refuses by name as an end hour outside 1 to 24.
   *
   * `bidModifier` is the one field whose ABSENCE must survive normalization rather than being read
   * as a zero — see {@link NormalizedGoogleAdSchedule}. `null` is accepted here because Go decodes it to
   * the same nil pointer an omitted key gives.
   *
   * A null ENTRY is refused, unlike a null proximity target. Not because upstream would accept it:
   * `DayOfWeek` is a Go STRING, so a null entry decodes to an empty day and `validateAdSchedules`
   * refuses it on its very first branch. Both ends refuse it either way, and only the wording
   * differs — so this says the entry is malformed rather than blaming a day of week the caller
   * never wrote. The proximity sibling tolerates its null entry because there the derived refusal
   * is the better one: a zero RADIUS is upstream's own wording for the same defect.
   */
  private isAdScheduleShape(entry: unknown): boolean {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    if (typeof fields['dayOfWeek'] !== 'string') return false;
    const times = (['startHour', 'startMinute', 'endHour', 'endMinute'] as const).every(
      (f) => fields[f] === undefined || fields[f] === null || Number.isInteger(fields[f])
    );
    const modifier = fields['bidModifier'] === undefined || fields['bidModifier'] === null || typeof fields['bidModifier'] === 'number';
    return times && modifier;
  }

  /**
   * The ad schedules as judged and dispatched: each absent or null time field read as the zero Go
   * decodes it to, and `bidModifier` carried through as `undefined` when the caller omitted it.
   * Callers have checked the shape with {@link isAdScheduleShape}.
   *
   * The day is left exactly as the caller wrote it; {@link googleAdScheduleRefusal} trims and
   * upper-cases it the way `validateAdSchedules` does before comparing.
   *
   * `bidModifier` is the only field that is not zero-filled, and the asymmetry is the whole point:
   * upstream carries it as a `*float64` so that an omitted modifier stays distinguishable from `0`,
   * the -100% modifier Google refuses on an ad schedule. Filling it with a zero here would turn every
   * window a caller listed without adjusting into a refusal.
   */
  private googleAdScheduleList(raw: unknown): NormalizedGoogleAdSchedule[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const time = (name: string): number => (typeof fields[name] === 'number' ? (fields[name] as number) : 0);
      const modifier = fields['bidModifier'];
      return {
        dayOfWeek: typeof fields['dayOfWeek'] === 'string' ? fields['dayOfWeek'] : '',
        startHour: time('startHour'),
        startMinute: time('startMinute'),
        endHour: time('endHour'),
        endMinute: time('endMinute'),
        ...(typeof modifier === 'number' ? { bidModifier: modifier } : {}),
      };
    });
  }

  /**
   * Whether one raw device-bid-modifier entry survives the Go decode into
   * `googleAdsDeviceBidModifierConfig`: an object carrying a string `device` and a `bidModifier`
   * that is absent, null or a number.
   *
   * `null` is accepted for the modifier for the same reason {@link isAdScheduleShape} accepts it —
   * Go decodes it to the same nil pointer an omitted key gives — but what happens NEXT is the
   * opposite: there an absent modifier is the ordinary case and reaches the wire untouched, here it
   * is a refusal. The pointer exists on both wire types; only one of them is allowed to stay nil.
   *
   * A null ENTRY is refused, as it is for an ad schedule and for the same reason: upstream refuses
   * it too — a null entry decodes to a zero struct whose nil modifier `googleAdsDeviceBidModifiers`
   * names — so only the wording differs, and saying the entry is malformed beats blaming a device
   * the caller never wrote.
   */
  private isDeviceBidModifierShape(entry: unknown): boolean {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    if (typeof fields['device'] !== 'string') return false;
    return fields['bidModifier'] === undefined || fields['bidModifier'] === null || typeof fields['bidModifier'] === 'number';
  }

  /**
   * The device bid modifiers as judged and dispatched, with `bidModifier` carried through as
   * `undefined` when the caller omitted it. Callers have checked the shape with
   * {@link isDeviceBidModifierShape}.
   *
   * The device is left exactly as the caller wrote it; {@link googleDeviceBidModifierRefusal} trims
   * and upper-cases it the way `validateDeviceBidModifiers` does before comparing.
   *
   * An absent modifier is NOT zero-filled, and the asymmetry with every other normalizer here is the
   * whole point: `0` is the -100% opt-out, so filling it would switch the campaign off for a device
   * the caller only meant to list — a successful create that serves on one device fewer.
   * {@link googleDeviceBidModifierRefusal}'s caller refuses the absence instead, as
   * `googleAdsDeviceBidModifiers` does upstream.
   */
  private googleDeviceBidModifierList(raw: unknown): NormalizedGoogleDeviceBidModifier[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const fields = (entry ?? {}) as Record<string, unknown>;
      const modifier = fields['bidModifier'];
      return {
        device: typeof fields['device'] === 'string' ? fields['device'] : '',
        ...(typeof modifier === 'number' ? { bidModifier: modifier } : {}),
      };
    });
  }

  /**
   * The bidding plan, normalized and spread-ready, or `{}` when the request names none.
   *
   * SHAPE ONLY, deliberately — this drops what cannot be a value (a blank strategy, a
   * non-finite or zero number, a blank conversion action) and forwards everything else exactly as
   * given. It does NOT check that the strategy suits the channel, that a target belongs to the
   * strategy carrying it, or that a number is in range, even though all of that is knowable here.
   *
   * Those are campaign-service's calls and it makes every one of them in `validateBiddingPlan`
   * (`internal/platform/googleads/bidding.go`) as PURE PREFLIGHT: no network, no clock, and
   * nothing created — the refusal lands before the budget mutate, so an invalid plan costs a 400
   * and strands nothing. A second copy of those rules here could only diverge in one direction
   * that matters, refusing a create upstream would have accepted, and a duplicated rule drifts
   * the moment Google's own per-channel support moves. The form offers only the valid set per
   * channel, which is where that hazard belongs.
   *
   * Zero is "absent", not a value: upstream reads `0` on any of the three numbers as "not
   * supplied", so forwarding a typed zero and omitting the key are the same request — and only
   * omission stays true if that ever changes.
   */
  private googleBidding(body: CampaignCreateRequest): Record<string, unknown> {
    const plan: Record<string, unknown> = {};

    const strategy = typeof body?.biddingStrategy === 'string' ? body.biddingStrategy.trim() : '';
    if (strategy) plan['biddingStrategy'] = strategy;

    const cpcBid = this.googleBidAmount(body?.cpcBid);
    if (cpcBid !== undefined) plan['cpcBid'] = cpcBid;

    const targetCpa = this.googleBidAmount(body?.targetCpa);
    if (targetCpa !== undefined) plan['targetCpa'] = targetCpa;

    const targetRoas = this.googleBidAmount(body?.targetRoas);
    if (targetRoas !== undefined) plan['targetRoas'] = targetRoas;

    const conversionActions = Array.isArray(body?.conversionActions)
      ? body.conversionActions.map((action) => (typeof action === 'string' ? action.trim() : '')).filter((action) => action !== '')
      : [];
    if (conversionActions.length > 0) plan['conversionActions'] = conversionActions;

    return plan;
  }

  /**
   * One bidding number, or `undefined` when there is nothing to send.
   *
   * `NaN` and the infinities are dropped rather than forwarded because `JSON.stringify` renders
   * all three as `null`, which upstream reads as a type error on a `float64` field — a create
   * refused for a number the operator never typed.
   */
  private googleBidAmount(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) && value !== 0 ? value : undefined;
  }

  /**
   * LinkedIn's config, translated from `linkedInConfig` on the legacy request.
   *
   * Passing the legacy object through unchanged fails the dispatch twice over, which is why this
   * adapter exists at all:
   *
   * 1. `adAccountId` is DELETED, because forwarding it can only ever cost a create and can never
   *    win one. The one exception is the picker's explicit `selectedAdAccountId` (#5809), forwarded
   *    as `adAccountId` once `linkedInAdAccountToForward` has confirmed it is a listed grant for a
   *    caller holding `global_marketing_ops`; campaign-service#581 makes the field a real selector
   *    among the LF system account's grants. The legacy `linkedin.json` id is never forwarded. The
   *    rest of this note describes why.
   *
   *    The field is an assertion, never a selector. `internal/dispatch/linkedin.go:304-309` builds
   *    the runtime allowlist from the connection's own account alone and says so: "Do NOT append a
   *    caller-supplied adAccountId — that would defeat the client's cross-tenant fail-closed
   *    check... A caller override is therefore only honored when it MATCHES the connection's
   *    account." So of the three possible values, two are the same outcome and the third is a
   *    refusal: omitted uses the connection's account, a matching override uses the connection's
   *    account, and anything else fails the `adAccountID != "" && adAccountID != accountID` guard
   *    at `:322` with "cross-account campaigns are not allowed".
   *
   *    That matters because this app cannot tell which case it is in. The id the operator picked
   *    comes from `getLinkedInAccounts` (this controller, `:1496`) — note the `_req`: it ignores
   *    the project entirely and serves this application's own mounted
   *    `/etc/lfx-self-serve/linkedin/linkedin.json`. campaign-service compares against the
   *    PROJECT's connection row. Two unrelated sources, and nothing makes them agree per project.
   *    The form compounds it by auto-selecting `accounts[0]` when a restored id is not in the
   *    catalogue, so an untouched form forwards a global default that was never a human choice.
   *
   *    Deleting it is therefore not a lost opportunity to catch a mismatch — the mismatch this app
   *    can observe is not the one upstream checks. Naming a genuine mismatch needs the connection's
   *    chosen account, which campaign-service does not expose: `list-linkedin-ads-accounts` returns
   *    the credential-reachable superset ("ready to store as the connection's account_id"), and
   *    `monitor-linkedin-ads-account` takes the id as an input. Scoping the picker to the project's
   *    own connection is tracked separately; until then, letting the connection decide is both the
   *    pre-existing behaviour and the only one that cannot refuse a working create.
   *
   * 2. The dispatcher builds its LinkedIn runtime config from `targetingProfiles` (PLURAL, the
   *    full catalogue) and `employerExclusions` in this envelope — `linkedin.go:135`. The legacy
   *    request carries `targetingProfile` (SINGULAR — the one the user picked) and no exclusions,
   *    so without this the client fails with "profile not found in runtime config" for the
   *    ordinary `cloud-native` and `mcp` selections. Both come from `getLinkedInConfig()`, which
   *    is the same source the legacy path reads.
   *
   * The singular `targetingProfile` still travels: it is the user's SELECTION, and the catalogue
   * is what that selection is resolved against. They are not duplicates of each other.
   *
   * 3. `targetingProfileEdit` (#5546) is not an upstream field. When present — already held to
   *    removal only by `linkedInTargetingEditRefusal` in `createCampaign` — it narrows that one
   *    profile in the catalogue and is then dropped. Absent, the catalogue goes out exactly as
   *    configured, as before.
   *
   * 4. Every other key goes out as it came, which is safe only because `createCampaign` has already refused any key
   *    outside the request's own top-level, variant and text ad fields (`linkedInConfigKeyRefusal`, #5764).
   *
   * 5. A variant's ad name, description and call to action go out only as `compactLinkedInVariantFields` checked and
   *    compacted them (#5764 rows 16–17): the name normalized, the call to action upper-cased, a blank one dropped.
   *
   * 6. `geoTargets` goes out with the Germany and United Kingdom URNs the old shared map resolved wrongly corrected,
   *    and a repeat dropped (`correctLinkedInGeoTargets`, LFXV2-2665), for a stale tab or a direct caller.
   *
   * 7. `format` and `textAds` (#5764 row 19) go out as they came, once `linkedInTextAdsRefusal` passed them:
   *    campaign-service normalizes each text ad's copy itself, as it does a variant's.
   *
   * 8. `targeting` (#5764 rows 8–11) goes out as it came, once `linkedInTargetingRefusal` passed it against the same
   *    `employerExclusions` sent here: campaign-service drops duplicates and merges those exclusions itself.
   *
   * 9. `objective` and `conversions` (#5764 rows 2 and 4) go out as they came, once `linkedInObjectiveRefusal` passed
   *    them: campaign-service drops repeated conversion rule ids itself.
   *
   * 10. A variant's `videoAssetId` (#5764 row 18) goes out as it came, once `linkedInVideoVariantsRefusal` passed it:
   *    campaign-service trims it itself.
   *
   * 11. `bidding.targetAmount` (campaign-service #674) goes out as it came, inside `bidding`, once
   *    `linkedInTargetCostRefusal` passed it.
   *
   * 12. The `lead_generation` objective, `leadGenForm` and `leadGenCallToAction` (campaign-service #664) go out as they
   *    came, once `linkedInLeadGenRefusal` passed them: campaign-service trims the form and reads its URN itself.
   *
   * 13. The `engagement` objective (campaign-service #836) goes out as it came, once `linkedInEngagementRefusal` passed it,
   *    and `locationFacet` (campaign-service #837) once `linkedInLocationFacetRefusal` passed it.
   *
   * 14. `creativeSelection` (campaign-service #963) goes out as it came, once `linkedInCreativeSelectionRefusal` passed it:
   *    campaign-service reads `null` and `""` as omitted.
   */
  private buildLinkedInConfig(body: CampaignCreateRequest, adAccountId: string | null = null): Record<string, unknown> | null {
    if (!body?.linkedInConfig) return null;

    const rest: Record<string, unknown> = { ...body.linkedInConfig };
    const runtime = getLinkedInConfig();
    const edit = body.linkedInConfig.targetingProfileEdit;

    // The request's own values are never forwarded: only the pick `linkedInAdAccountToForward`
    // confirmed against campaign-service's list (#5809), and otherwise nothing, as the note above explains.
    delete rest['adAccountId'];
    delete rest['selectedAdAccountId'];
    if (adAccountId !== null) rest['adAccountId'] = adAccountId;
    delete rest['targetingProfileEdit'];
    // Germany and the United Kingdom as the old shared map resolved them, corrected (LFXV2-2665).
    if ('geoTargets' in rest) rest['geoTargets'] = correctLinkedInGeoTargets(rest['geoTargets']);
    if (Array.isArray(rest['variants'])) rest['variants'] = rest['variants'].map((variant: unknown) => this.linkedInVariantToForward(variant));

    return {
      ...rest,
      targetingProfiles: edit ? this.linkedInProfilesWithEdit(runtime.targetingProfiles, edit) : runtime.targetingProfiles,
      employerExclusions: runtime.employerExclusions,
    };
  }

  /** One variant as it goes out: its ad name, description and call to action replaced by their compacted form. */
  private linkedInVariantToForward(variant: unknown): unknown {
    if (variant === null || typeof variant !== 'object' || Array.isArray(variant)) return variant;
    const record = variant as Record<string, unknown>;
    const rest = Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'name' && key !== 'description' && key !== 'callToAction'));
    return { ...rest, ...compactLinkedInVariantFields(record) };
  }

  /**
   * The LinkedIn ad account a campaign-service create names (#5809), or `null` to name none and create in
   * the connection's default account.
   *
   * Only the picker's explicit `linkedInConfig.selectedAdAccountId` can name one. The legacy `adAccountId`
   * (a `linkedin.json` id an open tab may still send) is never forwarded on this road, so an account is
   * changed only by someone choosing it. A pick is checked against campaign-service's own `create-account`
   * list and refused, never quietly replaced by the default, when it cannot be honoured:
   *
   * - no pick, or a pick of the default account: `null` (the default is sent as nothing, because while
   *   campaign-service's selection is on ANY `adAccountId` needs `global_marketing_ops`);
   * - account selection off on this deployment, or a malformed id: 400;
   * - not one of the listed grants, or campaign-service's own selection is off: 400, reload and choose again;
   * - a caller without `global_marketing_ops` on the project: 403; a check that cannot be made: 503;
   * - a failed `create-account` read fails the create with that error.
   */
  private async linkedInAdAccountToForward(req: Request, projectSlug: string, body: CampaignCreateRequest): Promise<string | null> {
    const operation = 'campaign_create';
    const field = 'linkedInConfig.selectedAdAccountId';
    const raw: unknown = body?.linkedInConfig?.selectedAdAccountId;
    if (raw === undefined || raw === null || raw === '') return null;
    if (!canChooseLinkedInAdAccount()) {
      throw ServiceValidationError.forField(field, 'choosing a LinkedIn ad account is not enabled on this deployment; reload the page', {
        operation,
        service: 'campaign_controller',
      });
    }
    const adAccountId = typeof raw === 'string' ? raw.trim() : '';
    if (!LINKEDIN_AD_ACCOUNT_ID_PATTERN.test(adAccountId) || projectSlug === '') {
      throw ServiceValidationError.forField(field, 'the LinkedIn ad account must be a LinkedIn account number', { operation, service: 'campaign_controller' });
    }
    const read = toLinkedInCreateAccount(await this.campaignServiceClient.getLinkedInAdsCreateAccount(req, projectSlug), operation);
    if (adAccountId === read.defaultAccount.accountId) return null;
    if (!read.selectionEnabled || !read.grants.some((g) => g.accountId === adAccountId)) {
      throw ServiceValidationError.forField(field, 'that LinkedIn ad account is no longer available for this project; reload the page and choose again', {
        operation,
        service: 'campaign_controller',
      });
    }
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the LinkedIn ad account choice');
    if (access === 'denied') {
      throw new AuthorizationError(LINKEDIN_AD_ACCOUNT_RESTRICTED_MESSAGE, { operation, service: 'campaign_controller', path: req.path });
    }
    if (access === 'unverified') {
      throw new MicroserviceError(LINKEDIN_AD_ACCOUNT_ACCESS_UNAVAILABLE_MESSAGE, 503, 'SERVICE_UNAVAILABLE', {
        operation,
        service: 'campaign_controller',
        clientMessage: LINKEDIN_AD_ACCOUNT_ACCESS_UNAVAILABLE_MESSAGE,
      });
    }
    return adAccountId;
  }

  /**
   * Meta's config, translated from `metaConfig` on the legacy request.
   *
   * The one difference is the budget key: the request says `budgetUsd`, the dispatcher reads
   * `budget`. Passing the object through unchanged leaves `budget` at its zero value, which the
   * Meta client rejects with "invalid budget: must be a positive number" on every dispatch.
   *
   * SAME KNOWN GAP as `buildGoogleAdsConfig` (LFXV2-3251) — the rename does NOT convert the
   * denomination.
   * `meta.go:29`: "Budget is in whole units of the ad ACCOUNT's currency (NOT USD — the client
   * does no FX conversion)". On a non-USD Meta account this spends the number in that account's
   * currency. Not fixable here (no FX anywhere in campaign-service, and the account currency is
   * not exposed to this application); see the fuller note on `buildGoogleAdsConfig`.
   *
   * The request's own `targeting` is never forwarded: only the block `metaTargetingToForward` checked and
   * compacted (#5905), and otherwise nothing. Likewise the call to action, conversion event and
   * optimization goal: only what `metaAdOptionsToForward` checked (#5934), and the lead form: only the id
   * `metaLeadFormToForward` checked (#5940), and the ad schedule and frequency cap: only what
   * `metaDeliveryOptionsToForward` checked (#5904 row 5), and the creative format: only the normalized one
   * `metaFormatToForward` checked (#6331). A variant's `videoAssetId` (#6332) is forwarded only while `canSetMetaVideo()`
   * (`metaVariantsToSend`): the create route refuses it on a Meta create while off, and drops it from a `metaConfig`
   * riding along on a create that does not select Meta. The create controls (`MetaCreateControlKey`): only what
   * `metaCreateControlsToForward` checked and compacted (#7418), with value bidding sent as `optimizationGoal` `VALUE` and
   * `minRoas` (`metaCreateControlsToSend`, #7976), and dynamic creative as the object built from the variants, which it replaces
   * (`metaDynamicCreativeFromVariants`, #7980), and a promoted Page post (#7981) or Instagram post (#7988) with the
   * `boost` format and no variants, and more placements turned on in `placements` (`metaPlacementsWithMore`, #7990),
   * a Stories image on each image variant (`metaVariantsWithStoryImage`, #7991, #7992), and several ad sets (#7996) in place of the
   * campaign's own budget, which stays only with a campaign budget.
   */
  private buildMetaConfig(
    body: MetaConfigBody,
    targeting: MetaTargeting | null = null,
    adOptions: MetaAdOptions = {},
    leadFormId: string | null = null,
    delivery: MetaDeliveryOptions = {},
    format: MetaAdFormat | null = null,
    createControls: MetaCreateControls = {}
  ): Record<string, unknown> | null {
    if (!body?.metaConfig) return null;

    const { budgetUsd, variants: requestedVariants, ...rest } = body.metaConfig;
    delete rest.targeting;
    delete rest.leadFormId;
    delete rest.adSchedule;
    delete rest.frequencyCap;
    delete rest.format;
    delete rest.spendCap;
    delete rest.brandSafety;
    delete rest.advantageCreative;
    delete rest.advantagePlacements;
    delete rest.campaignBudget;
    delete rest.advantagePlus;
    delete rest.specialAdCategories;
    delete rest.valueBidding;
    delete rest.customConversionId;
    delete rest.dynamicCreative;
    delete rest.boostPost;
    delete rest.boostInstagramMedia;
    delete rest.messageApp;
    delete rest.callPhoneNumber;
    delete rest.partnerPageId;
    delete rest.partnerInstagramUserId;
    delete rest.costCap;
    delete rest.morePlacements;
    delete rest.storyImageUrl;
    delete rest.storyImageAssetId;
    delete rest.adSets;
    for (const { key } of META_AD_OPTION_FIELDS) delete rest[key];
    const variants = metaVariantsWithStoryImage(metaVariantsToSend(requestedVariants, canSetMetaVideo()), createControls);
    const promotesPost = createControls.boostPost !== undefined || createControls.boostInstagramMedia !== undefined;
    // Several ad sets each hold their own budget, unless the campaign holds one for all of them.
    const budgetOnAdSets = createControls.adSets !== undefined && createControls.campaignBudget !== true;
    // campaign-service's own name for it, which only `budgetUsd` may set.
    delete (rest as Record<string, unknown>)['budget'];
    return {
      ...rest,
      ...(budgetOnAdSets ? {} : { budget: budgetUsd }),
      ...(targeting ? { targeting } : {}),
      ...metaAdOptionsToSend(adOptions),
      ...(leadFormId !== null ? { leadFormId } : {}),
      ...delivery,
      ...(format !== null ? { format } : {}),
      ...metaCreateControlsToSend(createControls),
      ...metaPlacementsWithMore(rest.placements, createControls.morePlacements),
      ...(variants !== undefined && !createControls.dynamicCreative && !promotesPost ? { variants } : {}),
      ...(createControls.dynamicCreative ? { dynamicCreative: metaDynamicCreativeFromVariants(variants) } : {}),
    };
  }

  /**
   * The `metaConfig.format` a create sends (#6331), or `null` to send none (single, campaign-service's default):
   *
   * - a format other than blank or single while carousel ads are off (`canSetMetaCarousel`): 400, never a silent drop.
   *   Dropping it would create one ad per card where the operator chose one carousel ad;
   * - a carousel that breaks campaign-service's rules (`metaCarouselRefusal`, in campaign-service's order: no lead form unless
   *   `canSetMetaLeadFormMedia` (#8102),
   *   2 to 10 variants, one message, an image on every card, or a video where
   *   `canSetMetaCarouselVideo` (#8101)), or a card's own link (#8100) that is off,
   *   outside a carousel or not a full https address: 400 naming the field;
   * - otherwise the format trimmed and lower-cased. The cards are the variants, forwarded as they are.
   *
   * A differently cased `format` or `variants` key is refused before this, by `metaConfigKeyVariant`.
   */
  private metaFormatToForward(body: CampaignCreateRequest): MetaAdFormat | null {
    const refusal = metaCarouselRefusal(body?.metaConfig, canSetMetaCarousel(), {
      cardLinks: canSetMetaCarouselCardLinks(),
      videoCards: canSetMetaCarouselVideo(),
      leadForm: canSetMetaLeadFormMedia(),
    });
    if (refusal !== null) {
      throw ServiceValidationError.forField(refusal.field, refusal.message, { operation: 'campaign_create', service: 'campaign_controller' });
    }
    return metaAdFormatToSend(body?.metaConfig);
  }

  /**
   * The `metaConfig.adSchedule` and `frequencyCap` a create sends (#5904 row 5):
   *
   * - either under another spelling of its key (`metaDeliveryKeyVariant`): 400, whatever the flag. campaign-service
   *   decodes keys ignoring case, so it would otherwise reach it past every check below;
   * - a field present (anything but absent or null) while its flag is off (`canSetMetaAdSchedule`,
   *   `canSetMetaFrequencyCap`): 400, never a silent drop. Dropping a schedule would run the ads around the clock;
   * - a schedule or cap that breaks campaign-service's rules (`metaAdScheduleRefusal`, `metaFrequencyCapRefusal`, the
   *   tab's own rules): 400 naming the field;
   * - otherwise only the known fields, the schedule's days de-duplicated and sorted.
   */
  private metaDeliveryOptionsToForward(body: CampaignCreateRequest): MetaDeliveryOptions {
    const meta = metaConfigRecord(body?.metaConfig);
    if (!meta) return {};
    const context = { operation: 'campaign_create', service: 'campaign_controller' };
    const variant = metaDeliveryKeyVariant(meta);
    if (variant !== null) throw ServiceValidationError.forField(`metaConfig.${variant}`, `Send it as metaConfig.${variant}, spelled exactly.`, context);
    const refusal =
      metaDeliveryFlagRefusal(meta, { adSchedule: canSetMetaAdSchedule(), frequencyCap: canSetMetaFrequencyCap() }) ??
      metaAdScheduleRefusal(meta) ??
      metaFrequencyCapRefusal(meta);
    if (refusal !== null) throw ServiceValidationError.forField(refusal.field, refusal.message, context);
    return compactMetaDeliveryOptions(meta);
  }

  /**
   * The `metaConfig.callToAction`, `conversionEvent`, `optimizationGoal` (#5934) and `attributionSetting` (#7590) a create
   * sends (`buildMetaConfig` sends the attribution setting as its windows object, `metaAdOptionsToSend`):
   *
   * - a field present (anything but absent or null) while its flag is off (`canSetMetaCallToAction`, ...):
   *   400, never a silent drop. The form never sends it in that state, so it comes from a tab opened while
   *   the flag was on; dropping it would create ads with a button or goal the operator did not choose;
   * - an optimization goal answers to the flag of its group (`canSetMetaOptimizationGoal` or `canSetMetaMoreOptimizationGoals`, #8094);
   * - a conversion event on leads answers to `canSetMetaWebsiteLeads`, and needs a pixel and no lead form (`metaWebsiteLeadsRefusal`, #8095);
   * - a value outside campaign-service's list, on an objective it does not apply to, or a goal that manual bidding, a cap or the
   *   ads rule out (`metaAdOptionsRefusal` and `metaOptimizationGoalConflict`, the tab's own rules): 400 naming the field;
   * - otherwise each value trimmed and upper-cased, a blank one dropped as "Not set".
   */
  private metaAdOptionsToForward(body: MetaConfigBody, operation = 'campaign_create'): MetaAdOptions {
    const meta = metaConfigRecord(body?.metaConfig);
    if (!meta) return {};
    const answers: Required<MetaAdOptionsEnabled> = {
      callToAction: canSetMetaCallToAction(),
      conversionEvent: canSetMetaConversionEvent(),
      attributionSetting: canSetMetaAttributionSetting(),
      optimizationGoal: canSetMetaOptimizationGoal(),
      moreOptimizationGoals: canSetMetaMoreOptimizationGoals(),
      websiteLeads: canSetMetaWebsiteLeads(),
    };
    // A blank event on leads is "Not set", not a website leads campaign, so it keeps the conversion event's own flag.
    const enabled = metaWebsiteLeadsNamed(meta) ? metaAdOptionsEnabledFor(answers, meta['objective']) : answers;
    for (const field of META_AD_OPTION_FIELDS) {
      if (meta[field.key] !== undefined && meta[field.key] !== null && metaAdOptionAnswer(enabled, field.key, meta[field.key]) !== true) {
        throw ServiceValidationError.forField(`metaConfig.${field.key}`, metaAdOptionOffMessage(field), { operation, service: 'campaign_controller' });
      }
    }
    const manualBidding = (meta['bidding'] as { strategy?: unknown } | undefined)?.strategy === 'manual';
    const refusal =
      metaWebsiteLeadsRefusal(meta, manualBidding) ??
      metaAdOptionsRefusal(meta, meta['objective'], manualBidding, metaValueHeld(meta['leadFormId'])) ??
      metaWebsiteLeadsPixelRefusal(meta) ??
      metaOptimizationGoalConflict(meta);
    if (refusal !== null) {
      throw ServiceValidationError.forField(refusal.field, refusal.message, { operation, service: 'campaign_controller' });
    }
    return compactMetaAdOptions(meta);
  }

  /**
   * The `metaConfig.spendCap`, `brandSafety`, `advantageCreative` (#7418), `advantagePlacements` (#7972),
   * `campaignBudget` (#7973), `advantagePlus` (#7974), `specialAdCategories` (#7975), `valueBidding` (#7976),
   * `customConversionId` (#7979), `dynamicCreative` (#7980), `boostPost` (#7981), `boostInstagramMedia` (#7988),
   * `messageApp` (#7982), `callPhoneNumber` (#7984), `partnerPageId` and `partnerInstagramUserId` (#7985), `costCap` (#7989),
   * `morePlacements` (#7990), `storyImageUrl` (#7991) or `storyImageAssetId` (#7992), and `adSets` (#7996) a create sends:
   *
   * - a control present while this deployment does not send it (`canSetMetaSpendCap`, `canSetMetaBrandSafety`,
   *   `canSetMetaAdvantageCreative`, `canSetMetaAdvantagePlacements`, `canSetMetaCampaignBudget`,
   *   `canSetMetaAdvantagePlus`, `canSetMetaSpecialAdCategories`, `canSetMetaValueBidding`,
   *   `canSetMetaCustomConversion`, `canSetMetaDynamicCreative`, `canSetMetaBoostPost`, `canSetMetaBoostInstagram`,
   *   `canSetMetaMessageApp`, `canSetMetaCallPhoneNumber`, `canSetMetaPartner`, `canSetMetaCostCap`, `canSetMetaMorePlacements`, `canSetMetaStoryImage`, `canSetMetaStoredStoryImage`,
   *   `canSetMetaAdSets`), or a targeting field of an ad set that a single ad set could not send either: 400, never a silent drop. A switch's `false` is the default and passes;
   * - a value that breaks campaign-service's rules (`metaCreateControlsRefusal`): 400 naming the field;
   * - excluded block lists, a custom conversion, an Instagram post, a partner or an ad set's custom audiences from a caller without `global_marketing_ops` on the
   *   project: 403; a check that cannot be made: 503. The first two belong to the ad account every foundation shares, Meta may ask the
   *   partner for permission, and campaign-service checks the same relation (lfx-v2-campaign-service#848, #1139, #1202, #1224);
   * - a phone number from such a caller, with the same answers, and 400 while lead forms are off (`canSetMetaLeadForm`): its Leads
   *   objective is offered only to those callers. campaign-service does not check this;
   * - otherwise the compacted fields (`compactMetaCreateControls`). The keys are spelled exactly: `metaConfigKeyVariant`
   *   refused any other spelling first.
   */
  private async metaCreateControlsToForward(
    req: Request,
    projectSlug: string,
    body: MetaConfigBody,
    operation = 'campaign_create'
  ): Promise<MetaCreateControls> {
    const meta = metaConfigRecord(body?.metaConfig);
    if (!meta) return {};
    const refusal = metaCreateControlsRefusal(meta, {
      spendCap: canSetMetaSpendCap(),
      brandSafety: canSetMetaBrandSafety(),
      advantageCreative: canSetMetaAdvantageCreative(),
      advantagePlacements: canSetMetaAdvantagePlacements(),
      campaignBudget: canSetMetaCampaignBudget(),
      advantagePlus: canSetMetaAdvantagePlus(),
      specialAdCategories: canSetMetaSpecialAdCategories(),
      valueBidding: canSetMetaValueBidding(),
      customConversionId: canSetMetaCustomConversion(),
      dynamicCreative: canSetMetaDynamicCreative(),
      boostPost: canSetMetaBoostPost(),
      boostInstagramMedia: canSetMetaBoostInstagram(),
      messageApp: canSetMetaMessageApp(),
      // The Leads objective it needs is offered only where lead forms are, as the tab has it (`metaCreateCapabilities`).
      callPhoneNumber: canSetMetaCallPhoneNumber() && canSetMetaLeadForm(),
      partnerPageId: canSetMetaPartner(),
      partnerInstagramUserId: canSetMetaPartner(),
      costCap: canSetMetaCostCap(),
      morePlacements: canSetMetaMorePlacements(),
      storyImageUrl: canSetMetaStoryImage(),
      storyImageAssetId: canSetMetaStoredStoryImage(),
      adSets: canSetMetaAdSets(),
    });
    if (refusal !== null) {
      throw ServiceValidationError.forField(refusal.field, refusal.message, { operation, service: 'campaign_controller' });
    }
    if (metaCreateControlsNameBlockLists(meta)) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta block lists', META_PUBLISHER_BLOCK_LISTS_ACCESS_ERRORS);
    }
    const controls = compactMetaCreateControls(meta);
    // Each ad set's targeting (#7996) is held to the flags and the custom audience access of a single one's.
    const flagRefusal = metaAdSetsRuleRefusal(meta, ({ targeting }) => this.metaTargetingOffRefusal(targeting));
    if (flagRefusal !== null) {
      throw ServiceValidationError.forField(flagRefusal.field, flagRefusal.message, { operation, service: 'campaign_controller' });
    }
    if (controls.adSets?.some(({ targeting }) => metaTargetingNamesCustomAudiences(targeting ?? null))) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta custom audiences', META_CUSTOM_AUDIENCES_ACCESS_ERRORS);
    }
    if (controls.customConversionId !== undefined) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta custom conversion', META_CUSTOM_CONVERSIONS_ACCESS_ERRORS);
    }
    if (controls.callPhoneNumber !== undefined) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta phone number', META_CALL_ADS_ACCESS_ERRORS);
    }
    if (controls.boostInstagramMedia !== undefined) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Instagram post', META_BOOST_INSTAGRAM_ACCESS_ERRORS);
    }
    if (controls.partnerPageId !== undefined || controls.partnerInstagramUserId !== undefined) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta partner', META_PARTNER_ADS_ACCESS_ERRORS);
    }
    return controls;
  }

  /**
   * The `metaConfig.leadFormId` a create sends (#5940), or `null` to send none.
   *
   * - the form under any other spelling of the key (`hasMetaLeadFormKeyVariant`): 400, whatever the flag.
   *   campaign-service decodes keys ignoring case, so it would otherwise pass every check below;
   * - a form present (anything but absent or null) while lead forms are off (`canSetMetaLeadForm`): 400, never a
   *   silent drop. Dropping it would create a website-traffic campaign where the operator chose a lead ad;
   * - a form that breaks campaign-service's rules (`metaLeadFormRefusal`: the id shape, the `leads` objective,
   *   no manual bidding, a call to action a form can carry): 400 naming the field;
   * - a form from a caller without `global_marketing_ops` on the project: 403; a check that cannot be made: 503.
   *   A project without its own Meta connection uses the shared LF Page, which holds every foundation's forms,
   *   and campaign-service checks the same relation (lfx-v2-campaign-service#550);
   * - otherwise the trimmed id, or `null` for a blank "Not set".
   */
  private async metaLeadFormToForward(req: Request, projectSlug: string, body: MetaConfigBody, operation = 'campaign_create'): Promise<string | null> {
    const meta = metaConfigRecord(body?.metaConfig);
    if (hasMetaLeadFormKeyVariant(meta)) {
      throw ServiceValidationError.forField('metaConfig.leadFormId', 'Send the lead form as metaConfig.leadFormId, spelled exactly.', {
        operation,
        service: 'campaign_controller',
      });
    }
    const raw = meta?.['leadFormId'];
    if (raw === undefined || raw === null) return null;
    if (!canSetMetaLeadForm()) {
      throw ServiceValidationError.forField('metaConfig.leadFormId', META_LEAD_FORMS_OFF_MESSAGE, { operation, service: 'campaign_controller' });
    }
    const manualBidding = (meta?.['bidding'] as { strategy?: unknown } | undefined)?.strategy === 'manual';
    const refusal = metaLeadFormRefusal(meta, manualBidding);
    if (refusal !== null) {
      throw ServiceValidationError.forField(refusal.field, refusal.message, { operation, service: 'campaign_controller' });
    }
    const id = metaLeadFormId(meta);
    if (id === null) return null;
    const access = await this.googleMarketingOpsAccess(req, projectSlug, operation, 'the Meta lead form');
    if (access === 'denied') {
      throw new AuthorizationError(META_LEAD_FORMS_RESTRICTED_MESSAGE, {
        operation,
        service: 'campaign_controller',
        path: req.path,
        code: META_LEAD_FORMS_RESTRICTED_CODE,
      });
    }
    if (access === 'unverified') {
      throw new MicroserviceError(META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE, 503, META_LEAD_FORMS_ACCESS_UNAVAILABLE_CODE, {
        operation,
        service: 'campaign_controller',
        clientMessage: META_LEAD_FORMS_ACCESS_UNAVAILABLE_MESSAGE,
      });
    }
    return id;
  }

  /** Refuses a Meta field under another spelling of its key, which campaign-service would still read (`metaConfigKeyVariant`): 400. */
  private refuseMetaKeyVariant(metaConfig: unknown, operation: string): void {
    const variant = metaConfigKeyVariant(metaConfig);
    if (variant !== null) {
      throw ServiceValidationError.forField(variant, `Send it as ${variant}, spelled exactly.`, { operation, service: 'campaign_controller' });
    }
  }

  /** Holds website leads (#8095), which name a pixel of the shared ad account, to `global_marketing_ops`: 403, or 503 when it cannot be checked. */
  private async requireMetaWebsiteLeadsAccess(req: Request, projectSlug: string, body: MetaConfigBody, operation: string): Promise<void> {
    if (metaWebsiteLeadsNamed(body?.metaConfig)) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'Meta website leads', META_WEBSITE_LEADS_ACCESS_ERRORS);
    }
  }

  /**
   * The `metaConfig.targeting` a create sends (#5905, and #5904 row 4's detailed fields), or `null` to send none.
   *
   * - a field this deployment does not accept (`metaTargetingFlagRefusal`): 400, never a silent drop. The audience
   *   flag covers age, gender, custom audiences and Advantage+ (and an empty block); interests, behaviors with job
   *   titles, languages, and regions with cities each have their own, as campaign-service's `checkMetaTargeting`, so a block with only
   *   detailed fields passes while audience targeting is off. The form never sends a field that is off, so a block
   *   here comes from a tab opened while the flag was on (a rollout or a rollback); dropping it would create the
   *   campaign without the audience the operator chose;
   * - a block that breaks campaign-service's rules (`metaAudienceTargetingRefusal`, `metaDetailedTargetingRefusal`,
   *   and `metaDeviceOsRefusal` for devices and operating systems, #5904 row 6): 400 naming the field;
   * - a block naming custom audiences from a caller without `global_marketing_ops` on the project: 403;
   *   a check that cannot be made: 503 — the Meta ad account is shared by every foundation, and
   *   campaign-service checks the same relation (lfx-v2-campaign-service#550). Detailed fields are Meta taxonomy,
   *   so they need no such check;
   * - otherwise the block with every default dropped, or `null` when nothing is left.
   */
  private async metaTargetingToForward(req: Request, projectSlug: string, body: MetaConfigBody, operation = 'campaign_create'): Promise<MetaTargeting | null> {
    const raw: unknown = body?.metaConfig?.targeting;
    if (raw === undefined || raw === null) return null;
    const flagRefusal = this.metaTargetingOffRefusal(raw);
    if (flagRefusal !== null) {
      throw ServiceValidationError.forField(flagRefusal.field, flagRefusal.message, { operation, service: 'campaign_controller' });
    }
    const refusal =
      metaAudienceTargetingRefusal(raw) ??
      metaDetailedTargetingRefusal(raw) ??
      metaDeviceOsRefusal(raw, body.metaConfig?.objective, body.metaConfig?.placements);
    if (refusal !== null) {
      throw ServiceValidationError.forField(refusal.field, refusal.message, { operation, service: 'campaign_controller' });
    }
    const targeting = compactMetaTargeting(raw);
    if (metaTargetingNamesCustomAudiences(targeting)) {
      await this.requireMarketingOpsAccess(req, projectSlug, operation, 'the Meta custom audiences', META_CUSTOM_AUDIENCES_ACCESS_ERRORS);
    }
    return targeting;
  }

  /** The first field of a targeting block this deployment does not send, as `metaTargetingFlagRefusal` has it, or `null`. No block is none. */
  private metaTargetingOffRefusal(raw: unknown): MetaConfigRefusal | null {
    if (raw === undefined || raw === null) return null;
    return metaTargetingFlagRefusal(raw, {
      audience: canSetMetaAudienceTargeting(),
      interest: canSetMetaInterestTargeting(),
      behavior: canSetMetaBehaviorTargeting(),
      locale: canSetMetaLocaleTargeting(),
      region: canSetMetaRegionTargeting(),
      device: canSetMetaDeviceTargeting(),
      os: canSetMetaOsTargeting(),
    });
  }

  /**
   * Microsoft's config, translated from `microsoftConfig` on the legacy request.
   *
   * Like Meta, the budget key is renamed — the request says `budgetUsd`, the dispatcher reads
   * `budget` — and the SAME known gap applies (LFXV2-3251): the rename does not convert the
   * denomination, and `microsoft.go` states the budget is "whole units of the ad ACCOUNT's
   * currency (NOT USD — the client does NO FX conversion)", applied as the DAILY budget.
   *
   * Unlike Meta, this builder REFUSES rather than merely translating, because Microsoft has two
   * inputs whose absence upstream is silent rather than an error. Returning null marks the
   * platform UNCONFIGURED and `hasPlatformConfig` refuses the whole create with a named reason,
   * which is the difference between an operator learning now and learning at launch:
   *
   * - A non-finite or non-positive `budget` is rejected by the client DURING dispatch. Because
   *   `CreateCampaigns` is asynchronous that surfaces as a pre-create job failure — a job the
   *   user must go and read — rather than as a refusal of the request they just made.
   * - Zero keywords creates a campaign that "can NEVER SERVE", and `ToggleStatus` then refuses to
   *   activate it locally with `ErrCampaignNotProvisioned`, without ever calling Microsoft.
   * - Zero geo targets creates a campaign Microsoft serves EVERYWHERE once enabled.
   *
   * The UI blocks all three before submit (see `canSubmit`); this is the second gate, and it is
   * not redundant. The UI guard protects the operator using the form, this one protects the
   * endpoint — the request is reachable without the form, and `unmarshalPlatformConfig` upstream
   * reads an absent config key as a ZERO VALUE rather than an error.
   *
   * `cpcBid` and `timeZone` are forwarded only when they carry meaning. An omitted or zero
   * `cpcBid` means unset, and Microsoft then applies the account-currency minimum — a documented,
   * serve-capable floor — so sending an explicit 0 would claim a bid the account does not have.
   *
   * A bid OUTSIDE `[MICROSOFT_MIN_CPC_BID, MICROSOFT_MAX_CPC_BID]` is dropped rather than
   * forwarded, because the client refuses it (`targeting.go:263-268`) and that refusal would
   * arrive as a failed job rather than as an error on this request. Dropping is the right answer
   * HERE specifically: unlike the budget/keywords/geo arms this does not refuse the whole create,
   * since unset is a valid serve-capable state and an out-of-range bid is the one input whose
   * absence still produces a working campaign. The UI blocks it before this point with a message
   * naming the range (`microsoftCpcBidValid`), so an operator using the form is told; this arm
   * protects the endpoint from a caller that is not the form.
   * A blank `timeZone` is the same non-answer as an absent one: the client substitutes its
   * default, so the key is dropped rather than sent empty. Type-checked with `typeof` rather than
   * optional chaining, which guards a NULLISH receiver but not a wrong-TYPED one — `timeZone: 123`
   * from a direct caller would reach `.trim()` and answer a malformed body with a 500 instead of
   * the controlled refusal, exactly as the keyword and geo fields above already prevent.
   */
  private buildMicrosoftConfig(body: CampaignCreateRequest): Record<string, unknown> | null {
    if (!body?.microsoftConfig) return null;

    // `startDate` / `endDate` travel in `rest`, untouched as Meta's are. They reach this point only
    // when the deployment can honour them: `createCampaign` refuses either key first otherwise
    // (`unservedMicrosoftScheduleField`), rather than dropping a flight the operator set.
    // `negativeKeywords` is named so it is normalised rather than passed through: `createCampaign` has already refused
    // a list this deployment cannot send or campaign-service would refuse (`microsoftNegativeKeywordsRefusal`).
    const { budgetUsd, cpcBid, timeZone, keywords, geoTargets, negativeKeywords, ...rest } = body.microsoftConfig as MicrosoftCampaignCreateRequest;

    // Finite AND positive. `Number.isFinite` rejects NaN and both infinities; the client applies
    // the same test during dispatch, so failing here reports it as a refusal instead of a job
    // failure the user has to go looking for.
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0 || budgetUsd > MICROSOFT_MAX_BUDGET) return null;

    // Non-empty AFTER trimming: a whitespace-only term is not a keyword Microsoft can match a
    // query against, so counting it would let a blank row satisfy the "at least one" rule and
    // produce the unservable campaign this guard exists to prevent.
    // Type-checked at RUNTIME, not just by the `CampaignCreateRequest` cast — the same reasoning
    // as `buildHubSpotConfig`, and for the same reason: this route has no body validator, so
    // `req.body` is asserted rather than parsed. Without these checks `keywords: {}` reaches
    // `.filter` and `geoTargets: [123]` reaches `.trim`, answering a malformed request with a 500
    // instead of the controlled "unconfigured" refusal. A wrong TYPE is the same non-answer as a
    // missing value and takes the same exit.
    if (!Array.isArray(keywords)) return null;
    // REJECT-ALL, not filter-and-continue. Upstream `validateKeywords` returns an error on the
    // first bad entry rather than dropping it, and matching that is a correctness requirement
    // rather than tidiness: filtering here meant a request carrying one good keyword and one
    // `Fuzzy` keyword dispatched a campaign targeting HALF what the operator asked for, and
    // reported success. `resolveGeoTargets` states the same rule for geo — "returning the partial
    // set would create a campaign targeted at some-but-not-all of the requested countries while
    // reporting success, and a caller cannot tell that from a full result."
    //
    // Control characters are ALSO refused upstream (any `unicode.IsControl` rune, checked
    // pre-trim) and would otherwise reach POST /Keywords verbatim, to be rejected only after the
    // campaign, ad group and ad exist. Checked pre-trim here for the same reason.
    const keywordsValid = keywords.every(
      (k) =>
        typeof k?.text === 'string' &&
        k.text.trim() !== '' &&
        [...k.text.trim()].length <= MICROSOFT_MAX_KEYWORD_TEXT_LENGTH &&
        !MICROSOFT_CONTROL_CHAR_RE.test(k.text) &&
        isMicrosoftMatchType(k.matchType)
    );
    if (!keywordsValid) return null;
    const cleanKeywords = keywords as MicrosoftKeyword[];
    if (cleanKeywords.length === 0) return null;
    // The count cap is a refusal, not a truncation — dropping the 61st keyword would dispatch a
    // campaign targeting less than the operator asked for, the same harm as the filtering above.
    // Per-keyword LENGTH is checked in the `every` above, in RUNES via the spread, matching the
    // client's `utf8.RuneCountInString`; `.length` counts UTF-16 units and would count an emoji
    // double, rejecting a keyword the client accepts.
    if (cleanKeywords.length > MICROSOFT_MAX_KEYWORDS) return null;

    // Same REJECT-ALL rule as the keywords above, and upstream says why in `resolveGeoTargets`:
    // it "FAILS CLOSED. Every code must resolve; the first that does not aborts". Filtering here
    // turned `['US', 'USA']` into a US-only campaign that reported success — less targeting than
    // the operator asked for, with nothing saying so.
    //
    // SHAPE ONLY, deliberately. Whether a well-formed code is one Microsoft targets stays the
    // client's call: it validates against Microsoft's own country table and REFUSES THE CREATE
    // before anything is created, so an unknown code costs a clear upstream error rather than a
    // half-built campaign.
    //
    // Not tightened to this app's `ASSIGNED_COUNTRY_CODES`, and the reason is measured rather than
    // assumed: that list and Microsoft's genuinely diverge — `AN` is in Microsoft's table and not
    // in ours, and 23 codes (`CU`, `IR`, `KP`, `SY`, ...) are in ours and not Microsoft's. Gating
    // here on our list would SILENTLY DROP a code Microsoft accepts, which is the same
    // wrong-market defect `normalizeMicrosoftGeoTargets` exists to prevent. The cost of shape-only
    // is that a syntactically valid but unsupported code (`ZZ`) reaches upstream and fails the job
    // by name; the cost of the alternative is a campaign quietly targeting somewhere else.
    if (!Array.isArray(geoTargets)) return null;
    const cleanGeoTargets = geoTargets.map((g) => (typeof g === 'string' ? g.trim().toUpperCase() : ''));
    if (!cleanGeoTargets.every((g) => META_GEO_CODE_PATTERN.test(g))) return null;
    if (cleanGeoTargets.length === 0) return null;
    if (cleanGeoTargets.length > MICROSOFT_MAX_GEO_TARGETS) return null;

    return {
      ...rest,
      budget: budgetUsd,
      keywords: cleanKeywords.map((k) => ({ text: k.text.trim(), matchType: k.matchType })),
      geoTargets: cleanGeoTargets,
      ...(Number.isFinite(cpcBid) && (cpcBid as number) >= MICROSOFT_MIN_CPC_BID && (cpcBid as number) <= MICROSOFT_MAX_CPC_BID ? { cpcBid } : {}),
      ...(typeof timeZone === 'string' && timeZone.trim() ? { timeZone: timeZone.trim() } : {}),
      ...this.microsoftCreateNegativeKeywords(negativeKeywords),
    };
  }

  /**
   * The create-time Microsoft negatives as campaign-service takes them (`microsoftKeywordConfig`), each text with its
   * whitespace collapsed and trimmed as `parseNegativeKeywordInput` normalises it, or `{}` when there are none.
   */
  private microsoftCreateNegativeKeywords(list: unknown): Record<string, unknown> {
    if (!Array.isArray(list)) return {};
    const negativeKeywords = list
      .filter((kw) => typeof kw?.text === 'string' && typeof kw?.matchType === 'string')
      .map((kw) => ({ text: (kw.text as string).replace(/\s+/g, ' ').trim(), matchType: kw.matchType as string }))
      .filter((kw) => kw.text !== '');
    return negativeKeywords.length > 0 ? { negativeKeywords } : {};
  }

  /**
   * X's config, projected from `twitterConfig` on the request — which already carries the
   * service's own field names, so unlike Meta and Microsoft nothing is renamed.
   *
   * A PROJECTION, not a pass-through: only the fields `TwitterCampaignCreateRequest` declares are
   * sent. `tweetId` and `asUserId` are the two the dispatcher also reads and this app never sends —
   * a `tweetId` would silently replace the authored tweet (an explicit id wins over `tweetText`
   * upstream), and the publishing handle belongs to the connection, which campaign-service prefers
   * over a caller's `asUserId` for exactly that reason.
   *
   * Returns null (UNCONFIGURED, refused by `hasPlatformConfig`) for a config that is not an
   * object; `twitterConfigRefusal` has already named every field it would refuse, so a request
   * that reaches here with X selected is one the X client will accept on these fields. `bidding`
   * travels untouched, as on every lane: `unservedBiddingField` has refused it already when the
   * deployment cannot honour it, and campaign-service judges it otherwise.
   */
  private buildTwitterConfig(body: CampaignCreateRequest): Record<string, unknown> | null {
    // Only for a request that selects X. `twitterConfigRefusal` judges the config only then, so a
    // config riding beside other platforms would otherwise be forwarded unjudged.
    if (!Array.isArray(body?.platforms) || !body.platforms.includes('twitter-ads')) return null;
    const config: unknown = body?.twitterConfig;
    if (config === null || typeof config !== 'object' || Array.isArray(config)) return null;
    const { budgetAmount, startDate, endDate, tweetText, imageAssetId, geoTargets } = config as Partial<TwitterCampaignCreateRequest>;
    // `twitterConfigRefusal` has refused a list this deployment cannot send or campaign-service would refuse (#7015).
    const countries = Array.isArray(geoTargets) ? normalizeTwitterGeoTargets(geoTargets) : [];
    // Website conversions (#7021): `twitterConfigRefusal` has refused a request-named tag and a goal this deployment
    // cannot send, so the tag here is the server's own, filled in only when the request asks for the goal.
    const webEventTag = this.twitterConfigAsksForConversions(body) ? twitterWebEventTag() : null;
    return {
      budgetAmount,
      startDate,
      endDate,
      tweetText,
      ...(typeof imageAssetId === 'string' && imageAssetId.trim() !== '' ? { imageAssetId: imageAssetId.trim() } : {}),
      ...(countries.length > 0 ? { geoTargets: countries } : {}),
      ...(webEventTag !== null ? { goal: TWITTER_GOAL_WEBSITE_CONVERSIONS, primaryWebEventTag: webEventTag } : {}),
      ...('bidding' in config ? { bidding: (config as { bidding?: unknown }).bidding } : {}),
    };
  }

  /**
   * The email channel's config.
   *
   * A BLANK `sourceEmailId` returns null — i.e. UNCONFIGURED — rather than an object carrying an
   * empty string. Upstream requires it (`hubspot.go:281-283` refuses a blank one), so both paths
   * end in a refusal; the difference is where. Null makes `hasPlatformConfig` refuse locally with
   * "No configuration was built for: hubspot", naming the actual problem. Sending `''` instead
   * spends a round trip to learn the same thing, and the job is created before it fails.
   *
   * Trimmed because a whitespace-only id is the same non-answer as an absent one: upstream
   * `strings.TrimSpace`s it before the check, so `' '` would pass a truthiness test here and be
   * refused there — the precise split this guard exists to avoid.
   *
   * `utmCampaign` is only forwarded when non-blank — canonicalization, not a correctness guard.
   * A blank value does NOT suppress the upstream default:
   * `utm.Resolve` (`internal/utm/resolve.go:47-60`) trims the value and falls
   * through to the name-derived slug when the result is empty, so `''`, `'  '` and absent all
   * resolve identically. Omitted anyway so the envelope carries only fields that mean something,
   * and so a reader cannot mistake an empty string for a deliberate override.
   *
   * This envelope is read ONLY by the cutover path. With the flags dark, `createCampaign` refuses
   * an email create outright rather than falling through — see the guard above the legacy call.
   * The legacy path does NOT fail loudly on `hubspot`: it records "Unsupported platform(s)" in an
   * errors array and then completes with nothing created, which is why the refusal is explicit.
   */
  private buildHubSpotConfig(
    body: CampaignCreateRequest,
    noteLinks: readonly string[] | null = null,
    storedIsNewsletter = false
  ): Record<string, unknown> | null {
    // Type-checked at runtime, not just by the `CampaignCreateRequest` cast. This route has no
    // body validator — `req.body` is asserted, not parsed — so a caller sending
    // `sourceEmailId: 123` reaches here as a number and `.trim()` throws a TypeError, answering a
    // malformed request with a 500 instead of the controlled "unconfigured" refusal. A wrong TYPE
    // is the same non-answer as a blank one, and both should take the same exit.
    const rawId = body?.hubspotConfig?.sourceEmailId;
    const sourceEmailId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!sourceEmailId) return null;

    const rawUtm = body.hubspotConfig?.utmCampaign;
    const utmCampaign = typeof rawUtm === 'string' ? rawUtm.trim() : '';

    // The generated copy, forwarded rather than dropped. This mapper is an ALLOW-LIST -- anything
    // it does not name never reaches campaign-service -- and it named only the two original
    // fields, so a staged draft silently kept the cloned template's own subject and body while
    // the UI showed the generated ones. Observed live: draft 220597885197 went out with the
    // template's "Reminder: Complete your OpenSearch Ambassador application".
    //
    // Same runtime type check as `sourceEmailId` above, for the same reason: this route has no
    // body validator, so a non-string must take the "absent" exit rather than throw.
    // SANITIZED here, not only in the component. The client strips resource-loading markup
    // before staging, but this is a public API: a direct request never runs that code, so
    // trusting it made the browser-side sanitizer the only guard on a value that reaches the
    // recipient's mail client. Both HTML bodies go through `stripResourceLoadingHtml` and every
    // display-text field through `sanitizeDisplayText`, at the boundary, once.
    const rawSubject = body.hubspotConfig?.subject;
    const subject = sanitizeDisplayText(typeof rawSubject === 'string' ? rawSubject.trim() : '');
    // The destinations this request VOUCHES FOR, computed before the bodies because both bodies
    // are judged against them.
    //
    // An `<a href>` in a model-written body is a promise of a destination, and campaign-service
    // states in its api-catalog that its "every href must be the brief's url" prompt is "NOT an
    // enforced guarantee ... a caller needing certainty must check the returned body itself."
    // These two fields ARE that certainty: the operator-confirmed button destination and hero
    // link, already canonicalised. A body anchor pointing anywhere else keeps its text and loses
    // its link -- the same answer this handler gives a button with no usable url.
    const buttonUrl = canonicalHttpUrl(body.hubspotConfig?.buttonUrl);
    const heroLinkUrl = canonicalHttpUrl(body.hubspotConfig?.heroLinkUrl);
    // `buttonUrl`, which the client derives from `emailCtaDestination` -- the same signal its
    // preview vouches against, so the two agree by construction rather than by coincidence.
    //
    // Not `heroLinkUrl`: that is sent only when a hero image exists, so folding it in would make
    // this pass vouch for a host the preview did not.
    //
    // A request that sends no `buttonUrl` -- including one whose CTA label is empty, since the
    // client withholds the pair together -- vouches only for the event page's LF-owned links (#3306),
    // and resolves no relative href, since there is no button to resolve it against. That is the
    // conservative direction of the same rule: absent evidence is not permission.
    //
    // Plus the event page's own links the client sends as `secondaryLinkUrls` (#3306), judged rather
    // than trusted: `emailLinkDestinations` keeps only those on the button's host or an LF-owned
    // domain, and caps the list, so an injected off-host url loses its href like any other. The client
    // preview vouches with the same helper over the same list. The list is never forwarded upstream.
    const rawSecondary = body.hubspotConfig?.secondaryLinkUrls;
    // Capped before anything else touches it: the array is the client's, bounded otherwise only by the body limit.
    const secondaryLinkUrls = Array.isArray(rawSecondary)
      ? rawSecondary.slice(0, EMAIL_SECONDARY_LINK_LIMIT).filter((url): url is string => typeof url === 'string')
      : [];
    //
    // A NEWSLETTER brief (`noteLinks` non-null, see `emailNoteLinksToVouch`) is judged by its notes
    // instead: each address in them is vouched for one by one, and no host is. Its button, when it
    // has one, must point at one of those addresses too.
    const allowedBodyDestinations = noteLinks === null ? emailLinkDestinations(buttonUrl, secondaryLinkUrls) : [];
    const exactBodyDestinations = noteLinks ?? undefined;
    const buttonKey = emailLinkMatchKey(buttonUrl);
    const buttonIsVouched = noteLinks === null || (buttonKey !== '' && noteLinks.some((link) => emailLinkMatchKey(link) === buttonKey));

    const rawBody = body.hubspotConfig?.bodyHtml;
    const bodyHtml = stripResourceLoadingHtml(
      typeof rawBody === 'string' ? rawBody : '',
      allowedBodyDestinations,
      noteLinks === null ? buttonUrl : '',
      exactBodyDestinations
    ).trim();

    // Same allow-list gap as subject/bodyHtml above, but for the preheader: unnamed here, it
    // would stay dropped even after the AI generates one, and a staged draft would keep the
    // clone source's own preview_text widget on a real send.
    const rawPreheader = body.hubspotConfig?.preheader;
    const preheader = sanitizeDisplayText(typeof rawPreheader === 'string' ? rawPreheader.trim() : '');

    // Same allow-list gap as above, but for the CTA button: the frontend has always sent
    // buttonText/buttonUrl when the AI generated a CTA, but neither was named here, so the
    // button never reached campaign-service and no draft ever got a button widget.
    const rawButtonText = body.hubspotConfig?.buttonText;
    const buttonText = sanitizeDisplayText(typeof rawButtonText === 'string' ? rawButtonText.trim() : '');

    // Same allow-list gap as above, but for the A/B test: the frontend has always sent these
    // three fields when the operator opted in, but none was named here, so `cfg.ABTestEnabled`
    // on the Go side was always false regardless of what the toggle showed in the UI.
    const abTestEnabled = body.hubspotConfig?.abTestEnabled === true;
    const rawSubjectB = body.hubspotConfig?.subjectB;
    const subjectB = sanitizeDisplayText(typeof rawSubjectB === 'string' ? rawSubjectB.trim() : '');
    const rawBodyB = body.hubspotConfig?.bodyHtmlB;
    // Variant B gets the SAME allow-list as A. B is not operator-authored in the general case:
    // `onGenerateAbTestCopy` calls the same `/email-copy` endpoint and writes the result straight
    // into the control, so a scraped page can steer a phishing href into B exactly as it can
    // into A. The client preview judges B against this same list, so preview and draft agree.
    const bodyHtmlB = stripResourceLoadingHtml(
      typeof rawBodyB === 'string' ? rawBodyB : '',
      allowedBodyDestinations,
      noteLinks === null ? buttonUrl : '',
      exactBodyDestinations
    ).trim();
    const rawPreheaderB = body.hubspotConfig?.preheaderB;
    const preheaderB = sanitizeDisplayText(typeof rawPreheaderB === 'string' ? rawPreheaderB.trim() : '');

    // Same allow-list gap as above, but for the hero image and sponsor logos: campaign-service's
    // `hubspotConfig` (`internal/dispatch/hubspot.go`) has always accepted `heroImageUrl`,
    // `heroLinkUrl`, and `sponsors` and rendered each as its own module, but none was named here,
    // so the frontend baked their HTML into `bodyHtml` instead — HubSpot's rich-text sanitizer then
    // stripped the `<table>`/`<hr>` wrapper, leaving only one sponsor logo and no hosted hero image.
    // A Google Drive share link is turned into its download form BEFORE validation, here as on the
    // client, so a direct request pasting the share link gets the same image the UI would: the
    // viewer page it names answers with HTML, which campaign-service refuses as "not an image".
    const rawHeroImageUrl = body.hubspotConfig?.heroImageUrl;
    const heroImageUrl = canonicalHttpUrl(typeof rawHeroImageUrl === 'string' ? normalizeDriveShareLink(rawHeroImageUrl) : rawHeroImageUrl);
    // The operator's own file: a creative asset stored for THIS brief, which campaign-service
    // resolves scoped to the brief and refuses pre-create when it is not one. Only its shape is
    // checked here; lower-cased so the snapshot matches the canonical id upstream writes back.
    const rawHeroAssetId = body.hubspotConfig?.heroAssetId;
    const heroAssetId = typeof rawHeroAssetId === 'string' && isUuid(rawHeroAssetId.trim()) ? rawHeroAssetId.trim().toLowerCase() : '';
    // The hero's alt text, through the normalizer the campaigns page stages it with, so what is kept is what was sent. Rides
    // inside the hero gate below, since upstream ignores it without an image.
    const heroImageAlt = normalizeCampaignEmailHeroAlt(body.hubspotConfig?.heroImageAlt);
    // A NEWSLETTER's image slots, slot N at index N-1: each entry gets the hero fields' own checks
    // (the asset id's shape, the image and link URLs through the same validator, the alt text
    // cleared of invisible characters), an entry naming nothing usable becomes an empty one that
    // keeps the previous issue's image rather than being dropped and renumbering the slots after
    // it, and the list is cut at the limit campaign-service would refuse it over. Another
    // delivery type has no previous issue to keep images from, so none are forwarded for it:
    // judged by the STORED brief (`storedIsNewsletter`), never the request's `deliveryType`.
    const bodyImages =
      storedIsNewsletter && Array.isArray(body.hubspotConfig?.bodyImages)
        ? body.hubspotConfig.bodyImages.slice(0, NEWSLETTER_BODY_IMAGE_LIMIT).map((entry): Record<string, string> => {
            if (entry === null || typeof entry !== 'object') return {};
            const rawAssetId = (entry as { assetId?: unknown }).assetId;
            const assetId = typeof rawAssetId === 'string' && isUuid(rawAssetId.trim()) ? rawAssetId.trim().toLowerCase() : '';
            const rawImageUrl = (entry as { imageUrl?: unknown }).imageUrl;
            const imageUrl = canonicalHttpUrl(typeof rawImageUrl === 'string' ? normalizeDriveShareLink(rawImageUrl) : rawImageUrl);
            if (!assetId && !imageUrl) return {};
            const rawAlt = (entry as { alt?: unknown }).alt;
            const alt = sanitizeDisplayText(typeof rawAlt === 'string' ? rawAlt.trim() : '').slice(0, 200);
            const link = canonicalHttpUrl((entry as { link?: unknown }).link);
            return { ...(assetId ? { assetId } : { imageUrl }), ...(link ? { link } : {}), ...(alt ? { alt } : {}) };
          })
        : [];
    const sponsors = Array.isArray(body.hubspotConfig?.sponsors)
      ? // The logo goes through the SAME validator as the other link fields: it becomes an
        // `<img src>` in a sent email and is fetched server-side, so a non-empty check alone let
        // `javascript:` and `data:` reach that sink from a direct campaign-manager request.
        // preSliceFactor 2: bounds the work BEFORE the per-entry URL parse, so a direct
        // request cannot make this parse an unbounded list. The client's input is already
        // bounded, so it passes the default.
        normalizeSponsors(body.hubspotConfig.sponsors, 2)
      : [];

    // Each field is included only when set. Upstream treats all of these as OPTIONAL and leaves
    // the template's own value (or no button/variant) in place when a field is absent, so sending
    // "" would be a request to blank the draft rather than to leave it alone.
    return {
      sourceEmailId,
      ...(utmCampaign ? { utmCampaign } : {}),
      ...(subject ? { subject } : {}),
      // `hasVisibleHtmlText`, not truthiness: `.trim()` removes only whitespace-category characters,
      // so a body of zero-width spaces or a Hangul filler is non-empty as a STRING while
      // rendering blank. The service layer already judges the same question this way; asking it
      // differently here is what lets a body the service would reject still gate a hero block.
      ...(hasVisibleHtmlText(bodyHtml) ? { bodyHtml } : {}),
      // Sent as `previewText`, NOT `preheader`. campaign-service decodes this config into a
      // struct whose tag is `previewText` (internal/dispatch/hubspot.go), so a `preheader` key
      // is silently ignored by the Go decoder -- the generated preview text was dropped and the
      // cloned draft kept the template's own. The local field keeps its name; only the wire
      // key changes, which is the boundary this mapper exists to own.
      ...(preheader ? { previewText: preheader } : {}),
      // Hero, button and sponsors require a NON-BLANK bodyHtml, for the same reason the A/B gate
      // below requires both halves: the client gate stops the UI sending them without a body, but
      // a direct campaign-manager request bypasses it entirely — and this one is DATA LOSS rather
      // than a dropped field. campaign-service's RebuildEmailContent replaces the whole widget
      // tree, so a rebuild carrying a hero and no body drops the cloned template's body
      // (internal/dispatch/hubspot.go; TestHubSpot_APreheaderOnlyConfigLeavesTheDraftAlone).
      // Same predicate as the body-forwarding gate above, not `.trim()` truthiness. These two
      // gates ask the same question about the same value, so answering them differently is how
      // one gets fixed and the other keeps the bug: a body of zero-width spaces would forward no
      // `bodyHtml` yet still attach a hero and sponsors to it.
      ...(hasVisibleHtmlText(bodyHtml)
        ? {
            ...(buttonUrl && buttonIsVouched ? { buttonUrl, ...(buttonText ? { buttonText } : {}) } : {}),
            // One image source: the stored asset when the request names one, else the URL.
            // Upstream ignores `heroImageUrl` beside `heroAssetId` anyway; not forwarding it keeps
            // the snapshot honest about which image the draft got.
            ...(heroAssetId || heroImageUrl
              ? {
                  ...(heroAssetId ? { heroAssetId } : { heroImageUrl }),
                  ...(heroLinkUrl ? { heroLinkUrl } : {}),
                  ...(heroImageAlt ? { heroImageAlt } : {}),
                }
              : {}),
            ...(sponsors.length > 0 ? { sponsors } : {}),
            // Only when an entry names an image: a list of empty entries asks for what the draft
            // does untold, keep the previous issue's images in their slots.
            ...(bodyImages.some((entry) => Object.keys(entry).length > 0) ? { bodyImages } : {}),
          }
        : {}),
      // BOTH halves, matching `abTestIsStageable` on the client. This is the boundary that
      // actually matters: the client gate stops the UI from sending a half-filled variant, but a
      // direct campaign-manager request bypasses it entirely, and upstream reads an empty string
      // as "blank this field" — so `||` here could still stage a variant whose body was cleared
      // by the very request meant to set it. Both are already trimmed above.
      // Renamed `preheaderB` -> `previewTextB` for the same reason `preheader` becomes
      // `previewText` above: the Go decoder reads the latter and silently drops the former.
      // Rides INSIDE the A/B gate and is dropped when blank -- upstream preserves the parent's
      // preview text for an absent value, so forwarding '' would BLANK B's preheader.
      // A NEWSLETTER's test varies the subject line: its variant is a copy of the staged issue,
      // under the previous issue's header and footer, that campaign-service gives its own subject
      // and preview text. So the gate is the subject alone there, and `bodyHtmlB` goes out only
      // when it has visible text (campaign-service writes it between the kept chrome); an absent
      // one keeps the issue's content, where '' would blank it. A newsletter by its STORED brief
      // (`storedIsNewsletter`): the request's `deliveryType` cannot relax this gate.
      ...(abTestEnabled && subjectB !== '' && (storedIsNewsletter || hasVisibleHtmlText(bodyHtmlB))
        ? {
            abTestEnabled,
            subjectB,
            ...(hasVisibleHtmlText(bodyHtmlB) ? { bodyHtmlB } : {}),
            ...(preheaderB !== '' ? { previewTextB: preheaderB } : {}),
          }
        : {}),
    };
  }

  /**
   * The flag gate and the `project` + `brief_id` pair every creative-asset READ shares.
   *
   * Returns `null` once it has handed the refusal to `next` — the caller returns immediately — so
   * the four handlers above cannot drift apart on which refusal they give for the same input.
   */
  private creativeAssetScope(req: Request, operation: string, next: NextFunction): { projectSlug: string; briefId: string } | null {
    if (!isServerFeatureEnabled(ServerFeatureFlag.CampaignServiceBriefs)) {
      next(new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_controller', path: req.path }));
      return null;
    }

    // DELIBERATELY stricter than `uploadCreativeAsset`, which takes any non-empty `brief_id`. The
    // upload is a write the operator just made a brief for, and a wrong id there is upstream's
    // 404 to give; these four are reads whose only caller is the campaigns page, which always has
    // the UUID campaign-service minted. Spending the shape check here keeps a malformed id out of
    // a path segment without an upstream round trip, and the upload stays lenient rather than
    // being tightened in a PR that does not own it.
    const briefId = typeof req.query['brief_id'] === 'string' ? req.query['brief_id'].trim() : '';
    if (!isCampaignServiceJobId(briefId)) {
      next(
        ServiceValidationError.forField('brief_id', 'the brief UUID is required to read its stored images', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return null;
    }
    // Refused, not defaulted, for the reason the upload refuses: a constant here would read
    // another foundation's brief.
    const projectSlug = typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';
    if (projectSlug.length === 0) {
      next(
        ServiceValidationError.forField('project', 'no foundation is selected; reload the campaigns page from the sidebar', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return null;
    }

    return { projectSlug, briefId };
  }

  /** The `:assetId` path segment, refused unless it is the UUID campaign-service declares. */
  private creativeAssetId(req: Request, operation: string, next: NextFunction): string | null {
    const assetId = req.params['assetId'];
    if (typeof assetId !== 'string' || !isCampaignServiceJobId(assetId)) {
      next(
        ServiceValidationError.forField('assetId', 'assetId must be a creative asset UUID', {
          operation,
          service: 'campaign_controller',
          path: req.path,
        })
      );
      return null;
    }
    return assetId;
  }
}

/** The stage vocabulary of a send surface; upstream refuses a stage from another surface. */
function sendSurfaceStages(deliveryType: CampaignDeliveryType): readonly string[] {
  if (deliveryType === 'survey') {
    return CAMPAIGN_SURVEY_STAGES;
  }
  if (deliveryType === 'newsletter') {
    return CAMPAIGN_NEWSLETTER_STAGES;
  }
  return CAMPAIGN_EMAIL_STAGES;
}

/**
 * Why a newsletter brief request cannot be generated, as a field and a message, or null.
 *
 * Brand and issue together name and key the brief (`deriveNewsletterSlug`), so both are required;
 * the notes are the issue's only source of fact, so they are required and held to the source-text
 * limit campaign-service enforces; reference ids must be HubSpot email ids, at most
 * `CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT` of them, because upstream reads no more than that.
 */
function newsletterBriefRequestProblem(body: CampaignBriefRequest): { field: string; message: string } | null {
  const brand = typeof body.newsletterBrand === 'string' ? body.newsletterBrand.trim() : '';
  const issue = typeof body.newsletterIssue === 'string' ? body.newsletterIssue.trim() : '';
  if (brand === '') {
    return { field: 'newsletterBrand', message: 'newsletterBrand is required' };
  }
  if (issue === '') {
    return { field: 'newsletterIssue', message: 'newsletterIssue is required' };
  }
  if (deriveNewsletterSlug(brand, issue) === '') {
    return { field: 'newsletterIssue', message: 'newsletterBrand and newsletterIssue must contain letters or digits' };
  }
  if (typeof body.sourceText !== 'string' || body.sourceText.trim() === '') {
    return { field: 'sourceText', message: 'sourceText is required: the notes the issue is written from' };
  }
  if (campaignSurveySourceTextTooLong(body.sourceText)) {
    return { field: 'sourceText', message: `sourceText is longer than the ${CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS}-character limit` };
  }
  if (body.referenceEmailIds !== undefined) {
    if (
      !Array.isArray(body.referenceEmailIds) ||
      body.referenceEmailIds.length > CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT ||
      body.referenceEmailIds.some((id) => typeof id !== 'string' || !CAMPAIGN_HUBSPOT_EMAIL_ID_PATTERN.test(id))
    ) {
      return {
        field: 'referenceEmailIds',
        message: `referenceEmailIds must be at most ${CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT} HubSpot email ids`,
      };
    }
  }
  return null;
}

/**
 * campaign-service answers its own 404s (no connection, campaign gone from the platform) with a JSON
 * error body. A 404 without one is the route not being there at all, such as a campaign-service that
 * predates it: that is "not served here", with the route's own code, not a sentence to relay. A 404
 * whose body could not be read is not that proof, and, like any other error, is returned as it came.
 */
function notServedOr(error: unknown, operation: string, req: Request, code: string): unknown {
  const body: unknown = error instanceof MicroserviceError ? error.errorBody : undefined;
  const fromCampaignService = !!body && typeof body === 'object' && typeof (body as { message?: unknown }).message === 'string';
  // A 404 whose body could not be read carries the read failure as `originalError`: that is campaign-service
  // answering, body lost, never a missing route, so it is relayed as the 404 it is.
  if (error instanceof MicroserviceError && error.statusCode === 404 && !fromCampaignService && error.originalError === undefined) {
    return new ResourceNotFoundError('Route', undefined, { operation, service: 'campaign_controller', path: req.path, code });
  }
  return error;
}

/** This app's rollout flag for one platform's date change (#7462, #7515, #7548, #7952). */
function scheduleUpdateFlagFor(platform: CampaignSchedulePlatform): boolean {
  if (platform === REDDIT_SCHEDULE_UPDATE_PLATFORM) return canUpdateRedditSchedule();
  if (platform === GOOGLE_SCHEDULE_UPDATE_PLATFORM) return canUpdateGoogleSchedule();
  if (platform === META_SCHEDULE_UPDATE_PLATFORM) return canUpdateMetaSchedule();
  return canUpdateLinkedInSchedule();
}
