// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, ApplicationRef, Component, computed, DestroyRef, ElementRef, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PAST_TREND_LABEL,
  HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_HEADER_NOTE,
  HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PHONE_QUERY,
  HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_NOTE,
  HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_TABS,
  lfxColors,
} from '@lfx-one/shared/constants';
import {
  buildHealthMetricsOverviewEventDialogBadges,
  buildHealthMetricsOverviewEventMeta,
  buildHealthMetricsOverviewPastTrendView,
  buildHealthMetricsOverviewScrollFadeMask,
  buildHealthMetricsOverviewTrendMeta,
  resolveHealthMetricsEventPhase,
  slugify,
  toLocalDateOnlyString,
} from '@lfx-one/shared/utils';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { downloadCardAsImage } from '@shared/utils/download-card.util';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, forkJoin, map, Observable, of, tap } from 'rxjs';

import { HealthMetricsEventKpisComponent } from '../../../components/health-metrics-event-kpis/health-metrics-event-kpis.component';
import { HealthMetricsEventTrendComponent } from '../../../components/health-metrics-event-trend/health-metrics-event-trend.component';
import { HealthMetricsTruncationTipDirective } from '../../../components/health-metrics-truncation-tip/health-metrics-truncation-tip.directive';
import { OverviewEventSnapshotComponent } from '../overview-event-snapshot/overview-event-snapshot.component';

import type {
  HealthMetricsEventPhase,
  HealthMetricsOverviewCardStatus,
  HealthMetricsOverviewEventDialogBadgesView,
  HealthMetricsOverviewEventDialogData,
  HealthMetricsOverviewEventDialogTab,
  HealthMetricsOverviewEventTrendReads,
  UiTabItem,
} from '@lfx-one/shared/interfaces';

/**
 * The event dialog the Overview's events card and the Events tab's past events open, through `DialogService`: the
 * event's name, goal and days left (or that it is happening now, or held) over two tabs, Registration trend (Registration
 * history for a past event, whose metrics row heads both tabs) and Snapshot, and a Download PNG of the header and the
 * tab on show. Closing it discards the tab, the chart's state and the Snapshot period with it.
 */
@Component({
  selector: 'lfx-overview-event-dialog',
  imports: [
    HealthMetricsEventKpisComponent,
    HealthMetricsEventTrendComponent,
    HealthMetricsTruncationTipDirective,
    OverviewEventSnapshotComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiTabsComponent,
  ],
  templateUrl: './overview-event-dialog.component.html',
  // Fills PrimeNG's dialog content, so the body below the tabs is what scrolls.
  host: { class: 'flex min-h-0 flex-auto flex-col' },
})
export class OverviewEventDialogComponent {
  /** Names the dialog; see `nameDynamicDialog`. */
  public static readonly headingId = 'overview-event-dialog-title';

