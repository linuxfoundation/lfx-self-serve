// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import {
  DELTA_DIRECTION_ICON,
  DELTA_DIRECTION_TEXT_CLASS,
  GRID_COLS_CLASS,
  GRID_DIVIDER_CLASS,
  INVERTED_DELTA_DIRECTION_TEXT_CLASS,
} from '@lfx-one/shared/constants';
import { StatCardGridColumns, StatCardItem } from '@lfx-one/shared/interfaces';
import { TooltipModule } from 'primeng/tooltip';

@Component({
  selector: 'lfx-stat-card-grid',
  imports: [ButtonComponent, CardComponent, NgTemplateOutlet, TooltipModule],
  templateUrl: './stat-card-grid.component.html',
  styleUrl: './stat-card-grid.component.scss',
})
export class StatCardGridComponent {
  public readonly cards = input.required<StatCardItem[]>();
  public readonly loading = input<boolean>(false);
  public readonly columns = input<StatCardGridColumns>(3);
  public readonly actionClick = output<string>();

  protected readonly gridColsClass = computed(() => GRID_COLS_CLASS[this.columns()]);
  protected readonly gridDividerClass = computed(() => GRID_DIVIDER_CLASS[this.columns()]);
  protected readonly deltaIcon = DELTA_DIRECTION_ICON;
  protected readonly deltaTextClass = DELTA_DIRECTION_TEXT_CLASS;
  /** Flipped mapping for `StatCardDelta.inverted` deltas — an increase is bad (e.g. negative sentiment), so up renders red and down renders emerald. */
  protected readonly invertedDeltaTextClass = INVERTED_DELTA_DIRECTION_TEXT_CLASS;
}
