// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// No Angular imports: the BFF deep-imports this file, and the utils barrel pulls Angular in.
import { GOOGLE_SEARCH_EVENT_NAME_PLACE_WORDS } from '../constants/campaign.constants';
import type { GoogleSearchKeywordGroups } from '../interfaces/campaign.interface';

const YEAR = /^(19|20)\d{2}$/;

/**
 * Bounds on what is matched, so an oversized request cannot stall the server: an event name longer than
 * any real one, or more keywords than a campaign takes, is not split (one ad group, as before), and a
 * term longer than Google's 80-character keyword limit never names the event.
 */
const MAX_EVENT_NAME_LENGTH = 255;
const MAX_KEYWORDS = 1000;
const MAX_KEYWORD_LENGTH = 80;

/** The words of a text, lowercased and split on anything that is not a letter or digit. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
}

/**
 * The phrases that name an event (#6872), each as its words: every part of the name split on `+`, `&`,
 * `|`, `:` or a dash between spaces, with years dropped and the place words that end a part
 * (`GOOGLE_SEARCH_EVENT_NAME_PLACE_WORDS`) cut off. "KubeCon + CloudNativeCon Japan 2026" gives
 * `[['kubecon'], ['cloudnativecon']]`. A phrase shorter than four letters is too common to name an
 * event, so it is dropped.
 */
export function googleSearchEventNamePhrases(eventName: unknown): string[][] {
  if (typeof eventName !== 'string' || eventName.length > MAX_EVENT_NAME_LENGTH) return [];
  const phrases: string[][] = [];
  for (const part of eventName.split(/[+&|:]|\s[-–—]\s/)) {
    const phrase = words(part).filter((word) => !YEAR.test(word));
    while (phrase.length > 0 && GOOGLE_SEARCH_EVENT_NAME_PLACE_WORDS.has(phrase[phrase.length - 1])) phrase.pop();
    if (phrase.join('').length >= 4) phrases.push(phrase);
  }
  return phrases;
}

/**
 * Whether a keyword names a phrase: its words hold the phrase's words in a row, or a run of its words, joined, spells
 * the whole phrase. The run covers one word spelling it ("opennexus") and the name written with spaces ("kube con" for
 * KubeCon, "cloud native con" for CloudNativeCon), which the paid-media reviewer found filed as topics (#7125).
 */
function keywordNamesPhrase(keyword: readonly string[], phrase: readonly string[]): boolean {
  const joined = phrase.join('');
  for (let start = 0; start < keyword.length; start++) {
    if (start + phrase.length <= keyword.length && phrase.every((word, offset) => keyword[start + offset] === word)) return true;
    let run = '';
    for (let end = start; end < keyword.length && run.length < joined.length; end++) {
      run += keyword[end];
      if (run === joined) return true;
    }
  }
  return false;
}

/**
 * A Search campaign's keywords split by theme (round-2 Google Ads review, A3, #6872): the ones that name
 * the event ("kubecon japan", "open source summit 2027") and the topic keywords ("kubernetes ai
 * conference japan"), each in the order given. Words are matched whole, so "cloud native conference"
 * is a topic keyword for CloudNativeCon. Null, meaning one ad group as before, when the event name gives
 * no phrase, either group would be empty, or the input is past the bounds above.
 */
export function googleSearchKeywordGroups<T>(keywords: readonly T[], termOf: (keyword: T) => string, eventName: unknown): GoogleSearchKeywordGroups<T> | null {
  if (keywords.length > MAX_KEYWORDS) return null;
  const phrases = googleSearchEventNamePhrases(eventName);
  if (phrases.length === 0) return null;
  const groups: GoogleSearchKeywordGroups<T> = { event: [], topics: [] };
  for (const keyword of keywords) {
    const raw = termOf(keyword);
    const term = raw.length > MAX_KEYWORD_LENGTH ? [] : words(raw);
    (phrases.some((phrase) => keywordNamesPhrase(term, phrase)) ? groups.event : groups.topics).push(keyword);
  }
  return groups.event.length > 0 && groups.topics.length > 0 ? groups : null;
}
