// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, linkedSignal, PLATFORM_ID, signal, Signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  MEETING_RSVP_SUMMARIES_MAX_IDS,
  MEETING_SELF_INVITE_RECONCILIATION_DELAYS_MS,
  MEETINGS_HOME_DEFAULT_FILTERS,
  MEETINGS_HOME_NO_PAST_FILTERS,
  MEETINGS_HOME_ENDED_PAST_POLL_MS,
  MEETINGS_HOME_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingDashboardView,
  MeetingDayGroup,
  MeetingFilterChip,
  MeetingHomeRow,
  MeetingRollupFilterOptions,
  MeetingRsvp,
  MeetingRsvpSummaryPatch,
  MeetingsHomeFilters,
  MeetingsHomePastFilters,
  PastMeeting,
  PastMeetingArtifactKind,
  PastMeetingAttendanceSummary,
  PastMeetingRecording,
  PastMeetingSummary,
  UiToastRef,
} from '@lfx-one/shared/interfaces';
import {
  applyMeetingRsvpSummaryPatch,
  buildMeetingFilterChips,
  chunkArray,
  countAppliedMeetingFilters,
  expandMeetingOccurrences,
  filterMeetingsHome,
  getLargestSessionShareUrl,
  getLocalDayKey,
  getMeetingGroupCategories,
  getMeetingGroupType,
  getMeetingSeriesUid,
  getPastMeetingResourceId,
  getRsvpTimestampMs,
  groupMeetingsByDayBucket,
  hasMeetingHomeRowEnded,
  isMeetingHomeOrganizer,
  isMeetingHomeRowPendingRsvp,
  isMeetingInviteResponsesEnabled,
  isPastMeetingArtifactDeleted,
  isPastMeetingSummaryAwaitingApproval,
  mergeEndedMeetingHomeRows,
  selectMeetingRsvp,
  sortPastMeetingsDescending,
  toPastMeetingHomeRow,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import {
  catchError,
  combineLatest,
  concatMap,
  debounceTime,
  defer,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  filter,
  from,
  fromEvent,
  interval,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  retry,
  startWith,
  Subject,
  Subscription,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import { MeetingsHomeFeed } from './meetings-home-feed';
import { MeetingsHomeJoinService } from './meetings-home-join.service';

/**
 * State of the meetings home list, provided by the page component over a {@link MeetingsHomeFeed}.
 * @description Loads the upcoming and past feeds up front so both tab counts show, expands upcoming meetings into one
 * row per date, then applies search and filters, groups by day and pages {@link MEETINGS_HOME_PAGE_SIZE} rows at a time.
 * A paged past feed loads its next server page when the list runs out, and reloads from the first page on search and on
 * the filters the server can apply.
 */
@Injectable()
export class MeetingsHomeStore {
  private readonly userService = inject(UserService);
  private readonly meetingService = inject(MeetingService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly toast = inject(UiToastService);
  private readonly joinService = inject(MeetingsHomeJoinService);
  private readonly feed = inject(MeetingsHomeFeed);
  private readonly destroyRef = inject(DestroyRef);

  private readonly tabState: WritableSignal<MeetingDashboardView> = signal<MeetingDashboardView>('upcoming');
  // Search and filters go back to their defaults when the viewer changes (login, impersonation).
  private readonly searchState: WritableSignal<string> = linkedSignal({ source: this.feed.key, computation: () => '' });
  private readonly filtersState: WritableSignal<MeetingsHomeFilters> = linkedSignal({
    source: this.feed.key,
    computation: () => MEETINGS_HOME_DEFAULT_FILTERS,
  });
  private readonly upcomingLoadingState: WritableSignal<boolean> = signal(true);
  private readonly pastLoadingState: WritableSignal<boolean> = signal(true);
  private readonly upcomingFailedState: WritableSignal<boolean> = signal(false);
  private readonly pastFailedState: WritableSignal<boolean> = signal(false);
  private readonly lastMeetingLoadingState: WritableSignal<boolean> = signal(true);
  private readonly lastMeetingFailedState: WritableSignal<boolean> = signal(false);
  private readonly retry$ = new Subject<void>();
  private refreshFailedToast: UiToastRef | null = null;
  private readonly selfInviteRetry$ = new Subject<void>();
  private selfInviteSyncToast: UiToastRef | null = null;
  // Kept for the page's lifetime, so a refetch that still lists a deleted meeting or cancelled date does not bring it back.
  private readonly deletedMeetingIds: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly cancelledOccurrenceIds: WritableSignal<ReadonlyMap<string, readonly string[]>> = signal(new Map());
  /** Removed UIDs stay suppressed after a re-add clears the meeting-level marker; a different viewer starts empty. */
  private readonly removedSelfRegistrantIds: WritableSignal<ReadonlyMap<string, ReadonlySet<string>>> = linkedSignal({
    source: this.feed.key,
    computation: () => new Map(),
  });
  /** Registrant uids of the meetings the viewer added themselves to here, until the feed's index lists them or the viewer removes them; a new viewer starts empty. */
  private readonly selfInvitedIds: WritableSignal<ReadonlyMap<string, readonly string[]>> = linkedSignal({
    source: () => ({
      key: this.feed.key(),
      meetings: this.upcomingMeetings(),
      removed: this.removedSelfRegistrantIds(),
      removedMeetings: this.meetingService.removedRegistrationMeetingIds(),
      deletedMeetings: this.deletedMeetingIds(),
    }),
    computation: (source, previous): ReadonlyMap<string, readonly string[]> =>
      previous?.source.key === source.key ? this.withoutListedSelfInvites(previous.value, source.meetings) : new Map(),
  });
  /** Organizer counts loaded for the meetings on screen, by meeting id; a project feed's list loads without them. */
  private readonly rsvpSummaries: WritableSignal<ReadonlyMap<string, MeetingRsvpSummaryPatch>> = linkedSignal({
    source: this.feed.key,
    computation: () => new Map<string, MeetingRsvpSummaryPatch>(),
  });
  /** Key of the concurrent date picked on the Next meeting card; the first one when it is not among them. */
  private readonly nextCardKey: WritableSignal<string | null> = linkedSignal({ source: this.feed.key, computation: () => null });
  /** Current time, ticking every minute so ended dates drop out and day buckets roll over. */
  public readonly now: Signal<Date> = this.initClock();

  public readonly tab: Signal<MeetingDashboardView> = this.tabState.asReadonly();
  public readonly search: Signal<string> = this.searchState.asReadonly();
  public readonly filters: Signal<MeetingsHomeFilters> = this.filtersState.asReadonly();
  public readonly upcomingLoading: Signal<boolean> = this.upcomingLoadingState.asReadonly();
  public readonly pastLoading: Signal<boolean> = this.pastLoadingState.asReadonly();
  public readonly upcomingFailed: Signal<boolean> = this.upcomingFailedState.asReadonly();
  public readonly pastFailed: Signal<boolean> = this.pastFailedState.asReadonly();
  public readonly lastMeetingLoading: Signal<boolean> = this.lastMeetingLoadingState.asReadonly();
  public readonly lastMeetingFailed: Signal<boolean> = this.lastMeetingFailedState.asReadonly();
  /** Projects and groups in scope, for the project filters' options; empty in the Me lens or when they fail to load. */
  public readonly scopeOptions: Signal<MeetingRollupFilterOptions> = this.initScopeOptions();
  /** Category of each group in scope by committee UID, for the Group type filter. */
  public readonly groupCategories: Signal<ReadonlyMap<string, string>> = computed(() => getMeetingGroupCategories(this.scopeOptions().groups));
  /** Filters a paged past feed applies on the server while the Past tab is open; none for a whole feed. */
  private readonly pastServerFilters: Signal<MeetingsHomePastFilters> = this.initPastServerFilters();

  private readonly upcomingMeetings: Signal<Meeting[]> = this.initFeed(
    () => this.feed.upcoming(),
    this.feed.upcomingRefresh$,
    this.upcomingLoadingState,
    this.upcomingFailedState
  );
  /** Cursor of a paged past feed's next server page; undefined once it is exhausted or for a whole feed. */
  // A cursor belongs to one viewer and scope, so a new feed key drops it even before its first page answers.
  private readonly pastPageToken: WritableSignal<string | undefined> = linkedSignal({ source: this.feed.key, computation: () => undefined });
  private readonly pastLoadingMore: WritableSignal<boolean> = signal(false);
  private pastNextPage: Subscription | null = null;
  // Bumped whenever the first past page is requested, so a next page for an older query is dropped.
  private pastQueryVersion = 0;
  private pastChangedSearchFailed = false;
  // Search and filters the first past page was loaded with; its cursor only continues that query.
  private readonly pastQuery: WritableSignal<string> = signal('');
  private readonly pastFilters: WritableSignal<MeetingsHomePastFilters> = signal(MEETINGS_HOME_NO_PAST_FILTERS);
  // Search whose first past page failed after an earlier one loaded; its list is then the error state, not still pending.
  private readonly pastFailedQuery: WritableSignal<string | null> = linkedSignal({ source: this.feed.key, computation: (): string | null => null });
  /** A paged past feed's first page for the current search failed, so its rows are another search's. */
  private readonly pastSearchFailed: Signal<boolean> = computed(
    () => this.pastQuery() !== this.search().trim() && this.pastFailedQuery() === this.search().trim()
  );
  private readonly pastPageFailedState: WritableSignal<boolean> = signal(false);
  // Past meetings of the last load without server filters; server-filtered rows only hold the picked values. A new scope drops them.
  private readonly pastOptionMeetings: WritableSignal<PastMeeting[]> = linkedSignal({ source: this.feed.key, computation: (): PastMeeting[] => [] });
  // Carries `recording_share_url` / `has_ai_summary` for the Recording and AI Summary buttons, and organizer attendance.
  private readonly pastFirstPage: Signal<PastMeeting[]> = this.initFeed(
    () => this.loadFirstPastPage(),
    this.feed.pastRefresh$,
    this.pastLoadingState,
    this.pastFailedState,
    this.initPastReloads(),
    // A failed changed search leaves no list to keep, so no toast says one was kept.
    () => this.pastChangedSearchFailed
  );
  private readonly pastNextPages: WritableSignal<PastMeeting[]> = linkedSignal({
    source: () => ({ first: this.pastFirstPage(), key: this.feed.key() }),
    computation: (): PastMeeting[] => [],
  });
  // A later page can repeat a record that moved down while the list was open.
  private readonly loadedPastMeetings: Signal<PastMeeting[]> = computed(() => {
    const seen = new Set<string>();
    return [...this.pastFirstPage(), ...this.pastNextPages()].filter((meeting) => {
      const id = getPastMeetingResourceId(meeting);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  });
  // The fast latest-past feed paints the Last meeting card before the full past list arrives.
  private readonly latestPastMeetings: Signal<PastMeeting[]> = this.initFeed(
    () => this.feed.latestPast(),
    this.feed.pastRefresh$,
    this.lastMeetingLoadingState,
    this.lastMeetingFailedState
  );
  /** Recent past records the ended-date poll read, by resource id, until the past feeds load again. */
  private readonly polledPast: WritableSignal<ReadonlyMap<string, PastMeeting>> = linkedSignal({
    source: () => ({ first: this.pastFirstPage(), latest: this.latestPastMeetings(), key: this.feed.key() }),
    computation: (): ReadonlyMap<string, PastMeeting> => new Map(),
  });
  /** The loaded past meetings with the poll's fresher copies in place, plus the new ones while the list is not searched or filtered. */
  private readonly pastMeetings: Signal<PastMeeting[]> = computed(() =>
    this.withPolledPast(this.loadedPastMeetings(), !this.feed.pagedPast || (this.pastQuery() === '' && !this.isNarrowed(this.pastFilters())))
  );
  /** The latest past meetings with the poll's records over them, for a page that shows the Last meeting card. */
  private readonly latestPast: Signal<PastMeeting[]> = computed(() =>
    this.feed.lastMeetingCard ? sortPastMeetingsDescending(this.withPolledPast(this.latestPastMeetings(), true)) : this.latestPastMeetings()
  );
  // The latest-past feed has no attendance counts; the full past feed's record of the same meeting does.
  private readonly pastAttendanceById: Signal<Map<string, PastMeetingAttendanceSummary>> = computed(
    () => new Map(this.pastMeetings().flatMap((meeting) => (meeting.attendance_summary ? [[meeting.id, meeting.attendance_summary] as const] : [])))
  );
  // Nor the transcript flag, which the full past feed also carries.
  private readonly pastTranscriptIds: Signal<Set<string>> = computed(
    () => new Set(this.pastMeetings().flatMap((meeting) => (meeting.has_transcript ? [meeting.id] : [])))
  );
  // Past records may outlive their meeting, so past rows are hidden only until their feed answers again.
  private readonly deletedPastIds: WritableSignal<ReadonlySet<string>> = linkedSignal({
    source: this.loadedPastMeetings,
    computation: () => new Set<string>(),
  });
  private readonly deletedLatestPastIds: WritableSignal<ReadonlySet<string>> = linkedSignal({
    source: this.latestPastMeetings,
    computation: () => new Set<string>(),
  });
  private readonly visibleCountState: WritableSignal<number> = linkedSignal({
    source: () => ({ tab: this.tab(), search: this.search(), filters: this.filters(), identity: this.feed.key() }),
    computation: () => MEETINGS_HOME_PAGE_SIZE,
  });
  /** Local day (`YYYY-MM-DD`) picked on the calendar whose rows the list is still bringing in; a new tab, search or filters drop it. */
  private readonly revealDayState: WritableSignal<string | null> = linkedSignal({
    source: () => ({ tab: this.tab(), search: this.search(), filters: this.filters(), identity: this.feed.key() }),
    computation: () => null,
  });
  /** Local day (`YYYY-MM-DD`) the calendar shows back to; a paged past feed loads pages until its rows reach it. */
  private readonly pastCalendarFromState: WritableSignal<string | null> = linkedSignal({ source: this.feed.key, computation: () => null });

  /** One row per active upcoming date, soonest first, dates still in their join buffer after the end included. */
  public readonly upcomingRows: Signal<MeetingHomeRow[]> = this.initUpcomingRows();
  /** One row per past meeting, most recent first. */
  public readonly pastRows: Signal<MeetingHomeRow[]> = this.initPastRows();
  /** Upcoming dates whose scheduled end passed but whose join buffer has not; the Past list sorts them newest first. */
  private readonly endedRows: Signal<MeetingHomeRow[]> = computed(() => this.upcomingRows().filter((row) => hasMeetingHomeRowEnded(row, this.now())));
  /** The Upcoming tab's rows: dates whose scheduled end has not passed. */
  public readonly upcomingListRows: Signal<MeetingHomeRow[]> = computed(() => this.upcomingRows().filter((row) => !hasMeetingHomeRowEnded(row, this.now())));
  /** The Past tab's rows: dates that ended but can still be joined on top, each merged with its past row when the feed has one. */
  public readonly pastListRows: Signal<MeetingHomeRow[]> = computed(() => mergeEndedMeetingHomeRows(this.endedRows(), this.pastRows()));
  /** Upcoming dates the viewer can still answer, one per series, soonest first, whatever the search and filters. */
  public readonly pendingRsvpRows: Signal<MeetingHomeRow[]> = this.initPendingRsvpRows();
  /** Past meetings come a page at a time and are searched on the server. */
  public readonly pagedPast: boolean = this.feed.pagedPast;
  /** The active tab's first load, or, on a paged past feed, more pages while none of the loaded rows match. */
  public readonly loading: Signal<boolean> = computed(() =>
    this.tab() === 'past' ? this.pastLoading() || (this.pastLoadingMore() && this.filteredRows().length === 0) : this.upcomingLoading()
  );
  /** The active tab's feed failed to load; its rows are empty but not confirmed empty. */
  public readonly failed: Signal<boolean> = computed(() => (this.tab() === 'past' ? this.pastShowsError() : this.upcomingFailed()));
  /** The past count is unknown: its load failed, or a next page failed with no past meetings loaded, whatever the tab. */
  public readonly pastCountUnknown: Signal<boolean> = computed(
    () => this.pastFailed() || this.pastSearchFailed() || (this.pastPageFailedState() && this.pastMeetings().length === 0)
  );
  /**
   * The past list is in its error state: its load failed, or, on the Past tab, a next page failed for the current search
   * with nothing to show, so the viewer gets Retry.
   */
  public readonly pastShowsError: Signal<boolean> = computed(
    () =>
      this.pastFailed() ||
      (this.tab() === 'past' && this.pastPageFailedState() && this.search().trim() === this.pastQuery() && this.filteredRows().length === 0) ||
      (this.tab() === 'past' && this.pastSearchFailed())
  );
  /** The active tab's rows before search and filters. */
  public readonly tabRows: Signal<MeetingHomeRow[]> = computed(() => (this.tab() === 'past' ? this.pastListRows() : this.upcomingListRows()));
  /** Rows the Filters popover takes its options from: the tab's rows, or the last past rows loaded without server filters. */
  public readonly filterOptionRows: Signal<MeetingHomeRow[]> = this.initFilterOptionRows();
  /** The soonest date not yet over, whatever the search and filters; it anchors the Next meeting card. */
  public readonly nextRow: Signal<MeetingHomeRow | null> = this.initNextRow();
  /** The next date and the dates not yet over that overlap it, soonest first; the Next meeting card pages through them. */
  public readonly concurrentNextRows: Signal<MeetingHomeRow[]> = this.initConcurrentNextRows();
  /** Position of the Next meeting card's date in the concurrent dates. */
  public readonly nextCardIndex: Signal<number> = computed(() =>
    Math.max(
      0,
      this.concurrentNextRows().findIndex((row) => row.key === this.nextCardKey())
    )
  );
  /** The concurrent date the Next meeting card shows. */
  public readonly nextCardRow: Signal<MeetingHomeRow | null> = computed(() => this.concurrentNextRows()[this.nextCardIndex()] ?? null);
  /** The card's date is inside its join window, and is not a restricted meeting the viewer is not invited to. */
  public readonly nextRowJoinable: Signal<boolean> = this.joinService.joinable(this.nextCardRow, this.now);
  /** Join link for the card's date, built for the real viewer while impersonating; null until joinable or when unavailable. */
  public readonly nextRowJoinUrl: Signal<string | null> = this.joinService.joinUrl(this.nextCardRow, this.nextRowJoinable);
  /** The viewer's host key for the card's date while it is joinable and not over; null otherwise. */
  public readonly nextRowHostKey: Signal<string | null> = this.joinService.hostKey(this.nextCardRow, this.nextRowJoinable, this.now);
  /** The list's rows: the active tab's rows that match the search and filters, the Next meeting card's date included. */
  public readonly filteredRows: Signal<MeetingHomeRow[]> = computed(() =>
    filterMeetingsHome(this.tabRows(), this.filters(), this.search(), this.userService.viewerUsername(), this.groupCategories())
  );
  /** Rows of the list up to and including the last row of the day picked on the calendar; 0 without one. */
  private readonly revealCount: Signal<number> = this.initRevealCount();
  /** Rows shown so far; back to one page whenever the tab, search or filters change, and at least through a picked day. */
  public readonly visibleCount: Signal<number> = computed(() => Math.max(this.visibleCountState(), this.revealCount()));
  /** A paged past list, loaded for the current search, has not yet loaded past the picked day and has a cursor to continue. */
  private readonly revealNeedsOlderPast: Signal<boolean> = this.initRevealNeedsOlderPast();
  /** The calendar shows a month older than the paged past rows loaded so far, and the feed has more. */
  private readonly calendarNeedsOlderPast: Signal<boolean> = computed(() => {
    const from = this.pastCalendarFromState();
    return !!from && this.pastPageToken() !== undefined && this.oldestPastDayAtOrAfter(from);
  });
  /** The first past page, or a later one the calendar asked for, failed; {@link retryCalendarPast} retries it. */
  public readonly calendarPastFailed: Signal<boolean> = computed(() => this.pastFailedState() || (this.pastPageFailedState() && this.calendarNeedsOlderPast()));
  /** The picked day once every one of its rows is loaded and shown; the page then scrolls to it and calls {@link completeReveal}. */
  public readonly revealedDay: Signal<string | null> = computed(() => {
    const day = this.revealDayState();
    if (!day || this.loading()) return null;
    // Only a paged feed reloads on a new search; a page loading past an already covered day does not hold the day back.
    const pastPending = (this.feed.pagedPast && this.pastQuery() !== this.search().trim()) || this.revealNeedsOlderPast();
    return this.tab() === 'past' && pastPending ? null : day;
  });
  public readonly groups: Signal<MeetingDayGroup[]> = computed(() =>
    groupMeetingsByDayBucket(this.filteredRows(), this.tab(), this.now(), this.visibleCount())
  );
  /** A next past page failed on the past tab; the list offers to load more instead of retrying on its own. */
  public readonly pastPageFailed: Signal<boolean> = computed(() => this.tab() === 'past' && this.pastPageFailedState() && this.filteredRows().length > 0);
  /** More rows to show, loaded or still on the server for a paged past feed. */
  public readonly hasMore: Signal<boolean> = computed(
    () =>
      this.visibleCount() < this.filteredRows().length ||
      // Server pages only count while the cursor's search is the current one and its last page did not fail.
      (this.tab() === 'past' && this.pastPageToken() !== undefined && !this.pastPageFailedState() && this.search().trim() === this.pastQuery())
  );
  /** Most recent ended meeting of the feed: one the viewer has a direct grant on in the Me lens, the scope's in a project lens. */
  public readonly lastMeeting: Signal<MeetingHomeRow | null> = computed(
    () =>
      this.latestPast()
        .map((meeting) => toPastMeetingHomeRow(this.withPastTranscript(this.withPastAttendance(meeting))))
        .find((row) => row !== null && !this.deletedLatestPastIds().has(getMeetingSeriesUid(row.meeting))) ?? null
  );
  private readonly fetchedLastMeetingSummary: Signal<PastMeetingSummary | null | undefined> = this.initLastMeetingArtifact((id) =>
    this.meetingService.getPastMeetingSummary(id)
  );
  private readonly lastMeetingSummaryState: WritableSignal<PastMeetingSummary | null | undefined> = linkedSignal(() => this.fetchedLastMeetingSummary());
  private readonly approvedSummariesState: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());
  private readonly deletedArtifactsState: WritableSignal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>> = signal(new Map());
  private readonly restoredArtifactsState: WritableSignal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>> = signal(new Map());
  private readonly restoredRecordingUrlsState: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());
  // Bumped when the last meeting's recording is restored, so the recording is fetched again.
  private readonly lastMeetingArtifactRefresh: WritableSignal<number> = signal(0);
  /** Artifacts an organizer deleted this session, by row key; the feed lags until re-indexed. */
  public readonly deletedArtifacts: Signal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>> = this.deletedArtifactsState.asReadonly();
  /** Artifacts an organizer restored this session, by row key; they stop counting as deleted before the feed catches up. */
  public readonly restoredArtifacts: Signal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>> = this.restoredArtifactsState.asReadonly();
  /** Summary uid an organizer approved this session, by row key; the feed and index lag until re-indexed. */
  public readonly approvedSummaries: Signal<ReadonlyMap<string, string>> = this.approvedSummariesState.asReadonly();
  /** Last meeting's AI summary: undefined while loading, null when there is none or the lookup failed. */
  public readonly lastMeetingSummary: Signal<PastMeetingSummary | null | undefined> = computed(() => {
    const summary = this.lastMeetingSummaryState();
    const key = this.lastMeeting()?.key;
    // An approval confirmed this session outranks an index that has not caught up yet.
    if (summary && key && this.approvedSummaries().get(key) === summary.uid && isPastMeetingSummaryAwaitingApproval(summary))
      return { ...summary, approved: true };
    return summary;
  });
  // Only the recording is fetched again after a restore, so the summary keeps edits saved this session.
  private readonly fetchedLastMeetingRecording: Signal<PastMeetingRecording | null | undefined> = this.initLastMeetingArtifact(
    (id) => this.meetingService.getPastMeetingRecording(id, { waitForRestoredLink: true }),
    this.lastMeetingArtifactRefresh
  );
  /** Share URL of the last meeting's recording: undefined while loading, null when there is none or the lookup failed. */
  public readonly lastMeetingRecordingUrl: Signal<string | null | undefined> = computed(() => {
    const recording = this.fetchedLastMeetingRecording();
    return recording ? getLargestSessionShareUrl(recording) : recording;
  });
  /** The organizer deleted the last meeting's recording: its record comes back as a tombstone, whatever the feed row says. */
  public readonly lastMeetingRecordingDeleted: Signal<boolean> = computed(() => {
    const key = this.lastMeeting()?.key;
    if (key && this.restoredArtifacts().get(key)?.has('recording')) return false;
    return isPastMeetingArtifactDeleted(this.fetchedLastMeetingRecording());
  });
  /** A paged past search changed and its first page has not loaded yet, so the rows shown are the old query's. */
  public readonly pastQueryPending: Signal<boolean> = computed(
    () => this.pagedPast && this.search().trim() !== this.pastQuery() && this.search().trim() !== this.pastFailedQuery()
  );
  /** The loaded past rows may not be every past meeting: a paged search or server filters loaded them, or more pages remain. */
  public readonly pastPartial: Signal<boolean> = computed(
    () => this.pagedPast && (this.pastQuery() !== '' || this.isNarrowed(this.pastFilters()) || this.pastPageToken() !== undefined)
  );
  public readonly hasActiveQuery: Signal<boolean> = computed(() => this.search().trim() !== '' || countAppliedMeetingFilters(this.filters()) > 0);
  /** One chip per applied filter. */
  public readonly filterChips: Signal<MeetingFilterChip[]> = computed(() =>
    buildMeetingFilterChips(this.filters(), this.filterOptionRows(), this.feed.scope === 'project', this.scopeOptions())
  );

  public constructor() {
    this.initPastAutoLoad();
    this.initEndedPastPoll();
    this.initSelfInviteReconciliation();
    this.initRsvpSummaries();
  }

  /** Switches tab and clears the filters; search is kept. */
  public setTab(tab: MeetingDashboardView): void {
    if (tab === this.tab()) return;
    this.tabState.set(tab);
    this.filtersState.set(MEETINGS_HOME_DEFAULT_FILTERS);
  }

  /**
   * Shows every meeting of a local day (`YYYY-MM-DD`) on `tab`: clears search and filters, then shows rows through that day;
   * a paged past feed keeps loading pages until it is covered. {@link revealedDay} reports the day once it is.
   */
  public showDay(day: string, tab: MeetingDashboardView): void {
    this.tabState.set(tab);
    this.filtersState.set(MEETINGS_HOME_DEFAULT_FILTERS);
    this.searchState.set('');
    this.revealDayState.set(day);
  }

  /** Loads past pages until they reach a local day (`YYYY-MM-DD`), so the calendar can show that month's past meetings. */
  public showPastFrom(day: string): void {
    this.pastCalendarFromState.update((current) => (current && current <= day ? current : day));
    // Going back another month is the calendar's way to retry a page that failed.
    this.retryPastPage();
  }

  /** Retries the calendar's failed past meetings: the first page through {@link retry}, a later one by asking again for `day`. */
  public retryCalendarPast(day: string): void {
    if (this.pastFailedState()) this.retry();
    else this.showPastFrom(day);
  }

  /** Keeps the rows a picked day brought in and ends the reveal. */
  public completeReveal(): void {
    this.visibleCountState.set(this.visibleCount());
    this.revealDayState.set(null);
  }

  public setSearch(search: string): void {
    this.searchState.set(search);
  }

  public setFilters(filters: MeetingsHomeFilters): void {
    this.filtersState.set(filters);
  }

  /** Resets one filter, as removing its chip does. */
  public clearFilter(key: keyof MeetingsHomeFilters): void {
    this.filtersState.update((filters) => ({ ...filters, [key]: MEETINGS_HOME_DEFAULT_FILTERS[key] }));
  }

  /** Shows another page of rows; on a paged past feed the store loads server pages until they fill it. */
  public loadMore(): void {
    if (!this.hasMore() || (this.tab() === 'past' && this.pastLoadingMore())) return;
    this.visibleCountState.update((count) => count + MEETINGS_HOME_PAGE_SIZE);
  }

  /** Asks again for the past page that failed, with its cursor and query. */
  public retryPastPage(): void {
    this.pastPageFailedState.set(false);
  }

  /** Clears both filters and search. */
  public resetFilters(): void {
    this.filtersState.set(MEETINGS_HOME_DEFAULT_FILTERS);
    this.searchState.set('');
  }

  /** Re-requests every feed after a failure. */
  public retry(): void {
    // Hands the past list's error state to the reload, so a reload that fails returns to it.
    if (this.pastShowsError()) this.pastFailedState.set(true);
    this.pastPageFailedState.set(false);
    this.retry$.next();
  }

  /** Drops every row of a deleted meeting, upcoming and past. */
  public removeMeeting(meetingId: string): void {
    const add = (ids: ReadonlySet<string>): ReadonlySet<string> => new Set(ids).add(meetingId);
    this.deletedMeetingIds.update(add);
    this.deletedPastIds.update(add);
    this.deletedLatestPastIds.update(add);
  }

  /** Drops the row of one cancelled date. */
  public removeOccurrence(meetingId: string, occurrenceId: string): void {
    this.cancelledOccurrenceIds.update((ids) => new Map(ids).set(meetingId, [...(ids.get(meetingId) ?? []), occurrenceId]));
  }

  /** Refreshes pending invitations now and starts another bounded reconciliation window. */
  public retrySelfInvites(): void {
    if (this.destroyRef.destroyed || !isPlatformBrowser(this.platformId) || !this.pendingSelfInviteKey()) return;
    this.selfInviteRetry$.next();
    this.userService.refreshUserMeetings();
  }

  /** Marks the viewer invited to a meeting they just added themselves to, with the registrations the add confirmed. */
  public markSelfInvited(meetingId: string, registrantUids: readonly string[]): void {
    const removed = this.removedSelfRegistrantIds().get(meetingId);
    const active = registrantUids.filter((uid) => !removed?.has(uid));
    this.selfInvitedIds.update((ids) => new Map(ids).set(meetingId, active));
  }

  /** Registrant uids of a self-invite made here that the feed does not list yet; empty when the add returned none, undefined without one. */
  public selfInviteOf(meetingId: string): readonly string[] | undefined {
    return this.selfInvitedIds().get(meetingId);
  }

  /** Drops the registrations the viewer just removed from a self-invite made here, so a later removal never sends them again. */
  public forgetSelfInvite(meetingId: string, removedRegistrantUids: readonly string[]): void {
    this.removedSelfRegistrantIds.update((ids) => new Map(ids).set(meetingId, new Set([...(ids.get(meetingId) ?? []), ...removedRegistrantUids])));
    this.selfInvitedIds.update((ids) => {
      const kept = ids.get(meetingId)?.filter((uid) => !removedRegistrantUids.includes(uid));
      if (!kept) return ids;
      const next = new Map(ids);
      if (kept.length) next.set(meetingId, kept);
      else next.delete(meetingId);
      return next;
    });
  }

  /** Records an organizer's deletion of a past meeting artifact this session, until the feed reports it. */
  public applyArtifactDeleted(key: string, kind: PastMeetingArtifactKind): void {
    this.deletedArtifactsState.update((deleted) => new Map(deleted).set(key, new Set([...(deleted.get(key) ?? []), kind])));
    this.restoredArtifactsState.update((restored) => withoutKind(restored, key, kind));
    if (kind === 'recording') this.restoredRecordingUrlsState.update((urls) => withoutKey(urls, key));
  }

  /**
   * Records an organizer's restore of a past meeting recording or transcript this session, until the feed reports it.
   * @description A restored recording's link comes from a fresh lookup, since the feed row still lacks it until re-indexed.
   */
  public applyArtifactRestored(key: string, kind: PastMeetingArtifactKind): void {
    this.restoredArtifactsState.update((restored) => new Map(restored).set(key, new Set([...(restored.get(key) ?? []), kind])));
    this.deletedArtifactsState.update((deleted) => withoutKind(deleted, key, kind));
    if (kind !== 'recording') return;
    if (this.lastMeeting()?.key === key) this.lastMeetingArtifactRefresh.update((count) => count + 1);
    this.meetingService
      .getPastMeetingRecording(key, { waitForRestoredLink: true })
      .pipe(
        take(1),
        catchError(() => of(null))
      )
      .subscribe((recording) => {
        const url = recording ? getLargestSessionShareUrl(recording) : null;
        if (url) this.restoredRecordingUrlsState.update((urls) => new Map(urls).set(key, url));
      });
  }

  /** Whether a recording restored this session is still waiting for its link, so its row can show a disabled button meanwhile. */
  public isRecordingLinkPending(key: string): boolean {
    return !!this.restoredArtifacts().get(key)?.has('recording') && this.restoredRecordingUrl(key) === null;
  }

  /** The share link of a recording restored this session, until the feed row has it again. */
  public restoredRecordingUrl(key: string): string | null {
    return this.restoredRecordingUrlsState().get(key) ?? null;
  }

  /** Whether the artifact was deleted: this session, else as the past feed reports it. */
  public isArtifactDeleted(row: MeetingHomeRow, kind: PastMeetingArtifactKind): boolean {
    if (this.restoredArtifacts().get(row.key)?.has(kind)) return false;
    if (this.deletedArtifacts().get(row.key)?.has(kind)) return true;
    const meeting: Partial<PastMeeting> = row.meeting;
    if (kind === 'recording') return meeting.recording_deleted === true;
    if (kind === 'summary') return meeting.ai_summary_deleted === true;
    return false;
  }

  /** Records an organizer's edit or approval of the summary opened from row `key`; the Last card takes it only while that row is last. */
  public applySummaryChange(key: string, summary: PastMeetingSummary): void {
    if (this.lastMeeting()?.key === key) this.lastMeetingSummaryState.set(summary);
    if (!isPastMeetingSummaryAwaitingApproval(summary)) this.approvedSummariesState.update((approved) => new Map(approved).set(key, summary.uid));
  }

  /** Shows the previous (-1) or the next (1) concurrent date on the Next meeting card. */
  public stepNextCard(step: -1 | 1): void {
    const rows = this.concurrentNextRows();
    const row = rows[Math.min(Math.max(this.nextCardIndex() + step, 0), rows.length - 1)];
    if (row) this.nextCardKey.set(row.key);
  }

  private withPastAttendance(meeting: PastMeeting): PastMeeting {
    const summary = this.pastAttendanceById().get(meeting.id);
    return summary && !meeting.attendance_summary ? { ...meeting, attendance_summary: summary } : meeting;
  }

  private withPastTranscript(meeting: PastMeeting): PastMeeting {
    return !meeting.has_transcript && this.pastTranscriptIds().has(meeting.id) ? { ...meeting, has_transcript: true } : meeting;
  }

  private initClock(): Signal<Date> {
    if (!isPlatformBrowser(this.platformId)) return signal(new Date());
    return toSignal(interval(60_000).pipe(map(() => new Date())), { initialValue: new Date() });
  }

  /** Polls the few most recent past meetings while any date is between its end and the end of its join buffer, so its artifacts appear. */
  private initEndedPastPoll(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // A hidden tab skips its ticks and polls once when shown again, even if the buffer closed meanwhile.
    let missed = false;
    const shown$ = fromEvent(this.document, 'visibilitychange').pipe(filter(() => missed && !this.document.hidden));
    const ticks$ = toObservable(computed(() => this.endedRows().length > 0)).pipe(
      distinctUntilChanged(),
      switchMap((ended) => (ended ? interval(MEETINGS_HOME_ENDED_PAST_POLL_MS) : EMPTY))
    );
    merge(ticks$, shown$)
      .pipe(
        filter(() => {
          missed = this.document.hidden;
          return !missed;
        }),
        exhaustMap(() => {
          const key = this.feed.key();
          const loaded = [this.loadedPastMeetings(), this.latestPastMeetings()];
          // A failed poll stays quiet; one a scope change or a newer past load overtook is dropped.
          return this.feed.recentPast().pipe(
            take(1),
            filter(() => this.feed.key() === key && loaded[0] === this.loadedPastMeetings() && loaded[1] === this.latestPastMeetings()),
            catchError(() => EMPTY)
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((meetings) => {
        this.polledPast.update((polled) => new Map([...polled, ...meetings.map((meeting) => [getPastMeetingResourceId(meeting), meeting] as const)]));
        // The shared past feeds still hold the older copies; the next page to read them fetches again.
        this.userService.markUserPastMeetingsStale();
      });
  }

  /** Swaps in the poll's copy of each loaded record (it carries every field the feeds do), and adds the new ones when asked. */
  private withPolledPast(meetings: PastMeeting[], addNew: boolean): PastMeeting[] {
    const polled = this.polledPast();
    if (polled.size === 0) return meetings;
    const loaded = new Set(meetings.map((meeting) => getPastMeetingResourceId(meeting)));
    const fresh = addNew ? [...polled.values()].filter((meeting) => !loaded.has(getPastMeetingResourceId(meeting))) : [];
    return [...fresh, ...meetings.map((meeting) => polled.get(getPastMeetingResourceId(meeting)) ?? meeting)];
  }

  /** A stale initial refresh gets three delayed follow-ups, never an unbounded poll. */
  private initSelfInviteReconciliation(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const pending = computed(() => this.pendingSelfInviteKey());
    combineLatest([toObservable(pending), this.selfInviteRetry$.pipe(startWith(undefined))])
      .pipe(
        tap(() => {
          this.selfInviteSyncToast?.dismiss();
          this.selfInviteSyncToast = null;
        }),
        switchMap(([key]) =>
          key
            ? from(MEETING_SELF_INVITE_RECONCILIATION_DELAYS_MS).pipe(
                concatMap((delayMs) => timer(delayMs)),
                tap({
                  next: () => this.userService.refreshUserMeetings(),
                  complete: () => this.showSelfInviteSyncToast(),
                })
              )
            : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
    this.destroyRef.onDestroy(() => this.selfInviteSyncToast?.dismiss());
  }

  /** Scope belongs to this viewer/feed and only invitations not subsequently removed. */
  private pendingSelfInviteKey(): string | null {
    const removed = this.meetingService.removedRegistrationMeetingIds();
    const ids = [...this.selfInvitedIds().keys()].filter((meetingId) => !removed.has(meetingId));
    return ids.length ? JSON.stringify([this.feed.key(), ids]) : null;
  }

  private showSelfInviteSyncToast(): void {
    const key = this.pendingSelfInviteKey();
    if (!key) return;
    this.selfInviteSyncToast = this.toast.show({
      variant: 'warning',
      position: 'bottom-center',
      message: 'Invitation syncing',
      description: 'Your invitation is saved but has not appeared yet. Refresh to try again.',
      actions: [
        {
          label: 'Refresh invitation',
          run: () => {
            if (this.pendingSelfInviteKey() === key) this.retrySelfInvites();
          },
        },
      ],
    });
  }

  /**
   * Re-requests the feed when the viewer changes (login, impersonation), never keeping the previous viewer's rows.
   * @description Only a first load that fails shows the error state; a failed refresh keeps the rows already loaded.
   */
  private initFeed<T extends Meeting>(
    load: () => Observable<T[]>,
    refresh$: Observable<void>,
    loading: WritableSignal<boolean>,
    failed: WritableSignal<boolean>,
    reload$: Observable<unknown> = of(undefined),
    quietFailure: () => boolean = () => false
  ): Signal<T[]> {
    if (!isPlatformBrowser(this.platformId)) return signal<T[]>([]);
    let previousIdentity: string | null = null;
    let loaded = false;

    return toSignal(
      combineLatest([toObservable(this.feed.key), this.retry$.pipe(startWith(undefined)), reload$]).pipe(
        switchMap(([identity]) => {
          const identityChanged = previousIdentity !== null && identity !== previousIdentity;
          previousIdentity = identity;
          if (identityChanged) loaded = false;
          // A reload from the error state (Retry) returns to it on failure, rather than a toast over an empty list.
          let fromError = failed();
          loading.set(true);
          failed.set(false);
          const request$ = defer(load).pipe(
            tap({
              next: () => {
                loaded = true;
                fromError = false;
                loading.set(false);
                failed.set(false);
              },
              error: (error: unknown) => {
                console.error('Failed to load meetings for the meetings home page:', error);
                loading.set(false);
                if (!loaded || fromError) failed.set(true);
                else if (!quietFailure()) this.showRefreshFailedToast();
              },
            }),
            // The shared feed ends on an error, so subscribe again when the next refresh is requested.
            retry({ delay: () => refresh$ })
          );
          return identityChanged ? request$.pipe(startWith([] as T[])) : request$;
        })
      ),
      { initialValue: [] as T[] }
    );
  }

  /** One toast for the feeds that fail together after the same action. */
  private showRefreshFailedToast(): void {
    const shown = this.refreshFailedToast;
    if (shown && this.toast.toasts().some((item) => item.id === shown.id)) return;
    this.refreshFailedToast = this.toast.show({
      variant: 'warning',
      position: 'bottom-center',
      message: "Couldn't refresh your meetings",
      description: 'Showing the list as it was last loaded.',
      duration: 5000,
    });
  }

  /** Emits when a paged past feed's search settles, its server filters change or it is refreshed; never for a whole feed. */
  private initPastReloads(): Observable<unknown> {
    if (!this.feed.pagedPast) return of(undefined);
    const search$ = toObservable(computed(() => this.search().trim())).pipe(debounceTime(300), startWith(''), distinctUntilChanged());
    const filters$ = toObservable(this.pastServerFilters).pipe(distinctUntilChanged((a, b) => this.samePastFilters(a, b)));
    return merge(combineLatest([search$, filters$]), this.feed.pastRefresh$);
  }

  private initScopeOptions(): Signal<MeetingRollupFilterOptions> {
    const empty: MeetingRollupFilterOptions = { projects: [], groups: [], complete: false };
    if (!isPlatformBrowser(this.platformId)) return signal(empty);
    return toSignal(toObservable(this.feed.key).pipe(switchMap(() => this.feed.filterOptions().pipe(startWith(empty)))), { initialValue: empty });
  }

  /**
   * The server matches a group type on the selected group's own category, so it gets one only with no group picked, a complete scope,
   * and no uncategorised group in scope or on loaded rows reading as that type; otherwise the loaded rows are filtered.
   */
  private initPastServerFilters(): Signal<MeetingsHomePastFilters> {
    return computed(() => {
      if (!this.feed.pagedPast || this.tab() !== 'past') return MEETINGS_HOME_NO_PAST_FILTERS;
      const { project, group, groupType, meetingType } = this.filters();
      const { groups, complete } = this.scopeOptions();
      const categories = this.groupCategories();
      const rowGroups = this.pastOptionMeetings().flatMap((meeting) => (meeting.committees ?? []).map(({ uid, name }) => ({ uid, name: name ?? '' })));
      const serverType =
        !!groupType &&
        !group &&
        complete &&
        [...categories.values()].includes(groupType) &&
        ![...groups, ...rowGroups].some((scoped) => !categories.has(scoped.uid) && getMeetingGroupType(scoped.name) === groupType);
      return { projectUid: project, committeeUid: group, groupType: serverType ? groupType : null, meetingType };
    });
  }

  private initFilterOptionRows(): Signal<MeetingHomeRow[]> {
    return computed(() => {
      if (this.tab() !== 'past') return this.upcomingRows();
      // Narrowed rows add values the unfiltered snapshot may lack, for when roll-up options fail.
      return this.isNarrowed(this.pastServerFilters()) ? [...this.toPastRows(this.pastOptionMeetings()), ...this.pastListRows()] : this.pastListRows();
    });
  }

  private isNarrowed(filters: MeetingsHomePastFilters): boolean {
    return Object.values(filters).some(Boolean);
  }

  private samePastFilters(a: MeetingsHomePastFilters, b: MeetingsHomePastFilters): boolean {
    return (Object.keys(a) as (keyof MeetingsHomePastFilters)[]).every((key) => a[key] === b[key]);
  }

  /** The cursor and its query change only when a first page succeeds, so a failed reload keeps the rows and cursor it had. */
  private loadFirstPastPage(): Observable<PastMeeting[]> {
    const query = this.search().trim();
    const filters = this.pastServerFilters();
    const version = ++this.pastQueryVersion;
    this.pastNextPage?.unsubscribe();
    this.pastLoadingMore.set(false);
    return this.feed.past(query, filters).pipe(
      tap((page) => {
        if (version !== this.pastQueryVersion) return;
        this.pastQuery.set(query);
        this.pastFilters.set(filters);
        this.pastFailedQuery.set(null);
        this.pastPageFailedState.set(false);
        this.pastPageToken.set(page.pageToken);
        if (!this.isNarrowed(filters)) this.pastOptionMeetings.set(page.meetings);
      }),
      tap({
        // A failed reload of the past list the day waits on leaves it unreachable, so the list stops waiting for it.
        error: () => {
          const current = query === this.search().trim() && this.samePastFilters(filters, this.pastServerFilters());
          if (version === this.pastQueryVersion && this.tab() === 'past' && current) this.revealDayState.set(null);
        },
      }),
      // A failed refresh of the loaded search keeps its rows; only a changed search is left without a list.
      tap({
        error: () => {
          // Judged on the query that failed, not on what the field holds by now.
          this.pastChangedSearchFailed = this.feed.pagedPast && query !== this.pastQuery();
          if (this.pastChangedSearchFailed && version === this.pastQueryVersion) this.pastFailedQuery.set(query);
        },
      }),
      map((page) => page.meetings)
    );
  }

  /** Loads server pages while the list, a picked day or the calendar's month needs more past rows and the feed has more. */
  private initPastAutoLoad(): void {
    if (!this.feed.pagedPast || !isPlatformBrowser(this.platformId)) return;
    toObservable(
      computed(
        () =>
          !this.pastLoading() &&
          !this.pastLoadingMore() &&
          !this.pastPageFailedState() &&
          this.pastPageToken() !== undefined &&
          // The cursor continues the last loaded search and filters; newer ones wait for their own first page.
          this.search().trim() === this.pastQuery() &&
          this.samePastFilters(this.pastServerFilters(), this.pastFilters()) &&
          ((this.tab() === 'past' && (this.filteredRows().length < this.visibleCount() || this.revealNeedsOlderPast())) || this.calendarNeedsOlderPast())
      )
    )
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadNextPastPage());
  }

  private loadNextPastPage(): void {
    const pageToken = this.pastPageToken();
    if (!pageToken || this.pastLoadingMore()) return;
    const version = this.pastQueryVersion;
    this.pastLoadingMore.set(true);
    this.pastNextPage = this.feed
      .past(this.pastQuery(), this.pastFilters(), pageToken)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (version !== this.pastQueryVersion) return;
          this.pastLoadingMore.set(false);
          this.pastNextPages.update((meetings) => [...meetings, ...page.meetings]);
          this.pastPageToken.set(page.pageToken);
          if (!this.isNarrowed(this.pastFilters())) this.pastOptionMeetings.update((meetings) => [...meetings, ...page.meetings]);
        },
        error: (error: unknown) => {
          if (version !== this.pastQueryVersion) return;
          console.error('Failed to load more past meetings for the meetings home page:', error);
          this.pastLoadingMore.set(false);
          // The cursor stays; the list then offers Load more meetings, or Retry while nothing is shown.
          this.pastPageFailedState.set(true);
        },
      });
  }

  /** Rows through the picked day in list order, so a day without meetings still opens the list to its date. */
  private initRevealCount(): Signal<number> {
    return computed(() => {
      const day = this.revealDayState();
      if (!day) return 0;
      const past = this.tab() === 'past';
      return this.filteredRows().filter((row) => {
        const key = getLocalDayKey(row.startTime);
        return past ? key >= day : key <= day;
      }).length;
    });
  }

  /** Past rows run newest first, so the day is covered once the oldest loaded row is from an earlier day. */
  private initRevealNeedsOlderPast(): Signal<boolean> {
    return computed(() => {
      const day = this.revealDayState();
      // A failed page keeps its cursor for Load more; the day settles on the rows loaded so far.
      if (!day || this.tab() !== 'past' || this.pastPageToken() === undefined || this.pastPageFailedState()) return false;
      if (this.pastQuery() !== this.search().trim()) return false;
      return this.oldestPastDayAtOrAfter(day);
    });
  }

  /** Past rows run newest first: true while none is loaded or the oldest loaded one is on or after `day`. */
  private oldestPastDayAtOrAfter(day: string): boolean {
    const oldest = this.pastRows().at(-1);
    return !oldest || getLocalDayKey(oldest.startTime) >= day;
  }

  private initNextRow(): Signal<MeetingHomeRow | null> {
    return computed(() => {
      // A date that ended is listed on Past, so the card never falls back to it.
      return this.upcomingListRows()[0] ?? null;
    });
  }

  // Same overlap rule as the dashboard's My Meetings card.
  private initConcurrentNextRows(): Signal<MeetingHomeRow[]> {
    return computed(() => {
      const next = this.nextRow();
      if (!next) return [];
      const nowMs = this.now().getTime();
      const span = (row: MeetingHomeRow): [number, number] => {
        const start = Date.parse(row.startTime);
        return [start, start + row.durationMinutes * 60_000];
      };
      const [nextStart, nextEnd] = span(next);
      return this.upcomingRows().filter((row) => {
        const [start, end] = span(row);
        return row === next || (end > nowMs && start < nextEnd && end > nextStart);
      });
    });
  }

  private initUpcomingRows(): Signal<MeetingHomeRow[]> {
    return computed(() => {
      const removed = this.meetingService.removedRegistrationMeetingIds();
      // Organizers, and every viewer of a project's list, keep a meeting after removing their own registration, without it.
      const deleted = this.deletedMeetingIds();
      const keepsRemoved = this.feed.scope === 'project';
      const meetings = this.upcomingMeetings()
        .filter((meeting) => !deleted.has(meeting.id) && (meeting.organizer || keepsRemoved || !removed.has(meeting.id)))
        .map((meeting) => this.withLocalCancellations(meeting))
        .map((meeting) => (removed.has(meeting.id) ? { ...meeting, invited: false, my_registrant_ids: [], my_rsvp: null, my_rsvps: [] } : meeting))
        .map((meeting) => (removed.has(meeting.id) ? meeting : this.withSelfInvite(meeting)))
        .map((meeting) => this.withCurrentRsvps(meeting))
        .map((meeting) => this.withRsvpSummary(meeting));
      return expandMeetingOccurrences(meetings, this.now()).map((row) => this.withConfirmedRowRsvp(row));
    });
  }

  /**
   * Loads organizer counts in a project feed for the meetings the list and the Next card show, once per load of the list.
   * @description A failed batch keeps the counts its rows last had; a response for an older load of the list is dropped.
   */
  private initRsvpSummaries(): void {
    if (this.feed.scope !== 'project' || !isPlatformBrowser(this.platformId)) return;
    const onScreen = computed(
      () => {
        // The Past tab shows dates still in their join buffer as upcoming rows, with RSVP counts.
        const listed = this.groups()
          .flatMap((group) => group.rows)
          .filter((row) => this.tab() === 'upcoming' || row.inJoinBuffer === true);
        const viewer = this.userService.viewerUsername();
        const next = this.nextCardRow();
        const ids = [...listed, ...(next ? [next] : [])]
          .filter((row) => isMeetingInviteResponsesEnabled(row.meeting) && isMeetingHomeOrganizer(row.meeting, viewer))
          .map((row) => row.meeting.id);
        return { key: this.feed.key(), meetings: this.upcomingMeetings(), ids: [...new Set(ids)].sort() };
      },
      { equal: (a, b) => a.key === b.key && a.meetings === b.meetings && a.ids.join() === b.ids.join() }
    );
    let requestedFor: Meeting[] | null = null;
    let requested = new Set<string>();
    toObservable(onScreen)
      .pipe(
        map(({ key, meetings, ids }) => {
          if (meetings !== requestedFor) {
            requestedFor = meetings;
            requested = new Set();
          }
          const fresh = ids.filter((id) => !requested.has(id));
          fresh.forEach((id) => requested.add(id));
          return { key, meetings, ids: fresh };
        }),
        filter(({ ids }) => ids.length > 0),
        mergeMap(({ key, meetings, ids }) =>
          from(chunkArray(ids, MEETING_RSVP_SUMMARIES_MAX_IDS)).pipe(
            mergeMap((batch) =>
              this.meetingService.getMeetingRsvpSummaries(batch).pipe(
                map((patches) => ({ key, meetings, patches })),
                catchError((error: unknown) => {
                  console.error('Failed to load guest response counts:', error);
                  return EMPTY;
                })
              )
            )
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ key, meetings, patches }) => {
        // A response for a viewer, scope or load of the list the page has left is dropped.
        if (key !== this.feed.key() || meetings !== this.upcomingMeetings()) return;
        this.rsvpSummaries.update((current) => new Map([...current, ...Object.entries(patches)]));
      });
  }

  private initPendingRsvpRows(): Signal<MeetingHomeRow[]> {
    return computed(() => {
      const removed = this.meetingService.removedRegistrationMeetingIds();
      const now = this.now();
      const listed = new Set<string>();
      return this.upcomingRows().filter((row) => {
        // Only dates the RSVP controls can answer: invited, with a registration still in place.
        if (!row.meeting.invited || removed.has(row.meeting.id) || !isMeetingHomeRowPendingRsvp(row)) return false;
        if (!row.meeting.recurrence) return true;
        // A series lists only its soonest unanswered date that has not ended.
        if (listed.has(row.meeting.id) || hasMeetingHomeRowEnded(row, now)) return false;
        listed.add(row.meeting.id);
        return true;
      });
    });
  }

  private initPastRows(): Signal<MeetingHomeRow[]> {
    return computed(() => this.toPastRows(this.pastMeetings()).filter((row) => !this.deletedPastIds().has(getMeetingSeriesUid(row.meeting))));
  }

  private toPastRows(meetings: PastMeeting[]): MeetingHomeRow[] {
    return sortPastMeetingsDescending(meetings).flatMap((meeting) => toPastMeetingHomeRow(meeting) ?? []);
  }

  /** Marks dates cancelled here as cancelled on the meeting, so its rows and the occurrence pickers leave them out. */
  private withLocalCancellations(meeting: Meeting): Meeting {
    const ids = this.cancelledOccurrenceIds().get(meeting.id);
    return ids ? { ...meeting, cancelled_occurrences: [...(meeting.cancelled_occurrences ?? []), ...ids] } : meeting;
  }

  /** Applies the organizer counts loaded for the rows on screen while the meeting still qualifies; the Me lens feed brings its own. */
  private withRsvpSummary(meeting: Meeting): Meeting {
    const patch = this.rsvpSummaries().get(meeting.id);
    if (!patch || !isMeetingInviteResponsesEnabled(meeting) || !isMeetingHomeOrganizer(meeting, this.userService.viewerUsername())) return meeting;
    return applyMeetingRsvpSummaryPatch(meeting, patch);
  }

  /** Applies a self-invite made this session, which the feed can still miss while it indexes. */
  private withSelfInvite(meeting: Meeting): Meeting {
    const removed = this.removedSelfRegistrantIds().get(meeting.id);
    const registrantIds = meeting.my_registrant_ids?.filter((uid) => !removed?.has(uid));
    const added = this.selfInvitedIds().get(meeting.id);
    if (!added) return removed?.size ? { ...meeting, my_registrant_ids: registrantIds } : meeting;
    // Without a returned UID, only a non-removed indexed registration can stand in for the new invitation.
    if (!added.length) return { ...meeting, invited: true, my_registrant_ids: registrantIds?.length ? registrantIds : undefined };
    return { ...meeting, invited: true, my_registrant_ids: [...new Set([...(registrantIds ?? []), ...added])] };
  }

  /** Keeps only the self-invites the feed does not list yet: invited, with every saved uid, or with a registration of its own when none was saved. */
  private withoutListedSelfInvites(ids: ReadonlyMap<string, readonly string[]>, meetings: Meeting[]): ReadonlyMap<string, readonly string[]> {
    const listed = new Map(meetings.map((meeting) => [meeting.id, meeting]));
    const kept = [...ids].filter(([meetingId, uids]) => {
      if (this.meetingService.removedRegistrationMeetingIds().has(meetingId) || this.deletedMeetingIds().has(meetingId)) return false;
      const meeting = listed.get(meetingId);
      if (!meeting?.invited) return true;
      const removed = this.removedSelfRegistrantIds().get(meetingId);
      const registrantIds = meeting.my_registrant_ids?.filter((uid) => !removed?.has(uid));
      if (!uids.length) return !registrantIds?.length;
      return !uids.every((uid) => registrantIds?.includes(uid));
    });
    return kept.length === ids.size ? ids : new Map(kept);
  }

  /** Loads one artifact of the last meeting, again whenever it changes; a missing or failed lookup reads as null. */
  private initLastMeetingArtifact<T>(load: (pastMeetingId: string) => Observable<T>, refresh?: Signal<number>): Signal<T | null | undefined> {
    return toSignal(
      toObservable(
        computed(() => ({ id: this.lastMeeting()?.key ?? null, refresh: refresh?.() ?? 0 }), {
          equal: (a, b) => a.id === b.id && a.refresh === b.refresh,
        })
      ).pipe(
        switchMap(({ id }) =>
          id
            ? load(id).pipe(
                catchError((error: unknown) => {
                  // A 404 just means the meeting has no such artifact.
                  if (!(error instanceof HttpErrorResponse && error.status === 404)) console.error('Failed to load a last meeting artifact:', error);
                  return of(null);
                }),
                startWith(undefined)
              )
            : of(null)
        )
      ),
      { initialValue: undefined }
    );
  }

  /** Merges answers saved this session into `my_rsvps` (one copy per id, the confirmation on ties) and drops ended registrations. */
  private withCurrentRsvps(meeting: Meeting): Meeting {
    const current = this.currentRsvps(meeting, meeting.my_rsvp ? [meeting.my_rsvp] : []);
    const myRsvp = meeting.my_rsvp && current.length === 0 ? null : meeting.my_rsvp;
    if (!meeting.my_rsvps) return { ...meeting, my_rsvp: myRsvp };

    const byId = new Map<string, MeetingRsvp>();
    for (const rsvp of this.currentRsvps(meeting, [...meeting.my_rsvps, ...this.userService.confirmedMeetingRsvps(meeting.id)])) {
      const kept = byId.get(rsvp.id);
      if (!kept || getRsvpTimestampMs(rsvp) >= getRsvpTimestampMs(kept)) byId.set(rsvp.id, rsvp);
    }
    // The overlay takes a confirmed copy of itself unless the overlay is newer.
    const copy = myRsvp && byId.get(myRsvp.id);
    const overlay = copy && myRsvp && getRsvpTimestampMs(copy) >= getRsvpTimestampMs(myRsvp) ? copy : myRsvp;
    return { ...meeting, my_rsvp: overlay, my_rsvps: [...byId.values()] };
  }

  /** Without indexed history, applies answers saved this session per date; dates none of them cover keep their status. */
  private withConfirmedRowRsvp(row: MeetingHomeRow): MeetingHomeRow {
    if (row.meeting.my_rsvps) return row;
    const confirmed = this.currentRsvps(row.meeting, this.userService.confirmedMeetingRsvps(row.meeting.id));
    if (confirmed.length === 0) return row;
    // Confirmations go first so they win timestamp ties.
    const rsvp = selectMeetingRsvp(row.meeting, row.occurrenceId, row.myRsvp ? [...confirmed, row.myRsvp] : confirmed);
    return rsvp ? { ...row, myRsvp: rsvp } : row;
  }

  private currentRsvps(meeting: Meeting, rsvps: MeetingRsvp[]): MeetingRsvp[] {
    return rsvps.filter((rsvp) => this.userService.isMeetingRsvpCurrent(rsvp, meeting));
  }
}

/** A copy of `map` without `kind` under `key`. */
function withoutKind(
  map: ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>,
  key: string,
  kind: PastMeetingArtifactKind
): ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>> {
  const kinds = map.get(key);
  if (!kinds?.has(kind)) return map;
  const next = new Map(map);
  next.set(key, new Set([...kinds].filter((value) => value !== kind)));
  return next;
}

/** A copy of `map` without `key`. */
function withoutKey<V>(map: ReadonlyMap<string, V>, key: string): ReadonlyMap<string, V> {
  if (!map.has(key)) return map;
  const next = new Map(map);
  next.delete(key);
  return next;
}
