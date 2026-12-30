// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';

import { HealthMetricsInfoTipComponent } from '../health-metrics-info-tip/health-metrics-info-tip.component';

import type { HealthMetricsOverviewTrendKpiView } from '@lfx-one/shared/interfaces';

/**
 * An event's metrics row, between two rules: inside the registration trend for an upcoming or started event, and above
 * the event dialog's tabs for a past one, where it heads both tabs and their PNG.
 */
@Component({
  selector: 'lfx-health-metrics-event-kpis',
  imports: [HealthMetricsInfoTipComponent],
  templateUrl: './health-metrics-event-kpis.component.html',
  // A flex child that never shrinks, as the row was inside the trend.
  host: { class: 'block flex-none' },
})
export class HealthMetricsEventKpisComponent {
  public readonly kpis = input.required<readonly HealthMetricsOverviewTrendKpiView[]>();

  /** Exact px, by metric: on a phone the first metric spans both rows on the left, with the third over the second. */
  protected readonly kpiItemClasses: readonly string[] = [
    'pl-0 max-[640px]:col-start-1 max-[640px]:row-span-2 max-[640px]:row-start-1 max-[640px]:justify-between max-[640px]:py-[12px] max-[640px]:pl-0 max-[640px]:pr-[12px]',
    'border-l border-gray-200 pl-[32px] max-[640px]:col-start-2 max-[640px]:row-start-2 max-[640px]:pb-[12px] max-[640px]:pl-[16px] max-[640px]:pr-0 max-[640px]:pt-[6px]',
    'border-l border-gray-200 pl-[32px] max-[640px]:col-start-2 max-[640px]:row-start-1 max-[640px]:pb-[6px] max-[640px]:pl-[16px] max-[640px]:pr-0 max-[640px]:pt-[12px]',
  ];
  /** Current stays large on a phone, at 40px; the others drop to 16px. */
  protected readonly kpiValueClasses: readonly string[] = [
    'max-[640px]:text-[40px] max-[640px]:leading-[44px]',
    'max-[640px]:text-[16px] max-[640px]:font-normal max-[640px]:leading-[22px]',
    'max-[640px]:text-[16px] max-[640px]:font-normal max-[640px]:leading-[22px]',
  ];
}
