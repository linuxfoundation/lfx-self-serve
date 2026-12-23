// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  hubspotEditionMatch,
  hubspotEventSearchTerm,
  hubspotNameMatchesEvent,
  hubspotNameYear,
  relatedEventCampaigns,
  withRelatedMatches,
} from './campaign-hubspot-event-match.utils';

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

describe('relatedEventCampaigns', () => {
  const event = 'Kubecon Cloudnativecon Europe';
  const europe2028 = { id: '1', name: 'Kubecon Cloudnativecon Europe 2028' };

  it('keeps the broad rows that name the event and the event search missed, once each', () => {
    const eu2027 = { id: '2', name: 'KubeCon-EU-2027' };
    const broad = [europe2028, eu2027, eu2027, { id: '3', name: 'KubeCon-NA-2026' }, { id: '4', name: 'KubeCon 2025 social' }];
    expect(relatedEventCampaigns([europe2028], broad, event).map((row) => row.id)).toEqual(['2']);
  });

  it('leaves out a broad row with no string id or name', () => {
    const broad = [
      { id: 5, name: 'KubeCon-EU-2027' },
      { id: '6', name: null },
    ];
    expect(relatedEventCampaigns<{ id: unknown; name: unknown }>([], broad, event)).toEqual([]);
  });
});

describe('withRelatedMatches', () => {
  const result = { found: false, inconclusive: false, all_matches: [{ name: 'Kubecon Cloudnativecon Europe 2028', hs_utm: 'eu-2028' }] };

  it('adds each tokened related campaign not yet listed, and changes nothing else', () => {
    const related = [{ name: 'KubeCon-EU-2027', utm: 'eu-2027' }, { name: 'KubeCon-EU-2026' }, { name: 'Kubecon Cloudnativecon Europe 2028', utm: 'eu-2028' }];
    expect(withRelatedMatches(result, related)).toEqual({
      found: false,
      inconclusive: false,
      all_matches: [
        { name: 'Kubecon Cloudnativecon Europe 2028', hs_utm: 'eu-2028' },
        { name: 'KubeCon-EU-2027', hs_utm: 'eu-2027' },
      ],
    });
  });

  it('returns the answer itself when there is nothing to add', () => {
    expect(withRelatedMatches(result, [])).toBe(result);
  });
});

describe('hubspotEditionMatch', () => {
  const eu = (year: number): { name: string; hs_utm: string } => ({ name: `KubeCon-EU-${year}`, hs_utm: `kubecon-eu-${year}` });

  it.each([
    ['the one match naming the year', [eu(2026), eu(2027), eu(2028)], 2027, eu(2027)],
    ['nothing when the year is unknown', [eu(2027)], null, null],
    ['nothing when no match names the year', [eu(2026), eu(2028)], 2027, null],
    ['nothing when two matches name the year', [eu(2027), { name: 'KubeCon EU 2027 Retargeting', hs_utm: 'r' }], 2027, null],
    ['a year inside a longer word does not count', [{ name: 'KubeCon-EU-20270', hs_utm: 'x' }], 2027, null],
  ])('picks %s', (_label, matches, year, expected) => {
    expect(hubspotEditionMatch(matches, year)).toEqual(expected);
  });
});
