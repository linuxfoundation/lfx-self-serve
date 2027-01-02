// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  META_CALL_TO_ACTIONS,
  META_CREATE_CONTROL_OFF_MESSAGES,
  META_CREATE_CONTROL_FAILED_MESSAGES,
  META_CREATE_CONTROL_PENDING_MESSAGES,
  META_CREATE_CONTROL_UNSAVED_MESSAGES,
  META_LEAD_FORM_CALL_TO_ACTIONS,
  META_PUBLISHER_BLOCK_LISTS_REASONS,
} from '../constants/campaign.constants';
import type {
  MetaConfigRefusal,
  MetaCreateControls,
  MetaCreateControlsCheck,
  MetaCreateControlsContext,
  MetaCreateControlsDraft,
  MetaCreateControlsEnabled,
  MetaPublisherBlockListPickerState,
  MetaPublisherBlockListPickerView,
} from '../interfaces/campaign.interface';
import { metaConfigKeyVariant } from './campaign-meta-ad-options.utils';
import {
  compactMetaCreateControls,
  emptyMetaCreateControlsDraft,
  metaCreateCapabilities,
  metaCreateControlsDraftRefusal,
  metaCreateControlsUnanswered,
  metaCreateControlsForCreate,
  metaCreateControlsNameBlockLists,
  metaCreateControlsRefusal,
  metaCreateControlsShown,
  metaCreateControlsToSend,
  metaPublisherBlockListPickerReason,
  metaPublisherBlockListPickerView,
  metaPublisherBlockListsFromPayload,
} from './campaign-meta-create-controls.utils';

const ON = {
  spendCap: true,
  brandSafety: true,
  advantageCreative: true,
  advantagePlacements: true,
  campaignBudget: true,
  advantagePlus: true,
  specialAdCategories: true,
  valueBidding: true,
  customConversionId: true,
  dynamicCreative: true,
  boostPost: true,
  boostInstagramMedia: true,
  messageApp: true,
  callPhoneNumber: true,
  partnerPageId: true,
  partnerInstagramUserId: true,
  costCap: true,
  morePlacements: true,
  storyImageUrl: true,
  storyImageAssetId: true,
  adSets: true,
};
const OFF = {
  spendCap: false,
  brandSafety: false,
  advantageCreative: false,
  advantagePlacements: false,
  campaignBudget: false,
  advantagePlus: false,
  specialAdCategories: false,
  valueBidding: false,
  customConversionId: false,
  dynamicCreative: false,
  boostPost: false,
  boostInstagramMedia: false,
  messageApp: false,
  callPhoneNumber: false,
  partnerPageId: false,
  partnerInstagramUserId: false,
  costCap: false,
  morePlacements: false,
  storyImageUrl: false,
  storyImageAssetId: false,
  adSets: false,
};
const ALL_YES: MetaCreateControlsEnabled = {
  spendCap: true,
  brandSafety: true,
  advantageCreative: true,
  advantagePlacements: true,
  campaignBudget: true,
  advantagePlus: true,
  specialAdCategories: true,
  valueBidding: true,
  customConversionId: true,
  dynamicCreative: true,
  boostPost: true,
  boostInstagramMedia: true,
  messageApp: true,
  callPhoneNumber: true,
  partnerPageId: true,
  partnerInstagramUserId: true,
  costCap: true,
  morePlacements: true,
  storyImageUrl: true,
  storyImageAssetId: true,
  adSets: true,
};
const ALL_UNANSWERED: MetaCreateControlsEnabled = {
  spendCap: null,
  brandSafety: null,
  advantageCreative: null,
  advantagePlacements: null,
  campaignBudget: null,
  advantagePlus: null,
  specialAdCategories: null,
  valueBidding: null,
  customConversionId: null,
  dynamicCreative: null,
  boostPost: null,
  boostInstagramMedia: null,
  messageApp: null,
  callPhoneNumber: null,
  partnerPageId: null,
  partnerInstagramUserId: null,
  costCap: null,
  morePlacements: null,
  storyImageUrl: null,
  storyImageAssetId: null,
  adSets: null,
};

function draft(patch: Partial<MetaCreateControlsDraft>): MetaCreateControlsDraft {
  return { ...emptyMetaCreateControlsDraft(), ...patch };
}

