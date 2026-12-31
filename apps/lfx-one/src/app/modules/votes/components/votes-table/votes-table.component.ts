// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { DOCUMENT, formatDate, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  PLATFORM_ID,
  signal,
  Signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardTabsBarComponent } from '@components/card-tabs-bar/card-tabs-bar.component';
import { CardComponent } from '@components/card/card.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { ExtendVoteDeadlineDialogComponent } from '@components/extend-vote-deadline-dialog/extend-vote-deadline-dialog.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MenuComponent } from '@components/menu/menu.component';
import { SelectComponent } from '@components/select/select.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { PollStatus, VOTE_LABEL, VoteResponseStatus } from '@lfx-one/shared';
import {
  MY_VOTES_RESPONSE_TAB,
  VOTE_CANCEL_CONFIRMATION,
  VOTE_CLOSE_CONFIRMATION,
  VOTE_DELETE_ENDED,
  VOTE_DELETE_ENDED_MESSAGE,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_LIST_OUTCOMES_BATCH_CONCURRENCY,
  VOTE_LIST_OUTCOMES_MAX,
  VOTE_LIST_ROW_ACTION,
  VOTE_LIST_ROWS_PER_PAGE_OPTIONS,
  VOTE_POLL_TYPE_FILTER_OPTIONS,
  VOTE_SORT_DEFAULT_BY_TAB,
  VOTE_SORT_OPTIONS,
} from '@lfx-one/shared/constants';
import { PollType, VoteRowParticipationState, VoteSort } from '@lfx-one/shared/enums';
import {
  FilterPillOption,
  GroupLinkState,
  GroupsIOMailingList,
  MyVotesQuickFilter,
  Vote,
  VoteFilterState,
  VoteListFooter,
  VoteListOutcomeEntry,
  VoteListOutcomesResponse,
  VoteListRowView,
  VoteListSection,
  VoteMailingListReminderDialogData,
  VotesListTab,
  VoteSortMenuRow,
  VoteStatusCounts,
  VotesTableChrome,
  VoteTableRow,
} from '@lfx-one/shared/interfaces';
import {
  buildMailtoHref,
  buildVoteMailingListReminder,
  sortVotesBySort,
  computeVoteRowParticipation,
  escapeHtml,
  formatVoteListDeadlineDate,
  getEntityCommands,
  getMailingListEmail,
  getTimezoneAbbreviation,
  getUserTimezone,
  getVoteDeadlineLabel,
  getVoteEndedEarlyDetailTooltip,
  getVoteListDeadlineMs,
  getVoteListRowAction,
  getVoteListRowMiddle,
  getVoteListRowOutcome,
  getVoteListRowRemindCount,
  groupVotesForList,
  isMailtoSafeEmail,
  isMyVotesResponseTab,
  isVoteAwaitingMyBallot,
  isVoteNew,
  parseVoteClosureTime,
  matchesMyVotesQuickFilter,
  matchesMyVotesResponseTab,
  matchesVoteGroupFilter,
  matchesVotePollTypeFilter,
  normalizePollStatus,
  toAbsoluteUrl,
  votePermalinkPath,
  votePresenterPath,
} from '@lfx-one/shared/utils';
import { DueDateLabelColorPipe } from '@pipes/due-date-label-color.pipe';
import { DueDateLabelPipe } from '@pipes/due-date-label.pipe';
import { LongTimezonePipe } from '@pipes/long-timezone.pipe';
import { PollStatusLabelPipe } from '@pipes/poll-status-label.pipe';
import { PollStatusSeverityPipe } from '@pipes/poll-status-severity.pipe';
import { VoteDeadlinePipe } from '@pipes/vote-deadline.pipe';
import { ClipboardShareService } from '@services/clipboard-share.service';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteSummarySendService } from '@services/vote-summary-send.service';
import { VoteService } from '@services/vote.service';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { ConfirmationService, MenuItem, MessageService, type ToastMessageOptions } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, EMPTY, finalize, map, merge, Observable, startWith, switchMap, take } from 'rxjs';

import { VoteListRowComponent } from '../vote-list-row/vote-list-row.component';
import { VoteMailingListReminderDialogComponent } from '../vote-mailing-list-reminder-dialog/vote-mailing-list-reminder-dialog.component';
import { VoteReminderDialogComponent } from '../vote-reminder-dialog/vote-reminder-dialog.component';
import { VoteSummaryDialogComponent } from '../vote-summary-dialog/vote-summary-dialog.component';

