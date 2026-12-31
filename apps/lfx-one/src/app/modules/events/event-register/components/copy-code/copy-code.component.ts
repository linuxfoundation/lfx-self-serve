// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/** A discount code with its Copy button, for the places that send the person to the event site with it (#6555, #7722). */
@Component({
  selector: 'lfx-event-register-copy-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './copy-code.component.html',
})
export class CopyCodeComponent {
  public readonly code = input.required<string>();

  /** The code last copied, so the button says so until the code changes. */
  protected readonly copiedCode = signal('');

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.copiedCode.set(code);
    } catch {
      this.copiedCode.set(''); // no clipboard access: the code stays on screen to type
    }
  }
}
