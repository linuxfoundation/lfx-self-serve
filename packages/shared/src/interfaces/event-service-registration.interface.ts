// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { PublicEvent } from './public-event.interface';

/**
 * Native event registration through lfx-v2-event-service (epic #6524, D3). Wire shapes follow the service's "Frontend integration guide";
 * Cvent is never called from LFX. Nothing here is to be logged: answers, contact details and `confirmation_number` are personal.
 */

export type EventServiceQuestionType = 'OpenEndedTextOneLine' | 'OpenEndedTextCommentBox' | 'SingleChoice' | 'MultiChoice';

export interface EventServiceFormTicket {
  registration_type_id: string;
  admission_item_id: string;
  name: string;
  /** Minor units of an ISO 4217 currency: 0 for `native`, the price for `cvent`. */
  fee: { amount_minor: number; currency: string };
  /** `native`: register with this form. `cvent`: paid, bought on Cvent at `registration_url`. */
  registration: 'native' | 'cvent';
  registration_url?: string;
}

export interface EventServiceFormQuestion {
  id: string;
  text: string;
  type: EventServiceQuestionType;
  choices: { id?: string; text: string }[];
  required: boolean;
  link?: string;
  code?: string;
  tag?: string;
}

export interface EventServiceContactDetails {
  first_name?: string;
  last_name?: string;
  company?: string;
  job_title?: string;
  address1?: string;
  address2?: string;
  city?: string;
  region_code?: string;
  postal_code?: string;
  country_code?: string;
}

/** `GET /events/{event_uid}/registration-form` */
export interface EventServiceRegistrationForm {
  event_uid: string;
  form_revision: string;
  tickets: EventServiceFormTicket[];
  questions: EventServiceFormQuestion[];
  contact?: EventServiceContactDetails;
}

export interface EventServiceAnswer {
  question_id: string;
  values: string[];
}

/** `POST /events/{event_uid}/registrations` body. `Idempotency-Key` travels as a header. */
export interface EventServiceRegisterRequest {
  registration_type_id: string;
  admission_item_id: string;
  form_revision: string;
  answers: EventServiceAnswer[];
  contact?: EventServiceContactDetails;
  attribution?: Record<string, string>;
  /** A discount code the person entered. Only a code that brings a paid ticket to zero is registered for here. Never logged. */
  discount_code?: string;
}

/** `POST /events/{event_uid}/registration-discount-check` body. The code travels in the body, never the URL. */
export interface EventServiceDiscountCheckRequest {
  registration_type_id: string;
  admission_item_id: string;
  discount_code: string;
}

export type EventServiceDiscountReason = 'unknown_code' | 'inactive' | 'not_applicable' | 'auto_applied' | 'not_needed' | 'price_unknown';

/** Whether a code applies to a ticket and what it costs before and after. `route` says where the person registers. */
export interface EventServiceDiscountCheckResult {
  valid: boolean;
  reason?: EventServiceDiscountReason;
  price_before: EventServiceFormTicket['fee'];
  price_after: EventServiceFormTicket['fee'];
  route: 'native' | 'cvent';
  fallback_url?: string;
  fallback_code?: string;
}

export type EventServiceRegistrationState =
  | 'started'
  | 'creating_in_cvent'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'rejected'
  | 'outcome_unknown'
  | 'failed_needs_attention'
  | 'cancelled';

export type EventServiceNextAction = 'none' | 'check_status' | 'submit_again' | 'retry_later' | 'use_fallback';

/** Response of register (200/202) and `GET /registrations/{uid}/status`. */
export interface EventServiceRegistrationStatus {
  registration_uid: string;
  event_uid?: string;
  status: EventServiceRegistrationState;
  error_code?: string;
  next_action: EventServiceNextAction;
  fallback_url?: string;
  confirmation_number?: string;
}

/** `POST /events/{event_uid}/registrations/on-behalf` body. The contact is the attendee's, as the caller entered it. Never logged. */
export interface EventServiceRegisterOnBehalfRequest extends EventServiceRegisterRequest {
  attendee_email: string;
  contact: EventServiceContactDetails;
}

/** Who the register page's form is for. */
export type EventRegisterMode = 'self' | 'other';

/** What the register page is showing: the whole page switches on it. */
export type EventRegisterPageView = 'loading' | 'form' | 'submitting' | 'confirming' | 'confirmed' | 'registered' | 'cancelled' | 'unavailable' | 'error';

