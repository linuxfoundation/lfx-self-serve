// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { ChartComponent } from '@components/chart/chart.component';
import { TagComponent } from '@components/tag/tag.component';
import { BEHIND_GOAL_PERCENT_THRESHOLD, EMAIL_CAMPAIGN_LIMIT, lfxColors, ON_TRACK_PERCENT_THRESHOLD, PAID_CAMPAIGN_LIMIT } from '@lfx-one/shared/constants';
import { formatIsoDateLabel, formatNumber, hexToRgba } from '@lfx-one/shared/utils';
import { MetricCountPipe, MetricMoneyPipe, MetricNumberPipe, MetricPercentPipe } from '@app/shared/pipes/format-metric.pipe';
import { AnalyticsService } from '@services/analytics.service';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { Skeleton } from 'primeng/skeleton';
import { catchError, combineLatest, distinctUntilChanged, finalize, of, switchMap } from 'rxjs';

import type { ChartData, ChartOptions } from 'chart.js';
import type { EventDetailResponse, EventDrawerFocus, EventPaidCampaign } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-event-detail-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgClass,
    DrawerModule,
    DrawerOverlayDirective,
    Skeleton,
    ButtonComponent,
    CardComponent,
    TagComponent,
    ChartComponent,
    MetricCountPipe,
    MetricMoneyPipe,
    MetricNumberPipe,
    MetricPercentPipe,
  ],
  templateUrl: './event-detail-drawer.component.html',
})
export class EventDetailDrawerComponent {
  private readonly analyticsService = inject(AnalyticsService);

  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === Inputs ===
  /** Event id to load when the drawer opens. */
  public readonly eventId = input<string | null>(null);
  /** Foundation the event belongs to; required by the server to scope the read. */
  public readonly foundationSlug = input<string | undefined>();
  /**
   * Which half of the event story to show, set by the roster cell the user clicked:
   * - 'b2c' — registrations and the paid/email campaigns that drove them
   * - 'b2b' — sponsorship revenue and sponsors by tier
   *
   * Bound from the roster via EVENTS_SPLIT_TO_DRAWER_FOCUS, so clicking the registrations bar
   * opens the attendance story and the sponsorship bar opens the revenue story.
   */
  public readonly focus = input<EventDrawerFocus>('b2c');

  // === Computed: section visibility from focus ===
  /** Registration-side sections (pacing, paid, email) — hidden in the sponsorship view. */
  protected readonly showRegistrations = computed(() => this.focus() !== 'b2b');
  /** Sponsorship-side sections (revenue, tiers) — hidden in the attendance view. */
  protected readonly showSponsorship = computed(() => this.focus() !== 'b2c');

  // === Paid performance breakdown (per-campaign rows) ===

  /** Paid-ad campaigns for this event. */
  protected readonly paidCampaigns = computed(() => this.detail()?.paidCampaigns ?? []);

  /**
   * Totals across the paid campaigns this drawer received. The server returns the top campaigns
   * by spend (PAID_CAMPAIGN_LIMIT), so on an event that exceeds the cap this is a top-N summary,
   * not an event-wide total — `paidTruncated` drives the label that says so.
   */
  protected readonly paidTotals = computed(() => {
    const campaigns = this.paidCampaigns();
    const spend = campaigns.reduce((sum, c) => sum + c.spend, 0);
    const conversions = campaigns.reduce((sum, c) => sum + c.conversions, 0);
    const clicks = campaigns.reduce((sum, c) => sum + c.clicks, 0);
    const impressions = campaigns.reduce((sum, c) => sum + c.impressions, 0);
    return {
      spend,
      conversions,
      clicks,
      impressions,
      cpa: conversions > 0 ? spend / conversions : null,
      ctr: impressions > 0 ? (clicks / impressions) * 100 : null,
    };
  });

  /**
   * Per-campaign rows, biggest spender first. `sharePercent` is each campaign's slice of total paid
   * spend, so the list reads as a budget allocation as well as a performance ranking.
   */
  protected readonly paidChannels = computed(() => {
    const campaigns = this.paidCampaigns();
    const totalSpend = campaigns.reduce((sum, c) => sum + c.spend, 0);
    return [...campaigns]
      .sort((a, b) => b.spend - a.spend)
      .map((c) => ({
        ...c,
        // Same campaign can run on two platforms, so neither field alone is a stable @for key.
        key: `${c.name}::${c.platform}`,
        // Resolved here rather than in the template: a method call in the binding re-runs on every
        // change-detection pass (docs/reviews/frontend-checklist.md §4), and this list re-renders
        // whenever the drawer does.
        icon: this.platformIcon(c.platform),
        ctr: c.impressions > 0 ? (c.clicks / c.impressions) * 100 : null,
        sharePercent: totalSpend > 0 ? Math.round((c.spend / totalSpend) * 100) : 0,
        // Efficiency read against this event's own blended CPA — not an absolute benchmark.
        tone: this.paidTone(c.cpa, totalSpend, campaigns),
      }));
  });

