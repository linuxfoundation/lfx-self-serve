// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

/** One count chip of a panel header; the chips of a panel sum to its total. */
export interface TilePanelChip {
  label: string;
  count: number;
}

/**
 * The shared layout of the four stat-strip tile panels: drawer, icon, the tile's own number, a definition tooltip, the tile's breakdown chips,
 * a slot for the panel's notes and list, and a footer link to the related page (omitted where that page is hidden or does not exist).
 */
@Component({
  selector: 'lfx-tile-panel-shell',
  imports: [DecimalPipe, RouterLink, UiBadgeComponent, UiDrawerComponent, UiTooltipDirective],
  templateUrl: './tile-panel-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TilePanelShellComponent {
  private readonly dialogRef = inject(DialogRef, { optional: true });

  public readonly heading = input.required<string>();
  public readonly subtitle = input<string>('');
  public readonly icon = input<string>('');
  public readonly iconClass = input<string>('bg-gray-100 text-gray-600');
  /** The panel's number, the tile's own for every panel but Governance Roles; `null` while it loads. */
  public readonly total = input.required<number | null>();
  public readonly totalLabel = input<string>('');
  public readonly definition = input<string>('');
  public readonly chips = input<TilePanelChip[]>([]);
  public readonly footerLabel = input<string>('');
  public readonly footerLink = input<string[] | null>(null);
  public readonly footerQueryParams = input<Record<string, string> | null>(null);

  protected closeForNavigation(): void {
    this.dialogRef?.close();
  }
}
