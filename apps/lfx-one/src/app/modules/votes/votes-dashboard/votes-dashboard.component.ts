// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { isPlatformBrowser, LowerCasePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, PLATFORM_ID, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { StatCardGridComponent } from '@components/stat-card-grid/stat-card-grid.component';
import { PollStatus, VOTE_LABEL, VOTES_PAGE_WALK_LIMIT } from '@lfx-one/shared';
import {
  MY_VOTES_STATS_WINDOW_DAYS,
  VOTE_INVITATION_COUNT_REFRESH_MS,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_MANAGER_SORT_OPTIONS,
  VOTE_NEXT_STEP_EXTEND_SETTLE_MS,
  VOTE_NEXT_STEP_KIND,
  VOTE_NEXT_STEP_NAMED_RESULTS,
  VOTE_NEXT_STEP_SUMMARY_REFRESH_MS,
  VOTE_PENDING_CHANGES_EMPTY,
  VOTE_SORT_DEFAULT_BY_TAB,
  VOTE_STATUS_COUNT_TRACK_MAX,
  VOTES_MANAGEMENT_LIST_TABS,
  VOTES_ME_LIST_TABS,
  VOTES_STATS_WINDOW_DAYS,
} from '@lfx-one/shared/constants';
import { PollType, VoteResponseStatus, VoteSort } from '@lfx-one/shared/enums';
import {
  Committee,
  MyVotesQuickFilter,
  ProjectContext,
  StatCardItem,
  UiTabItem,
  ValidationError,
  Vote,
  VoteAwaitingVotesSummary,
  VoteFilterState,
  VoteListOutcomeEntry,
  VoteListResponse,
  VoteNextStep,
  VotePendingChanges,
  VotesListEmptyState,
  VotesListTab,
  VoteStatusCounts,
  VoteStatusCountsResponse,
  VoteSummary,
} from '@lfx-one/shared/interfaces';
import {
  buildVoteGroupFilterClauses,
  buildVoteManagerNextStep,
  buildVoteMeNextStep,
  countVotesByMyResponse,
  countVotesByStatus,
  findCursorWalkStartIndex,
  getUserTimezone,
  isVoteAwaitingMyBallot,
  isVoteBallotReviewable,
  matchesMyVotesQuickFilter,
  matchesVoteGroupFilter,
  matchesVotePollTypeFilter,
  normalizeVoteGroupNames,
  recordPageToken,
  recordVoteClosed,
  recordVoteExtended,
  resolveCursorWalkOutcome,
  settleVotePendingChanges,
  sortVotesBySort,
  toVoteRecentlyClosedSummary,
} from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { VoteService } from '@services/vote.service';
import { formatInTimeZone } from 'date-fns-tz';
import { SkeletonModule } from 'primeng/skeleton';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  EMPTY,
  expand,
  filter,
  finalize,
  interval,
  last,
  map,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import { VoteCastDrawerComponent } from '../components/vote-cast-drawer/vote-cast-drawer.component';
import { VoteCreateMenuComponent } from '../components/vote-create-menu/vote-create-menu.component';
import { VotesNextStepBannerComponent } from '../components/votes-next-step-banner/votes-next-step-banner.component';
import { VotesTableComponent } from '../components/votes-table/votes-table.component';
import { VotesPageHeaderComponent } from '../components/votes-page-header/votes-page-header.component';
import { VotesToolbarComponent } from '../components/votes-toolbar/votes-toolbar.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';

