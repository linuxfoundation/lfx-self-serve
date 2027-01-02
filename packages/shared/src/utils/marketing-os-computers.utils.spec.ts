// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  marketingOsAwakeTime,
  marketingOsComputeCost,
  marketingOsComputerLimitsForm,
  marketingOsGroupComputeUsage,
  marketingOsParseComputerLimits,
  marketingOsUsd,
} from './marketing-os-computers.utils';

const limits = { revision: 3, awake: 5, monthlyBudget: null, personHours: null, idleMinutes: 30, warnPercent: 80 };
const maximum = { awake: 10, monthlyBudget: 200 };

describe('computer limits form', () => {
  it('keeps "no limit" and 0 apart in both directions', () => {
    const form = marketingOsComputerLimitsForm(limits);
    expect(form.monthlyBudget).toBe('');
    expect(marketingOsParseComputerLimits(form, 3, maximum)).toEqual({ errors: {}, limits });
    expect(marketingOsParseComputerLimits({ ...form, monthlyBudget: '0', personHours: '0' }, 3, maximum).limits).toMatchObject({
      monthlyBudget: 0,
      personHours: 0,
    });
    expect(marketingOsComputerLimitsForm({ ...limits, monthlyBudget: 0 }).monthlyBudget).toBe('0');
    expect(marketingOsComputerLimitsForm({ ...limits, monthlyBudget: 1.5 }).monthlyBudget).toBe('1.50');
    expect(marketingOsComputerLimitsForm({ ...limits, monthlyBudget: 1500 }).monthlyBudget).toBe('1500');
  });

  it('names each field that is out of range and returns nothing to save', () => {
    const result = marketingOsParseComputerLimits({ awake: '11', monthlyBudget: '200.5', personHours: '1.5', idleMinutes: '9', warnPercent: '' }, 3, maximum);
    expect(Object.keys(result.errors).sort()).toEqual(['awake', 'idleMinutes', 'monthlyBudget', 'personHours', 'warnPercent']);
    expect(result.limits).toBeNull();
    expect(result.errors.awake).toContain('0 to 10');
  });

  it.each(['1,50', '1,500', '1.500,00', ',', '.', '1.', '.5', '1.505', '1e3', '-1', '$5', '1 500'])(
    'refuses the budget "%s" instead of guessing',
    (monthlyBudget) => {
      const result = marketingOsParseComputerLimits({ ...marketingOsComputerLimitsForm(limits), monthlyBudget }, 3, { awake: 10, monthlyBudget: null });
      expect(result.limits).toBeNull();
      expect(result.errors.monthlyBudget).toContain('such as 1500 or 1.50');
    }
  );

  it.each([
    ['', null],
    ['  ', null],
    ['0', 0],
    ['1.50', 1.5],
    ['1.5', 1.5],
    [' 1500 ', 1500],
    ['0.01', 0.01],
  ])('reads the budget "%s" as %s', (monthlyBudget, expected) => {
    const result = marketingOsParseComputerLimits({ ...marketingOsComputerLimitsForm(limits), monthlyBudget }, 3, { awake: 10, monthlyBudget: null });
    expect(result.errors).toEqual({});
    expect(result.limits?.monthlyBudget).toBe(expected);
  });
});

describe('compute usage', () => {
  const rows = [
    { day: '2026-12-30', personId: 'ana', botId: 'brand', computer: 'person', seconds: 3600, cost: null },
    { day: '2026-12-31', personId: 'ana', botId: null, computer: 'person', seconds: 1800, cost: 0.5 },
    { day: '2026-12-31', personId: 'bo', botId: 'brand', computer: 'agent:brand', seconds: 60, cost: 0.02 },
  ];

  it('adds up by person, Agent and day, and keeps unpriced time apart', () => {
    expect(marketingOsGroupComputeUsage(rows, 'person')).toEqual([
      { key: 'ana', name: 'ana', seconds: 5400, cost: 0.5, unpricedSeconds: 3600 },
      { key: 'bo', name: 'bo', seconds: 60, cost: 0.02, unpricedSeconds: 0 },
    ]);
    expect(marketingOsGroupComputeUsage(rows, 'agent').map((group) => group.name)).toEqual(['Brand Manager', 'Started by a person']);
    expect(marketingOsGroupComputeUsage(rows, 'day').map((group) => group.key)).toEqual(['2026-12-31', '2026-12-30']);
  });

  it('never shows an unknown cost as zero', () => {
    expect(marketingOsComputeCost({ cost: null, unpricedSeconds: 60 })).toBe('Rate not set');
    expect(marketingOsComputeCost({ cost: 0.5, unpricedSeconds: 60 })).toBe('$0.50 + unpriced time');
    expect(marketingOsComputeCost({ cost: null, unpricedSeconds: 0 })).toBe('$0.00');
    expect(marketingOsUsd(0.004)).toBe('Less than $0.01');
  });

  it('writes awake time in words', () => {
    expect([0, 20, 300, 3600, 11100].map(marketingOsAwakeTime)).toEqual(['0 min', 'Less than 1 min', '5 min', '1 h', '3 h 5 min']);
  });
});
