// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { REDDIT_BID_STRATEGY_OPTIONS } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it } from 'vitest';

import { RedditBidStrategyComponent } from './reddit-bid-strategy.component';

// The rules (amounts, objectives, the capability) are tested in `campaign-reddit-bid-strategy.utils.spec.ts`; this tests the wiring.
describe('RedditBidStrategyComponent', () => {
  let fixture: ComponentFixture<RedditBidStrategyComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the select reaches it.
  const choose = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (value: string) => void>)['onStrategyChange'](value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditBidStrategyComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditBidStrategyComponent);
    fixture.componentRef.setInput('options', REDDIT_BID_STRATEGY_OPTIONS);
    fixture.componentRef.setInput('draft', { strategy: null, amount: null });
    fixture.detectChanges();
  });

  it('shows the amount once a strategy is chosen, writes it to the draft, and clears both on No target', () => {
    expect(query('reddit-bid-strategy-amount')).toBeNull();

    choose('costCap');
    const amount = query('reddit-bid-strategy-amount') as HTMLInputElement;
    amount.value = '2.5';
    amount.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.draft()).toEqual({ strategy: 'costCap', amount: 2.5 });

    choose('');
    expect(fixture.componentInstance.draft()).toEqual({ strategy: null, amount: null });
  });

  it("shows the parent's refusal as an alert", () => {
    fixture.componentRef.setInput('refusal', 'Enter a target cost per result, or choose No target.');
    fixture.detectChanges();
    expect(query('reddit-bid-strategy-error')?.getAttribute('role')).toBe('alert');
  });
});