describe('Meta call to action list (#7418, brief E9)', () => {
  it('offers the three buttons campaign-service v1.0.69 added, and keeps them off the lead form list it refuses them on', () => {
    expect(META_CALL_TO_ACTIONS).toEqual(expect.arrayContaining(['GET_OFFER', 'GET_DETAILS', 'FIND_OUT_MORE']));
    expect(META_CALL_TO_ACTIONS).not.toContain('REGISTER_NOW');
    expect(META_LEAD_FORM_CALL_TO_ACTIONS).toEqual(['LEARN_MORE', 'SIGN_UP', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD']);
  });
});

describe('metaCreateControlsRefusal', () => {
  it.each<[string, unknown, Record<keyof typeof ON, boolean>, MetaConfigRefusal | null]>([
    ['no metaConfig', undefined, OFF, null],
    ['nothing set, every control off', { objective: 'traffic' }, OFF, null],
    ['null controls while off', { spendCap: null, brandSafety: null, advantageCreative: null }, OFF, null],
    ['Advantage+ off while its flag is off (the default)', { advantageCreative: false }, OFF, null],
    ['a spend cap while off', { spendCap: 500 }, OFF, { field: 'metaConfig.spendCap', message: META_CREATE_CONTROL_OFF_MESSAGES.spendCap }],
    ['an empty brand safety while off', { brandSafety: {} }, OFF, { field: 'metaConfig.brandSafety', message: META_CREATE_CONTROL_OFF_MESSAGES.brandSafety }],
    [
      'Advantage+ on while off',
      { advantageCreative: true },
      OFF,
      { field: 'metaConfig.advantageCreative', message: META_CREATE_CONTROL_OFF_MESSAGES.advantageCreative },
    ],
    [
      'Advantage+ placements on while off',
      { advantagePlacements: true },
      OFF,
      { field: 'metaConfig.advantagePlacements', message: META_CREATE_CONTROL_OFF_MESSAGES.advantagePlacements },
    ],
    ['a whole spend cap', { spendCap: 500 }, ON, null],
    ['a spend cap in cents', { spendCap: 100.25 }, ON, null],
    ['a zero spend cap', { spendCap: 0 }, ON, { field: 'metaConfig.spendCap', message: 'The spend cap must be an amount above 0.' }],
    ['a text spend cap', { spendCap: '500' }, ON, { field: 'metaConfig.spendCap', message: 'The spend cap must be an amount above 0.' }],
    ['a NaN spend cap', { spendCap: Number.NaN }, ON, { field: 'metaConfig.spendCap', message: 'The spend cap must be an amount above 0.' }],
    ['a spend cap finer than a cent', { spendCap: 150.555 }, ON, { field: 'metaConfig.spendCap', message: "The spend cap can't be finer than a cent." }],
    ['a spend cap a hair over a cent', { spendCap: 100.000000001 }, ON, { field: 'metaConfig.spendCap', message: "The spend cap can't be finer than a cent." }],
    ['a spend cap of 100.3, whole cents despite float error', { spendCap: 100.3 }, ON, null],
    ['a spend cap under Meta minimum', { spendCap: 99.99 }, ON, { field: 'metaConfig.spendCap', message: "Meta's smallest spend cap is 100 USD." }],
    [
      "a spend cap at Meta's remove-the-cap value",
      { spendCap: 9223372036854.78 },
      ON,
      { field: 'metaConfig.spendCap', message: 'The spend cap is too large.' },
    ],
    ['levels and block lists', { brandSafety: { contentFilterLevels: ['feed_strict', 'AN_RELAXED'], excludedPublisherListIds: [' 123 '] } }, ON, null],
    ['the same level twice', { brandSafety: { contentFilterLevels: ['FEED_STRICT', 'feed_strict'] } }, ON, null],
    ['brand safety as a list', { brandSafety: [] }, ON, { field: 'metaConfig.brandSafety', message: 'Brand safety must be an object.' }],
    [
      'a differently spelled brand-safety key',
      { brandSafety: { ContentFilterLevels: ['FEED_STRICT'] } },
      ON,
      { field: 'metaConfig.brandSafety.ContentFilterLevels', message: 'Send only contentFilterLevels and excludedPublisherListIds, spelled exactly.' },
    ],
    [
      'an unknown level',
      { brandSafety: { contentFilterLevels: ['FEED_LOOSE'] } },
      ON,
      { field: 'metaConfig.brandSafety.contentFilterLevels', message: 'Use FEED_, FACEBOOK_, AN_ with RELAXED, STANDARD, STRICT.' },
    ],
    [
      'two levels on one tier',
      { brandSafety: { contentFilterLevels: ['FEED_STRICT', 'FEED_RELAXED'] } },
      ON,
      { field: 'metaConfig.brandSafety.contentFilterLevels', message: 'Pick one content filter level per placement group.' },
    ],
    [
      'levels that are not a list',
      { brandSafety: { contentFilterLevels: 'FEED_STRICT' } },
      ON,
      { field: 'metaConfig.brandSafety.contentFilterLevels', message: 'Content filter levels must be a list.' },
    ],
    [
      'a non-numeric block list id',
      { brandSafety: { excludedPublisherListIds: ['12a'] } },
      ON,
      { field: 'metaConfig.brandSafety.excludedPublisherListIds', message: 'Each block list id must be a number.' },
    ],
    [
      'more than 200 block lists',
      { brandSafety: { excludedPublisherListIds: Array.from({ length: 201 }, (_, i) => `${i + 1}`) } },
      ON,
      { field: 'metaConfig.brandSafety.excludedPublisherListIds', message: 'Exclude at most 200 block lists.' },
    ],
    ['a campaign budget as text', { campaignBudget: 'yes' }, ON, { field: 'metaConfig.campaignBudget', message: 'The campaign budget must be on or off.' }],
    ['a campaign budget on its own', { campaignBudget: true, adSchedule: null, frequencyCap: null }, ON, null],
    ['no campaign budget beside a schedule', { campaignBudget: false, adSchedule: { days: [1], startMinute: 0, endMinute: 60 } }, OFF, null],
    ...(
      [
        ['a spend cap', { spendCap: 500 }],
        ['an ad schedule', { adSchedule: { days: [1], startMinute: 0, endMinute: 60 } }],
        ['a frequency cap', { frequencyCap: { maxImpressions: 3, intervalDays: 7 } }],
      ] as const
    ).map(([label, extra]): [string, unknown, typeof ON, MetaConfigRefusal] => [
      `a campaign budget beside ${label}`,
      { campaignBudget: true, ...extra },
      ON,
      { field: 'metaConfig.campaignBudget', message: `A Meta campaign budget can't be used with ${label}. Clear it, or turn the campaign budget off.` },
    ]),
    [
      'Advantage+ placements as text',
      { advantagePlacements: 'yes' },
      ON,
      { field: 'metaConfig.advantagePlacements', message: 'Advantage+ placements must be on or off.' },
    ],
    [
      'Advantage+ placements beside a chosen placement, on or off',
      { advantagePlacements: true, placements: { reels: false } },
      ON,
      { field: 'metaConfig.placements', message: 'With Advantage+ placements on, Meta chooses the placements. Leave them out, or turn it off.' },
    ],
    ['Advantage+ placements with none chosen', { advantagePlacements: true, placements: {} }, ON, null],
    ['Advantage+ placements off beside a chosen placement', { advantagePlacements: false, placements: { reels: true } }, OFF, null],
    ['Advantage+ as text', { advantageCreative: 'yes' }, ON, { field: 'metaConfig.advantageCreative', message: 'Advantage+ creative must be on or off.' }],
  ])('%s', (_name, raw, enabled, expected) => {
    expect(metaCreateControlsRefusal(raw, enabled)).toEqual(expected);
  });

  describe('Advantage+ sales or leads (#7974)', () => {
    const counts = { advantagePlus: true, objective: 'conversions', campaignBudget: true, advantagePlacements: true, targeting: { advantageAudience: true } };

    it.each<[string, Record<string, unknown>, string | null]>([
      ['every setting Meta asks for', {}, null],
      ['leads with a lead form', { objective: 'LEADS', leadFormId: '123' }, null],
      ['empty device lists', { targeting: { advantageAudience: true, devicePlatforms: [], userOs: [] } }, null],
      ['off, whatever the rest', { advantagePlus: false, objective: 'traffic' }, null],
      ['another objective', { objective: 'traffic' }, 'the Conversions or Leads objective'],
      ['leads that would run as traffic', { objective: 'leads', leadFormId: ' ' }, 'a lead form, a conversion event or a custom conversion for Leads'],
      ['a special ad category', { specialAdCategories: ['HOUSING'], targeting: undefined }, 'no special ad category'],
      ['the budget on the ad set', { campaignBudget: false }, 'the budget on the campaign'],
      ['chosen placements', { advantagePlacements: undefined }, 'Advantage+ placements'],
      ['a device', { targeting: { advantageAudience: true, devicePlatforms: ['mobile'] } }, 'every device and operating system, so none can be chosen'],
      ['an operating system', { targeting: { advantageAudience: true, userOs: ['iOS'] } }, 'every device and operating system, so none can be chosen'],
      ['no Advantage+ audience', { targeting: undefined }, 'Advantage+ audience'],
    ])('%s', (_name, changes, need) => {
      const message =
        need === null ? null : `An Advantage+ sales or leads campaign needs ${need}. Change that, or turn off the Advantage+ sales or leads switch.`;
      expect(metaCreateControlsRefusal({ ...counts, ...changes }, ON)?.message ?? null).toBe(message);
    });

    it('is refused as text and while its flag is off', () => {
      expect(metaCreateControlsRefusal({ ...counts, advantagePlus: 'yes' }, ON)?.field).toBe('metaConfig.advantagePlus');
      expect(metaCreateControlsRefusal({ ...counts }, { ...ON, advantagePlus: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.advantagePlus);
    });
  });

  describe('special ad categories (#7975)', () => {
    const message = (targeting: unknown, categories: unknown = ['HOUSING']): string | null =>
      metaCreateControlsRefusal({ specialAdCategories: categories, targeting }, ON)?.message ?? null;

    it.each<[string, Record<string, unknown>, string]>([
      ['a higher minimum age', { ageMin: 25 }, 'leave the minimum age at 18'],
      ['a lower maximum age', { ageMax: 54 }, 'leave the maximum age at 65'],
      ['one gender', { genders: ['women'] }, 'reach every gender'],
      ['genders that are not text', { genders: [{ toString: null }] }, 'reach every gender'],
      ['interests', { interests: ['6003'] }, 'leave out interests'],
      ['behaviors', { behaviors: ['6002'] }, 'leave out behaviors'],
      ['job titles', { workPositions: ['10'] }, 'leave out job titles'],
      ['cities', { cities: ['777'] }, 'leave out cities'],
      ['Advantage+ audience', { advantageAudience: true }, 'turn off Advantage+ audience'],
    ])('refuses %s', (_name, targeting, fix) => {
      expect(message(targeting)).toBe(`Meta limits who a special ad category campaign can target: ${fix}.`);
      expect(message(targeting, [])).toBeNull();
    });

    it('takes the targeting Meta allows, and sends each known category once', () => {
      const allowed = { ageMin: 18, ageMax: 65, genders: ['men', 'women'], interests: [], regions: ['3847'], locales: [6], advantageAudience: false };
      expect(message(allowed, [' housing ', 'EMPLOYMENT'])).toBeNull();
      expect(message(undefined)).toBeNull();
      expect(compactMetaCreateControls({ specialAdCategories: [' housing ', 'HOUSING'] })).toEqual({ specialAdCategories: ['HOUSING'] });
      expect(compactMetaCreateControls({ specialAdCategories: [] })).toEqual({});
    });

    it('refuses an unknown category, a value that is not a list, and any while its flag is off', () => {
      expect(message(undefined, ['CREDIT'])).toBe('Special ad categories must be HOUSING, EMPLOYMENT, FINANCIAL_PRODUCTS_SERVICES.');
      expect(message(undefined, 'HOUSING')).toBe('Special ad categories must be a list.');
      expect(metaCreateControlsRefusal({ specialAdCategories: ['HOUSING'] }, { ...ON, specialAdCategories: false })?.message).toBe(
        META_CREATE_CONTROL_OFF_MESSAGES.specialAdCategories
      );
    });

    it("sends the draft's categories only on an explicit yes", () => {
      const draft = { ...emptyMetaCreateControlsDraft(), specialAdCategories: ['EMPLOYMENT'] };
      expect(metaCreateControlsForCreate(draft, ALL_YES)).toEqual({ specialAdCategories: ['EMPLOYMENT'] });
      expect(metaCreateControlsForCreate(draft, { ...ALL_YES, specialAdCategories: null })).toEqual({});
      expect(metaCreateControlsShown(draft, { ...ALL_YES, specialAdCategories: false }).specialAdCategories).toBe(true);
    });
  });

  describe('value bidding (#7976)', () => {
    const NEEDS = (need: string): string => `Aiming for purchase value needs ${need}. Change that, or turn off the purchase value switch.`;

    it.each<[string, Record<string, unknown>, string | null]>([
      ['no minimum', { valueBidding: {} }, null],
      ['a minimum with four decimals', { valueBidding: { minRoas: 1.2345 }, conversionEvent: ' purchase ', bidding: { strategy: 'automatic' } }, null],
      ['the lowest and no event', { valueBidding: { minRoas: 0.01 }, conversionEvent: '' }, null],
      ['the highest', { valueBidding: { minRoas: 1000 } }, null],
      ['another objective', { objective: 'traffic' }, NEEDS('the Conversions objective')],
      ['another event', { conversionEvent: 'COMPLETE_REGISTRATION' }, NEEDS('the Purchase conversion event')],
      ['manual bidding', { bidding: { strategy: 'manual', bidAmount: 2 } }, NEEDS('automatic bidding')],
      ['a minimum of 0', { valueBidding: { minRoas: 0 } }, 'The minimum ROAS must be a number from 0.01 to 1000.'],
      ['a minimum above 1000', { valueBidding: { minRoas: 1000.5 } }, 'The minimum ROAS must be a number from 0.01 to 1000.'],
      ['a minimum as text', { valueBidding: { minRoas: '2' } }, 'The minimum ROAS must be a number from 0.01 to 1000.'],
      ['a fifth decimal', { valueBidding: { minRoas: 1.23456 } }, 'The minimum ROAS takes at most four decimals.'],
      ['another key', { valueBidding: { MinRoas: 2 } }, 'Send only minRoas, spelled exactly.'],
      ['a value that is not an object', { valueBidding: true }, 'Purchase value bidding must be an object.'],
    ])('%s', (_name, changes, message) => {
      expect(metaCreateControlsRefusal({ objective: 'conversions', valueBidding: { minRoas: 2 }, ...changes }, ON)?.message ?? null).toBe(message);
    });

    it('refuses a minimum sent under its campaign-service name, in any spelling', () => {
      expect(metaCreateControlsRefusal({ minRoas: 2 }, ON)?.field).toBe('metaConfig.minRoas');
      expect(metaConfigKeyVariant({ MinRoas: 2 })).toBe('metaConfig.minRoas');
    });

    it('is refused while its flag is off', () => {
      const refusal = metaCreateControlsRefusal({ objective: 'conversions', valueBidding: {} }, { ...ON, valueBidding: false });
      expect(refusal?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.valueBidding);
    });

    it('goes from the draft to what campaign-service takes', () => {
      const draft = { ...emptyMetaCreateControlsDraft(), valueBidding: true, minRoas: ' 2.5 ' };
      const sent = metaCreateControlsForCreate(draft, ALL_YES);
      expect(sent).toEqual({ valueBidding: { minRoas: 2.5 } });
      expect(metaCreateControlsToSend(compactMetaCreateControls({ ...sent, spendCap: 500 }))).toEqual({
        spendCap: 500,
        optimizationGoal: 'VALUE',
        minRoas: 2.5,
      });
      expect(metaCreateControlsToSend(compactMetaCreateControls({ valueBidding: { minRoas: null } }))).toEqual({ optimizationGoal: 'VALUE' });
      expect(metaCreateControlsForCreate({ ...draft, valueBidding: false }, ALL_YES)).toEqual({});
      expect(metaCreateControlsForCreate(draft, { ...ALL_YES, valueBidding: null })).toEqual({});
    });

    it('holds Create for a minimum that is not plain decimal text', () => {
      const draft = { ...emptyMetaCreateControlsDraft(), valueBidding: true, minRoas: '1e2' };
      expect(metaCreateControlsDraftRefusal(draft, ALL_YES, 'pending', { objective: 'conversions' })).toContain('must be a number');
    });
  });

  describe('a custom conversion (#7979)', () => {
    it('is refused while its flag is off, and beside what the ad set cannot count with it', () => {
      const meta = { objective: 'conversions', customConversionId: '11' };
      expect(metaCreateControlsRefusal(meta, { ...ON, customConversionId: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.customConversionId);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, pixelId: '111' }, ON)?.field).toBe('metaConfig.customConversionId');
      expect(metaCreateControlsRefusal({ ...meta, valueBidding: {} }, ON)?.message).toContain('needs no custom conversion');
      expect(metaConfigKeyVariant({ CustomConversionId: '11' })).toBe('metaConfig.customConversionId');
      expect(metaConfigKeyVariant({ PixelId: '111' })).toBe('metaConfig.pixelId');
    });

    it('stands in for the lead form of an Advantage+ leads campaign', () => {
      const leads = { objective: 'leads', advantagePlus: true, campaignBudget: true, advantagePlacements: true, targeting: { advantageAudience: true } };
      expect(metaCreateControlsRefusal(leads, ON)?.message).toContain('a lead form, a conversion event or a custom conversion for Leads');
      expect(metaCreateControlsRefusal({ ...leads, customConversionId: '11' }, ON)).toBeNull();
    });

    it('goes from the draft to the create trimmed, only on its explicit yes, and a blank one is not sent', () => {
      const held = draft({ customConversionId: ' 11 ' });
      expect(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES))).toEqual({ customConversionId: '11' });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, customConversionId: null })).toEqual({});
      expect(metaCreateControlsDraftRefusal(held, { ...ALL_YES, customConversionId: false })).toBe(META_CREATE_CONTROL_OFF_MESSAGES.customConversionId);
      expect(metaCreateControlsShown(held, ALL_UNANSWERED).customConversionId).toBe(true);
      expect(compactMetaCreateControls({ customConversionId: '  ' })).toEqual({});
    });
  });

  describe('dynamic creative (#7980)', () => {
    const meta = { objective: 'conversions', dynamicCreative: true, variants: [{ primaryText: 'P', headline: 'H', imageUrl: 'https://cdn.example/a.png' }] };

    it('is refused while its flag is off, when not a boolean, and by its own rules', () => {
      expect(metaCreateControlsRefusal(meta, { ...ON, dynamicCreative: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.dynamicCreative);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, dynamicCreative: { images: [] } }, ON)?.message).toBe('Dynamic creative must be on or off.');
      expect(metaCreateControlsRefusal({ ...meta, variants: [] }, ON)?.field).toBe('metaConfig.dynamicCreative');
      expect(metaConfigKeyVariant({ DynamicCreative: true })).toBe('metaConfig.dynamicCreative');
    });

    it('holds Create by what the rest of the create carries, and is never itself a campaign-service field', () => {
      const held = draft({ dynamicCreative: true });
      const { dynamicCreative: _on, ...rest } = meta;
      expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', rest as MetaCreateControlsContext)).toBeNull();
      expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', { objective: 'traffic' })).toContain('Dynamic creative needs the Conversions objective');
      expect(metaCreateControlsForCreate(held, ALL_YES)).toEqual({ dynamicCreative: true });
      expect(metaCreateControlsToSend({ dynamicCreative: true, spendCap: 500 })).toEqual({ spendCap: 500 });
    });
  });

  describe('a promoted Page post (#7981)', () => {
    const meta = { objective: 'traffic', boostPost: ' 11_22 ' };

    it('is refused while its flag is off and by its own rules, before what another control asks of the objective', () => {
      expect(metaCreateControlsRefusal(meta, { ...ON, boostPost: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.boostPost);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, dynamicCreative: true }, ON)?.field).toBe('metaConfig.boostPost');
      expect(metaCreateControlsRefusal({ ...meta, customConversionId: '11' }, ON)?.field).toBe('metaConfig.boostPost');
      expect(metaConfigKeyVariant({ BoostPost: '11_22' })).toBe('metaConfig.boostPost');
    });

    it('goes from the draft to campaign-service trimmed with the boost format, only on its explicit yes', () => {
      const held = draft({ boostPost: ' 11_22 ' });
      expect(metaCreateControlsToSend(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES)))).toEqual({ boostPost: '11_22', format: 'boost' });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, boostPost: null })).toEqual({});
      expect(metaCreateControlsShown(held, ALL_UNANSWERED).boostPost).toBe(true);
      expect(compactMetaCreateControls({ boostPost: ' ' })).toEqual({});
    });
  });

  describe('a promoted Instagram post (#7988)', () => {
    const meta = { objective: 'traffic', boostInstagramMedia: ' 33 ', instagramUserId: '444' };

    it('is refused while its flag is off and by its own rules', () => {
      expect(metaCreateControlsRefusal(meta, { ...ON, boostInstagramMedia: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.boostInstagramMedia);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, instagramUserId: '' }, ON)?.field).toBe('metaConfig.boostInstagramMedia');
      expect(metaConfigKeyVariant({ BoostInstagramMedia: '33' })).toBe('metaConfig.boostInstagramMedia');
    });

    it('goes from the draft to campaign-service trimmed with the boost format, only on its explicit yes', () => {
      const held = draft({ boostInstagramMedia: ' 33 ' });
      expect(metaCreateControlsToSend(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES)))).toEqual({
        boostInstagramMedia: '33',
        format: 'boost',
      });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, boostInstagramMedia: null })).toEqual({});
      expect(metaCreateControlsShown(held, ALL_UNANSWERED).boostInstagramMedia).toBe(true);
      // A held post stays, so it can be cleared; otherwise the field waits for the Instagram account ID's.
      expect([held, draft({})].map((d) => metaCreateControlsShown(d, ALL_YES, false).boostInstagramMedia)).toEqual([true, false]);
      expect(compactMetaCreateControls({ boostInstagramMedia: ' ' })).toEqual({});
      expect(metaCreateCapabilities({ metaBoostInstagramEnabled: true }).boostInstagramMedia).toBe(true);
    });
  });

  describe('ads that open a chat (#7982)', () => {
    const meta = { objective: 'engagement', messageApp: 'Messenger' };

    it('are refused while the flag is off and by their own rules, before what another control asks of the objective', () => {
      expect(metaCreateControlsRefusal(meta, { ...ON, messageApp: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.messageApp);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, customConversionId: '11' }, ON)?.field).toBe('metaConfig.messageApp');
      expect(metaCreateControlsRefusal({ ...meta, boostPost: '11_22' }, ON)?.field).toBe('metaConfig.messageApp');
      expect(metaConfigKeyVariant({ MessageApp: 'messenger' })).toBe('metaConfig.messageApp');
      expect(metaConfigKeyVariant({ InstagramUserId: '1' })).toBe('metaConfig.instagramUserId');
    });

    it('go from the draft to campaign-service only on their explicit yes', () => {
      const held = draft({ messageApp: 'instagram' });
      expect(metaCreateControlsForCreate(held, ALL_YES)).toEqual({ messageApp: 'instagram' });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, messageApp: null })).toEqual({});
      expect(metaCreateControlsShown(held, ALL_UNANSWERED).messageApp).toBe(true);
      expect(metaCreateControlsToSend(compactMetaCreateControls(meta))).toEqual({ messageApp: 'messenger' });
      expect(compactMetaCreateControls({ messageApp: ' ' })).toEqual({});
    });
  });

  describe('ads that call a phone number (#7984)', () => {
    const meta = { objective: 'leads', callPhoneNumber: ' +14155550100 ' };

    it('are refused while the flag is off and by their own rules, after a post or a chat that needs another objective', () => {
      expect(metaCreateControlsRefusal(meta, { ...ON, callPhoneNumber: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.callPhoneNumber);
      expect(metaCreateControlsRefusal(meta, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ ...meta, customConversionId: '11' }, ON)?.field).toBe('metaConfig.callPhoneNumber');
      expect(metaCreateControlsRefusal({ ...meta, boostPost: '11_22' }, ON)?.message).toContain("can't use a phone number");
      expect(metaCreateControlsRefusal({ ...meta, messageApp: 'messenger' }, ON)?.message).toContain("can't use a phone number");
      expect(metaConfigKeyVariant({ CallPhoneNumber: '+14155550100' })).toBe('metaConfig.callPhoneNumber');
      expect(metaConfigKeyVariant({ GeoTargets: ['US'] })).toBe('metaConfig.geoTargets');
    });

    it.each([
      [true, true, true],
      [true, false, false],
      [true, null, null],
      [false, true, false],
      [undefined, true, null],
    ])('with the flag at %s, are offered to a caller whose lead forms are %s: %s', (metaCallAdsEnabled, metaLeadFormsEnabled, expected) => {
      expect(metaCreateCapabilities({ metaCallAdsEnabled, metaLeadFormsEnabled }).callPhoneNumber).toBe(expected);
    });

    it('go from the draft to campaign-service only on their explicit yes', () => {
      const held = draft({ callPhoneNumber: ' +14155550100 ' });
      expect(metaCreateControlsForCreate(held, ALL_YES)).toEqual({ callPhoneNumber: '+14155550100' });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, callPhoneNumber: null })).toEqual({});
      expect(metaCreateControlsShown(held, ALL_UNANSWERED).callPhoneNumber).toBe(true);
      expect(metaCreateControlsToSend(compactMetaCreateControls(meta))).toEqual({ callPhoneNumber: '+14155550100' });
      expect(compactMetaCreateControls({ callPhoneNumber: ' ' })).toEqual({});
    });
  });

  describe('a partner named on the ads (#7985)', () => {
    it('is refused while the flag is off and by its own rules', () => {
      expect(metaCreateControlsRefusal({ partnerPageId: '111' }, { ...ON, partnerPageId: false })?.message).toBe(
        META_CREATE_CONTROL_OFF_MESSAGES.partnerPageId
      );
      expect(metaCreateControlsRefusal({ partnerPageId: '111', partnerInstagramUserId: '222' }, ON)).toBeNull();
      expect(metaCreateControlsRefusal({ partnerInstagramUserId: '@acme' }, ON)?.field).toBe('metaConfig.partnerInstagramUserId');
      expect(metaConfigKeyVariant({ PartnerPageId: '111' })).toBe('metaConfig.partnerPageId');
      expect(metaConfigKeyVariant({ partnerinstagramuserid: '222' })).toBe('metaConfig.partnerInstagramUserId');
    });

    it('goes from the draft to campaign-service only on its explicit yes', () => {
      const held = draft({ partnerPageId: ' 111 ', partnerInstagramUserId: '222' });
      expect(metaCreateControlsForCreate(held, ALL_YES)).toEqual({ partnerPageId: '111', partnerInstagramUserId: '222' });
      expect(metaCreateControlsForCreate(held, { ...ALL_YES, partnerPageId: null, partnerInstagramUserId: null })).toEqual({});
      expect(metaCreateControlsShown(held, ALL_UNANSWERED)).toMatchObject({ partnerPageId: true, partnerInstagramUserId: true });
      expect(metaCreateControlsToSend(compactMetaCreateControls({ partnerPageId: ' 111 ', partnerInstagramUserId: ' ' }))).toEqual({ partnerPageId: '111' });
      expect(metaCreateCapabilities({ metaPartnerAdsEnabled: true })).toMatchObject({ partnerPageId: true, partnerInstagramUserId: true });
    });
  });

  it('sends a cost per result goal on its explicit yes, and holds it to the budget (#7989)', () => {
    const held = draft({ costCap: ' 25.5 ' });
    expect(metaCreateControlsRefusal({ costCap: 25.5 }, { ...ON, costCap: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.costCap);
    expect(metaConfigKeyVariant({ costcap: 25.5 })).toBe('metaConfig.costCap');
    expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', { budgetUsd: 25 })).toContain('must be below the budget');
    expect(metaCreateControlsDraftRefusal(draft({ costCap: '5k' }), ALL_YES)).toContain('above 0');
    expect(metaCreateControlsToSend(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES)))).toEqual({ costCap: 25.5 });
    expect(metaCreateControlsForCreate(held, { ...ALL_YES, costCap: null })).toEqual({});
    expect(metaCreateControlsShown(held, ALL_UNANSWERED).costCap).toBe(true);
    expect(metaCreateCapabilities({ metaCostCapEnabled: true }).costCap).toBe(true);
  });

  it('sends more placements on its explicit yes, and only as its own field (#7990)', () => {
    const held = draft({ morePlacements: ['threadsFeed'] });
    expect(metaCreateControlsRefusal({ morePlacements: ['threadsFeed'] }, { ...ON, morePlacements: false })?.message).toBe(
      META_CREATE_CONTROL_OFF_MESSAGES.morePlacements
    );
    expect(metaCreateControlsRefusal({ placements: { threadsFeed: true } }, ON)?.field).toBe('metaConfig.placements.threadsFeed');
    expect(metaConfigKeyVariant({ placements: { ThreadsFeed: true } })).toBe('metaConfig.placements.threadsFeed');
    expect(metaConfigKeyVariant({ moreplacements: [] })).toBe('metaConfig.morePlacements');
    expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', { placements: { instagramFeed: false } })).toContain('only together with Instagram Feed');
    expect(metaCreateControlsDraftRefusal(draft({ morePlacements: ['gone'] }), ALL_YES)).toContain('must be from this list');
    expect(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES))).toEqual({ morePlacements: ['threadsFeed'] });
    expect(metaCreateControlsToSend({ morePlacements: ['threadsFeed'] })).toEqual({});
    expect(metaCreateControlsForCreate(held, { ...ALL_YES, morePlacements: null })).toEqual({});
    expect(metaCreateControlsShown(held, ALL_UNANSWERED).morePlacements).toBe(true);
    expect(metaCreateCapabilities({ metaMorePlacementsEnabled: true }).morePlacements).toBe(true);
  });

  it('sends a Stories image on its explicit yes, checked against the rest of the create (#7991)', () => {
    const storyImageUrl = 'https://example.com/story.png';
    const rest = { placements: { stories: true }, variants: [{ primaryText: 'Join', headline: 'Go', imageUrl: 'https://example.com/own.png' }] };
    const held = draft({ storyImageUrl: ` ${storyImageUrl} ` });
    expect(metaCreateControlsRefusal({ ...rest, storyImageUrl }, { ...ON, storyImageUrl: false })?.message).toBe(
      META_CREATE_CONTROL_OFF_MESSAGES.storyImageUrl
    );
    expect(metaCreateControlsRefusal({ variants: [{ storyImageAssetId: 'x' }] }, ON)?.field).toBe('metaConfig.variants[0]');
    expect(metaConfigKeyVariant({ StoryImageURL: storyImageUrl })).toBe('metaConfig.storyImageUrl');
    expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', rest)).toBeNull();
    expect(metaCreateControlsDraftRefusal(held, ALL_YES)).toContain('needs the Stories placement');
    expect(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES))).toEqual({ storyImageUrl });
    expect(metaCreateControlsToSend({ storyImageUrl })).toEqual({});
    expect(metaCreateControlsForCreate(held, { ...ALL_YES, storyImageUrl: null })).toEqual({});
    expect(metaCreateControlsShown(held, ALL_UNANSWERED).storyImageUrl).toBe(true);
    expect(metaCreateCapabilities({ metaStoryImageEnabled: true }).storyImageUrl).toBe(true);
  });

  it('sends a stored Stories image on the same yes, and never beside an address (#7992)', () => {
    const storyImageAssetId = '33333333-3333-4333-8333-333333333333';
    const held = draft({ storyImageAssetId });
    expect(metaCreateControlsRefusal({ storyImageAssetId }, { ...ON, storyImageAssetId: false })?.field).toBe('metaConfig.storyImageAssetId');
    expect(metaConfigKeyVariant({ StoryImageAssetID: storyImageAssetId })).toBe('metaConfig.storyImageAssetId');
    expect(metaCreateControlsDraftRefusal(draft({ storyImageAssetId, storyImageUrl: 'https://example.com/story.png' }), ALL_YES)).toContain('not both');
    expect(compactMetaCreateControls(metaCreateControlsForCreate(held, ALL_YES))).toEqual({ storyImageAssetId });
    expect(metaCreateControlsToSend({ storyImageAssetId })).toEqual({});
    expect(metaCreateControlsForCreate(held, { ...ALL_YES, storyImageAssetId: null })).toEqual({});
    expect(metaCreateControlsShown(held, ALL_UNANSWERED).storyImageAssetId).toBe(true);
    expect(metaCreateCapabilities({ metaStoryImageEnabled: true, metaAssetUploadEnabled: true }).storyImageAssetId).toBe(true);
    expect(metaCreateCapabilities({ metaStoryImageEnabled: true, metaAssetUploadEnabled: false }).storyImageAssetId).toBe(false);
    expect(metaCreateCapabilities({ metaStoryImageEnabled: true }).storyImageAssetId).toBeNull();
  });

  it('takes several ad sets on their own yes, and holds each to the rules a single one follows (#7996)', () => {
    const [us, eu] = [
      { name: 'US', budgetUsd: 20, geoTargets: ['US'] },
      { name: 'EU', budgetUsd: 10, geoTargets: ['DE'] },
    ];
    const adSets = [us, eu];
    expect(metaCreateControlsRefusal({ adSets }, { ...ON, adSets: false })?.message).toBe(META_CREATE_CONTROL_OFF_MESSAGES.adSets);
    expect(metaCreateControlsRefusal({ adSets, costCap: 10 }, ON)?.message).toContain('Ad set 2: The cost per result goal must be below the budget');
    const narrow = [us, { ...eu, targeting: { interests: ['6003'] } }];
    expect(metaCreateControlsRefusal({ adSets: narrow, specialAdCategories: ['HOUSING'] }, ON)?.message).toContain('Ad set 2: Meta limits who');
    expect(metaCreateControlsRefusal({ adSets, specialAdCategories: ['HOUSING'] }, ON)).toBeNull();
    expect(metaConfigKeyVariant({ AdSets: adSets })).toBe('metaConfig.adSets');
    expect(metaConfigKeyVariant({ adSets: [us, { ...eu, targeting: { Regions: ['1'] } }] })).toBe('metaConfig.adSets[1].targeting.regions');
    expect(compactMetaCreateControls({ adSets })).toEqual({ adSets });
    expect(metaCreateControlsToSend({ adSets: [us] })).toEqual({ adSets: [{ name: 'US', budget: 20, geoTargets: ['US'] }] });
    expect(metaCreateCapabilities({ metaAdSetsEnabled: true }).adSets).toBe(true);
  });

  it("holds and sends the form's ad sets, each with the form's audience (#7998)", () => {
    const held = draft({
      adSets: [
        { key: 1, name: 'US', budget: '20', countries: 'US' },
        { key: 2, name: 'DE', budget: '10', countries: 'DE' },
      ],
    });
    const rest: MetaCreateControlsContext = { objective: 'traffic', budgetUsd: 50, geoTargets: ['US', 'DE'] };
    expect(metaCreateControlsDraftRefusal(held, ALL_YES, 'pending', rest)).toBeNull();
    expect(metaCreateControlsDraftRefusal({ ...held, costCap: '10' }, ALL_YES, 'pending', rest)).toContain('Ad set 2: The cost per result goal');
    const narrow = { ...rest, targeting: { interests: ['6003'] } };
    expect(metaCreateControlsDraftRefusal({ ...held, specialAdCategories: ['HOUSING'] }, ALL_YES, 'pending', narrow)).toContain('Ad set 1: Meta limits who');
    expect(metaCreateControlsForCreate(held, ALL_YES).adSets).toHaveLength(2);
    expect(metaCreateControlsForCreate(held, { ...ALL_YES, adSets: null })).toEqual({});
    expect(metaCreateControlsShown(held, ALL_UNANSWERED).adSets).toBe(true);
  });

  it('asks one of several ad sets for Advantage+ audience, and none for a device (#7996)', () => {
    const place = (name: string, targeting: Record<string, unknown>) => ({ name, geoTargets: ['US'], targeting });
    const refusal = (...adSets: unknown[]) =>
      metaCreateControlsRefusal({ objective: 'conversions', campaignBudget: true, budgetUsd: 50, advantagePlacements: true, advantagePlus: true, adSets }, ON)
        ?.message ?? null;
    const open = place('Open', { advantageAudience: true });
    expect(refusal(open, place('Young', { ageMax: 30 }))).toBeNull();
    expect(refusal(place('Older', { ageMin: 40 }), place('Young', { ageMax: 30 }))).toContain('needs Advantage+ audience');
    expect(refusal(open, place('Phones', { devicePlatforms: ['mobile'] }))).toContain('needs every device');
  });

  it('refuses a differently cased top-level key before any of these rules', () => {
    expect(metaConfigKeyVariant({ SpendCap: 500 })).toBe('metaConfig.spendCap');
    expect(metaConfigKeyVariant({ brandsafety: {} })).toBe('metaConfig.brandSafety');
    expect(metaConfigKeyVariant({ AdvantageCreative: true })).toBe('metaConfig.advantageCreative');
    expect(metaConfigKeyVariant({ AdvantagePlacements: true })).toBe('metaConfig.advantagePlacements');
  });
});

