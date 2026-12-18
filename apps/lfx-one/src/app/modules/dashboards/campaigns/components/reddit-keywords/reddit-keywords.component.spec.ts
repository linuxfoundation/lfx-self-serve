// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditKeywordsComponent } from './reddit-keywords.component';

// The rules (blanks, length, markup, repeats) are tested in `campaign-reddit-keywords.utils.spec.ts`; these test the wiring.
describe('RedditKeywordsComponent', () => {
  let fixture: ComponentFixture<RedditKeywordsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the template reaches it.
  const add = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditKeywordsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditKeywordsComponent);
    fixture.componentRef.setInput('keywords', ['kubernetes']);
    fixture.detectChanges();
  });

  it('shows the seeded keywords and adds a typed one, once', () => {
    expect(query('reddit-keywords-0')?.textContent).toContain('kubernetes');

    add('  service   mesh ');
    add('Service Mesh');
    expect(fixture.componentInstance.keywords()).toEqual(['kubernetes', 'service mesh']);
  });

  it('shows why a keyword is refused and removes only the clicked copy of a repeated seed', () => {
    add('<b>');
    expect(query('reddit-keywords-add-error')?.textContent).toContain('A keyword cannot contain < or >.');

    // A brief's generic keywords can repeat a term under two match types; the seed is sent as it was.
    fixture.componentRef.setInput('keywords', ['kubernetes', 'kubernetes']);
    fixture.detectChanges();
    query('reddit-keywords-remove-0')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.keywords()).toEqual(['kubernetes']);
  });
});
