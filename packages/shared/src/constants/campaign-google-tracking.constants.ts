// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google campaign tracking at create (G34, #7571): campaign-service's `googleAdsConfig.trackingUrlTemplate`,
// `finalUrlSuffix` and `urlCustomParameters` (linuxfoundation/lfx-v2-campaign-service#960), behind its own
// `GOOGLE_ADS_TRACKING_ENABLED` and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING`. The limits are
// campaign-service's (`validateURLTracking`).
// ---------------------------------------------------------------------------

/** The longest tracking template or final URL suffix campaign-service accepts (`MaxTrackingURLLength`). */
export const GOOGLE_TRACKING_MAX_LENGTH = 2048;

/** Google's limits on campaign custom parameters (`MaxCustomParameters`, `MaxCustomParameterKeyLen`, `MaxCustomParameterValueLen`). */
export const GOOGLE_CUSTOM_PARAMETERS_MAX = 8;
export const GOOGLE_CUSTOM_PARAMETER_KEY_MAX_LENGTH = 16;
/** In bytes of UTF-8, campaign-service's `MaxCustomParameterValueLen` and the Google Ads API's limit (#7593), so an accented letter counts as 2. */
export const GOOGLE_CUSTOM_PARAMETER_VALUE_MAX_BYTES = 200;

/** The ValueTrack tags that insert the final URL; a tracking template must contain one (`lpurlTags`). */
export const GOOGLE_FINAL_URL_TAGS = [
  '{lpurl}',
  '{lpurl+2}',
  '{lpurl+3}',
  '{unescapedlpurl}',
  '{escapedlpurl}',
  '{escapedlpurl+2}',
  '{escapedlpurl+3}',
] as const;

/** The utm_* keys LFX sets on every Google final URL; a template or suffix may not set them again (`lfxUTMKeys`). */
export const GOOGLE_LFX_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;

/**
 * Custom parameter names campaign-service refuses (`reservedCustomParameterKeys`): the account tracking template fills
 * `utm_campaign={_utmcampaign}` from `utmcampaign`, which would give each click a second utm_campaign.
 */
export const GOOGLE_RESERVED_CUSTOM_PARAMETER_KEYS = ['utmcampaign'] as const;

/** An empty set of tracking inputs. */
export const EMPTY_GOOGLE_TRACKING_DRAFT = { trackingUrlTemplate: '', finalUrlSuffix: '', customParameters: '' } as const;
