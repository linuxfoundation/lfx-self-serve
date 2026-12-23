// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgClass } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, inject, Injector, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { BadgeComponent } from '@components/badge/badge.component';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MenuComponent } from '@components/menu/menu.component';
import { MessageComponent } from '@components/message/message.component';
import { TokenRevealDialogComponent } from '@components/token-reveal-dialog/token-reveal-dialog.component';
import { markFormControlsAsTouched } from '@lfx-one/shared';
import {
  ACCOUNT_SETTINGS_SECTIONS,
  EMAIL_ALREADY_CONNECTED_MESSAGE,
  EMAIL_ALREADY_CONNECTED_STATUS,
  EMAIL_ALREADY_LINKED_MESSAGE,
  EMAIL_CODE_NOT_RECEIVED_HINT,
  EMAIL_CODE_NOT_RECEIVED_TITLE,
  EMAIL_LINKED_SUPPORT_TITLE,
  EMAIL_RESEND_FAILED_MESSAGE,
  EMAIL_RESEND_SUPPORT_MESSAGE,
  EMAIL_RESEND_SUPPORT_THRESHOLD,
  EMAIL_RESEND_SUPPORT_TITLE,
  EMAIL_VERIFICATION_CODE_INSTRUCTIONS,
  INSIGHTS_PUBLIC_API_FLAG,
  PROFILE_EMAILS_PATH,
} from '@lfx-one/shared/constants';
import { buildLinkedEmailSupportMessage, emailsEqual, isIdentityAlreadyLinkedError } from '@lfx-one/shared/utils';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { ActivatedRoute } from '@angular/router';

import { InsightsTokensComponent } from '../components/insights-tokens/insights-tokens.component';
import { useResendCooldown } from '@shared/utils/resend-cooldown';
import { clearPendingProfileSave } from '@shared/utils/pending-profile-save.util';
import { extractErrorMessage, serverAuthoredMessage } from '@shared/utils/http-error.utils';
import {
  AccountSettingsSection,
  ChangePasswordRequest,
  EmailManagementData,
  EmailSettingsState,
  MeetingInviteEmail,
  PasswordStrength,
  UserEmail,
} from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogModule } from 'primeng/dynamicdialog';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, catchError, filter, finalize, forkJoin, map, Observable, of, switchMap, take, tap } from 'rxjs';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

@Component({
  selector: 'lfx-account-settings',
  host: { class: 'block' },
  imports: [
    NgClass,
    ReactiveFormsModule,
    BadgeComponent,
    ButtonComponent,
    InputTextComponent,
    MenuComponent,
    MessageComponent,
    OpenIntercomDirective,
    ConfirmDialogModule,
    ToastModule,
    TooltipModule,
    DynamicDialogModule,
    InsightsTokensComponent,
    PageHeaderComponent,
  ],
  providers: [ConfirmationService, MessageService, DialogService],
  templateUrl: './account-settings.component.html',
})
export class AccountSettingsComponent {
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  // Read-only when impersonating — account mutations act on the real account and are blocked server-side.
  public readonly impersonating = this.userService.impersonating;
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly featureFlagService = inject(FeatureFlagService);

  // Hosted inside the Profile shell (route data `embedded`), which owns the page header.
  public readonly embedded = this.route.snapshot.data['embedded'] === true;
  // One section alone (route data `section`) on its own Account & Settings page; null shows all three with the contents list.
  public readonly section: AccountSettingsSection | null = (this.route.snapshot.data['section'] as AccountSettingsSection | undefined) ?? null;
  protected readonly sections = ACCOUNT_SETTINGS_SECTIONS;
  // Latched in afterNextRender (a no-op on the server): the non-production localStorage override in
  // FeatureFlagService reads synchronously, so without it a pre-seeded `true` would render the group on
  // the first client pass and mismatch the SSR DOM (same fix as health-metrics-gate.component.ts).
  private readonly hydrated = signal(false);
  private readonly rawInsightsPublicApiEnabled = this.featureFlagService.getBooleanFlag(INSIGHTS_PUBLIC_API_FLAG, false);
  /** IN-1233 — gates the LFX Insights API tokens group and its Developer Settings copy. */
  public readonly insightsPublicApiEnabled = computed(() => this.hydrated() && this.rawInsightsPublicApiEnabled());

  // ── Refresh mechanisms ──
  private emailRefresh = new BehaviorSubject<void>(undefined);

  // ── Resend cooldown ──
  private resendCooldownUtil = useResendCooldown(this.destroyRef);
  public resendCooldown = this.resendCooldownUtil.cooldown;
  // Resends sent for the pending address; once it reaches the threshold, Resend gives way to Contact support.
  public resendCount = signal(0);
  public readonly showResendSupport = computed(() => this.resendCount() >= EMAIL_RESEND_SUPPORT_THRESHOLD);
  public readonly codeNotReceivedHint = EMAIL_CODE_NOT_RECEIVED_HINT;
  public readonly codeNotReceivedTitle = EMAIL_CODE_NOT_RECEIVED_TITLE;
  public readonly resendSupportTitle = EMAIL_RESEND_SUPPORT_TITLE;
  public readonly resendSupportMessage = EMAIL_RESEND_SUPPORT_MESSAGE;

