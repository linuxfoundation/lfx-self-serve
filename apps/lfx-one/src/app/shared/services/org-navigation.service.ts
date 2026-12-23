// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Injector, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router } from '@angular/router';
import { LENS_DEFAULT_ROUTES, ORG_ROLE_AUTHORITY_ORDER, ORG_SELECTOR_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import { Account, OrgItem, OrgItemsResponse, OrgListPage, OrgListState, TaggedOrgListPage } from '@lfx-one/shared/interfaces';
import { filterOrgItemsByName, isActiveStatus, sortOrgItemsByName } from '@lfx-one/shared/utils';
import { MessageService } from 'primeng/api';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  from,
  map,
  merge,
  Observable,
  of,
  scan,
  skip,
  Subject,
  Subscription,
  switchMap,
  take,
  tap,
  timeout,
} from 'rxjs';

import { AccountContextService } from './account-context.service';
import { OrgClaOnlyAccessService } from './org-cla-only-access.service';
import { OrgLensViewModeService } from './org-lens-view-mode.service';
import { OrgLensNavigationService } from './org-lens-navigation.service';
import { LensService } from './lens.service';
import { OrgRoleGrantsService } from './org-role-grants.service';

/** Client state machine for the org-selector — single-state mirror of NavigationService (research.md D-002) with generation race-guard + uid dedup on scroll. */
@Injectable({
  providedIn: 'root',
})
export class OrgNavigationService {
  /** Hang-up for the one CLA-only request per reload: the same 10s ceiling as `ORG_SEARCH_TIMEOUT_MS`. A hang reads as a failed lookup. */
  private static readonly claOnlyFetchTimeoutMs = 10_000;

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly lensService = inject(LensService);
  private readonly messageService = inject(MessageService);
  private readonly accountContextService = inject(AccountContextService);
  private readonly orgLensNavigation = inject(OrgLensNavigationService);
  private readonly injector = inject(Injector);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  private readonly claOnlyAccess = inject(OrgClaOnlyAccessService);
  private readonly viewMode = inject(OrgLensViewModeService);
  private readonly destroyRef = inject(DestroyRef);

  /** Written by the first-page tap inside `createOrgListState`, so it is declared before `state`. */
  private readonly firstPageLandedGenerationInternal = signal<number>(0);
  private readonly firstPagePinnedUidInternal = signal<string | null>(null);

  /**
   * M3 — a grant holder's CLA-only rows, from the one `cla_only=1` request per reload, unfiltered.
   * Declared before `state` because its pipeline writes them.
   */
  private readonly claOnlyRows = signal<OrgItem[]>([]);
  private readonly claOnlyStatus = signal<'idle' | 'pending' | 'settled'>('idle');
  private readonly claOnlyFailed = signal<boolean>(false);
  /** Bumped by every reload, so an answer requested before it is dropped. */
  private readonly claOnlyGeneration = signal<number>(0);
  private readonly claOnlyFetch$ = new Subject<number>();
  /** The term the displayed first page was fetched with; the CLA-only rows filter by it rather than by the live input. */
  private readonly pageTerm = signal<string>('');

  private readonly state: OrgListState = this.createOrgListState();

  /**
   * The trimmed term the displayed rows were fetched with: set when a search's first page lands and kept while later
   * pages of the same search append. A live input that differs means that search's rows have not landed yet.
   */
  public readonly displayedTerm: Signal<string> = this.pageTerm.asReadonly();

  /** The one deferred `'default'` address write waiting for the router to go idle, if any. */
  private pendingDefaultWrite: Subscription | null = null;
  /** The one first-page decision still waiting for the grant set to settle (`whenGrantsSettled`): a default selection or the empty-list handling (#2961). Cleared when it fires, when a newer decision supersedes it, or when `resetAndReload` starts a new page. */
  private pendingDefaultSelectionSub: Subscription | null = null;

  /** Lazy hint passed on first-load to surface the cookie-restored selection (the org account id / SFID). */
  private restoredSelectedUid: string | null = null;

