// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { ACCOUNT_EMAIL_SETTINGS_COPY, ACCOUNT_SETTINGS_SECTIONS } from '@lfx-one/shared/constants';
import { EmailManagementData } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AccountSettingsComponent } from '../../settings/account-settings/account-settings.component';
import { AccountAddEmailDialogComponent } from './add-email-dialog/account-add-email-dialog.component';
import { AccountEmailSettingsComponent } from './account-email-settings.component';
import { AccountDeleteEmailDialogComponent } from './delete-email-dialog/account-delete-email-dialog.component';

const EMAILS: EmailManagementData = {
  primary_email: 'ada@lovelace.example',
  alternate_emails: [
    { email: 'ada@work.example', verified: true, user_id: 'u-work' },
    { email: 'ada@invites.example', verified: true, user_id: 'u-invites' },
  ],
} as EmailManagementData;

/** State-only page: no template, so these tests cost no render. Providers are not inherited, so the page's own is repeated. */
@Component({ selector: 'lfx-test-account-email-settings', template: '', providers: [DialogService] })
class StateEmailSettingsComponent extends AccountEmailSettingsComponent {}

describe('AccountEmailSettingsComponent', () => {
  function setup(invite: string | null = 'ada@invites.example', emails: EmailManagementData | null = EMAILS, inviteFails = false, impersonating = false) {
    const closed = new Subject<boolean | undefined>();
    const verifyAndLinkEmail = vi.fn(() => new Subject());
    const sendEmailVerificationCode = vi.fn(() => new Subject());
    const close = vi.fn();
    const open = vi.fn(() => ({ closed, close }));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: { embedded: true, section: ACCOUNT_SETTINGS_SECTIONS.EMAIL_SETTINGS } }, fragment: of(null) },
        },
        {
          provide: UserService,
          useValue: {
            impersonating: signal(impersonating),
            getUserEmails: vi.fn(() => of(emails)),
            verifyAndLinkEmail,
            sendEmailVerificationCode,
            getMeetingInviteEmail: vi.fn(() => (inviteFails ? throwError(() => new Error('down')) : of({ email_id: invite ? 'e-1' : null, email: invite }))),
          },
        },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: MessageService, useValue: { add: vi.fn(), messageObserver: of(), clearObserver: of() } },
        { provide: ConfirmationService, useValue: {} },
        { provide: UiModalService, useValue: { open } },
      ],
    });
    return { open, closed, close, verifyAndLinkEmail, sendEmailVerificationCode };
  }

  it('offers each address what it allows, with the design’s reasons Delete is off', async () => {
    setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const [primary, work, invites] = fixture.componentInstance['rows']();

    expect(primary).toMatchObject({
      isPrimary: true,
      canMakePrimary: false,
      showDelete: true,
      deleteBlockedReason: ACCOUNT_EMAIL_SETTINGS_COPY.deletePrimaryReason,
    });
    expect(work).toMatchObject({ canMakePrimary: true, canSetMeetingInvite: true, showDelete: true, deleteBlockedReason: '' });
    expect(invites).toMatchObject({ isMeetingInvite: true, canSetMeetingInvite: false, deleteBlockedReason: ACCOUNT_EMAIL_SETTINGS_COPY.deleteInviteReason });
  });

  it('holds every Delete while a meeting-invitation change is in flight', async () => {
    setup(null);
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    fixture.componentInstance.savingMeetingInvite.set(true);

    const work = fixture.componentInstance['rows']()[1];
    expect(work.meetingInviteBusy).toBe(true);
    expect(work.deleteBlockedReason).toContain('Updating the meeting-invitation email');
  });

  it('holds every Delete when it can’t tell which address gets invitations', async () => {
    setup(null, EMAILS, true);
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();

    expect(fixture.componentInstance['rows']()[1].deleteBlockedReason).toContain('Could not confirm your meeting-invitation email');
  });

  it('asks in its own dialog before a delete, and deletes only on yes', async () => {
    const { open, closed } = setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const accept = vi.fn();
    const reject = vi.fn();

    fixture.componentInstance['confirmDeleteEmail']('ada@work.example', accept, reject);
    expect(open).toHaveBeenCalledWith(
      AccountDeleteEmailDialogComponent,
      expect.objectContaining({ data: { email: 'ada@work.example' }, role: 'alertdialog', describedBy: true })
    );
    closed.next(undefined);

    expect(reject).toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();

    fixture.componentInstance['confirmDeleteEmail']('ada@work.example', accept, reject);
    closed.next(true);
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('closes the dialog with the page, and deletes nothing', async () => {
    const { close } = setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const accept = vi.fn();
    const reject = vi.fn();

    fixture.componentInstance['confirmDeleteEmail']('ada@work.example', accept, reject);
    fixture.destroy();

    expect(close).toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });

  it('opens the add flow in a dialog only Cancel closes, from its first step, and once at a time', async () => {
    const { open } = setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page.otpStep.set(true);
    page.pendingEmail.set('old@ada.example');

    page['openAddEmail']();
    page['openAddEmail']();

    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(AccountAddEmailDialogComponent, expect.objectContaining({ closeOnBackdropClick: false, closeOnEscape: false }), {
      providers: [{ provide: AccountSettingsComponent, useValue: page }],
    });
    expect(page.otpStep()).toBe(false);
    expect(page.pendingEmail()).toBe('');
  });

  it('opens no add dialog while impersonating, and sends no code then', async () => {
    const { open, sendEmailVerificationCode } = setup('ada@invites.example', EMAILS, false, true);
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page.addEmailForm.controls.email.setValue('new@ada.example');

    page['openAddEmail']();
    page.sendVerificationCode();

    expect(open).not.toHaveBeenCalled();
    expect(sendEmailVerificationCode).not.toHaveBeenCalled();
  });

  it('sends one verify for a held Enter, ignoring the rest while it runs', async () => {
    const { verifyAndLinkEmail } = setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page.pendingEmail.set('new@ada.example');
    page.otpForm.controls.otp.setValue('123456');

    page.verifyAndLink();
    page.verifyAndLink();

    expect(verifyAndLinkEmail).toHaveBeenCalledTimes(1);
  });

  it('closes the add dialog once the address is linked, and with the page', async () => {
    const { close, closed } = setup();
    const fixture = TestBed.createComponent(StateEmailSettingsComponent);
    await fixture.whenStable();

    fixture.componentInstance['openAddEmail']();
    fixture.componentInstance['onEmailAdded']();
    expect(close).toHaveBeenCalledTimes(1);
    closed.next(undefined);

    fixture.componentInstance['openAddEmail']();
    fixture.destroy();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('lists each address with its badges, the primary’s hint and Add email address', async () => {
    setup();
    const fixture = TestBed.createComponent(AccountEmailSettingsComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const row = (email: string) => host.querySelector(`[data-testid="account-email-settings-row-${email}"]`) as HTMLElement;

    expect(host.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.subtitle);
    expect(row('ada@lovelace.example').textContent).toContain('Primary');
    expect(row('ada@lovelace.example').textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.primaryHint);
    expect(row('ada@invites.example').querySelector('[data-testid="account-email-settings-meeting-invites"]')).not.toBeNull();
    expect(row('ada@work.example').querySelector('[data-testid="account-email-settings-verified"]')?.textContent).toContain('Verified');
    expect(host.querySelector('[data-testid="account-email-settings-add"]')?.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.addButton);
    expect(host.querySelector('[data-testid="account-email-settings-add-form"]')).toBeNull();
  });

  it('says when there are no addresses to list', async () => {
    setup(null, null);
    const fixture = TestBed.createComponent(AccountEmailSettingsComponent);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="account-email-settings-none"]')?.textContent).toContain(
      'No email addresses found.'
    );
  });
});

describe('AccountDeleteEmailDialogComponent', () => {
  it('names the address and deletes it on “Delete email address”', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogRef, useValue: { close, id: 'delete-email' } },
        { provide: DIALOG_DATA, useValue: { email: 'ada@work.example' } },
      ],
    });
    const fixture = TestBed.createComponent(AccountDeleteEmailDialogComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.deleteTitle);
    const text = host.querySelector('[data-testid="account-delete-email-text"]');
    expect(text?.textContent).toContain('ada@work.example will be removed from your account.');
    // The modal names its description by this id when opened with describedBy.
    expect(text?.id).toBe('delete-email-subtitle');
    (host.querySelector('[data-testid="account-delete-email-confirm"] button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith(true);
  });
});

