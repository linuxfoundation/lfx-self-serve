// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { KEYWORD_LEVER_DEFINITE_FAILURE_STATUSES } from '../constants/campaign-optimize.constants';
import {
  MAX_REDDIT_KEYWORD_ADDITIONS,
  REDDIT_KEYWORD_ADD_CONFLICTS,
  REDDIT_KEYWORD_ADD_ERROR_MESSAGES,
  REDDIT_KEYWORD_ADD_MAX_LENGTH,
  REDDIT_KEYWORD_ADD_OUTCOME_TEXT,
  REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE,
} from '../constants/campaign-reddit-keyword-add.constants';
import type {
  CampaignServiceKeywordTargetingAdditions,
  KeywordTargetingReadState,
  RedditKeywordAddBatchOutcome,
  RedditKeywordAddOutcomeRow,
  RedditKeywordAddRequest,
  RedditKeywordAddState,
} from '../interfaces/campaign-optimize.interface';
import { redditKeywordAddRefusal, redditKeywordEntry } from './campaign-reddit-keywords.utils';

/**
 * Adding positive keywords to a live Reddit campaign on Optimize (#7495), through campaign-service's
 * `add-keyword-targeting` (cs#891). The keywords are staged in the create editor (`lfx-reddit-keywords`, whose entry
 * rules are `campaign-reddit-keywords.utils.ts`'s) and sent once. campaign-service appends them to the campaign's
 * keyword ad group and answers POSITIONALLY: `results[i]` answers `keywords[i]`.
 */

/**
 * The code points whose simple-fold orbit the upper/lower walk in {@link redditKeywordFoldKey} gets wrong, each with the
 * lowest member of its orbit as Go's `unicode.SimpleFold` gives it (Go 1.27, Unicode 17, the version campaign-service
 * builds with). Found by comparing the walk with Go over every code point:
 * - dotless `ı` (U+0131) uppercases to `I`, but simple folding keeps it alone;
 * - `ι`, `Ι` and `ι` (U+1FBE) fold with the combining ypogegrammeni U+0345, which no mapping reaches from them;
 * - `μ` and `Μ` fold with the micro sign `µ` (U+00B5);
 * - `ΐ`/`ΰ` (U+1FD3, U+1FE3) fold with U+0390/U+03B0, whose upper cases expand;
 * - Cyrillic `Ꙋ`/`ꙋ` fold with U+1C88, and `ﬆ` (U+FB06) with `ﬅ` (U+FB05).
 */
