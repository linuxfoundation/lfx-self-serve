// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HEALTH_METRICS_EVENT_GOAL_SHARES } from '../constants/health-metrics-events.constants';

import type { HealthMetricsEventStatus } from '../interfaces/health-metrics-events.interface';

/**
 * An upcoming event's status from its forecast against its goal: the high forecast short of the goal is action required,
 * the average short of it at risk, else on track. `none` is a goal with no forecast yet, and `null` no goal.
 */
export function resolveHealthMetricsEventForecastStatus(
  goal: number | null,
  forecastAvg: number | null,
  forecastHigh: number | null
): HealthMetricsEventStatus | 'none' | null {
  if (goal === null) return null;
  if (forecastAvg === null) return 'none';
  if (forecastHigh !== null && forecastHigh < goal) return 'action';

  return forecastAvg < goal ? 'atRisk' : 'onTrack';
}

/** A started event's status from its registrations against its goal, by `HEALTH_METRICS_EVENT_GOAL_SHARES`. */
export function resolveHealthMetricsEventGoalStatus(registrations: number, goal: number): HealthMetricsEventStatus {
  const share = registrations / goal;
  if (share >= HEALTH_METRICS_EVENT_GOAL_SHARES.reached) return 'onTrack';

  return share >= HEALTH_METRICS_EVENT_GOAL_SHARES.nearMiss ? 'atRisk' : 'action';
}
