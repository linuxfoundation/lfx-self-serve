// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { hubspotEventSearchTerm, hubspotNameMatchesEvent, hubspotNameYear, withEventNamedCampaigns } from './campaign-hubspot-event-match.utils';

describe('hubspotNameMatchesEvent', () => {
  it.each([
    ['KubeCon-EU-2027', 'Kubecon Cloudnativecon Europe', true],
    ['KubeCon-EU-2027', 'KubeCon + CloudNativeCon Europe 2027', true],
    ['KubeCon-EU-2026', 'KubeCon + CloudNativeCon Europe 2027', false],
    ['Kubecon Cloudnativecon Europe 2028', 'Kubecon Cloudnativecon Europe', true],
    ['KubeCon-NA-2026', 'KubeCon + CloudNativeCon North America 2026', true],
    ['KubeCon-NA-2026', 'Kubecon Cloudnativecon Europe', false],
    ['KubeCon 2025 social', 'Kubecon Cloudnativecon Europe', false],
    ['kubeconeu24', 'Kubecon Cloudnativecon Europe', false],
    ['EU-2027', 'Kubecon Cloudnativecon Europe 2027', false],
    ['', 'Kubecon Cloudnativecon Europe', false],
    ['KubeCon', 'KubeCon + CloudNativeCon Europe 2028', false],
    ['KubeCon', 'Kubecon Cloudnativecon Europe', false],
    ['KubeCon-EU', 'KubeCon + CloudNativeCon Europe 2028', false],
    ['KubeCon-EU', 'Kubecon Cloudnativecon Europe', true],
  ])('%s names "%s": %s', (campaign, event, expected) => {
    expect(hubspotNameMatchesEvent(campaign, event)).toBe(expected);
  });
});

describe('hubspotEventSearchTerm', () => {
  it.each([
    ['Kubecon Cloudnativecon Europe', 'Kubecon'],
    ['2027 KubeCon Europe', 'KubeCon'],
    ['OSS EU Open Source Summit', 'Open'],
    ['KubeCon', null],
    ['EU NA', null],
  ])('"%s" adds %s', (event, expected) => {
    expect(hubspotEventSearchTerm(event)).toBe(expected);
  });
});

describe('hubspotNameYear', () => {
  it.each([
    ['KubeCon-EU-2027', '2027'],
    ['Kubecon Cloudnativecon Europe', null],
  ])('%s carries %s', (name, expected) => {
    expect(hubspotNameYear(name)).toBe(expected);
  });
});

describe('withEventNamedCampaigns', () => {
  const event = 'Kubecon Cloudnativecon Europe';
  const europe2028 = { id: '1', name: 'Kubecon Cloudnativecon Europe 2028' };

  it('adds the broad rows that name the event, once each, after the event rows', () => {
    const eu2027 = { id: '2', name: 'KubeCon-EU-2027' };
    const broad = [europe2028, eu2027, eu2027, { id: '3', name: 'KubeCon-NA-2026' }, { id: '4', name: 'KubeCon 2025 social' }];
    expect(withEventNamedCampaigns([europe2028], broad, event).map((row) => row.id)).toEqual(['1', '2']);
  });

  it('leaves out a broad row with no string id or name', () => {
    const broad = [
      { id: 5, name: 'KubeCon-EU-2027' },
      { id: '6', name: null },
    ];
    expect(withEventNamedCampaigns<{ id: unknown; name: unknown }>([], broad, event)).toEqual([]);
  });
});
