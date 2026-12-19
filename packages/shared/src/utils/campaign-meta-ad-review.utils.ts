// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_AD_NOT_RANKED,
  META_AD_RANKING_CLASSES,
  META_AD_RANKING_LABELS,
  META_AD_REVIEW_ACTIONS,
  META_AD_REVIEW_MAX_REASONS,
  META_AD_ROW_MAX_REASONS,
} from '../constants/campaign-meta-ad-review.constants';
import type { CampaignAdReviewBadge, MetaAdReview } from '../interfaces/campaign.interface';
import type {
  CampaignServiceMetaAd,
  CampaignServiceMetaDeliveryIssue,
  MetaAdListRow,
  MetaAdRankingsView,
  MetaAdRankingView,
  MetaAdReviewView,
  MetaAdSetCampaignEligibility,
} from '../interfaces/campaign-optimize.interface';
import { adReviewAdsCount, adReviewReasonLabel } from './campaign-ad-review.utils';
import { toMetaAdDisplayRow } from './meta-ad-set.utils';

/**
 * Meta ad review status, delivery issues and rankings (lfx-v2-campaign-service#919).
 *
 * Not re-exported from the `@lfx-one/shared/utils` barrel, which eager code imports (#7522): deep-import this file.
 *
 * On the Monitor, campaign-service lists the ad account's ads Meta disapproved, still reviews, or reports with issues,
 * and reports per campaign `ads_rejected`, `ads_pending_review`, `ads_with_issues`, `ad_rejection_reasons` and
 * `ad_issue_summaries`, plus the campaign's `effective_status`. On Optimize, each ad of an ad set carries its
 * `review_reasons`, `issues` and three rankings. Every field is optional: an older campaign-service sends none of
 * them, and then nothing is shown, never "approved" or "0".
 *
 * Meta's reason names and issue texts are free text, so they are shown verbatim (not re-cased like Reddit's tokens).
 */

/** A count from the wire: a non-negative whole number, else `null` (not read). */
function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** The distinct non-empty strings of a wire list, sorted; `[]` for anything else. */
function texts(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string' && v.trim() !== ''))].sort() : [];
}

/**
 * campaign-service's Meta ad review fields as `MetaAdReview`, or `undefined` when the rejected or in-review count is
 * absent or malformed: campaign-service sends them together, so one alone is not a read to trust.
 */
export function metaAdReviewFromWire(
  rejected: unknown,
  pendingReview: unknown,
  withIssues: unknown,
  reasons: unknown,
  issueSummaries: unknown
): MetaAdReview | undefined {
  const rejectedCount = count(rejected);
  const pendingCount = count(pendingReview);
  if (rejectedCount === null || pendingCount === null) {
    return undefined;
  }
  return {
    rejected: rejectedCount,
    pendingReview: pendingCount,
    withIssues: count(withIssues),
    rejectionReasons: texts(reasons),
    issueSummaries: texts(issueSummaries),
  };
}

/** A Meta effective status from the wire, or `undefined`. */
export function metaEffectiveStatusFromWire(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** "; first; second and N more" for Meta's free-text reasons, or "" when there are none. */
function textsSuffix(list: readonly string[]): string {
  if (list.length === 0) {
    return '';
  }
  const shown = list.slice(0, META_AD_REVIEW_MAX_REASONS);
  const more = list.length - shown.length;
  return `: ${shown.join('; ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/**
 * The review badge a Meta campaign row shows on the Monitor (#919), or `null` when there is nothing to flag. It follows
 * campaign-service's action items for the same read, so the Monitor badge and the Optimize item agree:
 *
 * - disapproved ads: "Ads disapproved" (danger), with Meta's reasons and any ads still in review.
 * - only ads in review: "In review" (info).
 * - ads with delivery issues, or a campaign Meta reports WITH_ISSUES: "Delivery issues" (warning).
 * - none of these: no badge. Only ACTIVE campaigns raise one, as campaign-service's items do.
 */
export function metaAdReviewBadge(status: string, review: MetaAdReview | undefined, effectiveStatus: string | undefined): CampaignAdReviewBadge | null {
  if (status !== 'ACTIVE') {
    return null;
  }
  if (review && review.rejected > 0) {
    const pending = review.pendingReview > 0 ? ` (${review.pendingReview} more in review)` : '';
    return {
      label: 'Ads disapproved',
      tone: 'danger',
      detail: `${adReviewAdsCount(review.rejected)} disapproved by Meta's review${pending}${textsSuffix(review.rejectionReasons)}`,
    };
  }
  if (review && review.pendingReview > 0) {
    return { label: 'In review', tone: 'info', detail: `${adReviewAdsCount(review.pendingReview)} still in Meta's review` };
  }
  if (review && review.withIssues !== null && review.withIssues > 0) {
    return {
      label: 'Delivery issues',
      tone: 'warning',
      detail: `${adReviewAdsCount(review.withIssues)} with delivery issues Meta reports${textsSuffix(review.issueSummaries)}`,
    };
  }
  if (effectiveStatus === 'WITH_ISSUES') {
    return { label: 'Delivery issues', tone: 'warning', detail: 'Meta reports delivery issues on this campaign' };
  }
  return null;
}

