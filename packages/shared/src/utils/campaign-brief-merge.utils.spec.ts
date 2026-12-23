// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type {
  CampaignBriefOutput,
  CampaignEventDetails,
  CampaignImplementationDraft,
  CampaignKeyword,
  CampaignPlatform,
  RedditBriefCopy,
} from '../interfaces/campaign.interface';
import {
  briefAfterSave,
  briefCombinedWithSaved,
  briefCoversPlatform,
  briefMergeRefusal,
  briefPlatformOverlap,
  briefRefusalOffersReplace,
  flatBriefCopy,
  implementationDraftForAdoption,
  implementationDraftForReplay,
  briefSaveBody,
  briefSaveMergeRequest,
  briefSaveOverOffer,
  briefSaveOverPlatforms,
  mergeBriefPlatforms,
  parseBriefMergeQuery,
  savedBriefCoversSelection,
  savedBriefTileReseed,
  savedBriefTileSeed,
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
    ['a nested block over a top-level non-block', { google_search: null, platforms: { google_search: { saved: 1 } } }, { google_search: { saved: 1 } }],
    ['a top-level array, which readers take as a block', { google_search: [1], platforms: { google_search: { nested: 1 } } }, { google_search: [1] }],
    [
      'a top-level Demand Gen block over either nested alias',
      { demand_gen: { reviewed: 1 }, platforms: { google_display: { older: 1 }, meta_ads: 2 } },
      { demand_gen: { reviewed: 1 }, meta_ads: 2 },
    ],
    [
      'a nested Demand Gen block past a top-level non-block',
      { demand_gen: null, platforms: { google_display: { saved: 1 } } },
      { demand_gen: null, google_display: { saved: 1 } },
    ],
  ])('flattens %s', (_label, copy, expected) => {
    expect(flatBriefCopy(copy)).toEqual(expected);
  });
});

describe('briefCoversPlatform', () => {
  const saved = savedSearch();
  it.each<[string, CampaignBriefOutput, boolean]>([
    ['google-ads', saved, true],
    ['microsoft-ads', saved, true],
    ['microsoft-ads', brief({ selectedPlatforms: ['microsoft-ads'] }), false],
    ['reddit-ads', saved, false],
    ['reddit-ads', generatedReddit(), true],
    ['reddit-ads', brief({ selectedPlatforms: ['reddit-ads'], redditCopy: redditCopy('k8s') }), true],
    ['reddit-ads copy stored for an unselected platform', brief({ redditCopy: redditCopy('k8s') }), true],
    ['linkedin-ads', brief({ selectedPlatforms: ['linkedin-ads'], structuredCopy: { platforms: { linkedin_sponsored: {} } } }), true],
    ['twitter-ads', brief({ selectedPlatforms: ['twitter-ads'], structuredCopy: { x_promoted: 'not a block' } }), false],
  ])('%s', (label, input, expected) => {
    expect(briefCoversPlatform(input, label.split(' ')[0] as CampaignPlatform)).toBe(expected);
  });

  it('counts typed copy the stored row holds even when the reader dropped it', () => {
    expect(briefCoversPlatform(brief({}), 'linkedin-ads', new Set(['linkedInCopy']))).toBe(true);
  });
});

describe('savedBriefCoversSelection (#7313, rule 1)', () => {
  const saved = brief({ selectedPlatforms: ['google-ads', 'reddit-ads'], structuredCopy: { google_search: {} }, redditCopy: redditCopy('kubernetes') });
  it.each<[string, CampaignPlatform[], boolean]>([
    ['every ticked platform saved', ['google-ads', 'reddit-ads'], true],
    ['a subset of the saved platforms', ['reddit-ads'], true],
    ['a ticked platform the brief lacks', ['google-ads', 'linkedin-ads'], false],
    ['no platform ticked', [], true],
  ])('%s', (_label, selected, expected) => {
    expect(savedBriefCoversSelection(saved, new Set(selected))).toBe(expected);
  });
});

describe('savedBriefTileSeed (#7313, rule 8)', () => {
  const selectable = new Set<CampaignPlatform>(['google-ads', 'reddit-ads', 'linkedin-ads']);
  it.each<[string, CampaignPlatform[] | undefined, CampaignPlatform[] | null]>([
    ["the saved brief's platforms", ['reddit-ads', 'google-ads'], ['reddit-ads', 'google-ads']],
    ['without one that can no longer be picked', ['twitter-ads', 'linkedin-ads'], ['linkedin-ads']],
    ['without one it lists but holds no section for', ['reddit-ads', 'microsoft-ads', 'google-ads'], ['reddit-ads', 'google-ads']],
    ['nothing when none can be picked', ['twitter-ads'], null],
    ['nothing for a brief that stored none', undefined, null],
  ])('%s', (_label, platforms, expected) => {
    const saved = brief({
      selectedPlatforms: platforms,
      structuredCopy: { google_search: {}, linkedin_sponsored: {}, x_promoted: {} },
      redditCopy: redditCopy('kubernetes'),
    });
    expect(savedBriefTileSeed(saved, new Set([...selectable, 'microsoft-ads']))).toEqual(expected);
  });
});

