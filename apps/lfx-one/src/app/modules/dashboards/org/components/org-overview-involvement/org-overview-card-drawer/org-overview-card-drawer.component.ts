// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OrgOverviewCardDrawerData } from '@lfx-one/shared/interfaces';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';

/** One month of the card's chart, as a row of the panel's breakdown. */
interface CardDrawerMonthRow {
  label: string;
  value: number;
}

/**
 * The side panel an Overview involvement card opens: the card's own number and window, what it counts, the monthly breakdown behind its
 * chart (cards with a chart), and a footer link to the full page the number comes from (omitted where the card has none in this view).
 */
@Component({
  selector: 'lfx-org-overview-card-drawer',
  imports: [DecimalPipe, RouterLink, UiDrawerComponent],
  templateUrl: './org-overview-card-drawer.component.html',
})
export class OrgOverviewCardDrawerComponent {
  private readonly dialogRef = inject(DialogRef, { optional: true });

  protected readonly data = inject<OrgOverviewCardDrawerData>(DIALOG_DATA);
  protected readonly months: Signal<CardDrawerMonthRow[]> = computed(() => this.initMonths());

  /** Opens the panel, 480px wide on the right. */
  public static open(drawer: UiDrawerService, data: OrgOverviewCardDrawerData): DialogRef<void, OrgOverviewCardDrawerComponent> {
    return drawer.open<void, OrgOverviewCardDrawerData, OrgOverviewCardDrawerComponent>(OrgOverviewCardDrawerComponent, { width: 480, data });
  }

  protected closeForNavigation(): void {
    this.dialogRef?.close();
  }

  private initMonths(): CardDrawerMonthRow[] {
    const chart = this.data.card.hideChart ? undefined : this.data.card.chartData;
    const labels = (chart?.labels ?? []) as string[];
    const values = (chart?.datasets?.[0]?.data ?? []) as unknown[];
    return labels.map((label, i) => ({ label, value: Number(values[i] ?? 0) }));
  }
}
