// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import {
  createEmptyMentorshipEnrollForm,
  MENTORSHIP_ENROLL_FORM_INCOMPLETE,
  MENTORSHIP_ENROLL_LEAVE_LOGO_MISSING_CONFIRM,
  MENTORSHIP_ENROLL_LOGO_NOT_UPLOADED,
  MENTORSHIP_ENROLL_LOGO_TOO_LARGE,
  MENTORSHIP_ENROLL_LOGO_TYPE_ERROR,
  MENTORSHIP_ENROLL_NAME_TAKEN,
  MENTORSHIP_ENROLL_PROJECT_REQUIRED,
  MENTORSHIP_ENROLL_SUBMIT_FAILED,
  MENTORSHIP_ENROLL_SUBMIT_SUCCESS,
  MENTORSHIP_ENROLL_TERM_DELETE_CONFLICT,
  MENTORSHIP_ENROLL_UPDATE_SUCCESS,
  MENTORSHIP_ENROLL_UPLOADS_UNAVAILABLE,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_PROGRAM_NAME_TAKEN_ERROR_CODE,
} from '@lfx-one/shared/constants';
import {
  MentorshipCiiLookupStatus,
  MentorshipEnrollFieldErrors,
  MentorshipEnrollImport,
  MentorshipEnrollProgramRef,
  MentorshipEnrollStep,
  MentorshipLfProject,
  MentorshipNameLookupStatus,
  MentorshipProgramTerm,
  MentorshipProgramTermRow,
} from '@lfx-one/shared/interfaces';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { ProjectContextService } from '@services/project-context.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { EnrollDetailsStepComponent } from './components/enroll-details-step/enroll-details-step.component';
import { EnrollPrerequisitesStepComponent } from './components/enroll-prerequisites-step/enroll-prerequisites-step.component';
import { EnrollSetupStepComponent } from './components/enroll-setup-step/enroll-setup-step.component';
import { EnrollStepperComponent } from './components/enroll-stepper/enroll-stepper.component';
import { EnrollProgramComponent } from './enroll-program.component';

/* ------------------------------------------------------------------ */
/*  Lightweight stubs — prevent child components from rendering their  */
/*  real templates (heavy editor, lookup calls, etc.).                 */
/* ------------------------------------------------------------------ */

@Component({ selector: 'lfx-mentorship-enroll-stepper', template: '' })
class StubStepperComponent {
  public readonly current = input.required<MentorshipEnrollStep>();
}

@Component({ selector: 'lfx-mentorship-enroll-details-step', template: '' })
class StubDetailsStepComponent {
  public readonly form = input.required<FormGroup>();
  public readonly errors = input<MentorshipEnrollFieldErrors>({});
  public readonly project = model<MentorshipLfProject | null>(null);
  public readonly logoFile = model<File | null>(null);
  public readonly programId = input('');
  public readonly currentLogoUrl = input('');
  public readonly lockedProject = input<MentorshipLfProject | null>(null);
  public readonly parentProject = input<MentorshipLfProject | null>(null);
  public readonly ciiLookupStatusChange = output<MentorshipCiiLookupStatus>();
  public readonly nameLookupStatusChange = output<MentorshipNameLookupStatus>();
}

@Component({ selector: 'lfx-mentorship-enroll-setup-step', template: '' })
class StubSetupStepComponent {
  public readonly form = input.required<FormGroup>();
  public readonly errors = input<MentorshipEnrollFieldErrors>({});
  public readonly closedTerms = input<MentorshipProgramTerm[]>([]);
}

@Component({ selector: 'lfx-mentorship-enroll-prerequisites-step', template: '' })
class StubPrerequisitesStepComponent {
  public readonly form = input.required<FormGroup>();
  public readonly errors = input<MentorshipEnrollFieldErrors>({});
  public readonly locked = input(false);
  public readonly showTermsAcknowledgement = input(true);
}

const PROJECT = { id: 'proj-gridflow', name: 'GridFlow', slug: 'gridflow' } as unknown as MentorshipLfProject;
const PROGRAM: MentorshipEnrollProgramRef = { id: 'prog-1', slug: 'gridflow-mentorship', status: 'pending' };
const LOGO = new File(['png'], 'logo.png', { type: 'image/png' });

const httpError = (status: number, body: unknown = null): HttpErrorResponse => new HttpErrorResponse({ status, error: body });