describe('savedBriefTileReseed (#7313, rule 8)', () => {
  const selectable = new Set<CampaignPlatform>(['google-ads', 'reddit-ads']);
  const saved = brief({ selectedPlatforms: ['reddit-ads'], redditCopy: redditCopy('kubernetes') });
  it.each<[string, CampaignBriefOutput | null, boolean, { tiles: CampaignPlatform[] | null; seeded: boolean }]>([
    ['seeds from a saved brief', saved, false, { tiles: ['reddit-ads'], seeded: true }],
    ['goes back to the defaults when the seeding brief is gone', null, true, { tiles: ['google-ads'], seeded: false }],
    ['goes back to the defaults when the next brief seeds nothing', brief({ selectedPlatforms: ['meta-ads'] }), true, { tiles: ['google-ads'], seeded: false }],
    ['leaves unseeded tiles alone when there is no brief', null, false, { tiles: null, seeded: false }],
  ])('%s', (_label, current, seededBefore, expected) => {
    expect(savedBriefTileReseed(current, selectable, seededBefore, ['google-ads'])).toEqual(expected);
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
    ['Demand Gen under its other key', brief({ structuredCopy: { demand_gen: {} } }), demandGen, ['google-ads'], ['google-ads']],
    ['Search over a saved Search array', brief({ structuredCopy: { google_search: [1] } }), search, ['google-ads'], ['google-ads']],
    ['Search over a nested Search block', brief({ structuredCopy: { platforms: { google_search: {} } } }), search, ['google-ads'], ['google-ads']],
  ])('%s', (_label, base, incoming, take, expected) => {
    expect(briefPlatformOverlap(base, incoming, take)).toEqual(expected);
  });
});

