// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { hasEventWorkspace } from './event-workspace.utils';

describe('hasEventWorkspace', () => {
  it('is true for a Cvent warehouse event id', () => {
    expect(hasEventWorkspace('lfjF2pAJZ9AeKwPl9i')).toBe(true);
    expect(hasEventWorkspace('lfpl7ZCH2OcerPMbRR')).toBe(true);
  });

  it.each([
    'gatewaze_eb437312-6c7f-41de-a291-6a94e93c9d05',
    '566_46_a092M00001JV3GBQA1',
    '12025_729_a0941000002wBz4AAE',
    '',
    'lfshort',
    'lfjF2pAJZ9AeKwPl9ixx',
  ])('is false for %s', (id) => {
    expect(hasEventWorkspace(id)).toBe(false);
  });
});
