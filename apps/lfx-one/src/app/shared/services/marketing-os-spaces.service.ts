// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MarketingOsCreateSpaceRequest,
  MarketingOsPlaybook,
  MarketingOsPlaybookSource,
  MarketingOsSpace,
  MarketingOsSpaceArtifactKind,
  MarketingOsSpaceArtifactStatus,
  MarketingOsSpaceArtifactVersion,
  MarketingOsSpaceMemberRole,
  MarketingOsSpaceMilestoneStatus,
  MarketingOsSpaceMyDayResponse,
  MarketingOsSpaceRoutineCadence,
  MarketingOsSpacesListResponse,
  MarketingOsSpaceSummary,
  MarketingOsSpaceTaskStatus,
} from '@lfx-one/shared/interfaces';
import { isUuid, marketingOsSpaceRows } from '@lfx-one/shared/utils';
import { defer, finalize, map, Observable, shareReplay, tap, throwError } from 'rxjs';

import { MarketingOsService } from './marketing-os.service';

@Injectable({ providedIn: 'root' })
export class MarketingOsSpacesService {
  private readonly workspace = inject(MarketingOsService);
  private readonly spaces = signal<readonly MarketingOsSpaceSummary[]>([]);
  private readonly expanded = signal(false);
  private pendingList?: Observable<MarketingOsSpacesListResponse>;

