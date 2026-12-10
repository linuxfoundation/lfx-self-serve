// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { MY_EVENT_STATUS, MY_EVENT_STATUS_ICON_MAP } from '@lfx-one/shared/constants';
import { MyEvent, MyEventsResponse, PageChangeEvent, SortChangeEvent, TagSeverity, WalletPassDrawerData } from '@lfx-one/shared/interfaces';
import { downloadFromUrl, extractEventSlugFromUrl, parseContentDispositionFilename, resolveRegisterTarget } from '@lfx-one/shared/utils';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs/operators';

import { WalletPassDrawerComponent } from '../wallet-pass-drawer/wallet-pass-drawer.component';

@Component({
  selector: 'lfx-events-table',
  imports: [TableComponent, TagComponent, ButtonComponent],
  templateUrl: './events-table.component.html',
})
export class EventsTableComponent {
  private readonly eventsService = inject(EventsService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly drawerService = inject(UiDrawerService);

  public readonly eventsResponse = input.required<MyEventsResponse>();
  public readonly isPastEvents = input<boolean>(false);
  public readonly loading = input<boolean>(false);
  public readonly sortField = input<string>('EVENT_START_DATE');
  public readonly sortOrder = input<'ASC' | 'DESC'>('ASC');
  public readonly pageChange = output<PageChangeEvent>();
  public readonly sortChange = output<SortChangeEvent>();

  protected readonly roleSeverityMap: Partial<Record<string, TagSeverity>> = {
    Attendee: 'secondary',
    Registered: 'secondary',
    Speaker: 'info',
    Sponsor: 'info',
  };

  /** Exposed for template comparison (gates the Download Certificate button). */
  protected readonly MY_EVENT_STATUS = MY_EVENT_STATUS;

  protected readonly statusSeverityMap: Partial<Record<string, TagSeverity>> = {
    [MY_EVENT_STATUS.REGISTERED]: 'info',
    [MY_EVENT_STATUS.ATTENDED]: 'success',
    [MY_EVENT_STATUS.NOT_REGISTERED]: 'secondary',
    Waitlisted: 'warn',
    Cancelled: 'danger',
  };

  protected readonly statusIconMap: Partial<Record<string, string>> = MY_EVENT_STATUS_ICON_MAP;

  // Action label per event (#6536 D3), from the server-resolved mode: the UI only names what the resolver chose.
  // `other` and `none` modes have no Register target, so a row with an event page offers "View event" instead.
  protected readonly registerActions = computed(
    () =>
      new Map(
        this.eventsResponse().data.map((event) => {
          const target = resolveRegisterTarget(event.registration, event.registrationUrl);
          if (target) {
            const label = target.internal ? 'Register in LFX' : 'Register on Cvent';
            return [event.id, { label, icon: 'fa-light fa-ticket', target }];
          }
          const viewTarget = event.registration && event.url ? { href: event.url, internal: false } : null;
          return [event.id, viewTarget ? { label: 'View event', icon: 'fa-light fa-arrow-up-right-from-square', target: viewTarget } : null];
        })
      )
  );

  // "Your pass" (#6561): shown when the server marked the event available (the one flag is on and the registration lookup can serve the event).
  // The server re-checks all of it and the registration, so this only decides whether to show the action.
  protected readonly passSlugs = computed(() => new Map(this.eventsResponse().data.map((event) => [event.id, extractEventSlugFromUrl(event.url)])));

  protected readonly rppOptions = computed<number[] | undefined>(() => (this.eventsResponse().total > 10 ? [10, 25, 50] : undefined));

  protected readonly sortIcons = computed(() => {
    const field = this.sortField();
    const order = this.sortOrder();
    const getIcon = (f: string): string => {
      if (field !== f) return 'fa-light fa-sort text-gray-300';
      return order === 'ASC' ? 'fa-solid fa-caret-up text-blue-500' : 'fa-solid fa-caret-down text-blue-500';
    };
    return {
      EVENT_NAME: getIcon('EVENT_NAME'),
      PROJECT_NAME: getIcon('PROJECT_NAME'),
      EVENT_START_DATE: getIcon('EVENT_START_DATE'),
      EVENT_CITY: getIcon('EVENT_CITY'),
    };
  });

  protected openPass(event: MyEvent): void {
    const slug = this.passSlugs().get(event.id);
    if (!slug) return;
    this.drawerService.open<void, WalletPassDrawerData>(WalletPassDrawerComponent, { width: 480, describedBy: true, data: { slug, eventName: event.name } });
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    this.pageChange.emit({ offset: event.first, pageSize: event.rows });
  }

  protected onHeaderClick(field: string): void {
    this.sortChange.emit({ field });
  }

  protected onTableRowSelect(event: { data: { url?: string } }): void {
    if (event.data?.url) {
      this.openUrl(event.data.url);
    }
  }

  protected register(event: MyEvent): void {
    const target = this.registerActions().get(event.id)?.target;
    if (!target) return;
    if (target.internal) {
      void this.router.navigateByUrl(target.href);
      return;
    }
    this.openUrl(target.href);
  }

  protected openUrl(url: string): void {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      window.open(parsed.href, '_blank', 'noopener,noreferrer');
    } catch {
      // invalid URL — no-op
    }
  }

  protected downloadCertificate(eventId: string): void {
    // No catchError: this is a one-shot subscription (take(1)), and the subscribe `error`
    // callback below already surfaces failures via the toast — a deliberate, equivalent trade-off.
    this.eventsService
      .getCertificate({ eventId })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          const blob = response.body;
          if (!blob) return;
          const headerFileName = parseContentDispositionFilename(response.headers.get('Content-Disposition'));
          const fileName = headerFileName ?? `certificate-${eventId}.pdf`;
          const url = URL.createObjectURL(blob);
          downloadFromUrl(url, fileName);
          // Deferred: some browsers begin the download asynchronously, and revoking
          // synchronously can invalidate the blob URL before it is consumed (see
          // mktg-agent-run.component.ts).
          setTimeout(() => URL.revokeObjectURL(url), 0);
        },
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Failed to download certificate. Please try again.',
          });
        },
      });
  }
}
