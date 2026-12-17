// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignBriefOutput, CampaignEventDetails, CampaignKeyword, CampaignPlatform, RedditBriefCopy } from '../interfaces/campaign.interface';
import {
  briefCoversPlatform,
  briefMergeRefusal,
  briefPlatformOverlap,
  flatBriefCopy,
  mergeBriefPlatforms,
  parseBriefMergeQuery,
} from './campaign-brief-merge.utils';

const details = (name: string): CampaignEventDetails => ({
  sourceText: '',
  name,
  dates: 'March 23-26, 2027',
  city: 'Amsterdam',
  countryCode: 'NL',
  audience: '',
  themes: [],
  registrationUrl: 'https://events.example/register',
  speakers: [],
  slug: 'kubecon-eu',
  formatNotes: '',
  description: '',
  agendaUrl: '',
  cfpUrl: '',
  venueUrl: '',
  sponsorshipUrl: '',
});

const keyword = (term: string): CampaignKeyword => ({ term, matchType: 'Phrase', intentLevel: 'High', notes: '' });

const redditCopy = (subreddit: string): RedditBriefCopy => ({
  variants: [{ headline: 'Register for KubeCon Europe' }],
  recommendedSubreddits: [subreddit],
  recommendedInterests: [],
  recommendedKeywords: [],
  recommendedGeos: [],
});

const brief = (over: Partial<CampaignBriefOutput>): CampaignBriefOutput => ({
  eventDetails: details('KubeCon Europe'),
  structuredCopy: null,
  keywords: [],
  hsUtm: 'kubecon-eu',
  totalBudget: 5000,
  campaignGoal: null,
  programType: 'events',
  deliveryType: 'paid-marketing',
  selectedPlatforms: [],
  ...over,
});

/** A saved Google Search brief with keywords, extensions and an unknown copy key. */
const savedSearch = (): CampaignBriefOutput =>
  brief({
    selectedPlatforms: ['google-ads', 'microsoft-ads'],
    structuredCopy: { google_search: { headlines: ['saved'] }, future_block: { kept: true } },
    keywords: [keyword('kubecon')],
    negativeKeywords: ['free'],
    googleCallouts: ['Saved callout'],
  });

/** A generated Reddit-only brief, with its own event fields and no keywords. */
const generatedReddit = (): CampaignBriefOutput =>
  brief({
    eventDetails: details('KubeCon EU (regenerated)'),
    hsUtm: 'new-token',
    totalBudget: 900,
    selectedPlatforms: ['reddit-ads'],
    structuredCopy: { reddit_promoted: { variants: [{ headline: 'new' }] } },
    redditCopy: redditCopy('kubernetes'),
  });

describe('flatBriefCopy', () => {
  it.each([
    ['null', null, null],
    ['flat copy', { google_search: 1 }, { google_search: 1 }],
    ['nested blocks', { platforms: { reddit_promoted: 1 } }, { reddit_promoted: 1 }],
    ['top level over nested', { google_search: 'top', platforms: { google_search: 'nested', meta_ads: 2 } }, { google_search: 'top', meta_ads: 2 }],
  ])('flattens %s', (_label, copy, expected) => {
    expect(flatBriefCopy(copy)).toEqual(expected);
  });
});

describe('briefCoversPlatform', () => {
  const saved = savedSearch();
  it.each<[CampaignPlatform, CampaignBriefOutput, boolean]>([
    ['google-ads', saved, true],
    ['microsoft-ads', saved, true],
    ['microsoft-ads', brief({ selectedPlatforms: ['microsoft-ads'] }), false],
    ['reddit-ads', saved, false],
    ['reddit-ads', generatedReddit(), true],
    ['reddit-ads', brief({ selectedPlatforms: ['reddit-ads'], redditCopy: redditCopy('k8s') }), true],
    ['reddit-ads', brief({ redditCopy: redditCopy('k8s') }), false],
    ['linkedin-ads', brief({ selectedPlatforms: ['linkedin-ads'], structuredCopy: { platforms: { linkedin_sponsored: {} } } }), true],
    ['twitter-ads', brief({ selectedPlatforms: ['twitter-ads'], structuredCopy: { x_promoted: 'not a block' } }), false],
  ])('%s', (platform, input, expected) => {
    expect(briefCoversPlatform(input, platform)).toBe(expected);
  });
});

describe('briefPlatformOverlap', () => {
  const demandGen = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_display: {} } });
  const search = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_search: {} } });
  it.each<[string, CampaignBriefOutput, CampaignBriefOutput, CampaignPlatform[], CampaignPlatform[]]>([
    ['a new platform', savedSearch(), generatedReddit(), ['reddit-ads'], []],
    ['a platform the saved brief holds', generatedReddit(), generatedReddit(), ['reddit-ads'], ['reddit-ads']],
    ['Demand Gen onto a Search brief', savedSearch(), demandGen, ['google-ads'], []],
    ['Search onto a Search brief', savedSearch(), search, ['google-ads'], ['google-ads']],
    ['only the taken platforms', savedSearch(), savedSearch(), ['microsoft-ads'], ['microsoft-ads']],
  ])('%s', (_label, base, incoming, take, expected) => {
    expect(briefPlatformOverlap(base, incoming, take)).toEqual(expected);
  });
});

describe('briefMergeRefusal', () => {
  it.each([
    ['the same program', brief({}), brief({}), null],
    ['an unset program as events', brief({ programType: undefined }), brief({}), null],
    ['another program', brief({}), brief({ programType: 'education' }), 'program-type'],
    ['unparsed copy', brief({}), brief({ structuredCopy: { raw: 'text' } }), 'unparsed-copy'],
  ])('%s', (_label, base, incoming, expected) => {
    expect(briefMergeRefusal(base, incoming)).toBe(expected);
  });
});

