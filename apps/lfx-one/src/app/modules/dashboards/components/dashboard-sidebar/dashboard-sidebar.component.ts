// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, inject, input } from '@angular/core';
import { FORMATION_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { FeatureFlagService } from '@services/feature-flag.service';
import { ProjectContextService } from '@services/project-context.service';
import { DashboardQuicklinksComponent } from '../dashboard-quicklinks/dashboard-quicklinks.component';
import { FormationPeopleCardComponent } from '../formation-people-card/formation-people-card.component';
import { FormationCardComponent } from '../formation-card/formation-card.component';
import { ProjectStaffCardComponent } from '../project-staff-card/project-staff-card.component';

@Component({
  selector: 'lfx-dashboard-sidebar',
  host: { class: 'block w-full shrink-0 xl:w-64' },
  imports: [DashboardQuicklinksComponent, ProjectStaffCardComponent, FormationCardComponent, FormationPeopleCardComponent],
  templateUrl: './dashboard-sidebar.component.html',
})
export class DashboardSidebarComponent {
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);

  public readonly projectUid = input.required<string>();
  public readonly staffHeading = input.required<string>();
  /**
   * GH-1955 — opt-in only; the host decides the stages (#7083: the Dashboard passes whether its formation block shows). `FormationCardComponent` reads `ProjectContextService.activeProject`
   * (the "project" lens slot), not this component's own `projectUid` input — the executive-director
   * and board-member dashboards pass a *different* entity's uid here (`selectedProject`/
   * `selectedFoundation`, not `activeContext`), so rendering the card there would silently describe
   * the wrong project. Only `ProjectDashboardComponent`, where `projectUid` and `activeProject` are
   * guaranteed to agree, sets this `true`.
   */
  public readonly showFormationCard = input<boolean>(false);

  /** Offers "Edit stage and legal entity" on the Formation card; the host passes the formation-team check (#7083). */
  public readonly canEditFormation = input<boolean>(false);

  protected readonly activeProject = this.projectContextService.activeProject;

  /** GH-1955 — see `FORMATION_ENABLED_FLAG`'s doc comment for what this does and doesn't gate. */
  protected readonly formationFlagEnabled = this.featureFlagService.getBooleanFlag(FORMATION_ENABLED_FLAG, false);
}
