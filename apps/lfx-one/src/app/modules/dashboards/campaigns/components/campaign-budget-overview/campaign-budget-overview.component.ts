// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import type { CampaignBudgetOverview } from '@lfx-one/shared/interfaces';

/**
 * The Implement tab's "Budget across channels" (round-2 Google Ads review, A2, #6869): the brief's total against
 * what each platform's budget spends over the flight, and what is left or over. Presentational only; the parent
 * builds the input with `campaignBudgetOverview`, which owns every rule, and renders this only with at least one
 * platform. Collapsed by default, as the reviewer asked, so the budget fields stay first.
 */
@Component({
  selector: 'lfx-campaign-budget-overview',
  imports: [DecimalPipe],
  templateUrl: './campaign-budget-overview.component.html',
})
export class CampaignBudgetOverviewComponent {
  public readonly overview = input.required<CampaignBudgetOverview>();
}