const REDDIT_KEYWORD_FOLD_EXCEPTIONS: ReadonlyMap<number, number> = new Map([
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

/**
 * The key campaign-service compares keywords by (`textfold.Key`): each code point replaced by the lowest member of its
 * Unicode simple case-folding orbit, so `σ`, `ς` and `Σ` are one keyword, as are `k`, `K` and the Kelvin sign. JS has
 * no simple folding, so the orbit is reached through single-code-point upper and lower mappings (a mapping that
 * expands, like `ß` to `SS`, is full folding and is skipped, as simple folding skips it). Those mappings miss a few
 * orbits; {@link REDDIT_KEYWORD_FOLD_EXCEPTIONS} answers for those code points.
 */
export function redditKeywordFoldKey(keyword: string): string {
  const single = (s: string): string | null => ([...s].length === 1 ? s : null);
  let out = '';
  for (const ch of keyword) {
    const exception = REDDIT_KEYWORD_FOLD_EXCEPTIONS.get(ch.codePointAt(0) ?? 0);
    if (exception !== undefined) {
      out += String.fromCodePoint(exception);
      continue;
    }
    const orbit = [ch];
    for (const next of [single(ch.toUpperCase()), single(ch.toLowerCase())]) {
      if (next === null) continue;
      orbit.push(next);
      for (const again of [single(next.toUpperCase()), single(next.toLowerCase())]) {
        if (again !== null) orbit.push(again);
      }
    }
    out += orbit.reduce((min, c) => ((c.codePointAt(0) ?? 0) < (min.codePointAt(0) ?? 0) ? c : min));
  }
  return out;
}

/** Whether `keywords` already holds `entry` by campaign-service's comparison ({@link redditKeywordFoldKey}). */
export function redditKeywordAddHeld(keywords: readonly string[], entry: string): boolean {
  const needle = redditKeywordFoldKey(redditKeywordEntry(entry));
  return keywords.some((held) => redditKeywordFoldKey(redditKeywordEntry(held)) === needle);
}

/**
 * The keywords an add sends, from what the operator staged: each read as `redditKeywordEntry`, a refused or
 * repeat by campaign-service's comparison ({@link redditKeywordFoldKey}) dropped (first spelling kept). Matches campaign-service's own normalization, so its answer
 * names exactly these, in this order.
 */
export function redditKeywordAddRequestKeywords(staged: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of staged) {
    const entry = redditKeywordEntry(raw);
    if (redditKeywordAddRefusal(entry) === null && !redditKeywordAddHeld(out, entry)) out.push(entry);
  }
  return out;
}

/**
 * Why **Add keywords** cannot send what is staged, or `''`: nothing staged, a keyword longer than
 * {@link REDDIT_KEYWORD_ADD_MAX_LENGTH} characters (the add's limit, tighter than the create's), more than
 * {@link MAX_REDDIT_KEYWORD_ADDITIONS}, or every one already in `targeted` (the live read).
 */
export function redditKeywordAddBlockedReason(staged: readonly string[], targeted: readonly string[]): string {
  const keywords = redditKeywordAddRequestKeywords(staged);
  if (keywords.length === 0) return 'Enter at least one keyword to add.';
  const long = keywords.find((keyword) => [...keyword].length > REDDIT_KEYWORD_ADD_MAX_LENGTH);
  if (long !== undefined) return `"${long}" is longer than ${REDDIT_KEYWORD_ADD_MAX_LENGTH} characters, the most a keyword added here can be.`;
  if (keywords.length > MAX_REDDIT_KEYWORD_ADDITIONS) return `Add at most ${MAX_REDDIT_KEYWORD_ADDITIONS} keywords at a time (${keywords.length} entered).`;
  if (keywords.every((keyword) => redditKeywordAddHeld(targeted, keyword))) return 'Every keyword entered is already targeted.';
  return '';
}

/**
 * The BFF's reading of an add's body: `{ briefId, keywords }` with each keyword exactly as
 * `redditKeywordAddRequestKeywords` would send it, so what reaches campaign-service is what the panel showed. Returns
 * the field and message of the first problem otherwise.
 */
export function readRedditKeywordAddBody(body: unknown): RedditKeywordAddRequest | { field: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { field: 'body', message: 'request body must be a JSON object' };
  const { briefId, keywords } = body as { briefId?: unknown; keywords?: unknown };
  if (typeof briefId !== 'string' || briefId.trim() === '') return { field: 'briefId', message: 'briefId is required' };
  if (!Array.isArray(keywords) || keywords.length === 0 || keywords.length > MAX_REDDIT_KEYWORD_ADDITIONS) {
    return { field: 'keywords', message: `keywords must be an array of 1 to ${MAX_REDDIT_KEYWORD_ADDITIONS} entries` };
  }
  if (!keywords.every((keyword): keyword is string => typeof keyword === 'string')) return { field: 'keywords', message: 'every keyword must be a string' };
  const normalized = redditKeywordAddRequestKeywords(keywords);
  const invalid =
    normalized.length !== keywords.length || normalized.some((keyword, i) => keyword !== keywords[i] || [...keyword].length > REDDIT_KEYWORD_ADD_MAX_LENGTH);
  if (invalid) {
    return {
      field: 'keywords',
      message: `each keyword must be trimmed, 1 to ${REDDIT_KEYWORD_ADD_MAX_LENGTH} characters, free of markup and control characters, and distinct ignoring case`,
    };
  }
  return { briefId: briefId.trim(), keywords: normalized };
}

/** Whether campaign-service's answer can be read positionally against what was sent: the same campaign, and each result naming its keyword. */
export function redditKeywordAddAnswerReadable(
  campaignId: string,
  sent: readonly string[],
  answer: CampaignServiceKeywordTargetingAdditions | null | undefined
): boolean {
  if (!answer || answer.campaign_id !== campaignId || !Array.isArray(answer.results) || answer.results.length !== sent.length) return false;
  return answer.results.every(
    (result, i) =>
      !!result &&
      typeof result === 'object' &&
      result.keyword === sent[i] &&
      typeof result.outcome === 'string' &&
      Object.hasOwn(REDDIT_KEYWORD_ADD_OUTCOME_TEXT, result.outcome)
  );
}

/** The per-keyword outcomes of an add, in the order sent. */
export function redditKeywordAddOutcomeRows(answer: CampaignServiceKeywordTargetingAdditions): RedditKeywordAddOutcomeRow[] {
  return answer.results.map((result) => ({ keyword: result.keyword, outcome: result.outcome, ...REDDIT_KEYWORD_ADD_OUTCOME_TEXT[result.outcome] }));
}

/** One line for the toast and the panel: how many were added, already there, not added and not confirmed. */
export function summarizeRedditKeywordAdd(rows: readonly RedditKeywordAddOutcomeRow[]): string {
  const count = (outcome: RedditKeywordAddOutcomeRow['outcome']): number => rows.filter((row) => row.outcome === outcome).length;
  const parts = [
    [count('APPLIED'), 'added'],
    [count('ALREADY_PRESENT'), 'already targeted'],
    [count('FAILED'), 'not added'],
    [count('UNCONFIRMED'), 'not confirmed'],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, text]) => `${n} ${text}`);
  return parts.length === 0 ? '' : `${parts.join(', ')}.`;
}

