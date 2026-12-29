// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HEALTH_METRICS_EVENT_GOAL_SHARES } from '../constants/health-metrics-events.constants';
import { formatHealthMetricsSmallPercent } from './health-metrics-table.utils';
import { formatCompact } from './number.utils';

import type { HealthMetricsEventPhase, HealthMetricsEventStatus } from '../interfaces/health-metrics-events.interface';

/** A registration goal of zero or less is no goal set; every registration-goal check reads it through here. */
export function hasHealthMetricsEventsGoal(goal: number | null): goal is number {
  return goal !== null && goal > 0;
}

/**
 * Whether an event has registration data: a count above zero. Opening the row of a held event without it opens the dialog
 * on Snapshot (the split button still opens the tab it names), and its trend says there is no registration data rather
 * than drawing an empty chart.
 */
export function hasHealthMetricsEventRegistrations(registrations: number | null): boolean {
  return registrations !== null && registrations > 0;
}

/**
 * An upcoming event's status from its forecast against its goal: the high forecast short of the goal is action required,
 * the average short of it at risk, else on track. `none` is a goal with no forecast yet, and `null` no goal (zero or less).
 */
export function resolveHealthMetricsEventForecastStatus(
  goal: number | null,
  forecastAvg: number | null,
  forecastHigh: number | null
): HealthMetricsEventStatus | 'none' | null {
  if (!hasHealthMetricsEventsGoal(goal)) return null;
  if (forecastAvg === null) return 'none';
  if (forecastHigh !== null && forecastHigh < goal) return 'action';

  return forecastAvg < goal ? 'atRisk' : 'onTrack';
}

/** A started event's status from its registrations against its goal, by `HEALTH_METRICS_EVENT_GOAL_SHARES`; `null` with no goal. */
export function resolveHealthMetricsEventGoalStatus(registrations: number, goal: number | null): HealthMetricsEventStatus | null {
  if (!hasHealthMetricsEventsGoal(goal)) return null;

  const share = registrations / goal;
  if (share >= HEALTH_METRICS_EVENT_GOAL_SHARES.reached) return 'onTrack';

  return share >= HEALTH_METRICS_EVENT_GOAL_SHARES.nearMiss ? 'atRisk' : 'action';
}

/**
 * Where an event the data has not closed stands on `today` (`YYYY-MM-DD`, the reader's date): upcoming before its start
 * day, then in progress, and on its end day its last day. No end date is a one-day event, and no start date reads as
 * upcoming. Past its end day it stays in progress until the data closes it, as the upcoming lists still show it then.
 */
export function resolveHealthMetricsEventPhase(startDate: string | null, endDate: string | null, today: string): HealthMetricsEventPhase {
  if (!startDate || startDate > today) return 'upcoming';

  return (endDate ?? startDate) === today ? 'last-day' : 'in-progress';
}

/**
 * The status an event the data has not closed shows: an upcoming event's forecast against its goal, a started event's
 * registrations against it (`null` while the count is unmeasured). `none` and `null` are as the forecast rule has them.
 */
export function resolveHealthMetricsEventPhaseStatus(
  phase: HealthMetricsEventPhase,
  goal: number | null,
  registrations: number | null,
  forecastAvg: number | null,
  forecastHigh: number | null
): HealthMetricsEventStatus | 'none' | null {
  if (phase === 'upcoming') return resolveHealthMetricsEventForecastStatus(goal, forecastAvg, forecastHigh);

  return registrations === null ? null : resolveHealthMetricsEventGoalStatus(registrations, goal);
}

/**
 * A started event's Goal progress, such as "84%", not capped; one decimal under 1%, as Health Metrics shows a percent,
 * and `null` with no goal or count. Whole percents round down, so the figure never reaches the 85% or 100% line before
 * the status does (84.5% reads "84%", not "85%").
 */
export function formatHealthMetricsEventGoalProgress(registrations: number | null, goal: number | null): string | null {
  if (registrations === null || !hasHealthMetricsEventsGoal(goal)) return null;

  const pct = (registrations * 100) / goal;
  return formatHealthMetricsSmallPercent(pct) ?? `${Math.floor(pct)}%`;
}

/**
 * An event's revenue in the one compact format the design gives it: the Past events table's Registration revenue, the
 * event dialog's metric and its Snapshot revenue rows. "$999", "$59.8K", "$1.07M": thousands keep one decimal and
 * millions two, with trailing zeros dropped. A figure that rounds up into the next unit reads in it, so 999,950 is "$1M",
 * never "$1000K".
 */
export function formatHealthMetricsEventMoney(value: number): string {
  if (!Number.isFinite(value)) return '$0';

  // Only a figure shown in whole dollars is rounded to them; a shortened one rounds once, from the exact amount.
  const abs = Math.abs(value);
  const dollars = Math.round(abs);
  if (dollars === 0) return '$0';

  const sign = value < 0 ? '-' : '';
  return dollars < 1_000 ? `${sign}$${dollars}` : formatCompact(Math.max(abs, 1_000), sign, '$', 2);
}
