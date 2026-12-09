// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meeting, SendMeetingMessageResponse } from '@lfx-one/shared/interfaces';
import { buildMeetingMessageSubject } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MeetingMessageDrawerComponent } from './meeting-message-drawer.component';

/** State-only: the audience picker is stubbed by its count, so the send flow runs without markup. */
@Component({ selector: 'lfx-meeting-message-drawer-state', template: '', providers: [ConfirmationService] })
class MessageDrawerStateComponent extends MeetingMessageDrawerComponent {
  public readonly count = signal(3);
  protected override readonly recipientCount = this.count.asReadonly();
  protected override readonly rosterReady = signal(true).asReadonly();
}

const MEETING = { id: 'm-1', title: 'Sync', start_time: '2099-01-01T13:00:00Z', duration: 60, timezone: 'UTC', organizer: true } as unknown as Meeting;
const SENT: SendMeetingMessageResponse = { total: 3, sent: 3, failed: 0, uncertain: 0, skipped: 0, filtered: 0, failed_recipients: [] };

async function mount(options: { selectedUids?: string[]; send?: ReturnType<typeof vi.fn> } = {}) {
  const sendMeetingMessage = options.send ?? vi.fn().mockReturnValue(of(SENT));
  const add = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MeetingService, useValue: { sendMeetingMessage } },
      { provide: MessageService, useValue: { add } },
      { provide: UserService, useValue: { user: signal({ name: 'Ada Byron', email: 'ada@example.com' }) } },
    ],
  });
  const fixture = TestBed.createComponent(MessageDrawerStateComponent);
  fixture.componentRef.setInput('meeting', MEETING);
  fixture.componentRef.setInput('selectedUids', options.selectedUids ?? []);
  const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
  const component = fixture.componentInstance;
  const sent = vi.fn();
  component.sent.subscribe(sent);
  component.visible.set(true);
  fixture.detectChanges();
  return { fixture, component, sendMeetingMessage, add, confirm, sent };
}

const lastConfirmation = (confirm: ReturnType<typeof vi.spyOn>): Confirmation => confirm.mock.calls.at(-1)?.[0] as Confirmation;

