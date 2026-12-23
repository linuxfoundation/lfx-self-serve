// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, REQUEST_CONTEXT, signal, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, UrlSegment } from '@angular/router';
import { GROUPS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { FeatureFlagService } from '@shared/services/feature-flag.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GROUP_PAGE_REDESIGN_KEY, groupPageRedesignGuard } from './group-page-redesign.guard';

describe('groupPageRedesignGuard', () => {
  let getFlagOverride: ReturnType<typeof vi.fn>;
  let providerReady: ReturnType<typeof signal<boolean>>;
  let flagValue: ReturnType<typeof signal<boolean>>;
  let getBooleanFlag: ReturnType<typeof vi.fn>;
  let waitForReady: ReturnType<typeof vi.fn>;

  const match = (id = 'group-1') =>
    TestBed.runInInjectionContext(() => groupPageRedesignGuard({ path: ':id' } as Route, [new UrlSegment(id, {})]) as Promise<boolean>);

  beforeEach(() => {
    getFlagOverride = vi.fn().mockReturnValue(undefined);
    providerReady = signal(true);
    flagValue = signal(true);
    getBooleanFlag = vi.fn().mockReturnValue(flagValue);
    waitForReady = vi.fn().mockImplementation(() => Promise.resolve(providerReady()));

    TestBed.configureTestingModule({
      providers: [
        { provide: FeatureFlagService, useValue: { getFlagOverride, providerReady: providerReady.asReadonly(), getBooleanFlag, waitForReady } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('matches with the flag on and leaves the legacy page with it off', async () => {
    expect(await match()).toBe(true);
    expect(getBooleanFlag).toHaveBeenCalledWith(GROUPS_REDESIGN_FLAG, false);

    flagValue.set(false);
    expect(await match()).toBe(false);
  });

  it('keeps the legacy page when the flag service never gets ready', async () => {
    providerReady.set(false);

    expect(await match()).toBe(false);
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  it('lets a local override decide without waiting', async () => {
    getFlagOverride.mockReturnValue(true);
    providerReady.set(false);

    expect(await match()).toBe(true);
    expect(waitForReady).not.toHaveBeenCalled();
  });

  it('decides on the server from the flags it evaluated and records the answer for the group', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    TestBed.overrideProvider(REQUEST_CONTEXT, { useValue: { flags: { groupsRedesign: true } } });

    expect(await match('group-9')).toBe(true);
    expect(TestBed.inject(TransferState).get(GROUP_PAGE_REDESIGN_KEY, null)).toEqual({ id: 'group-9', enabled: true });
    expect(getFlagOverride).not.toHaveBeenCalled();
  });

  it("follows the server's answer once for the same group, then asks the flag service", async () => {
    TestBed.inject(TransferState).set(GROUP_PAGE_REDESIGN_KEY, { id: 'group-1', enabled: false });

    expect(await match('group-1')).toBe(false);
    expect(getBooleanFlag).not.toHaveBeenCalled();
    expect(await match('group-1')).toBe(true);
  });

  it("ignores the server's answer for another group", async () => {
    TestBed.inject(TransferState).set(GROUP_PAGE_REDESIGN_KEY, { id: 'group-2', enabled: false });

    expect(await match('group-1')).toBe(true);
  });
});
