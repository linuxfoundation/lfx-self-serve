// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input } from '@angular/core';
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
  private readonly projectContextService = inject(ProjectContextService);

  public readonly projectUid = input.required<string>();
  public readonly staffHeading = input.required<string>();
  /**
   * GH-1955 — opt-in only; `FormationCardComponent` reads `ProjectContextService.activeProject`
   * (the "project" lens slot), not this component's own `projectUid` input — the executive-director
   * and board-member dashboards pass a *different* entity's uid here (`selectedProject`/
   * `selectedFoundation`, not `activeContext`), so rendering the card there would silently describe
   * the wrong project. Only `ProjectDashboardComponent`, where `projectUid` and `activeProject` are
   * guaranteed to agree, sets this `true`.
   */
  public readonly showFormationCard = input<boolean>(false);

  /**
   * The Dashboard's "Project in formation" block is showing (#7083). It carries the stage, so the Formation card gives way to the
   * people card; with the block hidden (Disengaged) the card shows as before.
   */
  public readonly formationBlockShown = input<boolean>(false);

  /** Offers "Edit formation stage and legal entity" on the rail Formation card (the Disengaged case, where the status block is not shown); the host passes the team and writer check. */
  public readonly canEditFormation = input<boolean>(false);

  protected readonly activeProject = this.projectContextService.activeProject;

  protected readonly isFormation = this.projectContextService.isActiveProjectInFormation;

  /**
   * False while a project switch is in flight: `activeProject` still holds the previous project for a moment, so neither
   * formation card (both offer writes) mounts until it matches the project this sidebar was given (#7120).
   */
  protected readonly isCurrentProject = computed(() => this.activeProject()?.uid === this.projectUid());

  /**
   * The rail people card reads the project's settings-backed people list, which the BFF allows for a writer or auditor only. The settings-read
   * probe the context already makes answers that for the active project, so a viewer without it gets no card and no request (#7121).
   */
  protected readonly canReadPeople = computed(() => {
    const project = this.activeProject();
    const access = this.projectContextService.projectSettingsAccess();
    return !!project && access?.uid === project.uid && access.canRead;
  });
}
