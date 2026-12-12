// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { RegistrationLookup } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: vi.fn() } }));
const { isImpersonating } = vi.hoisted(() => ({ isImpersonating: vi.fn<(req: unknown) => boolean>(() => false) }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating }));
vi.mock('./registration-lookup.service', () => ({ getRegistrationLookup: vi.fn() }));

import { WalletPassAvailability } from './wallet-pass-availability.service';

const req = {} as Request;

function build(enabled: boolean, served: string[] | null) {
  const flags = { isFlagEnabled: vi.fn(async () => enabled) };
  const canServe = vi.fn(async (slug: string) => (served ?? []).includes(slug));
  const lookup = (served === null ? {} : { canServe }) as unknown as RegistrationLookup;
  return { availability: new WalletPassAvailability(flags, () => lookup), flags, canServe };
}

describe('WalletPassAvailability', () => {
  beforeEach(() => isImpersonating.mockReturnValue(false));

  it('is true only when the one flag is on and the lookup can serve the event', async () => {
    const { availability } = build(true, ['test-summit']);
    expect([...(await availability.availableSlugs(req, ['test-summit', 'oss-asia-2026']))]).toEqual(['test-summit']);
    expect(await availability.isAvailable(req, 'test-summit')).toBe(true);
    expect(await availability.isAvailable(req, 'oss-asia-2026')).toBe(false);
  });

  it('passes a usable row event id to the lookup, drops an unusable one, and still honors the flag and impersonation', async () => {
    const { availability, canServe, flags } = build(true, ['test-summit']);
    expect(await availability.isAvailable(req, 'test-summit', 'evt_123')).toBe(true);
    expect(canServe).toHaveBeenLastCalledWith('test-summit', { req, eventUid: 'evt_123' });
    expect(await availability.isAvailable(req, 'test-summit', 'gatewaze_42')).toBe(true);
    expect(canServe).toHaveBeenLastCalledWith('test-summit', { req });

    flags.isFlagEnabled.mockResolvedValue(false);
    canServe.mockClear();
    expect(await availability.isAvailable(req, 'test-summit', 'evt_123')).toBe(false);
    isImpersonating.mockReturnValue(true);
    flags.isFlagEnabled.mockResolvedValue(true);
    expect(await availability.isAvailable(req, 'test-summit', 'evt_123')).toBe(false);
    expect(canServe).not.toHaveBeenCalled();
  });

  it('is false for every slug while staff are impersonating, without evaluating the flag or asking the lookup', async () => {
    isImpersonating.mockReturnValue(true);
    const { availability, flags, canServe } = build(true, ['test-summit']);
    expect((await availability.availableSlugs(req, ['test-summit'])).size).toBe(0);
    expect(await availability.isAvailable(req, 'test-summit')).toBe(false);
    expect(flags.isFlagEnabled).not.toHaveBeenCalled();
    expect(canServe).not.toHaveBeenCalled();
  });

  it('is false for every slug when the flag is off, without asking the lookup', async () => {
    const { availability, canServe } = build(false, ['test-summit']);
    expect((await availability.availableSlugs(req, ['test-summit'])).size).toBe(0);
    expect(canServe).not.toHaveBeenCalled();
  });

  it('is false when the lookup serves nothing, or has no canServe at all', async () => {
    expect((await build(true, []).availability.availableSlugs(req, ['test-summit'])).size).toBe(0);
    expect((await build(true, null).availability.availableSlugs(req, ['test-summit'])).size).toBe(0);
  });

  it('leaves out a slug whose check throws', async () => {
    const lookup = { canServe: vi.fn(async (slug: string) => (slug === 'bad' ? Promise.reject(new Error('boom')) : true)) } as unknown as RegistrationLookup;
    const availability = new WalletPassAvailability({ isFlagEnabled: async () => true }, () => lookup);
    expect([...(await availability.availableSlugs(req, ['good', 'bad']))]).toEqual(['good']);
  });

  it.each([[null], [undefined], [''], ['../x'], ['Test Summit']])('is false for the slug %j, without asking the lookup', async (slug) => {
    const { availability, canServe } = build(true, ['test-summit', '', '../x']);
    expect((await availability.availableSlugs(req, [slug])).size).toBe(0);
    expect(canServe).not.toHaveBeenCalled();
  });

  it('evaluates the flag once per list and asks once per distinct slug', async () => {
    const { availability, flags, canServe } = build(true, ['a']);
    await availability.availableSlugs(req, ['a', 'b', 'a', 'c']);
    expect(flags.isFlagEnabled).toHaveBeenCalledTimes(1);
    expect(canServe).toHaveBeenCalledTimes(3);
  });

  it('resolves the lookup on every call, not at construction', async () => {
    const resolve = vi.fn(() => ({ canServe: async () => true }) as unknown as RegistrationLookup);
    const availability = new WalletPassAvailability({ isFlagEnabled: async () => true }, resolve);
    expect(resolve).not.toHaveBeenCalled();
    await availability.isAvailable(req, 'a');
    await availability.isAvailable(req, 'a');
    expect(resolve).toHaveBeenCalledTimes(2);
  });
});
