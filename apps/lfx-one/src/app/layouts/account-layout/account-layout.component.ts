// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  PLATFORM_ID,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  ACCOUNT_BASE_PATH,
  ACCOUNT_SETTINGS_DESCRIPTION,
  ACCOUNT_SETTINGS_NAV,
  ACCOUNT_SETTINGS_TITLE,
  IMPERSONATION_BANNER_HEIGHT_PX,
  NAVBAR_MOBILE_TOP_BAR_HEIGHT_PX,
  NAVBAR_MOBILE_TOP_BAR_MEDIA_QUERY,
} from '@lfx-one/shared/constants';
import { AccountSettingsNavGroup } from '@lfx-one/shared/interfaces';
import { AccountProfileService } from '@services/account-profile.service';
import { AccountUnsavedChangesService } from '@services/account-unsaved-changes.service';
import { LinkedEmailSupportToastComponent } from '@components/linked-email-support-toast/linked-email-support-toast.component';
import { NavbarCollapseService } from '@services/navbar-collapse.service';
import { OverlayStateService } from '@services/overlay-state.service';
import { ProfileAuthReturnService } from '@services/profile-auth-return.service';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiOptionGroupComponent } from '@shared/uikit/select/option-group.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';

/**
 * The Account & Settings shell (#6067, behind the profile redesign flag): a sticky header, a grouped 240px left nav and
 * the page outlet. It takes over the Profile & Account hub's account tabs, and with them the Flow C return handling.
 */
