// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_CAMPAIGN_CHANNEL_LABELS } from '../constants/campaign.constants';
import type { GoogleCampaignChannel } from '../interfaces/campaign.interface';
import { campaignFlightDays } from './campaign.utils';

// ---------------------------------------------------------------------------
// Google campaign total budget at create (G16, #7574): campaign-service's `googleAdsConfig.lifetimeBudget`
// (linuxfoundation/lfx-v2-campaign-service#956), behind its own `GOOGLE_ADS_TOTAL_BUDGET_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET`. The budget is the total for the whole flight rather than an
// average daily amount. campaign-service's preflight (`validateTotalBudget`) refuses it on any other channel, without
// both dates, or for a flight outside its day range; these rules mirror it so a refusal is named before a create.
// ---------------------------------------------------------------------------

/** The Google channels that take a total budget. campaign-service refuses one on Display and Video. */
export const GOOGLE_CHANNELS_WITH_TOTAL_BUDGET = ['search', 'performance-max', 'demand-gen'] as const;

/** campaign-service's flight bounds for a total budget, start and end days both counted. Demand Gen runs up to a year. */
export const GOOGLE_TOTAL_BUDGET_MIN_DAYS = 3;
export const GOOGLE_TOTAL_BUDGET_MAX_DAYS = 90;
export const GOOGLE_TOTAL_BUDGET_MAX_DAYS_DEMAND_GEN = 365;

/** Whether `channel` takes a total budget ({@link GOOGLE_CHANNELS_WITH_TOTAL_BUDGET}). */
export function googleChannelTakesTotalBudget(channel: unknown): boolean {
  return typeof channel === 'string' && (GOOGLE_CHANNELS_WITH_TOTAL_BUDGET as readonly string[]).includes(channel);
}

/**
 * Why a total budget cannot run over this flight, or `null`: it needs a start and an end date, and a flight of
 * {@link GOOGLE_TOTAL_BUDGET_MIN_DAYS} to {@link GOOGLE_TOTAL_BUDGET_MAX_DAYS} days (a year on Demand Gen).
 */
export function googleTotalBudgetFlightError(channel: unknown, startDate: unknown, endDate: unknown): string | null {
  const start = typeof startDate === 'string' ? startDate.trim() : '';
  const end = typeof endDate === 'string' ? endDate.trim() : '';
  if (start === '' || end === '') return 'A Google total budget needs a start date and an end date.';
  const days = campaignFlightDays(start, end);
  if (days === null) return 'A Google total budget needs real dates, with the end on or after the start.';
  const max = channel === 'demand-gen' ? GOOGLE_TOTAL_BUDGET_MAX_DAYS_DEMAND_GEN : GOOGLE_TOTAL_BUDGET_MAX_DAYS;
  if (days < GOOGLE_TOTAL_BUDGET_MIN_DAYS || days > max) {
    return `A Google total budget needs a flight of ${GOOGLE_TOTAL_BUDGET_MIN_DAYS} to ${max} days, start and end days included; this one is ${days}.`;
  }
  return null;
}

/**
 * Why a create's `googleLifetimeBudget` cannot be sent, or `null` (#7574). Absent, `null` or `false` is always fine.
 * `true` is refused, never dropped, while this deployment cannot send it: dropping it would spend the total amount
 * every day. Otherwise the channel and the flight are checked as campaign-service's preflight checks them.
 */
export function googleTotalBudgetRefusal(value: unknown, enabled: boolean, channel: unknown, startDate: unknown, endDate: unknown): string | null {
  if (value === undefined || value === null || value === false) return null;
  if (value !== true) return 'Google Ads lifetime budget must be true or false.';
  if (!enabled) return 'Google Ads total budgets are not enabled on this deployment; use a daily budget and create again.';
  if (!googleChannelTakesTotalBudget(channel)) {
    const shown = typeof channel === 'string' ? (GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as GoogleCampaignChannel] ?? channel) : null;
    const not = shown === null ? '' : `, not on ${shown} campaigns`;
    return `Google Ads takes a total budget only on Search, Performance Max and Demand Gen campaigns${not}. Use a daily budget, then create again.`;
  }
  return googleTotalBudgetFlightError(channel, startDate, endDate);
}

/**
 * The `lifetimeBudget` a create for `channel` sends in `googleAdsConfig`, spread-ready: `{ lifetimeBudget: true }` only
 * for `true` on a channel that takes one, else `{}`. {@link googleTotalBudgetRefusal} names a bad request first.
 */
export function googleTotalBudgetField(channel: unknown, value: unknown): { lifetimeBudget?: true } {
  return value === true && googleChannelTakesTotalBudget(channel) ? { lifetimeBudget: true } : {};
}

/**
 * Why a chosen total budget cannot be sent, or `null` (#7574): the operator chose (or a draft restored) a total budget,
 * but the request cannot carry it (`sendable` false: the capability is off or unanswered, or the campaign type takes
 * none). Sending the amount as a daily budget would spend the total every day, so the Implement tab shows this and
 * holds Google's create until the operator switches back to a daily budget. `enabled` is the capability as read.
 */
export function googleTotalBudgetHeldMessage(lifetime: boolean, enabled: boolean | null, sendable: boolean): string | null {
  if (!lifetime || sendable) return null;
  if (enabled === false) return 'Total budgets are not available on this deployment. Switch to a daily budget to create this campaign.';
  if (enabled === null) return 'Could not confirm that a total budget can be sent. Create waits for it; switch to a daily budget to create the campaign now.';
  return 'This campaign type takes only a daily budget. Switch to a daily budget to create it.';
}
