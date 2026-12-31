// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';

/**
 * The Audience tab's sticky footer: what the email will go to so far, and the one action that moves
 * the operator on from the current step -- Back, and Next or the step's own primary action.
 *
 * Presentational: the tab decides the labels, whether the action is enabled and what it does, and
 * says through `nextHint` why it is disabled, or what going on without the step's input means.
 */
@Component({
  selector: 'lfx-audience-summary-bar',
  templateUrl: './audience-summary-bar.component.html',
  // Sticky on the HOST: the host is only as tall as the bar, so a sticky inner element had nowhere
  // to move and the bar stayed at the end of the page instead of following the viewport.
  host: { class: 'sticky bottom-0 z-10 block' },
})
export class AudienceSummaryBarComponent {
  public readonly included = input.required<number>();
  /** null while the suppression rows are loading: shown as a dash, never as a count of 0. */
  public readonly excluded = input.required<number | null>();
  public readonly reachText = input.required<string>();
  /**
   * What the reach figure is -- a previewed union, an upper bound summed over every list, or a sum
   * over only the lists that reported a size -- so the label never calls a bound or a partial a sum.
   */
  public readonly reachLabel = input('Reach');
  public readonly attached = input(false);
  /** Whether the counts apply yet; before anything is selected the footer only carries the actions. */
  public readonly showCounts = input(true);
  /** The Back button's label; '' on the first step hides it. */
  public readonly backLabel = input('');
  /** The primary action's label. */
  public readonly nextLabel = input.required<string>();
  public readonly nextDisabled = input(false);
  /** Shown beside the primary action: why it is disabled, or what going on without an optional step means. */
  public readonly nextHint = input('');
  public readonly back = output<void>();
  public readonly next = output<void>();
}
