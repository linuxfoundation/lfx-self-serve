// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAX_NEGATIVE_KEYWORD_TEXT_LENGTH } from '../constants/campaign.constants';
import { redditKeywordFoldKey } from './campaign-reddit-keyword-add.utils';
import { redditKeywordEntry } from './campaign-reddit-keywords.utils';

// The text rules of a Reddit negative keyword (cs#901), apart from the create rules in campaign-reddit-negative-keywords.utils:
// the stored-draft restore reads these on the eager path, so they stay small and the create rules stay in the lazy chunk.

/**
 * The characters campaign-service's Reddit negatives take (`microsoft.NormalizeNegativeKeywordText`, which
 * `checkNegativeKeywordBatch` runs): `unicode.IsLetter`, `unicode.IsMark`, `unicode.IsDigit` (decimal digits only, Nd,
 * so not ½, ² or Ⅻ), spaces and `& ' - .`. Narrower than the shared `NEGATIVE_KEYWORD_TEXT_PATTERN` (\p{N}).
 */
const REDDIT_NEGATIVE_KEYWORD_TEXT_PATTERN = /^[\p{L}\p{M}\p{Nd} &'.-]+$/u;

/** The key two keywords are compared by: inner whitespace collapsed, then campaign-service's case folding (`redditKeywordKey`). */
export function redditNegativeKeywordKey(text: string): string {
  return redditKeywordFoldKey(redditKeywordEntry(text));
}

/**
 * Why a negative keyword's text is refused, or `null`, as campaign-service's shared text rule reads it: no control
 * character (checked before the trim, so none hides at an end), not blank once trimmed and collapsed, at most 100
 * characters, only letters, marks, digits, spaces and `& ' - .`, and no two of those punctuation marks side by side.
 */
export function redditNegativeKeywordTextRefusal(raw: string): string | null {
  if (/\p{Cc}/u.test(raw)) return 'A negative keyword cannot contain control characters.';
  const text = redditKeywordEntry(raw);
  if (text === '') return 'Enter a negative keyword.';
  if ([...text].length > MAX_NEGATIVE_KEYWORD_TEXT_LENGTH) return `A negative keyword is at most ${MAX_NEGATIVE_KEYWORD_TEXT_LENGTH} characters.`;
  if (!REDDIT_NEGATIVE_KEYWORD_TEXT_PATTERN.test(text)) return "Use only letters, digits, spaces and & ' - . in a negative keyword.";
  if (/[&'.-]{2}/.test(text)) return 'Two punctuation characters cannot be next to each other in a negative keyword.';
  return null;
}

/** Whether `held` already has `raw` by campaign-service's comparison, so adding it again changes nothing. */
export function redditNegativeKeywordHeld(held: readonly string[], raw: string): boolean {
  const key = redditNegativeKeywordKey(raw);
  return held.some((entry) => redditNegativeKeywordKey(entry) === key);
}
