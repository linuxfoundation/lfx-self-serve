// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_PAGE_COPY, PROJECT_CLA_PERMISSION_CHECKS } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { ProjectClaAccess, ProjectClaGroup, ProjectClaPermissions } from '@lfx-one/shared/interfaces';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectEasyclaComponent } from './project-easycla.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';

function access(claGroupView: boolean, foundationEventsView = false): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView, foundationEventsView }, isLfStaff: false };
}

const GROUP_A_ID = '11111111-1111-4111-8111-111111111111';
const GROUP_B_ID = '22222222-2222-4222-8222-222222222222';

function claGroup(claGroupId: string, claGroupName: string): ProjectClaGroup {
  return {
    claGroupId,
    claGroupName,
    claGroupDescription: '',
    foundationLevelCla: false,
    foundationSfid: 'a09000000000001AAA',
    foundationName: 'Synthetic Foundation',
    iclaEnabled: true,
    cclaEnabled: true,
    cclaRequiresIcla: false,
    templateId: 'synthetic-template',
    customTemplate: false,
    repositoriesCount: 1,
    totalSignatures: 0,
    setupCompletionPct: 100,
    projects: [{ projectSfid: 'a09000000000002AAA', projectName: 'Synthetic Project', repositoriesCount: 1 }],
  };
}

function httpError(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code } });
}

