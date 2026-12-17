// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignBriefOutput, CampaignEventDetails, CampaignKeyword, CampaignPlatform, RedditBriefCopy } from '../interfaces/campaign.interface';
import {
  briefAdoptionResetsDraft,
  briefAfterSave,
  briefCombinedWithSaved,
  briefCoversPlatform,
  briefMergeRefusal,
  briefPlatformOverlap,
  briefRefusalOffersReplace,
  flatBriefCopy,
  briefSaveBody,
  briefSaveMergeRequest,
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
    ['takes keywords once a search platform is confirmed', savedSearch(), ['google-ads'], ['google-ads'], 'cloud native'],
    ['takes keywords when the saved brief has none', brief({}), ['microsoft-ads'], [], 'cloud native'],
    ['keeps saved keywords over an empty generated list, even confirmed', savedSearch(), ['google-ads'], ['google-ads'], 'kubecon'],
    ['ignores keywords when no search platform is taken', brief({}), ['reddit-ads'], [], ''],
  ])('%s', (label, base, take, replace, expected) => {
    const keywords = label.includes('empty generated') ? [] : [keyword('cloud native')];
    const incoming = brief({ keywords, negativeKeywords: ['jobs'] });
    const merged = mergeBriefPlatforms(base, incoming, { take, replace, eventFields: 'base' });
    expect(merged.keywords.map((k) => k.term).join()).toBe(expected);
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
});

describe('briefAfterSave (#7313)', () => {
  const sent = brief({ selectedPlatforms: ['reddit-ads'] });
  const merged = brief({ selectedPlatforms: ['google-ads', 'reddit-ads'] });

  it.each<[string, Parameters<typeof briefAfterSave>[1], CampaignBriefOutput]>([
    ['adopts the merged brief a merge wrote', { mergedBrief: merged }, merged],
    ['keeps the sent brief after an ordinary save', {}, sent],
    ['keeps the sent brief when the merge was refused', { conflict: 'platform-exists', mergedBrief: merged }, sent],
  ])('%s', (_label, result, expected) => {
    expect(briefAfterSave(sent, result)).toBe(expected);
  });
});

describe('briefCombinedWithSaved (#7313)', () => {
  it('opens Implement on the saved platforms and the added one, keeping the saved event fields', () => {
    const generated = generatedReddit();
    const combined = briefCombinedWithSaved(savedSearch(), generated);
    expect(combined.selectedPlatforms).toEqual(['google-ads', 'microsoft-ads', 'reddit-ads']);
    expect(combined.mergeIncoming).toBe(generated);
    expect(combined.totalBudget).toBe(5000);
    expect(combined.structuredCopy).toHaveProperty('google_search');
    expect(combined.structuredCopy).toHaveProperty('reddit_promoted');
  });

  // The contract between the two halves: the save a combined brief makes sends and takes only what was generated, so
  // the BFF finds no saved platform to refuse, whoever holds the saved brief.
  it.each<[string, Parameters<typeof briefSaveMergeRequest>[1], CampaignPlatform[]]>([
    ['anyone', null, []],
    ['the owner', { id: 'b1', etag: '"3"' }, ['reddit-ads']],
  ])('is saved by %s with a merge that takes only the generated platforms', (_label, known, replace) => {
    const generated = generatedReddit();
    const combined = briefCombinedWithSaved(savedSearch(), generated);
    const request = briefSaveMergeRequest(combined, known);
    expect(request).toEqual({ take: ['reddit-ads'], replace, eventFields: replace.length > 0 ? 'incoming' : 'base' });
    expect(briefSaveBody(combined, request)).toBe(generated);
    expect(briefPlatformOverlap(savedSearch(), generated, request?.take ?? [])).toEqual([]);
  });

  // A Demand Gen block added to a saved Search brief shares google-ads: sending the combined brief would carry the
  // saved Search block back and be refused as platform-exists.
  it('adds Demand Gen to a saved Search brief without offering Search back', () => {
    const generated = brief({ selectedPlatforms: ['google-ads'], structuredCopy: { google_display: { headlines: ['new'] } } });
    const combined = briefCombinedWithSaved(savedSearch(), generated);
    expect(combined.structuredCopy).toHaveProperty('google_search');
    expect(combined.structuredCopy).toHaveProperty('google_display');
    const request = briefSaveMergeRequest(combined, null);
    const body = briefSaveBody(combined, request);
    expect(body).toBe(generated);
    expect(briefPlatformOverlap(savedSearch(), body, request?.take ?? [])).toEqual([]);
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
    expect(briefSaveBody(generated, null)).toBe(generated);
  });

  it('sends a combined brief whole, without the generated one, when the save replaces', () => {
    const body = briefSaveBody(combined, null);
    expect(body).not.toHaveProperty('mergeIncoming');
    expect(body.selectedPlatforms).toEqual(['google-ads', 'microsoft-ads', 'reddit-ads']);
  });
});

describe('briefAdoptionResetsDraft (#7313)', () => {
  const shown = brief({ selectedPlatforms: ['reddit-ads'], structuredCopy: { reddit_promoted: { variants: [] } } });

  it.each<[string, CampaignBriefOutput, boolean]>([
    ['the brief on screen itself', shown, false],
    ['the same platforms and copy blocks', { ...shown, totalBudget: 1 }, false],
    ['a platform saved in between', { ...shown, selectedPlatforms: ['google-ads', 'reddit-ads'] }, true],
    ['a copy block saved in between', { ...shown, structuredCopy: { reddit_promoted: { variants: [] }, google_search: {} } }, true],
  ])('%s: %s', (_label, adopted, expected) => {
    expect(briefAdoptionResetsDraft(shown, adopted)).toBe(expected);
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