/** One issue as a line: its summary, else its message, else its code. `''` when it says nothing. */
function issueLine(issue: CampaignServiceMetaDeliveryIssue): string {
  const summary = typeof issue.error_summary === 'string' ? issue.error_summary.trim() : '';
  const message = typeof issue.error_message === 'string' ? issue.error_message.trim() : '';
  if (summary !== '' && message !== '' && message !== summary) {
    return `${summary}: ${message}`;
  }
  if (summary !== '' || message !== '') {
    return summary || message;
  }
  return typeof issue.error_code === 'number' ? `Meta error ${issue.error_code}` : '';
}

/**
 * One Meta ad's review state for the Optimize ads list (#919): a badge from its effective status, the reasons (review
 * feedback for a disapproved ad, issues otherwise), and what to do. An ad with no review fields gets no badge.
 */
export function metaAdReviewView(ad: Pick<CampaignServiceMetaAd, 'effective_status' | 'review_reasons' | 'issues'>): MetaAdReviewView {
  const reviewLines = (Array.isArray(ad.review_reasons) ? ad.review_reasons : [])
    .filter((r) => typeof r?.key === 'string' && r.key.trim() !== '')
    .map((r) => {
      const description = typeof r.description === 'string' ? r.description.trim() : '';
      const scope = typeof r.scope === 'string' && r.scope !== '' && r.scope !== 'global' ? ` (${adReviewReasonLabel(r.scope)})` : '';
      return `${r.key}${scope}${description ? `: ${description}` : ''}`;
    });
  // A malformed entry (null, or not an object) is skipped rather than failing the whole ads list.
  const issueLines = (Array.isArray(ad.issues) ? ad.issues : [])
    .filter((issue): issue is CampaignServiceMetaDeliveryIssue => typeof issue === 'object' && issue !== null)
    .map(issueLine)
    .filter((l) => l !== '');
  const cap = (lines: string[]): string[] => {
    const shown = lines.slice(0, META_AD_ROW_MAX_REASONS);
    return lines.length > shown.length ? [...shown, `and ${lines.length - shown.length} more`] : shown;
  };
  switch (ad.effective_status) {
    case 'DISAPPROVED':
      return {
        badge: { label: 'Disapproved', tone: 'danger', detail: "Disapproved by Meta's review" },
        severity: 'danger',
        reasons: cap([...reviewLines, ...issueLines]),
        action: META_AD_REVIEW_ACTIONS.disapproved,
      };
    case 'PENDING_REVIEW':
      return {
        badge: { label: 'In review', tone: 'info', detail: "Still in Meta's review" },
        severity: 'info',
        reasons: [],
        action: META_AD_REVIEW_ACTIONS.inReview,
      };
    case 'WITH_ISSUES':
      return {
        badge: { label: 'Delivery issues', tone: 'warning', detail: 'Meta reports delivery issues on this ad' },
        severity: 'warn',
        reasons: cap(issueLines),
        action: META_AD_REVIEW_ACTIONS.issues,
      };
    default:
      return { badge: null, severity: 'secondary', reasons: [], action: '' };
  }
}

/** One ranking in words. An absent one reads "Not ranked"; an unknown token is shown in words, in grey. */
function ranking(name: string, value: unknown): MetaAdRankingView {
  if (typeof value !== 'string' || value === '') {
    return { name, label: META_AD_NOT_RANKED, className: META_AD_RANKING_CLASSES.none };
  }
  const label = META_AD_RANKING_LABELS[value] ?? adReviewReasonLabel(value);
  let className: string = META_AD_RANKING_CLASSES.none;
  if (value === 'ABOVE_AVERAGE') {
    className = META_AD_RANKING_CLASSES.above;
  } else if (value === 'AVERAGE') {
    className = META_AD_RANKING_CLASSES.average;
  } else if (value in META_AD_RANKING_LABELS && value.startsWith('BELOW_AVERAGE')) {
    // Only Meta's known below-average tokens; a new one keeps the neutral grey of an unknown token.
    className = META_AD_RANKING_CLASSES.below;
  }
  return { name, label, className };
}

/** Meta's three ad rankings (#919) in words; `reported` is false when Meta sent none (too few impressions, or an older campaign-service). */
export function metaAdRankings(ad: Pick<CampaignServiceMetaAd, 'quality_ranking' | 'engagement_rate_ranking' | 'conversion_rate_ranking'>): MetaAdRankingsView {
  const values = [ad.quality_ranking, ad.engagement_rate_ranking, ad.conversion_rate_ranking];
  return {
    reported: values.some((v) => typeof v === 'string' && v !== ''),
    items: [ranking('Quality', ad.quality_ranking), ranking('Engagement', ad.engagement_rate_ranking), ranking('Conversion', ad.conversion_rate_ranking)],
  };
}

/** One row of the Optimize Meta ads list: `toMetaAdDisplayRow` plus the ad's review and rankings (#919). */
export function toMetaAdListRow(ad: CampaignServiceMetaAd, adSetRecorded: boolean, eligibility: MetaAdSetCampaignEligibility): MetaAdListRow {
  return { ...toMetaAdDisplayRow(ad, adSetRecorded, eligibility), review: metaAdReviewView(ad), rankings: metaAdRankings(ad) };
}
