// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, signal, Signal } from '@angular/core';
import { MARKETING_OS_SAMPLE_PLAYBOOK_NAME, MARKETING_OS_SAMPLE_PLAYBOOK_STEPS, MARKETING_OS_SPACE_TABS } from '@lfx-one/shared/constants';
import { marketingOsHasBrandBook } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsBrandPanelComponent } from '../marketing-os-brand-panel/marketing-os-brand-panel.component';

/** Shows how a Space keeps one initiative and its Playbook together. A sample only: it reads and saves nothing. */
@Component({
  selector: 'lfx-marketing-os-space-preview',
  imports: [MarketingOsBrandPanelComponent, UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiTabsComponent],
  templateUrl: './marketing-os-space-preview.component.html',
})
export class MarketingOsSpacePreviewComponent {
  private readonly marketingOs = inject(MarketingOsService);

  protected readonly tabs = [...MARKETING_OS_SPACE_TABS];
  protected readonly playbookName = MARKETING_OS_SAMPLE_PLAYBOOK_NAME;
  protected readonly steps = MARKETING_OS_SAMPLE_PLAYBOOK_STEPS;

  protected readonly tab = signal('overview');
  /** The project has a Brand Book turned on. */
  protected readonly brandBook: Signal<boolean> = computed(() => marketingOsHasBrandBook(this.marketingOs.session()));
}
