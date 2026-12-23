// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, output, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  ALLOWED_AVATAR_MIME_TYPES,
  COUNTRIES,
  MAX_AVATAR_SIZE_BYTES,
  normalizeTShirtSize,
  ORGANIZATION_INFO_TOOLTIP,
  PENDING_PROFILE_SAVE_KEY,
  PERSONAL_INFORMATION_FIELD_LIMITS,
  PERSONAL_INFORMATION_FIELD_PATTERNS,
  PROFILE_BIO_MAX_LENGTH,
  TSHIRT_SIZES,
  US_STATES,
} from '@lfx-one/shared/constants';
import { CombinedProfile, PendingProfileSave, ProfileUpdateRequest, UserEmail, UserMetadata, WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { capCodePointEdit, codePointLength, markFormControlsAsTouched } from '@lfx-one/shared/utils';
import { maxCodePointsValidator } from '@lfx-one/shared/validators';
import { UserService } from '@services/user.service';
import { stripAuthPrefixOrNull } from '@app/shared/utils/strip-auth-prefix.util';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, filter, finalize, of, switchMap } from 'rxjs';

import { ProfileEditDrawerService } from './profile-edit-drawer.service';

/**
 * Right-side Profile & Account edit drawer (LFXV2-2742), replacing the former edit dialog. Opened via
 * {@link ProfileEditDrawerService}; ProfileLayoutComponent hosts one instance and applies the
 * optimistic update from the {@link saved} output. The form and save behaviour are a faithful port of
 * the retired ProfileEditDialogComponent, including the Flow C (management-token) redirect.
 */
