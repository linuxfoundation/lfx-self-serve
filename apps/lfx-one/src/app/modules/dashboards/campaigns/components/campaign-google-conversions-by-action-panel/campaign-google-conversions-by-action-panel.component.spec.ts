// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE } from '@lfx-one/shared/constants';
import type { CampaignServiceConversionsByAction } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignGoogleConversionsByActionPanelComponent } from './campaign-google-conversions-by-action-panel.component';

const READ: CampaignServiceConversionsByAction = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  platform: 'google-ads',
  days: 30,
  window_start: '2026-11-20',
  window_end: '2026-12-19',
  currency: 'USD',
  read_at: '2026-12-19T10:00:00Z',
  view_through_conversions: 4,
  actions: [{ conversion_action_id: '42', conversion_action_name: 'KubeCon registration', conversions: 2.5, all_conversions: 3, conversions_value: 300.5 }],
  truncated: false,
};

// Wiring only (#5980 rule 2): the formatting rules are tested in campaign-google-conversions-by-action.utils.spec.ts,
// the failure mapping in campaign-optimize-error.utils.spec.ts.
describe('CampaignGoogleConversionsByActionPanelComponent (#7570)', () => {
  let fixture: ComponentFixture<CampaignGoogleConversionsByActionPanelComponent>;
  let getCampaignConversionsByAction: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getCampaignConversionsByAction = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [CampaignGoogleConversionsByActionPanelComponent],
      providers: [{ provide: CampaignService, useValue: { getCampaignConversionsByAction } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleConversionsByActionPanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = (): void => {
    el('optimization-conversions-by-action-load-c-1')?.click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, then sends the row ids and lists each action with the view-through total', () => {
    expect(getCampaignConversionsByAction).not.toHaveBeenCalled();
    click();
    expect(getCampaignConversionsByAction).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    const row = el('optimization-conversions-by-action-row-42')?.textContent ?? '';
    expect(row).toContain('KubeCon registration');
    expect(row).toContain('300.50');
    expect(el('optimization-conversions-by-action-table-c-1')?.textContent).toContain('Value (USD)');
    expect(el('optimization-conversions-by-action-view-through-c-1')?.textContent).toContain(': 4.');
  });

  it('on a deployment without the read, says so quietly and withdraws the button, with no error', () => {
    getCampaignConversionsByAction.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'Route not found', code: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE } }))
    );
    click();
    expect(el('optimization-conversions-by-action-unavailable-c-1')?.textContent?.trim()).toBe(
      'Conversions by action are not available on this deployment yet.'
    );
    expect(el('optimization-conversions-by-action-load-c-1')).toBeNull();
    expect(el('optimization-conversions-by-action-error-c-1')).toBeNull();
  });

  it('shows an answer with no actions list as a failed read, never as no conversions', () => {
    getCampaignConversionsByAction.mockReturnValue(of({ ...READ, actions: undefined }));
    click();
    expect(el('optimization-conversions-by-action-error-c-1')).not.toBeNull();
    expect(el('optimization-conversions-by-action-empty-c-1')).toBeNull();
  });
});
