// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventRegisterHeaderView, PublicEvent } from '@lfx-one/shared/interfaces';
import { formatPublicEventDayRange, readableEventColor, withEventYear } from '@lfx-one/shared/utils';

/** The event above every step of the register page (#8130): name, dates, city, and the banner on the event's colour. */
@Component({
  selector: 'lfx-event-register-header',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register-event-header.component.html',
})
export class RegisterEventHeaderComponent {
  /** The public event page's own read; null while loading, or when the event service does not serve the event. */
  public readonly event = input<PublicEvent | null>(null);
  public readonly publicPage = input(false);
  public readonly slug = input.required<string>();

  private readonly failedCover = signal<string | null>(null);

  protected readonly view = computed<EventRegisterHeaderView | null>(() => {
    const event = this.event();
    if (!event) return null;
    return {
      title: withEventYear(event.name, event.start, event.timezone),
      dates: formatPublicEventDayRange(event),
      city: [event.city, event.country].filter(Boolean).join(', '),
      color: readableEventColor(event.menu_color),
      coverUrl: event.cover_url && event.cover_url !== this.failedCover() ? event.cover_url : null,
    };
  });

  protected dropCover(url: string): void {
    this.failedCover.set(url);
  }
}
