// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, DecimalPipe, DOCUMENT, isPlatformBrowser, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import {
  EVENT_WORKSPACE_COMPANY_FLOOR_NOTE,
  EVENT_WORKSPACE_NOT_LISTED_CODE,
  EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY,
  TRANSIENT_RETRY_DELAY_MS,
} from '@lfx-one/shared/constants';
import { formatCalendarDateRange } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { ProjectContextService } from '@services/project-context.service';
import { browserSessionStorage } from '@shared/utils/browser-storage.util';
import { catchError, distinctUntilChanged, filter, map, of, retry, switchMap, tap, throwError, timer } from 'rxjs';

import { UiSkeletonComponent } from '../../../shared/uikit/skeleton/skeleton.component';
import { EventWorkspaceAfterEventComponent } from './components/event-workspace-after-event/event-workspace-after-event.component';
import { EventWorkspaceCompanyCodesComponent } from './components/event-workspace-company-codes/event-workspace-company-codes.component';
import { EventWorkspacePacingComponent } from './components/event-workspace-pacing/event-workspace-pacing.component';
import { EventWorkspacePanelComponent } from './components/event-workspace-panel/event-workspace-panel.component';
import { EventWorkspaceSponsorshipComponent } from './components/event-workspace-sponsorship/event-workspace-sponsorship.component';

import type { EventCompanyCodesOffer, EventServiceEventSummary, EventWorkspace, EventWorkspaceStatus } from '@lfx-one/shared/interfaces';

/**
 * Foundation lens event workspace (#6720): one page per foundation event, read-only. The server decides who may see it
 * (the Health Metrics guard and a flag), so a 403 or 404 here reads as "not available", never as a broken page. The one
 * exception: for an ID the foundation does not list, an event only the event service knows (#7791) shows the event service's name, dates and place (#7626) and its company codes.
 */
