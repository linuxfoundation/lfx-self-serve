// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import {
  Meeting,
  MeetingHomeRow,
  MeetingOccurrence,
  MeetingRsvp,
  PastMeeting,
  PublicMeetingResponse,
  PublicPastMeetingResponse,
} from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingDetailsContext } from './meeting-details.context';
import { MeetingDetailsSource } from './meeting-details.source';

const START = '2050-01-01T09:00:00.000Z';
const NEXT: MeetingOccurrence = { occurrence_id: '2525245200', title: '', start_time: '2050-01-08T09:00:00.000Z', duration: 45 } as MeetingOccurrence;
const MEETING = { id: 'mtg-1', title: 'Synthetic sync', duration: 30, invited: true } as Meeting;
const PAST = { id: 'past-1', meeting_id: 'mtg-1', title: 'Synthetic sync', scheduled_start_time: START, duration: 30 } as unknown as PastMeeting;

function buildRow(meeting: Meeting): MeetingHomeRow {
  return { key: meeting.id, meeting, occurrence: null, title: meeting.title, occurrenceId: null, startTime: START, durationMinutes: 30 };
}

describe('MeetingDetailsContext', () => {
  let detail: ReturnType<typeof vi.fn>;
  let publicMeeting: ReturnType<typeof vi.fn>;
  let publicMeeting$: Observable<PublicMeetingResponse> = EMPTY;
  let publicPastMeeting: ReturnType<typeof vi.fn>;
  let publicPastMeeting$: Observable<PublicPastMeetingResponse> = EMPTY;
  let toast: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let refreshUserMeetings: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn<(row: MeetingHomeRow) => void>>;
  const upcomingRows = signal<MeetingHomeRow[]>([]);
  const authenticated = signal(true);
  let sourceExtras: Partial<MeetingDetailsSource> = {};
  const now = signal(new Date('2049-12-31T09:00:00.000Z'));
  /** A composer save made just before the drawer opens. */
  let lastSave: Parameters<MeetingComposerService['notifySaved']>[0] = null;
  const confirmedRsvps = signal<MeetingRsvp[]>([]);
  let registrants: ReturnType<typeof vi.fn>;
  const changedPastMeetingIds = signal<ReadonlySet<string>>(new Set());

  const create = (row: MeetingHomeRow, detail$: Observable<Meeting> = of(row.meeting), hosted = true): MeetingDetailsContext => {
    detail = vi.fn().mockReturnValue(detail$);
    publicMeeting = vi.fn().mockReturnValue(publicMeeting$);
    publicPastMeeting = vi.fn().mockReturnValue(publicPastMeeting$);
    toast = vi.fn();
    close = vi.fn();
    refreshUserMeetings = vi.fn();
    registrants = vi.fn().mockReturnValue(of([]));
    open = vi.fn<(row: MeetingHomeRow) => void>();
    const hostRef = hosted ? ({ close } as unknown as DialogRef) : null;
    const source: MeetingDetailsSource = { row, tab: 'agenda', now, upcomingRows, hostRef, open, applySummaryChange: vi.fn(), ...sourceExtras };
    TestBed.configureTestingModule({
      providers: [
        MeetingDetailsContext,
        { provide: MeetingDetailsSource, useValue: source },
        {
          provide: MeetingService,
          useValue: {
            getMeetingDetail: detail,
            getPublicMeeting: publicMeeting,
            getPublicPastMeeting: publicPastMeeting,
            getMeetingRegistrants: registrants,
            getMyMeetingRegistrants: registrants,
            clearRemovedRegistration: vi.fn(),
            removedRegistrationMeetingIds: signal(new Set<string>()),
            changedPastMeetingIds,
            markPastMeetingParticipantsChanged: vi.fn((id: string) => changedPastMeetingIds.update((ids) => new Set(ids).add(id))),
          },
        },
        {
          provide: UserService,
          useValue: {
            authenticated,
            refreshUserMeetings,
            refreshUserPastMeetings: vi.fn(),
            confirmedMeetingRsvps: () => confirmedRsvps(),
            isMeetingRsvpCurrent: () => true,
          },
        },
        { provide: UiToastService, useValue: { show: toast } },
      ],
    });
    if (lastSave) TestBed.inject(MeetingComposerService).notifySaved(lastSave);
    return TestBed.inject(MeetingDetailsContext);
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    now.set(new Date('2049-12-31T09:00:00.000Z'));
    upcomingRows.set([]);
    authenticated.set(true);
    changedPastMeetingIds.set(new Set());
    sourceExtras = {};
    lastSave = null;
    confirmedRsvps.set([]);
    publicMeeting$ = EMPTY;
    publicPastMeeting$ = EMPTY;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.useRealTimers());

  it('replaces the row data with the fresh detail and reads invited from it', () => {
    const context = create(buildRow(MEETING), of({ ...MEETING, title: 'Renamed', invited: false }));

    expect(context.meeting().title).toBe('Renamed');
    expect(context.shownRow().title).toBe('Renamed');
    expect(context.invited()).toBe(false);
  });

  describe('guest roster', () => {
    it('serves the RSVP section and the Guests tab from one request for the same date', () => {
      const context = create(buildRow(MEETING));
      const seen: number[] = [];

      context.guestRoster('mtg-1', true, undefined, true).subscribe((rows) => seen.push(rows.length));
      context.guestRoster('mtg-1', true, undefined, true).subscribe((rows) => seen.push(rows.length));

      expect(registrants).toHaveBeenCalledTimes(1);
      expect(registrants).toHaveBeenCalledWith('mtg-1', true, undefined, false, true);
      expect(seen).toEqual([0, 0]);
    });

    it('asks again for another date, after a participants change, and after a failure', () => {
      const context = create(buildRow(MEETING));
      context.guestRoster('mtg-1', true, undefined, true).subscribe();
      context.guestRoster('mtg-1', true, NEXT.occurrence_id, false).subscribe();
      expect(registrants).toHaveBeenCalledTimes(2);

      context.participantsVersion.update((version) => version + 1);
      context.guestRoster('mtg-1', true, NEXT.occurrence_id, false).subscribe();
      expect(registrants).toHaveBeenCalledTimes(3);

      registrants.mockReturnValueOnce(throwError(() => new Error('down')));
      context.participantsVersion.update((version) => version + 1);
      context.guestRoster('mtg-1', true, NEXT.occurrence_id, false).subscribe({ error: () => undefined });
      context.guestRoster('mtg-1', true, NEXT.occurrence_id, false).subscribe();
      expect(registrants).toHaveBeenCalledTimes(5);
    });
  });

  describe('guest facts for a list row (#6978)', () => {
    const HOST = { host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host', email: 'host@acme.example', avatar_url: null };
    const SHARED = { ...MEETING, meeting_type: 'Technical', show_meeting_attendees: true, visibility: 'private' } as Meeting;
    const respondWith = (meeting: Partial<Meeting>, fullAccess = true): Observable<PublicMeetingResponse> =>
      of({ meeting: meeting as Meeting, project: {} as PublicMeetingResponse['project'], full_access: fullAccess, can_join: false });

    it('merges the count, hosts and guest-list flag from the public detail without loading the guest list', () => {
      publicMeeting$ = respondWith({ ...SHARED, title: 'Public copy', registrant_count: 6, roster_hosts: [HOST], can_view_guests: true });
      const context = create(buildRow(SHARED));

      expect(publicMeeting).toHaveBeenCalledWith('mtg-1', null, 'guest_facts', null);
      expect(context.meeting().registrant_count).toBe(6);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      // Only the guest facts come from it; the signed-in detail keeps the rest.
      expect(context.meeting().title).toBe('Synthetic sync');
      expect(context.canViewGuests()).toBe(true);
    });

    it('hides the guests from a verified-alias-only invitee until they register in the drawer', () => {
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 6, can_view_guests: false });
      const context = create(buildRow(SHARED));

      expect(context.meeting().registrant_count).toBe(6);
      expect(context.canViewGuests()).toBe(false);
      context.markRegistered();
      expect(context.canViewGuests()).toBe(true);
    });

    it('skips the read when the row supplies the facts, or the viewer neither organizes nor is invited', () => {
      create(buildRow({ ...SHARED, registrant_count: 2, can_view_guests: true }));
      expect(publicMeeting).not.toHaveBeenCalled();

      TestBed.resetTestingModule();
      create(buildRow({ ...SHARED, invited: false }));
      expect(publicMeeting).not.toHaveBeenCalled();
    });

    it('still reads the hosts and guest-list flag when the row carries only a count', () => {
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 3, roster_hosts: [HOST], can_view_guests: true });
      const context = create(buildRow({ ...SHARED, registrant_count: 2 }));

      expect(publicMeeting).toHaveBeenCalledWith('mtg-1', null, 'guest_facts', null);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      expect(context.meeting().can_view_guests).toBe(true);
    });

    it('keeps the row data when the read fails or returns the anonymous copy', () => {
      publicMeeting$ = throwError(() => new HttpErrorResponse({ status: 500 }));
      const failed = create(buildRow(SHARED));
      expect(failed.meeting().registrant_count).toBeUndefined();
      expect(failed.loadError()).toBe(false);
      expect(failed.canViewGuests()).toBe(true);

      TestBed.resetTestingModule();
      publicMeeting$ = respondWith({ title: 'Synthetic sync', registrant_count: 9 } as Partial<Meeting>, false);
      expect(create(buildRow(SHARED)).meeting().registrant_count).toBeUndefined();
    });

    // #7197: registering from the drawer adds the viewer to the total, which indexes shortly after.
    it('reads the total again now and after 1s once the viewer registers, without loading the guest list', () => {
      vi.useFakeTimers();
      const context = create(buildRow({ ...SHARED, invited: false }));
      expect(publicMeeting).not.toHaveBeenCalled();
      publicMeeting.mockReturnValueOnce(respondWith({ ...SHARED, registrant_count: 6, can_view_guests: true }));
      publicMeeting.mockReturnValueOnce(respondWith({ ...SHARED, registrant_count: 7, can_view_guests: true }));

      context.markRegistered();
      vi.advanceTimersByTime(0);
      expect(publicMeeting).toHaveBeenCalledTimes(1);
      expect(publicMeeting).toHaveBeenLastCalledWith('mtg-1', null, 'guest_facts', null);
      expect(context.meeting().registrant_count).toBe(6);

      vi.advanceTimersByTime(1000);
      expect(publicMeeting).toHaveBeenCalledTimes(2);
      expect(context.meeting().registrant_count).toBe(7);
      vi.advanceTimersByTime(5000);
      expect(publicMeeting).toHaveBeenCalledTimes(2);
      // The guest list loads only once Guests is opened; registering leaves the tab where it was.
      expect(context.canViewGuests()).toBe(true);
      expect(context.tab()).toBe('agenda');
      expect(context.guestsRequested()).toBe(false);
    });

    it('lets a slow first refreshed read finish instead of cancelling it at 1s (#7473)', () => {
      vi.useFakeTimers();
      const context = create(buildRow({ ...SHARED, invited: false }));
      const slow = new Subject<PublicMeetingResponse>();
      publicMeeting.mockReturnValueOnce(slow);
      publicMeeting.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

      context.markRegistered();
      vi.advanceTimersByTime(1000);
      // The second read waits for the first rather than cancelling it.
      expect(publicMeeting).toHaveBeenCalledTimes(1);
      expect(slow.observed).toBe(true);

      slow.next({
        meeting: { ...SHARED, registrant_count: 6, can_view_guests: true },
        project: {} as PublicMeetingResponse['project'],
        full_access: true,
        can_join: false,
      });
      slow.complete();
      expect(publicMeeting).toHaveBeenCalledTimes(2);
      // The failed second read keeps the first read's total.
      expect(context.meeting().registrant_count).toBe(6);
    });

    it('reads the total of an invited row again after a registration', () => {
      vi.useFakeTimers();
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: false });
      const context = create(buildRow(SHARED));
      expect(context.meeting().registrant_count).toBe(4);
      publicMeeting.mockReturnValue(respondWith({ ...SHARED, registrant_count: 5, can_view_guests: true }));

      context.markRegistered();
      vi.advanceTimersByTime(1000);

      expect(publicMeeting).toHaveBeenCalledTimes(3);
      expect(context.meeting().registrant_count).toBe(5);
      expect(context.meeting().can_view_guests).toBe(true);
    });

    it('keeps the total when a refreshed read fails', () => {
      vi.useFakeTimers();
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true });
      const context = create(buildRow(SHARED));
      publicMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      context.markRegistered();
      vi.advanceTimersByTime(1000);

      expect(context.meeting().registrant_count).toBe(4);
      expect(context.meeting().can_view_guests).toBe(true);
    });

    // #7452: removing a guest, removing yourself and adding yourself change the total too.
    it.each(['refreshGuestTotal', 'refreshParticipants'] as const)(
      'reads the total again now and after 1s on %s, without loading the guest list',
      (trigger) => {
        vi.useFakeTimers();
        publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true });
        const context = create(buildRow(SHARED));
        expect(publicMeeting).toHaveBeenCalledTimes(1);
        publicMeeting.mockReturnValueOnce(respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true }));
        publicMeeting.mockReturnValueOnce(respondWith({ ...SHARED, registrant_count: 3, can_view_guests: true }));

        context[trigger]();
        vi.advanceTimersByTime(0);
        expect(publicMeeting).toHaveBeenCalledTimes(2);
        expect(publicMeeting).toHaveBeenLastCalledWith('mtg-1', null, 'guest_facts', null);
        expect(context.meeting().registrant_count).toBe(4);

        vi.advanceTimersByTime(1000);
        expect(context.meeting().registrant_count).toBe(3);
        vi.advanceTimersByTime(5000);
        expect(publicMeeting).toHaveBeenCalledTimes(3);
        expect(registrants).not.toHaveBeenCalled();
      }
    );

    it('keeps the total when the read after a guest change fails', () => {
      vi.useFakeTimers();
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true });
      const context = create(buildRow(SHARED));
      publicMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      context.refreshGuestTotal();
      vi.advanceTimersByTime(1000);

      expect(publicMeeting).toHaveBeenCalledTimes(3);
      expect(context.meeting().registrant_count).toBe(4);
      expect(context.loadError()).toBe(false);
    });

    it.each(['refreshGuestTotal', 'refreshParticipants'] as const)('does not read the live total on %s once the date has ended', (trigger) => {
      vi.useFakeTimers();
      const context = create(buildRow({ ...SHARED, registrant_count: 4, can_view_guests: true }));
      now.set(new Date('2050-01-02T09:00:00.000Z'));
      expect(context.state()).toBe('ended');

      context[trigger]();
      vi.advanceTimersByTime(1000);

      expect(publicMeeting).not.toHaveBeenCalled();
    });

    it('reads the total once more, 1s after opening, when the meeting was just saved in the composer', () => {
      vi.useFakeTimers();
      lastSave = { mode: 'edit', meetingUid: 'mtg-1' };
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 5, can_view_guests: true });
      const context = create(buildRow({ ...SHARED, registrant_count: 4, can_view_guests: true }));
      vi.advanceTimersByTime(999);
      expect(publicMeeting).not.toHaveBeenCalled();
      expect(context.meeting().registrant_count).toBe(4);

      vi.advanceTimersByTime(1);
      expect(publicMeeting).toHaveBeenCalledWith('mtg-1', null, 'guest_facts', null);
      expect(context.meeting().registrant_count).toBe(5);
      vi.advanceTimersByTime(5000);
      expect(publicMeeting).toHaveBeenCalledTimes(1);
      expect(registrants).not.toHaveBeenCalled();
    });

    it('adds the delayed read to the opening one for a list row, and none without a recent save of this meeting', () => {
      vi.useFakeTimers();
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true });
      lastSave = { mode: 'edit', meetingUid: 'mtg-1' };
      create(buildRow(SHARED));
      expect(publicMeeting).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(publicMeeting).toHaveBeenCalledTimes(2);

      TestBed.resetTestingModule();
      lastSave = { mode: 'edit', meetingUid: 'mtg-other' };
      create(buildRow(SHARED));
      vi.advanceTimersByTime(5000);
      expect(publicMeeting).toHaveBeenCalledTimes(1);
    });

    it('drops the delayed read once a guest change reads the total itself', () => {
      vi.useFakeTimers();
      lastSave = { mode: 'edit', meetingUid: 'mtg-1' };
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 3, can_view_guests: true });
      const context = create(buildRow({ ...SHARED, registrant_count: 4, can_view_guests: true }));
      vi.advanceTimersByTime(500);

      context.refreshGuestTotal();
      vi.advanceTimersByTime(5000);

      // Its own two reads only.
      expect(publicMeeting).toHaveBeenCalledTimes(2);
      expect(context.meeting().registrant_count).toBe(3);
    });

    it('keeps the refreshed total when a slow opening read lands after it, and takes only the facts it lacks', () => {
      vi.useFakeTimers();
      const opening$ = new Subject<PublicMeetingResponse>();
      publicMeeting$ = opening$;
      const context = create(buildRow(SHARED));
      publicMeeting.mockReturnValue(respondWith({ ...SHARED, registrant_count: 3 }));

      context.refreshGuestTotal();
      vi.advanceTimersByTime(1000);
      expect(publicMeeting).toHaveBeenCalledTimes(3);
      expect(context.meeting().registrant_count).toBe(3);

      respondWith({ ...SHARED, registrant_count: 4, roster_hosts: [HOST], can_view_guests: false }).subscribe(opening$);
      expect(context.meeting().registrant_count).toBe(3);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      expect(context.canViewGuests()).toBe(false);
    });

    it('still takes a slow opening read when the reads after a guest change fail', () => {
      vi.useFakeTimers();
      const opening$ = new Subject<PublicMeetingResponse>();
      publicMeeting$ = opening$;
      const context = create(buildRow(SHARED));
      publicMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      context.refreshGuestTotal();
      vi.advanceTimersByTime(1000);
      respondWith({ ...SHARED, registrant_count: 4, roster_hosts: [HOST], can_view_guests: true }).subscribe(opening$);

      expect(context.meeting().registrant_count).toBe(4);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
    });

    it('still takes a slow opening read after a recent save when the reads after a guest change fail', () => {
      vi.useFakeTimers();
      lastSave = { mode: 'edit', meetingUid: 'mtg-1' };
      const opening$ = new Subject<PublicMeetingResponse>();
      publicMeeting$ = opening$;
      const context = create(buildRow(SHARED));
      publicMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      context.refreshGuestTotal();
      vi.advanceTimersByTime(1000);
      respondWith({ ...SHARED, registrant_count: 4, roster_hosts: [HOST], can_view_guests: true }).subscribe(opening$);
      vi.advanceTimersByTime(5000);

      expect(context.meeting().registrant_count).toBe(4);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      // The opening read and the change's two, with no delayed one.
      expect(publicMeeting).toHaveBeenCalledTimes(3);
    });

    it('keeps the earlier facts when a refreshed read returns fewer of them', () => {
      vi.useFakeTimers();
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, roster_hosts: [HOST], can_view_guests: true });
      const context = create(buildRow(SHARED));
      expect(context.meeting().registrant_count).toBe(4);
      // The anonymous copy carries no facts; the next read has the flag but not the total yet.
      publicMeeting.mockReturnValueOnce(respondWith({ title: 'Synthetic sync', registrant_count: 9 } as Partial<Meeting>, false));
      publicMeeting.mockReturnValueOnce(respondWith({ ...SHARED, can_view_guests: true }));

      context.markRegistered();
      vi.advanceTimersByTime(0);
      expect(context.meeting().registrant_count).toBe(4);
      expect(context.meeting().roster_hosts).toEqual([HOST]);

      vi.advanceTimersByTime(1000);
      expect(publicMeeting).toHaveBeenCalledTimes(3);
      expect(context.meeting().registrant_count).toBe(4);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      expect(context.meeting().can_view_guests).toBe(true);
    });

    // #7451: the card shows a placeholder while a read that can bring the total runs, and "View guests" only once none is left.
    describe('guestTotalLoading', () => {
      const FAILED = throwError(() => new HttpErrorResponse({ status: 500 }));
      const answer = (meeting: Partial<Meeting>): PublicMeetingResponse => ({
        meeting: meeting as Meeting,
        project: {} as PublicMeetingResponse['project'],
        full_access: true,
        can_join: false,
      });

      it('is true while the opening read runs, and false from the moment it brings a total', () => {
        const opening$ = new Subject<PublicMeetingResponse>();
        publicMeeting$ = opening$;
        const context = create(buildRow(SHARED));
        expect(context.guestTotalLoading()).toBe(true);

        opening$.next(answer({ ...SHARED, registrant_count: 7, can_view_guests: true }));
        expect(context.meeting().registrant_count).toBe(7);
        expect(context.guestTotalLoading()).toBe(false);

        opening$.complete();
        expect(context.guestTotalLoading()).toBe(false);
      });

      it.each([
        { name: 'fails', response$: FAILED },
        { name: 'returns the anonymous copy', response$: respondWith({ title: 'Synthetic sync' }, false) },
      ])('is false without a total once the opening read $name', ({ response$ }) => {
        publicMeeting$ = response$;
        const context = create(buildRow(SHARED));

        expect(publicMeeting).toHaveBeenCalledTimes(1);
        expect(context.guestTotalLoading()).toBe(false);
        expect(context.meeting().registrant_count).toBeUndefined();
      });

      it('is false when the row already carries a total while the read runs', () => {
        publicMeeting$ = new Subject<PublicMeetingResponse>();
        const context = create(buildRow({ ...SHARED, registrant_count: 2 }));

        expect(publicMeeting).toHaveBeenCalledTimes(1);
        expect(context.guestTotalLoading()).toBe(false);
      });

      it('keeps the row total when the meeting detail carries another count', () => {
        publicMeeting$ = FAILED;
        const context = create(buildRow({ ...SHARED, registrant_count: 2 }), of({ ...SHARED, registrant_count: 5 }));

        expect(context.meeting().registrant_count).toBe(2);
      });

      it('stays true when the meeting detail lands first with its own count, until the guest facts bring the total', () => {
        const opening$ = new Subject<PublicMeetingResponse>();
        publicMeeting$ = opening$;
        const context = create(buildRow(SHARED), of({ ...SHARED, title: 'Renamed', registrant_count: 2 }));
        expect(context.meeting().title).toBe('Renamed');
        expect(context.meeting().registrant_count).toBeUndefined();
        expect(context.guestTotalLoading()).toBe(true);

        opening$.next(answer({ ...SHARED, registrant_count: 1, can_view_guests: true }));
        expect(context.meeting().registrant_count).toBe(1);
        expect(context.guestTotalLoading()).toBe(false);
      });

      it('leaves the total unknown when the meeting detail lands with its own count after the guest facts fail', () => {
        const detail$ = new Subject<Meeting>();
        publicMeeting$ = FAILED;
        const context = create(buildRow(SHARED), detail$);
        expect(context.guestTotalLoading()).toBe(false);

        detail$.next({ ...SHARED, title: 'Renamed', registrant_count: 2 });
        expect(context.meeting().title).toBe('Renamed');
        expect(context.meeting().registrant_count).toBeUndefined();
        expect(context.guestTotalLoading()).toBe(false);
      });

      it('stays true after a recent save whose opening read fails, until the added read brings a total', () => {
        vi.useFakeTimers();
        lastSave = { mode: 'edit', meetingUid: 'mtg-1' };
        publicMeeting$ = FAILED;
        const context = create(buildRow(SHARED));
        publicMeeting.mockReturnValue(respondWith({ ...SHARED, registrant_count: 5, can_view_guests: true }));

        vi.advanceTimersByTime(999);
        expect(publicMeeting).toHaveBeenCalledTimes(1);
        expect(context.guestTotalLoading()).toBe(true);

        vi.advanceTimersByTime(1);
        expect(publicMeeting).toHaveBeenCalledTimes(2);
        expect(context.meeting().registrant_count).toBe(5);
        expect(context.guestTotalLoading()).toBe(false);
      });

      it.each([
        { name: 'the row carries the guest-list flag', signedIn: true, row: { can_view_guests: true } },
        { name: 'the visitor is signed out', signedIn: false, row: {} },
      ])('is false when no read runs because $name', ({ signedIn, row }) => {
        authenticated.set(signedIn);
        publicMeeting$ = new Subject<PublicMeetingResponse>();
        const context = create(buildRow({ ...SHARED, ...row }));

        expect(publicMeeting).not.toHaveBeenCalled();
        expect(context.guestTotalLoading()).toBe(false);
      });

      it.each([
        { name: 'brings a total', second$: respondWith({ ...SHARED, registrant_count: 6, can_view_guests: true }), total: 6 },
        { name: 'fails too', second$: FAILED, total: undefined },
      ])('stays true after a registration whose first read fails, until the second one $name', ({ second$, total }) => {
        vi.useFakeTimers();
        const context = create(buildRow({ ...SHARED, invited: false }));
        expect(context.guestTotalLoading()).toBe(false);
        publicMeeting.mockReturnValueOnce(FAILED);
        publicMeeting.mockReturnValueOnce(second$);

        context.markRegistered();
        expect(context.guestTotalLoading()).toBe(true);
        vi.advanceTimersByTime(0);
        expect(publicMeeting).toHaveBeenCalledTimes(1);
        expect(context.guestTotalLoading()).toBe(true);

        vi.advanceTimersByTime(1000);
        expect(publicMeeting).toHaveBeenCalledTimes(2);
        expect(context.guestTotalLoading()).toBe(false);
        expect(context.meeting().registrant_count).toBe(total);
      });

      it('stays true while a slow opening read outlives a failed refresh, and is false once it fails too', () => {
        vi.useFakeTimers();
        const opening$ = new Subject<PublicMeetingResponse>();
        publicMeeting$ = opening$;
        const context = create(buildRow(SHARED));
        publicMeeting.mockReturnValue(FAILED);

        context.refreshGuestTotal();
        vi.advanceTimersByTime(1000);
        expect(publicMeeting).toHaveBeenCalledTimes(3);
        expect(context.guestTotalLoading()).toBe(true);

        opening$.error(new HttpErrorResponse({ status: 500 }));
        expect(context.guestTotalLoading()).toBe(false);
      });

      it('stays true when a newer refresh replaces a running one, and is false once the newer one fails', () => {
        vi.useFakeTimers();
        publicMeeting$ = FAILED;
        const context = create(buildRow(SHARED));
        expect(context.guestTotalLoading()).toBe(false);

        context.refreshGuestTotal();
        vi.advanceTimersByTime(500);
        context.refreshGuestTotal();
        // The first run would have ended by now.
        vi.advanceTimersByTime(999);
        expect(context.guestTotalLoading()).toBe(true);

        vi.advanceTimersByTime(1);
        expect(context.guestTotalLoading()).toBe(false);
        expect(context.meeting().registrant_count).toBeUndefined();
      });
    });

    it('keeps the total through an RSVP, with no new read', () => {
      publicMeeting$ = respondWith({ ...SHARED, registrant_count: 4, can_view_guests: true });
      const context = create(buildRow(SHARED));
      expect(publicMeeting).toHaveBeenCalledTimes(1);

      confirmedRsvps.set([{ id: 'rsvp-1', meeting_id: 'mtg-1', registrant_id: 'reg-1', response_type: 'accepted', scope: 'all' } as MeetingRsvp]);

      expect(context.savedRsvps()).toHaveLength(1);
      expect(context.meeting().registrant_count).toBe(4);
      expect(publicMeeting).toHaveBeenCalledTimes(1);
      expect(context.tab()).toBe('agenda');
      expect(context.guestsRequested()).toBe(false);
    });
  });

  describe('invited total per date (#7450)', () => {
    const HOST = { host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host', email: 'host@acme.example', avatar_url: null };
    const FIRST = { occurrence_id: '2524640400', title: '', start_time: START, duration: 30 } as MeetingOccurrence;
    const SERIES = { ...MEETING, recurrence: { type: 2, repeat_interval: 1 }, show_meeting_attendees: true, visibility: 'private' } as Meeting;
    const seriesRow = (meeting: Meeting = SERIES): MeetingHomeRow => ({ ...buildRow(meeting), occurrence: FIRST, occurrenceId: FIRST.occurrence_id });
    const answer = (facts: Partial<Meeting>): PublicMeetingResponse => ({
      meeting: { ...SERIES, can_view_guests: true, ...facts } as Meeting,
      project: {} as PublicMeetingResponse['project'],
      full_access: true,
      can_join: false,
    });
    /** Shows a date and lets its read start. */
    const show = (context: MeetingDetailsContext, occurrence: MeetingOccurrence): void => {
      context.occurrence.set(occurrence);
      TestBed.tick();
    };

    it('reads the new date, hiding the old total behind the loading state and keeping the hosts until it lands', () => {
      publicMeeting$ = of(answer({ registrant_count: 6, roster_hosts: [HOST] }));
      const context = create(seriesRow());
      expect(publicMeeting).toHaveBeenLastCalledWith('mtg-1', null, 'guest_facts', FIRST.occurrence_id);
      expect(context.meeting().registrant_count).toBe(6);

      const next$ = new Subject<PublicMeetingResponse>();
      publicMeeting.mockReturnValue(next$);
      context.occurrence.set(NEXT);
      // Before the read starts, neither the old number nor "View guests" shows.
      expect(context.meeting().registrant_count).toBeUndefined();
      expect(context.guestTotalLoading()).toBe(true);
      TestBed.tick();
      expect(publicMeeting).toHaveBeenCalledTimes(2);
      expect(publicMeeting).toHaveBeenLastCalledWith('mtg-1', null, 'guest_facts', NEXT.occurrence_id);
      expect(context.guestTotalLoading()).toBe(true);
      expect(context.meeting().roster_hosts).toEqual([HOST]);
      expect(context.canViewGuests()).toBe(true);

      next$.next(answer({ registrant_count: 5 }));
      expect(context.meeting().registrant_count).toBe(5);
      expect(context.guestTotalLoading()).toBe(false);
      expect(registrants).not.toHaveBeenCalled();
    });

    it('ignores a slow response for the date left behind', () => {
      const first$ = new Subject<PublicMeetingResponse>();
      publicMeeting$ = first$;
      const context = create(seriesRow());
      publicMeeting.mockReturnValue(of(answer({ registrant_count: 5 })));

      show(context, NEXT);
      first$.next(answer({ registrant_count: 6 }));

      expect(first$.observed).toBe(false);
      expect(context.meeting().registrant_count).toBe(5);
    });

    it('ends loading with no total when the new date cannot be read', () => {
      publicMeeting$ = of(answer({ registrant_count: 6 }));
      const context = create(seriesRow());
      publicMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      show(context, NEXT);

      expect(context.meeting().registrant_count).toBeUndefined();
      expect(context.guestTotalLoading()).toBe(false);
      expect(registrants).not.toHaveBeenCalled();
    });

    it("uses a page's own total for its date only, again on return", () => {
      const context = create(seriesRow({ ...SERIES, registrant_count: 6, can_view_guests: true }));
      expect(publicMeeting).not.toHaveBeenCalled();
      expect(context.meeting().registrant_count).toBe(6);

      publicMeeting.mockReturnValue(of(answer({ registrant_count: 5 })));
      show(context, NEXT);
      expect(context.meeting().registrant_count).toBe(5);

      publicMeeting.mockReturnValue(new Subject<PublicMeetingResponse>());
      show(context, FIRST);
      expect(context.meeting().registrant_count).toBe(6);
      expect(context.guestTotalLoading()).toBe(false);
    });

    it("does not show a recurring list row's own count, which may cover the whole series", () => {
      publicMeeting$ = new Subject<PublicMeetingResponse>();
      const context = create(seriesRow({ ...SERIES, registrant_count: 9 }));

      expect(context.meeting().registrant_count).toBeUndefined();
      expect(context.guestTotalLoading()).toBe(true);
    });

    it('reads the shown date again after a guest change', () => {
      vi.useFakeTimers();
      publicMeeting$ = of(answer({ registrant_count: 6 }));
      const context = create(seriesRow());
      show(context, NEXT);
      publicMeeting.mockClear();

      context.refreshGuestTotal();
      vi.advanceTimersByTime(1000);

      expect(publicMeeting.mock.calls.map((call) => call[3])).toEqual([NEXT.occurrence_id, NEXT.occurrence_id]);
      expect(registrants).not.toHaveBeenCalled();
    });

    it('reads nothing for an ended date, and shows no total or loading for it', () => {
      const context = create(seriesRow({ ...SERIES, registrant_count: 6, can_view_guests: true }));

      context.occurrence.set({ ...FIRST, occurrence_id: '2522221200', start_time: '2049-12-04T09:00:00.000Z' });
      expect(context.state()).toBe('ended');
      expect(context.guestTotalLoading()).toBe(false);
      TestBed.tick();

      expect(publicMeeting).not.toHaveBeenCalled();
      expect(context.meeting().registrant_count).toBeUndefined();
      expect(context.guestTotalLoading()).toBe(false);
    });

    it('never dates or repeats the read of a one-time meeting', () => {
      publicMeeting$ = of(answer({ recurrence: null, registrant_count: 3 }));
      const context = create({ ...seriesRow({ ...SERIES, recurrence: null }) });
      show(context, NEXT);

      expect(publicMeeting).toHaveBeenCalledTimes(1);
      expect(publicMeeting).toHaveBeenCalledWith('mtg-1', null, 'guest_facts', null);
      expect(context.meeting().registrant_count).toBe(3);
    });

    it('drops the total on another date for a signed-out visitor, with no endless loading', () => {
      authenticated.set(false);
      const context = create(seriesRow({ ...SERIES, registrant_count: 6, can_view_guests: true }));
      expect(context.meeting().registrant_count).toBe(6);

      show(context, NEXT);

      expect(publicMeeting).not.toHaveBeenCalled();
      expect(context.meeting().registrant_count).toBeUndefined();
      expect(context.guestTotalLoading()).toBe(false);
    });
  });

  it('keeps the public copy for a signed-out visitor, who sees no guests', () => {
    authenticated.set(false);
    const context = create(buildRow({ ...MEETING, organizer: true }));

    expect(detail).not.toHaveBeenCalled();
    expect(context.canViewGuests()).toBe(false);
    expect(context.fullAccess()).toBe(true);
    expect(context.signedInAccess()).toBe(false);
  });

  it('keeps the public copy and no full access when the host says the viewer lacks it', () => {
    sourceExtras = { fullAccess: false };
    const context = create(buildRow({ ...MEETING, organizer: true }));

    expect(detail).not.toHaveBeenCalled();
    expect(context.fullAccess()).toBe(false);
    expect(context.canViewGuests()).toBe(false);
  });

  it("takes a passcode guest's join window from the host, as the copy has no start", () => {
    sourceExtras = { fullAccess: false, canJoin: signal(false) };
    expect(create({ ...buildRow(MEETING), startTime: '' }).state()).toBe('far');

    TestBed.resetTestingModule();
    sourceExtras = { fullAccess: false, canJoin: signal(true) };
    expect(create({ ...buildRow(MEETING), startTime: '' }).state()).toBe('soon');
  });

  it.each([
    ['a signed-out visitor', () => authenticated.set(false)],
    ['a viewer without full access', () => (sourceExtras = { fullAccess: false })],
  ])('sends %s picking an upcoming date on a past row to that date of the series', (_case, arrange) => {
    arrange();
    const context = create({ ...buildRow(PAST as unknown as Meeting), key: 'past-1' });

    context.showUpcoming(NEXT);

    expect(detail).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ meeting: { id: 'mtg-1', title: 'Synthetic sync' }, startTime: NEXT.start_time }));
  });

  it('closes the drawer and reloads the list when the meeting is gone', () => {
    const context = create(
      buildRow(MEETING),
      throwError(() => new HttpErrorResponse({ status: 404 }))
    );

    expect(context.meeting()).toBe(MEETING);
    expect(close).toHaveBeenCalled();
    expect(refreshUserMeetings).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Meeting unavailable' }));
  });

  it('flags a load error on any other error, and clears it once a retry loads', () => {
    const context = create(
      buildRow(MEETING),
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );

    expect(context.loadError()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();

    detail.mockReturnValue(of({ ...MEETING, title: 'Renamed' }));
    context.retryLoad();

    expect(context.loadError()).toBe(false);
    expect(context.retrying()).toBe(false);
    expect(context.meeting().title).toBe('Renamed');
  });

  it('keeps retrying while a newer retry replaces a pending one', () => {
    const context = create(
      buildRow(MEETING),
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );
    const first = new Subject<Meeting>();
    const second = new Subject<Meeting>();
    context.meeting();

    detail.mockReturnValue(first);
    context.retryLoad();
    detail.mockReturnValue(second);
    context.retryLoad();

    expect(context.retrying()).toBe(true);

    second.next({ ...MEETING, title: 'Renamed' });

    expect(context.retrying()).toBe(false);
    expect(context.loadError()).toBe(false);
  });

  it('runs from a source alone, outside a dialog and the meetings home page', () => {
    const context = create(
      buildRow(MEETING),
      throwError(() => new HttpErrorResponse({ status: 404 })),
      false
    );

    expect(context.meeting()).toBe(MEETING);
    expect(context.now()).toEqual(now());
    expect(close).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Meeting unavailable' }));
  });

  it('rebuilds the row for another date without the first date answer', () => {
    const context = create({ ...buildRow(MEETING), myRsvp: { response: 'accepted' } as unknown as MeetingHomeRow['myRsvp'] });
    context.occurrence.set(NEXT);

    expect(context.shownRow()).toEqual(
      expect.objectContaining({ key: 'mtg-1:2525245200', startTime: NEXT.start_time, durationMinutes: 45, title: 'Synthetic sync', myRsvp: undefined })
    );
  });

  it('has no past meeting id until the date has ended', () => {
    const context = create(buildRow(MEETING));
    expect(context.state()).toBe('far');
    expect(context.pastMeetingId()).toBeNull();

    now.set(new Date('2050-01-02T09:00:00.000Z'));
    expect(context.state()).toBe('ended');
    expect(context.pastMeetingId()).toBe(`mtg-1-${Date.parse(START)}`);
  });

  it('uses the past record id of a past row, and the series id for another date', () => {
    const context = create(buildRow(PAST as unknown as Meeting));

    expect(detail).not.toHaveBeenCalled();
    expect(context.pastMeetingId()).toBe('past-1');
    expect(context.rowPastMeetingId).toBe('past-1');

    now.set(new Date('2050-02-01T09:00:00.000Z'));
    context.occurrence.set(NEXT);
    expect(context.pastMeetingId()).toBe(`mtg-1-${Date.parse(NEXT.start_time)}`);
    // The row keeps naming its own date.
    expect(context.rowPastMeetingId).toBe('past-1');
  });

  describe('past guest facts for an ended date (#6978)', () => {
    const HOST = { host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host', email: 'host@acme.example' };
    const SHARED_PAST = { ...PAST, meeting_type: 'Technical', show_meeting_attendees: true, visibility: 'private' } as unknown as Meeting;
    const respondWith = (meeting: Partial<PastMeeting>, fullAccess = true): Observable<PublicPastMeetingResponse> =>
      of({ meeting: meeting as PastMeeting, project: {} as PublicPastMeetingResponse['project'], full_access: fullAccess });

    it('shares the shown date facts across tab changes, and reads again for another date', () => {
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST], participant_count: 4, attended_count: 2 });
      const context = create(buildRow(SHARED_PAST));
      TestBed.tick();

      expect(publicPastMeeting).toHaveBeenCalledWith('past-1');
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 4, attended_count: 2 });

      context.tab.set('guests');
      TestBed.tick();
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 4, attended_count: 2 });
      expect(publicPastMeeting).toHaveBeenCalledTimes(1);

      context.tab.set('agenda');
      now.set(new Date('2050-02-01T09:00:00.000Z'));
      context.occurrence.set(NEXT);
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenLastCalledWith(`mtg-1-${Date.parse(NEXT.start_time)}`);
      expect(publicPastMeeting).toHaveBeenCalledTimes(2);
    });

    it('takes the hosts and count the row carries for its own date without reading them again', () => {
      const context = create(buildRow({ ...SHARED_PAST, roster_hosts: [HOST], participant_count: 6, attended_count: 3 } as Meeting));
      TestBed.tick();

      expect(publicPastMeeting).not.toHaveBeenCalled();
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 6, attended_count: 3 });

      // Another date reads its own.
      now.set(new Date('2050-02-01T09:00:00.000Z'));
      context.occurrence.set(NEXT);
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenCalledWith(`mtg-1-${Date.parse(NEXT.start_time)}`);
    });

    // On the meeting page the row is this very detail, so a viewer it withholds the hosts from gets no second read (#6979).
    it('takes a page-supplied detail with counts and no hosts as its own read', () => {
      sourceExtras = { pastDetailSupplied: true };
      const context = create(buildRow({ ...SHARED_PAST, participant_count: 6, attended_count: 3 } as Meeting));
      TestBed.tick();

      expect(publicPastMeeting).not.toHaveBeenCalled();
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: undefined, participant_count: 6, attended_count: 3 });
    });

    // The page read its detail after any earlier change in the session, so that change does not make it stale (#6979).
    it('keeps a page-supplied detail for a date whose participants changed earlier this session', () => {
      sourceExtras = { pastDetailSupplied: true };
      changedPastMeetingIds.set(new Set(['past-1']));
      const context = create(buildRow({ ...SHARED_PAST, participant_count: 6, attended_count: 3 } as Meeting));
      TestBed.tick();

      expect(publicPastMeeting).not.toHaveBeenCalled();
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: undefined, participant_count: 6, attended_count: 3 });
    });

    it('reads a page-supplied detail again when it has no counts, since the server could not count', () => {
      sourceExtras = { pastDetailSupplied: true };
      publicPastMeeting$ = respondWith({ participant_count: 4, attended_count: 2 });
      const context = create(buildRow(SHARED_PAST));
      TestBed.tick();

      expect(publicPastMeeting).toHaveBeenCalledWith('past-1');
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: undefined, participant_count: 4, attended_count: 2 });
    });

    // A past feed row carries counts but never hosts; reading the hosts alone spares the server the full participant walk (#6979).
    it.each([
      { name: 'its own counts', row: { participant_count: 6, attended_count: 3 } },
      { name: 'the past feed attendance summary', row: { attendance_summary: { invited: 6, attended: 3 } } },
    ])('reads only the hosts for a list row with $name, keeping its counts', ({ row }) => {
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST] });
      const context = create(buildRow({ ...SHARED_PAST, ...row } as Meeting));
      TestBed.tick();

      expect(publicPastMeeting).toHaveBeenCalledTimes(1);
      expect(publicPastMeeting).toHaveBeenCalledWith('past-1', 'hosts');
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 6, attended_count: 3 });
    });

    it('reads the full detail for a list row after a change, on another date, or without counts', () => {
      vi.useFakeTimers();
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST] });
      const context = create(buildRow({ ...SHARED_PAST, participant_count: 6, attended_count: 3 } as Meeting));
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenLastCalledWith('past-1', 'hosts');

      // After a change the row's counts are stale, so the server counts again.
      publicPastMeeting.mockReturnValue(respondWith({ roster_hosts: [HOST], participant_count: 7, attended_count: 4 }));
      context.refreshParticipants();
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenLastCalledWith('past-1');
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 7, attended_count: 4 });

      // Another date's counts are not the row's.
      now.set(new Date('2050-02-01T09:00:00.000Z'));
      context.occurrence.set(NEXT);
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenLastCalledWith(`mtg-1-${Date.parse(NEXT.start_time)}`);

      TestBed.resetTestingModule();
      create(buildRow(SHARED_PAST));
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenCalledWith('past-1');
    });

    // The list behind the drawer reloads after a reconcile, but its attendance summary is cached for a minute, so a reopened
    // row can still hold the counts from before the change (#6979).
    it('reads the full detail when a list row reopens on a date whose participants changed this session', () => {
      vi.useFakeTimers();
      const row = buildRow({ ...SHARED_PAST, attendance_summary: { invited: 6, attended: 3 } } as Meeting);
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST] });
      const first = create(row);
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenCalledWith('past-1', 'hosts');

      first.refreshParticipants();
      expect(changedPastMeetingIds().has('past-1')).toBe(true);

      TestBed.resetTestingModule();
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST], participant_count: 7, attended_count: 4 });
      const reopened = create(row);
      TestBed.tick();

      expect(publicPastMeeting).toHaveBeenCalledTimes(1);
      expect(publicPastMeeting).toHaveBeenCalledWith('past-1');
      expect(reopened.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 7, attended_count: 4 });
    });

    it('reads them again when the participants change, keeping the shown ones until then', () => {
      vi.useFakeTimers();
      const context = create(buildRow({ ...SHARED_PAST, roster_hosts: [HOST], participant_count: 6, attended_count: 3 } as Meeting));
      TestBed.tick();
      const reloaded = new Subject<PublicPastMeetingResponse>();
      publicPastMeeting.mockReturnValue(reloaded);

      context.refreshParticipants();
      TestBed.tick();
      expect(publicPastMeeting).toHaveBeenCalledWith('past-1');
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 6, attended_count: 3 });

      reloaded.next({
        meeting: { roster_hosts: [HOST], participant_count: 5, attended_count: 4 } as PastMeeting,
        project: {} as PublicPastMeetingResponse['project'],
        full_access: true,
      });
      expect(context.pastGuestFacts()).toEqual({ roster_hosts: [HOST], participant_count: 5, attended_count: 4 });
    });

    it('has none for the anonymous copy, after a failure, or without guest access', () => {
      publicPastMeeting$ = respondWith({ roster_hosts: [HOST], participant_count: 4, attended_count: 2 }, false);
      const anonymous = create(buildRow(SHARED_PAST));
      TestBed.tick();
      expect(anonymous.pastGuestFacts()).toBeNull();

      TestBed.resetTestingModule();
      publicPastMeeting$ = throwError(() => new HttpErrorResponse({ status: 500 }));
      const failed = create(buildRow(SHARED_PAST));
      TestBed.tick();
      expect(failed.pastGuestFacts()).toBeNull();

      TestBed.resetTestingModule();
      create(buildRow({ ...SHARED_PAST, show_meeting_attendees: false } as Meeting));
      TestBed.tick();
      expect(publicPastMeeting).not.toHaveBeenCalled();
    });
  });

  it('reads its own clock every 5s and on focus when the page clock lags', () => {
    vi.useFakeTimers({ now: new Date('2050-01-01T08:55:00.000Z') });
    const context = create(buildRow(MEETING));
    expect(context.now()).toEqual(now());

    vi.advanceTimersByTime(5_000);
    expect(context.now().toISOString()).toBe('2050-01-01T08:55:05.000Z');
    expect(context.state()).toBe('soon');

    vi.setSystemTime(new Date('2050-01-01T09:01:00.000Z'));
    window.dispatchEvent(new Event('focus'));
    expect(context.state()).toBe('live');
  });

  it('stops counting a drawer registration as an invitation once the viewer removes themselves', () => {
    const removed = signal(new Set<string>());
    TestBed.overrideProvider(MeetingService, {
      useValue: {
        getMeetingDetail: () => of(MEETING),
        getPublicMeeting: () => EMPTY,
        getPublicPastMeeting: () => EMPTY,
        removedRegistrationMeetingIds: removed,
        clearRemovedRegistration: vi.fn(),
      },
    });
    const context = create({ ...buildRow({ ...MEETING, invited: false }) }, of({ ...MEETING, invited: false }));
    context.markRegistered();
    expect(context.invited()).toBe(true);

    removed.set(new Set([MEETING.id]));
    expect(context.invited()).toBe(false);
  });

  it('counts the viewer as invited once the guests list shows them under a new registration', () => {
    const removed = signal(new Set<string>([MEETING.id]));
    TestBed.overrideProvider(MeetingService, {
      useValue: {
        getMeetingDetail: () => of(MEETING),
        getPublicMeeting: () => EMPTY,
        getPublicPastMeeting: () => EMPTY,
        removedRegistrationMeetingIds: removed,
        clearRemovedRegistration: vi.fn(),
      },
    });
    const stale = { ...MEETING, organizer: true, invited: false, my_registrant_ids: [] };
    const context = create(buildRow(stale), of(stale));
    expect(context.invited()).toBe(false);

    removed.set(new Set());
    context.listedSelfRegistrantUids.set(['reg-new']);
    expect(context.invited()).toBe(true);
  });

  it('reloads the participants now and after 1s, and the past list behind the drawer', () => {
    vi.useFakeTimers();
    const refreshUserPastMeetings = vi.fn();
    TestBed.overrideProvider(UserService, {
      useValue: { authenticated, refreshUserMeetings: vi.fn(), refreshUserPastMeetings, confirmedMeetingRsvps: () => [] },
    });
    const context = create(buildRow(PAST as unknown as Meeting));

    context.refreshParticipants();
    expect(context.participantsVersion()).toBe(1);
    expect(refreshUserPastMeetings).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(context.participantsVersion()).toBe(2);
  });

  it('keeps a saved answer after a feed refresh retires it, and takes a newer copy of the same answer', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: () => true,
      },
    });
    const context = create(buildRow(MEETING));
    const saved = { id: 'rsvp-1', registrant_id: 'reg-1', response_type: 'accepted', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;

    confirmed.set([saved]);
    expect(context.savedRsvps()).toEqual([saved]);

    confirmed.set([]);
    expect(context.savedRsvps()).toEqual([saved]);

    const changed = { ...saved, response_type: 'declined', modified_at: '2049-12-01T11:00:00Z' } as MeetingRsvp;
    confirmed.set([changed]);
    expect(context.savedRsvps()).toEqual([changed]);
  });

  it('keeps a write saved after a retirement even when its acknowledgement is older than the kept copy', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: () => true,
      },
    });
    const context = create(buildRow(MEETING));
    const saved = { id: 'rsvp-1', registrant_id: 'reg-1', response_type: 'accepted', modified_at: '2049-12-01T11:00:00Z' } as MeetingRsvp;

    confirmed.set([saved]);
    context.savedRsvps();
    confirmed.set([]);
    context.savedRsvps();
    const rewritten = { ...saved, response_type: 'declined', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;
    confirmed.set([rewritten]);

    expect(context.savedRsvps()).toEqual([rewritten]);
  });

  it('drops answers from other registrations once a newer all-dates answer covers them', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: () => true,
      },
    });
    const context = create(buildRow(MEETING));
    const single = { id: 'rsvp-a', registrant_id: 'reg-a', response_type: 'accepted', scope: 'single', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;
    const allDates = { id: 'rsvp-b', registrant_id: 'reg-b', response_type: 'declined', scope: 'all', modified_at: '2049-12-01T11:00:00Z' } as MeetingRsvp;

    confirmed.set([single]);
    expect(context.savedRsvps()).toEqual([single]);
    confirmed.set([allDates]);

    expect(context.savedRsvps()).toEqual([allDates]);
  });

  it('drops a retired answer once its registration ends in a partial removal', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    const ended = new Set<string>();
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: (rsvp: MeetingRsvp) => !ended.has(rsvp.registrant_id),
      },
    });
    const context = create(buildRow(MEETING));
    const removed = { id: 'rsvp-a', registrant_id: 'reg-a', response_type: 'accepted', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;
    const surviving = { id: 'rsvp-b', registrant_id: 'reg-b', response_type: 'declined', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;

    confirmed.set([removed, surviving]);
    context.savedRsvps();
    confirmed.set([]);
    expect(context.savedRsvps()).toEqual([removed, surviving]);

    ended.add('reg-a');
    confirmed.set([]);
    expect(context.savedRsvps()).toEqual([surviving]);
  });

  it('keeps a retired answer from a registration missing from the opening row', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: (rsvp: MeetingRsvp, meeting: Meeting) => meeting.my_registrant_ids?.includes(rsvp.registrant_id) ?? true,
      },
    });
    const context = create(buildRow({ ...MEETING, my_registrant_ids: ['reg-old'] } as Meeting));
    const saved = { id: 'rsvp-new', registrant_id: 'reg-new', response_type: 'accepted', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;

    confirmed.set([saved]);
    context.savedRsvps();
    confirmed.set([]);

    expect(context.savedRsvps()).toEqual([saved]);
  });

  it('keeps recovered history at its own timestamp beside a newer retired single-date answer', () => {
    const confirmed = signal<MeetingRsvp[]>([]);
    TestBed.overrideProvider(UserService, {
      useValue: {
        authenticated,
        refreshUserMeetings: vi.fn(),
        refreshUserPastMeetings: vi.fn(),
        confirmedMeetingRsvps: () => confirmed(),
        isMeetingRsvpCurrent: () => true,
      },
    });
    const context = create(buildRow(MEETING));
    const single = { id: 'rsvp-s', registrant_id: 'reg-a', response_type: 'declined', scope: 'single', modified_at: '2049-12-01T11:00:00Z' } as MeetingRsvp;
    const history = { id: 'rsvp-h', registrant_id: 'reg-a', response_type: 'accepted', scope: 'all', modified_at: '2049-12-01T10:00:00Z' } as MeetingRsvp;

    confirmed.set([single]);
    context.savedRsvps();
    confirmed.set([]);
    context.savedRsvps();
    confirmed.set([history]);

    expect(context.savedRsvps()).toEqual([history, single]);
  });

  it('counts a past row viewer as a member', () => {
    const context = create(buildRow({ ...(PAST as unknown as Meeting), visibility: 'private' } as Meeting));

    expect(context.fullAccess()).toBe(true);
  });

  it('reopens a past row on the listed upcoming date, or on the live meeting for another date', () => {
    const listed = { ...buildRow(MEETING), key: `mtg-1:${NEXT.occurrence_id}`, occurrence: NEXT, startTime: NEXT.start_time };
    upcomingRows.set([listed]);
    const context = create(buildRow(PAST as unknown as Meeting));

    context.showUpcoming(NEXT);
    expect(open).toHaveBeenCalledWith(listed);

    upcomingRows.set([]);
    // The detail's own guest count is dropped, so the reopened details show the guest facts' total only (#7451).
    detail.mockReturnValue(of({ ...MEETING, registrant_count: 2 }));
    const later = { ...NEXT, occurrence_id: '2525850000', start_time: '2050-01-15T09:00:00.000Z' };
    context.showUpcoming(later);
    expect(detail).toHaveBeenLastCalledWith('mtg-1');
    expect(open).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'mtg-1:2525850000', meeting: MEETING, occurrence: later, startTime: later.start_time, durationMinutes: 45 })
    );
    const titled = { ...later, title: 'Release review', description: 'Cut the release' };
    detail.mockReturnValue(of({ ...MEETING, occurrences: [titled] }));
    context.showUpcoming(later);
    expect(open).toHaveBeenLastCalledWith(expect.objectContaining({ occurrence: titled, title: 'Release review' }));
  });

  it('drops a pending live meeting load when a listed date is picked next', () => {
    const context = create(buildRow(PAST as unknown as Meeting));
    const live = new Subject<Meeting>();
    detail.mockReturnValue(live);
    context.showUpcoming(NEXT);

    const listed = { ...buildRow(MEETING), key: 'mtg-1:2525850000', startTime: '2050-01-15T09:00:00.000Z' };
    upcomingRows.set([listed]);
    context.showUpcoming({ ...NEXT, occurrence_id: '2525850000', start_time: listed.startTime });
    live.next(MEETING);

    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(listed);
  });

  it('drops a live meeting load once the viewer moved to another date', () => {
    const context = create(buildRow(PAST as unknown as Meeting));
    const live = new Subject<Meeting>();
    detail.mockReturnValue(live);

    context.showUpcoming(NEXT);
    context.occurrence.set({ ...NEXT, start_time: START });
    live.next(MEETING);

    expect(open).not.toHaveBeenCalled();
  });
});