  /** The held rows, then the CLA-only rows the caller does not hold, filtered and ordered as the BFF orders its own. */
  public readonly items: Signal<OrgItem[]> = computed(() => {
    const held = this.state.items();
    const claOnly = this.claOnlyRows();
    if (claOnly.length === 0) return held;
    const heldUids = new Set(held.map((item) => item.uid));
    const term = this.pageTerm();
    return [
      ...held,
      ...sortOrgItemsByName(
        filterOrgItemsByName(
          claOnly.filter((item) => !heldUids.has(item.uid)),
          term
        ),
        term
      ),
    ];
  });
  public readonly loading: Signal<boolean> = this.state.loading;
  public readonly loaded: Signal<boolean> = this.state.loaded;
  public readonly hasMore: Signal<boolean> = this.state.hasMore;
  public readonly upstreamFailed: Signal<boolean> = computed(() => this.state.upstreamFailed() || this.claOnlyFailed());
  /** M3 — the CLA-only rows are still on their way, so the list is not yet complete. */
  public readonly claOnlyPending: Signal<boolean> = computed(() => this.claOnlyStatus() === 'pending');
  /**
   * M3 — a non-staff grant holder's selection is not decided yet: no first page has landed, or the
   * bootstrap page is still waiting to record it. Their CLA-only companies arrive only in the deferred
   * rows, so until then a selection they do not hold may still be one of them.
   */
  public readonly selectionUndecided: Signal<boolean> = computed(() => this.holdsLensGrant() && (!this.state.loaded() || this.state.pendingDefaultSelection()));
  /** First-page fetch generation: bumped by every search, reset and refresh; a superseded fetch cannot clear `loading`. */
  public readonly generation: Signal<number> = this.state.generation.asReadonly();
  /**
   * Generation of the last first page that landed (success or the empty page a failed reset emits).
   * Next-page fetches reuse the active generation, so `loading` alone cannot tell "the first page is
   * still in flight" from "the viewer is scrolling"; this can.
   */
  public readonly firstPageLandedGeneration: Signal<number> = this.firstPageLandedGenerationInternal.asReadonly();
  /** The `selected_uid` the last first page was fetched with: the cookie's company before any selection is recorded (#5804). */
  public readonly firstPagePinnedUid: Signal<string | null> = this.firstPagePinnedUidInternal.asReadonly();

  public constructor() {
    this.claOnlyFetch$
      .pipe(
        switchMap((claOnlyGeneration) =>
          this.http.get<OrgItemsResponse>('/api/nav/org-items', { params: new HttpParams().set('cla_only', '1') }).pipe(
            map((response): OrgItemsResponse | null => response),
            timeout({ first: OrgNavigationService.claOnlyFetchTimeoutMs, with: () => of(null) }),
            catchError(() => of(null)),
            map((response) => ({ claOnlyGeneration, response }))
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ claOnlyGeneration, response }) => {
        if (claOnlyGeneration !== this.claOnlyGeneration()) return;
        this.claOnlyRows.set(response?.items ?? []);
        this.claOnlyFailed.set(!response || response.upstream_failed);
        this.claOnlyStatus.set('settled');
      });
  }

  public searchTerm(): WritableSignal<string> {
    return this.state.searchTerm;
  }

  public setSearchTerm(term: string): void {
    this.state.searchTerm.set(term);
  }

  public loadNextPage(): void {
    const token = this.state.nextPageToken();
    if (!token || this.state.loading()) return;
    this.state.loadMore$.next(token);
  }

  /** Triggers a fresh first-page fetch; the optional org account id (SFID) pins the cookie-restored selection at the top via the BFF `selected_uid` injection. */
  public resetAndReload(selectedUid?: string | null): void {
    if (selectedUid) {
      this.restoredSelectedUid = selectedUid;
    }
    // A reload supersedes a default still waiting on grants from the previous page: that page is
    // no longer the answer, and the new page's own pending selection decides.
    this.pendingDefaultSelectionSub?.unsubscribe();
    this.pendingDefaultSelectionSub = null;
    this.state.pendingDefaultSelection.set(true);
    this.state.reload$.next();
  }

  /**
   * Spec 053 Retry — re-fetch the first page **without** bootstrap semantics: the page that lands is
   * not allowed to default-select another organization or clear the current one (`clearAccount`), which
   * `resetAndReload` arms through `pendingDefaultSelection`. Retry's contract is "try the same thing
   * again"; a first page that comes back empty mid-outage must leave the viewer's selection exactly
   * where it was (FR-022–FR-024 silent-substitution rule).
   *
   * One qualification: a bootstrap still in flight keeps its own pending intent — the flag is left
   * untouched, never forced either way — so the refreshed page (which supersedes the bootstrap's
   * request) is consumed under the bootstrap's semantics, exactly as the bootstrap's own page would
   * have been. The guarantee above is therefore "Retry adds no selection semantics of its own".
   *
   * Returns the generation of the fetch it started (bumped synchronously by the first-page pipeline),
   * so a caller can tell its own fetch apart from a later search or reset.
   */
  public refreshList(selectedUid?: string | null): number {
    if (selectedUid) {
      this.restoredSelectedUid = selectedUid;
    }
    this.state.reload$.next();
    return this.state.generation();
  }

