// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { MarketingOsReplyRecord, MarketingOsTurn } from '@lfx-one/shared/interfaces';
import { marketingOsReplyRecord } from '@lfx-one/shared/utils';

/** What one reply did, made and read. Everything here was recorded by its steps; a part with nothing in it is left out. */
@Component({
  selector: 'lfx-marketing-os-chat-details',
  templateUrl: './marketing-os-chat-details.component.html',
  host: { class: 'block' },
})
export class MarketingOsChatDetailsComponent {
  public readonly turn = input.required<MarketingOsTurn | null>();

  protected readonly record: Signal<MarketingOsReplyRecord | null> = computed(() => {
    const turn = this.turn();
    const record = turn && marketingOsReplyRecord(turn);
    return record && (record.steps.length || record.outputs.length || record.sources.length) ? record : null;
  });
}
