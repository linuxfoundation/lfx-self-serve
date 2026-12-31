// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  PLATFORM_ID,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { NavbarCollapseService } from '@app/shared/services/navbar-collapse.service';
import { UserService } from '@app/shared/services/user.service';
import { UiButtonComponent } from '@app/shared/uikit/button/button.component';
import { injectIsMobileViewport } from '@app/shared/utils/mobile-viewport.util';
import { IMPERSONATION_BANNER_HEIGHT_PX, NAVBAR_MOBILE_TOP_BAR_HEIGHT_PX, NAVBAR_MOBILE_TOP_BAR_MEDIA_QUERY } from '@lfx-one/shared/constants';
import { EventRegisterStep } from '@lfx-one/shared/interfaces';

/**
 * The register page's frame (#7745): the Account & Settings header, rule and 240px nav, with the form's steps in the nav. The classes and the
 * sticky offsets are copied from `layouts/account-layout`, which is bound to the account routes and its save bar; keep the two in step.
 */
@Component({
  selector: 'lfx-event-register-frame',
  imports: [UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register-frame.component.html',
  // Negative margins cancel main-layout's page padding, so the white page and its sticky header run edge to edge.
  host: { class: 'block -mx-5 -my-6 md:-mx-8', '(window:scroll)': 'onScroll()', '(window:resize)': 'measureHeader()' },
})
export class RegisterFrameComponent {
  private readonly userService = inject(UserService);
  private readonly navbarCollapse = inject(NavbarCollapseService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly belowLg = injectIsMobileViewport(NAVBAR_MOBILE_TOP_BAR_MEDIA_QUERY);
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');

  public readonly steps = input.required<readonly EventRegisterStep[]>();
  /** Index of the step on screen. Earlier ones can be picked in the nav, later ones cannot. */
  public readonly current = input.required<number>();
  /** Blocks leaving the step, such as while a registration is being sent. */
  public readonly locked = input(false);
  public readonly stepSelected = output<number>();

  /** Shows the fade under the header once the page has scrolled. */
  protected readonly scrolled = signal(false);
  // Measured in the browser; the fallback approximates the header's rendered height before hydration.
  private readonly headerHeightPx = signal(96);

  /** Where the header pins: under the impersonation banner and, on a touch device below lg, the layout's top bar. */
  protected readonly headerTopPx: Signal<number> = this.initHeaderTopPx();
  /** Where the nav pins: 20px under the header. */
  protected readonly navTopPx: Signal<number> = computed(() => this.headerTopPx() + this.headerHeightPx() + 20);

  public constructor() {
    afterNextRender(() => {
      this.measureHeader();
      this.onScroll();
      const header = this.header()?.nativeElement;
      if (header && typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.measureHeader());
        observer.observe(header);
        this.destroyRef.onDestroy(() => observer.disconnect());
      }
    });
  }

  protected onScroll(): void {
    if (isPlatformBrowser(this.platformId)) this.scrolled.set(window.scrollY > 2);
  }

  protected measureHeader(): void {
    const header = this.header()?.nativeElement;
    if (header) this.headerHeightPx.set(header.offsetHeight);
  }

  private initHeaderTopPx(): Signal<number> {
    return computed(
      () =>
        (this.userService.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) +
        (this.belowLg() && !this.navbarCollapse.railAtAnyWidth() ? NAVBAR_MOBILE_TOP_BAR_HEIGHT_PX : 0)
    );
  }
}