describe('briefMergeRefusal', () => {
  it.each<[string, CampaignBriefOutput, 'base' | 'incoming', boolean, string | null]>([
    ['the same program', brief({}), 'base', false, null],
    ['an unset program as events', brief({ programType: undefined }), 'base', false, null],
    ['another program', brief({ programType: 'education' }), 'base', false, 'program-type'],
    ['unparsed copy', brief({ structuredCopy: { raw: 'text' } }), 'base', false, 'unparsed-copy'],
    ['raw kept beside repaired blocks', brief({ structuredCopy: { raw: 'text', reddit_promoted: {} } }), 'base', false, null],
    ['raw beside an inherited key only', brief({ structuredCopy: { raw: 'text', constructor: {} } }), 'base', false, 'unparsed-copy'],
    ['generated event fields from a caller that never opened the brief', brief({}), 'incoming', false, 'unowned-event-fields'],
    ['generated event fields from the owner', brief({}), 'incoming', true, null],
  ])('%s', (_label, incoming, eventFields, owned, expected) => {
    expect(briefMergeRefusal(brief({}), incoming, { eventFields }, owned)).toBe(expected);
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

  it('adds a Google block keeping the saved extensions, and takes generated ones only where none are saved or once confirmed', () => {
    const incoming = brief({
      selectedPlatforms: ['google-ads'],
      structuredCopy: { platforms: { google_display: { headlines: ['dg'] } } },
      googleCallouts: [],
      googleSitelinks: [],
    });
    const added = mergeBriefPlatforms(savedSearch(), incoming, { take: ['google-ads'], replace: [], eventFields: 'base' });
    expect(added.structuredCopy).toMatchObject({ google_search: { headlines: ['saved'] }, google_display: { headlines: ['dg'] } });
    expect([added.googleCallouts, added.googleSitelinks]).toEqual([['Saved callout'], []]);
    expect('googleStructuredSnippets' in added).toBe(false);

    const confirmed = mergeBriefPlatforms(savedSearch(), incoming, { take: ['google-ads'], replace: ['google-ads'], eventFields: 'base' });
    expect(confirmed.googleCallouts).toEqual([]);
  });

  it.each<[string, CampaignBriefOutput, CampaignPlatform[], CampaignPlatform[], string]>([
    ['keeps saved keywords when a search platform is added unconfirmed', savedSearch(), ['microsoft-ads'], [], 'kubecon'],
    [
      'takes keywords once every saved search platform is confirmed',
      savedSearch(),
      ['google-ads', 'microsoft-ads'],
      ['google-ads', 'microsoft-ads'],
      'cloud native',
    ],
    ['keeps keywords the other saved search platform reads when one is confirmed', savedSearch(), ['google-ads'], ['google-ads'], 'kubecon'],
    ['takes keywords when the saved brief has none', brief({}), ['microsoft-ads'], [], 'cloud native'],
    [
      'keeps saved keywords over an empty generated list, even confirmed',
      savedSearch(),
      ['google-ads', 'microsoft-ads'],
      ['google-ads', 'microsoft-ads'],
      'kubecon',
    ],
    ['ignores keywords when no search platform is taken', brief({}), ['reddit-ads'], [], ''],
  ])('%s', (label, base, take, replace, expected) => {
    const keywords = label.includes('empty generated') ? [] : [keyword('cloud native')];
    const incoming = brief({ keywords, negativeKeywords: ['jobs'] });
    const merged = mergeBriefPlatforms(base, incoming, { take, replace, eventFields: 'base' });
    expect(merged.keywords.map((k) => k.term).join()).toBe(expected);
  });

  it.each<[string, CampaignBriefOutput, string]>([
    [
      'a Demand Gen-only Google section reads no keywords',
      brief({ selectedPlatforms: ['google-ads', 'microsoft-ads'], structuredCopy: { google_display: {} }, keywords: [keyword('kubecon')] }),
      'cloud native',
    ],
    [
      'a Reddit section with no keywords of its own reads the shared list',
      brief({ selectedPlatforms: ['microsoft-ads', 'reddit-ads'], keywords: [keyword('kubecon')] }),
      'kubecon',
    ],
    [
      'a legacy Reddit block with keywords of its own reads none',
      brief({
        selectedPlatforms: ['microsoft-ads', 'reddit-ads'],
        structuredCopy: { reddit_promoted: { recommended_keywords: ['kubernetes'] } },
        keywords: [keyword('kubecon')],
      }),
      'cloud native',
    ],
  ])('confirming Microsoft alone: %s', (_label, base, expected) => {
    const incoming = brief({ keywords: [keyword('cloud native')] });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['microsoft-ads'], replace: ['microsoft-ads'], eventFields: 'base' });
    expect(merged.keywords.map((k) => k.term).join()).toBe(expected);
  });

  it("takes an owner's keywords and negatives when it saves only one of two saved search platforms", () => {
    const incoming = brief({ keywords: [keyword('cloud native')], negativeKeywords: ['jobs'] });
    const scoped = mergeBriefPlatforms(savedSearch(), incoming, { take: ['google-ads'], replace: ['google-ads'], eventFields: 'base' });
    expect([scoped.keywords.map((k) => k.term), scoped.negativeKeywords]).toEqual([['kubecon'], ['free']]);
    const owner = mergeBriefPlatforms(savedSearch(), incoming, { take: ['google-ads'], replace: ['google-ads'], eventFields: 'incoming' });
    expect([owner.keywords.map((k) => k.term), owner.negativeKeywords]).toEqual([['cloud native'], ['jobs']]);
  });

  it('replaces the Demand Gen section under either key and writes nothing for a block that is not an object', () => {
    const base = brief({ structuredCopy: { google_search: { saved: true }, demand_gen: { saved: true } } });
    const incoming = brief({ structuredCopy: { google_search: null, google_display: { generated: true } } });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['google-ads'], replace: ['google-ads'], eventFields: 'base' });

    expect(merged.structuredCopy).toEqual({ google_search: { saved: true }, google_display: { generated: true } });
  });

  it('keeps saved negative keywords unless a search platform is confirmed, even with no saved keywords', () => {
    const base = brief({ negativeKeywords: ['free'] });
    const incoming = brief({ keywords: [keyword('kubecon')], negativeKeywords: ['jobs'] });

    const added = mergeBriefPlatforms(base, incoming, { take: ['microsoft-ads'], replace: [], eventFields: 'base' });
    expect([added.keywords.length, added.negativeKeywords]).toEqual([1, ['free']]);
    const confirmed = mergeBriefPlatforms(base, incoming, { take: ['microsoft-ads'], replace: ['microsoft-ads'], eventFields: 'base' });
    expect(confirmed.negativeKeywords).toEqual(['jobs']);
  });

  it('keeps a stored value the reader dropped when its platform is not confirmed', () => {
    const incoming = brief({ selectedPlatforms: ['reddit-ads'], redditCopy: redditCopy('generated') });
    const kept = mergeBriefPlatforms(brief({}), incoming, { take: ['reddit-ads'], replace: [], eventFields: 'base' }, new Set(['redditCopy']));
    expect('redditCopy' in kept).toBe(false);
    const read = mergeBriefPlatforms(brief({}), incoming, { take: ['reddit-ads'], replace: [], eventFields: 'base' });
    expect(read.redditCopy?.recommendedSubreddits).toEqual(['generated']);
  });

  it('keeps saved keywords and event fields the reader could not parse', () => {
    const incoming = brief({ keywords: [keyword('cloud native')], campaignGoal: 'conversions' });
    const saved = new Set<keyof CampaignBriefOutput>(['keywords', 'campaignGoal']);
    const merged = mergeBriefPlatforms(brief({ campaignGoal: null }), incoming, { take: ['microsoft-ads'], replace: [], eventFields: 'base' }, saved);

    expect([merged.keywords, merged.campaignGoal]).toEqual([[], null]);
  });

  it('writes only the Demand Gen alias readers take when the generated copy holds both', () => {
    const incoming = brief({ structuredCopy: { demand_gen: { legacy: true }, google_display: { current: true } } });
    const merged = mergeBriefPlatforms(brief({}), incoming, { take: ['google-ads'], replace: [], eventFields: 'base' });

    expect(merged.structuredCopy).toEqual({ google_display: { current: true } });
  });

  it('drops the saved Meta block when a confirmed replacement brings typed copy alone', () => {
    const metaCopy = { variants: [], recommendedGeos: ['US'] };
    const base = brief({ selectedPlatforms: ['meta-ads'], structuredCopy: { meta_ads: { old: true }, google_search: {} } });
    const merged = mergeBriefPlatforms(base, brief({ metaCopy }), { take: ['meta-ads'], replace: ['meta-ads'], eventFields: 'base' });

    expect([merged.structuredCopy, merged.metaCopy]).toEqual([{ google_search: {} }, metaCopy]);
  });

  it('keeps the saved Meta block and typed copy when a confirmed replacement brings null typed copy', () => {
    const metaCopy = { variants: [], recommendedGeos: ['US'] };
    const base = brief({ selectedPlatforms: ['meta-ads'], metaCopy, structuredCopy: { meta_ads: { old: true } } });
    const incoming = brief({ metaCopy: null } as unknown as Partial<CampaignBriefOutput>);
    const merged = mergeBriefPlatforms(base, incoming, { take: ['meta-ads'], replace: ['meta-ads'], eventFields: 'base' });

    expect([merged.structuredCopy, merged.metaCopy]).toEqual([{ meta_ads: { old: true } }, metaCopy]);
  });

  it('keeps every untouched section in the layout it was stored in', () => {
    const stored = { google_search: [], platforms: { google_search: { recommended_geos: ['FR'] }, meta_ads: { saved: 1 } } };
    const merged = mergeBriefPlatforms(brief({ structuredCopy: stored }), generatedReddit(), { take: ['reddit-ads'], replace: [], eventFields: 'base' });

    expect(merged.structuredCopy).toEqual({ ...stored, reddit_promoted: { variants: [{ headline: 'new' }] } });
  });

  it('replaces a section at both levels, so no nested block is left for a reader', () => {
    const base = brief({ structuredCopy: { platforms: { google_display: { old: 1 }, meta_ads: { saved: 1 } } } });
    const incoming = brief({ structuredCopy: { demand_gen: { fresh: 1 } } });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['google-ads'], replace: ['google-ads'], eventFields: 'base' });

    expect(merged.structuredCopy).toEqual({ platforms: { meta_ads: { saved: 1 } }, demand_gen: { fresh: 1 } });
  });

  it('drops the saved Reddit typed copy when a confirmed replacement brings blocks alone', () => {
    const base = brief({ selectedPlatforms: ['reddit-ads'], redditCopy: redditCopy('saved') });
    const incoming = brief({ structuredCopy: { reddit_promoted: { variants: [] } } });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['reddit-ads'], replace: ['reddit-ads'], eventFields: 'base' });

    expect([merged.structuredCopy, 'redditCopy' in merged]).toEqual([{ reddit_promoted: { variants: [] } }, false]);
  });

  it('keeps untaken typed copy from the saved brief, adds only taken platforms and never removes one', () => {
    const base = brief({ selectedPlatforms: ['reddit-ads', 'meta-ads'], redditCopy: redditCopy('saved') });
    const incoming = brief({
      selectedPlatforms: ['google-ads', 'linkedin-ads', 'reddit-ads'],
      redditCopy: redditCopy('generated'),
      structuredCopy: { google_search: {} },
    });
    const merged = mergeBriefPlatforms(base, incoming, { take: ['google-ads'], replace: [], eventFields: 'base' });

    expect(merged.redditCopy?.recommendedSubreddits).toEqual(['saved']);
    expect(merged.selectedPlatforms).toEqual(['reddit-ads', 'meta-ads', 'google-ads']);
  });
});

