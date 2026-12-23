// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, Directive, inject, OnInit, Signal } from '@angular/core';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

/**
 * The Account & Settings row menu panel (#6498): a 4px-padded panel with a 12px radius, a hairline edge and a soft drop shadow,
 * at least 200px wide. Only the Identities and Email settings row menus take it; every other `lfx-ui-menu` keeps its own look.
 */
@Directive({
  selector: 'lfx-ui-menu[lfxAccountMenu]',
  host: {
    // Important: these replace the uikit panel's own padding, radius, width and shadow.
    class:
      '!w-auto !min-w-[200px] !rounded-[12px] !border !border-solid !border-ui-neutral-200 !p-[4px] !shadow-[0_16px_40px_-12px_theme(colors.gray.900/22%),0_2px_6px_theme(colors.gray.900/6%)]',
  },
})
export class AccountMenuDirective {}

/**
 * An Account & Settings row menu item (#6498): 32px tall with 13px text and a 13px icon, a slate hover, a red hover on a danger
 * item, a muted disabled item with no hover, and its disabled reason in a tooltip above it rather than beside the menu.
 */
@Directive({
  selector: 'lfx-ui-menu-item[lfxAccountMenuItem]',
  host: {
    // Important: these replace the uikit item's own size, type and disabled look; the colours follow the item's variant below.
    class:
      '!h-[32px] !gap-[10px] !rounded-[8px] !text-[13px] !font-normal !leading-[18px] [&_[data-testid=ui-menu-item-icon]]:!w-[16px] [&_[data-testid=ui-menu-item-icon]]:!justify-center [&_[data-testid=ui-menu-item-icon]]:!text-[13px] [&[aria-disabled=true]]:!bg-transparent [&[aria-disabled=true]]:!text-ui-neutral-400 [&[aria-disabled=true]_[data-testid=ui-menu-item-icon]]:!text-ui-neutral-300',
    '[class]': 'colorClasses()',
  },
})
export class AccountMenuItemDirective implements OnInit {
  private readonly tooltip = inject(UiTooltipDirective, { self: true });
  private readonly menuItem = inject(UiMenuItemComponent, { self: true });

  /** A danger item stays red and turns a deeper red on hover; any other item is slate. A disabled item takes neither hover. */
  protected readonly colorClasses: Signal<string> = computed(() =>
    this.menuItem.variant() === 'danger'
      ? '[&:not([aria-disabled=true]):hover]:!bg-ui-danger-50 [&:not([aria-disabled=true]):hover]:!text-ui-danger-800 [&:not([aria-disabled=true]):hover_[data-testid=ui-menu-item-icon]]:!text-ui-danger-800 [&:not([aria-disabled=true]):active]:!bg-ui-danger-100'
      : '!text-ui-neutral-700 [&_[data-testid=ui-menu-item-icon]]:!text-ui-neutral-500 [&:not([aria-disabled=true]):hover]:!bg-ui-neutral-100 [&:not([aria-disabled=true]):hover]:!text-ui-neutral-900 [&:not([aria-disabled=true]):hover_[data-testid=ui-menu-item-icon]]:!text-ui-neutral-700 [&:not([aria-disabled=true]):active]:!bg-ui-neutral-200'
  );

  public ngOnInit(): void {
    // The menu item puts its disabled reason beside the row; these rows show it above, over the item.
    this.tooltip.hostSide.set('top');
  }
}
