// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';
import {
  COMMITTEE_LABEL,
  OPEN_VOTE_CONFIRMATION,
  VOTE_COMMENT_PROMPT_MAX_LENGTH,
  VOTE_DEFAULT_CLOSE_TIME,
  VOTE_DEFAULT_ELIGIBLE_PARTICIPANTS,
  VOTE_LABEL,
  VOTE_MAJORITY_DEFAULT_QUORUM,
  VOTE_MAJORITY_DEFAULT_THRESHOLD,
  VOTE_MAJORITY_PERCENT_MAX,
  VOTE_MAJORITY_PERCENT_MIN,
  VOTE_MEEK_STV_DEFAULT_SEATS,
  VOTE_MEEK_STV_MAX_SEATS,
  VOTE_MEEK_STV_MIN_SEATS,
  VOTE_QUESTION_MIN_LENGTH,
  VOTE_STALE_WRITE_MESSAGE,
  VOTE_TITLE_MAX_LENGTH,
  VOTE_TOTAL_STEPS,
} from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeReference,
  EntityWithProject,
  Vote,
  VoteBasicsDefaults,
  VoteEligibleVoterCountState,
  VoteFormValue,
  VoteMajorityRuleChoice,
} from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import {
  buildCreateVoteRequest,
  buildDraftUpdateVoteRequest,
  buildDraftVoteRequest,
  buildUpdateVoteRequest,
  buildVoteBasicsDefaults,
  countEligibleVoters,
  eligibleVoterMinimum,
  getDefaultVoteCloseDate,
  getUserTimezone,
  isRankedPollType,
  mapVoteToCloneFormValue,
  mapVoteToFormValue,
  markFormControlsAsTouched,
  meekStvSeatsOptionsMessage,
  parseVoteMethodParam,
} from '@lfx-one/shared/utils';
import {
  majorityRulesValidator,
  maxCodePointsValidator,
  meekStvSeatsValidator,
  trimmedMinLength,
  trimmedRequired,
  validCommitteeReference,
  validTimeFormat,
  voteDeadlineValidator,
} from '@lfx-one/shared/validators';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { VoteService } from '@services/vote.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { StepperModule } from 'primeng/stepper';
import { catchError, combineLatest, distinctUntilChanged, filter, forkJoin, map, Observable, of, startWith, switchMap, take, tap } from 'rxjs';

import { VoteBasicsComponent } from '../components/vote-basics/vote-basics.component';
import { VoteQuestionComponent } from '../components/vote-question/vote-question.component';
import { VoteReviewComponent } from '../components/vote-review/vote-review.component';
import { evictOnWriteAccessLoss } from '@shared/utils/evict-on-write-access-loss.util';
import { syncEntityProjectContext, syncEntityProjectContextFallback } from '@shared/utils/entity-project-context.util';
import { resolveEntityWriteSlug } from '@shared/utils/write-access.util';