@Component({
  selector: 'lfx-votes-dashboard',
  imports: [
    LowerCasePipe,
    ButtonComponent,
    VotesTableComponent,
    VoteCastDrawerComponent,
    VoteCreateMenuComponent,
    EmptyStateComponent,
    SkeletonModule,
    StatCardGridComponent,
    PageHeaderComponent,
    VotesPageHeaderComponent,
    VotesToolbarComponent,
    VotesNextStepBannerComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiSkeletonComponent,
  ],
  templateUrl: './votes-dashboard.component.html',
  styleUrl: './votes-dashboard.component.scss',
})
export class VotesDashboardComponent {
  // === Services ===
  private readonly voteService = inject(VoteService);
  private readonly committeeService = inject(CommitteeService);
  private readonly lensService = inject(LensService);
  private readonly personaService = inject(PersonaService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly router = inject(Router);
  private readonly liveAnnouncer = inject(LiveAnnouncer);

  // === Inputs ===
  /** Renders the redesigned shell (#6219, `VOTES_REDESIGN_FLAG`): header, status tabs, toolbar and chips over the same list pipelines. */
  public readonly redesign = input(false);

  // === Constants ===
  protected readonly voteLabel = VOTE_LABEL.singular;
  protected readonly voteLabelPlural = VOTE_LABEL.plural;
  protected readonly defaultSort = VoteSort.CLOSING_SOONEST;
  protected readonly skeletonRows = [0, 1, 2, 3, 4];
  protected readonly viewerTimezone = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';

  // === Subjects ===
  // refresh$ triggers count re-fetch (manual refresh, project change)
  protected readonly refresh$ = new BehaviorSubject<void>(undefined);
  // fetch$ triggers votes list re-fetch (pagination, manual refresh)
  private readonly fetch$ = new BehaviorSubject<void>(undefined);
  private readonly managementSummaryRefresh$ = new BehaviorSubject<void>(undefined);
  /** An extend here (#6223): schedules the silent votes summary re-read that settles it. */
  private readonly extendSettle$ = new Subject<void>();
  // True only while the invitation-count poll fires fetch$/refresh$ (GH-4078). Both subjects emit
  // synchronously, so each pipeline reads it in the same call and runs a silent refresh: no loading
  // state, and a failed request keeps the last rows/counts instead of clearing them.
  private backgroundRefresh = false;

  // === Writable Signals ===
  protected readonly loading = signal<boolean>(true);
  protected readonly canWrite = this.projectContextService.canWrite;
  protected readonly rowsPerPage = signal<number>(10);
  protected readonly currentFirst = signal<number>(0);
  protected readonly totalRecords = signal<number>(0);
  protected readonly managementSortNowMs = signal<number | null>(null);
  protected readonly totalCountReady = signal(false);
  protected readonly myVotesLoading = signal<boolean>(true);
  protected readonly foundationFilter = signal<string | null>(null);
  protected readonly projectFilter = signal<string | null>(null);
  protected readonly myVotesQuickFilter = signal<MyVotesQuickFilter | null>(null);
  // Voting pages open on Active; the shared table's own default (All) stays for committee reuse.
  protected readonly myVotesStatusTab = signal<string>(PollStatus.ACTIVE);
  protected readonly myVotesNowMs = signal(Date.now());
  protected readonly myVotesError = signal(false);
  protected readonly managementListError = signal(false);
  protected readonly myVotesComplete = signal(false);
  protected readonly managementClosingOnly = signal(false);
  protected readonly managementSummaryLoading = signal(true);
  protected readonly managementSummaryError = signal(false);
  protected readonly managementStatusCountsLoading = signal(true);
  protected readonly managementStatusCountsError = signal(false);
  private readonly closedVotesByManagementScope = signal(new Map<string, readonly Vote[]>());
  // Me-lens cast drawer (#4330): opened in place for an active vote still awaiting the viewer's ballot.
  protected readonly castDrawerVisible = signal<boolean>(false);
  protected readonly castDrawerVoteId = signal<string | null>(null);
  // Capture the mode per open session; a missing/refreshed list row must never turn review into a first submission.
  protected readonly castDrawerReviewMode = signal<boolean>(false);
  /** Selected redesign tab; keep it in the visible set when the lens or management access changes. */
  protected readonly redesignTab = linkedSignal<{ me: boolean; manage: boolean }, VotesListTab>({
    source: () => ({ me: this.isMeLens(), manage: this.canManageVotes() }),
    computation: ({ me, manage }, previous) => {
      if (!previous || previous.source.me !== me) return me ? 'needs-vote' : 'active';
      if (previous.value === 'disabled' && !manage) return 'active';
      return previous.value;
    },
  });
  /** Accepted ballots stay submitted for this dashboard's lifetime, even if a later indexed read still lags. */
  private readonly submittedVoteIds = signal<ReadonlySet<string>>(new Set());
  /** Extends and closes made here that the index may not show yet, and the last votes summary read (#7445); pruned only when a summary lands. */
  private readonly pendingChanges = signal<VotePendingChanges>(VOTE_PENDING_CHANGES_EMPTY);
  /** Outcomes of the recently closed votes the next-step banner names (#7445), by uid; a final one is never asked for again. */
  protected readonly nextStepOutcomes = signal<ReadonlyMap<string, VoteListOutcomeEntry>>(new Map());
  /** The redesigned toolbar, whose typed search text the banner's tab links reset. */
  private readonly votesToolbar = viewChild(VotesToolbarComponent);
  /** The redesigned rows' table, always rendered behind `[hidden]`, which owns the reminder and extend dialogs the banner reuses. */
  private readonly votesTable = viewChild(VotesTableComponent);

  // === Lens ===
  protected readonly isMeLens: Signal<boolean> = computed(() => this.lensService.activeLens() === 'me');
  protected readonly project: Signal<ProjectContext | null> = this.initProject();
  private readonly managementCommittees: Signal<Committee[]> = this.initManagementCommittees();
  /** Drafts and Create vote: project and foundation lenses only, for writers (same gate as the existing header). */
  protected readonly canManageVotes: Signal<boolean> = computed(() => !this.isMeLens() && this.canWrite());
  /** Writers of the project in scope; canWrite still reflects the previous project while the destination is loading. */
  private readonly writesProjectInScope: Signal<boolean> = computed(() => {
    const uid = this.project()?.uid;
    return !!uid && this.canManageVotes() && this.projectContextService.activeProject()?.uid === uid;
  });
  /**
   * Vote managers in scope (#6223): project writers, or writers of any group in scope, in the project and foundation lenses.
   * @description Scoped group writer flags are independent of the current list page and do not grant Create or Draft access.
   */
  protected readonly managesVotesInScope = computed(() => {
    if (this.isMeLens()) return false;
    return this.writesProjectInScope() || this.managementCommittees().some((committee) => committee.writer === true);
  });
  /** Lowest turnout sort: vote managers in scope, on the Open and All tabs. */
  protected readonly canSortByLowestTurnout = computed(() => {
    const tab = this.redesignTab();
    return (tab === 'active' || tab === 'all') && this.managesVotesInScope();
  });
  protected readonly personaLoaded = this.personaService.personaLoaded;
  public showFoundationFilter: Signal<boolean> = computed(() => this.isMeLens() && this.personaService.hasBoardRole() && this.foundationOptions().length > 1);
  public showProjectFilter: Signal<boolean> = computed(() => this.isMeLens() && this.personaService.hasProjectRole() && this.projectOptions().length > 1);

  // === Filter State ===
  // Starts on Active, and on Active's default sort, so the first management list/count requests match the selected tab.
  protected readonly filters = linkedSignal<{ redesign: boolean; tab: VotesListTab; lowestTurnout: boolean }, VoteFilterState>({
    source: () => ({ redesign: this.redesign(), tab: this.redesignTab(), lowestTurnout: this.canSortByLowestTurnout() }),
    computation: ({ redesign, tab, lowestTurnout }, previous) => {
      const state = previous?.value ?? { search: '', status: PollStatus.ACTIVE, group: null, pollType: null, sort: VoteSort.CLOSING_SOONEST };
      if (!redesign) return state;
      const statusTab = tab === 'needs-vote' ? PollStatus.ACTIVE : tab;
      const next = this.withStatusTab(state, statusTab);
      // Open → Needs your vote keeps Active status, so reset Lowest turnout explicitly when it is no longer offered.
      if (!lowestTurnout && next.sort === VoteSort.LOWEST_TURNOUT) return { ...next, sort: VOTE_SORT_DEFAULT_BY_TAB[statusTab] ?? VoteSort.CLOSING_SOONEST };
      return next;
    },
    equal: (a, b) =>
      a.search === b.search &&
      a.status === b.status &&
      a.group === b.group &&
      this.groupsKey(a) === this.groupsKey(b) &&
      (a.pollType ?? null) === (b.pollType ?? null) &&
      a.sort === b.sort,
  });

  // === Page Tokens ===
  // Sequential token array: index 0 = token for page 2, index 1 = token for page 3, etc.
  private pageTokens: string[] = [];

  // === Computed Signals ===
  protected readonly searchQuery: Signal<string> = this.initSearchQuery();
  protected readonly groupOptions: Signal<{ label: string; value: string | null }[]> = this.initGroupOptions();
  protected readonly isManagementVotesLens = computed(() => ['project', 'foundation'].includes(this.lensService.activeLens()) && !!this.project()?.uid);
  protected readonly managementSummaryScope = this.initManagementSummaryScope();
  protected readonly managementSummary = this.initManagementSummary();
  protected readonly managementVoteStatCards = this.initManagementVoteStatCards();
  protected readonly managementStatusCountsScope = this.initManagementStatusCountsScope();
  protected readonly managementStatusCounts: Signal<VoteStatusCountsResponse | null> = this.initManagementStatusCounts();
  private readonly voteRequestScope = this.initVoteRequestScope();
  protected readonly votes: Signal<Vote[]> = this.initVotes();
  protected readonly myVotes: Signal<Vote[]> = this.initMyVotes();
  // List row for the open cast drawer — seeds the ballot so it renders before the vote fetch returns.
  protected readonly castDrawerVote: Signal<Vote | null> = computed(() => this.myVotes().find((v) => v.uid === this.castDrawerVoteId()) ?? null);
  protected readonly totalCount: Signal<number> = this.initTotalCount();
  protected readonly foundationOptions: Signal<{ label: string; value: string | null }[]> = this.initializeFoundationOptions();
  protected readonly projectOptions: Signal<{ label: string; value: string | null }[]> = this.initializeProjectOptions();
  protected readonly filteredMyVotes: Signal<Vote[]> = this.initFilteredMyVotes();
  protected readonly myVotesSummaryScope: Signal<Vote[]> = this.initMyVotesSummaryScope();
  protected readonly myVoteStatCards: Signal<StatCardItem[]> = this.initMyVoteStatCards();
  /** Me lens votes after the list's search, Group and Voting Type filters; the status tab and quick filters never narrow it. */
  private readonly myVotesCountScope: Signal<Vote[]> = this.initMyVotesCountScope();
  protected readonly myVotesStatusCounts: Signal<VoteStatusCounts | null> = this.initMyVotesStatusCounts();
  /** Status-tab counts for the active lens; null while loading or after a failure, so tabs never show a false zero. */
  protected readonly tabStatusCounts: Signal<VoteStatusCounts | null> = this.initTabStatusCounts();
  // True when any server-side filter is active; drives dashboard empty-state vs. table empty-state routing.
  // Trims `search` so whitespace-only input doesn't count as an active filter.
  protected readonly hasActiveFilters: Signal<boolean> = computed(() => {
    const f = this.filters();
    return !!(f.search?.trim() || f.status || f.group || f.pollType || this.managementClosingOnly());
  });
  // Summary shortcut forwarded to the table: the personal shortcut in Me, Closing Soon in management closing-only mode.
  // Lazy tables never filter rows client-side, so in management this only tells the empty state a shortcut is applied.
  protected readonly tableQuickFilter: Signal<MyVotesQuickFilter | null> = computed(() => {
    if (this.redesign()) return this.isMeLens() && this.redesignTab() === 'needs-vote' ? 'needs-vote' : null;
    if (this.isMeLens()) return this.myVotesQuickFilter();
    return this.managementClosingOnly() ? 'closing-soon' : null;
  });

  // === Redesigned shell (#6219) ===
  /** The table's status tab for the selected redesign tab: Needs your vote is Active narrowed by the needs-vote quick filter. */
  protected readonly redesignStatusTab: Signal<string> = computed(() => (this.redesignTab() === 'needs-vote' ? PollStatus.ACTIVE : this.redesignTab()));
  /** Me lens rows for the selected tab, filtered with the same predicates as its count, so the tab count always equals the list. */
  protected readonly redesignMeRows: Signal<Vote[]> = computed(() =>
    this.filterMyVotesForTab(this.myVotesCountScope(), this.redesignTab(), this.myVotesNowMs())
  );
  protected readonly redesignTabs: Signal<UiTabItem[]> = this.initRedesignTabs();
  /** Minute clock for the redesigned rows' groups and deadline labels (#7101); separate from `myVotesNowMs`, which drives tab counts and Me filtering. */
  protected readonly listNowMs: Signal<number> = this.initListClock();
  protected readonly redesignLoading: Signal<boolean> = computed(() => (this.isMeLens() ? this.myVotesLoading() : this.loading()));
  /** Management tab counts still loading: an empty list cannot yet tell "no votes" from "an empty tab", so the skeleton stays. */
  private readonly redesignAwaitingCounts: Signal<boolean> = computed(() => !this.isMeLens() && this.managementStatusCountsLoading());
  /** Search, Group or Voting Type narrows the redesigned list; the status tab and sort are not filters. */
  protected readonly redesignFiltersActive: Signal<boolean> = computed(() => {
    const f = this.filters();
    return !!f.search.trim() || this.groupsKey(f) !== '[]' || !!f.pollType;
  });
  protected readonly redesignEmptyState: Signal<VotesListEmptyState | null> = this.initRedesignEmptyState();
  /** Skeleton rows only before the first rows arrive; a reload over shown rows keeps the table and its own loading state. */
  protected readonly redesignShowSkeleton: Signal<boolean> = computed(
    () => (this.redesignLoading() || this.redesignAwaitingCounts()) && (this.isMeLens() ? this.redesignMeRows().length : this.votes().length) === 0
  );
  protected readonly noVotesDescription: Signal<string> = computed(() => {
    if (this.isMeLens()) return `${this.voteLabelPlural} you are invited to will appear here.`;
    return this.canManageVotes()
      ? `Create a ${this.voteLabel.toLowerCase()} to gather decisions from your groups.`
      : `${this.voteLabelPlural} for this project or foundation will appear here.`;
  });
  protected readonly tabEmptyCopy: Signal<{ heading: string; description: string }> = this.initTabEmptyCopy();
  /**
   * Indexed deadlines of closes made here that the status counts have not confirmed as ended yet (#6223), in the votes summary's scope
   * (project and Group; the summary ignores Voting Type): the manager banner treats a summary next close equal to one of them as stale.
   * Retired with the tracked close.
   */
  private readonly unconfirmedClosedDeadlines: Signal<readonly string[]> = this.initUnconfirmedClosedDeadlines();
  /** New deadlines of votes extended here (#6223), by uid, applied to the next-step banner until the votes summary agrees. */
  private readonly extendedEndTimes: Signal<ReadonlyMap<string, string>> = computed(() => this.pendingChanges().extendedEndTimes);
  /** The redesign's next-step banner state (#6223), or null for no banner. */
  protected readonly nextStep: Signal<VoteNextStep | null> = this.initNextStep();

  public constructor() {
    // A management cancellation can finish after the same dashboard has switched to the personal Me lens.
    this.voteService.voteCancellationCompleted$.pipe(takeUntilDestroyed()).subscribe(() => this.refreshVotes());

    toObservable(this.castDrawerVisible)
      .pipe(
        filter((visible) => !visible),
        takeUntilDestroyed()
      )
      .subscribe(() => this.castDrawerReviewMode.set(false));

    toObservable(this.isMeLens)
      .pipe(
        filter((isMe) => !isMe),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.myVotesQuickFilter.set(null);
        // Keep the selected tab and the server filter in step so the list never shows Active while requesting All.
        this.myVotesStatusTab.set(PollStatus.ACTIVE);
        this.filters.update((state) => this.withStatusTab(state, PollStatus.ACTIVE));
      });

    this.initInvitationCountRefresh();
    this.initNextStepSummaryRefresh();
    this.initExtendSettleRefresh();
    this.initNextStepOutcomes();
  }

