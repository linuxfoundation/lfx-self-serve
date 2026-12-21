// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import { afterRenderEffect, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, type Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { LfAccountBadgeComponent } from '@components/lf-account-badge/lf-account-badge.component';
import {
  COMPOSER_GUEST_LOOKUP_LIMIT,
  PEOPLE_SEARCH_EMPTY_ADD_BY_EMAIL,
  PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE,
  PEOPLE_SEARCH_MEETINGS_HELP,
  PEOPLE_SEARCH_UNLINKED_NOTE,
} from '@lfx-one/shared/constants';
import type { ComposerGuestChip, ComposerGuestOption, ComposerMenuPlacement, NamedEmailAddress, UserSearchResult } from '@lfx-one/shared/interfaces';
import {
  avatarInitials,
  composeFullName,
  composerMenuPlacement,
  formatPeopleSearchEmptyTitle,
  hasLfAccount,
  isValidEmail,
  parseNamedEmailList,
  rankUserSearchResults,
  splitDisplayName,
} from '@lfx-one/shared/utils';
import { SearchService } from '@services/search.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { catchError, debounceTime, distinctUntilChanged, map, mergeMap, of, Subject, switchMap } from 'rxjs';

/**
 * The composer's guests field: people picked from the directory and typed or pasted addresses collect as chips, and Add guests hands the
 * valid ones to the page. It never touches the guest list itself; the page adds what `guestsAdd` emits.
 */
