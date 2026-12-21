// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { OverlayContainer } from '@angular/cdk/overlay';
import { HttpErrorResponse } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '@environments/environment';
import { RecurrenceType } from '@lfx-one/shared/enums';
import { getPastMeetingResourceId } from '@lfx-one/shared/utils';
import {
  Meeting,
  MeetingDashboardView,
  MeetingHomeRow,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRegistrationRemovalResult,
  MeetingSelfInviteResult,
  PastMeeting,
} from '@lfx-one/shared/interfaces';
import { MeetingOwnInviteResendService } from '@services/meeting-own-invite-resend.service';
import { MeetingSelfInviteService } from '@services/meeting-self-invite.service';
import { MeetingSelfRemovalService } from '@services/meeting-self-removal.service';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { defer, finalize, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactRestoreService } from '../../services/meeting-artifact-restore.service';
import { MeetingsHomeDeleteService } from '../../services/meetings-home-delete.service';
import { MeetingsHomeEditService } from '../../services/meetings-home-edit.service';
import { MeetingMessageDialogsService } from '../../services/meeting-message-dialogs.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';
import { MeetingHomeActionsComponent } from './meeting-home-actions.component';

const INVITEE = {
  id: 'synthetic-meeting',
  title: 'Synthetic sync',
  project_name: 'Synthetic Project',
  meeting_type: 'Technical',
  password: 'synthetic-pass',
  invited: true,
  organizer: false,
  my_registrant_ids: ['synthetic-reg'],
  recurrence: null,
  occurrences: [],
} as unknown as Meeting;

const row = (meeting: Meeting | PastMeeting, overrides: Partial<MeetingHomeRow> = {}): MeetingHomeRow => ({
  key: meeting.id,
  meeting,
  occurrence: null,
  title: meeting.title,
  occurrenceId: 'synthetic-occurrence',
  startTime: '2026-11-05T15:00:00Z',
  durationMinutes: 60,
  ...overrides,
});

