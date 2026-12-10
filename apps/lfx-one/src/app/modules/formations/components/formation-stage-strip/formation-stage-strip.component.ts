// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input } from '@angular/core';
import { FORMATION_STRIP_STEP_CLASSES } from '@lfx-one/shared/constants';
import type { FormationStripStageKey, FormationStripStep } from '@lfx-one/shared/interfaces';
import { buildFormationStageStrip, formatAnnouncementDateLabel } from '@lfx-one/shared/utils';

/** Draft → Exploratory → Engaged → Active, with the current stage highlighted and the date each stage was reached when it is known. */
@Component({
  selector: 'lfx-formation-stage-strip',
  templateUrl: './formation-stage-strip.component.html',
})
export class FormationStageStripComponent {
  /** The project's stored stage. */
  public readonly stage = input<string | null>(null);
  /** ISO date each stage was reached, by strip key; absent keys render no date. */
  public readonly stageDates = input<Partial<Record<FormationStripStageKey, string | null>>>({});

  protected readonly steps = computed<(FormationStripStep & { dateLabel: string; classes: string })[]>(() =>
    buildFormationStageStrip(this.stage(), this.stageDates()).map((step) => ({
      ...step,
      dateLabel: step.date ? formatAnnouncementDateLabel(step.date) : '',
      classes: FORMATION_STRIP_STEP_CLASSES[step.state],
    }))
  );
}
