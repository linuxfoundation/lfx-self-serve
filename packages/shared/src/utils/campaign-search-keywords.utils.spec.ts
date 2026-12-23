// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { keywordsForCampaignGoal, negativeKeywordsWithoutYears } from './campaign-search-keywords.utils';

const kw = (term: string, intentLevel: string) => ({ term, intentLevel });
const fiveHigh = ['a', 'b', 'c', 'd', 'e'].map((t) => kw(t, 'High'));

describe('keywordsForCampaignGoal', () => {
  it('keeps only High intent for a conversions goal', () => {
    expect(keywordsForCampaignGoal([...fiveHigh, kw('topic summit', 'Medium'), kw('topic', 'Low')], 'conversions')).toEqual(fiveHigh);
  });

  it('keeps the whole list when fewer than five High-intent keywords would remain', () => {
    const list = [kw('event', 'High'), kw('topic summit', 'Medium')];
    expect(keywordsForCampaignGoal(list, 'conversions')).toEqual(list);
  });

  it.each(['brand-awareness', 'traffic', 'engagement', 'lead-generation', null, undefined] as const)('keeps the whole list for goal %s', (goal) => {
    const list = [...fiveHigh, kw('topic summit', 'Medium')];
    expect(keywordsForCampaignGoal(list, goal)).toEqual(list);
  });
});

describe('negativeKeywordsWithoutYears', () => {
  it.each([
    ['a bare year', '2026'],
    ['an edition name', 'kubecon 2026'],
    ['an older year', 'open source summit 1999'],
    ['a year mid-phrase', 'kubecon 2025 videos'],
  ])('drops %s', (_label, term) => {
    expect(negativeKeywordsWithoutYears([term])).toEqual([]);
  });

  it.each(['free kubernetes course', 'kubernetes jobs', 'k8s 101', 'version 20200'])('keeps %s', (term) => {
    expect(negativeKeywordsWithoutYears([term])).toEqual([term]);
  });
});