  private createOrgListState(): OrgListState {
    const searchTerm = signal<string>('');
    const loading = signal<boolean>(false);
    const loaded = signal<boolean>(false);
    const nextPageToken = signal<string | null>(null);
    const upstreamFailed = signal<boolean>(false);
    const pendingDefaultSelection = signal<boolean>(false);
    const generation = signal<number>(0);
    const loadMore$ = new Subject<string>();
    const reload$ = new Subject<void>();

    const items = this.initItems(searchTerm, loading, loaded, nextPageToken, upstreamFailed, pendingDefaultSelection, generation, loadMore$, reload$);
    const hasMore = computed(() => nextPageToken() !== null);

    return {
      searchTerm,
      items,
      loading,
      loaded,
      nextPageToken,
      hasMore,
      upstreamFailed,
      pendingDefaultSelection,
      generation,
      loadMore$,
      reload$,
    };
  }

  private initItems(
    searchTerm: WritableSignal<string>,
    loading: WritableSignal<boolean>,
    loaded: WritableSignal<boolean>,
    nextPageToken: WritableSignal<string | null>,
    upstreamFailed: WritableSignal<boolean>,
    pendingDefaultSelection: WritableSignal<boolean>,
    generation: WritableSignal<number>,
    loadMore$: Subject<string>,
    reload$: Subject<void>
  ): Signal<OrgItem[]> {
    // skip(1) drops toObservable's initial replay so fetches only fire on user search input.
    const searchTriggered$ = toObservable(searchTerm).pipe(
      skip(1),
      debounceTime(ORG_SELECTOR_DEBOUNCE_MS),
      distinctUntilChanged(),
      map((term) => ({ term, selectedUid: null as string | null }))
    );

    // During search, never inject selected_uid — the user's intent is "filter this list",
    // not "keep my selection pinned"; injection would surface a non-matching row.
    const reloadTriggered$ = reload$.pipe(
      switchMap(() => {
        this.resetClaOnlyRows();
        const term = searchTerm();
        if (term.trim()) {
          this.restoredSelectedUid = null;
          return of({ term, selectedUid: null as string | null });
        }

        const selectedUid = this.restoredSelectedUid;
        this.restoredSelectedUid = null;
        return of({ term, selectedUid });
      })
    );

    const firstPage$ = merge(searchTriggered$, reloadTriggered$).pipe(
      switchMap(({ term, selectedUid }) => {
        generation.update((g) => g + 1);
        return this.fetchSinglePage(term, null, loading, true, generation(), generation, selectedUid);
      })
    );

    const nextPage$ = loadMore$.pipe(switchMap((token) => this.fetchSinglePage(searchTerm(), token, loading, false, generation(), generation, null)));

    return toSignal(
      merge(firstPage$, nextPage$).pipe(
        // Drop responses from a superseded generation (e.g. a scroll fetch that lands after a new search reset).
        filter(({ generation: pageGen }) => pageGen === generation()),
        map(({ page }) => page),
        tap((page) => {
          // The cursor this page was fetched with (nextPageToken() still holds it — it's only
          // overwritten below). Comparing it against the cursor this page hands back is how the
          // auto-follow loop tells "the catalogue has more to walk" apart from "upstream is stuck".
          const requestedToken = nextPageToken();
          nextPageToken.set(page.nextPageToken);
          upstreamFailed.set(page.upstreamFailed);
          loaded.set(true);
          if (page.reset) {
            this.firstPageLandedGenerationInternal.set(generation());
            this.firstPagePinnedUidInternal.set(page.pinnedUid ?? null);
            this.pageTerm.set(page.term ?? '');
            // One unfiltered request per reload serves every later search, which filters it here.
            if (page.claOnlyDeferred && this.claOnlyStatus() === 'idle') {
              this.claOnlyStatus.set('pending');
              this.claOnlyFetch$.next(this.claOnlyGeneration());
            }
          }
          if (pendingDefaultSelection()) {
            this.handlePendingSelection(page, pendingDefaultSelection);
          } else {
            // A fresh list answer reconciles the selected company's access markers too, independently of default-selection handling and
            // without changing the selection: a CLA-only row the employee lookup confirmed must drop a stale employee or full-access mode.
            const selectedUid = this.accountContextService.selectedAccount().uid;
            const selectedRow = selectedUid ? page.items.find((item) => item.uid === selectedUid) : undefined;
            if (selectedRow) this.noteRowAccess(selectedRow);
          }
          // A catalogue page can dedupe to zero rows while still carrying a live cursor — the BFF's
          // own skip-ahead has a cap, and the caller-visible page beyond it is empty. No new row means
          // the viewport sentinel is never recreated (it keys off item count), so nothing would ever
          // ask for the next page; paging has to drive itself here instead of waiting on a scroll
          // event that can't happen.
          //
          // Follows as long as the cursor keeps advancing — bounded by the catalogue's finite size,
          // same as manual scrolling would be — and stops only when upstream hands back the exact
          // cursor it was just given, the one case that would otherwise spin forever.
          // A reset page (new search) has no "requested cursor" of its own to compare against —
          // whatever nextPageToken still held was the previous search's leftover, not this one's input.
          const cursorAdvanced = page.reset || page.nextPageToken !== requestedToken;
          if (page.items.length === 0 && page.nextPageToken && !page.upstreamFailed && cursorAdvanced) {
            this.loadNextPage();
          }
        }),
        // Dedupe by uid when appending pages — an injected selected row can also appear in a later page.
        scan((acc: OrgItem[], page: OrgListPage) => {
          if (page.reset) return page.items;
          const seen = new Set(acc.map((item) => item.uid));
          return [...acc, ...page.items.filter((item) => !seen.has(item.uid))];
        }, [])
      ),
      { initialValue: [] as OrgItem[] }
    );
  }

