// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PollType } from '@lfx-one/shared/enums';
import { UiTabItem } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteCreateMenuComponent } from '../vote-create-menu/vote-create-menu.component';
import { VotesPageHeaderComponent } from './votes-page-header.component';

@Component({ selector: 'lfx-vote-create-menu', template: '' })
class StubCreateMenuComponent {
  public readonly methodSelected = output<PollType>();
  public readonly isOpen = signal(false);
  public readonly toggle = vi.fn(() => this.isOpen.update((open) => !open));
  /** Stands in for the real menu's last-shown panel. */
  public panel: HTMLElement | null = null;
  public contains(node: Node | null): boolean {
    return !!node && !!this.panel?.contains(node);
  }
}

const TABS: UiTabItem[] = [
  { value: 'needs-vote', label: 'Needs your vote', count: 2, countLabel: '2 votes', highlightCount: true },
  { value: 'active', label: 'Open', count: 5, countLabel: '5 votes' },
  { value: 'ended', label: 'Closed' },
  { value: 'all', label: 'All', count: 9, countLabel: '9 votes' },
];

describe('VotesPageHeaderComponent', () => {
  let fixture: ComponentFixture<VotesPageHeaderComponent>;

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(async () => {
    TestBed.overrideComponent(VotesPageHeaderComponent, {
      remove: { imports: [VoteCreateMenuComponent] },
      add: { imports: [StubCreateMenuComponent] },
    });
    await TestBed.configureTestingModule({
      imports: [VotesPageHeaderComponent],
      providers: [{ provide: UserService, useValue: { impersonating: signal(false) } }],
    }).compileComponents();
    fixture = TestBed.createComponent(VotesPageHeaderComponent);
    fixture.componentRef.setInput('tabs', TABS);
    fixture.componentRef.setInput('tab', 'needs-vote');
    fixture.componentRef.setInput('meLens', true);
    await fixture.whenStable();
  });

  it('renders the title as the page heading with the Me lens description, and no Create vote', () => {
    expect(el('votes-page-title')?.tagName).toBe('H1');
    expect(el('votes-page-title')?.textContent?.trim()).toBe('Votes');
    expect(el('votes-page-description')?.textContent?.trim()).toBe('Votes you have been invited to across all foundations and projects.');
    expect(el('votes-page-create')).toBeNull();
  });

  it('sticks to the top of the page', () => {
    const header = el('votes-page-header') as HTMLElement;
    expect(header.tagName).toBe('HEADER');
    expect(header.className).toContain('sticky');
    expect(header.style.top).toBe('0px');
  });

  it('shows the project description and Create vote for a vote manager, and opens the method menu', async () => {
    fixture.componentRef.setInput('meLens', false);
    fixture.componentRef.setInput('canCreate', true);
    await fixture.whenStable();

    expect(el('votes-page-description')?.textContent?.trim()).toBe('Make decisions with your project groups.');
    const create = el('votes-page-create')?.querySelector('button') as HTMLButtonElement;
    expect(create.textContent).toContain('Create vote');
    expect(create.getAttribute('aria-expanded')).toBe('false');

    create.click();
    await fixture.whenStable();

    expect(create.getAttribute('aria-expanded')).toBe('true');
  });

  it('announces the menu and returns focus to Create vote when the menu closes with focus on the page', async () => {
    fixture.componentRef.setInput('meLens', false);
    fixture.componentRef.setInput('canCreate', true);
    await fixture.whenStable();
    const create = el('votes-page-create')?.querySelector('button') as HTMLButtonElement;
    const menu = fixture.debugElement.query((node) => node.componentInstance instanceof StubCreateMenuComponent).componentInstance as StubCreateMenuComponent;
    expect(create.getAttribute('aria-haspopup')).toBe('menu');

    menu.isOpen.set(true);
    await fixture.whenStable();
    (document.activeElement as HTMLElement | null)?.blur();
    menu.isOpen.set(false);
    await fixture.whenStable();

    expect(document.activeElement).toBe(create);
  });

  it('returns focus to Create vote when the menu closes while focus is still inside it', async () => {
    fixture.componentRef.setInput('meLens', false);
    fixture.componentRef.setInput('canCreate', true);
    await fixture.whenStable();
    const create = el('votes-page-create')?.querySelector('button') as HTMLButtonElement;
    const menu = fixture.debugElement.query((node) => node.componentInstance instanceof StubCreateMenuComponent).componentInstance as StubCreateMenuComponent;
    // Stands in for PrimeNG's popup list, which keeps focus until its overlay is removed.
    const list = document.createElement('ul');
    list.setAttribute('role', 'menu');
    list.tabIndex = -1;
    document.body.appendChild(list);
    menu.panel = list;

    try {
      menu.isOpen.set(true);
      await fixture.whenStable();
      list.focus();
      menu.isOpen.set(false);
      await fixture.whenStable();

      expect(document.activeElement).toBe(create);
    } finally {
      list.remove();
    }
  });

  it('leaves focus in another menu that opened as the Create vote menu closed', async () => {
    fixture.componentRef.setInput('meLens', false);
    fixture.componentRef.setInput('canCreate', true);
    await fixture.whenStable();
    const menu = fixture.debugElement.query((node) => node.componentInstance instanceof StubCreateMenuComponent).componentInstance as StubCreateMenuComponent;
    // The Create vote panel, and a row's More actions menu opened by the same click.
    const createPanel = document.createElement('ul');
    const rowMenu = document.createElement('ul');
    rowMenu.setAttribute('role', 'menu');
    rowMenu.tabIndex = -1;
    document.body.append(createPanel, rowMenu);
    menu.panel = createPanel;

    try {
      menu.isOpen.set(true);
      await fixture.whenStable();
      rowMenu.focus();
      menu.isOpen.set(false);
      await fixture.whenStable();

      expect(document.activeElement).toBe(rowMenu);
    } finally {
      createPanel.remove();
      rowMenu.remove();
    }
  });

  it('relays the picked voting method', async () => {
    fixture.componentRef.setInput('canCreate', true);
    await fixture.whenStable();
    const picked: PollType[] = [];
    fixture.componentInstance.createMethod.subscribe((method) => picked.push(method));

    fixture.debugElement.query((node) => node.componentInstance instanceof StubCreateMenuComponent).componentInstance.methodSelected.emit(PollType.MAJORITY);

    expect(picked).toEqual([PollType.MAJORITY]);
  });

  it('renders the tabs with counts, naming each count for screen readers, and reports a tab change', async () => {
    const changes: string[] = [];
    fixture.componentInstance.tabChange.subscribe((tab) => changes.push(tab));

    const needs = el('ui-tab-needs-vote') as HTMLButtonElement;
    expect(needs.getAttribute('aria-selected')).toBe('true');
    expect(needs.getAttribute('aria-label')).toBe('Needs your vote, 2 votes');
    expect(needs.getAttribute('aria-controls')).toBe('votes-list-panel-needs-vote');
    expect(el('ui-tab-count-needs-vote')?.hasAttribute('data-highlighted')).toBe(true);
    expect(el('ui-tab-count-ended')).toBeNull();

    (el('ui-tab-ended') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(changes).toEqual(['ended']);
  });
});