/** What the BFF tells the register page about an event: one of these, never a Cvent shape. */
export type EventRegisterPageState =
  | {
      kind: 'form';
      form: EventServiceRegistrationForm;
      discountCodes?: boolean;
      registerOthers?: boolean;
      /** Whether a paid ticket is paid for in LFX (#8131). */
      payments?: boolean;
    }
  | {
      kind: 'registered';
      ticketName?: string;
      eventName: string;
      /** ISO 8601, with the event's IANA time zone: the confirmation header's dates (#8035). */
      startDate?: string;
      endDate?: string;
      timezone?: string;
      confirmationNumber: string;
      registrationUid?: string;
      canCancel?: boolean;
      registerOthers?: boolean;
    }
  | { kind: 'unavailable'; fallbackUrl?: string };

/** The page's submit body (BFF -> event service adds the idempotency key from the header). */
export interface EventRegisterSubmitRequest {
  registrationTypeId: string;
  admissionItemId: string;
  formRevision: string;
  answers: EventServiceAnswer[];
  contact?: EventServiceContactDetails;
  attribution?: Record<string, string>;
  /** Forwarded only for a person with the discount codes flag. */
  discountCode?: string;
}

/** The page's discount check body. */
export interface EventRegisterDiscountCheckRequest {
  registrationTypeId: string;
  admissionItemId: string;
  discountCode: string;
}

/** What a discount check said about one ticket: the service's answer, or why there is none. */
export type EventRegisterDiscountOutcome = { result: EventServiceDiscountCheckResult } | { problem: string; fallbackUrl: string | null };

/** What the discount code box currently says about the selected ticket. */
export type EventRegisterDiscountView =
  | { kind: 'none' }
  | { kind: 'checking' }
  | { kind: 'free_ticket'; text: string }
  | { kind: 'free_with_code'; before: string }
  | { kind: 'pay_on_cvent'; due: string; url: string | null; code: string }
  // `code` is the applied code while the service has not judged it, so it can be taken to the event site; empty once judged unusable.
  | { kind: 'message'; text: string; fallbackUrl: string | null; code: string };

/** One "Your details" field on the register page. */
export interface EventRegisterContactField {
  key: keyof EventServiceContactDetails;
  label: string;
  required?: boolean;
  /** Maximum length, as the event service enforces it. */
  max: number;
}

/** One step of the register page's three-step form (#7745). */
export interface EventRegisterStep {
  id: 'ticket' | 'details' | 'questions';
  label: string;
  /** Font Awesome class string shown before the label in the step nav. */
  icon: string;
}

/** The page's body to register someone else: their email and details, and the answers the caller gave for them. */
export interface EventRegisterOnBehalfRequest extends EventRegisterSubmitRequest {
  attendeeEmail: string;
  contact: EventServiceContactDetails;
}

/** What the register page's confirmation header takes from the "registered" answer. */
export type RegisteredDetails = Pick<Extract<EventRegisterPageState, { kind: 'registered' }>, 'eventName' | 'startDate' | 'endDate' | 'timezone'>;

/** `POST /events/{event_uid}/paid-registrations` body (#8131). */
export interface EventServicePaidHoldRequest {
  draft_id: string;
  registration_type_id: string;
  admission_item_id: string;
  form_revision: string;
  answers: EventServiceAnswer[];
  contact?: EventServiceContactDetails;
  attribution?: Record<string, string>;
}

export interface EventServicePaidHold {
  hold_uid: string;
  amount_minor: number;
  currency: string;
  ticket_name: string;
}

/** `POST /paid-registrations/{hold_uid}/complete`, called with the application's token only. */
export interface EventServicePaidCompleteRequest {
  event_uid: string;
  principal: string;
  payment_intent_id: string;
  amount_minor: number;
  currency: string;
}

export interface EventServicePaidResult {
  outcome: 'registered' | 'pending' | 'attention' | 'refused';
  reason?: string;
  registration_uid?: string;
  cvent_attendee_id?: string;
}

/** What the register page's event look shows above the form (#8130): the public event page's own read, and whether that page is served. */
export interface EventRegisterLook {
  event: PublicEvent | null;
  /** The viewer can open `/events/:slug`, so "Back to event" leads somewhere. */
  publicPage: boolean;
}

/** What the register page's event header shows, derived from the event (#8130). */
export interface EventRegisterHeaderView {
  title: string;
  dates: string;
  city: string;
  color: string | null;
  coverUrl: string | null;
}
