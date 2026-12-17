// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import type { OrgLensMeetingPanelRow, OrgLensMeetingsPanelSort, OrgLensTilePanelChip, OrgLensTilePanelData } from '@lfx-one/shared/interfaces';

import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';

import { matchesSearch, toMeetingPanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelShellComponent } from './tile-panel-shell.component';

/** The Meetings This Week tile's panel: the tile's number, its meeting types, and the foundations the meetings are on. Both lists sum to the number. */
@Component({
  selector: 'lfx-meetings-panel',
  imports: [DecimalPipe, TilePanelShellComponent, UiEmptyStateComponent, UiSearchInputComponent],
  templateUrl: './meetings-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsPanelComponent {
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly total: number = this.data.strip.meetingsThisWeek.total;
  protected readonly chips: OrgLensTilePanelChip[] = this.initChips();
  protected readonly search = signal('');
  protected readonly sort = signal<OrgLensMeetingsPanelSort>('meetings');
  protected readonly allRows: OrgLensMeetingPanelRow[] = toMeetingPanelRows(this.data.rows);
  protected readonly foundations: Signal<OrgLensMeetingPanelRow[]> = computed(() => this.initFoundations());
  protected readonly definition = 'Meetings of the foundations the company takes part in that are scheduled this week, by type and by foundation.';

  private initFoundations(): OrgLensMeetingPanelRow[] {
    const rows = this.allRows.filter((r) => matchesSearch(this.search(), r.foundationName));
    return this.sort() === 'name' ? [...rows].sort((a, b) => a.foundationName.localeCompare(b.foundationName, 'en-US')) : rows;
  }

  private initChips(): OrgLensTilePanelChip[] {
    const m = this.data.strip.meetingsThisWeek;
    return [
      { label: 'Board', count: m.board },
      { label: 'Technical', count: m.technical },
      { label: 'Marketing', count: m.marketing },
      { label: 'Working Group', count: m.workingGroup },
      { label: 'Other', count: m.other },
    ].filter((c) => c.count > 0);
  }
}
