// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Provider, signal, Signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  Meeting,
  MeetingProjectQueryOptions,
  MeetingRollupFilterOptions,
  MeetingsHomePastFilters,
  MeetingsHomePastPage,
  PastMeeting,
} from '@lfx-one/shared/interfaces';
import { parseToInt } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { map, Observable, of, startWith, switchMap, tap } from 'rxjs';

/**
 * Where the meetings home reads its meetings from: the viewer's own meetings (Me lens) or one project's.
 * @description Edits, deletes and RSVPs refresh through {@link UserService}'s refresh streams: the upcoming and latest past
 * feeds re-emit on them, and the store reloads a paged past feed from its first page.
 */
export abstract class MeetingsHomeFeed {
  /** Changes with the viewer or the scope; the store reloads its feeds and resets search and filters when it does. */
  public abstract readonly key: Signal<string>;
  /** `me` lists the viewer's meetings across projects; `project` a project's or foundation's, with its sub-projects. */
  public abstract readonly scope: 'me' | 'project';
  /** Rows name their project: across projects, and on a foundation or a project with sub-projects; not on a lone project's. */
  public abstract readonly showsProject: Signal<boolean>;
  /** Past meetings come a page at a time and are searched on the server. */
  public abstract readonly pagedPast: boolean;
  /** The page shows a Last meeting card, so the ended-date poll's records update it too. */
  public readonly lastMeetingCard: boolean = true;
  public abstract readonly upcomingRefresh$: Observable<void>;
  public abstract readonly pastRefresh$: Observable<void>;
  public abstract upcoming(): Observable<Meeting[]>;
  /** Past meetings, most recent first; `search`, `filters` and `pageToken` apply only when {@link pagedPast} is true. */
  public abstract past(search: string, filters: MeetingsHomePastFilters, pageToken?: string): Observable<MeetingsHomePastPage>;
  /** The few most recent past meetings, for the Last meeting card. */
  public abstract latestPast(): Observable<PastMeeting[]>;
  /** The few most recent past meetings with artifacts and attendance, read fresh on every call, for the ended-date poll. */
  public abstract recentPast(): Observable<PastMeeting[]>;
  /** The projects and groups in scope (groups with their categories), for the project filters; none in the Me lens. */
  public abstract filterOptions(): Observable<MeetingRollupFilterOptions>;
}

/** The viewer's meetings across every project, loaded whole. */
@Injectable()
export class UserMeetingsHomeFeed extends MeetingsHomeFeed {
  private readonly userService = inject(UserService);

  public readonly key: Signal<string> = this.userService.meetingFeedIdentity;
  public readonly scope = 'me';
  public readonly showsProject: Signal<boolean> = signal(true);
  public readonly pagedPast = false;
  public readonly upcomingRefresh$: Observable<void> = this.userService.meetingsRefresh$;
  public readonly pastRefresh$: Observable<void> = this.userService.pastMeetingsRefresh$;

  public upcoming(): Observable<Meeting[]> {
    return this.userService.getUserMeetings({ includeAttendance: true });
  }

  public past(): Observable<MeetingsHomePastPage> {
    return this.userService.getUserPastMeetings({ includeArtifactsAndAttendance: true }).pipe(map((meetings) => ({ meetings })));
  }

  public latestPast(): Observable<PastMeeting[]> {
    return this.userService.getUserLatestPastMeetings();
  }

  public recentPast(): Observable<PastMeeting[]> {
    return this.userService.getUserLatestPastMeetingsWithDetails();
  }

  public filterOptions(): Observable<MeetingRollupFilterOptions> {
    return of({ projects: [], groups: [], complete: false });
  }
}

/**
 * Every meeting of the active foundation or project and its sub-projects, as the viewer can see them.
 * @description Past meetings are paged; meetings still running are left out of them, as the user feed's server does.
 */
@Injectable()
export class ProjectMeetingsHomeFeed extends MeetingsHomeFeed {
  private readonly userService = inject(UserService);
  private readonly meetingService = inject(MeetingService);
  private readonly projectContext = inject(ProjectContextService);

  public readonly key: Signal<string> = computed(
    () => `${this.userService.meetingFeedIdentity()}\0${this.projectContext.activeContextUid()}\0${this.projectContext.isFoundationContext()}`
  );
  public readonly scope = 'project';
  /** Projects in the active tree, from its roll-up filter options; 0 until they load or when they fail. */
  private readonly treeSize = signal(0);
  /** Projects on the loaded upcoming and past meetings of one feed key, so a failed roll-up still shows sub-project names. */
  private readonly rowProjects = signal<{ key: string; uids: ReadonlySet<string> }>({ key: '', uids: new Set() });
  /** Rows name their project on a foundation, or on a project with sub-projects. */
  public readonly showsProject: Signal<boolean> = computed(() => {
    const seen = this.rowProjects();
    return this.projectContext.isFoundationContext() || this.treeSize() > 1 || (seen.key === this.key() && seen.uids.size > 1);
  });
  public readonly pagedPast = true;
  public override readonly lastMeetingCard = false;
  public readonly upcomingRefresh$: Observable<void> = this.userService.meetingsRefresh$;
  public readonly pastRefresh$: Observable<void> = this.userService.pastMeetingsRefresh$;

