// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleAdsTrackingDraft } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleTrackingComponent } from './campaign-google-tracking.component';

// The rules are tested in campaign-google-tracking.utils.spec.ts; this spec only checks the wiring: an edit reaches the
// model, and inputs the rules refuse show why.
describe('CampaignGoogleTrackingComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleTrackingComponent>;
  let model: GoogleAdsTrackingDraft | undefined;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleTrackingComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleTrackingComponent);
    fixture.componentInstance.tracking.subscribe((value) => (model = value));
    fixture.detectChanges();
  });

  it('takes each input into the model and shows why a value is refused', () => {
    const onChange = (field: string, value: string): void => fixture.componentInstance['onChange'](field as 'finalUrlSuffix', value);
    onChange('finalUrlSuffix', 'ref=lfx');
    onChange('customParameters', 'src=kubecon');
    fixture.detectChanges();
    expect(model).toEqual({ trackingUrlTemplate: '', finalUrlSuffix: 'ref=lfx', customParameters: 'src=kubecon' });
    expect(fixture.nativeElement.querySelector('[data-testid="google-tracking-error"]')).toBeNull();

    onChange('finalUrlSuffix', 'utm_source=x');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="google-tracking-error"]')?.textContent).toContain('must not set utm_source');
  });
});
