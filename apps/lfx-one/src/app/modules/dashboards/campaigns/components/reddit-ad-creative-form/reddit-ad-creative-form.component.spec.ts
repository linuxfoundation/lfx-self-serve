// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { REDDIT_AD_CREATIVE_FIELD_MESSAGES, REDDIT_AD_CREATIVE_POST_NOTE } from '@lfx-one/shared/constants';
import type { RedditAdCreativeChange } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditAdCreativeFormComponent } from './reddit-ad-creative-form.component';

// Wiring only: every field rule and the payload are table-tested in campaign-reddit-ad-creative.utils.spec.ts.
describe('RedditAdCreativeFormComponent', () => {
  let fixture: ComponentFixture<RedditAdCreativeFormComponent>;
  const listCreativeAssets = vi.fn();

  const el = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
  const submit = (): void => {
    (el('reddit-ad-creative-submit')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    listCreativeAssets
      .mockReset()
      .mockReturnValue(
        of({ assets: [{ id: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11', mimeType: 'image/png', width: 1080, height: 1080 }], videos: [], documents: [] })
      );
    await TestBed.configureTestingModule({
      imports: [RedditAdCreativeFormComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { listCreativeAssets } }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditAdCreativeFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('adId', 'a_1');
    fixture.componentRef.setInput('adName', 'Ad one');
    fixture.detectChanges();
  });

  it('says the new post has comments off and no display URL, shows field errors and emits nothing until the form is valid', () => {
    const emitted: RedditAdCreativeChange[] = [];
    fixture.componentInstance.submitted.subscribe((change) => emitted.push(change));
    expect(el('reddit-ad-creative-post-note')?.textContent).toContain(REDDIT_AD_CREATIVE_POST_NOTE);

    submit();
    expect(emitted).toEqual([]);
    expect(el('reddit-ad-creative-error-headline')?.textContent).toContain(REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineRequired);
    expect(el('reddit-ad-creative-error-imageUrl')?.textContent).toContain(REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlRequired);
    expect(el('reddit-ad-creative-error-summary')?.getAttribute('role')).toBe('alert');
    expect(el('reddit-ad-creative-error-summary')?.textContent).toContain(REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlRequired);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-test="reddit-ad-creative-image-url"]')?.getAttribute('aria-describedby')).toBe(
      'reddit-ad-creative-image-url-error-a_1'
    );

    fixture.componentInstance['form'].patchValue({ headline: ' Register now ', imageUrl: 'https://events.example.org/b.png' });
    submit();
    expect(emitted).toEqual([{ headline: 'Register now', callToAction: 'Learn More', imageUrl: 'https://events.example.org/b.png' }]);
  });

  it('offers stored images only when the deployment allows them, reads them only when that source is chosen, and sends the one picked', () => {
    const emitted: RedditAdCreativeChange[] = [];
    fixture.componentInstance.submitted.subscribe((change) => emitted.push(change));
    expect(fixture.componentInstance['imageSourceOptions']().map((option) => option.value)).toEqual(['url']);

    fixture.componentRef.setInput('assetsEnabled', true);
    fixture.detectChanges();
    expect(fixture.componentInstance['imageSourceOptions']().map((option) => option.value)).toEqual(['url', 'asset']);
    expect(listCreativeAssets).not.toHaveBeenCalled();

    fixture.componentInstance['form'].patchValue({ headline: 'Hi', imageSource: 'asset' });
    fixture.detectChanges();
    expect(listCreativeAssets).toHaveBeenCalledWith('tlf', 'b-1');
    expect(fixture.componentInstance['assetOptions']()).toEqual([{ value: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11', label: 'PNG 1080×1080 (0b7f6a7e)' }]);

    fixture.componentInstance['form'].patchValue({ imageAssetId: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' });
    submit();
    expect(emitted).toEqual([{ headline: 'Hi', callToAction: 'Learn More', imageAssetId: '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11' }]);
  });
});
