// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { MarketingOsBrandBookChanges, MarketingOsBrandBookDraft, MarketingOsBrandBookSection } from '@lfx-one/shared/interfaces';
import { marketingOsBookSections } from '@lfx-one/shared/utils';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';

/** Shows a whole Brand Book, on the page and on paper. All its text is drawn as text, never as HTML. */
@Component({
  selector: 'lfx-marketing-os-brand-book-view',
  imports: [UiBadgeComponent],
  templateUrl: './marketing-os-brand-book-view.component.html',
})
export class MarketingOsBrandBookViewComponent {
  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  /** Marks the sections that differ from the approved version. */
  public readonly changes = input<MarketingOsBrandBookChanges | null>(null);

  /** Images already read through the service, by the logo's address. A logo that is not here is shown as a link only. */
  public readonly logos = input<Record<string, string>>({});

  protected readonly sections: Signal<MarketingOsBrandBookSection[]> = computed(() => marketingOsBookSections(this.draft()));
}
