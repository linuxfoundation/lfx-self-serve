// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google content suitability at create (G15, #7592): campaign-service's `googleAdsConfig.excludedContentLabels`
// (linuxfoundation/lfx-v2-campaign-service#966), behind its own `GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY`. Each label picked keeps the campaign's ads away from that
// kind of content, sent as a negative content label criterion on the campaign.
// ---------------------------------------------------------------------------

/**
 * The Google channels that take content label exclusions. campaign-service refuses them on every other channel:
 * Google's Performance Max criteria do not include content labels, and new Video campaigns take them at the account
 * level only (lfx-v2-campaign-service#966).
 */
export const GOOGLE_CHANNELS_WITH_CONTENT_SUITABILITY = ['display', 'demand-gen'] as const;

/** The content labels campaign-service accepts, in Google's ContentLabelType spelling, in the order the tab lists them. */
export const GOOGLE_CONTENT_LABELS = [
  'SEXUALLY_SUGGESTIVE',
  'TRAGEDY',
  'SOCIAL_ISSUES',
  'PROFANITY',
  'JUVENILE',
  'BELOW_THE_FOLD',
  'PARKED_DOMAIN',
  'VIDEO_RATING_DV_G',
  'VIDEO_RATING_DV_PG',
  'VIDEO_RATING_DV_T',
  'VIDEO_RATING_DV_MA',
  'VIDEO_NOT_YET_RATED',
  'VIDEO',
  'EMBEDDED_VIDEO',
  'LIVE_STREAMING_VIDEO',
] as const;

/** What the Implement tab calls each {@link GOOGLE_CONTENT_LABELS} value, in Google Ads' own wording. */
export const GOOGLE_CONTENT_LABEL_LABELS: Readonly<Record<(typeof GOOGLE_CONTENT_LABELS)[number], string>> = {
  SEXUALLY_SUGGESTIVE: 'Sexually suggestive',
  TRAGEDY: 'Death and tragedy',
  SOCIAL_ISSUES: 'Sensitive social issues',
  PROFANITY: 'Profanity and rough language',
  JUVENILE: 'Juvenile, gross and bizarre content',
  BELOW_THE_FOLD: 'Below the fold placements',
  PARKED_DOMAIN: 'Parked domains',
  VIDEO_RATING_DV_G: 'Content rated G (general audiences)',
  VIDEO_RATING_DV_PG: 'Content rated PG (most audiences with parental guidance)',
  VIDEO_RATING_DV_T: 'Content rated T (teen and older)',
  VIDEO_RATING_DV_MA: 'Content rated MA (mature audiences)',
  VIDEO_NOT_YET_RATED: 'Content not yet rated',
  VIDEO: 'Video',
  EMBEDDED_VIDEO: 'Embedded videos',
  LIVE_STREAMING_VIDEO: 'Live streaming videos',
};
