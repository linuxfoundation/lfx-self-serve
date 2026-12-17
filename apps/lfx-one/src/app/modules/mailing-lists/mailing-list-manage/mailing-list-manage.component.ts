// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ButtonComponent } from '@components/button/button.component';
import { CommitteeSelectorComponent } from '@components/committee-selector/committee-selector.component';
import { COMMITTEE_LABEL, MAILING_LIST_NAME_PATTERN, MAILING_LIST_STALE_WRITE_MESSAGE, MAILING_LIST_TOTAL_STEPS } from '@lfx-one/shared/constants';
import { GroupsIOServiceType, MailingListAudienceAccess, MailingListSyncMode, MailingListType } from '@lfx-one/shared/enums';
import {
  CommitteeReference,
  CreateGroupsIOServiceRequest,
  CreateMailingListRequest,
  EntityWithProject,
  GroupsIOMailingList,
  GroupsIOService,
  InheritedGroupsIOService,
} from '@lfx-one/shared/interfaces';
import { markFormControlsAsTouched, normalizeServicePrefix } from '@lfx-one/shared/utils';
import { announcementVisibilityValidator, htmlMaxLengthValidator, htmlMinLengthValidator, htmlRequiredValidator } from '@lfx-one/shared/validators';
import { MailingListService } from '@services/mailing-list.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { MessageService } from 'primeng/api';
import { StepperModule } from 'primeng/stepper';
import { catchError, filter, map, Observable, of, switchMap, tap, throwError } from 'rxjs';

import { MailingListBasicInfoComponent } from '../components/mailing-list-basic-info/mailing-list-basic-info.component';
import { MailingListSettingsComponent } from '../components/mailing-list-settings/mailing-list-settings.component';
import { syncEntityProjectContext, syncEntityProjectContextFallback } from '@shared/utils/entity-project-context.util';
import { evictOnWriteAccessLoss } from '@shared/utils/evict-on-write-access-loss.util';

@Component({
  selector: 'lfx-mailing-list-manage',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonComponent,
    StepperModule,
    MailingListBasicInfoComponent,
    MailingListSettingsComponent,
    CommitteeSelectorComponent,
  ],
  templateUrl: './mailing-list-manage.component.html',
  styleUrl: './mailing-list-manage.component.scss',
})
export class MailingListManageComponent {
  // Private injections
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly mailingListService = inject(MailingListService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);

  // Protected constants
  public readonly totalSteps = MAILING_LIST_TOTAL_STEPS;
  public readonly committeeLabel = COMMITTEE_LABEL;

  // Form
  public readonly form = signal<FormGroup>(this.createFormGroup());

  // Simple WritableSignals
  public readonly mode = signal<'create' | 'edit'>('create');
  public readonly mailingListId = signal<string | null>(null);
  public readonly submitting = signal<boolean>(false);
  public readonly servicesLoaded = signal<boolean>(false);
  public readonly parentService = signal<InheritedGroupsIOService | null>(null);
  private readonly internalStep = signal<number>(1);
  private readonly createdService = signal<GroupsIOService | null>(null);
  /** The ETag of the record the edit form was built from; sent as `If-Match` so a save after someone else's change is refused. */
  private mailingListEtag: string | null = null;
  public readonly hasDuplicateNameError = signal<boolean>(false);

  // Complex computed/toSignal signals
  public readonly isEditMode: Signal<boolean> = this.initIsEditMode();
  public readonly mailingList: Signal<GroupsIOMailingList | null> = this.initMailingList();
  // Mailing list → EntityWithProject adapter so the active project/foundation context syncs
  // from the loaded entity, not the URL's lens prefix or a stale cookie-restored context (GH-1567).
  private readonly mailingListEntityContext: Signal<EntityWithProject | null> = this.initMailingListEntityContext();
  public readonly project: Signal<ReturnType<typeof this.projectContextService.selectedProject>> = this.initProject();
  public readonly availableServices: Signal<InheritedGroupsIOService[]> = this.initServices();
  public readonly selectedService: Signal<InheritedGroupsIOService | null> = this.initSelectedService();
  public readonly needsSharedServiceCreation: Signal<boolean> = this.initNeedsSharedServiceCreation();
  public readonly servicePrefix: Signal<string> = this.initServicePrefix();
  public readonly maxGroupNameLength: Signal<number> = this.initMaxGroupNameLength();
  public readonly formValue: Signal<Record<string, unknown>> = this.initFormValue();
  public readonly canGoPrevious: Signal<boolean> = this.initCanGoPrevious();
  public readonly canGoNext: Signal<boolean> = this.initCanGoNext();
  public readonly isFirstStep: Signal<boolean> = this.initIsFirstStep();
  public readonly isLastStep: Signal<boolean> = this.initIsLastStep();
  public readonly initialPublicValue: Signal<boolean | null> = this.initInitialPublicValue();
  public currentStep: Signal<number> = this.initCurrentStep();
  public readonly backLink: Signal<string[]> = this.initBackLink();

