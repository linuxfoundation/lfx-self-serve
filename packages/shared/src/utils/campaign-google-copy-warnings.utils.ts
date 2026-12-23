// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_COPY_CLIPPED_FORMS,
  GOOGLE_COPY_JOB_PROMISE_PATTERNS,
  GOOGLE_COPY_MIN_SITELINKS,
  GOOGLE_COPY_NEAR_CAP_SHARE,
  GOOGLE_COPY_WARNING_STOPWORDS,
} from '../constants/campaign.constants';
import { GoogleCopyWarning, GoogleCopyWarningInput, GoogleDisplayCopyWarningInput } from '../interfaces/campaign.interface';
import { googleHeadlineNamesEvent } from './campaign-google-brief-check.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The paid-media reviewer's warning rules for Google event ad copy (#7013, review item A6, "Event Ad Copy Rules for
 * Google Ads"). Unlike the hard-fail rules (#6995), these never hold copy back: the copy can go to Google, and the
 * Implement tab lists what to look at before Create, for generated and typed copy alike.
 *
 * The rules are calibrated on the reviewer's own worked example: their approved AGNTCon + MCPCon Search ad warns only
 * that a few lines are short (two headlines and both paths), which they accept, because a date cannot be padded.
 */

/** A word, as the reviewer's checker reads one: letters, digits, `$` and `%`, with inner hyphens or en dashes. */
const WORD = /[\p{L}\p{N}$%]+(?:[-–][\p{L}\p{N}]+)*/gu;
/** A year, which never counts as a shared word: the hard-fail rules already judge it (#6995). */
const YEAR = /^(?:19|20)\d\d$/u;
/** A headline that is the register call to action, which may name the event as well as the event-name headline. */
const REGISTER = /\bregister\b/iu;
/** A brand word that names an event alone: three or more characters, two or more capitals (KubeCon, MCPCon, AGNTCon, ONS, RISC-V). */
const BRAND = /^(?=[\p{L}\p{N}-]{3,}$)\p{Lu}[\p{L}\p{N}-]*\p{Lu}[\p{L}\p{N}-]*$/u;

const STOPWORDS = new Set(GOOGLE_COPY_WARNING_STOPWORDS);

/** The meaningful words of a line, lower-cased: no stopwords and no years. */
function contentWords(text: string): Set<string> {
  return new Set((text.toLowerCase().match(WORD) ?? []).filter((word) => !STOPWORDS.has(word) && !YEAR.test(word)));
}

/**
 * The words of a description written as ordinary words: lower case, or capitalized only because a sentence starts
 * there. Names, places and short forms (Moscone Center, San Francisco, MCP) are left out, as are numbers, because a
 * description that gives the venue or the date beside the headline that names it adds logistics, not a repeat.
 */
function ordinaryWords(text: string): Set<string> {
  const words = new Set<string>();
  for (const found of text.matchAll(WORD)) {
    const word = found[0];
    if (!/\p{L}/u.test(word)) continue;
    // The last non-space character before the word, found by walking back rather than re-slicing the text, so a long
    // pasted line stays linear.
    let before = found.index - 1;
    while (before >= 0 && /\s/u.test(text[before])) before--;
    const sentenceStart = before < 0 || '.!?:'.includes(text[before]);
    const rest = sentenceStart ? word.slice(1) : word;
    if (rest !== rest.toLowerCase()) continue;
    const lower = word.toLowerCase();
    if (!STOPWORDS.has(lower)) words.add(lower);
  }
  return words;
}

/**
 * Whether a headline names the event: {@link googleHeadlineNamesEvent} on the whole name, or the brand word that starts
 * any part of a paired name, both word for word. So "KubeCon" names "KubeCon Europe 2027", "MCPCon" names "AGNTCon +
 * MCPCon North America 2027", and "ONS" is not found inside "Sessions".
 */
function namesEvent(line: string, eventName: string): boolean {
  if (googleHeadlineNamesEvent(line, eventName)) return true;
  const tokens: string[] = line.toLowerCase().match(WORD) ?? [];
  return eventName.split(/\s\+\s/u).some((part) => {
    const brand = part.trim().split(/\s+/u)[0] ?? '';
    return BRAND.test(brand) && tokens.includes(brand.toLowerCase());
  });
}

/** The non-empty trimmed text lines of a list, in order. */
function lines(values: readonly unknown[] | undefined): string[] {
  return (values ?? [])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

function withoutAll(words: Set<string>, drop: Set<string>): Set<string> {
  return new Set([...words].filter((word) => !drop.has(word)));
}

function sharedCount(a: Set<string>, b: Set<string>): number {
  return [...a].filter((word) => b.has(word)).length;
}

/**
 * Whether two headlines say nearly the same thing (the reviewer's `is_near_duplicate`): two or more shared meaningful
 * words besides the event name's, or the same template with one word swapped ({@link sameTemplate}). The swap is
 * judged on every word, the event name's included, because swapping one event's name for another is exactly the template
 * the reviewer means. The same line twice is a duplicate too.
 */
function nearDuplicate(a: string, b: string, eventWords: Set<string>): boolean {
  if (a.toLowerCase() === b.toLowerCase()) return true;
  return sameTemplate(a, b) || sharedCount(withoutAll(contentWords(a), eventWords), withoutAll(contentWords(b), eventWords)) >= 2;
}

/**
 * Whether one headline is the other with one word swapped: the same words in the same places, stopwords and years
 * included, but one. Judged in order, so the event-name headline beside the register headline ("KubeCon Europe 2027",
 * "Register for KubeCon 2027") is not a swap, while "Register for AGNTCon 2027" beside "Register for MCPCon 2027" is.
 */
function sameTemplate(a: string, b: string): boolean {
  const tokensA = a.toLowerCase().match(WORD) ?? [];
  const tokensB = b.toLowerCase().match(WORD) ?? [];
  if (tokensA.length !== tokensB.length || tokensA.length < 2) return false;
  return tokensA.filter((token, index) => token !== tokensB[index]).length === 1;
}

/** The first pattern's match in a line, or `null`. */
function firstMatch(line: string, patterns: readonly RegExp[]): string | null {
  for (const pattern of patterns) {
    const found = line.match(pattern);
    if (found) return found[0];
  }
  return null;
}

/**
 * The reviewer's warnings on one Google ad's copy, in a fixed order: near-duplicate headline pairs, the event name in
 * more than one headline, a description that restates a headline or the long headline, clipped forms, job or salary promises, and one count
 * of lines well under their limit. Empty when nothing needs a look. Pure, so the Implement tab and the tests read the
 * same rules.
 */
export function googleCopyWarnings(input: GoogleCopyWarningInput): GoogleCopyWarning[] {
  const headlines = lines(input.headlines);
  const descriptions = lines(input.descriptions);
  const longHeadlines = lines(input.longHeadlines);
  if (input.programType === 'education') return [];
  const [path1 = '', path2 = ''] = (input.paths ?? []).map((value) => (typeof value === 'string' ? value.trim() : ''));
  const paths = path1 === '' ? [] : lines([path1, path2]);
  const eventWords = contentWords(input.eventName);
  const warnings: GoogleCopyWarning[] = [];

  for (let i = 0; i < headlines.length; i++) {
    for (let j = i + 1; j < headlines.length; j++) {
      if (nearDuplicate(headlines[i], headlines[j], eventWords)) {
        warnings.push({
          rule: 'near-duplicate',
          message: input.headlinesAlternate
            ? `Headlines "${headlines[i]}" and "${headlines[j]}" say nearly the same thing. Google tries them as alternatives, so make each a distinct option.`
            : `Headlines "${headlines[i]}" and "${headlines[j]}" say nearly the same thing. Google can show them side by side, so give one a different job.`,
        });
      }
    }
  }

  const naming = headlines.filter((line) => !REGISTER.test(line) && namesEvent(line, input.eventName));
  if (naming.length > 1) {
    warnings.push({
      rule: 'event-name-repeated',
      message: `${naming.length} headlines name the event besides the register one: ${naming.map((line) => `"${line}"`).join(', ')}. Keep the name to one headline.`,
    });
  }

  for (const description of descriptions) {
    const ordinary = withoutAll(ordinaryWords(description), eventWords);
    const repeats = (headline: string): boolean => sharedCount(withoutAll(contentWords(headline), eventWords), ordinary) >= 2;
    const restated = headlines.find(repeats);
    // A long headline can show beside the description too (#7399), so a description repeating it is the same redundancy.
    const restatedLong = restated === undefined ? longHeadlines.find(repeats) : undefined;
    if (restated !== undefined || restatedLong !== undefined) {
      warnings.push({
        rule: 'restates-headline',
        message:
          restated === undefined
            ? `Description "${description}" repeats the long headline "${restatedLong}". Give it a different reason to register.`
            : `Description "${description}" repeats headline "${restated}". Give it a different reason to register.`,
      });
    }
  }

  for (const line of [...headlines, ...longHeadlines, ...descriptions, ...paths]) {
    const clipped = firstMatch(line, GOOGLE_COPY_CLIPPED_FORMS);
    if (clipped !== null) warnings.push({ rule: 'clipped', message: `"${line}" uses a short form ("${clipped.trim()}"). Spell it out.` });
    const promise = firstMatch(line, GOOGLE_COPY_JOB_PROMISE_PATTERNS);
    if (promise !== null) warnings.push({ rule: 'job-promise', message: `"${line}" promises a job or pay ("${promise}"). Leave that out.` });
  }

  // Rounded before the ceiling so a share like 80/90 lands on 80 of 90, not 81 through floating-point error.
  const floor = (width: number, share: number): number => Math.ceil(Number((width * share).toFixed(6)));
  const { headline, description, path, longHeadline } = input.widths;
  const short = [
    ...headlines.filter((line) => googleAdsTextWeight(line) < floor(headline, GOOGLE_COPY_NEAR_CAP_SHARE.headline)),
    ...(longHeadline === undefined
      ? []
      : longHeadlines.filter((line) => googleAdsTextWeight(line) < floor(longHeadline, GOOGLE_COPY_NEAR_CAP_SHARE.longHeadline))),
    ...descriptions.filter((line) => googleAdsTextWeight(line) < floor(description, GOOGLE_COPY_NEAR_CAP_SHARE.description)),
    ...(path === undefined ? [] : paths.filter((line) => googleAdsTextWeight(line) < floor(path, GOOGLE_COPY_NEAR_CAP_SHARE.path))),
  ].length;
  if (short > 0) {
    const limits = [
      `headlines under ${floor(headline, GOOGLE_COPY_NEAR_CAP_SHARE.headline)} of ${headline}`,
      ...(longHeadline === undefined || longHeadlines.length === 0
        ? []
        : [`long headlines under ${floor(longHeadline, GOOGLE_COPY_NEAR_CAP_SHARE.longHeadline)} of ${longHeadline}`]),
      `descriptions under ${floor(description, GOOGLE_COPY_NEAR_CAP_SHARE.description)} of ${description}`,
      ...(path === undefined || paths.length === 0 ? [] : [`paths under ${floor(path, GOOGLE_COPY_NEAR_CAP_SHARE.path)} of ${path}`]),
    ];
    warnings.push({
      rule: 'under-cap',
      message: `${short} ${short === 1 ? 'line is' : 'lines are'} well under the limit (${limits.join(', ')}). Write closer to it where the line allows; a date can stay short.`,
    });
  }

  // A save-the-date page links few attendee pages, so its brief drafts few sitelinks or none (#7084, G4).
  const sitelinks = input.sitelinkCount;
  if (sitelinks !== undefined && sitelinks < GOOGLE_COPY_MIN_SITELINKS) {
    let subject = `Only ${sitelinks} sitelinks are`;
    if (sitelinks === 0) subject = 'No sitelinks are';
    else if (sitelinks === 1) subject = 'Only 1 sitelink is';
    warnings.push({
      rule: 'few-sitelinks',
      message: `${subject} set. Add at least ${GOOGLE_COPY_MIN_SITELINKS}, such as the schedule, venue, travel or FAQ page.`,
    });
  }

  return warnings;
}

/**
 * The reviewer's warnings on a Display campaign's copy (#7399): each responsive display ad judged by
 * {@link googleCopyWarnings} on its headlines, its long headline and its descriptions, at the widths the caller's
 * catalogue gives, with its headlines read as alternatives for one slot. A headlines or descriptions list over
 * `maxCounts` is not judged, and neither is a line over its width, since Create refuses both and a pasted paragraph
 * would only slow the checker. `ads` is what Create would send: the single Display ad, or each named ad group's ad
 * while the campaign is split. A named group's warnings start with its position and name, so two groups' copy can be
 * told apart; the single ad's do not. An ad that is not an object has no copy and no warnings. Pure, like the rules.
 */
export function googleDisplayCopyWarnings(input: GoogleDisplayCopyWarningInput): GoogleCopyWarning[] {
  return input.ads.flatMap((ad, index) => {
    const creative: Record<string, unknown> =
      ad.creative !== null && typeof ad.creative === 'object' && !Array.isArray(ad.creative) ? (ad.creative as Record<string, unknown>) : {};
    // Create refuses a list over its count and a line over its width already. Judging them would only multiply pair
    // warnings or rescan a pasted paragraph, so they are skipped and the field validation reports them.
    const fits = (width: number) => (line: unknown) => typeof line !== 'string' || googleAdsTextWeight(line.trim()) <= width;
    const list = (value: unknown, max: number, width: number): readonly unknown[] =>
      Array.isArray(value) && value.length <= max ? value.filter(fits(width)) : [];
    const warnings = googleCopyWarnings({
      programType: input.programType,
      eventName: input.eventName,
      headlines: list(creative['headlines'], input.maxCounts.headline, input.widths.headline),
      longHeadlines: [creative['longHeadline']].filter(fits(input.widths.longHeadline)),
      descriptions: list(creative['descriptions'], input.maxCounts.description, input.widths.description),
      headlinesAlternate: true,
      widths: input.widths,
    });
    if (ad.groupName === undefined) return warnings;
    const name = ad.groupName.trim();
    const prefix = `Ad group ${index + 1}${name === '' ? '' : ` (${name})`}: `;
    return warnings.map((warning) => ({ ...warning, message: prefix + warning.message }));
  });
}
