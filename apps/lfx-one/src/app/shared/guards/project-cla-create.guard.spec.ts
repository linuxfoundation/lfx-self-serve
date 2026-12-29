// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { PROJECT_CLA_PERMISSION_CHECKS } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaAccess, ProjectClaPermissions } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@shared/services/project-easycla.service';
import { ProjectRecoveryService } from '@shared/services/project-recovery.service';
import { UserService } from '@shared/services/user.service';
import { firstValueFrom, isObservable, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { projectClaCreateGuard } from './project-cla-create.guard';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const SLUG = 'test-project';

function access(claGroupCreate: boolean, isLfStaff: boolean, claGroupView = true): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView, claGroupCreate }, isLfStaff };
}

describe('projectClaCreateGuard', () => {
  let resolve: ReturnType<typeof vi.fn>;
  let getAccess: ReturnType<typeof vi.fn>;
  let impersonating: ReturnType<typeof signal<boolean>>;

  const runGuard = async (slug: string | null = SLUG): Promise<boolean | UrlTree> => {
    const route = { queryParamMap: convertToParamMap(slug ? { project: slug } : {}) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => projectClaCreateGuard(route, {} as RouterStateSnapshot));
    return (isObservable(result) ? await firstValueFrom(result as Observable<boolean | UrlTree>) : result) as boolean | UrlTree;
  };

  const serialized = (result: boolean | UrlTree): string | boolean => (result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result);

  beforeEach(() => {
    resolve = vi.fn().mockReturnValue(of({ uid: PROJECT_UID, slug: SLUG, stage: ProjectStage.Active } as Project));
    getAccess = vi.fn().mockReturnValue(of(access(true, true)));
    impersonating = signal(false);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ProjectRecoveryService, useValue: { resolve } },
        { provide: ProjectEasyclaService, useValue: { getAccess } },
        { provide: UserService, useValue: { impersonating } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('lets the route through on the server without reading access', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });

    expect(await runGuard()).toBe(true);
    expect(resolve).not.toHaveBeenCalled();
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('opens the wizard for LF staff who may create', async () => {
    expect(await runGuard()).toBe(true);
    expect(getAccess).toHaveBeenCalledWith(PROJECT_UID);
  });

  it.each<[string, ProjectClaAccess, boolean]>([
    ['a user who may create but is not LF staff', access(true, false), false],
    ['a user who may not create', access(false, true), false],
    ['LF staff who may create, while impersonating', access(true, true), true],
    ['LF staff who may create but may not view EasyCLA', access(true, true, false), false],
  ])('sends %s back to the EasyCLA page', async (_label, answer, isImpersonating) => {
    getAccess.mockReturnValue(of(answer));
    impersonating.set(isImpersonating);

    expect(serialized(await runGuard())).toBe(`/project/easycla?project=${SLUG}`);
  });

  it('sends the user back when the access read fails', async () => {
    getAccess.mockReturnValue(throwError(() => new Error('access unavailable')));

    expect(serialized(await runGuard())).toBe(`/project/easycla?project=${SLUG}`);
  });

  it('sends the user back when the project lookup fails', async () => {
    resolve.mockReturnValue(throwError(() => new Error('lookup failed')));

    expect(serialized(await runGuard())).toBe(`/project/easycla?project=${SLUG}`);
    expect(getAccess).not.toHaveBeenCalled();
  });

  it.each([ProjectStage.Archived, ProjectStage.FormationEngaged])('sends LF staff back from a %s project without reading access', async (stage) => {
    resolve.mockReturnValue(of({ uid: PROJECT_UID, slug: SLUG, stage } as Project));

    expect(serialized(await runGuard())).toBe(`/project/easycla?project=${SLUG}`);
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('sends a visit with no project to the EasyCLA page', async () => {
    expect(serialized(await runGuard(null))).toBe('/project/easycla');
    expect(resolve).not.toHaveBeenCalled();
  });
});
