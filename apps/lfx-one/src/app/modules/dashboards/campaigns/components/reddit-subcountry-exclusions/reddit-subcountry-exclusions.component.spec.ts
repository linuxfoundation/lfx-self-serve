// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditSubCountryExclusionsComponent } from './reddit-subcountry-exclusions.component';

// The rules (id shapes, the cap, the targeting checks) are tested in campaign-reddit-subcountry-exclusions.utils.spec.ts; this tests the wiring.
describe('RedditSubCountryExclusionsComponent', () => {
  let fixture: ComponentFixture<RedditSubCountryExclusionsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the template reaches it.
  const add = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditSubCountryExclusionsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditSubCountryExclusionsComponent);
    fixture.componentRef.setInput('locations', []);
    fixture.detectChanges();
  });

  it('adds a typed id as a chip, refuses a whole country, shows the refusal and removes one', () => {
    add(' us-ca ');
    expect(fixture.componentInstance.locations()).toEqual(['US-CA']);
    expect(query('reddit-subcountry-exclusions-US-CA')?.textContent).toContain('US-CA (region)');

    add('us');
    expect(query('reddit-subcountry-exclusions-add')?.textContent).toContain('whole country');

    fixture.componentRef.setInput('refusal', 'Location 1 (US-CA) is inside a country the campaign does not target.');
    fixture.detectChanges();
    expect(query('reddit-subcountry-exclusions-add')?.textContent).toContain('does not target');

    query('reddit-subcountry-exclusions-remove-US-CA')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.locations()).toEqual([]);
  });
});
