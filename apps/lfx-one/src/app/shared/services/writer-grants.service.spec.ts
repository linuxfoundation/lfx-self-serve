// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { provideRouter, Router, Routes } from '@angular/router';
import { DEFER_WRITER_GRANTS_ROUTE_DATA_KEY } from '@lfx-one/shared/constants';
import { WriterSummary } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectService } from './project.service';
import { UserService } from './user.service';
import { WriterGrantsService } from './writer-grants.service';

@Component({ selector: 'lfx-writer-grants-stub', template: '' })
class StubComponent {}

const deferred = { [DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]: true };

// Mirrors the app: the top-level meeting pages opt out of the lookup (#6418), everything else is unflagged.
const testRoutes: Routes = [
  { path: '', component: StubComponent },
  { path: 'other', component: StubComponent },
  { path: 'meetings/not-found', component: StubComponent, data: deferred },
  { path: 'meetings/:id', component: StubComponent, data: deferred },
];

/**
 * Covers the auth gate added for LFXV2-3266: on an anonymous/public route (e.g. a `/meetings/:id`
 * invite page) there's no session, so `getWriterSummary`/`getProjects` would just 401. Both
 * signals default `false`, which is already the correct answer for that visitor, so the gate must
 * skip the calls entirely rather than let them fire and fail closed.
 */
