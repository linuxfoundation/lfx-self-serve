// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_GENERATED_HEADLINE_MAX_CHARS, SOCIAL_AD_MIN_VARIANTS, TWITTER_GENERATED_TWEET_MAX_CHARS } from '../constants/campaign.constants';
import { GoogleEventDayRange, SocialAdCopyField, SocialAdVariantCheckOptions } from '../interfaces/campaign.interface';
import { trimDanglingTail } from './campaign-ad-copy.utils';
import {
  fitCopyToSentence,
  googleEventNameHeadline,
  googleHeadlineNamesEvent,
  hasDateOutsideEvent,
  isPlaceAndDateOnlyHeadline,
  parseGoogleEventDayRange,
  withoutDatesOutsideEvent,
} from './campaign-google-brief-check.utils';
import { twitterTweetTextError } from './campaign-twitter.utils';

/**
 * The Google Ads reviewer's copy checks (round 2: B2, B3 and B10), applied to the LinkedIn, Meta and Reddit
 * variants a brief generates (#6860).
 *
 * The Google fixes ran only on the Google copy, so the other platforms still shipped copy cut mid-sentence, dates
 * the event does not run on and ads that never say which event they are for. These rules reuse the Google helpers
 * and work on plain variant records, so the BFF's `truncateAdCopy` applies them and they are tested without it.
 */

interface FittedField {
  text: string;
  wordCut: boolean;
  offDate: boolean;
}

/**
 * `text` with the days the event does not run on taken out, paragraph by paragraph, keeping the line breaks between
 * paragraphs: LinkedIn intro text and Reddit bodies are written with them, and the Google date removal joins a line
 * into one. A paragraph left empty goes with its break.
 */
function withoutOffDates(text: string, days: GoogleEventDayRange): string {
  const pieces: string[] = [];
  let pendingBreak = '';
  for (const part of text.split(/(\n+)/u)) {
    if (/^\n+$/u.test(part)) {
      if (pieces.length > 0 && part.length > pendingBreak.length) pendingBreak = part;
      continue;
    }
    const cleaned = hasDateOutsideEvent(part, days) ? withoutDatesOutsideEvent(part, days) : part;
    if (cleaned.trim() === '') continue;
    pieces.push(pendingBreak, cleaned);
    pendingBreak = '';
  }
  const kept = pieces.join('').trim();
  // A date split across a line break ("Aug\n27") is in no single paragraph: take it out of the whole field, joined.
  return hasDateOutsideEvent(kept, days) ? withoutDatesOutsideEvent(kept, days) : kept;
}

/**
 * One field fitted within its limit and held to the event's dates, the way `fitGoogleDescriptions` fits a Google
 * description: cut back to its last whole sentence, a wrong date found in the fitted text but taken out of the whole
 * one ({@link withoutOffDates}), which is then fitted again.
 */
function fitField(text: string, maxWidth: number, days: GoogleEventDayRange | null): FittedField {
  const fitted = fitCopyToSentence(text, maxWidth);
  if (days === null || !hasDateOutsideEvent(fitted.text, days)) return { ...fitted, offDate: false };
  const refitted = fitCopyToSentence(withoutOffDates(text, days), maxWidth);
  const out = hasDateOutsideEvent(refitted.text, days) ? trimDanglingTail(withoutOffDates(refitted.text, days)) : refitted.text;
  return { text: out, wordCut: refitted.wordCut, offDate: true };
}

/**
 * A variant's rank, lower is better, as a sum: a wrong date taken out adds 1, a headline the event's name will have to
 * fill adds 2, a field cut at a word adds 4, and a required field left empty makes it 8. So a variant that needed only
 * a date repair beats one left with no headline of its own, and both beat one cut mid-sentence (B2). With `headFilled`,
 * an empty headline (the first field) is the fillable case, not a missing field: the event's name fills it afterwards.
 */
