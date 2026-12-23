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

import type { OrgEventSpeakerVm } from '@lfx-one/shared/interfaces';
import { avatarColorClass } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { computePersonInitials } from '@shared/utils/person-avatar.util';

@Component({
  selector: 'lfx-event-speakers-drawer',
  imports: [FormsModule, DrawerModule, DrawerOverlayDirective, InputTextModule],
  templateUrl: './event-speakers-drawer.component.html',
})
export class EventSpeakersDrawerComponent {
  private readonly eventsService = inject(EventsService);
  // The company on screen: the selected account, or a CDP company.
  private readonly lensCompany = inject(OrgOverviewCompanyService);

  public readonly visible = model<boolean>(false);
  public readonly eventId = input<string>('');
  public readonly eventName = input<string>('');
  public readonly acceptedCount = input<number>(0);
  /** `null`: not measured for the company (a CDP company lists accepted speakers only). */
  public readonly submittedCount = input<number | null>(0);
  public readonly company = input<string>('');
  public readonly companyLabel = input<string>('');

  protected readonly searchTerm = signal('');
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly companyName = computed(() => this.companyLabel() || (this.lensCompany.company().name ?? ''));

  // One signal, so a row that changes the event, its company and `visible` together starts one read, never one per input.
  private readonly query = computed(() => ({ isVisible: this.visible(), eventId: this.eventId(), company: this.company() }));

  private readonly speakersData = this.initSpeakersData();

  protected readonly filteredSpeakers = computed<OrgEventSpeakerVm[]>(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const data = this.speakersData()?.data ?? [];
    const matched = !term ? data : data.filter((s) => s.name.toLowerCase().includes(term) || (s.jobTitle ?? '').toLowerCase().includes(term));
    return matched.map((s) => ({ ...s, initials: computePersonInitials(s.name), avatarColorClass: avatarColorClass(s.contactId) }));
  });

  private initSpeakersData() {
    return toSignal(
      toObservable(this.query).pipe(
        skip(1),
        switchMap(({ isVisible, eventId: currentEventId, company }) => {
          if (!isVisible || !currentEventId) return of(null);
          const accountId = this.lensCompany.company().key;
          if (!accountId) return of(null);
          this.searchTerm.set('');
          this.loadFailed.set(false);
          this.loading.set(true);
          return this.eventsService.getEventSpeakers(accountId, currentEventId, { company }).pipe(
            catchError((error: unknown) => {
              console.error('Failed to load event speakers', error);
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