describe('MeetingMessageDrawerComponent', () => {
  it('starts a draft addressed to everyone, with the date in the subject', async () => {
    const { component } = await mount();

    expect(component.audience()).toEqual({ all: true, responses: [], committee_uids: [], registrant_uids: [] });
    expect(component.form.controls.subject.value).toBe(buildMeetingMessageSubject('Sync', MEETING.start_time));
  });

  it('starts addressed to the guests picked on the list', async () => {
    const { component } = await mount({ selectedUids: ['a', 'b'] });

    expect(component.audience()).toEqual({ all: false, responses: [], committee_uids: [], registrant_uids: ['a', 'b'] });
  });

  it('asks for a body before sending', async () => {
    const { component, sendMeetingMessage } = await mount();

    component.onSendClick();

    expect(sendMeetingMessage).not.toHaveBeenCalled();
    expect(component.form.controls.body.touched).toBe(true);
  });

  it('enables Send only once the message has visible text', async () => {
    const { component, fixture } = await mount();
    const canSend = (): boolean => (component as unknown as { canSend: () => boolean }).canSend();
    expect(canSend()).toBe(false);

    component.form.controls.body.setValue('<p>   </p>');
    fixture.detectChanges();
    expect(canSend()).toBe(false);

    component.form.controls.body.setValue('<p>Hi</p>');
    fixture.detectChanges();
    expect(canSend()).toBe(true);
  });

  it('treats a subject of only spaces as missing', async () => {
    const { component, sendMeetingMessage } = await mount();
    component.form.controls.body.setValue('<p>Hi</p>');
    component.form.controls.subject.setValue('   ');

    component.onSendClick();

    expect(sendMeetingMessage).not.toHaveBeenCalled();
    expect(component.form.controls.subject.hasError('trimmedRequired')).toBe(true);
  });

  it('sends one request straight away, with the meeting details, and reports the result', async () => {
    const { component, confirm, sendMeetingMessage, add, sent } = await mount();
    component.form.controls.body.setValue('<p>Agenda moved</p>');
    const subject = component.form.controls.subject.value;

    component.onSendClick();
    expect(confirm).not.toHaveBeenCalled();

    expect(sendMeetingMessage).toHaveBeenCalledWith('m-1', {
      occurrence_id: null,
      audience: { all: true, responses: [], committee_uids: [], registrant_uids: [] },
      subject,
      body_html: '<p>Agenda moved</p>',
      include_meeting_details: true,
    });
    // Masked in Session Replay: a partial result names guests, and the toast renders outside the drawer.
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Message sent to 3 guests.', styleClass: 'dd-privacy-mask' }));
    expect(sent).toHaveBeenCalled();
    expect(component.visible()).toBe(false);
  });

  it('keeps the drawer and the draft when every email failed', async () => {
    const error = new HttpErrorResponse({ status: 502, error: { code: 'MEETING_MESSAGE_SEND_FAILED', message: 'x' } });
    const { component, add, sent } = await mount({ send: vi.fn().mockReturnValue(throwError(() => error)) });
    component.form.controls.body.setValue('<p>Agenda moved</p>');

    component.onSendClick();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: expect.stringContaining("couldn't be sent to any guest") }));
    expect(sent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
    expect(component.form.controls.body.value).toBe('<p>Agenda moved</p>');
    expect(component.sending()).toBe(false);
  });

  it('keeps the drawer and the draft when the email service held every email back', async () => {
    const held: SendMeetingMessageResponse = { total: 3, sent: 0, failed: 0, uncertain: 0, skipped: 0, filtered: 3, failed_recipients: [] };
    const { component, add, sent } = await mount({ send: vi.fn().mockReturnValue(of(held)) });
    component.form.controls.body.setValue('<p>Hi</p>');

    component.onSendClick();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
    expect(sent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
    expect(component.form.controls.body.value).toBe('<p>Hi</p>');
  });

  it('withholds sending when nobody is chosen', async () => {
    const { component, sendMeetingMessage } = await mount();
    component.form.controls.body.setValue('<p>Hi</p>');
    component.count.set(0);

    component.onSendClick();

    expect(sendMeetingMessage).not.toHaveBeenCalled();
  });

  it('asks before discarding a draft and closes straight away without one', async () => {
    const { component, confirm } = await mount();

    component.requestClose();
    expect(confirm).not.toHaveBeenCalled();
    expect(component.visible()).toBe(false);

    component.visible.set(true);
    TestBed.tick();
    component.form.controls.body.setValue('<p>Draft</p>');
    component.requestClose();
    expect(lastConfirmation(confirm).header).toBe('Discard this message?');
    expect(component.visible()).toBe(true);
    lastConfirmation(confirm).accept?.();
    expect(component.visible()).toBe(false);
  });

  it('asks about the draft once: the close it makes after Discard does not ask again', async () => {
    const { component, confirm } = await mount();
    component.form.controls.body.setValue('<p>Draft</p>');
    component.requestClose();
    lastConfirmation(confirm).accept?.();

    (component as unknown as { onVisibleChange: (visible: boolean) => void }).onVisibleChange(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(component.form.controls.body.value).toBe('');
  });

  it('locks the fields while sending, so nothing typed after Send is lost', async () => {
    const reply = new Subject<SendMeetingMessageResponse>();
    const { component } = await mount({ send: vi.fn().mockReturnValue(reply) });
    component.form.controls.body.setValue('<p>Hi</p>');

    component.onSendClick();
    expect(component.form.disabled).toBe(true);
    reply.error(new HttpErrorResponse({ status: 429 }));
    expect(component.form.enabled).toBe(true);
  });

  it('lets a reply to a send from an earlier opening report its outcome without touching the new draft', async () => {
    const reply = new Subject<SendMeetingMessageResponse>();
    const { fixture, component, add, sent } = await mount({ send: vi.fn().mockReturnValue(reply) });
    component.form.controls.body.setValue('<p>Hi</p>');
    component.onSendClick();

    // The host moves to another meeting mid-send, then the organizer starts a new draft.
    component.visible.set(false);
    fixture.detectChanges();
    component.visible.set(true);
    fixture.detectChanges();
    expect(component.form.enabled).toBe(true);
    expect(component.sending()).toBe(false);
    component.form.controls.body.setValue('<p>New draft</p>');

    reply.next(SENT);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Message sent' }));
    expect(sent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
    expect(component.form.controls.body.value).toBe('<p>New draft</p>');
  });

  it('warns that the outcome is unknown when the connection drops, instead of saying nothing was sent', async () => {
    const { component, add } = await mount({ send: vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 }))) });
    component.form.controls.body.setValue('<p>Hi</p>');

    component.onSendClick();

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Message may not have been sent', detail: expect.stringContaining("couldn't confirm") })
    );
  });

  it("shows the server's reason for a rejected message", async () => {
    const error = new HttpErrorResponse({ status: 400, error: { error: 'Subject contains unsupported characters' } });
    const { component, add } = await mount({ send: vi.fn().mockReturnValue(throwError(() => error)) });
    component.form.controls.body.setValue('<p>Hi</p>');

    component.onSendClick();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: "Message wasn't sent", detail: 'Subject contains unsupported characters' }));
  });
});
