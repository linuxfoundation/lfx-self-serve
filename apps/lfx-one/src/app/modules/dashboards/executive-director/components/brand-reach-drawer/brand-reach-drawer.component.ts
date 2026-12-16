// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, Signal } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { DRAWER_LOADING_HEADING, DRAWER_UNAVAILABLE_BODY, DRAWER_UNAVAILABLE_HEADING, MARKETING_SOCIAL_PLATFORM_MAP } from '@lfx-one/shared/constants';
import { formatNumber, splitByPriority, type MarketingSplitByPriority } from '@lfx-one/shared/utils';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';

import type { BrandReachResponse, BrandReachSocialPlatformView, MarketingKeyInsight, MarketingRecommendedAction } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-brand-reach-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, CardComponent, DecimalPipe, DrawerModule, DrawerOverlayDirective, TagComponent],
  templateUrl: './brand-reach-drawer.component.html',
})
export class BrandReachDrawerComponent {
  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === Inputs ===
  /**
   * True when the source request FAILED rather than returning a measured zero. This drawer's
   * stats already degrade to em dashes, so only the collection empty-states change: they say
   * the data could not be loaded instead of "not yet available", which is a claim about the
   * data rather than about the request.
   */
  public readonly unavailable = input<boolean>(false);
  /**
   * True when only the SOCIAL half of the response failed. getBrandReach keeps serving web data
   * in that case, so the whole drawer must not be blanked — the sessions and domains below were
   * measured. Only the social stats and the platform list are suppressed, matching how the
   * Social card and Web card diverge on the same response.
   */
  public readonly socialUnavailable = input<boolean>(false);
  protected readonly unavailableHeading = DRAWER_UNAVAILABLE_HEADING;
  protected readonly unavailableBody = DRAWER_UNAVAILABLE_BODY;
  protected readonly loadingHeading = DRAWER_LOADING_HEADING;
  /**
   * True while the parent's request is still in flight. The body is suppressed for this too —
   * the zero-filled fallback is no more a measurement while loading than after a failure — but
   * the copy must not claim a failure that has not happened.
   */
  public readonly pending = input<boolean>(false);

  public readonly data = input<BrandReachResponse>({
    totalSocialFollowers: 0,
    totalMonthlySessions: 0,
    activePlatforms: 0,
    changePercentage: 0,
    sessionMomChangePct: 0,
    trend: 'up',
    socialPlatforms: [],
    websiteDomains: [],
    weeklyTrend: [],
  });

  // === Computed Signals ===
  protected readonly socialPlatformViews: Signal<BrandReachSocialPlatformView[]> = computed(() =>
    this.data().socialPlatforms.map((platform) => {
      const presentation = MARKETING_SOCIAL_PLATFORM_MAP[platform.platformType] ?? MARKETING_SOCIAL_PLATFORM_MAP.other;
      return {
        ...platform,
        icon: presentation.icon,
        colorClass: presentation.colorClass,
      };
    })
  );

  protected readonly recommendedActions: Signal<MarketingRecommendedAction[]> = this.initRecommendedActions();
  protected readonly keyInsights: Signal<MarketingKeyInsight[]> = this.initKeyInsights();
  private readonly split: Signal<MarketingSplitByPriority> = computed(() => splitByPriority(this.recommendedActions(), this.keyInsights()));

  protected readonly attentionActions: Signal<MarketingRecommendedAction[]> = computed(() => this.split().attentionActions);

  protected readonly attentionInsights: Signal<MarketingKeyInsight[]> = computed(() => this.split().attentionInsights);

  protected readonly performingActions: Signal<MarketingRecommendedAction[]> = computed(() => this.split().performingActions);

  protected readonly performingInsights: Signal<MarketingKeyInsight[]> = computed(() => this.split().performingInsights);

  protected onClose(): void {
    this.visible.set(false);
  }

