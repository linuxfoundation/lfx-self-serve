// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, linkedSignal, PLATFORM_ID, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { MEETING_CLOCK_TICK_MS, PUBLIC_MEETING_INCLUDE_GUEST_FACTS, PUBLIC_PAST_MEETING_INCLUDE_HOSTS } from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingDetailsState,
  MeetingDetailsTab,
  MeetingHomeRow,
  MeetingHostCandidate,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeeting,
} from '@lfx-one/shared/interfaces';
import {
  canViewMeetingGuests,
  getMeetingDetailsState,
  getPastMeetingResourceId,
  hasMeetingFullAccess,
  isPastMeetingCalendarRow,
  isRsvpSupersededBy,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import {
  catchError,
  combineLatest,
  concat,
  concatMap,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  interval,
  ignoreElements,
  map,
  merge,
  Observable,
  of,
  scan,
  shareReplay,
  startWith,
  Subject,
  Subscription,
  switchMap,
  take,
  takeUntil,
  tap,
  throwError,
  timer,
} from 'rxjs';

import { MeetingDetailsSource } from './meeting-details.source';

/**
 * What every section of the meeting details drawer reads: the row it opened on, the meeting, the shown date and the viewer's relation.
 * @description Provided by the host next to a `MeetingDetailsSource`. Sections fetch their own data from it, keyed on `occurrence` and `pastMeetingId`.
 */
@Injectable()
export class MeetingDetailsContext {
  private readonly source = inject(MeetingDetailsSource);
  private readonly meetingService = inject(MeetingService);
  private readonly userService = inject(UserService);
  private readonly composer = inject(MeetingComposerService);
  private readonly toast = inject(UiToastService);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** Time read by the drawer's own clock; 0 until it first ticks. */
  private readonly tick = signal(0);
  /** The live meeting load for an upcoming date picked on a past row; a newer pick replaces it. */
  private upcomingLoad: Subscription | null = null;
  /** Registered from the drawer; counts as invited before the list catches up. */
  private readonly registered = signal(false);
  /** Emits on `retryLoad` to fetch the meeting again. */
  private readonly reload$ = new Subject<void>();
  /**
   * Emits to read the invited total again, now and after 1s while the change indexes: on `markRegistered` (#7197), and on
   * `refreshGuestTotal` after adding yourself, removing a guest or removing yourself (#7452).
   */
  private readonly guestFactsRefresh$ = new Subject<void>();
  private readonly loadErrorState = signal(false);
  private readonly retryingState = signal(false);
  /** Guest-facts read sequences in flight; a count, as an opening read and a refresh can overlap. */
  private readonly guestFactsRuns = signal(0);

  /** The meeting could not be refreshed; the drawer shows an error with a retry instead of the row's data. */
  public readonly loadError: Signal<boolean> = this.loadErrorState.asReadonly();
  /** A retry after a failed load is in flight. */
  public readonly retrying: Signal<boolean> = this.retryingState.asReadonly();

  /** The row the drawer opened on. */
  public readonly row: Signal<MeetingHomeRow> = signal(this.source.row).asReadonly();
  /** The date shown; null for a one-time or past meeting until another date is picked. */
  public readonly occurrence: WritableSignal<MeetingOccurrence | null> = signal(this.source.row.occurrence);
  /** The date whose guests the total counts, the one the guest list asks for; null for a one-time meeting, which has no dates (#7450). */
  private readonly totalOccurrenceId: Signal<string | null> = computed(() =>
    this.source.row.meeting.recurrence ? (this.occurrence()?.occurrence_id ?? this.source.row.occurrenceId) : null
  );
  /** The meeting with the invited total of `occurrenceId`, which trails the shown date until that date's read starts. */
  private readonly datedMeeting: Signal<{ occurrenceId: string | null; meeting: Meeting }> = this.initDatedMeeting();
  /** The meeting: the row's data first, replaced by the fresh detail of an upcoming meeting once it loads. */
  public readonly meeting: Signal<Meeting> = this.initMeeting();
  /** A read that can bring the shown date's invited total is running or about to, and no total is known yet; false once it fails (#7451, #7450). */
  public readonly guestTotalLoading: Signal<boolean> = this.initGuestTotalLoading();
  /** The page clock, or the drawer's own when it is ahead: it ticks every 5s and on focus, so Join opens on time. */
  public readonly now: Signal<Date> = computed(() => {
    const page = this.source.now();
    return this.tick() > page.getTime() ? new Date(this.tick()) : page;
  });
  /** The row rebuilt for the shown date, for flows that act on one date, such as `MeetingsHomeEditService.edit`. */
  public readonly shownRow: Signal<MeetingHomeRow> = this.initShownRow();
  /** Where the shown date stands, re-checked as the page clock ticks. */
  public readonly state: Signal<MeetingDetailsState> = this.initState();
  public readonly organizer: Signal<boolean> = computed(() => this.meeting().organizer === true);
  /** Signed in; a signed-out visitor reaches only the public reads. */
  public readonly signedIn: Signal<boolean> = computed(() => this.userService.authenticated());
  /** Invited, or listed as a guest, and not just removed from the meeting on this page. */
  public readonly invited: Signal<boolean> = computed(
    () =>
      (this.registered() || !!this.meeting().invited || this.listedSelfRegistrantUids().length > 0) &&
      !this.meetingService.removedRegistrationMeetingIds().has(this.row().meeting.id)
  );
  /** Invited, or on a past row: the past feed lists only meetings the viewer is a member of. */
  private readonly member: Signal<boolean> = computed(() => this.invited() || isPastMeetingCalendarRow(this.row().meeting));
  /** May see the agenda and materials. */
  public readonly fullAccess: Signal<boolean> = computed(
    () => this.source.fullAccess !== false && hasMeetingFullAccess(this.meeting(), { organizer: this.organizer(), member: this.member() })
  );
  /** Full access with a session, which the materials, recordings, summaries and participants reads need. */
  public readonly signedInAccess: Signal<boolean> = computed(() => this.signedIn() && this.fullAccess());
  public readonly canViewGuests: Signal<boolean> = computed(
    () =>
      this.signedInAccess() &&
      // The server withholds the guest list from a verified-alias-only invitee until they register here (#6978).
      (this.organizer() || this.meeting().can_view_guests !== false || this.registered()) &&
      canViewMeetingGuests(this.meeting(), { organizer: this.organizer(), invited: this.member() })
  );
  /** Resource id of the past meeting record for the row's own date; the row's counts describe that date only. */
  public readonly rowPastMeetingId: string = this.initRowPastMeetingId();
  /** Resource id of the shown date's past meeting record; null until the date has ended. */
  public readonly pastMeetingId: Signal<string | null> = this.initPastMeetingId();
  public readonly tab: WritableSignal<MeetingDetailsTab> = signal(this.source.tab);
  /** Loads guest-dependent sections only after the first Guests visit for this meeting and date. */
  public readonly guestsRequested: Signal<boolean> = linkedSignal({
    source: () => ({
      key: `${this.meeting().id}|${this.shownRow().occurrenceId ?? ''}|${this.state() === 'ended'}|${this.canViewGuests()}`,
      tab: this.tab(),
    }),
    computation: ({ key, tab }, previous) => this.canViewGuests() && (tab === 'guests' || (previous?.source.key === key && previous.value)),
  });
  /** Bumped when the shown date's participants change; the sections that list them reload on it. */
  public readonly participantsVersion: WritableSignal<number> = signal(0);
  /**
   * The shown ended date's host participants and participant count, from the public past-meeting detail (#6978).
   * @description Shared with the attendance card for this date; undefined while loading or without guest access, null after a failed or restricted read.
   */
  public readonly pastGuestFacts: Signal<Pick<PastMeeting, 'roster_hosts' | 'participant_count' | 'attended_count'> | null | undefined> =
    this.initPastGuestFacts();
  /** Guests or participants flagged as host, set by the guests section once it loads them; they join "Organized by". */
  public readonly hosts: WritableSignal<readonly MeetingHostCandidate[]> = signal([]);
  /** Guests or participants count for the tab, set by the guests section once it loads them. */
  public readonly guestCount: WritableSignal<number | null> = signal(null);
  /** The viewer's registrant uids the guests section lists, newer than the meeting's after a re-invite. */
  public readonly listedSelfRegistrantUids: WritableSignal<readonly string[]> = signal([]);
  /** Registrants removed in the drawer; every section drops them until it closes. */
  public readonly removedRegistrantUids: WritableSignal<ReadonlySet<string>> = signal(new Set());
  /**
   * The viewer's saved answers: the store's copies, plus ones a feed refresh retired while the drawer is open.
   * @description The sections read an older roster, so an answer retired by indexing stays until the store supersedes it or its registration ends.
   */
  public readonly savedRsvps: Signal<MeetingRsvp[]> = linkedSignal<{ confirmed: MeetingRsvp[]; meeting: Meeting }, MeetingRsvp[]>({
    source: () => ({ confirmed: this.userService.confirmedMeetingRsvps(this.row().meeting.id), meeting: this.meeting() }),
    computation: ({ confirmed, meeting }, previous) => {
      // Without the opening row's registrant ids, so only the service's ended-registration check applies.
      const live = { ...meeting, my_registrant_ids: undefined };
      const retired = (previous?.value ?? []).filter(
        (kept) => !confirmed.some((rsvp) => rsvp.id === kept.id || isRsvpSupersededBy(kept, rsvp)) && this.userService.isMeetingRsvpCurrent(kept, live)
      );
      return [...confirmed, ...retired];
    },
  });

  /** The last guest list request, shared by the RSVP section and the Guests tab while its key holds. */
  private roster: { key: string; response: Observable<MeetingRegistrant[]> } | null = null;

  public constructor() {
    this.startClock();
  }

  /**
   * The shown date's guest list with answers, as the Guests tab lists it; one request serves every section asking for the same date.
   * @description A participants change, or a failed request, makes the next read fetch it again.
   */
  public guestRoster(meetingId: string, rsvpEnabled: boolean, occurrenceId: string | undefined, allDatesOnly: boolean): Observable<MeetingRegistrant[]> {
    const key = [meetingId, rsvpEnabled, occurrenceId ?? '', allDatesOnly, this.participantsVersion()].join('|');
    if (this.roster?.key === key) return this.roster.response;
    const response = this.meetingService.getMyMeetingRegistrants(meetingId, rsvpEnabled, occurrenceId, false, allDatesOnly).pipe(
      catchError((error: unknown) => {
        if (this.roster?.key === key) this.roster = null;
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.roster = { key, response };
    return response;
  }

  /** Records a registration made from the drawer, reads the invited total again and reloads the list behind it. */
  public markRegistered(): void {
    this.meetingService.clearRemovedRegistration(this.row().meeting.id);
    this.registered.set(true);
    this.guestFactsRefresh$.next();
    this.refreshList();
  }

  /** Reads the invited total again after guests change, without loading the guest list; an ended date counts participants instead (#7452). */
  public refreshGuestTotal(): void {
    if (this.state() === 'ended') return;
    this.guestFactsRefresh$.next();
  }

  /** Reloads the participants now and again after 1s, as the meeting page does while the change indexes, the invited total and the list behind the drawer. */
  public refreshParticipants(): void {
    const pastMeetingId = this.pastMeetingId();
    if (pastMeetingId) this.meetingService.markPastMeetingParticipantsChanged(pastMeetingId);
    this.participantsVersion.update((version) => version + 1);
    timer(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.participantsVersion.update((version) => version + 1));
    this.refreshGuestTotal();
    this.refreshList();
  }

  /** Reopens the drawer on an upcoming date of a past row's series, with the live meeting that date needs. */
  public showUpcoming(occurrence: MeetingOccurrence): void {
    const row = this.row();
    if (!isPastMeetingCalendarRow(row.meeting)) return;
    this.upcomingLoad?.unsubscribe();
    const seriesId = row.meeting.meeting_id;
    const listed = this.source.upcomingRows().filter((upcoming) => upcoming.meeting.id === seriesId);
    const exact = listed.find((upcoming) => Date.parse(upcoming.startTime) === Date.parse(occurrence.start_time));
    if (exact) {
      this.source.open(exact);
      return;
    }
    // The feed's copy carries the viewer's invite and answers; the detail stands in when the feed does not list the series.
    // Without a session or full access the detail is denied, so the date's own page loads the series instead.
    const pageSeries = of({ id: seriesId, title: row.meeting.title } as Meeting);
    let live$ = listed.length ? of(listed[0].meeting) : pageSeries;
    if (!listed.length && this.userService.authenticated() && this.source.fullAccess !== false) {
      // Without the detail's own guest count, as in `initDatedMeeting`; the reopened details read the total (#7451).
      live$ = this.meetingService.getMeetingDetail(seriesId).pipe(map((detail): Meeting => ({ ...detail, registrant_count: undefined })));
    }
    const shown = this.occurrence();
    this.upcomingLoad = live$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (meeting) => {
        // The viewer moved to another date while it loaded.
        if (this.occurrence() !== shown) return;
        // The meeting's own copy of the date carries its title and agenda overrides.
        const full = meeting.occurrences?.find((listed) => Date.parse(listed.start_time) === Date.parse(occurrence.start_time)) ?? occurrence;
        this.source.open({
          key: `${seriesId}:${full.occurrence_id}`,
          meeting,
          occurrence: full,
          title: full.title || meeting.title,
          occurrenceId: full.occurrence_id,
          startTime: full.start_time,
          durationMinutes: full.duration || meeting.duration,
        });
      },
      error: (error: unknown) => {
        console.error(`Failed to load meeting ${seriesId} for an upcoming date:`, error);
        this.toast.show({
          variant: 'error',
          position: 'bottom-center',
          message: 'Meeting unavailable',
          description: 'Unable to open this date. Please try again.',
        });
      },
    });
  }

  /** Signs in and comes back to this page. */
  public signIn(): void {
    window.location.assign(`/login?returnTo=${encodeURIComponent(this.router.url)}`);
  }

  /** Fetches the meeting again after a failed load. */
  public retryLoad(): void {
    this.retryingState.set(true);
    this.reload$.next();
  }

  /** Reloads the home list behind the drawer after an action changed the meeting. */
  public refreshList(): void {
    if (this.state() === 'ended') {
      this.userService.refreshUserPastMeetings();
    } else {
      this.userService.refreshUserMeetings();
    }
  }

  private initMeeting(): Signal<Meeting> {
    return computed(() => {
      const { occurrenceId, meeting } = this.datedMeeting();
      // Another date's total never stands in for the shown date's (#7450).
      return occurrenceId === this.totalOccurrenceId() ? meeting : this.withGuestTotal(meeting, undefined);
    });
  }

  private initGuestTotalLoading(): Signal<boolean> {
    return computed(() => {
      if (this.meeting().registrant_count !== undefined) return false;
      return this.guestFactsRuns() > 0 || (this.datedMeeting().occurrenceId !== this.totalOccurrenceId() && this.readsGuestTotal());
    });
  }

  private initDatedMeeting(): Signal<{ occurrenceId: string | null; meeting: Meeting }> {
    const row = this.source.row;
    const openingId = this.totalOccurrenceId();
    // The signed-in read serves only viewers with full access; anyone else keeps the host's public copy.
    if (isPastMeetingCalendarRow(row.meeting) || !this.userService.authenticated() || this.source.fullAccess === false) {
      return computed(() => {
        const occurrenceId = this.totalOccurrenceId();
        return { occurrenceId, meeting: occurrenceId === openingId ? row.meeting : this.withGuestTotal(row.meeting, undefined) };
      });
    }
    const detail$ = this.reload$.pipe(
      startWith(undefined),
      switchMap(() =>
        this.meetingService.getMeetingDetail(row.meeting.id, { skipCache: row.meeting.organizer === true }).pipe(
          // The detail has no feed-only fields (the viewer's RSVP, registrations), so they stay from the row. Its own guest count can
          // differ from the guest facts' total, so only the row and those facts supply it (#7451).
          map((detail): Meeting => ({ ...row.meeting, ...detail, registrant_count: row.meeting.registrant_count })),
          // Cleared on settle, not finalize: a retry cancelled by a newer one must not clear the newer one's spinner.
          tap(() => {
            this.loadErrorState.set(false);
            this.retryingState.set(false);
          }),
          catchError((error: unknown) => {
            this.retryingState.set(false);
            console.error(`Failed to refresh meeting ${row.meeting.id} for its details drawer:`, error);
            if (error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403)) {
              this.closeUnavailable();
              return of(row.meeting);
            }
            this.loadErrorState.set(true);
            return EMPTY;
          })
        )
      )
    );
    // The opening date starts right away; another date replaces its reads, so a slow one cannot land on the wrong date (#7450).
    const facts$ = toObservable(this.totalOccurrenceId).pipe(
      startWith(openingId),
      distinctUntilChanged(),
      switchMap((occurrenceId, index) => this.dateFacts(occurrenceId, index === 0).pipe(map((facts) => ({ occurrenceId, facts })))),
      // The hosts and the guest-list flag stay from the previous date until the new read replaces them.
      scan((previous, { occurrenceId, facts }) => ({ occurrenceId, facts: { ...previous.facts, registrant_count: undefined, ...facts } }))
    );
    const dated$ = combineLatest([detail$.pipe(startWith(row.meeting)), facts$]).pipe(
      map(([meeting, { occurrenceId, facts }]) => {
        const { registrant_count: total = this.rowGuestTotal(occurrenceId), ...rest } = facts;
        // Keeps the same object when there is nothing to merge, so readers of the meeting do not re-run.
        const merged: Meeting = Object.keys(rest).length ? { ...meeting, ...rest } : meeting;
        return { occurrenceId, meeting: this.withGuestTotal(merged, total) };
      })
    );
    return toSignal(dated$, { initialValue: { occurrenceId: openingId, meeting: row.meeting } });
  }

  /**
   * The row's own invited total, when it counts the guests of `occurrenceId` (#7450).
   * @description On a recurring meeting only a page's own payload, marked by `can_view_guests`, counts the row's date; another
   * row's count may cover the whole series.
   */
  private rowGuestTotal(occurrenceId: string | null): number | undefined {
    const { meeting } = this.source.row;
    if (!meeting.recurrence) return meeting.registrant_count;
    const openingId = this.source.row.occurrence?.occurrence_id ?? this.source.row.occurrenceId;
    return occurrenceId === openingId && meeting.can_view_guests !== undefined ? meeting.registrant_count : undefined;
  }

  /** The meeting with the given invited total; the same object when it already has it. */
  private withGuestTotal(meeting: Meeting, total: number | undefined): Meeting {
    return meeting.registrant_count === total ? meeting : { ...meeting, registrant_count: total };
  }

  /** Whether another date's total is read once it is shown; an ended date counts its participants instead. */
  private readsGuestTotal(): boolean {
    return (this.organizer() || this.invited()) && this.state() !== 'ended';
  }

  /** The guest facts of one date, empty at first: its opening read, the delayed one after a recent save, and the ones after a change made here. */
  private dateFacts(occurrenceId: string | null, opening: boolean): Observable<Partial<Meeting>> {
    const row = this.source.row;
    // Registering, adding yourself, removing a guest or removing yourself here changes the total, so it is read again now and
    // after 1s, as `refreshParticipants` does (#7197, #7452).
    // The reads run in turn: a slow first read is not cancelled by the second, and cannot land after it (#7473).
    const refreshedFacts$ = this.guestFactsRefresh$.pipe(
      switchMap(() =>
        this.trackGuestFacts(
          timer(0, 1000).pipe(
            take(2),
            concatMap(() => this.readGuestFacts(row.meeting.id, occurrenceId))
          )
        )
      )
    );
    const reads = opening || this.readsGuestTotal();
    let first$: Observable<Partial<Meeting>> = EMPTY;
    if (opening) first$ = this.guestFacts(row.meeting, occurrenceId);
    else if (reads) first$ = this.readGuestFacts(row.meeting.id, occurrenceId);
    const openingFacts$ = first$.pipe(shareReplay({ bufferSize: 1, refCount: true }));
    // Guests invited in Edit meeting can index after these details open, so a recent save reads the total once more (#7452).
    // A change made here reads it again itself, so it ends that read; the opening one still fills in what a failed re-read lacks.
    const delayedFacts$ = concat(
      openingFacts$.pipe(ignoreElements()),
      timer(1000).pipe(switchMap(() => this.readGuestFacts(row.meeting.id, occurrenceId)))
    ).pipe(takeUntil(this.guestFactsRefresh$));
    const initialFacts$ = reads && this.composer.savedRecently(row.meeting.id) ? merge(openingFacts$, delayedFacts$) : openingFacts$;
    // A later read that omits a fact keeps the earlier one.
    const overlay = (reads$: Observable<Partial<Meeting>>): Observable<Partial<Meeting>> =>
      reads$.pipe(
        scan((facts: Partial<Meeting>, next: Partial<Meeting>): Partial<Meeting> => ({ ...facts, ...next }), {}),
        startWith({})
      );
    // Refreshed facts win whichever read lands last: a slow opening read only fills in what they lack (#7452).
    return combineLatest([overlay(this.trackGuestFacts(initialFacts$)), overlay(refreshedFacts$)]).pipe(
      map(([initial, refreshed]): Partial<Meeting> => ({ ...initial, ...refreshed }))
    );
  }

  /**
   * The invited total, host rows and guest-list eligibility of a list row without them, from the public detail (#6978).
   * @description Those reads are count-only and host-only, so the drawer shows them without loading the guest list. A failure keeps the row's data.
   * Only the opted-in detail sets `can_view_guests`, with the hosts it permits, so a row carrying just a count still reads the rest.
   */
  private guestFacts(meeting: Meeting, occurrenceId: string | null): Observable<Partial<Meeting>> {
    if (meeting.can_view_guests !== undefined || (!meeting.organizer && !meeting.invited)) return EMPTY;
    return this.readGuestFacts(meeting.id, occurrenceId);
  }

  /** Reads the count-only, host-only guest facts of a meeting, with the total of one date when given; a failure emits nothing, so the facts already shown stay. */
  private readGuestFacts(meetingId: string, occurrenceId: string | null): Observable<Partial<Meeting>> {
    // The narrower opt-in skips the join page's own RSVPs and timeline, which the drawer reads elsewhere.
    return this.meetingService.getPublicMeeting(meetingId, null, PUBLIC_MEETING_INCLUDE_GUEST_FACTS, occurrenceId).pipe(
      map((response): Partial<Meeting> => {
        const facts: Partial<Meeting> = {};
        // Only full-access tiers return the meeting itself rather than its anonymous copy.
        if (!response.full_access) return facts;
        const detail = response.meeting as Meeting;
        if (detail.registrant_count !== undefined) facts.registrant_count = detail.registrant_count;
        if (detail.roster_hosts !== undefined) facts.roster_hosts = detail.roster_hosts;
        if (detail.can_view_guests !== undefined) facts.can_view_guests = detail.can_view_guests;
        return facts;
      }),
      catchError((error: unknown) => {
        console.error(`Failed to load the guest facts of meeting ${meetingId} for its details drawer:`, error);
        return EMPTY;
      })
    );
  }

  /** Counts a read sequence as running from subscribe until it completes, fails or is replaced. */
  private trackGuestFacts(reads$: Observable<Partial<Meeting>>): Observable<Partial<Meeting>> {
    return defer(() => {
      this.guestFactsRuns.update((runs) => runs + 1);
      return reads$.pipe(finalize(() => this.guestFactsRuns.update((runs) => runs - 1)));
    });
  }

  private initShownRow(): Signal<MeetingHomeRow> {
    return computed(() => {
      const row = this.row();
      const occurrence = this.occurrence() ?? row.occurrence;
      // The title follows the refreshed meeting, unless the date has its own.
      const title = occurrence?.title || this.meeting().title;
      if (!occurrence || occurrence.occurrence_id === row.occurrenceId) return title === row.title ? row : { ...row, title };
      return {
        ...row,
        key: `${row.meeting.id}:${occurrence.occurrence_id}`,
        occurrence,
        title,
        occurrenceId: occurrence.occurrence_id,
        startTime: occurrence.start_time,
        durationMinutes: occurrence.duration || row.meeting.duration,
        // The row's answer belongs to its own date; another date's is not loaded.
        myRsvp: undefined,
      };
    });
  }

  private initState(): Signal<MeetingDetailsState> {
    return computed(() => {
      const row = this.shownRow();
      if (!row.startTime) return this.source.canJoin?.() ? 'soon' : 'far';
      return getMeetingDetailsState(row.startTime, row.durationMinutes, this.now(), {
        past: !this.occurrence() && isPastMeetingCalendarRow(row.meeting),
        earlyJoinMinutes: this.meeting().early_join_time_minutes,
      });
    });
  }

  private initPastMeetingId(): Signal<string | null> {
    return computed(() => {
      if (this.state() !== 'ended') return null;
      const row = this.row();
      const occurrence = this.occurrence();
      if (!occurrence) return this.rowPastMeetingId;
      const seriesId = isPastMeetingCalendarRow(row.meeting) ? row.meeting.meeting_id : row.meeting.id;
      return `${seriesId}-${Date.parse(occurrence.start_time)}`;
    });
  }

  private initRowPastMeetingId(): string {
    const row = this.source.row;
    return isPastMeetingCalendarRow(row.meeting) ? getPastMeetingResourceId(row.meeting) : `${row.meeting.id}-${Date.parse(row.startTime)}`;
  }

  private initPastGuestFacts(): Signal<Pick<PastMeeting, 'roster_hosts' | 'participant_count' | 'attended_count'> | null | undefined> {
    // The attendance card shares this detail even after Participants opens.
    const id = computed(() => (this.canViewGuests() ? this.pastMeetingId() : null));
    const version$ = toObservable(this.participantsVersion);
    const facts$ = toObservable(id).pipe(
      distinctUntilChanged(),
      switchMap((pastMeetingId) => {
        if (!pastMeetingId) return of(undefined);
        // A participant change, such as a reconcile, reloads them; the shown ones stay until the new ones arrive.
        return version$.pipe(
          switchMap((version) => {
            // The row's own date may already carry them, as on the past meeting page, until a change made here, or earlier in
            // this session (a reopened list row may still hold the cached counts from before it), makes them stale (#6979). A
            // page's row is the past detail it just read, so only a change made here makes it stale.
            const unchanged = !!this.source.pastDetailSupplied || !this.meetingService.changedPastMeetingIds().has(pastMeetingId);
            const ownDate = version === 0 && pastMeetingId === this.rowPastMeetingId && unchanged;
            const supplied = ownDate ? this.suppliedPastGuestFacts() : undefined;
            if (supplied) return of(supplied);
            // A list row carries the counts but never the hosts, so it reads the hosts alone rather than the whole list (#6979).
            const rowCounts = ownDate ? this.rowPastCounts() : undefined;
            const read$ = rowCounts
              ? this.meetingService.getPublicPastMeeting(pastMeetingId, PUBLIC_PAST_MEETING_INCLUDE_HOSTS)
              : this.meetingService.getPublicPastMeeting(pastMeetingId);
            return read$.pipe(
              map((response): Pick<PastMeeting, 'roster_hosts' | 'participant_count' | 'attended_count'> | null => {
                // Only full-access tiers return the record itself rather than its anonymous copy.
                if (!response.full_access) return null;
                const past = response.meeting as PastMeeting;
                return {
                  roster_hosts: past.roster_hosts,
                  ...(rowCounts ?? { participant_count: past.participant_count, attended_count: past.attended_count }),
                };
              }),
              catchError((error: unknown) => {
                console.error(`Failed to load the hosts and count of past meeting ${pastMeetingId} for its details drawer:`, error);
                return of(null);
              })
            );
          }),
          startWith(undefined)
        );
      })
    );
    return toSignal(facts$, { initialValue: undefined });
  }

  /**
   * Only a past row can seed participant hosts and both counts for its own date; live registrant hosts are not past facts.
   * @description A row that is the past detail itself, as on the meeting page, stands for that read even when it withholds the hosts (#6979).
   */
  private suppliedPastGuestFacts(): Pick<PastMeeting, 'roster_hosts' | 'participant_count' | 'attended_count'> | undefined {
    const meeting = this.meeting();
    const counts = this.rowPastCounts();
    if (!counts || !isPastMeetingCalendarRow(meeting)) return undefined;
    const { roster_hosts } = meeting;
    return roster_hosts !== undefined || this.source.pastDetailSupplied ? { roster_hosts, ...counts } : undefined;
  }

  /** A past row's own participant and attended counts, from the past detail or the past feed's summary; undefined unless both are known. */
  private rowPastCounts(): Pick<PastMeeting, 'participant_count' | 'attended_count'> | undefined {
    const meeting = this.meeting();
    if (!isPastMeetingCalendarRow(meeting)) return undefined;
    const participantCount = meeting.participant_count ?? meeting.attendance_summary?.invited;
    const attendedCount = meeting.attended_count ?? meeting.attendance_summary?.attended;
    return participantCount !== undefined && attendedCount !== undefined ? { participant_count: participantCount, attended_count: attendedCount } : undefined;
  }

  /** The meeting was deleted or the viewer lost access: close, say so and reload the list. */
  private closeUnavailable(): void {
    this.toast.show({
      variant: 'error',
      position: 'bottom-center',
      message: 'Meeting unavailable',
      description: 'This meeting was deleted or you no longer have access to it.',
    });
    this.userService.refreshUserMeetings();
    this.source.hostRef?.close();
  }

  /** Re-reads the time every 5s, and when the tab comes back, since background tabs freeze timers. Browser only. */
  private startClock(): void {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const visible$ = fromEvent(this.document, 'visibilitychange').pipe(filter(() => this.document.visibilityState === 'visible'));
    merge(interval(MEETING_CLOCK_TICK_MS), fromEvent(window, 'focus'), visible$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.tick.set(Date.now()));
  }
}
