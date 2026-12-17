// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { Component, computed, DestroyRef, inject, input, linkedSignal, output, signal, Signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { GROUP_RECENT_ACTIVITY_LIMIT, PAST_MEETING_SORT } from '@lfx-one/shared/constants';
import { ActivityFeedItem, Committee, GroupActivityRow, GroupRecentActivityState, PastMeeting } from '@lfx-one/shared/interfaces';
import { assertNeverSilent, isValidUrl } from '@lfx-one/shared/utils';
import { SurveyResultsDrawerComponent } from '@app/modules/surveys/components/survey-results-drawer/survey-results-drawer.component';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, distinctUntilChanged, EMPTY, filter, map, of, skip, startWith, switchMap, take } from 'rxjs';

import { toGroupActivityRows, toVisibleActivityItems } from '../../utils/group-activity.util';
import { GroupActivityTimelineComponent } from '../group-activity-timeline/group-activity-timeline.component';
import { GroupAllActivityComponent } from '../group-all-activity/group-all-activity.component';

/** Activity tab's Recent activity: the latest 10 rows, with the full feed in a lazy-loading drawer. */
@Component({
  selector: 'lfx-group-recent-activity',
  imports: [
    GroupActivityTimelineComponent,
    GroupAllActivityComponent,
    SurveyResultsDrawerComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiSkeletonComponent,
  ],
  templateUrl: './group-recent-activity.component.html',
})
export class GroupRecentActivityComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly meetingService = inject(MeetingService);
  private readonly drawer = inject(UiDrawerService);
  private readonly router = inject(Router);

  public readonly committee = input.required<Committee>();
  /** Visitors see only past meetings (public calendar) and documents, as in the v1 overview. */
  public readonly visitor = input<boolean>(false);
  public readonly roleLoading = input<boolean>(true);
  public readonly canEdit = input<boolean>(false);
  public readonly tabNavigated = output<string>();

  protected readonly surveyDrawerVisible = signal(false);
  protected readonly selectedSurveyId = signal<string | null>(null);
  /** Frozen when the drawer opens, so a silent role refresh can't load member-only rows into it. */
  protected readonly drawerVisitor = signal(true);

  protected readonly pastMeetingsById: Signal<ReadonlyMap<string, PastMeeting>> = this.initPastMeetingsById();
  protected readonly state: Signal<GroupRecentActivityState> = this.initState();
  protected readonly rows: Signal<GroupActivityRow[]> = computed(() => toGroupActivityRows(this.state().items, this.pastMeetingsById()));
  protected readonly emptyDescription: Signal<string> = this.initEmptyDescription();

  /** Last visitor value seen with the role loaded; a silent role refresh briefly reads as a member. */
  private readonly settledVisitor: Signal<boolean> = linkedSignal<{ visitor: boolean; roleLoading: boolean }, boolean>({
    source: () => ({ visitor: this.visitor(), roleLoading: this.roleLoading() }),
    computation: (current, previous) => (current.roleLoading ? (previous?.value ?? true) : current.visitor),
  });
  private readonly allActivityDrawer = viewChild.required<TemplateRef<unknown>>('allActivityDrawer');
  private drawerRef: DialogRef | null = null;

  public constructor() {
    // The drawer belongs to one group and to this tab.
    inject(DestroyRef).onDestroy(() => this.drawerRef?.close());
    toObservable(computed(() => this.committee().uid))
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed())
      .subscribe(() => this.drawerRef?.close());
  }

  protected openAll(): void {
    if (this.drawerRef) return;
    this.drawerVisitor.set(this.settledVisitor());
    const ref = this.drawer.open(this.allActivityDrawer());
    this.drawerRef = ref;
    ref.closed.pipe(take(1)).subscribe(() => {
      if (this.drawerRef === ref) this.drawerRef = null;
    });
  }

  /** A drawer row closes the drawer first, so a survey drawer or a new page isn't hidden behind it. */
  protected selectFromDrawer(item: ActivityFeedItem): void {
    const ref = this.drawerRef;
    ref?.close();
    // The survey drawer would open under the closing overlay; links stay synchronous for popup permission.
    if (ref && item.action.kind === 'survey-drawer') {
      ref.closed.pipe(take(1)).subscribe(() => this.select(item));
      return;
    }
    this.select(item);
  }

  /** Same targets as the v1 overview's activity rows. */
  protected select(item: ActivityFeedItem): void {
    const { action } = item;
    switch (action.kind) {
      case 'past-meeting':
        void this.router.navigate(['/meetings', action.meetingId], action.password ? { queryParams: { password: action.password } } : {});
        break;
      case 'vote-drawer':
        void this.router.navigate(['/votes', action.voteUid]);
        break;
      case 'survey-drawer':
        this.selectedSurveyId.set(action.surveyUid);
        this.surveyDrawerVisible.set(true);
        break;
      case 'external-url':
        if (isValidUrl(action.url)) window.open(action.url, '_blank', 'noopener,noreferrer');
        break;
      case 'tab':
        this.tabNavigated.emit(action.tab);
        break;
      default:
        // Server-fed: an unknown kind from a newer server no-ops instead of throwing from a click.
        assertNeverSilent(action);
    }
  }

  private initState(): Signal<GroupRecentActivityState> {
    const loading: GroupRecentActivityState = { loading: true, failed: false, items: [], hasMore: false };
    return toSignal(
      toObservable(computed(() => ({ committee: this.committee(), roleLoading: this.roleLoading(), visitor: this.visitor() }))).pipe(
        distinctUntilChanged((a, b) => a.committee.uid === b.committee.uid && a.roleLoading === b.roleLoading && a.visitor === b.visitor),
        // Wait for the role, so a member never briefly gets the visitor-filtered feed.
        switchMap(({ committee, roleLoading, visitor }) =>
          roleLoading
            ? EMPTY
            : this.committeeService.getCommitteeActivityPage(committee.uid, GROUP_RECENT_ACTIVITY_LIMIT).pipe(
                map(
                  (page): GroupRecentActivityState => ({
                    loading: false,
                    failed: false,
                    items: toVisibleActivityItems(page.data, committee, visitor),
                    hasMore: !!page.page_token,
                  })
                ),
                catchError(() => of<GroupRecentActivityState>({ loading: false, failed: true, items: [], hasMore: false })),
                startWith(loading)
              )
        )
      ),
      { initialValue: loading }
    );
  }

  /** v1 overview copy: visitors are told only what they can see. */
  private initEmptyDescription(): Signal<string> {
    return computed(() => {
      if (!this.visitor()) return 'Recent meetings, votes, surveys, and documents will appear here.';
      return this.committee().calendar?.public ? 'Recent meetings and documents will appear here.' : 'Recent documents will appear here.';
    });
  }

  // shortcut: the v1 overview on this tab fetches the same list. revisit: when the Activity tab drops the v1 overview.
  private initPastMeetingsById(): Signal<ReadonlyMap<string, PastMeeting>> {
    return toSignal(
      toObservable(computed(() => this.committee().uid)).pipe(
        distinctUntilChanged(),
        filter(Boolean),
        switchMap((uid) =>
          // MeetingService already logs a failure and returns an empty list.
          this.meetingService
            .getPastMeetingsByCommittee(uid, PAST_MEETING_SORT.NAME_DESC)
            .pipe(map((meetings): ReadonlyMap<string, PastMeeting> => new Map(meetings.map((meeting) => [meeting.id, meeting]))))
        )
      ),
      { initialValue: new Map<string, PastMeeting>() }
    );
  }
}
