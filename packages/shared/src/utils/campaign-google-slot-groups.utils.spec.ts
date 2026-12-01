// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleSlotGroupsNotShown } from './campaign-google-slot-groups.utils';

describe('googleSlotGroupsNotShown', () => {
  it('leaves out every other type when only Search is shown', () => {
    expect(googleSlotGroupsNotShown(['search'])).toEqual(['google-ads/DEMAND_GEN', 'google-ads/PERFORMANCE_MAX', 'google-ads/VIDEO', 'google-ads/DISPLAY']);
  });

  it('keeps each shown type and still leaves out Video, which has no section', () => {
    expect(googleSlotGroupsNotShown(['search', 'demand-gen', 'performance-max', 'display'])).toEqual(['google-ads/VIDEO']);
  });

  it('leaves out every type when no section is shown', () => {
    expect(googleSlotGroupsNotShown([])).toHaveLength(5);
  });
});
