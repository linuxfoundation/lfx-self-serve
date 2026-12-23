// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { PROJECT_ACCESS_LOOKUP, TRANSIENT_RETRY_DELAY_MS } from '@lfx-one/shared/constants';
import { Project } from '@lfx-one/shared/interfaces';
import { defer, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectService } from './project.service';

describe('ProjectService.getProjectSlugs', () => {
  let service: ProjectService;
  let httpGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    httpGet = vi.fn().mockReturnValue(of(['slug-a', 'slug-b']));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: { get: httpGet, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('issues GET /api/projects/slugs and returns the slug array', () => {
    let result: string[] | null = null;
    service.getProjectSlugs().subscribe((slugs) => (result = slugs));
    expect(httpGet).toHaveBeenCalledWith('/api/projects/slugs');
    expect(result).toEqual(['slug-a', 'slug-b']);
  });

  it('reuses the cached observable on a second call without issuing another request', () => {
    const results: (string[] | null)[] = [];
    service.getProjectSlugs().subscribe((v) => results.push(v));
    service.getProjectSlugs().subscribe((v) => results.push(v));
    expect(httpGet).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      ['slug-a', 'slug-b'],
      ['slug-a', 'slug-b'],
    ]);
  });

  it('evicts slugsCache$ on error so the next caller gets a fresh HTTP attempt', () => {
    // Use a plain Error (not HttpErrorResponse) so retryTransientHttpError passes it through
    // immediately — only status-0/408/429/5xx HttpErrorResponse values are retried.
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    let fallback: string[] | null = ['sentinel'];
    service.getProjectSlugs().subscribe((v) => (fallback = v));

    // tap({ error }) fires synchronously (throwError is synchronous), so the cache is already
    // null by the time we assert. The next call must issue a new request.
    // Returns null (not []) so callers can distinguish "fetch failed, skip LFX filter"
    // from "fetch succeeded, no LFX projects".
    expect(fallback).toBeNull();
    expect((service as unknown as { slugsCache$: unknown }).slugsCache$).toBeNull();

    httpGet.mockReturnValueOnce(of(['slug-c']));
    service.getProjectSlugs().subscribe();
    expect(httpGet).toHaveBeenCalledTimes(2);
  });

  it('falls back to null on error so callers can skip the LFX filter rather than filtering all affiliations out', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    let result: string[] | null = ['sentinel'];
    service.getProjectSlugs().subscribe((slugs) => (result = slugs));
    expect(result).toBeNull();
  });
});

