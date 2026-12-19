// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Meta ad review and rankings (lfx-v2-campaign-service#919). Kept apart from campaign.constants.ts, which the
// initial bundle imports, and not re-exported from the constants barrel (#7522): deep-import this file.

/**
 * How many reasons or issue summaries a Meta ad review badge names before it says how many more there are
 * (lfx-v2-campaign-service#919). Meta's are free text, often a sentence, so fewer than Reddit's tokens.
 */
export const META_AD_REVIEW_MAX_REASONS = 2;

/**
 * How many review reasons and delivery issues one ad's row in the Optimize Meta ads list names before it says how
 * many more there are (#919). Each takes its own line there, so it names more than the Monitor badge's one line.
 */
export const META_AD_ROW_MAX_REASONS = 3;

/** The text colour of a Meta ad ranking (#919) by tone; safelisted in tailwind.config.js, which does not scan shared. */
export const META_AD_RANKING_CLASSES = {
  above: 'text-green-700',
  average: 'text-gray-700',
  below: 'text-amber-700',
  none: 'text-gray-500',
} as const;

/** What to do about a Meta ad, by its review state (#919). Mirrors campaign-service's action items. */
export const META_AD_REVIEW_ACTIONS = {
  disapproved: "Edit the ad to meet Meta's advertising standards for the reason given and resubmit it, or request another review, in Meta Ads Manager.",
  inReview: "Wait for Meta's review, which usually completes within 24 hours; if it takes longer, check the ad in Meta Ads Manager.",
  issues: 'Open the ad in Meta Ads Manager and resolve the delivery issue it reports.',
} as const;

/** A Meta ranking Meta did not send (#919). */
export const META_AD_NOT_RANKED = 'Not ranked';

/**
 * Meta's ad relevance rankings in words (#919). Meta ranks an ad against ads competing for the same audience, and only
 * once it has enough impressions; any other token is shown in words, never hidden.
 */
export const META_AD_RANKING_LABELS: Record<string, string> = {
  ABOVE_AVERAGE: 'Above average',
  AVERAGE: 'Average',
  BELOW_AVERAGE_35: 'Below average (bottom 35%)',
  BELOW_AVERAGE_20: 'Below average (bottom 20%)',
  BELOW_AVERAGE_10: 'Below average (bottom 10%)',
  UNKNOWN: 'Not ranked yet',
};
