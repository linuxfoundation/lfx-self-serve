// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  CampaignBriefEditionFacts,
  CampaignBriefLoadResult,
  CampaignBriefLookupHit,
  CampaignBriefOutput,
  CampaignEventDetails,
} from '../interfaces/campaign.interface';
import {
  campaignBriefIsEarlierEdition,
  campaignBriefIsOtherEdition,
  campaignBriefLookupKeepsLooking,
  campaignBriefLookupPick,
  campaignBriefUnreadableRowIsOtherEdition,
  campaignBriefNamesNoEdition,
  campaignEditedEditionSlug,
  campaignEditionBriefSlug,
  campaignEventEditionYear,
  campaignGeneratedBriefSlug,
  campaignPickedEditionFacts,
} from './campaign-brief-edition.utils';

const facts = (overrides: Partial<CampaignBriefEditionFacts> = {}): CampaignBriefEditionFacts => ({
  dates: '',
  name: '',
  slug: 'kubecon-cloudnativecon-europe',
  ...overrides,
});

describe('campaignEventEditionYear', () => {
  it('reads the year from the dates first', () => {
    expect(campaignEventEditionYear(facts({ dates: 'March 23-26, 2027', name: 'KubeCon 2026' }))).toBe(2027);
  });

  it('takes the starting year of a run across New Year, however the year is written', () => {
    expect(campaignEventEditionYear(facts({ dates: 'December 30, 2026 - January 2' }))).toBe(2026);
    expect(campaignEventEditionYear(facts({ dates: 'December 30 - January 2, 2027' }))).toBe(2026);
  });

  it('falls back to the name, then to a year segment of the slug', () => {
    expect(campaignEventEditionYear(facts({ name: 'Open Source Summit Japan 2027' }))).toBe(2027);
    expect(campaignEventEditionYear(facts({ slug: 'open-source-summit-europe-2028' }))).toBe(2028);
    expect(campaignEventEditionYear(facts({ slug: 'open-source-summit-2028-japan' }))).toBe(2028);
  });

  it('is null when nothing names a year', () => {
    expect(campaignEventEditionYear(facts({ dates: 'TBA', name: 'KubeCon Europe' }))).toBeNull();
  });
});

describe('campaignEditionBriefSlug', () => {
  it('appends the edition year', () => {
    expect(campaignEditionBriefSlug('kubecon-cloudnativecon-europe', 2027)).toBe('kubecon-cloudnativecon-europe-2027');
  });

  it('leaves an empty slug, a slug that already names a year, or an unknown year alone', () => {
    expect(campaignEditionBriefSlug('', 2027)).toBe('');
    expect(campaignEditionBriefSlug('kubecon-europe-2027', 2027)).toBe('kubecon-europe-2027');
    expect(campaignEditionBriefSlug('open-source-summit-2027-japan', 2027)).toBe('open-source-summit-2027-japan');
    expect(campaignEditionBriefSlug('kubecon-europe', null)).toBe('kubecon-europe');
  });
});

describe('campaignEditedEditionSlug', () => {
  it('moves a year segment to the corrected year, and leaves anything else alone', () => {
    expect(campaignEditedEditionSlug('kubecon-europe-2026', 2026, 2027)).toBe('kubecon-europe-2027');
    expect(campaignEditedEditionSlug('kubecon-europe', 2026, 2027)).toBe('kubecon-europe');
    expect(campaignEditedEditionSlug('kubecon-europe-2026', 2026, 2026)).toBe('kubecon-europe-2026');
    expect(campaignEditedEditionSlug('kubecon-europe-2026', null, 2027)).toBe('kubecon-europe-2026');
  });
});

