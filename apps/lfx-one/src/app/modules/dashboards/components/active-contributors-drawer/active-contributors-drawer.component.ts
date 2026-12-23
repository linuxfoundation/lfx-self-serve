// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, model, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ChartComponent } from '@components/chart/chart.component';
import { InsightsHandoffSectionComponent } from '@components/insights-handoff-section/insights-handoff-section.component';
import { SelectComponent } from '@components/select/select.component';
import {
  DEFAULT_FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY,
  DEFAULT_FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY_DISTINCT,
  DEFAULT_FOUNDATION_CONTRIBUTORS_DISTRIBUTION,
  lfxColors,
} from '@lfx-one/shared/constants';
import { buildLensAwareInsightsUrl, hexToRgba } from '@lfx-one/shared/utils';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, combineLatest, forkJoin, of, skip, switchMap, tap } from 'rxjs';

import type { ChartData, ChartOptions } from 'chart.js';
import type {
  ActiveContributorsMoMDelta,
  FoundationActiveContributorsMonthlyDistinctResponse,
  FoundationActiveContributorsMonthlyResponse,
  FoundationContributorsDistributionResponse,
  UniqueContributorsDailyResponse,
} from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-active-contributors-drawer',
  imports: [DrawerModule, DrawerOverlayDirective, ChartComponent, SelectComponent, ReactiveFormsModule, InsightsHandoffSectionComponent, TooltipModule],
  templateUrl: './active-contributors-drawer.component.html',
})
export class ActiveContributorsDrawerComponent {
  // === Services ===
  private readonly projectContextService = inject(ProjectContextService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly fb = inject(FormBuilder);

  // === Static Options ===
  protected readonly timeRangeOptions = [{ label: 'Last 12 months', value: 'last-12-months' }];

  protected readonly trendChartOptions: ChartOptions<'bar'> = {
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
          label: (ctx) => ` ${(ctx.parsed.y as number).toLocaleString()} contributors`,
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
    datasets: { bar: { barPercentage: 0.6, categoryPercentage: 0.7 } },
  };

  protected readonly distributionChartOptions: ChartOptions<'bar'> = {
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
          label: (ctx) => ` Share: ${(ctx.parsed.y as number).toFixed(1)}%`,
          afterLabel: (ctx) => {
            const band = this.distributionData().distribution[ctx.dataIndex];
            return band ? ` ${band.contributorCount.toLocaleString()} contributors` : '';
          },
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
        title: { display: true, text: 'Contribution Share', color: lfxColors.gray[500], font: { size: 11 } },
        grid: { color: lfxColors.gray[200], lineWidth: 1 },
        border: { display: true, color: lfxColors.gray[400], width: 1, dash: [3, 3] },
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, padding: 4, callback: (v) => `${v}%` },
      },
    },
    datasets: { bar: { barPercentage: 0.6, categoryPercentage: 0.7 } },
  };

  protected readonly momChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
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
          label: (ctx) => ` ${(ctx.parsed.y as number).toLocaleString('en-US')} contributors`,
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
        ticks: { color: lfxColors.gray[500], font: { size: 12 }, callback: (v) => (v as number).toLocaleString('en-US') },
        beginAtZero: true,
      },
    },
    datasets: { line: { tension: 0.4, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4 } },
  };

  // === Forms ===
  protected readonly headerForm: FormGroup = this.fb.group({
    timeRange: [{ value: 'last-12-months', disabled: true }],
  });

  // === Inputs ===
  public readonly data = input<UniqueContributorsDailyResponse>({ data: [], avgContributors: 0, totalDays: 0 });

  // Monthly-distinct contributor counts are already fetched eagerly by the parent for
  // the card's sparkline; reuse them so the MoM chart renders instantly on click
  // instead of re-fetching on visibility.
  public readonly momData = input<FoundationActiveContributorsMonthlyDistinctResponse>(DEFAULT_FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY_DISTINCT);

  // True while the parent's eager monthly-distinct fetch is in flight, so the MoM chart
  // shows a spinner during a foundation switch while the drawer is open.
  public readonly momDataLoading = input<boolean>(false);

  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === WritableSignals ===
  protected readonly drawerLoading = signal(false);

  // === Computed Signals ===
  protected readonly insightsUrl: Signal<string> = computed(() =>
    buildLensAwareInsightsUrl(this.projectContextService.activeContext()?.slug, this.projectContextService.isFoundationContext(), {
      projectSubPath: 'contributors',
      projectParams: { timeRange: 'alltime', widget: 'contributors-leaderboard' },
    })
  );

  // Headline reuses the parent's canonical 12-month daily average instead of recomputing it.
  protected readonly metricValue: Signal<string> = this.initMetricValue();
  protected readonly hasData: Signal<boolean> = computed(() => this.data().avgContributors > 0);

  private readonly drawerData = this.initDrawerData();
  protected readonly monthlyTrendData: Signal<FoundationActiveContributorsMonthlyResponse> = computed(() => this.drawerData().monthly);
  protected readonly distributionData: Signal<FoundationContributorsDistributionResponse> = computed(() => this.drawerData().distribution);
  protected readonly hasTrendData: Signal<boolean> = computed(() => this.monthlyTrendData().monthlyData.length > 0);
  protected readonly hasDistributionData: Signal<boolean> = computed(() => this.distributionData().distribution.length > 0);
  protected readonly hasMomData: Signal<boolean> = computed(() => this.momData().monthlyData.length > 0);

  protected readonly trendChartData: Signal<ChartData<'bar'>> = this.initTrendChartData();
  protected readonly distributionChartData: Signal<ChartData<'bar'>> = this.initDistributionChartData();
  protected readonly momDelta: Signal<ActiveContributorsMoMDelta> = this.initMomDelta();
  protected readonly momChartData: Signal<ChartData<'line'>> = this.initMomChartData();

  // === Protected Methods ===
  protected onClose(): void {
    this.visible.set(false);
  }

  // === Private Initializers ===
  private initMetricValue(): Signal<string> {
    return computed(() => {
      const avg = this.data().avgContributors;
      return avg > 0 ? Math.round(avg).toLocaleString('en-US') : '';
    });
  }

  private initDrawerData(): Signal<{
    monthly: FoundationActiveContributorsMonthlyResponse;
    distribution: FoundationContributorsDistributionResponse;
  }> {
    const defaultValue = {
      monthly: DEFAULT_FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY,
      distribution: DEFAULT_FOUNDATION_CONTRIBUTORS_DISTRIBUTION,
    };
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
          return forkJoin({
            monthly: this.analyticsService.getFoundationActiveContributorsMonthly(slug),
            distribution: this.analyticsService.getFoundationContributorsDistribution(slug),
          }).pipe(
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

  private initTrendChartData(): Signal<ChartData<'bar'>> {
    return computed(() => {
      const { monthlyData, monthlyLabels } = this.monthlyTrendData();
      return {
        labels: monthlyLabels,
        datasets: [
          {
            data: monthlyData,
            backgroundColor: lfxColors.blue[500],
            borderRadius: 4,
          },
        ],
      };
    });
  }

  private initDistributionChartData(): Signal<ChartData<'bar'>> {
    return computed(() => {
      const { distribution } = this.distributionData();
      const bandColors: Record<string, string> = {
        'Top 10%': '#475569',
        'Next 40%': '#64748b',
        'Bottom 50%': '#94a3b8',
      };
      return {
        labels: distribution.map((d) => `${d.band} contributors`),
        datasets: [
          {
            data: distribution.map((d) => d.contributionSharePercentage),
            backgroundColor: distribution.map((d) => bandColors[d.band] ?? lfxColors.gray[400]),
            borderRadius: 4,
            borderSkipped: 'start',
          },
        ],
      };
    });
  }

  private initMomDelta(): Signal<ActiveContributorsMoMDelta> {
    return computed(() => {
      const mom = this.momData();
      // delta + direction are validated server-side for adjacent, current months.
      return {
        latest: mom.latest,
        latestLabel: mom.latest.toLocaleString('en-US'),
        deltaPercent: mom.momDeltaPercent,
        deltaLabel: mom.momDeltaPercent === null ? '' : Math.abs(mom.momDeltaPercent).toFixed(1),
        direction: mom.momDirection,
      };
    });
  }

  private initMomChartData(): Signal<ChartData<'line'>> {
    return computed(() => {
      const { monthlyData, monthlyLabels } = this.momData();
      return {
        labels: monthlyLabels,
        datasets: [
          {
            data: monthlyData,
            borderColor: lfxColors.blue[500],
            backgroundColor: hexToRgba(lfxColors.blue[400], 0.2),
            fill: true,
            // A single-point line dataset has no segment, so the sole point
            // must be visible or the chart renders blank for new foundations.
            pointRadius: monthlyData.length === 1 ? 3 : 0,
            pointHoverRadius: 4,
          },
        ],
      };
    });
  }
}
