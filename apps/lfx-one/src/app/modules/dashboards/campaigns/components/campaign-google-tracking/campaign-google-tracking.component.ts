// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, model } from '@angular/core';
import { EMPTY_GOOGLE_TRACKING_DRAFT } from '@lfx-one/shared/constants/campaign-google-tracking.constants';
import type { GoogleAdsTrackingDraft } from '@lfx-one/shared/interfaces';
import { googleTrackingInputError } from '@lfx-one/shared/utils/campaign-google-tracking.utils';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';

/**
 * Advanced tracking on the Implement tab's Google section (#7571): the campaign's tracking template, final URL suffix
 * and custom parameters. The parent decides when it shows (the capability's explicit yes), owns the draft, sends it and
 * holds Create. The rules live in `campaign-google-tracking.utils.ts`.
 */
@Component({
  selector: 'lfx-campaign-google-tracking',
  imports: [UiInputComponent, UiTextareaComponent],
  templateUrl: './campaign-google-tracking.component.html',
})
export class CampaignGoogleTrackingComponent {
  /** The inputs as typed. */
  public readonly tracking = model<GoogleAdsTrackingDraft>({ ...EMPTY_GOOGLE_TRACKING_DRAFT });

  /** Why the inputs as typed cannot be sent, or `null`. */
  protected readonly error = computed<string | null>(() => googleTrackingInputError(this.tracking()));

  protected onChange(field: keyof GoogleAdsTrackingDraft, value: string): void {
    this.tracking.set({ ...this.tracking(), [field]: value });
  }
}
