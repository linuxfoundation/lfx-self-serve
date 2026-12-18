// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LF_FOUNDATION_ROOT_SLUG } from '../constants/persona.constants';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The short name a Google ad's business name falls back to, by the foundation's slug (#7401). A foundation missing here
 * has no fallback, and a name too wide for the field is then left empty for the operator to fill in.
 */
const GOOGLE_BUSINESS_NAME_FOUNDATION_SHORT_NAMES: Readonly<Record<string, string>> = {
  aaif: 'AAIF',
  cncf: 'CNCF',
  openssf: 'OpenSSF',
  pytorch: 'PyTorch',
  [LF_FOUNDATION_ROOT_SLUG]: 'Linux Foundation',
};

/**
 * Words in an event's name that say which foundation presents it, whatever foundation the brief was planned under: a
 * KubeCon planned under the Linux Foundation is still CNCF's.
 */
const GOOGLE_BUSINESS_NAME_EVENT_FOUNDATIONS: readonly { pattern: RegExp; slug: string }[] = [
  { pattern: /\b(?:kubecon|cloudnativecon|cncf)\b/i, slug: 'cncf' },
  { pattern: /\bpytorch\b/i, slug: 'pytorch' },
  { pattern: /\bopenssf\b/i, slug: 'openssf' },
];

/**
 * The short name of the foundation presenting an event (#7401), such as `CNCF` for a KubeCon: read from the event's
 * name first, then from the slug of the foundation the brief was planned under. Empty when neither names one this
 * table knows.
 */
export function googleFoundationShortName(eventName: unknown, foundationSlug: unknown): string {
  const name = typeof eventName === 'string' ? eventName : '';
  const fromEvent = GOOGLE_BUSINESS_NAME_EVENT_FOUNDATIONS.find((entry) => entry.pattern.test(name))?.slug;
  const slug = fromEvent ?? (typeof foundationSlug === 'string' ? foundationSlug.trim().toLowerCase() : '');
  return GOOGLE_BUSINESS_NAME_FOUNDATION_SHORT_NAMES[slug] ?? '';
}

/**
 * A Google ad's business name held to `maxWidth` in Google's display width (#7401): the name as written when it fits,
 * otherwise the foundation's short name when that fits, otherwise empty. An over-width name is never cut at a word:
 * "Cloud Native Computing Foundation" cut to "Cloud Native Computing" names no organization at all.
 */
export function googleBusinessNameWithin(name: unknown, shortName: string, maxWidth: number): string {
  const fits = (value: string): boolean => value !== '' && googleAdsTextWeight(value) <= maxWidth;
  const written = typeof name === 'string' ? name.trim() : '';
  if (fits(written)) return written;
  const short = shortName.trim();
  return fits(short) ? short : '';
}

/**
 * The business name the Implement tab seeds a Google ad with (#7401): the Demand Gen block's, and on a brief with no
 * Demand Gen name, the Search block's, which the brief generator writes from the event's foundation on a Search-only
 * plan. Undefined when neither block has one.
 */
export function googleBriefBusinessName(demandGen: Record<string, unknown> | undefined, search: Record<string, unknown> | undefined): string | undefined {
  return [demandGen?.['business_name'], search?.['business_name']].find((value): value is string => typeof value === 'string' && value.trim() !== '');
}
