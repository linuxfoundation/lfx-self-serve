// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { MenuComponent } from '@components/menu/menu.component';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { ORG_EVENTS_NOT_MEASURED_LABEL, ORG_EVENTS_NOT_MEASURED_TOOLTIP, ORG_EVENTS_PAGE_COPY, ORG_EVENTS_ROLL_UP_PAGE_COPY } from '@lfx-one/shared/constants';
import { resolveRegisterTarget } from '@lfx-one/shared/utils';
import type {
  OrgEvent,
  OrgEventRowVm,
  OrgEventsPageCopy,
  OrgEventsResponse,
  PageChangeEvent,
  SortChangeEvent,
  OrgEventCodeAction,
  OrgEventCodeCell,
} from '@lfx-one/shared/interfaces';
import { ORG_EVENT_CODE_ACTION_LABELS, ORG_EVENT_CODE_TONE_CLASSES } from '@lfx-one/shared/constants';
import { MenuItem } from 'primeng/api';

@Component({
  selector: 'lfx-org-events-table',
  imports: [MenuComponent, TableComponent, TagComponent, DecimalPipe],
  templateUrl: './org-events-table.component.html',
})
export class OrgEventsTableComponent {
  // All employee view: the registered/attended and speaker numbers are plain text; no attendee or speaker panel opens.
  protected readonly employeeView = inject(OrgLensViewModeService).isEmployeeView;
  // A figure the company is not measured on (a CDP company's submitted talks and sponsorship): stated, never a 0 or a "No".
  protected readonly notMeasuredLabel = ORG_EVENTS_NOT_MEASURED_LABEL;
  protected readonly notMeasuredTooltip = ORG_EVENTS_NOT_MEASURED_TOOLTIP;
  protected readonly notMeasuredDash = '—';

  public readonly eventsResponse = input.required<OrgEventsResponse>();
  public readonly loading = input<boolean>(false);
  public readonly loadFailed = input<boolean>(false);
  public readonly sortField = input<string>('EVENT_START_DATE');
  public readonly sortOrder = input<'ASC' | 'DESC'>('ASC');
  // Past tab (LFXV2-1900) drops the Action column; upcoming keeps it.
  public readonly showAction = input<boolean>(true);
  public readonly rollUp = input<boolean>(false);
  // The page's own copy (a CDP company's), when it is not the single-company or roll-up one.
  public readonly pageCopy = input<OrgEventsPageCopy | null>(null);
  // What the Event Attendees number counts and who it is credited to (the shared caption phrases), as the column's tooltip.
  public readonly attendeesCaption = input<string>('');
  public readonly emptyStateTitle = input<string>('No upcoming events');
  public readonly emptyStateSubtitle = input<string>(ORG_EVENTS_PAGE_COPY.upcomingEmpty);
  public readonly emptyStateIcon = input<string>('fa-light fa-calendar-plus');

  /** Code cells (#7832) by event ID; when null, the column shows only for past rows that have shared counts. */
  public readonly codeCells = input<ReadonlyMap<string, OrgEventCodeCell> | null>(null);
  /** Events the viewer can share, by ID. */
  public readonly shareEventIds = input<ReadonlySet<string>>(new Set<string>());
  /** People each event was shared with without a code. */
  public readonly sharedCounts = input<ReadonlyMap<string, number>>(new Map<string, number>());

  public readonly shareClick = output<OrgEvent>();
  public readonly sharedClick = output<OrgEvent>();
  public readonly codeMenuOpen = output<OrgEvent>();
  public readonly codeAction = output<{ event: OrgEvent; action: OrgEventCodeAction }>();
  public readonly pageChange = output<PageChangeEvent>();
  public readonly sortChange = output<SortChangeEvent>();
  public readonly attendeesClick = output<OrgEvent>();
  public readonly speakersClick = output<OrgEvent>();
  public readonly retry = output<void>();

  protected readonly rppOptions = computed<number[] | undefined>(() => (this.eventsResponse().total > 10 ? [10, 25, 50] : undefined));

  protected readonly copy = computed(() => this.pageCopy() ?? (this.rollUp() ? ORG_EVENTS_ROLL_UP_PAGE_COPY : ORG_EVENTS_PAGE_COPY));

  // A past row has no Action column, so what it was shared with is read here (#7866), with or without codes.
  protected readonly showCodeColumn = computed<boolean>(
    () => !!this.codeCells() || (!this.showAction() && this.rows().some((row) => !!this.sharedCounts().get(row.eventId)))
  );

