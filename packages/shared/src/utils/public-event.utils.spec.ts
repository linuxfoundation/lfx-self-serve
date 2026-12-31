// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildPublicEventOffer, formatPublicEventDate, formatPublicEventPrice } from './public-event.utils';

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

describe('buildPublicEventOffer', () => {
  const event = { slug: 'test-summit', name: 'Test Summit', price_from: 200, currency: 'USD' };
  const code = (over: object = {}) => ({
    eventUid: 'e1',
    eventName: 'Test Summit',
    companyName: 'Example Co',
    discount: { method: 'percent' as const, value: 25 },
    expiresOn: '2027-01-31',
    registerPath: '/events/test-summit/register?code=HELD',
    ...over,
  });

  it('takes the percent off the price', () => {
    expect(buildPublicEventOffer([code()], event)).toEqual({
      companyName: 'Example Co',
      discountLabel: '25% off',
      originalPrice: 'From $200',
      price: 'From $150',
      registerPath: '/events/test-summit/register?code=HELD',
    });
  });

  it('shows a full discount as 100% off and Free', () => {
    expect(buildPublicEventOffer([code({ discount: { method: 'percent', value: 100 } })], event)).toMatchObject({ discountLabel: '100% off', price: 'Free' });
  });

  it('takes an amount off in the same currency only, never below zero', () => {
    expect(buildPublicEventOffer([code({ discount: { method: 'fixed', value: 500, currency: 'USD' } })], event)?.price).toBe('Free');
    expect(buildPublicEventOffer([code({ discount: { method: 'fixed', value: 50, currency: 'EUR' } })], event)).toBeNull();
  });

  it.each([
    ['another event', code({ registerPath: '/events/test-summit-2/register?code=HELD' })],
    ['a path off this site', code({ registerPath: 'https://example.com/events/test-summit/register?code=HELD' })],
  ])('ignores a code for %s', (_label, other) => {
    expect(buildPublicEventOffer([other], event)).toBeNull();
  });

  it('offers nothing without a price, for a free event, or for an event registered on Cvent', () => {
    expect(buildPublicEventOffer([code()], { slug: 'test-summit', name: 'Test Summit' })).toBeNull();
    expect(buildPublicEventOffer([code()], { ...event, price_from: 0 })).toBeNull();
    expect(buildPublicEventOffer([code()], { ...event, registration_url: 'https://register.example.org/d/abc' })).toBeNull();
  });
});
