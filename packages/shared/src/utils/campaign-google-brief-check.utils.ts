// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { googleAdsToLower, googleAdsTrimSpace } from '../constants/campaign.constants';
import { GoogleBriefEventFacts, GoogleDescriptionFitOptions, GoogleEventDayRange, GoogleShortDescriptionCut } from '../interfaces/campaign.interface';
import { fitAdCopyToWidth, trimDanglingTail } from './campaign-ad-copy.utils';
import { holdGoogleLinesToCopyRules } from './campaign-google-copy-rules.utils';

/**
 * The checks the brief generator runs on its own Google copy before anyone sees it (#6679, Google Ads
 * reviewer round 2: B2, B3 and B10).
 *
 * The prompt asks for whole sentences, the event's name in Demand Gen headlines and the event's own
 * dates, but the model does not always comply, and #6518 showed that prompt wording alone changed
 * nothing in 15 of 15 briefs. These helpers check the output instead. They are pure and work on plain
 * strings, so the BFF's `truncateAdCopy` applies them and they are tested without it.
 */

/**
 * The checks' facts from an event record of either shape: the scraped one (`country_code`) or the saved
 * brief's (`countryCode`). Anything that is not a string becomes '', so a malformed request body cannot
 * make a check throw and take the rest of the copy fitting down with it.
 */
export function googleBriefEventFacts(details: unknown): GoogleBriefEventFacts {
  const record = details !== null && typeof details === 'object' ? (details as Record<string, unknown>) : {};
  const text = (...keys: string[]): string => {
    for (const key of keys) {
      if (typeof record[key] === 'string') return record[key] as string;
    }
    return '';
  };
  return { name: text('name'), dates: text('dates'), city: text('city'), countryCode: text('countryCode', 'country_code') };
}

type CharWidth = (char: string) => number;

/** A sentence end: `.`, `!` or `?` followed by a space or the end of the line, or a CJK `。！？` anywhere (no space follows those). */
const SENTENCE_END = /[.!?](?=\s|$)|[。！？]/gu;

/**
 * Words a full stop follows without ending a sentence ("Dec. 3", "vs. Docker"), and dotted letters
 * ("e.g.", "U.S.", "a.m."). A dotted abbreviation can end a sentence too, but reading it as one would
 * cut "Meet the community in the U.S. this fall" back to "…in the U.S.", so it is never a cut point.
 */
const ABBREVIATION = /^(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|vs|etc|inc|st|dr|mr|ms|no|(?:\p{L}\.)+\p{L})$/iu;

/** Whether the full stop at `index` closes an abbreviation: the word right before it is one. */
function closesAbbreviation(text: string, index: number): boolean {
  return ABBREVIATION.test(text.slice(0, index).split(/\s/u).pop() ?? '');
}

/**
 * {@link closesAbbreviation} for splitting a whole line into sentences, where nothing has been cut away: a month's
 * full stop ends the sentence only before a capital letter or the end of the line, so "Doors open 27 Aug. Meet the
 * maintainers." holds two sentences while "Aug. 27" and "from Mar. through June" hold one (#6732). Description fitting
 * keeps the plain rule, because a cut can remove the day after "Aug." and "the Aug. summit" must not end there.
 */
function closesAbbreviationInLine(text: string, index: number): boolean {
  if (!closesAbbreviation(text, index)) return false;
  const word = text.slice(0, index).split(/\s/u).pop() ?? '';
  return monthNumber(word) === 0 || !/^(?:\s\p{Lu}|\s*$)/u.test(text.slice(index + 1));
}

/**
 * Fit a Google DESCRIPTION within `maxWidth`, and when it has to be cut, cut it back to its last whole
 * sentence (B2).
 *
 * {@link fitAdCopyToWidth} cuts at the last whole word, so a description that runs past its limit
 * keeps the first word of the next sentence: "…learn cutting-edge tech. August", "…Network with
 * experts. Register". When the cut line holds a complete sentence with more after it, everything
 * after that sentence goes. A line with no sentence end before the cut (one long sentence) keeps the
 * word cut, since there is no whole sentence to fall back to. A line that already fits is unchanged.
 */
export function fitGoogleDescription(text: string, maxWidth: number, charWidth?: CharWidth): string {
  return fitDescription(text, maxWidth, charWidth).text;
}