  private initRecommendedActions(): Signal<MarketingRecommendedAction[]> {
    return computed(() => {
      const { activePlatforms, socialPlatforms, totalSocialFollowers, websiteDomains, totalMonthlySessions } = this.data();
      const actions: MarketingRecommendedAction[] = [];

      if (activePlatforms === 0 && socialPlatforms.length === 0 && websiteDomains.length === 0) {
        return actions;
      }

      // Platform concentration — the risk ED must act on
      if (totalSocialFollowers > 0 && socialPlatforms.length > 0) {
        const top = [...socialPlatforms].sort((a, b) => b.followers - a.followers)[0];
        const topShare = (top.followers / totalSocialFollowers) * 100;
        if (topShare > 70) {
          actions.push({
            title: 'Reduce platform concentration risk',
            description: `${top.name} holds ${topShare.toFixed(0)}% of ${formatNumber(totalSocialFollowers)} followers — a platform policy change could halve reach. Grow the next 2 largest channels`,
            priority: 'high',

            actionType: 'decline',
          });
        } else if (topShare > 55) {
          actions.push({
            title: 'Watch platform concentration',
            description: `${top.name} is ${topShare.toFixed(0)}% of total followers — diversify before it crosses 70%`,
            priority: 'medium',

            actionType: 'engagement',
          });
        }
      }

      // Under-diversified footprint — reduce single-network risk
      if (activePlatforms > 0 && activePlatforms < 3) {
        actions.push({
          title: 'Expand platform footprint',
          description: `Active on only ${activePlatforms} platform${activePlatforms === 1 ? '' : 's'} — evaluate adding complementary networks to reduce single-network risk`,
          priority: 'medium',

          actionType: 'engagement',
        });
      }

      // Web-traffic concentration — a single domain getting the majority is fragile
      if (totalMonthlySessions > 0 && websiteDomains.length >= 2) {
        const topDomain = [...websiteDomains].sort((a, b) => b.sessions - a.sessions)[0];
        const topDomainShare = (topDomain.sessions / totalMonthlySessions) * 100;
        if (topDomainShare > 75) {
          actions.push({
            title: 'Web traffic over-reliant on one domain',
            description: `${topDomain.domain} drives ${topDomainShare.toFixed(0)}% of sessions — invest in secondary properties and cross-linking`,
            priority: 'medium',

            actionType: 'engagement',
          });
        }
      }

      return actions;
    });
  }

  private initKeyInsights(): Signal<MarketingKeyInsight[]> {
    return computed(() => {
      const { activePlatforms, socialPlatforms, totalSocialFollowers, totalMonthlySessions, websiteDomains } = this.data();
      const insights: MarketingKeyInsight[] = [];

      if (activePlatforms === 0 && socialPlatforms.length === 0 && websiteDomains.length === 0) {
        return insights;
      }

      // Social leader
      if (totalSocialFollowers > 0 && socialPlatforms.length > 0) {
        const top = [...socialPlatforms].sort((a, b) => b.followers - a.followers)[0];
        const topShare = (top.followers / totalSocialFollowers) * 100;
        insights.push({
          text: `${top.name} leads with ${formatNumber(top.followers)} followers (${topShare.toFixed(0)}% of total)`,
          type: 'info',
        });
      }

      // Balanced mix — the true performing-well signal
      if (socialPlatforms.length >= 3 && totalSocialFollowers > 0) {
        const allBalanced = socialPlatforms.every((p) => (p.followers / totalSocialFollowers) * 100 < 50);
        if (allBalanced) {
          insights.push({ text: `Balanced social mix across ${activePlatforms} platforms — no channel above 50%`, type: 'driver' });
        }
      }

      // Strong multi-platform presence with justification
      if (activePlatforms >= 5) {
        insights.push({ text: `Strong multi-platform presence (${activePlatforms} active channels)`, type: 'driver' });
      }

      // Web traffic leader
      if (totalMonthlySessions > 0 && websiteDomains.length > 0) {
        const topDomain = [...websiteDomains].sort((a, b) => b.sessions - a.sessions)[0];
        insights.push({
          text: `${topDomain.domain} drives ${formatNumber(topDomain.sessions)} sessions in the last 30 days`,
          type: 'info',
        });
      }

      return insights;
    });
  }
}
