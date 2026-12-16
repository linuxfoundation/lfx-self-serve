// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { OverlayStateService } from '@services/overlay-state.service';
import { DrawerModule } from 'primeng/drawer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawerOverlayDirective } from './drawer-overlay.directive';

@Component({
  selector: 'lfx-drawer-overlay-test',
  imports: [DrawerModule, DrawerOverlayDirective],
  template: `<p-drawer [(visible)]="first" position="right"><span>First</span></p-drawer>
    <p-drawer [(visible)]="second" position="right"><span>Second</span></p-drawer>`,
})
class HostComponent {
  public readonly first = signal(false);
  public readonly second = signal(false);
}

describe('DrawerOverlayDirective', () => {
  let overlayState: OverlayStateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    overlayState = TestBed.inject(OverlayStateService);
  });

  afterEach(() => vi.restoreAllMocks());

  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('attaches to each p-drawer and resolves the drawer on its own host', async () => {
    const fixture = await render();
    expect(fixture.debugElement.queryAll(By.directive(DrawerOverlayDirective))).toHaveLength(2);
    expect(overlayState.anyOpen()).toBe(false);
    fixture.destroy();
  });

  it('registers when the owner opens the drawer and unregisters when the owner closes it programmatically', async () => {
    const fixture = await render();
    fixture.componentInstance.first.set(true);
    await fixture.whenStable();
    expect(overlayState.anyOpen()).toBe(true);

    // The owner flips its model, as the vote-cast drawer does: PrimeNG emits no onHide on this path.
    fixture.componentInstance.first.set(false);
    await fixture.whenStable();
    expect(overlayState.anyOpen()).toBe(false);
    fixture.destroy();
  });

  it('unregisters when the drawer is destroyed while open', async () => {
    const fixture = await render();
    fixture.componentInstance.first.set(true);
    await fixture.whenStable();
    expect(overlayState.anyOpen()).toBe(true);

    fixture.destroy();
    expect(overlayState.anyOpen()).toBe(false);
  });

  it('does not re-register on a change-detection pass that leaves visible unchanged', async () => {
    const fixture = await render();
    const register = vi.spyOn(overlayState, 'register');
    const unregister = vi.spyOn(overlayState, 'unregister');
    fixture.componentInstance.first.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(register).toHaveBeenCalledTimes(1);
    expect(unregister).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('keeps the overlay open until both stacked drawers close', async () => {
    const fixture = await render();
    const register = vi.spyOn(overlayState, 'register');
    fixture.componentInstance.first.set(true);
    await fixture.whenStable();
    fixture.componentInstance.second.set(true);
    await fixture.whenStable();
    const ids = register.mock.calls.map(([id]) => id);
    expect(new Set(ids).size).toBe(2);

    fixture.componentInstance.second.set(false);
    await fixture.whenStable();
    expect(overlayState.anyOpen()).toBe(true);

    fixture.componentInstance.first.set(false);
    await fixture.whenStable();
    expect(overlayState.anyOpen()).toBe(false);
    fixture.destroy();
  });
});