@Component({
  selector: 'lfx-votes-table',
  imports: [
    CardComponent,
    CardTabsBarComponent,
    TableComponent,
    TagComponent,
    ButtonComponent,
    ReactiveFormsModule,
    InputTextComponent,
    MenuComponent,
    SelectComponent,
    PollStatusLabelPipe,
    PollStatusSeverityPipe,
    DueDateLabelPipe,
    DueDateLabelColorPipe,
    LongTimezonePipe,
    VoteDeadlinePipe,
    TooltipModule,
    ConfirmDialogModule,
    EmptyStateComponent,
    NgTemplateOutlet,
    UiSpinnerComponent,
    UiPaginationComponent,
    VoteListRowComponent,
    RouterLink,
  ],
  // ExtendVoteDeadlineDialogComponent is deliberately not here — it's opened dynamically via DialogService.
  providers: [ConfirmationService, DialogService],
  templateUrl: './votes-table.component.html',
})
export class VotesTableComponent {
  // === Injections ===
  private readonly router = inject(Router);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly voteService = inject(VoteService);
  private readonly userService = inject(UserService);
  private readonly summarySendService = inject(VoteSummarySendService);
  private readonly clipboardShare = inject(ClipboardShareService);
  private readonly dialogService = inject(DialogService);
  private readonly mailingListService = inject(MailingListService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  /** Announces a summary send starting and settling; the row indicator's spinner is aria-hidden so this is the only channel. */
  private readonly liveAnnouncer = inject(LiveAnnouncer);

  // === Constants ===
  protected readonly voteLabel = VOTE_LABEL;
  protected readonly PollStatus = PollStatus;
  protected readonly VoteResponseStatus = VoteResponseStatus;
  protected readonly VoteRowParticipationState = VoteRowParticipationState;
  /** `rows` chrome (#7201): the persona action kinds the `#listRowActions` template switches on. */
  protected readonly rowAction = VOTE_LIST_ROW_ACTION;
  // Every recognized method, not only those offered for new votes (#6361).
  protected readonly pollTypeOptions = VOTE_POLL_TYPE_FILTER_OPTIONS;

  // === Inputs ===
  public readonly votes = input.required<Vote[]>();
  public readonly hasPMOAccess = input<boolean>(false);
  public readonly loading = input<boolean>(false);
  // Partial personal feeds must not present missing rows as confirmed empty results.
  public readonly resultsComplete = input<boolean>(true);
  public readonly totalRecords = input<number>(0);
  public readonly paginationLoading = input<boolean>(false);
  public readonly rowsPerPage = input<number>(10);
  public readonly first = input<number>(0);
  public readonly lazy = input<boolean>(false);
  /** Server cutoff for page-local Recently closed overlays; absent on locally sorted feeds. */
  public readonly sortNowMs = input<number | null>(null);
  /** Host-selected order, including a server compatibility fallback; local-only tables use tab defaults. */
  public readonly sortSelection = input<VoteSort>();
  public readonly serverFiltersActive = input<boolean>(false);
  public readonly groupOptions = input<{ label: string; value: string | null }[]>([{ label: 'All Groups', value: null }]);
  public readonly foundationOptions = input<{ label: string; value: string | null }[]>([]);
  public readonly projectOptions = input<{ label: string; value: string | null }[]>([]);
  public readonly showFoundationFilter = input<boolean>(false);
  public readonly showProjectFilter = input<boolean>(false);
  // Draft tab is only meaningful in management contexts (project/committee lens); hide it in the Me lens.
  public readonly showDraftTab = input<boolean>(true);
  // Voted / Not Voted personal-response tabs after Ended (#6940). Only the Me lens opts in; its feed carries each row's response_status.
  public readonly showResponseTabs = input<boolean>(false);
  // Management contexts (project/foundation lens, committee tab) show "N of M responded" progress; the Me lens shows the user's voting status.
  public readonly showParticipationProgress = input<boolean>(false);
  // Merged UNDER each row's own derived params — the committee tab passes its committee_uid here so a
  // row missing the field still admits committee writers; per-row values always win (dashboard spans projects).
  public readonly editQueryParamsFallback = input<Record<string, string>>({});
  // Group links carry state so the group page returns to this list instead of Groups, and restores the Me lens when that is where the user was.
  public readonly isMeLens = input<boolean>(false);
  /** Opt-in: show ⋮ → Cancel vote to the vote's writers. Project/foundation lens Votes page and group Votes tab only; never the Me lens (#5968). */
  public readonly canCancelVotes = input<boolean>(false);
  public readonly quickFilter = input<MyVotesQuickFilter | null>(null);
  public readonly quickFilterNowMs = input<number>(0);
  public readonly scopeActive = input<boolean>(false);
  // Opt-in status-tab counts (#3687): when on, a tab shows a count badge only when the count is 1 or more.
  // A null `statusCounts` (loading or failed) and a confirmed zero both render the plain tab (#3936).
  public readonly showStatusCounts = input<boolean>(false);
  public readonly statusCounts = input<VoteStatusCounts | null>(null);
  /** `rows` (#6219 redesign) renders only the rows: the host renders the tabs, toolbar, loading and empty states. Committees and the existing page keep `full`. */
  public readonly chrome = input<VotesTableChrome>('full');
  /** In `rows` chrome, the filters the host owns (search, groups, Voting Type, sort); they replace the table's own form. */
  public readonly externalFilters = input<VoteFilterState | null>(null);
  /** In `rows` chrome, the host's redesign tab (#7101), which decides how the rows group; `statusTab` can't tell Needs your vote from Open. */
  public readonly listTab = input<VotesListTab | null>(null);
  /** In `rows` chrome, the host's ticking clock (#7101), so groups and deadline labels move on without a reload. */
  public readonly listNowMs = input<number | null>(null);

  // === Outputs ===
  public readonly viewVote = output<string>();
  public readonly viewResults = output<string>();
  public readonly refresh = output<void>();
  public readonly pageChange = output<{ first: number; rows: number }>();
  public readonly filtersChange = output<VoteFilterState>();
  public readonly foundationFilterChange = output<string | null>();
  public readonly projectFilterChange = output<string | null>();
  public readonly statusTabSelected = output<string>();
  /** Delivers user intent before the signal-to-observable filter subscription runs. */
  public readonly sortSelected = output<VoteSort>();
  public readonly filtersReset = output<void>();
  /**
   * Fires immediately with the confirmed vote once extendVote() succeeds (GH-3823 review, @greptile-apps) —
   * refresh.emit()'s search-index refetch can echo back a not-yet-reindexed (stale) deadline, which would
   * otherwise leave the row showing the pre-extension deadline. A host feeding this table's votes should apply
   * this override until its own votes/refresh source catches up.
   */
  public readonly voteExtended = output<Vote>();
  /** Fires with the confirmed vote once a row-menu Close succeeds, so the host can refresh its status counters. */
  public readonly voteClosed = output<Vote>();

  // === Forms ===
  public searchForm = new FormGroup({
    search: new FormControl<string>(''),
    group: new FormControl<string | null>(null),
    pollType: new FormControl<PollType | null>(null),
    foundationFilter: new FormControl<string | null>(null),
    projectFilter: new FormControl<string | null>(null),
  });

  public readonly statusTab = model<string>('all');

  // === Writable Signals ===
  /** Selected list order (#6568). Resets to the tab's default whenever `statusTab` changes, including a host write. */
  protected readonly sort = linkedSignal({
    source: () => ({ tab: this.statusTab(), selection: this.sortSelection() }),
    computation: ({ tab, selection }, previous): VoteSort => {
      const tabDefault = VOTE_SORT_DEFAULT_BY_TAB[tab] ?? VoteSort.CLOSING_SOONEST;
      // A tab click must not inherit the previous tab's host selection before filtersChange emits.
      if (previous && tab !== previous.source.tab) return tabDefault;
      return selection ?? tabDefault;
    },
  });
  protected readonly sortMenuOpen = signal(false);
  protected readonly isDeleting = signal(false);
  // Retain a focused bell until focus can move to View, rather than removing it mid-tab sequence.
  protected readonly focusedReminder = signal<{ uid: string; count: number; button: HTMLElement; group: HTMLElement } | null>(null);
  /** Items for the shared row "More" (⋮) menu, rebuilt for the clicked row before it opens. */
  protected readonly rowActionMenuItems = signal<MenuItem[]>([]);
  protected readonly rowActionMenuVoteUid = signal<string | null>(null);
  protected readonly rowActionMenuOpen = signal(false);
  private readonly filterState = signal<VoteFilterState>({ search: '', status: null, group: null, pollType: null });
  private readonly isResolvingMailingList = signal(false);
  /** Session-owned sends drive row progress, including when a manager returns after navigation (#4830, #4831). */
  protected readonly sendingSummaryUids = computed<ReadonlySet<string>>(
    () =>
      new Set(
        this.votes()
          .filter((vote) => this.summarySendService.getAttempt(vote.uid)?.status === 'sending')
          .map((vote) => vote.uid)
      )
  );
  /** Messages not yet written by LiveAnnouncer; a burst must retain every vote's lifecycle update. */
  private pendingSummaryAnnouncements: readonly string[] = [];
  /**
   * Overlays a just-closed vote onto its row as `ended`, for the same reason as `extendedDeadlines`: the index refetch can
   * still report `active`. Evicted once the incoming `votes()` row reports a non-active status.
   */
  private readonly closingUids = signal<Set<string>>(new Set());
  /** Service-owned pending IDs survive destroying and recreating this table (#5968). */
  private readonly cancellingUids = this.voteService.cancellingVoteUids;
  private readonly closedVotes = signal<Map<string, Pick<Vote, 'status' | 'early_end_time'>>>(new Map());
  /**
   * Overlays a just-extended deadline onto its row (GH-3661) — `extendVote()`'s success response lands
   * here immediately rather than waiting on `refresh.emit()`'s possibly-stale search-index refetch.
   * Self-healing: an effect below evicts an entry once the incoming `votes()` row shows the same value.
   */
  private readonly extendedDeadlines = signal<Map<string, Pick<Vote, 'end_time' | 'end_time_timezone'>>>(new Map());
  /**
   * `rows` chrome (#6221): closed votes' list outcomes by uid, loaded in the browser for the rendered ended rows. `final` entries are kept for
   * the table's lifetime; `held` and `unavailable` ones are asked for again whenever the rendered set of ended rows changes.
   */
  private readonly outcomesByUid = signal<ReadonlyMap<string, VoteListOutcomeEntry>>(new Map());

  // === Computed Signals ===
  protected readonly rowsChrome: Signal<boolean> = computed(() => this.chrome() === 'rows');
  /** The filters the rows follow: the host's in `rows` chrome, else the table's own form. */
  private readonly effectiveFilters: Signal<VoteFilterState> = computed(() => (this.rowsChrome() ? this.externalFilters() : null) ?? this.filterState());
  /** The order the rows follow: the host's sort in `rows` chrome, else the table's Sort menu. */
  private readonly effectiveSort: Signal<VoteSort> = computed(() => (this.rowsChrome() ? this.externalFilters()?.sort : undefined) ?? this.sort());
  protected readonly sortLabel: Signal<string> = computed(() => this.sortOptionLabel(this.sort()));
  protected readonly sortMenuItems: Signal<(MenuItem & VoteSortMenuRow)[]> = this.initSortMenuItems();
  protected readonly statusTabOptions: Signal<FilterPillOption[]> = this.initStatusTabOptions();
  protected readonly displayedVotes: Signal<VoteTableRow[]> = this.initDisplayedVotes();
  protected readonly groupLinkState: Signal<GroupLinkState> = this.initGroupLinkState();
  /** `rows` chrome (#7101): the displayed rows as grouped sections, or one unlabeled section for a flat list. */
  protected readonly listSections: Signal<VoteListSection<VoteTableRow>[]> = this.initListSections();
  protected readonly listFooter: Signal<VoteListFooter> = this.initListFooter();
  /** Zero-based page of a server-paged `rows` chrome list. */
  protected readonly listPage: Signal<number> = computed(() => (this.rowsPerPage() > 0 ? Math.floor(this.first() / this.rowsPerPage()) : 0));
  /** The `rows` chrome pager shows (more than one server page), and its own "Showing x to y of M" line replaces the footer count. */
  protected readonly listPaged: Signal<boolean> = computed(() => this.lazy() && this.rowsPerPage() > 0 && this.totalRecords() > this.rowsPerPage());
  // Phone layout (cards) below the sm breakpoint; false through the first render so it matches the SSR table, then swaps.
  protected readonly isMobile: Signal<boolean> = injectIsMobileViewport();
  // 44px is an exact [44px]: the 14px html root makes min-h-11 render ~38px (drawer-pattern.md § Phone sheet and touch targets).
  protected readonly actionButtonClass: Signal<string> = computed(() =>
    this.isMobile() ? 'whitespace-nowrap min-w-[44px] min-h-[44px]' : 'whitespace-nowrap'
  );
  protected readonly moreButtonClass: Signal<string> = computed(() => (this.isMobile() ? 'min-w-[44px] min-h-[44px]' : ''));
  protected readonly isFiltered = computed(() => {
    if (this.lazy()) return this.serverFiltersActive();
    const f = this.effectiveFilters();
    return this.statusTab() !== 'all' || !!f.search.trim() || !!f.group || !!f.groups?.length || !!f.pollType || !!this.quickFilter() || this.scopeActive();
  });
  // Filters beyond the status tab. When any applies, an empty result can't claim the status itself has no votes.
  protected readonly hasAdditionalFilters = computed(() => {
    const f = this.effectiveFilters();
    return !!f.search || !!f.group || !!f.groups?.length || !!f.pollType || !!this.quickFilter() || this.scopeActive();
  });
  protected readonly emptyStateCopy: Signal<{ title: string; subtitle: string }> = this.initEmptyStateCopy();

  protected readonly rppOptions = computed<number[] | undefined>(() => {
    const count = this.lazy() ? this.totalRecords() : this.displayedVotes().length;
    return count > 10 ? VOTE_LIST_ROWS_PER_PAGE_OPTIONS : undefined;
  });

  // Resolved once per browser session — SSR has no `Intl` zone to resolve, so
  // deadline text falls back to UTC there and is replaced on client hydration.
  protected readonly viewerTimezone: string = isPlatformBrowser(this.platformId) ? getUserTimezone() : 'UTC';

  // === Constructor ===
  public constructor() {
    this.initFormSubscriptions();
    afterRenderEffect({ write: () => this.moveFocusFromUnavailableReminder() });
    let previousSending: ReadonlySet<string> = new Set();
    toObservable(this.sendingSummaryUids)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sending) => {
        for (const vote of this.votes()) {
          if (sending.has(vote.uid) && !previousSending.has(vote.uid)) {
            this.announceSummaryState(`Sending the summary for "${vote.name}"…`);
          } else if (previousSending.has(vote.uid) && !sending.has(vote.uid) && this.summarySendService.getAttempt(vote.uid)) {
            this.announceSummaryState(`The summary send for "${vote.name}" has finished. Open Send summary to review the result.`);
          }
        }
        const menuUid = this.rowActionMenuVoteUid();
        if (menuUid && sending.has(menuUid) !== previousSending.has(menuUid)) {
          this.rowActionMenuItems.update((items) =>
            items.map((item) => (item.id === `send-summary-${menuUid}` ? { ...item, ...this.summarySendMenuState(sending.has(menuUid)) } : item))
          );
        }
        previousSending = sending;
      });
    effect(() => {
      if (!this.showDraftTab() && this.statusTab() === PollStatus.DISABLED) {
        untracked(() => this.statusTab.set('all'));
      }
    });
    const hiddenResponseTabSelected = computed(() => !this.showResponseTabs() && isMyVotesResponseTab(this.statusTab()));
    toObservable(hiddenResponseTabSelected)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((hidden) => {
        if (hidden) this.statusTab.set('all');
      });
    // toObservable().subscribe() rather than effect() — effect() side-effect writes are disallowed in this
    // codebase (per @cursor), matching the drawer's initVote() fix.
    toObservable(this.votes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((votes) => {
        this.evictClosedOverrides(votes);
        const overrides = this.extendedDeadlines();
        if (overrides.size === 0) return;
        const next = new Map(overrides);
        let changed = false;
        for (const vote of votes) {
          const override = next.get(vote.uid);
          // A later extension landing before this one's refresh must also evict the override — comparing
          // timestamps (>=) rather than exact string equality (per @greptile-apps, @copilot-pull-request-reviewer).
          if (override && new Date(vote.end_time).getTime() >= new Date(override.end_time).getTime()) {
            next.delete(vote.uid);
            changed = true;
          }
        }
        if (changed) {
          this.extendedDeadlines.set(next);
        }
      });
    // Only personal/client scope owns these options. Do not clear controls during a feed refresh.
    const availableGroups = computed(() => (this.lazy() || this.loading() ? null : this.groupOptions()));
    toObservable(availableGroups)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((options) => {
        if (!options) return;
        const group = this.searchForm.controls.group.value;
        if (group && !options.some((option) => option.value === group)) {
          this.searchForm.controls.group.setValue(null);
        }
      });
    this.initListOutcomes();
  }

