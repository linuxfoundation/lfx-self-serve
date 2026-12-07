// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, model, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import {
  CDP_COMPANY_SECTION_META,
  DEFAULT_ORG_PROJECTS_PAGE_SIZE,
  DEFAULT_ORG_PROJECTS_SORT_DIR,
  DEFAULT_ORG_PROJECTS_SORT_FIELD,
  DEFAULT_ORG_PROJECTS_WORKSPACE_ID,
  DEFAULT_ORG_PROJECTS_WORKSPACE_NAME,
  DEFAULT_ORG_PROJECTS_WORKSPACES,
  DEFAULT_ORG_SCOPE,
  DEFAULT_ORG_TEAM_MEMBERS,
  HEALTH_SCORE_BADGE,
  HEALTH_SCORE_LABELS,
  INFLUENCE_BAND_BAR_FILL_CLASS,
  INFLUENCE_BAND_BAR_FILL_CLASS_LIGHT,
  INFLUENCE_BAND_LABELS,
  INFLUENCE_BAND_RANK,
  INFLUENCE_TREND_ARROW_BADGE_CLASS,
  INFLUENCE_TREND_ARROW_ICON,
  INFLUENCE_TREND_COLOR,
  INFLUENCE_TREND_TEXT_CLASS,
  ORG_EVENTS_ALL_COMPANIES_LABEL,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_LENS_URL_ROOT,
  ORG_PROJECTS_ALL_FOUNDATIONS_FILTER,
  ORG_PROJECTS_COMPANY_QUERY_PARAM,
  ORG_PROJECTS_CONTRIBUTORS_TOOLTIP,
  ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL,
  ORG_PROJECTS_PAGE_DESCRIPTION,
  ORG_PROJECTS_PAGE_SIZE_OPTIONS,
  ORG_PROJECTS_ROLL_UP_PAGE_DESCRIPTION,
  ORG_PROJECTS_SEARCH_MIN_LENGTH,
  ORG_SCOPE_PROJECTS_NOTE,
  ORG_SCOPE_QUERY_PARAM,
  ORG_TEAM_MEMBERS_LABEL,
  ORG_TEAM_MEMBERS_OPTIONS,
  ORG_TEAM_MEMBERS_PROJECTS_TOOLTIP,
  ORG_TEAM_MEMBERS_QUERY_PARAM,
  ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE,
  PD_CONTRIBUTORS_CARD_KEY,
  PD_DRAWER_QUERY_PARAM,
  VALID_ORG_PROJECTS_SORT_FIELDS,
} from '@lfx-one/shared/constants';
import type {
  AddableProjectOption,
  HealthScore,
  InfluenceBand,
  OrgDropdownOption,
  OrgLensOrgScope,
  OrgLensProject,
  OrgLensProjectSearchResult,
  OrgLensProjectsResponse,
  OrgLensRowOrganization,
  OrgProjectsAriaSort,
  OrgProjectsEmptyAction,
  OrgProjectsEmptyState,
  OrgProjectsLinkedRow,
  OrgProjectsSignalBar,
  OrgProjectsSortField,
  OrgProjectsWorkspace,
  OrgProjectsWorkspaceId,
  OrgScopeFilter,
  OrgTeamMembersFilter,
  OrgTeamMembersOption,
  SortDirection,
} from '@lfx-one/shared/interfaces';
import { buildHealthAriaLabel, downloadCsv, formatHealthLabel, isPartialHealthScore, localDateStamp } from '@lfx-one/shared/utils';
import { MenuItem, MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { PopoverModule } from 'primeng/popover';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, concat, distinctUntilChanged, filter, finalize, firstValueFrom, map, of, skip, startWith, switchMap, tap } from 'rxjs';
import type { Observable } from 'rxjs';

import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { ChartComponent } from '@components/chart/chart.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MenuComponent } from '@components/menu/menu.component';
import { MultiSelectComponent } from '@components/multi-select/multi-select.component';
import { MoreFiltersToggleComponent } from '@components/more-filters-toggle/more-filters-toggle.component';
import { OrgScopeSelectComponent } from '@components/org-scope-select/org-scope-select.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { SelectComponent } from '@components/select/select.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { TableComponent } from '@components/table/table.component';
import { OrgHealthPopupComponent } from '../components/org-health-popup/org-health-popup.component';
import { AccountContextService } from '@shared/services/account-context.service';
import { OrgEditAccessService } from '@shared/services/org-edit-access.service';
import { OrgLensEmptyStateService } from '@shared/services/org-lens-empty-state.service';
import { OrgLensNavigationService } from '@shared/services/org-lens-navigation.service';
import { OrgLensOrgScopeService } from '@shared/services/org-lens-org-scope.service';
import { OrgLensProjectsService } from '@shared/services/org-lens-projects.service';
import { OrgLensViewModeService } from '@shared/services/org-lens-view-mode.service';
import { OrgOverviewCompanyService } from '@shared/services/org-overview-company.service';
import { OrgRoleGrantsService } from '@shared/services/org-role-grants.service';
import { orgScopeQueryParams, readOrgScope, syncOrgScopeWithUrl } from '@shared/utils/org-scope-url.util';
import { readOrgTeamMembers, syncOrgTeamMembersWithUrl } from '@shared/utils/org-team-members-url.util';
import { runWhenRouterIdle } from '@shared/utils/router-idle.util';

import { describeRollUpScopeNote } from '../org-contributions/org-contributions.util';

