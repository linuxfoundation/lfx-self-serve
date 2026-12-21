// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleAdsContentLabel } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleContentSuitabilityComponent } from './campaign-google-content-suitability.component';

// The rules (the labels, the channels) are tested in campaign-google-content-suitability.utils.spec.ts; this spec only
// checks the wiring: one box per label, and each tick reaches the model in the boxes' order.
describe('CampaignGoogleContentSuitabilityComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleContentSuitabilityComponent>;
  let model: GoogleAdsContentLabel[] = [];

  // The boxes are uikit wrappers, so the handler is called directly.
  const toggle = (value: GoogleAdsContentLabel, on: boolean): void => {
    (fixture.componentInstance as unknown as { onToggle: (v: GoogleAdsContentLabel, o: boolean) => void }).onToggle(value, on);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleContentSuitabilityComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleContentSuitabilityComponent);
    fixture.componentInstance.labels.subscribe((value) => (model = value));
    fixture.detectChanges();
  });

  it('shows one box per label and keeps the picked labels in the boxes order', () => {
    expect(fixture.nativeElement.querySelector('[data-testid="google-content-suitability-TRAGEDY"]')).not.toBeNull();
    toggle('PROFANITY', true);
    toggle('SEXUALLY_SUGGESTIVE', true);
    expect(model).toEqual(['SEXUALLY_SUGGESTIVE', 'PROFANITY']);
    toggle('PROFANITY', false);
    expect(model).toEqual(['SEXUALLY_SUGGESTIVE']);
  });
});