  private fetchSinglePage(
    term: string,
    pageToken: string | null,
    loading: WritableSignal<boolean>,
    reset: boolean,
    pageGeneration: number,
    activeGeneration: Signal<number>,
    selectedUid: string | null
  ): Observable<TaggedOrgListPage> {
    loading.set(true);
    // Only this request's generation may clear the loading flag — a superseded fetch
    // landing after a new search must not drop the spinner while a newer request is in flight.
    const clearLoadingIfActive = (): void => {
      if (activeGeneration() === pageGeneration) loading.set(false);
    };
    return this.fetchPage(term, pageToken, selectedUid).pipe(
      map((response) => ({ page: this.toOrgListPage(response, reset, term.trim(), pageToken ? null : selectedUid), generation: pageGeneration })),
      tap(clearLoadingIfActive),
      catchError(() => {
        // Reset failures emit an empty page so handleEmptyOrgResponse can redirect;
        // scroll-triggered failures stay silent (just lose the spinner). The term is kept so the
        // CLA-only rows stay filtered by the search that failed.
        clearLoadingIfActive();
        if (reset) {
          return of({
            page: { items: [], nextPageToken: null, upstreamFailed: true, reset: true, term: term.trim() },
            generation: pageGeneration,
          } satisfies TaggedOrgListPage);
        }
        return EMPTY;
      })
    );
  }

  private fetchPage(term: string, pageToken: string | null, selectedUid: string | null): Observable<OrgItemsResponse> {
    let params = new HttpParams();
    if (pageToken) {
      params = params.set('page_token', pageToken);
    }
    if (term.trim()) {
      params = params.set('name', term.trim());
    }
    if (selectedUid && !pageToken) {
      params = params.set('selected_uid', selectedUid);
    }
    return this.http.get<OrgItemsResponse>('/api/nav/org-items', { params });
  }

  private toOrgListPage(response: OrgItemsResponse, reset: boolean, term: string, pinnedUid: string | null): OrgListPage {
    return {
      items: response.items,
      nextPageToken: response.next_page_token,
      upstreamFailed: response.upstream_failed,
      reset,
      term,
      claOnlyDeferred: response.cla_only_deferred === true,
      pinnedUid,
    };
  }

  /** The caller is the one the BFF defers CLA-only rows for: not staff, and holding an Org Lens grant. */
  private holdsLensGrant(): boolean {
    const grants = this.orgRoleGrantsService;
    return (
      !grants.isStaff() &&
      (grants.writerSet().size > 0 || grants.auditorSet().size > 0 || grants.inheritedWriterSet().size > 0 || grants.inheritedAuditorSet().size > 0)
    );
  }

