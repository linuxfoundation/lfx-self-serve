// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignMonitorBudgetText } from './campaign-monitor-budget.utils';

const usd = (n: number): string => `$${n.toFixed(2)}`;

describe('campaignMonitorBudgetText', () => {
  it.each([
    { name: 'total budget', total: 500, daily: 0, text: '$500.00' },
    { name: 'daily budget when there is no total', total: 0, daily: 25, text: '$25.00' },
    { name: 'total before daily', total: 500, daily: 25, text: '$500.00' },
    { name: 'neither known: a dash, not $0.00', total: 0, daily: 0, text: '—' },
    { name: 'negative or non-finite is not a budget', total: Number.NaN, daily: -1, text: '—' },
  ])('$name', ({ total, daily, text }) => {
    expect(campaignMonitorBudgetText(total, daily, usd)).toBe(text);
  });
});
