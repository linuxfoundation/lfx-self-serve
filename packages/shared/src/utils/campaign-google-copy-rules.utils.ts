// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_COPY_COUNT_COUNTER_AFTER,
  GOOGLE_COPY_COUNT_CUE_BEFORE,
  GOOGLE_COPY_COUNT_NOUN_BELOW_YEAR,
  GOOGLE_COPY_COUNT_NOUN_AFTER,
  GOOGLE_COPY_KNOWN_EVENT_CITIES,
  GOOGLE_COPY_KNOWN_EVENT_NAMES,
  GOOGLE_COPY_LINUX_FOUNDATION_EVENT_NAMES,
  GOOGLE_COPY_PROJECT_EVENT_NAMES,
  GOOGLE_COPY_SCHOLARSHIP_PATTERNS,
  GOOGLE_COPY_URGENCY_PATTERNS,
  GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION,
  GOOGLE_DISPLAY_CALLS_TO_ACTION,
  GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION,
  GOOGLE_SHARED_CALLS_TO_ACTION,
  googleAdsTrimSpace,
} from '../constants/campaign.constants';
import { googleDemandGenVideoCallToAction } from './campaign-google-demand-gen-video-seed.utils';
import { GoogleBriefCallToActionChoices, GoogleBriefEventFacts, GoogleCopyRuleBreak, GoogleCreativeFieldOption } from '../interfaces/campaign.interface';

/**
 * The paid-media reviewer's hard-fail rules for Google event ad copy (#6995, review item A6, "Event Ad Copy Rules for
 * Google Ads"): copy Google would reject, or that a standing LF rule forbids, never reaches Google Ads.
 *
 * The prompt states the same rules, but a model does not follow every rule on every draft, so the brief generator's
 * `truncateAdCopy` runs these on its Google copy. The checks report and never reword: a line that breaks a rule is
 * dropped, so what reaches the reviewer is the model's own copy. There are two repairs, both where the reviewer's rule
 * names the replacement: punctuation (a comma for an em dash, a horizontal bar or a pipe), and an event's call to
 * action, which becomes a registration button ({@link googleEventCallToAction}, #7079).
 *
 * False positives are kept near zero: the event's own name, city and year always pass, a city is only judged when the
 * event's city is known, and the parent-organization check only runs for events whose presenter is known.
 */

/** An em dash, a horizontal bar or a pipe, with the spacing around it. An en dash, as in a date range, is allowed. */
const FORBIDDEN_CHARACTER = /[—―|]/u;
const FORBIDDEN_PUNCTUATION = new RegExp(String.raw`\s*${FORBIDDEN_CHARACTER.source}\s*`, 'gu');
/**
 * A year: 20 and two more digits, not inside a longer Latin word or number. A count such as "2000+ engineers", a share
 * ("2025%"), a price ("$2025") or a decimal is not a year. A comma before it is fine: a thousands group has three
 * digits, so "March 15–18,2026" is a year and no grouped number is. A CJK suffix or particle after it ("2026年") is too.
 * In copy, a quantifier before it ("Over 2025 attendees") or a counter after it ("2000人") makes it a count instead, as
 * does a counted noun after a number below the earliest edition ("Join 2000 engineers"): see {@link isCount}.
 */
const YEAR = /(?<![\p{Script=Latin}\p{N}$.])20\d{2}(?![\p{Script=Latin}\p{N}+%])/gu;
const LINUX_FOUNDATION = /(?<![\p{L}\p{N}])linux\s+foundation(?![\p{L}\p{N}])/iu;

