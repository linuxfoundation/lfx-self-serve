// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MEETINGS_HOME_DEFAULT_FILTERS } from '@lfx-one/shared/constants';
import { RecurrenceType } from '@lfx-one/shared/enums';
import { Committee, Meeting } from '@lfx-one/shared/interfaces';
import { isMeetingStillUpcoming } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MeetingService } from '@services/meeting.service';
import { SurveyService } from '@services/survey.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerService } from '../../../meetings/meeting-composer/meeting-composer.service';
import { MeetingsHomeDeleteService } from '../../../meetings/meetings-redesign/services/meetings-home-delete.service';
import { MeetingsHomeDetailsService } from '../../../meetings/meetings-redesign/services/meetings-home-details.service';
import { MeetingsHomeEditService } from '../../../meetings/meetings-redesign/services/meetings-home-edit.service';
import { MeetingsHomeStore } from '../../../meetings/meetings-redesign/services/meetings-home.store';
import { MEETINGS_HOME_COMMITTEE } from '../group-meeting-spotlight/committee-meetings-home.feed';
import { GroupMeetingsComponent } from './group-meetings.component';

const COMMITTEE = { uid: 'c-1', project_uid: 'p-1', name: 'Steering' } as Committee;

// Asserts state without compiling the tab's template; its providers come from the test module.
@Component({ selector: 'lfx-test-group-meetings', template: '' })
class TestGroupMeetingsComponent extends GroupMeetingsComponent {}

