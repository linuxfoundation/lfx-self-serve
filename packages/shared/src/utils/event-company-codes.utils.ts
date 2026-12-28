// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTER_EMAIL_MAX_LENGTH, EVENT_REGISTER_EMAIL_PATTERN } from '../constants/event-service-registration.constants';
import {
  EVENT_COMPANY_CODE_MAX_AMOUNT,
  EVENT_COMPANY_CODE_MAX_CAPACITY,
  ORG_COMPANY_CODE_EXPIRES_SOON_DAYS,
  ORG_COMPANY_CODE_SHARE_MAX_LOCAL_BYTES,
} from '../constants/event-company-codes.constants';
import type { CompanyCodeShareChip, EventCompanyCodeMethod, OrgCompanyCodeRow, OrgEventCodeTone } from '../interfaces/event-company-codes.interface';
import { formatAnnouncementDateLabel } from './date-time.utils';

/** The event service's value rule: a percentage in (0, 100], or an amount in (0, max] with at most two decimals. */
export function isCompanyCodeValue(method: EventCompanyCodeMethod, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return false;
  }
  if (method === 'percent') {
    return value <= 100;
  }
  return value <= EVENT_COMPANY_CODE_MAX_AMOUNT && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export function isCompanyCodeCapacity(capacity: unknown): capacity is number {
  return typeof capacity === 'number' && Number.isInteger(capacity) && capacity >= 1 && capacity <= EVENT_COMPANY_CODE_MAX_CAPACITY;
}

/** "Free ticket" for a whole ticket, else the discount. */
export function companyCodeDiscountLabel(method: EventCompanyCodeMethod, value: number, currency?: string): string {
  if (method === 'percent') {
    return value >= 100 ? 'Free ticket' : `${value}% off`;
  }
  return `${currency ? new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value) : value} off`;
}

/**
 * The addresses in typed or pasted text: split on commas, semicolons and whitespace, lowercased. In a part written as
 * `Name <address>`, the words without an `@` are the name. No backtracking pattern runs over the pasted text.
 */
export function parseShareEmails(text: string): string[] {
  const emails = text.split(/[,;\n\r]/).flatMap((part) => {
    const words = part.replace(/[<>]/g, ' ').split(/\s+/).filter(Boolean);
    const addresses = part.includes('<') ? words.filter((word) => word.includes('@')) : [];
    return addresses.length > 0 ? addresses : words;
  });
  return [...new Set(emails.map((email) => email.toLowerCase()))];
}

/** Marks an address that will not be sent. With no known domain the service alone decides. The domain must match exactly. */
export function toShareChip(email: string, domains: string[]): CompanyCodeShareChip {
  const local = email.slice(0, email.lastIndexOf('@'));
  if (
    email.length > EVENT_REGISTER_EMAIL_MAX_LENGTH ||
    new TextEncoder().encode(local).length > ORG_COMPANY_CODE_SHARE_MAX_LOCAL_BYTES ||
    !EVENT_REGISTER_EMAIL_PATTERN.test(email)
  ) {
    return { email, problem: 'invalid' };
  }
  const domain = email.slice(email.lastIndexOf('@') + 1);
  return domains.length > 0 && !domains.includes(domain) ? { email, problem: 'not_company_domain' } : { email };
}

/** A card's "dates · city" line, from whatever is known. */
export function companyCodeEventWhen(startDate?: string, endDate?: string, location?: string): string {
  const days = [...new Set([startDate, endDate].filter((day): day is string => !!day))].map(formatAnnouncementDateLabel);
  return [days.join(' – '), location].filter(Boolean).join(' · ');
}

/** Whole days from `today` to `day`, both `YYYY-MM-DD`; negative once it is past. */
export function companyCodeDaysLeft(day: string, today: string): number {
  return Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
}

/** Whether the code's event is over, by its last day; by the code's expiry when the event has no dates. */
export function isPastCompanyCodeEvent(row: Pick<OrgCompanyCodeRow, 'startDate' | 'endDate' | 'expiresOn'>, today: string): boolean {
  return (row.endDate ?? row.startDate ?? row.expiresOn) < today;
}

export function isCompanyCodeExpiringSoon(row: Pick<OrgCompanyCodeRow, 'active' | 'expiresOn'>, usesLeft: number, today: string): boolean {
  const days = companyCodeDaysLeft(row.expiresOn, today);
  return row.active && usesLeft > 0 && days >= 0 && days <= ORG_COMPANY_CODE_EXPIRES_SOON_DAYS;
}

/** The status chip of a code in the events table (#7832). `usesLeft` already leaves out the uses held. */
export function orgEventCodeChip(
  row: Pick<OrgCompanyCodeRow, 'method' | 'value' | 'currency' | 'active' | 'expiresOn' | 'capacity' | 'used'>,
  usesLeft: number | null,
  sharedCount: number,
  today: string
): { label: string; tone: OrgEventCodeTone } {
  const discount = row.method === 'percent' && row.value >= 100 ? 'Free' : companyCodeDiscountLabel(row.method, row.value, row.currency);
  const chip = (status: string, tone: OrgEventCodeTone) => ({ label: `${discount} · ${status}`, tone });
  if (!row.active) return chip('no longer active', 'neutral');
  // With held uses unknown, only what the registrations taken already say is said.
  const left = usesLeft ?? Math.max(0, row.capacity - row.used);
  if (left === 0) return chip('used up', 'neutral');
  if (isCompanyCodeExpiringSoon(row, left, today)) {
    const days = companyCodeDaysLeft(row.expiresOn, today);
    if (days === 0) return chip('expires today', 'warn');
    return chip(days === 1 ? 'expires in 1 day' : `expires in ${days} days`, 'warn');
  }
  if (usesLeft === null) return { label: discount, tone: 'neutral' };
  if (sharedCount === 0 && row.used === 0) return chip('not shared yet', 'neutral');
  return chip(`${usesLeft} of ${row.capacity} left`, 'success');
}