  private resetClaOnlyRows(): void {
    this.claOnlyGeneration.update((g) => g + 1);
    this.claOnlyStatus.set('idle');
    this.claOnlyRows.set([]);
    this.claOnlyFailed.set(false);
  }

  /** The page plus the CLA-only rows it does not already hold, unfiltered: the selection is decided on what the caller can reach, not on a search. */
  private withClaOnlyRows(page: OrgListPage): OrgListPage {
    const uids = new Set(page.items.map((item) => item.uid));
    return {
      ...page,
      items: [...page.items, ...this.claOnlyRows().filter((item) => !uids.has(item.uid))],
      upstreamFailed: page.upstreamFailed || this.claOnlyFailed(),
    };
  }

  /** Whether the held page alone could decide wrongly: it is empty, or the selection is not on it and may be a CLA-only row still on its way. */
  private selectionOwedToClaOnlyRows(page: OrgListPage): boolean {
    if (page.items.length === 0) return true;
    const current = this.accountContextService.selectedAccount();
    const uid = current.uid || page.pinnedUid;
    if (!uid) return false;
    return !page.items.some((item) => item.uid === uid || (!!current.accountId && item.accountId === current.accountId));
  }

  /** Fires once per first-page response when a reload is pending; routes empty pages through the FR-004 "No access" toast+redirect. */
  private handlePendingSelection(page: OrgListPage, pendingDefaultSelection: WritableSignal<boolean>): void {
    // M3: a grant holder's CLA-only rows arrive after the held page. A restored CLA-only selection is
    // not on that page, and defaulting there would replace it with a held organization; an empty held
    // page would say "No access" to a CLA Manager. Either waits for the rows, leaving the selection
    // pending so a newer page still decides. A held selection, or none, decides now: a held row always
    // outranks a CLA-only one in the default.
    if (page.claOnlyDeferred && !this.accountContextService.isAdoptedFromAddress()) {
      if (this.claOnlyStatus() === 'settled') {
        this.decidePendingSelection(this.withClaOnlyRows(page), pendingDefaultSelection);
        return;
      }
      if (this.claOnlyStatus() === 'pending' && this.selectionOwedToClaOnlyRows(page)) {
        const claOnlyGeneration = this.claOnlyGeneration();
        this.whenSettled(
          () => this.claOnlyStatus() !== 'pending',
          () => {
            if (claOnlyGeneration !== this.claOnlyGeneration() || !pendingDefaultSelection()) return;
            this.handlePendingSelection(page, pendingDefaultSelection);
          }
        );
        return;
      }
    }
    this.decidePendingSelection(page, pendingDefaultSelection);
  }

