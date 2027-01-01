// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MarketingOsChatEvent } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { Subscription } from 'rxjs';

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
  protected readonly retryId = inject(MarketingOsChatService).returnedEventId;
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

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
    effect(() => {
      const retry = this.retryId();
      if (retry) {
        this.id.set(retry);
        untracked(() => this.load());
      }
    });
  }

  public clear(): void {
    this.request?.unsubscribe();
    this.retryId.set(null);
    this.id.set(null);
    this.rows.set(null);
    this.failed.set(false);
    this.busy.set(false);
  }

  protected load(): void {
    if (this.busy()) return;
    this.failed.set(false);
    this.busy.set(true);
    this.request = this.workspace
      .get<{ events: MarketingOsChatEvent[] }>('/journeys')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ events }) => {
          this.rows.set(events.filter((item) => isUuid(item.id) && !!item.title?.trim()));
          this.busy.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.busy.set(false);
        },
      });
  }
}
