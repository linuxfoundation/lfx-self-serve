// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  campaignEventYear,
  campaignNameEvent,
  campaignNameFoundation,
  campaignNameRegion,
  campaignNameTargeting,
  googleDemandGenAdGroupNameField,
  googleDemandGenSingleAdGroupBoundName,
  googleDisplayAdGroupNameField,
  googleCampaignConventionName,
} from './campaign-google-name.utils';

describe('googleCampaignConventionName', () => {
  it.each([
    [
      'KubeCon + CloudNativeCon Europe 2027',
      'es',
      'search',
      'Events | KubeCon + CloudNativeCon Europe 2027 | EMEA | Conversions | Prospecting | Search | CNCF | BoFU',
    ],
    [
      'KubeCon + CloudNativeCon Europe 2027',
      'ES',
      'demand-gen',
      'Events | KubeCon + CloudNativeCon Europe 2027 | EMEA | Conversions | Prospecting | DG Display | CNCF | MoFU',
    ],
    [
      'Open Source Summit North America',
      'US',
      'display',
      'Events | Open Source Summit North America | NA | Conversions | Prospecting | Display | LF Events | MoFU',
    ],
    ['A | B Summit', 'ZZ', 'performance-max', 'Events | A - B Summit | Global | Conversions | Prospecting | PMax | LF Events | MoFU'],
  ] as const)('names %s in %s on %s', (eventName, countryCode, channel, expected) => {
    expect(googleCampaignConventionName({ eventName, countryCode, channel })).toBe(expected);
  });

  it('puts the chosen targeting in the Targeting segment on every type (#7193)', () => {
    expect(googleCampaignConventionName({ eventName: 'ArgoCon', countryCode: 'US', channel: 'demand-gen', targeting: 'retargeting' })).toBe(
      'Events | ArgoCon | NA | Conversions | Retargeting | DG Display | LF Events | MoFU'
    );
    expect(googleCampaignConventionName({ eventName: 'ArgoCon', countryCode: 'US', channel: 'search', targeting: 'other' })).toContain(
      '| Conversions | Other | Search |'
    );
  });

  it('gives no name without an event name, and Global without a country', () => {
    expect(googleCampaignConventionName({ eventName: '  ', countryCode: 'ES', channel: 'search' })).toBe('');
    expect(googleCampaignConventionName({ eventName: 'ArgoCon', countryCode: undefined, channel: 'search' })).toContain('| Global |');
  });

  it('reads a value that is not a string as missing instead of throwing', () => {
    expect(googleCampaignConventionName({ eventName: ['x'], countryCode: 'ES', channel: 'search' })).toBe('');
    expect(googleCampaignConventionName({ eventName: 'ArgoCon', countryCode: 123, channel: 'search' })).toContain('| Global |');
  });
});

describe('campaignEventYear (#7126)', () => {
  it.each([
    ['March 23-26, 2027', '2027'],
    ['December 30, 2026 - January 2, 2027', '2026'],
    ['March 2027', '2027'],
    ['TBA 2027', '2027'],
    ['TBA', ''],
    ['', ''],
    [undefined, ''],
  ] as const)('%s is %s', (dates, expected) => {
    expect(campaignEventYear(dates)).toBe(expected);
  });
});

describe('campaignNameEvent (#7126)', () => {
  it.each([
    ['KubeCon + CloudNativeCon Europe', '2027', 'KubeCon + CloudNativeCon Europe 2027'],
    ['KubeCon + CloudNativeCon Europe 2027', '2027', 'KubeCon + CloudNativeCon Europe 2027'],
    ['Open Source Summit 2026 North America', '2027', 'Open Source Summit 2026 North America'],
    ['ArgoCon', ' 2027 ', 'ArgoCon 2027'],
    ['ArgoCon', '', 'ArgoCon'],
    ['ArgoCon', '27', 'ArgoCon'],
    ['ArgoCon', 2027, 'ArgoCon'],
    ['ArgoCon', undefined, 'ArgoCon'],
    ['Summit20278', '2027', 'Summit20278 2027'],
  ] as const)('%s with %s is %s', (eventName, eventYear, expected) => {
    expect(campaignNameEvent(eventName, eventYear)).toBe(expected);
  });

  it('puts the year in the event segment of the convention name', () => {
    expect(googleCampaignConventionName({ eventName: 'KubeCon + CloudNativeCon Europe', countryCode: 'ES', channel: 'search', eventYear: '2027' })).toBe(
      'Events | KubeCon + CloudNativeCon Europe 2027 | EMEA | Conversions | Prospecting | Search | CNCF | BoFU'
    );
  });
});

