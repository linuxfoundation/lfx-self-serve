// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { ApplicationRef, Component, computed, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NAV_LENS_ITEMS_CACHE_TTL_MS, NAV_LENS_ITEMS_ROUTE_HEADER, NAV_LENS_ITEMS_TRIGGER_HEADER, NAV_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import { LensItemsResponse, LensOption, ProjectContext } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FavoriteProjectsService } from './favorite-projects.service';
import { LensService } from './lens.service';
import { NavigationService } from './navigation.service';
import { PersonaService } from './persona.service';
import { ProjectContextService } from './project-context.service';

@Component({ selector: 'lfx-nav-test-blank-page', template: '' })
class BlankPageComponent {}

function page(overrides: Partial<LensItemsResponse> = {}): LensItemsResponse {
  return { items: [], next_page_token: null, upstream_failed: false, lens: 'project', ...overrides };
}

function projectPage(): LensItemsResponse {
  return page({ items: [{ uid: 'p1', slug: 'p1', name: 'P1', logoUrl: null, isFoundation: false, formationSubStage: null }] });
}

/** Mirrors the BFF: a browse first page carries the `selected_uid` item even when it would not otherwise be on it (GH-2995). */
function browseResponse(_url: string, request: { params: HttpParams }): Observable<LensItemsResponse> {
  const response = projectPage();
  const selectedUid = request.params.get('selected_uid');
  if (selectedUid && !response.items.some((item) => item.uid === selectedUid)) {
    response.items.push({ uid: selectedUid, slug: selectedUid, name: selectedUid, logoUrl: null, isFoundation: false, formationSubStage: null });
  }
  return of(response);
}

interface SetupOptions {
  activeLens?: string;
  menuLens?: string;
  selectedFoundation?: ProjectContext | null;
  selectedProject?: ProjectContext | null;
  favoritesSettled?: boolean;
  platform?: 'browser' | 'server';
  personaProjects?: Record<string, { projectUid: string }[]>;
  response?: () => Observable<LensItemsResponse>;
}

/**
 * Builds the service with signal-backed fakes. `tick()` flushes the effects behind `toObservable`, which is how the
 * default watcher and the favorites wait observe their signals.
 */
type LensItemsGet = (url: string, request: { params: HttpParams; headers: HttpHeaders }) => Observable<LensItemsResponse>;

function setup(options: SetupOptions = {}) {
  const http = { get: vi.fn<LensItemsGet>(options.response ?? browseResponse) };
  const activeLens = signal(options.activeLens ?? 'project');
  const menuLens = signal(options.menuLens ?? options.activeLens ?? 'project');
  const availableLenses = signal<LensOption[]>([]);
  const isHybridPersona = signal(false);
  const selectedFoundation = signal<ProjectContext | null>(options.selectedFoundation ?? null);
  const selectedProject = signal<ProjectContext | null>(options.selectedProject ?? null);
  const favoriteState = signal({ data: new Set<string>(), loading: false, readOnly: false, error: null as unknown });
  const favoritesSettled = signal(options.favoritesSettled ?? true);
  const projectContext = {
    selectedFoundation,
    selectedProject,
    clearFoundation: vi.fn(),
    clearProject: vi.fn(),
    setFoundation: vi.fn(),
    setProject: vi.fn(),
  };
  const lensService = {
    activeLens,
    menuLens,
    previewingMenuLens: computed(() => menuLens() !== activeLens()),
    availableLenses,
    isHybridPersona,
    setLens: vi.fn(),
  };
  const messageService = { add: vi.fn() };

  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'foundation', children: [{ path: 'meetings', component: BlankPageComponent }] },
        { path: '**', component: BlankPageComponent },
      ]),
      { provide: PLATFORM_ID, useValue: options.platform ?? 'browser' },
      { provide: HttpClient, useValue: http },
      { provide: LensService, useValue: lensService },
      { provide: ProjectContextService, useValue: projectContext },
      { provide: PersonaService, useValue: { personaProjects: signal(options.personaProjects ?? {}) } },
      { provide: MessageService, useValue: messageService },
      { provide: FavoriteProjectsService, useValue: { state: favoriteState, settled: favoritesSettled } },
    ],
  });

  const tick = (): void => TestBed.inject(ApplicationRef).tick();
  const lastCall = (): Parameters<LensItemsGet>[1] => http.get.mock.calls[http.get.mock.calls.length - 1][1];

  return {
    http,
    activeLens,
    menuLens,
    availableLenses,
    isHybridPersona,
    favoriteState,
    favoritesSettled,
    projectContext,
    lensService,
    messageService,
    tick,
    lastCall,
    create: (): NavigationService => {
      const service = TestBed.inject(NavigationService);
      tick();
      return service;
    },
  };
}

