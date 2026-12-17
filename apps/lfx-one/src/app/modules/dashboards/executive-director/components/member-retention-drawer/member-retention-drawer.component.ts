// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, Signal } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { formatPercent, splitByPriority, type MarketingSplitByPriority } from '@lfx-one/shared/utils';
import { DRAWER_NO_ACTIVITY_BODY, DRAWER_LOADING_HEADING, DRAWER_UNAVAILABLE_BODY, DRAWER_UNAVAILABLE_HEADING } from '@lfx-one/shared/constants';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';

import type { MarketingKeyInsight, MarketingRecommendedAction, MemberRetentionResponse } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-member-retention-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, CardComponent, DecimalPipe, DrawerModule, DrawerOverlayDirective, TagComponent],
  templateUrl: './member-retention-drawer.component.html',
  styleUrl: './member-retention-drawer.component.scss',
})
export class MemberRetentionDrawerComponent {
  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === Inputs ===
  public readonly data = input<MemberRetentionResponse>({
    renewalRate: 0,
    netRevenueRetention: 0,
    changePercentage: 0,
    trend: 'up',
    target: 85,
    monthlyData: [],
  });

  // === Computed Signals ===
  protected readonly recommendedActions: Signal<MarketingRecommendedAction[]> = this.initRecommendedActions();
  protected readonly keyInsights: Signal<MarketingKeyInsight[]> = this.initKeyInsights();
  private readonly split: Signal<MarketingSplitByPriority> = computed(() => splitByPriority(this.recommendedActions(), this.keyInsights()));

  protected readonly attentionActions: Signal<MarketingRecommendedAction[]> = computed(() => this.split().attentionActions);

  protected readonly attentionInsights: Signal<MarketingKeyInsight[]> = computed(() => this.split().attentionInsights);

  protected readonly performingActions: Signal<MarketingRecommendedAction[]> = computed(() => this.split().performingActions);

  protected readonly performingInsights: Signal<MarketingKeyInsight[]> = computed(() => this.split().performingInsights);
  /**
   * True when the source request FAILED, as opposed to returning a measured zero. The
   * parent passes the undefined-ness of its response through; the empty state then says
   * the data could not be loaded instead of asserting there was no activity.
   */
  public readonly unavailable = input<boolean>(false);
  protected readonly unavailableHeading = DRAWER_UNAVAILABLE_HEADING;
  protected readonly unavailableBody = DRAWER_UNAVAILABLE_BODY;
  protected readonly loadingHeading = DRAWER_LOADING_HEADING;
  /**
   * True while the parent's request is still in flight. The body is suppressed for this too —
   * the zero-filled fallback is no more a measurement while loading than after a failure — but
   * the copy must not claim a failure that has not happened.
   */
  public readonly pending = input<boolean>(false);
  protected readonly noActivityBody = DRAWER_NO_ACTIVITY_BODY;

  protected readonly hasNoData: Signal<boolean> = this.initHasNoData();

  // === Protected Methods ===
  protected onClose(): void {
    this.visible.set(false);
  }

  // === Private Initializers ===
  private initHasNoData(): Signal<boolean> {
    return computed(() => {
      if (this.unavailable()) return true;
      const { renewalRate, netRevenueRetention, monthlyData } = this.data();
      return renewalRate === 0 && netRevenueRetention === 0 && (monthlyData.length === 0 || monthlyData.every((m) => m.value === 0));
    });
  }

  private initRecommendedActions(): Signal<MarketingRecommendedAction[]> {
    return computed(() => {
      const { renewalRate, netRevenueRetention, changePercentage } = this.data();
      const actions: MarketingRecommendedAction[] = [];

      if (this.hasNoData()) {
        return actions;
      }

      // NRR below 98% means meaningful revenue shrinking — ignore noise above 98%
      if (netRevenueRetention > 0 && netRevenueRetention < 90) {
        actions.push({
          title: 'Improve net revenue retention',
          description: `NRR at ${formatPercent(netRevenueRetention)}% — significant revenue loss from existing members. Review downgrades and churn`,
          priority: 'high',

          actionType: 'revenue',
        });
      } else if (netRevenueRetention >= 90 && netRevenueRetention < 98) {
        actions.push({
          title: 'Monitor net revenue retention',
          description: `NRR at ${formatPercent(netRevenueRetention)}% — revenue contraction from existing members. Explore upsell opportunities`,
          priority: 'medium',

          actionType: 'revenue',
        });
      }

      // Declining trend
      if (changePercentage < -3) {
        actions.push({
          title: 'Address retention decline',
          description: `Renewal rate dropped ${formatPercent(Math.abs(changePercentage))}% — review member satisfaction and renewal outreach timing`,
          priority: 'high',

          actionType: 'decline',
        });
      }

      if (actions.length === 0 && !this.hasNoData()) {
        actions.push({
          title: 'Maintain retention excellence',
          description: `${formatPercent(renewalRate)}% renewal rate${netRevenueRetention > 100 ? ` with ${formatPercent(netRevenueRetention)}% NRR` : ''}`,
          priority: 'low',

          actionType: 'growth',
        });
      }

      return actions;
    });
  }

  private initKeyInsights(): Signal<MarketingKeyInsight[]> {
    return computed(() => {
      const { netRevenueRetention, monthlyData } = this.data();
      const insights: MarketingKeyInsight[] = [];

      if (this.hasNoData()) {
        return insights;
      }

      // NRR insight
      if (netRevenueRetention > 100) {
        insights.push({ text: `NRR above 100% at ${formatPercent(netRevenueRetention)}% — successful upsell to higher tiers`, type: 'driver' });
      } else if (netRevenueRetention > 0 && netRevenueRetention < 100) {
        insights.push({ text: `NRR at ${formatPercent(netRevenueRetention)}% — revenue declining from existing members`, type: 'warning' });
      }

      // Monthly trend
      if (monthlyData.length >= 3) {
        const recent3 = monthlyData.slice(-3);
        const isGrowing = recent3[0].value < recent3[1].value && recent3[1].value < recent3[2].value;
        const isShrinking = recent3[0].value > recent3[1].value && recent3[1].value > recent3[2].value;
        if (isGrowing) {
          insights.push({ text: 'Renewal rate improving for 3 consecutive months', type: 'driver' });
        } else if (isShrinking) {
          insights.push({ text: 'Renewal rate declining for 3 consecutive months', type: 'warning' });
        } else {
          insights.push({ text: 'Steady retention trend — no significant churn spikes detected', type: 'info' });
        }
      }

      return insights;
    });
  }
}
