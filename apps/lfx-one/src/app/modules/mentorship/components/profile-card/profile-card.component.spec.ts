// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import {
  IDENTITY_ALREADY_CONNECTED_MESSAGE,
  IDENTITY_ALREADY_CONNECTED_STATUS,
  IDENTITY_ALREADY_CONNECTED_SUMMARY,
  IDENTITY_LINK_ERROR_MESSAGES,
  LFX_PROFILE_CARD_CONNECT_IMPERSONATING_LABEL,
  LFX_PROFILE_CARD_CONNECT_LABEL,
  LFX_PROFILE_CARD_EDIT_DISABLED_TOOLTIP,
  LFX_PROFILE_CARD_EMPTY,
  LFX_PROFILE_CARD_LINK_ALREADY_LINKED_DETAIL,
  LFX_PROFILE_CARD_LINK_ERROR_FALLBACK,
  LFX_PROFILE_CARD_LINK_INCOMPLETE_DETAIL,
  LFX_PROFILE_CARD_LINK_SUCCESS_DETAIL,
  LFX_PROFILE_CARD_MENTORSHIP_LINK_SYNC_FAILED_DETAIL,
  LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_DETAIL,
  LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_SUMMARY,
  PROFILE_AUTH_ERROR_MESSAGES,
} from '@lfx-one/shared/constants';
import { CombinedProfile, EmailManagementData, EnrichedIdentity } from '@lfx-one/shared/interfaces';
import { ProfileSavedFieldsService } from '@services/profile-saved-fields.service';
import { MentorshipService } from '@services/mentorship.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddAccountDialogComponent } from '../../../profile/components/add-account-dialog/add-account-dialog.component';
import { ProfileEditDrawerService } from '../../../profile/components/profile-edit-drawer/profile-edit-drawer.service';
import { ProfileCardComponent } from './profile-card.component';

