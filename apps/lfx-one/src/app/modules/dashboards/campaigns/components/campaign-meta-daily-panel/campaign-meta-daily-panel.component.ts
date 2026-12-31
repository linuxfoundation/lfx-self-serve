// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { CAMPAIGN_META_DAILY_PANEL_IDLE } from '@lfx-one/shared/constants';
import type { CampaignMetaDailyPanelState, DailyPerformanceRange } from '@lfx-one/shared/interfaces';
import { buildDailyPerformanceTable, dailyPerformanceRange } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { campaignMetaDailyFailureMessage } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * One Meta campaign's results per day (#7965, lfx-v2-campaign-service#1009), under the Optimize tab row's live
 * counters, over the days picked (#7969) or, with none, the trailing 30.
 *
 * Read only when the operator asks (Show / Refresh): every read reaches Meta, whose rate budget is shared across
 * foundations. A pure read: nothing is written or cached.
 */
@Component({
  selector: 'lfx-campaign-meta-daily-panel',
  imports: [InputTextComponent],
  templateUrl: './campaign-meta-daily-panel.component.html',
})
export class CampaignMetaDailyPanelComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input('');

  /** The route refuses an empty project or brief, so the button is withheld until both are known. */
  protected readonly canRead: Signal<boolean> = computed(() => this.projectSlug() !== '' && this.briefId() !== '');

  /** The row's campaign: everything the operator typed or asked for is dropped when it changes. */
  private readonly row = computed(() => JSON.stringify([this.projectSlug(), this.briefId(), this.campaignId()]));
  protected readonly days = computed(() => {
    this.row();
    return new FormGroup({ startDate: new FormControl('', { nonNullable: true }), endDate: new FormControl('', { nonNullable: true }) });
  });
  /** The two days as typed, as text, so an edit can be told from a repeat. */
  private readonly typed: Signal<string> = this.initTyped();
  /** Why the last ask read nothing; cleared as soon as either day changes. */
  protected readonly refusal = linkedSignal<string, string>({ source: () => this.row() + this.typed(), computation: () => '' });
  protected readonly refusalId = computed(() => `optimization-meta-daily-refusal-${this.campaignId()}`);

  /** The days the operator last asked for, a new object per ask; `null` before the first. */
  private readonly asked = linkedSignal<string, { range: DailyPerformanceRange | null } | null>({ source: this.row, computation: () => null });

  protected readonly state: Signal<CampaignMetaDailyPanelState> = this.initState();
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show results by day' : 'Refresh by day'));

  /** Reads (or re-reads) the table. Ignored while a read is in flight or when the row is not addressable. */
  public load(): void {
    if (!this.canRead() || this.state().status === 'loading') {
      return;
    }
    const { startDate, endDate } = this.days().getRawValue();
    const { range, refusal } = dailyPerformanceRange(startDate, endDate, new Date());
    this.refusal.set(refusal);
    if (refusal === '') {
      this.asked.set({ range });
    }
  }

  private initTyped(): Signal<string> {
    return toSignal(
      toObservable(this.days).pipe(
        switchMap((days) =>
          days.valueChanges.pipe(
            startWith(null),
            map(() => JSON.stringify(days.getRawValue()))
          )
        )
      ),
      { initialValue: '' }
    );
  }

  private initState(): Signal<CampaignMetaDailyPanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), asked: this.asked() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.asked === null) {
            return of(CAMPAIGN_META_DAILY_PANEL_IDLE);
          }
          return this.campaignService.getCampaignDailyPerformance(target.projectSlug, target.briefId, target.campaignId, target.asked.range).pipe(
            map((read): CampaignMetaDailyPanelState => ({ status: 'ready', table: buildDailyPerformanceTable(read), message: '' })),
            catchError((error: unknown) => of<CampaignMetaDailyPanelState>({ status: 'error', table: null, message: campaignMetaDailyFailureMessage(error) })),
            startWith<CampaignMetaDailyPanelState>({ status: 'loading', table: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_META_DAILY_PANEL_IDLE }
    );
  }
}
