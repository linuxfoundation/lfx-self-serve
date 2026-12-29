// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ViewportScroller } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, NavigationCancel, NavigationError, NavigationSkipped, NavigationStart, Router, Scroll } from '@angular/router';
import { filter, take, takeWhile, tap } from 'rxjs';

/** Writes the open tab of an admin or mentor program page into the URL, so Back from a mentee's details, or a refresh, lands on it again. */
@Injectable({ providedIn: 'root' })
export class ProgramTabUrlService {
  private readonly router = inject(Router);
  private readonly viewportScroller = inject(ViewportScroller);

  /** Replaces the history entry, keeping the rest of the query, and leaves the page scrolled where it is. */
  public write(route: ActivatedRoute, queryParams: Record<string, string>): void {
    this.keepScroll();
    void this.router.navigate([], { relativeTo: route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** The router scrolls to the top after every navigation (`scrollPositionRestoration: 'top'`), one that only moves the query too. */
  private keepScroll(): void {
    const position = this.viewportScroller.getScrollPosition();
    let navigationId: number | null = null;
    this.router.events
      .pipe(
        tap((event) => {
          // The next navigation to start is the one `write` is about to make.
          if (navigationId === null && (event instanceof NavigationStart || event instanceof NavigationSkipped)) navigationId = event.id;
        }),
        takeWhile((event) => !((event instanceof NavigationCancel || event instanceof NavigationError) && event.id === navigationId)),
        filter((event) => event instanceof Scroll && event.routerEvent.id === navigationId),
        take(1)
      )
      // A microtask lands after the router's own scroll, whichever subscribed first, and before paint.
      .subscribe(() => queueMicrotask(() => this.viewportScroller.scrollToPosition(position, { behavior: 'instant' })));
  }
}
