// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { CampaignServiceGoogleCampaignNegatives } from '@lfx-one/shared/interfaces/campaign-google-negatives.interface';
import { CampaignService } from '@services/campaign.service';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GoogleNegativesPanelComponent } from './google-negatives-panel.component';

// State only (no DOM): the wiring from a confirmed Remove / Detach / Attach to the request, and from its answer to a fresh read.
// The rules themselves are `campaign-google-negatives.utils.spec.ts`'s.
@Component({ selector: 'lfx-google-negatives-panel-state', template: '', providers: [ConfirmationService] })
class StateOnlyGoogleNegativesPanel extends GoogleNegativesPanelComponent {
  public readonly exposedOutcome = this.outcome;
  public readonly exposedNegatives = this.negatives;
  public readonly exposedToAttach = this.toAttach;
  public attach(): void {
    this.confirmAttach();
  }
  public remove(): void {
    this.confirmRemove(this.negatives()!.negative_keywords[0]);
  }
  public detach(): void {
    this.confirmDetach(this.negatives()!.shared_negative_lists[0]);
  }
}

describe('GoogleNegativesPanelComponent', () => {
  const read: CampaignServiceGoogleCampaignNegatives = {
    campaign_id: 'c-1',
    platform_campaign_id: '777',
    negative_keywords: [{ criterion_id: '11', text: 'free', match_type: 'Phrase' }],
    shared_negative_lists: [{ resource_name: 'customers/123/sharedSets/55', id: '55', name: 'Brand' }],
  };
  const negativeKeywordsService = { pendingWrites: signal({}), reservations: signal({}), reserve: vi.fn(), release: vi.fn() };
  const campaignService = {
    getGoogleNegatives: vi.fn(),
    removeGoogleNegativeKeywords: vi.fn(),
    changeGoogleSharedNegativeLists: vi.fn(),
  };

  function create(): StateOnlyGoogleNegativesPanel {
    TestBed.configureTestingModule({
      imports: [StateOnlyGoogleNegativesPanel],
      providers: [
        { provide: CampaignService, useValue: campaignService },
        { provide: CampaignKeywordTargetingService, useValue: { pendingWrites: signal({}) } },
        { provide: CampaignNegativeKeywordsService, useValue: negativeKeywordsService },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyGoogleNegativesPanel);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon Search');
    // Accept the confirmation at once.
    const confirmation = fixture.debugElement.injector.get(ConfirmationService);
    vi.spyOn(confirmation, 'confirm').mockImplementation((c) => {
      c.accept?.();
      return confirmation;
    });
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    vi.resetAllMocks();
    campaignService.getGoogleNegatives.mockReturnValue(of(read));
    negativeKeywordsService.reserve.mockReturnValue(true);
  });

  it('removes the confirmed negative keyword by criterion id under a reservation, then reads the negatives again', () => {
    campaignService.removeGoogleNegativeKeywords.mockReturnValue(
      of({ campaign_id: 'c-1', results: [{ criterion_id: '11', outcome: 'APPLIED' }], removed_count: 1 })
    );
    const panel = create();

    panel.remove();

    expect(campaignService.removeGoogleNegativeKeywords).toHaveBeenCalledWith('tlf', 'c-1', { briefId: 'b-1', criterionIds: ['11'] });
    expect(negativeKeywordsService.reserve).toHaveBeenCalledWith('tlf', 'c-1');
    expect(negativeKeywordsService.release).toHaveBeenCalledWith('tlf', 'c-1');
    expect(campaignService.getGoogleNegatives).toHaveBeenCalledTimes(2);
    expect(panel.exposedOutcome()).toBe('1 negative keyword done.');
  });

  it('detaches the confirmed list by resource name', () => {
    campaignService.changeGoogleSharedNegativeLists.mockReturnValue(
      of({ campaign_id: 'c-1', results: [{ resource_name: 'customers/123/sharedSets/55', action: 'detach', outcome: 'APPLIED' }], applied_count: 1 })
    );
    const panel = create();

    panel.detach();

    expect(campaignService.changeGoogleSharedNegativeLists).toHaveBeenCalledWith('tlf', 'c-1', {
      briefId: 'b-1',
      attach: [],
      detach: ['customers/123/sharedSets/55'],
    });
  });

  it('attaches the picked lists, keeps them after a refusal, and clears only what was sent once all are done', () => {
    const listA = 'customers/123/sharedSets/61';
    const listB = 'customers/123/sharedSets/62';
    campaignService.changeGoogleSharedNegativeLists.mockReturnValueOnce(
      of({ campaign_id: 'c-1', results: [{ resource_name: listA, action: 'attach', outcome: 'FAILED' }], applied_count: 0 })
    );
    const panel = create();
    panel.exposedToAttach.set([listA]);

    panel.attach();

    expect(campaignService.changeGoogleSharedNegativeLists).toHaveBeenCalledWith('tlf', 'c-1', { briefId: 'b-1', attach: [listA], detach: [] });
    expect(panel.exposedToAttach()).toEqual([listA]);

    const answer = new Subject<{ campaign_id: string; results: { resource_name: string; action: string; outcome: string }[]; applied_count: number }>();
    campaignService.changeGoogleSharedNegativeLists.mockReturnValueOnce(answer);
    panel.attach();
    // Picked while the request runs: never sent, so it stays picked.
    panel.exposedToAttach.set([listA, listB]);
    answer.next({ campaign_id: 'c-1', results: [{ resource_name: listA, action: 'attach', outcome: 'APPLIED' }], applied_count: 1 });

    expect(panel.exposedToAttach()).toEqual([listB]);
  });
});
