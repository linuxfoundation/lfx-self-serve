// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_MAX_AD_SETS } from '../constants/campaign.constants';
import {
  metaAdSetBudgets,
  metaAdSetsCountries,
  metaAdSetsDraftProblem,
  metaAdSetsRequested,
  metaAdSetsStarted,
  metaAdSetsWithNew,
  metaAdSetsWithout,
  metaTotalBudget,
  metaWithAdSets,
} from './campaign-meta-ad-sets-form.utils';

const US = { name: 'US', budget: '20.10', countries: 'us' };
const EU = { name: ' Europe ', budget: '10.20', countries: 'de, FR;de  es' };

describe('the ad sets on the form', () => {
  it('starts with the campaign as it was and one to fill in, and keeps 2 to 5', () => {
    const started = metaAdSetsStarted(50, ['US', 'CA']);
    expect(started).toEqual([
      { name: 'Ad set 1', budget: '50', countries: 'US, CA' },
      { name: 'Ad set 2', budget: '', countries: '' },
    ]);
    expect(metaAdSetsStarted(0, [])[0].budget).toBe('');
    expect(metaAdSetsWithout(started, 0)).toEqual(started);
    let drafts = started;
    for (let i = 0; i < META_MAX_AD_SETS; i += 1) drafts = metaAdSetsWithNew(drafts);
    expect(drafts.map((draft) => draft.name)).toEqual(['Ad set 1', 'Ad set 2', 'Ad set 3', 'Ad set 4', 'Ad set 5']);
    // A name still in use is never offered again.
    expect(metaAdSetsWithNew(metaAdSetsWithout(drafts, 0)).at(-1)?.name).toBe('Ad set 6');
  });

  it('asks for what was typed, and for no budgets with a campaign budget', () => {
    expect(metaAdSetsRequested([], false)).toBeUndefined();
    expect(metaAdSetsRequested([US, EU], false)).toEqual([
      { name: 'US', budgetUsd: 20.1, geoTargets: ['US'] },
      { name: 'Europe', budgetUsd: 10.2, geoTargets: ['DE', 'FR', 'ES'] },
    ]);
    expect(metaAdSetsRequested([US], true)).toEqual([{ name: 'US', geoTargets: ['US'] }]);
  });

  it.each([
    ['a missing budget', { ...EU, budget: '' }, 'Ad set 2: Set a budget of at least $1'],
    ['a budget under $1, whatever the others add up to', { ...EU, budget: '0.99' }, 'Ad set 2: Set a budget of at least $1'],
    ['a budget in another notation', { ...EU, budget: '1e3' }, 'Ad set 2: Enter the budget as a plain amount'],
    ['a budget with a thousands separator', { ...EU, budget: '1,000' }, 'Ad set 2: Enter the budget as a plain amount'],
    ['a repeated name', { ...EU, name: 'us' }, 'same name'],
    ['no country', { ...EU, countries: ' , ' }, 'Ad set 2: Add a country'],
    ['a country by its name', { ...EU, countries: 'Germany' }, 'two-letter codes'],
    ['a country Meta does not take', { ...EU, countries: 'DE, KP' }, "Ad set 2: Meta can't target KP"],
    ['a code that is no country', { ...EU, countries: 'ZZ' }, "Ad set 2: Meta can't target ZZ"],
  ])('names the ad set with %s', (_case, draft, message) => {
    expect(metaAdSetsDraftProblem([US, draft], false, false)).toContain(message);
  });

  it('takes a good list, asks for no budgets with a campaign budget, and refuses region and city picks', () => {
    expect(metaAdSetsDraftProblem([], false, true)).toBeNull();
    expect(metaAdSetsDraftProblem([US, EU], false, false)).toBeNull();
    expect(metaAdSetsDraftProblem([US, { ...EU, budget: '' }], true, false)).toBeNull();
    expect(metaAdSetsDraftProblem([US, EU], false, true)).toContain('region and city picks');
  });

  it('gives the rest of the tab the budgets and countries in force', () => {
    expect(metaAdSetsCountries([US, { ...EU, countries: 'DE, US, KP' }])).toEqual(['US', 'DE']);
    expect(metaAdSetBudgets([], false, 50)).toEqual([50]);
    expect(metaAdSetBudgets([US, { ...EU, budget: 'x' }], false, 50)).toEqual([20.1, 0]);
    expect(metaTotalBudget([US, EU], false, 50)).toBe(30.3);
    expect(metaTotalBudget([US, EU], true, 50)).toBe(50);
  });
});

describe('metaWithAdSets', () => {
  const single = { objective: 'traffic', budgetUsd: 50, geoTargets: ['US', 'DE'], targeting: { ageMin: 25 } };
  const adSets = [
    { name: 'US', budgetUsd: 20, geoTargets: ['US'] },
    { name: 'DE', budgetUsd: 10, geoTargets: ['DE'] },
  ];

  it('leaves one ad set as it is', () => {
    expect(metaWithAdSets(single)).toBe(single);
    const empty = { ...single, adSets: [] };
    expect(metaWithAdSets(empty)).toBe(empty);
  });

  it("moves the campaign's audience to every ad set, and its budget and countries away", () => {
    expect(metaWithAdSets({ ...single, adSets })).toEqual({
      objective: 'traffic',
      budgetUsd: 0,
      geoTargets: [],
      adSets: adSets.map((adSet) => ({ ...adSet, targeting: { ageMin: 25 } })),
    });
    expect(metaWithAdSets({ budgetUsd: 50, geoTargets: ['US'], adSets })).toEqual({ budgetUsd: 0, geoTargets: [], adSets });
    expect(metaWithAdSets({ ...single, campaignBudget: true, adSets }).budgetUsd).toBe(50);
  });
});
