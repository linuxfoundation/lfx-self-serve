// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { redditAdReviewBadge, redditAdReviewFromWire } from './campaign-reddit-ad-review.utils';

describe('redditAdReviewFromWire', () => {
  it.each([
    ['both counts absent', undefined, undefined],
    ['one count absent', 1, undefined],
    ['a negative count', -1, 0],
    ['a fractional count', 1.5, 0],
    ['a string count', '1', 0],
  ])('is undefined for %s', (_name, rejected, pending) => {
    expect(redditAdReviewFromWire(rejected, pending, ['BROKEN_URL'])).toBeUndefined();
  });

  it('keeps the counts and the distinct, sorted string reasons', () => {
    expect(redditAdReviewFromWire(2, 1, ['OTHER', 'BROKEN_URL', 'OTHER', '', 7])).toEqual({
      rejected: 2,
      pendingReview: 1,
      rejectionReasons: ['BROKEN_URL', 'OTHER'],
    });
  });

  it('reads a measured zero, and absent reasons as none', () => {
    expect(redditAdReviewFromWire(0, 0, undefined)).toEqual({ rejected: 0, pendingReview: 0, rejectionReasons: [] });
  });
});

describe('redditAdReviewBadge', () => {
  it.each([
    ['an absent review', undefined, null],
    ['nothing rejected or in review', { rejected: 0, pendingReview: 0, rejectionReasons: [] }, null],
    [
      'rejected ads with reasons',
      { rejected: 2, pendingReview: 0, rejectionReasons: ['BROKEN_URL', 'OTHER'] },
      { label: 'Ads rejected', tone: 'danger', detail: "2 ads rejected by Reddit's review: Broken url, Other" },
    ],
    [
      'a rejected ad with others in review and no reason',
      { rejected: 1, pendingReview: 3, rejectionReasons: [] },
      { label: 'Ads rejected', tone: 'danger', detail: "1 ad rejected by Reddit's review (3 more in review)" },
    ],
    [
      'more reasons than the badge names',
      { rejected: 6, pendingReview: 0, rejectionReasons: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] },
      { label: 'Ads rejected', tone: 'danger', detail: "6 ads rejected by Reddit's review: A, B, C, D, E and 2 more" },
    ],
    [
      'ads only in review',
      { rejected: 0, pendingReview: 1, rejectionReasons: [] },
      { label: 'In review', tone: 'info', detail: "1 ad still in Reddit's review" },
    ],
  ])('gives %s its badge', (_name, review, expected) => {
    expect(redditAdReviewBadge(review)).toEqual(expected);
  });
});
