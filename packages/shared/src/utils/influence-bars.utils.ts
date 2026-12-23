// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { INFLUENCE_BAND_BAR_FILL_CLASS, INFLUENCE_BAND_BAR_FILL_CLASS_LIGHT, INFLUENCE_BAND_RANK } from '../constants/org-lens-projects.constants';
import type { InfluenceBand, OrgProjectsSignalBar } from '../interfaces/org-lens-projects.interface';

/**
 * Signal-strength bars for an influence band, in a 16×16 box (the LFX Insights icon): filled count = rank
 * (Leading 4 → Silent 1 → Non-LF 0) in the band color; the remaining bars take a lighter tint of it.
 */
export function buildInfluenceSignalBars(band: InfluenceBand): OrgProjectsSignalBar[] {
  const heights = [5, 8.3, 11.6, 15];
  const barWidth = 2.6;
  const gap = 1.8;
  const filled = INFLUENCE_BAND_RANK[band];
  return heights.map((h, i) => ({
    x: i * (barWidth + gap),
    y: 16 - h,
    w: barWidth,
    h,
    colorClass: i < filled ? INFLUENCE_BAND_BAR_FILL_CLASS[band] : INFLUENCE_BAND_BAR_FILL_CLASS_LIGHT[band],
  }));
}
