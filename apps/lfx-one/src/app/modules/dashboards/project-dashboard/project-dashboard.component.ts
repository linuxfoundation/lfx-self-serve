// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, inject, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { ProjectApplicationAccessState } from '@lfx-one/shared/interfaces';
import { PendingActionItem } from '@lfx-one/shared/interfaces';
import { formatAnnouncementDateLabel, isFormationBlockStage } from '@lfx-one/shared/utils';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { PendingActionsService } from '@services/pending-actions.service';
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
  private readonly projectContextService = inject(ProjectContextService);
  private readonly pendingActionsService = inject(PendingActionsService);
  private readonly projectApplicationService = inject(ProjectApplicationService);

  private readonly refresh$ = new BehaviorSubject<void>(undefined);

  public readonly selectedProject = computed(() => this.projectContextService.activeContext());
  protected readonly staffHeading = 'Project Staff';

  /**
   * True once the browser has hydrated. The formation surfaces read the project record, which the server and the browser's first pass do not
   * resolve at the same moment, so they render from here on: server and first client render agree (Recent Progress, no badge) and the
   * block follows right after hydration, with no NG0500 (#7121). The flag no longer gates them; see `FORMATION_ENABLED_FLAG`.
   */
  protected readonly hydrated = signal(false);
  protected readonly isFormation = this.projectContextService.isActiveProjectInFormation;
  protected readonly formationSubStage = this.projectContextService.activeProjectFormationSubStage;
  /** The header badge and subtitle for a project in Draft or any Formation stage. */
  protected readonly showFormationBadge = computed(() => this.hydrated() && this.isFormation());
  /** The status block shows for Draft, Exploratory, Engaged, On hold and Confidential (#7083), not Disengaged; Recent Progress is hidden for the same stages. */
  protected readonly showFormationBlock = computed(() => this.hydrated() && isFormationBlockStage(this.projectContextService.activeProject()?.stage));
  /** Formation-team membership and LF staff, one shared read; everyone else sees the block without the team-only parts. */
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });
  protected readonly isFormationTeam = computed(() => this.access()?.isFormationTeam === true);
  protected readonly canReadSummary = computed(() => this.isFormationTeam() || this.access()?.isLfStaff === true);
  /** Edit formation stage and legal entity: the project's writer flag and formation-team membership, the pair the BFF re-checks on the write. */
  protected readonly canEditFormation = computed(() => this.projectContextService.canWrite() && this.isFormationTeam());
  protected readonly isConfidential = this.projectContextService.isActiveProjectConfidential;

  /** Shared with `FormationCardComponent` via `ProjectContextService` — no duplicate fetch. */
  protected readonly announcementDateReadable = this.projectContextService.activeProjectAnnouncementDateReadable;
  protected readonly announcementDateLoading = this.projectContextService.activeProjectAnnouncementDateLoading;
  protected readonly announcementDateHasError = this.projectContextService.activeProjectAnnouncementDateHasError;
  protected readonly announcementDateLabel: Signal<string> = computed(() =>
    formatAnnouncementDateLabel(this.projectContextService.activeProjectAnnouncementDate())
  );

  /** The record on screen is older than the last refresh asked for, after a transient failure (#7120). */
  protected readonly refreshFailed = this.projectContextService.activeProjectRefreshFailed;

  public readonly pendingActions: Signal<PendingActionItem[]>;

  public constructor() {
    this.pendingActions = this.initPendingActions();
    afterNextRender(() => this.hydrated.set(true));
    bindLfxDocumentTitle(computed(() => this.selectedProject()?.name));
  }

  public handleActionClick(): void {
    // A forced refresh must not reuse the cached list.
    this.pendingActionsService.invalidate();
    this.refresh$.next();
  }

  protected onRetryRefresh(): void {
    this.projectContextService.retryActiveProjectRefresh();
  }

  protected handleVoteSubmitted(): void {
    this.pendingActionsService.invalidate();
    this.refresh$.next();
  }

  private initPendingActions(): Signal<PendingActionItem[]> {
    return toSignal(
      combineLatest([this.refresh$, toObservable(this.selectedProject)]).pipe(
        switchMap(([, project]) => {
          if (!project?.slug || !project?.uid) {
            return of([]);
          }

          return this.pendingActionsService.getPendingActions(project.slug, project.uid);
        })
      ),
      { initialValue: [] }
    );
  }
}
