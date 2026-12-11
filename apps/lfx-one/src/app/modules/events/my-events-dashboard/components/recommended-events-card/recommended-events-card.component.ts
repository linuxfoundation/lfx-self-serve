// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { EMPTY_MY_EVENTS_RESPONSE } from '@lfx-one/shared/constants';
import { MyEvent, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { resolveRegisterTarget } from '@lfx-one/shared/utils';
import { catchError, of } from 'rxjs';

/** Where "Discover events" goes: the full, filterable list belongs to the Projects lens. */
const DISCOVER_EVENTS_ROUTE = '/foundation/events';

interface RecommendedAction {
  label: string;
  icon: string;
  target: { href: string; internal: boolean };
}

/**
 * "Recommended for you" (#6536): at most three upcoming events, pinned config events first, then events of projects the user contributes to.
 * The server resolves how each event registers (#6530); the card only names that action.
 */
@Component({
  selector: 'lfx-recommended-events-card',
  imports: [ButtonComponent, CardComponent],
  templateUrl: './recommended-events-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecommendedEventsCardComponent {
  private readonly eventsService = inject(EventsService);
  private readonly router = inject(Router);

  protected readonly discoverRoute = DISCOVER_EVENTS_ROUTE;
  private readonly response = toSignal(
    this.eventsService.getRecommendedEvents().pipe(
      // The card is optional: a failed read shows nothing rather than an error.
      catchError(() => of(EMPTY_MY_EVENTS_RESPONSE as MyEventsResponse))
    ),
    { initialValue: null }
  );

  protected readonly isLoading = computed(() => this.response() === null);
  protected readonly events = computed<MyEvent[]>(() => this.response()?.data ?? []);

  // One action per row, computed once so the template reads a value instead of calling a method each CD cycle.
  protected readonly actions = computed(() => new Map(this.events().map((event) => [event.id, this.actionFor(event)])));

  protected act(event: MyEvent): void {
    const target = this.actions().get(event.id)?.target;
    if (!target) return;
    if (target.internal) {
      void this.router.navigateByUrl(target.href);
      return;
    }
    try {
      const parsed = new URL(target.href);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        window.open(parsed.href, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // invalid URL: no-op
    }
  }

  private actionFor(event: MyEvent): RecommendedAction | null {
    const target = resolveRegisterTarget(event.registration, event.registrationUrl);
    if (target) {
      return { label: target.internal ? 'Register in LFX' : 'Register on Cvent', icon: 'fa-light fa-ticket', target };
    }
    // `other` and `none` modes have no Register target; a row with its own event page offers "View event" instead.
    return event.registration && event.url
      ? { label: 'View event', icon: 'fa-light fa-arrow-up-right-from-square', target: { href: event.url, internal: false } }
      : null;
  }
}