/**
 * The short description a brief offers a Performance Max creative (#5494), found without cutting a line mid-phrase (#6850).
 *
 * Performance Max needs one description of `maxWidth` or less, and the model does not always write one. The lines are tried
 * Demand Gen first, then Search (#7143: the copy rules want all four Search lines full length, and Demand Gen has five), each
 * list shortest first, and the first one whose last whole sentence within `maxWidth`
 * is not empty is cut back to that sentence. `null` when either list already holds a short line, or when no line has a
 * whole sentence that fits: a cut at a word ("…community in Barcelona, March") would also ship in the Search or Demand
 * Gen ad, so the copy stays as written and the Implement tab's Performance Max check asks for a short line instead.
 * Lines are measured and cut trimmed (Go `TrimSpace`); a blank line or one that is not a string is skipped.
 */
export function googleShortDescriptionCut(
  search: readonly unknown[],
  demandGen: readonly unknown[],
  maxWidth: number,
  charWidth?: CharWidth
): GoogleShortDescriptionCut | null {
  const widthOf = (text: string): number => (charWidth ? Array.from(text).reduce((sum, char) => sum + charWidth(char), 0) : text.length);
  const lists = [
    { list: 'demandGen' as const, lines: demandGen },
    { list: 'search' as const, lines: search },
  ].map(({ list, lines }) => ({
    list,
    lines: lines.map((line, index) => ({ index, text: typeof line === 'string' ? googleAdsTrimSpace(line) : '' })).filter((line) => line.text !== ''),
  }));
  if (lists.some(({ lines }) => lines.some((line) => widthOf(line.text) <= maxWidth))) return null;

  for (const { list, lines } of lists) {
    for (const line of [...lines].sort((a, b) => widthOf(a.text) - widthOf(b.text))) {
      const cut = fitDescription(line.text, maxWidth, charWidth);
      if (!cut.wordCut && googleAdsTrimSpace(cut.text) !== '') return { list, index: line.index, text: cut.text };
    }
  }
  return null;
}

/**
 * The Google descriptions an ad keeps: each fitted within `maxWidth` as {@link fitGoogleDescription} fits it, then chosen
 * so the ad keeps `minLines` while dropping what reads badly (B2 and B10, #6794).
 *
 * Every line is fitted FIRST and judged as it would reach Google, so a date past the cut cannot condemn a line and a
 * cut that turns "Aug 25 and 30 sessions" into "Aug 25 and 30" is checked as written. Then, in order of preference:
 *
 * 1. a whole line whose dates are the event's: always kept;
 * 2. a whole line naming a day the event does not run on, with that date taken out ({@link withoutDates});
 * 3. a line the fit could only cut mid-sentence ("…with hands-on sessions and expert");
 * 4. such a cut line with its wrong date taken out.
 *
 * A wrong date is found in the fitted line, but taken out of the whole one, which is then fitted again: the date no
 * longer uses up width, so the words that fit once it is gone are kept rather than a line ending on "for" or "with".
 * When the refit makes a wrong date again (a cut that ends "Aug 25 and 30 sessions" at 30), that date is taken out too.
 *
 * Lines from 2 to 4 are added, earliest first, only while the ad has fewer than `minLines`. Only a distinct, non-blank
 * line counts toward that, distinct under campaign-service's key (Go `TrimSpace`, then lower case), as the Implement tab
 * drops a repeat before the request. Each line is first folded and trimmed as the Implement tab folds it (a whitespace
 * run holding a line break becomes one space, then JS `trim()`), so "Register\nnow." repeats "Register now." here as
 * it does there. Anything that is not a string, and a blank line, is dropped. Order is kept.
 */
export function fitGoogleDescriptions(lines: readonly unknown[], options: GoogleDescriptionFitOptions): string[] {
  const { maxWidth, minLines, charWidth, eventDays = null } = options;
  const candidates = lines
    .filter((line): line is string => typeof line === 'string')
    .map(foldLineBreaks)
    .map((line) => {
      const fitted = fitDescription(line, maxWidth, charWidth);
      if (eventDays === null || !hasDateOutsideEvent(fitted.text, eventDays)) return { ...fitted, offDate: false };
      const refitted = fitDescription(withoutDates(line, eventDays), maxWidth, charWidth);
      // The refit can make the same wrong date again: "Aug 25 and 30 sessions" reads as a count until a cut ends it at 30.
      // Taking it out of a cut line can leave the cut's lead-in ("for", "with") at the end, so the fit's tail trim runs again.
      const text = hasDateOutsideEvent(refitted.text, eventDays) ? trimDanglingTail(withoutDates(refitted.text, eventDays)) : refitted.text;
      return { text, wordCut: refitted.wordCut, offDate: true };
    })
    .filter((line) => googleAdsTrimSpace(line.text) !== '')
    .map((line, index) => ({ index, text: line.text, rank: (line.wordCut ? 2 : 0) + (line.offDate ? 1 : 0) }));
  const keyOf = (text: string): string => googleAdsToLower(googleAdsTrimSpace(text));
  const kept = candidates.filter((line) => line.rank === 0);
  const keys = new Set(kept.map((line) => keyOf(line.text)));
  for (const rank of [1, 2, 3]) {
    for (const line of candidates) {
      if (keys.size >= minLines) break;
      const key = keyOf(line.text);
      if (line.rank !== rank || key === '' || keys.has(key)) continue;
      keys.add(key);
      kept.push(line);
    }
  }
  return kept.sort((a, b) => a.index - b.index).map((line) => line.text);
}

