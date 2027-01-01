// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome } from '../interfaces/campaign-optimize.interface';

// Adding one ad to a live Meta campaign (#7959), behind `LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD`.

/**
 * How long the BFF waits for the add. campaign-service allows 65 seconds for the media upload and the writes, then may
 * pause the replaced ad, and its own server gives up at 120 seconds. The BFF waits as long, so an answer that says what
 * exists on Meta is not lost to a shorter limit here.
 */
export const META_AD_ADD_TIMEOUT_MS = 120_000;

/** The `code` the BFF answers when the new ad may or may not exist. A repeat could add a second one. */
export const META_AD_ADD_UNCONFIRMED_CODE = 'META_AD_ADD_UNCONFIRMED';

/** campaign-service's words for a failure that is sure no ad exists, though its creative or an upload may. */
export const META_AD_ADD_NOT_CREATED_MARKER = /\bno (?:creative or )?ad was created\b/i;

/**
 * How the BFF classifies a failed add: campaign-service's 503s say UNCONFIRMED when a write may have reached Meta. Two of
 * them are only unsure about the creative or an upload and say that no ad was created, so they are not matched and keep
 * campaign-service's own sentence.
 */
export const META_AD_ADD_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: META_AD_ADD_UNCONFIRMED_CODE,
  message: 'Whether the new ad was added could not be confirmed. Check the ad set in Meta Ads Manager before trying again, because a repeat adds another ad.',
  marker: new RegExp(`^(?!.*${META_AD_ADD_NOT_CREATED_MARKER.source}).*\\bunconfirmed\\b`, 'i'),
};

/** The `code` the BFF answers when the new ad exists but a later step did not finish. The add must not be repeated. */
export const META_AD_ADD_INCOMPLETE_CODE = 'META_AD_ADD_INCOMPLETE';

/** What the BFF says alongside `META_AD_ADD_INCOMPLETE_CODE`. */
export const META_AD_ADD_INCOMPLETE_MESSAGE =
  'The new ad was added on Meta, but a later step did not finish. Do not add it again. Reload the ads and check the status of the new ad, and of any ad it replaces.';

/**
 * campaign-service's words for an ad that exists, whatever came after: "the new ad 120… WAS added on Meta" and "the new
 * ad 120… (creative 120…) was added". Its other failures say "nothing was added" or name the creative.
 */
export const META_AD_ADD_EXISTS_MARKER = /\bthe new ad [1-9]\d* (?:\(creative [^)]*\) )?was added\b/i;
