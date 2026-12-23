// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Committee, MeetingHomeRow, PastMeeting } from '@lfx-one/shared/interfaces';
import { toPastMeetingHomeRow } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerService } from '../../../meetings/meeting-composer/meeting-composer.service';
import { MeetingsHomeDeleteService } from '../../../meetings/meetings-redesign/services/meetings-home-delete.service';
import { MeetingsHomeDetailsService } from '../../../meetings/meetings-redesign/services/meetings-home-details.service';
import { MeetingsHomeEditService } from '../../../meetings/meetings-redesign/services/meetings-home-edit.service';
import { MeetingsHomeStore } from '../../../meetings/meetings-redesign/services/meetings-home.store';
import { MEETINGS_HOME_COMMITTEE } from './committee-meetings-home.feed';
import { GroupMeetingSpotlightComponent } from './group-meeting-spotlight.component';

const COMMITTEE = { uid: 'c-1', project_uid: 'p-1', name: 'Steering' } as Committee;

const pastRow = (): MeetingHomeRow =>
  toPastMeetingHomeRow({
    id: 'm-1-occ',
    meeting_id: 'm-1',
    meeting_and_occurrence_id: 'm-1-occ',
    title: 'Steering sync',
    start_time: '2026-01-01T10:00:00Z',
    scheduled_start_time: '2026-01-01T10:00:00Z',
    scheduled_end_time: '2026-01-01T11:00:00Z',
    duration: 60,
    timezone: 'UTC',
    organizer: true,
    attendance_summary: { invited: 8, attended: 6 },
    committees: [],
    occurrences: [],
    sessions: [],
  } as unknown as PastMeeting) as MeetingHomeRow;

describe('GroupMeetingSpotlightComponent', () => {
  let store: Record<string, ReturnType<typeof signal> | ReturnType<typeof vi.fn>>;
  let saveCount: ReturnType<typeof signal<number>>;
  let refreshUserMeetings: ReturnType<typeof vi.fn>;
  let refreshUserPastMeetings: ReturnType<typeof vi.fn>;

  const render = async (state: Record<string, unknown> = {}): Promise<ComponentFixture<GroupMeetingSpotlightComponent>> => {
    for (const [name, value] of Object.entries(state)) (store[name] as ReturnType<typeof signal>).set(value);
    const fixture = TestBed.createComponent(GroupMeetingSpotlightComponent);
    fixture.componentRef.setInput('committee', COMMITTEE);
    await fixture.whenStable();
    return fixture;
  };
  const query = (fixture: ComponentFixture<GroupMeetingSpotlightComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => {
    store = {
      now: signal(new Date('2026-02-01T00:00:00Z')),
      upcomingLoading: signal(false),
      upcomingFailed: signal(false),
      nextCardRow: signal(null),
      concurrentNextRows: signal([]),
      nextCardIndex: signal(0),
      nextRowJoinable: signal(false),
      nextRowJoinUrl: signal(null),
      nextRowHostKey: signal(null),
      lastMeetingLoading: signal(false),
      lastMeetingFailed: signal(false),
      lastMeeting: signal(null),
      lastMeetingSummary: signal(null),
      lastMeetingRecordingUrl: signal(null),
      lastMeetingRecordingDeleted: signal(false),
      deletedArtifacts: signal(new Map()),
      stepNextCard: vi.fn(),
      applySummaryChange: vi.fn(),
      isArtifactDeleted: vi.fn(() => false),
      isRecordingLinkPending: vi.fn(() => false),
      selfInviteOf: vi.fn(() => undefined),
    };
    saveCount = signal(3);
    refreshUserMeetings = vi.fn();
    refreshUserPastMeetings = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigateByUrl: vi.fn(), navigate: vi.fn() } },
        { provide: UserService, useValue: { authenticated: signal(true), refreshUserMeetings, refreshUserPastMeetings } },
        { provide: MeetingComposerService, useValue: { saveCount } },
        { provide: MeetingService, useValue: { removedRegistrationMeetingIds: signal(new Set()) } },
      ],
    }).overrideComponent(GroupMeetingSpotlightComponent, {
      remove: { providers: [MeetingsHomeStore, MeetingsHomeDetailsService, MeetingsHomeEditService, MeetingsHomeDeleteService] },
      add: {
        providers: [
          { provide: MeetingsHomeStore, useValue: store },
          { provide: MeetingsHomeDetailsService, useValue: { open: vi.fn() } },
          { provide: MeetingsHomeEditService, useValue: { isChecking: () => false } },
          { provide: MeetingsHomeDeleteService, useValue: {} },
        ],
      },
    });
  });

  it('hides both cards when the group has no meetings, and feeds the store its group', async () => {
    const fixture = await render();

    expect(query(fixture, 'group-spotlight')).toBeNull();
    expect(query(fixture, 'group-spotlight-next-empty')).toBeNull();
    expect(query(fixture, 'group-spotlight-last-empty')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).classList).toContain('hidden');
    expect(fixture.debugElement.injector.get(MEETINGS_HOME_COMMITTEE)()).toBe(COMMITTEE);
  });

  it('refetches both feeds after a composer save, not for the count replayed on mount', async () => {
    const fixture = await render();
    expect(refreshUserMeetings).not.toHaveBeenCalled();

    saveCount.set(4);
    await fixture.whenStable();

    expect(refreshUserMeetings).toHaveBeenCalledTimes(1);
    expect(refreshUserPastMeetings).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when both feeds failed', async () => {
    const fixture = await render({ upcomingFailed: true, lastMeetingFailed: true });

    expect(query(fixture, 'group-spotlight')).toBeNull();
    expect(query(fixture, 'group-spotlight-next-empty')).toBeNull();
  });

  it('shows both card skeletons while loading', async () => {
    const fixture = await render({ upcomingLoading: true, lastMeetingLoading: true });

    expect(query(fixture, 'meetings-home-next-card-loading')).toBeTruthy();
    expect(query(fixture, 'meetings-home-last-card-loading')).toBeTruthy();
    expect(query(fixture, 'group-spotlight-next-empty')).toBeNull();
  });

  it('hides a failed feed and keeps the empty state of the other', async () => {
    const fixture = await render({ upcomingFailed: true });

    expect(query(fixture, 'group-spotlight-next')).toBeNull();
    expect(query(fixture, 'group-spotlight-last-empty')?.textContent).toContain('Past meetings and their recordings will appear here.');
  });

  it('shows the Last card without its attendance block', async () => {
    const fixture = await render({ lastMeeting: pastRow() });

    expect(query(fixture, 'meetings-home-last-card')).toBeTruthy();
    expect(query(fixture, 'meetings-home-last-card-attendance')).toBeNull();
    expect(query(fixture, 'group-spotlight-next-empty')).toBeTruthy();
  });
});