  protected onManagementVoteStatClick(action: string): void {
    if (!this.isManagementVotesLens() || this.managementSummaryLoading() || this.managementSummaryError()) return;
    if (action !== 'closing-soon' && action !== 'active') return;
    const scopeChanged = action === 'closing-soon' || this.managementClosingOnly() || this.filters().status !== PollStatus.ACTIVE;
    this.managementClosingOnly.set(action === 'closing-soon' && !this.managementClosingOnly());
    this.myVotesStatusTab.set(PollStatus.ACTIVE);
    this.filters.update((state) => this.withStatusTab(state, PollStatus.ACTIVE));
    this.pageTokens = [];
    this.currentFirst.set(0);
    if (!scopeChanged) this.fetch$.next();
    if (action === 'closing-soon') this.retryManagementSummary();
  }

  protected retryManagementSummary(): void {
    this.managementSummaryRefresh$.next();
  }

  /** Next-step banner (#6223): Start voting opens the cast drawer for the vote, like its row. */
  protected onNextStepStartVoting(voteId: string): void {
    this.onViewVote(voteId);
  }

  /** Next-step banner (#6223): the table's own reminder dialog, which asks the manager to confirm before anything is sent. */
  protected onNextStepRemind(voteId: string): void {
    this.votesTable()?.openReminderDialog({ uid: voteId });
  }

  /** Next-step banner (#6223): the table's own extend dialog, so its row overlay, `voteExtended` output and toasts apply. */
  protected onNextStepExtend(vote: VoteAwaitingVotesSummary): void {
    this.votesTable()?.onExtendDeadline(vote);
  }

  /** Next-step banner (#7445): Review drafts opens the Drafts tab. */
  protected onNextStepReviewDrafts(): void {
    this.openTabFromNextStep('disabled');
  }

  /** Next-step banner (#7445): See results opens the one recently closed vote's results, or the Closed tab for several. */
  protected onNextStepSeeResults(voteId: string | null): void {
    if (voteId) this.onViewResults(voteId);
    else this.openTabFromNextStep('ended');
  }

  protected onMyVoteStatClick(action: string): void {
    if (!this.isMeLens() || this.myVotesLoading() || this.myVotesError()) return;
    if (action !== 'closing-soon' && action !== 'needs-vote') return;
    this.myVotesNowMs.set(Date.now());
    this.myVotesQuickFilter.update((selected) => (selected === action ? null : action));
    this.myVotesStatusTab.set(PollStatus.ACTIVE);
    this.currentFirst.set(0);
  }

  protected onStatusTabSelected(tab: string): void {
    this.myVotesQuickFilter.set(null);
    if (this.managementClosingOnly()) {
      this.managementClosingOnly.set(false);
      this.filters.update((state) => this.withStatusTab(state, tab));
      this.pageTokens = [];
      this.currentFirst.set(0);
    }
    if (this.isMeLens()) {
      this.currentFirst.set(0);
    }
  }

  protected onFiltersReset(): void {
    this.myVotesQuickFilter.set(null);
    this.managementClosingOnly.set(false);
    this.pageTokens = [];
    this.currentFirst.set(0);
    // The table resets its sort without a sortSelected event; table filter updates no longer carry sort on their own.
    if (!this.isMeLens()) {
      this.filters.update((state) => ({ ...this.withStatusTab(state, 'all'), sort: VOTE_SORT_DEFAULT_BY_TAB['all'] ?? VoteSort.CLOSING_SOONEST }));
    }
  }

  /**
   * The table's Vote/Review/Change vote button, title and row click all land here. In the Me lens, an active vote opens the cast
   * drawer on the list — empty while it still awaits the viewer's ballot (#4330), prefilled with their recorded ballot
   * once they have voted, editable only when the saved ballot permits changes (#4723). It is looked up synchronously in myVotes(), since castDrawerVote() hasn't re-derived
   * yet. Ended votes, and every vote in the Project/Foundation lens, navigate to the vote page, which opens the cast
   * drawer itself for a voter awaiting a ballot.
   */
  protected onViewVote(voteId: string): void {
    if (this.isMeLens()) {
      const vote = this.myVotes().find((v) => v.uid === voteId);
      if (vote && (isVoteAwaitingMyBallot(vote) || isVoteBallotReviewable(vote))) {
        this.castDrawerVoteId.set(voteId);
        this.castDrawerReviewMode.set(isVoteBallotReviewable(vote));
        this.castDrawerVisible.set(true);
        return;
      }
    }
    void this.router.navigate(['/votes', voteId]);
  }

  /** The Create Vote dropdown's chosen method opens the create form with that method preselected. */
  protected onCreateVoteMethod(pollType: PollType): void {
    void this.router.navigate(['/votes', 'create'], { queryParams: { poll_type: pollType } });
  }

  protected onViewResults(voteId: string): void {
    void this.router.navigate(['/votes', voteId], { queryParams: { tab: 'results' } });
  }

  // Me-lens uses myVotes (refresh$); fetch$ feeds initVotes (non-Me) and would just cause extra churn.
  protected onCastVoteSubmitted(voteId: string): void {
    this.submittedVoteIds.update((ids) => new Set(ids).add(voteId));
    this.refresh$.next();
  }

  // A rejected update (vote ended, voter removed, ballot not found — #5964) refreshes the Me-lens list without marking the vote submitted.
  protected onCastBallotUnavailable(): void {
    this.refresh$.next();
  }

  protected refreshVotes(): void {
    this.loading.set(true);
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.fetch$.next();
    this.refresh$.next();
  }

  /** votes-table's voteExtended output — reconciles the closing-soon count and filtered list (per @greptile-apps /
   *  @copilot-pull-request-reviewer, GH-3823 review): the table no longer emits `refresh` on extend (that reset
   *  pagination, per @cursor), so this handler re-triggers the summary count and current-page fetch itself —
   *  fetch$/refresh$ refetch the page/list in place without touching pageTokens or currentFirst, unlike refreshVotes(). */
  protected onVoteExtended(vote?: Vote): void {
    // Keep an extended vote out of the next-step banner while the index still reports its old deadline (#6223).
    if (vote?.uid && vote.end_time) {
      const settlesAtMs = this.isMeLens() ? null : Date.now() + VOTE_NEXT_STEP_EXTEND_SETTLE_MS;
      this.pendingChanges.update((pending) => recordVoteExtended(pending, vote.uid, vote.end_time, settlesAtMs));
      if (settlesAtMs !== null) this.extendSettle$.next();
    }
    if (this.isMeLens()) {
      this.refresh$.next();
    } else {
      this.fetch$.next();
      this.managementSummaryRefresh$.next();
    }
  }

  /** votes-table's voteClosed output: the shared refresh, plus refresh$ so the status-tab counts and paginator total
   *  (which fetch$ does not drive in the project and foundation lenses) are re-read. Keeps the current page. */
  protected onVoteClosed(vote?: Vote): void {
    const summaryScope = this.managementSummaryScope();
    if (vote?.uid) {
      const inSummaryScope = !!summaryScope && this.isInSummaryScope(vote, summaryScope);
      this.pendingChanges.update((pending) => recordVoteClosed(pending, vote, inSummaryScope));
    }
    const scope = this.managementStatusCountsScope();
    // Keyed by the closed vote's own project, not the current selection: a close that finishes after an in-place
    // project switch belongs to the project it started in, whose count drain is the only one that can confirm it.
    if (this.redesign() && scope && vote?.project_uid) {
      const key = `${scope.lens}:${vote.project_uid}`;
      this.closedVotesByManagementScope.update((scopes) => {
        const votes = new Map((scopes.get(key) ?? []).map((closed) => [closed.uid, closed]));
        if (votes.size <= VOTE_STATUS_COUNT_TRACK_MAX) votes.set(vote.uid, { ...vote });
        return new Map(scopes).set(key, [...votes.values()]);
      });
    }
    this.onVoteExtended();
    if (!this.isMeLens()) this.refresh$.next();
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    if (event.rows !== this.rowsPerPage()) {
      this.pageTokens = [];
      this.rowsPerPage.set(event.rows);
      this.currentFirst.set(0);
      this.fetch$.next();
      return;
    }

    this.currentFirst.set(event.first);
    this.fetch$.next();
  }

  protected onFoundationFilterChange(value: string | null): void {
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.foundationFilter.set(value);
    this.projectFilter.set(null);
  }

  protected onProjectFilterChange(value: string | null): void {
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.projectFilter.set(value);
  }