describe('MeetingHomeActionsComponent', () => {
  let fixture: ComponentFixture<MeetingHomeActionsComponent>;
  let overlay: HTMLElement;
  let removedIds: WritableSignal<ReadonlySet<string>>;
  let resending: WritableSignal<boolean>;
  let toastShow: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;
  let resendOwn$: ReturnType<typeof vi.fn>;
  let remove$: ReturnType<typeof vi.fn>;
  let refreshUserMeetings: ReturnType<typeof vi.fn>;
  let edit: ReturnType<typeof vi.fn>;
  let duplicate: ReturnType<typeof vi.fn>;
  let deleteMeeting: ReturnType<typeof vi.fn>;
  let cancelOccurrence: ReturnType<typeof vi.fn>;
  let checkingEdit: WritableSignal<boolean>;
  let add$: ReturnType<typeof vi.fn>;
  let addingSelf: WritableSignal<boolean>;
  let markSelfInvited: ReturnType<typeof vi.fn>;
  let forgetSelfInvite: ReturnType<typeof vi.fn>;
  let selfInvites: Map<string, readonly string[]>;
  let retrySelfInvites: ReturnType<typeof vi.fn>;
  let openMessage: ReturnType<typeof vi.fn>;
  let openResend: ReturnType<typeof vi.fn>;
  let restoreArtifact: ReturnType<typeof vi.fn>;
  let restoring: WritableSignal<boolean>;
  let applyArtifactRestored: ReturnType<typeof vi.fn>;

  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
  };
  const render = async (value: MeetingHomeRow, view: MeetingDashboardView = 'upcoming'): Promise<void> => {
    fixture = TestBed.createComponent(MeetingHomeActionsComponent);
    fixture.componentRef.setInput('row', value);
    fixture.componentRef.setInput('view', view);
    await settle();
  };
  const trigger = (): HTMLButtonElement => fixture.nativeElement.querySelector('[data-testid="meetings-home-row-actions-trigger"] button');
  const find = (testId: string): HTMLElement | null => overlay.querySelector(`[data-testid="${testId}"]`);
  const openMenu = async (): Promise<string[]> => {
    trigger().click();
    await settle();
    return [...overlay.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim() ?? '');
  };
  const choose = async (testId: string): Promise<void> => {
    await openMenu();
    find(testId)?.click();
    await settle();
  };
  const confirmResend = async (): Promise<void> => {
    await choose('meetings-home-row-actions-resend');
    find('meetings-home-row-actions-resend-confirm')?.querySelector('button')?.click();
    await settle();
  };
  /** A send that stays in flight until the returned subject settles, tracked the way the real service tracks it. */
  const pendingResend = (): Subject<{ message: string }> => {
    const send$ = new Subject<{ message: string }>();
    resendOwn$.mockImplementation(() =>
      defer(() => {
        resending.set(true);
        return send$.pipe(finalize(() => resending.set(false)));
      })
    );
    return send$;
  };
  const confirmRemoval = async (): Promise<void> => {
    await choose('meetings-home-row-actions-remove');
    find('meetings-home-row-actions-remove-confirm')?.querySelector('button')?.click();
    await settle();
  };

  beforeEach(() => {
    removedIds = signal(new Set<string>());
    resending = signal(false);
    toastShow = vi.fn();
    copy = vi.fn().mockReturnValue(true);
    resendOwn$ = vi.fn().mockReturnValue(of({ message: 'ok' }));
    refreshUserMeetings = vi.fn();
    edit = vi.fn();
    duplicate = vi.fn();
    deleteMeeting = vi.fn();
    cancelOccurrence = vi.fn();
    checkingEdit = signal(false);
    remove$ = vi.fn().mockReturnValue(of({ removed_registrant_ids: ['synthetic-reg'], remaining_registrant_ids: [] }));
    addingSelf = signal(false);
    add$ = vi.fn().mockReturnValue(of<MeetingSelfInviteResult>({ status: 'added', registrant: { uid: 'synthetic-self-reg' } as MeetingRegistrant }));
    selfInvites = new Map();
    markSelfInvited = vi.fn((meetingId: string, uids: readonly string[]) => selfInvites.set(meetingId, uids));
    forgetSelfInvite = vi.fn();
    retrySelfInvites = vi.fn();
    openMessage = vi.fn();
    openResend = vi.fn();
    restoreArtifact = vi.fn((_id: string, _kind: string, onRestored: () => void) => onRestored());
    restoring = signal(false);
    applyArtifactRestored = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        { provide: Clipboard, useValue: { copy } },
        { provide: UiToastService, useValue: { show: toastShow } },
        { provide: MeetingService, useValue: { removedRegistrationMeetingIds: removedIds } },
        { provide: UserService, useValue: { authenticated: signal(true), refreshUserMeetings } },
        {
          provide: MeetingOwnInviteResendService,
          useValue: { resendOwn$, isResendingOwn: () => resending(), describeOwnResendFailure: () => 'Unable to resend the invitation. Please try again.' },
        },
        { provide: MeetingSelfRemovalService, useValue: { remove$, describeFailure: () => 'Unable to remove you from this meeting. Please try again.' } },
        { provide: MeetingsHomeEditService, useValue: { edit, duplicate, isChecking: () => checkingEdit() } },
        { provide: MeetingsHomeDeleteService, useValue: { delete: deleteMeeting, cancelOccurrence } },
        { provide: MeetingMessageDialogsService, useValue: { openMessage, openResend } },
        { provide: MeetingArtifactRestoreService, useValue: { restore: restoreArtifact, isRestoring: () => restoring() } },
        {
          provide: MeetingSelfInviteService,
          useValue: { add$, isPending: () => addingSelf(), describeFailure: () => 'Unable to add you to this meeting. Please try again.' },
        },
        {
          provide: MeetingsHomeStore,
          useValue: {
            applyArtifactRestored,
            markSelfInvited,
            forgetSelfInvite,
            retrySelfInvites,
            selfInviteOf: (meetingId: string) => selfInvites.get(meetingId),
          },
        },
      ],
    });
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
  });

  describe('menu items', () => {
    it('offers Copy Meeting Link, Resend Invite and Remove Myself to a registered invitee', async () => {
      await render(row(INVITEE));

      expect(trigger().getAttribute('aria-label')).toBe('More actions');
      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Resend your Invitation', 'Remove Myself']);
    });

    it('offers only Copy Meeting Link on a past meeting', async () => {
      await render(row(INVITEE), 'past');

      expect(await openMenu()).toEqual(['Copy Meeting Link']);
    });

    it('lets an invitee without a registrant row remove themselves but not resend', async () => {
      await render(row({ ...INVITEE, my_registrant_ids: [] }));

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Remove Myself']);
    });

    it('offers an organizer Add Myself without a registration of their own', async () => {
      await render(row({ ...INVITEE, organizer: true, my_registrant_ids: [] }));

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Message guests', 'Resend Invites', 'Add Myself', 'Delete Meeting']);
    });

    it('offers an organizer who is not invited Add Myself', async () => {
      await render(row({ ...INVITEE, organizer: true, invited: false, my_registrant_ids: [] }));

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Message guests', 'Resend Invites', 'Add Myself', 'Delete Meeting']);
    });

    it('offers an organizer Add Myself again once their registration was removed', async () => {
      removedIds.set(new Set([INVITEE.id]));
      await render(row({ ...INVITEE, organizer: true }));

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Message guests', 'Resend Invites', 'Add Myself', 'Delete Meeting']);
    });

    it('never offers Add Myself on a past meeting', async () => {
      await render(row({ ...INVITEE, organizer: true, invited: false, my_registrant_ids: [] }), 'past');

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Delete Meeting']);
    });

    it('offers a registered organizer the attendee actions', async () => {
      await render(row({ ...INVITEE, organizer: true }));

      expect(await openMenu()).toEqual([
        'Copy Meeting Link',
        'Duplicate Meeting',
        'Message guests',
        'Resend Invites',
        'Resend your Invitation',
        'Remove Myself',
        'Delete Meeting',
      ]);
    });

    it('stops offering Resend and Remove once the registration was removed', async () => {
      removedIds.set(new Set([INVITEE.id]));
      await render(row(INVITEE));

      expect(await openMenu()).toEqual(['Copy Meeting Link']);
    });

    it('offers only Copy Link to a viewer who is not invited', async () => {
      await render(row({ ...INVITEE, invited: false }));

      expect(await openMenu()).toEqual(['Copy Meeting Link']);
    });
  });

  describe('Edit Meeting', () => {
    const ORGANIZER = { ...INVITEE, organizer: true, project_slug: 'synthetic-project' } as Meeting;

    it('goes first for an organizer of an upcoming meeting', async () => {
      await render(row(ORGANIZER));

      expect(await openMenu()).toEqual([
        'Edit Meeting',
        'Copy Meeting Link',
        'Duplicate Meeting',
        'Message guests',
        'Resend Invites',
        'Resend your Invitation',
        'Remove Myself',
        'Delete Meeting',
      ]);
    });

    it.each([
      ['a past meeting', ORGANIZER, 'past' as MeetingDashboardView],
      ['a viewer who is not an organizer', { ...ORGANIZER, organizer: false }, 'upcoming' as MeetingDashboardView],
      ['a meeting without a project slug', { ...ORGANIZER, project_slug: undefined }, 'upcoming' as MeetingDashboardView],
    ])('is not offered on %s', async (_case, meeting, view) => {
      await render(row(meeting as Meeting), view);

      expect(await openMenu()).not.toContain('Edit Meeting');
    });

    it('duplicates an upcoming meeting from its live record', async () => {
      await render(row({ ...ORGANIZER, project_uid: 'synthetic-project' } as Meeting));
      await choose('meetings-home-row-actions-duplicate');

      expect(duplicate).toHaveBeenCalledWith({ meetingUid: ORGANIZER.id }, 'synthetic-project');
    });

    it('duplicates a past meeting from its past record', async () => {
      const past = { ...ORGANIZER, id: 'synthetic-past', meeting_id: 'synthetic-series', project_uid: 'synthetic-project' } as unknown as PastMeeting;
      await render(row(past), 'past');
      await choose('meetings-home-row-actions-duplicate');

      expect(duplicate).toHaveBeenCalledWith({ sourcePastMeetingUid: getPastMeetingResourceId(past) }, 'synthetic-project');
    });

    it('does not offer Duplicate Meeting to a viewer who is not an organizer', async () => {
      await render(row({ ...ORGANIZER, organizer: false } as Meeting), 'past');

      expect(await openMenu()).not.toContain('Duplicate Meeting');
    });

    it('hands the row to the edit flow', async () => {
      const value = row(ORGANIZER);
      await render(value);
      await choose('meetings-home-row-actions-edit');

      expect(edit).toHaveBeenCalledWith(value);
    });

    it('shows the trigger loading while the permission re-check runs', async () => {
      checkingEdit.set(true);
      await render(row(ORGANIZER));

      expect(trigger().getAttribute('aria-busy')).toBe('true');
    });
  });

  describe('Restore recording', () => {
    const past = row({ ...INVITEE, organizer: true }, { key: 'synthetic-past-key' });
    const renderRestorable = async (): Promise<void> => {
      await render(past, 'past');
      fixture.componentRef.setInput('restorableRecordingRow', past);
      await settle();
    };

    it('is offered only while the row has a recording to restore', async () => {
      await render(past, 'past');
      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Delete Meeting']);
      fixture.destroy();

      await renderRestorable();
      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Restore recording', 'Delete Meeting']);
    });

    it('restores the recording and records it for the list', async () => {
      await renderRestorable();
      await choose('meetings-home-row-actions-restore-recording');

      expect(restoreArtifact).toHaveBeenCalledWith('synthetic-past-key', 'recording', expect.any(Function));
      expect(applyArtifactRestored).toHaveBeenCalledWith('synthetic-past-key', 'recording');
    });

    it('restores nothing for a viewer who does not organize the meeting', async () => {
      await render(past, 'past');
      fixture.componentRef.setInput('restorableRecordingRow', row({ ...INVITEE, organizer: false }, { key: 'synthetic-past-key' }));
      await settle();
      await choose('meetings-home-row-actions-restore-recording');

      expect(restoreArtifact).not.toHaveBeenCalled();
    });

    it('shows the trigger busy and keeps the menu closed while the restore runs', async () => {
      restoring.set(true);
      await renderRestorable();

      expect(trigger().getAttribute('aria-busy')).toBe('true');
      expect(await openMenu()).toEqual([]);
    });
  });

  describe('Delete Meeting', () => {
    it('goes last, after a separator', async () => {
      await render(row({ ...INVITEE, organizer: true }));
      await openMenu();

      expect(find('meetings-home-row-actions-delete')?.previousElementSibling?.tagName.toLowerCase()).toBe('lfx-ui-menu-separator');
    });

    it('is offered to an organizer on a past meeting, without Cancel Occurrence', async () => {
      await render(row({ ...INVITEE, organizer: true }), 'past');

      expect(await openMenu()).toEqual(['Copy Meeting Link', 'Duplicate Meeting', 'Delete Meeting']);
    });

    it('is not offered on a past meeting to a viewer who is not an organizer', async () => {
      await render(row({ ...INVITEE, organizer: false }), 'past');
      await openMenu();

      expect(find('meetings-home-row-actions-delete')).toBeNull();
    });

    it('hands the row to the delete flow', async () => {
      const value = row({ ...INVITEE, organizer: true });
      await render(value);
      await choose('meetings-home-row-actions-delete');

      expect(deleteMeeting).toHaveBeenCalledWith(value);
    });
  });

  describe('Cancel Occurrence', () => {
    const DATE = { occurrence_id: 'synthetic-date', start_time: '2050-01-08T09:00:00.000Z', duration: 30 } as MeetingOccurrence;
    const NEXT = { ...DATE, occurrence_id: 'synthetic-next', start_time: '2050-01-01T09:00:00.000Z' } as MeetingOccurrence;
    const SERIES = {
      ...INVITEE,
      organizer: true,
      recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 },
      occurrences: [NEXT, DATE],
    } as unknown as Meeting;

    it('sits between the separator and the red Delete Meeting on a recurring meeting', async () => {
      await render(row(SERIES, { occurrence: DATE }));

      expect(await openMenu()).toEqual([
        'Copy Meeting Link',
        'Duplicate Meeting',
        'Message guests',
        'Resend Invites',
        'Resend your Invitation',
        'Remove Myself',
        'Cancel Occurrence',
        'Delete Meeting',
      ]);
      const cancel = find('meetings-home-row-actions-cancel-occurrence');
      expect(cancel?.previousElementSibling?.tagName.toLowerCase()).toBe('lfx-ui-menu-separator');
      expect(cancel?.nextElementSibling?.getAttribute('data-testid')).toBe('meetings-home-row-actions-delete');
    });

    it.each([
      ['a one-time meeting', row({ ...INVITEE, organizer: true }), 'upcoming' as MeetingDashboardView],
      ['a past meeting', row(SERIES, { occurrence: DATE }), 'past' as MeetingDashboardView],
      ['a viewer who is not an organizer', row({ ...SERIES, organizer: false } as Meeting, { occurrence: DATE }), 'upcoming' as MeetingDashboardView],
      ['a series with no date left', row({ ...SERIES, occurrences: [] } as Meeting), 'upcoming' as MeetingDashboardView],
    ])('is not offered on %s', async (_case, value, view) => {
      await render(value, view);
      await openMenu();

      expect(find('meetings-home-row-actions-cancel-occurrence')).toBeNull();
    });

    it("cancels the row's own date", async () => {
      const value = row(SERIES, { occurrence: DATE });
      await render(value);
      await choose('meetings-home-row-actions-cancel-occurrence');

      expect(cancelOccurrence).toHaveBeenCalledWith(value, DATE);
      expect(deleteMeeting).not.toHaveBeenCalled();
    });

    it('cancels the next date when the row carries none', async () => {
      const value = row(SERIES);
      await render(value);
      await choose('meetings-home-row-actions-cancel-occurrence');

      expect(cancelOccurrence).toHaveBeenCalledWith(value, NEXT);
    });

    it('cancels the shown date when the list left out its occurrence (#7232)', async () => {
      const value = row({ ...SERIES, occurrences: [] } as Meeting, { occurrenceId: '2524640400', startTime: '2050-01-01T09:00:00.000Z', durationMinutes: 45 });
      await render(value);
      await choose('meetings-home-row-actions-cancel-occurrence');

      expect(cancelOccurrence).toHaveBeenCalledWith(value, { occurrence_id: '2524640400', start_time: '2050-01-01T09:00:00.000Z', duration: 45 });
    });
  });

  describe('Copy Meeting Link', () => {
    it('copies the meeting link with its password and confirms with a dark toast', async () => {
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-copy-link');

      expect(copy).toHaveBeenCalledWith(`${environment.urls.home}/meetings/synthetic-meeting?password=synthetic-pass`);
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting link copied to clipboard' });
    });

    it('copies the past meeting page for a past row, without the passcode', async () => {
      const past = { ...INVITEE, meeting_and_occurrence_id: 'synthetic-meeting-occurrence' } as unknown as PastMeeting;
      await render(row(past), 'past');
      await choose('meetings-home-row-actions-copy-link');

      expect(copy).toHaveBeenCalledWith(`${environment.urls.home}/meetings/synthetic-meeting-occurrence`);
    });

    it('reports a failed copy', async () => {
      copy.mockReturnValue(false);
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-copy-link');

      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', position: 'bottom-center', message: 'Copy Failed' }));
    });
  });

  describe('Resend your Invitation', () => {
    it('offers a confirmation refresh while syncing and removes it after indexing', async () => {
      selfInvites.set(INVITEE.id, []);
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-refresh-invitation');
      expect(retrySelfInvites).toHaveBeenCalledTimes(1);
      expect(remove$).not.toHaveBeenCalled();
      selfInvites.delete(INVITEE.id);
      fixture.componentRef.setInput('row', row(INVITEE));
      await settle();
      expect(await openMenu()).not.toContain('Refresh invitation');
    });

    it('keeps removal available but hides resend until the self-invite is indexed', async () => {
      selfInvites.set(INVITEE.id, ['synthetic-self-reg']);
      await render(row(INVITEE));
      const items = await openMenu();
      expect(items).toContain('Remove Myself');
      expect(items).not.toContain('Resend your Invitation');

      selfInvites.delete(INVITEE.id);
      fixture.componentRef.setInput('row', row(INVITEE));
      await settle();
      (fixture.componentInstance as unknown as { resend: () => void }).resend();
      expect(resendOwn$).toHaveBeenCalledTimes(1);
    });

    it('does not resend from an open confirmation after a self-invite starts syncing', async () => {
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-resend');
      selfInvites.set(INVITEE.id, []);
      fixture.componentRef.setInput('row', row(INVITEE));
      find('meetings-home-row-actions-resend-confirm')?.querySelector('button')?.click();
      await settle();
      expect(resendOwn$).not.toHaveBeenCalled();
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it('asks first in an alertdialog with the meeting and the resend question, and sends nothing yet', async () => {
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-resend');

      const dialog = overlay.querySelector('[role="alertdialog"]');
      expect(dialog).not.toBeNull();
      expect(find('meetings-home-row-actions-resend-dialog')?.textContent).toContain('Resend your Invitation');
      expect(find('meetings-home-row-actions-resend-info')?.textContent).toContain('Synthetic sync');
      const message = find('meetings-home-row-actions-resend-message');
      expect(dialog?.getAttribute('aria-describedby')).toBe(message?.id);
      expect(message?.textContent?.trim()).toBe("Resend your invitation to “Synthetic sync”? We'll email it to your own address again.");
      expect(find('meetings-home-row-actions-resend-cancel')?.textContent?.trim()).toBe('Cancel');
      expect(find('meetings-home-row-actions-resend-confirm')?.textContent?.trim()).toBe('Resend');
      expect(resendOwn$).not.toHaveBeenCalled();
    });

    it('sends nothing on Cancel', async () => {
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-resend');
      find('meetings-home-row-actions-resend-cancel')?.querySelector('button')?.click();
      await settle();

      expect(resendOwn$).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it("resends for the row's occurrence once confirmed, closes the dialog and confirms with a dark toast", async () => {
      await render(row(INVITEE));
      await confirmResend();

      expect(resendOwn$).toHaveBeenCalledTimes(1);
      expect(resendOwn$).toHaveBeenCalledWith('synthetic-meeting', 'synthetic-occurrence');
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting invitation sent' });
    });

    it('keeps the dialog open, busy and undismissable until the send settles', async () => {
      const send$ = pendingResend();
      await render(row(INVITEE));
      await confirmResend();

      expect(find('meetings-home-row-actions-resend-confirm')?.querySelector('button')?.getAttribute('aria-busy')).toBe('true');
      find('meetings-home-row-actions-resend-cancel')?.querySelector('button')?.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      await settle();
      expect(overlay.querySelector('[role="alertdialog"]')).not.toBeNull();
      send$.next({ message: 'ok' });
      send$.complete();
      await settle();
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it('sends one resend for a double click on Resend', async () => {
      pendingResend();
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-resend');
      const confirm = find('meetings-home-row-actions-resend-confirm')?.querySelector('button');
      confirm?.click();
      confirm?.click();
      await settle();

      expect(resendOwn$).toHaveBeenCalledTimes(1);
    });

    it('reports a failed resend and closes the dialog', async () => {
      resendOwn$.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render(row(INVITEE));
      await confirmResend();

      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();

      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', message: 'Error', description: 'Unable to resend the invitation. Please try again.' })
      );
    });

    it('shows the trigger as loading while a resend is in flight', async () => {
      await render(row(INVITEE));
      resending.set(true);
      await settle();

      expect(trigger().getAttribute('aria-busy')).toBe('true');
    });
  });

  describe('Remove Myself', () => {
    it('asks first in an alertdialog with the meeting and the removal copy', async () => {
      await render(row({ ...INVITEE, invited_via_committee: true }));
      await choose('meetings-home-row-actions-remove');

      expect(overlay.querySelector('[role="alertdialog"]')).not.toBeNull();
      expect(find('meetings-home-row-actions-remove-info')?.textContent).toContain('Synthetic sync');
      expect(find('meeting-dialog-context-project')?.lastElementChild?.textContent?.trim()).toBe('Synthetic Project');
      const message = find('meetings-home-row-actions-remove-message');
      expect(find('meetings-home-row-actions-remove-info')?.compareDocumentPosition(message as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      const description = find('meetings-home-row-actions-remove-description');
      expect(overlay.querySelector('[role="alertdialog"]')?.getAttribute('aria-describedby')).toBe(description?.id);
      expect(description?.textContent).toContain("it won't invite you to this meeting again");
      expect(message?.textContent?.trim()).toBe(
        'Remove yourself from “Synthetic sync”? You will no longer be invited to any occurrence and will lose your RSVP.'
      );
      const notes = find('meetings-home-row-actions-remove-notes');
      expect(Array.from(notes?.querySelectorAll('li') ?? [], (item) => item.textContent?.trim())).toEqual([
        "You stay in the committee, but it won't invite you to this meeting again.",
      ]);
      expect(remove$).not.toHaveBeenCalled();
    });

    it('saves nothing on Cancel', async () => {
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-remove');
      find('meetings-home-row-actions-remove-cancel')?.querySelector('button')?.click();
      await settle();

      expect(remove$).not.toHaveBeenCalled();
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it('removes the registration, closes the dialog and confirms with a dark toast', async () => {
      await render(row(INVITEE));
      await confirmRemoval();

      expect(remove$).toHaveBeenCalledWith('synthetic-meeting', 'meetings-home');
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Removed from meeting' });
      expect(refreshUserMeetings).not.toHaveBeenCalled();
      expect(forgetSelfInvite).toHaveBeenCalledWith('synthetic-meeting', ['synthetic-reg']);
    });

    it('removes a registration just added from the row by its saved uid, before the feed lists it', async () => {
      const organizer = { ...INVITEE, organizer: true, invited: false, my_registrant_ids: [] } as Meeting;
      await render(row(organizer));
      await choose('meetings-home-row-actions-add-self');
      fixture.componentRef.setInput('row', row({ ...organizer, invited: true, my_registrant_ids: ['synthetic-self-reg'] }));
      await settle();
      await confirmRemoval();

      expect(remove$).toHaveBeenCalledWith('synthetic-meeting', 'meetings-home', 'synthetic-self-reg');
      expect(toastShow).toHaveBeenLastCalledWith({ variant: 'dark', message: 'Removed from meeting' });
    });

    it('does not delete while a no-UID self-invite is syncing, then allows retry after indexing', async () => {
      selfInvites.set(INVITEE.id, []);
      await render(row({ ...INVITEE, organizer: true, my_registrant_ids: undefined }));
      await confirmRemoval();

      expect(remove$).not.toHaveBeenCalled();
      expect(forgetSelfInvite).not.toHaveBeenCalled();
      expect(refreshUserMeetings).toHaveBeenCalledTimes(1);
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Invitation syncing' }));
      expect(toastShow).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'Removed from meeting' }));

      selfInvites.delete(INVITEE.id);
      fixture.componentRef.setInput('row', row({ ...INVITEE, organizer: true, my_registrant_ids: ['synthetic-new-reg'] }));
      await settle();
      await confirmRemoval();
      expect(remove$).toHaveBeenCalledWith('synthetic-meeting', 'meetings-home');
      expect(toastShow).toHaveBeenLastCalledWith({ variant: 'dark', message: 'Removed from meeting' });
    });

    it('still reports syncing if the indexed registration disappears before a no-UID removal', async () => {
      selfInvites.set(INVITEE.id, []);
      remove$.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render(row({ ...INVITEE, organizer: true, my_registrant_ids: ['synthetic-new-reg'] }));
      await confirmRemoval();

      expect(remove$).toHaveBeenCalledWith('synthetic-meeting', 'meetings-home');
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Invitation syncing' }));
      expect(toastShow).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    });

    it('reports a 404 as a failed removal when no self-invite is pending', async () => {
      remove$.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render(row(INVITEE));
      await confirmRemoval();

      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Error' }));
    });

    it('keeps the dialog open, busy and undismissable until the removal settles', async () => {
      const removal$ = new Subject<MeetingRegistrationRemovalResult>();
      remove$.mockReturnValue(removal$);
      await render(row(INVITEE));
      await confirmRemoval();

      expect(find('meetings-home-row-actions-remove-confirm')?.querySelector('button')?.getAttribute('aria-busy')).toBe('true');
      find('meetings-home-row-actions-remove-cancel')?.querySelector('button')?.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      await settle();
      expect(overlay.querySelector('[role="alertdialog"]')).not.toBeNull();
      removal$.next({ removed_registrant_ids: ['synthetic-reg'], remaining_registrant_ids: [] });
      removal$.complete();
      await settle();
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it('sends one removal for a double click on Remove Me', async () => {
      remove$.mockReturnValue(new Subject<MeetingRegistrationRemovalResult>());
      await render(row(INVITEE));
      await choose('meetings-home-row-actions-remove');
      const confirm = find('meetings-home-row-actions-remove-confirm')?.querySelector('button');
      confirm?.click();
      confirm?.click();
      await settle();

      expect(remove$).toHaveBeenCalledTimes(1);
    });

    it('reports a sticky error when some registrations could not be removed', async () => {
      remove$.mockReturnValue(of({ removed_registrant_ids: ['synthetic-reg'], remaining_registrant_ids: ['synthetic-other-reg'] }));
      await render(row(INVITEE));
      await confirmRemoval();

      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', position: 'bottom-center', message: 'Removal incomplete' }));
      expect(toastShow.mock.lastCall?.[0]).not.toHaveProperty('duration');
      expect(refreshUserMeetings).toHaveBeenCalledWith();
    });

    it('reports a failed removal', async () => {
      remove$.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render(row(INVITEE));
      await confirmRemoval();

      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', message: 'Error', description: 'Unable to remove you from this meeting. Please try again.' })
      );
      expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
    });
  });

  describe('Add Myself', () => {
    const ORGANIZER = { ...INVITEE, organizer: true, invited: false, my_registrant_ids: [] } as Meeting;

    it('adds the viewer, marks the row invited and confirms with a dark toast', async () => {
      await render(row(ORGANIZER));
      await choose('meetings-home-row-actions-add-self');

      expect(add$).toHaveBeenCalledWith('synthetic-meeting');
      expect(markSelfInvited).toHaveBeenCalledWith('synthetic-meeting', ['synthetic-self-reg']);
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Added to meeting' });
      expect(refreshUserMeetings).toHaveBeenCalledWith();
    });

    it('marks the row invited with the listed rows when the roster already has the viewer', async () => {
      add$.mockReturnValue(of<MeetingSelfInviteResult>({ status: 'already-listed', registrants: [{ uid: 'synthetic-listed' } as MeetingRegistrant] }));
      await render(row(ORGANIZER));
      await choose('meetings-home-row-actions-add-self');

      expect(markSelfInvited).toHaveBeenCalledWith('synthetic-meeting', ['synthetic-listed']);
      expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: "You're already a guest of this meeting" });
    });

    it('points to Add Guests when the viewer cannot be resolved as a guest', async () => {
      add$.mockReturnValue(of<MeetingSelfInviteResult>({ status: 'unavailable' }));
      await render(row(ORGANIZER));
      await choose('meetings-home-row-actions-add-self');

      expect(markSelfInvited).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Add Yourself' }));
      expect(refreshUserMeetings).not.toHaveBeenCalled();
    });

    it('reports a failed add', async () => {
      add$.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render(row(ORGANIZER));
      await choose('meetings-home-row-actions-add-self');

      expect(markSelfInvited).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', message: 'Error', description: 'Unable to add you to this meeting. Please try again.' })
      );
    });

    it('shows the trigger busy and keeps the menu closed while an add is pending', async () => {
      addingSelf.set(true);
      await render(row(ORGANIZER));

      expect(trigger().getAttribute('aria-busy')).toBe('true');
      expect(await openMenu()).toEqual([]);
      expect(find('meetings-home-row-actions-add-self')).toBeNull();
      expect(add$).not.toHaveBeenCalled();
    });
  });

  describe('Message Guests and Resend Invites (#6840)', () => {
    const ORGANIZER = { ...INVITEE, organizer: true, my_registrant_ids: [] } as Meeting;

    it('opens the dialogs on the row date for an organizer of an upcoming meeting', async () => {
      const date = { occurrence_id: 'synthetic-occurrence', start_time: '2026-11-05T15:00:00Z' } as MeetingOccurrence;
      await render(row(ORGANIZER, { occurrence: date }));

      expect(await openMenu()).toContain('Message guests');
      find('meetings-home-row-actions-message-guests')?.click();
      await settle();
      expect(openMessage).toHaveBeenCalledWith(expect.objectContaining({ meeting: ORGANIZER, occurrence: date, origin: 'page', selectedRegistrantUids: [] }));

      await choose('meetings-home-row-actions-resend-invites');
      expect(openResend).toHaveBeenCalledWith(expect.objectContaining({ meeting: ORGANIZER, occurrence: date, origin: 'page', selectedRegistrantUids: [] }));
    });

    it.each([
      ['an invitee', row(INVITEE), 'upcoming'],
      ['a past meeting', row(ORGANIZER), 'past'],
      ['a cancelled date', row(ORGANIZER, { occurrence: { occurrence_id: 'x', start_time: '', status: 'cancel' } as MeetingOccurrence }), 'upcoming'],
    ] as [string, MeetingHomeRow, MeetingDashboardView][])('hides them on %s', async (_name, value, view) => {
      await render(value, view);

      expect(await openMenu()).not.toContain('Message guests');
      expect(find('meetings-home-row-actions-resend-invites')).toBeNull();
    });
  });
});
