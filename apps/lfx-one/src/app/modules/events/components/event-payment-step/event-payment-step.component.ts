// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';
import { EventCheckoutRequest } from '@lfx-one/shared/interfaces';

import { EventPaymentService } from './event-payment.service';

/**
 * The Pay button of a paid ticket (#7025, #8131). Pressing it asks the parent for the checked submission, has the server hold it and open a Stripe
 * Checkout Session, and sends the browser to Stripe's hosted page; the card is entered there and never touches LFX.
 */
@Component({
  selector: 'lfx-event-payment-step',
  imports: [ButtonComponent, MessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-payment-step.component.html',
  host: { '(window:pageshow)': 'onPageShow($event)' },
})
export class EventPaymentStepComponent {
  private readonly payments = inject(EventPaymentService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  public readonly slug = input.required<string>();
  /** The submission to pay for, or null when the form has problems the parent is now showing. */
  public readonly request = input.required<() => EventCheckoutRequest | null>();

  /** Paying is held back for now: a cooldown, or a locked form. */
  public readonly disabled = input(false);

  /** True from the press until the checkout fails: the parent keeps the submission as it was sent. */
  public readonly busy = output<boolean>();

  /** Emitted when the checkout could not be started, so the parent can show what to fix. */
  public readonly checkoutFailed = output<unknown>();

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  /** Back from Stripe by the Back button restores the page as it was left: pressing Pay again must work. */
  protected onPageShow(event: PageTransitionEvent): void {
    if (event.persisted && this.submitting()) {
      this.submitting.set(false);
      this.busy.emit(false);
    }
  }

  protected onPay(): void {
    if (this.submitting() || this.disabled() || !isPlatformBrowser(this.platformId)) {
      return;
    }
    const request = this.request()();
    if (!request) {
      return;
    }

    this.submitting.set(true);
    this.busy.emit(true);
    this.errorMessage.set(null);
    this.payments
      .createCheckout(this.slug(), request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ url }) => window.location.assign(url),
        error: (error: unknown) => {
          this.submitting.set(false);
          this.busy.emit(false);
          const http = error instanceof HttpErrorResponse ? error : null;
          if (http?.status === 409 && http.error?.code === 'REGISTRATION_ALREADY_PAID') {
            this.errorMessage.set('This registration has already been paid.');
            return;
          }
          // The event service's refusals of the submission are the form's to explain; anything else is ours.
          if (http?.status === 404 || (typeof http?.error?.code === 'string' && http.status < 500)) {
            this.checkoutFailed.emit(error);
            return;
          }
          this.errorMessage.set('Payments are not available right now. Please try again later.');
        },
      });
  }
}
