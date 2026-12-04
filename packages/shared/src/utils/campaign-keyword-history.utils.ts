// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  KEYWORD_HISTORY_EDITION_YEAR_PATTERN,
  KEYWORD_HISTORY_EVENT_NAME_MAX_LENGTH,
  KEYWORD_HISTORY_GENERIC_WORDS,
  KEYWORD_HISTORY_LOOKBACK_YEARS,
  KEYWORD_HISTORY_LOW_PERFORMER_MAX_CTR,
  KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS,
  KEYWORD_HISTORY_MAX_LOW_PERFORMERS,
  KEYWORD_HISTORY_MAX_PROVEN,
  KEYWORD_HISTORY_MIN_CLICKS,
  KEYWORD_HISTORY_MIN_IMPRESSIONS,
  KEYWORD_HISTORY_PROMPT_TERM_MAX_LENGTH,
  KEYWORD_HISTORY_REGION_WORDS,
  KEYWORD_HISTORY_SERIES_MAX_LENGTH,
  KEYWORD_HISTORY_SERIES_MIN_LENGTH,
  KEYWORD_HISTORY_SERIES_NOUNS,
} from '../constants/campaign-keyword-history.constants';
import type { KeywordHistoryEntry, KeywordHistoryRow } from '../interfaces/campaign-keyword-history.interface';

/** Escapes a literal for use inside a regular expression. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A generic word that is not an event noun, so it can be trimmed from the end of a series name. */
function isTrimmableTrailingWord(word: string): boolean {
  const lower = word.toLowerCase();
  return KEYWORD_HISTORY_GENERIC_WORDS.has(lower) && !KEYWORD_HISTORY_SERIES_NOUNS.has(lower);
}

/**
 * The text with every parenthetical ("(co-located)") replaced by a space, in one linear pass: a regular expression
 * such as `/\([^)]*\)/g` rescans from each `(` and turns quadratic on a long run of unclosed `(` (CodeQL
 * js/polynomial-redos). An unclosed `(` drops the rest of the text, as the series is always the part before it.
 */
function withoutParentheticals(text: string): string {
  let out = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') {
      if (depth === 0) out += ' ';
      depth += 1;
    } else if (ch === ')' && depth > 0) {
      depth -= 1;
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out;
}

/** Separators a series name never starts or ends with. */
const KEYWORD_HISTORY_EDGE_SEPARATORS = new Set([' ', '+', '&', '|', ':', ',', '.', '-', '–', '—']);

