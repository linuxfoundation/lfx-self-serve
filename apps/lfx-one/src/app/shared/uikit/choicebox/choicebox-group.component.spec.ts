// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { UiChoiceboxColumns, UiChoiceboxType } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { UiChoiceboxGroupComponent } from './choicebox-group.component';
import { UiChoiceboxComponent } from './choicebox.component';

@Component({
  selector: 'lfx-ui-test-model-host',
  imports: [UiChoiceboxGroupComponent, UiChoiceboxComponent],
  template:
    '<lfx-ui-choicebox-group [label]="label()" [ariaLabel]="ariaLabel()" [type]="type()" [columns]="columns()" [joined]="joined()" [disabled]="disabled()" [name]="name()" [(value)]="value" [(values)]="values"><lfx-ui-choicebox value="gold" label="Gold" description="Elects board representatives." /><lfx-ui-choicebox value="silver" label="Silver" /><lfx-ui-choicebox value="associate" label="Associate" description="For academics." [disabled]="true" disabledReason="Only for academic institutions" /></lfx-ui-choicebox-group>',
})
class ModelHostComponent {
  public readonly label = signal('Membership Tier');
  public readonly ariaLabel = signal('');
  public readonly type = signal<UiChoiceboxType>('radio');
  public readonly columns = signal<UiChoiceboxColumns>(1);
  public readonly joined = signal(false);
  public readonly disabled = signal(false);
  public readonly name = signal('');
  public readonly value = signal<string | null>('gold');
  public readonly values = signal<string[]>([]);
}

@Component({
  selector: 'lfx-ui-test-form-host',
  imports: [UiChoiceboxGroupComponent, UiChoiceboxComponent, ReactiveFormsModule],
  template:
    '<lfx-ui-choicebox-group label="Tier" [formControl]="tier"><lfx-ui-choicebox value="gold" label="Gold" /><lfx-ui-choicebox value="silver" label="Silver" /></lfx-ui-choicebox-group><lfx-ui-choicebox-group label="Targets" type="checkbox" [formControl]="targets"><lfx-ui-choicebox value="cloud" label="Cloud" /><lfx-ui-choicebox value="edge" label="Edge" /></lfx-ui-choicebox-group><lfx-ui-choicebox-group label="Other"><lfx-ui-choicebox value="a" label="A" /></lfx-ui-choicebox-group>',
})
class FormHostComponent {
  public readonly tier = new FormControl<string | null>(null);
  public readonly targets = new FormControl<string[]>([]);
}

@Component({
  selector: 'lfx-ui-test-icon-host',
  imports: [UiChoiceboxGroupComponent, UiChoiceboxComponent],
  template:
    '<lfx-ui-choicebox-group label="Visibility" [(value)]="value"><lfx-ui-choicebox value="public" label="Public" icon="fa-light fa-globe" checkedIcon="fa-solid fa-globe" iconTone="success" controlPosition="end" /><lfx-ui-choicebox value="private" label="Private" /></lfx-ui-choicebox-group>',
})
class IconHostComponent {
  public readonly value = signal<string | null>(null);
}

