// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { CampaignServiceRedditCampaignTargetingRead } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { MessageService } from 'primeng/api';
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
  let updateRedditCampaignTargeting: Mock;

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = (testId: string): void => {
    const host = q(testId)!;
    ((host.tagName === 'BUTTON' ? host : host.querySelector('button')) as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getRedditCampaignTargeting = vi.fn(() => of(READ));
    updateRedditCampaignTargeting = vi.fn(() => of({ campaignId: 'c-1', etag: '"5"', serviceStatus: 'active' }));
    await TestBed.configureTestingModule({
      imports: [RedditTargetingUpdateFormComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CampaignService, useValue: { getRedditCampaignTargeting, updateRedditCampaignTargeting, searchRedditTargeting: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditTargetingUpdateFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
  });

  it('opens on the live read, locks a non-editable member, and sends only the changed member after confirming', () => {
    const saved = vi.fn();
    const pendingChange = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.pendingChange.subscribe(pendingChange);
    fixture.detectChanges();

    expect(getRedditCampaignTargeting).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('reddit-targeting-lists-subreddits-locked')!.textContent).toContain('the community ad group targets none');
    expect(q('reddit-targeting-lists-subreddits-remove-kubernetes')).toBeNull();
    expect(q('reddit-targeting-update-geolocations-differ-c-1')).not.toBeNull();

    click('reddit-targeting-lists-interests-remove-technology_v3');
    click('reddit-targeting-update-save-c-1');
    expect(q('reddit-targeting-update-confirm-c-1')!.textContent).toContain('widen or narrow');
    expect(updateRedditCampaignTargeting).not.toHaveBeenCalled();
    click('reddit-targeting-update-confirm-submit-c-1');

    expect(updateRedditCampaignTargeting).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      redditTargeting: { interests: [] },
      etag: '"4"',
    });
    expect(saved).toHaveBeenCalledWith('"5"');
    expect(pendingChange.mock.calls).toEqual([[true], [false]]);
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

  it('says to verify in Reddit Ads Manager when the change is not confirmed', () => {
    updateRedditCampaignTargeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0, error: null })));
    fixture.detectChanges();
    click('reddit-targeting-lists-interests-remove-technology_v3');
    click('reddit-targeting-update-save-c-1');
    click('reddit-targeting-update-confirm-submit-c-1');

    expect(q('reddit-targeting-update-outcome-c-1')!.textContent).toContain('Reddit Ads Manager');
  });
});
