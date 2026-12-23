// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CAMPAIGN_AD_STRENGTH_PANEL_IDLE, GOOGLE_STATUS_TONE_CLASSES } from '@lfx-one/shared/constants';
import type { CampaignAdStrengthPanelState } from '@lfx-one/shared/interfaces';
import { summariseAdStrength } from '@lfx-one/shared/utils/campaign-google-ad-strength.utils';
import { CampaignService } from '@services/campaign.service';
import { campaignAdStrengthReadErrorMessage } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * Google's Ad Strength for one created Google campaign (#7137), on the Implement tab's "Already
 * created" table. Campaigns are created PAUSED, so this is where an operator sees Google's rating,
 * and its suggestions, before enabling one; the ad copy rules ask for Excellent.
 *
 * Read only when the operator asks (Check / Check again): every read reaches Google, and the table
 * can list several campaigns. A pure read: nothing is written or cached. Failed, loading and result
 * states are kept apart, so a failed read is never shown as "no ads" or as a rating.
 */
@Component({
  selector: 'lfx-campaign-ad-strength-panel',
  templateUrl: './campaign-ad-strength-panel.component.html',
})
export class CampaignAdStrengthPanelComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input('');

  /** The badge classes of an ad's policy approval (#7398), by tone. */
  protected readonly approvalClasses = GOOGLE_STATUS_TONE_CLASSES;

  /** The route refuses an empty project or brief, so the button is withheld until both are known. */
  protected readonly canRead: Signal<boolean> = computed(() => this.projectSlug() !== '' && this.briefId() !== '');

  /** How many times the operator asked THIS campaign; reset when the row's campaign changes. */
  private readonly attempts = linkedSignal<string, number>({
    source: () => JSON.stringify([this.projectSlug(), this.briefId(), this.campaignId()]),
    computation: () => 0,
  });

  protected readonly state: Signal<CampaignAdStrengthPanelState> = this.initState();
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Check Ad Strength' : 'Check again'));

  /** Reads (or re-reads) the rating. Ignored while a read is in flight or the row is not addressable. */
  public load(): void {
    if (!this.canRead() || this.state().status === 'loading') {
      return;
    }
    this.attempts.update((n) => n + 1);
  }

  private initState(): Signal<CampaignAdStrengthPanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_AD_STRENGTH_PANEL_IDLE);
          }
          return this.campaignService.getCampaignAdStrength(target.projectSlug, target.briefId, target.campaignId).pipe(
            map((read): CampaignAdStrengthPanelState => ({ status: 'ready', summary: summariseAdStrength(read), message: '' })),
            catchError((error: unknown) =>
              of<CampaignAdStrengthPanelState>({ status: 'error', summary: null, message: campaignAdStrengthReadErrorMessage(error) })
            ),
            startWith<CampaignAdStrengthPanelState>({ status: 'loading', summary: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_AD_STRENGTH_PANEL_IDLE }
    );
  }
}
