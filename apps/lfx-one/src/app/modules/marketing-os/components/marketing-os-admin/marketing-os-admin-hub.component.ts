// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_ADMIN_DAYS_OPTIONS, MARKETING_OS_ADMIN_SECTIONS } from '@lfx-one/shared/constants';
import { MarketingOsAdminMenuSection, MarketingOsBotAdminSummary, MarketingOsFailure } from '@lfx-one/shared/interfaces';
import { marketingOsHasModelSettings, marketingOsHasModelUsage } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

/** Admin Overview matching the v2 grouped card layout + live Bot activity summary. */
@Component({
  selector: 'lfx-marketing-os-admin-hub',
  imports: [RouterLink, UiBadgeComponent, UiButtonComponent, UiNoteComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-admin-hub.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAdminHubComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly daysOptions = MARKETING_OS_ADMIN_DAYS_OPTIONS;
  protected readonly days = signal<7 | 30 | 90>(30);
  protected readonly summary = signal<MarketingOsBotAdminSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  protected readonly sections = computed<MarketingOsAdminMenuSection[]>(() => {
    const session = this.marketingOs.session();
    const isAdmin = session?.role === 'admin';
    return MARKETING_OS_ADMIN_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.page === 'admin/models') return marketingOsHasModelSettings(session);
        if (item.page === 'admin/model-usage') return marketingOsHasModelUsage(session);
        return !item.adminOnly || isAdmin;
      }),
    })).filter((section) => section.items.length > 0);
  });

  protected readonly conversationDelta = computed(() => {
    const totals = this.summary()?.totals;
    if (!totals) return null;
    const diff = totals.conversations - totals.previousConversations;
    if (diff === 0) return 'Same as previous window';
    return diff > 0 ? `+${diff} vs previous ${this.days()}d` : `${diff} vs previous ${this.days()}d`;
  });

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.summary.set(null);
      this.failure.set(null);
      this.loading.set(false);
    });
    this.loadSummary();
  }

  protected relativeLink(page: string): string {
    return page.startsWith('admin/') ? page.slice('admin/'.length) : './';
  }

  protected selectDays(next: 7 | 30 | 90): void {
    if (this.days() === next && this.summary()) return;
    this.days.set(next);
    this.loadSummary();
  }

  protected loadSummary(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failure.set(null);
    this.marketingOs
      .getBotAdminSummary(this.days())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          this.summary.set(summary);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Bot activity couldn’t be loaded.'));
        },
      });
  }

  protected botLabel(botId: string): string {
    if (botId === 'general-assistant') return 'CMO Agent';
    if (botId === 'brand-manager' || botId === 'brand') return 'Brand Manager';
    if (botId === 'event-pacing') return 'Event Manager';
    return botId;
  }

  protected statusTone(status: 'active' | 'new' | 'quiet'): 'success' | 'accent' | 'neutral' {
    if (status === 'active') return 'success';
    if (status === 'new') return 'accent';
    return 'neutral';
  }
}
