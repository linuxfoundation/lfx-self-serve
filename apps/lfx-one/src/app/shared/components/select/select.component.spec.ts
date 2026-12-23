// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Select } from 'primeng/select';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SelectComponent } from './select.component';

/** Renders the wrapper, opens its panel and returns the option rows PrimeNG rendered. */
async function openOptionRows(optionActionName?: string): Promise<HTMLElement[]> {
  await TestBed.configureTestingModule({ imports: [SelectComponent], providers: [provideNoopAnimations()] }).compileComponents();
  const fixture = TestBed.createComponent(SelectComponent);
  fixture.componentRef.setInput('form', new FormGroup({ answer: new FormControl('') }));
  fixture.componentRef.setInput('control', 'answer');
  fixture.componentRef.setInput('options', [
    { label: 'Yes', value: 'yes' },
    { label: 'No', value: 'no' },
  ]);
  fixture.componentRef.setInput('appendTo', 'self');
  if (optionActionName) fixture.componentRef.setInput('optionActionName', optionActionName);
  fixture.detectChanges();

  fixture.debugElement.query((el) => el.componentInstance instanceof Select).componentInstance.show();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('li[role="option"]'));
}

describe('SelectComponent', () => {
  // jsdom doesn't implement matchMedia; PrimeNG's Overlay calls it once the panel opens (as in autocomplete.component.spec.ts).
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

  it('puts the fixed RUM action name on every option row, which is the element PrimeNG takes the click on', async () => {
    const rows = await openOptionRows('Company funding option');

    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.getAttribute('data-dd-action-name')).toBe('Company funding option');
  });

  it('leaves option rows unnamed when no action name is given', async () => {
    const rows = await openOptionRows();

    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.hasAttribute('data-dd-action-name')).toBe(false);
  });
});
