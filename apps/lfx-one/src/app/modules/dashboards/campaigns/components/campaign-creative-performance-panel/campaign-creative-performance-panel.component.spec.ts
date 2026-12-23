// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE } from '@lfx-one/shared/constants/campaign-creative-performance.constants';
import type { CampaignServiceCreativePerformance } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignCreativePerformancePanelComponent } from './campaign-creative-performance-panel.component';

const READ: CampaignServiceCreativePerformance = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  platform: 'linkedin-ads',
  days: 30,
  window_start: '2026-11-20',
  window_end: '2026-12-19',
  currency: 'EUR',
  read_at: '2026-12-19T10:00:00Z',
  creatives: [{ creative_id: '9', impressions: 1200, clicks: 12, ctr: 1, spend: 40.5, leads: 2 }],
};

// Wiring only (#5980 rule 2): the formatting rules are tested in campaign-linkedin-creative-performance.utils.spec.ts,
// the failure mapping in campaign-optimize-error.utils.spec.ts.
describe('CampaignCreativePerformancePanelComponent (#7535)', () => {
  let fixture: ComponentFixture<CampaignCreativePerformancePanelComponent>;
  let getCampaignCreativePerformance: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getCampaignCreativePerformance = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [CampaignCreativePerformancePanelComponent],
      providers: [{ provide: CampaignService, useValue: { getCampaignCreativePerformance } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignCreativePerformancePanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = (): void => {
    el('optimization-creative-performance-load-c-1')?.click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, then sends the row ids and lists each creative', () => {
    expect(getCampaignCreativePerformance).not.toHaveBeenCalled();
    click();
    expect(getCampaignCreativePerformance).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(el('optimization-creative-performance-row-9')?.textContent).toContain('40.50');
    expect(el('optimization-creative-performance-table-c-1')?.textContent).toContain('Spend (EUR)');
  });

  it("shows the video columns for a video campaign's creatives, a reported 0 included (#7549)", () => {
    fixture.componentRef.setInput('campaignName', 'KubeCon EU | Ev | NA | Aw | T | Motion');
    getCampaignCreativePerformance.mockReturnValue(of({ ...READ, creatives: [{ ...READ.creatives[0], engagement: { video_views: 0 } }] }));
    click();
    expect(el('optimization-creative-performance-col-videoViews')?.textContent?.trim()).toBe('Video views');
    expect(el('optimization-creative-performance-col-videoCompletions')).not.toBeNull();
    const cells = [...(el('optimization-creative-performance-row-9')?.querySelectorAll('td') ?? [])].map((td) => td.textContent?.trim());
    expect(cells.slice(-2)).toEqual(['0', 'Not measured']);
  });

  it('says no creative delivered when LinkedIn lists none, with no table', () => {
    getCampaignCreativePerformance.mockReturnValue(of({ ...READ, creatives: [] }));
    click();
    expect(el('optimization-creative-performance-empty-c-1')?.textContent?.trim()).toBe('No creative delivered in 20 Nov – 19 Dec 2026 (UTC).');
    expect(el('optimization-creative-performance-table-c-1')).toBeNull();
  });

  it('shows an answer with no creatives list as a failed read, never as no creatives', () => {
    getCampaignCreativePerformance.mockReturnValue(of({ ...READ, creatives: undefined }));
    click();
    expect(el('optimization-creative-performance-error-c-1')).not.toBeNull();
    expect(el('optimization-creative-performance-empty-c-1')).toBeNull();
  });

  it('on a deployment without the read, says so quietly and withdraws the button, with no error', () => {
    getCampaignCreativePerformance.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'Route not found', code: CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE } }))
    );
    click();
    expect(el('optimization-creative-performance-unavailable-c-1')?.textContent?.trim()).toBe(
      'Performance per creative is not available on this deployment yet.'
    );
    expect(el('optimization-creative-performance-load-c-1')).toBeNull();
    expect(el('optimization-creative-performance-error-c-1')).toBeNull();
  });
});
