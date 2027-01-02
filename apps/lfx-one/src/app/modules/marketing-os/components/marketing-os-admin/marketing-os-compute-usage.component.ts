// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, model, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MarketingOsComputeGrouping, MarketingOsComputeUsageResponse, MarketingOsFailure, UiTableColumn } from '@lfx-one/shared/interfaces';
import { marketingOsAwakeTime, marketingOsComputeCost, marketingOsGroupComputeUsage } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { Subscription } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSkeletonComponent } from '../../../../shared/uikit/skeleton/skeleton.component';
import { UiSwitchOptionComponent } from '../../../../shared/uikit/switch/switch-option.component';
import { UiSwitchComponent } from '../../../../shared/uikit/switch/switch.component';
import { UiTableComponent } from '../../../../shared/uikit/table/table.component';

/** Usage -> Compute: how long Agent computers were awake, and what that cost. */
@Component({
  selector: 'lfx-marketing-os-compute-usage',
  imports: [UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSkeletonComponent, UiSwitchComponent, UiSwitchOptionComponent, UiTableComponent],
  templateUrl: './marketing-os-compute-usage.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsComputeUsageComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private loadSub: Subscription | null = null;
  private exportSub: Subscription | null = null;

  /** First and last day, as YYYY-MM-DD in UTC. */
  public readonly range = input.required<{ from: string; to: string }>();

  /** Held by the page, so the choice survives a visit to Model usage. */
  public readonly grouping = model<string | null>('person');

  protected readonly usage = signal<MarketingOsComputeUsageResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly exporting = signal(false);
  protected readonly exportFailure = signal<MarketingOsFailure | null>(null);
  protected readonly notice = signal('');

  protected readonly columns = computed<UiTableColumn[]>(() => {
    const names: Record<MarketingOsComputeGrouping, string> = { person: 'Person', agent: 'Agent', day: 'Day (UTC)' };
    return [
      { key: 'name', header: names[this.grouping() as MarketingOsComputeGrouping] },
      { key: 'time', header: 'Time awake', align: 'end' },
      { key: 'cost', header: 'Cost (USD)', align: 'end' },
    ];
  });
  protected readonly rows = computed(() =>
    marketingOsGroupComputeUsage(this.usage()?.rows ?? [], this.grouping() as MarketingOsComputeGrouping).map((group) => ({
      key: group.key,
      name: group.name,
      time: marketingOsAwakeTime(group.seconds),
      cost: marketingOsComputeCost(group),
    }))
  );
  protected readonly total = computed(() => {
    const rows = this.usage()?.rows ?? [];
    const seconds = rows.reduce((sum, row) => sum + row.seconds, 0);
    const priced = rows.filter((row) => row.cost !== null);
    const unpricedSeconds = rows.reduce((sum, row) => sum + (row.cost === null ? row.seconds : 0), 0);
    const cost = priced.length ? priced.reduce((sum, row) => sum + (row.cost ?? 0), 0) : null;
    return { time: marketingOsAwakeTime(seconds), cost: marketingOsComputeCost({ cost, unpricedSeconds }) };
  });
  protected readonly footer = computed(() => ({ name: 'Total', ...this.total() }));

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.loadSub?.unsubscribe();
      this.exportSub?.unsubscribe();
      this.usage.set(null);
      this.failure.set(null);
      this.loading.set(false);
      this.exporting.set(false);
      this.exportFailure.set(null);
    });
    toObservable(this.range)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected load(): void {
    const { from, to } = this.range();
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.failure.set(null);
    this.exportFailure.set(null);
    this.notice.set('');
    this.loadSub = this.marketingOs
      .getComputeUsage(from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (usage) => {
          this.usage.set(usage);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Compute usage couldn’t be loaded.'));
        },
      });
  }

  protected exportCsv(): void {
    const usage = this.usage();
    if (!usage || this.exporting() || !this.isBrowser) return;
    this.exporting.set(true);
    this.exportFailure.set(null);
    this.notice.set('');
    // The dates on screen, which can differ from the form after a failed load.
    this.exportSub = this.marketingOs
      .exportComputeCsv(usage.from, usage.to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ csv, filename }) => {
          this.exporting.set(false);
          const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          const anchor = this.document.createElement('a');
          anchor.href = url;
          anchor.download = filename;
          anchor.click();
          URL.revokeObjectURL(url);
          this.notice.set(`Downloaded ${filename}.`);
        },
        error: (error: unknown) => {
          this.exporting.set(false);
          this.exportFailure.set(this.marketingOs.failure(error, 'Something went wrong. Try again in a moment.'));
        },
      });
  }
}
