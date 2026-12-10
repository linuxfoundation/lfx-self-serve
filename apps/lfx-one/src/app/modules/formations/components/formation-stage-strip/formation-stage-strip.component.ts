// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input } from '@angular/core';
import type { FormationStripStageKey, FormationStripStep, FormationStripStepState } from '@lfx-one/shared/interfaces';
import { buildFormationStageStrip, formatAnnouncementDateLabel } from '@lfx-one/shared/utils';

const STEP_CLASSES: Record<FormationStripStepState, string> = {
  current: 'bg-blue-600 text-white',
  done: 'bg-blue-100 text-blue-700',
  upcoming: 'bg-gray-100 text-gray-500',
};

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

  protected readonly steps = computed<(FormationStripStep & { dateLabel: string })[]>(() =>
    buildFormationStageStrip(this.stage(), this.stageDates()).map((step) => ({
      ...step,
      dateLabel: step.date ? formatAnnouncementDateLabel(step.date) : '',
    }))
  );

  protected stepClasses(step: FormationStripStep): string {
    return STEP_CLASSES[step.state];
  }
}
