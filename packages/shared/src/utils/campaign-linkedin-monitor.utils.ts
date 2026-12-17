// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACCOUNT_MONITOR_CURRENCY_PATTERN } from '../constants/campaign.constants';
import { CAMPAIGN_LIVE_COST_LABELS, CAMPAIGN_SETTINGS_BID_CURRENCY_FIELD } from '../constants/campaign-optimize.constants';
import type { CampaignServiceSettingsReadback } from '../interfaces/campaign-optimize.interface';

/**
 * LinkedIn's monitor and metrics reads since campaign-service v1.0.67 (lfx-v2-campaign-service#825):
 * the campaign's creative count, its lead gen form leads, and the ad account currency its cost is in.
 * Every value here may be ABSENT, which means "not read", never a measured 0.
 */

/** One LinkedIn campaign's lead figures, as the Monitor needs them. */
export interface LinkedInLeadsSummary {
  /** Lead gen form submissions, or `null` when LinkedIn did not report the metric. */
  leads: number | null;
  /** Spend over leads, or `null` when there are no leads to divide by (unreported, or a measured 0). */
  costPerLead: number | null;
}

/** The LinkedIn Monitor's lead totals, summed from the campaign rows. */
export interface LinkedInLeadsTotals extends LinkedInLeadsSummary {
  /** How many rows reported leads, and how many rows there are: the totals cover only the first. */
  reportedCount: number;
  rowCount: number;
}

/** The fields of a LinkedIn monitor row the lead figures are computed from. */
export interface LinkedInLeadsRow {
  spend: number;
  leads?: number;
  fetchFailed?: boolean;
}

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
 * (`campaign-metrics.currency`, the ad account's own), or the neutral account-currency label when it
 * names none. Not USD by default: since #825 LinkedIn's cost is `costInLocalCurrency`, so an unnamed
 * currency is the account's, whatever it is.
 */
export function linkedInLiveCostLabel(currency: unknown): string {
  const code = linkedInCurrencyCode(currency);
  return code === null ? CAMPAIGN_LIVE_COST_LABELS.account : `Cost (${code})`;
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

/** One row's leads and cost per lead. A row that could not be read has neither. */
export function linkedInRowLeads(row: LinkedInLeadsRow): LinkedInLeadsSummary {
  const leads = row.fetchFailed ? undefined : linkedInMonitorCount(row.leads);
  if (leads === undefined) {
    return { leads: null, costPerLead: null };
  }
  return { leads, costPerLead: leads > 0 ? row.spend / leads : null };
}

/**
 * The Leads tile: leads summed over the rows that reported them, and cost per lead as the spend of
 * THOSE rows over that sum. Never the account's total spend, which also covers rows that reported no
 * leads (and, on an account-wide read, campaigns that are not listed). `leads` is `null` when no row
 * reported the metric.
 */
export function linkedInLeadsTotals(rows: readonly LinkedInLeadsRow[]): LinkedInLeadsTotals {
  let leads = 0;
  let spend = 0;
  let reportedCount = 0;
  for (const row of rows) {
    const summary = linkedInRowLeads(row);
    if (summary.leads !== null) {
      leads += summary.leads;
      spend += row.spend;
      reportedCount++;
    }
  }
  if (reportedCount === 0) {
    return { leads: null, costPerLead: null, reportedCount, rowCount: rows.length };
  }
  return { leads, costPerLead: leads > 0 ? spend / leads : null, reportedCount, rowCount: rows.length };
}