  // === Public Methods ===
  /**
   * Opens the reminder dialog for an active vote's eligible non-voters (#3769).
   * @description Public for the votes dashboard's next-step banner (#6223), the second caller, which names a vote that may not be on this page.
   */
  public openReminderDialog(vote: Pick<Vote, 'uid'>): void {
    this.dialogService.open(VoteReminderDialogComponent, {
      header: 'Send vote reminder',
      width: 'min(960px, 96vw)',
      modal: true,
      closable: true,
      draggable: false,
      data: { vote },
    });
  }

  /**
   * Opens the extend dialog and, on success, applies the new deadline to the row and emits `voteExtended`.
   * @description Public for the votes dashboard's next-step banner (#6223), the second caller, so the row overlay and toasts stay here.
   */
  public onExtendDeadline(vote: Pick<Vote, 'uid' | 'name' | 'end_time' | 'end_time_timezone'>): void {
    const ref = this.dialogService.open(ExtendVoteDeadlineDialogComponent, {
      header: 'Extend Deadline',
      width: '480px',
      modal: true,
      data: {
        voteName: vote.name,
        currentEndTime: vote.end_time,
        currentEndTimeTimezone: vote.end_time_timezone,
      },
    });

    ref?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      if (!result) return;

      this.voteService
        .extendVote(vote.uid, result)
        .pipe(take(1))
        .subscribe({
          next: (updatedVote) => {
            this.extendedDeadlines.update((map) =>
              new Map(map).set(vote.uid, { end_time: updatedVote.end_time, end_time_timezone: updatedVote.end_time_timezone })
            );
            this.voteExtended.emit(updatedVote);
            this.messageService.add({
              severity: 'success',
              summary: 'Success',
              detail: `${this.voteLabel.singular} deadline extended successfully`,
            });
            // No refresh.emit() here (per @cursor, GH-3823 review) — extendedDeadlines already applies the
            // new deadline to this row locally, and voteExtended() already tells the host. A full refresh
            // would force a lazy host's dashboard back to page 1, which is an unnecessary and disruptive
            // reload for a change the table has already reflected.
          },
          error: (error) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: `Failed to extend ${this.voteLabel.singular.toLowerCase()} deadline: ${error.message || 'Unknown error'}`,
            });
          },
        });
    });
  }

  // === Protected Methods ===
  protected onViewVote(voteId: string): void {
    this.viewVote.emit(voteId);
  }

  protected onViewResults(voteId: string): void {
    this.viewResults.emit(voteId);
  }

  protected onStatusTabChange(tab: string): void {
    this.statusTabSelected.emit(tab);
    this.statusTab.set(tab);
  }

  protected onSortSelect(value: VoteSort): void {
    this.sort.set(value);
    this.sortSelected.emit(value);
    // The menu closes on select, so the trigger's updated label alone may never be read out.
    void this.liveAnnouncer.announce(`Votes sorted by ${this.sortOptionLabel(value)}`, 'polite');
  }

  protected onFoundationFilterChange(value: string | null): void {
    this.foundationFilterChange.emit(value);
    this.searchForm.get('projectFilter')?.setValue(null, { emitEvent: false });
    this.projectFilterChange.emit(null);
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    this.pageChange.emit({ first: event.first, rows: event.rows });
  }

  /** `rows` chrome pager: the same page event the table's own paginator emits. */
  protected onListPageChange(page: number, pager: UiPaginationComponent): void {
    if (this.loading() || this.paginationLoading()) {
      pager.page.set(this.listPage());
      return;
    }
    this.pageChange.emit({ first: page * this.rowsPerPage(), rows: this.rowsPerPage() });
  }

  protected onRowSelect(event: { data: VoteTableRow }): void {
    const vote = event.data;
    if (vote.status === PollStatus.ENDED) {
      this.viewResults.emit(vote.uid);
    } else {
      this.viewVote.emit(vote.uid);
    }
  }

  /**
   * `rows` chrome (#7201): a click on a row outside its controls opens it like a table row click, an ended vote on its results.
   * Normalizes the status like the row's Results button (`getVoteListRowAction`), so a mixed-case `Ended` opens the same tab from both.
   */
  protected openListRow(row: VoteTableRow): void {
    if (normalizePollStatus(row.status) === PollStatus.ENDED) {
      this.viewResults.emit(row.uid);
    } else {
      this.viewVote.emit(row.uid);
    }
  }

  /** Opens the row "More" menu without selecting the row, which would open a drawer. */
  protected toggleRowActionMenu(event: Event, vote: VoteTableRow, menu: MenuComponent): void {
    event.stopPropagation();
    this.rowActionMenuVoteUid.set(vote.uid);
    const items: MenuItem[] = [{ label: 'Copy link', icon: 'fa-light fa-link', command: () => this.copyVoteLink(vote.uid) }];
    // Managers only, and only while the vote is open — upstream rejects reminders/extension for any
    // other status. Gated on the vote's own writer flag, not project-level hasPMOAccess() — a
    // committee writer without project write access can still extend their own vote's deadline
    // (per @copilot-pull-request-reviewer).
    // Present: chrome-less presenter in a new tab (#4140). Open votes show the live count, ended votes land on the result state.
    if (vote.writer === true && (vote.status === PollStatus.ACTIVE || vote.status === PollStatus.ENDED)) {
      items.push({ label: 'Present', icon: 'fa-light fa-presentation-screen', command: () => this.openPresenter(vote.uid) });
    }
    if (vote.writer === true && vote.status === PollStatus.ACTIVE) {
      items.push({ label: 'Extend', icon: 'fa-light fa-calendar', command: () => this.onExtendDeadline(vote) });
      items.push({
        label: 'Send reminder',
        icon: 'fa-light fa-envelope',
        tooltipOptions: { tooltipLabel: 'Opens a dialog to send reminders to eligible voters who have not voted yet', tooltipPosition: 'left' },
        command: () => this.openReminderDialog(vote),
      });
      items.push({
        label: 'Send reminder to mailing list',
        icon: 'fa-light fa-envelopes-bulk',
        tooltipOptions: { tooltipLabel: 'Opens your mail app to send a reminder email to the mailing list', tooltipPosition: 'left' },
        command: () => this.sendMailingListReminder(vote),
      });
      items.push({ label: 'Close vote', icon: 'fa-light fa-lock', command: () => this.onCloseVote(vote) });
      // Cancel deletes the open vote and every response (#5968); only hosts that opt in offer it, never the Me lens.
      if (this.canCancelVotes()) {
        items.push({
          label: 'Cancel vote',
          icon: 'fa-light fa-trash',
          styleClass: 'text-red-500',
          disabled: this.cancellingUids().has(vote.uid),
          command: () => this.onCancelVote(vote),
        });
      }
    }
    // Summary can only be sent once the vote has closed (#3662) — upstream rejects it otherwise.
    if (vote.writer === true && vote.status === PollStatus.ENDED) {
      // A pending send can be reopened for inspection; the session service prevents a duplicate request (#4830, #4831).
      items.push({
        id: `send-summary-${vote.uid}`,
        ...this.summarySendMenuState(this.sendingSummaryUids().has(vote.uid)),
        tooltipOptions: { tooltipLabel: 'Review recipients and send the results summary', tooltipPosition: 'left' },
        command: () => this.onSendSummary(vote),
      });
    }
    if (this.hasPMOAccess()) {
      items.push({ label: 'Clone', icon: 'fa-light fa-copy', command: () => this.cloneVote(vote) });
    }
    this.rowActionMenuItems.set(items);
    menu.toggle(event);
  }

  /** Opens the presenter view in a new tab; browser-only (menu commands only run from a click). */
  protected openPresenter(voteUid: string): void {
    this.document.defaultView?.open(votePresenterPath(voteUid), '_blank', 'noopener,noreferrer');
  }

  protected onReminderBellFocus(event: FocusEvent, uid: string, count: number, group: HTMLElement): void {
    if (!isPlatformBrowser(this.platformId) || !(event.target instanceof HTMLElement)) return;
    this.focusedReminder.set({ uid, count, button: event.target, group });
  }

  /** The bell can still be visible between a vote's deadline and the next list clock tick. */
  protected onReminderBellClick(vote: VoteTableRow): void {
    const deadline = Date.parse(vote.end_time);
    if (!Number.isFinite(deadline) || deadline <= Date.now()) {
      this.messageService.add({ severity: 'warn', summary: 'Reminders unavailable', detail: 'The vote deadline has passed.' });
      return;
    }
    this.openReminderDialog(vote);
  }

  /**
   * Opens a `mailto:` reminder draft to the vote's committee mailing list in the manager's own mail app (#3658),
   * asking which list only when the committee has several. Nothing is sent from LFX.
   */
  protected sendMailingListReminder(vote: VoteTableRow): void {
    if (this.isResolvingMailingList()) return;

    // Committee-tab rows may omit the indexed uid; use the context already resolved for that row.
    const committeeUid = vote.committee_uid || vote.editQueryParams['committee_uid'];
    if (!committeeUid) {
      this.showNoMailingListToast();
      return;
    }

    this.isResolvingMailingList.set(true);
    this.mailingListService
      .getMailingListsByCommittee(committeeUid)
      .pipe(
        take(1),
        // Unsafe addresses never reach a mailto: link — a crafted group_name/domain could add recipients or headers.
        map((lists) => (lists ?? []).filter((list) => isMailtoSafeEmail(getMailingListEmail(list)))),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isResolvingMailingList.set(false))
      )
      .subscribe({
        next: (lists) => {
          if (lists.length === 0) {
            this.showNoMailingListToast();
          } else if (lists.length === 1) {
            this.openMailingListReminderDraft(vote, lists[0]);
          } else {
            this.openMailingListPicker(vote, lists);
          }
        },
        error: () =>
          this.messageService.add({
            severity: 'error',
            summary: "Couldn't load mailing lists",
            detail: "Couldn't load this group's mailing lists. Please try again.",
          }),
      });
  }

  protected resetFilters(): void {
    this.searchForm.reset({ search: '', group: null, pollType: null, foundationFilter: null, projectFilter: null });
    this.statusTab.set('all');
    // Explicit: the linked signal does not recompute when the tab was already All.
    this.sort.set(VOTE_SORT_DEFAULT_BY_TAB['all']);
    this.foundationFilterChange.emit(null);
    this.projectFilterChange.emit(null);
    this.filtersReset.emit();
  }

  protected onDeleteVote(vote: Vote): void {
    this.confirmationService.confirm({
      message: `Are you sure you want to delete the ${this.voteLabel.singular.toLowerCase()} "${vote.name}"? This action cannot be undone.`,
      header: `Delete ${this.voteLabel.singular}`,
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => {
        this.isDeleting.set(true);
        this.voteService
          .deleteVote(vote.uid)
          .pipe(take(1))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: 'Success',
                detail: `${this.voteLabel.singular} deleted successfully`,
              });
              this.isDeleting.set(false);
              this.refresh.emit();
            },
            error: (error) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: `Failed to delete ${this.voteLabel.singular.toLowerCase()}: ${error.message || 'Unknown error'}`,
              });
              this.isDeleting.set(false);
            },
          });
      },
    });
  }

  /** Opens the summary dialog to review recipients, send the close summary and see each voter's outcome (#3662, #4830). On demand only — never scheduled. */
  protected onSendSummary(vote: VoteTableRow): void {
    this.dialogService.open(VoteSummaryDialogComponent, {
      header: 'Send summary',
      width: 'min(960px, 96vw)',
      modal: true,
      closable: true,
      draggable: false,
      data: { vote },
    });
  }

  /** Close from the row menu: asks first, and an accept for a row that has left the list is ignored. */
  protected onCloseVote(vote: Vote): void {
    const uid = vote.uid;
    this.confirmationService.confirm({
      ...VOTE_CLOSE_CONFIRMATION,
      accept: () => {
        // Still listed, still open, and not already being closed: a second accept would only earn an upstream rejection.
        // Normalized, since the redesigned rows offer Close on a mixed-case `Active` status (#7201).
        const row = this.displayedVotes().find((r) => r.uid === uid);
        if (normalizePollStatus(row?.status) !== PollStatus.ACTIVE || this.closingUids().has(uid)) return;
        this.endVote(uid);
      },
    });
  }

  /** Cancel from the row menu (#5968): asks first, explains confirmed ended state, and ignores unknown rows that have left the list. */
  protected onCancelVote(vote: Vote): void {
    const uid = vote.uid;
    this.confirmationService.confirm({
      ...VOTE_CANCEL_CONFIRMATION,
      // The dialog renders message as HTML, so the name is escaped to show exactly as typed.
      message: `Cancel the vote "${escapeHtml(vote.name)}"? The vote and all responses will be permanently deleted, and invited voters will be notified that it was cancelled. This can't be undone.`,
      accept: () => {
        // Duplicate in-flight accepts stay silent, even if the row has since ended.
        if (this.cancellingUids().has(uid)) return;
        // Status filters can hide a newly ended row; inspect current input and the confirmed Close overlay first.
        const current = this.votes().find((r) => r.uid === uid);
        const status = normalizePollStatus(this.closedVotes().get(uid)?.status ?? current?.status);
        if (status === PollStatus.ENDED) {
          this.voteService.markVoteEnded(uid);
          this.messageService.add({ severity: 'warn', summary: 'Vote already ended', detail: VOTE_DELETE_ENDED_MESSAGE, life: 8000 });
          this.refresh.emit();
          return;
        }
        const row = this.displayedVotes().find((r) => r.uid === uid);
        if (normalizePollStatus(row?.status) !== PollStatus.ACTIVE) return;
        this.cancelVote(uid);
      },
    });
  }

  // === Private Initializers ===
  private initGroupLinkState(): Signal<GroupLinkState> {
    return computed(() => ({ backLabel: VOTE_LABEL.plural, backPath: '/votes', fromMeLens: this.isMeLens() }));
  }

  private initStatusTabOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      const base: FilterPillOption[] = [
        { id: 'all', label: 'All' },
        { id: PollStatus.ACTIVE, label: 'Active' },
      ];
      if (this.showDraftTab()) {
        base.push({ id: PollStatus.DISABLED, label: 'Draft' });
      }
      base.push({ id: PollStatus.ENDED, label: 'Ended' });
      if (this.showResponseTabs()) {
        base.push({ id: MY_VOTES_RESPONSE_TAB.VOTED, label: 'Voted' }, { id: MY_VOTES_RESPONSE_TAB.NOT_VOTED, label: 'Not Voted' });
      }
      if (!this.showStatusCounts()) return base;

      const counts = this.statusCounts();
      if (!counts) return base;
      return base.map((option) => {
        // Response counts are optional (Me lens only), so an absent count renders the plain tab like a zero.
        const count = counts[option.id as keyof VoteStatusCounts] ?? 0;
        if (count > 0) {
          const noun = count === 1 ? 'vote' : 'votes';
          return { ...option, count, ariaLabel: `${option.label}, ${count} ${noun}` };
        }
        return option;
      });
    });
  }

  private initSortMenuItems(): Signal<(MenuItem & VoteSortMenuRow)[]> {
    return computed(() => {
      const current = this.sort();
      return VOTE_SORT_OPTIONS.map((option) => {
        const selected = option.value === current;
        return {
          // PrimeNG renders `label` as the item's aria-label, so it carries the selected state for screen readers.
          label: selected ? `${option.label}, selected` : option.label,
          optionLabel: option.label,
          testId: `votes-sort-option-${option.value}`,
          selected,
          command: () => this.onSortSelect(option.value),
        };
      });
    });
  }

  private initFormSubscriptions(): void {
    combineLatest([
      this.searchForm.valueChanges.pipe(
        startWith(this.searchForm.value),
        debounceTime(300),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b))
      ),
      // One snapshot of tab and sort: a tab change also resets the sort, and two separate streams would emit the new tab with the old sort first.
      toObservable(computed(() => ({ statusTab: this.statusTab(), sort: this.sort() }))),
    ])
      .pipe(
        // Trim the effective search (the control keeps the typed text) so whitespace-only input neither hides rows nor counts as a filter.
        map(
          ([formValue, { statusTab, sort }]): VoteFilterState => ({
            search: (formValue.search ?? '').trim(),
            // Response tabs are not lifecycle statuses (#6940), so they never reach a status filter.
            status: statusTab === 'all' || isMyVotesResponseTab(statusTab) ? null : (statusTab as PollStatus),
            group: formValue.group ?? null,
            pollType: formValue.pollType ?? null,
            sort,
          })
        ),
        // Padding-only search edits now map to the same filters; don't re-emit them and reset the parent's pagination.
        distinctUntilChanged((a, b) => a.search === b.search && a.status === b.status && a.group === b.group && a.pollType === b.pollType && a.sort === b.sort),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((filters) => {
        this.filterState.set(filters);
        this.filtersChange.emit(filters);
      });
  }

  private initEmptyStateCopy(): Signal<{ title: string; subtitle: string }> {
    return computed(() => {
      if (!this.resultsComplete()) {
        return { title: 'Some votes could not be loaded', subtitle: 'Your vote list is incomplete. Retry to check for votes in this view.' };
      }
      if (!this.hasAdditionalFilters()) {
        switch (this.statusTab()) {
          case PollStatus.ACTIVE:
            return { title: 'No active votes', subtitle: 'There are no votes open for voting in this view. Select All to see votes with other statuses.' };
          case PollStatus.DISABLED:
            return { title: 'No draft votes', subtitle: 'Votes saved as drafts will appear here before they are opened for voting.' };
          case PollStatus.ENDED:
            return { title: 'No ended votes yet', subtitle: 'Votes will appear here after voting ends.' };
          case MY_VOTES_RESPONSE_TAB.VOTED:
            return { title: "No votes you've voted on", subtitle: 'Votes you have voted on, including abstentions, will appear here.' };
          case MY_VOTES_RESPONSE_TAB.NOT_VOTED:
            return { title: 'No votes without your vote', subtitle: "Votes you haven't voted on will appear here." };
        }
      }
      return { title: 'No votes match your filters', subtitle: 'Try changing your search or filters, or reset filters to see all votes.' };
    });
  }

  private initDisplayedVotes(): Signal<VoteTableRow[]> {
    return computed(() => {
      // One clock read per evaluation so Recently closed trusts the same past end_times throughout a sort (#6939).
      const nowMs = Date.now();
      const overrides = this.extendedDeadlines();
      const closed = this.closedVotes();
      const page = this.votes();
      const hasPageOverlay = page.some((vote) => overrides.has(vote.uid) || closed.has(vote.uid));
      const allVotes = hasPageOverlay ? page.map((vote) => ({ ...vote, ...overrides.get(vote.uid), ...closed.get(vote.uid) })) : page;

      // For lazy (server-side paginated) mode, the server handles all filtering and ordering via filtersChange
      if (this.lazy()) {
        // A confirmed extension or close can move a row's closing-sort position before the index catches up (#6568).
        // Re-sort only this page with the BFF's comparator so Due/Status match the selected order; membership and cursors stay put.
        if (!hasPageOverlay) return allVotes.map((vote) => this.toVoteTableRow(vote));
        const sort = this.effectiveSort();
        const cutoff = this.sortNowMs();
        // Older responses without a cutoff cannot safely be re-ranked using the browser's clock.
        if (sort === VoteSort.RECENTLY_CLOSED && cutoff === null) return allVotes.map((vote) => this.toVoteTableRow(vote));
        return sortVotesBySort(allVotes, sort, cutoff ?? nowMs).map((vote) => this.toVoteTableRow(vote));
      }

      // For client-side mode (Me lens), apply all filters locally
      const filters = this.effectiveFilters();
      let filtered = allVotes;

      const tab = this.statusTab();
      if (isMyVotesResponseTab(tab)) {
        // Personal-response tabs keep every lifecycle status; each row still shows its own Active/Ended status (#6940).
        filtered = filtered.filter((v) => matchesMyVotesResponseTab(v, tab));
      } else if (tab !== 'all') {
        filtered = filtered.filter((v) => (v.status as string).toLowerCase() === tab);
      }

      if (filters.search) {
        const term = filters.search.toLowerCase();
        filtered = filtered.filter((v) => v.name.toLowerCase().includes(term));
      }

      // Several redesign groups match any of them (#6219); the existing single Group keeps its exact match.
      const groups = filters.groups;
      if (groups?.length) {
        filtered = filtered.filter((v) => matchesVoteGroupFilter(v, groups));
      } else if (filters.group) {
        filtered = filtered.filter((v) => v.committee_name === filters.group);
      }

      if (filters.pollType) {
        const pollType = filters.pollType;
        filtered = filtered.filter((v) => matchesVotePollTypeFilter(v, pollType));
      }

      const quickFilter = this.quickFilter();
      if (quickFilter) {
        const quickFilterNowMs = this.quickFilterNowMs();
        filtered = filtered.filter((vote) => matchesMyVotesQuickFilter(vote, quickFilter, quickFilterNowMs));
      }

      // Same comparator as the BFF's paged list, so local and server-paged lists agree (#6568). Copy first: `filtered` may still be the input array.
      const sort = this.effectiveSort();
      return sortVotesBySort(filtered, sort, nowMs).map((vote) => this.toVoteTableRow(vote));
    });
  }

  /** Browser-only render callback: the View button is in the DOM before we release the focused bell. */
  private moveFocusFromUnavailableReminder(): void {
    const focused = this.focusedReminder();
    if (!focused || !isPlatformBrowser(this.platformId)) return;
    const hasReminder = this.listSections().some(({ rows }) => rows.some(({ row, remindCount }) => row.uid === focused.uid && remindCount !== null));
    if (hasReminder && focused.button.isConnected) return;
    if (this.document.activeElement === focused.button) {
      focused.group.querySelector<HTMLButtonElement>('[data-reminder-focus-fallback] button')?.focus();
    }
    this.focusedReminder.set(null);
  }

  private initListSections(): Signal<VoteListSection<VoteTableRow>[]> {
    return computed(() => {
      if (!this.rowsChrome()) return [];
      const nowMs = this.listNowMs() ?? Date.now();
      const meLens = this.isMeLens();
      const outcomes = this.outcomesByUid();
      const manager = this.hasPMOAccess();
      // Admin Mode impersonation reads the viewer's ballot without being able to change it.
      const ballotReadOnly = meLens && this.userService.impersonating();
      const timeZone = this.viewerTimezone;
      const toView = (source: VoteTableRow): VoteListRowView<VoteTableRow> => {
        // Normalize the status once (#7201) so the template's ⋮ gate and the row menu's Send reminder agree with the shared action rules,
        // which already normalize: a mixed-case `Disabled` or `Active` row then gets the same controls as a lowercase one.
        const status = normalizePollStatus(source.status) ?? source.status;
        const row = status === source.status ? source : { ...source, status };
        // An early-closed vote shows its closure, which can sit on the other side of a DST change from `end_time`.
        const deadlineMs = getVoteListDeadlineMs(row, nowMs);
        return {
          row,
          isNew: isVoteNew(row, nowMs),
          middle: getVoteListRowMiddle(row, row.participation, meLens, timeZone, ballotReadOnly, nowMs),
          deadline: getVoteDeadlineLabel(row, nowMs, timeZone),
          deadlineDate: formatVoteListDeadlineDate(deadlineMs, timeZone),
          deadlineAt: deadlineMs === null ? null : new Date(deadlineMs).toISOString(),
          // Persona actions, the reminder bell and the Needs-your-vote accent (#7201).
          action: getVoteListRowAction(row, { manager, meLens, ballotReadOnly, nowMs }),
          remindCount: getVoteListRowRemindCount(row, row.participation, manager, nowMs),
          needsBallot: meLens && isVoteAwaitingMyBallot(row),
          // A closed vote's outcome replaces the middle column once loaded (#6221); until then, or without access, the middle stays.
          outcome: getVoteListRowOutcome(row, row.participation, meLens, outcomes.get(row.uid)),
        };
      };
      const rows = this.displayedVotes();
      const groups = groupVotesForList(rows, {
        tab: this.listTab() ?? 'all',
        sort: this.effectiveSort(),
        search: this.effectiveFilters().search,
        meLens,
        nowMs,
        timeZone,
      });
      if (!groups) return rows.length ? [{ key: null, label: null, urgent: false, rows: rows.map(toView) }] : [];
      return groups.map((group) => ({ key: group.key, label: group.label, urgent: group.urgent, rows: group.votes.map(toView) }));
    });
  }

  /**
   * `rows` chrome (#6221): asks `GET /api/votes/outcomes` for the rendered ended rows without a `final` entry, in the browser only, so SSR
   * and the first paint keep the turnout line. Rows render every displayed vote (a lazy list is one server page), so a long Me-lens list
   * is split into `VOTE_LIST_OUTCOMES_MAX` batches, at most `VOTE_LIST_OUTCOMES_BATCH_CONCURRENCY` in flight at once. A failed request
   * adds nothing: those rows keep their turnout line, with no toast.
   */
  private initListOutcomes(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // Keyed on the source votes of the rendered ended rows, in uid order, never on the outcomes, so a held or unavailable answer can't
    // trigger its own re-request. A list reload hands in new vote objects, so it re-asks non-final entries even when the uids are unchanged;
    // a clock tick or a local filter keeps the same objects and asks nothing.
    const endedVotes = computed((): Vote[] => {
      if (!this.rowsChrome()) return [];
      const uids = [
        ...new Set(
          this.displayedVotes()
            .filter((row) => normalizePollStatus(row.status) === PollStatus.ENDED)
            .map((row) => row.uid)
        ),
      ].sort();
      const sources = new Map(this.votes().map((vote) => [vote.uid, vote]));
      return uids.flatMap((uid) => sources.get(uid) ?? []);
    });
    toObservable(endedVotes)
      .pipe(
        distinctUntilChanged((a, b) => a.length === b.length && a.every((vote, index) => vote === b[index])),
        switchMap((votes) => {
          const cached = this.outcomesByUid();
          const missing = votes.map((vote) => vote.uid).filter((uid) => cached.get(uid)?.state !== VOTE_LIST_OUTCOME_STATE.FINAL);
          const requests: Observable<VoteListOutcomesResponse>[] = [];
          for (let start = 0; start < missing.length; start += VOTE_LIST_OUTCOMES_MAX) {
            requests.push(this.voteService.getVoteOutcomes(missing.slice(start, start + VOTE_LIST_OUTCOMES_MAX)).pipe(catchError(() => EMPTY)));
          }
          return requests.length ? merge(...requests, VOTE_LIST_OUTCOMES_BATCH_CONCURRENCY) : EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ outcomes }) =>
        this.outcomesByUid.update((previous) => {
          const next = new Map(previous);
          for (const entry of outcomes) next.set(entry.uid, entry);
          return next;
        })
      );
  }

  /**
   * "Showing N of M votes": N counts the displayed rows; M is the server total when lazy, else the supplied tab rows after dashboard filters,
   * before any table-local filters. Hidden for incomplete results or while the pager shows its own count line (`listPaged`).
   */
  private initListFooter(): Signal<VoteListFooter> {
    return computed(() => {
      const total = this.lazy() ? this.totalRecords() : this.votes().length;
      const nowMs = this.listNowMs() ?? Date.now();
      return {
        shown: this.displayedVotes().length,
        total,
        noun: total === 1 ? 'vote' : 'votes',
        zone: getTimezoneAbbreviation(new Date(nowMs).toISOString(), this.viewerTimezone),
      };
    });
  }

  /** Copies the vote's lens-independent permalink; access is checked when the link is opened, so anyone who sees the row may share it. */
  private copyVoteLink(uid: string): void {
    this.clipboardShare.copyLink(toAbsoluteUrl(votePermalinkPath(uid), isPlatformBrowser(this.platformId)), 'Vote link copied to clipboard.');
  }

  /** Ends the vote, flips its row to `ended` locally and lets the host refresh its counters; a failure leaves the row alone. */
  private endVote(uid: string): void {
    this.closingUids.update((ids) => new Set(ids).add(uid));
    this.voteService
      .endVote(uid)
      .pipe(
        take(1),
        finalize(() =>
          this.closingUids.update((ids) => {
            const next = new Set(ids);
            next.delete(uid);
            return next;
          })
        )
      )
      .subscribe({
        next: (updatedVote) => {
          this.closedVotes.update((map) => new Map(map).set(uid, { status: PollStatus.ENDED, early_end_time: updatedVote.early_end_time }));
          this.voteClosed.emit(updatedVote);
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Vote closed' });
        },
        error: (error: unknown) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to close the vote',
            detail: this.endErrorDetail(error),
            life: 8000,
          });
        },
      });
  }

  /** The service owns the write, duplicate guard and host refresh; this view presents its outcome. */
  private cancelVote(uid: string): void {
    this.voteService
      .cancelVote(uid)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Vote cancelled' });
        },
        error: (error: unknown) => {
          this.messageService.add(this.cancelErrorToast(error));
        },
      });
  }

  /** Toast for a failed cancel: an ended vote and a removed vote are explained; anything else is an actionable error. */
  private cancelErrorToast(error: unknown): ToastMessageOptions {
    const status = error instanceof HttpErrorResponse ? error.status : null;
    const body = error instanceof HttpErrorResponse ? (error.error as { error?: unknown; code?: unknown } | null) : null;
    const serverMessage = typeof body?.error === 'string' && body.error ? body.error : null;
    if (status === 409 && body?.code === VOTE_DELETE_ENDED) {
      return { severity: 'warn', summary: 'Vote already ended', detail: serverMessage ?? VOTE_DELETE_ENDED_MESSAGE, life: 8000 };
    }
    if (status === 404) {
      return { severity: 'info', summary: 'Vote already removed', detail: 'This vote no longer exists. The list has been refreshed.' };
    }
    return { severity: 'error', summary: 'Unable to cancel the vote', detail: serverMessage ?? "We couldn't cancel the vote. Please try again.", life: 8000 };
  }

  /** The upstream message when the BFF passed one through (409 not started, 400 past its end time), else a plain fallback. */
  private endErrorDetail(error: unknown): string {
    const body = error instanceof HttpErrorResponse ? (error.error as { error?: unknown } | null) : null;
    return typeof body?.error === 'string' && body.error ? body.error : "We couldn't confirm the vote was closed. Please try again.";
  }

  /** Drops a closed overlay once the incoming row has caught up, so a vote reopened elsewhere shows its real status again. */
  private evictClosedOverrides(votes: Vote[]): void {
    const closed = this.closedVotes();
    if (closed.size === 0) return;
    const next = new Map(closed);
    for (const vote of votes) {
      if (next.has(vote.uid) && normalizePollStatus(vote.status) !== PollStatus.ACTIVE) next.delete(vote.uid);
    }
    if (next.size !== closed.size) this.closedVotes.set(next);
  }

  /** Opens the create form prefilled from this vote, carrying the row's own project/committee context (dashboard rows can span projects).
   *  Tier-prefixes the route from the source vote's own is_foundation (not getEntityCommands — that builder takes an id/leaf shaped for
   *  edit/details routes, and create has neither) so vote-manage's entity-context sync lands the clone in the source's own project. */
  private cloneVote(vote: VoteTableRow): void {
    let tierSegment: 'foundation' | 'project' | null = null;
    if (vote.is_foundation === true) tierSegment = 'foundation';
    else if (vote.is_foundation === false) tierSegment = 'project';
    const commands = tierSegment ? ['/', tierSegment, 'votes', 'create'] : ['/votes', 'create'];
    this.router.navigate(commands, { queryParams: { ...vote.editQueryParams, clone: vote.uid } });
  }

  /** Several lists: the picker closes with the chosen list, or with nothing on Cancel. */
  private openMailingListPicker(vote: VoteTableRow, lists: GroupsIOMailingList[]): void {
    this.dialogService
      .open(VoteMailingListReminderDialogComponent, {
        header: 'Reminder mailing list',
        width: 'min(480px, 96vw)',
        modal: true,
        closable: true,
        draggable: false,
        data: { vote, lists } satisfies VoteMailingListReminderDialogData,
      })
      ?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((list?: GroupsIOMailingList) => {
        if (list) {
          this.openMailingListReminderDraft(vote, list);
        }
      });
  }

  private openMailingListReminderDraft(vote: VoteTableRow, list: GroupsIOMailingList): void {
    const isBrowser = isPlatformBrowser(this.platformId);
    const draft = buildVoteMailingListReminder(vote, toAbsoluteUrl(votePermalinkPath(vote.uid), isBrowser));
    const href = buildMailtoHref(getMailingListEmail(list), draft);
    if (!href) {
      this.messageService.add({
        severity: 'error',
        summary: "Couldn't open email",
        detail: 'This reminder is too long to open in your email app.',
      });
      return;
    }
    if (isBrowser) {
      this.document.location.href = href;
    }
  }

  private sortOptionLabel(value: VoteSort): string {
    return (VOTE_SORT_OPTIONS.find((option) => option.value === value) ?? VOTE_SORT_OPTIONS[0]).label;
  }

  /** CDK coalesces calls before its live-region write; carry every pending message into that write. */
  private announceSummaryState(message: string): void {
    const pending = [...this.pendingSummaryAnnouncements, message];
    this.pendingSummaryAnnouncements = pending;
    void this.liveAnnouncer.announce(pending.join(' '), 'polite').then(() => {
      if (this.pendingSummaryAnnouncements === pending) this.pendingSummaryAnnouncements = [];
    });
  }

  private summarySendMenuState(sending: boolean): Pick<MenuItem, 'label' | 'icon'> {
    return {
      label: sending ? 'Sending summary…' : 'Send summary',
      icon: sending ? 'fa-light fa-spinner-third motion-safe:animate-spin' : 'fa-light fa-chart-simple',
    };
  }

  private showNoMailingListToast(): void {
    this.messageService.add({
      severity: 'info',
      summary: 'No mailing list',
      detail: 'This group has no mailing list. Use Copy link or Send reminder instead.',
    });
  }

  private toVoteTableRow(vote: Vote): VoteTableRow {
    let endedEarlyTooltip: string | null = null;

    const earlyCloseMs = parseVoteClosureTime(vote.early_end_time);
    if (earlyCloseMs !== null) {
      const formattedEarlyClose = formatDate(earlyCloseMs, 'MMM d, y', 'en-US');
      endedEarlyTooltip = getVoteEndedEarlyDetailTooltip(formattedEarlyClose);
    }

    // Canonical edit URL derives from the VOTE's own project tier (is_foundation), not the viewer's
    // active lens; falls back to the flat path (lensRedirectGuard) when the tier is unenriched.
    const editCommands = getEntityCommands('votes', vote.uid, vote.is_foundation, 'edit') ?? ['/votes', vote.uid, 'edit'];

    // Per-row query params: rows can span projects (dashboard), so no table-level record can
    // express them — derive `project`/`committee_uid` from each row itself, over the fallback.
    const editQueryParams: Record<string, string> = { ...this.editQueryParamsFallback() };
    if (vote.project_slug) editQueryParams['project'] = vote.project_slug;
    if (vote.committee_uid) editQueryParams['committee_uid'] = vote.committee_uid;

    // The committee tab already sits on this group's page, so a link back to it would be a no-op.
    const viewedCommitteeUid = this.editQueryParamsFallback()['committee_uid'];
    const groupUid = vote.committee_uid?.trim();
    const showGroupLink = !!groupUid && groupUid !== viewedCommitteeUid;

    return {
      ...vote,
      endedEarlyTooltip,
      // The rows' meta line drops the group it is listed under; the v1 Group column keeps it.
      groupName: this.rowsChrome() && !!groupUid && groupUid === viewedCommitteeUid ? null : vote.committee_name?.trim() || null,
      groupCommands: showGroupLink ? (getEntityCommands('groups', groupUid, vote.is_foundation) ?? ['/groups', groupUid]) : null,
      groupQueryParams: vote.project_slug ? { project: vote.project_slug } : null,
      participation: computeVoteRowParticipation(vote, this.voteService.isAwaitingInvitationCount(vote.uid)),
      editCommands,
      editQueryParams,
    };
  }
}