describe('WriterGrantsService', () => {
  let getWriterSummary: ReturnType<typeof vi.fn>;
  let getProjects: ReturnType<typeof vi.fn>;
  let userService: UserService;
  let router: Router;

  /** Settles the router on `url`, then constructs the service and runs its `afterNextRender`. */
  async function startOn(url: string): Promise<WriterGrantsService> {
    await router.navigateByUrl(url);
    const service = TestBed.inject(WriterGrantsService);
    TestBed.inject(ApplicationRef).tick();
    return service;
  }

  beforeEach(() => {
    getWriterSummary = vi.fn().mockReturnValue(of({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary));
    getProjects = vi.fn().mockReturnValue(of([]));

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getWriterSummary, getProjects } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        provideRouter(testRoutes),
      ],
    });

    userService = TestBed.inject(UserService);
    router = TestBed.inject(Router);
  });

  it('skips both calls and leaves both signals false when unauthenticated', async () => {
    userService.authenticated.set(false);
    const service = await startOn('/');

    expect(getWriterSummary).not.toHaveBeenCalled();
    expect(getProjects).not.toHaveBeenCalled();
    expect(service.hasWriterFoundation()).toBe(false);
    expect(service.hasWriterProject()).toBe(false);
  });

  it('calls getWriterSummary and widens the signals when authenticated', async () => {
    userService.authenticated.set(true);
    getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: false } as WriterSummary));
    const service = await startOn('/');

    expect(getWriterSummary).toHaveBeenCalledTimes(1);
    expect(service.hasWriterFoundation()).toBe(true);
    expect(service.hasWriterProject()).toBe(false);
  });

  describe('summaryResolved', () => {
    afterEach(() => vi.useRealTimers());

    it('is resolved at once when there is no session', async () => {
      userService.authenticated.set(false);
      const service = await startOn('/');

      expect(service.summaryResolved()).toBe(true);
    });

    it('resolves when the fast path settles, without waiting for the deferred sweep', async () => {
      const summary = new Subject<WriterSummary>();
      getWriterSummary.mockReturnValue(summary);
      getProjects.mockReturnValue(new Subject<never[]>());
      userService.authenticated.set(true);
      const service = await startOn('/');
      // Faked only once the router has settled, so the sweep's floor timer is the one being driven.
      vi.useFakeTimers();
      expect(service.summaryResolved()).toBe(false);

      summary.next({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary);
      summary.complete();
      expect(service.summaryResolved()).toBe(true);

      // The sweep still runs afterwards (and is left in flight here) — it no longer gates resolution.
      vi.runAllTimers();
      expect(getProjects).toHaveBeenCalledTimes(1);
      expect(service.summaryResolved()).toBe(true);
    });
  });

  describe('lookupFailed', () => {
    it('flags a failed fast path apart from "no grants", and retrySummary clears it with the answer', async () => {
      getWriterSummary.mockReturnValue(of(null));
      userService.authenticated.set(true);
      const service = await startOn('/');
      expect(service.summaryResolved()).toBe(true);
      expect(service.lookupFailed()).toBe(true);

      getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: false } as WriterSummary));
      service.retrySummary().subscribe();

      expect(service.lookupFailed()).toBe(false);
      expect(service.hasWriterFoundation()).toBe(true);
    });

    it('shares one in-flight retry between concurrent callers', async () => {
      userService.authenticated.set(true);
      const service = await startOn('/');
      const pending = new Subject<WriterSummary | null>();
      getWriterSummary.mockReturnValue(pending);
      getWriterSummary.mockClear();

      service.retrySummary().subscribe();
      service.retrySummary().subscribe();
      expect(getWriterSummary).toHaveBeenCalledTimes(1);

      pending.next({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary);
      pending.complete();
      getWriterSummary.mockReturnValue(of(null));
      service.retrySummary().subscribe();
      expect(getWriterSummary).toHaveBeenCalledTimes(2);
    });
  });

  // #6418 (epic #6417): the meeting join and not-found pages never read the grants, so they must not pay for the scan.
  describe('route opt-out', () => {
    afterEach(() => vi.useRealTimers());

    it.each(['/meetings/abc', '/meetings/not-found'])('starts neither call on the flagged route %s', async (url) => {
      userService.authenticated.set(true);
      const service = await startOn(url);

      expect(getWriterSummary).not.toHaveBeenCalled();
      expect(getProjects).not.toHaveBeenCalled();
      expect(service.summaryResolved()).toBe(false);
    });

    it('starts the fast path and then the sweep on the first navigation to an unflagged route', async () => {
      const summary = new Subject<WriterSummary>();
      getWriterSummary.mockReturnValue(summary);
      userService.authenticated.set(true);
      const service = await startOn('/meetings/abc');

      await router.navigateByUrl('/');
      expect(getWriterSummary).toHaveBeenCalledTimes(1);

      vi.useFakeTimers();
      summary.next({ hasWriterFoundation: false, hasWriterProject: true } as WriterSummary);
      summary.complete();
      expect(service.summaryResolved()).toBe(true);
      expect(service.hasWriterProject()).toBe(true);

      vi.runAllTimers();
      expect(getProjects).toHaveBeenCalledTimes(1);
    });

    it('waits for initial navigation that is still in flight at first render', async () => {
      userService.authenticated.set(true);
      TestBed.inject(WriterGrantsService);
      TestBed.inject(ApplicationRef).tick();
      expect(getWriterSummary).not.toHaveBeenCalled();

      await router.navigateByUrl('/');
      expect(getWriterSummary).toHaveBeenCalledTimes(1);
    });

    it('stays deferred while moving between flagged routes', async () => {
      userService.authenticated.set(true);
      await startOn('/meetings/abc');

      await router.navigateByUrl('/meetings/not-found');
      await router.navigateByUrl('/meetings/def');

      expect(getWriterSummary).not.toHaveBeenCalled();
      expect(getProjects).not.toHaveBeenCalled();
    });

    it('starts at most once across later navigations', async () => {
      userService.authenticated.set(true);
      await startOn('/meetings/abc');

      await router.navigateByUrl('/');
      await router.navigateByUrl('/meetings/def');
      await router.navigateByUrl('/other');

      expect(getWriterSummary).toHaveBeenCalledTimes(1);
    });

    it('starts at once on an unflagged route and not again after visiting a flagged one', async () => {
      userService.authenticated.set(true);
      await startOn('/other');
      expect(getWriterSummary).toHaveBeenCalledTimes(1);

      await router.navigateByUrl('/meetings/abc');
      await router.navigateByUrl('/');

      expect(getWriterSummary).toHaveBeenCalledTimes(1);
    });

    it('still skips both calls and resolves at once without a session on a flagged route', async () => {
      userService.authenticated.set(false);
      const service = await startOn('/meetings/abc');

      await router.navigateByUrl('/');

      expect(getWriterSummary).not.toHaveBeenCalled();
      expect(getProjects).not.toHaveBeenCalled();
      expect(service.summaryResolved()).toBe(true);
    });
  });
});
