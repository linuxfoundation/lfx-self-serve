// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router } from '@angular/router';
import { MARKETING_OS_NATIVE_FLAG } from '@lfx-one/shared/constants';
import { FeatureFlagService } from '@shared/services/feature-flag.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { marketingOsEnabledGuard } from './marketing-os-enabled.guard';

describe('marketingOsEnabledGuard', () => {
  const denied = { denied: true };
  const providerReady = signal(true);
  const getFlagOverride = vi.fn();
  const getBooleanFlag = vi.fn();
  const waitForReady = vi.fn();
  const createUrlTree = vi.fn();

  const run = (lens: 'project' | 'foundation' = 'project') => {
    const route: Route = { path: `${lens}/marketing-os`, data: { lens } };
    return TestBed.runInInjectionContext(() => marketingOsEnabledGuard(route, []));
  };

  beforeEach(() => {
    vi.resetAllMocks();
    providerReady.set(true);
    getBooleanFlag.mockReturnValue(signal(false));
    createUrlTree.mockReturnValue(denied);
    TestBed.configureTestingModule({
      providers: [
        { provide: FeatureFlagService, useValue: { getFlagOverride, getBooleanFlag, waitForReady, providerReady } },
        { provide: Router, useValue: { url: '/', parseUrl: () => ({ queryParams: {} }), createUrlTree, getCurrentNavigation: () => null } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('leaves the decision to the browser during SSR', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    expect(await run()).toBe(true);
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  it.each(['project', 'foundation'] as const)('sends a %s visitor to the overview when the flag is off', async (lens) => {
    expect(await run(lens)).toBe(denied);
    expect(getBooleanFlag).toHaveBeenCalledWith(MARKETING_OS_NATIVE_FLAG, false);
    expect(createUrlTree).toHaveBeenCalledWith([`/${lens}/overview`], expect.anything());
  });

  it('opens the page when the flag is on', async () => {
    getBooleanFlag.mockReturnValue(signal(true));
    expect(await run()).toBe(true);
  });

  it('lets a local override decide without waiting', async () => {
    providerReady.set(false);
    getFlagOverride.mockReturnValue(true);
    expect(await run()).toBe(true);
    getFlagOverride.mockReturnValue(false);
    expect(await run()).toBe(denied);
    expect(waitForReady).not.toHaveBeenCalled();
  });

  it('fails closed when the flags never arrive', async () => {
    providerReady.set(false);
    waitForReady.mockResolvedValue(false);
    getBooleanFlag.mockReturnValue(signal(true));
    expect(await run()).toBe(denied);
  });
});
