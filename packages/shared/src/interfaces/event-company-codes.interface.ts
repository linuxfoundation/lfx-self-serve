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

/** A row of the staff list. Only the staff routes say who issued a code; no company type carries it. */
export interface EventCompanyCodeStaffRow extends EventCompanyCodeRow {
  /** The issuer's name, or their LFID when the service gives no name. */
  issuedBy?: string;
  /** The company the code is for, so the issue dialog can add uses to it instead of issuing a second (#7832). */
  companyUid?: string;
  /** The event service can add uses to this code (lfx-v2-event-service#170). Absent before its release. */
  addsUses?: boolean;
  /** The event service can move this code's expiry later (lfx-v2-event-service#173). Absent before its release. */
  extendsExpiry?: boolean;
}

export interface EventCompanyCodeList {
  codes: EventCompanyCodeStaffRow[];
  /** Set for an event the warehouse does not give the foundation, taken from the event service (#7791). */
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
  row: EventCompanyCodeStaffRow;
}

/** The event service's `CompanyCode` (`design/design.go`). `code` leaves the BFF only on create, on a company admin's reveal and, inside `register_url`, to a person it was shared with. */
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
  company_uid?: string;
  /** Staff routes only (lfx-v2-event-service#170). */
  adds_uses?: boolean;
  /** Staff routes only (lfx-v2-event-service#173). */
  extends_expiry?: boolean;
  /** Staff routes only (lfx-v2-event-service#168). */
  issued_by?: { username?: string; name?: string };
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
  /** Taken from the event service: the warehouse has no row for it (#7791), or has it under another project or status (#7809). */
  unlisted?: true;
  /** On an unlisted event: its warehouse row, when it has one, says it is over. */
  rowPast?: boolean;
  /** Read with the record of an unlisted event, for its heading. */
  summary?: EventServiceEventSummary;
}

/** What the workspace passes to the issue dialog. */
export interface CompanyCodeDialogData {
  foundationSlug: string;
  eventId: string;
  /** `YYYY-MM-DD`, the event's last day, when known: the default expiry while it is ahead, and the latest a code can be extended to. */
  eventEndDate?: string;
  /** The event's time zone, in which its days are read. */
  eventTimezone?: string;
  /** The event's codes: a company that has one gets more uses or a later expiry on it, never a second code (#7832, #7866). */
  codes?: EventCompanyCodeStaffRow[];
  /** Told of each change to a code the service accepted, while the dialog is still open (#7922). */
  onChanged?: (row: EventCompanyCodeStaffRow) => void;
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
  /** A few characters of the code, for telling codes apart; never the code. */
  code_hint?: string;
  /** Addresses the code has been shared with. Absent on records published before sharing (lfx-v2-event-service#168). */
  shared_count?: number;
}

/** One of a company's codes as its admins and Viewers list it (#7721). It never carries the code itself. */
export interface OrgCompanyCodeRow extends Omit<EventCompanyCodeRow, 'companyName'> {
  /** The event's ID, which the events table matches rows by. */
  eventUid: string;
  eventName: string;
  eventSlug: string;
  active: boolean;
  codeHint: string;
  /** Absent when the index record predates sharing: the history then gives the count. */
  sharedCount?: number;
  /** `YYYY-MM-DD`, when the event service has the event's details. */
  startDate?: string;
  endDate?: string;
  location?: string;
}

/** A row as the events table draws it. */
export interface OrgCompanyCodeViewRow extends OrgCompanyCodeRow {
  /** Whether the event's slug can be put in a register link. */
  hasLink: boolean;
}

export interface OrgCompanyCodeList {
  codes: OrgCompanyCodeRow[];
  /** The caller is a company admin who may see the codes and share them. False for Viewers and impersonated sessions. */
  canShare: boolean;
  /** The company's email domains, lowercase. Empty when the company record has none: the service then decides alone. */
  domains: string[];
}

/**
 * One revealed code. Never log it, store it or send it to analytics. It goes in an address only as a register link's
 * `?code=`, which the register page takes out before the app, RUM or analytics start.
 */
export interface OrgCompanyCodeReveal {
  code: string;
}

/** What the company Events page knows of its codes. `hidden` is a refusal (not an admin or Viewer, or the feature is off) and the state until the first answer. */
export type OrgCompanyCodesState =
  | { status: 'loading' | 'hidden' | 'error' }
  | { status: 'ready'; codes: OrgCompanyCodeViewRow[]; canShare: boolean; domains: string[] };

