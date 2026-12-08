// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CreativeSlotAssignment } from '../interfaces/campaign.interface';
import { googleSuggestedLogoInAdSlot, isGoogleLogoSlot } from './campaign-google-suggested-images.utils';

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
});