function checkVariant(
  variant: Record<string, unknown>,
  fields: readonly SocialAdCopyField[],
  days: GoogleEventDayRange | null,
  headFilled: boolean
): { record: Record<string, unknown>; rank: number } {
  const record = { ...variant };
  let wordCut = false;
  let offDate = false;
  let missing = false;
  let blankHead = false;
  for (const [position, field] of fields.entries()) {
    const fillable = headFilled && position === 0;
    const value = record[field.key];
    if (typeof value !== 'string') {
      if (field.required && !fillable) missing = true;
      if (fillable) blankHead = true;
      continue;
    }
    const fitted = fitField(value, field.maxWidth, days);
    // An optional field that could only be cut mid-sentence is left out rather than shipped as a fragment.
    const text = !field.required && fitted.wordCut ? '' : fitted.text;
    record[field.key] = text;
    if (field.required) {
      wordCut ||= fitted.wordCut;
      missing ||= text.trim() === '' && !fillable;
      blankHead ||= text.trim() === '' && fillable;
    }
    offDate ||= fitted.offDate;
  }
  let rank = 0;
  if (offDate) rank += 1;
  if (blankHead) rank += 2;
  if (wordCut) rank += 4;
  if (missing) rank = 8;
  return { record, rank };
}

/**
 * Whether `line` starts with a name prefix this check inserts ("Open Source Summit: Register Now"): the text before a
 * ": " is, case ignored, exactly a form `googleEventNameHeadline` makes of the event's name at that width, so a refine, which runs
 * the check again, keeps the headline it made, while "Open source: build with the community" does not count.
 */
function startsWithInsertedName(line: string, name: string): boolean {
  // Every ": " is a candidate end, since the name itself can hold one ("Open Nexus India: AGNTSummit"); case is ignored,
  // as a refine may change the capitalisation.
  for (let at = line.indexOf(': '); at > 0; at = line.indexOf(': ', at + 1)) {
    const prefix = line.slice(0, at);
    if (googleEventNameHeadline(name, prefix.length).toLowerCase() === prefix.toLowerCase()) return true;
  }
  return false;
}

/**
 * Whether the variant names the event: any field its ad shows holds the full name or the shortened one the check
 * inserts, or the headline starts with a name prefix the check made ({@link startsWithInsertedName}).
 */
function variantNamesEvent(record: Record<string, unknown>, fields: readonly SocialAdCopyField[], name: string, shortName: string): boolean {
  return fields.some((field, position) => {
    if (field.namesEvent === false) return false;
    const value = record[field.key];
    if (typeof value !== 'string') return false;
    if (googleHeadlineNamesEvent(value, name) || (shortName !== '' && googleHeadlineNamesEvent(value, shortName))) return true;
    return position === 0 && startsWithInsertedName(value, name);
  });
}

/**
 * Hold a platform's generated ad variants to the Google copy checks (#6860).
 *
 * 1. Every text field is fitted within its limit and cut back to its last whole sentence (B2). A field the cut can only
 *    end mid-sentence is left as cut when the platform requires it, and emptied when it is optional.
 * 2. A day the event does not run on is taken out of every field (B10).
 * 3. Variants that needed neither are kept; the others are added back, best first, only while fewer than `minVariants`
 *    remain. A non-empty list therefore never comes back empty, and anything that is not an object is dropped.
 * 4. Every kept variant names the event (B3), in a field its ad shows (`namesEvent`), and has a headline when one is
 *    required. One that does not gets the event's name in its first field, the headline:
 *    "KubeCon Europe 2027: Register now", with the longest form of the name that leaves room for the headline, or the
 *    longest form that fits alone when no form leaves room or the headline only gives a place and a date.
 *
 * Variants are copied, never changed in place. Order is kept.
 */
