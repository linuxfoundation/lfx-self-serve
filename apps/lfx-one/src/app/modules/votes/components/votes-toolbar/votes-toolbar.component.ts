// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, inject, input, linkedSignal, output, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { VOTE_GROUP_FILTER_MAX, VOTE_LABEL, VOTE_MANAGER_SORT_OPTIONS, VOTE_POLL_TYPE_FILTER_OPTIONS, VOTE_SORT_OPTIONS } from '@lfx-one/shared/constants';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { VoteSortOption } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChipGroupComponent } from '@shared/uikit/chip/chip-group.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { debounceTime, filter } from 'rxjs';

/**
 * Toolbar of the redesigned votes list (#6219): Search (`/` focuses it), a searchable Groups multi-select of up to
 * `VOTE_GROUP_FILTER_MAX` groups, Voting type and Sort, then a chip per applied group and voting type with Clear all. Vote managers'
 * Sort menu adds Lowest turnout (#6781).
 * @description Stateless apart from the typed search text: the host owns the filters and passes them back in.
 */
@Component({
  selector: 'lfx-votes-toolbar',
  imports: [UiButtonComponent, UiChipComponent, UiChipGroupComponent, UiMultiSelectComponent, UiOptionComponent, UiSearchInputComponent, UiSelectComponent],
  templateUrl: './votes-toolbar.component.html',
  host: { class: 'flex flex-col gap-[12px]' },
})
export class VotesToolbarComponent {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly searchInput = viewChild.required(UiSearchInputComponent);

  public readonly search = input('');
  public readonly groups = input<readonly string[]>([]);
  /** Group choices; an `All Groups` row (null value) is left out, since no pick means every group. */
  public readonly groupOptions = input<{ label: string; value: string | null }[]>([]);
  public readonly pollType = input<PollType | null>(null);
  public readonly sort = input<VoteSort>(VoteSort.CLOSING_SOONEST);
  /** The viewer manages votes here (#6781): the Sort menu offers Lowest turnout. */
  public readonly manager = input(false);

  /** The typed search, 300ms after typing stops. */
  public readonly searchChange = output<string>();
  public readonly groupsChange = output<string[]>();
  public readonly pollTypeChange = output<PollType | null>();
  public readonly sortChange = output<VoteSort>();
  public readonly clearAll = output<void>();

  protected readonly maxGroups = VOTE_GROUP_FILTER_MAX;
  /** Select value standing for All Voting Types, which the filter keeps as null. */
  protected readonly allTypes = 'all';
  protected readonly pollTypeOptions = VOTE_POLL_TYPE_FILTER_OPTIONS;
  protected readonly sortOptions: Signal<VoteSortOption[]> = computed(() => (this.manager() ? VOTE_MANAGER_SORT_OPTIONS : VOTE_SORT_OPTIONS));
  protected readonly filterLabel = `Filter ${VOTE_LABEL.plural.toLowerCase()}`;
  protected readonly searchLabel = `Search ${VOTE_LABEL.plural.toLowerCase()}`;
  protected readonly sortLabel = `Sort ${VOTE_LABEL.plural.toLowerCase()}`;

  /**
   * The field's text; follows the host's search when it changes there (Clear all), but keeps what was typed while it trims to the host's
   * search, so the host storing `"budget"` for a typed `"budget "` does not delete the space.
   */
  protected readonly searchText = linkedSignal<string, string>({
    source: this.search,
    computation: (search, previous) => (previous !== undefined && previous.value.trim() === search.trim() ? previous.value : search),
  });
  /** The multi-select's own (mutable) copy of the picked groups. */
  protected readonly groupValues: Signal<string[]> = computed(() => [...this.groups()]);
  protected readonly groupChoices: Signal<{ label: string; value: string }[]> = computed(() =>
    this.groupOptions().filter((option): option is { label: string; value: string } => option.value !== null)
  );
  protected readonly pollTypeLabel: Signal<string> = computed(() => this.pollTypeOptions.find((option) => option.value === this.pollType())?.label ?? '');
  protected readonly hasChips: Signal<boolean> = computed(() => this.groups().length > 0 || this.pollType() !== null);

  public constructor() {
    toObservable(this.searchText)
      .pipe(
        debounceTime(300),
        filter((text) => text.trim() !== this.search().trim()),
        takeUntilDestroyed()
      )
      .subscribe((text) => this.searchChange.emit(text));
    // Browser only: afterNextRender never runs on the server.
    afterNextRender(() => {
      const onKeydown = (event: KeyboardEvent): void => this.onDocumentKeydown(event);
      this.document.addEventListener('keydown', onKeydown);
      this.destroyRef.onDestroy(() => this.document.removeEventListener('keydown', onKeydown));
    });
  }

  /** Drops pending typed text when the host clears filters; optionally restores focus when the action removes itself. */
  public resetSearch(focus = false): void {
    this.searchText.set('');
    if (focus) this.searchInput().focus();
  }

  protected onPollTypeChange(value: string | null): void {
    this.pollTypeChange.emit(!value || value === this.allTypes ? null : (value as PollType));
  }

  protected onSortChange(value: string | null): void {
    if (value) this.sortChange.emit(value as VoteSort);
  }

  protected removeGroup(group: string): void {
    this.groupsChange.emit(this.groups().filter((name) => name !== group));
  }

  /** Clear all removes its own chip row, so focus goes to the search. */
  protected onClearAll(): void {
    this.resetSearch();
    this.clearAll.emit();
    this.searchInput().focus();
  }

  /** `/` focuses the search, unless the user is typing in a field, holds a modifier or is inside a dialog or drawer. */
  private onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    // PrimeNG's drawer renders role="complementary", so a modal drawer is matched by its class or aria-modal rather than a dialog role.
    if (
      target?.isContentEditable ||
      target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [aria-modal="true"], .p-drawer')
    )
      return;
    event.preventDefault();
    this.searchInput().focus();
  }
}
