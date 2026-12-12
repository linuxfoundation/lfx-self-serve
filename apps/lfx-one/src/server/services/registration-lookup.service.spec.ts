// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

// The real Cvent client pulls Angular through the shared utils barrel; every dependency is injected here.
vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => false, getJsonFlag: async () => ({}) }) },
}));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute: vi.fn() }) } }));

import { MicroserviceError } from '../errors';
import { CventRegistrationLookup } from './cvent-registration-lookup.service';
import { DevRegistrationLookup, EventServiceRegistrationLookup, getRegistrationLookup, UnconfiguredRegistrationLookup } from './registration-lookup.service';

describe('getRegistrationLookup', () => {
  it('defaults to the unconfigured lookup: no Cvent adapter, nothing served, every call unavailable', async () => {
    const lookup = getRegistrationLookup({});
    expect(lookup).toBeInstanceOf(UnconfiguredRegistrationLookup);
    expect(lookup).not.toBeInstanceOf(CventRegistrationLookup);
    expect(await lookup.canServe?.('evt')).toBe(false);
    await expect(lookup.findAcceptedRegistration('evt', 'jane@acme.example')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('selects the interim Cvent lookup only with WALLET_PASS_CVENT_INTERIM=1 outside production', async () => {
    const lookup = getRegistrationLookup({ WALLET_PASS_CVENT_INTERIM: '1', NODE_ENV: 'development' });
    expect(lookup).toBeInstanceOf(CventRegistrationLookup);
    // The flag and config are off in this spec, so even the interim lookup serves nothing.
    expect(await lookup.canServe?.('evt')).toBe(false);
    expect(getRegistrationLookup({ WALLET_PASS_CVENT_INTERIM: '1' })).toBeInstanceOf(CventRegistrationLookup);
  });

  it('constructs no Cvent adapter in production, whatever the env vars say', () => {
    for (const env of [
      { NODE_ENV: 'production' },
      { NODE_ENV: 'production', WALLET_PASS_CVENT_INTERIM: '1' },
      { NODE_ENV: 'production', WALLET_PASS_DEV_LOOKUP: '1' },
      { NODE_ENV: 'production', WALLET_PASS_CVENT_INTERIM: '1', WALLET_PASS_DEV_LOOKUP: '1' },
    ]) {
      const lookup = getRegistrationLookup(env);
      expect(lookup).toBeInstanceOf(UnconfiguredRegistrationLookup);
      expect(lookup).not.toBeInstanceOf(CventRegistrationLookup);
      expect(lookup).not.toBeInstanceOf(DevRegistrationLookup);
    }
  });

  it('the unconfigured lookup serves no event and the dev double serves any', async () => {
    expect(await new UnconfiguredRegistrationLookup().canServe()).toBe(false);
    expect(await new DevRegistrationLookup().canServe()).toBe(true);
  });

  it('the unconfigured lookup never fabricates a registration', async () => {
    await expect(new UnconfiguredRegistrationLookup().findAcceptedRegistration()).rejects.toMatchObject({ statusCode: 503 });
  });

  it('selects the event-service lookup, in production too, only when LFX_V2_EVENT_SERVICE is set', () => {
    expect(getRegistrationLookup({ LFX_V2_EVENT_SERVICE: 'https://lfx-api.dev.example' })).toBeInstanceOf(EventServiceRegistrationLookup);
    expect(getRegistrationLookup({ LFX_V2_EVENT_SERVICE: 'https://lfx-api.dev.example', NODE_ENV: 'production' })).toBeInstanceOf(
      EventServiceRegistrationLookup
    );
    expect(getRegistrationLookup({ LFX_V2_EVENT_SERVICE: '   ' })).toBeInstanceOf(UnconfiguredRegistrationLookup);
    expect(getRegistrationLookup({ LFX_V2_EVENT_SERVICE: '', NODE_ENV: 'production' })).toBeInstanceOf(UnconfiguredRegistrationLookup);
  });

  it('keeps one event-service instance so its cache survives requests', () => {
    const env = { LFX_V2_EVENT_SERVICE: 'https://lfx-api.dev.example' };
    expect(getRegistrationLookup(env)).toBe(getRegistrationLookup(env));
  });

  it('the local switches win over the event service outside production only', () => {
    const base = { LFX_V2_EVENT_SERVICE: 'https://lfx-api.dev.example' };
    expect(getRegistrationLookup({ ...base, WALLET_PASS_DEV_LOOKUP: '1' })).toBeInstanceOf(DevRegistrationLookup);
    expect(getRegistrationLookup({ ...base, WALLET_PASS_CVENT_INTERIM: '1' })).toBeInstanceOf(CventRegistrationLookup);
    for (const extra of [
      { WALLET_PASS_DEV_LOOKUP: '1' },
      { WALLET_PASS_CVENT_INTERIM: '1' },
      { WALLET_PASS_DEV_LOOKUP: '1', WALLET_PASS_CVENT_INTERIM: '1' },
    ]) {
      const lookup = getRegistrationLookup({ ...base, ...extra, NODE_ENV: 'production' });
      expect(lookup).toBeInstanceOf(EventServiceRegistrationLookup);
      expect(lookup).not.toBeInstanceOf(CventRegistrationLookup);
      expect(lookup).not.toBeInstanceOf(DevRegistrationLookup);
    }
  });

  it('uses the dev double only when asked and outside production', () => {
    expect(getRegistrationLookup({ WALLET_PASS_DEV_LOOKUP: '1', NODE_ENV: 'development' })).toBeInstanceOf(DevRegistrationLookup);
  });
});