  /** True when the server capped the paid list, so the summary covers only the rows shown. */
  protected readonly paidTruncated = computed(() => this.paidCampaigns().length >= PAID_CAMPAIGN_LIMIT);

  /** True when any paid spend is recorded for this event. */
  protected readonly hasPaid = computed(() => this.paidCampaigns().length > 0);

  /**
   * Whether the per-campaign rows are shown. Starts expanded so the section reads in full by
   * default; the summary pill stays visible when collapsed, so collapsing trades the campaign
   * breakdown for a compact summary rather than hiding the numbers entirely.
   */
  protected readonly paidExpanded = signal(true);

  // === Email performance breakdown (per-campaign rows) ===

  /** Email campaigns matched to this event. */
  protected readonly emailCampaigns = computed(() => this.detail()?.emailCampaigns ?? []);

  /**
   * Totals across the email campaigns this drawer received — top sends, capped server-side the
   * same way as paid. Open rate and CTR are recomputed from the summed
   * counts rather than averaged across campaigns — averaging rates would weight a 50-send
   * email the same as a 50,000-send one.
   */
  protected readonly emailTotals = computed(() => {
    const campaigns = this.emailCampaigns();
    const sends = campaigns.reduce((sum, c) => sum + c.sends, 0);
    const opens = campaigns.reduce((sum, c) => sum + c.opens, 0);
    const clicks = campaigns.reduce((sum, c) => sum + c.clicks, 0);
    return {
      sends,
      opens,
      clicks,
      openRate: sends > 0 ? (opens / sends) * 100 : null,
      ctr: sends > 0 ? (clicks / sends) * 100 : null,
    };
  });

  /** Per-email rows, widest reach first, with each email's share of total sends. */
  protected readonly emailChannels = computed(() => {
    const campaigns = this.emailCampaigns();
    const totalSends = campaigns.reduce((sum, c) => sum + c.sends, 0);
    return [...campaigns]
      .sort((a, b) => b.sends - a.sends)
      .map((c) => ({
        ...c,
        sharePercent: totalSends > 0 ? Math.round((c.sends / totalSends) * 100) : 0,
      }));
  });

  /** True when the server capped the email list; mirrors paidTruncated. */
  protected readonly emailTruncated = computed(() => this.emailCampaigns().length >= EMAIL_CAMPAIGN_LIMIT);

  /** True when any email activity is recorded for this event. */
  protected readonly hasEmail = computed(() => this.emailCampaigns().length > 0);

  /** Whether the per-email rows are shown; mirrors the paid section's collapse behavior. */
  protected readonly emailExpanded = signal(true);

  // === WritableSignals ===
  /**
   * Set by the detail stream rather than derived from `detail() === null`. The request can end in
   * an error, so a derived flag would leave the skeleton up forever instead of falling through.
   */
  protected readonly loading = signal(false);
  /**
   * Distinguishes "we could not load this" from "this event has no detail" — both leave `detail()`
   * null, but only one of them should tell the user something went wrong.
   */
  protected readonly failed = signal(false);

  // === Computed Signals ===
  protected readonly detail: Signal<EventDetailResponse | null> = this.initDetail();

  // Registration progress (0–100) when a real goal exists.
  protected readonly regProgress = computed(() => {
    const d = this.detail();
    if (!d || d.registrations.goal <= 0) return null;
    return Math.min(100, Math.round((d.registrations.actual / d.registrations.goal) * 100));
  });
  // Sponsorship progress (0–100) when a real goal exists.
  protected readonly sponProgress = computed(() => {
    const d = this.detail();
    if (!d || d.sponsorshipRevenue.goal <= 0) return null;
    return Math.min(100, Math.round((d.sponsorshipRevenue.actual / d.sponsorshipRevenue.goal) * 100));
  });

  // Whether we have a daily curve to plot (needs the per-day prediction rows).
  protected readonly hasPacingChart = computed(() => (this.detail()?.pacing.points.length ?? 0) > 0);

