// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome, GoogleBidStrategyName } from '../interfaces/campaign-optimize.interface';

// Deep-imported like its G28 sibling, so parallel Google gap PRs do not all edit the constants barrel.
// Changing a live Google Ads campaign's bid strategy on Optimize (G27, #7572), through campaign-service's
// `get-/update-google-bid-strategy` (linuxfoundation/lfx-v2-campaign-service#957). Behind campaign-service's
// `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED` and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`.

/** Every strategy campaign-service names, in the order the change form offers them, with the Google Ads UI's label. */
export const GOOGLE_BID_STRATEGY_LABELS: Readonly<Record<GoogleBidStrategyName, string>> = {
  'manual-cpc': 'Manual CPC',
  'maximize-clicks': 'Maximize clicks',
  'maximize-conversions': 'Maximize conversions',
  'target-cpa': 'Target CPA',
  'maximize-conversion-value': 'Maximize conversion value',
  'target-roas': 'Target ROAS',
};

/** campaign-service's target CPA bounds, in whole units of the ad account's currency (the create path's). */
export const GOOGLE_BID_STRATEGY_CPA_BOUNDS = { min: 0.01, max: 1000000 } as const;

/** campaign-service's target ROAS bounds, as a ratio (4 means 400%; Google's own bounds). */
export const GOOGLE_BID_STRATEGY_ROAS_BOUNDS = { min: 0.01, max: 1000 } as const;

/** The `code` the BFF answers when a change may or may not have been applied. */
export const GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE = 'GOOGLE_BID_STRATEGY_UNCONFIRMED';

/** What the BFF says alongside `GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE`. */
export const GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED =
  'The bid strategy change could not be confirmed and may or may not have been applied. Check the campaign’s bid strategy in Google Ads before retrying.';

/** How the BFF classifies a failed change: campaign-service's unconfirmed 503 says the change "is unconfirmed". */
export const GOOGLE_BID_STRATEGY_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE,
  message: GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b/i,
};
