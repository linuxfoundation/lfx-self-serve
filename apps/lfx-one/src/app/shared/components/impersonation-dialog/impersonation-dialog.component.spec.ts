// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  IMPERSONATION_EMPTY_TARGET_MESSAGE,
  IMPERSONATION_SELF_MESSAGE,
  IMPERSONATION_TARGET_USER_NOT_FOUND_CODE,
  IMPERSONATION_TRANSITION_MESSAGES,
  IMPERSONATION_USER_NOT_FOUND_MESSAGE,
} from '@lfx-one/shared/constants';
import { ImpersonationPickerRow, ImpersonationSuggestion, RecentImpersonation } from '@lfx-one/shared/interfaces';
import { ImpersonationService } from '@services/impersonation.service';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImpersonationDialogComponent } from './impersonation-dialog.component';

interface DialogHarness {
  rows: () => ImpersonationPickerRow[];
  picked: () => ImpersonationSuggestion | null;
  value: () => string | null;
  offerTyped: () => boolean;
  canSubmit: () => boolean;
  error: () => string;
  loading: () => boolean;
  heading: string;
  actionLabel: string;
  submit: () => void;
  close: () => void;
  onEnter: () => void;
  onQueryChange: (query: string) => void;
  onValueChange: (value: string | null) => void;
}

function person(overrides: Partial<ImpersonationSuggestion> = {}): ImpersonationSuggestion {
  return { targetUser: 'jdoe', username: 'jdoe', email: 'jane.doe@example.com', name: 'Jane Doe', ...overrides };
}