  public constructor() {
    evictOnWriteAccessLoss();
    // Sync context from the loaded list itself — an edit deep link can arrive under the wrong tier
    // or with no `?project=` (GH-1567); canonicalizeRoute then rewrites the URL to the owning tier.
    syncEntityProjectContext(this.mailingListEntityContext, this.projectContextService, this.router, this.destroyRef, {
      preferEntityKind: true,
      canonicalizeRoute: true,
    });
    syncEntityProjectContextFallback(this.mailingListEntityContext, this.projectService, this.projectContextService, this.router, this.destroyRef, {
      entityKind: 'mailing list',
      canonicalizeRoute: true,
    });
    this.form()
      .get('group_name')
      ?.valueChanges.pipe(takeUntilDestroyed())
      .subscribe(() => this.hasDuplicateNameError.set(false));
  }

  public nextStep(): void {
    const next = this.currentStep() + 1;
    if (next <= this.totalSteps && this.canNavigateToStep(next)) {
      if (this.isEditMode()) {
        // Merge so the entity's `?project=` (context sync key) survives step changes (GH-1567).
        this.router.navigate([], { queryParams: { step: next }, queryParamsHandling: 'merge' });
      } else {
        this.internalStep.set(next);
      }
    }
  }

  public previousStep(): void {
    const previous = this.currentStep() - 1;
    if (previous >= 1) {
      if (this.isEditMode()) {
        this.router.navigate([], { queryParams: { step: previous }, queryParamsHandling: 'merge' });
      } else {
        this.internalStep.set(previous);
      }
    }
  }

  public goToStep(step: number | undefined): void {
    if (step !== undefined && step >= 1 && step <= this.totalSteps) {
      if (this.isEditMode()) {
        // In edit mode, allow navigation to any step via query params
        this.router.navigate([], { queryParams: { step }, queryParamsHandling: 'merge' });
      } else if (step <= this.currentStep()) {
        // In create mode, only allow going back to previous steps
        this.internalStep.set(step);
      }
    }
  }

  public onCancel(): void {
    this.router.navigate(this.backLink());
  }

