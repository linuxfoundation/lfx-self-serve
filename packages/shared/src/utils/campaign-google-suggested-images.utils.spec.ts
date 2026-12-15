// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_ASSET_PLAN_SLOT_CONTROLS, GOOGLE_LOGO_SLOT_NOT_STORED_REASON } from '../constants/campaign.constants';
import type { CreativeSlotAssignment } from '../interfaces/campaign.interface';
import {
  googlePlanSlotCoverage,
  googleSuggestedApplyBlockedMessage,
  googleSuggestedAssetsForSlot,
  googleSuggestedLogoInAdSlot,
  isGoogleLogoSlot,
} from './campaign-google-suggested-images.utils';

const slot = (name: string, assetIds: string[], platform = 'google-ads'): CreativeSlotAssignment => ({
  slotKey: `${platform}/DEMAND_GEN/${name}`,
  platform,
  channel: 'DEMAND_GEN',
  slot: name,
  label: name,
  requirement: '',
  assetIds,
  minCount: 0,
  maxCount: 5,
});

describe('isGoogleLogoSlot', () => {
  it.each([
    ['LOGO', true],
    ['LANDSCAPE_LOGO', true],
    ['logoImages', true],
    ['squareLogoImages', true],
    ['businessLogoImages', true],
    ['squareMarketingImages', false],
    ['adImages', false],
    ['MARKETING_IMAGE', false],
  ])('%s → %s', (name, expected) => {
    expect(isGoogleLogoSlot(name)).toBe(expected);
  });

  // Drift guard: every plan slot the tab maps is a logo slot exactly when the field it fills is a logo field.
  it('agrees with the slot table on which slots are logos', () => {
    for (const slots of Object.values(GOOGLE_ASSET_PLAN_SLOT_CONTROLS)) {
      for (const [slot, control] of Object.entries(slots)) {
        expect(isGoogleLogoSlot(slot), slot).toBe(/logo/i.test(control));
      }
    }
  });
});

describe('googleSuggestedLogoInAdSlot (#6825)', () => {
  const plan = [slot('logoImages', ['logo']), slot('squareMarketingImages', ['logo', 'photo']), slot('marketingImages', ['wide'])];

  it.each([
    ['the logo placed in an ad image slot', plan, ['logo'], true],
    ['only photos placed in ad image slots', plan, ['photo', 'wide'], false],
    ['nothing placed in an ad image slot', plan, [], false],
    ['a logo pick from another platform', [slot('logoImages', ['logo'], 'linkedin-ads'), slot('squareMarketingImages', ['logo'])], ['logo'], false],
  ] as const)('%s → %s', (_label, assignments, placed, expected) => {
    expect(googleSuggestedLogoInAdSlot(assignments, placed)).toBe(expected);
  });

  // #6839: an asset stored with a role is placed by campaign-service by that role, so only an unset one is flagged.
  it.each([
    ['the logo stored with a role', [{ id: 'logo', role: 'logo' as const }], false],
    ['the logo stored with no role', [{ id: 'logo' }, { id: 'photo', role: 'image' as const }], true],
  ])('%s → %s', (_label, library, expected) => {
    expect(googleSuggestedLogoInAdSlot(plan, ['logo'], library)).toBe(expected);
  });
});

describe('googleSuggestedAssetsForSlot (#7040)', () => {
  const library = [{ id: 'square' }, { id: 'logo', role: 'logo' as const }, { id: 'card', role: 'image' as const }];

  it('puts only an image stored as a logo in a logo slot, so an unroled square card is not taken for one', () => {
    expect(googleSuggestedAssetsForSlot('logoImages', ['square', 'logo'], library)).toEqual(['logo']);
    expect(googleSuggestedAssetsForSlot('squareLogoImages', ['square'], library)).toEqual([]);
  });

  it('passes an ad image slot its picks unchanged', () => {
    expect(googleSuggestedAssetsForSlot('squareMarketingImages', ['square', 'card'], library)).toEqual(['square', 'card']);
  });
});

describe('googleSuggestedApplyBlockedMessage (#7040)', () => {
  it('lets a read library apply', () => {
    expect(googleSuggestedApplyBlockedMessage('ready')).toBeNull();
  });

  it.each(['idle', 'loading'] as const)('holds the apply while the library is %s', (status) => {
    expect(googleSuggestedApplyBlockedMessage(status)).toContain('still loading');
  });

  it('says when the library could not be read', () => {
    expect(googleSuggestedApplyBlockedMessage('error')).toContain('could not be read');
  });
});

describe('googlePlanSlotCoverage (#7224)', () => {
  const library = [{ id: 'logo', role: 'logo' as const }, { id: 'card' }];
  const need1 = (row: CreativeSlotAssignment): CreativeSlotAssignment => ({ ...row, minCount: 1 });
  it.each([
    [
      'a logo slot whose pick is only a card, once read',
      need1(slot('logoImages', ['card'])),
      library,
      { filled: 0, need: 1, reason: GOOGLE_LOGO_SLOT_NOT_STORED_REASON },
    ],
    ['a logo slot with a stored logo among its picks', need1(slot('logoImages', ['card', 'logo'])), library, { filled: 1, need: 0, reason: '' }],
    [
      'a logo slot needing two with one stored logo among its picks',
      { ...slot('LOGO', ['card', 'logo']), minCount: 2 },
      library,
      { filled: 1, need: 1, reason: GOOGLE_LOGO_SLOT_NOT_STORED_REASON },
    ],
    ['a logo slot before the library is read', need1(slot('logoImages', ['card'])), null, { filled: 1, need: 0, reason: '' }],
    ['an optional logo slot with no stored logo', slot('LOGO', ['card']), library, { filled: 0, need: 0, reason: '' }],
    ['an ad image slot', need1(slot('marketingImages', ['card'])), library, { filled: 1, need: 0, reason: '' }],
    ['another platform', need1(slot('logo', ['card'], 'meta-ads')), library, { filled: 1, need: 0, reason: '' }],
  ])('%s', (_name, row, lib, want) => {
    expect(googlePlanSlotCoverage(row, lib)).toEqual(want);
  });
});
