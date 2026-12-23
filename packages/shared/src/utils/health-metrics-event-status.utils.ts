// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HEALTH_METRICS_EVENT_GOAL_SHARES } from '../constants/health-metrics-events.constants';

import type { HealthMetricsEventStatus } from '../interfaces/health-metrics-events.interface';

/** A registration goal of zero or less is no goal set; every registration-goal check reads it through here. */
export function hasHealthMetricsEventsGoal(goal: number | null): goal is number {
  return goal !== null && goal > 0;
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
