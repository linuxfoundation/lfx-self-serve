// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, Component, computed, inject, input, output, PLATFORM_ID, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { IMPERSONATION_BANNER_HEIGHT_PX, VOTE_LABEL } from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { UiTabItem } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { filter, pairwise } from 'rxjs';

import { VoteCreateMenuComponent } from '../vote-create-menu/vote-create-menu.component';

/**
 * Sticky header of the redesigned votes list (#6219): title and lens description in the Account & Settings type spec, Create vote for
 * vote managers, and the status tabs pinned under them.
 * @description The host is `display: contents`, so the header sticks within the page rather than its own box. It sticks below the
 * layout's mobile menu bar and the impersonation banner, measured in the browser like the groups redesign.
 */
@Component({
  selector: 'lfx-votes-page-header',
  imports: [UiButtonComponent, UiTabsComponent, VoteCreateMenuComponent],
  templateUrl: './votes-page-header.component.html',
  host: { class: 'contents', '(window:resize)': 'measure()' },
})
export class VotesPageHeaderComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly userService = inject(UserService);
  private readonly createButton = viewChild<UiButtonComponent>('createButton');
  private readonly createMenu = viewChild<VoteCreateMenuComponent>('createMenu');

  /** The Me lens list (invited votes) rather than a project or foundation list. */
  public readonly meLens = input(false);
  /** Shows Create vote; true only for vote managers in a project or foundation lens. */
  public readonly canCreate = input(false);
  public readonly tabs = input.required<UiTabItem[]>();
  /** The selected tab's value. */
  public readonly tab = input.required<string>();
  /** Prefix for the tab ids; the list panel is `{idPrefix}-panel-{tab}`. */
  public readonly idPrefix = input('votes-list');

  public readonly tabChange = output<string>();
  /** The voting method picked from the Create vote menu. */
  public readonly createMethod = output<PollType>();

  protected readonly title = VOTE_LABEL.plural;
  protected readonly createLabel = `Create ${VOTE_LABEL.singular.toLowerCase()}`;
  /** Where the header stops: below the mobile menu bar and impersonation banner. */
  protected readonly stickyTop = signal(0);
  protected readonly description: Signal<string> = computed(() =>
    this.meLens() ? `${VOTE_LABEL.plural} you have been invited to across all foundations and projects.` : 'Make decisions with your project groups.'
  );

  public constructor() {
    afterNextRender(() => this.measure());
    this.returnFocusWhenMenuCloses();
  }

  protected measure(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // The layout's mobile menu bar is `sticky top-0` (below the banner while impersonating) and hidden on desktop.
    const menuBar = document.querySelector<HTMLElement>('[data-testid="mobile-menu-button"]')?.parentElement;
    this.stickyTop.set((this.userService.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) + (menuBar?.offsetHeight ?? 0));
  }

  /**
   * PrimeNG returns focus to the element that got the click, which here is the button's non-focusable host, so Escape would leave
   * focus on the page. When the menu closes with focus on the page or still in its own panel (removed a moment later), it goes
   * back to Create vote, as on the flag-off page. Focus in any other menu, such as a row's actions opened by the same click, stays.
   */
  private returnFocusWhenMenuCloses(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    toObservable(computed(() => this.createMenu()?.isOpen() ?? false))
      .pipe(
        pairwise(),
        filter(([wasOpen, open]) => wasOpen && !open),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        const active = document.activeElement;
        if (!active || active === document.body || this.createMenu()?.contains(active)) this.createButton()?.focus();
      });
  }
}
