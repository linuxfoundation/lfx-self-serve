// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_ADMIN_MENTOR_ACCOUNT_PENDING_LABEL,
  MENTORSHIP_ADMIN_MENTOR_ACTIONS_BY_STATUS,
  MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITE_FAILED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITE_UNPUBLISHED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITED_BY_EMAIL_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS,
  MENTORSHIP_ADMIN_MENTOR_STATUSES,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_INFO_LABEL,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE,
} from '@lfx-one/shared/constants';
import {
  MentorshipAdminMentorAction,
  MentorshipAdminMentorInviteRequest,
  MentorshipAdminMentorsQuery,
  MentorshipAdminMentorsResponse,
  MentorshipAdminMentorStatusUpdate,
  MentorshipInviteMentorDialogData,
  MentorshipProgramMentor,
} from '@lfx-one/shared/interfaces';
import { buildMentorshipPublicUrl } from '@lfx-one/shared/utils';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { ConfirmationService, MessageService, ToastMessageOptions } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MentorsTabComponent } from './mentors-tab.component';

describe('MentorsTabComponent', () => {
  const mentor = (overrides: Partial<MentorshipProgramMentor> = {}): MentorshipProgramMentor => ({
    id: 'mem_1',
    name: 'Ifeoma Adeyemi',
    email: 'ifeoma.adeyemi@example.com',
    status: 'approved',
    invitedOn: '2026-03-04',
    profileCreated: true,
    userId: '6f1c2d3e-4a5b-4c6d-8e7f-901234567890',
    lfid: 'iadeyemi',
    ...overrides,
  });

  const firstPage = (): MentorshipAdminMentorsResponse => ({
    data: [mentor(), mentor({ id: 'mem_2', name: 'Diego Souza', email: 'diego.souza@example.com', status: 'invited', profileCreated: false })],
    total: 12,
  });

  let fixture: ComponentFixture<MentorsTabComponent>;
  let getProgramMentors: ReturnType<typeof vi.fn<(programId: string, query: MentorshipAdminMentorsQuery) => Observable<MentorshipAdminMentorsResponse>>>;
  let updateProgramMentor: ReturnType<typeof vi.fn<(programId: string, memberId: string, body: MentorshipAdminMentorStatusUpdate) => Observable<void>>>;
  let inviteProgramMentor: ReturnType<typeof vi.fn<(programId: string, body: MentorshipAdminMentorInviteRequest) => Observable<void>>>;
  let dialogOpen: ReturnType<typeof vi.fn>;

  /** Runs the effects that start a read, then renders what it wrote. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  beforeEach(() => {
    getProgramMentors = vi.fn().mockReturnValue(of(firstPage()));
    updateProgramMentor = vi.fn().mockReturnValue(of(undefined));
    inviteProgramMentor = vi.fn().mockReturnValue(of(undefined));
    dialogOpen = vi.fn(() => ({ onClose: of(undefined) }));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MentorsTabComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: DialogService, useValue: { open: dialogOpen } },
        { provide: MentorshipAdminService, useValue: { getProgramMentors, updateProgramMentor, inviteProgramMentor } },
      ],
    });

    fixture = TestBed.createComponent(MentorsTabComponent);
    fixture.componentRef.setInput('programId', 'prog_1');
    fixture.componentRef.setInput('programPublished', true);
    settle();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rowText = (id: string): string => (element().querySelector(`[data-testid="mentorship-mentor-row-${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ');
  const lastQuery = (): MentorshipAdminMentorsQuery => getProgramMentors.mock.calls[getProgramMentors.mock.calls.length - 1][1];

  it('renders the columns from the design', () => {
    const headers = Array.from(element().querySelectorAll('thead th')).map((th) => (th.textContent ?? '').trim());

    expect(headers).toEqual(['Mentor', 'Status', 'Invitation / Application', 'Profile Created?', 'Actions']);
  });

  it('reads the first page of the program mentors', () => {
    expect(getProgramMentors).toHaveBeenCalledTimes(1);
    expect(getProgramMentors).toHaveBeenCalledWith('prog_1', { search: undefined, status: undefined, offset: 0, limit: 10 });
    expect(fixture.componentInstance['rows']().length).toBe(2);
    expect(fixture.componentInstance['total']()).toBe(12);
  });

  it('shows each mentor with its status, invitation date and profile flag', () => {
    expect(rowText('mem_1')).toContain('Ifeoma Adeyemi');
    expect(rowText('mem_1')).toContain(MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS.approved);
    expect(rowText('mem_1')).toContain('Yes');
    expect(rowText('mem_2')).toContain(MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS.invited);
    expect(rowText('mem_2')).toContain('No');
  });

  it('links a mentor with a profile to the public mentor page, and leaves the rest as plain text', () => {
    const link = element().querySelector('[data-testid="mentorship-mentor-link-mem_1"]');
    expect(link?.getAttribute('href')).toBe(buildMentorshipPublicUrl(environment.urls.mentorship, 'mentors', '6f1c2d3e-4a5b-4c6d-8e7f-901234567890'));
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(element().querySelector('[data-testid="mentorship-mentor-link-mem_2"]')).toBeNull();
    expect(rowText('mem_2')).toContain('Diego Souza');
  });

  it.each(['pending', 'invited', 'requested', 'declined', 'withdrawn'] as const)('links a %s mentor with a profile too', (status) => {
    getProgramMentors.mockReturnValue(of({ data: [mentor({ id: 'mem_9', status })], total: 1 }));
    fixture.componentInstance['onRetry']();
    settle();

    expect(element().querySelector('[data-testid="mentorship-mentor-link-mem_9"]')).not.toBeNull();
  });

  it('does not link any mentor when the program is not published', () => {
    fixture.componentRef.setInput('programPublished', false);
    fixture.detectChanges();

    expect(element().querySelector('[data-testid="mentorship-mentor-link-mem_1"]')).toBeNull();
  });

  it('offers every upstream status in the status filter', () => {
    expect(fixture.componentInstance['statusOptions'].map((option) => option.label)).toEqual([
      'All statuses',
      ...MENTORSHIP_ADMIN_MENTOR_STATUSES.map((status) => MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS[status]),
    ]);
  });

  it('sends the chosen status upstream and returns to the first page', () => {
    const component = fixture.componentInstance;
    component['onLazyLoad']({ first: 10 });
    settle();
    expect(lastQuery().offset).toBe(10);

    component['form'].controls.status.setValue('declined');
    settle();

    expect(lastQuery()).toMatchObject({ status: 'declined', offset: 0 });
  });

  it('waits for typing to pause before searching, sends it trimmed, and returns to the first page', () => {
    vi.useFakeTimers();
    const component = fixture.componentInstance;
    component['onLazyLoad']({ first: 10 });
    settle();
    getProgramMentors.mockClear();

    component['form'].controls.search.setValue('Di');
    component['form'].controls.search.setValue('  Diego ');
    vi.advanceTimersByTime(100);
    settle();
    expect(getProgramMentors).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    settle();
    expect(getProgramMentors).toHaveBeenCalledTimes(1);
    expect(lastQuery()).toMatchObject({ search: 'Diego', offset: 0 });
  });

  it('shows an inline error with Retry when the read fails, and reads the same page again on Retry', () => {
    getProgramMentors.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    fixture.componentInstance['onRetry']();
    settle();

    expect(element().querySelector('[data-testid="mentorship-admin-mentors-load-error"]')).not.toBeNull();
    expect(element().querySelector('table')).toBeNull();

    getProgramMentors.mockReturnValue(of(firstPage()));
    element().querySelector<HTMLElement>('[data-testid="mentorship-admin-mentors-retry"]')?.querySelector<HTMLButtonElement>('button')?.click();
    settle();

    expect(element().querySelector('[data-testid="mentorship-admin-mentors-load-error"]')).toBeNull();
    expect(fixture.componentInstance['rows']().length).toBe(2);
  });

  describe('accept mentor requests switch', () => {
    const switchInput = (): HTMLInputElement | null => element().querySelector<HTMLInputElement>('[data-test="mentorship-mentors-requests-toggle"] input');
    const showSetting = async (setting: { accept?: boolean; open?: boolean; busy?: boolean }): Promise<void> => {
      fixture.componentRef.setInput('acceptMentorRequests', setting.accept ?? false);
      fixture.componentRef.setInput('mentorRequestsOpen', setting.open);
      fixture.componentRef.setInput('mentorRequestsBusy', setting.busy ?? false);
      fixture.detectChanges();
      // `ngModel` writes the value after a microtask; render once more so the switch shows it.
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('sits between the status filter and Invite mentor, labelled, with a named info button', async () => {
      await showSetting({ accept: true, open: true });
      const toolbar = Array.from(element().querySelector('[data-testid="mentorship-mentors-tab"] > div')?.children ?? []);
      const position = (selector: string): number => toolbar.findIndex((child) => child.matches(selector) || child.querySelector(selector) !== null);
      const section = element().querySelector('[data-testid="mentorship-mentors-requests"]');

      expect(position('[data-testid="mentorship-mentors-requests"]')).toBe(position('[data-test="mentorship-mentors-status"]') + 1);
      expect(position('[data-testid="mentorship-mentors-invite"]')).toBe(position('[data-testid="mentorship-mentors-requests"]') + 1);
      expect(section?.textContent).toContain(MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL);
      expect(section?.querySelector('[data-testid="mentorship-mentors-requests-info"]')?.getAttribute('aria-label')).toBe(
        MENTORSHIP_ACCEPT_MENTOR_REQUESTS_INFO_LABEL
      );
      expect(switchInput()?.checked).toBe(true);
    });

    it('puts the id on the switch input alone, so the label names and toggles it', async () => {
      await showSetting({});
      const matches = element().querySelectorAll('#mentorship-mentors-requests-toggle');

      expect(matches).toHaveLength(1);
      expect(matches[0]).toBe(switchInput());
    });

    it('emits the new value when the admin flips the switch', async () => {
      await showSetting({});
      const changes: boolean[] = [];
      fixture.componentInstance.mentorRequestsChange.subscribe((accept) => changes.push(accept));

      switchInput()?.click();

      expect(changes).toEqual([true]);
    });

    it('disables the switch while the setting is saving', async () => {
      await showSetting({ busy: true });

      expect(switchInput()?.disabled).toBe(true);
    });

    it.each([
      ['on but closed', { accept: true, open: false }, true],
      ['on and open', { accept: true, open: true }, false],
      ['on while saving, open unknown', { accept: true }, false],
      ['off', { accept: false, open: false }, false],
    ])('adds why requests are closed to the tooltip only when the setting is %s', async (_label, setting, closed) => {
      await showSetting(setting);

      expect(fixture.componentInstance['mentorRequestsTooltip']()).toBe(
        closed ? `${MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP} ${MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE}` : MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP
      );
    });
  });

  describe('invite mentor', () => {
    it('offers an Invite mentor button that opens the Invite a mentor dialog for this program', () => {
      const button = element().querySelector('[data-testid="mentorship-mentors-invite"]');
      expect(button?.textContent).toContain('Invite mentor');
      expect(element().querySelector('#mentorship-mentors-invitee-input')).toBeNull();

      button?.querySelector('button')?.click();

      expect(dialogOpen).toHaveBeenCalledTimes(1);
      const config = dialogOpen.mock.calls[0][1] as { header: string; data: MentorshipInviteMentorDialogData };
      expect(config.header).toBe('Invite a mentor');
      expect(config.data.programId).toBe('prog_1');
    });

    const openedData = (): MentorshipInviteMentorDialogData => {
      fixture.componentInstance['onOpenInvite']();
      return (dialogOpen.mock.calls[0][1] as { data: MentorshipInviteMentorDialogData }).data;
    };

    it('reloads the page and has the parent refresh the counts when the dialog says the list changed', () => {
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      const reads = getProgramMentors.mock.calls.length;

      openedData().onListChanged();
      settle();

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(getProgramMentors.mock.calls.length).toBe(reads + 1);
    });

    it('reloads nothing until the dialog says the list changed, whatever it closes with', () => {
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      const reads = getProgramMentors.mock.calls.length;

      openedData();
      settle();

      expect(refresh).not.toHaveBeenCalled();
      expect(getProgramMentors.mock.calls.length).toBe(reads);
    });

    it('still refreshes the parent counts, but reloads no table, when the list changes after the tab is gone', () => {
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      const data = openedData();
      const reads = getProgramMentors.mock.calls.length;

      fixture.destroy();
      data.onListChanged();

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(getProgramMentors.mock.calls.length).toBe(reads);
    });

    it('marks a row invited by email as awaiting an LF account', () => {
      getProgramMentors.mockReturnValue(
        of({
          data: [mentor({ id: 'mem_7', name: 'new.mentor@example.org', status: 'invited', profileCreated: false, userId: undefined, accountPending: true })],
          total: 1,
        })
      );
      fixture.componentInstance['onRetry']();
      settle();

      expect(element().querySelector('[data-testid="mentorship-mentor-account-pending-mem_7"]')?.textContent).toContain(
        MENTORSHIP_ADMIN_MENTOR_ACCOUNT_PENDING_LABEL
      );
      expect(element().querySelector('[data-testid="mentorship-mentor-account-pending-mem_1"]')).toBeNull();
      expect(element().querySelector('[data-testid="mentorship-mentor-link-mem_7"]')).toBeNull();
    });
  });

  describe('row actions', () => {
    const actionIds = (id: string): string[] =>
      Array.from(element().querySelectorAll(`[data-testid="mentorship-mentor-row-${id}"] button[data-testid^="mentorship-admin-mentors-"]`)).map((button) =>
        (button.getAttribute('data-testid') ?? '').replace(`mentorship-admin-mentors-`, '').replace(`-${id}`, '')
      );
    const actionFor = (status: MentorshipProgramMentor['status'], key: MentorshipAdminMentorAction['key']): MentorshipAdminMentorAction =>
      MENTORSHIP_ADMIN_MENTOR_ACTIONS_BY_STATUS[status].find((action) => action.key === key)!;
    const confirmSpy = () => vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    const toasts = () => vi.spyOn(TestBed.inject(MessageService), 'add');
    /** Opens the confirm for one row's action and accepts it. */
    const confirmAction = (id: string, status: MentorshipProgramMentor['status'], key: MentorshipAdminMentorAction['key']) => {
      const confirm = confirmSpy();
      fixture.componentInstance['onMentorAction'](mentor({ id, status }), actionFor(status, key));
      // A second spy on the same method is the first one, so accept this action's confirm: the latest call.
      confirm.mock.calls[confirm.mock.calls.length - 1][0].accept?.();
      return confirm;
    };

    it('offers each mentor the actions its status allows, and no Delete', () => {
      expect(actionIds('mem_1')).toEqual(['remove']);
      expect(actionIds('mem_2')).toEqual(['revoke']);
      expect(element().querySelector('[data-testid^="mentorship-admin-mentors-delete-"]')).toBeNull();
    });

    it.each([
      ['requested', ['accept', 'decline']],
      ['pending', ['accept', 'decline']],
      ['invited', ['revoke']],
      ['approved', ['remove']],
      ['declined', ['reinvite']],
      ['withdrawn', ['reinvite']],
    ] as const)('offers a %s mentor %j', (status, keys) => {
      getProgramMentors.mockReturnValue(of({ data: [mentor({ id: 'mem_9', status })], total: 1 }));
      fixture.componentInstance['onRetry']();
      settle();

      expect(actionIds('mem_9')).toEqual([...keys]);
    });

    it('does not write until the confirm is accepted', () => {
      const confirm = confirmSpy();

      fixture.componentInstance['onMentorAction'](mentor(), actionFor('approved', 'remove'));

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(updateProgramMentor).not.toHaveBeenCalled();
    });

    it.each([
      ['requested', 'accept', 'approved'],
      ['requested', 'decline', 'declined'],
      ['invited', 'revoke', 'declined'],
      ['approved', 'remove', 'withdrawn'],
    ] as const)('a confirmed %s mentor %s sends the status %s', (status, key, sent) => {
      confirmAction('mem_1', status, key);

      expect(updateProgramMentor).toHaveBeenCalledWith('prog_1', 'mem_1', { status: sent });
    });

    it('on success toasts, reloads the page and has the parent refresh the counts', () => {
      const toast = toasts();
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      const reads = getProgramMentors.mock.calls.length;

      confirmAction('mem_1', 'approved', 'remove');
      settle();

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success', detail: 'Mentor removed.' });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(getProgramMentors.mock.calls.length).toBe(reads + 1);
    });

    it('on a 409 reloads the page and says the mentor changed, without refreshing the counts', () => {
      updateProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      const toast = toasts();
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      const reads = getProgramMentors.mock.calls.length;

      confirmAction('mem_1', 'approved', 'remove');
      settle();

      const shown = toast.mock.calls[0][0] as ToastMessageOptions;
      expect(shown).toMatchObject({ severity: 'error', detail: MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE });
      expect(getProgramMentors.mock.calls.length).toBe(reads + 1);
      expect(refresh).not.toHaveBeenCalled();
    });

    it('on any other failure shows the generic error and leaves the page as it is', () => {
      updateProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
      const toast = toasts();
      const reads = getProgramMentors.mock.calls.length;

      confirmAction('mem_1', 'approved', 'remove');
      settle();

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: "The change couldn't be saved. Please try again." });
      expect(getProgramMentors.mock.calls.length).toBe(reads);
    });

    it('shows the server text when the write is refused during impersonation', () => {
      const body = { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read only while impersonating.' };
      updateProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: body })));
      const toast = toasts();

      confirmAction('mem_1', 'approved', 'remove');

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: 'Read only while impersonating.' });
    });

    it('sends one write at a time', () => {
      const pending = new Subject<void>();
      updateProgramMentor.mockReturnValue(pending);
      const toast = toasts();

      confirmAction('mem_1', 'approved', 'remove');
      confirmAction('mem_2', 'invited', 'revoke');

      expect(updateProgramMentor).toHaveBeenCalledTimes(1);
      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'info', summary: 'Please wait' });
    });

    it('still toasts and refreshes the counts when the tab is destroyed mid-write, without reloading', () => {
      const pending = new Subject<void>();
      updateProgramMentor.mockReturnValue(pending);
      const toast = toasts();
      const refresh = vi.fn();
      fixture.componentRef.setInput('countsRefresh', refresh);
      confirmAction('mem_1', 'approved', 'remove');
      const reads = getProgramMentors.mock.calls.length;

      fixture.destroy();
      pending.next();
      pending.complete();

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success' });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(getProgramMentors.mock.calls.length).toBe(reads);
    });

    describe('Invite again', () => {
      const showRows = (...rows: MentorshipProgramMentor[]): void => {
        getProgramMentors.mockReturnValue(of({ data: rows, total: rows.length }));
        fixture.componentInstance['onRetry']();
        settle();
      };
      const emailRow = (): MentorshipProgramMentor =>
        mentor({
          id: 'mem_8',
          name: 'new.mentor@example.org',
          email: 'new.mentor@example.org',
          status: 'declined',
          userId: undefined,
          lfid: undefined,
          accountPending: true,
        });

      it('is not offered without an LFID, nor on a program that is not published', () => {
        showRows(mentor({ id: 'mem_3', status: 'declined', lfid: undefined }), mentor({ id: 'mem_4', status: 'withdrawn' }));
        expect(actionIds('mem_3')).toEqual([]);
        expect(actionIds('mem_4')).toEqual(['reinvite']);

        fixture.componentRef.setInput('programPublished', false);
        settle();
        expect(actionIds('mem_4')).toEqual([]);
      });

      it('is offered on a declined email invitation', () => {
        showRows(emailRow());

        expect(actionIds('mem_8')).toEqual(['reinvite']);
      });

      it.each(['declined', 'withdrawn'] as const)('a confirmed Invite again on a %s mentor sends the LFID to the invite endpoint', (status) => {
        confirmAction('mem_1', status, 'reinvite');

        expect(inviteProgramMentor).toHaveBeenCalledWith('prog_1', { lfid: 'iadeyemi' });
        expect(updateProgramMentor).not.toHaveBeenCalled();
      });

      it('sends the address of an email invitation, never the email of an account, and says it still needs an LF account', () => {
        const toast = toasts();
        const confirm = confirmSpy();
        fixture.componentInstance['onMentorAction'](emailRow(), actionFor('declined', 'reinvite'));
        confirm.mock.calls[0][0].accept?.();

        expect(inviteProgramMentor).toHaveBeenCalledWith('prog_1', { email: 'new.mentor@example.org' });
        expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success', detail: MENTORSHIP_ADMIN_MENTOR_INVITED_BY_EMAIL_MESSAGE });
      });

      it('on success says the invitation is sent, reloads the page and has the parent refresh the counts', () => {
        const toast = toasts();
        const refresh = vi.fn();
        fixture.componentRef.setInput('countsRefresh', refresh);
        const reads = getProgramMentors.mock.calls.length;

        confirmAction('mem_1', 'declined', 'reinvite');
        settle();

        expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success', detail: MENTORSHIP_ADMIN_MENTOR_INVITED_MESSAGE });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(getProgramMentors.mock.calls.length).toBe(reads + 1);
      });

      // The 400 / 422 / 503 messages themselves are covered by `mentorshipMentorInviteErrorMessage`'s table.
      it.each([
        [400, MENTORSHIP_ADMIN_MENTOR_INVITE_UNPUBLISHED_MESSAGE],
        [502, MENTORSHIP_ADMIN_MENTOR_INVITE_FAILED_MESSAGE],
      ])('on a %i shows %s and leaves the page as it is', (status, detail) => {
        inviteProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
        const toast = toasts();
        const reads = getProgramMentors.mock.calls.length;

        confirmAction('mem_1', 'declined', 'reinvite');
        settle();

        expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail });
        expect(getProgramMentors.mock.calls.length).toBe(reads);
      });

      it('passes the server text on a 422, so upstream reasons are named', () => {
        const body = { error: 'eligibility criteria not met: belongs to another Mentorship user', code: 'VALIDATION_ERROR' };
        inviteProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 422, error: body })));
        const toast = toasts();

        confirmAction('mem_1', 'declined', 'reinvite');

        expect((toast.mock.calls[0][0] as ToastMessageOptions).detail).toContain('already used by another Mentorship user');
      });

      it('on a 409 reloads the page and says the mentor changed', () => {
        inviteProgramMentor.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
        const toast = toasts();
        const reads = getProgramMentors.mock.calls.length;

        confirmAction('mem_1', 'withdrawn', 'reinvite');
        settle();

        expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE });
        expect(getProgramMentors.mock.calls.length).toBe(reads + 1);
      });

      it('waits for a status change still in flight', () => {
        updateProgramMentor.mockReturnValue(new Subject<void>());

        confirmAction('mem_1', 'approved', 'remove');
        confirmAction('mem_2', 'declined', 'reinvite');

        expect(inviteProgramMentor).not.toHaveBeenCalled();
      });
    });
  });
});
