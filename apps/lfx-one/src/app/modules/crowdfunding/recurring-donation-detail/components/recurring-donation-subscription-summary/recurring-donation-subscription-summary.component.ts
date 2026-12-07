// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, Signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import {
  CANCELABLE_RECURRING_DONATION_STATUSES,
  MY_DONATIONS_PAYMENT_METHODS_ANCHOR,
  RECURRING_DONATION_STATUS_BADGE_CLASSES,
  RECURRING_DONATION_STATUS_LABELS,
} from '@lfx-one/shared/constants';
import { RecurringDonation } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-recurring-donation-subscription-summary',
  imports: [ButtonComponent, CurrencyPipe, DatePipe, RouterLink],
  templateUrl: './recurring-donation-subscription-summary.component.html',
  styleUrl: './recurring-donation-subscription-summary.component.scss',
})
export class RecurringDonationSubscriptionSummaryComponent {
  public readonly donation = input.required<RecurringDonation>();
  /** True while a name-visibility change is being saved. */
  public readonly anonymitySaving = input<boolean>(false);

  public readonly cancelDonation = output<void>();
  /** The donor asked to hide or show their name on every charge of this subscription (lfx-crowdfunding#466). */
  public readonly toggleAnonymity = output<void>();

  protected readonly statusLabels = RECURRING_DONATION_STATUS_LABELS;
  protected readonly statusBadgeClasses = RECURRING_DONATION_STATUS_BADGE_CLASSES;
  protected readonly paymentMethodsAnchor = MY_DONATIONS_PAYMENT_METHODS_ANCHOR;
  protected readonly canCancel: Signal<boolean> = computed(() => CANCELABLE_RECURRING_DONATION_STATUSES.includes(this.donation().status));
}
