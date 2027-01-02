// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, inject, input, PLATFORM_ID, signal, Signal } from '@angular/core';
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
import { catchError, combineLatest, endWith, filter, map, Observable, of, skip, startWith, switchMap, take, takeUntil, tap } from 'rxjs';

import {
  ORG_COMMITS_DEFINITION,
  ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE,
  ORG_LENS_FOUNDATIONS_INITIAL_STATE,
  ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG,
  ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP,
  ORG_OVERVIEW_PROJECT_COLLABORATORS_DEFINITION,
  ORG_OVERVIEW_PROJECT_CONTRIBUTORS_DEFINITION,
  ORG_OVERVIEW_PROJECT_MAINTAINER_ROLES_DEFINITION,
  ORG_OVERVIEW_TECHNICAL_INFLUENCE_DEFINITION,
} from '@lfx-one/shared/constants';
import { buildInfluenceSignalBars } from '@lfx-one/shared/utils';
import type {
  OrgLensFoundationRow,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensFoundationsSectionState,
  OrgLensGovernanceRolesState,
  OrgLensTilePanelData,
  OrgLensTilePanelKind,
  OrgOverviewCompany,
} from '@lfx-one/shared/interfaces';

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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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
      governance: !employee && this.governanceState().status === 'ready',
      meetings: true,
    };
  });

  /** The all employee view shows Board member and Committee member columns (yes or no) in place of the governance, voting and participation columns. */
  protected readonly employeeView: Signal<boolean> = this.viewMode.isEmployeeView;

  /** Columns of the foundations table, for the detail row's colspan. */
  protected readonly columnCount: Signal<number> = computed(() => (this.viewMode.isEmployeeView() ? 3 : 4));

  protected readonly commitsDefinition = ORG_COMMITS_DEFINITION;
  protected readonly maintainerRolesDefinition = ORG_OVERVIEW_PROJECT_MAINTAINER_ROLES_DEFINITION;
  protected readonly contributorsDefinition = ORG_OVERVIEW_PROJECT_CONTRIBUTORS_DEFINITION;
  protected readonly collaboratorsDefinition = ORG_OVERVIEW_PROJECT_COLLABORATORS_DEFINITION;
  protected readonly technicalInfluenceDefinition = ORG_OVERVIEW_TECHNICAL_INFLUENCE_DEFINITION;
  /** The Projects page's signal bars per level, built once so the template makes no calls. */
  protected readonly influenceBars = {
    Leading: buildInfluenceSignalBars('leading'),
    Contributing: buildInfluenceSignalBars('contributing'),
    Participating: buildInfluenceSignalBars('participating'),
    Silent: buildInfluenceSignalBars('silent'),
  };

  protected readonly membershipUnavailableTag = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG;
  protected readonly membershipUnavailableTooltip = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP;

  protected readonly companyName = computed<string>(() => this.sectionCompany().name || 'Your Company');

  /** The key the rows are read by: the org uid, or a CDP company's CDP id. */
  private readonly orgUid = computed(() => this.sectionCompany().lensKey);
  private readonly orgUid$ = toObservable(this.orgUid);
  private readonly governanceKey = computed(() => (this.employeeView() ? '' : this.orgUid()));
  private readonly governanceKey$ = toObservable(this.governanceKey);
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

  protected readonly governanceState: Signal<OrgLensGovernanceRolesState> = this.initGovernanceState();

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly error = computed(() => this.state().status === 'error');
  protected readonly isEmpty = computed(() => this.state().status === 'empty');
  protected readonly statStrip = computed(() => (this.state().data ?? ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE).statStrip);
  protected readonly rows = computed<OrgLensFoundationRow[]>(() => (this.state().data ?? ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE).rows);

  /**
   * False when the response says the membership figures are not known (a company with no linked account): the
   * Foundations tile and the Voting Status header then carry the "Not available" tag. A response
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

  /** Only the governance drawer needs another read: the tile has counts, not names. */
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
    };
    const panel: Record<OrgLensTilePanelKind, ComponentType<unknown>> = {
      foundations: FoundationsPanelComponent,
      projects: ProjectsPanelComponent,
      governance: GovernancePanelComponent,
      meetings: MeetingsPanelComponent,
    };
    const ref = this.drawer.open(panel[kind], { width: 560, data });
    if (kind === 'governance') {
      // The drawer lives outside the section. Close it on a company/view change or when this section is destroyed.
      this.governanceKey$
        .pipe(
          endWith(''),
          filter((key) => key !== data.lensKey),
          take(1),
          takeUntil(ref.closed)
        )
        .subscribe(() => ref.close());
    }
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

  private initGovernanceState(): Signal<OrgLensGovernanceRolesState> {
    const answer = toSignal(
      combineLatest([this.governanceKey$, toObservable(this.governanceRetry)]).pipe(
        switchMap(([key]) => {
          if (!key || !isPlatformBrowser(this.platformId)) return of(null);
          let visible$: Observable<boolean> | undefined;
          if (this.company()) {
            if (typeof IntersectionObserver === 'undefined') return of({ key, state: { status: 'off' } as const });
            visible$ = new Observable<boolean>((subscriber) => {
              const observer = new IntersectionObserver((entries) => subscriber.next(entries[entries.length - 1].isIntersecting));
              observer.observe(this.host.nativeElement);
              return () => observer.disconnect();
            });
          }
          return this.foundationsService.getGovernanceRoles(key, this.isCdp(), visible$).pipe(
            map((counts): OrgLensGovernanceRolesState => ({ status: 'ready', counts })),
            catchError((error: unknown) => {
              const denied = error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
              if (!denied) console.error('Failed to read the governance counts for the Overview tile');
              return of<OrgLensGovernanceRolesState>({ status: denied ? 'off' : 'error' });
            }),
            map((state) => ({ key, state })),
            startWith(null)
          );
        })
      )
    );
    // A signal changes before its observable emits. Never render the preceding company's answer during that gap.
    return computed<OrgLensGovernanceRolesState>(() => {
      const key = this.governanceKey();
      if (!key) return { status: 'off' };
      const result = answer();
      return result?.key === key ? result.state : { status: 'loading' };
    });
  }

  private emitOverviewViewOnce(orgUid: string): void {
    if (this.isCdp() || this.viewedOrgs.has(orgUid)) return;
    this.viewedOrgs.add(orgUid);
    this.plausibleService.trackEvent('overview_view', { orgId: orgUid });
  }
}
