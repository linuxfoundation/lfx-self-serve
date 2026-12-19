// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';

import { RedditBudgetOptionsComponent } from './reddit-budget-options.component';

// The rules (split keys, the total, the floor, the conflicts, the spend cap amount) are tested in
// `campaign-reddit-adgroup-budgets.utils.spec.ts` and `campaign-reddit-spend-cap.utils.spec.ts`; this tests the wiring.
describe('RedditBudgetOptionsComponent', () => {
  let fixture: ComponentFixture<RedditBudgetOptionsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditBudgetOptionsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditBudgetOptionsComponent);
    fixture.componentRef.setInput('adGroupBudgetsOffered', true);
    fixture.componentRef.setInput('spendCapOffered', true);
    fixture.componentRef.setInput('split', true);
    fixture.componentRef.setInput('budgetUsd', 100);
    fixture.componentRef.setInput('adGroupBudgets', { enabled: false, communitiesUsd: null });
    fixture.componentRef.setInput('spendCapUsd', null);
    fixture.detectChanges();
  });

  it('splits the budget between the two ad groups and reads the spend cap', () => {
    emit('reddit-budget-options-adgroup-toggle', 'checkedChange', true);
    expect(fixture.componentInstance.adGroupBudgets()).toEqual({ enabled: true, communitiesUsd: 50 });
    emit('reddit-budget-options-communities', 'valueChange', '60');
    expect(query('reddit-budget-options-keywords-share')?.textContent).toContain('40');

    emit('reddit-budget-options-spend-cap', 'valueChange', ' 250 ');
    expect(fixture.componentInstance.spendCapUsd()).toBe(250);
    emit('reddit-budget-options-spend-cap', 'valueChange', '');
    expect(fixture.componentInstance.spendCapUsd()).toBeNull();
  });

  it('offers Clear for a restored spend cap that does not read as a number', () => {
    fixture.componentRef.setInput('spendCapUsd', Number.NaN);
    fixture.detectChanges();
    query('reddit-budget-options-spend-cap-clear')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.spendCapUsd()).toBeNull();
    expect(query('reddit-budget-options-spend-cap-clear')).toBeNull();
  });

  it('disables the toggle with the reason while a choice needs campaign budget optimization', () => {
    fixture.componentRef.setInput('conflict', 'Per-ad-group budgets turn off campaign budget optimization, which an attribution window needs.');
    fixture.detectChanges();
    expect(query('reddit-budget-options-adgroup-conflict')?.textContent).toContain('attribution window');
    expect(fixture.debugElement.query(By.css('[data-testid="reddit-budget-options-adgroup-toggle"]')).componentInstance.disabled()).toBe(true);
  });
});