describe('ImpersonationDialogComponent', () => {
  let fixture: ComponentFixture<ImpersonationDialogComponent>;
  let startImpersonation: ReturnType<typeof vi.fn>;
  let searchUsers: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let recents: RecentImpersonation[];
  let currentImpersonator: { email: string } | null;
  let currentUser: { email: string; 'https://sso.linuxfoundation.org/claims/username': string } | null;

  async function createDialog(data?: { switching?: boolean }): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ImpersonationDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: DialogRef, useValue: { close, id: 'impersonation-test' } },
        { provide: DIALOG_DATA, useValue: data ?? null },
        { provide: UserService, useValue: { user: signal(currentUser), impersonator: signal(currentImpersonator) } },
        {
          provide: ImpersonationService,
          useValue: { startImpersonation, searchUsers, getRecentImpersonations: () => recents, addRecentImpersonation: vi.fn() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ImpersonationDialogComponent);
    await fixture.whenStable();
  }

  function dialog(): DialogHarness {
    return fixture.componentInstance as unknown as DialogHarness;
  }

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  // A pick from the list: the combobox reports the person's targetUser as its value.
  function pick(entry: ImpersonationSuggestion): void {
    dialog().onValueChange(entry.targetUser);
    fixture.detectChanges();
  }

  // Text typed and kept as the value, which the combobox only does while the list has nobody to pick.
  function enterTyped(text: string): void {
    dialog().onQueryChange(text);
    dialog().onValueChange(text);
  }

  beforeEach(async () => {
    startImpersonation = vi.fn();
    searchUsers = vi.fn().mockReturnValue(of([]));
    close = vi.fn();
    recents = [];
    currentUser = null;
    currentImpersonator = null;
    await createDialog();
  });

  describe('layout', () => {
    it('renders the DS modal with the start copy and a single full-width action', () => {
      expect(root().querySelector('[data-testid="ui-modal-title"]')?.textContent).toContain('Impersonate User');
      expect(root().querySelector('[data-testid="impersonation-description"]')?.textContent).toContain('view the app as');
      expect(root().querySelector('[data-testid="impersonation-submit-button"]')?.textContent).toContain('Start Impersonation');
      expect(root().querySelector('[data-testid="impersonation-submit-button"] i.fa-user-secret')).not.toBeNull();
      expect(root().querySelector('[data-testid="impersonation-cancel-button"]')).toBeNull();
    });

    it('uses the switch copy when opened from the banner', async () => {
      await createDialog({ switching: true });
      expect(root().querySelector('[data-testid="ui-modal-title"]')?.textContent).toContain('Switch User');
      expect(root().querySelector('[data-testid="impersonation-description"]')?.textContent).toContain('switch to');
      expect(root().querySelector('[data-testid="impersonation-submit-button"]')?.textContent).toContain('Switch User');
    });

    it('closes from the header button', () => {
      (root().querySelector('[data-testid="impersonation-close-button"] button') as HTMLButtonElement).click();
      expect(close).toHaveBeenCalledWith(false);
    });

    it('disables the action until a person is picked or text is entered', () => {
      expect(dialog().canSubmit()).toBe(false);
      expect(root().querySelector('[data-testid="impersonation-submit-button"] button')?.hasAttribute('disabled')).toBe(true);
      enterTyped('jdoe@example.com');
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="impersonation-submit-button"] button')?.hasAttribute('disabled')).toBe(false);
    });
  });

  describe('opening', () => {
    it('opens on the DS modal and refuses to close while the request runs', () => {
      const open = vi.fn().mockReturnValue({});
      ImpersonationDialogComponent.open({ open } as unknown as UiModalService, true);

      expect(open).toHaveBeenCalledWith(ImpersonationDialogComponent, expect.objectContaining({ data: { switching: true } }), expect.anything());
      const predicate = open.mock.calls[0][2].closePredicate as (r: unknown, c: unknown, d: unknown) => boolean;
      const busy = Object.assign(Object.create(ImpersonationDialogComponent.prototype), { loading: () => true });
      const idle = Object.assign(Object.create(ImpersonationDialogComponent.prototype), { loading: () => false });
      expect(predicate(undefined, undefined, busy)).toBe(false);
      expect(predicate(undefined, undefined, idle)).toBe(true);
    });
  });

  describe('submitting', () => {
    it('sends a picked person’s targetUser and lists their username and email under the field', async () => {
      const entry = person({ targetUser: 'jane.doe@example.com' });
      recents = [{ ...entry, lastUsedAt: 1 }];
      await createDialog();
      startImpersonation.mockReturnValue(NEVER);
      pick(entry);

      expect(root().querySelector('[data-testid="impersonation-picked-username"]')?.textContent).toContain('jdoe');
      expect(root().querySelector('[data-testid="impersonation-picked-email"]')?.textContent).toContain('jane.doe@example.com');
      dialog().submit();
      expect(startImpersonation).toHaveBeenCalledWith('jane.doe@example.com', false);
    });

    it('tells apart recents that have no username, sending the one picked', async () => {
      recents = [
        { targetUser: 'first@example.com', username: '', email: 'first@example.com', lastUsedAt: 2 },
        { targetUser: 'second@example.com', username: '', email: 'second@example.com', lastUsedAt: 1 },
      ];
      await createDialog();
      startImpersonation.mockReturnValue(NEVER);
      pick(recents[1]);
      dialog().submit();
      expect(startImpersonation).toHaveBeenCalledWith('second@example.com', false);
    });

    it('drops a pick once the text in the field is edited away from the name', async () => {
      const entry = person();
      recents = [{ ...entry, lastUsedAt: 1 }];
      await createDialog();
      pick(entry);
      dialog().onQueryChange('Jane Doe');
      expect(dialog().picked()).not.toBeNull();
      dialog().onQueryChange('bo');
      expect(dialog().picked()).toBeNull();
      expect(dialog().value()).toBeNull();
      expect(dialog().canSubmit()).toBe(false);
    });

    it('sends typed text as entered when nobody was listed to pick', () => {
      startImpersonation.mockReturnValue(NEVER);
      enterTyped('someone@example.com');
      expect(dialog().picked()).toBeNull();
      dialog().submit();
      expect(startImpersonation).toHaveBeenCalledWith('someone@example.com', false);
    });

    it('drops text kept earlier once the admin types again', () => {
      enterTyped('old@example.com');
      dialog().onQueryChange('ne');
      expect(dialog().value()).toBeNull();
      expect(dialog().canSubmit()).toBe(false);
    });

    it('explains an empty field instead of sending a request', () => {
      dialog().submit();
      expect(dialog().error()).toBe(IMPERSONATION_EMPTY_TARGET_MESSAGE);
      expect(startImpersonation).not.toHaveBeenCalled();
    });

    it('refuses typed text that is the signed-in admin’s own username or email', async () => {
      currentUser = { email: 'admin@example.com', 'https://sso.linuxfoundation.org/claims/username': 'admin' };
      await createDialog();
      enterTyped('ADMIN');
      dialog().submit();
      expect(dialog().error()).toBe(IMPERSONATION_SELF_MESSAGE);
      enterTyped('admin@example.com');
      dialog().submit();
      expect(dialog().error()).toBe(IMPERSONATION_SELF_MESSAGE);
      expect(startImpersonation).not.toHaveBeenCalled();
    });

    it('refuses the real admin’s email as self while switching, and sends the current target on for the server to refuse', async () => {
      currentUser = { email: 'target@example.com', 'https://sso.linuxfoundation.org/claims/username': 'target' };
      currentImpersonator = { email: 'admin@example.com' };
      await createDialog({ switching: true });
      startImpersonation.mockReturnValue(NEVER);

      enterTyped('admin@example.com');
      dialog().submit();
      expect(dialog().error()).toBe(IMPERSONATION_SELF_MESSAGE);

      enterTyped('target');
      dialog().submit();
      expect(startImpersonation).toHaveBeenCalledWith('target', true);
    });

    it('shows the locate copy for TARGET_USER_NOT_FOUND and re-enables the field', async () => {
      startImpersonation.mockReturnValue(throwError(() => ({ error: { code: IMPERSONATION_TARGET_USER_NOT_FOUND_CODE } })));
      enterTyped('ghost');
      dialog().submit();
      fixture.detectChanges();

      expect(dialog().error()).toBe(IMPERSONATION_USER_NOT_FOUND_MESSAGE);
      expect(dialog().loading()).toBe(false);
      const alert = root().querySelector('[data-testid="impersonation-error"]');
      expect(alert?.getAttribute('role')).toBe('alert');
    });

    it('shows a generic fallback for other failures instead of upstream text', () => {
      startImpersonation.mockReturnValue(throwError(() => ({ error: { error: 'upstream detail' } })));
      enterTyped('jdoe');
      dialog().submit();
      expect(dialog().error()).not.toContain('upstream detail');
      expect(dialog().error()).toBeTruthy();
    });

    it('keeps a live status region mounted and fills it, and the button, only while loading', () => {
      const status = (): string => root().querySelector('[data-testid="impersonation-loading-status"]')?.textContent?.trim() ?? '';
      expect(status()).toBe('');
      startImpersonation.mockReturnValue(NEVER);
      enterTyped('jdoe');
      dialog().submit();
      fixture.detectChanges();

      expect(status()).toBe(IMPERSONATION_TRANSITION_MESSAGES.starting);
      const button = root().querySelector('[data-testid="impersonation-submit-button"] button');
      expect(button?.textContent).toContain(IMPERSONATION_TRANSITION_MESSAGES.starting);
      expect(button?.getAttribute('aria-busy')).toBe('true');
      expect(root().querySelector('[data-testid="impersonation-close-button"] button')?.hasAttribute('disabled')).toBe(true);
    });

    it('ignores a second submit while the first is running', () => {
      startImpersonation.mockReturnValue(NEVER);
      enterTyped('jdoe');
      dialog().submit();
      dialog().submit();
      expect(startImpersonation).toHaveBeenCalledTimes(1);
    });
  });

  describe('Enter', () => {
    it('does nothing while the field is empty', () => {
      dialog().onEnter();
      expect(startImpersonation).not.toHaveBeenCalled();
      expect(dialog().error()).toBe('');
    });

    it('starts once there is something to start', () => {
      startImpersonation.mockReturnValue(NEVER);
      enterTyped('jdoe@example.com');
      dialog().onEnter();
      expect(startImpersonation).toHaveBeenCalledWith('jdoe@example.com', false);
    });
  });

  describe('suggestions', () => {
    const recent: RecentImpersonation = { targetUser: 'asmith', username: 'asmith', email: 'alex.smith@example.com', name: 'Alex Smith', lastUsedAt: 1 };

    async function search(query: string): Promise<ImpersonationPickerRow[]> {
      dialog().onQueryChange(query);
      // Past the search's 250ms debounce.
      await new Promise((resolve) => setTimeout(resolve, 300));
      return dialog().rows();
    }

    beforeEach(async () => {
      recents = [recent];
      await createDialog();
    });

    it('offers the recents before anything is typed, without searching', () => {
      expect(
        dialog()
          .rows()
          .map((row) => row.person.username)
      ).toEqual(['asmith']);
      expect(searchUsers).not.toHaveBeenCalled();
    });

    it('only filters the recents below three characters', async () => {
      expect((await search('al')).map((row) => row.person.username)).toEqual(['asmith']);
      expect((await search('zz')).length).toBe(0);
      expect(searchUsers).not.toHaveBeenCalled();
    });

    it('searches once the query has three characters, with its case intact', async () => {
      searchUsers.mockReturnValue(of([person()]));
      const rows = await search('JaNe');
      expect(searchUsers).toHaveBeenCalledWith('JaNe');
      expect(rows.map((row) => row.person.username)).toEqual(['jdoe']);
    });

    it('lists matching recents ahead of found people and does not repeat a person', async () => {
      searchUsers.mockReturnValue(of([person({ username: 'ASMITH', targetUser: 'ASMITH' }), person({ username: 'zed', targetUser: 'zed', name: 'Alex Zed' })]));
      expect((await search('alex')).map((row) => row.person.username)).toEqual(['asmith', 'zed']);
    });

    it('splits the name around the typed text so the row can emphasise it', async () => {
      const [row] = await search('lex');
      expect(row.labelParts).toEqual({ before: 'A', match: 'lex', after: ' Smith' });
    });

    it('falls back to the username when a person has no name', async () => {
      searchUsers.mockReturnValue(of([person({ name: undefined }), person({ name: '', username: 'xuser', targetUser: 'xuser', email: 'x@example.org' })]));
      const rows = await search('xjd');
      expect(rows.map((row) => row.label)).toEqual(['jdoe', 'xuser']);
    });

    it('sends one search for rapid edits, only after they stop for 250ms', () => {
      vi.useFakeTimers();
      try {
        searchUsers.mockReturnValue(of([]));
        dialog().onQueryChange('ale');
        vi.advanceTimersByTime(100);
        dialog().onQueryChange('alex');
        vi.advanceTimersByTime(100);
        dialog().onQueryChange('alex s');
        vi.advanceTimersByTime(249);
        expect(searchUsers).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(searchUsers).toHaveBeenCalledTimes(1);
        expect(searchUsers).toHaveBeenCalledWith('alex s');
      } finally {
        vi.useRealTimers();
      }
    });

    it('lists nobody while a search is pending, so an earlier result cannot be picked', async () => {
      await search('al');
      expect(
        dialog()
          .rows()
          .map((row) => row.person.username)
      ).toEqual(['asmith']);
      searchUsers.mockReturnValue(NEVER);
      dialog().onQueryChange('bob');
      expect(dialog().rows()).toEqual([]);
      expect(dialog().offerTyped()).toBe(false);
      dialog().onValueChange('asmith');
      expect(dialog().picked()).toBeNull();
    });

    it('falls back to the recents when the search fails', async () => {
      searchUsers.mockReturnValue(throwError(() => new Error('down')));
      expect((await search('alex')).map((row) => row.person.username)).toEqual(['asmith']);
    });

    it('offers the typed text as a value only while the list has nobody', async () => {
      searchUsers.mockReturnValue(of([]));
      expect(dialog().offerTyped()).toBe(false);
      await search('nobody@example.com');
      expect(dialog().offerTyped()).toBe(true);
    });

    it('marks a value naming a listed person as a pick', async () => {
      await search('alex');
      dialog().onValueChange('asmith');
      expect(dialog().picked()?.email).toBe('alex.smith@example.com');
    });
  });

  describe('a search still running', () => {
    let results: Subject<ImpersonationSuggestion[]>;

    function field(): HTMLInputElement {
      return root().querySelector('[data-testid="ui-combobox-input"]') as HTMLInputElement;
    }

    function type(text: string): void {
      field().focus();
      field().value = text;
      field().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function leave(): void {
      field().blur();
      fixture.detectChanges();
    }

    // Passes the search's 250ms wait, then answers it.
    function answer(people: ImpersonationSuggestion[]): void {
      vi.advanceTimersByTime(250);
      results.next(people);
      fixture.detectChanges();
    }

    beforeEach(() => {
      results = new Subject();
      searchUsers.mockReturnValue(results);
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps an email when focus leaves the field, ready to start, and after the results list other people', () => {
      type('someone@example.com');
      leave();
      expect(field().value).toBe('someone@example.com');
      expect(dialog().canSubmit()).toBe(true);

      answer([person()]);
      expect(field().value).toBe('someone@example.com');
      expect(dialog().picked()).toBeNull();
      expect(dialog().canSubmit()).toBe(true);
    });

    it.each(['JDoe', 'Jane.Doe@example.com'])('picks the listed person whose exact username or email was left in the field (%s)', (text) => {
      type(text);
      leave();
      answer([person({ targetUser: 'other', username: 'other', email: 'other@example.com', name: 'JDoe Other' }), person()]);

      expect(dialog().picked()?.targetUser).toBe('jdoe');
      expect(dialog().value()).toBe('jdoe');
      expect(field().value).toBe('Jane Doe');
      expect(root().querySelector('[data-testid="impersonation-picked-username"]')?.textContent).toBe('jdoe');
      expect(root().querySelector('[data-testid="impersonation-picked-email"]')?.textContent).toBe('jane.doe@example.com');
    });

    it('never starts with a name left in the field, and drops it once people are listed', () => {
      type('jane');
      leave();
      expect(field().value).toBe('jane');
      expect(dialog().canSubmit()).toBe(false);
      dialog().onEnter();
      expect(startImpersonation).not.toHaveBeenCalled();

      answer([person()]);
      expect(dialog().value()).toBeNull();
      expect(field().value).toBe('');
      expect(dialog().canSubmit()).toBe(false);
    });

    it('lets text left in the field start once the search lists nobody', () => {
      type('unlisted');
      leave();
      expect(dialog().canSubmit()).toBe(false);

      answer([]);
      expect(field().value).toBe('unlisted');
      expect(dialog().canSubmit()).toBe(true);
    });

    it('ignores Enter, so a name typed quickly is not taken as an exact username', () => {
      type('jane');
      field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
      expect(dialog().value()).toBeNull();
      expect(field().value).toBe('jane');
      expect(startImpersonation).not.toHaveBeenCalled();
    });
  });

  describe('own identities in the recents', () => {
    it('leaves the signed-in admin out when starting', async () => {
      currentUser = { email: 'admin@example.com', 'https://sso.linuxfoundation.org/claims/username': 'admin' };
      recents = [
        { targetUser: 'admin', username: 'admin', email: 'admin@example.com', lastUsedAt: 2 },
        { targetUser: 'asmith', username: 'asmith', email: 'alex.smith@example.com', lastUsedAt: 1 },
      ];
      await createDialog();
      expect(
        dialog()
          .rows()
          .map((row) => row.person.username)
      ).toEqual(['asmith']);
    });

    it('leaves the impersonating admin and the current target out when switching', async () => {
      currentUser = { email: 'target@example.com', 'https://sso.linuxfoundation.org/claims/username': 'target' };
      currentImpersonator = { email: 'admin@example.com' };
      recents = [
        { targetUser: 'target', username: 'target', email: 'target@example.com', lastUsedAt: 3 },
        { targetUser: 'admin', username: 'admin', email: 'admin@example.com', lastUsedAt: 2 },
        { targetUser: 'asmith', username: 'asmith', email: 'alex.smith@example.com', lastUsedAt: 1 },
      ];
      await createDialog({ switching: true });
      expect(
        dialog()
          .rows()
          .map((row) => row.person.username)
      ).toEqual(['asmith']);
    });
  });
});
