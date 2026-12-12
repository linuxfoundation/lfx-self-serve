// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { LensService } from '@services/lens.service';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { DISCOVER_EVENTS_ROUTE, EMPTY_MY_EVENTS_RESPONSE, LINKS_CONFIG } from '@lfx-one/shared/constants';
import { MyEvent, MyEventsResponse, RecommendedEventAction } from '@lfx-one/shared/interfaces';
import { catchError, of } from 'rxjs';
import { resolveRegisterTarget } from '@lfx-one/shared/utils';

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
  private readonly lensService = inject(LensService);

  protected readonly discoverRoute = DISCOVER_EVENTS_ROUTE;
  protected readonly discoverUrl = LINKS_CONFIG.EVENTS.DISCOVER;
  /** The in-app Events page lives in the Foundation lens, so only a user who can open that lens gets the in-app link; everyone else gets the public events site. */
  protected readonly canOpenFoundationLens = computed(() => this.lensService.availableLenses().some((lens) => lens.id === 'foundation'));
  protected readonly loadFailed = signal(false);

  private readonly response = toSignal(
    this.eventsService.getRecommendedEvents().pipe(
      catchError((error) => {
        // The card is optional: log, show the "unavailable" message and keep the Discover link.
        console.error('Failed to load recommended events', error);
        this.loadFailed.set(true);
        return of(EMPTY_MY_EVENTS_RESPONSE as MyEventsResponse);
      })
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

  private actionFor(event: MyEvent): RecommendedEventAction | null {
    const target = resolveRegisterTarget(event.registration, event.registrationUrl);
    if (target) {
      // Without a resolved `registration` the target is only the legacy URL, which need not be Cvent.
      let label = 'Register';
      if (event.registration) {
        label = target.internal ? 'Register in LFX' : 'Register on Cvent';
      }
      return { label, icon: 'fa-light fa-ticket', target };
    }
    // Only `other` mode offers "View event", and it opens the resolved registration URL; `none` (and a bare `other` without a URL) show no action.
    return event.registration?.mode === 'other' && event.registration.url
      ? { label: 'View event', icon: 'fa-light fa-arrow-up-right-from-square', target: { href: event.registration.url, internal: false } }
      : null;
  }
}