/** `term` as a whole word or phrase, ignoring case. */
function holdsTerm(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

/**
 * Whether the 20xx `number` at `index` in `line` counts something rather than naming a year. A quantifier before it or a
 * CJK counter after it is enough. A counted noun after it ("2000 engineers") is only enough below
 * {@link GOOGLE_COPY_COUNT_NOUN_BELOW_YEAR}, so "Meet 2026 Speakers" and "KubeCon 2016 Speakers" stay stale editions.
 */
function isCount(line: string, index: number, number: string): boolean {
  const before = line.slice(0, index);
  const after = line.slice(index + number.length);
  if (GOOGLE_COPY_COUNT_CUE_BEFORE.test(before) || GOOGLE_COPY_COUNT_COUNTER_AFTER.test(after)) return true;
  return Number(number) < GOOGLE_COPY_COUNT_NOUN_BELOW_YEAR && GOOGLE_COPY_COUNT_NOUN_AFTER.test(after);
}

/** Every year the event's name and dates hold, so an edition that runs over New Year owns both years; empty when none. */
export function googleCopyEventYears(event: Partial<GoogleBriefEventFacts>): string[] {
  const years = [event.name, event.dates].flatMap((source) => (typeof source === 'string' ? (source.match(YEAR) ?? []) : []));
  return [...new Set(years)];
}

/**
 * `line` NFC-normalized, so an accented character pasted in decomposed form counts once toward a limit, with each em
 * dash, horizontal bar or pipe replaced by a comma, and no comma left at either end.
 */
export function repairGoogleCopyPunctuation(line: string): string {
  return line
    .normalize('NFC')
    .replace(FORBIDDEN_PUNCTUATION, ', ')
    .replace(/^[\s,]+|[\s,]+$/gu, '');
}

/** Every hard-fail rule `line` breaks for this event, in the order the reviewer lists them; empty when it breaks none. */
export function googleCopyRuleBreaks(line: string, event: Partial<GoogleBriefEventFacts>): GoogleCopyRuleBreak[] {
  const breaks: GoogleCopyRuleBreak[] = [];
  const name = typeof event.name === 'string' ? event.name : '';
  const city = typeof event.city === 'string' ? event.city : '';

  const urgency = GOOGLE_COPY_URGENCY_PATTERNS.map((pattern) => pattern.exec(line)?.[0]).find((match) => match !== undefined);
  if (urgency) breaks.push({ rule: 'urgency', match: urgency });

  const scholarship = GOOGLE_COPY_SCHOLARSHIP_PATTERNS.map((pattern) => pattern.exec(line)?.[0]).find((match) => match !== undefined);
  if (scholarship) breaks.push({ rule: 'scholarship', match: scholarship });

  // Another event: a name the event's own name does not hold, or a city other than its own. A city is judged only
  // when the event's city is known, so its own city is never taken for another event's.
  const otherName = name.trim() === '' ? undefined : GOOGLE_COPY_KNOWN_EVENT_NAMES.find((term) => !holdsTerm(name, term) && holdsTerm(line, term));
  const otherCity =
    city.trim() === '' ? undefined : GOOGLE_COPY_KNOWN_EVENT_CITIES.find((term) => !holdsTerm(city, term) && !holdsTerm(name, term) && holdsTerm(line, term));
  const otherEvent = otherName ?? otherCity;
  if (otherEvent) breaks.push({ rule: 'other-event', match: otherEvent });

  const eventYears = googleCopyEventYears(event);
  const otherYear =
    eventYears.length === 0
      ? undefined
      : [...line.matchAll(YEAR)].find((found) => !eventYears.includes(found[0]) && !isCount(line, found.index, found[0]))?.[0];
  if (otherYear) breaks.push({ rule: 'other-year', match: otherYear });

  const punctuation = FORBIDDEN_CHARACTER.exec(line)?.[0];
  if (punctuation) breaks.push({ rule: 'punctuation', match: punctuation });

  // A project's event, unless the Linux Foundation presents it: Open Nexus India holds "KubeCon" among its summits (#7079).
  const projectEvent =
    GOOGLE_COPY_PROJECT_EVENT_NAMES.some((term) => holdsTerm(name, term)) && !GOOGLE_COPY_LINUX_FOUNDATION_EVENT_NAMES.some((term) => holdsTerm(name, term));
  const parent = projectEvent ? LINUX_FOUNDATION.exec(line)?.[0] : undefined;
  if (parent) breaks.push({ rule: 'parent-org', match: parent });

  return breaks;
}

/**
 * `lines` held to the hard-fail rules: each string is repaired ({@link repairGoogleCopyPunctuation}), and one that
 * still breaks a rule is dropped, however few lines that leaves. Copy that breaks one of these rules must never be
 * written to Google Ads, and the Implement tab already asks for more lines before Create when an ad has too few.
 * Anything that is not a string is passed through for the fitting that follows to drop.
 */
export function holdGoogleLinesToCopyRules(lines: readonly unknown[], event: Partial<GoogleBriefEventFacts>): unknown[] {
  return lines
    .map((line) => (typeof line === 'string' ? repairGoogleCopyPunctuation(line) : line))
    .filter((line) => typeof line !== 'string' || (line !== '' && googleCopyRuleBreaks(line, event).length === 0));
}

/**
 * The call to action for an event brief's Demand Gen and Display ads (#7079): the reviewer's rules ask for a
 * registration-oriented button, not a generic "Learn More". One of {@link GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION}
 * is kept as written; anything else becomes the first of them.
 */
export function googleEventCallToAction(value: unknown): string {
  return GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION.find((option) => option === value) ?? GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION[0];
}

/**
 * The calls to action the Plan tab offers for a brief's Demand Gen and Display copy (#7378), and where the saved one
 * stands among them. An event brief offers {@link GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION}, the registration buttons
 * its generator writes; any other brief offers {@link GOOGLE_SHARED_CALLS_TO_ACTION}, the ones both ads accept. "None"
 * (Google chooses the button) comes first, as the Implement tab's own field allows.
 *
 * A saved value is matched without regard to case or surrounding space, as the Implement tab's seed matches it, so
 * "learn more" selects "Learn More". One that matches nothing (the generator's old "Register Now") is kept as an
 * option of its own and reported as `unlisted`, so the operator sees it and picks a listed one instead of it
 * vanishing. `acceptedByGoogle` then says whether the Implement tab still seeds it on some ad, by each matcher it seeds
 * with: the Display and Demand Gen image lists (`listedCallToAction`, case-insensitive) and the Demand Gen video list
 * ({@link googleDemandGenVideoCallToAction}, which also reads "LEARN_MORE" or "Watch Now"). So an event brief's
 * "Learn More" is off this list but still used, and "Register Now" is used nowhere.
 */
export function googleBriefCallToActionChoices(value: unknown, eventBrief: boolean): GoogleBriefCallToActionChoices {
  const listed: GoogleCreativeFieldOption[] = eventBrief
    ? GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION.map((option) => ({ value: option, label: option }))
    : GOOGLE_SHARED_CALLS_TO_ACTION.map((option) => ({ value: option.value, label: option.label }));
  const none: GoogleCreativeFieldOption = { value: '', label: 'None (Google chooses)' };
  const saved = typeof value === 'string' ? googleAdsTrimSpace(value) : '';
  if (saved === '') return { selected: '', options: [none, ...listed], unlisted: false, acceptedByGoogle: true };
  const same = (option: GoogleCreativeFieldOption): boolean => option.value.toLowerCase() === saved.toLowerCase();
  const match = listed.find(same);
  if (match) return { selected: match.value, options: [none, ...listed], unlisted: false, acceptedByGoogle: true };
  return {
    selected: saved,
    options: [none, { value: saved, label: `${saved} (not on the list)` }, ...listed],
    unlisted: true,
    acceptedByGoogle:
      GOOGLE_DISPLAY_CALLS_TO_ACTION.some(same) || GOOGLE_DEMAND_GEN_IMAGE_CALLS_TO_ACTION.some(same) || googleDemandGenVideoCallToAction(saved) !== '',
  };
}
