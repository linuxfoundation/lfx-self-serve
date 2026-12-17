// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GroupListFilterChip, GroupListToolbarView } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { describe, expect, it } from 'vitest';

import { GroupListToolbarComponent } from './group-list-toolbar.component';

@Component({
  selector: 'lfx-group-list-toolbar-test-host',
  imports: [GroupListToolbarComponent, UiButtonComponent],
  template:
    '<lfx-group-list-toolbar viewLabel="Votes view" [views]="views()" [(view)]="view" [searchPlaceholder]="placeholder()" [(search)]="search" [filters]="withFilters() ? panel : null" [filterCount]="chips().length" [chips]="chips()" (chipRemoved)="removed.set($event)" (filtersReset)="resets.set(resets() + 1)"><lfx-ui-button toolbarActions iconOnly icon="fa-light fa-plus" ariaLabel="Create Vote" data-testid="host-action" /></lfx-group-list-toolbar><ng-template #panel><span data-testid="host-filter-field">Type</span></ng-template>',
})
class HostComponent {
  public readonly views = signal<GroupListToolbarView[]>([
    { value: 'all', label: 'All', count: 4 },
    { value: 'active', label: 'Active', count: 1 },
  ]);
  public readonly view = signal<string | null>('all');
  public readonly placeholder = signal('Search votes...');
  public readonly search = signal('');
  public readonly withFilters = signal(true);
  public readonly chips = signal<GroupListFilterChip[]>([{ key: 'type', prefix: 'Type:', label: 'Majority' }]);
  public readonly removed = signal('');
  public readonly resets = signal(0);
}

describe('GroupListToolbarComponent', () => {
  async function setup(): Promise<{ host: HostComponent; el: HTMLElement; tick: () => Promise<void> }> {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return { host: fixture.componentInstance, el: fixture.nativeElement, tick: () => fixture.whenStable() };
  }

  it('renders the views with counts, the projected action, search, a counted filter button and chips', async () => {
    const { el } = await setup();
    const q = (id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);

    expect(q('ui-switch-track')?.getAttribute('aria-label')).toBe('Votes view');
    expect(Array.from(el.querySelectorAll('[data-testid="ui-switch-option-count"]')).map((n) => n.textContent?.trim())).toEqual(['4', '1']);
    expect(q('group-list-toolbar-actions')?.querySelector('[data-testid="host-action"]')).not.toBeNull();
    expect(q('group-list-toolbar-search')).not.toBeNull();
    expect(q('group-list-toolbar-filter-count')?.textContent?.trim()).toBe('1');
    expect(q('group-list-toolbar-filters')?.querySelector('button')?.getAttribute('aria-label')).toBe('Filters, 1 applied');
    expect(q('group-list-toolbar-chip')?.textContent).toContain('Majority');
  });

  it('writes the chosen view and search back, and reports a removed chip', async () => {
    const { host, el, tick } = await setup();

    (el.querySelectorAll('[data-testid="ui-switch-option-input"]')[1] as HTMLInputElement).click();
    const input = el.querySelector('[data-testid="group-list-toolbar-search"] input') as HTMLInputElement;
    input.value = 'budget';
    input.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="group-list-toolbar-chip"] button') as HTMLButtonElement).click();
    await tick();

    expect(host.view()).toBe('active');
    expect(host.search()).toBe('budget');
    expect(host.removed()).toBe('type');
  });

  it('hides the search, filters and chips it is not given', async () => {
    const { host, el, tick } = await setup();
    host.placeholder.set('');
    host.withFilters.set(false);
    host.chips.set([]);
    await tick();

    for (const id of ['group-list-toolbar-search', 'group-list-toolbar-filters', 'group-list-toolbar-chips']) {
      expect(el.querySelector(`[data-testid="${id}"]`)).toBeNull();
    }
  });
});
