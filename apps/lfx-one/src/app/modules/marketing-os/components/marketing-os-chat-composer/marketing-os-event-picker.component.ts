// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MarketingOsChatEvent } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { catchError, EMPTY, filter, finalize, merge, Subject, switchMap, take, takeUntil, tap } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';

/** This picker lives for one question. Choosing an event never starts a run. */
@Component({
  selector: 'lfx-marketing-os-event-picker',
  templateUrl: './marketing-os-event-picker.component.html',
  imports: [UiButtonComponent, UiSelectComponent, UiOptionComponent],
  host: { class: 'block min-w-0' },
})
export class MarketingOsEventPickerComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly manualLoad = new Subject<void>();
  private readonly cleared = new Subject<void>();

  protected readonly retryId = inject(MarketingOsChatService).returnedEventId;
  protected readonly rows = signal<MarketingOsChatEvent[] | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly id = signal<string | null>(null);
  protected readonly loadLabel = computed(() => {
    if (this.failed()) return 'Try again';
    return this.retryId() ? 'Checking event…' : 'Add event';
  });
  public readonly selected = computed(() => this.rows()?.find((event) => event.id === this.id()) ?? null);

  public constructor() {
    this.workspace.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.clear());
    const retry = toObservable(this.retryId).pipe(
      filter((id): id is string => !!id),
      tap((id) => this.id.set(id))
    );
    merge(this.manualLoad, retry)
      .pipe(
        switchMap(() => this.fetchEvents()),
        takeUntilDestroyed()
      )
      .subscribe(({ events }) => this.rows.set(events.filter((item) => isUuid(item.id) && !!item.title?.trim())));
  }

  public clear(): void {
    this.cleared.next();
    this.retryId.set(null);
    this.id.set(null);
    this.rows.set(null);
    this.failed.set(false);
  }

  protected load(): void {
    if (!this.busy()) this.manualLoad.next();
  }

  private fetchEvents() {
    this.rows.set(null);
    this.failed.set(false);
    this.busy.set(true);
    return this.workspace.get<{ events: MarketingOsChatEvent[] }>('/journeys').pipe(
      take(1),
      takeUntil(this.cleared),
      catchError(() => {
        this.failed.set(true);
        return EMPTY;
      }),
      finalize(() => this.busy.set(false))
    );
  }
}
