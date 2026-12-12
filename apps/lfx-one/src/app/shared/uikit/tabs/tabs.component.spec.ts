// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTabItem } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiTabsComponent } from './tabs.component';

describe('UiTabsComponent', () => {
  const tabs: UiTabItem[] = [
    { value: 'upcoming', label: 'Upcoming', count: 12 },
    { value: 'past', label: 'Past', count: 0, countLabel: '0 meetings' },
    { value: 'drafts', label: 'Drafts', disabled: true, disabledReason: 'Drafts are not available yet' },
  ];

  let fixture: ComponentFixture<UiTabsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [UiTabsComponent] }).compileComponents();
    fixture = TestBed.createComponent(UiTabsComponent);
    fixture.componentRef.setInput('tabs', tabs);
    fixture.componentRef.setInput('ariaLabel', 'Meetings');
    fixture.componentInstance.value.set('upcoming');
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
    vi.useRealTimers();
  });

  function tab(value: string): HTMLButtonElement {
    return fixture.nativeElement.querySelector(`[data-testid="ui-tab-${value}"]`) as HTMLButtonElement;
  }

  async function press(value: string, key: string): Promise<void> {
    tab(value).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }

  it('renders a labelled tablist with one tab per item', () => {
    expect(fixture.nativeElement.querySelector('[role="tablist"]').getAttribute('aria-label')).toBe('Meetings');
    expect(fixture.nativeElement.querySelectorAll('[role="tab"]')).toHaveLength(3);
  });

  it('shows counts, including zero, only where given', () => {
    expect(tab('upcoming').textContent).toContain('12');
    expect(tab('past').querySelector('[data-testid="ui-tab-count-past"]')?.textContent).toBe('0');
    expect(tab('drafts').querySelector('[data-testid="ui-tab-count-drafts"]')).toBeNull();
  });

  it('shows a count that asks for attention in an accent pill, and other counts plainly', async () => {
    fixture.componentRef.setInput('tabs', [
      { value: 'needs', label: 'Needs your vote', count: 3, countLabel: '3 votes', highlightCount: true },
      { value: 'open', label: 'Open', count: 5 },
    ]);
    await fixture.whenStable();

    const highlighted = tab('needs').querySelector('[data-testid="ui-tab-count-needs"]') as HTMLElement;
    expect(highlighted.textContent?.trim()).toBe('3');
    expect(highlighted.hasAttribute('data-highlighted')).toBe(true);
    expect(highlighted.className).toContain('bg-ui-accent-500');
    expect(tab('needs').getAttribute('aria-label')).toBe('Needs your vote, 3 votes');
    expect(tab('open').querySelector('[data-testid="ui-tab-count-open"]')?.hasAttribute('data-highlighted')).toBe(false);
  });

  it('marks the selected tab and keeps only it in the tab order', () => {
    expect(tab('upcoming').getAttribute('aria-selected')).toBe('true');
    expect(tab('upcoming').getAttribute('tabindex')).toBe('0');
    expect(tab('upcoming').className).toContain('aria-selected:after:bg-ui-accent-500');
    expect(tab('upcoming').className).toContain('aria-selected:font-medium');
    expect(tab('past').getAttribute('aria-selected')).toBe('false');
    expect(tab('past').getAttribute('tabindex')).toBe('-1');
  });

  it('keeps exactly one tab in the tab order when the value matches no tab', async () => {
    for (const value of ['', 'nope', 'drafts']) {
      fixture.componentInstance.value.set(value);
      await fixture.whenStable();
      const inOrder = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')).filter((t) => (t as HTMLElement).getAttribute('tabindex') === '0');
      expect(inOrder).toHaveLength(1);
      expect(inOrder[0]).toBe(tab('upcoming'));
    }
  });

  it('adds no ids or aria-controls without an idPrefix', () => {
    expect(tab('upcoming').getAttribute('id')).toBeNull();
    expect(tab('upcoming').getAttribute('aria-controls')).toBeNull();
  });

  it('links each tab to its panel when an idPrefix is set', async () => {
    fixture.componentRef.setInput('idPrefix', 'meetings');
    await fixture.whenStable();

    expect(tab('past').getAttribute('id')).toBe('meetings-tab-past');
    expect(tab('past').getAttribute('aria-controls')).toBe('meetings-panel-past');
  });

  it('uses the default 14px underline tab with exact px spacing', () => {
    const list = fixture.nativeElement.querySelector('[role="tablist"]') as HTMLElement;

    expect(list.className).toContain('gap-[24px]');
    expect(list.className).toContain('overflow-x-auto');
    expect(list.className).toContain('shrink-0');
    expect(list.className).toContain('max-w-full');
    expect((fixture.nativeElement as HTMLElement).className).toContain('flex-wrap');
    expect((fixture.nativeElement as HTMLElement).className).toContain('gap-[16px]');
    expect((fixture.nativeElement as HTMLElement).className).toContain('shadow-[inset_0_-1px_0_0]');
    expect((fixture.nativeElement as HTMLElement).className).toContain('shadow-ui-neutral-alpha-200');
    expect((fixture.nativeElement as HTMLElement).className).not.toContain('var(');
    expect(tab('upcoming').className).toContain('label-14');
    expect(tab('upcoming').className).toContain('pt-[8px]');
    expect(tab('upcoming').className).toContain('pb-[14px]');
    expect(tab('upcoming').className).toContain('gap-[7px]');
    expect(tab('upcoming').className).toContain('aria-selected:after:h-[2px]');
    expect(tab('upcoming').className).toContain('text-ui-neutral-700');
    expect(tab('upcoming').className).toContain('hover:text-ui-neutral-900');
    expect(tab('upcoming').className).toContain('duration-ui-base');
    expect(tab('upcoming').className).toContain('focus-visible:shadow-focus');
  });

  it('uses 13px text and 11px bottom padding when small', async () => {
    fixture.componentRef.setInput('size', 'small');
    await fixture.whenStable();

    expect(tab('upcoming').className).toContain('text-[13px]');
    expect(tab('upcoming').className).toContain('pb-[11px]');
    expect(tab('upcoming').className).not.toContain('pb-[14px]');
  });

  it('renders 32px pills without a rule when secondary, whatever the size', async () => {
    fixture.componentRef.setInput('variant', 'secondary');
    fixture.componentRef.setInput('size', 'small');
    await fixture.whenStable();
    const list = fixture.nativeElement.querySelector('[role="tablist"]') as HTMLElement;

    expect(list.className).toContain('gap-[4px]');
    expect((fixture.nativeElement as HTMLElement).className).not.toContain('shadow-');
    expect(tab('upcoming').className).toContain('h-[32px]');
    expect(tab('upcoming').className).toContain('px-[12px]');
    expect(tab('upcoming').className).toContain('aria-selected:before:bg-ui-accent-100');
    expect(tab('upcoming').className).toContain('aria-selected:text-ui-accent-700');
    expect(tab('upcoming').className).toContain('text-ui-neutral-600');
    expect(tab('upcoming').className).toContain('hover:text-ui-neutral-900');
    expect(tab('upcoming').className).toContain('motion-reduce:before:transition-none');
    expect(tab('upcoming').className).not.toContain('pb-[11px]');
    expect(tab('upcoming').className).not.toContain('text-[13px]');
  });

  it('leaves the focus ring room inside the scroll area without moving the layout', () => {
    const list = fixture.nativeElement.querySelector('[role="tablist"]') as HTMLElement;

    for (const cls of ['p-[4px]', '-mx-[4px]', '-my-[4px]']) expect(list.className).toContain(cls);
    expect(list.className).not.toContain('pointer-events');
    expect(tab('upcoming').className).not.toContain('pointer-events');
  });

  it('keeps the tab width steady with a hidden bold copy of the label', () => {
    const label = tab('upcoming').querySelector('span') as HTMLElement;

    expect(label.getAttribute('data-label')).toBe('Upcoming');
    expect(label.className).toContain('after:content-[attr(data-label)]');
    expect(label.className).toContain('after:font-medium');
    expect(label.textContent).toBe('Upcoming');
  });

  it('shows an optional 14px icon before the label, 13px when small', async () => {
    fixture.componentRef.setInput('tabs', [{ value: 'gh', label: 'GitHub', icon: 'fa-brands fa-github' }]);
    await fixture.whenStable();
    const icon = tab('gh').querySelector('i') as HTMLElement;

    expect(icon.className).toContain('fa-github');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.style.fontSize).toBe('14px');
    expect(tab('gh').firstElementChild).toBe(icon);

    fixture.componentRef.setInput('size', 'small');
    await fixture.whenStable();

    expect(icon.style.fontSize).toBe('13px');
  });

  it('adds the spoken count to the accessible name only where given', () => {
    expect(tab('past').getAttribute('aria-label')).toBe('Past, 0 meetings');
    expect(tab('upcoming').getAttribute('aria-label')).toBeNull();
  });

  it('renders a disabled tab as aria-disabled, out of the tab order and greyed', () => {
    expect(tab('drafts').getAttribute('aria-disabled')).toBe('true');
    expect(tab('drafts').hasAttribute('disabled')).toBe(false);
    expect(tab('drafts').getAttribute('tabindex')).toBe('-1');
    expect(tab('drafts').className).toContain('aria-disabled:text-ui-neutral-400');
    expect(tab('drafts').className).toContain('aria-disabled:cursor-not-allowed');
    expect(tab('upcoming').getAttribute('aria-disabled')).toBeNull();
    expect(tab('upcoming').className).toContain('cursor-pointer');
  });

  it('explains a disabled tab in a tooltip on hover, and shows none on enabled tabs', async () => {
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const hover = async (target: HTMLElement) => {
      target.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
    };

    await hover(tab('past'));
    expect(container.querySelector('[data-testid="ui-tooltip"]')).toBeNull();

    await hover(tab('drafts'));
    expect(container.querySelector('[data-testid="ui-tooltip"]')?.textContent?.trim()).toBe('Drafts are not available yet');
  });

  it('selects a tab on click', async () => {
    tab('past').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.value()).toBe('past');
    expect(tab('past').getAttribute('aria-selected')).toBe('true');
  });

  it('does not select a disabled tab', async () => {
    tab('drafts').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.value()).toBe('upcoming');
  });

  it('moves with the arrow keys, wrapping and landing on disabled tabs without selecting them', async () => {
    await press('upcoming', 'ArrowRight');
    expect(fixture.componentInstance.value()).toBe('past');
    expect(document.activeElement).toBe(tab('past'));

    await press('past', 'ArrowRight');
    expect(document.activeElement).toBe(tab('drafts'));
    expect(fixture.componentInstance.value()).toBe('past');

    await press('drafts', 'ArrowRight');
    expect(fixture.componentInstance.value()).toBe('upcoming');
    expect(document.activeElement).toBe(tab('upcoming'));

    await press('upcoming', 'ArrowLeft');
    expect(document.activeElement).toBe(tab('drafts'));
    expect(fixture.componentInstance.value()).toBe('upcoming');

    await press('drafts', 'ArrowLeft');
    expect(fixture.componentInstance.value()).toBe('past');
  });

  it('jumps to the first and last tab with Home and End, even when the last is disabled', async () => {
    await press('upcoming', 'End');
    expect(document.activeElement).toBe(tab('drafts'));
    expect(fixture.componentInstance.value()).toBe('upcoming');

    await press('drafts', 'Home');
    expect(document.activeElement).toBe(tab('upcoming'));
    expect(fixture.componentInstance.value()).toBe('upcoming');
  });

  it('makes a focused disabled tab the only tab stop, and restores the resting stop on blur, so Tab and Shift+Tab leave the list', async () => {
    const stops = () => Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')).filter((t) => (t as HTMLElement).getAttribute('tabindex') === '0');
    await press('past', 'ArrowRight');
    await fixture.whenStable();

    expect(document.activeElement).toBe(tab('drafts'));
    expect(stops()).toEqual([tab('drafts')]);

    tab('drafts').blur();
    await fixture.whenStable();
    expect(stops()).toEqual([tab('upcoming')]);
  });

  it('does not select a disabled tab when it is activated', async () => {
    await press('past', 'ArrowRight');
    tab('drafts').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.value()).toBe('upcoming');
  });

  it('opens the reason tooltip when arrow keys move focus onto a disabled tab', async () => {
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    tab('past').focus();
    tab('past').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);

    expect(document.activeElement).toBe(tab('drafts'));
    expect(container.querySelector('[data-testid="ui-tooltip"]')?.textContent?.trim()).toBe('Drafts are not available yet');
  });

  it('moves focus to the newly selected tab', async () => {
    await press('upcoming', 'ArrowRight');
    expect(document.activeElement).toBe(tab('past'));
  });

  it('renders projected content after the tablist, inside the ruled host', async () => {
    @Component({
      selector: 'lfx-ui-test-tabs-host',
      imports: [UiTabsComponent],
      template: `<lfx-ui-tabs [tabs]="tabs"><span data-testid="trailing">Search</span></lfx-ui-tabs>`,
    })
    class HostComponent {
      protected readonly tabs = tabs;
    }
    const host = TestBed.createComponent(HostComponent);
    await host.whenStable();

    const tabsHost = host.nativeElement.querySelector('lfx-ui-tabs') as HTMLElement;
    expect(tabsHost.lastElementChild?.getAttribute('data-testid')).toBe('trailing');
    expect(tabsHost.firstElementChild?.getAttribute('role')).toBe('tablist');
    host.destroy();
  });

  it('shows a 7px dot in the tone colour before the label, only where given', async () => {
    fixture.componentRef.setInput('tabs', [
      { value: 'all', label: 'All' },
      { value: 'boards', label: 'Boards', count: 2, dotTone: 'feature' },
    ]);
    await fixture.whenStable();

    const dot = tab('boards').querySelector('[data-testid="ui-tab-dot-boards"]') as HTMLElement;
    expect(dot.className).toContain('h-[7px] w-[7px]');
    expect(dot.className).toContain('rounded-ui-full');
    expect(dot.className).toContain('bg-ui-feature-700');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(tab('boards').firstElementChild).toBe(dot);
    expect(tab('all').querySelector('[data-testid^="ui-tab-dot-"]')).toBeNull();
  });

  it.each([
    ['neutral', 'bg-ui-neutral-500'],
    ['accent', 'bg-ui-accent-600'],
    ['feature', 'bg-ui-feature-700'],
    ['warning', 'bg-ui-warning-600'],
    ['danger', 'bg-ui-danger-600'],
    ['success', 'bg-ui-success-600'],
  ] as const)('colours a %s dot with %s', async (dotTone, colour) => {
    fixture.componentRef.setInput('tabs', [{ value: 'x', label: 'X', dotTone }]);
    await fixture.whenStable();
    expect(tab('x').querySelector('[data-testid="ui-tab-dot-x"]')?.className).toContain(colour);
  });

  describe('collapseToSelect', () => {
    const typeTabs: UiTabItem[] = [
      { value: 'all', label: 'All', count: 42, icon: 'fa-light fa-layer-group' },
      { value: 'boards', label: 'Boards', count: 2, dotTone: 'feature', countLabel: '2 groups' },
      { value: 'sigs', label: 'SIGs', count: 11, dotTone: 'accent' },
      { value: 'other', label: 'Other', count: 4, dotTone: 'neutral', disabled: true },
    ];
    let observers: (() => void)[] = [];
    const resize = (): void => observers.forEach((callback) => callback());
    let listWidth = 900;
    let rowWidth = 600;
    let collapsing: ComponentFixture<UiTabsComponent>;
    let row: HTMLElement | null = null;

    beforeEach(async () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          public observe = vi.fn();
          public disconnect = vi.fn();
          public constructor(callback: () => void) {
            observers.push(callback);
          }
        }
      );
      // The tab list reports its content width; the host reports the row's width.
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.getAttribute('role') === 'tablist' ? listWidth : 0;
      });
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this === row ? rowWidth : 0;
      });
      observers = [];
      listWidth = 900;
      rowWidth = 600;
      collapsing = TestBed.createComponent(UiTabsComponent);
      row = collapsing.nativeElement;
      collapsing.componentRef.setInput('tabs', typeTabs);
      collapsing.componentRef.setInput('ariaLabel', 'Group type');
      collapsing.componentRef.setInput('collapseToSelect', true);
      collapsing.componentInstance.value.set('boards');
      await collapsing.whenStable();
    });

    afterEach(() => {
      collapsing.destroy();
      delete (document as { fonts?: unknown }).fonts;
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    const el = (testId: string): HTMLElement | null => collapsing.nativeElement.querySelector(`[data-testid="${testId}"]`);
    const trigger = (): HTMLElement => el('ui-select-trigger') as HTMLElement;

    it('keeps the tabs when the input is off, however narrow the row', async () => {
      collapsing.componentRef.setInput('collapseToSelect', false);
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).toBeNull();
      expect(el('ui-tabs-list')?.hasAttribute('inert')).toBe(false);
      expect(collapsing.nativeElement.className).not.toContain('relative');
    });

    it('swaps the tabs for a labelled select when they do not fit', () => {
      expect(el('ui-tabs-select')).not.toBeNull();
      expect(trigger().getAttribute('aria-label')).toBe('Group type');
      const list = el('ui-tabs-list') as HTMLElement;
      expect(list.hasAttribute('inert')).toBe(true);
      for (const name of ['invisible', 'absolute', 'right-[4px]', 'w-max', 'max-w-none']) expect(list.classList).toContain(name);
    });

    it('shows the chosen tab with its dot and count in the trigger', () => {
      const value = trigger().querySelector('[data-testid="ui-tabs-value-boards"]') as HTMLElement;
      expect(value.querySelector('[data-testid="ui-tab-dot-boards"]')?.className).toContain('bg-ui-feature-700');
      expect(value.textContent).toContain('Boards');
      expect(value.textContent).toContain('2');
      expect(value.textContent).toContain('2 groups');
    });

    it('keeps the accent pill of a highlighted count in the trigger and the list', async () => {
      collapsing.componentRef.setInput('tabs', [{ ...typeTabs[1], highlightCount: true }, typeTabs[2]]);
      await collapsing.whenStable();
      const pill = trigger().querySelector('[data-testid="ui-tabs-value-boards"] [data-highlighted]') as HTMLElement;
      expect(pill.textContent?.trim()).toBe('2');
      expect(pill.className).toContain('bg-ui-accent-500');

      trigger().click();
      await collapsing.whenStable();
      const options = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-option"]'));
      expect(options[0].querySelector('[data-highlighted]')?.textContent?.trim()).toBe('2');
      expect(options[1].querySelector('[data-highlighted]')).toBeNull();
      expect(options[1].textContent).toContain('11');
    });

    it("shows a chosen tab's selectLabel in the trigger instead of its label and count, and keeps the label in the list", async () => {
      collapsing.componentRef.setInput('tabs', [{ ...typeTabs[0], selectLabel: 'All types' }, ...typeTabs.slice(1)]);
      collapsing.componentInstance.value.set('all');
      await collapsing.whenStable();
      expect(trigger().querySelector('[data-testid="ui-tabs-value-label"]')?.textContent?.trim()).toBe('All types');
      expect(trigger().querySelector('[data-testid="ui-tabs-value-all"]')).toBeNull();

      trigger().click();
      await collapsing.whenStable();
      expect(document.querySelector('[data-testid="ui-option"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('All42');
    });

    it('lists every tab with its icon, dot and count, keeps a dot-width spacer for dotless tabs, and disables disabled tabs', async () => {
      trigger().click();
      await collapsing.whenStable();

      const options = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-option"]'));
      expect(options.map((o) => o.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['All42', 'Boards2, 2 groups', 'SIGs11', 'Other4']);
      expect(options[0].querySelector('.w-\\[7px\\]')).not.toBeNull();
      expect(options[0].querySelector('[data-testid="ui-option-icon"] i')?.className).toContain('fa-layer-group');
      expect(options[2].querySelector('[data-testid="ui-tab-dot-sigs"]')?.className).toContain('bg-ui-accent-600');
      expect(options[3].getAttribute('aria-disabled')).toBe('true');
      expect(options[1].getAttribute('aria-selected')).toBe('true');
    });

    it("shows the chosen tab's icon in the trigger", async () => {
      collapsing.componentInstance.value.set('all');
      await collapsing.whenStable();
      expect(trigger().querySelector('[data-testid="ui-select-icon"] i')?.className).toContain('fa-layer-group');
    });

    it('selects a tab from the list', async () => {
      trigger().click();
      await collapsing.whenStable();
      document.querySelector<HTMLElement>('[data-testid="ui-tabs-option-sigs"]')?.closest<HTMLElement>('[data-testid="ui-option"]')?.click();
      await collapsing.whenStable();
      expect(collapsing.componentInstance.value()).toBe('sigs');
    });

    it('opens and picks with the keyboard', async () => {
      // CDK's key manager reads `keyCode`, so the synthetic events carry it.
      for (const [key, keyCode] of [
        ['ArrowDown', 40],
        ['ArrowDown', 40],
        ['Enter', 13],
      ] as const) {
        trigger().dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }));
        await collapsing.whenStable();
      }
      expect(collapsing.componentInstance.value()).toBe('sigs');
    });

    it('brings the tabs back when the row widens, and collapses again when it narrows', async () => {
      rowWidth = 900;
      resize();
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).toBeNull();
      expect(el('ui-tabs-list')?.hasAttribute('inert')).toBe(false);

      rowWidth = 899;
      resize();
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).not.toBeNull();
    });

    it('hands focus to the control that replaces the focused one', async () => {
      rowWidth = 900;
      resize();
      await collapsing.whenStable();
      const boards = el('ui-tab-boards') as HTMLElement;
      boards.focus();

      rowWidth = 600;
      resize();
      await collapsing.whenStable();
      expect(document.activeElement).toBe(trigger());

      rowWidth = 900;
      resize();
      await collapsing.whenStable();
      expect(document.activeElement).toBe(el('ui-tab-boards'));
    });

    it('leaves focus alone when it is outside the tabs', async () => {
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      outside.focus();
      rowWidth = 900;
      resize();
      await collapsing.whenStable();
      expect(document.activeElement).toBe(outside);
      outside.remove();
    });

    it('measures against the content box, so side padding counts as taken', async () => {
      row = collapsing.nativeElement as HTMLElement;
      row.style.padding = '0 24px';
      listWidth = 580;
      resize();
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).not.toBeNull();

      listWidth = 552;
      resize();
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).toBeNull();
    });

    it('keeps focus on projected content when the mode changes', async () => {
      @Component({
        selector: 'lfx-ui-test-collapsing-host',
        imports: [UiTabsComponent],
        template: `<lfx-ui-tabs [tabs]="tabs" ariaLabel="Group type" collapseToSelect><input data-testid="search" /></lfx-ui-tabs>`,
      })
      class HostComponent {
        protected readonly tabs = typeTabs;
      }
      const host = TestBed.createComponent(HostComponent);
      row = host.nativeElement.querySelector('lfx-ui-tabs');
      await host.whenStable();
      const search = host.nativeElement.querySelector('[data-testid="search"]') as HTMLInputElement;
      search.focus();

      rowWidth = 900;
      resize();
      await host.whenStable();
      expect(host.nativeElement.querySelector('[data-testid="ui-tabs-select"]')).toBeNull();
      expect(document.activeElement).toBe(search);
      host.destroy();
    });

    it('re-measures once web fonts have loaded', async () => {
      let fontsLoaded: () => void = () => undefined;
      const ready = new Promise<void>((resolve) => (fontsLoaded = resolve));
      Object.defineProperty(document, 'fonts', { value: { ready }, configurable: true });
      const loading = TestBed.createComponent(UiTabsComponent);
      loading.componentRef.setInput('tabs', typeTabs);
      loading.componentRef.setInput('collapseToSelect', true);
      row = loading.nativeElement;
      await loading.whenStable();
      expect(loading.nativeElement.querySelector('[data-testid="ui-tabs-select"]')).not.toBeNull();

      // The swapped-in font is narrower, without either observed box resizing.
      listWidth = 500;
      fontsLoaded();
      await ready;
      await loading.whenStable();
      expect(loading.nativeElement.querySelector('[data-testid="ui-tabs-select"]')).toBeNull();
      loading.destroy();
    });

    it('re-measures when the tabs change', async () => {
      listWidth = 300;
      collapsing.componentRef.setInput('tabs', typeTabs.slice(0, 2));
      await collapsing.whenStable();
      expect(el('ui-tabs-select')).toBeNull();
    });
  });
});
