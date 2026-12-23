// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ComposerMenuItemDirective } from './composer-menu-item.directive';
import { ComposerMenuComponent } from './composer-menu.component';

@Component({
  selector: 'lfx-composer-menu-test-host',
  imports: [ComposerMenuComponent, ComposerMenuItemDirective],
  templateUrl: './composer-menu.component.spec.html',
})
class MenuHostComponent {
  public readonly open = signal(false);
  public readonly items = signal(['a', 'b', 'c']);
  public readonly closeOnPick = signal(true);
  public readonly picked = signal('');
  public readonly note = signal(false);
}

describe('ComposerMenuComponent', () => {
  let fixture: ComponentFixture<MenuHostComponent>;

  const el = (testId: string): HTMLElement | null => document.querySelector(`[data-testid="${testId}"]`);
  const key = (target: Element | null, name: string): void => {
    target?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  };
  const openMenu = async (): Promise<void> => {
    el('trigger')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(MenuHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });
  afterEach(() => fixture.nativeElement.remove());

  it('moves through enabled options with arrows, Home and End, wrapping at the ends', async () => {
    await openMenu();
    expect(document.activeElement).toBe(el('item-a'));

    key(el('item-a'), 'ArrowUp');
    expect(document.activeElement).toBe(el('item-c'));
    key(el('item-c'), 'ArrowDown');
    expect(document.activeElement).toBe(el('item-a'));
    key(el('item-a'), 'End');
    expect(document.activeElement).toBe(el('item-c'));
    key(el('item-c'), 'Home');
    expect(document.activeElement).toBe(el('item-a'));
  });

  it.each(['Escape', 'Tab'])('closes on %s and returns focus to the trigger', async (name) => {
    await openMenu();
    key(el('item-a'), name);
    fixture.detectChanges();

    expect(el('composer-menu')).toBeNull();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(document.activeElement).toBe(el('trigger'));
  });

  it('returns focus to the trigger after an outside click', async () => {
    await openMenu();
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    fixture.detectChanges();

    expect(el('composer-menu')).toBeNull();
    expect(document.activeElement).toBe(el('trigger'));
  });

  it('closes after a pick, or stays open for several picks', async () => {
    await openMenu();
    el('item-b')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked()).toBe('b');
    expect(el('composer-menu')).toBeNull();

    fixture.componentInstance.closeOnPick.set(false);
    await openMenu();
    el('item-c')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked()).toBe('c');
    expect(el('composer-menu')).not.toBeNull();
  });

  it('skips an aria-disabled option for focus and arrows, and stays open when it is clicked', async () => {
    fixture.componentInstance.note.set(true);
    fixture.componentInstance.items.set(['a', 'b']);
    await openMenu();
    expect(document.activeElement).toBe(el('item-a'));

    key(el('item-a'), 'ArrowUp');
    expect(document.activeElement).toBe(el('item-b'));
    key(el('item-b'), 'Home');
    expect(document.activeElement).toBe(el('item-a'));

    el('item-note')?.click();
    fixture.detectChanges();
    expect(el('composer-menu')).not.toBeNull();
  });

  it('focuses the panel when no option is enabled, so Escape still closes it', async () => {
    fixture.componentInstance.items.set(['off']);
    await openMenu();
    expect(document.activeElement).toBe(el('composer-menu'));

    key(el('composer-menu'), 'Escape');
    fixture.detectChanges();
    expect(el('composer-menu')).toBeNull();
  });
});
