// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, inject, input, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FORMATION_DETAIL_COPY, FORMATION_MEETINGS_CARD_LIMIT } from '@lfx-one/shared/constants';
import type { FormationPastMeetingRow, FormationUpcomingMeetingRow } from '@lfx-one/shared/interfaces';
import { buildFormationPastMeetings, buildFormationUpcomingMeetings } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, filter, forkJoin, map, of, startWith, switchMap } from 'rxjs';

interface MeetingsCardState {
  loading: boolean;
  upcoming: FormationUpcomingMeetingRow[] | null;
  past: FormationPastMeetingRow[] | null;
}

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

  public readonly projectUid = input.required<string>();
  public readonly projectSlug = input.required<string>();

  protected readonly copy = FORMATION_DETAIL_COPY.meetings;
  protected readonly projectMeetingsPath = '/project/meetings';

  private readonly reload$ = new BehaviorSubject<void>(undefined);
  private readonly browserReady = signal(false);

  private readonly state: Signal<MeetingsCardState> = this.initState();
  protected readonly loading = computed(() => this.state().loading);
  protected readonly upcoming = computed(() => this.state().upcoming ?? []);
  protected readonly past = computed(() => this.state().past ?? []);
  protected readonly upcomingFailed = computed(() => !this.state().loading && this.state().upcoming === null);
  protected readonly pastFailed = computed(() => !this.state().loading && this.state().past === null);
  protected readonly projectMeetingsQueryParams = computed(() => ({ project: this.projectSlug() }));
  protected readonly showViewAll = computed(() => !this.loading() && (this.upcoming().length > 0 || this.past().length > 0));

  public constructor() {
    afterNextRender(() => this.browserReady.set(true));
  }

  protected onRetry(): void {
    this.reload$.next(undefined);
  }

  /** "Tue, Dec 15" in the viewer's locale and zone. */
  protected dateLabel(iso: string): string {
    return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso));
  }

  /** "3:00 PM PST" in the viewer's zone. */
  protected timeLabel(iso: string): string {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  }

  private initState(): Signal<MeetingsCardState> {
    return toSignal(
      combineLatest([toObservable(this.projectUid), toObservable(this.browserReady).pipe(filter(Boolean)), this.reload$]).pipe(
        switchMap(([uid]) =>
          forkJoin({
            upcoming: this.meetingService.getUpcomingMeetingsForProject(uid, FORMATION_MEETINGS_CARD_LIMIT * 4).pipe(
              map((meetings) => buildFormationUpcomingMeetings(meetings, FORMATION_MEETINGS_CARD_LIMIT)),
              catchError(() => of(null))
            ),
            past: this.meetingService.getProjectPastMeetingsForHome(uid, '', undefined, FORMATION_MEETINGS_CARD_LIMIT * 2).pipe(
              map((page) => buildFormationPastMeetings(page.meetings, FORMATION_MEETINGS_CARD_LIMIT)),
              catchError(() => of(null))
            ),
          }).pipe(
            map((result): MeetingsCardState => ({ loading: false, ...result })),
            startWith<MeetingsCardState>({ loading: true, upcoming: null, past: null })
          )
        )
      ),
      { initialValue: { loading: true, upcoming: null, past: null } }
    );
  }
}
