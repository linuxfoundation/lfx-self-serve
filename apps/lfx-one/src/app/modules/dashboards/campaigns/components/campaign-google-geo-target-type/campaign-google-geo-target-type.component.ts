// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, model } from '@angular/core';
import { GOOGLE_ADS_GEO_TARGET_TYPE_LABELS, GOOGLE_ADS_GEO_TARGET_TYPES } from '@lfx-one/shared/constants';
import type { GoogleAdsGeoTargetType } from '@lfx-one/shared/interfaces';
import { isGoogleAdsGeoTargetType } from '@lfx-one/shared/utils';
import { UiRadioGroupComponent } from '@shared/uikit/radio/radio-group.component';
import { UiRadioComponent } from '@shared/uikit/radio/radio.component';

/**
 * Who a Google campaign's targeted locations reach (I8 part 2, #6557), sent as `googleAdsConfig.geoTargetType`:
 * "Presence" (the default) or "Presence or interest". A component of its own so the Implement tab's specs never
 * override the tab to test it. The parent shows it only while the deployment sends the field
 * (`googleGeoTargetTypeEnabled`), owns the value, keeps it in the draft and builds the request from it
 * (`googleGeoTargetTypeField`).
 */
@Component({
  selector: 'lfx-campaign-google-geo-target-type',
  imports: [UiRadioGroupComponent, UiRadioComponent],
  templateUrl: './campaign-google-geo-target-type.component.html',
})
export class CampaignGoogleGeoTargetTypeComponent {
  public readonly value = model.required<GoogleAdsGeoTargetType>();

  protected readonly options = GOOGLE_ADS_GEO_TARGET_TYPES.map((type) => ({ value: type, label: GOOGLE_ADS_GEO_TARGET_TYPE_LABELS[type] }));

  /** The group reports a plain string; only one of the two modes is kept. */
  protected onChange(value: string | null): void {
    if (isGoogleAdsGeoTargetType(value)) this.value.set(value);
  }
}
