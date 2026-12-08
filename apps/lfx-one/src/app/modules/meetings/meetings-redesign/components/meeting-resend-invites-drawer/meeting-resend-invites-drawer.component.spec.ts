// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { OverlayContainer } from '@angular/cdk/overlay';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Meeting, MeetingRegistrant } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingResendInvitesDrawerComponent } from './meeting-resend-invites-drawer.component';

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

describe('MeetingResendInvitesDrawerComponent', () => {
  let fixture: ComponentFixture<MeetingResendInvitesDrawerComponent>;
  let overlay: HTMLElement;
  let resendMeetingInvites: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let requestClose: ReturnType<typeof vi.fn<() => void>>;
  let toastShow: ReturnType<typeof vi.fn>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(MeetingResendInvitesDrawerComponent);
    await fixture.whenStable();
  };
  const resend = async (): Promise<void> => {
    query('meeting-resend-invites-send')?.querySelector('button')?.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    resendMeetingInvites = vi.fn(() => of({ total: 2, sent: 2, failed: 0, failed_recipients: [] }));
    close = vi.fn();
    requestClose = vi.fn<() => void>();
    toastShow = vi.fn();
    const drawer = new UiDrawerContext();
    drawer.requestClose = requestClose;

    TestBed.configureTestingModule({
      imports: [MeetingResendInvitesDrawerComponent],
      providers: [
        { provide: DIALOG_DATA, useValue: { meeting: MEETING, occurrence: null, selectedRegistrantUids: [] } },
        { provide: DialogRef, useValue: { close, id: 'drawer' } },
        { provide: UiDrawerContext, useValue: drawer },
        { provide: MeetingService, useValue: { getMeetingRegistrants: vi.fn(() => of(ROSTER)), resendMeetingInvites } },
        { provide: UiToastService, useValue: { show: toastShow } },
      ],
    });
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
  });

  it('defaults to the guests who have not answered and resends to them', async () => {
    await render();

    expect(query('meeting-message-audience-trigger')?.textContent).toContain('Awaiting · 2');
    expect(query('meeting-message-occurrence-label')?.textContent).toContain('Jan 8');
    expect(query('meeting-resend-invites-note')?.textContent).toContain("Adding a note isn't supported yet.");
    expect(query('meeting-resend-invites-send')?.textContent?.trim()).toBe('Resend Invite to 2 People');

    await resend();
    expect(resendMeetingInvites).toHaveBeenCalledWith('m-1', {
      occurrence_id: null,
      audience: { all: false, responses: ['pending'], committee_uids: [], registrant_uids: [] },
    });
    expect(toastShow).toHaveBeenCalledWith({ variant: 'success', message: 'Invite resent to 2 guests' });
    expect(close).toHaveBeenCalled();
  });

  it('changes the audience from the To popover, combining groups', async () => {
    await render();
    query('meeting-message-audience-trigger')?.querySelector('button')?.click();
    await fixture.whenStable();

    overlay.querySelector<HTMLInputElement>('[data-testid="meeting-message-audience-response-pending"] input')?.click();
    await fixture.whenStable();
    expect(query('meeting-message-audience-empty')?.textContent?.trim()).toBe('Choose at least one group of guests');
    expect(query('meeting-resend-invites-send')?.querySelector('button')?.disabled).toBe(true);

    overlay.querySelector<HTMLInputElement>('[data-testid="meeting-message-audience-response-accepted"] input')?.click();
    overlay.querySelector<HTMLInputElement>('[data-testid="meeting-message-audience-committee-c-1"] input')?.click();
    await fixture.whenStable();
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('Accepted, TSC · 2');
  });

  it('reports a partial resend and keeps the drawer open after a failure', async () => {
    resendMeetingInvites.mockReturnValueOnce(of({ total: 2, sent: 1, failed: 1, failed_recipients: [{ registrant_uid: 'r-3', name: 'Cy' }] }));
    await render();
    await resend();
    expect(toastShow).toHaveBeenCalledWith({ variant: 'warning', message: 'Resent to 1 of 2 guests', description: "1 couldn't be resent: Cy." });

    close.mockClear();
    resendMeetingInvites.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'Forbidden' } })));
    await resend();
    expect(toastShow).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'error', description: 'Only organizers of this meeting can resend its invitations.' })
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('closes through the drawer guard on Cancel', async () => {
    await render();
    query('meeting-resend-invites-cancel')?.querySelector('button')?.click();

    expect(requestClose).toHaveBeenCalled();
  });
});
