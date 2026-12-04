// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleGeoTargetTypeComponent } from './campaign-google-geo-target-type.component';

// The accepted values and what each sends are tested in `campaign-google-geo-target-type.utils.spec.ts`; this tests the wiring.
describe('CampaignGoogleGeoTargetTypeComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleGeoTargetTypeComponent>;

  const radio = (value: string): HTMLInputElement => fixture.nativeElement.querySelector(`input[type="radio"][value="${value}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleGeoTargetTypeComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleGeoTargetTypeComponent);
    fixture.componentRef.setInput('value', 'presence');
    fixture.detectChanges();
  });

  it('shows the held mode checked and reports the one the operator picks', () => {
    expect(radio('presence').checked).toBe(true);

    radio('presence-or-interest').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.value()).toBe('presence-or-interest');
    expect(radio('presence-or-interest').checked).toBe(true);
  });
});
