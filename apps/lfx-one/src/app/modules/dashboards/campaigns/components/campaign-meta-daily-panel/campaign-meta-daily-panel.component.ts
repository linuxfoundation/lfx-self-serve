// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CAMPAIGN_META_DAILY_PANEL_IDLE } from '@lfx-one/shared/constants/campaign-daily-performance.constants';
import type { CampaignMetaDailyPanelState } from '@lfx-one/shared/interfaces';
import { buildDailyPerformanceTable } from '@lfx-one/shared/utils/campaign-daily-performance.utils';
import { CampaignService } from '@services/campaign.service';
import { campaignMetaDailyFailureMessage } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * One Meta campaign's results per day (#7965, lfx-v2-campaign-service#1009), under the Optimize tab row's live
 * counters, over the trailing 30 days.
 *
 * Read only when the operator asks (Show / Refresh): every read reaches Meta, whose rate budget is shared across
 * foundations. A pure read: nothing is written or cached.
 */
@Component({
  selector: 'lfx-campaign-meta-daily-panel',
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

  /** How many times the operator asked THIS campaign; reset when the row's campaign changes. */
  private readonly attempts = linkedSignal<string, number>({
    source: () => JSON.stringify([this.projectSlug(), this.briefId(), this.campaignId()]),
    computation: () => 0,
  });

  protected readonly state: Signal<CampaignMetaDailyPanelState> = this.initState();
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show results by day' : 'Refresh by day'));

  /** Reads (or re-reads) the table. Ignored while a read is in flight or when the row is not addressable. */
  public load(): void {
    if (!this.canRead() || this.state().status === 'loading') {
      return;
    }
    this.attempts.update((n) => n + 1);
  }

  private initState(): Signal<CampaignMetaDailyPanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_META_DAILY_PANEL_IDLE);
          }
          return this.campaignService.getCampaignDailyPerformance(target.projectSlug, target.briefId, target.campaignId).pipe(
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
