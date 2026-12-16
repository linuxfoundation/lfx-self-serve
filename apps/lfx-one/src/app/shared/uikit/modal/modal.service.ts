// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator, FocusTrapFactory, InteractivityChecker } from '@angular/cdk/a11y';
import { hasModifierKey } from '@angular/cdk/keycodes';
import { ComponentType } from '@angular/cdk/overlay';
import { CdkDialogContainer, Dialog, DialogConfig, DialogRef } from '@angular/cdk/dialog';
import { inject, Injectable, TemplateRef } from '@angular/core';
import { UiModalConfig } from '@lfx-one/shared/interfaces';
import { OverlayStateService } from '@services/overlay-state.service';
import { filter, takeUntil } from 'rxjs';

/** Skips inert content: focusing it fails silently, so focus would stay outside the modal. */
class InertAwareInteractivityChecker extends InteractivityChecker {
  public override isFocusable(element: HTMLElement, config?: Parameters<InteractivityChecker['isFocusable']>[1]): boolean {
    return !element.closest('[inert]') && super.isFocusable(element, config);
  }

  public override isTabbable(element: HTMLElement): boolean {
    return !element.closest('[inert]') && super.isTabbable(element);
  }
}

/**
 * Opens content in a modal on top of the page. Pass a component or an `<ng-template>` whose root is a `lfx-ui-modal`.
 * Focus is trapped inside and returns to the element that had it, the page behind does not scroll, and Escape and a click on the
 * backdrop close it unless the config turns them off. Close it with the returned `DialogRef` or `inject(DialogRef)` from inside.
 */
@Injectable({ providedIn: 'root' })
export class UiModalService {
  private readonly dialog = inject(Dialog);
  private readonly ids = inject(_IdGenerator);
  private readonly overlayState = inject(OverlayStateService);

  /**
   * Opens the modal and returns its `DialogRef`; `ref.closed` emits the result. `dialogOverrides` replaces the placement and close
   * options a component built on the modal needs, like the drawer; the id, labelling, `disableClose` and focus handling stay the modal's.
   */
  public open<R = unknown, D = unknown, C = unknown>(
    content: ComponentType<C> | TemplateRef<C>,
    config: UiModalConfig<D> = {},
    dialogOverrides: Partial<Pick<DialogConfig<D, DialogRef<R, C>>, 'positionStrategy' | 'height' | 'maxWidth' | 'providers' | 'closePredicate'>> = {}
  ): DialogRef<R, C> {
    const id = this.ids.getId('lfx-ui-modal-');
    const closeOnEscape = config.closeOnEscape ?? true;
    const closeOnBackdropClick = config.closeOnBackdropClick ?? true;

    const ref = this.dialog.open<R, D, C>(content, {
      id,
      data: config.data,
      role: config.role ?? 'dialog',
      // No ariaModal: panes of a Select or Menu opened inside sit outside the dialog and would be treated as inert.
      autoFocus: config.autoFocus ?? 'first-tabbable',
      // The title inside lfx-ui-modal takes this id.
      ariaLabelledBy: `${id}-title`,
      ariaDescribedBy: config.describedBy ? `${id}-subtitle` : null,
      restoreFocus: true,
      // The focus trap and initial focus pass over inert content.
      container: {
        type: CdkDialogContainer,
        providers: () => [
          { provide: InteractivityChecker, useClass: InertAwareInteractivityChecker, deps: [] },
          { provide: FocusTrapFactory, deps: [] },
        ],
      },
      // The CDK closes on both Escape and backdrop click, or on neither. Split them here.
      disableClose: true,
      maxWidth: 'calc(100vw - 32px)',
      // The scrim colour is the ui-overlay token; the CDK's own 400ms fade is overridden with the library's.
      backdropClass: ['bg-ui-overlay', '!duration-ui-base', '!ease-ui-standard', 'motion-reduce:!transition-none'],
      ...dialogOverrides,
    });

    // Every uikit modal and drawer (UiDrawerService opens through here) registers while it is on screen, so the support launcher
    // steps aside (#5676). Content that closes itself while it is created has already completed `closed` by now, and a late
    // subscriber only sees the completion, so that releases the registration too.
    this.overlayState.register(id);
    const release = () => this.overlayState.unregister(id);
    ref.closed.subscribe({ next: release, complete: release });

    if (closeOnEscape) {
      ref.keydownEvents
        .pipe(
          // An Escape that cancels an IME composition is the input method's.
          filter((event) => event.key === 'Escape' && !event.defaultPrevented && !hasModifierKey(event) && !event.isComposing && event.keyCode !== 229),
          takeUntil(ref.closed)
        )
        .subscribe((event) => {
          event.preventDefault();
          ref.close();
        });
    }
    if (closeOnBackdropClick) {
      ref.backdropClick.pipe(takeUntil(ref.closed)).subscribe(() => ref.close());
    }
    return ref;
  }
}
