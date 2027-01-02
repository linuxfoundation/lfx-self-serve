// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RecurrenceType } from '@lfx-one/shared/enums';
import { Meeting, MeetingDeleteDialogResult, MeetingHomeRow, MeetingOccurrence } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingDeleteModalComponent } from '../components/meeting-delete-modal/meeting-delete-modal.component';
import { MeetingsHomeDeleteService } from './meetings-home-delete.service';
import { MeetingsHomeStore } from './meetings-home.store';

const FIRST = { occurrence_id: '2524640400', start_time: '2050-01-01T09:00:00.000Z', duration: 30 } as MeetingOccurrence;
const SECOND = { occurrence_id: '2525245200', start_time: '2050-01-08T09:00:00.000Z', duration: 30 } as MeetingOccurrence;
const ONE_OFF = { id: 'synthetic-meeting', title: 'Synthetic sync', organizer: true, recurrence: null } as unknown as Meeting;
const SERIES = { ...ONE_OFF, recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 }, occurrences: [FIRST, SECOND] } as unknown as Meeting;

const row = (meeting: Meeting, occurrence: MeetingOccurrence | null = null): MeetingHomeRow => {
  const { occurrence_id = null, start_time = FIRST.start_time } = occurrence ?? {};
  return { key: 'row', meeting, occurrence, title: meeting.title, occurrenceId: occurrence_id, startTime: start_time, durationMinutes: 30 };
};

