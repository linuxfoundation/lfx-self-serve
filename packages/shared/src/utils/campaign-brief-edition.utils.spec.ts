// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  campaignBriefIsEarlierEdition,
  campaignEditionBriefSlug,
  campaignEventEditionYear,
  campaignGeneratedBriefSlug,
  CampaignBriefEditionFacts,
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

  it('takes the starting year of a run across New Year', () => {
    expect(campaignEventEditionYear(facts({ dates: 'Dec 30, 2026 - Jan 2, 2027' }))).toBe(2026);
  });

  it('falls back to the name, then to a year at the end of the slug', () => {
    expect(campaignEventEditionYear(facts({ name: 'Open Source Summit Japan 2027' }))).toBe(2027);
    expect(campaignEventEditionYear(facts({ slug: 'open-source-summit-europe-2028' }))).toBe(2028);
  });

  it('is null when nothing names a year', () => {
    expect(campaignEventEditionYear(facts({ dates: 'TBA', name: 'KubeCon Europe' }))).toBeNull();
  });
});

describe('campaignEditionBriefSlug', () => {
  it('appends the edition year', () => {
    expect(campaignEditionBriefSlug('kubecon-cloudnativecon-europe', 2027)).toBe('kubecon-cloudnativecon-europe-2027');
  });

  it('leaves an empty slug, a slug that already ends in a year, or an unknown year alone', () => {
    expect(campaignEditionBriefSlug('', 2027)).toBe('');
    expect(campaignEditionBriefSlug('kubecon-europe-2027', 2027)).toBe('kubecon-europe-2027');
    expect(campaignEditionBriefSlug('kubecon-europe', null)).toBe('kubecon-europe');
  });
});

describe('campaignBriefIsEarlierEdition', () => {
  it('is true only for a brief dated in a past year', () => {
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'April 1-4, 2025' }), 2026)).toBe(true);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'March 2026' }), 2026)).toBe(false);
    expect(campaignBriefIsEarlierEdition(facts({ dates: 'TBA', name: 'KubeCon' }), 2026)).toBe(false);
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
