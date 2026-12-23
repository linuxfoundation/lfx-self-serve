// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, model, output, PLATFORM_ID, signal, Signal } from '@angular/core';
import { VoteDescriptionPipe } from '../../pipes/vote-description.pipe';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import { TagComponent } from '@components/tag/tag.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import { PollType } from '@lfx-one/shared';
import {
  INVITATION_NOT_FOUND,
  VOTE_BALLOT_ENDED_STATE,
  VOTE_BALLOT_STALE_STATE,
  VOTE_BALLOT_FINAL_NOTICE,
  VOTE_BALLOT_FINAL_STATE,
  VOTE_BALLOT_NOT_FOUND,
  VOTE_BALLOT_REMOVED_STATE,
  VOTE_CHANGE_NOT_ALLOWED,
  VOTE_COMMENT_RESPONSE_MAX_LENGTH,
  VOTE_IMPERSONATION_PRIVATE_NOTICE,
  VOTE_IMPERSONATION_READ_ONLY_NOTICE,
  VOTE_LAST_VOTER_CONFIRMATION,
  VOTE_RANKED_CHOICE_DRAG_START_DELAY,
  VOTE_RATE_LIMITED_MESSAGE,
  VOTE_UPSTREAM_ENDED,
  VOTE_UPSTREAM_UPDATE_REMOVAL_MESSAGES,
  VOTE_VOTER_REMOVED_ERROR_CODE,
} from '@lfx-one/shared/constants';
import {
  CommentResponseFormData,
  CommentResponseInput,
  MyVoteBallot,
  PollCommentPrompt,
  PollQuestion,
  UserChoice,
  Vote,
  VoteAnswerInput,
} from '@lfx-one/shared/interfaces';
import {
  buildBallotCommentPrompts,
  buildCommentResponses,
  buildMeekStvSeatNote,
  buildVoteBallotQuestions,
  canChangeSubmittedBallot,
  getCommentPromptsData,
  getUserTimezone,
  isRankedPollType,
  isVoteChangeAllowed,
  mapMyBallotToCastForm,
  reconcileCommentFormControls,
} from '@lfx-one/shared/utils';
import { CodePointLengthPipe } from '@pipes/code-point-length.pipe';
import { LinkifyHtmlPipe } from '@pipes/linkify-html.pipe';
import { LongTimezonePipe } from '@pipes/long-timezone.pipe';
import { PollStatusLabelPipe } from '@pipes/poll-status-label.pipe';
import { PollStatusSeverityPipe } from '@pipes/poll-status-severity.pipe';
import { VoteDeadlinePipe } from '@pipes/vote-deadline.pipe';
import { VoteService } from '@services/vote.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  map,
  merge,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  takeUntil,
  tap,
} from 'rxjs';

import { ExternalLinksDirective } from '@shared/directives/external-links.directive';

