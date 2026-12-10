// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_BRIEF_BUDGET_PLATFORMS, CAMPAIGN_PLATFORM_SHORT_NAMES } from '../constants/campaign.constants';
import type { CampaignBriefBudgetPlatform, CampaignBriefBudgetSplit, CampaignBriefBudgetWeights } from '../interfaces/campaign.interface';

/**
 * Each selected platform's weight in the split of the brief's total (#6993): even, one each, since the brief names no
 * ratio. The one place a weighted mix (more to Google, say) would go; `campaignBriefBudgetSplit` divides by these.
 */
export function campaignBriefBudgetWeights(platforms: readonly CampaignBriefBudgetPlatform[]): CampaignBriefBudgetWeights {
  return Object.fromEntries(platforms.map((platform) => [platform, 1]));
}

/**
 * The brief's total budget split across the selected platforms the seed covers (Google, LinkedIn, Meta and Reddit), for
 * the Implement tab's seed (#6993), by `campaignBriefBudgetWeights`. Amounts are whole cents and add up to the total
 * exactly: each platform takes its weighted part rounded down, and the cents left over go one each to the platforms in
 * Google, LinkedIn, Meta, Reddit order. Microsoft and X take no share and keep their own defaults.
 * `null` when the total is not a positive number or none of those platforms is selected.
 */
export function campaignBriefBudgetSplit(total: number | null | undefined, selected: readonly string[]): CampaignBriefBudgetSplit | null {
  if (typeof total !== 'number' || !Number.isFinite(total)) return null;
  const totalCents = Math.round(total * 100);
  // A total under half a cent rounds to nothing to split.
  if (totalCents <= 0) return null;
  const platforms = CAMPAIGN_BRIEF_BUDGET_PLATFORMS.filter((platform) => selected.includes(platform));
  if (platforms.length === 0) return null;

  const weights = campaignBriefBudgetWeights(platforms);
  const weightSum = platforms.reduce((sum, platform) => sum + (weights[platform] ?? 0), 0);
  const cents = platforms.map((platform) => Math.floor((totalCents * (weights[platform] ?? 0)) / weightSum));
  let left = totalCents - cents.reduce((sum, c) => sum + c, 0);
  for (let i = 0; left > 0; i = (i + 1) % cents.length, left--) cents[i]++;

  const shares: CampaignBriefBudgetSplit['shares'] = {};
  platforms.forEach((platform, i) => (shares[platform] = cents[i] / 100));
  const amount = `$${formatBudgetUsd(totalCents / 100)}`;
  const names = platforms.map((platform) => CAMPAIGN_PLATFORM_SHORT_NAMES[platform]);
  const note =
    platforms.length === 1
      ? `Seeded from the brief total (${amount}).`
      : `Seeded from the brief total (${amount}), split evenly across ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
  return { shares, note };
}

/** The note under a seeded budget: the split's note while `current` still equals the `seeded` amount, else `null`. */
export function campaignBriefBudgetSeedNote(split: CampaignBriefBudgetSplit | null, seeded: number | null | undefined, current: unknown): string | null {
  return split !== null && typeof seeded === 'number' && current === seeded ? split.note : null;
}

/** Whole dollars without cents, otherwise two decimals, with thousands separators: "20,000", "3,333.33". */
export function formatBudgetUsd(amount: number): string {
  const cents = Number.isInteger(amount) ? 0 : 2;
  return amount.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: cents });
}