  private readonly analyticsService = inject(AnalyticsService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly dialogConfig = inject(DynamicDialogConfig<HealthMetricsOverviewEventDialogData>);
  private readonly toast = inject(UiToastService);
  private readonly appRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly event = this.dialogConfig.data!.event;
  protected readonly isPast = this.dialogConfig.data!.isPast;
  protected readonly headingId = OverviewEventDialogComponent.headingId;
  /** Whether the event has started, on the reader's own date; a past event never reads its phase. */
  protected readonly phase: HealthMetricsEventPhase = this.isPast
    ? 'upcoming'
    : resolveHealthMetricsEventPhase(this.event.startDate, this.event.endDate, toLocalDateOnlyString(new Date()));
  /** A held event reads its dates, as a started one does; an upcoming one when it starts. */
  protected readonly meta = this.isPast ? buildHealthMetricsOverviewEventMeta(this.event) : buildHealthMetricsOverviewTrendMeta(this.event, this.phase);
  /** A past event's trend tab reads "Registration history", as the design names it. */
  protected readonly tabs: UiTabItem[] = HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_TABS.map((tab) =>
    tab.value === 'trend' && this.isPast ? { ...tab, label: HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PAST_TREND_LABEL } : { ...tab }
  );
  protected readonly tab = signal<HealthMetricsOverviewEventDialogTab>(this.dialogConfig.data!.tab);
  /** Latches once Snapshot shows, so going back to it does not read it again. */
  protected readonly snapshotShown = signal<boolean>(this.tab() === 'snapshot');
  protected readonly status = signal<HealthMetricsOverviewCardStatus>('loading');
  protected readonly exporting = signal<boolean>(false);
  protected readonly isPhone = injectIsMobileViewport(HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PHONE_QUERY);
  protected readonly badgeSize = computed(() => (this.isPhone() ? 'sm' : 'md'));
  /** A capture keeps the Snapshot's desktop columns, so the image matches desktop on any screen. */
  protected readonly snapshotCompact = computed(() => this.isPhone() && !this.exporting());
  private readonly fadeTop = signal<boolean>(false);
  private readonly fadeBottom = signal<boolean>(false);
  /** The trend never scrolls, so it never fades; the Snapshot fades only at an edge with more to scroll. */
  protected readonly bodyMask = computed(() => {
    // A capture shows the whole body, so nothing fades.
    if (this.exporting() || this.tab() === 'trend' || (!this.fadeTop() && !this.fadeBottom())) return null;
    return buildHealthMetricsOverviewScrollFadeMask(this.fadeTop(), this.fadeBottom());
  });
  /** A field so a spec can stand in for the capture, which jsdom cannot draw. */
  protected readonly exportImage = downloadCardAsImage;
  protected readonly reads = this.initReads();
  /**
   * A past event's metrics, above the tabs so they head both and their PNG, as the design places them; the trend draws
   * an upcoming or started event's itself. Registrations and revenue come with the event, so the row shows at once and
   * never moves the tabs; the change against the edition before reads "—" until the history lands, and if it fails.
   */
  protected readonly pastKpis = computed(() =>
    this.isPast ? buildHealthMetricsOverviewPastTrendView(this.event, this.reads()?.curve ?? null, null).kpis : null
  );
  protected readonly badges = computed<HealthMetricsOverviewEventDialogBadgesView>(() => {
    const headline = this.reads()?.forecast?.events.find((candidate) => candidate.eventId === this.event.eventId) ?? null;
    return buildHealthMetricsOverviewEventDialogBadges(this.event, this.isPast, headline, this.phase);
  });

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly bodyContent = viewChild.required<ElementRef<HTMLElement>>('bodyContent');
  private readonly dialogRoot = viewChild.required<ElementRef<HTMLElement>>('dialogRoot');
  private readonly trendPanel = viewChild.required<ElementRef<HTMLElement>>('trendPanel');
  private readonly snapshotPanel = viewChild<ElementRef<HTMLElement>>('snapshotPanel');
  private readonly snapshot = viewChild(OverviewEventSnapshotComponent);
  /** A loading or failed tab has nothing worth saving, so Download PNG waits for the tab on show to be read. */
  protected readonly canExport = computed(() => (this.tab() === 'snapshot' ? this.snapshot()?.status() : this.status()) === 'ready');

  public constructor() {
    // The title takes focus, so a screen reader names the event and no ring lands on the close button.
    afterNextRender(() => {
      this.heading().nativeElement.focus();
      this.observeBody();
    });
  }

  protected onTabChange(value: string): void {
    const tab = value === 'snapshot' ? 'snapshot' : 'trend';
    this.tab.set(tab);
    if (tab === 'snapshot') this.snapshotShown.set(true);
    // Both tabs share the body, so each opens at its top.
    this.body().nativeElement.scrollTop = 0;
  }

  /** Fades an edge of the body only while there is more to scroll past it. */
  protected measureFade(): void {
    const body = this.body().nativeElement;
    this.fadeTop.set(body.scrollTop > 2);
    this.fadeBottom.set(body.scrollTop + body.clientHeight < body.scrollHeight - 2);
  }

  protected close(): void {
    this.dialogRef.close();
  }

  /**
   * Exports the event header, a past event's metrics row and the tab on show, as the design's toast says, named after
   * the event and the tab, on white so it reads outside the dialog. The close button and the tab strip, with this
   * button, stay out of the image (`ignore-download`).
   */
  protected async downloadPng(): Promise<void> {
    const tab = this.tabs.find((candidate) => candidate.value === this.tab());
    const panel = this.tab() === 'snapshot' ? this.snapshotPanel() : this.trendPanel();
    if (!tab || !panel || !this.canExport() || this.exporting()) return;

    const capture = this.dialogRoot().nativeElement;
    this.exporting.set(true);
    // Widens the Snapshot to its tables and grows the dialog to its whole body for the capture, so a narrow or short
    // screen's scrolled-off part is in the image.
    capture.setAttribute('data-exporting', this.tab());
    panel.nativeElement.setAttribute('data-exporting', '');
    // Renders the desktop Snapshot and the unfaded body before the capture reads them.
    this.appRef.tick();
    const exported = await this.exportImage(capture, `${slugify(this.event.eventName) || 'event'}-${slugify(tab.label)}`, {
      backgroundColor: lfxColors.white,
    });
    panel.nativeElement.removeAttribute('data-exporting');
    capture.removeAttribute('data-exporting');
    this.exporting.set(false);

    // The note says what the image holds, of the tab it was taken on: a past event's metrics head both tabs, an upcoming
    // one's sit in its trend.
    const note = this.isPast || tab.value === 'trend' ? HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_NOTE : HEALTH_METRICS_OVERVIEW_EVENT_DIALOG_PNG_HEADER_NOTE;
    this.toast.show(
      exported
        ? { variant: 'dark', message: `${tab.label} downloaded as PNG`, description: note }
        : { variant: 'error', message: `${tab.label} could not be downloaded. Try again.` }
    );
  }

  /** Headline and curve for an upcoming event, the history alone for a past one; a failed read says so instead of drawing nothing. */
  private initReads() {
    const query = { foundationSlug: this.projectContextService.selectedFoundation()?.slug ?? '', eventId: this.event.eventId };
    const reads: Observable<HealthMetricsOverviewEventTrendReads> = this.isPast
      ? this.analyticsService.getEventsRegistrationHistory(query).pipe(map((curve) => ({ forecast: null, curve })))
      : forkJoin({
          forecast: this.analyticsService.getEventsRegistrationForecast({ foundationSlug: query.foundationSlug }),
          curve: this.analyticsService.getEventsRegistrationForecastCurve(query),
        });

    return toSignal(
      reads.pipe(
        tap(() => this.status.set('ready')),
        catchError(() => {
          this.status.set('failed');
          return of(null);
        })
      ),
      { initialValue: null }
    );
  }

  /** Re-measures the fades when the body or a panel changes size, as when the Snapshot loads or a tab switches. */
  private observeBody(): void {
    if (!isPlatformBrowser(this.platformId) || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => this.measureFade());
    observer.observe(this.body().nativeElement);
    observer.observe(this.bodyContent().nativeElement);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