describe('mergeBriefPlatforms', () => {
  it('adds a platform and keeps every saved section and event field', () => {
    const base = savedSearch();
    const merged = mergeBriefPlatforms(base, generatedReddit(), { take: ['reddit-ads'], replace: [], eventFields: 'base' });

    expect(merged.structuredCopy).toEqual({
      google_search: { headlines: ['saved'] },
      future_block: { kept: true },
      reddit_promoted: { variants: [{ headline: 'new' }] },
    });
    expect(merged.redditCopy?.recommendedSubreddits).toEqual(['kubernetes']);
    expect(merged.selectedPlatforms).toEqual(['google-ads', 'microsoft-ads', 'reddit-ads']);
    expect(merged.keywords).toBe(base.keywords);
    expect(merged.negativeKeywords).toEqual(['free']);
    expect(merged.googleCallouts).toEqual(['Saved callout']);
    expect(merged.eventDetails).toBe(base.eventDetails);
    expect([merged.hsUtm, merged.totalBudget]).toEqual(['kubecon-eu', 5000]);
  });

  it('takes event fields from the generated brief for an edit, and fills unset saved ones either way', () => {
    const incoming = generatedReddit();
    const edit = mergeBriefPlatforms(generatedReddit(), incoming, { take: ['reddit-ads'], replace: ['reddit-ads'], eventFields: 'incoming' });
    expect(edit.eventDetails).toBe(incoming.eventDetails);
    expect(edit.totalBudget).toBe(900);

    const add = mergeBriefPlatforms(brief({ totalBudget: null, hsUtm: null }), incoming, { take: ['reddit-ads'], replace: [], eventFields: 'base' });
    expect([add.hsUtm, add.totalBudget]).toEqual(['new-token', 900]);
  });

  it('writes over only the taken Google block, with extensions from the generated brief when it has them', () => {
    const incoming = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { platforms: { google_display: { headlines: ['dg'] } } }, googleCallouts: [] });
    const merged = mergeBriefPlatforms(savedSearch(), incoming, { take: ['google-ads'], replace: [], eventFields: 'base' });

    expect(merged.structuredCopy).toMatchObject({ google_search: { headlines: ['saved'] }, google_display: { headlines: ['dg'] } });
    expect(merged.googleCallouts).toEqual([]);
    expect(merged.googleSitelinks).toBeUndefined();
    expect('googleSitelinks' in merged).toBe(false);
  });

  it.each<[string, CampaignBriefOutput, CampaignPlatform[], CampaignPlatform[], string]>([
    ['keeps saved keywords when a search platform is added unconfirmed', savedSearch(), ['microsoft-ads'], [], 'kubecon'],
    ['takes keywords once a search platform is confirmed', savedSearch(), ['google-ads'], ['google-ads'], 'cloud native'],
    ['takes keywords when the saved brief has none', brief({}), ['microsoft-ads'], [], 'cloud native'],
    ['ignores keywords when no search platform is taken', brief({}), ['reddit-ads'], [], ''],
  ])('%s', (_label, base, take, replace, expected) => {
    const incoming = brief({ keywords: [keyword('cloud native')], negativeKeywords: ['jobs'] });
    const merged = mergeBriefPlatforms(base, incoming, { take, replace, eventFields: 'base' });
    expect(merged.keywords.map((k) => k.term).join()).toBe(expected);
  });

  it('keeps untaken typed copy from the saved brief and never removes a platform', () => {
    const base = brief({ selectedPlatforms: ['reddit-ads', 'meta-ads'], redditCopy: redditCopy('saved') });
    const incoming = brief({ selectedPlatforms: ['google-ads'], redditCopy: redditCopy('generated'), structuredCopy: { google_search: {} } });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['google-ads'], replace: [], eventFields: 'base' });

    expect(merged.redditCopy?.recommendedSubreddits).toEqual(['saved']);
    expect(merged.selectedPlatforms).toEqual(['reddit-ads', 'meta-ads', 'google-ads']);
  });
});

describe('parseBriefMergeQuery', () => {
  it.each<[string, Record<string, unknown>, string | undefined, unknown]>([
    ['no merge', {}, undefined, null],
    ['an add', { merge_take: 'reddit-ads' }, undefined, { take: ['reddit-ads'], replace: [], eventFields: 'base' }],
    [
      'a confirmed edit',
      { merge_take: 'google-ads, microsoft-ads,google-ads', merge_replace: 'google-ads', merge_event_fields: 'incoming' },
      'paid-marketing',
      { take: ['google-ads', 'microsoft-ads'], replace: ['google-ads'], eventFields: 'incoming' },
    ],
    ['an empty take', { merge_take: '' }, undefined, 'invalid'],
    ['an unknown platform', { merge_take: 'reddit-ads,hubspot' }, undefined, 'invalid'],
    ['a repeated parameter', { merge_take: ['reddit-ads', 'meta-ads'] }, undefined, 'invalid'],
    ['a replace not taken', { merge_take: 'reddit-ads', merge_replace: 'meta-ads' }, undefined, 'invalid'],
    ['unknown event fields', { merge_take: 'reddit-ads', merge_event_fields: 'mine' }, undefined, 'invalid'],
    ['an email brief', { merge_take: 'reddit-ads' }, 'email', 'invalid'],
  ])('%s', (_label, query, deliveryType, expected) => {
    expect(parseBriefMergeQuery(query, deliveryType)).toEqual(expected);
  });
});