  /**
   * Days remaining before the event, counting down, or null once it has passed.
   *
   * DAYS_LEFT_FROM_YESTERDAY is negative while an event is upcoming and rises toward 0 on the day
   * itself — verified in the warehouse: Linux Plumbers Conference 2026 reads -54 against a curve
   * spanning -86..0. A past event keeps counting up past 0. Negating it turns the column into the
   * number a reader means by "days left", and makes "has it happened yet" a single sign test.
   */
  protected readonly daysLeft = computed<number | null>(() => {
    const raw = this.detail()?.pacing.daysLeft;
    if (raw === null || raw === undefined) return null;
    const remaining = -raw;
    return remaining > 0 ? remaining : null;
  });

  protected readonly predictedRange = computed<{ low: string; high: string } | null>(() => {
    const pacing = this.detail()?.pacing;
    if (!pacing || !pacing.available || pacing.predictedLow === null || pacing.predictedHigh === null) return null;
    // Compared as rendered text, not as rounded numbers. Rounding alone only settles the sub-1,000
    // branch: above it formatNumber compacts to one decimal, so 1,240 and 1,244 round apart, pass
    // a numeric gate, and then both print "1.2K" — the collapsed range this exists to hide, at the
    // scale these events actually run (the curve fix cites an event at 1,244). Formatting here and
    // handing the template strings means the gate compares exactly what the reader sees.
    const low = formatNumber(Math.round(pacing.predictedLow));
    const high = formatNumber(Math.round(pacing.predictedHigh));
    return low === high ? null : { low, high };
  });

  // Registration-pacing line chart over days-to-event: the predicted average with its low/high
  // band, plus the current-year actuals and — when the event has a prior edition — last year's
  // curve. The actuals come from MARKETING_EVENT_REGISTRATION_PREDICTIONS' per-day cumulative
  // columns, which hold the measured count for every day at or before today.
  protected readonly pacingChartData: Signal<ChartData<'line'>> = computed(() => this.buildPacingChart());

