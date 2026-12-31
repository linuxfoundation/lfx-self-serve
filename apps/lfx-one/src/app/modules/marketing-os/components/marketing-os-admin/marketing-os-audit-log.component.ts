// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_AUDIT_LIMIT_DEFAULT } from '@lfx-one/shared/constants';
import { MarketingOsAuditEvent, MarketingOsAuditQuery, MarketingOsFailure } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

type AuditWindow = 'all' | '24h' | '7d' | '30d';

/** Scoped foundation audit log with search, window filters, cursor pagination, and formula-safe CSV export. */
@Component({
  selector: 'lfx-marketing-os-audit-log',
  imports: [
    DatePipe,
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSearchInputComponent,
    UiSelectComponent,
    UiSpinnerComponent,
  ],
  templateUrl: './marketing-os-audit-log.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAuditLogComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private loadSub: Subscription | null = null;
  private loadMoreSub: Subscription | null = null;
  private exportSub: Subscription | null = null;
  private requestSeq = 0;
  private activeFilters: Omit<MarketingOsAuditQuery, 'limit' | 'cursor'> = {};

  protected readonly search = signal('');
  protected readonly window = signal<AuditWindow>('30d');
  protected readonly events = signal<MarketingOsAuditEvent[] | null>(null);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly exporting = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly exportNotice = signal('');

  protected readonly hasEvents = computed(() => (this.events()?.length ?? 0) > 0);

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.loadSub?.unsubscribe();
      this.loadMoreSub?.unsubscribe();
      this.exportSub?.unsubscribe();
      this.requestSeq++;
      this.events.set(null);
      this.nextCursor.set(null);
      this.failure.set(null);
      this.exportNotice.set('');
      this.loading.set(false);
      this.loadingMore.set(false);
      this.exporting.set(false);
    });
    this.load();
  }

  protected onWindowChange(value: string | null): void {
    if (value !== 'all' && value !== '24h' && value !== '7d' && value !== '30d') return;
    this.window.set(value);
    this.load();
  }

  protected load(): void {
    this.loadSub?.unsubscribe();
    this.loadMoreSub?.unsubscribe();
    this.exportSub?.unsubscribe();
    this.loadingMore.set(false);
    this.exporting.set(false);
    const seq = ++this.requestSeq;
    const requestedFilters = this.buildFilters();
    this.loading.set(true);
    this.failure.set(null);
    this.exportNotice.set('');
    this.loadSub = this.marketingOs
      .getAuditEvents({ ...requestedFilters, limit: MARKETING_OS_AUDIT_LIMIT_DEFAULT })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (seq !== this.requestSeq) return;
          this.activeFilters = requestedFilters;
          this.events.set(response.auditEvents);
          this.nextCursor.set(response.nextCursor);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (seq !== this.requestSeq) return;
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Audit events couldn’t be loaded.'));
        },
      });
  }

  protected loadMore(): void {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore() || this.loading()) return;
    const seq = this.requestSeq;
    this.loadingMore.set(true);
    this.failure.set(null);
    this.loadMoreSub = this.marketingOs
      .getAuditEvents({ ...this.activeFilters, limit: MARKETING_OS_AUDIT_LIMIT_DEFAULT, cursor })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (seq !== this.requestSeq) return;
          this.events.update((current) => [...(current ?? []), ...response.auditEvents]);
          this.nextCursor.set(response.nextCursor);
          this.loadingMore.set(false);
        },
        error: (error: unknown) => {
          if (seq !== this.requestSeq) return;
          this.loadingMore.set(false);
          this.failure.set(this.marketingOs.failure(error, 'More audit events couldn’t be loaded.'));
        },
      });
  }

  protected exportCsv(): void {
    if (this.exporting() || !this.isBrowser) return;
    const seq = this.requestSeq;
    const query = this.events() ? this.activeFilters : this.buildFilters();
    this.exporting.set(true);
    this.failure.set(null);
    this.exportNotice.set('');
    this.exportSub?.unsubscribe();
    this.exportSub = this.marketingOs
      .exportAuditCsv(query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ csv, filename, truncatedCount }) => {
          if (seq !== this.requestSeq) return;
          this.exporting.set(false);
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = filename;
          anchor.click();
          URL.revokeObjectURL(url);
          this.exportNotice.set(
            truncatedCount !== null
              ? `Downloaded ${filename} (capped at ${truncatedCount} rows; narrow the window for a complete export).`
              : `Downloaded ${filename}.`
          );
        },
        error: (error: unknown) => {
          if (seq !== this.requestSeq) return;
          this.exporting.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Audit CSV couldn’t be exported.'));
        },
      });
  }

  protected areaTone(targetType: string): 'accent' | 'warning' | 'success' | 'neutral' {
    if (targetType === 'model' || targetType === 'brand') return 'accent';
    if (targetType === 'approval' || targetType === 'audit') return 'warning';
    if (targetType === 'chat' || targetType === 'document') return 'success';
    return 'neutral';
  }

  private buildFilters(): Omit<MarketingOsAuditQuery, 'limit' | 'cursor'> {
    const query: Omit<MarketingOsAuditQuery, 'limit' | 'cursor'> = {};
    const searchText = this.search().trim();
    if (searchText) query.search = searchText;
    const w = this.window();
    if (w !== 'all') {
      const hoursByWindow: Record<Exclude<AuditWindow, 'all'>, number> = {
        '24h': 24,
        '7d': 24 * 7,
        '30d': 24 * 30,
      };
      query.from = new Date(Date.now() - hoursByWindow[w] * 3_600_000).toISOString();
    }
    return query;
  }
}
