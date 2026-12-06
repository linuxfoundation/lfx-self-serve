// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

// The real Cvent client pulls Angular through the shared utils barrel; every dependency is injected here.
vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => false, getJsonFlag: async () => ({}) }) },
}));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));

import { MicroserviceError } from '../errors';
import { CventRegistrationLookup } from './cvent-registration-lookup.service';
import { DevRegistrationLookup, getRegistrationLookup, UnconfiguredRegistrationLookup } from './registration-lookup.service';

describe('getRegistrationLookup', () => {
  it('defaults to the interim Cvent lookup, which fails as unavailable for any event it does not serve', async () => {
    const lookup = getRegistrationLookup({});
    expect(lookup).toBeInstanceOf(CventRegistrationLookup);
    await expect(lookup.findAcceptedRegistration('evt', 'jane@acme.example')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('the unconfigured lookup serves no event, the dev double serves any, the interim one only the test event', async () => {
    expect(await new UnconfiguredRegistrationLookup().canServe()).toBe(false);
    expect(await new DevRegistrationLookup().canServe()).toBe(true);
    // The interim lookup's flag and config are off in this spec, so it serves nothing.
    expect(await getRegistrationLookup({}).canServe?.('evt')).toBe(false);
  });

  it('the unconfigured lookup never fabricates a registration', async () => {
    await expect(new UnconfiguredRegistrationLookup().findAcceptedRegistration()).rejects.toMatchObject({ statusCode: 503 });
  });

  it('uses the dev double only when asked and outside production', () => {
    expect(getRegistrationLookup({ WALLET_PASS_DEV_LOOKUP: '1', NODE_ENV: 'development' })).toBeInstanceOf(DevRegistrationLookup);
    expect(getRegistrationLookup({ WALLET_PASS_DEV_LOOKUP: '1', NODE_ENV: 'production' })).toBeInstanceOf(CventRegistrationLookup);
  });
});