describe('ProjectService.getProject', () => {
  let service: ProjectService;
  let httpGet: ReturnType<typeof vi.fn>;

  const projectA = { uid: 'uid-a', slug: 'slug-a', name: 'Project A' } as Project;

  beforeEach(() => {
    httpGet = vi.fn().mockReturnValue(of(projectA));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: { get: httpGet, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('caches a successful lookup so a second call for the same key shares one request', () => {
    const results: (Project | null)[] = [];
    service.getProject('slug-a', false).subscribe((p) => results.push(p));
    service.getProject('slug-a', false).subscribe((p) => results.push(p));
    expect(httpGet).toHaveBeenCalledTimes(1);
    expect(httpGet).toHaveBeenCalledWith('/api/projects/slug-a', { params: undefined });
    expect(results).toEqual([projectA, projectA]);
  });

  it('evicts the cache entry on error so the next getProject call re-fetches instead of replaying null', () => {
    // Plain Error (not HttpErrorResponse) — the failure path under test is the same either way.
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    let first: Project | null | undefined;
    service.getProject('slug-a', false).subscribe((p) => (first = p));
    expect(first).toBeNull();

    // The errored entry must be gone: the next lookup issues a fresh HTTP request
    // rather than replaying the cached null for the rest of the session.
    let second: Project | null | undefined;
    service.getProject('slug-a', false).subscribe((p) => (second = p));
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(second).toEqual(projectA);
  });

  it('evicts via the upstream error tap even when the error lands with zero downstream subscribers', () => {
    const source = new Subject<Project>();
    httpGet.mockReturnValueOnce(source.asObservable());

    // Subscribe then unsubscribe before the error lands — a canceled navigation.
    // shareReplay (refCount: false) keeps the source subscription alive, so the error
    // arrives with no downstream subscriber to run the post-shareReplay eviction tap.
    service.getProject('slug-a', false).subscribe().unsubscribe();
    source.error(new Error('network-error'));

    // Without the upstream tap({ error }) eviction, the poisoned entry would stay
    // cached and replay null here instead of re-fetching.
    let result: Project | null | undefined;
    service.getProject('slug-a', false).subscribe((p) => (result = p));
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(result).toEqual(projectA);
  });

  it('evicts a role-scoped entry whose requested field came back absent, so the next lookup re-fetches', () => {
    // The BFF omits meetingCoordinator (HTTP 200) when its coordinator FGA check fails.
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProject('uid-a', false, { meetingCoordinator: true }).subscribe();

    const recovered = { uid: 'uid-a', slug: 'slug-a', writer: false, meetingCoordinator: true } as Project;
    httpGet.mockReturnValueOnce(of(recovered));
    let second: Project | null | undefined;
    service.getProject('uid-a', false, { meetingCoordinator: true }).subscribe((p) => (second = p));

    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(second).toEqual(recovered);
  });

  it('keeps a writer role-scoped entry cached though the field is absent — writers skip the check server-side', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: true } as Project));
    service.getProject('uid-a', false, { meetingCoordinator: true }).subscribe();
    service.getProject('uid-a', false, { meetingCoordinator: true }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('evicts an auditor-scoped entry whose requested field came back absent', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProject('uid-a', false, { auditor: true }).subscribe();

    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false, auditor: true } as Project));
    service.getProject('uid-a', false, { auditor: true }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(2);
  });

  it('isolates a strict writer lookup from an ordinary cached denial', () => {
    httpGet.mockReturnValueOnce(of({ ...projectA, writer: false })).mockReturnValueOnce(of({ ...projectA, writer: true }));
    service.getProject('slug-a', false).subscribe();
    let result: Project | null | undefined;

    service.getProject('slug-a', false, { strictWriter: true }).subscribe((project) => (result = project));

    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(result?.writer).toBe(true);
    const params = httpGet.mock.calls[1][1].params as HttpParams;
    expect(params.get('strict_writer')).toBe('true');
  });

  it('evicts a strict writer failure even after cancellation, so Retry can recover', () => {
    const source = new Subject<Project>();
    httpGet.mockReturnValueOnce(source).mockReturnValueOnce(of({ ...projectA, writer: true }));
    service.getProject('slug-a', false, { strictWriter: true }).subscribe().unsubscribe();
    source.error(new Error('writer check unavailable'));

    let result: Project | null | undefined;
    service.getProject('slug-a', false, { strictWriter: true }).subscribe((project) => (result = project));

    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(result?.writer).toBe(true);
  });

  it.each([true, false])('caches a confirmed strict writer=%s response, rather than retrying a real denial', (writer) => {
    httpGet.mockReturnValue(of({ ...projectA, writer }));
    const results: (Project | null)[] = [];

    service.getProject('slug-a', false, { strictWriter: true }).subscribe((project) => results.push(project));
    service.getProject('slug-a', false, { strictWriter: true }).subscribe((project) => results.push(project));

    expect(httpGet).toHaveBeenCalledTimes(1);
    expect(results.map((project) => project?.writer)).toEqual([writer, writer]);
  });
});

