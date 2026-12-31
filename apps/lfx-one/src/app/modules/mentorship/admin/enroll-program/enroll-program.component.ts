// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { ButtonComponent } from '@components/button/button.component';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import {
  createEmptyMentorshipEnrollForm,
  MENTORSHIP_ADMIN_MANAGEMENT_MAX_LIMIT,
  MENTORSHIP_ADMIN_TERMS_MAX_PAGES,
  MENTORSHIP_CII_CHECKING,
  MENTORSHIP_CII_INVALID_ID,
  MENTORSHIP_CII_UNAVAILABLE,
  MENTORSHIP_ENROLL_CANCEL_CONFIRM,
  MENTORSHIP_ENROLL_EDIT_INTRO,
  MENTORSHIP_ENROLL_EDIT_LOAD_FAILED,
  MENTORSHIP_ENROLL_EDIT_LOGO_NOT_UPLOADED,
  MENTORSHIP_ENROLL_EDIT_TITLE,
  MENTORSHIP_ENROLL_FORM_INCOMPLETE,
  MENTORSHIP_ENROLL_LEAVE_LOGO_MISSING_CONFIRM,
  MENTORSHIP_ENROLL_LOGO_ACCEPT,
  MENTORSHIP_ENROLL_LOGO_FAILURE_FIELD_ERRORS,
  MENTORSHIP_ENROLL_LOGO_NOT_UPLOADED,
  MENTORSHIP_ENROLL_NAME_CHECKING,
  MENTORSHIP_ENROLL_NAME_MAX,
  MENTORSHIP_ENROLL_NAME_MIN,
  MENTORSHIP_ENROLL_NAME_TAKEN,
  MENTORSHIP_ENROLL_NAME_UNAVAILABLE,
  MENTORSHIP_ENROLL_PROJECT_REQUIRED,
  MENTORSHIP_ENROLL_RETRY_LABEL,
  MENTORSHIP_ENROLL_STEP_LABELS,
  MENTORSHIP_ENROLL_STEPS_ORDER,
  MENTORSHIP_ENROLL_SUBMIT_FAILED,
  MENTORSHIP_ENROLL_SUBMIT_SUCCESS,
  MENTORSHIP_ENROLL_TERM_DELETE_CONFLICT,
  MENTORSHIP_ENROLL_UPDATE_FAILED,
  MENTORSHIP_ENROLL_UPDATE_LABEL,
  MENTORSHIP_ENROLL_UPDATE_SUCCESS,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_PROGRAM_NAME_TAKEN_ERROR_CODE,
  MENTORSHIP_PROJECT_PROGRAMS_TITLE,
} from '@lfx-one/shared/constants';
import {
  Lens,
  MentorshipCiiLookupStatus,
  MentorshipEnrollEditBaseline,
  MentorshipEnrollFieldErrors,
  MentorshipEnrollForm,
  MentorshipEnrollImport,
  MentorshipEnrollProgramRef,
  MentorshipEnrollSavedTerm,
  MentorshipEnrollStep,
  MentorshipEnrollSubmitFailure,
  MentorshipEnrollSubmitPhase,
  MentorshipLfProject,
  MentorshipNameLookupStatus,
  MentorshipPrerequisite,
  MentorshipProgramTerm,
  MentorshipProgramTermRow,
} from '@lfx-one/shared/interfaces';
import {
  formFromMentorshipEnrollEdit,
  getMentorshipAdminBasePath,
  getMentorshipEnrollLogoError,
  getMentorshipLensQueryParams,
  getMentorshipEnrollStepErrors,
  isSameMentorshipTerm,
  isMentorshipTermsAccepted,
  toMentorshipEnrollCreateRequest,
  toMentorshipEnrollSavedTerm,
  toMentorshipEnrollTerm,
  toMentorshipEnrollUpdateRequest,
} from '@lfx-one/shared/utils';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { ProjectContextService } from '@services/project-context.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { concatMap, defer, distinctUntilChanged, EMPTY, expand, filter, forkJoin, map, Observable, of, reduce, startWith, tap } from 'rxjs';

import { EnrollDetailsStepComponent } from './components/enroll-details-step/enroll-details-step.component';
import { EnrollPrerequisitesStepComponent } from './components/enroll-prerequisites-step/enroll-prerequisites-step.component';
import { EnrollSetupStepComponent } from './components/enroll-setup-step/enroll-setup-step.component';
import { EnrollStepperComponent } from './components/enroll-stepper/enroll-stepper.component';

