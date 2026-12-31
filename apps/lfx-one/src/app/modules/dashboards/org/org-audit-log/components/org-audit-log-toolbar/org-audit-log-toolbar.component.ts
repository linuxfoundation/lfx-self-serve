// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, linkedSignal, Signal, viewChild } from '@angular/core';
import { outputFromObservable, toObservable } from '@angular/core/rxjs-interop';
import {
  ORG_AUDIT_LOG_ALL_TYPES_LABEL,
  ORG_AUDIT_LOG_COMING_SOON_REASON,
  ORG_AUDIT_LOG_COMING_SOON_TYPES,
  ORG_AUDIT_LOG_DATE_RANGE_LABELS,
  ORG_AUDIT_LOG_DATE_RANGES,
  ORG_AUDIT_LOG_GROUP_TYPE_DISPLAY,
  ORG_AUDIT_LOG_GROUP_TYPES,
  ORG_AUDIT_LOG_HIGH_IMPACT_LABEL,
  ORG_AUDIT_LOG_PERFORMED_BY_ANYONE,
  ORG_AUDIT_LOG_PERFORMED_BY_OPTIONS,
  ORG_AUDIT_LOG_PRESET_DATE_RANGES,
  ORG_AUDIT_LOG_QUERY_PARAMS,
  ORG_AUDIT_LOG_SEARCH_DEBOUNCE_MS,
  ORG_AUDIT_LOG_SEARCH_MAX_LENGTH,
  ORG_AUDIT_LOG_SOME_TYPES_LABEL,
} from '@lfx-one/shared/constants';
import type { OrgAuditLogDateRange, OrgAuditLogFilterOption, OrgAuditLogFilterPatch, OrgAuditLogQuery } from '@lfx-one/shared/interfaces';
import {
  formatOrgAuditLogDay,
  orgAuditLogClearedFilterParams,
  orgAuditLogDateRange,
  orgAuditLogDateRangeParams,
  orgAuditLogDateToDay,
  orgAuditLogDateWindowParams,
  orgAuditLogDayToDate,
} from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCalendarComponent } from '@shared/uikit/calendar/calendar.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { debounceTime, filter, map, merge, Observable, Subject, tap } from 'rxjs';

@Component({
  selector: 'lfx-org-audit-log-toolbar',
  imports: [UiSearchInputComponent, UiSelectComponent, UiMultiSelectComponent, UiOptionComponent, UiButtonComponent, UiCalendarComponent, UiChipComponent],
  templateUrl: './org-audit-log-toolbar.component.html',
  host: { class: 'block w-full min-w-0' },
})
export class OrgAuditLogToolbarComponent {
  private readonly changes$ = new Subject<OrgAuditLogFilterPatch>();
  private readonly searchInput = viewChild.required(UiSearchInputComponent);
  private readonly sentSearches: string[] = [];
  private readonly sentWindows: string[] = [];

  public readonly query = input.required<OrgAuditLogQuery>();
  public readonly today = input.required<Date>();
  public readonly filtersActive = input<boolean>(false);

  private readonly appliedSearch: Signal<string> = computed(() => this.query().search);
  private readonly dateWindowKey: Signal<string> = computed(() => `${this.query().from}|${this.query().to}`);
  protected readonly searchText = linkedSignal<string, string>({
    source: this.appliedSearch,
    computation: (applied, previous) => this.followAppliedSearch(applied, previous?.value),
  });
  private readonly customWindow = linkedSignal<string, string | null>({
    source: this.dateWindowKey,
    computation: (key, previous) => (previous?.value != null && this.isOwnEcho(this.sentWindows, key) ? previous.value : null),
  });

  protected readonly searchMaxLength = ORG_AUDIT_LOG_SEARCH_MAX_LENGTH;
  protected readonly comingSoonReason = ORG_AUDIT_LOG_COMING_SOON_REASON;
  protected readonly highImpactLabel = ORG_AUDIT_LOG_HIGH_IMPACT_LABEL;
  protected readonly dateRangeOptions: OrgAuditLogFilterOption[] = ORG_AUDIT_LOG_DATE_RANGES.map((range) => ({
    value: range,
    label: ORG_AUDIT_LOG_DATE_RANGE_LABELS[range],
  }));
  protected readonly performedByOptions: OrgAuditLogFilterOption[] = ORG_AUDIT_LOG_PERFORMED_BY_OPTIONS.map((option) => ({ ...option }));
  protected readonly typeOptions: OrgAuditLogFilterOption[] = ORG_AUDIT_LOG_GROUP_TYPES.map((type) => ({
    value: type,
    ...ORG_AUDIT_LOG_GROUP_TYPE_DISPLAY[type],
  }));
  protected readonly comingSoonTypes: OrgAuditLogFilterOption[] = ORG_AUDIT_LOG_COMING_SOON_TYPES.map((type) => ({ ...type }));

