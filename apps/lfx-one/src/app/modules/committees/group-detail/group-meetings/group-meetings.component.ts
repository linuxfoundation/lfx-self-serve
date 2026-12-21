// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, ElementRef, inject, Injector, input, PLATFORM_ID, Signal, signal, viewChild, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { GROUP_MEETING_TIME_OPTIONS, GROUP_MEETING_VIEWS, MEETING_TYPE_OPTIONS } from '@lfx-one/shared/constants';
import { Committee, GroupListFilterChip, Meeting, TimeFilter } from '@lfx-one/shared/interfaces';
import { FullCalendarComponent } from '@app/shared/components/fullcalendar/fullcalendar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UserService } from '@services/user.service';
import { DialogService } from 'primeng/dynamicdialog';
import { distinctUntilChanged, EMPTY, Observable, skip, switchMap } from 'rxjs';

import { MeetingComposerService } from '../../../meetings/meeting-composer/meeting-composer.service';
import { MeetingsDayGroupComponent } from '../../../meetings/meetings-redesign/components/meetings-day-group/meetings-day-group.component';
import { MeetingsHomeDeleteService } from '../../../meetings/meetings-redesign/services/meetings-home-delete.service';
import { MeetingsHomeDetailsService } from '../../../meetings/meetings-redesign/services/meetings-home-details.service';
import { MeetingsHomeEditService } from '../../../meetings/meetings-redesign/services/meetings-home-edit.service';
import { MeetingsHomeFeed } from '../../../meetings/meetings-redesign/services/meetings-home-feed';
import { MeetingsHomeStore } from '../../../meetings/meetings-redesign/services/meetings-home.store';
import { CommitteeMeetingsComponent } from '../../components/committee-meetings/committee-meetings.component';
import { MEETINGS_HOME_COMMITTEE } from '../group-meeting-spotlight/committee-meetings-home.feed';
import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';
import { CommitteeMeetingsListFeed } from './committee-meetings-list.feed';

/**
 * Meetings tab of the redesigned group page: the meetings home rows in a list, or v1's calendar with vote and survey deadlines.
 * @description The list reads the meetings home store over the group; calendar, Subscribe and Schedule Meeting stay v1's.
 */