describe('campaignBriefNamesNoEdition (#6803)', () => {
  it.each<[string, Partial<CampaignBriefEditionFacts>, boolean]>([
    ['a brief with no dates, no year in its name and a year-less key', {}, true],
    ['a brief whose name only has no year', { name: 'Kubecon Cloudnativecon Europe' }, true],
    ['a brief whose dates name a day and year', { dates: 'March 15-18, 2027' }, false],
    ['a brief whose dates name only a year', { dates: 'Spring 2027' }, false],
    ['a brief whose name names the year', { name: 'KubeCon EU 2027' }, false],
    ['a brief filed under an edition key', { slug: 'kubecon-cloudnativecon-europe-2027' }, false],
  ])('%s', (_name, overrides, expected) => {
    expect(campaignBriefNamesNoEdition(facts(overrides))).toBe(expected);
  });
});

/** A complete stored brief whose event details carry `details`, typed in full so a new required field fails here. */
const briefOutput = (details: Partial<CampaignBriefEditionFacts>): CampaignBriefOutput => {
  const eventDetails: CampaignEventDetails = {
    sourceText: '',
    city: '',
    countryCode: '',
    audience: '',
    themes: [],
    registrationUrl: '',
    speakers: [],
    formatNotes: '',
    description: '',
    agendaUrl: '',
    cfpUrl: '',
    venueUrl: '',
    sponsorshipUrl: '',
    ...facts(details),
  };
  return { eventDetails, structuredCopy: null, keywords: [], hsUtm: null, totalBudget: null, campaignGoal: null };
};

describe('the url lookup over the edition keys (#6803)', () => {
  const hit = (
    status: CampaignBriefLoadResult['status'] | null,
    details: Partial<CampaignBriefEditionFacts> = {},
    matchedSlug = 'k'
  ): CampaignBriefLookupHit => ({
    matchedSlug,
    result:
      status === null
        ? null
        : {
            status,
            briefId: status === 'loaded' ? 'b' : null,
            brief: status === 'loaded' ? briefOutput(details) : null,
            etag: null,
            approved: true,
          },
  });
  const undated = hit('loaded', {}, 'undated');
  const dated = hit('loaded', { dates: 'March 15-18, 2027' }, 'dated');

  it.each<[string, CampaignBriefLookupHit, boolean]>([
    ['a miss', hit('none'), true],
    ['a brief that names no edition', undated, true],
    ['a dated brief', dated, false],
    ['an unreadable brief', hit('unreadable'), false],
    ['a failed request', hit(null), false],
  ])('keeps looking after %s: %s', (_name, found, expected) => {
    expect(campaignBriefLookupKeepsLooking(found)).toBe(expected);
  });

  it.each<[string, CampaignBriefLookupHit, CampaignBriefLookupHit, CampaignBriefLookupHit]>([
    ['an undated brief over a miss', undated, hit('none'), undated],
    ['an undated brief over a failed request', undated, hit(null), undated],
    ['a dated brief over an undated one', undated, dated, dated],
    ['an unreadable edition row over an undated brief', undated, hit('unreadable', {}, 'row'), hit('unreadable', {}, 'row')],
    ['the next answer after a miss', hit('none'), dated, dated],
  ])('keeps %s', (_name, held, next, expected) => {
    expect(campaignBriefLookupPick(held, next)).toEqual(expected);
  });

  describe("this year's key, asked first (#6885)", () => {
    const monthOnly = hit('loaded', { dates: 'March 2026' }, 'kubecon-cloudnativecon-europe-2026');
    const unreadable = hit('unreadable', {}, 'kubecon-cloudnativecon-europe-2026');
    const dayDated = hit('loaded', { dates: 'March 15-18, 2026' }, 'kubecon-cloudnativecon-europe-2026');
    const upcoming = hit('loaded', { dates: 'March 15-18, 2027' }, 'kubecon-cloudnativecon-europe-2027');

    it.each<[string, CampaignBriefLookupHit, number | undefined, boolean]>([
      ['a brief with no full day', monthOnly, 2026, true],
      ['an unreadable row', unreadable, 2026, true],
      ['a brief with a full day, which the skip judges', dayDated, 2026, false],
      ['a brief with no full day, for a Post-Event send', monthOnly, undefined, false],
      ['an unreadable row under last year’s key', hit('unreadable', {}, 'kubecon-cloudnativecon-europe-2025'), 2026, false],
    ])('keeps looking after %s: %s', (_name, found, currentYear, expected) => {
      expect(campaignBriefLookupKeepsLooking(found, currentYear)).toBe(expected);
    });

    it.each<[string, CampaignBriefLookupHit, CampaignBriefLookupHit, CampaignBriefLookupHit]>([
      ['the upcoming edition over an unplaced brief', monthOnly, upcoming, upcoming],
      ['the upcoming edition over an unreadable row', unreadable, upcoming, upcoming],
      ['the unplaced brief when no later key holds one', monthOnly, hit('none'), monthOnly],
    ])('picks %s', (_name, held, next, expected) => {
      expect(campaignBriefLookupPick(held, next, 2026)).toEqual(expected);
    });
  });
});

