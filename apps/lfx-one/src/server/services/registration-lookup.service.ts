// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { RegistrationLookup, WalletPassRegistration } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors';
import { CventRegistrationLookup } from './cvent-registration-lookup.service';
import { EventServiceRegistrationLookup } from './event-service-registration-lookup.service';

/**
 * Used when no registration source is configured (`LFX_V2_EVENT_SERVICE` unset). It never fabricates a registration: every call fails as
 * unavailable (#6561 D6).
 */
export class UnconfiguredRegistrationLookup implements RegistrationLookup {
  /** Serves nothing, so no event offers a pass. */
  public async canServe(): Promise<boolean> {
    return false;
  }

  public async findAcceptedRegistration(): Promise<WalletPassRegistration | null> {
    throw new MicroserviceError('Registration lookup is not configured', 503, 'REGISTRATION_LOOKUP_UNAVAILABLE', {
      operation: 'wallet_pass_registration_lookup',
      service: 'registration_lookup',
      clientMessage: 'Wallet passes are temporarily unavailable. Please try again later.',
    });
  }
}

export { EventServiceRegistrationLookup };

/** Fixed registration for local development. Only `getRegistrationLookup` selects it, and never in production. */
export class DevRegistrationLookup implements RegistrationLookup {
  public async canServe(): Promise<boolean> {
    return true;
  }

  public async findAcceptedRegistration(slug: string, _verifiedEmail?: string, context?: { eventUid?: string }): Promise<WalletPassRegistration | null> {
    return {
      ...(context?.eventUid ? { eventUid: context.eventUid } : {}),
      confirmationNumber: 'DEV000TEST',
      attendeeName: 'Test Attendee',
      ticketName: 'General Admission',
      status: 'Accepted',
      eventName: `Dev Event (${slug})`,
      startDate: '2027-03-01T09:00:00.000Z',
      endDate: '2027-03-03T17:00:00.000Z',
      venue: 'Dev Venue, Test City',
    };
  }
}

let interimInstance: RegistrationLookup | null = null;
let eventServiceInstance: EventServiceRegistrationLookup | null = null;

/**
 * Selection:
 * - `LFX_V2_EVENT_SERVICE` set (no fallback URL): the event-service lookup. Kept as one instance so its short in-memory cache survives requests.
 * - otherwise `UnconfiguredRegistrationLookup` (no Cvent calls, no pass offered).
 * Outside production only, and only when set, these local switches take precedence:
 * - `WALLET_PASS_DEV_LOOKUP=1` selects the fixed dev double;
 * - `WALLET_PASS_CVENT_INTERIM=1` selects the INTERIM Cvent lookup (test event only, behind the testers flag; it reads Cvent with the write
 *   credential pair, so it must never be reachable in a deployed environment).
 * In production neither variable has any effect.
 */
export function getRegistrationLookup(env: NodeJS.ProcessEnv = process.env): RegistrationLookup {
  if (env['NODE_ENV'] !== 'production') {
    if (env['WALLET_PASS_DEV_LOOKUP'] === '1') {
      return new DevRegistrationLookup();
    }
    if (env['WALLET_PASS_CVENT_INTERIM'] === '1') {
      interimInstance ??= new CventRegistrationLookup(new UnconfiguredRegistrationLookup());
      return interimInstance;
    }
  }
  if ((env['LFX_V2_EVENT_SERVICE'] ?? '').trim() !== '') {
    eventServiceInstance ??= new EventServiceRegistrationLookup();
    return eventServiceInstance;
  }
  return new UnconfiguredRegistrationLookup();
}
