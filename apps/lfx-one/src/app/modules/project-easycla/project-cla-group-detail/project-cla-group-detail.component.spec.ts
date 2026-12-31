// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  PROJECT_CLA_DETAIL_COPY,
  PROJECT_CLA_EDIT_COPY,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_PERMISSION_CHECKS,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { ProjectClaAccess, ProjectClaGroupDetail, ProjectClaPermissions } from '@lfx-one/shared/interfaces';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaGroupDetailComponent } from './project-cla-group-detail.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const DETAIL_URL = `/project/easycla/cla-groups/${GROUP_ID}`;

function access(claGroupView: boolean, isLfStaff = false): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView }, isLfStaff };
}

function detail(overrides: Partial<ProjectClaGroupDetail> = {}): ProjectClaGroupDetail {
  return {
    claGroupId: GROUP_ID,
    claGroupName: 'Synthetic Project CLA',
    claGroupDescription: 'Contributions to Synthetic hosted projects',
    foundationLevelCla: false,
    foundationSfid: 'a09000000000001AAA',
    foundationName: 'Synthetic Foundation',
    iclaEnabled: true,
    cclaEnabled: false,
    cclaRequiresIcla: false,
    templateId: 'synthetic-template',
    customTemplate: false,
    repositoriesCount: 7,
    totalSignatures: 3,
    setupCompletionPct: 100,
    projects: [
      { projectSfid: 'a09000000000002AAA', projectName: 'Alpha', repositoriesCount: 4 },
      { projectSfid: 'a09000000000003AAA', projectName: 'Beta', repositoriesCount: 3 },
    ],
    templateName: 'Apache Style',
    iclaPdfUrl: null,
    cclaPdfUrl: null,
    ...overrides,
  };
}

function httpError(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code } });
}

