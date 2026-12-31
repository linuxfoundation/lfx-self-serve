// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MetaCustomConversionPickerComponent } from './meta-custom-conversion-picker.component';

// The rules (labels, the held unlisted id, why nothing is offered) are tested in campaign-meta-custom-conversions.utils.spec.ts;
// this spec only checks the wiring: the read reaches the select, and a pick or None reaches the model.
describe('MetaCustomConversionPickerComponent', () => {
  it("reads the project's custom conversions and sets the model to the picked one, or to none", async () => {
    const getMetaCustomConversions = vi.fn(() => of({ accountId: 'act_1', customConversions: [{ id: '11', name: 'Registration' }] }));
    await TestBed.configureTestingModule({
      imports: [MetaCustomConversionPickerComponent],
      providers: [{ provide: CampaignService, useValue: { getMetaCustomConversions } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(MetaCustomConversionPickerComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('customConversionId', '');
    fixture.detectChanges();

    expect(getMetaCustomConversions).toHaveBeenCalledWith('tlf');
    const select = fixture.debugElement.query(By.css('[data-testid="meta-custom-conversion-picker-select"]'));
    select.triggerEventHandler('valueChange', '11');
    expect(fixture.componentInstance.customConversionId()).toBe('11');
    select.triggerEventHandler('valueChange', '');
    expect(fixture.componentInstance.customConversionId()).toBe('');
  });
});
