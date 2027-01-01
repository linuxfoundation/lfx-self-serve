// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
const OTHER_UID = '00000000-0000-4000-8000-000000000009';
const CHILD_A = '00000000-0000-4000-8000-00000000000a';
const CHILD_B = '00000000-0000-4000-8000-00000000000b';
const CLA_GROUP_ID = '11111111-1111-4111-8111-111111111111';
const TEMPLATE_ID = 'synthetic-template';
const COPY = PROJECT_CLA_WIZARD_COPY;

/** State only: the real page with an empty template, for everything that needs no screen. A subclass does not inherit `providers`. */
@Component({ selector: 'lfx-project-cla-group-create-state', template: '', providers: [ConfirmationService] })
class ProjectClaGroupCreateStateComponent extends ProjectClaGroupCreateComponent {}

function access(overrides: { claGroupView?: boolean; claGroupCreate?: boolean; isLfStaff?: boolean } = {}): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return {
    projectUid: PROJECT_UID,
    permissions: { ...permissions, claGroupView: overrides.claGroupView ?? true, claGroupCreate: overrides.claGroupCreate ?? true },
    isLfStaff: overrides.isLfStaff ?? true,
  };
}

function projectRow(projectUid: string, level: 0 | 1, overrides: Partial<ProjectClaWizardProjectRow> = {}): ProjectClaWizardProjectRow {
  const name = level === 0 ? 'Synthetic Project' : `Child ${projectUid.slice(-1)}`;
  return { projectUid, name, level, activeChildren: null, state: 'free', claGroupName: null, ...overrides };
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
const OTHER_PROJECT = wizardContext({ projectUid: OTHER_UID, projectName: 'Other Project', rows: [projectRow(OTHER_UID, 0)] });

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

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** Full render: only for what is on the screen and for what the page hands its steps. */
  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(ProjectClaGroupCreateComponent);
    await settle();
  };

  /** STATE_ONLY: the page's entries, phases and answers, read from the component itself. */
  const mount = async (): Promise<ProjectClaGroupCreateStateComponent> => {
    fixture = TestBed.createComponent(ProjectClaGroupCreateStateComponent);
    await settle();
    return fixture.componentInstance as ProjectClaGroupCreateStateComponent;
  };

  /** The entries of steps 1 and 2 and the ticks of step 3, as the steps leave them on the page's form. */
  const enter = (component: ProjectClaGroupCreateComponent, ticked: string[] = []): void => {
    const form = component['form'];
    form.patchValue({ name: ' Synthetic CLA ', description: ' For tests ', iclaEnabled: true, templateId: TEMPLATE_ID, contactEmail: ' cla@project.example ' });
    form.markAsDirty();
    for (const uid of ticked) form.controls.projects.controls[uid].setValue(true);
    component['step'].set('projects');
  };

  const confirmations = (): ConfirmationService => fixture.debugElement.injector.get(ConfirmationService);

  /** Records every question instead of opening the dialog, so a test answers it itself. */
  const recordQuestions = (): Confirmation[] => {
    const asked: Confirmation[] = [];
    vi.spyOn(confirmations(), 'confirm').mockImplementation((confirmation) => {
      asked.push(confirmation);
      return confirmations();
    });
    return asked;
  };

  const pick = async (uid: string, name: string, slug: string): Promise<void> => {
    activeProject.set({ uid, name, slug, stage: ProjectStage.Active });
    activeContextUid.set(uid);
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
    getClaGroupWizard = vi.fn((uid: string) => of(uid === OTHER_UID ? OTHER_PROJECT : wizardContext()));
    createClaGroup = vi.fn(() => of<ProjectClaGroupCreated>({ claGroupId: CLA_GROUP_ID, missingDocuments: [] }));
    refreshAccess = vi.fn();
    toast = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ProjectClaGroupCreateComponent, ProjectClaGroupCreateStateComponent],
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
      expect(text('page-header-eyebrow')).toBe('Synthetic Project');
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

    it('shows why the server refuses the project, with the way back and no Try again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const refusal = { code: PROJECT_CLA_ERROR_CODES.rejected, error: 'Synthetic reason.' };
      getClaGroupWizard.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: refusal })));

      await render();

      expect(text('project-cla-wizard-state-refused')).toContain(PROJECT_CLA_WIZARD_COPY.blockedTitle);
      expect(text('project-cla-wizard-state-refused')).toContain('Synthetic reason.');
      expect(query('project-cla-wizard-back-to-easycla')?.getAttribute('href')).toBe('/project/easycla?project=synthetic-project');
      expect(query('project-cla-wizard-state-refused')?.querySelector('button')).toBeNull();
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
      ['projects-in-cla-groups', COPY.blocked['projects-in-cla-groups']],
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

  describe('steps on the screen', () => {
    it('goes forward through the three steps and back again, and hands every step the same form', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      await render();
      const form = detailsStep().form();

      detailsStep().next.emit();
      await settle();
      expect(query('project-cla-wizard-step-template')?.getAttribute('aria-current')).toBe('step');
      // The clicked button is gone with its step, so the focus moves to the new step's entry in the list.
      expect(document.activeElement).toBe(query('project-cla-wizard-step-template'));
      expect(templateStep().form()).toBe(form);
      expect(templateStep().context().projectName).toBe('Synthetic Project');

      templateStep().next.emit();
      await settle();
      expect(query('project-cla-wizard-step-projects')?.getAttribute('aria-current')).toBe('step');
      expect(projectsStep().form()).toBe(form);

      projectsStep().back.emit();
      fixture.detectChanges();
      expect(query('project-cla-wizard-step-template')?.getAttribute('aria-current')).toBe('step');

      templateStep().back.emit();
      fixture.detectChanges();
      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
    });

    it('creates on Finish from step 3, and hands a create answer and the name it refused back to the steps', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      createClaGroup
        .mockReturnValueOnce(throwError(() => httpError(502, PROJECT_CLA_ERROR_CODES.unavailable)))
        .mockReturnValueOnce(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken)));
      await render();
      enter(fixture.componentInstance);
      await settle();

      projectsStep().finish.emit();
      await settle();

      expect(createClaGroup).toHaveBeenCalledTimes(1);
      expect(projectsStep().error()).toBe(PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed);
      expect(projectsStep().submitting()).toBe(false);

      projectsStep().finish.emit();
      await settle();

      expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
      expect(detailsStep().refusedName()).toBe('Synthetic CLA');
    });

    it('leaves to the EasyCLA page of the same project on Go Back from the first step', async () => {
      await render();

      detailsStep().back.emit();

      expect(navigate).toHaveBeenCalledWith(PROJECT_EASYCLA_LIST_ROUTE, { queryParams: { project: 'synthetic-project' } });
    });
  });

  describe('Finish', () => {
    it('creates the CLA Group of a project with no projects under it from the entries, without a question', async () => {
      const component = await mount();
      const asked = recordQuestions();
      enter(component);

      component['onFinish']();

      expect(asked).toHaveLength(0);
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
      expect(component.canLeave()).toBe(true);
    });

    it('asks the Foundation Level question at Project Group level, and creates only on Create Group', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      const component = await mount();
      const asked = recordQuestions();
      enter(component, [PROJECT_UID]);

      component['onFinish']();

      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({
        header: COPY.groupLevelTitle,
        message: COPY.groupLevelMessage,
        acceptLabel: COPY.groupLevelAccept,
        rejectLabel: COPY.cancel,
      });
      expect(createClaGroup).not.toHaveBeenCalled();
      expect(component['step']()).toBe('projects');

      asked[0].accept?.();

      expect(createClaGroup).toHaveBeenCalledWith(PROJECT_UID, expect.objectContaining({ projectUids: [PROJECT_UID] }));
    });

    it('creates for one project under the project group without a question', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      const component = await mount();
      const asked = recordQuestions();
      enter(component, [CHILD_B]);

      component['onFinish']();

      expect(asked).toHaveLength(0);
      expect(createClaGroup).toHaveBeenCalledWith(PROJECT_UID, expect.objectContaining({ projectUids: [CHILD_B] }));
    });

    it('sends one request however often Finish is pressed, and holds the page until the answer', async () => {
      const pending = new Subject<ProjectClaGroupCreated>();
      createClaGroup.mockReturnValue(pending);
      const component = await mount();
      enter(component);

      component['onFinish']();
      component['onFinish']();

      expect(createClaGroup).toHaveBeenCalledTimes(1);
      expect(component['submitPhase']()).toBe('submitting');
      expect(component.canLeave()).toBe(false);

      pending.next({ claGroupId: CLA_GROUP_ID, missingDocuments: [] });

      expect(component['submitPhase']()).toBe('done');
      expect(component.canLeave()).toBe(true);
    });

    it('opens the new CLA Group with a warning, and no success message, when a document is missing', async () => {
      createClaGroup.mockReturnValue(of<ProjectClaGroupCreated>({ claGroupId: CLA_GROUP_ID, missingDocuments: ['icla'] }));
      const component = await mount();
      enter(component);

      component['onFinish']();

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({ severity: 'warn', summary: COPY.missingDocumentTitle, detail: COPY.missingDocuments.icla, sticky: true });
      expect(navigate).toHaveBeenCalledWith(['/project/easycla/cla-groups', CLA_GROUP_ID], expect.anything());
    });
  });

  describe('create answers', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('returns to step 1 with the name marked as used when EasyCLA refuses the name, and keeps the other entries', async () => {
      createClaGroup.mockReturnValue(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken)));
      const component = await mount();
      enter(component);

      component['onFinish']();

      expect(component['step']()).toBe('details');
      expect(component['refusedName']()).toBe('Synthetic CLA');
      expect(component['submitPhase']()).toBe('idle');
      expect(component['form'].getRawValue()).toMatchObject({ templateId: TEMPLATE_ID, projects: { [PROJECT_UID]: true } });
    });

    it('reads the projects again, unticks the one taken in the meantime and stays on step 3', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      createClaGroup.mockReturnValue(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken)));
      const component = await mount();
      enter(component, [CHILD_A]);
      getClaGroupWizard.mockReturnValue(
        of({ ...WITH_CHILDREN, rows: [WITH_CHILDREN.rows[0], projectRow(CHILD_A, 1, { state: 'taken', claGroupName: 'Other CLA' }), WITH_CHILDREN.rows[2]] })
      );

      component['onFinish']();
      await settle();

      expect(getClaGroupWizard).toHaveBeenCalledTimes(2);
      expect(component['step']()).toBe('projects');
      expect(component['createError']()).toBe(PROJECT_CLA_WIZARD_ERRORS.projectTaken);
      expect(component['form'].getRawValue()).toMatchObject({
        name: ' Synthetic CLA ',
        projects: { [PROJECT_UID]: false, [CHILD_A]: false, [CHILD_B]: false },
      });
    });

    it('reads the projects again when the server no longer allows the selection, and unticks the row that is now locked', async () => {
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      const refusal = new HttpErrorResponse({
        status: 409,
        error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid },
      });
      createClaGroup.mockReturnValue(throwError(() => refusal));
      const component = await mount();
      const asked = recordQuestions();
      enter(component, [PROJECT_UID]);
      getClaGroupWizard.mockReturnValue(
        of({
          ...WITH_CHILDREN,
          rows: [
            { ...WITH_CHILDREN.rows[0], state: 'children-covered' },
            projectRow(CHILD_A, 1, { state: 'taken', claGroupName: 'Other CLA' }),
            WITH_CHILDREN.rows[2],
          ],
        })
      );

      component['onFinish']();
      asked[0].accept?.();
      await settle();

      expect(getClaGroupWizard).toHaveBeenCalledTimes(2);
      expect(component['createError']()).toBe(PROJECT_CLA_WIZARD_ERRORS.selectionInvalid);
      expect(component['form'].getRawValue()).toMatchObject({ projects: { [PROJECT_UID]: false, [CHILD_A]: false, [CHILD_B]: false } });
    });

    it('says the user may not create when the server refuses', async () => {
      createClaGroup.mockReturnValue(throwError(() => httpError(403, PROJECT_CLA_ERROR_CODES.forbidden)));
      const component = await mount();
      enter(component);

      component['onFinish']();

      expect(toast).toHaveBeenCalledWith({ severity: 'error', summary: COPY.blockedTitle, detail: PROJECT_CLA_CREATE_COPY.staffOnly });
      expect(component['step']()).toBe('projects');
    });

    it.each([
      ['a refusal EasyCLA does not explain', httpError(409, PROJECT_CLA_ERROR_CODES.rejected), PROJECT_CLA_WIZARD_ERRORS.createFailed],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
      ['a timeout', httpError(504, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
    ])('keeps the entries and says what to do after %s, and lets the user try again', async (_label, error, message) => {
      createClaGroup.mockReturnValueOnce(throwError(() => error));
      const component = await mount();
      enter(component);

      component['onFinish']();

      expect(component['createError']()).toBe(message);
      expect(component['submitPhase']()).toBe('idle');
      expect(component['form'].getRawValue()).toMatchObject({ name: ' Synthetic CLA ', projects: { [PROJECT_UID]: true } });

      component['onFinish']();

      expect(createClaGroup).toHaveBeenCalledTimes(2);
      expect(component['createError']()).toBeNull();
    });
  });

  describe('leaving', () => {
    it('lets the user go without a question while nothing was typed', async () => {
      const component = await mount();
      const asked = recordQuestions();

      expect(component.canLeave()).toBe(true);
      expect(asked).toHaveLength(0);
    });

    it.each([
      ['Yes', true],
      ['No', false],
    ])('asks the cancel question once something was typed, and follows %s', async (_label, leaves) => {
      const component = await mount();
      const asked = recordQuestions();
      component['form'].markAsDirty();

      const answer = component.canLeave();

      expect(asked[0]).toMatchObject({ message: COPY.leaveMessage, acceptLabel: COPY.leaveYes, rejectLabel: COPY.leaveNo });
      if (leaves) asked[0].accept?.();
      else asked[0].reject?.();
      await expect(answer).resolves.toBe(leaves);
    });

    it("asks through the browser's own prompt on reload or tab close only while there are entries, and stops listening when the page goes", async () => {
      const component = await mount();
      const pristine = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(pristine);
      expect(pristine.defaultPrevented).toBe(false);

      component['form'].markAsDirty();
      const dirty = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(dirty);
      expect(dirty.defaultPrevented).toBe(true);

      fixture.destroy();
      const afterwards = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(afterwards);
      expect(afterwards.defaultPrevented).toBe(false);
    });
  });

  // The sidebar moves the lens to the picked project before the router asks `canLeave()`.
  describe('another project picked in the sidebar', () => {
    it('follows the lens while nothing was typed', async () => {
      const component = await mount();

      await pick(OTHER_UID, 'Other Project', 'other-project');

      expect(getClaGroupWizard).toHaveBeenLastCalledWith(OTHER_UID);
      expect(component['project']()?.uid).toBe(OTHER_UID);
      expect(component['form'].getRawValue()).toMatchObject({ name: '', projects: { [OTHER_UID]: true } });
    });

    it('stays on its project with every entry while there are entries, so answering No to the question loses nothing', async () => {
      const component = await mount();
      enter(component);

      await pick(OTHER_UID, 'Other Project', 'other-project');

      expect(getClaGroupWizard).toHaveBeenCalledTimes(1);
      expect(component['project']()?.uid).toBe(PROJECT_UID);
      expect(component['context']()?.projectUid).toBe(PROJECT_UID);
      expect(component['step']()).toBe('projects');
      expect(component['form'].getRawValue()).toMatchObject({ name: ' Synthetic CLA ', templateId: TEMPLATE_ID, projects: { [PROJECT_UID]: true } });
    });

    it('follows the lens once the user answers Yes to the question, with nothing carried over', async () => {
      const component = await mount();
      enter(component);
      await pick(OTHER_UID, 'Other Project', 'other-project');
      const asked = recordQuestions();

      const answer = component.canLeave();
      asked[0].accept?.();
      await settle();

      await expect(answer).resolves.toBe(true);
      expect(getClaGroupWizard).toHaveBeenLastCalledWith(OTHER_UID);
      expect(component['project']()?.uid).toBe(OTHER_UID);
      expect(component['step']()).toBe('details');
      expect(component['form'].getRawValue()).toMatchObject({ name: '', templateId: '' });
    });

    it('reads its own project again, not the one the sidebar moved to, when a project was taken while it holds its project', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      getClaGroupWizard.mockReturnValue(of(WITH_CHILDREN));
      createClaGroup.mockReturnValue(throwError(() => httpError(409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken)));
      const component = await mount();
      enter(component, [CHILD_A]);
      await pick(OTHER_UID, 'Other Project', 'other-project');

      component['onFinish']();
      await settle();

      expect(getClaGroupWizard.mock.calls).toEqual([[PROJECT_UID], [PROJECT_UID]]);
      expect(component['project']()?.uid).toBe(PROJECT_UID);
      expect(component['createError']()).toBe(PROJECT_CLA_WIZARD_ERRORS.projectTaken);
    });

    it('carries no tick over when the wizard follows the lens to a project that lists the previous one', async () => {
      const component = await mount();
      expect(component['form'].getRawValue()).toMatchObject({ projects: { [PROJECT_UID]: true } });
      getClaGroupWizard.mockReturnValue(
        of(
          wizardContext({
            projectUid: OTHER_UID,
            projectName: 'Other Project',
            rows: [projectRow(OTHER_UID, 0, { activeChildren: 1 }), projectRow(PROJECT_UID, 1)],
          })
        )
      );

      await pick(OTHER_UID, 'Other Project', 'other-project');

      expect(component['form'].getRawValue()).toMatchObject({ projects: { [OTHER_UID]: false, [PROJECT_UID]: false } });
    });

    it('stays on its project while a create runs, and reads the answer for the project it was sent for', async () => {
      const pending = new Subject<ProjectClaGroupCreated>();
      createClaGroup.mockReturnValue(pending);
      const component = await mount();
      enter(component);
      component['onFinish']();

      await pick(OTHER_UID, 'Other Project', 'other-project');
      expect(component.canLeave()).toBe(false);
      pending.next({ claGroupId: CLA_GROUP_ID, missingDocuments: [] });

      expect(getClaGroupWizard).not.toHaveBeenCalledWith(OTHER_UID);
      expect(navigate).toHaveBeenCalledWith(['/project/easycla/cla-groups', CLA_GROUP_ID], {
        queryParams: { project: 'synthetic-project', tab: 'repositories' },
      });
    });
  });
});
