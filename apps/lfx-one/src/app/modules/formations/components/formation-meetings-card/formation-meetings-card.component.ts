// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, DestroyRef, inject, input, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FORMATION_DETAIL_COPY, FORMATION_MEETINGS_CARD_LIMIT } from '@lfx-one/shared/constants';
import type { FormationMeetingsCardState, FormationPastMeetingView, FormationUpcomingMeetingView } from '@lfx-one/shared/interfaces';
import { buildFormationPastMeetings, buildFormationUpcomingMeetings } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, filter, forkJoin, map, of, startWith, switchMap } from 'rxjs';

/** How often the card re-evaluates Join and ended meetings against the clock. */
const CLOCK_TICK_MS = 30_000;

/**
 * Meetings card on the formation page (#6999 A2): the project's upcoming meetings (date and time in the viewer's zone, join and
 * details) and its recent past meetings (recording when one exists), capped, with a link to the project's meetings page.
 * Reads the existing project meeting reads once each (no per-row reads). Loaded after the first render in the browser, so the
 * server never formats a time in its own zone (NG0500).
 */
@Component({
  selector: 'lfx-formation-meetings-card',
  imports: [RouterLink, SkeletonModule],
  templateUrl: './formation-meetings-card.component.html',
})
export class FormationMeetingsCardComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectUid = input.required<string>();
  public readonly projectSlug = input.required<string>();

  protected readonly copy = FORMATION_DETAIL_COPY.meetings;
  protected readonly projectMeetingsPath = '/project/meetings';

  private readonly reload$ = new BehaviorSubject<void>(undefined);
  private readonly browserReady = signal(false);
  /** Ticks in the browser so Join appears when its window opens and ended rows drop, with no repeated read. */
  private readonly now = signal(Date.now());
  // Built once; they are only used after data has loaded in the browser, so the server never formats a time.
  private readonly dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  private readonly timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

  private readonly state: Signal<FormationMeetingsCardState> = this.initState();
  protected readonly loading = computed(() => this.state().loading);
  protected readonly upcoming: Signal<FormationUpcomingMeetingView[]> = computed(() => {
    this.now();
    return buildFormationUpcomingMeetings(this.state().upcoming ?? [], FORMATION_MEETINGS_CARD_LIMIT).map((row) => ({
      ...row,
      dateLabel: this.dateFormat.format(new Date(row.startTime)),
      timeLabel: this.timeFormat.format(new Date(row.startTime)),
    }));
  });
  protected readonly past: Signal<FormationPastMeetingView[]> = computed(() => {
    this.now();
    return buildFormationPastMeetings(this.state().past ?? [], FORMATION_MEETINGS_CARD_LIMIT).map((row) => ({
      ...row,
      dateLabel: this.dateFormat.format(new Date(row.startTime)),
    }));
  });
  protected readonly upcomingFailed = computed(() => !this.state().loading && this.state().upcoming === null);
  protected readonly pastFailed = computed(() => !this.state().loading && this.state().past === null);
  protected readonly projectMeetingsQueryParams = computed(() => ({ project: this.projectSlug() }));
  protected readonly showViewAll = computed(() => !this.loading() && (this.upcoming().length > 0 || this.past().length > 0));

  public constructor() {
    afterNextRender(() => {
      this.browserReady.set(true);
      const timer = setInterval(() => this.now.set(Date.now()), CLOCK_TICK_MS);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  protected onRetry(): void {
    this.reload$.next(undefined);
  }

  private initState(): Signal<FormationMeetingsCardState> {
    return toSignal(
      combineLatest([toObservable(this.projectUid), toObservable(this.browserReady).pipe(filter(Boolean)), this.reload$]).pipe(
        switchMap(([uid]) =>
          forkJoin({
            upcoming: this.meetingService.getUpcomingMeetingsForProject(uid).pipe(catchError(() => of(null))),
            // `sort=name_desc` is newest first: the meeting indexer sets the past meeting's sort name to its RFC3339 start time
            // (see `UserService.getUserLatestPastMeetings`). The page is a little over the cap so ended-only filtering and the
            // start_time re-sort still leave five rows.
            past: this.meetingService.getProjectPastMeetingsForHome(uid, '', undefined, FORMATION_MEETINGS_CARD_LIMIT * 2).pipe(
              map((page) => page.meetings),
              catchError(() => of(null))
            ),
          }).pipe(
            map((result): FormationMeetingsCardState => ({ loading: false, ...result })),
            startWith<FormationMeetingsCardState>({ loading: true, upcoming: null, past: null })
          )
        )
      ),
      { initialValue: { loading: true, upcoming: null, past: null } }
    );
  }
}
