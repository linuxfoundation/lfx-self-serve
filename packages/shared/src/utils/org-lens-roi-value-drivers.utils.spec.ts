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

  it('keeps the five ticks distinct when the whole portfolio sits within a fraction of a percent', () => {
    const tinyRows = [
      { category: 'Revenue Boosters', pctDeviation: 0.04 },
      { category: 'Strategic', pctDeviation: 0.02 },
      { category: 'Risk Mitigation', pctDeviation: -0.03 },
    ];
    const bound = valueDriverAxisBound(tinyRows);
    const digits = valueDriverTickDigits(bound);
    const ticks = [-bound, -bound / 2, bound / 2, bound].map((value) => formatSignedPercent(value, digits));

    expect(bound).toBe(0.04);
    expect(new Set(ticks).size).toBe(4);
    // Every bar reads its own figure too, so a label never says 0.0% beside a bar that fills the plot.
    expect(buildValueDriverBars(tinyRows, digits).map((bar) => bar.label)).toEqual(['+0.040%', '+0.020%', '-0.030%']);
  });

  it('keeps fixed-point labels down to a bound of a thousandth of a percent', () => {
    expect(valueDriverTickDigits(0.001)).toBe(4);
    expect(formatSignedPercent(0.001, 4)).toBe('+0.0010%');
    expect(formatSignedPercent(0.0005, 4)).toBe('+0.0005%');
  });

  it('falls back to scientific notation where no fixed-point label could carry the bound', () => {
    // One order of magnitude below the fixed-point range. Capping the decimals at four printed every
    // one of these as `0.0000%` while their bars still filled different fractions of the plot (#6682).
    const minuteRows = [
      { category: 'Revenue Boosters', pctDeviation: 0.00004 },
      { category: 'Strategic', pctDeviation: 0.00002 },
      { category: 'Prosocial', pctDeviation: 0 },
      { category: 'Risk Mitigation', pctDeviation: -0.00003 },
    ];
    const bound = valueDriverAxisBound(minuteRows);
    const digits = valueDriverTickDigits(bound);
    const ticks = [-bound, -bound / 2, bound / 2, bound].map((value) => formatSignedPercent(value, digits));

    expect(bound).toBe(0.00004);
    expect(digits).toBeGreaterThan(4);
    expect(ticks).toEqual(['-4.0e-5%', '-2.0e-5%', '+2.0e-5%', '+4.0e-5%']);
    // The longest bar reaches the plot edge, so its label must not read as nothing.
    expect(buildValueDriverBars(minuteRows, digits).map((bar) => bar.label)).toEqual(['+4.0e-5%', '+2.0e-5%', '0%', '-3.0e-5%']);
  });

  it('keeps a decimal on the bar labels even where the axis prints whole percent', () => {
    // The chart passes `Math.max(1, valueDriverTickDigits(bound))`: at a bound of 14.2 the ticks round to
    // ±14% / ±7%, but the bar still has to say +14.2%.
    expect(valueDriverTickDigits(14.2)).toBe(0);
    expect(buildValueDriverBars(rows, Math.max(1, valueDriverTickDigits(14.2)))[0].label).toBe('+14.2%');
  });

  it('orders bars by deviation and colors by sign', () => {
    const bars = buildValueDriverBars(rows);
    expect(bars.map((bar) => bar.category)).toEqual(['Revenue Boosters', 'Strategic', 'Prosocial', 'Risk Mitigation', 'Direct Cost Savings']);
    expect(bars[0].subtitle).toBe('Productivity, standards');
    expect(bars[0].color).not.toBe(bars[4].color);
    expect(bars[4].label).toBe('-9.7%');
  });
});
