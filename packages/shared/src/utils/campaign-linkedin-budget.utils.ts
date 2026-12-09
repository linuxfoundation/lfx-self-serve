// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_DAY_MS, CAMPAIGN_ISO_DATE_REGEX, LINKEDIN_MIN_DAILY_BUDGET_USD, LINKEDIN_MIN_LIFETIME_BUDGET_USD } from '../constants/campaign.constants';
import type { LinkedInBudgetPlan, LinkedInBudgetPlanInput } from '../interfaces/campaign.interface';
import { roundUsdToCentsLikeGo } from './campaign-linkedin.utils';

/**
 * The LinkedIn budget over its flight (#6880): the per-day figure under the budget box, and LinkedIn's minimum, which
 * holds Create rather than leaving it to campaign-service's refusal. One place for the rules, tested as table rows.
 */

/** How long campaign-service puts a start that has already begun into the future (`startTimeBuffer`, 10 minutes). */
const LINKEDIN_START_BUFFER_MS = 10 * 60 * 1000;

/**
 * The days of a LinkedIn flight, counted as campaign-service's `linkedin.ValidateFixedScheduleLifetimeDates` counts them
 * (lfx-v2-campaign-service#633): the start is 00:00 UTC of the start date, or now plus 10 minutes once that has passed;
 * the end is the last millisecond of the end date, UTC; every UTC calendar day from start through end counts, inclusive.
 * `null` for dates that do not parse, or an end at or before the start, which campaign-service leaves to its own checks.
 */
export function linkedInFlightDays(startDate: string, endDate: string, nowMs: number): number | null {
  if (!CAMPAIGN_ISO_DATE_REGEX.test(startDate) || !CAMPAIGN_ISO_DATE_REGEX.test(endDate)) return null;
  const parsedStart = Date.parse(`${startDate}T00:00:00Z`);
  const parsedEnd = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(parsedStart) || Number.isNaN(parsedEnd)) return null;
  const startMs = parsedStart <= nowMs ? nowMs + LINKEDIN_START_BUFFER_MS : parsedStart;
  const endMs = parsedEnd + CAMPAIGN_DAY_MS - 1;
  if (endMs <= startMs) return null;
  const utcDay = (ms: number): number => Math.floor(ms / CAMPAIGN_DAY_MS);
  return utcDay(endMs) - utcDay(startMs) + 1;
}

/**
 * The LinkedIn budget's per-day figure and minimum, mirroring campaign-service, which checks the amount rounded to the
 * cent as it is sent:
 * - a daily budget needs LinkedIn's $10 (`linkedin.ValidateBudgetAmount`);
 * - a lifetime budget needs $100, and on fixed dates with no daily cap, max($100, $10 × flight days), since LinkedIn
 *   spreads it evenly over the flight and holds each day to $10 (`linkedinLifetimeFloor`, lfx-v2-campaign-service#633).
 *   A daily cap runs the campaign on a continuous schedule held by the cap's own $10 minimum, so only the $100 applies.
 * A budget that is not a positive number is left to `linkedInCreateRefusal`'s own $1 check.
 */
export function linkedInBudgetPlan(input: LinkedInBudgetPlanInput): LinkedInBudgetPlan {
  const flightDays = linkedInFlightDays(input.startDate, input.endDate, input.nowMs);
  const usable = Number.isFinite(input.budgetUsd) && input.budgetUsd > 0;
  const rounded = usable ? roundUsdToCentsLikeGo(input.budgetUsd) : 0;
  const perDayLine = usable && flightDays !== null ? linkedInPerDayLine(rounded, input.lifetimeBudget, flightDays) : null;

  if (!input.lifetimeBudget) {
    const minimumUsd = LINKEDIN_MIN_DAILY_BUDGET_USD;
    return { flightDays, minimumUsd, perDayLine, refusal: usable && rounded < minimumUsd ? `LinkedIn needs at least $${minimumUsd} a day.` : null };
  }
  if (input.dailyCapped || flightDays === null) {
    const minimumUsd = LINKEDIN_MIN_LIFETIME_BUDGET_USD;
    return {
      flightDays,
      minimumUsd,
      perDayLine,
      refusal: usable && rounded < minimumUsd ? `LinkedIn needs at least $${minimumUsd} for a lifetime budget.` : null,
    };
  }
  const minimumUsd = Math.max(LINKEDIN_MIN_LIFETIME_BUDGET_USD, LINKEDIN_MIN_DAILY_BUDGET_USD * flightDays);
  const refusal =
    usable && rounded < minimumUsd
      ? `LinkedIn needs at least $${formatUsd(minimumUsd)} for a ${flightDays}-day flight. Raise the budget or shorten the flight.`
      : null;
  return { flightDays, minimumUsd, perDayLine, refusal };
}

/** "About $6.67 a day over 45 days." for a lifetime budget; "$500 a day over 45 days, about $22,500 in total." for a daily one. */
function linkedInPerDayLine(budgetUsd: number, lifetime: boolean, days: number): string {
  const over = `over ${days} ${days === 1 ? 'day' : 'days'}`;
  if (lifetime) return `About $${formatUsd(Math.round((budgetUsd / days) * 100) / 100)} a day ${over}.`;
  return `$${formatUsd(budgetUsd)} a day ${over}, about $${formatUsd(Math.round(budgetUsd * days * 100) / 100)} in total.`;
}

/** Whole dollars without cents, otherwise two decimals, with thousands separators: "450", "6.67", "22,500". */
function formatUsd(amount: number): string {
  const cents = Number.isInteger(amount) ? 0 : 2;
  return amount.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: cents });
}