  private decidePendingSelection(page: OrgListPage, pendingDefaultSelection: WritableSignal<boolean>): void {
    pendingDefaultSelection.set(false);
    // Spec 050: the organization the address named was access-verified for this viewer by the
    // resolver a moment ago. Whether or not it appears on the first org-items page (inherited or
    // catalogue-only access, an empty assigned list), it stays selected — defaulting here would be
    // the silent substitution deep links remove. Only the *address* pin is honoured here: a default
    // pin (below) came from this very list, so a later authoritative page re-runs the selection —
    // that is how a revoked organization is released instead of kept for the session.
    if (this.accountContextService.isAdoptedFromAddress()) {
      // One exception, and it is about the address rather than the selection. Two selections pin as
      // an address while the URL names no organization — `/org`, or a legacy `/org/{page}`:
      //
      //  - a roll-up restored from the cookie, because nothing may re-default it. The pin alone
      //    leaves the combined view living only in the cookie: the address still reads
      //    `/org/people`, so sharing or reloading that link drops it (#4415 review 7).
      //  - the organization a demotion fell back to, which `applyDemotionFallback` pins for the
      //    same reason. `repointAddressAfterDemotion` corrects a `/org/family-{rootUid}/…` address but no-ops on
      //    a legacy one, which names no organization to correct — so without this the page would
      //    render one organization under `/org/people` and a shared link would not identify it
      //    (#4415, Copilot).
      //
      // `isOnAddressedPage()` is what separates these from a genuine resolver adoption: there the
      // URL already names the organization, so there is nothing to write. The selection stays
      // pinned either way; only the address is written, through the same idle-safe writer every
      // default uses, which takes the legacy-insert path. It is a no-op off `/org/…` entirely
      // (`navigateToSelectedOrg` → `isRewritableOrgAddress`).
      if (!this.orgLensNavigation.isOnAddressedPage()) {
        this.writeDefaultAddress();
      }
      return;
    }
    if (page.items.length === 0) {
      // For LF-team callers an empty list is never a loss of access, so the "No access" toast + cleared
      // selection + redirect would be wrong: it reads as being signed out, and it navigates away from
      // the search box that is the way in. Deliberately not conditioned on the search term being
      // blank: a search typed before the bootstrap response lands can be the response that resolves
      // the pending selection, and an empty result for it would otherwise sign the caller out. A
      // search that matched nothing is reported by the list's own empty state instead. Narrow enough
      // that a genuine upstream failure still reports.
      //
      // #2961: the same holds for an LF contractor. The page explains their empty list
      // (`contractor-no-grant`); the toast would repeat it as employee copy, and clearing the selection
      // would drop the persona-seeded organization the page asks the read gate about.
      //
      // Decided once the role grants have answered: a persona seed can start this list before they do,
      // and reading `isStaff`/`isContractor` early would toast and clear the selection for exactly the
      // callers these exemptions exist for.
      // Like the deferred default below, it re-checks before acting: an address adopted, or a selection
      // made, while it waited wins over clearing it.
      const uidWhenDeferred = this.accountContextService.selectedAccount().uid ?? null;
      this.whenGrantsSettled(() => {
        const now = this.accountContextService.selectedAccount().uid ?? null;
        if (this.accountContextService.isAdoptedFromAddress() || now !== uidWhenDeferred) {
          return;
        }
        if ((this.orgRoleGrantsService.isStaff() || this.orgRoleGrantsService.isContractor()) && !page.upstreamFailed) {
          return;
        }
        this.handleEmptyOrgResponse(page);
      });
      return;
    }

    const current = this.accountContextService.selectedAccount();
    if (current.uid) {
      const match = page.items.find((item) => item.uid === current.uid);
      if (match) {
        // A selection restored from the cookie or a persona seed carries no URL-identity slug; the
        // indexed row's is the one addresses resolve against (spec 050). Apply it whenever the
        // tri-state differs — `undefined` (not known) becomes the row's value or an indexed `null`, a
        // stale slug becomes the current one — so in-app addresses see the indexed segment and the
        // path guard, which keys its no-round-trip shortcut on the slug being *known*, can take it.
        // Compared as normalized slugs, not raw strings: a case-only difference is the same address.
        const indexedSlug = match.slug?.trim().toLowerCase() ?? null;
        const heldSlug = typeof current.slug === 'string' ? current.slug.trim().toLowerCase() : current.slug;
        if (heldSlug !== indexedSlug) {
          this.accountContextService.setIndexedSlug(indexedSlug);
        }
        // M3: with the slug known the path guard skips the resolver, so the row is the only answer
        // the CLA-only shell gets for a restored selection when the role-grants lookup failed.
        this.noteRowAccess(match);
        // Pinned before the address is written (lfx-self-serve#2570): the persona refresh can land
        // between here and the page's render, and for a grant-only (staff) viewer it carries no
        // seeds — unpinned, that resets the selection to the placeholder under the address just
        // written, and the page renders empty for the organization the bar names.
        this.accountContextService.pinSelection('default');
        // Spec 050 US2: a restored selection on a legacy `/org/{page}` address is the same uncopyable
        // bar as a default's — written the same way. A default never touches an addressed page or the
        // not-found dead end, so this is a no-op everywhere but the bare legacy form.
        this.writeDefaultAddress();
        return;
      }
    }

    const restoredClaOnlyItem =
      !current.uid && page.pinnedUid
        ? page.items.find((item) => item.uid === page.pinnedUid && (item.claOnly === true || item.employeeView === true || item.fullAccess === true))
        : undefined;
    if (restoredClaOnlyItem) {
      this.selectDefaultOrg(restoredClaOnlyItem);
      return;
    }

    const matchingAccountItem = current.accountId ? page.items.find((item) => item.accountId === current.accountId) : undefined;
    if (!matchingAccountItem && current.uid && this.orgLensNavigation.isOnAddressedPage()) {
      // The selection is not on this authoritative page, but the address names it. A default from
      // the list would leave that address in place — `writeDefaultAddress` never rewrites an
      // addressed page — with another organization rendering under it: the silent substitution
      // spec 050 exists to prevent. The selection stays what the address names; the data behind it
      // is FGA-gated. Sending a revoked address to `/org/not-found`, as a resolver miss does, is the
      // follow-up (lfx-self-serve#2793).
      return;
    }
    if (matchingAccountItem) {
      this.selectDefaultOrg(matchingAccountItem);
      return;
    }
    // The default ranks rows by the viewer's grants, which arrive on a separate request
    // (`/api/orgs/me/role-grants`) whose landing order against org-items is not guaranteed. Deciding
    // against a not-yet-loaded grant set would silently fall back to the first row — the very bug
    // this ranks against — so the choice waits until grants have settled (loaded, or failed: a
    // failure leaves the sets empty and the membership/list-order bands decide). While it waits, a
    // selection can be made by someone else — the path guard or the EasyCLA return adopting an
    // address, or the viewer picking in the selector — so the deferred default re-checks before it
    // writes: a selection that *changed* since the wait began, or one now pinned by an address, wins
    // over the default. The selection as it was when the wait began does not — that is the one this
    // default is replacing (unlisted on the authoritative page, or the placeholder).
    const uidWhenDeferred = current.uid ?? null;
    this.whenGrantsSettled(() => {
      const now = this.accountContextService.selectedAccount().uid ?? null;
      if (this.accountContextService.isAdoptedFromAddress() || now !== uidWhenDeferred) {
        return;
      }
      this.selectDefaultOrg(this.defaultOrgFrom(page.items));
    });
  }

