// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildPublicEventJsonLd, buildPublicEventSummary, formatPublicEventDate, formatPublicEventPrice } from './public-event.utils';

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
