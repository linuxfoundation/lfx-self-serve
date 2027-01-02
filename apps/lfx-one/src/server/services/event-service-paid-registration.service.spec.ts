// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./event-uid-resolver.service', () => ({ EventUidResolver: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: vi.fn() }));

import type { EventCheckoutRequest, EventPaymentMetadata } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { EventServicePaidRegistrationService } from './event-service-paid-registration.service';

const req = {} as Request;
const request: EventCheckoutRequest = {
  registrationTypeId: 'rt-1',
  registrationDraftId: 'draft-12345678',
  admissionItemId: 'item-1',
  formRevision: 'rev-1',
  answers: [],
};
const metadata = { eventUid: 'event-uid-1', holdUid: 'hold-1', lfid: 'jdoe' } as EventPaymentMetadata;
const payment = { paymentIntentId: 'pi_1', amountMinor: 25000, currency: 'usd' };

const make = (answer: unknown) => {
  const proxyRequest = vi.fn(async () => answer);
  const service = new EventServicePaidRegistrationService(
    { proxyRequest } as never,
    { resolveDetailed: async () => ({ kind: 'found', value: { eventUid: 'event-uid-1' } }) } as never,
    async () => 'application-token'
  );
  return { service, proxyRequest };
};

describe('EventServicePaidRegistrationService', () => {
  it('holds the submission with the person own token', async () => {
    const { service, proxyRequest } = make({ hold_uid: 'hold-1', amount_minor: 25000, currency: 'USD', ticket_name: 'General' });
    await expect(service.prepare(req, 'evt-2027', request)).resolves.toMatchObject({ holdUid: 'hold-1', amountMinor: 25000, eventUid: 'event-uid-1' });
    expect(proxyRequest.mock.calls[0]).toEqual([
      req,
      'LFX_V2_EVENT_SERVICE',
      '/events/event-uid-1/paid-registrations',
      'POST',
      undefined,
      expect.objectContaining({ draft_id: 'draft-12345678', form_revision: 'rev-1' }),
      undefined,
      undefined,
    ]);
  });

  it('completes with the application token, naming the payer and the amount paid', async () => {
    const { service, proxyRequest } = make({ outcome: 'registered', registration_uid: 'reg-1', cvent_attendee_id: 'att-1' });
    await expect(service.register(req, metadata, payment)).resolves.toMatchObject({
      outcome: 'registered',
      registrationUid: 'reg-1',
      cventAttendeeId: 'att-1',
    });
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_EVENT_SERVICE',
      '/paid-registrations/hold-1/complete',
      'POST',
      undefined,
      { event_uid: 'event-uid-1', principal: 'jdoe', payment_intent_id: 'pi_1', amount_minor: 25000, currency: 'USD' },
      undefined,
      { bearerToken: 'application-token' }
    );
  });

  it('leaves a payment with no held submission to an operator', async () => {
    const { service, proxyRequest } = make({});
    await expect(service.register(req, { ...metadata, holdUid: undefined }, payment)).resolves.toMatchObject({ outcome: 'attention' });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('discards with the application token', async () => {
    const { service, proxyRequest } = make(undefined);
    await service.discard(req, 'hold-1');
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/paid-registrations/hold-1', 'DELETE', undefined, undefined, undefined, {
      bearerToken: 'application-token',
    });
  });
});