describe('compactMetaCreateControls', () => {
  it.each<[string, unknown, MetaCreateControls]>([
    ['nothing', {}, {}],
    ['Advantage+ off, the default', { advantageCreative: false }, {}],
    ['an empty brand safety', { brandSafety: { contentFilterLevels: [], excludedPublisherListIds: [] } }, {}],
    [
      'every control, levels upper-cased, ids trimmed, repeats dropped',
      {
        spendCap: 500,
        advantageCreative: true,
        brandSafety: { contentFilterLevels: ['feed_strict', 'FEED_STRICT'], excludedPublisherListIds: [' 1 ', '1', '2'] },
      },
      { spendCap: 500, advantageCreative: true, brandSafety: { contentFilterLevels: ['FEED_STRICT'], excludedPublisherListIds: ['1', '2'] } },
    ],
  ])('%s', (_name, raw, expected) => {
    expect(compactMetaCreateControls(raw)).toEqual(expected);
  });

  it.each<[unknown, boolean]>([
    [{}, false],
    [{ brandSafety: { excludedPublisherListIds: [] } }, false],
    [{ brandSafety: { contentFilterLevels: ['FEED_STRICT'] } }, false],
    [{ brandSafety: { excludedPublisherListIds: ['1'] } }, true],
  ])('names block lists in %j: %s', (raw, expected) => {
    expect(metaCreateControlsNameBlockLists(raw)).toBe(expected);
  });
});