@Component({
  selector: 'lfx-group-meetings',
  imports: [
    FullCalendarComponent,
    GroupListToolbarComponent,
    MeetingsDayGroupComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSkeletonComponent,
  ],
  providers: [
    DialogService,
    // Resolved on first read: the store is created while this component is still being constructed.
    {
      provide: MEETINGS_HOME_COMMITTEE,
      useFactory: (): Signal<Committee> => {
        const injector = inject(Injector);
        return computed(() => injector.get(GroupMeetingsComponent).committee());
      },
    },
    { provide: MeetingsHomeFeed, useClass: CommitteeMeetingsListFeed },
    MeetingsHomeStore,
    MeetingsHomeEditService,
    MeetingsHomeDeleteService,
    MeetingsHomeDetailsService,
  ],
  templateUrl: './group-meetings.component.html',
  // The rows size their buttons by this container, as on the Meetings page.
  host: { class: 'block @container' },
})
export class GroupMeetingsComponent extends CommitteeMeetingsComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly loadMoreTrigger = viewChild<ElementRef<HTMLElement>>('loadMoreTrigger');
  /** The day list; the group page reads it to tell when a day heading is stuck. */
  public readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** Where the day headings stick: below the group page's sticky header. */
  public readonly stickyTop = input<number>(0);
  protected readonly store = inject(MeetingsHomeStore);
  // The list reads the store, so v1's own past list never loads.
  public override readonly timeFilter: WritableSignal<TimeFilter> = signal<TimeFilter>('upcoming');
  // The calendar draws the list's upcoming meetings and dates, so a series with no saved dates shows on both.
  public override readonly upcomingMeetings: Signal<Meeting[]> = this.initListMeetings();

  protected readonly views = GROUP_MEETING_VIEWS;
  protected readonly timeOptions = GROUP_MEETING_TIME_OPTIONS;
  // The API's own casing (`Board`): past pages filter on the exact value.
  protected readonly typeOptions = MEETING_TYPE_OPTIONS;
  protected readonly skeletonRows = [0, 1, 2, 3];
  protected readonly chips: Signal<GroupListFilterChip[]> = this.initChips();
  protected readonly tabEmpty: Signal<boolean> = computed(
    // A paged past search runs on the server, so its empty rows under a query are no results, not an empty tab.
    () =>
      !this.store.loading() &&
      this.store.tabRows().length === 0 &&
      !(this.store.tab() === 'past' && (this.store.hasActiveQuery() || this.store.pastQueryPending()))
  );
  protected readonly noResults: Signal<boolean> = computed(
    () => !this.store.loading() && !this.tabEmpty() && this.store.filteredRows().length === 0 && !(this.store.tab() === 'past' && this.store.pastQueryPending())
  );

  public constructor() {
    super();
    // A link to past meetings (e.g. a brief source) opens the Past list.
    toObservable(this.initialTimeFilter)
      .pipe(takeUntilDestroyed())
      .subscribe((time) => this.store.setTab(time));
    const userService = inject(UserService);
    // Row menus' Edit and Duplicate save in place, so refetch; skip(1) drops the replayed count.
    toObservable(inject(MeetingComposerService).saveCount)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        userService.refreshUserMeetings();
        userService.refreshUserPastMeetings();
      });
    this.initLoadMore();
  }

  protected onView(view: string | null): void {
    if (view === 'list' || view === 'calendar') this.viewMode.set(view);
  }

  protected onTime(time: string | null): void {
    this.setTime(time === 'past' ? 'past' : 'upcoming');
  }

  protected onType(type: string | null): void {
    this.store.setFilters({ ...this.store.filters(), meetingType: type || null });
  }

  protected removeChip(key: string): void {
    if (key === 'time') this.setTime('upcoming');
    else if (key === 'meetingType') this.store.clearFilter('meetingType');
  }

  /** Resets type and time; search stays, as the toolbar's Reset only covers filters. */
  protected resetFilters(): void {
    this.store.setTab('upcoming');
    this.store.clearFilter('meetingType');
  }

  /** The no-results Reset: filters and search, so every meeting shows. */
  protected clearAll(): void {
    this.resetFilters();
    this.store.setSearch('');
  }

  /** Switches between Upcoming and Past, keeping the type filter the store's tab switch clears. */
  private setTime(time: TimeFilter): void {
    const { meetingType } = this.store.filters();
    this.store.setTab(time);
    if (meetingType) this.store.setFilters({ ...this.store.filters(), meetingType });
  }

  /** The list rows' meetings, one per id; a series with saved occurrences also gets the row dates they lack. */
  private initListMeetings(): Signal<Meeting[]> {
    return computed(() => {
      const meetings = new Map<string, Meeting>();
      for (const row of this.store.upcomingRows()) {
        const meeting = meetings.get(row.meeting.id) ?? row.meeting;
        const occurrence = row.occurrence;
        // A series with no saved occurrences is left to expand its own rule, as on v1's calendar.
        const saved =
          !occurrence ||
          !row.meeting.occurrences?.length ||
          (meeting.occurrences ?? []).some((o) => Date.parse(o.start_time) === Date.parse(occurrence.start_time));
        meetings.set(meeting.id, saved ? meeting : { ...meeting, occurrences: [...(meeting.occurrences ?? []), occurrence] });
      }
      return [...meetings.values()];
    });
  }

  private initChips(): Signal<GroupListFilterChip[]> {
    return computed(() => {
      const chips: GroupListFilterChip[] = [];
      const type = this.store.filters().meetingType;
      if (type) chips.push({ key: 'meetingType', prefix: 'Type:', label: MEETING_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type });
      if (this.store.tab() === 'past') chips.push({ key: 'time', prefix: 'Time:', label: 'Past' });
      return chips;
    });
  }

  /** Shows the next page once the trigger, the list's last 280px, scrolls into view; a new page re-creates it. */
  private initLoadMore(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    toObservable(this.loadMoreTrigger)
      .pipe(
        distinctUntilChanged(),
        switchMap((trigger) =>
          trigger
            ? new Observable<void>((subscriber) => {
                const observer = new IntersectionObserver((entries) => {
                  if (entries.some((entry) => entry.isIntersecting)) subscriber.next();
                });
                observer.observe(trigger.nativeElement);
                return () => observer.disconnect();
              })
            : EMPTY
        ),
        takeUntilDestroyed()
      )
      .subscribe(() => this.store.loadMore());
  }
}
