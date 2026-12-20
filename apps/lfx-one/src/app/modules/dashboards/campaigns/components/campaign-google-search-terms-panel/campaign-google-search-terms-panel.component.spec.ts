// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE } from '@lfx-one/shared/constants';
import type { CampaignServiceSearchTerms } from '@lfx-one/shared/interfaces';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { CampaignService } from '@services/campaign.service';
import { campaignNegativeKeywordsKey } from '@shared/utils/campaign-negative-keywords.utils';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignGoogleSearchTermsPanelComponent } from './campaign-google-search-terms-panel.component';

const READ: CampaignServiceSearchTerms = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  platform: 'google-ads',
  days: 30,
  window_start: '2026-11-20',
  window_end: '2026-12-19',
  currency: 'USD',
  read_at: '2026-12-19T10:00:00Z',
  truncated: false,
  terms: [
    {
      search_term: 'kubecon tickets',
      ad_group_id: '11',
      status: 'NONE',
      added: false,
      excluded: false,
      impressions: 90,
      clicks: 3,
      cost_micros: 4_500_000,
      conversions: 0,
    },
    { search_term: 'kubecon', ad_group_id: '11', status: 'EXCLUDED', added: false, excluded: true, impressions: 40, clicks: 1, cost_micros: 0, conversions: 0 },
  ],
};

// Wiring only (#5980 rule 2): the table and action rules are tested in campaign-google-search-terms.utils.spec.ts,
// the failure mapping in campaign-google-search-terms-error.utils.spec.ts.
describe('CampaignGoogleSearchTermsPanelComponent (#7555)', () => {
  let fixture: ComponentFixture<CampaignGoogleSearchTermsPanelComponent>;
  let getCampaignSearchTerms: ReturnType<typeof vi.fn>;
  let submit: ReturnType<typeof vi.fn>;
  let requests: WritableSignal<Record<string, unknown>>;
  let held: WritableSignal<boolean>;

  beforeEach(async () => {
    getCampaignSearchTerms = vi.fn(() => of(READ));
    submit = vi.fn(() => true);
    requests = signal<Record<string, unknown>>({});
    held = signal(false);
    const negativeKeywords = {
      requests,
      reservations: signal({}),
      pendingWrites: signal({}),
      isWriteHeld: () => held(),
      submit,
    };
    await TestBed.configureTestingModule({
      imports: [CampaignGoogleSearchTermsPanelComponent],
      providers: [
        { provide: CampaignService, useValue: { getCampaignSearchTerms } },
        { provide: CampaignNegativeKeywordsService, useValue: negativeKeywords },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleSearchTermsPanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU Search');
    fixture.componentRef.setInput('negativesAvailable', true);
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const load = (): void => {
    el('optimization-search-terms-load-c-1')?.click();
    fixture.detectChanges();
  };

  it('reads nothing until asked, then lists each term and offers "Add as negative" only on one not excluded', () => {
    expect(getCampaignSearchTerms).not.toHaveBeenCalled();
    load();
    expect(getCampaignSearchTerms).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(el('optimization-search-terms-table-c-1')?.textContent).toContain('Cost (USD)');
    expect(el('optimization-search-term-row-c-1-0')?.textContent).toContain('4.50');
    expect(el('optimization-search-term-add-negative-c-1-0')).not.toBeNull();
    expect(el('optimization-search-term-add-negative-c-1-1')).toBeNull();
    fixture.componentRef.setInput('negativesAvailable', false);
    fixture.detectChanges();
    expect(el('optimization-search-term-add-negative-c-1-0')).toBeNull();
  });

  it('asks before adding, then sends the term as one Exact Google Ads negative for this campaign', () => {
    load();
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').mockImplementation((c: Confirmation) => {
      c.accept?.();
      return fixture.debugElement.injector.get(ConfirmationService);
    });
    el('optimization-search-term-add-negative-c-1-0')?.querySelector('button')?.click();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('"kubecon tickets"') }));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        projectSlug: 'tlf',
        briefId: 'b-1',
        campaignId: 'c-1',
        platform: 'google-ads',
        keywords: ['kubecon tickets'],
        matchType: 'Exact',
      })
    );
  });

  it('says on the row when the add was refused because another keyword change had started, until that change ends', () => {
    submit.mockReturnValue(false);
    load();
    const confirmation = fixture.debugElement.injector.get(ConfirmationService);
    vi.spyOn(confirmation, 'confirm').mockImplementation((c: Confirmation) => {
      held.set(true); // another keyword write of the campaign starts while the dialog is open
      c.accept?.();
      return confirmation;
    });
    el('optimization-search-term-add-negative-c-1-0')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(el('optimization-search-term-negative-not-sent-c-1-0')?.textContent).toContain('Not sent');
    // The other write settles and adds the same term: the note gives way to the current state.
    held.set(false);
    requests.set({
      [campaignNegativeKeywordsKey('tlf', 'b-1', 'c-1')]: {
        pending: false,
        sent: ['kubecon tickets'],
        settleCount: 1,
        keywordOutcomes: { 'kubecon tickets': { outcome: 'APPLIED', label: 'Added', detail: '', seq: 1 } },
      },
    });
    fixture.detectChanges();
    expect(el('optimization-search-term-negative-not-sent-c-1-0')).toBeNull();
    expect(el('optimization-search-term-negative-c-1-0')?.textContent).toContain('Added');
  });

  it('on a campaign-service without the read, says so quietly and withdraws the button, with no error', () => {
    getCampaignSearchTerms.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'Route not found', code: CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE } }))
    );
    load();
    expect(el('optimization-search-terms-unavailable-c-1')?.textContent?.trim()).toBe('Search terms are not available on this deployment yet.');
    expect(el('optimization-search-terms-load-c-1')).toBeNull();
    expect(el('optimization-search-terms-error-c-1')).toBeNull();
  });
});
