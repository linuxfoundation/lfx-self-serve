// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignServiceBriefIndexDoc } from '../interfaces/campaign-optimize.interface';
import { CampaignEventBriefMatch } from '../interfaces/campaign.interface';
import { campaignGeneratedBriefSlug } from './campaign-brief-edition.utils';
import { campaignEventAddress, campaignEventAddressesDiffer } from './campaign-event-address.utils';
import {
  campaignEventBriefMatches,
  campaignEventBriefPick,
  campaignEventBriefsForEdition,
  campaignEventKeyedDetails,
  campaignEventUrlSlug,
} from './campaign-event-brief.utils';

const HOST = 'https://events.linuxfoundation.org';
const KUBECON = `${HOST}/kubecon-cloudnativecon-europe/`;
const OPENTOFU = `${KUBECON}co-located-events/opentofu-day/`;

describe('campaignEventAddress (#7859)', () => {
  it.each([
    ['a missing trailing slash', `${HOST}/kubecon-cloudnativecon-europe`],
    ['www, http and case', 'http://WWW.events.linuxfoundation.org/KubeCon-CloudNativeCon-Europe/'],
    ['a sub-page', `${KUBECON}register/`],
    ['nested sub-pages', `${KUBECON}program/cfp/`],
    ['tracking parameters and a fragment', `${KUBECON}?utm_source=x&gclid=1#top`],
    ['ad click ids', `${KUBECON}?twclid=a&ttclid=b&gbraid=c&gad_source=1&rdt_cid=d`],
    ['referral and email ids', `${KUBECON}?ref=a&mc_cid=b&_hsenc=c&_gl=d`],
  ])('is the same event with %s', (_, url) => {
    expect(campaignEventAddress(url)).toBe(campaignEventAddress(KUBECON));
  });

  it.each([
    ['a co-located day', OPENTOFU],
    ['a day listed under a sub-page', `${KUBECON}program/opentofu-day/`],
    ['another host', 'https://example.org/kubecon-cloudnativecon-europe/'],
    ['a query that picks the event', `${KUBECON}?event=5`],
  ])('is another event for %s', (_, url) => {
    expect(campaignEventAddressesDiffer(url, KUBECON)).toBe(true);
  });

  it('keeps an escaped separator apart from a real one', () => {
    expect(campaignEventAddressesDiffer(`${HOST}/summer%2Fcon/`, `${HOST}/summer/con/`)).toBe(true);
    expect(campaignEventAddressesDiffer(`${KUBECON}?event=a%26year%3D2027`, `${KUBECON}?event=a&year=2027`)).toBe(true);
  });

  it('has no address for anything but an http(s) URL, which decides nothing', () => {
    expect([campaignEventAddress(''), campaignEventAddress('kubecon'), campaignEventAddress('ftp://x.org/a')]).toEqual([null, null, null]);
    expect(campaignEventAddressesDiffer(undefined, KUBECON)).toBe(false);
  });
});

describe('campaignEventUrlSlug (#7859)', () => {
  it.each([
    [KUBECON, 'kubecon-cloudnativecon-europe'],
    [`${KUBECON}register/`, 'kubecon-cloudnativecon-europe'],
    [OPENTOFU, 'opentofu-day-kubecon-cloudnativecon-europe'],
    [`${HOST}/kubecon-cloudnativecon-north-america/co-located-events/opentofu-day/`, 'opentofu-day-kubecon-cloudnativecon-north-america'],
    ['https://example.org/events/Finance%20Forum', 'finance-forum'],
    ['https://example.org/events/100%', '100'],
    [`${HOST}/`, ''],
    ['https://example.org/event?id=5', ''],
    ['not a url', ''],
  ])('%s gives "%s"', (url, slug) => {
    expect(campaignEventUrlSlug(url)).toBe(slug);
  });
});

