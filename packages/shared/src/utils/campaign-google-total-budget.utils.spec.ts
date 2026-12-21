// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleBudgetForPeriod,
  googleTotalBudgetField,
  googleTotalBudgetFlightError,
  googleTotalBudgetHeldMessage,
  googleTotalBudgetRefusal,
} from './campaign-google-total-budget.utils';

describe('googleTotalBudgetRefusal', () => {
  it.each([
    ['absent, flag off', undefined, false, 'search', '', '', null],
    ['false, flag off', false, false, 'display', '', '', null],
    ['search, 3 days', true, true, 'search', '2027-01-01', '2027-01-03', null],
    ['search, 90 days', true, true, 'search', '2027-01-01', '2027-03-31', null],
    ['performance max', true, true, 'performance-max', '2027-01-01', '2027-01-31', null],
    ['demand gen, a year', true, true, 'demand-gen', '2027-01-01', '2027-12-31', null],
    ['flag off', true, false, 'search', '2027-01-01', '2027-01-31', 'not enabled on this deployment'],
    ['not a boolean', 'yes', true, 'search', '2027-01-01', '2027-01-31', 'must be true or false'],
    ['display', true, true, 'display', '2027-01-01', '2027-01-31', 'not on Display campaigns'],
    ['video', true, true, 'video', '2027-01-01', '2027-01-31', 'only on Search, Performance Max and Demand Gen'],
    ['no end date', true, true, 'search', '2027-01-01', '', 'needs a start date and an end date'],
    ['no start date', true, true, 'search', ' ', '2027-01-10', 'needs a start date and an end date'],
    ['reversed', true, true, 'search', '2027-01-10', '2027-01-01', 'end on or after the start'],
    ['2 days', true, true, 'search', '2027-01-01', '2027-01-02', 'this one is 2'],
    ['search, 91 days', true, true, 'search', '2027-01-01', '2027-04-01', '3 to 90 days'],
    ['demand gen, over a year', true, true, 'demand-gen', '2027-01-01', '2028-01-01', '3 to 365 days'],
  ])('%s', (_label, value, enabled, channel, start, end, expected) => {
    const refusal = googleTotalBudgetRefusal(value, enabled, channel, start, end);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('googleTotalBudgetFlightError', () => {
  it('is the flight rule alone', () => {
    expect(googleTotalBudgetFlightError('search', '2027-01-01', '2027-01-03')).toBeNull();
    expect(googleTotalBudgetFlightError('search', '2027-01-01', '')).toContain('end date');
  });
});

describe('googleTotalBudgetField', () => {
  it.each([
    ['search', true, { lifetimeBudget: true }],
    ['demand-gen', true, { lifetimeBudget: true }],
    ['search', false, {}],
    ['search', undefined, {}],
    ['display', true, {}],
  ])('on %s sends %o as %o', (channel, value, expected) => {
    expect(googleTotalBudgetField(channel, value)).toEqual(expected);
  });
});

describe('googleTotalBudgetHeldMessage', () => {
  it('says nothing for a daily budget, or when the total can be sent', () => {
    expect(googleTotalBudgetHeldMessage(false, false, false)).toBeNull();
    expect(googleTotalBudgetHeldMessage(true, true, true)).toBeNull();
  });

  it('names a firm no, an unanswered capability and an unsupported type differently', () => {
    expect(googleTotalBudgetHeldMessage(true, false, false)).toContain('not available on this deployment');
    expect(googleTotalBudgetHeldMessage(true, null, false)).toContain('Could not confirm');
    expect(googleTotalBudgetHeldMessage(true, true, false)).toContain('takes only a daily budget');
  });
});

describe('googleBudgetForPeriod', () => {
  it.each([
    ['daily to total over 10 days', 50, true, '2027-01-01', '2027-01-10', 500],
    ['total to daily over 10 days', 3000, false, '2027-01-01', '2027-01-10', 300],
    ['total to daily rounds down to the cent', 100, false, '2027-01-01', '2027-01-03', 33.33],
    ['a typed string amount', '20', true, '2027-01-01', '2027-01-03', 60],
    ['no amount', null, true, '2027-01-01', '2027-01-03', null],
    ['zero', 0, false, '2027-01-01', '2027-01-03', null],
    ['no end date', 50, true, '2027-01-01', '', null],
    ['a reversed flight', 50, true, '2027-01-03', '2027-01-01', null],
  ])('%s', (_label, amount, toTotal, start, end, expected) => {
    expect(googleBudgetForPeriod(amount, toTotal, start, end)).toBe(expected);
  });
});