/**
 * The Implement tab's fold (`implementation-tab.component.ts`, the Google creative seed): each whitespace run holding a
 * line break becomes one space, then JS `trim()`. A callback on each run rather than one pattern spanning the break, whose
 * optional space prefix would overlap the break class and backtrack quadratically on a long run of spaces.
 */
function foldLineBreaks(line: string): string {
  return line.replace(/\s+/gu, (run) => (/[\r\n]/u.test(run) ? ' ' : run)).trim();
}

/**
 * {@link fitGoogleDescription}'s cut, and whether it could only cut at a word (no whole sentence to fall back to), for
 * copy other than Google's: the LinkedIn, Meta and Reddit variant check (#6860) cuts their copy the same way.
 */
export function fitCopyToSentence(text: string, maxWidth: number, charWidth?: CharWidth): { text: string; wordCut: boolean } {
  return fitDescription(text, maxWidth, charWidth);
}

/** {@link fitGoogleDescription}'s cut, and whether it could only cut at a word (no whole sentence to fall back to). */
function fitDescription(text: string, maxWidth: number, charWidth?: CharWidth): { text: string; wordCut: boolean } {
  const fitted = fitAdCopyToWidth(text, maxWidth, charWidth);
  if (fitted === text) return { text, wordCut: false };
  let end = -1;
  for (const match of fitted.matchAll(SENTENCE_END)) {
    const index = match.index ?? -1;
    if (match[0] === '.' && closesAbbreviation(fitted, index)) continue;
    end = index;
  }
  if (end < 0) return { text: fitted, wordCut: true };
  if (end === fitted.length - 1) return { text: fitted, wordCut: false };
  return { text: fitted.slice(0, end + 1).trim(), wordCut: false };
}

const MONTHS: readonly (readonly [RegExp, number])[] = [
  [/^jan(?:uary)?$/u, 1],
  [/^feb(?:ruary)?$/u, 2],
  [/^mar(?:ch)?$/u, 3],
  [/^apr(?:il)?$/u, 4],
  [/^may$/u, 5],
  [/^june?$/u, 6],
  [/^july?$/u, 7],
  [/^aug(?:ust)?$/u, 8],
  [/^sep(?:t(?:ember)?)?$/u, 9],
  [/^oct(?:ober)?$/u, 10],
  [/^nov(?:ember)?$/u, 11],
  [/^dec(?:ember)?$/u, 12],
];

const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const DAY = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
/** The joins of a range sharing the month: "-26", " – 26", " to 26", " through 26". */
const RANGE_JOIN = String.raw`\s?[-–—]\s?|\s(?:to|through|thru)\s`;
/**
 * What may follow the second day of " and 26" or " & 26" after a month and day (#6732): the end of the
 * line, punctuation (CJK sentence ends included, and a dash or pipe after a space, so a glued "26-hour" stays a
 * count), a year or a word that carries on a
 * date ("in", "at", "to"). Anything else makes the
 * number a count ("Aug 25 and 30 sessions") or the start of another date ("Aug 25 and 26 September"),
 * so "August 25 and 26" reads both days while those read the first day alone.
 */
const PAIR_END = String.raw`(?=$|[,.!?;:)。！？|]|\s[-–—|]|\s(?:(?:19|20)\d{2}|in|at|on|for|with|from|to)\b)`;
/** A year after the date (", 2026", " 2026"), taken out with it. */
const YEAR_TAIL = String.raw`(?:,?\s(?:19|20)\d{2}\b)?`;
/**
 * A range after the second day of an "and" pair, "Aug 25 and 27-28" or "Aug 25 and 27 – 29" (#6739): a dash, glued or
 * spaced, only when a day follows it, so a glued compound such as "26-hour" stays a count and "27 - Yokohama" ends the
 * pair at 27.
 */
