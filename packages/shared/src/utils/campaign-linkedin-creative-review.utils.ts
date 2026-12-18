// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LINKEDIN_CREATIVE_HOLD_REASON_LABELS, LINKEDIN_CREATIVE_REVIEW_MAX_REASONS } from '../constants/campaign.constants';
import type { LinkedInCreativeReview, LinkedInCreativeReviewBadge } from '../interfaces/campaign.interface';

/**
 * LinkedIn ad review and serving status on the Monitor (lfx-v2-campaign-service#874). campaign-service reads each
 * creative's review status, rejection reasons and serving holds, and sends a per-campaign `creative_review`; these
 * helpers map it into this app's vocabulary and decide the badge a campaign row shows. A review that is absent, or
 * that says nothing worth flagging, gives no badge: never "unknown", never "serving".
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A count from the wire: a non-negative whole number, else 0 (a malformed count flags nothing). */
function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : [];
}

function distinctSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

/**
 * campaign-service's `creative_review` as `LinkedInCreativeReview`, or `undefined` when it is absent or has no
 * `serving_state` to read. The listed creatives are folded into the reasons the badge names: every rejection reason,
 * and the LinkedIn-own hold reasons of the creatives LinkedIn holds (`LINKEDIN_CREATIVE_HOLD_REASON_LABELS`).
 */
export function linkedInCreativeReviewFromWire(raw: unknown): LinkedInCreativeReview | undefined {
  const review = plainRecord(raw);
  const servingState = review?.['serving_state'];
  if (!review || typeof servingState !== 'string' || servingState === '') {
    return undefined;
  }
  const creatives = (Array.isArray(review['creatives']) ? review['creatives'] : []).map(plainRecord).filter((c): c is Record<string, unknown> => c !== null);
  const rejected = count(review['rejected']);
  const held = count(review['held']);
  // A reason list is partial exactly when the listed creatives of that state are fewer than its count.
  const listed = (state: string): number => creatives.filter((c) => c['state'] === state).length;
  return {
    servingState,
    serving: count(review['serving']),
    rejected,
    inReview: count(review['in_review']),
    held,
    paused: count(review['paused']),
    campaignHold: count(review['campaign_hold']),
    rejectionReasons: distinctSorted(creatives.flatMap((c) => strings(c['rejection_reasons']))),
    holdReasons: distinctSorted(
      creatives
        .filter((c) => c['state'] === 'held')
        .flatMap((c) => strings(c['serving_hold_reasons']))
        .filter((reason) => Object.hasOwn(LINKEDIN_CREATIVE_HOLD_REASON_LABELS, reason))
    ),
    rejectionReasonsPartial: listed('rejected') < rejected,
    holdReasonsPartial: listed('held') < held,
  };
}

/** A LinkedIn enum token in words: `MISLEADING_CLAIMS` reads "Misleading claims". */
export function linkedInReasonLabel(token: string): string {
  const words = token.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function ads(n: number): string {
  return n === 1 ? '1 ad' : `${n} ads`;
}

/**
 * ": reason, reason" for the review's rejection reasons and, with `holds`, its LinkedIn-own hold reasons, at most a few,
 * or "" when there are none. A badge that says only "rejected" passes `holds: false`, so a hold is never read as a
 * rejection.
 */
function reasonsSuffix(review: LinkedInCreativeReview, holds: boolean): string {
  const reasons = [
    ...review.rejectionReasons.map(linkedInReasonLabel),
    ...(holds ? review.holdReasons.map((reason) => LINKEDIN_CREATIVE_HOLD_REASON_LABELS[reason] ?? linkedInReasonLabel(reason)) : []),
  ];
  // Some ads of a state the badge names were left out of campaign-service's list, so their reasons are unknown.
  const partial = review.rejectionReasonsPartial || (holds && review.holdReasonsPartial);
  if (reasons.length === 0) {
    return partial ? ": not every ad's reasons were read" : '';
  }
  const shown = reasons.slice(0, LINKEDIN_CREATIVE_REVIEW_MAX_REASONS);
  const more = reasons.length - shown.length;
  if (partial) {
    return `: ${shown.join(', ')} and more`;
  }
  return `: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/** "2 rejected, 1 held, 1 in review", leaving out the states no ad is in. */
function stateCounts(parts: [number, string][]): string {
  return parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(', ');
}

/**
 * The review badge a LinkedIn campaign row shows (#874), or `null` when there is nothing to flag. It follows the
 * action items campaign-service raises for the same review, so the Monitor badge and the Optimize item agree:
 *
 * - `all_rejected`: "Ads rejected" (danger), with the rejection reasons.
 * - `ads_held` with every ad only in review: "In review" (info).
 * - `ads_held` otherwise: "Serving hold" (danger), with the counts and reasons.
 * - `ads_paused`: "Ads paused" (neutral), naming any rejected, held or in-review ads beside the paused ones.
 * - any other state (`serving`, `campaign_hold`, `unknown`, or one a later campaign-service adds) with rejected ads:
 *   "Ads rejected" (warning), with the reasons; with none, no badge.
 */
export function linkedInCreativeReviewBadge(review: LinkedInCreativeReview | undefined): LinkedInCreativeReviewBadge | null {
  if (!review) {
    return null;
  }
  const rejections = reasonsSuffix(review, false);
  const reasons = reasonsSuffix(review, true);
  switch (review.servingState) {
    case 'all_rejected':
      return { label: 'Ads rejected', tone: 'danger', detail: `All ${ads(review.rejected)} rejected by LinkedIn's review${rejections}` };
    case 'ads_held':
      if (review.rejected === 0 && review.held === 0) {
        return { label: 'In review', tone: 'info', detail: `No ad is serving yet: ${ads(review.inReview)} in LinkedIn's review` };
      }
      return {
        label: 'Serving hold',
        tone: 'danger',
        detail: `LinkedIn holds every ad (${stateCounts([
          [review.rejected, 'rejected'],
          [review.held, 'held'],
          [review.inReview, 'in review'],
        ])})${reasons}`,
      };
    case 'ads_paused': {
      const others = stateCounts([
        [review.rejected, 'rejected'],
        [review.held, 'held'],
        [review.inReview, 'in review'],
      ]);
      const paused = review.paused > 0 ? `${review.paused} paused or draft` : 'every ad paused, a draft or archived';
      return { label: 'Ads paused', tone: 'neutral', detail: `No ad is serving: ${others ? `${paused}, ${others}` : paused}${reasons}` };
    }
    default:
      return review.rejected > 0
        ? { label: 'Ads rejected', tone: 'warning', detail: `${ads(review.rejected)} rejected by LinkedIn's review${rejections}` }
        : null;
  }
}
