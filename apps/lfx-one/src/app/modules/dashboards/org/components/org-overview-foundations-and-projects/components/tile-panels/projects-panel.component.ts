// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ORG_COMMITS_DEFINITION, ORG_LENS_INFLUENCE_DOT_CLASS, ORG_LENS_PROJECTS_PANEL_PAGE_SIZE } from '@lfx-one/shared/constants';
import type {
  OrgLensProjectPanelRow,
  OrgLensProjectsPanelSort,
  OrgLensTilePanelChip,
  OrgLensTilePanelData,
  ProjectInfluenceBucket,
} from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

import { matchesSearch, pageOf, toProjectPanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelShellComponent } from './tile-panel-shell.component';

/** The Projects tile's panel: every project the tile counts, from the rows the page already loaded, paged at 50. */
@Component({
  selector: 'lfx-projects-panel',
  imports: [DecimalPipe, RouterLink, TilePanelShellComponent, UiEmptyStateComponent, UiPaginationComponent, UiSearchInputComponent, UiTooltipDirective],
  templateUrl: './projects-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsPanelComponent {
  private readonly dialogRef = inject(DialogRef, { optional: true });
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly search = signal('');
  protected readonly sort = signal<OrgLensProjectsPanelSort>('commits');
  protected readonly influenceFilter = signal<ProjectInfluenceBucket | null>(null);
  protected readonly page = signal(0);

  protected readonly pageSize = ORG_LENS_PROJECTS_PANEL_PAGE_SIZE;
  protected readonly dot = ORG_LENS_INFLUENCE_DOT_CLASS;
  protected readonly allRows: OrgLensProjectPanelRow[] = toProjectPanelRows(this.data.rows, this.data.projectLinkBase);
  protected readonly total: number = this.data.strip.projects.total;
  protected readonly chips: OrgLensTilePanelChip[] = this.initChips();
  protected readonly filtered: Signal<OrgLensProjectPanelRow[]> = computed(() => this.initFiltered());
  protected readonly pageRows: Signal<OrgLensProjectPanelRow[]> = computed(() => pageOf(this.filtered(), this.page()));

  protected readonly commitsDefinition = ORG_COMMITS_DEFINITION;
  protected readonly maintainersDefinition = 'LF maintainer roles on the project; a dash for a project that is not an LF project.';
  protected readonly definition = 'Projects the company contributes to or participates in, by influence. Commits are for the last 12 months.';

  protected setSearch(value: string): void {
    this.search.set(value);
    this.page.set(0);
  }

  protected toggleInfluence(label: string): void {
    this.influenceFilter.update((current) => (current === label ? null : (label as ProjectInfluenceBucket)));
    this.page.set(0);
  }

  protected setSort(sort: OrgLensProjectsPanelSort): void {
    this.sort.set(sort);
    this.page.set(0);
  }

  protected closeForNavigation(): void {
    this.dialogRef?.close();
  }

  private initChips(): OrgLensTilePanelChip[] {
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