/**
 * An add that failed with no per-keyword results, in fixed words. Definite only when the BFF answered with its own
 * error envelope (`enveloped`), a status campaign-service documents as a refusal, and no unconfirmed code; everything
 * else (a 5xx, a timeout, a lost connection) may have reached Reddit and is unconfirmed.
 */
export function classifyRedditKeywordAddFailure(status: number, code: string | null, enveloped: boolean): RedditKeywordAddBatchOutcome {
  if (!enveloped || code === REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE || !KEYWORD_LEVER_DEFINITE_FAILURE_STATUSES.has(status)) {
    return { state: 'unconfirmed', message: REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED };
  }
  const known = REDDIT_KEYWORD_ADD_CONFLICTS.find((conflict) => conflict.code === code);
  if (status === 409) return { state: 'failed', message: known?.message ?? REDDIT_KEYWORD_ADD_ERROR_MESSAGES.conflict };
  if (status === 400) return { state: 'failed', message: REDDIT_KEYWORD_ADD_ERROR_MESSAGES.refused };
  if (status === 404) return { state: 'failed', message: REDDIT_KEYWORD_ADD_ERROR_MESSAGES.notFound };
  return { state: 'failed', message: REDDIT_KEYWORD_ADD_ERROR_MESSAGES.forbidden };
}

/** The code the BFF gives an answered 409 from campaign-service, by its fixed sentence, or `null` for any other 409. */
export function redditKeywordAddConflictFor(upstreamMessage: unknown): { code: string; message: string } | null {
  if (typeof upstreamMessage !== 'string') return null;
  const known = REDDIT_KEYWORD_ADD_CONFLICTS.find((conflict) => conflict.marker.test(upstreamMessage));
  return known ? { code: known.code, message: known.message } : null;
}

/**
 * Whether **Add keywords** shows in the keyword-targeting panel. Only a loaded read decides it: the flag on, a Reddit
 * campaign, and at least one keyword already targeted (a campaign with none has no keyword ad group, which
 * campaign-service refuses to add to). While a re-read is loading or has failed, the last answer stands, so a re-read
 * after an add, a removal or a negative-keyword write does not unmount the control and lose what was staged or the
 * add's outcome.
 */
export function redditKeywordAddShown(previous: boolean, enabled: boolean, read: KeywordTargetingReadState, keywordCount: number): boolean {
  if (!enabled) {
    return false;
  }
  if (read.status !== 'loaded') {
    return previous;
  }
  return read.targeting?.platform === 'reddit-ads' && keywordCount > 0;
}

/**
 * What stays staged once an add settles. Only a keyword the answer confirms (`APPLIED` or `ALREADY_PRESENT`) leaves the
 * editor, matched as campaign-service matches ({@link redditKeywordAddHeld}); a `FAILED` or `UNCONFIRMED` one stays
 * for checking and retrying, and a failure of the whole add (a refusal or an unconfirmed answer) keeps every one. A
 * keyword staged while the add was running stays either way.
 */
export function redditKeywordAddStagedAfter(staged: readonly string[], settled: RedditKeywordAddState): string[] {
  if (settled.pending || settled.batchOutcome !== null) {
    return [...staged];
  }
  const confirmed = settled.outcomeRows.filter((row) => row.outcome === 'APPLIED' || row.outcome === 'ALREADY_PRESENT').map((row) => row.keyword);
  return staged.filter((keyword) => !redditKeywordAddHeld(confirmed, keyword));
}
