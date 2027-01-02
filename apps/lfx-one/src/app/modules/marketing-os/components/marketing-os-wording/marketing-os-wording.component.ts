// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import { MarketingOsBrandFieldChange } from '@lfx-one/shared/interfaces';

import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';

/** Show both values unless we can mark a wording edit safely in place. */
@Component({
  selector: 'lfx-marketing-os-wording',
  templateUrl: './marketing-os-wording.component.html',
  imports: [UiNoteComponent],
  host: { class: 'block min-w-0 copy-14 text-ui-neutral-900 [overflow-wrap:anywhere]' },
})
export class MarketingOsWordingComponent {
  public readonly change = input.required<MarketingOsBrandFieldChange>();
  public readonly beforeLabel = input.required<string>();
  public readonly afterLabel = input.required<string>();
}