describe('parseBriefMergeQuery', () => {
  const planned: CampaignPlatform[] = ['google-ads', 'microsoft-ads', 'reddit-ads', 'meta-ads'];
  it.each<[string, Record<string, unknown>, string | undefined, unknown]>([
    ['no merge', {}, undefined, null],
    ['an add', { merge_take: 'reddit-ads' }, undefined, { take: ['reddit-ads'], replace: [], eventFields: 'base' }],
    [
      'a confirmed edit',
      { merge_take: 'google-ads, microsoft-ads,google-ads', merge_replace: 'google-ads', merge_event_fields: 'incoming' },
      'paid-marketing',
      { take: ['google-ads', 'microsoft-ads'], replace: ['google-ads'], eventFields: 'incoming' },
    ],
    ['a platform the brief does not plan', { merge_take: 'linkedin-ads' }, undefined, 'invalid'],
    ['an empty take', { merge_take: '' }, undefined, 'invalid'],
    ['an unknown platform', { merge_take: 'reddit-ads,hubspot' }, undefined, 'invalid'],
    ['a repeated parameter', { merge_take: ['reddit-ads', 'meta-ads'] }, undefined, 'invalid'],
    ['a replace not taken', { merge_take: 'reddit-ads', merge_replace: 'meta-ads' }, undefined, 'invalid'],
    ['unknown event fields', { merge_take: 'reddit-ads', merge_event_fields: 'mine' }, undefined, 'invalid'],
    ['an email brief', { merge_take: 'reddit-ads' }, 'email', 'invalid'],
  ])('%s', (_label, query, deliveryType, expected) => {
    expect(parseBriefMergeQuery(query, { deliveryType, selectedPlatforms: planned, keywords: [], structuredCopy: null })).toEqual(expected);
  });

  it.each([
    ['no keyword list', { keywords: null, structuredCopy: null }],
    ['copy that is not an object', { keywords: [], structuredCopy: 'text' }],
  ])('refuses a brief with %s', (_label, fields) => {
    expect(parseBriefMergeQuery({ merge_take: 'reddit-ads' }, { selectedPlatforms: ['reddit-ads'], ...fields })).toBe('invalid');
  });
});

