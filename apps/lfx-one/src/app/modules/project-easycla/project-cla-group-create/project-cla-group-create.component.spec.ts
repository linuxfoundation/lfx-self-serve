// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  PROJECT_CLA_CREATE_COPY,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_PERMISSION_CHECKS,
  PROJECT_CLA_WIZARD_COPY,
  PROJECT_CLA_WIZARD_ERRORS,
  PROJECT_EASYCLA_LIST_ROUTE,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type {
  ProjectClaAccess,
  ProjectClaGroupCreated,
  ProjectClaPermissions,
  ProjectClaWizardContext,
  ProjectClaWizardProjectRow,
} from '@lfx-one/shared/interfaces';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import type { Confirmation } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { ProjectClaWizardDetailsStepComponent } from './components/project-cla-wizard-details-step/project-cla-wizard-details-step.component';
import { ProjectClaWizardProjectsStepComponent } from './components/project-cla-wizard-projects-step/project-cla-wizard-projects-step.component';
import { ProjectClaWizardTemplateStepComponent } from './components/project-cla-wizard-template-step/project-cla-wizard-template-step.component';
import { ProjectClaGroupCreateComponent } from './project-cla-group-create.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const CHILD_A = '00000000-0000-4000-8000-00000000000a';
const CHILD_B = '00000000-0000-4000-8000-00000000000b';
const CLA_GROUP_ID = '11111111-1111-4111-8111-111111111111';
const TEMPLATE_ID = 'synthetic-template';
const COPY = PROJECT_CLA_WIZARD_COPY;

function access(overrides: { claGroupView?: boolean; claGroupCreate?: boolean; isLfStaff?: boolean } = {}): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return {
    projectUid: PROJECT_UID,
    permissions: { ...permissions, claGroupView: overrides.claGroupView ?? true, claGroupCreate: overrides.claGroupCreate ?? true },
    isLfStaff: overrides.isLfStaff ?? true,
  };
}

function projectRow(projectUid: string, level: 0 | 1, overrides: Partial<ProjectClaWizardProjectRow> = {}): ProjectClaWizardProjectRow {
  return {
    projectUid,
    name: level === 0 ? 'Synthetic Project' : `Child ${projectUid.slice(-1)}`,
    level,
    activeChildren: null,
    state: 'free',
    claGroupName: null,
    ...overrides,
  };
}

function wizardContext(overrides: Partial<ProjectClaWizardContext> = {}): ProjectClaWizardContext {
  return {
    projectUid: PROJECT_UID,
    projectName: 'Synthetic Project',
    topLevel: true,
    entity: { status: 'ok', name: 'Synthetic Foundation, Inc.' },
    templates: [{ id: TEMPLATE_ID, name: 'Synthetic Style', description: 'For synthetic projects.' }],
    rows: [projectRow(PROJECT_UID, 0, { activeChildren: 0 })],
    blocked: null,
    ...overrides,
  };
}

const WITH_CHILDREN = wizardContext({ rows: [projectRow(PROJECT_UID, 0, { activeChildren: 2 }), projectRow(CHILD_A, 1), projectRow(CHILD_B, 1)] });

function httpError(status: number, code?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: code ? { code } : null });
}