  public constructor() {
    this.workspace.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.pendingList = undefined;
      this.spaces.set([]);
      this.expanded.set(false);
    });
  }

  public sidebar() {
    return marketingOsSpaceRows(
      this.spaces().map(({ id, name }) => ({ id, title: name })),
      this.expanded()
    );
  }

  public toggle(): void {
    this.expanded.update((value) => !value);
  }

  public list(): Observable<MarketingOsSpacesListResponse> {
    return defer(() => {
      if (this.pendingList) return this.pendingList;
      const request = this.workspace.get<MarketingOsSpacesListResponse>('/spaces').pipe(
        map((data) => ({ ...data, spaces: data.spaces.filter(({ id }) => isUuid(id)) })),
        tap({
          next: ({ spaces }) => {
            if (this.pendingList === request) this.spaces.set(spaces);
          },
          error: (reason: unknown) => {
            if (this.pendingList === request && reason instanceof HttpErrorResponse && (reason.status === 401 || reason.status === 403)) {
              this.spaces.set([]);
              this.expanded.set(false);
            }
          },
        }),
        finalize(() => {
          if (this.pendingList === request) this.pendingList = undefined;
        }),
        shareReplay({ bufferSize: 1, refCount: true })
      );
      this.pendingList = request;
      return request;
    });
  }

  public myDay(): Observable<MarketingOsSpaceMyDayResponse> {
    return this.workspace.get<MarketingOsSpaceMyDayResponse>('/spaces/my-day').pipe(
      tap((data) => {
        this.spaces.set(data.spaces.filter(({ id }) => isUuid(id)));
      })
    );
  }

  public playbooks(): Observable<{ playbooks: readonly MarketingOsPlaybook[] }> {
    return this.workspace.get<{ playbooks: readonly MarketingOsPlaybook[] }>('/spaces/playbooks');
  }

  public ingestUrl(url: string): Observable<MarketingOsPlaybookSource> {
    return this.workspace.post<MarketingOsPlaybookSource>('/spaces/ingest-url', { url });
  }

  public create(body: MarketingOsCreateSpaceRequest): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>('/spaces', body).pipe(
      tap((space) => this.syncSidebarSpace(space)),
      finalize(() => {
        this.pendingList = undefined;
      })
    );
  }

  public get(spaceId: string): Observable<MarketingOsSpace> {
    if (!isUuid(spaceId)) return throwError(() => new Error('Invalid Space address'));
    return this.workspace.get<MarketingOsSpace>(`/spaces/${spaceId}`).pipe(tap((space) => this.syncSidebarSpace(space)));
  }

  public update(
    spaceId: string,
    patch: {
      name?: string;
      purpose?: string;
      activePhase?: string | null;
      agentName?: string;
      agentInstructions?: string;
      agentPaused?: boolean;
      archived?: boolean;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.patch<MarketingOsSpace>(`/spaces/${spaceId}`, patch).pipe(tap((space) => this.syncSidebarSpace(space)));
  }

  public adoptPlaybook(
    spaceId: string,
    body: { playbookSlug: string; inputs: Record<string, string>; sourceExtract?: MarketingOsPlaybookSource | null }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/adopt-playbook`, body).pipe(tap((space) => this.syncSidebarSpace(space)));
  }

  public postMessage(
    spaceId: string,
    body: { body: string; parentMessageId?: string | null; mentions?: string[]; askAgent?: boolean }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/messages`, body);
  }

  public stopMessage(spaceId: string, messageId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/messages/${messageId}/stop`, {});
  }

  public promoteMessage(
    spaceId: string,
    messageId: string,
    body: {
      kind: 'task' | 'decision';
      title: string;
      summary?: string;
      rationale?: string;
      phase?: string | null;
      assigneeType?: 'person' | 'agent' | 'unassigned';
      assigneeId?: string | null;
      assigneeName?: string;
      dueDate?: string | null;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/messages/${messageId}/promote`, body);
  }

  public createTask(
    spaceId: string,
    body: {
      title: string;
      description?: string;
      phase?: string | null;
      status?: MarketingOsSpaceTaskStatus;
      assigneeType?: 'person' | 'agent' | 'unassigned';
      assigneeId?: string | null;
      assigneeName?: string;
      dueDate?: string | null;
      milestoneId?: string | null;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/tasks`, body);
  }

  public updateTask(
    spaceId: string,
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      phase?: string | null;
      status?: MarketingOsSpaceTaskStatus;
      assigneeType?: 'person' | 'agent' | 'unassigned';
      assigneeId?: string | null;
      assigneeName?: string;
      dueDate?: string | null;
      milestoneId?: string | null;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.patch<MarketingOsSpace>(`/spaces/${spaceId}/tasks/${taskId}`, patch);
  }

  public removeTask(spaceId: string, taskId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/tasks/${taskId}/remove`, {});
  }

  public createMilestone(
    spaceId: string,
    body: {
      title: string;
      targetDate: string;
      phase?: string | null;
      owner?: string;
      status?: MarketingOsSpaceMilestoneStatus;
      notes?: string;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/milestones`, body);
  }

  public updateMilestone(
    spaceId: string,
    milestoneId: string,
    patch: {
      title?: string;
      targetDate?: string;
      phase?: string | null;
      owner?: string;
      status?: MarketingOsSpaceMilestoneStatus;
      notes?: string;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.patch<MarketingOsSpace>(`/spaces/${spaceId}/milestones/${milestoneId}`, patch);
  }

  public removeMilestone(spaceId: string, milestoneId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/milestones/${milestoneId}/remove`, {});
  }

  public createArtifact(
    spaceId: string,
    body: {
      kind?: MarketingOsSpaceArtifactKind;
      title: string;
      summary?: string;
      phase?: string | null;
      bodyMd?: string;
      status?: MarketingOsSpaceArtifactStatus;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/artifacts`, body);
  }

  public updateArtifact(
    spaceId: string,
    artifactId: string,
    patch: {
      title?: string;
      summary?: string;
      phase?: string | null;
      bodyMd?: string;
      status?: MarketingOsSpaceArtifactStatus;
    }
  ): Observable<MarketingOsSpace> {
    return this.workspace.patch<MarketingOsSpace>(`/spaces/${spaceId}/artifacts/${artifactId}`, patch);
  }

  public listArtifactVersions(spaceId: string, artifactId: string): Observable<{ versions: readonly MarketingOsSpaceArtifactVersion[] }> {
    return this.workspace.get<{ versions: readonly MarketingOsSpaceArtifactVersion[] }>(`/spaces/${spaceId}/artifacts/${artifactId}/versions`);
  }

  public draftArtifact(spaceId: string, artifactId: string, instructions?: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/artifacts/${artifactId}/draft`, instructions ? { instructions } : {});
  }

  public approveArtifact(spaceId: string, artifactId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/artifacts/${artifactId}/approve`, {});
  }

  public createDecision(spaceId: string, body: { title: string; summary: string; rationale?: string }): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/decisions`, body);
  }

  public upsertMember(spaceId: string, body: { personId: string; displayName?: string; role?: MarketingOsSpaceMemberRole }): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/members`, body);
  }

  public removeMember(spaceId: string, personId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/members/remove`, { personId });
  }

  public createRoutine(
    spaceId: string,
    body: { title: string; cadence?: MarketingOsSpaceRoutineCadence; cron?: string; instructions?: string; status?: 'active' | 'paused' }
  ): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/routines`, body);
  }

  public updateRoutine(
    spaceId: string,
    routineId: string,
    patch: { title?: string; cadence?: MarketingOsSpaceRoutineCadence; cron?: string; instructions?: string; status?: 'active' | 'paused' }
  ): Observable<MarketingOsSpace> {
    return this.workspace.patch<MarketingOsSpace>(`/spaces/${spaceId}/routines/${routineId}`, patch);
  }

  public runRoutine(spaceId: string, routineId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/routines/${routineId}/run`, {});
  }

  public linkSlack(
    spaceId: string,
    body: { channelId: string; channelName: string; notifyProactive?: boolean; notifyApprovals?: boolean }
  ): Observable<MarketingOsSpace> {
    return this.workspace.put<MarketingOsSpace>(`/spaces/${spaceId}/slack`, body);
  }

  public disconnectSlack(spaceId: string): Observable<MarketingOsSpace> {
    return this.workspace.post<MarketingOsSpace>(`/spaces/${spaceId}/slack/disconnect`, {});
  }

  private syncSidebarSpace(space: MarketingOsSpace): void {
    const summary: MarketingOsSpaceSummary = {
      id: space.id,
      name: space.name,
      purpose: space.purpose,
      playbookSlug: space.playbookSlug,
      playbookTitle: space.playbookTitle,
      activePhase: space.activePhase,
      agentPaused: space.agentPaused,
      openTasks: space.tasks.filter((t) => t.status !== 'done').length,
      blockedTasks: space.tasks.filter((t) => t.status === 'blocked').length,
      deliverableCounts: {
        ready: space.artifacts.filter((a) => a.kind === 'deliverable' && a.status !== 'empty').length,
        total: space.artifacts.filter((a) => a.kind === 'deliverable').length,
      },
      memberCount: space.members.length,
      slackChannel: space.slack?.channelName ?? null,
      nextMilestone: space.milestones.find((m) => m.status !== 'done')
        ? { title: space.milestones.find((m) => m.status !== 'done')!.title, date: space.milestones.find((m) => m.status !== 'done')!.targetDate }
        : null,
      createdAt: space.createdAt,
      updatedAt: space.updatedAt,
    };
    this.spaces.update((current) => {
      if (space.archivedAt) return current.filter((item) => item.id !== space.id);
      const rest = current.filter((item) => item.id !== space.id);
      return [summary, ...rest];
    });
  }
}
