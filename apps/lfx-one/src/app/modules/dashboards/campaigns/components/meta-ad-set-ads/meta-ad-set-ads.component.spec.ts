// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { META_AD_PREVIEW_FAILED_MESSAGE, META_AD_UNLISTED_NOTE, META_ADS_READ_FAILED_MESSAGE, META_ADS_TRUNCATED_NOTE } from '@lfx-one/shared/constants';
import type { CampaignServiceMetaAd, CampaignServiceMetaAds } from '@lfx-one/shared/interfaces';
import { metaAdSetCampaignEligibility } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaAdSetAdsComponent } from './meta-ad-set-ads.component';

describe('MetaAdSetAdsComponent', () => {
  let fixture: ComponentFixture<MetaAdSetAdsComponent>;
  const listMetaAds = vi.fn();
  const getMetaAdPreview = vi.fn();

  const ad = (over: Partial<CampaignServiceMetaAd> = {}): CampaignServiceMetaAd => ({
    id: '999',
    listed: true,
    name: 'Leads — Image A',
    status: 'ACTIVE',
    effective_status: 'ACTIVE',
    creative_id: '777',
    creative_name: 'Image A',
    impressions: 920,
    clicks: 21,
    cost_micros: 6_170_000,
    ctr: 0.0228,
    ...over,
  });

  const ads = (items: CampaignServiceMetaAd[], over: Partial<CampaignServiceMetaAds> = {}): CampaignServiceMetaAds => ({
    campaign_id: 'c-1',
    platform_campaign_id: '555',
    ad_set_id: '111',
    window: 'last_30_days',
    currency: 'USD',
    read_at: '2026-10-15T09:30:00Z',
    truncated: false,
    ads: items,
    ad_count: items.length,
    ...over,
  });

  beforeEach(async () => {
    listMetaAds.mockReset();
    getMetaAdPreview.mockReset();
    await TestBed.configureTestingModule({
      imports: [MetaAdSetAdsComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { listMetaAds, getMetaAdPreview } }],
    }).compileComponents();
  });

  function render(inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(MetaAdSetAdsComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('adSetId', '111');
    fixture.componentRef.setInput('adSetName', 'Leads — US');
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('offers Add ad only while it is on, for the ad set created here, and disables it when the campaign state refuses (#7961)', () => {
    listMetaAds.mockReturnValue(of(ads([ad()])));
    const on = { adAdd: { enabled: true, video: false }, adSetRecorded: true, locked: false, eligibility: metaAdSetCampaignEligibility('paused') };
    const add = (inputs: Record<string, unknown>): HTMLButtonElement | null => {
      render({ ...on, ...inputs });
      return q('meta-ad-add-open-111') as HTMLButtonElement | null;
    };
    expect(add({ adAdd: { enabled: false, video: false } })).toBeNull();
    expect(add({ adSetRecorded: false })).toBeNull();
    expect(add({ eligibility: metaAdSetCampaignEligibility('created_degraded') })!.disabled).toBe(true);

    const button = add({})!;
    expect(button.disabled).toBe(false);
    button.click();
    fixture.detectChanges();
    (q('meta-ad-add-cancel')!.querySelector('button') as HTMLButtonElement).focus();
    (q('meta-ad-add-cancel')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('meta-ad-add-cancel')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Ads');
  });

  it("reads the ad set's ads on creation and renders each ad with its window", () => {
    listMetaAds.mockReturnValue(of(ads([ad(), ad({ id: '998', name: undefined, creative_name: undefined, status: 'PAUSED' })])));
    render();

    expect(listMetaAds).toHaveBeenCalledTimes(1);
    expect(listMetaAds).toHaveBeenCalledWith('tlf', 'b-1', 'c-1', '111');
    expect(q('meta-ad-row-999')!.textContent).toContain('Leads — Image A');
    expect(q('meta-ad-creative-999')!.textContent).toContain('Image A');
    expect(q('meta-ad-impressions-999')!.textContent).toContain('920');
    expect(q('meta-ad-ctr-999')!.textContent).toContain('2.28%');
    expect(q('meta-ad-spend-999')!.textContent).toContain('6.17');
    // An unnamed ad falls back to its id, an unnamed creative to the creative's id.
    expect(q('meta-ad-row-998')!.textContent).toContain('998');
    expect(q('meta-ad-creative-998')!.textContent).toContain('777');
    expect(q('meta-ad-status-998')!.textContent).toContain('PAUSED');
    expect(q('meta-ad-set-ads-window-111')!.textContent).toContain('Last 30 days');
    expect(q('meta-ad-set-ads-read-at-111')).not.toBeNull();
    expect(q('meta-ad-set-ads-truncated-111')).toBeNull();
    // Failing closed by default: the ACTIVE ad's Pause is shown but disabled, and the PAUSED ad of an
    // ad set not created here says where to resume it.
    expect((q('meta-ad-toggle-999') as HTMLButtonElement).disabled).toBe(true);
    expect(q('meta-ad-no-action-998')).not.toBeNull();
  });

  it("links to Meta's preview of a listed ad in the placement picked, and only to Meta's own page (#7966)", () => {
    listMetaAds.mockReturnValue(of(ads([ad(), ad({ id: '998', listed: false })])));
    render();
    const click = (testId: string): void => {
      q(testId)!.click();
      fixture.detectChanges();
    };
    click('meta-ad-preview-toggle-999');
    expect(getMetaAdPreview).not.toHaveBeenCalled();

    getMetaAdPreview.mockReturnValue(of({ preview_url: 'https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE' }));
    click('meta-ad-preview-instagram_feed-999');
    expect(getMetaAdPreview).toHaveBeenCalledWith('tlf', 'b-1', 'c-1', '111', '999', 'instagram_feed');
    expect(q('meta-ad-preview-link-999')!.getAttribute('href')).toBe('https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE');
    // The address may grant access, so Session Replay must not record it.
    expect(q('meta-ad-preview-link-999')!.getAttribute('data-dd-privacy')).toBe('mask');

    getMetaAdPreview.mockReturnValue(of({ preview_url: 'https://phish.example/x' }));
    click('meta-ad-preview-facebook_feed-999');
    expect(q('meta-ad-preview-link-999')).toBeNull();
    expect(q('meta-ad-preview-error-999')).not.toBeNull();
    expect(q('meta-ad-preview-toggle-998')).toBeNull();
  });

  it('states a failed preview read, and closing the control drops the address and any read still out (#7966)', () => {
    listMetaAds.mockReturnValue(of(ads([ad()])));
    render();
    const click = (testId: string): void => {
      q(testId)!.click();
      fixture.detectChanges();
    };

    click('meta-ad-preview-toggle-999');
    getMetaAdPreview.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    click('meta-ad-preview-instagram_feed-999');
    expect(q('meta-ad-preview-error-999')!.textContent).toContain(META_AD_PREVIEW_FAILED_MESSAGE);

    const slow = new Subject<{ preview_url: string }>();
    getMetaAdPreview.mockReturnValue(slow);
    click('meta-ad-preview-instagram_feed-999');
    expect(slow.observed).toBe(true);
    click('meta-ad-preview-toggle-999');
    expect(slow.observed).toBe(false);

    click('meta-ad-preview-toggle-999');
    getMetaAdPreview.mockReturnValue(of({ preview_url: 'https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE' }));
    click('meta-ad-preview-instagram_feed-999');
    expect(q('meta-ad-preview-link-999')).not.toBeNull();
    click('meta-ad-preview-toggle-999');
    click('meta-ad-preview-toggle-999');
    expect(q('meta-ad-preview-link-999')).toBeNull();
  });

  it("shows a disapproved ad's review badge, reasons and action, and each ad's rankings (#919)", () => {
    listMetaAds.mockReturnValue(
      of(
        ads([
          ad({
            effective_status: 'DISAPPROVED',
            review_reasons: [{ scope: 'global', key: 'Alcohol', description: 'Ads must not promote alcohol' }],
            quality_ranking: 'BELOW_AVERAGE_10',
          }),
          ad({ id: '998' }),
        ])
      )
    );
    render();

    expect(q('meta-ad-review-badge-999')!.textContent).toContain('Disapproved');
    expect(q('meta-ad-review-reason-999')!.textContent).toContain('Alcohol: Ads must not promote alcohol');
    expect(q('meta-ad-review-action-999')!.textContent).toContain("Meta's advertising standards");
    expect(q('meta-ad-rankings-999')!.textContent).toContain('Below average (bottom 10%)');
    // An ad with no review or rankings (or an older campaign-service) shows no badge, and "Not ranked".
    expect(q('meta-ad-review-998')).toBeNull();
    expect(q('meta-ad-rankings-998')!.textContent!.trim()).toBe('Not ranked');
  });

  it('asks for a Pause of one ad when unlocked, and nothing while locked', () => {
    listMetaAds.mockReturnValue(of(ads([ad()])));
    render({ locked: false, adSetRecorded: true, eligibility: metaAdSetCampaignEligibility('active') });
    const asked = vi.fn();
    fixture.componentInstance.toggleAd.subscribe(asked);

    (q('meta-ad-toggle-999') as HTMLButtonElement).click();
    expect(asked).toHaveBeenCalledWith({ ad: { id: '999', name: 'Leads — Image A' }, status: 'PAUSED', kind: 'toggle' });

    fixture.componentRef.setInput('locked', true);
    fixture.detectChanges();
    (q('meta-ad-toggle-999') as HTMLButtonElement).click();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('shows a window it has no label for verbatim', () => {
    listMetaAds.mockReturnValue(of(ads([ad()], { window: 'last_90_days' as CampaignServiceMetaAds['window'] })));
    render();

    expect(q('meta-ad-set-ads-window-111')!.textContent).toContain('last_90_days');
  });

  it('shows the loading state until the read lands', () => {
    const pending = new Subject<CampaignServiceMetaAds>();
    listMetaAds.mockReturnValue(pending);
    render();

    expect(q('meta-ad-set-ads-loading-111')).not.toBeNull();
    pending.next(ads([ad()]));
    fixture.detectChanges();
    expect(q('meta-ad-set-ads-loading-111')).toBeNull();
    expect(q('meta-ad-row-999')).not.toBeNull();
  });

  it('states an ad set with no ads', () => {
    listMetaAds.mockReturnValue(of(ads([])));
    render();

    expect(q('meta-ad-set-ads-empty-111')!.textContent).toContain('Meta lists no ads for this ad set.');
  });

  it('notes a truncated listing and still lists an unlisted ad by its counters', () => {
    listMetaAds.mockReturnValue(of(ads([ad(), { id: '888', listed: false, impressions: 4, clicks: 0, cost_micros: 0, ctr: 0 }], { truncated: true })));
    render();

    expect(q('meta-ad-set-ads-truncated-111')!.textContent).toContain(META_ADS_TRUNCATED_NOTE);
    expect(q('meta-ad-unlisted-888')!.textContent).toContain(META_AD_UNLISTED_NOTE);
    expect(q('meta-ad-row-999')).not.toBeNull();
  });

  it('states a failed read as an alert, falls back to its own message, and retries', () => {
    listMetaAds.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    render();

    const error = q('meta-ad-set-ads-error-111')!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain(META_ADS_READ_FAILED_MESSAGE);

    listMetaAds.mockReturnValue(of(ads([ad()])));
    (q('meta-ad-set-ads-retry-111')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(listMetaAds).toHaveBeenCalledTimes(2);
    expect(q('meta-ad-set-ads-error-111')).toBeNull();
    expect(q('meta-ad-row-999')).not.toBeNull();
  });

  it('re-reads when the reload token is bumped, keeping the previous list on screen but locked meanwhile', () => {
    listMetaAds.mockReturnValue(of(ads([ad()])));
    render({ locked: false, adSetRecorded: true, eligibility: metaAdSetCampaignEligibility('active') });
    expect((q('meta-ad-toggle-999') as HTMLButtonElement).disabled).toBe(false);

    const reread = new Subject<CampaignServiceMetaAds>();
    listMetaAds.mockReturnValue(reread);
    fixture.componentRef.setInput('reloadToken', 1);
    fixture.detectChanges();

    expect(listMetaAds).toHaveBeenCalledTimes(2);
    expect(q('meta-ad-row-999')).not.toBeNull();
    expect(q('meta-ad-set-ads-loading-111')).toBeNull();
    // The rows on screen may predate the change being re-read: no action on them until it lands.
    expect((q('meta-ad-toggle-999') as HTMLButtonElement).disabled).toBe(true);

    reread.next(ads([ad({ id: '997' })]));
    fixture.detectChanges();
    expect(q('meta-ad-row-999')).toBeNull();
    expect(q('meta-ad-row-997')).not.toBeNull();
    expect((q('meta-ad-toggle-997') as HTMLButtonElement).disabled).toBe(false);
  });
});
