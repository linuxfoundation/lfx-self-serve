// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { EVENT_WORKSPACE_REASON_COPY } from '@lfx-one/shared/constants';
import { buildHealthMetricsEventsForecastView } from '@lfx-one/shared/utils';

import { HealthMetricsFootnoteComponent } from '../../../../dashboards/components/health-metrics-footnote/health-metrics-footnote.component';
import { HealthMetricsMetricsRowComponent } from '../../../../dashboards/components/health-metrics-metrics-row/health-metrics-metrics-row.component';
import { EventWorkspacePanelComponent } from '../event-workspace-panel/event-workspace-panel.component';

import type { EventWorkspaceBlock, EventWorkspacePacing } from '@lfx-one/shared/interfaces';

/**
 * Registered now against the goal, then the forecast exactly as Health Metrics > Events prints it (same builder, same
 * record), then the last edition at the same days out when the data layer has it. Only that comparison needs the link.
 */
@Component({
  selector: 'lfx-event-workspace-pacing',
  imports: [DecimalPipe, EventWorkspacePanelComponent, HealthMetricsFootnoteComponent, HealthMetricsMetricsRowComponent],
  templateUrl: './event-workspace-pacing.component.html',
})
export class EventWorkspacePacingComponent {
  public readonly block = input.required<EventWorkspaceBlock<EventWorkspacePacing>>();

  /** Share of the goal reached, capped at 100 for the bar; null when no goal is set, which hides the bar. */
  protected readonly goalPercent = computed(() => {
    const pacing = this.block().data;
    if (!pacing?.goal || pacing.registered === null) return null;
    return Math.min(100, Math.round((pacing.registered / pacing.goal) * 100));
  });

  /** A plain "ahead of / behind last edition" line; null when there is no last edition to compare against. */
  protected readonly comparison = computed(() => {
    const pacing = this.block().data;
    if (!pacing || pacing.registered === null || pacing.lastEditionSameDaysOut === null) return null;
    const difference = pacing.registered - pacing.lastEditionSameDaysOut;
    if (difference === 0) return 'Level with the last edition at this point';
    return difference > 0 ? `${difference} ahead of the last edition at this point` : `${Math.abs(difference)} behind the last edition at this point`;
  });

  /** The Predicted figure with its range, and the verdict note, built by Health Metrics' own function from its own record. */
  protected readonly forecastView = computed(() => {
    const pacing = this.block().data;
    if (!pacing) return null;
    const view = buildHealthMetricsEventsForecastView(pacing.forecast);
    return { predicted: view.metrics.filter((item) => item.key === 'predicted'), note: view.note };
  });

  protected readonly lastEditionNote = computed(() => {
    const reason = this.block().data?.lastEditionReason;
    return reason ? EVENT_WORKSPACE_REASON_COPY[reason] : '';
  });
}
