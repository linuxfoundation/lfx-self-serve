// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, linkedSignal } from '@angular/core';
import {
  HEALTH_METRICS_OVERVIEW_TREND_COLORS,
  HEALTH_METRICS_OVERVIEW_TREND_MIN_SPAN_DAYS,
  HEALTH_METRICS_OVERVIEW_TREND_NO_DATA,
  HEALTH_METRICS_OVERVIEW_TREND_SHORT_WINDOW_QUERY,
  HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS,
} from '@lfx-one/shared/constants';
import {
  buildHealthMetricsOverviewPastTrendView,
  buildHealthMetricsOverviewTrendView,
  hasHealthMetricsEventRegistrations,
  pickHealthMetricsEventsForecastFormat,
} from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { injectMediaQueryMatches } from '@shared/utils/mobile-viewport.util';
import { SkeletonModule } from 'primeng/skeleton';

import { HealthMetricsInfoTipComponent } from '../health-metrics-info-tip/health-metrics-info-tip.component';

import type {
  HealthMetricsEventPhase,
  HealthMetricsEventsForecastCurveSeries,
  HealthMetricsEventTrendEvent,
  HealthMetricsOverviewCardStatus,
  HealthMetricsOverviewEventTrendReads,
  HealthMetricsOverviewTrendDrag,
  HealthMetricsOverviewTrendView,
  HealthMetricsOverviewTrendWindow,
} from '@lfx-one/shared/interfaces';

/**
 * An event's registration trend: its headline figures and this year's curve against last year's, with the forecast for
 * an upcoming event and none for a past one. It opens on the design's best fit, and a navigator under the chart moves or
 * resizes the visible span. Formats are never summed, so an event with both shows the one with the most registrations.
 * The host reads the data: the Overview event dialog, whose header shows the same forecast's days left, and the Events
 * forecast card, which drops the headline figures for its own metrics row.
 */
@Component({
  selector: 'lfx-health-metrics-event-trend',
  imports: [HealthMetricsInfoTipComponent, SkeletonModule, UiButtonComponent, UiEmptyStateComponent],
  templateUrl: './health-metrics-event-trend.component.html',
  // On a phone the dialog's tab takes its height, and the chart fills what the metrics leave.
  host: { class: 'flex min-h-0 flex-auto flex-col' },
})
export class HealthMetricsEventTrendComponent {
  public readonly event = input.required<HealthMetricsEventTrendEvent>();
  public readonly isPast = input<boolean>(false);
  /** A started event shows its registrations against the goal and draws no forecast; ignored for a past one. */
  public readonly phase = input<HealthMetricsEventPhase>('upcoming');
  /** `null` until the read lands, and after it fails. */
  public readonly reads = input<HealthMetricsOverviewEventTrendReads | null>(null);
  public readonly status = input<HealthMetricsOverviewCardStatus>('loading');
  /** The headline figures over the chart; the Events card shows its own. */
  public readonly showKpis = input<boolean>(true);
  /** `dialog` sizes the chart to the window and, on a phone, to what the dialog leaves; `card` holds the design's 280px. */
  public readonly variant = input<'dialog' | 'card'>('dialog');

  protected readonly colors = HEALTH_METRICS_OVERVIEW_TREND_COLORS;
  protected readonly windowDays = HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS;
  protected readonly minSpan = HEALTH_METRICS_OVERVIEW_TREND_MIN_SPAN_DAYS;
  /** Exact px, by metric: on a phone the first metric spans both rows on the left, with the third over the second. */
  protected readonly kpiItemClasses: readonly string[] = [
    'pl-0 max-[640px]:col-start-1 max-[640px]:row-span-2 max-[640px]:row-start-1 max-[640px]:justify-between max-[640px]:py-[12px] max-[640px]:pl-0 max-[640px]:pr-[12px]',
    'border-l border-gray-200 pl-[32px] max-[640px]:col-start-2 max-[640px]:row-start-2 max-[640px]:pb-[12px] max-[640px]:pl-[16px] max-[640px]:pr-0 max-[640px]:pt-[6px]',
    'border-l border-gray-200 pl-[32px] max-[640px]:col-start-2 max-[640px]:row-start-1 max-[640px]:pb-[6px] max-[640px]:pl-[16px] max-[640px]:pr-0 max-[640px]:pt-[12px]',
  ];
  /** Current stays large on a phone, at 40px; the others drop to 16px. */
  protected readonly kpiValueClasses: readonly string[] = [
    'max-[640px]:text-[40px] max-[640px]:leading-[44px]',
    'max-[640px]:text-[16px] max-[640px]:font-normal max-[640px]:leading-[22px]',
    'max-[640px]:text-[16px] max-[640px]:font-normal max-[640px]:leading-[22px]',
  ];
  /**
   * Exact px: the dialog's chart follows the window; the card's is the design's fixed 280px at every width. A window
   * 700px tall or less hides the dialog's navigator before the plot shrinks (see `navigatorClass`), so above a phone's
   * width the plot takes back its 78px: the navigator's 62px row and the 16px gap above it.
   */
  protected readonly gridClass = computed(() =>
    this.variant() === 'card'
      ? 'mt-[8px] grid-rows-[280px_auto_auto]'
      : 'mt-[20px] grid-rows-[clamp(120px,calc(100vh-560px),320px)_auto_auto] [@media(min-width:641px)_and_(max-height:700px)]:grid-rows-[clamp(120px,calc(100vh-482px),320px)_auto_auto] max-[640px]:mt-[12px] max-[640px]:min-h-min max-[640px]:flex-auto max-[640px]:grid-rows-[minmax(100px,1fr)_auto_auto]'
  );
  /**
   * The design hides the dialog's zoom strip on a window 700px tall or less, before the plot shrinks; the card keeps it.
   * Kept in step with `HEALTH_METRICS_OVERVIEW_TREND_SHORT_WINDOW_QUERY`, which drops the reader's span while it is hidden.
   */
  protected readonly navigatorClass = computed(() => (this.variant() === 'card' ? '' : '[@media(max-height:700px)]:hidden'));
  /** The dialog can be closed and opened again; the card can only be refreshed. */
  protected readonly errorCopy = computed(() =>
    this.variant() === 'card'
      ? 'The registration trend could not be loaded. Refresh the page to try again.'
      : 'The registration trend could not be loaded. Close this and try again.'
  );
  protected readonly series = computed<HealthMetricsEventsForecastCurveSeries | null>(() => {
    const formats = this.reads()?.curve.formats ?? [];
    const format = pickHealthMetricsEventsForecastFormat(formats);
    return formats.find((candidate) => candidate.format === format) ?? formats[0] ?? null;
  });
  /** The span the reader picked; `null` is the best fit, and a new series starts from it again. */
  protected readonly zoom = linkedSignal<HealthMetricsEventsForecastCurveSeries | null, HealthMetricsOverviewTrendWindow | null>({
    source: this.series,
    computation: () => null,
  });
  /**
   * The dialog's zoom strip is hidden on a short window (see `navigatorClass`), so the trend shows its best fit there rather
   * than a span the reader can no longer move; the span comes back when the window grows again. The card keeps its strip.
   */
  private readonly shortWindow = injectMediaQueryMatches(HEALTH_METRICS_OVERVIEW_TREND_SHORT_WINDOW_QUERY);
  private readonly shownZoom = computed(() => (this.variant() !== 'card' && this.shortWindow() ? null : this.zoom()));
  protected readonly view = computed<HealthMetricsOverviewTrendView>(() => {
    const reads = this.reads();
    if (this.isPast()) return buildHealthMetricsOverviewPastTrendView(this.event(), reads?.curve ?? null, this.series(), this.shownZoom());

    const headline = reads?.forecast?.events.find((candidate) => candidate.eventId === this.event().eventId) ?? null;
    return buildHealthMetricsOverviewTrendView(this.event(), headline, this.series(), this.shownZoom(), this.phase(), reads?.curve ?? null);
  });
  /** "Reset view" shows only once the reader has moved the span off the best fit. */
  protected readonly custom = computed(() => {
    const { window, fitWindow } = this.view();
    return window.start !== fitWindow.start || window.end !== fitWindow.end;
  });

