// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import type { CampaignEventBriefMatch } from '@lfx-one/shared/interfaces';

/**
 * The Plan tab's list of saved briefs that share one event page (#7859). None is picked for the operator: campaigns are
 * recorded per brief, so the wrong one would hide those already created. Presentational only; the parent opens the choice.
 */
@Component({
  selector: 'lfx-campaign-saved-brief-chooser',
  imports: [ButtonComponent],
  templateUrl: './campaign-saved-brief-chooser.component.html',
})
export class CampaignSavedBriefChooserComponent {
  public readonly briefs = input.required<CampaignEventBriefMatch[]>();

  /** The slug of the brief the operator picked. */
  public readonly chosen = output<string>();
}
