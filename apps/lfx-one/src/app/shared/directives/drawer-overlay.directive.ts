// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { DestroyRef, Directive, DoCheck, inject } from '@angular/core';
import { OverlayStateService } from '@services/overlay-state.service';
import { Drawer } from 'primeng/drawer';

/**
 * Registers every PrimeNG drawer with OverlayStateService while it is open, so the support launcher steps aside (#5676).
 * It reads `visible` rather than listening to `onShow`/`onHide`: PrimeNG emits no `onHide` when the owner closes the drawer
 * by flipping its `[(visible)]` model, which is how the vote-cast drawer closes on every path.
 * Add it to the `imports` of each component that renders a `<p-drawer>`; it attaches with no template change.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- must attach to every PrimeNG drawer without template edits
  selector: 'p-drawer',
})
export class DrawerOverlayDirective implements DoCheck {
  private readonly drawer = inject(Drawer, { self: true });
  private readonly overlayState = inject(OverlayStateService);
  private readonly id = inject(_IdGenerator).getId('p-drawer-');
  private wasVisible = false;

  public constructor() {
    // A drawer destroyed while open (route change, owner removed) must not keep the launcher hidden.
    inject(DestroyRef).onDestroy(() => this.overlayState.unregister(this.id));
  }

  public ngDoCheck(): void {
    const visible = this.drawer.visible;
    if (visible === this.wasVisible) {
      return;
    }
    this.wasVisible = visible;
    if (visible) {
      this.overlayState.register(this.id);
    } else {
      this.overlayState.unregister(this.id);
    }
  }
}
