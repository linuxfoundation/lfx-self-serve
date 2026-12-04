// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleBriefTargeting } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignBriefTargetingComponent } from './campaign-brief-targeting.component';

// The rules (what is kept, cut and named) are tested in campaign-brief-targeting.utils.spec.ts; this spec only checks
// that each part of the input reaches the template, and that an absent part shows no empty row.
describe('CampaignBriefTargetingComponent', () => {
  let fixture: ComponentFixture<CampaignBriefTargetingComponent>;

  const text = (testId: string): string | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null;

  function render(targeting: GoogleBriefTargeting): void {
    fixture.componentRef.setInput('targeting', targeting);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignBriefTargetingComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignBriefTargetingComponent);
  });

  it('shows the locations, the audience approach, segments and rationale, and the assets note', () => {
    render({
      locations: [{ code: 'ES', name: 'Spain' }],
      audience: { approach: 'both', segments: ['Customer list: past attendees'], rationale: 'Remarketing first.' },
      assetsNote: 'Images and a logo for Demand Gen.',
    });

    expect(text('planning-brief-targeting-locations')).toContain('Spain');
    expect(text('planning-brief-targeting-approach')?.trim()).toBe('Both: target lists and prospecting');
    expect(text('planning-brief-targeting-audience')).toContain('Customer list: past attendees');
    expect(text('planning-brief-targeting-audience')).toContain('Remarketing first.');
    expect(text('planning-brief-targeting-assets')).toContain('Images and a logo for Demand Gen.');
  });

  it('hides the rows the brief does not fill', () => {
    render({ locations: [{ code: 'US', name: 'United States' }], audience: { approach: null, segments: ['In-market: Cloud'], rationale: '' }, assetsNote: '' });

    expect(text('planning-brief-targeting-approach')).toBeNull();
    expect(text('planning-brief-targeting-assets')).toBeNull();
    expect(text('planning-brief-targeting-audience')).toContain('In-market: Cloud');
  });
});
