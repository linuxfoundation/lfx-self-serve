// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree } from '@angular/router';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectContextService } from '@services/project-context.service';
import { firstValueFrom, Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formationsPipelineAccessGuard } from './formations-pipeline-access.guard';

describe('formationsPipelineAccessGuard (#7028)', () => {
  let getAccessState: ReturnType<typeof vi.fn>;
  let selectedSlug: string | null;
  const overview = { overview: true } as unknown as UrlTree;

  const runGuard = async (project: string | null = null): Promise<boolean | UrlTree> => {
    const route = { queryParamMap: { get: () => project } } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => formationsPipelineAccessGuard(route, null as never));
    return typeof result === 'boolean' ? result : firstValueFrom(result as Observable<boolean | UrlTree>);
  };

  beforeEach(() => {
    getAccessState = vi.fn().mockReturnValue(of({ isFormationTeam: false, isLfStaff: false }));
    selectedSlug = null;
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectApplicationService, useValue: { getAccessState } },
        { provide: ProjectContextService, useValue: { selectedFoundation: () => (selectedSlug ? { slug: selectedSlug } : null) } },
        { provide: Router, useValue: { createUrlTree: vi.fn().mockReturnValue(overview) } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('allows on the server without reading access', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    expect(await runGuard()).toBe(true);
    expect(getAccessState).not.toHaveBeenCalled();
  });

  it('allows the formation team', async () => {
    getAccessState.mockReturnValue(of({ isFormationTeam: true, isLfStaff: false }));
    expect(await runGuard()).toBe(true);
  });

  it('allows LF staff', async () => {
    getAccessState.mockReturnValue(of({ isFormationTeam: false, isLfStaff: true }));
    expect(await runGuard()).toBe(true);
  });

  it('sends an auditor outside the team and staff to the foundation overview', async () => {
    expect(await runGuard()).toBe(overview);
  });

  it('sends a non-LF foundation to the overview without reading access', async () => {
    getAccessState.mockReturnValue(of({ isFormationTeam: true, isLfStaff: false }));
    expect(await runGuard('cncf')).toBe(overview);
    expect(getAccessState).not.toHaveBeenCalled();
  });

  it('sends the team to the overview when a non-LF foundation is selected and no ?project= is given (#7120)', async () => {
    getAccessState.mockReturnValue(of({ isFormationTeam: true, isLfStaff: false }));
    selectedSlug = 'cncf';
    expect(await runGuard()).toBe(overview);
    expect(TestBed.inject(Router).createUrlTree).toHaveBeenCalledWith(['/foundation/overview'], { queryParams: { project: 'cncf' } });
  });

  it('lets ?project=tlf through whatever foundation is selected', async () => {
    getAccessState.mockReturnValue(of({ isFormationTeam: true, isLfStaff: false }));
    selectedSlug = 'cncf';
    expect(await runGuard('tlf')).toBe(true);
  });
});