describe('ProjectService.getProjectStrict', () => {
  let service: ProjectService;
  let httpGet: ReturnType<typeof vi.fn>;

  const projectA = { uid: 'uid-a', slug: 'slug-a', name: 'Project A' } as Project;

  beforeEach(() => {
    httpGet = vi.fn().mockReturnValue(of(projectA));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: { get: httpGet, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('shares one request across the callers a deep link stacks up (mount guard, child guard, reconciliation)', () => {
    const results: Project[] = [];
    service.getProjectStrict('uid-a').subscribe((p) => results.push(p));
    service.getProjectStrict('uid-a').subscribe((p) => results.push(p));
    service.getProjectStrict('uid-a').subscribe((p) => results.push(p));

    expect(httpGet).toHaveBeenCalledTimes(1);
    expect(httpGet).toHaveBeenCalledWith('/api/projects/uid-a', { params: undefined });
    expect(results).toEqual([projectA, projectA, projectA]);
  });

  it('propagates HTTP errors instead of mapping them to null, so callers can distinguish 400/404 from 5xx', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    let caught: unknown;
    service.getProjectStrict('uid-a').subscribe({ error: (e) => (caught = e) });
    expect(caught).toBeInstanceOf(Error);
  });

  it('evicts the cache entry on error so the next lookup retries instead of replaying the failure', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    service.getProjectStrict('uid-a').subscribe({ error: () => undefined });

    let second: Project | undefined;
    service.getProjectStrict('uid-a').subscribe((p) => (second = p));
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(second).toEqual(projectA);
  });

  it('sends meeting_coordinator=true when the option is set, mirroring getProject', () => {
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();

    const params = httpGet.mock.calls[0][1].params as HttpParams;
    expect(httpGet).toHaveBeenCalledWith('/api/projects/uid-a', { params: expect.any(HttpParams) });
    expect(params.get('meeting_coordinator')).toBe('true');
    expect(params.get('auditor')).toBeNull();
  });

  it('lets the PROJECT_ACCESS_LOOKUP entry answer plain, meeting-coordinator-only and auditor-only lookups, even in flight', () => {
    const source = new Subject<Project>();
    httpGet.mockReturnValueOnce(source.asObservable());
    const results: Project[] = [];
    service.getProjectStrict('uid-a', PROJECT_ACCESS_LOOKUP).subscribe((p) => results.push(p));
    service.getProjectStrict('uid-a').subscribe((p) => results.push(p));
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe((p) => results.push(p));
    service.getProjectStrict('uid-a', { auditor: true }).subscribe((p) => results.push(p));

    const checked = { ...projectA, writer: false, meetingCoordinator: false, auditor: true } as Project;
    source.next(checked);
    source.complete();

    expect(httpGet).toHaveBeenCalledTimes(1);
    const params = httpGet.mock.calls[0][1].params as HttpParams;
    expect(params.get('meeting_coordinator')).toBe('true');
    expect(params.get('auditor')).toBe('true');
    expect(results).toEqual([checked, checked, checked, checked]);
  });

  it('never lets a narrower entry answer a role check it did not make', () => {
    httpGet.mockReturnValue(of({ ...projectA, writer: false, meetingCoordinator: false, auditor: false } as Project));
    service.getProjectStrict('uid-a').subscribe();
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();
    expect(httpGet).toHaveBeenCalledTimes(2);

    // The :mc entry covers neither the auditor check nor both together.
    service.getProjectStrict('uid-a', { auditor: true }).subscribe();
    service.getProjectStrict('uid-a', PROJECT_ACCESS_LOOKUP).subscribe();
    expect(httpGet).toHaveBeenCalledTimes(4);

    // Repeat calls hit the cached variants — no new requests.
    service.getProjectStrict('uid-a').subscribe();
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();
    service.getProjectStrict('uid-a', { auditor: true }).subscribe();
    service.getProjectStrict('uid-a', PROJECT_ACCESS_LOOKUP).subscribe();
    expect(httpGet).toHaveBeenCalledTimes(4);
  });

  it('evicts an errored role-scoped entry so the next lookup retries instead of replaying the failure', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe({ error: () => undefined });

    let second: Project | undefined;
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe((p) => (second = p));
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(second).toEqual(projectA);
  });

  it('evicts a role-scoped entry whose requested field came back absent, so a retry re-fetches after an FGA blip', () => {
    // The BFF omits meetingCoordinator (HTTP 200) when its coordinator FGA check fails.
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();

    const recovered = { uid: 'uid-a', slug: 'slug-a', writer: false, meetingCoordinator: true } as Project;
    httpGet.mockReturnValueOnce(of(recovered));
    let second: Project | undefined;
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe((p) => (second = p));

    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(second).toEqual(recovered);
  });

  it('keeps a writer entry cached though the role field is absent — writers skip the check server-side', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: true } as Project));
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('keeps a definitive non-coordinator verdict cached — only the absent field means the check failed', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false, meetingCoordinator: false } as Project));
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();
    service.getProjectStrict('uid-a', { meetingCoordinator: true }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('evicts an auditor-scoped entry whose requested field came back absent', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProjectStrict('uid-a', { auditor: true }).subscribe();

    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false, auditor: true } as Project));
    service.getProjectStrict('uid-a', { auditor: true }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(2);
  });

  it('keeps the entry cached when the role check was not requested — { meetingCoordinator: false } omits the field legitimately', () => {
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProjectStrict('uid-a', { meetingCoordinator: false }).subscribe();
    service.getProjectStrict('uid-a', { meetingCoordinator: false }).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('also isolates strict writer checks in the error-propagating lookup cache', () => {
    httpGet.mockReturnValueOnce(of({ ...projectA, writer: false })).mockReturnValueOnce(of({ ...projectA, writer: true }));
    service.getProjectStrict('uid-a').subscribe();
    let result: Project | undefined;

    service.getProjectStrict('uid-a', { strictWriter: true }).subscribe((project) => (result = project));

    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(result?.writer).toBe(true);
    expect((httpGet.mock.calls[1][1].params as HttpParams).get('strict_writer')).toBe('true');
  });
});

