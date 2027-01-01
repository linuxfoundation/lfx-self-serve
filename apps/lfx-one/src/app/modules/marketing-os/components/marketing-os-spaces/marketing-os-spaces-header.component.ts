// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

@Component({
  selector: 'lfx-marketing-os-spaces-header',
  imports: [RouterLink, UiButtonComponent],
  templateUrl: './marketing-os-spaces-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0 @container' },
})
export class MarketingOsSpacesHeaderComponent {
  private readonly route = inject(ActivatedRoute);
  protected readonly session = inject(MarketingOsService).session;

  public readonly playbooks = input.required<boolean>();

  // Spaces routes are siblings under Marketing OS. Keep the active lens and its query on every page.
  protected readonly root = '../'.repeat(this.route.snapshot.url.length);
  protected readonly spaces = this.root + 'spaces';
}
