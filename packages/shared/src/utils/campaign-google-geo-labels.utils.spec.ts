// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleExcludedGeoEntryFor, googleExcludedGeoIds, googleGeoChips, googleGeoLabelsFor } from './campaign-google-geo-labels.utils';

describe('googleGeoChips', () => {
  it('labels each entry, falling back to the entry itself', () => {
    expect(googleGeoChips(['IN', '1023191', '9999'], { '1023191': 'Austin, Texas, United States', '9999': '  ', IN: 7 })).toEqual([
      { id: 'IN', label: 'IN' },
      { id: '1023191', label: 'Austin, Texas, United States' },
      { id: '9999', label: '9999' },
    ]);
  });
});

describe('googleGeoLabelsFor', () => {
  it('keeps string labels for entries still on the list only', () => {
    expect(googleGeoLabelsFor(['1023191', 'IN'], { '1023191': 'Austin', '2000': 'Removed', IN: { x: 1 } })).toEqual({ '1023191': 'Austin' });
  });

  it('does not read inherited keys', () => {
    expect(googleGeoLabelsFor(['toString'], {})).toEqual({});
  });
});

describe('googleExcludedGeoEntryFor', () => {
  it.each([
    ['2840', 'US'],
    ['2356', 'IN'],
    ['1023191', '1023191'],
  ])('excludes %j as %j', (id, entry) => {
    expect(googleExcludedGeoEntryFor(id)).toBe(entry);
  });
});

describe('googleExcludedGeoIds', () => {
  it('covers a country by its resolved id and keeps unresolved entries as written', () => {
    expect([...googleExcludedGeoIds(['US', '1023191', 'XX'])]).toEqual(['2840', '1023191', 'XX']);
  });
});