describe('the Implement tab draft', () => {
  const full = draft({ spendCap: ' 500 ', contentFilterLevels: { AN: 'RELAXED', FEED: 'STRICT' }, excludedPublisherListIds: ['7'], advantageCreative: true });

  it.each<[string, MetaCreateControlsDraft, MetaCreateControlsEnabled, MetaCreateControls]>([
    ['an empty draft sends nothing', emptyMetaCreateControlsDraft(), ALL_YES, {}],
    [
      'a full draft, every control on, levels in tier order',
      full,
      ALL_YES,
      { spendCap: 500, brandSafety: { contentFilterLevels: ['FEED_STRICT', 'AN_RELAXED'], excludedPublisherListIds: ['7'] }, advantageCreative: true },
    ],
    ['a full draft, nothing answered yet', full, ALL_UNANSWERED, {}],
    [
      'only the control answered yes',
      full,
      {
        spendCap: true,
        brandSafety: false,
        advantageCreative: null,
        advantagePlacements: null,
        campaignBudget: null,
        advantagePlus: null,
        specialAdCategories: null,
        valueBidding: null,
        customConversionId: null,
        dynamicCreative: null,
        boostPost: null,
        boostInstagramMedia: null,
        messageApp: null,
        callPhoneNumber: null,
        partnerPageId: null,
        partnerInstagramUserId: null,
        costCap: null,
        morePlacements: null,
        storyImageUrl: null,
        storyImageAssetId: null,
        adSets: null,
      },
      { spendCap: 500 },
    ],
  ])('%s', (_name, d, enabled, expected) => {
    expect(metaCreateControlsForCreate(d, enabled)).toEqual(expected);
  });

  it.each<[string, MetaCreateControlsDraft, MetaCreateControlsEnabled, string | null, MetaCreateControlsCheck?]>([
    ['an empty draft, nothing answered', emptyMetaCreateControlsDraft(), ALL_UNANSWERED, null],
    ['a full draft, every control on', full, ALL_YES, null],
    ['a held spend cap while the page is still checking', draft({ spendCap: '500' }), ALL_UNANSWERED, META_CREATE_CONTROL_PENDING_MESSAGES.spendCap],
    [
      'a held spend cap the deployment refuses, so never dropped',
      draft({ spendCap: '500' }),
      { ...ALL_YES, spendCap: false },
      META_CREATE_CONTROL_OFF_MESSAGES.spendCap,
    ],
    [
      'a held level no longer sent',
      draft({ contentFilterLevels: { FEED: 'STRICT' } }),
      { ...ALL_YES, brandSafety: false },
      META_CREATE_CONTROL_OFF_MESSAGES.brandSafety,
    ],
    [
      'Advantage+ on while the page is still checking',
      draft({ advantageCreative: true }),
      { ...ALL_YES, advantageCreative: null },
      META_CREATE_CONTROL_PENDING_MESSAGES.advantageCreative,
    ],
    [
      'Advantage+ on, refused',
      draft({ advantageCreative: true }),
      { ...ALL_YES, advantageCreative: false },
      META_CREATE_CONTROL_OFF_MESSAGES.advantageCreative,
    ],
    ['a typed cap that is not a number', draft({ spendCap: '5k' }), ALL_YES, 'The spend cap must be an amount above 0.'],
    ['a typed cap under the minimum', draft({ spendCap: '50' }), ALL_YES, "Meta's smallest spend cap is 100 USD."],
    ['a hex cap, never read as 256', draft({ spendCap: '0x100' }), ALL_YES, 'The spend cap must be an amount above 0.'],
    ['an exponent cap, never read as 1000', draft({ spendCap: '1e3' }), ALL_YES, 'The spend cap must be an amount above 0.'],
    ['a cap with three decimals', draft({ spendCap: '100.001' }), ALL_YES, 'The spend cap must be an amount above 0.'],
    ['a plain cap with cents', draft({ spendCap: ' 150.25 ' }), ALL_YES, null],
    ['a held spend cap whose check failed', draft({ spendCap: '500' }), ALL_UNANSWERED, META_CREATE_CONTROL_FAILED_MESSAGES.spendCap, 'failed'],
    ['a held spend cap on a brief not saved yet', draft({ spendCap: '500' }), ALL_UNANSWERED, META_CREATE_CONTROL_UNSAVED_MESSAGES.spendCap, 'unsaved'],
  ])('%s', (_name, d, enabled, expected, read) => {
    expect(metaCreateControlsDraftRefusal(d, enabled, read)).toBe(expected);
  });

  it.each<[string, MetaCreateControlsDraft, MetaCreateControlsEnabled, boolean]>([
    ['nothing held', emptyMetaCreateControlsDraft(), ALL_UNANSWERED, false],
    ['a held cap with no answer', draft({ spendCap: '500' }), ALL_UNANSWERED, true],
    ['a held cap answered yes, even if its value is refused', draft({ spendCap: '50' }), ALL_YES, false],
    ['a held cap answered no', draft({ spendCap: '500' }), { ...ALL_YES, spendCap: false }, false],
    ['Advantage+ off is never held', draft({ advantageCreative: false }), ALL_UNANSWERED, false],
  ])('unanswered: %s', (_name, d, enabled, expected) => {
    expect(metaCreateControlsUnanswered(d, enabled)).toBe(expected);
  });

  it.each<[string, MetaCreateControlsDraft, MetaCreateControlsEnabled, Record<string, boolean>]>([
    [
      'nothing answered, nothing held',
      emptyMetaCreateControlsDraft(),
      ALL_UNANSWERED,
      {
        spendCap: false,
        brandSafety: false,
        advantageCreative: false,
        advantagePlacements: false,
        campaignBudget: false,
        advantagePlus: false,
        specialAdCategories: false,
        valueBidding: false,
        customConversionId: false,
        dynamicCreative: false,
        boostPost: false,
        boostInstagramMedia: false,
        messageApp: false,
        callPhoneNumber: false,
        partnerPageId: false,
        partnerInstagramUserId: false,
        costCap: false,
        morePlacements: false,
        storyImageUrl: false,
        storyImageAssetId: false,
        adSets: false,
      },
    ],
    [
      'each on its yes',
      emptyMetaCreateControlsDraft(),
      ALL_YES,
      {
        spendCap: true,
        brandSafety: true,
        advantageCreative: true,
        advantagePlacements: true,
        campaignBudget: true,
        advantagePlus: true,
        specialAdCategories: true,
        valueBidding: true,
        customConversionId: true,
        dynamicCreative: true,
        boostPost: true,
        boostInstagramMedia: true,
        messageApp: true,
        callPhoneNumber: true,
        partnerPageId: true,
        partnerInstagramUserId: true,
        costCap: true,
        morePlacements: true,
        storyImageUrl: true,
        storyImageAssetId: true,
        adSets: true,
      },
    ],
    [
      'a held value stays shown so it can be cleared',
      full,
      ALL_UNANSWERED,
      {
        spendCap: true,
        brandSafety: true,
        advantageCreative: true,
        advantagePlacements: false,
        campaignBudget: false,
        advantagePlus: false,
        specialAdCategories: false,
        valueBidding: false,
        customConversionId: false,
        dynamicCreative: false,
        boostPost: false,
        boostInstagramMedia: false,
        messageApp: false,
        callPhoneNumber: false,
        partnerPageId: false,
        partnerInstagramUserId: false,
        costCap: false,
        morePlacements: false,
        storyImageUrl: false,
        storyImageAssetId: false,
        adSets: false,
      },
    ],
  ])('shows %s', (_name, d, enabled, expected) => {
    expect(metaCreateControlsShown(d, enabled)).toEqual(expected);
  });

  it('reads the capabilities from a list read, unanswered when absent', () => {
    expect(metaCreateCapabilities(null)).toEqual({
      pixelList: null,
      instagramAccountList: null,
      audienceEstimate: null,
      spendCap: null,
      brandSafety: null,
      advantageCreative: null,
      advantagePlacements: null,
      campaignBudget: null,
      advantagePlus: null,
      specialAdCategories: null,
      valueBidding: null,
      customConversionId: null,
      dynamicCreative: null,
      boostPost: null,
      boostInstagramMedia: null,
      messageApp: null,
      callPhoneNumber: null,
      partnerPageId: null,
      partnerInstagramUserId: null,
      costCap: null,
      morePlacements: null,
      storyImageUrl: null,
      storyImageAssetId: null,
      adSets: null,
    });
    expect(metaCreateCapabilities({ metaPixelListEnabled: true, metaSpendCapEnabled: false, metaBrandSafetyEnabled: true })).toEqual({
      pixelList: true,
      instagramAccountList: null,
      audienceEstimate: null,
      spendCap: false,
      brandSafety: true,
      advantageCreative: null,
      advantagePlacements: null,
      campaignBudget: null,
      advantagePlus: null,
      specialAdCategories: null,
      valueBidding: null,
      customConversionId: null,
      dynamicCreative: null,
      boostPost: null,
      boostInstagramMedia: null,
      messageApp: null,
      callPhoneNumber: null,
      partnerPageId: null,
      partnerInstagramUserId: null,
      costCap: null,
      morePlacements: null,
      storyImageUrl: null,
      storyImageAssetId: null,
      adSets: null,
    });
  });
});

