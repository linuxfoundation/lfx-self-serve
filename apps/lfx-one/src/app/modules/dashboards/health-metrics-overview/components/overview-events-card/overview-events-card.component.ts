// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, inject, linkedSignal, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  HEALTH_METRICS_OVERVIEW_CARDS,
  HEALTH_METRICS_OVERVIEW_EMPTY_COPY,
  HEALTH_METRICS_OVERVIEW_EVENTS_ACTIONS_MIN_WIDTH_PX,
  HEALTH_METRICS_OVERVIEW_EVENTS_INFO,
  HEALTH_METRICS_OVERVIEW_EVENTS_PAGE_SIZE,
  HEALTH_METRICS_OVERVIEW_EVENTS_SORT_COLUMNS,
  HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS,
  HEALTH_METRICS_OVERVIEW_FILL_CLASSES,
  HEALTH_METRICS_OVERVIEW_UPCOMING_HATCH,
} from '@lfx-one/shared/constants';
import {
  buildHealthMetricsOverviewEventsView,
  healthMetricsOverviewEventsSortValue,
  sortHealthMetricsRows,
  toLocalDateOnlyString,
} from '@lfx-one/shared/utils';
import { AnalyticsService } from '@services/analytics.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiGaugeComponent } from '@shared/uikit/gauge/gauge.component';
import { UiSplitButtonComponent } from '@shared/uikit/split-button/split-button.component';
import { nameDynamicDialog } from '@shared/utils/name-dynamic-dialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { EMPTY, forkJoin, Observable, switchMap } from 'rxjs';

import { injectHealthMetricsTableSort } from '../../../components/health-metrics-th/health-metrics-table-sort';
import { HealthMetricsThComponent } from '../../../components/health-metrics-th/health-metrics-th.component';
import { HealthMetricsChromeService } from '../../../health-metrics-gate/health-metrics-chrome.service';
import { injectOverviewCardRead } from '../../overview-card-read';
import { OverviewCardComponent } from '../overview-card/overview-card.component';
import { OverviewEventDialogComponent } from '../overview-event-dialog/overview-event-dialog.component';
import { OverviewExploreLinkComponent } from '../overview-explore-link/overview-explore-link.component';
import { OverviewInfoTipComponent } from '../overview-info-tip/overview-info-tip.component';

import type {
  HealthMetricsOverviewEventDialogData,
  HealthMetricsOverviewEventDialogTab,
  HealthMetricsOverviewEventRowView,
  HealthMetricsOverviewEventsView,
} from '@lfx-one/shared/interfaces';

