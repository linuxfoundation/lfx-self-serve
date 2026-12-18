// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { UiSwitchSize } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiSwitchOptionComponent } from './switch-option.component';
import { UiSwitchComponent } from './switch.component';

@Component({
  selector: 'lfx-ui-test-model-host',
  imports: [UiSwitchComponent, UiSwitchOptionComponent],
  template:
    '<lfx-ui-switch ariaLabel="Range" [size]="size()" [disabled]="disabled()" [name]="name()" [(value)]="value"><lfx-ui-switch-option value="24h" label="24h" /><lfx-ui-switch-option value="7d" label="7d" /><lfx-ui-switch-option value="30d" label="30d" /><lfx-ui-switch-option value="90d" label="90d" [disabled]="true" /><lfx-ui-switch-option value="list" label="List" icon="fa-light fa-list" [iconOnly]="true" /><lfx-ui-switch-option value="code" label="Code" icon="fa-light fa-code" /></lfx-ui-switch>',
})
class ModelHostComponent {
  public readonly size = signal<UiSwitchSize>('medium');
  public readonly disabled = signal(false);
  public readonly name = signal('');
  public readonly value = signal<string | null>('7d');
}

@Component({
  selector: 'lfx-ui-test-form-host',
  imports: [UiSwitchComponent, UiSwitchOptionComponent, ReactiveFormsModule],
  template:
    '<lfx-ui-switch ariaLabel="View" [formControl]="control"><lfx-ui-switch-option value="source" label="Source" /><lfx-ui-switch-option value="output" label="Output" /></lfx-ui-switch><lfx-ui-switch ariaLabel="Other"><lfx-ui-switch-option value="a" label="A" /></lfx-ui-switch>',
})
class FormHostComponent {
  public readonly control = new FormControl<string | null>(null);
}

@Component({
  selector: 'lfx-ui-test-collapse-host',
  imports: [UiSwitchComponent, UiSwitchOptionComponent, ReactiveFormsModule],
  template:
    '<lfx-ui-switch ariaLabel="Status" size="small" [collapseToSelect]="collapse()" [formControl]="control"><lfx-ui-switch-option value="all" label="All" /><lfx-ui-switch-option value="active" label="Active" icon="fa-light fa-circle" [count]="3" /><lfx-ui-switch-option value="ended" label="Ended" [disabled]="true" /></lfx-ui-switch>',
})
class CollapseHostComponent {
  public readonly collapse = signal(true);
  public readonly control = new FormControl<string | null>('all');
}

