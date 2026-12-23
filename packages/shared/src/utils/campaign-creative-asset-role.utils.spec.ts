// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_ASSET_PLAN_SLOT_CONTROLS } from '../constants/campaign.constants';
import { googleUploadRoleForSlot, isCreativeAssetRole, libraryUploadRole } from './campaign-creative-asset-role.utils';

describe('googleUploadRoleForSlot (#6839)', () => {
  it.each([
    ['performanceMaxCreative.logoImages', 'logo'],
    ['performanceMaxCreative.landscapeLogoImages', 'logo'],
    ['demandGenCreative.logoImages', 'logo'],
    ['displayCreative.logoImages', 'logo'],
    ['displayCreative.squareLogoImages', 'logo'],
    ['searchCreative.businessLogoImages', 'logo'],
    ['businessLogoImages', 'logo'],
    ['displayCreative.squareMarketingImages', 'image'],
    ['demandGenCreative.portraitImages', 'image'],
    ['searchCreative.adImages', 'image'],
    ['marketingImages', 'image'],
  ] as const)('%s → %s', (slotKey, expected) => {
    expect(googleUploadRoleForSlot(slotKey)).toBe(expected);
  });

  // Drift guard: campaign-service's logo slots (`slot_catalog.go`, #717) are the plan slots whose field uploads as a logo.
  it('marks exactly the fields campaign-service fills from a logo slot', () => {
    const upstreamLogoSlots: Record<string, readonly string[]> = {
      'performance-max': ['LOGO', 'LANDSCAPE_LOGO'],
      'demand-gen': ['logoImages'],
      display: ['logoImages', 'squareLogoImages'],
      search: ['businessLogoImages'],
    };
    for (const [channel, slots] of Object.entries(GOOGLE_ASSET_PLAN_SLOT_CONTROLS)) {
      for (const [slot, control] of Object.entries(slots)) {
        expect(googleUploadRoleForSlot(control), `${channel}/${slot}`).toBe(upstreamLogoSlots[channel].includes(slot) ? 'logo' : 'image');
      }
    }
  });
});

describe('isCreativeAssetRole', () => {
  it.each([
    ['logo', true],
    ['image', true],
    ['LOGO', false],
    ['', false],
    [undefined, false],
    [['logo'], false],
  ])('%j → %s', (value, expected) => {
    expect(isCreativeAssetRole(value)).toBe(expected);
  });
});

describe('libraryUploadRole (#7040)', () => {
  it.each([
    ['logo-1080x1080-154664470524.png', 'image/png', 'logo'],
    ['CNCFLogo.png', 'image/png', 'logo'],
    ['brand/cncf_LOGO.jpg', 'image/jpeg', 'logo'],
    ['square-1200x1200-kubecon-cloudnativecon.png', 'image/png', 'image'],
    ['logos/landscape-1200x628.png', 'image/png', 'image'],
  ] as const)('%s (%s) → %s', (name, type, expected) => {
    expect(libraryUploadRole(name, type)).toBe(expected);
  });

  it('gives a video or a PDF no role, logo in its name or not', () => {
    expect(libraryUploadRole('logo-sting.mp4', 'video/mp4')).toBeUndefined();
    expect(libraryUploadRole('logo-guide.pdf', 'application/pdf')).toBeUndefined();
  });
});
