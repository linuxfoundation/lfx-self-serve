// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION, googleAdsToLower, googleAdsTrimSpace } from '../constants/campaign.constants';
import { GoogleBriefEventFacts, GoogleDemandGenVideoSeedSource } from '../interfaces/campaign.interface';
import { googleDisplayLongHeadlineFallbacks, googleImageAdHeadlineSource, googlePerformanceMaxLongHeadlineSource } from './campaign-google-brief-check.utils';

/**
 * The brief's call to action as the Demand Gen video ad sends it (#7092): the value from
 * {@link GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION} whose value or label matches it, ignoring case and treating spaces,
 * underscores and hyphens alike, so "Learn More", "learn-more" and "LEARN_MORE" all give `LEARN_MORE`. Anything off
 * the list, such as the generator's "Register" that Google refused, gives '' and the field stays on none.
 */
export function googleDemandGenVideoCallToAction(value: unknown): string {
  if (typeof value !== 'string') return '';
  const key = (text: string): string => googleAdsToLower(googleAdsTrimSpace(text)).replace(/[\s_-]+/g, ' ');
  const wanted = key(value);
  if (wanted === '') return '';
  return GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION.find((option) => key(option.value) === wanted || key(option.label) === wanted)?.value ?? '';
}

/**
 * The lines the Implement tab fills a Demand Gen video ad from (#7092), from the brief's Demand Gen copy
 * (`google_display`) and its Search copy:
 *
 * - headlines: the image ad's source ({@link googleImageAdHeadlineSource}), Demand Gen then Search, place-and-date-only
 *   lines left out (B3). The video ad's headlines are 40 wide, so lines too wide for the image ad's 30 can fit here;
 * - long headlines: the brief's own long headlines, then its Demand Gen headlines as Performance Max takes them
 *   ({@link googlePerformanceMaxLongHeadlineSource}) without the place-and-date-only ones (#6732), then the lines the
 *   display ad builds from the event ({@link googleDisplayLongHeadlineFallbacks}), because the video ad needs one. Those
 *   are added only when the brief has headlines, long headlines or descriptions of its own;
 * - descriptions: Demand Gen, then Search;
 * - the Demand Gen business name, and its call to action when the video ad's list has it
 *   ({@link googleDemandGenVideoCallToAction}), both only beside such copy.
 */
export function googleDemandGenVideoSeedSource(
  demandGen: Record<string, unknown> | undefined,
  search: Record<string, unknown> | undefined,
  event: Partial<GoogleBriefEventFacts>
): GoogleDemandGenVideoSeedSource {
  const list = (copy: Record<string, unknown> | undefined, key: string): unknown[] => {
    const value = copy?.[key];
    return Array.isArray(value) ? value : [];
  };
  const headlines = googleImageAdHeadlineSource(list(demandGen, 'headlines'), list(search, 'headlines'), event);
  const longHeadlines = googlePerformanceMaxLongHeadlineSource(
    list(demandGen, 'long_headlines'),
    googleImageAdHeadlineSource(list(demandGen, 'headlines'), [], event)
  );
  const descriptions = [...list(demandGen, 'descriptions'), ...list(search, 'descriptions')];
  // The event's lines, the business name and the call to action only complete copy the brief has: alone, they would
  // fill an ad the operator cannot create without a YouTube video and a logo, where an empty video ad creates the
  // campaign without one.
  const hasCopy = headlines.length > 0 || longHeadlines.length > 0 || descriptions.length > 0;
  return {
    headlines,
    longHeadlines: hasCopy ? [...longHeadlines, ...googleDisplayLongHeadlineFallbacks(event)] : [],
    descriptions,
    businessName: hasCopy ? demandGen?.['business_name'] : undefined,
    callToAction: hasCopy ? googleDemandGenVideoCallToAction(demandGen?.['call_to_action']) : '',
  };
}