@Component({
  selector: 'lfx-profile-edit-drawer',
  imports: [DrawerModule, DrawerOverlayDirective, ReactiveFormsModule, InputTextComponent, SelectComponent, TextareaComponent, ButtonComponent, TooltipModule],
  templateUrl: './profile-edit-drawer.component.html',
  styleUrl: './profile-edit-drawer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileEditDrawerComponent {
  // Private injections
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly drawer = inject(ProfileEditDrawerService);

  // Emits the saved metadata so the host layout can apply an optimistic profile update.
  public readonly saved = output<Partial<UserMetadata>>();

  // Bio length cap, shared with the server validator. Drives the form's code-point validator and
  // the live "x / max" counter beneath the field (no native maxlength — it counts UTF-16 units).
  protected readonly bioMaxLength = PROFILE_BIO_MAX_LENGTH;

  // Bound to both aria-label and pTooltip on the organization info icon so the accessible and
  // visible copy can't drift apart.
  protected readonly organizationInfoTooltip = ORGANIZATION_INFO_TOOLTIP;

  // While impersonating, the drawer opens to show the target user's profile, but stays read-only:
  // mutations still act on the real account and are rejected server-side (IMPERSONATION_READ_ONLY).
  // Read directly off UserService rather than threading it through an @Input, matching the
  // established pattern (weekly-brief-card). profile-panel receives it via
  // @Input instead, since it's purely presentational and sourced from the parent's data.
  public readonly impersonating = this.userService.impersonating;

  // Profile edit form
  public profileForm: FormGroup = this.fb.group({
    given_name: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.given_name)]],
    family_name: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.family_name)]],
    username: [{ value: '', disabled: true }],
    country: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.country)]],
    state_province: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.state_province)]],
    city: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.city)]],
    address: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.address)]],
    postal_code: [
      '',
      [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.postal_code), Validators.pattern(PERSONAL_INFORMATION_FIELD_PATTERNS.postal_code)],
    ],
    phone_number: [
      '',
      [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.phone_number), Validators.pattern(PERSONAL_INFORMATION_FIELD_PATTERNS.phone_number)],
    ],
    t_shirt_size: [''],
    // Code-point cap (not Validators.maxLength, which counts UTF-16 units) to match the
    // auth-service 2000-rune limit; the native maxlength attribute is intentionally dropped.
    bio: ['', [maxCodePointsValidator(PROFILE_BIO_MAX_LENGTH)]],
    job_title: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.job_title)]],
    // Organization is selected from work-history orgs (a constrained list); the only remaining
    // guard mirrors the shared backend limit.
    organization: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.organization)]],
  });

  // The profile currently being edited (seeded on each open). A signal so the computeds that read it
  // (authEmail, organizationOptions) recompute when a new profile is opened.
  private readonly combinedProfile = signal<CombinedProfile | null>(null);

  // Form state signals
  public readonly saving = signal(false);
  public readonly hasChanges = signal(false);
  private readonly selectedCountrySignal = signal('');
  // Observe each control: touching another field need not change the group's touched state.
  protected readonly postalFormatError: Signal<boolean> = this.initFormatError('postal_code');
  protected readonly phoneFormatError: Signal<boolean> = this.initFormatError('phone_number');

  // Live code-point count of the bio, backing the "x / max" counter. Seeded in populateForm
  // (patchValue uses emitEvent:false) and hard-capped at bioMaxLength by the valueChanges sub.
  public readonly bioLength = signal(0);
  // Last within-cap bio value; the valueChanges sub reverts to it when an edit exceeds the cap.
  private lastValidBio = '';
  // Bio value seeded from the opened profile; a rejected over-cap edit that clips back to it must
  // not leave the control dirty (would enable Save on a no-op).
  private seededBio = '';

  // True while any drawer mutation is in flight (profile save, primary-email PUT, or avatar
  // upload). Every dismissal and save path gates on this so an in-flight change can't be
  // interrupted or left stale by a close/reopen — see onVisibleChange and the drawer template.
  public readonly busy = computed(() => this.saving() || this.savingPrimaryEmail() || this.avatarUploading());

  // Avatar signals
  private readonly avatarInput = viewChild<ElementRef<HTMLInputElement>>('avatarInput');
  public readonly avatarUploading = signal(false);
  // The avatar URL that failed to load, if any — mirrors ProfilePanelComponent's fallback pattern
  // so a broken/expired picture URL falls back to initials instead of a broken image icon.
  private readonly avatarErrorUrl = signal<string | null>(null);
  // Avatar image URL: read the shared signal (uploaded avatar > Auth0 OIDC picture claim) instead
  // of this drawer's own combinedProfile fetch — that GET is eventually consistent, so reopening
  // the drawer after an upload elsewhere must not fall back to its own possibly-stale copy
  // (LFXV2-2628, same fix as ProfileLayoutComponent.avatarUrl).
  public readonly avatarUrl = this.userService.effectiveAvatarUrl;
  public readonly avatarInitials = computed(() => {
    const profile = this.combinedProfile();
    if (!profile) return 'U';
    const cleanUsername = stripAuthPrefixOrNull(profile.user.username);
    return profile.user.first_name?.charAt(0).toUpperCase() || cleanUsername?.charAt(0).toUpperCase() || 'U';
  });
  public readonly showAvatarImage = computed(() => {
    const url = this.avatarUrl();
    return !!url && this.avatarErrorUrl() !== url;
  });
  public readonly avatarButtonLabel: Signal<string> = this.initAvatarButtonLabel();

  // Email signals
  public readonly emails = signal<UserEmail[]>([]);
  public readonly primaryEmail = signal('');
  public readonly loadingEmails = signal(true);
  public readonly selectedPrimaryEmail = signal('');
  public readonly savingPrimaryEmail = signal(false);
  public readonly verifiedEmails: Signal<UserEmail[]> = computed(() => this.emails().filter((e) => e.verified));
  public readonly hasManagedEmails: Signal<boolean> = computed(() => this.verifiedEmails().length > 0);
  public readonly authEmail = computed(() => this.combinedProfile()?.user.email ?? '');

  // Organization (work-history-derived) signals
  public readonly loadingWorkExperiences = signal(true);
  private readonly workExperiences = signal<WorkExperienceEntry[]>([]);
  public readonly organizationOptions: Signal<{ label: string; value: string }[]> = this.initOrganizationOptions();
  public readonly hasOrganizationOptions: Signal<boolean> = computed(() => this.organizationOptions().length > 0);

  // Country/state/t-shirt options
  public readonly countryOptions = COUNTRIES.map((country: { label: string; value: string }) => ({
    label: country.label,
    value: country.label,
  }));

  public readonly stateOptions = US_STATES.map((state) => ({
    label: state.label,
    value: state.label,
  }));

  public readonly tshirtSizeOptions = TSHIRT_SIZES.map((size) => ({
    label: size.label,
    value: size.value,
  }));

  public readonly isUSA = computed(() => this.selectedCountrySignal() === 'United States');

  public constructor() {
    // Fires once per drawer open, with the profile to edit.
    const open$ = toObservable(this.drawer.context).pipe(filter((context): context is CombinedProfile => context !== null));

    // Seed the form synchronously on each open.
    open$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((context) => this.seedForm(context));

    // Reload emails on each open. switchMap cancels a prior open's in-flight request, so a slow
    // earlier response can't overwrite a later one; the state reset also prevents stale rows from
    // lingering when a reload fails.
    open$
      .pipe(
        switchMap(() => {
          this.loadingEmails.set(true);
          this.emails.set([]);
          this.primaryEmail.set('');
          this.selectedPrimaryEmail.set('');
          return this.userService.getUserEmails().pipe(
            catchError(() => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load email addresses.' });
              return of(null);
            }),
            finalize(() => this.loadingEmails.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((data) => {
        if (!data) {
          return;
        }
        const primary: UserEmail = { email: data.primary_email, verified: true };
        const alternates = data.alternate_emails.filter((e) => e.email !== data.primary_email);
        this.emails.set([primary, ...alternates]);
        this.primaryEmail.set(data.primary_email);
        this.selectedPrimaryEmail.set(data.primary_email);
      });

    // Reload work-history on each open; switchMap likewise cancels a prior in-flight request.
    // getWorkExperiences() already catches its own errors (returns []) and surfaces its own toast.
    open$
      .pipe(
        switchMap(() => {
          this.loadingWorkExperiences.set(true);
          return this.userService.getWorkExperiences().pipe(finalize(() => this.loadingWorkExperiences.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((experiences) => {
        this.workExperiences.set(experiences);
        this.syncOrganizationControl();
      });

    this.profileForm
      .get('country')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((country: string) => {
        this.selectedCountrySignal.set(country || '');
        if (country !== 'United States') {
          this.profileForm.get('state_province')?.setValue('');
        }
      });

    this.profileForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.hasChanges.set(this.profileForm.dirty);
    });

    // Hard-cap the bio by code point (not UTF-16 units) to match the rune limit; when over, clip only
    // the changed region vs the last valid value (emitEvent:false) so insertions drop excess, not trailing text.
    this.profileForm
      .get('bio')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((bio: string) => {
        const value = bio ?? '';
        if (codePointLength(value) > this.bioMaxLength) {
          const bioControl = this.profileForm.get('bio');
          const capped = capCodePointEdit(this.lastValidBio, value, this.bioMaxLength);
          bioControl?.setValue(capped, { emitEvent: false });
          this.lastValidBio = capped;
          this.bioLength.set(codePointLength(capped));
          // A fully-rejected over-cap edit leaves the bio at the seeded value; clear the dirty flag
          // Angular set on the keystroke so Save doesn't enable on a no-op (native maxlength parity).
          if (capped === this.seededBio) {
            bioControl?.markAsPristine();
          }
          return;
        }
        this.lastValidBio = value;
        this.bioLength.set(codePointLength(value));
      });

    // Disable the whole form for read-only viewing while impersonating, and re-enable it once
    // impersonation stops. form.enable() re-enables every child control, so username's always-
    // disabled state must be reapplied after re-enabling, in this same subscription, rather than a
    // separate one that could race. The organization control checks impersonating() itself (see
    // syncOrganizationControl), since it's also re-synced independently on every drawer open.
    toObservable(this.impersonating)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((impersonating) => {
        if (impersonating) {
          this.profileForm.disable({ emitEvent: false });
        } else {
          this.profileForm.enable({ emitEvent: false });
          this.profileForm.get('username')?.disable({ emitEvent: false });
          this.syncOrganizationControl();
        }
      });
  }

  public onVisibleChange(visible: boolean): void {
    // Don't let a dismissal (close icon, backdrop, Esc) close the drawer while any mutation
    // (profile save or primary-email PUT) is in flight.
    if (!visible && !this.busy()) {
      this.drawer.close();
    }
  }

  public onCancel(): void {
    this.drawer.close();
  }

  public onSubmit(): void {
    // Backstop only — the form is already disabled during impersonation (see the constructor
    // subscription above), so this path shouldn't be reachable via the UI.
    if (this.impersonating()) {
      return;
    }

    if (this.profileForm.invalid) {
      markFormControlsAsTouched(this.profileForm);
      return;
    }

    this.saving.set(true);
    const userMetadata = this.buildUserMetadataPayload(this.profileForm.value);

    const updateData: ProfileUpdateRequest = {
      user_metadata: userMetadata as UserMetadata,
    };

    this.userService
      .updateUserProfile(updateData)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false))
      )
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: 'Profile updated successfully!',
          });
          // Hand the saved metadata to the host so it can update its cached profile optimistically.
          // The profile GET is eventually consistent, so an immediate refetch can read stale data.
          this.saved.emit(userMetadata);
          this.drawer.close();
        },
        error: (error: HttpErrorResponse) => {
          // Flow C: Management token required — save form state and redirect to authorize.
          if (error.status === 403 && error.error?.error === 'management_token_required') {
            // Guard the browser-only APIs for SSR safety. This handler only runs on a user-initiated
            // save (browser), but the guard keeps the reference SSR-safe per .claude/rules/ssr-safety.md.
            if (isPlatformBrowser(this.platformId)) {
              // Persist the mapped payload (not the raw form) so the submit-time clear-to-empty decision
              // survives the redirect; the host replays it verbatim (stringify drops undefined keys).
              sessionStorage.setItem(PENDING_PROFILE_SAVE_KEY, JSON.stringify({ savedAt: Date.now(), userMetadata }));
              window.location.href = error.error.authorize_url;
            }
            return;
          }

          // Backstop only — the impersonating() guard above and the disabled form should already
          // prevent this request from firing.
          if (this.toastIfImpersonationReadOnly(error)) {
            return;
          }

          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Failed to save profile. Please try again.',
          });
        },
      });
  }

  public onPrimaryEmailChange(email: string): void {
    // Backstop only — the radio inputs are already disabled during impersonation (see the template),
    // so this path shouldn't be reachable via the UI.
    if (this.impersonating()) {
      return;
    }

    const previous = this.selectedPrimaryEmail();
    this.selectedPrimaryEmail.set(email);
    this.savingPrimaryEmail.set(true);

    this.userService
      .setPrimaryEmail(email)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingPrimaryEmail.set(false))
      )
      .subscribe({
        next: () => {
          this.primaryEmail.set(email);
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: 'Primary email updated successfully!',
          });
        },
        error: (error: HttpErrorResponse) => {
          this.selectedPrimaryEmail.set(previous);

          // Flow C: Management token required — redirect to authorize. The change isn't replayed on return:
          // the user confirms it with Make Primary in Settings, as Remove photo is confirmed by selecting it again.
          const authorizeUrl = error.error?.authorize_url;
          if (error.status === 403 && error.error?.error === 'management_token_required' && typeof authorizeUrl === 'string' && authorizeUrl) {
            if (isPlatformBrowser(this.platformId)) {
              const pendingEdits = this.pendingEditsForAuthorization('select your primary email again');
              if (!pendingEdits) {
                return;
              }
              // Stash a primaryEmailPending marker (plus any unsaved text-field edits, mapped the same way
              // onSubmit does) so ProfileAuthReturnService.replayPendingProfileSave can tell the user to
              // finish with Make Primary once we're back — a toast added here would be wiped by the
              // synchronous window.location.href below before it ever renders.
              sessionStorage.setItem(
                PENDING_PROFILE_SAVE_KEY,
                JSON.stringify({ savedAt: Date.now(), primaryEmailPending: true, ...pendingEdits } satisfies PendingProfileSave)
              );
              window.location.href = authorizeUrl;
            }
            return;
          }

          if (this.toastIfImpersonationReadOnly(error)) {
            return;
          }
          // Surfaces the server's reason, e.g. a change blocked because the invite email couldn't be pinned.
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: extractErrorMessage(error, 'Failed to update primary email. Please try again.'),
          });
        },
      });
  }

  /** Open the OS file picker via the hidden input — keeps the trigger a real, keyboard-operable `<button>`. */
  public triggerAvatarUpload(): void {
    this.avatarInput()?.nativeElement.click();
  }

  /**
   * Validate and upload a newly-selected profile picture. On success, updates the locally-cached
   * profile (so the drawer's own preview reflects the change if reopened) and emits `saved` so the
   * host layout refreshes the avatar shown elsewhere in the Me lens.
   */
  public onAvatarFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Clear the input so re-selecting the same file (e.g. after a rejected upload) still fires change.
    input.value = '';
    if (!file) {
      return;
    }

    // Backstop only — the upload trigger and hidden input are already disabled during
    // impersonation (see the template), so this path shouldn't be reachable via the UI.
    if (this.impersonating()) {
      return;
    }

    if (!(ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Please choose a PNG, JPEG, or WEBP image.' });
      return;
    }

    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Image must be 2MB or smaller.' });
      return;
    }

    this.avatarUploading.set(true);
    // No takeUntilDestroyed here — reviewed exception, not an oversight. Added in 6d9ec40e after
    // it caused in-flight uploads to abort on drawer/route destroy; the upload itself (not just
    // its data) is the user-visible operation, so unsubscribing early would silently drop it.
    // uploadProfilePicture() already applies take(1), so no-bare-subscribe is still satisfied
    // without the leak risk. Do not reinstate takeUntilDestroyed on this subscribe.
    this.userService
      .uploadProfilePicture(file)
      .pipe(finalize(() => this.avatarUploading.set(false)))
      .subscribe({
        next: (response) => {
          if (!response.public_url) {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to upload profile picture. Please try again.' });
            return;
          }

          const url = response.public_url;
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Profile picture updated!' });
          // A null profile means metadata never loaded — merging would fabricate a non-null profile
          // and flip metadataLoaded true, letting a later save wipe unloaded fields. Skip the local
          // preview in that case; the host's own optimistic update (from `saved` below) still refreshes
          // the avatar shown elsewhere in the Me lens.
          this.combinedProfile.update((profile) => (profile?.profile == null ? profile : { ...profile, profile: { ...profile.profile, picture: url } }));
          this.saved.emit({ picture: url });
        },
        error: (error: HttpErrorResponse) => {
          // Flow C: Management token required — redirect to authorize. Unlike onSubmit, the selected
          // File can't be persisted across the full-page redirect (sessionStorage can't hold a File),
          // so the user re-selects and re-uploads after authorizing rather than an auto-resumed upload.
          if (error.status === 403 && error.error?.error === 'management_token_required') {
            if (isPlatformBrowser(this.platformId)) {
              const pendingEdits = this.pendingEditsForAuthorization('upload your image again');
              if (!pendingEdits) {
                return;
              }
              // Stash an avatarPending marker (plus any unsaved text-field edits, mapped the same way
              // onSubmit does) so ProfileAuthReturnService.replayPendingProfileSave can tell the user to
              // re-select their image once we're back — a toast added here would be wiped by the
              // synchronous window.location.href below before it ever renders. Stashing the mapped
              // payload rather than the raw form keeps clear-to-empty edits intact on replay.
              sessionStorage.setItem(
                PENDING_PROFILE_SAVE_KEY,
                JSON.stringify({ savedAt: Date.now(), avatarPending: true, ...pendingEdits } satisfies PendingProfileSave)
              );
              window.location.href = error.error.authorize_url;
            }
            return;
          }

          // Backstop only — the impersonating() guard above and the disabled upload trigger
          // should already prevent this request from firing.
          if (this.toastIfImpersonationReadOnly(error)) {
            return;
          }

          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to upload profile picture. Please try again.' });
        },
      });
  }

  /** Handle a failed avatar image load: fall back to initials until the URL changes. */
  public onAvatarError(): void {
    this.avatarErrorUrl.set(this.avatarUrl());
  }

  // Private methods

  /** Toast + return true when the response is the server's impersonation read-only rejection. */
  private toastIfImpersonationReadOnly(error: HttpErrorResponse): boolean {
    if (error.status !== 403 || error.error?.code !== 'IMPERSONATION_READ_ONLY') {
      return false;
    }
    this.messageService.add({
      severity: 'error',
      summary: 'Error',
      detail: 'Profile editing is unavailable while impersonating another user.',
    });
    return true;
  }

  /**
   * The unsaved text-field edits a Flow C stash carries across the authorization redirect, or null when
   * the caller must not redirect. A dirty form that fails the drawer's validators isn't stashed: onSubmit
   * would refuse it, and the return replays the stash without validating it. Instead the fields are marked
   * touched and the user is told to correct them and then retry the action (`retry`), keeping the edits.
   */
  private pendingEditsForAuthorization(retry: string): Pick<PendingProfileSave, 'userMetadata'> | null {
    if (!this.profileForm.dirty) {
      return {};
    }
    if (this.profileForm.invalid) {
      markFormControlsAsTouched(this.profileForm);
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: `Some of your unsaved changes are invalid. Correct the highlighted fields, then ${retry}.`,
      });
      return null;
    }
    return { userMetadata: this.buildUserMetadataPayload(this.profileForm.value) };
  }

  // Shared by onSubmit and the Flow C stashes (via pendingEditsForAuthorization), so all apply the same
  // clear-to-empty rules — stashing the raw form value instead would silently drop intentional
  // clears on replay, since the legacy mapper doesn't know about metadataLoaded/freeText.
  private buildUserMetadataPayload(formValue: Partial<UserMetadata>): Partial<UserMetadata> {
    // Clear-to-empty only applies when the profile metadata loaded — on a failed load (profile ===
    // null) the controls seed empty, so we omit empties rather than wipe unloaded fields with ''.
    const metadataLoaded = this.combinedProfile()?.profile != null;
    const freeText = (value: string | null | undefined): string | undefined => (metadataLoaded ? (value ?? '') : value || undefined);

    // organization_domain is resolved server-side from the organization name, so we only send the
    // organization. Name/selects keep `|| undefined` (empty = unchanged, not clearable per product).
    return {
      given_name: formValue.given_name || undefined,
      family_name: formValue.family_name || undefined,
      job_title: freeText(formValue.job_title),
      organization: formValue.organization || undefined,
      country: formValue.country || undefined,
      state_province: formValue.state_province || undefined,
      city: freeText(formValue.city),
      address: freeText(formValue.address),
      postal_code: freeText(formValue.postal_code),
      phone_number: freeText(formValue.phone_number),
      t_shirt_size: formValue.t_shirt_size || undefined,
      bio: freeText(formValue.bio),
    };
  }

  /** Seed the form from the opened profile and reset its pristine/saving state. */
  private seedForm(profile: CombinedProfile): void {
    this.combinedProfile.set(profile);
    // Clear the prior session's work history so a reopen doesn't surface stale organization options
    // (or enable the control) until the fresh GET lands — mirrors the email reset in the reload pipe.
    this.workExperiences.set([]);
    this.populateForm(profile);
    this.profileForm.markAsPristine();
    this.profileForm.markAsUntouched();
    this.hasChanges.set(false);
    this.saving.set(false);
    this.avatarUploading.set(false);
    this.avatarErrorUrl.set(null);
  }

  private populateForm(profile: CombinedProfile): void {
    const countryValue = profile.profile?.country || '';

    // emitEvent: false — the country control's valueChanges handler (which clears state_province for
    // non-US countries) is already wired, so a plain patch would wipe a just-seeded state value.
    this.profileForm.patchValue(
      {
        given_name: profile.user.first_name || '',
        family_name: profile.user.last_name || '',
        username: stripAuthPrefixOrNull(profile.user.username) ?? '',
        country: countryValue,
        state_province: profile.profile?.state_province || '',
        city: profile.profile?.city || '',
        address: profile.profile?.address || '',
        postal_code: profile.profile?.postal_code || '',
        phone_number: profile.profile?.phone_number || '',
        t_shirt_size: normalizeTShirtSize(profile.profile?.t_shirt_size),
        bio: profile.profile?.bio || '',
        job_title: profile.profile?.job_title || '',
        // Trim so the form value matches the trimmed option values — otherwise a legacy saved
        // org with stray whitespace would fail to match any option and render an empty selection.
        organization: (profile.profile?.organization || '').trim(),
      },
      { emitEvent: false }
    );

    this.selectedCountrySignal.set(countryValue);
    // patchValue above runs with emitEvent:false, so the bio valueChanges sub won't fire — seed the
    // counter and last-valid baseline from the opened profile so a reopened drawer is consistent.
    this.seededBio = profile.profile?.bio || '';
    this.lastValidBio = this.seededBio;
    this.bioLength.set(codePointLength(this.lastValidBio));
    this.syncOrganizationControl();
  }

  /**
   * Once work-history options are known, align the organization control to them:
   * - if there are options, enable the control (unless impersonating) and reconcile the saved
   *   value's casing to the matching option (the saved value may differ only in case, which would
   *   otherwise leave the select with no matching option and render blank) — this reconciliation
   *   runs even while impersonating, so the read-only select still shows the target user's
   *   organization instead of rendering blank;
   * - if there are none, disable the control via the reactive form (rather than a [disabled]
   *   attribute, which warns when combined with formControlName).
   * Also re-checks impersonating() itself: this runs on every drawer open (populateForm, the
   * work-experiences response) independently of the impersonation subscription below, so without
   * this guard a mid-impersonation open would re-enable the control the moment options load.
   */
  private syncOrganizationControl(): void {
    const control = this.profileForm.get('organization');
    if (!control) {
      return;
    }

    if (!this.hasOrganizationOptions()) {
      control.disable({ emitEvent: false });
      return;
    }

    if (this.impersonating()) {
      control.disable({ emitEvent: false });
    } else {
      control.enable({ emitEvent: false });
    }

    const current = control.value;
    if (current) {
      const match = this.organizationOptions().find((option) => option.value.toLowerCase() === current.toLowerCase());
      if (match && match.value !== current) {
        control.setValue(match.value, { emitEvent: false });
      }
    }
  }

  private initFormatError(field: 'postal_code' | 'phone_number'): Signal<boolean> {
    const control = this.profileForm.controls[field];
    const events = toSignal(control.events);
    return computed(() => {
      events();
      return control.touched && control.hasError('pattern');
    });
  }

  // Avoids a nested ternary in the template for the avatar-upload button's aria-label.
  private initAvatarButtonLabel(): Signal<string> {
    return computed(() => {
      if (this.avatarUploading()) return 'Uploading photo';
      if (this.impersonating()) return 'Unavailable while impersonating another user';
      return 'Change photo';
    });
  }

  private initOrganizationOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() => {
      const seen = new Set<string>();
      const options: { label: string; value: string }[] = [];

      for (const entry of this.workExperiences()) {
        const name = entry.organization?.trim();
        if (!name) {
          continue;
        }
        const key = name.toLowerCase();
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        options.push({ label: name, value: name });
      }

      // Keep the currently-saved organization selectable even if it's no longer backed by a
      // work-history entry (e.g. the entry was deleted). value matches the form control value
      // (patched from the saved metadata) so it stays selected.
      const savedOrg = (this.combinedProfile()?.profile?.organization ?? '').trim();
      if (savedOrg && !seen.has(savedOrg.toLowerCase())) {
        options.unshift({ label: savedOrg, value: savedOrg });
      }

      return options;
    });
  }
}