const PAIR_RANGE_END = String.raw`(?:\s?[-–—]\s?${DAY})?`;
/** "Aug 27", "August 25-26", "Aug. 25 – 27", "Aug 25 to 26, 2026", "Aug 25 and 27-28". */
const MONTH_DAY = new RegExp(
  String.raw`\b${MONTH}\s${DAY}(?:(?:${RANGE_JOIN})${DAY}|\s(?:and|&)\s${DAY}${PAIR_RANGE_END}${PAIR_END})?(?!\d|:\d)${YEAR_TAIL}`,
  'giu'
);
/** The month and first day of a {@link MONTH_DAY} match alone, read where that match starts. */
const MONTH_DAY_HEAD = new RegExp(String.raw`${MONTH}\s${DAY}`, 'iuy');
/**
 * "27 Aug", "25–26 August", "25th of August", "25 to 26 August 2026", "25 and 26 August". With match
 * indices (`d`), so a match that overlaps a month-first one can still yield its own last day.
 */
const DAY_MONTH = new RegExp(String.raw`\b${DAY}(?:(?:${RANGE_JOIN}|\s(?:and|&)\s)${DAY})?\s(?:of\s)?${MONTH}\b${YEAR_TAIL}`, 'dgiu');

/** One date a line or the event's dates mention: a month and a first and last day. */
interface DateMention {
  month: number;
  first: number;
  last: number;
  /** Where the mention sits in the text, for removing it. */
  index: number;
  length: number;
}

function monthNumber(token: string): number {
  const word = token.toLowerCase().replace(/\.$/u, '');
  return MONTHS.find(([pattern]) => pattern.test(word))?.[1] ?? 0;
}

