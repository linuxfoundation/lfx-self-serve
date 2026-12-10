// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { RegistrationLookup, WalletPassRegistration } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors';
import { CventRegistrationLookup } from './cvent-registration-lookup.service';

/**
 * Production default until the real source exists (events-service endpoint or the platform Postgres; owner: Nirav). It never fabricates a
 * registration: every call fails as unavailable (#6561 D6).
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

/**
 * The real source: the lfx-v2-event-service registration endpoint. Not wired yet, so it serves nothing and never fabricates a registration.
 * TODO: implement against lfx-v2-event-service #13 and #17 (https://github.com/linuxfoundation/lfx-v2-event-service/issues/13,
 * https://github.com/linuxfoundation/lfx-v2-event-service/issues/17), then make it the deployed default in `getRegistrationLookup`.
 */
export class EventServiceRegistrationLookup extends UnconfiguredRegistrationLookup {}

/** Fixed registration for local development. Only `getRegistrationLookup` selects it, and never in production. */
export class DevRegistrationLookup implements RegistrationLookup {
  public async canServe(): Promise<boolean> {
    return true;
  }

  public async findAcceptedRegistration(slug: string): Promise<WalletPassRegistration | null> {
    return {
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

/**
 * Deployed default: `UnconfiguredRegistrationLookup` (no Cvent calls, no pass offered). Outside production only:
 * - `WALLET_PASS_DEV_LOOKUP=1` selects the fixed dev double;
 * - `WALLET_PASS_CVENT_INTERIM=1` selects the INTERIM Cvent lookup (test event only, behind the testers flag; it reads Cvent with the write
 *   credential pair, so it must never be reachable in a deployed environment).
 * In production neither variable has any effect.
 */
export function getRegistrationLookup(env: NodeJS.ProcessEnv = process.env): RegistrationLookup {
  if (env['NODE_ENV'] === 'production') {
    return new UnconfiguredRegistrationLookup();
  }
  if (env['WALLET_PASS_DEV_LOOKUP'] === '1') {
    return new DevRegistrationLookup();
  }
  if (env['WALLET_PASS_CVENT_INTERIM'] === '1') {
    interimInstance ??= new CventRegistrationLookup(new UnconfiguredRegistrationLookup());
    return interimInstance;
  }
  return new UnconfiguredRegistrationLookup();
}
