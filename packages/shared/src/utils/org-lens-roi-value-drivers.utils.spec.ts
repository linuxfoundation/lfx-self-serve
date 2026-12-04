// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildValueDriverBars, formatSignedPercent, valueDriverAxisBound, valueDriverTickDigits } from './org-lens-roi-value-drivers.utils';

const rows = [
  { category: 'Direct Cost Savings', pctDeviation: -9.7 },
  { category: 'Revenue Boosters', pctDeviation: 14.2 },
  { category: 'Risk Mitigation', pctDeviation: -5.3 },
  { category: 'Strategic', pctDeviation: 6.8 },
  { category: 'Prosocial', pctDeviation: 1.9 },
];

describe('org-lens-roi-value-drivers.utils', () => {
  it('formats signed percentages', () => {
    expect(formatSignedPercent(14.24)).toBe('+14.2%');
    expect(formatSignedPercent(-5.3)).toBe('-5.3%');
    expect(formatSignedPercent(-0.04)).toBe('0.0%');
  });

  it('scales the bound to the longest bar, in either direction', () => {
    expect(valueDriverAxisBound(rows)).toBe(14.2);
    expect(valueDriverAxisBound([{ category: 'Strategic', pctDeviation: 0.5 }])).toBe(0.5);
    expect(valueDriverAxisBound([{ category: 'Strategic', pctDeviation: -34 }])).toBe(34);
    // The longest bar is the negative one here, so it sets the bound.
    expect(
      valueDriverAxisBound([
        { category: 'Strategic', pctDeviation: 2 },
        { category: 'Prosocial', pctDeviation: -8.5 },
      ])
    ).toBe(8.5);
  });

  it('keeps the bound divisible when there is nothing to scale', () => {
    expect(valueDriverAxisBound([])).toBe(1);
    expect(valueDriverAxisBound([{ category: 'Strategic', pctDeviation: 0 }])).toBe(1);
  });

  it('shows a decimal on the axis only while the bound is small enough to need one', () => {
    expect(valueDriverTickDigits(14.2)).toBe(0);
    expect(valueDriverTickDigits(10)).toBe(0);
    expect(valueDriverTickDigits(9.2)).toBe(1);
    expect(valueDriverTickDigits(1)).toBe(1);
  });

  it('orders bars by deviation and colors by sign', () => {
    const bars = buildValueDriverBars(rows);
    expect(bars.map((bar) => bar.category)).toEqual(['Revenue Boosters', 'Strategic', 'Prosocial', 'Risk Mitigation', 'Direct Cost Savings']);
    expect(bars[0].subtitle).toBe('Productivity, standards');
    expect(bars[0].color).not.toBe(bars[4].color);
    expect(bars[4].label).toBe('-9.7%');
  });
});
