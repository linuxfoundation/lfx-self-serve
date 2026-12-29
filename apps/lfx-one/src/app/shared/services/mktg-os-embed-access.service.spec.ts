// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID, signal, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, Routes, UrlSegment } from '@angular/router';
import { DEFAULT_RUNTIME_CONFIG, RUNTIME_CONFIG_KEY } from '@app/shared/providers/runtime-config.provider';
import { MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS, MKTG_OS_EMBED_ROUTE_DATA_KEY } from '@lfx-one/shared/constants';
import type { MktgOsEmbedAccessResponse } from '@lfx-one/shared/interfaces';
import { mktgOsEmbedEnabledGuard } from '@shared/guards/mktg-os-embed-enabled.guard';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MktgOsEmbedAccessService } from '@services/mktg-os-embed-access.service';
import { ProjectContextService } from '@services/project-context.service';
import { firstValueFrom, isObservable, Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://aaif.marketing.example.org';
const ACCESS_URL = '/api/mktg-os-embed/access';
const SUB_PROJECT_ANSWER: MktgOsEmbedAccessResponse = { member: true, reachable: true, org: 'aaif', origin: ORIGIN };
const NO_INSTANCE: MktgOsEmbedAccessResponse = { member: false, reachable: true, org: null, origin: null };
const UNREACHABLE: MktgOsEmbedAccessResponse = { member: false, reachable: false, org: 'aaif', origin: ORIGIN };
const FAIL = { status: 503, statusText: 'Unavailable' };

/** The Marketing OS address, drawn by the framed app when the guard matches and by the built-in kit when it does not. */
const MARKETING_ROUTES: Routes = [
  { path: 'project/mktg-os-agents', canMatch: [mktgOsEmbedEnabledGuard], data: { [MKTG_OS_EMBED_ROUTE_DATA_KEY]: true, page: 'framed' }, children: [] },
  { path: 'project/mktg-os-agents', data: { page: 'kit' }, children: [] },
  { path: '**', data: { page: 'other' }, children: [] },
];

describe('MktgOsEmbedAccessService', () => {
  const menuContext = signal<{ slug: string } | null>(null);
  const activeContext = signal<{ slug: string } | null>(null);
  const enabled = signal(true);
  let http: HttpTestingController;

  /** Boot the service with `instances` as the deployment's runtime config. */
  function boot(instances: Record<string, string> = { aaif: ORIGIN }): MktgOsEmbedAccessService {
    TestBed.inject(TransferState).set(RUNTIME_CONFIG_KEY, { ...DEFAULT_RUNTIME_CONFIG, mktgOsEmbedConfigured: Object.keys(instances).length > 0 });
    const service = TestBed.inject(MktgOsEmbedAccessService);
    TestBed.tick();
    return service;
  }

  /** Every `/access` request still open, by the project it asks about. */
  function openRequests(): string[] {
    return http
      .match((request) => request.url === ACCESS_URL)
      .map((request) => {
        const project = request.request.params.get('project') ?? '';
        request.flush(SUB_PROJECT_ANSWER);
        return project;
      });
  }

  /** A fresh test module, rendering on `platform` (`browser` unless a case says otherwise). */
  function configure(platform: 'browser' | 'server' = 'browser'): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: platform },
        { provide: ProjectContextService, useValue: { menuContext, activeContext } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => enabled } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  }

  beforeEach(() => {
    menuContext.set(null);
    activeContext.set(null);
    enabled.set(true);
    configure();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('keeps the dashboard HTTP deadline separate from member search', async () => {
    const service = boot();
    vi.useFakeTimers();
    const actor = { username: 'demo', project: 'tlf' } as const;
    const endpoint = '/api/mktg-os-embed/members';
    const search = firstValueFrom(service.searchMembers({ ...actor, type: 'lfx-member-search', searchName: 'Sample' }, ORIGIN));
    const lookup = http.expectOne(endpoint);
    const dashboard = firstValueFrom(service.memberSummary({ ...actor, type: 'lfx-member-summary', challenge: 'fixture', days: 30 }, ORIGIN));
    const report = http.expectOne(endpoint);
    vi.advanceTimersByTime(24_999);
    expect(lookup.cancelled).toBe(false);
    vi.advanceTimersByTime(1);
    expect(lookup.cancelled).toBe(true);
    await expect(search).resolves.toEqual({ ok: false });
    vi.advanceTimersByTime(4_999);
    expect(report.cancelled).toBe(false);
    vi.advanceTimersByTime(1);
    expect(report.cancelled).toBe(true);
    await expect(dashboard).resolves.toEqual({ ok: false });
  });

  /** Every `/access` request still open for `project`. */
  function requestsFor(project: string) {
    return http.match((req) => req.url === ACCESS_URL && req.params.get('project') === project);
  }

  /** The one `/access` request for `project`, once a navigation in progress has made it. */
  function nextRequest(project: string) {
    return vi.waitFor(() => http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === project));
  }

  /** Which Marketing OS page the router drew last. */
  function pageOnScreen(): unknown {
    return TestBed.inject(Router).routerState.snapshot.root.firstChild?.data['page'];
  }

  it('never asks when the deployment lists no instance, and answers no instance for every project', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot({});

    expect(service.menuAccess()).toEqual(NO_INSTANCE);
    expect(service.originFor('aaif-labs')).toBe('');
    http.expectNone(ACCESS_URL);
  });

  it("asks the server for the menu project and holds nothing until it answers, then the foundation's instance", () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();

    const request = http.expectOne((req) => req.url === ACCESS_URL);
    expect(request.request.params.get('project')).toBe('aaif-labs');
    expect(service.menuAccess()).toBeNull();
    expect(service.originFor('aaif-labs')).toBe('');

    request.flush(SUB_PROJECT_ANSWER);
    expect(service.menuAccess()).toEqual(SUB_PROJECT_ANSWER);
    expect(service.originFor('aaif-labs')).toBe(ORIGIN);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a member that is not exactly true', { member: 'true', org: 'aaif', origin: ORIGIN }],
    ['no member field', { org: 'aaif', origin: ORIGIN }],
    ['the old role answer', { role: 'admin', org: 'aaif', origin: ORIGIN }],
  ])('reads %s as not a member, still naming the instance', (_what, body) => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();

    http.expectOne((req) => req.url === ACCESS_URL).flush(body);
    expect(service.menuAccess()).toEqual({ member: false, reachable: true, org: 'aaif', origin: ORIGIN });
    expect(service.originFor('aaif-labs')).toBe(ORIGIN);
  });

  it('asks once when the menu and the page are on the same project', () => {
    menuContext.set({ slug: 'aaif-labs' });
    activeContext.set({ slug: 'aaif-labs' });
    boot();

    expect(openRequests()).toEqual(['aaif-labs']);
  });

  it('asks nothing while the Marketing OS flag is off, and asks once it turns on', () => {
    enabled.set(false);
    menuContext.set({ slug: 'aaif-labs' });
    boot();
    http.expectNone(ACCESS_URL);

    enabled.set(true);
    TestBed.tick();
    expect(openRequests()).toEqual(['aaif-labs']);
  });

  it('keeps no answer when the server fails: nothing is framed, and the menu gets the built-in kit', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();

    http.expectOne((req) => req.url === ACCESS_URL).flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
    expect(service.answerFor('aaif-labs')).toBeNull();
    expect(service.originFor('aaif-labs')).toBe('');
    expect(service.menuAccess()).toEqual(NO_INSTANCE);
  });

  it('treats a request that takes too long as a failed one', () => {
    vi.useFakeTimers();
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();

    const request = http.expectOne((req) => req.url === ACCESS_URL);
    expect(service.menuAccess()).toBeNull();
    vi.advanceTimersByTime(MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS);

    expect(request.cancelled).toBe(true);
    expect(service.originFor('aaif-labs')).toBe('');
    expect(service.menuAccess()).toEqual(NO_INSTANCE);
  });

  it('asks again at the next navigation after a failure, and the answer replaces the built-in kit', async () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    const router = TestBed.inject(Router);
    router.resetConfig(MARKETING_ROUTES);
    http.expectOne((req) => req.url === ACCESS_URL).flush({}, FAIL);

    const navigated = router.navigateByUrl('/somewhere');
    (await nextRequest('aaif-labs')).flush(SUB_PROJECT_ANSWER);
    await navigated;
    expect(service.menuAccess()).toEqual(SUB_PROJECT_ANSWER);

    // Answered now, so a further navigation asks nothing.
    await router.navigateByUrl('/elsewhere');
    http.expectNone(ACCESS_URL);
  });

  it('asks again on `refresh` even after an answer, keeping that answer until the new one lands', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    openRequests();

    service.refresh('aaif-labs').subscribe();
    const request = http.expectOne((req) => req.url === ACCESS_URL);
    expect(service.menuAccess()).toEqual(SUB_PROJECT_ANSWER);
    request.flush(NO_INSTANCE);
    expect(service.menuAccess()).toEqual(NO_INSTANCE);
  });

  it('reads `reachable: false` as an instance that could not be asked: never a member, still naming the instance', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();

    http.expectOne((req) => req.url === ACCESS_URL).flush({ member: true, reachable: false, org: 'aaif', origin: ORIGIN });
    expect(service.menuAccess()).toEqual(UNREACHABLE);
    expect(service.originFor('aaif-labs')).toBe(ORIGIN);
  });

  it('does not keep an unreachable answer: the next navigation and `access` ask again, until the instance answers', async () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    const router = TestBed.inject(Router);
    router.resetConfig(MARKETING_ROUTES);
    http.expectOne((req) => req.url === ACCESS_URL).flush(UNREACHABLE);

    const navigated = router.navigateByUrl('/somewhere');
    (await nextRequest('aaif-labs')).flush(UNREACHABLE);
    await navigated;
    expect(service.menuAccess()).toEqual(UNREACHABLE);

    const asked = firstValueFrom(service.access('aaif-labs'));
    http.expectOne((req) => req.url === ACCESS_URL).flush(SUB_PROJECT_ANSWER);
    await expect(asked).resolves.toEqual(SUB_PROJECT_ANSWER);

    // Reachable now, so neither a navigation nor `access` asks again.
    await router.navigateByUrl('/elsewhere');
    await expect(firstValueFrom(service.access('aaif-labs'))).resolves.toEqual(SUB_PROJECT_ANSWER);
    http.expectNone(ACCESS_URL);
  });

  it('starts a fresh check after refusal without sharing a plain request in flight', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    const plain = http.expectOne((req) => req.url === ACCESS_URL);

    service.refresh('aaif-labs', true).subscribe();
    const live = http.expectOne((req) => req.url === ACCESS_URL);
    expect(live.request.params.get('project')).toBe('aaif-labs');

    plain.flush(SUB_PROJECT_ANSWER);
    live.flush({ member: false, reachable: true, org: 'aaif', origin: ORIGIN });
    expect(service.menuAccess()).toEqual({ member: false, reachable: true, org: 'aaif', origin: ORIGIN });
  });

  describe('keeping the page matching a project changed in place', () => {
    /** Open Marketing OS for `aaif-labs` (the framed app), then switch to `kubernetes` without a navigation. */
    async function framedThenSwitched(): Promise<Router> {
      activeContext.set({ slug: 'aaif-labs' });
      boot();
      const router = TestBed.inject(Router);
      router.resetConfig(MARKETING_ROUTES);
      const opened = router.navigateByUrl('/project/mktg-os-agents?project=aaif-labs');
      requestsFor('aaif-labs').forEach((request) => request.flush(SUB_PROJECT_ANSWER));
      await opened;
      expect(pageOnScreen()).toBe('framed');

      activeContext.set({ slug: 'kubernetes' });
      TestBed.tick();
      return router;
    }

    it("waits for the server's answer for the new project before matching the page again", async () => {
      const router = await framedThenSwitched();
      const navigate = vi.spyOn(router, 'navigate');

      // Asked, not answered: the framed page stays and nothing is navigated on a guess.
      const pending = requestsFor('kubernetes');
      expect(pending).toHaveLength(1);
      TestBed.tick();
      expect(navigate).not.toHaveBeenCalled();

      pending[0].flush(NO_INSTANCE);
      TestBed.tick();
      expect(navigate).toHaveBeenCalledWith(['/project/mktg-os-agents'], { queryParams: { project: 'kubernetes' }, onSameUrlNavigation: 'reload' });
      await navigate.mock.results[0].value;
      expect(pageOnScreen()).toBe('kit');
    });

    it('opens the built-in kit when the answer for the new project fails, and that navigation asks again', async () => {
      await framedThenSwitched();
      requestsFor('kubernetes')[0].flush({}, FAIL);
      TestBed.tick();

      // The navigation to the kit asks once more (the guard and the retry share one request).
      (await nextRequest('kubernetes')).flush({}, FAIL);
      await vi.waitFor(() => expect(pageOnScreen()).toBe('kit'));
    });
  });

  it('asks again when the menu comes back to a project, keeping the earlier answer meanwhile', () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    expect(openRequests()).toEqual(['aaif-labs']);

    menuContext.set({ slug: 'kubernetes' });
    TestBed.tick();
    http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === 'kubernetes').flush(NO_INSTANCE);

    menuContext.set({ slug: 'aaif-labs' });
    TestBed.tick();
    expect(service.menuAccess()).toEqual(SUB_PROJECT_ANSWER);
    expect(openRequests()).toEqual(['aaif-labs']);
  });

  it('answers `access` from what the server already said, and asks only for a project it has not', async () => {
    menuContext.set({ slug: 'aaif-labs' });
    const service = boot();
    openRequests();

    await expect(firstValueFrom(service.access('aaif-labs'))).resolves.toEqual(SUB_PROJECT_ANSWER);
    http.expectNone(ACCESS_URL);

    const pending = firstValueFrom(service.access('kubernetes'));
    http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === 'kubernetes').flush(NO_INSTANCE);
    await expect(pending).resolves.toEqual(NO_INSTANCE);
  });

  describe('mktgOsEmbedEnabledGuard', () => {
    function runGuard(): Promise<boolean> {
      const result = TestBed.runInInjectionContext(() => mktgOsEmbedEnabledGuard({} as Route, [] as UrlSegment[]));
      return isObservable(result) ? firstValueFrom(result as Observable<boolean>) : Promise.resolve(result as boolean);
    }

    it("matches a sub-project the server says its foundation's instance serves", async () => {
      enabled.set(false);
      activeContext.set({ slug: 'aaif-labs' });
      boot();

      const matched = runGuard();
      http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === 'aaif-labs').flush(SUB_PROJECT_ANSWER);
      await expect(matched).resolves.toBe(true);
    });

    it('does not match a project the server says no instance serves', async () => {
      enabled.set(false);
      activeContext.set({ slug: 'kubernetes' });
      boot();

      const matched = runGuard();
      http.expectOne((req) => req.url === ACCESS_URL).flush(NO_INSTANCE);
      await expect(matched).resolves.toBe(false);
    });

    it('does not match when the server cannot answer', async () => {
      enabled.set(false);
      activeContext.set({ slug: 'aaif-labs' });
      boot();

      const matched = runGuard();
      http.expectOne((req) => req.url === ACCESS_URL).flush({}, { status: 503, statusText: 'Unavailable' });
      await expect(matched).resolves.toBe(false);
    });

    it('does not match, and asks nothing, when the deployment lists no instance', async () => {
      activeContext.set({ slug: 'aaif' });
      boot({});

      await expect(runGuard()).resolves.toBe(false);
      http.expectNone(ACCESS_URL);
    });

    it('asks about the project the address being opened names, ahead of the selected one', async () => {
      enabled.set(false);
      activeContext.set({ slug: 'kubernetes' });
      boot();
      const router = TestBed.inject(Router);
      router.resetConfig(MARKETING_ROUTES);

      const opened = router.navigateByUrl('/project/mktg-os-agents?project=aaif-labs');
      (await nextRequest('aaif-labs')).flush(SUB_PROJECT_ANSWER);
      await opened;
      expect(pageOnScreen()).toBe('framed');
    });

    it('does not match after a failed answer, and asks again on the next navigation to it', async () => {
      enabled.set(false);
      activeContext.set({ slug: 'aaif-labs' });
      boot();
      const router = TestBed.inject(Router);
      router.resetConfig(MARKETING_ROUTES);

      const first = router.navigateByUrl('/project/mktg-os-agents');
      (await nextRequest('aaif-labs')).flush({}, FAIL);
      await first;
      expect(pageOnScreen()).toBe('kit');

      await router.navigateByUrl('/elsewhere');
      const second = router.navigateByUrl('/project/mktg-os-agents');
      (await nextRequest('aaif-labs')).flush(SUB_PROJECT_ANSWER);
      await second;
      expect(pageOnScreen()).toBe('framed');
    });

    it('forgetOrg drops cached answers for the org and its child projects so the next access() asks again', async () => {
      enabled.set(false);
      const service = boot();

      const first = firstValueFrom(service.access('aaif-labs'));
      http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === 'aaif-labs').flush({ ...SUB_PROJECT_ANSWER, member: false });
      expect((await first)?.member).toBe(false);

      service.forgetOrg('aaif');
      expect(service.answerFor('aaif-labs')).toBeNull();

      const second = firstValueFrom(service.access('aaif-labs'));
      http.expectOne((req) => req.url === ACCESS_URL && req.params.get('project') === 'aaif-labs').flush(SUB_PROJECT_ANSWER);
      expect((await second)?.member).toBe(true);
    });

    describe('on the server render', () => {
      beforeEach(() => configure('server'));

      it('asks nothing and matches, leaving the decision to the browser', async () => {
        activeContext.set({ slug: 'aaif-labs' });
        boot();

        await expect(runGuard()).resolves.toBe(true);
        http.expectNone(ACCESS_URL);
      });

      it('does not match, asking nothing, where the browser would not either: no instance listed, or no project', async () => {
        activeContext.set({ slug: 'aaif-labs' });
        boot({});
        await expect(runGuard()).resolves.toBe(false);

        activeContext.set(null);
        await expect(runGuard()).resolves.toBe(false);
        http.expectNone(ACCESS_URL);
      });
    });
  });
});
