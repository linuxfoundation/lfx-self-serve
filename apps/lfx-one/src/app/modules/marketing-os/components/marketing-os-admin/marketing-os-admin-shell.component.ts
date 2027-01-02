// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationSkipped, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MARKETING_OS_ADMIN_SECTIONS } from '@lfx-one/shared/constants';
import { MarketingOsAdminMenuSection } from '@lfx-one/shared/interfaces';
import { marketingOsHasModelSettings, marketingOsHasModelUsage } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { filter, merge } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '../../../../shared/uikit/drawer/drawer.service';

/** Two-column Admin shell matching v2: collapsible left Admin menu + main Admin content area. Below 768px the menu is a drawer that starts closed. */
@Component({
  selector: 'lfx-marketing-os-admin-shell',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, RouterOutlet, UiButtonComponent, UiDrawerComponent],
  templateUrl: './marketing-os-admin-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAdminShellComponent {
  private readonly marketingOs = inject(MarketingOsService);

  private readonly drawers = inject(UiDrawerService);
  private readonly drawerContent = viewChild.required<TemplateRef<unknown>>('drawerContent');
  private drawer: DialogRef | null = null;

  /** The menu beside the page, on wide screens. */
  protected readonly menuOpen = signal(true);
  /** The menu over the page, on narrow screens. */
  protected readonly drawerOpen = signal(false);

  protected readonly sections = computed<MarketingOsAdminMenuSection[]>(() => {
    const session = this.marketingOs.session();
    const isAdmin = session?.role === 'admin';
    return MARKETING_OS_ADMIN_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.page === 'admin/models') return marketingOsHasModelSettings(session);
        if (item.page === 'admin/model-usage') return marketingOsHasModelUsage(session);
        return !item.adminOnly || isAdmin;
      }),
    })).filter((section) => section.items.length > 0);
  });

  public constructor() {
    // A tap on the page that is already open is skipped, and still means the person is done with the menu.
    const arrived = inject(Router).events.pipe(filter((event) => event instanceof NavigationEnd || event instanceof NavigationSkipped));
    const widened = inject(BreakpointObserver)
      .observe('(min-width: 768px)')
      .pipe(filter(({ matches }) => matches));
    merge(arrived, widened)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.drawer?.close());
    // A portalled drawer must disappear at once when access ends.
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.drawer?.overlayRef.dispose());
    inject(DestroyRef).onDestroy(() => this.drawer?.overlayRef.dispose());
  }

  protected openDrawer(): void {
    if (this.drawer) return;
    this.drawer = this.drawers.open(this.drawerContent(), { side: 'left', width: 300 });
    this.drawerOpen.set(true);
    this.drawer.closed.subscribe(() => {
      this.drawer = null;
      this.drawerOpen.set(false);
    });
  }

  protected relativeLink(page: string): string {
    return page.startsWith('admin/') ? page.slice('admin/'.length) : './';
  }
}
