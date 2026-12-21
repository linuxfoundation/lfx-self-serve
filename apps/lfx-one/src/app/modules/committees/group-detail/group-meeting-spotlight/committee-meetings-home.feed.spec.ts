// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LATEST_PAST_MEETINGS_FETCH_SIZE, MEETINGS_HOME_NO_PAST_FILTERS } from '@lfx-one/shared/constants';
import { Committee, PastMeeting } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { firstValueFrom, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeMeetingsHomeFeed, MEETINGS_HOME_COMMITTEE } from './committee-meetings-home.feed';

const ended = (id: string, day = 10): PastMeeting =>
  ({ id, scheduled_start_time: `2026-01-${day}T10:00:00Z`, scheduled_end_time: `2026-01-${day}T11:00:00Z` }) as PastMeeting;
const running = (id: string): PastMeeting =>
  ({
    id,
    scheduled_start_time: new Date(Date.now() - 60_000).toISOString(),
    scheduled_end_time: new Date(Date.now() + 3_600_000).toISOString(),
  }) as PastMeeting;

describe('CommitteeMeetingsHomeFeed', () => {
  let committee: ReturnType<typeof signal<Committee>>;
  let pastRefresh$: Subject<void>;
  let meetingService: { getProjectMeetingsForHome: ReturnType<typeof vi.fn>; getProjectPastMeetingsForHome: ReturnType<typeof vi.fn> };
  let feed: CommitteeMeetingsHomeFeed;
  const scope = { includeSubProjects: true, rootOnly: true, committeeUid: 'c-1' };

  beforeEach(() => {
    TestBed.resetTestingModule();
    committee = signal({ uid: 'c-1', project_uid: 'p-1' } as Committee);
    pastRefresh$ = new Subject<void>();
    meetingService = {
      getProjectMeetingsForHome: vi.fn(() => of([{ id: 'm-1' }])),
      getProjectPastMeetingsForHome: vi.fn(() => of({ meetings: [running('m-9:1'), ...['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ended(id, 20 - i))] })),
    };
    TestBed.configureTestingModule({
      providers: [
        CommitteeMeetingsHomeFeed,
        { provide: MEETINGS_HOME_COMMITTEE, useValue: committee },
        { provide: MeetingService, useValue: meetingService },
        {
          provide: UserService,
          useValue: { meetingFeedIdentity: signal('viewer'), meetingsRefresh$: new Subject<void>(), pastMeetingsRefresh$: pastRefresh$ },
        },
      ],
    });
    feed = TestBed.inject(CommitteeMeetingsHomeFeed);
  });

  it('reads the group project with the group filter, and keys on the viewer and the group', async () => {
    expect(await firstValueFrom(feed.upcoming())).toEqual([{ id: 'm-1' }]);
    expect(meetingService.getProjectMeetingsForHome).toHaveBeenCalledWith('p-1', scope);
    expect(feed.key()).toBe('viewer\0c-1');

    committee.set({ uid: 'c-2', project_uid: 'p-2' } as Committee);
    expect(feed.key()).toBe('viewer\0c-2');
  });

  it('keeps the five most recent ended meetings for the Last card, and reloads on a past refresh', async () => {
    const seen: string[][] = [];
    const subscription = feed.latestPast().subscribe((meetings) => seen.push(meetings.map((meeting) => meeting.id)));
    pastRefresh$.next();
    subscription.unsubscribe();

    expect(seen).toEqual([
      ['a', 'b', 'c', 'd', 'e'],
      ['a', 'b', 'c', 'd', 'e'],
    ]);
    expect(meetingService.getProjectPastMeetingsForHome).toHaveBeenCalledWith('p-1', '', undefined, LATEST_PAST_MEETINGS_FETCH_SIZE, scope);
  });

  it('polls the same five most recent ended meetings once, for the ended-date poll', async () => {
    await expect(firstValueFrom(feed.recentPast())).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'a' })]));
    expect((await firstValueFrom(feed.recentPast())).map((meeting) => meeting.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(feed.lastMeetingCard).toBe(true);
  });

  it('has no past list and no filter options', async () => {
    expect(await firstValueFrom(feed.past('', MEETINGS_HOME_NO_PAST_FILTERS))).toEqual({ meetings: [] });
    expect(await firstValueFrom(feed.filterOptions())).toEqual({ projects: [], groups: [], complete: false });
  });
});
