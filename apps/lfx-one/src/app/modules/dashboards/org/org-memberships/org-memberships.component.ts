// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal, type Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE, ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE } from '@lfx-one/shared/constants';
import { parseLocalDateString } from '@lfx-one/shared/utils';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, filter, of, startWith, switchMap, take, tap } from 'rxjs';
import { TooltipModule } from 'primeng/tooltip';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { SkeletonModule } from 'primeng/skeleton';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensMembershipsService } from '@services/org-lens-memberships.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { CardComponent } from '@components/card/card.component';
import { SelectComponent } from '@components/select/select.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { TableComponent } from '@components/table/table.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import type {
  OrgActiveMembershipsResponse,
  OrgDiscoverOpportunitiesResponse,
  OrgExpiredMembership,
  OrgExpiredMembershipsResponse,
  OrgMembershipsPageState,
  OrgMembershipTab,
  OrgDropdownOption,
  OrgActiveMembership,
  OrgLensRowOrganization,
  ActiveMembershipRow,
  ExpiredMembershipRow,
  DiscoverOpportunityRow,
} from '@lfx-one/shared/interfaces';
import { foundationInitials, foundationLogoSquareClasses } from '../components/org-overview-foundations-and-projects/helpers/foundation-logo.helper';
import { environment } from '@environments/environment';
import { MembershipProjectsDrawerComponent } from './components/membership-projects-drawer/membership-projects-drawer.component';

@Component({
  selector: 'lfx-org-memberships',
  standalone: true,
  imports: [
    PageHeaderComponent,
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    TableComponent,
    TooltipModule,
    SelectModule,
    SelectComponent,
    InputTextModule,
    SkeletonModule,
    CardComponent,
    EmptyStateComponent,
    OrgLensEmptyStateComponent,
    OpenIntercomDirective,
    MembershipProjectsDrawerComponent,
  ],
  templateUrl: './org-memberships.component.html',
})
export class OrgMembershipsComponent {
  private readonly accountContext = inject(AccountContextService);
  private readonly orgLens = inject(OrgLensNavigationService);
  private readonly membershipsService = inject(OrgLensMembershipsService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  // Page-level state (e.g. `contractor-no-grant`, `could-not-load`) replacing the page, or null when it renders.
  protected readonly pageState = this.emptyState.pageState;
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];
  protected readonly correlationId = this.orgRoleGrantsService.correlationId;

  protected readonly activeTab = signal<OrgMembershipTab>('active');
  protected readonly retryTrigger = signal(0);

  private readonly allTabs = [
    { id: 'active' as const, label: 'Active', icon: 'fa-light fa-circle-check' },
    { id: 'expired' as const, label: 'Expired', icon: 'fa-light fa-clock-rotate-left' },
    { id: 'discover' as const, label: 'Discover', icon: 'fa-light fa-magnifying-glass' },
  ];

  protected readonly tabs = computed(() => (this.isRollUp() ? this.allTabs.filter((tab) => tab.id !== 'discover') : this.allTabs));

  private readonly allTiers = signal<string[]>([]);

  protected readonly tierOptions: Signal<OrgDropdownOption[]> = computed(() => this.initTierOptions());

  protected readonly renewalOptions: OrgDropdownOption[] = [
    { label: 'All Renewals', value: '' },
    { label: 'Renewing in 90 Days', value: '90' },
    { label: 'Renewing in 30 Days', value: '30' },
  ];

  protected readonly companyName = computed(() => this.accountContext.selectedAccount()?.accountName ?? '');

  protected readonly orgUid = computed(() => this.accountContext.selectedAccount()?.uid ?? '');

  protected readonly isRollUp = this.accountContext.isRollUp;

  protected readonly companyFilterForm = new FormGroup({
    company: new FormControl('', { nonNullable: true }),
    expiredCompany: new FormControl('', { nonNullable: true }),
  });

  /** Org Projects side panel: the row whose count was clicked, and the panel's open state. */
  protected readonly projectsDrawerVisible = signal(false);
  protected readonly activeProjectsRow = signal<ActiveMembershipRow | null>(null);

  protected readonly searchTerm = signal('');
  protected readonly selectedTier = signal('');
  protected readonly selectedRenewal = signal('');
  protected readonly expiredSearchTerm = signal('');