@Component({
  selector: 'lfx-account-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LinkedEmailSupportToastComponent,
    UiButtonComponent,
    UiSelectComponent,
    UiOptionGroupComponent,
    UiOptionComponent,
  ],
  providers: [ProfileAuthReturnService, AccountProfileService],
  templateUrl: './account-layout.component.html',
  // Negative margins cancel main-layout's page padding, so the white page and its sticky header run edge to edge.
  host: { class: 'block -mx-5 -my-6 md:-mx-8', '(window:scroll)': 'onScroll()', '(window:resize)': 'measureHeader()' },
})
export class AccountLayoutComponent {
  private readonly userService = inject(UserService);
  private readonly navbarCollapse = inject(NavbarCollapseService);
  private readonly authReturn = inject(ProfileAuthReturnService);
  private readonly accountProfile = inject(AccountProfileService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly belowLg = injectIsMobileViewport(NAVBAR_MOBILE_TOP_BAR_MEDIA_QUERY);
  // At 860px and below, the save footer replaces the header bar.
  private readonly narrow = injectIsMobileViewport('(max-width: 860px)');
  private readonly overlayState = inject(OverlayStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly pageSelect = viewChild(UiSelectComponent);

  protected readonly title = ACCOUNT_SETTINGS_TITLE;
  protected readonly description = ACCOUNT_SETTINGS_DESCRIPTION;
  protected readonly navGroups: AccountSettingsNavGroup[] = ACCOUNT_SETTINGS_NAV;
  protected readonly impersonating = this.userService.impersonating;
  /** The shown page's unsaved changes, for the header save bar. */
  protected readonly unsavedChanges = inject(AccountUnsavedChangesService);
  /** The shown page's route, such as `identities`: empty on the landing page, null until the page's route has activated. */
  private readonly currentPage: Signal<string | null> = this.initCurrentPage();
  /** True on the landing page at `/account`, which lists every page itself and so drops the left nav and header rule. */
  protected readonly isLanding: Signal<boolean> = computed(() => this.currentPage() === '');
  /** The page select's value. It follows the route, and goes back to the shown page when leaving it is cancelled. */
  protected readonly selectedPage = linkedSignal(() => this.currentPage() || null);
  /** Hidden while impersonating, when editing is disabled. */
  protected readonly showSaveBar = computed(() => this.unsavedChanges.dirty() && !this.impersonating());
  /** Whether keyboard focus is on a save bar button, so it can be moved before the bar goes away. */
  protected saveBarHasFocus = false;

  /** Shows the fade under the header once the page has scrolled. */
  protected readonly scrolled = signal(false);
  // Measured in the browser; the fallback approximates the header's rendered height before hydration.
  private readonly headerHeightPx = signal(96);

  /** Where the header pins: under the impersonation banner and, on a touch device below lg, the layout's top bar. */
  protected readonly headerTopPx: Signal<number> = this.initHeaderTopPx();
  /** Where the left nav pins: 20px under the header. */
  protected readonly navTopPx: Signal<number> = computed(() => this.headerTopPx() + this.headerHeightPx() + 20);

  public constructor() {
    // The save footer sits at the bottom of the screen, where the Support launcher would cover its buttons, so the launcher
    // stands down while it shows; it comes back when the footer goes or the layout is left.
    toObservable(computed(() => this.showSaveBar() && this.narrow()))
      .pipe(takeUntilDestroyed())
      .subscribe((footerShown) => this.overlayState.stickyBarVisible.set(footerShown));
    this.destroyRef.onDestroy(() => this.overlayState.stickyBarVisible.set(false));

    // A profile save stashed before a Flow C redirect from Personal information is replayed here, and the page shows it.
    this.authReturn.listen((metadata) => this.accountProfile.applySaved(metadata));
    // Save or Revert clears the changes and the bar goes with the button that had focus; focus moves to the heading rather
    // than falling back to the page body.
    toObservable(this.showSaveBar)
      .pipe(takeUntilDestroyed())
      .subscribe((shown) => {
        if (shown || !this.saveBarHasFocus) return;
        this.saveBarHasFocus = false;
        afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
      });
    afterNextRender(() => {
      this.measureHeader();
      this.onScroll();
      // The header grows when its description wraps, such as beside the save bar, so the nav's offset follows its size.
      const header = this.header()?.nativeElement;
      if (header && typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.measureHeader());
        observer.observe(header);
        this.destroyRef.onDestroy(() => observer.disconnect());
      }
    });
  }

  protected onSaveBarFocusOut(event: FocusEvent): void {
    this.saveBarHasFocus = event.currentTarget instanceof Element && event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
  }

  /** Opens the page picked in the select. If the unsaved-changes guard keeps the user here, the select shows this page again. */
  protected onPageSelect(page: string | null): void {
    this.selectedPage.set(page);
    if (!page || page === this.currentPage()) return;
    // A failed navigation (a lazy load or resolver error) rejects rather than resolving false; either way the page didn't change.
    void this.router
      .navigate([ACCOUNT_BASE_PATH, page])
      .catch(() => false)
      .then((navigated) => {
        if (navigated) return;
        const current = this.currentPage() || null;
        this.selectedPage.set(current);
        // Set on the select too: a rollback before the next render leaves the binding unchanged, so it would not be written.
        this.pageSelect()?.value.set(current);
      });
  }

  protected onScroll(): void {
    if (isPlatformBrowser(this.platformId)) this.scrolled.set(window.scrollY > 2);
  }

  protected measureHeader(): void {
    const header = this.header()?.nativeElement;
    if (header) this.headerHeightPx.set(header.offsetHeight);
  }

  private initCurrentPage(): Signal<string | null> {
    // The landing page is the shell's empty-path child. The child's snapshot is only assigned once it activates, after this
    // layout is built, so it may be missing at first; each NavigationEnd reads it again.
    const page = () => this.route.firstChild?.snapshot?.routeConfig?.path ?? null;
    return toSignal(
      this.router.events.pipe(
        filter((event) => event instanceof NavigationEnd),
        map(() => page())
      ),
      { initialValue: page() }
    );
  }

  private initHeaderTopPx(): Signal<number> {
    return computed(
      () =>
        (this.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) +
        (this.belowLg() && !this.navbarCollapse.railAtAnyWidth() ? NAVBAR_MOBILE_TOP_BAR_HEIGHT_PX : 0)
    );
  }
}
