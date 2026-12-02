// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  INVITATION_NOT_FOUND,
  VOTE_BALLOT_FINAL_NOTICE,
  VOTE_COMMENT_RESPONSE_MAX_LENGTH,
  VOTE_IMPERSONATION_READ_ONLY_NOTICE,
  VOTE_LAST_VOTER_CONFIRMATION,
  VOTE_RATE_LIMITED_MESSAGE,
} from '@lfx-one/shared/constants';
import {
  CommentResponseFormData,
  CommentResponseInput,
  PollCommentPrompt,
  PollQuestion,
  Vote,
  VoteAnswerInput,
  VoteMajorityRules,
} from '@lfx-one/shared/interfaces';
import { buildCommentResponses, getCommentPromptsData, isVoteChangeAllowed, reconcileCommentFormControls, toMajorityBallotRules } from '@lfx-one/shared/utils';
import { VoteService } from '@services/vote.service';
import { UserService } from '@services/user.service';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { CodePointLengthPipe } from '@pipes/code-point-length.pipe';
import { ConfirmationService, MessageService } from 'primeng/api';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { finalize } from 'rxjs';

import { VoteMajorityRulesNoteComponent } from '../vote-majority-rules-note/vote-majority-rules-note.component';

@Component({
  selector: 'lfx-vote-ballot-inline',
  imports: [
    ReactiveFormsModule,
    CheckboxModule,
    ConfirmDialogModule,
    ButtonComponent,
    RadioButtonComponent,
    TextareaComponent,
    CodePointLengthPipe,
    VoteMajorityRulesNoteComponent,
  ],
  // Scoped so the last-voter dialog (#4726) never renders through Pending Actions' own <p-confirmDialog>.
  providers: [ConfirmationService],
  templateUrl: './vote-ballot-inline.component.html',
  styleUrl: './vote-ballot-inline.component.scss',
})
export class VoteBallotInlineComponent {
  // === Injections ===
  private readonly voteService = inject(VoteService);
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  // === Inputs / Outputs ===
  public readonly vote = input.required<Vote>();
  public readonly voteSubmitted = output<string>();
  public readonly cancelled = output<void>();

  // === Forms ===
  public readonly form = new FormGroup({});
  public readonly abstainControl = new FormControl<boolean>(false, { nonNullable: true });
  // Kept separate from `form` so abstain's disable()/enable() toggling of answer controls never touches comments.
  public readonly commentForm = new FormGroup({});

  // === Writable Signals ===
  protected readonly submitting = signal(false);
  protected readonly impersonating = this.userService.impersonating;
  protected readonly impersonationNotice = VOTE_IMPERSONATION_READ_ONLY_NOTICE;
  // Reactive dependency for submitDisabled — rebuildForm uses { emitEvent: false }, so statusChanges is silent.
  private readonly formVersion = signal(0);

  // === Computed / Derived Signals ===
  protected readonly question = computed(() => this.vote().poll_questions?.[0] ?? null);
  protected readonly isMultipleChoice = computed(() => this.question()?.type === 'multiple_choice');
  protected readonly allowAbstain = computed(() => !!this.vote().allow_abstain);
  /** Compact Majority rules note under the question (#6484); plurality and ranked votes get none. */
  protected readonly majorityRules: Signal<VoteMajorityRules | null> = computed(() => toMajorityBallotRules(this.vote()));
  /** Pre-submit notice when the vote makes submitted ballots final (#4723); a missing setting means allowed. */
  protected readonly finalNotice: Signal<string | null> = computed(() => (isVoteChangeAllowed(this.vote()) ? null : VOTE_BALLOT_FINAL_NOTICE));
  protected readonly abstain: Signal<boolean> = toSignal(this.abstainControl.valueChanges, { initialValue: this.abstainControl.value });
  protected readonly submitDisabled: Signal<boolean> = this.initSubmitDisabled();
  // Phone layout below the sm breakpoint; false through the first render so it matches the SSR shape, then swaps.
  protected readonly isMobile: Signal<boolean> = injectIsMobileViewport();
  // 44px is an exact [44px]: the 14px html root makes min-h-11 render ~38px (drawer-pattern.md § Phone sheet and touch targets).
  protected readonly touchClass: Signal<string> = computed(() => (this.isMobile() ? 'min-h-[44px]' : ''));
  protected readonly commentResponseMaxLength = VOTE_COMMENT_RESPONSE_MAX_LENGTH;
  protected readonly commentPrompts: Signal<PollCommentPrompt[]> = computed(() => this.vote().poll_comment_prompts ?? []);
  protected readonly commentPromptsData: Signal<CommentResponseFormData[]> = this.initCommentPromptsData();

  public constructor() {
    this.setupFormReactions();
  }