const SAVED_PROJECT: ProjectContext = { uid: 'p-saved', name: 'Saved', slug: 'saved' };
const SAVED_FOUNDATION: ProjectContext = { uid: 'f-saved', name: 'Saved', slug: 'saved' };

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('NavigationService — on-demand loading (#6981)', () => {
  it('makes no request on construction when the active lens has a saved context', () => {
    const t = setup({ selectedProject: SAVED_PROJECT });
    const service = t.create();

    expect(t.http.get).not.toHaveBeenCalled();
    expect(service.contextReady('project')()).toBe(true);
    expect(service.loaded('project')()).toBe(false);
  });

  it('makes one default request, and picks the default, when the active lens has no context and no ?project=', () => {
    const t = setup();
    const service = t.create();

    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('default');
    expect(t.projectContext.setProject).toHaveBeenCalledWith(expect.objectContaining({ uid: 'p1' }), false);
    expect(service.contextReady('project')()).toBe(true);
  });

  // The persona lists only hold projects the caller can read, so the default pick never asks for one they can't open.
  it.each([
    { personaProjects: undefined, selectedUid: null },
    { personaProjects: { contributor: [{ projectUid: 'p1' }] }, selectedUid: 'p1' },
  ])('asks for $selectedUid as the default from the persona lists', ({ personaProjects, selectedUid }) => {
    const ctx = setup({ personaProjects });
    ctx.create();

    expect(ctx.lastCall().params.get('selected_uid')).toBe(selectedUid);
  });

  it('makes no default request when a non-empty ?project= decides the context', async () => {
    const t = setup();
    await TestBed.inject(Router).navigateByUrl('/anything?project=acme');
    t.create();

    expect(t.http.get).not.toHaveBeenCalled();
  });

  it('rechecks the settled URL when a lens switches before navigation removes the previous project slug', async () => {
    const t = setup({ selectedProject: SAVED_PROJECT });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/project/overview?project=previous');
    t.create();

    t.activeLens.set('foundation');
    t.tick();
    expect(t.http.get).not.toHaveBeenCalled();

    await router.navigateByUrl('/foundation/meetings');
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(t.lastCall().params.get('lens')).toBe('foundation');
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('default');
    expect(t.projectContext.setFoundation).toHaveBeenCalled();
  });

  it('does not restart a pending default load when navigation settles', async () => {
    const inFlight = new Subject<LensItemsResponse>();
    const t = setup({ response: () => inFlight });
    t.create();

    await TestBed.inject(Router).navigateByUrl('/anything');
    t.tick();

    expect(t.http.get).toHaveBeenCalledTimes(1);
  });

  it('switching to a lens with a saved context makes no request until the selector asks', () => {
    const t = setup({ activeLens: 'foundation', selectedFoundation: SAVED_FOUNDATION, selectedProject: SAVED_PROJECT });
    t.create();

    t.activeLens.set('project');
    t.tick();

    expect(t.http.get).not.toHaveBeenCalled();
  });

  it('never requests on the server, neither for a default pick nor on request', () => {
    const t = setup({ platform: 'server' });
    const service = t.create();

    service.requestLoad('project', 'open');

    expect(t.http.get).not.toHaveBeenCalled();
    expect(service.contextReady('project')()).toBe(false);
  });

  it('deduplicates a request while one is in flight', () => {
    const inFlight = new Subject<LensItemsResponse>();
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => inFlight });
    const service = t.create();

    service.requestLoad('project', 'prefetch');
    service.requestLoad('project', 'open');

    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(service.loading('project')()).toBe(true);
  });

  it('reuses the browse list within the TTL and fetches again once it expires', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = setup({ selectedProject: SAVED_PROJECT });
    const service = t.create();

    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + NAV_LENS_ITEMS_CACHE_TTL_MS - 1);
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2);
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(2);
  });

  it('fetches again within the TTL when the selected context was picked outside the cached list', () => {
    const t = setup({ selectedProject: SAVED_PROJECT });
    const service = t.create();

    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);

    // A row already in the list: still reusable.
    t.projectContext.selectedProject.set({ uid: 'p1', name: 'P1', slug: 'p1' });
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);

    // Me lens → Open on a project beyond the cached first page.
    t.projectContext.selectedProject.set({ uid: 'p-outside', name: 'Outside', slug: 'outside' });
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().params.get('selected_uid')).toBe('p-outside');
    expect(
      service
        .items('project')()
        .map((item) => item.uid)
    ).toContain('p-outside');
  });

  it('reuses a list fetched for the selection even when the BFF could not list it', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(projectPage()) });
    const service = t.create();

    service.requestLoad('project', 'open');
    expect(t.lastCall().params.get('selected_uid')).toBe('p-saved');
    expect(
      service
        .items('project')()
        .map((item) => item.uid)
    ).not.toContain('p-saved');

    service.requestLoad('project', 'prefetch');
    expect(t.http.get).toHaveBeenCalledTimes(1);
  });

  it('leaves a shown or clearing search to the search stream when the card is hovered or focused', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ items: projectPage().items, next_page_token: 'cursor-2' })) });
    const service = t.create();

    service.requestLoad('project', 'open');
    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    service.loadNextPage('project');
    expect(t.http.get).toHaveBeenCalledTimes(3);

    service.requestLoad('project', 'prefetch');
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(service.hasMore('project')()).toBe(true);

    // Closing the panel clears the term; focus returning to the card must not add a second browse request.
    service.setSearchTerm('project', '');
    t.tick();
    service.requestLoad('project', 'prefetch');
    expect(t.http.get).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.http.get).toHaveBeenCalledTimes(4);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('search');
    expect(t.lastCall().params.has('name')).toBe(false);
  }, 10000);

  it('does not reuse a failed load', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ upstream_failed: true })) });
    const service = t.create();

    service.requestLoad('project', 'open');
    service.requestLoad('project', 'open');

    expect(t.http.get).toHaveBeenCalledTimes(2);
  });

  it('waits for favorites to settle, then sends exactly one request carrying favorited_uids', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, favoritesSettled: false });
    const service = t.create();

    service.requestLoad('project', 'open');
    t.tick();
    expect(t.http.get).not.toHaveBeenCalled();
    expect(service.loading('project')()).toBe(true);

    t.favoriteState.set({ data: new Set(['fav-1']), loading: false, readOnly: false, error: null });
    t.favoritesSettled.set(true);
    t.tick();

    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(t.lastCall().params.get('favorited_uids')).toBe('fav-1');
    expect(t.lastCall().params.get('selected_uid')).toBe('p-saved');
  });

  it('lets a search started while favorites load supersede the pending browse load, so it runs once', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT, favoritesSettled: false });
    const service = t.create();

    service.requestLoad('project', 'open');
    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('search');

    t.favoritesSettled.set(true);
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(1);
  }, 10000);

  it('makes a search cleared while favorites load wait for them, so the cached browse page carries favorited_uids', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT, favoritesSettled: false });
    const service = t.create();

    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    service.setSearchTerm('project', '');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(service.loading('project')()).toBe(true);

    t.favoriteState.set({ data: new Set(['fav-1']), loading: false, readOnly: false, error: null });
    t.favoritesSettled.set(true);
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('search');
    expect(t.lastCall().params.get('favorited_uids')).toBe('fav-1');
  }, 10000);

  it('blocks continuations and drops an old search response while a cleared search waits for favorites', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const continuation = new Subject<LensItemsResponse>();
    const t = setup({ selectedProject: SAVED_PROJECT, favoritesSettled: false });
    t.http.get.mockImplementation((_url, request) => {
      if (request.params.get('page_token')) return continuation;
      return of(page({ ...projectPage(), next_page_token: 'cursor-2' }));
    });
    const service = t.create();
    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    service.loadNextPage('project');
    expect(t.http.get).toHaveBeenCalledTimes(2);

    service.setSearchTerm('project', '');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(service.loading('project')()).toBe(true);
    service.loadNextPage('project');
    expect(t.http.get).toHaveBeenCalledTimes(2);

    continuation.next(page({ items: [{ ...projectPage().items[0], uid: 'old-page' }] }));
    expect(
      service
        .items('project')()
        .some((item) => item.uid === 'old-page')
    ).toBe(false);
    expect(service.loading('project')()).toBe(true);

    t.favoritesSettled.set(true);
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(service.loading('project')()).toBe(false);
  }, 10000);

  it('sends the trigger and the route-config pattern of the current page as attribution headers', async () => {
    const t = setup({ activeLens: 'foundation', selectedFoundation: SAVED_FOUNDATION });
    await TestBed.inject(Router).navigateByUrl('/foundation/meetings');
    const service = t.create();

    service.requestLoad('foundation', 'prefetch');

    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('prefetch');
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_ROUTE_HEADER)).toBe('foundation/meetings');
  });

  it('labels load-more requests as more and search requests as search', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ next_page_token: 'cursor-2' })) });
    const service = t.create();

    service.requestLoad('project', 'open');
    service.loadNextPage('project');
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('more');

    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('search');
  });

  it('expires the project list when foundation visibility flips, without fetching', () => {
    const t = setup({ selectedProject: SAVED_PROJECT });
    const service = t.create();
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);

    t.availableLenses.set([{ id: 'foundation' } as LensOption]);
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(1);

    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(2);
  });

  it('toasts when a selector load fails, without changing the context or the lens', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ upstream_failed: true })) });
    const service = t.create();

    service.requestLoad('project', 'open');

    expect(t.messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to load' }));
    expect(t.projectContext.clearProject).not.toHaveBeenCalled();
    expect(t.lensService.setLens).not.toHaveBeenCalled();
  });

  it('toasts when a prefetch fails', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ upstream_failed: true })) });
    const service = t.create();

    service.requestLoad('project', 'prefetch');

    expect(t.messageService.add).toHaveBeenCalledTimes(1);
    expect(t.messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to load' }));
  });

  it('does not toast when a search page or a search-clear page fails', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ upstream_failed: true })) });
    const service = t.create();

    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    service.setSearchTerm('project', '');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);

    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('search');
    expect(t.messageService.add).not.toHaveBeenCalled();
  }, 10000);

  it('logs a failed request: a failed open toasts, a failed load-more stays silent', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ items: projectPage().items, next_page_token: 'cursor-2' })) });
    const service = t.create();
    service.requestLoad('project', 'open');

    t.http.get.mockReturnValue(throwError(() => new Error('network')));
    service.loadNextPage('project');
    expect(consoleError).toHaveBeenCalledWith(
      '[navigation] lens-items load failed',
      expect.objectContaining({ lens: 'project', trigger: 'more', reset: false })
    );
    expect(t.messageService.add).not.toHaveBeenCalled();
    expect(service.loading('project')()).toBe(false);

    t.projectContext.selectedProject.set({ uid: 'p-outside', name: 'Outside', slug: 'outside' });
    service.requestLoad('project', 'open');
    expect(consoleError).toHaveBeenCalledWith(
      '[navigation] lens-items load failed',
      expect.objectContaining({ lens: 'project', trigger: 'open', reset: true })
    );
    expect(t.messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to load' }));
    consoleError.mockRestore();
  });

  it.each([false, true])('stops failed continuation retries, preserves rows, and retries on explicit open (empty: %s)', (empty) => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const t = setup({
      selectedProject: SAVED_PROJECT,
      response: () => of(page({ items: empty ? [] : projectPage().items, next_page_token: 'cursor-2' })),
    });
    const service = t.create();
    service.requestLoad('project', 'open');
    const previousItems = service.items('project')();
    t.http.get.mockReturnValue(throwError(() => new Error('network')));

    service.loadNextPage('project');
    expect(service.hasMore('project')()).toBe(false);
    expect(service.loading('project')()).toBe(false);
    expect(service.items('project')()).toEqual(previousItems);
    expect(t.messageService.add).toHaveBeenCalledTimes(empty ? 1 : 0);
    service.loadNextPage('project');
    expect(t.http.get).toHaveBeenCalledTimes(2);

    t.http.get.mockReturnValue(of(projectPage()));
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(service.items('project')()).toEqual(projectPage().items);
  });

  it('expires the browse cache when the BFF reports a failed continuation', () => {
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ items: projectPage().items, next_page_token: 'cursor-2' })) });
    const service = t.create();
    service.requestLoad('project', 'open');
    t.http.get.mockReturnValueOnce(of(page({ upstream_failed: true })));

    service.loadNextPage('project');
    expect(service.hasMore('project')()).toBe(false);
    expect(service.items('project')()).toEqual(projectPage().items);
    service.loadNextPage('project');
    expect(t.http.get).toHaveBeenCalledTimes(2);

    t.http.get.mockReturnValueOnce(of(projectPage()));
    service.requestLoad('project', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(t.lastCall().params.has('page_token')).toBe(false);
  });

  it('does not invalidate the new cursor or notify when a superseded continuation fails', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const continuation = new Subject<LensItemsResponse>();
    const t = setup({ selectedProject: SAVED_PROJECT, response: () => of(page({ next_page_token: 'old-cursor' })) });
    const service = t.create();
    service.requestLoad('project', 'open');
    t.http.get.mockReturnValueOnce(continuation);
    service.loadNextPage('project');

    t.http.get.mockReturnValue(of(page({ next_page_token: 'new-cursor' })));
    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    continuation.error(new Error('old request failed'));

    expect(service.hasMore('project')()).toBe(true);
    expect(t.messageService.add).not.toHaveBeenCalled();
    service.loadNextPage('project');
    expect(t.lastCall().params.get('page_token')).toBe('new-cursor');
  }, 10000);

  it('keeps the default-pick failure path: toast and back to the Me lens', () => {
    const t = setup({ response: () => of(page({ upstream_failed: true })) });
    t.create();

    expect(t.messageService.add).toHaveBeenCalledTimes(1);
    expect(t.messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to load' }));
    expect(t.lensService.setLens).toHaveBeenCalledWith('me');
  });

  it.each([false, true])('settles a failed default continuation and protects an explicit project (explicit: %s)', async (explicit) => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const continuation = new Subject<LensItemsResponse>();
    const t = setup();
    t.http.get.mockReturnValueOnce(of(page({ next_page_token: 'cursor-2' }))).mockReturnValueOnce(continuation);
    const service = t.create();
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().params.get('page_token')).toBe('cursor-2');

    if (explicit) {
      await TestBed.inject(Router).navigateByUrl('/project/overview?project=p1');
      t.tick();
    }
    continuation.error(new Error('network'));

    expect(service.loading('project')()).toBe(false);
    expect(service.hasMore('project')()).toBe(false);
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.messageService.add).toHaveBeenCalledTimes(1);
    expect(t.messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to load' }));
    if (explicit) {
      expect(t.projectContext.clearProject).not.toHaveBeenCalled();
      expect(t.lensService.setLens).not.toHaveBeenCalled();
    } else {
      expect(t.lensService.setLens).toHaveBeenCalledWith('me');
    }

    t.activeLens.set('me');
    t.tick();
    await TestBed.inject(Router).navigateByUrl('/project/overview');
    t.activeLens.set('project');
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('default');
    expect(t.projectContext.setProject).toHaveBeenCalledWith(expect.objectContaining({ uid: 'p1' }), false);
  });

  it('does not redirect away from another lens when an old default continuation fails', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const continuation = new Subject<LensItemsResponse>();
    const t = setup();
    t.http.get.mockReturnValueOnce(of(page({ next_page_token: 'cursor-2' }))).mockReturnValueOnce(continuation);
    const service = t.create();
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().params.get('page_token')).toBe('cursor-2');

    t.activeLens.set('org');
    t.tick();
    continuation.error(new Error('network'));

    expect(service.hasMore('project')()).toBe(false);
    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.messageService.add).not.toHaveBeenCalled();
    expect(t.projectContext.clearProject).not.toHaveBeenCalled();
    expect(t.lensService.setLens).not.toHaveBeenCalled();

    t.activeLens.set('project');
    t.tick();
    expect(t.http.get).toHaveBeenCalledTimes(3);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('default');
    expect(t.projectContext.setProject).toHaveBeenCalledWith(expect.objectContaining({ uid: 'p1' }), false);
  });

  it('lets a default pick supersede a prefetch already in flight', () => {
    const prefetch = new Subject<LensItemsResponse>();
    const t = setup({ activeLens: 'foundation', selectedFoundation: SAVED_FOUNDATION });
    t.http.get.mockReturnValueOnce(prefetch);
    const service = t.create();

    service.requestLoad('project', 'prefetch');
    t.activeLens.set('project');
    t.tick();

    expect(t.http.get).toHaveBeenCalledTimes(2);
    expect(t.lastCall().headers.get(NAV_LENS_ITEMS_TRIGGER_HEADER)).toBe('default');
    expect(t.projectContext.setProject).toHaveBeenCalledWith(expect.objectContaining({ uid: 'p1' }), false);
    expect(service.loading('project')()).toBe(false);
  });
});

