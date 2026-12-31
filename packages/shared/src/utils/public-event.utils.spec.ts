// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { EventServiceDiscountCheckResult } from '../interfaces';
import {
  buildPublicEventJsonLd,
  buildPublicEventOffer,
  buildPublicEventSummary,
  findPublicEventCode,
  findPublicEventPricedTicket,
  formatPublicEventDate,
  formatPublicEventPrice,
} from './public-event.utils';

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

describe('public event company code', () => {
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
  const fee = (amount_minor: number, currency = 'USD') => ({ amount_minor, currency });
  const check = (before: number, after: number, currency?: string) => ({
    valid: true,
    price_before: fee(before, currency),
    price_after: fee(after, currency),
    route: 'cvent' as const,
  });

  it('shows no price, and does not throw, when a valid answer carries none', () => {
    const answer: EventServiceDiscountCheckResult = check(20000, 0);
    // @ts-expect-error the service left out a required field
    delete answer.price_before;
    // @ts-expect-error the service left out a required field
    delete answer.price_after;

    expect(buildPublicEventOffer(code(), answer)).toEqual({ companyName: 'Example Co', discountLabel: '25% off', registerPath: code().registerPath });
  });

  it('finds the code shared for this event only', () => {
    expect(findPublicEventCode([code()], event)?.companyName).toBe('Example Co');
    expect(findPublicEventCode([code({ registerPath: '/events/test-summit-2/register?code=HELD' })], event)).toBeNull();
    expect(findPublicEventCode([code({ registerPath: 'https://example.com/events/test-summit/register?code=HELD' })], event)).toBeNull();
  });

  it('finds a code shared under the canonical slug when another one was visited', () => {
    const shared = code({ registerPath: '/events/test-summit-europe/register?code=HELD' });
    expect(findPublicEventCode([shared], { ...event, preferred_slug: 'test-summit-europe' })?.companyName).toBe('Example Co');
    expect(findPublicEventCode([shared], event)).toBeNull();
  });

  it('finds none without a price, for a free event, or for an event registered on Cvent', () => {
    expect(findPublicEventCode([code()], { slug: 'test-summit', name: 'Test Summit' })).toBeNull();
    expect(findPublicEventCode([code()], { ...event, price_from: 0 })).toBeNull();
    expect(findPublicEventCode([code()], { ...event, registration_url: 'https://register.example.org/d/abc' })).toBeNull();
  });

  it('prices against the cheapest paid ticket', () => {
    const ticket = (admission_item_id: string, amount: number, registration: 'native' | 'cvent' = 'cvent') => ({
      registration_type_id: 'r',
      admission_item_id,
      name: admission_item_id,
      fee: fee(amount),
      registration,
    });

    expect(findPublicEventPricedTicket([ticket('dear', 500), ticket('free', 0, 'native'), ticket('cheap', 200)])?.admission_item_id).toBe('cheap');
    expect(findPublicEventPricedTicket([ticket('free', 0, 'native')])).toBeNull();
  });

  it("shows the event service's prices, in the currency's own minor units", () => {
    expect(buildPublicEventOffer(code(), check(20000, 15000))).toMatchObject({ discountLabel: '25% off', originalPrice: 'From $200', price: 'From $150' });
    expect(buildPublicEventOffer(code(), check(20000, 0)).price).toBe('Free');
    expect(buildPublicEventOffer(code(), check(199, 99, 'JPY'))).toMatchObject({ originalPrice: 'From ¥199', price: 'From ¥99' });
  });

  it.each([
    ['the code does not apply to the ticket', { ...check(20000, 20000), valid: false }],
    ['there was no check', null],
    ['the price is unknown', { ...check(20000, 0), reason: 'price_unknown' as const }],
    ['the ticket needs no code', { ...check(0, 0), reason: 'not_needed' as const }],
  ])('shows no price when %s', (_label, result) => {
    expect(buildPublicEventOffer(code(), result)).toEqual({ companyName: 'Example Co', discountLabel: '25% off', registerPath: code().registerPath });
  });
});

describe('buildPublicEventSummary', () => {
  it('joins the date and the city', () => {
    expect(buildPublicEventSummary({ start: '2027-02-02T09:00:00Z', timezone: 'UTC', city: 'Oslo', country: 'Norway' })).toBe(
      'Tuesday, February 2, 2027 · Oslo, Norway'
    );
  });

  it('keeps what it has, and says nothing made up', () => {
    expect(buildPublicEventSummary({ city: 'Oslo' })).toBe('Oslo');
    expect(buildPublicEventSummary({})).toBe('');
  });
});

describe('buildPublicEventJsonLd', () => {
  const url = 'https://app.lfx.dev/events/test-summit';

  it('describes the name, dates, location and URL, and nothing else', () => {
    const json = buildPublicEventJsonLd(
      {
        slug: 'test-summit',
        name: 'Test Summit',
        start: '2027-02-02T09:00:00Z',
        end: '2027-02-03T17:00:00Z',
        venue_name: 'Test Hall',
        city: 'Oslo',
        country: 'Norway',
        description: 'About the summit.',
        price_from: 10,
        currency: 'USD',
        host: { name: 'Test Project' },
        registration_url: 'https://register.example.org/d/abc',
      },
      url
    );

    expect(JSON.parse(json)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: 'Test Summit',
      startDate: '2027-02-02T09:00:00Z',
      endDate: '2027-02-03T17:00:00Z',
      location: { '@type': 'Place', name: 'Test Hall', address: { '@type': 'PostalAddress', addressLocality: 'Oslo', addressCountry: 'Norway' } },
      url,
    });
  });

  it('leaves out what the event does not have', () => {
    expect(JSON.parse(buildPublicEventJsonLd({ slug: 's', name: 'S' }, url))).toEqual({ '@context': 'https://schema.org', '@type': 'Event', name: 'S', url });
  });

  it('cannot close its script element from the event name', () => {
    const json = buildPublicEventJsonLd({ slug: 's', name: '</script><script>alert(1)</script>' }, url);

    expect(json).not.toContain('<');
    expect(JSON.parse(json).name).toBe('</script><script>alert(1)</script>');
  });
});
