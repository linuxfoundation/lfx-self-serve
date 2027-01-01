// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CAMPAIGN_META_DAILY_READ_ERRORS, DAILY_PERFORMANCE_RANGE_REFUSALS } from '@lfx-one/shared/constants';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { CampaignLiveMetricsComponent } from '../campaign-live-metrics/campaign-live-metrics.component';

// Wiring only (#5980 rule 2), through the row that hosts the panel: the figures are tested in
// campaign-daily-performance.utils.spec.ts, the failure wording in campaign-optimize-error.utils.spec.ts.
describe('CampaignMetaDailyPanelComponent (#7965)', () => {
  let fixture: ComponentFixture<CampaignLiveMetricsComponent>;
  const getCampaignDailyPerformance = vi.fn();

  beforeEach(async () => {
    getCampaignDailyPerformance.mockReset();
    await TestBed.configureTestingModule({
      imports: [CampaignLiveMetricsComponent],
      providers: [{ provide: CampaignService, useValue: { getCampaignDailyPerformance } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignLiveMetricsComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('platform', 'meta-ads');
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const announced = (): string => el('optimization-meta-daily-c-1')!.querySelector('[role="status"]')!.textContent!.trim();
  const click = (): void => {
    el('optimization-meta-daily-load-c-1')!.click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, says why a read failed, lists each day or that there was no delivery; on Meta only', () => {
    expect(getCampaignDailyPerformance).not.toHaveBeenCalled();

    getCampaignDailyPerformance.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    click();
    expect(getCampaignDailyPerformance).toHaveBeenCalledWith('tlf', 'b-1', 'c-1', null);
    expect(el('optimization-meta-daily-error-c-1')!.textContent).toBe(CAMPAIGN_META_DAILY_READ_ERRORS[503]);

    const daily = [{ date: '2026-11-20', impressions: 1840, clicks: 41, ctr: 2.2, spend: 96.4 }];
    getCampaignDailyPerformance.mockReturnValue(of({ window_start: '2026-11-20', window_end: '2026-12-19', currency: 'USD', daily }));
    click();
    expect(el('optimization-meta-daily-row-2026-11-20')!.textContent).toContain('96.40');
    expect(announced()).toBe('Results by day loaded.');
    expect(el('optimization-meta-daily-error-c-1')).toBeNull();

    getCampaignDailyPerformance.mockReturnValue(of({ window_start: '2026-11-20', window_end: '2026-12-19', daily: [] }));
    click();
    expect(el('optimization-meta-daily-empty-c-1')!.textContent).toBe('No delivery in 20 Nov – 19 Dec 2026.');
    expect(announced()).toBe('No delivery in 20 Nov – 19 Dec 2026.');

    fixture.componentRef.setInput('platform', 'reddit-ads');
    fixture.detectChanges();
    expect(el('optimization-meta-daily-c-1')).toBeNull();
  });

  it('reads the days picked, and says why a pair of days reads nothing (#7969)', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T10:00:00Z') });
    onTestFinished(() => void vi.useRealTimers());
    getCampaignDailyPerformance.mockReturnValue(of({ window_start: '2026-11-01', window_end: '2026-11-07', daily: [] }));
    const type = (testId: string, value: string): void => {
      const input = el(testId)!.querySelector('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    type('optimization-meta-daily-start-c-1', '2026-11-01');
    click();
    expect(el('optimization-meta-daily-refusal-c-1')!.textContent).toBe(DAILY_PERFORMANCE_RANGE_REFUSALS.incomplete);
    expect(getCampaignDailyPerformance).not.toHaveBeenCalled();

    type('optimization-meta-daily-end-c-1', '2026-11-07');
    expect(el('optimization-meta-daily-refusal-c-1')).toBeNull();
    click();
    expect(getCampaignDailyPerformance).toHaveBeenCalledExactlyOnceWith('tlf', 'b-1', 'c-1', { startDate: '2026-11-01', endDate: '2026-11-07' });
    expect(el('optimization-meta-daily-empty-c-1')!.textContent).toBe('No delivery in 1 Nov – 7 Nov 2026.');

    // Another campaign on the row: the boxes empty, and what is typed next is what is read.
    fixture.componentRef.setInput('campaignId', 'c-2');
    fixture.detectChanges();
    expect(el('optimization-meta-daily-start-c-2')!.querySelector('input')!.value).toBe('');
    type('optimization-meta-daily-start-c-2', '2026-12-01');
    type('optimization-meta-daily-end-c-2', '2026-12-02');
    el('optimization-meta-daily-load-c-2')!.click();
    fixture.detectChanges();
    expect(getCampaignDailyPerformance).toHaveBeenLastCalledWith('tlf', 'b-1', 'c-2', { startDate: '2026-12-01', endDate: '2026-12-02' });
  });
});