describe('NavigationService — favoritedUids threading (GH-3453)', () => {
  it('re-injects favorites when the search box is cleared back to browsing', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const t = setup({ selectedProject: SAVED_PROJECT });
    t.favoriteState.set({ data: new Set(['fav-1']), loading: false, readOnly: false, error: null });
    const service = t.create();

    service.setSearchTerm('project', 'acme');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.lastCall().params.has('favorited_uids')).toBe(false);

    service.setSearchTerm('project', '');
    t.tick();
    await vi.advanceTimersByTimeAsync(NAV_SEARCH_DEBOUNCE_MS);
    expect(t.lastCall().params.get('favorited_uids')).toBe('fav-1');
  }, 10000);
});

/**
 * A lens the mobile drawer previews (#4208) never picks a default context or writes the URL: the page underneath keeps
 * its own lens and context until a pick commits the preview. Since #6981 it also loads nothing until its selector opens.
 */
describe('NavigationService — menu lens preview', () => {
  it('makes no request and no default selection for a previewed lens until its selector asks', () => {
    const t = setup({ activeLens: 'me', menuLens: 'me', response: () => of(page({ lens: 'foundation', items: projectPage().items })) });
    const service = t.create();

    t.menuLens.set('foundation');
    t.tick();
    expect(t.http.get).not.toHaveBeenCalled();
    expect(service.contextReady('foundation')()).toBe(false);

    service.requestLoad('foundation', 'open');
    expect(t.http.get).toHaveBeenCalledTimes(1);
    expect(service.loaded('foundation')()).toBe(true);
    expect(t.projectContext.setFoundation).not.toHaveBeenCalled();
    expect(t.lensService.setLens).not.toHaveBeenCalled();
  });

  it('does not preload the sibling list when the viewer is promoted to hybrid', () => {
    const t = setup({ activeLens: 'foundation', menuLens: 'me', selectedFoundation: SAVED_FOUNDATION });
    const service = t.create();

    t.isHybridPersona.set(true);
    t.tick();

    expect(t.http.get).not.toHaveBeenCalled();
    expect(service.loaded('project')()).toBe(false);
  });
});