  protected onSortSelected(sort: VoteSort): void {
    if (this.isMeLens()) return;
    this.onFiltersChange({ ...this.withStatusTab(this.filters(), this.myVotesStatusTab()), sort });
  }

  /**
   * The table's filter stream carries its own copy of the sort, which lags the host's selection until the next render.
   * A pending search or Group update could otherwise undo a newer selection or the legacy-server fallback, so outside
   * the Me lens only a tab change takes the table's sort.
   */
  protected onTableFiltersChange(state: VoteFilterState): void {
    const current = this.filters();
    this.onFiltersChange(this.isMeLens() || state.status !== current.status ? state : { ...state, sort: current.sort });
  }

  protected onFiltersChange(state: VoteFilterState): void {
    const current = this.filters();
    // The table's later filter emission echoes an already-applied synchronous sort selection.
    if (
      current.search === state.search &&
      current.status === state.status &&
      current.group === state.group &&
      current.pollType === state.pollType &&
      current.sort === state.sort
    )
      return;
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.filters.set(state);
  }

  /** A redesign tab moves the list's status in step with the tab, resetting the sort to the tab's default like the table does. */
  protected onRedesignTabChange(tab: string): void {
    const next = tab as VotesListTab;
    this.redesignTab.set(next);
    this.myVotesNowMs.set(Date.now());
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.filters.update((state) => this.withStatusTab(state, next === 'needs-vote' ? PollStatus.ACTIVE : next));
  }

  /** The redesign toolbar's search, Group, Voting Type and Sort; the dashboard owns the filter state in the redesign. */
  protected onRedesignFiltersChange(patch: Partial<Pick<VoteFilterState, 'search' | 'groups' | 'pollType' | 'sort'>>): void {
    if (patch.sort === VoteSort.LOWEST_TURNOUT && !this.canSortByLowestTurnout()) return;
    this.pageTokens = [];
    this.currentFirst.set(0);
    this.filters.update((state) => ({ ...state, ...patch, search: (patch.search ?? state.search).trim() }));
  }

  /** Clear all / Clear filters: drops search, Group and Voting Type; keeps the tab and sort. */
  protected clearRedesignFilters(): void {
    this.onRedesignFiltersChange({ search: '', groups: [], pollType: null });
  }

  /** Opens a tab on the votes the banner counted (#7445): search and Voting Type, which the votes summary ignores, are cleared; Group stays. */
  private openTabFromNextStep(tab: VotesListTab): void {
    const wasPastFirstPage = this.currentFirst() > 0;
    const previousFilters = this.filters();
    this.votesToolbar()?.resetSearch();
    this.onRedesignTabChange(tab);
    this.onRedesignFiltersChange({ search: '', pollType: null });
    // With the tab already open and nothing to clear, the filters keep their value and the list would keep the later page's rows.
    if (wasPastFirstPage && this.filters() === previousFilters) this.fetch$.next();
  }

  /** Query clauses for the list and its total. Several redesign groups go out as `filtersOr` clauses (#6971); one stays a `filters` clause. */
  private buildFilters(): { filters: string[]; filtersOr?: string[] } {
    const queryFilters: string[] = [];
    const state = this.filters();
    const { status, group, pollType } = state;
    let filtersOr: string[] | undefined;
    if (status) {
      queryFilters.push(`status:${status}`);
    }
    if (state.groups?.length) {
      const clauses = buildVoteGroupFilterClauses(state.groups);
      queryFilters.push(...(clauses.filters ?? []));
      filtersOr = clauses.filtersOr;
    } else if (group) {
      queryFilters.push(`committee_name:${group}`);
    }
    // The BFF drains and normalizes this clause, so legacy votes with no stored type still match Plurality (#6361).
    if (pollType) {
      queryFilters.push(`poll_type:${pollType}`);
    }
    return { filters: queryFilters, filtersOr };
  }

  /** The Group filter to match or send: the redesign's groups when any are picked, else the single Group of the existing table. */
  private groupFilter(state: VoteFilterState): string | readonly string[] | null {
    return state.groups?.length ? state.groups : state.group;
  }

  /** Order-insensitive identity of the redesign's group selection, for signal equality; `[]` when none is picked. */
  private groupsKey(state: VoteFilterState): string {
    return JSON.stringify([...normalizeVoteGroupNames(state.groups)].sort());
  }

  /** Whether a vote belongs to the votes summary's own project and Group; unknown membership is not proof of exclusion. */
  private isInSummaryScope(vote: Vote, scope: { uid: string; group: string | null; groups: readonly string[] }): boolean {
    return (
      (!vote.project_uid || vote.project_uid === scope.uid) &&
      (!vote.committee_name || matchesVoteGroupFilter(vote, scope.groups.length ? scope.groups : scope.group))
    );
  }

  // === Private Initializers ===
  private initManagementSummaryScope() {
    return computed(
      () => {
        const lens = this.lensService.activeLens();
        const uid = this.project()?.uid;
        if ((lens !== 'project' && lens !== 'foundation') || !uid) return null;
        const state = this.filters();
        if (!this.redesign()) return { uid, lens, group: state.group, groups: [] as readonly string[], groupsKey: '[]' };
        // The redesigned shell's next-step banner (#6223) asks only for vote managers, scoped by its Group selection.
        if (!this.managesVotesInScope()) return null;
        return { uid, lens, group: null, groups: state.groups ?? [], groupsKey: this.groupsKey(state) };
      },
      { equal: (a, b) => a?.uid === b?.uid && a?.lens === b?.lens && a?.group === b?.group && a?.groupsKey === b?.groupsKey }
    );
  }

  private initManagementSummary(): Signal<VoteSummary | null> {
    return toSignal(
      combineLatest([toObservable(this.managementSummaryScope), this.refresh$, this.managementSummaryRefresh$]).pipe(
        switchMap(([scope]) => {
          const silent = this.backgroundRefresh;
          if (!silent) {
            this.managementSummaryLoading.set(!!scope);
            this.managementSummaryError.set(false);
          }
          if (!scope) return of(null);
          const requestedAtMs = Date.now();
          const summary$ = this.voteService.getVotesSummaryByProject(scope.uid, scope.groups.length ? scope.groups : scope.group || undefined).pipe(
            // A silent poll skips the reset above, so a success clears an earlier failure itself (GH-4078).
            tap((summary) => {
              if (this.managementSummaryScope() === scope) this.managementSummaryError.set(false);
              // switchMap drops earlier reads, so this summary was requested after every close recorded so far.
              this.pendingChanges.update((pending) => settleVotePendingChanges(pending, { scope, summary, requestedAtMs, nowMs: Date.now() }));
            }),
            catchError(() => {
              if (silent) return EMPTY;
              if (this.managementSummaryScope() === scope) this.managementSummaryError.set(true);
              return of(null);
            }),
            finalize(() => {
              if (this.managementSummaryScope() === scope) this.managementSummaryLoading.set(false);
            })
          );
          return silent ? summary$ : summary$.pipe(startWith(null));
        })
      ),
      { initialValue: null }
    );
  }

  /** Status-tab counts follow scope, search, Group and Voting Type only — never the status tab, closing-only toggle or pagination. */
  private initManagementStatusCountsScope() {
    return computed(
      () => {
        const lens = this.lensService.activeLens();
        const uid = this.project()?.uid;
        if ((lens !== 'project' && lens !== 'foundation') || !uid) return null;
        const state = this.filters();
        return {
          uid,
          lens,
          search: state.search.trim(),
          group: state.group,
          groups: state.groups,
          groupsKey: this.groupsKey(state),
          pollType: state.pollType ?? null,
        };
      },
      {
        equal: (a, b) =>
          a?.uid === b?.uid &&
          a?.lens === b?.lens &&
          a?.search === b?.search &&
          a?.group === b?.group &&
          a?.groupsKey === b?.groupsKey &&
          a?.pollType === b?.pollType,
      }
    );
  }

  /**
   * Server status-tab counts for the management lens (#3687). Writes are guarded by scope identity
   * so a superseded response can't flag the current scope. The All tab's optimistic
   * `mergeRecentlyOpenedVotes` overlay can show a just-opened vote as Active while these counts
   * still read it as Draft; they converge on the next refresh once the index catches up (GH-2730).
   */
  private initManagementStatusCounts(): Signal<VoteStatusCountsResponse | null> {
    return toSignal(
      combineLatest([toObservable(this.managementStatusCountsScope), this.refresh$]).pipe(
        switchMap(([scope]) => {
          const silent = this.backgroundRefresh;
          if (!silent) {
            this.managementStatusCountsLoading.set(!!scope);
            this.managementStatusCountsError.set(false);
          }
          if (!scope) return of(null);
          const scopeKey = `${scope.lens}:${scope.uid}`;
          const closedVoteUids = this.redesign() ? this.closedVoteUidsForFilters(scopeKey, scope) : [];
          if (closedVoteUids.length > VOTE_STATUS_COUNT_TRACK_MAX) {
            this.managementStatusCountsLoading.set(false);
            return of(null);
          }
          const args = [scope.uid, scope.search || undefined, scope.groups?.length ? scope.groups : scope.group || undefined, scope.pollType] as const;
          const request$ = closedVoteUids.length
            ? this.voteService.getVoteStatusCountsByProject(...args, closedVoteUids)
            : this.voteService.getVoteStatusCountsByProject(...args);
          const counts$ = request$.pipe(
            // A silent poll skips the reset above, so a success clears an earlier failure itself (GH-4078).
            tap((counts) => {
              if (this.managementStatusCountsScope() === scope) this.managementStatusCountsError.set(false);
              this.retireIndexedClosedVotes(scopeKey, counts);
            }),
            catchError(() => {
              if (silent) return EMPTY;
              if (this.managementStatusCountsScope() === scope) this.managementStatusCountsError.set(true);
              return of(null);
            }),
            finalize(() => {
              if (this.managementStatusCountsScope() === scope) this.managementStatusCountsLoading.set(false);
            })
          );
          return silent ? counts$ : counts$.pipe(startWith(null));
        })
      ),
      { initialValue: null }
    );
  }

