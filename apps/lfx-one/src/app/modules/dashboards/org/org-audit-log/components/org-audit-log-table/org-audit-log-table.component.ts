// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, input, output, PLATFORM_ID, Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ORG_AUDIT_LOG_GROUP_ROUTE, ORG_AUDIT_LOG_PAGE_SIZES, ORG_AUDIT_LOG_SORT_FIELDS } from '@lfx-one/shared/constants';
import type {
  OrgAuditLogEntry,
  OrgAuditLogGroupType,
  OrgAuditLogPageRange,
  OrgAuditLogPageSize,
  OrgAuditLogSortChange,
  OrgAuditLogSortDirection,
  OrgAuditLogSortField,
  OrgAuditLogTableRow,
  UiTableColumn,
  UiTableSort,
} from '@lfx-one/shared/interfaces';
import { buildOrgAuditLogRow, formatOrgAuditLogTime, getUserTimezone, orgAuditLogPageRange } from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';

import { OrgAuditLogTableRowPipe } from './org-audit-log-table-row.pipe';

@Component({
  selector: 'lfx-org-audit-log-table',
  imports: [
    RouterLink,
    UiTableComponent,
    UiTableCellDirective,
    UiBadgeComponent,
    UiButtonComponent,
    UiSelectComponent,
    UiOptionComponent,
    OrgAuditLogTableRowPipe,
  ],
  templateUrl: './org-audit-log-table.component.html',
})
export class OrgAuditLogTableComponent {
  private readonly platformId = inject(PLATFORM_ID);

  public readonly entries = input.required<OrgAuditLogEntry[]>();
  public readonly total = input.required<number>();
  public readonly page = input<number>(1);
  public readonly pageSize = input<OrgAuditLogPageSize>(50);
  public readonly shownPage = input<number | null>(null);
  public readonly shownPageSize = input<OrgAuditLogPageSize | null>(null);
  public readonly sort = input<OrgAuditLogSortField>('date');
  public readonly direction = input<OrgAuditLogSortDirection>('desc');
  public readonly refreshing = input<boolean>(false);

  public readonly sortChange = output<OrgAuditLogSortChange>();
  public readonly pageChange = output<number>();
  public readonly pageSizeChange = output<OrgAuditLogPageSize>();

  protected readonly groupRoute = ORG_AUDIT_LOG_GROUP_ROUTE;
  protected readonly typeTileClasses: Record<OrgAuditLogGroupType, string> = {
    board: 'bg-violet-500 text-white',
    committee: 'bg-blue-500 text-white',
  };
  protected readonly pageSizes = ORG_AUDIT_LOG_PAGE_SIZES.map((size) => String(size));
  protected readonly columns: UiTableColumn[] = [
    { key: 'date', header: 'Date', sortable: true, minWidth: '130px' },
    { key: 'change', header: 'Change', sortable: true, minWidth: '240px' },
    { key: 'type', header: 'Type', sortable: true, minWidth: '140px' },
    { key: 'valueChanges', header: 'Before → After', minWidth: '200px' },
    { key: 'performedBy', header: 'Performed by', sortable: true, minWidth: '180px' },
  ];
  protected readonly timeZone = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';

  protected readonly rows: Signal<OrgAuditLogTableRow[]> = this.initRows();
  protected readonly tableSort: Signal<UiTableSort> = computed(() => ({ key: this.sort(), direction: this.direction() }));
  protected readonly range: Signal<OrgAuditLogPageRange> = computed(() =>
    orgAuditLogPageRange(this.shownPage() ?? this.page(), this.shownPageSize() ?? this.pageSize(), this.total())
  );
  protected readonly navigation: Signal<OrgAuditLogPageRange> = computed(() => orgAuditLogPageRange(this.page(), this.pageSize(), this.total()));
  protected readonly pageSizeValue: Signal<string> = computed(() => String(this.pageSize()));

  protected onSort(sort: UiTableSort | null): void {
    const field = ORG_AUDIT_LOG_SORT_FIELDS.find((candidate) => candidate === sort?.key);
    if (!sort || !field) return;
    this.sortChange.emit({ sort: field, direction: sort.direction });
  }

  protected onPageSize(value: string | null): void {
    const size = ORG_AUDIT_LOG_PAGE_SIZES.find((candidate) => String(candidate) === value);
    if (size !== undefined && size !== this.pageSize()) this.pageSizeChange.emit(size);
  }

  protected step(delta: number): void {
    const navigation = this.navigation();
    if ((delta < 0 && !navigation.hasPrevious) || (delta > 0 && !navigation.hasNext)) return;
    this.pageChange.emit(this.page() + delta);
  }

  private initRows(): Signal<OrgAuditLogTableRow[]> {
    return computed(() =>
      this.entries().map((entry): OrgAuditLogTableRow => ({ ...buildOrgAuditLogRow(entry), ...formatOrgAuditLogTime(entry.occurredAt, this.timeZone) }))
    );
  }
}
