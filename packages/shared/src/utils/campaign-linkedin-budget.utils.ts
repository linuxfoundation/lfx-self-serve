// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_DAY_MS,
  CAMPAIGN_ISO_DATE_REGEX,
  LINKEDIN_MIN_DAILY_BUDGET_USD,
  LINKEDIN_MIN_LIFETIME_BUDGET_USD,
  LINKEDIN_START_TIME_BUFFER_MS,
} from '../constants/campaign.constants';
import type { LinkedInBudgetPlan, LinkedInBudgetPlanInput } from '../interfaces/campaign.interface';
import { roundUsdToCentsLikeGo } from './campaign-linkedin.utils';

/**
 * The LinkedIn budget over its flight (#6880): the per-day figure under the budget box, and LinkedIn's minimum, which
 * holds Create rather than leaving it to campaign-service's refusal. One place for the rules, tested as table rows.
 */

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
  const startMs = parsedStart <= nowMs ? nowMs + LINKEDIN_START_TIME_BUFFER_MS : parsedStart;
  const endMs = parsedEnd + CAMPAIGN_DAY_MS - 1;
  if (endMs <= startMs) return null;
  const utcDay = (ms: number): number => Math.floor(ms / CAMPAIGN_DAY_MS);
  return utcDay(endMs) - utcDay(startMs) + 1;
}

/**
 * The next moment the day `linkedInFlightDays` counts the flight from can change: the UTC midnight minus campaign-service's
 * 10-minute start buffer, strictly after `nowMs`. A start that has already begun counts from now plus the buffer, so the
 * flight loses its first day there, and an end date can pass there too. The Implement tab refreshes its clock at this
 * moment, so LinkedIn's minimum falls when the flight shortens without the operator touching the form (#6880).
 */
export function linkedInNextFlightDayChangeMs(nowMs: number): number {
  return (Math.floor((nowMs + LINKEDIN_START_TIME_BUFFER_MS) / CAMPAIGN_DAY_MS) + 1) * CAMPAIGN_DAY_MS - LINKEDIN_START_TIME_BUFFER_MS;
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
  // A daily cap is what campaign-service sends LinkedIn as the campaign's daily budget, on a continuous schedule, so an
  // even spread over the flight would claim more a day than the cap allows: no line then (#6887 review).
  const capped = input.lifetimeBudget && input.dailyCapped;
  const perDayLine = usable && flightDays !== null && !capped ? linkedInPerDayLine(rounded, input.lifetimeBudget, flightDays) : null;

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

/**
 * The end date a brief's flight opens with once LinkedIn's share is counted (#7204): `endDate` itself when the share funds
 * LinkedIn's $10 a day over the whole flight, else the end moved earlier to the most days the share funds at $10 a day.
 *
 * The flight runs to the event's first day (#1614), which can be years out, and LinkedIn refuses a fixed-date lifetime
 * budget under $10 × flight days (`linkedInBudgetPlan`), so a far-off event opened with Create held until the operator
 * moved the end date by hand. The end date is the one control every platform's create reads, so moving it shortens the
 * others too; that is what the operator had to do anyway, and every other platform's budget then spreads over fewer days.
 *
 * Kept as it is when it cannot help: no share, a share under LinkedIn's $100 lifetime minimum (no flight funds it), or a
 * flight `linkedInFlightDays` cannot count. Days are counted as `linkedInFlightDays` counts them, so the moved end gives
 * exactly the funded days.
 */
export function linkedInFundedEndDate(shareUsd: number | null | undefined, startDate: string, endDate: string, nowMs: number): string {
  if (typeof shareUsd !== 'number' || !Number.isFinite(shareUsd)) return endDate;
  const share = roundUsdToCentsLikeGo(shareUsd);
  const days = linkedInFlightDays(startDate, endDate, nowMs);
  if (days === null || share < LINKEDIN_MIN_LIFETIME_BUDGET_USD) return endDate;
  const funded = Math.floor(share / LINKEDIN_MIN_DAILY_BUDGET_USD);
  if (funded >= days) return endDate;
  return new Date(Date.parse(`${endDate}T00:00:00Z`) - (days - funded) * CAMPAIGN_DAY_MS).toISOString().slice(0, 10);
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
