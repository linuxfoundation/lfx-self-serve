// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleInsightsWindowNote } from './campaign-google-monitor-window.utils';

describe('googleInsightsWindowNote', () => {
  it.each([
    [90, 30, 'Keywords cover the last 30 days, the longest period LFX reads them for.'],
    [60, 30, 'Keywords cover the last 30 days, the longest period LFX reads them for.'],
    [30, 30, null],
    [14, 14, null],
    [90, undefined, null],
    [90, 0, null],
    [90, 12.5, null],
  ])('picked %s, reported %s', (requested, reported, expected) => {
    expect(googleInsightsWindowNote('Keywords', requested, reported)).toBe(expected);
  });
});
