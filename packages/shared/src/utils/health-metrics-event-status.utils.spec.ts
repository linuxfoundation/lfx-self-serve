// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  formatHealthMetricsEventGoalProgress,
  formatHealthMetricsEventMoney,
  hasHealthMetricsEventRegistrations,
  hasHealthMetricsEventsGoal,
  resolveHealthMetricsEventForecastStatus,
  resolveHealthMetricsEventGoalStatus,
  resolveHealthMetricsEventPhase,
  resolveHealthMetricsEventPhaseStatus,
} from './health-metrics-event-status.utils';

describe('hasHealthMetricsEventsGoal', () => {
  it('treats only a positive goal as set', () => {
    expect(hasHealthMetricsEventsGoal(450)).toBe(true);
    expect(hasHealthMetricsEventsGoal(0)).toBe(false);
    expect(hasHealthMetricsEventsGoal(-5)).toBe(false);
    expect(hasHealthMetricsEventsGoal(null)).toBe(false);
  });
});

describe('hasHealthMetricsEventRegistrations', () => {
  it('reads a count above zero as registration data, and none, zero or a negative count as no data', () => {
    expect(hasHealthMetricsEventRegistrations(1)).toBe(true);
    expect(hasHealthMetricsEventRegistrations(0)).toBe(false);
    expect(hasHealthMetricsEventRegistrations(null)).toBe(false);
    expect(hasHealthMetricsEventRegistrations(-3)).toBe(false);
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

describe('resolveHealthMetricsEventPhase', () => {
  // A three-day event, Nov 4–6.
  it.each([
    ['the day before it starts', '2026-11-03', 'upcoming'],
    ['its start day', '2026-11-04', 'in-progress'],
    ['a middle day', '2026-11-05', 'in-progress'],
    ['its end day', '2026-11-06', 'last-day'],
    ['the day after, before the data closes it', '2026-11-07', 'in-progress'],
  ] as const)('reads %s as %s', (_case, today, expected) => {
    expect(resolveHealthMetricsEventPhase('2026-11-04', '2026-11-06', today)).toBe(expected);
  });

  it('reads a one-day event, or one with no end date, as on its last day on its start day', () => {
    expect(resolveHealthMetricsEventPhase('2026-11-04', '2026-11-04', '2026-11-04')).toBe('last-day');
    expect(resolveHealthMetricsEventPhase('2026-11-04', null, '2026-11-04')).toBe('last-day');
  });

  it('reads an event with no start date as upcoming', () => {
    expect(resolveHealthMetricsEventPhase(null, '2026-11-06', '2026-11-05')).toBe('upcoming');
  });
});

describe('resolveHealthMetricsEventPhaseStatus', () => {
  it('reads an upcoming event by its forecast, not its registrations', () => {
    expect(resolveHealthMetricsEventPhaseStatus('upcoming', 1000, 1200, 800, 950)).toBe('action');
    expect(resolveHealthMetricsEventPhaseStatus('upcoming', 1000, 10, null, null)).toBe('none');
  });

  it.each(['in-progress', 'last-day'] as const)('reads a %s event by its registrations against the goal, ignoring the forecast', (phase) => {
    expect(resolveHealthMetricsEventPhaseStatus(phase, 1000, 1000, 500, 600)).toBe('onTrack');
    expect(resolveHealthMetricsEventPhaseStatus(phase, 1000, 850, 2000, 2400)).toBe('atRisk');
    expect(resolveHealthMetricsEventPhaseStatus(phase, 1000, 849, null, null)).toBe('action');
  });

  it('gives a started event no status with no goal or no count', () => {
    expect(resolveHealthMetricsEventPhaseStatus('in-progress', null, 900, 900, 1000)).toBeNull();
    expect(resolveHealthMetricsEventPhaseStatus('in-progress', 1000, null, 900, 1000)).toBeNull();
  });
});

describe('formatHealthMetricsEventGoalProgress', () => {
  it('rounds the share of the goal down to a whole percent, so it never reaches a line the status has not, and does not cap it', () => {
    expect(formatHealthMetricsEventGoalProgress(845, 1000)).toBe('84%');
    expect(formatHealthMetricsEventGoalProgress(996, 1000)).toBe('99%');
    expect(formatHealthMetricsEventGoalProgress(850, 1000)).toBe('85%');
    expect(formatHealthMetricsEventGoalProgress(1124, 1000)).toBe('112%');
    expect(formatHealthMetricsEventGoalProgress(0, 1000)).toBe('0%');
  });

  it('shows a share under 1% with one decimal, so a few registrations never read as none', () => {
    expect(formatHealthMetricsEventGoalProgress(4, 1000)).toBe('0.4%');
  });

  it('is null with no goal or no count', () => {
    expect(formatHealthMetricsEventGoalProgress(845, null)).toBeNull();
    expect(formatHealthMetricsEventGoalProgress(845, 0)).toBeNull();
    expect(formatHealthMetricsEventGoalProgress(null, 1000)).toBeNull();
  });
});

describe('formatHealthMetricsEventMoney', () => {
  it('keeps one decimal for thousands and two for millions, dropping trailing zeros, as the design does', () => {
    expect(formatHealthMetricsEventMoney(59812)).toBe('$59.8K');
    expect(formatHealthMetricsEventMoney(12345)).toBe('$12.3K');
    expect(formatHealthMetricsEventMoney(12000)).toBe('$12K');
    expect(formatHealthMetricsEventMoney(1070000)).toBe('$1.07M');
    expect(formatHealthMetricsEventMoney(1074000)).toBe('$1.07M');
    expect(formatHealthMetricsEventMoney(1500000)).toBe('$1.5M');
    expect(formatHealthMetricsEventMoney(1000000)).toBe('$1M');
  });

  it('shows whole dollars under a thousand, and $0 for nothing', () => {
    expect(formatHealthMetricsEventMoney(999)).toBe('$999');
    expect(formatHealthMetricsEventMoney(42.4)).toBe('$42');
    expect(formatHealthMetricsEventMoney(0)).toBe('$0');
    expect(formatHealthMetricsEventMoney(0.4)).toBe('$0');
    expect(formatHealthMetricsEventMoney(-0.4)).toBe('$0');
    expect(formatHealthMetricsEventMoney(Number.NaN)).toBe('$0');
  });

  it('moves a figure that rounds up into the next unit, never "$1000K"', () => {
    expect(formatHealthMetricsEventMoney(999.6)).toBe('$1K');
    expect(formatHealthMetricsEventMoney(999950)).toBe('$1M');
    expect(formatHealthMetricsEventMoney(999995000)).toBe('$1B');
  });

  it('rounds a shortened figure once, from the exact amount, never from whole dollars first', () => {
    expect(formatHealthMetricsEventMoney(1249.6)).toBe('$1.2K');
    expect(formatHealthMetricsEventMoney(1074999.6)).toBe('$1.07M');
  });

  it('keeps the sign of a negative figure', () => {
    expect(formatHealthMetricsEventMoney(-59812)).toBe('-$59.8K');
    expect(formatHealthMetricsEventMoney(-999.6)).toBe('-$1K');
  });
});
