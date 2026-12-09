// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { Meeting, MeetingHomeRow, MeetingOccurrence, MeetingRegistrant, SendMeetingMessageResponse } from '@lfx-one/shared/interfaces';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingMessageDialogComponent } from './meeting-message-dialog.component';

const OCCURRENCES = [
  { occurrence_id: '2525245200', start_time: '2050-01-08T09:00:00.000Z', duration: 30 },
  { occurrence_id: '2525850000', start_time: '2050-01-15T09:00:00.000Z', duration: 30 },
] as MeetingOccurrence[];

const MEETING = {
  id: 'm-1',
  title: 'Weekly sync',
  organizer: true,
  start_time: '2050-01-08T09:00:00.000Z',
  duration: 30,
  timezone: 'UTC',
  recurrence: { type: 2 },
  occurrences: OCCURRENCES,
  cancelled_occurrences: [],
  committees: [],
  is_invite_responses_enabled: true,
} as unknown as Meeting;

const ROW = { meeting: MEETING, title: MEETING.title, occurrence: OCCURRENCES[1], occurrenceId: '2525850000' } as MeetingHomeRow;

const ROSTER = [
  { uid: 'r-1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lane', type: 'direct' },
  { uid: 'r-2', email: 'bo@example.com', first_name: 'Bo', last_name: 'Kim', type: 'direct' },
  { uid: 'r-3', email: '', first_name: 'Cy', last_name: 'Ng', type: 'direct' },
] as MeetingRegistrant[];

const SENT: SendMeetingMessageResponse = { total: 3, sent: 2, failed: 0, uncertain: 0, skipped: 1, filtered: 0, failed_recipients: [] };