describe('MeetingsHomeDeleteService', () => {
  let service: MeetingsHomeDeleteService;
  let modalOpen: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  let store: { removeMeeting: ReturnType<typeof vi.fn>; removeOccurrence: ReturnType<typeof vi.fn> };
  let userService: { refreshUserMeetings: ReturnType<typeof vi.fn>; refreshUserPastMeetings: ReturnType<typeof vi.fn> };
  let confirmResult: Subject<MeetingDeleteDialogResult | undefined>;
  let dialogClose: ReturnType<typeof vi.fn>;

  const openedWith = (component: unknown): unknown[] | undefined => modalOpen.mock.calls.find(([content]) => content === component);

  beforeEach(() => {
    TestBed.resetTestingModule();
    confirmResult = new Subject();
    dialogClose = vi.fn();
    modalOpen = vi.fn(() => ({ close: dialogClose, closed: confirmResult }));
    toastShow = vi.fn();
    store = { removeMeeting: vi.fn(), removeOccurrence: vi.fn() };
    userService = { refreshUserMeetings: vi.fn(), refreshUserPastMeetings: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        MeetingsHomeDeleteService,
        { provide: MeetingsHomeStore, useValue: store },
        { provide: UserService, useValue: userService },
        { provide: UiModalService, useValue: { open: modalOpen } },
        { provide: UiToastService, useValue: { show: toastShow } },
      ],
    });
    service = TestBed.inject(MeetingsHomeDeleteService);
  });

  it('asks to confirm a one-time meeting, in an alertdialog that cannot close while busy', () => {
    service.delete(row(ONE_OFF));

    const [, config, overrides] = openedWith(MeetingDeleteModalComponent) as [
      unknown,
      { data: unknown; role: string },
      { closePredicate: (...args: unknown[]) => boolean },
    ];
    expect(config).toEqual(expect.objectContaining({ data: { row: row(ONE_OFF), occurrence: null }, role: 'alertdialog' }));
    const dialog = (busy: boolean): MeetingDeleteModalComponent => Object.assign(Object.create(MeetingDeleteModalComponent.prototype), { busy: signal(busy) });
    expect(overrides.closePredicate(undefined, {}, dialog(true))).toBe(false);
    expect(overrides.closePredicate(undefined, {}, dialog(false))).toBe(true);
  });

  it('removes a deleted meeting at once, confirms with a dark toast and reloads the feeds', () => {
    service.delete(row(ONE_OFF));
    confirmResult.next({ withReason: false, scope: 'all' });

    expect(store.removeMeeting).toHaveBeenCalledWith('synthetic-meeting');
    expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting deleted', description: undefined });
    expect(userService.refreshUserMeetings).toHaveBeenCalledWith();
    expect(userService.refreshUserPastMeetings).toHaveBeenCalledWith();
  });

  it("removes a past row's parent meeting, not its past record id", () => {
    const past = { ...SERIES, id: 'synthetic-meeting-1630560600000', meeting_id: 'synthetic-meeting' } as unknown as Meeting;
    service.delete(row(past));
    confirmResult.next({ withReason: false, scope: 'all' });

    expect(store.removeMeeting).toHaveBeenCalledWith('synthetic-meeting');
    expect(userService.refreshUserMeetings).toHaveBeenCalledWith();
    expect(userService.refreshUserPastMeetings).toHaveBeenCalledWith();
  });

  it('says the reason went to guests when one was sent', () => {
    service.delete(row(ONE_OFF));
    confirmResult.next({ withReason: true, scope: 'all' });

    expect(toastShow).toHaveBeenCalledWith({
      variant: 'dark',
      message: 'Meeting deleted',
      description: 'Your reason was included in the cancellation email to guests.',
    });
  });

  it('changes nothing when the confirmation is dismissed', () => {
    service.delete(row(ONE_OFF));
    confirmResult.next(undefined);

    expect(store.removeMeeting).not.toHaveBeenCalled();
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('closes its open dialogs when the page goes away', () => {
    service.delete(row(ONE_OFF));
    TestBed.resetTestingModule();

    expect(dialogClose).toHaveBeenCalledWith();
  });

  describe('recurring', () => {
    it('confirms the series delete straight away, with no scope step', () => {
      service.delete(row(SERIES, SECOND));

      expect(modalOpen).toHaveBeenCalledTimes(1);
      expect((openedWith(MeetingDeleteModalComponent)?.[1] as { data: unknown }).data).toEqual({ row: row(SERIES, SECOND), occurrence: null });
      confirmResult.next({ withReason: false, scope: 'all' });

      expect(store.removeMeeting).toHaveBeenCalledWith('synthetic-meeting');
      expect(store.removeOccurrence).not.toHaveBeenCalled();
    });

    it('cancels a given date, removes only its row and reports whether it was cancelled', () => {
      const results: boolean[] = [];
      service.cancelOccurrence(row(SERIES, SECOND), SECOND, 'drawer').subscribe((cancelled) => results.push(cancelled));

      expect((openedWith(MeetingDeleteModalComponent)?.[1] as { data: unknown }).data).toEqual({
        row: row(SERIES, SECOND),
        occurrence: SECOND,
        origin: 'drawer',
      });
      confirmResult.next({ withReason: false, scope: 'occurrence' });

      expect(results).toEqual([true]);
      expect(store.removeOccurrence).toHaveBeenCalledWith('synthetic-meeting', SECOND.occurrence_id);
      expect(store.removeMeeting).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting occurrence cancelled' });
    });

    it('cancels this and the following dates, removes each of their rows and says so', () => {
      const results: boolean[] = [];
      service.cancelOccurrence(row(SERIES, FIRST), FIRST).subscribe((cancelled) => results.push(cancelled));
      confirmResult.next({ withReason: false, scope: 'following', occurrenceIds: [FIRST.occurrence_id, SECOND.occurrence_id] });

      expect(results).toEqual([true]);
      expect(store.removeOccurrence).toHaveBeenCalledTimes(2);
      expect(store.removeOccurrence).toHaveBeenCalledWith('synthetic-meeting', FIRST.occurrence_id);
      expect(store.removeOccurrence).toHaveBeenCalledWith('synthetic-meeting', SECOND.occurrence_id);
      expect(store.removeMeeting).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'This and following occurrences cancelled' });
      expect(userService.refreshUserMeetings).toHaveBeenCalledWith();
    });

    it('removes only the picked date when a this-and-following result lists no dates', () => {
      service.cancelOccurrence(row(SERIES, SECOND), SECOND).subscribe();
      confirmResult.next({ withReason: false, scope: 'following' });

      expect(store.removeOccurrence).toHaveBeenCalledTimes(1);
      expect(store.removeOccurrence).toHaveBeenCalledWith('synthetic-meeting', SECOND.occurrence_id);
    });

    it('removes the whole meeting when all occurrences were cancelled from a date', () => {
      const results: boolean[] = [];
      service.cancelOccurrence(row(SERIES, SECOND), SECOND).subscribe((cancelled) => results.push(cancelled));
      confirmResult.next({ withReason: true, scope: 'all' });

      expect(results).toEqual([true]);
      expect(store.removeMeeting).toHaveBeenCalledWith('synthetic-meeting');
      expect(store.removeOccurrence).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith({
        variant: 'dark',
        message: 'Meeting deleted',
        description: 'Your reason was included in the cancellation email to guests.',
      });
    });

    it('cancels a date without a meetings list behind it, as on the meeting page', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          MeetingsHomeDeleteService,
          { provide: UserService, useValue: userService },
          { provide: UiModalService, useValue: { open: modalOpen } },
          { provide: UiToastService, useValue: { show: toastShow } },
        ],
      });
      const results: boolean[] = [];
      TestBed.inject(MeetingsHomeDeleteService)
        .cancelOccurrence(row(SERIES, SECOND), SECOND)
        .subscribe((cancelled) => results.push(cancelled));
      confirmResult.next({ withReason: false, scope: 'occurrence' });

      expect(results).toEqual([true]);
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting occurrence cancelled' });
      expect(userService.refreshUserMeetings).toHaveBeenCalled();
    });

    it('reports a dismissed cancel as not cancelled', () => {
      const results: boolean[] = [];
      service.cancelOccurrence(row(SERIES, SECOND), SECOND).subscribe((cancelled) => results.push(cancelled));
      confirmResult.next(undefined);

      expect(results).toEqual([false]);
      expect(store.removeOccurrence).not.toHaveBeenCalled();
    });
  });
});
