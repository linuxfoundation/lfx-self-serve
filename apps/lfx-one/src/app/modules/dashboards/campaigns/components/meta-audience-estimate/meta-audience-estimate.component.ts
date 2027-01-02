// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { META_AUDIENCE_ESTIMATE_FAILED_MESSAGE } from '@lfx-one/shared/constants';
import type { MetaAudienceEstimateConfig, MetaAudienceEstimateState } from '@lfx-one/shared/interfaces';
import { metaAudienceEstimateKey, metaAudienceEstimateText } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

/**
 * Meta's estimate of the audience the Implement tab's settings would reach (#8105), asked with a button before anything is
 * created. An estimate made for settings that have since changed stays on screen, marked as such.
 */
@Component({
  selector: 'lfx-meta-audience-estimate',
  imports: [ButtonComponent],
  templateUrl: './meta-audience-estimate.component.html',
})
export class MetaAudienceEstimateComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  /** The settings a create would send now, as an estimate takes them. */
  public readonly config = input.required<MetaAudienceEstimateConfig>();
  /** Why no estimate can be asked for yet, or `null`. */
  public readonly hold = input<string | null>(null);

  protected readonly state = signal<MetaAudienceEstimateState>({ status: 'idle' });
  /** The outcome as a sentence, and whether the settings have changed since. */
  protected readonly result = computed<{ text: string; outdated: boolean } | null>(() => {
    const state = this.state();
    if (state.status !== 'ready') return null;
    // Settings no estimate can be asked with aren't all in the key, so a hold marks the last one too.
    const outdated = this.hold() !== null || state.key !== metaAudienceEstimateKey(this.projectSlug(), this.config());
    return { text: metaAudienceEstimateText(state.estimate), outdated };
  });

  protected readonly errorText = computed<string>(() => {
    const state = this.state();
    return state.status === 'error' ? state.message : '';
  });

  private readonly requests = new Subject<{ projectSlug: string; config: MetaAudienceEstimateConfig }>();

  public constructor() {
    this.requests
      .pipe(
        switchMap(({ projectSlug, config }) =>
          this.campaignService.estimateMetaAudience(projectSlug, config).pipe(
            map((estimate): MetaAudienceEstimateState => ({ status: 'ready', key: metaAudienceEstimateKey(projectSlug, config), estimate })),
            catchError((error: unknown) =>
              of<MetaAudienceEstimateState>({ status: 'error', message: extractErrorMessage(error, META_AUDIENCE_ESTIMATE_FAILED_MESSAGE) })
            ),
            startWith<MetaAudienceEstimateState>({ status: 'loading' })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.state.set(state));
  }

  protected estimate(): void {
    this.requests.next({ projectSlug: this.projectSlug(), config: this.config() });
  }
}
