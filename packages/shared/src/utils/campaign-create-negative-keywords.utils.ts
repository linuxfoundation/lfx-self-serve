// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES, EVENT_NAME_COMMON_WORDS, googleAdsEchoed } from '../constants/campaign.constants';
import type { CampaignNegativeKeywordInput, CampaignNegativeKeywordMatchType, CreateNegativeKeywordPlatform } from '../interfaces/campaign.interface';
import { parseNegativeKeywordInput } from './campaign.utils';
import { negativeKeywordsWithoutYears } from './campaign-search-keywords.utils';

/** "Exact, Phrase or Broad" from a platform's match types, in display order. */
function matchTypeList(platform: CreateNegativeKeywordPlatform): string {
  const labels = CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES[platform].matchTypes.map((option) => option.label);
  return labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}`;
}

function isNegativeKeywordShape(keyword: unknown): boolean {
  if (!keyword || typeof keyword !== 'object') return false;
  const { text, matchType } = keyword as Record<string, unknown>;
  return typeof text === 'string' && typeof matchType === 'string';
}

/**
 * Why campaign-service would refuse the create-time negative keywords on `platform`, or `null`. At most the
 * platform's `maxKeywords`; each entry one of its match types and text `parseNegativeKeywordInput` accepts under its
 * text cap — the same rules the Optimize tab's editor sends by — and no keyword twice under the same match type,
 * compared case-insensitively (Google would silently send it once; Microsoft refuses the request).
 */
export function campaignCreateNegativeKeywordsRefusal(keywords: unknown, platform: CreateNegativeKeywordPlatform): string | null {
  if (keywords === undefined || keywords === null) return null;
  const rules = CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES[platform];
  if (!Array.isArray(keywords) || !keywords.every((kw) => isNegativeKeywordShape(kw))) {
    return `${rules.label} negative keywords must be a list of keywords, each with text and a match type.`;
  }
  if (keywords.length > rules.maxKeywords) {
    return `${rules.label} takes at most ${rules.maxKeywords} negative keywords when a campaign is created, and this one has ${keywords.length}. Remove some and create again; you can add more from Optimize once the campaign is live.`;
  }
  const seen = new Set<string>();
  for (const keyword of keywords as CampaignNegativeKeywordInput[]) {
    if (!rules.matchTypes.some((option) => option.value === keyword.matchType)) {
      return `Negative keyword "${googleAdsEchoed(keyword.text)}" has a match type ${rules.label} does not take. Use ${matchTypeList(platform)}.`;
    }
    // One line through the editor's own parser, so a keyword is judged exactly as typed there. A line
    // break would make it two keywords, so it is refused first.
    const { keywords: parsed, problems } = /[\r\n]/.test(keyword.text)
      ? { keywords: [], problems: [] }
      : parseNegativeKeywordInput(keyword.text, rules.maxTextLength);
    if (problems.length > 0) return `Negative keyword "${googleAdsEchoed(keyword.text)}": ${problems[0].reason}`;
    if (parsed.length !== 1) return `Each ${rules.label} negative keyword needs text on one line.`;
    const key = `${keyword.matchType}\u0000${parsed[0].toLocaleLowerCase()}`;
    if (seen.has(key)) return `Negative keyword "${googleAdsEchoed(parsed[0])}" is listed more than once. Remove the repeat and create again.`;
    seen.add(key);
  }
  return null;
}

/**
 * The editor text as the request carries it: one `{ text, matchType }` per kept line, in order, each text normalised
 * as `parseNegativeKeywordInput` normalises it under `platform`'s text cap. Lines the parser refuses are left out
 * here; the editor's error names them and Create waits.
 */
export function campaignCreateNegativeKeywords(
  text: string,
  matchType: CampaignNegativeKeywordMatchType,
  platform: CreateNegativeKeywordPlatform
): CampaignNegativeKeywordInput[] {
  const { keywords } = parseNegativeKeywordInput(text, CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES[platform].maxTextLength);
  return keywords.map((keyword) => ({ text: keyword, matchType }));
}

/**
 * The brief's suggested negatives as `platform`'s create-time editor text: one per line, keeping only the lines
 * `parseNegativeKeywordInput` accepts under the platform's text cap — which also drops a case-insensitive repeat, the
 * key `campaignCreateNegativeKeywordsRefusal` uses for one match type — and only the first `maxKeywords` of those. A
 * stored brief is runtime-arbitrary, so a suggestion the judge would refuse is dropped here rather than holding
 * Create on a create the operator never touched; what the operator types is still judged in full.
 */
export function campaignSuggestedNegativeKeywordsText(suggestions: unknown, platform: CreateNegativeKeywordPlatform): string {
  if (!Array.isArray(suggestions)) return '';
  const rules = CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES[platform];
  const text = suggestions.filter((entry): entry is string => typeof entry === 'string').join('\n');
  return parseNegativeKeywordInput(text, rules.maxTextLength).keywords.slice(0, rules.maxKeywords).join('\n');
}

/**
 * The words of an event name a negative must not carry (#6447, I16): lower-cased runs of letters and digits, three
 * characters or longer, that are not a year and not one of {@link EVENT_NAME_COMMON_WORDS}.
 */
function eventNameWords(eventName: string): Set<string> {
  const words = eventName.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((word) => word.length >= 3 && !/^\d+$/u.test(word) && !EVENT_NAME_COMMON_WORDS.has(word)));
}

/**
 * An event brief's suggested negatives held to the I16 rule (#6447): never a year or a past edition, never the
 * conference itself, never a word of the event's name. People search last year's edition by name for this one
 * ("kubecon 2026" for 2027), and "conference" or the event's own name in a negative blocks the people looking for
 * it. Brief generation already asks for this and drops years (`negativeKeywordsWithoutYears`); this holds a stored
 * brief to it too, including one generated before that rule. Non-strings are left out.
 */
export function eventSafeNegativeKeywords(suggestions: unknown, eventName: string | null | undefined): string[] {
  if (!Array.isArray(suggestions)) return [];
  const nameWords = eventNameWords(eventName ?? '');
  const strings = suggestions.filter((entry): entry is string => typeof entry === 'string');
  return negativeKeywordsWithoutYears(strings).filter((term) => {
    const words = term.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return !words.some((word) => word === 'conference' || word === 'conferences' || nameWords.has(word));
  });
}

/**
 * The Microsoft section's negative-keyword editor text from the brief (#7011): an event brief's suggestions held to
 * {@link eventSafeNegativeKeywords}, an education brief's as they are (its "conferences" negatives are the point),
 * then shaped as {@link campaignSuggestedNegativeKeywordsText} shapes them for Microsoft.
 */
export function microsoftSuggestedNegativeKeywordsText(suggestions: unknown, brief: { programType?: string | null; eventName?: string | null }): string {
  const kept = brief.programType === 'education' ? suggestions : eventSafeNegativeKeywords(suggestions, brief.eventName);
  return campaignSuggestedNegativeKeywordsText(kept, 'microsoft-ads');
}
