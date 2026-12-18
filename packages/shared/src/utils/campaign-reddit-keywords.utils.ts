// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_KEYWORD_MAX_LENGTH } from '../constants/campaign.constants';

/**
 * Editable Reddit keywords on the Implement tab (#7419). Unlike subreddits and interests, campaign-service does not
 * resolve keywords against Reddit, so they are editable whatever `redditTargetingResolutionEnabled` says. Since cs#807
 * they make their own `… | Keywords` ad group. These rules catch what Reddit would never take as a keyword.
 */

/** The keywords a create shows and sends: the operator's edits once made, else the brief's seed (`redditEffectiveKeywords`). */
export function redditKeywordsInEffect(seed: readonly string[], edited: readonly string[] | null): string[] {
  return [...(edited ?? seed)];
}

/** A typed keyword as the list holds it: trimmed, inner runs of whitespace kept as one space. */
export function redditKeywordEntry(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Whether `keywords` already holds `entry`, ignoring case, so a keyword typed again in another case is not added twice. */
export function redditKeywordHeld(keywords: readonly string[], entry: string): boolean {
  const needle = entry.toLowerCase();
  return keywords.some((held) => redditKeywordEntry(held).toLowerCase() === needle);
}

/**
 * A stored draft's edited keywords: each string read as {@link redditKeywordEntry} and kept only if
 * {@link redditKeywordAddRefusal} takes it, so a restored list holds nothing the editor would refuse; else `undefined`
 * (not an array: the brief's seed stands).
 */
export function redditKeywordsFromDraft(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map(redditKeywordEntry)
    .filter((entry) => redditKeywordAddRefusal(entry) === null);
}

/**
 * Why a keyword ({@link redditKeywordEntry}) is not added, or `null`: blank, longer than
 * {@link REDDIT_KEYWORD_MAX_LENGTH} characters (counted as characters, not UTF-16 units), with markup (`<` or `>`), or
 * with a control, invisible format (a zero-width space, a bidi override) or line or paragraph separator character: what
 * campaign-service's keyword read (`keywordTextErr`) refuses, failing the whole read. A keyword already held is not an error: adding it again changes nothing.
 */
export function redditKeywordAddRefusal(entry: string): string | null {
  if (entry === '') return 'Enter a keyword.';
  if ([...entry].length > REDDIT_KEYWORD_MAX_LENGTH) return `A keyword is at most ${REDDIT_KEYWORD_MAX_LENGTH} characters.`;
  if (/[<>]/.test(entry)) return 'A keyword cannot contain < or >.';
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(entry)) return 'A keyword cannot contain invisible or control characters.';
  return null;
}
