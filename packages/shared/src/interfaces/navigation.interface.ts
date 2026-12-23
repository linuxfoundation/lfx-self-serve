// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Signal, WritableSignal } from '@angular/core';
import type { Subject } from 'rxjs';

import type { NAV_LENS_ITEMS_TRIGGERS } from '../constants/lens.constants';
import type { Lens } from './lens.interface';

export type NavLens = Extract<Lens, 'foundation' | 'project'>;

/** What started a `/api/nav/lens-items` request (#6981). Derived from {@link NAV_LENS_ITEMS_TRIGGERS}. */
export type NavLensItemsTrigger = (typeof NAV_LENS_ITEMS_TRIGGERS)[number];

export interface LensItem {
  uid: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  isFoundation: boolean;
  /** Formation sub-stage label from `getFormationSubStageLabel`, or `null` outside Formation. */
  formationSubStage: string | null;
}

export interface LensItemsResponse {
  items: LensItem[];
  next_page_token: string | null;
  upstream_failed: boolean;
  lens: NavLens;
}

/** `reset=true` marks a fresh first page vs. an append emission. */
export interface LensPage {
  items: LensItem[];
  nextPageToken: string | null;
  upstreamFailed: boolean;
  reset: boolean;
}

/** One `/api/nav/lens-items` page request inside NavigationService's fetch pipeline. */
export interface LensPageRequest {
  /** The search term (blank while browsing). */
  term: string;
  /** Continuation cursor; `null` for a first (reset) page. */
  pageToken: string | null;
  /** The lens's loading flag, cleared only by the request of the active generation. */
  loading: WritableSignal<boolean>;
  /** True for a first page that replaces the list; false for an appended load-more page. */
  reset: boolean;
  /** The generation this request was dispatched under. */
  generation: number;
  /** The lens's current generation, read when the response lands. */
  activeGeneration: Signal<number>;
  selectedUid: string | null;
  favoritedUids: string[] | null;
  /** What started the request, sent as the attribution header (#6981). */
  trigger: NavLensItemsTrigger;
}

/** Carries the dispatch generation so stale responses can be filtered out of the merged stream. */
export interface TaggedLensPage {
  page: LensPage;
  generation: number;
  /** The search term this page was fetched for, so consumers can tell what the current items represent. */
  term: string;
  /** What started the request (#6981) — decides whether a failed browse load toasts. */
  trigger: NavLensItemsTrigger;
  /** The `selected_uid` a first page was fetched with (`null` when none was sent), so a cached list knows whom it covers. */
  selectedUid: string | null;
}

export interface GetLensItemsParams {
  lens: NavLens;
  pageToken?: string;
  name?: string;
  /** Ensure this project UID is included in the first-page response even if it would otherwise fall outside it. */
  selectedUid?: string;
  /**
   * Ensure these favorited UIDs are included in the first-page response even if they'd otherwise
   * fall outside it — nav lens items are paginated, so a favorite outside the natural first page
   * would never float to the top of the browse list client-side (GH-3453).
   */
  favoritedUids?: string[];
}

/** Upstream query-service params for lens-item lookups. */
export interface LensItemsQuery {
  type: 'project';
  /** AND — all terms must match (e.g. `['funding:Funded', 'funding_model:Membership']`). */
  filters: string[];
  /** OR — at least one term must match (e.g. `['stage:Active', 'stage:Formation - Engaged']`). Combined with `filters` via AND. */
  filters_or?: string[];
  /** `best_match` opts into upstream `_score` (TF/IDF + bool_prefix) ordering — meaningful only with `name`. */
  sort: 'name_asc' | 'best_match';
  page_token?: string;
  name?: string;
}

/** Internal per-lens reactive state container used by NavigationService. */
export interface LensState {
  searchTerm: WritableSignal<string>;
  /**
   * The term the currently-held `items` were actually fetched for. Trails `searchTerm` by the
   * search debounce plus request latency, so consumers that need to know what the visible list
   * represents — rather than what the user has typed — must read this one.
   */
  resultsTerm: WritableSignal<string>;
  items: Signal<LensItem[]>;
  loading: WritableSignal<boolean>;
  loaded: WritableSignal<boolean>;
  nextPageToken: WritableSignal<string | null>;
  hasMore: Signal<boolean>;
  loadMore$: Subject<string>;
  /** Starts a browse (first-page) load; carries what started it for the attribution header (#6981). */
  reload$: Subject<NavLensItemsTrigger>;
  /**
   * Epoch ms until which the loaded browse list may be reused instead of fetched again (#6981). Set when a blank-term
   * first page lands without an upstream failure; 0 means expired.
   */
  expiresAt: WritableSignal<number>;
  /**
   * The `selected_uid` the loaded browse list was fetched with (#6981). The BFF injects that uid when it can, so a list
   * fetched for the current selection is reusable even when the selection could not be listed.
   */
  browseSelectedUid: WritableSignal<string | null>;
  pendingDefaultSelection: WritableSignal<boolean>;
  /** Incremented on every reset; nextPage emissions tagged with the current value at dispatch. Stale pages are dropped. */
  generation: WritableSignal<number>;
}
