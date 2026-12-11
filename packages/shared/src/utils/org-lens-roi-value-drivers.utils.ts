// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_ROI_VALUE_DRIVER_CATEGORIES, ORG_LENS_ROI_VALUE_DRIVERS_COLORS } from '../constants/org-lens-roi.constants';
import type { OrgLensRoiValueDriverBar, OrgLensRoiValueDriverRow } from '../interfaces/org-lens-roi.interface';

/**
 * The most decimal places a fixed-point label is allowed. Past it the label would be wider than its
 * column, so the figure is written in scientific notation instead.
 */
const MAX_FIXED_FRACTION_DIGITS = 4;

/**
 * `+14.2%` / `-5.3%`; a rounded zero carries no sign so it never reads as a direction. Past
 * `MAX_FIXED_FRACTION_DIGITS` places — a portfolio whose largest deviation is under 0.001% — a
 * fixed-point label would round every figure in the chart to zero while the bars beside them still
 * differ visibly, so the figure is written in scientific notation (`+4.0e-5%`). Unlovely, but it is
 * the only honest label at that magnitude, and its width does not grow with the exponent (#6682).
 */
export function formatSignedPercent(value: number, fractionDigits = 1): string {
  if (fractionDigits > MAX_FIXED_FRACTION_DIGITS) {
    if (value === 0) return '0%';
    return `${value > 0 ? '+' : '-'}${Math.abs(value).toExponential(1)}%`;
  }

  const rounded = Number(value.toFixed(fractionDigits));
  if (rounded === 0) return `${(0).toFixed(fractionDigits)}%`;
  return `${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toFixed(fractionDigits)}%`;
}

/**
 * A symmetric axis bound: the largest deviation in either direction, so the longest bar — positive or
 * negative — reaches the plot edge whatever the scale of the portfolio's figures, and zero stays the
 * visual centre. Symmetric rather than per-side, so a +9% bar still draws twice a -4.5% one. The axis
 * labels carry the true magnitudes, so a near-average portfolio filling the plot still reads honestly
 * (#6682). Falls back to 1 when every bar is zero, so the bound can always be divided by.
 */
export function valueDriverAxisBound(rows: OrgLensRoiValueDriverRow[]): number {
  const max = Math.max(0, ...rows.map((row) => Math.abs(row.pctDeviation)));
  return max > 0 ? max : 1;
}

/**
 * Decimals for the axis ticks and the bar labels. The bound is the data's own maximum rather than a
 * round step, so it can be any magnitude: whole percent would print two different half-steps (±4.6
 * and ±5.4) as the same ±5%, and one decimal would collapse a portfolio whose largest deviation is
 * 0.04 into five labels all reading `0.0%` beside five bars of visibly different length. So add a
 * decimal place for each factor of ten below 1%, with no ceiling — a count capped at four brought
 * the same collapse back one order of magnitude further down, where a bound of 0.00004 printed
 * every tick and every bar as `0.0000%`. Nothing upstream rounds `pctDeviation`, so there is no
 * floor on how small a bound can be; `formatSignedPercent` keeps the labels narrow instead, by
 * switching to scientific notation past `MAX_FIXED_FRACTION_DIGITS` (#6682).
 */
export function valueDriverTickDigits(bound: number): number {
  if (bound >= 10) return 0;
  if (bound >= 1) return 1;
  return 1 + Math.ceil(-Math.log10(bound));
}

/**
 * Largest positive deviation first, as the chart reads top-down; unknown categories get no subtitle.
 * `fractionDigits` is the caller's: the chart passes the axis precision raised to at least one, so a bar
 * reads as a figure in its own right while never printing fewer places than the axis beneath it.
 */
export function buildValueDriverBars(rows: OrgLensRoiValueDriverRow[], fractionDigits = 1): OrgLensRoiValueDriverBar[] {
  const subtitles = new Map<string, string>(ORG_LENS_ROI_VALUE_DRIVER_CATEGORIES.map((entry) => [entry.category, entry.subtitle]));
  return [...rows]
    .sort((a, b) => b.pctDeviation - a.pctDeviation)
    .map((row) => ({
      ...row,
      subtitle: subtitles.get(row.category) ?? '',
      color: row.pctDeviation >= 0 ? ORG_LENS_ROI_VALUE_DRIVERS_COLORS.moreThanAverage : ORG_LENS_ROI_VALUE_DRIVERS_COLORS.lessThanAverage,
      label: formatSignedPercent(row.pctDeviation, fractionDigits),
    }));
}