describe('ProfileCardComponent', () => {
  const combined = {
    user: {
      id: 'u_1',
      email: 'ada@example.org',
      first_name: 'Ada',
      last_name: 'Lovelace',
      username: 'ada',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    profile: { city: 'London', country: 'United Kingdom', phone_number: '+44 20 7946 0000' },
  } as CombinedProfile;

  const emails: EmailManagementData = {
    primary_email: 'ada@example.org',
    alternate_emails: [{ email: 'ada@work.example', verified: true }],
  };

  const identities = [
    {
      id: 'i_1',
      platform: 'github',
      type: 'username',
      value: 'ada',
      verified: true,
      source: 'cdp',
      icon: '',
      createdAt: '',
      updatedAt: '',
      displayState: 'verified',
      inAuth0: true,
    },
  ] as EnrichedIdentity[];

  let fixture: ComponentFixture<ProfileCardComponent>;
  let toast: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let refreshUserIdentities: ReturnType<typeof vi.fn>;
  let drawerOpen: ReturnType<typeof vi.fn>;
  let syncLfxProfileFields: ReturnType<typeof vi.fn>;
  /** Stands in for the dialog's `onClose`, so a spec can close it with or without a result. */
  let dialogClose: Subject<unknown>;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (testId: string): string | null => element().querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const avatarImage = (): Element | null => element().querySelector('[data-testid="mentorship-profile-card-avatar"] img');

  const clickConnect = (platform: 'github' | 'linkedin'): void => {
    element().querySelector<HTMLButtonElement>(`[data-testid="mentorship-profile-card-${platform}-connect"] button`)?.click();
  };

  /**
   * Boots the card against whatever the three profile endpoints return for this spec.
   * `queryParams` stands in for what the identity-link callback returns the mentor with.
   * `sync` sets `syncMentorshipProfiles` and the copy's result before the first change detection,
   * since the callback is read in `ngOnInit`.
   */
  const render = (
    userService: Partial<Record<keyof UserService, unknown>>,
    queryParams: Record<string, string> = {},
    platformId: string = 'browser',
    sync: { enabled?: boolean; result?: () => Observable<void> } = {}
  ): void => {
    toast = vi.fn();
    refreshUserIdentities = vi.fn();
    drawerOpen = vi.fn();
    syncLfxProfileFields = vi.fn(sync.result ?? (() => of(undefined)));
    dialogClose = new Subject<unknown>();
    openDialog = vi.fn(() => ({ onClose: dialogClose.asObservable() }));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileCardComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: platformId },
        { provide: MessageService, useValue: { add: toast } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams } } },
        { provide: MentorshipService, useValue: { syncLfxProfileFields } },
        // Every spec's fetches run off `identitiesRefresh$`, and the card reads `impersonating`
        // and `uploadedAvatarUrl` while constructing, so those belong to the harness rather than
        // to each fixture; a spec still overrides any of them by passing the key itself.
        {
          provide: UserService,
          useValue: {
            identitiesRefresh$: new Subject<void>(),
            refreshUserIdentities,
            impersonating: signal(false),
            uploadedAvatarUrl: signal(null),
            ...userService,
          },
        },
      ],
    });
    TestBed.overrideProvider(DialogService, { useValue: { open: openDialog } });
    TestBed.overrideProvider(ProfileEditDrawerService, { useValue: { open: drawerOpen, close: vi.fn(), isOpen: signal(false), context: signal(null) } });

    fixture = TestBed.createComponent(ProfileCardComponent);
    if (sync.enabled) fixture.componentRef.setInput('syncMentorshipProfiles', true);
    fixture.detectChanges();
  };

  beforeEach(() => {
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () => of(identities),
      effectiveAvatarUrl: () => '',
    });
  });

  it('fetches nothing on the server and renders the loading skeleton (#6983)', () => {
    const getCurrentUserProfile = vi.fn(() => of(combined));
    const getUserEmails = vi.fn(() => of(emails));
    const getIdentities = vi.fn(() => of(identities));

    render({ getCurrentUserProfile, getUserEmails, getIdentities, effectiveAvatarUrl: () => '' }, {}, 'server');

    expect(getCurrentUserProfile).not.toHaveBeenCalled();
    expect(getUserEmails).not.toHaveBeenCalled();
    expect(getIdentities).not.toHaveBeenCalled();
    expect(element().querySelector('[data-testid="mentorship-profile-card-loading"]')).not.toBeNull();
  });

  it('shows the name and phone the profile holds', () => {
    expect(text('mentorship-profile-card-name')).toBe('Ada Lovelace');
    expect(text('mentorship-profile-card-phone')).toBe('+44 20 7946 0000');
  });

  it('renders the mailing address as street then locality', () => {
    const lines = [...element().querySelectorAll('[data-testid="mentorship-profile-card-address"] span')];

    expect(lines.map((line) => line.textContent?.trim())).toEqual(['London, United Kingdom']);
  });

  it('badges only the primary address, so the mentor knows which one programs will use', () => {
    const rows = [...element().querySelectorAll('[data-testid="mentorship-profile-card-emails"] > span')];

    expect(rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['ada@example.org Primary', 'ada@work.example']);
  });

  it('shows a connected account as plain text, and offers to connect the one that is missing', () => {
    // The card renders `identity.value` verbatim — CDP stores the handle already, so no
    // reformatting or host-qualification happens here.
    expect(text('mentorship-profile-card-github')).toBe('ada');
    expect(element().querySelector('[data-testid="mentorship-profile-card-github"] a')).toBeNull();
    // A placeholder here would be a dead end: connecting LinkedIn is something the mentor can do.
    expect(text('mentorship-profile-card-linkedin')).toBe(LFX_PROFILE_CARD_CONNECT_LABEL);
    expect(element().querySelector('[data-testid="mentorship-profile-card-github-connect"]')).toBeNull();
  });

  it('hides identities that CDP surfaces without an Auth0 confirmation, rather than presenting a guess as linked', () => {
    // CDP also lists accounts it merely suspects belong to this person. Presenting them
    // to a program admin as though they were verified would be misleading — Connect stays
    // available so the mentor can claim the row properly.
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () =>
        of([
          {
            id: 'i_2',
            platform: 'github',
            type: 'username',
            value: 'ada-guess',
            verified: false,
            source: 'cdp',
            icon: '',
            createdAt: '',
            updatedAt: '',
            displayState: 'unverified',
            inAuth0: false,
          },
        ] as EnrichedIdentity[]),
      effectiveAvatarUrl: () => '',
    });

    expect(text('mentorship-profile-card-github')).toBe(LFX_PROFILE_CARD_CONNECT_LABEL);
    expect(element().querySelector('[data-testid="mentorship-profile-card-github-connect"]')).not.toBeNull();
  });

  it('opens the Add-identity dialog in place, so the mentor keeps the form behind it', () => {
    clickConnect('linkedin');

    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(openDialog.mock.calls[0][0]).toBe(AddAccountDialogComponent);
    // Tells the dialog GitHub is already linked in this fixture, and LinkedIn is not.
    // Email is omitted: its Flow C redirect is fixed to `/profile/emails`.
    expect(openDialog.mock.calls[0][1]).toMatchObject({
      header: 'Add identity',
      data: { existingProviders: ['github'], allowedProviders: ['linkedin'] },
    });
  });

  it('names the platform for a screen reader, since "Connect" alone says nothing', () => {
    const connect = element().querySelector('[data-testid="mentorship-profile-card-linkedin-connect"] button');

    expect(connect?.getAttribute('aria-label')).toBe('Connect your LinkedIn account');
  });

  /**
   * The connect route sits behind `blockDuringImpersonation` inside the `/api` error-handler
   * mount and the dialog reaches it by navigating the whole page, so a click here would replace
   * the registration form with the error JSON. The account could only attach to the impersonator
   * anyway, while the card is showing the impersonated user.
   */
  describe('while impersonating another user', () => {
    beforeEach(() => {
      render({
        getCurrentUserProfile: () => of(combined),
        getUserEmails: () => of(emails),
        getIdentities: () => of([]),
        effectiveAvatarUrl: () => '',
        impersonating: signal(true),
      });
    });

    it('disables Connect and says why, rather than leading the admin to a JSON error page', () => {
      const github = element().querySelector('[data-testid="mentorship-profile-card-github-connect"] button');
      const linkedin = element().querySelector('[data-testid="mentorship-profile-card-linkedin-connect"] button');

      expect(github?.hasAttribute('disabled')).toBe(true);
      expect(linkedin?.hasAttribute('disabled')).toBe(true);
      expect(github?.getAttribute('aria-label')).toBe(`GitHub — ${LFX_PROFILE_CARD_CONNECT_IMPERSONATING_LABEL}`);
      expect(linkedin?.getAttribute('aria-label')).toBe(`LinkedIn — ${LFX_PROFILE_CARD_CONNECT_IMPERSONATING_LABEL}`);
    });

    it('refuses to open the dialog even when called programmatically', () => {
      // A click never reaches `onConnect` on a disabled button — jsdom and the wrapper both
      // swallow it — so the programmatic path is the thing the in-method guard actually covers.
      (fixture.componentInstance as unknown as { onConnect: () => void }).onConnect();

      expect(openDialog).not.toHaveBeenCalled();
    });
  });

  it('re-reads the profile once an identity is linked, rather than leaving a stale row', () => {
    clickConnect('linkedin');

    dialogClose.next({ provider: 'linkedin' });

    expect(refreshUserIdentities).toHaveBeenCalledTimes(1);
  });

  it('leaves the card alone when the mentor dismisses the dialog without linking anything', () => {
    clickConnect('linkedin');

    dialogClose.next(null);

    expect(refreshUserIdentities).not.toHaveBeenCalled();
  });

  it('does not refresh after the card is destroyed with the dialog still open', () => {
    clickConnect('linkedin');
    fixture.destroy();

    dialogClose.next({ provider: 'linkedin' });

    expect(refreshUserIdentities).not.toHaveBeenCalled();
  });

  it('shows the profile picture when there is one', () => {
    render({
      getCurrentUserProfile: () => of({ ...combined, profile: { picture: 'https://cdn.example.org/ada.png' } } as CombinedProfile),
      getUserEmails: () => of(emails),
      getIdentities: () => of([]),
      effectiveAvatarUrl: () => '',
    });

    expect(avatarImage()?.getAttribute('src')).toBe('https://cdn.example.org/ada.png');
  });

  it('uses the session avatar when the profile itself holds no picture', () => {
    // Otherwise this card shows a letter for someone whose photo comes from the OIDC
    // claim, while the sidebar two panels away shows the photo.
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () => of([]),
      effectiveAvatarUrl: () => 'https://sso.example.org/ada.png',
    });

    expect(avatarImage()?.getAttribute('src')).toBe('https://sso.example.org/ada.png');
  });

  it('falls back to the first letter of the name when neither the profile nor the session has a picture', () => {
    expect(avatarImage()).toBeNull();
    expect(text('mentorship-profile-card-avatar')).toBe('A');
  });

  it('falls back to the letter when the picture fails to load', () => {
    render({
      getCurrentUserProfile: () => of({ ...combined, profile: { picture: 'https://cdn.example.org/gone.png' } } as CombinedProfile),
      getUserEmails: () => of(emails),
      getIdentities: () => of([]),
      effectiveAvatarUrl: () => '',
    });

    avatarImage()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(avatarImage()).toBeNull();
    expect(text('mentorship-profile-card-avatar')).toBe('A');
  });

  it('still renders the fields it could load when one endpoint fails', () => {
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => throwError(() => new Error('emails unavailable')),
      getIdentities: () => throwError(() => new Error('identities unavailable')),
      effectiveAvatarUrl: () => '',
    });

    expect(element().querySelector('[data-testid="mentorship-profile-card-loading"]')).toBeNull();
    expect(text('mentorship-profile-card-phone')).toBe('+44 20 7946 0000');
    // The signed-in address survives an email outage; the linked accounts cannot.
    expect(text('mentorship-profile-card-emails')).toBe('ada@example.org Primary');
    // Identities failed, so Connect would start OAuth for an account we cannot see. Placeholder.
    expect(text('mentorship-profile-card-github')).toBe(LFX_PROFILE_CARD_EMPTY);
    expect(element().querySelector('[data-testid="mentorship-profile-card-github-connect"]')).toBeNull();
  });

  it('opens the profile edit drawer when the mentor clicks Edit', () => {
    element().querySelector<HTMLButtonElement>('[data-testid="mentorship-profile-card-edit"] button')?.click();

    expect(drawerOpen).toHaveBeenCalledTimes(1);
    expect(drawerOpen.mock.calls[0][0]).toMatchObject({ user: { first_name: 'Ada' } });
  });

  it('disables the Edit button when the profile endpoint degraded, rather than silently doing nothing', () => {
    render({
      getCurrentUserProfile: () => throwError(() => new Error('profile unavailable')),
      getUserEmails: () => of(emails),
      getIdentities: () => of(identities),
      effectiveAvatarUrl: () => '',
    });

    const editButton = element().querySelector<HTMLButtonElement>('[data-testid="mentorship-profile-card-edit"] button');

    expect(editButton?.hasAttribute('disabled')).toBe(true);
    expect(editButton?.getAttribute('aria-label')).toBe(LFX_PROFILE_CARD_EDIT_DISABLED_TOOLTIP);
    editButton?.click();
    expect(drawerOpen).not.toHaveBeenCalled();
  });

  it('applies saved metadata optimistically so the card updates without a refetch', () => {
    (fixture.componentInstance as unknown as { onProfileSaved: (m: Record<string, string>) => void }).onProfileSaved({
      given_name: 'Updated',
    });
    fixture.detectChanges();

    expect(text('mentorship-profile-card-name')).toBe('Updated Lovelace');
    expect(refreshUserIdentities).not.toHaveBeenCalled();
    expect(TestBed.inject(ProfileSavedFieldsService).fields()).toEqual({ given_name: 'Updated' });
  });

  it('syncs the avatar and applies optimistic update when the drawer saves with a picture', () => {
    const uploadedAvatarUrl = signal<string | null>(null);
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () => of(identities),
      effectiveAvatarUrl: () => '',
      uploadedAvatarUrl,
    });

    (fixture.componentInstance as unknown as { onProfileSaved: (m: Record<string, string>) => void }).onProfileSaved({
      picture: 'https://cdn.example.org/new.png',
    });

    expect(uploadedAvatarUrl()).toBe('https://cdn.example.org/new.png');
    expect(refreshUserIdentities).not.toHaveBeenCalled();
  });

  it('does not touch the avatar when the drawer saves without a picture', () => {
    const uploadedAvatarUrl = signal<string | null>(null);
    render({
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () => of(identities),
      effectiveAvatarUrl: () => '',
      uploadedAvatarUrl,
    });

    (fixture.componentInstance as unknown as { onProfileSaved: (m: Record<string, string>) => void }).onProfileSaved({
      given_name: 'Ada',
    });

    expect(uploadedAvatarUrl()).toBeNull();
    expect(refreshUserIdentities).not.toHaveBeenCalled();
  });

  describe('the fields a mentorship profile copies', () => {
    const save = (metadata: Record<string, string>): void =>
      (fixture.componentInstance as unknown as { onProfileSaved: (m: Record<string, string>) => void }).onProfileSaved(metadata);

    it('holds the name and picture the card shows, leaving out one it has no value for, and never the email', () => {
      expect(fixture.componentInstance.lfxProfileFields()).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    });

    it('shows the first and last name it copies, not a separate profile name', () => {
      render({
        getCurrentUserProfile: () => of({ ...combined, profile: { ...combined.profile, name: 'A. Lovelace' } } as CombinedProfile),
        getUserEmails: () => of(emails),
        getIdentities: () => of(identities),
        effectiveAvatarUrl: () => '',
      });

      save({ given_name: 'Updated' });
      fixture.detectChanges();

      expect(text('mentorship-profile-card-name')).toBe('Updated Lovelace');
      expect(fixture.componentInstance.lfxProfileFields()).toMatchObject({ firstName: 'Updated', lastName: 'Lovelace' });
    });

    it('holds a just-saved name even while the save is stashed because no profile record exists yet', () => {
      render({
        getCurrentUserProfile: () => of({ ...combined, profile: null } as unknown as CombinedProfile),
        getUserEmails: () => of(emails),
        getIdentities: () => of(identities),
        effectiveAvatarUrl: () => '',
      });

      save({ given_name: 'Updated', picture: 'https://cdn.example.org/new.png' });

      // A register page submitting before the refetch lands sends the new values, not the old ones.
      expect(fixture.componentInstance.lfxProfileFields()).toEqual({
        firstName: 'Updated',
        lastName: 'Lovelace',
        logoUrl: 'https://cdn.example.org/new.png',
      });
    });

    it('copies nothing on a save unless the page turns the sync on', () => {
      save({ given_name: 'Updated' });

      expect(syncLfxProfileFields).not.toHaveBeenCalled();
    });

    it('copies the saved name and picture, and no email, when the page asks it to', () => {
      fixture.componentRef.setInput('syncMentorshipProfiles', true);

      save({ given_name: 'Updated', picture: 'https://cdn.example.org/new.png' });

      expect(syncLfxProfileFields).toHaveBeenCalledWith({
        firstName: 'Updated',
        lastName: 'Lovelace',
        logoUrl: 'https://cdn.example.org/new.png',
      });
    });

    it('lets the copy finish, and still warns if it fails, after the user leaves the page', () => {
      fixture.componentRef.setInput('syncMentorshipProfiles', true);
      const pending = new Subject<void>();
      syncLfxProfileFields.mockReturnValue(pending.asObservable());
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      save({ given_name: 'Updated' });
      fixture.destroy();
      pending.error(new Error('upstream down'));

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_SUMMARY }));
      consoleError.mockRestore();
    });

    it('does not copy while impersonating, since the write would be refused', () => {
      render({
        getCurrentUserProfile: () => of(combined),
        getUserEmails: () => of(emails),
        getIdentities: () => of(identities),
        effectiveAvatarUrl: () => '',
        impersonating: signal(true),
      });
      fixture.componentRef.setInput('syncMentorshipProfiles', true);

      save({ given_name: 'Updated' });

      expect(syncLfxProfileFields).not.toHaveBeenCalled();
    });

    it('warns when the copy fails, since the LFX profile itself did save', () => {
      fixture.componentRef.setInput('syncMentorshipProfiles', true);
      syncLfxProfileFields.mockReturnValue(throwError(() => new Error('upstream down')));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      save({ given_name: 'Updated' });

      expect(toast).toHaveBeenCalledWith({
        severity: 'warn',
        summary: LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_SUMMARY,
        detail: LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_DETAIL,
      });
      consoleError.mockRestore();
    });
  });

  /**
   * The mentorship forms mount under the main layout, so neither the Identities tab nor
   * `ProfileLayoutComponent` is around to read the callback's query params. Without the card
   * doing it, a mentor finishes the Auth0 handshake and is told nothing at all.
   */
  describe('when the identity-link callback returns the mentor here', () => {
    const profile = {
      getCurrentUserProfile: () => of(combined),
      getUserEmails: () => of(emails),
      getIdentities: () => of(identities),
      effectiveAvatarUrl: () => '',
    };

    it('says nothing on an ordinary visit, so the card is silent unless something happened', () => {
      render(profile);

      expect(toast).not.toHaveBeenCalled();
    });

    it('does not toast the callback on the server, so hydration is not left with a duplicate', () => {
      render(profile, { success: 'identity_linked' }, 'server');

      expect(toast).not.toHaveBeenCalled();
      expect(refreshUserIdentities).not.toHaveBeenCalled();
    });

    it('confirms a linked account and re-reads the profile, so the new row is not stale', () => {
      render(profile, { success: 'identity_linked' });

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success', detail: LFX_PROFILE_CARD_LINK_SUCCESS_DETAIL });
      expect(refreshUserIdentities).toHaveBeenCalledTimes(1);
    });

    describe('and the page copies the LFX profile onto mentorship profiles', () => {
      it('copies the new account, sending no fields, so the BFF adds the GitHub link', () => {
        render(profile, { success: 'identity_linked' }, 'browser', { enabled: true });

        expect(syncLfxProfileFields).toHaveBeenCalledExactlyOnceWith({});
      });

      it('copies nothing on an ordinary visit', () => {
        render(profile, {}, 'browser', { enabled: true });

        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      it('copies nothing on the server', () => {
        render(profile, { success: 'identity_linked' }, 'server', { enabled: true });

        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      it('does not copy while impersonating, since the write would be refused', () => {
        render({ ...profile, impersonating: signal(true) }, { success: 'identity_linked' }, 'browser', { enabled: true });

        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      it('warns that the mentorship profile lags when the copy fails, after confirming the account', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(profile, { success: 'identity_linked' }, 'browser', { enabled: true, result: () => throwError(() => new Error('upstream down')) });

        expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'success', detail: LFX_PROFILE_CARD_LINK_SUCCESS_DETAIL });
        expect(toast).toHaveBeenLastCalledWith({
          severity: 'warn',
          summary: LFX_PROFILE_CARD_MENTORSHIP_SYNC_FAILED_SUMMARY,
          detail: LFX_PROFILE_CARD_MENTORSHIP_LINK_SYNC_FAILED_DETAIL,
        });
        consoleError.mockRestore();
      });
    });

    it('copies nothing after a link unless the page turns the sync on', () => {
      render(profile, { success: 'identity_linked' });

      expect(syncLfxProfileFields).not.toHaveBeenCalled();
    });

    describe('and the params are stripped', () => {
      // This is the one spec that moves the shared jsdom URL, so it puts it back — otherwise it
      // leaves every later spec in the file sitting on /mentorship/mentor.
      let originalUrl: string;
      let originalState: unknown;

      beforeEach(() => {
        originalUrl = window.location.href;
        originalState = window.history.state;
      });

      afterEach(() => {
        window.history.replaceState(originalState, '', originalUrl);
      });

      it('drops them from the URL, so a reload does not replay the message', () => {
        window.history.replaceState(window.history.state, '', '/mentorship/mentor?success=identity_linked');

        render(profile, { success: 'identity_linked' });

        expect(window.location.search).toBe('');
        expect(window.location.pathname).toBe('/mentorship/mentor');
      });

      it('keeps the history state it found, rather than nulling what the Router put there', () => {
        window.history.replaceState({ navigationId: 7 }, '', '/mentorship/mentor?success=identity_linked');

        render(profile, { success: 'identity_linked' });

        expect(window.history.state).toEqual({ navigationId: 7 });
      });
    });

    it('names the conflict when the account belongs to another profile, the likeliest real failure', () => {
      render(profile, { error: 'already_linked' });

      // In neither shared map, so a generic fallback here would strand the mentor with no next step.
      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: LFX_PROFILE_CARD_LINK_ALREADY_LINKED_DETAIL });
    });

    it('reports an identity-link failure with its own message', () => {
      render(profile, { error: 'social_auth_failed' });

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: IDENTITY_LINK_ERROR_MESSAGES['social_auth_failed'] });
    });

    it('reports a Flow C failure too, since no profile shell mounts here to own those codes', () => {
      render(profile, { error: 'invalid_state' });

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: PROFILE_AUTH_ERROR_MESSAGES['invalid_state'] });
    });

    it('does not read an inherited Object.prototype key as an error message', () => {
      // `error` is unvalidated URL input: an unguarded lookup resolves `toString` to a function.
      render(profile, { error: 'toString' });

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'error', detail: LFX_PROFILE_CARD_LINK_ERROR_FALLBACK });
    });

    it('does not claim an account was linked when Flow C only minted a token', () => {
      render(profile, { success: 'profile_token_obtained' });

      expect(toast.mock.calls[0][0]).toMatchObject({ severity: 'info', detail: LFX_PROFILE_CARD_LINK_INCOMPLETE_DETAIL });
      expect(refreshUserIdentities).not.toHaveBeenCalled();
    });

    // #4327: reconnecting an account that is already the mentor's own is a no-op, not a new link —
    // so it must not claim a link, must not copy anything onto mentorship profiles, and must not
    // read as the another-account conflict.
    describe('and the reconnected account is already theirs', () => {
      const alreadyConnected = { success: IDENTITY_ALREADY_CONNECTED_STATUS };

      it('says so once and re-reads the profile', () => {
        render(profile, alreadyConnected);

        expect(toast).toHaveBeenCalledExactlyOnceWith({
          severity: 'success',
          summary: IDENTITY_ALREADY_CONNECTED_SUMMARY,
          detail: IDENTITY_ALREADY_CONNECTED_MESSAGE,
        });
        expect(refreshUserIdentities).toHaveBeenCalledTimes(1);
      });

      it('copies nothing onto mentorship profiles, even when the page turns the sync on', () => {
        render(profile, alreadyConnected, 'browser', { enabled: true });

        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      it('stays silent on the server', () => {
        render(profile, alreadyConnected, 'server', { enabled: true });

        expect(toast).not.toHaveBeenCalled();
        expect(refreshUserIdentities).not.toHaveBeenCalled();
        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      it('ignores an unknown success marker', () => {
        render(profile, { success: 'identity_something_else' }, 'browser', { enabled: true });

        expect(toast).not.toHaveBeenCalled();
        expect(refreshUserIdentities).not.toHaveBeenCalled();
        expect(syncLfxProfileFields).not.toHaveBeenCalled();
      });

      describe('and the params are stripped', () => {
        // Moves the shared jsdom URL, so it puts it back for later specs.
        let originalUrl: string;
        let originalState: unknown;

        beforeEach(() => {
          originalUrl = window.location.href;
          originalState = window.history.state;
        });

        afterEach(() => {
          window.history.replaceState(originalState, '', originalUrl);
        });

        it('keeps the page, fragment, and history state present on arrival, without another history entry', () => {
          window.history.replaceState({ navigationId: 7 }, '', `/mentorship/mentor?success=${IDENTITY_ALREADY_CONNECTED_STATUS}#application`);
          const historyLength = window.history.length;

          render(profile, alreadyConnected);

          expect(window.location.search).toBe('');
          expect(window.location.pathname).toBe('/mentorship/mentor');
          expect(window.location.hash).toBe('#application');
          expect(window.history.state).toEqual({ navigationId: 7 });
          expect(window.history.length).toBe(historyLength);
        });
      });
    });
  });
});
