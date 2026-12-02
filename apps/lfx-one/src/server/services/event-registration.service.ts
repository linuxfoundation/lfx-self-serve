// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CVENT_REFERENCE_ID_MAX_LENGTH,
  REGISTRATION_MAX_NAME_LENGTH,
  REGISTRATION_MAX_TEXT_ANSWER_LENGTH,
  REGISTRATION_TICKET_CODE,
  REGISTRATION_TRACKING_KEYS,
  REGISTRATION_TRACKING_UTM_PREFIX,
} from '@lfx-one/shared/constants';
import {
  CventAttendeeAnswer,
  RegistrationAnswerInput,
  RegistrationPageSetup,
  RegistrationQuestion,
  RegistrationSetup,
  RegistrationSubmitResponse,
  RegistrationTicket,
  RegistrationTracking,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { BaseApiError } from '../errors';
import { CventService } from './cvent.service';
import { logger } from './logger.service';
import { pickFee, RegistrationSetupService } from './registration-setup.service';

const OPERATION = 'event_registration';

/** Client-visible registration failure. `code` is stable for the page; `clientMessage` is the copy it may show. */
export class EventRegistrationError extends BaseApiError {
  public constructor(statusCode: number, code: string, clientMessage: string, operation = OPERATION) {
    super(clientMessage, statusCode, code, { operation, clientMessage });
  }
}

export interface EventRegistrationDeps {
  cvent?: CventService;
  setup?: RegistrationSetupService;
}

export interface RegistrantIdentity {
  email: string;
  firstName: string;
  lastName: string;
}

export interface RegisterInput {
  answers: RegistrationAnswerInput[];
  tracking?: RegistrationTracking;
}

/**
 * Native $0 registration (epic #6524, #6529; decisions D4-D7). The only event that can be written to is one that
 * `getSetup` reports `ready`, i.e. `event-registration` on AND its slug enabled in `event-registration-config`.
 * Nothing in here logs answers, names, emails, tokens or Cvent staff fields.
 */
export class EventRegistrationService {
  private readonly cvent: CventService;
  private readonly setup: RegistrationSetupService;

  public constructor(deps: EventRegistrationDeps = {}) {
    this.cvent = deps.cvent ?? new CventService();
    this.setup = deps.setup ?? new RegistrationSetupService({ cvent: this.cvent });
  }

  /** What the page needs to render the form; 404 unless native registration is ready for this slug. */
  public async getPageSetup(req: Request, slug: string): Promise<RegistrationPageSetup> {
    const { setup, ticket } = await this.resolveReady(req, slug);
    return {
      eventName: setup.event.name,
      ticketName: ticket.registrationTypeName || ticket.registrationTypeCode,
      questions: setup.questions.map((q) => ({
        id: q.id,
        text: q.text,
        type: q.type,
        choices: q.choices,
        required: q.required,
        profileField: q.profileField,
        sensitive: q.sensitive,
      })),
    };
  }

  public async register(req: Request, slug: string, who: RegistrantIdentity, input: RegisterInput): Promise<RegistrationSubmitResponse> {
    const { setup, ticket } = await this.resolveReady(req, slug);

    if (!ticket.isFree || !ticket.admissionItemId) {
      throw feeChanged();
    }
    await this.assertStillFree(req, setup, ticket);

    const answers = validateAnswers(setup.questions, input.answers ?? []);
    const firstName = who.firstName.trim().slice(0, REGISTRATION_MAX_NAME_LENGTH);
    const lastName = who.lastName.trim().slice(0, REGISTRATION_MAX_NAME_LENGTH);
    if (!firstName || !lastName) {
      throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'First and last name are required.');
    }

    const referenceId = buildReferenceId(input.tracking);

    const contact = await this.cvent.findOrCreateContact(req, { email: who.email, firstName, lastName });
    if (contact.status === 'unavailable') {
      throw couldNotRegister(req, 'contact', contact.reason);
    }

    // Idempotency (#6533): an attendee already registered for this event and contact is returned, never duplicated. referenceId
    // is attribution only (it changes with the campaign link), so it is not part of the lookup.
    const existing = await this.cvent.findAttendeeForContact(req, setup.cventEventId, contact.data);
    if (existing.status === 'unavailable') {
      throw couldNotRegister(req, 'lookup', existing.reason);
    }

    let attendeeId = existing.data?.id;
    let confirmationNumber = existing.data?.confirmationNumber ?? null;

    if (!attendeeId) {
      const created = await this.cvent.createAttendee(req, {
        eventId: setup.cventEventId,
        contactId: contact.data,
        admissionItemId: ticket.admissionItemId,
        registrationTypeId: ticket.registrationTypeId,
        pathId: ticket.pathId,
        answers,
        referenceId,
      });
      if (created.status === 'unavailable') {
        // The POST may have landed before it failed: one more look by referenceId before reporting failure.
        const again = await this.cvent.findAttendeeForContact(req, setup.cventEventId, contact.data);
        if (again.status === 'ok' && again.data) {
          attendeeId = again.data.id;
          confirmationNumber = again.data.confirmationNumber;
        } else {
          throw finishing(req, 'create', created.reason);
        }
      } else {
        attendeeId = created.data;
      }
    }

    if (!confirmationNumber) {
      const attendee = await this.cvent.getAttendee(req, attendeeId);
      if (attendee.status === 'unavailable' || !attendee.data.confirmationNumber) {
        throw finishing(req, 'confirmation', attendee.status === 'unavailable' ? attendee.reason : 'bad_response');
      }
      confirmationNumber = attendee.data.confirmationNumber;
    }

    logger.info(req, OPERATION, 'Native registration completed', { slug });
    return { confirmationNumber, attendeeId };
  }

  private async resolveReady(req: Request, slug: string): Promise<{ setup: RegistrationSetup; ticket: RegistrationTicket }> {
    const result = await this.setup.getSetup(req, slug);
    if (result.status === 'disabled') {
      throw new EventRegistrationError(404, 'NOT_NATIVE', 'Registration for this event is not available here.');
    }
    if (result.status === 'unavailable') {
      logger.warning(req, OPERATION, 'Registration setup unavailable', { slug, reason: result.reason });
      throw new EventRegistrationError(503, 'SETUP_UNAVAILABLE', 'Registration is temporarily unavailable. Please try again shortly.');
    }
    const ticket = result.setup.tickets.find((t) => t.registrationTypeCode.toLowerCase() === REGISTRATION_TICKET_CODE.toLowerCase());
    if (!ticket) {
      throw new EventRegistrationError(404, 'NOT_NATIVE', 'Registration for this event is not available here.');
    }
    return { setup: result.setup, ticket };
  }

  /** D4: re-read fee-items bypassing the 10-minute cache right before create; anything but exactly $0 refuses. */
  private async assertStillFree(req: Request, setup: RegistrationSetup, ticket: RegistrationTicket): Promise<void> {
    const fees = await this.cvent.getFeeItems(req, setup.cventEventId, { refresh: true });
    if (fees.status === 'unavailable') {
      throw couldNotRegister(req, 'fee_check', fees.reason);
    }
    const fee = ticket.admissionItemId ? pickFee(fees.data, ticket.admissionItemId) : null;
    if (!fee || fee.amount !== 0) {
      throw feeChanged();
    }
  }
}

