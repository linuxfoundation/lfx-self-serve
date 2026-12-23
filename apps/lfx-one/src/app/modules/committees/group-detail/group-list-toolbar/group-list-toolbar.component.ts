// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, model, output, Signal, TemplateRef } from '@angular/core';
import { GROUPS_HOME_FILTERS_PANEL_WIDTH } from '@lfx-one/shared/constants';
import { GroupListFilterChip, GroupListToolbarView, UiPopoverContext } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChipGroupComponent } from '@shared/uikit/chip/chip-group.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiSwitchOptionComponent } from '@shared/uikit/switch/switch-option.component';
import { UiSwitchComponent } from '@shared/uikit/switch/switch.component';

/**
 * Toolbar above a list tab of the redesigned group page (Members, Meetings, Votes, Surveys, Documents).
 * @description Row one is the view switch, which turns into a dropdown when it doesn't fit, and the tab's icon actions.
 * Row two is the search and a Filters button whose popover holds the tab's own fields. Applied filters show as chips below.
 *
 * - `views` and `[(view)]`: the switch options; a `count` reads "Active 3" in the switch and "Active (3)" in the dropdown.
 * - `searchPlaceholder` and `[(search)]`: the search field; an empty placeholder hides it.
 * - `filters`: an `<ng-template>` with the filter fields; null hides the button. Apply each change at once.
 *   `filterCount` badges the button and shows Reset Filters, which emits `filtersReset`. `chips` emit `chipRemoved` with their key.
 * - Icon actions: project `lfx-ui-button`s in an `<ng-container toolbarActions>`, `iconOnly` and a tooltip. The main Add/Create one is
 *   `secondary-accent`, the others `secondary`; Import members uses `fa-light fa-file-arrow-up`.
 */
@Component({
  selector: 'lfx-group-list-toolbar',
  imports: [
    NgTemplateOutlet,
    UiBadgeComponent,
    UiButtonComponent,
    UiChipComponent,
    UiChipGroupComponent,
    UiSearchInputComponent,
    UiSwitchComponent,
    UiSwitchOptionComponent,
  ],
  templateUrl: './group-list-toolbar.component.html',
  host: { class: 'flex flex-col gap-[16px]', 'data-testid': 'group-list-toolbar' },
})
export class GroupListToolbarComponent {
  /** Names the switch and its dropdown, such as "Members view". */
  public readonly viewLabel = input.required<string>();
  public readonly views = input<GroupListToolbarView[]>([]);
  public readonly searchPlaceholder = input<string>('');
  public readonly filters = input<TemplateRef<unknown> | null>(null);
  public readonly filterCount = input<number>(0);
  public readonly chips = input<GroupListFilterChip[]>([]);

  public readonly view = model<string | null>(null);
  public readonly search = model<string>('');

  public readonly filtersReset = output<void>();
  public readonly chipRemoved = output<string>();

  protected readonly panelWidth = GROUPS_HOME_FILTERS_PANEL_WIDTH;
  protected readonly filtersLabel: Signal<string> = computed(() => (this.filterCount() ? `Filters, ${this.filterCount()} applied` : 'Filters'));

  protected reset(context: UiPopoverContext): void {
    this.filtersReset.emit();
    context.close();
  }
}
