// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { MetaCustomConversionsResult, MetaPublisherBlockListsResult } from '@lfx-one/shared/interfaces';
import { emptyMetaCreateControlsDraft } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaCreateControlsComponent } from './meta-create-controls.component';

const LISTS: MetaPublisherBlockListsResult = { accountId: 'act_1', blockLists: [{ id: '7', name: 'Gambling' }], blockListCount: 1 };

// The rules (what is sent, what holds Create, the block list labels) are tested in
// campaign-meta-create-controls.utils.spec.ts; this spec only checks the wiring: each input reaches the model, and the
// block lists are read only while brand safety shows.
describe('MetaCreateControlsComponent', () => {
  let fixture: ComponentFixture<MetaCreateControlsComponent>;
  let getMetaPublisherBlockLists: ReturnType<typeof vi.fn<(slug: string) => Observable<MetaPublisherBlockListsResult>>>;
  let getMetaCustomConversions: ReturnType<typeof vi.fn<(slug: string) => Observable<MetaCustomConversionsResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  function render(shown: {
    spendCap: boolean;
    brandSafety: boolean;
    advantageCreative: boolean;
    advantagePlacements: boolean;
    campaignBudget: boolean;
    advantagePlus: boolean;
    specialAdCategories: boolean;
    valueBidding: boolean;
    customConversionId: boolean;
    dynamicCreative: boolean;
    boostPost: boolean;
    boostInstagramMedia: boolean;
    messageApp: boolean;
    callPhoneNumber: boolean;
    partnerPageId: boolean;
    partnerInstagramUserId: boolean;
    costCap: boolean;
    morePlacements: boolean;
    storyImageUrl: boolean;
    storyImageAssetId: boolean;
    adSets: boolean;
  }): void {
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('shown', shown);
    fixture.componentRef.setInput('controls', emptyMetaCreateControlsDraft());
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getMetaCustomConversions = vi.fn(() => of({ accountId: 'act_1', customConversions: [{ id: '11', name: 'Registration' }] }));
    getMetaPublisherBlockLists = vi.fn(() => of(LISTS));
    await TestBed.configureTestingModule({
      imports: [MetaCreateControlsComponent],
      providers: [{ provide: CampaignService, useValue: { getMetaPublisherBlockLists, getMetaCustomConversions } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaCreateControlsComponent);
  });

  it('puts the spend cap, a level, a block list and Advantage+ on the model', () => {
    render({
      spendCap: true,
      brandSafety: true,
      advantageCreative: true,
      advantagePlacements: true,
      campaignBudget: true,
      advantagePlus: true,
      specialAdCategories: true,
      valueBidding: true,
      customConversionId: true,
      dynamicCreative: true,
      boostPost: true,
      boostInstagramMedia: true,
      messageApp: true,
      callPhoneNumber: true,
      partnerPageId: true,
      partnerInstagramUserId: true,
      costCap: true,
      morePlacements: true,
      storyImageUrl: true,
      storyImageAssetId: true,
      adSets: true,
    });

    expect(getMetaPublisherBlockLists).toHaveBeenCalledWith('tlf');
    emit('meta-create-controls-spend-cap', 'valueChange', '500');
    emit('meta-create-controls-level-FEED', 'valueChange', 'STRICT');
    emit('meta-create-controls-block-lists', 'valuesChange', ['7']);
    emit('meta-create-controls-advantage-toggle', 'checkedChange', true);
    emit('meta-create-controls-advantage-placements-toggle', 'checkedChange', true);
    emit('meta-create-controls-campaign-budget-toggle', 'checkedChange', true);
    emit('meta-create-controls-advantage-plus-toggle', 'checkedChange', true);
    emit('meta-create-controls-special-ad-categories-select', 'valuesChange', ['HOUSING']);
    emit('meta-create-controls-value-bidding-toggle', 'checkedChange', true);
    fixture.detectChanges();
    emit('meta-create-controls-min-roas', 'valueChange', '2');
    emit('meta-create-controls-custom-conversion', 'customConversionIdChange', '11');
    emit('meta-create-controls-dynamic-creative-toggle', 'checkedChange', true);
    emit('meta-create-controls-boost-post', 'valueChange', '11_22');
    emit('meta-create-controls-boost-instagram', 'valueChange', '33');
    emit('meta-create-controls-message-app', 'valueChange', 'messenger');
    // The select itself lists its options: a closed one renders none.
    const chatApps = (): number => fixture.debugElement.query(By.css('[data-testid="meta-create-controls-message-app"]')).componentInstance.options().length;
    expect(chatApps()).toBe(2); // No chat and Messenger: the tab shows no Instagram account field.
    fixture.componentRef.setInput('instagramAccountShown', true);
    fixture.detectChanges();
    expect(chatApps()).toBe(3);
    emit('meta-create-controls-call-phone-number', 'valueChange', '+14155550100');
    emit('meta-create-controls-partner-page', 'valueChange', '111');
    emit('meta-create-controls-partner-instagram', 'valueChange', '222');
    emit('meta-create-controls-cost-cap', 'valueChange', '25');
    emit('meta-create-controls-more-placements-select', 'valuesChange', ['threadsFeed']);
    emit('meta-create-controls-story-image', 'valueChange', 'https://example.com/story.png');
    expect(query('meta-create-controls-story-image-asset')).toBeNull();
    fixture.componentRef.setInput('storedImages', { status: 'ready', assets: [] });
    fixture.detectChanges();
    emit('meta-create-controls-story-image-asset', 'valueChange', '33333333-3333-4333-8333-333333333333');
    expect(fixture.componentInstance.controls()).toEqual({
      spendCap: '500',
      contentFilterLevels: { FEED: 'STRICT' },
      excludedPublisherListIds: ['7'],
      advantageCreative: true,
      advantagePlacements: true,
      campaignBudget: true,
      advantagePlus: true,
      specialAdCategories: ['HOUSING'],
      valueBidding: true,
      minRoas: '2',
      customConversionId: '11',
      dynamicCreative: true,
      boostPost: '11_22',
      boostInstagramMedia: '33',
      messageApp: 'messenger',
      callPhoneNumber: '+14155550100',
      partnerPageId: '111',
      partnerInstagramUserId: '222',
      costCap: '25',
      morePlacements: ['threadsFeed'],
      storyImageUrl: 'https://example.com/story.png',
      storyImageAssetId: '33333333-3333-4333-8333-333333333333',
      adSets: [],
    });
    emit('meta-create-controls-level-FEED', 'valueChange', '');
    expect(fixture.componentInstance.controls().contentFilterLevels).toEqual({});
  });

  it('reads no block lists and shows only the spend cap while brand safety is hidden', () => {
    render({
      spendCap: true,
      brandSafety: false,
      advantageCreative: false,
      advantagePlacements: false,
      campaignBudget: false,
      advantagePlus: false,
      specialAdCategories: false,
      valueBidding: false,
      customConversionId: false,
      dynamicCreative: false,
      boostPost: false,
      boostInstagramMedia: false,
      messageApp: false,
      callPhoneNumber: false,
      partnerPageId: false,
      partnerInstagramUserId: false,
      costCap: false,
      morePlacements: false,
      storyImageUrl: false,
      storyImageAssetId: false,
      adSets: false,
    });

    expect(getMetaPublisherBlockLists).not.toHaveBeenCalled();
    expect(query('meta-create-controls-spend-cap')).not.toBeNull();
    expect(query('meta-create-controls-brand-safety')).toBeNull();
    expect(query('meta-create-controls-advantage')).toBeNull();
    expect(query('meta-create-controls-advantage-placements')).toBeNull();
    expect(query('meta-create-controls-campaign-budget')).toBeNull();
    expect(query('meta-create-controls-advantage-plus')).toBeNull();
    expect(query('meta-create-controls-special-ad-categories')).toBeNull();
    expect(query('meta-create-controls-value-bidding')).toBeNull();
    expect(query('meta-create-controls-custom-conversion')).toBeNull();
    expect(query('meta-create-controls-dynamic-creative')).toBeNull();
    expect(query('meta-create-controls-boost-post')).toBeNull();
    expect(query('meta-create-controls-boost-instagram')).toBeNull();
    expect(query('meta-create-controls-message-app')).toBeNull();
    expect(query('meta-create-controls-call-phone-number')).toBeNull();
    expect(query('meta-create-controls-partner')).toBeNull();
    expect(query('meta-create-controls-cost-cap')).toBeNull();
    expect(query('meta-create-controls-more-placements')).toBeNull();
    expect(query('meta-create-controls-story-image')).toBeNull();
  });
});
