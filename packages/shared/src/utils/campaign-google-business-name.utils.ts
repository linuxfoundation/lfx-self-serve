// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_BUSINESS_NAME_EVENT_FOUNDATIONS,
  GOOGLE_BUSINESS_NAME_BY_FOUNDATION,
  GOOGLE_COPY_LINUX_FOUNDATION_EVENT_NAMES,
} from '../constants/campaign.constants';
import { LF_FOUNDATION_ROOT_SLUG } from '../constants/persona.constants';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The business name of the foundation presenting an event (#7401), such as `CNCF` for a KubeCon and `Linux Foundation`
 * for an Open Source Summit: read from the event's name first, then from the slug of the foundation the brief was
 * planned under. Empty when neither names one the table knows.
 */
export function googleFoundationBusinessName(eventName: unknown, foundationSlug: unknown): string {
  const name = typeof eventName === 'string' ? eventName : '';
  // An event the Linux Foundation presents can carry a project's name (Open Nexus India features KubeCon), and its
  // business name is still "Linux Foundation" (#7079).
  const lfEvent = GOOGLE_COPY_LINUX_FOUNDATION_EVENT_NAMES.some((term) => name.toLowerCase().includes(term.toLowerCase()));
  const fromEvent = lfEvent ? LF_FOUNDATION_ROOT_SLUG : GOOGLE_BUSINESS_NAME_EVENT_FOUNDATIONS.find((entry) => entry.pattern.test(name))?.slug;
  const slug = fromEvent ?? (typeof foundationSlug === 'string' ? foundationSlug.trim().toLowerCase() : '');
  return GOOGLE_BUSINESS_NAME_BY_FOUNDATION[slug] ?? '';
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
 * The business names the Implement tab tries for a Google ad, in order (#7401): the Demand Gen block's, then the Search
 * block's, which the brief generator writes from the event's foundation on a Search-only plan. The caller fits each to
 * its field and takes the first that fits, so a Demand Gen name too wide for the field falls through to the Search one.
 */
export function googleBriefBusinessNames(demandGen: Record<string, unknown> | undefined, search: Record<string, unknown> | undefined): unknown[] {
  return [demandGen?.['business_name'], search?.['business_name']];
}
