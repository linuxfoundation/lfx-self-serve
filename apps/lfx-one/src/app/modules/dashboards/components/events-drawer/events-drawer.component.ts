// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, model, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ChartComponent } from '@components/chart/chart.component';
import { MetricDeltaComponent } from '@components/metric-delta/metric-delta.component';
import { SelectComponent } from '@components/select/select.component';
import { DEFAULT_FOUNDATION_EVENTS_ATTENDANCE_DISTRIBUTION, DEFAULT_FOUNDATION_EVENTS_QUARTERLY, lfxColors } from '@lfx-one/shared/constants';
import { computePeriodDelta } from '@lfx-one/shared/utils';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, combineLatest, map, of, skip, switchMap, tap } from 'rxjs';

import type { ChartData, ChartOptions } from 'chart.js';
import type { FoundationEventsAttendanceDistributionResponse, FoundationEventsQuarterlyResponse, ZeroStubBarDataset } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-events-drawer',
  imports: [DrawerModule, DrawerOverlayDirective, ChartComponent, SelectComponent, ReactiveFormsModule, TooltipModule, MetricDeltaComponent],
  templateUrl: './events-drawer.component.html',
})
export class EventsDrawerComponent {
  // === Services ===
  private readonly projectContextService = inject(ProjectContextService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly fb = inject(FormBuilder);

  // === Static Options ===
  protected readonly timeRangeOptions = [{ label: 'Last 12 months', value: 'last-12-months' }];

  protected readonly quarterlyChartOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'rgba(255, 255, 255, 0.98)',
        titleColor: lfxColors.gray[900],
        bodyColor: lfxColors.gray[600],
        borderColor: lfxColors.gray[200],
        borderWidth: 1,
        padding: 10,
        cornerRadius: 6,
        callbacks: {
          label: (ctx) => ` ${(ctx.parsed.y as number).toLocaleString()} events`,
        },
      },
    },
    scales: {
      x: {
        display: true,
        grid: { display: false },
        border: { display: false },
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, maxRotation: 0 },
      },
      y: {
        display: true,
        grid: { color: lfxColors.gray[200], lineWidth: 1 },
        border: { display: false, dash: [3, 3] },
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, callback: (v) => (v as number).toLocaleString() },
        beginAtZero: true,
      },
    },
    datasets: { bar: { barPercentage: 0.6, categoryPercentage: 0.7, borderRadius: 3 } },
  };

  protected readonly attendanceChartOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'rgba(255, 255, 255, 0.98)',
        titleColor: lfxColors.gray[900],
        bodyColor: lfxColors.gray[600],
        borderColor: lfxColors.gray[200],
        borderWidth: 1,
        padding: 10,
        cornerRadius: 6,
        callbacks: {
          title: (ctx) => {
            const bucket = this.attendanceData().distribution[ctx[0].dataIndex];
            const bucketLabels: Record<string, string> = {
              Large: 'Large (1000+)',
              Medium: 'Medium (200-999)',
              Small: 'Small (<200)',
            };
            return bucketLabels[bucket?.bucket ?? ''] ?? bucket?.bucket ?? '';
          },
          label: (ctx) => ` events : ${(ctx.parsed.y as number).toLocaleString()}`,
        },
      },
    },
    scales: {
      x: {
        display: true,
        grid: { display: false },
        border: { display: true, color: lfxColors.gray[400], width: 1 },
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, padding: 4 },
      },
      y: {
        display: true,
        title: { display: true, text: 'Events', color: lfxColors.gray[500], font: { size: 11 } },
        grid: { color: lfxColors.gray[200], lineWidth: 1 },
        border: { display: true, color: lfxColors.gray[400], width: 1, dash: [3, 3] },
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, padding: 4, callback: (v) => `${v}` },
        beginAtZero: true,
      },
    },
    datasets: { bar: { barPercentage: 0.6, categoryPercentage: 0.7, borderRadius: 3 } },
  };

  // === Forms ===
  protected readonly headerForm: FormGroup = this.fb.group({
    timeRange: [{ value: 'last-12-months', disabled: true }],
  });

  // === Inputs ===
  // Quarterly events data is already fetched eagerly by the parent for the card's
  // sparkline; reuse it so the quarterly chart renders instantly on click instead of
  // re-fetching on visibility.
  public readonly data = input<FoundationEventsQuarterlyResponse>(DEFAULT_FOUNDATION_EVENTS_QUARTERLY);

  // True while the parent's eager quarterly fetch is in flight, so the quarterly chart
  // shows a spinner during a foundation switch while the drawer is open rather than
  // flashing the prior foundation's bars.
  public readonly dataLoading = input<boolean>(false);

  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === WritableSignals ===
  protected readonly drawerLoading = signal(false);

  // === Computed Signals ===
  private readonly drawerData = this.initDrawerData();
  protected readonly attendanceData: Signal<FoundationEventsAttendanceDistributionResponse> = computed(() => this.drawerData().attendance);
  // Gate on presence, not positivity: an all-zero quarter series still renders gray
  // zero-stub bars to match the foundation-health card (which always builds the chart).
  protected readonly hasQuarterlyData: Signal<boolean> = computed(() => this.data().quarterlyData.length > 0);
  protected readonly hasAttendanceData: Signal<boolean> = computed(() => this.attendanceData().distribution.length > 0);
  protected readonly metricValue: Signal<string> = this.initMetricValue();
  protected readonly delta = computed(() => computePeriodDelta(this.data().quarterlyData, 'vs last quarter'));

  protected readonly quarterlyChartData: Signal<ChartData<'bar'>> = this.initQuarterlyChartData();
  protected readonly attendanceChartData: Signal<ChartData<'bar'>> = this.initAttendanceChartData();

  // === Protected Methods ===
  protected onClose(): void {
    this.visible.set(false);
  }

  // === Private Initializers ===
  private initDrawerData(): Signal<{ attendance: FoundationEventsAttendanceDistributionResponse }> {
    const defaultValue = { attendance: DEFAULT_FOUNDATION_EVENTS_ATTENDANCE_DISTRIBUTION };
    return toSignal(
      // React to visibility AND the selected foundation so the drawer reloads when
      // an ED/Admin Mode user switches foundations while the drawer stays open.
      combineLatest([toObservable(this.visible), toObservable(this.projectContextService.selectedFoundation)]).pipe(
        skip(1),
        switchMap(([isVisible, foundation]) => {
          if (!isVisible) {
            this.drawerLoading.set(false);
            return of(defaultValue);
          }
          this.drawerLoading.set(true);
          const slug = foundation?.slug ?? '';
          if (!slug) {
            this.drawerLoading.set(false);
            return of(defaultValue);
          }
          return this.analyticsService.getFoundationEventsAttendanceDistribution(slug).pipe(
            map((attendance) => ({ attendance })),
            tap(() => this.drawerLoading.set(false)),
            catchError(() => {
              this.drawerLoading.set(false);
              return of(defaultValue);
            })
          );
        })
      ),
      { initialValue: defaultValue }
    );
  }

  private initQuarterlyChartData(): Signal<ChartData<'bar'>> {
    return computed(() => {
      const { quarterlyData, quarterlyLabels } = this.data();
      return {
        labels: quarterlyLabels,
        datasets: [
          {
            data: quarterlyData,
            backgroundColor: lfxColors.blue[500],
            // Pin hover color to the bar's own fill so the active bar doesn't darken and the rest don't read as ghosted.
            hoverBackgroundColor: lfxColors.blue[500],
            borderRadius: 3,
            borderSkipped: 'start',
            // Opt into the zero-bar stub plugin (registered by ChartComponent) so empty
            // quarters render as a 4px gray stub instead of invisible zero-height bars.
            zeroStub: true,
          } as ZeroStubBarDataset,
        ],
      };
    });
  }

  private initMetricValue(): Signal<string> {
    return computed(() => {
      const q = this.data().quarterlyData;
      return q.length ? q[q.length - 1].toLocaleString('en-US') : '0';
    });
  }

  private initAttendanceChartData(): Signal<ChartData<'bar'>> {
    return computed(() => {
      const { distribution } = this.attendanceData();
      const bucketLabels: Record<string, string> = {
        Large: 'Large (1000+)',
        Medium: 'Medium (200-999)',
        Small: 'Small (<200)',
      };
      const bucketColors: Record<string, string> = {
        Large: lfxColors.gray[400],
        Medium: lfxColors.emerald[400],
        Small: lfxColors.violet[500],
      };
      const barColors = distribution.map((d) => bucketColors[d.bucket] ?? lfxColors.gray[400]);
      return {
        labels: distribution.map((d) => bucketLabels[d.bucket] ?? d.bucket),
        datasets: [
          {
            data: distribution.map((d) => d.eventCount),
            backgroundColor: barColors,
            // Pin hover color to each bar's own fill so the active bar doesn't darken and the rest don't read as ghosted.
            hoverBackgroundColor: barColors,
            borderRadius: 3,
            borderSkipped: 'start',
          },
        ],
      };
    });
  }
}
