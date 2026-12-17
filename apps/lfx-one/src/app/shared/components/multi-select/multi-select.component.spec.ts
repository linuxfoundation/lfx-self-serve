// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MultiSelect } from 'primeng/multiselect';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { MultiSelectComponent } from './multi-select.component';

describe('MultiSelectComponent — display', () => {
  let fixture: ComponentFixture<MultiSelectComponent>;

  afterEach(() => fixture?.destroy());

  const render = async (display?: 'comma' | 'chip'): Promise<MultiSelect> => {
    await TestBed.configureTestingModule({ imports: [MultiSelectComponent], providers: [provideNoopAnimations()] }).compileComponents();

    fixture = TestBed.createComponent(MultiSelectComponent);
    fixture.componentRef.setInput('form', new FormGroup({ picks: new FormControl<string[]>(['a']) }));
    fixture.componentRef.setInput('control', 'picks');
    fixture.componentRef.setInput('options', [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
    ]);
    if (display !== undefined) {
      fixture.componentRef.setInput('display', display);
    }
    await fixture.whenStable();

    return fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
  };

  it('lists the selection as comma-separated text by default', async () => {
    const multiSelect = await render();

    expect(multiSelect.display).toBe('comma');
  });

  it('lists the selection as chips when opted in', async () => {
    const multiSelect = await render('chip');

    expect(multiSelect.display).toBe('chip');
    expect(fixture.nativeElement.querySelector('.p-multiselect-chip-item')).toBeTruthy();
  });
});

describe('MultiSelectComponent — placeholderOnly', () => {
  let fixture: ComponentFixture<MultiSelectComponent>;

  afterEach(() => fixture?.destroy());

  const render = async (placeholderOnly?: boolean, picks: string[] = ['a']): Promise<MultiSelect> => {
    await TestBed.configureTestingModule({ imports: [MultiSelectComponent], providers: [provideNoopAnimations()] }).compileComponents();

    fixture = TestBed.createComponent(MultiSelectComponent);
    fixture.componentRef.setInput('form', new FormGroup({ picks: new FormControl<string[]>(picks) }));
    fixture.componentRef.setInput('control', 'picks');
    fixture.componentRef.setInput('options', [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
    ]);
    fixture.componentRef.setInput('placeholder', 'Select group(s)');
    if (placeholderOnly !== undefined) {
      fixture.componentRef.setInput('placeholderOnly', placeholderOnly);
    }
    await fixture.whenStable();

    return fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
  };

  it('lists the selection in the trigger by default', async () => {
    const multiSelect = await render();

    expect(multiSelect.selectedItemsTemplate).toBeFalsy();
    expect(fixture.nativeElement.textContent).toContain('Alpha');
  });

  it('keeps showing the placeholder over a selection when opted in', async () => {
    const multiSelect = await render(true);

    expect(multiSelect.selectedItemsTemplate).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Select group(s)');
    expect(fixture.nativeElement.textContent).not.toContain('Alpha');
  });

  it('shows the placeholder exactly once when opted in with nothing selected', async () => {
    await render(true, []);

    const text: string = fixture.nativeElement.querySelector('.p-multiselect-label').textContent;
    expect(text.match(/Select group\(s\)/g)).toHaveLength(1);
  });

  it('still shows the placeholder once when the value holds an id missing from the options', async () => {
    await render(true, ['not-listed']);

    const text: string = fixture.nativeElement.querySelector('.p-multiselect-label').textContent;
    expect(text.match(/Select group\(s\)/g)).toHaveLength(1);
  });

  it('tracks silent writes that skip valueChanges, in both directions', async () => {
    await render(true, []);
    const control = fixture.componentInstance.form().get('picks')!;
    const placeholderCount = (): number =>
      (fixture.nativeElement.querySelector('.p-multiselect-label').textContent as string).match(/Select group\(s\)/g)?.length ?? 0;

    control.setValue(['a'], { emitEvent: false });
    await fixture.whenStable();
    expect(placeholderCount()).toBe(1);

    control.setValue([], { emitEvent: false });
    await fixture.whenStable();
    expect(placeholderCount()).toBe(1);
  });
});

describe('MultiSelectComponent — optionActionName', () => {
  let fixture: ComponentFixture<MultiSelectComponent>;

  // jsdom doesn't implement matchMedia; PrimeNG's Overlay calls it once the panel opens (as in select.component.spec.ts).
  beforeAll(() => {
    window.matchMedia ??= ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
  });

  afterEach(() => fixture?.destroy());

  /** Renders the wrapper, opens its panel and returns the option rows PrimeNG rendered. */
  const openOptionRows = async (optionActionName?: string): Promise<HTMLElement[]> => {
    await TestBed.configureTestingModule({ imports: [MultiSelectComponent], providers: [provideNoopAnimations()] }).compileComponents();
    fixture = TestBed.createComponent(MultiSelectComponent);
    fixture.componentRef.setInput('form', new FormGroup({ picks: new FormControl<string[]>([]) }));
    fixture.componentRef.setInput('control', 'picks');
    fixture.componentRef.setInput('options', [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
    ]);
    fixture.componentRef.setInput('appendTo', 'self');
    if (optionActionName) fixture.componentRef.setInput('optionActionName', optionActionName);
    fixture.detectChanges();

    (fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect).show();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('li[role="option"]'));
  };

  it('puts the fixed RUM action name on every option row, which is the element PrimeNG takes the click on', async () => {
    const rows = await openOptionRows('Recipient option');

    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.getAttribute('data-dd-action-name')).toBe('Recipient option');
  });

  it('leaves option rows unnamed when no action name is given', async () => {
    const rows = await openOptionRows();

    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.hasAttribute('data-dd-action-name')).toBe(false);
  });
});