describe('campaignNameRegion', () => {
  it.each([
    ['ES', 'EMEA'],
    [' us ', 'NA'],
    ['JP', 'Japan'],
    ['', 'Global'],
  ])('%s is %s', (country, region) => {
    expect(campaignNameRegion(country)).toBe(region);
  });
});

describe('campaignNameFoundation', () => {
  it.each([
    ['KubeCon + CloudNativeCon India 2026', 'CNCF'],
    ['CNCF ArgoCon', 'CNCF'],
    ['Open Source Summit Europe', 'LF Events'],
    ['Kubeconish Meetup', 'LF Events'],
  ])('%s is %s', (event, foundation) => {
    expect(campaignNameFoundation(event)).toBe(foundation);
  });
});

describe('campaignNameTargeting (#7193)', () => {
  it.each([
    ['prospecting', 'Prospecting'],
    ['retargeting', 'Retargeting'],
    ['intent', 'Intent'],
    ['other', 'Other'],
  ] as const)('labels %s as %s', (choice, label) => {
    expect(campaignNameTargeting(choice)).toBe(label);
  });

  it.each([undefined, null, '', 'Intent', 'Retargeting', 'toString', 7])('reads %s as Prospecting', (value) => {
    expect(campaignNameTargeting(value)).toBe('Prospecting');
  });
});

describe('googleDemandGenAdGroupNameField (#7206)', () => {
  it.each([
    ['retargeting', undefined, 'Retargeting'],
    ['intent', [], 'Intent'],
    ['other', null, 'Other'],
    [undefined, undefined, 'Prospecting'],
    ['not-a-choice', 'not-a-list', 'Prospecting'],
  ] as const)('names the single ad group by targeting %s (groups %s) as %s', (targeting, groups, label) => {
    expect(googleDemandGenAdGroupNameField(targeting, groups)).toEqual({ demandGenAdGroupName: label });
  });

  it('sends nothing when the campaign is split into named ad groups, which keep their own names', () => {
    expect(googleDemandGenAdGroupNameField('retargeting', [{ name: 'EU' }])).toEqual({});
  });
});

describe('googleDisplayAdGroupNameField (#7400)', () => {
  it.each([
    ['retargeting', undefined, 'Retargeting'],
    ['intent', [], 'Intent'],
    ['other', null, 'Other'],
    [undefined, undefined, 'Prospecting'],
    ['not-a-choice', 'not-a-list', 'Prospecting'],
  ] as const)('names the single ad group by targeting %s (groups %s) as %s', (targeting, groups, label) => {
    expect(googleDisplayAdGroupNameField(targeting, groups)).toEqual({ displayAdGroupName: label });
  });

  it('sends nothing when the campaign is split into named ad groups, which keep their own names', () => {
    expect(googleDisplayAdGroupNameField('retargeting', [{ name: 'EU' }])).toEqual({});
  });
});

describe('googleDemandGenSingleAdGroupBoundName (#7206)', () => {
  it.each([
    [true, 'retargeting', 'KubeCon - Demand Gen'],
    [false, 'retargeting', 'KubeCon - Demand Gen | Retargeting'],
    [false, undefined, 'KubeCon - Demand Gen | Prospecting'],
  ] as const)('bounds a video ad by the group name (convention-named %s, targeting %s): %s', (conventionNamed, targeting, name) => {
    expect(googleDemandGenSingleAdGroupBoundName('KubeCon', conventionNamed, targeting)).toBe(name);
  });
});
