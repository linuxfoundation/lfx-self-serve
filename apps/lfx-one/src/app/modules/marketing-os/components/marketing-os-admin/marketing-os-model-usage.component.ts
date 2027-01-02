// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_USAGE_KINDS, MARKETING_OS_USAGE_TABS } from '@lfx-one/shared/constants';
import { MarketingOsFailure, MarketingOsModelUsageResponse, MarketingOsUsageBreakdown, MarketingOsUsageGroup } from '@lfx-one/shared/interfaces';
import { marketingOsHasModelUsage } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiSwitchOptionComponent } from '../../../../shared/uikit/switch/switch-option.component';
import { UiSwitchComponent } from '../../../../shared/uikit/switch/switch.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsComputeUsageComponent } from './marketing-os-compute-usage.component';

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/** MOS Design Choice 31: the company's usage. Model calls and spend, and time on Agent computers, for the same dates. */
@Component({
  selector: 'lfx-marketing-os-model-usage',
  imports: [
    DecimalPipe,
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiNoteComponent,
    UiSpinnerComponent,
    UiSwitchComponent,
    UiSwitchOptionComponent,
    UiTabsComponent,
    MarketingOsComputeUsageComponent,
  ],
  templateUrl: './marketing-os-model-usage.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsModelUsageComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tabs = [...MARKETING_OS_USAGE_TABS];
  protected readonly kinds = [...MARKETING_OS_USAGE_KINDS];
  protected readonly kind = signal<string>('model');
  protected readonly computeGrouping = signal<string | null>('person');
  protected readonly activeTab = signal<string | null>('models');
  protected readonly fromDate = signal(isoDaysAgo(29));
  protected readonly toDate = signal(isoDaysAgo(0));
  /** The dates last asked for. A new object on every load, so Compute asks again too. */
  protected readonly range = signal({ from: this.fromDate(), to: this.toDate() });
  protected readonly preset = signal<7 | 30 | 90 | 'custom'>(30);
  protected readonly usage = signal<MarketingOsModelUsageResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly validationError = signal('');

  protected readonly breakdownRows = computed<MarketingOsUsageGroup[]>(() => {
    const data = this.usage();
    if (!data) return [];
    const tab = this.activeTab() as MarketingOsUsageBreakdown;
    if (tab === 'bots') return data.bots;
    if (tab === 'people') return data.people;
    if (tab === 'days') return data.days;
    return data.models;
  });

  protected readonly breakdownLabel = computed(() => {
    const tab = this.activeTab() as MarketingOsUsageBreakdown;
    if (tab === 'bots') return 'Agent';
    if (tab === 'people') return 'Person';
    if (tab === 'days') return 'Day';
    return 'Model';
  });

  protected readonly hasGaps = computed(() => {
    const gaps = this.usage()?.gaps;
    return !!gaps && (gaps.tokens > 0 || gaps.outcome > 0);
  });

  protected readonly gapSummary = computed(() => {
    const gaps = this.usage()?.gaps;
    if (!gaps) return '';
    const parts: string[] = [];
    if (gaps.tokens > 0) parts.push(`${gaps.tokens} ${gaps.tokens === 1 ? 'call' : 'calls'} did not report token counts`);
    if (gaps.outcome > 0) parts.push(`${gaps.outcome} ${gaps.outcome === 1 ? 'call' : 'calls'} did not report a final outcome`);
    return `${parts.join(' and ')} in this window.`;
  });

  protected readonly spendingPercent = computed(() => {
    const spending = this.usage()?.spending;
    if (!spending || spending.limit <= 0) return 0;
    return Math.min(100, Math.round(((spending.used + spending.held) / spending.limit) * 100));
  });

  protected readonly paidBadge = computed<{ label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }>(() => {
    const state = this.usage()?.paidCalls;
    if (state === 'available') return { label: 'Paid models available', tone: 'success' };
    if (state === 'reached') return { label: 'Budget reached', tone: 'danger' };
    return { label: 'Paid models off', tone: 'neutral' };
  });

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.usage.set(null);
      this.failure.set(null);
      this.loading.set(false);
    });
    this.load();
  }

  protected choosePreset(days: 7 | 30 | 90): void {
    this.preset.set(days);
    this.fromDate.set(isoDaysAgo(days - 1));
    this.toDate.set(isoDaysAgo(0));
    this.validationError.set('');
    this.load();
  }

  protected onDateInput(which: 'from' | 'to', value: string): void {
    this.preset.set('custom');
    if (which === 'from') this.fromDate.set(value);
    else this.toDate.set(value);
    this.validationError.set('');
  }

  protected applyRange(): void {
    const from = this.fromDate().trim();
    const to = this.toDate().trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      this.validationError.set('Enter valid YYYY-MM-DD dates.');
      return;
    }
    const diff = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (!Number.isFinite(diff) || diff < 0 || diff > 366) {
      this.validationError.set('Choose a date range of up to 366 days.');
      return;
    }
    this.validationError.set('');
    this.load();
  }

  protected load(): void {
    if (!marketingOsHasModelUsage(this.marketingOs.session()) || this.loading()) return;
    this.loading.set(true);
    this.range.set({ from: this.fromDate(), to: this.toDate() });
    this.failure.set(null);
    this.marketingOs
      .getModelUsage(this.fromDate(), this.toDate())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.usage.set(data);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Model usage couldn’t be loaded.'));
        },
      });
  }

  protected formatUsd(value: number): string {
    if (value === 0) return '$0.00';
    if (value < 0.01) return `$${value.toFixed(4)}`;
    return `$${value.toFixed(2)}`;
  }
}