describe('EnrollProgramComponent', () => {
  let fixture: ComponentFixture<EnrollProgramComponent>;
  let component: EnrollProgramComponent;
  let toast: Mock;
  let router: Router;
  let confirm: Mock;
  let createProgram: Mock;
  let uploadProgramLogo: Mock;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);

  /** Fills every required field so a spec can isolate a single concern. */
  const fillValidForm = (): void => {
    const defaults = createEmptyMentorshipEnrollForm();
    const prerequisites = defaults.prerequisites.map((p, i) => (i === 0 ? { ...p, required: true } : p));
    component['form'].patchValue({
      name: 'GridFlow Mentorship Program',
      projectId: 'proj-gridflow',
      technologies: ['GO'],
      description: '<p>Build a data pipeline for renewable energy grid analysis.</p>',
      repositoryUrl: 'https://github.com/lfenergy/gridflow',
      logoFileName: 'logo.png',
      skills: ['Go'],
      // A new program starts with no terms, so the admin adds one.
      terms: [
        {
          id: 'term-new-1',
          name: 'Term 1 - 2099',
          startDate: '2099-06-01',
          endDate: '2099-08-01',
          applicationStartDate: '2099-03-01',
          applicationEndDate: '2099-05-01',
        },
      ],
      prerequisites,
      termsAccepted: true,
      isPaid: true,
    });
    component['selectedProject'].set(PROJECT);
    component['logoFile'].set(LOGO);
    fixture.detectChanges();
  };

  /** Sets the wizard directly to the prerequisites step with a valid form. */
  const setPrerequisitesStep = (): void => {
    fillValidForm();
    component['nameLookupStatus'].set('available');
    component['step'].set('prerequisites');
    fixture.detectChanges();
  };

  /** Clicks the real submit button rendered by `ButtonComponent`. */
  const clickSubmit = (): void => {
    const btn = element().querySelector<HTMLButtonElement>('[data-testid="mentorship-enroll-next"] button');
    expect(btn).not.toBeNull();
    btn!.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    toast = vi.fn();
    createProgram = vi.fn(() => of(PROGRAM));
    uploadProgramLogo = vi.fn(() => of({ logoUrl: 'https://cdn.example/logo.png' }));

    TestBed.configureTestingModule({
      imports: [EnrollProgramComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MessageService, useValue: { add: toast } },
        { provide: MentorshipAdminService, useValue: { createProgram, uploadProgramLogo } },
        { provide: ProjectContextService, useValue: { activeContext: signal(null), activeContextUid: signal('') } },
      ],
    });

    await TestBed.overrideComponent(EnrollProgramComponent, {
      remove: {
        imports: [EnrollStepperComponent, EnrollDetailsStepComponent, EnrollSetupStepComponent, EnrollPrerequisitesStepComponent],
      },
      add: {
        imports: [StubStepperComponent, StubDetailsStepComponent, StubSetupStepComponent, StubPrerequisitesStepComponent],
      },
    }).compileComponents();

    fixture = TestBed.createComponent(EnrollProgramComponent);
    component = fixture.componentInstance;

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    confirm = vi.fn((options: Confirmation) => {
      options.accept?.();
      return confirmationService;
    });
    confirmationService.confirm = confirm;

    fixture.detectChanges();
  });

  it('renders the enrollment wizard shell', () => {
    expect(byTestId('mentorship-enroll')).not.toBeNull();
    expect(byTestId('mentorship-enroll-title')?.textContent).toContain('Enroll a Program');
  });

  describe('submit', () => {
    it('creates the program, uploads the logo, toasts and navigates to the admin page', () => {
      setPrerequisitesStep();

      clickSubmit();

      expect(createProgram).toHaveBeenCalledTimes(1);
      expect(createProgram.mock.calls[0][0]).toMatchObject({ name: 'GridFlow Mentorship Program', industry: 'GO', termsAccepted: true, isPaid: true });
      expect(uploadProgramLogo).toHaveBeenCalledWith(PROGRAM.id, LOGO);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: MENTORSHIP_ENROLL_SUBMIT_SUCCESS }));
      expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin']);
    });

    it('shows a busy button and ignores a second click while the create is in flight', () => {
      createProgram.mockReturnValue(NEVER);
      setPrerequisitesStep();

      clickSubmit();
      clickSubmit();

      expect(createProgram).toHaveBeenCalledTimes(1);
      expect(component['submitting']()).toBe(true);
      expect(element().querySelector('[data-testid="mentorship-enroll-next"] button')?.hasAttribute('disabled')).toBe(true);
    });

    it('locks the answers but shows no partial-save banner while the first logo upload runs', () => {
      uploadProgramLogo.mockReturnValue(NEVER);
      setPrerequisitesStep();

      clickSubmit();

      expect(component['submitPhase']()).toBe('uploading-logo');
      expect(component['programSaved']()).toBe(true);
      expect(byTestId('mentorship-enroll-partial-save')).toBeNull();
    });

    it('drops a submit still in flight when the wizard is destroyed', () => {
      const upload = new Subject<{ logoUrl: string }>();
      uploadProgramLogo.mockReturnValue(upload);
      setPrerequisitesStep();
      clickSubmit();

      fixture.destroy();
      upload.next({ logoUrl: 'https://cdn.example/logo.png' });

      expect(upload.observed).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    });

    it('sends the admin back to the details step when the logo or project is missing', () => {
      setPrerequisitesStep();
      component['logoFile'].set(null);

      clickSubmit();

      expect(createProgram).not.toHaveBeenCalled();
      expect(component['step']()).toBe('details');
      expect(element().textContent).toContain(MENTORSHIP_ENROLL_FORM_INCOMPLETE);
    });

    it('shows a project error when the project id never resolved to a project', () => {
      setPrerequisitesStep();
      component['selectedProject'].set(null);

      clickSubmit();

      expect(createProgram).not.toHaveBeenCalled();
      expect(component['step']()).toBe('details');
      expect(component['stepErrors']().projectId).toBe(MENTORSHIP_ENROLL_PROJECT_REQUIRED);
    });

    it('checks the earlier steps again and sends the admin to the first one that no longer passes', () => {
      setPrerequisitesStep();
      const [term] = component['form'].getRawValue().terms;
      component['form'].controls.terms.setValue([{ ...term, applicationStartDate: '2020-01-01', applicationEndDate: '2020-01-02' }]);

      clickSubmit();

      expect(createProgram).not.toHaveBeenCalled();
      expect(component['step']()).toBe('setup');
      expect(component['stepErrors']().terms).toBeTruthy();
    });

    it('locks the answers while the create is pending and unlocks them if it fails', () => {
      const create = new Subject<MentorshipEnrollProgramRef>();
      createProgram.mockReturnValue(create);
      setPrerequisitesStep();
      const prerequisites = (): StubPrerequisitesStepComponent =>
        fixture.debugElement.query(By.directive(StubPrerequisitesStepComponent)).componentInstance as StubPrerequisitesStepComponent;

      clickSubmit();
      expect(component['form'].disabled).toBe(true);
      expect(prerequisites().locked()).toBe(true);

      create.error(httpError(500));
      fixture.detectChanges();
      expect(component['form'].enabled).toBe(true);
      expect(prerequisites().locked()).toBe(false);
    });
  });

  describe('create failures', () => {
    it('maps a 409 to the name field on the details step', () => {
      createProgram.mockReturnValue(throwError(() => httpError(409)));
      setPrerequisitesStep();

      clickSubmit();

      expect(component['step']()).toBe('details');
      expect(component['nameLookupStatus']()).toBe('taken');
      expect(component['stepErrors']().name).toBe(MENTORSHIP_ENROLL_NAME_TAKEN);
      expect(byTestId('mentorship-enroll-submit-error')).toBeNull();
      expect(uploadProgramLogo).not.toHaveBeenCalled();
    });

    it('blocks Next on the details step until the name changes after a 409', () => {
      createProgram.mockReturnValue(throwError(() => httpError(409)));
      setPrerequisitesStep();
      clickSubmit();
      component['nameLookupStatus'].set('available');

      component['onNext']();
      expect(component['step']()).toBe('details');
      expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ severity: 'warn', detail: MENTORSHIP_ENROLL_NAME_TAKEN }));

      component['form'].controls.name.setValue('GridFlow Mentorship Program 2');
      expect(component['nameTakenOnSave']()).toBe(false);
    });

    it.each([400, 0, 500, 502])('shows the generic banner for a %i and never the upstream text', (status) => {
      createProgram.mockReturnValue(throwError(() => httpError(status, { message: 'upstream detail' })));
      setPrerequisitesStep();

      clickSubmit();

      const banner = byTestId('mentorship-enroll-submit-error');
      expect(banner?.textContent).toContain(MENTORSHIP_ENROLL_SUBMIT_FAILED);
      expect(banner?.textContent).not.toContain('upstream detail');
      expect(byTestId('mentorship-enroll-partial-save')).toBeNull();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('shows the generic banner for a plain 403', () => {
      createProgram.mockReturnValue(throwError(() => httpError(403, { message: 'forbidden detail' })));
      setPrerequisitesStep();

      clickSubmit();

      expect(byTestId('mentorship-enroll-submit-error')?.textContent).toContain(MENTORSHIP_ENROLL_SUBMIT_FAILED);
    });

    it('keeps the form editable so the admin can resubmit after a create failure', () => {
      createProgram.mockReturnValueOnce(throwError(() => httpError(500)));
      setPrerequisitesStep();

      clickSubmit();
      expect(component['form'].enabled).toBe(true);

      clickSubmit();
      expect(createProgram).toHaveBeenCalledTimes(2);
      expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin']);
    });

    it('shows the server-authored message for an impersonation read-only 403', () => {
      createProgram.mockReturnValue(
        throwError(() => httpError(403, { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read-only while impersonating.' }))
      );
      setPrerequisitesStep();

      clickSubmit();

      expect(byTestId('mentorship-enroll-submit-error')?.textContent).toContain('Read-only while impersonating.');
    });
  });

  describe('logo failures (partial save)', () => {
    it('keeps the wizard on the last step with the partial-save banner after a logo failure', () => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(502)));
      setPrerequisitesStep();

      clickSubmit();

      expect(byTestId('mentorship-enroll-partial-save')?.textContent).toContain(MENTORSHIP_ENROLL_LOGO_NOT_UPLOADED);
      expect(component['step']()).toBe('prerequisites');
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['form'].disabled).toBe(true);
    });

    it('disables Back once the program is saved', () => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(502)));
      setPrerequisitesStep();

      clickSubmit();

      expect(element().querySelector('[data-testid="mentorship-enroll-back"] button')?.hasAttribute('disabled')).toBe(true);
    });

    it.each([
      [413, MENTORSHIP_ENROLL_LOGO_TOO_LARGE],
      [415, MENTORSHIP_ENROLL_LOGO_TYPE_ERROR],
      [400, MENTORSHIP_ENROLL_LOGO_TYPE_ERROR],
      [503, MENTORSHIP_ENROLL_UPLOADS_UNAVAILABLE],
    ])('maps a logo %i to a field error beside the banner', (status, message) => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(status)));
      setPrerequisitesStep();

      clickSubmit();

      expect(byTestId('mentorship-enroll-partial-save')).not.toBeNull();
      expect(byTestId('mentorship-enroll-partial-save-logo-error')?.textContent).toContain(message);
    });

    it('shows only the banner for any other logo status', () => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(403)));
      setPrerequisitesStep();

      clickSubmit();

      expect(byTestId('mentorship-enroll-partial-save')).not.toBeNull();
      expect(byTestId('mentorship-enroll-partial-save-logo-error')).toBeNull();
    });

    it('retries without creating the program a second time', () => {
      uploadProgramLogo.mockReturnValueOnce(throwError(() => httpError(502)));
      setPrerequisitesStep();
      clickSubmit();

      byTestId('mentorship-enroll-partial-save-retry')?.querySelector('button')?.click();
      fixture.detectChanges();

      expect(createProgram).toHaveBeenCalledTimes(1);
      expect(uploadProgramLogo).toHaveBeenCalledTimes(2);
      expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin']);
    });

    it('uploads a replacement logo picked in the banner on the next retry', () => {
      uploadProgramLogo.mockReturnValueOnce(throwError(() => httpError(415)));
      setPrerequisitesStep();
      clickSubmit();

      const replacement = new File(['jpg'], 'replacement.jpg', { type: 'image/jpeg' });
      const input = byTestId('mentorship-enroll-partial-save-logo-input') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [replacement], configurable: true });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      byTestId('mentorship-enroll-partial-save-retry')?.querySelector('button')?.click();
      fixture.detectChanges();

      expect(uploadProgramLogo).toHaveBeenLastCalledWith(PROGRAM.id, replacement);
    });

    it('rejects a replacement logo of the wrong type without replacing the file', () => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(502)));
      setPrerequisitesStep();
      clickSubmit();

      const bad = new File(['gif'], 'logo.gif', { type: 'image/gif' });
      const input = byTestId('mentorship-enroll-partial-save-logo-input') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [bad], configurable: true });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(byTestId('mentorship-enroll-partial-save-logo-error')?.textContent).toContain(MENTORSHIP_ENROLL_LOGO_TYPE_ERROR);
      expect(component['logoFile']()).toBe(LOGO);
    });
  });

  describe('canLeave', () => {
    it('lets an untouched wizard leave without asking', async () => {
      expect(await component.canLeave()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('asks before leaving with unsaved answers', async () => {
      component['form'].controls.name.setValue('Half typed');

      expect(await component.canLeave()).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('stays when the admin rejects the cancel prompt', async () => {
      confirm.mockImplementation((options: Confirmation) => {
        options.reject?.();
        return undefined;
      });
      component['form'].controls.name.setValue('Half typed');

      expect(await component.canLeave()).toBe(false);
    });

    it('asks with the "Logo missing" prompt after a partial save', async () => {
      uploadProgramLogo.mockReturnValue(throwError(() => httpError(502)));
      setPrerequisitesStep();
      clickSubmit();

      expect(await component.canLeave()).toBe(true);

      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ header: 'Logo missing', message: MENTORSHIP_ENROLL_LEAVE_LOGO_MISSING_CONFIRM, acceptLabel: 'Leave', rejectLabel: 'Stay' })
      );
    });

    it.each([
      ['the create', 'creating'],
      ['the logo upload', 'uploading-logo'],
    ])('holds the admin on the wizard without asking while %s is in flight', async (_label, phase) => {
      if (phase === 'creating') createProgram.mockReturnValue(NEVER);
      else uploadProgramLogo.mockReturnValue(NEVER);
      setPrerequisitesStep();
      clickSubmit();

      expect(component['submitPhase']()).toBe(phase);
      expect(await component.canLeave()).toBe(false);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('does not ask after a complete submit', async () => {
      setPrerequisitesStep();
      clickSubmit();
      confirm.mockClear();

      expect(await component.canLeave()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('cancel and My Programs only navigate; the route guard does the asking', () => {
      component['form'].controls.name.setValue('Half typed');

      component['onCancel']();

      expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin']);
      expect(confirm).not.toHaveBeenCalled();
    });
  });
});

describe('EnrollProgramComponent — edit mode', () => {
  const PROGRAM_ID = 'prog-1';
  const termRow = (id: string, status: 'open' | 'closed', name = id): MentorshipProgramTermRow => ({
    id,
    name,
    status,
    pending: 0,
    declined: 0,
    accepted: 0,
    graduated: 0,
    startDate: '2020-03-01',
    endDate: '2020-05-31',
    applicationStartDate: '2020-01-01',
    applicationEndDate: '2020-02-01',
  });
  /** A term the admin adds in the wizard; its id is local only. */
  const FALL: MentorshipProgramTerm = {
    id: 'term-new-1',
    name: 'Fall',
    startDate: '2099-09-01',
    endDate: '2099-11-01',
    applicationStartDate: '2099-06-01',
    applicationEndDate: '2099-07-01',
  };
  const TEMPLATE: MentorshipEnrollImport = {
    name: 'GridFlow Mentorship Program',
    project: { id: 'proj-gridflow', name: 'GridFlow', slug: 'gridflow', logoUrl: 'https://cdn.example/project.png' },
    description: '<p>Build a data pipeline.</p>',
    repositoryUrl: 'https://github.com/lfenergy/gridflow',
    websiteUrl: '',
    codeOfConductUrl: '',
    ciiProjectId: '',
    technologies: ['GO'],
    skills: ['Go'],
    prerequisites: [{ id: 'imported-0', name: 'Essay', description: 'Why you.', required: true, requireFile: false, custom: true, dueDate: '2020-01-15' }],
    logoUrl: 'https://cdn.example/logo.png',
    acceptMentorRequests: false,
    isPaid: true,
  };

  let fixture: ComponentFixture<EnrollProgramComponent>;
  let component: EnrollProgramComponent;
  let toast: Mock;
  let router: Router;
  let calls: string[];
  let service: Record<string, Mock>;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const clickUpdate = (): void => {
    component['step'].set('prerequisites');
    fixture.detectChanges();
    element().querySelector<HTMLButtonElement>('[data-testid="mentorship-enroll-next"] button')!.click();
    fixture.detectChanges();
  };
  /** A service method that answers `value` and records its name and string arguments, so the order of the writes can be checked. */
  const recorded = <T>(name: string, value: T) =>
    vi.fn((...args: unknown[]) => {
      calls.push([name, ...args.filter((arg) => typeof arg === 'string')].join(' '));
      return of(value);
    });

  /** The route's lens, read when the wizard is created: unset is the Me lens. */
  let routeLens: string | undefined;
  /** Creates the wizard again, e.g. after changing `routeLens`. */
  const createWizard = (): void => {
    fixture = TestBed.createComponent(EnrollProgramComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    routeLens = undefined;
    toast = vi.fn();
    calls = [];
    service = {
      getEnrollTemplate: vi.fn(() => of(TEMPLATE)),
      getProgramTerms: vi.fn(() => of({ data: [termRow('t-a', 'open', 'Spring'), termRow('t-b', 'open'), termRow('t-old', 'closed')], total: 3 })),
      updateProgram: recorded('updateProgram', PROGRAM),
      uploadProgramLogo: vi.fn(() => of({ logoUrl: 'https://cdn.example/new.png' })),
      createProgram: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [EnrollProgramComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({ programId: PROGRAM_ID }),
              get data() {
                return { lens: routeLens };
              },
            },
          },
        },
        { provide: MessageService, useValue: { add: toast } },
        { provide: MentorshipAdminService, useValue: service },
        {
          provide: ProjectContextService,
          // A lens wizard waits for its lens project, so a Projects lens edit has one resolved; the Me lens has none.
          useValue: {
            activeContext: () => (routeLens ? { uid: 'proj-gridflow', name: 'GridFlow', slug: 'gridflow' } : null),
            activeContextUid: () => (routeLens ? 'proj-gridflow' : ''),
          },
        },
      ],
    });

    await TestBed.overrideComponent(EnrollProgramComponent, {
      remove: {
        imports: [EnrollStepperComponent, EnrollDetailsStepComponent, EnrollSetupStepComponent, EnrollPrerequisitesStepComponent],
      },
      add: {
        imports: [StubStepperComponent, StubDetailsStepComponent, StubSetupStepComponent, StubPrerequisitesStepComponent],
      },
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    createWizard();
  });

  it('goes back to the Project lens’s program page after an update opened from the Project lens', () => {
    routeLens = 'project';
    createWizard();

    clickUpdate();

    expect(router.navigate).toHaveBeenCalledWith(['/project/mentorship', PROGRAM_ID], { queryParams: { project: 'gridflow' } });
  });

  it('fills the form from the program and shows the edit title, the Update button and the closed terms', () => {
    expect(service['getEnrollTemplate']).toHaveBeenCalledWith(PROGRAM_ID);
    expect(byTestId('mentorship-enroll-title')?.textContent).toContain('Edit program');
    expect(component['form'].controls.name.value).toBe('GridFlow Mentorship Program');
    expect(component['form'].controls.terms.value.map((term) => term.id)).toEqual(['t-a', 't-b']);
    expect(component['closedTerms']().map((term) => term.id)).toEqual(['t-old']);
    expect(component['selectedProject']()).toEqual(TEMPLATE.project);
    expect(component['form'].controls.logoPreviewUrl.value).toBe(TEMPLATE.logoUrl);
    expect(component['form'].controls.isPaid.value).toBe(true);

    component['step'].set('prerequisites');
    fixture.detectChanges();
    expect(byTestId('mentorship-enroll-next')?.textContent).toContain('Update');
  });

  it('saves the program and its open terms in one PATCH, with no term-route write or logo upload, and goes back to the program', () => {
    const [spring] = component['form'].controls.terms.value;
    component['form'].controls.terms.setValue([{ ...spring, name: 'Spring renamed' }, FALL]);

    clickUpdate();

    expect(calls).toEqual([`updateProgram ${PROGRAM_ID}`]);
    expect(service['updateProgram'].mock.calls[0][1].isPaid).toBe(true);
    expect(service['updateProgram'].mock.calls[0][1].terms).toEqual([
      {
        id: 't-a',
        name: 'Spring renamed',
        startDate: '2020-03-01',
        endDate: '2020-05-31',
        applicationStartDate: '2020-01-01',
        applicationEndDate: '2020-02-01',
      },
      { name: 'Fall', startDate: '2099-09-01', endDate: '2099-11-30', applicationStartDate: '2099-06-01', applicationEndDate: '2099-07-01' },
    ]);
    expect(service['createProgram']).not.toHaveBeenCalled();
    expect(service['uploadProgramLogo']).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: MENTORSHIP_ENROLL_UPDATE_SUCCESS }));
    expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin', PROGRAM_ID]);
  });

  it("keeps the program's stored project, logo included, when the picker swapped in its own row for the same project", () => {
    component['selectedProject'].set({ id: 'proj-gridflow', name: 'GridFlow', slug: 'gridflow' });

    clickUpdate();

    expect(service['updateProgram'].mock.calls[0][1]).toMatchObject({ projectId: 'proj-gridflow', projectLogoUrl: 'https://cdn.example/project.png' });
  });

  it('sends the picked project when the admin moves the program to another one', () => {
    component['selectedProject'].set({ id: 'proj-other', name: 'Other', slug: 'other' });

    clickUpdate();

    const body = service['updateProgram'].mock.calls[0][1];
    expect(body).toMatchObject({ projectId: 'proj-other', projectSlug: 'other', projectName: 'Other' });
    expect(body).not.toHaveProperty('projectLogoUrl');
  });

  it('does not ask to discard saved answers when only the logo upload failed', async () => {
    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirm = vi.fn((options: Confirmation) => {
      options.accept?.();
      return confirmationService;
    });
    confirmationService.confirm = confirm;
    component['form'].controls.name.setValue('Renamed Program');
    component['logoFile'].set(LOGO);
    service['uploadProgramLogo'].mockReturnValueOnce(throwError(() => httpError(500)));

    clickUpdate();
    component['logoFile'].set(null);

    expect(await component.canLeave()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('uploads a newly picked logo after the update, with no 403 back-off', () => {
    component['logoFile'].set(LOGO);

    clickUpdate();

    expect(service['uploadProgramLogo']).toHaveBeenCalledWith(PROGRAM_ID, LOGO, false);
  });

  it('sends the admin back to the name field when another program has the name', () => {
    service['updateProgram'].mockReturnValueOnce(throwError(() => httpError(409, { code: MENTORSHIP_PROGRAM_NAME_TAKEN_ERROR_CODE })));

    clickUpdate();

    expect(component['step']()).toBe('details');
    expect(component['stepErrors']()).toMatchObject({ name: MENTORSHIP_ENROLL_NAME_TAKEN });
    expect(component['form'].enabled).toBe(true);
  });

  it('does not create a term twice when an update may have been saved although its answer was lost', () => {
    component['form'].controls.terms.setValue([...component['form'].controls.terms.value, FALL]);
    service['updateProgram'].mockReturnValueOnce(throwError(() => httpError(0)));

    clickUpdate();

    const saved = {
      ...termRow('t-fall', 'open', 'Fall'),
      startDate: '2099-09-01',
      endDate: '2099-11-30',
      applicationStartDate: '2099-06-01',
      applicationEndDate: '2099-07-01',
    };
    service['getProgramTerms'].mockReturnValueOnce(of({ data: [termRow('t-a', 'open', 'Spring'), termRow('t-b', 'open'), saved], total: 3 }));
    calls = [];
    clickUpdate();

    expect(calls).toEqual([`updateProgram ${PROGRAM_ID}`]);
    expect(service['updateProgram'].mock.calls[1][1].terms.map((term: { id?: string }) => term.id)).toEqual(['t-a', 't-b', 't-fall']);
    expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin', PROGRAM_ID]);
  });

  it('puts the removed terms back and says why when upstream refuses to delete a term with applications', () => {
    service['updateProgram'].mockReturnValueOnce(throwError(() => httpError(409, { code: 'CONFLICT' })));
    component['form'].controls.terms.setValue(component['form'].controls.terms.value.filter((term) => term.id !== 't-b'));

    clickUpdate();

    expect(byTestId('mentorship-enroll-submit-error')?.textContent).toContain(MENTORSHIP_ENROLL_TERM_DELETE_CONFLICT);
    expect(component['form'].controls.terms.value.map((term) => term.id)).toEqual(['t-a', 't-b']);
    expect(component['form'].enabled).toBe(true);
    expect(component['step']()).toBe('prerequisites');
  });

  it('shows Retry when the program cannot be read, and reads it again', () => {
    service['getEnrollTemplate'].mockReturnValueOnce(throwError(() => httpError(500)));
    component['onRetryLoad']();
    fixture.detectChanges();

    expect(byTestId('mentorship-enroll-load-error')).not.toBeNull();

    component['onRetryLoad']();
    fixture.detectChanges();

    expect(byTestId('mentorship-enroll-load-error')).toBeNull();
    expect(component['editLoad']()).toBe('ready');
  });

  it('cancel goes back to the program, and leaving asks only after a change', async () => {
    expect(await component.canLeave()).toBe(true);

    component['onCancel']();
    expect(router.navigate).toHaveBeenCalledWith(['/mentorship/admin', PROGRAM_ID]);

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirm = vi.fn((options: Confirmation) => {
      options.accept?.();
      return confirmationService;
    });
    confirmationService.confirm = confirm;
    component['form'].controls.name.setValue('Renamed Program');

    expect(await component.canLeave()).toBe(true);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ header: 'Discard changes' }));
  });
});

