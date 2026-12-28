// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, inject, PLATFORM_ID, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  skip,
  startWith,
  Subject,
  switchMap,
  take,
  takeUntil,
  tap,
  throwError,
} from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MoreFiltersToggleComponent } from '@components/more-filters-toggle/more-filters-toggle.component';
import { OrgScopeSelectComponent } from '@components/org-scope-select/org-scope-select.component';
import { SelectComponent } from '@components/select/select.component';
import { AccountContextService } from '@services/account-context.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { readOrgScope } from '@shared/utils/org-scope-url.util';
import { runWhenRouterIdle } from '@shared/utils/router-idle.util';
import { readOrgTeamMembers } from '@shared/utils/org-team-members-url.util';

import {
  CDP_COMPANY_OFF_BY_DESIGN_REASON,
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL,
  DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT,
  DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT,
  DEFAULT_ORG_CODE_MEASURE,
  DEFAULT_ORG_COMMIT_FILTERS,
  DEFAULT_ORG_SCOPE,
  DEFAULT_ORG_TEAM_MEMBERS,
  EMPTY_ORG_ALL_EMPLOYEES_RESPONSE,
  ORG_ALL_EMPLOYEE_ACTIVITY_OPTIONS,
  ORG_ALL_EMPLOYEE_CODE_NOTE,
  ORG_ALL_EMPLOYEE_CODE_STAT_LABEL,
  ORG_ALL_EMPLOYEE_COMPANY_EMAIL_OPTIONS,
  ORG_ALL_EMPLOYEE_KEY_CONTACT_OPTIONS,
  ORG_ALL_EMPLOYEE_EMPLOYMENT_OPTIONS,
  ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE,
  ORG_ALL_EMPLOYEES_INITIAL_LIMIT,
  ORG_ALL_EMPLOYEES_EMPTY,
  ORG_ALL_EMPLOYEES_ROLL_UP_EMPTY,
  ORG_ALL_FOUNDATIONS_LABEL,
  ORG_CODE_MEASURE_DEFINITION,
  ORG_CODE_METRIC_LABEL,
  ORG_CODE_MEASURE_OPTIONS,
  ORG_CODE_METRIC_UNIT,
  ORG_EVENTS_ALL_COMPANIES_LABEL,
  ORG_EVENTS_COMPANY_EMAIL_REGISTRATIONS_NOTE,
  ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_LENS_DEFAULT_TIME_RANGE,
  ORG_LENS_TIME_RANGE_OPTIONS,
  ORG_PEOPLE_COMPANY_QUERY_PARAM,
  ORG_PEOPLE_ROLL_UP_COUNT_NOTE,
  ORG_PROJECT_SCOPE_LABEL,
  ORG_PROJECT_SCOPE_OPTIONS,
  ORG_SCOPE_CAPTION_PHRASE,
  ORG_SCOPE_CODE_ONLY_NOTE,
  ORG_SCOPE_QUERY_PARAM,
  ORG_SCOPE_ROLL_UP_CAPTION_PHRASE,
  ORG_TEAM_MEMBERS_LABEL,
  ORG_TEAM_MEMBERS_OPTIONS,
  ORG_TEAM_MEMBERS_QUERY_PARAM,
  ORG_TEAM_MEMBERS_TOOLTIP,
  ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE,
} from '@lfx-one/shared/constants';
import { matchesKeyContactFilter, orgKeyContactRolePillClass } from '@lfx-one/shared/utils';
import type {
  OrgAccessBadgeState,
  OrgAllEmployeeActivityFilter,
  OrgAllEmployeeActivityOption,
  OrgAllEmployeeCompanyEmailFilter,
  OrgAllEmployeeCompanyEmailOption,
  OrgAllEmployeeKeyContactFilter,
  OrgAllEmployeeKeyContactOption,
  OrgAllEmployeeDetail,
  OrgAllEmployeeEmploymentFilter,
  OrgAllEmployeeEmploymentOption,
  OrgAllEmployeeRow,
  OrgAllEmployeeRowVm,
  OrgAllEmployeeSortColumn,
  OrgAllEmployeeSortDirection,
  OrgAllEmployeesResponse,
  OrgAllEmployeeStats,
  OrgCodeFilterValues,
  OrgCodeMeasure,
  OrgCodeMeasureOption,
  OrgCommitFilters,
  OrgCountUnit,
  OrgDropdownOption,
  OrgKeyContactRolePillVm,
  OrgLensOrgScope,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  OrgLensTimeRangeOption,
  OrgProjectScope,
  OrgProjectScopeOption,
  OrgScopeFilter,
  OrgTeamMembersFilter,
  OrgTeamMembersOption,
} from '@lfx-one/shared/interfaces';
import {
  computeOrgAllEmployeeStats,
  foldForSearch,
  nameSearchKeys,
  orgCodeFilterValues,
  orgCommitFiltersFor,
  orgCommitFiltersUrlMatches,
  orgCommitFiltersUrlParams,
  orgLensTimeRangeUrlParam,
  orgScopeUrlParam,
  orgTeamMembersUrlParam,
  parseOrgLensTimeRange,
  parseOrgScopeFilter,
  parseOrgTeamMembersFilter,
  readOrgCommitFilters,
  sameOrgCommitFilters,
  servedOrgScopeForCaption,
} from '@lfx-one/shared/utils';

import {
  allEmployeeKeyContactRoles,
  allEmployeeRowKey,
  reconcileAllEmployeeRows,
  reconcileAllEmployeeRowsByCompany,
} from '../../helpers/all-employees-roster.helper';
import { AllEmployeesService } from '../../services/all-employees.service';

import { AllEmployeesDetailComponent } from './all-employees-detail.component';

/** All Employees tab body — filter bar, 5 stat cards, sortable table with chevron-toggled detail rows. */
@Component({
  selector: 'lfx-org-people-all-employees',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    SkeletonModule,
    TooltipModule,
    EmptyStateComponent,
    InputTextComponent,
    SelectComponent,
    OrgScopeSelectComponent,
    MoreFiltersToggleComponent,
    AllEmployeesDetailComponent,
  ],
  templateUrl: './all-employees.component.html',
})
export class AllEmployeesComponent {
  private static readonly rowClassActivity =
    'cursor-pointer border-b border-gray-100 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

