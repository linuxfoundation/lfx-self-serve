// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CampaignServiceAdStrength } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignAdStrengthPanelComponent } from './campaign-ad-strength-panel.component';

const READ: CampaignServiceAdStrength = {
  campaign_id: 'c-1',
  platform_campaign_id: '555',
  platform: 'google-ads',
  read_at: '2026-12-12T10:00:00Z',
  ads: [
    {
      ad_group_id: '11',
      ad_group_name: 'Kubernetes',
      ad_id: '101',
      ad_type: 'RESPONSIVE_SEARCH_AD',
      status: 'ENABLED',
      ad_strength: 'AVERAGE',
      action_items: ['Add more headlines'],
    },
  ],
  asset_groups: [],
  truncated: false,
};

// Wiring only (#5980 rule 2): the rules themselves are tested in campaign-google-ad-strength.utils.spec.ts.
describe('CampaignAdStrengthPanelComponent (#7137)', () => {
  let fixture: ComponentFixture<CampaignAdStrengthPanelComponent>;
  let getCampaignAdStrength: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getCampaignAdStrength = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [CampaignAdStrengthPanelComponent],
      providers: [{ provide: CampaignService, useValue: { getCampaignAdStrength } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignAdStrengthPanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    fixture.detectChanges();
  });

  const text = (testId: string): string => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? '';
  const click = (): void => {
    fixture.nativeElement.querySelector('[data-testid="implementation-ad-strength-load-c-1"]').click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, then sends the row ids and shows the summary, and an empty re-read as no ads', () => {
    expect(getCampaignAdStrength).not.toHaveBeenCalled();
    click();
    expect(getCampaignAdStrength).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(text('implementation-ad-strength-overall-c-1')).toBe('Ad Strength: Average');
    expect(text('implementation-ad-strength-actions-c-1')).toContain('Add more headlines');

    getCampaignAdStrength.mockReturnValue(of({ ...READ, ads: [], asset_groups: [] }));
    click();
    expect(getCampaignAdStrength).toHaveBeenCalledTimes(2);
    expect(text('implementation-ad-strength-empty-c-1')).toBe('Google lists no live ads for this campaign.');
  });

  it("shows each ad's policy approval and says when Google disapproved one (#7398)", () => {
    getCampaignAdStrength.mockReturnValue(of({ ...READ, ads: [{ ...READ.ads[0], approval_status: 'DISAPPROVED', review_status: 'REVIEWED' }] }));
    click();
    expect(text('implementation-ad-approval-ad-11-101')).toBe('Disapproved');
    expect(text('implementation-ad-approval-overall-c-1')).toBe('Google approval: Disapproved');
    expect(text('implementation-ad-disapproved-c-1')).toContain('Google disapproved 1 ad');
  });

  it("shows a failed read as an error with campaign-service's 409 sentence, never as a rating", () => {
    getCampaignAdStrength.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'the campaign belongs to a different ad account', code: 'CONFLICT' } }))
    );
    click();
    expect(text('implementation-ad-strength-error-c-1')).toBe('the campaign belongs to a different ad account');
    expect(text('implementation-ad-strength-overall-c-1')).toBe('');
  });

  it('withholds the button while the brief is unknown', () => {
    fixture.componentRef.setInput('briefId', '');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="implementation-ad-strength-load-c-1"]')).toBeNull();
  });
});