describe('UiSwitchComponent and UiSwitchOptionComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ModelHostComponent, FormHostComponent, CollapseHostComponent] }).compileComponents();
  });

  describe('with [(value)]', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<ModelHostComponent>>;
    let host: HTMLElement;

    beforeEach(async () => {
      fixture = TestBed.createComponent(ModelHostComponent);
      host = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
    });

    const inputs = () => Array.from(host.querySelectorAll<HTMLInputElement>('[data-testid="ui-switch-option-input"]'));
    const segments = () => Array.from(host.querySelectorAll<HTMLElement>('[data-testid="ui-switch-option-segment"]'));
    const track = () => host.querySelector('[data-testid="ui-switch-track"]') as HTMLElement;

    it('renders a radiogroup named by aria-label', () => {
      expect(track().getAttribute('role')).toBe('radiogroup');
      expect(track().getAttribute('aria-label')).toBe('Range');
    });

    it('renders native radios that share one generated name', () => {
      const names = new Set(inputs().map((input) => input.name));
      expect(inputs().every((input) => input.type === 'radio')).toBe(true);
      expect(names.size).toBe(1);
      expect([...names][0]).toMatch(/^lfx-ui-switch-/);
    });

    it('uses the given name', async () => {
      fixture.componentInstance.name.set('range');
      await fixture.whenStable();
      expect(inputs().every((input) => input.name === 'range')).toBe(true);
    });

    it('checks the option that matches value', () => {
      expect(inputs().map((input) => input.checked)).toEqual([false, true, false, false, false, false]);
    });

    it('writes value back when an option is chosen', async () => {
      inputs()[2].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.value()).toBe('30d');
      expect(inputs().map((input) => input.checked)).toEqual([false, false, true, false, false, false]);
    });

    it('raises and bolds only the checked segment', async () => {
      expect(segments()[1].classList).toContain('bg-ui-background-100');
      expect(segments()[1].classList).toContain('shadow-small');
      expect(segments()[1].classList).toContain('font-medium');
      expect(segments()[0].classList).not.toContain('bg-ui-background-100');
      expect(segments()[0].classList).not.toContain('font-medium');
      inputs()[0].click();
      await fixture.whenStable();
      expect(segments()[0].classList).toContain('bg-ui-background-100');
      expect(segments()[1].classList).not.toContain('bg-ui-background-100');
    });

    it('shows the focus ring on the segment when the hidden radio has keyboard focus', () => {
      expect(segments()[0].classList).toContain('peer-focus-visible:shadow-focus');
      expect(inputs()[0].classList).toContain('peer');
    });

    it('disables one option and greys it out', () => {
      expect(inputs()[3].disabled).toBe(true);
      expect(segments()[3].classList).toContain('text-ui-neutral-400');
      expect(segments()[3].classList).toContain('cursor-not-allowed');
    });

    it('disables every option with the group', async () => {
      fixture.componentInstance.disabled.set(true);
      await fixture.whenStable();
      expect(inputs().every((input) => input.disabled)).toBe(true);
    });

    it.each([
      ['tiny', 'h-ui-tiny', 'p-[2px]', 'label-12'],
      ['small', 'h-ui-small', 'p-[3px]', 'label-13'],
      ['medium', 'h-ui-medium', 'p-[3px]', 'label-14'],
    ] as const)('sizes the %s switch', async (size, height, padding, type) => {
      fixture.componentInstance.size.set(size);
      await fixture.whenStable();
      expect(track().classList).toContain(height);
      expect(track().classList).toContain(padding);
      expect(segments()[0].classList).toContain(type);
    });

    it('keeps the label as screen-reader text and a tooltip description on an icon-only option', () => {
      const option = host.querySelectorAll('lfx-ui-switch-option')[4];
      expect(option.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
      const text = option.querySelector('[data-testid="ui-switch-option-text"]') as HTMLElement;
      expect(text.textContent).toBe('List');
      expect(text.classList).toContain('sr-only');
      const describedBy = (option.querySelector('label') as HTMLElement).getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
    });

    it('shows a visible label on a text-only option', () => {
      const option = host.querySelectorAll('lfx-ui-switch-option')[0];
      expect(option.querySelector('i')).toBeNull();
      expect((option.querySelector('[data-testid="ui-switch-option-text"]') as HTMLElement).classList).not.toContain('sr-only');
    });

    it('shows a visible label next to an icon on a labelled option', () => {
      const option = host.querySelectorAll('lfx-ui-switch-option')[5];
      expect(option.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
      const text = option.querySelector('[data-testid="ui-switch-option-text"]') as HTMLElement;
      expect(text.textContent).toBe('Code');
      expect(text.classList).not.toContain('sr-only');
    });

    it('gives a checked but disabled segment a GrayText border and no Highlight fill in forced colours', async () => {
      fixture.componentInstance.value.set('90d');
      await fixture.whenStable();
      const classes = segments()[3].classList;
      expect(classes).toContain('forced-colors:border-[color:GrayText]');
      expect(classes).toContain('forced-colors:text-[color:GrayText]');
      expect(classes).not.toContain('forced-colors:bg-[color:Highlight]');
      expect(classes).not.toContain('forced-colors:text-[color:HighlightText]');
    });

    it('marks the checked segment with a Highlight border and CanvasText ink, never a Highlight fill, in forced colours', () => {
      const checked = segments()[1].classList;
      expect(checked).toContain('forced-colors:border-2');
      expect(checked).toContain('forced-colors:border-[color:Highlight]');
      expect(checked).toContain('forced-colors:text-[color:CanvasText]');
      expect(checked).not.toContain('forced-colors:bg-[color:Highlight]');
      expect(checked).not.toContain('forced-colors:text-[color:HighlightText]');
    });

    it('keeps an unchosen segment borderless-looking (Canvas border, same width) and the focus ring an outline in forced colours', () => {
      const other = segments()[0].classList;
      expect(other).toContain('forced-colors:border-2');
      expect(other).toContain('forced-colors:border-[color:Canvas]');
      expect(other).not.toContain('forced-colors:border-[color:Highlight]');
      expect(other).toContain('forced-colors:peer-focus-visible:outline');
      expect(segments()[3].classList).toContain('forced-colors:text-[color:GrayText]');
    });

    it('swaps colours at once in forced colours, so a half-faded label is never on screen', () => {
      segments().forEach((segment) => expect(segment.classList).toContain('forced-colors:transition-none'));
    });
  });

  describe('with a reactive-forms control', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<FormHostComponent>>;
    let host: HTMLElement;

    beforeEach(async () => {
      fixture = TestBed.createComponent(FormHostComponent);
      host = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
    });

    const inputs = (group = 0) =>
      Array.from(host.querySelectorAll('lfx-ui-switch')[group].querySelectorAll<HTMLInputElement>('[data-testid="ui-switch-option-input"]'));

    it('writes the control value into the options', async () => {
      fixture.componentInstance.control.setValue('output');
      await fixture.whenStable();
      expect(inputs().map((input) => input.checked)).toEqual([false, true]);
    });

    it('updates the control and marks it touched only when focus leaves the group', async () => {
      inputs()[0].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.control.value).toBe('source');
      expect(fixture.componentInstance.control.touched).toBe(false);
      const track = host.querySelector('[data-testid="ui-switch-track"]') as HTMLElement;
      track.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: inputs()[1] }));
      expect(fixture.componentInstance.control.touched).toBe(false);
      track.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      expect(fixture.componentInstance.control.touched).toBe(true);
    });

    it('disables the options when the control is disabled', async () => {
      fixture.componentInstance.control.disable();
      await fixture.whenStable();
      expect(inputs().every((input) => input.disabled)).toBe(true);
    });

    it('keeps two switches independent', () => {
      expect(inputs(0)[0].name).not.toBe(inputs(1)[0].name);
    });
  });

  describe('collapseToSelect', () => {
    let observers: (() => void)[] = [];
    const resize = (): void => observers.forEach((callback) => callback());
    let trackWidth = 300;
    let hostWidth = 200;
    let fixture: ComponentFixture<CollapseHostComponent>;
    let switchHost: HTMLElement | null = null;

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
      // The track reports its content width; the switch host reports the room it has.
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.getAttribute('role') === 'radiogroup' ? trackWidth : 0;
      });
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this === switchHost ? hostWidth : 0;
      });
      observers = [];
      trackWidth = 300;
      hostWidth = 200;
      fixture = TestBed.createComponent(CollapseHostComponent);
      switchHost = fixture.nativeElement.querySelector('lfx-ui-switch');
      await fixture.whenStable();
    });

    afterEach(() => {
      fixture.destroy();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    const trigger = (): HTMLElement => el('ui-select-trigger') as HTMLElement;

    it('creates no ResizeObserver for a switch without collapseToSelect', async () => {
      observers = [];
      const plain = TestBed.createComponent(ModelHostComponent);
      await plain.whenStable();
      expect(observers).toHaveLength(0);
      plain.destroy();
    });

    it('marks the form control touched when focus moves from the radios to another field, not to the select', () => {
      const track = el('ui-switch-track') as HTMLElement;
      track.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: trigger() }));
      expect(fixture.componentInstance.control.touched).toBe(false);
    });

    it('keeps the options when the input is off, however narrow the host', async () => {
      fixture.componentInstance.collapse.set(false);
      await fixture.whenStable();
      expect(el('ui-switch-select')).toBeNull();
      expect(el('ui-switch-track')?.hasAttribute('inert')).toBe(false);
      expect(switchHost?.classList).not.toContain('relative');
    });

    it('shows a count after the label only on the option that has one', () => {
      const counts = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="ui-switch-option-count"]')) as HTMLElement[];
      expect(counts.map((c) => c.textContent?.trim())).toEqual(['3']);
    });

    it('swaps the options for a select of the same size, named by ariaLabel, when they do not fit', () => {
      expect(trigger().getAttribute('aria-label')).toBe('Status');
      expect(trigger().className).toContain('h-ui-small');
      const track = el('ui-switch-track') as HTMLElement;
      expect(track.hasAttribute('inert')).toBe(true);
      for (const name of ['invisible', 'absolute', 'w-max', 'max-w-none']) expect(track.classList).toContain(name);
    });

    it('lists every option with its icon and disabled state, and picking one updates the form control', async () => {
      trigger().click();
      await fixture.whenStable();
      const options = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-option"]'));
      expect(options.map((o) => o.textContent?.trim())).toEqual(['All', 'Active (3)', 'Ended']);
      expect(options[1].querySelector('[data-testid="ui-option-icon"] i')?.className).toContain('fa-circle');
      expect(options[2].getAttribute('aria-disabled')).toBe('true');

      options[1].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.control.value).toBe('active');
      expect((el('ui-switch-track')?.querySelectorAll('input')[1] as HTMLInputElement).checked).toBe(true);
    });

    it('shows the aria label as the placeholder when no option is chosen or the chosen one is gone', async () => {
      fixture.componentInstance.control.setValue('gone');
      await fixture.whenStable();
      expect(trigger().querySelector('[data-testid="ui-select-placeholder"]')?.textContent?.trim()).toBe('Status');
    });

    it('marks the form control touched when focus leaves the select, including for a sibling field', () => {
      const select = el('ui-switch-select') as HTMLElement;
      select.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: trigger() }));
      expect(fixture.componentInstance.control.touched).toBe(false);
      const sibling = document.createElement('input');
      document.body.appendChild(sibling);
      select.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: sibling }));
      expect(fixture.componentInstance.control.touched).toBe(true);
      sibling.remove();
    });

    it("measures against the host's content box and keeps the expanded track at its full width", async () => {
      hostWidth = 310;
      resize();
      await fixture.whenStable();
      expect(el('ui-switch-select')).toBeNull();
      for (const name of ['w-max', 'max-w-none']) expect(el('ui-switch-track')?.classList).toContain(name);

      (switchHost as HTMLElement).style.padding = '0 8px';
      resize();
      await fixture.whenStable();
      expect(el('ui-switch-select')).not.toBeNull();
    });

    it('brings the options back when the host widens, handing focus to the checked radio', async () => {
      trigger().focus();
      hostWidth = 300;
      resize();
      await fixture.whenStable();
      expect(el('ui-switch-select')).toBeNull();
      expect(document.activeElement).toBe(el('ui-switch-track')?.querySelector('input'));
      expect(fixture.componentInstance.control.touched).toBe(false);

      hostWidth = 299;
      resize();
      await fixture.whenStable();
      expect(document.activeElement).toBe(trigger());
    });
  });
});
