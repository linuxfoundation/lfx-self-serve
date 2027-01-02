// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_SERVICE_REGISTRATION_SERVICE } from '@lfx-one/shared/constants';
import {
  ApiRequestOptions,
  EventCheckoutRequest,
  EventPaymentMetadata,
  EventServicePaidCompleteRequest,
  EventServicePaidHold,
  EventServicePaidHoldRequest,
  EventServicePaidResult,
  PaidRegistrationQuote,
  PaidRegistrationRegistrar,
  PaidRegistrationResult,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { generateM2MToken } from '../utils/m2m-token.util';
import { EventUidResolver } from './event-uid-resolver.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Paid registration in lfx-v2-event-service (#8131). The submission is held with the person's own token. Completing and discarding it use the
 * application's token: the caller is Stripe's webhook, which has no user, and the event service admits only this client there, trusting it to have
 * verified the payment. Nothing here logs answers, contact details or ids.
 */
export class EventServicePaidRegistrationService implements PaidRegistrationRegistrar {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveDetailed'> = new EventUidResolver(),
    private readonly token: (req: Request) => Promise<string> = generateM2MToken
  ) {}

  public async prepare(req: Request, slug: string, request: EventCheckoutRequest): Promise<PaidRegistrationQuote> {
    const resolution = await this.resolver.resolveDetailed(req, slug);
    if (resolution.kind !== 'found') {
      throw new ResourceNotFoundError('Event', slug, { operation: 'create_event_checkout' });
    }
    const eventUid = resolution.value.eventUid;
    const body: EventServicePaidHoldRequest = {
      draft_id: request.registrationDraftId,
      registration_type_id: request.registrationTypeId,
      admission_item_id: request.admissionItemId,
      form_revision: request.formRevision,
      answers: request.answers,
      ...(request.contact ? { contact: request.contact } : {}),
      ...(request.attribution ? { attribution: request.attribution } : {}),
    };
    const hold = await this.call<EventServicePaidHold>(req, `/events/${encodeURIComponent(eventUid)}/paid-registrations`, 'POST', body);
    return { eventUid, holdUid: hold.hold_uid, amountMinor: hold.amount_minor, currency: hold.currency, ticketName: hold.ticket_name };
  }

  public async register(
    req: Request,
    metadata: EventPaymentMetadata,
    payment: { paymentIntentId: string; amountMinor: number; currency: string }
  ): Promise<PaidRegistrationResult> {
    if (!metadata.holdUid || !metadata.eventUid) {
      // A payment taken before submissions were held: there is nothing to register from.
      return { outcome: 'attention', reason: 'no_held_submission' };
    }
    const body: EventServicePaidCompleteRequest = {
      event_uid: metadata.eventUid,
      principal: metadata.lfid,
      payment_intent_id: payment.paymentIntentId,
      amount_minor: payment.amountMinor,
      currency: payment.currency.toUpperCase(),
    };
    const result = await this.call<EventServicePaidResult>(
      req,
      `/paid-registrations/${encodeURIComponent(metadata.holdUid)}/complete`,
      'POST',
      body,
      await this.asApplication(req)
    );
    return {
      outcome: result.outcome,
      reason: result.reason,
      registrationUid: result.registration_uid,
      cventAttendeeId: result.cvent_attendee_id,
    };
  }

  public async discard(req: Request, holdUid: string): Promise<void> {
    await this.call<void>(req, `/paid-registrations/${encodeURIComponent(holdUid)}`, 'DELETE', undefined, await this.asApplication(req));
  }

  private async asApplication(req: Request): Promise<ApiRequestOptions> {
    return { bearerToken: await this.token(req) };
  }

  private call<T>(req: Request, path: string, method: 'POST' | 'DELETE', data?: unknown, options?: ApiRequestOptions): Promise<T> {
    return this.proxy.proxyRequest<T>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, method, undefined, data, undefined, options);
  }
}