describe('AccountAddEmailDialogComponent', () => {
  function render(codeStep: boolean) {
    const close = vi.fn();
    const page = {
      otpStep: signal(codeStep),
      pendingEmail: signal(codeStep ? 'new@ada.example' : ''),
      sendingCode: signal(false),
      verifyingOtp: signal(false),
      resendCooldown: signal(0),
      showResendSupport: signal(false),
      linkedConflict: signal(false),
      impersonating: signal(false),
      linkedSupportMessage: signal(''),
      verificationInstructions: 'Enter it to confirm you own this address.',
      codeNotReceivedTitle: 'No code yet?',
      codeNotReceivedHint: 'Check the email address above and your spam or junk folder.',
      addEmailForm: new FormGroup({ email: new FormControl('', [Validators.required, Validators.email]) }),
      otpForm: new FormGroup({ otp: new FormControl('', [Validators.required, Validators.pattern(/^\d{6}$/)]) }),
      sendVerificationCode: vi.fn(),
      verifyAndLink: vi.fn(),
      changeEmail: vi.fn(),
      cancelOtpStep: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: DialogRef, useValue: { close, id: 'add-email' } },
        { provide: AccountSettingsComponent, useValue: page },
        { provide: MessageService, useValue: { add: vi.fn(), messageObserver: of(), clearObserver: of() } },
      ],
    });
    const fixture = TestBed.createComponent(AccountAddEmailDialogComponent);
    const host = fixture.nativeElement as HTMLElement;
    const button = (testId: string) => host.querySelector(`[data-testid="${testId}"] button`) as HTMLButtonElement;
    return { fixture, host, page, close, button };
  }

  it('asks for the address, sends the code once it is valid, and only Cancel closes it, clearing the form', async () => {
    const { fixture, host, page, close, button } = render(false);
    await fixture.whenStable();

    expect(host.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.addTitle);
    expect(host.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.addHint);
    expect(host.querySelector('[data-testid="ui-modal-close"]')).toBeNull();
    expect(button('account-add-email-send').disabled).toBe(true);

    page.addEmailForm.controls.email.setValue('new@ada.example');
    fixture.detectChanges();
    button('account-add-email-send').click();
    expect(page.sendVerificationCode).toHaveBeenCalled();

    button('account-add-email-cancel').click();
    expect(page.cancelOtpStep).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('puts focus back in the email field after Use a different email', async () => {
    const { fixture, host, page } = render(true);
    document.body.appendChild(host);
    await fixture.whenStable();

    page.otpStep.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(host.querySelector('[data-testid="account-add-email-input"] input'));
    host.remove();
  });

  it('asks for the code in six boxes, with resend, a different email, the “No code yet?” note and Verify', async () => {
    const { fixture, host, page, button } = render(true);
    await fixture.whenStable();

    expect(host.textContent).toContain(ACCOUNT_EMAIL_SETTINGS_COPY.verifyTitle);
    expect(host.querySelector('[data-testid="account-add-email-code-instructions"] strong')?.textContent).toBe('new@ada.example');
    expect(host.querySelectorAll('[data-testid^="account-add-email-code-"][aria-label^="Digit"]')).toHaveLength(6);
    expect(button('account-add-email-resend').textContent).toContain('Resend code');
    expect(host.querySelector('[data-testid="account-add-email-code-hint"]')?.textContent).toContain('No code yet?');
    expect(button('account-add-email-code-support').textContent).toContain('Contact support');

    button('account-add-email-change').click();
    expect(page.changeEmail).toHaveBeenCalled();

    page.verifyingOtp.set(true);
    fixture.detectChanges();
    expect(button('account-add-email-cancel').disabled).toBe(true);
    page.verifyingOtp.set(false);
    fixture.detectChanges();

    expect(button('account-add-email-verify').disabled).toBe(true);
    page.otpForm.controls.otp.setValue('123456');
    fixture.detectChanges();
    button('account-add-email-verify').click();
    expect(page.verifyAndLink).toHaveBeenCalled();
  });
});
