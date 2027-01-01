// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PROJECT_CLA_WIZARD_COPY, PROJECT_CLA_WIZARD_STEPS } from '@lfx-one/shared/constants';
import type { ProjectClaWizardStep } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-project-cla-wizard-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-wizard-stepper.component.html',
})
export class ProjectClaWizardStepperComponent {
  public readonly current = input.required<ProjectClaWizardStep>();

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;
  protected readonly steps = PROJECT_CLA_WIZARD_STEPS;
  protected readonly currentIndex = computed((): number => this.steps.findIndex((step) => step.id === this.current()));
}
