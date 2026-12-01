// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, Signal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ACCOUNT_BASE_PATH, PROFILE_SETTINGS_PATH } from '@lfx-one/shared/constants';
import { MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { getMeetingHomeRowProject } from '@lfx-one/shared/utils';
import { IntercomService } from '@services/intercom.service';
import { LensService } from '@services/lens.service';
import { UserService } from '@services/user.service';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { injectProfileRedesignEnabled } from '@shared/utils/profile-redesign.util';

/**
 * Sticky top bar of the standalone public pages: the LF logo, a compact title revealed on scroll, My Meetings and the account menu.
 * @description The compact title is projected content; without any, it is the meeting's date, title and project from `row`.
 * A signed-out visitor gets Sign in and Create LFX account instead of the account menu. The bar sticks below the
 * impersonation banner through `--mp-offset`.
 */
@Component({
  selector: 'lfx-meeting-page-top-bar',
  imports: [
    CdkMenuTrigger,
    DatePipe,
    RouterLink,
    UiAvatarComponent,
    UiButtonComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiTooltipDirective,
    UpperCasePipe,
  ],
  // The directive's open(), for the Support item: a keyboard-chosen menu item does not click.
  providers: [OpenIntercomDirective],
  templateUrl: './meeting-page-top-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky top-[var(--mp-offset,0px)] z-[10] block bg-white' },
})
export class MeetingPageTopBarComponent {
  private readonly router = inject(Router);
  private readonly lensService = inject(LensService);
  private readonly intercomService = inject(IntercomService);
  private readonly support = inject(OpenIntercomDirective);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly userService = inject(UserService);
  // Read only when a menu item is chosen, which is always after hydration.
  private readonly profileRedesign: Signal<boolean> = injectProfileRedesignEnabled(signal(true));

  /** The meeting the page shows; null while it loads. */
  public readonly row = input<MeetingHomeRow | null>(null);
  /** Greys the date tile's month band for a date that has passed. */
  public readonly past = input<boolean>(false);
  /** Max content width in px: the meeting page's 1016 or the calendar's 1280. */
  public readonly width = input<1016 | 1280>(1016);
  /** Scroll offset in px past which the compact title shows; when null, once the page's h1 scrolls under the bar. */
  public readonly revealAt = input<number | null>(null);

  /** The page has scrolled far enough, so the compact title shows. */
  protected readonly scrolled = signal(false);
  protected readonly projectName: Signal<string> = computed(() => {
    const row = this.row();
    return row ? (getMeetingHomeRowProject(row.meeting)?.name ?? '') : '';
  });
  protected readonly menuPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
  ];

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // Past revealAt, or else once the page's h1 scrolls under the bar, whatever the bar's height or the banner above it.
      const onScroll = (): void => {
        const revealAt = this.revealAt();
        if (revealAt !== null) {
          this.scrolled.set(window.scrollY > revealAt);
          return;
        }
        const title = this.host.nativeElement.parentElement?.querySelector('main h1');
        this.scrolled.set(!!title && title.getBoundingClientRect().bottom <= this.host.nativeElement.getBoundingClientRect().bottom);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
      destroyRef.onDestroy(() => window.removeEventListener('scroll', onScroll));
    });
  }

  /** Signs in and comes back here; the LF sign-in page also creates accounts. */
  protected signIn(): void {
    window.location.assign(this.signInUrl());
  }

  protected signInUrl(): string {
    return `/login?returnTo=${encodeURIComponent(this.router.url)}`;
  }

  protected openMyMeetings(): void {
    this.lensService.setLens('me');
    void this.router.navigate(['/meetings']);
  }

  protected openProfile(): void {
    this.lensService.setLens('me');
    void this.router.navigate(['/profile']);
  }

  /** Settings opens Account & Settings under the profile redesign, as the app's account menu does. */
  protected openSettings(): void {
    this.lensService.setLens('me');
    void this.router.navigate([this.profileRedesign() ? ACCOUNT_BASE_PATH : PROFILE_SETTINGS_PATH]);
  }

  protected openSupport(): void {
    this.support.open();
  }

  // /logout is a server redirect, so Intercom is shut down first, as the app's other sign-out links do.
  protected signOut(): void {
    this.intercomService.shutdown();
    window.location.assign('/logout');
  }
}
