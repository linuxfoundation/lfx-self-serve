// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CurrencyPipe, DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { EventsService } from '@services/events.service';
import { DialogService } from 'primeng/dynamicdialog';
import { catchError, of, startWith, Subject, switchMap, take, tap } from 'rxjs';

import { CompanyCodeDialogComponent } from '../company-code-dialog/company-code-dialog.component';
import { EventWorkspacePanelComponent } from '../event-workspace-panel/event-workspace-panel.component';

import type {
  CompanyCodeDialogData,
  EventCompanyCodeList,
  EventCompanyCodeStaffRow,
  EventCompanyCodesOffer,
  EventServiceEventSummary,
} from '@lfx-one/shared/interfaces';

/**
 * The workspace's "Company codes" panel (#7720). It renders only after the list answers: a 404 (flag or switch off),
 * a 403 (not an issuer) or any other error leaves nothing on the page. The list never holds a code.
 */
@Component({
  selector: 'lfx-event-workspace-company-codes',
  imports: [ButtonComponent, CurrencyPipe, DatePipe, DecimalPipe, EventWorkspacePanelComponent],
  templateUrl: './event-workspace-company-codes.component.html',
})
export class EventWorkspaceCompanyCodesComponent {
  private readonly eventsService = inject(EventsService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  public readonly foundationSlug = input.required<string>();
  public readonly eventId = input.required<string>();

  /** Told after each read of the list, so the page knows whether the event is one only the event service knows (#7791). */
  public readonly offer = output<EventCompanyCodesOffer>();
  /** The event service's details, when a read carries them: the heading of an unlisted event (#7626). */
  public readonly details = output<EventServiceEventSummary>();

  /** The event's last day: the default expiry of a new code and the latest an extension can reach. */
  private readonly eventEndDate = signal<string | undefined>(undefined);
  private readonly eventTimezone = signal<string | undefined>(undefined);

  /** Null until the list answers, and after any error: the panel is then not shown. */
  private readonly listed = signal<EventCompanyCodeStaffRow[] | null>(null);
  /** Codes issued here, shown until the list has them: a read right after issuing can still answer without them. */
  private readonly issuedHere = signal<EventCompanyCodeStaffRow[]>([]);
  protected readonly codes = computed(() => {
    const listed = this.listed();
    if (!listed) return null;
    const here = this.issuedHere();
    // Uses and the expiry only go up, so a listed row behind what this page saw is an index that has not caught up.
    const merged = listed.map(
      (row) => here.find((issued) => issued.uid === row.uid && (issued.capacity > row.capacity || issued.expiresOn > row.expiresOn)) ?? row
    );
    return [...here.filter((issued) => !listed.some((row) => row.uid === issued.uid)), ...merged];
  });
  private readonly reload$ = new Subject<void>();

  public constructor() {
    if (!isPlatformBrowser(this.platformId)) return;

    toObservable(computed(() => ({ slug: this.foundationSlug(), eventId: this.eventId() })))
      .pipe(
        tap(() => {
          this.listed.set(null);
          this.issuedHere.set([]);
          this.eventEndDate.set(undefined);
          this.eventTimezone.set(undefined);
        }),
        switchMap(({ slug, eventId }) =>
          this.reload$.pipe(
            startWith(undefined),
            switchMap(() =>
              this.eventsService.getCompanyCodes(slug, eventId).pipe(
                catchError((error: HttpErrorResponse) => {
                  // Fail closed (#7720): any answer but 2xx hides the panel. A refusal is expected; an outage is worth a line.
                  if (error.status !== 403 && error.status !== 404) console.error('Company codes could not be read', error.status);
                  return of(null);
                })
              )
            )
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((list) => {
        this.listed.set(list?.codes ?? null);
        if (list?.event) {
          this.eventEndDate.set(list.event.endDate);
          this.eventTimezone.set(list.event.timezone);
          this.details.emit(list.event);
        }
        this.offer.emit(this.offerOf(list));
      });
  }

  protected issue(): void {
    const data: CompanyCodeDialogData = {
      foundationSlug: this.foundationSlug(),
      eventId: this.eventId(),
      eventEndDate: this.eventEndDate(),
      eventTimezone: this.eventTimezone(),
      codes: this.codes() ?? [],
      // The table does not wait for the dialog to close to show a saved change (#7922).
      onChanged: (row) => this.refresh(row),
    };
    const ref = this.dialogService.open(CompanyCodeDialogComponent, {
      header: 'Issue a company code',
      width: '32rem',
      style: { maxWidth: '95vw' },
      modal: true,
      // Only the dialog's own buttons close it, so the one view of a code is not lost to a stray click or Escape.
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      data,
    });
    // Read again however it closed: a code may exist even when the answer to its creation was lost.
    ref?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((issued?: EventCompanyCodeStaffRow) => this.refresh(issued));
  }

  /** Shows the row this page was answered with, when there is one, and reads the list again. */
  private refresh(seen?: EventCompanyCodeStaffRow): void {
    if (seen) this.issuedHere.update((rows) => [seen, ...rows.filter((row) => row.uid !== seen.uid)]);
    this.reload$.next();
  }

  private offerOf(list: EventCompanyCodeList | null): EventCompanyCodesOffer {
    if (!list) return 'none';
    return list.unlisted ? 'unlisted' : 'listed';
  }
}
