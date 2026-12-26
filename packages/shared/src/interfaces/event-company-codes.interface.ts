// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export type EventCompanyCodeMethod = 'percent' | 'amount';

import type { EventServiceEventSummary } from './event-service-event.interface';

/** The body of `POST /api/foundations/:foundationSlug/events/:eventId/company-codes`. */
export interface EventCompanyCodeRequest {
  companyUid: string;
  companyName: string;
  method: EventCompanyCodeMethod;
  value: number;
  capacity: number;
  /** `YYYY-MM-DD`, the last day the code works. */
  expiresOn: string;
}

/** One issued code as the list shows it. It never carries the code itself. */
export interface EventCompanyCodeRow {
  uid: string;
  companyName: string;
  method: EventCompanyCodeMethod;
  value: number;
  /** ISO 4217 currency of an amount; empty for a percentage. */
  currency: string;
  capacity: number;
  used: number;
  expiresOn: string;
}

export interface EventCompanyCodeList {
  codes: EventCompanyCodeRow[];
  /** Set for an event the warehouse does not list, known only to the event service (#7791). */
  unlisted?: true;
  /** The event service's details of the event, when it has them. */
  event?: EventServiceEventSummary;
}

/** What the workspace's company codes panel learned from the list: `none` is any answer but 2xx. */
export type EventCompanyCodesOffer = 'listed' | 'unlisted' | 'none';

/** The create answer, which carries the code to the issuer. Never log it, store it or send it to analytics. */
export interface EventCompanyCodeIssued {
  companyName: string;
  code: string;
  /** The new code as the list shows it, so the panel has it before a re-read does. Holds no code. */
  row: EventCompanyCodeRow;
}

/** The event service's `CompanyCode` (`design/design.go`). `code` leaves the BFF only on create and on a company admin's reveal. */
export interface EventServiceCompanyCode {
  uid: string;
  company_name: string;
  method: EventCompanyCodeMethod;
  value: number;
  currency: string;
  capacity: number;
  used: number;
  expires_on: string;
  code: string;
}

export interface EventServiceCompanyCodeList {
  codes: EventServiceCompanyCode[];
}

export interface EventServiceCompanyCodeCreateRequest {
  company_uid: string;
  company_name: string;
  event_slug: string;
  event_name: string;
  method: EventCompanyCodeMethod;
  value: number;
  capacity: number;
  expires_on: string;
}

/** The server's own record of the event a code is issued for. */
export interface EventCompanyCodeEvent {
  eventUid: string;
  slug: string;
  name: string;
  /** The warehouse has no row for the event (#7791). */
  unlisted?: true;
  /** Read with the record of an unlisted event, for its heading. */
  summary?: EventServiceEventSummary;
}

/** What the workspace passes to the issue dialog. */
export interface CompanyCodeDialogData {
  foundationSlug: string;
  eventId: string;
  /** `YYYY-MM-DD`, the event's last day, when known: the default expiry while it is ahead. */
  eventEndDate?: string;
}

/** The `company_event_code` index document (lfx-v2-event-service `internal/companycodes/publish.go`). It never holds the code. */
export interface EventCompanyCodeDocument {
  uid: string;
  event_uid: string;
  event_slug: string;
  event_name: string;
  company_uid: string;
  method: EventCompanyCodeMethod;
  value: number;
  currency: string;
  capacity: number;
  used: number;
  expires_on: string;
  /** False once the code has expired or Cvent no longer offers it. */
  active: boolean;
  created_at: string;
}

/** One of a company's codes as its admins list it (#7721). It never carries the code itself. */
export interface OrgCompanyCodeRow extends Omit<EventCompanyCodeRow, 'companyName'> {
  eventName: string;
  eventSlug: string;
  active: boolean;
}

/** A row as the section draws it. */
export interface OrgCompanyCodeViewRow extends OrgCompanyCodeRow {
  /** Whether the event's slug can be put in a register link. */
  hasLink: boolean;
}

export interface OrgCompanyCodeList {
  codes: OrgCompanyCodeRow[];
}

/**
 * One revealed code. Never log it, store it or send it to analytics. It goes in an address only as a register link's
 * `?code=`, which the register page takes out before the app, RUM or analytics start.
 */
export interface OrgCompanyCodeReveal {
  code: string;
}

/** What the company codes section shows. `hidden` is a refusal: not an admin, or the feature is off. */
export type OrgCompanyCodesState = { status: 'loading' | 'hidden' | 'error' } | { status: 'ready'; codes: OrgCompanyCodeViewRow[] };

export type OrgCompanyCodeCopyKind = 'code' | 'link';
