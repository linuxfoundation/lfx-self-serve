// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Keyword history for the brief's keyword prompt (#6559)
// ---------------------------------------------------------------------------

/** How far back the brief looks for earlier campaigns of the same event series: about three annual editions. */
export const KEYWORD_HISTORY_LOOKBACK_YEARS = 3;

/**
 * How long the brief waits for the keyword history before generating keywords without it. The history only
 * improves the suggestions, so a slow warehouse must never hold up the brief.
 */
export const KEYWORD_HISTORY_DEADLINE_MS = 4000;

/** The most of an event name the series is read from; a series is a few words at its start. */
export const KEYWORD_HISTORY_EVENT_NAME_MAX_LENGTH = 300;

/**
 * An edition year in a keyword ("kubecon 2026"), which the keyword prompt rewrites to the brief's year, so two editions
 * of one keyword are one keyword. Written in the syntax Snowflake's REGEXP_REPLACE and JavaScript's RegExp share, so the
 * warehouse read and the ranking helpers merge exactly the same variants.
 */
export const KEYWORD_HISTORY_EDITION_YEAR_PATTERN = '(19|20)[0-9]{2}';

/** The most keyword rows the warehouse returns per pool: the most-clicked, and the most-shown (at most twice this in all). */
export const KEYWORD_HISTORY_MAX_ROWS = 500;

/** Below this many impressions a keyword has not run long enough to say whether it worked. */
export const KEYWORD_HISTORY_MIN_IMPRESSIONS = 100;

/** The fewest clicks for a keyword to count as proven. */
export const KEYWORD_HISTORY_MIN_CLICKS = 5;

/** The most proven keywords put in the prompt, so they cannot crowd out new ones from a 25-40 keyword answer. */
export const KEYWORD_HISTORY_MAX_PROVEN = 25;

/** The most low performers put in the prompt. */
export const KEYWORD_HISTORY_MAX_LOW_PERFORMERS = 10;

/** A low performer was shown at least this often, so its missing clicks are not bad luck. */
export const KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS = 1000;

/** A low performer's click-through rate is below this percentage. */
export const KEYWORD_HISTORY_LOW_PERFORMER_MAX_CTR = 0.1;

/** The longest keyword quoted back to the model; Google Ads keywords are at most 80 characters. */
export const KEYWORD_HISTORY_PROMPT_TERM_MAX_LENGTH = 80;

/** The shortest series name that is searched for: anything shorter matches unrelated campaign names. */
export const KEYWORD_HISTORY_SERIES_MIN_LENGTH = 4;

/** The longest series name kept; a longer one is cut at a word boundary. */
export const KEYWORD_HISTORY_SERIES_MAX_LENGTH = 60;

/**
 * Region words that name an edition rather than the series ("KubeCon + CloudNativeCon Europe"). Multi-word
 * regions come first so "North America" is removed before "America" could be.
 */
export const KEYWORD_HISTORY_REGION_WORDS: readonly string[] = [
  'North America',
  'Latin America',
  'South America',
  'Asia Pacific',
  'Middle East',
  'Hong Kong',
  'Europe',
  'China',
  'Japan',
  'India',
  'Korea',
  'Asia',
  'Africa',
  'Australia',
  'APAC',
  'EMEA',
  'LATAM',
  'NA',
  'EU',
  'Virtual',
  'Online',
  'Hybrid',
];

/** Words that cannot name a series on their own: a series made only of these matches every event campaign. */
export const KEYWORD_HISTORY_GENERIC_WORDS: ReadonlySet<string> = new Set([
  'the',
  'and',
  'of',
  'annual',
  'global',
  'conference',
  'summit',
  'event',
  'events',
  'day',
  'days',
  'forum',
  'meetup',
  'webinar',
  'workshop',
  'live',
  'edition',
]);

/**
 * The generic words that END a real series name ("Open Source Summit", "Kubernetes Community Days"), so they are
 * never trimmed from the end of one; the other generic words ("The", "Annual") are trimmed from either end.
 */
export const KEYWORD_HISTORY_SERIES_NOUNS: ReadonlySet<string> = new Set([
  'conference',
  'summit',
  'event',
  'events',
  'day',
  'days',
  'forum',
  'meetup',
  'webinar',
  'workshop',
]);
