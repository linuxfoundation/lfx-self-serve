// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome } from '../interfaces/campaign-optimize.interface';

// Adding positive keywords to a live Reddit campaign on Optimize (#7495), through campaign-service's `add-keyword-targeting`
// (linuxfoundation/lfx-v2-campaign-service#891). Behind campaign-service's `REDDIT_KEYWORD_ADD_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD`.

/** Most keywords one `add-keyword-targeting` request may carry (the payload's `MaxLength(20)`). */
export const MAX_REDDIT_KEYWORD_ADDITIONS = 20;

/** Longest keyword `add-keyword-targeting` takes, in characters (the X create rules it reuses; the create editor allows more). */
export const REDDIT_KEYWORD_ADD_MAX_LENGTH = 80;

/** The `code` the BFF answers when an add may or may not have been applied: an answered 503 that says so, or no answer. */
export const REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE = 'REDDIT_KEYWORD_ADD_UNCONFIRMED';

/** What the BFF says alongside `REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE`. */
export const REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED =
  'The keyword add could not be confirmed and may or may not have been applied. Reload the keyword targeting to verify before retrying.';

/** How the BFF classifies a failed add: campaign-service's unconfirmed 503 says the "additions are unconfirmed". */
export const REDDIT_KEYWORD_ADD_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE,
  message: REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b/i,
};

/**
 * campaign-service's 409s on a Reddit add, told apart by their fixed sentences so the panel can word each one without
 * showing upstream text. Any other 409 keeps its generic wording.
 */
export const REDDIT_KEYWORD_ADD_CONFLICTS: readonly { marker: RegExp; code: string; message: string }[] = [
  {
    marker: /\bno keyword-targeted ad group\b/i,
    code: 'REDDIT_KEYWORD_ADD_NO_KEYWORD_AD_GROUP',
    message: 'This campaign targets communities only and has no keyword ad group, so keywords cannot be added to it. Nothing was changed.',
  },
  {
    marker: /\bmore than 1000 keywords\b/i,
    code: 'REDDIT_KEYWORD_ADD_LIMIT',
    message: 'The ad group would hold more than 1,000 keywords. Nothing was added: remove keywords first or add fewer.',
  },
];

/** A definite failure of the add in fixed words, by status. Nothing was added. */
export const REDDIT_KEYWORD_ADD_ERROR_MESSAGES: Readonly<Record<'conflict' | 'refused' | 'forbidden' | 'impersonating' | 'notFound', string>> = {
  conflict: 'Another change to this campaign is in progress, or the campaign cannot be changed now. Nothing was added: reload and try again.',
  refused: 'Reddit keyword adds are not turned on for this campaign yet, or the keywords were refused. Nothing was added.',
  forbidden: 'You do not have permission to change this campaign. Nothing was added.',
  impersonating: 'Keyword changes are unavailable while impersonating another user. Stop impersonating to make this change. Nothing was added.',
  notFound: 'This campaign or its keyword add was not found. Nothing was added.',
};

/** Per-keyword outcome labels and what each one means for the operator. */
export const REDDIT_KEYWORD_ADD_OUTCOME_TEXT: Readonly<Record<'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED', { label: string; detail: string }>> = {
  APPLIED: { label: 'Added', detail: '' },
  ALREADY_PRESENT: { label: 'Already targeted', detail: '' },
  FAILED: { label: 'Not added', detail: 'Reddit refused it, or it was not sent.' },
  UNCONFIRMED: { label: 'Not confirmed', detail: 'It may or may not have been added. Reload the keyword targeting to verify before retrying.' },
};

/** Why **Add keywords** is held: another keyword change to this campaign is running. */
export const REDDIT_KEYWORD_ADD_HELD_REASON = 'Another keyword change to this campaign is running. Wait for it to finish before adding keywords.';

/** Shown when a confirmed add is not sent because another keyword write of the campaign started while the dialog was open. */
export const REDDIT_KEYWORD_ADD_NOT_SENT_REASON =
  'Nothing was sent: another keyword change to this campaign started while you were confirming. Your keywords are still here; add them again once it finishes.';

/**
 * The code points whose simple-fold orbit the upper/lower walk in `redditKeywordFoldKey` gets wrong, each with the
 * lowest member of its orbit as Go's `unicode.SimpleFold` gives it (Go 1.27, Unicode 17, the version campaign-service
 * builds with). Found by comparing the walk with Go over every code point:
 * - dotless `ı` (U+0131) uppercases to `I`, but simple folding keeps it alone;
 * - `ι`, `Ι` and `ι` (U+1FBE) fold with the combining ypogegrammeni U+0345, which no mapping reaches from them;
 * - `μ` and `Μ` fold with the micro sign `µ` (U+00B5);
 * - `ΐ`/`ΰ` (U+1FD3, U+1FE3) fold with U+0390/U+03B0, whose upper cases expand;
 * - Cyrillic `Ꙋ`/`ꙋ` fold with U+1C88, and `ﬆ` (U+FB06) with `ﬅ` (U+FB05).
 */
export const REDDIT_KEYWORD_FOLD_EXCEPTIONS: ReadonlyMap<number, number> = new Map([
  [0x0131, 0x0131],
  [0x0399, 0x0345],
  [0x03b9, 0x0345],
  [0x1fbe, 0x0345],
  [0x039c, 0x00b5],
  [0x03bc, 0x00b5],
  [0x1fd3, 0x0390],
  [0x1fe3, 0x03b0],
  [0xa64a, 0x1c88],
  [0xa64b, 0x1c88],
  [0xfb06, 0xfb05],
]);
