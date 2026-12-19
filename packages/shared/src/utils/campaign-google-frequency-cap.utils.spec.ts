// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleFrequencyCapField,
  googleFrequencyCapFromDraft,
  googleFrequencyCapHeldMessage,
  googleFrequencyCapRefusal,
  isGoogleFrequencyCap,
} from './campaign-google-frequency-cap.utils';

describe('googleFrequencyCapRefusal', () => {
  const cap = { impressions: 3, timeUnit: 'day' };
  it.each([
    ['absent, flag off', undefined, false, 'display', null],
    ['null, flag off', null, false, 'search', null],
    ['a cap on Display', cap, true, 'display', null],
    ['weekly at the ceiling', { impressions: 1000, timeUnit: 'week' }, true, 'display', null],
    ['monthly at the floor', { impressions: 1, timeUnit: 'month' }, true, 'display', null],
    ['a cap while the flag is off', cap, false, 'display', 'not enabled on this deployment'],
    ['a non-object', 3, true, 'display', 'must name impressions and a time unit'],
    ['zero impressions', { impressions: 0, timeUnit: 'day' }, true, 'display', 'whole number from 1 to 1,000'],
    ['over the ceiling', { impressions: 1001, timeUnit: 'day' }, true, 'display', 'whole number from 1 to 1,000'],
    ['a fraction', { impressions: 2.5, timeUnit: 'day' }, true, 'display', 'whole number'],
    ['a numeric string', { impressions: '3', timeUnit: 'day' }, true, 'display', 'whole number'],
    ['an unknown unit', { impressions: 3, timeUnit: 'hour' }, true, 'display', 'per day, week or month'],
    ["Google's enum spelling", { impressions: 3, timeUnit: 'DAY' }, true, 'display', 'per day, week or month'],
    ['Demand Gen, until campaign-service takes it', cap, true, 'demand-gen', 'only on Display campaigns, not on Demand Gen campaigns'],
    ['Search', cap, true, 'search', 'only on Display campaigns'],
    ['no channel', cap, true, undefined, 'only on Display campaigns. Remove'],
  ])('%s', (_label, value, enabled, channel, expected) => {
    const refusal = googleFrequencyCapRefusal(value, enabled, channel);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('googleFrequencyCapField', () => {
  it.each([
    ['display', { impressions: 4, timeUnit: 'week' }, { frequencyCap: { impressions: 4, timeUnit: 'week' } }],
    ['display', undefined, {}],
    ['display', { impressions: 0, timeUnit: 'day' }, {}],
    ['demand-gen', { impressions: 4, timeUnit: 'week' }, {}],
    ['search', { impressions: 4, timeUnit: 'week' }, {}],
  ])('on %s sends %o as %o', (channel, value, expected) => {
    expect(googleFrequencyCapField(channel, value)).toEqual(expected);
  });

  it('copies only the two fields', () => {
    expect(googleFrequencyCapField('display', { impressions: 2, timeUnit: 'month', extra: true })).toEqual({
      frequencyCap: { impressions: 2, timeUnit: 'month' },
    });
  });
});

describe('isGoogleFrequencyCap', () => {
  it.each([
    [{ impressions: 3, timeUnit: 'day' }, true],
    [{ impressions: 3 }, false],
    [{ timeUnit: 'day' }, false],
    [null, false],
    ['3/day', false],
  ])('%o is %s', (value, expected) => {
    expect(isGoogleFrequencyCap(value)).toBe(expected);
  });
});

describe('googleFrequencyCapFromDraft', () => {
  it.each([
    [
      { impressions: 3, timeUnit: 'week' },
      { impressions: 3, timeUnit: 'week' },
    ],
    // Half-typed or out of range is kept, so the input shows its error and Create waits.
    [
      { impressions: 0, timeUnit: 'day' },
      { impressions: 0, timeUnit: 'day' },
    ],
    [
      { impressions: 2.5, timeUnit: 'month' },
      { impressions: 2.5, timeUnit: 'month' },
    ],
    [{ impressions: 3, timeUnit: 'hour' }, null],
    [{ impressions: '3', timeUnit: 'day' }, null],
    [{ impressions: Number.NaN, timeUnit: 'day' }, null],
    [null, null],
    ['3/day', null],
  ])('restores %o as %o', (value, expected) => {
    expect(googleFrequencyCapFromDraft(value)).toEqual(expected);
  });
});

describe('googleFrequencyCapHeldMessage', () => {
  const cap = { impressions: 3, timeUnit: 'day' } as const;
  it('says nothing with no cap, or when the cap can be sent', () => {
    expect(googleFrequencyCapHeldMessage(null, false, false)).toBeNull();
    expect(googleFrequencyCapHeldMessage(cap, true, true)).toBeNull();
  });

  it('names a firm no, and an unanswered capability, differently', () => {
    expect(googleFrequencyCapHeldMessage(cap, false, false)).toContain('not available on this deployment');
    expect(googleFrequencyCapHeldMessage(cap, null, false)).toContain('Could not confirm');
  });
});
