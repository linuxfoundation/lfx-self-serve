// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome, GoogleKeywordMatchType } from '../interfaces/campaign-optimize.interface';

// Kept out of the constants barrel, which the initial bundle imports (#7522): deep-import this file.
// Adding keywords to a live Google Ads Search campaign on Optimize (G28, #7543), through campaign-service's
// `add-keyword-targeting` with `keyword_entries` (linuxfoundation/lfx-v2-campaign-service#926). Behind campaign-service's
// `GOOGLE_ADS_KEYWORD_ADD_ENABLED` and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD`.

/** Most keywords one add may carry (the payload's `MaxLength(20)`). */
export const MAX_GOOGLE_KEYWORD_ADDITIONS = 20;

/** Longest keyword text Google Ads takes, in characters (campaign-service `MaxKeywordTextRunes`). */
export const GOOGLE_KEYWORD_ADD_MAX_LENGTH = 80;

/**
 * The characters a keyword added here may hold: letters, combining marks, digits, spaces and `& ' . -`. campaign-service's
 * `keyword-addition-input.text` pattern, the same rule as its negative add. Tested against the normalized text, whose only
 * whitespace is a plain space, so a character such as U+FEFF that JavaScript's `\s` counts as a space is refused.
 */
export const GOOGLE_KEYWORD_ADD_TEXT_PATTERN = /^[\p{L}\p{M}\p{N} &'.-]+$/u;

/** The match types, in the order the editor offers them (campaign-service's `Exact`, `Phrase`, `Broad`). */
export const GOOGLE_KEYWORD_MATCH_TYPES: readonly GoogleKeywordMatchType[] = ['Phrase', 'Exact', 'Broad'];

/** A keyword's own max CPC bid, in the account currency (campaign-service's `cpc_bid`: 0.01 to 100000; empty is none). */
export const GOOGLE_KEYWORD_ADD_BID_BOUNDS = { min: 0.01, max: 100000 } as const;

/** The `code` the BFF answers when an add may or may not have been applied: an answered 503 that says so, or no answer. */
export const GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE = 'GOOGLE_KEYWORD_ADD_UNCONFIRMED';

/** What the BFF says alongside `GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE`. */
export const GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED =
  "The keyword add could not be confirmed and may or may not have been applied. Reload the campaign's keywords to verify before retrying.";

/** How the BFF classifies a failed add: campaign-service's unconfirmed 503 says the "additions are unconfirmed". */
export const GOOGLE_KEYWORD_ADD_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE,
  message: GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b/i,
};

/**
 * campaign-service's 409s on a Google add, told apart by their fixed sentences so the panel can word each one without
 * showing upstream text. Any other 409 keeps its generic wording.
 */
export const GOOGLE_KEYWORD_ADD_CONFLICTS: readonly { marker: RegExp; code: string; message: string }[] = [
  {
    marker: /\bto a Google Ads Search campaign only\b/i,
    code: 'GOOGLE_KEYWORD_ADD_NOT_SEARCH',
    message: 'Keywords can be added only to a Google Search campaign. Nothing was changed.',
  },
  {
    marker: /\bdoes not bid Manual CPC\b/i,
    code: 'GOOGLE_KEYWORD_ADD_BID_NOT_MANUAL',
    message: 'This campaign does not bid Manual CPC, so a keyword bid would never be used. Nothing was added: clear the bids and try again.',
  },
  {
    marker: /\bseveral ad groups . name one with ad_group_id\b/i,
    code: 'GOOGLE_KEYWORD_ADD_NAME_AD_GROUP',
    message: 'This campaign has several ad groups. Pick the ad group to add the keywords to. Nothing was added.',
  },
];

/** A definite failure of the add in fixed words, by status. Nothing was added. */
export const GOOGLE_KEYWORD_ADD_ERROR_MESSAGES: Readonly<Record<'conflict' | 'refused' | 'forbidden' | 'impersonating' | 'notFound', string>> = {
  conflict: 'Another change to this campaign is in progress, or the campaign cannot be changed now. Nothing was added: reload and try again.',
  refused: 'Google keyword adds are not turned on for this campaign yet, or the keywords were refused. Nothing was added.',
  forbidden: 'You do not have permission to change this campaign. Nothing was added.',
  impersonating: 'Keyword changes are unavailable while impersonating another user. Stop impersonating to make this change. Nothing was added.',
  notFound: 'This campaign or its keyword add was not found. Nothing was added.',
};

/** Per-keyword outcome labels and what each one means for the operator. */
export const GOOGLE_KEYWORD_ADD_OUTCOME_TEXT: Readonly<Record<'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED', { label: string; detail: string }>> = {
  APPLIED: { label: 'Added', detail: '' },
  ALREADY_PRESENT: { label: 'Already in the ad group', detail: 'A bid entered for it was not applied.' },
  FAILED: { label: 'Not added', detail: 'Google refused it, or it was not sent.' },
  UNCONFIRMED: { label: 'Not confirmed', detail: "It may or may not have been added. Reload the campaign's keywords to verify before retrying." },
};

/** The detail for a FAILED keyword with `error_code` PAUSED: the ad group holds it paused. */
export const GOOGLE_KEYWORD_ADD_PAUSED_DETAIL = 'The ad group already holds it with this match type, paused, so it does not serve. Nothing was sent.';

/** Shown when a confirmed add is not sent because another keyword write of the campaign started while the dialog was open. */
export const GOOGLE_KEYWORD_ADD_NOT_SENT_REASON =
  'Nothing was sent: another keyword change to this campaign started while you were confirming. Your keywords are still here; add them again once it finishes.';