  public onSubmit(): void {
    if (this.form().invalid) {
      markFormControlsAsTouched(this.form());
      return;
    }

    this.submitting.set(true);

    // Determine if we need to create a shared service first
    const isCreatingService = this.needsSharedServiceCreation() && !this.isEditMode();
    const serviceCreation$: Observable<GroupsIOService | null> = isCreatingService ? this.createSharedService() : of(null);
    let serviceWasCreated: boolean = false;

    serviceCreation$
      .pipe(
        switchMap((newService: GroupsIOService | null) => {
          if (newService) {
            this.createdService.set(newService);
            serviceWasCreated = true;
          }
          const service = newService ?? this.selectedService();
          if (!service?.uid) {
            return throwError(() => new Error('Parent service is required'));
          }
          const data = this.prepareMailingListData(service);

          return this.isEditMode()
            ? this.mailingListService.updateMailingList(this.mailingListId()!, data, this.mailingListEtag)
            : this.mailingListService.createMailingList(data);
        })
      )
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: `Mailing list ${this.isEditMode() ? 'updated' : 'created'} successfully`,
          });
          this.router.navigate(this.backLink());
        },
        error: (error: unknown) => {
          const httpStatus = error instanceof HttpErrorResponse ? error.status : undefined;
          const isDuplicateName = !this.isEditMode() && httpStatus === 409 && (!isCreatingService || serviceWasCreated);
          // The upstream rejects names Groups.io considers invalid with a 400 whose message names the
          // `group_name` field (e.g. "invalid group_name"); anything else on a 400 keeps the generic toast.
          const upstreamMessage = error instanceof HttpErrorResponse ? error.error?.error : undefined;
          const isInvalidName =
            httpStatus === 400 && typeof upstreamMessage === 'string' && /group_?name/i.test(upstreamMessage) && (!isCreatingService || serviceWasCreated);

          if (isDuplicateName) {
            const groupNameControl = this.form().get('group_name');
            groupNameControl?.setErrors({ ...groupNameControl.errors, duplicateName: true });
            groupNameControl?.markAsTouched();
            this.hasDuplicateNameError.set(true);
            this.internalStep.set(1);
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: 'A mailing list with this name already exists',
            });
          } else if (this.isEditMode() && httpStatus === 412) {
            this.messageService.add({ severity: 'warn', summary: 'Mailing list changed', detail: MAILING_LIST_STALE_WRITE_MESSAGE });
          } else if (isInvalidName) {
            // The form already enforces the name rules, so a rejection here means the address we generated
            // from the project prefix was refused, not that the user typed something wrong. Say so, and
            // don't flag the field or send them back to fix a name that was valid.
            this.messageService.add({
              severity: 'error',
              summary: 'Unable to create mailing list',
              detail: `We couldn't ${this.isEditMode() ? 'update' : 'create'} this list because its generated address was rejected. Please try again, and contact support if it keeps happening.`,
            });
          } else {
            const isServiceError = isCreatingService && !serviceWasCreated;
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: isServiceError
                ? 'Failed to create mailing list service for this project'
                : `Failed to ${this.isEditMode() ? 'update' : 'create'} mailing list`,
            });
          }
          this.submitting.set(false);
        },
      });
  }

  public isCurrentStepValid(): boolean {
    return this.isStepValid(this.currentStep());
  }

  // Private initializer functions
  private createFormGroup(): FormGroup {
    return new FormGroup(
      {
        // Step 1: Basic Information
        group_name: new FormControl('', [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(34),
          Validators.pattern(MAILING_LIST_NAME_PATTERN),
        ]),
        description: new FormControl('', [htmlRequiredValidator(), htmlMinLengthValidator(11), htmlMaxLengthValidator(500)]),

        // Step 2: Settings
        audience_access: new FormControl<MailingListAudienceAccess>(MailingListAudienceAccess.PUBLIC, [Validators.required]),
        type: new FormControl<MailingListType>(MailingListType.DISCUSSION_OPEN, [Validators.required]),
        public: new FormControl<boolean>(true, [Validators.required]),

        // Step 3: People & Groups
        committees: new FormControl<CommitteeReference[]>([]),
      },
      { validators: announcementVisibilityValidator() }
    );
  }

  private initIsEditMode(): Signal<boolean> {
    return computed(() => this.mode() === 'edit');
  }

  /**
   * Adapts the loaded list to {@link EntityWithProject}; a falsy `project_slug` (absent or the
   * v1-sync empty string) reads as "unenriched" to both consumers.
   */
  private initMailingListEntityContext(): Signal<EntityWithProject | null> {
    return computed(() => {
      const list = this.mailingList();
      if (!list) {
        return null;
      }
      return {
        uid: list.uid,
        project_uid: list.project_uid,
        project_slug: list.project_slug,
        project_name: list.project_name,
        is_foundation: list.is_foundation ?? null,
      };
    });
  }

  private initMailingList(): Signal<GroupsIOMailingList | null> {
    return toSignal(
      this.route.paramMap.pipe(
        switchMap((params) => {
          const mailingListId = params.get('id');
          if (mailingListId) {
            this.mode.set('edit');
            this.mailingListId.set(mailingListId);
            return this.mailingListService.getMailingListForEdit(mailingListId).pipe(
              tap(({ etag }) => (this.mailingListEtag = etag)),
              map(({ mailingList }) => mailingList),
              catchError(() => {
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: 'Mailing list not found',
                });
                this.router.navigate(['/mailing-lists']);
                return of(null);
              }),
              tap((mailingList) => {
                if (mailingList) {
                  this.populateFormWithMailingListData(mailingList);
                }
              })
            );
          }
          this.mode.set('create');
          return of(null);
        })
      ),
      { initialValue: null }
    );
  }

  private initProject(): Signal<ReturnType<typeof this.projectContextService.selectedProject>> {
    return computed(() => this.projectContextService.activeContext());
  }

  private initServices(): Signal<InheritedGroupsIOService[]> {
    return toSignal(
      toObservable(this.project).pipe(
        tap(() => {
          this.servicesLoaded.set(false);
          this.parentService.set(null);
          this.createdService.set(null);
          this.hasDuplicateNameError.set(false);
          this.form().get('group_name')?.updateValueAndValidity();
        }),
        filter((project): project is NonNullable<typeof project> => project !== null),
        switchMap((project) =>
          this.mailingListService.getServicesByProject(project.uid).pipe(
            switchMap((services) => {
              if (services.length > 0) {
                // Current project has services, no need to create shared service
                this.parentService.set(null);
                return of(services);
              }

              // No services found, resolve the parent project's services server-side so a project writer
              // without direct access to them can still create a shared service
              return this.mailingListService.getInheritedServices(project.uid).pipe(
                tap((parentServices) => {
                  // If parent has services, store the first one for shared service creation
                  if (parentServices.length > 0) {
                    this.parentService.set(parentServices[0]);
                  }
                }),
                catchError(() => of([] as InheritedGroupsIOService[]))
              );
            }),
            tap(() => this.servicesLoaded.set(true)),
            catchError(() => {
              this.servicesLoaded.set(true);
              return of([]);
            })
          )
        )
      ),
      { initialValue: [] }
    );
  }

  private initSelectedService(): Signal<InheritedGroupsIOService | null> {
    return computed(() => this.createdService() ?? this.availableServices()[0] ?? null);
  }

  private initNeedsSharedServiceCreation(): Signal<boolean> {
    return computed(
      () =>
        this.createdService() === null &&
        this.parentService() !== null &&
        this.availableServices().filter((service) => service.type === GroupsIOServiceType.SHARED).length === 0
    );
  }

  private initServicePrefix(): Signal<string> {
    return computed(() => {
      if (this.needsSharedServiceCreation()) {
        const project = this.project();
        return project ? `${this.cleanSlug(project.slug)}` : '';
      }

      return normalizeServicePrefix(this.selectedService()?.prefix);
    });
  }

  private initMaxGroupNameLength(): Signal<number> {
    return computed(() => {
      const willPrefix = this.needsSharedServiceCreation() || this.selectedService()?.type !== GroupsIOServiceType.PRIMARY;
      if (!willPrefix) return 34;
      const prefix = this.servicePrefix();
      return prefix ? 34 - prefix.length - 1 : 34;
    });
  }

  private initFormValue(): Signal<Record<string, unknown>> {
    return toSignal(this.form().valueChanges, { initialValue: this.form().value });
  }

  private initCanGoPrevious(): Signal<boolean> {
    return computed(() => this.currentStep() > 1);
  }

  private initCanGoNext(): Signal<boolean> {
    return computed(() => {
      // Access formValue to trigger reactivity on form changes
      this.formValue();
      return this.currentStep() < this.totalSteps && this.canNavigateToStep(this.currentStep() + 1);
    });
  }

  private initIsFirstStep(): Signal<boolean> {
    return computed(() => this.currentStep() === 1);
  }

  private initIsLastStep(): Signal<boolean> {
    return computed(() => this.currentStep() === this.totalSteps);
  }

  private initInitialPublicValue(): Signal<boolean | null> {
    return computed(() => this.mailingList()?.public ?? null);
  }

  private initBackLink(): Signal<string[]> {
    return computed(() => {
      const id = this.mailingListId();
      return this.isEditMode() && id ? ['/mailing-lists', id] : ['/mailing-lists'];
    });
  }

  private initCurrentStep(): Signal<number> {
    return toSignal(
      this.route.queryParamMap.pipe(
        switchMap((params) => {
          // In edit mode, use query parameters
          if (this.isEditMode()) {
            const stepParam = params.get('step');
            if (stepParam) {
              const step = parseInt(stepParam, 10);
              if (step >= 1 && step <= this.totalSteps) {
                return of(step);
              }
            }
            return of(1);
          }
          // In create mode, use internal step signal
          return toObservable(this.internalStep);
        })
      ),
      { initialValue: 1 }
    );
  }

  private populateFormWithMailingListData(mailingList: GroupsIOMailingList): void {
    // Strip prefix from group_name in edit mode to prevent double-prefixing on submit
    // The prefix is added back in prepareMailingListData when submitting
    let groupName = mailingList.group_name;
    const servicePrefix = normalizeServicePrefix(mailingList.service?.prefix);

    if (servicePrefix && mailingList.service?.type !== GroupsIOServiceType.PRIMARY) {
      const prefixWithSeparator = `${servicePrefix}-`;
      if (groupName.startsWith(prefixWithSeparator)) {
        groupName = groupName.slice(prefixWithSeparator.length);
      }
    }

    this.form().patchValue({
      group_name: groupName,
      description: mailingList.description || '',
      audience_access: mailingList.audience_access || MailingListAudienceAccess.PUBLIC,
      type: mailingList.type || MailingListType.DISCUSSION_OPEN,
      public: mailingList.public ?? true,
      // Single-select: patch with the first committee object (or null) so the control
      // shape matches what CommitteeSelectorComponent writes on user interaction.
      committees: mailingList.committees?.[0] ?? null,
    });

    // The name is immutable after creation — clear its validators so existing names
    // that predate the stricter creation rules don't block edits to other fields.
    const groupNameControl = this.form().get('group_name');
    groupNameControl?.clearValidators();
    groupNameControl?.updateValueAndValidity();
  }

  private canNavigateToStep(step: number): boolean {
    // Allow navigation to previous steps or current step
    if (step <= this.currentStep()) {
      return true;
    }

    // For forward navigation, validate all previous steps
    for (let i = 1; i < step; i++) {
      if (!this.isStepValid(i)) {
        return false;
      }
    }
    return true;
  }

  private isStepValid(step: number): boolean {
    const form = this.form();

    switch (step) {
      case 1: {
        const groupNameValid = !!form.get('group_name')?.valid;
        const descriptionValid = !!form.get('description')?.valid;
        const groupNameLength = (form.get('group_name')?.value || '').length;
        const groupNameLengthValid = groupNameLength <= this.maxGroupNameLength();
        return groupNameValid && descriptionValid && groupNameLengthValid;
      }
      case 2: {
        const fieldsValid = !!(form.get('audience_access')?.valid && form.get('type')?.valid && form.get('public')?.valid);
        // Check form-level validation errors (e.g., announcement visibility constraint)
        const formLevelValid = !form.hasError('announcementRequiresPublicVisibility');
        return fieldsValid && formLevelValid;
      }
      case 3:
        return true; // Optional step
      default:
        return false;
    }
  }

  private prepareMailingListData(service: InheritedGroupsIOService): CreateMailingListRequest {
    const formValue = this.form().value;
    const prefix = this.servicePrefix() || this.cleanSlug(this.project()?.slug || '');
    const groupName = service.type === GroupsIOServiceType.PRIMARY ? formValue.group_name : `${prefix}-${formValue.group_name}`;

    // The upstream API associates a group via `committee_uid` (singular UID string).
    // The `committees` control holds different shapes depending on the code path:
    //   - Edit-mode initial patch writes the backend array (CommitteeReference[]).
    //   - After the user picks in single-select mode, CommitteeSelectorComponent writes
    //     a single CommitteeReference object (not an array).
    // Normalize both shapes before reading the UID so either path produces the correct value.
    const raw = formValue.committees as CommitteeReference | CommitteeReference[] | null | undefined;
    const selected = Array.isArray(raw) ? raw[0] : raw;
    const committeeUid = selected?.uid ?? null;

    // This form has no sync direction control (#4024) — preserve the existing value in edit mode
    // only when the committee is unchanged, so saving unrelated fields here doesn't silently reset
    // it to manual. Picking a DIFFERENT committee in step 3 must reset sync to manual instead, or
    // auto-sync would silently start against a committee nobody configured it for (#4880 review).
    const previousCommitteeUid = this.mailingList()?.committees?.[0]?.uid ?? null;
    const sameCommittee = !!committeeUid && committeeUid === previousCommitteeUid;
    let syncMode: MailingListSyncMode | undefined;
    if (sameCommittee) {
      syncMode = this.mailingList()?.sync_mode;
    } else if (committeeUid) {
      syncMode = MailingListSyncMode.MANUAL;
    }

    return {
      name: groupName,
      public: formValue.public,
      type: formValue.type,
      audience_access: formValue.audience_access,
      description: formValue.description || '',
      service_id: service.uid,
      committee_uid: committeeUid,
      title: formValue.group_name,
      sync_mode: syncMode,
    };
  }

  /**
   * Cleans a project slug for use as a prefix
   * Replaces underscores with hyphens and removes leading/trailing hyphens
   */
  private cleanSlug(slug: string): string {
    return slug?.replace(/_/g, '-').replace(/^-*|-*$/g, '') || '';
  }

  /**
   * Creates a shared service for the current project based on parent service
   */
  private createSharedService(): Observable<GroupsIOService> {
    const parent = this.parentService();
    const project = this.project();

    if (!parent || !project) {
      return throwError(() => new Error('Parent service or project not available'));
    }

    const serviceData: CreateGroupsIOServiceRequest = {
      type: GroupsIOServiceType.SHARED,
      prefix: `${this.cleanSlug(project.slug)}`,
      project_uid: project.uid,
      domain: parent.domain,
    };

    return this.mailingListService.createService(serviceData);
  }
}
