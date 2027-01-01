// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CampaignService } from '@services/campaign.service';
import { DEFAULT_META_AUDIENCE_TARGETING } from '@lfx-one/shared/constants';
import type { MetaAdSetDraft } from '@lfx-one/shared/interfaces';
import { emptyMetaDetailedTargetingPicks } from '@lfx-one/shared/utils';
import { beforeEach, describe, expect, it } from 'vitest';

import { MetaAdSetsEditorComponent } from './meta-ad-sets-editor.component';

// The rules are tested in campaign-meta-ad-sets-form.utils.spec.ts; this spec only checks that each control reaches the parent.
describe('MetaAdSetsEditorComponent', () => {
  let fixture: ComponentFixture<MetaAdSetsEditorComponent>;
  let adSets: MetaAdSetDraft[];

  const query = (testId: string) => fixture.debugElement.query(By.css(`[data-testid="${testId}"]`));
  const emit = (testId: string, event: string, value?: unknown): void => {
    query(testId).triggerEventHandler(event, value);
    fixture.componentRef.setInput('adSets', adSets);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    adSets = [];
    await TestBed.configureTestingModule({
      imports: [MetaAdSetsEditorComponent],
      providers: [{ provide: CampaignService, useValue: {} }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaAdSetsEditorComponent);
    fixture.componentRef.setInput('adSets', adSets);
    fixture.componentRef.setInput('budgetUsd', 50);
    fixture.componentRef.setInput('countries', ['US']);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('audienceOffer', {
      targetingEnabled: true,
      customAudiencesEnabled: true,
      detailedEnabled: { interest: true, behavior: false, locale: null, region: true },
      createCapabilityRead: 'ready',
      briefId: 'b-1',
    });
    fixture.componentRef.setInput('tabAudience', { targeting: { ...DEFAULT_META_AUDIENCE_TARGETING, ageMin: 30 }, picks: emptyMetaDetailedTargetingPicks() });
    fixture.componentInstance.adSetsChange.subscribe((next) => (adSets = next));
    fixture.detectChanges();
  });

  it('splits, edits, adds, removes and goes back to one ad set', () => {
    emit('meta-ad-sets-editor-toggle', 'checkedChange', true);
    emit('meta-ad-sets-editor-name-1', 'valueChange', 'Europe');
    emit('meta-ad-sets-editor-budget-1', 'valueChange', '10');
    emit('meta-ad-sets-editor-countries-1', 'valueChange', 'DE');
    expect(adSets).toEqual([
      { key: 1, name: 'Ad set 1', budget: '50', countries: 'US' },
      { key: 2, name: 'Europe', budget: '10', countries: 'DE' },
    ]);
    expect(query('meta-ad-sets-editor-remove-0')).toBeNull();
    emit('meta-ad-sets-editor-add', 'onClick');
    emit('meta-ad-sets-editor-remove-0', 'onClick');
    expect(adSets.map((adSet) => adSet.name)).toEqual(['Europe', 'Ad set 3']);

    fixture.componentRef.setInput('campaignBudget', true);
    fixture.componentRef.setInput('error', 'Ad set 2: Add a country.');
    fixture.detectChanges();
    expect(query('meta-ad-sets-editor-budget-0')).toBeNull();
    expect(query('meta-ad-sets-editor-error').nativeElement.textContent).toContain('Ad set 2');

    emit('meta-ad-sets-editor-toggle', 'checkedChange', false);
    expect(adSets).toEqual([]);
  });

  it("gives one ad set an audience of its own, from the tab's, and takes it back (#8034)", () => {
    emit('meta-ad-sets-editor-toggle', 'checkedChange', true);
    // `CampaignService` has no methods here, so a second read of the custom audiences would throw.
    emit('meta-ad-sets-editor-own-audience-1', 'checkedChange', true);
    expect(adSets.map((adSet) => adSet.audience?.targeting.ageMin)).toEqual([undefined, 30]);
    const picks = { ...emptyMetaDetailedTargetingPicks(), interests: [{ id: '6003', name: 'Linux' }] };
    emit('meta-ad-sets-editor-audience-1', 'targetingChange', { ...DEFAULT_META_AUDIENCE_TARGETING, ageMin: 40 });
    emit('meta-ad-sets-editor-detailed-1', 'picksChange', picks);
    expect(adSets[1].audience).toEqual({ targeting: { ...DEFAULT_META_AUDIENCE_TARGETING, ageMin: 40 }, picks });
    emit('meta-ad-sets-editor-own-audience-1', 'checkedChange', false);
    expect(adSets[1].audience).toBeUndefined();
  });
});
