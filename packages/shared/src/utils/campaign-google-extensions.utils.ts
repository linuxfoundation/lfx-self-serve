// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_VALUES,
  GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS,
  GOOGLE_ADS_MIN_SNIPPET_VALUES,
  GOOGLE_BRIEF_CALLOUT_COUNT,
  GOOGLE_BRIEF_FILL_SITELINK_PAGES,
  GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH,
  GOOGLE_BRIEF_SNIPPET_COUNT,
  GOOGLE_BRIEF_SNIPPET_HEADERS,
  MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES,
  googleAdsToLower,
  googleAdsTrimSpace,
} from '../constants/campaign.constants';
import type { CampaignSitelink, CampaignStructuredSnippet } from '../interfaces/campaign.interface';

/**
 * Whether a sitelink destination is a page a brief never drafts (#6736, Google Ads reviewer B7): a sponsorship,
 * call-for-papers, talk-submission or volunteer page ({@link GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH}), judged on the URL's
 * path and its fragment, since a single-page event site links `#sponsor` or `#cfp` as the destination. A part with a
 * malformed percent-escape is still judged (each escape read as a word break) rather than skipped, so `sponsor%ZZ` is still caught. `false` for
 * anything that does not parse, which the callers' own URL checks refuse anyway.
 */
export function isOffGoalSitelinkUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return [parsed.pathname, parsed.hash].some((part) => GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH.test(decodedOrRaw(part)));
}

/**
 * The sitelinks a brief can fill from the event page's own links when the extracted page keys give fewer than six
 * (#6835, Google Ads reviewer B7): one per {@link GOOGLE_BRIEF_FILL_SITELINK_PAGES} entry the page links, in that
 * table's order, labelled from it.
 *
 * Only links on the event's own site and below the event page's own path count, so a page on a host that lists many
 * events cannot fill from another event's pages. A link with a query or a fragment is a view of a page rather than the
 * page (`program/schedule/?id=…` is one session), so it is not used. Each candidate is a link the page really carries;
 * the caller still applies its own servable-URL, off-goal, duplicate and registration checks before using one.
 */
export function googleBriefFillSitelinkCandidates(pageHrefs: Iterable<string>, eventPageUrl: string): CampaignSitelink[] {
  let base: URL;
  try {
    base = new URL(eventPageUrl);
  } catch {
    return [];
  }
  const scope = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const pages: { path: string; href: string }[] = [];
  for (const href of pageHrefs) {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (url.origin !== base.origin || url.search !== '' || url.hash !== '' || !url.pathname.startsWith(scope)) continue;
    const path = url.pathname.slice(scope.length).replace(/\/+$/, '');
    if (path !== '') pages.push({ path, href });
  }
  const candidates: CampaignSitelink[] = [];
  for (const page of GOOGLE_BRIEF_FILL_SITELINK_PAGES) {
    const found = pages.find((entry) => page.path.test(entry.path));
    if (found) candidates.push({ text: page.text, finalUrl: found.href });
  }
  return candidates;
}

/** The part decoded, or, when it holds a malformed escape, with every escape read as a word break. */
function decodedOrRaw(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part.replace(/%[0-9a-f]{0,2}/gi, '/');
  }
}

/**
 * Shape a model's callout response into the bounded, de-duplicated list the editor opens on (moved here from the
 * BFF in #6736 so the counts are tested on their own).
 *
 * Accepts the wrapped object form (`{ "callouts": [...] }`) alongside the bare array the prompt asks for: the same
 * model answers both, and it wraps intermittently.
 *
 * De-duplication is case-insensitive because the editor's own add-guard is (`googleAdsToLower(c) === key`): a list
 * seeded with both "Free To Attend" and "free to attend" would show two rows the operator then cannot re-add after
 * deleting either.
 *
 * An over-long answer is DROPPED, not shortened. Every other guard in this feature refuses over-long text instead of
 * rewriting it (`addGoogleCallout` returns false, upstream's `validateCallouts` refuses the whole create), so cutting
 * here would make the generator the one place that invents wording nobody wrote. The prompt asks for more candidates
 * than `max` (C3), so the drops still leave a full list. Stops at `max`, {@link GOOGLE_BRIEF_CALLOUT_COUNT} by default.
 */
