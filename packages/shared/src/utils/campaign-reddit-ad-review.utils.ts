// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_AD_REVIEW_MAX_REASONS } from '../constants/campaign.constants';
import type { LinkedInCreativeReviewBadge, RedditAdReview } from '../interfaces/campaign.interface';
import { linkedInReasonLabel } from './campaign-linkedin-creative-review.utils';

/**
 * Reddit ad review status on the Monitor (lfx-v2-campaign-service#862). campaign-service lists the ad account's ads
 * that Reddit rejected or still holds for review and reports, per campaign, `ads_rejected`, `ads_pending_review` and
 * `ad_rejection_reasons`. These helpers map them into this app's vocabulary and decide the badge a Reddit campaign row
 * shows. A review that is absent, or that flags nothing, gives no badge: never "unknown", never "approved".
 */

/** A count from the wire: a non-negative whole number, else `null` (not read). */
function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * campaign-service's Reddit ad review fields as `RedditAdReview`, or `undefined` when either count is absent or
 * malformed: campaign-service sends both or neither, so one alone is not a read to trust. Reasons are kept verbatim,
 * de-duplicated and sorted; a non-string or empty reason is dropped.
 */
export function redditAdReviewFromWire(rejected: unknown, pendingReview: unknown, reasons: unknown): RedditAdReview | undefined {
  const rejectedCount = count(rejected);
  const pendingCount = count(pendingReview);
  if (rejectedCount === null || pendingCount === null) {
    return undefined;
  }
  const rejectionReasons = Array.isArray(reasons) ? [...new Set(reasons.filter((r): r is string => typeof r === 'string' && r !== ''))].sort() : [];
  return { rejected: rejectedCount, pendingReview: pendingCount, rejectionReasons };
}

function ads(n: number): string {
  return n === 1 ? '1 ad' : `${n} ads`;
}

/** ": Broken url, Other" for the review's rejection reasons, at most a few, or "" when there are none. */
function reasonsSuffix(reasons: readonly string[]): string {
  if (reasons.length === 0) {
    return '';
  }
  const shown = reasons.slice(0, REDDIT_AD_REVIEW_MAX_REASONS).map(linkedInReasonLabel);
  const more = reasons.length - shown.length;
  return `: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/**
 * The review badge a Reddit campaign row shows (#862), or `null` when there is nothing to flag. It follows the
 * action item campaign-service raises for the same read (HIGH for a rejected ad), so the Monitor badge and the
 * Optimize item agree:
 *
 * - rejected ads: "Ads rejected" (danger), with Reddit's reasons and any ads still in review.
 * - only ads in review: "In review" (info).
 * - neither: no badge.
 */
export function redditAdReviewBadge(review: RedditAdReview | undefined): LinkedInCreativeReviewBadge | null {
  if (!review) {
    return null;
  }
  if (review.rejected > 0) {
    const pending = review.pendingReview > 0 ? ` (${review.pendingReview} more in review)` : '';
    return {
      label: 'Ads rejected',
      tone: 'danger',
      detail: `${ads(review.rejected)} rejected by Reddit's review${pending}${reasonsSuffix(review.rejectionReasons)}`,
    };
  }
  if (review.pendingReview > 0) {
    return { label: 'In review', tone: 'info', detail: `${ads(review.pendingReview)} still in Reddit's review` };
  }
  return null;
}
