// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MARKETING_OPS_FGA_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { isBoardScopedPersona } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { NavigationService } from '@services/navigation.service';
import { PersonaService } from '@services/persona.service';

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
  private readonly destroyRef = inject(DestroyRef);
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

  public constructor() {
    afterNextRender(() => {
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
