// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import { Component, computed, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { InputTextModule } from 'primeng/inputtext';
import { catchError, finalize, of, skip, switchMap } from 'rxjs';

import { DEFAULT_ORG_EVENTS_PARTICIPATION, ORG_EVENTS_PARTICIPATION_BADGE_LABEL } from '@lfx-one/shared/constants';
import type { OrgEventAttendeeVm, OrgEventsParticipation } from '@lfx-one/shared/interfaces';
import { avatarColorClass } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { computePersonInitials } from '@shared/utils/person-avatar.util';

@Component({
  selector: 'lfx-event-attendees-drawer',
  imports: [FormsModule, DrawerModule, DrawerOverlayDirective, InputTextModule],
  templateUrl: './event-attendees-drawer.component.html',
})
export class EventAttendeesDrawerComponent {
  private readonly eventsService = inject(EventsService);
  // The company on screen: the selected account, or a CDP company.
  private readonly lensCompany = inject(OrgOverviewCompanyService);

  public readonly visible = model<boolean>(false);
  public readonly eventId = input<string>('');
  public readonly eventName = input<string>('');
  public readonly attendeeCount = input<number>(0);
  public readonly participation = input<OrgEventsParticipation>(DEFAULT_ORG_EVENTS_PARTICIPATION);
  public readonly company = input<string>('');
  public readonly companyLabel = input<string>('');

  protected readonly searchTerm = signal('');
  protected readonly loading = signal(false);
  // A failed read is not a count of zero: the opener's count stays and the list says it could not load.
  protected readonly loadFailed = signal(false);
  protected readonly companyName = computed(() => this.companyLabel() || (this.lensCompany.company().name ?? ''));

  // The status badge on every row says what the drawer counts: Registered, Attended, or Registered or attended.
  protected readonly participationLabel = computed(() => ORG_EVENTS_PARTICIPATION_BADGE_LABEL[this.participation()]);

  // One signal, so a row that changes the event, its company and `visible` together starts one read, never one per input.
  private readonly query = computed(() => ({
    isVisible: this.visible(),
    eventId: this.eventId(),
    participation: this.participation(),
    company: this.company(),
  }));

  private readonly attendeesData = this.initAttendeesData();

  // The counted total for the current selection: everyone the response lists. Until the first response lands, the count the opener passed in.
  protected readonly countedTotal = computed(() => this.attendeesData()?.data.length ?? this.attendeeCount());

  protected readonly filteredAttendees = computed<OrgEventAttendeeVm[]>(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const data = this.attendeesData()?.data ?? [];
    const matched = !term ? data : data.filter((a) => a.name.toLowerCase().includes(term) || (a.jobTitle ?? '').toLowerCase().includes(term));
    return matched.map((a) => ({ ...a, initials: computePersonInitials(a.name), avatarColorClass: avatarColorClass(a.contactId) }));
  });

  private initAttendeesData() {
    return toSignal(
      toObservable(this.query).pipe(
        skip(1),
        switchMap(({ isVisible, eventId: currentEventId, participation, company }) => {
          if (!isVisible || !currentEventId) return of(null);
          const accountId = this.lensCompany.company().key;
          if (!accountId) return of(null);
          this.searchTerm.set('');
          this.loadFailed.set(false);
          this.loading.set(true);
          return this.eventsService.getEventAttendees(accountId, currentEventId, { participation, company }).pipe(
            catchError(() => {
              this.loadFailed.set(true);
              return of(null);
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }
}