export function shapeGoogleCallouts(parsed: unknown, max: number = GOOGLE_BRIEF_CALLOUT_COUNT): string[] {
  const raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>)['callouts'] : parsed;
  if (!Array.isArray(raw)) return [];
  const callouts: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (callouts.length >= max) break;
    if (typeof entry !== 'string') continue;
    const text = googleAdsTrimSpace(entry);
    if (!text || [...text].length > GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES) continue;
    const key = googleAdsToLower(text);
    if (seen.has(key)) continue;
    seen.add(key);
    callouts.push(text);
  }
  return callouts;
}

/**
 * The structured snippet a header and its values make, or `null` when the editor would refuse it (moved here from
 * the Implementation tab's `addGoogleStructuredSnippet` in #6737, so the generator and the brief restore apply the
 * same rule).
 *
 * One refusal per branch of upstream's `validateStructuredSnippets`, in its order: the cap on the list already held
 * (`existing`), a blank header, the header's rune bound, a case-folded duplicate of a header already held, then the
 * values in ITS loop's order (blanks skipped, each remaining value's rune bound, case-folded repeats collapsed), and
 * finally the minimum and maximum counted on what survived that loop. A snippet that passes every one is one upstream
 * accepts.
 *
 * The values come back AS TYPED, minus blank lines: the repeats upstream collapses are left in place, because the
 * count above has already established that enough distinct ones remain, and dropping them would make the dispatched
 * list disagree with the one judged here.
 */
export function googleStructuredSnippetFromInput(
  header: string,
  values: readonly string[],
  existing: readonly CampaignStructuredSnippet[]
): CampaignStructuredSnippet | null {
  if (existing.length >= GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS) return null;

  const trimmedHeader = googleAdsTrimSpace(header);
  if (!trimmedHeader) return null;
  if ([...trimmedHeader].length > GOOGLE_ADS_MAX_SNIPPET_HEADER_RUNES) return null;
  const headerKey = googleAdsToLower(trimmedHeader);
  if (existing.some((snippet) => googleAdsToLower(snippet.header) === headerKey)) return null;

  const trimmedValues = values.map((value) => googleAdsTrimSpace(value)).filter((value) => value !== '');
  // The rune bound BEFORE the repeat is collapsed, exactly as upstream's loop checks it, so an over-long value that
  // merely repeats an earlier one is still refused.
  if (trimmedValues.some((value) => [...value].length > GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES)) return null;

  const distinct = new Set(trimmedValues.map((value) => googleAdsToLower(value))).size;
  if (distinct < GOOGLE_ADS_MIN_SNIPPET_VALUES || distinct > GOOGLE_ADS_MAX_SNIPPET_VALUES) return null;

  return { header: trimmedHeader, values: trimmedValues };
}

/**
 * Shape a model's structured-snippet response into the list the brief seeds the editor with (#6737, Google Ads
 * reviewer B9).
 *
 * Accepts the wrapped object form (`{ "structured_snippets": [...] }`) alongside the bare array the prompt asks for,
 * as {@link shapeGoogleCallouts} does. Each entry is `{ header, values }`:
 *
 * - the header must be one of {@link GOOGLE_BRIEF_SNIPPET_HEADERS}, matched case-insensitively and stored in Google's
 *   spelling, so a header Google does not serve ("Speakers") drops the whole entry;
 * - each value is trimmed, an over-long one is DROPPED rather than shortened (the rule {@link shapeGoogleCallouts}
 *   follows, for the same reason), case-folded repeats are removed, and at most {@link GOOGLE_ADS_MAX_SNIPPET_VALUES}
 *   are kept;
 * - what is left must still pass {@link googleStructuredSnippetFromInput}, so the editor never opens on a snippet it
 *   would refuse, and an entry left with fewer than three values is dropped.
 *
 * Stops at `max`, {@link GOOGLE_BRIEF_SNIPPET_COUNT} by default.
 */
