// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationSkipped, Router } from '@angular/router';
import {
  BOARD_SCOPED_PERSONA_PRIORITY,
  LENS_DEFAULT_ROUTES,
  NAV_LENS_ITEMS_CACHE_TTL_MS,
  NAV_LENS_ITEMS_ROUTE_HEADER,
  NAV_LENS_ITEMS_TRIGGER_HEADER,
  NAV_SEARCH_DEBOUNCE_MS,
  PROJECT_SCOPED_PERSONA_PRIORITY,
} from '@lfx-one/shared/constants';
import {
  LensItem,
  LensItemsResponse,
  LensPage,
  LensPageRequest,
  LensState,
  NavLens,
  NavLensItemsTrigger,
  PersonaType,
  ProjectContext,
  TaggedLensPage,
} from '@lfx-one/shared/interfaces';
import { lensItemToProjectContext, shouldSkipNavDefaultSelection } from '@lfx-one/shared/utils';
import { MessageService } from 'primeng/api';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, filter, map, merge, Observable, of, scan, skip, Subject, switchMap, take, tap } from 'rxjs';

import { navRoutePattern } from '../utils/nav-route-pattern.util';
import { FavoriteProjectsService } from './favorite-projects.service';
import { LensService } from './lens.service';
import { PersonaService } from './persona.service';
import { ProjectContextService } from './project-context.service';

@Injectable({
  providedIn: 'root',
})
export class NavigationService {
  private readonly http = inject(HttpClient);
  private readonly lensService = inject(LensService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly personaService = inject(PersonaService);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly favoriteProjectsService = inject(FavoriteProjectsService);

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Emits (once per subscription) when favorites have settled, so a browse request carries `favorited_uids` (#6981). */
  private readonly favoritesSettled$ = toObservable(this.favoriteProjectsService.settled).pipe(filter(Boolean), take(1));

  private readonly foundationState: LensState = this.createLensState('foundation');
  private readonly projectState: LensState = this.createLensState('project');

  private readonly foundationContextReady: Signal<boolean> = this.initContextReady('foundation');
  private readonly projectContextReady: Signal<boolean> = this.initContextReady('project');

  // The list loads on demand (#6981): the selector requests it when its panel opens or its card is hovered or focused.
  // The one exception is a first visit with no selected context for the active lens: that load picks the default
  // context, keeping today's "No access" redirect and failure toast. It reacts to the page's own lens only — a lens the
  // mobile drawer previews (#4208) never picks a default — and never runs on the server, where nothing is fetched.
  // Default-selection is handled inside the fetch pipeline (not via an items subscription) to avoid an SSR race where
  // items could populate before external subscribers are ready.
  private readonly defaultSelectionWatcher = toSignal(
    merge(
      toObservable(this.lensService.activeLens).pipe(
        distinctUntilChanged(),
        filter(() => !this.router.currentNavigation())
      ),
      this.router.events.pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationSkipped),
        map(() => this.lensService.activeLens())
      )
    ).pipe(
      filter(() => this.isBrowser),
      map((lens): NavLens | null => (lens === 'foundation' || lens === 'project' ? lens : null)),
      filter((lens): lens is NavLens => lens !== null),
      tap((lens) => {
        // A lens may change before navigation commits the URL. Recheck at NavigationEnd/NavigationSkipped so the
        // previous page's ?project= cannot suppress this lens's default. Do not restart a pending default load.
        if (this.selectedContext(lens) || this.hasExplicitProjectSlug() || this.getState(lens).pendingDefaultSelection()) {
          return;
        }
        this.requestLoad(lens, 'default', { defaultSelection: true });
      })
    ),
    { initialValue: null }
  );

