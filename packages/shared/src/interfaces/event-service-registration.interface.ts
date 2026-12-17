// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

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

/** What the register page is showing: the whole page switches on it. */
export type EventRegisterPageView = 'loading' | 'form' | 'submitting' | 'confirming' | 'confirmed' | 'registered' | 'cancelled' | 'unavailable' | 'error';

/** What the BFF tells the register page about an event: one of these, never a Cvent shape. */
export type EventRegisterPageState =
  | { kind: 'form'; form: EventServiceRegistrationForm }
  | { kind: 'registered'; ticketName?: string; eventName: string; confirmationNumber: string; registrationUid?: string; canCancel?: boolean }
  | { kind: 'unavailable'; fallbackUrl?: string };

/** The page's submit body (BFF -> event service adds the idempotency key from the header). */
export interface EventRegisterSubmitRequest {
  registrationTypeId: string;
  admissionItemId: string;
  formRevision: string;
  answers: EventServiceAnswer[];
  contact?: EventServiceContactDetails;
  attribution?: Record<string, string>;
}

/** One "Your details" field on the register page. */
export interface EventRegisterContactField {
  key: keyof EventServiceContactDetails;
  label: string;
  required?: boolean;
  /** Maximum length, as the event service enforces it. */
  max: number;
}
