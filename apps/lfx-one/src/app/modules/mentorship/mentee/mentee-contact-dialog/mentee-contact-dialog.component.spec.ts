// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK,
  MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR,
  MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX,
  MENTORSHIP_MENTEE_CONTACT_NOBODY,
  MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE,
  MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED,
  MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES,
  MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY,
  MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeContactOption, MentorshipMenteeContacts } from '@lfx-one/shared/interfaces';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MenteeContactDialogComponent } from './mentee-contact-dialog.component';

const MENTOR_1 = '11111111-1111-4111-8111-111111111111';
const MENTOR_2 = '22222222-2222-4222-8222-222222222222';

const CONTACTS: MentorshipMenteeContacts = {
  mentors: [
    { memberId: MENTOR_1, name: 'Ada Lovelace' },
    { memberId: MENTOR_2, name: 'Grace Hopper' },
  ],
  hasProgramAdmin: true,
};

describe('MenteeContactDialogComponent', () => {
  let fixture: ComponentFixture<MenteeContactDialogComponent>;
  let close: ReturnType<typeof vi.fn>;
  let addToast: ReturnType<typeof vi.fn>;
  let menteeService: {
    getMenteeApplicationContacts: ReturnType<typeof vi.fn>;
    sendMenteeContactMessage: ReturnType<typeof vi.fn>;
    clearMenteeCaches: ReturnType<typeof vi.fn>;
  };

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const component = (): Record<string, unknown> => fixture.componentInstance as unknown as Record<string, unknown>;
  const form = () => (fixture.componentInstance as unknown as { form: MenteeContactDialogComponent['form'] }).form;
  const options = (): MentorshipMenteeContactOption[] => (component()['options'] as () => MentorshipMenteeContactOption[])();
  const sendButton = (): HTMLButtonElement | null => byTestId('mentee-contact-send')?.querySelector('button') ?? null;
  const send = (): void => {
    sendButton()?.click();
    fixture.detectChanges();
  };

  const bootstrap = (contacts: Observable<MentorshipMenteeContacts> = of(CONTACTS)): void => {
    close = vi.fn();
    addToast = vi.fn();
    menteeService = {
      getMenteeApplicationContacts: vi.fn(() => contacts),
      sendMenteeContactMessage: vi.fn(() => of(undefined)),
      clearMenteeCaches: vi.fn(),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MenteeContactDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { applicationId: 'app-1', programName: 'Kernel Dev' } } },
        { provide: MentorshipMenteeService, useValue: menteeService },
        { provide: MessageService, useValue: { add: addToast } },
      ],
    });

    fixture = TestBed.createComponent(MenteeContactDialogComponent);
    fixture.detectChanges();
  };

  const fill = (recipients: string[], message: string): void => {
    form().controls.recipients.setValue(recipients);
    form().controls.message.setValue(message);
    fixture.detectChanges();
  };

  const failSend = (status: number, error: unknown = null): void => {
    menteeService.sendMenteeContactMessage.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error })));
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the contacts for the application and lists mentors first, then the Program Admin by role', () => {
    bootstrap();

    expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledWith('app-1');
    expect(options()).toEqual([
      { label: 'Ada Lovelace', value: MENTOR_1 },
      { label: 'Grace Hopper', value: MENTOR_2 },
      { label: 'Program Admin', value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE },
    ]);
    expect(element().textContent).toContain('Kernel Dev');
    expect(form().controls.recipients.value).toEqual([]);
  });

  it('lists only who exists when one group is missing', () => {
    bootstrap(of({ mentors: [], hasProgramAdmin: true }));
    expect(options()).toEqual([{ label: 'Program Admin', value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE }]);

    bootstrap(of({ mentors: [{ memberId: MENTOR_1, name: 'Ada Lovelace' }], hasProgramAdmin: false }));
    expect(options()).toEqual([{ label: 'Ada Lovelace', value: MENTOR_1 }]);
  });

  it('shows the Support line and keeps Send disabled when there is nobody to contact', () => {
    bootstrap(of({ mentors: [], hasProgramAdmin: false }));

    expect(byTestId('mentee-contact-nobody')?.textContent?.trim()).toBe(MENTORSHIP_MENTEE_CONTACT_NOBODY);
    expect(byTestId('mentee-contact-recipients')).toBeNull();
    expect(sendButton()?.disabled).toBe(true);
  });

  it('shows a loading state, then the form', () => {
    const pending = new Subject<MentorshipMenteeContacts>();
    bootstrap(pending.asObservable());
    expect(byTestId('mentee-contact-loading')).toBeTruthy();
    expect(sendButton()?.disabled).toBe(true);

    pending.next(CONTACTS);
    fixture.detectChanges();
    expect(byTestId('mentee-contact-loading')).toBeNull();
    expect(byTestId('mentee-contact-recipients')).toBeTruthy();
  });

  it('shows a load error with a retry that reads the contacts again', () => {
    bootstrap(throwError(() => new HttpErrorResponse({ status: 503 })));
    expect(byTestId('mentee-contact-load-error')?.textContent).toContain(MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR);

    menteeService.getMenteeApplicationContacts.mockReturnValue(of(CONTACTS));
    byTestId('mentee-contact-retry')?.querySelector('button')?.click();
    fixture.detectChanges();

    expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledTimes(2);
    expect(byTestId('mentee-contact-recipients')).toBeTruthy();
  });

  it('keeps Send disabled until a recipient is chosen and a message is written', () => {
    bootstrap();
    expect(sendButton()?.disabled).toBe(true);

    fill([MENTOR_1], '   ');
    expect(sendButton()?.disabled).toBe(true);

    fill([], 'Hello');
    expect(sendButton()?.disabled).toBe(true);

    fill([MENTOR_1], 'Hello');
    expect(sendButton()?.disabled).toBe(false);
  });

  it('counts the message characters against the limit', () => {
    bootstrap();
    fill([MENTOR_1], 'Hello');
    expect(byTestId('mentee-contact-message-count')?.textContent?.trim()).toBe(`5/${MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX}`);
  });

  it('refuses a message past the limit', () => {
    bootstrap();
    fill([MENTOR_1], 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX + 1));
    expect(sendButton()?.disabled).toBe(true);
  });

  it('sends the chosen mentors, the Program Admin flag and the trimmed message, then toasts and closes', () => {
    bootstrap();
    fill([MENTOR_2, MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE], '  Where is my certificate?\n');
    send();

    expect(menteeService.sendMenteeContactMessage).toHaveBeenCalledWith('app-1', {
      mentorMemberIds: [MENTOR_2],
      programAdmin: true,
      message: 'Where is my certificate?',
    });
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY }));
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sends to mentors only without the Program Admin flag', () => {
    bootstrap();
    fill([MENTOR_1], 'Hi');
    send();

    expect(menteeService.sendMenteeContactMessage).toHaveBeenCalledWith('app-1', { mentorMemberIds: [MENTOR_1], programAdmin: false, message: 'Hi' });
  });

  it.each([404, 409])('closes, says why and re-reads the applications when the application changed (%i)', (status) => {
    bootstrap();
    failSend(status);
    fill([MENTOR_1], 'Hi');
    send();

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES[status] }));
    expect(menteeService.clearMenteeCaches).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith();
  });

  it('re-reads the recipients on a 400, drops any no longer listed and keeps the message', () => {
    bootstrap();
    failSend(400);
    fill([MENTOR_1, MENTOR_2], 'Hi');
    menteeService.getMenteeApplicationContacts.mockReturnValue(of({ mentors: [{ memberId: MENTOR_2, name: 'Grace Hopper' }], hasProgramAdmin: false }));
    send();

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ detail: MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED }));
    expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledTimes(2);
    expect(form().controls.recipients.value).toEqual([MENTOR_2]);
    expect(form().controls.message.value).toBe('Hi');
    expect(close).not.toHaveBeenCalled();
  });

  it('stays open with the send-failed copy on a 503', () => {
    bootstrap();
    failSend(503);
    fill([MENTOR_1], 'Hi');
    send();

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ detail: MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE }));
    expect(close).not.toHaveBeenCalled();
    expect(sendButton()?.disabled).toBe(false);
  });

  it("shows the impersonation guard's own message", () => {
    bootstrap();
    failSend(403, { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read-only while impersonating.' });
    fill([MENTOR_1], 'Hi');
    send();

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Read-only while impersonating.' }));
    expect(close).not.toHaveBeenCalled();
  });

  it('shows the fallback for any other failure', () => {
    bootstrap();
    failSend(500);
    fill([MENTOR_1], 'Hi');
    send();

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ detail: MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK }));
    expect(close).not.toHaveBeenCalled();
  });

  it('closes with no value when cancelled, so nothing is sent', () => {
    bootstrap();
    fill([MENTOR_1], 'Hi');
    byTestId('mentee-contact-cancel')?.querySelector('button')?.click();

    expect(close).toHaveBeenCalledWith();
    expect(menteeService.sendMenteeContactMessage).not.toHaveBeenCalled();
  });
});
