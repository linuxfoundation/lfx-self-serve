// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MAX_NEGATIVE_KEYWORD_TEXT_LENGTH,
  NEGATIVE_KEYWORD_TEXT_PATTERN,
  REDDIT_MAX_NEGATIVE_KEYWORDS,
  REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE,
  REDDIT_NEGATIVE_KEYWORDS_FIELD,
} from '../constants/campaign.constants';
import type { RedditConfigRefusal, RedditNegativeKeyword } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { redditKeywordFoldKey } from './campaign-reddit-keyword-add.utils';
import { redditEffectiveSubreddits } from './campaign-reddit-form.utils';
import { redditKeywordEntry } from './campaign-reddit-keywords.utils';

/**
 * Reddit negative keywords at create (cs#901): `redditConfig.negativeKeywords`, sent as the excluded keywords of the ad
 * group that carries the create's keywords. Held to campaign-service's `checkRedditNegativeKeywords`: 1 to 60 entries,
 * the add-negative-keywords text rules (trimmed, inner whitespace collapsed, at most 100 characters of letters, digits,
 * spaces and `& ' - .`, no two punctuation marks adjacent, no control character), match type `Broad` only (Reddit has no
 * match types, so the editor offers none), no repeat by campaign-service's case folding, `keywords` required, no
 * `subreddits` (a split create is refused), and no negative that is also a keyword.
 */

const KEY = 'negativeKeywords';
const SHAPE = 'Send the negative keywords as a list of {"text": a keyword, "matchType": "Broad"}.';

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The key two keywords are compared by: inner whitespace collapsed, then campaign-service's case folding (`redditKeywordKey`). */
function compareKey(text: string): string {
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
  if (!NEGATIVE_KEYWORD_TEXT_PATTERN.test(text)) return "Use only letters, digits, spaces and & ' - . in a negative keyword.";
  if (/[&'.-]{2}/.test(text)) return 'Two punctuation characters cannot be next to each other in a negative keyword.';
  return null;
}

/**
 * Why negative keywords cannot go with this targeting, or `null`: campaign-service excludes them on the keyword ad group
 * of a create with keywords and NO subreddits, so a create without keywords, or with subreddits, is refused.
 */
export function redditNegativeKeywordsTargetingRefusal(subreddits: readonly string[], keywords: readonly string[]): string | null {
  if (redditEffectiveSubreddits(subreddits).length > 0) {
    return 'Negative keywords need a create with keywords and no communities. Remove the communities, or the negative keywords.';
  }
  if (!keywords.some((keyword) => compareKey(keyword) !== '')) return 'Negative keywords need keywords to exclude from. Add a keyword first.';
  return null;
}

/** Why a typed negative keyword is not added, or `null`: its text, one that is also a keyword, or a full list. A repeat is not an error. */
export function redditNegativeKeywordAddRefusal(held: readonly string[], raw: string, keywords: readonly string[]): string | null {
  const text = redditNegativeKeywordTextRefusal(raw);
  if (text !== null) return text;
  const key = compareKey(raw);
  if (held.some((entry) => compareKey(entry) === key)) return null;
  if (keywords.some((keyword) => compareKey(keyword) === key)) return 'That is one of the keywords. A keyword cannot be both targeted and excluded.';
  if (held.length >= REDDIT_MAX_NEGATIVE_KEYWORDS) return `Add at most ${REDDIT_MAX_NEGATIVE_KEYWORDS} negative keywords.`;
  return null;
}

/** Whether `held` already has `raw` by campaign-service's comparison, so adding it again changes nothing. */
export function redditNegativeKeywordHeld(held: readonly string[], raw: string): boolean {
  const key = compareKey(raw);
  return held.some((entry) => compareKey(entry) === key);
}

/**
 * Why the create route refuses `raw`'s negative keywords, or `null`, in campaign-service's order: a case variant of the
 * key, whatever the flag; a value that is not a list of `{text, matchType}` text pairs (`null` included); an empty list;
 * the field while this deployment cannot send it (`enabled`), refused, never dropped; then 1 to 60 entries, each text,
 * the `Broad` match type (any case), no repeat; then `keywords` present, no `subreddits`, and no negative that is also a
 * keyword. Absent, nothing is checked.
 */
export function redditNegativeKeywordsRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  const field = REDDIT_NEGATIVE_KEYWORDS_FIELD;
  if (Object.keys(config).some((other) => other !== KEY && foldKey(other) === foldKey(KEY))) {
    return { field, message: `Send the negative keywords as "${KEY}", spelled exactly.` };
  }
  if (!(KEY in config) || config[KEY] === undefined) return null;
  const value = config[KEY];
  if (!Array.isArray(value)) return { field, message: SHAPE };
  const entries = value.map(plainRecord);
  if (entries.some((entry) => entry === null || typeof entry['text'] !== 'string' || typeof entry['matchType'] !== 'string')) return { field, message: SHAPE };
  if (entries.length === 0) return { field, message: 'An empty negative keyword list is refused. Omit it to exclude no keywords.' };
  if (!enabled) return { field, message: 'Reddit negative keywords at create are not enabled on this deployment. Remove them and create again.' };
  if (entries.length > REDDIT_MAX_NEGATIVE_KEYWORDS) return { field, message: `Add at most ${REDDIT_MAX_NEGATIVE_KEYWORDS} negative keywords.` };
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const [i, entry] of (entries as Record<string, string>[]).entries()) {
    const text = redditNegativeKeywordTextRefusal(entry['text']);
    if (text !== null) return { field, message: `Negative keyword ${i + 1}: ${text}` };
    if (entry['matchType'].trim().toLowerCase() !== REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE.toLowerCase()) {
      return { field, message: `Negative keyword ${i + 1}: Reddit takes only the Broad match type.` };
    }
    const key = compareKey(entry['text']);
    if (seen.has(key)) return { field, message: `Negative keyword ${i + 1} repeats an earlier one.` };
    seen.add(key);
    keys.push(key);
  }
  const subreddits = Array.isArray(config['subreddits']) ? config['subreddits'].filter((entry): entry is string => typeof entry === 'string') : [];
  const keywords = Array.isArray(config['keywords']) ? config['keywords'].filter((entry): entry is string => typeof entry === 'string') : [];
  const targeting = redditNegativeKeywordsTargetingRefusal(subreddits, keywords);
  if (targeting !== null) return { field, message: targeting };
  const positives = new Set(keywords.map(compareKey));
  const overlap = keys.findIndex((key) => positives.has(key));
  if (overlap >= 0) return { field, message: `Negative keyword ${overlap + 1} is also a keyword. A keyword cannot be both targeted and excluded.` };
  return null;
}

