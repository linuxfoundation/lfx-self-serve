// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PENDING_PROFILE_SAVE_KEY, PERSONAL_INFORMATION_COPY, PROFILE_BIO_MAX_LENGTH } from '@lfx-one/shared/constants';
import { CombinedProfile, WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { AccountProfileService } from '@services/account-profile.service';
import { AccountUnsavedChangesService } from '@services/account-unsaved-changes.service';
import { ProfileSaveSyncService } from '@services/profile-save-sync.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AccountPersonalInformationComponent } from './account-personal-information.component';

const PROFILE = {
  user: { first_name: 'Ada', last_name: 'Lovelace', username: 'auth0|ada', email: 'ada@example.com' },
  profile: {
    bio: 'Hello',
    organization: 'acme motors ',
    job_title: 'Engineer',
    country: 'United Kingdom',
    city: 'London',
    t_shirt_size: 'Straight-Cut Medium',
  },
} as unknown as CombinedProfile;

const EXPERIENCES = [{ organization: 'Acme Motors' }, { organization: 'ACME MOTORS' }, { organization: 'Vendor Corp' }] as WorkExperienceEntry[];

/** State-only: no template, so these tests cost no render. */
@Component({ selector: 'lfx-test-personal-information', template: '' })
class StatePageComponent extends AccountPersonalInformationComponent {}

describe('AccountPersonalInformationComponent', () => {
  let impersonating: ReturnType<typeof signal<boolean>>;
  let userService: Record<string, ReturnType<typeof vi.fn> | ReturnType<typeof signal>>;
  let register: ReturnType<typeof vi.fn>;
  let leaveForAuthorization: ReturnType<typeof vi.fn>;
  let show: ReturnType<typeof vi.fn>;
  let apply: ReturnType<typeof vi.fn>;

  const forbidden = (body: Record<string, string>) => throwError(() => new HttpErrorResponse({ status: 403, error: body }));

  function configure(overrides: Record<string, () => Observable<unknown>> = {}): void {
    impersonating = signal(false);
    register = vi.fn();
    leaveForAuthorization = vi.fn();
    show = vi.fn();
    apply = vi.fn();
    userService = {
      impersonating,
      effectiveAvatarUrl: signal(''),
      getCurrentUserProfile: vi.fn(overrides['getCurrentUserProfile'] ?? (() => of(PROFILE))),
      getWorkExperiences: vi.fn(overrides['getWorkExperiences'] ?? (() => of(EXPERIENCES))),
      updateUserProfile: vi.fn(overrides['updateUserProfile'] ?? (() => of({}))),
      uploadProfilePicture: vi.fn(overrides['uploadProfilePicture'] ?? (() => of({ public_url: 'https://cdn.example/a.png' }))),
      deleteProfilePicture: vi.fn(overrides['deleteProfilePicture'] ?? (() => of(undefined))),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        AccountProfileService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: UserService, useValue: userService },
        { provide: ProfileSaveSyncService, useValue: { apply } },
        { provide: AccountUnsavedChangesService, useValue: { register, leaveForAuthorization } },
        { provide: UiToastService, useValue: { show } },
      ],
    });
  }

  async function createState(overrides: Record<string, () => Observable<unknown>> = {}) {
    configure(overrides);
    const fixture = TestBed.createComponent(StatePageComponent);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  afterEach(() => sessionStorage.clear());

  describe('state', () => {
    it('seeds the fields, username and bio count from the profile', async () => {
      const page = await createState();

      expect(page.form.getRawValue()).toEqual(
        expect.objectContaining({ given_name: 'Ada', job_title: 'Engineer', city: 'London', state_province: '', t_shirt_size: 'Straight-Cut Medium' })
      );
      expect(page.username()).toBe('ada');
      expect(page.bioLength()).toBe(5);
      expect(page.dirty()).toBe(false);
      expect(register).toHaveBeenCalledWith(expect.objectContaining({ dirty: page.dirty, saving: page.saving }), expect.anything());
    });

    it('offers each work-history company once, and matches the saved company to its option', async () => {
      const page = await createState();

      expect(page.companyOptions()).toEqual(['Acme Motors', 'Vendor Corp']);
      expect(page.form.controls.organization.value).toBe('Acme Motors');
      expect(page.form.controls.organization.enabled).toBe(true);
    });

    it('disables the company field when the work history has none', async () => {
      const page = await createState({ getWorkExperiences: () => of([]), getCurrentUserProfile: () => of({ ...PROFILE, profile: { city: 'London' } }) });

      expect(page.companyOptions()).toEqual([]);
      expect(page.form.controls.organization.disabled).toBe(true);
    });

    it('is dirty after an edit, and Revert puts it back', async () => {
      const page = await createState();
      page.form.controls.job_title.setValue('Maintainer');
      page.form.controls.job_title.markAsDirty();
      page.form.updateValueAndValidity();
      expect(page.dirty()).toBe(true);

      page.revert();

      expect(page.form.controls.job_title.value).toBe('Engineer');
      expect(page.dirty()).toBe(false);
    });

    it('caps the bio at the limit by code point', async () => {
      const page = await createState();
      page.form.controls.bio.setValue('😀'.repeat(PROFILE_BIO_MAX_LENGTH + 5));

      expect(page.bioLength()).toBe(PROFILE_BIO_MAX_LENGTH);
    });

    it('shows a length error under a field once it is touched', async () => {
      const page = await createState();
      page.form.controls.city.setValue('x'.repeat(51));
      expect(page['fieldErrors']().city).toBeUndefined();

      page.form.controls.city.markAsTouched();
      expect(page['fieldErrors']().city).toBe('Must be 50 characters or fewer');
    });

    it('shows the saved company in its option case while read-only', async () => {
      configure();
      impersonating.set(true);
      const fixture = TestBed.createComponent(StatePageComponent);
      await fixture.whenStable();

      expect(fixture.componentInstance.form.controls.organization.value).toBe('Acme Motors');
      expect(fixture.componentInstance.form.controls.organization.disabled).toBe(true);
    });

    it('is read-only while impersonating', async () => {
      const page = await createState();
      impersonating.set(true);
      TestBed.tick();

      expect(page.form.disabled).toBe(true);
    });
  });

  describe('saving', () => {
    const editJobTitle = (page: AccountPersonalInformationComponent, value: string) => {
      page.form.controls.job_title.setValue(value);
      page.form.controls.job_title.markAsDirty();
      page.form.updateValueAndValidity();
    };

    it('saves the fields, clears a free-text field, and makes the saved values the baseline', async () => {
      const page = await createState();
      editJobTitle(page, '');
      page.save();

      expect(userService['updateUserProfile']).toHaveBeenCalledWith({
        user_metadata: expect.objectContaining({ job_title: '', given_name: 'Ada', city: 'London' }),
      });
      expect(apply).toHaveBeenCalledWith(expect.objectContaining({ job_title: '' }), PROFILE.user);
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: PERSONAL_INFORMATION_COPY.saved });
      expect(page.dirty()).toBe(false);
    });

    it('keeps the edit and goes to authorize when the save needs Flow C', async () => {
      const page = await createState({ updateUserProfile: () => forbidden({ error: 'management_token_required', authorize_url: '#authorize' }) });
      editJobTitle(page, 'Maintainer');
      page.save();

      const pending = JSON.parse(sessionStorage.getItem(PENDING_PROFILE_SAVE_KEY) ?? '{}');
      expect(pending.userMetadata).toEqual(expect.objectContaining({ job_title: 'Maintainer' }));
      expect(show).not.toHaveBeenCalled();
      expect(leaveForAuthorization).toHaveBeenCalledWith('#authorize');
    });

    it('locks the fields while a save is in flight', async () => {
      const pending = new Subject<unknown>();
      const page = await createState({ updateUserProfile: () => pending });
      editJobTitle(page, 'Maintainer');
      page.save();
      expect(page.form.disabled).toBe(true);

      pending.next({});
      pending.complete();
      expect(page.form.enabled).toBe(true);
      expect(page.form.controls.job_title.value).toBe('Maintainer');
    });

    it('keeps the fields locked when the companies land mid-save', async () => {
      const companies = new Subject<WorkExperienceEntry[]>();
      const pending = new Subject<unknown>();
      const page = await createState({ getWorkExperiences: () => companies, updateUserProfile: () => pending });
      editJobTitle(page, 'Maintainer');
      page.save();

      companies.next(EXPERIENCES);
      expect(page.form.controls.organization.disabled).toBe(true);

      pending.next({});
      pending.complete();
      expect(page.form.controls.organization.enabled).toBe(true);
    });

    it('takes a save replayed after Flow C into the fields the user has not touched', async () => {
      const page = await createState();
      page.form.controls.city.setValue('Paris');
      page.form.controls.city.markAsDirty();
      page.form.updateValueAndValidity();
      TestBed.inject(AccountProfileService).applySaved({ job_title: 'Maintainer' });
      TestBed.tick();

      expect(page.form.controls.job_title.value).toBe('Maintainer');
      expect(page.form.controls.city.value).toBe('Paris');
      expect(page.dirty()).toBe(true);
    });

    it('reverts to a save even when the profile has no record yet', async () => {
      const page = await createState({ getCurrentUserProfile: () => of({ ...PROFILE, profile: null }) });
      editJobTitle(page, 'Maintainer');
      page.save();
      TestBed.tick();
      page.form.controls.city.setValue('Paris');
      page.revert();

      expect(page.form.controls.job_title.value).toBe('Maintainer');
      expect(page.form.controls.city.value).toBe('');
    });

    it('says so when the fields fail to save', async () => {
      const page = await createState({ updateUserProfile: () => throwError(() => new HttpErrorResponse({ status: 500 })) });
      editJobTitle(page, 'Maintainer');
      page.save();

      expect(show).toHaveBeenCalledWith({ variant: 'error', message: 'Failed to save your personal information. Please try again.' });
      expect(page.dirty()).toBe(true);
    });

    it('does not save an invalid form', async () => {
      const page = await createState();
      editJobTitle(page, 'x'.repeat(101));
      page.save();

      expect(userService['updateUserProfile']).not.toHaveBeenCalled();
      expect(page.form.controls.job_title.touched).toBe(true);
    });
  });
  describe('photo', () => {
    const choose = (page: AccountPersonalInformationComponent, file: File) =>
      page['onAvatarFileSelected']({ target: { files: [file], value: '' } } as unknown as Event);
    const image = (type = 'image/png', size = 3) => new File(['x'.repeat(size)], 'me.png', { type });

    it('uploads a new photo at once and carries it to the rest of the app', async () => {
      const page = await createState();
      choose(page, image());

      expect(userService['uploadProfilePicture']).toHaveBeenCalled();
      expect(apply).toHaveBeenCalledWith({ picture: 'https://cdn.example/a.png' }, PROFILE.user);
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Profile picture updated' });
    });

    it('turns down a file of the wrong type or over 2MB', async () => {
      const page = await createState();
      choose(page, image('application/pdf'));
      choose(page, image('image/png', 2 * 1024 * 1024 + 1));

      expect(userService['uploadProfilePicture']).not.toHaveBeenCalled();
      expect(show).toHaveBeenCalledWith({ variant: 'error', message: 'Please choose a PNG, JPEG, or WEBP image.' });
      expect(show).toHaveBeenCalledWith({ variant: 'error', message: 'Image must be 2MB or smaller.' });
    });

    it('removes the photo at once, leaving the initials everywhere', async () => {
      const page = await createState();
      page['removeAvatar']();

      expect(userService['deleteProfilePicture']).toHaveBeenCalled();
      expect(apply).toHaveBeenCalledWith({ picture: '' }, PROFILE.user);
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Profile photo removed' });
    });

    it('keeps unsaved fields when removing the photo needs Flow C', async () => {
      const page = await createState({ deleteProfilePicture: () => forbidden({ error: 'management_token_required', authorize_url: '#authorize' }) });
      page.form.controls.city.setValue('Paris');
      page.form.controls.city.markAsDirty();
      page['removeAvatar']();

      const pending = JSON.parse(sessionStorage.getItem(PENDING_PROFILE_SAVE_KEY) ?? '{}');
      expect(pending.userMetadata).toEqual(expect.objectContaining({ city: 'Paris' }));
      expect(pending.avatarRemovalPending).toBe(true);
      expect(pending.avatarPending).toBeUndefined();
      expect(leaveForAuthorization).toHaveBeenCalledWith('#authorize');
    });

    it('keeps unsaved fields and asks for the photo again after Flow C', async () => {
      const page = await createState({ uploadProfilePicture: () => forbidden({ error: 'management_token_required', authorize_url: '#authorize' }) });
      page.form.controls.city.setValue('Paris');
      page.form.controls.city.markAsDirty();
      choose(page, image());

      const pending = JSON.parse(sessionStorage.getItem(PENDING_PROFILE_SAVE_KEY) ?? '{}');
      expect(pending.avatarPending).toBe(true);
      expect(pending.userMetadata).toEqual(expect.objectContaining({ city: 'Paris' }));
    });
  });
});