function validDay(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

/** Every month-and-day mention in `text`, in the order they appear. */
function dateMentions(text: string): DateMention[] {
  const mentions: DateMention[] = [];
  // The patterns allow one space between their parts, so callers pass text with its spacing collapsed.
  for (const match of text.matchAll(MONTH_DAY)) {
    const month = monthNumber(match[1]);
    const first = Number(match[2]);
    const index = match.index ?? 0;
    // An "and" pair's own range ends on its last day (#6739), but only a day at or after the pair's day: "Aug 25 and
    // 27 – 32" or "Aug 25 and 27 – 26" still reads the 27th rather than dropping it.
    const pairEnd = match[5] === undefined ? Number.NaN : Number(match[5]);
    const tail = match[3] ?? (validDay(pairEnd) && pairEnd >= Number(match[4]) ? match[5] : match[4]);
    let last = tail === undefined ? first : Number(tail);
    let length = match[0].length;
    // A range within one month runs upwards, so a smaller number after it is a count, not a last day
    // ("Aug 25 and 2 days of labs"), and a number past 31 is never a day; either way the mention is
    // the first day alone, so that day is still checked (#6732).
    if (last < first || !validDay(last)) {
      MONTH_DAY_HEAD.lastIndex = index;
      last = first;
      length = MONTH_DAY_HEAD.exec(text)?.[0].length ?? length;
    }
    if (month && validDay(first) && validDay(last)) mentions.push({ month, first, last, index, length });
  }
  for (const match of text.matchAll(DAY_MONTH)) {
    const month = monthNumber(match[3]);
    let first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    let index = match.index ?? 0;
    let length = match[0].length;
    const end = index + length;
    const inside = (at: number): boolean => mentions.some((m) => at >= m.index && at < m.index + m.length);
    if (inside(index)) {
      // The first day belongs to a month-first date. Its last day, with the month after it, is a date
      // of its own: "Aug 25 and 26 September" mentions September 26 too (#6732).
      // "may" and "march" in lower case are verbs here ("Aug 25 and 26 may sell out"); every other month, and
      // those two capitalised, is a date ("Aug 25 and 26 september").
      const tailAt = match.indices?.[2]?.[0];
      if (tailAt === undefined || inside(tailAt) || /^(?:may|march)$/u.test(match[3])) continue;
      first = last;
      index = tailAt;
      length = end - tailAt;
    } else if (last < first) {
      // As month-first: "25 and 2 August" cannot be a range, so it reads the day next to the month.
      first = last;
    }
    if (month && validDay(first) && validDay(last)) mentions.push({ month, first, last, index, length });
  }
  return mentions.sort((a, b) => a.index - b.index);
}

/** A month-and-day key; in a range over New Year, the first half of the year sorts after December. */
function dayKey(month: number, day: number, wraps: boolean): number {
  return month * 100 + day + (wraps && month < 7 ? 1200 : 0);
}

/**
 * Read the event's earliest and latest day from its human-readable dates ("August 25–26, 2026", "25-26
 * August 2026", "Sep 30 – Oct 2, 2026", "June 23–25 (co-located events June 22)"). The year is not
 * read: ad copy rarely carries one, and a wrong year is not what B10 saw. An event never runs for half
 * a year, so days more than six months apart mean the range crosses New Year. Returns `null` when the
 * dates hold no month and day, as a course's "4 weeks" does, so no line is judged against a guess.
 */
export function parseGoogleEventDayRange(dates: string | null | undefined): GoogleEventDayRange | null {
  const mentions = dateMentions(typeof dates === 'string' ? collapseSpace(dates) : '');
  if (mentions.length === 0) return null;
  const keys = (wraps: boolean): number[] => mentions.flatMap((m) => [dayKey(m.month, m.first, wraps), dayKey(m.month, m.last, wraps)]);
  const plain = keys(false);
  const wraps = Math.max(...plain) - Math.min(...plain) > 600;
  const all = keys(wraps);
  return { start: Math.min(...all), end: Math.max(...all), wraps };
}

function insideRange(month: number, day: number, range: GoogleEventDayRange): boolean {
  const key = dayKey(month, day, range.wraps);
  return key >= range.start && key <= range.end;
}

/** Whether `line` names a month and day the event does not run on (B10: "…Aug 27" for August 25–26). */
export function hasDateOutsideEvent(line: string, range: GoogleEventDayRange): boolean {
  return dateMentions(collapseSpace(line)).some((m) => !insideRange(m.month, m.first, range) || !insideRange(m.month, m.last, range));
}

/** Every run of whitespace as one space, trimmed; the date and name patterns expect it. */
function collapseSpace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * A word that leads into a date and goes with it ("on Aug 27", "before Jul 15", the "to" of "from Aug
 * 27 to Aug 28"), so removing the date does not leave "Join us to in Japan." behind (#6732).
 */
const DATE_LEAD_IN = /(?:^| )(?:on|in|at|from|this|until|till|by|before|after|through|thru|to)$/iu;

/**
 * A word a date completes, so the sentence says nothing once the date is gone ("Early bird ends Jul 15",
 * "Doors open Aug 27"). A sentence with one of these before a wrong date is dropped whole, not repaired;
 * the line's other sentences stay.
 */
const DATE_IS_OBJECT = /(?:^| )(?:ends?|ending|closes?|closing|starts?|starting|begins?|opens?|expires?|due|is|are|deadline)$/iu;

/** Punctuation and space a removed date can leave at either end of a line. */
const EDGE_JOIN = new Set([' ', ',', ';', ':', '–', '—', '-']);

function trimJoins(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && EDGE_JOIN.has(text[start])) start += 1;
  while (end > start && EDGE_JOIN.has(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

/** `text` split after each sentence end ({@link SENTENCE_END}), skipping abbreviations; trimmed, none empty. */
function sentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const index = match.index ?? -1;
    if (match[0] === '.' && closesAbbreviationInLine(text, index)) continue;
    parts.push(text.slice(start, index + 1));
    start = index + 1;
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

/**
 * `line` with every month-and-day mention taken out, together with its year and the word that leads
 * into it: "Join us on Aug 27 to meet maintainers." becomes "Join us to meet maintainers.". It works
 * sentence by sentence, and only on a sentence that names a day the event does not run on: a sentence
 * whose point is the date ({@link DATE_IS_OBJECT}) goes whole, and the line's other sentences, those
 * with the event's own dates included, stay (#6732). `''` when nothing is left.
 */
function withoutDates(line: string, range: GoogleEventDayRange): string {
  return sentences(collapseSpace(line))
    .map((sentence) => (hasDateOutsideEvent(sentence, range) ? sentenceWithoutDates(sentence) : sentence))
    .filter((sentence) => sentence !== '')
    .join(' ');
}

/**
 * `line` with the dates the event does not run on taken out, as the Google check takes them out ({@link withoutDates}),
 * for the LinkedIn, Meta and Reddit variant check (#6860). `''` when nothing is left.
 */
export function withoutDatesOutsideEvent(line: string, range: GoogleEventDayRange): string {
  return withoutDates(line, range);
}

/** One sentence of {@link withoutDates}: `''` when the date is what it is about or nothing is left. */
function sentenceWithoutDates(sentence: string): string {
  let out = sentence;
  for (const mention of dateMentions(out).reverse()) {
    let before = out.slice(0, mention.index).trimEnd();
    if (DATE_IS_OBJECT.test(before)) return '';
    before = before.replace(DATE_LEAD_IN, '');
    out = `${before} ${out.slice(mention.index + mention.length).trimStart()}`;
  }
  out = collapseSpace(out).replace(/ ([,.!?;:])/gu, '$1');
  // The line's own closing punctuation stays, set aside so a comma or dash before it goes:
  // "Meet experts in Yokohama, Aug 27." becomes "Meet experts in Yokohama.".
  const closing = /[.!?。！？]+$/u.exec(out)?.[0] ?? '';
  out = trimJoins(out.slice(0, out.length - closing.length));
  return out === '' ? '' : `${out}${closing}`;
}

/**
 * Hold a list of Google lines to the event's dates (B10). A line that names a day the event does not
 * run on is dropped. When dropping every such line would leave fewer than `min` (the count Google
 * needs for that ad), the wrong date is taken out of the line instead, and the line is kept unless
 * nothing is left of it or it now repeats another line. Without readable event dates the list is
 * returned as it is.
 */
export function checkGoogleLinesAgainstEventDates(lines: readonly string[], range: GoogleEventDayRange | null, min: number): string[] {
  if (range === null) return [...lines];
  const good = lines.filter((line) => !hasDateOutsideEvent(line, range));
  if (good.length >= min || good.length === lines.length) return good;
  const repaired: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const kept = hasDateOutsideEvent(line, range) ? withoutDates(line, range) : line;
    const key = kept.toLowerCase();
    if (kept === '' || seen.has(key)) continue;
    seen.add(key);
    repaired.push(kept);
  }
  return repaired;
}

/** Lowercase words only, so "KubeCon + CloudNativeCon" and "kubecon cloudnativecon" compare equal. */
function words(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The patterns below run on a name whose spacing {@link collapseSpace} has made single. */
const YEAR_SUFFIX = / (?:19|20)\d{2}$/u;
/** "+", "|", a dash or a colon set off by spaces, a pipe however spaced, or a colon ending a word ("Featuring: AGNTSummit", #6821). */
const NAME_SEPARATOR = / [+|:–—-] | ?\| ?|: /u;
/** A joining word left at the end of a part of a name once the rest is split off ("Open Nexus India Featuring", #6821). */
const DANGLING_JOIN = / (?:featuring|feat\.?|ft\.?|with|and|&)$/iu;
/** Where an event runs, at the end of its name ("Open Source Summit North America"). */
const REGION_SUFFIX =
  / (?:North America|Latin America|South America|Europe|Asia(?: Pacific)?|APAC|EMEA|Japan|China|India|Korea|Africa|Middle East|Australia|Virtual)$/iu;

interface NameParts {
  full: string;
  noYear: string;
  /** The leading part, before any "+", "|", ":" or dash; the whole name without its year when there is none. */
  head: string;
  /** The leading part without a region at its end; `head` itself for a name with several parts. */
  base: string;
  /** The region the name ends in, or ''. */
  region: string;
  year: string;
}

/** Punctuation a removed joining word leaves at the end of a part ("Open Nexus India, featuring"). */
const TRAILING_PUNCTUATION = new Set([' ', '\t', '\n', ',', ';', ':', '.', '–', '—', '-']);

/**
 * `text` without {@link TRAILING_PUNCTUATION} at its end. A loop from the end rather than an end-anchored regex, which
 * retries from every start position and goes polynomial on a long run of those characters (CodeQL).
 */
function withoutTrailingPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING_PUNCTUATION.has(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

/**
 * `part` without the joining words at its end, which only lead into the part split off after them, and
 * without the punctuation that stood before them. A part with no joining word keeps its punctuation.
 */
function withoutDanglingJoin(part: string): string {
  let text = part;
  while (DANGLING_JOIN.test(text)) {
    text = withoutTrailingPunctuation(text.replace(DANGLING_JOIN, ''));
  }
  return text;
}

function nameParts(name: string): NameParts {
  const full = collapseSpace(name);
  const noYear = full.replace(YEAR_SUFFIX, '');
  const year = full.slice(noYear.length).trim();
  const segments = noYear
    .split(NAME_SEPARATOR)
    .map((part) => withoutDanglingJoin(part.trim()))
    .filter((part) => part !== '');
  const head = segments[0] && words(segments[0]).length >= 3 ? segments[0] : noYear;
  const region = REGION_SUFFIX.exec(noYear)?.[0].trim() ?? '';
  const base = segments.length > 1 || region === '' ? head : head.slice(0, head.length - region.length).trim();
  return { full, noYear, head, base: base === '' ? head : base, region, year };
}

/**
 * Whether a headline names the event (B3): it holds the leading part of the event's name, "KubeCon"
 * for "KubeCon + CloudNativeCon Europe 2027", "Open Source Summit India" for "Open Source Summit India
 * 2026", compared word for word and ignoring case and punctuation. A coined brand word or acronym that
 * starts the name is enough by itself: "Register now for ArgoCon" names "ArgoCon Europe 2027".
 */
export function googleHeadlineNamesEvent(line: string, name: string | null | undefined): boolean {
  if (typeof name !== 'string' || name.trim() === '') return false;
  const { head } = nameParts(name);
  const text = ` ${words(line)} `;
  const brand = head.split(' ')[0] ?? '';
  // A coined brand word ("KubeCon", "ArgoCon") or an acronym ("ONS") names the event on its own;
  // a plain first word ("Open" in "Open Source Summit India") does not, so the whole leading part is needed.
  if (/\p{Ll}\p{Lu}/u.test(brand) || /^\p{Lu}{3,}$/u.test(brand)) {
    if (text.includes(` ${words(brand)} `)) return true;
  }
  const key = words(head);
  return key !== '' && text.includes(` ${key} `);
}

/**
 * A headline that names the event within `maxWidth`, the longest form that fits: the full name, then
 * without its year, then the leading part with the region the name ends in ("KubeCon Europe 2027" for
 * "KubeCon + CloudNativeCon Europe 2027"), then the leading part alone ("Open Source Summit" for "Open
 * Source Summit North America"), then its leading words, at least three. `''` when none fits.
 */
export function googleEventNameHeadline(name: string | null | undefined, maxWidth: number, charWidth: CharWidth = (char) => char.length): string {
  if (typeof name !== 'string' || name.trim() === '') return '';
  const width = (text: string): number => [...text].reduce((sum, char) => sum + charWidth(char), 0);
  return eventNameForms(name).find((candidate) => width(candidate) <= maxWidth) ?? '';
}

/**
 * The forms of an event's name, longest first, as {@link googleEventNameHeadline} tries them: the full
 * name, without its year, the leading part with region and year, with the region, alone, then its
 * leading words down to three. Empty forms are left out.
 */
function eventNameForms(name: string): string[] {
  const { full, noYear, base, region: nameRegion, year } = nameParts(name);
  // A leading part that already ends in the region ("Open Nexus India Featuring: … India") gets it once (#6821).
  const region = nameRegion !== '' && !` ${base.toLowerCase()}`.endsWith(` ${nameRegion.toLowerCase()}`) ? nameRegion : '';
  const join = (...parts: string[]): string => parts.filter((part) => part !== '').join(' ');
  const leading = base.split(' ');
  const shorter = leading.slice(3).map((_word, dropped) => leading.slice(0, leading.length - 1 - dropped).join(' '));
  return [full, noYear, join(base, region, year), join(base, region), base, ...shorter].filter((form) => form !== '');
}

/**
 * Words that join a place and a date without saying anything ("Yokohama, August 25-26", "In Japan this
 * May"), including every range word the date parser reads ("Yokohama Aug 25 through 26", #6732).
 */
const FILLER_WORDS = new Set(['in', 'on', 'at', 'the', 'and', 'to', 'through', 'thru', 'from', 'of', 'this', 'th', 'st', 'nd', 'rd']);

/** A two-letter country code's English name, or `''`. */
export function countryName(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/u.test(code)) return '';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? '';
  } catch {
    return '';
  }
}

/**
 * Whether a headline says only where and when (B3: "Yokohama, August 25-26"): every word in it is the
 * event's city or country, a month, a number or a joining word. Such a headline tells someone who is
 * not searching for the event nothing about it.
 */
export function isPlaceAndDateOnlyHeadline(line: string, event: Partial<GoogleBriefEventFacts>): boolean {
  const place = new Set(
    words(`${event.city ?? ''} ${countryName(event.countryCode)}`)
      .split(' ')
      .filter((word) => word !== '')
  );
  const tokens = words(line)
    .split(' ')
    .filter((word) => word !== '');
  if (tokens.length === 0) return false;
  let meaningful = 0;
  for (const token of tokens) {
    if (place.has(token) || monthNumber(token) > 0 || /^\d+(?:st|nd|rd|th)?$/u.test(token)) {
      meaningful += 1;
      continue;
    }
    if (!FILLER_WORDS.has(token)) return false;
  }
  return meaningful > 0;
}

/**
 * Check a Demand Gen headline list (B3). Headlines that only give a place and a date are dropped.
 * When none of the rest names the event, a headline with its name ({@link googleEventNameHeadline}) is
 * put first; when the first headline that names it sits past `max`, that headline moves to the front
 * instead, so the cap does not cut it. The list is then filled up to `max` from the Search headlines that fit `maxWidth` and pass
 * the same place-and-date check, so the Implement tab, which pads a short Demand Gen list from the
 * Search headlines, finds nothing left to pad with. Never returns an empty list for a non-empty one:
 * with nothing that passes, the original list is kept.
 */
export function checkDemandGenHeadlines(
  headlines: readonly string[],
  searchHeadlines: readonly string[],
  event: Partial<GoogleBriefEventFacts>,
  limits: { max: number; maxWidth: number; charWidth?: CharWidth }
): string[] {
  const charWidth = limits.charWidth ?? ((char: string) => char.length);
  const width = (text: string): number => [...text].reduce((sum, char) => sum + charWidth(char), 0);
  const kept = headlines.filter((line) => !isPlaceAndDateOnlyHeadline(line, event));
  if (event.name) {
    // The shortened name this check would insert ("Open Source Summit" for "Open Source Summit North
    // America 2026") names the event too, so a list that already holds it gets no second copy (#6732).
    const named = googleEventNameHeadline(event.name, limits.maxWidth, charWidth);
    const namesEvent = (line: string): boolean =>
      googleHeadlineNamesEvent(line, event.name) || (named !== '' && ` ${words(line)} `.includes(` ${words(named)} `));
    const at = kept.findIndex(namesEvent);
    // A naming headline past the cap would be cut below, so it moves to the front instead (#6732).
    if (at >= limits.max) kept.unshift(...kept.splice(at, 1));
    else if (at < 0 && named !== '') kept.unshift(named);
  }
  const seen = new Set(kept.map((line) => line.toLowerCase()));
  for (const line of searchHeadlines) {
    if (kept.length >= limits.max) break;
    if (width(line) > limits.maxWidth || isPlaceAndDateOnlyHeadline(line, event) || seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    kept.push(line);
  }
  const result = kept.slice(0, limits.max);
  return result.length > 0 || headlines.length === 0 ? result : [...headlines];
}

/**
 * The headlines the Implement tab seeds a Demand Gen image ad or a display ad from: the Demand Gen ones,
 * then the Search ones, leaving out any that only give a place and a date (B3). The BFF already checks
 * the Demand Gen list ({@link checkDemandGenHeadlines}), but the seed pads it from Search, and a brief
 * saved before that check carries unchecked lines, so the seed holds both to the same rule.
 */
export function googleImageAdHeadlineSource(demandGen: readonly unknown[], search: readonly unknown[], event: Partial<GoogleBriefEventFacts>): unknown[] {
  return [...demandGen, ...search].filter((line) => typeof line !== 'string' || !isPlaceAndDateOnlyHeadline(line, event));
}

/**
 * The lines Performance Max's long headlines are seeded from (#7086): the brief's own long headlines first, written for
 * the 90-wide slot, then its Demand Gen headlines, which a brief saved before it wrote long headlines offers alone.
 * Width, repeats and the count are left to the caller, which fits and caps the list to the field.
 */
export function googlePerformanceMaxLongHeadlineSource(longHeadlines: readonly unknown[], demandGenHeadlines: readonly unknown[]): unknown[] {
  return [...longHeadlines, ...demandGenHeadlines];
}

/**
 * Long headlines for a display ad built from the event's own facts (#7041), the most complete first: "Join <event> in
 * <city>, <dates>", then without the city, then without the dates, then the name alone, then "Join" with each shorter
 * form of the name ({@link googleEventNameHeadline}'s forms), so a name too wide for the field still leaves a line that
 * fits. The Implement tab seeds the display ad's one long headline from these only when the brief's copy has none left
 * to give, because a display ad without one cannot be created. Each line is held to the ad copy rules
 * ({@link holdGoogleLinesToCopyRules}), and a city the event's name already holds is not repeated. Without an event name
 * there is nothing to say, so the list is empty. Width is left to the caller, which takes the first line that fits.
 */
export function googleDisplayLongHeadlineFallbacks(event: Partial<GoogleBriefEventFacts>): string[] {
  const name = googleAdsTrimSpace(event.name ?? '');
  if (name === '') return [];
  const nameHolds = (text: string): boolean => googleAdsToLower(name).includes(googleAdsToLower(text));
  const city = googleAdsTrimSpace(event.city ?? '');
  const place = city !== '' && !nameHolds(city) ? ` in ${city}` : '';
  const dates = googleAdsTrimSpace(event.dates ?? '');
  const lines = [
    place !== '' && dates !== '' ? `Join ${name}${place}, ${dates}` : '',
    dates !== '' ? `Join ${name}, ${dates}` : '',
    place !== '' ? `Join ${name}${place}` : '',
    ...eventNameForms(name).map((form) => `Join ${form}`),
  ];
  const unique = [...new Set(lines.filter((line) => line !== ''))];
  return holdGoogleLinesToCopyRules(unique, event).filter((line): line is string => typeof line === 'string');
}