describe('campaignBriefIsEarlierEdition', () => {
  const december2026 = new Date(2026, 11, 4);

  it('is true for an edition that has already started, this calendar year included', () => {
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'April 1-4, 2025' }), december2026)).toBe(true);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'March 23-26, 2026' }), december2026)).toBe(true);
  });

  it('is false for an edition still to come', () => {
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'December 4-5, 2026' }), december2026)).toBe(false);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'March 23-26, 2027' }), december2026)).toBe(false);
  });

  it('falls back to the year when the dates name no day, and skips nothing that names no year', () => {
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'Spring 2025' }), december2026)).toBe(true);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'Spring 2026' }), december2026)).toBe(false);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'TBA', name: 'KubeCon' }), december2026)).toBe(false);
  });

  it("keeps the edition that just ran on offer for a Post-Event send, but not last year's", () => {
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'November 10-13, 2026' }), december2026, true)).toBe(false);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'November 12-15, 2025' }), december2026, true)).toBe(true);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'Fall 2025' }), new Date(2026, 0, 10), true)).toBe(false);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'Fall 2024' }), new Date(2026, 0, 10), true)).toBe(true);
  });
});

describe('campaignBriefIsOtherEdition', () => {
  const december2026 = new Date(2026, 11, 4);
  const draft2027 = facts({ dates: 'March 23-26, 2027' });

  it.each([
    ['an edition that has already started', facts({ dates: 'March 23-26, 2026' }), null, true],
    ['an edition still to come, with nothing generated', facts({ dates: 'March 20-23, 2028' }), null, false],
    ['the generated edition', facts({ dates: 'March 23-26, 2027' }), draft2027, false],
    ['another year than the generated edition', facts({ dates: 'March 20-23, 2028' }), draft2027, true],
    ['a brief that names no year', facts({ dates: 'TBA', name: 'KubeCon' }), draft2027, false],
    ['a generated edition that names no year', facts({ dates: 'March 20-23, 2028' }), facts({ dates: 'TBA' }), false],
  ])('before or after generation: %s is %s', (_label, saved, generated, expected) => {
    expect(campaignBriefIsOtherEdition(saved, december2026, { generated })).toBe(expected);
  });

  it.each([
    ['the edition that just ran, whatever year was generated', facts({ dates: 'November 10-13, 2026' }), draft2027, false],
    ["last year's edition", facts({ dates: 'November 12-15, 2025' }), null, true],
    ['its own edition, drafted a few weeks ahead', facts({ dates: 'December 28-30, 2026' }), null, false],
    ["next year's edition under a year-less slug", facts({ dates: 'November 9-12, 2027' }), null, true],
    ['an edition three months ahead, past the advance-drafting allowance', facts({ dates: 'March 4-6, 2027' }), null, true],
    ['next June, while last June is still inside the window', facts({ dates: 'June 4-6, 2027' }), null, true],
    ['last June, 183 days back', facts({ dates: 'June 4-6, 2026' }), null, false],
    ['a later year when the dates name no day', facts({ dates: 'Fall 2027' }), null, true],
    ['this year when the dates name no day', facts({ dates: 'Fall 2026' }), null, false],
  ])('for a Post-Event send: %s is %s', (_label, saved, generated, expected) => {
    expect(campaignBriefIsOtherEdition(saved, december2026, { postEvent: true, generated })).toBe(expected);
  });
});

