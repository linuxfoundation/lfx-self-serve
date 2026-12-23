// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { COMPOSER_GUEST_LOOKUP_LIMIT } from '@lfx-one/shared/constants';
import type { ComposerGuestChip, UserSearchResult } from '@lfx-one/shared/interfaces';
import { SearchService } from '@services/search.service';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ComposerGuestsInputComponent } from './composer-guests-input.component';

const person = (first: string, last: string, email: string, org: string | null = null): UserSearchResult => ({
  uid: email,
  email,
  first_name: first,
  last_name: last,
  job_title: null,
  organization: org ? { name: org } : null,
  type: 'individual' as UserSearchResult['type'],
  username: first.toLowerCase(),
});

const ADA = person('Ada', 'Lovelace', 'ada@acme.example', 'Acme');
const ALAN = person('Alan', 'Turing', 'alan@acme.example');
const GRACE = person('Grace', 'Hopper', 'grace@acme.example');
const DIRECTORY = [ADA, ALAN, GRACE];

describe('ComposerGuestsInputComponent', () => {
  let fixture: ComponentFixture<ComposerGuestsInputComponent>;
  let added: ComposerGuestChip[][];
  let manual: number;
  let searchUsers: ReturnType<typeof vi.fn>;

  const el = <T extends HTMLElement = HTMLElement>(testId: string): T | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const all = (selector: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  const text = (): HTMLInputElement => el<HTMLInputElement>('composer-guests-input-text') as HTMLInputElement;
  const addButton = (): HTMLButtonElement => el('composer-guests-input-add')?.querySelector('button') as HTMLButtonElement;
  const chipLabels = (): string[] =>
    all('[data-testid^="composer-guests-input-chip-"] [data-testid="ui-chip-label"], [data-testid="composer-guests-input-chip-edit"]').map(
      (node) => node.textContent?.trim() ?? ''
    );
  const settle = async (ms = 0): Promise<void> => {
    if (ms) await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const type = async (value: string): Promise<void> => {
    text().focus();
    text().value = value;
    text().dispatchEvent(new Event('input'));
    // Past the search debounce.
    await settle(250);
  };
  const key = async (name: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    text().dispatchEvent(event);
    await settle();
    return event;
  };
  const paste = async (value: string): Promise<void> => {
    const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => value } });
    text().dispatchEvent(event);
    await settle();
  };

  const mount = async (invited: string[] = []): Promise<void> => {
    fixture = TestBed.createComponent(ComposerGuestsInputComponent);
    fixture.componentRef.setInput('invitedEmails', new Set(invited));
    fixture.componentInstance.guestsAdd.subscribe((chips) => added.push(chips));
    fixture.componentInstance.manualEntry.subscribe(() => manual++);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  };

  beforeEach(() => {
    // The clock still runs, so Angular's scheduler settles; the debounce is skipped rather than waited out.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    added = [];
    manual = 0;
    searchUsers = vi.fn((term: string) => {
      const q = term.toLowerCase();
      return of(DIRECTORY.filter((user) => `${user.first_name} ${user.last_name} ${user.email}`.toLowerCase().includes(q)));
    });
    TestBed.configureTestingModule({ providers: [{ provide: SearchService, useValue: { searchUsers } }] });
  });

  afterEach(() => {
    fixture?.nativeElement.remove();
    vi.useRealTimers();
  });

  it('shows the placeholder and hint, and disables Add guests until there is a valid guest', async () => {
    await mount();

    expect(text().placeholder).toBe('Search and add people...');
    expect(el('composer-guests-input-hint')?.textContent).toContain(
      'Searches people in meetings you can see, by name, LF username or email. Select people, or type/paste emails separated by commas.'
    );
    expect(addButton().disabled).toBe(true);

    await type('new@acme.example');
    expect(addButton().disabled).toBe(false);
  });

  it('lists matching people with a checkbox, email and company; ticking adds a chip and keeps the list open', async () => {
    await mount();
    await type('ada');

    const row = el(`composer-guests-input-option-${ADA.email}`) as HTMLElement;
    expect(row.textContent).toContain('Ada Lovelace');
    expect(row.textContent).toContain('ada@acme.example · Acme');
    expect(row.getAttribute('aria-selected')).toBe('false');

    row.click();
    await settle();

    expect(chipLabels()).toEqual(['Ada Lovelace']);
    expect(text().placeholder).toBe('');
    expect(el('composer-guests-input-panel')).not.toBeNull();
    expect(el(`composer-guests-input-option-${ADA.email}`)?.getAttribute('aria-selected')).toBe('true');

    el(`composer-guests-input-option-${ADA.email}`)?.click();
    await settle();
    expect(chipLabels()).toEqual([]);
  });

  it('marks each person as linked to an LF account or not', async () => {
    searchUsers.mockReturnValue(of([ADA, { ...ALAN, username: null }]));
    await mount();
    await type('al');

    const ada = el(`composer-guests-input-option-${ADA.email}`) as HTMLElement;
    const alan = el(`composer-guests-input-option-${ALAN.email}`) as HTMLElement;
    expect(ada.querySelector('[data-testid="composer-guests-input-option-lf-account"]')?.textContent?.trim()).toBe('LF Account');
    // The shared LF Account badge (#7612), not a picker-local marker.
    expect(ada.querySelector('[data-testid="composer-guests-input-option-lf-account"] [data-testid="ui-badge"]')).not.toBeNull();
    expect(ada.querySelector('[data-testid="composer-guests-input-option-unlinked"]')).toBeNull();
    expect(alan.querySelector('[data-testid="composer-guests-input-option-unlinked"]')?.textContent?.trim()).toBe(
      'Not linked to an LF account. Add them by their account email to link it.'
    );
    expect(alan.querySelector('[data-testid="composer-guests-input-option-lf-account"]')).toBeNull();
  });

  it('shows invited people ticked and disabled, and ignores a click on them', async () => {
    await mount([ADA.email]);
    await type('ada');

    const row = el(`composer-guests-input-option-${ADA.email}`) as HTMLElement;
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.getAttribute('aria-selected')).toBe('true');
    expect(row.textContent).toContain('Invited');

    row.click();
    await settle();
    expect(chipLabels()).toEqual([]);
  });

  it('offers Use "email" first for an address not in the list', async () => {
    await mount();
    await type('new@acme.example');

    const use = el('composer-guests-input-use') as HTMLElement;
    expect(use.textContent).toContain('Use “new@acme.example”');
    use.click();
    await settle();

    expect(chipLabels()).toEqual(['new@acme.example']);
    expect(text().value).toBe('');
  });

  it('says nobody matches and offers to add a guest manually', async () => {
    await mount();
    await type('zz');

    const empty = el('composer-guests-input-empty');
    expect(el('composer-guests-input-empty-title')?.textContent?.trim()).toBe('No one you can see matches “zz”.');
    expect(empty?.textContent).toContain("That doesn't mean they have no LF account. You can still add them by their email.");
    expect(empty?.getAttribute('data-dd-privacy')).toBe('mask');
    el('composer-guests-input-manual')?.querySelector('button')?.click();
    await settle();

    expect(manual).toBe(1);
  });

  it('turns an address into a chip on Enter, comma or semicolon, and Backspace on empty removes the last chip', async () => {
    await mount();

    await type('one@acme.example');
    expect((await key('Enter')).defaultPrevented).toBe(true);
    await type('two@acme.example');
    expect((await key(',')).defaultPrevented).toBe(true);
    await type('bad@');
    await key(';');

    expect(chipLabels()).toEqual(['one@acme.example', 'two@acme.example', 'bad@']);
    expect(el('composer-guests-input-chip-invalid')).not.toBeNull();

    await key('Backspace');
    expect(chipLabels()).toEqual(['one@acme.example', 'two@acme.example']);
  });

  it('splits addresses whose separators arrive without a keydown, keeping the fragment after the last one', async () => {
    await mount();
    await type('one@acme.example, two@acme.example; thr');

    expect(chipLabels()).toEqual(['one@acme.example', 'two@acme.example']);
    expect(text().value).toBe('thr');

    await type('thr, ');
    expect(chipLabels()).toEqual(['one@acme.example', 'two@acme.example']);
    expect(text().value).toBe('thr, ');
  });

  it('offers Use only for one valid address', async () => {
    await mount();
    await type('new@acme.');
    expect(el('composer-guests-input-use')).toBeNull();

    await type('new@acme.example two@acme.example');
    expect(el('composer-guests-input-use')).toBeNull();

    await type('Sam Guest <sam@acme.example>');
    expect(el('composer-guests-input-use')?.textContent).toContain('Use “Sam Guest <sam@acme.example>”');
  });

  it('lets a comma through when the text holds no address', async () => {
    await mount();
    await type('Ada');

    expect((await key(',')).defaultPrevented).toBe(false);
  });

  it('adds the valid chips on Enter in an empty field, keeping the invalid ones and swapping the hint', async () => {
    await mount();
    await paste('Ada Lovelace <ada@acme.example>, Sam Guest <sam@acme.example>, nope@');
    await settle();

    expect(el('composer-guests-input-hint')?.textContent).toContain('Fix or remove the emails marked in red. Click one to edit it.');

    await key('Enter');

    expect(added).toHaveLength(1);
    expect(added[0].map((chip) => [chip.kind, chip.email, chip.first_name, chip.last_name])).toEqual([
      ['person', 'ada@acme.example', 'Ada', 'Lovelace'],
      ['email', 'sam@acme.example', 'Sam', 'Guest'],
    ]);
    expect(chipLabels()).toEqual(['nope@']);
  });

  it('keeps already typed text when pasting', async () => {
    await mount();
    await type('one@acme.example');
    await paste('two@acme.example');

    expect(chipLabels()).toEqual(['one@acme.example', 'two@acme.example']);
  });

  it('reads a pasted list, skipping the invited and the ones already in the field, and turns known addresses into people', async () => {
    await mount([GRACE.email]);
    await paste('alan@acme.example; GRACE@acme.example\nnew@acme.example alan@acme.example');
    await settle();

    expect(chipLabels()).toEqual(['Alan Turing', 'new@acme.example']);
    expect(el('composer-guests-input-chip-person')).not.toBeNull();
  });

  it('Add guests adds valid chips plus valid typed addresses', async () => {
    await mount();
    await type('ada');
    el(`composer-guests-input-option-${ADA.email}`)?.click();
    await type('typed@acme.example');

    addButton().click();
    await settle();

    expect(added[0].map((chip) => chip.email)).toEqual(['ada@acme.example', 'typed@acme.example']);
    expect(chipLabels()).toEqual([]);
    expect(el('composer-guests-input-panel')).toBeNull();
  });

  it('puts an invalid chip back in the field through its edit button, turning typed addresses into chips first', async () => {
    await mount();
    await type('oops@');
    await key('Enter');
    await type('next@acme.example');

    const edit = el<HTMLButtonElement>('composer-guests-input-chip-edit') as HTMLButtonElement;
    expect(edit.getAttribute('aria-label')).toBe('Edit invalid email oops@');
    edit.click();
    await settle();

    expect(chipLabels()).toEqual(['next@acme.example']);
    expect(text().value).toBe('oops@');
  });

  it('moves through the rows with the arrow keys, wrapping, and picks the highlighted one on Enter', async () => {
    await mount();
    await type('acme');

    await key('ArrowUp');
    expect(text().getAttribute('aria-activedescendant')).toBe(el(`composer-guests-input-option-${GRACE.email}`)?.id);

    await key('ArrowDown');
    expect(text().getAttribute('aria-activedescendant')).toBe(el(`composer-guests-input-option-${ADA.email}`)?.id);
    expect(el(`composer-guests-input-option-${ADA.email}`)?.classList).toContain('bg-gray-100');

    await key('Enter');
    expect(chipLabels()).toEqual(['Ada Lovelace']);
  });

  it('picks the Use row on Enter when it is highlighted', async () => {
    await mount();
    await type('new@acme.example');

    await key('ArrowDown');
    expect(text().getAttribute('aria-activedescendant')).toBe(el('composer-guests-input-use')?.id);
    await key('Enter');

    expect(chipLabels()).toEqual(['new@acme.example']);
  });

  it('does not offer an invited or already picked address as new', async () => {
    await mount(['old@acme.example']);
    await type('old@acme.example');

    expect(el('composer-guests-input-use')).toBeNull();
    expect(addButton().disabled).toBe(true);
  });

  it('replaces the selected text when pasting', async () => {
    await mount();
    await type('old@acme.example');
    text().setSelectionRange(0, text().value.length);
    await paste('new@acme.example');

    expect(chipLabels()).toEqual(['new@acme.example']);
  });

  it('replaces only the selected part when pasting over part of the text', async () => {
    await mount();
    await type('old@acme.example');
    text().setSelectionRange(0, 4);
    await paste('fresh@');

    expect(chipLabels()).toEqual(['fresh@acme.example']);
  });

  it('looks up at most the capped number of pasted addresses', async () => {
    await mount();
    searchUsers.mockClear();
    await paste(Array.from({ length: COMPOSER_GUEST_LOOKUP_LIMIT + 5 }, (_, i) => `guest${i}@acme.example`).join(', '));

    expect(chipLabels()).toHaveLength(COMPOSER_GUEST_LOOKUP_LIMIT + 5);
    expect(searchUsers).toHaveBeenCalledTimes(COMPOSER_GUEST_LOOKUP_LIMIT);
  });

  it('closes the list on Escape without letting the key reach the dialog', async () => {
    await mount();
    await type('ada');

    const event = await key('Escape');

    expect(event.defaultPrevented).toBe(true);
    expect(el('composer-guests-input-panel')).toBeNull();
  });

  it('opens upward, capped below the step header, only when there is more room above', async () => {
    const scroller = document.createElement('div');
    scroller.setAttribute('data-composer-menu-bounds', '');
    const header = document.createElement('div');
    header.setAttribute('data-composer-menu-top', '');
    scroller.appendChild(header);
    document.body.appendChild(scroller);
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 800 } as DOMRect);
    vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({ bottom: 100 } as DOMRect);

    fixture = TestBed.createComponent(ComposerGuestsInputComponent);
    scroller.appendChild(fixture.nativeElement);
    await settle();
    const field = el('composer-guests-input-field') as HTMLElement;
    const rect = vi.spyOn(field, 'getBoundingClientRect');

    const openWith = async (top: number, query: string): Promise<HTMLElement> => {
      rect.mockReturnValue({ top, bottom: top + 40 } as DOMRect);
      await key('Escape');
      await type(query);
      return el('composer-guests-input-panel') as HTMLElement;
    };

    // Below 636px, above 16px: down, at the 360px cap.
    let panel = await openWith(120, 'ada');
    expect([panel.style.top, panel.style.maxHeight]).toEqual(['calc(100% + 4px)', '360px']);

    // Below 346px, above 306px: down, capped to the room left.
    panel = await openWith(410, 'al');
    expect([panel.style.top, panel.style.maxHeight]).toEqual(['calc(100% + 4px)', '346px']);

    // Below 306px, above 346px past the header: up, capped to stay below the header.
    panel = await openWith(450, 'gr');
    expect([panel.style.bottom, panel.style.maxHeight]).toEqual(['calc(100% + 4px)', '346px']);

    scroller.remove();
  });
});