@Component({
  selector: 'lfx-event-workspace-page',
  imports: [
    ButtonComponent,
    DatePipe,
    DecimalPipe,
    EmptyStateComponent,
    EventWorkspaceAfterEventComponent,
    EventWorkspaceCompanyCodesComponent,
    EventWorkspacePacingComponent,
    EventWorkspacePanelComponent,
    EventWorkspaceSponsorshipComponent,
    RouterLink,
    UiSkeletonComponent,
  ],
  templateUrl: './event-workspace-page.component.html',
})
export class EventWorkspacePageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly eventsService = inject(EventsService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);

  protected readonly status = signal<EventWorkspaceStatus>('loading');
  protected readonly workspace = signal<EventWorkspace | null>(null);
  /** The foundation does not list the event: it may be one only the event service knows (#7791), so company codes are asked. */
  protected readonly notListed = signal(false);
  protected readonly codesOffer = signal<EventCompanyCodesOffer | null>(null);
  /** `unlisted` shows what the event service knows of the event, and its company codes. */
  protected readonly view = computed(() => {
    if (this.status() !== 'unavailable' || !this.notListed()) return this.status();
    if (this.codesOffer() === null) return 'loading';
    return this.codesOffer() === 'unlisted' ? 'unlisted' : 'unavailable';
  });
  /** The event service's details of an unlisted event (#7626). */
  protected readonly unlistedEvent = signal<EventServiceEventSummary | null>(null);
  protected readonly unlistedDateLabel = computed(() => formatCalendarDateRange(this.unlistedEvent()?.startDate, this.unlistedEvent()?.endDate ?? null));
  protected readonly companyFloorNote = EVENT_WORKSPACE_COMPANY_FLOOR_NOTE;

  protected readonly eventId = toSignal(this.route.paramMap.pipe(map((params) => params.get('eventId') ?? '')), { initialValue: '' });
  protected readonly foundationSlug = computed(() => this.projectContextService.selectedFoundation()?.slug ?? '');

  private readonly routeQueryParams = toSignal(this.route.queryParams, { initialValue: {} });

  /** The list opens on the selected foundation: the route's own `project` can still name the previous one after an in-place switch. */
  protected readonly backQueryParams = computed(() => {
    const slug = this.foundationSlug();
    return slug ? { ...this.routeQueryParams(), project: slug } : this.routeQueryParams();
  });

  /** The event's days as the events list writes them; the strings are calendar dates, so no timezone moves them. */
  protected readonly dateLabel = computed(() => {
    const event = this.workspace()?.event;
    return event ? formatCalendarDateRange(event.eventStartDate, event.eventEndDate) : '';
  });

  protected readonly daysOutLabel = computed(() => {
    const event = this.workspace()?.event;
    if (!event) return '';
    if (event.isPastEvent) return 'Past event';
    if (event.daysOut === null) return '';
    return event.daysOut === 1 ? '1 day out' : `${event.daysOut} days out`;
  });

  public constructor() {
    // The numbers are read in the browser only, so the server-rendered page is the loading state the browser hydrates.
    if (!isPlatformBrowser(this.platformId)) return;

    toObservable(computed(() => ({ slug: this.foundationSlug(), eventId: this.eventId() })))
      .pipe(
        filter(({ slug, eventId }) => slug !== '' && eventId !== ''),
        distinctUntilChanged((a, b) => a.slug === b.slug && a.eventId === b.eventId),
        tap(() => {
          this.status.set('loading');
          this.notListed.set(false);
          this.codesOffer.set(null);
          this.unlistedEvent.set(null);
        }),
        switchMap(({ slug, eventId }) =>
          this.eventsService.getEventWorkspace(slug, eventId).pipe(
            // Once, and only for a server or network failure. Narrower than `retryTransientHttpError` on purpose: a 408 or
            // 429 is not retried here (#7825).
            retry({
              count: 1,
              delay: (error: HttpErrorResponse) => (error.status === 0 || error.status >= 500 ? timer(TRANSIENT_RETRY_DELAY_MS) : throwError(() => error)),
            }),
            catchError((error: HttpErrorResponse) => {
              console.error('Event workspace could not be read', error.status);
              // An expired session is not an unavailable workspace; the page stays loading while the browser leaves.
              if (error.status === 401 && this.signInAgain()) return of(null);
              // Any other answer but 401 got past the session, so a later expiry may send to sign in again.
              if (error.status !== 401 && error.status !== 0) this.forgetSignInAttempt();
              // Not any 404: with the workspace flag off the page stays off, whatever company codes would answer.
              this.notListed.set(error.status === 404 && error.error?.code === EVENT_WORKSPACE_NOT_LISTED_CODE);
              this.status.set('unavailable');
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((workspace) => {
        if (!workspace) return;
        this.forgetSignInAttempt();
        this.workspace.set(workspace);
        this.status.set('ready');
      });
  }

  protected onCodesDetails(event: EventServiceEventSummary): void {
    this.unlistedEvent.set(event);
  }

  /** A failed re-read, after a code was issued, hides only the panel: the page does not turn into "unavailable". */
  protected onCodesOffer(offer: EventCompanyCodesOffer): void {
    this.codesOffer.update((current) => (current === 'unlisted' ? current : offer));
  }

  private forgetSignInAttempt(): void {
    browserSessionStorage()?.removeItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY);
  }

  /**
   * Leaves for sign-in and back. Once per page address: `/login` returns a session it still holds straight here, so a
   * second 401 would loop. False when that already happened, or when blocked site storage cannot remember it.
   */
  private signInAgain(): boolean {
    const storage = browserSessionStorage();
    // The live address: an in-place foundation switch rewrites `?project=` without the router seeing it.
    const address = this.location.path(true);
    if (!storage || storage.getItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY) === address) return false;
    try {
      storage.setItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY, address);
    } catch {
      return false;
    }
    this.document.defaultView?.location.assign(`/login?returnTo=${encodeURIComponent(address)}`);
    return true;
  }
}
