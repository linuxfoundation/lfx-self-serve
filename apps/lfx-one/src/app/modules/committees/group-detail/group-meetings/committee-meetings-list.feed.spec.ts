// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MEETINGS_HOME_NO_PAST_FILTERS } from '@lfx-one/shared/constants';
import { Committee, PastMeeting } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { firstValueFrom, of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MEETINGS_HOME_COMMITTEE } from '../group-meeting-spotlight/committee-meetings-home.feed';
import { CommitteeMeetingsListFeed } from './committee-meetings-list.feed';

const ended = { id: 'a', scheduled_start_time: '2026-01-10T10:00:00Z', scheduled_end_time: '2026-01-10T11:00:00Z' } as PastMeeting;
const running = {
  id: 'b',
  scheduled_start_time: new Date(Date.now() - 60_000).toISOString(),
  scheduled_end_time: new Date(Date.now() + 3_600_000).toISOString(),
} as PastMeeting;

describe('CommitteeMeetingsListFeed', () => {
  it('pages the group past meetings with search and type on the server, leaving out running ones', async () => {
    const getProjectPastMeetingsForHome = vi.fn(() => of({ meetings: [running, ended], pageToken: 'next' }));
    TestBed.configureTestingModule({
      providers: [
        CommitteeMeetingsListFeed,
        { provide: MEETINGS_HOME_COMMITTEE, useValue: signal({ uid: 'c-1', project_uid: 'p-1' } as Committee) },
        { provide: MeetingService, useValue: { getProjectPastMeetingsForHome } },
        { provide: UserService, useValue: { meetingFeedIdentity: signal('viewer'), meetingsRefresh$: new Subject(), pastMeetingsRefresh$: new Subject() } },
      ],
    });
    const feed = TestBed.inject(CommitteeMeetingsListFeed);

    const page = await firstValueFrom(feed.past('sync', { ...MEETINGS_HOME_NO_PAST_FILTERS, meetingType: 'Board' }, 'tok'));

    expect(feed.pagedPast).toBe(true);
    expect(page).toEqual({ meetings: [ended], pageToken: 'next' });
    expect(getProjectPastMeetingsForHome).toHaveBeenCalledWith(
      'p-1',
      'sync',
      'tok',
      undefined,
      { includeSubProjects: true, rootOnly: true, committeeUid: 'c-1' },
      ['meeting_type:Board']
    );
    expect(await firstValueFrom(feed.latestPast())).toEqual([]);
    expect(feed.lastMeetingCard).toBe(false);
  });
});
