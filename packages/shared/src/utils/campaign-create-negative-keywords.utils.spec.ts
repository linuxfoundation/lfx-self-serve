// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignNegativeKeywordMatchType } from '../interfaces/campaign.interface';
import {
  campaignCreateNegativeKeywords,
  campaignCreateNegativeKeywordsRefusal,
  campaignSuggestedNegativeKeywordsText,
  eventSafeNegativeKeywords,
  microsoftSuggestedNegativeKeywordsText,
} from './campaign-create-negative-keywords.utils';

const kw = (text: string, matchType = 'Exact') => ({ text, matchType });

describe('campaignCreateNegativeKeywordsRefusal on Microsoft', () => {
  it.each([
    ['absent', undefined],
    ['the cap of 60', Array.from({ length: 60 }, (_, i) => kw(`term ${i}`))],
    ['one text under two match types', [kw('jobs'), kw('jobs', 'Phrase')]],
    ["Microsoft's 100-character text", [kw('x'.repeat(100))]],
  ])('accepts %s', (_label, value) => {
    expect(campaignCreateNegativeKeywordsRefusal(value, 'microsoft-ads')).toBeNull();
  });

  it.each([
    ['not a list', 'jobs', 'must be a list'],
    ['61 keywords', Array.from({ length: 61 }, (_, i) => kw(`term ${i}`)), 'at most 60'],
    ['a Broad negative', [kw('jobs', 'Broad')], 'Use Exact or Phrase.'],
    ['text over 100 characters', [kw('x'.repeat(101))], 'x'],
    ['a refused character', [kw('free!')], 'free!'],
    ['a line break', [kw('free\njobs')], 'one line'],
    ['a case-insensitive repeat', [kw('Jobs'), kw('jobs')], 'more than once'],
  ])('refuses %s', (_label, value, fragment) => {
    expect(campaignCreateNegativeKeywordsRefusal(value, 'microsoft-ads')).toContain(fragment);
  });

  it('names the platform and its own match types', () => {
    expect(campaignCreateNegativeKeywordsRefusal([kw('jobs', 'Broad')], 'microsoft-ads')).toContain('Microsoft Advertising does not take');
    expect(campaignCreateNegativeKeywordsRefusal([kw('jobs', 'Fuzzy')], 'google-ads')).toContain('Use Exact, Phrase or Broad.');
  });
});

describe('campaignCreateNegativeKeywords', () => {
  it.each<[string, CampaignNegativeKeywordMatchType, string, number]>([
    ['google-ads', 'Exact', 'x'.repeat(81), 0],
    ['microsoft-ads', 'Phrase', 'x'.repeat(81), 1],
    ['microsoft-ads', 'Phrase', 'x'.repeat(101), 0],
  ])('on %s with %s keeps a line within the text cap (%#)', (platform, matchType, line, kept) => {
    const out = campaignCreateNegativeKeywords(`free  tickets\n${line}`, matchType, platform as 'google-ads' | 'microsoft-ads');
    expect(out[0]).toEqual({ text: 'free tickets', matchType });
    expect(out).toHaveLength(1 + kept);
  });
});

describe('campaignSuggestedNegativeKeywordsText', () => {
  it.each([
    ['not a list', undefined, 'google-ads', ''],
    ['refused, repeated and non-string entries', ['free!', 'Jobs', 'jobs', 5, 'cheap tickets'], 'microsoft-ads', 'Jobs\ncheap tickets'],
    ['an 81-character line on Google', ['x'.repeat(81)], 'google-ads', ''],
    ['an 81-character line on Microsoft', ['x'.repeat(81)], 'microsoft-ads', 'x'.repeat(81)],
  ])('shapes %s', (_label, suggestions, platform, text) => {
    expect(campaignSuggestedNegativeKeywordsText(suggestions, platform as 'google-ads' | 'microsoft-ads')).toBe(text);
  });

  it('keeps the first 60', () => {
    const many = Array.from({ length: 70 }, (_, i) => `term ${i}`);
    expect(campaignSuggestedNegativeKeywordsText(many, 'microsoft-ads').split('\n')).toHaveLength(60);
  });
});

describe('eventSafeNegativeKeywords', () => {
  it.each([
    ['a past year', ['kubecon 2026', 'free tickets'], 'KubeCon + CloudNativeCon Europe 2027', ['free tickets']],
    ['a bare year', ['2025'], 'KubeCon Europe 2027', []],
    ['the conference itself', ['tech conferences', 'conference jobs', 'cloud jobs'], 'Open Source Summit', ['cloud jobs']],
    ['a word of the event name', ['kubecon jobs', 'cloudnativecon free', 'summit tickets'], 'KubeCon + CloudNativeCon', ['summit tickets']],
    ['common name words only', ['open source jobs', 'north america travel'], 'Open Source Summit North America', ['open source jobs', 'north america travel']],
    ['no event name', ['kubecon jobs', 'free'], null, ['kubecon jobs', 'free']],
    ['non-strings', ['jobs', 7, null], '', ['jobs']],
    ['not a list', 'jobs', 'KubeCon', []],
  ])('drops %s', (_label, suggestions, eventName, kept) => {
    expect(eventSafeNegativeKeywords(suggestions, eventName)).toEqual(kept);
  });
});

describe('microsoftSuggestedNegativeKeywordsText', () => {
  const suggestions = ['kubecon 2026', 'tech conferences', 'free tickets', 'free tickets'];

  it.each([
    ['an events brief', 'events', 'free tickets'],
    ['a brief with no program type', undefined, 'free tickets'],
    ['an education brief keeps its conference and year negatives', 'education', 'kubecon 2026\ntech conferences\nfree tickets'],
  ])('seeds %s', (_label, programType, text) => {
    expect(microsoftSuggestedNegativeKeywordsText(suggestions, { programType, eventName: 'KubeCon Europe 2027' })).toBe(text);
  });
});
