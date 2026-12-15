// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { linkedInBudgetPlan, linkedInFlightDays, linkedInFundedEndDate, linkedInNextFlightDayChangeMs } from './campaign-linkedin-budget.utils';

describe('linkedInFlightDays', () => {
  const now = Date.parse('2027-01-01T08:00:00Z');

  // Counted as campaign-service's ValidateFixedScheduleLifetimeDates counts them (cs#633): UTC start day through end day, inclusive.
  it.each<[string, string, string, number, number | null]>([
    ['a 45-day flight', '2027-02-01', '2027-03-17', now, 45],
    ['a one-day flight', '2027-02-01', '2027-02-01', now, 1],
    ['a start already past counts today', '2026-12-20', '2027-01-10', now, 10],
    ['a start today just before UTC midnight is nudged into tomorrow', '2027-01-01', '2027-01-02', Date.parse('2027-01-01T23:55:00Z'), 1],
    ['a flight already over', '2026-12-01', '2026-12-31', now, null],
    ['an end before the start', '2027-02-10', '2027-02-01', now, null],
    ['no end date yet', '2027-02-01', '', now, null],
    ['an unparseable date', '2027-02-01', '2027-13-45', now, null],
  ])('%s', (_name, start, end, nowMs, want) => {
    expect(linkedInFlightDays(start, end, nowMs)).toBe(want);
  });
});

describe('linkedInBudgetPlan', () => {
  const now = Date.parse('2027-01-01T08:00:00Z');
  const plan = (budgetUsd: number, lifetimeBudget: boolean, endDate = '2027-03-17', dailyCapped = false) =>
    linkedInBudgetPlan({ budgetUsd, lifetimeBudget, dailyCapped, startDate: '2027-02-01', endDate, nowMs: now });

  it.each<[string, number, boolean, string, boolean, number, string | null, string | null]>([
    [
      '$300 over 45 days is under the $450 floor',
      300,
      true,
      '2027-03-17',
      false,
      450,
      'LinkedIn needs at least $450 for a 45-day flight. Raise the budget or shorten the flight.',
      'About $6.67 a day over 45 days.',
    ],
    ['$450 over 45 days meets it', 450, true, '2027-03-17', false, 450, null, 'About $10 a day over 45 days.'],
    [
      'one cent short',
      449.99,
      true,
      '2027-03-17',
      false,
      450,
      'LinkedIn needs at least $450 for a 45-day flight. Raise the budget or shorten the flight.',
      'About $10 a day over 45 days.',
    ],
    [
      'a short flight is held to $100',
      99,
      true,
      '2027-02-05',
      false,
      100,
      'LinkedIn needs at least $100 for a 5-day flight. Raise the budget or shorten the flight.',
      'About $19.80 a day over 5 days.',
    ],
    [
      'a long flight names thousands',
      1000,
      true,
      '2027-12-31',
      false,
      3340,
      'LinkedIn needs at least $3,340 for a 334-day flight. Raise the budget or shorten the flight.',
      'About $2.99 a day over 334 days.',
    ],
    ['a daily cap leaves only the $100 lifetime minimum, and no even-spread line', 300, true, '2027-03-17', true, 100, null, null],
    ['a capped budget under $100', 99, true, '2027-03-17', true, 100, 'LinkedIn needs at least $100 for a lifetime budget.', null],
    ['a lifetime budget with no end date yet', 50, true, '', false, 100, 'LinkedIn needs at least $100 for a lifetime budget.', null],
    ['a daily budget at the $10 minimum', 10, false, '2027-02-01', false, 10, null, '$10 a day over 1 day, about $10 in total.'],
    [
      'a daily budget under it',
      9.99,
      false,
      '2027-03-17',
      false,
      10,
      'LinkedIn needs at least $10 a day.',
      '$9.99 a day over 45 days, about $449.55 in total.',
    ],
    ['a daily budget names its flight total', 500, false, '2027-03-17', false, 10, null, '$500 a day over 45 days, about $22,500 in total.'],
    ['an unusable budget is left to the $1 check', Number.NaN, true, '2027-03-17', false, 450, null, null],
  ])('%s', (_name, budget, lifetime, end, capped, minimumUsd, refusal, perDayLine) => {
    expect(plan(budget, lifetime, end, capped)).toMatchObject({ minimumUsd, refusal, perDayLine });
  });

  it('checks the amount rounded to the cent, as campaign-service sends it', () => {
    expect(plan(449.996, true).refusal).toBeNull();
  });
});

