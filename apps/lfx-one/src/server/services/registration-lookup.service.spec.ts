// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MicroserviceError } from '../errors';
import { DevRegistrationLookup, getRegistrationLookup, UnconfiguredRegistrationLookup } from './registration-lookup.service';

describe('getRegistrationLookup', () => {
  it('defaults to the unconfigured lookup, which fails as unavailable instead of faking a registration', async () => {
    const lookup = getRegistrationLookup({});
    expect(lookup).toBeInstanceOf(UnconfiguredRegistrationLookup);
    await expect(lookup.findAcceptedRegistration('evt', 'jane@acme.example')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('uses the dev double only when asked and outside production', () => {
    expect(getRegistrationLookup({ WALLET_PASS_DEV_LOOKUP: '1', NODE_ENV: 'development' })).toBeInstanceOf(DevRegistrationLookup);
    expect(getRegistrationLookup({ WALLET_PASS_DEV_LOOKUP: '1', NODE_ENV: 'production' })).toBeInstanceOf(UnconfiguredRegistrationLookup);
  });
});