  protected readonly columnCount = computed<number>(() => 7 + (this.showAction() ? 1 : 0) + (this.rollUp() ? 1 : 0) + (this.showCodeColumn() ? 1 : 0));
  protected readonly menuItems = signal<MenuItem[]>([]);
  protected readonly codeToneClasses = ORG_EVENT_CODE_TONE_CLASSES;

  /**
   * Whether to name the goal in the column header. Driven by the data, not by a role input: the
   * server omits `eventRegistrationsGoal` entirely for an external admin (#4432), so its presence
   * on any row is exactly the signal that this viewer is allowed to see it. Keeps the component
   * free of any notion of staff, and keeps the header honest when every goal happens to be null.
   */
  protected readonly showGoal = computed<boolean>(() =>
    this.rows().some((row) => row.eventRegistrationsGoal !== null && row.eventRegistrationsGoal !== undefined)
  );

  // Pre-bake the formatted date range per row so the template reads a property instead of calling a method each CD cycle.
  protected readonly rows = computed<OrgEventRowVm[]>(() =>
    this.eventsResponse().data.map((event) => ({
      ...event,
      dateRange: this.formatDateRange(event.eventStartDate, event.eventEndDate),
      rowKey: event.organization ? `${event.eventId}-${event.organization.accountId}` : event.eventId,
    }))
  );

  // Register destination per row, computed once so the template reads a value instead of calling a method each CD cycle.
  protected readonly registerTargets = computed(
    () => new Map(this.rows().map((row) => [row.rowKey, resolveRegisterTarget(row.registration, row.eventRegistrationUrl)]))
  );

  protected readonly sortAriaMap = computed<Record<string, string>>(() => {
    const field = this.sortField();
    const order = this.sortOrder();
    const forField = (f: string): string => {
      if (field !== f) return 'none';
      return order === 'ASC' ? 'ascending' : 'descending';
    };
    return {
      EVENT_NAME: forField('EVENT_NAME'),
      EVENT_START_DATE: forField('EVENT_START_DATE'),
      EVENT_CITY: forField('EVENT_CITY'),
    };
  });

  protected readonly sortIcons = computed(() => {
    const field = this.sortField();
    const order = this.sortOrder();
    const getIcon = (f: string): string => {
      if (field !== f) return 'fa-light fa-sort text-gray-300';
      return order === 'ASC' ? 'fa-solid fa-caret-up text-blue-500' : 'fa-solid fa-caret-down text-blue-500';
    };
    return {
      EVENT_NAME: getIcon('EVENT_NAME'),
      EVENT_START_DATE: getIcon('EVENT_START_DATE'),
      EVENT_CITY: getIcon('EVENT_CITY'),
    };
  });

  /** The items are built as the menu opens, for the row it opens on. */
  protected openCodeMenu(menu: MenuComponent, trigger: Event, event: OrgEvent): void {
    const cell = this.codeCells()?.get(event.eventId);
    this.menuItems.set(
      (cell?.actions ?? []).map((action) => ({
        label: action === 'show' && cell?.revealed ? 'Hide code' : ORG_EVENT_CODE_ACTION_LABELS[action],
        command: () => this.codeAction.emit({ event, action }),
      }))
    );
    this.codeMenuOpen.emit(event);
    menu.toggle(trigger);
  }

  protected selectAll(focus: FocusEvent): void {
    (focus.target as HTMLInputElement).select();
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    this.pageChange.emit({ offset: event.first, pageSize: event.rows });
  }

  protected onHeaderClick(field: string): void {
    this.sortChange.emit({ field });
  }

  private formatDateRange(start: string | null, end: string | null): string {
    if (!start) return '—';
    const startDate = new Date(start);
    const singleFormat = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    if (!end) return singleFormat;
    const endDate = new Date(end);
    if (startDate.toISOString().slice(0, 10) === endDate.toISOString().slice(0, 10)) return singleFormat;
    const sameMonthYear = startDate.getUTCMonth() === endDate.getUTCMonth() && startDate.getUTCFullYear() === endDate.getUTCFullYear();
    if (sameMonthYear) {
      const month = startDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      return `${month} ${startDate.getUTCDate()} – ${endDate.getUTCDate()}, ${startDate.getUTCFullYear()}`;
    }
    const startStr = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const endStr = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    return `${startStr} – ${endStr}`;
  }
}