describe('UiChoiceboxGroupComponent and UiChoiceboxComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ModelHostComponent, FormHostComponent, IconHostComponent] }).compileComponents();
  });

  describe('with [(value)] and [(values)]', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<ModelHostComponent>>;
    let host: HTMLElement;

    beforeEach(async () => {
      fixture = TestBed.createComponent(ModelHostComponent);
      host = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
    });

    const inputs = () => Array.from(host.querySelectorAll<HTMLInputElement>('[data-testid="ui-choicebox-input"]'));
    const tiles = () => Array.from(host.querySelectorAll<HTMLElement>('[data-testid="ui-choicebox-label"]'));
    const click = async (index: number) => {
      inputs()[index].click();
      await fixture.whenStable();
    };

    it('renders a fieldset radiogroup named by its legend', () => {
      const fieldset = host.querySelector('fieldset') as HTMLFieldSetElement;
      expect(fieldset.getAttribute('role')).toBe('radiogroup');
      expect(host.querySelector('legend')?.textContent?.trim()).toBe('Membership Tier');
      expect(fieldset.hasAttribute('aria-label')).toBe(false);
    });

    it('uses aria-label instead of a legend when there is no label', async () => {
      fixture.componentInstance.label.set('');
      fixture.componentInstance.ariaLabel.set('Tier');
      await fixture.whenStable();
      expect(host.querySelector('legend')).toBeNull();
      expect(host.querySelector('fieldset')?.getAttribute('aria-label')).toBe('Tier');
    });

    it('renders native radios that share one generated name', () => {
      const names = new Set(inputs().map((input) => input.name));
      expect(inputs().every((input) => input.type === 'radio')).toBe(true);
      expect(names.size).toBe(1);
      expect([...names][0]).toMatch(/^lfx-ui-choicebox-group-/);
    });

    it('uses the given name', async () => {
      fixture.componentInstance.name.set('tier');
      await fixture.whenStable();
      expect(inputs().every((input) => input.name === 'tier')).toBe(true);
    });

    it('checks the tile that matches value', () => {
      expect(inputs().map((input) => input.checked)).toEqual([true, false, false]);
    });

    it('writes value back when a tile is chosen', async () => {
      await click(1);
      expect(fixture.componentInstance.value()).toBe('silver');
      expect(inputs().map((input) => input.checked)).toEqual([false, true, false]);
    });

    it('marks the chosen tile with the accent ring and fill', async () => {
      expect(tiles()[0].classList).toContain('bg-ui-accent-50');
      expect(tiles()[0].classList).toContain('ring-ui-accent-500');
      await click(1);
      expect(tiles()[0].classList).toContain('ring-ui-neutral-alpha-300');
      expect(tiles()[0].classList).toContain('hover:ring-ui-neutral-alpha-400');
      expect(tiles()[0].classList).not.toContain('bg-ui-accent-50');
      expect(tiles()[1].classList).toContain('bg-ui-accent-50');
    });

    it('shows a dot for a chosen radio and a check for a chosen checkbox', async () => {
      expect(host.querySelector('[data-testid="ui-choicebox-dot"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="ui-choicebox-check"]')).toBeNull();
      fixture.componentInstance.type.set('checkbox');
      fixture.componentInstance.values.set(['gold']);
      await fixture.whenStable();
      expect(host.querySelector('[data-testid="ui-choicebox-dot"]')).toBeNull();
      expect(host.querySelector('[data-testid="ui-choicebox-check"]')).not.toBeNull();
    });

    it('names each input by its title and describes it by its description', () => {
      const [gold, silver] = inputs();
      const title = host.querySelector<HTMLElement>(`#${gold.getAttribute('aria-labelledby')}`);
      expect(title?.textContent?.trim()).toBe('Gold');
      expect(host.querySelector(`#${gold.getAttribute('aria-describedby')}`)?.textContent?.trim()).toBe('Elects board representatives.');
      expect(silver.getAttribute('aria-describedby')).toBeNull();
    });

    it('sets the number of columns', async () => {
      const grid = () => host.querySelector('[data-testid="ui-choicebox-group-fieldset"] > div') as HTMLElement;
      expect(grid().classList).toContain('grid-cols-1');
      fixture.componentInstance.columns.set(3);
      await fixture.whenStable();
      expect(grid().classList).toContain('grid-cols-3');
    });

    it('joins the tiles into one list that shares edges', async () => {
      const grid = () => host.querySelector('[data-testid="ui-choicebox-group-fieldset"] > div') as HTMLElement;
      fixture.componentInstance.columns.set(3);
      fixture.componentInstance.joined.set(true);
      await fixture.whenStable();
      expect(grid().classList).toContain('gap-0');
      expect(grid().classList).toContain('grid-cols-1');
      expect(grid().classList).not.toContain('grid-cols-3');
    });

    it('disables one tile and explains why through a tooltip description and a hidden reason', () => {
      const associate = inputs()[2];
      expect(associate.disabled).toBe(false);
      expect(associate.getAttribute('aria-disabled')).toBe('true');
      expect(tiles()[2].classList).toContain('bg-ui-neutral-50');
      expect(tiles()[2].classList).toContain('cursor-not-allowed');
      expect(host.querySelector(`#${associate.getAttribute('aria-describedby')?.split(' ').pop()}`)?.textContent).toBe('Only for academic institutions');
    });

    it('does not describe an enabled tile with a reason', () => {
      expect(host.querySelectorAll('[data-testid="ui-choicebox-reason"]')).toHaveLength(1);
    });

    it('disables every tile with the group, keeping the one that has a reason focusable', async () => {
      fixture.componentInstance.disabled.set(true);
      await fixture.whenStable();
      expect(inputs().map((input) => input.disabled)).toEqual([true, true, false]);
      expect(inputs()[2].getAttribute('aria-disabled')).toBe('true');
    });

    describe('a disabled tile with a reason', () => {
      it('stays reachable from the keyboard', () => {
        const associate = inputs()[2];
        associate.focus();
        expect(document.activeElement).toBe(associate);
      });

      it('has no aria-disabled when it is enabled or has no reason', () => {
        expect(inputs()[0].hasAttribute('aria-disabled')).toBe(false);
        expect(inputs()[0].disabled).toBe(false);
      });

      it('ignores a click or Space press', async () => {
        await click(2);
        // The browser undoes a cancelled click; jsdom does not re-check the sibling radio, so only the locked tile and the value are asserted.
        expect(fixture.componentInstance.value()).toBe('gold');
        expect(inputs()[2].checked).toBe(false);
      });

      it('puts the previous radio back when an arrow key checks it', async () => {
        const associate = inputs()[2];
        associate.checked = true;
        associate.dispatchEvent(new Event('change', { bubbles: true }));
        await fixture.whenStable();
        expect(fixture.componentInstance.value()).toBe('gold');
        expect(inputs().map((input) => input.checked)).toEqual([true, false, false]);
      });

      it('leaves no radio checked when nothing was chosen before the arrow key', async () => {
        fixture.componentInstance.value.set(null);
        await fixture.whenStable();
        const associate = inputs()[2];
        associate.checked = true;
        associate.dispatchEvent(new Event('change', { bubbles: true }));
        await fixture.whenStable();
        expect(fixture.componentInstance.value()).toBeNull();
        expect(inputs().some((input) => input.checked)).toBe(false);
      });

      it('cannot be added to a checkbox group', async () => {
        fixture.componentInstance.type.set('checkbox');
        fixture.componentInstance.values.set([]);
        await fixture.whenStable();
        await click(2);
        expect(fixture.componentInstance.values()).toEqual([]);
        expect(inputs()[2].checked).toBe(false);
      });
    });

    it('collects several chosen tiles in checkbox mode and clears them again', async () => {
      fixture.componentInstance.type.set('checkbox');
      fixture.componentInstance.values.set([]);
      await fixture.whenStable();
      expect(host.querySelector('fieldset')?.hasAttribute('role')).toBe(false);
      expect(inputs().every((input) => input.type === 'checkbox')).toBe(true);
      await click(0);
      await click(1);
      expect(fixture.componentInstance.values()).toEqual(['gold', 'silver']);
      await click(0);
      expect(fixture.componentInstance.values()).toEqual(['silver']);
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

    const groupInputs = (group: number) =>
      Array.from(host.querySelectorAll('lfx-ui-choicebox-group')[group].querySelectorAll<HTMLInputElement>('[data-testid="ui-choicebox-input"]'));

    it('writes the control value into the radio tiles', async () => {
      fixture.componentInstance.tier.setValue('silver');
      await fixture.whenStable();
      expect(groupInputs(0).map((input) => input.checked)).toEqual([false, true]);
    });

    it('updates a radio control and marks it touched only when focus leaves the group', async () => {
      groupInputs(0)[0].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.tier.value).toBe('gold');
      expect(fixture.componentInstance.tier.touched).toBe(false);
      const fieldset = host.querySelector('lfx-ui-choicebox-group fieldset') as HTMLElement;
      fieldset.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: groupInputs(0)[1] }));
      expect(fixture.componentInstance.tier.touched).toBe(false);
      fieldset.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      expect(fixture.componentInstance.tier.touched).toBe(true);
    });

    it('holds a string array for a checkbox group', async () => {
      fixture.componentInstance.targets.setValue(['edge']);
      await fixture.whenStable();
      expect(groupInputs(1).map((input) => input.checked)).toEqual([false, true]);
      groupInputs(1)[0].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.targets.value).toEqual(['edge', 'cloud']);
    });

    it('disables the tiles when the control is disabled', async () => {
      fixture.componentInstance.tier.disable();
      await fixture.whenStable();
      expect(groupInputs(0).every((input) => input.disabled)).toBe(true);
    });

    it('keeps two radio groups independent', () => {
      expect(groupInputs(0)[0].name).not.toBe(groupInputs(2)[0].name);
    });
  });

  describe('with an icon chip and the control at the end', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<IconHostComponent>>;
    let host: HTMLElement;
    const tile = (index: number): HTMLElement => host.querySelectorAll<HTMLElement>('[data-testid="ui-choicebox-label"]')[index];

    beforeEach(async () => {
      fixture = TestBed.createComponent(IconHostComponent);
      host = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
    });

    it('shows a neutral chip with the rest icon before the title, and the radio last', () => {
      const chip = tile(0).querySelector('[data-testid="ui-choicebox-icon"]') as HTMLElement;
      expect(chip.className).toContain('bg-ui-neutral-100');
      expect(chip.querySelector('i')?.classList.contains('fa-light')).toBe(true);
      expect(tile(0).lastElementChild?.querySelector('[data-testid="ui-choicebox-input"]')).not.toBeNull();
      expect(tile(0).className).toContain('items-center');
      // Fills its grid cell, so tiles in one row share the tallest one's height.
      expect(tile(0).classList).toContain('h-full');
    });

    it('fills the chip with its tone and swaps the icon once chosen', async () => {
      (tile(0).querySelector('[data-testid="ui-choicebox-input"]') as HTMLInputElement).click();
      await fixture.whenStable();

      const chip = tile(0).querySelector('[data-testid="ui-choicebox-icon"]') as HTMLElement;
      expect(fixture.componentInstance.value()).toBe('public');
      expect(chip.className).toContain('bg-ui-success-500');
      expect(chip.querySelector('i')?.classList.contains('fa-solid')).toBe(true);
    });

    it('keeps a tile without an icon chip-free, with the control first', () => {
      expect(tile(1).querySelector('[data-testid="ui-choicebox-icon"]')).toBeNull();
      expect(tile(1).firstElementChild?.querySelector('[data-testid="ui-choicebox-input"]')).not.toBeNull();
    });
  });
});
