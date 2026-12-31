// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal } from '@angular/core';
import { marketingOsHasBrandBook } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';

/** Says what Files will hold. It reads and uploads nothing. */
@Component({
  selector: 'lfx-marketing-os-files-preview',
  imports: [UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent],
  templateUrl: './marketing-os-files-preview.component.html',
})
export class MarketingOsFilesPreviewComponent {
  private readonly marketingOs = inject(MarketingOsService);

  /** The project has a Brand Book turned on. */
  protected readonly brandBook: Signal<boolean> = computed(() => marketingOsHasBrandBook(this.marketingOs.session()));
  protected readonly description: Signal<string> = computed(() => {
    const planned = 'Private uploads, documents shared across the foundation, and exports from the Brand Book and agents will appear on this page.';
    return this.brandBook() ? `${planned} You can already export the Brand Book as PDF or Markdown in Brand Manager.` : planned;
  });
}
