// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output } from '@angular/core';

import type { AudienceGuidedStep, AudienceGuidedStepState, AudienceGuidedStepStatus } from '@lfx-one/shared/interfaces';

/**
 * The Audience tab's step rail: every guided step in order, which one is open, which are done and a
 * one-line summary of each finished one, so the operator always sees where they are and what comes
 * next without scrolling. Presentational: the tab decides the steps and what a click does.
 */
@Component({
  selector: 'lfx-audience-step-rail',
  templateUrl: './audience-step-rail.component.html',
})
export class AudienceStepRailComponent {
  public readonly steps = input.required<readonly AudienceGuidedStepState[]>();
  public readonly select = output<AudienceGuidedStep>();
  /** The steps with their number and classes resolved, so the template binds values rather than calling methods. */
  protected readonly rows = computed(() =>
    this.steps().map((step, index) => ({
      ...step,
      number: index + 1,
      buttonClass: this.buttonClass(step.status, step.reachable),
      bubbleClass: this.bubbleClass(step.status),
    }))
  );

  /** The button's look per status; a helper so the template holds no nested conditions. */
  private buttonClass(status: AudienceGuidedStepStatus, reachable: boolean): string {
    const base = 'flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition-colors';
    if (status === 'current') {
      return `${base} border-blue-600 bg-blue-50`;
    }
    if (status === 'done') {
      return `${base} border-emerald-200 bg-white hover:bg-emerald-50`;
    }
    return reachable ? `${base} border-gray-200 bg-white hover:bg-gray-50` : `${base} border-gray-200 bg-gray-50 opacity-60`;
  }

  /** The number bubble's look per status. */
  private bubbleClass(status: AudienceGuidedStepStatus): string {
    const base = 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold';
    if (status === 'current') {
      return `${base} bg-blue-600 text-white`;
    }
    if (status === 'done') {
      return `${base} bg-emerald-600 text-white`;
    }
    return `${base} bg-gray-200 text-gray-600`;
  }
}
