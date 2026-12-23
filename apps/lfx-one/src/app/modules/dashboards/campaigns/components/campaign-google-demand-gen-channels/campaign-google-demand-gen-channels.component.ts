// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model } from '@angular/core';
import { GOOGLE_DEMAND_GEN_CHANNEL_LABELS, GOOGLE_DEMAND_GEN_CHANNELS } from '@lfx-one/shared/constants/campaign-google-demand-gen-channels.constants';
import type { GoogleDemandGenChannel } from '@lfx-one/shared/interfaces';
import { googleDemandGenChannelsInputError } from '@lfx-one/shared/utils/campaign-google-demand-gen-channels.utils';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';

/**
 * The Google Demand Gen channel choice on the Implement tab (#7591): the channels every Demand Gen ad group serves on.
 * The parent decides when it shows (Demand Gen, on the capability's explicit yes), owns the draft, sends it and holds
 * Create. The rules live in `campaign-google-demand-gen-channels.utils.ts`.
 */
@Component({
  selector: 'lfx-campaign-google-demand-gen-channels',
  imports: [UiCheckboxComponent],
  templateUrl: './campaign-google-demand-gen-channels.component.html',
})
export class CampaignGoogleDemandGenChannelsComponent {
  /** The channels as picked, `null` for all channels. */
  public readonly channels = model<GoogleDemandGenChannel[] | null>(null);
  /** Whether the Demand Gen ad is an image ad, which cannot serve on YouTube in-stream alone. */
  public readonly hasImageAd = input<boolean>(false);

  /** Each channel's box with its ticked state, or `null` while all channels are served; derived here, not in the template. */
  protected readonly options = computed(() => {
    const picked = this.channels();
    return picked === null
      ? null
      : GOOGLE_DEMAND_GEN_CHANNELS.map((value) => ({ value, label: GOOGLE_DEMAND_GEN_CHANNEL_LABELS[value], checked: picked.includes(value) }));
  });

  /** Why the list as picked cannot be sent, or `null`. */
  protected readonly error = computed<string | null>(() => googleDemandGenChannelsInputError(this.channels(), this.hasImageAd()));

  /** Turned on, every channel starts picked, so the operator unticks the ones to leave out. */
  protected onToggle(on: boolean): void {
    this.channels.set(on ? [...GOOGLE_DEMAND_GEN_CHANNELS] : null);
  }

  /** Kept in {@link GOOGLE_DEMAND_GEN_CHANNELS} order, so the request reads the same however the boxes were ticked. */
  protected onChannelChange(channel: GoogleDemandGenChannel, on: boolean): void {
    const picked = this.channels();
    if (picked === null) return;
    this.channels.set(GOOGLE_DEMAND_GEN_CHANNELS.filter((c) => (c === channel ? on : picked.includes(c))));
  }
}
