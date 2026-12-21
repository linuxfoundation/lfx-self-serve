// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { parseCampaignName } from '@lfx-one/shared/constants';
import { CAMPAIGN_CREATIVE_PERFORMANCE_PANEL_IDLE } from '@lfx-one/shared/constants/campaign-creative-performance.constants';
import type { CampaignCreativePerformancePanelState } from '@lfx-one/shared/interfaces';
import { buildCreativePerformanceTable } from '@lfx-one/shared/utils/campaign-linkedin-creative-performance.utils';
import { CampaignService } from '@services/campaign.service';
import { campaignCreativePerformanceFailureState } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * One LinkedIn campaign's performance per creative (#7535, lfx-v2-campaign-service#917), under the
 * Optimize tab row's live counters: impressions, clicks, CTR, spend, conversions and leads by
 * creative, over the trailing 30 days.
 *
 * Read only when the operator asks (Show / Refresh): every read reaches LinkedIn, whose rate budget
 * is shared across foundations. A pure read: nothing is written or cached. A deployment whose
 * campaign-service does not serve the read yet answers `unavailable`: the panel says so in grey and
 * offers no button, so the row is never left with an error it cannot clear.
 */
@Component({
  selector: 'lfx-campaign-creative-performance-panel',
  templateUrl: './campaign-creative-performance-panel.component.html',
})
export class CampaignCreativePerformancePanelComponent {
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

  protected readonly state: Signal<CampaignCreativePerformancePanelState> = this.initState();
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show performance by creative' : 'Refresh by creative'));

  /** Reads (or re-reads) the table. Ignored while a read is in flight, once unavailable, or when the row is not addressable. */
  public load(): void {
    const status = this.state().status;
    if (!this.canRead() || status === 'loading' || status === 'unavailable') {
      return;
    }
    this.attempts.update((n) => n + 1);
  }

  private initState(): Signal<CampaignCreativePerformancePanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_CREATIVE_PERFORMANCE_PANEL_IDLE);
          }
          return this.campaignService.getCampaignCreativePerformance(target.projectSlug, target.briefId, target.campaignId).pipe(
            map(
              (read): CampaignCreativePerformancePanelState => ({
                status: 'ready',
                table: buildCreativePerformanceTable(read, parseCampaignName(this.campaignName()).adFormat),
                message: '',
              })
            ),
            catchError((error: unknown) => of(campaignCreativePerformanceFailureState(error))),
            startWith<CampaignCreativePerformancePanelState>({ status: 'loading', table: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_CREATIVE_PERFORMANCE_PANEL_IDLE }
    );
  }
}