describe('briefSaveMergeRequest (#7313)', () => {
  const paid = brief({ selectedPlatforms: ['google-ads', 'reddit-ads'] });

  it.each<[string, CampaignBriefOutput, Parameters<typeof briefSaveMergeRequest>[1], ReturnType<typeof briefSaveMergeRequest>]>([
    ['adds its platforms for a caller who does not hold the saved brief', paid, null, { take: ['google-ads', 'reddit-ads'], replace: [], eventFields: 'base' }],
    [
      'replaces its own sections for the current owner',
      paid,
      { id: 'b1', etag: '"3"' },
      { take: ['google-ads', 'reddit-ads'], replace: ['google-ads', 'reddit-ads'], eventFields: 'incoming' },
    ],
    [
      'treats an owner with no validator as anyone else',
      paid,
      { id: 'b1', etag: null, absence: 'unknown' },
      { take: ['google-ads', 'reddit-ads'], replace: [], eventFields: 'base' },
    ],
    ['keeps a save allowed to replace the stored brief a replace', paid, { id: 'b1', etag: null, absence: 'overwrite' }, null],
    ['is an ordinary save for an email brief', brief({ deliveryType: 'email' }), null, null],
    ['is an ordinary save with no platforms', brief({}), null, null],
    [
      'treats a brief with no delivery type as paid, without repeats',
      brief({ deliveryType: undefined, selectedPlatforms: ['meta-ads', 'meta-ads'] }),
      null,
      { take: ['meta-ads'], replace: [], eventFields: 'base' },
    ],
  ])('%s', (_label, saving, known, expected) => {
    expect(briefSaveMergeRequest(saving, known)).toEqual(expected);
  });

  // Rule 4: after `platform-exists`, the user confirms saving over the named sections and the save goes again.
  it.each<[string, Parameters<typeof briefSaveMergeRequest>[1], CampaignPlatform[], ReturnType<typeof briefSaveMergeRequest>]>([
    [
      'replaces only the confirmed sections it takes',
      null,
      ['reddit-ads', 'meta-ads'],
      { take: ['google-ads', 'reddit-ads'], replace: ['reddit-ads'], eventFields: 'base' },
    ],
    [
      'keeps the saved event fields for a confirmed save',
      null,
      ['google-ads', 'reddit-ads'],
      { take: ['google-ads', 'reddit-ads'], replace: ['google-ads', 'reddit-ads'], eventFields: 'base' },
    ],
    [
      'leaves the owner replacing its own sections',
      { id: 'b1', etag: '"3"' },
      ['reddit-ads'],
      { take: ['google-ads', 'reddit-ads'], replace: ['google-ads', 'reddit-ads'], eventFields: 'incoming' },
    ],
    ['ignores a confirm on a save allowed to replace the stored brief', { id: 'b1', etag: null, absence: 'overwrite' }, ['reddit-ads'], null],
  ])('%s', (_label, known, confirmed, expected) => {
    expect(briefSaveMergeRequest(paid, known, confirmed)).toEqual(expected);
  });
});

describe('briefAfterSave (#7313)', () => {
  const shown = brief({ selectedPlatforms: ['reddit-ads'] });
  const merged = brief({ selectedPlatforms: ['google-ads', 'reddit-ads'] });
  const replacedWith = brief({ selectedPlatforms: ['reddit-ads'], totalBudget: 1 });

  it.each<[string, Parameters<typeof briefAfterSave>[1], CampaignBriefOutput | undefined, CampaignBriefOutput]>([
    ['adopts the merged brief a merge wrote', { mergedBrief: merged }, undefined, merged],
    ['keeps the brief on screen after an ordinary save', {}, undefined, shown],
    ['keeps the brief on screen when the merge was refused', { conflict: 'platform-exists', mergedBrief: merged }, undefined, shown],
    ['adopts the body a full replace wrote, without mergeAdds', {}, replacedWith, replacedWith],
    ['keeps the brief on screen when the replace was refused', { conflict: 'stale-brief' }, replacedWith, shown],
  ])('%s', (_label, result, replaced, expected) => {
    expect(briefAfterSave(shown, result, replaced)).toBe(expected);
  });
});

