// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ConnectedPosition } from '@angular/cdk/overlay';
import { UiOption } from '@lfx-one/shared/interfaces';

/**
 * What a uikit option list (select, combobox, multi-select) offers its `lfx-ui-option` rows, plus the dropdown panel positions the lists share.
 */
export abstract class UiOptionHost {
  /** True for a list that holds several values: its rows show a checkbox and an "Only" action instead of a trailing check mark. */
  public readonly multiple?: boolean;
  /** Where the dropdown panel opens: below the trigger, flipping above it when there is no room. */
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];
  /** True when the option is the picked one (`aria-selected`, check mark). */
  public abstract isSelected(option: UiOption): boolean;
  /** True when the option holds the keyboard highlight (`aria-activedescendant`). */
  public abstract isActive(option: UiOption): boolean;
  /** Picks the option. A disabled option is ignored. */
  public abstract pick(option: UiOption): void;
  /** Moves the keyboard highlight to the option, for the pointer. A disabled option is ignored. */
  public abstract highlight(option: UiOption): void;
  /** False while the list filters and the option does not match; the row is hidden. A list that does not filter leaves it out and keeps every row visible. */
  public isVisible?(option: UiOption): boolean;
  /** The part of the option's label to emphasise, as `[start, end)`, or `null` for none. Only a row that shows its plain label is emphasised. */
  public matchRange?(option: UiOption): [number, number] | null;
  /** True when the option cannot be picked right now (a multi-value list at its `maxValues`); its checkbox is disabled but its Only action stays. */
  public isLocked?(option: UiOption): boolean;
  /** Picks this option and drops every other one, for the "Only" action of a multi-value list. A disabled option is ignored. */
  public only?(option: UiOption): void;
}