  private initManagementVoteStatCards(): Signal<StatCardItem[]> {
    return computed(() => {
      const summary = this.managementSummary();
      const disabled = this.managementSummaryLoading() || this.managementSummaryError();
      return [
        {
          value: summary?.closing_soon ?? '—',
          label: `Votes Closing in the Next ${VOTES_STATS_WINDOW_DAYS} Days`,
          icon: 'fa-light fa-calendar-clock',
          iconContainerClass: 'bg-blue-100 text-blue-600',
          action: 'closing-soon',
          selected: this.managementClosingOnly(),
          disabled,
        },
        {
          value: summary?.active_votes ?? '—',
          label: 'Active Votes',
          icon: 'fa-light fa-check-to-slot',
          iconContainerClass: 'bg-gray-100 text-gray-600',
          action: 'active',
          selected: this.myVotesStatusTab() === PollStatus.ACTIVE && !this.managementClosingOnly(),
          disabled,
        },
      ];
    });
  }

  private initProject(): Signal<ProjectContext | null> {
    return computed(() => this.projectContextService.activeContext());
  }

  private initSearchQuery(): Signal<string> {
    return computed(() => this.filters().search.trim());
  }

  private initManagementCommittees(): Signal<Committee[]> {
    const projectUid = computed(() => (this.isMeLens() ? null : (this.project()?.uid ?? null)));
    const result = toSignal(
      toObservable(projectUid).pipe(
        switchMap((uid) => {
          if (!uid) return of(null);
          return this.committeeService.getCommitteesByProject(uid).pipe(
            map((committees) => ({ uid, committees })),
            catchError(() => of(null)),
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
    // Don't use a previous scope's writer flags before the replacement request starts or completes.
    return computed(() => {
      const snapshot = result();
      return snapshot?.uid === projectUid() ? snapshot.committees : [];
    });
  }

  private initGroupOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      if (!this.isMeLens()) {
        const sorted = [...this.managementCommittees()].sort((a, b) => a.name.localeCompare(b.name));
        return [{ label: 'All Groups', value: null }, ...sorted.map(({ name }) => ({ label: name, value: name }))];
      }
      const names = new Set<string>();
      for (const vote of this.filteredMyVotes()) {
        if (vote.committee_name?.trim()) names.add(vote.committee_name);
      }
      return [{ label: 'All Groups', value: null }, ...[...names].sort((a, b) => a.localeCompare(b, 'en-US')).map((name) => ({ label: name, value: name }))];
    });
  }

  private initVoteRequestScope() {
    // One signal snapshot coalesces status and closing-only updates from the same action.
    return computed(() => ({
      project: this.project(),
      filters: this.filters(),
      lens: this.lensService.activeLens(),
      closingOnly: this.managementClosingOnly(),
    }));
  }

  private initTotalCount(): Signal<number> {
    // Ordering does not change membership; avoid draining the index again for a sort-only change.
    const countScope = computed(() => this.voteRequestScope(), {
      equal: (a, b) =>
        a.project === b.project &&
        a.lens === b.lens &&
        a.closingOnly === b.closingOnly &&
        a.filters.search === b.filters.search &&
        a.filters.status === b.filters.status &&
        a.filters.group === b.filters.group &&
        this.groupsKey(a.filters) === this.groupsKey(b.filters) &&
        (a.filters.pollType ?? null) === (b.filters.pollType ?? null),
    });
    const scope$ = toObservable(countScope);

    return toSignal(
      combineLatest([scope$, this.refresh$]).pipe(
        switchMap(([{ project, lens, closingOnly }]) => {
          const silent = this.backgroundRefresh;
          if (!silent) this.totalCountReady.set(false);
          if (lens === 'me' || closingOnly) {
            return of(0);
          }
          if (!project?.uid) {
            return of(0);
          }
          const searchName = this.searchQuery();
          const { filters: queryFilters, filtersOr } = this.buildFilters();
          return this.voteService.getVotesCountByProject(project.uid, searchName || undefined, queryFilters.length ? queryFilters : undefined, filtersOr).pipe(
            // A failed foreground count still settles the footer on zero; a failed silent poll keeps the last total (GH-4078).
            catchError(() => (silent ? EMPTY : of(0))),
            tap((count) => {
              if (!this.managementClosingOnly() && this.project()?.uid === project.uid) {
                this.totalRecords.set(count);
                this.totalCountReady.set(true);
              }
            })
          );
        })
      ),
      { initialValue: 0 }
    );
  }

  /**
   * Re-fetches the current page in place while a just-opened vote still shows "Counting invitations…"
   * (GH-4078), so its real participation count — and the tab counts / footer total — appear once the
   * search index catches up, without a manual reload. Self-terminating: each fetch re-evaluates, and
   * the carrier window (RECENTLY_OPENED_VOTE_TTL_MS) ends the polling even if the index never converges.
   * Runs as a silent refresh (see `backgroundRefresh`) so the table, tabs and stat cards don't flash
   * their loading states, and a failed poll keeps the rows and retries inside the window. A tick that
   * lands while a foreground fetch (scope, filter or page change) is loading is skipped, so the poll
   * never cancels it and never falls back to the previous scope's rows; the poll re-arms once that
   * fetch's rows arrive.
   */
  private initInvitationCountRefresh(): void {
    toObservable(this.votes)
      .pipe(
        switchMap((votes) => (!this.isMeLens() && this.voteService.hasVotesAwaitingInvitationCount(votes) ? timer(VOTE_INVITATION_COUNT_REFRESH_MS) : EMPTY)),
        filter(() => !this.loading()),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.backgroundRefresh = true;
        try {
          this.fetch$.next();
          this.refresh$.next();
        } finally {
          this.backgroundRefresh = false;
        }
      });
  }

  /**
   * Silently re-reads the votes summary behind a vote manager's next-step banner (#6223) every VOTE_NEXT_STEP_SUMMARY_REFRESH_MS, so a
   * vote that enters the closing-soon window while the page stays open reaches the banner. Browser only; skipped while a read is in flight.
   */
  private initNextStepSummaryRefresh(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    toObservable(this.managementSummaryScope)
      .pipe(
        switchMap((scope) => (scope && this.redesign() ? interval(VOTE_NEXT_STEP_SUMMARY_REFRESH_MS) : EMPTY)),
        filter(() => !this.managementSummaryLoading()),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.backgroundRefresh = true;
        try {
          this.managementSummaryRefresh$.next();
        } finally {
          this.backgroundRefresh = false;
        }
      });
  }