describe('briefCombinedWithSaved (#7313)', () => {
  it('opens Implement on the saved platforms and the added one, keeping the saved event fields', () => {
    const combined = briefCombinedWithSaved(savedSearch(), generatedReddit());
    expect(combined.selectedPlatforms).toEqual(['google-ads', 'microsoft-ads', 'reddit-ads']);
    expect(combined.mergeAdds).toEqual({
      platforms: ['reddit-ads'],
      copyKeys: ['reddit_promoted'],
      inherited: { keywords: [keyword('kubecon')], negativeKeywords: ['free'], googleCallouts: ['Saved callout'] },
    });
    expect(combined.totalBudget).toBe(5000);
    expect(combined.structuredCopy).toHaveProperty('google_search');
    expect(combined.structuredCopy).toHaveProperty('reddit_promoted');
  });

  // The contract between the two halves: a save that does not own the saved brief sends and takes only what was added,
  // so the BFF finds no saved section to refuse.
  it('is saved by anyone with a merge that sends and takes only the added sections', () => {
    const combined = briefCombinedWithSaved(savedSearch(), generatedReddit());
    const request = briefSaveMergeRequest(combined, null);
    expect(request).toEqual({ take: ['reddit-ads'], replace: [], eventFields: 'base' });
    const body = briefSaveBody(combined, request);
    expect(body.selectedPlatforms).toEqual(['reddit-ads']);
    // A key of no platform (`future_block`) goes as it is: the merge writes copy only for the platforms it takes.
    expect(Object.keys(body.structuredCopy ?? {})).toEqual(['future_block', 'reddit_promoted']);
    expect(body).not.toHaveProperty('mergeAdds');
    expect(briefPlatformOverlap(savedSearch(), body, request?.take ?? [])).toEqual([]);
  });

  // An owner writes only the added sections too, never the saved ones from the loader's reading, but with the event
  // fields on screen, not the generated ones.
  it('is saved by its owner as the added sections, with the event fields on screen', () => {
    const combined = briefCombinedWithSaved(savedSearch(), generatedReddit());
    const request = briefSaveMergeRequest(combined, { id: 'b1', etag: '"3"' });
    expect(request).toEqual({ take: ['reddit-ads'], replace: ['reddit-ads'], eventFields: 'incoming' });
    const body = briefSaveBody(combined, request);
    expect(body.selectedPlatforms).toEqual(['reddit-ads']);
    expect(body.structuredCopy).not.toHaveProperty('google_search');
    expect(body.totalBudget).toBe(5000);
    const saved = { ...savedSearch(), structuredCopy: { google_search: { headlines: ['saved v2'] } } };
    const merged = mergeBriefPlatforms(saved, body, request!);
    expect(merged.totalBudget).toBe(5000);
    expect(merged.structuredCopy).toHaveProperty('google_search', { headlines: ['saved v2'] });
  });

  // A Demand Gen block added to a saved Search brief shares google-ads: sending the saved Search block too would be
  // refused as platform-exists.
  it('adds Demand Gen to a saved Search brief without offering Search back', () => {
    const generated = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_display: { headlines: ['new'] } } });
    const combined = briefCombinedWithSaved(savedSearch(), generated);
    expect(combined.structuredCopy).toHaveProperty('google_search');
    expect(combined.structuredCopy).toHaveProperty('google_display');
    const request = briefSaveMergeRequest(combined, null);
    const body = briefSaveBody(combined, request);
    expect(body.structuredCopy).not.toHaveProperty('google_search');
    expect(briefPlatformOverlap(savedSearch(), body, request?.take ?? [])).toEqual([]);
  });

  // What the operator changes on Implement is what is saved: the added section's edits and carried extensions.
  it('sends the edits made to the added sections', () => {
    const generated = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_display: { headlines: ['new'] } } });
    const edited = {
      ...briefCombinedWithSaved(brief({ selectedPlatforms: ['reddit-ads'], structuredCopy: { reddit_promoted: {} } }), generated),
      googleCallouts: ['Carried callout'],
    };
    edited.structuredCopy = { ...edited.structuredCopy, google_display: { headlines: ['edited'] } };
    const body = briefSaveBody(edited, briefSaveMergeRequest(edited, null));
    expect(body.structuredCopy).toEqual({ google_display: { headlines: ['edited'] } });
    expect(body.googleCallouts).toEqual(['Carried callout']);
  });

  it.each<[string, CampaignBriefOutput, CampaignBriefOutput]>([
    [
      'a platform the saved brief already covers, which the save refuses as platform-exists',
      savedSearch(),
      brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_search: { headlines: ['new'] } } }),
    ],
    ['a different program, which the save refuses', savedSearch(), { ...generatedReddit(), programType: 'education' }],
    ['a generated brief with no platforms', savedSearch(), brief({})],
    ['an email brief', { ...savedSearch(), deliveryType: 'email' }, { ...generatedReddit(), deliveryType: 'email' }],
  ])('hands over the generated brief as it is for %s', (_label, saved, generated) => {
    expect(briefCombinedWithSaved(saved, generated)).toBe(generated);
  });
});

describe('briefSaveBody (#7313)', () => {
  const generated = generatedReddit();
  const combined = briefCombinedWithSaved(savedSearch(), generated);

  it('sends a brief that was not combined as it is', () => {
    expect(briefSaveBody(generated, briefSaveMergeRequest(generated, null))).toBe(generated);
  });

  // Search keywords, negatives and extensions shown from the saved brief are left out, so the merge keeps what the row
  // holds; edited ones go.
  it('leaves out the shared fields still as taken from the saved brief', () => {
    const added = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_display: { headlines: ['new'] } } });
    const owned = briefCombinedWithSaved(savedSearch(), added);
    const request = briefSaveMergeRequest(owned, { id: 'b1', etag: '"3"' });
    const body = briefSaveBody(owned, request);
    expect(body.keywords).toEqual([]);
    expect(body).not.toHaveProperty('negativeKeywords');
    expect(body).not.toHaveProperty('googleCallouts');
    const newer = { ...savedSearch(), keywords: [keyword('kubecon v2')], googleCallouts: ['Newer callout'] };
    const merged = mergeBriefPlatforms(newer, body, request!);
    expect(merged.keywords).toEqual([keyword('kubecon v2')]);
    expect(merged.googleCallouts).toEqual(['Newer callout']);
    expect(briefSaveBody({ ...owned, googleCallouts: ['Edited callout'] }, request).googleCallouts).toEqual(['Edited callout']);
  });

  it('sends a combined brief whole, without what it adds, when the save replaces', () => {
    const body = briefSaveBody(combined, null);
    expect(body).not.toHaveProperty('mergeAdds');
    expect(body.selectedPlatforms).toEqual(['google-ads', 'microsoft-ads', 'reddit-ads']);
  });
});

/** A complete Implement draft, as the form emits one. */
const implDraft = (over: Partial<CampaignImplementationDraft> = {}): CampaignImplementationDraft => ({
  eventName: 'Typed name',
  countryCode: 'GB',
  registrationUrl: 'https://events.example/typed',
  headlines: ['Typed headline'],
  descriptions: ['Typed description'],
  budgetUsd: 20,
  searchBudgetPct: 60,
  startDate: '2026-12-17',
  endDate: '2027-01-16',
  includeSearch: true,
  includeDemandGen: false,
  includePerformanceMax: false,
  includeVideo: false,
  includeDisplay: false,
  linkedInAccountId: '',
  linkedInGeoTargets: [],
  linkedInTargetingProfile: 'cloud-native',
  eventSlug: 'kubecon-eu',
  ...over,
});

