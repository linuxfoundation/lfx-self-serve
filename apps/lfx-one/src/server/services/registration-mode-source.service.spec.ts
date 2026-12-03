// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./registration-setup.service', () => ({ RegistrationSetupService: class {} }));

import type { RegistrationSetupResult } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { SetupBackedRegistrationModeSource } from './registration-mode-source.service';

const status = async (result: unknown) =>
  new SetupBackedRegistrationModeSource({ getSetup: vi.fn(async () => result as RegistrationSetupResult) }).getNativeStatus({} as Request, 'e');
const ready = (...isFree: boolean[]) => ({ status: 'ready', setup: { tickets: isFree.map((f) => ({ isFree: f })) } });

describe('SetupBackedRegistrationModeSource', () => {
  it('maps disabled to off and unavailable to unavailable', async () => {
    expect(await status({ status: 'disabled', reason: 'feature_off' })).toBe('off');
    expect(await status({ status: 'unavailable', reason: 'network' })).toBe('unavailable');
  });
  it('native when every ticket is free, mixed when any is priced', async () => {
    expect(await status(ready(true, true))).toBe('native');
    expect(await status(ready(true, false))).toBe('mixed');
  });
});