@Component({
  selector: 'lfx-composer-guests-input',
  imports: [LfAccountBadgeComponent, UiAvatarComponent, UiBadgeComponent, UiButtonComponent, UiCheckboxComponent, UiChipComponent],
  templateUrl: './composer-guests-input.component.html',
  host: {
    class: 'block min-w-0',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(window:resize)': 'place()',
  },
})
export class ComposerGuestsInputComponent {
  private readonly searchService = inject(SearchService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly baseId = inject(_IdGenerator).getId('composer-guests-input-');
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly textInput = viewChild.required<ElementRef<HTMLInputElement>>('textInput');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** Lowercased emails already on the meeting: shown as invited and skipped when typed or pasted. */
  public readonly invitedEmails = input<ReadonlySet<string>>(new Set());
  public readonly ariaLabel = input<string>('Search and add guests');
  public readonly inputId = input<string>('composer-guest-search');
  public readonly addLabel = input<string>('Add guests');
  /** Shown on people already on the list. */
  public readonly addedLabel = input<string>('Invited');
  public readonly placeholderText = input<string>('Search and add people...');
  public readonly manualLabel = input<string>('Add guest manually');

  /** The valid chips, plus any valid addresses still in the text, when Add guests is pressed. */
  public readonly guestsAdd = output<ComposerGuestChip[]>();
  public readonly manualEntry = output<void>();

  protected readonly hintId = `${this.baseId}-hint`;
  protected readonly panelId = `${this.baseId}-panel`;
  protected readonly query = signal('');
  protected readonly chips = signal<ComposerGuestChip[]>([]);
  protected readonly open = signal(false);
  /** The highlighted row, moved by the arrow keys only, so Enter keeps its own meaning while you type. -1 is none. */
  protected readonly activeIndex = signal(-1);
  protected readonly placement = signal<ComposerMenuPlacement>({ up: false, maxHeight: 360 });
  /** Shared people-search copy for the rows' unlinked notes and the no-results state (#7346). */
  protected readonly unlinkedNote = PEOPLE_SEARCH_UNLINKED_NOTE;
  protected readonly emptyNoAccountNote = PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE;
  protected readonly emptyAddByEmail = PEOPLE_SEARCH_EMPTY_ADD_BY_EMAIL;

  private readonly term: Signal<string> = computed(() => this.query().trim());
  private readonly search: Signal<{ term: string; users: UserSearchResult[] }> = this.initSearch();
  protected readonly searching: Signal<boolean> = computed(() => this.term().length >= 2 && this.search().term !== this.term());
  private readonly chipEmails: Signal<Set<string>> = computed(() => new Set(this.chips().map((chip) => chip.email.toLowerCase())));
  protected readonly options: Signal<ComposerGuestOption[]> = this.initOptions();
  /** The typed text, offered as a chip while it is one valid address that isn't listed, invited or already in the field. */
  protected readonly useText: Signal<string> = computed(() => {
    const term = this.term();
    const entries = parseNamedEmailList(term);
    // One address, bare or named ("Name <address>").
    const email = entries.length === 1 && isValidEmail(entries[0].email) ? entries[0].email : '';
    const listed = this.options().some((option) => option.email.toLowerCase() === email.toLowerCase());
    return email && !listed && this.isNew(email) ? term : '';
  });
  /** The no-results title, echoing the typed query. */
  protected readonly emptyTitle: Signal<string> = computed(() => formatPeopleSearchEmptyTitle(this.query()));
  protected readonly noResults: Signal<boolean> = computed(
    () => this.term().length >= 2 && !this.searching() && !this.useText() && this.options().length === 0
  );
  protected readonly panelOpen: Signal<boolean> = computed(
    () => this.open() && (!!this.useText() || this.options().length > 0 || this.searching() || this.noResults())
  );
  /** Rows before the people: the Use row when it shows. */
  protected readonly rowOffset: Signal<number> = computed(() => (this.useText() ? 1 : 0));
  protected readonly rowCount: Signal<number> = computed(() => this.rowOffset() + this.options().length);
  protected readonly activeId: Signal<string | null> = computed(() => (this.panelOpen() && this.activeIndex() >= 0 ? this.rowId(this.activeIndex()) : null));
  protected readonly hasInvalid: Signal<boolean> = computed(() => this.chips().some((chip) => chip.kind === 'invalid'));
  protected readonly canAdd: Signal<boolean> = computed(
    () => this.chips().some((chip) => chip.kind !== 'invalid') || this.typedEntries().some((entry) => isValidEmail(entry.email) && this.isNew(entry.email))
  );
  protected readonly placeholder: Signal<string> = computed(() => (this.chips().length ? '' : this.placeholderText()));
  protected readonly hint: Signal<string> = computed(() =>
    this.hasInvalid()
      ? 'Fix or remove the emails marked in red. Click one to edit it.'
      : `${PEOPLE_SEARCH_MEETINGS_HELP} Select people, or type/paste emails separated by commas.`
  );

  private readonly typedEntries: Signal<NamedEmailAddress[]> = computed(() => (this.term().includes('@') ? parseNamedEmailList(this.term()) : []));
  private readonly lookups = new Subject<string>();

  public constructor() {
    // A pasted or typed address that turns out to be a directory person becomes that person's chip.
    this.lookups
      .pipe(
        mergeMap(
          (email) =>
            this.searchService.searchUsers(email, 'v1_meeting_registrant').pipe(
              map((users) => users.find((user) => user.email?.toLowerCase() === email.toLowerCase()) ?? null),
              catchError(() => of(null))
            ),
          4
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((user) => {
        if (user) {
          this.chips.update((chips) =>
            chips.map((chip) => (chip.kind === 'email' && chip.email.toLowerCase() === user.email.toLowerCase() ? personChip(user) : chip))
          );
        }
      });

    // The field grows with its chips, so the room left for the list changes with them.
    afterRenderEffect(() => {
      this.chips();
      if (this.panelOpen()) {
        this.place();
      }
    });
  }

  /** Puts chips back in the field, such as guests whose names were not given. */
  public restore(chips: ComposerGuestChip[]): void {
    const present = this.chipEmails();
    this.chips.update((current) => [...current, ...chips.filter((chip) => !present.has(chip.email.toLowerCase()))]);
  }

  protected rowId(index: number): string {
    return `${this.baseId}-row-${index}`;
  }

  protected onFieldClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('button')) return;
    this.textInput().nativeElement.focus();
    this.openPanel();
  }

  protected onFocus(): void {
    this.openPanel();
  }

  protected onInput(value: string): void {
    // Mobile keyboards and autofill insert separators with no keydown, so split here too, keeping the fragment after the last one.
    const last = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'));
    if (last >= 0 && value.slice(0, last).includes('@')) {
      this.tokenize(value.slice(0, last));
      value = value.slice(last + 1).trimStart();
      this.textInput().nativeElement.value = value;
    }
    this.query.set(value);
    this.activeIndex.set(-1);
    this.openPanel();
  }

  protected onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        this.moveActive(event);
        return;
      case 'Escape':
        if (this.panelOpen()) {
          // The dialog closes on Escape too; only the list should.
          event.preventDefault();
          event.stopPropagation();
          this.closePanel();
        }
        return;
      case 'Backspace':
        if (!this.query() && this.chips().length) {
          this.chips.update((chips) => chips.slice(0, -1));
        }
        return;
      case ',':
      case ';':
        if (this.term().includes('@')) {
          event.preventDefault();
          this.tokenize(this.query());
        }
        return;
      case 'Enter':
        event.preventDefault();
        this.onEnter();
        return;
    }
  }

  protected onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.includes('@')) return;
    event.preventDefault();
    // A paste over a selection replaces it; at the caret it is a new entry beside what was typed.
    const input = this.textInput().nativeElement;
    const value = this.query();
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    const glue = start === end ? ' ' : '';
    this.tokenize(value.slice(0, start) + glue + text + glue + value.slice(end));
    this.openPanel();
  }

  protected onUse(): void {
    this.tokenize(this.useText());
  }

  protected onToggle(option: ComposerGuestOption): void {
    if (option.invited) return;
    const email = option.email.toLowerCase();
    this.chips.update((chips) => (option.selected ? chips.filter((chip) => chip.email.toLowerCase() !== email) : [...chips, option.chip]));
  }

  protected onRemoveChip(chip: ComposerGuestChip): void {
    this.chips.update((chips) => chips.filter((candidate) => candidate !== chip));
    this.textInput().nativeElement.focus();
  }

  /** An invalid chip goes back into the text to be fixed. */
  protected onEditChip(chip: ComposerGuestChip): void {
    // Addresses already typed become chips first, so the edit doesn't overwrite them.
    if (this.term().includes('@')) {
      this.tokenize(this.query());
    }
    this.chips.update((chips) => chips.filter((candidate) => candidate !== chip));
    this.query.set(chip.email);
    this.textInput().nativeElement.focus();
  }

  protected onAdd(): void {
    if (this.term().includes('@')) {
      this.tokenize(this.query());
    }
    const valid = this.chips().filter((chip) => chip.kind !== 'invalid');
    if (!valid.length) return;
    this.chips.update((chips) => chips.filter((chip) => chip.kind === 'invalid'));
    this.closePanel();
    this.guestsAdd.emit(valid);
  }

  protected onManualEntry(): void {
    this.closePanel();
    this.manualEntry.emit();
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.host.nativeElement.contains(next)) {
      this.closePanel();
    }
  }

  protected onDocumentPointerDown(event: PointerEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.closePanel();
    }
  }

  /** Opens down, or up when there is more room above, capped to the room between the step header and the bottom of the scrolling area. */
  protected place(): void {
    if (!this.open()) return;
    const field = this.field().nativeElement.getBoundingClientRect();
    const scroller = this.host.nativeElement.closest<HTMLElement>('[data-composer-menu-bounds]');
    const area = scroller?.getBoundingClientRect() ?? { top: 0, bottom: this.document.defaultView?.innerHeight ?? 0 };
    const header = scroller?.querySelector<HTMLElement>('[data-composer-menu-top]')?.getBoundingClientRect();
    const next = composerMenuPlacement(field, { top: Math.max(area.top, header?.bottom ?? area.top), bottom: area.bottom }, 360);
    const current = this.placement();
    if (current.up !== next.up || current.maxHeight !== next.maxHeight) {
      this.placement.set(next);
    }
  }

  private onEnter(): void {
    const index = this.activeIndex();
    if (this.panelOpen() && index >= 0) {
      if (this.useText() && index === 0) {
        this.onUse();
        return;
      }
      const option = this.options()[index - this.rowOffset()];
      if (option) this.onToggle(option);
      return;
    }
    if (this.term().includes('@')) {
      this.tokenize(this.query());
      return;
    }
    if (!this.term()) {
      this.onAdd();
    }
  }

  private moveActive(event: KeyboardEvent): void {
    event.preventDefault();
    this.openPanel();
    const count = this.rowCount();
    if (!count) return;
    const current = this.activeIndex();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    // From no highlight, Up starts at the last row.
    const next = current < 0 && step < 0 ? count - 1 : (current + step + count) % count;
    this.activeIndex.set(next);
    // Scrolls the list only: scrollIntoView would also scroll the form behind it.
    const panel = this.panel()?.nativeElement;
    const row = panel?.querySelector<HTMLElement>(`#${CSS.escape(this.rowId(next))}`);
    if (panel && row) {
      if (row.offsetTop < panel.scrollTop) panel.scrollTop = row.offsetTop;
      else if (row.offsetTop + row.offsetHeight > panel.scrollTop + panel.clientHeight) panel.scrollTop = row.offsetTop + row.offsetHeight - panel.clientHeight;
    }
  }

  /** Turns every address in `text` into a chip, skipping the invited and the ones already in the field, and clears the text. */
  private tokenize(text: string): void {
    const invited = this.invitedEmails();
    const seen = new Set(this.chipEmails());
    const known = new Map(this.search().users.map((user) => [user.email?.toLowerCase(), user]));
    const added: ComposerGuestChip[] = [];

    for (const entry of parseNamedEmailList(text)) {
      const email = entry.email.toLowerCase();
      if (invited.has(email) || seen.has(email)) continue;
      seen.add(email);
      const user = known.get(email);
      added.push(user ? personChip(user) : emailChip(entry));
    }

    this.chips.update((chips) => [...chips, ...added]);
    this.query.set('');
    this.activeIndex.set(-1);
    // Capped so a huge paste can't flood the directory; the rest stay email chips.
    added
      .filter((chip) => chip.kind === 'email')
      .slice(0, COMPOSER_GUEST_LOOKUP_LIMIT)
      .forEach((chip) => this.lookups.next(chip.email));
  }

  private openPanel(): void {
    if (!this.open()) {
      this.open.set(true);
      this.place();
    }
  }

  private closePanel(): void {
    this.open.set(false);
    this.activeIndex.set(-1);
  }

  private isNew(email: string): boolean {
    const key = email.trim().toLowerCase();
    return !this.invitedEmails().has(key) && !this.chipEmails().has(key);
  }

  private initSearch(): Signal<{ term: string; users: UserSearchResult[] }> {
    const results$ = toObservable(this.term).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((term) =>
        term.length < 2
          ? of({ term, users: [] })
          : this.searchService.searchUsers(term, 'v1_meeting_registrant').pipe(
              map((users) => ({ term, users: rankUserSearchResults(users, term) })),
              catchError(() => of({ term, users: [] }))
            )
      )
    );
    return toSignal(results$, { initialValue: { term: '', users: [] } });
  }

  private initOptions(): Signal<ComposerGuestOption[]> {
    return computed(() => {
      const invited = this.invitedEmails();
      const picked = this.chipEmails();
      return this.search()
        .users.filter((user) => !!user.email)
        .map((user) => {
          const chip = personChip(user);
          const email = user.email.toLowerCase();
          const isInvited = invited.has(email);
          return {
            email: user.email,
            name: chip.label,
            subline: [user.email, user.organization?.name].filter(Boolean).join(' · '),
            initials: chip.initials,
            invited: isInvited,
            selected: isInvited || picked.has(email),
            lfAccount: hasLfAccount(user),
            chip,
          };
        });
    });
  }
}

function personChip(user: UserSearchResult): ComposerGuestChip {
  return {
    kind: 'person',
    email: user.email,
    first_name: user.first_name ?? '',
    last_name: user.last_name ?? '',
    job_title: user.job_title || null,
    org_name: user.organization?.name || null,
    username: user.username || null,
    label: composeFullName(user.first_name, user.last_name) || user.email,
    initials: avatarInitials(user.first_name, user.last_name, user.email),
  };
}

function emailChip(entry: NamedEmailAddress): ComposerGuestChip {
  const [first, last] = splitDisplayName(entry.name);
  return {
    kind: isValidEmail(entry.email) ? 'email' : 'invalid',
    email: entry.email,
    first_name: first ?? '',
    last_name: last ?? '',
    job_title: null,
    org_name: null,
    username: null,
    label: entry.email,
    initials: avatarInitials(first, last, entry.email),
  };
}
