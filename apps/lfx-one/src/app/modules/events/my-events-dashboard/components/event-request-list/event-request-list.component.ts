// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Type, computed, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EventsService } from '@app/shared/services/events.service';
import { EventRequestStatusSeverityPipe } from '@app/shared/pipes/event-request-status-severity.pipe';
import { readBlobErrorCode } from '@app/shared/utils/http-error.utils';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  EMPTY_TRAVEL_FUND_REQUESTS_RESPONSE,
  EMPTY_VISA_REQUESTS_RESPONSE,
  VISA_LETTER_DOWNLOADABLE_STATUS,
  VISA_LETTER_MANUAL_ERROR_CODE,
  VISA_LETTER_NOT_ISSUED_ERROR_CODE,
} from '@lfx-one/shared/constants';
import { PageChangeEvent, RequestType, TravelFundRestoredApplication, VisaRequestsResponse } from '@lfx-one/shared/interfaces';
import { downloadFromUrl, parseContentDispositionFilename } from '@lfx-one/shared/utils';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogModule } from 'primeng/dynamicdialog';
import { catchError, combineLatest, finalize, of, skip, switchMap, take, tap } from 'rxjs';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TravelFundApplicationDialogComponent } from '../travel-fund-application-dialog/travel-fund-application-dialog.component';
import { VisaRequestApplicationDialogComponent } from '../visa-request-application-dialog/visa-request-application-dialog.component';
@Component({
  selector: 'lfx-event-request-list',
  imports: [TableComponent, TagComponent, ButtonComponent, DynamicDialogModule, EventRequestStatusSeverityPipe, EmptyStateComponent, DatePipe],
  providers: [DialogService],
  templateUrl: './event-request-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventRequestListComponent {
  private readonly eventsService = inject(EventsService);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);

  public readonly requestType = input.required<RequestType>();
  public readonly searchQuery = input<string>('');
  public readonly status = input<string | null>(null);
  /** Deep-linked event id (`?event=<id>`) to preselect when the application dialog opens. */
  public readonly initialEventId = input<string | null>(null);

  protected readonly loading = signal(false);
  /** Event id of the visa letter currently downloading, so only that row's button spins. */
  protected readonly downloadingLetterId = signal<string | null>(null);
  protected readonly sortField = signal<string>('APPLICATION_DATE');
  protected readonly sortOrder = signal<'ASC' | 'DESC'>('DESC');
  protected readonly page = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });
  protected readonly requestsResponse: Signal<VisaRequestsResponse> = this.initRequests();

  protected readonly rppOptions = computed<number[] | undefined>(() => (this.requestsResponse().total > 10 ? [10, 25, 50] : undefined));

  // TODO(#2740): gate on 'Issued' and hide for manual letters once the dbt model exposes both.
  protected readonly downloadableLetters = computed<Readonly<Record<string, boolean>>>(() => {
    if (this.requestType() !== 'visa') return {};
    return Object.fromEntries(
      this.requestsResponse()
        .data.filter((request) => request.status === VISA_LETTER_DOWNLOADABLE_STATUS && !request.eventEnded)
        .map((request) => [request.id, true])
    );
  });

  /** True while loading or when at least one result exists — parent uses this to decide whether to show the filter bar. */
  public readonly hasData = computed(() => this.loading() || this.requestsResponse().data.length > 0);

  protected readonly config = computed(() => {
    const isVisa = this.requestType() === 'visa';
    return {
      dialogComponent: (isVisa ? VisaRequestApplicationDialogComponent : TravelFundApplicationDialogComponent) as Type<unknown>,
      dialogHeader: isVisa ? 'Visa Letter Application' : 'Travel Funding Application',
      buttonLabel: isVisa ? 'New Letter Application' : 'New Funding Application',
      emptyIcon: isVisa ? 'fa-light fa-passport' : 'fa-light fa-plane',
      emptyTitle: isVisa ? 'No visa letter requests yet' : 'No travel funding requests yet',
      emptySubtitle: isVisa ? 'Submit a request to get a visa support letter for an LF event.' : 'Submit an application to get travel funding for an LF event.',
      testIdPrefix: isVisa ? 'visa-request' : 'travel-funding',
    };
  });

  protected readonly sortIcons = computed(() => {
    const field = this.sortField();
    const order = this.sortOrder();
    const getIcon = (f: string): string => {
      if (field !== f) return 'fa-light fa-sort text-gray-300';
      return order === 'ASC' ? 'fa-solid fa-caret-up text-blue-500' : 'fa-solid fa-caret-down text-blue-500';
    };
    return {
      EVENT_NAME: getIcon('EVENT_NAME'),
      EVENT_CITY: getIcon('EVENT_CITY'),
      APPLICATION_DATE: getIcon('APPLICATION_DATE'),
    };
  });

  public constructor() {
    combineLatest([toObservable(this.searchQuery), toObservable(this.status)])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.page.set({ offset: 0, pageSize: this.page().pageSize });
      });
  }

  /** `restoredApplication` reopens a travel fund application saved before the applicant left to connect GitHub. */
  public openApplicationDialog(restoredApplication?: TravelFundRestoredApplication): void {
    this.dialogService.open(this.config().dialogComponent, {
      header: this.config().dialogHeader,
      width: '800px',
      modal: true,
      closable: true,
      closeOnEscape: true,
      data: { initialEventId: this.initialEventId(), restoredApplication: restoredApplication ?? null },
    });
  }

  protected downloadVisaLetter(eventId: string): void {
    this.downloadingLetterId.set(eventId);
    this.eventsService
      .getVisaLetter(eventId)
      .pipe(
        take(1),
        finalize(() => this.downloadingLetterId.set(null))
      )
      .subscribe({
        next: (response) => {
          const blob = response.body;
          if (!blob) return;
          const fileName = parseContentDispositionFilename(response.headers.get('Content-Disposition')) ?? `visa-letter-${eventId}.pdf`;
          const url = URL.createObjectURL(blob);
          downloadFromUrl(url, fileName);
          // Deferred so browsers that start the download asynchronously still read the blob URL.
          setTimeout(() => URL.revokeObjectURL(url), 0);
        },
        error: (error: unknown) => {
          void readBlobErrorCode(error).then((code) => {
            if (code === VISA_LETTER_MANUAL_ERROR_CODE) {
              this.messageService.add({ severity: 'info', summary: 'Visa letter', detail: 'The events team will email you this visa letter.' });
            } else if (code === VISA_LETTER_NOT_ISSUED_ERROR_CODE) {
              this.messageService.add({ severity: 'info', summary: 'Visa letter', detail: 'Your visa letter is not ready yet.' });
            } else {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to download visa letter. Please try again.' });
            }
          });
        },
      });
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    this.loading.set(true);
    this.page.set({ offset: event.first, pageSize: event.rows });
  }

  protected onHeaderClick(field: string): void {
    if (this.sortField() === field) {
      this.sortOrder.set(this.sortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.sortField.set(field);
      this.sortOrder.set('ASC');
    }
    this.page.set({ offset: 0, pageSize: this.page().pageSize });
  }

  private initRequests(): Signal<VisaRequestsResponse> {
    return toSignal(
      toObservable(
        computed(() => ({
          ...this.page(),
          searchQuery: this.searchQuery() || undefined,
          status: this.status() ?? undefined,
          sortField: this.sortField(),
          sortOrder: this.sortOrder(),
          requestType: this.requestType(),
        }))
      ).pipe(
        tap(() => this.loading.set(true)),
        switchMap(({ offset, pageSize, searchQuery, status, sortField, sortOrder, requestType }) => {
          const params = { offset, pageSize, searchQuery, status, sortField, sortOrder };
          const emptyResponse = requestType === 'visa' ? EMPTY_VISA_REQUESTS_RESPONSE : EMPTY_TRAVEL_FUND_REQUESTS_RESPONSE;
          const fetch$ = requestType === 'visa' ? this.eventsService.getVisaRequests(params) : this.eventsService.getTravelFundRequests(params);
          return fetch$.pipe(
            catchError(() => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: 'Failed to load requests. Please try again.',
              });
              return of(emptyResponse);
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: EMPTY_VISA_REQUESTS_RESPONSE }
    );
  }
}
