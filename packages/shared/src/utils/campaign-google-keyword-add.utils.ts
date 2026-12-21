// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { KEYWORD_LEVER_DEFINITE_FAILURE_STATUSES } from '../constants/campaign-optimize.constants';
import {
  GOOGLE_KEYWORD_ADD_BID_BOUNDS,
  GOOGLE_KEYWORD_ADD_CONFLICTS,
  GOOGLE_KEYWORD_ADD_ERROR_MESSAGES,
  GOOGLE_KEYWORD_ADD_MAX_LENGTH,
  GOOGLE_KEYWORD_ADD_OUTCOME_TEXT,
  GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  GOOGLE_KEYWORD_ADD_PAUSED_DETAIL,
  GOOGLE_KEYWORD_ADD_TEXT_PATTERN,
  GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE,
  GOOGLE_KEYWORD_MATCH_TYPES,
  MAX_GOOGLE_KEYWORD_ADDITIONS,
} from '../constants/campaign-google-keyword-add.constants';
import type { KeywordMetrics } from '../interfaces/campaign.interface';
import { IMPERSONATION_READ_ONLY_ERROR_CODE } from '../constants/newsletter-member-benefit.constants';
import type {
  CampaignServiceKeywordAdditionInput,
  CampaignServiceKeywordTargetingAdditions,
  GoogleKeywordAddAdGroupOption,
  GoogleKeywordAddEntry,
  GoogleKeywordAddOutcomeRow,
  GoogleKeywordAddRequest,
  GoogleKeywordAddState,
  GoogleKeywordMatchType,
  RedditKeywordAddBatchOutcome,
} from '../interfaces/campaign-optimize.interface';
import { redditKeywordFoldKey } from './campaign-reddit-keyword-add.utils';

/**
 * Adding keywords to a live Google Ads Search campaign on Optimize (G28, #7543), through campaign-service's
 * `add-keyword-targeting` with `keyword_entries` (cs#926). The rules mirror campaign-service's own
 * (`googleads.ValidateKeywordAdditions`): whitespace runs collapsed, 1 to 80 characters of letters, digits, spaces and
 * `& ' . -`, one of Exact/Phrase/Broad, a bid of 0.01 to 100000 or none, and a repeat of (match type, case-folded text)
 * dropped, first kept. campaign-service answers POSITIONALLY over exactly that list, so this module builds it the same way.
 */

/**
 * Go's `unicode.IsSpace` set, which campaign-service's `strings.Fields` splits on. JavaScript's `\s` differs: it lacks
 * U+0085 (next line) and adds U+FEFF, so a keyword it would keep or refuse could be read differently upstream.
 */
const GO_SPACE_RUN = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u;

/** A keyword's text as campaign-service sends it: split on Go's whitespace (`strings.Fields`), joined by one space. */
export function googleKeywordAddText(raw: string): string {
  return raw.split(GO_SPACE_RUN).filter(Boolean).join(' ');
}

/** The key campaign-service compares Google keywords by: match type plus the simple-folded text (`textfold.Key`). */
export function googleKeywordAddKey(entry: Pick<GoogleKeywordAddEntry, 'text' | 'matchType'>): string {
  return `${entry.matchType}\u0000${redditKeywordFoldKey(googleKeywordAddText(entry.text))}`;
}

/** A bid in micros, as campaign-service compares two bids for one keyword (`null` is none). */
function bidMicros(bid: number | null): number {
  return bid === null ? 0 : Math.round(bid * 1_000_000);
}

/** Whether `value` is one of campaign-service's match types. */
export function isGoogleKeywordMatchType(value: unknown): value is GoogleKeywordMatchType {
  return typeof value === 'string' && (GOOGLE_KEYWORD_MATCH_TYPES as readonly string[]).includes(value);
}

