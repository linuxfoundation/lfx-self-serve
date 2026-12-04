// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { WalletPassDrawerComponent } from '../wallet-pass-drawer/wallet-pass-drawer.component';
import { MY_EVENT_STATUS, MY_EVENT_STATUS_ICON_MAP, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { MyEvent, MyEventsResponse, PageChangeEvent, SortChangeEvent, TagSeverity } from '@lfx-one/shared/interfaces';
import { downloadFromUrl, extractEventSlugFromUrl, parseContentDispositionFilename, resolveRegisterTarget } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs/operators';

@Component({
  selector: 'lfx-events-table',
  imports: [TableComponent, TagComponent, ButtonComponent, WalletPassDrawerComponent],
  templateUrl: './events-table.component.html',
})
export class EventsTableComponent {
  private readonly eventsService = inject(EventsService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly featureFlagService = inject(FeatureFlagService);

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

  // Register destination per event, computed once so the template reads a value instead of calling a method each CD cycle.
  protected readonly registerTargets = computed(
    () => new Map(this.eventsResponse().data.map((event) => [event.id, resolveRegisterTarget(event.registration, event.registrationUrl)]))
  );

  // "Your pass" (#6561): testers only (flag), registered upcoming events that have an event slug. The server re-checks the flag, the
  // event list and the registration, so this only decides whether to show the action.
  protected readonly walletPassEnabled = this.featureFlagService.getBooleanFlag(WALLET_PASS_FLAG, false);
  protected readonly passSlugs = computed(() => new Map(this.eventsResponse().data.map((event) => [event.id, extractEventSlugFromUrl(event.url)])));
  protected readonly passDrawerVisible = signal(false);
  protected readonly passDrawerSlug = signal('');
  protected readonly passDrawerEventName = signal('');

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
    this.passDrawerSlug.set(slug);
    this.passDrawerEventName.set(event.name);
    this.passDrawerVisible.set(true);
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
    const target = this.registerTargets().get(event.id);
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
