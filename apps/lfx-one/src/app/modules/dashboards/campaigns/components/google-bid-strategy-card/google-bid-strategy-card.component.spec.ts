// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import {
  GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED,
  GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE,
} from '@lfx-one/shared/constants/campaign-google-bid-strategy.constants';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OptimizationWriteStateService } from '../optimization-tab/optimization-write-state.service';
import { GoogleBidStrategyCardComponent } from './google-bid-strategy-card.component';

// State only (no DOM): the wiring from the read to the form and from the form to the change request. The rules themselves
// are `campaign-google-bid-strategy.utils.spec.ts`'s.
@Component({ selector: 'lfx-google-bid-strategy-card-state', template: '' })
class StateOnlyGoogleBidStrategyCard extends GoogleBidStrategyCardComponent {
  public readonly exposedSummary = this.summary;
  public readonly exposedCanSave = this.canSave;
  public readonly exposedLoadError = this.loadError;
  public readonly exposedSaveError = this.saveError;
  public readonly exposedSaved = this.saved;
  public choose(strategy: string, target: string): void {
    this.form.controls.strategy.setValue(strategy);
    this.form.controls.target.setValue(target);
  }
  public submit(): void {
    this.save();
  }
}

const READ = {
  campaign_id: 'c-1',
  platform_campaign_id: '555',
  channel_type: 'SEARCH',
  google_type: 'MANUAL_CPC',
  strategy: 'manual-cpc',
  portfolio: false,
  allowed_strategies: ['manual-cpc', 'maximize-clicks', 'target-cpa'],
};

describe('GoogleBidStrategyCardComponent', () => {
  const getGoogleBidStrategy = vi.fn();
  const updateGoogleBidStrategy = vi.fn();

  function create(writeState = new OptimizationWriteStateService()): StateOnlyGoogleBidStrategyCard {
    TestBed.configureTestingModule({
      imports: [StateOnlyGoogleBidStrategyCard],
      providers: [
        { provide: CampaignService, useValue: { getGoogleBidStrategy, updateGoogleBidStrategy } },
        { provide: OptimizationWriteStateService, useValue: writeState },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyGoogleBidStrategyCard);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon Search');
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    getGoogleBidStrategy.mockReset();
    updateGoogleBidStrategy.mockReset();
  });

  it('reads the current strategy, then sends the chosen strategy with its target', () => {
    getGoogleBidStrategy.mockReturnValue(of(READ));
    updateGoogleBidStrategy.mockReturnValue(of({ ...READ, strategy: 'target-cpa', target_cpa: 25 }));
    const card = create();

    expect(getGoogleBidStrategy).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(card.exposedSummary()).toBe('Manual CPC');

    card.choose('target-cpa', '');
    expect(card.exposedCanSave(), 'Target CPA without a target').toBe(false);
    card.choose('target-cpa', '25');
    card.submit();

    expect(updateGoogleBidStrategy).toHaveBeenCalledWith('tlf', 'c-1', { briefId: 'b-1', strategy: 'target-cpa', targetCpa: 25 });
    expect(card.exposedSummary()).toBe('Target CPA: 25');
  });

  it('says an unconfirmed change may have been applied, reads the bidding again and does not report it saved', () => {
    getGoogleBidStrategy.mockReturnValue(of(READ));
    updateGoogleBidStrategy.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 503, error: { code: GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE, message: 'unconfirmed' } }))
    );
    const card = create();

    card.choose('maximize-clicks', '');
    card.submit();

    expect(card.exposedSaveError()).toBe(GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED);
    expect(card.exposedSaved()).toBe(false);
    expect(getGoogleBidStrategy).toHaveBeenCalledTimes(2);
  });

  it('reopened while an earlier change is in flight: blocks Save and reads the bidding once that change settles', () => {
    getGoogleBidStrategy.mockReturnValue(of(READ));
    const writeState = new OptimizationWriteStateService();
    writeState.googleBidStrategyPending.set({ 'c-1': true });
    const card = create(writeState);

    card.choose('maximize-clicks', '');
    card.submit();
    expect(card.exposedCanSave()).toBe(false);
    expect(updateGoogleBidStrategy).not.toHaveBeenCalled();
    expect(getGoogleBidStrategy, 'no read before the change settles').not.toHaveBeenCalled();

    writeState.googleBidStrategyPending.set({ 'c-1': false });
    TestBed.tick();

    expect(getGoogleBidStrategy).toHaveBeenCalledTimes(1);
    expect(card.exposedSummary()).toBe('Manual CPC');
  });

  it("shows the BFF's message when the read fails", () => {
    getGoogleBidStrategy.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { message: 'Campaign not found on Google Ads' } })));
    const card = create();

    expect(card.exposedLoadError()).toBe('Campaign not found on Google Ads');
  });
});
