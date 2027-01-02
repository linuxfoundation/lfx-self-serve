// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal, signal } from '@angular/core';
import {
  CDP_COMPANY_ENGAGEMENT_ESTIMATE_NOTE,
  CDP_COMPANY_ENGAGEMENT_NOT_MEASURED_REASON,
  ORG_ENGAGEMENT_NOT_AVAILABLE_LABEL,
  ORG_MEETINGS_CDP_PAGE_DESCRIPTION,
  ORG_MEETINGS_DEFAULT_TIME_RANGE,
  ORG_MEETINGS_PAGE_DESCRIPTION,
  ORG_MEETINGS_TIME_RANGES,
} from '@lfx-one/shared/constants';
import type { OrgMeetingsSupportedTimeRange, OrgMeetingsTimeRange } from '@lfx-one/shared/interfaces';
import { isSupportedOrgMeetingsTimeRange } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { SkeletonModule } from 'primeng/skeleton';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

import { OrgMeetingsInfluenceComponent } from './components/org-meetings-influence/org-meetings-influence.component';
import { OrgMeetingsKpiCardsComponent } from './components/org-meetings-kpi-cards/org-meetings-kpi-cards.component';
import { OrgMeetingsSpendBreakdownComponent } from './components/org-meetings-spend-breakdown/org-meetings-spend-breakdown.component';
import { OrgMeetingsThisWeekComponent } from './components/org-meetings-this-week/org-meetings-this-week.component';
import { OrgMeetingsTimeRangeComponent } from './components/org-meetings-time-range/org-meetings-time-range.component';

// The employee leaderboard is a per-person surface and needs its own privacy review plus a real
// backend before it can render; it ships in a follow-up rather than sitting here unreferenced.

// This page was previously retired to a "coming soon" placeholder (LFXV2-1902 / ADR-0038) after the
// legacy implementation served per-invitee PII from the analytics lane without an operational-plane
// check. The sections below now read real analytics, but only organization-level aggregates: the
// endpoints expose no person, attendee, or meeting identifier, and each one gates on the caller's
// org grant before reading anything.
@Component({
  selector: 'lfx-org-meetings',
  imports: [
    PageHeaderComponent,
    OrgMeetingsTimeRangeComponent,
    OrgMeetingsKpiCardsComponent,
    OrgMeetingsThisWeekComponent,
    OrgMeetingsSpendBreakdownComponent,
    OrgMeetingsInfluenceComponent,
    EmptyStateComponent,
    OrgLensEmptyStateComponent,
    SkeletonModule,
  ],
  templateUrl: './org-meetings.component.html',
})
export class OrgMeetingsComponent {
  private readonly accountContext = inject(AccountContextService);
  // The company on screen: the selected account, or a CDP company (`/company/{CDP id}/meetings`, lfx-self-serve#6616).
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  // Simple WritableSignals
  // The dropdown's model spans all nine ranges; only the seven the warehouse is built for are
  // selectable (the rest are disabled below and rejected by the endpoints).
  protected readonly timeRange = signal<OrgMeetingsTimeRange>(ORG_MEETINGS_DEFAULT_TIME_RANGE);

  // Configuration
  protected readonly notAvailableLabel = ORG_ENGAGEMENT_NOT_AVAILABLE_LABEL;
  protected readonly notMeasuredReason = CDP_COMPANY_ENGAGEMENT_NOT_MEASURED_REASON;
  protected readonly estimateNote = CDP_COMPANY_ENGAGEMENT_ESTIMATE_NOTE;
  protected readonly unsupportedTimeRanges: OrgMeetingsTimeRange[] = ORG_MEETINGS_TIME_RANGES.filter((range) => !isSupportedOrgMeetingsTimeRange(range));

  // Complex computed
  // Spec 053 — the page-level state replacing the page (`could-not-load`, `staff-check-failed`,
  // `no-organization`), or null when the page renders (FR-016). Reused below so a caller with no
  // persona-seeded organizations (who never triggers the nav fetch) isn't stuck waiting on
  // `orgNavigationService.loaded()` forever.
  /**
   * A CDP company (lfx-self-serve#6616): LF staff only, one company with no role grants, so no account page state applies
   * to it; the CDP shell decides its page. Its figures are estimates credited from its people's affiliations.
   */
  protected readonly isCdp = this.lensCompany.isCdp;
  /** False only for a CDP company the credit layer never credits records to: its figures do not exist, not even as zero. */
  protected readonly engagementMeasured = computed(() => this.lensCompany.company().engagementMeasured);
  protected readonly description = computed(() => (this.isCdp() ? ORG_MEETINGS_CDP_PAGE_DESCRIPTION : ORG_MEETINGS_PAGE_DESCRIPTION));
  protected readonly pageState = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  protected readonly hasPageState = computed(() => this.pageState() !== null);
  protected readonly correlationId = this.orgRoleGrantsService.correlationId;

  // True once every fetch that can populate `selectedAccount` has settled — either a page-level
  // state replaces the page (short-circuits without waiting on nav), or role grants + personas +
  // org-navigation's default-org selection have all returned. Without waiting on org-navigation
  // too, a direct writer/auditor whose persona response has no organizations could see a one-tick
  // flash of the no-company empty state before `/api/nav/org-items` populates `selectedAccount`.
  // Mirrors org-projects.component.ts's `orgContextLoaded` gate.
  protected readonly loaded: Signal<boolean> = computed(() => this.isCdp() || this.hasPageState() || this.emptyState.pageReady());

  // Either identifier counts as "selected": a fresh persona seed can have `uid` but an empty
  // `accountId` pending Snowflake enrichment, while a cookie-restored stub (account-context.service.ts)
  // can have `uid` set with `accountId` still empty. Checking only one leaves a validly-selected
  // company on the empty state, per the same gate in org-overview.component.ts.
  protected readonly hasCompany: Signal<boolean> = computed(
    () => this.isCdp() || !!this.accountContext.selectedAccount().uid || !!this.accountContext.selectedAccount().accountId
  );

  // Every section keys off the analytics account id, not the uid. A cookie-restored selection can
  // carry a uid with the accountId still pending, and the canonical-record fetch that resolves it
  // fails silently by design — so once the org context has settled without one, the sections would
  // otherwise sit on their loading skeletons indefinitely with nothing on screen to say why.
  protected readonly hasAnalyticsId: Signal<boolean> = computed(() => !!this.lensCompany.company().key);

  // Children take the narrowed range, so "only a served window reaches the endpoint" is enforced by
  // the type rather than by the dropdown alone. The fallback is unreachable while the unsupported
  // options stay disabled, and exists so a future dropdown regression degrades to the default window
  // instead of a 400.
  protected readonly servedTimeRange: Signal<OrgMeetingsSupportedTimeRange> = computed(() => {
    const range = this.timeRange();
    return isSupportedOrgMeetingsTimeRange(range) ? range : ORG_MEETINGS_DEFAULT_TIME_RANGE;
  });

  /** FR-013 — a section's "Reset filters" puts the shared time range back to the default window. */
  protected resetTimeRange(): void {
    this.timeRange.set(ORG_MEETINGS_DEFAULT_TIME_RANGE);
  }
}
