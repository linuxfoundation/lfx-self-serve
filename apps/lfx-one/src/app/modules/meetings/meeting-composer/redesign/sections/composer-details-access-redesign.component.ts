// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { Component, computed, inject, signal, type Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { LfAccountBadgeComponent } from '@components/lf-account-badge/lf-account-badge.component';
import {
  MEETING_COMPOSER_JOIN_ICONS,
  MEETING_COMPOSER_VISIBILITY_ICONS,
  MEETING_TITLE_MAX_LENGTH,
  PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE,
  PEOPLE_SEARCH_EMPTY_PREFIX,
  PEOPLE_SEARCH_MIN_QUERY_HINT,
  PEOPLE_SEARCH_UNLINKED_MARKER,
} from '@lfx-one/shared/constants';
import type { PeopleSearchRow } from '@lfx-one/shared/interfaces';
import { hasLfAccount, rankUserSearchResults } from '@lfx-one/shared/utils';
import { FullNamePipe } from '@pipes/full-name.pipe';
import { SearchService } from '@services/search.service';
import { controlValueSignal } from '@shared/utils/form-control-signals.util';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChoiceboxGroupComponent } from '@shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '@shared/uikit/choicebox/choicebox.component';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { debounceTime, finalize, map, Observable, of, switchMap, tap } from 'rxjs';

import { MeetingComposerFormService } from '../../meeting-composer-form.service';
import { ComposerDetailsAccessComponent } from '../../sections/composer-details-access.component';

/**
 * Details & Access section of the redesigned meeting composer.
 * @description Extends the drawer's section so inputs, validation signals, YouTube title rules and type options stay shared.
 * Adds its own organizer directory search (picked person shown as a removable chip) and maps the boolean join restriction
 * onto the string-valued choicebox group.
 */
@Component({
  selector: 'lfx-composer-details-access-redesign',
  imports: [
    NgClass,
    FullNamePipe,
    LfAccountBadgeComponent,
    ReactiveFormsModule,
    UiAvatarComponent,
    UiButtonComponent,
    UiChoiceboxGroupComponent,
    UiChoiceboxComponent,
    UiComboboxComponent,
    UiInputComponent,
    UiOptionComponent,
    UiSelectComponent,
  ],
  templateUrl: './composer-details-access-redesign.component.html',
})
export class ComposerDetailsAccessRedesignComponent extends ComposerDetailsAccessComponent {
  private readonly searchService = inject(SearchService);
  private readonly composerForm = inject(MeetingComposerFormService);

  protected readonly isEditMode = this.composerForm.isEditMode;
  protected readonly visibilityIcons = MEETING_COMPOSER_VISIBILITY_ICONS;
  protected readonly joinIcons = MEETING_COMPOSER_JOIN_ICONS;
  protected readonly organizerQuery = signal('');
  /** True while the organizer chip gives way to the search box without changing who is stored. */
  protected readonly organizerSearching = signal(false);
  protected readonly organizerLoading = signal(false);
  protected readonly organizerResults: Signal<PeopleSearchRow[]> = this.initOrganizerResults();
  /**
   * True while the typed organizer query is under the search pipeline's two-character floor, which the combobox
   * cannot see: it derives emptiness from the option list alone, so without this the panel would claim no one
   * matches — and that this says nothing about an LF account — for a search that never left the browser (#7346).
   */
  protected readonly organizerTooShort: Signal<boolean> = computed(() => this.organizerQuery().trim().length < 2);
  /**
   * Shared people-search copy (#7346). Below the floor the panel asks for more characters instead. Above it, the
   * combobox has no add-by-email path, so its empty state is the title and the no-account note only, and an
   * unlinked row carries the marker without the add-by-email remedy; the placeholder comes from the parent section.
   */
  protected readonly organizerEmptyText: Signal<string> = computed(() =>
    this.organizerTooShort() ? PEOPLE_SEARCH_MIN_QUERY_HINT : PEOPLE_SEARCH_EMPTY_PREFIX
  );
  protected readonly organizerEmptyHint: Signal<string> = computed(() => (this.organizerTooShort() ? '' : PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE));
  protected readonly unlinkedNote = PEOPLE_SEARCH_UNLINKED_MARKER;

  protected readonly ownerName = controlValueSignal<string>(this.form, 'ownerName');
  protected readonly ownerEmail = controlValueSignal<string>(this.form, 'ownerEmail');
  protected readonly showOrganizerChip: Signal<boolean> = computed(() => !this.organizerSearching() && !!(this.ownerName() || this.ownerEmail()));
  /** Shown in both states; the search help sits on the combobox instead, since the chip state has no search box (#7346). */
  protected readonly organizerHint: Signal<string> = computed(() =>
    this.isEditMode() ? 'Leave empty to keep the current organizer.' : 'Defaults to the meeting creator.'
  );

  /** The native cap: YouTube's limit while uploads are on, otherwise the composer's own 150. */
  protected readonly titleInputMaxlength: Signal<number> = computed(() => this.titleMaxlength() ?? MEETING_TITLE_MAX_LENGTH);
  protected readonly titleError: Signal<string> = this.initTitleError();
  protected readonly meetingTypeError: Signal<string> = computed(() => (this.meetingTypeRequiredError() ? 'Meeting type is required' : ''));
  protected readonly restrictedChoice: Signal<string | null> = computed(() => {
    const restricted = this.selectedRestricted();
    return restricted === null ? null : String(restricted);
  });

  protected setRestricted(value: string | null): void {
    const control = this.form().get('restricted');
    control?.setValue(value === 'true');
    control?.markAsDirty();
  }

  protected pickOrganizer(uid: string | null): void {
    const user = this.organizerResults().find((result) => result.uid === uid);
    if (!user) {
      return;
    }

    const form = this.form();
    form.get('ownerEmail')?.setValue(user.email || null);
    form.get('ownerUsername')?.setValue(user.username || null);
    this.handleOwnerSelection(user);
    form.get('ownerName')?.markAsDirty();
    this.organizerQuery.set('');
    this.organizerSearching.set(false);
  }

  /** Create empties the organizer; edit restores the stored one and opens search, since upstream cannot remove an owner. */
  protected removeOrganizer(): void {
    this.clearOwnerSelection();
    if (this.savedOwner()) {
      this.organizerSearching.set(true);
    }
  }

  private initTitleError(): Signal<string> {
    return computed(() => {
      if (this.titleRequiredError()) {
        return 'Meeting title is required';
      }

      if (!this.titleMaxlengthError()) {
        return '';
      }

      return this.titleMaxlength() === null
        ? `Meeting title cannot exceed ${MEETING_TITLE_MAX_LENGTH} characters.`
        : `Meeting title cannot exceed ${this.youtubeTitleLimit} characters while YouTube uploads are enabled.`;
    });
  }

  private initOrganizerResults(): Signal<PeopleSearchRow[]> {
    return toSignal(
      toObservable(this.organizerQuery).pipe(
        tap((query) => this.organizerLoading.set(query.trim().length >= 2)),
        debounceTime(250),
        switchMap((query): Observable<PeopleSearchRow[]> => {
          const term = query.trim();
          if (term.length < 2) {
            this.organizerLoading.set(false);
            return of([]);
          }

          // Set here, after switchMap has finalized the request this one replaces.
          this.organizerLoading.set(true);
          // SearchService already maps a failed request to an empty list.
          return this.searchService.searchUsers(term, 'committee_member').pipe(
            map((users) =>
              rankUserSearchResults(users, term)
                .slice(0, 6)
                .map((user) => ({ ...user, lfAccount: hasLfAccount(user) }))
            ),
            finalize(() => this.organizerLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }
}