  private readonly accountContext = inject(AccountContextService);
  // The company on screen: the selected account, or a CDP company (`/company/{CDP id}/people`, lfx-self-serve#2092).
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly orgScopeService = inject(OrgLensOrgScopeService);
  private readonly dataService = inject(AllEmployeesService);
  private readonly directory = inject(OrgPeopleDirectoryStateService);
  private readonly drawer = inject(PersonDetailDrawerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly initialLimit = ORG_ALL_EMPLOYEES_INITIAL_LIMIT;
  /** A CDP company (lfx-self-serve#2092): no key contacts, Company Lens Access or company addresses, so those cells and filters are unavailable. */
  protected readonly isCdp = this.lensCompany.isCdp;
  protected readonly cdpUnavailableReason = CDP_COMPANY_OFF_BY_DESIGN_REASON;
  protected readonly isRollUp = computed(() => !this.isCdp() && this.accountContext.isRollUp());
  protected readonly rollUpCountNote = ORG_PEOPLE_ROLL_UP_COUNT_NOTE;
  protected readonly eventAttendeesNote = `${ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE[DEFAULT_ORG_EVENTS_PARTICIPATION]} ${ORG_EVENTS_COMPANY_EMAIL_REGISTRATIONS_NOTE}`;

  // Spread to a mutable array so PrimeNG's mutable [options] input type accepts it without an unsafe cast.
  protected readonly employmentOptions: OrgAllEmployeeEmploymentOption[] = [...ORG_ALL_EMPLOYEE_EMPLOYMENT_OPTIONS];
  protected readonly companyEmailOptions: OrgAllEmployeeCompanyEmailOption[] = [...ORG_ALL_EMPLOYEE_COMPANY_EMAIL_OPTIONS];
  protected readonly keyContactOptions: OrgAllEmployeeKeyContactOption[] = [...ORG_ALL_EMPLOYEE_KEY_CONTACT_OPTIONS];
  protected readonly rangeOptions: OrgLensTimeRangeOption[] = [...ORG_LENS_TIME_RANGE_OPTIONS];
  protected readonly projectScopeOptions: OrgProjectScopeOption[] = [...ORG_PROJECT_SCOPE_OPTIONS];
  protected readonly projectScopeLabel = ORG_PROJECT_SCOPE_LABEL;
  protected readonly metricOptions: OrgCodeMeasureOption[] = [...ORG_CODE_MEASURE_OPTIONS];
  protected readonly teamMembersOptions: OrgTeamMembersOption[] = [...ORG_TEAM_MEMBERS_OPTIONS];
  protected readonly teamMembersLabel = ORG_TEAM_MEMBERS_LABEL;
  protected readonly orgScopeNote = ORG_SCOPE_CODE_ONLY_NOTE;
  protected readonly teamMembersTooltip = ORG_TEAM_MEMBERS_TOOLTIP;
  protected readonly teamMembersUnavailableNote = ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE;
  // The code tile counts Code Contributors whatever the code-count option; only the table's column follows the option.
  protected readonly codeStatLabel = ORG_ALL_EMPLOYEE_CODE_STAT_LABEL;
  protected readonly unclassifiedRowNote = ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE;
  // The one description element the name buttons of those rows point at, so the note is not repeated per row.
  protected readonly unclassifiedRowNoteId = 'org-people-all-employees-unclassified-note';
  protected readonly statSkeletonLabels: readonly string[] = [
    'Employees Active in Open Source',
    'In Governance',
    ORG_ALL_EMPLOYEE_CODE_STAT_LABEL,
    'Event Attendees',
    'Trainees',
  ];

  protected readonly tableSkeletonRows: readonly number[] = [0, 1, 2, 3, 4, 5];

  // The URL-backed filters as the page opened: `?employment=`, `?range=` (shared with the other People tabs and Code
  // Contributions), `?projectScope=` / `?metric=` (shared with the Contributors tab), `?teamMembers=` (shared with
  // Contributors, lfx-self-serve#4685) and `?orgScope=` (shared with the other pages with an organization scope picker:
  // Contributors, Code Contributions, Projects and Project Detail, lfx-self-serve-ops#1219). They seed the form and the
  // signals below.
  private readonly initialEmployment = AllEmployeesComponent.parseEmployment(this.route.snapshot.queryParamMap.get('employment'));
  private readonly initialCompanyEmail = AllEmployeesComponent.parseCompanyEmail(this.route.snapshot.queryParamMap.get('companyEmail'));
  private readonly initialKeyContact = AllEmployeesComponent.parseKeyContact(this.route.snapshot.queryParamMap.get('keyContact'));
  private readonly initialRange = parseOrgLensTimeRange(this.route.snapshot.queryParamMap.get('range'));
  private readonly initialFilters = readOrgCommitFilters((name) => this.route.snapshot.queryParamMap.get(name));
  private readonly initialCodeFilters = orgCodeFilterValues(this.initialFilters);
  private readonly initialTeamMembers = readOrgTeamMembers(this.route);
  private readonly initialOrgScope = readOrgScope(this.route);
  private readonly initialCompany = AllEmployeesComponent.parseCompany(this.route.snapshot.queryParamMap.get(ORG_PEOPLE_COMPANY_QUERY_PARAM));

  // The filter bar. The signals below stay the source of truth (the URL, Clear filters, an account switch and the
  // foundation clean-up write them); a control change is handed to them and they are mirrored back into the form.
  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>('', { nonNullable: true }),
    foundation: new FormControl<string>('', { nonNullable: true }),
    activity: new FormControl<OrgAllEmployeeActivityFilter>('all', { nonNullable: true }),
    employment: new FormControl<OrgAllEmployeeEmploymentFilter>(this.initialEmployment, { nonNullable: true }),
    companyEmail: new FormControl<OrgAllEmployeeCompanyEmailFilter>(this.initialCompanyEmail, { nonNullable: true }),
    keyContact: new FormControl<OrgAllEmployeeKeyContactFilter>(this.initialKeyContact, { nonNullable: true }),
    range: new FormControl<OrgLensTimeRange>(this.initialRange, { nonNullable: true }),
    projectScope: new FormControl<OrgProjectScope>(this.initialCodeFilters.projectScope, { nonNullable: true }),
    metric: new FormControl<OrgCodeMeasure>(this.initialCodeFilters.metric, { nonNullable: true }),
    teamMembers: new FormControl<OrgTeamMembersFilter>(this.initialTeamMembers, { nonNullable: true }),
    orgScope: new FormControl<OrgScopeFilter>(this.initialOrgScope, { nonNullable: true }),
    company: new FormControl<string>(this.initialCompany, { nonNullable: true }),
  });

  protected readonly searchTerm = signal<string>('');
  protected readonly selectedFoundationId = signal<string>('');
  protected readonly selectedActivity = signal<OrgAllEmployeeActivityFilter>('all');
  // Follows `?employment=` so a shared link or a back/forward step opens the same view; written back on change (default dropped from the URL).
  protected readonly selectedEmployment = signal<OrgAllEmployeeEmploymentFilter>(this.initialEmployment);
  // Follows `?companyEmail=` the same way: the rows whose company-email status (stamped by the server) matches.
  protected readonly selectedCompanyEmail = signal<OrgAllEmployeeCompanyEmailFilter>(this.initialCompanyEmail);
  // Follows `?keyContact=`: the rows holding any / no / one canonical key-contact role (lfx-self-serve#5628).
  protected readonly selectedKeyContact = signal<OrgAllEmployeeKeyContactFilter>(this.initialKeyContact);
  // A CDP company has neither filter, so both stay at their default whatever the signals hold.
  private readonly companyEmailFilter = computed(() => (this.isCdp() ? DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL : this.selectedCompanyEmail()));
  private readonly keyContactFilter = computed(() => (this.isCdp() ? DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT : this.selectedKeyContact()));
  // Follows `?range=` the same way; the roster, its tiles and the former employees are all read for this range.
  protected readonly selectedRange = signal<OrgLensTimeRange>(this.initialRange);
  // Follows `?projectScope=` / `?metric=`: the project scope picks who is listed, the code-count option (commits, merged
  // commits or all code contributions) picks the code count. Read by the BFF with the range.
  protected readonly selectedFilters = signal<OrgCommitFilters>(this.initialFilters);
  // Follows `?teamMembers=`: unless included, CDP team members' code is removed from both rosters and the code tile;
  // someone whose only engagement was code is not listed.
  protected readonly selectedTeamMembers = signal<OrgTeamMembersFilter>(this.initialTeamMembers);
  // Follows `?orgScope=`: whose code the rosters, their code columns and the code tile count — the Insights organization's
  // or every related organization's. Governance, events and training rows are not affected.
  protected readonly selectedOrgScope = signal<OrgScopeFilter>(this.initialOrgScope);
  private readonly pickedCompany = signal<string>(this.initialCompany);
  private readonly rejectedCompany = signal<{ accountId: string; company: string } | null>(null);
  private readonly organizations: Signal<readonly OrgLensRowOrganization[] | null> = computed(() => this.initOrganizations());
  private readonly selectedCompany: Signal<string> = computed(() => this.initCompany());
  private readonly requestedCompany = signal<string>('');
  protected readonly companyOptions: Signal<OrgDropdownOption[]> = computed(() => [
    { label: ORG_EVENTS_ALL_COMPANIES_LABEL, value: '' },
    ...(this.organizations() ?? []).map((organization) => ({ label: organization.name, value: organization.accountId })),
  ]);
  protected readonly isRollUpFamily = computed(() => this.isRollUp() && !this.selectedCompany());

  // Default sort: the code count (commits or code contributions, per the metric) descending.
  protected readonly sortColumn = signal<OrgAllEmployeeSortColumn>('commits');
  protected readonly sortDirection = signal<OrgAllEmployeeSortDirection>(-1);
  protected readonly limit = signal<number>(ORG_ALL_EMPLOYEES_INITIAL_LIMIT);

  // Expansion is per-(account, personKey) reset on account change → personKey is unique within an account, so keying by personKey alone is safe.
  protected readonly expansion = signal<Record<string, boolean>>({});

  // Composite `personKey::avatarUrl` tokens whose avatar image failed to load — render initials instead of a broken
  // image, declaratively (no imperative DOM access in this zoneless component). Keyed by URL (not personKey alone) so a
  // later refetch with a new/now-valid URL can render again. A plain object enables template property access (no method
  // call in the @if gate). Reset on account switch via resetAllState.
  protected readonly failedAvatarKeys = signal<Record<string, true>>({});

  // detail caches are keyed by `${accountId}:${personKey}` so an in-flight response from account A can't pollute account B's view even if the same personKey exists in both. Value types include `| undefined` so indexed access is honest in template @let bindings (tsconfig has noUncheckedIndexedAccess off).
  protected readonly detailMap = signal<Record<string, OrgAllEmployeeDetail | undefined>>({});
  protected readonly detailLoading = signal<Record<string, boolean | undefined>>({});
  protected readonly detailErrorMap = signal<Record<string, boolean | undefined>>({});

  // Retry tick — incremented to re-trigger the list fetch without changing accountId.
  protected readonly retryTrigger = signal<number>(0);

  // Cancels any in-flight detail subscription when the selected account changes; prevents stale writes and frees server work.
  private readonly detailCancel$ = new Subject<void>();

  // Seeded true: toSignal seeds EMPTY_ORG_ALL_EMPLOYEES_RESPONSE and a real fetch fires synchronously on mount.
  private readonly loadingState = signal<boolean>(true);
  private readonly fetchErrorState = signal<boolean>(false);
  // The off-roster read runs in every view (lfx-self-serve#4311, #4730): former employees are listed under "Former" and
  // "All", and under "Current" supply the stored activity of someone who is current again; people with code but no
  // employment row are listed only under "All". Seeded true like `loadingState`.
  private readonly formerLoadingState = signal<boolean>(true);
  private readonly formerErrorState = signal<boolean>(false);

  private readonly showCurrent = computed(() => this.selectedEmployment() !== 'former');
  private readonly showFormer = computed(() => this.selectedEmployment() !== 'current');
  private readonly showUnclassified = computed(() => this.selectedEmployment() === 'all');
  protected readonly selectedCodeFilters: Signal<OrgCodeFilterValues> = computed(() => orgCodeFilterValues(this.selectedFilters()));
  private readonly rosterQuery = computed(() => ({
    range: this.selectedRange(),
    filters: this.selectedFilters(),
    teamMembers: this.selectedTeamMembers(),
    orgScope: this.selectedOrgScope(),
    company: this.selectedCompany(),
  }));
  private readonly rosterQuery$ = toObservable(this.rosterQuery).pipe(
    distinctUntilChanged(
      (a, b) =>
        a.range === b.range &&
        sameOrgCommitFilters(a.filters, b.filters) &&
        a.teamMembers === b.teamMembers &&
        a.orgScope === b.orgScope &&
        a.company === b.company
    )
  );
  private readonly filterFormValue = computed(() => ({
    search: this.searchTerm(),
    foundation: this.selectedFoundationId(),
    activity: this.selectedActivity(),
    employment: this.selectedEmployment(),
    companyEmail: this.selectedCompanyEmail(),
    keyContact: this.selectedKeyContact(),
    range: this.selectedRange(),
    projectScope: this.selectedCodeFilters().projectScope,
    metric: this.selectedCodeFilters().metric,
    teamMembers: this.selectedTeamMembers(),
    orgScope: this.selectedOrgScope(),
    company: this.pickedCompany(),
  }));
  protected readonly codeColumnLabel = computed(() => ORG_CODE_METRIC_LABEL[this.selectedFilters().metric]);
  protected readonly codeColumnTooltip = computed(() => ORG_CODE_MEASURE_DEFINITION[this.selectedCodeFilters().metric]);
  protected readonly codeUnit: Signal<OrgCountUnit> = computed(() => ORG_CODE_METRIC_UNIT[this.selectedFilters().metric]);
  // Under "Current employees" the tile leaves out people who have left, unlike Contributors and Code; under "All
  // employees" it matches them, people with code but no employment record included. Say which, and whose code it
  // counts: the organization scope served (an account without an Insights organization is served every related one).
  private readonly rollUpOrgScope: Signal<OrgLensOrgScope | null> = this.initRollUpOrgScope();
  protected readonly orgScopeInfo: Signal<OrgLensOrgScope | null> = computed(() => (this.isRollUp() ? this.rollUpOrgScope() : this.orgScopeService.current()));
  protected readonly orgScopeSelectInfo: Signal<OrgLensOrgScope | null | undefined> = computed(() => (this.isRollUp() ? this.orgScopeInfo() : undefined));
  protected readonly codeStatNote: Signal<string> = computed(() => this.initCodeStatNote());
  // The code activity option is named after the metric it filters on.
  protected readonly activityOptions: Signal<OrgAllEmployeeActivityOption[]> = computed(() =>
    ORG_ALL_EMPLOYEE_ACTIVITY_OPTIONS.map((option) => (option.value === 'code' ? { ...option, label: this.codeColumnLabel() } : option))
  );

  // Every view's rows are reconciled across both rosters, so the table waits for both.
  protected readonly isLoading = computed(() => this.loadingState() || this.formerLoadingState() || this.requestedCompany() !== this.selectedCompany());
  // A failed former read is a full error only in the Former view. Under "All" and "Current" the current employees stay, with
  // a warning: "All" lists no former employees, and "Current" cannot fold the stored activity of someone who is current again.
  protected readonly fetchError = computed(
    () => (this.showCurrent() && this.fetchErrorState()) || (this.selectedEmployment() === 'former' && this.formerErrorState())
  );
  protected readonly formerUnavailable = computed(() => this.showCurrent() && this.formerErrorState());
  protected readonly rollUpNotices: Signal<string[]> = computed(() => this.initRollUpNotices());
  protected readonly emptyCopy = computed(() => (this.isRollUp() ? ORG_ALL_EMPLOYEES_ROLL_UP_EMPTY : ORG_ALL_EMPLOYEES_EMPTY));
  protected readonly columnCount = computed(() => (this.isRollUp() ? 9 : 8));

  private readonly orgUid$ = toObservable(this.lensCompany.company).pipe(
    map((company) => company.lensKey),
    distinctUntilChanged()
  );

  protected readonly response: Signal<OrgAllEmployeesResponse> = this.initResponse();

  // Former employees are a separate read so they never enter the shared people directory the reassign pickers use.
  protected readonly formerResponse: Signal<OrgAllEmployeesResponse> = this.initFormerResponse();

  // Exclude team members was asked but the team-member data could not be read (lfx-self-serve#4685): the rosters include them.
  protected readonly teamMembersUnavailable = computed(() => !!this.response().teamMembersUnavailable || !!this.formerResponse().teamMembersUnavailable);

  private readonly rosterRows: Signal<OrgAllEmployeeRow[]> = computed(() => this.initRosterRows());

  protected readonly stats: Signal<OrgAllEmployeeStats> = computed(() => this.initStats());

  // The Event Attendees tile shows the summary number the server read. Without it (the summary could not be read, or the roster
  // read failed) the tile says so instead of counting the rows in hand, a different metric. Non-LF projects have no events and
  // keep counting the listed employees.
  protected readonly eventAttendeesUnavailable: Signal<boolean> = computed(() => {
    if (this.selectedFilters().projectScope === 'non_lf') {
      return false;
    }
    const current = this.response();
    return !(current.accountId === this.currentAccountId() && typeof current.eventAttendeesTotal === 'number');
  });

  protected readonly foundationOptions: Signal<OrgDropdownOption[]> = computed(() => this.initFoundationOptions());

  // Bake per-row derivatives (initials, avatar color) once per response; downstream filter/sort layers carry them through for free.
  protected readonly viewRows: Signal<OrgAllEmployeeRowVm[]> = computed(() => this.initViewRows());

  protected readonly filteredRows: Signal<OrgAllEmployeeRowVm[]> = computed(() => this.initFilteredRows());

  protected readonly sortedRows: Signal<OrgAllEmployeeRowVm[]> = computed(() => this.initSortedRows());

  protected readonly totalFiltered = computed(() => this.sortedRows().length);

  protected readonly visibleRows = computed(() => this.sortedRows().slice(0, this.limit()));

  protected readonly canShowMore = computed(() => this.limit() < this.totalFiltered());

  protected readonly footerCountLabel: Signal<string> = computed(() => this.initFooterCountLabel());

  protected readonly isFiltering: Signal<boolean> = computed(() => this.initIsFiltering());
  // The filter bar's "Clear filters" also covers the code-count option, which changes the count but not who is listed.
  protected readonly canClearFilters: Signal<boolean> = computed(() => this.isFiltering() || this.selectedCodeFilters().metric !== DEFAULT_ORG_CODE_MEASURE);
  // The secondary filters behind "More filters" (lfx-self-serve#4735): shown for this visit only, and counted while not
  // at their default so a pick from the URL stays visible on the collapsed link.
  protected readonly moreFiltersExpanded = signal(false);
  protected readonly hiddenFilterCount: Signal<number> = computed(
    () =>
      [
        this.selectedEmployment() !== DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT,
        this.companyEmailFilter() !== DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL,
        this.keyContactFilter() !== DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT,
        this.selectedCodeFilters().metric !== DEFAULT_ORG_CODE_MEASURE,
        this.selectedTeamMembers() !== DEFAULT_ORG_TEAM_MEMBERS,
        this.selectedOrgScope() !== DEFAULT_ORG_SCOPE,
      ].filter(Boolean).length
  );

  // Precomputed aria-sort per column — keeps the template free of method calls in [attr.aria-sort] bindings.
  protected readonly ariaSortMap: Signal<Record<OrgAllEmployeeSortColumn, 'ascending' | 'descending' | 'none'>> = computed(() => this.initAriaSortMap());

  // Precomputed sort-icon class per column — keeps the template free of method calls in [class] bindings on sort indicators.
  protected readonly sortIconMap: Signal<Record<OrgAllEmployeeSortColumn, string>> = computed(() => this.initSortIconMap());

  private readonly currentAccountId = computed(() => this.lensCompany.company().lensKey);

  public constructor() {
    // Reset all state and cancel in-flight detail fetches only when the actual org uid changes; subscribing to selectedAccount directly would also fire on object-ref refreshes (e.g. Snowflake enrichment re-setting the same account) and wipe user search/filter state.
    this.orgUid$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.detailCancel$.next();
      this.resetAllState();
    });

    // The expanded rows follow the page range (Maintainer pills) and its project type and code count (code rows), so a new
    // range or filter drops every loaded detail and collapses the rows.
    this.rosterQuery$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.detailCancel$.next();
      this.resetDetailState();
    });

    // Reset pagination to the initial cap when any filter/sort input changes; skip(1) drops the synchronous initial combineLatest emission.
    combineLatest([
      toObservable(this.searchTerm),
      toObservable(this.selectedFoundationId),
      toObservable(this.selectedActivity),
      toObservable(this.selectedEmployment),
      toObservable(this.selectedCompanyEmail),
      toObservable(this.selectedKeyContact),
      this.rosterQuery$,
      toObservable(this.sortColumn),
      toObservable(this.sortDirection),
    ])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.limit.set(ORG_ALL_EMPLOYEES_INITIAL_LIMIT));

    this.route.queryParamMap
      .pipe(
        map((params) => AllEmployeesComponent.parseEmployment(params.get('employment'))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((employment) => this.selectedEmployment.set(employment));

    this.route.queryParamMap
      .pipe(
        map((params) => AllEmployeesComponent.parseCompanyEmail(params.get('companyEmail'))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((companyEmail) => this.selectedCompanyEmail.set(companyEmail));

    this.route.queryParamMap
      .pipe(
        map((params) => AllEmployeesComponent.parseKeyContact(params.get('keyContact'))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((keyContact) => this.selectedKeyContact.set(keyContact));

    this.route.queryParamMap
      .pipe(
        map((params) => parseOrgLensTimeRange(params.get('range'))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((range) => this.selectedRange.set(range));

    this.route.queryParamMap
      .pipe(
        map((params) => readOrgCommitFilters((name) => params.get(name))),
        distinctUntilChanged(sameOrgCommitFilters),
        takeUntilDestroyed()
      )
      .subscribe((filters) => this.selectedFilters.set(filters));

    this.route.queryParamMap
      .pipe(
        map((params) => parseOrgTeamMembersFilter(params.get(ORG_TEAM_MEMBERS_QUERY_PARAM)) ?? DEFAULT_ORG_TEAM_MEMBERS),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((teamMembers) => this.selectedTeamMembers.set(teamMembers));

    this.route.queryParamMap
      .pipe(
        map((params) => parseOrgScopeFilter(params.get(ORG_SCOPE_QUERY_PARAM)) ?? DEFAULT_ORG_SCOPE),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((orgScope) => this.selectedOrgScope.set(orgScope));

    this.route.queryParamMap
      .pipe(
        map((params) => AllEmployeesComponent.parseCompany(params.get(ORG_PEOPLE_COMPANY_QUERY_PARAM))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((company) => this.pickedCompany.set(company));

    const controls = this.filterForm.controls;
    controls.search.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.searchTerm.set(value));
    controls.foundation.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.selectedFoundationId.set(value));
    controls.activity.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.selectedActivity.set(value));
    controls.employment.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onEmploymentChange(value));
    controls.companyEmail.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onCompanyEmailChange(value));
    controls.keyContact.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onKeyContactChange(value));
    controls.range.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onRangeChange(value));
    controls.projectScope.valueChanges.pipe(takeUntilDestroyed()).subscribe((projectScope) => this.onFiltersChange({ projectScope }));
    controls.metric.valueChanges.pipe(takeUntilDestroyed()).subscribe((metric) => this.onFiltersChange({ metric }));
    controls.teamMembers.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onTeamMembersChange(value));
    controls.orgScope.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.onOrgScopeChange(value));
    controls.company.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value) this.rejectedCompany.set(null);
      this.onCompanyChange(value);
    });
    // URL changes, Clear filters, an account switch and the handlers write the signals; mirror them back without re-firing the handlers.
    toObservable(this.filterFormValue)
      .pipe(takeUntilDestroyed())
      .subscribe((value) => {
        const current = this.filterForm.getRawValue();
        if ((Object.keys(value) as (keyof typeof value)[]).some((key) => current[key] !== value[key])) {
          this.filterForm.setValue(value, { emitEvent: false });
        }
      });

    toObservable(computed(() => ({ picked: this.pickedCompany(), company: this.selectedCompany() })))
      .pipe(takeUntilDestroyed())
      .subscribe(({ picked, company }) => {
        if (!this.isRollUp() || !picked || company !== '') return;
        runWhenRouterIdle(this.router, this.destroyRef, () => {
          if (this.isRollUp() && this.pickedCompany() && this.selectedCompany() === '') this.onCompanyChange('');
        });
      });

    // A CDP company has no company-email or key-contact filter, so a deep link's values are dropped from the URL.
    this.route.queryParamMap
      .pipe(
        filter((params) => this.isCdp() && (params.has('companyEmail') || params.has('keyContact'))),
        takeUntilDestroyed()
      )
      .subscribe(() =>
        runWhenRouterIdle(this.router, this.destroyRef, () =>
          this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { companyEmail: null, keyContact: null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          })
        )
      );

    // A default, unknown or legacy (`commitScope=merged`) commit-filter value in the URL is rewritten once the page has rendered.
    if (!orgCommitFiltersUrlMatches(this.selectedFilters(), (name) => this.route.snapshot.queryParamMap.get(name))) {
      afterNextRender(() => this.writeFiltersToUrl(this.selectedFilters()));
    }

    // The foundation list is rebuilt per view, so a foundation picked in one view may not exist in the next.
    toObservable(this.selectedEmployment)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.selectedFoundationId.set(''));

    // A range change rebuilds the foundation list too; once the new range has loaded, drop a picked foundation it no longer lists.
    combineLatest([toObservable(this.foundationOptions), toObservable(this.isLoading)])
      .pipe(takeUntilDestroyed())
      .subscribe(([options, loading]) => {
        const selected = this.selectedFoundationId();
        if (!loading && selected && !options.some((option) => option.value === selected)) {
          this.selectedFoundationId.set('');
        }
      });
  }

  protected onSort(column: OrgAllEmployeeSortColumn): void {
    if (this.sortColumn() === column) {
      this.sortDirection.update((d) => (d === 1 ? -1 : 1));
      return;
    }
    this.sortColumn.set(column);
    this.sortDirection.set(column === 'name' || column === 'company' ? 1 : -1);
  }

  protected onRowKeydown(event: KeyboardEvent, row: OrgAllEmployeeRowVm): void {
    // Synthetic UNION rows have no backing detail to fetch; the chevron is hidden and tabindex is dropped, but
    // guard here too in case a programmatic dispatch ever lands a keypress on the row.
    if (row.isSynthetic) return;
    // Ignore events bubbled from interactive descendants (e.g. the inner name <button>) so a keypress on the button doesn't also toggle the row.
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.toggleRow(row);
  }

  protected toggleRow(row: OrgAllEmployeeRowVm): void {
    if (row.isSynthetic) return;
    const rowKey = allEmployeeRowKey(row);
    const open = !!this.expansion()[rowKey];
    if (open) {
      this.expansion.update((state) => {
        const next = { ...state };
        delete next[rowKey];
        return next;
      });
      return;
    }
    this.loadDetailIfNeeded(row);
    this.expansion.update((state) => ({ ...state, [rowKey]: true }));
  }

  protected showAll(): void {
    this.limit.set(this.totalFiltered());
  }

  protected onPersonClick(row: OrgAllEmployeeRowVm): void {
    this.drawer.open({
      personKey: row.personKey,
      name: row.name,
      title: row.title,
      avatarUrl: row.avatarUrl,
      initials: row.initials,
      avatarColorClass: row.avatarColorClass,
      // Live-only rows come from this range and project scope's live directory; the address lookup reads that one first.
      directoryView: { range: this.selectedRange(), projectScope: this.selectedFilters().projectScope },
      // The Code tab's Maintainer pills and counts follow the page range, project type and code count.
      range: this.selectedRange(),
      codeFilters: this.selectedFilters(),
      teamMembers: this.selectedTeamMembers(),
      orgScope: this.selectedOrgScope(),
      // Someone with no employment record (`isUnclassified`) opens as People → Contributors opens them: never badged
      // former, and their address lookup finds none, as code alone never puts a person on the address model's roster.
      isFormer: row.isFormer === true,
      ...(row.organization ? { organization: row.organization } : {}),
    });
  }

  protected onEmploymentChange(value: OrgAllEmployeeEmploymentFilter): void {
    this.selectedEmployment.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { employment: value === DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onCompanyEmailChange(value: OrgAllEmployeeCompanyEmailFilter): void {
    this.selectedCompanyEmail.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { companyEmail: value === DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onKeyContactChange(value: OrgAllEmployeeKeyContactFilter): void {
    this.selectedKeyContact.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { keyContact: value === DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onRangeChange(value: OrgLensTimeRange): void {
    this.selectedRange.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { range: orgLensTimeRangeUrlParam(value) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onTeamMembersChange(value: OrgTeamMembersFilter): void {
    this.selectedTeamMembers.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [ORG_TEAM_MEMBERS_QUERY_PARAM]: orgTeamMembersUrlParam(value) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onOrgScopeChange(value: OrgScopeFilter): void {
    this.selectedOrgScope.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [ORG_SCOPE_QUERY_PARAM]: orgScopeUrlParam(value) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onCompanyChange(company: string): void {
    this.pickedCompany.set(company);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [ORG_PEOPLE_COMPANY_QUERY_PARAM]: company || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onFiltersChange(change: Partial<OrgCodeFilterValues>): void {
    const filters = orgCommitFiltersFor({ ...this.selectedCodeFilters(), ...change });
    this.selectedFilters.set(filters);
    this.writeFiltersToUrl(filters);
  }

  /** Every filter back to its default in one URL write (`tab` and other params kept). */
  protected clearFilters(): void {
    this.searchTerm.set('');
    this.selectedFoundationId.set('');
    this.selectedActivity.set('all');
    this.selectedEmployment.set(DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT);
    this.selectedCompanyEmail.set(DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL);
    this.selectedKeyContact.set(DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT);
    this.selectedRange.set(ORG_LENS_DEFAULT_TIME_RANGE);
    this.selectedFilters.set(DEFAULT_ORG_COMMIT_FILTERS);
    this.selectedTeamMembers.set(DEFAULT_ORG_TEAM_MEMBERS);
    this.selectedOrgScope.set(DEFAULT_ORG_SCOPE);
    this.pickedCompany.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        employment: null,
        companyEmail: null,
        keyContact: null,
        range: orgLensTimeRangeUrlParam(ORG_LENS_DEFAULT_TIME_RANGE),
        ...orgCommitFiltersUrlParams(DEFAULT_ORG_COMMIT_FILTERS),
        [ORG_TEAM_MEMBERS_QUERY_PARAM]: null,
        [ORG_SCOPE_QUERY_PARAM]: null,
        [ORG_PEOPLE_COMPANY_QUERY_PARAM]: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Record a broken avatar (by composite `personKey::avatarUrl`) so the template stops rendering the image and the initials behind it show through. */
  protected onAvatarError(avatarKey: string): void {
    this.failedAvatarKeys.update((keys) => {
      if (keys[avatarKey]) return keys;
      return { ...keys, [avatarKey]: true };
    });
  }

  protected retry(): void {
    // Drop the shared cache so the next fetch re-hits the merged live endpoint instead of replaying the failure.
    const uid = this.currentAccountId();
    if (uid) {
      this.directory.invalidate(uid);
    }
    this.retryTrigger.update((v) => v + 1);
  }

  protected retryDetail(row: OrgAllEmployeeRow): void {
    const key = this.detailKey(row);
    this.detailMap.update((s) => {
      const next = { ...s };
      delete next[key];
      return next;
    });
    this.loadDetailIfNeeded(row);
  }

  private writeFiltersToUrl(filters: OrgCommitFilters): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: orgCommitFiltersUrlParams(filters),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * Foundations someone listed in the selected view engaged with in the selected range and project scope. The responses'
   * foundation lists name every foundation the account ever engaged with, so they only supply the labels; offering one
   * no listed row engaged with would empty the table.
   */
  private initFoundationOptions(): OrgDropdownOption[] {
    const engaged = new Set(this.rosterRows().flatMap((row) => row.engagedFoundationIds));
    const foundations = new Map<string, string>();
    for (const f of [...this.response().foundations, ...this.formerResponse().foundations]) {
      if (engaged.has(f.foundationId)) foundations.set(f.foundationId, f.foundationName);
    }
    const options = [...foundations].map(([value, label]) => ({ label, value })).sort((a, b) => a.label.localeCompare(b.label));
    return [{ label: ORG_ALL_FOUNDATIONS_LABEL, value: '' }, ...options];
  }

  private initCodeStatNote(): string {
    const orgScope = servedOrgScopeForCaption(this.selectedOrgScope(), this.orgScopeInfo());
    const phrases = this.isRollUpFamily() ? ORG_SCOPE_ROLL_UP_CAPTION_PHRASE : ORG_SCOPE_CAPTION_PHRASE;
    return [ORG_ALL_EMPLOYEE_CODE_NOTE[this.selectedEmployment()], phrases[orgScope]].filter(Boolean).join(' ');
  }

  private initOrganizations(): readonly OrgLensRowOrganization[] | null {
    if (!this.isRollUp()) return null;
    const accountId = this.currentAccountId();
    return [this.response(), this.formerResponse()].find((res) => res.accountId === accountId && res.organizations)?.organizations ?? null;
  }

  private initCompany(): string {
    const picked = this.pickedCompany();
    const rejected = this.rejectedCompany();
    if (!this.isRollUp() || !picked || (rejected?.accountId === this.currentAccountId() && rejected?.company === picked)) return '';
    const organizations = this.organizations();
    if (!organizations) return picked;
    return organizations.some((organization) => organization.accountId === picked) ? picked : '';
  }

  private initRollUpNotices(): string[] {
    if (!this.isRollUp() || this.fetchError()) return [];
    const accountId = this.currentAccountId();
    const coverage = [this.response(), this.formerResponse()].find((res) => res.accountId === accountId && res.rollUp)?.rollUp;
    if (!coverage) return [];
    return [...(coverage.excludedCount > 0 ? [ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE] : []), ...(!coverage.complete ? [ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE] : [])];
  }

  private initRollUpOrgScope(): Signal<OrgLensOrgScope | null> {
    const request = computed(() => ({ orgUid: this.currentAccountId(), rollUp: this.isRollUp(), company: this.selectedCompany() }));
    return toSignal(
      toObservable(request).pipe(
        distinctUntilChanged((a, b) => a.orgUid === b.orgUid && a.rollUp === b.rollUp && a.company === b.company),
        switchMap(({ orgUid, rollUp, company }) => (rollUp && orgUid ? this.orgScopeService.getOrgScope(orgUid, company).pipe(startWith(null)) : of(null)))
      ),
      { initialValue: null }
    );
  }

  /**
   * Tiles count the reconciled rows of the selected view, so someone who is current again carries their stored activity into them.
   * The Event Attendees tile is the exception (lfx-self-serve#4598): it is the People -> Event Attendees tab's Attendees number
   * for the range, which the server reads from the same warehouse summary, so the two agree whatever the employment view.
   * The server leaves it out for the Non-LF project scope (events are LF constructs), and then the tile counts the listed rows;
   * when the summary cannot be read it sends `null` and the tile says it is unavailable.
   */
  private initStats(): OrgAllEmployeeStats {
    const stats = computeOrgAllEmployeeStats(this.rosterRows());
    const current = this.response();
    return current.accountId === this.currentAccountId() && typeof current.eventAttendeesTotal === 'number'
      ? { ...stats, eventAttendees: current.eventAttendeesTotal }
      : stats;
  }

  /**
   * Rows are only reconciled once both reads belong to the selected account, so a previous account's live roster
   * never joins the next account's former employees.
   */
  private initRosterRows(): OrgAllEmployeeRow[] {
    const accountId = this.currentAccountId();
    const current = this.response();
    const former = this.formerResponse().accountId === accountId ? this.formerResponse() : null;
    // `liveRows` is the account-checked current list: after an org switch the previous org's rows must not show (or feed the foundation dropdown) until the new fetch lands.
    const liveRows = current.accountId === accountId ? current.rows : [];
    const formerRows = former?.rows ?? [];
    const view = { showCurrent: this.showCurrent(), showFormer: this.showFormer(), showUnclassified: this.showUnclassified() };
    return this.isRollUp()
      ? reconcileAllEmployeeRowsByCompany(liveRows, formerRows, former?.unclassifiedUsernamesByAccount, view)
      : reconcileAllEmployeeRows(liveRows, formerRows, former?.unclassifiedUsernames ?? [], view);
  }

  private initViewRows(): OrgAllEmployeeRowVm[] {
    // The live directory endpoint merges access principals into `rows` server-side and stamps the badge
    // on each one, so there is neither a client-side synthetic UNION nor an address join here.
    const rows = this.rosterRows();
    return rows.map<OrgAllEmployeeRowVm>((row) => ({
      ...row,
      rowKey: allEmployeeRowKey(row),
      detailKey: this.detailKey(row),
      initials: AllEmployeesComponent.computeInitials(row.name),
      avatarColorClass: AllEmployeesComponent.computeAvatarColorClass(row.personKey),
      avatarKey: row.avatarUrl ? `${allEmployeeRowKey(row)}::${row.avatarUrl}` : '',
      access: AllEmployeesComponent.resolveAccessBadge(row),
      // Live-only people (no `snowflake` source) carry a synthetic `live-` personKey with no stored Snowflake
      // detail, so they must not be chevron-expandable or trigger a detail fetch — mark them synthetic
      // regardless of which live source (access / board / committee / keyContact) added them.
      isSynthetic: !row.sources.includes('snowflake'),
      keyContactRoles: allEmployeeKeyContactRoles(row),
      // Only a single role gets a pill — several collapse to a count chip, so building pills for them would be dead work.
      keyContactRolePills: AllEmployeesComponent.keyContactRolePillsOf(row),
      keyContactRolesTooltip: allEmployeeKeyContactRoles(row).length > 1 ? allEmployeeKeyContactRoles(row).join(', ') : '',
      nameTooltip: AllEmployeesComponent.nameTooltipOf(row),
      rowClass: AllEmployeesComponent.rowClassActivity,
      searchKeys: AllEmployeesComponent.searchKeysOf(row),
    }));
  }

  private static nameTooltipOf(row: OrgAllEmployeeRow): string {
    return [row.name, row.title, row.isUnclassified ? ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE : null].filter(Boolean).join(' — ');
  }

  /**
   * The folded keys the search box matches (lfx-self-serve#5687), built once per row rather than per keystroke: the name in
   * either order, title, email and LF username.
   */
  private static searchKeysOf(row: OrgAllEmployeeRow): string[] {
    return [...nameSearchKeys(row.name, row.firstName, row.lastName), ...[row.title, row.email, row.lfUsername].map(foldForSearch)].filter(Boolean);
  }

  private static keyContactRolePillsOf(row: OrgAllEmployeeRow): OrgKeyContactRolePillVm[] {
    const roles = allEmployeeKeyContactRoles(row);
    return roles.length === 1 ? [{ role: roles[0], pillClass: orgKeyContactRolePillClass(roles[0]) }] : [];
  }

  private initFilteredRows(): OrgAllEmployeeRowVm[] {
    const rows = this.viewRows();
    const q = foldForSearch(this.searchTerm());
    const foundationId = this.selectedFoundationId();
    const activity = this.selectedActivity();
    const companyEmail = this.companyEmailFilter();
    const keyContact = this.keyContactFilter();

    return rows.filter((row) => {
      if (q && !row.searchKeys.some((key) => key.includes(q))) return false;
      if (foundationId && !row.engagedFoundationIds.includes(foundationId)) return false;
      if (activity !== 'all') {
        const matches =
          (activity === 'governance' && row.seatsCount > 0) ||
          (activity === 'code' && row.commitsCount > 0) ||
          (activity === 'events' && row.eventsCount > 0) ||
          (activity === 'training' && row.coursesCount > 0);
        if (!matches) return false;
      }
      // A row without a status (the server could not read the company-email keys) is listed only under "All".
      if (companyEmail !== DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL && row.companyEmailStatus !== companyEmail) return false;
      if (!matchesKeyContactFilter(row.keyContactRoles, keyContact)) return false;
      return true;
    });
  }

  private initSortedRows(): OrgAllEmployeeRowVm[] {
    const filtered = this.filteredRows();
    const col = this.sortColumn();
    const dir = this.sortDirection();
    const copy = [...filtered];
    copy.sort((a, b) => {
      if (col === 'name') {
        return a.name.localeCompare(b.name) * dir;
      }
      if (col === 'company') {
        return (a.organization?.name ?? '').localeCompare(b.organization?.name ?? '') * dir || a.name.localeCompare(b.name);
      }
      const va = AllEmployeesComponent.numericSortValue(a, col);
      const vb = AllEmployeesComponent.numericSortValue(b, col);
      if (va !== vb) return (va - vb) * dir;
      return a.name.localeCompare(b.name);
    });
    return copy;
  }

  private initFooterCountLabel(): string {
    const visible = Math.min(this.limit(), this.totalFiltered());
    return `Showing ${visible.toLocaleString()} of ${this.totalFiltered().toLocaleString()}`;
  }

  private initIsFiltering(): boolean {
    return (
      foldForSearch(this.searchTerm()).length > 0 ||
      !!this.selectedCompany() ||
      !!this.selectedFoundationId() ||
      this.selectedActivity() !== 'all' ||
      this.selectedEmployment() !== DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT ||
      this.companyEmailFilter() !== DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL ||
      this.keyContactFilter() !== DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT ||
      this.selectedRange() !== ORG_LENS_DEFAULT_TIME_RANGE ||
      this.selectedFilters().projectScope !== DEFAULT_ORG_COMMIT_FILTERS.projectScope ||
      this.selectedTeamMembers() !== DEFAULT_ORG_TEAM_MEMBERS ||
      this.selectedOrgScope() !== DEFAULT_ORG_SCOPE
    );
  }

  private initAriaSortMap(): Record<OrgAllEmployeeSortColumn, 'ascending' | 'descending' | 'none'> {
    const active = this.sortColumn();
    const direction: 'ascending' | 'descending' = this.sortDirection() === 1 ? 'ascending' : 'descending';
    return {
      name: active === 'name' ? direction : 'none',
      company: active === 'company' ? direction : 'none',
      seats: active === 'seats' ? direction : 'none',
      keyContact: active === 'keyContact' ? direction : 'none',
      commits: active === 'commits' ? direction : 'none',
      events: active === 'events' ? direction : 'none',
      courses: active === 'courses' ? direction : 'none',
      access: active === 'access' ? direction : 'none',
    };
  }

  private initSortIconMap(): Record<OrgAllEmployeeSortColumn, string> {
    const active = this.sortColumn();
    const activeIcon = this.sortDirection() === 1 ? 'fa-light fa-sort-up' : 'fa-light fa-sort-down';
    const iconFor = (col: OrgAllEmployeeSortColumn): string => (active === col ? activeIcon : 'fa-light fa-sort');
    return {
      name: iconFor('name'),
      company: iconFor('company'),
      seats: iconFor('seats'),
      keyContact: iconFor('keyContact'),
      commits: iconFor('commits'),
      events: iconFor('events'),
      courses: iconFor('courses'),
      access: iconFor('access'),
    };
  }

  private initResponse(): Signal<OrgAllEmployeesResponse> {
    return toSignal(
      combineLatest([this.orgUid$, this.rosterQuery$, toObservable(this.retryTrigger)]).pipe(
        tap(([, { company }]) => {
          this.requestedCompany.set(company);
          this.loadingState.set(true);
          this.fetchErrorState.set(false);
        }),
        switchMap(([orgUid, { range, filters, teamMembers, orgScope, company }]) => {
          if (!orgUid) {
            this.loadingState.set(false);
            return of(EMPTY_ORG_ALL_EMPLOYEES_RESPONSE);
          }
          return this.loadRoster(orgUid, range, filters, teamMembers, orgScope, company);
        })
      ),
      { initialValue: EMPTY_ORG_ALL_EMPLOYEES_RESPONSE }
    );
  }

  /** The former roster for the selected range and filters, read in every view; on the server it fetches nothing and keeps the skeleton, like `loadRoster`. */
  private initFormerResponse(): Signal<OrgAllEmployeesResponse> {
    return toSignal(
      combineLatest([this.orgUid$, this.rosterQuery$, toObservable(this.retryTrigger)]).pipe(
        switchMap(([orgUid, { range, filters, teamMembers, orgScope, company }]) => {
          if (!orgUid) {
            this.formerLoadingState.set(false);
            return of(EMPTY_ORG_ALL_EMPLOYEES_RESPONSE);
          }
          if (!isPlatformBrowser(this.platformId)) {
            return EMPTY;
          }
          this.formerLoadingState.set(true);
          this.formerErrorState.set(false);
          return this.dataService.getFormerEmployees(orgUid, range, filters, teamMembers, orgScope, ...AllEmployeesComponent.companyArg(company)).pipe(
            take(1),
            catchError((error: unknown) => {
              if (this.rejectCompany(orgUid, company, error)) return EMPTY;
              console.error('Failed to load former employees:', error);
              this.formerErrorState.set(true);
              return of(EMPTY_ORG_ALL_EMPLOYEES_RESPONSE);
            }),
            finalize(() => this.formerLoadingState.set(false))
          );
        })
      ),
      { initialValue: EMPTY_ORG_ALL_EMPLOYEES_RESPONSE }
    );
  }

  /**
   * Two-phase roster load. The Snowflake roster answers in well under a second, while the live merge
   * (access principals + committee-service seats) can take far longer on a large org, so both are
   * requested at once: rows and stats paint from Snowflake as soon as it answers, and the live merge
   * replaces them wholesale when it lands — one response at a time, never both, so rows are never
   * duplicated. A Snowflake answer arriving after live has landed is dropped, never shown over it.
   *
   * A live failure after Snowflake rendered keeps the Snowflake rows (no error state); a Snowflake
   * failure waits for live; only both failing shows the error state.
   *
   * When the server's own stored-roster read fails, the live merge answers with live sources only.
   * Such a response (no row sourced from `snowflake`) never replaces the stored roster on its own
   * authority: it is held until the Snowflake phase settles, then dropped as a live failure if
   * Snowflake rendered rows, or shown if Snowflake was empty or failed. Holding matters because the
   * directory service replays a cached response synchronously, ahead of Snowflake. Follow-up: the
   * server should flag the response as degraded and not cache it, instead of the client inferring it
   * from row provenance.
   *
   * On the server this fetches nothing and leaves the skeleton; the browser starts both requests
   * after hydration. These reads have not been observed holding SSR in prod, but the cause is not
   * established, so this is guarded like org-groups (#2063).
   */
  private loadRoster(
    orgUid: string,
    range: OrgLensTimeRange,
    filters: OrgCommitFilters,
    teamMembers: OrgTeamMembersFilter,
    orgScope: OrgScopeFilter,
    company: string
  ): Observable<OrgAllEmployeesResponse> {
    if (!isPlatformBrowser(this.platformId)) {
      return EMPTY;
    }

    // A CDP company's live read is the same warehouse read as the stored one, so only the stored read is made.
    const isCdp = this.isCdp();
    const state = {
      snowflake: 'pending' as 'pending' | 'rows' | 'empty' | 'failed',
      heldLive: null as OrgAllEmployeesResponse | null,
      liveLanded: false,
      liveFailed: isCdp,
    };
    const bothFailed = (): Observable<OrgAllEmployeesResponse> => {
      this.fetchErrorState.set(true);
      this.loadingState.set(false);
      return of(EMPTY_ORG_ALL_EMPLOYEES_RESPONSE);
    };
    const renderLive = (res: OrgAllEmployeesResponse): Observable<OrgAllEmployeesResponse> => {
      state.heldLive = null;
      state.liveLanded = true;
      this.loadingState.set(false);
      return of(res);
    };
    const missingStoredRoster = (): Error => new Error('Live directory is missing the stored roster');

    const snowflake$ = this.dataService.getAllEmployees(orgUid, range, filters, teamMembers, orgScope, ...AllEmployeesComponent.companyArg(company)).pipe(
      take(1),
      mergeMap((res) => {
        if (state.liveLanded) return EMPTY;
        state.snowflake = res.rows.length > 0 ? 'rows' : 'empty';
        if (state.heldLive) {
          if (state.snowflake === 'empty') return renderLive(state.heldLive);
          state.heldLive = null;
          state.liveFailed = true;
          console.error('Failed to load org people directory (live):', missingStoredRoster());
        }
        this.loadingState.set(false);
        return of(res);
      }),
      catchError((error: unknown) => {
        if (this.rejectCompany(orgUid, company, error)) return EMPTY;
        console.error('Failed to load org people roster (Snowflake):', error);
        state.snowflake = 'failed';
        if (state.heldLive) return renderLive(state.heldLive);
        return state.liveFailed ? bothFailed() : EMPTY;
      })
    );
    if (isCdp) return snowflake$;
    const live$ = this.directory.getDirectory(orgUid, range, filters, teamMembers, orgScope, ...AllEmployeesComponent.companyArg(company)).pipe(
      take(1),
      mergeMap((res) => {
        if (!res.rows.some((row) => row.sources.includes('snowflake'))) {
          if (state.snowflake === 'pending') {
            state.heldLive = res;
            return EMPTY;
          }
          if (state.snowflake === 'rows') return throwError(missingStoredRoster);
        }
        return renderLive(res);
      }),
      catchError((error: unknown) => {
        if (this.rejectCompany(orgUid, company, error)) return EMPTY;
        console.error('Failed to load org people directory (live):', error);
        state.liveFailed = true;
        return state.snowflake === 'failed' ? bothFailed() : EMPTY;
      })
    );
    return merge(snowflake$, live$);
  }

  /** Records the server's refusal of a picked company (HTTP 400) for this account; any other error is a failed load. */
  private rejectCompany(accountId: string, company: string, error: unknown): boolean {
    if (!company || !(error instanceof HttpErrorResponse) || error.status !== 400) return false;
    this.rejectedCompany.set({ accountId, company });
    return true;
  }

  private loadDetailIfNeeded(row: OrgAllEmployeeRow): void {
    const orgUid = this.detailOrgUid(row);
    if (!orgUid) return;
    const key = this.detailKey(row);
    if (this.detailMap()[key]) return;
    if (this.detailLoading()[key]) return;

    // Clear any stale error from a prior failed fetch so collapse+re-expand (which bypasses retryDetail) also recovers cleanly.
    this.clearDetailError(key);
    this.detailLoading.update((state) => ({ ...state, [key]: true }));
    this.dataService
      .getEmployeeDetail(orgUid, row.personKey, this.selectedRange(), this.selectedFilters(), this.selectedTeamMembers(), this.selectedOrgScope())
      .pipe(
        take(1),
        takeUntil(this.detailCancel$),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.clearDetailLoading(key))
      )
      .subscribe({
        next: (detail) => this.detailMap.update((state) => ({ ...state, [key]: detail })),
        error: () => this.detailErrorMap.update((state) => ({ ...state, [key]: true })),
      });
  }

  /** Composite (org, person) key — keeps per-org detail caches isolated even across rapid account switches. */
  private detailKey(row: Pick<OrgAllEmployeeRow, 'personKey' | 'organization'>): string {
    return `${this.detailOrgUid(row)}:${row.personKey}`;
  }

  private detailOrgUid(row: Pick<OrgAllEmployeeRow, 'organization'>): string {
    return row.organization?.accountId ?? this.currentAccountId();
  }

  private clearDetailLoading(key: string): void {
    this.detailLoading.update((state) => {
      const next = { ...state };
      delete next[key];
      return next;
    });
  }

  private clearDetailError(key: string): void {
    this.detailErrorMap.update((state) => {
      if (!state[key]) return state;
      const next = { ...state };
      delete next[key];
      return next;
    });
  }

  private resetAllState(): void {
    this.searchTerm.set('');
    this.selectedFoundationId.set('');
    this.selectedActivity.set('all');
    this.sortColumn.set('commits');
    this.sortDirection.set(-1);
    this.limit.set(ORG_ALL_EMPLOYEES_INITIAL_LIMIT);
    this.failedAvatarKeys.set({});
    this.resetDetailState();
  }

  private resetDetailState(): void {
    this.expansion.set({});
    this.detailMap.set({});
    this.detailLoading.set({});
    this.detailErrorMap.set({});
  }

  private static numericSortValue(row: OrgAllEmployeeRowVm, column: Exclude<OrgAllEmployeeSortColumn, 'name' | 'company'>): number {
    switch (column) {
      case 'seats':
        return row.seatsCount;
      case 'keyContact':
        return row.keyContactRoles.length;
      case 'commits':
        return row.commitsCount;
      case 'events':
        return row.eventsCount;
      case 'courses':
        return row.coursesCount;
      case 'access':
        return AllEmployeesComponent.accessRank(row.access);
    }
  }

  /** Sort rank for the Org Lens Access badge: Admin > Viewer > Invited > no access. */
  private static accessRank(access: OrgAllEmployeeRowVm['access']): number {
    switch (access) {
      case 'admin':
        return 3;
      case 'viewer':
        return 2;
      case 'invited':
        return 1;
      default:
        return 0;
    }
  }

  /**
   * The access badge comes solely from the server, which knows which principal it merged into each
   * person. There is deliberately no address-based fallback: two people can share an address while
   * the merge keeps them as separate rows, so a lookup by address would give one person's role to
   * the other. Every principal is attributed to exactly one row (an unmatched one becomes its own),
   * so a fallback could never add a badge the server omitted — only a wrong one.
   */
  private static resolveAccessBadge(row: OrgAllEmployeeRow): OrgAccessBadgeState | null {
    return row.accessBadge ?? null;
  }

  /** `?employment=` value → filter; anything unknown (or absent) is the default view. */
  private static parseEmployment(value: string | null): OrgAllEmployeeEmploymentFilter {
    return ORG_ALL_EMPLOYEE_EMPLOYMENT_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT;
  }

  /** `?keyContact=` value → filter; anything unknown (or absent) is every row. */
  private static parseKeyContact(value: string | null): OrgAllEmployeeKeyContactFilter {
    return ORG_ALL_EMPLOYEE_KEY_CONTACT_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT;
  }

  private static parseCompany(value: string | null): string {
    return (value ?? '').trim();
  }

  private static companyArg(company: string): [] | [string] {
    return company ? [company] : [];
  }

  /** `?companyEmail=` value → filter; anything unknown (or absent) is every status. */
  private static parseCompanyEmail(value: string | null): OrgAllEmployeeCompanyEmailFilter {
    return ORG_ALL_EMPLOYEE_COMPANY_EMAIL_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL;
  }

  private static computeInitials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  private static computeAvatarColorClass(personKey: string): string {
    const palette = ['bg-blue-600', 'bg-violet-600', 'bg-emerald-600', 'bg-amber-600', 'bg-red-600', 'bg-gray-600'];
    const idx = AllEmployeesComponent.hashChar(personKey) % palette.length;
    return palette[idx];
  }

  private static hashChar(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return hash;
  }
}