describe('linkedInNextFlightDayChangeMs', () => {
  it.each([
    ['mid-day: tonight at 23:50 UTC', '2027-01-01T12:00:00Z', '2027-01-01T23:50:00Z'],
    ['just before the boundary', '2027-01-01T23:49:59.999Z', '2027-01-01T23:50:00Z'],
    ['at the boundary: the next night', '2027-01-01T23:50:00Z', '2027-01-02T23:50:00Z'],
    ['after the boundary, before midnight', '2027-01-01T23:55:00Z', '2027-01-02T23:50:00Z'],
  ])('%s', (_name, now, want) => {
    expect(linkedInNextFlightDayChangeMs(Date.parse(now))).toBe(Date.parse(want));
  });

  // The Greptile case on #6887: $440 over 1 Jan to 14 Feb is held at 23:45 UTC (45 days, $450), and allowed once the
  // clock reaches the boundary this returns, where the start buffer moves the flight to 2 Jan (44 days, $440).
  it('is when the minimum falls as the flight loses its first day', () => {
    const at = (nowMs: number) =>
      linkedInBudgetPlan({ budgetUsd: 440, lifetimeBudget: true, dailyCapped: false, startDate: '2027-01-01', endDate: '2027-02-14', nowMs });
    const before = Date.parse('2027-01-01T23:45:00Z');
    expect(at(before)).toMatchObject({ flightDays: 45, minimumUsd: 450 });
    expect(at(before).refusal).not.toBeNull();
    const next = linkedInNextFlightDayChangeMs(before);
    expect(at(next - 1).flightDays).toBe(45);
    expect(at(next)).toMatchObject({ flightDays: 44, minimumUsd: 440, refusal: null });
  });
});

describe('linkedInFundedEndDate', () => {
  const now = Date.parse('2026-12-15T04:00:00Z');

  // The probe's case (#7204): $300 over a 728-day flight to KubeCon NA 2028 opens at 30 days instead.
  it.each<[string, number | null | undefined, string, string]>([
    ['a share that funds the whole flight keeps it', 3_000, '2027-03-15', '2027-03-15'],
    ['a far-off event moves to the funded days', 300, '2028-12-11', '2027-01-13'],
    ['a share funding exactly the flight keeps it', 300, '2027-01-13', '2027-01-13'],
    ['cents count as campaign-service rounds them', 309.99, '2028-12-11', '2027-01-13'],
    ['a share under the $100 lifetime minimum keeps it', 99, '2028-12-11', '2028-12-11'],
    ['no share keeps it', null, '2028-12-11', '2028-12-11'],
    ['an unset share keeps it', undefined, '2028-12-11', '2028-12-11'],
    ['a flight that cannot be counted keeps it', 300, '2026-12-01', '2026-12-01'],
  ])('%s', (_name, share, end, want) => {
    expect(linkedInFundedEndDate(share, '2026-12-15', end, now)).toBe(want);
  });

  it('gives a flight whose LinkedIn minimum the share meets', () => {
    const end = linkedInFundedEndDate(300, '2026-12-15', '2028-12-11', now);
    const plan = linkedInBudgetPlan({ budgetUsd: 300, lifetimeBudget: true, dailyCapped: false, startDate: '2026-12-15', endDate: end, nowMs: now });
    expect(plan).toMatchObject({ flightDays: 30, refusal: null });
  });
});
