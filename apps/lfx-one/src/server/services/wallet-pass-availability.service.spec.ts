// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: vi.fn() } }));

import { WalletPassAvailability } from './wallet-pass-availability.service';

const req = {} as Request;

function build(enabled: boolean, list: unknown) {
  const flags = { isFlagEnabled: vi.fn(async () => enabled), getJsonFlag: vi.fn(async () => list) };
  return { availability: new WalletPassAvailability(flags as never), flags };
}

describe('WalletPassAvailability', () => {
  it('is true only when the boolean flag is on and the slug is in the list', async () => {
    const { availability } = build(true, ['test-summit', 'other']);
    const check = await availability.forSlugs(req);
    expect(check('test-summit')).toBe(true);
    expect(check('oss-asia-2026')).toBe(false);
    expect(await availability.isAvailable(req, 'other')).toBe(true);
  });

  it('is false for every slug when the boolean flag is off, without reading the list', async () => {
    const { availability, flags } = build(false, ['test-summit']);
    expect((await availability.forSlugs(req))('test-summit')).toBe(false);
    expect(flags.getJsonFlag).not.toHaveBeenCalled();
  });

  it.each([[null], ['not-an-array'], [{}], [[]], [[1, null]]])('fails closed when the list is %j', async (list) => {
    const { availability } = build(true, list);
    expect((await availability.forSlugs(req))('test-summit')).toBe(false);
  });

  it.each([[null], [undefined], [''], ['../x'], ['Test Summit']])('is false for the slug %j', async (slug) => {
    const { availability } = build(true, ['test-summit', '', '../x']);
    expect((await availability.forSlugs(req))(slug)).toBe(false);
  });

  it('evaluates each flag once per list, not once per event', async () => {
    const { availability, flags } = build(true, ['a']);
    const check = await availability.forSlugs(req);
    ['a', 'b', 'c'].forEach(check);
    expect(flags.isFlagEnabled).toHaveBeenCalledTimes(1);
    expect(flags.getJsonFlag).toHaveBeenCalledTimes(1);
  });
});