/** Why one staged keyword cannot be sent, or `null`. */
export function googleKeywordAddRefusal(entry: GoogleKeywordAddEntry): string | null {
  const text = googleKeywordAddText(entry.text);
  if (text === '') return 'Enter the keyword text.';
  if ([...text].length > GOOGLE_KEYWORD_ADD_MAX_LENGTH) return `"${text}" is longer than ${GOOGLE_KEYWORD_ADD_MAX_LENGTH} characters.`;
  if (!GOOGLE_KEYWORD_ADD_TEXT_PATTERN.test(text)) return `"${text}" may hold only letters, digits, spaces and & ' . -`;
  if (!isGoogleKeywordMatchType(entry.matchType)) return `"${text}" needs a match type: Exact, Phrase or Broad.`;
  const bid = entry.cpcBid;
  if (bid !== null && (!Number.isFinite(bid) || bid < GOOGLE_KEYWORD_ADD_BID_BOUNDS.min || bid > GOOGLE_KEYWORD_ADD_BID_BOUNDS.max)) {
    return `The bid for "${text}" must be from ${GOOGLE_KEYWORD_ADD_BID_BOUNDS.min} to ${GOOGLE_KEYWORD_ADD_BID_BOUNDS.max}, or empty.`;
  }
  return null;
}

/**
 * The keywords an add sends, from what the operator staged: each text normalized ({@link googleKeywordAddText}), a
 * refused one dropped, and a repeat by {@link googleKeywordAddKey} dropped (first kept). This is the list
 * campaign-service answers position by position.
 */
