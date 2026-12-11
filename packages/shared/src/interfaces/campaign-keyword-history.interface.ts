// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Keyword history for the brief's keyword prompt (#6559)
// ---------------------------------------------------------------------------

/**
 * One keyword's traffic across earlier campaigns of an event series, as read from
 * ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_KEYWORD_PERFORMANCE (`RECORD_TYPE = 'keyword'`) with its daily rows
 * summed per keyword text. Case variants of one keyword arrive as separate rows; `rankKeywordHistory`
 * merges them. Measures are nullable because a row the warehouse could not fill must not throw.
 */
export interface KeywordHistoryRow {
  KEYWORD_TEXT: string;
  CLICKS: number | null;
  IMPRESSIONS: number | null;
  SPEND: number | null;
}

/**
 * One keyword's totals across earlier campaigns of the series, merged across case and spacing variants.
 * `spend` is in each account's own currency and is summed as-is, so it is kept for ordering only and never
 * shown to the model as money.
 */
export interface KeywordHistoryEntry {
  /** The keyword, lowercased with its spaces collapsed. */
  term: string;
  clicks: number;
  impressions: number;
  spend: number;
  /** Click-through rate as a percentage, rounded to two decimals. */
  ctr: number;
}
