// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Wording shared by the Monitor's ad review badges on every platform that has one: LinkedIn (#874,
 * `campaign-linkedin-creative-review.utils`) and Reddit (#862, `campaign-reddit-ad-review.utils`).
 */

/** A platform's upper-case reason token in words: `MISLEADING_CLAIMS` reads "Misleading claims". */
export function adReviewReasonLabel(token: string): string {
  const words = token.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "1 ad" or "N ads". */
export function adReviewAdsCount(n: number): string {
  return n === 1 ? '1 ad' : `${n} ads`;
}
