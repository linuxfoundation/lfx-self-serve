// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { MetaCarouselCardDraft } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';
import { MetaCarouselEditorComponent } from './meta-carousel-editor.component';

/** Wiring only: the card rules are `campaign-meta-carousel.utils.ts`'s, tested there. */
describe('MetaCarouselEditorComponent', () => {
  const card = (key: string): MetaCarouselCardDraft => ({
    key,
    imageAssetId: '',
    imageAssetBriefId: '',
    imageUrl: '',
    headline: '',
    description: '',
    linkUrl: '',
    videoAssetId: '',
    videoAssetBriefId: '',
  });
  let f: ComponentFixture<MetaCarouselEditorComponent>;
  const c = (): Record<string, any> => f.componentInstance as unknown as Record<string, any>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MetaCarouselEditorComponent] }).compileComponents();
    f = TestBed.createComponent(MetaCarouselEditorComponent);
    f.componentRef.setInput('cards', [card('card-1'), card('card-2')]);
    f.componentRef.setInput('message', '');
    f.componentRef.setInput('briefId', 'b-1');
  });

  it('keeps 2 to 10 cards, moves them, and records the brief an image is picked for', () => {
    c()['remove']('card-1');
    expect(f.componentInstance.cards()).toHaveLength(2);
    for (let i = 0; i < 9; i++) c()['add']();
    expect(f.componentInstance.cards()).toHaveLength(10);
    c()['move']('card-2', -1);
    expect(f.componentInstance.cards()[0].key).toBe('card-2');

    c()['onImagePick']('card-1', 'img-1');
    expect(f.componentInstance.cards()[1]).toMatchObject({ imageAssetId: 'img-1', imageAssetBriefId: 'b-1' });
    c()['onImagePick']('card-1', '');
    expect(f.componentInstance.cards()[1]).toMatchObject({ imageAssetId: '', imageAssetBriefId: '' });
  });

  it('renders one message and a card per draft, with the stored image picker and URL only while offered', () => {
    f.detectChanges();
    const all = (testId: string): number => f.nativeElement.querySelectorAll(`[data-testid^="${testId}"]`).length;
    expect(all('meta-carousel-editor-message')).toBe(1);
    expect(all('meta-carousel-editor-headline-')).toBe(2);
    expect(all('meta-carousel-editor-image-')).toBe(0);
    f.componentRef.setInput('uploadAvailable', true);
    f.componentRef.setInput('urlAvailable', true);
    expect(all('meta-carousel-editor-link-')).toBe(0);
    f.componentRef.setInput('linksAvailable', true);
    f.detectChanges();
    expect(all('meta-carousel-editor-link-')).toBe(2);
    // A lead form (#8102) takes image cards without links.
    f.componentRef.setInput('leadForm', true);
    f.detectChanges();
    expect(all('meta-carousel-editor-link-')).toBe(0);
    expect(f.nativeElement.querySelector('#meta-carousel-hint')?.textContent).toContain('Every card opens the lead form.');
    f.componentRef.setInput('leadForm', false);
    f.detectChanges();
    // A video card (#8101) hides its image address, and its stored image too unless that is its thumbnail (#8099).
    expect(all('meta-carousel-editor-video-')).toBe(0);
    f.componentRef.setInput('videosAvailable', true);
    f.componentRef.setInput('library', { status: 'ready', assets: [], videos: [] });
    c()['onVideoPick']('card-1', 'vid-1');
    f.detectChanges();
    expect(all('meta-carousel-editor-videos-note')).toBe(1);
    expect(f.componentInstance.cards()[0]).toMatchObject({ videoAssetId: 'vid-1', videoAssetBriefId: 'b-1' });
    expect([all('meta-carousel-editor-video-'), all('meta-carousel-editor-image-url-'), all('meta-carousel-editor-image-')]).toEqual([2, 1, 2]);
    // A thumbnail picked while they were taken, or an image URL, stays in view, to be cleared.
    c()['onImagePick']('card-1', 'img-1');
    c()['onTextChange']('card-1', 'imageUrl', 'https://cdn/a.png');
    f.detectChanges();
    expect([all('meta-carousel-editor-image-0'), all('meta-carousel-editor-image-url-0')]).toEqual([1, 1]);
    c()['onVideoPick']('card-1', '');
    f.detectChanges();
    expect(all('meta-carousel-editor-image-url-')).toBe(2);
    expect(all('meta-carousel-editor-upload')).toBeGreaterThan(0);
  });

  it('offers no upload or stored image until the brief is saved, and says to save it', () => {
    const all = (testId: string): number => f.nativeElement.querySelectorAll(`[data-testid^="${testId}"]`).length;
    f.componentRef.setInput('briefId', '');
    f.componentRef.setInput('uploadAvailable', true);
    f.componentRef.setInput('urlAvailable', true);
    f.detectChanges();
    expect(all('meta-carousel-editor-upload')).toBe(0);
    expect(all('meta-carousel-editor-image-url-')).toBe(2);
    expect(all('meta-carousel-editor-image-')).toBe(2);
    expect(f.nativeElement.querySelector('[data-testid="meta-carousel-editor-images-note"]')?.textContent).toContain('Save the brief');
  });
});