export function checkSocialAdVariants(variants: readonly unknown[], options: SocialAdVariantCheckOptions): Record<string, unknown>[] {
  const { fields, minVariants, event } = options;
  const days = parseGoogleEventDayRange(event?.dates);
  const name = typeof event?.name === 'string' ? event.name.trim() : '';
  const [head] = fields;
  const shortName = name === '' || head === undefined ? '' : googleEventNameHeadline(name, head.maxWidth);
  const candidates = variants
    .filter((variant): variant is Record<string, unknown> => variant !== null && typeof variant === 'object' && !Array.isArray(variant))
    .map((variant, index) => ({ index, ...checkVariant(variant, fields, days, shortName !== '') }));

  const kept = candidates.filter((candidate) => candidate.rank === 0);
  for (const rank of [...new Set(candidates.map((candidate) => candidate.rank))].filter((value) => value > 0).sort((a, b) => a - b)) {
    for (const candidate of candidates) {
      if (kept.length >= minVariants) break;
      if (candidate.rank === rank) kept.push(candidate);
    }
  }
  const records = kept.sort((a, b) => a.index - b.index).map((candidate) => candidate.record);

  if (shortName === '' || head === undefined) return records;
  for (const record of records) {
    const current = typeof record[head.key] === 'string' ? (record[head.key] as string).trim() : '';
    // A required headline left empty (a date sentence taken out whole) gets the name even when another field names it.
    if (!(head.required && current === '') && variantNamesEvent(record, fields, name, shortName)) continue;
    // The longest form of the name that leaves room for ": " and the headline ("KubeCon + CloudNativeCon: Register Now").
    const prefixName =
      current === '' || isPlaceAndDateOnlyHeadline(current, event ?? {}) ? '' : googleEventNameHeadline(name, head.maxWidth - current.length - 2);
    record[head.key] = prefixName === '' ? shortName : `${prefixName}: ${current}`;
  }
  return records;
}

/** A generated tweet's one field: the whole tweet, which gets the event's name when it does not say it. */
const TWEET_FIELDS: readonly SocialAdCopyField[] = [{ key: 'text', maxWidth: TWITTER_GENERATED_TWEET_MAX_CHARS, required: true }];

/**
 * A brief's generated X tweets (#7017) held to the checks the LinkedIn, Meta and Reddit variants get ({@link checkSocialAdVariants}:
 * whole sentences, the event's own dates, the event's name), and to X's own count, since X counts an emoji as 2 and any
 * link as 23: a tweet `twitterTweetTextError` would refuse once the registration link is appended is left out before the
 * best variants are picked, so a usable one is never passed over for it, and checked again after the event's name is
 * added. A tweet the name check could only replace with the bare event name is dropped too, since its copy and dates
 * would be lost. Either can leave none, and the Implement tab then opens with a blank tweet.
 */
export function checkTwitterTweetVariants(variants: readonly unknown[], event?: SocialAdVariantCheckOptions['event']): Record<string, unknown>[] {
  // No length filter before the repairs: taking out an off-event date can bring a tweet under X's count, so the
  // per-tweet check below judges each tweet only after its repair and name insertion.
  const candidates = variants.filter(
    (variant) => variant !== null && typeof variant === 'object' && typeof (variant as Record<string, unknown>)['text'] === 'string'
  );
  const name = typeof event?.name === 'string' ? event.name.trim() : '';
  const bareName = name === '' ? '' : googleEventNameHeadline(name, TWITTER_GENERATED_TWEET_MAX_CHARS);
  const accepted = (variant: Record<string, unknown>): boolean => {
    const text = variant['text'];
    return typeof text === 'string' && twitterTweetTextError(text) === null && text !== bareName;
  };
  // Each tweet is checked on its own first, so one the final check would drop (its name repair left only the bare name)
  // cannot win the pick and push out a lower-ranked tweet that survives, e.g. one that only needed a date taken out.
  const survivors = candidates.filter((variant) => checkSocialAdVariants([variant], { fields: TWEET_FIELDS, minVariants: 1, event }).some(accepted));
  return checkSocialAdVariants(survivors, { fields: TWEET_FIELDS, minVariants: SOCIAL_AD_MIN_VARIANTS, event }).filter(accepted);
}

/**
 * The tweet a new brief opens the X section with (#7017): the first generated variant X would take, trimmed, or '' when
 * the brief has none (a brief from before X copy, or one whose every variant was refused).
 */