describe('ProjectClaGroupCreateComponent', () => {
  const activeProject = signal<{ uid: string; name: string; slug: string; stage: string } | null>(null);
  const activeContextUid = signal('');
  const activeProjectStageResolved = signal(false);
  const activeProjectStage = signal<string | null>(null);
  const impersonating = signal(false);
  let refreshActiveProject: ReturnType<typeof vi.fn>;
  let getAccess: ReturnType<typeof vi.fn>;
  let getClaGroupWizard: ReturnType<typeof vi.fn>;
  let createClaGroup: ReturnType<typeof vi.fn>;
  let refreshAccess: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;
  let navigate: MockInstance<Router['navigate']>;
  let fixture: ComponentFixture<ProjectClaGroupCreateComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const detailsStep = (): ProjectClaWizardDetailsStepComponent =>
    fixture.debugElement.query(By.directive(ProjectClaWizardDetailsStepComponent)).componentInstance as ProjectClaWizardDetailsStepComponent;
  const templateStep = (): ProjectClaWizardTemplateStepComponent =>
    fixture.debugElement.query(By.directive(ProjectClaWizardTemplateStepComponent)).componentInstance as ProjectClaWizardTemplateStepComponent;
  const projectsStep = (): ProjectClaWizardProjectsStepComponent =>
    fixture.debugElement.query(By.directive(ProjectClaWizardProjectsStepComponent)).componentInstance as ProjectClaWizardProjectsStepComponent;
  const confirmations = (): ConfirmationService => fixture.debugElement.injector.get(ConfirmationService);

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(ProjectClaGroupCreateComponent);
    await settle();
  };

  /** Fills steps 1 and 2 through the form the steps share, ticks the given projects and opens step 3. */
  const reachProjects = async (ticked: string[] = []): Promise<FormGroup> => {
    await render();
    const form = detailsStep().form();
    form.patchValue({ name: ' Synthetic CLA ', description: ' For tests ', iclaEnabled: true, templateId: TEMPLATE_ID, contactEmail: ' cla@project.example ' });
    form.markAsDirty();
    for (const uid of ticked) (form.controls['projects'] as FormGroup).controls[uid].setValue(true);
    detailsStep().next.emit();
    fixture.detectChanges();
    templateStep().next.emit();
    await settle();
    return form;
  };

  const finish = async (): Promise<void> => {
    projectsStep().finish.emit();
    await settle();
  };

  beforeEach(async () => {
    activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage: ProjectStage.Active });
    activeContextUid.set(PROJECT_UID);
    activeProjectStageResolved.set(true);
    activeProjectStage.set(ProjectStage.Active);
    impersonating.set(false);
    refreshActiveProject = vi.fn();
    getAccess = vi.fn(() => of(access()));
    getClaGroupWizard = vi.fn(() => of(wizardContext()));
    createClaGroup = vi.fn(() => of<ProjectClaGroupCreated>({ claGroupId: CLA_GROUP_ID, missingDocuments: [] }));
    refreshAccess = vi.fn();
    toast = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ProjectClaGroupCreateComponent],
      providers: [
        {
          provide: ProjectContextService,
          useValue: { activeProject, activeContextUid, activeProjectStageResolved, activeProjectStage, refreshActiveProject },
        },
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            getClaGroupWizard,
            createClaGroup,
            refreshAccess,
            checkClaGroupName: vi.fn(() => of({ status: 'available', message: null })),
            getClaGroupTemplatePreview: vi.fn(() => of(new Blob(['%PDF-synthetic']))),
          },
        },
        { provide: UserService, useValue: { impersonating } },
        { provide: MessageService, useValue: { add: toast } },
        { provide: PLATFORM_ID, useValue: 'browser' },
        provideRouter([]),
      ],
    }).compileComponents();
    // The wizard's own routes are not registered here, so every navigation is only recorded.
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  describe('page states', () => {
    it('shows the title, the breadcrumb back to EasyCLA and the first step to LF staff who may create', async () => {
      await render();

      expect(text('project-cla-wizard-title')).toBe(COPY.title);
      expect(text('project-cla-wizard-breadcrumb')).toContain(COPY.breadcrumbRoot);
      expect(query('project-cla-wizard-state-ready')).not.toBeNull();
      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
      expect(query('project-cla-wizard-step-template')?.getAttribute('aria-current')).toBeNull();
      expect(query('project-cla-wizard-details-step')).not.toBeNull();
      expect(getClaGroupWizard).toHaveBeenCalledWith(PROJECT_UID);
    });

    it('asks EasyCLA for nothing on a project that is not Active', async () => {
      activeProject.set({ uid: PROJECT_UID, name: 'Synthetic Project', slug: 'synthetic-project', stage: 'Archived' });

      await render();

      expect(text('project-cla-wizard-state-not-active')).toContain(PROJECT_CLA_PAGE_COPY.notActiveTitle);
      expect(getAccess).not.toHaveBeenCalled();
    });

    it.each([
      ['a user who is not LF staff', access({ isLfStaff: false }), false],
      ['LF staff who may not create CLA Groups here', access({ claGroupCreate: false }), false],
      ['LF staff who may not view CLA Groups here', access({ claGroupView: false }), false],
      ['LF staff who are impersonating', access(), true],
    ])('shows the staff-only note and reads no wizard data for %s', async (_label, answer, impersonated) => {
      getAccess.mockReturnValue(of(answer));
      impersonating.set(impersonated);

      await render();

      expect(text('project-cla-wizard-state-no-access')).toContain(PROJECT_CLA_CREATE_COPY.staffOnly);
      expect(getClaGroupWizard).not.toHaveBeenCalled();
      expect(query('project-cla-wizard-stepper')).toBeNull();
    });

    it('shows the staff-only note when the server refuses the wizard data', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      getClaGroupWizard.mockReturnValue(throwError(() => httpError(403, PROJECT_CLA_ERROR_CODES.forbidden)));

      await render();

      expect(query('project-cla-wizard-state-no-access')).not.toBeNull();
    });

    it('offers Try again when the wizard data cannot be read, and reads access and data again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      getClaGroupWizard.mockReturnValueOnce(throwError(() => httpError(502, PROJECT_CLA_ERROR_CODES.unavailable)));

      await render();
      expect(text('project-cla-wizard-state-unavailable')).toContain(PROJECT_CLA_PAGE_COPY.unavailableTitle);

      (query('project-cla-wizard-state-unavailable')?.querySelector('button') as HTMLButtonElement).click();
      await settle();

      expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
      expect(getClaGroupWizard).toHaveBeenCalledTimes(2);
      expect(query('project-cla-wizard-state-ready')).not.toBeNull();
    });

    it.each([
      ['project-in-cla-group', COPY.blocked['project-in-cla-group']],
      ['no-active-projects', COPY.blocked['no-active-projects']],
    ] as const)('shows why nothing can be created instead of the steps (%s)', async (blocked, reason) => {
      getClaGroupWizard.mockReturnValue(of(wizardContext({ blocked })));

      await render();

      expect(text('project-cla-wizard-state-blocked')).toContain(COPY.blockedTitle);
      expect(text('project-cla-wizard-state-blocked')).toContain(reason);
      expect(query('project-cla-wizard-back-to-easycla')?.getAttribute('href')).toBe('/project/easycla?project=synthetic-project');
      expect(query('project-cla-wizard-stepper')).toBeNull();
    });
  });

  describe('steps', () => {
    it('goes forward through the three steps and back again with the entries of every step kept', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      const form = await reachProjects([CHILD_A]);

      expect(query('project-cla-wizard-step-projects')?.getAttribute('aria-current')).toBe('step');
      expect(projectsStep().context().projectName).toBe('Synthetic Project');

      projectsStep().back.emit();
      fixture.detectChanges();
      expect(query('project-cla-wizard-step-template')?.getAttribute('aria-current')).toBe('step');

      templateStep().back.emit();
      fixture.detectChanges();
      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
      expect(form.getRawValue()).toMatchObject({ name: ' Synthetic CLA ', templateId: TEMPLATE_ID, projects: { [CHILD_A]: true, [CHILD_B]: false } });
    });

    it('starts over when the user switches to another project', async () => {
      const OTHER_UID = '00000000-0000-4000-8000-000000000009';
      await reachProjects();

      activeProject.set({ uid: OTHER_UID, name: 'Other Project', slug: 'other-project', stage: ProjectStage.Active });
      activeContextUid.set(OTHER_UID);
      getClaGroupWizard.mockReturnValue(of(wizardContext({ projectUid: OTHER_UID, projectName: 'Other Project', rows: [projectRow(OTHER_UID, 0)] })));
      await settle();

      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
      expect(detailsStep().projectUid()).toBe(OTHER_UID);
      expect(detailsStep().form().getRawValue()).toMatchObject({ name: '', contactEmail: '', projects: { [OTHER_UID]: true } });
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });
  });

  describe('Finish', () => {
    it('creates the CLA Group of a project with no projects under it from the entries, without a confirmation', async () => {
      const confirm = vi.fn();
      await reachProjects();
      vi.spyOn(confirmations(), 'confirm').mockImplementation(confirm);

      await finish();

      expect(confirm).not.toHaveBeenCalled();
      expect(createClaGroup).toHaveBeenCalledWith(PROJECT_UID, {
        name: 'Synthetic CLA',
        description: 'For tests',
        iclaEnabled: true,
        cclaEnabled: false,
        templateId: TEMPLATE_ID,
        contactEmail: 'cla@project.example',
        projectUids: [PROJECT_UID],
      });
      expect(toast).toHaveBeenCalledWith({ severity: 'success', summary: 'Synthetic CLA', detail: COPY.created });
      expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
      expect(navigate).toHaveBeenCalledWith(['/project/easycla/cla-groups', CLA_GROUP_ID], {
        queryParams: { project: 'synthetic-project', tab: 'repositories' },
      });
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });

    it('asks the Foundation Level question at Project Group level, and creates nothing on Cancel', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      await reachProjects([PROJECT_UID]);
      const asked: Confirmation[] = [];
      vi.spyOn(confirmations(), 'confirm').mockImplementation((confirmation) => {
        asked.push(confirmation);
        return confirmations();
      });

      await finish();

      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({
        header: COPY.groupLevelTitle,
        message: COPY.groupLevelMessage,
        acceptLabel: COPY.groupLevelAccept,
        rejectLabel: COPY.cancel,
      });
      expect(createClaGroup).not.toHaveBeenCalled();
      expect(query('project-cla-wizard-step-projects')?.getAttribute('aria-current')).toBe('step');

      asked[0].accept?.();
      await settle();

      expect(createClaGroup).toHaveBeenCalledWith(PROJECT_UID, expect.objectContaining({ projectUids: [PROJECT_UID] }));
    });

    it('creates for one project under the project group without a confirmation', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      await reachProjects([CHILD_B]);
      const confirm = vi.spyOn(confirmations(), 'confirm');

      await finish();

      expect(confirm).not.toHaveBeenCalled();
      expect(createClaGroup).toHaveBeenCalledWith(PROJECT_UID, expect.objectContaining({ projectUids: [CHILD_B] }));
    });

    it('sends one request however often Finish is pressed, and holds the page until the answer', async () => {
      const pending = new Subject<ProjectClaGroupCreated>();
      createClaGroup.mockReturnValue(pending);
      await reachProjects();

      await finish();
      await finish();

      expect(createClaGroup).toHaveBeenCalledTimes(1);
      expect(projectsStep().submitting()).toBe(true);
      expect(fixture.componentInstance.canLeave()).toBe(false);

      pending.next({ claGroupId: CLA_GROUP_ID, missingDocuments: [] });
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });

    it('opens the new CLA Group with a warning, and no success message, when a document is missing', async () => {
      createClaGroup.mockReturnValue(of<ProjectClaGroupCreated>({ claGroupId: CLA_GROUP_ID, missingDocuments: ['icla'] }));
      await reachProjects();

      await finish();

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({ severity: 'warn', summary: COPY.missingDocumentTitle, detail: COPY.missingDocuments.icla, sticky: true });
      expect(navigate).toHaveBeenCalledWith(['/project/easycla/cla-groups', CLA_GROUP_ID], expect.anything());
    });
  });

  describe('create answers', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('returns to step 1 with the name marked as used when EasyCLA refuses the name', async () => {
      createClaGroup.mockReturnValue(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken)));
      await reachProjects();

      await finish();

      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
      expect(detailsStep().refusedName()).toBe('Synthetic CLA');
      expect(detailsStep().form().getRawValue()).toMatchObject({ templateId: TEMPLATE_ID });
    });

    it('reads the projects again and stays on step 3 when a project was taken in the meantime', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      createClaGroup.mockReturnValue(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken)));
      const form = await reachProjects([CHILD_A]);
      getClaGroupWizard.mockReturnValue(
        of({ ...WITH_CHILDREN, rows: [WITH_CHILDREN.rows[0], projectRow(CHILD_A, 1, { state: 'taken', claGroupName: 'Other CLA' }), WITH_CHILDREN.rows[2]] })
      );

      await finish();

      expect(getClaGroupWizard).toHaveBeenCalledTimes(2);
      expect(query('project-cla-wizard-step-projects')?.getAttribute('aria-current')).toBe('step');
      expect(projectsStep().error()).toBe(PROJECT_CLA_WIZARD_ERRORS.projectTaken);
      expect((form.controls['projects'] as FormGroup).getRawValue()).toEqual({ [PROJECT_UID]: false, [CHILD_A]: false, [CHILD_B]: false });
      expect(form.getRawValue()).toMatchObject({ name: ' Synthetic CLA ' });
    });

    it('says the user may not create when the server refuses', async () => {
      createClaGroup.mockReturnValue(throwError(() => httpError(403, PROJECT_CLA_ERROR_CODES.forbidden)));
      await reachProjects();

      await finish();

      expect(toast).toHaveBeenCalledWith({ severity: 'error', summary: COPY.blockedTitle, detail: PROJECT_CLA_CREATE_COPY.staffOnly });
      expect(query('project-cla-wizard-step-projects')?.getAttribute('aria-current')).toBe('step');
    });

    it.each([
      ['a refusal EasyCLA does not explain', httpError(409, PROJECT_CLA_ERROR_CODES.rejected), PROJECT_CLA_WIZARD_ERRORS.createFailed],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
      ['a timeout', httpError(504, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
    ])('keeps the entries and shows what to do after %s, and lets the user try again', async (_label, error, message) => {
      createClaGroup.mockReturnValueOnce(throwError(() => error));
      const form = await reachProjects();

      await finish();

      expect(projectsStep().error()).toBe(message);
      expect(projectsStep().submitting()).toBe(false);
      expect(form.getRawValue()).toMatchObject({ name: ' Synthetic CLA ', projects: { [PROJECT_UID]: true } });

      await finish();

      expect(createClaGroup).toHaveBeenCalledTimes(2);
      expect(projectsStep().error()).toBeNull();
    });
  });

  describe('leaving', () => {
    it('goes back to the EasyCLA page of the same project from the first step, and leaves without a question when nothing was typed', async () => {
      await render();
      const confirm = vi.spyOn(confirmations(), 'confirm');

      detailsStep().back.emit();

      expect(navigate).toHaveBeenCalledWith(PROJECT_EASYCLA_LIST_ROUTE, { queryParams: { project: 'synthetic-project' } });
      expect(fixture.componentInstance.canLeave()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it.each([
      ['Yes', true],
      ['No', false],
    ])('asks the cancel question once something was typed, and follows %s', async (_label, leaves) => {
      await render();
      detailsStep().form().markAsDirty();
      const asked: Confirmation[] = [];
      vi.spyOn(confirmations(), 'confirm').mockImplementation((confirmation) => {
        asked.push(confirmation);
        return confirmations();
      });

      const answer = fixture.componentInstance.canLeave();

      expect(asked[0]).toMatchObject({ message: COPY.leaveMessage, acceptLabel: COPY.leaveYes, rejectLabel: COPY.leaveNo });
      if (leaves) asked[0].accept?.();
      else asked[0].reject?.();
      await expect(answer).resolves.toBe(leaves);
    });

    it("asks through the browser's own prompt on reload or tab close only while there are entries, and stops listening when the page goes", async () => {
      await render();
      const pristine = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(pristine);
      expect(pristine.defaultPrevented).toBe(false);

      detailsStep().form().markAsDirty();
      const dirty = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(dirty);
      expect(dirty.defaultPrevented).toBe(true);

      fixture.destroy();
      const afterwards = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(afterwards);
      expect(afterwards.defaultPrevented).toBe(false);
    });
  });
});