@Component({
  selector: 'lfx-vote-manage',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonComponent,
    MessageComponent,
    ConfirmDialogModule,
    StepperModule,
    VoteBasicsComponent,
    VoteQuestionComponent,
    VoteReviewComponent,
  ],
  templateUrl: './vote-manage.component.html',
  styleUrl: './vote-manage.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteManageComponent {
  // Private injections
  private readonly router = inject(Router);
  /** The vote's ETag as read together with the body the form was built from; sent as `If-Match` so a save after someone else's is refused. */
  private voteEtag: string | null = null;
  private readonly route = inject(ActivatedRoute);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly voteService = inject(VoteService);
  private readonly committeeService = inject(CommitteeService);
  private readonly projectService = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  // Committee context — when navigated from a committee tab with ?committee_uid=
  public readonly committeeContext = signal<Committee | null>(null);

  // Protected constants
  public readonly totalSteps = VOTE_TOTAL_STEPS;
  public readonly committeeLabel = COMMITTEE_LABEL;
  public readonly voteLabel = VOTE_LABEL;

  // Form
  public readonly form = signal<FormGroup>(this.createFormGroup());

  // Simple WritableSignals
  public readonly mode = signal<'create' | 'edit'>('create');
  public readonly voteId = signal<string | null>(null);
  public readonly submitting = signal<boolean>(false);
  public readonly confirmingOpenVote = signal<boolean>(false);
  public readonly loading = signal<boolean>(false);
  // Clone mode never populates `vote` (route has no :id, see initVote) — this carries the fetched
  // source vote's own project/foundation context for entity-context sync and project-UID resolution.
  private readonly cloneSourceVote = signal<Vote | null>(null);
  private readonly internalStep = signal<number>(1);
  // Group-based title/description last written by initGroupBasicsDefaults, and the form instance it went into —
  // a clone -> create transition swaps the form, which must not inherit the old form's seed (#6104).
  private readonly seededForm = signal<FormGroup | null>(null);
  private readonly seededBasics = signal<VoteBasicsDefaults | null>(null);
  // Reactive, not a snapshot read — the rail's Create Vote dialog can navigate this reused component
  // to a new ?committee_uid= without a full reload (GH-3781); a one-time read would leave writeAccess's
  // committee leg and initCommitteeContext() pinned to whatever group was active when the route first matched.
  private readonly committeeUidFromUrl: Signal<string | null> = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('committee_uid'))), {
    initialValue: this.route.snapshot.queryParamMap.get('committee_uid'),
  });

  // Complex computed/toSignal signals
  public readonly isEditMode: Signal<boolean> = this.initIsEditMode();
  public readonly vote: Signal<Vote | null> = this.initVote();
  public readonly project: Signal<ReturnType<typeof this.projectContextService.selectedProject>> = this.initProject();
  public readonly formValue: Signal<Record<string, unknown>> = this.initFormValue();
  public readonly canGoPrevious: Signal<boolean> = this.initCanGoPrevious();
  public readonly canGoNext: Signal<boolean> = this.initCanGoNext();
  public readonly isFirstStep: Signal<boolean> = this.initIsFirstStep();
  public readonly isLastStep: Signal<boolean> = this.initIsLastStep();
  public currentStep: Signal<number> = this.initCurrentStep();
  public readonly isDraftSavable: Signal<boolean> = this.initIsDraftSavable();
  /** Eligible voters for Condorcet IRV, Meek STV, or Majority — fetched only while one of those methods and a group are both selected. */
  public readonly eligibleVoterCountState: Signal<VoteEligibleVoterCountState> = this.initEligibleVoterCountState();
  /** False while a Condorcet IRV or Meek STV count is loading or below its minimum; a failed count never blocks, and Majority is advisory (#6488). */
  public readonly meetsVoterMinimum: Signal<boolean> = this.initMeetsVoterMinimum();
  /** Loaded Meek STV shortfalls reach onSubmit for an explanation; loading and other methods stay blocked. */
  public readonly blocksOpenForVoterMinimum: Signal<boolean> = this.initBlocksOpenForVoterMinimum();
  /** Step 2 warning naming the Meek STV questions that need more options than seats (#6630); null otherwise. */
  public readonly seatsOptionsMessage: Signal<string | null> = this.initSeatsOptionsMessage();
  /** True while step 1's title / description still hold the group-based default seeded into this form (#6104). */
  public readonly prefilledTitle: Signal<boolean> = this.initPrefilledBasic('title');
  public readonly prefilledDescription: Signal<boolean> = this.initPrefilledBasic('description');
  private readonly voteEntityContext: Signal<EntityWithProject | null> = this.initVoteEntityContext();
  private readonly accessLegs = this.initWriteAccess();
  private readonly writeAccess: Signal<boolean> = this.accessLegs.optimistic;
  // Strict counterpart to `writeAccess`: collapses a pending leg to false instead of true. `writeAccess`
  // stays optimistic so an organizer isn't evicted mid-flicker while a leg re-resolves, but submission
  // authorization must fail closed on "not yet confirmed" rather than trust an unresolved check — a
  // provisionally-true `writeAccess()` is not proof that the current project is actually write-authorized
  // (GH-3781 review: dealako, "Confirmed cross-tenant authorization bypass").
  private readonly resolvedWriteAccess: Signal<boolean> = this.accessLegs.resolved;

  public constructor() {
    this.initCommitteeContext();
    this.initCloneFromQuery();
    this.initPollTypeFromQuery();
    this.initGroupBasicsDefaults();
    evictOnWriteAccessLoss(this.writeAccess);

    // Context-less edit links land in the VOTE's project (not the cookie-restored one);
    // preferEntityKind picks the context slot from the vote's own is_foundation (see the util's doc).
    // canonicalizeRoute then rewrites a wrong-tier URL (/project/* vs /foundation/*) to match it.
    syncEntityProjectContext(this.voteEntityContext, this.projectContextService, this.router, this.destroyRef, {
      preferEntityKind: true,
      canonicalizeRoute: true,
    });
    syncEntityProjectContextFallback(this.voteEntityContext, this.projectService, this.projectContextService, this.router, this.destroyRef, {
      entityKind: 'vote',
      freshFetch: (uid) => this.voteService.fetchVote(uid, { skipCache: true }),
      canonicalizeRoute: true,
    });

    // Navigation away with the dialog undecided (or after a failed submit): the state-guarded
    // discard cleans up only a still-pending speculation — after accept the service-owned chain
    // completes the open on its own (GH-2826).
    this.destroyRef.onDestroy(() => this.voteService.discardSpeculativeVote());
  }

  public nextStep(): void {
    const next = this.currentStep() + 1;
    if (next <= this.totalSteps && this.canNavigateToStep(next)) {
      if (this.isEditMode()) {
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
      } else {
        // In create mode, allow backwards navigation freely
        // For forward navigation, validate that we can navigate to that step
        if (step <= this.currentStep() || this.canNavigateToStep(step)) {
          this.internalStep.set(step);
        }
      }
    }
  }

  public onCancel(): void {
    this.navigateBack();
  }

  public onSaveAsDraft(): void {
    if (this.submitting() || this.blockUnavailableCreateMethod()) {
      return;
    }

    if (!this.isDraftSavable()) {
      this.markDraftRequiredFieldsAsTouched();
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot save draft',
        detail: `Please enter a title and select a ${this.committeeLabel.singular.toLowerCase()} before saving this ${this.voteLabel.singular.toLowerCase()} as a draft.`,
      });
      return;
    }

    // Draft save skips the step-2 form gate, so over-length comment prompts must be caught here.
    const commentPromptsArray = this.form().get('commentPrompts') as FormArray;
    const invalidPromptGroups = commentPromptsArray.controls.filter((commentPromptGroup) => !(commentPromptGroup as FormGroup).get('prompt')?.valid);
    if (invalidPromptGroups.length > 0) {
      invalidPromptGroups.forEach((commentPromptGroup) => (commentPromptGroup as FormGroup).get('prompt')?.markAsTouched());
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot save draft',
        detail: `Comment questions cannot be blank and must be ${VOTE_COMMENT_PROMPT_MAX_LENGTH} characters or fewer before saving as a draft.`,
      });
      return;
    }

    // Draft save also skips the step-1 gate, so an invalid Custom quorum or threshold (#6303) must be caught here:
    // the request builders would omit it, and an update with an omitted rule clears the stored one upstream.
    const majorityRuleErrors = this.form().errors?.['majorityRules'];
    if (majorityRuleErrors) {
      if (majorityRuleErrors.quorum) this.form().get('quorum_percentage_custom')?.markAsTouched();
      if (majorityRuleErrors.threshold) this.form().get('winning_threshold_percentage_custom')?.markAsTouched();
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot save draft',
        detail: `A Custom quorum or winning threshold must be a whole number from ${VOTE_MAJORITY_PERCENT_MIN} to ${VOTE_MAJORITY_PERCENT_MAX} before saving as a draft.`,
      });
      return;
    }

    const projectUid = this.resolveAuthorizedProjectUid();
    if (!projectUid) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'No project selected',
      });
      return;
    }

    this.submitting.set(true);

    const formValue = this.form().getRawValue() as VoteFormValue;

    if (this.isEditMode() && this.voteId()) {
      const updateRequest = buildDraftUpdateVoteRequest(formValue, projectUid, this.vote()?.num_winners);
      this.voteService.updateVote(this.voteId()!, updateRequest, this.voteEtag).subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: `${this.voteLabel.singular} updated successfully`,
          });
          this.submitting.set(false);
          this.navigateBack();
        },
        error: (error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: this.updateErrorDetail(error),
          });
          this.submitting.set(false);
        },
      });
    } else {
      const draftRequest = buildDraftVoteRequest(formValue, projectUid);
      this.voteService.createVote(draftRequest).subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: `${this.voteLabel.singular} saved as draft`,
          });
          this.submitting.set(false);
          this.navigateBack();
        },
        error: (error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: `Failed to save ${this.voteLabel.singular.toLowerCase()} as draft: ${error.message || 'Unknown error'}`,
          });
          this.submitting.set(false);
        },
      });
    }
  }

  public onSubmit(): void {
    if (this.submitting() || this.confirmingOpenVote() || this.blockUnavailableCreateMethod()) {
      return;
    }

    // Re-run the clock-based voteDeadlineValidator at the action boundary — Angular caches sync
    // validator results, so a deadline that expired since selection would otherwise read as valid.
    this.form().updateValueAndValidity();

    if (this.form().invalid) {
      this.handleInvalidSubmit();
      return;
    }

    // Edit mode moves freely between steps, so Step 1's voter-minimum gate alone can't stop an Open.
    if (!this.meetsVoterMinimum()) {
      this.showMeekStvVoterMinimumToast();
      this.goToStep(1);
      return;
    }

    // For create mode, show confirmation dialog before opening the vote
    if (!this.isEditMode()) {
      this.confirmingOpenVote.set(true);

      // Speculative create (GH-2826 Design A): fire the plain create at dialog-open, hiding the ~3 s
      // create behind reading time; accept chains onto it, every dismiss path discards via reject.
      const projectUid = this.resolveAuthorizedProjectUid();
      if (projectUid) {
        const speculativeRequest = buildCreateVoteRequest(this.form().getRawValue() as VoteFormValue, projectUid);
        this.voteService
          .beginSpeculativeCreate(speculativeRequest)
          .pipe(take(1), takeUntilDestroyed(this.destroyRef))
          .subscribe({
            error: (error) => {
              // The create failed during reading time — surface it now instead of after
              // commitment. ConfirmationService.close() only hides the dialog (it emits no
              // rejectEvent in PrimeNG 20.4.0), so the reject path's cleanup runs manually here:
              // reset the guard flag so the organizer can retry, and discard the errored record
              // (nothing was created — no compensating delete).
              if (this.confirmingOpenVote()) {
                this.confirmingOpenVote.set(false);
                this.voteService.discardSpeculativeVote();
                this.confirmationService.close();
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: `Failed to create ${this.voteLabel.singular.toLowerCase()}: ${error.message || 'Unknown error'}`,
                });
              }
              // After accept the confirm chain's own error branch shows the same toast.
            },
          });
      }

      this.confirmationService.confirm({
        header: OPEN_VOTE_CONFIRMATION.header,
        message: OPEN_VOTE_CONFIRMATION.message,
        acceptLabel: OPEN_VOTE_CONFIRMATION.acceptLabel,
        rejectLabel: OPEN_VOTE_CONFIRMATION.rejectLabel,
        acceptButtonStyleClass: 'p-button-info p-button-sm',
        rejectButtonStyleClass: 'p-button-text p-button-sm',
        accept: () => {
          this.confirmingOpenVote.set(false);
          this.submitVote();
        },
        reject: () => {
          this.confirmingOpenVote.set(false);
          // Cancel (button, X, Esc — all emit on rejectEvent): compensate the speculative create
          // in the background; the dialog close never waits on the network.
          this.voteService.discardSpeculativeVote();
        },
      });
    } else {
      this.submitVote();
    }
  }

  public isCurrentStepValid(): boolean {
    return this.isStepValid(this.currentStep());
  }

  /**
   * Create a new question FormGroup with default values
   * Uses trimmedRequired and trimmedMinLength validators to ensure whitespace-only values are rejected
   */
  public createQuestionFormGroup(): FormGroup {
    return new FormGroup({
      question: new FormControl('', [trimmedRequired(), trimmedMinLength(VOTE_QUESTION_MIN_LENGTH)]),
      response_type: new FormControl<'single' | 'multiple'>('single', [Validators.required]),
      options: new FormArray([this.createOptionControl(), this.createOptionControl()], [Validators.minLength(2)]),
    });
  }

  /**
   * Create a new option FormControl with trimmed validation
   */
  public createOptionControl(): FormControl<string> {
    return new FormControl('', { validators: [trimmedRequired()], nonNullable: true });
  }

  /**
   * Create a new comment prompt FormGroup with default values
   * Prompt text is required (blank prompts are blocked per #1448) and bounded by VOTE_COMMENT_PROMPT_MAX_LENGTH
   */
  public createCommentPromptFormGroup(): FormGroup {
    return new FormGroup({
      prompt: new FormControl('', { nonNullable: true, validators: [trimmedRequired(), maxCodePointsValidator(VOTE_COMMENT_PROMPT_MAX_LENGTH)] }),
    });
  }

  // Private methods

  /** The toast text for a refused update: a 412 means someone else saved the vote after this form was built, so nothing was saved. */
  private updateErrorDetail(error: { status?: number; message?: string }): string {
    return error?.status === 412 ? VOTE_STALE_WRITE_MESSAGE : `Failed to update ${this.voteLabel.singular.toLowerCase()}: ${error?.message || 'Unknown error'}`;
  }

  /** Navigates back to the committee votes tab or the main votes page. */
  private navigateBack(): void {
    const ctx = this.committeeContext();
    if (ctx) {
      this.router.navigate(['/groups', ctx.uid], { queryParams: { tab: 'votes' } });
    } else {
      this.router.navigate(['/votes']);
    }
  }

  /** Creation availability never prevents editing or opening an existing ranked draft. */
  private blockUnavailableCreateMethod(): boolean {
    const pollType = this.form().getRawValue().poll_type as PollType;
    if (this.isEditMode() || parseVoteMethodParam(pollType) === pollType) {
      return false;
    }
    this.messageService.add({
      severity: 'warn',
      summary: 'Voting method unavailable',
      detail: 'This voting method is coming soon. Select Plurality to create a new vote.',
    });
    return true;
  }

  private submitVote(): void {
    if (this.submitting()) {
      return;
    }

    if (this.blockUnavailableCreateMethod()) {
      this.voteService.discardSpeculativeVote();
      return;
    }

    // Re-run the clock-based voteDeadlineValidator at the request boundary — the confirmation
    // dialog may have been open long enough for a near-future deadline to expire since onSubmit.
    this.form().updateValueAndValidity({ emitEvent: false });
    if (this.form().invalid) {
      // A deadline that expired during the dialog's reading time still cleans up the speculative
      // draft created at dialog-open (GH-2826) — the no-op when no record is pending (edit mode,
      // or no project context at dialog-open) keeps this safe on every invalid-submit path.
      this.voteService.discardSpeculativeVote();
      this.handleInvalidSubmit();
      return;
    }

    const projectUid = this.resolveAuthorizedProjectUid();
    if (!projectUid) {
      // Same discard reasoning as the invalid path above: a pending speculation (if any) must not
      // outlive an accept that cannot proceed.
      this.voteService.discardSpeculativeVote();
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'No project selected',
      });
      return;
    }

    this.submitting.set(true);

    const formValue = this.form().getRawValue() as VoteFormValue;

    if (this.isEditMode() && this.voteId()) {
      const updateRequest = buildUpdateVoteRequest(formValue, projectUid);
      // Update the vote first, then enable it to open immediately
      this.voteService.updateVote(this.voteId()!, updateRequest, this.voteEtag).subscribe({
        next: () => {
          this.voteService.enableVote(this.voteId()!).subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: 'Success',
                detail: `${this.voteLabel.singular} opened successfully`,
              });
              this.submitting.set(false);
              this.voteService.markVoteOpened(this.voteId()!);
              this.navigateBack();
            },
            error: (error) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: `${this.voteLabel.singular} updated but failed to enable: ${error.message || 'Unknown error'}`,
              });
              this.submitting.set(false);
              this.navigateBack();
            },
          });
        },
        error: (error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: this.updateErrorDetail(error),
          });
          this.submitting.set(false);
        },
      });
    } else {
      const createRequest = buildCreateVoteRequest(formValue, projectUid);
      // Speculative create (GH-2826 Design A): the create fired at dialog-open; confirmSpeculativeVote chains
      // the enable onto it (grace-hint echo) and marks the vote opened/created service-side (GH-4007) so
      // both marks survive navigation. takeUntilDestroyed below only guards this component's own
      // toast/navigate reaction — the marking itself already happened inside the service's own subscription.
      this.voteService
        .confirmSpeculativeVote(createRequest)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ opened }) => {
            this.submitting.set(false);
            if (opened) {
              this.messageService.add({
                severity: 'success',
                summary: 'Success',
                detail: `${this.voteLabel.singular} opened successfully`,
              });
            } else {
              this.messageService.add({
                severity: 'warn',
                summary: 'Warning',
                detail: `${this.voteLabel.singular} created — couldn't confirm it opened; check the list`,
              });
            }
            this.navigateBack();
          },
          error: (error) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: `Failed to create ${this.voteLabel.singular.toLowerCase()}: ${error.message || 'Unknown error'}`,
            });
            this.submitting.set(false);
          },
        });
    }
  }

  /**
   * Patches the form with data from a fetched Vote entity.
   * Rebuilds the questions FormArray to match the vote's poll_questions.
   */
  private patchFormWithVote(vote: Vote): void {
    this.patchFormWithValue(mapVoteToFormValue(vote));
    this.applyMethodLock();
  }

  /**
   * Patches the (create-mode) form with a clone of a fetched Vote entity.
   * Rebuilds the questions FormArray to match the source vote's poll_questions.
   */
  private patchFormWithClonedVote(vote: Vote): void {
    const fallbackTimezone = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';
    this.patchFormWithValue(mapVoteToCloneFormValue(vote, Date.now(), fallbackTimezone));
  }

  /** Resolves the project to submit against, verified against the project writeAccess actually
   *  authorized. A clone whose own project diverges from the synced active context fails closed
   *  rather than silently submitting into a project the organizer wasn't granted (GH-3781). */
  private resolveAuthorizedProjectUid(): string | null {
    const editProjectUid = this.vote()?.project_uid;
    if (editProjectUid) {
      return editProjectUid;
    }
    const activeProjectUid = this.project()?.uid ?? null;
    const cloneProjectUid = this.cloneSourceVote()?.project_uid ?? null;
    if (cloneProjectUid && activeProjectUid && cloneProjectUid !== activeProjectUid) {
      return null;
    }
    const candidateProjectUid = cloneProjectUid ?? activeProjectUid;
    // Gate on the strict (pending-fails-closed) leg, not `writeAccess()` — that signal is
    // deliberately optimistic while a leg is pending (to avoid UX flicker via
    // evictOnWriteAccessLoss) and so isn't proof the *current* candidate project is actually
    // write-authorized. Without this, a reused component instance whose active project/committee
    // context changed after writerGuard's one-time check (e.g. via the rail's Create Vote dialog)
    // could submit into a project the organizer was never granted (GH-3781 review: dealako,
    // "Confirmed cross-tenant authorization bypass").
    if (!candidateProjectUid || !this.resolvedWriteAccess()) {
      return null;
    }
    return candidateProjectUid;
  }

  private patchFormWithValue(formValue: VoteFormValue): void {
    const form = this.form();

    // Patch scalar fields (Step 1)
    form.patchValue({
      title: formValue.title,
      description: formValue.description,
      committee: formValue.committee,
      eligible_participants: formValue.eligible_participants,
      poll_type: formValue.poll_type,
      close_date: formValue.close_date,
      close_time: formValue.close_time,
      timezone: formValue.timezone,
      allow_abstain: formValue.allow_abstain,
      allow_vote_change: formValue.allow_vote_change,
      quorum_percentage: formValue.quorum_percentage,
      quorum_percentage_custom: formValue.quorum_percentage_custom,
      winning_threshold_percentage: formValue.winning_threshold_percentage,
      winning_threshold_percentage_custom: formValue.winning_threshold_percentage_custom,
      num_winners: formValue.num_winners,
    });

    // Rebuild questions FormArray (Step 2)
    const questionsArray = form.get('questions') as FormArray;
    questionsArray.clear();

    if (formValue.questions.length > 0) {
      for (const question of formValue.questions) {
        const questionGroup = new FormGroup({
          question: new FormControl(question.question, [trimmedRequired(), trimmedMinLength(VOTE_QUESTION_MIN_LENGTH)]),
          response_type: new FormControl<'single' | 'multiple'>(question.response_type, [Validators.required]),
          options: new FormArray(
            question.options.map((option) => new FormControl(option, { validators: [trimmedRequired()], nonNullable: true })),
            [Validators.minLength(2)]
          ),
        });
        questionsArray.push(questionGroup);
      }
    } else {
      // Ensure at least one empty question group exists
      questionsArray.push(this.createQuestionFormGroup());
    }

    // Rebuild commentPrompts FormArray (Step 2)
    const commentPromptsArray = form.get('commentPrompts') as FormArray;
    commentPromptsArray.clear();

    for (const commentPrompt of formValue.commentPrompts) {
      const commentPromptGroup = new FormGroup({
        prompt: new FormControl(commentPrompt.prompt, {
          nonNullable: true,
          validators: [trimmedRequired(), maxCodePointsValidator(VOTE_COMMENT_PROMPT_MAX_LENGTH)],
        }),
      });
      commentPromptsArray.push(commentPromptGroup);
    }
  }

  // Private initializer functions
  private createFormGroup(): FormGroup {
    const timezone = getUserTimezone();
    return new FormGroup(
      {
        // Step 1: Vote Basics
        title: new FormControl('', [trimmedRequired(), trimmedMinLength(3), Validators.maxLength(VOTE_TITLE_MAX_LENGTH)]),
        description: new FormControl(''),
        committee: new FormControl<CommitteeReference | null>(null, [Validators.required, validCommitteeReference()]),
        // Create defaults (#6104) — edit and clone hydration patch both fields, so they only survive on create.
        eligible_participants: new FormControl(VOTE_DEFAULT_ELIGIBLE_PARTICIPANTS, [Validators.required]),
        // Seeded from ?poll_type= on create (initPollTypeFromQuery); disabled in edit mode.
        poll_type: new FormControl<PollType>(PollType.GENERIC, { nonNullable: true }),
        close_date: new FormControl<Date | null>(getDefaultVoteCloseDate(Date.now(), timezone), [Validators.required]),
        close_time: new FormControl<string>(VOTE_DEFAULT_CLOSE_TIME, { nonNullable: true, validators: [Validators.required, validTimeFormat()] }),
        // The v2 mutation contract requires end_time_timezone on every request (responses keep it
        // optional for legacy votes); combineDateTime also needs a zone to build a meaningful end_time.
        timezone: new FormControl<string>(timezone, { nonNullable: true, validators: [Validators.required] }),
        allow_abstain: new FormControl<boolean>(false, { nonNullable: true }),
        allow_vote_change: new FormControl<boolean>(true, { nonNullable: true }),
        // Majority rules (#6303) — PCC's create defaults; sent only when poll_type is Majority, checked by majorityRulesValidator.
        quorum_percentage: new FormControl<VoteMajorityRuleChoice>(VOTE_MAJORITY_DEFAULT_QUORUM),
        quorum_percentage_custom: new FormControl<number | null>(null),
        winning_threshold_percentage: new FormControl<VoteMajorityRuleChoice>(VOTE_MAJORITY_DEFAULT_THRESHOLD),
        winning_threshold_percentage_custom: new FormControl<number | null>(null),
        // Meek STV Seats to fill (#6630) — kept while another method is chosen, sent only for Meek STV, checked by meekStvSeatsValidator.
        num_winners: new FormControl<number | null>(VOTE_MEEK_STV_DEFAULT_SEATS),

        // Step 2: Vote Questions (array of questions)
        questions: new FormArray([this.createQuestionFormGroup()], [Validators.minLength(1)]),

        // Step 2: Comment Questions (array of optional comment prompts)
        commentPrompts: new FormArray([]),
      },
      { validators: [voteDeadlineValidator(), majorityRulesValidator(), meekStvSeatsValidator()] }
    );
  }

  private initPrefilledBasic(field: keyof VoteBasicsDefaults): Signal<boolean> {
    return computed(() => {
      const seeded = this.seededBasics();
      return seeded !== null && this.seededForm() === this.form() && this.formValue()[field] === seeded[field];
    });
  }

  private initIsEditMode(): Signal<boolean> {
    return computed(() => this.mode() === 'edit');
  }

  private initVote(): Signal<Vote | null> {
    return toSignal(
      this.route.paramMap.pipe(
        switchMap((params) => {
          const voteId = params.get('id');
          if (voteId) {
            this.mode.set('edit');
            this.voteId.set(voteId);
            this.loading.set(true);
            return this.voteService.getVote(voteId).pipe(
              tap((vote) => {
                this.loading.set(false);
                // Taken with the body the form is built from, so a later read of the same vote cannot change what a save sends.
                this.voteEtag = this.voteService.getVoteEtag(voteId);
                this.patchFormWithVote(vote);
              }),
              catchError(() => {
                this.loading.set(false);
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: 'Failed to load vote details',
                });
                this.navigateBack();
                return of(null);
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

  /**
   * Counts the eligible voters of a Condorcet IRV, Meek STV, or Majority vote's group, mirroring ITX's recipient resolution.
   * @description Ranked methods check their voter minimum; Majority (#6488) only shows an advisory quorum hint and never blocks.
   * Keyed on the group alone so changing Eligible Participants recounts without a refetch;
   * `switchMap` drops a stale group's fetch. Reads raw form values, so a locked group still counts.
   */
  private initEligibleVoterCountState(): Signal<VoteEligibleVoterCountState> {
    const idle: VoteEligibleVoterCountState = { status: 'idle', count: null };
    const countedCommitteeUid = computed(() => {
      const value = this.formValue();
      const needsCount = value['poll_type'] === PollType.CONDORCET_IRV || value['poll_type'] === PollType.MEEK_STV || value['poll_type'] === PollType.MAJORITY;
      return needsCount ? ((value['committee'] as CommitteeReference | null)?.uid ?? null) : null;
    });
    const eligibility$ = toObservable(computed(() => (this.formValue()['eligible_participants'] as string) ?? ''));

    return toSignal(
      toObservable(countedCommitteeUid).pipe(
        distinctUntilChanged(),
        switchMap((uid): Observable<VoteEligibleVoterCountState> => {
          if (!uid) {
            return of(idle);
          }
          return forkJoin({
            committee: this.committeeService.getCommitteeDetail(uid),
            members: this.committeeService.getCommitteeMembers(uid, new HttpParams().set('require_complete', 'true')),
          }).pipe(
            switchMap(({ committee, members }) =>
              eligibility$.pipe(
                map(
                  (eligibility): VoteEligibleVoterCountState => ({
                    status: 'loaded',
                    count: countEligibleVoters(members, eligibility, committee.enable_voting === true),
                  })
                )
              )
            ),
            catchError((error) => {
              console.error("Failed to count eligible voters for a vote's group", { committeeUid: uid, status: error?.status, message: error?.message });
              return of<VoteEligibleVoterCountState>({ status: 'error', count: null });
            }),
            startWith<VoteEligibleVoterCountState>({ status: 'loading', count: null })
          );
        })
      ),
      { initialValue: idle }
    );
  }

  private initMeetsVoterMinimum(): Signal<boolean> {
    return computed(() => {
      const value = this.formValue();
      // 3 for Condorcet IRV, seats + 1 for Meek STV (#6630), none for other methods; Majority is advisory (#6488).
      const minimum = eligibleVoterMinimum(value['poll_type'] as PollType, value['num_winners']);
      if (minimum === null) {
        return true;
      }
      const { status, count } = this.eligibleVoterCountState();
      if (status === 'loading') {
        return false;
      }
      return status !== 'loaded' || (count ?? 0) >= minimum;
    });
  }

  private initBlocksOpenForVoterMinimum(): Signal<boolean> {
    return computed(() => {
      const canExplainShortfall = this.formValue()['poll_type'] === PollType.MEEK_STV && this.eligibleVoterCountState().status === 'loaded';
      return !this.meetsVoterMinimum() && !canExplainShortfall;
    });
  }

  private initSeatsOptionsMessage(): Signal<string | null> {
    return computed(() => {
      const value = this.formValue();
      if (value['poll_type'] !== PollType.MEEK_STV) {
        return null;
      }
      return meekStvSeatsOptionsMessage(value['num_winners'], this.form().errors?.['meekStvSeats']?.options);
    });
  }

  /** Maps the loaded vote to the {@link EntityWithProject} shape; absent enrichment fields map to null.
   *  Falls back to cloneSourceVote since edit-mode's `vote` signal never populates in clone mode. */
  private initVoteEntityContext(): Signal<EntityWithProject | null> {
    return computed(() => {
      const vote = this.vote() ?? this.cloneSourceVote();
      if (!vote) {
        return null;
      }
      return {
        uid: vote.uid,
        project_uid: vote.project_uid,
        project_slug: vote.project_slug,
        project_name: vote.project_name,
        is_foundation: vote.is_foundation ?? null,
      };
    });
  }

  private initProject(): Signal<ReturnType<typeof this.projectContextService.selectedProject>> {
    return computed(() => this.projectContextService.activeContext());
  }

  /** Reactive to `this.form` itself, not just one FormGroup instance's `valueChanges` — the clone-clear
   *  cleanup path (`initCloneFromQuery()`) replaces the form via `form.set(...)` on a reused component,
   *  and a subscription pinned to the discarded group would silently stop tracking edits, leaving
   *  `canGoNext`/`isDraftSavable` stuck on the old form's last value. */
  private initFormValue(): Signal<Record<string, unknown>> {
    return toSignal(
      toObservable(this.form).pipe(
        switchMap((form) =>
          form.valueChanges.pipe(
            map(() => form.getRawValue()),
            startWith(form.getRawValue())
          )
        )
      ),
      { initialValue: this.form().getRawValue() }
    );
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

  private initCurrentStep(): Signal<number> {
    // Derive mode directly from route params to avoid race condition with initVote()
    // We check for 'id' param presence to determine mode, rather than relying on mode signal
    return toSignal(
      combineLatest([this.route.paramMap, this.route.queryParamMap, toObservable(this.internalStep)]).pipe(
        map(([params, queryParams, internalStep]) => {
          // Determine mode directly from route params (presence of 'id' means edit mode)
          const isEditMode = !!params.get('id');

          if (isEditMode) {
            // In edit mode, use query parameters for step navigation
            const stepParam = queryParams.get('step');
            if (stepParam) {
              const step = parseInt(stepParam, 10);
              if (step >= 1 && step <= this.totalSteps) {
                return step;
              }
            }
            return 1;
          }
          // In create mode, use internal step signal
          return internalStep;
        }),
        distinctUntilChanged()
      ),
      { initialValue: 1 }
    );
  }

  private initIsDraftSavable(): Signal<boolean> {
    return computed(() => {
      const title = (this.formValue()['title'] as string | undefined) ?? '';
      const committeeValid = !!this.committeeContext() || !!this.form().get('committee')?.valid;
      return title.trim().length > 0 && committeeValid;
    });
  }

  /**
   * Access predicates mirroring writerGuard's votes standard — project writer on the vote's OWN
   * project (never the boot context), or committee writer via ?committee_uid=. Returns an optimistic
   * predicate (pending legs provisionally true, used for eviction) and a strict one (pending legs
   * false, used to authorize submission).
   */
  private initWriteAccess(): { optimistic: Signal<boolean>; resolved: Signal<boolean> } {
    const editVoteId = this.route.snapshot.paramMap.get('id');
    const projectKey$: Observable<string | null | undefined> = editVoteId
      ? toObservable(this.vote).pipe(
          map((vote) => {
            if (!vote) {
              // Pending — in edit mode the authorization target comes from the vote itself.
              return undefined;
            }
            // Mirror writerGuard's resolution order; the active-context fallback covers a vote
            // carrying neither slug nor uid (the manage component owns that error path).
            return resolveEntityWriteSlug(vote, this.projectContextService.activeContext()?.slug ?? null);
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
          // writerGuard admits no coordinator-style role for votes — project.writer only.
          // startWith(undefined): a key change (e.g. clone's context sync re-targeting the
          // active project mid-flight, GH-3781) must park this leg back at pending immediately,
          // not leave the PREVIOUS key's resolved value in place while the new fetch is in
          // flight — otherwise, if the committee leg has already resolved to a definite false,
          // the stale previous-key project value could combine with it into a false `writeAccess`
          // before the new key's own fetch has had a chance to resolve true.
          return this.projectService.getProject(key, false).pipe(
            map((project) => project?.writer === true),
            catchError(() => of(false)),
            startWith(undefined)
          );
        })
      )
      // No initialValue: undefined doubles as the leg's pending state (see the doc above).
    );
    // Edit mode derives the uid from the loaded vote's own committee (URL only as fallback),
    // mirroring writerGuard's entity-scoped resolution. Hoisted: toObservable needs the injection
    // context, so it can't be created lazily inside the switchMap below.
    const editCommitteeUid$: Observable<string | null | undefined> = toObservable(this.vote).pipe(
      map((vote) => (vote ? (vote.committee_uid ?? this.committeeUidFromUrl()) : undefined))
    );
    // Reactive on committeeUidFromUrl too (create mode) — the rail's Create Vote dialog can swap
    // ?committee_uid= on this reused component without a full reload (GH-3781). Once a source loads,
    // swapped for the SOURCE's own committee_uid rather than ?committee_uid= — the clone form itself
    // ignores that param (see initCommitteeContext()) — so a caller can't borrow write access from an
    // unrelated committee they happen to write to that the committee leg never actually vouched for
    // (GH-3781 review: cursor, "Clone submit trusts unrelated committee grant"). Falling back to null
    // (rather than removing committee access entirely) keeps a committee-only writer — writer on the
    // source vote's own committee but not its project — able to clone it (GH-3781 review round 4:
    // greptile/copilot, "Committee writers cannot clone").
    const committeeCandidate$: Observable<string | null | undefined> = editVoteId
      ? editCommitteeUid$
      : combineLatest([toObservable(this.committeeUidFromUrl), toObservable(this.cloneSourceVote)]).pipe(
          map(([uid, clone]) => (clone ? (clone.committee_uid ?? null) : uid))
        );
    // Gated on the project leg resolving false: a granted project leg makes the committee fetch
    // moot, and while it's pending this leg stays pending too. undefined stays pending; null resolves immediately.
    const committeeUid$: Observable<string | null | undefined> = combineLatest([toObservable(projectAccess), committeeCandidate$]).pipe(
      filter(([project]) => project !== undefined),
      map(([project, uid]) => (project ? null : uid)),
      distinctUntilChanged()
    );
    const committeeAccess = toSignal(
      committeeUid$.pipe(
        filter((uid): uid is string | null => uid !== undefined),
        distinctUntilChanged(),
        switchMap((uid) =>
          uid
            ? this.committeeService.fetchCommittee(uid).pipe(
                map((committee) => committee?.writer === true),
                catchError(() => of(false)),
                // startWith(undefined): a uid change must park this leg at pending while the new
                // committee fetch is in flight, rather than keep the PREVIOUS uid's resolved value
                // in place — otherwise a stale resolved committee value could combine with an
                // already-resolved false project leg into a false `writeAccess` before this leg's
                // own fetch for the new uid has had a chance to resolve true.
                startWith(undefined)
              )
            : of(false)
        )
      )
      // No initialValue: undefined doubles as the leg's pending state (see the doc above).
    );
    return {
      optimistic: computed(() => {
        const project = projectAccess();
        const committee = committeeAccess();
        if (project === true || committee === true) {
          return true;
        }
        if (project === undefined || committee === undefined) {
          return true; // provisional — a pending leg can still grant access
        }
        return false;
      }),
      // Fails closed on a pending leg instead of granting provisional access — used to gate
      // submission authorization, where "not yet confirmed" must block rather than pass.
      resolved: computed(() => projectAccess() === true || committeeAccess() === true),
    };
  }

  private canNavigateToStep(step: number): boolean {
    // Allow navigation to previous steps or current step
    if (step <= this.currentStep()) {
      return true;
    }

    // Re-run the clock-based voteDeadlineValidator before forward navigation — its result is
    // cached from selection time and a near-future deadline may have expired while on later steps.
    // emitEvent: false — this runs inside the canGoNext computed, and emitting valueChanges would
    // write a new formValue object that the same computed reads, retriggering itself in a loop.
    this.form().updateValueAndValidity({ emitEvent: false });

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
        // Use form validators for all Step 1 fields.
        // Group-level voteDeadlineValidator surfaces on form.errors, not a control.
        const titleValid = !!form.get('title')?.valid;
        // Committee is valid if locked via group context, or if the form control passes validation
        const committeeValid = !!this.committeeContext() || !!form.get('committee')?.valid;
        const eligibleParticipantsValid = !!form.get('eligible_participants')?.valid;
        const closeDateValid = !!form.get('close_date')?.valid;
        const closeTimeValid = !!form.get('close_time')?.valid;
        const timezoneValid = !!form.get('timezone')?.valid;
        // Gate on every group-level error voteDeadlineValidator can set — a spring-forward gap wall time
        // (nonexistentWallTime) must block Next just like a past deadline (futureDateTime) does.
        const deadlineValid = !form.errors?.['futureDateTime'] && !form.errors?.['nonexistentWallTime'];
        // Group-level majorityRulesValidator (#6303): a Custom quorum or threshold must be a whole number from 1 to 100.
        const majorityRulesValid = !form.errors?.['majorityRules'];
        // Group-level meekStvSeatsValidator (#6630): Seats to fill must be a whole number from 2 to 50.
        const seatsRangeValid = !form.errors?.['meekStvSeats']?.range;
        const minVotersValid = this.meetsVoterMinimum();
        return (
          titleValid &&
          committeeValid &&
          eligibleParticipantsValid &&
          closeDateValid &&
          closeTimeValid &&
          timezoneValid &&
          deadlineValid &&
          majorityRulesValid &&
          seatsRangeValid &&
          minVotersValid
        );
      }
      case 2: {
        const questionsArray = form.get('questions') as FormArray;
        if (questionsArray.length === 0) {
          return false;
        }
        // Use form validators for all Step 2 fields
        // Question validators: trimmedRequired, trimmedMinLength(10)
        // Response type validators: required
        // Options validators: trimmedRequired (via createOptionControl)
        const questionsValid = questionsArray.controls.every((questionGroup) => {
          const qg = questionGroup as FormGroup;
          const questionValid = !!qg.get('question')?.valid;
          const responseTypeValid = !!qg.get('response_type')?.valid;
          const optionsArray = qg.get('options') as FormArray;
          // Check minimum 2 options and all options are valid via their validators
          const optionsValid = optionsArray.length >= 2 && optionsArray.controls.every((c) => c.valid);
          return questionValid && responseTypeValid && optionsValid;
        });

        // Comment prompts are optional — an empty array is valid, but any prompt present must be non-blank and respect the max length
        const commentPromptsArray = form.get('commentPrompts') as FormArray;
        const commentPromptsValid = commentPromptsArray.controls.every((commentPromptGroup) => !!(commentPromptGroup as FormGroup).get('prompt')?.valid);

        // Meek STV (#6630): every question needs more options than seats.
        const seatsOptionsValid = !form.errors?.['meekStvSeats']?.options;

        return questionsValid && commentPromptsValid && seatsOptionsValid;
      }
      case 3:
        return true; // Review step is always valid if we got here
      default:
        return false;
    }
  }

  /**
   * Group errors render on step 1 or 2, which edit-mode navigation can bypass. Explain an invalid
   * Majority rule, Meek STV seat count (#6630) or an expired deadline and return the organizer to the affected fields.
   */
  private handleInvalidSubmit(): void {
    this.markAllFormControlsAsTouched();
    if (this.form().errors?.['futureDateTime'] || this.form().errors?.['nonexistentWallTime']) {
      this.messageService.add({
        severity: 'error',
        summary: 'Deadline expired',
        detail: `The close time is no longer in the future — pick a new deadline for this ${this.voteLabel.singular.toLowerCase()}.`,
      });
      this.goToStep(1);
    } else if (this.form().errors?.['majorityRules']) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot open vote',
        detail: `A Custom quorum or winning threshold must be a whole number from ${VOTE_MAJORITY_PERCENT_MIN} to ${VOTE_MAJORITY_PERCENT_MAX} before opening the vote.`,
      });
      this.goToStep(1);
    } else if (this.form().errors?.['meekStvSeats']?.range) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot open vote',
        detail: `Seats to fill must be a whole number from ${VOTE_MEEK_STV_MIN_SEATS} to ${VOTE_MEEK_STV_MAX_SEATS}.`,
      });
      this.goToStep(1);
    } else if (this.form().errors?.['meekStvSeats']?.options) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Cannot open vote',
        detail: meekStvSeatsOptionsMessage(this.form().getRawValue().num_winners, this.form().errors?.['meekStvSeats']?.options) ?? undefined,
      });
      this.goToStep(2);
    }
  }

  /** Explains a Meek STV voter shortfall on Open (#6630); Condorcet IRV keeps its step 1 warning only. */
  private showMeekStvVoterMinimumToast(): void {
    const value = this.form().getRawValue();
    const { status, count } = this.eligibleVoterCountState();
    if (value.poll_type !== PollType.MEEK_STV || status !== 'loaded') {
      return;
    }
    const group = this.committeeLabel.singular.toLowerCase();
    const minimum = eligibleVoterMinimum(value.poll_type, value.num_winners);
    const action =
      minimum !== null && minimum > VOTE_MEEK_STV_MIN_SEATS + 1
        ? `Lower Seats to fill or choose a ${group} with more voters.`
        : `Choose a ${group} with more voters.`;
    this.messageService.add({
      severity: 'warn',
      summary: 'Cannot open vote',
      detail: `Seats to fill must be lower than the ${count ?? 0} eligible voters in this ${group}. ${action}`,
    });
  }

  private markAllFormControlsAsTouched(): void {
    // Validation must not turn untouched defaults into organizer edits.
    markFormControlsAsTouched(this.form(), false, false, false);
  }

  /** Touch only the fields gated by `isDraftSavable` so missing-value errors render under the right inputs. */
  private markDraftRequiredFieldsAsTouched(): void {
    this.form().get('title')?.markAsTouched();
    this.form().get('committee')?.markAsTouched();
  }

  /** Reads committee_uid from queryParams and pre-populates the committee field (locked).
   *  Reactive rather than one-shot: the rail's Create Vote dialog can navigate this reused component
   *  to a new ?committee_uid= (e.g. after leaving a clone) without a full reload — a `take(1)` read
   *  would leave the group unlocked and unpopulated for every change after the first (GH-3781).
   *  A `?clone=` value folds to a null uid here (rather than being filtered out before `map`) so that
   *  entering a clone still reaches this switchMap and clears any lock left over from a prior
   *  activation, instead of leaving it stuck behind the clone's own (unlocked) committee prefill
   *  (GH-3781 review round 3: dealako/greptile/Copilot/cursor — stale lock across a clone transition). */
  private initCommitteeContext(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => (params.get('clone') ? null : params.get('committee_uid'))),
        distinctUntilChanged(),
        switchMap((uid) => {
          // A group switch (including into/out of a clone) invalidates whatever confirmation dialog
          // and speculative vote belonged to the previous form state — see
          // resetOpenConfirmationIfPending (GH-3781 review round 3: dealako).
          this.resetOpenConfirmationIfPending();
          if (!uid || this.route.snapshot.paramMap.has('id')) {
            return of(null);
          }
          return this.committeeService.getCommittee(uid).pipe(
            catchError(() => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load group context.' });
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((committee) => {
        // committee_uid removed/cleared (or never applicable) on a reused component — unlock the
        // field rather than leaving it stuck disabled/prefilled from a prior activation.
        this.committeeContext.set(committee);
        this.applyCommitteeLock(committee);
      });
  }

  /** Locks (or unlocks) the committee control on the CURRENT form. Extracted so both a synchronous
   *  committee-cache replay (above) and the clone-transition form swap (initCloneFromQuery, below) can
   *  target whichever form instance is actually current, instead of racing to apply a lock to a form
   *  that's about to be replaced (GH-3781 review round 3: dealako — cache-hit race). */
  private applyCommitteeLock(committee: Committee | null): void {
    const committeeControl = this.form().get('committee');
    if (!committee) {
      committeeControl?.enable();
      return;
    }
    const ref: CommitteeReference = { uid: committee.uid, name: committee.name };
    committeeControl?.setValue(ref);
    committeeControl?.disable();
  }

  /** Seeds the voting method from ?poll_type= (the Create Vote dropdown's choice) on create. Edit mode keeps
   *  the vote's own method, and a clone keeps its normalized creation method. Unsupported values fall back to plurality.
   *  Subscribed after initCloneFromQuery so a clone -> create transition seeds the form that transition
   *  just rebuilt. Changing the method afterwards is a normal form edit; the URL is not rewritten. */
  private initPollTypeFromQuery(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => (params.get('clone') ? null : params.get('poll_type'))),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((pollType) => {
        if (this.route.snapshot.paramMap.has('id') || this.route.snapshot.queryParamMap.has('clone')) {
          return;
        }
        this.form().get('poll_type')?.setValue(parseVoteMethodParam(pollType));
      });
  }

  /** Prefills a new vote's title and description from its selected or locked group (#6104), mirroring the
   *  meetings composer's pristine-guarded type template. A group change re-seeds a field only while it is
   *  pristine and still empty or holding this form's last seed, so an organizer's edit is never overwritten;
   *  clearing the group clears an unedited seed. Keyed on the form instance as well as the group name, because
   *  a clone -> create transition swaps in a fresh form (initCloneFromQuery). Edit and clone keep their
   *  hydrated values; a blocked or failed clone keeps `?clone=` but leaves a fresh form with nothing hydrated,
   *  so the skip keys on a clone in flight or applied, not on the URL. A seed's own setValue leaves the group
   *  name unchanged, so it never re-emits. */
  private initGroupBasicsDefaults(): void {
    const groupContext = computed(() => ({ form: this.form(), name: (this.formValue()['committee'] as CommitteeReference | null)?.name?.trim() || null }), {
      equal: (a, b) => a.form === b.form && a.name === b.name,
    });

    toObservable(groupContext)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ form, name }) => {
        if (this.isEditMode() || this.loading() || this.cloneSourceVote() !== null) {
          return;
        }
        const lastSeed = this.seededForm() === form ? this.seededBasics() : null;
        const defaults = name ? buildVoteBasicsDefaults(name) : null;
        for (const field of ['title', 'description'] as const) {
          const control = form.get(field);
          const next = defaults?.[field] ?? '';
          if (control?.pristine && (!control.value || control.value === lastSeed?.[field]) && control.value !== next) {
            control.setValue(next);
          }
        }
        this.seededForm.set(form);
        this.seededBasics.set(defaults);
      });
  }

  /** Locks the voting method on the CURRENT form in edit mode — the method is fixed once the vote exists,
   *  and the update builders never send poll_type either. Re-applied after any blanket `enable()`. */
  private applyMethodLock(): void {
    if (this.route.snapshot.paramMap.has('id')) {
      this.form().get('poll_type')?.disable({ emitEvent: false });
    }
  }

  /** Tears down an open confirmation dialog and discards its speculative vote. Shared between the
   *  clone and committee transition handlers so navigating away mid-confirmation always cleans up,
   *  regardless of which query param drove the navigation (GH-3781 review round 3: dealako). */
  private resetOpenConfirmationIfPending(): void {
    if (this.confirmingOpenVote()) {
      this.confirmingOpenVote.set(false);
      this.confirmationService.close();
      this.voteService.discardSpeculativeVote();
    }
  }

  /** Reads ?clone=<uid> from queryParams and prefills the create form from the source vote (create mode only).
   *  Reactive rather than one-shot: the rail's Create Vote dialog navigates within this same `create`
   *  route (e.g. `?project=A&clone=X` -> `?project=B`), and Angular's default RouteReuseStrategy reuses
   *  this component instance instead of reconstructing it (same gotcha documented in
   *  committee-overview.component.ts / weekly-brief-card.component.ts). A `take(1)` read would leave
   *  `cloneSourceVote` — and every submission path's project-uid resolution — pinned to the old clone
   *  forever; switchMap cancels any in-flight fetch and the removal branch clears the stale state. */
  private initCloneFromQuery(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('clone')),
        distinctUntilChanged(),
        switchMap((cloneId) => {
          // A confirmation dialog (and its speculative vote) belongs to whatever form state preceded
          // this clone-param change — e.g. clone X -> start a regular vote via the rail -> open its
          // confirmation -> browser Back to X. Left alone, accepting the surviving dialog would open
          // the earlier pending speculative record instead of the newly-selected vote (GH-3781).
          this.resetOpenConfirmationIfPending();

          if (!cloneId || this.route.snapshot.paramMap.has('id')) {
            // Clone removed (or never applicable) on a reused component — drop any stale source/form/step
            // state left over from a prior activation instead of letting it keep winning at submit time.
            if (this.cloneSourceVote()) {
              this.cloneSourceVote.set(null);
              this.form.set(this.createFormGroup());
              this.internalStep.set(1);
            }
            return of(null);
          }
          // Entering a clone — unconditionally drop whatever form/step state the reused component
          // instance is currently holding before fetching the source. This covers switching from one
          // clone to another (stale source data would otherwise re-enable under the new URL), and also
          // a normal-create -> clone back-navigation: the rail can drive this same route to a plain
          // create with no `?clone=`, which advances the form/step with `cloneSourceVote` staying null
          // (see the removal branch above), so gating this reset on `cloneSourceVote()` being truthy
          // would leave that regular vote's Review step reachable while this fetch is in flight. The
          // form itself gets `disable()`d below regardless, but a disabled FormGroup reports
          // `invalid === false` — `onSubmit()`'s `form.invalid` guard can't catch a stale submit on its
          // own, so it's this `internalStep` reset that actually keeps the stale Review step unreachable
          // if the fetch is slow or fails.
          this.cloneSourceVote.set(null);
          this.form.set(this.createFormGroup());
          this.internalStep.set(1);
          this.loading.set(true);
          // Lock the form while the source vote loads so an organizer can't type into fields a slow
          // fetch is about to overwrite with patchFormWithClonedVote.
          this.form().disable();
          return this.voteService.fetchVote(cloneId).pipe(
            catchError(() => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: `Failed to load ${this.voteLabel.singular.toLowerCase()} to clone.`,
              });
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((vote) => {
        this.loading.set(false);
        this.form().enable();
        // Re-apply whatever committee lock is currently in effect — initCommitteeContext() may have
        // already resolved (possibly synchronously, from its 10s committee cache) against the form
        // instance this just replaced/re-enabled, and the blanket enable() above would otherwise strip
        // a lock that's still supposed to be in effect (GH-3781 review round 3: dealako — cache-hit race).
        this.applyCommitteeLock(this.committeeContext());
        // Same for the method lock: an edit whose vote loaded first would otherwise come out editable.
        this.applyMethodLock();
        if (!vote) return;
        // The form can't represent pseudo-anonymity, so prefilling from such a source would silently submit a
        // different kind of vote in its place. Every ranked method (Condorcet IRV, Instant Runoff and Meek STV, #6630) is
        // representable, but their clones stay blocked until ranked cloning is verified end to end. Updates are
        // only permitted while a vote is disabled, so once a published election has ballots coming in a
        // silently-wrong clone can't be corrected.
        if (isRankedPollType(vote.poll_type) || vote.pseudo_anonymity) {
          this.messageService.add({
            severity: 'warn',
            summary: 'Cannot clone',
            detail: `Ranked-choice and anonymous ${this.voteLabel.plural.toLowerCase()} can't be cloned yet.`,
          });
          return;
        }
        this.cloneSourceVote.set(vote);
        this.patchFormWithClonedVote(vote);
      });
  }
}
