// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome } from '../interfaces/campaign-optimize.interface';

// Changing one Reddit ad's creative from Optimize (#7566), through campaign-service's `change-reddit-ad-creative`
// (linuxfoundation/lfx-v2-campaign-service#950). Behind campaign-service's `REDDIT_AD_CREATIVE_UPDATE_ENABLED` and this
// app's `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`. Re-exported from the constants barrel.

/** The longest image or destination URL campaign-service accepts (`MaxLength(2048)` in `design/brief.go`). */
export const REDDIT_AD_CREATIVE_MAX_URL_LENGTH = 2048;

/** What the form says about the post campaign-service writes, whatever the original create set. */
export const REDDIT_AD_CREATIVE_POST_NOTE =
  "Reddit gets a new image post with this headline, call to action and image, and the ad shows it instead. The new post has comments turned off and no display URL: the old post's comments setting and display URL are not carried over. The old post is not deleted, and other ads may still use it.";

/** What the form says about the destination URL field. */
export const REDDIT_AD_CREATIVE_CLICK_URL_NOTE =
  "Leave empty to keep the ad's current destination. A URL entered here is sent as typed: no UTM parameters are added.";

/** The `code` the BFF answers when a creative change may or may not have reached Reddit. */
export const REDDIT_AD_CREATIVE_UNCONFIRMED_CODE = 'REDDIT_AD_CREATIVE_UNCONFIRMED';

/**
 * What the BFF says alongside `REDDIT_AD_CREATIVE_UNCONFIRMED_CODE`. No retry is offered: every attempt authors another
 * post, so the ad is checked first.
 */
export const REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED =
  'The creative change could not be confirmed: a new post may exist, and the ad may still show its old post. Check the ad in Reddit Ads Manager before changing it again, because each change creates another post.';

/**
 * How the BFF classifies a failed creative change. campaign-service's 503s for a write whose outcome is unknown say
 * "UNCONFIRMED" (the post's creation, or the ad's PATCH); its definite 503s say "nothing was changed" or that the ad
 * "STILL SHOWS ITS OLD POST", and keep its own sentence.
 */
export const REDDIT_AD_CREATIVE_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: REDDIT_AD_CREATIVE_UNCONFIRMED_CODE,
  message: REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b/i,
};

/** A 409 or 503 that says the creative WAS changed on Reddit, though the campaign's record of it was not: partially applied. */
export const REDDIT_AD_CREATIVE_PARTIAL_MARKER = /\bwas changed on Reddit\b/i;

/** campaign-service's 400 while `REDDIT_AD_CREATIVE_UPDATE_ENABLED` is off. */
export const REDDIT_AD_CREATIVE_DISABLED_MARKER = /ad creative changes are disabled on this deployment/i;

/** Fixed sentences for the panel, by outcome. */
export const REDDIT_AD_CREATIVE_MESSAGES = {
  stale: 'This campaign changed since it was loaded, so nothing was changed. Select Refresh campaigns, then try again.',
  versionMissing: 'Nothing was changed because the campaign version did not reach the service. Try again in a moment.',
  disabled: "Changing a Reddit ad's creative is not turned on for this deployment yet.",
  forbidden: 'You do not have permission to change this campaign. Nothing was changed.',
  impersonating: 'Changes are unavailable while impersonating another user. Nothing was changed.',
  notFound: 'This campaign or its Reddit connection was not found. Nothing was changed.',
  failedFallback: "The ad's creative could not be changed. Nothing was changed on Reddit.",
  partialAdvice: 'Select Refresh campaigns before changing this campaign again, and do not repeat this change.',
  mismatch: 'The answer did not match the change that was asked for.',
} as const;

/** Opens the creative form's live error summary, announced when a submit finds invalid fields. */
export const REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX = 'Nothing was sent. Fix these first:';

/** Field messages of the creative form, mirroring campaign-service's `ValidateAdCreative`. */
export const REDDIT_AD_CREATIVE_FIELD_MESSAGES = {
  headlineRequired: 'Enter a headline.',
  headlineTooLong: 'The headline can be at most 300 characters.',
  callToAction: 'Choose one of the listed calls to action.',
  imageUrlRequired: 'Enter the image URL.',
  imageUrlInvalid: 'Enter a full http or https image URL, with no user name or password in it.',
  imageAssetRequired: 'Choose a stored image.',
  clickUrlInvalid: 'Enter a full http or https URL, with no user name or password in it.',
  clickUrlQuery: "The URL's query is not valid: write a semicolon as %3B and a lone percent sign as %25.",
  urlTooLong: 'The URL can be at most 2,048 characters.',
  imageSource: 'Send exactly one image: an image URL or a stored image.',
} as const;
