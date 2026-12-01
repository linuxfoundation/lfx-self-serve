// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, signal, type Signal } from '@angular/core';
import type { ComposerGroupRow, UiButtonSize, UiButtonVariant, UiPopoverAlign } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';

import { ComposerMenuItemDirective } from './composer-menu-item.directive';
import { ComposerMenuComponent } from './composer-menu.component';

/** "Add group" and its menu of the project's groups; groups already added are disabled and checked. */
@Component({
  selector: 'lfx-composer-group-menu',
  imports: [ComposerMenuComponent, ComposerMenuItemDirective, UiButtonComponent],
  templateUrl: './composer-group-menu.component.html',
  host: { class: 'inline-flex' },
})
export class ComposerGroupMenuComponent {
  public readonly options = input.required<ComposerGroupRow[]>();
  public readonly added = input.required<string[]>();
  public readonly variant = input<UiButtonVariant>('tertiary-accent');
  public readonly size = input<UiButtonSize>('small');
  public readonly icon = input<string>('fa-light fa-users');
  public readonly align = input<UiPopoverAlign>('end');
  public readonly testId = input<string>('composer-group-add');

  public readonly pick = output<string>();

  protected readonly open = signal(false);
  protected readonly addedUids: Signal<ReadonlySet<string>> = computed(() => new Set(this.added()));
}