/**
 * Three-step program enrollment wizard. Ported from menv3 `admin-enroll-tab`
 * and structured like crowdfunding's settings form: one parent FormGroup,
 * step children that bind fields, step validation from `@lfx-one/shared/utils`.
 *
 * With `?programId=` it edits that program instead: the form is filled from the program, Import and the terms acceptance are
 * left out, the logo is optional, and Update saves the program fields, then the term changes, then a newly picked logo.
 */
@Component({
  selector: 'lfx-mentorship-enroll-program',
  imports: [
    ButtonComponent,
    ConfirmDialogModule,
    RouteLoadingComponent,
    EnrollStepperComponent,
    EnrollDetailsStepComponent,
    EnrollSetupStepComponent,
    EnrollPrerequisitesStepComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './enroll-program.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollProgramComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly form = new FormGroup({
    importProgramId: new FormControl('', { nonNullable: true }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(MENTORSHIP_ENROLL_NAME_MIN), Validators.maxLength(MENTORSHIP_ENROLL_NAME_MAX)],
    }),
    projectId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    technologies: new FormControl<string[]>([], { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    repositoryUrl: new FormControl('', { nonNullable: true }),
    websiteUrl: new FormControl('', { nonNullable: true }),
    ciiProjectId: new FormControl('', { nonNullable: true }),
    codeOfConductUrl: new FormControl('', { nonNullable: true }),
    logoFileName: new FormControl('', { nonNullable: true }),
    logoPreviewUrl: new FormControl('', { nonNullable: true }),
    skills: new FormControl<string[]>([], { nonNullable: true }),
    terms: new FormControl<MentorshipProgramTerm[]>(createEmptyMentorshipEnrollForm().terms, { nonNullable: true }),
    prerequisites: new FormControl<MentorshipPrerequisite[]>(createEmptyMentorshipEnrollForm().prerequisites, { nonNullable: true }),
    termsAccepted: new FormControl(false, { nonNullable: true }),
    acceptMentorRequests: new FormControl(false, { nonNullable: true }),
    isPaid: new FormControl<boolean | null>(null),
  });

  /** What an untouched form reads as, the loaded program's answers in an edit; Cancel only asks when the answers differ from it. */
  private initialValue = JSON.stringify(this.form.getRawValue());
  /** The open terms upstream holds for the edited program, as last read, by id. Update sends their ids, so upstream changes them in place. */
  private savedTerms = new Map<string, MentorshipEnrollSavedTerm>();
  /** The logo file an edit last uploaded. The answers unlock after a failed Update, so the admin may pick another file. */
  private uploadedLogo: File | null = null;
  /**
   * An update was saved, or may have been (no answer, or a 5xx), so terms the admin added may now exist upstream with ids the
   * wizard does not have. The next Update reads the terms first, so it does not create them twice.
   */
  private termsOutOfSync = false;
  /**
   * The edited program's project as upstream holds it. The picker can swap in its own row for the same project, which may lack the
   * logo, so Update sends this one while the project is unchanged and never clears the stored project logo.
   */
  private loadedProject: MentorshipLfProject | null = null;

  /** The lens the wizard was opened from (lfx-mentorship#398): it goes back there and decides which projects the picker offers. */
  private readonly lens = this.route.snapshot.data['lens'] as Lens | undefined;
  private readonly basePath = getMentorshipAdminBasePath(this.lens);
  /** The lens's project or foundation as the picker shows it, `null` until the lens resolves it. */
  private readonly lensProject = computed<MentorshipLfProject | null>(() => {
    const context = this.projectContextService.activeContext();
    if (!context?.uid) return null;
    return { id: context.uid, name: context.name, slug: context.slug, ...(context.logoUrl ? { logoUrl: context.logoUrl } : {}) };
  });
  /** The Project lens's project: the program can only be for it. `null` elsewhere. */
  protected readonly lockedProject = computed(() => (this.lens === 'project' ? this.lensProject() : null));
  /** The Foundation lens's foundation: the program can be for it or one of its direct sub-projects. `null` elsewhere. */
  protected readonly parentProject = computed(() => (this.lens === 'foundation' ? this.lensProject() : null));
  /**
   * A lens wizard waits for the lens's project or foundation before it shows the form, so the picker never lists every
   * project while the lens context is still resolving (a hard refresh, a deep link).
   */
  protected readonly lensContextPending = computed(() => (this.lens === 'project' || this.lens === 'foundation') && !this.lensProject());
  /** The program being edited, `''` when enrolling a new one. */
  protected readonly editProgramId = this.route.snapshot.queryParamMap.get('programId')?.trim() ?? '';
  protected readonly editing = this.editProgramId !== '';
  protected readonly title = this.editing ? MENTORSHIP_ENROLL_EDIT_TITLE : 'Enroll a Program';
  protected readonly intro = this.editing ? MENTORSHIP_ENROLL_EDIT_INTRO : 'The LFX team reviews every enrollment before it opens for applications.';
  protected readonly backToLabel = this.editing ? 'Back to Program' : this.createBackLabel();
  protected readonly editLoad = signal<'loading' | 'ready' | 'failed'>(this.editing ? 'loading' : 'ready');
  protected readonly editLoadFailed = MENTORSHIP_ENROLL_EDIT_LOAD_FAILED;
  /** The edited program as it was loaded; validation keeps the dates it already had valid. */
  protected readonly editBaseline = signal<MentorshipEnrollEditBaseline | undefined>(undefined);
  protected readonly closedTerms = signal<MentorshipProgramTerm[]>([]);
  protected readonly currentLogoUrl = signal('');

  protected readonly step = signal<MentorshipEnrollStep>('details');
  protected readonly showErrors = signal(false);
  protected readonly formIncompleteShown = signal(false);
  // The details step is destroyed when the admin moves on, so the wizard keeps the picked project and logo.
  protected readonly selectedProject = signal<MentorshipLfProject | null>(null);
  protected readonly logoFile = signal<File | null>(null);
  protected readonly logoFieldError = signal('');
  protected readonly nameTakenOnSave = signal(false);
  protected readonly submitPhase = signal<MentorshipEnrollSubmitPhase>('idle');
  protected readonly createdProgram = signal<MentorshipEnrollProgramRef | null>(null);
  protected readonly logoUploaded = signal(false);
  protected readonly logoUploadFailed = signal(false);
  protected readonly submitFailure = signal<MentorshipEnrollSubmitFailure | null>(null);
  protected readonly submitting = computed(() => {
    const phase = this.submitPhase();
    return phase === 'creating' || phase === 'updating' || phase === 'uploading-logo';
  });
  /** Once the program is saved, its answers can no longer change. */
  protected readonly programSaved = computed(() => this.createdProgram() !== null);
  /** The program is saved but a logo upload failed: the banner offers Retry and a replacement logo. */
  protected readonly partialSave = computed(() => this.logoUploadFailed() && this.submitPhase() !== 'done');
  protected readonly logoAccept = MENTORSHIP_ENROLL_LOGO_ACCEPT;
  protected readonly retryLabel = MENTORSHIP_ENROLL_RETRY_LABEL;
  protected readonly logoNotUploaded = MENTORSHIP_ENROLL_LOGO_NOT_UPLOADED;
  protected readonly ciiLookupStatus = signal<MentorshipCiiLookupStatus>('idle');
  protected readonly nameLookupStatus = signal<MentorshipNameLookupStatus>('idle');
  protected readonly formIncomplete = MENTORSHIP_ENROLL_FORM_INCOMPLETE;

  private readonly formSnapshot = toSignal(
    this.form.valueChanges.pipe(
      startWith(this.form.getRawValue()),
      map(() => this.form.getRawValue()),
      tap(() => {
        const name = this.form.controls.name.value;
        if (name.length > MENTORSHIP_ENROLL_NAME_MAX) {
          this.form.controls.name.setValue(name.slice(0, MENTORSHIP_ENROLL_NAME_MAX), { emitEvent: false });
        }
      })
    ),
    { initialValue: this.form.getRawValue() }
  );

  protected readonly stepErrors = computed(() => {
    if (!this.showErrors()) return {};
    this.formSnapshot();
    const errors = this.stepErrorsFor(this.step());
    if (this.step() === 'details' && this.nameTakenOnSave()) return { ...errors, name: MENTORSHIP_ENROLL_NAME_TAKEN };
    return errors;
  });

  protected readonly hasStepErrors = computed(() => Object.keys(this.stepErrors()).length > 0);

  protected readonly backLabel = computed(() => {
    const current = this.step();
    if (current === 'setup') return `Back: ${MENTORSHIP_ENROLL_STEP_LABELS.details}`;
    if (current === 'prerequisites') return `Back: ${MENTORSHIP_ENROLL_STEP_LABELS.setup}`;
    return 'Cancel';
  });

  protected readonly nextLabel = computed(() => {
    const current = this.step();
    if (current === 'details') return `Next: ${MENTORSHIP_ENROLL_STEP_LABELS.setup}`;
    if (current === 'setup') return `Next: ${MENTORSHIP_ENROLL_STEP_LABELS.prerequisites}`;
    return this.editing ? MENTORSHIP_ENROLL_UPDATE_LABEL : 'Submit';
  });

  public constructor() {
    this.form.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.nameTakenOnSave.set(false));
    this.destroyRef.onDestroy(() => this.revokeLogoPreview());
    if (this.editing) this.loadProgram();
    else this.followLensProject();
  }

  /** Route guard hook: asks before the admin leaves with unsaved answers, or after a save that is missing its logo. */
  public canLeave(): boolean | Promise<boolean> {
    if (this.submitPhase() === 'done') return true;
    // A save in flight decides which prompt is true, so the admin waits for it.
    if (this.submitting()) return false;
    if (this.editing) {
      return this.hasUnsavedAnswers() ? this.askToLeave('Discard changes', MENTORSHIP_ENROLL_CANCEL_CONFIRM, 'Yes, discard') : true;
    }
    if (this.createdProgram() && !this.logoUploaded()) {
      return this.askToLeave('Logo missing', MENTORSHIP_ENROLL_LEAVE_LOGO_MISSING_CONFIRM, 'Leave');
    }
    if (!this.hasUnsavedAnswers()) return true;
    return this.askToLeave('Cancel enrollment', MENTORSHIP_ENROLL_CANCEL_CONFIRM, 'Yes, cancel');
  }

  protected onBack(): void {
    this.formIncompleteShown.set(false);
    const current = this.step();
    if (current === 'details') {
      this.onCancel();
      return;
    }
    this.showErrors.set(false);
    const index = MENTORSHIP_ENROLL_STEPS_ORDER.indexOf(current);
    this.step.set(MENTORSHIP_ENROLL_STEPS_ORDER[index - 1] ?? 'details');
    this.scrollToTop();
  }

  protected onNext(): void {
    this.formIncompleteShown.set(false);
    const current = this.step();
    const errors = this.stepErrorsFor(current);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      this.showErrors.set(true);
      this.messageService.add({ severity: 'warn', summary: 'Check this step', detail: firstError, life: 4000 });
      return;
    }

    const programName = this.form.controls.name.value.trim();
    const nameUnavailable = this.nameLookupStatus() !== 'available' || this.nameTakenOnSave();
    if (current === 'details' && programName.length >= MENTORSHIP_ENROLL_NAME_MIN && nameUnavailable) {
      this.showErrors.set(true);
      const detail = this.nameTakenOnSave() ? MENTORSHIP_ENROLL_NAME_TAKEN : this.nameLookupMessage(this.nameLookupStatus());
      this.messageService.add({ severity: 'warn', summary: 'Check this step', detail, life: 4000 });
      return;
    }

    const ciiId = this.form.controls.ciiProjectId.value.trim();
    if (current === 'details' && ciiId && this.ciiLookupStatus() !== 'valid') {
      this.showErrors.set(true);
      this.messageService.add({ severity: 'warn', summary: 'Check this step', detail: this.ciiLookupMessage(this.ciiLookupStatus()), life: 4000 });
      return;
    }

    if (current === 'prerequisites') {
      this.submitEnrollment();
      return;
    }

    this.showErrors.set(false);
    const index = MENTORSHIP_ENROLL_STEPS_ORDER.indexOf(current);
    const next = MENTORSHIP_ENROLL_STEPS_ORDER[index + 1];
    if (next) this.step.set(next);
    this.scrollToTop();
  }

  protected onCiiLookupStatusChange(status: MentorshipCiiLookupStatus): void {
    if (status === 'idle' && this.form.controls.ciiProjectId.value.trim()) {
      return;
    }
    this.ciiLookupStatus.set(status);
  }

  protected onNameLookupStatusChange(status: MentorshipNameLookupStatus): void {
    if (status === 'idle' && this.form.controls.name.value.trim().length >= MENTORSHIP_ENROLL_NAME_MIN) {
      return;
    }
    this.nameLookupStatus.set(status);
  }

  /** Navigates away and lets the route guard ask; Cancel and the back link share this. An edit goes back to its program. */
  protected onCancel(): void {
    this.navigateInLens(this.editing ? [this.basePath, this.editProgramId] : [this.basePath]);
  }

  /** Reads the edited program again after a failed load. */
  protected onRetryLoad(): void {
    this.loadProgram();
  }

  /** Picks a replacement logo from the partial-save banner; the next Retry uploads it. */
  protected onReplaceLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const fileError = getMentorshipEnrollLogoError(file);
    if (fileError) {
      this.logoFieldError.set(fileError);
      input.value = '';
      return;
    }
    this.logoFieldError.set('');
    this.logoFile.set(file);
    this.logoUploaded.set(false);
  }

  /** Create, then upload the logo. A retry skips whichever step already succeeded. */
  protected submitEnrollment(): void {
    if (this.submitting()) return;
    const project = this.selectedProject();
    const invalidStep = this.invalidSubmitStep();
    if (invalidStep || !project) {
      this.formIncompleteShown.set(true);
      this.showErrors.set(true);
      this.step.set(invalidStep ?? 'details');
      this.scrollToTop();
      return;
    }

    this.submitFailure.set(null);
    this.logoFieldError.set('');
    if (this.editing) {
      this.submitUpdate(project);
      return;
    }
    defer(() => {
      const existing = this.createdProgram();
      if (existing) return of(existing);
      this.submitPhase.set('creating');
      const request = toMentorshipEnrollCreateRequest(this.form.getRawValue(), project);
      // What is sent must stay what is shown, so the answers lock now and unlock only if the create fails.
      this.form.disable({ emitEvent: false });
      return this.mentorshipAdminService.createProgram(request).pipe(tap((program) => this.createdProgram.set(program)));
    })
      .pipe(
        concatMap((program) =>
          defer(() => {
            const logo = this.logoFile();
            if (this.logoUploaded() || !logo) return of(program);
            this.submitPhase.set('uploading-logo');
            return this.mentorshipAdminService.uploadProgramLogo(program.id, logo).pipe(tap(() => this.logoUploaded.set(true)));
          })
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => this.finishSubmit(),
        error: (error: unknown) => this.failSubmit(error),
      });
  }

  /** Saves the program fields and open terms in one call, then a newly picked logo. A retry runs it again. */
  private submitUpdate(project: MentorshipLfProject): void {
    const programId = this.editProgramId;
    this.submitPhase.set('updating');
    // What is sent must stay what is shown, so the answers lock until the save ends.
    this.form.disable({ emitEvent: false });
    this.syncSavedTerms(programId)
      .pipe(
        concatMap(() => {
          const sentProject = this.loadedProject?.id === project.id ? this.loadedProject : project;
          return this.mentorshipAdminService.updateProgram(programId, toMentorshipEnrollUpdateRequest(this.form.getRawValue(), sentProject, this.savedTerms));
        }),
        tap(() => {
          this.termsOutOfSync = true;
          // The answers are saved now, so leaving after a failed logo upload only asks about the logo.
          this.initialValue = JSON.stringify(this.form.getRawValue());
        }),
        concatMap(() => {
          const logo = this.logoFile();
          if (!logo || logo === this.uploadedLogo) return of(null);
          this.submitPhase.set('uploading-logo');
          // The program already exists, so a 403 is a real refusal, not a permission grant still on its way.
          return this.mentorshipAdminService.uploadProgramLogo(programId, logo, false).pipe(tap(() => (this.uploadedLogo = logo)));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => this.finishUpdate(),
        error: (error: unknown) => this.failUpdate(error),
      });
  }

  /**
   * After an update that was saved, or may have been, reads the program's open terms again. Each term the admin added takes the id of
   * an open term upstream now holds with the same name and dates, which the wizard did not have, so a retry changes it rather than
   * creating it twice.
   */
  private syncSavedTerms(programId: string): Observable<unknown> {
    if (!this.termsOutOfSync) return of(null);
    return this.readAllTerms(programId).pipe(
      tap((rows) => {
        this.termsOutOfSync = false;
        this.savedTerms = this.toSavedTerms(rows);
        const formIds = new Set(this.form.controls.terms.value.map((term) => term.id));
        const unclaimed = [...this.savedTerms.values()].map((saved) => saved.term).filter((term) => !formIds.has(term.id));
        const terms = this.form.controls.terms.value.map((term) => {
          if (this.savedTerms.has(term.id)) return term;
          const index = unclaimed.findIndex((row) => isSameMentorshipTerm(row, term));
          return index === -1 ? term : { ...term, id: unclaimed.splice(index, 1)[0].id };
        });
        this.form.controls.terms.setValue(terms, { emitEvent: false });
      })
    );
  }

  /** Upstream saved nothing, so the saved terms the admin removed go back in the list. */
  private restoreRemovedTerms(): void {
    const formIds = new Set(this.form.controls.terms.value.map((term) => term.id));
    const removed = [...this.savedTerms.values()].filter((saved) => !formIds.has(saved.term.id)).map((saved) => ({ ...saved.term }));
    this.form.controls.terms.setValue([...this.form.controls.terms.value, ...removed], { emitEvent: false });
  }

  private finishUpdate(): void {
    this.submitPhase.set('done');
    this.messageService.add({ severity: 'success', summary: 'Success', detail: MENTORSHIP_ENROLL_UPDATE_SUCCESS, life: 4000 });
    this.navigateInLens([this.basePath, this.editProgramId]);
  }

  /** Says which save failed. The answers unlock, so the admin can change them and select Update again. */
  private failUpdate(error: unknown): void {
    const phase = this.submitPhase();
    this.submitPhase.set('failed');
    this.form.enable({ emitEvent: false });
    // A terms read before the update set them with emitEvent off, so the steps read the terms again from here.
    this.form.controls.terms.setValue([...this.form.controls.terms.value]);
    const status = this.statusOf(error);
    if (phase === 'uploading-logo') {
      const fieldError = MENTORSHIP_ENROLL_LOGO_FAILURE_FIELD_ERRORS[status];
      this.submitFailure.set({
        step: 'logo',
        message: fieldError ? `${MENTORSHIP_ENROLL_EDIT_LOGO_NOT_UPLOADED} ${fieldError}` : MENTORSHIP_ENROLL_EDIT_LOGO_NOT_UPLOADED,
      });
      return;
    }
    // The BFF refuses an update whose name another program has, before it writes anything.
    if (status === 409 && error instanceof HttpErrorResponse && error.error?.code === MENTORSHIP_PROGRAM_NAME_TAKEN_ERROR_CODE) {
      this.showNameTaken();
      return;
    }
    // Upstream's other 409: an open term left out still has applications, and the whole update was refused.
    if (status === 409) {
      this.restoreRemovedTerms();
      this.form.controls.terms.setValue([...this.form.controls.terms.value]);
      this.submitFailure.set({ step: 'update', message: MENTORSHIP_ENROLL_TERM_DELETE_CONFLICT });
      return;
    }
    // With no answer or a 5xx, upstream may have saved the update anyway.
    if (status === 0 || status >= 500) this.termsOutOfSync = true;
    this.submitFailure.set({ step: 'update', message: this.writeFailureMessage(error, MENTORSHIP_ENROLL_UPDATE_FAILED) });
  }

  /** Reads the program's details and every term, then fills the form; a failed read shows Retry and leaves the form empty. */
  private loadProgram(): void {
    this.editLoad.set('loading');
    forkJoin({ data: this.mentorshipAdminService.getEnrollTemplate(this.editProgramId), terms: this.readAllTerms(this.editProgramId) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data, terms }) => this.applyProgram(data, terms),
        error: () => this.editLoad.set('failed'),
      });
  }

  private applyProgram(data: MentorshipEnrollImport, rows: MentorshipProgramTermRow[]): void {
    const openTerms = rows.filter((row) => row.status === 'open').map(toMentorshipEnrollTerm);
    this.form.setValue(formFromMentorshipEnrollEdit(data, openTerms));
    this.selectedProject.set(data.project);
    this.loadedProject = data.project;
    this.currentLogoUrl.set(data.logoUrl);
    this.closedTerms.set(rows.filter((row) => row.status === 'closed').map(toMentorshipEnrollTerm));
    this.savedTerms = this.toSavedTerms(rows);
    this.termsOutOfSync = false;
    this.editBaseline.set({
      terms: openTerms.map((term) => ({ ...term })),
      prerequisites: this.form.controls.prerequisites.value.map((item) => ({ ...item })),
    });
    this.initialValue = JSON.stringify(this.form.getRawValue());
    this.editLoad.set('ready');
  }

  /** The open terms among `rows`, by id, each with the dates upstream holds. */
  private toSavedTerms(rows: MentorshipProgramTermRow[]): Map<string, MentorshipEnrollSavedTerm> {
    return new Map(rows.filter((row) => row.status === 'open').map((row) => [row.id, toMentorshipEnrollSavedTerm(row)]));
  }

  /**
   * Every term of the program, read a page at the upstream maximum until `total` is covered, as the Terms tab reads them. The next
   * page is decided from `total`, not the page's row count, because the BFF drops terms that are neither open nor closed.
   */
  private readAllTerms(programId: string): Observable<MentorshipProgramTermRow[]> {
    const limit = MENTORSHIP_ADMIN_MANAGEMENT_MAX_LIMIT;
    const readPage = (offset: number) => this.mentorshipAdminService.getProgramTerms(programId, { offset, limit });
    return readPage(0).pipe(
      expand((page, index) => {
        const nextOffset = (index + 1) * limit;
        return nextOffset < page.total && index + 1 < MENTORSHIP_ADMIN_TERMS_MAX_PAGES ? readPage(nextOffset) : EMPTY;
      }),
      reduce((terms, page) => [...terms, ...page.data], [] as MentorshipProgramTermRow[])
    );
  }

  private finishSubmit(): void {
    this.submitPhase.set('done');
    this.messageService.add({ severity: 'success', summary: 'Success', detail: MENTORSHIP_ENROLL_SUBMIT_SUCCESS, life: 4000 });
    this.navigateInLens([this.basePath]);
  }

  private failSubmit(error: unknown): void {
    this.submitPhase.set('failed');
    if (this.createdProgram()) {
      this.failLogoUpload(this.statusOf(error));
      return;
    }
    this.failCreate(error);
  }

  private failCreate(error: unknown): void {
    this.form.enable({ emitEvent: false });
    const status = this.statusOf(error);
    if (status === 409) {
      this.showNameTaken();
      return;
    }
    this.submitFailure.set({ step: 'create', message: this.writeFailureMessage(error, MENTORSHIP_ENROLL_SUBMIT_FAILED) });
  }

  /** Another program has the name: the create or update is refused with a 409, so the admin goes back to the name field. */
  private showNameTaken(): void {
    this.nameTakenOnSave.set(true);
    this.nameLookupStatus.set('taken');
    this.showErrors.set(true);
    this.step.set('details');
    this.scrollToTop();
  }

  /** The read-only refusal while impersonating says why in the server's words; any other failure gets `fallback`. */
  private writeFailureMessage(error: unknown, fallback: string): string {
    const readOnly = error instanceof HttpErrorResponse && error.status === 403 && error.error?.code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE;
    return readOnly ? serverAuthoredMessage(error, fallback) : fallback;
  }

  private failLogoUpload(status: number): void {
    this.logoUploadFailed.set(true);
    this.logoFieldError.set(MENTORSHIP_ENROLL_LOGO_FAILURE_FIELD_ERRORS[status] ?? '');
    this.submitFailure.set({ step: 'logo', message: MENTORSHIP_ENROLL_LOGO_NOT_UPLOADED });
  }

  private askToLeave(header: string, message: string, acceptLabel: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.confirmationService.confirm({
        header,
        message,
        icon: 'fa-light fa-triangle-exclamation',
        acceptLabel,
        rejectLabel: 'Stay',
        acceptButtonStyleClass: 'p-button-sm p-button-danger',
        rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
        accept: () => resolve(true),
        reject: () => resolve(false),
      });
    });
  }

  /** A step's errors, plus a project id the picker never resolved to a project (Submit needs the project itself). */
  private stepErrorsFor(step: MentorshipEnrollStep): MentorshipEnrollFieldErrors {
    const errors = getMentorshipEnrollStepErrors(step, this.toEnrollForm(this.form.getRawValue()), this.editBaseline());
    if (step === 'details' && !errors.projectId && !this.selectedProject()) return { ...errors, projectId: MENTORSHIP_ENROLL_PROJECT_REQUIRED };
    return errors;
  }

  /** The step Submit sends the admin back to, or `undefined` when it can go ahead. */
  private invalidSubmitStep(): MentorshipEnrollStep | undefined {
    // An edit keeps the program's logo unless a new one is picked.
    if ((!this.editing && !this.logoFile()) || !this.selectedProject()) return 'details';
    // A created program's answers are locked. Before create every step is checked again: an earlier step's dates may have passed meanwhile.
    if (this.createdProgram()) return undefined;
    return MENTORSHIP_ENROLL_STEPS_ORDER.find((step) => Object.keys(this.stepErrorsFor(step)).length > 0);
  }

  private statusOf(error: unknown): number {
    return error instanceof HttpErrorResponse ? error.status : 0;
  }

  private hasUnsavedAnswers(): boolean {
    const logo = this.logoFile();
    return (!!logo && logo !== this.uploadedLogo) || JSON.stringify(this.form.getRawValue()) !== this.initialValue;
  }

  private nameLookupMessage(status: MentorshipNameLookupStatus): string {
    if (status === 'taken') return MENTORSHIP_ENROLL_NAME_TAKEN;
    if (status === 'unavailable') return MENTORSHIP_ENROLL_NAME_UNAVAILABLE;
    return MENTORSHIP_ENROLL_NAME_CHECKING;
  }

  private ciiLookupMessage(status: MentorshipCiiLookupStatus): string {
    if (status === 'invalid') return MENTORSHIP_CII_INVALID_ID;
    if (status === 'unavailable') return MENTORSHIP_CII_UNAVAILABLE;
    return MENTORSHIP_CII_CHECKING;
  }

  private toEnrollForm(value: Partial<MentorshipEnrollForm> = this.form.getRawValue()): MentorshipEnrollForm {
    const empty = createEmptyMentorshipEnrollForm();
    return {
      ...empty,
      ...value,
      technologies: [...(value.technologies ?? [])],
      skills: [...(value.skills ?? [])],
      terms: (value.terms ?? empty.terms).map((term) => ({ ...term })),
      prerequisites: (value.prerequisites ?? empty.prerequisites).map((item) => ({ ...item })),
      termsAccepted: isMentorshipTermsAccepted(value.termsAccepted),
    };
  }

  private scrollToTop(): void {
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo(0, 0);
    }
  }

  private revokeLogoPreview(): void {
    const url = this.form.controls.logoPreviewUrl.value;
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }

  /** The create back link names the list it returns to: the Me lens's own programs, or a lens's Mentorship Programs. */
  private createBackLabel(): string {
    return this.lens === 'project' || this.lens === 'foundation' ? MENTORSHIP_PROJECT_PROGRAMS_TITLE : 'My Programs';
  }

  /**
   * A new program follows the lens until it is sent. A project switch made here navigates away, but it sets the lens context
   * first, so an admin who stays at the discard prompt keeps the wizard under the new context. In the Projects lens the
   * program is for the lens's project: picked as soon as the lens resolves it, and again on each switch. In the Foundation
   * lens a switch clears the pick, which may be a sub-project of the previous foundation.
   *
   * While a create is in flight or once the program exists, its project is fixed and the answers are locked, so a switch
   * doesn't move it: a logo retry after a partial save still needs the project the program was created under. The stream
   * pauses while pinned rather than skipping, so a create that fails unpins it and the latest lens project applies.
   */
  private followLensProject(): void {
    const pinned = computed(() => this.submitting() || this.programSaved());
    toObservable(computed(() => (pinned() ? null : this.lensProject())))
      .pipe(
        filter((project): project is MentorshipLfProject => project !== null),
        distinctUntilChanged((previous, next) => previous.id === next.id),
        map((project, index) => ({ project, index })),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ project, index }) => {
        if (this.lens === 'project') this.pickProject(project);
        else if (this.lens === 'foundation' && index > 0) this.pickProject(null);
      });
  }

  /** Picks the project for the lens. The untouched-form snapshot takes it too, so it never reads as an unsaved answer. */
  private pickProject(project: MentorshipLfProject | null): void {
    const projectId = project?.id ?? '';
    this.form.controls.projectId.setValue(projectId);
    this.selectedProject.set(project);
    this.initialValue = JSON.stringify({ ...(JSON.parse(this.initialValue) as Record<string, unknown>), projectId });
  }

  /**
   * Navigates within the lens with its project in `?project=`, from the lens context: these routes carry params, so nothing
   * backfills it, and the router's own copy can be stale after an in-place switch. The Me lens has none.
   */
  private navigateInLens(commands: string[]): void {
    const queryParams = getMentorshipLensQueryParams(this.lens, this.lensProject()?.slug);
    if (Object.keys(queryParams).length > 0) {
      void this.router.navigate(commands, { queryParams });
      return;
    }
    void this.router.navigate(commands);
  }
}
