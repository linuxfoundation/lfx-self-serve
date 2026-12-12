// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ getJsonFlag: async () => ({}) }) } }));

import { EventUidResolver } from './event-uid-resolver.service';

function setup(config: unknown) {
  const getJsonFlag = vi.fn(async () => config);
  return { resolver: new EventUidResolver({ getJsonFlag } as never), getJsonFlag };
}

describe('EventUidResolver', () => {
  it('uses lfxEventId from the config entry keyed by the slug', async () => {
    const { resolver } = setup({ 'test-one-page-form-2027': { enabled: true, lfxEventId: 'lfmZSsBde09Nb7LMue' } });
    expect(await resolver.resolve(undefined, 'test-one-page-form-2027')).toEqual({ eventUid: 'lfmZSsBde09Nb7LMue' });
  });

  it('finds the config entry by its `slug` field when the flag key is something else', async () => {
    const { resolver } = setup({ someKey: { slug: 'the-slug', lfxEventId: 'evt_9' } });
    expect(await resolver.resolve(undefined, 'the-slug')).toEqual({ eventUid: 'evt_9' });
  });

  it('is null when there is no entry, no lfxEventId, or the config is not an object (no event_uid, fail closed)', async () => {
    expect(await setup({}).resolver.resolve(undefined, 'nope')).toBeNull();
    expect(await setup({ x: { enabled: true } }).resolver.resolve(undefined, 'x')).toBeNull();
    expect(await setup({ x: { lfxEventId: 'ok' } }).resolver.resolve(undefined, 'y')).toBeNull();
    expect(await setup(null).resolver.resolve(undefined, 'x')).toBeNull();
    expect(await setup([{ slug: 'x', lfxEventId: 'ok' }]).resolver.resolve(undefined, 'x')).toBeNull();
  });

  it('is null when the config id is malformed or a Gatewaze id, so such an id is never sent to the event service', async () => {
    expect(await setup({ x: { lfxEventId: '../etc' } }).resolver.resolve(undefined, 'x')).toBeNull();
    expect(await setup({ x: { lfxEventId: 'gatewaze_f5e7a4b6-7bc2' } }).resolver.resolve(undefined, 'x')).toBeNull();
    expect(await setup({ x: { lfxEventId: 42 } }).resolver.resolve(undefined, 'x')).toBeNull();
  });

  it('reads the config on every call, because the flag is targeted per user', async () => {
    const { resolver, getJsonFlag } = setup({ x: { lfxEventId: 'evt_1' } });
    await resolver.resolve(undefined, 'x');
    await resolver.resolve(undefined, 'x');
    expect(getJsonFlag).toHaveBeenCalledTimes(2);
  });

  it('rejects a value that is not a slug without reading the config', async () => {
    const { resolver, getJsonFlag } = setup({});
    expect(await resolver.resolve(undefined, "x'; DROP")).toBeNull();
    expect(await resolver.resolve(undefined, '../x')).toBeNull();
    expect(getJsonFlag).not.toHaveBeenCalled();
  });
});