/** The period's events and sponsorship, and its event list: upcoming for YTD, the year's past events otherwise. */
@Component({
  selector: 'lfx-overview-events-card',
  imports: [
    HealthMetricsThComponent,
    NgTemplateOutlet,
    OverviewCardComponent,
    OverviewExploreLinkComponent,
    OverviewInfoTipComponent,
    UiBadgeComponent,
    UiGaugeComponent,
    UiSplitButtonComponent,
  ],
  providers: [DialogService],
  templateUrl: './overview-events-card.component.html',
  host: { class: 'flex min-w-0 flex-col' },
})
export class OverviewEventsCardComponent {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly chrome = inject(HealthMetricsChromeService);
  private readonly dialogService = inject(DialogService);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly card = HEALTH_METRICS_OVERVIEW_CARDS.events;
  protected readonly emptyCopy = HEALTH_METRICS_OVERVIEW_EMPTY_COPY.events;
  protected readonly pastLink = HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS.pastEvents;
  protected readonly speakersLink = HEALTH_METRICS_OVERVIEW_EXPLORE_LINKS.speakers;
  protected readonly info = HEALTH_METRICS_OVERVIEW_EVENTS_INFO;
  protected readonly pastClass = HEALTH_METRICS_OVERVIEW_FILL_CLASSES.blue;
  protected readonly upcomingHatch = HEALTH_METRICS_OVERVIEW_UPCOMING_HATCH;
  /** No column by default: upcoming events soonest first, past ones newest first. */
  protected readonly sorting = injectHealthMetricsTableSort(HEALTH_METRICS_OVERVIEW_EVENTS_SORT_COLUMNS, null);
  /**
   * The design's columns at each table width: two stacked halves up to 560px, three columns from 561px, the actions from
   * 912px, wider data columns from 1000px. The plugin has no max-width variant, so the narrowest layout is the default.
   * At 912px the name column starts at 248px, so the columns and gaps fit inside the rows' 6px ends.
   */
  protected readonly gridClasses =
    'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-[12px] gap-y-[10px] @[561px]/evtbl:grid-cols-[minmax(0,1fr)_minmax(150px,170px)_minmax(170px,200px)] @[561px]/evtbl:gap-x-[24px] @[561px]/evtbl:gap-y-0 @[912px]/evtbl:grid-cols-[minmax(248px,1fr)_minmax(150px,170px)_minmax(170px,200px)_260px] @[1000px]/evtbl:grid-cols-[minmax(240px,1fr)_minmax(170px,210px)_minmax(170px,210px)_260px] @[1000px]/evtbl:gap-x-[40px]';
  /** "Trend" below 961px of table, "Registration trend" from it; only one of the pair shows. */
  protected readonly actionPairs = [
    { key: 'trend-short', label: 'Trend', class: 'inline-flex @[961px]/evtbl:hidden' },
    { key: 'trend', label: 'Registration trend', class: 'hidden @[961px]/evtbl:inline-flex' },
  ] as const;
  private readonly tableWidth = signal<number | null>(null);
  private readonly table = viewChild<ElementRef<HTMLElement>>('table');
  protected readonly read = injectOverviewCardRead((foundationSlug) =>
    forkJoin({
      glance: this.analyticsService.getEventsAtAGlance({ foundationSlug }),
      sponsorship: this.analyticsService.getEventsSponsorship({ foundationSlug }),
      events: this.analyticsService.getOverviewEvents({ foundationSlug }),
    })
  );
  protected readonly view = computed<HealthMetricsOverviewEventsView | null>(() => {
    const data = this.read.data();
    if (!data) return null;
    // The reader's own date tells a started event, which reads its registrations against the goal, from one to come.
    return buildHealthMetricsOverviewEventsView(data.glance, data.sponsorship, data.events, this.chrome.selectedRange(), toLocalDateOnlyString(new Date()));
  });
  /** One page again whenever the list changes (a new period or foundation's read) or its sort does. */
  protected readonly showAll = linkedSignal({ source: () => ({ view: this.view(), sort: this.sorting.sort() }), computation: () => false });
  /** A sort covers the whole list, so the first page shows the first rows of the sorted list. */
  protected readonly visibleRows = computed<HealthMetricsOverviewEventRowView[]>(() => {
    const rows = sortHealthMetricsRows(this.view()?.rows ?? [], this.sorting.sort(), healthMetricsOverviewEventsSortValue);
    return this.showAll() ? rows : rows.slice(0, HEALTH_METRICS_OVERVIEW_EVENTS_PAGE_SIZE);
  });
  protected readonly hiddenCount = computed(() => (this.view()?.rows.length ?? 0) - this.visibleRows().length);
  /** The table hides its actions, so each row's event name becomes a button that opens the event on its row's tab: Snapshot for a held event with no registration data, else the trend. */
  protected readonly narrow = computed(() => {
    const width = this.tableWidth();
    return width !== null && width < HEALTH_METRICS_OVERVIEW_EVENTS_ACTIONS_MIN_WIDTH_PX;
  });

  public constructor() {
    // The table only renders once the card has read, after the first render, so its query is followed rather than read once.
    toObservable(this.table)
      .pipe(
        switchMap((table) => (table ? observeWidth(table.nativeElement, this.platformId) : EMPTY)),
        takeUntilDestroyed()
      )
      .subscribe((width) => this.tableWidth.set(width));
  }

  /** The design's event dialog on the given tab: no PrimeNG header, as the body draws its own; anchored to the top so switching tabs never moves it. */
  protected openEvent(row: HealthMetricsOverviewEventRowView, tab: HealthMetricsOverviewEventDialogTab): void {
    const events = this.read.data()?.events;
    const event = (row.isPast ? events?.past : events?.upcoming)?.find((candidate) => candidate.eventId === row.eventId);
    if (!event) return;

    const data: HealthMetricsOverviewEventDialogData = { event, isPast: row.isPast, tab };
    const ref = this.dialogService.open(OverviewEventDialogComponent, {
      showHeader: false,
      width: 'min(1040px, calc(100vw - 32px))',
      position: 'top',
      // The design's inset from the top, and a height that leaves the same below.
      style: { marginTop: 'min(48px, 6vh)', maxHeight: 'calc(100vh - 2 * min(48px, 6vh))' },
      // The phone inset lives on this class in the global styles; the content is a column the dialog body scrolls inside.
      styleClass: 'hm-event-dialog',
      contentStyle: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: '0', padding: '0', overflow: 'hidden' },
      modal: true,
      draggable: false,
      resizable: false,
      dismissableMask: true,
      closeOnEscape: true,
      // The dialog focuses its own title; PrimeNG would put focus, and a ring, on the close button.
      focusOnShow: false,
      data,
    }) as DynamicDialogRef;
    nameDynamicDialog(this.dialogService, ref, OverviewEventDialogComponent.headingId);
  }
}

/** A content-box width each time it changes; nothing on the server, which has no `ResizeObserver`. */
function observeWidth(element: HTMLElement, platformId: object): Observable<number> {
  if (!isPlatformBrowser(platformId) || typeof ResizeObserver === 'undefined') return EMPTY;

  return new Observable<number>((subscriber) => {
    const observer = new ResizeObserver(([entry]) => subscriber.next(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  });
}