/** The draft keys the budget split and its flight seed, in `DRAFT_BUDGET_SPLIT_KEYS` order. */
const SPLIT_KEYS = [
  'budgetUsd',
  'googleLifetimeBudget',
  'metaBudgetUsd',
  'metaLifetimeBudget',
  'linkedInBudgetUsd',
  'linkedInLifetimeBudget',
  'linkedInDailyCapUsd',
  'redditBudgetUsd',
  'redditBudgetType',
  'startDate',
  'endDate',
];

describe('implementationDraftForAdoption (#7313)', () => {
  const shown = brief({ selectedPlatforms: ['reddit-ads', 'google-ads'], structuredCopy: { reddit_promoted: {}, google_search: {} } });
  const draft = implDraft({ redditImageUrl: 'https://img.example/typed.png' });

  it.each<[string, CampaignBriefOutput, CampaignImplementationDraft | null]>([
    ['the brief on screen itself', shown, draft],
    ['the same platforms, copy blocks, event, total and keyword lists', { ...shown, hsUtm: 'kubecon-eu-saved' }, draft],
    [
      "the saved brief's other platform, after a save-over",
      {
        ...shown,
        selectedPlatforms: ['reddit-ads', 'google-ads', 'linkedin-ads'],
        structuredCopy: { reddit_promoted: {}, google_search: {}, linkedin_sponsored: {} },
      },
      { ...draft, reseedPlatforms: ['linkedin-ads'], reseedKeys: SPLIT_KEYS },
    ],
    [
      'the saved event details, kept by a scoped save',
      { ...shown, eventDetails: details('Saved name') },
      { ...draft, reseedKeys: ['eventName', 'countryCode', 'registrationUrl', 'microsoftNegativeKeywordsText'] },
    ],
    [
      'the saved total, kept by a scoped save',
      { ...shown, totalBudget: 1 },
      {
        ...draft,
        reseedKeys: SPLIT_KEYS,
      },
    ],
    ['the saved keywords, kept by a scoped save', { ...shown, keywords: [keyword('saved')] }, { ...draft, reseedKeys: ['microsoftKeywords'] }],
    [
      'the saved negatives, kept by a scoped save',
      { ...shown, negativeKeywords: ['saved'] },
      { ...draft, reseedKeys: ['googleNegativeKeywordsText', 'microsoftNegativeKeywordsText'] },
    ],
    [
      'a copy block saved in between for a platform on screen',
      { ...shown, structuredCopy: { reddit_promoted: {}, google_search: {}, google_display: {} } },
      null,
    ],
  ])('%s', (_label, adopted, expected) => {
    expect(implementationDraftForAdoption(draft, shown, adopted)).toEqual(expected);
  });

  it('reseeds only the joining platform when the brief has no total to split', () => {
    const untotalled = { ...shown, totalBudget: null };
    const adopted = { ...untotalled, selectedPlatforms: ['reddit-ads', 'google-ads', 'linkedin-ads'] as CampaignPlatform[] };
    expect(implementationDraftForAdoption(draft, untotalled, adopted)).toEqual({ ...draft, reseedPlatforms: ['linkedin-ads'] });
  });

  it('keeps no draft when there is none', () => {
    expect(implementationDraftForAdoption(null, shown, { ...shown, selectedPlatforms: ['meta-ads'] })).toBeNull();
  });
});

