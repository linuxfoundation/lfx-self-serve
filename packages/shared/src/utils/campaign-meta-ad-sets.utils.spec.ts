// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_AD_SET_NAME_MAX_LENGTH, META_MAX_AD_SETS } from '../constants/campaign.constants';
import { compactMetaAdSets, metaAdSetsRefusal, metaAdSetsToSend } from './campaign-meta-ad-sets.utils';

const US = { name: 'United States', budgetUsd: 20, geoTargets: ['US'] };
const EU = { name: 'Europe', budgetUsd: 10.5, geoTargets: ['DE', 'FR'] };

const refusal = (adSets: unknown, rest: Record<string, unknown> = {}) => metaAdSetsRefusal(adSets, { adSets, ...rest });
const second = (entry: unknown, rest: Record<string, unknown> = {}) => refusal([US, entry], rest);

describe('metaAdSetsRefusal', () => {
  it('takes 2 to 5 ad sets with nothing on the campaign that they replace', () => {
    expect(refusal([US, EU])).toBeNull();
    expect(refusal([US, EU], { budgetUsd: 0, geoTargets: [], format: 'single', dynamicCreative: false, boostPost: ' ' })).toBeNull();
    const six = Array.from({ length: META_MAX_AD_SETS + 1 }, (_, i) => ({ ...US, name: `Set ${i}` }));
    expect(refusal(six.slice(1))).toBeNull();
    for (const list of [six, [US], [], 'two', { 0: US, 1: EU }]) expect(refusal(list)?.message).toContain('Send 2 to 5 ad sets');
  });

  it.each([
    ['budgetUsd', { budgetUsd: 25 }],
    ['budgetUsd', { budgetUsd: '0' }],
    ['geoTargets', { geoTargets: ['US'] }],
    ['geoTargets', { geoTargets: 'US' }],
    ['targeting', { targeting: {} }],
  ])('refuses the campaign-level %s beside them', (key, rest) => {
    expect(refusal([US, EU], rest)?.field).toBe(`metaConfig.${key}`);
  });

  it.each([
    ['dynamic creative', { dynamicCreative: true }],
    ['a promoted post', { boostPost: '123_456' }],
    ['a promoted post', { boostInstagramMedia: '178' }],
    ['a promoted post', { format: 'boost' }],
    ['a carousel', { format: ' Carousel ' }],
    ['ads that call a phone number', { callPhoneNumber: '+14155550100' }],
  ])('refuses them beside %s', (label, rest) => {
    expect(refusal([US, EU], rest)?.message).toContain(label);
  });

  it.each([
    ['a missing name', { ...EU, name: ' ' }, '.name', 'Give it a name'],
    ['a name that is not text', { ...EU, name: 5 }, '.name', 'Give it a name'],
    ['a long name', { ...EU, name: '😀'.repeat(META_AD_SET_NAME_MAX_LENGTH + 1) }, '.name', 'at most 100 characters'],
    ['a line break in the name', { ...EU, name: 'Eu\nrope' }, '.name', "can't be shown"],
    ['a repeated name', { ...EU, name: ' united STATES ' }, '.name', 'same name'],
    ['no budget', { ...EU, budgetUsd: undefined }, '.budgetUsd', 'above 0'],
    ['a budget that is not a number', { ...EU, budgetUsd: Number.NaN }, '.budgetUsd', 'above 0'],
    ['a country that is not a code', { ...EU, geoTargets: ['Germany'] }, '.geoTargets', 'two-letter codes'],
    ['a code that is no country', { ...EU, geoTargets: ['DE', ' zz '] }, '.geoTargets', "Meta can't target ZZ"],
    ['a country Meta does not take', { ...EU, geoTargets: ['KP'] }, '.geoTargets', "Meta can't target KP"],
    ['no location', { ...EU, geoTargets: [] }, '.geoTargets', 'Add a country, region or city'],
    ['no location beside an audience', { ...EU, geoTargets: undefined, targeting: { ageMin: 25 } }, '.geoTargets', 'Add a country, region or city'],
    ['an unknown field', { ...EU, budget: 5 }, '', 'spelled exactly'],
    ['an entry that is not an object', 'Europe', '', 'spelled exactly'],
    ['an impossible age', { ...EU, targeting: { ageMin: 12 } }, '.targeting.ageMin', 'whole ages'],
    ['a targeting field not sent from here', { ...EU, targeting: { excludedCities: ['123'] } }, '.targeting', 'cannot be sent from here'],
    ['a bad interest', { ...EU, targeting: { interests: ['x'] } }, '.targeting.interests', 'Meta ids'],
  ])('refuses %s, naming the ad set', (_case, entry, key, message) => {
    const found = second(entry);
    expect(found?.field).toBe(`metaConfig.adSets[1]${key}`);
    expect(found?.message).toContain('Ad set 2: ');
    expect(found?.message).toContain(message);
  });

  it("holds an ad set's devices to the campaign's own placements", () => {
    const desktop = { ...EU, targeting: { devicePlatforms: ['desktop'] } };
    expect(second(desktop)).toBeNull();
    expect(second(desktop, { placements: { audienceNetwork: true } })?.field).toBe('metaConfig.adSets[1].targeting.devicePlatforms');
  });

  it('takes a region or city as the location, and a name of the full length', () => {
    expect(second({ ...EU, geoTargets: undefined, targeting: { regions: ['3847'] } })).toBeNull();
    expect(second({ ...EU, name: '😀'.repeat(META_AD_SET_NAME_MAX_LENGTH) })).toBeNull();
  });

  it('wants the one budget on the campaign with a campaign budget', () => {
    const bare = [US, EU].map(({ name, geoTargets }) => ({ name, geoTargets }));
    expect(refusal(bare, { campaignBudget: true, budgetUsd: 50 })).toBeNull();
    expect(refusal([US, EU], { campaignBudget: true, budgetUsd: 50 })?.field).toBe('metaConfig.adSets[0].budgetUsd');
  });
});

describe('the ad sets sent', () => {
  it('trims, upper-cases and drops what is empty or a default, and names the budget as campaign-service does', () => {
    const adSets = [
      { name: ' US ', budgetUsd: 20, geoTargets: ['us', 'US '], targeting: { ageMin: 18, genders: [] } },
      { name: 'Bavaria', budgetUsd: 10, geoTargets: [], targeting: { regions: ['3847'], ageMin: 25 } },
    ];
    const compacted = compactMetaAdSets({ adSets });
    expect(compacted).toEqual([
      { name: 'US', budgetUsd: 20, geoTargets: ['US'] },
      { name: 'Bavaria', budgetUsd: 10, targeting: { regions: ['3847'], ageMin: 25 } },
    ]);
    expect(metaAdSetsToSend(compacted)[1]).toEqual({ name: 'Bavaria', budget: 10, targeting: { regions: ['3847'], ageMin: 25 } });
    expect(compactMetaAdSets({ adSets: [{ name: 'US', budgetUsd: 0, geoTargets: ['US'] }] })).toEqual([{ name: 'US', geoTargets: ['US'] }]);
    expect(compactMetaAdSets({})).toEqual([]);
  });
});