  private readonly selectedOrgUid$ = toObservable(computed(() => this.accountContext.selectedAccount()?.uid));

  private readonly fetchError = signal(false);
  private readonly fetchLoading = signal(true);

  private readonly searchTerm$ = toObservable(this.searchTerm).pipe(debounceTime(300), distinctUntilChanged());
  private readonly selectedTier$ = toObservable(this.selectedTier).pipe(distinctUntilChanged());
  private readonly selectedRenewal$ = toObservable(this.selectedRenewal).pipe(distinctUntilChanged());
  private readonly selectedCompany$ = this.companyFilterForm.controls.company.valueChanges.pipe(startWith(''), distinctUntilChanged());
  private readonly retryTrigger$ = toObservable(this.retryTrigger);

  private readonly activeResponse$ = combineLatest([
    this.selectedOrgUid$.pipe(filter((id): id is string => !!id)),
    this.searchTerm$,
    this.selectedTier$,
    this.selectedRenewal$,
    this.selectedCompany$,
    this.retryTrigger$,
  ]).pipe(
    tap(() => {
      this.fetchLoading.set(true);
      this.fetchError.set(false);
    }),
    switchMap(([id, search, tier, renewal, company]) =>
      this.membershipsService
        .getActiveMemberships(id, {
          search: search || undefined,
          tier: tier || undefined,
          renewal: renewal || undefined,
          company: (this.isRollUp() && company) || undefined,
        })
        .pipe(
          catchError(() => {
            this.fetchError.set(true);
            this.fetchLoading.set(false);
            return of(null);
          })
        )
    ),
    tap((response) => {
      this.fetchLoading.set(false);
      if (response) {
        const tiers = [...new Set(response.memberships.map((m) => m.membershipTier))].sort();
        this.allTiers.set(tiers);
      }
    })
  );

  protected readonly activeData = toSignal<OrgActiveMembershipsResponse | null>(this.activeResponse$, { initialValue: null });
  protected readonly summary = computed(() => this.activeData()?.summary);
  protected readonly memberships: Signal<ActiveMembershipRow[]> = computed(() => this.initMemberships());
  protected readonly companyOptions: Signal<OrgDropdownOption[]> = computed(() => this.initCompanyOptions(this.activeData()?.organizations));

  protected readonly activeState: Signal<OrgMembershipsPageState> = computed(() => this.initActiveState());

  private readonly expiredLoading = signal(false);
  private readonly expiredError = signal(false);
  private readonly expiredData = signal<OrgExpiredMembershipsResponse | null>(null);
  private expiredRequestId = 0;

  protected readonly expiredMemberships: Signal<ExpiredMembershipRow[]> = computed(() => this.initExpiredMemberships());
  protected readonly expiredCompanyOptions: Signal<OrgDropdownOption[]> = computed(() => this.initCompanyOptions(this.expiredData()?.organizations));

  protected readonly expiredState: Signal<OrgMembershipsPageState> = computed(() => this.initExpiredState());

  protected readonly rollUpNotices: Signal<string[]> = computed(() => this.initRollUpNotices());

  private readonly discoverLoading = signal(false);
  private readonly discoverError = signal(false);
  private readonly discoverData = signal<OrgDiscoverOpportunitiesResponse | null>(null);

  protected readonly discoverOpportunities: Signal<DiscoverOpportunityRow[]> = computed(() => this.initDiscoverOpportunities());

  protected readonly discoverState: Signal<OrgMembershipsPageState> = computed(() => this.initDiscoverState());

  private readonly enrollmentBaseUrl = environment.urls.enrollment.replace(/\/+$/, '');

  private lastOrgUid: string | null = null;

