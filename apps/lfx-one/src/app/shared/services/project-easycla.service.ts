// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_LENS_CLA_M4_ENABLED_DEFAULT, PROJECT_LENS_CLA_M4_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { ProjectClaAccess, ProjectClaGroupList } from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, distinctUntilChanged, map, Observable, of, shareReplay, startWith, switchMap, throwError } from 'rxjs';

import { FeatureFlagService } from './feature-flag.service';
import { ProjectContextService } from './project-context.service';

@Injectable({ providedIn: 'root' })
export class ProjectEasyclaService {
  private readonly http = inject(HttpClient);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly accessByProject = new Map<string, Observable<ProjectClaAccess>>();

  private readonly enabled = this.featureFlagService.getBooleanFlag(PROJECT_LENS_CLA_M4_ENABLED_FLAG, PROJECT_LENS_CLA_M4_ENABLED_DEFAULT);

  private readonly activeMenuProjectUid = computed((): string | null => {
    const project = this.projectContextService.menuProject();
    return project?.uid && project.stage === ProjectStage.Active ? project.uid : null;
  });

  public readonly menuEntryVisible: Signal<boolean> = this.initMenuEntryVisible();

  public getAccess(projectUid: string): Observable<ProjectClaAccess> {
    const cached = this.accessByProject.get(projectUid);
    if (cached) return cached;

    const request = this.http.get<ProjectClaAccess>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/access`).pipe(
      catchError((error: unknown) => {
        this.accessByProject.delete(projectUid);
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.accessByProject.set(projectUid, request);
    return request;
  }

  public listClaGroups(projectUid: string): Observable<ProjectClaGroupList> {
    return this.http.get<ProjectClaGroupList>(`/api/projects/${encodeURIComponent(projectUid)}/easycla/cla-groups`);
  }

  private initMenuEntryVisible(): Signal<boolean> {
    if (!this.isBrowser) {
      return signal(false).asReadonly();
    }
    return toSignal(
      combineLatest([toObservable(this.enabled), toObservable(this.activeMenuProjectUid)]).pipe(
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
}
