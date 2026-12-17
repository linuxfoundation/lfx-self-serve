// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, inject, Signal, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  IMPERSONATION_EMPTY_TARGET_MESSAGE,
  IMPERSONATION_SEARCH_MIN_LENGTH,
  IMPERSONATION_SELF_MESSAGE,
  IMPERSONATION_TRANSITION_MESSAGES,
} from '@lfx-one/shared/constants';
import { ImpersonationDialogData, ImpersonationPickerRow, ImpersonationSuggestion, RecentImpersonation } from '@lfx-one/shared/interfaces';
import { excludeUserSearchIdentities, resolveImpersonationStartErrorMessage } from '@lfx-one/shared/utils';
import { ImpersonationService } from '@services/impersonation.service';
import { UserService } from '@services/user.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiErrorComponent } from '@shared/uikit/error/error.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { catchError, distinctUntilChanged, map, Observable, of, Subject, switchMap, take, tap, timer } from 'rxjs';

/**
 * Picks a person and starts impersonating them, or, opened from the impersonation banner, switches to another person.
 * @description The field searches by name, email or username. A typed exact email or username can be used as entered when the search lists
 * nobody, since the search can miss an account. Text left in the field before the search returns is kept and settled by its results. Once
 * the request succeeds the page reloads, so the dialog stays open under its loading button.
 */
