// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  PROJECT_CLA_CREATE_COPY,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_PERMISSION_CHECKS,
  PROJECT_CLA_WIZARD_COPY,
  PROJECT_EASYCLA_LIST_ROUTE,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { ProjectClaAccess, ProjectClaPermissions, ProjectClaWizardContext } from '@lfx-one/shared/interfaces';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaWizardDetailsStepComponent } from './components/project-cla-wizard-details-step/project-cla-wizard-details-step.component';
import { ProjectClaWizardTemplateStepComponent } from './components/project-cla-wizard-template-step/project-cla-wizard-template-step.component';
import { ProjectClaGroupCreateComponent } from './project-cla-group-create.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';

function access(overrides: { claGroupView?: boolean; claGroupCreate?: boolean; isLfStaff?: boolean } = {}): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return {
    projectUid: PROJECT_UID,
    permissions: { ...permissions, claGroupView: overrides.claGroupView ?? true, claGroupCreate: overrides.claGroupCreate ?? true },
    isLfStaff: overrides.isLfStaff ?? true,
  };
}

function wizardContext(overrides: Partial<ProjectClaWizardContext> = {}): ProjectClaWizardContext {
  return {
    projectUid: PROJECT_UID,
    projectName: 'Synthetic Project',
    topLevel: true,
    entity: { status: 'ok', name: 'Synthetic Foundation, Inc.' },
    templates: [{ id: 'synthetic-template', name: 'Synthetic Style', description: 'For synthetic projects.' }],
    rows: [{ projectUid: PROJECT_UID, name: 'Synthetic Project', level: 0, activeChildren: 0, state: 'free', claGroupName: null }],
    blocked: null,
    ...overrides,
  };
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
  let refreshAccess: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<ProjectClaGroupCreateComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const detailsStep = (): ProjectClaWizardDetailsStepComponent =>
    fixture.debugElement.query(By.directive(ProjectClaWizardDetailsStepComponent)).componentInstance as ProjectClaWizardDetailsStepComponent;
  const templateStep = (): ProjectClaWizardTemplateStepComponent =>
    fixture.debugElement.query(By.directive(ProjectClaWizardTemplateStepComponent)).componentInstance as ProjectClaWizardTemplateStepComponent;

  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(ProjectClaGroupCreateComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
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
    refreshAccess = vi.fn();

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
            refreshAccess,
            checkClaGroupName: vi.fn(() => of({ status: 'available', message: null })),
            getClaGroupTemplatePreview: vi.fn(() => of(new Blob(['%PDF-synthetic']))),
          },
        },
        { provide: UserService, useValue: { impersonating } },
        { provide: PLATFORM_ID, useValue: 'browser' },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('shows the title, the breadcrumb back to EasyCLA and the first step to LF staff who may create', async () => {
    await render();

    expect(text('project-cla-wizard-title')).toBe(PROJECT_CLA_WIZARD_COPY.title);
    expect(text('project-cla-wizard-breadcrumb')).toContain(PROJECT_CLA_WIZARD_COPY.breadcrumbRoot);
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
    getClaGroupWizard.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { code: PROJECT_CLA_ERROR_CODES.forbidden } })));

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
    getClaGroupWizard.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502, error: { code: PROJECT_CLA_ERROR_CODES.unavailable } })));

    await render();
    expect(text('project-cla-wizard-state-unavailable')).toContain(PROJECT_CLA_PAGE_COPY.unavailableTitle);

    (query('project-cla-wizard-state-unavailable')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(refreshAccess).toHaveBeenCalledWith(PROJECT_UID);
    expect(getClaGroupWizard).toHaveBeenCalledTimes(2);
    expect(query('project-cla-wizard-state-ready')).not.toBeNull();
  });

  it.each([
    ['project-in-cla-group', PROJECT_CLA_WIZARD_COPY.blocked['project-in-cla-group']],
    ['no-active-projects', PROJECT_CLA_WIZARD_COPY.blocked['no-active-projects']],
  ] as const)('shows why nothing can be created instead of the steps (%s)', async (blocked, reason) => {
    getClaGroupWizard.mockReturnValue(of(wizardContext({ blocked })));

    await render();

    expect(text('project-cla-wizard-state-blocked')).toContain(PROJECT_CLA_WIZARD_COPY.blockedTitle);
    expect(text('project-cla-wizard-state-blocked')).toContain(reason);
    expect(query('project-cla-wizard-back-to-easycla')?.getAttribute('href')).toBe('/project/easycla?project=synthetic-project');
    expect(query('project-cla-wizard-stepper')).toBeNull();
  });

  it('moves to the template step on Next and back to the details with the entries kept', async () => {
    await render();
    detailsStep().form().patchValue({ name: 'Synthetic CLA', cclaEnabled: true });

    detailsStep().next.emit();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(query('project-cla-wizard-step-template')?.getAttribute('aria-current')).toBe('step');
    // The clicked button is gone with its step, so the focus moves to the new step's entry in the list.
    expect(document.activeElement).toBe(query('project-cla-wizard-step-template'));
    expect(query('project-cla-wizard-details-step')).toBeNull();
    expect(templateStep().context().projectName).toBe('Synthetic Project');
    // The project step comes with the next pull request, so there is nothing to go on to yet.
    expect(templateStep().nextDisabled()).toBe(true);

    templateStep().back.emit();
    fixture.detectChanges();

    expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
    expect(detailsStep().form().getRawValue()).toMatchObject({ name: 'Synthetic CLA', cclaEnabled: true });
  });

  it('starts over when the user switches to another project', async () => {
    const OTHER_UID = '00000000-0000-4000-8000-000000000009';
    await render();
    detailsStep().form().patchValue({ name: 'Synthetic CLA', contactEmail: 'cla@project.example' });
    detailsStep().next.emit();
    fixture.detectChanges();

    activeProject.set({ uid: OTHER_UID, name: 'Other Project', slug: 'other-project', stage: ProjectStage.Active });
    activeContextUid.set(OTHER_UID);
    getClaGroupWizard.mockReturnValue(of(wizardContext({ projectUid: OTHER_UID, projectName: 'Other Project' })));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(query('project-cla-wizard-step-details')?.getAttribute('aria-current')).toBe('step');
    expect(detailsStep().projectUid()).toBe(OTHER_UID);
    expect(detailsStep().form().getRawValue()).toMatchObject({ name: '', contactEmail: '' });
  });

  it('goes back to the EasyCLA page of the same project from the first step, without a question', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    detailsStep().back.emit();

    expect(navigate).toHaveBeenCalledWith(PROJECT_EASYCLA_LIST_ROUTE, { queryParams: { project: 'synthetic-project' } });
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });
});
