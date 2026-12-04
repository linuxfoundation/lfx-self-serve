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
 * Decimals for the axis tick labels. The bound is now the data's own maximum rather than a round
 * step, so whole percent would print two different half-steps (±4.6 and ±5.4) as the same ±5%.
 */
export function valueDriverTickDigits(bound: number): number {
  return bound < 10 ? 1 : 0;
}

/** Largest positive deviation first, as the chart reads top-down; unknown categories get no subtitle. */
export function buildValueDriverBars(rows: OrgLensRoiValueDriverRow[]): OrgLensRoiValueDriverBar[] {
  const subtitles = new Map<string, string>(ORG_LENS_ROI_VALUE_DRIVER_CATEGORIES.map((entry) => [entry.category, entry.subtitle]));
  return [...rows]
    .sort((a, b) => b.pctDeviation - a.pctDeviation)
    .map((row) => ({
      ...row,
      subtitle: subtitles.get(row.category) ?? '',
      color: row.pctDeviation >= 0 ? ORG_LENS_ROI_VALUE_DRIVERS_COLORS.moreThanAverage : ORG_LENS_ROI_VALUE_DRIVERS_COLORS.lessThanAverage,
      label: formatSignedPercent(row.pctDeviation),
    }));
}
