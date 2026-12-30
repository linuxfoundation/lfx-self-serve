// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { formatPublicEventDate, formatPublicEventPrice } from './public-event.utils';

describe('formatPublicEventDate', () => {
  it('formats one day with its hours in the event time zone', () => {
    expect(formatPublicEventDate({ start: '2027-02-02T23:00:00.000Z', end: '2027-02-03T03:00:00.000Z', timezone: 'America/New_York' })).toEqual({
      day: 'Tuesday, February 2, 2027',
      time: '6:00 PM - 10:00 PM EST',
    });
  });

  it('formats a range of days, showing the start time only', () => {
    expect(formatPublicEventDate({ start: '2027-02-02T09:00:00Z', end: '2027-02-04T17:00:00Z', timezone: 'UTC' })).toEqual({
      day: 'Tuesday, February 2, 2027 - Thursday, February 4, 2027',
      time: '9:00 AM UTC',
    });
  });

  it('uses UTC for a missing or unknown time zone', () => {
    expect(formatPublicEventDate({ start: '2027-02-02T09:00:00Z', timezone: 'Nowhere/City' })?.time).toBe('9:00 AM UTC');
  });

  it('gives nothing without a readable start', () => {
    expect(formatPublicEventDate({})).toBeNull();
    expect(formatPublicEventDate({ start: 'soon' })).toBeNull();
  });
});

describe('formatPublicEventPrice', () => {
  it.each([
    [{ price_from: 0, currency: 'USD' }, 'Free'],
    [{ price_from: 10, currency: 'USD' }, 'From $10'],
    [{ price_from: 10.5, currency: 'USD' }, 'From $10.50'],
    [{ price_from: 10 }, ''],
    [{ currency: 'USD' }, ''],
    [{ price_from: 10, currency: 'nope!' }, ''],
  ])('formats %o as %o', (event, expected) => {
    expect(formatPublicEventPrice(event)).toBe(expected);
  });
});
