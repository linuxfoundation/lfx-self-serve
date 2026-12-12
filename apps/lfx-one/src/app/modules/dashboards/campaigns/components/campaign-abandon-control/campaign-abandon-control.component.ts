// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { CAMPAIGN_ABANDON_NOT_SERVED_CODE } from '@lfx-one/shared/constants';
import type { CampaignAbandonControlState } from '@lfx-one/shared/interfaces';
import { campaignAbandonErrorMessage, campaignAbandonSaved } from '@lfx-one/shared/utils/campaign-abandon.utils';
import { CampaignService } from '@services/campaign.service';
import { isBffErrorEnvelope, readCampaignWriteErrorMessage } from '@shared/utils/campaign-write-error.utils';
import { take } from 'rxjs';

/**
 * Abandon for one "Already created" row whose create was left unresolved (#7148). A create that
 * failed after the ad platform made the campaign leaves the row unresolved, and campaign-service
 * then refuses every later create on its slot. Abandoning soft-deletes the row in LFX so the slot
 * can be created again; the campaign on the ad platform is left as it is.
 *
 * Asks first, inline, and says what stays on the platform. campaign-service decides who may abandon
 * (global marketing ops) and whether the create has finished; its refusal is shown on the row.
 */
@Component({
  selector: 'lfx-campaign-abandon-control',
  templateUrl: './campaign-abandon-control.component.html',
})
export class CampaignAbandonControlComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly injector = inject(Injector);

  /** Focus moves between these as the confirm step opens and closes, since each replaces the other. */
  private readonly askButton = viewChild<ElementRef<HTMLButtonElement>>('askButton');
  private readonly confirmButton = viewChild<ElementRef<HTMLButtonElement>>('confirmButton');

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly etag = input.required<string>();
  public readonly campaignName = input('');
  public readonly platformLabel = input('the ad platform');

  /**
   * The campaign id, once campaign-service has abandoned the row, including when it saved the abandon
   * but the search index did not confirm it (502/504). The parent stops listing it and reads the list again.
   */
  public readonly abandoned = output<string>();

  protected readonly state = signal<CampaignAbandonControlState>({ status: 'idle', message: '' });

  public ask(): void {
    if (this.state().status !== 'working') {
      this.state.set({ status: 'confirming', message: '' });
      this.focusAfterRender(this.confirmButton);
    }
  }

  public cancel(): void {
    this.state.set({ status: 'idle', message: '' });
    this.focusAfterRender(this.askButton);
  }

  public confirm(): void {
    if (this.state().status !== 'confirming') {
      return;
    }
    this.state.set({ status: 'working', message: '' });
    this.campaignService
      .abandonCampaign(this.projectSlug(), this.briefId(), this.campaignId(), this.etag())
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.state.set({ status: 'idle', message: '' });
          this.abandoned.emit(this.campaignId());
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && campaignAbandonSaved(error.status)) {
            this.state.set({ status: 'idle', message: '' });
            this.abandoned.emit(this.campaignId());
            return;
          }
          this.state.set({ status: 'error', message: abandonFailureMessage(error) });
          this.focusAfterRender(this.askButton);
        },
      });
  }

  private focusAfterRender(target: () => ElementRef<HTMLButtonElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}

/** campaign-service's own sentence is relayed; the BFF's "not served here" 404 gets the fixed one. */
function abandonFailureMessage(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  const code: unknown = isBffErrorEnvelope(body) ? (body as { code?: unknown }).code : undefined;
  const relayable = isBffErrorEnvelope(body) && code !== CAMPAIGN_ABANDON_NOT_SERVED_CODE;
  return campaignAbandonErrorMessage(status, relayable ? readCampaignWriteErrorMessage(body) : undefined);
}
