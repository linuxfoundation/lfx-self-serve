// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { COMMITTEE_FORM_STEPS, COMMITTEE_INVITE_CONCURRENCY, COMMITTEE_LABEL, COMMITTEE_STEP_TITLES, COMMITTEE_TOTAL_STEPS } from '@lfx-one/shared/constants';
import {
  Committee,
  CommitteeMember,
  EntityWithProject,
  MemberImportRow,
  MemberOperationResult,
  MemberOperationType,
  MemberPendingChanges,
  ProjectContext,
  StagedCommitteeMemberRequest,
  SucceededMemberOperations,
} from '@lfx-one/shared/interfaces';
import {
  canGroupGrantSocialListening,
  computeIsFoundation,
  getMissingCommitteeMemberRequirements,
  getSelectableCommitteeCategories,
} from '@lfx-one/shared/utils';
import { groupLinkUrl } from '@lfx-one/shared/validators';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { StepperModule } from 'primeng/stepper';
import {
  catchError,
  concat,
  concatMap,
  defaultIfEmpty,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  from,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  switchMap,
  take,
  toArray,
} from 'rxjs';
import { applyEntityProjectContext, syncEntityProjectContext } from '@shared/utils/entity-project-context.util';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { resolveEntityWriteSlug } from '@shared/utils/write-access.util';
import { evictOnWriteAccessLoss } from '@shared/utils/evict-on-write-access-loss.util';

import { CommitteeBasicInfoComponent } from '../components/committee-basic-info/committee-basic-info.component';
import { CommitteeCategorySelectionComponent } from '../components/committee-category-selection/committee-category-selection.component';
import { CommitteeMembersManagerComponent } from '../components/committee-members-manager/committee-members-manager.component';
import { CommitteeSettingsComponent } from '../components/committee-settings/committee-settings.component';

