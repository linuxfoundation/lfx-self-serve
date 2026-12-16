// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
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
  MENTORSHIP_MENTEE_CONTACT_TOO_SOON,
  MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE,
  MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_DETAIL,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeContactOption, MentorshipMenteeContacts } from '@lfx-one/shared/interfaces';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { MultiSelect } from 'primeng/multiselect';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MenteeContactDialogComponent } from './mentee-contact-dialog.component';

/** The dialog's state with no template, for payloads, form state and close values (.claude/rules/unit-test-cost.md). */
@Component({ selector: 'lfx-mentorship-mentee-contact-dialog-state', template: '' })
class MenteeContactDialogState extends MenteeContactDialogComponent {}

const MENTOR_1 = '11111111-1111-4111-8111-111111111111';
const MENTOR_2 = '22222222-2222-4222-8222-222222222222';

const CONTACTS: MentorshipMenteeContacts = {
  mentors: [
    { memberId: MENTOR_1, name: 'Ada Lovelace' },
    { memberId: MENTOR_2, name: 'Grace Hopper' },
  ],
  hasProgramAdmin: true,
};

/** The protected members the tests drive. */
interface DialogInternals {
  form: MenteeContactDialogComponent['form'];
  options: () => MentorshipMenteeContactOption[];
  canSend: () => boolean;
  messageLength: () => number;
  onSend: () => void;
}

