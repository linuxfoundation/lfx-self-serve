// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { OrgLensTilePanelData } from '@lfx-one/shared/interfaces';

import { TilePanelChip, TilePanelShellComponent } from './tile-panel-shell.component';

/**
 * The Meetings This Week tile's panel. The warehouse holds this week's meeting counts by type only, and no source yet lists the
 * company's meetings in a way that totals the tile, so the panel shows the tile's type breakdown and says why there is no list.
 */
@Component({
  selector: 'lfx-meetings-panel',
  imports: [TilePanelShellComponent],
  templateUrl: './meetings-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsPanelComponent {
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly total: number = this.data.strip.meetingsThisWeek.total;
  protected readonly chips: TilePanelChip[] = this.initChips();
  protected readonly definition = 'Meetings of the foundations the company takes part in that are scheduled this week, by type.';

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
