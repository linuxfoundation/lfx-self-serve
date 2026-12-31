// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MyCompanyCode } from '../interfaces/event-company-codes.interface';
import type { PublicEvent, PublicEventDateRow, PublicEventOffer } from '../interfaces/public-event.interface';
import { companyCodeDiscountLabel } from './event-company-codes.utils';

/**
 * The event's day (or day range) and hours in its own time zone, UTC when it has none or an unknown one. Null without a readable start.
 * Spaces are normalised so the server and the browser, whose ICU data may differ, write the same text.
 */
export function formatPublicEventDate(event: Pick<PublicEvent, 'start' | 'end' | 'timezone'>): PublicEventDateRow | null {
  const start = readDate(event.start);
  if (!start) return null;
  const end = readDate(event.end);
  const timeZone = knownTimeZone(event.timezone);
  const format = (date: Date, options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(date).replace(/\s/g, ' ');
  const dayOptions: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
  const timeOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  const firstDay = format(start, dayOptions);
  const lastDay = end ? format(end, dayOptions) : firstDay;
  const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((part) => part.type === 'timeZoneName')?.value;
  const hours = end && lastDay === firstDay ? `${format(start, timeOptions)} - ${format(end, timeOptions)}` : format(start, timeOptions);
  return { day: lastDay === firstDay ? firstDay : `${firstDay} - ${lastDay}`, time: zone ? `${hours} ${zone}` : hours };
}

/** "Free", "From $10", or empty when the price is not known. */
export function formatPublicEventPrice(event: Pick<PublicEvent, 'price_from' | 'currency'>): string {
  const { price_from: amount, currency } = event;
  if (amount === undefined || !currency || amount < 0) return '';
  if (amount === 0) return 'Free';
  try {
    const price = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : undefined }).format(
      amount
    );
    return `From ${price.replace(/\s/g, ' ')}`;
  } catch {
    return '';
  }
}

/**
 * The first company code that applies to this event, with the page's price before and after it. None for an event registered on Cvent, which takes
 * no code from this page, or without a price to discount.
 */
export function buildPublicEventOffer(codes: MyCompanyCode[], event: PublicEvent): PublicEventOffer | null {
  const { price_from: amount, currency } = event;
  if (event.registration_url || amount === undefined || amount <= 0) return null;
  const originalPrice = formatPublicEventPrice(event);
  const path = `/events/${encodeURIComponent(event.slug)}/register?`;
  const code = codes.find(({ registerPath, discount }) => registerPath.startsWith(path) && (discount.method === 'percent' || discount.currency === currency));
  if (!code || !originalPrice) return null;
  const { method, value } = code.discount;
  const discounted = Math.max(0, method === 'percent' ? Math.round(amount * (100 - value)) / 100 : amount - value);
  return {
    companyName: code.companyName,
    discountLabel: method === 'percent' ? `${value}% off` : companyCodeDiscountLabel(method, value, currency),
    originalPrice,
    price: formatPublicEventPrice({ price_from: discounted, currency }),
    registerPath: code.registerPath,
  };
}

/** The date and city line of a link preview, from what the event has. */
export function buildPublicEventSummary(event: Pick<PublicEvent, 'start' | 'end' | 'timezone' | 'city' | 'country'>): string {
  return [formatPublicEventDate(event)?.day, [event.city, event.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
}

/**
 * The schema.org `Event` block of the public page: name, dates, location and URL only. `<` is escaped so no value
 * can close the script element it is written into.
 */
export function buildPublicEventJsonLd(event: PublicEvent, url: string): string {
  const { name, start, end, city, country, venue_name: venueName, venue_address: venueAddress } = event;
  const cityAddress = city || country ? { '@type': 'PostalAddress', addressLocality: city, addressCountry: country } : undefined;
  const address = venueAddress || cityAddress;
  const placeName = venueName || [city, country].filter(Boolean).join(', ');
  const location = placeName || address ? { '@type': 'Place', name: placeName || undefined, address } : undefined;
  return JSON.stringify({ '@context': 'https://schema.org', '@type': 'Event', name, startDate: start, endDate: end, location, url }).replace(/</g, '\\u003c');
}

function readDate(value: string | undefined): Date | null {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function knownTimeZone(timeZone: string | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}