export function googleKeywordAddRequestEntries(staged: readonly GoogleKeywordAddEntry[]): GoogleKeywordAddEntry[] {
  const seen = new Set<string>();
  const out: GoogleKeywordAddEntry[] = [];
  for (const raw of staged) {
    const entry: GoogleKeywordAddEntry = { text: googleKeywordAddText(raw.text), matchType: raw.matchType, cpcBid: raw.cpcBid };
    if (googleKeywordAddRefusal(entry) !== null) continue;
    const key = googleKeywordAddKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

/**
 * Why **Add keywords** cannot send what is staged, or `''`: nothing staged, a keyword campaign-service would refuse, one
 * keyword staged twice with two different bids (campaign-service refuses that rather than pick one), or more than
 * {@link MAX_GOOGLE_KEYWORD_ADDITIONS}.
 */
export function googleKeywordAddBlockedReason(staged: readonly GoogleKeywordAddEntry[]): string {
  if (staged.length === 0) return 'Enter at least one keyword to add.';
  for (const entry of staged) {
    const refusal = googleKeywordAddRefusal(entry);
    if (refusal !== null) return refusal;
  }
  const bids = new Map<string, number>();
  for (const entry of staged) {
    const key = googleKeywordAddKey(entry);
    const held = bids.get(key);
    if (held !== undefined && held !== bidMicros(entry.cpcBid)) {
      return `"${googleKeywordAddText(entry.text)}" (${entry.matchType}) is entered twice with different bids. Keep one.`;
    }
    bids.set(key, bidMicros(entry.cpcBid));
  }
  const count = googleKeywordAddRequestEntries(staged).length;
  if (count > MAX_GOOGLE_KEYWORD_ADDITIONS) return `Add at most ${MAX_GOOGLE_KEYWORD_ADDITIONS} keywords at a time (${count} entered).`;
  return '';
}

/** What the BFF sends campaign-service for one entry. */
export function googleKeywordAdditionInput(entry: GoogleKeywordAddEntry): CampaignServiceKeywordAdditionInput {
  return { text: entry.text, match_type: entry.matchType, ...(entry.cpcBid !== null ? { cpc_bid: entry.cpcBid } : {}) };
}

/**
 * The BFF's reading of a Google add's body: `{ briefId, adGroupId?, entries }`, each entry exactly as
 * {@link googleKeywordAddRequestEntries} would send it, so what reaches campaign-service is what the panel showed.
 * Returns the field and message of the first problem otherwise.
 */
export function readGoogleKeywordAddBody(body: unknown): GoogleKeywordAddRequest | { field: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { field: 'body', message: 'request body must be a JSON object' };
  const { briefId, adGroupId, entries } = body as { briefId?: unknown; adGroupId?: unknown; entries?: unknown };
  if (typeof briefId !== 'string' || briefId.trim() === '') return { field: 'briefId', message: 'briefId is required' };
  if (adGroupId !== undefined && (typeof adGroupId !== 'string' || !/^[1-9][0-9]{0,18}$/.test(adGroupId))) {
    return { field: 'adGroupId', message: 'adGroupId must be a Google Ads ad group id' };
  }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_GOOGLE_KEYWORD_ADDITIONS) {
    return { field: 'entries', message: `entries must be an array of 1 to ${MAX_GOOGLE_KEYWORD_ADDITIONS} keywords` };
  }
  const shaped = entries.every(
    (entry): entry is GoogleKeywordAddEntry =>
      !!entry &&
      typeof entry === 'object' &&
      typeof (entry as GoogleKeywordAddEntry).text === 'string' &&
      isGoogleKeywordMatchType((entry as GoogleKeywordAddEntry).matchType) &&
      ((entry as GoogleKeywordAddEntry).cpcBid === null || typeof (entry as GoogleKeywordAddEntry).cpcBid === 'number')
  );
  if (!shaped) return { field: 'entries', message: 'every entry needs text, a matchType of Exact, Phrase or Broad, and a numeric or null cpcBid' };
  const typed = entries as GoogleKeywordAddEntry[];
  const normalized = googleKeywordAddRequestEntries(typed);
  const exact =
    googleKeywordAddBlockedReason(typed) === '' &&
    normalized.length === typed.length &&
    normalized.every((entry, i) => entry.text === typed[i].text && entry.matchType === typed[i].matchType && entry.cpcBid === typed[i].cpcBid);
  if (!exact) {
    return {
      field: 'entries',
      message: `each keyword must be trimmed, 1 to ${GOOGLE_KEYWORD_ADD_MAX_LENGTH} characters of letters, digits, spaces and & ' . -, distinct by match type ignoring case, with a bid of ${GOOGLE_KEYWORD_ADD_BID_BOUNDS.min} to ${GOOGLE_KEYWORD_ADD_BID_BOUNDS.max} or none`,
    };
  }
  return { briefId: briefId.trim(), ...(adGroupId !== undefined ? { adGroupId } : {}), entries: normalized };
}

/**
 * Whether campaign-service's answer can be read positionally against what was sent: the same campaign, the same count,
 * and each result naming its keyword and match type with a known outcome.
 */
export function googleKeywordAddAnswerReadable(
  campaignId: string,
  sent: readonly GoogleKeywordAddEntry[],
  answer: CampaignServiceKeywordTargetingAdditions | null | undefined
): boolean {
  if (!answer || answer.campaign_id !== campaignId || !Array.isArray(answer.results) || answer.results.length !== sent.length) return false;
  return answer.results.every(
    (result, i) =>
      !!result &&
      typeof result === 'object' &&
      result.keyword === sent[i].text &&
      result.match_type === sent[i].matchType &&
      typeof result.outcome === 'string' &&
      Object.hasOwn(GOOGLE_KEYWORD_ADD_OUTCOME_TEXT, result.outcome)
  );
}

/** The per-keyword outcomes of an add, in the order sent. A FAILED keyword the ad group holds paused says so. */
export function googleKeywordAddOutcomeRows(
  sent: readonly GoogleKeywordAddEntry[],
  answer: CampaignServiceKeywordTargetingAdditions
): GoogleKeywordAddOutcomeRow[] {
  return answer.results.map((result, i) => {
    const text = GOOGLE_KEYWORD_ADD_OUTCOME_TEXT[result.outcome];
    const paused = result.outcome === 'FAILED' && result.error_code === 'PAUSED';
    const bidIgnored = result.outcome === 'ALREADY_PRESENT' && sent[i].cpcBid !== null;
    let detail = '';
    if (paused) detail = GOOGLE_KEYWORD_ADD_PAUSED_DETAIL;
    else if (result.outcome !== 'ALREADY_PRESENT' || bidIgnored) detail = text.detail;
    return { keyword: result.keyword, matchType: sent[i].matchType, outcome: result.outcome, label: text.label, detail };
  });
}

/** One line for the toast and the panel: how many were added, already there, not added and not confirmed. */
export function summarizeGoogleKeywordAdd(rows: readonly GoogleKeywordAddOutcomeRow[]): string {
  const count = (outcome: GoogleKeywordAddOutcomeRow['outcome']): number => rows.filter((row) => row.outcome === outcome).length;
  const parts: [number, string][] = [
    [count('APPLIED'), 'added'],
    [count('ALREADY_PRESENT'), 'already in the ad group'],
    [count('FAILED'), 'not added'],
    [count('UNCONFIRMED'), 'not confirmed'],
  ];
  const said = parts.filter(([n]) => n > 0).map(([n, text]) => `${n} ${text}`);
  return said.length === 0 ? '' : `${said.join(', ')}.`;
}

/**
 * An add that failed with no per-keyword results, in fixed words. Definite only when the BFF answered with its own error
 * envelope, a status campaign-service documents as a refusal, and no unconfirmed code; anything else may have reached
 * Google and is unconfirmed.
 */
export function classifyGoogleKeywordAddFailure(status: number, code: string | null, enveloped: boolean): RedditKeywordAddBatchOutcome {
  if (!enveloped || code === GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE || !KEYWORD_LEVER_DEFINITE_FAILURE_STATUSES.has(status)) {
    return { state: 'unconfirmed', message: GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED };
  }
  const known = GOOGLE_KEYWORD_ADD_CONFLICTS.find((conflict) => conflict.code === code);
  if (status === 409) return { state: 'failed', message: known?.message ?? GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.conflict };
  if (status === 400) return { state: 'failed', message: GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.refused };
  if (status === 404) return { state: 'failed', message: GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.notFound };
  if (code === IMPERSONATION_READ_ONLY_ERROR_CODE) return { state: 'failed', message: GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.impersonating };
  return { state: 'failed', message: GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.forbidden };
}

/** The code the BFF gives an answered 409 from campaign-service, by its fixed sentence, or `null` for any other 409. */
export function googleKeywordAddConflictFor(upstreamMessage: unknown): { code: string; message: string } | null {
  if (typeof upstreamMessage !== 'string') return null;
  const known = GOOGLE_KEYWORD_ADD_CONFLICTS.find((conflict) => conflict.marker.test(upstreamMessage));
  return known ? { code: known.code, message: known.message } : null;
}

/**
 * What stays staged once an add settles: only an entry the answer confirms (`APPLIED` or `ALREADY_PRESENT`, by
 * {@link googleKeywordAddKey}) and still holding the bid it was sent with leaves the editor, so a bid changed while the
 * add ran stays to be sent. A failure of the whole add keeps every one.
 */
export function googleKeywordAddStagedAfter(staged: readonly GoogleKeywordAddEntry[], settled: GoogleKeywordAddState): GoogleKeywordAddEntry[] {
  if (settled.pending || settled.batchOutcome !== null) return [...staged];
  const sentBids = new Map(settled.sent.map((entry) => [googleKeywordAddKey(entry), bidMicros(entry.cpcBid)]));
  const confirmed = new Set(
    settled.outcomeRows
      .filter((row) => row.outcome === 'APPLIED' || row.outcome === 'ALREADY_PRESENT')
      .map((row) => googleKeywordAddKey({ text: row.keyword, matchType: row.matchType }))
  );
  return staged.filter((entry) => {
    const key = googleKeywordAddKey(entry);
    return !(confirmed.has(key) && sentBids.get(key) === bidMicros(entry.cpcBid));
  });
}

/**
 * Whether a row offers **Add keywords**: the flag on and a Google Ads campaign whose recorded variant is Search
 * (`default` or `search`) or unrecorded (an older row; campaign-service refuses a non-Search one with a 409).
 */
export function googleKeywordAddOfferedFor(enabled: boolean, platform: unknown, variant: unknown): boolean {
  return enabled && platform === 'google-ads' && (variant === undefined || variant === null || variant === 'default' || variant === 'search');
}

/** The ad groups the Optimize keyword read shows for one Google campaign (by its Google id), first-seen order, each once. */
export function googleKeywordAddAdGroups(keywords: readonly KeywordMetrics[], platformCampaignId: string | undefined): GoogleKeywordAddAdGroupOption[] {
  if (!platformCampaignId) return [];
  const seen = new Map<string, string>();
  for (const keyword of keywords) {
    if (keyword.campaignId === platformCampaignId && keyword.adGroupId && !seen.has(keyword.adGroupId)) {
      seen.set(keyword.adGroupId, keyword.adGroup || keyword.adGroupId);
    }
  }
  return [...seen].map(([id, name]) => ({ id, name }));
}
