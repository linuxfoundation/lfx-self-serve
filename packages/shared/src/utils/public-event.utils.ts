// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MyCompanyCode } from '../interfaces/event-company-codes.interface';
import type { EventServiceDiscountCheckResult, EventServiceFormTicket } from '../interfaces/event-service-registration.interface';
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

/**
 * The banner's days as the events website writes them, in the event's time zone: "15-18 March", "31 March - 2 April", "15 March". The
 * page capitalises it. Empty without a readable start.
 */
export function formatPublicEventBannerDate(event: Pick<PublicEvent, 'start' | 'end' | 'timezone'>): string {
  const start = readDate(event.start);
  if (!start) return '';
  const format = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: knownTimeZone(event.timezone) });
  const read = (date: Date): Record<string, string> => Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
  const first = read(start);
  const last = read(readDate(event.end) ?? start);
  if (first['month'] !== last['month'] || first['year'] !== last['year']) return `${first['day']} ${first['month']} - ${last['day']} ${last['month']}`;
  if (first['day'] !== last['day']) return `${first['day']}-${last['day']} ${first['month']}`;
  return `${first['day']} ${first['month']}`;
}

/** "March 16 – 18, 2027" in the event's time zone, for the register page's header and summary (#8130). Empty without a readable start. */
export function formatPublicEventDayRange(event: Pick<PublicEvent, 'start' | 'end' | 'timezone'>): string {
  const start = readDate(event.start);
  if (!start) return '';
  const end = readDate(event.end);
  const format = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: knownTimeZone(event.timezone) });
  return format.formatRange(start, end && end > start ? end : start).replace(/\s/g, ' ');
}

/** A map search for the venue, opened only on a click: Apple Maps or Google Maps. Empty with neither a venue name nor an address. */
export function buildPublicEventMapsUrl(event: Pick<PublicEvent, 'venue_name' | 'venue_address' | 'city' | 'country'>, apple: boolean): string {
  if (!event.venue_name && !event.venue_address) return '';
  const query = encodeURIComponent([event.venue_name, event.venue_address, event.city, event.country].filter(Boolean).join(', '));
  return apple ? `https://maps.apple.com/?q=${query}` : `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** Safari on iOS or macOS. Other browsers name themselves, and iOS ones do so differently (`CriOS`, `FxiOS`, `EdgiOS`). */
export function isAppleSafari(userAgent: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent) && /Safari\//.test(userAgent) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg\/|OPiOS|OPR\//.test(userAgent);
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
 * The first company code shared for this event. None for an event registered on Cvent, which takes no code from this page, or without a price to
 * discount.
 */
export function findPublicEventCode(codes: MyCompanyCode[], event: PublicEvent): MyCompanyCode | null {
  if (event.registration_url || !event.price_from || event.price_from < 0) return null;
  // A code is filed under the slug it was shared with, which may be the page's canonical one rather than the one visited.
  const paths = [event.slug, event.preferred_slug].filter(Boolean).map((slug) => `/events/${encodeURIComponent(slug as string)}/register?`);
  return codes.find(({ registerPath }) => paths.some((path) => registerPath.startsWith(path))) ?? null;
}

/** The ticket behind the page's "From" price: the cheapest paid one. */
export function findPublicEventPricedTicket(tickets: EventServiceFormTicket[]): EventServiceFormTicket | null {
  const paid = tickets.filter((ticket) => ticket.registration === 'cvent' && ticket.fee.amount_minor > 0);
  return paid.sort((a, b) => a.fee.amount_minor - b.fee.amount_minor)[0] ?? null;
}

/**
 * The code row. The prices come from the event service's own check of this code against the ticket, never from arithmetic here: a code can be
 * limited to other tickets. Without a valid check the row shows with no price.
 */
export function buildPublicEventOffer(code: MyCompanyCode, check: EventServiceDiscountCheckResult | null): PublicEventOffer {
  const { method, value, currency } = code.discount;
  const offer: PublicEventOffer = {
    companyName: code.companyName,
    discountLabel: method === 'percent' ? `${value}% off` : companyCodeDiscountLabel(method, value, currency),
    registerPath: code.registerPath,
  };
  // As on the register page, these two answers carry no price to show even when the code is valid.
  if (!check?.valid || check.reason === 'price_unknown' || check.reason === 'not_needed' || !check.price_before?.currency || !check.price_after?.currency) {
    return offer;
  }
  return { ...offer, originalPrice: formatMinorUnitPrice(check.price_before), price: formatMinorUnitPrice(check.price_after) };
}

function formatMinorUnitPrice(fee: EventServiceFormTicket['fee']): string {
  const { currency } = fee;
  const amount = fee.amount_minor;
  if (amount === 0) return 'Free';
  const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return formatPublicEventPrice({ price_from: amount / 10 ** digits, currency });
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