describe('EnrollProgramComponent — from a lens (lfx-mentorship#398)', () => {
  const PROJECT_UID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const LENS_PROJECT: MentorshipLfProject = { id: PROJECT_UID, name: 'GridFlow', slug: 'gridflow', logoUrl: 'https://cdn.example/gridflow.png' };

  let fixture: ComponentFixture<EnrollProgramComponent>;
  let component: EnrollProgramComponent;
  let router: Router;
  /** The lens context; `null` while it is still resolving. */
  let activeContext: ReturnType<typeof signal<{ uid: string; name: string; slug: string; logoUrl: string } | null>>;

  const detailsStep = (): StubDetailsStepComponent => fixture.debugElement.query(By.directive(StubDetailsStepComponent))?.componentInstance;

  const create = async (lens: 'project' | 'foundation', resolved = true): Promise<void> => {
    activeContext = signal(resolved ? { uid: PROJECT_UID, name: 'GridFlow', slug: 'gridflow', logoUrl: 'https://cdn.example/gridflow.png' } : null);
    TestBed.configureTestingModule({
      imports: [EnrollProgramComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}), data: { lens } } } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: MentorshipAdminService, useValue: { createProgram: vi.fn(), uploadProgramLogo: vi.fn() } },
        {
          provide: ProjectContextService,
          useValue: { activeContext: () => activeContext(), activeContextUid: () => activeContext()?.uid ?? '' },
        },
      ],
    });

    await TestBed.overrideComponent(EnrollProgramComponent, {
      remove: {
        imports: [EnrollStepperComponent, EnrollDetailsStepComponent, EnrollSetupStepComponent, EnrollPrerequisitesStepComponent],
      },
      add: {
        imports: [StubStepperComponent, StubDetailsStepComponent, StubSetupStepComponent, StubPrerequisitesStepComponent],
      },
    }).compileComponents();

    fixture = TestBed.createComponent(EnrollProgramComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
  };

  it('enrolls for the Projects lens’s project only, picked up front, and goes back to its Mentorship Programs', async () => {
    await create('project');

    expect(component['form'].controls.projectId.value).toBe(PROJECT_UID);
    expect(component['selectedProject']()).toEqual(LENS_PROJECT);
    expect(detailsStep().lockedProject()).toEqual(LENS_PROJECT);
    expect(detailsStep().parentProject()).toBeNull();
    expect(component['backToLabel']).toBe('Mentorship Programs');

    // The preset project is not an unsaved answer, so leaving the untouched form does not ask.
    expect(await component.canLeave()).toBe(true);
    component['onCancel']();
    expect(router.navigate).toHaveBeenCalledWith(['/project/mentorship'], { queryParams: { project: 'gridflow' } });
  });

  it('offers the Foundation lens’s foundation and its sub-projects, with nothing picked up front', async () => {
    await create('foundation');

    expect(component['form'].controls.projectId.value).toBe('');
    expect(detailsStep().lockedProject()).toBeNull();
    expect(detailsStep().parentProject()).toEqual(LENS_PROJECT);

    component['onCancel']();
    expect(router.navigate).toHaveBeenCalledWith(['/foundation/mentorship'], { queryParams: { project: 'gridflow' } });
  });

  it('waits for the lens’s project before it shows the form, so the picker never lists every project', async () => {
    await create('project', false);

    expect(fixture.nativeElement.querySelector('[data-testid="mentorship-enroll-loading"]')).not.toBeNull();
    expect(detailsStep()).toBeUndefined();

    activeContext.set({ uid: PROJECT_UID, name: 'GridFlow', slug: 'gridflow', logoUrl: 'https://cdn.example/gridflow.png' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(detailsStep().lockedProject()).toEqual(LENS_PROJECT);
    expect(component['form'].controls.projectId.value).toBe(PROJECT_UID);
  });

  /** A lens switch kept in place: the admin stayed at the discard prompt, so the context changed under the open wizard. */
  const switchLensTo = async (uid: string, slug: string): Promise<void> => {
    activeContext.set({ uid, name: 'Other', slug, logoUrl: '' });
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('follows a Projects lens switch, so the program is never enrolled under the previous project', async () => {
    await create('project');

    await switchLensTo('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other');

    expect(component['form'].controls.projectId.value).toBe('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47');
    expect(component['selectedProject']()?.id).toBe('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47');
    expect(await component.canLeave()).toBe(true);
    component['onCancel']();
    expect(router.navigate).toHaveBeenCalledWith(['/project/mentorship'], { queryParams: { project: 'other' } });
  });

  it('clears a pick made under the previous foundation after a Foundation lens switch', async () => {
    await create('foundation');
    component['form'].controls.projectId.setValue('sub-project-uid');
    component['selectedProject'].set({ id: 'sub-project-uid', name: 'Sub', slug: 'sub' });

    await switchLensTo('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other-foundation');

    expect(component['form'].controls.projectId.value).toBe('');
    expect(component['selectedProject']()).toBeNull();
  });

  /** The program was created but its logo upload failed: the answers are locked and Retry uploads the logo only. */
  const partialSave = (): void => {
    component['createdProgram'].set(PROGRAM);
    component['logoUploadFailed'].set(true);
    component['submitPhase'].set('failed');
    component['form'].disable({ emitEvent: false });
  };

  it('keeps the Foundation lens enrollment’s project after a partial save, so Retry still has it', async () => {
    await create('foundation');
    const subProject = { id: 'sub-project-uid', name: 'Sub', slug: 'sub' };
    component['form'].controls.projectId.setValue(subProject.id);
    component['selectedProject'].set(subProject);
    partialSave();

    await switchLensTo('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other-foundation');

    expect(component['form'].controls.projectId.value).toBe(subProject.id);
    expect(component['selectedProject']()).toEqual(subProject);
  });

  it('keeps the Projects lens enrollment’s project after a partial save, not the project switched to', async () => {
    await create('project');
    partialSave();

    await switchLensTo('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other');

    expect(component['form'].controls.projectId.value).toBe(PROJECT_UID);
    expect(component['selectedProject']()).toEqual(LENS_PROJECT);
  });

  /** A lens switch while the create request is out, then that create fails: the answers unlock with no program saved. */
  const switchDuringFailedCreate = async (uid: string, slug: string): Promise<void> => {
    component['submitPhase'].set('creating');
    await switchLensTo(uid, slug);
    component['submitPhase'].set('failed');
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('applies a Projects lens switch made during a create once that create fails', async () => {
    await create('project');

    await switchDuringFailedCreate('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other');

    expect(component['form'].controls.projectId.value).toBe('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47');
    expect(component['selectedProject']()?.id).toBe('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47');
  });

  it('clears a Foundation lens pick after a switch made during a create that fails', async () => {
    await create('foundation');
    component['form'].controls.projectId.setValue('sub-project-uid');
    component['selectedProject'].set({ id: 'sub-project-uid', name: 'Sub', slug: 'sub' });

    await switchDuringFailedCreate('0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47', 'other-foundation');

    expect(component['form'].controls.projectId.value).toBe('');
    expect(component['selectedProject']()).toBeNull();
  });
});
