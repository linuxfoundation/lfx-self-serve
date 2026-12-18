// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, input, PLATFORM_ID, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ComponentType } from '@angular/cdk/overlay';
import { Router, RouterLink } from '@angular/router';
import { SkeletonModule } from 'primeng/skeleton';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { TooltipModule } from 'primeng/tooltip';
import { TagComponent } from '@components/tag/tag.component';
import { OrgLensFoundationsService } from '@services/org-lens-foundations.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgOverviewRollUpService } from '@services/org-overview-roll-up.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { PlausibleService } from '@services/plausible.service';
import { BoardMembersService } from '@modules/dashboards/org/org-people/services/board-members.service';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';
import { catchError, combineLatest, distinctUntilChanged, forkJoin, map, of, skip, startWith, switchMap, tap } from 'rxjs';

import {
  ORG_COMMITS_DEFINITION,
  ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE,
  ORG_LENS_FOUNDATIONS_INITIAL_STATE,
  ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG,
  ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP,
  ORG_LF_MAINTAINER_ROLES_LABEL,
  ORG_LF_PROJECT_MAINTAINER_ROLES_DEFINITION,
} from '@lfx-one/shared/constants';
import type {
  OrgLensFoundationRow,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensFoundationsSectionState,
  OrgLensGovernanceSeatsState,
  OrgLensTilePanelData,
  OrgLensTilePanelKind,
  OrgOverviewCompany,
} from '@lfx-one/shared/interfaces';

import { toGovernancePanelRows } from './helpers/tile-panels.helper';
import { FoundationRowComponent } from './components/foundation-row.component';
import { FoundationsStatStripComponent } from './components/foundations-stat-strip.component';
import { FoundationsPanelComponent } from './components/tile-panels/foundations-panel.component';
import { GovernancePanelComponent } from './components/tile-panels/governance-panel.component';
import { MeetingsPanelComponent } from './components/tile-panels/meetings-panel.component';
import { ProjectsPanelComponent } from './components/tile-panels/projects-panel.component';

