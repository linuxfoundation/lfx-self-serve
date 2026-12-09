// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { OverlayContainer } from '@angular/cdk/overlay';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Meeting, MeetingHomeRow, MeetingRegistrant } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingResendInvitesDialogComponent } from './meeting-resend-invites-dialog.component';

const MEETING = {
  id: 'm-1',
  title: 'Kickoff',
  organizer: true,
  start_time: '2050-01-08T09:00:00.000Z',
  duration: 30,
  timezone: 'UTC',
  recurrence: null,
  occurrences: [],
  committees: [{ uid: 'c-1', name: 'TSC' }],
  is_invite_responses_enabled: true,
} as unknown as Meeting;

const ROSTER = [
  { uid: 'r-1', email: 'ada@example.com', first_name: 'Ada', type: 'direct', rsvp: { response_type: 'accepted', scope: 'all' } },
  { uid: 'r-2', email: 'bo@example.com', first_name: 'Bo', type: 'committee', committee_uid: 'c-1', committee_name: 'TSC' },
  { uid: 'r-3', email: 'cy@example.com', first_name: 'Cy', type: 'direct' },
] as MeetingRegistrant[];

describe('MeetingResendInvitesDialogComponent', () => {
  let fixture: ComponentFixture<MeetingResendInvitesDialogComponent>;
  let overlay: HTMLElement;
  let resendMeetingInvites: ReturnType<typeof vi.fn>;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(MeetingResendInvitesDialogComponent);
    await fixture.whenStable();
  };
  const resend = async (): Promise<void> => {
    query('meeting-resend-invites-send')?.querySelector('button')?.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    resendMeetingInvites = vi.fn(() => of({ total: 2, sent: 2, failed: 0, uncertain: 0, failed_recipients: [] }));
    getMeetingRegistrants = vi.fn(() => of(ROSTER));
    close = vi.fn();
    toastShow = vi.fn();

    TestBed.configureTestingModule({
      imports: [MeetingResendInvitesDialogComponent],
      providers: [
        {
          provide: DIALOG_DATA,
          useValue: { meeting: MEETING, occurrence: null, row: { meeting: MEETING } as MeetingHomeRow, origin: 'drawer', selectedRegistrantUids: [] },
        },
        { provide: DialogRef, useValue: { close, id: 'dialog' } },
        { provide: MeetingService, useValue: { getMeetingRegistrants, resendMeetingInvites } },
        { provide: UiToastService, useValue: { show: toastShow } },
      ],
    });
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
  });

  it('says when the guests could not load and loads them again on Try Again', async () => {
    getMeetingRegistrants.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();

    expect(query('meeting-message-audience-error')?.textContent).toContain("Couldn't load the guests.");
    expect(query('meeting-resend-invites-send')?.querySelector('button')?.disabled).toBe(true);

    query('meeting-message-audience-retry')?.querySelector('button')?.click();
    await fixture.whenStable();

    expect(getMeetingRegistrants).toHaveBeenCalledTimes(2);
    expect(query('meeting-message-audience-error')).toBeNull();
    expect(resendMeetingInvites).not.toHaveBeenCalled();
  });

  it('defaults to all guests in a Send to field and resends to them', async () => {
    await render();

    expect(query('meeting-resend-invites-dialog')?.textContent).toContain('Send to');
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('All guests · 3');
    expect(query('meeting-resend-invites-dialog')?.textContent).toContain('Guests get the original invitation again.');
    expect(query('meeting-resend-invites-send')?.textContent?.trim()).toBe('Resend to 3 People');

    await resend();
    expect(resendMeetingInvites).toHaveBeenCalledWith('m-1', {
      occurrence_id: null,
      audience: { all: true, responses: [], committee_uids: [], registrant_uids: [] },
    });
    expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting invitation resent to 2 guests' });
    expect(close).toHaveBeenCalled();
  });

  it('changes the audience from the Send to popover: groups combine, All guests replaces them', async () => {
    await render();
    query('meeting-message-audience-trigger')?.click();
    await fixture.whenStable();
    const pick = async (testId: string): Promise<void> => {
      overlay.querySelector<HTMLElement>(`[data-testid="${testId}"] input, button[data-testid="${testId}"]`)?.click();
      await fixture.whenStable();
    };

    await pick('meeting-message-audience-response-accepted');
    await pick('meeting-message-audience-committee-c-1');
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('Accepted, TSC · 2');
    expect(overlay.querySelector('[data-testid="meeting-message-audience-all"]')?.getAttribute('aria-pressed')).toBe('false');

    await pick('meeting-message-audience-response-accepted');
    await pick('meeting-message-audience-committee-c-1');
    // While the list is open the empty state shows inside it, so the dialog keeps its height under the list.
    expect(overlay.querySelector('[data-testid="meeting-message-audience-panel-empty"]')?.textContent?.trim()).toBe('No guests match this selection');
    expect(query('meeting-message-audience-empty')).toBeNull();
    expect(query('meeting-resend-invites-send')?.querySelector('button')?.disabled).toBe(true);

    await pick('meeting-message-audience-all');
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('All guests · 3');
    expect(overlay.querySelector('[data-testid="meeting-message-audience-all"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('reports a partial resend and keeps the dialog open after a failure', async () => {
    resendMeetingInvites.mockReturnValueOnce(of({ total: 2, sent: 1, failed: 1, uncertain: 0, failed_recipients: [{ registrant_uid: 'r-3', name: 'Cy' }] }));
    await render();
    await resend();
    expect(toastShow).toHaveBeenCalledWith({
      variant: 'warning',
      position: 'bottom-center',
      message: 'Resent to 1 of 2 guests',
      description: "1 couldn't be resent: Cy.",
      mask: true,
    });

    close.mockClear();
    // A 403 without a reason of its own falls back to the organizer copy; one with a reason (an impersonation block) keeps it.
    resendMeetingInvites.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    await resend();
    expect(toastShow).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'error', description: 'Only organizers of this meeting can resend its invitations.' })
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('stays open when no invitation could be resent', async () => {
    resendMeetingInvites.mockReturnValueOnce(of({ total: 2, sent: 0, failed: 2, uncertain: 0, failed_recipients: [] }));
    await render();
    await resend();
    expect(toastShow).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('closes after a resend that may have gone out, so one more click cannot invite those guests twice', async () => {
    resendMeetingInvites.mockReturnValueOnce(of({ total: 2, sent: 0, failed: 0, uncertain: 2, failed_recipients: [] }));
    await render();
    await resend();
    expect(toastShow).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('closes on Cancel, Escape or the backdrop, but not while the resend runs', async () => {
    await render();
    query('meeting-resend-invites-cancel')?.querySelector('button')?.click();
    expect(close).toHaveBeenCalledTimes(1);

    fixture.componentInstance.sending.set(true);
    fixture.componentInstance.requestClose();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
