// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { TagSeverity } from '../interfaces/components.interface';

// Meta ad review and rankings (lfx-v2-campaign-service#919).
// Deep-imported by convention, not re-exported from the constants barrel (historical; see package-architecture.md § "Shared files have no import-time side effects").

/**
 * How many reasons or issue summaries a Meta ad review badge names before it says how many more there are
 * (lfx-v2-campaign-service#919). Meta's are free text, often a sentence, so fewer than Reddit's tokens.
 */
export const META_AD_REVIEW_MAX_REASONS = 2;

/**
 * How many review reasons and delivery issues one ad's row in the Optimize Meta ads list, or one ad set's row (#7964),
 * names before it says how many more there are (#919). Each takes its own line there, so it names more than the Monitor badge's one line.
 */
export const META_AD_ROW_MAX_REASONS = 3;

/** What to do about a Meta ad, by its review state (#919). Mirrors campaign-service's action items. */
export const META_AD_REVIEW_ACTIONS = {
  disapproved: "Edit the ad to meet Meta's advertising standards for the reason given and resubmit it, or request another review, in Meta Ads Manager.",
  inReview: "Wait for Meta's review, which usually completes within 24 hours; if it takes longer, check the ad in Meta Ads Manager.",
  issues: 'Open the ad in Meta Ads Manager and resolve the delivery issue it reports.',
} as const;

/** A Meta ad set's learning phase in words (lfx-v2-campaign-service#993); any other status is shown in words, never hidden. */
export const META_AD_SET_LEARNING_PHASES: Readonly<Record<string, { label: string; severity: TagSeverity; detail: string }>> = {
  LEARNING: { label: 'Learning', severity: 'info', detail: 'Meta is still working out how best to deliver this ad set, so results may change.' },
  SUCCESS: { label: 'Learning complete', severity: 'success', detail: '' },
  FAIL: { label: 'Learning limited', severity: 'warn', detail: 'The ad set is not getting enough results to finish learning.' },
};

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