  // Expire the project lens's list if foundation visibility flips mid-session (e.g. persona refresh expands allowed
  // lenses), so its next load re-filters the items through applyVisibilityFilters. Expiring rather than re-fetching keeps
  // a background persona refresh from searching while the selector is closed (#6981).
  private readonly foundationVisibilityWatcher = toSignal(
    toObservable(this.lensService.availableLenses).pipe(
      map((options) => options.some((option) => option.id === 'foundation')),
      distinctUntilChanged(),
      skip(1),
      tap(() => this.projectState.expiresAt.set(0))
    ),
    { initialValue: false }
  );

  public items(lens: NavLens): Signal<LensItem[]> {
    return this.getState(lens).items;
  }

  public loading(lens: NavLens): Signal<boolean> {
    return this.getState(lens).loading;
  }

  public loaded(lens: NavLens): Signal<boolean> {
    return this.getState(lens).loaded;
  }

  /**
   * True when the lens has what its card, menu and dashboard need (#6981): a selected context, or a loaded list. A saved
   * context renders them with no list request at all; only a context-less first visit waits for the default pick.
   */
  public contextReady(lens: NavLens): Signal<boolean> {
    return lens === 'foundation' ? this.foundationContextReady : this.projectContextReady;
  }

  public hasMore(lens: NavLens): Signal<boolean> {
    return this.getState(lens).hasMore;
  }

  public searchTerm(lens: NavLens): WritableSignal<string> {
    return this.getState(lens).searchTerm;
  }

  public setSearchTerm(lens: NavLens, term: string): void {
    this.getState(lens).searchTerm.set(term);
  }

  /**
   * The term the lens's current `items` were fetched for — not what the user has typed. Consumers
   * deciding how to present the visible list (ordering, empty state) should read this, otherwise
   * they act on a search whose results have not arrived yet.
   */
  public resultsTerm(lens: NavLens): Signal<string> {
    return this.getState(lens).resultsTerm;
  }

  public loadNextPage(lens: NavLens): void {
    const state = this.getState(lens);
    const token = state.nextPageToken();
    if (!token || state.loading()) {
      return;
    }
    state.loadMore$.next(token);
  }

  /**
   * Starts a browse (blank-term first page) load of the lens's list (#6981) — the only way one starts outside search;
   * clearing a search back to blank fetches the browse page through `searchTriggered$` instead. Browser only.
   * Skipped while a load is in flight, while a search is typed, shown or being cleared (the search stream owns the list
   * then, so a hover mid-search neither re-runs it nor drops its loaded pages), and while the browse list can be reused
   * (see `isBrowseListReusable`).
   * A default-selection load always goes: it also picks the context, and it supersedes an in-flight load so the
   * default pick cannot be lost to a prefetch that started first.
   */
  public requestLoad(lens: NavLens, trigger: NavLensItemsTrigger, options?: { defaultSelection?: boolean }): void {
    if (!this.isBrowser) {
      return;
    }
    const state = this.getState(lens);
    if (options?.defaultSelection) {
      state.pendingDefaultSelection.set(true);
    } else if (state.loading() || state.searchTerm().trim() || state.resultsTerm().trim() || this.isBrowseListReusable(lens)) {
      return;
    }
    // Loading from the request, not the fetch: the panel shows its loading row while favorites settle, and a repeat
    // request in that window is deduplicated.
    state.loading.set(true);
    state.reload$.next(trigger);
  }

  /**
   * The loaded browse list may be reused while it is younger than `NAV_LENS_ITEMS_CACHE_TTL_MS` and covers the lens's
   * selected context. A context picked outside the selector (e.g. Me lens → Open) is in the list only when the page was
   * fetched with its `selected_uid`, so a list that neither holds it nor was fetched for it is fetched again (GH-2995,
   * #6981). A list fetched for it is reused even without its row: the BFF could not list it, and a refetch would not.
   */
  private isBrowseListReusable(lens: NavLens): boolean {
    const state = this.getState(lens);
    if (!state.loaded() || Date.now() >= state.expiresAt()) {
      return false;
    }
    const selectedUid = this.selectedContext(lens)?.uid;
    return !selectedUid || state.browseSelectedUid() === selectedUid || state.items().some((item) => item.uid === selectedUid);
  }