  // ── TOC active section ──
  private static readonly sectionIds = [
    ACCOUNT_SETTINGS_SECTIONS.EMAIL_SETTINGS,
    ACCOUNT_SETTINGS_SECTIONS.PASSWORD,
    ACCOUNT_SETTINGS_SECTIONS.DEVELOPER_SETTINGS,
  ] as const;
  public activeSection = signal<string>(ACCOUNT_SETTINGS_SECTIONS.EMAIL_SETTINGS);
  private scrollSpyObserver?: IntersectionObserver;
  // Set once the user explicitly picks a section, so the deferred deep-link re-scroll below
  // can't smooth-scroll them back to the original fragment after they've already navigated away.
  private userPickedSection = false;
  // Non-null while a deep-link re-scroll is pending — see armOutsideScrollCancellation().
  private outsideScrollCancelHandler?: () => void;
  private outsideScrollKeydownHandler?: (event: KeyboardEvent) => void;

  // ══════════════════════════════════════════
  // EMAIL SETTINGS
  // ══════════════════════════════════════════

  // OTP flow state
  public otpStep = signal(false);
  public pendingEmail = signal('');
  public sendingCode = signal(false);
  public verifyingOtp = signal(false);
  // A correct code for an address already linked to another LFX account: the code step shows a
  // support callout with a pre-filled chat instead of an error toast (#5511).
  public linkedConflict = signal(false);
  public readonly linkedSupportTitle = EMAIL_LINKED_SUPPORT_TITLE;
  public readonly linkedSupportDetail = EMAIL_ALREADY_LINKED_MESSAGE;
  public readonly verificationInstructions = EMAIL_VERIFICATION_CODE_INSTRUCTIONS;
  public readonly linkedSupportMessage = computed(() => buildLinkedEmailSupportMessage(this.pendingEmail()));