  /**
   * After an extend here (#6223), silently re-reads the votes summary once VOTE_NEXT_STEP_EXTEND_SETTLE_MS later; a later extend restarts the
   * wait. A foreground summary load still running then (a project or Group change) finishes first: a silent read would replace it and hide
   * its failure.
   */
  private initExtendSettleRefresh(): void {
    const summaryIdle$ = toObservable(this.managementSummaryLoading).pipe(filter((loading) => !loading));
    this.extendSettle$
      .pipe(
        switchMap(() => timer(VOTE_NEXT_STEP_EXTEND_SETTLE_MS).pipe(switchMap(() => summaryIdle$.pipe(take(1))))),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.backgroundRefresh = true;
        try {
          this.managementSummaryRefresh$.next();
        } finally {
          this.backgroundRefresh = false;
        }
      });
  }

  private initVotes(): Signal<Vote[]> {
    const scope$ = toObservable(this.voteRequestScope);

    // Lens-change pagination reset lives inside the pipeline, before the switchMap reads
    // currentFirst/pageTokens (previously a constructor subscription — but a toObservable's
    // initial emission also ran it, so every landing paid a fetch$.next() that aborted the
    // in-flight first fetch and re-issued it; observed in the network log as duplicate aborted
    // GET /api/votes requests on arrival, GH-2826).
    let previousScope: string | undefined;
    let previousFilters: VoteFilterState | undefined;

    return toSignal(
      combineLatest([scope$, this.fetch$]).pipe(
        tap(() => {
          if (!this.backgroundRefresh) {
            this.loading.set(true);
            this.managementListError.set(false);
          }
        }),
        tap(([{ project, lens }]) => {
          const scope = `${lens}:${project?.uid ?? ''}`;
          if (scope !== previousScope) {
            previousScope = scope;
            this.managementClosingOnly.set(false);
            this.pageTokens = [];
            this.currentFirst.set(0);
          }
        }),
        // A tab or sort reset without a click (e.g. after access changes) must not reuse
        // the old order's cursor or offset. Keep this apart from the scope reset above
        // so it does not clear the closing-only shortcut that sets the status.
        tap(([{ filters: filterState }]) => {
          if (previousFilters && (filterState.status !== previousFilters.status || filterState.sort !== previousFilters.sort)) {
            this.pageTokens = [];
            this.currentFirst.set(0);
          }
          previousFilters = filterState;
        }),
        switchMap(([{ project, filters: filterState, lens }]) => {
          const silent = this.backgroundRefresh;
          if (lens === 'me' || !project?.uid) {
            this.loading.set(false);
            return of([]);
          }

          const rows = this.rowsPerPage();
          const pageIndex = this.currentFirst() / rows;
          const searchName = this.searchQuery();
          const { filters: queryFilters, filtersOr } = this.buildFilters();

          return this.fetchVotePage(
            project.uid,
            rows,
            pageIndex,
            searchName || undefined,
            queryFilters.length ? queryFilters : undefined,
            filterState.sort,
            filtersOr
          ).pipe(
            tap(() => this.loading.set(false)),
            tap(() => {
              if (!silent) this.managementListError.set(false);
            }),
            tap((response) => {
              if (this.managementClosingOnly() && response.total_records !== undefined) this.totalRecords.set(response.total_records);
            }),
            // Optimistic merge (GH-2730): overlay just-opened votes' known-active status over stale
            // index rows. Skipped under a server-side `status:` filter — the filtered response can't
            // contain the just-opened row (Active tab: absent until convergence) and mustn't re-badge
            // it (Draft tab: an Active-badged row would violate the filter while `totalRecords` still
            // counts it as draft); only the All tab (`status: null`) keeps the re-badge overlay.
            //
            // mergeRecentlyCreatedVotes (GH-4007) inserts a just-created/cloned vote missing from the
            // page entirely. Unlike the re-badge overlay above, this must run under every tab — a
            // created vote has a real status already, so passing `statusFilter` lets it insert into
            // whichever tab its own status actually matches (and nowhere else), scoped to this
            // project and limited to the first page so it isn't duplicated across paginated pages.
            // `closingOnly`/`nowMs` additionally gate insertion under the Closing Soon quick filter —
            // the lazy table doesn't locally re-filter returned rows, so a newly created vote outside
            // the rolling seven-day window must never be inserted while that filter is active.
            // `searchName`/`group`/`pollType` likewise gate insertion under the free-text search box and
            // the Group and Voting Type dropdowns — same reasoning, the lazy table never locally re-filters inserted rows.
            //
            // Runs on the RAW fetched rows, before the opened-overlay above (Copilot/dealako, GH-4007
            // round 4): the created-carrier's eviction check reads `vote.status`, and if the opened
            // overlay ran first it would see an already-rebadged Active row and evict the carrier
            // while the index is still actually lagging — losing the new vote again on the next tab
            // that skips the overlay (e.g. the server-filtered Active tab).
            map((response: VoteListResponse) => {
              const original = response.data;
              const cutoff = response.sort_as_of ?? null;
              this.managementSortNowMs.set(cutoff);
              const created = this.voteService.mergeRecentlyCreatedVotes(original, {
                projectUid: project.uid,
                statusFilter: filterState.status,
                closingOnly: this.managementClosingOnly(),
                nowMs: cutoff ?? Date.now(),
                searchName: searchName || undefined,
                group: this.groupFilter(filterState) || undefined,
                pollType: filterState.pollType,
                isFirstPage: pageIndex === 0,
              });
              const votes = filterState.status ? created : this.voteService.mergeRecentlyOpenedVotes(created);
              const sort = filterState.sort;
              // Carrier helpers may return a new array even when no row on this page changed.
              const changed =
                votes.length !== original.length ||
                votes.some((vote, index) => {
                  const before = original[index];
                  return (
                    !before ||
                    vote.uid !== before.uid ||
                    vote.status !== before.status ||
                    vote.end_time !== before.end_time ||
                    vote.early_end_time !== before.early_end_time ||
                    vote.creation_time !== before.creation_time
                  );
                });
              if (!sort || !changed || (sort === VoteSort.RECENTLY_CLOSED && cutoff === null)) return votes;
              // Preserve page membership, using exactly the BFF cutoff rather than the browser clock.
              return sortVotesBySort(votes, sort, cutoff ?? Date.now());
            }),
            catchError((error: unknown) => {
              // Tab and sort selections are synchronous while switchMap may still hold the old request.
              const selectedTab = this.redesign() ? this.redesignStatusTab() : this.myVotesStatusTab();
              if (selectedTab !== (filterState.status ?? 'all') || this.filters().sort !== filterState.sort) return EMPTY;
              // Project and lens switches likewise land before toObservable cancels this request.
              if (this.project()?.uid !== project.uid || this.lensService.activeLens() !== lens) return EMPTY;
              // Mixed-version rollouts can route a new browser to a server without this sort (Recently closed, #6939;
              // Lowest turnout, #6781). Change the visible selection too; never label a page by a sort it was not given.
              const fallbackSort = this.rolloutFallbackSort(filterState.sort);
              if (
                fallbackSort &&
                error instanceof HttpErrorResponse &&
                error.status === 400 &&
                error.error?.code === 'VALIDATION_ERROR' &&
                Array.isArray(error.error.errors) &&
                error.error.errors.some((validation: ValidationError) => validation.field === 'sort' && validation.code === 'FIELD_VALIDATION_ERROR')
              ) {
                this.onFiltersChange({ ...this.filters(), sort: fallbackSort });
                void this.liveAnnouncer.announce(
                  `${this.sortLabel(filterState.sort)} is unavailable. Votes sorted by ${this.sortLabel(fallbackSort)}.`,
                  'polite'
                );
                return EMPTY;
              }
              this.loading.set(false);
              if (!silent) this.managementListError.set(true);
              // A failed background poll keeps the current rows; the new array re-arms the poll so it
              // retries while the carrier window is still live (GH-4078).
              return of(silent ? [...this.votes()] : []);
            })
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /** The sort an older server falls back to when it rejects a newer sort key: Closing latest for Recently closed, Closing soonest for Lowest turnout. */
  private rolloutFallbackSort(sort: VoteSort | undefined): VoteSort | null {
    if (sort === VoteSort.RECENTLY_CLOSED) return VoteSort.CLOSING_LATEST;
    if (sort === VoteSort.LOWEST_TURNOUT) return VoteSort.CLOSING_SOONEST;
    return null;
  }

  /** A sort's Sort menu label, e.g. "Lowest turnout". */
  private sortLabel(sort: VoteSort | undefined): string {
    return VOTE_MANAGER_SORT_OPTIONS.find((option) => option.value === sort)?.label ?? '';
  }

  /**
   * Moves the list filter to `tab` in step with the table, whose sort resets to the tab's default only when the tab
   * changes (#6568). Applying the same rule here keeps one request per tab change instead of a second with the old sort.
   */
  private withStatusTab(state: VoteFilterState, tab: string): VoteFilterState {
    const status = tab === 'all' ? null : (tab as PollStatus);
    if (status === state.status) return state;
    return { ...state, status, sort: VOTE_SORT_DEFAULT_BY_TAB[tab] ?? VoteSort.CLOSING_SOONEST };
  }

  /**
   * Fetches one page of votes. Cursor pagination only returns the *next* page's token, so a direct jump to a page whose
   * token hasn't been collected yet walks forward from the nearest cached token, caching intermediate tokens along the way.
   * The walk is bounded (VOTES_PAGE_WALK_LIMIT, matching the meetings-dashboard cursor walk): on overflow the paginator
   * clamps to the last reached page; on cursor exhaustion (data shrank after tokens were cached) it restarts from page 1
   * with a fresh token chain. HTTP errors propagate to the caller so a failed request is never mistaken for exhaustion.
   */
  private fetchVotePage(
    projectUid: string,
    rows: number,
    pageIndex: number,
    searchName?: string,
    filters?: string[],
    sort?: VoteSort,
    filtersOr?: readonly string[]
  ): Observable<VoteListResponse> {
    const closingOnly = this.managementClosingOnly();
    const startIndex = findCursorWalkStartIndex(this.pageTokens, pageIndex);

    // Index of the last successfully fetched page — fetchSingle's tap runs before expand's projector sees each response.
    let fetchedIndex = startIndex;

    const fetchSingle = (index: number): Observable<VoteListResponse> =>
      this.voteService
        .getVotesByProjectPaginated(
          projectUid,
          rows,
          index > 0 ? this.pageTokens[index - 1] : undefined,
          searchName,
          filters,
          closingOnly || undefined,
          sort,
          filtersOr
        )
        .pipe(
          tap((response: VoteListResponse) => {
            fetchedIndex = index;
            // Cache the next-page cursor; when the cursor exhausts, stale tokens beyond this page are dropped.
            this.pageTokens = recordPageToken(this.pageTokens, index, response.page_token);
          })
        );

    return fetchSingle(startIndex).pipe(
      // Walk forward one page per request until the target page is fetched or the cursor exhausts.
      expand((response: VoteListResponse) => (fetchedIndex === pageIndex || !response.page_token ? EMPTY : fetchSingle(fetchedIndex + 1))),
      // Hard request ceiling: the start page plus VOTES_PAGE_WALK_LIMIT hops (matches the meetings-dashboard walk bound).
      take(VOTES_PAGE_WALK_LIMIT + 1),
      // Only the final page's response reaches the subscriber — intermediate walk pages just cache tokens. Terminal
      // handling lives after take() because expand's projector never runs for the emission take() cuts off at.
      last(),
      switchMap((response: VoteListResponse) => {
        const outcome = resolveCursorWalkOutcome(response, fetchedIndex, pageIndex);

        // Data shrank after tokens were cached (empty target page or exhausted cursor) — restart from
        // page 1 with a fresh token chain instead of showing an empty table.
        if (outcome.action === 'restart') {
          this.pageTokens = [];
          this.currentFirst.set(0);
          return outcome.refetch ? fetchSingle(0) : of(response);
        }

        // take() truncated the walk before the target — clamp the paginator to the last reached page.
        if (outcome.action === 'clamp') {
          this.currentFirst.set(outcome.clampIndex * rows);
        }
        return of(response);
      })
    );
  }

  private initMyVotes(): Signal<Vote[]> {
    const lens$ = toObservable(this.lensService.activeLens);

    const fetchedVotes = toSignal(
      combineLatest([lens$, this.refresh$]).pipe(
        switchMap(([lens]) => {
          this.myVotesComplete.set(false);
          // A cleared personal feed stays pending so returning to Me cannot show an incomplete result before its request starts.
          this.myVotesLoading.set(true);
          if (lens !== 'me') {
            return of([] as Vote[]);
          }
          this.myVotesError.set(false);
          return this.voteService.getMyVotes().pipe(
            tap((response) => this.myVotesComplete.set(response.complete === true)),
            // Optimistic merge (GH-2730), same overlay as the project lens: just-opened votes'
            // known-active status over stale index rows. getMyVotes() is invitation-scoped
            // (built from the caller's own invitation/response records), not creator-scoped, so
            // mergeRecentlyCreatedVotes (GH-4007) does not apply here — inserting a just-created
            // vote would show the creator a ballot they were never invited to, and the raw Vote
            // snapshot lacks the response_status the Me lens's action/drawer logic depends on.
            map((response) => this.voteService.mergeRecentlyOpenedVotes(response.votes)),
            tap(() => this.myVotesNowMs.set(Date.now())),
            catchError(() => {
              this.myVotesError.set(true);
              return of([] as Vote[]);
            }),
            finalize(() => this.myVotesLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
    // Overlay only returned rows, never insert a vote or change its authoritative status/access scope.
    return computed(() => {
      const submitted = this.submittedVoteIds();
      return fetchedVotes().map((vote) => (submitted.has(vote.uid) ? { ...vote, response_status: VoteResponseStatus.RESPONDED } : vote));
    });
  }

  private initializeFoundationOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const items = this.myVotes();
      const seen = new Map<string, string>();
      for (const item of items) {
        if (item.is_foundation && item.project_uid && !seen.has(item.project_uid)) {
          seen.set(item.project_uid, item.project_name || item.project_uid);
        }
      }
      const options = [...seen.entries()].map(([uid, name]) => ({ label: name, value: uid })).sort((a, b) => a.label.localeCompare(b.label));
      return [{ label: 'All Foundations', value: null }, ...options];
    });
  }

  private initializeProjectOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const items = this.myVotes();
      const foundation = this.foundationFilter();
      const seen = new Map<string, string>();
      for (const item of items) {
        if (!item.is_foundation && item.project_uid && !seen.has(item.project_uid)) {
          if (foundation && item.parent_project_uid !== foundation) continue;
          seen.set(item.project_uid, item.project_name || item.project_uid);
        }
      }
      const options = [...seen.entries()].map(([uid, name]) => ({ label: name, value: uid })).sort((a, b) => a.label.localeCompare(b.label));
      return [{ label: 'All Projects', value: null }, ...options];
    });
  }

  private initMyVotesSummaryScope(): Signal<Vote[]> {
    return computed(() => {
      const state = this.filters();
      const votes = this.filteredMyVotes();
      if (state.groups?.length) return votes.filter((vote) => matchesVoteGroupFilter(vote, state.groups));
      return state.group ? votes.filter((vote) => vote.committee_name === state.group) : votes;
    });
  }

  /**
   * Personal status-tab counts over the same scope as the list; quick filters and the status tab never narrow them.
   * The Voted / Not Voted counts (#6940) bucket the same set with the table's response-tab rule.
   * Voting Type narrows these counts but not `myVotesSummaryScope`, so the summary tiles keep their contextual totals (#6361).
   */
  private initMyVotesStatusCounts(): Signal<VoteStatusCounts | null> {
    return computed(() => {
      if (this.myVotesLoading() || this.myVotesError() || !this.myVotesComplete()) return null;
      const votes = this.myVotesCountScope();
      return { ...countVotesByStatus(votes), ...countVotesByMyResponse(votes) };
    });
  }

  /** Mirrors the table's client-side name search and Voting Type (votes-table `initDisplayedVotes`) so each count equals its tab's rows. */
  private initMyVotesCountScope(): Signal<Vote[]> {
    return computed(() => {
      const { search, pollType } = this.filters();
      const term = search.toLowerCase();
      const votes = this.myVotesSummaryScope().filter((vote) => matchesVotePollTypeFilter(vote, pollType));
      return term ? votes.filter((vote) => vote.name.toLowerCase().includes(term)) : votes;
    });
  }

  /** Ticks every minute in the browser so groups and deadline labels move on without a reload; the server renders one instant. */
  private initListClock(): Signal<number> {
    if (!isPlatformBrowser(this.platformId)) return signal(Date.now());
    return toSignal(interval(60_000).pipe(map(() => Date.now())), { initialValue: Date.now() });
  }

  /** The redesign's tabs with their counts; a count is left off while it is loading or unavailable, so a tab never shows a false zero. */
  private initRedesignTabs(): Signal<UiTabItem[]> {
    return computed(() => {
      const me = this.isMeLens();
      const definitions = me ? VOTES_ME_LIST_TABS : VOTES_MANAGEMENT_LIST_TABS.filter((tab) => tab.value !== 'disabled' || this.canManageVotes());
      const counts = this.tabStatusCounts();
      return definitions.map(({ value, label }): UiTabItem => {
        if (!counts) return { value, label };
        const count = value === 'needs-vote' ? this.filterMyVotesForTab(this.myVotesCountScope(), 'needs-vote', this.myVotesNowMs()).length : counts[value];
        const countLabel = `${count} ${(count === 1 ? this.voteLabel : this.voteLabelPlural).toLowerCase()}`;
        return { value, label, count, countLabel, highlightCount: value === 'needs-vote' && count > 0 };
      });
    });
  }

  /** Which empty state the redesign shows, or null while it has rows, is loading or shows its load error. */
  private initRedesignEmptyState(): Signal<VotesListEmptyState | null> {
    return computed(() => {
      const me = this.isMeLens();
      if (this.redesignLoading() || this.redesignAwaitingCounts() || (me ? this.myVotesError() : this.managementListError())) return null;
      if ((me ? this.redesignMeRows().length : this.votes().length) > 0) return null;
      if (me && !this.myVotesComplete()) return 'incomplete';
      // Without counts (failed), an empty All tab still means no votes; other tabs cannot claim the rest exist.
      let total = this.tabStatusCounts()?.all;
      if (me) total = this.myVotesCountScope().length;
      else if (total === undefined && this.redesignTab() === 'all') total = 0;
      if (this.redesignFiltersActive() && total === 0) return 'no-matches';
      if (total === 0) return 'no-votes';
      if (me && this.redesignTab() === 'needs-vote') {
        const openVotes = this.filterMyVotesForTab(this.myVotesCountScope(), PollStatus.ACTIVE, this.myVotesNowMs());
        if (openVotes.length === 0) return this.redesignFiltersActive() ? 'tab-empty' : 'caught-up';
        // A complete feed confirms enumeration, not submission: unknown responses must not imply a cast ballot.
        return openVotes.every((vote) => vote.response_status === VoteResponseStatus.RESPONDED) ? 'caught-up' : 'tab-empty';
      }
      return 'tab-empty';
    });
  }

  /** Copy for a tab with no rows; it points to the other tabs only when the counts are known. */
  private initTabEmptyCopy(): Signal<{ heading: string; description: string }> {
    return computed(() => {
      const plural = this.voteLabelPlural;
      const lowerPlural = plural.toLowerCase();
      const seeTheRest = this.tabStatusCounts() ? ' Select All to see the rest.' : '';
      switch (this.redesignTab()) {
        case 'needs-vote':
          return {
            heading: 'No confirmed votes awaiting your ballot',
            description: "We couldn't confirm your response to every open vote in this view. Select Open to inspect those votes.",
          };
        case 'disabled':
          return { heading: 'No drafts', description: `${plural} saved as drafts appear here before they open.` };
        case 'ended':
          return { heading: `No closed ${lowerPlural}`, description: `${plural} appear here after voting closes.` };
        case 'all':
          return { heading: `No ${lowerPlural} yet`, description: `${plural} will appear here.` };
        default:
          return { heading: `No open ${lowerPlural}`, description: `${plural} open for voting appear here.${seeTheRest}` };
      }
    });
  }

  /** The Me lens rows of one redesign tab, with the table's own status and needs-vote predicates. */
  private filterMyVotesForTab(votes: Vote[], tab: VotesListTab, nowMs: number): Vote[] {
    const status = tab === 'needs-vote' ? PollStatus.ACTIVE : tab;
    const rows = status === 'all' ? votes : votes.filter((vote) => (vote.status as string).toLowerCase() === status);
    return tab === 'needs-vote' ? rows.filter((vote) => matchesMyVotesQuickFilter(vote, 'needs-vote', nowMs)) : rows;
  }

  /**
   * Next-step banner state (#6223), redesigned shell only.
   * @description Me lens: hidden until the tab counts are known, then N and M are the Needs your vote and Open counts, from the same
   * rows; never caught up while a filter is active. Project and Foundation lenses: vote managers in scope only; hidden until the summary of the current scope first loads (a same-scope reload keeps the last one), a retry when it failed, otherwise
   * the most urgent manager state, with extended deadlines and votes closed here applied and evaluated on the list's minute clock. Drafts
   * are for writers of the project in scope only, who see the Drafts tab (#7445).
   */
  private initNextStep(): Signal<VoteNextStep | null> {
    return computed(() => {
      if (!this.redesign()) return null;
      if (this.isMeLens()) {
        const counts = this.tabStatusCounts();
        if (!counts) return null;
        const scope = this.myVotesCountScope();
        const nowMs = this.myVotesNowMs();
        const needsVote = this.filterMyVotesForTab(scope, 'needs-vote', nowMs);
        const openVotes = this.filterMyVotesForTab(scope, PollStatus.ACTIVE, nowMs);
        // Filters can hide an open vote that still needs the ballot, so a filtered view never claims the viewer is caught up.
        if (needsVote.length === 0 && this.redesignFiltersActive()) return null;
        return buildVoteMeNextStep({ needsVote, openVotes, openCount: counts.active });
      }
      if (!this.isManagementVotesLens() || !this.managesVotesInScope()) return null;
      if (this.managementSummaryError()) return { kind: VOTE_NEXT_STEP_KIND.SUMMARY_ERROR };
      // A same-scope reload keeps the last summary, so only a scope's first read hides the banner.
      const pending = this.pendingChanges();
      const last = pending.lastSummary;
      const scope = this.managementSummaryScope();
      if (!last || !scope || last.scope !== scope) return null;
      const nowMs = this.listNowMs();
      const step = buildVoteManagerNextStep({
        summary: last.summary,
        nowMs,
        extendedEndTimes: this.extendedEndTimes(),
        closedVoteUids: new Set(pending.closedVotes.keys()),
        unconfirmedClosedDeadlines: [...this.unconfirmedClosedDeadlines(), ...pending.closedDeadlinesSinceSummary],
        includeDrafts: this.writesProjectInScope(),
        openedVoteUids: this.voteService.openedVoteUids(),
        // Naming a vote needs a known Group match, unlike the deadline checks above, where an unknown Group still counts.
        closedHere: [...pending.closedVotes.values()]
          .filter((vote) => this.isInSummaryScope(vote, scope) && matchesVoteGroupFilter(vote, scope.groups))
          .flatMap((vote) => toVoteRecentlyClosedSummary({ ...vote, status: PollStatus.ENDED }, nowMs) ?? []),
      });
      // Until an extend here settles, the summary's next close may be the extended vote's old deadline.
      return step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && pending.extendSettlesAtMs > 0 ? { ...step, nextCloseTime: null } : step;
    });
  }

  /**
   * Asks for the outcomes of the recently closed votes the next-step banner names (#7445), only while it shows them. Browser only.
   * @description Asked once per votes summary read and set of named votes, so a clock tick asks nothing and a held or unavailable
   * outcome is asked again with the next read. A failure leaves the votes named without an outcome.
   */
  private initNextStepOutcomes(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const named = computed(
      () => {
        const step = this.nextStep();
        const uids = step?.kind === VOTE_NEXT_STEP_KIND.RESULTS_READY ? step.votes.slice(0, VOTE_NEXT_STEP_NAMED_RESULTS).map((vote) => vote.uid) : [];
        return { uids, summary: uids.length ? (this.pendingChanges().lastSummary?.summary ?? null) : null };
      },
      { equal: (a, b) => a.summary === b.summary && a.uids.join() === b.uids.join() }
    );
    toObservable(named)
      .pipe(
        switchMap(({ uids }) => {
          const known = this.nextStepOutcomes();
          const missing = uids.filter((uid) => known.get(uid)?.state !== VOTE_LIST_OUTCOME_STATE.FINAL);
          return missing.length ? this.voteService.getVoteOutcomes(missing).pipe(catchError(() => EMPTY)) : EMPTY;
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ outcomes }) =>
        this.nextStepOutcomes.update((previous) => new Map([...previous, ...outcomes.map((entry): [string, VoteListOutcomeEntry] => [entry.uid, entry])]))
      );
  }

  private initUnconfirmedClosedDeadlines(): Signal<readonly string[]> {
    return computed(() => {
      const scope = this.managementStatusCountsScope();
      if (!this.redesign() || !scope) return [];
      const scopeKey = `${scope.lens}:${scope.uid}`;
      // The summary is scoped by Group only, so a Voting Type that excludes a close must not drop its deadline from this check.
      const inSummaryScope = new Set(this.closedVoteUidsForFilters(scopeKey, { ...scope, pollType: null }));
      return (this.closedVotesByManagementScope().get(scopeKey) ?? [])
        .filter((vote) => inSummaryScope.has(vote.uid) && vote.end_time)
        .map((vote) => vote.end_time);
    });
  }

  private initTabStatusCounts(): Signal<VoteStatusCounts | null> {
    return computed(() => {
      if (this.isMeLens()) return this.myVotesStatusCounts();
      if (this.managementStatusCountsLoading() || this.managementStatusCountsError()) return null;
      const counts = this.managementStatusCounts();
      const scope = this.managementStatusCountsScope();
      if (this.redesign() && scope) {
        const closedVoteUids = this.closedVoteUidsForFilters(`${scope.lens}:${scope.uid}`, scope);
        if (closedVoteUids.some((uid) => counts?.indexed_statuses?.[uid] !== PollStatus.ENDED)) return null;
      }
      return counts;
    });
  }

  private initMyVoteStatCards(): Signal<StatCardItem[]> {
    return computed(() => {
      let closingSoon = 0;
      let needsVote = 0;
      let nextDeadline = Infinity;
      let earliestDeadline = Infinity;
      const nowMs = this.myVotesNowMs();
      for (const vote of this.myVotesSummaryScope()) {
        const endMs = Date.parse(vote.end_time);
        if (matchesMyVotesQuickFilter(vote, 'closing-soon', nowMs)) {
          closingSoon++;
          nextDeadline = Math.min(nextDeadline, endMs);
        }
        if (matchesMyVotesQuickFilter(vote, 'needs-vote', nowMs)) {
          needsVote++;
          if (Number.isFinite(endMs)) earliestDeadline = Math.min(earliestDeadline, endMs);
        }
      }
      const unavailable = this.myVotesError();
      const disabled = this.myVotesLoading() || unavailable;
      const selected = this.myVotesQuickFilter();
      return [
        {
          value: unavailable ? '—' : closingSoon,
          label: `Votes Closing in the Next ${MY_VOTES_STATS_WINDOW_DAYS} Days`,
          icon: 'fa-light fa-calendar-clock',
          iconContainerClass: 'bg-blue-100 text-blue-600',
          action: 'closing-soon',
          selected: selected === 'closing-soon',
          disabled,
          subLine: !disabled && Number.isFinite(nextDeadline) ? `Next: ${formatInTimeZone(nextDeadline, this.viewerTimezone, 'MMM d, yyyy')}` : undefined,
        },
        {
          value: unavailable ? '—' : needsVote,
          label: 'Need Your Vote',
          icon: 'fa-light fa-check-to-slot',
          iconContainerClass: 'bg-amber-100 text-amber-600',
          action: 'needs-vote',
          selected: selected === 'needs-vote',
          disabled,
          subLine:
            !disabled && Number.isFinite(earliestDeadline)
              ? `Earliest deadline: ${formatInTimeZone(earliestDeadline, this.viewerTimezone, 'MMM d, yyyy')}`
              : undefined,
        },
      ];
    });
  }

  private initFilteredMyVotes(): Signal<Vote[]> {
    return computed(() => {
      let filtered = this.myVotes();
      const project = this.projectFilter();
      const foundation = this.foundationFilter();

      if (project) {
        filtered = filtered.filter((v) => v.project_uid === project);
      } else if (foundation) {
        filtered = filtered.filter((v) => v.project_uid === foundation || (v.parent_project_uid === foundation && !v.is_foundation));
      }

      return filtered;
    });
  }

  /** Excluded closes cannot stale these counts; retain them for reconciliation when their membership is selected again. */
  private closedVoteUidsForFilters(scopeKey: string, filters: Pick<VoteFilterState, 'search' | 'group' | 'groups' | 'pollType'>): string[] {
    const votes = this.closedVotesByManagementScope().get(scopeKey) ?? [];
    // Overflow means some closes may not be retained; preserve the existing fail-closed behavior.
    if (votes.length > VOTE_STATUS_COUNT_TRACK_MAX) return votes.map((vote) => vote.uid);
    const groups = filters.groups?.length ? filters.groups : [filters.group ?? ''];
    // Upstream token/prefix search is not a substring predicate; search cannot prove exclusion.
    return votes
      .filter(
        (vote) =>
          // Close responses may omit optional membership fields: unknown is not proof of exclusion.
          (!vote.committee_name || matchesVoteGroupFilter(vote, groups)) && (!vote.poll_type || matchesVotePollTypeFilter(vote, filters.pollType))
      )
      .map((vote) => vote.uid);
  }

  /** Forgets tracked closes this scope's count response confirms as ended, so sequential closes never exhaust VOTE_STATUS_COUNT_TRACK_MAX. */
  private retireIndexedClosedVotes(scopeKey: string, counts: VoteStatusCountsResponse): void {
    const statuses = counts.indexed_statuses;
    if (!statuses) return;
    this.closedVotesByManagementScope.update((scopes) => {
      const votes = scopes.get(scopeKey);
      if (!votes?.some((vote) => statuses[vote.uid] === PollStatus.ENDED)) return scopes;
      const remaining = votes.filter((vote) => statuses[vote.uid] !== PollStatus.ENDED);
      const next = new Map(scopes);
      if (remaining.length) next.set(scopeKey, remaining);
      else next.delete(scopeKey);
      return next;
    });
  }
}
