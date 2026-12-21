// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { CampaignServiceRedditCampaignTargetingRead } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { RedditTargetingUpdateFormComponent } from './reddit-targeting-update-form.component';

// Wiring only: what a read opens on, what a change sends and every refusal are table-tested in
// campaign-reddit-targeting-update.utils.spec.ts, and the error classification in its own spec.
const READ: CampaignServiceRedditCampaignTargetingRead = {
  campaign_id: 'c-1',
  platform_campaign_id: 't2_abc',
  version: 4,
  etag: '"4"',
  editable: true,
  reddit_targeting: {
    communities: ['kubernetes'],
    interests: ['technology_v3'],
    geolocations: ['US'],
    excluded_geolocations: [],
    geolocations_differ: true,
    excluded_geolocations_differ: false,
    communities_editable: false,
    interests_editable: true,
    geolocations_editable: true,
    excluded_geolocations_editable: true,
    not_editable_reasons: { communities: 'the community ad group targets none' },
  },
};

describe('RedditTargetingUpdateFormComponent', () => {
  let fixture: ComponentFixture<RedditTargetingUpdateFormComponent>;
  let getRedditCampaignTargeting: Mock;

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement => {
    const host = q(testId)!;
    return (host.tagName === 'BUTTON' ? host : host.querySelector('button')) as HTMLButtonElement;
  };
  const click = (testId: string): void => {
    button(testId).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getRedditCampaignTargeting = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [RedditTargetingUpdateFormComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { getRedditCampaignTargeting, searchRedditTargeting: vi.fn() } }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditTargetingUpdateFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
  });

  it('opens on the live read, locks a non-editable member, emits only the changed member after confirming, and reads again once saved', () => {
    const submitted = vi.fn();
    fixture.componentInstance.submitTargeting.subscribe(submitted);
    fixture.detectChanges();

    expect(getRedditCampaignTargeting).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('reddit-targeting-lists-subreddits-locked')!.textContent).toContain('the community ad group targets none');
    expect(q('reddit-targeting-lists-subreddits-remove-kubernetes')).toBeNull();
    expect(q('reddit-targeting-update-geolocations-differ-c-1')).not.toBeNull();

    click('reddit-targeting-lists-interests-remove-technology_v3');
    click('reddit-targeting-update-save-c-1');
    expect(q('reddit-targeting-update-confirm-c-1')!.textContent).toContain('widen or narrow');
    expect(submitted).not.toHaveBeenCalled();
    click('reddit-targeting-update-confirm-submit-c-1');

    expect(submitted).toHaveBeenCalledWith({ redditTargeting: { interests: [] }, etag: '"4"' });
    fixture.componentRef.setInput('savedCount', 1);
    fixture.detectChanges();
    expect(getRedditCampaignTargeting).toHaveBeenCalledTimes(2);
  });

  it("shows campaign-service's 409 on the read as not editable, with no editor", () => {
    getRedditCampaignTargeting.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'the campaign was adopted', code: 'CONFLICT' } }))
    );
    fixture.detectChanges();

    expect(q('reddit-targeting-update-read-not-editable-c-1')!.textContent).toContain('the campaign was adopted');
    expect(q('reddit-targeting-update-save-c-1')).toBeNull();
  });

  it("goes inert while the parent's write is in flight, holds Save with the parent's reason, and shows the parent's outcome", () => {
    fixture.componentRef.setInput('pending', true);
    fixture.componentRef.setInput('outcome', { state: 'unconfirmed', message: 'Verify the targeting in Reddit Ads Manager.' });
    fixture.detectChanges();
    expect(q('reddit-targeting-update-editors-c-1')!.hasAttribute('inert')).toBe(true);
    expect(q('reddit-targeting-update-outcome-c-1')!.textContent).toContain('Reddit Ads Manager');

    fixture.componentRef.setInput('pending', false);
    fixture.componentRef.setInput('blockedReason', 'Another change to this campaign is still in progress.');
    fixture.detectChanges();
    expect(q('reddit-targeting-update-editors-c-1')!.hasAttribute('inert')).toBe(false);
    expect(button('reddit-targeting-update-save-c-1').disabled).toBe(true);
    expect(q('reddit-targeting-update-held-c-1')!.textContent).toContain('still in progress');
  });
});