  protected readonly todayDay: Signal<string> = computed(() => this.today().toISOString().slice(0, 10));
  protected readonly dateRange: Signal<OrgAuditLogDateRange> = computed(() =>
    this.customWindow() !== null ? 'custom' : orgAuditLogDateRange({ from: this.query().from, to: this.query().to }, this.today())
  );
  private readonly shownFrom: Signal<string> = computed(() => (this.customWindow() ?? this.dateWindowKey()).split('|')[0]);
  private readonly shownTo: Signal<string> = computed(() => (this.customWindow() ?? this.dateWindowKey()).split('|')[1]);
  protected readonly fromDate: Signal<Date | null> = computed(() => orgAuditLogDayToDate(this.shownFrom()));
  protected readonly toDate: Signal<Date | null> = computed(() => orgAuditLogDayToDate(this.shownTo()));
  protected readonly fromLabel: Signal<string> = computed(() => `From ${formatOrgAuditLogDay(this.shownFrom())}`);
  protected readonly toLabel: Signal<string> = computed(() => `To ${formatOrgAuditLogDay(this.shownTo())}`);
  protected readonly isFromDisabled: Signal<(date: Date) => boolean> = this.initIsFromDisabled();
  protected readonly isToDisabled: Signal<(date: Date) => boolean> = this.initIsToDisabled();
  protected readonly performedBy: Signal<string> = computed(() => this.query().performedBy ?? ORG_AUDIT_LOG_PERFORMED_BY_ANYONE);
  protected readonly types: Signal<string[]> = computed(() => [...this.query().types]);
  protected readonly typeLabel: Signal<string> = computed(() =>
    this.query().types.length > 0 ? ORG_AUDIT_LOG_SOME_TYPES_LABEL : ORG_AUDIT_LOG_ALL_TYPES_LABEL
  );

  public readonly filterChange = outputFromObservable(merge(this.changes$, this.initSearchChanges()));

  /** Drops what only the toolbar holds, typed text not yet in the URL and a Custom choice, for a reset the page writes itself. */
  public resetLocalState(): void {
    this.sentSearches.length = 0;
    this.sentWindows.length = 0;
    this.customWindow.set(null);
    this.searchText.set('');
  }

  protected onDateRange(value: string | null): void {
    if (value === 'custom') {
      this.customWindow.set(this.dateWindowKey());
      return;
    }
    const preset = ORG_AUDIT_LOG_PRESET_DATE_RANGES.find((range) => range === value);
    if (!preset) return;
    this.customWindow.set(null);
    this.sentWindows.length = 0;
    this.changes$.next(orgAuditLogDateRangeParams(preset, this.today()));
  }

  protected onFromDate(date: Date | null): void {
    if (date) this.pickWindow(orgAuditLogDateToDay(date), this.shownTo());
  }

  protected onToDate(date: Date | null): void {
    if (date) this.pickWindow(this.shownFrom(), orgAuditLogDateToDay(date));
  }

  protected onPerformedBy(value: string | null): void {
    const next = !value || value === ORG_AUDIT_LOG_PERFORMED_BY_ANYONE ? null : value;
    if (next === this.query().performedBy) return;
    this.changes$.next({ [ORG_AUDIT_LOG_QUERY_PARAMS.performedBy]: next });
  }

  protected onTypes(values: string[]): void {
    const picked = ORG_AUDIT_LOG_GROUP_TYPES.filter((type) => values.includes(type));
    this.changes$.next({ [ORG_AUDIT_LOG_QUERY_PARAMS.types]: picked.length > 0 ? picked.join(',') : null });
  }

  protected removeHighImpact(): void {
    this.changes$.next({ [ORG_AUDIT_LOG_QUERY_PARAMS.highImpact]: null });
    this.searchInput().focus();
  }

  protected clearFilters(): void {
    this.resetLocalState();
    this.changes$.next(orgAuditLogClearedFilterParams());
    this.searchInput().focus();
  }

  private pickWindow(from: string, to: string): void {
    if (from > to) return;
    const key = `${from}|${to}`;
    this.customWindow.set(key);
    if (key === this.dateWindowKey()) return;
    this.sentWindows.push(key);
    this.changes$.next(orgAuditLogDateWindowParams({ from, to }, this.today()));
  }

  private followAppliedSearch(applied: string, draft: string | undefined): string {
    const ownEcho = this.isOwnEcho(this.sentSearches, applied);
    return draft !== undefined && (ownEcho || draft.trim() === applied) ? draft : applied;
  }

  private isOwnEcho(sent: string[], value: string): boolean {
    const index = sent.indexOf(value);
    sent.splice(0, index === -1 ? sent.length : index + 1);
    return index !== -1;
  }

  private initSearchChanges(): Observable<OrgAuditLogFilterPatch> {
    return toObservable(this.searchText).pipe(
      debounceTime(ORG_AUDIT_LOG_SEARCH_DEBOUNCE_MS),
      map((text) => text.trim()),
      filter((text) => text !== (this.sentSearches.at(-1) ?? this.query().search)),
      tap((text) => this.sentSearches.push(text)),
      map((text): OrgAuditLogFilterPatch => ({ [ORG_AUDIT_LOG_QUERY_PARAMS.search]: text || null }))
    );
  }

  private initIsFromDisabled(): Signal<(date: Date) => boolean> {
    return computed(() => {
      const to = this.shownTo();
      return (date: Date) => orgAuditLogDateToDay(date) > to;
    });
  }

  private initIsToDisabled(): Signal<(date: Date) => boolean> {
    return computed(() => {
      const from = this.shownFrom();
      const today = this.todayDay();
      return (date: Date) => {
        const day = orgAuditLogDateToDay(date);
        return day < from || day > today;
      };
    });
  }
}
