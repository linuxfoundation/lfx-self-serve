// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { campaignBudgetOverview } from '@lfx-one/shared/utils';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignBudgetOverviewComponent } from './campaign-budget-overview.component';

// The rules (flight totals, shares, the partial-sum guard) are tested in campaign-budget-overview.utils.spec.ts; this
// spec only checks that the helper's result reaches the template.
describe('CampaignBudgetOverviewComponent', () => {
  let fixture: ComponentFixture<CampaignBudgetOverviewComponent>;

  const text = (testId: string): string => (fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignBudgetOverviewComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignBudgetOverviewComponent);
  });

  it('shows each platform over the flight and what is left of the brief total', () => {
    fixture.componentRef.setInput(
      'overview',
      campaignBudgetOverview(
        [
          { platform: 'google-ads', amount: 150, period: 'daily' },
          { platform: 'linkedin-ads', amount: 3000, period: 'lifetime' },
        ],
        20000,
        66
      )
    );
    fixture.detectChanges();

    expect(text('implementation-budget-overview-summary')).toBe('Budget across channels · 7,100 of 20,000 left for other channels');
    expect(text('implementation-budget-overview-row-google-ads')).toBe('Google Ads 150 a day 9,900 50%');
    expect(text('implementation-budget-overview-row-linkedin-ads')).toBe('LinkedIn 3,000 in total 3,000 15%');
    expect(text('implementation-budget-overview-totals')).toContain('Over 66 days');
    expect(text('implementation-budget-overview-totals')).toContain('These budgets spend 12,900 in all. The brief plans 20,000.');
  });

  it('says how far over the plan, and marks a daily budget with no end date', () => {
    fixture.componentRef.setInput(
      'overview',
      campaignBudgetOverview(
        [
          { platform: 'google-ads', amount: 400, period: 'daily' },
          { platform: 'microsoft-ads', amount: 20, period: 'daily', openEnded: true },
        ],
        20000,
        66
      )
    );
    fixture.detectChanges();
    expect(text('implementation-budget-overview-row-microsoft-ads')).toBe('Microsoft Advertising 20 a day No end date —');
    expect(text('implementation-budget-overview-summary')).toBe('Budget across channels');

    fixture.componentRef.setInput('overview', campaignBudgetOverview([{ platform: 'google-ads', amount: 400, period: 'daily' }], 20000, 66));
    fixture.detectChanges();
    expect(text('implementation-budget-overview-summary')).toBe("Budget across channels · 6,400 over the brief's 20,000");
  });
});