describe('MenteeContactDialogComponent', () => {
  let fixture: ComponentFixture<MenteeContactDialogComponent>;
  let close: ReturnType<typeof vi.fn>;
  let addToast: ReturnType<typeof vi.fn>;
  let menteeService: {
    getMenteeApplicationContacts: ReturnType<typeof vi.fn>;
    sendMenteeContactMessage: ReturnType<typeof vi.fn>;
    clearMenteeCaches: ReturnType<typeof vi.fn>;
  };

  const dialog = (): DialogInternals => fixture.componentInstance as unknown as DialogInternals;

  const bootstrap = (
    contacts: Observable<MentorshipMenteeContacts> = of(CONTACTS),
    component: Type<MenteeContactDialogComponent> = MenteeContactDialogState
  ): void => {
    close = vi.fn();
    addToast = vi.fn();
    menteeService = {
      getMenteeApplicationContacts: vi.fn(() => contacts),
      sendMenteeContactMessage: vi.fn(() => of(undefined)),
      clearMenteeCaches: vi.fn(),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideNoopAnimations(),
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { applicationId: 'app-1', programName: 'Kernel Dev' } } },
        { provide: MentorshipMenteeService, useValue: menteeService },
        { provide: MessageService, useValue: { add: addToast } },
      ],
    });

    fixture = TestBed.createComponent(component);
    fixture.detectChanges();
  };

  const fill = (recipients: string[], message: string): void => {
    dialog().form.controls.recipients.setValue(recipients);
    dialog().form.controls.message.setValue(message);
    fixture.detectChanges();
  };

  const failWith = (status: number, error: unknown = null): Observable<never> => throwError(() => new HttpErrorResponse({ status, error }));

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('state', () => {
    it('reads the contacts for the application and lists the Program Admin by role first, then each mentor with their role', () => {
      bootstrap();

      expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledWith('app-1');
      expect(dialog().options()).toEqual([
        { label: 'Program Admin', value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE },
        { label: 'Ada Lovelace (Mentor)', value: MENTOR_1 },
        { label: 'Grace Hopper (Mentor)', value: MENTOR_2 },
      ]);
      expect(dialog().form.controls.recipients.value).toEqual([]);
    });

    it('lists only who exists when one group is missing', () => {
      bootstrap(of({ mentors: [], hasProgramAdmin: true }));
      expect(dialog().options()).toEqual([{ label: 'Program Admin', value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE }]);

      bootstrap(of({ mentors: [{ memberId: MENTOR_1, name: 'Ada Lovelace' }], hasProgramAdmin: false }));
      expect(dialog().options()).toEqual([{ label: 'Ada Lovelace (Mentor)', value: MENTOR_1 }]);
    });

    it('needs a recipient and a non-blank message within the limit to send', () => {
      bootstrap();
      expect(dialog().canSend()).toBe(false);

      fill([MENTOR_1], '   ');
      expect(dialog().canSend()).toBe(false);

      fill([], 'Hello');
      expect(dialog().canSend()).toBe(false);

      fill([MENTOR_1], 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX + 1));
      expect(dialog().canSend()).toBe(false);

      fill([MENTOR_1], 'Hello');
      expect(dialog().canSend()).toBe(true);
    });

    it('counts the trimmed message, as the send and the BFF do', () => {
      bootstrap();
      fill([MENTOR_1], 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX) + '\n  ');

      expect(dialog().messageLength()).toBe(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX);
      expect(dialog().canSend()).toBe(true);
    });

    it('counts an emoji as one character, as upstream counts runes', () => {
      bootstrap();
      fill([MENTOR_1], '😀'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX));

      expect(dialog().messageLength()).toBe(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX);
      expect(dialog().canSend()).toBe(true);
    });

    it('sends the chosen mentors, the Program Admin flag and the trimmed message, then toasts and closes', () => {
      bootstrap();
      fill([MENTOR_2, MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE], '  Where is my certificate?\n');
      dialog().onSend();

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
      dialog().onSend();

      expect(menteeService.sendMenteeContactMessage).toHaveBeenCalledWith('app-1', { mentorMemberIds: [MENTOR_1], programAdmin: false, message: 'Hi' });
    });

    it('still toasts a send that lands after the dialog was dismissed, and does not close it again', () => {
      bootstrap();
      const pending = new Subject<void>();
      menteeService.sendMenteeContactMessage.mockReturnValue(pending.asObservable());
      fill([MENTOR_1], 'Hi');
      dialog().onSend();

      fixture.destroy();
      pending.next();
      pending.complete();

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(close).not.toHaveBeenCalled();
    });

    it.each([404, 409])('closes, says why and re-reads the applications when the send finds the application changed (%i)', (status) => {
      bootstrap();
      menteeService.sendMenteeContactMessage.mockReturnValue(failWith(status));
      fill([MENTOR_1], 'Hi');
      dialog().onSend();

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES[status] }));
      expect(menteeService.clearMenteeCaches).toHaveBeenCalled();
      expect(close).toHaveBeenCalledWith();
    });

    it.each([404, 409])('closes, says why and re-reads the applications when the contacts read finds the application changed (%i)', (status) => {
      bootstrap(failWith(status));

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES[status] }));
      expect(menteeService.clearMenteeCaches).toHaveBeenCalled();
      expect(close).toHaveBeenCalledWith();
    });

    it('re-reads the recipients on a 400, drops any no longer listed and keeps the message', () => {
      bootstrap();
      menteeService.sendMenteeContactMessage.mockReturnValue(failWith(400));
      fill([MENTOR_1, MENTOR_2], 'Hi');
      menteeService.getMenteeApplicationContacts.mockReturnValue(of({ mentors: [{ memberId: MENTOR_2, name: 'Grace Hopper' }], hasProgramAdmin: false }));
      dialog().onSend();
      // The re-read runs off a signal, so it needs a change-detection pass.
      fixture.detectChanges();

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ detail: MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED }));
      expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledTimes(2);
      expect(dialog().form.controls.recipients.value).toEqual([MENTOR_2]);
      expect(dialog().form.controls.message.value).toBe('Hi');
      expect(close).not.toHaveBeenCalled();
    });

    it.each([
      ['no response', 0, null],
      ['a gateway timeout', 504, null],
      ['a BFF transport failure', 503, { error: 'Upstream timed out', transport: true }],
    ])('warns that delivery is unconfirmed and closes on %s, rather than inviting a duplicate', (_label, status, error) => {
      bootstrap();
      menteeService.sendMenteeContactMessage.mockReturnValue(failWith(status, error));
      fill([MENTOR_1], 'Hi');
      dialog().onSend();

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_DETAIL }));
      expect(close).toHaveBeenCalledWith();
    });

    it.each([
      ['a 429', 429, null, MENTORSHIP_MENTEE_CONTACT_TOO_SOON],
      ['a 503', 503, null, MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE],
      [
        'the impersonation guard',
        403,
        { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read-only while impersonating.' },
        'Read-only while impersonating.',
      ],
      ['any other failure', 500, null, MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK],
    ])('stays open and says why on %s', (_label, status, error, detail) => {
      bootstrap();
      menteeService.sendMenteeContactMessage.mockReturnValue(failWith(status, error));
      fill([MENTOR_1], 'Hi');
      dialog().onSend();

      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail }));
      expect(close).not.toHaveBeenCalled();
      expect(dialog().canSend()).toBe(true);
    });
  });

  describe('rendered', () => {
    const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const byTestId = (id: string): HTMLElement | null => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const sendButton = (): HTMLButtonElement | null => byTestId('mentee-contact-send')?.querySelector('button') ?? null;
    const render = (contacts: Observable<MentorshipMenteeContacts> = of(CONTACTS)): void => bootstrap(contacts, MenteeContactDialogComponent);

    it('names the program and shows the form with Send disabled until it is filled', () => {
      render();

      expect(element().textContent).toContain('Kernel Dev');
      expect(byTestId('mentee-contact-recipients')).toBeTruthy();
      expect(sendButton()?.disabled).toBe(true);

      fill([MENTOR_1], 'Hello');
      expect(sendButton()?.disabled).toBe(false);
    });

    it('masks the dialog from Session Replay, since the message is private', () => {
      render();
      expect(byTestId('mentee-contact-dialog')?.getAttribute('data-dd-privacy')).toBe('mask');
    });

    it('masks the detached recipient list and names its option clicks, so mentor names stay out of Datadog', async () => {
      window.matchMedia ??= ((query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList) as typeof window.matchMedia;
      render();
      const multiSelect = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
      multiSelect.show();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const panel = document.body.querySelector<HTMLElement>('.p-multiselect-overlay');
      expect(panel?.classList.contains('dd-privacy-mask')).toBe(true);
      const rows = Array.from(document.body.querySelectorAll<HTMLElement>('li[role="option"]'));
      expect(rows).toHaveLength(3);
      for (const row of rows) expect(row.getAttribute('data-dd-action-name')).toBe('Mentee contact recipient option');
      expect(byTestId('mentee-contact-recipients')?.getAttribute('data-dd-action-name')).toBe('Mentee contact recipients');
      multiSelect.hide();
    });

    it('shows the Support line and keeps Send disabled when there is nobody to contact', () => {
      render(of({ mentors: [], hasProgramAdmin: false }));

      expect(byTestId('mentee-contact-nobody')?.textContent?.trim()).toBe(MENTORSHIP_MENTEE_CONTACT_NOBODY);
      expect(byTestId('mentee-contact-recipients')).toBeNull();
      expect(sendButton()?.disabled).toBe(true);
    });

    it('shows a loading state, then the form', () => {
      const pending = new Subject<MentorshipMenteeContacts>();
      render(pending.asObservable());
      expect(byTestId('mentee-contact-loading')).toBeTruthy();
      expect(sendButton()?.disabled).toBe(true);

      pending.next(CONTACTS);
      fixture.detectChanges();
      expect(byTestId('mentee-contact-loading')).toBeNull();
      expect(byTestId('mentee-contact-recipients')).toBeTruthy();
    });

    it('shows a load error with a retry that reads the contacts again', () => {
      render(failWith(503));
      expect(byTestId('mentee-contact-load-error')?.textContent).toContain(MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR);
      expect(close).not.toHaveBeenCalled();

      menteeService.getMenteeApplicationContacts.mockReturnValue(of(CONTACTS));
      byTestId('mentee-contact-retry')?.querySelector('button')?.click();
      fixture.detectChanges();

      expect(menteeService.getMenteeApplicationContacts).toHaveBeenCalledTimes(2);
      expect(byTestId('mentee-contact-recipients')).toBeTruthy();
    });

    it('counts the message characters and marks a message past the limit', () => {
      render();
      fill([MENTOR_1], 'Hello');
      const count = (): HTMLElement | null => byTestId('mentee-contact-message-count');
      expect(count()?.textContent?.trim()).toBe(`5/${MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX}`);
      expect(count()?.classList.contains('text-red-600')).toBe(false);

      fill([MENTOR_1], 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX + 1));
      expect(count()?.classList.contains('text-red-600')).toBe(true);
      expect(sendButton()?.disabled).toBe(true);
    });

    it('closes with no value when cancelled, so nothing is sent', () => {
      render();
      fill([MENTOR_1], 'Hi');
      byTestId('mentee-contact-cancel')?.querySelector('button')?.click();

      expect(close).toHaveBeenCalledWith();
      expect(menteeService.sendMenteeContactMessage).not.toHaveBeenCalled();
    });
  });
});
