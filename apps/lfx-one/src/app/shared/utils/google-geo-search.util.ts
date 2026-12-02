// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { GOOGLE_ADS_GEO_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import { GoogleAdsGeoTargetSearchResult, GoogleAdsGeoTargetSearchState } from '@lfx-one/shared/interfaces';
import { catchError, map, Observable, of, startWith, switchMap, timer } from 'rxjs';

/** Inputs for createGoogleGeoSearchState. */
export interface GoogleGeoSearchOptions {
  /** The picker's latest query text, already trimmed and cut to upstream's length. */
  query: Signal<string>;
  /** The active project; blank means no search. */
  projectSlug: Signal<string>;
  /** Whether the picker is offered at all. */
  available: Signal<boolean>;
  search: (projectSlug: string, query: string) => Observable<GoogleAdsGeoTargetSearchResult>;
}

/**
 * A Google location picker's search, debounced off its query and answered as a state rather than a
 * bare list, so the template can tell "nothing matched" from "the search failed". Shared by the
 * targeted-locations picker and the excluded-locations picker (#6554). Call it in an injection
 * context, such as a field initializer.
 *
 * The delay sits INSIDE the outer `switchMap`, not before it. Every new query therefore cancels the
 * request still in flight for the previous one and clears its rows at once (`startWith`), and only
 * then waits out the debounce. With `debounceTime` in front instead, the old request stayed
 * subscribed for the whole pause and its answer — for text the operator had already changed — could
 * land as pickable rows. A blank query, no active project, or the picker not being offered answers
 * the empty state without a request, the last because a query typed before the capability flipped
 * off must not reach a 404 route.
 *
 * The project and the availability are read INSIDE the trigger, not at search time, so a foundation
 * switch or the capability going away cancels a search mid-debounce and clears its answer, rather
 * than finishing it for the previous project and showing that on the next open.
 */
export function createGoogleGeoSearchState(options: GoogleGeoSearchOptions): Signal<GoogleAdsGeoTargetSearchState> {
  // A FRESH object every time, never one shared constant: `toSignal` drops an update equal by
  // reference to the last, so a second blank completion would set no new suggestions and leave
  // PrimeNG in its loading state with no request out.
  const idle = (): GoogleAdsGeoTargetSearchState => ({ suggestions: [], truncated: false, failed: false, pending: false });
  const trigger = computed(() => ({ query: options.query(), projectSlug: options.projectSlug(), available: options.available() }));
  return toSignal(
    toObservable(trigger).pipe(
      switchMap(({ query, projectSlug, available }) => {
        if (query === '' || projectSlug === '' || !available) return of(idle());
        return timer(GOOGLE_ADS_GEO_SEARCH_DEBOUNCE_MS).pipe(
          switchMap(() =>
            options.search(projectSlug, query).pipe(
              map((result): GoogleAdsGeoTargetSearchState => ({ suggestions: result.suggestions, truncated: result.truncated, failed: false, pending: false })),
              catchError(() => of<GoogleAdsGeoTargetSearchState>({ suggestions: [], truncated: false, failed: true, pending: false }))
            )
          ),
          startWith<GoogleAdsGeoTargetSearchState>({ suggestions: [], truncated: false, failed: false, pending: true })
        );
      })
    ),
    { initialValue: idle() }
  );
}