  public upcoming(): Observable<Meeting[]> {
    return this.followRefresh(this.upcomingRefresh$, (projectUid, options) => this.meetingService.getProjectMeetingsForHome(projectUid, options), []).pipe(
      tap((meetings) => this.noteProjects(meetings))
    );
  }

  public past(search: string, filters: MeetingsHomePastFilters, pageToken?: string): Observable<MeetingsHomePastPage> {
    const projectUid = this.projectContext.activeContextUid();
    if (!projectUid) return of({ meetings: [] });
    const clauses = filters.meetingType ? [`meeting_type:${filters.meetingType}`] : [];
    return this.meetingService.getProjectPastMeetingsForHome(projectUid, search, pageToken, undefined, this.pastScopeOptions(filters), clauses).pipe(
      map((page) => ({ ...page, meetings: endedPastMeetings(page.meetings) })),
      tap((page) => this.noteProjects(page.meetings))
    );
  }

  // shortcut: the project lens has no Last meeting card, so nothing loads. revisit: when its right column shows one.
  public latestPast(): Observable<PastMeeting[]> {
    return of([]);
  }

  /** A full first page, since the past index also lists meetings still running, which can push an ended one down. */
  public recentPast(): Observable<PastMeeting[]> {
    const projectUid = this.projectContext.activeContextUid();
    if (!projectUid) return of([]);
    return this.meetingService
      .getProjectPastMeetingsForHome(projectUid, '', undefined, undefined, this.scopeOptions())
      .pipe(map((page) => endedPastMeetings(page.meetings)));
  }

  /** Errors yield no options (the service logs them), so the filters fall back to the rows. */
  public filterOptions(): Observable<MeetingRollupFilterOptions> {
    this.treeSize.set(0);
    const projectUid = this.projectContext.activeContextUid();
    if (!projectUid) return of({ projects: [], groups: [], complete: false });
    return this.meetingService.getRollupFilterOptions(projectUid).pipe(tap((options) => this.treeSize.set(options.projects.length)));
  }

  /** Foundations and projects alike list their sub-projects' meetings too (#7245). */
  private scopeOptions(): MeetingProjectQueryOptions {
    return { includeSubProjects: true };
  }

  /** The roll-up query, narrowed to the picked project, group and group type. */
  private pastScopeOptions({ projectUid, committeeUid, groupType }: MeetingsHomePastFilters): MeetingProjectQueryOptions {
    return { includeSubProjects: true, ...(projectUid && { projectUids: [projectUid] }), committeeUid, groupType };
  }

  /** Adds the meetings' projects to those seen under the current feed key, starting afresh when the key changed. */
  private noteProjects(meetings: Pick<Meeting, 'project_uid'>[]): void {
    const key = this.key();
    const uids = meetings.map((meeting) => meeting.project_uid).filter((uid): uid is string => !!uid);
    this.rowProjects.update((seen) => ({ key, uids: new Set([...(seen.key === key ? seen.uids : []), ...uids]) }));
  }

  /** Loads now and again on every refresh, as the user feed's shared streams do. */
  private followRefresh<T>(
    refresh$: Observable<void>,
    load: (projectUid: string, options: MeetingProjectQueryOptions) => Observable<T>,
    empty: T
  ): Observable<T> {
    return refresh$.pipe(
      startWith(undefined),
      switchMap(() => {
        const projectUid = this.projectContext.activeContextUid();
        return projectUid ? load(projectUid, this.scopeOptions()) : of(empty);
      })
    );
  }
}

/** Past meetings that have ended: the past index also lists meetings still running. */
export function endedPastMeetings(meetings: PastMeeting[]): PastMeeting[] {
  const now = Date.now();
  return meetings.filter((meeting) => {
    const end = effectiveEndMs(meeting);
    return end !== null && end < now;
  });
}

/** Scheduled end, else start plus duration; null when neither can be read. */
function effectiveEndMs(meeting: PastMeeting): number | null {
  const scheduledEnd = meeting.scheduled_end_time ? Date.parse(meeting.scheduled_end_time) : NaN;
  if (!Number.isNaN(scheduledEnd)) return scheduledEnd;
  const start = Date.parse(meeting.scheduled_start_time || meeting.start_time);
  const duration = parseToInt(meeting.duration);
  return Number.isNaN(start) || duration === undefined ? null : start + duration * 60_000;
}

/**
 * `/project/meetings` and `/foundation/meetings` read that project's meetings; the flat `/meetings` reads the viewer's.
 * @description Chosen from the route's `lens` data, as the page's gate is, not from the active lens, which can lag a deep link.
 */
export function provideMeetingsHomeFeed(): Provider[] {
  return [
    UserMeetingsHomeFeed,
    ProjectMeetingsHomeFeed,
    {
      provide: MeetingsHomeFeed,
      useFactory: (): MeetingsHomeFeed => {
        const lens = inject(ActivatedRoute)
          .snapshot.pathFromRoot.map((route) => route.data?.['lens'])
          .find(Boolean);
        return lens === 'project' || lens === 'foundation' ? inject(ProjectMeetingsHomeFeed) : inject(UserMeetingsHomeFeed);
      },
    },
  ];
}
