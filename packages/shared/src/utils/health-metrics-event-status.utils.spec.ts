// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { hasHealthMetricsEventsGoal, resolveHealthMetricsEventForecastStatus, resolveHealthMetricsEventGoalStatus } from './health-metrics-event-status.utils';

describe('hasHealthMetricsEventsGoal', () => {
  it('treats only a positive goal as set', () => {
    expect(hasHealthMetricsEventsGoal(450)).toBe(true);
    expect(hasHealthMetricsEventsGoal(0)).toBe(false);
    expect(hasHealthMetricsEventsGoal(-5)).toBe(false);
    expect(hasHealthMetricsEventsGoal(null)).toBe(false);
  });
});

describe('resolveHealthMetricsEventForecastStatus', () => {
  it.each([
    ['no goal', null, 900, 1100, null],
    ['a goal of zero', 0, 900, 1100, null],
    ['a goal but no forecast yet', 1000, null, null, 'none'],
    ['the high forecast short of the goal', 1000, 800, 950, 'action'],
    ['the average short of the goal, the high reaching it', 1000, 950, 1000, 'atRisk'],
    ['the average short of the goal, with no high', 1000, 950, null, 'atRisk'],
    ['the average reaching the goal', 1000, 1000, 1200, 'onTrack'],
  ] as const)('reads %s', (_case, goal, average, high, expected) => {
    expect(resolveHealthMetricsEventForecastStatus(goal, average, high)).toBe(expected);
  });
});

describe('resolveHealthMetricsEventGoalStatus', () => {
  it.each([
    [1200, 'onTrack'],
    [1000, 'onTrack'],
    [999, 'atRisk'],
    [850, 'atRisk'],
    [849, 'action'],
    [0, 'action'],
  ] as const)('reads %i registrations against a goal of 1,000 as %s', (registrations, expected) => {
    expect(resolveHealthMetricsEventGoalStatus(registrations, 1000)).toBe(expected);
  });

  it.each([null, 0, -5])('reads a goal of %s as no goal', (goal) => {
    expect(resolveHealthMetricsEventGoalStatus(10, goal)).toBeNull();
  });
});
