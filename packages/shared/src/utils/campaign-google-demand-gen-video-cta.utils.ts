// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION, googleAdsToLower, googleAdsTrimSpace } from '../constants/campaign.constants';

// A leaf module (#7388): the copy rules and the video seed both read this matcher, and the seed's own imports lead back
// to the copy rules, so it imports nothing from either.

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
