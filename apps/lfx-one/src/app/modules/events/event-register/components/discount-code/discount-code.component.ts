// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { UiInputComponent } from '@app/shared/uikit/input/input.component';
import { EVENT_REGISTER_DISCOUNT_CODE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { EventRegisterDiscountView } from '@lfx-one/shared/interfaces';

import { EventRegisterDiscountService } from '../../event-register-discount.service';

/** The discount code box of the register page's Ticket step (#6555): the link, the input and what the code does to the price. */
@Component({
  selector: 'lfx-event-register-discount-code',
  imports: [ReactiveFormsModule, UiInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './discount-code.component.html',
})
export class DiscountCodeComponent {
  protected readonly discount = inject(EventRegisterDiscountService);

  public readonly view = input.required<EventRegisterDiscountView>();
  public readonly submitting = input(false);
  public readonly applyRequested = output<void>();

  protected readonly maxLength = EVENT_REGISTER_DISCOUNT_CODE_MAX_LENGTH;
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