describe('MeetingMessageDialogComponent', () => {
  let fixture: ComponentFixture<MeetingMessageDialogComponent>;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;
  let sendMeetingMessage: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  let modalAnswer: boolean;
  let onSent: ReturnType<typeof vi.fn>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = async (testId: string): Promise<void> => {
    query(testId)?.querySelector('button')?.click();
    await fixture.whenStable();
  };
  const instance = () =>
    fixture.componentInstance as unknown as {
      form: FormGroup<{ body: FormControl<string> }>;
      subject: () => string;
      editSubject: (value: string) => void;
    };
  const writeBody = async (html: string): Promise<void> => {
    instance().form.controls.body.setValue(html);
    await fixture.whenStable();
  };
  const render = async (data: Partial<MeetingMessageDialogData> = {}): Promise<void> => {
    TestBed.overrideProvider(DIALOG_DATA, {
      useValue: { meeting: MEETING, occurrence: OCCURRENCES[1], row: ROW, origin: 'drawer', selectedRegistrantUids: [], onSent, ...data },
    });
    fixture = TestBed.createComponent(MeetingMessageDialogComponent);
    await fixture.whenStable();
  };

  beforeEach(() => {
    getMeetingRegistrants = vi.fn(() => of(ROSTER));
    sendMeetingMessage = vi.fn(() => of(SENT));
    close = vi.fn();
    toastShow = vi.fn();
    modalAnswer = true;
    onSent = vi.fn();

    TestBed.configureTestingModule({
      imports: [MeetingMessageDialogComponent],
      providers: [
        { provide: DIALOG_DATA, useValue: {} },
        { provide: DialogRef, useValue: { close, id: 'dialog' } },
        { provide: MeetingService, useValue: { getMeetingRegistrants, sendMeetingMessage } },
        { provide: UserService, useValue: { user: signal({ name: 'Pat Organizer', email: 'pat@example.com' }), viewerUsername: signal('pat') } },
        { provide: UiToastService, useValue: { show: toastShow } },
        { provide: UiModalService, useValue: { open: vi.fn(() => ({ closed: of(modalAnswer) })) } },
      ],
    });
  });

  it('opens on the date it was opened for with the organizer roster, the counted audience and a prefilled subject', async () => {
    await render();

    expect(getMeetingRegistrants).toHaveBeenCalledWith('m-1', true, '2525850000', true, undefined, true);
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('All guests · 2');
    expect(query('meeting-message-audience-missing-email')?.textContent?.trim()).toBe('1 guest has no email address and will be skipped');
    expect(query('meeting-message-from')?.textContent).toContain('Pat Organizer via LFX');
    expect(query('meeting-message-from')?.textContent).toContain('with a link to contact you at pat@example.com');
    expect(instance().subject()).toMatch(/^Weekly sync · \w{3}, Jan 1[45]$/);
    expect(query('meeting-message-send')?.textContent?.trim()).toBe('Send to 2 People');
  });

  it('defaults to the selected guests when opened from a selection', async () => {
    await render({ selectedRegistrantUids: ['r-1'] });

    expect(query('meeting-message-audience-trigger')?.textContent).toContain('Selected guests · 1');
  });

  it('enables Send only once a message is written', async () => {
    await render();
    const send = (): HTMLButtonElement | null | undefined => query('meeting-message-send')?.querySelector('button');
    expect(send()?.disabled).toBe(true);

    await writeBody('<p>   </p>');
    expect(send()?.disabled).toBe(true);

    await writeBody('<p>Hi</p>');
    expect(send()?.disabled).toBe(false);
  });

  it('prefills a subject within the limit for a long meeting title, so Send stays usable', async () => {
    await render({ meeting: { ...MEETING, title: 'x'.repeat(300) }, occurrence: null });
    expect(instance().subject().length).toBeLessThanOrEqual(200);
    await writeBody('<p>Hi</p>');
    expect(query('meeting-message-send')?.querySelector('button')?.disabled).toBe(false);

    instance().editSubject('y'.repeat(201));
    await fixture.whenStable();
    expect(query('meeting-message-send')?.querySelector('button')?.disabled).toBe(true);
  });

  it('asks for a subject before sending', async () => {
    await render();
    await writeBody('<p>Hi</p>');
    instance().editSubject('');
    await click('meeting-message-send');

    expect(query('meeting-message-subject')?.textContent).toContain('Enter a subject');
    expect(sendMeetingMessage).not.toHaveBeenCalled();
  });

  it('sends with no test, preview or confirmation, and notes that each guest gets their own email', async () => {
    await render();

    expect(query('meeting-message-send-test')).toBeNull();
    expect(query('meeting-message-preview-toggle')).toBeNull();
    expect(query('meeting-message-include-details')).toBeNull();
    expect(query('meeting-message-note')?.textContent).toContain('Each guest receives an individual email.');
    expect(TestBed.inject(UiModalService).open).not.toHaveBeenCalled();
  });

  it('closes from Cancel like Close, asking before it discards a draft', async () => {
    await render();
    await click('meeting-message-cancel');
    expect(close).toHaveBeenCalledTimes(1);

    close.mockClear();
    await writeBody('<p>Draft</p>');
    modalAnswer = false;
    await click('meeting-message-cancel');
    expect(close).not.toHaveBeenCalled();
  });

  it('sends, reports the result and closes', async () => {
    await render();
    await writeBody('<p>See you <strong>Thursday</strong></p>');
    await click('meeting-message-send');

    expect(sendMeetingMessage).toHaveBeenCalledWith('m-1', {
      occurrence_id: '2525850000',
      audience: { all: true, responses: [], committee_uids: [], registrant_uids: [] },
      subject: instance().subject(),
      body_html: '<p>See you <strong>Thursday</strong></p>',
      include_meeting_details: true,
    });
    expect(toastShow).toHaveBeenCalledWith({ variant: 'dark', message: 'Message sent to 2 guests' });
    expect(onSent).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('keeps the dialog, the draft and the selection when nobody got the message', async () => {
    sendMeetingMessage.mockReturnValue(of({ ...SENT, sent: 0, failed: 2, skipped: 1 }));
    await render();
    await writeBody('<p>Hi</p>');
    await click('meeting-message-send');

    expect(toastShow).toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(instance().form.controls.body.value).toBe('<p>Hi</p>');
  });

  it('keeps the draft and its guests out of Session Replay', async () => {
    await render();
    expect(document.querySelector('[data-testid="meeting-message-dialog"]')?.getAttribute('data-dd-privacy')).toBe('mask');
    // The To trigger names the chosen committees, so it is masked with a fixed action name too.
    const audience = document.querySelector('lfx-meeting-message-audience');
    expect(audience?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(audience?.getAttribute('data-dd-action-name')).toBe('Message audience');
    for (const name of ['Message subject', 'Message body', 'Message sender note']) {
      expect(document.querySelector(`[data-dd-action-name="${name}"]`)).not.toBeNull();
    }
  });

  it('freezes the recipients, subject and message while the send runs, and frees them if it fails', async () => {
    const reply = new Subject<typeof SENT>();
    sendMeetingMessage.mockReturnValue(reply);
    await render();
    await writeBody('<p>Hi</p>');
    await click('meeting-message-send');

    const frozen = (): (string | null | undefined)[] =>
      ['lfx-meeting-message-audience', '[data-dd-action-name="Message subject"]', '[data-dd-action-name="Message body"]'].map((selector) =>
        document.querySelector(selector)?.getAttribute('inert')
      );
    expect(frozen()).toEqual(['', '', '']);

    reply.error(new HttpErrorResponse({ status: 502 }));
    await fixture.whenStable();
    expect(frozen()).toEqual([null, null, null]);
  });

  it('keeps the dialog and the draft open on a rate limit', async () => {
    sendMeetingMessage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429, error: { error: 'Too many requests' } })));
    await render();
    await writeBody('<p>Hi</p>');
    await click('meeting-message-send');

    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', description: "You've sent several messages recently. Try again later." })
    );
    expect(close).not.toHaveBeenCalled();
    expect(instance().form.controls.body.value).toBe('<p>Hi</p>');
  });

  it('asks before discarding a draft and refuses to close while sending', async () => {
    await render();
    expect(fixture.componentInstance.canClose()).toBe(true);

    await writeBody('<p>Draft</p>');
    modalAnswer = false;
    await expect(fixture.componentInstance.canClose()).resolves.toBe(false);
    modalAnswer = true;
    await expect(fixture.componentInstance.canClose()).resolves.toBe(true);

    sendMeetingMessage.mockReturnValue(new Subject());
    await click('meeting-message-send');
    expect(fixture.componentInstance.canClose()).toBe(false);
  });

  it('closes the discard prompt with the dialog, so a late answer never closes a gone dialog', async () => {
    await render();
    await writeBody('<p>Draft</p>');
    const answer = new Subject<boolean | undefined>();
    const closePrompt = vi.fn((value?: boolean) => {
      answer.next(value);
      answer.complete();
    });
    const open = TestBed.inject(UiModalService).open as unknown as ReturnType<typeof vi.fn>;
    open.mockReturnValue({ closed: answer, close: closePrompt });

    const request = fixture.componentInstance.requestClose();
    // A second close request waits on the same prompt rather than stacking another.
    void fixture.componentInstance.requestClose();
    expect(open).toHaveBeenCalledTimes(1);

    fixture.destroy();
    await request;

    expect(closePrompt).toHaveBeenCalledWith(false);
    expect(close).not.toHaveBeenCalled();
  });

  it('closes on request once the organizer agrees to discard the draft', async () => {
    await render();
    await writeBody('<p>Draft</p>');

    modalAnswer = false;
    await fixture.componentInstance.requestClose();
    expect(close).not.toHaveBeenCalled();

    modalAnswer = true;
    await fixture.componentInstance.requestClose();
    expect(close).toHaveBeenCalled();
  });
});
