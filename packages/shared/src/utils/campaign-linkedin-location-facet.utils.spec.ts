// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  linkedInLocationFacetChoice,
  linkedInLocationFacetCreateRefusal,
  linkedInLocationFacetForCreate,
  linkedInLocationFacetRefusal,
  linkedInLocationFacetShown,
} from './campaign-linkedin-location-facet.utils';

describe('linkedInLocationFacetRefusal', () => {
  it.each([
    ['no linkedInConfig', null, false],
    ['no facet, even while off', {}, false],
    ['permanent location only', { locationFacet: 'profileLocations' }, true],
    ['the default, spelled out', { locationFacet: 'locations' }, true],
  ])('accepts %s', (_label, raw, enabled) => {
    expect(linkedInLocationFacetRefusal(raw, enabled)).toBeNull();
  });

  // campaign-service#837 refuses a null, empty or unknown facet rather than read it as the default.
  it.each([
    ['null', { locationFacet: null }, true, 'must be'],
    ['empty', { locationFacet: '' }, true, 'must be'],
    ['another casing', { locationFacet: 'ProfileLocations' }, true, 'must be'],
    ['a list', { locationFacet: ['profileLocations'] }, true, 'must be'],
    ['permanent location only while this deployment cannot send it', { locationFacet: 'profileLocations' }, false, 'not enabled'],
  ])('refuses %s', (_label, raw, enabled, message) => {
    const refused = linkedInLocationFacetRefusal(raw, enabled);
    expect(refused?.field).toBe('linkedInConfig.locationFacet');
    expect(refused?.message).toContain(message);
  });
});

describe('linkedInLocationFacetChoice', () => {
  it.each([
    ['profileLocations', 'profileLocations'],
    ['locations', 'locations'],
    ['PROFILELOCATIONS', 'locations'],
    [null, 'locations'],
  ])('reads %j as %s', (value, expected) => {
    expect(linkedInLocationFacetChoice(value)).toBe(expected);
  });
});

describe('linkedInLocationFacetForCreate', () => {
  it.each([
    ['permanent location only on an explicit yes', 'profileLocations', true, { locationFacet: 'profileLocations' }],
    ['the default, which sends nothing', 'locations', true, {}],
    ['permanent location only while off', 'profileLocations', false, {}],
    ['permanent location only while unread', 'profileLocations', null, {}],
  ] as const)('%s', (_label, facet, enabled, expected) => {
    expect(linkedInLocationFacetForCreate(facet, enabled)).toEqual(expected);
  });
});

describe('linkedInLocationFacetShown and linkedInLocationFacetCreateRefusal', () => {
  it.each([
    ['the default on an explicit yes', 'locations', true, true, null],
    ['the default while off: hidden, holds nothing', 'locations', false, false, null],
    ['permanent only on an explicit yes', 'profileLocations', true, true, null],
    ['permanent only while unread: shown and held', 'profileLocations', null, true, expect.stringContaining("can't be confirmed yet")],
    ['permanent only while off: shown and held', 'profileLocations', false, true, expect.stringContaining('Recent or permanent location')],
  ] as const)('%s', (_label, facet, enabled, shown, refusal) => {
    expect(linkedInLocationFacetShown(facet, enabled)).toBe(shown);
    expect(linkedInLocationFacetCreateRefusal(facet, enabled)).toEqual(refusal);
  });
});
