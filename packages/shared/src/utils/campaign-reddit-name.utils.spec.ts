// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_NAME_REGION_BY_COUNTRY, CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY } from '../constants/campaign.constants';
import type { RedditCreatePreviewInput } from '../interfaces/campaign.interface';
import {
  campaignPlatformNameRegion,
  campaignSlotNameToken,
  redditCampaignName,
  redditCampaignNameRegion,
  redditCreatePreview,
} from './campaign-reddit-name.utils';

const BASE: RedditCreatePreviewInput = {
  eventName: 'KubeCon EU 2027',
  eventSlug: 'kubecon-eu-2027',
  registrationUrl: 'https://events.example.com/register/',
  hsToken: '',
  project: 'cncf',
  objective: 'conversions',
  geoTargets: ['DE'],
  subCountryGeoTargets: [],
  variantCount: 2,
  adPerVariant: true,
};

describe('CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY', () => {
  it("holds campaign-service's 73 nameregion rows, Japan as APAC unlike Google's table", () => {
    expect(Object.keys(CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY)).toHaveLength(73);
    expect(CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY['JP']).toBe('APAC');
    expect(CAMPAIGN_NAME_REGION_BY_COUNTRY['JP']).toBe('Japan');
  });
});

describe('campaignPlatformNameRegion and redditCampaignNameRegion', () => {
  it.each<[string, readonly string[], string]>([
    ['the first listed code', ['de', 'US'], 'EMEA'],
    ['an unlisted code is passed over', ['XK', ' in '], 'India'],
    ['Global when none is listed', ['XK'], 'Global'],
    ['Global with no codes', [], 'Global'],
    ['LATAM', ['BR'], 'LATAM'],
    ['not a prototype key', ['constructor'], 'Global'],
  ])('%s', (_label, codes, expected) => {
    expect(campaignPlatformNameRegion(codes)).toBe(expected);
  });

  it.each<[string, readonly string[], readonly string[], string]>([
    ['the countries decide', ['JP'], ['US-CA'], 'APAC'],
    ['blank countries are skipped', [' ', ''], [], 'NA'],
    ['no countries: the first location decides', [], ['gb:2641599', 'US-CA'], 'EMEA'],
    ['a DMA lies in the US', [], ['662'], 'NA'],
    ['neither: the US default', [], [], 'NA'],
  ])('%s', (_label, geos, locations, expected) => {
    expect(redditCampaignNameRegion(geos, locations)).toBe(expected);
  });
});

describe('campaignSlotNameToken', () => {
  it.each<[number | undefined, string]>([
    [undefined, ''],
    [0, ''],
    [1, ''],
    [2, '#2'],
    [12, '#12'],
  ])('slot %j is %j', (slot, expected) => {
    expect(campaignSlotNameToken(slot)).toBe(expected);
  });
});

describe('redditCampaignName', () => {
  it.each<[string, Partial<RedditCreatePreviewInput>, string]>([
    ['an unlabelled slot-1 campaign: the legacy name', {}, 'Events | KubeCon EU 2027 | EMEA | Conversions | Intent | Social | cncf | ToFU'],
    [
      'pipes become -, event and project trimmed',
      { eventName: '  Open | Source  ', project: ' lf|x ' },
      'Events | Open - Source | EMEA | Conversions | Intent | Social | lf-x | ToFU',
    ],
    ['the objective label', { objective: 'video_views' }, 'Events | KubeCon EU 2027 | EMEA | Video Views | Intent | Social | cncf | ToFU'],
    [
      'an unknown or blank objective reads Conversions',
      { objective: 'toString' },
      'Events | KubeCon EU 2027 | EMEA | Conversions | Intent | Social | cncf | ToFU',
    ],
    [
      'a create-another stage, tactic and slot',
      { funnelStage: 'mid', tactic: 'retargeting', slotVersion: 2 },
      'Events | KubeCon EU 2027 | EMEA | Conversions | Intent retargeting #2 | Social | cncf | MoFU',
    ],
    [
      'content-promotion is content-promo',
      { funnelStage: 'lower', tactic: 'content-promotion', slotVersion: 3 },
      'Events | KubeCon EU 2027 | EMEA | Conversions | Intent content-promo #3 | Social | cncf | BoFU',
    ],
    ['a stage alone on slot 1', { funnelStage: 'top' }, 'Events | KubeCon EU 2027 | EMEA | Conversions | Intent | Social | cncf | ToFU'],
  ])('%s', (_label, patch, expected) => {
    expect(redditCampaignName({ ...BASE, ...patch })).toBe(expected);
  });
});

describe('redditCreatePreview', () => {
  it('names the campaign and gives one final URL per variant', () => {
    expect(redditCreatePreview(BASE)).toEqual({
      campaignName: 'Events | KubeCon EU 2027 | EMEA | Conversions | Intent | Social | cncf | ToFU',
      campaignNameTooLong: false,
      finalUrls: [
        'https://events.example.com/register?utm_campaign=kubecon-eu-2027&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
        'https://events.example.com/register?utm_campaign=kubecon-eu-2027&utm_content=variant-2&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
      ],
    });
  });

  it('gives one URL with no variants, and uses the trimmed HubSpot token', () => {
    expect(redditCreatePreview({ ...BASE, variantCount: 0, hsToken: ' 123-Kube%20Con ' }).finalUrls).toEqual([
      'https://events.example.com/register?utm_campaign=123-Kube%20Con&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
    ]);
  });

  it('gives the single ad one URL when the variants do not each become an ad', () => {
    expect(redditCreatePreview({ ...BASE, variantCount: 3, adPerVariant: false }).finalUrls).toEqual([
      'https://events.example.com/register?utm_campaign=kubecon-eu-2027&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
    ]);
  });

  it('gives no final URL while the saved brief has no registration URL', () => {
    expect(redditCreatePreview({ ...BASE, registrationUrl: '  ' }).finalUrls).toEqual([]);
  });

  it.each<[number, boolean]>([
    [200, false],
    [201, true],
  ])('a %i-character name is too long: %s', (length, tooLong) => {
    const fixed = redditCampaignName({ ...BASE, eventName: '' }).length;
    expect(redditCreatePreview({ ...BASE, eventName: 'é'.repeat(length - fixed) }).campaignNameTooLong).toBe(tooLong);
  });
});