function feeChanged(): EventRegistrationError {
  return new EventRegistrationError(409, 'FEE_NOT_FREE', 'Please finish on the event site.');
}

/** Failure before anything was written: nothing is in progress, so the copy says to try again. */
function couldNotRegister(req: Request, step: string, reason: string): EventRegistrationError {
  logger.warning(req, OPERATION, 'Cvent step failed before any write; registration not completed', { step, reason });
  return new EventRegistrationError(502, 'CVENT_FAILURE', "We couldn't complete your registration. Please try again in a moment.");
}

/** Failure after the attendee POST may have landed: the registration may exist, so the copy says it is being finished. */
function finishing(req: Request, step: string, reason: string): EventRegistrationError {
  logger.warning(req, OPERATION, 'Cvent step failed; registration not completed', { step, reason });
  return new EventRegistrationError(502, 'CVENT_FAILURE', "We're finishing your registration. Please try again in a moment.");
}

/** D7: LFX validates required answers, rejects unknown questions and choices, and bounds free text. */
export function validateAnswers(questions: RegistrationQuestion[], inputs: RegistrationAnswerInput[]): CventAttendeeAnswer[] {
  if (!Array.isArray(inputs)) {
    throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'Answers are invalid.');
  }
  const byId = new Map(questions.map((q) => [q.id.toLowerCase(), q]));
  const out = new Map<string, CventAttendeeAnswer>();

  for (const input of inputs) {
    const question = typeof input?.questionId === 'string' ? byId.get(input.questionId.toLowerCase()) : undefined;
    if (!question) {
      throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'Answers are invalid.');
    }
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    const choiceIds = Array.isArray(input.choiceIds) ? input.choiceIds.filter((id): id is string => typeof id === 'string') : [];
    if (text.length > REGISTRATION_MAX_TEXT_ANSWER_LENGTH) {
      throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'An answer is too long.');
    }
    if (choiceIds.length > 0) {
      const valid = new Set(question.choices.map((c) => c.id?.toLowerCase()).filter(Boolean));
      if (!choiceIds.every((id) => valid.has(id.toLowerCase()))) {
        throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'Answers are invalid.');
      }
    }
    if (!text && choiceIds.length === 0) {
      continue;
    }
    out.set(question.id.toLowerCase(), { questionId: question.id, ...(choiceIds.length ? { choiceIds } : { text }) });
  }

  for (const question of questions) {
    if (question.required && !out.has(question.id.toLowerCase())) {
      throw new EventRegistrationError(400, 'VALIDATION_ERROR', 'Please answer all required questions.');
    }
  }
  return [...out.values()];
}

/** Compact `key=value&key=value` of allow-listed tracking keys, at most CVENT_REFERENCE_ID_MAX_LENGTH characters; `lfx` when none. */
export function buildReferenceId(tracking: RegistrationTracking | undefined): string {
  const pairs: string[] = [];
  const entries = Object.entries(tracking ?? {}).filter(
    ([key]) => key.startsWith(REGISTRATION_TRACKING_UTM_PREFIX) || (REGISTRATION_TRACKING_KEYS as readonly string[]).includes(key)
  );
  entries.sort(([a], [b]) => a.localeCompare(b));
  for (const [key, rawValue] of entries) {
    if (!/^[a-z0-9_]{1,40}$/.test(key) || typeof rawValue !== 'string') {
      continue;
    }
    // Anything outside this set is dropped, so the value can never carry a quote into a Cvent filter.
    const value = rawValue.replace(/[^A-Za-z0-9._~-]/g, '').slice(0, 60);
    if (!value) {
      continue;
    }
    const next = [...pairs, `${key}=${value}`].join('&');
    if (next.length > CVENT_REFERENCE_ID_MAX_LENGTH) {
      continue;
    }
    pairs.push(`${key}=${value}`);
  }
  return pairs.length ? pairs.join('&') : 'lfx';
}
