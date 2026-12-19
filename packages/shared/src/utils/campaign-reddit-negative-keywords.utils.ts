// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_MAX_NEGATIVE_KEYWORDS, REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE, REDDIT_NEGATIVE_KEYWORDS_FIELD } from '../constants/campaign.constants';
import type { RedditConfigRefusal, RedditNegativeKeyword } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { redditEffectiveSubreddits } from './campaign-reddit-form.utils';
import { redditNegativeKeywordKey, redditNegativeKeywordTextRefusal } from './campaign-reddit-negative-keyword-text.utils';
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

/**
 * Why negative keywords cannot go with this targeting, or `null`: campaign-service excludes them on the keyword ad group
 * of a create with keywords and NO subreddits, so a create without keywords, then one with subreddits, is refused.
 */
export function redditNegativeKeywordsTargetingRefusal(subreddits: readonly string[], keywords: readonly string[]): string | null {
  if (!keywords.some((keyword) => redditNegativeKeywordKey(keyword) !== '')) return 'Negative keywords need keywords to exclude from. Add a keyword first.';
  if (redditEffectiveSubreddits(subreddits).length > 0) {
    return 'Negative keywords need a create with keywords and no communities. Remove the communities, or the negative keywords.';
  }
  return null;
}

/** Why a typed negative keyword is not added, or `null`: its text, one that is also a keyword, or a full list. A repeat is not an error. */
export function redditNegativeKeywordAddRefusal(held: readonly string[], raw: string, keywords: readonly string[]): string | null {
  const text = redditNegativeKeywordTextRefusal(raw);
  if (text !== null) return text;
  const key = redditNegativeKeywordKey(raw);
  if (held.some((entry) => redditNegativeKeywordKey(entry) === key)) return null;
  if (keywords.some((keyword) => redditNegativeKeywordKey(keyword) === key))
    return 'That is one of the keywords. A keyword cannot be both targeted and excluded.';
  if (held.length >= REDDIT_MAX_NEGATIVE_KEYWORDS) return `Add at most ${REDDIT_MAX_NEGATIVE_KEYWORDS} negative keywords.`;
  return null;
}

/**
 * Why the create route refuses `raw`'s negative keywords on their shape, or `null`, as campaign-service's first pass reads
 * the raw key (`checkRedditNegativeKeywordsShape`, among the other fields' shape checks, before any rule): a case variant
 * of the key, whatever the flag; a value that is not a list of `{text, matchType}` text pairs (`null` included); an empty
 * list. Absent, nothing is checked.
 */
export function redditNegativeKeywordsShapeRefusal(raw: unknown): RedditConfigRefusal | null {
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
  return null;
}

/**
 * Why the create route refuses `raw`'s negative keywords, or `null`: the shape ({@link redditNegativeKeywordsShapeRefusal}),
 * then campaign-service's rules pass (`checkRedditNegativeKeywords`): the field while this deployment cannot send it
 * (`enabled`), refused, never dropped; then `keywords` present and no `subreddits`; then the batch: 1 to 60 entries, each
 * text, the `Broad` match type (any case, Go-trimmed), no repeat; then no negative that is also a keyword. Absent,
 * nothing is checked.
 */
export function redditNegativeKeywordsRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const shape = redditNegativeKeywordsShapeRefusal(raw);
  if (shape !== null) return shape;
  const config = plainRecord(raw);
  if (!config || config[KEY] === undefined) return null;
  const field = REDDIT_NEGATIVE_KEYWORDS_FIELD;
  const entries = (config[KEY] as unknown[]).map(plainRecord);
  if (!enabled) return { field, message: 'Reddit negative keywords at create are not enabled on this deployment. Remove them and create again.' };
  const strings = (list: unknown): string[] => (Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string') : []);
  const keywords = strings(config['keywords']);
  const targeting = redditNegativeKeywordsTargetingRefusal(strings(config['subreddits']), keywords);
  if (targeting !== null) return { field, message: targeting };
  if (entries.length > REDDIT_MAX_NEGATIVE_KEYWORDS) return { field, message: `Add at most ${REDDIT_MAX_NEGATIVE_KEYWORDS} negative keywords.` };
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const [i, entry] of (entries as Record<string, string>[]).entries()) {
    const text = redditNegativeKeywordTextRefusal(entry['text']);
    if (text !== null) return { field, message: `Negative keyword ${i + 1}: ${text}` };
    if (goTrimSpace(entry['matchType']).toLowerCase() !== REDDIT_NEGATIVE_KEYWORD_MATCH_TYPE.toLowerCase()) {
      return { field, message: `Negative keyword ${i + 1}: Reddit takes only the Broad match type.` };
    }
    const key = redditNegativeKeywordKey(entry['text']);
    if (seen.has(key)) return { field, message: `Negative keyword ${i + 1} repeats an earlier one.` };
    seen.add(key);
    keys.push(key);
  }
  const positives = new Set(keywords.map(redditNegativeKeywordKey));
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
