// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleAdsFrequencyCap } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleFrequencyCapComponent } from './campaign-google-frequency-cap.component';

// The rules (the bounds, the units, the channel) are tested in campaign-google-frequency-cap.utils.spec.ts; this spec
// only checks the wiring: each control's edit reaches the model, and a cap the rules refuse shows why.
describe('CampaignGoogleFrequencyCapComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleFrequencyCapComponent>;
  let model: GoogleAdsFrequencyCap | null;

  const el = <T extends HTMLElement>(testId: string): T => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
  // The toggle and unit select are uikit wrappers, so their handlers are called directly; the impressions box is a raw
  // input (a §14.1 exception), so it is typed into.
  const call = (name: string, ...args: unknown[]): void => {
    (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleFrequencyCapComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleFrequencyCapComponent);
    fixture.componentInstance.cap.subscribe((value) => (model = value));
    fixture.detectChanges();
  });

  it('turns the cap on at 3 per day, takes a typed number and a unit, says why 0 is refused, and turns it off', () => {
    call('onToggle', true);
    expect(model).toEqual({ impressions: 3, timeUnit: 'day' });

    const box = el<HTMLInputElement>('google-frequency-cap-impressions');
    box.value = '12';
    box.dispatchEvent(new Event('input'));
    call('onUnitChange', 'week');
    expect(model).toEqual({ impressions: 12, timeUnit: 'week' });

    box.value = '';
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el('google-frequency-cap-error')?.textContent).toContain('from 1 to 1,000');

    call('onToggle', false);
    expect(model).toBeNull();
  });
});
