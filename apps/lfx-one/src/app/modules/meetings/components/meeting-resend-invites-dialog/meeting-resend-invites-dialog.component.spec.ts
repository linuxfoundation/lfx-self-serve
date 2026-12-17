// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Meeting, MeetingOccurrence, ResendMeetingInvitesResponse } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MeetingResendInvitesDialogComponent } from './meeting-resend-invites-dialog.component';

/** State-only: the audience picker is stubbed by its count. */
@Component({ selector: 'lfx-meeting-resend-invites-dialog-state', template: '' })
class ResendDialogStateComponent extends MeetingResendInvitesDialogComponent {
  protected override readonly recipientCount = signal(2).asReadonly();
  protected override readonly rosterReady = signal(true).asReadonly();
}

const OCCURRENCES: MeetingOccurrence[] = [
  { occurrence_id: '4070948400', start_time: '2099-01-01T13:00:00Z', duration: 60 },
  { occurrence_id: '4071553200', start_time: '2099-01-08T13:00:00Z', duration: 60 },
];
const MEETING = {
  id: 'm-1',
  title: 'Sync',
  start_time: '2099-01-01T13:00:00Z',
  duration: 60,
  organizer: true,
  recurrence: { type: 2 },
  occurrences: OCCURRENCES,
} as unknown as Meeting;

async function mount(options: { meeting?: Meeting; selectedUids?: string[]; occurrence?: MeetingOccurrence | null; resend?: ReturnType<typeof vi.fn> } = {}) {
  const resendMeetingInvites = options.resend ?? vi.fn().mockReturnValue(of({ total: 2, sent: 2, failed: 0, uncertain: 0, failed_recipients: [] }));
  const add = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MeetingService, useValue: { resendMeetingInvites } },
      { provide: MessageService, useValue: { add } },
    ],
  });
  const fixture = TestBed.createComponent(ResendDialogStateComponent);
  fixture.componentRef.setInput('meeting', options.meeting ?? MEETING);
  fixture.componentRef.setInput('selectedUids', options.selectedUids ?? []);
  fixture.componentRef.setInput('occurrence', options.occurrence ?? null);
  const component = fixture.componentInstance;
  const resent = vi.fn();
  component.resent.subscribe(resent);
  component.visible.set(true);
  fixture.detectChanges();
  return { fixture, component, resendMeetingInvites, add, resent };
}

describe('MeetingResendInvitesDialogComponent', () => {
  it('starts on the shown date, addressed to all guests even when the meeting collects responses', async () => {
    const { component } = await mount({ meeting: { ...MEETING, is_invite_responses_enabled: true } as Meeting, occurrence: OCCURRENCES[1] });

    expect(component.occurrenceId()).toBe('4071553200');
    expect(component.audience()).toEqual({ all: true, responses: [], committee_uids: [], registrant_uids: [] });
  });

  it('starts on the next date, for everyone, or for the picked guests', async () => {
    expect((await mount()).component.audience().all).toBe(true);
    TestBed.resetTestingModule();
    const { component } = await mount({ selectedUids: ['a'] });

    expect(component.occurrenceId()).toBe('4070948400');
    expect(component.audience().registrant_uids).toEqual(['a']);
  });

  it('resends and reports the result', async () => {
    const { component, resendMeetingInvites, add, resent } = await mount();

    component.onResend();

    expect(resendMeetingInvites).toHaveBeenCalledWith('m-1', { occurrence_id: '4070948400', audience: component.audience() });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Invite resent to 2 guests.' }));
    expect(resent).toHaveBeenCalled();
    expect(component.visible()).toBe(false);
  });

  it('closes without clearing the selection when the resend may not have gone out', async () => {
    const { component, add, resent } = await mount({
      resend: vi.fn().mockReturnValue(of({ total: 2, sent: 0, failed: 0, uncertain: 2, failed_recipients: [] })),
    });

    component.onResend();

    expect(add).toHaveBeenCalled();
    expect(resent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(false);
  });

  it('stays open, with the selection, when no invitation could be resent', async () => {
    const { component, add, resent } = await mount({
      resend: vi.fn().mockReturnValue(of({ total: 2, sent: 0, failed: 2, uncertain: 0, failed_recipients: [] })),
    });

    component.onResend();

    expect(add).toHaveBeenCalled();
    expect(resent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
    expect(component.sending()).toBe(false);
  });

  it('lets a reply to a resend from an earlier opening report its outcome without closing the new one', async () => {
    const reply = new Subject<ResendMeetingInvitesResponse>();
    const { fixture, component, add, resent } = await mount({ resend: vi.fn().mockReturnValue(reply) });
    component.onResend();

    component.visible.set(false);
    fixture.detectChanges();
    component.visible.set(true);
    fixture.detectChanges();
    expect(component.sending()).toBe(false);

    reply.next({ total: 2, sent: 2, failed: 0, uncertain: 0, failed_recipients: [] });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Invites resent' }));
    expect(resent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
  });

  it('keeps the dialog open on a rate limit', async () => {
    const error = new HttpErrorResponse({ status: 429 });
    const { component, add } = await mount({ resend: vi.fn().mockReturnValue(throwError(() => error)) });

    component.onResend();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: "You've sent several messages recently. Try again later." }));
    expect(component.visible()).toBe(true);
  });
});

describe('MeetingResendInvitesDialogComponent — over the guest list', () => {
  it('moves focus to its title and closes on Escape without the event reaching the drawer underneath, as a dialog', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: MeetingService, useValue: { resendMeetingInvites: vi.fn(), getMeetingRegistrants: vi.fn().mockReturnValue(of([])) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(MeetingResendInvitesDialogComponent);
    fixture.componentRef.setInput('meeting', MEETING);
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // The dialog is appended to the body, outside the host element.
    const note = document.body.querySelector('[data-testid="meeting-resend-invites-note"]') as HTMLElement;
    expect(document.activeElement?.textContent?.trim()).toBe('Resend invites');
    expect(note.textContent).toContain('Guests get the original invitation again.');
    expect(document.body.querySelector('[data-testid="meeting-resend-invites-dialog"]')).not.toBeNull();
    const reachedDocument = vi.fn();
    document.addEventListener('keydown', reachedDocument);

    note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.removeEventListener('keydown', reachedDocument);

    expect(reachedDocument).not.toHaveBeenCalled();
    expect(fixture.componentInstance.visible()).toBe(false);
  });
});