/** The text without leading or trailing separators, by index rather than an end-anchored regex (which rescans). */
function withoutEdgeSeparators(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && KEYWORD_HISTORY_EDGE_SEPARATORS.has(text[start])) start += 1;
  while (end > start && KEYWORD_HISTORY_EDGE_SEPARATORS.has(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

/** A warehouse measure as a finite number; a null, string or garbage value counts as 0 rather than throwing. */
function measure(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The event SERIES an event belongs to (#6559), used to find its earlier campaigns by name: "KubeCon + CloudNativeCon
 * Europe 2027" is "KubeCon", "Open Source Summit North America 2027" is "Open Source Summit". Campaign names carry
 * the edition in different shapes over the years ("KubeCon NA 2024", "Events | KubeCon + CloudNativeCon Europe 2027
 * | EMEA | …"), so only the part every edition shares is kept: the name before a `+`, `&`, `|`, `-` or `:`
 * separator or a "co-located with", with any parenthetical, year, ordinal, region word and the event's own city
 * removed. Generic words are trimmed from the start ("The 10th Annual Open Source Summit" is "Open Source Summit")
 * and from the end, except the event nouns a series ends in ({@link KEYWORD_HISTORY_SERIES_NOUNS}: "Summit", "Days").
 *
 * `null` when what is left is shorter than {@link KEYWORD_HISTORY_SERIES_MIN_LENGTH} or is only generic words
 * ("Summit", "Events"), because such a name matches unrelated campaigns and its history would mislead the model.
 */
export function keywordHistorySeriesName(eventName: unknown, city?: unknown): string | null {
  if (typeof eventName !== 'string') return null;
  // Whitespace collapsed first, in one linear pass, so the separator split matches single spaces: `\s+` on both
  // sides of an alternation backtracks quadratically on a long run of tabs (CodeQL js/polynomial-redos).
  let name = withoutParentheticals(eventName.slice(0, KEYWORD_HISTORY_EVENT_NAME_MAX_LENGTH)).replace(/\s+/g, ' ');
  name = name.split(/ (?:\+|&|\||-|–|—|co-located with|at) |: /i)[0] ?? '';
  name = name.replace(/\b(?:19|20)\d{2}\b/g, ' ').replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ');
  for (const region of KEYWORD_HISTORY_REGION_WORDS) {
    name = name.replace(new RegExp(`\\b${escapeRegExp(region)}\\b`, 'gi'), ' ');
  }
  const cityName = typeof city === 'string' ? city.trim() : '';
  if (cityName !== '') {
    name = name.replace(new RegExp(`\\b${escapeRegExp(cityName)}\\b`, 'gi'), ' ');
  }
  name = withoutEdgeSeparators(name.replace(/\s+/g, ' '));

  const words = name.split(' ');
  if (words.every((word) => KEYWORD_HISTORY_GENERIC_WORDS.has(word.toLowerCase()))) return null;
  while (KEYWORD_HISTORY_GENERIC_WORDS.has((words[0] ?? '').toLowerCase())) words.shift();
  while (isTrimmableTrailingWord(words[words.length - 1] ?? '')) words.pop();
  name = words.join(' ');

  if (name.length > KEYWORD_HISTORY_SERIES_MAX_LENGTH) {
    const cut = name.slice(0, KEYWORD_HISTORY_SERIES_MAX_LENGTH + 1);
    name = cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : KEYWORD_HISTORY_SERIES_MAX_LENGTH).trim();
  }
  return name.length < KEYWORD_HISTORY_SERIES_MIN_LENGTH ? null : name;
}

/**
 * The first day the keyword history covers, as `YYYY-MM-DD` in UTC: {@link KEYWORD_HISTORY_LOOKBACK_YEARS} years
 * before `now`, which spans about three annual editions of a series.
 */
export function keywordHistoryStartDate(now: Date): string {
  const start = new Date(now.getTime());
  start.setUTCFullYear(start.getUTCFullYear() - KEYWORD_HISTORY_LOOKBACK_YEARS);
  return start.toISOString().slice(0, 10);
}

/**
 * The `CAMPAIGN_NAME ILIKE ? ESCAPE '!'` bind that finds a series' campaigns: the series anywhere in the name, with
 * `!`, `%` and `_` escaped so a name such as "AI_dev" matches itself rather than treating `_` as a wildcard.
 */
export function keywordHistoryCampaignNamePattern(series: string): string {
  return `%${series.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
}

/** {@link KEYWORD_HISTORY_EDITION_YEAR_PATTERN}, the pattern the warehouse read groups on too. */
const KEYWORD_EDITION_YEAR = new RegExp(KEYWORD_HISTORY_EDITION_YEAR_PATTERN, 'g');

/**
 * Totals per keyword, merged across case and spacing ("KubeCon 2025" and "kubecon  2025" are one keyword to a
 * searcher) and across edition years ("kubecon 2025" and "kubecon 2026"): the prompt rewrites any year to the
 * brief's, so two editions of one keyword become the same keyword, and judging them apart could list it as both
 * proven and a low performer. The merged keyword is shown as its most-shown variant. Click-through rate is computed
 * here, after merging, so it is the rate of the merged keyword rather than an average of rates.
 */
function aggregateKeywordHistory(rows: readonly KeywordHistoryRow[]): KeywordHistoryEntry[] {
  const totals = new Map<string, { term: string; termImpressions: number; clicks: number; impressions: number; spend: number }>();
  const variantImpressions = new Map<string, number>();
  for (const row of rows) {
    const term = typeof row.KEYWORD_TEXT === 'string' ? row.KEYWORD_TEXT.trim().replace(/\s+/g, ' ').toLowerCase() : '';
    if (term === '') continue;
    const key = term.replace(KEYWORD_EDITION_YEAR, '{year}');
    const total = totals.get(key) ?? { term, termImpressions: -1, clicks: 0, impressions: 0, spend: 0 };
    total.clicks += measure(row.CLICKS);
    total.impressions += measure(row.IMPRESSIONS);
    total.spend += measure(row.SPEND);
    const shown = (variantImpressions.get(term) ?? 0) + measure(row.IMPRESSIONS);
    variantImpressions.set(term, shown);
    if (shown > total.termImpressions || (shown === total.termImpressions && term < total.term)) {
      total.term = term;
      total.termImpressions = shown;
    }
    totals.set(key, total);
  }
  return [...totals.values()].map(({ term, clicks, impressions, spend }) => ({
    term,
    clicks,
    impressions,
    spend,
    // Derived here because dbt models no series-grain scope (shared-and-sql-checklist §10 carve-out).
    ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
  }));
}

/** Shown often enough to judge, with a click-through rate below the low-performer ceiling (computed unrounded). */
function isLowPerformer(entry: KeywordHistoryEntry): boolean {
  return entry.impressions >= KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS && (entry.clicks / entry.impressions) * 100 < KEYWORD_HISTORY_LOW_PERFORMER_MAX_CTR;
}

/**
 * The keywords that performed in earlier campaigns of the series (#6559): at least
 * {@link KEYWORD_HISTORY_MIN_IMPRESSIONS} impressions, so a keyword that barely ran is not called proven, and at
 * least {@link KEYWORD_HISTORY_MIN_CLICKS} clicks. A keyword that is also a low performer (see
 * {@link keywordHistoryLowPerformers}) is left out, so the prompt never asks the model to keep and avoid the same
 * term. Most clicks first, then highest click-through rate, then
 * alphabetical so the prompt is stable; at most `limit`.
 */
export function rankKeywordHistory(rows: readonly KeywordHistoryRow[], limit: number = KEYWORD_HISTORY_MAX_PROVEN): KeywordHistoryEntry[] {
  return aggregateKeywordHistory(rows)
    .filter((entry) => entry.impressions >= KEYWORD_HISTORY_MIN_IMPRESSIONS && entry.clicks >= KEYWORD_HISTORY_MIN_CLICKS && !isLowPerformer(entry))
    .sort((a, b) => b.clicks - a.clicks || b.ctr - a.ctr || a.term.localeCompare(b.term))
    .slice(0, Math.max(0, limit));
}

/**
 * The keywords earlier campaigns of the series paid to show and nobody clicked (#6559): at least
 * {@link KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS} impressions with a click-through rate below
 * {@link KEYWORD_HISTORY_LOW_PERFORMER_MAX_CTR}%. Most impressions first; at most `limit`.
 */
export function keywordHistoryLowPerformers(rows: readonly KeywordHistoryRow[], limit: number = KEYWORD_HISTORY_MAX_LOW_PERFORMERS): KeywordHistoryEntry[] {
  return aggregateKeywordHistory(rows)
    .filter(isLowPerformer)
    .sort((a, b) => b.impressions - a.impressions || a.term.localeCompare(b.term))
    .slice(0, Math.max(0, limit));
}

/** A keyword as quoted in the prompt: no quotes or line breaks that could end the line it sits on. */
function promptTerm(term: string): string {
  return term
    .replace(/["\r\n\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, KEYWORD_HISTORY_PROMPT_TERM_MAX_LENGTH);
}

/**
 * The keyword prompt's history section (#6559), or `''` when there is no history to give. Reviewers pick keywords
 * the same way by hand: keep what worked for earlier editions of the event, drop what did not. Proven keywords are
 * kept only when they fit this event, with their year rewritten (the prompt allows no other year) and their notes
 * saying where they came from, so the operator can tell a proven term from a new one. Clicks and click-through rate
 * are shown; spend is not, because it is summed across account currencies.
 */
export function keywordHistoryPromptBlock(series: string, proven: readonly KeywordHistoryEntry[], lowPerformers: readonly KeywordHistoryEntry[]): string {
  if (proven.length === 0 && lowPerformers.length === 0) return '';
  const seriesName = promptTerm(series);
  const lines = [`KEYWORD HISTORY (Google Ads keywords from earlier ${seriesName} campaigns, last ${KEYWORD_HISTORY_LOOKBACK_YEARS} years):`];
  if (proven.length > 0) {
    lines.push('Proven (clicks, CTR):', ...proven.map((entry) => `- "${promptTerm(entry.term)}": ${entry.clicks} clicks, ${entry.ctr}% CTR`));
  }
  if (lowPerformers.length > 0) {
    lines.push('Low performers (many impressions, almost no clicks):', ...lowPerformers.map((entry) => `- "${promptTerm(entry.term)}"`));
  }
  lines.push('How to use this history:');
  if (proven.length > 0) {
    lines.push(
      `- Keep the proven keywords that fit THIS event, rewriting any year in them to this event's year, and set their "notes" to "Performed in earlier ${seriesName} campaigns".`
    );
  }
  if (lowPerformers.length > 0) {
    lines.push('- Do not use the low performers or close variants of them.');
  }
  lines.push('- Every rule above still applies to these keywords.');
  return lines.join('\n');
}
