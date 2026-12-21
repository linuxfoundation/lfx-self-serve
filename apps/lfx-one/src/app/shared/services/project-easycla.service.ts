// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_ACCESS_CACHE_MS, PROJECT_LENS_CLA_M4_ENABLED_DEFAULT, PROJECT_LENS_CLA_M4_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type {
  ProjectClaAccess,
  ProjectClaCachedAccess,
  ProjectClaGroupDetail,
  ProjectClaGroupList,
  ProjectGerritInstanceList,
  ProjectGithubOrganization,
  ProjectGithubOrganizationCreate,
  ProjectGithubOrganizationConfig,
  ProjectGithubOrganizationList,
  ProjectGithubRepositoriesEnforce,
  ProjectGitlabGroup,
  ProjectGitlabGroupCreate,
  ProjectGitlabGroupList,
  ProjectGitlabRepositoriesEnforce,
} from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, defer, distinctUntilChanged, finalize, map, Observable, of, shareReplay, startWith, switchMap, throwError } from 'rxjs';

import { FeatureFlagService } from './feature-flag.service';
import { ProjectContextService } from './project-context.service';

@Injectable({ providedIn: 'root' })
export class ProjectEasyclaService {
  private readonly http = inject(HttpClient);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);

  // GitLab writes outlive the tab that started them, so a remounted tab reads these to wait for and reload after them.
  private readonly gitlabWritesPending = signal(0);
  private readonly gitlabWritesSettled = signal(0);
  public readonly gitlabWriteInFlight = computed((): boolean => this.gitlabWritesPending() > 0);
  public readonly gitlabWriteRevision = this.gitlabWritesSettled.asReadonly();
  private readonly gerritWritesPending = signal(0);
  private readonly gerritWritesSettled = signal(0);
  public readonly gerritWriteInFlight = computed((): boolean => this.gerritWritesPending() > 0);
  public readonly gerritWriteRevision = this.gerritWritesSettled.asReadonly();
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly accessByProject = new Map<string, ProjectClaCachedAccess>();
  private readonly accessVersion = signal(0);

  private readonly enabled = this.featureFlagService.getBooleanFlag(PROJECT_LENS_CLA_M4_ENABLED_FLAG, PROJECT_LENS_CLA_M4_ENABLED_DEFAULT);

  private readonly activeMenuProjectUid = computed((): string | null => {
    const project = this.projectContextService.menuProject();
    const context = this.projectContextService.menuContext();
    return project?.uid && project.uid === context?.uid && project.stage === ProjectStage.Active ? project.uid : null;
  });

  public readonly menuEntryVisible: Signal<boolean> = this.initMenuEntryVisible();

  public getAccess(projectUid: string): Observable<ProjectClaAccess> {
    const cached = this.accessByProject.get(projectUid);
    if (cached && cached.expiresAt > Date.now()) return cached.request;

    const request = this.http.get<ProjectClaAccess>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/access`).pipe(
      catchError((error: unknown) => {
        this.accessByProject.delete(projectUid);
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.accessByProject.set(projectUid, { request, expiresAt: Date.now() + PROJECT_CLA_ACCESS_CACHE_MS });
    return request;
  }

  /** Drops the cached answer, so the next read, and the menu entry, ask again. */
  public refreshAccess(projectUid: string): void {
    this.accessByProject.delete(projectUid);
    this.accessVersion.update((version) => version + 1);
  }

  public listClaGroups(projectUid: string): Observable<ProjectClaGroupList> {
    return this.http.get<ProjectClaGroupList>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups`);
  }

  public getClaGroup(projectUid: string, claGroupId: string): Observable<ProjectClaGroupDetail> {
    return this.http.get<ProjectClaGroupDetail>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}`);
  }

  public listGithubOrganizations(projectUid: string): Observable<ProjectGithubOrganizationList> {
    return this.http.get<ProjectGithubOrganizationList>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/organizations`);
  }

  public addGithubOrganization(projectUid: string, organizationName: string): Observable<ProjectGithubOrganization> {
    const body: ProjectGithubOrganizationCreate = { organizationName };
    return this.http.post<ProjectGithubOrganization>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/organizations`, body);
  }

  public listGitlabGroups(projectUid: string): Observable<ProjectGitlabGroupList> {
    return this.http.get<ProjectGitlabGroupList>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/gitlab/groups`);
  }

  public addGitlabGroup(projectUid: string, groupUrl: string): Observable<ProjectGitlabGroup> {
    const body: ProjectGitlabGroupCreate = { groupUrl };
    return this.http.post<ProjectGitlabGroup>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/gitlab/groups`, body);
  }

  public updateGitlabGroupConfig(projectUid: string, claGroupId: string, groupId: number, config: ProjectGithubOrganizationConfig): Observable<void> {
    return this.trackWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      this.http.put<void>(
        `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gitlab/groups/${groupId}/config`,
        config
      )
    );
  }

  public disassociateGitlabGroup(projectUid: string, fullPath: string): Observable<void> {
    return this.trackWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/gitlab/groups`, { params: { fullPath } })
    );
  }

  public setGitlabRepositoriesEnforced(projectUid: string, claGroupId: string, body: ProjectGitlabRepositoriesEnforce): Observable<void> {
    return this.trackWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      this.http.put<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gitlab/repositories`, body)
    );
  }

  public enforceGithubRepositories(projectUid: string, claGroupId: string, body: ProjectGithubRepositoriesEnforce): Observable<void> {
    return this.http.post<void>(
      `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/github/repositories`,
      body
    );
  }

  public unenforceGithubRepository(projectUid: string, repositoryId: string): Observable<void> {
    return this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/repositories/${encodeURIComponent(repositoryId)}`);
  }

  public updateGithubOrganizationConfig(
    projectUid: string,
    claGroupId: string,
    organizationName: string,
    config: ProjectGithubOrganizationConfig
  ): Observable<void> {
    return this.http.put<void>(
      `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/github/organizations/${encodeURIComponent(organizationName)}/config`,
      config
    );
  }

  public disassociateGithubOrganization(projectUid: string, organizationName: string): Observable<void> {
    return this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/organizations/${encodeURIComponent(organizationName)}`);
  }

  public listGerritInstances(projectUid: string, claGroupId: string): Observable<ProjectGerritInstanceList> {
    return this.http.get<ProjectGerritInstanceList>(
      `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gerrit/instances`
    );
  }

  public unlinkGerritInstance(projectUid: string, claGroupId: string, gerritId: string): Observable<void> {
    return this.trackWrite(
      this.gerritWritesPending,
      this.gerritWritesSettled,
      this.http.delete<void>(
        `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gerrit/instances/${encodeURIComponent(gerritId)}`
      )
    );
  }

  private initMenuEntryVisible(): Signal<boolean> {
    if (!this.isBrowser) {
      return signal(false).asReadonly();
    }
    return toSignal(
      combineLatest([toObservable(this.enabled), toObservable(this.activeMenuProjectUid), toObservable(this.accessVersion)]).pipe(
        switchMap(([enabled, projectUid]) =>
          enabled && projectUid
            ? this.getAccess(projectUid).pipe(
                map((access) => access.permissions.claGroupView === true),
                catchError(() => of(false)),
                startWith(false)
              )
            : of(false)
        ),
        distinctUntilChanged()
      ),
      { initialValue: false }
    );
  }

  private trackWrite<T>(pending: WritableSignal<number>, settled: WritableSignal<number>, request: Observable<T>): Observable<T> {
    return defer(() => {
      pending.update((count) => count + 1);
      return request.pipe(
        finalize(() => {
          pending.update((count) => count - 1);
          settled.update((count) => count + 1);
        })
      );
    });
  }
}