describe('AccountPersonalInformationComponent — render', () => {
  async function render(avatarUrl: string) {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        AccountProfileService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: UserService,
          useValue: {
            impersonating: signal(false),
            effectiveAvatarUrl: signal(avatarUrl),
            getCurrentUserProfile: () => of(PROFILE),
            getWorkExperiences: () => of(EXPERIENCES),
          },
        },
        { provide: ProfileSaveSyncService, useValue: { apply: vi.fn() } },
        { provide: AccountUnsavedChangesService, useValue: { register: vi.fn() } },
        { provide: UiToastService, useValue: { show: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AccountPersonalInformationComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('offers Remove photo only while a photo shows', async () => {
    const withPhoto = await render('https://cdn.example/a.png');
    expect(withPhoto.querySelector('[data-testid="account-personal-info-remove-photo"] button')?.getAttribute('aria-label')).toBe('Remove photo');

    TestBed.resetTestingModule();
    const initials = await render('');
    expect(initials.querySelector('[data-testid="account-personal-info-remove-photo"]')).toBeNull();
  });

  it('shows the three cards and the bio count, leaving the primary email to Email settings', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        AccountProfileService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: UserService,
          useValue: {
            impersonating: signal(false),
            effectiveAvatarUrl: signal(''),
            getCurrentUserProfile: () => of(PROFILE),
            getWorkExperiences: () => of(EXPERIENCES),
          },
        },
        { provide: ProfileSaveSyncService, useValue: { apply: vi.fn() } },
        { provide: AccountUnsavedChangesService, useValue: { register: vi.fn() } },
        { provide: UiToastService, useValue: { show: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AccountPersonalInformationComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const text = (testId: string) => host.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim();

    expect(text('account-personal-info-details-title')).toBe('Personal information');
    expect(host.querySelector('[data-testid="account-personal-info-email"]')).toBeNull();
    expect(text('account-personal-info-location-title')).toBe('Address and contact');
    expect(text('account-personal-info-tshirt-title')).toBe('T-shirt size');
    expect(text('account-personal-info-bio-count')).toBe(`5 / ${PROFILE_BIO_MAX_LENGTH}`);
  });
});
