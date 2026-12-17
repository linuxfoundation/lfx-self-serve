// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { Component, computed, signal, Signal } from '@angular/core';
import { CONTRIBUTIONS_DEFAULT_PAGE_SIZE, CONTRIBUTIONS_PAGE_SIZE_OPTIONS } from '@lfx-one/shared/constants';
import type { CdpCompanyContributionRow } from '@lfx-one/shared/interfaces';
import { CardComponent } from '@components/card/card.component';
import { TableComponent } from '@components/table/table.component';
import { formatLongDateUtc } from '@shared/utils/date-format.util';

import { contributionSourceBadge } from '../../org/org-contributions/org-contributions.util';
import { CdpCompanySectionFrameComponent } from '../components/cdp-company-section-frame/cdp-company-section-frame.component';
import { CdpCompanySectionLoader } from '../cdp-company-section.loader';

/** The columns a reader can sort by, as on the account Repositories table. */
export type CdpContributionsSortField = 'codeActivities' | 'firstActivityDate' | 'lastActivityDate';

/** One table row: the wire row with its source badge and preformatted dates. A date the warehouse has none for reads as unavailable, never as a date. */
interface CdpContributionRowVm extends CdpCompanyContributionRow {
  sourceLabel: string | null;
  sourceIconClass: string | null;
  firstActivityLabel: string;
  lastActivityLabel: string;
}

/**
 * CDP Code Contributions: code activity per repository, LF and non-LF projects, over the last 2 years, counts only. The
 * columns are the account Repositories table's: Project, Repository, Source, Code contributions, First contribution
 * (the company's first activity in the repository, over all time) and Last contribution.
 */
@Component({
  selector: 'lfx-cdp-company-contributions',
  imports: [CdpCompanySectionFrameComponent, CardComponent, TableComponent, DecimalPipe],
  templateUrl: './cdp-company-contributions.component.html',
})
export class CdpCompanyContributionsComponent {
  protected readonly section = new CdpCompanySectionLoader('contributions');

  protected readonly pageSize = CONTRIBUTIONS_DEFAULT_PAGE_SIZE;
  protected readonly pageSizeOptions = [...CONTRIBUTIONS_PAGE_SIZE_OPTIONS];

  protected readonly sortField = signal<CdpContributionsSortField>('codeActivities');
  /** 1 ascending, -1 descending. */
  protected readonly sortDir = signal<1 | -1>(-1);
  /** The first row of the page shown; back to 0 whenever the sort changes. */
  protected readonly first = signal(0);

  protected readonly rows: Signal<CdpContributionRowVm[]> = computed(() => {
    const rows = (this.section.data()?.rows ?? []).map(toRowVm);
    const field = this.sortField();
    const dir = this.sortDir();
    return rows.sort((a, b) => compareRows(a, b, field, dir));
  });

  protected readonly ariaSort: Signal<Record<CdpContributionsSortField, 'ascending' | 'descending' | 'none'>> = computed(() => {
    const active = this.sortField();
    const dir = this.sortDir() === 1 ? 'ascending' : 'descending';
    return { codeActivities: 'none', firstActivityDate: 'none', lastActivityDate: 'none', [active]: dir };
  });

  protected readonly sortIcon: Signal<Record<CdpContributionsSortField, string>> = computed(() => {
    const active = this.sortField();
    const icon = this.sortDir() === 1 ? 'fa-light fa-arrow-up' : 'fa-light fa-arrow-down';
    return {
      codeActivities: 'fa-light fa-arrow-up-arrow-down',
      firstActivityDate: 'fa-light fa-arrow-up-arrow-down',
      lastActivityDate: 'fa-light fa-arrow-up-arrow-down',
      [active]: icon,
    };
  });

  protected onSort(field: CdpContributionsSortField): void {
    if (this.sortField() === field) {
      this.sortDir.update((dir) => (dir === 1 ? -1 : 1));
    } else {
      this.sortField.set(field);
      this.sortDir.set(-1);
    }
    this.first.set(0);
  }

  protected onPage(event: { first?: number | null }): void {
    this.first.set(event.first ?? 0);
  }
}

function toRowVm(row: CdpCompanyContributionRow): CdpContributionRowVm {
  const badge = contributionSourceBadge(row.source);
  return {
    ...row,
    sourceLabel: badge?.label ?? null,
    sourceIconClass: badge?.iconClass ?? null,
    firstActivityLabel: row.firstActivityDate ? formatLongDateUtc(row.firstActivityDate) : '—',
    lastActivityLabel: row.lastActivityDate ? formatLongDateUtc(row.lastActivityDate) : '—',
  };
}

/** Sorts by the field in the direction; a missing date is last in either direction, and ties keep a stable order. */
function compareRows(a: CdpContributionRowVm, b: CdpContributionRowVm, field: CdpContributionsSortField, dir: 1 | -1): number {
  const left = a[field];
  const right = b[field];
  if (left !== right) {
    if (left === null) return 1;
    if (right === null) return -1;
    return (left < right ? -1 : 1) * dir;
  }
  return (a.repositoryPath ?? '').localeCompare(b.repositoryPath ?? '') || a.projectName.localeCompare(b.projectName);
}