@Component({
  selector: 'lfx-vote-cast-drawer',
  imports: [
    DrawerModule,
    DrawerOverlayDirective,
    ExternalLinksDirective,
    LinkifyHtmlPipe,
    VoteDescriptionPipe,
    SkeletonModule,
    CheckboxModule,
    ConfirmDialogModule,
    DragDropModule,
    TooltipModule,
    ReactiveFormsModule,
    ButtonComponent,
    MessageComponent,
    RadioButtonComponent,
    TagComponent,
    TextareaComponent,
    PollStatusLabelPipe,
    PollStatusSeverityPipe,
    CodePointLengthPipe,
    LongTimezonePipe,
    VoteDeadlinePipe,
  ],
  // Scoped so the last-voter dialog (#4726) never renders through a host's own <p-confirmDialog>.
  providers: [ConfirmationService],
  templateUrl: './vote-cast-drawer.component.html',
  styleUrl: './vote-cast-drawer.component.scss',
})
export class VoteCastDrawerComponent {
  // === Services ===
  private readonly voteService = inject(VoteService);
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);
  /** The ballot's ETag as read together with the ballot the change editor shows; sent as `If-Match` so a change after someone else's is refused. */
  private ballotEtag: string | null = null;
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);

  // === Inputs ===
  public readonly voteId = input<string | null>(null);
  public readonly listVote = input<Vote | null>(null);
  /**
   * Change mode (#4723), the drawer's only recorded-ballot mode: reviews the voter's own submitted ballot,
   * allowing edits and PUT only when eligible. An ineligible or impersonated ballot stays read-only.
   */
  public readonly changeMode = input<boolean>(false);

  // === Model Signals (two-way binding) ===
  public readonly visible = model<boolean>(false);

  // === Outputs ===
  public readonly voteSubmitted = output<string>();
  // Emitted when an update is rejected because the vote ended, the voter was removed, or the ballot wasn't found (#5964).
  public readonly ballotUnavailable = output<string>();

  // === Forms ===
  public readonly form = new FormGroup({});
  public readonly abstainControl = new FormControl<boolean>(false, { nonNullable: true });
  // Kept separate from `form` so abstain's disable()/enable() toggling of answer controls never touches comments.
  public readonly commentForm = new FormGroup({});

  // === Writable Signals ===
  protected readonly loadingVote = signal<boolean>(false);
  protected readonly submitting = signal<boolean>(false);
  protected readonly loadingBallot = signal<boolean>(false);
  protected readonly ballotError = signal<boolean>(false);
  private readonly changeBlockedFor = signal<ReadonlySet<string>>(new Set());
  // Reactive dependency for submitDisabled — rebuildForm uses { emitEvent: false }, so statusChanges is silent.
  private readonly formVersion = signal<number>(0);
  // Tracks the poll_type the form was last built for; if it changes (e.g., list vote omitted poll_type and detail fetch supplied a ranked one), rebuildForm wipes controls so they get the right shape.
  private lastBuiltPollType: PollType | null = null;
  // Key of the recorded ballot last displayed; cleared on close so a reopen reloads it.
  private appliedPrefillKey: string | null = null;
  // Invalidates captured first-ballot callbacks when the drawer session changes or the dialog settles.
  private submissionGeneration = 0;

  // === Shared Observables ===
  // Emits on drawer dismissal (close button OR ESC OR overlay click — all flip visible to false).
  private readonly cancelSubmit$ = new Subject<void>();

  // === Derived Signals (from API) ===
  /** Change mode shows the voter's recorded ballot; `ballotReadOnly` decides whether it stays locked. */
  protected readonly showsRecordedBallot: Signal<boolean> = computed(() => this.changeMode());
  protected readonly vote: Signal<Vote | null> = this.initVote();
  protected readonly myBallot: Signal<MyVoteBallot | null> = this.initMyBallot();
  protected readonly abstain: Signal<boolean> = toSignal(this.abstainControl.valueChanges, { initialValue: this.abstainControl.value });

  // === Computed Signals ===
  /** A change request never unlocks a ballot until the caller's own saved ballot confirms eligibility. */
  protected readonly ballotReadOnly: Signal<boolean> = computed(() => {
    if (this.impersonating()) return true;
    if (!this.changeMode()) return false;
    const vote = this.vote();
    const ballot = this.myBallot();
    if (!vote || !ballot || ballot.vote_uid !== vote.uid || this.changeBlockedFor().has(vote.uid)) return true;
    return !canChangeSubmittedBallot({
      canChangeVote: ballot.can_change_vote,
      allowVoteChange: vote.allow_vote_change,
      status: vote.status,
      submitted: true,
      // getMyVoteBallot returns no ballot for a removed voter.
      voterRemoved: false,
    });
  });
  protected readonly ballotFinalText = VOTE_BALLOT_FINAL_STATE;
  protected readonly isRankedPoll: Signal<boolean> = this.initIsRankedPoll();
  /** Meek STV ballots say how many seats are being filled (#6669); null for other methods or an unknown count. */
  protected readonly seatNote: Signal<string | null> = computed(() => buildMeekStvSeatNote(this.vote()?.poll_type, this.vote()?.num_winners));
  protected readonly questions: Signal<PollQuestion[]> = this.initQuestions();
  protected readonly allowAbstain: Signal<boolean> = computed(() => !!this.vote()?.allow_abstain);
  protected readonly submitDisabled: Signal<boolean> = this.initSubmitDisabled();
  protected readonly impersonating = this.userService.impersonating;
  protected readonly ballotPrivacyRestricted = computed(() => this.impersonating() && this.vote()?.pseudo_anonymity !== false);
  protected readonly impersonationNotice = computed(() =>
    this.showsRecordedBallot() && this.ballotPrivacyRestricted() ? VOTE_IMPERSONATION_PRIVATE_NOTICE : VOTE_IMPERSONATION_READ_ONLY_NOTICE
  );
  protected readonly reviewNotice = 'Your vote has been recorded.';
  /** Pre-submit notice on a first ballot when the vote makes submitted ballots final (#4723); a missing setting means allowed. */
  protected readonly finalNotice: Signal<string | null> = computed(() =>
    !this.changeMode() && !this.impersonating() && !isVoteChangeAllowed(this.vote()) ? VOTE_BALLOT_FINAL_NOTICE : null
  );
  protected readonly ballotLoadError = "Couldn't load your submitted ballot. Close this panel and try again.";
  // Footer is hidden (not removed) until a ballot exists — see drawer-pattern.md § Sticky footer.
  protected readonly drawerPt: Signal<Record<string, unknown>> = this.initDrawerPt();
  // Map<question_id, ordered choices> — recomputed when questions or formVersion changes; replaces a per-render method call in @for.
  protected readonly rankedOrderByQuestion: Signal<Map<string, UserChoice[]>> = this.initRankedOrderByQuestion();
  protected readonly unrankedChoicesByQuestion: Signal<Map<string, UserChoice[]>> = this.initUnrankedChoicesByQuestion();
  protected readonly commentResponseMaxLength = VOTE_COMMENT_RESPONSE_MAX_LENGTH;
  protected readonly rankedDragStartDelay = VOTE_RANKED_CHOICE_DRAG_START_DELAY;
  protected readonly commentPrompts: Signal<PollCommentPrompt[]> = this.initCommentPrompts();
  protected readonly commentPromptsData: Signal<CommentResponseFormData[]> = this.initCommentPromptsData();

  // Resolved once per browser session — SSR has no `Intl` zone to resolve, so
  // the Due line falls back to UTC there and is replaced on client hydration.
  protected readonly viewerTimezone: string = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';

  public constructor() {
    // Rebuild the form when the loaded vote's questions change.
    toObservable(this.questions)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((questions) => {
        this.rebuildForm(questions);
        this.applyBallotPrefill();
      });

    // Rebuild the comment form when the loaded vote's comment prompts change.
    toObservable(this.commentPrompts)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((prompts) => {
        reconcileCommentFormControls(this.commentForm, prompts);
        this.bumpFormVersion();
        this.applyBallotPrefill();
      });

    // Change mode: display the form once the voter's recorded ballot loads.
    toObservable(this.myBallot)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyBallotPrefill());

    // A reused drawer must not carry recorded choices or disabled controls into a first ballot.
    toObservable(this.changeMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.appliedPrefillKey = null;
        for (const id of Object.keys(this.form.controls)) this.form.removeControl(id, { emitEvent: false });
        this.rebuildForm(this.questions());
        this.applyBallotPrefill();
      });

    // Lock/unlock controls when the saved ballot or authoritative eligibility changes, without reapplying a draft.
    toObservable(this.ballotReadOnly)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.syncControls();
        this.bumpFormVersion();
      });

    // User input (checkbox/radio toggle, etc.) emits statusChanges; bump formVersion so the submitDisabled computed re-evaluates form.valid.
    this.form.statusChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.bumpFormVersion());

    // Comment textarea input emits statusChanges (e.g. max-code-points violation); bump formVersion so submitDisabled re-evaluates commentForm.valid.
    this.commentForm.statusChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.bumpFormVersion());

    // Abstain toggle disables answer controls without losing their values.
    this.abstainControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncControls();
      this.bumpFormVersion();
    });

    // A persistent drawer's selection/mode changes end the previous submit session, including its body-appended dialog.
    toObservable(computed(() => [this.visible(), this.voteId(), this.changeMode()] as const))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([visible]) => {
        this.submissionGeneration++;
        this.confirmationService.close();
        this.cancelSubmit$.next();
        this.submitting.set(false);
        if (visible) return;
        this.appliedPrefillKey = null;
        // Reset abstain so reopening starts fresh — letting valueChanges fire keeps form.enable + abstain signal in sync.
        if (this.abstainControl.value) this.abstainControl.setValue(false);
        // Clear comment text so reopening the same vote doesn't show stale drafts.
        for (const control of Object.values(this.commentForm.controls) as FormControl<string>[]) {
          control.reset('');
        }
      });
    this.destroyRef.onDestroy(() => {
      this.submissionGeneration++;
      this.confirmationService.close();
    });
  }

  // === Protected Methods ===
  protected onClose(): void {
    this.visible.set(false);
  }

  /** Reorder via CDK drag-and-drop — bumpFormVersion() drives submitDisabled re-evaluation since rebuildForm/setValue here suppress statusChanges. */
  protected onRankedDrop(questionId: string, event: CdkDragDrop<string[]>): void {
    if (this.ballotReadOnly() || this.impersonating()) return;
    const control = this.form.get(questionId);
    if (!control) return;
    const current = [...((control.value as string[] | null) ?? [])];
    moveItemInArray(current, event.previousIndex, event.currentIndex);
    control.setValue(current);
    this.bumpFormVersion();
  }

  /** Keyboard / arrow-button reorder fallback for the drag list. */
  protected moveRank(questionId: string, fromIndex: number, toIndex: number): void {
    if (this.ballotReadOnly() || this.impersonating()) return;
    const control = this.form.get(questionId);
    if (!control) return;
    const current = [...((control.value as string[] | null) ?? [])];
    if (toIndex < 0 || toIndex >= current.length) return;
    moveItemInArray(current, fromIndex, toIndex);
    control.setValue(current);
    this.bumpFormVersion();
  }

  /** Only an explicit change-mode action can add or remove a preference from a recorded partial ranking. */
  protected toggleRankedChoice(questionId: string, choiceId: string): void {
    if (!this.changeMode() || this.ballotReadOnly() || this.impersonating() || this.abstain()) return;
    const question = this.questions().find((item) => item.question_id === questionId);
    const control = this.form.get(questionId);
    if (question?.type !== 'multiple_choice' || !question.choices.some((choice) => choice.choice_id === choiceId) || !control) return;
    const current = Array.isArray(control.value) ? (control.value as string[]) : [];
    control.setValue(current.includes(choiceId) ? current.filter((id) => id !== choiceId) : [...current, choiceId]);
    this.bumpFormVersion();
  }

  /** A recorded ranked single-choice abstention starts empty; ranking all options is an explicit voter action. */
  protected rankAllChoices(questionId: string): void {
    if (!this.changeMode() || this.ballotReadOnly() || this.impersonating() || this.abstain()) return;
    const question = this.questions().find((item) => item.question_id === questionId);
    const control = this.form.get(questionId);
    if (question?.type !== 'single_choice' || !control) return;
    const current = Array.isArray(control.value) ? (control.value as string[]) : [];
    control.setValue([...current, ...question.choices.map((choice) => choice.choice_id).filter((id) => !current.includes(id))]);
    this.bumpFormVersion();
  }

  protected onSubmit(): void {
    const vote = this.vote();
    if (!vote || this.submitting() || this.ballotReadOnly() || this.impersonating()) return;

    const isAbstain = this.abstain();
    if (!isAbstain && this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.commentForm.invalid) {
      this.commentForm.markAllAsTouched();
      return;
    }
    const userVoteContent = isAbstain ? undefined : this.buildAnswers(this.questions());
    // Comments are independent of abstain — a voter can abstain and still leave a comment.
    const commentResponses = buildCommentResponses(this.commentPromptsData());

    this.submitting.set(true);

    if (this.changeMode()) {
      this.submitChange(vote.uid, isAbstain, userVoteContent, commentResponses);
      return;
    }

    const generation = ++this.submissionGeneration;
    const isCurrentSubmission = () =>
      !this.destroyRef.destroyed &&
      generation === this.submissionGeneration &&
      this.visible() &&
      this.voteId() === vote.uid &&
      !this.changeMode() &&
      !this.ballotReadOnly() &&
      !this.impersonating();

    // A first ballot re-checks at submit time whether it would end the vote (#4726); the read fails open to false.
    this.voteService
      .getMyWouldEndVote(vote.uid)
      .pipe(takeUntil(this.cancelSubmit$), takeUntilDestroyed(this.destroyRef))
      .subscribe((wouldEndVote) => {
        if (!isCurrentSubmission()) return;
        if (!wouldEndVote) {
          this.submitFirstBallot(vote, isAbstain, userVoteContent, commentResponses);
          return;
        }
        // The drawer's own document Escape listener would close the drawer too, clearing the ballot: while the dialog is
        // open, take Escape in the capture phase, before both listeners, and treat it as Go back.
        const settled$ = new Subject<void>();
        const settle = () => {
          this.submissionGeneration++;
          settled$.next();
        };
        fromEvent<KeyboardEvent>(this.document, 'keydown', { capture: true })
          .pipe(
            filter((event) => event.key === 'Escape'),
            take(1),
            takeUntil(merge(settled$, this.cancelSubmit$)),
            takeUntilDestroyed(this.destroyRef)
          )
          .subscribe((event) => {
            if (!isCurrentSubmission()) return;
            settle();
            event.stopPropagation();
            this.confirmationService.close();
            this.submitting.set(false);
          });
        this.confirmationService.confirm({
          ...VOTE_LAST_VOTER_CONFIRMATION,
          accept: () => {
            if (!isCurrentSubmission()) return;
            settle();
            this.submitFirstBallot(vote, isAbstain, userVoteContent, commentResponses);
          },
          reject: () => {
            if (!isCurrentSubmission()) return;
            settle();
            this.submitting.set(false);
          },
        });
      });
  }

  // === Private Initializers ===
  /** Mirrors the former results drawer's initVote() (per @copilot-pull-request-reviewer, GH-3823 review): keying
   *  off voteId alone meant a manager who extended a vote's deadline while this drawer was closed, then
   *  reopened it on the same vote, saw the stale pre-extension deadline — voteId never changed, so the
   *  cached getVote() response was neither re-fetched nor bypassed. Keying off id/visible/listVote together
   *  and bypassing the cache on a deadline change (or a different-vote reselection) keeps a reopened drawer
   *  on the current deadline.
   *  Also mirrors that drawer's last-loaded fallback and skip-loading-flag behavior (per @cursor,
   *  GH-3823 review): a deadline change on the open vote re-runs this stream, and startWith(listVote) alone
   *  would seed it with whatever the caller's list row currently holds — if that row is a stale/partial
   *  summary object (or the list hasn't produced one yet), poll_questions drops out and rebuildForm() wipes
   *  the ballot the voter was filling in. Falling back to the last fetched detail for the same vote (instead
   *  of the raw listVote) and only flipping loadingVote when no fallback exists keeps the ballot intact.
   *  Initial change mode waits for the first detail request to settle; a usable error fallback is retained for later refreshes. */
  private initVote(): Signal<Vote | null> {
    let prevId: string | null = null;
    let prevDeadlineKey: string | null = null;
    let lastVoteId: string | null = null;
    let lastVote: Vote | null = null;

    const selection = computed(() => ({ id: this.voteId(), visible: this.visible(), listVote: this.listVote() }));

    return toSignal(
      toObservable(selection).pipe(
        distinctUntilChanged(
          (prev, curr) =>
            prev.id === curr.id &&
            prev.visible === curr.visible &&
            prev.listVote?.end_time === curr.listVote?.end_time &&
            prev.listVote?.end_time_timezone === curr.listVote?.end_time_timezone
        ),
        switchMap(({ id, visible, listVote }) => {
          if (!id) {
            this.loadingVote.set(false);
            prevId = null;
            prevDeadlineKey = null;
            lastVoteId = null;
            lastVote = null;
            return of(null);
          }
          if (!visible) {
            this.loadingVote.set(false);
            return EMPTY;
          }

          const deadlineKey = `${listVote?.end_time ?? ''}|${listVote?.end_time_timezone ?? ''}`;
          const selectionChanged = prevId !== null && prevId !== id;
          const deadlineChanged = prevId === id && prevDeadlineKey !== null && prevDeadlineKey !== deadlineKey;
          const skipCache = selectionChanged || deadlineChanged;
          prevId = id;
          prevDeadlineKey = deadlineKey;

          // Prefer the last fetched full detail over listVote (per @cursor, GH-3823 review): a deadline
          // change re-runs this stream with the caller's list row already carrying the new end_time, but
          // that row can be a partial summary missing poll_questions. Falling back to listVote only when no
          // full detail has been fetched yet for this vote keeps rebuildForm() from wiping the ballot.
          // Retain a settled list-row fallback after a failed first fetch for the same form-preservation guarantee.
          // When both exist, overlay listVote's deadline fields onto the cached detail (per @greptile-apps
          // and @copilot-pull-request-reviewer, GH-3823 review): listVote is the caller's source of truth for
          // an in-flight deadline extension, so keeping lastVote wholesale would show the voter the
          // pre-extension end_time if the detail refetch below then fails and catchError falls back to this
          // same value.
          const lastResolved = lastVoteId === id ? lastVote : null;
          // #4075: never trust an unconfirmed list-row poll_type for the ranked/single-choice decision
          // while the first detail fetch for this vote is in flight — wait for a confirmed fetch. A
          // missing poll_type already defaults to non-ranked everywhere it's read, so this transient
          // startWith emission can only bias toward the safe single-choice shape. If the fetch then
          // fails outright with no cached detail to fall back to, degrade to the list row's own
          // poll_type (per @dealako, #4076 review) rather than a doubly-unconfirmed guess — matching
          // how every other field (poll_questions, etc.) already behaves in that terminal-failure state.
          const listFallback = listVote ?? null;
          let fallback = lastResolved ?? (listVote ? { ...listVote, poll_type: undefined } : null);
          if (lastResolved && listVote) {
            fallback = { ...lastResolved, end_time: listVote.end_time, end_time_timezone: listVote.end_time_timezone };
          }
          if (!fallback || (this.changeMode() && !lastResolved)) {
            this.loadingVote.set(true);
          }

          return this.voteService.getVote(id, { skipCache }).pipe(
            tap((v) => {
              lastVoteId = id;
              lastVote = v;
            }),
            catchError(() => {
              const resolvedFallback = lastResolved ? fallback : listFallback;
              if (resolvedFallback) {
                lastVoteId = id;
                lastVote = resolvedFallback;
              }
              return of(resolvedFallback);
            }),
            finalize(() => this.loadingVote.set(false)),
            startWith(fallback)
          );
        })
      ),
      { initialValue: null }
    );
  }

  /** Loads the recorded ballot only while reviewing or changing it; missing content is an error, never a blank editable form. */
  private initMyBallot(): Signal<MyVoteBallot | null> {
    const selection = computed(() => ({
      id: this.voteId(),
      visible: this.visible(),
      reviewing: this.showsRecordedBallot() && !this.ballotPrivacyRestricted(),
    }));

    return toSignal(
      toObservable(selection).pipe(
        distinctUntilChanged((prev, curr) => prev.id === curr.id && prev.visible === curr.visible && prev.reviewing === curr.reviewing),
        switchMap(({ id, visible, reviewing }) => {
          this.ballotError.set(false);
          if (!id || !visible || !reviewing) {
            this.loadingBallot.set(false);
            return of(null);
          }

          this.loadingBallot.set(true);
          return this.voteService.getMyVoteBallot(id).pipe(
            map((ballot) => {
              if (!ballot || ballot.vote_uid !== id) {
                this.ballotError.set(true);
                return null;
              }
              // Taken with the ballot the editor shows, so a later read of the same ballot cannot change what a change sends.
              this.ballotEtag = this.voteService.getBallotEtag(id);
              return ballot;
            }),
            catchError(() => {
              this.ballotError.set(true);
              return of(null);
            }),
            finalize(() => this.loadingBallot.set(false)),
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
  }

  /** Review preserves saved choices absent from current metadata, without offering them on a first ballot. */
  private initQuestions(): Signal<PollQuestion[]> {
    return computed(() => {
      const vote = this.vote();
      const ballot = this.myBallot();
      if (!vote) return [];
      if (!this.showsRecordedBallot() || !ballot || ballot.vote_uid !== vote.uid) return vote.poll_questions ?? [];
      return buildVoteBallotQuestions(vote, ballot).map((question) => ({
        question_id: question.questionId,
        prompt: question.prompt,
        type: question.multiple ? 'multiple_choice' : 'single_choice',
        choices: [...question.choices, ...question.rankedChoices, ...question.unrankedChoices].map((choice) => ({
          choice_id: choice.choiceId,
          choice_text: choice.text,
        })),
      }));
    });
  }

  private initDrawerPt(): Signal<Record<string, unknown>> {
    return computed(() => {
      const hasBallot = !this.loadingVote() && this.questions().length > 0;
      const restricted = this.impersonating() && (!this.showsRecordedBallot() || this.ballotPrivacyRestricted());
      return { footer: { class: hasBallot && !restricted ? 'border-t border-slate-200' : 'hidden' } };
    });
  }

  private initIsRankedPoll(): Signal<boolean> {
    return computed(() => isRankedPollType(this.vote()?.poll_type));
  }

  private initSubmitDisabled(): Signal<boolean> {
    return computed(() => {
      this.formVersion(); // re-evaluate when controls are added/removed/disabled via { emitEvent: false }
      if (this.submitting()) return true;
      if (this.ballotReadOnly() || this.impersonating()) return true;
      // Change mode needs the recorded ballot applied before anything can be saved.
      if (this.changeMode() && !this.myBallot()) return true;
      if (!this.commentForm.valid) return true;
      if (this.abstain()) return false;
      return !this.form.valid;
    });
  }

  private initCommentPrompts(): Signal<PollCommentPrompt[]> {
    return computed(() => {
      const vote = this.vote();
      const ballot = this.myBallot();
      if (!this.showsRecordedBallot() || !vote || ballot?.vote_uid !== vote.uid) return vote?.poll_comment_prompts ?? [];
      return buildBallotCommentPrompts(vote.poll_comment_prompts, ballot.comment_responses);
    });
  }

  private initCommentPromptsData(): Signal<CommentResponseFormData[]> {
    return computed(() => {
      this.formVersion(); // re-evaluate when comment controls are added/removed
      return getCommentPromptsData(this.commentForm, this.commentPrompts());
    });
  }

  private initRankedOrderByQuestion(): Signal<Map<string, UserChoice[]>> {
    return computed(() => {
      this.formVersion(); // re-evaluate when ranked-order setValue calls bumpFormVersion
      const result = new Map<string, UserChoice[]>();
      if (!this.isRankedPoll()) return result;
      for (const question of this.questions()) {
        // Defensive Array.isArray — if a stale non-array control value lingers (e.g. mid-session vote reshape), fall back to declared order.
        const raw = this.form.get(question.question_id)?.value;
        const order = Array.isArray(raw) ? (raw as string[]) : null;
        if (!order) {
          result.set(question.question_id, question.choices);
          continue;
        }
        const byId = new Map(question.choices.map((c) => [c.choice_id, c]));
        result.set(
          question.question_id,
          order.map((id) => byId.get(id)).filter((c): c is UserChoice => !!c)
        );
      }
      return result;
    });
  }

  private initUnrankedChoicesByQuestion(): Signal<Map<string, UserChoice[]>> {
    return computed(() => {
      const result = new Map<string, UserChoice[]>();
      if (!this.showsRecordedBallot() || !this.isRankedPoll()) return result;
      const ranked = this.rankedOrderByQuestion();
      for (const question of this.questions()) {
        const selected = new Set((ranked.get(question.question_id) ?? []).map((choice) => choice.choice_id));
        result.set(
          question.question_id,
          question.choices.filter((choice) => !selected.has(choice.choice_id))
        );
      }
      return result;
    });
  }

  // === Private Helpers ===
  /** First ballots seed every rank; review waits for the recorded preferences. */
  private rebuildForm(questions: PollQuestion[]): void {
    const currentPollType = this.vote()?.poll_type ?? PollType.GENERIC;
    const pollIsRanked = this.isRankedPoll();
    // If poll_type flipped between builds (e.g., list vote omitted it → detail fetch supplied a ranked one), wipe all controls so they get re-added with the correct shape.
    if (this.lastBuiltPollType !== null && this.lastBuiltPollType !== currentPollType) {
      for (const existingId of Object.keys(this.form.controls)) {
        this.form.removeControl(existingId, { emitEvent: false });
      }
    }
    this.lastBuiltPollType = currentPollType;
    const desiredIds = new Set(questions.map((q) => q.question_id));
    for (const existingId of Object.keys(this.form.controls)) {
      if (!desiredIds.has(existingId)) this.form.removeControl(existingId, { emitEvent: false });
    }
    for (const question of questions) {
      if (this.form.get(question.question_id)) continue;
      if (pollIsRanked) {
        const seeded = this.showsRecordedBallot() ? [] : question.choices.map((c) => c.choice_id);
        this.form.addControl(question.question_id, new FormControl<string[]>(seeded, { nonNullable: true, validators: [Validators.required] }), {
          emitEvent: false,
        });
      } else if (question.type === 'multiple_choice') {
        this.form.addControl(question.question_id, new FormControl<string[]>([], { nonNullable: true, validators: [Validators.required] }), {
          emitEvent: false,
        });
      } else {
        this.form.addControl(question.question_id, new FormControl<string | null>(null, Validators.required), { emitEvent: false });
      }
    }
    this.bumpFormVersion();
  }

  /**
   * Displays the recorded ballot in the same controls used for voting (#4331). Reapply after a
   * ballot or control-shape change, keeping controls locked while loading and whenever ballotReadOnly holds.
   */
  private applyBallotPrefill(): void {
    const vote = this.vote();
    const ballot = this.myBallot();
    this.syncControls();
    if (!this.showsRecordedBallot() || !vote || !ballot || ballot.vote_uid !== vote.uid) return;

    const key = [
      vote.uid,
      ballot.vote_creation_time ?? '',
      this.lastBuiltPollType ?? '',
      Object.keys(this.form.controls).join(','),
      Object.keys(this.commentForm.controls).join(','),
    ].join('|');
    if (key === this.appliedPrefillKey) return;
    this.appliedPrefillKey = key;

    const prefill = mapMyBallotToCastForm({ ...vote, poll_questions: this.questions() }, ballot);
    // An abstention can carry no answers. Never retain choices from an earlier ballot or draft.
    for (const question of this.questions()) {
      const emptyValue = this.isRankedPoll() || question.type === 'multiple_choice' ? [] : null;
      this.form.get(question.question_id)?.setValue(emptyValue, { emitEvent: false });
    }
    for (const [questionId, value] of Object.entries(prefill.answers)) {
      this.form.get(questionId)?.setValue(value, { emitEvent: false });
    }
    // Emitting updates the displayed abstention while syncControls applies the current lock state.
    this.abstainControl.setValue(prefill.abstain);
    for (const [promptId, text] of Object.entries(prefill.comments)) {
      this.commentForm.get(promptId)?.setValue(text, { emitEvent: false });
    }
    this.bumpFormVersion();
  }

  /** Submits a first ballot (POST); called directly or once the voter confirms the last-voter dialog (#4726). */
  private submitFirstBallot(
    vote: Vote,
    isAbstain: boolean,
    userVoteContent: VoteAnswerInput[] | undefined,
    commentResponses: CommentResponseInput[] | undefined
  ): void {
    this.voteService
      .submitMyResponse(vote.uid, {
        abstain: isAbstain,
        userVoteContent,
        commentResponses,
      })
      .pipe(
        takeUntil(this.cancelSubmit$),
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
          this.visible.set(false);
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

  /** Saves a changed ballot (#4723). Comments are always sent so a cleared comment replaces the stored one. */
  private submitChange(
    voteUid: string,
    abstain: boolean,
    userVoteContent: VoteAnswerInput[] | undefined,
    commentResponses: CommentResponseInput[] | undefined
  ): void {
    this.voteService
      .updateMyResponse(voteUid, { abstain, user_vote_content: userVoteContent, comment_responses: commentResponses ?? [] }, this.ballotEtag)
      .pipe(
        takeUntil(this.cancelSubmit$),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.submitting.set(false))
      )
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Vote updated',
            detail: `Your ${abstain ? 'abstention' : 'ballot'} has been updated.`,
            life: 3000,
          });
          this.voteSubmitted.emit(voteUid);
          this.visible.set(false);
        },
        error: (err: unknown) => {
          const body = err instanceof HttpErrorResponse ? (err.error as { error?: unknown; code?: unknown } | null) : null;
          const message = typeof body?.error === 'string' ? body.error.toLowerCase() : '';
          const status = err instanceof HttpErrorResponse ? err.status : undefined;
          if (status === 409 && message.includes(VOTE_CHANGE_NOT_ALLOWED)) {
            this.messageService.add({ severity: 'warn', summary: "This vote doesn't allow changes", detail: VOTE_BALLOT_FINAL_STATE, life: 5000 });
            this.changeBlockedFor.update((ids) => new Set(ids).add(voteUid));
            this.visible.set(false);
            return;
          }
          // #5964: an ended vote or a removed voter can never be updated, so block further edits; a ballot that
          // isn't found may come back, so it only closes. All three refresh the host's list.
          if (status === 400 && message.includes(VOTE_UPSTREAM_ENDED)) {
            this.messageService.add({ severity: 'warn', summary: 'This vote has ended', detail: VOTE_BALLOT_ENDED_STATE, life: 5000 });
            this.changeBlockedFor.update((ids) => new Set(ids).add(voteUid));
            this.visible.set(false);
            this.ballotUnavailable.emit(voteUid);
            return;
          }
          if (
            (status === 404 && body?.code === VOTE_VOTER_REMOVED_ERROR_CODE) ||
            (status === 400 && VOTE_UPSTREAM_UPDATE_REMOVAL_MESSAGES.some((fragment) => message.includes(fragment)))
          ) {
            this.messageService.add({ severity: 'warn', summary: "You're no longer a voter", detail: VOTE_BALLOT_REMOVED_STATE, life: 5000 });
            this.changeBlockedFor.update((ids) => new Set(ids).add(voteUid));
            this.visible.set(false);
            this.ballotUnavailable.emit(voteUid);
            return;
          }
          if (status === 404) {
            this.messageService.add({ severity: 'error', summary: 'Unable to update vote', detail: VOTE_BALLOT_NOT_FOUND, life: 5000 });
            this.visible.set(false);
            this.ballotUnavailable.emit(voteUid);
            return;
          }
          if (status === 429) {
            this.messageService.add({ severity: 'warn', summary: 'Too many requests', detail: VOTE_RATE_LIMITED_MESSAGE, life: 5000 });
            return;
          }
          // The ballot changed after this editor read it. Reopening reads it again; a retry from here would be refused again.
          if (status === 412) {
            this.messageService.add({ severity: 'warn', summary: 'Ballot changed', detail: VOTE_BALLOT_STALE_STATE, life: 5000 });
            this.visible.set(false);
            return;
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to update vote',
            detail: 'Something went wrong updating your ballot. Please try again.',
            life: 5000,
          });
        },
      });
  }

  private syncControls(): void {
    if (this.ballotReadOnly() || this.impersonating() || this.abstainControl.value) this.form.disable({ emitEvent: false });
    else this.form.enable({ emitEvent: false });
    if (this.ballotReadOnly() || this.impersonating()) {
      this.commentForm.disable({ emitEvent: false });
      this.abstainControl.disable({ emitEvent: false });
    } else {
      this.commentForm.enable({ emitEvent: false });
      this.abstainControl.enable({ emitEvent: false });
    }
  }

  private bumpFormVersion(): void {
    this.formVersion.update((v) => v + 1);
  }

  private buildAnswers(questions: PollQuestion[]): VoteAnswerInput[] {
    const pollIsRanked = this.isRankedPoll();
    return questions.map((q) => {
      const raw = this.form.get(q.question_id)?.value as string | string[] | null | undefined;
      if (pollIsRanked) {
        const order = Array.isArray(raw) ? raw : [];
        return {
          question_id: q.question_id,
          ranked_choices: order.map((choiceId, idx) => ({ choice_id: choiceId, choice_rank: idx + 1 })),
        };
      }
      return {
        question_id: q.question_id,
        choice_ids: this.normaliseChoiceIds(raw),
      };
    });
  }

  private normaliseChoiceIds(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw as string[];
    if (typeof raw === 'string' && raw.length > 0) return [raw];
    return [];
  }
}
