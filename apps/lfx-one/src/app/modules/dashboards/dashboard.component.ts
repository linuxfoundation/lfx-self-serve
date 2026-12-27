// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MARKETING_OPS_FGA_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { isBoardScopedPersona, isFormationBlockStage } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { NavigationService } from '@services/navigation.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';

import { BoardMemberDashboardComponent } from './board-member/board-member-dashboard.component';
import { ExecutiveDirectorDashboardComponent } from './executive-director/executive-director-dashboard.component';
import { MultiPersonaDashboardComponent } from './multi-persona/multi-persona-dashboard.component';
import { OrgComingSoonComponent } from './org-coming-soon/org-coming-soon.component';
import { ProjectDashboardComponent } from './project-dashboard/project-dashboard.component';
import { UserDashboardComponent } from './user-dashboard/user-dashboard.component';

const LOADING_MESSAGES = [
  'Loading your dashboard...',
  'Detecting your roles and projects...',
  'Fetching your foundation data...',
  'Preparing your personalized view...',
  'Almost there...',
];

@Component({
  selector: 'lfx-dashboard',
  imports: [
    UserDashboardComponent,
    ProjectDashboardComponent,
    BoardMemberDashboardComponent,
    ExecutiveDirectorDashboardComponent,
    MultiPersonaDashboardComponent,
    OrgComingSoonComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly personaService = inject(PersonaService);
  private readonly lensService = inject(LensService);
  private readonly navigationService = inject(NavigationService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly isMarketingOpsFgaEnabled = this.featureFlagService.getBooleanFlag(MARKETING_OPS_FGA_ENABLED_FLAG, false);

  protected readonly activeLens = this.lensService.activeLens;
  protected readonly personaLoaded = this.personaService.personaLoaded;
  // A saved context is enough to render the lens dashboard; only a context-less first visit waits for the default pick (#6981).
  protected readonly foundationLensLoaded = this.navigationService.contextReady('foundation');
  protected readonly projectLensLoaded = this.navigationService.contextReady('project');
  protected readonly loadingText = signal(LOADING_MESSAGES[0]);

  protected readonly isMultiPersonaView = computed(() => {
    return this.personaService.allPersonas().length > 1;
  });

  // Returns 'executive-director' for LF Staff and marketing-only grant holders too — they share the
  // ED dashboard route. ExecutiveDirectorDashboardComponent gates its ED-only sections (Pending Actions,
  // Org Involvement, My Meetings, sidebar) behind currentPersona() === 'executive-director', and its
  // Foundation Health section separately behind canViewMetrics() (canViewExecutiveDashboards()), which
  // is false for a marketing-only grant holder. So LF Staff see Foundation Health + Marketing Overview
  // here, while a marketing-only grant holder sees Marketing Overview only. Marketing Impact/Campaigns
  // access is granted separately via marketing-impact-access.guard.ts and the campaigns/analytics routes.
  protected readonly foundationDashboardType = computed(() => {
    const hasMarketingGrant = this.isMarketingOpsFgaEnabled() && (this.personaService.isMarketingAuditor() || this.personaService.isCampaignManager());
    if (this.personaService.canViewExecutiveDashboards() || hasMarketingGrant) {
      return 'executive-director';
    }
    const persona = this.personaService.currentPersona();
    return isBoardScopedPersona(persona) ? persona : 'board-member';
  });

  /** The stage is only settled in the browser, so server and first client render both wait and agree. */
  private readonly hydrated = signal(false);

  /**
   * A viewer who can read a project but is not on the project lens (they have none) still gets that project's Dashboard while it is in formation
   * (#7120): Pipeline rows and old formation links land there. `null` leaves the choice to the lens. Read access is upstream's:
   * `projectQueryParamGuard` has already sent an unreadable `?project=` to not-found.
   */
  protected readonly viewerProjectView = computed<'loading' | 'project' | null>(() => {
    const context = this.projectContextService.activeContext();
    if (this.route.snapshot.data['lens'] !== 'project' || this.activeLens() === 'project' || !context) {
      return null;
    }
    // A refresh after a save re-reads the stage; the record already held keeps the Dashboard mounted meanwhile.
    const project = this.projectContextService.activeProject();
    const held = project?.uid === context.uid ? project : null;
    if (!this.hydrated() || (!held && !this.projectContextService.activeProjectStageResolved())) {
      return 'loading';
    }
    return isFormationBlockStage(held ? held.stage : this.projectContextService.activeProjectStage()) ? 'project' : null;
  });

  /** One template site for both routes in, so a lens grant that lands late does not remount the Dashboard. */
  protected readonly showProjectDashboard = computed(
    () => this.viewerProjectView() === 'project' || (this.activeLens() === 'project' && this.projectLensLoaded())
  );

  public constructor() {
    afterNextRender(() => {
      this.hydrated.set(true);

      let index = 0;
      const interval = setInterval(() => {
        if (this.personaLoaded()) {
          clearInterval(interval);
          return;
        }
        index = (index + 1) % LOADING_MESSAGES.length;
        this.loadingText.set(LOADING_MESSAGES[index]);
      }, 2000);

      this.destroyRef.onDestroy(() => clearInterval(interval));
    });
  }
}