describe('the block list read and picker', () => {
  it.each<[string, unknown, unknown]>([
    ['an unreadable answer', { account_id: 'act_1' }, null],
    [
      'lists camel-cased, a bad or repeated id dropped',
      {
        account_id: 'act_1',
        block_lists: [{ id: '1', name: 'Gambling' }, { id: '1', name: 'Repeat' }, { id: 'x', name: 'Bad' }, { id: '2' }],
        block_list_count: 4,
      },
      {
        accountId: 'act_1',
        blockLists: [
          { id: '1', name: 'Gambling' },
          { id: '2', name: '' },
        ],
        blockListCount: 2,
      },
    ],
  ])('reads %s', (_name, payload, expected) => {
    expect(metaPublisherBlockListsFromPayload(payload)).toEqual(expected);
  });

  it.each<[number, string]>([
    [403, META_PUBLISHER_BLOCK_LISTS_REASONS.restricted],
    [503, META_PUBLISHER_BLOCK_LISTS_REASONS.failed],
  ])('says why for a %i', (status, reason) => {
    expect(metaPublisherBlockListPickerReason(status)).toBe(reason);
  });

  const loaded = (blockLists: MetaPublisherBlockListPickerState['blockLists']): MetaPublisherBlockListPickerState => ({
    status: 'loaded',
    blockLists,
    reason: null,
  });

  it.each<[string, MetaPublisherBlockListPickerState, string[], MetaPublisherBlockListPickerView]>([
    ['loading', { status: 'loading', blockLists: [], reason: null }, [], { mode: 'loading', choices: [], note: null }],
    ['an empty account', loaded([]), [], { mode: 'note', choices: [], note: META_PUBLISHER_BLOCK_LISTS_REASONS.empty }],
    [
      'a failed read with nothing held',
      { status: 'unavailable', blockLists: [], reason: META_PUBLISHER_BLOCK_LISTS_REASONS.restricted },
      [],
      { mode: 'note', choices: [], note: META_PUBLISHER_BLOCK_LISTS_REASONS.restricted },
    ],
    [
      'a failed read still shows held ids so they can be cleared',
      { status: 'unavailable', blockLists: [], reason: META_PUBLISHER_BLOCK_LISTS_REASONS.failed },
      ['9'],
      { mode: 'select', choices: [{ value: '9', label: 'Block list 9 (not listed)' }], note: META_PUBLISHER_BLOCK_LISTS_REASONS.failed },
    ],
    [
      'named and unnamed lists, and a held id the list lacks',
      loaded([
        { id: '1', name: 'Gambling' },
        { id: '2', name: '' },
      ]),
      ['1', '9'],
      {
        mode: 'select',
        choices: [
          { value: '1', label: 'Gambling (1)' },
          { value: '2', label: '2' },
          { value: '9', label: 'Block list 9 (not listed)' },
        ],
        note: null,
      },
    ],
  ])('shows %s', (_name, state, held, expected) => {
    expect(metaPublisherBlockListPickerView(state, held)).toEqual(expected);
  });
});
