// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AccountCardComponent } from '@components/account-card/account-card.component';
import {
  ALLOWED_AVATAR_MIME_TYPES,
  AVATAR_UPLOAD_COPY,
  COUNTRIES,
  normalizeTShirtSize,
  PENDING_PROFILE_SAVE_KEY,
  PERSONAL_INFORMATION_COPY,
  PERSONAL_INFORMATION_FIELD_LIMITS,
  PROFILE_BIO_MAX_LENGTH,
  TSHIRT_SIZES,
} from '@lfx-one/shared/constants';
import { CombinedProfile, PendingProfileSave, PersonalInformationLimitedField, UserMetadata, WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { capCodePointEdit, codePointLength, markFormControlsAsTouched } from '@lfx-one/shared/utils';
import { maxCodePointsValidator } from '@lfx-one/shared/validators';
import { AccountProfileService } from '@services/account-profile.service';
import { AccountUnsavedChangesService } from '@services/account-unsaved-changes.service';
import { UserService } from '@services/user.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { stripAuthPrefixOrNull } from '@shared/utils/strip-auth-prefix.util';
import { filter, finalize, take } from 'rxjs';

/**
 * Account & Settings › Personal information (#6072, behind the profile redesign flag). It holds the fields of the hub's Edit
 * profile drawer, which it replaces, and saves them through the header save bar. The primary email is managed on Email settings.
 * A new photo uploads at once, as it does today.
 */
@Component({
  selector: 'lfx-account-personal-information',
  imports: [
    ReactiveFormsModule,
    AccountCardComponent,
    UiAvatarComponent,
    UiButtonComponent,
    UiComboboxComponent,
    UiInputComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    UiTextareaComponent,
    UiTooltipDirective,
  ],
  templateUrl: './account-personal-information.component.html',
})
export class AccountPersonalInformationComponent {
  // Private injections
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly accountProfile = inject(AccountProfileService);
  private readonly unsavedChanges = inject(AccountUnsavedChangesService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly avatarInput = viewChild<ElementRef<HTMLInputElement>>('avatarInput');

  // Forms
  // Each limit mirrors the server's; the company is chosen from the work history.
  public readonly form = this.fb.nonNullable.group({
    given_name: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.given_name)]],
    family_name: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.family_name)]],
    // A code-point cap, not Validators.maxLength (UTF-16 units), to match the auth-service 2000-rune limit.
    bio: ['', [maxCodePointsValidator(PROFILE_BIO_MAX_LENGTH)]],
    organization: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.organization)]],
    job_title: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.job_title)]],
    country: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.country)]],
    state_province: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.state_province)]],
    city: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.city)]],
    postal_code: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.postal_code)]],
    address: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.address)]],
    phone_number: ['', [Validators.maxLength(PERSONAL_INFORMATION_FIELD_LIMITS.phone_number)]],
    t_shirt_size: [''],
  });

  // Simple WritableSignals
  public readonly saving = signal(false);
  public readonly bioLength = signal(0);
  public readonly loadingCompanies = signal(true);
  protected readonly companyQuery = signal('');
  protected readonly countryQuery = signal('');
  private readonly formDirty = signal(false);
  private readonly workExperiences = signal<WorkExperienceEntry[]>([]);
  // The last bio within the cap, and the bio the form was seeded with, for the cap in the constructor.
  private lastValidBio = '';
  private seededBio = '';

  protected readonly copy = PERSONAL_INFORMATION_COPY;
  protected readonly avatarCopy = AVATAR_UPLOAD_COPY;
  protected readonly bioMaxLength = PROFILE_BIO_MAX_LENGTH;
  protected readonly avatarAccept = ALLOWED_AVATAR_MIME_TYPES.join(',');
  protected readonly countryOptions: string[] = COUNTRIES.map((country) => country.label);
  protected readonly tshirtSizeOptions = TSHIRT_SIZES;

  // Complex computed signals
  public readonly impersonating = this.userService.impersonating;
  public readonly profile: Signal<CombinedProfile | null> = this.accountProfile.profile;
  public readonly profileFailed: Signal<boolean> = computed(() => this.accountProfile.failed() && !this.profile());
  public readonly profileLoading: Signal<boolean> = computed(() => !this.profile() && !this.accountProfile.failed());
  /** Unsaved edits anywhere on the page, for the header save bar and the leave guard. */
  public readonly dirty: Signal<boolean> = this.formDirty.asReadonly();
  public readonly username: Signal<string> = computed(() => stripAuthPrefixOrNull(this.profile()?.user.username) ?? '');
  // The shared avatar (an upload, else the sign-in picture), which a fresh upload updates at once; the avatar falls back to initials.
  public readonly avatarUrl = this.userService.effectiveAvatarUrl;
  public readonly avatarUploading = this.accountProfile.avatarUploading;
  public readonly avatarRemoving = this.accountProfile.avatarRemoving;
  public readonly avatarInitials: Signal<string> = this.initAvatarInitials();
  public readonly companyOptions: Signal<string[]> = this.initCompanyOptions();
  protected readonly companyPlaceholder: Signal<string> = computed(() =>
    this.loadingCompanies() || this.companyOptions().length > 0 ? 'Select your company' : 'No work experience added'
  );
  protected readonly companyEmptyText: Signal<string> = computed(() => `No companies match “${this.companyQuery()}”.`);
  protected readonly countryEmptyText: Signal<string> = computed(() => `No countries match “${this.countryQuery()}”.`);
  // Any value, status or touched change, so the field errors below follow the form.
  private readonly formEvents = toSignal(this.form.events);
  /** The error under each field once it is touched: every limited field has only a length limit. */
  protected readonly fieldErrors: Signal<Partial<Record<PersonalInformationLimitedField, string>>> = this.initFieldErrors();

  public constructor() {
    this.unsavedChanges.register({ dirty: this.dirty, saving: this.saving, save: () => this.save(), revert: () => this.revert() }, this.destroyRef);
    this.accountProfile.load();
    this.loadCompanies();

    // A profile that lands, or changes after a save, seeds the form. Mid-edit, only the untouched fields take it, so a save
    // replayed after Flow C still reaches them and the next save cannot send the older value back.
    toObservable(this.profile)
      .pipe(
        filter((profile): profile is CombinedProfile => profile !== null),
        takeUntilDestroyed()
      )
      .subscribe((profile) => {
        if (this.form.dirty) this.refreshUntouchedFields(profile);
        else this.seed(profile);
        this.syncEnabled();
      });

    // Editing acts on the real account, so the page is read-only while impersonating.
    toObservable(this.impersonating)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.syncEnabled());

    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.formDirty.set(this.form.dirty));

    // Caps the bio by code point; an over-cap edit keeps only what fits, clipped where the edit was made.
    this.form.controls.bio.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      const bio = value ?? '';
      if (codePointLength(bio) <= this.bioMaxLength) {
        this.lastValidBio = bio;
        this.bioLength.set(codePointLength(bio));
        return;
      }
      const capped = capCodePointEdit(this.lastValidBio, bio, this.bioMaxLength);
      this.form.controls.bio.setValue(capped, { emitEvent: false });
      this.lastValidBio = capped;
      this.bioLength.set(codePointLength(capped));
      // A fully rejected edit leaves the seeded bio, which is not a change.
      if (capped === this.seededBio) this.form.controls.bio.markAsPristine();
      this.formDirty.set(this.form.dirty);
    });
  }

  public save(): void {
    if (this.saving() || this.impersonating() || !this.dirty()) return;
    if (this.form.invalid) {
      markFormControlsAsTouched(this.form);
      return;
    }

    const metadata = this.buildUserMetadataPayload();

    this.saving.set(true);
    // Locked while saving, so nothing typed now is lost when the saved values become the baseline.
    this.form.disable({ emitEvent: false });
    this.userService
      .updateUserProfile({ user_metadata: metadata as UserMetadata })
      .pipe(
        take(1),
        finalize(() => {
          this.saving.set(false);
          this.syncEnabled();
        })
      )
      // Not tied to the page: a save that has started finishes even if the user leaves.
      .subscribe({
        next: () => {
          this.onProfileSaved(metadata);
          this.toast.show({ variant: 'dark', message: this.copy.saved });
        },
        error: (error: HttpErrorResponse) => this.onProfileError(error, metadata),
      });
  }

  public revert(): void {
    const profile = this.profile();
    if (profile) this.seed(profile);
  }

  /** Opens the file picker through the hidden input, so the trigger stays a real button. */
  protected triggerAvatarUpload(): void {
    this.avatarInput()?.nativeElement.click();
  }

  protected onAvatarFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared so choosing the same file again, after a rejected upload, still fires change.
    input.value = '';
    if (!file) return;
    // Flow C: a File can't survive the redirect, so the user picks it again once back; unsaved field edits go along.
    this.accountProfile.uploadAvatar(file, (authorizeUrl) => {
      const pending = this.form.dirty ? { userMetadata: this.buildUserMetadataPayload() } : {};
      this.leaveForAuthorization(authorizeUrl, { avatarPending: true, ...pending });
    });
  }

  // Flow C: unsaved field edits go along; once back, the user is asked to select Remove photo again.
  protected removeAvatar(): void {
    this.accountProfile.removeAvatar((authorizeUrl) => {
      const pending = this.form.dirty ? { userMetadata: this.buildUserMetadataPayload() } : {};
      this.leaveForAuthorization(authorizeUrl, { avatarRemovalPending: true, ...pending });
    });
  }

  protected retryProfile(): void {
    this.accountProfile.load();
  }

  // Private initializer functions
  private initFieldErrors(): Signal<Partial<Record<PersonalInformationLimitedField, string>>> {
    return computed(() => {
      this.formEvents();
      const errors: Partial<Record<PersonalInformationLimitedField, string>> = {};
      for (const [name, limit] of Object.entries(PERSONAL_INFORMATION_FIELD_LIMITS) as [PersonalInformationLimitedField, number][]) {
        const control = this.form.controls[name];
        if (control.invalid && control.touched) errors[name] = `Must be ${limit} characters or fewer`;
      }
      return errors;
    });
  }

  private initAvatarInitials(): Signal<string> {
    return computed(() => {
      const user = this.profile()?.user;
      return user?.first_name?.charAt(0).toUpperCase() || stripAuthPrefixOrNull(user?.username)?.charAt(0).toUpperCase() || 'U';
    });
  }

  // Companies from the work history, once each ignoring case, with the saved company first when no entry backs it any more.
  private initCompanyOptions(): Signal<string[]> {
    return computed(() => {
      const seen = new Set<string>();
      const options: string[] = [];
      for (const entry of this.workExperiences()) {
        const name = entry.organization?.trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        options.push(name);
      }
      const saved = (this.profile()?.profile?.organization ?? '').trim();
      if (saved && !seen.has(saved.toLowerCase())) options.unshift(saved);
      return options;
    });
  }

  // Private helper methods
  // getWorkExperiences shows its own error and returns no entries.
  private loadCompanies(): void {
    this.userService
      .getWorkExperiences()
      .pipe(
        finalize(() => this.loadingCompanies.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((entries) => {
        this.workExperiences.set(entries);
        this.syncCompanyControl();
      });
  }

  private seed(profile: CombinedProfile): void {
    const values = this.valuesFor(profile);
    this.form.reset(values, { emitEvent: false });
    this.seededBio = values.bio;
    this.lastValidBio = this.seededBio;
    this.bioLength.set(codePointLength(this.seededBio));
    this.formDirty.set(false);
    this.syncCompanyControl();
  }

  private refreshUntouchedFields(profile: CombinedProfile): void {
    const values = this.valuesFor(profile);
    for (const name of Object.keys(values) as (keyof typeof values)[]) {
      const control = this.form.controls[name];
      if (control.pristine) control.setValue(values[name], { emitEvent: false });
    }
    if (this.form.controls.bio.pristine) {
      this.seededBio = values.bio;
      this.lastValidBio = values.bio;
      this.bioLength.set(codePointLength(values.bio));
    }
    this.syncCompanyControl();
  }

  // Saves are laid over the profile even with no record yet, so after one the fields show, and Revert returns to, what was saved.
  private valuesFor(profile: CombinedProfile): ReturnType<typeof this.form.getRawValue> {
    const saved = this.accountProfile.savedFields();
    const details: Partial<UserMetadata> = { ...(profile.profile ?? {}), ...saved };
    return {
      given_name: saved.given_name ?? (profile.user.first_name || ''),
      family_name: saved.family_name ?? (profile.user.last_name || ''),
      bio: details.bio || '',
      // Trimmed to match the trimmed company options.
      organization: (details.organization || '').trim(),
      job_title: details.job_title || '',
      country: details.country || '',
      state_province: details.state_province || '',
      city: details.city || '',
      postal_code: details.postal_code || '',
      address: details.address || '',
      phone_number: details.phone_number || '',
      t_shirt_size: normalizeTShirtSize(details.t_shirt_size),
    };
  }

  // A save in flight keeps the fields locked until it ends, when finalize calls this again.
  private syncEnabled(): void {
    if (this.saving()) return;
    if (this.impersonating() || !this.profile()) {
      this.form.disable({ emitEvent: false });
      return;
    }
    this.form.enable({ emitEvent: false });
    this.syncCompanyControl();
  }

  // The company list comes only from the work history, so with no companies the field stays disabled. A saved company that
  // differs only in case is matched to its option, so it shows as chosen.
  private syncCompanyControl(): void {
    const control = this.form.controls.organization;
    // Matched even while read-only, so the company still shows when impersonating.
    const current = control.value;
    const match = current ? this.companyOptions().find((option) => option.toLowerCase() === current.toLowerCase()) : undefined;
    if (match && match !== current) control.setValue(match, { emitEvent: false });

    if (this.saving()) return;
    if (this.impersonating() || !this.profile() || this.companyOptions().length === 0) {
      control.disable({ emitEvent: false });
    } else {
      control.enable({ emitEvent: false });
    }
  }

  // After a save, the saved values become the form's baseline and reach the rest of the app.
  private onProfileSaved(metadata: Partial<UserMetadata>): void {
    this.form.markAsPristine();
    this.form.markAsUntouched();
    this.seededBio = this.form.controls.bio.value;
    this.formDirty.set(false);
    this.accountProfile.applySaved(metadata);
  }

  private onProfileError(error: HttpErrorResponse, metadata: Partial<UserMetadata>): void {
    if (this.redirectForAuthorization(error, { userMetadata: metadata })) return;
    if (this.toastIfImpersonationReadOnly(error)) return;
    this.toast.show({ variant: 'error', message: 'Failed to save your personal information. Please try again.' });
  }

  /**
   * Flow C: the change needs a management token. Unsaved fields are kept for the account shell to replay once the user is back,
   * then the browser goes to authorize. Returns false for any other error.
   */
  private redirectForAuthorization(error: HttpErrorResponse, pending: Omit<PendingProfileSave, 'savedAt'>): boolean {
    if (error.status !== 403 || error.error?.error !== 'management_token_required') return false;
    this.leaveForAuthorization(error.error.authorize_url, pending);
    return true;
  }

  // Keeps unsaved fields for the account shell to replay, then leaves.
  private leaveForAuthorization(authorizeUrl: string, pending: Omit<PendingProfileSave, 'savedAt'>): void {
    if (!isPlatformBrowser(this.platformId)) return;
    sessionStorage.setItem(PENDING_PROFILE_SAVE_KEY, JSON.stringify({ savedAt: Date.now(), ...pending } satisfies PendingProfileSave));
    this.unsavedChanges.leaveForAuthorization(authorizeUrl);
  }

  private toastIfImpersonationReadOnly(error: HttpErrorResponse): boolean {
    if (error.status !== 403 || error.error?.code !== 'IMPERSONATION_READ_ONLY') return false;
    this.toast.show({ variant: 'error', message: 'Profile editing is unavailable while impersonating another user.' });
    return true;
  }

  // Free-text fields may be cleared, but only once the stored profile has loaded: with no record, an empty field is left out
  // rather than wiping a value never shown. Names and choices are never cleared. The server derives the company domain.
  private buildUserMetadataPayload(): Partial<UserMetadata> {
    const value = this.form.getRawValue();
    const metadataLoaded = this.profile()?.profile != null;
    const freeText = (text: string): string | undefined => (metadataLoaded ? text : text || undefined);
    return {
      given_name: value.given_name || undefined,
      family_name: value.family_name || undefined,
      job_title: freeText(value.job_title),
      organization: value.organization || undefined,
      country: value.country || undefined,
      state_province: freeText(value.state_province),
      city: freeText(value.city),
      address: freeText(value.address),
      postal_code: freeText(value.postal_code),
      phone_number: freeText(value.phone_number),
      t_shirt_size: value.t_shirt_size || undefined,
      bio: freeText(value.bio),
    };
  }
}
