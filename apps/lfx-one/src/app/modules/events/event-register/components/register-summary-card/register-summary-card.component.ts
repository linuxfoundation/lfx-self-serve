// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

import { CopyCodeComponent } from '../copy-code/copy-code.component';

/** What is being registered for (#8130). No tax line: neither the event service nor Cvent tells this page a tax. */
@Component({
  selector: 'lfx-event-register-summary-card',
  imports: [CopyCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register-summary-card.component.html',
  host: { class: 'block' },
})
export class RegisterSummaryCardComponent {
  public readonly eventName = input('');
  public readonly dates = input('');
  public readonly venue = input('');
  public readonly ticket = input('');
  public readonly code = input('');
  /** The code still leaves money to pay elsewhere, so it is there to be copied. */
  public readonly copyableCode = input(false);
  public readonly total = input('');

  protected readonly expanded = signal(false);
}