  // Add email form (step 1: enter email)
  public addEmailForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
  });

  // OTP form (step 2: enter code)
  public otpForm = new FormGroup({
    otp: new FormControl('', [Validators.required, Validators.pattern(/^\d{6}$/)]),
  });

  // State signals
  public emailLoading = signal(false);

  // Data signals — the address list and the invite preference load as one unit so the row
  // guards never read a half-refreshed pair (see initEmailState).
  private readonly emailState: Signal<EmailSettingsState> = this.initEmailState();

  public emailData: Signal<EmailManagementData | null> = computed(() => this.emailState().emails);

  // Preferred meeting-invitation email (meeting-service). Null address = no override (uses primary).
  public meetingInviteData: Signal<MeetingInviteEmail | null> = computed(() => this.emailState().invite);
  public meetingInviteEmail = computed((): string | null => this.meetingInviteData()?.email ?? null);
  public meetingInviteLoadFailed = computed((): boolean => this.emailState().inviteLoadFailed);

  // Inline banner for a meeting-invite validation failure (the address isn't an active, verified
  // record upstream). Held in a signal rather than a toast so it can host a "contact support" link.
  public meetingInviteError = signal<string | null>(null);

  // Serializes meeting-invite writes. The upstream SET can take up to 20s
  // (NATS_CONFIG.MEETING_PREFERENCE_SET_TIMEOUT) — long enough to pick a second row mid-flight and
  // have two independent PUTs land out of order, leaving the losing address selected.
  public savingMeetingInvite = signal(false);

  // Address currently mid-delete (auth-status check through confirm/reject), null otherwise. Also
  // blocks starting a second delete workflow — otherwise a second row's tracker overwrite would
  // reopen the window where the first row is picked as the meeting-invite override before its
  // own delete lands.
  protected readonly deletingEmailAddress = signal<string | null>(null);

  public allEmails = computed((): UserEmail[] => {
    const data = this.emailData();
    if (!data) return [];
    const primary: UserEmail = { email: data.primary_email, verified: true };
    const alternates = (data.alternate_emails ?? []).filter((e) => !emailsEqual(e.email, data.primary_email));
    return [primary, ...alternates];
  });

  public emailsWithMetadata = computed(() => {
    const inviteEmail = this.meetingInviteEmail();
    const inviteLoadFailed = this.meetingInviteLoadFailed();
    const primaryEmail = this.emailData()?.primary_email;
    return this.allEmails().map((email) => {
      const isPrimary = emailsEqual(email.email, primaryEmail);
      // The stored override — drives the delete guard.
      const isInviteOverride = emailsEqual(email.email, inviteEmail);
      // Where invitations actually go: the override, else the primary. Unknown when the lookup failed.
      const isMeetingInvite = !inviteLoadFailed && (inviteEmail === null ? isPrimary : isInviteOverride);
      return {
        ...email,
        isPrimary,
        isInviteOverride,
        isMeetingInvite,
        canDelete: this.allEmails().length > 1 && !isPrimary && !!email.user_id,
        canSetPrimary: !isPrimary && email.verified,
        canSetMeetingInvite: email.verified && !isMeetingInvite,
      };
    });
  });

  // A stored override that matches none of the listed addresses (e.g. the SFDC record differs from
  // Auth0), so no row can carry the badge — surfaced as a banner instead of silently disappearing.
  public orphanedInviteEmail = computed((): string | null => {
    const inviteEmail = this.meetingInviteEmail();
    if (inviteEmail === null || this.allEmails().length === 0) return null;
    return this.allEmails().some((e) => emailsEqual(e.email, inviteEmail)) ? null : inviteEmail;
  });

  // Per-row action menu (kebab). Keyed by email address so each row resolves its own items.
  public menuItemsMap: Signal<Map<string, MenuItem[]>> = this.initMenuItemsMap();

  // ══════════════════════════════════════════
  // DEVELOPER SETTINGS
  // ══════════════════════════════════════════

  // v2 OIDC session token (audience PCC_AUTH0_AUDIENCE)
  public developerToken = signal('');
  public loadingToken = signal(true);
  // Set for 2s after a successful copy so the Copy button shows "Copied!"
  public tokenCopied = signal(false);

  public maskedToken = computed(() => this.maskTokenValue(this.developerToken()));

  // ══════════════════════════════════════════
  // PASSWORD
  // ══════════════════════════════════════════

  // State signals
  public changingPassword = signal(false);
  public sendingReset = signal(false);
  public resetResultMessage = signal('');
  public resetResultSuccess = signal(false);
  public showCurrentPassword = signal(false);
  public showNewPassword = signal(false);
  public showConfirmPassword = signal(false);
  public newPasswordSignal = signal('');

  // Password form
  public passwordForm: FormGroup = this.fb.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, this.passwordStrengthValidator()]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: this.passwordMatchValidator() }
  );

  public passwordStrength = computed(() => this.calculatePasswordStrength(this.newPasswordSignal()));
  public passwordStrengthLabel = computed(() => {
    const labels: Record<string, string> = { weak: 'Weak', fair: 'Fair', good: 'Good', strong: 'Strong' };
    return labels[this.passwordStrength().label] || '';
  });

  public constructor() {
    afterNextRender(() => this.hydrated.set(true));
    this.passwordForm
      .get('newPassword')
      ?.valueChanges.pipe(takeUntilDestroyed())
      .subscribe((value: string | null) => {
        this.newPasswordSignal.set(value || '');
      });

    // Skip the developer-token fetch while impersonating — the server suppresses it (403) so the
    // impersonator can't read the target's live bearer token. Clear the loading flag so the UI
    // shows the read-only state instead of an indefinite spinner.
    // A single-section page other than Developer settings never shows the token, so it skips the fetch too.
    if (this.impersonating() || !this.showsSection(ACCOUNT_SETTINGS_SECTIONS.DEVELOPER_SETTINGS)) {
      this.loadingToken.set(false);
    } else {
      this.loadDeveloperToken();
    }

    afterNextRender(() => this.setupScrollSpy());

    // Deep-link support (profile.routes.ts): router anchorScrolling scrolls on navigation, but the
    // email section's spinner-to-list swap can shift #password — re-settle once loaded per fragment.
    const emailLoaded$ = toObservable(this.emailLoading).pipe(filter((loading) => !loading));
    this.route.fragment
      .pipe(
        filter((fragment): fragment is string => !!fragment && (AccountSettingsComponent.sectionIds as readonly string[]).includes(fragment)),
        tap((validFragment) => {
          this.activeSection.set(validFragment);
          this.armOutsideScrollCancellation();
        }),
        switchMap((validFragment) =>
          emailLoaded$.pipe(
            take(1),
            map(() => validFragment)
          )
        ),
        takeUntilDestroyed()
      )
      // afterNextRender (not a direct call): waits for the loaded-state DOM swap to actually
      // paint before measuring scrollIntoView, so the layout shift can't race the scroll.
      .subscribe((validFragment) =>
        afterNextRender(
          () => {
            // The TOC stays clickable during the email-loading window; if the user already picked
            // (or scrolled to) a different section by the time this fires, respect that instead of
            // smooth-scrolling them back to the original deep-link fragment.
            this.disarmOutsideScrollCancellation();
            if (this.userPickedSection) return;
            this.scrollToSection(validFragment);
          },
          { injector: this.injector }
        )
      );
  }

  // ══════════════════════════════════════════
  // TOC NAVIGATION
  // ══════════════════════════════════════════

  public selectSection(sectionId: string): void {
    this.userPickedSection = true;
    this.scrollToSection(sectionId);
  }

  public scrollToSection(sectionId: string): void {
    this.activeSection.set(sectionId);
    if (!isPlatformBrowser(this.platformId)) return;
    const el = document.getElementById(sectionId);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ══════════════════════════════════════════
  // EMAIL PUBLIC METHODS
  // ══════════════════════════════════════════

  public sendVerificationCode(): void {
    if (this.addEmailForm.invalid || this.sendingCode() || this.impersonating()) {
      return;
    }

    const email = this.addEmailForm.value.email!;
    const isResend = this.otpStep();
    if (isResend && (this.resendCooldown() > 0 || this.showResendSupport())) {
      return;
    }

    this.sendingCode.set(true);

    this.userService
      .sendEmailVerificationCode(email)
      .pipe(finalize(() => this.sendingCode.set(false)))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.pendingEmail.set(email);
            this.linkedConflict.set(false);
            this.otpStep.set(true);
            this.resendCount.set(isResend ? this.resendCount() + 1 : 0);
            this.resendCooldownUtil.start();
          } else {
            const detail = isResend ? EMAIL_RESEND_FAILED_MESSAGE : response.message || 'Failed to send verification code';
            this.messageService.add({ severity: 'error', summary: 'Error', detail });
          }
        },
        error: (error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: isResend ? EMAIL_RESEND_FAILED_MESSAGE : error.error?.message || error.error?.error || 'Failed to send verification code',
          });
        },
      });
  }

  public verifyAndLink(): void {
    // Also guards the keyboard: Enter in the code boxes reaches here while a check is still running.
    if (this.otpForm.invalid || this.verifyingOtp()) {
      return;
    }

    const otp = this.otpForm.value.otp!;
    this.verifyingOtp.set(true);

    this.userService
      .verifyAndLinkEmail(this.pendingEmail(), otp)
      .pipe(finalize(() => this.verifyingOtp.set(false)))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.cancelOtpStep();
            this.onEmailAdded();
            this.emailRefresh.next();
            // An address already connected to this account was not added — don't claim it was.
            const detail = response.status === EMAIL_ALREADY_CONNECTED_STATUS ? EMAIL_ALREADY_CONNECTED_MESSAGE : 'Email address added successfully';
            this.messageService.add({ severity: 'success', summary: 'Success', detail });
          } else {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: response.message || 'Verification failed. Please check your code and try again.',
            });
          }
        },
        error: (error) => {
          if (error.status === 403 && error.error?.error === 'management_token_required') {
            this.redirectToProfileAuth(error.error.authorize_url);
            return;
          }
          // Only a proven conflict gets the support callout; wrong or expired codes keep the toast.
          if (error.status === 409 && isIdentityAlreadyLinkedError(error.error?.error, error.error?.message)) {
            this.linkedConflict.set(true);
            return;
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error?.message || 'Verification failed. Please try again.' });
        },
      });
  }

  public changeEmail(): void {
    if (this.sendingCode() || this.verifyingOtp()) {
      return;
    }

    this.cancelOtpStep();
  }

  public cancelOtpStep(): void {
    this.otpStep.set(false);
    this.pendingEmail.set('');
    this.linkedConflict.set(false);
    this.addEmailForm.reset();
    this.otpForm.reset();
    this.resendCount.set(0);
    this.resendCooldownUtil.clear();
  }

  public setPrimary(email: UserEmail): void {
    if (emailsEqual(email.email, this.emailData()?.primary_email) || !email.verified) {
      return;
    }

    this.userService.setPrimaryEmail(email.email).subscribe({
      next: () => {
        this.emailRefresh.next();
        this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Primary email updated successfully' });
      },
      error: (err: HttpErrorResponse) => {
        if (err.error?.error === 'management_token_required' && err.error?.authorize_url) {
          this.redirectToProfileAuth(err.error.authorize_url);
          return;
        }
        // A blocked change (invite email couldn't be pinned) is a 503 advisory; extractErrorMessage reads it.
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractErrorMessage(err, 'Failed to update primary email') });
      },
    });
  }

  public setMeetingInvite(email: UserEmail): void {
    // Always saves the literal address, the primary's included, so invitations stay on it when the
    // primary later changes (#3983).
    const inviteEmail = this.meetingInviteEmail();
    const isPrimary = emailsEqual(email.email, this.emailData()?.primary_email);
    // No-op when the row already receives invitations — the primary also does when nothing is pinned.
    // After a failed lookup that is unknown, so the write goes through and restores a known state.
    const isNoop = !this.meetingInviteLoadFailed() && (emailsEqual(email.email, inviteEmail) || (isPrimary && inviteEmail === null));

    if (!email.verified || isNoop || this.savingMeetingInvite() || emailsEqual(email.email, this.deletingEmailAddress())) {
      return;
    }

    this.meetingInviteError.set(null);
    this.savingMeetingInvite.set(true);

    this.userService
      .setMeetingInviteEmail(email.email)
      .pipe(finalize(() => this.savingMeetingInvite.set(false)))
      .subscribe({
        next: () => {
          this.emailRefresh.next();
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Meeting invitation email updated successfully' });
        },
        error: (err: HttpErrorResponse) => {
          // A 400 means the address exists but isn't an active, verified record upstream — retrying
          // won't help, so surface a persistent banner with a support link instead of a transient toast.
          if (err.status === 400) {
            // The server puts the copy under `error` (and `errors[].message`), not `message` —
            // extractErrorMessage reads both, so the crafted validation text reaches the banner.
            this.meetingInviteError.set(extractErrorMessage(err, 'This email is not an active, verified address on your account yet.'));
            return;
          }
          // Retryable errors (503 sync_pending/unavailable) carry their copy under `error`, not
          // `message`, and under the code `SERVICE_ADVISORY` — which is what lets extractErrorMessage
          // read a 5xx body at all. It discards every other one, so a 503 without that code shows the
          // fallback below rather than the guidance the server wrote.
          this.messageService.add({ severity: 'error', summary: 'Error', detail: extractErrorMessage(err, 'Failed to update meeting invitation email') });
        },
      });
  }

  public dismissMeetingInviteError(): void {
    this.meetingInviteError.set(null);
  }

  public deleteEmail(email: UserEmail): void {
    if (!email.user_id) {
      return;
    }

    // Never delete the meeting-invitation address — and never delete anything mid-write, since
    // meetingInviteEmail() still holds the old selection until the refresh lands. When the invite
    // fetch itself failed, which address is protected is unknown — fail closed and block every row.
    // Also refuse a second delete workflow while one is already in flight (deletingEmailAddress
    // non-null) — otherwise a second row's click overwrites the tracker before the first row's
    // write lands, reopening the same orphaned-preference race.
    if (
      this.deletingEmailAddress() !== null ||
      this.savingMeetingInvite() ||
      this.emailState().inviteLoadFailed ||
      emailsEqual(email.email, this.meetingInviteEmail())
    ) {
      return;
    }

    const userId = email.user_id;
    this.deletingEmailAddress.set(email.email);

    this.userService
      .getProfileAuthStatus()
      .pipe(take(1))
      .subscribe((status) => {
        if (!status.authorized) {
          this.deletingEmailAddress.set(null);
          this.redirectToProfileAuth(`/api/profile/auth/start?returnTo=${PROFILE_EMAILS_PATH}`);
          return;
        }

        this.confirmDeleteEmail(
          email.email,
          () => {
            // Re-check: the user may have picked this same address as the meeting-invite
            // override — or the invite fetch may have started failing — while the auth-status
            // lookup/confirm dialog was pending.
            if (this.emailState().inviteLoadFailed || emailsEqual(email.email, this.meetingInviteEmail())) {
              this.deletingEmailAddress.set(null);
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: this.emailState().inviteLoadFailed
                  ? 'Could not confirm your meeting-invitation email. Please try again.'
                  : 'This email is now set for meeting invitations — choose a different one before deleting it.',
              });
              return;
            }

            const identityId = `auth0:${userId}`;
            this.userService
              .rejectIdentity(identityId, 'email', userId, email.email)
              .pipe(
                take(1),
                finalize(() => this.deletingEmailAddress.set(null))
              )
              .subscribe({
                next: () => {
                  this.emailRefresh.next();
                  this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Email address deleted successfully' });
                },
                error: (err: HttpErrorResponse) => {
                  if (err.error?.error === 'management_token_required' && err.error?.authorize_url) {
                    this.redirectToProfileAuth(err.error.authorize_url);
                    return;
                  }
                  // Unlike extractErrorMessage, this falls back to the copy below instead of
                  // Angular's synthesized "Http failure response for ..." text when body-less.
                  this.messageService.add({ severity: 'error', summary: 'Error', detail: serverAuthoredMessage(err, 'Failed to delete email address') });
                },
              });
          },
          () => {
            this.deletingEmailAddress.set(null);
          }
        );
      });
  }

  // ══════════════════════════════════════════
  // PASSWORD PUBLIC METHODS
  // ══════════════════════════════════════════

  public onChangePassword(): void {
    if (this.passwordForm.invalid) {
      markFormControlsAsTouched(this.passwordForm);
      return;
    }

    const formValue = this.passwordForm.value;
    const changeRequest: ChangePasswordRequest = {
      current_password: formValue.currentPassword,
      new_password: formValue.newPassword,
    };

    this.changingPassword.set(true);

    this.userService
      .changePassword(changeRequest)
      .pipe(finalize(() => this.changingPassword.set(false)))
      .subscribe({
        next: (response) => {
          this.passwordForm.reset();
          this.messageService.add({ severity: 'success', summary: 'Success', detail: response.message || 'Password changed successfully!' });
        },
        error: (error: HttpErrorResponse) => {
          if (error.error?.error === 'management_token_required' && error.error?.authorize_url) {
            this.redirectToProfileAuth(error.error.authorize_url);
            return;
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: error.error?.message || 'Failed to change password. Please try again.',
          });
        },
      });
  }

  public onSendPasswordReset(): void {
    this.sendingReset.set(true);
    this.resetResultMessage.set('');

    this.userService
      .sendPasswordResetEmail()
      .pipe(finalize(() => this.sendingReset.set(false)))
      .subscribe({
        next: (response) => {
          this.showPasswordResetResult(true, response.message || 'Password reset email has been sent to your registered email address!', response.email);
        },
        error: (error: HttpErrorResponse) => {
          if (error.error?.error === 'management_token_required' && error.error?.authorize_url) {
            this.redirectToProfileAuth(error.error.authorize_url);
            return;
          }
          const msg = typeof error.error === 'string' ? error.error : error.error?.message;
          this.showPasswordResetResult(false, msg || 'There was a problem sending you a link. Please try again later.');
        },
      });
  }

  public clearPasswordForm(): void {
    this.passwordForm.reset();
    this.passwordForm.markAsUntouched();
  }

  public toggleCurrentPasswordVisibility(): void {
    this.showCurrentPassword.set(!this.showCurrentPassword());
  }

  public toggleNewPasswordVisibility(): void {
    this.showNewPassword.set(!this.showNewPassword());
  }

  public toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.set(!this.showConfirmPassword());
  }

  // ══════════════════════════════════════════
  // DEVELOPER SETTINGS PUBLIC METHODS
  // ══════════════════════════════════════════

  public openTokenPopup(title: string, token: string): void {
    if (!token) return;
    this.dialogService.open(TokenRevealDialogComponent, {
      header: title,
      width: '40rem',
      modal: true,
      draggable: false,
      resizable: false,
      dismissableMask: true,
      style: { maxWidth: '90vw' },
      data: { token },
    });
  }

  public copyToken(token: string): void {
    if (!token || !isPlatformBrowser(this.platformId)) return;

    navigator.clipboard
      .writeText(token)
      .then(() => {
        this.tokenCopied.set(true);
        this.messageService.add({ severity: 'success', summary: 'Copied', detail: 'Token copied to clipboard' });
        setTimeout(() => this.tokenCopied.set(false), 2000);
      })
      .catch(() => {
        this.messageService.add({ severity: 'error', summary: 'Copy Failed', detail: 'Failed to copy token to clipboard. Please try again.' });
      });
  }

  // ══════════════════════════════════════════
  // PASSWORD PROTECTED METHODS
  // ══════════════════════════════════════════

  /**
   * Shows how sending the reset link went, under the button. Account & Settings › Password shows it as a toast naming `email`,
   * the primary the server confirmed, when there is one.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the subclass's toast reads it
  protected showPasswordResetResult(success: boolean, message: string, email?: string): void {
    this.resetResultSuccess.set(success);
    this.resetResultMessage.set(message);
  }

  // ══════════════════════════════════════════
  // EMAIL PROTECTED METHODS
  // ══════════════════════════════════════════

  /** Runs once a new address is verified and linked; the Account & Settings page closes its add dialog here. */
  protected onEmailAdded(): void {
    return;
  }

  /** Asks before deleting `email`, then runs `accept` or `reject`. Account & Settings › Email settings asks in its own dialog. */
  protected confirmDeleteEmail(email: string, accept: () => void, reject: () => void): void {
    this.confirmationService.confirm({
      message: `Are you sure you want to delete ${email}? This action cannot be undone.`,
      header: 'Delete Email Address',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept,
      reject,
    });
  }

  /**
   * Why deleting is blocked, or null when it's allowed. `isInviteOverride` still reflects the
   * previous selection until the refresh lands, so an in-flight write has to block every row —
   * otherwise the address just picked stays deletable for the whole SET and orphans the preference.
   * `inviteLoadFailed` means which address is protected is unknown, so every row blocks.
   * `deletingInProgress` means another row's delete is already in flight — every row blocks so a
   * second click can't overwrite the tracked address before the first delete lands.
   */
  protected getDeleteBlockedReason(isInviteOverride: boolean, savingInvite: boolean, inviteLoadFailed: boolean, deletingInProgress: boolean): string | null {
    if (inviteLoadFailed) {
      return 'Could not confirm your meeting-invitation email. Reload the page before deleting an address.';
    }
    if (savingInvite) {
      return 'Updating the meeting-invitation email. Wait for it to finish before deleting an address.';
    }
    if (deletingInProgress) {
      return 'Deleting an email address. Wait for it to finish before deleting another.';
    }
    if (isInviteOverride) {
      return 'This email is set for meeting invitations. Choose a different meeting-invitation email before deleting it.';
    }
    return null;
  }

  // ══════════════════════════════════════════
  // PRIVATE INITIALIZERS
  // ══════════════════════════════════════════

  /**
   * Redirect into a profile-auth (Flow C) flow, after clearing any stored pending-save
   * so an abandoned edit can't replay when this flow returns to /profile/settings.
   */
  private redirectToProfileAuth(url: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    clearPendingProfileSave();
    window.location.href = url;
  }

  /**
   * Loads the address list and the meeting-invitation preference as one unit, behind a single
   * loading flag. Fetching them independently let the list turn interactive while the preference
   * was still in flight, so the badge and the delete guard briefly protected the previous
   * selection — long enough to delete the newly chosen invite address and orphan the preference.
   */
  private initEmailState(): Signal<EmailSettingsState> {
    // Only Email settings shows these; Password and Developer settings on their own pages skip the fetch.
    if (!this.showsSection(ACCOUNT_SETTINGS_SECTIONS.EMAIL_SETTINGS)) {
      return signal<EmailSettingsState>({ emails: null, invite: null, inviteLoadFailed: false });
    }
    // Browser only (#6983): these reads are credentialed, so a server-rendered copy can't reach the browser and the page
    // would fetch them twice. The server renders the loading state; the browser fetches on hydration.
    if (!isPlatformBrowser(this.platformId)) {
      this.emailLoading.set(true);
      return signal<EmailSettingsState>({ emails: null, invite: null, inviteLoadFailed: false });
    }
    return toSignal(
      this.emailRefresh.pipe(
        switchMap((): Observable<EmailSettingsState> => {
          this.emailLoading.set(true);
          return forkJoin({
            emails: this.userService.getUserEmails().pipe(catchError(() => of(null))),
            // A failed invite fetch must not collapse into "no override" — that would silently
            // remove the delete guard for the user's actual meeting-invite address. Track the
            // failure explicitly so callers can fail closed instead.
            invite: this.userService.getMeetingInviteEmail().pipe(
              map((invite) => ({ invite, inviteLoadFailed: false })),
              catchError(() => of({ invite: null, inviteLoadFailed: true }))
            ),
          }).pipe(
            map(({ emails, invite }) => ({ emails, invite: invite.invite, inviteLoadFailed: invite.inviteLoadFailed })),
            finalize(() => this.emailLoading.set(false))
          );
        })
      ),
      { initialValue: { emails: null, invite: null, inviteLoadFailed: false } }
    );
  }

  private initMenuItemsMap(): Signal<Map<string, MenuItem[]>> {
    return computed(() => {
      const map = new Map<string, MenuItem[]>();
      // Disables the action on every row, not just the one clicked — the guard has to cover the
      // whole set or a second row can still queue a competing write.
      const savingInvite = this.savingMeetingInvite();
      // Same reasoning for delete: a second row's Delete click must not be able to overwrite
      // deletingEmailAddress while a delete is already in flight — disable every row's Delete item.
      const deletingInProgress = this.deletingEmailAddress() !== null;
      for (const email of this.emailsWithMetadata()) {
        const items: MenuItem[] = [];
        if (email.canSetPrimary) {
          items.push({ label: 'Make Primary', icon: 'fa-light fa-star', command: () => this.setPrimary(email) });
        }
        if (email.canSetMeetingInvite) {
          items.push({
            label: 'Use for Meeting Invitations',
            icon: 'fa-light fa-envelope',
            disabled: savingInvite,
            command: () => this.setMeetingInvite(email),
          });
        }
        if (email.canDelete) {
          const blockedReason = this.getDeleteBlockedReason(email.isInviteOverride, savingInvite, this.emailState().inviteLoadFailed, deletingInProgress);
          if (blockedReason) {
            items.push({ label: 'Delete', icon: 'fa-light fa-trash', styleClass: 'text-red-500', disabled: true, title: blockedReason });
          } else {
            items.push({ label: 'Delete', icon: 'fa-light fa-trash', styleClass: 'text-red-500', command: () => this.deleteEmail(email) });
          }
        }
        map.set(email.email, items);
      }
      return map;
    });
  }

  // True when the page shows this section: always on the combined page, and on a single-section page for its own.
  private showsSection(section: AccountSettingsSection): boolean {
    return this.section === null || this.section === section;
  }

  private loadDeveloperToken(): void {
    this.loadingToken.set(true);
    this.userService
      .getDeveloperTokenInfo()
      .pipe(finalize(() => this.loadingToken.set(false)))
      .subscribe({
        next: (info) => {
          // Guard the shape at runtime: a non-string (e.g. null on a transient error path) resets
          // to empty rather than leaking a raw value through maskTokenValue.
          this.developerToken.set(typeof info.token === 'string' ? info.token : '');
        },
        error: () => {
          this.developerToken.set('');
        },
      });
  }

  // Cancels the deferred deep-link re-scroll on ANY user-initiated scroll gesture (wheel, touch
  // drag, scroll-key) during the email-loading window — selectSection() alone only catches TOC
  // clicks. Deliberately narrower than "any keydown/touchstart": typing in a still-visible form
  // field or tapping to focus it isn't a scroll signal and shouldn't cancel the re-scroll.
  private armOutsideScrollCancellation(): void {
    if (!isPlatformBrowser(this.platformId) || this.outsideScrollCancelHandler) return;
    const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
    const cancel = (): void => {
      this.userPickedSection = true;
      this.disarmOutsideScrollCancellation();
    };
    const onKeydown = (event: KeyboardEvent): void => {
      if (scrollKeys.has(event.key)) cancel();
    };
    this.outsideScrollCancelHandler = cancel;
    this.outsideScrollKeydownHandler = onKeydown;
    document.addEventListener('wheel', cancel, { passive: true });
    document.addEventListener('touchmove', cancel, { passive: true });
    document.addEventListener('keydown', onKeydown);
    this.destroyRef.onDestroy(() => this.disarmOutsideScrollCancellation());
  }

  private disarmOutsideScrollCancellation(): void {
    const cancel = this.outsideScrollCancelHandler;
    if (!cancel) return;
    document.removeEventListener('wheel', cancel);
    document.removeEventListener('touchmove', cancel);
    if (this.outsideScrollKeydownHandler) document.removeEventListener('keydown', this.outsideScrollKeydownHandler);
    this.outsideScrollCancelHandler = undefined;
    this.outsideScrollKeydownHandler = undefined;
  }

  private maskTokenValue(token: string): string {
    if (!token || token.length <= 8) return token;
    return `${token.slice(0, 4)}${'*'.repeat(11)}${token.slice(-4)}`;
  }

  private calculatePasswordStrength(password: string): PasswordStrength {
    const requirements = {
      minLength: password.length >= 8,
      hasLowercase: /[a-z]/.test(password),
      hasUppercase: /[A-Z]/.test(password),
      hasNumbers: /[0-9]/.test(password),
      hasSpecialChars: /[!@#$%^&*(),.?":{}|<>]/.test(password),
      meetsCriteria: false,
    };

    const typeCount = [requirements.hasLowercase, requirements.hasUppercase, requirements.hasNumbers, requirements.hasSpecialChars].filter(Boolean).length;
    requirements.meetsCriteria = typeCount >= 3;

    let score = 0;
    if (requirements.minLength) score++;
    if (requirements.meetsCriteria) score += 2;
    if (typeCount === 4) score++;

    let label: 'weak' | 'fair' | 'good' | 'strong' = 'weak';
    if (score >= 4) label = 'strong';
    else if (score >= 3) label = 'good';
    else if (score >= 2) label = 'fair';

    return { score, label, requirements };
  }

  private passwordStrengthValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      if (!control.value) return null;
      const strength = this.calculatePasswordStrength(control.value);
      if (!strength.requirements.minLength) return { minLength: true };
      if (!strength.requirements.meetsCriteria) return { weakPassword: true };
      return null;
    };
  }

  private passwordMatchValidator(): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const newPassword = group.get('newPassword');
      const confirmPassword = group.get('confirmPassword');
      if (!newPassword || !confirmPassword || !confirmPassword.value) return null;
      return newPassword.value !== confirmPassword.value ? { passwordMismatch: true } : null;
    };
  }

  private setupScrollSpy(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    // Observe the section heading rows (sentinels) rather than the full section divs.
    // A heading is short enough that at most one fits in the activation band, which
    // avoids two sections being considered active during the transition.
    const sectionIds = AccountSettingsComponent.sectionIds;
    const headingByElement = new Map<Element, string>();
    for (const id of sectionIds) {
      const heading = document.getElementById(`${id}-heading`);
      if (heading) headingByElement.set(heading, id);
    }

    if (headingByElement.size === 0) return;

    const intersecting = new Set<string>();
    const lastSectionId = sectionIds[sectionIds.length - 1];

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = headingByElement.get(entry.target);
          if (!id) continue;
          if (entry.isIntersecting) intersecting.add(id);
          else intersecting.delete(id);
        }
        const activeId = sectionIds.find((id) => intersecting.has(id));
        if (activeId) this.activeSection.set(activeId);
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
    );
    this.scrollSpyObserver = observer;

    headingByElement.forEach((_, heading) => observer.observe(heading));

    // The last section is short enough that its heading never enters the activation
    // band. Observe an invisible sentinel at the bottom of the content column so we
    // can snap to the last section without a scroll listener or magic pixel values.
    const sentinel = document.getElementById('scroll-end-sentinel');
    const lastHeading = document.getElementById(`${lastSectionId}-heading`);
    const endObserver = new IntersectionObserver(
      ([entry]) => {
        // Only override when the user has actually scrolled past the last heading
        // (its bottom has cleared the 80px header offset). On viewports tall enough
        // to show the whole page without scrolling the sentinel is already intersecting
        // from initial paint — this guard prevents pinning the TOC to the last section
        // before the user has reached it.
        if (entry.isIntersecting && lastHeading && lastHeading.getBoundingClientRect().bottom <= 80) {
          this.activeSection.set(lastSectionId);
        }
      },
      { threshold: 0 }
    );
    if (sentinel) endObserver.observe(sentinel);

    this.destroyRef.onDestroy(() => {
      endObserver.disconnect();
      this.scrollSpyObserver?.disconnect();
    });
  }
}