  /** An event with no curve anywhere in the window shows a note; a span that misses the lines keeps its navigator. */
  protected readonly hasCurve = computed(() => {
    const { navigator } = this.view();
    return !!(navigator.currentPath || navigator.lastYearPath || navigator.predictedPath);
  });
  /**
   * A held event with no registrations, neither a count nor any on its own line in any format, says it has no
   * registration data in place of the chart, as the design draws it: a line of zeros or last year's alone is no history
   * of its own. A line that does count registrations is charted, as is one whose count is missing (the line is the data);
   * an event with a count but no history keeps the plain note, since "no registrations recorded" would not be true of it.
   */
  protected readonly noRegistrations = computed(() => {
    if (!this.isPast() || hasHealthMetricsEventRegistrations(this.event().registrations)) return false;

    const formats = this.reads()?.curve.formats ?? [];
    return !formats.some((format) => format.points.some((point) => (point.actual ?? 0) > 0));
  });
  protected readonly noDataCopy = HEALTH_METRICS_OVERVIEW_TREND_NO_DATA;

  private drag: HealthMetricsOverviewTrendDrag | null = null;

  protected resetZoom(): void {
    this.zoom.set(null);
  }

  /** A press on a handle resizes the span from that side; a press inside it moves the whole span. */
  protected startDrag(kind: HealthMetricsOverviewTrendDrag['kind'], event: PointerEvent, navigator: HTMLElement): void {
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
    this.drag = { kind, x: event.clientX, width: navigator.getBoundingClientRect().width, from: this.view().window };
  }

  protected moveDrag(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.width <= 0) return;

    const days = HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS;
    const minSpan = HEALTH_METRICS_OVERVIEW_TREND_MIN_SPAN_DAYS;
    const shift = Math.round(((event.clientX - drag.x) / drag.width) * days);
    const { start, end } = drag.from;
    if (drag.kind === 'start') {
      this.zoom.set({ start: Math.max(0, Math.min(start + shift, end - minSpan)), end });
    } else if (drag.kind === 'end') {
      this.zoom.set({ start, end: Math.min(days, Math.max(end + shift, start + minSpan)) });
    } else {
      const moved = Math.max(0, Math.min(start + shift, days - (end - start)));
      this.zoom.set({ start: moved, end: moved + (end - start) });
    }
  }

  protected endDrag(): void {
    this.drag = null;
  }

  /** The arrow keys move the span a few days at a time, for a reader without a pointer. */
  protected panBy(days: number, event: Event): void {
    event.preventDefault();
    const { start, end } = this.view().window;
    const moved = Math.max(0, Math.min(start + days, HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS - (end - start)));
    this.zoom.set({ start: moved, end: moved + (end - start) });
  }

  /** On a focused handle they move that side, keeping the span on the chart and at least the minimum wide. */
  protected resizeBy(side: 'start' | 'end', days: number, event: Event): void {
    event.preventDefault();
    const { start, end } = this.view().window;
    if (side === 'start') {
      this.zoom.set({ start: Math.max(0, Math.min(start + days, end - this.minSpan)), end });
    } else {
      this.zoom.set({ start, end: Math.min(this.windowDays, Math.max(end + days, start + this.minSpan)) });
    }
  }
}
