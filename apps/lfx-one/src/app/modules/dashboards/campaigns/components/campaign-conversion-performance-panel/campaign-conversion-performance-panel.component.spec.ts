// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE } from '@lfx-one/shared/constants';
import type { CampaignServiceConversionPerformance } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignConversionPerformancePanelComponent } from './campaign-conversion-performance-panel.component';

const READ: CampaignServiceConversionPerformance = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  platform: 'linkedin-ads',
  days: 30,
  window_start: '2026-11-20',
  window_end: '2026-12-19',
  currency: 'EUR',
  read_at: '2026-12-19T10:00:00Z',
  conversion_rules: [{ rule_id: '104012', rule_name: 'KubeCon registration', conversions: 12, conversion_value: 300.5 }],
};

// Wiring only (#5980 rule 2): the formatting rules are tested in campaign-linkedin-conversion-performance.utils.spec.ts,
// the failure mapping in campaign-optimize-error.utils.spec.ts.
describe('CampaignConversionPerformancePanelComponent (#7556)', () => {
  let fixture: ComponentFixture<CampaignConversionPerformancePanelComponent>;
  let getCampaignConversionPerformance: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getCampaignConversionPerformance = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [CampaignConversionPerformancePanelComponent],
      providers: [{ provide: CampaignService, useValue: { getCampaignConversionPerformance } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignConversionPerformancePanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = (): void => {
    el('optimization-conversion-performance-load-c-1')?.click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, then sends the row ids and lists each rule by name', () => {
    expect(getCampaignConversionPerformance).not.toHaveBeenCalled();
    click();
    expect(getCampaignConversionPerformance).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    const row = el('optimization-conversion-performance-row-104012')?.textContent ?? '';
    expect(row).toContain('KubeCon registration');
    expect(row).toContain('300.50');
    expect(el('optimization-conversion-performance-table-c-1')?.textContent).toContain('Value (EUR)');
    expect(el('optimization-conversion-performance-ready-c-1')?.textContent?.trim()).toBe('Conversions read for 1 rule.');
  });

  it("drops a late answer for the row's previous campaign and reads nothing for the new one until asked", () => {
    const late = new Subject<CampaignServiceConversionPerformance>();
    getCampaignConversionPerformance.mockReturnValue(late);
    click();
    fixture.componentRef.setInput('campaignId', 'c-2');
    fixture.detectChanges();
    late.next(READ);
    late.complete();
    fixture.detectChanges();
    expect(el('optimization-conversion-performance-table-c-2')).toBeNull();
    expect(el('optimization-conversion-performance-load-c-2')?.textContent?.trim()).toBe('Show conversions by rule');
    expect(getCampaignConversionPerformance).toHaveBeenCalledTimes(1);
  });

  it('says no rule reported conversions when LinkedIn lists none, with no table', () => {
    getCampaignConversionPerformance.mockReturnValue(of({ ...READ, conversion_rules: [] }));
    click();
    expect(el('optimization-conversion-performance-empty-c-1')?.textContent?.trim()).toBe(
      'No conversion rule reported conversions in 20 Nov – 19 Dec 2026 (UTC).'
    );
    expect(el('optimization-conversion-performance-table-c-1')).toBeNull();
  });

  it('shows an answer with no rules list as a failed read, never as no conversions', () => {
    getCampaignConversionPerformance.mockReturnValue(of({ ...READ, conversion_rules: undefined }));
    click();
    expect(el('optimization-conversion-performance-error-c-1')).not.toBeNull();
    expect(el('optimization-conversion-performance-empty-c-1')).toBeNull();
  });

  it('on a deployment without the read, says so quietly and withdraws the button, with no error', () => {
    getCampaignConversionPerformance.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'Route not found', code: CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE } }))
    );
    click();
    expect(el('optimization-conversion-performance-unavailable-c-1')?.textContent?.trim()).toBe(
      'Conversions by rule are not available on this deployment yet.'
    );
    expect(el('optimization-conversion-performance-load-c-1')).toBeNull();
    expect(el('optimization-conversion-performance-error-c-1')).toBeNull();
  });

  it('keeps keyboard focus on the button while reading, and moves it to the note when the button is withdrawn', () => {
    const answer = new Subject<CampaignServiceConversionPerformance>();
    getCampaignConversionPerformance.mockReturnValue(answer);
    document.body.appendChild(fixture.nativeElement);
    const button = el('optimization-conversion-performance-load-c-1') as HTMLButtonElement;
    button.focus();
    click();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    answer.error(new HttpErrorResponse({ status: 501 }));
    fixture.detectChanges();
    TestBed.tick();
    expect(document.activeElement).toBe(el('optimization-conversion-performance-unavailable-c-1'));
    fixture.nativeElement.remove();
  });

  it('leaves focus where the user moved it before the withdrawn button re-renders', () => {
    const answer = new Subject<CampaignServiceConversionPerformance>();
    getCampaignConversionPerformance.mockReturnValue(answer);
    const elsewhere = document.createElement('input');
    document.body.append(fixture.nativeElement, elsewhere);
    (el('optimization-conversion-performance-load-c-1') as HTMLButtonElement).focus();
    click();
    answer.error(new HttpErrorResponse({ status: 501 }));
    elsewhere.focus();
    fixture.detectChanges();
    TestBed.tick();
    expect(document.activeElement).toBe(elsewhere);
    fixture.nativeElement.remove();
    elsewhere.remove();
  });
});