describe('ProjectEasyclaComponent', () => {
  const activeProject = signal<{ uid: string; name: string; slug: string; stage: string } | null>(null);
  const activeContextUid = signal('');
  const activeProjectStageResolved = signal(false);
  const activeProjectStage = signal<string | null>(null);
  let refreshActiveProject: ReturnType<typeof vi.fn>;
  let getAccess: ReturnType<typeof vi.fn>;
  let listClaGroups: ReturnType<typeof vi.fn>;
  let refreshAccess: ReturnType<typeof vi.fn>;
  let listActivity: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<ProjectEasyclaComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(ProjectEasyclaComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage: ProjectStage.Active });
    activeContextUid.set(PROJECT_UID);
    activeProjectStageResolved.set(true);
    activeProjectStage.set(ProjectStage.Active);
    refreshActiveProject = vi.fn();
    getAccess = vi.fn(() => of(access(true)));
    listClaGroups = vi.fn(() => of({ projectUid: PROJECT_UID, claGroups: [] }));
    refreshAccess = vi.fn();
    listActivity = vi.fn(() => of({ projectUid: PROJECT_UID, claGroupId: null, scope: 'foundation', entries: [], nextKey: null }));

    await TestBed.configureTestingModule({
      imports: [ProjectEasyclaComponent],
      providers: [
        {
          provide: ProjectContextService,
          useValue: { activeProject, activeContextUid, activeProjectStageResolved, activeProjectStage, refreshActiveProject },
        },
        {
          provide: ProjectEasyclaService,
          useValue: { getAccess, listClaGroups, refreshAccess, listActivity, activityCsvUrl: () => '/project-activity-csv' },
        },
        { provide: PLATFORM_ID, useValue: 'browser' },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('shows the header with the project name and the EasyCLA docs link', async () => {
    await render();

    expect(text('page-header-eyebrow')).toBe('Synthetic Project');
    expect(text('project-easycla-title')).toBe('EasyCLA');
    expect(query('project-easycla-learn-more')?.getAttribute('href')).toBe(PROJECT_CLA_PAGE_COPY.learnMoreUrl);
  });

  it.each([ProjectStage.Archived, ProjectStage.FormationEngaged])(
    'tells a %s project that EasyCLA is only for active projects, without asking anything',
    async (stage) => {
      activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage });

      await render();

      expect(text('project-easycla-not-active')).toContain(PROJECT_CLA_PAGE_COPY.notActiveTitle);
      expect(text('project-easycla-not-active')).toContain(`Synthetic Project is ${stage}.`);
      expect(getAccess).not.toHaveBeenCalled();
    }
  );

  it('says EasyCLA is not available when the project has no Salesforce id', async () => {
    getAccess.mockReturnValue(throwError(() => httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable)));

    await render();

    expect(text('project-easycla-not-available')).toContain(PROJECT_CLA_PAGE_COPY.notAvailableTitle);
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('shows the no-access state when ACS does not allow viewing, without listing CLA Groups', async () => {
    getAccess.mockReturnValue(of(access(false)));

    await render();

    expect(text('project-easycla-no-access')).toContain(PROJECT_CLA_PAGE_COPY.noAccessTitle);
    expect(text('project-easycla-no-access')).toContain(PROJECT_CLA_PAGE_COPY.noAccessSubtitle);
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('shows the no-access state when EasyCLA refuses the CLA Group list', async () => {
    listClaGroups.mockReturnValue(throwError(() => httpError(403, PROJECT_CLA_ERROR_CODES.forbidden)));

    await render();

    expect(query('project-easycla-no-access')).not.toBeNull();
  });

  it('says EasyCLA is not responding and retries on request', async () => {
    getAccess.mockReturnValueOnce(throwError(() => httpError(502, PROJECT_CLA_ERROR_CODES.unavailable)));

    await render();
    expect(text('project-easycla-unavailable')).toContain(PROJECT_CLA_PAGE_COPY.unavailableTitle);

    (query('project-easycla-unavailable')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
    expect(getAccess).toHaveBeenCalledTimes(2);
    expect(query('project-easycla-unavailable')).toBeNull();
    expect(query('project-easycla-empty')).not.toBeNull();
  });

  it('shows No CLA Groups Available, with no create button, for a project without CLA Groups', async () => {
    await render();

    expect(text('project-easycla-empty')).toContain(PROJECT_CLA_PAGE_COPY.emptyTitle);
    expect(text('project-easycla-empty')).toContain(`Synthetic Project ${PROJECT_CLA_PAGE_COPY.emptySubtitleSuffix}`);
    expect(query('project-easycla-empty')?.querySelector('button')).toBeNull();
  });

  it('lists every CLA Group of a project with CLA Groups, with no create, edit or delete action', async () => {
    listClaGroups.mockReturnValue(
      of({ projectUid: PROJECT_UID, claGroups: [claGroup(GROUP_A_ID, 'Synthetic Project CLA'), claGroup(GROUP_B_ID, 'Synthetic Corporate CLA')] })
    );

    await render();

    for (const id of ['loading', 'not-active', 'not-available', 'no-access', 'unavailable', 'empty']) {
      expect(query(`project-easycla-${id}`)).toBeNull();
    }
    expect(text('project-easycla-cla-groups-heading')).toBe(`${PROJECT_CLA_PAGE_COPY.claGroupsLabel} (2)`);
    expect(text(`project-cla-group-card-${GROUP_A_ID}`)).toContain('Synthetic Project CLA');
    expect(text(`project-cla-group-card-${GROUP_B_ID}`)).toContain('Synthetic Corporate CLA');
    expect(query('project-easycla-cla-groups')?.querySelector('button')).toBeNull();
    expect(listClaGroups).toHaveBeenCalledWith(PROJECT_UID);
  });

  it('opens each CLA Group’s detail from its card, keeping the selected project (#7227)', async () => {
    listClaGroups.mockReturnValue(of({ projectUid: PROJECT_UID, claGroups: [claGroup(GROUP_A_ID, 'Synthetic Project CLA')] }));

    await render();

    const link = query(`project-easycla-cla-group-link-${GROUP_A_ID}`);
    expect(link?.tagName).toBe('A');
    expect(link?.getAttribute('href')).toBe(`/project/easycla/cla-groups/${GROUP_A_ID}?project=synthetic-project`);
    expect(link?.querySelector(`[data-testid="project-cla-group-card-${GROUP_A_ID}"]`)).not.toBeNull();
  });

  it('lists a CLA Group owned by a parent project like any other, since EasyCLA returns it for the enrolled project', async () => {
    const parentGroup: ProjectClaGroup = {
      ...claGroup(GROUP_A_ID, 'Parent Foundation CLA'),
      foundationLevelCla: true,
      projects: [
        { projectSfid: 'a09000000000002AAA', projectName: 'Synthetic Project', repositoriesCount: 2 },
        { projectSfid: 'a09000000000003AAA', projectName: 'Sibling Project', repositoriesCount: 5 },
      ],
    };
    listClaGroups.mockReturnValue(of({ projectUid: PROJECT_UID, claGroups: [parentGroup] }));

    await render();

    expect(text(`project-cla-group-card-${GROUP_A_ID}`)).toContain('Parent Foundation CLA');
    expect(text(`project-cla-group-card-${GROUP_A_ID}`)).toContain('Sibling Project');
    expect(query('project-easycla-empty')).toBeNull();
  });

  it('replaces the CLA Groups of the previous project when the user switches project', async () => {
    const nextUid = '00000000-0000-4000-8000-000000000002';
    listClaGroups.mockImplementation((uid: string) =>
      of({ projectUid: uid, claGroups: [uid === PROJECT_UID ? claGroup(GROUP_A_ID, 'First CLA') : claGroup(GROUP_B_ID, 'Second CLA')] })
    );
    await render();
    expect(query(`project-cla-group-card-${GROUP_A_ID}`)).not.toBeNull();

    activeProject.set({ uid: nextUid, name: 'Next Project', slug: 'next-project', stage: ProjectStage.Active });
    activeContextUid.set(nextUid);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listClaGroups).toHaveBeenLastCalledWith(nextUid);
    expect(query(`project-cla-group-card-${GROUP_A_ID}`)).toBeNull();
    expect(text(`project-cla-group-card-${GROUP_B_ID}`)).toContain('Second CLA');
  });

  it('waits while no project is selected', async () => {
    activeProject.set(null);
    activeContextUid.set('');
    activeProjectStage.set(null);

    await render();

    const loading = query('project-easycla-loading');
    expect(loading?.getAttribute('role')).toBe('status');
    expect(loading?.getAttribute('aria-live')).toBe('polite');
    expect(loading?.textContent).toContain('Loading EasyCLA');
    expect(loading?.querySelector('.animate-spin')).not.toBeNull();
    expect(loading?.querySelector('[class*="fa-"]')).toBeNull();
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('waits while the selected project is still loading', async () => {
    activeProject.set(null);
    activeProjectStageResolved.set(false);
    activeProjectStage.set(null);

    await render();

    expect(query('project-easycla-loading')).not.toBeNull();
    expect(query('project-easycla-unavailable')).toBeNull();
  });

  it('drops the previous project while a switch is still looking up the next one', async () => {
    const nextUid = '00000000-0000-4000-8000-000000000002';
    await render();
    expect(query('project-easycla-empty')).not.toBeNull();
    getAccess.mockClear();

    activeContextUid.set(nextUid);
    activeProjectStageResolved.set(false);
    activeProjectStage.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(query('project-easycla-loading')).not.toBeNull();
    expect(query('project-easycla-empty')).toBeNull();
    expect(text('page-header-eyebrow')).not.toContain('Synthetic Project');

    activeProject.set({ uid: nextUid, name: 'Next Project', slug: 'next-project', stage: ProjectStage.Archived });
    activeProjectStageResolved.set(true);
    activeProjectStage.set(ProjectStage.Archived);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('project-easycla-not-active')).toContain('Next Project is Archived.');
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('offers a retry that reloads the selected project when its lookup failed', async () => {
    activeProject.set(null);
    activeProjectStage.set(null);

    await render();
    expect(query('project-easycla-loading')).toBeNull();
    expect(text('project-easycla-unavailable')).toContain(PROJECT_CLA_PAGE_COPY.unavailableTitle);

    (query('project-easycla-unavailable')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(refreshActiveProject).toHaveBeenCalledWith(PROJECT_UID);
    expect(refreshAccess).not.toHaveBeenCalled();
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('offers a retry when the server says EasyCLA is turned off for a user the browser let in', async () => {
    getAccess.mockReturnValueOnce(throwError(() => httpError(404, PROJECT_CLA_ERROR_CODES.lensDisabled)));

    await render();
    expect(query('project-easycla-loading')).toBeNull();
    expect(text('project-easycla-unavailable')).toContain(PROJECT_CLA_PAGE_COPY.unavailableTitle);

    (query('project-easycla-unavailable')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
    expect(query('project-easycla-empty')).not.toBeNull();
  });

  it('renders loading on the server without asking EasyCLA, so hydration keeps the page (#7284)', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    listClaGroups.mockReturnValue(of({ projectUid: PROJECT_UID, claGroups: [claGroup(GROUP_A_ID, 'Synthetic Project CLA')] }));

    await render();

    expect(query('project-easycla-loading')).not.toBeNull();
    expect(query('project-easycla-cla-groups')).toBeNull();
    expect(getAccess).not.toHaveBeenCalled();
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  describe('Activity Log tab (#6715)', () => {
    beforeEach(() => {
      listClaGroups.mockReturnValue(of({ projectUid: PROJECT_UID, claGroups: [claGroup(GROUP_A_ID, 'Alpha CLA')] }));
    });

    it('offers CLA Groups and Activity Log tabs when ACS allows viewing EasyCLA events, on CLA Groups by default', async () => {
      getAccess.mockReturnValue(of(access(true, true)));

      await render();

      expect(query('project-easycla-tab-cla-groups')?.getAttribute('aria-selected')).toBe('true');
      expect(query('project-easycla-tab-activity')?.getAttribute('aria-selected')).toBe('false');
      expect(query('project-easycla-cla-groups')?.getAttribute('role')).toBe('tabpanel');
      expect(listActivity).not.toHaveBeenCalled();
    });

    it("opens the project page's log and keeps the tab in the address", async () => {
      getAccess.mockReturnValue(of(access(true, true)));
      await render();

      query('project-easycla-tab-activity')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(TestBed.inject(Router).url).toBe('/?tab=activity&project=synthetic-project');
      expect(query('project-easycla-panel-activity')).not.toBeNull();
      expect(query('project-easycla-cla-groups')).toBeNull();
      expect(listActivity).toHaveBeenCalledWith(PROJECT_UID, null, { searchTerm: undefined });
    });

    it('opens on the Activity Log from the address', async () => {
      getAccess.mockReturnValue(of(access(true, true)));
      await TestBed.inject(Router).navigateByUrl('/?tab=activity');

      await render();

      expect(query('project-easycla-tab-activity')?.getAttribute('aria-selected')).toBe('true');
      expect(query('project-easycla-panel-activity')).not.toBeNull();
    });

    it('shows the CLA Group list alone, even from an Activity Log address, without the events permission', async () => {
      await TestBed.inject(Router).navigateByUrl('/?tab=activity');

      await render();

      expect(query('project-easycla-tabs')).toBeNull();
      expect(query('project-easycla-cla-groups')?.getAttribute('aria-label')).toBe(PROJECT_CLA_PAGE_COPY.claGroupsLabel);
      expect(query('project-easycla-panel-activity')).toBeNull();
      expect(listActivity).not.toHaveBeenCalled();
    });
  });
});
