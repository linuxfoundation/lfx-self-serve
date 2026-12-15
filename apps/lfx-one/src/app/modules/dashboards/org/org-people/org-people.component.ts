// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, PLATFORM_ID, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { PersonDetailDrawerComponent } from '@components/person-detail-drawer/person-detail-drawer.component';
import {
  CDP_COMPANY_OFF_BY_DESIGN_REASON,
  DEFAULT_PEOPLE_TAB_ID,
  ORG_PEOPLE_PAGE_DESCRIPTION,
  PEOPLE_ACCOUNT_ONLY_TAB_IDS,
  PEOPLE_CDP_UNAVAILABLE_SUBTITLE,
  PEOPLE_TABS,
  VALID_PEOPLE_TAB_IDS,
} from '@lfx-one/shared/constants';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { SkeletonModule } from 'primeng/skeleton';

import type { PeopleTabConfig, PeopleTabId } from '@lfx-one/shared/interfaces';

import { AllEmployeesComponent } from './components/all-employees/all-employees.component';
import { BoardMembersComponent } from './components/board-members/board-members.component';
import { CommitteeMembersComponent } from './components/committee-members/committee-members.component';
import { ContributorsComponent } from './components/contributors/contributors.component';
import { EventAttendeesComponent } from './components/event-attendees/event-attendees.component';
import { KeyContactsComponent } from './components/key-contacts/key-contacts.component';
import { OrgLensAccessComponent } from './components/org-lens-access/org-lens-access.component';
import { TraineesComponent } from './components/trainees/trainees.component';

@Component({
  selector: 'lfx-org-people',
  imports: [
    PageHeaderComponent,
    EmptyStateComponent,
    OrgLensEmptyStateComponent,
    AllEmployeesComponent,
    KeyContactsComponent,
    BoardMembersComponent,
    CommitteeMembersComponent,
    TraineesComponent,
    EventAttendeesComponent,
    ContributorsComponent,
    OrgLensAccessComponent,
    PersonDetailDrawerComponent,
    SkeletonModule,
  ],
  templateUrl: './org-people.component.html',
})
export class OrgPeopleComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly accountContext = inject(AccountContextService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  protected readonly tabs = PEOPLE_TABS;
  protected readonly description = ORG_PEOPLE_PAGE_DESCRIPTION;
  protected readonly cdpUnavailableTitle = CDP_COMPANY_OFF_BY_DESIGN_REASON;
  protected readonly cdpUnavailableSubtitle = PEOPLE_CDP_UNAVAILABLE_SUBTITLE;

  /**
   * A CDP company's People page (`/company/{CDP id}/people`, lfx-self-serve#2092): LF staff only, read-only. The CDP shell
   * decides whether the page renders at all, so no account page state applies, and the tabs built on a Salesforce
   * account (Key Contacts, Company Lens Access) show the unavailable state.
   */
  protected readonly isCdp: Signal<boolean> = this.lensCompany.isCdp;

  // Spec 053 — the page-level state replacing every tab (e.g. `contractor-no-grant`, `could-not-load`),
  // or null when the page renders.
  protected readonly pageState = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  protected readonly settled = computed(() => this.isCdp() || this.emptyState.settled());
  protected readonly correlationId = this.orgRoleGrantsService.correlationId;
  protected readonly contentVisible = computed(() => this.isCdp() || (this.emptyState.settled() && !this.emptyState.hasPageState()));
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4, 5];

  private readonly queryParamMap = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly isRollUp = computed(() => !this.isCdp() && this.accountContext.isRollUp());

  protected readonly activeTab: Signal<PeopleTabId> = computed(() => (this.isRollUp() ? DEFAULT_PEOPLE_TAB_ID : this.initActiveTab()));

  protected readonly panelLabelledBy: Signal<string | null> = computed(() => (this.isRollUp() ? null : `org-people-tab-${this.activeTab()}`));

  protected readonly activeTabConfig: Signal<PeopleTabConfig> = computed(() => PEOPLE_TABS.find((t) => t.id === this.activeTab()) ?? PEOPLE_TABS[0]);

  protected readonly companyName = computed(() => this.lensCompany.company().name);

  protected readonly hasCompany = computed(() => !!this.lensCompany.company().lensKey);

  /** The active tab is built on a Salesforce account the CDP company does not have. */
  protected readonly accountOnlyTabUnavailable = computed(() => this.isCdp() && PEOPLE_ACCOUNT_ONLY_TAB_IDS.has(this.activeTab()));

  protected readonly heading: Signal<string> = computed(() => this.initHeading());

  protected readonly noCompanyEmptyTitle = computed(() => `Select a company to view ${this.activeTabConfig().noun}.`);

  protected switchTab(tabId: PeopleTabId): void {
    if (tabId === this.activeTab()) {
      return;
    }
    // Tab switches are not navigation events worth a browser-history entry.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tabId === DEFAULT_PEOPLE_TAB_ID ? null : tabId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs.map((t) => t.id);
    const idx = ids.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (idx + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (idx - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next !== null) {
      event.preventDefault();
      this.switchTab(ids[next]);
      if (isPlatformBrowser(this.platformId)) {
        (document.getElementById(`org-people-tab-${ids[next]}`) as HTMLElement | null)?.focus();
      }
    }
  }

  private initActiveTab(): PeopleTabId {
    const raw = this.queryParamMap().get('tab');
    return raw && VALID_PEOPLE_TAB_IDS.has(raw as PeopleTabId) ? (raw as PeopleTabId) : DEFAULT_PEOPLE_TAB_ID;
  }

  private initHeading(): string {
    // Name the organization only once the content renders: before settling, the viewer may be a contractor without a grant.
    const name = this.contentVisible() ? this.companyName() : null;
    return name ? `People — ${name}` : 'People';
  }
}
