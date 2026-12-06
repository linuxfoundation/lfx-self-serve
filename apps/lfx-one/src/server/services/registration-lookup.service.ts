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

let instance: RegistrationLookup | null = null;

/**
 * `WALLET_PASS_DEV_LOOKUP=1` selects the dev double outside production only. Otherwise the INTERIM Cvent lookup, which serves the Cvent test event
 * behind the testers flag and hands every other event to the unavailable lookup.
 */
export function getRegistrationLookup(env: NodeJS.ProcessEnv = process.env): RegistrationLookup {
  if (env['WALLET_PASS_DEV_LOOKUP'] === '1' && env['NODE_ENV'] !== 'production') {
    return new DevRegistrationLookup();
  }
  instance ??= new CventRegistrationLookup(new UnconfiguredRegistrationLookup());
  return instance;
}
