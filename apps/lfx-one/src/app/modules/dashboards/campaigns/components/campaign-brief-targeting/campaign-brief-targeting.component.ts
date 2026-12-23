// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input } from '@angular/core';
import { GOOGLE_BRIEF_AUDIENCE_APPROACH_LABELS } from '@lfx-one/shared/constants';
import type { GoogleBriefTargeting } from '@lfx-one/shared/interfaces';

/**
 * The Plan tab's Targeting block for a Google brief (#6560): the locations, audience and assets note the brief
 * recommends, shown on the review step so the operator reads them before Proceed. Presentational only; the parent reads
 * the block that carries the brief's targeting (the Search copy, or the Demand Gen copy of a Demand Gen-only brief,
 * #6901) with `googleBriefTargeting`, which owns every rule, and renders this only when it has something to show.
 */
@Component({
  selector: 'lfx-campaign-brief-targeting',
  templateUrl: './campaign-brief-targeting.component.html',
})
export class CampaignBriefTargetingComponent {
  public readonly targeting = input.required<GoogleBriefTargeting>();

  /** The audience approach in words, or `''` when the brief gave none we recognise. */
  protected readonly approachLabel = computed<string>(() => {
    const approach = this.targeting().audience?.approach;
    return approach ? GOOGLE_BRIEF_AUDIENCE_APPROACH_LABELS[approach] : '';
  });
}
