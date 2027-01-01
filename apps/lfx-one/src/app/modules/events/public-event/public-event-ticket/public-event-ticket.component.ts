// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { RegistrationConfirmationComponent } from '@components/registration-confirmation/registration-confirmation.component';
import { PublicEvent, PublicEventTicket } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';

/** The signed-in visitor's ticket card on the public event page (#7939). */
@Component({
  selector: 'lfx-public-event-ticket',
  imports: [RegistrationConfirmationComponent, UiButtonComponent],
  templateUrl: './public-event-ticket.component.html',
})
export class PublicEventTicketComponent {
  public readonly ticket = input.required<PublicEventTicket>();
  /** The register page of this event, where a registration is cancelled and a colleague registered. */
  public readonly registerPath = input.required<string>();
  /** The event on the page, for its name and dates. */
  public readonly event = input.required<PublicEvent>();
  public readonly email = input<string>('');
  public readonly showPass = output<void>();
}
