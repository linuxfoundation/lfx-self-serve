// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_ACCESS_CACHE_MS, PROJECT_LENS_CLA_M4_ENABLED_DEFAULT, PROJECT_LENS_CLA_M4_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type {
  ProjectCclaContributorList,
  ProjectCclaSignaturePage,
  ProjectCclaSignatureQuery,
  ProjectClaAccess,
  ProjectClaActivityPage,
  ProjectClaActivityQuery,
  ProjectClaCachedAccess,
  ProjectClaDownloadLink,
  ProjectClaGroupDetail,
  ProjectClaGroupCreate,
  ProjectClaGroupCreated,
  ProjectClaGroupList,
  ProjectClaGroupProjects,
  ProjectClaGroupTemplateUpdate,
  ProjectClaGroupUpdate,
  ProjectClaNameCheck,
  ProjectClaPreviewRequest,
  ProjectClaTemplateType,
  ProjectClaWizardContext,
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
  ProjectIclaInvalidate,
  ProjectIclaInvalidation,
  ProjectIclaSignature,
  ProjectIclaSignaturePage,
  ProjectIclaSignatureQuery,
} from '@lfx-one/shared/interfaces';
import { withIclaInvalidated } from '@lfx-one/shared/utils';
import { strictHttpParams } from '@shared/utils/http-params.utils';
import {
  catchError,
  combineLatest,
  defer,
  distinctUntilChanged,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { FeatureFlagService } from './feature-flag.service';
import { ProjectContextService } from './project-context.service';

@Injectable({ providedIn: 'root' })
export class ProjectEasyclaService {
  private readonly http = inject(HttpClient);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);

  private readonly githubWritesPending = signal<ReadonlyMap<string, number>>(new Map());
  private readonly githubWritesSettled = signal<ReadonlyMap<string, number>>(new Map());
  // GitLab writes outlive the tab that started them, so a remounted tab reads these to wait for and reload after them.
  private readonly gitlabWritesPending = signal<ReadonlyMap<string, number>>(new Map());
  private readonly gitlabWritesSettled = signal<ReadonlyMap<string, number>>(new Map());
  private readonly gerritWritesPending = signal(0);
  private readonly gerritWritesSettled = signal(0);
  public readonly gerritWriteInFlight = computed((): boolean => this.gerritWritesPending() > 0);
  public readonly gerritWriteRevision = this.gerritWritesSettled.asReadonly();
  // CLA Group edits outlive the dialog or tab that started them, so the page waits for one in flight and reads the CLA Group again after it.
  private readonly claGroupWritesPending = signal(0);
  private readonly claGroupWritesSettled = signal(0);
  public readonly claGroupWriteInFlight = computed((): boolean => this.claGroupWritesPending() > 0);
  public readonly claGroupWriteRevision = this.claGroupWritesSettled.asReadonly();
  // ICLA invalidations outlive the Signatures tab, so a remounted list still shows them and waits for one in flight.
  private readonly iclaInvalidationsPending = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  private readonly noIclaInvalidationsInFlight: ReadonlySet<string> = new Set();
  private readonly iclaInvalidations = signal<ReadonlyMap<string, readonly ProjectIclaInvalidation[]>>(new Map());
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

  public githubWriteInFlight(projectUid: string): boolean {
    return (this.githubWritesPending().get(projectUid) ?? 0) > 0;
  }

  public githubWriteRevision(projectUid: string): number {
    return this.githubWritesSettled().get(projectUid) ?? 0;
  }

  public gitlabWriteInFlight(projectUid: string): boolean {
    return (this.gitlabWritesPending().get(projectUid) ?? 0) > 0;
  }

  public gitlabWriteRevision(projectUid: string): number {
    return this.gitlabWritesSettled().get(projectUid) ?? 0;
  }

  public trackGithubWrites<T>(projectUid: string, writes: Observable<T>): Observable<T> {
    return this.trackProjectWrite(this.githubWritesPending, this.githubWritesSettled, projectUid, writes);
  }

  public listClaGroups(projectUid: string): Observable<ProjectClaGroupList> {
    return this.http.get<ProjectClaGroupList>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups`);
  }

  public getClaGroup(projectUid: string, claGroupId: string): Observable<ProjectClaGroupDetail> {
    return this.http.get<ProjectClaGroupDetail>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}`);
  }

  public getClaGroupWizard(projectUid: string): Observable<ProjectClaWizardContext> {
    return this.http.get<ProjectClaWizardContext>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-group-wizard`);
  }

  /** A CLA Group name may hold `+`, which the default encoder would send as a space. */
  public checkClaGroupName(projectUid: string, name: string): Observable<ProjectClaNameCheck> {
    return this.http.get<ProjectClaNameCheck>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-group-wizard/name-check`, {
      params: strictHttpParams().set('name', name),
    });
  }

  /** A `POST`, so the contact email stays out of addresses. */
  public getClaGroupTemplatePreview(projectUid: string, claType: ProjectClaTemplateType, body: ProjectClaPreviewRequest): Observable<Blob> {
    return this.http.post(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-group-wizard/previews/${encodeURIComponent(claType)}`, body, {
      responseType: 'blob',
    });
  }

  public createClaGroup(projectUid: string, body: ProjectClaGroupCreate): Observable<ProjectClaGroupCreated> {
    return this.http.post<ProjectClaGroupCreated>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups`, body);
  }

  public updateClaGroup(projectUid: string, claGroupId: string, body: ProjectClaGroupUpdate): Observable<void> {
    return this.trackWrite(this.claGroupWritesPending, this.claGroupWritesSettled, this.http.put<void>(this.claGroupUrl(projectUid, claGroupId), body));
  }

  public listClaGroupProjects(projectUid: string, claGroupId: string): Observable<ProjectClaGroupProjects> {
    return this.http.get<ProjectClaGroupProjects>(`${this.claGroupUrl(projectUid, claGroupId)}/projects`);
  }

  public setClaGroupProjectEnrolled(projectUid: string, claGroupId: string, targetProjectUid: string, enroll: boolean): Observable<void> {
    const url = `${this.claGroupUrl(projectUid, claGroupId)}/projects/${encodeURIComponent(targetProjectUid)}`;
    return this.trackWrite(this.claGroupWritesPending, this.claGroupWritesSettled, enroll ? this.http.put<void>(url, {}) : this.http.delete<void>(url));
  }

  /** A `PUT` body, so the contact email stays out of addresses. */
  public updateClaGroupTemplate(projectUid: string, claGroupId: string, body: ProjectClaGroupTemplateUpdate): Observable<void> {
    return this.trackWrite(
      this.claGroupWritesPending,
      this.claGroupWritesSettled,
      this.http.put<void>(`${this.claGroupUrl(projectUid, claGroupId)}/template`, body)
    );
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
    return this.trackProjectWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      projectUid,
      this.http.put<void>(
        `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gitlab/groups/${groupId}/config`,
        config
      )
    );
  }

  public disassociateGitlabGroup(projectUid: string, fullPath: string): Observable<void> {
    return this.trackProjectWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      projectUid,
      this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/gitlab/groups`, { params: { fullPath } })
    );
  }

  public setGitlabRepositoriesEnforced(projectUid: string, claGroupId: string, body: ProjectGitlabRepositoriesEnforce): Observable<void> {
    return this.trackProjectWrite(
      this.gitlabWritesPending,
      this.gitlabWritesSettled,
      projectUid,
      this.http.put<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/gitlab/repositories`, body)
    );
  }

  public enforceGithubRepositories(projectUid: string, claGroupId: string, body: ProjectGithubRepositoriesEnforce): Observable<void> {
    return this.trackGithubWrites(
      projectUid,
      this.http.post<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/github/repositories`, body)
    );
  }

  public unenforceGithubRepository(projectUid: string, repositoryId: string): Observable<void> {
    return this.trackGithubWrites(
      projectUid,
      this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/repositories/${encodeURIComponent(repositoryId)}`)
    );
  }

  public updateGithubOrganizationConfig(
    projectUid: string,
    claGroupId: string,
    organizationName: string,
    config: ProjectGithubOrganizationConfig
  ): Observable<void> {
    return this.trackGithubWrites(
      projectUid,
      this.http.put<void>(
        `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/github/organizations/${encodeURIComponent(organizationName)}/config`,
        config
      )
    );
  }

  public disassociateGithubOrganization(projectUid: string, organizationName: string): Observable<void> {
    return this.trackGithubWrites(
      projectUid,
      this.http.delete<void>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/github/organizations/${encodeURIComponent(organizationName)}`)
    );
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

  public listIclaSignatures(projectUid: string, claGroupId: string, query: ProjectIclaSignatureQuery): Observable<ProjectIclaSignaturePage> {
    let params = strictHttpParams();
    if (query.searchTerm) params = params.set('searchTerm', query.searchTerm);
    if (query.nextKey) params = params.set('nextKey', query.nextKey);
    return this.http.get<ProjectIclaSignaturePage>(`${this.iclaUrl(projectUid, claGroupId)}/signatures`, { params });
  }

  public invalidateIcla(
    projectUid: string,
    claGroupId: string,
    { userId, signatureId }: Pick<ProjectIclaSignature, 'userId' | 'signatureId'>,
    reason: string
  ): Observable<void> {
    const body: ProjectIclaInvalidate = { reason };
    return defer(() => {
      this.iclaInvalidationsPending.update((pending) => this.withSetEntry(pending, claGroupId, userId, true));
      return this.http.put<void>(`${this.iclaUrl(projectUid, claGroupId)}/users/${encodeURIComponent(userId)}/invalidate`, body).pipe(
        tap(() => {
          const invalidation: ProjectIclaInvalidation = { signatureId, reason, invalidatedAt: new Date().toISOString() };
          this.iclaInvalidations.update((byGroup) => new Map(byGroup).set(claGroupId, [...(byGroup.get(claGroupId) ?? []), invalidation]));
        }),
        finalize(() => this.iclaInvalidationsPending.update((pending) => this.withSetEntry(pending, claGroupId, userId, false)))
      );
    });
  }

  /** User ids whose invalidation in this CLA Group is still in flight. */
  public iclaInvalidationsInFlight(claGroupId: string): ReadonlySet<string> {
    return this.iclaInvalidationsPending().get(claGroupId) ?? this.noIclaInvalidationsInFlight;
  }

  /** Applies the invalidations confirmed in this session, which a list page loaded earlier or from a lagging read may not show yet. */
  public withIclaInvalidations(claGroupId: string, signatures: ProjectIclaSignature[]): ProjectIclaSignature[] {
    return (this.iclaInvalidations().get(claGroupId) ?? []).reduce(
      (rows, { signatureId, reason, invalidatedAt }) => withIclaInvalidated(rows, signatureId, reason, invalidatedAt),
      signatures
    );
  }

  public getIclaSignedDocument(projectUid: string, claGroupId: string, signatureId: string): Observable<ProjectClaDownloadLink> {
    return this.http.get<ProjectClaDownloadLink>(`${this.iclaUrl(projectUid, claGroupId)}/signatures/${encodeURIComponent(signatureId)}/document`);
  }

  public getIclaSignedPdfs(projectUid: string, claGroupId: string): Observable<ProjectClaDownloadLink> {
    return this.http.get<ProjectClaDownloadLink>(`${this.iclaUrl(projectUid, claGroupId)}/pdfs`);
  }

  /** Same-origin, so the browser downloads it from an ordinary link with the session cookie. */
  public iclaCsvUrl(projectUid: string, claGroupId: string): string {
    return `${this.iclaUrl(projectUid, claGroupId)}/csv`;
  }

  public listCclaSignatures(projectUid: string, claGroupId: string, query: ProjectCclaSignatureQuery): Observable<ProjectCclaSignaturePage> {
    let params = strictHttpParams();
    if (query.searchTerm) params = params.set('searchTerm', query.searchTerm);
    if (query.nextKey) params = params.set('nextKey', query.nextKey);
    return this.http.get<ProjectCclaSignaturePage>(`${this.cclaUrl(projectUid, claGroupId)}/signatures`, { params });
  }

  public listCclaContributors(projectUid: string, claGroupId: string, companyId: string): Observable<ProjectCclaContributorList> {
    return this.http.get<ProjectCclaContributorList>(this.cclaContributorsUrl(projectUid, claGroupId, companyId));
  }

  public getCclaSignedDocument(projectUid: string, claGroupId: string, signatureId: string): Observable<ProjectClaDownloadLink> {
    return this.http.get<ProjectClaDownloadLink>(`${this.cclaUrl(projectUid, claGroupId)}/signatures/${encodeURIComponent(signatureId)}/document`);
  }

  public getCclaSignedPdfs(projectUid: string, claGroupId: string): Observable<ProjectClaDownloadLink> {
    return this.http.get<ProjectClaDownloadLink>(`${this.cclaUrl(projectUid, claGroupId)}/pdfs`);
  }

  public cclaCsvUrl(projectUid: string, claGroupId: string): string {
    return `${this.cclaUrl(projectUid, claGroupId)}/csv`;
  }

  public cclaContributorsCsvUrl(projectUid: string, claGroupId: string, companyId: string): string {
    return `${this.cclaContributorsUrl(projectUid, claGroupId, companyId)}/csv`;
  }

  public listActivity(projectUid: string, claGroupId: string | null, query: ProjectClaActivityQuery): Observable<ProjectClaActivityPage> {
    let params = strictHttpParams();
    if (query.searchTerm) params = params.set('searchTerm', query.searchTerm);
    if (query.nextKey) params = params.set('nextKey', query.nextKey);
    return this.http.get<ProjectClaActivityPage>(this.activityUrl(projectUid, claGroupId), { params });
  }

  public activityCsvUrl(projectUid: string, claGroupId: string | null): string {
    return `${this.activityUrl(projectUid, claGroupId)}/csv`;
  }

  private claGroupUrl(projectUid: string, claGroupId: string): string {
    return `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}`;
  }

  private activityUrl(projectUid: string, claGroupId: string | null): string {
    const project = `/api/projects/${encodeURIComponent(projectUid)}/easycla`;
    return claGroupId ? `${project}/cla-groups/${encodeURIComponent(claGroupId)}/activity` : `${project}/activity`;
  }

  private cclaUrl(projectUid: string, claGroupId: string): string {
    return `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/ccla`;
  }

  private cclaContributorsUrl(projectUid: string, claGroupId: string, companyId: string): string {
    return `${this.cclaUrl(projectUid, claGroupId)}/companies/${encodeURIComponent(companyId)}/contributors`;
  }

  private iclaUrl(projectUid: string, claGroupId: string): string {
    return `/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups/${encodeURIComponent(claGroupId)}/icla`;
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

  private trackProjectWrite<T>(
    pending: WritableSignal<ReadonlyMap<string, number>>,
    settled: WritableSignal<ReadonlyMap<string, number>>,
    projectUid: string,
    request: Observable<T>
  ): Observable<T> {
    return defer(() => {
      pending.update((counts) => this.addToCount(counts, projectUid, 1));
      return request.pipe(
        finalize(() => {
          pending.update((counts) => this.addToCount(counts, projectUid, -1));
          if (!pending().has(projectUid)) settled.update((counts) => this.addToCount(counts, projectUid, 1));
        })
      );
    });
  }

  private addToCount(counts: ReadonlyMap<string, number>, key: string, delta: number): ReadonlyMap<string, number> {
    const next = new Map(counts);
    const count = (counts.get(key) ?? 0) + delta;
    if (count > 0) next.set(key, count);
    else next.delete(key);
    return next;
  }

  private withSetEntry(
    byKey: ReadonlyMap<string, ReadonlySet<string>>,
    key: string,
    value: string,
    present: boolean
  ): ReadonlyMap<string, ReadonlySet<string>> {
    const values = new Set(byKey.get(key));
    if (present) values.add(value);
    else values.delete(value);
    const next = new Map(byKey);
    if (values.size > 0) next.set(key, values);
    else next.delete(key);
    return next;
  }
}