export function shapeGoogleStructuredSnippets(parsed: unknown, max: number = GOOGLE_BRIEF_SNIPPET_COUNT): CampaignStructuredSnippet[] {
  const raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>)['structured_snippets'] : parsed;
  if (!Array.isArray(raw)) return [];
  const snippets: CampaignStructuredSnippet[] = [];
  for (const entry of raw) {
    if (snippets.length >= max) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const headerKey = typeof record['header'] === 'string' ? googleAdsToLower(googleAdsTrimSpace(record['header'])) : '';
    const header = GOOGLE_BRIEF_SNIPPET_HEADERS.find((candidate) => googleAdsToLower(candidate) === headerKey);
    if (!header || !Array.isArray(record['values'])) continue;

    const values: string[] = [];
    const seen = new Set<string>();
    for (const value of record['values']) {
      if (values.length >= GOOGLE_ADS_MAX_SNIPPET_VALUES) break;
      if (typeof value !== 'string') continue;
      const text = googleAdsTrimSpace(value);
      if (!text || [...text].length > GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES) continue;
      const key = googleAdsToLower(text);
      if (seen.has(key)) continue;
      seen.add(key);
      values.push(text);
    }

    const snippet = googleStructuredSnippetFromInput(header, values, snippets);
    if (snippet) snippets.push(snippet);
  }
  return snippets;
}

/**
 * A stored structured-snippet list (#6737), or `undefined` when the field is absent or not an array, on the terms the
 * brief restore reads callouts and sitelinks: `undefined` leaves the editor alone, while a stored `[]` (a list the
 * operator emptied, carried forward) clears it.
 *
 * Each entry is kept only when {@link googleStructuredSnippetFromInput} accepts it against the entries kept before it,
 * so a row written by an older or foreign client cannot open the editor on a snippet the operator could not have
 * added. An unusable entry is dropped, not the list, and so is one holding more values than the create would accept
 * ({@link MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES}, repeats included, since the add-guard keeps repeats as typed). The header is NOT held to {@link GOOGLE_BRIEF_SNIPPET_HEADERS}:
 * a stored list may hold the operator's own edits, which the editor takes under any header.
 */
export function restoreGoogleStructuredSnippets(value: unknown): CampaignStructuredSnippet[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const snippets: CampaignStructuredSnippet[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    if (typeof record['header'] !== 'string' || !Array.isArray(record['values'])) continue;
    if (record['values'].length > MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES) continue;
    const values = record['values'].filter((item): item is string => typeof item === 'string');
    const snippet = googleStructuredSnippetFromInput(record['header'], values, snippets);
    if (snippet) snippets.push(snippet);
  }
  return snippets;
}

/**
 * Are these the same structured-snippet list (#6737)? Asked by the Implementation tab's extension carry
 * (`briefWithCarriedExtensions`): whether an incoming brief still holds the list the operator's edits were typed over.
 *
 * Absent and empty are DIFFERENT, and order counts, for the reasons the carry's callout comparison gives: a brief that
 * lost its list has not kept it, and the operator edits positionally. Headers and values compare exactly.
 */
export function sameGoogleStructuredSnippets(
  a: readonly CampaignStructuredSnippet[] | undefined,
  b: readonly CampaignStructuredSnippet[] | undefined
): boolean {
  if (a === undefined || b === undefined) return a === b;
  return (
    a.length === b.length &&
    a.every((snippet, index) => {
      const other = b[index];
      return snippet.header === other.header && snippet.values.length === other.values.length && snippet.values.every((value, i) => value === other.values[i]);
    })
  );
}

/**
 * Whether the extension carry (`briefWithCarriedExtensions`) puts the operator's edited list on an incoming brief, for
 * one extension list (#6737): the draft holds a list, the incoming brief still holds the list those edits were typed
 * over (`same` against the generator baseline, absent matching absent), and the draft is not an empty list for a brief
 * that never had one, which would write a clearance of a list that was never there.
 */
export function carriesBriefExtensionEdits<T>(
  briefList: readonly T[] | undefined,
  generatedList: readonly T[] | undefined,
  draftList: readonly T[] | undefined,
  same: (a: T[] | undefined, b: T[] | undefined) => boolean
): boolean {
  if (draftList === undefined) return false;
  if (!same(briefList as T[] | undefined, generatedList as T[] | undefined)) return false;
  return !(briefList === undefined && draftList.length === 0);
}