  // === Protected Methods ===
  protected onSubmit(): void {
    const vote = this.vote();
    if (this.submitting() || this.impersonating()) return;

    const isAbstain = this.abstain();
    const question = this.question();
    if (!isAbstain && (!question || this.form.invalid)) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.commentForm.invalid) {
      this.commentForm.markAllAsTouched();
      return;
    }
    const userVoteContent = isAbstain || !question ? undefined : this.buildAnswers(question);
    // Comments are independent of abstain — a voter can abstain and still leave a comment.
    const commentResponses = buildCommentResponses(this.commentPromptsData());

    this.submitting.set(true);

    // Re-check at submit time whether this ballot would end the vote (#4726); the read fails open to false.
    this.voteService
      .getMyWouldEndVote(vote.uid)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((wouldEndVote) => {
        if (!wouldEndVote) {
          this.submitBallot(vote, isAbstain, userVoteContent, commentResponses);
          return;
        }
        this.confirmationService.confirm({
          ...VOTE_LAST_VOTER_CONFIRMATION,
          accept: () => this.submitBallot(vote, isAbstain, userVoteContent, commentResponses),
          reject: () => this.submitting.set(false),
        });
      });
  }

  // === Private Initializers ===
  private initSubmitDisabled(): Signal<boolean> {
    return computed(() => {
      this.formVersion(); // re-evaluate when controls are added/removed/disabled via { emitEvent: false }
      if (this.submitting() || this.impersonating()) return true;
      if (!this.commentForm.valid) return true;
      if (this.abstain()) return false;
      if (!this.question()) return true;
      return !this.form.valid;
    });
  }

  private initCommentPromptsData(): Signal<CommentResponseFormData[]> {
    return computed(() => {
      this.formVersion(); // re-evaluate when comment controls are added/removed
      return getCommentPromptsData(this.commentForm, this.commentPrompts());
    });
  }

  private setupFormReactions(): void {
    toObservable(this.question)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.rebuildForm(q));

    toObservable(this.commentPrompts)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((prompts) => {
        reconcileCommentFormControls(this.commentForm, prompts);
        this.formVersion.update((v) => v + 1);
      });

    this.form.statusChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.formVersion.update((v) => v + 1));

    this.commentForm.statusChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.formVersion.update((v) => v + 1));

    this.abstainControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((isAbstaining) => {
      if (isAbstaining) this.form.disable({ emitEvent: false });
      else this.form.enable({ emitEvent: false });
      this.formVersion.update((v) => v + 1);
    });
  }

  // === Private Helpers ===
  /** Submits a first ballot (POST); called directly or once the voter confirms the last-voter dialog (#4726). */
  private submitBallot(
    vote: Vote,
    isAbstain: boolean,
    userVoteContent: VoteAnswerInput[] | undefined,
    commentResponses: CommentResponseInput[] | undefined
  ): void {
    this.voteService
      .submitMyResponse(vote.uid, { abstain: isAbstain, userVoteContent, commentResponses })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.submitting.set(false))
      )
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Vote submitted',
            detail: `Your ${isAbstain ? 'abstention' : 'ballot'} has been recorded.`,
            life: 3000,
          });
          this.voteSubmitted.emit(vote.uid);
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 429) {
            this.messageService.add({ severity: 'warn', summary: 'Too many requests', detail: VOTE_RATE_LIMITED_MESSAGE, life: 5000 });
            return;
          }
          const isInvitationMissing = err instanceof Error && !(err instanceof HttpErrorResponse) && err.message === INVITATION_NOT_FOUND;
          this.messageService.add({
            severity: 'error',
            summary: isInvitationMissing ? 'Unable to find your invitation' : 'Unable to submit vote',
            detail: isInvitationMissing
              ? 'We could not find your vote invitation for this ballot. Please refresh and try again.'
              : 'Something went wrong submitting your ballot. Please try again.',
            life: 5000,
          });
        },
      });
  }

  private rebuildForm(question: PollQuestion | null): void {
    for (const id of Object.keys(this.form.controls)) {
      if (!question || id !== question.question_id) {
        this.form.removeControl(id, { emitEvent: false });
      }
    }
    if (!question || this.form.contains(question.question_id)) {
      this.formVersion.update((v) => v + 1);
      return;
    }
    if (question.type === 'multiple_choice') {
      this.form.addControl(question.question_id, new FormControl<string[]>([], { nonNullable: true, validators: [Validators.required] }), {
        emitEvent: false,
      });
    } else {
      this.form.addControl(question.question_id, new FormControl<string | null>(null, Validators.required), { emitEvent: false });
    }
    this.formVersion.update((v) => v + 1);
  }

  private buildAnswers(question: PollQuestion): VoteAnswerInput[] {
    const raw = this.form.get(question.question_id)?.value as string | string[] | null;
    let choiceIds: string[];
    if (Array.isArray(raw)) {
      choiceIds = raw;
    } else {
      choiceIds = raw ? [raw] : [];
    }
    return [{ question_id: question.question_id, choice_ids: choiceIds }];
  }
}
