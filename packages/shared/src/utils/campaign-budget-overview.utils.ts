// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_PLATFORM_SHORT_NAMES } from '../constants/campaign.constants';
import type { CampaignBudgetOverview, CampaignBudgetOverviewChannel } from '../interfaces/campaign.interface';

const cents = (n: number): number => Math.round(n * 100) / 100;
const positive = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** The footer's sentence naming the platforms whose daily budget stops at the start of the end day, or null. */
function endDayExcludedNote(labels: readonly string[]): string | null {
  if (labels.length === 0) return null;
  return `${labels.join(' and ')} ${labels.length === 1 ? 'stops' : 'stop'} at the start of the end day, so a daily budget there counts one day fewer.`;
}

/**
 * What the brief's total buys across every platform on the Implement tab (round-2 Google Ads review, A2,
 * #6869): each platform's budget as entered, what it spends over the flight, and its share of the total,
 * then what the rows add up to and what is left for other channels or how far over the plan they go.
 *
 * - A daily budget spends `amount × flightDays`; a lifetime budget spends `amount` once.
 * - A daily budget with no end date (`openEnded`, Microsoft without a schedule) has no flight total.
 * - A daily budget on a platform that stops at the start of the end date (`endDayExcluded`: X and Reddit,
 *   whose end time campaign-service sends as midnight UTC) spends one day fewer than the inclusive count;
 *   `endDayExcludedNote` names those rows for the footer.
 * - A row with no amount above zero, or a daily row without a valid flight, has no flight total either.
 *   Zero counts as not entered, because a cleared budget field holds 0 and no platform runs on it.
 * - `plannedTotal` is null while any row has no flight total, so a partial sum is never shown as the whole;
 *   `remaining` needs both it and the brief's total, and is also split into `left` and `overBy` for display.
 *
 * Amounts are rounded to the cent and shares to a whole percent. Currencies are the ad accounts' own, as
 * the budget fields say; this adds them as entered, like the brief's single total does.
 */
export function campaignBudgetOverview(
  channels: readonly CampaignBudgetOverviewChannel[],
  briefTotal: number | null,
  flightDays: number | null
): CampaignBudgetOverview {
  const days = flightDays !== null && Number.isInteger(flightDays) && flightDays > 0 ? flightDays : null;
  const total = positive(briefTotal) ? briefTotal : null;
  const rows = channels.map((channel) => {
    const amount = positive(channel.amount) ? channel.amount : null;
    const spendDays = days !== null && channel.endDayExcluded ? days - 1 : days;
    let flightTotal: number | null = null;
    if (amount !== null) {
      if (channel.period === 'lifetime') flightTotal = cents(amount);
      else if (spendDays !== null && spendDays > 0 && !channel.openEnded) flightTotal = cents(amount * spendDays);
    }
    const sharePct = flightTotal !== null && total !== null ? Math.round((flightTotal / total) * 100) : null;
    return {
      platform: channel.platform,
      label: CAMPAIGN_PLATFORM_SHORT_NAMES[channel.platform],
      amount,
      period: channel.period,
      flightTotal,
      noEndDate: amount !== null && channel.period === 'daily' && channel.openEnded === true,
      endDayExcluded: amount !== null && channel.period === 'daily' && channel.endDayExcluded === true,
      sharePct,
    };
  });
  const plannedTotal =
    rows.length > 0 && rows.every((row) => row.flightTotal !== null) ? cents(rows.reduce((sum, row) => sum + (row.flightTotal ?? 0), 0)) : null;
  const remaining = plannedTotal !== null && total !== null ? cents(total - plannedTotal) : null;
  return {
    rows,
    flightDays: days,
    briefTotal: total,
    plannedTotal,
    remaining,
    endDayExcludedNote: endDayExcludedNote(rows.filter((row) => row.endDayExcluded).map((row) => row.label)),
    left: remaining !== null && remaining >= 0 ? remaining : null,
    overBy: remaining !== null && remaining < 0 ? cents(-remaining) : null,
  };
}
