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
  const canServe = vi.fn<(slug: string, context?: unknown) => Promise<boolean>>(async (slug) => (served ?? []).includes(slug));
  const lookup = (served === null ? {} : { canServe }) as unknown as RegistrationLookup;
  return { availability: new WalletPassAvailability(flags, () => lookup), flags, canServe };
}

describe('WalletPassAvailability', () => {
  beforeEach(() => isImpersonating.mockReturnValue(false));

  it('is true only when the one flag is on and the lookup can serve the event', async () => {
    const { availability } = build(true, ['test-summit']);
    expect(await availability.availableFor(req, [{ slug: 'test-summit' }, { slug: 'oss-asia-2026' }])).toEqual([true, false]);
    expect(await availability.isAvailable(req, 'test-summit')).toBe(true);
    expect(await availability.isAvailable(req, 'oss-asia-2026')).toBe(false);
  });

  it('is false for every slug while staff are impersonating, without evaluating the flag or asking the lookup', async () => {
    isImpersonating.mockReturnValue(true);
    const { availability, flags, canServe } = build(true, ['test-summit']);
    expect(await availability.availableFor(req, [{ slug: 'test-summit' }])).toEqual([false]);
    expect(await availability.isAvailable(req, 'test-summit')).toBe(false);
    expect(flags.isFlagEnabled).not.toHaveBeenCalled();
    expect(canServe).not.toHaveBeenCalled();
  });

  it('is false for every slug when the flag is off, without asking the lookup', async () => {
    const { availability, canServe } = build(false, ['test-summit']);
    expect(await availability.availableFor(req, [{ slug: 'test-summit' }])).toEqual([false]);
    expect(canServe).not.toHaveBeenCalled();
  });

  it('is false when the lookup serves nothing, or has no canServe at all', async () => {
    expect(await build(true, []).availability.availableFor(req, [{ slug: 'test-summit' }])).toEqual([false]);
    expect(await build(true, null).availability.availableFor(req, [{ slug: 'test-summit' }])).toEqual([false]);
  });

  it('leaves out a slug whose check throws', async () => {
    const lookup = { canServe: vi.fn(async (slug: string) => (slug === 'bad' ? Promise.reject(new Error('boom')) : true)) } as unknown as RegistrationLookup;
    const availability = new WalletPassAvailability({ isFlagEnabled: async () => true }, () => lookup);
    expect(await availability.availableFor(req, [{ slug: 'good' }, { slug: 'bad' }])).toEqual([true, false]);
  });

  it.each([[null], [undefined], [''], ['../x'], ['Test Summit']])('is false for the slug %j, without asking the lookup', async (slug) => {
    const { availability, canServe } = build(true, ['test-summit', '', '../x']);
    expect(await availability.availableFor(req, [{ slug }])).toEqual([false]);
    expect(canServe).not.toHaveBeenCalled();
  });

  it('evaluates the flag once per list and asks once per distinct event', async () => {
    const { availability, flags, canServe } = build(true, ['a']);
    await availability.availableFor(req, [{ slug: 'a' }, { slug: 'b' }, { slug: 'a' }, { slug: 'c' }]);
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

  it('passes the usable registration-row EVENT_ID to the lookup, and answers per event even when two share a slug', async () => {
    const { availability, canServe } = build(true, ['sczbp3']);
    expect(
      await availability.availableFor(req, [
        { slug: 'sczbp3', eventId: 'lfpl7ZCH2OcerPMbRR' },
        { slug: 'sczbp3', eventId: 'lfOther000000000000' },
      ])
    ).toEqual([true, true]);
    expect(canServe).toHaveBeenCalledWith('sczbp3', { req, eventUid: 'lfpl7ZCH2OcerPMbRR' });
    expect(canServe).toHaveBeenCalledTimes(2);
  });

  it.each(['gatewaze_94c9863f-3127-4bf0-b86a-f69da18d9fc3', '../x', '', null, undefined])('never passes the row id %j to the lookup', async (eventId) => {
    const { availability, canServe } = build(true, ['agntcon-mcpcon-north-america']);
    expect(await availability.isAvailable(req, 'agntcon-mcpcon-north-america', eventId)).toBe(true);
    expect(canServe).toHaveBeenCalledWith('agntcon-mcpcon-north-america', { req });
  });
});
