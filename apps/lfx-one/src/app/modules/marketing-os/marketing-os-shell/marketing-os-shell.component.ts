// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ActivatedRouteSnapshot, NavigationCancel, NavigationEnd, NavigationError, ResolveEnd, Router, RouterOutlet } from '@angular/router';
import { MARKETING_OS_ADMIN_SECTIONS, MARKETING_OS_APPROVALS_REFRESH_MS, MARKETING_OS_PAGES } from '@lfx-one/shared/constants';
import { MarketingOsPage, MarketingOsSessionStatus } from '@lfx-one/shared/interfaces';
import {
  marketingOsCanAccessAdmin,
  marketingOsHasApprovals,
  marketingOsHasBrandBook,
  marketingOsHasModelSettings,
  marketingOsHasModelUsage,
  marketingOsHasPlaybooks,
  marketingOsHasWebsites,
} from '@lfx-one/shared/utils';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { catchError, EMPTY, filter, fromEvent, interval, map, merge, startWith, switchMap } from 'rxjs';

import { UiButtonComponent } from '../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../shared/uikit/empty-state/empty-state.component';
import { UiSpinnerComponent } from '../../../shared/uikit/spinner/spinner.component';

/** Holds the active project's Marketing OS session and gives the whole canvas to the page chosen in the sidebar. */
@Component({
  selector: 'lfx-marketing-os-shell',
  imports: [RouterOutlet, UiButtonComponent, UiEmptyStateComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-shell.component.html',
})
export class MarketingOsShellComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly marketingOs = inject(MarketingOsService);
  private readonly projectContext = inject(ProjectContextService);
  private readonly userService = inject(UserService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly generation = this.marketingOs.generation;
  /** The service takes no request made as someone else, so nothing is opened then. */
  protected readonly view: Signal<MarketingOsSessionStatus | 'impersonating'> = computed(() =>
    this.userService.impersonating() ? 'impersonating' : this.marketingOs.status()
  );
  protected readonly projectUid = this.projectContext.activeContextUid;
  private readonly page = this.initPage();
  protected readonly pageIsModelSettings = computed(() => this.page() === 'admin/model-settings' || this.page() === 'admin/models');
  protected readonly pageIsAdmin = computed(() => this.page() === 'admin' || this.page().startsWith('admin/'));
  /** The sidebar lists every page, so one this project has not turned on says so here. */
  protected readonly pageAvailable: Signal<boolean> = computed(() => {
    const session = this.marketingOs.session();
    const current = this.page();
    if (current === 'spaces/agntcon-event') return false;
    if (current === 'presentations' || current === 'artifacts') {
      const decks = session?.features?.brandDecks === true && (session.role === 'admin' || session.role === 'marketing_admin');
      if (current === 'presentations') return decks;
      return session?.features?.documents === true || (decks && session?.features?.creativeWork === true);
    }
    if (current === 'spaces' || current === 'spaces/playbooks') return marketingOsHasPlaybooks(session);
    if (this.pageIsModelSettings()) return marketingOsHasModelSettings(session);
    if (current === 'admin/model-usage') return marketingOsHasModelUsage(session);
    if (this.pageIsAdmin()) {
      const item = MARKETING_OS_ADMIN_SECTIONS.flatMap((section) => section.items).find((entry) => entry.page === current);
      if (item?.adminOnly) return session?.role === 'admin';
      return marketingOsCanAccessAdmin(session);
    }
    if (current === 'plans') return session?.features?.plans === true;
    if (current === 'approvals') return marketingOsHasApprovals(session);
    if (current === 'sites/editor') return session?.features?.siteEditor === true;
    if (current === 'sites') return marketingOsHasWebsites(session);
    return current !== 'spaces/brand-manager' || marketingOsHasBrandBook(session);
  });

  public constructor() {
    this.openActiveProject();
    this.resolveSavedSpacesLinks();
    this.refreshApprovals();
    const playbooks = inject(MarketingOsPlaybooksService);
    toObservable(this.marketingOs.session)
      .pipe(
        switchMap((session) => (marketingOsHasPlaybooks(session) ? playbooks.overview().pipe(catchError(() => EMPTY)) : EMPTY)),
        takeUntilDestroyed()
      )
      .subscribe();
    this.checkAccessOnReturn();
    inject(DestroyRef).onDestroy(() => this.marketingOs.close());
  }

  protected retry(): void {
    this.marketingOs.open(this.projectUid());
  }

  /** Opens each project the person switches to. The server has no session of its own to read, so SSR draws the loading state. */
  private openActiveProject(): void {
    if (!this.isBrowser) return;
    const active = computed(() => (this.userService.impersonating() ? '' : this.projectUid()));
    toObservable(active)
      .pipe(takeUntilDestroyed())
      .subscribe((uid) => {
        if (uid) this.marketingOs.open(uid);
        else this.marketingOs.close();
      });
  }

  /** Keeps the pending count current while Marketing OS is on screen. */
  private refreshApprovals(): void {
    if (!this.isBrowser) return;
    toObservable(this.marketingOs.session)
      .pipe(
        switchMap((session) => {
          if (!marketingOsHasApprovals(session)) return EMPTY;
          return interval(MARKETING_OS_APPROVALS_REFRESH_MS).pipe(
            filter(() => !document.hidden),
            startWith(-1)
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(() => this.marketingOs.loadApprovals());
  }

  /** Access can end, or another person can sign in, while the page is out of sight. */
  private checkAccessOnReturn(): void {
    if (!this.isBrowser) return;
    merge(fromEvent(window, 'focus'), fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden)))
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.marketingOs.checkAccess());
  }

  /** The old Spaces shortcut opened Brand Book. Keep it usable without exposing a campaign page. */
  private resolveSavedSpacesLinks(): void {
    if (!this.isBrowser) return;
    const destination = computed(() => {
      const page = this.page();
      if (this.view() !== 'ready' || (page !== 'spaces' && page !== 'spaces/agntcon-event')) return null;
      const session = this.marketingOs.session();
      if (marketingOsHasPlaybooks(session)) return page === 'spaces/agntcon-event' ? 'spaces/playbooks' : null;
      return marketingOsHasBrandBook(session) ? 'spaces/brand-manager' : null;
    });
    toObservable(destination)
      .pipe(takeUntilDestroyed())
      .subscribe((path) => {
        if (path) void this.router.navigate([path], { relativeTo: this.route, queryParamsHandling: 'preserve', preserveFragment: true, replaceUrl: true });
      });
  }

  private initPage(): Signal<MarketingOsPage | 'spaces/agntcon-event' | 'sites/editor' | 'artifacts' | 'presentations'> {
    const readFromSnapshot = (root: ActivatedRouteSnapshot): MarketingOsPage | 'spaces/agntcon-event' | 'sites/editor' | 'artifacts' | 'presentations' => {
      const segments: string[] = [];
      let current = root.firstChild;
      while (current) {
        segments.push(...current.url.map((segment) => segment.path));
        current = current.firstChild;
      }
      const path = segments.join('/');
      if (root.firstChild?.routeConfig?.path === 'sites/:siteId/edit/:pageId') return 'sites/editor';
      if (path.startsWith('sites/')) return 'sites';
      if (path === 'spaces/agntcon-event') return path;
      if (path === 'artifacts' || path.startsWith('artifacts/')) return 'artifacts';
      if (path.startsWith('presentations/')) return 'presentations';
      if (path.startsWith('spaces/playbooks/') || path.startsWith('spaces/campaigns/')) return 'spaces/playbooks';
      return MARKETING_OS_PAGES.find(({ page }) => page === path)?.page ?? 'chat';
    };
    const findShellSnapshot = (node: ActivatedRouteSnapshot): ActivatedRouteSnapshot | null => {
      if (node.component === MarketingOsShellComponent) return node;
      for (const child of node.children) {
        const match = findShellSnapshot(child);
        if (match) return match;
      }
      return null;
    };
    return toSignal(
      this.router.events.pipe(
        filter(
          (event) => event instanceof ResolveEnd || event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError
        ),
        startWith(null),
        map((event) => {
          // ResolveEnd runs AFTER canDeactivate/canActivate guards pass (preserving Brand Book leave prompts)
          // and BEFORE the next child component is instantiated (blocking adminOnly constructor fetches).
          if (event instanceof ResolveEnd) {
            const shell = findShellSnapshot(event.state.root);
            if (shell) return readFromSnapshot(shell);
          }
          return readFromSnapshot(this.route.snapshot);
        })
      ),
      { initialValue: readFromSnapshot(this.route.snapshot) }
    );
  }
}