  private whenGrantsSettled(then: () => void): void {
    this.whenSettled(() => this.orgRoleGrantsService.loaded() || this.orgRoleGrantsService.error() !== null, then);
  }

  private whenSettled(settled: () => boolean, then: () => void): void {
    // A newer first-page decision (default selection or empty-list handling) always supersedes an older
    // one still waiting, whichever path this one takes.
    this.pendingDefaultSelectionSub?.unsubscribe();
    this.pendingDefaultSelectionSub = null;
    if (settled()) {
      then();
      return;
    }
    this.pendingDefaultSelectionSub = toObservable(computed(settled), { injector: this.injector })
      .pipe(filter(Boolean), take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.pendingDefaultSelectionSub = null;
        then();
      });
  }

  /**
   * DR-005 rung 4, "first in the list", refined (lfx-self-serve#2570). DR-005 is the default-organization
   * precedence record in the umbrella workspace:
   * https://github.com/linuxfoundation/workspace-org-lens/blob/main/specs/050-org-lens-deep-link/decisions/DR-005-default-org-precedence.md
   * The list
   * is alphabetical and carries inherited rows beside direct ones, so a bare `/org/overview` for an
   * admin whose only direct grant is the parent organization used to land on an expired, non-member
   * subsidiary that sorted first. The default ranks rows **authority-first**, reading the one shared
   * order the selector's persona badge also reads (`ORG_ROLE_AUTHORITY_ORDER`, LFXV2-3029): direct
   * writer → inherited writer → direct auditor → inherited auditor → no grant (a staff viewer's
   * catalogue). Within the winning
   * band the viewer's own assigned rows come before discovered ones, an active member before other
   * members before non-members, and ties keep the list's own order. A grant set that never loaded
   * (error) leaves every band empty and the membership/list-order rules decide.
   */
  private defaultOrgFrom(items: OrgItem[]): OrgItem {
    const grants = this.orgRoleGrantsService;
    const sets = {
      writerSet: grants.writerSet(),
      inheritedWriterSet: grants.inheritedWriterSet(),
      auditorSet: grants.auditorSet(),
      inheritedAuditorSet: grants.inheritedAuditorSet(),
    };
    const winning = ORG_ROLE_AUTHORITY_ORDER.map(([, set]) => items.filter((item) => sets[set].has(item.uid))).find((band) => band.length > 0) ?? items;
    const assigned = winning.filter((item) => item.isAssigned !== false);
    const band = assigned.length > 0 ? assigned : winning;
    return band.find((item) => item.isMember && isActiveStatus(item.status)) ?? band.find((item) => item.isMember) ?? band[0];
  }

  /**
   * Records a catalogue row's access answers for its company: the CLA-only note (with whether the employee lookup answered) and the employee /
   * full-access modes. An unchecked CLA-only row says nothing about the employee view, so it never erases a held employee or full-access mode.
   */
  private noteRowAccess(item: OrgItem): void {
    this.claOnlyAccess.noteAddressed(item.uid, item.claOnly === true, item.employeeViewChecked === true);
    if (item.claOnly !== true || item.employeeViewChecked === true || item.employeeView === true) {
      this.viewMode.noteAddressed(item.uid, item.employeeView === true);
      this.viewMode.noteFullAccessAddressed(item.uid, item.fullAccess === true);
    }
  }

  private selectDefaultOrg(item: OrgItem): void {
    const account = this.toAccountFromOrgItem(item);
    // M3: recorded before the address is written, for the same path-guard reason as a restored selection.
    this.noteRowAccess(item);
    this.accountContextService.setAccount(account);
    // The default is what the address is written from next, so it is pinned like an adopted one
    // (lfx-self-serve#2570): the persona refresh that lands after this — with no seeds at all for a
    // grant-only viewer — must not replace it. Pinned at selection time, not at the write, because
    // that refresh can also land in the gap before the write; unpinned it would clear the selection,
    // the write would find no segment, and the legacy address would stay put, empty.
    this.accountContextService.pinSelection('default');
    // Fire-and-forget: it settles either way (failures are logged inside and leave the indexed snapshot).
    void this.accountContextService.refreshCanonicalRecord(account);
    // Spec 050 US2: a default picked while already inside Org Lens is written into a legacy address
    // (`/org/{page}` → `/org/{segment}/{page}`) so the bar is copyable from the first paint on. As a
    // default — not a switch — it replaces the entry, never leaves `/org/not-found`, and never
    // overrides an address that already names an organization.
    this.writeDefaultAddress();
  }

  /**
   * The `'default'` re-address reads the router's *current* address. If a navigation is in flight
   * when the org-items page lands (the viewer clicked a link while the bootstrap fetch was pending),
   * that address is the one being left, not the one being entered — so the write waits until the
   * router is idle and then re-reads: a legacy destination still gets its organization, an addressed
   * one is left alone by the default's own rules (and its guard has decided it by then). "Idle", not
   * "first settle event": a guard redirect or a superseding click cancels one navigation and starts
   * the next in the same tick, and `router.url` still names the page being left until that one lands.
   * The router clears its current navigation in the transition's `finalize`, *after* it emits
   * `NavigationEnd`/`Cancel`/`Error` — so idleness is checked one microtask after each settle event,
   * once that finalize has run, and a settle that left another navigation in flight keeps waiting.
   */
  private writeDefaultAddress(): void {
    // One pending write at most: a later bootstrap (selector re-enabled, CLA return) supersedes an
    // earlier one still waiting, so a stale deferred write cannot fire an unrelated re-address later.
    this.pendingDefaultWrite?.unsubscribe();
    this.pendingDefaultWrite = null;
    if (!this.router.getCurrentNavigation()) {
      this.orgLensNavigation.navigateToSelectedOrg('default');
      return;
    }
    this.pendingDefaultWrite = this.router.events
      .pipe(
        filter(
          (event) =>
            event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError || event instanceof NavigationSkipped
        ),
        switchMap(() => from(Promise.resolve())),
        filter(() => !this.router.getCurrentNavigation()),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.pendingDefaultWrite = null;
        this.orgLensNavigation.navigateToSelectedOrg('default');
      });
  }

  private handleEmptyOrgResponse(page: OrgListPage): void {
    // A degraded roll-up is an unknown, not an absence: the grant list is a lower bound because
    // classification failed or hit a cap, so "You do not have access to any organizations" would
    // state as fact the one thing the server could not determine. Reported as an outage instead.
    const toast =
      page.upstreamFailed || this.orgRoleGrantsService.degraded()
        ? { severity: 'error', summary: 'Unable to load', detail: 'We were unable to load your companies. Please try again in a moment.' }
        : { severity: 'info', summary: 'No access', detail: 'You do not have access to any companies.' };

    this.messageService.add(toast);
    this.accountContextService.clearAccount();

    // Spec 022 — when the user is already inside the Org lens (e.g. clicked lens-org or deep-linked
    // to /org/overview), keep them there so they see the empty state instead of bouncing back to /.
    // The redirect-to-/ still fires from other entry points (sidebar background refresh on /), where
    // staying put would be confusing.
    if (this.router.url.startsWith(LENS_DEFAULT_ROUTES.org)) {
      return;
    }

    this.lensService.setLens('me');
    this.router.navigate([LENS_DEFAULT_ROUTES.me]);
  }

  private toAccountFromOrgItem(item: OrgItem): Account {
    return {
      accountId: item.accountId ?? '',
      accountName: item.name,
      membershipTier: '',
      isMember: item.isMember,
      logoUrl: item.logoUrl ?? null,
      uid: item.uid,
      slug: item.slug ?? null,
    };
  }
}
