// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { syncOrgEventsStatusWithUrl } from './org-events-filters-url.util';

// The real router, not a stub: the status picker and ?status= must follow each other in both directions, through query-only navigations.
async function setUp(url: string) {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const status = signal<string | null>(null);
  TestBed.runInInjectionContext(() => syncOrgEventsStatusWithUrl(status, TestBed.inject(ActivatedRoute), router));
  return { router, status };
}

describe('syncOrgEventsStatusWithUrl', () => {
  it('writes a picked status to the address, keeps the other params, and drops it at the default', async () => {
    const { router, status } = await setUp('/events?tab=past');

    status.set('registered');
    TestBed.tick();
    await vi.waitFor(() => expect(router.url).toBe('/events?tab=past&status=registered'));

    status.set(null);
    TestBed.tick();
    await vi.waitFor(() => expect(router.url).toBe('/events?tab=past'));
  });

  it('follows a query-only navigation, and ignores an invalid value', async () => {
    const { router, status } = await setUp('/events?tab=past');

    await router.navigateByUrl('/events?tab=past&status=speaker-accepted');
    await vi.waitFor(() => expect(status()).toBe('speaker-accepted'));

    await router.navigateByUrl('/events?tab=past&status=bogus');
    await vi.waitFor(() => expect(status()).toBeNull());
  });

  it('clears the status alongside another filter in one navigation, and keeps the tab', async () => {
    const { router, status } = await setUp('/events?tab=past&status=registered&foundation=abc');
    await vi.waitFor(() => expect(status()).toBe('registered'));

    await router.navigate([], { queryParams: { status: null, foundation: null }, queryParamsHandling: 'merge' });
    await vi.waitFor(() => expect(status()).toBeNull());

    expect(router.url).toBe('/events?tab=past');
  });
});
