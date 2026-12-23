// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { adReviewAdsCount, adReviewReasonLabel } from './campaign-ad-review.utils';

describe('adReviewReasonLabel', () => {
  it.each([
    ['MISLEADING_CLAIMS', 'Misleading claims'],
    ['BROKEN_URL', 'Broken url'],
    ['OTHER', 'Other'],
    ['__ODD__TOKEN_', 'Odd token'],
  ])('reads %s as %s', (token, expected) => {
    expect(adReviewReasonLabel(token)).toBe(expected);
  });
});

describe('adReviewAdsCount', () => {
  it.each([
    [1, '1 ad'],
    [0, '0 ads'],
    [3, '3 ads'],
  ])('counts %i as %s', (n, expected) => {
    expect(adReviewAdsCount(n)).toBe(expected);
  });
});