@Component({
  selector: 'lfx-committee-manage',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    StepperModule,
    ConfirmDialogModule,
    ButtonComponent,
    CommitteeCategorySelectionComponent,
    CommitteeBasicInfoComponent,
    CommitteeSettingsComponent,
    CommitteeMembersManagerComponent,
  ],
  templateUrl: './committee-manage.component.html',
  styleUrl: './committee-manage.component.scss',
})
export class CommitteeManageComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly committeeService = inject(CommitteeService);
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly personaService = inject(PersonaService);
  private readonly destroyRef = inject(DestroyRef);
  // Mode and state signals
  public mode = signal<'create' | 'edit'>('create');
  public committeeId = signal<string | null>(null);
  public isEditMode = computed(() => this.mode() === 'edit');
  // The detail stream observes route IDs only, so retain create-response requirements separately.
  private readonly createdCommitteeRequirements = signal<Pick<Committee, 'enable_voting' | 'business_email_required'> | null>(null);

  // Initialize committee data
  public committee = this.initializeCommittee();
  public project = computed(() => this.projectContextService.activeContext());
  // Committee → EntityWithProject adapter so the active project context syncs from the loaded
  // committee rather than the cookie-restored last-visited project (GH-1566).
  private readonly committeeEntityContext: Signal<EntityWithProject | null> = this.initializeCommitteeEntityContext();
  // Access predicate for evictOnWriteAccessLoss — keys the project-writer check off the
  // COMMITTEE's own project (the target writerGuard authorized against), not the transient
  // active context, so the context switch can't evict guard-admitted users mid-edit (GH-1566).
  private readonly writeAccess: Signal<boolean> = this.initWriteAccess();

  // Member management state
  public memberUpdates = signal<MemberPendingChanges>({ toAdd: [], toUpdate: [], toDelete: [], toInvite: [] });
  /** Unconfirmed CSV writes stay uncertain across manual saves, scoped to the target group and email. */
  private readonly uncertainCsvMembers = new Set<string>();
  /** Confirmed additions still staged must not be relabeled as pre-existing members on retry. */
  private readonly confirmedCsvMembers = new Set<string>();
  /**
   * uids of members whose delete failed on the most recent flush, owned here (rather than in the
   * members-manager child) so the failure survives the child remounting when the PrimeNG step
   * panel destroys/recreates it on navigation away from and back to step 4 (GH-1608 review).
   */
  public failedDeleteUids = signal<string[]>([]);
  // Reference to the mounted members-manager child so a partial flush failure can prune
  // successfully-applied items out of its local state without navigating away (GH-1608).
  private readonly membersManager = viewChild(CommitteeMembersManagerComponent);

  // Stepper state
  private internalStep = signal<number>(1);
  public currentStep = toSignal(of(1), { initialValue: 1 });
  public readonly totalSteps = COMMITTEE_TOTAL_STEPS;
  public readonly stepTitles = COMMITTEE_STEP_TITLES;
  public readonly formSteps = COMMITTEE_FORM_STEPS;

  // Form state
  public readonly form: FormGroup = this.createCommitteeFormGroup();
  public submitting = signal<boolean>(false);

  // Validation signals for template
  protected readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  public readonly canProceed = computed(() => {
    this.formValue();
    return this.isStepValid(this.currentStep());
  });
  // Edit mode saves the live Step 3 draft. Create-mode Done only saves members, so member
  // dialogs and final validation must keep using the requirements returned by Create Group.
  public readonly organizationRequirements = computed(() => {
    const createdRequirements = this.createdCommitteeRequirements();
    if (!this.isEditMode() && createdRequirements) return createdRequirements;
    return {
      enable_voting: !!this.formValue().enable_voting,
      business_email_required: !!this.formValue().business_email_required,
    };
  });
  public readonly canGoNext = computed(() => this.currentStep() + 1 < this.totalSteps && this.canNavigateToStep(this.currentStep() + 1));
  public readonly canGoPrevious = computed(() => this.currentStep() > 1);
  public readonly isFirstStep = computed(() => this.currentStep() === 1);
  public readonly isLastFormStep = computed(() => this.currentStep() === this.formSteps.SETTINGS);
  public readonly isLastStep = computed(() => this.currentStep() === this.totalSteps);
  public readonly currentStepTitle = computed(() => this.getStepTitle(this.currentStep()));
  public readonly hasMemberUpdates = computed(
    () =>
      this.memberUpdates().toAdd.length > 0 ||
      this.memberUpdates().toUpdate.length > 0 ||
      this.memberUpdates().toDelete.length > 0 ||
      this.memberUpdates().toInvite.length > 0
  );
  // A missing/loading/failed child cannot safely reconcile pending changes after a partial save.
  public readonly memberSaveDisabled = computed(() => this.submitting() || this.membersManager()?.mutationsDisabled() !== false);

  // UI labels
  public readonly committeeLabel = COMMITTEE_LABEL.singular;
  public readonly committeeLabelPlural = COMMITTEE_LABEL.plural;

  public constructor() {
    evictOnWriteAccessLoss(this.writeAccess);

    // Derive the project context from the loaded committee so a context-less edit link
    // (/project/groups/:id/edit without ?project=) lands in the committee's project, not the
    // cookie-restored last-visited project. The fallback covers BFF project-enrichment failure.
    // preferEntityKind: a foundation-owned group can be edited under a /project/* URL, so the
    // committee's own is_foundation (not the route prefix) picks the slot and re-points the route
    // lens kind (GH-1432).
    syncEntityProjectContext(this.committeeEntityContext, this.projectContextService, this.router, this.destroyRef, { preferEntityKind: true });
    this.initCommitteeContextFallback();
    this.initCategoryFromUrl();

    // Initialize step based on mode
    this.currentStep = toSignal(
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

    // Populate form when editing
    toObservable(this.committee)
      .pipe(
        filter((committee): committee is Committee => committee !== null && this.isEditMode()),
        take(1)
      )
      .subscribe((committee) => {
        this.populateFormWithCommitteeData(committee);
      });
  }

  public goToStep(step: number | undefined): void {
    if (step !== undefined && this.canNavigateToStep(step)) {
      if (this.isEditMode()) {
        this.router.navigate([], { queryParams: { step: step }, queryParamsHandling: 'merge' });
      } else {
        this.internalStep.set(step);
      }
      this.scrollToStepper();
    }
  }

  public nextStep(): void {
    const next = this.currentStep() + 1;
    if (next <= this.totalSteps && this.canNavigateToStep(next)) {
      // Auto-generate group name when moving from step 1 (category) to step 2 (basic info)
      if (this.currentStep() === 1 && next === 2 && !this.isEditMode()) {
        this.generateGroupName();
      }

      if (this.isEditMode()) {
        this.router.navigate([], { queryParams: { step: next }, queryParamsHandling: 'merge' });
      } else {
        this.internalStep.set(next);
      }
      this.scrollToStepper();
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
      this.scrollToStepper();
    }
  }

  public onCancel(): void {
    this.router.navigate(['/groups']);
  }

  public onSubmit(): void {
    const committeeUid = this.resolveCommitteeWriteUid();
    if (this.isEditMode() && !committeeUid) {
      return;
    }

    // Mark all form controls as touched to show validation errors
    Object.keys(this.form.controls).forEach((key) => {
      const control = this.form.get(key);
      control?.markAsTouched();
      control?.markAsDirty();
    });

    if (this.form.invalid || (!this.isEditMode() && !this.isStepValid(this.formSteps.CATEGORY))) {
      this.messageService.add({
        severity: 'error',
        summary: 'Validation Error',
        detail: 'Please fill in all required fields correctly',
      });
      return;
    }

    if (this.isEditMode() && !this.validateStagedMemberRequirements()) return;

    this.submitting.set(true);

    const formValue = {
      ...this.form.value,
      calendar: {
        public: this.form.value.public || false,
      },
      display_name: this.resolveDisplayName(),
      website: this.form.value.website || null,
      repository: this.form.value.repository?.trim() || null,
      project_uid: this.committee()?.project_uid || this.project()?.uid || null,
    };

    const committeeData = this.cleanFormData(formValue);

    if (this.isEditMode() && committeeUid) {
      // Update existing committee using its resolved UUID, never the route slug.
      this.committeeService.updateCommittee(committeeUid, committeeData).subscribe({
        next: () => this.handleCommitteeSuccess('updated'),
        error: (err: HttpErrorResponse) => this.handleCommitteeError('update', err),
      });
    } else {
      // Create new committee
      this.committeeService.createCommittee(committeeData).subscribe({
        next: (committee) => this.handleCreateSuccess(committee),
        error: (err: HttpErrorResponse) => this.handleCommitteeError('create', err),
      });
    }
  }

  public onDone(): void {
    const committeeUid = this.resolveCommitteeWriteUid();
    if (!committeeUid || this.memberSaveDisabled() || !this.validateStagedMemberRequirements()) {
      return;
    }

    // Create mode - process member changes then navigate
    this.submitting.set(true);

    // Nothing staged — just navigate
    if (!this.hasMemberUpdates()) {
      this.submitting.set(false);
      this.router.navigate(['/groups']);
      return;
    }

    // flushMemberUpdates() wraps every operation in its own catchError, so this can only ever
    // emit a results array and complete — never error. Failures surface through the results
    // array (see showMemberOperationToast's partial-failure branch), not here.
    this.flushMemberUpdates(committeeUid)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe((results) => {
        this.showMemberOperationToast(results);
        // A bulk save can outlive the wizard; once the user has left, only report the outcome.
        if (this.destroyRef.destroyed) return;

        // Don't navigate away while any staged item failed — re-entering the wizard would lose
        // it. Prune the items that did succeed so a retry doesn't resubmit them (GH-1608).
        if (results.some((result) => !result.success)) {
          this.failedDeleteUids.set(results.filter((result) => result.type === 'delete' && !result.success).map((result) => result.identifier));
          this.membersManager()?.pruneSucceeded(this.computeSucceededOperations(results));
          return;
        }

        this.router.navigate(['/groups']);
      });
  }

  public onMemberUpdatesChange(updates: MemberPendingChanges): void {
    this.memberUpdates.set(updates);
    const committeeUid = this.resolveCommitteeWriteUid();
    if (!committeeUid) return;
    const stagedKeys = new Set(updates.toAdd.map((member) => `${committeeUid}:${member.email.trim().toLowerCase()}`));
    for (const markers of [this.uncertainCsvMembers, this.confirmedCsvMembers]) {
      for (const key of markers) {
        if (key.startsWith(`${committeeUid}:`) && !stagedKeys.has(key)) markers.delete(key);
      }
    }
  }

  public onSubmitAll(): void {
    // Edit mode only - save the committee, then flush member/invite changes once it lands
    const committeeUid = this.resolveCommitteeWriteUid();
    if (!this.isEditMode() || !committeeUid || this.memberSaveDisabled()) {
      return;
    }

    // Mark all form controls as touched to show validation errors
    Object.keys(this.form.controls).forEach((key) => {
      const control = this.form.get(key);
      control?.markAsTouched();
      control?.markAsDirty();
    });

    if (this.form.invalid) {
      this.messageService.add({
        severity: 'error',
        summary: 'Validation Error',
        detail: 'Please fill in all required fields correctly',
      });
      return;
    }

    if (!this.validateStagedMemberRequirements()) return;

    this.submitting.set(true);

    const formValue = {
      ...this.form.value,
      calendar: {
        public: this.form.value.public || false,
      },
      display_name: this.resolveDisplayName(),
      website: this.form.value.website || null,
      repository: this.form.value.repository?.trim() || null,
      project_uid: this.committee()?.project_uid || this.project()?.uid || null,
    };

    const committeeData = this.cleanFormData(formValue);

    // Prepare committee update
    const owner = this.importService.viewerSubject();
    const updateCommittee$ = this.committeeService.updateCommittee(committeeUid, committeeData);

    // Invite creation snapshots committee_name/organization_required server-side at POST time, so
    // the committee update must land before invites flush — otherwise a race can bake stale
    // committee metadata into an invite. Sequence rather than run them in parallel.
    updateCommittee$
      .pipe(
        switchMap((committee) => this.flushMemberUpdates(committeeUid, owner).pipe(map((members) => ({ committee, members })))),
        finalize(() => this.submitting.set(false))
      )
      .subscribe({
        next: (result: { committee: Committee; members: MemberOperationResult[] }) => {
          const memberResults = result.members;

          // Show success message
          if (memberResults.length > 0) {
            this.showMemberOperationToast(memberResults);
          } else {
            this.messageService.add({
              severity: 'success',
              summary: 'Success',
              detail: `${this.committeeLabel} updated successfully`,
            });
          }
          // A bulk save can outlive the wizard; once the user has left, only report the outcome.
          if (this.destroyRef.destroyed) return;

          // Don't navigate away while any staged item failed — re-entering the wizard would lose
          // it. Prune the items that did succeed so a retry doesn't resubmit them (GH-1608).
          if (memberResults.some((memberResult) => !memberResult.success)) {
            this.failedDeleteUids.set(
              memberResults.filter((memberResult) => memberResult.type === 'delete' && !memberResult.success).map((memberResult) => memberResult.identifier)
            );
            this.membersManager()?.pruneSucceeded(this.computeSucceededOperations(memberResults));
            return;
          }

          // Navigate back to committees list
          this.router.navigate(['/groups']);
        },
        error: (err: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: getHttpErrorDetail(err, `Failed to update ${this.committeeLabel.toLowerCase()}. Please try again.`),
          });
        },
      });
  }

  // Private methods
  private initializeCommittee() {
    return toSignal(
      this.route.paramMap.pipe(
        switchMap((params) => {
          const committeeId = params.get('id');
          if (committeeId) {
            this.mode.set('edit');
            this.committeeId.set(committeeId);
            return this.committeeService.getCommittee(committeeId);
          }

          this.mode.set('create');
          return of(null);
        })
      ),
      { initialValue: null }
    );
  }

  /**
   * Maps the loaded committee to the {@link EntityWithProject} shape consumed by
   * syncEntityProjectContext — pre-enrichment payloads can lack the project fields entirely,
   * so absent values map to null there (Committee already carries `uid`, so no id remap is needed).
   */
  private initializeCommitteeEntityContext(): Signal<EntityWithProject | null> {
    return computed(() => {
      const committee = this.committee();
      if (!committee) {
        return null;
      }
      return {
        uid: committee.uid,
        project_uid: committee.project_uid,
        project_slug: committee.project_slug,
        project_name: committee.project_name,
        foundation_name: committee.foundation_name,
        is_foundation: committee.is_foundation ?? null,
      };
    });
  }

  /**
   * Fallback context sync for when the BFF project enrichment failed (the detail payload has
   * `project_uid` but no `project_slug`): resolve the project by uid and set context from it.
   * `getProject(uid, false)` — `current: false` so the fetch doesn't clobber ProjectService's
   * shared `project` state — resolves to null on failure, so a failed fallback leaves the
   * (stale) context untouched rather than erroring the page. (There is no fresh-detail last resort: `getCommitteeDetail` does
   * support `skipCache`, but a refetch cannot recover a missing `project_slug` — the BFF's
   * committee enrichment resolves the project through the same relation-gated `/projects/:uid`
   * GET this fallback already tried, unlike meeting enrichment's ungated query-service lookup.)
   *
   * Runs whenever the payload lacks `project_slug`, even when the uid already matches the active
   * context: the lookup is also what corrects the lens *kind* via `computeIsFoundation`. As in
   * syncEntityProjectContext, NavigationEnd re-applies the correction: query-param step
   * navigations re-assert the route's declared kind via syncLensFromRoute without re-running
   * guards. The re-apply hits the shareReplay-cached getProject, so it costs no extra request.
   */
  private initCommitteeContextFallback(): void {
    const unresolvedEntity$ = toObservable(this.committeeEntityContext).pipe(
      distinctUntilChanged((a, b) => a?.uid === b?.uid && a?.project_uid === b?.project_uid)
    );
    const navigationReapply$ = this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.committeeEntityContext())
    );
    merge(unresolvedEntity$, navigationReapply$)
      .pipe(
        filter((entity): entity is EntityWithProject => !!entity?.project_uid && !entity.project_slug),
        switchMap((entity) => this.projectService.getProject(entity.project_uid, false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((project) => {
        if (!project) {
          // Relation-gated or failed lookup — nothing more to try; the context self-corrects on
          // the next navigation once the detail payload carries its slug again.
          return;
        }
        const context: ProjectContext = { uid: project.uid, name: project.name, slug: project.slug };
        // Mirror syncEntityProjectContext: only write ?project= to the URL when already present.
        const syncUrl = 'project' in this.router.parseUrl(this.router.url).queryParams;
        applyEntityProjectContext(this.projectContextService, context, computeIsFoundation(project), syncUrl);
      });
  }

  /** Applies a create link's category once persona detection settles, then clears selections that become unavailable. Edit preserves saved categories. */
  private initCategoryFromUrl(): void {
    const category = this.route.snapshot.queryParamMap.get('category');
    if (this.route.snapshot.paramMap.has('id')) {
      return;
    }
    const personaState = computed(() => ({ loaded: this.personaService.personaLoaded(), persona: this.personaService.currentPersona() }));
    let initialized = false;
    toObservable(personaState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ loaded, persona }) => {
        if (!loaded) return;
        const control = this.form.get('category');
        const categories = getSelectableCommitteeCategories(persona);
        if (!initialized) {
          initialized = true;
          // A user may have picked a category while detection was pending; do not overwrite it.
          if (!control?.value && category && categories.some((option) => option.value === category)) {
            control?.setValue(category);
          }
        }
        if (control?.value && !categories.some((option) => option.value === control.value)) {
          control.setValue('');
        }
      });
  }

  /**
   * Access predicate for evictOnWriteAccessLoss — mirrors writerGuard's committees standard
   * (project writer only: 'committees' is not in COMMITTEE_WRITE_FEATURES, so no committee-writer
   * leg, and meetingCoordinator doesn't apply to this feature) so the context switch to the
   * committee's project doesn't evict guard-admitted users.
   *
   * In edit mode the leg keys off the COMMITTEE's own project (slug, falling back to uid — the
   * BFF getProject route sniffs UUIDs), the same target writerGuard authorized against. Keying
   * off activeContext instead would evaluate the stale cookie-restored boot context, and its
   * false could win the race against syncEntityProjectContext's correction (a cached boot project
   * resolves faster than the committee fetch that triggers the switch). Create mode has no
   * committee, so the guard-checked active context (?project=) is the key.
   *
   * The leg is pending (undefined) until its first resolution, and the predicate stays
   * provisionally true while pending — writerGuard already authorized this navigation, so an
   * unresolved leg is not an access-lost signal.
   */
  private initWriteAccess(): Signal<boolean> {
    const editCommitteeId = this.route.snapshot.paramMap.get('id');
    const projectKey$: Observable<string | null | undefined> = editCommitteeId
      ? toObservable(this.committee).pipe(
          map((committee) => {
            if (!committee) {
              // Pending — in edit mode the authorization target comes from the committee itself.
              return undefined;
            }
            // Mirror writerGuard's resolution order via the shared helper — when the guard and
            // the reactive access signals each carried their own copy, drift evicted admitted
            // users. The active-context fallback covers a committee carrying neither slug nor uid
            // (the manage component owns that error path).
            return resolveEntityWriteSlug(committee, this.projectContextService.activeContext()?.slug ?? null);
          })
        )
      : toObservable(this.projectContextService.activeContext).pipe(map((ctx) => ctx?.slug ?? null));

    const projectAccess = toSignal(
      projectKey$.pipe(
        filter((key): key is string | null => key !== undefined),
        distinctUntilChanged(),
        switchMap((key) => {
          if (!key) {
            return of(false);
          }
          return this.projectService.getProject(key, false).pipe(
            map((project) => project?.writer === true),
            catchError(() => of(false))
          );
        })
      )
      // No initialValue: undefined doubles as the leg's pending state (see the doc above).
    );
    return computed(() => projectAccess() !== false);
  }

  private populateFormWithCommitteeData(committee: Committee): void {
    this.form.patchValue({
      name: committee.name,
      category: committee.category,
      description: committee.description,
      parent_uid: committee.parent_uid,
      business_email_required: committee.business_email_required,
      enable_voting: committee.enable_voting,
      is_audit_enabled: committee.is_audit_enabled,
      public: committee.public,
      display_name: committee.display_name,
      chat_channel: committee.chat_channel ?? null,
      sso_group_enabled: committee.sso_group_enabled,
      sso_group_name: committee.sso_group_name,
      website: committee.website,
      repository: committee.repository ?? null,
      join_mode: committee.join_mode || 'invite_only',
      member_visibility: committee.member_visibility || 'hidden',
      show_meeting_attendees: committee.show_meeting_attendees || false,
      members_can_view_social_listening: committee.members_can_view_social_listening || false,
    });
  }

  private createCommitteeFormGroup(): FormGroup {
    return new FormGroup({
      // Step 1: Category Selection
      category: new FormControl('', [Validators.required]),

      // Step 2: Basic Info
      name: new FormControl('', [Validators.required]),
      description: new FormControl(''),
      parent_uid: new FormControl(null),
      display_name: new FormControl(''),
      website: new FormControl('', [Validators.pattern(/^https?:\/\/.+\..+/)]),

      // Step 3: Settings
      // chat_channel is bound by the settings step's Chat Channel card (shared with
      // committee-settings-tab, whose form declares it) — without the control here the
      // formControlName setup dereferences null and the field silently drops out of the
      // create/update payload (GH-1566 review).
      chat_channel: new FormControl(null),
      repository: new FormControl<string | null>(null, groupLinkUrl()),
      business_email_required: new FormControl(false),
      enable_voting: new FormControl(false),
      is_audit_enabled: new FormControl(false),
      public: new FormControl(false),
      sso_group_enabled: new FormControl(false),
      sso_group_name: new FormControl(''),
      join_mode: new FormControl('invite_only'),
      member_visibility: new FormControl('hidden'),
      show_meeting_attendees: new FormControl(false),
      members_can_view_social_listening: new FormControl(false),
    });
  }

  private resolveDisplayName(): string {
    const { name, display_name } = this.form.value;
    const original = this.committee();
    // A name-derived value loaded into the form is not an explicit alias.
    // Let it follow a rename, while preserving distinct aliases and edits.
    if (!display_name || (original && display_name === original.display_name && original.display_name === original.name)) {
      return name;
    }
    return display_name;
  }

  private validateStagedMemberRequirements(): boolean {
    // Edit saves the live draft; Done in create mode only saves members of the already-created group.
    const requirements = this.organizationRequirements();
    const invalid = this.memberUpdates()
      .toAdd.map((member) => ({ member, missing: getMissingCommitteeMemberRequirements(member, requirements) }))
      .find(({ missing }) => missing.length > 0);
    if (!invalid) return true;

    this.messageService.add({
      severity: 'error',
      summary: 'Member Details Required',
      detail: `Edit ${invalid.member.email} on Add Members and complete: ${invalid.missing.join(', ')}. Your changes have not been saved.`,
      life: 8000,
    });
    return false;
  }

  private cleanFormData(formData: Record<string, unknown>): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};

    Object.keys(formData).forEach((key) => {
      const value = formData[key];
      if (typeof value === 'string' && value.trim() === '') {
        cleaned[key] = null;
      } else {
        cleaned[key] = value;
      }
    });

    // The toggle is hidden for non-Board groups, so never save a value the user can no longer see.
    if ('members_can_view_social_listening' in cleaned) {
      cleaned['members_can_view_social_listening'] =
        canGroupGrantSocialListening(formData['category'] as string | undefined) && cleaned['members_can_view_social_listening'] === true;
    }

    return cleaned;
  }

  private handleCreateSuccess(committee: Committee): void {
    this.createdCommitteeRequirements.set({
      enable_voting: committee.enable_voting ?? false,
      business_email_required: committee.business_email_required ?? false,
    });
    this.submitting.set(false);
    this.committeeId.set(committee.uid);

    this.messageService.add({
      severity: 'success',
      summary: 'Success',
      detail: `${this.committeeLabel} created successfully`,
    });

    // Navigate to step 4 (Add Members)
    this.nextStep();
  }

  private handleCommitteeSuccess(action: 'created' | 'updated'): void {
    this.submitting.set(false);

    this.messageService.add({
      severity: 'success',
      summary: 'Success',
      detail: `${this.committeeLabel} ${action} successfully`,
    });

    if (this.isEditMode()) {
      // In edit mode, navigate to step 4 for members
      this.router.navigate([], { queryParams: { step: this.formSteps.ADD_MEMBERS }, queryParamsHandling: 'merge' });
    } else {
      this.router.navigate(['/groups']);
    }
  }

  private handleCommitteeError(operation: 'create' | 'update', err: HttpErrorResponse): void {
    this.submitting.set(false);

    this.messageService.add({
      severity: 'error',
      summary: 'Error',
      detail: getHttpErrorDetail(err, `Failed to ${operation} ${this.committeeLabel.toLowerCase()}. Please try again.`),
    });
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
    switch (step) {
      case this.formSteps.CATEGORY:
        // Create checks read the current persona synchronously too, before the normalization stream settles.
        if (!this.isEditMode()) {
          return (
            this.personaService.personaLoaded() &&
            getSelectableCommitteeCategories(this.personaService.currentPersona()).some((option) => option.value === this.form.get('category')?.value)
          );
        }
        return !!(this.form.get('category')?.value && this.form.get('category')?.valid);

      case this.formSteps.BASIC_INFO:
        // Name is required
        return !!(this.form.get('name')?.value && this.form.get('name')?.valid);

      case this.formSteps.SETTINGS:
        // Every setting is optional; only a filled-in repository must be a valid URL.
        return !!this.form.get('repository')?.valid;

      case this.formSteps.ADD_MEMBERS:
        // Members step is optional
        return true;

      default:
        return false;
    }
  }

  private getStepTitle(step: number): string {
    const index = step - 1;
    if (index < 0 || index >= this.stepTitles.length) {
      return '';
    }
    return this.stepTitles[index];
  }

  private scrollToStepper(): void {
    const committeeManage = document.getElementById('committee-manage');
    if (committeeManage) {
      const elementTop = committeeManage.getBoundingClientRect().top + window.pageYOffset;
      window.scrollTo({
        top: elementTop - 100,
        behavior: 'smooth',
      });
    }
  }

  private generateGroupName(): void {
    const category = this.form.get('category')?.value;
    const currentName = this.form.get('name')?.value;

    // Only auto-generate if category is selected and name is empty
    if (category && (!currentName || currentName.trim() === '')) {
      this.form.get('name')?.setValue(category);
    }
  }

  /** Resolve once per save so every write uses the same group UUID, even after a slug change. */
  private resolveCommitteeWriteUid(): string | null {
    const routeId = this.committeeId();
    if (!this.isEditMode()) {
      return routeId;
    }
    const committee = this.committee();
    if (!routeId || !committee?.uid) {
      return null;
    }
    const normalizedId = routeId.toLowerCase();
    if (normalizedId !== committee.uid.toLowerCase() && normalizedId !== committee.sso_group_name?.toLowerCase()) {
      return null;
    }
    return committee.uid;
  }

  private buildMemberOperations(committeeId: string, memberUpdates: MemberPendingChanges, ownsSave: () => boolean) {
    const operations: ReturnType<typeof this.createMemberOperation>[] = [];

    // Each factory is deferred and checks the owner before sending the next write.
    for (const memberId of memberUpdates.toDelete) {
      operations.push(this.createMemberOperation('delete', memberId, () => this.committeeService.deleteCommitteeMember(committeeId, memberId), ownsSave));
    }
    for (const update of memberUpdates.toUpdate) {
      operations.push(
        this.createMemberOperation('update', update.uid, () => this.committeeService.updateCommitteeMember(committeeId, update.uid, update.changes), ownsSave)
      );
    }

    // Manual and self additions are created one by one; CSV imports are saved in bulk afterwards (#5529).
    const csvAdds = memberUpdates.toAdd.filter((member) => member.importSource === 'csv');
    for (const member of memberUpdates.toAdd.filter((staged) => staged.importSource !== 'csv')) {
      const { createOptions, pendingInviteUids = [], ...payload } = member;
      // Client-only staging origins must not reach the native API.
      delete payload.isSelfAddition;
      delete payload.importSource;
      operations.push(
        this.createMemberOperation(
          'add',
          member.email,
          () => this.committeeService.createCommitteeMember(committeeId, payload, createOptions),
          ownsSave,
          (createdMember) => createdMember
        ).pipe(switchMap((result) => this.revokeStagedInvites(committeeId, pendingInviteUids, result, ownsSave)))
      );
    }

    // One bulk request applies one notification choice, so rows are grouped by their own import's toggle.
    const csvGroups = new Map<boolean, StagedCommitteeMemberRequest[]>();
    for (const member of csvAdds) {
      const skipNotification = member.createOptions?.skipNotification ?? false;
      csvGroups.set(skipNotification, [...(csvGroups.get(skipNotification) ?? []), member]);
    }
    for (const [skipNotification, members] of csvGroups) {
      operations.push(this.buildCsvImportOperation(committeeId, skipNotification, members, ownsSave));
    }

    return operations;
  }

  /**
   * Saves one notification group of staged CSV rows through the import service's bulk run, with its
   * pauses, uncertain-outcome resubmission and invite cleanup, then reports one result per row.
   * A run that never starts or is discarded reports every row as failed, so it stays staged for retry.
   */
  private buildCsvImportOperation(
    committeeId: string,
    skipNotification: boolean,
    members: StagedCommitteeMemberRequest[],
    ownsSave: () => boolean
  ): Observable<MemberOperationResult> {
    return defer(() => {
      if (!ownsSave()) return EMPTY;
      return this.importService.runStaged({
        committeeUid: committeeId,
        committeeName: this.committee()?.name ?? '',
        skipNotification,
        members: members.map(({ pendingInviteUids = [], ...payload }) => {
          // Client-only staging fields must not reach the native API.
          delete payload.createOptions;
          delete payload.isSelfAddition;
          delete payload.importSource;
          const key = `${committeeId}:${payload.email.trim().toLowerCase()}`;
          return { payload, pendingInviteUids, ...(this.uncertainCsvMembers.has(key) ? { uncertain: true } : {}) };
        }),
      });
    }).pipe(
      defaultIfEmpty(null),
      concatMap((rows) => {
        if (!rows) return from(members.map((member): MemberOperationResult => ({ type: 'add', identifier: member.email, success: false })));

        // Retain every settled outcome before lookups can buffer rows or lose save ownership.
        for (const row of rows) {
          const key = `${committeeId}:${row.normalizedEmail}`;
          if (row.uncertain || row.unconfirmedAddition) this.uncertainCsvMembers.add(key);
          if (row.status === 'added') {
            this.uncertainCsvMembers.delete(key);
            this.confirmedCsvMembers.add(key);
          }
        }
        return from(rows).pipe(mergeMap((row) => this.toCsvOperationResult(committeeId, row, ownsSave), COMMITTEE_INVITE_CONCURRENCY));
      })
    );
  }

  /**
   * Only confirmed additions and skipped rows (people already in the group, or duplicates of another row
   * in the same request) count as saved; any other outcome stays staged. A saved row is promoted out of the
   * staged list only when its member record is available, otherwise it stays listed and a retry skips it again.
   */
  private toCsvOperationResult(committeeId: string, row: MemberImportRow, ownsSave: () => boolean): Observable<MemberOperationResult> {
    const result: MemberOperationResult = { type: 'add', identifier: row.normalizedEmail, success: false };
    if (!ownsSave()) return of(result);
    const key = `${committeeId}:${row.normalizedEmail}`;
    let saved: MemberOperationResult;
    if (row.status === 'added') {
      saved = { ...result, success: true, createdMember: row.member, cleanupWarning: !!row.cleanupWarning };
    } else if (row.status === 'skipped') {
      saved = { ...result, success: true };
      if (row.conflict && !this.confirmedCsvMembers.has(key)) {
        // Presence after a lost response does not prove which request applied their details.
        saved = row.unconfirmedAddition ? { ...saved, unconfirmedAddition: true } : { ...saved, alreadyMember: true };
      }
    } else {
      return of(result);
    }
    if (saved.createdMember || !row.memberUid) return of(saved);

    // Best effort for both confirmed additions and existing members; keep uncertainty until promotion.
    return this.committeeService.getCommitteeMember(committeeId, row.memberUid).pipe(
      map((member) => {
        if (!ownsSave()) return result;
        if (!member) return saved;
        return { ...saved, createdMember: member };
      }),
      catchError((error: HttpErrorResponse) => {
        if (!ownsSave()) return of(result);
        console.error('Existing member lookup failed', { status: error.status });
        return of(saved);
      })
    );
  }

  /** Cleanup is best-effort: a failed revoke must never put a successfully-created member back in toAdd. */
  private revokeStagedInvites(
    committeeId: string,
    inviteUids: string[],
    result: MemberOperationResult,
    ownsSave: () => boolean
  ): Observable<MemberOperationResult> {
    if (!result.success || inviteUids.length === 0) {
      return of(result);
    }
    return from(inviteUids).pipe(
      concatMap((uid) =>
        defer(() => {
          if (!ownsSave()) return of(false);
          return this.committeeService.revokeCommitteeInvite(committeeId, uid).pipe(
            map(() => true),
            catchError((error: HttpErrorResponse) => {
              console.error('Staged member invitation cleanup failed', { status: error.status });
              return of(false);
            })
          );
        })
      ),
      toArray(),
      map((outcomes) => ({ ...result, cleanupWarning: outcomes.some((success) => !success) }))
    );
  }

  /**
   * Flush every staged member change. Deletes, updates, manual adds and then CSV imports run
   * sequentially (member mutations may have ordering requirements); CSV imports are saved in bulk,
   * one notification group at a time (#5529). Staged bulk email invites — deferred until wizard
   * completion (LFXV2-2606) — then run with the same bounded concurrency as the immediate-send
   * invite path (COMMITTEE_INVITE_CONCURRENCY), after the member mutations finish.
   */
  private flushMemberUpdates(committeeId: string, owner = this.importService.viewerSubject()): Observable<MemberOperationResult[]> {
    const memberUpdates = this.memberUpdates();
    const ownsSave = (): boolean => !!owner && this.importService.viewerSubject() === owner;

    const memberOperations = this.buildMemberOperations(committeeId, memberUpdates, ownsSave);
    const memberOps$ = memberOperations.length > 0 ? concat(...memberOperations) : EMPTY;

    const invites = memberUpdates.toInvite;
    const inviteOps$ =
      invites.length > 0
        ? from(invites).pipe(
            mergeMap(
              (invite) =>
                this.createMemberOperation('invite', invite.invitee_email, () => this.committeeService.createCommitteeInvite(committeeId, invite), ownsSave),
              COMMITTEE_INVITE_CONCURRENCY
            )
          )
        : EMPTY;

    return concat(memberOps$, inviteOps$).pipe(toArray());
  }

  private createMemberOperation<T>(
    type: MemberOperationType,
    identifier: string,
    operation: () => Observable<T>,
    ownsSave: () => boolean,
    captureMember?: (result: T) => CommitteeMember
  ): Observable<MemberOperationResult> {
    return defer(() => {
      if (!ownsSave()) return of({ type, identifier, success: false });
      return operation().pipe(
        switchMap((result) => of({ type, identifier, success: true, createdMember: captureMember?.(result) })),
        catchError(() => of({ type, identifier, success: false }))
      );
    });
  }

  /** Groups the identifiers of successfully-flushed operations so the members-manager child can prune them (GH-1608). */
  private computeSucceededOperations(results: MemberOperationResult[]): SucceededMemberOperations {
    const succeeded = results.filter((result) => result.success);

    return {
      addedMembers: new Map(
        succeeded.flatMap((result) =>
          result.type === 'add' && result.createdMember ? [[(result.identifier ?? '').trim().toLowerCase(), result.createdMember] as const] : []
        )
      ),
      updatedUids: new Set(succeeded.filter((result) => result.type === 'update').map((result) => result.identifier)),
      deletedUids: new Set(succeeded.filter((result) => result.type === 'delete').map((result) => result.identifier)),
      invitedEmails: new Set(succeeded.filter((result) => result.type === 'invite').map((result) => (result.identifier ?? '').trim().toLowerCase())),
    };
  }

  private showMemberOperationToast(results: MemberOperationResult[]): void {
    const totalSuccess = results.filter((result) => result.success).length;
    const totalFailed = results.filter((result) => !result.success).length;
    const totalOperations = totalSuccess + totalFailed;
    const inviteOps = results.filter((result) => result.type === 'invite').length;
    const memberOps = results.length - inviteOps;
    // A batch that mixes member mutations with invites shouldn't be mislabeled as one or the
    // other — use neutral wording rather than reporting invites as "member(s) updated".
    const isMixed = memberOps > 0 && inviteOps > 0;
    const { noun, verb, failVerb } = this.describeOperationWording(memberOps, inviteOps);

    if (totalSuccess === totalOperations) {
      // All successful
      const detail =
        memberOps > 0 && !isMixed ? `${this.committeeLabel} and ${totalSuccess} ${noun} ${verb} successfully` : `${totalSuccess} ${noun} ${verb} successfully`;
      this.messageService.add({ severity: 'success', summary: 'Success', detail });
    } else if (totalSuccess > 0 && totalFailed > 0) {
      // Partial success
      this.messageService.add({
        severity: 'warn',
        summary: 'Partial Success',
        detail: `${totalSuccess} ${noun} ${verb} successfully, ${totalFailed} failed`,
      });
    } else if (totalFailed === totalOperations) {
      // All failed
      this.messageService.add({
        severity: 'error',
        summary: 'Operation Failed',
        detail: `Failed to ${failVerb} ${totalFailed} ${noun}`,
      });
    }
    const cleanupWarnings = results.filter((result) => result.cleanupWarning).length;
    if (cleanupWarnings > 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Pending Invitation Cleanup',
        detail: `${cleanupWarnings} added member(s) still have pending invitations that could not be revoked. Revoke them from the Pending tab.`,
        life: 10000,
      });
    }
    const alreadyMembers = results.filter((result) => result.alreadyMember).length;
    if (alreadyMembers > 0) {
      this.messageService.add({
        severity: 'info',
        summary: 'Already Members',
        detail: `${alreadyMembers} imported member(s) were already in the ${this.committeeLabel.toLowerCase()}; their CSV details were not applied.`,
      });
    }
    const unconfirmedAdditions = results.filter((result) => result.unconfirmedAddition).length;
    if (unconfirmedAdditions > 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Unconfirmed Additions',
        detail: `${unconfirmedAdditions} imported member(s) are in the ${this.committeeLabel.toLowerCase()}, but an earlier attempt could not be confirmed, so their CSV details may not have been applied. Review their pending invitations from the Pending tab.`,
        life: 10000,
      });
    }
  }

  /** Wording varies by batch composition: pure member changes, pure invites, or a mix of both. */
  private describeOperationWording(memberOps: number, inviteOps: number): { noun: string; verb: string; failVerb: string } {
    if (memberOps > 0 && inviteOps > 0) {
      return { noun: 'update(s)', verb: 'processed', failVerb: 'process' };
    }
    if (inviteOps > 0) {
      return { noun: 'invitation(s)', verb: 'sent', failVerb: 'send' };
    }
    return { noun: 'member(s)', verb: 'updated', failVerb: 'update' };
  }
}
