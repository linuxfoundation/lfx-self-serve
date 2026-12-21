// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, model } from '@angular/core';
import { GOOGLE_CONTENT_LABEL_LABELS, GOOGLE_CONTENT_LABELS } from '@lfx-one/shared/constants/campaign-google-content-suitability.constants';
import type { GoogleAdsContentLabel } from '@lfx-one/shared/interfaces';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';

/**
 * Google content exclusions on the Implement tab (#7592): one box per Google content label the campaign's ads should
 * stay away from. The parent decides when it shows (Display or Demand Gen, on the capability's explicit yes), owns the
 * draft, sends it and holds Create. The rules live in `campaign-google-content-suitability.utils.ts`.
 */
@Component({
  selector: 'lfx-campaign-google-content-suitability',
  imports: [UiCheckboxComponent],
  templateUrl: './campaign-google-content-suitability.component.html',
})
export class CampaignGoogleContentSuitabilityComponent {
  /** The labels picked for exclusion, in {@link GOOGLE_CONTENT_LABELS} order. */
  public readonly labels = model<GoogleAdsContentLabel[]>([]);

  protected readonly options = GOOGLE_CONTENT_LABELS.map((value) => ({ value, label: GOOGLE_CONTENT_LABEL_LABELS[value] }));

  protected isExcluded(value: GoogleAdsContentLabel): boolean {
    return this.labels().includes(value);
  }

  /** Ticks or unticks one label, keeping the list in the order the boxes show. */
  protected onToggle(value: GoogleAdsContentLabel, on: boolean): void {
    const picked = new Set(this.labels());
    if (on) picked.add(value);
    else picked.delete(value);
    this.labels.set(GOOGLE_CONTENT_LABELS.filter((label) => picked.has(label)));
  }
}