  public constructor() {
    combineLatest([this.selectedOrgUid$.pipe(filter((id): id is string => !!id)), toObservable(this.activeTab)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([orgUid, tab]) => {
        if (this.lastOrgUid && this.lastOrgUid !== orgUid) {
          // Invalidates any pending Expired request, so a round trip back to this org can't land its stale response.
          this.expiredRequestId++;
          this.expiredData.set(null);
          this.discoverData.set(null);
          this.companyFilterForm.controls.company.setValue('');
          this.companyFilterForm.controls.expiredCompany.setValue('', { emitEvent: false });
          // The Org Projects panel holds a row captured on click, while its orgUid input tracks the
          // live selection — leaving it open across a switch would refetch the new org's projects
          // under the previous org's foundation name and count (foundation ids are shared).
          this.projectsDrawerVisible.set(false);
          this.activeProjectsRow.set(null);
        }
        this.lastOrgUid = orgUid;
        if (tab === 'discover' && this.isRollUp()) {
          this.activeTab.set('active');
          return;
        }
        if (tab === 'expired' && !this.expiredData()) this.fetchExpired(orgUid);
        if (tab === 'discover' && !this.discoverData()) this.fetchDiscover(orgUid);
      });

    this.companyFilterForm.controls.expiredCompany.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const orgUid = this.accountContext.selectedAccount()?.uid;
      if (orgUid) this.fetchExpired(orgUid);
    });
  }

  protected switchTab(tab: OrgMembershipTab): void {
    this.activeTab.set(tab);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs().map((t) => t.id);
    const idx = ids.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (idx + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (idx - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next !== null) {
      event.preventDefault();
      this.switchTab(ids[next]);
      if (typeof document !== 'undefined') {
        (document.getElementById(`memberships-tab-trigger-${ids[next]}`) as HTMLElement | null)?.focus();
      }
    }
  }

  protected openProjectsDrawer(membership: ActiveMembershipRow): void {
    this.activeProjectsRow.set(membership);
    this.projectsDrawerVisible.set(true);
  }

  protected retry(): void {
    this.retryTrigger.update((v) => v + 1);
  }

  protected retryExpired(): void {
    const orgUid = this.accountContext.selectedAccount()?.uid;
    if (orgUid) this.fetchExpired(orgUid);
  }

  protected retryDiscover(): void {
    const orgUid = this.accountContext.selectedAccount()?.uid;
    if (orgUid) this.fetchDiscover(orgUid);
  }

  // --- Private init methods for multi-line computed() (component-organization convention) ---

  private initTierOptions(): OrgDropdownOption[] {
    return [{ label: 'All Membership Levels', value: '' }, ...this.allTiers().map((t) => ({ label: t, value: t }))];
  }

  private initActiveState(): OrgMembershipsPageState {
    if (this.fetchLoading()) return 'loading';
    if (this.fetchError()) return 'error';
    const data = this.activeData();
    if (!data || data.memberships.length === 0) return 'empty';
    return 'ready';
  }

  private initCompanyOptions(organizations: OrgLensRowOrganization[] | undefined): OrgDropdownOption[] {
    return [
      { label: 'All Companies', value: '' },
      ...(organizations ?? []).map((organization) => ({ label: organization.name, value: organization.accountId })),
    ];
  }

  private membershipLink(membership: OrgActiveMembership): string[] | null {
    if (!membership.foundationSlug) return null;
    if (membership.organization) return ['/company', membership.organization.accountId, 'memberships', membership.foundationSlug];
    return this.orgLens.orgLensLink('memberships', membership.foundationSlug);
  }

  private initMemberships(): ActiveMembershipRow[] {
    const memberships = this.activeData()?.memberships ?? [];
    const ordered = this.isRollUp()
      ? [...memberships].sort(
          (a, b) =>
            (a.foundationName ?? '').localeCompare(b.foundationName ?? '', 'en-US') ||
            (a.foundationId ?? '').localeCompare(b.foundationId ?? '', 'en-US') ||
            (a.organization?.name ?? '').localeCompare(b.organization?.name ?? '', 'en-US')
        )
      : memberships;
    return ordered.map((m) => ({
      ...m,
      // Hoisted from the template: a method call there allocates a new command array per row on every change-detection pass (frontend-checklist §4).
      membershipLink: this.membershipLink(m),
      foundationLinkLabel: m.organization ? `${m.foundationName} membership of ${m.organization.name}` : null,
      initials: foundationInitials(m.foundationName),
      tierRange: `${this.formatDateShort(m.tierStartDate)} – ${this.formatDateShort(m.tierEndDate)}`,
      memberSinceFormatted: this.formatDateShort(m.memberSince),
    }));
  }

  private initRollUpNotices(): string[] {
    if (!this.isRollUp()) return [];
    const coverage = (this.activeTab() === 'expired' ? this.expiredData() : this.activeData())?.rollUp;
    if (!coverage) return [];
    return [...(coverage.excludedCount > 0 ? [ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE] : []), ...(!coverage.complete ? [ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE] : [])];
  }

  private initExpiredMemberships(): ExpiredMembershipRow[] {
    const data = this.expiredData();
    if (!data) return [];
    let rows = data.memberships;
    const search = this.expiredSearchTerm().toLowerCase();
    if (search) {
      rows = rows.filter((m) => m.foundationName.toLowerCase().includes(search));
    }
    return rows.map((m) => ({
      ...m,
      initials: foundationInitials(m.foundationName),
      logoClasses: foundationLogoSquareClasses(m.foundationId),
      expirationDateFormatted: this.formatDateFull(m.expirationDate),
      tierStartFormatted: this.formatDateFull(m.tierStartDate),
      tierEndFormatted: this.formatDateFull(m.tierEndDate),
      renewUrl: this.buildEnrollmentUrl(m.foundationSlug),
      activeSiblingsLabel: this.activeSiblingsLabel(m),
      supportMessage: m.organization ? `Hi, I need help with ${m.organization.name}'s expired ${m.foundationName} membership.` : undefined,
    }));
  }

  private activeSiblingsLabel(membership: OrgExpiredMembership): string | null {
    if (!membership.organization || !membership.activeSiblings?.length) return null;
    const names = membership.activeSiblings.map((sibling) => sibling.name).join(', ');
    return `${membership.organization.name}'s membership in ${membership.foundationName} has expired. Still active through ${names}.`;
  }

  private initExpiredState(): OrgMembershipsPageState {
    if (this.expiredLoading()) return 'loading';
    if (this.expiredError()) return 'error';
    if (!this.expiredData() || this.expiredMemberships().length === 0) return 'empty';
    return 'ready';
  }

  private initDiscoverOpportunities(): DiscoverOpportunityRow[] {
    const data = this.discoverData();
    if (!data) return [];
    return data.opportunities.map((o) => ({
      ...o,
      initials: foundationInitials(o.foundationName),
      logoClasses: foundationLogoSquareClasses(o.foundationId),
      joinUrl: this.buildEnrollmentUrl(o.foundationSlug),
    }));
  }

  private initDiscoverState(): OrgMembershipsPageState {
    if (this.discoverLoading()) return 'loading';
    if (this.discoverError()) return 'error';
    if (!this.discoverData() || this.discoverOpportunities().length === 0) return 'empty';
    return 'ready';
  }

  private formatDateShort(dateString: string | null): string {
    if (!dateString) return '—';
    try {
      return parseLocalDateString(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
    } catch {
      return dateString;
    }
  }

  private formatDateFull(dateString: string | null): string {
    if (!dateString) return '—';
    try {
      return parseLocalDateString(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return dateString;
    }
  }

  private buildEnrollmentUrl(foundationSlug: string): string {
    if (!foundationSlug) return this.enrollmentBaseUrl;
    return `${this.enrollmentBaseUrl}?project=${encodeURIComponent(foundationSlug)}`;
  }

  // --- Private fetch methods ---

  private expiredCompanyFilter(): string | undefined {
    return (this.isRollUp() && this.companyFilterForm.controls.expiredCompany.value) || undefined;
  }

  private fetchExpired(orgUid: string): void {
    this.expiredLoading.set(true);
    this.expiredError.set(false);
    const company = this.expiredCompanyFilter();
    // A request id, not the filter value: after A → B → A the first A request would match the value again.
    const requestId = ++this.expiredRequestId;
    const superseded = (): boolean => requestId !== this.expiredRequestId || this.accountContext.selectedAccount()?.uid !== orgUid;
    this.membershipsService
      .getExpiredMemberships(orgUid, undefined, company)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (superseded()) return;
          this.expiredData.set(data);
          this.expiredLoading.set(false);
        },
        error: () => {
          if (superseded()) return;
          this.expiredError.set(true);
          this.expiredLoading.set(false);
        },
      });
  }

  private fetchDiscover(orgUid: string): void {
    this.discoverLoading.set(true);
    this.discoverError.set(false);
    this.membershipsService
      .getDiscoverOpportunities(orgUid)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (this.accountContext.selectedAccount()?.uid !== orgUid) return;
          this.discoverData.set(data);
          this.discoverLoading.set(false);
        },
        error: () => {
          if (this.accountContext.selectedAccount()?.uid !== orgUid) return;
          this.discoverError.set(true);
          this.discoverLoading.set(false);
        },
      });
  }
}
