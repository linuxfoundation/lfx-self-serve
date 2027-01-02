// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, REQUEST_CONTEXT, signal, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route } from '@angular/router';
import { EVENT_REGISTRATION_FLAG } from '@lfx-one/shared/constants';
import { FeatureFlagService } from '@shared/services/feature-flag.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EVENT_REGISTER_LOOK_KEY, eventRegisterLookGuard } from './event-register-look.guard';

describe('eventRegisterLookGuard', () => {
  const flag = signal(true);
  let getBooleanFlag: ReturnType<typeof vi.fn>;
  const match = () => TestBed.runInInjectionContext(() => eventRegisterLookGuard({} as Route, [])) as Promise<boolean>;

  beforeEach(() => {
    flag.set(true);
    getBooleanFlag = vi.fn().mockReturnValue(flag);
    TestBed.configureTestingModule({
      providers: [
        { provide: FeatureFlagService, useValue: { getFlagOverride: () => undefined, providerReady: () => true, getBooleanFlag } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('follows the event-registration flag in the browser', async () => {
    expect(await match()).toBe(true);
    expect(getBooleanFlag).toHaveBeenCalledWith(EVENT_REGISTRATION_FLAG, false);
    flag.set(false);
    expect(await match()).toBe(false);
  });

  it.each([true, false])('decides on the server from the evaluated flag (%s) and hands it to the browser', async (enabled) => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    TestBed.overrideProvider(REQUEST_CONTEXT, { useValue: { flags: { eventRegisterLook: enabled } } });

    expect(await match()).toBe(enabled);
    expect(TestBed.inject(TransferState).get(EVENT_REGISTER_LOOK_KEY, null)).toBe(enabled);
  });

  it('keeps today’s page on the server when nothing was evaluated', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    expect(await match()).toBe(false);
  });
});
