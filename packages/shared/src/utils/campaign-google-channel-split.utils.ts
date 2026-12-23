// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_CAMPAIGN_CHANNEL_LABELS } from '../constants/campaign.constants';
import type { GoogleCampaignChannel, GoogleChannelBudgetSplit } from '../interfaces/campaign.interface';

/**
 * An even whole-percent split across `channels`, in their order. Whole percents so the inputs show
 * plain numbers; the remainder goes to the first channels, so three channels split 34/33/33.
 */
export function googleChannelEvenPcts(channels: readonly GoogleCampaignChannel[]): Partial<Record<GoogleCampaignChannel, number>> {
  const pcts: Partial<Record<GoogleCampaignChannel, number>> = {};
  if (channels.length === 0) return pcts;
  const base = Math.floor(100 / channels.length);
  const remainder = 100 - base * channels.length;
  channels.forEach((channel, i) => (pcts[channel] = base + (i < remainder ? 1 : 0)));
  return pcts;
}

/**
 * How one Google daily budget is split when several channels are created together, one campaign each.
 *
 * A channel with no entry in `pcts` takes its even share, so the split is usable before anyone edits
 * it. The error names the first thing to fix: a share that is not a whole percent between 1 and 99,
 * shares that do not add up to 100, or a channel left under the $1-a-day floor the single-channel
 * budget already enforces. Budgets are rounded to the cent. A missing or invalid total budget is left
 * to the budget field's own check.
 *
 * With the flight's length in `flightDays` (start and end days counted), each share also says what it
 * spends over the flight (#6823), so "how much goes to Search and how much to Demand Gen" needs no
 * arithmetic. Left null for an unknown length, one that is not a positive whole number of days, or a daily budget that is not a number.
 */
export function googleChannelBudgetSplit(
  channels: readonly GoogleCampaignChannel[],
  pcts: Partial<Record<GoogleCampaignChannel, number>>,
  dailyBudgetUsd: number,
  flightDays: number | null = null
): GoogleChannelBudgetSplit {
  const even = googleChannelEvenPcts(channels);
  const days = flightDays !== null && Number.isInteger(flightDays) && flightDays > 0 ? flightDays : null;
  const shares = channels.map((channel) => {
    const pct = pcts[channel] ?? even[channel] ?? 0;
    const budgetUsd = Math.round(dailyBudgetUsd * pct) / 100;
    const flightTotalUsd = days !== null && Number.isFinite(budgetUsd) ? Math.round(budgetUsd * days * 100) / 100 : null;
    return { channel, pct, budgetUsd, flightTotalUsd };
  });
  if (channels.length < 2) return { shares, error: null };

  const bad = shares.find((s) => !Number.isInteger(s.pct) || s.pct < 1 || s.pct > 99);
  if (bad) return { shares, error: `Give ${GOOGLE_CAMPAIGN_CHANNEL_LABELS[bad.channel]} a whole percent between 1 and 99.` };

  const total = shares.reduce((sum, s) => sum + s.pct, 0);
  if (total !== 100) return { shares, error: `The budget split adds up to ${total}%. Make it add up to 100%.` };

  const short = Number.isFinite(dailyBudgetUsd) && dailyBudgetUsd > 0 ? shares.find((s) => s.budgetUsd < 1) : undefined;
  if (short) {
    return {
      shares,
      error: `${GOOGLE_CAMPAIGN_CHANNEL_LABELS[short.channel]} gets $${short.budgetUsd.toFixed(2)} a day, under the $1 minimum. Raise its share or the budget.`,
    };
  }
  return { shares, error: null };
}