export type OrgCompanyCodeShareStatus = 'sent' | 'registered';

/** One share as the company sees it. It never says whether the address has an LFX account. */
export interface OrgCompanyCodeShare {
  email: string;
  /** ISO 8601. */
  sentAt: string;
  sentByName: string;
  status: OrgCompanyCodeShareStatus;
}

export interface OrgCompanyCodeShareList {
  shares: OrgCompanyCodeShare[];
}

export interface OrgCompanyCodeShareRequest {
  emails: string[];
  message?: string;
}

export type OrgCompanyCodeShareRefusalReason = 'not_company_domain' | 'over_capacity' | 'invalid';

export interface OrgCompanyCodeShareResult {
  sent: string[];
  refused: { email: string; reason: OrgCompanyCodeShareRefusalReason }[];
}

/** How many people a company shared each event with without a code (#7832). */
export interface OrgEventShareSummary {
  /** False while the event service can't share without a code: the page then offers none. */
  sharingAvailable: boolean;
  events: { eventUid: string; sharedCount: number }[];
}

/** The event service's `GET /events/company-shares/{company_uid}` (lfx-v2-event-service#170). */
export interface EventServiceCompanyEventShares {
  events: { event_uid: string; shared_count: number }[];
}

/** The event service's share history (lfx-v2-event-service#168). */
export interface EventServiceCompanyCodeShareList {
  shares: { email: string; sent_at: string; sent_by_name?: string; status: OrgCompanyCodeShareStatus }[];
}

/** An email address typed or pasted into the share dialog. */
export interface CompanyCodeShareChip {
  email: string;
  /** Why it will not be sent; absent when it will. */
  problem?: 'invalid' | 'not_company_domain';
}

/** What the events table's codes service passes to the share dialog. */
export interface CompanyCodeShareDialogData {
  orgUid: string;
  /** Absent to share the event without a code (#7832): then `eventId` is set and there are no uses. */
  codeUid?: string;
  eventId?: string;
  eventName: string;
  usesLeft?: number;
  capacity?: number;
  expiresOn?: string;
  domains: string[];
  /** Absent when the history could not be read. */
  shares?: OrgCompanyCodeShare[];
  /** False for a Viewer: the dialog is the history only. */
  canShare: boolean;
}

export interface MyCompanyCodeDiscount {
  method: EventCompanyCodeMethod;
  value: number;
  currency?: string;
}

/** The event service's `GET /me/company-codes` (lfx-v2-event-service#168 D13). `register_url` carries the code. */
export interface EventServiceMyCompanyCodeList {
  codes: {
    event_uid: string;
    event_name: string;
    start?: string;
    end?: string;
    discount: MyCompanyCodeDiscount;
    expires_at: string;
    company_name: string;
    register_url: string;
  }[];
}

/** A code shared with the signed-in person. */
export interface MyCompanyCode {
  eventUid: string;
  eventName: string;
  startDate?: string;
  endDate?: string;
  companyName: string;
  discount: MyCompanyCodeDiscount;
  expiresOn: string;
  /** Same-origin register page path carrying the code. Never log it or put it in a link's `href`. */
  registerPath: string;
}

/** A code as "Codes for you" draws it. */
export interface MyCompanyCodeCard extends MyCompanyCode {
  /** The event's dates, empty when unknown. */
  when: string;
  discountLabel: string;
  expires: string;
}

export interface MyCompanyCodeList {
  codes: MyCompanyCode[];
}

export type OrgEventCodeTone = 'success' | 'warn' | 'neutral';

/** What the "…" menu of the events table's "Your code" column can do (#7832). */
export type OrgEventCodeAction = 'show' | 'copy-code' | 'copy-link' | 'register' | 'history';

/** One row's "Your code" cell (#7832). `revealed` and `manualValue` hold the code: never log them. */
export interface OrgEventCodeCell {
  hasCode: boolean;
  chip?: { label: string; tone: OrgEventCodeTone };
  sharedCount: number;
  actions?: OrgEventCodeAction[];
  /** The code, or a Viewer's hint, while "Show code" is on. */
  revealed?: string;
  /** What was copied by hand when the clipboard refuses. */
  manualValue?: string;
  notice?: string;
  error?: string;
}
