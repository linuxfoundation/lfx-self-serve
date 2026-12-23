// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import {
  PROJECT_CLA_ACTIVITY_COPY,
  PROJECT_CLA_ACTIVITY_LOADING_PAGE,
  PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH,
  PROJECT_ICLA_SEARCH_DEBOUNCE_MS,
} from '@lfx-one/shared/constants';
import type {
  ProjectClaActivityEntry,
  ProjectClaActivityFirstPage,
  ProjectClaActivityPage,
  ProjectClaActivityRow,
  ProjectClaActivityScope,
  ProjectIclaSignaturesStatus,
} from '@lfx-one/shared/interfaces';
import { toProjectClaActivityRow } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, Observable, of, startWith, Subscription, switchMap } from 'rxjs';

/**
 * EasyCLA's activity log for the project page (`claGroupId` `null`) or one CLA Group. Search runs on EasyCLA, so it covers the whole log,
 * not only the loaded rows. A parent project's log spans its CLA Groups and adds a CLA Group column.
 */
@Component({
  selector: 'lfx-project-cla-activity-log',
  imports: [ButtonComponent, InputTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-activity-log.component.html',
})
export class ProjectClaActivityLogComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input<string | null>(null);
  public readonly isLfStaff = input.required<boolean>();

  protected readonly copy = PROJECT_CLA_ACTIVITY_COPY;
  protected readonly searchMaxLength = PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH;
  protected readonly searchForm = new FormGroup({ search: new FormControl('', { nonNullable: true }) });

  protected readonly status = signal<ProjectIclaSignaturesStatus>('loading');
  protected readonly scope = signal<ProjectClaActivityScope>('cla-group');
  protected readonly entries = signal<ProjectClaActivityEntry[]>([]);
  protected readonly nextKey = signal<string | null>(null);
  protected readonly searchTerm = signal('');
  protected readonly searching = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly loadMoreFailed = signal(false);
  private readonly reload = signal(0);

  protected readonly rows: Signal<ProjectClaActivityRow[]> = computed(() => this.entries().map((entry) => toProjectClaActivityRow(entry)));
  protected readonly showClaGroup = computed((): boolean => this.scope() === 'foundation');
  protected readonly csvUrl = computed((): string => this.projectEasycla.activityCsvUrl(this.projectUid(), this.claGroupId()));

  private loadMore$: Subscription | null = null;

  public constructor() {
    this.initFirstPage();
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  protected loadMore(): void {
    const nextKey = this.nextKey();
    if (!nextKey || this.loadingMore() || this.status() !== 'ready') return;
    this.loadingMore.set(true);
    this.loadMoreFailed.set(false);
    this.loadMore$ = this.projectEasycla
      .listActivity(this.projectUid(), this.claGroupId(), { searchTerm: this.searchTerm() || undefined, nextKey })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.loadingMore.set(false);
          this.entries.update((rows) => [...rows, ...page.entries.filter((entry) => !rows.some((existing) => existing.id === entry.id))]);
          this.nextKey.set(page.nextKey);
        },
        error: (error: unknown) => {
          console.error('Failed to load more EasyCLA activity:', error instanceof HttpErrorResponse ? error.status : 'unknown');
          this.loadingMore.set(false);
          this.loadMoreFailed.set(true);
        },
      });
  }

  private initFirstPage(): void {
    const searchTerm$ = this.searchForm.controls.search.valueChanges.pipe(
      debounceTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS),
      map((value) => value.trim()),
      startWith(''),
      distinctUntilChanged()
    );
    combineLatest([toObservable(this.projectUid), toObservable(this.claGroupId), searchTerm$, toObservable(this.reload)])
      .pipe(
        switchMap(([projectUid, claGroupId, searchTerm]) => {
          this.loadMore$?.unsubscribe();
          this.loadingMore.set(false);
          this.loadMoreFailed.set(false);
          this.nextKey.set(null);
          this.searchTerm.set(searchTerm);
          if (!this.isBrowser) return of(PROJECT_CLA_ACTIVITY_LOADING_PAGE);
          this.searching.set(this.status() === 'ready');
          return this.loadFirstPage(projectUid, claGroupId, searchTerm);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((page) => {
        this.searching.set(false);
        this.status.set(page.status);
        this.scope.set(page.scope);
        this.entries.set(page.entries);
        this.nextKey.set(page.nextKey);
      });
  }

  private loadFirstPage(projectUid: string, claGroupId: string | null, searchTerm: string): Observable<ProjectClaActivityFirstPage> {
    const keepRows = this.status() === 'ready';
    const page$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectClaActivityFirstPage> =>
          access.permissions.foundationEventsView !== true
            ? of<ProjectClaActivityFirstPage>({ ...PROJECT_CLA_ACTIVITY_LOADING_PAGE, status: 'no-access' })
            : this.projectEasycla.listActivity(projectUid, claGroupId, { searchTerm: searchTerm || undefined }).pipe(
                map(
                  (page: ProjectClaActivityPage): ProjectClaActivityFirstPage => ({
                    status: 'ready',
                    scope: page.scope,
                    entries: page.entries,
                    nextKey: page.nextKey,
                  })
                )
              )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectClaActivityFirstPage>({ ...PROJECT_CLA_ACTIVITY_LOADING_PAGE, status: 'no-access' });
        console.error('Failed to load EasyCLA activity:', httpError?.status ?? 'unknown');
        return of<ProjectClaActivityFirstPage>({ ...PROJECT_CLA_ACTIVITY_LOADING_PAGE, status: 'unavailable' });
      })
    );
    return keepRows ? page$ : page$.pipe(startWith(PROJECT_CLA_ACTIVITY_LOADING_PAGE));
  }
}
