// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { EventRegisterStep } from '@lfx-one/shared/interfaces';

/** The event look's form frame (#8130): the steps, the form and the summary beside it. */
@Component({
  selector: 'lfx-event-register-event-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register-event-frame.component.html',
  // How far the on-screen keyboard covers the page's foot, for the phone's bottom bar.
  host: { class: 'block', '[style.--keyboard-inset.px]': 'keyboardInset()' },
})
export class RegisterEventFrameComponent {
  public readonly steps = input.required<readonly EventRegisterStep[]>();
  /** Index of the step on screen. Earlier ones can be picked, later ones cannot. */
  public readonly current = input.required<number>();
  /** Blocks leaving the step, such as while a registration is being sent. */
  public readonly locked = input(false);
  public readonly stepSelected = output<number>();

  protected readonly keyboardInset = signal(0);

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // iOS keeps a fixed bar behind the keyboard: only the visual viewport says how much of the page it covers.
      const viewport = window.visualViewport;
      if (!viewport) return;
      const measure = (): void => this.keyboardInset.set(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
      viewport.addEventListener('resize', measure);
      viewport.addEventListener('scroll', measure);
      destroyRef.onDestroy(() => {
        viewport.removeEventListener('resize', measure);
        viewport.removeEventListener('scroll', measure);
      });
    });
  }
}
