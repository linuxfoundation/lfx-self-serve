// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';

import { EventPaymentService } from './event-payment.service';

/**
 * The Pay step's container (#7025, D7). Mount it from the Ticket step's paid branch once the register flow (#6529) leaves its slot:
 *
 * ```html
 * <lfx-event-payment-step [slug]="slug" [registrationTypeId]="ticket.registrationTypeId" [registrationDraftId]="draftId" />
 * ```
 *
 * Pressing Pay asks the server for a Stripe Checkout Session and sends the browser to Stripe's hosted page; the card is entered there and never
 * touches LFX. The server answers 404 while the `event-payments-stripe` flag is off, which shows as "payments not available".
 */
@Component({
  selector: 'lfx-event-payment-step',
  imports: [ButtonComponent, MessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-payment-step.component.html',
})
export class EventPaymentStepComponent {
  private readonly payments = inject(EventPaymentService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  public readonly slug = input.required<string>();
  public readonly registrationTypeId = input.required<string>();
  public readonly registrationDraftId = input.required<string>();

  /** Emitted when the checkout could not be started, so the parent can keep the attendee on the Ticket step. */
  public readonly checkoutFailed = output<void>();
  /** Emitted when the server says this registration already has a payment, so the parent can show it as paid instead of retrying. */
  public readonly alreadyPaid = output<void>();

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected onPay(): void {
    if (this.submitting() || !isPlatformBrowser(this.platformId)) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    this.payments
      .createCheckout(this.slug(), { registrationTypeId: this.registrationTypeId(), registrationDraftId: this.registrationDraftId() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ url }) => window.location.assign(url),
        error: (error: unknown) => {
          this.submitting.set(false);
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.errorMessage.set('This registration has already been paid.');
            this.alreadyPaid.emit();
            return;
          }
          this.errorMessage.set('Payments are not available right now. Please try again later.');
          this.checkoutFailed.emit();
        },
      });
  }
}
