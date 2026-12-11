// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { resolveEventTimeZone, toLocalIso } from './wallet-pass-time.util';

describe('toLocalIso', () => {
  it('renders a Pacific event at 09:00-07:00 in summer and -08:00 in winter', () => {
    expect(toLocalIso('2027-04-28T16:00:00Z', 'America/Los_Angeles')).toBe('2027-04-28T09:00:00-07:00');
    expect(toLocalIso('2027-12-01T17:00:00Z', 'America/Los_Angeles')).toBe('2027-12-01T09:00:00-08:00');
  });

  it('handles half-hour offsets and zones east of UTC, including a date change', () => {
    expect(toLocalIso('2027-04-28T04:00:00Z', 'Asia/Kolkata')).toBe('2027-04-28T09:30:00+05:30');
    expect(toLocalIso('2027-04-28T20:00:00Z', 'Asia/Tokyo')).toBe('2027-04-29T05:00:00+09:00');
  });

  it('keeps UTC without throwing when there is no time zone or the date is unreadable', () => {
    expect(toLocalIso('2027-04-28T16:00:00Z', null)).toBe('2027-04-28T16:00:00Z');
    expect(toLocalIso('2027-04-28T16:00:00Z', undefined)).toBe('2027-04-28T16:00:00Z');
    expect(toLocalIso('not a date', 'America/Los_Angeles')).toBe('not a date');
  });
});

describe('resolveEventTimeZone', () => {
  it.each([
    ['America/Los_Angeles', 'America/Los_Angeles'],
    ['Europe/Berlin', 'Europe/Berlin'],
    ['PT', 'America/Los_Angeles'],
    ['Pacific Standard Time', 'America/Los_Angeles'],
    ['est', 'America/New_York'],
    ['UTC', 'UTC'],
  ])('%s resolves to %s', (raw, expected) => {
    expect(resolveEventTimeZone(raw)).toBe(expected);
  });

  it.each([[null], [undefined], [''], ['   '], ['Not/AZone'], ['(UTC-08:00) somewhere']])('%j resolves to null', (raw) => {
    expect(resolveEventTimeZone(raw)).toBeNull();
  });
});
