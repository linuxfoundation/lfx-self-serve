// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, UrlTree } from '@angular/router';
import { FeatureFlagService } from '@shared/services/feature-flag.service';
import { describe, expect, it, vi } from 'vitest';

import { marketingOsPilotEnabledGuard } from './marketing-os-pilot-enabled.guard';

describe('marketingOsPilotEnabledGuard', () => {
  it.each([
    { name: 'the server', platform: 'server', override: undefined, ready: false, flag: false, allowed: true },
    { name: 'the flag on', platform: 'browser', override: undefined, ready: true, flag: true, allowed: true },
    { name: 'the flag off', platform: 'browser', override: undefined, ready: true, flag: false, allowed: false },
    { name: 'a provider that never becomes ready', platform: 'browser', override: undefined, ready: false, flag: true, allowed: false },
    { name: 'a local override off', platform: 'browser', override: false, ready: true, flag: true, allowed: false },
  ])('returns $allowed for $name', async ({ platform, override, ready, flag, allowed }) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: platform },
        {
          provide: FeatureFlagService,
          useValue: {
            getFlagOverride: () => override,
            providerReady: () => ready,
            waitForReady: vi.fn().mockResolvedValue(ready),
            getBooleanFlag: () => signal(flag),
          },
        },
      ],
    });

    const result = await TestBed.runInInjectionContext(() => marketingOsPilotEnabledGuard({ path: 'marketing-os', data: { lens: 'foundation' } }, []));

    if (allowed) {
      expect(result).toBe(true);
    } else {
      expect(String(result as UrlTree)).toBe('/foundation/overview');
    }
  });
});
