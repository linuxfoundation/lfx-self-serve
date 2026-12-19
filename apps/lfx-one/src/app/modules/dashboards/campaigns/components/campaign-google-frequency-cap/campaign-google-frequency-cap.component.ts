// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, model } from '@angular/core';
import {
  DEFAULT_GOOGLE_FREQUENCY_CAP,
  GOOGLE_FREQUENCY_CAP_MAX,
  GOOGLE_FREQUENCY_CAP_MIN,
  GOOGLE_FREQUENCY_CAP_TIME_UNIT_LABELS,
  GOOGLE_FREQUENCY_CAP_TIME_UNITS,
} from '@lfx-one/shared/constants/campaign-google-frequency-cap.constants';
import type { GoogleAdsFrequencyCap } from '@lfx-one/shared/interfaces';
import { googleFrequencyCapInputError } from '@lfx-one/shared/utils/campaign-google-frequency-cap.utils';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';

/**
 * The Google Display frequency cap on the Implement tab (#7531): at most N impressions per person per day, week or
 * month. The parent decides when it shows (Display, on the capability's explicit yes), owns the draft, sends it and
 * holds Create. The rules live in `campaign-google-frequency-cap.utils.ts`.
 */
@Component({
  selector: 'lfx-campaign-google-frequency-cap',
  imports: [UiCheckboxComponent, UiOptionComponent, UiSelectComponent],
  templateUrl: './campaign-google-frequency-cap.component.html',
})
export class CampaignGoogleFrequencyCapComponent {
  /** The cap as edited, `null` for none. */
  public readonly cap = model<GoogleAdsFrequencyCap | null>(null);

  protected readonly capMin = GOOGLE_FREQUENCY_CAP_MIN;
  protected readonly capMax = GOOGLE_FREQUENCY_CAP_MAX;
  protected readonly units = GOOGLE_FREQUENCY_CAP_TIME_UNITS.map((value) => ({ value, label: GOOGLE_FREQUENCY_CAP_TIME_UNIT_LABELS[value] }));

  /** Why the cap as edited cannot be sent, or `null`. */
  protected readonly error = computed<string | null>(() => googleFrequencyCapInputError(this.cap()));

  protected onToggle(on: boolean): void {
    this.cap.set(on ? { ...DEFAULT_GOOGLE_FREQUENCY_CAP } : null);
  }

  /**
   * A box left empty or half-typed reads as 0, which the cap's own rule refuses on screen. The whole number as typed:
   * parseInt would turn 2.5 into an accepted 2, so a fraction is kept and refused on screen too.
   */
  protected onImpressionsInput(event: Event): void {
    const cap = this.cap();
    if (cap === null) return;
    const raw = (event.target as HTMLInputElement).value.trim();
    const value = raw === '' ? 0 : Number(raw);
    this.cap.set({ ...cap, impressions: Number.isFinite(value) ? value : 0 });
  }

  protected onUnitChange(value: string | null): void {
    const cap = this.cap();
    const unit = GOOGLE_FREQUENCY_CAP_TIME_UNITS.find((u) => u === value);
    if (cap === null || unit === undefined) return;
    this.cap.set({ ...cap, timeUnit: unit });
  }
}
