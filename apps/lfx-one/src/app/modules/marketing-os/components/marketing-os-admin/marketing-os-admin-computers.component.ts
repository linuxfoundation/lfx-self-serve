// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe, DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  PLATFORM_ID,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MARKETING_OS_COMPUTERS_REFRESH_MS } from '@lfx-one/shared/constants';
import { MarketingOsAwakeComputer, MarketingOsComputerLimitsForm, MarketingOsComputerLimitsOverview, MarketingOsFailure } from '@lfx-one/shared/interfaces';
import {
  marketingOsAgentName,
  marketingOsAwakeTime,
  marketingOsComputerLimitsForm,
  marketingOsParseComputerLimits,
  marketingOsUsd,
} from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { firstValueFrom, interval, Subscription } from 'rxjs';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiModalComponent } from '../../../../shared/uikit/modal/modal.component';
import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiProgressComponent } from '../../../../shared/uikit/progress/progress.component';
import { UiSkeletonComponent } from '../../../../shared/uikit/skeleton/skeleton.component';

/** Admin -> Computers: who is using an Agent computer now, this month's spend, and the company's limits. */
@Component({
  selector: 'lfx-marketing-os-admin-computers',
  imports: [
    DatePipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiModalComponent,
    UiNoteComponent,
    UiProgressComponent,
    UiSkeletonComponent,
  ],
  templateUrl: './marketing-os-admin-computers.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAdminComputersComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly modal = inject(UiModalService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly stopDialog = viewChild.required<TemplateRef<unknown>>('stopDialog');
  private readonly awakeHeading = viewChild<ElementRef<HTMLElement>>('awakeHeading');
  private readonly limitsForm = viewChild<ElementRef<HTMLFormElement>>('limitsForm');
  /** Stop requests that were answered, but whose row hasn't been refreshed yet. */
  private readonly answered = new Set<string>();
  private loadSub: Subscription | null = null;
  private revision = 0;

  protected dialog?: DialogRef<boolean>;
  protected readonly data = signal<MarketingOsComputerLimitsOverview | null>(null);
  protected readonly updatedAt = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly form = signal<MarketingOsComputerLimitsForm | null>(null);
  protected readonly dirty = signal(false);
  protected readonly checked = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveFailure = signal<MarketingOsFailure | null>(null);
  protected readonly saved = signal(false);
  /** The newest saved values, when somebody else changed them during an edit. */
  protected readonly newer = signal<string>('');
  protected readonly stopping = signal<MarketingOsAwakeComputer | null>(null);
  /** Computers with a stop request on its way, until the list is refreshed. */
  protected readonly stopPending = signal<ReadonlySet<string>>(new Set());
  protected readonly stopFailure = signal<MarketingOsFailure | null>(null);

  protected readonly status = computed(() => {
    const data = this.data();
    if (!data) return '';
    const limit = Math.min(data.limits.awake, data.maximum.awake);
    const awake = data.awake.length;
    const line = awake > limit ? `${awake} awake · limit ${limit}` : `${awake} of ${limit} awake`;
    return data.waiting ? `${line} · ${data.waiting} waiting` : line;
  });

  protected readonly spend = computed(() => {
    const data = this.data();
    if (!data) return null;
    const { month } = data;
    const { cost, budget, unpricedSeconds } = month;
    let used = data.hourlyRate === null ? 'Rate not set' : 'No priced time yet';
    if (cost !== null) used = `${marketingOsUsd(cost)}${unpricedSeconds > 0 ? ' + unpriced time' : ''}`;
    let usedOfBudget = `${used} · No budget set`;
    if (budget !== null) usedOfBudget = cost === null ? `${used} · Budget ${marketingOsUsd(budget)}` : `${used} of ${marketingOsUsd(budget)}`;
    const percent = cost !== null && budget ? (cost / budget) * 100 : null;
    const warn = data.limits.warnPercent;
    let tone: 'accent' | 'warning' | 'error' = 'accent';
    if (percent !== null && percent >= 100) tone = 'error';
    else if (percent !== null && percent >= warn) tone = 'warning';
    const full = budget !== null && (cost ?? 0) >= budget;
    const warning = tone === 'warning' && percent !== null ? `${Math.floor(percent)}% of the monthly budget is used. The warning is set at ${warn}%.` : '';
    return { usedOfBudget, percent, tone, time: marketingOsAwakeTime(month.seconds), full, warning };
  });

  protected readonly parsed = computed(() => {
    const form = this.form();
    const data = this.data();
    return form && data ? marketingOsParseComputerLimits(form, this.revision, data.maximum) : null;
  });
  protected readonly errors = computed(() => (this.checked() ? (this.parsed()?.errors ?? {}) : {}));

  protected readonly rows = computed(() =>
    (this.data()?.awake ?? []).map((computer) => ({
      computer,
      source: computer.botId ? marketingOsAgentName(computer.botId) : 'Started by person',
      time: marketingOsAwakeTime(((this.updatedAt() ?? Date.parse(computer.startedAt)) - Date.parse(computer.startedAt)) / 1000),
    }))
  );

  protected readonly budgetHint = computed(() => {
    const data = this.data();
    if (!data || data.hourlyRate === null) return 'Needs a price per hour. None is set yet.';
    if (data.maximum.monthlyBudget === null) return 'Leave empty for no limit.';
    return `Up to ${marketingOsUsd(data.maximum.monthlyBudget)}, set by the platform owner.`;
  });

  protected readonly warnHint = computed(() => {
    if (this.data()?.hourlyRate === null) return 'Starts once a price per hour and a monthly budget are set.';
    if (!this.form()?.monthlyBudget.trim()) return 'Starts once a monthly budget is set.';
    return 'From 1 to 100.';
  });

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.loadSub?.unsubscribe();
      this.dialog?.close(false);
      this.data.set(null);
      this.form.set(null);
      this.failure.set(null);
      this.loading.set(false);
    });
    this.destroyRef.onDestroy(() => this.dialog?.close(false));
    if (this.isBrowser) {
      interval(MARKETING_OS_COMPUTERS_REFRESH_MS)
        .pipe(takeUntilDestroyed())
        .subscribe(() => {
          if (this.document.visibilityState === 'visible' && !this.saving()) this.load();
        });
    }
    this.load();
  }

  protected load(): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.loadSub = this.marketingOs
      .get<MarketingOsComputerLimitsOverview>('/admin/computer-limits')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.loading.set(false);
          this.failure.set(null);
          this.show(data);
          this.clearAnswered();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Computers couldn’t be loaded.'));
          this.clearAnswered();
        },
      });
  }

  protected refresh(): void {
    this.stopFailure.set(null);
    this.load();
  }

  protected edit(field: keyof MarketingOsComputerLimitsForm, value: string): void {
    const form = this.form();
    if (!form || form[field] === value) return;
    this.form.set({ ...form, [field]: value });
    this.dirty.set(true);
    this.saved.set(false);
  }

  protected discard(): void {
    this.dirty.set(false);
    this.checked.set(false);
    this.saveFailure.set(null);
    const data = this.data();
    if (data) this.show(data);
  }

  protected save(): void {
    if (this.saving()) return;
    this.checked.set(true);
    const limits = this.parsed()?.limits;
    if (!limits) {
      afterNextRender(() => this.limitsForm()?.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
      return;
    }
    this.saving.set(true);
    this.saveFailure.set(null);
    this.stopFailure.set(null);
    this.saved.set(false);
    this.marketingOs
      .put<{ revision: number }>('/admin/computer-limits', { ...limits, revision: this.revision })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ revision }) => {
          this.saving.set(false);
          // The service accepted it, so later edits start from this version even before the refresh answers.
          this.revision = revision;
          this.data.update((data) => data && { ...data, limits: { ...data.limits, ...limits, revision } });
          this.dirty.set(false);
          this.checked.set(false);
          this.saved.set(true);
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.saveFailure.set(this.marketingOs.failure(error, 'The limits weren’t saved. Try again.'));
          this.load();
        },
      });
  }

  protected async askToStop(computer: MarketingOsAwakeComputer): Promise<void> {
    if (this.dialog) return;
    this.stopping.set(computer);
    this.stopFailure.set(null);
    this.dialog = this.modal.open<boolean>(this.stopDialog());
    const confirmed = await firstValueFrom(this.dialog.closed, { defaultValue: false });
    this.dialog = undefined;
    // The page may have lost access while the question was open.
    if (!confirmed || this.marketingOs.session()?.role !== 'admin') return;
    this.stopPending.update((ids) => new Set(ids).add(computer.id));
    this.marketingOs
      .post(`/admin/computer-limits/computers/${computer.id}/stop`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // The service accepted it, so say so even if the refresh fails.
          this.data.update((data) => data && { ...data, awake: data.awake.map((row) => (row.id === computer.id ? { ...row, stopping: true } : row)) });
          this.focusAwakeHeading();
          this.answered.add(computer.id);
          this.load();
        },
        error: (error: unknown) => {
          const failure = this.marketingOs.failure(error, 'The computer wasn’t asked to stop. Try again.');
          // It went to sleep while the question was open.
          this.stopFailure.set(failure.status === 404 ? { ...failure, message: `${computer.personId}’s computer is already asleep.` } : failure);
          this.answered.add(computer.id);
          this.load();
        },
      });
  }

  /** The Stop button goes away, so give its focus a place. Leaves a person alone who has moved on. */
  private focusAwakeHeading(): void {
    const heading = this.awakeHeading()?.nativeElement;
    const active = this.document.activeElement;
    if (!active || active === this.document.body || heading?.closest('section')?.contains(active)) heading?.focus();
  }

  private clearAnswered(): void {
    if (!this.answered.size) return;
    this.stopPending.update((ids) => new Set([...ids].filter((id) => !this.answered.has(id))));
    this.answered.clear();
  }

  private show(data: MarketingOsComputerLimitsOverview): void {
    const { revision } = data.limits;
    if (!this.dirty()) {
      this.form.set(marketingOsComputerLimitsForm(data.limits));
      this.newer.set('');
    } else if (revision !== this.revision) {
      // Keep what the person typed, and show what is saved now before they save over it.
      const now = marketingOsComputerLimitsForm(data.limits);
      const budget = data.limits.monthlyBudget === null ? 'no limit' : marketingOsUsd(data.limits.monthlyBudget);
      this.newer.set(
        `These are saved now. Awake limit: ${now.awake}. Monthly budget: ${budget}. Hours per person: ${now.personHours || 'no limit'}. Sleep after: ${now.idleMinutes} minutes. Warning at: ${now.warnPercent}%.`
      );
    }
    // The note above already says this, with the values.
    if (this.newer() && this.saveFailure()?.code === 'COMPUTER_LIMITS_CHANGED') this.saveFailure.set(null);
    this.revision = revision;
    this.data.set(data);
    this.updatedAt.set(Date.now());
  }
}
