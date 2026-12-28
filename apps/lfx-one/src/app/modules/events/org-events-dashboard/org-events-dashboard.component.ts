// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, signal, Signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DialogService } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, filter, finalize, map, of, skip, switchMap, tap } from 'rxjs';

import { CardComponent } from '@components/card/card.component';
import { CardTabsBarComponent } from '@components/card-tabs-bar/card-tabs-bar.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { SelectComponent } from '@components/select/select.component';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  DEFAULT_ORG_EVENTS_SCOPE,
  DEFAULT_ORG_EVENTS_TAB_ID,
  EMPTY_ORG_EVENTS_RESPONSE,
  ORG_EVENTS_ALL_COMPANIES_LABEL,
  ORG_EVENTS_ALL_FOUNDATIONS_LABEL,
  ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES,
  ORG_EVENTS_COMPANY_QUERY_PARAM,
  ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE,
  ORG_EVENTS_FOUNDATION_QUERY_PARAM,
  ORG_EVENTS_CDP_PAGE_COPY,
  ORG_EVENTS_PAGE_COPY,
  ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE,
  ORG_EVENTS_PARTICIPATION_LABEL,
  ORG_EVENTS_PARTICIPATION_OPTIONS,
  ORG_EVENTS_PARTICIPATION_QUERY_PARAM,
  ORG_EVENTS_PARTICIPATION_TOOLTIP,
  ORG_EVENTS_PARTICIPATION_UPCOMING_NOTE,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_EVENTS_ROLL_UP_PAGE_COPY,
  ORG_EVENTS_SCOPE_LABEL,
  ORG_EVENTS_SCOPE_OPTIONS,
  ORG_EVENTS_SCOPE_QUERY_PARAM,
  ORG_EVENTS_STATUS_QUERY_PARAM,
  ORG_EVENTS_STATUS_OPTIONS,
  ORG_EVENTS_TABS,
  ORG_LENS_DEFAULT_TIME_RANGE,
  ORG_LENS_TIME_RANGE_OPTIONS,
  ORG_LENS_TIME_RANGE_QUERY_PARAM,
  VALID_ORG_EVENTS_TAB_IDS,
} from '@lfx-one/shared/constants';
import type {
  FilterPillOption,
  OrgDropdownOption,
  OrgEvent,
  OrgEventFoundationsResponse,
  OrgEventsPageCopy,
  OrgEventsParticipation,
  OrgEventsResponse,
  OrgEventsScope,
  OrgEventsSummary,
  OrgEventStatFilterId,
  OrgEventsTabId,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  PageChangeEvent,
  SortChangeEvent,
} from '@lfx-one/shared/interfaces';
import { effectiveOrgEventsParticipation, orgLensTimeRangeUrlParam } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { EventsService } from '@services/events.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import {
  readOrgEventsCompany,
  readOrgEventsFoundation,
  readOrgEventsParticipation,
  readOrgEventsScope,
  readOrgEventsStatus,
  syncOrgEventsCompanyWithUrl,
  syncOrgEventsFoundationWithUrl,
  syncOrgEventsParticipationWithUrl,
  syncOrgEventsScopeWithUrl,
  syncOrgEventsStatusWithUrl,
} from '@shared/utils/org-events-filters-url.util';
import { readOrgLensTimeRange, syncOrgLensTimeRangeWithUrl } from '@shared/utils/org-lens-time-range-url.util';

import { DiscoverEventsButtonComponent } from '../components/discover-events-button/discover-events-button.component';
import { EventAttendeesDrawerComponent } from './components/event-attendees-drawer/event-attendees-drawer.component';
import { EventSpeakersDrawerComponent } from './components/event-speakers-drawer/event-speakers-drawer.component';
import { OrgEventsTableComponent } from './components/org-events-table/org-events-table.component';
import { OrgEventsCodesService } from './org-events-codes.service';

