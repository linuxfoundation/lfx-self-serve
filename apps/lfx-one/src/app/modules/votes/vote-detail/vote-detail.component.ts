// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser, isPlatformServer, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, PLATFORM_ID, REQUEST_CONTEXT, signal, Signal, viewChild } from '@angular/core';
import { VoteDescriptionPipe } from '../pipes/vote-description.pipe';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { ShareSlideComponent } from '@components/share-slide/share-slide.component';
import { StatCardGridComponent } from '@components/stat-card-grid/stat-card-grid.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  VOTE_DETAIL_DEFAULT_TAB,
  VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS,
  VOTE_DETAIL_RESULTS_POLL_OPTIONS,
  VOTE_DETAIL_SUMMARY_CARD_ACTIONS,
  VOTE_DETAIL_TABS,
  VOTE_DETAIL_VALID_TABS,
  VOTE_VOTERS_ABSTAINED_CHOICE_KEY,
  VOTE_IMPERSONATION_PRIVATE_NOTICE,
  VOTE_IMPERSONATION_READ_ONLY_NOTICE,
  VOTE_DETAIL_SUMMARY_CARD_SUB_LINE_CLASS,
  VOTE_OVERVIEW_COMMENT_PREVIEW_LIMIT,
  DUE_DATE_LABELS,
} from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, PollStatus, PollType } from '@lfx-one/shared/enums';
import {
  CommentResponseView,
  CondorcetBallotsKey,
  CondorcetBallotsRead,
  CondorcetQuestionView,
  MyVoteBallot,
  MyVoteResponse,
  PollCommentPrompt,
  PollCommentResult,
  RankedQuestionView,
  ServerRequestContext,
  StatCardCta,
  StatCardItem,
  StatCardProgress,
  Vote,
  VoteCommentAnonymityReason,
  VoteDetailState,
  VoteDetailSummaryCardAction,
  VoteDetailTab,
  VoteDetailTabOption,
  VoteMajorityQuestionOutcome,
  VoteMajorityQuorumStatus,
  VoteMajorityRules,
  VoteOverviewOutcome,
  VoteParticipationStats,
  VoteResultsQuestion,
  VoteResultsResponse,
  VoteResultsSummaryLine,
  VoterResultsState,
  VoteVoter,
} from '@lfx-one/shared/interfaces';
import {
  applyMajorityOutcomeToQuestions,
  buildCondorcetOverviewOutcome,
  buildCondorcetQuestionViews,
  condorcetBallotsMatchResults,
  buildRankedOverviewOutcome,
  buildMajorityLeaderLines,
  buildMajorityOverviewOutcome,
  buildMajorityQuestionOutcomes,
  buildRankedQuestionViews,
  buildVoteResultsQuestions,
  buildVoteResultsSummary,
  canVoterFetchVoteResults,
  computeMajorityQuorumStatus,
  computeParticipationSegments,
  computeVoteParticipationStats,
  describeMajorityMethod,
  formatSeatCount,
  getRecentCommentResponses,
  getUserTimezone,
  isRankedPollType,
  mergeCommentResults,
  normalizePollStatus,
  resolveVoterResultsState,
  toAbsoluteUrl,
  toMajorityRules,
  votePermalinkPath,
  votePresenterPath,
} from '@lfx-one/shared/utils';
import { DueDateLabelPipe } from '@pipes/due-date-label.pipe';
import { LinkifyHtmlPipe } from '@pipes/linkify-html.pipe';
import { CommitteeService } from '@services/committee.service';
import { ProjectService } from '@services/project.service';
import { VoteService } from '@services/vote.service';
import { UserService } from '@services/user.service';
import { ExternalLinksDirective } from '@shared/directives/external-links.directive';
import { exportSlideImage, voteSlideFileName, voteSlideToast } from '@shared/utils/slide-export.util';
import { createVisibilityPoll } from '@shared/utils/visibility-poll.util';
import { resolveVoteCanManage } from '@shared/utils/write-access.util';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  merge,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  tap,
  takeUntil,
  takeWhile,
  throwError,
} from 'rxjs';

import { NotFoundComponent } from '../../not-found/not-found.component';
import { VoteAbstainResultComponent } from '../components/vote-abstain-result/vote-abstain-result.component';
import { VoteCastDrawerComponent } from '../components/vote-cast-drawer/vote-cast-drawer.component';
import { VoteCommentItemComponent } from '../components/vote-comment-item/vote-comment-item.component';
import { VoteCommentResultsComponent } from '../components/vote-comment-results/vote-comment-results.component';
import { VoteCondorcetResultsComponent } from '../components/vote-condorcet-results/vote-condorcet-results.component';
import { VoteDetailFactsComponent } from '../components/vote-detail-facts/vote-detail-facts.component';
import { VoteDetailHeaderComponent } from '../components/vote-detail-header/vote-detail-header.component';
import { VoteMajorityOutcomeComponent } from '../components/vote-majority-outcome/vote-majority-outcome.component';
import { VoteMajorityQuorumComponent } from '../components/vote-majority-quorum/vote-majority-quorum.component';
import { VoteMyBallotComponent } from '../components/vote-my-ballot/vote-my-ballot.component';
import { VoteOptionResultsComponent } from '../components/vote-option-results/vote-option-results.component';
import { VoteOverviewOutcomeComponent } from '../components/vote-overview-outcome/vote-overview-outcome.component';
import { VoteParticipationCardComponent } from '../components/vote-participation-card/vote-participation-card.component';
import { VoteRankedQuestionResultsComponent } from '../components/vote-ranked-question-results/vote-ranked-question-results.component';
import { VoteReminderDialogComponent } from '../components/vote-reminder-dialog/vote-reminder-dialog.component';
import { VoteVotersComponent } from '../components/vote-voters/vote-voters.component';

/**
 * Vote detail page (#3913). Route: /votes/:id — the shareable vote permalink, the reminder-email target, and the
 * in-app vote destination (#3915), except active My Votes ballots still awaiting a response, which open on the list (#4330).
 *
 * The manager view follows write access on the vote (project writer, then committee writer — `resolveVoteCanManage`),
 * never the lens. Voters see only their own response, and totals and comments
 * after the vote closes (the shared `canVoterFetchVoteResults` / `resolveVoterResultsState` rules). A vote the user can't
 * view (400/403/404) renders the shared not-found page in place with HTTP 404 under SSR, so a missing vote and a
 * forbidden one look identical; any other failure is a retry card. SSR stops after the vote fetch and paints the loading
 * skeleton; everything else resolves in the browser. An invited voter still awaiting a ballot on an
 * active vote gets the cast drawer once on load, as the reminder email intends.
 *
 * The Voters tab (#3914) lists each invited voter's current ballot. It shows only to a manager on a vote that is open or
 * closed (`showVotersTab`), the same rules GET /api/votes/:uid/voters enforces; on a vote that is not explicitly named it is
 * participation-only (#3916). The results' count links and the comments' "View ballot" links open it through
 * `voters_choice` / `voters_ballot`; both links and both params are named-vote only (`showNamedBallotLinks`).
 *
 * On a pseudo-anonymous vote the BFF holds totals, the abstention count and comments until the vote ends (`results_held`,
 * #3916): the page shows a held panel in their place and keeps the participation numbers.
 *
 * Non-managers see comments as text only, on named votes too (#4330) — the BFF strips commenter identity for them.
 * Until manager access or a successful, non-removed invitation lookup for this vote is verified (`showVoteDetails`),
 * the page shows only the header basics and the loading or voter-state panel.
 */
