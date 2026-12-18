// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACCOUNT_MONITOR_CURRENCY_PATTERN } from '../constants/campaign.constants';
import { CAMPAIGN_SETTINGS_BID_CURRENCY_FIELD, LINKEDIN_UNNAMED_COST_LABEL, LINKEDIN_UNNAMED_CURRENCY } from '../constants/campaign-optimize.constants';
import type { LinkedInLeadsRow, LinkedInLeadsSummary, LinkedInLeadsTotals } from '../interfaces/campaign.interface';
import type { CampaignServiceSettingsReadback } from '../interfaces/campaign-optimize.interface';

/**
 * LinkedIn's monitor and metrics reads since campaign-service v1.0.67 (lfx-v2-campaign-service#825):
 * the campaign's creative count, its lead gen form leads, and the ad account currency its cost is in.
 * Every value here may be ABSENT, which means "not read", never a measured 0.
 */

/** A count campaign-service sent as a whole, non-negative number, or `undefined` for anything else (absent, malformed). */
export function linkedInMonitorCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** An ISO 4217 code (three upper-case letters) as LinkedIn's reads name it, or `null`: an absent or malformed code is unknown. */
export function linkedInCurrencyCode(value: unknown): string | null {
  return typeof value === 'string' && ACCOUNT_MONITOR_CURRENCY_PATTERN.test(value) ? value : null;
}

/**
 * The live Cost counter's label for a LinkedIn campaign: the currency the metrics read names
 * (`campaign-metrics.currency`, the ad account's own), or "currency not reported" when it names none.
 * An unnamed currency claims nothing: a campaign-service before #825 sends `costInUsd` with no
 * currency, so neither USD nor "ad account currency" would be true of every unnamed amount.
 */
export function linkedInLiveCostLabel(currency: unknown): string {
  const code = linkedInCurrencyCode(currency);
  return code === null ? LINKEDIN_UNNAMED_COST_LABEL : `Cost (${code})`;
}

/**
 * The unit of a LinkedIn spend column (the audience panel): the read's `account_currency`, or
 * "currency not reported" when it names none, for the same reason as `linkedInLiveCostLabel`.
 */
export function linkedInSpendUnit(currency: unknown): string {
  return linkedInCurrencyCode(currency) ?? LINKEDIN_UNNAMED_CURRENCY;
}

/**
 * The currency a LinkedIn campaign bids in, from its live settings readback: the upstream side of
 * `unit_cost_currency`, or `null` when the readback did not report a well-formed code.
 */
export function linkedInBidCurrencyFromSettings(readback: CampaignServiceSettingsReadback | null | undefined): string | null {
  const fields = Array.isArray(readback?.fields) ? readback.fields : [];
  return linkedInCurrencyCode(fields.find((field) => field?.field === CAMPAIGN_SETTINGS_BID_CURRENCY_FIELD)?.upstream);
}

/**
 * Whether a campaign's bid currency is worth a settings read: a LinkedIn campaign that exists on
 * LinkedIn and records a manual bid to label. Every other row's label needs no read.
 */
export function linkedInBidCurrencyWanted(campaign: { platform?: unknown; platform_campaign_id?: unknown; max_cpc_bid?: unknown }): boolean {
  return (
    campaign.platform === 'linkedin-ads' &&
    typeof campaign.platform_campaign_id === 'string' &&
    campaign.platform_campaign_id.trim() !== '' &&
    typeof campaign.max_cpc_bid === 'number' &&
    Number.isFinite(campaign.max_cpc_bid) &&
    campaign.max_cpc_bid > 0
  );
}

/**
 * Whether a row's spend can't be trusted as a cost-per-lead numerator. A failed row (its budget or
 * another read failed, lfx-v2-campaign-service#825) is one. So is a row with leads but a spend of 0:
 * campaign-service leaves spend at 0, unflagged, when LinkedIn omits `costInLocalCurrency`, and lead
 * gen form leads come from paid delivery, so a 0 beside leads is read as unreported, not free.
 */
function linkedInSpendUntrusted(row: LinkedInLeadsRow, leads: number): boolean {
  return row.fetchFailed === true || (leads > 0 && row.spend === 0);
}

/**
 * One row's leads and cost per lead. A row whose spend is untrusted ({@link linkedInSpendUntrusted})
 * keeps the lead count campaign-service returned, but gets no cost per lead.
 */
export function linkedInRowLeads(row: LinkedInLeadsRow): LinkedInLeadsSummary {
  const leads = linkedInMonitorCount(row.leads);
  if (leads === undefined) {
    return { leads: null, costPerLead: null };
  }
  return { leads, costPerLead: leads > 0 && !linkedInSpendUntrusted(row, leads) ? row.spend / leads : null };
}

/**
 * The Leads tile: leads summed over the rows that reported them, and cost per lead as the spend of
 * THOSE rows over that sum. Never the account's total spend, which also covers rows that reported no
 * leads (and, on an account-wide read, campaigns that are not listed). A failed row's leads count, but
 * if any failed row reported a lead count (0 included), or any row reported leads with a spend of 0,
 * the tile names no cost per lead, since that row's spend is not trusted. `leads` is `null` when
 * no row reported the metric.
 */
export function linkedInLeadsTotals(rows: readonly LinkedInLeadsRow[]): LinkedInLeadsTotals {
  let leads = 0;
  let spend = 0;
  let reportedCount = 0;
  let failedContributes = false;
  for (const row of rows) {
    const summary = linkedInRowLeads(row);
    if (summary.leads !== null) {
      leads += summary.leads;
      spend += row.spend;
      reportedCount++;
      // Any lead count from a failed row, 0 included: its spend may be an unread 0 (lfx-v2-campaign-service#825).
      // Likewise a row with leads but a spend of 0, which campaign-service also returns when LinkedIn omits spend.
      failedContributes ||= linkedInSpendUntrusted(row, summary.leads);
    }
  }
  if (reportedCount === 0) {
    return { leads: null, costPerLead: null, reportedCount, rowCount: rows.length };
  }
  return { leads, costPerLead: leads > 0 && !failedContributes ? spend / leads : null, reportedCount, rowCount: rows.length };
}
