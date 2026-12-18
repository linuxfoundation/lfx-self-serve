// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, ElementRef, inject, PLATFORM_ID, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { UtcDateRangePipe } from '@pipes/utc-date-range.pipe';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';

import { EMPTY, Observable, switchMap } from 'rxjs';

import { WeeklyBriefArchiveDrawerComponent } from '../weekly-brief-archive-drawer/weekly-brief-archive-drawer.component';

/**
 * The past briefs list in the redesigned group page's drawer. It keeps the v1 archive drawer's paged loading, which it inherits,
 * and loads the next page when the end of the list scrolls into view. Bind `[visible]="true"` to start loading.
 */
@Component({
  selector: 'lfx-group-past-briefs',
  imports: [UiBadgeComponent, UiButtonComponent, UiNoteComponent, UiSkeletonComponent, UiSpinnerComponent, UtcDateRangePipe],
  templateUrl: './group-past-briefs.component.html',
  host: { class: 'block' },
})
export class GroupPastBriefsComponent extends WeeklyBriefArchiveDrawerComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  public constructor() {
    super();
    // Re-observing after each page fires again if the end is still in view.
    toObservable(computed(() => ({ end: this.end()?.nativeElement, count: this.briefs().length })))
      .pipe(
        switchMap(({ end }) => (end && isPlatformBrowser(this.platformId) ? this.inView(end) : EMPTY)),
        takeUntilDestroyed()
      )
      .subscribe(() => this.onLoadMore());
  }

  protected retryLoadMore(): void {
    this.loadMoreError.set(false);
    this.hasMore.set(true);
    this.onLoadMore();
  }

  private inView(element: HTMLElement): Observable<void> {
    return new Observable<void>((subscriber) => {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) subscriber.next();
      });
      observer.observe(element);
      return () => observer.disconnect();
    });
  }
}