@Component({
  selector: 'lfx-vote-detail',
  imports: [
    NgTemplateOutlet,
    ButtonComponent,
    CardComponent,
    ExternalLinksDirective,
    LinkifyHtmlPipe,
    VoteDescriptionPipe,
    NotFoundComponent,
    SkeletonModule,
    StatCardGridComponent,
    TagComponent,
    VoteAbstainResultComponent,
    VoteCastDrawerComponent,
    VoteCommentItemComponent,
    VoteCommentResultsComponent,
    VoteCondorcetResultsComponent,
    VoteDetailFactsComponent,
    VoteDetailHeaderComponent,
    VoteMajorityOutcomeComponent,
    VoteMajorityQuorumComponent,
    VoteMyBallotComponent,
    VoteOptionResultsComponent,
    VoteOverviewOutcomeComponent,
    VoteParticipationCardComponent,
    VoteRankedQuestionResultsComponent,
    ShareSlideComponent,
    VoteVotersComponent,
  ],
  providers: [DialogService, DueDateLabelPipe],
  templateUrl: './vote-detail.component.html',
})
export class VoteDetailComponent {
  // === Services ===
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly voteService = inject(VoteService);
  private readonly userService = inject(UserService);
  private readonly projectService = inject(ProjectService);
  private readonly committeeService = inject(CommitteeService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly reqContext = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;
  private readonly dueDateLabelPipe = inject(DueDateLabelPipe);

  // Resolved once per browser session — SSR has no `Intl` zone, so dates fall back to UTC there.
  protected readonly viewerTimezone: string = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';

  /** Re-runs the vote load: `retry` shows the skeleton again, `refresh` (after a ballot) reloads in place. */
  private readonly reload$ = new BehaviorSubject<'retry' | 'refresh'>('retry');
  /** Authoritative metadata read by the results poll joins the same state stream as the initial load. */
  private readonly polledVote$ = new Subject<Vote>();

  // === Writable Signals ===
  protected readonly castDrawerVisible = signal<boolean>(false);
  protected readonly votersRefreshTick = signal<number>(0);
  protected readonly slideBusy = signal<boolean>(false);
  protected readonly impersonating = this.userService.impersonating;
  protected readonly impersonationReadOnlyNotice = VOTE_IMPERSONATION_READ_ONLY_NOTICE;
  protected readonly impersonationPrivateNotice = VOTE_IMPERSONATION_PRIVATE_NOTICE;
  protected readonly myResponseLoading = signal<boolean>(false);
  /** True when the most recent my-response call failed (non-404) — a transient failure must not collapse into not-participant. */
  protected readonly myResponseError = signal<boolean>(false);
  protected readonly myBallotLoading = signal<boolean>(false);
  protected readonly myBallotError = signal<boolean>(false);
  /** Records a settled lookup even when the viewer has no response row; null alone cannot identify its vote. */
  private readonly myResponseLoadedFor = signal<string | null>(null);
  /** Final badges require this vote's successful, non-held results read after closure was confirmed. */
  private readonly finalResultsFor = signal<string | null>(null);
  /** Results status belongs to its request's vote, just like the retained payload. */
  private readonly voteResultsStatus = signal<{ voteId: string | null; loading: boolean; error: boolean; stale: boolean }>({
    voteId: null,
    loading: false,
    error: false,
    stale: false,
  });
  /** Bumped after a ballot is submitted so my-response and results reload. */
  private readonly refreshTick = signal<number>(0);
  /** The vote a ballot was cast on from this page — it reads as submitted before the refreshed (indexed) response catches up. */
  private readonly submittedBallotFor = signal<string | null>(null);
  /** Comment-question expansion choices survive tab switches and same-vote refreshes. */
  protected readonly commentExpansionState = signal<Map<string, boolean>>(new Map());

  // === Route Params (toSignal) ===
  protected readonly voteId: Signal<string | null> = this.initVoteId();
  private readonly requestedTab: Signal<VoteDetailTab> = this.initRequestedTab();
  private readonly requestedVotersChoice: Signal<string | null> = toSignal(this.route.queryParamMap.pipe(map((m) => m.get('voters_choice'))), {
    initialValue: null,
  });
  private readonly requestedVotersBallot: Signal<string | null> = toSignal(this.route.queryParamMap.pipe(map((m) => m.get('voters_ballot'))), {
    initialValue: null,
  });

  // === Data Signals (Complex — init via private functions) ===
  /** Single load-state stream: loading, not-found, transient error and the loaded vote derive from one emission. */
  protected readonly state: Signal<VoteDetailState> = this.initState();
  protected readonly vote: Signal<Vote | null> = computed(() => (this.state().vote?.uid === this.voteId() ? this.state().vote : null));
  /** The viewer's vote_response row; null+loaded means never invited, null+loading means in flight. */
  protected readonly myResponse: Signal<MyVoteResponse | null> = this.initMyResponse();
  /** Write access on the vote; null while the check is running. */
  protected readonly canManage: Signal<boolean | null> = this.initCanManage();
  protected readonly audience: Signal<'voter' | 'creator'> = computed(() => (this.canManage() ? 'creator' : 'voter'));
  /**
   * The body waits for both access inputs, so a manager never flashes the voter panel (or the reverse). A post-ballot
   * refresh keeps the previous response until the new one lands, so only the first load shows the skeleton — but only a
   * response for this same vote, never one left over from the previously opened vote.
   */
  protected readonly accessLoading: Signal<boolean> = computed(() => this.canManage() === null || this.myResponseLoadedFor() !== this.vote()?.uid);
  protected readonly voteResults: Signal<VoteResultsResponse | null> = this.initVoteResults();
  protected readonly loadingVoteResults: Signal<boolean> = this.initLoadingVoteResults();
  protected readonly voteResultsError: Signal<boolean> = computed(() => this.voteResultsStatus().voteId === this.vote()?.uid && this.voteResultsStatus().error);
  protected readonly voteResultsStale: Signal<boolean> = computed(() => this.voteResultsStatus().voteId === this.vote()?.uid && this.voteResultsStatus().stale);
  /** Settled, successful results — participation totals wait for these, since `computeVoteParticipationStats(null)` reads as zero. */
  protected readonly hasLoadedResults: Signal<boolean> = computed(() => !!this.voteResults() && !this.loadingVoteResults() && !this.voteResultsError());
  /** Pseudo-anonymous totals, abstentions and comments are held until the vote ends (#3916) — a missing `num_abstained` must not read as 0. */
  protected readonly resultsHeld: Signal<boolean> = computed(() => this.voteResults()?.results_held === true);

  // === Computed Signals ===
  /** Voters tab: a manager (never while the access check runs) on a vote that is open or closed, never a draft. */
  protected readonly showVotersTab: Signal<boolean> = this.initShowVotersTab();
  /** A missing privacy flag fails closed, as the server does (#3911). */
  protected readonly isPseudoAnonymous: Signal<boolean> = computed(() => this.vote()?.pseudo_anonymity !== false);
  protected readonly ballotPrivacyRestricted = computed(() => this.impersonating() && this.isPseudoAnonymous());
  /** Ballot and "View voters" links (and their deep-link params) — explicitly named votes only, even though the tab now shows on any vote (#3916). */
  protected readonly showNamedBallotLinks: Signal<boolean> = computed(() => this.showVotersTab() && !this.isPseudoAnonymous());
  protected readonly votersChoice: Signal<string | null> = computed(() => (this.showNamedBallotLinks() ? this.requestedVotersChoice() : null));
  protected readonly votersBallot: Signal<string | null> = computed(() => (this.showNamedBallotLinks() ? this.requestedVotersBallot() : null));
  protected readonly tabs: Signal<readonly VoteDetailTabOption[]> = this.initTabs();
  protected readonly activeTab: Signal<VoteDetailTab> = this.initActiveTab();
  private readonly hasSubmittedBallot: Signal<boolean> = computed(() => !!this.vote() && this.submittedBallotFor() === this.vote()?.uid);
  protected readonly voterState: Signal<VoterResultsState> = this.initVoterState();
  /** The viewer's own current ballot, read only for a voter whose ballot is recorded on an active vote (#4331). */
  protected readonly myBallot: Signal<MyVoteBallot | null> = this.initMyBallot();
  /** A settled voter view for someone never invited or removed from the vote (#4330) — the page trims to the voter-state panel. */
  protected readonly isOutsider: Signal<boolean> = computed(
    () => !this.accessLoading() && this.audience() === 'voter' && (this.voterState() === 'not_participant' || this.voterState() === 'access_denied')
  );
  /** Non-basic details require verified manager access or a successful, non-removed invitation lookup (#4330). */
  protected readonly showVoteDetails: Signal<boolean> = this.initShowVoteDetails();
  /** Shared privacy gate for the Overview preview and the Comments tab. */
  protected readonly commentsAnonymous: Signal<boolean> = computed(() => this.isPseudoAnonymous() || this.audience() === 'voter');
  /** Why comments render without names: the vote is pseudo-anonymous, or the viewer is not a manager (#4330). */
  protected readonly commentAnonymityReason: Signal<VoteCommentAnonymityReason> = computed(() =>
    this.isPseudoAnonymous() ? 'pseudo_anonymous' : 'voter_view'
  );
  /** Present and Copy slide: a manager on an active or ended vote; votePresenterGuard re-checks `vote#writer`. */
  protected readonly canPresent: Signal<boolean> = computed(() => {
    const status = normalizePollStatus(this.vote()?.status);
    return this.audience() === 'creator' && (status === PollStatus.ACTIVE || status === PollStatus.ENDED);
  });
  /** Send ballots now (#4363): a manager on an active vote; the BFF re-checks `vote#writer`. */
  protected readonly canSendBallots: Signal<boolean> = computed(
    () => this.audience() === 'creator' && normalizePollStatus(this.vote()?.status) === PollStatus.ACTIVE
  );
  /** The quorum card's Send reminder (#6486), gated like the header's: a manager on an active vote with verified details. */
  protected readonly canSendReminder: Signal<boolean> = computed(() => this.audience() === 'creator' && this.isActive() && this.showVoteDetails());
  protected readonly slideLink: Signal<string> = computed(() => toAbsoluteUrl(votePermalinkPath(this.vote()?.uid ?? ''), isPlatformBrowser(this.platformId)));
  private readonly slideRef = viewChild<ElementRef<HTMLElement>>('slide');
  private readonly slideComponent = viewChild(ShareSlideComponent);

  /** Results (and comments) render for a manager, or for a voter once the vote closed; every other voter gets a state panel. */
  protected readonly showsResults: Signal<boolean> = computed(
    () => this.audience() === 'creator' || (this.voterState() === 'closed' && !this.myResponseError())
  );
  protected readonly canCastVote: Signal<boolean> = computed(
    () => !this.impersonating() && !this.hasSubmittedBallot() && this.isAwaitingBallot(this.vote(), this.myResponse())
  );
  protected readonly isActive: Signal<boolean> = computed(() => normalizePollStatus(this.vote()?.status) === PollStatus.ACTIVE);
  /** Formally ended. A draft (`disabled`) is neither active nor ended, so "closed" copy keys on this, never on `!isActive`. */
  protected readonly isEnded: Signal<boolean> = computed(() => normalizePollStatus(this.vote()?.status) === PollStatus.ENDED);
  /** Non-ranked poll types (generic, majority, and anything unrecognized) render the plurality layout — see isRankedPollType. */
  protected readonly isGenericPoll: Signal<boolean> = computed(() => !isRankedPollType(this.vote()?.poll_type));
  protected readonly participationStats: Signal<VoteParticipationStats> = computed(() => computeVoteParticipationStats(this.voteResults()));
  /** Abstain UI follows the data, not just the flag. */
  protected readonly showAbstain: Signal<boolean> = computed(
    () => !this.voteResultsError() && (!!this.vote()?.allow_abstain || this.participationStats().abstainedVoters > 0)
  );
  protected readonly isVoteClosed: Signal<boolean> = this.initIsVoteClosed();
  /** Overview results tag — a draft reads "Not open yet", never "Voting in progress"; final results read as complete (#6124). */
  protected readonly resultsStatusTag: Signal<{ value: string; severity: 'success' | 'secondary'; icon?: string }> = this.initResultsStatusTag();
  /** Majority votes (#6392) are judged here against their quorum and winning threshold, because upstream computes no winner. */
  protected readonly isMajorityPoll: Signal<boolean> = computed(() => this.vote()?.poll_type === PollType.MAJORITY);
  protected readonly majorityRules: Signal<VoteMajorityRules> = computed(() => toMajorityRules(this.vote()));
  /** Plain-language rules note at the top of a Majority vote's Results tab, from the vote's own quorum and threshold (#6487). */
  protected readonly majorityMethodNote: Signal<string> = computed(() => describeMajorityMethod(this.majorityRules()));
  protected readonly majorityQuorum: Signal<VoteMajorityQuorumStatus> = computed(() => computeMajorityQuorumStatus(this.voteResults(), this.majorityRules()));
  /** A Majority verdict waits for ended status and released final totals: 100% turnout on an open vote declares nothing. */
  protected readonly showMajorityVerdict: Signal<boolean> = computed(
    () => this.isMajorityPoll() && this.isEnded() && this.isVoteClosed() && !this.resultsHeld()
  );
  /** Majority outcomes by question id; every outcome is "none" until {@link showMajorityVerdict}. */
  protected readonly majorityOutcomes: Signal<Map<string, VoteMajorityQuestionOutcome>> = computed(
    () =>
      new Map(
        buildMajorityQuestionOutcomes(this.voteResults(), this.majorityRules(), this.showMajorityVerdict()).map((outcome) => [outcome.questionId, outcome])
      )
  );
  /** Plurality tags follow the most votes; Majority tags follow the verdict, so a missed quorum or threshold shows no Winner. */
  protected readonly questionsWithResults: Signal<VoteResultsQuestion[]> = this.initQuestionsWithResults();
  /** "Closes today" / "Closes tomorrow" on an active vote in the viewer's timezone, else empty — turns the quorum card amber (#6486). */
  protected readonly majorityClosingLabel: Signal<string> = this.initMajorityClosingLabel();
  /** Live leader line per question on the quorum card (#6486); none once the verdict shows or while totals are held. */
  protected readonly majorityLeaderLines: Signal<string[]> = computed(() =>
    this.showMajorityVerdict() || this.resultsHeld() ? [] : buildMajorityLeaderLines(this.questionsWithResults(), this.majorityOutcomes())
  );
  protected readonly rankedQuestions: Signal<RankedQuestionView[]> = computed(() =>
    buildRankedQuestionViews(this.voteResults(), this.vote()?.poll_type, this.vote()?.num_winners)
  );
  /** Configured seats are safe to show even when pseudo-anonymous tallies are held (#6669). */
  protected readonly meekStvSeatLine: Signal<string | null> = computed(() => {
    const vote = this.vote();
    const seats = vote?.poll_type === PollType.MEEK_STV ? formatSeatCount(vote.num_winners) : null;
    return seats ? `Filling ${seats}` : null;
  });
  /** Ranked outcomes from main wait for ended status and released final totals. */
  protected readonly showRankedOutcome: Signal<boolean> = computed(() => this.isEnded() && this.isVoteClosed());
  /** Condorcet IRV gets its own results layout (#5969); other ranked methods retain main's outcome and standings. */
  protected readonly isCondorcetPoll: Signal<boolean> = computed(() => this.vote()?.poll_type === PollType.CONDORCET_IRV);
  /** Managers on Results only; `closed` here means voting ended and final totals were released, not 100% participation. */
  private readonly condorcetBallotsKey: Signal<CondorcetBallotsKey | null> = this.initCondorcetBallotsKey();
  private readonly condorcetBallotsRead: Signal<CondorcetBallotsRead | null> = this.initCondorcetBallotsRead();
  private readonly condorcetBallots: Signal<VoteVoter[] | null> = computed(() => {
    const read = this.condorcetBallotsRead();
    if (!this.condorcetBallotsKey()?.active || !read || read.uid !== this.vote()?.uid) return null;
    return read.voters;
  });
  protected readonly condorcetBallotsLoading: Signal<boolean> = computed(() => {
    const key = this.condorcetBallotsKey();
    return !!key?.active && this.condorcetBallotsRead()?.uid !== key.uid;
  });
  protected readonly condorcetBallotsStale: Signal<boolean> = computed(() => this.condorcetBallots() !== null && this.condorcetBallotsRead()?.stale === true);
  protected readonly condorcetBallotsConfirming: Signal<boolean> = computed(
    () => !!this.condorcetBallotsKey()?.active && this.condorcetBallotsRead()?.confirming === true
  );
  protected readonly condorcetBallotsMismatch: Signal<boolean> = computed(() => {
    const ballots = this.condorcetBallots();
    const results = this.voteResults();
    return this.condorcetBallotsKey()?.closed === true && ballots !== null && !!results && !condorcetBallotsMatchResults(results, ballots);
  });
  protected readonly condorcetQuestions: Signal<CondorcetQuestionView[]> = computed(() =>
    buildCondorcetQuestionViews(this.voteResults(), this.condorcetBallots())
  );
  /** One leader line per question for the Overview results card; `overviewOutcomes` replaces it once a ranked vote is final or a Majority verdict is shown (#6124, #6392). */
  protected readonly overviewSummary: Signal<VoteResultsSummaryLine[]> = computed(() =>
    // A Majority vote reads as live ("leads with") until its verdict, so an open vote at 100% turnout never names a winner.
    buildVoteResultsSummary(
      this.questionsWithResults(),
      this.rankedQuestions(),
      this.isGenericPoll(),
      this.isMajorityPoll() ? this.showMajorityVerdict() : this.isVoteClosed()
    )
  );
  /** Final ranked (#6124) or closed Majority (#6392, #6487) outcomes for the Overview results card by question id; empty until the vote has ended with final results. */
  protected readonly overviewOutcomes: Signal<Map<string, VoteOverviewOutcome>> = this.initOverviewOutcomes();
  /** The lone generic question that renders as bars on the Overview results card; null for ranked and multi-question votes (#4769). */
  protected readonly overviewQuestion: Signal<VoteResultsQuestion | null> = computed(() => {
    const questions = this.questionsWithResults();
    return this.isGenericPoll() && questions.length === 1 ? questions[0] : null;
  });
  protected readonly commentResults: Signal<PollCommentResult[]> = this.initCommentResults();
  protected readonly commentPrompts: Signal<PollCommentPrompt[]> = computed(() => this.commentResults().map((result) => result.prompt));
  protected readonly commentPromptCount: Signal<number> = computed(() =>
    Math.max(this.vote()?.poll_comment_prompts?.length ?? 0, this.commentResults().length)
  );
  protected readonly commentCount: Signal<number> = computed(() =>
    this.commentResults().reduce((sum, result) => sum + (result.total_responses ?? result.responses.length), 0)
  );
  /** Overview preview: newest first across prompts where timestamps exist, else the server's text order (#4448). */
  protected readonly recentComments: Signal<CommentResponseView[]> = computed(() =>
    getRecentCommentResponses(this.commentResults(), VOTE_OVERVIEW_COMMENT_PREVIEW_LIMIT)
  );
  protected readonly hasZeroVotes: Signal<boolean> = this.initHasZeroVotes();
  /** Overview's empty state; a final Majority vote with no ballots shows its "No winner" verdict instead (#6392). */
  protected readonly showOverviewEmpty: Signal<boolean> = computed(
    () => this.hasZeroVotes() && !(this.showMajorityVerdict() && this.majorityOutcomes().size > 0)
  );
  /** Generic results render as live tallies for an open vote's manager, final otherwise; voters only ever see final results. */
  protected readonly optionVariant: Signal<'live' | 'final' | 'voter-final'> = this.initOptionVariant();
  protected readonly notVotedCount: Signal<number> = computed(() => {
    const stats = this.participationStats();
    return Math.max(stats.eligibleVoters - stats.totalResponses, 0);
  });
  protected readonly summaryCards: Signal<StatCardItem[]> = this.initSummaryCards();

  public constructor() {
    this.initCastDrawerAutoOpen();
  }

  // === Protected Methods ===
  protected retry(): void {
    this.reload$.next('retry');
  }

  protected switchTab(tab: VoteDetailTab): void {
    if (this.activeTab() === tab) return;
    // A tab picked from the strip opens unfiltered: the voters_* deep-link params belong to the link that set them.
    this.navigateToTab({ tab: tab === VOTE_DETAIL_DEFAULT_TAB ? null : tab, voters_choice: null, voters_ballot: null });
  }

  /** The vote count on a generic option opens its filtered voter list. */
  protected onViewOptionVoters(questionId: string, choiceId: string): void {
    this.onViewVoters(`${questionId}:${choiceId}`);
  }

  /** The abstention count selects the Abstained status on the Voters tab. */
  protected onViewAbstainedVoters(): void {
    this.onViewVoters(VOTE_VOTERS_ABSTAINED_CHOICE_KEY);
  }

  /** Opens the Voters tab filtered to a `<question_id>:<choice_id>` choice key. */
  protected onViewVoters(choiceKey: string): void {
    if (!this.showNamedBallotLinks()) return;
    this.navigateToTab({ tab: 'voters', voters_choice: choiceKey, voters_ballot: null });
  }

  /** Opens the Voters tab with a comment's ballot (its vote response uid) open. */
  protected onViewBallot(voteResponseUid: string): void {
    if (!this.showNamedBallotLinks()) return;
    this.navigateToTab({ tab: 'voters', voters_choice: null, voters_ballot: voteResponseUid });
  }

  protected onCastVote(): void {
    if (!this.impersonating()) this.castDrawerVisible.set(true);
  }

  protected onVoteSubmitted(voteId: string): void {
    // A delayed completion belongs to the ballot it submitted, not a vote reached since then.
    if (voteId !== this.voteId() || voteId !== this.vote()?.uid) return;
    this.submittedBallotFor.set(voteId);
    this.refreshTick.update((tick) => tick + 1);
    this.reload$.next('refresh');
  }

  protected onSendReminder(): void {
    const vote = this.vote();
    if (!vote) return;
    this.dialogService
      .open(VoteReminderDialogComponent, {
        header: 'Send vote reminder',
        width: 'min(960px, 96vw)',
        modal: true,
        closable: true,
        draggable: false,
        data: { vote },
      })
      ?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((sent) => {
        // A reminder completed for another vote must not refresh the current vote's list.
        if (sent !== true || vote.uid !== this.voteId() || vote.uid !== this.vote()?.uid) return;
        this.votersRefreshTick.update((tick) => tick + 1);
      });
  }

  /** Opens the chrome-less presenter in a new tab; votePresenterGuard (vote#writer) is the real gate. */
  protected onPresent(): void {
    const uid = this.vote()?.uid;
    if (uid) this.document.defaultView?.open(votePresenterPath(uid), '_blank', 'noopener,noreferrer');
  }

  /** Exports the static vote slide (#4145): PNG to the clipboard where the browser allows, else a download. */
  protected async onCopySlide(): Promise<void> {
    const element = this.slideRef()?.nativeElement;
    const name = this.vote()?.name;
    if (!element || !name || this.slideBusy()) return;
    this.slideBusy.set(true);
    // The QR is generated asynchronously; capturing before it renders would copy a slide with a blank code.
    const result = (await this.slideComponent()?.whenQrReady()) ? await exportSlideImage(element, voteSlideFileName(name)) : 'failed';
    this.slideBusy.set(false);
    this.messageService.add(voteSlideToast(result));
  }

  protected onViewResults(): void {
    this.switchTab('results');
  }

  /** Routes a summary card click; clicks while results load or after they fail are ignored, as the cards' figures are not real yet. */
  protected onSummaryCardClick(action: string): void {
    if (this.loadingVoteResults() || this.voteResultsError()) return;
    switch (action as VoteDetailSummaryCardAction) {
      case VOTE_DETAIL_SUMMARY_CARD_ACTIONS.RESPONSES:
        this.switchTab('voters');
        return;
      case VOTE_DETAIL_SUMMARY_CARD_ACTIONS.COMMENTS:
        this.switchTab('comments');
        return;
    }
  }

  protected goBack(): void {
    void this.router.navigate(['/votes']);
  }

  // === Private Initializers ===
  private initVoteId(): Signal<string | null> {
    return toSignal(
      this.route.paramMap.pipe(
        map((params) => params.get('id')),
        distinctUntilChanged(),
        tap(() => this.commentExpansionState.set(new Map()))
      ),
      { initialValue: null }
    );
  }

  private initRequestedTab(): Signal<VoteDetailTab> {
    return toSignal(
      this.route.queryParamMap.pipe(
        map((params) => {
          const raw = params.get('tab');
          return raw && VOTE_DETAIL_VALID_TABS.has(raw) ? (raw as VoteDetailTab) : VOTE_DETAIL_DEFAULT_TAB;
        })
      ),
      { initialValue: VOTE_DETAIL_DEFAULT_TAB }
    );
  }

  private initState(): Signal<VoteDetailState> {
    const loadingState: VoteDetailState = { loading: true, notFound: false, error: false, vote: null };
    const notFoundState: VoteDetailState = { loading: false, notFound: true, error: false, vote: null };
    const errorState: VoteDetailState = { loading: false, notFound: false, error: true, vote: null };
    // The state the page last showed a vote in — a `refresh` for the same vote reloads in place instead of flashing the skeleton.
    let lastLoaded: VoteDetailState | null = null;

    return toSignal(
      combineLatest([toObservable(this.voteId), this.reload$]).pipe(
        filter((args): args is [string, 'retry' | 'refresh'] => !!args[0]),
        switchMap(([id, reason]) => {
          // Cached route changes can reuse the mounted drawer; the next vote must earn its own auto-open.
          if (lastLoaded?.vote?.uid !== id) this.castDrawerVisible.set(false);
          const inPlace = reason === 'refresh' && lastLoaded?.vote?.uid === id;
          const load$ = this.voteService.fetchVote(id, { skipCache: inPlace }).pipe(
            // Only the vote fetch decides not-found: 400/403/404 means "no such vote, or not yours to see" — never
            // confirm which. Anything else (gateway 5xx, network) is transient and must not masquerade as a 404.
            catchError((err) => (this.isNotFoundStatus(err?.status) ? of(null) : throwError(() => err))),
            map((vote): VoteDetailState => {
              if (!vote) return notFoundState;
              // SSR only needs the vote fetch to decide the HTTP status; the page itself resolves in the browser.
              if (isPlatformServer(this.platformId)) return loadingState;
              return { loading: false, notFound: false, error: false, vote };
            }),
            catchError((err) => {
              console.error('Failed to load vote for detail page', { status: err?.status, message: err?.message });
              // A failed in-place refresh keeps the page it already shows: the ballot was recorded, only the reload failed.
              return of(inPlace && lastLoaded ? lastLoaded : errorState);
            })
          );
          const polled$ = this.polledVote$.pipe(filter((vote) => vote.uid === id));
          const states$ = merge(
            // Matching polled metadata supersedes any older foreground response still in flight.
            load$.pipe(takeUntil(polled$)),
            polled$.pipe(map((vote): VoteDetailState => ({ loading: false, notFound: false, error: false, vote })))
          ).pipe(
            tap((state) => {
              lastLoaded = state.vote ? state : null;
              // Real HTTP 404 during SSR for the not-found branch only; the error state intentionally stays HTTP 200.
              if (state.notFound && isPlatformServer(this.platformId) && this.reqContext) {
                this.reqContext.notFound = true;
              }
            })
          );
          return inPlace ? states$ : states$.pipe(startWith(loadingState));
        })
      ),
      { initialValue: loadingState }
    );
  }

  /** Keyed on the loaded vote uid (null on the server, which never loads one) and the refresh tick. */
  private initMyResponse(): Signal<MyVoteResponse | null> {
    const key = computed(() => ({ uid: this.vote()?.uid ?? null, tick: this.refreshTick() }));
    const response = toSignal(
      toObservable(key).pipe(
        distinctUntilChanged((a, b) => a.uid === b.uid && a.tick === b.tick),
        switchMap(({ uid }) => {
          if (!uid) {
            this.myResponseLoading.set(false);
            this.myResponseError.set(false);
            this.myResponseLoadedFor.set(null);
            return of(null);
          }
          this.myResponseLoading.set(true);
          this.myResponseError.set(false);
          return this.voteService.getMyVoteResponse(uid).pipe(
            // The service maps 404 to null; anything reaching this catch is a real failure — surface an error state.
            catchError(() => {
              this.myResponseError.set(true);
              return of(null);
            }),
            tap(() => this.myResponseLoadedFor.set(uid)),
            finalize(() => this.myResponseLoading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
    // toObservable effects settle later than vote changes; never expose another vote's retained response.
    return computed(() => (response()?.vote_uid === this.vote()?.uid ? response() : null));
  }

  /**
   * Keyed on the vote uid, the refresh tick and whether a voter's ballot is recorded, so a ballot cast from this page
   * loads once it lands. The BFF returns only the caller's own ballot, on pseudo-anonymous votes too (#4331).
   */
  private initMyBallot(): Signal<MyVoteBallot | null> {
    const key = computed(() => ({
      uid: this.vote()?.uid ?? null,
      tick: this.refreshTick(),
      // canManage() is null while access resolves, and audience() reads 'voter' then — wait so a manager never fetches.
      submitted: this.voterState() === 'submitted' && this.canManage() !== null && this.audience() === 'voter' && !this.ballotPrivacyRestricted(),
    }));
    const ballot = toSignal(
      toObservable(key).pipe(
        distinctUntilChanged((a, b) => a.uid === b.uid && a.tick === b.tick && a.submitted === b.submitted),
        switchMap(({ uid, submitted }) => {
          this.myBallotError.set(false);
          if (!uid || !submitted) {
            this.myBallotLoading.set(false);
            return of(null);
          }
          this.myBallotLoading.set(true);
          return this.voteService.getMyVoteBallot(uid).pipe(
            // The service maps 404 to null; a submitted ballot must not disappear silently.
            tap((ballot) => this.myBallotError.set(ballot === null)),
            catchError(() => {
              this.myBallotError.set(true);
              return of(null);
            }),
            finalize(() => this.myBallotLoading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
    // Never expose another vote's retained ballot while the key settles.
    return computed(() => (ballot()?.vote_uid === this.vote()?.uid ? ballot() : null));
  }

  private initCanManage(): Signal<boolean | null> {
    const voteUid = computed(() => this.vote()?.uid ?? null);
    const access = toSignal(
      toObservable(voteUid).pipe(
        switchMap((uid) => {
          const vote = this.vote();
          if (!uid || !vote) return of(null);
          return resolveVoteCanManage(
            vote,
            (slugOrUid) => this.projectService.getProjectStrict(slugOrUid),
            (committeeUid) => this.committeeService.fetchCommittee(committeeUid)
          ).pipe(
            map((canManage) => ({ uid, canManage })),
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
    return computed(() => (access()?.uid === this.vote()?.uid ? (access()?.canManage ?? null) : null));
  }

  /** A ballot cast from this page reads as submitted even while the refreshed response is in flight or still lags behind. */
  private initVoterState(): Signal<VoterResultsState> {
    return computed(() => {
      const state = resolveVoterResultsState(this.vote(), this.myResponse(), this.myResponseLoading(), this.myResponseError(), this.vote()?.response_status);
      return state === 'not_voted' && this.hasSubmittedBallot() ? 'submitted' : state;
    });
  }

  /** Managers refresh active results and bounded ended finalization; voters read once after close with verified access. */
  private initVoteResults(): Signal<VoteResultsResponse | null> {
    const key = computed(() => {
      const id = this.voteId();
      const canManage = this.canManage();
      const tick = this.refreshTick();
      if (!id || canManage === null) return null;
      if (canManage) {
        const status = normalizePollStatus(this.vote()?.status);
        return { id, tick, poll: isPlatformBrowser(this.platformId) && (status === PollStatus.ACTIVE || status === PollStatus.ENDED) };
      }
      const canFetch = canVoterFetchVoteResults(id, this.vote(), this.myResponse(), this.myResponseLoading(), this.myResponseError());
      return canFetch ? { id, tick, poll: false } : null;
    });

    // Retain only the current eligible vote's last results while a same-vote refresh is in flight.
    let loadedFor: string | null = null;
    let lastResults: VoteResultsResponse | null = null;
    const isTransientError = (error: unknown): boolean =>
      error instanceof HttpErrorResponse && (error.status === 0 || (error.status >= 500 && error.status < 600));

    const results = toSignal(
      toObservable(key).pipe(
        distinctUntilChanged((a, b) => a?.id === b?.id && a?.tick === b?.tick && a?.poll === b?.poll),
        switchMap((resultsKey) => {
          this.finalResultsFor.set(null);
          if (!resultsKey) {
            loadedFor = null;
            lastResults = null;
            this.voteResultsStatus.set({ voteId: null, loading: false, error: false, stale: false });
            return of(null);
          }
          if (loadedFor !== resultsKey.id) lastResults = null;
          loadedFor = resultsKey.id;
          this.voteResultsStatus.update((status) => ({
            voteId: resultsKey.id,
            loading: !lastResults,
            error: false,
            stale: status.voteId === resultsKey.id && status.stale,
          }));
          let attempted = false;
          let backgroundRefresh = false;
          // Keep the same subscription across remote closure, including its retained results and cancellation.
          let ended = normalizePollStatus(this.vote()?.status) === PollStatus.ENDED;
          let finalizationAttempts = 0;
          const load = (poll = false) => {
            backgroundRefresh = resultsKey.poll && (poll || attempted);
            attempted = true;
            this.voteResultsStatus.update((status) => (backgroundRefresh && status.error ? status : { ...status, loading: !lastResults, error: false }));
            // Until closure is confirmed, scheduled and returning-tab refreshes read authoritative status first.
            // Finalization only needs results; both requests retain hidden-tab, route and destruction cancellation.
            const metadata$: Observable<Vote | null> =
              backgroundRefresh && !ended
                ? this.voteService.fetchVote(resultsKey.id, { uncached: true }).pipe(
                    tap((vote) => {
                      ended = normalizePollStatus(vote.status) === PollStatus.ENDED;
                      this.polledVote$.next(vote);
                    })
                  )
                : of(null);
            return metadata$.pipe(
              switchMap(() => this.voteService.getVoteResults(resultsKey.id)),
              finalize(() => {
                this.voteResultsStatus.update((status) => (status.voteId === resultsKey.id ? { ...status, loading: false } : status));
              })
            );
          };
          const requests = resultsKey.poll
            ? createVisibilityPoll(this.document, load, VOTE_DETAIL_RESULTS_POLL_OPTIONS)
            : load().pipe(
                map((value) => ({ kind: 'ok' as const, value })),
                catchError((error: unknown) => of({ kind: 'error' as const, error }))
              );
          return requests.pipe(
            // Inclusive termination emits the last outcome and also removes visibility/focus listeners.
            // Count settled attempts outside the visibility loop so returning to the tab cannot reset the budget.
            takeWhile((event) => {
              if (!ended) return true;
              finalizationAttempts++;
              if (finalizationAttempts >= VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS) return false;
              return event.kind === 'ok' ? event.value.results_held === true : isTransientError(event.error);
            }, true),
            map((event) => {
              if (event.kind === 'error') {
                console.error('Failed to load vote results for detail page', {
                  status: event.error instanceof HttpErrorResponse ? event.error.status : undefined,
                });
                const exhausted = ended && finalizationAttempts >= VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS;
                const stale = backgroundRefresh && !!lastResults && isTransientError(event.error) && !exhausted;
                if (!stale) {
                  lastResults = null;
                  this.finalResultsFor.set(null);
                }
                this.voteResultsStatus.set({ voteId: resultsKey.id, loading: false, error: !stale, stale });
              } else {
                lastResults = event.value;
                this.finalResultsFor.set(ended && event.value.results_held !== true ? resultsKey.id : null);
                this.voteResultsStatus.set({ voteId: resultsKey.id, loading: false, error: false, stale: false });
              }
              return { id: resultsKey.id, payload: lastResults };
            }),
            startWith({ id: resultsKey.id, payload: lastResults })
          );
        })
      ),
      { initialValue: null }
    );
    return computed(() => (results()?.id === this.vote()?.uid ? (results()?.payload ?? null) : null));
  }

  private initLoadingVoteResults(): Signal<boolean> {
    return computed(() => {
      const status = this.voteResultsStatus();
      // Access can settle before the results effect starts: eligible readers are still waiting, not looking at an empty result.
      return status.voteId === this.vote()?.uid ? status.loading : this.showsResults();
    });
  }

  private initShowVoteDetails(): Signal<boolean> {
    return computed(() => {
      if (this.accessLoading() || this.isOutsider()) return false;
      if (this.canManage() === true) return true;
      const response = this.myResponse();
      return !this.myResponseError() && !!response && response.vote_uid === this.vote()?.uid && !response.voter_removed;
    });
  }

  private initShowVotersTab(): Signal<boolean> {
    return computed(() => {
      const vote = this.vote();
      if (!vote || this.canManage() !== true) return false;
      const status = normalizePollStatus(vote.status);
      return status === PollStatus.ACTIVE || status === PollStatus.ENDED;
    });
  }

  /**
   * Comments use detail prompts or the results fallback; the Voters tab only appears when `showVotersTab` allows it.
   * An outsider or unverified voter gets Overview alone (#4330), so a `?tab=` deep link falls back to it.
   */
  private initTabs(): Signal<readonly VoteDetailTabOption[]> {
    return computed(() => {
      if (!this.showVoteDetails()) return VOTE_DETAIL_TABS.filter((tab) => tab.key === VOTE_DETAIL_DEFAULT_TAB);
      const hasPrompts = this.commentPromptCount() > 0;
      const showVoters = this.showVotersTab();
      return VOTE_DETAIL_TABS.filter((tab) => (tab.key !== 'comments' || hasPrompts) && (tab.key !== 'voters' || showVoters)).map((tab) => ({
        ...tab,
        ...this.tabCount(tab.key),
      }));
    });
  }

  /** A `?tab=` the vote doesn't offer (no detail/result comment prompts, or Voters without access) falls back to the default tab. */
  private initActiveTab(): Signal<VoteDetailTab> {
    return computed(() => {
      const requested = this.requestedTab();
      return this.tabs().some((tab) => tab.key === requested) ? requested : VOTE_DETAIL_DEFAULT_TAB;
    });
  }

  private initIsVoteClosed(): Signal<boolean> {
    return computed(() => {
      if (this.isEnded()) return this.finalResultsFor() === this.vote()?.uid;
      // Treat 100% participation as finalized even if the vote hasn't formally ended.
      const stats = this.participationStats();
      return stats.eligibleVoters > 0 && stats.participationRate >= 100;
    });
  }

  private initResultsStatusTag(): Signal<{ value: string; severity: 'success' | 'secondary'; icon?: string }> {
    return computed(() => {
      // Closure alone cannot finalize retained live counts; wait for released post-closure results.
      if (this.isEnded() && !this.isVoteClosed()) {
        return { value: 'Totals pending', severity: 'secondary' };
      } else if (!this.resultsHeld() && this.isVoteClosed()) {
        // An active vote at 100% participation can still change, so only an ended vote reads as complete (#6124).
        if (!this.isEnded()) return { value: 'Final results', severity: 'secondary' };
        return { value: 'Final results', severity: 'success', icon: 'fa-light fa-circle-check' };
      }
      if (this.isActive()) return { value: 'Voting in progress', severity: 'success' };
      return { value: 'Not open yet', severity: 'secondary' };
    });
  }

  private initMajorityClosingLabel(): Signal<string> {
    return computed(() => {
      const endTime = this.vote()?.end_time;
      const deadline = endTime ? new Date(endTime).getTime() : NaN;
      if (!endTime || !this.isActive() || Number.isNaN(deadline) || deadline <= Date.now()) return '';
      const label = this.dueDateLabelPipe.transform(endTime, this.viewerTimezone);
      return label === DUE_DATE_LABELS.CLOSES_TODAY || label === DUE_DATE_LABELS.CLOSES_TOMORROW ? label : '';
    });
  }

  private initQuestionsWithResults(): Signal<VoteResultsQuestion[]> {
    return computed(() => {
      const questions = buildVoteResultsQuestions(this.voteResults(), this.isVoteClosed());
      return this.isMajorityPoll() ? applyMajorityOutcomeToQuestions(questions, [...this.majorityOutcomes().values()]) : questions;
    });
  }

  /** Condorcet IRV reads the same view as its Results tab (#5969); IRV and Meek STV read the ranked views; Majority reads its verdict (#6392). */
  private initOverviewOutcomes(): Signal<Map<string, VoteOverviewOutcome>> {
    return computed(() => {
      const outcomes = new Map<string, VoteOverviewOutcome>();
      if (this.showMajorityVerdict()) {
        for (const question of this.questionsWithResults()) {
          const outcome = this.majorityOutcomes().get(question.questionId);
          if (outcome) outcomes.set(question.questionId, buildMajorityOverviewOutcome(question, outcome));
        }
        return outcomes;
      }
      if (!this.showRankedOutcome() || this.isGenericPoll()) return outcomes;
      if (this.isCondorcetPoll()) {
        for (const view of this.condorcetQuestions()) outcomes.set(view.questionId, buildCondorcetOverviewOutcome(view));
        return outcomes;
      }
      for (const view of this.rankedQuestions()) {
        const outcome = buildRankedOverviewOutcome(view);
        if (outcome) outcomes.set(view.questionId, outcome);
      }
      return outcomes;
    });
  }

  /**
   * Only managers of named Condorcet votes on Results can read ballots (#5969). A draft skips the voters endpoint
   * (409). Aggregate counts cannot identify all revised ballot patterns, so eligible live ballots poll independently.
   */
  private initCondorcetBallotsKey(): Signal<CondorcetBallotsKey | null> {
    return computed(() => {
      const uid = this.vote()?.uid;
      if (!uid || !this.voteResults() || !this.isCondorcetPoll() || this.audience() !== 'creator' || this.isPseudoAnonymous() || !this.showsResults())
        return null;
      return {
        uid,
        active: this.activeTab() === 'results',
        tick: this.refreshTick(),
        closed: this.isEnded() && this.isVoteClosed(),
        draft: !this.showVotersTab(),
      };
    });
  }

  /**
   * Indexed ballots can lag released final totals, so ended votes read through the entire bounded finalization
   * window, including successful reads. Active votes keep polling even at 100% participation. Visibility wakes
   * cannot reset the budget. Temporary failures retry with backoff; tab/access/route changes cancel all reads.
   */
  private initCondorcetBallotsRead(): Signal<CondorcetBallotsRead | null> {
    let last: CondorcetBallotsRead | null = null;
    return toSignal(
      toObservable(this.condorcetBallotsKey).pipe(
        distinctUntilChanged((a, b) => a?.uid === b?.uid && a?.active === b?.active && a?.tick === b?.tick && a?.closed === b?.closed && a?.draft === b?.draft),
        switchMap((key) => {
          // Tab changes preserve the same eligible vote's cache; route and privacy changes discard it.
          if (!key || last?.uid !== key.uid) last = null;
          if (!key?.active) return of(null);
          if (key.draft) return of({ uid: key.uid, voters: [], stale: false, confirming: false });
          let attempts = 0;
          const browser = isPlatformBrowser(this.platformId);
          const transient = (error: unknown): boolean =>
            error instanceof HttpErrorResponse && (error.status === 0 || (error.status >= 500 && error.status < 600));
          const load = () => this.voteService.getVoteVoters(key.uid);
          const requests = browser
            ? createVisibilityPoll(this.document, load, VOTE_DETAIL_RESULTS_POLL_OPTIONS)
            : load().pipe(
                map((value) => ({ kind: 'ok' as const, value })),
                catchError((error: unknown) => of({ kind: 'error' as const, error }))
              );
          return requests.pipe(
            takeWhile((event) => {
              attempts++;
              const withinBudget = !key.closed || attempts < VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS;
              return withinBudget && (event.kind === 'ok' || transient(event.error));
            }, true),
            map((event) => {
              const confirming = browser && key.closed && attempts < VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS;
              if (event.kind === 'ok') {
                last = { uid: key.uid, voters: event.value.filter((voter): voter is VoteVoter => 'uid' in voter), stale: false, confirming };
                return last;
              }
              console.error('Failed to load Condorcet ballots', { status: event.error instanceof HttpErrorResponse ? event.error.status : undefined });
              const voters = last?.uid === key.uid ? last.voters : null;
              return { uid: key.uid, voters, stale: voters !== null, confirming: confirming && transient(event.error) };
            })
          );
        })
      ),
      { initialValue: null }
    );
  }

  /** A failed results fetch suppresses comments entirely, so a load failure never reads as "no responses yet". */
  private initCommentResults(): Signal<PollCommentResult[]> {
    return computed(() => {
      if (this.voteResultsError()) return [];
      return mergeCommentResults(this.voteResults()?.comment_results ?? [], this.vote()?.poll_comment_prompts);
    });
  }

  private initHasZeroVotes(): Signal<boolean> {
    return computed(() => {
      // Abstentions are cast responses upstream but excluded from choice tallies — they must not read as "no votes".
      if (this.participationStats().abstainedVoters > 0) return false;
      if (!this.isGenericPoll()) return this.rankedQuestions().length === 0;
      const questions = this.questionsWithResults();
      return !questions.length || questions.every((question) => question.totalVotes === 0);
    });
  }

  private initOptionVariant(): Signal<'live' | 'final' | 'voter-final'> {
    return computed(() => {
      if (this.audience() === 'voter') return 'voter-final';
      return this.isVoteClosed() ? 'final' : 'live';
    });
  }

  /** Manager-only summary — voters get no stats. A card is clickable (#4447) only while its target is reachable. */
  private initSummaryCards(): Signal<StatCardItem[]> {
    return computed(() => {
      const stats = this.participationStats();
      const loaded = !!this.voteResults();
      const held = this.resultsHeld();
      const disabled = this.voteResultsError();
      const dash = '—';
      // A held payload has no abstention count; leave it out rather than show a false 0 (#3916).
      const abstained = held ? 0 : stats.abstainedVoters;
      const commentsReachable = this.commentPromptCount() > 0 && !held;
      return [
        {
          value: loaded ? `${stats.totalResponses} / ${stats.eligibleVoters}` : dash,
          label: 'Responded',
          subLine: loaded ? this.respondedSubLine(stats.participationRate, abstained) : undefined,
          icon: 'fa-light fa-users',
          iconContainerClass: 'bg-blue-100 text-blue-600',
          subLineClass: VOTE_DETAIL_SUMMARY_CARD_SUB_LINE_CLASS,
          ...(loaded && { progress: this.respondedProgress(stats, abstained) }),
          disabled,
          ...(this.showVotersTab() && { action: VOTE_DETAIL_SUMMARY_CARD_ACTIONS.RESPONSES }),
        },
        {
          value: loaded && !held ? this.commentCount() : dash,
          label: 'Comments',
          subLine: this.commentPromptCount() > 0 ? 'Written comments left by voters' : 'Comments not enabled',
          subLineClass: VOTE_DETAIL_SUMMARY_CARD_SUB_LINE_CLASS,
          icon: 'fa-light fa-comments',
          iconContainerClass: 'bg-violet-100 text-violet-600',
          disabled,
          ...(commentsReachable && { action: VOTE_DETAIL_SUMMARY_CARD_ACTIONS.COMMENTS }),
        },
        {
          value: loaded ? this.notVotedCount() : dash,
          ...this.notVotedCardText(loaded),
          icon: 'fa-light fa-clock',
          iconContainerClass: 'bg-amber-100 text-amber-600',
          subLineClass: VOTE_DETAIL_SUMMARY_CARD_SUB_LINE_CLASS,
          disabled,
          ...this.notVotedCardCtas(),
        },
      ];
    });
  }

  /** Opens the cast drawer once per loaded vote for an invited voter still awaiting a ballot — the reminder email's intent. */
  private initCastDrawerAutoOpen(): void {
    const awaitingVoteUid = computed(() => (this.canCastVote() ? (this.vote()?.uid ?? null) : null));
    toObservable(awaitingVoteUid)
      .pipe(
        // A null in between (another vote, or no ballot owed) re-arms the auto-open for a vote the voter returns to.
        distinctUntilChanged(),
        filter((uid): uid is string => !!uid),
        takeUntilDestroyed()
      )
      .subscribe(() => this.castDrawerVisible.set(true));
  }

  // === Private Helpers ===
  /** Badge for a tab, or nothing: Comments waits for loaded, un-held results; zero and unknown counts show no badge (#4768). */
  private tabCount(key: VoteDetailTab): Pick<VoteDetailTabOption, 'count' | 'countLabel'> {
    if (key === 'comments') {
      const count = this.commentCount();
      if (!this.hasLoadedResults() || this.resultsHeld() || count <= 0) return {};
      return { count, countLabel: `${count} ${count === 1 ? 'comment' : 'comments'}` };
    }
    if (key === 'voters') {
      const count = this.vote()?.total_voting_request_invitations ?? 0;
      if (count <= 0) return {};
      return { count, countLabel: `${count} invited ${count === 1 ? 'voter' : 'voters'}` };
    }
    return {};
  }

  private navigateToTab(queryParams: Params): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Open, ended or draft — a draft hasn't opened for voting, so it reads neither as reminder-ready nor as closed. */
  private notVotedCardText(loaded: boolean): Pick<StatCardItem, 'label' | 'subLine'> {
    if (this.isActive()) {
      if (loaded && this.participationStats().eligibleVoters === 0) {
        return { label: 'Not voted yet', subLine: 'No eligible voters' };
      }
      return { label: 'Not voted yet', subLine: loaded && this.notVotedCount() === 0 ? 'Everyone has voted' : 'Eligible for a reminder' };
    }
    if (this.isEnded()) return { label: 'Did not vote', subLine: 'Voting is closed' };
    return { label: 'Not voted yet', subLine: 'Voting not open yet' };
  }

  /** Offers the Voters tab from the Not voted tile when it is reachable; reminders stay in the page header. */
  private notVotedCardCtas(): Pick<StatCardItem, 'ctas'> {
    const viewVoters: StatCardCta = { label: 'View voters', action: VOTE_DETAIL_SUMMARY_CARD_ACTIONS.RESPONSES, text: true };
    if (this.showVotersTab()) {
      return { ctas: [viewVoters] };
    }
    return {};
  }

  /** Released results split substantive ballots from abstentions; held results show only overall participation. */
  private respondedProgress(stats: VoteParticipationStats, abstained: number): StatCardProgress {
    const segments = computeParticipationSegments(stats, abstained);
    const eligibleVoters = Math.max(0, stats.eligibleVoters);
    const responded = Math.min(eligibleVoters, Math.max(0, stats.totalResponses));
    const shownAbstained = Math.min(responded, Math.max(0, abstained));
    const notVoted = eligibleVoters - responded;
    if (this.resultsHeld()) {
      return {
        segments: [{ percentage: segments.voted, className: 'bg-blue-600' }],
        ariaLabel: `${responded} of ${eligibleVoters} eligible voters responded; abstention totals are withheld`,
      };
    }
    return {
      segments: [
        { percentage: segments.voted, className: 'bg-blue-600' },
        { percentage: segments.abstained, className: 'bg-gray-800' },
      ],
      ariaLabel: `${responded - shownAbstained} voted, ${shownAbstained} abstained, ${notVoted} not voted yet of ${eligibleVoters} eligible voters`,
    };
  }

  private respondedSubLine(participationRate: number, abstained: number): string {
    const base = `${participationRate}% participation`;
    if (abstained === 0) return base;
    return `${base} · ${abstained} ${abstained === 1 ? 'abstention' : 'abstentions'}`;
  }

  private isAwaitingBallot(vote: Vote | null, myResponse: MyVoteResponse | null): boolean {
    return (
      !!vote &&
      normalizePollStatus(vote.status) === PollStatus.ACTIVE &&
      myResponse?.vote_uid === vote.uid &&
      myResponse.vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE &&
      !myResponse.voter_removed
    );
  }

  private isNotFoundStatus(status: unknown): boolean {
    return typeof status === 'number' && [400, 403, 404].includes(status);
  }
}
