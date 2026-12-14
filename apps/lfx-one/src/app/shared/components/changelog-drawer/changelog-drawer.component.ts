// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CHANGELOG_CONFIG, CHANGELOG_SECTION_BADGES } from '@lfx-one/shared/constants';
import { ChangelogDrawerState, ChangelogRelease } from '@lfx-one/shared/interfaces';
import { ChangelogService } from '@services/changelog.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, map, of, startWith, Subject, switchMap, tap } from 'rxjs';

/**
 * The What's New drawer: the latest self-serve releases from the changelog, each with its version, date, summary, and its Features and
 * Bug Fixes. Open it with `ChangelogDrawerComponent.open()`. With unseen updates it asks for a fresh read of the feed, and marks the
 * updates as seen once that read has loaded: marking sets the cutoff to now, so it must follow a list that holds everything up to now.
 */
@Component({
  selector: 'lfx-changelog-drawer',
  imports: [DatePipe, NgTemplateOutlet, UiBadgeComponent, UiButtonComponent, UiDrawerComponent, UiEmptyStateComponent, UiSkeletonComponent],
  templateUrl: './changelog-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // The spec's subtitle (12/16, neutral-500) and an 8px body top, set on the DS drawer's own parts; the releases own their spacing.
    // The DS drawer has no input for either yet, so these target its `ui-drawer-subtitle` and `ui-drawer-body` test ids; the spec checks
    // that both still render, since renaming them in the DS drawer would silently drop these overrides.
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
        // Each try reads the unseen count when it starts, so a retry after a failure still asks for a fresh read.
        switchMap(() =>
          this.changelogService.getReleases(this.changelogService.unseenChangelogCount() > 0).pipe(
            tap((res) => {
              if (res.fresh) this.changelogService.markViewed();
            }),
            map((res): ChangelogDrawerState => ({ status: 'ready', releases: res.data })),
            startWith<ChangelogDrawerState>({ status: 'loading' }),
            catchError(() => of<ChangelogDrawerState>({ status: 'error' }))
          )
        )
      ),
      { initialValue: { status: 'loading' } }
    );
  }
}
