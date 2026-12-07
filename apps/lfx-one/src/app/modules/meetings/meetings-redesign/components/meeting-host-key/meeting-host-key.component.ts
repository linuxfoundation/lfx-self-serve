// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { Clipboard } from '@angular/cdk/clipboard';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { UiButtonSize } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';

/**
 * The viewer's Zoom host key with how to claim host. Callers render it only for organizers and meeting hosts inside the join window.
 * @description The full section shows the masked key with show/hide and copy. The compact one is a "Host key" button that copies
 * the key without showing it, described by a tooltip on hover or keyboard focus. Clicks never reach a clickable card or row behind it.
 */
@Component({
  selector: 'lfx-meeting-host-key',
  imports: [UiButtonComponent],
  templateUrl: './meeting-host-key.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "compact() ? 'group/hk relative inline-flex flex-none' : 'flex flex-col gap-[10px] text-left font-inter'",
    '(pointerleave)': 'tooltipDismissed.set(false)',
    '(focusout)': 'tooltipDismissed.set(false)',
    '(keydown.escape)': 'tooltipDismissed.set(true)',
    // Lets a parent lift its stacking only while the tooltip shows: Escape hides it while hover or focus stays.
    '[attr.data-tooltip-dismissed]': 'tooltipDismissed() || null',
    // The tooltip can be hovered, so a click on it must not open the card or row behind.
    '(click)': '$event.stopPropagation()',
  },
})
export class MeetingHostKeyComponent {
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(UiToastService);
  private readonly injector = inject(Injector);
  private readonly value = viewChild<ElementRef<HTMLElement>>('value');

  public readonly hostKey = input.required<string>();
  /** The "Host key" copy button in place of the full section. */
  public readonly compact = input(false, { transform: booleanAttribute });
  /** Size of the compact button. */
  public readonly size = input<UiButtonSize>('default');

  /** Masked again whenever another key arrives. */
  protected readonly revealed = linkedSignal(() => {
    this.hostKey();
    return false;
  });
  /** Escape hides the compact tooltip until the pointer or focus leaves. */
  protected readonly tooltipDismissed = signal(false);
  protected readonly tooltipId = inject(_IdGenerator).getId('meeting-host-key-tip-');

  protected toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.revealed.update((revealed) => !revealed);
  }

  protected async copy(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const key = this.hostKey();
    try {
      await navigator.clipboard.writeText(key);
      this.toast.show({ variant: 'dark', message: 'Meeting host key copied to clipboard' });
    } catch {
      this.copyFallback(key);
    }
  }

  /** Without the Clipboard API the full section selects the shown key; the compact button, which never shows it, copies through a selected hidden field. */
  private copyFallback(key: string): void {
    if (!this.compact()) {
      this.revealed.set(true);
      afterNextRender(() => this.selectValue(), { injector: this.injector });
      this.toast.show({ variant: 'dark', message: 'Press ⌘C / Ctrl+C to copy' });
      return;
    }
    if (this.clipboard.copy(key)) {
      this.toast.show({ variant: 'dark', message: 'Meeting host key copied to clipboard' });
      return;
    }
    this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Copy failed', description: 'Unable to copy the host key.' });
  }

  private selectValue(): void {
    const element = this.value()?.nativeElement;
    const selection = element ? window.getSelection() : null;
    if (!element || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}