  protected readonly pacingChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: true,
        position: 'bottom',
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          color: lfxColors.gray[500],
          font: { size: 11 },
          // Hide the low/high band series from the legend — the shaded area is self-explanatory.
          filter: (item) => item.text !== 'Predicted high' && item.text !== 'Predicted low',
        },
      },
      tooltip: {
        enabled: true,
        callbacks: {
          // Rounded to match the headline. Chart.js renders the raw datum by default, so hovering
          // a point showed "444.471" beneath a card reading "444" — the same fractional person the
          // metricCount pipe exists to remove, on the larger of the two surfaces.
          //
          // `parsed.y` is nullable because the current-year series is deliberately null past
          // today; those points carry no value to label, so the row is dropped rather than
          // rendered as a rounded zero.
          label: (item) => (item.parsed.y === null ? '' : `${item.dataset.label}: ${formatNumber(Math.round(item.parsed.y))}`),
        },
      },
    },
    scales: {
      x: {
        // No `reverse` here. This is a category axis, so points render in array order, and the
        // query returns DAYS_TO_EVENT ascending — most negative first, 0 (the event) last, so the
        // event lands on the right. Reversing as well would flip it back and run time backwards.
        title: { display: true, text: 'Days to event', color: lfxColors.gray[400], font: { size: 10 } },
        grid: { display: false },
        ticks: { color: lfxColors.gray[500], font: { size: 10 }, maxTicksLimit: 8 },
      },
      y: {
        beginAtZero: true,
        grid: { color: lfxColors.gray[200] },
        border: { display: false },
        ticks: { color: lfxColors.gray[500], font: { size: 10 } },
      },
    },
    elements: { point: { radius: 0, hitRadius: 8 }, line: { tension: 0.3, borderWidth: 2 } },
  };

  /**
   * Everything the template renders as a derived label, computed once per detail change rather
   * than called from the template — these do locale, number and string formatting, which a
   * template invocation would re-run on every change-detection pass (docs/reviews/frontend-checklist.md §4).
   */
  protected readonly dateLabel = computed(() => formatIsoDateLabel(this.detail()?.startDate ?? ''));
  protected readonly vsLastYearLabel = computed(() => this.formatVsLastYear(this.detail()?.vsLastYear ?? null, this.detail()?.hasPriorYear ?? false));
  protected readonly locationLabel = computed(() => {
    const d = this.detail();
    if (!d) return '';
    return [d.location, d.city, d.country].filter((part) => part && part.length).join(', ');
  });
  /**
   * Goal-bar tone from the shared thresholds rather than literals, so this bar and the roster's
   * bar + at-risk icon move together when either constant is tuned.
   */
  protected readonly registrationsTone = computed(() => {
    const percent = this.regProgress();
    if (percent === null) return null;
    if (percent >= ON_TRACK_PERCENT_THRESHOLD) return 'good';
    if (percent >= BEHIND_GOAL_PERCENT_THRESHOLD) return 'warn';
    return 'critical';
  });

  /**
   * Human label for the comparison pace rating.
   *
   * Every label names the baseline explicitly. This tag reads against the prior edition's
   * registration curve, while the sentence beside it reads against the goal — two different
   * axes that legitimately disagree, so an event registering faster than last year but still
   * short of goal showed a green "Pacing ahead" tag directly opposite "327 registrations behind
   * goal". Naming the baseline is what makes both readable as true at once.
   */
  protected readonly paceRatingLabel = computed(() => {
    // Gated on hasPriorYear for the same reason the "vs Last year" card is: every label here
    // names last year as its baseline, so without a prior edition there is nothing to be ahead
    // of. The warehouse supplies a compScore regardless, which put "Ahead of last year" directly
    // above "no prior year" on the same event.
    if (!this.detail()?.hasPriorYear) return 'No pace signal';
    switch (this.detail()?.compScore) {
      case 'high':
        return 'Ahead of last year';
      case 'medium':
        return 'On pace with last year';
      case 'low':
        return 'Behind last year';
      default:
        return 'No pace signal';
    }
  });
  /** "N registrations behind goal" when there is a real, unmet goal; otherwise null. */
  protected readonly behindGoalLabel = computed(() => {
    const d = this.detail();
    if (!d || d.registrations.goal <= 0) return null;
    const gap = d.registrations.goal - d.registrations.actual;
    if (gap <= 0) return 'Registration goal met';
    return `${formatNumber(gap)} registrations behind goal`;
  });

  // === Protected Methods ===
  protected onClose(): void {
    this.visible.set(false);
  }

  /** Toggle the paid channel performance breakdown open/closed. */
  protected togglePaid(): void {
    this.paidExpanded.update((expanded) => !expanded);
  }

  /** Toggle the email channel performance breakdown open/closed. */
  protected toggleEmail(): void {
    this.emailExpanded.update((expanded) => !expanded);
  }

  // === Protected Helpers (template) ===
  /** lfx-tag severity for the registration-pace rating. */
  protected paceSeverity(): 'success' | 'warn' | 'danger' | 'secondary' {
    // Same gate as paceRatingLabel, which it colours: without it a "No pace signal" badge kept
    // compScore's green, reading as a healthy verdict the label explicitly declines to make.
    if (!this.detail()?.hasPriorYear) return 'secondary';
    switch (this.detail()?.compScore) {
      case 'high':
        return 'success';
      case 'medium':
        return 'warn';
      case 'low':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  /**
   * Brand icon per ad platform. Falls back to a generic bullhorn so an unmapped
   * platform still renders a sensible row rather than an empty gutter.
   */
  private platformIcon(platform: string): string {
    const p = platform.toLowerCase();
    if (p.includes('google')) return 'fa-brands fa-google';
    if (p.includes('linkedin')) return 'fa-brands fa-linkedin';
    if (p.includes('reddit')) return 'fa-brands fa-reddit-alien';
    if (p.includes('twitter') || p.includes('x ads')) return 'fa-brands fa-x-twitter';
    if (p.includes('meta') || p.includes('facebook')) return 'fa-brands fa-meta';
    if (p.includes('microsoft') || p.includes('bing')) return 'fa-brands fa-microsoft';
    return 'fa-solid fa-bullhorn';
  }

  /**
   * Registration pace vs last year as a signed percent string, or null when no baseline.
   *
   * `hasPriorYear` is checked first and independently of the ratio: the warehouse supplies a
   * non-null PERCENT_COMPARISON_TO_PREV_YEAR even for an event with no prior edition, and a
   * ratio of exactly 1 then rendered as "On par with last year" — a comparison against an
   * edition that never happened. Returning null here routes the template to its
   * "no prior year" branch instead, which is the honest reading.
   */
  private formatVsLastYear(vsLastYear: number | null, hasPriorYear: boolean): string | null {
    if (!hasPriorYear) return null;
    if (vsLastYear === null) return null;
    const pct = Math.round((vsLastYear - 1) * 100);
    if (pct > 0) return `+${pct}% vs last year`;
    if (pct < 0) return `${pct}% vs last year`;
    return 'On par with last year';
  }

  // === Private Helpers ===

  /**
   * Efficiency tone for a platform, judged against this event's own blended CPA rather than an
   * absolute benchmark — CPAs vary far too much by geo and channel for a fixed threshold to mean
   * anything. Within 20% of blended reads neutral; materially cheaper is good, pricier is warn.
   */
  private paidTone(cpa: number | null, totalSpend: number, campaigns: readonly EventPaidCampaign[]): 'good' | 'warn' | 'none' {
    if (cpa === null) return 'none';
    const totalConv = campaigns.reduce((sum, c) => sum + c.conversions, 0);
    if (totalConv <= 0 || totalSpend <= 0) return 'none';
    const blended = totalSpend / totalConv;
    if (cpa <= blended * 0.8) return 'good';
    if (cpa >= blended * 1.2) return 'warn';
    return 'none';
  }

  private buildPacingChart(): ChartData<'line'> {
    const points = this.detail()?.pacing.points ?? [];
    const labels = points.map((point) => point.daysToEvent);

    return {
      labels,
      datasets: [
        // Prediction band (low..high) drawn first so the lines sit on top. The 'high' line
        // fills down to the 'low' line, shading the confidence range in a faint violet.
        {
          label: 'Predicted high',
          data: points.map((point) => point.predictedHigh),
          borderColor: 'transparent',
          // hexToRgba(lfxColors.violet[500]) per .claude/rules/styling.md — the hardcoded rgba was
          // not only brittle, it was the wrong violet: lfxColors.violet[500] is #8E51FF, while the
          // literal encoded #8B5CF6, so the band was off-brand against the lines it shades.
          backgroundColor: hexToRgba(lfxColors.violet[500], 0.08),
          pointRadius: 0,
          fill: '+1',
        },
        {
          label: 'Predicted low',
          data: points.map((point) => point.predictedLow),
          borderColor: 'transparent',
          backgroundColor: 'transparent',
          pointRadius: 0,
          fill: false,
        },
        {
          label: 'Current year',
          data: points.map((point) => point.current),
          borderColor: lfxColors.blue[500],
          backgroundColor: 'transparent',
          spanGaps: false,
        },
        // Only when a prior-year edition exists — the headline already gates on hasPriorYear, and
        // an all-null series would otherwise render as a legend entry with no line behind it.
        ...(this.detail()?.hasPriorYear
          ? [
              {
                label: 'Last year',
                data: points.map((point) => point.priorYear),
                borderColor: lfxColors.gray[400],
                backgroundColor: 'transparent',
                borderDash: [4, 4],
              },
            ]
          : []),
        {
          label: 'Predicted',
          data: points.map((point) => point.predictedAvg),
          borderColor: lfxColors.violet[500],
          backgroundColor: 'transparent',
          borderDash: [6, 4],
        },
      ],
    };
  }

  // === Private Initializers ===
  private initDetail(): Signal<EventDetailResponse | null> {
    // Lazy-load on open, and reload when the selected event changes. Both are triggers: the
    // drawer stays open while the user clicks a different roster row, so watching `visible`
    // alone would leave the previous event's numbers on screen under the new event's name.
    return toSignal(
      combineLatest([toObservable(this.visible), toObservable(this.eventId), toObservable(this.foundationSlug)]).pipe(
        // The parent sets eventId and visible in two separate writes, so one open produces two
        // emissions; dedupe the triple so that lands as a single fetch rather than a duplicate.
        distinctUntilChanged(([prevOpen, prevId, prevSlug], [open, id, slug]) => prevOpen === open && prevId === id && prevSlug === slug),
        switchMap(([open, id, slug]) => {
          if (!open || !id || !slug) {
            this.loading.set(false);
            return of(null);
          }
          this.loading.set(true);
          this.failed.set(false);
          // finalize, not a tap on the value — the stream can end in an error, and that still
          // has to clear the skeleton. The error is caught here rather than in the service so a
          // failure renders "couldn't load" instead of the "no detail" empty state.
          return this.analyticsService.getEventDetail(id, slug).pipe(
            catchError((error: unknown) => {
              console.error('[analytics] event-detail failed', { eventId: id, foundationSlug: slug, error });
              this.failed.set(true);
              return of(null);
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }
}