@Component({
  selector: 'lfx-impersonation-dialog',
  imports: [UiAvatarComponent, UiButtonComponent, UiComboboxComponent, UiErrorComponent, UiModalComponent, UiOptionComponent],
  templateUrl: './impersonation-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImpersonationDialogComponent {
  private readonly impersonationService = inject(ImpersonationService);
  private readonly userService = inject(UserService);
  private readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly data = inject<ImpersonationDialogData | null>(DIALOG_DATA, { optional: true });

  // True when opened from the impersonation banner to swap the active target rather than start a session.
  protected readonly switching = Boolean(this.data?.switching);
  protected readonly heading = this.switching ? 'Switch User' : 'Impersonate User';
  protected readonly actionLabel = this.switching ? 'Switch User' : 'Start Impersonation';
  protected readonly description = this.switching
    ? 'Search for the user you want to switch to by name, email, or username, or enter their exact email or username.'
    : 'Search for the user you want to view the app as by name, email, or username, or enter their exact email or username.';

  /** True while the start request runs; the dialog cannot close meanwhile (its close predicate), as the page reloads once it is done. */
  public readonly loading = signal(false);
  protected readonly loadingMessage: Signal<string> = computed(() =>
    this.loading() ? IMPERSONATION_TRANSITION_MESSAGES[this.switching ? 'switching' : 'starting'] : ''
  );
  protected readonly error = signal('');
  // The admin and, while switching, the current target are left out of the recents, as the server leaves them out
  // of the directory results: picking either is pointless, and the target would only be refused as already impersonated.
  private readonly recentImpersonations: RecentImpersonation[] = this.withoutOwnIdentities(this.impersonationService.getRecentImpersonations());

  /** The trimmed text typed in the field, as the combobox reports it. */
  protected readonly query = signal('');
  private readonly query$ = new Subject<string>();
  protected readonly searching = signal(false);
  private readonly suggestions: Signal<ImpersonationSuggestion[]> = toSignal(
    this.query$.pipe(
      distinctUntilChanged(),
      switchMap((query) => this.findSuggestions(query))
    ),
    { initialValue: this.recentImpersonations as ImpersonationSuggestion[] }
  );
  // No rows while a search runs: the previous query's people would otherwise stay pickable, with Enter or a click, under text they no
  // longer match.
  protected readonly rows: Signal<ImpersonationPickerRow[]> = computed(() => {
    if (this.searching()) return [];
    const query = this.query().toLowerCase();
    return this.suggestions().map((person) => {
      const label = this.labelOf(person);
      const start = query ? label.toLowerCase().indexOf(query) : -1;
      const labelParts =
        start < 0
          ? { before: label, match: '', after: '' }
          : { before: label.slice(0, start), match: label.slice(start, start + query.length), after: label.slice(start + query.length) };
      return { person, label, labelParts };
    });
  });
  // The field takes typed text as its value only while the list has nobody to pick, so Enter on a listed person picks the person, and not
  // while a search runs, so an early Enter cannot turn a name into an exact username. Text already kept as the value goes on showing.
  protected readonly offerTyped: Signal<boolean> = computed(() => (!this.searching() && this.rows().length === 0) || (!!this.value() && !this.picked()));

  /** The combobox value: a listed person's `targetUser`, or the exact text typed when the list had nobody or kept by `onFieldLeave`. */
  protected readonly value = signal<string | null>(null);
  // The person picked from the list. Kept apart from the list, which changes with every search, so the hint and the start request
  // still have them while the admin types again.
  protected readonly picked = signal<ImpersonationSuggestion | null>(null);
  // Text kept while a search runs may be a name, which must not be sent as an exact username, so it waits for the results. An email cannot
  // be mistaken for a name.
  protected readonly canSubmit: Signal<boolean> = computed(() => {
    if (this.picked()) return true;
    const typed = this.value()?.trim();
    return !!typed && (!this.searching() || typed.includes('@'));
  });

  private readonly combobox = viewChild(UiComboboxComponent);
  private readonly options = viewChildren(UiOptionComponent);

  public constructor() {
    // The combobox highlights the first row as the text changes, before the search has replaced the rows, so nothing would be
    // highlighted once they arrive. Highlight the first person then, so Enter picks a single match.
    afterRenderEffect(() => {
      const options = this.options();
      const combobox = this.combobox();
      if (!combobox || !this.query() || options.length === 0) return;
      untracked(() => {
        if (!options.some((option) => combobox.isActive(option.item))) combobox.highlight(options[0].item);
      });
    });
  }

  /** Opens the dialog; while the request runs it cannot be closed. */
  public static open(modal: UiModalService, switching = false): DialogRef<boolean, ImpersonationDialogComponent> {
    return modal.open<boolean, ImpersonationDialogData, ImpersonationDialogComponent>(
      ImpersonationDialogComponent,
      { data: { switching }, autoFocus: '[data-testid=ui-combobox-input]' },
      { closePredicate: (_result, _config, dialog) => !(dialog instanceof ImpersonationDialogComponent && dialog.loading()) }
    );
  }

  public submit(): void {
    if (this.loading()) return;
    // A pick sends its username (`targetUser`); otherwise the typed text is sent as entered, for the exchange to resolve as an exact
    // email or username. An unknown user is refused by the start request.
    const person = this.picked();
    const target = person?.targetUser ?? this.value()?.trim() ?? '';
    if (!target) {
      this.error.set(IMPERSONATION_EMPTY_TARGET_MESSAGE);
      return;
    }

    if (!person && this.isOwnIdentity(target)) {
      this.error.set(IMPERSONATION_SELF_MESSAGE);
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.impersonationService
      .startImpersonation(target, this.switching)
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          this.impersonationService.addRecentImpersonation({
            targetUser: target,
            email: response.targetUser.email,
            username: response.targetUser.username,
            name: response.targetUser.name,
            picture: response.targetUser.picture,
          });
          // Left open, under its loading button, until the reload unloads the page: closing it here would drop the loading UI for the whole reload.
          window.location.reload();
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(resolveImpersonationStartErrorMessage(err.error?.code));
        },
      });
  }

  protected close(): void {
    this.dialogRef.close(false);
  }

  protected onQueryChange(query: string): void {
    this.query.set(query);
    // Editing the text abandons a pick, and text typed earlier and kept as the value is replaced by the new text, so Start never
    // sends a person or text the field no longer shows.
    const person = this.picked();
    if (person && query === this.labelOf(person)) return;
    this.picked.set(null);
    if (this.value() !== null) this.value.set(null);
    this.query$.next(query);
  }

  protected onValueChange(value: string | null): void {
    this.value.set(value);
    // Typed text becomes the value only while nobody is listed, so a value naming a listed person is a pick. Rows are keyed by
    // `targetUser`, what the start request sends: a recent reached by an exact email can have no username.
    this.picked.set(this.rows().find((row) => row.person.targetUser === value)?.person ?? null);
    this.error.set('');
  }

  // The combobox drops text nobody picked when focus leaves it. While a search runs there is nobody to pick yet, so keep the text for
  // `settleKeptText`.
  protected onFieldLeave(): void {
    if (this.searching() && this.query()) this.onValueChange(this.query());
  }

  // The open list keeps Enter for itself (it picks the highlighted row). With the list closed, Enter starts what the field holds.
  protected onEnter(): void {
    if (this.canSubmit()) this.submit();
  }

  protected labelOf(person: ImpersonationSuggestion): string {
    // Name first, falling back to what is known, so a row never shows a blank for a person with no name on record.
    return person.name || person.username || person.email;
  }

  /**
   * What the picker offers for a typed query: matching recents first, then everyone with an LFID that the search finds by username,
   * email or name. Fewer characters than the search needs only filters the recents. The search runs as the signed-in admin (the route
   * also leaves the admin and the current target out) and returns only people with a username, since an impersonation target needs one.
   * A failed search falls back to the recents alone.
   */
  private findSuggestions(query: string): Observable<ImpersonationSuggestion[]> {
    const term = query.toLowerCase();
    const recents = this.recentImpersonations.filter(
      (entry) =>
        !term ||
        entry.email.toLowerCase().includes(term) ||
        entry.username.toLowerCase().includes(term) ||
        (entry.name?.toLowerCase().includes(term) ?? false) ||
        entry.targetUser.toLowerCase().includes(term)
    );

    if (term.length < IMPERSONATION_SEARCH_MIN_LENGTH) {
      this.searching.set(false);
      return of(recents);
    }

    this.searching.set(true);
    // Waits 250ms first; the next query's switchMap cancels the wait, so only the last of rapid edits reaches the search.
    return timer(250).pipe(
      switchMap(() => this.impersonationService.searchUsers(query)),
      map((found) => {
        const listed = new Set(recents.map((entry) => entry.username.toLowerCase()));
        return [...recents, ...found.filter((person) => !listed.has(person.username.toLowerCase()))];
      }),
      catchError(() => of(recents)),
      tap((people) => {
        this.searching.set(false);
        this.settleKeptText(people);
      })
    );
  }

  // Text kept by `onFieldLeave` meets the results: a listed person's exact email or username becomes a pick, so the field names them and
  // shows their details. Otherwise, with people listed, only an email is kept: other text is most likely a name, to be picked from them.
  private settleKeptText(people: ImpersonationSuggestion[]): void {
    const kept = this.value()?.trim().toLowerCase();
    if (!kept || this.picked()) return;

    const match = people.find((person) => [person.targetUser, person.username, person.email].some((identity) => identity.toLowerCase() === kept));
    if (match) {
      this.picked.set(match);
      this.value.set(match.targetUser);
    } else if (people.length > 0 && !kept.includes('@')) {
      this.value.set(null);
    }
  }

  private withoutOwnIdentities(recents: RecentImpersonation[]): RecentImpersonation[] {
    return excludeUserSearchIdentities(recents, this.ownIdentities());
  }

  // True when the entered text is the real admin's own username or email. Not the current target: while switching,
  // typing the target is left for the server to refuse with its already-impersonating 409.
  private isOwnIdentity(text: string): boolean {
    const entered = text.trim().toLowerCase();
    const user = this.userService.user();
    // The impersonator carries no username, so while switching only the admin's email can be matched.
    const admin = this.switching
      ? { username: undefined, email: this.userService.impersonator()?.email }
      : { username: user?.['https://sso.linuxfoundation.org/claims/username'], email: user?.email };

    return [admin.username, admin.email].some((value) => !!value && value.trim().toLowerCase() === entered);
  }

  private ownIdentities(): { username?: string | null; email?: string | null }[] {
    // Not impersonating, the signed-in user is the admin. While switching it is the current target, and the admin is the impersonator.
    const user = this.userService.user();
    const identities = [{ username: user?.['https://sso.linuxfoundation.org/claims/username'], email: user?.email }];
    if (this.switching) {
      identities.push({ username: undefined, email: this.userService.impersonator()?.email });
    }

    return identities;
  }
}
