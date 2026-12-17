// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, inject, Signal, signal } from '@angular/core';
import { ToastMessageComponent } from '@components/toast-message/toast-message.component';
import { BEHAVIORAL_CLASS_CONFIG, BEHAVIORAL_CLASS_TONE, GROUP_DETAIL_TABS, IMPERSONATION_BANNER_HEIGHT_PX } from '@lfx-one/shared/constants';
import { CommitteeTab, GroupDetailTypeBadge, UiTabItem } from '@lfx-one/shared/interfaces';
import { getGroupBehavioralClass } from '@lfx-one/shared/utils';
import { InvitationSubtextPipe } from '@pipes/invitation-subtext.pipe';
import { JoinModeLabelPipe } from '@pipes/join-mode-label.pipe';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import { UserService } from '@services/user.service';
import { DialogService } from 'primeng/dynamicdialog';
import { ToastModule } from 'primeng/toast';

import { CommitteeViewComponent } from '../committee-view/committee-view.component';
import { CommitteeAboutComponent } from '../components/committee-about/committee-about.component';
import { CommitteeChannelsCardComponent } from '../components/committee-channels-card/committee-channels-card.component';
import { CommitteeDocumentsComponent } from '../components/committee-documents/committee-documents.component';
import { CommitteeMeetingsComponent } from '../components/committee-meetings/committee-meetings.component';
import { CommitteeMembersComponent } from '../components/committee-members/committee-members.component';
import { CommitteeOverviewComponent } from '../components/committee-overview/committee-overview.component';
import { CommitteeSettingsTabComponent } from '../components/committee-settings-tab/committee-settings-tab.component';
import { CommitteeSurveysComponent } from '../components/committee-surveys/committee-surveys.component';
import { CommitteeVotesComponent } from '../components/committee-votes/committee-votes.component';

/**
 * The redesigned group page behind `GROUPS_REDESIGN_FLAG`: header, badges and tabs over the legacy page's data,
 * access and join flows, which it inherits. The v1 tab components render as the tab content until each tab is redesigned.
 */
@Component({
  selector: 'lfx-group-detail',
  imports: [
    NgTemplateOutlet,
    RouteLoadingComponent,
    ToastMessageComponent,
    ToastModule,
    InvitationSubtextPipe,
    JoinModeLabelPipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiSpinnerComponent,
    UiTabsComponent,
    UiTooltipDirective,
    CommitteeAboutComponent,
    CommitteeChannelsCardComponent,
    CommitteeDocumentsComponent,
    CommitteeMeetingsComponent,
    CommitteeMembersComponent,
    CommitteeOverviewComponent,
    CommitteeSettingsTabComponent,
    CommitteeSurveysComponent,
    CommitteeVotesComponent,
  ],
  providers: [DialogService],
  templateUrl: './group-detail.component.html',
  styleUrl: './group-detail.component.scss',
  host: {
    class: 'block -mx-5 -my-6 bg-white md:-mx-8',
    '(window:resize)': 'measure()',
    '(window:scroll)': 'updateScroll()',
  },
})
export class GroupDetailComponent extends CommitteeViewComponent {
  private readonly viewer = inject(UserService);

  protected readonly idPrefix = 'group-detail';
  /** Where the sticky header stops: below the mobile menu bar and impersonation banner. */
  protected readonly stickyTop = signal(0);
  /** True once the page has scrolled past the top; shows the fade under the header. */
  protected readonly scrolled = signal(false);
  /** The sticky header cancels the column's top padding only when no banner or notice sits above it. */
  protected readonly headerFirst: Signal<boolean> = computed(() => !this.pendingInvitation() && !(this.fromMeLens && this.committee()?.project_name));
  protected readonly typeBadge: Signal<GroupDetailTypeBadge | null> = this.initTypeBadge();
  /** The role tooltip's bullets, one per line. */
  protected readonly roleTooltipText: Signal<string> = computed(() => (this.membershipTooltip()?.bullets ?? []).map((b) => `• ${b}`).join('\n'));
  protected readonly tabItems: Signal<UiTabItem[]> = this.initTabItems();

  public constructor() {
    super();
    afterNextRender(() => this.measure());
  }

  protected onTabChange(value: string): void {
    this.activeTab.set(value as CommitteeTab);
  }

  protected measure(): void {
    // The layout's mobile menu bar is `sticky top-0` (below the banner while impersonating) and hidden on desktop.
    const menuBar = document.querySelector<HTMLElement>('[data-testid="mobile-menu-button"]')?.parentElement;
    this.stickyTop.set((this.viewer.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) + (menuBar?.offsetHeight ?? 0));
    this.updateScroll();
  }

  protected updateScroll(): void {
    this.scrolled.set(window.scrollY > 2);
  }

  private initTypeBadge(): Signal<GroupDetailTypeBadge | null> {
    return computed(() => {
      const category = this.committee()?.category?.trim();
      if (!category) return null;
      const behavioralClass = getGroupBehavioralClass(category);
      return { label: category, icon: BEHAVIORAL_CLASS_CONFIG[behavioralClass].icon, tone: BEHAVIORAL_CLASS_TONE[behavioralClass] };
    });
  }

  private initTabItems(): Signal<UiTabItem[]> {
    const order = Object.keys(GROUP_DETAIL_TABS) as CommitteeTab[];
    return computed(() =>
      this.visibleTabs()
        .map((tab) => {
          const count = tab.badge?.() ?? null;
          return { value: tab.key, ...GROUP_DETAIL_TABS[tab.key], ...(count ? { count } : {}) };
        })
        .sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value))
    );
  }
}