/** Parent for Org Lens "Foundations and Projects" — owns fetch keyed on selected org, status signal, row expansion, retry, and first-render telemetry. */
@Component({
  selector: 'lfx-org-overview-foundations-and-projects',
  imports: [DecimalPipe, FoundationRowComponent, FoundationsStatStripComponent, RouterLink, SkeletonModule, TagComponent, TooltipModule],
  templateUrl: './org-overview-foundations-and-projects.component.html',
  styleUrls: ['./org-overview-foundations-and-projects.component.scss'],
})
export class OrgOverviewFoundationsAndProjectsComponent {
  private readonly overviewCompany = inject(OrgOverviewCompanyService);
  private readonly rollUp = inject(OrgOverviewRollUpService);
  private readonly foundationsService = inject(OrgLensFoundationsService);
  private readonly orgLens = inject(OrgLensNavigationService);
  private readonly viewMode = inject(OrgLensViewModeService);
  private readonly plausibleService = inject(PlausibleService);
  private readonly router = inject(Router);
  private readonly drawer = inject(UiDrawerService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly boardService = inject(BoardMembersService);
  private readonly committeeService = inject(CommitteeMembersService);

  public readonly company = input<OrgOverviewCompany | null>(null);

  private readonly sectionCompany: Signal<OrgOverviewCompany> = computed(() => this.company() ?? this.overviewCompany.company());

  private readonly retryTrigger = signal(0);
  private readonly governanceRetry = signal(0);
  private readonly expansionState = signal<Record<string, boolean>>({});
  private readonly viewedOrgs = new Set<string>();

  // Hoisted from the template: a method call there allocates a new command array on every change-detection pass (frontend-checklist §4).
  protected readonly membershipsLink: Signal<string[]> = computed(() => this.companyLink('memberships'));

  /** A CDP company (no linked company account): no Memberships or project page to open, and membership figures that are not known. */
  protected readonly isCdp: Signal<boolean> = computed(() => this.sectionCompany().kind === 'cdp');

  /**
   * The Memberships page is hidden in the all employee view (epic #5845) and a CDP company has none yet
   * (lfx-self-serve#6609), so its link is not rendered there.
   */
  protected readonly showMembershipsLink: Signal<boolean> = computed(() => !this.viewMode.isEmployeeView() && !this.isCdp());

  /**
   * Which tiles open a detail panel. All employee view: a tile stays a plain figure where its destination page is hidden (Memberships, People;
   * epic #5845). A CDP company's Foundations tile is not measured (no linked account), so it does not open either.
   */
  protected readonly openableTiles: Signal<Record<OrgLensTilePanelKind, boolean>> = computed(() => {
    const employee = this.viewMode.isEmployeeView();
    return {
      foundations: !employee && this.membershipAvailable(),
      projects: true,
      governance: !employee,
      meetings: true,
    };
  });

  /** The all employee view shows Board member and Committee member columns (yes or no) in place of the role, voting and governance columns. */
  protected readonly employeeView: Signal<boolean> = this.viewMode.isEmployeeView;

  /** Columns of the foundations table, for the detail row's colspan. */
  protected readonly columnCount: Signal<number> = computed(() => (this.viewMode.isEmployeeView() ? 3 : 4));

  protected readonly commitsDefinition = ORG_COMMITS_DEFINITION;
  protected readonly maintainerRolesLabel = ORG_LF_MAINTAINER_ROLES_LABEL;
  protected readonly maintainerRolesDefinition = ORG_LF_PROJECT_MAINTAINER_ROLES_DEFINITION;

  protected readonly membershipUnavailableTag = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG;
  protected readonly membershipUnavailableTooltip = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP;

  protected readonly companyName = computed<string>(() => this.sectionCompany().name || 'Your Company');

  /** The key the rows are read by: the org uid, or a CDP company's CDP id. */
  private readonly orgUid$ = toObservable(this.sectionCompany).pipe(
    map((company) => company.lensKey),
    distinctUntilChanged()
  );
  private readonly retryTrigger$ = toObservable(this.retryTrigger);

  /** Combined stream: re-fetches on selected-account change OR retry tick. `retryTrigger$` is signal-backed and emits its current value on subscribe, so no `startWith(0)` needed. */
  private readonly state = toSignal(
    combineLatest([this.orgUid$, this.retryTrigger$]).pipe(
      switchMap(([orgUid]) => {
        if (!orgUid) {
          return of<OrgLensFoundationsSectionState>({ status: 'empty', data: ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE });
        }
        return this.foundationsService.getFoundationsAndProjects(orgUid).pipe(
          map<OrgLensFoundationsAndProjectsResponse, OrgLensFoundationsSectionState>((data) => ({
            status: data.rows.length === 0 ? 'empty' : 'ready',
            data,
          })),
          startWith<OrgLensFoundationsSectionState>({ status: 'loading', data: null }),
          catchError(() => of<OrgLensFoundationsSectionState>({ status: 'error', data: null })),
          tap((s) => {
            if (s.status === 'ready' || s.status === 'empty') {
              this.emitOverviewViewOnce(orgUid);
            }
            this.reportToRollUp(s);
          })
        );
      })
    ),
    { initialValue: ORG_LENS_FOUNDATIONS_INITIAL_STATE }
  );

  /**
   * The company's named Governance seats, read once for this section and shared by the Governance Roles tile and its panel (opening
   * the panel does not read again). Off for a CDP company and in the all employee view, where the tile keeps the warehouse figure.
   */
  protected readonly governanceState: Signal<OrgLensGovernanceSeatsState> = this.initGovernanceState();

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly error = computed(() => this.state().status === 'error');
  protected readonly isEmpty = computed(() => this.state().status === 'empty');
  protected readonly statStrip = computed(() => (this.state().data ?? ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE).statStrip);
  protected readonly rows = computed<OrgLensFoundationRow[]>(() => (this.state().data ?? ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE).rows);

  /**
   * False when the response says the membership figures are not known (a company with no linked account): the
   * Foundations tile and the Company Role and Voting Status headers then carry the "Not available" tag. A response
   * without the field (an account answer cached before it existed) reads as known.
   */
  protected readonly membershipAvailable = computed<boolean>(() => this.state().data?.membership?.available !== false);

  /** Boolean lookup map for the template — avoids isExpanded() method call in bindings. */
  protected readonly expansionMap = computed(() => this.expansionState());

  public constructor() {
    // Reset row expansion whenever the selected account actually changes (skip the initial emission so the empty map isn't overwritten on first mount).
    this.orgUid$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.expansionState.set({});
    });
  }

  protected toggleExpansion(foundationId: string): void {
    this.expansionState.update((state) => {
      const next = { ...state };
      if (next[foundationId]) {
        delete next[foundationId];
      } else {
        next[foundationId] = true;
      }
      return next;
    });
  }

  /** Opens the panel of a stat-strip tile in a right-side drawer, from the rows already loaded. */
  protected openTilePanel(kind: OrgLensTilePanelKind): void {
    if (!this.openableTiles()[kind]) return;
    const data: OrgLensTilePanelData = {
      companyName: this.companyName(),
      lensKey: this.sectionCompany().lensKey,
      isCdp: this.isCdp(),
      strip: this.statStrip(),
      rows: this.rows(),
      footerLink: this.panelFooterLink(kind),
      projectLinkBase: this.isCdp() ? null : this.companyLink('projects'),
      governance: this.governanceState().status === 'off' ? null : { state: this.governanceState, retry: () => this.retryGovernance() },
    };
    const panel: Record<OrgLensTilePanelKind, ComponentType<unknown>> = {
      foundations: FoundationsPanelComponent,
      projects: ProjectsPanelComponent,
      governance: GovernancePanelComponent,
      meetings: MeetingsPanelComponent,
    };
    this.drawer.open(panel[kind], { width: 560, data });
  }

  protected retryGovernance(): void {
    this.governanceRetry.update((n) => n + 1);
  }

  protected retry(): void {
    this.retryTrigger.update((n) => n + 1);
  }

  protected onRowClick(payload: { foundationName: string; isMember: boolean }): void {
    const orgId = this.telemetryOrgId();
    if (!orgId) return;
    this.plausibleService.trackEvent('mfp_row_click', {
      orgId,
      foundationName: payload.foundationName,
      isMember: payload.isMember,
    });
  }

  protected onCaretToggle(payload: { foundationName: string; expanded: boolean }): void {
    const orgId = this.telemetryOrgId();
    if (!orgId) return;
    this.plausibleService.trackEvent('mfp_caret_toggle', {
      orgId,
      foundationName: payload.foundationName,
      expanded: payload.expanded,
    });
  }

  protected onProjectClick(payload: { projectId: string; projectName: string }): void {
    const orgId = this.telemetryOrgId();
    if (!orgId) return;
    this.plausibleService.trackEvent('mfp_project_row_click', {
      orgId,
      projectId: payload.projectId,
      projectName: payload.projectName,
    });
  }

  /** A project row opens its Company Lens project page; a CDP company has none, so its rows are not links. */
  protected projectOpens(project: OrgLensFoundationRow['projects'][number]): boolean {
    return project.isLfProject && !this.isCdp();
  }

  protected onProjectRowClick(project: OrgLensFoundationRow['projects'][number]): void {
    if (!this.projectOpens(project)) return;
    this.onProjectClick({ projectId: project.projectId, projectName: project.projectName });
    void this.router.navigate(this.companyLink('projects', project.projectSlug || project.projectId));
  }

  protected onProjectRowKeydown(event: KeyboardEvent, project: OrgLensFoundationRow['projects'][number]): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!this.projectOpens(project)) return;
    event.preventDefault();
    this.onProjectRowClick(project);
  }

  /** The panel footer's page, or `null` where that page is hidden in the all employee view or does not exist for a CDP company. */
  private panelFooterLink(kind: OrgLensTilePanelKind): string[] | null {
    if (this.isCdp()) {
      // A CDP company has a Projects and a People page, and no Memberships or Meetings page.
      if (kind === 'projects') return this.companyLink('projects');
      return kind === 'governance' ? this.companyLink('people') : null;
    }
    switch (kind) {
      case 'foundations':
        return this.showMembershipsLink() ? this.companyLink('memberships') : null;
      case 'projects':
        return this.companyLink('projects');
      case 'governance':
        return this.employeeView() ? null : this.companyLink('people');
      case 'meetings':
        return this.companyLink('meetings');
    }
  }

  /** The company id product analytics may carry: an account company's only. A CDP company's id never leaves the page as telemetry. */
  private telemetryOrgId(): string | null {
    const company = this.sectionCompany();
    return company.kind === 'account' ? company.key : null;
  }

  private companyLink(page: string, ...rest: string[]): string[] {
    // A CDP company never updates the selected account, so its links are built from its own key, never from the selection.
    const company = this.company() ?? (this.isCdp() ? this.sectionCompany() : null);
    return company ? this.orgLens.companyLink(company.key, page, ...rest) : this.orgLens.orgLensLink(page, ...rest);
  }

  /** In a roll-up, tells the page what this company's section showed, so the sections can be ordered by foundations and projects. */
  private reportToRollUp(state: OrgLensFoundationsSectionState): void {
    const company = this.company();
    if (!company || state.status === 'loading') return;
    const strip = state.data?.statStrip;
    this.rollUp.reportSection(company.key, strip ? { foundations: strip.foundations.total ?? 0, projects: strip.projects.total } : null);
  }

  private initGovernanceState(): Signal<OrgLensGovernanceSeatsState> {
    // The key the seats are read by; empty (off) where the tile keeps the warehouse figure.
    const key$ = toObservable(computed(() => (this.isCdp() || this.viewMode.isEmployeeView() ? '' : this.sectionCompany().lensKey))).pipe(
      distinctUntilChanged()
    );
    return toSignal(
      combineLatest([key$, toObservable(this.governanceRetry)]).pipe(
        switchMap(([key]) => {
          if (!key) return of<OrgLensGovernanceSeatsState>({ status: 'off', seats: [] });
          // Server render reads nothing (like the People tabs); the browser reads after hydration, so the tile holds its dash until then.
          if (!isPlatformBrowser(this.platformId)) return of<OrgLensGovernanceSeatsState>({ status: 'loading', seats: [] });
          return forkJoin([this.boardService.getBoardMembers(key), this.committeeService.getCommitteeMembers(key)]).pipe(
            map(
              ([board, committee]): OrgLensGovernanceSeatsState => ({
                status: 'ready',
                seats: [...toGovernancePanelRows(board.assignments, 'Board'), ...toGovernancePanelRows(committee.assignments, 'Committee')],
              })
            ),
            startWith<OrgLensGovernanceSeatsState>({ status: 'loading', seats: [] }),
            catchError((error: unknown) => {
              console.error('Failed to read the governance seats for the Overview tile', error);
              return of<OrgLensGovernanceSeatsState>({ status: 'error', seats: [] });
            })
          );
        })
      ),
      { initialValue: { status: 'loading', seats: [] } }
    );
  }

  private emitOverviewViewOnce(orgUid: string): void {
    if (this.isCdp() || this.viewedOrgs.has(orgUid)) return;
    this.viewedOrgs.add(orgUid);
    this.plausibleService.trackEvent('overview_view', { orgId: orgUid });
  }
}
