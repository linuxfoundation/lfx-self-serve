// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FORMATION_ENABLED_FLAG } from '@lfx-one/shared/constants';
import type { ProjectApplicationAccessState } from '@lfx-one/shared/interfaces';
import { PendingActionItem } from '@lfx-one/shared/interfaces';
import { formatAnnouncementDateLabel, isFormationBlockStage } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectService } from '@services/project.service';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { TagComponent } from '@components/tag/tag.component';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, combineLatest, of, switchMap } from 'rxjs';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

import { DashboardCastDrawerHostComponent } from '../components/dashboard-cast-drawer-host/dashboard-cast-drawer-host.component';
import { FormationStatusBlockComponent } from '../components/formation-status-block/formation-status-block.component';
import { DashboardSidebarComponent } from '../components/dashboard-sidebar/dashboard-sidebar.component';
import { MyMeetingsComponent } from '../components/my-meetings/my-meetings.component';
import { PendingActionsComponent } from '../components/pending-actions/pending-actions.component';
import { RecentProgressComponent } from '../components/recent-progress/recent-progress.component';

@Component({
  selector: 'lfx-project-dashboard',
  imports: [
    RecentProgressComponent,
    MyMeetingsComponent,
    PendingActionsComponent,
    SkeletonModule,
    DashboardSidebarComponent,
    DashboardCastDrawerHostComponent,
    TagComponent,
    PageHeaderComponent,
    FormationStatusBlockComponent,
  ],
  templateUrl: './project-dashboard.component.html',
  styleUrl: './project-dashboard.component.scss',
})
export class ProjectDashboardComponent {
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly projectApplicationService = inject(ProjectApplicationService);

  private readonly refresh$ = new BehaviorSubject<void>(undefined);

  public readonly selectedProject = computed(() => this.projectContextService.activeContext());
  protected readonly staffHeading = 'Project Staff';

  /** GH-1955 — see `FORMATION_ENABLED_FLAG`'s doc comment for what this does and doesn't gate. */
  protected readonly formationFlagEnabled = this.featureFlagService.getBooleanFlag(FORMATION_ENABLED_FLAG, false);
  protected readonly isFormation = this.projectContextService.isActiveProjectInFormation;
  protected readonly formationSubStage = this.projectContextService.activeProjectFormationSubStage;
  /** The status block shows for Draft, Exploratory, Engaged, On hold and Confidential (#7083), not Disengaged; Recent Progress is hidden for the same stages. */
  protected readonly showFormationBlock = computed(
    () => this.formationFlagEnabled() && isFormationBlockStage(this.projectContextService.activeProject()?.stage)
  );
  /** Formation-team membership and LF staff, one shared read; everyone else sees the block without the team-only parts. */
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });
  protected readonly isFormationTeam = computed(() => this.access()?.isFormationTeam === true);
  protected readonly canReadSummary = computed(() => this.isFormationTeam() || this.access()?.isLfStaff === true);
  /** Edit stage and legal entity: the project's writer flag and formation-team membership, the pair the BFF re-checks on the write. */
  protected readonly canEditFormation = computed(() => this.projectContextService.canWrite() && this.isFormationTeam());
  protected readonly isConfidential = this.projectContextService.isActiveProjectConfidential;

  /** Shared with `FormationCardComponent` via `ProjectContextService` — no duplicate fetch. */
  protected readonly announcementDateReadable = this.projectContextService.activeProjectAnnouncementDateReadable;
  protected readonly announcementDateLoading = this.projectContextService.activeProjectAnnouncementDateLoading;
  protected readonly announcementDateHasError = this.projectContextService.activeProjectAnnouncementDateHasError;
  protected readonly announcementDateLabel: Signal<string> = computed(() =>
    formatAnnouncementDateLabel(this.projectContextService.activeProjectAnnouncementDate())
  );

  public readonly pendingActions: Signal<PendingActionItem[]>;

  public constructor() {
    this.pendingActions = this.initPendingActions();
    bindLfxDocumentTitle(computed(() => this.selectedProject()?.name));
  }

  public handleActionClick(): void {
    this.refresh$.next();
  }

  protected handleVoteSubmitted(): void {
    this.refresh$.next();
  }

  private initPendingActions(): Signal<PendingActionItem[]> {
    return toSignal(
      combineLatest([this.refresh$, toObservable(this.selectedProject)]).pipe(
        switchMap(([, project]) => {
          if (!project?.slug || !project?.uid) {
            return of([]);
          }

          return this.projectService.getPendingActions(project.slug, project.uid);
        })
      ),
      { initialValue: [] }
    );
  }
}
