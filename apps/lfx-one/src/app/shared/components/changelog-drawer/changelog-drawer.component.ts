// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CHANGELOG_CONFIG, CHANGELOG_SECTION_BADGES } from '@lfx-one/shared/constants';
import { ChangelogDrawerState, ChangelogRelease } from '@lfx-one/shared/interfaces';
import { ChangelogService } from '@services/changelog.service';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

import { UiBadgeComponent } from '../../uikit/badge/badge.component';
import { UiButtonComponent } from '../../uikit/button/button.component';
import { UiDrawerComponent } from '../../uikit/drawer/drawer.component';
import { UiDrawerService } from '../../uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '../../uikit/empty-state/empty-state.component';
import { UiSkeletonComponent } from '../../uikit/skeleton/skeleton.component';

/**
 * The What's New drawer: the latest self-serve releases from the changelog, each with its version, date, summary, and its Features and
 * Bug Fixes. Open it with `ChangelogDrawerComponent.open()`; opening it marks the updates as seen.
 */
@Component({
  selector: 'lfx-changelog-drawer',
  imports: [DatePipe, UiBadgeComponent, UiButtonComponent, UiDrawerComponent, UiEmptyStateComponent, UiSkeletonComponent],
  templateUrl: './changelog-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // The spec's subtitle (12/16, neutral-500) and an 8px body top, set on the DS drawer's own parts; the releases own their spacing.
    class:
      'contents [&_[data-testid=ui-drawer-subtitle]]:!text-[12px] [&_[data-testid=ui-drawer-subtitle]]:!leading-[16px] [&_[data-testid=ui-drawer-subtitle]]:!text-ui-neutral-500 [&_[data-testid=ui-drawer-body]]:!gap-0 [&_[data-testid=ui-drawer-body]]:!pt-[8px]',
  },
})
export class ChangelogDrawerComponent {
  private readonly changelogService = inject(ChangelogService);
  private readonly retry$ = new Subject<void>();

  protected readonly changelogUrl = CHANGELOG_CONFIG.SITE_URL;
  protected readonly sectionBadges = CHANGELOG_SECTION_BADGES;
  protected readonly skeletons = [0, 1, 2];
  protected readonly state: Signal<ChangelogDrawerState> = this.initState();
  protected readonly readyReleases: Signal<ChangelogRelease[]> = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.releases : [];
  });

  public constructor() {
    this.changelogService.markViewed();
  }

  /** Opens the drawer, 640px wide on the right. */
  public static open(drawer: UiDrawerService): DialogRef<void, ChangelogDrawerComponent> {
    return drawer.open<void, unknown, ChangelogDrawerComponent>(ChangelogDrawerComponent, { width: 640 });
  }

  protected retry(): void {
    this.retry$.next();
  }

  private initState(): Signal<ChangelogDrawerState> {
    return toSignal(
      this.retry$.pipe(
        startWith(undefined),
        switchMap(() =>
          this.changelogService.getReleases().pipe(
            map((releases): ChangelogDrawerState => ({ status: 'ready', releases })),
            startWith<ChangelogDrawerState>({ status: 'loading' }),
            catchError(() => of<ChangelogDrawerState>({ status: 'error' }))
          )
        )
      ),
      { initialValue: { status: 'loading' } }
    );
  }
}