describe('the key of a generated event brief (#7859)', () => {
  const written = (slug: string, dates = 'March 15, 2027') => ({ name: 'OpenTofu Day Europe', dates, slug });
  const keyOf = (slug: string, dates?: string) => campaignGeneratedBriefSlug(campaignEventKeyedDetails(written(slug, dates), OPENTOFU), null, slug);

  it('does not depend on the wording the generator chose', () => {
    const key = 'opentofu-day-kubecon-cloudnativecon-europe-2027';
    expect([keyOf('opentofu-day-europe'), keyOf('opentofu-day-kubecon-cloudnativecon-europe'), keyOf('opentofu-day-europe-2027', '')]).toEqual([key, key, key]);
  });

  it("keeps the generator's slug when the address names no event", () => {
    expect(campaignEventKeyedDetails(written('opentofu-day'), `${HOST}/`).slug).toBe('opentofu-day');
  });

  it.each([
    ['the same page under other wording', { slug: 'opentofu-day-europe-2027', dates: 'March 15, 2027', eventPageUrl: OPENTOFU }, 'opentofu-day-europe-2027'],
    ['another edition of the page', { slug: 'opentofu-day-europe-2026', dates: 'March 23, 2026', eventPageUrl: OPENTOFU }, null],
    ['another page', { slug: 'kubecon-2027', dates: 'March 15, 2027', eventPageUrl: KUBECON }, null],
    ['no stored page, under the written slug', { slug: 'opentofu-day-europe-2027', dates: 'March 15, 2027' }, 'opentofu-day-europe-2027'],
    ['no stored page, under an unrelated slug', { slug: 'other-2027', dates: 'March 15, 2027' }, null],
  ])('with a saved brief for %s', (_, saved, kept) => {
    const generated = campaignEventKeyedDetails(written('opentofu-day-europe'), OPENTOFU);
    expect(campaignGeneratedBriefSlug(generated, { name: '', ...saved }, 'opentofu-day-europe')).toBe(
      kept ?? 'opentofu-day-kubecon-cloudnativecon-europe-2027'
    );
  });
});

describe('campaignEventBriefMatches (#7859)', () => {
  const doc = (event_slug: string, overrides: Partial<CampaignServiceBriefIndexDoc> = {}): CampaignServiceBriefIndexDoc => ({
    id: event_slug,
    event_slug,
    status: 'approved',
    delivery_type: 'paid-marketing',
    stage: '',
    event_details: { name: 'OpenTofu Day', dates: 'March 15, 2027', eventPageUrl: OPENTOFU },
    ...overrides,
  });
  const slugs = (docs: CampaignServiceBriefIndexDoc[], delivery: 'paid-marketing' | 'email' = 'paid-marketing', stage = '') =>
    campaignEventBriefMatches(docs, OPENTOFU, delivery, stage).map((match) => match.eventSlug);

  it('finds every brief for the page, drafts and rows indexed before the delivery type included', () => {
    const legacy = doc('c', { delivery_type: undefined, stage: undefined });
    expect(slugs([doc('b', { status: 'draft' }), doc('a'), legacy])).toEqual(['a', 'b', 'c']);
  });

  it.each([
    ['archived', { status: 'archived' }],
    ['for another surface', { delivery_type: 'email', stage: 'Registration Push' }],
    ['for another page', { event_details: { eventPageUrl: KUBECON } }],
    ['without a stored page', { event_details: { registrationUrl: OPENTOFU } }],
    ['without details', { event_details: null }],
    ['without a slug', { event_slug: '' }],
  ])('leaves out a brief %s', (_, overrides) => {
    expect(slugs([doc('a', overrides)])).toEqual([]);
  });

  it('matches one send of an email series', () => {
    const sends = [doc('a', { delivery_type: 'email', stage: 'Registration Push' }), doc('b', { delivery_type: 'email', stage: 'Post-Event' })];
    expect(slugs(sends, 'email', 'Post-Event')).toEqual(['b']);
  });
});

describe('choosing among an event page’s briefs (#7859)', () => {
  const match = (eventSlug: string, dates: string): CampaignEventBriefMatch => ({ eventSlug, name: '', dates, platforms: [] });
  const now = new Date(2026, 11, 29);

  it('keeps only the edition being planned', () => {
    const all = [match('a', 'March 23, 2026'), match('b', 'March 15, 2027'), match('c', 'March 20, 2028')];
    expect(campaignEventBriefsForEdition(all, now).map((m) => m.eventSlug)).toEqual(['b', 'c']);
    expect(campaignEventBriefsForEdition(all, now, { generated: { name: '', slug: '', dates: 'March 15, 2027' } }).map((m) => m.eventSlug)).toEqual(['b']);
  });

  it('offers a single brief, never picks among several, and keeps the one already on offer', () => {
    const [a, b] = [match('a', ''), match('b', '')];
    expect([
      campaignEventBriefPick([], null),
      campaignEventBriefPick([a], null),
      campaignEventBriefPick([a, b], null),
      campaignEventBriefPick([a, b], 'b'),
    ]).toEqual([null, 'a', null, 'b']);
  });
});