describe('implementationDraftForReplay (#7313)', () => {
  const held = implDraft({
    redditBudgetUsd: 300,
    redditBudgetType: 'daily',
    redditImageUrl: 'https://img.example/typed.png',
    microsoftBudgetUsd: 15,
    googleCallouts: ['Typed'],
    bidding: { 'reddit-ads': { strategy: 'manual', bidAmount: 2 } },
  });
  const seeded = implDraft({
    eventName: 'Saved name',
    registrationUrl: 'https://events.example/saved',
    budgetUsd: 10,
    startDate: '2026-12-18',
    endDate: '2027-03-15',
    redditBudgetUsd: 150,
    redditBudgetType: 'lifetime',
    redditImageUrl: '',
    microsoftBudgetUsd: 50,
    googleCallouts: ['Saved'],
    linkedInBudgetUsd: 150,
    linkedInGeoTargets: [{ label: 'Europe', urn: 'urn:li:geo:1' }],
    bidding: { 'reddit-ads': { strategy: 'automatic', bidAmount: null }, 'linkedin-ads': { strategy: 'automatic', bidAmount: null } },
  });

  it('keeps edits but takes an added split platform, the split with its modes and flight, and its bidding from the seed', () => {
    const replay = implementationDraftForReplay({ ...held, reseedPlatforms: ['linkedin-ads'], reseedKeys: SPLIT_KEYS }, seeded);
    expect(replay).toMatchObject({
      eventName: 'Typed name',
      redditImageUrl: 'https://img.example/typed.png',
      googleCallouts: ['Typed'],
      microsoftBudgetUsd: 15,
      budgetUsd: 10,
      redditBudgetUsd: 150,
      redditBudgetType: 'lifetime',
      startDate: '2026-12-18',
      endDate: '2027-03-15',
      linkedInBudgetUsd: 150,
      linkedInGeoTargets: [{ label: 'Europe', urn: 'urn:li:geo:1' }],
      bidding: { 'reddit-ads': { strategy: 'manual', bidAmount: 2 }, 'linkedin-ads': { strategy: 'automatic', bidAmount: null } },
    });
    expect('reseedPlatforms' in replay).toBe(false);
  });

  it('reseeds every Google field when Google joins, and leaves the split alone for a platform outside it', () => {
    expect(implementationDraftForReplay({ ...held, reseedPlatforms: ['google-ads'], reseedKeys: SPLIT_KEYS }, seeded)).toMatchObject({
      googleCallouts: ['Saved'],
      redditBudgetUsd: 150,
    });
    expect(implementationDraftForReplay({ ...held, reseedPlatforms: ['microsoft-ads'] }, seeded)).toMatchObject({
      microsoftBudgetUsd: 50,
      redditBudgetUsd: 300,
      endDate: '2027-01-16',
    });
  });

  it('takes the marked keys from the seed, and returns an unmarked draft as it is', () => {
    const replay = implementationDraftForReplay({ ...held, reseedKeys: ['eventName', 'countryCode', 'registrationUrl'] }, seeded);
    expect(replay).toMatchObject({ eventName: 'Saved name', registrationUrl: 'https://events.example/saved', redditBudgetUsd: 300 });
    expect('reseedKeys' in replay).toBe(false);
    expect(implementationDraftForReplay(held, seeded)).toBe(held);
  });

  it('takes the split and flight from the seed when the saved total or dates are kept, with no platform added', () => {
    const marked = implementationDraftForAdoption(held, brief({}), brief({ totalBudget: 1 }));
    expect(implementationDraftForReplay(marked as CampaignImplementationDraft, seeded)).toMatchObject({
      eventName: 'Typed name',
      budgetUsd: 10,
      startDate: '2026-12-18',
      endDate: '2027-03-15',
      redditBudgetUsd: 150,
      redditBudgetType: 'lifetime',
      microsoftBudgetUsd: 15,
    });
  });

  it('resets a Google total budget with the amount it was paired with (#7574)', () => {
    const marked = implementationDraftForAdoption({ ...held, googleLifetimeBudget: true }, brief({}), brief({ totalBudget: 1 }));
    expect(implementationDraftForReplay(marked as CampaignImplementationDraft, { ...seeded, googleLifetimeBudget: false })).toMatchObject({
      budgetUsd: 10,
      googleLifetimeBudget: false,
    });
  });

  it("takes Microsoft's keywords from the seed when the saved list is kept, and keeps its other edits", () => {
    const keywordsHeld = { ...held, microsoftKeywords: [{ text: 'generated', matchType: 'Phrase' as const }] };
    const keywordsSeeded = { ...seeded, microsoftKeywords: [{ text: 'saved', matchType: 'Exact' as const }] };
    const marked = implementationDraftForAdoption(keywordsHeld, brief({}), brief({ keywords: [keyword('saved')] }));
    expect(implementationDraftForReplay(marked as CampaignImplementationDraft, keywordsSeeded)).toMatchObject({
      microsoftKeywords: [{ text: 'saved', matchType: 'Exact' }],
      microsoftBudgetUsd: 15,
      budgetUsd: held.budgetUsd,
    });
  });
});

describe('briefRefusalOffersReplace (#7313)', () => {
  it.each<[Parameters<typeof briefRefusalOffersReplace>[0], boolean]>([
    ['unowned-brief-exists', true],
    ['platform-exists', true],
    ['merge-refused', false],
    ['stale-brief', false],
    [undefined, false],
  ])('%s: %s', (conflict, expected) => {
    expect(briefRefusalOffersReplace(conflict)).toBe(expected);
  });
});

describe('briefSaveOverOffer (#7313 rule 4)', () => {
  const refused = { status: 'error' as const, conflict: 'platform-exists' as const, conflictPlatforms: ['google-ads', 'reddit-ads'] as CampaignPlatform[] };

  it('offers the named sections with their names', () => {
    expect(briefSaveOverOffer(refused, false)).toEqual({ platforms: ['google-ads', 'reddit-ads'], names: 'Google Ads and Reddit Ads' });
  });

  it.each<[string, Parameters<typeof briefSaveOverOffer>[0], boolean]>([
    ['while a save is in flight', refused, true],
    ['on another refusal', { ...refused, conflict: 'unowned-brief-exists' }, false],
    ['when the refusal named no platforms', { ...refused, conflictPlatforms: [] }, false],
    ['once the save is no longer refused', { ...refused, status: 'saved' }, false],
  ])('offers nothing %s', (_label, state, inFlight) => {
    expect(briefSaveOverOffer(state, inFlight)).toBeNull();
  });
});

describe('briefSaveOverPlatforms (#7313 rule 4)', () => {
  it.each<[string, CampaignPlatform[], CampaignPlatform[] | undefined, CampaignPlatform[]]>([
    ['offers what a first refusal named', [], ['google-ads'], ['google-ads']],
    ['keeps an earlier confirm when another writer added a section', ['google-ads'], ['reddit-ads'], ['google-ads', 'reddit-ads']],
    ['repeats nothing', ['google-ads'], ['google-ads'], ['google-ads']],
  ])('%s', (_label, confirmed, refused, expected) => {
    expect(briefSaveOverPlatforms(confirmed, refused)).toEqual(expected);
  });
});
