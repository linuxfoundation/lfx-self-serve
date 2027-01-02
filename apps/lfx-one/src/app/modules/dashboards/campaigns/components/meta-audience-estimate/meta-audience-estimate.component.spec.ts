// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { MetaAudienceEstimate, MetaAudienceEstimateConfig } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaAudienceEstimateComponent } from './meta-audience-estimate.component';

/** Wiring only: the wording and what counts as the same audience are tested in campaign-meta-audience-estimate.utils.spec.ts. */
describe('MetaAudienceEstimateComponent', () => {
  let fixture: ComponentFixture<MetaAudienceEstimateComponent>;
  let estimateMetaAudience: ReturnType<typeof vi.fn<(slug: string, config: MetaAudienceEstimateConfig) => Observable<MetaAudienceEstimate>>>;

  const text = (testId: string): string | undefined => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent;
  const ask = (): void => {
    fixture.debugElement.query(By.css('[data-testid="meta-audience-estimate-button"]')).triggerEventHandler('onClick');
    fixture.detectChanges();
  };

  beforeEach(async () => {
    estimateMetaAudience = vi.fn(() => of<MetaAudienceEstimate>({ status: 'available', lower: 1000, upper: 2000, countries: ['US'] }));
    await TestBed.configureTestingModule({
      imports: [MetaAudienceEstimateComponent],
      providers: [{ provide: CampaignService, useValue: { estimateMetaAudience } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaAudienceEstimateComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('config', { geoTargets: ['US'] });
    fixture.detectChanges();
  });

  it('asks only when told to, shows the size, and marks it once the settings change', () => {
    expect(estimateMetaAudience).not.toHaveBeenCalled();
    ask();
    expect(estimateMetaAudience).toHaveBeenCalledWith('tlf', { geoTargets: ['US'] });
    expect(text('meta-audience-estimate-result')).toContain('1,000 to 2,000 people');
    expect(text('meta-audience-estimate-outdated')).toBeUndefined();
    fixture.componentRef.setInput('hold', 'Clear the chat app.');
    fixture.detectChanges();
    expect(text('meta-audience-estimate-outdated')).toContain('Estimate again');
    fixture.componentRef.setInput('hold', null);
    fixture.componentRef.setInput('config', { geoTargets: ['CA'] });
    fixture.detectChanges();
    expect(text('meta-audience-estimate-outdated')).toContain('Estimate again');
  });

  it("shows the server's own reason when it refuses", () => {
    estimateMetaAudience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'Pick another interest.' } })));
    ask();
    expect(text('meta-audience-estimate-error')).toContain('Pick another interest.');
    expect(text('meta-audience-estimate-result')).toBeUndefined();
  });
});
