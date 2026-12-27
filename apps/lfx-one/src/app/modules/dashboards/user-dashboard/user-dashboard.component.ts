// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { PendingActionItem } from '@lfx-one/shared/interfaces';
import { isBoardScopedPersona } from '@lfx-one/shared/utils';
import { PersonaService } from '@services/persona.service';
import { PendingActionsService } from '@services/pending-actions.service';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, switchMap } from 'rxjs';

import { ConfirmCompanyCardComponent } from '../components/confirm-company-card/confirm-company-card.component';
import { DashboardCastDrawerHostComponent } from '../components/dashboard-cast-drawer-host/dashboard-cast-drawer-host.component';
import { FoundationHealthComponent } from '../components/foundation-health/foundation-health.component';
import { MyMeetingsComponent } from '../components/my-meetings/my-meetings.component';
import { PendingActionsComponent } from '../components/pending-actions/pending-actions.component';
import { RecentProgressComponent } from '../components/recent-progress/recent-progress.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

@Component({
  selector: 'lfx-user-dashboard',
  imports: [
    ConfirmCompanyCardComponent,
    FoundationHealthComponent,
    RecentProgressComponent,
    PendingActionsComponent,
    MyMeetingsComponent,
    SkeletonModule,
    DashboardCastDrawerHostComponent,
    PageHeaderComponent,
  ],
  templateUrl: './user-dashboard.component.html',
  styleUrl: './user-dashboard.component.scss',
})
export class UserDashboardComponent {
  private readonly personaService = inject(PersonaService);
  private readonly pendingActionsService = inject(PendingActionsService);

  public readonly refresh$ = new BehaviorSubject<void>(undefined);

  protected readonly isBoardScoped = computed(() => isBoardScopedPersona(this.personaService.currentPersona()));
  protected readonly activityRoleLabel = computed(() => {
    const persona = this.personaService.currentPersona();

    if (isBoardScopedPersona(persona)) {
      return 'board';
    }

    if (persona === 'contributor') {
      return 'contributor';
    }

    return 'maintainer';
  });
  protected readonly subtitleText: Signal<string> = this.initSubtitleText();
  // Windowing (dismiss filtering + display cap) is owned by PendingActionsComponent.
  // Pass the raw list and let the child render the top N unhidden items. The aggregator is
  // persona-agnostic — contributor and maintainer users hit the same endpoint as board users.
  public readonly pendingActions: Signal<PendingActionItem[]> = this.initPendingActions();

  public handleActionClick(): void {
    // A forced refresh must not reuse the cached list.
    this.pendingActionsService.invalidate();
    this.refresh$.next();
  }

  protected handleVoteSubmitted(): void {
    this.pendingActionsService.invalidate();
    this.refresh$.next();
  }

  private initSubtitleText(): Signal<string> {
    return computed(() => {
      const projects = this.personaService.detectedProjects();
      const role = this.activityRoleLabel();

      if (projects.length === 1) {
        const projectName = projects[0].projectName?.trim() || 'your project';
        return `Your ${role} activity on ${projectName}.`;
      }

      if (projects.length > 1) {
        return `Your ${role} activity across ${projects.length} projects.`;
      }

      return 'Your activity, meetings, and actions across all projects.';
    });
  }

  private initPendingActions(): Signal<PendingActionItem[]> {
    return toSignal(
      this.refresh$.pipe(
        takeUntilDestroyed(),
        switchMap(() => this.pendingActionsService.getPendingActions())
      ),
      { initialValue: [] }
    );
  }
}
