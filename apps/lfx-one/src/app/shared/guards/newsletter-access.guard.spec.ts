// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, RedirectCommand, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { PROJECT_ACCESS_LOOKUP, TRANSIENT_RETRY_DELAY_MS } from '@lfx-one/shared/constants';
import { Project, ProjectContext } from '@lfx-one/shared/interfaces';
import { PersonaService } from '@shared/services/persona.service';
import { ProjectContextService } from '@shared/services/project-context.service';
import { ProjectRecoveryService } from '@shared/services/project-recovery.service';
import { ProjectService } from '@shared/services/project.service';
import { reconcileRouteProjectContext } from '@shared/utils/entity-project-context.util';
import { defer, EMPTY, firstValueFrom, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { newsletterAccessGuard } from './newsletter-access.guard';

// Covers the GH-1570 resolution order: the route's own `:projectUid` wins over a stale
// `?project=` / cookie-restored context (including at the lens mount, where the param lives on
// the child snapshot), a confirmed-missing uid lookup (400/404) degrades to the legacy slug
// chain while a transient failure fails closed with `_notice: 'error'` (GH-2592). Resolved
// route-project denials carry `_notice: 'access'` for AppComponent to toast; legacy-chain
// denials keep the plain pre-GH-1570 redirect so list/create behave exactly as before.
describe('newsletterAccessGuard', () => {
  let currentPersona: ReturnType<typeof signal<string>>;
  let activeContext: ReturnType<typeof signal<ProjectContext | null>>;
  let getProject: ReturnType<typeof vi.fn>;
  let getProjectStrict: ReturnType<typeof vi.fn>;
  let router: { parseUrl: ReturnType<typeof vi.fn>; createUrlTree: ReturnType<typeof vi.fn> };
  // Per-test project registry keyed by the slugOrUid the service is called with:
  // getProject resolves a missing key as null (relation-gated / failed lookup);
  // getProjectStrict errors it as a 404 (confirmed missing).
  let projectsByKey: Record<string, Partial<Project> | null>;

  const route = (
    options: {
      query?: Record<string, string>;
      params?: Record<string, string>;
      childParams?: Record<string, string>;
      lens?: 'foundation' | 'project';
    } = {}
  ): ActivatedRouteSnapshot =>
    ({
      queryParamMap: convertToParamMap(options.query ?? {}),
      paramMap: convertToParamMap(options.params ?? {}),
      firstChild: options.childParams ? ({ paramMap: convertToParamMap(options.childParams) } as unknown as ActivatedRouteSnapshot) : null,
      parent: options.lens ? ({ data: { lens: options.lens } } as unknown as ActivatedRouteSnapshot) : null,
      data: {},
    }) as unknown as ActivatedRouteSnapshot;

  const runGuard = async (r: ActivatedRouteSnapshot): Promise<boolean | UrlTree | RedirectCommand> => {
    const result = TestBed.runInInjectionContext(() =>
      newsletterAccessGuard(r, { url: '/project/newsletters?project=query-slug#section' } as RouterStateSnapshot)
    );
    // The no-:projectUid ED fast path returns `true` synchronously and the no-context
    // fallback a bare UrlTree; every other branch returns an Observable.
    if (result instanceof Observable) {
      return firstValueFrom(result as Observable<boolean | UrlTree | RedirectCommand>);
    }
    return result as boolean | UrlTree;
  };

  beforeEach(() => {
    currentPersona = signal('maintainer');
    activeContext = signal<ProjectContext | null>(null);
    projectsByKey = {};
    getProject = vi.fn().mockImplementation((key: string) => of((projectsByKey[key] ?? null) as Project | null));
    getProjectStrict = vi.fn().mockImplementation((key: string) => {
      const project = projectsByKey[key];
      return project ? of(project as Project) : throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));
    });

    router = {
      parseUrl: vi.fn().mockImplementation((url: string) => ({ redirect: url }) as unknown as UrlTree),
      createUrlTree: vi.fn().mockImplementation((commands: string[], opts: unknown) => ({ denied: commands[0], opts }) as unknown as UrlTree),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: PersonaService, useValue: { currentPersona } },
        { provide: ProjectContextService, useValue: { activeContext } },
        { provide: ProjectService, useValue: { getProject, getProjectStrict } },
        { provide: Router, useValue: router },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  // Runs the real ProjectService over a stubbed HttpClient: the one transient retry lives inside
  // its shared lookup entry (#6980), not in the guard, so recovery is proven through the service.
  const useRealProjectService = (request: () => Observable<Partial<Project>>): void => {
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get: () => defer(request) } }] });
    TestBed.overrideProvider(ProjectService, { useFactory: () => new ProjectService() });
  };

  it.each([400, 401, 403, 404])('renders in-place not-found for a query-slug HTTP %s', async (status) => {
    getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    const result = await runGuard(route({ query: { project: 'missing-project' } }));

    expect(result).toBeInstanceOf(RedirectCommand);
    expect(router.parseUrl).toHaveBeenCalledWith('/not-found');
    expect((result as RedirectCommand).navigationBehaviorOptions).toEqual({ skipLocationChange: true });
    expect(router.createUrlTree).not.toHaveBeenCalled();
  });

  it('allows a query-slug writer when the shared transient retry succeeds', async () => {
    vi.useFakeTimers();
    const request = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValueOnce(of({ slug: 'query-slug', writer: true }));
    useRealProjectService(request);

    const result = runGuard(route({ query: { project: 'query-slug' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    expect(await result).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('keeps a persistent query-slug failure in-place with the full retry destination', async () => {
    vi.useFakeTimers();
    getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    const result = runGuard(route({ query: { project: 'query-slug' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    const redirect = (await result) as RedirectCommand;
    expect(redirect).toBeInstanceOf(RedirectCommand);
    expect(redirect.navigationBehaviorOptions?.skipLocationChange).toBe(true);
    expect(TestBed.inject(ProjectRecoveryService).retryUrl).toBe('/project/newsletters?project=query-slug#section');
    expect(getProject).not.toHaveBeenCalled();
  });

  it('allows the executive-director persona synchronously on routes without a :projectUid', async () => {
    currentPersona.set('executive-director');

    const result = await runGuard(route());

    expect(result).toBe(true);
    expect(getProject).not.toHaveBeenCalled();
  });

  it('awaits the route-project resolution for the executive-director persona on :projectUid routes', async () => {
    // The page's reconcileRouteProjectContext reuses this shareReplay-cached lookup —
    // resolving it in the guard keeps chrome from painting a stale cookie-restored
    // context while the page's own fetch is in flight (GH-1570).
    currentPersona.set('executive-director');
    projectsByKey = { 'uid-a': { slug: 'route-project' } };

    const result = await runGuard(route({ params: { projectUid: 'uid-a', id: 'n1' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('uid-a', PROJECT_ACCESS_LOOKUP);
  });

  it.each([404, 503])('does not deny the executive-director persona when the route-project lookup fails with HTTP %s', async (status) => {
    currentPersona.set('executive-director');
    getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    const result = await runGuard(route({ params: { projectUid: 'uid-gone', id: 'n1' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('uid-gone', PROJECT_ACCESS_LOOKUP);
  });

  it('authorizes against the route :projectUid rather than a stale query param or cookie-restored context', async () => {
    // The stale context is intentionally NOT writable: authorizing against it (the pre-fix
    // behavior) would deny a legitimate manager of the route's project.
    activeContext.set({ uid: 'uid-stale', slug: 'stale-slug', name: 'Stale Project' });
    projectsByKey = {
      'uid-a': { slug: 'route-project', writer: true },
      'stale-slug': { slug: 'stale-slug', writer: false },
    };

    const result = await runGuard(route({ params: { projectUid: 'uid-a', id: 'n1' }, query: { project: 'stale-slug' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('uid-a', PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalled();
  });

  it('resolves :projectUid from the child snapshot when the guard runs at the lens mount', async () => {
    projectsByKey = { 'uid-a': { slug: 'route-project', writer: true } };

    const result = await runGuard(route({ childParams: { projectUid: 'uid-a', id: 'n1' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('uid-a', PROJECT_ACCESS_LOOKUP);
  });

  it.each([400, 404])('degrades to the legacy slug chain when the uid lookup confirms HTTP %s', async (status) => {
    activeContext.set({ uid: 'uid-ctx', slug: 'ctx-slug', name: 'Context Project' });
    projectsByKey = { 'ctx-slug': { slug: 'ctx-slug', writer: true } };
    getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    const result = await runGuard(route({ params: { projectUid: 'uid-gone', id: 'n1' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('uid-gone', PROJECT_ACCESS_LOOKUP);
    expect(getProject).toHaveBeenCalledWith('ctx-slug', false, PROJECT_ACCESS_LOOKUP);
  });

  it('redirects to the overview when the uid lookup fails and no slug context exists to fall back to', async () => {
    projectsByKey = { 'uid-gone': null };

    const result = await runGuard(route({ params: { projectUid: 'uid-gone', id: 'n1' } }));

    expect(result).toEqual({ redirect: '/project/overview' });
    expect(getProjectStrict).toHaveBeenCalledTimes(1);
    expect(getProject).not.toHaveBeenCalled();
  });

  it.each([0, 408, 429, 500, 503])('allows the route-project writer when a UID HTTP %s retry recovers', async (status) => {
    vi.useFakeTimers();
    activeContext.set({ uid: 'uid-stale', slug: 'stale-slug', name: 'Stale Project' });
    const request = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })))
      .mockReturnValueOnce(of({ slug: 'route-project', writer: true }));
    useRealProjectService(request);

    const result = runGuard(route({ params: { projectUid: 'uid-a' }, query: { project: 'stale-slug' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    expect(await result).toBe(true);
    // The failed attempt plus the shared entry's retry — no stale-slug legacy lookup.
    expect(request).toHaveBeenCalledTimes(2);
    expect(router.createUrlTree).not.toHaveBeenCalled();
  });

  it('denies access to the resolved route project when the UID retry recovers a non-writer', async () => {
    vi.useFakeTimers();
    const request = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValueOnce(of({ slug: 'route-project', writer: false }));
    useRealProjectService(request);

    const result = runGuard(route({ params: { projectUid: 'uid-a' }, query: { project: 'stale-slug' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    expect(await result).toEqual({ denied: '/project/overview', opts: { queryParams: { project: 'route-project', _notice: 'access' } } });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each(['browser', 'server'])('reuses a recovered UID lookup across stacked guards and context reconciliation on %s', async (platform) => {
    vi.useFakeTimers();
    const project = { uid: 'uid-a', slug: 'route-project', name: 'Route Project', writer: true, parent_uid: '', logo_url: '' };
    const request = vi
      .fn<() => Observable<Partial<Project>>>(() => throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockImplementationOnce(() => throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockImplementationOnce(() => of(project));
    const routeLensKind = signal<'foundation' | 'project'>('project');
    activeContext.set({ uid: 'uid-stale', slug: 'stale-slug', name: 'Stale Project' });
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get: () => defer(request) } }] });
    TestBed.overrideProvider(PLATFORM_ID, { useValue: platform });
    TestBed.overrideProvider(ProjectService, { useFactory: () => new ProjectService() });
    TestBed.overrideProvider(ProjectContextService, {
      useValue: {
        activeContext,
        activeRouteLensKind: routeLensKind,
        setRouteLensKind: (kind: 'foundation' | 'project') => routeLensKind.set(kind),
        setProject: (context: ProjectContext) => activeContext.set(context),
        setFoundation: (context: ProjectContext) => activeContext.set(context),
      },
    });
    TestBed.overrideProvider(Router, {
      useValue: { ...router, events: EMPTY, url: '/project/newsletters/uid-a/n1/edit', parseUrl: () => ({ queryParams: {} }) },
    });

    const mountResult = runGuard(route({ childParams: { projectUid: 'uid-a' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);
    expect(await mountResult).toBe(true);

    const childResult = runGuard(route({ params: { projectUid: 'uid-a' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);
    expect(await childResult).toBe(true);

    TestBed.runInInjectionContext(() =>
      reconcileRouteProjectContext(signal('uid-a'), inject(ProjectService), inject(ProjectContextService), inject(Router), inject(DestroyRef))
    );
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(activeContext()).toEqual({ uid: 'uid-a', slug: 'route-project', name: 'Route Project', parent_uid: '', logoUrl: '' });
    // ProjectContextService's activeProject then requests the reconciled slug with PROJECT_ACCESS_LOOKUP:
    // the guard's uid entry registered that alias, so the deep link still made one project read (#6980).
    let contextProject: Project | null | undefined;
    TestBed.inject(ProjectService)
      .getProject('route-project', false, PROJECT_ACCESS_LOOKUP)
      .subscribe((p) => (contextProject = p));
    expect(contextProject).toEqual(project);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([0, 408, 429, 500, 503])('explains a UID HTTP %s outage without consulting or serializing a stale writable project', async (status) => {
    vi.useFakeTimers();
    activeContext.set({ uid: 'uid-stale', slug: 'stale-slug', name: 'Stale Project' });
    projectsByKey = { 'stale-slug': { slug: 'stale-slug', writer: true } };
    const request = vi.fn(() => throwError(() => new HttpErrorResponse({ status })));
    getProjectStrict.mockReturnValue(defer(request));

    const result = runGuard(route({ params: { projectUid: 'uid-a', id: 'n1' }, query: { project: 'stale-slug' } }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    expect(await result).toEqual({ denied: '/project/overview', opts: { queryParams: { _notice: 'error' } } });
    // ProjectService already spent the one retry inside the shared entry; the guard adds none.
    expect(request).toHaveBeenCalledTimes(1);
    expect(getProject).not.toHaveBeenCalled();
    expect(router.parseUrl).not.toHaveBeenCalled();
    expect(router.createUrlTree).toHaveBeenCalledExactlyOnceWith(['/project/overview'], { queryParams: { _notice: 'error' } });
  });

  it.each([
    { lens: 'foundation' as const, platform: 'browser', uidOwner: 'route' },
    { lens: 'foundation' as const, platform: 'server', uidOwner: 'child' },
    { lens: 'project' as const, platform: 'browser', uidOwner: 'child' },
    { lens: 'project' as const, platform: 'server', uidOwner: 'route' },
  ])('carries the error notice for $lens/$platform with a $uidOwner-owned UID', async ({ lens, platform, uidOwner }) => {
    vi.useFakeTimers();
    TestBed.overrideProvider(PLATFORM_ID, { useValue: platform });
    getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const params = { projectUid: 'uid-a', id: 'n1' };

    const result = runGuard(route({ lens, ...(uidOwner === 'route' ? { params } : { childParams: params }) }));
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS);

    expect(await result).toEqual({ denied: `/${lens}/overview`, opts: { queryParams: { _notice: 'error' } } });
    expect(getProject).not.toHaveBeenCalled();
    expect(router.parseUrl).not.toHaveBeenCalled();
  });

  it.each([401, 403])('keeps the plain fail-closed redirect for UID HTTP %s without consulting stale context', async (status) => {
    activeContext.set({ uid: 'uid-stale', slug: 'stale-slug', name: 'Stale Project' });
    projectsByKey = { 'stale-slug': { slug: 'stale-slug', writer: true } };
    const request = vi.fn(() => throwError(() => new HttpErrorResponse({ status })));
    getProjectStrict.mockReturnValue(defer(request));

    const result = await runGuard(route({ params: { projectUid: 'uid-a' }, query: { project: 'stale-slug' } }));

    expect(result).toEqual({ redirect: '/project/overview' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(getProjectStrict).toHaveBeenCalledExactlyOnceWith('uid-a', PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalled();
    expect(router.createUrlTree).not.toHaveBeenCalled();
  });

  it('does not classify an unknown non-HTTP UID lookup error as an outage', async () => {
    getProjectStrict.mockReturnValue(throwError(() => new Error('Synthetic lookup failure')));

    const result = await runGuard(route({ params: { projectUid: 'uid-a' } }));

    expect(result).toEqual({ redirect: '/project/overview' });
    expect(getProjectStrict).toHaveBeenCalledExactlyOnceWith('uid-a', PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalled();
    expect(router.createUrlTree).not.toHaveBeenCalled();
  });

  it('denies with the resolved slug and the access notice when the route project is not writable', async () => {
    projectsByKey = { 'uid-a': { slug: 'route-project', writer: false } };

    const result = await runGuard(route({ params: { projectUid: 'uid-a', id: 'n1' } }));

    expect(result).toEqual({ denied: '/project/overview', opts: { queryParams: { project: 'route-project', _notice: 'access' } } });
    expect(getProjectStrict).toHaveBeenCalledWith('uid-a', PROJECT_ACCESS_LOOKUP);
  });

  it('prefers the ?project= query param over the active context on routes without :projectUid', async () => {
    activeContext.set({ uid: 'uid-ctx', slug: 'ctx-slug', name: 'Context Project' });
    projectsByKey = {
      'query-slug': { slug: 'query-slug', writer: true },
      'ctx-slug': { slug: 'ctx-slug', writer: false },
    };

    const result = await runGuard(route({ query: { project: 'query-slug' } }));

    expect(result).toBe(true);
    expect(getProjectStrict).toHaveBeenCalledWith('query-slug', PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalled();
  });

  it('falls back to the active context slug when the URL carries no project hint', async () => {
    activeContext.set({ uid: 'uid-ctx', slug: 'ctx-slug', name: 'Context Project' });
    projectsByKey = { 'ctx-slug': { slug: 'ctx-slug', writer: true } };

    const result = await runGuard(route());

    expect(result).toBe(true);
    expect(getProject).toHaveBeenCalledWith('ctx-slug', false, PROJECT_ACCESS_LOOKUP);
  });

  it('denies fail-closed when the legacy-chain project lookup fails', async () => {
    activeContext.set({ uid: 'uid-ctx', slug: 'ctx-slug', name: 'Context Project' });
    projectsByKey = {};

    const result = await runGuard(route());

    // Legacy-chain denial keeps the pre-GH-1570 plain redirect — no `_notice` toast.
    expect(result).toEqual({ denied: '/project/overview', opts: { queryParams: { project: 'ctx-slug' } } });
  });

  it('redirects to the project overview when no project can be resolved at all', async () => {
    const result = await runGuard(route());

    expect(router.parseUrl).toHaveBeenCalledWith('/project/overview');
    expect(result).toEqual({ redirect: '/project/overview' });
  });

  it('redirects to the foundation overview on foundation-lens denials', async () => {
    projectsByKey = { 'uid-a': { slug: 'route-project', writer: false } };

    const result = await runGuard(route({ params: { projectUid: 'uid-a', id: 'n1' }, lens: 'foundation' }));

    expect(result).toEqual({ denied: '/foundation/overview', opts: { queryParams: { project: 'route-project', _notice: 'access' } } });
  });

  it('keeps full SSR enforcement: analytics and recipient engagement fetch during SSR (GH-3274)', async () => {
    // Writer-gated newsletter pages DO load data during SSR, and the page policy is
    // stricter than some upstream read permissions — so the server must still deny
    // non-writers there rather than defer to the browser.
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    projectsByKey['aaif'] = { slug: 'aaif', writer: false };
    const result = await runGuard(route({ query: { project: 'aaif' }, lens: 'foundation' }));
    expect(result).toEqual({ denied: '/foundation/overview', opts: { queryParams: { project: 'aaif' } } });
    expect(getProjectStrict).toHaveBeenCalledWith('aaif', PROJECT_ACCESS_LOOKUP);
  });
});
