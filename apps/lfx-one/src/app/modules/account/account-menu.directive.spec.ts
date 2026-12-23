// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { describe, expect, it } from 'vitest';

import { AccountMenuDirective, AccountMenuItemDirective } from './account-menu.directive';

@Component({
  selector: 'lfx-test-account-menu-host',
  imports: [UiMenuComponent, UiMenuItemComponent, AccountMenuDirective, AccountMenuItemDirective],
  templateUrl: './account-menu.directive.spec.html',
})
class HostComponent {}

describe('AccountMenuDirective and AccountMenuItemDirective', () => {
  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('gives the row menu its panel and 32px, 13px items, leaving other menus alone', async () => {
    const fixture = await render();
    const host = fixture.nativeElement as HTMLElement;
    const [accountMenu, otherMenu] = Array.from(host.querySelectorAll('lfx-ui-menu'));

    expect(accountMenu.classList).toContain('!p-[4px]');
    expect(otherMenu.classList).not.toContain('!p-[4px]');
    expect(host.querySelector('#make-primary')?.classList).toContain('!h-[32px]');
    expect(host.querySelector('#make-primary')?.classList).toContain('!text-[13px]');
    // Both the uikit item's own classes and these colour classes stay on the element.
    expect(host.querySelector('#make-primary')?.classList).toContain('h-ui-menu-item');
    expect(host.querySelector('#make-primary')?.classList).toContain('!text-ui-neutral-700');
    expect(host.querySelector('#plain')?.classList).not.toContain('!h-[32px]');
  });

  it('keeps the danger item red and shows a disabled item’s reason above it, not beside the menu', async () => {
    const fixture = await render();
    const deleteItem = fixture.debugElement.query(By.css('#delete'));

    expect(deleteItem.nativeElement.classList).toContain('text-ui-danger-700');
    expect(deleteItem.nativeElement.classList).toContain('[&:not([aria-disabled=true]):hover]:!bg-ui-danger-50');
    expect(deleteItem.nativeElement.classList).not.toContain('!text-ui-neutral-700');
    expect(deleteItem.nativeElement.getAttribute('aria-disabled')).toBe('true');
    expect(deleteItem.injector.get(UiTooltipDirective).hostSide()).toBe('top');
    expect(fixture.debugElement.query(By.css('#plain')).injector.get(UiTooltipDirective).hostSide()).toBe('right');
  });
});