describe('ProjectService unified project cache (#6980)', () => {
  let service: ProjectService;
  let httpGet: ReturnType<typeof vi.fn>;
  let httpPut: ReturnType<typeof vi.fn>;

  const checked = { uid: 'uid-a', slug: 'slug-a', name: 'Project A', writer: false, meetingCoordinator: false, auditor: true } as Project;

  beforeEach(() => {
    httpGet = vi.fn().mockReturnValue(of(checked));
    httpPut = vi.fn().mockReturnValue(of(checked));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: { get: httpGet, post: vi.fn(), put: httpPut, patch: vi.fn(), delete: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('makes one request for a whole page load: recovery guard, context lookups and the uid-keyed auditor probe', () => {
    service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    let probe: Project | null | undefined;
    service.getProject('uid-a', false, { auditor: true }).subscribe((p) => (probe = p));

    expect(httpGet).toHaveBeenCalledTimes(1);
    expect(httpGet).toHaveBeenCalledWith('/api/projects/slug-a', { params: expect.any(HttpParams) });
    expect(probe).toEqual(checked);
  });

  it('serves a later uid lookup from a successful slug lookup (alias)', () => {
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('uid-a', false, { auditor: true }).subscribe();
    service.getProjectStrict('uid-a').subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('registers no alias for a failed role check, and evicts the requested key', () => {
    // The BFF omits a requested role field (HTTP 200) when its FGA check fails.
    httpGet.mockReturnValueOnce(of({ uid: 'uid-a', slug: 'slug-a', writer: false } as Project));
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();

    service.getProject('uid-a', false, { auditor: true }).subscribe();
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(3);
  });

  it('evicts an errored lookup without registering aliases; a later uid success re-aliases the slug', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error')));
    service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe({ error: () => undefined });

    service.getProjectStrict('uid-a', PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe();

    // uid-a succeeded and aliased slug-a, so the slug retry rides that entry.
    expect(httpGet).toHaveBeenCalledTimes(2);
  });

  it('keeps strictWriter lookups exact-match in both directions', () => {
    const projectB = { uid: 'uid-b', slug: 'slug-b', name: 'Project B' } as Project;
    httpGet
      .mockReturnValueOnce(of(checked))
      .mockReturnValueOnce(of({ ...checked, writer: true }))
      .mockReturnValueOnce(of({ ...projectB, writer: true }))
      .mockReturnValueOnce(of({ ...projectB, writer: false }));

    // The access-lookup entry never answers a strictWriter lookup...
    service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe();
    let strict: Project | undefined;
    service.getProjectStrict('slug-a', { strictWriter: true }).subscribe((p) => (strict = p));
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(strict?.writer).toBe(true);

    // ...and a strictWriter entry never answers an ordinary lookup.
    service.getProjectStrict('slug-b', { strictWriter: true }).subscribe();
    let plain: Project | undefined;
    service.getProjectStrict('slug-b').subscribe((p) => (plain = p));
    expect(httpGet).toHaveBeenCalledTimes(4);
    expect(plain?.writer).toBe(false);
  });

  it('shares one entry between getProjectStrict and getProject for the same identifier', () => {
    service.getProjectStrict('uid-a').subscribe();
    service.getProject('uid-a', false).subscribe();

    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('propagates the failure from getProjectStrict, maps it to null in getProject, and retries on the next call', () => {
    httpGet.mockReturnValueOnce(throwError(() => new Error('network-error'))).mockReturnValueOnce(throwError(() => new Error('network-error')));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let strictError: unknown;
    service.getProjectStrict('slug-a').subscribe({ error: (e) => (strictError = e) });
    let nullable: Project | null | undefined;
    service.getProject('slug-a', false).subscribe((p) => (nullable = p));
    let recovered: Project | null | undefined;
    service.getProject('slug-a', false).subscribe((p) => (recovered = p));

    expect(strictError).toBeInstanceOf(Error);
    expect(nullable).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith('Failed to fetch project:', expect.any(Error));
    expect(recovered).toEqual(checked);
    expect(httpGet).toHaveBeenCalledTimes(3);
    errorSpy.mockRestore();
  });

  describe('transient recovery inside the shared entry', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('delivers a retried success to every subscriber sharing the request — the guard and the page lookup alike', async () => {
      vi.useFakeTimers();
      const attempt = vi
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
        .mockReturnValueOnce(of(checked));
      httpGet.mockReturnValueOnce(defer(attempt));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      // projectQueryParamGuard's recovery lookup and ProjectContextService's activeProject, concurrently.
      let guard: Project | undefined;
      service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe((p) => (guard = p));
      let page: Project | null | undefined;
      service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe((p) => (page = p));
      expect(page).toBeUndefined();

      await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

      expect(guard).toEqual(checked);
      expect(page).toEqual(checked);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(attempt).toHaveBeenCalledTimes(2);
      // The recovered entry stays cached and aliased, so later lookups (e.g. meetingWriteAccessFor) reuse it.
      service.getProject('uid-a', false, { meetingCoordinator: true }).subscribe();
      expect(httpGet).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });

    it('evicts only after the retry fails too, then fails every sharing subscriber', async () => {
      vi.useFakeTimers();
      const attempt = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 })));
      httpGet.mockReturnValueOnce(defer(attempt));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      let guardError: unknown;
      service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe({ error: (e) => (guardError = e) });
      let page: Project | null | undefined;
      service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe((p) => (page = p));

      await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

      expect(guardError).toBeInstanceOf(HttpErrorResponse);
      expect(page).toBeNull();
      expect(attempt).toHaveBeenCalledTimes(2);
      service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
      expect(httpGet).toHaveBeenCalledTimes(2);
      errorSpy.mockRestore();
    });

    it('does not retry a non-transient failure', () => {
      const attempt = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
      httpGet.mockReturnValueOnce(defer(attempt));

      let error: unknown;
      service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe({ error: (e) => (error = e) });

      expect((error as HttpErrorResponse).status).toBe(404);
      expect(attempt).toHaveBeenCalledTimes(1);
    });
  });

  it('writes the active-project state only for getProject(current = true), even when the entry came from getProjectStrict', () => {
    service.getProjectStrict('slug-a', PROJECT_ACCESS_LOOKUP).subscribe();
    expect(service.project()).toBeNull();

    service.getProject('slug-a', true).subscribe();

    expect(service.project()).toEqual(checked);
    expect(service.project$.value).toEqual(checked);
    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it('drops every entry, aliases included, after a formation-record write', () => {
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.updateFormationRecord('uid-a', {}).subscribe();

    service.getProject('uid-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();

    // The uid lookup refetches; its success re-aliases slug-a, so the slug lookup rides it.
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(httpGet.mock.calls[1][0]).toBe('/api/projects/uid-a');
  });

  it('registers no key from a lookup that was still in flight when a formation-record write cleared the cache', () => {
    const inFlight = new Subject<Project>();
    httpGet.mockReturnValueOnce(inFlight);
    let stale: Project | null | undefined;
    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe((p) => (stale = p));
    service.updateFormationRecord('uid-a', {}).subscribe();
    inFlight.next(checked);
    inFlight.complete();

    service.getProject('slug-a', false, PROJECT_ACCESS_LOOKUP).subscribe();
    service.getProject('uid-a', false, PROJECT_ACCESS_LOOKUP).subscribe();

    // The pre-write response still reaches its own subscriber, but neither restores the slug key
    // nor aliases the uid: the slug lookup refetches, and its success aliases uid-a.
    expect(stale).toEqual(checked);
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(httpGet.mock.calls[1][0]).toBe('/api/projects/slug-a');
  });
});

describe('ProjectService.updateProjectDocument', () => {
  let service: ProjectService;
  let patch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    patch = vi.fn().mockReturnValue(of({ uid: 'doc-1', type: 'file', name: 'Renamed' }));
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch, delete: vi.fn() } }] });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('patches the document with the changes, naming its type in the query', () => {
    let result: unknown = null;
    service.updateProjectDocument('project-1', 'doc-1', 'file', { name: 'Renamed' }).subscribe((doc) => (result = doc));

    expect(patch).toHaveBeenCalledTimes(1);
    const [url, body, options] = patch.mock.calls[0];
    expect(url).toBe('/api/projects/project-1/documents/doc-1');
    expect(body).toEqual({ name: 'Renamed' });
    expect((options.params as HttpParams).get('type')).toBe('file');
    expect(result).toEqual({ uid: 'doc-1', type: 'file', name: 'Renamed' });
  });

  it('encodes the ids it puts in the path', () => {
    service.updateProjectDocument('a/b', 'c d?e', 'file', { name: 'Renamed' }).subscribe();

    expect(patch.mock.calls[0][0]).toBe('/api/projects/a%2Fb/documents/c%20d%3Fe');
  });

  it('sends a move into a folder and a move to the root as given', () => {
    service.updateProjectDocument('project-1', 'doc-1', 'link', { parent_uid: '3f2a8c1e-5b7d-4e69-9a0f-1c2d3e4f5a6b' }).subscribe();
    service.updateProjectDocument('project-1', 'doc-1', 'link', { parent_uid: null }).subscribe();

    expect(patch.mock.calls[0][1]).toEqual({ parent_uid: '3f2a8c1e-5b7d-4e69-9a0f-1c2d3e4f5a6b' });
    expect(patch.mock.calls[1][1]).toEqual({ parent_uid: null });
  });

  it('passes a conflict from the BFF on to the caller', () => {
    patch.mockReturnValue(throwError(() => ({ status: 409 })));
    let error: unknown = null;

    service.updateProjectDocument('project-1', 'doc-1', 'folder', { name: 'Taken' }).subscribe({ error: (err) => (error = err) });

    expect(error).toEqual({ status: 409 });
  });
});

describe('ProjectService formation definition', () => {
  let service: ProjectService;
  let httpGet: ReturnType<typeof vi.fn>;
  let httpPut: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    httpGet = vi.fn().mockReturnValue(of({ body: { uid: 'proj-1' }, headers: { get: () => '4' } }));
    httpPut = vi.fn().mockReturnValue(of({ uid: 'proj-1' }));
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), put: httpPut, patch: vi.fn(), delete: vi.fn() } }],
    });
    service = TestBed.inject(ProjectService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('returns the definition with the ETag response header', () => {
    let result: unknown = null;
    service.getFormationDefinition('proj-1').subscribe((value) => (result = value));

    expect(httpGet).toHaveBeenCalledWith('/api/projects/proj-1/formation-definition', { observe: 'response' });
    expect(result).toEqual({ definition: { uid: 'proj-1' }, etag: '4' });
  });

  it('sends the version as If-Match on the write', () => {
    service.updateFormationDefinition('proj-1', { software_license: 'MIT' }, '4').subscribe();

    expect(httpPut).toHaveBeenCalledWith('/api/projects/proj-1/formation-definition', { software_license: 'MIT' }, { headers: { 'If-Match': '4' } });
  });
});
