// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleGeoTargetTypeField,
  googleGeoTargetTypeHeldMessage,
  googleGeoTargetTypeRefusal,
  isGoogleAdsGeoTargetType,
} from './campaign-google-geo-target-type.utils';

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

describe('googleGeoTargetTypeHeldMessage', () => {
  it.each([
    ['presence, whatever the capability', 'presence', false, false, null],
    ['presence-or-interest that can be sent', 'presence-or-interest', true, true, null],
    ['presence-or-interest while the flag is off', 'presence-or-interest', false, false, 'not available on this deployment'],
    ['presence-or-interest before the capability is read', 'presence-or-interest', null, false, 'Could not confirm'],
    ['presence-or-interest off the campaign-service road', 'presence-or-interest', true, false, 'Could not confirm'],
    ['nothing held', undefined, false, false, null],
  ])('%s', (_label, type, enabled, sendable, expected) => {
    const message = googleGeoTargetTypeHeldMessage(type, enabled, sendable);
    if (expected === null) expect(message).toBeNull();
    else expect(message).toContain(expected);
  });
});
