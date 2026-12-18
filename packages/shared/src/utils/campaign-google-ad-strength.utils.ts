// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_AD_APPROVAL_LABELS } from '../constants/campaign.constants';
import type {
  AdStrengthSummary,
  AdStrengthSummaryItem,
  AdStrengthVerdict,
  CampaignServiceAdStrength,
  GoogleAdApprovalStatus,
  GoogleAdApprovalVerdict,
  GoogleAdReviewStatus,
} from '../interfaces/campaign.interface';

/**
 * Google Ad Strength rules (#7137, Jessica's ad copy rules, rule 7: "fix the ads until Ad Strength is
 * Excellent").
 *
 * A rated value below EXCELLENT needs work. PENDING (Google is still rating), NO_ADS (Google has
 * nothing to rate yet), UNSPECIFIED / UNKNOWN (types Google does not rate, or a value it added) and
 * an ABSENT rating are neutral (#7137): they are not a verdict on the copy, so they are
 * never shown as Poor and never counted as needing work.
 */
const VERDICTS: Record<string, AdStrengthVerdict & { rank: number }> = {
  POOR: { label: 'Poor', tone: 'bad', needsWork: true, rank: 1 },
  AVERAGE: { label: 'Average', tone: 'warn', needsWork: true, rank: 2 },
  GOOD: { label: 'Good', tone: 'warn', needsWork: true, rank: 3 },
  EXCELLENT: { label: 'Excellent', tone: 'good', needsWork: false, rank: 4 },
  PENDING: { label: 'Pending (Google is still rating)', tone: 'neutral', needsWork: false, rank: 5 },
  NO_ADS: { label: 'No ads to rate yet', tone: 'neutral', needsWork: false, rank: 6 },
};

const NOT_RATED: AdStrengthVerdict & { rank: number } = { label: 'Not rated', tone: 'neutral', needsWork: false, rank: 7 };

function rankedVerdict(strength: string | null | undefined): AdStrengthVerdict & { rank: number } {
  return (strength && Object.prototype.hasOwnProperty.call(VERDICTS, strength) ? VERDICTS[strength] : undefined) ?? NOT_RATED;
}

/** How one Ad Strength value is shown. Any value this table does not know, or none, is "Not rated". */
export function adStrengthVerdict(strength: string | null | undefined): AdStrengthVerdict {
  const { label, tone, needsWork } = rankedVerdict(strength);
  return { label, tone, needsWork };
}

/**
 * How an ad's policy approval is shown (#7398), from campaign-service's `approval_status` and `review_status`, or
 * `null` when Google said nothing usable. A disapproved ad under appeal says so; an ad with no verdict yet that Google
 * is still reviewing reads "Under review". UNSPECIFIED and UNKNOWN are not a verdict and show nothing.
 */
export function googleAdApprovalVerdict(
  approval: GoogleAdApprovalStatus | null | undefined,
  review: GoogleAdReviewStatus | null | undefined
): GoogleAdApprovalVerdict | null {
  const known = approval ? GOOGLE_AD_APPROVAL_LABELS[approval] : undefined;
  if (known) {
    const disapproved = approval === 'DISAPPROVED';
    const label = disapproved && review === 'UNDER_APPEAL' ? `${known.label} (under appeal)` : known.label;
    return { label, tone: known.tone, disapproved };
  }
  if (review === 'REVIEW_IN_PROGRESS') {
    return { label: 'Under review', tone: 'neutral', disapproved: false };
  }
  return null;
}

/** Worst first: a disapproval outweighs a limited approval, which outweighs a pending review, then an approval. */
const APPROVAL_TONE_RANK: Record<GoogleAdApprovalVerdict['tone'], number> = { bad: 0, warn: 1, neutral: 2, good: 3 };

function worstApproval(approvals: readonly (GoogleAdApprovalVerdict | null)[]): GoogleAdApprovalVerdict | null {
  return approvals.reduce<GoogleAdApprovalVerdict | null>(
    (worst, a) => (a !== null && (worst === null || APPROVAL_TONE_RANK[a.tone] < APPROVAL_TONE_RANK[worst.tone]) ? a : worst),
    null
  );
}

/**
 * The campaign-level view of a read. `overall` is the weakest item (lowest rank), so one Poor ad
 * makes the campaign Poor however many Excellent ones sit beside it; with no items it is "Not
 * rated". Suggestions are listed once each, in the order first seen.
 */
export function summariseAdStrength(read: CampaignServiceAdStrength): AdStrengthSummary {
  // A Search ad group often holds several ads; numbering them ("ad 2 of 3", in Google's order)
  // tells the operator which one a rating belongs to. A group with one ad keeps its plain name.
  const adsPerGroup = new Map<string, number>();
  for (const ad of read.ads) {
    adsPerGroup.set(ad.ad_group_id, (adsPerGroup.get(ad.ad_group_id) ?? 0) + 1);
  }
  const seenPerGroup = new Map<string, number>();
  const ranked: { item: AdStrengthSummaryItem; rank: number }[] = [
    ...read.ads.map((ad) => {
      const v = rankedVerdict(ad.ad_strength);
      const total = adsPerGroup.get(ad.ad_group_id) ?? 1;
      const nth = (seenPerGroup.get(ad.ad_group_id) ?? 0) + 1;
      seenPerGroup.set(ad.ad_group_id, nth);
      const name = total > 1 ? `${ad.ad_group_name} (ad ${nth} of ${total})` : ad.ad_group_name;
      return {
        rank: v.rank,
        item: {
          key: `ad-${ad.ad_group_id}-${ad.ad_id}`,
          name,
          verdict: adStrengthVerdict(ad.ad_strength),
          actionItems: ad.action_items,
          approval: googleAdApprovalVerdict(ad.approval_status, ad.review_status),
        },
      };
    }),
    ...read.asset_groups.map((group) => {
      const v = rankedVerdict(group.ad_strength);
      return {
        rank: v.rank,
        item: {
          key: `ag-${group.asset_group_id}`,
          name: group.asset_group_name,
          verdict: adStrengthVerdict(group.ad_strength),
          actionItems: [],
          approval: null,
        },
      };
    }),
  ];
  const weakest = ranked.reduce((min, r) => Math.min(min, r.rank), NOT_RATED.rank);
  const overall = adStrengthVerdict(Object.keys(VERDICTS).find((k) => VERDICTS[k].rank === weakest));

  const seen = new Set<string>();
  const actionItems: string[] = [];
  for (const { item } of ranked) {
    for (const suggestion of item.actionItems) {
      const key = suggestion.trim().toLowerCase();
      if (key !== '' && !seen.has(key)) {
        seen.add(key);
        actionItems.push(suggestion.trim());
      }
    }
  }
  return {
    overall,
    items: ranked.map((r) => r.item),
    needsWorkCount: ranked.filter((r) => r.item.verdict.needsWork).length,
    disapprovedCount: ranked.filter((r) => r.item.approval?.disapproved === true).length,
    approval: worstApproval(ranked.map((r) => r.item.approval)),
    actionItems,
    truncated: read.truncated,
  };
}

/**
 * Whether a created campaign row gets the Check Ad Strength button: a Google Ads campaign that
 * Google has an id for and that is not marked removed in Google Ads. Anything else has no rating to
 * read (another platform, a create that never reached Google) or would only answer "gone".
 */
export function isAdStrengthReadable(
  campaign: { id: string; platform: string; platform_campaign_id?: string | null },
  removedIds: ReadonlySet<string>
): boolean {
  return campaign.platform === 'google-ads' && !!campaign.platform_campaign_id && !removedIds.has(campaign.id);
}
