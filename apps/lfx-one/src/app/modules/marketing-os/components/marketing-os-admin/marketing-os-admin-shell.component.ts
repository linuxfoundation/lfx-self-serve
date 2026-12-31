// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MARKETING_OS_ADMIN_SECTIONS, MarketingOsAdminMenuSection } from '@lfx-one/shared/constants';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

/** Two-column Admin shell matching v2: collapsible left Admin menu + main Admin content area. */
@Component({
  selector: 'lfx-marketing-os-admin-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, UiButtonComponent],
  templateUrl: './marketing-os-admin-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAdminShellComponent {
  private readonly marketingOs = inject(MarketingOsService);

  protected readonly menuOpen = signal(true);

  protected readonly sections = computed<MarketingOsAdminMenuSection[]>(() => {
    const isAdmin = this.marketingOs.session()?.role === 'admin';
    return MARKETING_OS_ADMIN_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.adminOnly || isAdmin),
    })).filter((section) => section.items.length > 0);
  });

  protected relativeLink(page: string): string {
    return page.startsWith('admin/') ? page.slice('admin/'.length) : './';
  }
}