  private getState(lens: NavLens): LensState {
    return lens === 'foundation' ? this.foundationState : this.projectState;
  }

  private selectedContext(lens: NavLens): ProjectContext | null {
    return lens === 'foundation' ? this.projectContextService.selectedFoundation() : this.projectContextService.selectedProject();
  }

  /** A non-empty `?project=` — the slug the guard resolves; an empty one does not count (see applyDefaultSelection). */
  private hasExplicitProjectSlug(): boolean {
    return !!this.router.parseUrl(this.router.url).queryParams['project'];
  }

  private notifyLoadFailed(): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Unable to load',
      detail: 'We were unable to load your data. Please try again in a moment.',
    });
  }

  private applyDefaultSelection(lens: NavLens, page: LensPage): void {
    const state = this.getState(lens);
    // A request can still be current for its list after the user leaves that lens. Its default pick no longer owns navigation.
    if (this.lensService.activeLens() !== lens) {
      state.pendingDefaultSelection.set(false);
      return;
    }
    const queryParams = this.router.parseUrl(this.router.url).queryParams;
    // Key presence drives URL writes (#949): do not inject ?project= onto entity URLs that omit it.
    // Slug truthiness drives skip: empty `?project=` matches the guard (`if (!slug)`) and must not
    // suppress default selection.
    const syncUrl = 'project' in queryParams;
    const hasExplicitProjectSlug = !!queryParams['project'];
    const existing = this.selectedContext(lens);

    if (page.items.length === 0) {
      // Client-side filtering (e.g. hiding foundations from the project lens) can empty a page
      // even when more upstream pages remain — keep paginating rather than redirecting users
      // to Me lens for a page boundary that the upstream didn't know about.
      if (page.nextPageToken && !page.upstreamFailed) {
        this.loadNextPage(lens);
        return;
      }
      state.pendingDefaultSelection.set(false);
      // Same skip policy as the non-empty path: a non-empty `?project=` (#2697) or an already-
      // resolved entity context (#960) is authoritative even when this lens page is empty.
      // Still surface a fetch failure, but do not clear context or redirect to Me.
      if (shouldSkipNavDefaultSelection(hasExplicitProjectSlug, existing?.uid)) {
        if (page.upstreamFailed) {
          this.notifyLoadFailed();
        }
        return;
      }
      if (lens === 'foundation') {
        this.projectContextService.clearFoundation();
      } else {
        this.projectContextService.clearProject();
      }
      this.handleEmptyLensResponse(lens, page);
      return;
    }

    state.pendingDefaultSelection.set(false);

    // Preserve an explicit selection (e.g., Me lens → Open) — selected_uid ensures it's in the page.
    // `?project=` deep links are also authoritative even when missing from this first page (#2697).
    // Entity pages without `?project=` keep syncEntityProjectContext (#960).
    if (shouldSkipNavDefaultSelection(hasExplicitProjectSlug, existing?.uid)) {
      return;
    }

    const priority = lens === 'foundation' ? BOARD_SCOPED_PERSONA_PRIORITY : PROJECT_SCOPED_PERSONA_PRIORITY;
    const defaultItem = this.pickItemByPersonaPriority(page.items, priority);
    const context = lensItemToProjectContext(defaultItem);
    if (lens === 'foundation') {
      this.projectContextService.setFoundation(context, syncUrl);
    } else {
      this.projectContextService.setProject(context, syncUrl);
    }
  }

  /** Prefer items where the user holds an in-priority persona, in persona-array order; fall back to the first item. */
  private pickItemByPersonaPriority(items: LensItem[], priority: readonly PersonaType[]): LensItem {
    const personaProjects = this.personaService.personaProjects();
    for (const persona of priority) {
      const projects = personaProjects[persona] ?? [];
      for (const project of projects) {
        const match = items.find((item) => item.uid === project.projectUid);
        if (match) return match;
      }
    }
    return items[0];
  }

  /** First project UID of the highest-priority persona the user holds for this lens, or null. */
  private getPriorityUid(lens: NavLens): string | null {
    const priority = lens === 'foundation' ? BOARD_SCOPED_PERSONA_PRIORITY : PROJECT_SCOPED_PERSONA_PRIORITY;
    const personaProjects = this.personaService.personaProjects();
    for (const persona of priority) {
      const projects = personaProjects[persona] ?? [];
      if (projects.length > 0) return projects[0].projectUid;
    }
    return null;
  }

  private handleEmptyLensResponse(lens: NavLens, page: LensPage): void {
    const toast = page.upstreamFailed
      ? { severity: 'error', summary: 'Unable to load', detail: 'We were unable to load your data. Please try again in a moment.' }
      : {
          severity: 'info',
          summary: 'No access',
          detail: `You do not have access to any ${lens === 'foundation' ? 'foundations' : 'projects'}.`,
        };

    this.messageService.add(toast);
    this.lensService.setLens('me');
    this.router.navigate([LENS_DEFAULT_ROUTES.me]);
  }

  private createLensState(lens: NavLens): LensState {
    const searchTerm = signal<string>('');
    const resultsTerm = signal<string>('');
    const loading = signal<boolean>(false);
    const loaded = signal<boolean>(false);
    const nextPageToken = signal<string | null>(null);
    const pendingDefaultSelection = signal<boolean>(false);
    const generation = signal<number>(0);
    const expiresAt = signal<number>(0);
    const browseSelectedUid = signal<string | null>(null);
    const loadMore$ = new Subject<string>();
    const reload$ = new Subject<NavLensItemsTrigger>();

    const items = this.initItems(lens, {
      searchTerm,
      resultsTerm,
      loading,
      loaded,
      nextPageToken,
      pendingDefaultSelection,
      generation,
      expiresAt,
      browseSelectedUid,
      loadMore$,
      reload$,
    });
    const hasMore = computed(() => nextPageToken() !== null);

    return {
      searchTerm,
      resultsTerm,
      items,
      loading,
      loaded,
      nextPageToken,
      hasMore,
      pendingDefaultSelection,
      generation,
      loadMore$,
      reload$,
      expiresAt,
      browseSelectedUid,
    };
  }

  private initContextReady(lens: NavLens): Signal<boolean> {
    const loaded = this.getState(lens).loaded;
    return computed(() => !!this.selectedContext(lens) || loaded());
  }

  private initItems(
    lens: NavLens,
    state: Pick<
      LensState,
      | 'searchTerm'
      | 'resultsTerm'
      | 'loading'
      | 'loaded'
      | 'nextPageToken'
      | 'pendingDefaultSelection'
      | 'generation'
      | 'expiresAt'
      | 'browseSelectedUid'
      | 'loadMore$'
      | 'reload$'
    >
  ): Signal<LensItem[]> {
    const { searchTerm, resultsTerm, loading, loaded, nextPageToken, pendingDefaultSelection, generation, expiresAt, browseSelectedUid, loadMore$, reload$ } =
      state;
    // skip(1) drops toObservable's initial replay so fetches only fire on user search input.
    // Clearing the search box (term becomes blank) is itself a transition back to browsing, so
    // favorites must be re-injected then too — not just on an explicit reload$ (GH-3453).
    const searchTriggered$ = toObservable(searchTerm).pipe(
      skip(1),
      debounceTime(NAV_SEARCH_DEBOUNCE_MS),
      distinctUntilChanged(),
      map((term) => ({ term, trigger: 'search' as NavLensItemsTrigger }))
    );
    const reloadTriggered$ = reload$.pipe(map((trigger) => ({ term: searchTerm(), trigger })));

    // Only inject the selected uid/favorites when no search is active — during search the user's
    // intent is "filter this list", not "keep my selection/favorites pinned", so injection would
    // surface non-matching rows (GH-2995, GH-3453). A search being cleared injects favorites but not the selection.
    // Favorites load asynchronously (a preference GET), so every blank-term first page — a browse load or a cleared
    // search — waits for them to settle before it builds its params, and one request then carries `favorited_uids`
    // (GH-3453, #6981). A failed favorites load counts as settled. Both sources share this one `switchMap`, so a newer
    // search or clear supersedes a pending wait instead of the wait re-running the search once favorites settle, and
    // repeat requests while waiting still send a single request.
    const firstPage$ = merge(searchTriggered$, reloadTriggered$).pipe(
      switchMap(({ term, trigger }) => {
        // Invalidate old continuations and show loading for the whole transition, including the favorites wait.
        generation.update((g) => g + 1);
        loading.set(true);
        const browsing = !term.trim();
        const params$: Observable<Pick<LensPageRequest, 'selectedUid' | 'favoritedUids'>> = browsing
          ? this.favoritesSettled$.pipe(
              map(() => ({
                selectedUid: trigger === 'search' ? null : this.getSelectedUidForLens(lens),
                favoritedUids: [...this.favoriteProjectsService.state().data],
              }))
            )
          : of({ selectedUid: null, favoritedUids: null });
        return params$.pipe(
          switchMap(({ selectedUid, favoritedUids }) => {
            return this.fetchSinglePage(lens, {
              term,
              pageToken: null,
              loading,
              reset: true,
              generation: generation(),
              activeGeneration: generation,
              selectedUid,
              favoritedUids,
              trigger,
            });
          })
        );
      })
    );

    // Continue with the term the cursor belongs to, not the term being typed. `nextPageToken` is
    // set by the page that also set `resultsTerm`, so the two always describe the same query;
    // pairing the cursor with a newer `searchTerm` would append results from one query onto
    // another. The newer term gets its own reset fetch once the debounce fires.
    const nextPage$ = loadMore$.pipe(
      switchMap((token) =>
        this.fetchSinglePage(lens, {
          term: resultsTerm(),
          pageToken: token,
          loading,
          reset: false,
          generation: generation(),
          activeGeneration: generation,
          selectedUid: null,
          favoritedUids: null,
          trigger: 'more',
        })
      )
    );

    return toSignal(
      merge(firstPage$, nextPage$).pipe(
        // Drop responses from a superseded generation (e.g., a scroll fetch that lands after a new search reset).
        filter(({ generation: pageGen }) => pageGen === generation()),
        tap(({ term }) => resultsTerm.set(term)),
        tap(({ page, term, trigger, selectedUid }) => {
          nextPageToken.set(page.nextPageToken);
          loaded.set(true);
          if (page.reset) {
            // Only a successful browse first page may be reused (#6981); a search or a failure leaves the list expired.
            expiresAt.set(!term.trim() && !page.upstreamFailed ? Date.now() + NAV_LENS_ITEMS_CACHE_TTL_MS : 0);
            browseSelectedUid.set(selectedUid);
          } else if (page.upstreamFailed) {
            // The BFF can report a failed continuation in a successful HTTP response. Keep the rows but do not reuse the incomplete list.
            expiresAt.set(0);
          }
          // Pending stays alive across pages so a first page emptied by client-side filtering
          // can auto-fetch the next page and still drive default-selection; applyDefaultSelection
          // is responsible for clearing the flag once a default is chosen or pages are exhausted.
          if (pendingDefaultSelection()) {
            this.applyDefaultSelection(lens, page);
          } else if (page.reset && page.upstreamFailed && (trigger === 'open' || trigger === 'prefetch')) {
            // The default pick toasts its own failures; a selector load that fails says so where the list was needed.
            this.notifyLoadFailed();
          }
        }),
        map(({ page }) => page),
        // Dedupe by uid when appending next pages — an injected selected item can also appear in a later page.
        scan((acc: LensItem[], page: LensPage) => {
          if (page.reset) return page.items;
          const seen = new Set(acc.map((item) => item.uid));
          return [...acc, ...page.items.filter((item) => !seen.has(item.uid))];
        }, [])
      ),
      { initialValue: [] as LensItem[] }
    );
  }

  private fetchSinglePage(lens: NavLens, request: LensPageRequest): Observable<TaggedLensPage> {
    const { term, pageToken, loading, reset, generation, activeGeneration, selectedUid, favoritedUids, trigger } = request;
    loading.set(true);
    // Only this request's generation may clear the loading flag — otherwise a superseded fetch
    // landing after a new search could drop the spinner while the newer request is still in-flight.
    const clearLoadingIfActive = (): void => {
      if (activeGeneration() === generation) loading.set(false);
    };
    return this.fetchPage(lens, term, pageToken, selectedUid, favoritedUids, trigger).pipe(
      map((response) => ({ page: this.toLensPage(response, reset), generation, term, trigger, selectedUid })),
      tap(clearLoadingIfActive),
      catchError((error: unknown) => {
        // Both HTTP transport and upstream failures must settle a pending default pick.
        console.error('[navigation] lens-items load failed', { lens, trigger, reset, error });
        const state = this.getState(lens);
        const activeContinuation = !reset && activeGeneration() === generation;
        const settleDefault = activeContinuation && state.pendingDefaultSelection();
        if (activeContinuation) {
          // An empty-list sentinel is recreated when loading ends. Drop the failed cursor first so it cannot retry
          // automatically; expiring the browse cache lets the next explicit open start a fresh request.
          state.nextPageToken.set(null);
          state.expiresAt.set(0);
          if (!settleDefault && !state.items().length) {
            this.notifyLoadFailed();
          }
        }
        clearLoadingIfActive();
        if (reset || settleDefault) {
          return of({
            page: { items: [], nextPageToken: null, upstreamFailed: true, reset },
            generation,
            term,
            trigger,
            selectedUid,
          });
        }
        return EMPTY;
      })
    );
  }

  private fetchPage(
    lens: NavLens,
    term: string,
    pageToken: string | null,
    selectedUid: string | null,
    favoritedUids: string[] | null,
    trigger: NavLensItemsTrigger
  ): Observable<LensItemsResponse> {
    let params = new HttpParams().set('lens', lens);
    if (pageToken) {
      params = params.set('page_token', pageToken);
    }
    if (term.trim()) {
      params = params.set('name', term.trim());
    }
    if (selectedUid && !pageToken) {
      params = params.set('selected_uid', selectedUid);
    }
    if (favoritedUids?.length && !pageToken) {
      params = params.set('favorited_uids', favoritedUids.join(','));
    }
    // Telemetry only (#6981): the BFF records the page's route pattern and the trigger on the request span.
    const headers = new HttpHeaders({
      [NAV_LENS_ITEMS_ROUTE_HEADER]: navRoutePattern(this.router.routerState.snapshot.root),
      [NAV_LENS_ITEMS_TRIGGER_HEADER]: trigger,
    });
    return this.http.get<LensItemsResponse>('/api/nav/lens-items', { params, headers });
  }

  private getSelectedUidForLens(lens: NavLens): string | null {
    return this.selectedContext(lens)?.uid ?? this.getPriorityUid(lens);
  }

  private toLensPage(response: LensItemsResponse, reset: boolean): LensPage {
    return {
      items: this.applyVisibilityFilters(response.items, response.lens),
      nextPageToken: response.next_page_token,
      upstreamFailed: response.upstream_failed,
      reset,
    };
  }

  // Foundations have their own lens — drop them from the project dropdown for users
  // who can switch to the foundation lens so the two dropdowns don't duplicate entries.
  private applyVisibilityFilters(items: LensItem[], lens: NavLens): LensItem[] {
    if (lens !== 'project') return items;
    const foundationVisible = this.lensService.availableLenses().some((option) => option.id === 'foundation');
    if (!foundationVisible) return items;
    return items.filter((item) => !item.isFoundation);
  }
}
