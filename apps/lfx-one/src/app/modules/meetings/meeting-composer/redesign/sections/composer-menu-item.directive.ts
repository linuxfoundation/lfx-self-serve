// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Directive } from '@angular/core';

/** A row of a `lfx-composer-menu`: icon, title and line, laid out as the design's menu rows. Exact px: 14px root. */
@Directive({
  selector: 'button[lfxComposerMenuItem]',
  host: {
    type: 'button',
    role: 'option',
    tabindex: '-1',
    class:
      'group flex w-full flex-none items-start gap-[10px] rounded-[8px] px-[10px] py-[7px] text-left transition-colors hover:bg-gray-100 focus-visible:shadow-[inset_0_0_0_2px_theme(colors.blue.600)] focus-visible:outline-none active:bg-gray-200 disabled:cursor-default disabled:bg-transparent',
  },
})
export class ComposerMenuItemDirective {}
