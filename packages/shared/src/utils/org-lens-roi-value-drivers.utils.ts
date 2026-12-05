// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_ROI_VALUE_DRIVER_CATEGORIES, ORG_LENS_ROI_VALUE_DRIVERS_COLORS } from '../constants/org-lens-roi.constants';
import type { OrgLensRoiValueDriverBar, OrgLensRoiValueDriverRow } from '../interfaces/org-lens-roi.interface';

/** `+14.2%` / `-5.3%`; a rounded zero carries no sign so it never reads as a direction. */
export function formatSignedPercent(value: number, fractionDigits = 1): string {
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
 * decimal place for each factor of ten below 1%, capped at four so a freak bound cannot print a
 * label wider than its column.
 */
export function valueDriverTickDigits(bound: number): number {
  if (bound >= 10) return 0;
  if (bound >= 1) return 1;
  return Math.min(4, 1 + Math.ceil(-Math.log10(bound)));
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