// === The Implement tab's negative keyword editor (cs#901) ===

/** The `redditConfig` key a create carries: only on an explicit yes and with a negative, each text collapsed, always `Broad`. */
export function redditNegativeKeywordsField(negatives: readonly string[], enabled: boolean | null): { negativeKeywords?: RedditNegativeKeyword[] } {
  if (enabled !== true || negatives.length === 0) return {};
  return { negativeKeywords: negatives.map((text) => ({ text: redditKeywordEntry(text), matchType: REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE })) };
}

/**
 * Why Create is held for the negative keywords, or `null`; nothing without a negative. A draft holding them while this
 * deployment cannot send them is held, never dropped; otherwise {@link redditNegativeKeywordsRefusal} on what the create
 * would send with the subreddits and keywords it sends.
 */
export function redditNegativeKeywordsDraftRefusal(
  negatives: readonly string[],
  targeting: { subreddits: readonly string[]; keywords: readonly string[] },
  enabled: boolean | null
): string | null {
  if (negatives.length === 0) return null;
  if (enabled !== true) {
    return 'This draft holds Reddit negative keywords, which this deployment cannot send now. Remove them to create without them.';
  }
  const config = { ...redditNegativeKeywordsField(negatives, enabled), subreddits: [...targeting.subreddits], keywords: [...targeting.keywords] };
  return redditNegativeKeywordsRefusal(config, true)?.message ?? null;
}

/** A stored draft list as the editor holds it: text entries its rules take, each once, at most 60; else `undefined`. */
export function redditNegativeKeywordsFromDraft(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || redditNegativeKeywordTextRefusal(entry) !== null || redditNegativeKeywordHeld(out, entry)) continue;
    out.push(redditKeywordEntry(entry));
  }
  return out.slice(0, REDDIT_MAX_NEGATIVE_KEYWORDS);
}
