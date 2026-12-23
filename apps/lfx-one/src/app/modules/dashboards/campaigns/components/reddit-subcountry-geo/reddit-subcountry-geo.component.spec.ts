// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CampaignService } from '@services/campaign.service';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditSubCountryGeoComponent } from './reddit-subcountry-geo.component';

// The rules (id shapes, excluded countries, the cap, labels) are tested in `campaign-reddit-subcountry-geo.utils.spec.ts`; this tests the wiring.
describe('RedditSubCountryGeoComponent', () => {
  let fixture: ComponentFixture<RedditSubCountryGeoComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the template reaches it.
  const add = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    // The search box is only rendered: its service is never called here.
    await TestBed.configureTestingModule({
      imports: [RedditSubCountryGeoComponent],
      providers: [{ provide: CampaignService, useValue: {} }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditSubCountryGeoComponent);
    fixture.componentRef.setInput('locations', []);
    fixture.componentRef.setInput('excludedGeoTargets', ['CA']);
    fixture.detectChanges();
  });

  it('adds a typed id as a labelled chip, refuses one inside an excluded country, and removes one', () => {
    add(' us-ca ');
    expect(fixture.componentInstance.locations()).toEqual(['US-CA']);
    expect(query('reddit-subcountry-geo-US-CA')?.textContent).toContain('US-CA (region)');

    add('CA:6167865');
    expect(query('reddit-subcountry-geo-add-error')?.textContent).toContain('CA is excluded');
    expect(fixture.componentInstance.locations()).toEqual(['US-CA']);

    query('reddit-subcountry-geo-remove-US-CA')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.locations()).toEqual([]);
    expect(query('reddit-subcountry-geo-add-error')).toBeNull();
  });

  it('with the lookup on, searches in the picked geo target country and adds a picked location under its name', () => {
    fixture.componentRef.setInput('lookupEnabled', true);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('geoTargets', ['US', 'GB']);
    fixture.detectChanges();
    expect(query('reddit-subcountry-geo-add')).toBeNull();
    expect(query('reddit-subcountry-geo-search')).not.toBeNull();

    query('reddit-subcountry-geo-country-GB')?.click();
    fixture.detectChanges();
    expect(query('reddit-subcountry-geo-country-GB')?.getAttribute('aria-pressed')).toBe('true');

    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onPick']({
      id: 'US-VA',
      label: 'Virginia · region',
      entry: 'US-VA',
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.locations()).toEqual(['US-VA']);
    expect(query('reddit-subcountry-geo-US-VA')?.textContent).toContain('Virginia · region (US-VA)');
  });
});
