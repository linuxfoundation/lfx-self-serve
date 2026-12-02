// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleGeoTargetTypeField, googleGeoTargetTypeRefusal, isGoogleAdsGeoTargetType } from './campaign-google-geo-target-type.utils';

describe('googleGeoTargetTypeRefusal', () => {
  it.each([
    ['absent, flag on', undefined, true, null],
    ['absent, flag off', undefined, false, null],
    ['null, flag off', null, false, null],
    ['presence', 'presence', true, null],
    ['presence-or-interest', 'presence-or-interest', true, null],
    ['a value while the flag is off', 'presence-or-interest', false, 'not enabled on this deployment'],
    ['even the default while the flag is off', 'presence', false, 'not enabled on this deployment'],
    ['an unknown value', 'interest', true, 'must be "presence" (Presence) or "presence-or-interest" (Presence or interest)'],
    ["Google's own enum spelling", 'PRESENCE_OR_INTEREST', true, 'must be "presence"'],
    ['a padded value', ' presence ', true, 'must be "presence"'],
    ['an empty string', '', true, 'must be "presence"'],
    ['a non-string', 1, true, 'must be "presence"'],
  ])('%s', (_label, value, enabled, expected) => {
    const refusal = googleGeoTargetTypeRefusal(value, enabled);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('googleGeoTargetTypeField', () => {
  it.each([
    [undefined, {}],
    ['presence', {}],
    ['presence-or-interest', { geoTargetType: 'presence-or-interest' }],
    ['interest', {}],
  ])('sends %s as %o', (value, expected) => {
    expect(googleGeoTargetTypeField(value)).toEqual(expected);
  });
});

describe('isGoogleAdsGeoTargetType', () => {
  it.each([
    ['presence', true],
    ['presence-or-interest', true],
    ['Presence', false],
    [undefined, false],
  ])('%s is %s', (value, expected) => {
    expect(isGoogleAdsGeoTargetType(value)).toBe(expected);
  });
});