describe('GroupMeetingsComponent', () => {
  let store: Record<string, WritableSignal<unknown> | ReturnType<typeof vi.fn>>;
  let getPastMeetingsByCommittee: ReturnType<typeof vi.fn>;

  const render = async (
    state: Record<string, unknown> = {},
    canEdit = false,
    initialTimeFilter: 'upcoming' | 'past' = 'upcoming'
  ): Promise<ComponentFixture<GroupMeetingsComponent>> => {
    for (const [name, value] of Object.entries(state)) (store[name] as WritableSignal<unknown>).set(value);
    // FullCalendar's styles resolve at compile time.
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(GroupMeetingsComponent);
    fixture.componentRef.setInput('committee', COMMITTEE);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.componentRef.setInput('initialTimeFilter', initialTimeFilter);
    await fixture.whenStable();
    return fixture;
  };
  const renderState = async (upcomingRows: unknown[], meetings: Meeting[] = []): Promise<TestGroupMeetingsComponent> => {
    (store['upcomingRows'] as WritableSignal<unknown>).set(upcomingRows);
    TestBed.configureTestingModule({
      providers: [
        { provide: MeetingsHomeStore, useValue: store },
        { provide: DialogService, useValue: { open: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(TestGroupMeetingsComponent);
    fixture.componentRef.setInput('committee', COMMITTEE);
    fixture.componentRef.setInput('meetings', meetings);
    await fixture.whenStable();
    return fixture.componentInstance;
  };
  const query = (fixture: ComponentFixture<GroupMeetingsComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => {
    getPastMeetingsByCommittee = vi.fn(() => NEVER);
    store = {
      loading: signal(false),
      failed: signal(false),
      tab: signal('upcoming'),
      search: signal(''),
      filters: signal(MEETINGS_HOME_DEFAULT_FILTERS),
      tabRows: signal([]),
      filteredRows: signal([]),
      upcomingRows: signal([]),
      upcomingLoading: signal(false),
      upcomingFailed: signal(false),
      groups: signal([]),
      hasActiveQuery: signal(false),
      pastQueryPending: signal(false),
      pastPageFailed: signal(false),
      hasMore: signal(false),
      visibleCount: signal(20),
      setTab: vi.fn(),
      setSearch: vi.fn(),
      setFilters: vi.fn(),
      clearFilter: vi.fn(),
      resetFilters: vi.fn(),
      retry: vi.fn(),
      retryPastPage: vi.fn(),
      loadMore: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [GroupMeetingsComponent],
      providers: [
        { provide: Router, useValue: { navigate: vi.fn(), navigateByUrl: vi.fn() } },
        { provide: UserService, useValue: { refreshUserMeetings: vi.fn(), refreshUserPastMeetings: vi.fn() } },
        { provide: MeetingComposerService, useValue: { saveCount: signal(0), open: vi.fn() } },
        { provide: MeetingService, useValue: { getPastMeetingsByCommittee } },
        // Never answers, so the calendar stays on its skeleton and FullCalendar isn't rendered.
        { provide: VoteService, useValue: { getVotesByCommittee: vi.fn(() => NEVER) } },
        { provide: SurveyService, useValue: { getSurveysByCommittee: vi.fn(() => NEVER) } },
        { provide: CommitteeService, useValue: { fetchCommittee: vi.fn(() => NEVER) } },
        { provide: LensService, useValue: { activeLens: signal('project') } },
      ],
    }).overrideComponent(GroupMeetingsComponent, {
      set: {
        providers: [
          { provide: DialogService, useValue: { open: vi.fn() } },
          { provide: MEETINGS_HOME_COMMITTEE, useValue: signal(COMMITTEE) },
          { provide: MeetingsHomeStore, useValue: store },
          { provide: MeetingsHomeDetailsService, useValue: {} },
          { provide: MeetingsHomeEditService, useValue: {} },
          { provide: MeetingsHomeDeleteService, useValue: {} },
        ],
      },
    });
  });

  it('shows the upcoming empty state, Subscribe for everyone and Schedule Meeting only for editors', async () => {
    const fixture = await render();

    expect(query(fixture, 'group-meetings-empty-upcoming')?.textContent).toContain('No upcoming meetings');
    expect(query(fixture, 'group-meetings-subscribe')).toBeTruthy();
    expect(query(fixture, 'group-meetings-schedule')).toBeNull();
    expect(fixture.debugElement.injector.get(MEETINGS_HOME_COMMITTEE)()).toBe(COMMITTEE);
    expect(store['setTab']).toHaveBeenCalledWith('upcoming');

    const editor = await render({}, true);
    expect(query(editor, 'group-meetings-schedule')).toBeTruthy();
  });

  it('shows no results with a reset under a past search, and a Past chip', async () => {
    const fixture = await render({ tab: 'past', hasActiveQuery: true, search: 'zzz' });

    expect(query(fixture, 'group-meetings-no-results')).toBeTruthy();
    expect(query(fixture, 'group-meetings-empty-past')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Past');

    query(fixture, 'group-meetings-no-results-reset')?.querySelector('button')?.click();
    expect(store['setTab']).toHaveBeenLastCalledWith('upcoming');
    expect(store['clearFilter']).toHaveBeenCalledWith('meetingType');
    expect(store['setSearch']).toHaveBeenCalledWith('');
  });

  it('retries a failed list', async () => {
    const fixture = await render({ failed: true });

    query(fixture, 'group-meetings-retry')?.querySelector('button')?.click();
    expect(store['retry']).toHaveBeenCalled();
  });

  it('swaps the list for the calendar and its legend, without search', async () => {
    const fixture = await render();
    fixture.componentInstance.viewMode.set('calendar');
    await fixture.whenStable();

    expect(query(fixture, 'group-meetings-calendar-view')?.textContent).toContain('Vote');
    expect(query(fixture, 'group-meetings-calendar-loading')).toBeTruthy();
    expect(query(fixture, 'group-meetings-empty-upcoming')).toBeNull();
    expect(fixture.nativeElement.querySelector('input[type="search"]')).toBeNull();
  });

  it("draws the list rows' meetings on the calendar, a series with no saved dates included, not the page's v1 input", async () => {
    const DAY_MS = 86_400_000;
    const series = {
      id: 'series',
      title: 'Weekly sync',
      start_time: new Date(Date.now() - 365 * DAY_MS).toISOString(),
      duration: 30,
      timezone: 'UTC',
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      occurrences: [],
    } as unknown as Meeting;
    const ended = { id: 'ended', title: 'Kickoff', start_time: new Date(Date.now() - 2 * DAY_MS).toISOString(), duration: 60 } as Meeting;
    // v1's filter drops the series, which is the gap the list's rows close.
    expect(isMeetingStillUpcoming(series)).toBe(false);

    const rowDate = { occurrence_id: 'next', start_time: new Date(Date.now() + DAY_MS).toISOString(), duration: 30 };
    const component = await renderState([{ meeting: series, occurrence: rowDate }, { meeting: series }], [ended]);

    expect(component.upcomingMeetings().map((meeting) => meeting.id)).toEqual(['series']);
    // No saved occurrences: the calendar expands the rule itself, as v1's does.
    expect(component.upcomingMeetings()[0].occurrences).toEqual([]);
    expect(component.calendarEvents().every((event) => event.extendedProps?.['meetingId'] === 'series')).toBe(true);
    expect(component.calendarEvents().some((event) => Date.parse(event.start as string) > Date.now())).toBe(true);
  });

  it("adds the list rows' dates a series' saved occurrences lack, so a stale cache still shows upcoming dates", async () => {
    const DAY_MS = 86_400_000;
    const pastStart = new Date(Date.now() - 7 * DAY_MS).toISOString();
    const nextStart = new Date(Date.now() + 7 * DAY_MS).toISOString();
    const series = {
      id: 'series',
      title: 'Weekly sync',
      start_time: pastStart,
      duration: 30,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      occurrences: [{ occurrence_id: 'past', start_time: pastStart, duration: 30 }],
    } as unknown as Meeting;

    const component = await renderState([{ meeting: series, occurrence: { occurrence_id: 'next', start_time: nextStart, duration: 30 } }]);
    const starts = component.calendarEvents().map((event) => event.start);

    expect(starts).toEqual(expect.arrayContaining([pastStart, nextStart]));
  });

  it("shows the calendar's retry when the upcoming meetings fail to load", async () => {
    const fixture = await render({ upcomingFailed: true });
    fixture.componentInstance.viewMode.set('calendar');
    await fixture.whenStable();

    query(fixture, 'group-meetings-calendar-retry')?.querySelector('button')?.click();
    expect(store['retry']).toHaveBeenCalled();
  });

  it('opens a past link on the store Past list without loading the v1 past list', async () => {
    await render({}, false, 'past');

    expect(store['setTab']).toHaveBeenCalledWith('past');
    expect(getPastMeetingsByCommittee).not.toHaveBeenCalled();
  });

  it('keeps the type filter when the time filter changes', async () => {
    const fixture = await render({ filters: { ...MEETINGS_HOME_DEFAULT_FILTERS, meetingType: 'Board' } });
    const component = fixture.componentInstance as unknown as { onTime(time: string): void };

    component.onTime('past');

    expect(store['setTab']).toHaveBeenCalledWith('past');
    expect(store['setFilters']).toHaveBeenCalledWith({ ...MEETINGS_HOME_DEFAULT_FILTERS, meetingType: 'Board' });
  });

  it('filters by the API casing of a meeting type and names it on the chip', async () => {
    const fixture = await render({ filters: { ...MEETINGS_HOME_DEFAULT_FILTERS, meetingType: 'Board' } });
    const component = fixture.componentInstance as unknown as { onType(type: string): void; typeOptions: { value: string }[] };

    expect(component.typeOptions.map((option) => option.value)).toContain('Board');
    component.onType('Board');

    expect(store['setFilters']).toHaveBeenCalledWith({ ...MEETINGS_HOME_DEFAULT_FILTERS, meetingType: 'Board' });
    expect(fixture.nativeElement.textContent).toContain('Type:');
    expect(fixture.nativeElement.textContent).toContain('Board');
  });

  it('re-creates the load-more trigger when a past page adds rows, not only when the page count grows', async () => {
    // jsdom has no IntersectionObserver.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe = vi.fn();
        public disconnect = vi.fn();
      }
    );
    const fixture = await render({ tabRows: [{}], filteredRows: [{}], hasMore: true, groups: [] });
    const trigger = (): Element | null => fixture.nativeElement.querySelector('[data-testid="group-meetings-list"] > span[aria-hidden="true"]');
    const before = trigger();

    (store['filteredRows'] as WritableSignal<unknown>).set([{}, {}]);
    await fixture.whenStable();

    expect(before).toBeTruthy();
    expect(trigger()).not.toBe(before);
    fixture.destroy();
    vi.unstubAllGlobals();
  });
});
