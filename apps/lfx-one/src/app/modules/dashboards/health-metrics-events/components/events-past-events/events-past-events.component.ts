// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, linkedSignal, output, PLATFORM_ID, type Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TableComponent } from '@components/table/table.component';
import {
  HEALTH_METRICS_EVENTS_PAST_DEFAULT_SORT,
  HEALTH_METRICS_EVENTS_PAST_SORT_COLUMNS,
  HEALTH_METRICS_EVENTS_PAST_UNMEASURED,
  HEALTH_METRICS_EVENTS_TABLE_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import { buildHealthMetricsEventsPastView, healthMetricsRowSortValue, sortHealthMetricsRows, toHealthMetricsOverviewPastEvent } from '@lfx-one/shared/utils';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { DialogService } from 'primeng/dynamicdialog';
import { Skeleton } from 'primeng/skeleton';
import { catchError, distinctUntilChanged, of, skip, switchMap, tap } from 'rxjs';

import { injectHealthMetricsTableSort } from '../../../components/health-metrics-th/health-metrics-table-sort';
import { HealthMetricsThComponent } from '../../../components/health-metrics-th/health-metrics-th.component';
import { HealthMetricsCellComponent } from '../../../components/health-metrics-cell/health-metrics-cell.component';
import { HealthMetricsMetricsRowComponent } from '../../../components/health-metrics-metrics-row/health-metrics-metrics-row.component';
import { HealthMetricsChromeService } from '../../../health-metrics-gate/health-metrics-chrome.service';
import { openOverviewEventDialog } from '../../../health-metrics-overview/components/overview-event-dialog/open-overview-event-dialog';

import type {
  HealthMetricsEventsPast,
  HealthMetricsEventsPastQuery,
  HealthMetricsEventsPastRowView,
  HealthMetricsEventsPastView,
} from '@lfx-one/shared/interfaces';

/**
 * `#past` — how each closed event finished against its goal. One read carries all four periods,
 * so a period change re-projects the loaded response rather than re-reading. A row opens the event dialog the Overview
 * uses: on its history, or on Snapshot with no registration data.
 */
@Component({
  selector: 'lfx-events-past-events',
  imports: [
    EmptyStateComponent,
    HealthMetricsCellComponent,
    HealthMetricsMetricsRowComponent,
    HealthMetricsThComponent,
    Skeleton,
    TableComponent,
    UiBadgeComponent,
    UiPaginationComponent,
  ],
  templateUrl: './events-past-events.component.html',
  providers: [DialogService],
})
export class EventsPastEventsComponent {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly chrome = inject(HealthMetricsChromeService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly dialogService = inject(DialogService);

  /** Fires once the section settles, `true` when the period has nothing to show; its height changes, moving every anchor below. */
  public readonly settled = output<boolean>();
  /** Fires as a read starts, so the L2 shell knows this section's height is about to move again. */
  public readonly reading = output<void>();

  protected readonly pageSize = HEALTH_METRICS_EVENTS_TABLE_PAGE_SIZE;
  protected readonly loading = signal<boolean>(true);
  protected readonly loadFailed = signal<boolean>(false);

  protected readonly query: Signal<HealthMetricsEventsPastQuery> = computed(() => ({
    foundationSlug: this.projectContextService.selectedFoundation()?.slug ?? '',
  }));
  protected readonly response: Signal<HealthMetricsEventsPast> = this.initResponse();
  protected readonly view: Signal<HealthMetricsEventsPastView> = computed(() => buildHealthMetricsEventsPastView(this.response(), this.chrome.selectedRange()));
  /** No event closed in the period, or it was never measured; the shell shows the section's empty state instead. */
  protected readonly empty = computed(() => !this.loading() && !this.loadFailed() && this.view().rows.length === 0);

  protected readonly sorting = injectHealthMetricsTableSort(HEALTH_METRICS_EVENTS_PAST_SORT_COLUMNS, HEALTH_METRICS_EVENTS_PAST_DEFAULT_SORT);
  protected readonly rows = computed(() => sortHealthMetricsRows(this.view().rows, this.sorting.order(), healthMetricsRowSortValue));
  /** A new view or a new sort is a different order, so paging restarts. */
  protected readonly page = linkedSignal({ source: () => ({ view: this.view(), sort: this.sorting.sort() }), computation: () => 0 });
  protected readonly pageRows = computed(() => this.rows().slice(this.page() * this.pageSize, (this.page() + 1) * this.pageSize));

  public constructor() {
    if (isPlatformBrowser(this.platformId)) {
      // The list is per period, so a pill change re-settles it off the loaded response.
      toObservable(this.chrome.selectedRange)
        .pipe(skip(1), takeUntilDestroyed())
        .subscribe(() => this.onRangeChange());
    }
  }

  /** The event dialog on the row's tab, as the Overview's past list opens it. */
  protected openEvent(row: HealthMetricsEventsPastRowView): void {
    const event = this.response().events.find((candidate) => candidate.eventId === row.eventId);
    if (!event) return;

    openOverviewEventDialog(this.dialogService, { event: toHealthMetricsOverviewPastEvent(event), isPast: true, tab: row.openTab });
  }

  private initResponse(): Signal<HealthMetricsEventsPast> {
    if (!isPlatformBrowser(this.platformId)) {
      // `loading` stays at its static `true` so the serialized skeleton matches the pre-hydration DOM.
      return computed(() => HEALTH_METRICS_EVENTS_PAST_UNMEASURED);
    }

    // Latches on the first non-empty slug so an unresolved foundation holds the skeleton.
    let foundationSeen = false;

    return toSignal(
      toObservable(this.query).pipe(
        distinctUntilChanged((a, b) => a.foundationSlug === b.foundationSlug),
        tap((query) => {
          foundationSeen = foundationSeen || query.foundationSlug !== '';
          this.loading.set(true);
          this.loadFailed.set(false);
          this.reading.emit();
        }),
        switchMap((query) =>
          (query.foundationSlug ? this.analyticsService.getEventsPast(query) : of(HEALTH_METRICS_EVENTS_PAST_UNMEASURED)).pipe(
            // `AnalyticsService` has already logged the error before rethrowing it.
            catchError(() => {
              this.loadFailed.set(true);
              return of(HEALTH_METRICS_EVENTS_PAST_UNMEASURED);
            }),
            tap((response) => {
              this.loading.set(!foundationSeen);
              // Held until a foundation is seen, so an unread section cannot release the shell's deep link.
              if (foundationSeen)
                this.settled.emit(!this.loadFailed() && buildHealthMetricsEventsPastView(response, this.chrome.selectedRange()).rows.length === 0);
            })
          )
        )
      ),
      { initialValue: HEALTH_METRICS_EVENTS_PAST_UNMEASURED }
    );
  }

  /** Re-settles the re-projected list; a failed or unread scope has nothing to re-settle. */
  private onRangeChange(): void {
    // A read in flight still holds the previous foundation's payload, and its own settle is still to come.
    if (this.loadFailed() || this.loading()) return;

    this.settled.emit(this.view().rows.length === 0);
  }
}
