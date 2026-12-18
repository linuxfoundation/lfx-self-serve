// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_BIDDING_BOUNDS,
  GOOGLE_ADS_DECIMAL_NUMBER_PATTERN,
  GOOGLE_BIDDING_DEFAULT_BY_CHANNEL,
  googleAdsTrimSpace,
  googleAdsWellFormed,
} from '../constants/campaign.constants';
import type { CampaignCreateKeyword, CampaignKeyword } from '../interfaces/campaign.interface';
import { googleEffectiveBiddingStrategy } from './campaign-google-criteria.utils';
import { googleAdGroupNameKey } from './campaign-google-demand-gen-ad-groups.utils';

/**
 * Keyword-level CPC bids on a Google Search create (G8, lfx-v2-campaign-service#872): each keyword's own
 * manual max CPC, sent as `keywords[].cpcBid` in whole units of the ad account's currency.
 *
 * campaign-service judges it as it judges the campaign's `cpcBid` (`validateCPCBid`: 0.01..100000, 0 is
 * unset), refuses it under any strategy but Manual CPC (`validateBiddingPlan`), and refuses two entries
 * that dedupe to one keyword with different bids (`validateKeywordList`). The Implement tab holds Create
 * on the same rules and the BFF refuses the create with the same sentence.
 */

/** The strategy that bids a keyword's own CPC; every other one stores it and never uses it. */
const MANUAL_CPC = GOOGLE_BIDDING_DEFAULT_BY_CHANNEL.search;

/**
 * The key a keyword's bid is held under, built as campaign-service's `validateKeywordList` keys a
 * duplicate: the match type and the text trimmed with Go's whitespace set (`strings.TrimSpace`, not
 * JavaScript's `trim`, which disagree on U+0085 and U+FEFF), lone surrogates read as U+FFFD as Go's JSON
 * decoder reads them, and the text simple-case-folded (`textfold.Key`, so `σ` and `ς` share a key, not
 * `toLowerCase`). Two brief rows with one key are one keyword upstream.
 */
export function googleKeywordBidKey(term: string, matchType: string): string {
  return `${googleAdsTrimSpace(matchType).toUpperCase()}\u0000${googleAdGroupNameKey(googleAdsTrimSpace(googleAdsWellFormed(term)))}`;
}

/** The keywords as the bid column lists them: one row per key, in the brief's order. */
export function googleKeywordBidRows<T extends Pick<CampaignKeyword, 'term' | 'matchType'>>(keywords: readonly T[]): T[] {
  const seen = new Set<string>();
  return keywords.filter((keyword) => {
    const key = googleKeywordBidKey(keyword.term, keyword.matchType);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * One typed bid as a number, or `undefined` when it is blank, 0 (unset upstream) or not a plain decimal.
 * The text is checked against {@link GOOGLE_ADS_DECIMAL_NUMBER_PATTERN} before `Number()`, which would
 * also read `0x10`, `0b11` and `1e2` as bids the operator never typed.
 */
export function googleKeywordBidAmount(raw: string | undefined): number | undefined {
  const text = (raw ?? '').trim();
  if (!GOOGLE_ADS_DECIMAL_NUMBER_PATTERN.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value !== 0 ? value : undefined;
}

/**
 * What is wrong with the typed bids, as one sentence naming the keyword, or `null`. Blank is unset and
 * fine; text that is not a number, or a number outside campaign-service's CPC range, is reported.
 */
export function googleKeywordBidsInputError(
  keywords: readonly Pick<CampaignKeyword, 'term' | 'matchType'>[],
  bids: Readonly<Record<string, string>>
): string | null {
  const { min, max } = GOOGLE_ADS_BIDDING_BOUNDS.cpcBid;
  for (const keyword of googleKeywordBidRows(keywords)) {
    const text = (bids[googleKeywordBidKey(keyword.term, keyword.matchType)] ?? '').trim();
    if (text === '') continue;
    const value = GOOGLE_ADS_DECIMAL_NUMBER_PATTERN.test(text) ? Number(text) : Number.NaN;
    const term = googleAdsTrimSpace(keyword.term);
    if (!Number.isFinite(value)) return `The bid for "${term}" must be a number.`;
    if (value !== 0 && (value < min || value > max)) return `The bid for "${term}" must be between ${min} and ${max}.`;
  }
  return null;
}

/**
 * The keywords with each one's typed bid added as `cpcBid`. A keyword with no bid is returned as it
 * came, so a create with no bids carries exactly the keywords it carried before.
 */
export function googleKeywordsWithBids<T extends CampaignKeyword>(
  keywords: readonly T[],
  bids: Readonly<Record<string, string>>
): (T & CampaignCreateKeyword)[] {
  return keywords.map((keyword) => {
    const cpcBid = googleKeywordBidAmount(bids[googleKeywordBidKey(keyword.term, keyword.matchType)]);
    return cpcBid === undefined ? keyword : { ...keyword, cpcBid };
  });
}

/**
 * Why campaign-service would refuse the request's keyword bids, or `null`, judged on the wire list
 * (`{text, matchType, cpcBid?}`) and the request's `biddingStrategy`, read as upstream reads it
 * ({@link googleEffectiveBiddingStrategy}: trimmed, lower-cased, blank meaning Search's default, Manual CPC). Each bid that is set must be a finite number in range; any bid under another strategy is
 * refused; and two entries that fold to one keyword must not name different bids.
 */
export function googleKeywordBidsRefusal(keywords: unknown, biddingStrategy: unknown): string | null {
  if (!Array.isArray(keywords)) return null;
  const { min, max } = GOOGLE_ADS_BIDDING_BOUNDS.cpcBid;
  const strategy = googleEffectiveBiddingStrategy(biddingStrategy, 'search');
  const bidByKey = new Map<string, number>();
  for (const entry of keywords) {
    const record = (entry ?? {}) as Record<string, unknown>;
    const bid = record['cpcBid'];
    if (bid === undefined || bid === null || bid === 0) continue;
    const text = typeof record['text'] === 'string' ? googleAdsTrimSpace(record['text']) : '';
    if (typeof bid !== 'number' || !Number.isFinite(bid)) return `The bid for keyword "${text}" must be a number.`;
    if (bid < min || bid > max) return `The bid for keyword "${text}" must be between ${min} and ${max}.`;
    if (strategy !== MANUAL_CPC) {
      return `Keyword bids apply only under Manual CPC; Google ignores them under ${strategy}. Clear the keyword bids or choose Manual CPC.`;
    }
  }
  for (const entry of keywords) {
    const record = (entry ?? {}) as Record<string, unknown>;
    const text = typeof record['text'] === 'string' ? record['text'] : '';
    const matchType = typeof record['matchType'] === 'string' ? record['matchType'] : '';
    const bid = typeof record['cpcBid'] === 'number' ? record['cpcBid'] : 0;
    const key = googleKeywordBidKey(text, matchType);
    const earlier = bidByKey.get(key);
    if (earlier !== undefined && earlier !== bid)
      return `Keyword "${googleAdsTrimSpace(text)}" (${googleAdsTrimSpace(matchType).toUpperCase()}) is listed twice with different bids; keep one.`;
    bidByKey.set(key, bid);
  }
  return null;
}
