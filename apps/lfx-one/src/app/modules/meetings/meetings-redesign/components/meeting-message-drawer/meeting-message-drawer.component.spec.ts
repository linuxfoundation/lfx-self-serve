// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { Meeting, MeetingOccurrence, MeetingRegistrant, RenderedEmail, SendMeetingMessageResponse } from '@lfx-one/shared/interfaces';
import { MeetingMessageDrawerData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingMessageDrawerComponent } from './meeting-message-drawer.component';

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

const ROSTER = [
  { uid: 'r-1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lane', type: 'direct' },
  { uid: 'r-2', email: 'bo@example.com', first_name: 'Bo', last_name: 'Kim', type: 'direct' },
  { uid: 'r-3', email: '', first_name: 'Cy', last_name: 'Ng', type: 'direct' },
] as MeetingRegistrant[];

const SENT: SendMeetingMessageResponse = { total: 3, sent: 2, failed: 0, uncertain: 0, skipped: 1, failed_recipients: [] };

describe('MeetingMessageDrawerComponent', () => {
  let fixture: ComponentFixture<MeetingMessageDrawerComponent>;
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
      preview: () => RenderedEmail;
    };
  const writeBody = async (html: string): Promise<void> => {
    instance().form.controls.body.setValue(html);
    await fixture.whenStable();
  };
  const render = async (data: Partial<MeetingMessageDrawerData> = {}): Promise<void> => {
    TestBed.overrideProvider(DIALOG_DATA, { useValue: { meeting: MEETING, occurrence: OCCURRENCES[1], selectedRegistrantUids: [], onSent, ...data } });
    fixture = TestBed.createComponent(MeetingMessageDrawerComponent);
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
      imports: [MeetingMessageDrawerComponent],
      providers: [
        { provide: DIALOG_DATA, useValue: {} },
        { provide: DialogRef, useValue: { close, id: 'drawer' } },
        { provide: MeetingService, useValue: { getMeetingRegistrants, sendMeetingMessage } },
        { provide: UserService, useValue: { user: signal({ name: 'Pat Organizer', email: 'pat@example.com' }), viewerUsername: signal('pat') } },
        { provide: UiToastService, useValue: { show: toastShow } },
        { provide: UiModalService, useValue: { open: vi.fn(() => ({ closed: of(modalAnswer) })) } },
      ],
    });
  });

  it('opens on the chosen date with the organizer roster, the counted audience and a prefilled subject', async () => {
    await render();

    expect(getMeetingRegistrants).toHaveBeenCalledWith('m-1', true, '2525850000', true, undefined, true);
    expect(query('meeting-message-occurrence-trigger')?.textContent).toContain('Jan 15');
    expect(query('meeting-message-audience-trigger')?.textContent).toContain('All guests · 2');
    expect(query('meeting-message-audience-missing-email')?.textContent?.trim()).toBe('1 guest has no email address and will be skipped');
    expect(query('meeting-message-from')?.textContent).toContain('Pat Organizer via LFX');
    expect(query('meeting-message-from')?.textContent).toContain('replies go to pat@example.com');
    expect(instance().subject()).toMatch(/^Weekly sync · \w{3}, Jan 1[45]$/);
    expect(query('meeting-message-send')?.textContent?.trim()).toBe('Send to 2 People');
  });

  it('defaults to the selected guests when opened from a selection', async () => {
    await render({ selectedRegistrantUids: ['r-1'] });

    expect(query('meeting-message-audience-trigger')?.textContent).toContain('Selected guests · 1');
  });

  it('asks for a subject and a message before sending', async () => {
    await render();
    instance().editSubject('');
    await click('meeting-message-send');

    expect(query('meeting-message-subject')?.textContent).toContain('Enter a subject');
    expect(query('meeting-message-body-error')?.textContent?.trim()).toBe('Write a message');
    expect(sendMeetingMessage).not.toHaveBeenCalled();
  });

  it('confirms, sends, reports the result and closes', async () => {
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
    expect(toastShow).toHaveBeenCalledWith({ variant: 'success', message: 'Message sent to 2 guests' });
    expect(onSent).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('does not send when the confirmation is cancelled', async () => {
    modalAnswer = false;
    await render();
    await writeBody('<p>Hi</p>');
    await click('meeting-message-send');

    expect(sendMeetingMessage).not.toHaveBeenCalled();
  });

  it('keeps the drawer and the draft open on a rate limit', async () => {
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

  it('sends a test to the organizer and confirms it inline', async () => {
    await render();
    await writeBody('<p>Hi</p>');
    await click('meeting-message-send-test');

    expect(sendMeetingMessage).toHaveBeenCalledWith('m-1', expect.objectContaining({ test: true }));
    expect(query('meeting-message-test-status')?.textContent?.trim()).toBe('Test sent to pat@example.com');
    expect(close).not.toHaveBeenCalled();
  });

  it('previews the email as the server renders it', async () => {
    await render();
    await writeBody('<p>Hello <em>all</em></p><script>alert(1)</script>');
    await click('meeting-message-preview-toggle');

    const html: string = instance().preview().html;
    expect(query('meeting-message-preview')).not.toBeNull();
    expect(html).toContain('<p>Hello <em>all</em></p>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Join meeting');
    expect(html).toContain('Sent by LFX on behalf of Pat Organizer.');
    await click('meeting-message-back');
    expect(query('meeting-message-subject')).not.toBeNull();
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
});