@Component({
  selector: 'lfx-org-projects',
  imports: [
    PageHeaderComponent,
    AvatarComponent,
    ButtonComponent,
    CardComponent,
    ChartComponent,
    DialogModule,
    EmptyStateComponent,
    InputTextComponent,
    MenuComponent,
    MultiSelectComponent,
    OrgLensEmptyStateComponent,
    MoreFiltersToggleComponent,
    OrgScopeSelectComponent,
    PopoverModule,
    RouterLink,
    SelectComponent,
    SkeletonModule,
    TableComponent,
    TooltipModule,
    OrgHealthPopupComponent,
  ],
  templateUrl: './org-projects.component.html',
  styleUrl: './org-projects.component.scss',
})
export class OrgProjectsComponent {
  // Private injections
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly accountContext = inject(AccountContextService);
  private readonly orgLens = inject(OrgLensNavigationService);
  private readonly projectsService = inject(OrgLensProjectsService);
  private readonly orgScopeService = inject(OrgLensOrgScopeService);
  private readonly orgRoleGrants = inject(OrgRoleGrantsService);
  private readonly orgEditAccess = inject(OrgEditAccessService);
  private readonly viewMode = inject(OrgLensViewModeService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly emptyState = inject(OrgLensEmptyStateService);
  /** The company on screen: the selected account, or a CDP company (`/company/{CDP id}/projects`, lfx-self-serve#6610). */
  private readonly lensCompany = inject(OrgOverviewCompanyService);

  /**
   * A CDP company's Projects page: LF staff only, read-only, the default list. No workspace, Add Project, row menu,
   * Employees filter, More filters or project detail page; the CDP shell decides whether the page renders at all.
   */
  protected readonly isCdp: Signal<boolean> = this.lensCompany.isCdp;

  // Configuration
  protected readonly pageSizeOptions = [...ORG_PROJECTS_PAGE_SIZE_OPTIONS];
  /** Label for metrics a "no activity yet" row cannot report (influence, trend). */
  protected readonly metricUnavailableLabel = ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL;
  protected readonly teamMembersOptions: OrgTeamMembersOption[] = [...ORG_TEAM_MEMBERS_OPTIONS];
  protected readonly teamMembersLabel = ORG_TEAM_MEMBERS_LABEL;
  protected readonly teamMembersTooltip = ORG_TEAM_MEMBERS_PROJECTS_TOOLTIP;
  protected readonly teamMembersUnavailableNote = ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE;
  protected readonly contributorsTooltip = ORG_PROJECTS_CONTRIBUTORS_TOOLTIP;
  // Static explanatory hover for the Technical / Ecosystem influence column headers.
  protected readonly influenceColumnTooltipHtml = `<ul class="flex list-disc flex-col gap-1.5 pl-4 text-left"><li>Technical influence examines code activities (commits, PRs) while ecosystem influence examines non-code collaboration activities (documentation, committees, meetings, events).</li><li>Comparing our company's share of these activities to the project total indicates greater influence in the project.</li></ul>`;
  // Minimal Chart.js line config for the Influence Trend sparkline (no axes, points, legend, or tooltip).
  protected readonly sparklineOptions = {
    responsive: true,
    maintainAspectRatio: false,
    elements: { point: { radius: 0 }, line: { borderWidth: 2, tension: 0.4 } },
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    scales: { x: { display: false }, y: { display: false } },
  };

  // Forms
  protected readonly filterForm = new FormGroup({
    foundation: new FormControl<string>(this.route.snapshot.queryParamMap.get('foundation') ?? ORG_PROJECTS_ALL_FOUNDATIONS_FILTER, { nonNullable: true }),
    employees: new FormControl<string[]>(this.readEmployeesFromUrl(), { nonNullable: true }),
    company: new FormControl<string>((this.route.snapshot.queryParamMap.get(ORG_PROJECTS_COMPANY_QUERY_PARAM) ?? '').trim(), { nonNullable: true }),
  });
  /**
   * Organization scope (lfx-self-serve-ops#1219) and team members (lfx-self-serve-ops#1246): only the contributors
   * column follows them. Both follow the URL (`?orgScope=`, `?teamMembers=`), dropped at their defaults.
   */
  protected readonly scopeForm = new FormGroup({
    orgScope: new FormControl<OrgScopeFilter>(readOrgScope(this.route), { nonNullable: true }),
    teamMembers: new FormControl<OrgTeamMembersFilter>(readOrgTeamMembers(this.route), { nonNullable: true }),
  });
  /** Name field for the add / rename workspace dialog. */
  protected readonly workspaceForm = new FormGroup({
    name: new FormControl<string>('', { nonNullable: true }),
  });
  /** Selected project slugs for the "Add project(s)" dialog. */
  protected readonly addProjectsForm = new FormGroup({
    projects: new FormControl<string[]>([], { nonNullable: true }),
  });
  protected readonly addableProjectOptions = signal<AddableProjectOption[]>([]);
  private readonly selectedAddableProjectOptions = signal<AddableProjectOption[]>([]);
  /** Current text in the "Add project(s)" multi-select filter box; drives the debounced server-side search. */
  private readonly addProjectsSearchQuery = signal<string>('');

  // Writable Signals
  private readonly workspaceLoading = signal(false);
  private readonly projectsLoading = signal(false);
  protected readonly loading = computed(() => this.workspaceLoading() || this.projectsLoading());
  protected readonly workspaceError = signal(false);
  protected readonly projectsError = signal(false);
  protected readonly error = computed(() => this.workspaceError() || this.projectsError());
  private readonly servedOrganizations = signal<{ orgUid: string; organizations: readonly OrgLensRowOrganization[] } | null>(null);
  protected readonly addProjectsSearchLoading = signal(false);
  protected readonly addProjectsSearchError = signal(false);
  /** True when the last search matched only projects already in the workspace (so the empty panel can say so). */
  protected readonly addProjectsMatchesAlreadyInWorkspace = signal(false);
  protected readonly addProjectsSaving = signal(false);
  protected readonly addProjectsSaveError = signal(false);
  protected readonly workspaceNameError = signal<string | null>(null);
  protected readonly workspaceDialogError = signal<'save' | 'delete' | null>(null);
  protected readonly workspaceDialogAction = signal<'save' | 'delete' | null>(null);
  protected readonly workspaceDialogPending = computed(() => this.workspaceDialogAction() !== null);
  protected readonly workspaceDialogErrorMessage = computed(() => this.initWorkspaceDialogErrorMessage());
  /** Shared workspaces (seeded presets + user-created); editable via the workspace dropdown. */
  protected readonly workspaces = signal<OrgProjectsWorkspace[]>([...DEFAULT_ORG_PROJECTS_WORKSPACES]);
  /** Workspace being renamed/deleted in the settings dialog; `null` while the dialog adds a new one. */
  protected readonly editingWorkspace = signal<OrgProjectsWorkspace | null>(null);
  /** Two-way visibility for the workspace add/settings dialog (`[(visible)]`). */
  protected readonly workspaceDialogOpen = model(false);
  /** Two-way visibility for the "Add project(s)" dialog (`[(visible)]`). */
  protected readonly addProjectsDialogOpen = model(false);
  private readonly reload = signal(0);
  private readonly workspaceReload = signal(0);
  private addableProjectsSearchRequestId = 0;
  private addableProjectsSearchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last name each employee id was listed under, so a selected id the current projects don't list keeps its label. */
  private readonly employeeLabels = new Map<string, string>();
  /** Set while `resetFilters` resets the form, so its single navigation is the only URL write. */
  private resettingFilters = false;
  private syncingCompanyFromUrl = false;
  /** Action menu items rebuilt per row when the kebab is opened. */
  protected rowMenuItems: MenuItem[] = [];

  // Computed / toSignal
  private readonly queryParamMap = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly formValue = toSignal(this.filterForm.valueChanges, { initialValue: this.filterForm.getRawValue() });
  private readonly orgScope: Signal<OrgScopeFilter> = toSignal(this.scopeForm.controls.orgScope.valueChanges, {
    initialValue: this.scopeForm.controls.orgScope.value,
  });
  private readonly teamMembers: Signal<OrgTeamMembersFilter> = toSignal(this.scopeForm.controls.teamMembers.valueChanges, {
    initialValue: this.scopeForm.controls.teamMembers.value,
  });
  // The organization scope and team members sit behind "More filters" (lfx-self-serve#4735): shown for this visit only,
  // and each counted while not at its default so a pick from the URL stays visible on the collapsed link.
  protected readonly moreFiltersExpanded = signal(false);
  protected readonly hiddenFilterCount: Signal<number> = computed(
    () => [this.orgScope() !== DEFAULT_ORG_SCOPE, this.teamMembers() !== DEFAULT_ORG_TEAM_MEMBERS].filter(Boolean).length
  );
  private readonly addProjectsFormValue = toSignal(this.addProjectsForm.valueChanges, { initialValue: this.addProjectsForm.getRawValue() });
  /** Project Detail links keep the organization scope picked on another page (lfx-self-serve-ops#1219). */
  protected readonly projectDetailQueryParams: Signal<Params> = computed(() => orgScopeQueryParams(this.queryParamMap()));
  // The all employee view opens no card panel on Project detail, so the contributors count there links to the page alone.
  protected readonly contributorsDrawerQueryParams: Signal<Params> = computed(() =>
    this.isEmployeeView()
      ? this.projectDetailQueryParams()
      : {
          ...this.projectDetailQueryParams(),
          [PD_DRAWER_QUERY_PARAM]: PD_CONTRIBUTORS_CARD_KEY,
        }
  );

  protected readonly companyName = computed(() => this.lensCompany.company().name);
  protected readonly hasCompany = computed(() => !!this.lensCompany.company().lensKey);
  protected readonly isRollUp: Signal<boolean> = computed(() => !this.isCdp() && this.accountContext.isRollUp());
  protected readonly description = computed(() => {
    if (this.isCdp()) return CDP_COMPANY_SECTION_META.projects.description;
    return this.isRollUp() ? ORG_PROJECTS_ROLL_UP_PAGE_DESCRIPTION : ORG_PROJECTS_PAGE_DESCRIPTION;
  });
  private readonly organizations = computed<readonly OrgLensRowOrganization[] | null>(() => this.initOrganizations());
  private readonly pickedCompany = computed(() => this.formValue().company ?? '');
  protected readonly company: Signal<string | null> = computed(() => this.initCompany());
  protected readonly companyOptions: Signal<OrgDropdownOption[]> = computed(() => [
    { label: ORG_EVENTS_ALL_COMPANIES_LABEL, value: '' },
    ...(this.organizations() ?? []).map((organization) => ({ label: organization.name, value: organization.accountId })),
  ]);
  protected readonly isRollUpFamily = computed(() => this.isRollUp() && !this.company());
  private readonly rollUpOrgScope: Signal<OrgLensOrgScope | null> = this.initRollUpOrgScope();
  protected readonly orgScopeInfo: Signal<OrgLensOrgScope | null | undefined> = computed(() => (this.isRollUp() ? this.rollUpOrgScope() : undefined));
  protected readonly orgScopeNote: Signal<string> = computed(() => this.initOrgScopeNote());
  // Spec 053 — the page-level state replacing the page, or null when the page renders (FR-016). A CDP company has no
  // company-selection state: its shell has already decided the page renders.
  protected readonly pageState = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  protected readonly hasPageState = computed(() => this.pageState() !== null);
  protected readonly correlationId = this.orgRoleGrants.correlationId;
  protected readonly orgContextLoaded = computed(() => this.isCdp() || this.hasPageState() || this.emptyState.pageReady());
  // The header names the organization only once the content renders, never beside a page-level state (#2961).
  protected readonly contentVisible = computed(() => this.isCdp() || (this.emptyState.pageReady() && !this.hasPageState()));

  protected readonly sortField = computed<OrgProjectsSortField>(() => this.initSortField());
  protected readonly sortDir = computed<SortDirection>(() => this.initSortDir());
  protected readonly sortIconMap = computed<Record<OrgProjectsSortField, string>>(() => this.initSortIconMap());
  protected readonly ariaSortMap = computed<Record<OrgProjectsSortField, OrgProjectsAriaSort>>(() => this.initAriaSortMap());
  protected readonly pageSize = computed<number>(() => this.initPageSize());
  protected readonly pageFirst = computed<number>(() => this.initPageFirst());

  // Active workspace comes from the URL (`?workspace=`), validated against the current workspace list.
  protected readonly selectedWorkspaceId = computed<OrgProjectsWorkspaceId>(() => this.initSelectedWorkspaceId());
  private readonly selectedWorkspace = computed<OrgProjectsWorkspace | null>(() => this.workspaces().find((w) => w.id === this.selectedWorkspaceId()) ?? null);
  protected readonly selectedWorkspaceName = computed<string>(() => this.selectedWorkspace()?.name ?? '');
  private readonly workspacesResponse = this.initWorkspaces();
  private readonly response: Signal<OrgLensProjectsResponse | null> = this.initResponse();
  protected readonly maintainerRolesUnavailable = computed<boolean>(() => this.response()?.maintainerRolesUnavailable === true);
  protected readonly teamMembersUnavailable = computed<boolean>(() => this.response()?.teamMembersUnavailable === true);
  protected readonly rollUpNotices = computed<string[]>(() => this.initRollUpNotices());
  protected readonly foundationOptions = this.initFoundationOptions();
  protected readonly employeeOptions = this.initEmployeeOptions();

  /** Workspace preset + foundation filter applied; shared by the table and the Influence Summary. */
  protected readonly filteredProjects = this.initFilteredProjects();
  /** `filteredProjects` ordered by the active sort (pinned rows float to the top). */
  protected readonly sortedProjects = this.initSortedProjects();
  /** Table rows: sorted projects enriched with precomputed bar geometry + tooltip HTML (keeps logic out of the template). */
  protected readonly rows = this.initRows();
  protected readonly totalRecords = computed(() => this.sortedProjects().length);
  /**
   * May the caller change this org's workspaces?
   *
   * Editors only (#3136): a direct or roll-up admin, or `writer` from the authorizer — matching Org
   * Profile, the People tabs and Org Lens Access. Selection alone is the wrong question: read-only
   * company-wide teams (`lf-staff`) and auditors can select an org but could never use these controls.
   * Loading the page stays a pure read for non-roster editors (server `resolveCanEdit`).
   */
  /** All employee view: a read-only summary with no people, so no workspace editing and no Employees filter (the server redacts the people regardless). */
  protected readonly isEmployeeView: Signal<boolean> = computed(() => !this.isCdp() && this.viewMode.isEmployeeView());
  /** No Employees filter: the all employee view and a CDP company both serve anonymous people only. */
  protected readonly hidesEmployees: Signal<boolean> = computed(() => this.isEmployeeView() || this.isCdp());
  protected readonly canManageWorkspaces = computed(() => this.orgEditAccess.canEditSelected() && !this.isEmployeeView() && !this.isRollUp() && !this.isCdp());
  /** A CDP company has one derived workspace and no way to add more (DR-071); the selector shows its name, disabled. */
  protected readonly cdpWorkspaceName = DEFAULT_ORG_PROJECTS_WORKSPACE_NAME;
  protected readonly canAddProjects = computed(() => this.canManageWorkspaces() && !!this.selectedWorkspace() && !this.loading() && !this.error());
  protected readonly addProjectDisabledReason = computed(() => this.initAddProjectDisabledReason());
  protected readonly selectedAddProjectCount = computed(() => this.addProjectsFormValue().projects?.length ?? 0);
  protected readonly addProjectSelectOptions = computed(() =>
    this.mergeAddableOptions([...this.selectedAddableProjectOptions(), ...this.addableProjectOptions()])
  );
  /**
   * Always-visible panel status (searching / load error / all-matches-already-added / min-length). Rendered in the
   * multi-select FOOTER, which shows regardless of list emptiness — so a still-selected option matching the filter
   * can't keep the list non-empty and swallow the status (returns undefined when there's nothing to say).
   */
  protected readonly addProjectsPanelStatus = computed<string | undefined>(() => {
    if (this.addProjectsSearchLoading()) {
      return 'Searching projects…';
    }
    if (this.addProjectsSearchError()) {
      return 'Couldn’t load matches. Edit your search to try again.';
    }
    // The query DID match, but every match is already in this workspace — say so rather than the
    // misleading "No projects match your search." (only reachable when there are no addable results).
    if (this.addProjectsMatchesAlreadyInWorkspace() && this.addableProjectOptions().length === 0) {
      return 'Matching projects are already in this workspace.';
    }
    const query = this.addProjectsSearchQuery().trim();
    if (query.length > 0 && query.length < ORG_PROJECTS_SEARCH_MIN_LENGTH) {
      return `Type at least ${ORG_PROJECTS_SEARCH_MIN_LENGTH} characters to search projects.`;
    }
    return undefined;
  });
  /**
   * Plain empty-list title for PrimeNG's emptyMessage/emptyFilterMessage. Blank while an always-visible status is
   * active so the footer status isn't duplicated in the empty body; otherwise the ordinary "no matches" copy.
   */
  protected readonly addProjectsEmptyMessage = computed(() => {
    if (this.addProjectsPanelStatus()) {
      return '';
    }
    return this.addProjectsSearchQuery().trim() ? 'No projects match your search.' : 'No projects available to add.';
  });
  protected readonly tableEmptyState = computed<OrgProjectsEmptyState>(() => this.initTableEmptyState());
  protected readonly canDeleteEditingWorkspace = computed(() => {
    const editing = this.editingWorkspace();
    return !!editing && !this.isCanonicalDefaultWorkspace(editing);
  });

  private readonly orgUid$ = toObservable(this.accountContext.selectedAccount).pipe(
    map((account) => account?.uid ?? null),
    distinctUntilChanged()
  );

  public constructor() {
    // A pick changes which projects an Employees filter matches, so it starts again on page 1, as the filters do.
    syncOrgScopeWithUrl(this.scopeForm.controls.orgScope, this.route, this.router, { page: null });
    syncOrgTeamMembersWithUrl(this.scopeForm.controls.teamMembers, this.route, this.router, { page: null });
    // No Employees filter here (all employee view, CDP company): clear a selection that arrived by link, in the form and the URL.
    toObservable(this.hidesEmployees)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => {
        if (this.filterForm.controls.employees.value.length > 0) {
          this.filterForm.controls.employees.setValue([]);
        }
      });
    // A CDP company's page shows the Employees control disabled: it lists people, which the page never carries.
    toObservable(this.isCdp)
      .pipe(takeUntilDestroyed())
      .subscribe((cdp) => {
        const employees = this.filterForm.controls.employees;
        if (cdp) employees.disable({ emitEvent: false });
        else employees.enable({ emitEvent: false });
      });
    // Filter changes (foundation / employees) write through to the URL and reset to page 1.
    this.filterForm.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (this.resettingFilters || this.syncingCompanyFromUrl) return;
      this.writeQueryParams({
        foundation: value.foundation === ORG_PROJECTS_ALL_FOUNDATIONS_FILTER ? null : value.foundation,
        employees: value.employees && value.employees.length ? value.employees.join(',') : null,
        [ORG_PROJECTS_COMPANY_QUERY_PARAM]: value.company || null,
        page: null,
      });
    });

    this.route.queryParamMap
      .pipe(
        map((params) => (params.get(ORG_PROJECTS_COMPANY_QUERY_PARAM) ?? '').trim()),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((company) => {
        if (company === this.filterForm.controls.company.value) return;
        this.syncingCompanyFromUrl = true;
        this.filterForm.patchValue({ company });
        this.syncingCompanyFromUrl = false;
      });

    toObservable(computed(() => ({ picked: this.pickedCompany(), company: this.company() })))
      .pipe(takeUntilDestroyed())
      .subscribe(({ picked, company }) => {
        if (!picked || company !== '') return;
        runWhenRouterIdle(this.router, this.destroyRef, () => {
          if (this.pickedCompany() && this.company() === '') this.filterForm.controls.company.setValue('');
        });
      });

    this.addProjectsForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.syncSelectedAddableProjectOptions();
    });

    this.orgUid$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.workspaceDialogOpen.set(false);
      this.addProjectsDialogOpen.set(false);
      this.editingWorkspace.set(null);
    });

    // The selection came from the previous org's roster, so a change between two resolved orgs (a switch, or Back /
    // Forward across one) clears it; the switch navigation strips `?employees=` too. The first org resolving
    // (null → uid) must keep a deep-linked selection.
    this.orgUid$
      .pipe(
        filter((uid) => uid !== null),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed()
      )
      .subscribe(() => this.filterForm.controls.employees.setValue([]));

    this.workspaceForm.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value.name?.trim()) {
        this.workspaceNameError.set(null);
      }
    });

    // Clear pending debounce timer on teardown.
    this.destroyRef.onDestroy(() => {
      if (this.addableProjectsSearchDebounceTimer) {
        clearTimeout(this.addableProjectsSearchDebounceTimer);
      }
    });
  }

  // Public methods
  public retry(): void {
    this.workspaceError.set(false);
    this.projectsError.set(false);
    this.workspaceReload.update((n) => n + 1);
    this.reload.update((n) => n + 1);
  }

  // Protected methods
  protected toggleSort(field: OrgProjectsSortField): void {
    const firstDir: SortDirection = field === 'company' ? 'asc' : 'desc';
    const flippedDir: SortDirection = this.sortDir() === 'desc' ? 'asc' : 'desc';
    const nextDir: SortDirection = this.sortField() === field ? flippedDir : firstDir;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        sort: field === DEFAULT_ORG_PROJECTS_SORT_FIELD ? null : field,
        dir: nextDir === DEFAULT_ORG_PROJECTS_SORT_DIR ? null : nextDir,
        page: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onPage(event: { first?: number; rows?: number }): void {
    const rows = event.rows ?? this.pageSize();
    const page = Math.floor((event.first ?? 0) / rows) + 1;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page <= 1 ? null : page, size: rows === DEFAULT_ORG_PROJECTS_PAGE_SIZE ? null : rows },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** One navigation clears every filter, the organization scope, team members and the workspace, so no write can restore another's pre-reset params. */
  protected resetFilters(): void {
    this.resettingFilters = true;
    this.filterForm.reset({ foundation: ORG_PROJECTS_ALL_FOUNDATIONS_FILTER, employees: [], company: '' });
    this.resettingFilters = false;
    // The organization scope and team members too, hidden behind "More filters" or not (lfx-self-serve#4735); the URL syncs reset their pickers.
    this.writeQueryParams({
      foundation: null,
      employees: null,
      [ORG_PROJECTS_COMPANY_QUERY_PARAM]: null,
      workspace: null,
      page: null,
      [ORG_SCOPE_QUERY_PARAM]: null,
      [ORG_TEAM_MEMBERS_QUERY_PARAM]: null,
    });
  }

  protected openAddProjects(): void {
    if (!this.canAddProjects()) {
      return;
    }
    // Cancel any debounced search still pending from a previous session so it can't land
    // after — and overwrite — this fresh empty search when the dialog is quickly reopened.
    if (this.addableProjectsSearchDebounceTimer) {
      clearTimeout(this.addableProjectsSearchDebounceTimer);
      this.addableProjectsSearchDebounceTimer = null;
    }
    // Emit the reset (no emitEvent:false) so the derived form-value signal — and the
    // selected count / confirm button / empty state that read it — clear immediately.
    this.addProjectsForm.setValue({ projects: [] });
    this.addProjectsSearchQuery.set('');
    this.addableProjectOptions.set([]);
    this.selectedAddableProjectOptions.set([]);
    this.addProjectsSearchError.set(false);
    this.addProjectsMatchesAlreadyInWorkspace.set(false);
    this.addProjectsSaveError.set(false);
    this.addProjectsDialogOpen.set(true);
    void this.runAddableProjectsSearch('');
  }

  protected handleEmptyStateAction(action: OrgProjectsEmptyAction | undefined): void {
    if (action === 'addProject') {
      this.openAddProjects();
    } else if (action === 'resetFilters') {
      this.resetFilters();
    } else if (action === 'retry') {
      this.retry();
    }
  }

  protected async confirmAddProjects(): Promise<void> {
    const slugs = this.addProjectsForm.getRawValue().projects;
    const account = this.accountContext.selectedAccount();
    const workspace = this.selectedWorkspace();
    if (!account?.uid || !workspace || !slugs.length) {
      this.addProjectsDialogOpen.set(false);
      return;
    }
    const accountUid = account.uid;
    this.addProjectsSaving.set(true);
    this.addProjectsSaveError.set(false);
    try {
      const { workspace: updated } = await firstValueFrom(this.projectsService.addProjectsToWorkspace(accountUid, workspace.id, slugs));
      if (!this.isStillSelectedAccount(accountUid)) {
        return;
      }
      this.mergeWorkspace({ ...updated, name: updated.name || workspace.name }, workspace.id);
      this.reload.update((n) => n + 1);
      this.addProjectsDialogOpen.set(false);
    } catch {
      this.addProjectsSaveError.set(true);
      this.workspaceReload.update((n) => n + 1);
      this.reload.update((n) => n + 1);
    } finally {
      this.addProjectsSaving.set(false);
    }
  }

  protected selectWorkspace(id: OrgProjectsWorkspaceId): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { workspace: id === DEFAULT_ORG_PROJECTS_WORKSPACE_ID ? null : id, page: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected openAddWorkspace(): void {
    this.editingWorkspace.set(null);
    this.workspaceForm.setValue({ name: '' });
    this.workspaceNameError.set(null);
    this.workspaceDialogError.set(null);
    this.workspaceDialogOpen.set(true);
  }

  protected openWorkspaceSettings(workspace: OrgProjectsWorkspace): void {
    this.editingWorkspace.set(workspace);
    this.workspaceForm.setValue({ name: workspace.name });
    this.workspaceNameError.set(null);
    this.workspaceDialogError.set(null);
    this.workspaceDialogOpen.set(true);
  }

  protected async saveWorkspace(): Promise<void> {
    if (this.workspaceDialogPending()) {
      return;
    }
    const name = this.workspaceForm.getRawValue().name.trim();
    if (!name) {
      this.workspaceNameError.set('Workspace name is required.');
      return;
    }
    const account = this.accountContext.selectedAccount();
    if (!account?.uid) {
      return;
    }
    const accountUid = account.uid;
    const editing = this.editingWorkspace();
    this.workspaceDialogAction.set('save');
    this.workspaceNameError.set(null);
    this.workspaceDialogError.set(null);
    try {
      if (editing) {
        const { workspace } = await firstValueFrom(this.projectsService.renameWorkspace(accountUid, editing.id, name));
        if (!this.isStillSelectedAccount(accountUid)) {
          return;
        }
        this.mergeWorkspace({
          ...workspace,
          name,
          projectSlugs: workspace.projectSlugs.length ? workspace.projectSlugs : editing.projectSlugs,
        });
      } else {
        const { workspace } = await firstValueFrom(this.projectsService.createWorkspace(accountUid, name));
        if (!this.isStillSelectedAccount(accountUid)) {
          return;
        }
        this.workspaces.update((list) => [...list, workspace]);
        this.selectWorkspace(workspace.id);
      }
      this.workspaceDialogOpen.set(false);
    } catch {
      this.workspaceDialogError.set('save');
    } finally {
      this.workspaceDialogAction.set(null);
    }
  }

  protected async deleteWorkspace(): Promise<void> {
    if (this.workspaceDialogPending()) {
      return;
    }
    const editing = this.editingWorkspace();
    const account = this.accountContext.selectedAccount();
    if (!editing || !account?.uid || this.isCanonicalDefaultWorkspace(editing)) {
      return;
    }
    const accountUid = account.uid;
    this.workspaceDialogAction.set('delete');
    this.workspaceDialogError.set(null);
    try {
      await firstValueFrom(this.projectsService.deleteWorkspace(accountUid, editing.id));
      if (!this.isStillSelectedAccount(accountUid)) {
        return;
      }
      const wasActive = this.selectedWorkspaceId() === editing.id;
      const remaining = this.workspaces().filter((w) => w.id !== editing.id);
      this.workspaceLoading.set(true);
      this.workspaces.set(remaining.length > 0 ? remaining : [...DEFAULT_ORG_PROJECTS_WORKSPACES]);
      this.workspaceReload.update((n) => n + 1);
      if (wasActive && remaining.length > 0) {
        this.selectWorkspace(remaining[0].id);
      } else if (wasActive) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { workspace: null, page: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
      this.workspaceDialogOpen.set(false);
      this.reload.update((n) => n + 1);
    } catch {
      this.workspaceDialogError.set('delete');
    } finally {
      this.workspaceDialogAction.set(null);
    }
  }

  protected openRowMenu(menu: MenuComponent, project: OrgLensProject, event: Event): void {
    this.rowMenuItems = this.buildRowMenu(project);
    menu.toggle(event);
  }

  protected exportCsv(): void {
    const rows = this.sortedProjects();
    if (!rows.length) {
      return;
    }
    const rollUp = this.isRollUp();
    const header = [
      'Project',
      ...(rollUp ? ['Company'] : []),
      'Health Score',
      'Technical Influence',
      'Ecosystem Influence',
      'Influence Trend (1y) %',
      'Our Contributors',
      ...(rollUp ? [] : ['Our Participants']),
    ];
    const body = rows.map((p) => {
      const orgMetricsUnavailable = this.isOrgMetricsUnavailable(p);
      return [
        p.name,
        ...(rollUp ? [p.organization?.name ?? ''] : []),
        this.healthLabelFor(p),
        orgMetricsUnavailable ? ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL : INFLUENCE_BAND_LABELS[p.technicalInfluence],
        orgMetricsUnavailable ? ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL : INFLUENCE_BAND_LABELS[p.ecosystemInfluence],
        orgMetricsUnavailable ? ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL : p.trend.deltaPct,
        p.contributors.length,
        ...(rollUp ? [] : [p.participants.length]),
      ];
    });
    const slug = this.response()?.orgSlug ?? 'org';
    downloadCsv(`org-lens-projects-${slug}-${localDateStamp()}.csv`, [header, ...body]);
  }

  // Signal-strength bars for an influence band: filled count = rank (Leading 4 → Silent 1 → Non-LF 0),
  // colored by band; remaining bars faded. Non-LF (0 filled) gets a diagonal slash from the template.
  // Geometry mirrors the LFX Insights signal-bar icon: 4 evenly spaced, ascending, rounded bars in a 16×16 box.
  protected bandBars(band: InfluenceBand): OrgProjectsSignalBar[] {
    const heights = [5, 8.3, 11.6, 15];
    const barWidth = 2.6;
    const gap = 1.8;
    const filled = INFLUENCE_BAND_RANK[band];
    return heights.map((h, i) => ({
      x: i * (barWidth + gap),
      y: 16 - h,
      w: barWidth,
      h,
      // Filled bars use the band color; unfilled use a lighter tint of the same color (org dashboard design).
      colorClass: i < filled ? INFLUENCE_BAND_BAR_FILL_CLASS[band] : INFLUENCE_BAND_BAR_FILL_CLASS_LIGHT[band],
    }));
  }
  // Hover tooltip for the Influence Trend sparkline: combined / technical / ecosystem 1y deltas.
  protected trendTooltip(project: OrgLensProject): string {
    const t = project.trend;
    return `<div class="flex flex-col gap-1 text-left">${this.trendTooltipRow('Combined influence', t.deltaPct)}${this.trendTooltipRow('Technical influence', t.technicalDeltaPct)}${this.trendTooltipRow('Ecosystem influence', t.ecosystemDeltaPct)}</div>`;
  }
  protected trendTooltipRow(label: string, value: number): string {
    const sign = value > 0 ? '+' : '';
    return `<div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><span class="truncate text-gray-200">${label}</span><span class="font-semibold ${this.pctColorClass(value)}">${sign}${value}%</span></div>`;
  }
  protected pctColorClass(value: number): string {
    if (value > 1) {
      return 'text-emerald-300';
    }
    if (value < -1) {
      return 'text-red-300';
    }
    return 'text-gray-300';
  }

  // Plain-text trend summary for screen readers / keyboard focus on the sparkline.
  protected trendAriaLabel(project: OrgLensProject): string {
    const t = project.trend;
    const fmt = (v: number): string => `${v > 0 ? '+' : ''}${v}%`;
    return `Influence trend over the past year — combined ${fmt(t.deltaPct)}, technical ${fmt(t.technicalDeltaPct)}, ecosystem ${fmt(t.ecosystemDeltaPct)}.`;
  }
  // Full health summary so keyboard/screen-reader users get the popup's content without a mouse —
  // one shared rule, same text the hero badge uses.
  protected healthAriaLabel(project: OrgLensProject): string {
    return buildHealthAriaLabel({
      label: project.health === 'unavailable' ? null : project.health,
      score: project.healthOverallScore,
      maxScore: project.healthMaxScore,
      coveredCount: project.healthCoveredCategoryCount,
      maintainer: project.healthMaintainer,
      security: project.healthSecurity,
      development: project.healthDevelopment,
    });
  }
  /** The "Add project(s)" multi-select filter box drives the debounced server-side project search. */
  protected onAddProjectsFilter(query: string): void {
    this.addProjectsSearchQuery.set(query);
    // Flip loading synchronously (ahead of the 300ms debounce) when a search will actually run, so the panel
    // shows "Searching…" rather than PrimeNG's instantly-emptied list flashing a false "No projects match".
    const trimmed = query.trim();
    const shouldSearch = !!this.accountContext.selectedAccount()?.uid && !(trimmed.length > 0 && trimmed.length < ORG_PROJECTS_SEARCH_MIN_LENGTH);
    this.addProjectsSearchLoading.set(shouldSearch);
    if (!shouldSearch) {
      // Clear stale error / already-in-workspace flags AND the previous query's options now (not after the
      // debounce), so below the min length the panel doesn't keep offering stale search hits as pickable rows.
      this.addableProjectOptions.set([]);
      this.addProjectsSearchError.set(false);
      this.addProjectsMatchesAlreadyInWorkspace.set(false);
    }
    this.searchAddableProjects(query);
  }

  protected searchAddableProjects(query: string): void {
    // Advance the request token now (not after the debounce) so any in-flight response is immediately stale
    // and cannot repopulate options or clear the loading flag late, re-flashing the false empty state.
    const requestId = ++this.addableProjectsSearchRequestId;
    if (this.addableProjectsSearchDebounceTimer) {
      clearTimeout(this.addableProjectsSearchDebounceTimer);
    }
    this.addableProjectsSearchDebounceTimer = setTimeout(() => {
      void this.runAddableProjectsSearch(query, requestId);
    }, 300);
  }

  private formatTrendDeltaPct(value: number): string {
    const rounded = Math.round(value * 10) / 10;
    if (Math.abs(rounded) <= 1) {
      if (rounded < 0) {
        const abs = Math.abs(rounded);
        const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
        return `−${body}%`;
      }
      const body = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
      return `${body}%`;
    }
    const sign = rounded > 0 ? '+' : '−';
    const abs = Math.abs(rounded);
    const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
    return `${sign}${body}%`;
  }

  private async runAddableProjectsSearch(query: string, requestId = ++this.addableProjectsSearchRequestId): Promise<void> {
    const account = this.accountContext.selectedAccount();
    const trimmed = query.trim();
    if (!account?.uid || (trimmed.length > 0 && trimmed.length < ORG_PROJECTS_SEARCH_MIN_LENGTH)) {
      this.addableProjectOptions.set([]);
      this.addProjectsSearchError.set(false);
      this.addProjectsMatchesAlreadyInWorkspace.set(false);
      this.addProjectsSearchLoading.set(false);
      return;
    }

    this.addProjectsSearchLoading.set(true);
    this.addProjectsSearchError.set(false);
    try {
      const excludeSlugs = [...new Set(this.selectedWorkspace()?.projectSlugs ?? [])];
      // Send the raw (un-trimmed) filter text so the server's substring match stays identical to the
      // PrimeNG multi-select's client-side filter (which matches the raw box text). If the server
      // trimmed but the client did not, a stray leading/trailing space would let the client hide rows
      // the API already returned, leaving the panel misleadingly empty. `trimmed` is used only for the
      // min-length gate above.
      const { results, hasMatchesAlreadyInWorkspace } = await firstValueFrom(this.projectsService.searchProjects(account.uid, query, excludeSlugs));
      if (requestId !== this.addableProjectsSearchRequestId) {
        return;
      }
      this.addableProjectOptions.set(this.mapAddableOptions(results));
      this.addProjectsMatchesAlreadyInWorkspace.set(hasMatchesAlreadyInWorkspace ?? false);
    } catch (err) {
      if (requestId !== this.addableProjectsSearchRequestId) {
        return;
      }
      console.error('Failed to search addable org projects', err);
      this.addableProjectOptions.set([]);
      this.addProjectsMatchesAlreadyInWorkspace.set(false);
      this.addProjectsSearchError.set(true);
    } finally {
      if (requestId === this.addableProjectsSearchRequestId) {
        this.addProjectsSearchLoading.set(false);
      }
    }
  }

  // Private initializers
  private initWorkspaces(): Signal<unknown> {
    const account$ = toObservable(
      computed(() => ({ account: this.accountContext.selectedAccount(), rollUp: this.isRollUp(), cdp: this.isCdp(), _reload: this.workspaceReload() }))
    );
    return toSignal(
      account$.pipe(
        switchMap(({ account, rollUp, cdp }) => {
          // A CDP company has no workspaces (they are stored per company account): the read-only default list only.
          if (cdp || !account?.uid || rollUp) {
            this.workspaces.set([...DEFAULT_ORG_PROJECTS_WORKSPACES]);
            this.workspaceError.set(false);
            return of(null);
          }
          this.workspaceLoading.set(true);
          this.workspaceError.set(false);
          return this.projectsService.getWorkspaces(account.uid).pipe(
            tap((response) => {
              this.workspaces.set(response.workspaces.length ? response.workspaces : [...DEFAULT_ORG_PROJECTS_WORKSPACES]);
            }),
            catchError((err) => {
              console.error('Failed to load org project workspaces', err);
              this.workspaceError.set(true);
              return of(null);
            }),
            finalize(() => this.workspaceLoading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initResponse(): Signal<OrgLensProjectsResponse | null> {
    const account$ = toObservable(
      computed(() => ({
        lens: this.lensCompany.company(),
        account: this.accountContext.selectedAccount(),
        workspace: this.selectedWorkspace(),
        workspaceError: this.workspaceError(),
        workspaceLoading: this.workspaceLoading(),
        _workspaces: this.workspacesResponse(),
        orgScope: this.orgScope(),
        teamMembers: this.teamMembers(),
        rollUp: this.isRollUp(),
        company: this.company(),
        _reload: this.reload(),
      }))
    );
    return toSignal(
      account$.pipe(
        switchMap(({ lens, account, workspace, workspaceError, workspaceLoading, _workspaces, orgScope, teamMembers, rollUp, company }) => {
          // A CDP company: the default list, keyed by its CDP id. The client service sends no account-only parameter for it.
          if (lens.kind === 'cdp') {
            if (!lens.lensKey) {
              this.projectsLoading.set(false);
              return of(null);
            }
            return this.readProjects(lens.lensKey, this.projectsService.getProjects(lens.lensKey, lens.name, [], DEFAULT_ORG_SCOPE, DEFAULT_ORG_TEAM_MEMBERS));
          }
          if (rollUp && account?.uid) {
            return this.readProjects(
              account.uid,
              this.projectsService.getProjects(account.uid, account.accountName ?? '', [], orgScope, teamMembers, company ?? '')
            );
          }
          if (!account?.uid || rollUp || !workspace || workspaceError || workspaceLoading || _workspaces === null) {
            this.projectsLoading.set(false);
            return of(null);
          }
          if (workspace.projectSlugs.length === 0) {
            this.projectsLoading.set(false);
            this.projectsError.set(false);
            return of(this.emptyProjectsResponse(account.accountName ?? '', account.uid));
          }
          return this.readProjects(
            account.uid,
            this.projectsService.getProjects(account.uid, account.accountName ?? '', workspace.projectSlugs, orgScope, teamMembers)
          );
        })
      ),
      { initialValue: null }
    );
  }

  private readProjects(orgUid: string, read$: Observable<OrgLensProjectsResponse>): Observable<OrgLensProjectsResponse | null> {
    this.projectsLoading.set(true);
    this.projectsError.set(false);
    return concat(
      of(null),
      read$.pipe(
        tap((response) => {
          if (response.organizations) this.servedOrganizations.set({ orgUid, organizations: response.organizations });
          for (const project of response.projects) {
            for (const person of [...project.maintainers, ...project.contributors, ...project.participants]) {
              this.employeeLabels.set(person.id, person.name);
            }
          }
        }),
        catchError((err) => {
          console.error('Failed to load org projects', err);
          this.projectsError.set(true);
          return of(null);
        }),
        finalize(() => this.projectsLoading.set(false))
      )
    );
  }

  private initOrganizations(): readonly OrgLensRowOrganization[] | null {
    const served = this.servedOrganizations();
    return served && this.isRollUp() && served.orgUid === this.accountContext.selectedAccount()?.uid ? served.organizations : null;
  }

  private initCompany(): string | null {
    const picked = this.pickedCompany();
    if (!this.isRollUp() || !picked) return '';
    const organizations = this.organizations();
    if (!organizations) return null;
    return organizations.some((organization) => organization.accountId === picked) ? picked : '';
  }

  private initRollUpNotices(): string[] {
    const coverage = this.isRollUp() && !this.projectsError() ? this.response()?.rollUp : undefined;
    if (!coverage) return [];
    return [...(coverage.excludedCount > 0 ? [ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE] : []), ...(!coverage.complete ? [ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE] : [])];
  }

  private initRollUpOrgScope(): Signal<OrgLensOrgScope | null> {
    const request = computed(() => ({
      orgUid: this.accountContext.selectedAccount()?.uid ?? '',
      rollUp: this.isRollUp(),
      company: this.company() ?? '',
      reload: this.reload(),
    }));
    return toSignal(
      toObservable(request).pipe(
        distinctUntilChanged((a, b) => a.orgUid === b.orgUid && a.rollUp === b.rollUp && a.company === b.company && a.reload === b.reload),
        switchMap(({ orgUid, rollUp, company }) => (rollUp && orgUid ? this.orgScopeService.getOrgScope(orgUid, company).pipe(startWith(null)) : of(null)))
      ),
      { initialValue: null }
    );
  }

  private initOrgScopeNote(): string {
    const info = this.isRollUp() ? this.rollUpOrgScope() : null;
    const fallback = info?.hasInsightsOrg && this.orgScope() === 'insights' ? describeRollUpScopeNote(info.organizationsWithoutInsightsOrg) : null;
    return fallback ? `${ORG_SCOPE_PROJECTS_NOTE} ${fallback}` : ORG_SCOPE_PROJECTS_NOTE;
  }

  private initFoundationOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() => this.buildFoundationOptions());
  }

  private initEmployeeOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() => this.buildEmployeeOptions());
  }

  private initFilteredProjects(): Signal<OrgLensProject[]> {
    return computed(() => this.buildFilteredProjects());
  }

  private initSortedProjects(): Signal<OrgLensProject[]> {
    return computed(() => this.buildSortedProjects());
  }

  private countAriaLabel(count: number, singular: string, projectName: string): string {
    return `View ${count} ${count === 1 ? singular : `${singular}s`} for ${projectName}`;
  }

  // Enrich each sorted project with presentation values so the template only reads properties (no in-template logic).
  private initRows(): Signal<OrgProjectsLinkedRow[]> {
    return computed(() =>
      this.sortedProjects().map((project) => {
        // Hoisted from the template: a method call there allocates a new command array per row on every change-detection pass (frontend-checklist §4).
        const organization = project.organization;
        const projectLink = organization
          ? [`/${ORG_LENS_URL_ROOT}`, organization.accountId, 'projects', project.slug]
          : this.orgLens.orgLensLink('projects', project.slug);
        const linkSubject = organization ? `${project.name} (${organization.name})` : project.name;
        // Fallback rows (org has no metrics row for the project) render org-relative metrics as "Unavailable".
        // A `full` row — including a participating project with no code activity — renders every metric for real.
        const orgMetricsUnavailable = this.isOrgMetricsUnavailable(project);
        return {
          ...project,
          projectLink,
          projectLinkAriaLabel: `View ${linkSubject} project detail`,
          rowKey: organization ? `${project.slug}-${organization.accountId}` : project.slug,
          orgMetricsUnavailable,
          // Fallback rows have no org-scoped influence data; render neutral (no bars, "Unavailable") rather
          // than mapProject's active-row fallbacks, which would misreport "Silent" / "Non-LF Project".
          technicalBars: orgMetricsUnavailable ? [] : this.bandBars(project.technicalInfluence),
          ecosystemBars: orgMetricsUnavailable ? [] : this.bandBars(project.ecosystemInfluence),
          technicalBandLabel: orgMetricsUnavailable ? ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL : INFLUENCE_BAND_LABELS[project.technicalInfluence],
          ecosystemBandLabel: orgMetricsUnavailable ? ORG_PROJECTS_METRIC_UNAVAILABLE_LABEL : INFLUENCE_BAND_LABELS[project.ecosystemInfluence],
          healthLabel: this.healthLabelFor(project),
          healthBadge: HEALTH_SCORE_BADGE[this.normalizeHealth(project.health)],
          // Need ≥2 samples to draw a line; a shorter series renders a flat baseline placeholder instead.
          hasTrendData: project.trend.series.length > 1,
          sparklineDataset: {
            labels: project.trend.series.map((_, i) => String(i)),
            datasets: [{ data: project.trend.series, borderColor: INFLUENCE_TREND_COLOR[project.trend.direction], fill: false }],
          },
          trendTooltipHtml: this.trendTooltip(project),
          trendAriaLabel: this.trendAriaLabel(project),
          trendDeltaLabel: this.formatTrendDeltaPct(project.trend.deltaPct),
          showTrendArrow: Math.abs(project.trend.deltaPct) > 1,
          trendArrowIcon: INFLUENCE_TREND_ARROW_ICON[project.trend.direction],
          trendDeltaTextClass: INFLUENCE_TREND_TEXT_CLASS[project.trend.direction],
          trendArrowBadgeClass: INFLUENCE_TREND_ARROW_BADGE_CLASS[project.trend.direction],
          healthAriaLabel: this.healthAriaLabel(project),
          contributorsAriaLabel: this.countAriaLabel(project.contributors.length, 'contributor', linkSubject),
          participantsAriaLabel: this.countAriaLabel(project.participants.length, 'participant', project.name),
        };
      })
    );
  }

  private initWorkspaceDialogErrorMessage(): string | null {
    const error = this.workspaceDialogError();
    if (error === 'delete') {
      return 'Could not delete this workspace. Try again.';
    }
    if (error === 'save') {
      return this.editingWorkspace() ? 'Could not save workspace changes. Try again.' : 'Could not create this workspace. Try again.';
    }
    return null;
  }

  private requestedSortField(): OrgProjectsSortField {
    const raw = this.queryParamMap().get('sort');
    return raw && VALID_ORG_PROJECTS_SORT_FIELDS.has(raw as OrgProjectsSortField) ? (raw as OrgProjectsSortField) : DEFAULT_ORG_PROJECTS_SORT_FIELD;
  }

  private initSortField(): OrgProjectsSortField {
    const field = this.requestedSortField();
    const unsupportedField: OrgProjectsSortField = this.isRollUp() ? 'participants' : 'company';
    return field === unsupportedField ? DEFAULT_ORG_PROJECTS_SORT_FIELD : field;
  }

  private initSortDir(): SortDirection {
    if (this.requestedSortField() !== this.sortField()) return DEFAULT_ORG_PROJECTS_SORT_DIR;
    return this.queryParamMap().get('dir') === 'asc' ? 'asc' : DEFAULT_ORG_PROJECTS_SORT_DIR;
  }

  private initSortIconMap(): Record<OrgProjectsSortField, string> {
    const field = this.sortField();
    const active = this.sortDir() === 'asc' ? 'fa-solid fa-sort-up text-blue-500' : 'fa-solid fa-sort-down text-blue-500';
    const inactive = 'fa-light fa-sort text-gray-300';
    return {
      name: field === 'name' ? active : inactive,
      health: field === 'health' ? active : inactive,
      technicalInfluence: field === 'technicalInfluence' ? active : inactive,
      ecosystemInfluence: field === 'ecosystemInfluence' ? active : inactive,
      influenceTrend: field === 'influenceTrend' ? active : inactive,
      contributors: field === 'contributors' ? active : inactive,
      participants: field === 'participants' ? active : inactive,
      company: field === 'company' ? active : inactive,
    };
  }

  private initAriaSortMap(): Record<OrgProjectsSortField, OrgProjectsAriaSort> {
    const field = this.sortField();
    const active: OrgProjectsAriaSort = this.sortDir() === 'asc' ? 'ascending' : 'descending';
    return {
      name: field === 'name' ? active : 'none',
      health: field === 'health' ? active : 'none',
      technicalInfluence: field === 'technicalInfluence' ? active : 'none',
      ecosystemInfluence: field === 'ecosystemInfluence' ? active : 'none',
      influenceTrend: field === 'influenceTrend' ? active : 'none',
      contributors: field === 'contributors' ? active : 'none',
      participants: field === 'participants' ? active : 'none',
      company: field === 'company' ? active : 'none',
    };
  }

  private initPageSize(): number {
    const raw = Number(this.queryParamMap().get('size'));
    return ORG_PROJECTS_PAGE_SIZE_OPTIONS.includes(raw) ? raw : DEFAULT_ORG_PROJECTS_PAGE_SIZE;
  }

  private initPageFirst(): number {
    const page = Math.max(1, Number(this.queryParamMap().get('page')) || 1);
    return (page - 1) * this.pageSize();
  }

  private initSelectedWorkspaceId(): OrgProjectsWorkspaceId {
    const list = this.workspaces();
    const raw = this.queryParamMap().get('workspace');
    if (raw && list.some((w) => w.id === raw)) {
      return raw;
    }
    const defaultWorkspace = list.find((w) => w.id === DEFAULT_ORG_PROJECTS_WORKSPACE_ID || w.name === DEFAULT_ORG_PROJECTS_WORKSPACE_NAME);
    if (defaultWorkspace) {
      return defaultWorkspace.id;
    }
    return list[0]?.id ?? DEFAULT_ORG_PROJECTS_WORKSPACE_ID;
  }

  private initAddProjectDisabledReason(): string | undefined {
    if (!this.hasCompany()) return 'Select a company first';
    if (!this.canManageWorkspaces()) return 'You have view-only access to this company';
    if (this.loading()) return 'Projects are still loading';
    if (this.error()) return 'Resolve the loading error first';
    if (!this.selectedWorkspace()) return 'No workspace is selected';
    return undefined;
  }

  private initTableEmptyState(): OrgProjectsEmptyState {
    if (this.isCdp()) {
      // A read-only default list: nothing to add, and the foundation filter is the only filter.
      return (this.response()?.projects.length ?? 0) === 0
        ? {
            icon: 'fa-light fa-folder-open',
            title: 'No projects with activity yet',
            subtitle: 'Linux Foundation projects will appear here once this company has activity in them.',
          }
        : {
            icon: 'fa-light fa-filter-slash',
            title: 'No results for filters',
            subtitle: 'Clear your filters to see every project.',
            ctaLabel: 'Reset filters',
            ctaIcon: 'fa-light fa-rotate-left',
            action: 'resetFilters',
          };
    }
    const rollUp = this.isRollUp();
    const workspace = rollUp ? null : this.selectedWorkspace();
    if (workspace && !this.isCanonicalDefaultWorkspace(workspace) && workspace.projectSlugs.length === 0) {
      // The CTA is the same mutation the toolbar button gates, so it has to answer to the same grant:
      // for a read-only caller `openAddProjects()` returns silently, leaving a button that does
      // nothing.
      if (!this.canManageWorkspaces()) {
        return {
          icon: 'fa-light fa-folder-open',
          title: 'No projects in this workspace yet',
          subtitle: 'An administrator of this company can add projects to this workspace.',
        };
      }
      return {
        icon: 'fa-light fa-folder-plus',
        title: 'No projects in this workspace yet',
        subtitle: 'Add projects from your company catalog to start tracking this workspace.',
        ctaLabel: 'Add Project',
        ctaIcon: 'fa-light fa-plus',
        action: 'addProject',
      };
    }

    if ((this.response()?.projects.length ?? 0) === 0 && !(rollUp && this.company())) {
      if (workspace && workspace.projectSlugs.length > 0) {
        return {
          icon: 'fa-light fa-triangle-exclamation',
          title: 'Could not load projects for this workspace',
          subtitle: 'Your saved project list did not match any catalog rows. Retry or add projects again.',
          ctaLabel: 'Retry',
          ctaIcon: 'fa-light fa-rotate-right',
          action: 'retry',
        };
      }
      return {
        icon: 'fa-light fa-folder-open',
        title: 'No projects with activity yet',
        subtitle: rollUp
          ? 'Projects will appear here once your companies have activity in the catalog.'
          : 'Projects will appear here once this company has activity in the catalog.',
      };
    }

    return {
      icon: 'fa-light fa-filter-slash',
      title: 'No results for filters',
      subtitle: rollUp ? 'Try a different company or clear your filters.' : 'Try a different workspace or clear your filters.',
      ctaLabel: 'Reset filters',
      ctaIcon: 'fa-light fa-rotate-left',
      action: 'resetFilters',
    };
  }

  private isStillSelectedAccount(accountUid: string): boolean {
    return this.accountContext.selectedAccount()?.uid === accountUid;
  }

  private isCanonicalDefaultWorkspace(workspace: Pick<OrgProjectsWorkspace, 'id' | 'name'>): boolean {
    return workspace.id === DEFAULT_ORG_PROJECTS_WORKSPACE_ID || workspace.name === DEFAULT_ORG_PROJECTS_WORKSPACE_NAME;
  }

  private buildFoundationOptions(): { label: string; value: string }[] {
    const bySlug = new Map<string, string>();
    for (const project of this.response()?.projects ?? []) {
      bySlug.set(project.foundation.slug, project.foundation.name);
    }
    const options = [...bySlug.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return [{ label: 'All Foundations', value: ORG_PROJECTS_ALL_FOUNDATIONS_FILTER }, ...options];
  }

  private buildEmployeeOptions(): { label: string; value: string }[] {
    const byId = new Map<string, string>();
    for (const project of this.response()?.projects ?? []) {
      for (const person of [...project.maintainers, ...project.contributors]) {
        byId.set(person.id, person.name);
      }
    }
    const options = [...byId.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    // A selected id no project here lists (stale link, other workspace) stays offered so the picker can show and remove it.
    for (const id of new Set(this.formValue().employees ?? [])) {
      if (!byId.has(id)) options.push({ value: id, label: this.employeeLabels.get(id) ?? id });
    }
    return options;
  }

  private buildFilteredProjects(): OrgLensProject[] {
    const all = this.response()?.projects ?? [];
    const foundation = this.formValue().foundation ?? ORG_PROJECTS_ALL_FOUNDATIONS_FILTER;
    // The Employees filter matches code activity only (maintainers + contributors). Participants include
    // event attendance attributed to every project in a foundation, which would match nearly every row.
    // Unknown ids (stale links, or maintainer-only people while roles are unavailable) stay in the
    // predicate and match nothing, so a selection never widens the list or the CSV export.
    // The all employee view and a CDP company have no Employees picker and their rosters are anonymised, so a real member
    // id from a shared link matches nothing: the filter is ignored there rather than emptying the table and the CSV.
    const employees = this.hidesEmployees() ? [] : (this.formValue().employees ?? []);
    return all
      .filter((p) => foundation === ORG_PROJECTS_ALL_FOUNDATIONS_FILTER || p.foundation.slug === foundation)
      .filter((p) => employees.length === 0 || [...p.maintainers, ...p.contributors].some((person) => employees.includes(person.id)));
  }

  private buildSortedProjects(): OrgLensProject[] {
    const projects = [...this.filteredProjects()];
    const field = this.sortField();
    const dir = this.sortDir();
    const rollUp = this.isRollUp();
    projects.sort((a, b) => this.compareProjects(a, b, field, dir, rollUp));
    return projects;
  }

  private compareProjects(a: OrgLensProject, b: OrgLensProject, field: OrgProjectsSortField, dir: SortDirection, rollUp: boolean): number {
    if (field === 'health') {
      const availability = this.compareHealthAvailability(a.health, b.health);
      if (availability !== 0) {
        return availability;
      }
    }
    if (field === 'technicalInfluence' || field === 'ecosystemInfluence' || field === 'influenceTrend') {
      const availability = this.compareInfluenceAvailability(a, b);
      if (availability !== 0) {
        return availability;
      }
    }
    const primary = this.compareByField(a, b, field);
    const directed = dir === 'asc' ? primary : -primary;
    if (directed !== 0) {
      return directed;
    }
    if (rollUp) {
      return a.name.localeCompare(b.name, 'en-US') || this.compareByField(a, b, 'company');
    }
    const participantTie = b.participants.length - a.participants.length;
    return participantTie !== 0 ? participantTie : a.name.localeCompare(b.name);
  }

  private compareByField(a: OrgLensProject, b: OrgLensProject, field: OrgProjectsSortField): number {
    switch (field) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'health':
        return this.healthRank(a.health) - this.healthRank(b.health);
      case 'technicalInfluence':
        return INFLUENCE_BAND_RANK[a.technicalInfluence] - INFLUENCE_BAND_RANK[b.technicalInfluence];
      case 'ecosystemInfluence':
        return INFLUENCE_BAND_RANK[a.ecosystemInfluence] - INFLUENCE_BAND_RANK[b.ecosystemInfluence];
      case 'influenceTrend':
        return a.trend.deltaPct - b.trend.deltaPct;
      case 'contributors':
        return a.contributors.length - b.contributors.length;
      case 'participants':
        return a.participants.length - b.participants.length;
      case 'company':
        return (a.organization?.name ?? '').localeCompare(b.organization?.name ?? '', 'en-US');
      default:
        return 0;
    }
  }

  private normalizeHealth(health: HealthScore): HealthScore {
    return Object.prototype.hasOwnProperty.call(HEALTH_SCORE_BADGE, health) ? health : 'unavailable';
  }

  // Band label, marked partial from the BFF-sourced covered count; an unavailable badge never gets the marker.
  private healthLabelFor(project: OrgLensProject): string {
    const health = this.normalizeHealth(project.health);
    const label = HEALTH_SCORE_LABELS[health];
    if (health === 'unavailable') {
      return label;
    }
    return formatHealthLabel(label, isPartialHealthScore(project.healthCoveredCategoryCount));
  }

  // Fallback rows (explicit health-only/unavailable, influence/trend "Unavailable") always sort after measured rows,
  // both directions — mirroring how health availability sinks unavailable rows. Participating no-activity rows are `full`.
  private compareInfluenceAvailability(a: OrgLensProject, b: OrgLensProject): number {
    const aUnavailable = this.isOrgMetricsUnavailable(a);
    const bUnavailable = this.isOrgMetricsUnavailable(b);
    if (aUnavailable === bUnavailable) {
      return 0;
    }
    return aUnavailable ? 1 : -1;
  }

  /**
   * True for explicit fallback rows. Honors either discriminator so rolling-deploy skew is safe in both directions:
   * - new FE + old BFF fallback (`noActivityYet: true`, no `metricsState`) → unavailable
   * - new FE + old BFF full row (neither flag) → full
   * - new FE + new BFF → `metricsState` wins
   */
  private isOrgMetricsUnavailable(project: { metricsState?: OrgLensProject['metricsState']; noActivityYet?: boolean }): boolean {
    if (project.metricsState === 'health-only' || project.metricsState === 'unavailable') {
      return true;
    }
    if (project.metricsState === 'full') {
      return false;
    }
    // Missing metricsState (pre-close-out BFF): honor the legacy flag.
    return project.noActivityYet === true;
  }

  private compareHealthAvailability(a: OrgLensProject['health'], b: OrgLensProject['health']): number {
    const aUnavailable = this.normalizeHealth(a) === 'unavailable';
    const bUnavailable = this.normalizeHealth(b) === 'unavailable';
    if (aUnavailable === bUnavailable) {
      return 0;
    }
    return aUnavailable ? 1 : -1;
  }

  private healthRank(health: OrgLensProject['health']): number {
    switch (this.normalizeHealth(health)) {
      case 'excellent':
        return 5;
      case 'healthy':
        return 4;
      case 'fair':
        return 3;
      case 'concerning':
        return 2;
      case 'critical':
        return 1;
      default:
        return 0;
    }
  }

  private buildRowMenu(project: OrgLensProject): MenuItem[] {
    // The row menu's only entry mutates the workspace, so a caller who cannot manage
    // workspaces gets an empty menu rather than an action that would be refused upstream.
    if (!this.canManageWorkspaces()) return [];
    return [{ label: 'Hide project from workspace', icon: 'fa-light fa-eye-slash', command: () => this.hideFromWorkspace(project.slug) }];
  }

  private async hideFromWorkspace(slug: string): Promise<void> {
    const account = this.accountContext.selectedAccount();
    const workspace = this.selectedWorkspace();
    if (!account?.uid || !workspace) {
      return;
    }
    const accountUid = account.uid;
    try {
      const { workspace: updated } = await firstValueFrom(this.projectsService.removeProjectFromWorkspace(accountUid, workspace.id, slug));
      // A writer can switch company while the request runs, and the next company's list carries the same synthetic
      // default id, so merging now would replace that company's workspace with this one's.
      if (!this.isStillSelectedAccount(accountUid)) {
        return;
      }
      this.mergeWorkspace({ ...updated, name: updated.name || workspace.name }, workspace.id);
      this.reload.update((n) => n + 1);
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'Could not update workspace',
        detail: 'The project was not hidden from this workspace. Please try again.',
      });
    }
  }

  /**
   * Replaces the workspace an edit was requested for. `replacesId` is that workspace's id before the edit: for a writer shown
   * the synthetic default, the server creates the real default and answers with its UUID, so the answer's own id would match
   * nothing in the list and the next edit would send the synthetic id again.
   */
  private mergeWorkspace(workspace: OrgProjectsWorkspace, replacesId: OrgProjectsWorkspaceId = workspace.id): void {
    this.workspaces.update((list) => {
      if (list.some((item) => item.id === replacesId)) {
        return list.map((item) => (item.id === replacesId ? workspace : item));
      }
      // The first edit of the synthetic default already swapped that row to the real default's id, so a second edit
      // still in flight no longer finds the synthetic id. Match the canonical default row by name, as the server does.
      if (replacesId === DEFAULT_ORG_PROJECTS_WORKSPACE_ID) {
        const target = list.find((item) => this.isCanonicalDefaultWorkspace(item));
        return target ? list.map((item) => (item === target ? workspace : item)) : list;
      }
      return list;
    });
  }

  private mapAddableOptions(results: OrgLensProjectSearchResult[]): AddableProjectOption[] {
    const inWorkspace = new Set(this.selectedWorkspace()?.projectSlugs ?? []);
    return results
      .filter((project) => !inWorkspace.has(project.slug))
      .map((project) => ({ value: project.slug, label: project.name, logoUrl: project.logoUrl }));
  }

  private syncSelectedAddableProjectOptions(): void {
    const selected = new Set(this.addProjectsForm.getRawValue().projects);
    const options = this.mergeAddableOptions([...this.selectedAddableProjectOptions(), ...this.addableProjectOptions()]);
    this.selectedAddableProjectOptions.set(options.filter((option) => selected.has(option.value)));
  }

  private mergeAddableOptions(options: AddableProjectOption[]): AddableProjectOption[] {
    const byValue = new Map<string, AddableProjectOption>();
    for (const option of options) {
      byValue.set(option.value, option);
    }
    return [...byValue.values()];
  }

  private emptyProjectsResponse(orgName: string, orgUid: string): OrgLensProjectsResponse {
    return {
      orgSlug:
        orgName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || orgUid,
      orgName,
      dataUpdatedAt: new Date().toISOString(),
      projects: [],
    };
  }

  private readEmployeesFromUrl(): string[] {
    const raw = this.route.snapshot.queryParamMap.get('employees');
    return raw ? raw.split(',').filter(Boolean) : [];
  }

  /** Merges `queryParams` into the URL once no other navigation (an org switch swapping the path) is in flight. */
  private writeQueryParams(queryParams: Params): void {
    runWhenRouterIdle(this.router, this.destroyRef, () => {
      void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }
}
