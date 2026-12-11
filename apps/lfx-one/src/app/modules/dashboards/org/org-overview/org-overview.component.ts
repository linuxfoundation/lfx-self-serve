// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { TagComponent } from '@components/tag/tag.component';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgOverviewRollUpService } from '@services/org-overview-roll-up.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { ORG_OVERVIEW_ROLL_UP_SECTIONS_UNAVAILABLE } from '@lfx-one/shared/constants';
import type { OrgLensEmptyStateName, OrgOverviewCompany } from '@lfx-one/shared/interfaces';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { dropOrgScopeFromUrl } from '@shared/utils/org-scope-url.util';
import { SkeletonModule } from 'primeng/skeleton';

import { OrgOverviewFoundationsAndProjectsComponent } from '../components/org-overview-foundations-and-projects/org-overview-foundations-and-projects.component';
import { OrgOverviewInvolvementComponent } from '../components/org-overview-involvement/org-overview-involvement.component';

@Component({
  selector: 'lfx-org-overview',
  imports: [
    PageHeaderComponent,
    TagComponent,
    SkeletonModule,
    OpenIntercomDirective,
    OrgLensEmptyStateComponent,
    OrgOverviewInvolvementComponent,
    OrgOverviewFoundationsAndProjectsComponent,
  ],
  templateUrl: './org-overview.component.html',
})
export class OrgOverviewComponent {
  private readonly accountContextService = inject(AccountContextService);
  private readonly orgNavigationService = inject(OrgNavigationService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  private readonly overviewCompany = inject(OrgOverviewCompanyService);
  private readonly rollUp = inject(OrgOverviewRollUpService);

  protected readonly selectedAccount = this.accountContextService.selectedAccount;

  /** A CDP company's Overview: the CDP shell decides whether the page renders at all, so no company-selection state applies here. */
  private readonly isCdp: Signal<boolean> = this.overviewCompany.isCdp;

  protected readonly companyName: Signal<string> = computed(() => this.overviewCompany.company().name || 'Your Company');

  protected readonly isRollUp: Signal<boolean> = this.rollUp.isRollUp;

  protected readonly pageTitle: Signal<string> = computed(() => (this.isRollUp() ? `Overview — ${this.companyName()}` : `${this.companyName()} Overview`));

  protected readonly rollUpSections: Signal<OrgOverviewCompany[] | null> = this.rollUp.sections;

  protected readonly sectionsUnavailable = ORG_OVERVIEW_ROLL_UP_SECTIONS_UNAVAILABLE;

  /** The membership tier badge; a company with no linked account has none, as any non-member page. */
  protected readonly tierLabel: Signal<string | null> = computed(() => (this.isRollUp() ? null : this.overviewCompany.company().membershipTier));

  /**
   * Page is "loaded" once the org list has answered and the empty-state classifier has settled (its
   * `settled` covers the role-grants and persona loads). Prevents an FOEC race: before this, the
   * skeleton — never a state, never the legacy invite-status prompt.
   */
  protected readonly loaded: Signal<boolean> = computed(() => this.isCdp() || this.emptyState.pageReady());

  /** True ONLY after both dependencies have completed their initial load and the user genuinely has no selectable org. Drives the empty-state render. */
  protected readonly isEmpty: Signal<boolean> = computed(
    () => !this.isCdp() && this.loaded() && this.orgNavigationService.items().length === 0 && !this.selectedAccount().uid && !this.selectedAccount().accountId
  );

  /**
   * Splits the empty state by caller. For LF-team callers an empty list is the expected starting point, not a
   * missing invitation: they reach organizations through switcher search, so the invite-status copy
   * would send them to their admin over something working as designed.
   */
  protected readonly isStaff: Signal<boolean> = this.orgRoleGrantsService.isStaff;

  /**
   * Spec 053 — the page-level state replacing the page (`could-not-load`, `staff-check-failed`,
   * `no-organization`), or `null` when the page itself renders. Decided by the shared classifier so
   * this gate cannot drift from the other Org Lens pages or from the sidebar org-selector rule.
   */
  protected readonly pageState: Signal<OrgLensEmptyStateName | null> = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  protected readonly hasPageState: Signal<boolean> = computed(() => this.pageState() !== null);
  protected readonly correlationId: Signal<string | null> = this.orgRoleGrantsService.correlationId;

  public constructor() {
    // The Overview always counts the default organization scope (the Insights organization, or every related one for an
    // account without it): there is no picker here, so a `?orgScope=` in the address is dropped (lfx-self-serve-ops#1219).
    dropOrgScopeFromUrl(inject(ActivatedRoute), inject(Router));
  }
}
