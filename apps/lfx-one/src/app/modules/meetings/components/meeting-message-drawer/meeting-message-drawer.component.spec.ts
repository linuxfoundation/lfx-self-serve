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
import { of, throwError } from 'rxjs';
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
const SENT: SendMeetingMessageResponse = { total: 3, sent: 3, failed: 0, uncertain: 0, skipped: 0, failed_recipients: [] };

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
    expect(component.form.controls.includeDetails.value).toBe(true);
  });

  it('starts addressed to the guests picked on the list', async () => {
    const { component } = await mount({ selectedUids: ['a', 'b'] });

    expect(component.audience()).toEqual({ all: false, responses: [], committee_uids: [], registrant_uids: ['a', 'b'] });
  });

  it('asks for a body before confirming', async () => {
    const { component, confirm } = await mount();

    component.onSendClick();

    expect(confirm).not.toHaveBeenCalled();
    expect(component.form.controls.body.touched).toBe(true);
  });

  it('treats a subject of only spaces as missing', async () => {
    const { component, confirm } = await mount();
    component.form.controls.body.setValue('<p>Hi</p>');
    component.form.controls.subject.setValue('   ');

    component.onSendClick();

    expect(confirm).not.toHaveBeenCalled();
    expect(component.form.controls.subject.hasError('trimmedRequired')).toBe(true);
  });

  it('confirms, sends one request and reports the result', async () => {
    const { component, confirm, sendMeetingMessage, add, sent } = await mount();
    component.form.controls.body.setValue('<p>Agenda moved</p>');
    const subject = component.form.controls.subject.value;

    component.onSendClick();
    const confirmation = lastConfirmation(confirm);
    expect(confirmation.header).toBe('Send to 3 people?');
    expect(confirmation.message).toBe("Each guest receives an individual email. This can't be undone.");
    confirmation.accept?.();

    expect(sendMeetingMessage).toHaveBeenCalledWith('m-1', {
      occurrence_id: null,
      audience: { all: true, responses: [], committee_uids: [], registrant_uids: [] },
      subject,
      body_html: '<p>Agenda moved</p>',
      include_meeting_details: true,
    });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Message sent to 3 guests.' }));
    expect(sent).toHaveBeenCalled();
    expect(component.visible()).toBe(false);
  });

  it('keeps the drawer and the draft when every email failed', async () => {
    const error = new HttpErrorResponse({ status: 502, error: { code: 'MEETING_MESSAGE_SEND_FAILED', message: 'x' } });
    const { component, confirm, add, sent } = await mount({ send: vi.fn().mockReturnValue(throwError(() => error)) });
    component.form.controls.body.setValue('<p>Agenda moved</p>');

    component.onSendClick();
    lastConfirmation(confirm).accept?.();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: expect.stringContaining("couldn't be sent to any guest") }));
    expect(sent).not.toHaveBeenCalled();
    expect(component.visible()).toBe(true);
    expect(component.form.controls.body.value).toBe('<p>Agenda moved</p>');
    expect(component.sending()).toBe(false);
  });

  it('sends a test to the organizer and says where it went', async () => {
    const { component, sendMeetingMessage, confirm } = await mount();
    component.form.controls.body.setValue('<p>Hi</p>');

    component.onSendTest();

    expect(confirm).not.toHaveBeenCalled();
    expect(sendMeetingMessage).toHaveBeenCalledWith('m-1', expect.objectContaining({ test: true }));
    expect(component.testSentTo()).toBe('ada@example.com');
    expect(component.visible()).toBe(true);
  });

  it('withholds sending when nobody is chosen', async () => {
    const { component, confirm } = await mount();
    component.form.controls.body.setValue('<p>Hi</p>');
    component.count.set(0);

    component.onSendClick();

    expect(confirm).not.toHaveBeenCalled();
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
});
