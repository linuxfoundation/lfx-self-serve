// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, ElementRef, inject, input, output, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { PAST_MEETING_ARTIFACT_COPY } from '@lfx-one/shared/constants';
import { ButtonProps, PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactDeletedTooltip, isPastMeetingArtifactRestorable } from '@lfx-one/shared/utils';
import { MenuItem } from 'primeng/api';
import { TooltipModule } from 'primeng/tooltip';

/**
 * A past meeting artifact's button (recording, transcript or AI summary).
 * @description Organizers get a split control: the main action joined to an ellipsis that opens a
 * menu with the artifact's delete. Everyone else gets the plain button. A deleted artifact keeps a
 * disabled button whose tooltip says the organizer deleted it; an organizer also gets a Restore button
 * beside it for a recording or transcript (an AI summary cannot be restored).
 */
@Component({
  selector: 'lfx-meeting-artifact-actions',
  imports: [ButtonComponent, MenuComponent, TooltipModule],
  templateUrl: './meeting-artifact-actions.component.html',
  host: { class: 'flex', '[class.w-full]': 'fluid()' },
})
export class MeetingArtifactActionsComponent {
  public readonly kind = input.required<PastMeetingArtifactKind>();
  public readonly label = input.required<string>();
  public readonly icon = input<string | undefined>(undefined);
  public readonly severity = input<ButtonProps['severity']>('secondary');
  public readonly size = input<ButtonProps['size']>('small');
  public readonly outlined = input<boolean>(false);
  public readonly badge = input<string | undefined>(undefined);
  public readonly badgeSeverity = input<ButtonProps['badgeSeverity']>('secondary');
  /** Opens the main action as a link in a new tab instead of emitting `primaryClick`. */
  public readonly href = input<string | undefined>(undefined);
  /** Stretch to the container's width. */
  public readonly fluid = input<boolean>(false);
  /** The viewer is the meeting organizer; only then is the delete offered. */
  public readonly canDelete = input<boolean>(false);
  public readonly deleted = input<boolean>(false);
  public readonly deleting = input<boolean>(false);
  /** The artifact was just restored and its link is not back yet: shown as a disabled button until it is. */
  public readonly pending = input<boolean>(false);
  /** The viewer is the meeting organizer; only then is a restore offered, and only for a recording or transcript. */
  public readonly canRestore = input<boolean>(false);
  public readonly restoring = input<boolean>(false);
  /** data-testid of the main button, kept from the plain button this replaces. */
  public readonly testId = input<string | undefined>(undefined);

  public readonly primaryClick = output<void>();
  public readonly deleteRequested = output<PastMeetingArtifactKind>();
  public readonly restoreRequested = output<PastMeetingArtifactKind>();

  private readonly platformId = inject(PLATFORM_ID);
  private readonly menu = viewChild<MenuComponent>('menu');
  /** The split control whose right edge the menu lines up with. */
  private readonly group = viewChild<ElementRef<HTMLElement>>('group');
  /** Smallest gap left between the menu and either viewport edge, in px. */
  private readonly viewportGutter = 8;

  protected readonly menuOpen = signal(false);
  protected readonly pendingTooltip = 'Restored. The link can take a minute to appear. If it does not, refresh the page.';
  protected readonly deletedTooltip: Signal<string> = computed(() => getPastMeetingArtifactDeletedTooltip(this.kind()));
  protected readonly restorable: Signal<boolean> = computed(() => this.canRestore() && isPastMeetingArtifactRestorable(this.kind()));
  protected readonly restoreLabel: Signal<string> = computed(() => `Restore ${PAST_MEETING_ARTIFACT_COPY[this.kind()].noun}`);
  protected readonly moreLabel: Signal<string> = computed(() => `More ${PAST_MEETING_ARTIFACT_COPY[this.kind()].noun} actions`);
  protected readonly menuItems: Signal<MenuItem[]> = this.initMenuItems();

  protected onPrimaryClick(): void {
    if (!this.href()) this.primaryClick.emit();
  }

  protected toggleMenu(event: MouseEvent, menu: MenuComponent): void {
    event.stopPropagation();
    menu.toggle(event);
  }

  /**
   * Lines the menu's right edge up with the split control's.
   * @description PrimeNG only left-aligns a popup. Runs next frame so it doesn't race PrimeNG's own
   * `left` write (see `VoteCreateMenuComponent.onShow`).
   */
  protected onMenuShow(): void {
    this.menuOpen.set(true);
    if (!isPlatformBrowser(this.platformId)) return;
    requestAnimationFrame(() => {
      const panel = this.menu()?.overlayElement() ?? null;
      const group = this.group()?.nativeElement;
      if (!panel || !group) return;
      panel.style.left = `${window.scrollX + this.alignedLeft(group.getBoundingClientRect(), panel.offsetWidth)}px`;
    });
  }

  private initMenuItems(): Signal<MenuItem[]> {
    return computed(() => [
      {
        label: `Delete ${PAST_MEETING_ARTIFACT_COPY[this.kind()].noun}`,
        icon: 'fa-light fa-trash-can',
        styleClass: 'text-red-500',
        automationId: `meeting-artifact-actions-delete-${this.kind()}`,
        command: () => this.deleteRequested.emit(this.kind()),
      },
    ]);
  }

  /** Viewport-relative `left` for a right-aligned panel, clamped inside the gutter on both sides. */
  private alignedLeft(groupRect: DOMRect, panelWidth: number): number {
    const furthestLeft = document.documentElement.clientWidth - panelWidth - this.viewportGutter;
    return Math.max(Math.min(groupRect.right - panelWidth, furthestLeft), this.viewportGutter);
  }
}
