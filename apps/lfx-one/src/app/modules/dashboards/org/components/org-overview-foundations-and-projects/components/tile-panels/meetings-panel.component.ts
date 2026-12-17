// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { OrgLensMeetingPanelRow, OrgLensTilePanelData } from '@lfx-one/shared/interfaces';

import { toMeetingPanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelChip, TilePanelShellComponent } from './tile-panel-shell.component';

/** The Meetings This Week tile's panel: the tile's number, its meeting types, and the foundations the meetings are on. Both lists sum to the number. */
@Component({
  selector: 'lfx-meetings-panel',
  imports: [DecimalPipe, TilePanelShellComponent],
  templateUrl: './meetings-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsPanelComponent {
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly total: number = this.data.strip.meetingsThisWeek.total;
  protected readonly chips: TilePanelChip[] = this.initChips();
  protected readonly foundations: OrgLensMeetingPanelRow[] = toMeetingPanelRows(this.data.rows);
  protected readonly definition = 'Meetings of the foundations the company takes part in that are scheduled this week, by type and by foundation.';

  /** A foundation's meetings by type, for example "3 Board · 2 Working Group". */
  protected typeSummary(row: OrgLensMeetingPanelRow): string {
    const c = row.counts;
    return [
      { label: 'Board', count: c.board },
      { label: 'Technical', count: c.technical },
      { label: 'Marketing', count: c.marketing },
      { label: 'Working Group', count: c.workingGroup },
      { label: 'Other', count: c.other },
    ]
      .filter((t) => t.count > 0)
      .map((t) => `${t.count} ${t.label}`)
      .join(' · ');
  }

  private initChips(): TilePanelChip[] {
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
