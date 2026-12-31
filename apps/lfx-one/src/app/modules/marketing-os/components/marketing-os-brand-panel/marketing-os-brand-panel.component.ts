// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';

/** One titled card of the Brand Book studio. An action beside the title goes in the `panelAction` slot. */
@Component({
  selector: 'lfx-marketing-os-brand-panel',
  templateUrl: './marketing-os-brand-panel.component.html',
  host: {
    class: 'flex min-w-0 flex-col gap-[16px] rounded-[16px] border border-ui-neutral-alpha-100 bg-ui-neutral-alpha-50 p-[20px] [overflow-wrap:anywhere]',
  },
})
export class MarketingOsBrandPanelComponent {
  public readonly heading = input.required<string>();
}