@Component({
  selector: 'lfx-org-events-dashboard',
  imports: [
    PageHeaderComponent,
    FormsModule,
    ReactiveFormsModule,
    CardComponent,
    CardTabsBarComponent,
    OrgLensEmptyStateComponent,
    SelectModule,
    SelectComponent,
    InputTextModule,
    SkeletonModule,
    DiscoverEventsButtonComponent,
    EventAttendeesDrawerComponent,
    EventSpeakersDrawerComponent,
    OrgEventsTableComponent,
  ],
  providers: [OrgEventsCodesService, DialogService],
  templateUrl: './org-events-dashboard.component.html',
})
export class OrgEventsDashboardComponent {
  // === Private injections ===
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly accountContext = inject(AccountContextService);
  // The company on screen: the selected account, or a CDP company (`/company/{CDP id}/events`, lfx-self-serve#6613).
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly eventsService = inject(EventsService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  public readonly codes = inject(OrgEventsCodesService);

  // === Public injections ===
  public readonly emptyState = inject(OrgLensEmptyStateService);

  // === Template constants ===
  public readonly timeRangeOptions = [...ORG_LENS_TIME_RANGE_OPTIONS];
  public readonly participationOptions = [...ORG_EVENTS_PARTICIPATION_OPTIONS];
  public readonly scopeOptions = [...ORG_EVENTS_SCOPE_OPTIONS];
  public readonly participationLabel = ORG_EVENTS_PARTICIPATION_LABEL;
  public readonly scopeLabel = ORG_EVENTS_SCOPE_LABEL;

  // === Filter form ===
  // Range, foundation, count and show follow `?range=`, `?foundation=`, `?participation=` and `?eventScope=` (lfx-self-serve#4598):
  // written back on change, dropped at the default, carried across tabs.
  public readonly filterForm = new FormGroup({
    timeRange: new FormControl<OrgLensTimeRange>(readOrgLensTimeRange(this.route), { nonNullable: true }),
    foundation: new FormControl<string>(readOrgEventsFoundation(this.route), { nonNullable: true }),
    participation: new FormControl<OrgEventsParticipation>(readOrgEventsParticipation(this.route), { nonNullable: true }),
    scope: new FormControl<OrgEventsScope>(readOrgEventsScope(this.route), { nonNullable: true }),
    company: new FormControl<string>(readOrgEventsCompany(this.route), { nonNullable: true }),
  });

  // === WritableSignals ===
  public readonly attendeesDrawerVisible = signal(false);
  public readonly speakersDrawerVisible = signal(false);
  public readonly activeDrawerEvent = signal<OrgEvent | null>(null);
  public readonly searchTerm = signal('');
  public readonly selectedStatus = signal<string | null>(readOrgEventsStatus(this.route));
  public readonly upcomingEventsLoading = signal(true);
  public readonly upcomingEventsPage = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });
  public readonly upcomingSortField = signal('EVENT_START_DATE');
  public readonly upcomingSortOrder = signal<'ASC' | 'DESC'>('ASC');
  public readonly pastEventsLoading = signal(true);
  public readonly pastEventsPage = signal<PageChangeEvent>({ offset: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE });
  public readonly pastSortField = signal('EVENT_START_DATE');
  public readonly pastSortOrder = signal<'ASC' | 'DESC'>('DESC');
  public readonly summaryLoadFailed = signal(false);
  public readonly upcomingLoadFailed = signal(false);
  public readonly pastLoadFailed = signal(false);
  private readonly retryCount = signal(0);
  // The events list's own total per tab: a page past its end answers 0.
  private readonly upcomingListTotal = signal(0);
  private readonly pastListTotal = signal(0);
  public readonly onlyCodeEvents = signal(false);
  private readonly servedOrganizations = signal<{ accountId: string; organizations: readonly OrgLensRowOrganization[] } | null>(null);

  // === Computed / toSignal ===
  // Debounced search feeds the server-side query so typing doesn't fire a request per keystroke.
  private readonly debouncedSearchTerm = toSignal(toObservable(this.searchTerm).pipe(debounceTime(300), distinctUntilChanged()), { initialValue: '' });
  /**
   * A CDP company (lfx-self-serve#6613): LF staff only, one organization with no role grants. Its submitted talks and
   * sponsorships are not measured, so the status filter does not offer them and the table says "Not available".
   */
  public readonly isCdp = this.lensCompany.isCdp;
  // The key the Events reads take: the selected account's id, or the CDP id.
  public readonly companyKey = computed(() => this.lensCompany.company().key);
  public readonly companyName = computed(() => this.lensCompany.company().name ?? '');
  public readonly isRollUp = computed(() => !this.isCdp() && this.accountContext.isRollUp());
  public readonly statusOptions = computed(() =>
    this.isCdp() ? ORG_EVENTS_STATUS_OPTIONS.filter((option) => !ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES.has(option.value ?? '')) : ORG_EVENTS_STATUS_OPTIONS
  );
  // A status the company is not measured on (a CDP company opened from a shared address) reads as no status.
  private readonly effectiveStatus = computed(() => {
    const status = this.selectedStatus();
    return status && this.isCdp() && ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES.has(status) ? null : status;
  });
  public readonly pageCopy: Signal<OrgEventsPageCopy> = computed(() => {
    if (this.isCdp()) return ORG_EVENTS_CDP_PAGE_COPY;
    return this.isRollUp() ? ORG_EVENTS_ROLL_UP_PAGE_COPY : ORG_EVENTS_PAGE_COPY;
  });
  // Spec 053 / #2961 — the page-level state replacing the page (`could-not-load`, `staff-check-failed`,
  // `contractor-no-grant`, `no-organization`), or null when the page renders.
  // A CDP company's page is decided by the CDP shell, so no account page state applies to it.
  public readonly pageState = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  public readonly settled = computed(() => this.isCdp() || this.emptyState.settled());
  public readonly correlationId = this.orgRoleGrantsService.correlationId;
  // The page's content, its org-naming title and its fetches wait for the classifier and never appear
  // behind a page-level state: a refused caller's reads would only fail and toast "Failed to load".
  public readonly contentVisible = computed(() => this.settled() && this.pageState() === null);
  public readonly activeTab: Signal<OrgEventsTabId> = this.initActiveTab();
  // The pickers, undebounced: each one drives the reads.
  private readonly timeRange: Signal<OrgLensTimeRange> = toSignal(this.filterForm.controls.timeRange.valueChanges, {
    initialValue: this.filterForm.controls.timeRange.value,
  });
  private readonly foundation: Signal<string> = toSignal(this.filterForm.controls.foundation.valueChanges, {
    initialValue: this.filterForm.controls.foundation.value,
  });
  private readonly participation: Signal<OrgEventsParticipation> = toSignal(this.filterForm.controls.participation.valueChanges, {
    initialValue: this.filterForm.controls.participation.value,
  });
  private readonly scope: Signal<OrgEventsScope> = toSignal(this.filterForm.controls.scope.valueChanges, {
    initialValue: this.filterForm.controls.scope.value,
  });
  private readonly effectiveScope = computed<OrgEventsScope>(() => (this.isRollUp() ? DEFAULT_ORG_EVENTS_SCOPE : this.scope()));
  private readonly company: Signal<string> = toSignal(this.filterForm.controls.company.valueChanges, {
    initialValue: this.filterForm.controls.company.value,
  });
  private readonly currentServedOrganizations = computed<readonly OrgLensRowOrganization[] | null>(() => {
    const served = this.servedOrganizations();
    return this.isRollUp() && served?.accountId === this.companyKey() ? served.organizations : null;
  });
  public readonly effectiveCompany = computed(() => {
    const company = this.company();
    const served = this.currentServedOrganizations();
    return company && served?.some((organization) => organization.accountId === company) ? company : '';
  });
  // Until the roll-up's companies are known, neither a picked Company nor All Companies can be checked.
  private readonly companyUnresolved = computed(() => this.isRollUp() && this.currentServedOrganizations() === null);
  public readonly companyOptions: Signal<OrgDropdownOption[]> = computed(() => [
    { label: ORG_EVENTS_ALL_COMPANIES_LABEL, value: '' },
    ...(this.currentServedOrganizations() ?? []).map((organization) => ({ label: organization.name, value: organization.accountId })),
  ]);
  // Count reads registrations on the Upcoming tab, where no one has attended yet.
  private readonly effectiveParticipation = computed(() => effectiveOrgEventsParticipation(this.participation(), this.activeTab() === 'past'));
  // The codes of the tab on screen: a code on a past event counts on the Past tab only (#7832).
  public readonly tabCodes = computed(() => this.codes.codesFor(this.activeTab() === 'past'));
  public readonly expiringCount = computed(() => this.codes.expiringSoon(this.tabCodes()));
  private readonly showOnlyCodes = computed(() => this.onlyCodeEvents() && this.tabCodes().length > 0);
  public readonly codeCells = computed(() => (this.tabCodes().length > 0 ? this.codes.cells() : null));
  // What the tiles and the foundation options read: not the tab, search or status.
  private readonly tileFilters = computed(() => ({
    ...(this.codes.eventIds().length > 0 ? { codeEvents: this.codes.eventIds() } : {}),
    eventScope: this.effectiveScope(),
    foundation: this.foundation(),
    range: this.timeRange(),
    company: this.effectiveCompany(),
  }));
  public readonly foundationsResponse: Signal<OrgEventFoundationsResponse | null> = this.initFoundationsResponse();
  public readonly foundationOptions: Signal<OrgDropdownOption[]> = computed(() => [
    { label: ORG_EVENTS_ALL_FOUNDATIONS_LABEL, value: '' },
    ...(this.foundationsResponse()?.data ?? []).map((foundation) => ({ label: foundation.name, value: foundation.id })),
  ]);
  public readonly isPastTab = computed(() => this.activeTab() === 'past');
  public readonly countDisabledTitle = computed(() => (this.isPastTab() ? null : ORG_EVENTS_PARTICIPATION_UPCOMING_NOTE));
  public readonly countTooltip = computed(() =>
    this.isPastTab() ? ORG_EVENTS_PARTICIPATION_TOOLTIP[this.participation()] : ORG_EVENTS_PARTICIPATION_UPCOMING_NOTE
  );
  public readonly canClearFilters = computed(
    () =>
      this.searchTerm() !== '' ||
      this.showOnlyCodes() ||
      this.selectedStatus() !== null ||
      this.timeRange() !== ORG_LENS_DEFAULT_TIME_RANGE ||
      this.foundation() !== '' ||
      this.company() !== '' ||
      this.participation() !== DEFAULT_ORG_EVENTS_PARTICIPATION ||
      this.effectiveScope() !== DEFAULT_ORG_EVENTS_SCOPE
  );
  private readonly servedSummary: Signal<{ company: string; summary: OrgEventsSummary } | null> = this.initEventsSummary();
  public readonly eventsSummary = computed<OrgEventsSummary | null>(() => {
    const served = this.servedSummary();
    return served && !this.companyUnresolved() && served.company === this.effectiveCompany() ? served.summary : null;
  });
  public readonly rollUpNotices = computed<string[]>(() => {
    const coverage = this.isRollUp() ? this.eventsSummary()?.rollUp : undefined;
    if (!coverage) return [];
    return [...(coverage.excludedCount > 0 ? [ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE] : []), ...(!coverage.complete ? [ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE] : [])];
  });
  public readonly upcomingAttendeesCaption = computed(
    () => `${ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE.registered} ${ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE}`
  );
  public readonly pastAttendeesCaption = computed(
    () => `${ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE[this.participation()]} ${ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE}`
  );
  public readonly drawerParticipation = this.effectiveParticipation;
  public readonly upcomingEvents: Signal<OrgEventsResponse> = this.initEventsPipeline({
    tab: 'upcoming',
    page: this.upcomingEventsPage,
    sortField: this.upcomingSortField,
    sortOrder: this.upcomingSortOrder,
    loading: this.upcomingEventsLoading,
    loadFailed: this.upcomingLoadFailed,
    listTotal: this.upcomingListTotal,
    isPast: false,
  });
  public readonly pastEvents: Signal<OrgEventsResponse> = this.initEventsPipeline({
    tab: 'past',
    page: this.pastEventsPage,
    sortField: this.pastSortField,
    sortOrder: this.pastSortOrder,
    loading: this.pastEventsLoading,
    loadFailed: this.pastLoadFailed,
    listTotal: this.pastListTotal,
    isPast: true,
  });
  public readonly upcomingRows = computed(() => this.withCodeRows(this.upcomingEvents(), false));
  public readonly pastRows = computed(() => this.withCodeRows(this.pastEvents(), true));
  public readonly shareEventIds = computed(() => this.codes.shareableIds(this.upcomingRows().data));
  public readonly tabPillOptions = computed<FilterPillOption[]>(() => {
    const summary = this.eventsSummary();
    return ORG_EVENTS_TABS.map((tab) => {
      let count: number | null = null;
      if (summary !== null) {
        count = tab.id === 'upcoming' ? summary.upcomingEvents : summary.pastEvents;
      }
      return { id: tab.id, label: count !== null ? `${tab.label} (${count})` : tab.label };
    });
  });

  public constructor() {
    this.codes.connect(computed(() => (this.contentVisible() && !this.isRollUp() && !this.isCdp() ? this.companyKey() || null : null)));
    toObservable(this.showOnlyCodes)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
        this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
      });
    // A new company starts on page 1: a page past the end of its list answers total 0.
    combineLatest([
      toObservable(this.companyKey),
      toObservable(this.debouncedSearchTerm),
      toObservable(this.selectedStatus),
      toObservable(this.tileFilters),
      toObservable(this.participation),
    ])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
        this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
      });

    syncOrgLensTimeRangeWithUrl(this.filterForm.controls.timeRange, this.route, this.router);
    syncOrgEventsFoundationWithUrl(this.filterForm.controls.foundation, this.route, this.router);
    syncOrgEventsParticipationWithUrl(this.filterForm.controls.participation, this.route, this.router);
    syncOrgEventsScopeWithUrl(this.filterForm.controls.scope, this.route, this.router);
    syncOrgEventsCompanyWithUrl(this.filterForm.controls.company, this.route, this.router);
    syncOrgEventsStatusWithUrl(this.selectedStatus, this.route, this.router);

    // A status a CDP company is not measured on (opened from a shared address) is dropped, so the select, the URL and the filters agree.
    toObservable(this.isCdp)
      .pipe(takeUntilDestroyed())
      .subscribe((isCdp) => {
        const status = this.selectedStatus();
        if (isCdp && status && ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES.has(status)) this.selectedStatus.set(null);
      });

    // Count is disabled on the Upcoming tab (it always counts registrations); the picked value is kept for the Past tab.
    toObservable(this.isPastTab)
      .pipe(takeUntilDestroyed())
      .subscribe((isPast) => {
        const control = this.filterForm.controls.participation;
        if (isPast) control.enable({ emitEvent: false });
        else control.disable({ emitEvent: false });
      });

    // A foundation the options no longer offer (another "Show") is cleared once the options have loaded.
    toObservable(this.foundationsResponse)
      .pipe(
        filter((response): response is OrgEventFoundationsResponse => response !== null),
        takeUntilDestroyed()
      )
      .subscribe((response) => {
        const selected = this.filterForm.controls.foundation.value;
        if (selected && response.data.length > 0 && !response.data.some((foundation) => foundation.id === selected))
          this.filterForm.controls.foundation.setValue('');
      });

    toObservable(
      computed(() => ({
        visible: this.contentVisible(),
        rollUp: this.isRollUp(),
        served: this.currentServedOrganizations(),
        company: this.company(),
      }))
    )
      .pipe(takeUntilDestroyed())
      .subscribe(({ visible, rollUp, served, company }) => {
        if (!visible || !company) return;
        if (!rollUp || (served && !served.some((organization) => organization.accountId === company))) this.filterForm.controls.company.setValue('');
      });
  }

  // === Public methods ===
  // Stat cards are tab shortcuts: Upcoming/Total jump to the upcoming tab, Past to the past tab.
  public onStatCardClick(id: OrgEventStatFilterId): void {
    this.switchTab(id === 'past' ? 'past' : 'upcoming');
  }

  /** Every filter back to its default; the URL-backed ones reset through one URL write and the pickers follow it, `tab` is kept. */
  public clearFilters(): void {
    this.searchTerm.set('');
    this.onlyCodeEvents.set(false);
    // The navigation below drops ?status=, and the address subscription then clears the picker, so no status-only navigation races it.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        [ORG_LENS_TIME_RANGE_QUERY_PARAM]: orgLensTimeRangeUrlParam(ORG_LENS_DEFAULT_TIME_RANGE),
        [ORG_EVENTS_FOUNDATION_QUERY_PARAM]: null,
        [ORG_EVENTS_PARTICIPATION_QUERY_PARAM]: null,
        [ORG_EVENTS_SCOPE_QUERY_PARAM]: null,
        [ORG_EVENTS_COMPANY_QUERY_PARAM]: null,
        [ORG_EVENTS_STATUS_QUERY_PARAM]: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  public switchTab(tabId: string): void {
    if (!VALID_ORG_EVENTS_TAB_IDS.has(tabId as OrgEventsTabId)) {
      return;
    }
    if (tabId === this.activeTab()) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tabId === DEFAULT_ORG_EVENTS_TAB_ID ? null : tabId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  public onAttendeesClick(event: OrgEvent): void {
    this.activeDrawerEvent.set(event);
    this.speakersDrawerVisible.set(false);
    this.attendeesDrawerVisible.set(true);
  }

  public onSpeakersClick(event: OrgEvent): void {
    this.activeDrawerEvent.set(event);
    this.attendeesDrawerVisible.set(false);
    this.speakersDrawerVisible.set(true);
  }

  public toggleOnlyCodeEvents(): void {
    this.onlyCodeEvents.update((only) => !only);
  }

  public retryLoad(): void {
    this.retryCount.update((count) => count + 1);
  }

  public onUpcomingPageChange(event: PageChangeEvent): void {
    this.upcomingEventsLoading.set(true);
    this.upcomingEventsPage.set(event);
  }

  public onUpcomingSortChange(event: SortChangeEvent): void {
    if (this.upcomingSortField() === event.field) {
      this.upcomingSortOrder.set(this.upcomingSortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.upcomingSortField.set(event.field);
      this.upcomingSortOrder.set('ASC');
    }
    this.upcomingEventsPage.set({ offset: 0, pageSize: this.upcomingEventsPage().pageSize });
  }

  public onPastPageChange(event: PageChangeEvent): void {
    this.pastEventsLoading.set(true);
    this.pastEventsPage.set(event);
  }

  public onPastSortChange(event: SortChangeEvent): void {
    if (this.pastSortField() === event.field) {
      this.pastSortOrder.set(this.pastSortOrder() === 'ASC' ? 'DESC' : 'ASC');
    } else {
      this.pastSortField.set(event.field);
      this.pastSortOrder.set('ASC');
    }
    this.pastEventsPage.set({ offset: 0, pageSize: this.pastEventsPage().pageSize });
  }

  /** A coded event the list does not hold at all still has its row, on the last page of its tab (#7832). */
  private withCodeRows(response: OrgEventsResponse, isPast: boolean): OrgEventsResponse {
    // A failed read is empty, not the end of the list: its error and Retry must stay on screen.
    const failed = isPast ? this.pastLoadFailed() : this.upcomingLoadFailed();
    if (failed || this.foundation() || this.effectiveStatus()) return response;
    const extra = this.codes.unlistedRows(isPast, this.debouncedSearchTerm(), response.data, this.timeRange());
    if (extra.length === 0) return response;
    // They follow the list's own rows, a page at a time, so none falls outside a page or repeats.
    const { offset, pageSize, data } = response;
    const listTotal = response.total > 0 || offset === 0 ? response.total : (isPast ? this.pastListTotal : this.upcomingListTotal)();
    const from = Math.max(0, offset - listTotal);
    const rows = offset + data.length >= listTotal ? extra.slice(from, from + pageSize - data.length) : [];
    return { ...response, data: [...data, ...rows], total: listTotal + extra.length };
  }

  // === Private initializers ===
  private initActiveTab(): Signal<OrgEventsTabId> {
    const queryParamMap = toSignal(this.route.queryParamMap, {
      initialValue: this.route.snapshot.queryParamMap,
    });
    return computed(() => {
      const raw = queryParamMap().get('tab');
      return raw && VALID_ORG_EVENTS_TAB_IDS.has(raw as OrgEventsTabId) ? (raw as OrgEventsTabId) : DEFAULT_ORG_EVENTS_TAB_ID;
    });
  }

  private initEventsSummary(): Signal<{ company: string; summary: OrgEventsSummary } | null> {
    const query$ = toObservable(
      computed(() => {
        const accountId = this.contentVisible() ? this.companyKey() : null;
        this.retryCount();
        return accountId ? { accountId, ...this.tileFilters() } : null;
      })
    );
    return toSignal(
      query$.pipe(
        filter((query): query is NonNullable<typeof query> => query !== null),
        tap(() => this.summaryLoadFailed.set(false)),
        switchMap(({ accountId, ...params }) =>
          this.eventsService.getOrgEventsSummary(accountId, params).pipe(
            tap((summary) => {
              if (summary.organizations) this.servedOrganizations.set({ accountId, organizations: summary.organizations });
            }),
            map((summary) => ({ company: params.company, summary })),
            catchError((error: unknown) => {
              console.error('Failed to load the events summary', error);
              this.summaryLoadFailed.set(true);
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }

  // Foundations with events under the picked "Show"; `null` until loaded or when the read fails.
  private initFoundationsResponse(): Signal<OrgEventFoundationsResponse | null> {
    const query$ = toObservable(
      computed(() => {
        const accountId = this.contentVisible() ? this.companyKey() : null;
        const retry = this.retryCount();
        return accountId ? { accountId, eventScope: this.effectiveScope(), codeEvents: this.codes.eventIds(), retry } : null;
      })
    ).pipe(
      distinctUntilChanged(
        (a, b) => a?.accountId === b?.accountId && a?.eventScope === b?.eventScope && a?.codeEvents === b?.codeEvents && a?.retry === b?.retry
      )
    );
    return toSignal(
      query$.pipe(
        filter((query): query is NonNullable<typeof query> => query !== null),
        switchMap(({ accountId, eventScope, codeEvents }) =>
          this.eventsService.getOrgEventFoundations(accountId, { eventScope, ...(codeEvents.length > 0 ? { codeEvents } : {}) }).pipe(
            catchError((error: unknown) => {
              console.error('Failed to load the event foundations', error);
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }

  // Shared events query pipeline for both tabs; only the active tab fetches, the inactive tab keeps its last value.
  private initEventsPipeline(opts: {
    tab: OrgEventsTabId;
    page: Signal<PageChangeEvent>;
    sortField: Signal<string>;
    sortOrder: Signal<'ASC' | 'DESC'>;
    loading: WritableSignal<boolean>;
    loadFailed: WritableSignal<boolean>;
    listTotal: WritableSignal<number>;
    isPast: boolean;
  }): Signal<OrgEventsResponse> {
    const { tab, page, sortField, sortOrder, loading, loadFailed, listTotal, isPast } = opts;
    // The query `listTotal` was read for.
    let totalQuery = '';
    return toSignal(
      toObservable(
        computed(() => {
          if (this.activeTab() !== tab) return null;
          const accountId = this.companyKey();
          if (!accountId || !this.contentVisible()) return null;
          this.retryCount();
          let companyCheck: 'pending' | 'failed' | null = null;
          if (this.companyUnresolved()) companyCheck = this.summaryLoadFailed() ? 'failed' : 'pending';
          return {
            accountId,
            companyCheck,
            ...page(),
            ...(this.codes.eventIds().length > 0 ? { codeEvents: this.codes.eventIds() } : {}),
            ...(this.showOnlyCodes() ? { onlyCodeEvents: true } : {}),
            eventScope: this.effectiveScope(),
            foundation: this.foundation(),
            company: this.effectiveCompany(),
            participation: this.effectiveParticipation(),
            // The Upcoming tab ignores the range, so a range pick does not refetch it.
            ...(isPast ? { range: this.timeRange() } : {}),
            searchQuery: this.debouncedSearchTerm() || undefined,
            status: this.effectiveStatus() ?? null,
            sortField: sortField(),
            sortOrder: sortOrder(),
          };
        })
      ).pipe(
        debounceTime(0),
        filter((params): params is NonNullable<typeof params> => params !== null),
        tap(() => loadFailed.set(false)),
        switchMap(({ accountId, companyCheck, ...params }) => {
          loading.set(true);
          if (companyCheck === 'pending') {
            return of({ ...EMPTY_ORG_EVENTS_RESPONSE, pageSize: params.pageSize, offset: params.offset });
          }
          if (companyCheck === 'failed') {
            loadFailed.set(true);
            loading.set(false);
            return of({ ...EMPTY_ORG_EVENTS_RESPONSE, pageSize: params.pageSize, offset: params.offset });
          }
          return this.eventsService.getOrgEvents(accountId, { ...params, isPast }).pipe(
            tap((response) => {
              const query = JSON.stringify({ accountId, ...params, offset: 0, pageSize: 0 });
              if (response.total > 0 || response.offset === 0) listTotal.set(response.total);
              else if (query !== totalQuery) listTotal.set(0);
              totalQuery = query;
            }),
            catchError((error: unknown) => {
              console.error(`Failed to load ${tab} events`, error);
              loadFailed.set(true);
              const { pageSize, offset } = page();
              return of({ ...EMPTY_ORG_EVENTS_RESPONSE, pageSize, offset });
            }),
            finalize(() => loading.set(false))
          );
        })
      ),
      { initialValue: EMPTY_ORG_EVENTS_RESPONSE }
    );
  }
}
