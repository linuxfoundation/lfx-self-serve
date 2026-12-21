// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome } from '../interfaces/campaign-optimize.interface';

// Kept out of the constants barrel, which the initial bundle imports (#7522): deep-import this file.
// Removing Google negative keywords and attaching or detaching shared negative keyword lists on Optimize (G29, #7573),
// behind campaign-service's `GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE`.

/** Most criteria one removal may name (campaign-service's `MaxLength(60)`). */
export const MAX_GOOGLE_NEGATIVE_REMOVALS = 60;

/** Most lists one change may attach, and most it may detach (campaign-service's `MaxLength(20)` each way). */
export const MAX_GOOGLE_SHARED_NEGATIVE_LIST_CHANGES = 20;

/** A Google id: what campaign-service takes as a criterion id. */
export const GOOGLE_NEGATIVE_CRITERION_ID_PATTERN = /^[1-9][0-9]{0,18}$/;

/** A shared set resource name: what campaign-service takes as a list to attach or detach. */
export const GOOGLE_SHARED_NEGATIVE_LIST_PATTERN = /^customers\/[0-9]+\/sharedSets\/[1-9][0-9]{0,18}$/;

/** The `code` the BFF answers when a negatives write may or may not have been applied. */
export const GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE = 'GOOGLE_NEGATIVE_EDIT_UNCONFIRMED';

/** What the BFF says alongside `GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE`. */
export const GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED =
  "The change could not be confirmed and may or may not have been applied. Reload the campaign's negatives to verify before retrying.";

/** How the BFF classifies a failed write: campaign-service's unconfirmed 503 says the change "is unconfirmed". */
export const GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: GOOGLE_NEGATIVE_EDIT_UNCONFIRMED_CODE,
  message: GOOGLE_NEGATIVE_EDIT_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b/i,
};
