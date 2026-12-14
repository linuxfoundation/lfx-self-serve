// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, PLATFORM_ID, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import {
  MENTORSHIP_ACTIVITY_ACTION_FILTERS,
  MENTORSHIP_ACTIVITY_ALL_ACTIONS,
  MENTORSHIP_ACTIVITY_CLOCK_TICK_MS,
  MENTORSHIP_ACTIVITY_COPY,
  MENTORSHIP_ACTIVITY_DATE_PRESETS,
  MENTORSHIP_ACTIVITY_ROWS_PER_REVEAL,
} from '@lfx-one/shared/constants';
import { MentorshipActivityDatePreset, MentorshipActivityDayView, MentorshipActivityLoad, MentorshipActivityQuery } from '@lfx-one/shared/interfaces';
import {
  getMentorshipActivityActionFilterLabel,
  getMentorshipActivityDateRange,
  isMentorshipActivityActionFilter,
  toMentorshipActivityDayViews,
} from '@lfx-one/shared/utils';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { UiOptionGroupComponent } from '@shared/uikit/select/option-group.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectValueDirective } from '@shared/uikit/select/select-value.directive';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, interval, map, of, startWith, switchMap } from 'rxjs';

/**
 * Activity tab (lfx-mentorship#503): who changed the program, its terms and its mentors and Program Admins, newest first,
 * grouped by day, one card per change (approved design, 2026-12-14). The action and date filters are applied on the
 * server; each change reads again. The tab shows 100 rows at a time from the list it loaded. An edit's changes start
 * collapsed. Every value is admin-typed text and is rendered as text only.
 */
@Component({
  selector: 'lfx-mentorship-activity-tab',
  imports: [
    AvatarComponent,
    ButtonComponent,
    CalendarComponent,
    EmptyStateComponent,
    UiSelectComponent,
    UiSelectValueDirective,
    UiOptionGroupComponent,
    UiOptionComponent,
    UiSkeletonComponent,
  ],
  templateUrl: './activity-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityTabComponent {
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  public readonly programId = input.required<string>();

  protected readonly copy = MENTORSHIP_ACTIVITY_COPY;
  protected readonly actionFilters = MENTORSHIP_ACTIVITY_ACTION_FILTERS;
  protected readonly datePresets = MENTORSHIP_ACTIVITY_DATE_PRESETS;
  protected readonly allActions = MENTORSHIP_ACTIVITY_ALL_ACTIONS;
  protected readonly action = signal<string>(MENTORSHIP_ACTIVITY_ALL_ACTIONS);
  protected readonly datePreset = signal<MentorshipActivityDatePreset>('all');
  /** The custom range's From and To days, picked with the LFX calendar. */
  protected readonly customRange = new FormGroup({
    from: new FormControl<Date | null>(null),
    to: new FormControl<Date | null>(null),
  });
  protected readonly load = signal<MentorshipActivityLoad>({ status: 'loading' });
  protected readonly visibleCount = signal(MENTORSHIP_ACTIVITY_ROWS_PER_REVEAL);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly fullText = signal<ReadonlySet<string>>(new Set());
  private readonly reloadCount = signal(0);
  /** The time the labels are relative to, ticking in the browser so "Today" and "5 minutes ago" stay true. */
  private readonly now = signal(new Date());
  private readonly customRangeValue = toSignal(this.customRange.valueChanges, { initialValue: this.customRange.value });

  /** The picked action with its group, "Term · Deleted", since several groups share a label. */
  protected readonly actionLabel = computed(() => getMentorshipActivityActionFilterLabel(this.action()));
  /** The filters as the route takes them; the date range in the viewer's own time zone. */
  protected readonly query: Signal<MentorshipActivityQuery> = this.initQuery();
  /** A filter is in effect only when it is sent: Custom range with no day picked filters nothing. */
  protected readonly actionFiltered = computed(() => this.query().action !== undefined);
  protected readonly dateFiltered = computed(() => this.query().from !== undefined || this.query().to !== undefined);
  protected readonly filtered = computed(() => this.actionFiltered() || this.dateFiltered());
  protected readonly days: Signal<MentorshipActivityDayView[]> = this.initDays();
  protected readonly truncated = computed(() => {
    const load = this.load();
    return load.status === 'loaded' && load.truncated;
  });
  protected readonly hasMore = computed(() => {
    const load = this.load();
    return load.status === 'loaded' && load.rows.length > this.visibleCount();
  });

  public constructor() {
    this.initReads();
    this.initClock();
  }

  protected onActionChange(value: string | null): void {
    this.action.set(value ?? MENTORSHIP_ACTIVITY_ALL_ACTIONS);
  }

  protected onDatePresetChange(value: string | null): void {
    const preset = this.datePresets.find((option) => option.value === value)?.value ?? 'all';
    this.datePreset.set(preset);
  }

  protected onClearFilters(): void {
    this.action.set(MENTORSHIP_ACTIVITY_ALL_ACTIONS);
    this.datePreset.set('all');
    this.customRange.reset();
  }

  protected onRetry(): void {
    this.reloadCount.update((count) => count + 1);
  }

  protected onLoadMore(): void {
    this.visibleCount.update((count) => count + MENTORSHIP_ACTIVITY_ROWS_PER_REVEAL);
  }

  protected onToggleChanges(id: string): void {
    this.expanded.update((ids) => this.toggled(ids, id));
  }

  protected onToggleFullText(id: string): void {
    this.fullText.update((ids) => this.toggled(ids, id));
  }

  private initDays(): Signal<MentorshipActivityDayView[]> {
    return computed(() => {
      const load = this.load();
      return load.status === 'loaded' ? toMentorshipActivityDayViews(load.rows.slice(0, this.visibleCount()), this.now()) : [];
    });
  }

  /** Reads the activity for the program and filters, again on Retry; a read still in flight is dropped. */
  private initReads(): void {
    const request = computed(() => ({ programId: this.programId(), query: this.query(), reload: this.reloadCount() }));
    toObservable(request)
      .pipe(
        switchMap(({ programId, query }) =>
          this.mentorshipAdminService.getProgramActivity(programId, query).pipe(
            map((response): MentorshipActivityLoad => ({ status: 'loaded', rows: response.data, truncated: response.truncated === true })),
            catchError(() => of<MentorshipActivityLoad>({ status: 'error' })),
            startWith<MentorshipActivityLoad>({ status: 'loading' })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((load) => {
        this.load.set(load);
        if (load.status === 'loading') {
          this.visibleCount.set(MENTORSHIP_ACTIVITY_ROWS_PER_REVEAL);
          this.expanded.set(new Set());
          this.fullText.set(new Set());
        }
      });
  }

  private initQuery(): Signal<MentorshipActivityQuery> {
    return computed(() => {
      const action = this.action();
      const custom = this.customRangeValue();
      const range = getMentorshipActivityDateRange(this.datePreset(), { from: custom.from ?? null, to: custom.to ?? null });
      return { ...(isMentorshipActivityActionFilter(action) ? { action } : {}), ...range };
    });
  }

  /** Moves `now` on every minute in the browser, until the tab is destroyed; never on the server. */
  private initClock(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    interval(MENTORSHIP_ACTIVITY_CLOCK_TICK_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.now.set(new Date()));
  }

  private toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }
}
