// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { MEMBERSHIP_TIER_ORDER } from '@lfx-one/shared/constants';
import type { OrgLensFoundationPanelRow, OrgLensFoundationsPanelSort, OrgLensTilePanelChip, OrgLensTilePanelData } from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';

import { matchesSearch, toFoundationPanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelShellComponent } from './tile-panel-shell.component';

/** The Foundations tile's panel: the member foundations the tile counts, from the rows the page already loaded (no request). */
@Component({
  selector: 'lfx-foundations-panel',
  imports: [TilePanelShellComponent, UiEmptyStateComponent, UiSearchInputComponent],
  templateUrl: './foundations-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoundationsPanelComponent {
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly search = signal('');
  protected readonly sort = signal<OrgLensFoundationsPanelSort>('tier');

  protected readonly allRows: OrgLensFoundationPanelRow[] = toFoundationPanelRows(this.data.rows);
  /** The tile's own number; the chips and the list are checked against it by construction (both read the same rows). */
  protected readonly total: number = this.data.strip.foundations.total ?? 0;
  protected readonly chips: OrgLensTilePanelChip[] = MEMBERSHIP_TIER_ORDER.flatMap((tier) => {
    const count = this.data.strip.foundations.breakdown[tier] ?? 0;
    return count > 0 ? [{ label: tier, count }] : [];
  });
  protected readonly rows: Signal<OrgLensFoundationPanelRow[]> = computed(() => this.initRows());

  protected readonly definition = 'Foundations the company is a member of, with its membership tier and voting status.';

  private initRows(): OrgLensFoundationPanelRow[] {
    const term = this.search();
    const filtered = this.allRows.filter((r) => matchesSearch(term, r.foundationName, r.tier, r.votingStatus));
    if (this.sort() === 'name') return [...filtered].sort((a, b) => a.foundationName.localeCompare(b.foundationName, 'en-US'));
    const rank = (r: OrgLensFoundationPanelRow) => MEMBERSHIP_TIER_ORDER.indexOf(r.tierClass);
    return [...filtered].sort((a, b) => rank(a) - rank(b) || a.foundationName.localeCompare(b.foundationName, 'en-US'));
  }
}
