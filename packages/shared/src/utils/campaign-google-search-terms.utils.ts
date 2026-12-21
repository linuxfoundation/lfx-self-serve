// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_GOOGLE_SEARCH_TERM_STATUS_LABELS as STATUS_LABELS } from '../constants/campaign-google-search-terms.constants';
import { MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH } from '../constants/campaign.constants';
import type {
  CampaignNegativeKeywordLastOutcome,
  CampaignNegativeKeywordsRequestState,
  CampaignServiceSearchTermRow,
  CampaignServiceSearchTerms,
  GoogleSearchTermNegativeAction,
  GoogleSearchTermNegativeState,
  GoogleSearchTermsTable,
  GoogleSearchTermsTableRow,
} from '../interfaces/campaign.interface';
import { utcWindowLabel } from './campaign-linkedin-creative-performance.utils';
import { parseNegativeKeywordInput } from './campaign.utils';

const NOT_REPORTED = 'Not reported';

/**
 * One Google Ads campaign's search terms (lfx-v2-campaign-service#935) as the Optimize tab's search terms
 * table shows them. Rows keep campaign-service's order (impressions, descending). Cost has no currency
 * symbol: its column names the customer's currency, or says it was not reported.
 *
 * Each row says whether "Add as negative" can be offered: not for a term Google already excludes, and
 * not for one the negative-keyword lever would refuse (over Google's 80 characters, or characters a
 * keyword cannot hold), which says why instead.
 */
export function buildGoogleSearchTermsTable(read: CampaignServiceSearchTerms): GoogleSearchTermsTable {
  // An answer of the wrong shape is a failed read, never "no search terms", which only a real empty list may say.
  if (!read || !Array.isArray(read.terms)) {
    throw new Error('The search terms read carried no terms list');
  }
  const code = typeof read.currency === 'string' && /^[A-Z]{3}$/.test(read.currency) ? read.currency : null;
  return {
    rows: read.terms.map(searchTermRow),
    costLabel: code === null ? 'Cost (currency not reported)' : `Cost (${code})`,
    windowLabel: utcWindowLabel(read.window_start, read.window_end),
    truncated: read.truncated === true,
  };
}

function searchTermRow(row: CampaignServiceSearchTermRow): GoogleSearchTermsTableRow {
  const term = typeof row.search_term === 'string' ? row.search_term : '';
  const parsed = parseNegativeKeywordInput(term, MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH);
  const negativeText = parsed.keywords.length === 1 && parsed.problems.length === 0 ? parsed.keywords[0] : '';
  const excluded = row.excluded === true;
  return {
    key: `${row.ad_group_id}:${term}`,
    searchTerm: term,
    negativeText,
    status: Object.hasOwn(STATUS_LABELS, row.status) ? STATUS_LABELS[row.status] : STATUS_LABELS['UNKNOWN'],
    impressions: countText(row.impressions),
    clicks: countText(row.clicks),
    cost: finite(row.cost_micros) && row.cost_micros >= 0 ? moneyText(row.cost_micros / 1_000_000) : NOT_REPORTED,
    conversions: finite(row.conversions) && row.conversions >= 0 ? row.conversions.toLocaleString('en-US', { maximumFractionDigits: 2 }) : NOT_REPORTED,
    negative: negativeState(excluded, negativeText),
    added: row.added === true,
    unsendableReason: excluded || negativeText !== '' ? '' : (parsed.problems[0]?.reason ?? 'This term cannot be sent as a negative keyword.'),
  };
}

/**
 * The last outcome recorded for a term in the campaign's negative-keyword request, matched without regard to
 * case as Google matches keywords, and only when it settled AFTER `readAfterSeq`: an outcome older than the
 * search terms read on screen is superseded by that read (a negative removed in Google Ads since reads as
 * not excluded again).
 */
export function googleSearchTermLastOutcome(
  negativeText: string,
  request: CampaignNegativeKeywordsRequestState | null,
  readAfterSeq: number
): CampaignNegativeKeywordLastOutcome | null {
  if (request === null) {
    return null;
  }
  const wanted = negativeText.toLowerCase();
  let last: CampaignNegativeKeywordLastOutcome | null = null;
  for (const [text, outcome] of Object.entries(request.keywordOutcomes)) {
    if (text.toLowerCase() === wanted && outcome.seq > readAfterSeq && (last === null || outcome.seq > last.seq)) {
      last = outcome;
    }
  }
  return last;
}

/** The newest outcome sequence number in a request, 0 when none settled: a read started now supersedes them all. */
export function negativeKeywordOutcomesSeq(request: CampaignNegativeKeywordsRequestState | null): number {
  return request === null ? 0 : Object.values(request.keywordOutcomes).reduce((max, outcome) => Math.max(max, outcome.seq), 0);
}

/**
 * The "Add as negative" action of one sendable, not-yet-excluded term, from the campaign's negative-keyword
 * request state (the root `CampaignNegativeKeywordsService`): `negative` once this term was added or found
 * already present after the read on screen, busy while any keyword write of the campaign is out (sending
 * when this term is in it), and otherwise available with the last outcome (refused, or not confirmed) beside it.
 */
export function googleSearchTermNegativeAction(
  negativeText: string,
  request: CampaignNegativeKeywordsRequestState | null,
  writeHeld: boolean,
  readAfterSeq = 0
): GoogleSearchTermNegativeAction {
  const none: GoogleSearchTermNegativeAction = { state: 'none', sending: false, outcomeLabel: '', outcomeDetail: '', outcomeTone: 'none' };
  if (negativeText === '') {
    return none;
  }
  const wanted = negativeText.toLowerCase();
  const sending = request?.pending === true && request.sent.some((text) => text.toLowerCase() === wanted);
  const last = googleSearchTermLastOutcome(negativeText, request, readAfterSeq);
  // A confirmed negative stays shown while another write runs; only a resend of this very term hides it.
  if (!sending && last !== null && (last.outcome === 'APPLIED' || last.outcome === 'ALREADY_PRESENT')) {
    return { ...none, state: 'negative', outcomeLabel: last.label };
  }
  if (request?.pending) {
    return { ...none, state: 'busy', sending };
  }
  const state = writeHeld ? 'busy' : 'available';
  if (last === null) {
    return { ...none, state };
  }
  const outcomeTone = last.outcome === 'UNCONFIRMED' ? 'warning' : 'error';
  return { ...none, state, outcomeLabel: last.label, outcomeDetail: last.detail, outcomeTone };
}

function negativeState(excluded: boolean, negativeText: string): GoogleSearchTermNegativeState {
  if (excluded) {
    return 'excluded';
  }
  return negativeText === '' ? 'unsendable' : 'available';
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function countText(value: unknown): string {
  return finite(value) && value >= 0 ? value.toLocaleString('en-US') : NOT_REPORTED;
}

function moneyText(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