describe('ProjectClaGroupDetailComponent (#7227)', () => {
  const activeProject = signal<{ uid: string; name: string; slug: string; stage: string } | null>(null);
  const activeContextUid = signal('');
  const activeProjectStageResolved = signal(false);
  const activeProjectStage = signal<string | null>(null);
  let refreshActiveProject: ReturnType<typeof vi.fn>;
  let getAccess: ReturnType<typeof vi.fn>;
  let getClaGroup: ReturnType<typeof vi.fn>;
  let claGroupWriteInFlight: WritableSignal<boolean>;
  let claGroupWriteRevision: WritableSignal<number>;
  let refreshAccess: ReturnType<typeof vi.fn>;
  let listIclaSignatures: ReturnType<typeof vi.fn>;
  let listActivity: ReturnType<typeof vi.fn>;
  let harness: RouterTestingHarness;

  const query = (id: string): HTMLElement | null => harness.routeNativeElement?.querySelector(`[data-testid="${id}"]`) ?? null;
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const render = async (url = DETAIL_URL): Promise<void> => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ProjectClaGroupDetailComponent);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  beforeEach(async () => {
    activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage: ProjectStage.Active });
    activeContextUid.set(PROJECT_UID);
    activeProjectStageResolved.set(true);
    activeProjectStage.set(ProjectStage.Active);
    refreshActiveProject = vi.fn();
    getAccess = vi.fn(() => of(access(true)));
    getClaGroup = vi.fn(() => of(detail()));
    claGroupWriteInFlight = signal(false);
    claGroupWriteRevision = signal(0);
    refreshAccess = vi.fn();
    listIclaSignatures = vi.fn(() => of({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, signatures: [], nextKey: null }));
    listActivity = vi.fn(() => of({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, scope: 'cla-group', entries: [], nextKey: null }));

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'project/easycla/cla-groups/:claGroupId', component: ProjectClaGroupDetailComponent }]),
        {
          provide: ProjectContextService,
          useValue: { activeProject, activeContextUid, activeProjectStageResolved, activeProjectStage, refreshActiveProject },
        },
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            getClaGroup,
            refreshAccess,
            listIclaSignatures,
            listActivity,
            activityCsvUrl: () => '/activity-csv',
            iclaCsvUrl: () => '/csv',
            githubWriteRevision: () => 0,
            claGroupWriteInFlight,
            claGroupWriteRevision,
            iclaInvalidationsInFlight: () => new Set<string>(),
            withIclaInvalidations: (_claGroupId: string, signatures: unknown[]) => signatures,
          },
        },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    }).compileComponents();
  });

  it('shows the group name, description and CLA types, on the Projects tab by default', async () => {
    await render();

    expect(getClaGroup).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID);
    expect(text('project-cla-group-detail-title')).toBe('Synthetic Project CLA');
    expect(text('project-cla-group-detail-description')).toBe('Contributions to Synthetic hosted projects');
    expect(query('project-cla-group-detail-icla')).not.toBeNull();
    expect(query('project-cla-group-detail-ccla')).toBeNull();
    expect(query('project-cla-group-detail-tab-projects')?.getAttribute('aria-selected')).toBe('true');
    expect(text('project-cla-group-detail-projects-badge')).toBe('2');
  });

  it('lists the enrolled projects with their repository counts', async () => {
    await render();

    const rows = Array.from(harness.routeNativeElement?.querySelectorAll('[data-testid="project-cla-group-detail-project"]') ?? []).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim())
    );
    expect(rows).toEqual([
      ['Alpha', '4'],
      ['Beta', '3'],
    ]);
  });

  it('announces the loading state while the CLA Group is on its way', async () => {
    getClaGroup.mockReturnValue(NEVER);

    await render();

    const loading = query('project-cla-group-detail-loading');
    expect(loading?.getAttribute('role')).toBe('status');
    expect(loading?.getAttribute('aria-live')).toBe('polite');
    expect(loading?.textContent).toContain('Loading CLA Group');
  });

  it('says so when no project is enrolled', async () => {
    getClaGroup.mockReturnValue(of(detail({ projects: [] })));

    await render();

    expect(text('project-cla-group-detail-no-projects')).toBe(PROJECT_CLA_DETAIL_COPY.noProjects);
  });

  it('breadcrumbs back to the EasyCLA list for the selected project, not a stale one in the address', async () => {
    await render(`${DETAIL_URL}?project=previous-project`);

    const links = Array.from(query('project-cla-group-detail-breadcrumb')?.querySelectorAll('a') ?? []) as HTMLAnchorElement[];
    expect(links[0]?.getAttribute('href')).toBe('/project/easycla?project=synthetic-project');
    expect(text('project-cla-group-detail-breadcrumb')).toContain('Synthetic Project CLA');
  });

  it('opens the Template tab and keeps it in the address', async () => {
    await render();

    query('project-cla-group-detail-tab-template')?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe(`${DETAIL_URL}?tab=template&project=synthetic-project`);
    expect(query('project-cla-group-detail-panel-template')).not.toBeNull();
    expect(query('project-cla-template')).not.toBeNull();
    expect(query('project-cla-group-detail-panel-projects')).toBeNull();
  });

  it('names the selected project when switching tab, so a stale one in the address is not put back', async () => {
    await render(`${DETAIL_URL}?project=previous-project`);

    query('project-cla-group-detail-tab-template')?.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(`${DETAIL_URL}?project=synthetic-project&tab=template`);
  });

  it('moves between the tabs with the arrow keys', async () => {
    await render();

    query('project-cla-group-detail-tab-projects')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(query('project-cla-group-detail-tab-template')?.getAttribute('aria-selected')).toBe('true');
    expect(query('project-cla-group-detail-panel-template')).not.toBeNull();
  });

  it('keeps every arrow press when they come faster than the address updates', async () => {
    await render();

    const tab = query('project-cla-group-detail-tab-projects');
    tab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    tab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(query('project-cla-group-detail-tab-repositories')?.getAttribute('aria-selected')).toBe('true');
    expect(TestBed.inject(Router).url).toBe(`${DETAIL_URL}?tab=repositories&project=synthetic-project`);
  });

  it('opens on the Template tab from the address', async () => {
    await render(`${DETAIL_URL}?tab=template`);

    expect(query('project-cla-group-detail-tab-template')?.getAttribute('aria-selected')).toBe('true');
  });

  it('opens the Signatures tab with the ICLA list for this CLA Group', async () => {
    const allowed = access(true);
    getAccess.mockReturnValue(of({ ...allowed, permissions: { ...allowed.permissions, projectSignaturesView: true } }));

    await render(`${DETAIL_URL}?tab=signatures`);

    expect(query('project-cla-group-detail-tab-signatures')?.getAttribute('aria-selected')).toBe('true');
    expect(query('project-cla-group-detail-panel-signatures')).not.toBeNull();
    expect(query('project-icla-signatures')).not.toBeNull();
    expect(listIclaSignatures).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined });
    expect(query('project-cla-group-signatures-type')).toBeNull();
  });

  it('falls back to the Projects tab for an unknown tab in the address', async () => {
    await render(`${DETAIL_URL}?tab=unknown`);

    expect(query('project-cla-group-detail-panel-projects')).not.toBeNull();
  });

  it('passes the caller’s LF staff answer to the Template tab, so LF staff get the PDF link', async () => {
    getAccess.mockReturnValue(of(access(true, true)));
    getClaGroup.mockReturnValue(of(detail({ iclaPdfUrl: 'https://files.example.org/icla.pdf' })));

    await render(`${DETAIL_URL}?tab=template`);

    expect(query('project-cla-template-download')?.getAttribute('href')).toBe('https://files.example.org/icla.pdf');
  });

  it('offers no edit or delete action', async () => {
    await render();

    const labels = Array.from(harness.routeNativeElement?.querySelectorAll('button') ?? []).map((button) => button.textContent?.replace(/\s+/g, ' ').trim());
    expect(labels).toEqual(['Projects 2', 'Template', 'Repositories', 'Signatures']);
  });

  it('opens the Repositories tab with the project’s GitHub organizations, and keeps it in the address (#6711)', async () => {
    await render();

    query('project-cla-group-detail-tab-repositories')?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe(`${DETAIL_URL}?tab=repositories&project=synthetic-project`);
    expect(query('project-cla-group-detail-panel-repositories')).not.toBeNull();
    expect(query('project-github-orgs')).not.toBeNull();
    expect(query('project-repositories-tab-gitlab')).not.toBeNull();
    expect(query('project-cla-group-detail-panel-template')).toBeNull();
  });

  it.each([
    ['a group of another project', httpError(404, PROJECT_CLA_ERROR_CODES.claGroupNotInProject)],
    ['a group EasyCLA cannot find', httpError(404, PROJECT_CLA_ERROR_CODES.notFound)],
    ['an id that is not a CLA Group id', httpError(400, 'VALIDATION_ERROR')],
  ])('shows not found with a way back for %s', async (_case, error) => {
    getClaGroup.mockReturnValue(throwError(() => error));

    await render();

    expect(text('project-cla-group-detail-not-found')).toContain(PROJECT_CLA_DETAIL_COPY.notFoundTitle);
    expect(text('project-cla-group-detail-not-found')).toContain(PROJECT_CLA_DETAIL_COPY.backToList);
  });

  it('shows the no-access state when ACS does not allow viewing, without reading the group', async () => {
    getAccess.mockReturnValue(of(access(false)));

    await render();

    expect(text('project-cla-group-detail-no-access')).toContain(PROJECT_CLA_PAGE_COPY.noAccessTitle);
    expect(getClaGroup).not.toHaveBeenCalled();
  });

  it('shows the no-access state when EasyCLA refuses the read', async () => {
    getClaGroup.mockReturnValue(throwError(() => httpError(403, PROJECT_CLA_ERROR_CODES.forbidden)));

    await render();

    expect(query('project-cla-group-detail-no-access')).not.toBeNull();
  });

  it('says EasyCLA is not available when the project has no Salesforce id', async () => {
    getAccess.mockReturnValue(throwError(() => httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable)));

    await render();

    expect(query('project-cla-group-detail-not-available')).not.toBeNull();
  });

  it('tells an inactive project that EasyCLA is only for active projects, without asking anything', async () => {
    activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage: ProjectStage.Archived });

    await render();

    expect(text('project-cla-group-detail-not-active')).toContain(PROJECT_CLA_PAGE_COPY.notActiveTitle);
    expect(getAccess).not.toHaveBeenCalled();
  });

  it('says EasyCLA is not responding and retries on request', async () => {
    getClaGroup.mockReturnValueOnce(throwError(() => httpError(502, PROJECT_CLA_ERROR_CODES.unavailable)));

    await render();
    expect(query('project-cla-group-detail-unavailable')).not.toBeNull();

    (query('project-cla-group-detail-unavailable')?.querySelector('button') as HTMLButtonElement | null)?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
    expect(text('project-cla-group-detail-title')).toBe('Synthetic Project CLA');
  });

  it('renders loading on the server without asking EasyCLA, so a tab click made before hydration is not dropped (#7284)', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });

    await render();

    expect(query('project-cla-group-detail-loading')).not.toBeNull();
    expect(query('project-cla-group-detail-tabs')).toBeNull();
    expect(getAccess).not.toHaveBeenCalled();
    expect(getClaGroup).not.toHaveBeenCalled();
  });

  describe('Activity Log tab (#6715)', () => {
    const withEvents = (): ProjectClaAccess => {
      const allowed = access(true);
      return { ...allowed, permissions: { ...allowed.permissions, foundationEventsView: true } };
    };

    it("opens the CLA Group's activity log from the address when ACS allows viewing EasyCLA events", async () => {
      getAccess.mockReturnValue(of(withEvents()));

      await render(`${DETAIL_URL}?tab=activity`);

      expect(query('project-cla-group-detail-tab-activity')?.getAttribute('aria-selected')).toBe('true');
      expect(query('project-cla-group-detail-panel-activity')).not.toBeNull();
      expect(listActivity).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined });
    });

    it('reaches the Activity Log as the last tab with End', async () => {
      getAccess.mockReturnValue(of(withEvents()));
      await render();

      query('project-cla-group-detail-tab-projects')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(query('project-cla-group-detail-tab-activity')?.getAttribute('aria-selected')).toBe('true');
    });

    it('has no Activity Log tab without the events permission, and falls back to Projects from its address', async () => {
      await render(`${DETAIL_URL}?tab=activity`);

      expect(query('project-cla-group-detail-tab-activity')).toBeNull();
      expect(query('project-cla-group-detail-tab-projects')?.getAttribute('aria-selected')).toBe('true');
      expect(listActivity).not.toHaveBeenCalled();
    });
  });

  describe('edit actions (#6717)', () => {
    let open: ReturnType<typeof vi.fn>;
    let closed: Subject<unknown>;
    let updateClaGroup: ReturnType<typeof vi.fn>;
    let updateClaGroupTemplate: ReturnType<typeof vi.fn>;

    const editor = (granted: Partial<ProjectClaPermissions>): ProjectClaAccess => {
      const allowed = access(true);
      return { ...allowed, permissions: { ...allowed.permissions, ...granted } };
    };
    const click = (id: string): void => {
      (query(id)?.querySelector('button') ?? query(id))?.click();
      harness.detectChanges();
    };
    const toasts = (): ReturnType<typeof vi.fn> => TestBed.inject(MessageService).add as ReturnType<typeof vi.fn>;

    beforeEach(() => {
      closed = new Subject();
      open = vi.fn(() => ({ onClose: closed.asObservable(), close: vi.fn() }));
      updateClaGroup = vi.fn(() => of(undefined));
      updateClaGroupTemplate = vi.fn(() => of(undefined));
      TestBed.overrideComponent(ProjectClaGroupDetailComponent, {
        set: { providers: [{ provide: DialogService, useValue: { open, dialogComponentRefMap: new Map() } }] },
      });
      Object.assign(TestBed.inject(ProjectEasyclaService), { updateClaGroup, updateClaGroupTemplate });
    });

    it('offers no edit action to someone who may only view', async () => {
      await render();
      click('project-cla-group-detail-tab-template');

      expect(query('project-cla-group-detail-edit')).toBeNull();
      expect(query('project-cla-template-edit')).toBeNull();
    });

    it('offers no edit action while impersonating, because the server refuses every write then', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupUpdate: true, claGroupTemplateCreate: true })));
      (TestBed.inject(UserService).impersonating as WritableSignal<boolean>).set(true);
      await render();
      click('project-cla-group-detail-tab-template');

      expect(query('project-cla-group-detail-edit')).toBeNull();
      expect(query('project-cla-template-edit')).toBeNull();
    });

    it('opens Edit CLA Group with the current values and saves what the dialog closes with', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupUpdate: true })));
      await render();

      click('project-cla-group-detail-edit');
      expect(open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: { name: 'Synthetic Project CLA', description: 'Contributions to Synthetic hosted projects' } })
      );
      closed.next({ name: 'Renamed CLA', description: 'New text' });
      harness.detectChanges();
      await harness.fixture.whenStable();

      expect(updateClaGroup).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { name: 'Renamed CLA', description: 'New text' });
      expect(toasts()).toHaveBeenCalledWith({ severity: 'success', summary: PROJECT_CLA_EDIT_COPY.editTitle, detail: PROJECT_CLA_EDIT_COPY.updated });
    });

    it('reads the CLA Group again when an edit of it ends, also one whose tab was left meanwhile', async () => {
      await render();
      expect(getClaGroup).toHaveBeenCalledTimes(1);

      claGroupWriteRevision.update((revision) => revision + 1);
      harness.detectChanges();
      await harness.fixture.whenStable();

      expect(getClaGroup).toHaveBeenCalledTimes(2);
    });

    it('holds Edit CLA Group and Edit Template while an edit is on its way', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupUpdate: true, claGroupTemplateCreate: true })));
      claGroupWriteInFlight.set(true);
      await render();
      click('project-cla-group-detail-tab-template');

      expect(query('project-cla-group-detail-edit')?.querySelector('button')?.disabled).toBe(true);
      expect(query('project-cla-template-edit')?.querySelector('button')?.disabled).toBe(true);
    });

    it('sends nothing when the dialog is closed without saving', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupUpdate: true })));
      await render();

      click('project-cla-group-detail-edit');
      closed.next(null);

      expect(updateClaGroup).not.toHaveBeenCalled();
      expect(getClaGroup).toHaveBeenCalledTimes(1);
    });

    it("shows the server's message for a name another CLA Group has", async () => {
      getAccess.mockReturnValue(of(editor({ claGroupUpdate: true })));
      updateClaGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: PROJECT_CLA_EDIT_COPY.nameTaken } })));
      await render();

      click('project-cla-group-detail-edit');
      closed.next({ name: 'Renamed CLA', description: '' });

      expect(toasts()).toHaveBeenCalledWith({ severity: 'error', summary: PROJECT_CLA_EDIT_COPY.editTitle, detail: PROJECT_CLA_EDIT_COPY.nameTaken });
    });

    it('opens Edit Template with the template and the project, and sends the contact e-mail it closes with', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupTemplateCreate: true })));
      await render();
      click('project-cla-group-detail-tab-template');

      click('project-cla-template-edit');
      expect(open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: { templateName: 'Apache Style', projectName: 'Synthetic Project' } })
      );
      closed.next({ contactEmail: 'cla@example.org' });

      expect(updateClaGroupTemplate).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { contactEmail: 'cla@example.org' });
      expect(toasts()).toHaveBeenCalledWith({
        severity: 'success',
        summary: PROJECT_CLA_EDIT_COPY.templateTitle,
        detail: PROJECT_CLA_EDIT_COPY.templateUpdated,
      });
    });

    it('offers no Edit Template for a custom template', async () => {
      getAccess.mockReturnValue(of(editor({ claGroupTemplateCreate: true })));
      getClaGroup.mockReturnValue(of(detail({ customTemplate: true, templateId: '' })));
      await render();
      click('project-cla-group-detail-tab-template');

      expect(query('project-cla-template-custom-locked')).not.toBeNull();
      expect(query('project-cla-template-edit')).toBeNull();
    });
  });
});
