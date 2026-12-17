// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ORG_COMMITS_DEFINITION } from '@lfx-one/shared/constants';
import type { OrgLensProjectPanelRow, OrgLensTilePanelData, ProjectInfluenceBucket } from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';

import { matchesSearch, pageOf, PROJECTS_PANEL_PAGE_SIZE, toProjectPanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelChip, TilePanelShellComponent } from './tile-panel-shell.component';

type ProjectSort = 'commits' | 'contributors' | 'name';

const INFLUENCE_DOT: Record<ProjectInfluenceBucket, string> = {
  Leading: 'bg-emerald-700',
  Contributing: 'bg-blue-500',
  Participating: 'bg-amber-500',
  Silent: 'bg-gray-400',
};

/** The Projects tile's panel: every project the tile counts, from the rows the page already loaded, paged at 50. */
@Component({
  selector: 'lfx-projects-panel',
  imports: [DecimalPipe, RouterLink, TilePanelShellComponent, UiEmptyStateComponent, UiPaginationComponent, UiSearchInputComponent],
  templateUrl: './projects-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsPanelComponent {
  private readonly dialogRef = inject(DialogRef, { optional: true });
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly search = signal('');
  protected readonly sort = signal<ProjectSort>('commits');
  protected readonly influenceFilter = signal<ProjectInfluenceBucket | null>(null);
  protected readonly page = signal(0);

  protected readonly pageSize = PROJECTS_PANEL_PAGE_SIZE;
  protected readonly dot = INFLUENCE_DOT;
  protected readonly allRows: OrgLensProjectPanelRow[] = toProjectPanelRows(this.data.rows);
  protected readonly total: number = this.data.strip.projects.total;
  protected readonly chips: TilePanelChip[] = this.initChips();
  protected readonly filtered: Signal<OrgLensProjectPanelRow[]> = computed(() => this.initFiltered());
  protected readonly pageRows: Signal<OrgLensProjectPanelRow[]> = computed(() => pageOf(this.filtered(), this.page()));

  protected readonly commitsDefinition = ORG_COMMITS_DEFINITION;
  protected readonly definition = 'Projects the company contributes to or participates in, by influence. Commits are for the last 12 months.';

  protected setSearch(value: string): void {
    this.search.set(value);
    this.page.set(0);
  }

  protected toggleInfluence(label: string): void {
    this.influenceFilter.update((current) => (current === label ? null : (label as ProjectInfluenceBucket)));
    this.page.set(0);
  }

  protected setSort(sort: ProjectSort): void {
    this.sort.set(sort);
    this.page.set(0);
  }

  protected projectLink(row: OrgLensProjectPanelRow): string[] | null {
    const base = this.data.projectLinkBase;
    return base && row.isLfProject ? [...base, row.projectSlug || row.projectId] : null;
  }

  protected closeForNavigation(): void {
    this.dialogRef?.close();
  }

  private initChips(): TilePanelChip[] {
    const p = this.data.strip.projects;
    return [
      { label: 'Leading', count: p.leading },
      { label: 'Contributing', count: p.contributing },
      { label: 'Participating', count: p.participating },
      { label: 'Silent', count: p.silent },
    ].filter((c) => c.count > 0);
  }

  private initFiltered(): OrgLensProjectPanelRow[] {
    const term = this.search();
    const influence = this.influenceFilter();
    const rows = this.allRows.filter((r) => (!influence || r.influence === influence) && matchesSearch(term, r.projectName, r.foundationName));
    switch (this.sort()) {
      case 'name':
        return [...rows].sort((a, b) => a.projectName.localeCompare(b.projectName, 'en-US'));
      case 'contributors':
        return [...rows].sort((a, b) => b.contributors - a.contributors);
      default:
        return [...rows].sort((a, b) => b.commits - a.commits);
    }
  }
}
