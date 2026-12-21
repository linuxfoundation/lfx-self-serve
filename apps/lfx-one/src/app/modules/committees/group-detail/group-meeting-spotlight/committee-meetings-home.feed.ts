// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, InjectionToken, Signal, signal } from '@angular/core';
import { LATEST_PAST_MEETINGS_FETCH_SIZE, LATEST_PAST_MEETINGS_RETURN_LIMIT } from '@lfx-one/shared/constants';
import {
  Committee,
  Meeting,
  MeetingProjectQueryOptions,
  MeetingRollupFilterOptions,
  MeetingsHomePastFilters,
  MeetingsHomePastPage,
  PastMeeting,
} from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { map, Observable, of, startWith, switchMap } from 'rxjs';

import { endedPastMeetings, MeetingsHomeFeed } from '../../../meetings/meetings-redesign/services/meetings-home-feed';

/** The group whose meetings {@link CommitteeMeetingsHomeFeed} reads. */
export const MEETINGS_HOME_COMMITTEE = new InjectionToken<Signal<Committee>>('MEETINGS_HOME_COMMITTEE');

/**
 * One group's meetings, for the Next and Last meeting cards on its page.
 * @description Reads the group's project with the roll-up group filter, so rows carry the same RSVP, artifact and
 * attendance fields as the meetings home. {@link past} stays empty unless a subclass turns on {@link pagedPast}.
 */
@Injectable()
export class CommitteeMeetingsHomeFeed extends MeetingsHomeFeed {
  private readonly userService = inject(UserService);
  private readonly meetingService = inject(MeetingService);
  private readonly committee = inject(MEETINGS_HOME_COMMITTEE);

  public readonly key: Signal<string> = computed(() => `${this.userService.meetingFeedIdentity()}\0${this.committee().uid}`);
  public readonly scope = 'project';
  public readonly showsProject: Signal<boolean> = signal(false);
  public readonly pagedPast: boolean = false;
  public readonly upcomingRefresh$: Observable<void> = this.userService.meetingsRefresh$;
  public readonly pastRefresh$: Observable<void> = this.userService.pastMeetingsRefresh$;

  public upcoming(): Observable<Meeting[]> {
    return this.upcomingRefresh$.pipe(
      startWith(undefined),
      switchMap(() => this.meetingService.getProjectMeetingsForHome(this.committee().project_uid, this.scopeOptions()))
    );
  }

  /** Paged past meetings for a list that pages them; the Activity cards have none. */
  public past(search: string, filters: MeetingsHomePastFilters, pageToken?: string): Observable<MeetingsHomePastPage> {
    if (!this.pagedPast) return of({ meetings: [] });
    const clauses = filters.meetingType ? [`meeting_type:${filters.meetingType}`] : [];
    return this.meetingService
      .getProjectPastMeetingsForHome(this.committee().project_uid, search, pageToken, undefined, this.scopeOptions(), clauses)
      .pipe(map((page) => ({ ...page, meetings: endedPastMeetings(page.meetings) })));
  }

  /** The group's few most recent ended meetings, newest first. */
  public latestPast(): Observable<PastMeeting[]> {
    return this.pastRefresh$.pipe(
      startWith(undefined),
      switchMap(() => this.recentPast())
    );
  }

  public recentPast(): Observable<PastMeeting[]> {
    return this.meetingService
      .getProjectPastMeetingsForHome(this.committee().project_uid, '', undefined, LATEST_PAST_MEETINGS_FETCH_SIZE, this.scopeOptions())
      .pipe(map((page) => endedPastMeetings(page.meetings).slice(0, LATEST_PAST_MEETINGS_RETURN_LIMIT)));
  }

  public filterOptions(): Observable<MeetingRollupFilterOptions> {
    return of({ projects: [], groups: [], complete: false });
  }

  private scopeOptions(): MeetingProjectQueryOptions {
    return { includeSubProjects: true, rootOnly: true, committeeUid: this.committee().uid };
  }
}
