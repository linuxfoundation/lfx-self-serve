// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkConnectedOverlay, type ConnectedPosition } from '@angular/cdk/overlay';
import { DOCUMENT } from '@angular/common';
import { Component, computed, ElementRef, inject, input, model, signal, type Signal, viewChild } from '@angular/core';
import type { ComposerMenuPlacement, UiPopoverAlign } from '@lfx-one/shared/interfaces';
import { composerMenuPlacement } from '@lfx-one/shared/utils';

/**
 * A dropdown panel for the redesigned composer's Guests step, opened from `origin`.
 * @description Opens in an overlay, so it is never clipped and never scrolls the form. It goes below the trigger
 * unless there is more room above, and its height is capped to the part of the step on screen.
 */
@Component({
  selector: 'lfx-composer-menu',
  imports: [CdkConnectedOverlay],
  templateUrl: './composer-menu.component.html',
})
export class ComposerMenuComponent {
  private readonly document = inject(DOCUMENT);

  /** The element the panel lines up with, usually a wrapper around the trigger. */
  public readonly origin = input.required<HTMLElement>();
  public readonly ariaLabel = input.required<string>();
  public readonly align = input<UiPopoverAlign>('start');
  public readonly multiselectable = input<boolean>(false);
  /** Closes the panel after an option is clicked. */
  public readonly closeOnPick = input<boolean>(true);
  public readonly open = model<boolean>(false);

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  protected readonly placement = signal<ComposerMenuPlacement>({ up: false, maxHeight: 360 });
  protected readonly positions: Signal<ConnectedPosition[]> = computed(() => {
    const x = this.align();
    return [
      this.placement().up
        ? { originX: x, originY: 'top', overlayX: x, overlayY: 'bottom', offsetY: -4 }
        : { originX: x, originY: 'bottom', overlayX: x, overlayY: 'top', offsetY: 4 },
    ];
  });

  public toggle(): void {
    if (this.open()) {
      this.close(false);
      return;
    }
    this.placement.set(this.measure());
    this.open.set(true);
  }

  public close(refocus: boolean): void {
    this.open.set(false);
    if (refocus) {
      this.origin().querySelector<HTMLElement>('button')?.focus();
    }
  }

  protected onAttach(): void {
    const options = this.options();
    // With no enabled option the panel takes focus, so Escape still reaches it rather than the dialog.
    (options.find((option) => option.getAttribute('aria-selected') === 'true') ?? options[0] ?? this.panel()?.nativeElement)?.focus();
  }

  protected onClick(event: MouseEvent): void {
    if (this.closeOnPick() && (event.target as HTMLElement).closest('[role="option"]:not(:disabled):not([aria-disabled="true"])')) {
      this.close(true);
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      this.close(true);
      return;
    }
    const options = this.options();
    const at = options.indexOf(event.target as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
    if (next === undefined || options.length === 0) {
      return;
    }
    event.preventDefault();
    options[(next + options.length) % options.length].focus();
  }

  private options(): HTMLElement[] {
    return Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>('[role="option"]:not(:disabled):not([aria-disabled="true"])') ?? []);
  }

  /** Room between the sticky step header and the bar below the form; the window when the trigger sits elsewhere. */
  private measure(): ComposerMenuPlacement {
    const trigger = this.origin().getBoundingClientRect();
    const scroller = this.origin().closest<HTMLElement>('[data-composer-menu-bounds]');
    const area = scroller?.getBoundingClientRect() ?? { top: 0, bottom: this.document.defaultView?.innerHeight ?? 0 };
    const header = scroller?.querySelector<HTMLElement>('[data-composer-menu-top]')?.getBoundingClientRect();
    return composerMenuPlacement(trigger, { top: Math.max(area.top, header?.bottom ?? area.top), bottom: area.bottom }, 360);
  }
}
