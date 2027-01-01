// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input } from '@angular/core';
import { formatPublicEventDate } from '@lfx-one/shared/utils';

/**
 * "You're registered" (#8035), the same on every screen that follows a registration. Each part is there only when the screen's own read
 * has it. The registration read has no registration date, so none is shown.
 */
@Component({
  selector: 'lfx-registration-confirmation',
  templateUrl: './registration-confirmation.component.html',
  host: { class: 'block' },
})
export class RegistrationConfirmationComponent {
  public readonly eventName = input<string>('');
  /** ISO 8601, as the event and registration reads give it. */
  public readonly start = input<string>();
  public readonly end = input<string>();
  /** IANA zone of the event; without one the dates are in UTC, and say so. */
  public readonly timezone = input<string>();
  public readonly ticketName = input<string>('');
  /** The signed-in account's email. */
  public readonly email = input<string>('');
  /** 1 where this is the page's own heading. */
  public readonly headingLevel = input<1 | 2>(2);
  /** Makes the heading a target for a jump link. */
  public readonly headingId = input<string>();
  public readonly headingTestId = input<string>();

  protected readonly dates = computed(() => {
    // The pass read fills a missing end with the start, which is no range.
    const end = this.end() === this.start() ? undefined : this.end();
    const date = formatPublicEventDate({ start: this.start(), end, timezone: this.timezone() });
    return date ? `${date.day} · ${date.time}` : '';
  });
}
