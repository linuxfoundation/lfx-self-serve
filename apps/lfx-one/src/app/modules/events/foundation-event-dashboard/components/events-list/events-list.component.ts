// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformServer, NgClass } from '@angular/common';
import { Component, computed, inject, input, PLATFORM_ID, Signal, signal, TransferState, WritableSignal, makeStateKey } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EventsService } from '@app/shared/services/events.service';
import { ProjectContextService } from '@app/shared/services/project-context.service';
import { DEFAULT_EVENTS_PAGE_SIZE, EMPTY_EVENTS_RESPONSE } from '@lfx-one/shared/constants';
import { EventStatusFilter, EventsResponse, EventTab, EventTabId, EventTypeFilter, PageChangeEvent, SortChangeEvent } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { catchError, combineLatest, debounceTime, finalize, of, skip, switchMap, tap } from 'rxjs';
import { EventsTableComponent } from '../events-table/events-table.component';

type CountKey = 'upcoming' | 'registrationOpen' | 'past';

@Component({
  selector: 'lfx-foundation-events-list',
  imports: [NgClass, EventsTableComponent],
  templateUrl: './events-list.component.html',
})
export class EventsListComponent {
  private readonly eventsService = inject(EventsService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly transferState = inject(TransferState);
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));

  public readonly foundation = input<string | null>(null);
  public readonly searchQuery = input<string>('');
  public readonly status = input<string | null>(null);
  /** Raw EVENT_CATEGORY to narrow to (the Type filter); null shows every type. */
  public readonly category = input<string | null>(null);

  public readonly activeTab = signal<EventTabId>('upcoming');

  public readonly upcomingEventsLoading = signal(true);
  public readonly registrationOpenEventsLoading = signal(true);
  public readonly pastEventsLoading = signal(true);

  // A tab's count is "ready" once a response has landed (or the server rendered one into the
  // transfer state). Until then the stat cards show a dash; after that a refetch keeps the last
  // count on screen instead of flipping back to a dash while the new read is in flight.
  private readonly countReady: Record<CountKey, WritableSignal<boolean>> = { upcoming: signal(false), registrationOpen: signal(false), past: signal(false) };

  protected readonly upcomingEventsPage = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });
  protected readonly registrationOpenEventsPage = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });
  protected readonly pastEventsPage = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });

  protected readonly upcomingSortField = signal('EVENT_START_DATE');
  protected readonly upcomingSortOrder = signal<'ASC' | 'DESC'>('ASC');
  protected readonly registrationOpenSortField = signal('EVENT_START_DATE');
  protected readonly registrationOpenSortOrder = signal<'ASC' | 'DESC'>('ASC');
  protected readonly pastSortField = signal('EVENT_START_DATE');
  protected readonly pastSortOrder = signal<'ASC' | 'DESC'>('DESC');

  protected readonly upcomingEvents: Signal<EventsResponse> = this.initializeUpcomingEvents();
  protected readonly registrationOpenEvents: Signal<EventsResponse> = this.initializeRegistrationOpenEvents();
  protected readonly pastEvents: Signal<EventsResponse> = this.initializePastEvents();

  protected readonly tabs: EventTab[] = [
    { id: 'upcoming', label: 'Upcoming', countKey: 'upcoming' },
    { id: 'registration-open', label: 'Registration Open', countKey: 'registrationOpen' },
    { id: 'past', label: 'Past', countKey: 'past' },
  ];

  public readonly tabCounts = computed(() => ({
    upcoming: this.upcomingEvents().total,
    registrationOpen: this.registrationOpenEvents().total,
    past: this.pastEvents().total,
  }));

  // Per-count loading so each tab/stat reveals its number as soon as its own
  // request finishes — a slow tab no longer blocks the others.
  public readonly countLoading = computed(() => ({
    upcoming: this.upcomingEventsLoading() && !this.countReady.upcoming(),
    registrationOpen: this.registrationOpenEventsLoading() && !this.countReady.registrationOpen(),
    past: this.pastEventsLoading() && !this.countReady.past(),
  }));

  public constructor() {
    // Reset every tab to page 1 when foundation/search filters change.
    combineLatest([toObservable(this.foundation), toObservable(this.searchQuery)])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
        this.registrationOpenEventsPage.set({ offset: 0, pageSize: this.registrationOpenEventsPage().pageSize });
        this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
      });

    // Status changes only affect tabs that honor the user-selected status —
    // the Registration Open tab forces 'Active' and ignores the dropdown,
    // so don't reset its page (avoids a wasted refetch).
    toObservable(this.status)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
        this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
      });

    // The Type filter narrows every tab, so every tab goes back to page 1.
    toObservable(this.category)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
        this.registrationOpenEventsPage.set({ offset: 0, pageSize: this.registrationOpenEventsPage().pageSize });
        this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
      });
  }

  protected setActiveTab(tab: EventTabId): void {
    this.activeTab.set(tab);
  }

  protected onUpcomingPageChange(event: PageChangeEvent): void {
    this.upcomingEventsLoading.set(true);
    this.upcomingEventsPage.set(event);
  }

  protected onRegistrationOpenPageChange(event: PageChangeEvent): void {
    this.registrationOpenEventsLoading.set(true);
    this.registrationOpenEventsPage.set(event);
  }

  protected onPastPageChange(event: PageChangeEvent): void {
    this.pastEventsLoading.set(true);
    this.pastEventsPage.set(event);
  }

  protected onUpcomingSortChange(event: SortChangeEvent): void {
    if (this.upcomingSortField() === event.field) {
      this.upcomingSortOrder.set(this.upcomingSortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.upcomingSortField.set(event.field);
      this.upcomingSortOrder.set('ASC');
    }
    this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
  }

  protected onRegistrationOpenSortChange(event: SortChangeEvent): void {
    if (this.registrationOpenSortField() === event.field) {
      this.registrationOpenSortOrder.set(this.registrationOpenSortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.registrationOpenSortField.set(event.field);
      this.registrationOpenSortOrder.set('ASC');
    }
    this.registrationOpenEventsPage.set({ offset: 0, pageSize: this.registrationOpenEventsPage().pageSize });
  }

  protected onPastSortChange(event: SortChangeEvent): void {
    if (this.pastSortField() === event.field) {
      this.pastSortOrder.set(this.pastSortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.pastSortField.set(event.field);
      this.pastSortOrder.set('ASC');
    }
    this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
  }

  private initializeUpcomingEvents(): Signal<EventsResponse> {
    return this.initializeEvents('upcoming', false, this.upcomingEventsPage, this.upcomingEventsLoading, this.upcomingSortField, this.upcomingSortOrder);
  }

  private initializeRegistrationOpenEvents(): Signal<EventsResponse> {
    return this.initializeEvents(
      'registrationOpen',
      false,
      this.registrationOpenEventsPage,
      this.registrationOpenEventsLoading,
      this.registrationOpenSortField,
      this.registrationOpenSortOrder,
      'Active'
    );
  }

  private initializePastEvents(): Signal<EventsResponse> {
    return this.initializeEvents('past', true, this.pastEventsPage, this.pastEventsLoading, this.pastSortField, this.pastSortOrder);
  }

  private initializeEvents(
    countKey: CountKey,
    isPast: boolean,
    pageSignal: WritableSignal<PageChangeEvent>,
    loadingSignal: WritableSignal<boolean>,
    sortFieldSignal: WritableSignal<string>,
    sortOrderSignal: WritableSignal<'ASC' | 'DESC'>,
    forcedStatus?: EventStatusFilter
  ): Signal<EventsResponse> {
    // The server renders the first read for the URL's own filters; the client starts from it so the
    // counts survive hydration instead of resetting to empty until the refetch lands.
    const stateKey = makeStateKey<EventsResponse>(`foundation-events-${countKey}`);
    const seeded = this.transferState.get(stateKey, null);
    if (seeded) {
      this.transferState.remove(stateKey);
      this.countReady[countKey].set(true);
    }

    return toSignal(
      toObservable(
        computed(() => ({
          ...pageSignal(),
          foundation: this.foundation(),
          searchQuery: this.searchQuery() || undefined,
          status: forcedStatus ?? ((this.status() ?? undefined) as EventStatusFilter | undefined),
          category: (this.category() ?? undefined) as EventTypeFilter | undefined,
          foundationSlug: this.projectContextService.selectedFoundation()?.slug,
          sortField: sortFieldSignal(),
          sortOrder: sortOrderSignal(),
        }))
      ).pipe(
        debounceTime(0),
        tap(() => loadingSignal.set(true)),
        switchMap(({ offset, pageSize, foundation, searchQuery, status, category, foundationSlug, sortField, sortOrder }) =>
          this.eventsService
            .getEvents({
              isPast,
              offset,
              pageSize,
              projectNames: foundation ? [foundation] : undefined,
              searchQuery,
              status,
              category,
              foundationSlug,
              sortField,
              sortOrder,
            })
            .pipe(
              tap((response) => {
                this.countReady[countKey].set(true);
                if (this.isServer) this.transferState.set(stateKey, response);
              }),
              catchError(() => {
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: 'Failed to load events. Please try again.',
                });
                return of(EMPTY_EVENTS_RESPONSE);
              }),
              finalize(() => loadingSignal.set(false))
            )
        )
      ),
      { initialValue: seeded ?? EMPTY_EVENTS_RESPONSE }
    );
  }
}
