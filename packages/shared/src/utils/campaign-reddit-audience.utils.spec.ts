// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  redditAudienceBreakdownDimensions,
  redditAudienceBreakdownOptions,
  redditAudienceDimensionsFromQuery,
  redditAudienceReadsAdResults,
  redditAudienceValueLabel,
} from './campaign-reddit-audience.utils';

describe('redditAudienceDimensionsFromQuery', () => {
  it.each([
    ['nothing sent', undefined, undefined],
    ['one dimension', 'date', ['date']],
    ['three in order', ['placement', 'region', 'dma'], ['placement', 'region', 'dma']],
    ['an empty list', [], null],
    ['more than three', ['gender', 'country', 'community', 'date'], null],
    ['an unknown value', ['placement', 'age'], null],
    ['an empty value', '', null],
    ['a repeated value', ['date', 'date'], null],
    ['a non-string', [{ date: 1 }], null],
    ['ad group and ad', ['ad_group', 'ad'], ['ad_group', 'ad']],
  ])('reads %s', (_name, raw, expected) => {
    expect(redditAudienceDimensionsFromQuery(raw)).toEqual(expected);
  });
});

describe('redditAudienceBreakdownDimensions', () => {
  it.each([
    ['audience', []],
    ['location', ['placement', 'region', 'dma']],
    ['interest', ['interest']],
    ['trend', ['date']],
    ['ads', ['ad_group', 'ad']],
  ] as const)('reads %s', (value, expected) => {
    expect(redditAudienceBreakdownDimensions(value)).toEqual(expected);
  });
});

describe('redditAudienceValueLabel', () => {
  it.each([
    ['placement', 'FEED', 'Feed'],
    ['placement', 'COMMENTS_PAGE', 'Comments page'],
    ['placement', 'NEW_PLACEMENT', 'NEW_PLACEMENT'],
    ['region', 'CA', 'CA'],
    ['date', '2026-12-01', '2026-12-01'],
  ])('labels %s %s', (dimension, value, expected) => {
    expect(redditAudienceValueLabel(dimension, value)).toBe(expected);
  });
});

describe('redditAudienceReadsAdResults', () => {
  it.each([
    ['the default read', undefined, false],
    ['location breakdowns', ['placement', 'region', 'dma'], false],
    ['ad groups', ['ad_group'], true],
    ['ads beside another breakdown', ['date', 'ad'], true],
  ] as const)('reads %s', (_name, dimensions, expected) => {
    expect(redditAudienceReadsAdResults(dimensions)).toBe(expected);
  });
});

describe('redditAudienceBreakdownOptions', () => {
  it('offers the ad group and ad set only where this deployment reads it', () => {
    expect(redditAudienceBreakdownOptions(false).map((option) => option.value)).toEqual(['audience', 'location', 'interest', 'trend']);
    expect(redditAudienceBreakdownOptions(true).map((option) => option.value)).toEqual(['audience', 'location', 'interest', 'trend', 'ads']);
  });
});
