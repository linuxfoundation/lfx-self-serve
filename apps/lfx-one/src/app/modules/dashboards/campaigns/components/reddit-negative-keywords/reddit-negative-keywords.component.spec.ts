// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditNegativeKeywordsComponent } from './reddit-negative-keywords.component';

// The rules (text, repeats, keyword overlap, the targeting the create needs) are tested in
// `campaign-reddit-negative-keywords.utils.spec.ts`; this tests the wiring.
describe('RedditNegativeKeywordsComponent', () => {
  let fixture: ComponentFixture<RedditNegativeKeywordsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the template reaches it.
  const add = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditNegativeKeywordsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditNegativeKeywordsComponent);
    fixture.componentRef.setInput('negatives', []);
    fixture.componentRef.setInput('keywords', ['kubernetes']);
    fixture.componentRef.setInput('offered', true);
    fixture.detectChanges();
  });

  it('adds a typed negative once, refuses a keyword, shows why the targeting cannot take them, and offers Remove when held unsent', () => {
    add('  free   jobs ');
    add('Free Jobs');
    expect(fixture.componentInstance.negatives()).toEqual(['free jobs']);
    add('Kubernetes');
    expect(query('reddit-negative-keywords-add')?.textContent).toContain('one of the keywords');

    fixture.componentRef.setInput('unavailable', 'Negative keywords need a create with keywords and no communities.');
    fixture.detectChanges();
    expect(query('reddit-negative-keywords-unavailable')?.textContent).toContain('no communities');

    fixture.componentRef.setInput('offered', false);
    fixture.detectChanges();
    expect(query('reddit-negative-keywords-add')).toBeNull();
    query('reddit-negative-keywords-remove-all')?.click();
    expect(fixture.componentInstance.negatives()).toEqual([]);
  });
});
