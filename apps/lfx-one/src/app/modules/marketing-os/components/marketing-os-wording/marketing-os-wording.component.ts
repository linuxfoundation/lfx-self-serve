// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import { MarketingOsWordingPart } from '@lfx-one/shared/interfaces';

/** One passage with its edit marked in place. Each mark is also named for a screen reader, so color is never the only sign. */
@Component({
  selector: 'lfx-marketing-os-wording',
  templateUrl: './marketing-os-wording.component.html',
  host: { class: 'block whitespace-pre-wrap break-words' },
})
export class MarketingOsWordingComponent {
  public readonly parts = input.required<MarketingOsWordingPart[]>();
}