export function twitterBriefTweetSeed(copy: Record<string, unknown> | undefined): string {
  const variants: unknown[] = Array.isArray(copy?.['variants']) ? copy['variants'] : [];
  for (const variant of variants) {
    const text = variant !== null && typeof variant === 'object' ? (variant as Record<string, unknown>)['text'] : undefined;
    if (typeof text === 'string' && twitterTweetTextError(text) === null) return text.trim();
  }
  return '';
}

/**
 * The tweet a same-event refine carries onto the new brief (#7017): the one the operator typed, or `undefined` when the
 * tweet is blank or still the replaced brief's generated seed, so the new brief's own generated tweet is not overwritten
 * by the old one. `structuredCopy` is the replaced brief's copy, with `x_promoted` at the top level or under `platforms`.
 */
export function twitterTypedTweet(tweet: string | undefined, structuredCopy: Record<string, unknown> | null | undefined): string | undefined {
  if (tweet === undefined || tweet.trim() === '') return undefined;
  const nested = structuredCopy?.['platforms'];
  const block =
    structuredCopy?.['x_promoted'] ?? (nested !== null && typeof nested === 'object' ? (nested as Record<string, unknown>)['x_promoted'] : undefined);
  const seed = twitterBriefTweetSeed(block !== null && typeof block === 'object' && !Array.isArray(block) ? (block as Record<string, unknown>) : undefined);
  return seed !== '' && tweet.trim() === seed ? undefined : tweet;
}

/**
 * Whether a brief refine must carry generated keywords (#7017): only Google Ads and Microsoft Ads generate them, so a
 * selection with neither (an X-only brief) refines its copy with an empty list. A request that names no platforms (missing,
 * empty, or not a list) keeps the old rule and must carry keywords.
 */
export function refineKeywordsRequired(platforms: unknown): boolean {
  // An empty list reaches the generator as Google Ads (`streamRefinedBrief`), so it needs keywords like a missing one.
  if (!Array.isArray(platforms) || platforms.length === 0) return true;
  return platforms.some((platform) => platform === 'google-ads' || platform === 'microsoft-ads');
}

/** A generated Reddit variant's one field: the headline, the only text the ad shows and campaign-service sends. */
const REDDIT_FIELDS: readonly SocialAdCopyField[] = [{ key: 'headline', maxWidth: REDDIT_GENERATED_HEADLINE_MAX_CHARS, required: true }];

/**
 * A brief's generated Reddit variants (#7302) held to the checks the LinkedIn and Meta variants get ({@link checkSocialAdVariants}),
 * with the headline at {@link REDDIT_GENERATED_HEADLINE_MAX_CHARS} so all of it shows beside the image, and a headline
 * that could only be cut mid-sentence left out rather than kept to fill the minimum. Any `body` is dropped: an image post shows only the headline and campaign-service never sends a body, so the brief no longer
 * offers one.
 */
export function checkRedditGeneratedVariants(variants: readonly unknown[], event?: SocialAdVariantCheckOptions['event']): Record<string, unknown>[] {
  const days = parseGoogleEventDayRange(event?.dates);
  const kept: Record<string, unknown>[] = [];
  for (const variant of variants) {
    if (variant === null || typeof variant !== 'object' || Array.isArray(variant)) continue;
    const { body: _body, ...rest } = variant as Record<string, unknown>;
    // A headline with no whole sentence inside the limit is left out, not kept as a word-cut fragment: the headline is
    // all the ad shows. With none left, the Implement tab opens with no variant and the ad is headed by the event's name.
    const headline = rest['headline'];
    if (typeof headline === 'string' && fitField(headline, REDDIT_GENERATED_HEADLINE_MAX_CHARS, days).wordCut) continue;
    kept.push(rest);
  }
  return checkSocialAdVariants(kept, { fields: REDDIT_FIELDS, minVariants: SOCIAL_AD_MIN_VARIANTS, event });
}