describe('campaignGeneratedBriefSlug', () => {
  const generated = facts({ dates: 'March 23-26, 2027' });

  it('uses the edition slug when nothing was offered', () => {
    expect(campaignGeneratedBriefSlug(generated, null)).toBe('kubecon-cloudnativecon-europe-2027');
  });

  it('keeps a pre-edition brief key when the offered brief is for the same edition', () => {
    expect(campaignGeneratedBriefSlug(generated, facts({ dates: 'March 2027' }))).toBe('kubecon-cloudnativecon-europe');
    expect(campaignGeneratedBriefSlug(generated, facts({ dates: 'TBA' }))).toBe('kubecon-cloudnativecon-europe');
  });

  it('files a new edition separately from an offered brief for another edition or slug', () => {
    expect(campaignGeneratedBriefSlug(generated, facts({ dates: 'April 1-4, 2026' }))).toBe('kubecon-cloudnativecon-europe-2027');
    expect(campaignGeneratedBriefSlug(generated, facts({ slug: 'kubecon-japan', dates: '2027' }))).toBe('kubecon-cloudnativecon-europe-2027');
  });

  it('leaves a slug with no known year as generated', () => {
    expect(campaignGeneratedBriefSlug(facts(), null)).toBe('kubecon-cloudnativecon-europe');
  });
});

describe('campaignPickedEditionFacts (#6851)', () => {
  const now = new Date(2026, 11, 8);
  const dated = (dates: string) => ({ name: 'KubeCon Europe', dates, slug: 'kubecon-cloudnativecon-europe' });

  it.each([
    [
      { name: 'KubeCon Europe', startDate: '2027-03-15' },
      { name: 'KubeCon Europe', dates: '2027-03-15', slug: '' },
    ],
    [
      { name: 'KubeCon Europe', startDate: ' 2027-03-15 ' },
      { name: 'KubeCon Europe', dates: '2027-03-15', slug: '' },
    ],
    [{ name: 'KubeCon Europe' }, null],
    [{ name: 'KubeCon Europe', startDate: '' }, null],
    [{ name: 'KubeCon Europe 2027', startDate: 'soon' }, null],
  ])('%j → %j', (event, expected) => {
    expect(campaignPickedEditionFacts(event)).toEqual(expected);
  });

  it.each([
    ['April 24-27, 2028', true],
    ['March 15-18, 2027', false],
    ['', false],
  ])('a saved brief dated %j is another edition of a 2027 pick: %s', (dates, expected) => {
    const picked = campaignPickedEditionFacts({ name: 'KubeCon Europe', startDate: '2027-03-15' });
    expect(campaignBriefIsOtherEdition(dated(dates), now, { generated: picked })).toBe(expected);
  });
});

describe('campaignBriefUnreadableRowIsOtherEdition (#6885)', () => {
  const pick2028 = { name: 'KubeCon Europe', dates: '2028-04-24', slug: '' };

  it.each<[string, string, typeof pick2028 | null, boolean]>([
    ["another edition's year key", 'kubecon-cloudnativecon-europe-2027', pick2028, true],
    ["the known edition's year key", 'kubecon-cloudnativecon-europe-2028', pick2028, false],
    ['a key with no year', 'kubecon-cloudnativecon-europe', pick2028, false],
    ['no known edition', 'kubecon-cloudnativecon-europe-2027', null, false],
  ])('%s', (_name, slug, known, expected) => {
    expect(campaignBriefUnreadableRowIsOtherEdition(slug, known)).toBe(expected);
  });
});
