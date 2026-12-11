// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

/**
 * Placeholder for `/events/:slug/register` (#6530). The BFF deep link routes native and mixed events here; the real Ticket / Your details
 * flow arrives with #6531. Until then it says so and points back to events.
 */
@Component({
  selector: 'lfx-event-register',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-register.component.html',
})
export class EventRegisterComponent {
  protected readonly slug = inject(ActivatedRoute).snapshot.paramMap.get('slug') ?? '';
}
