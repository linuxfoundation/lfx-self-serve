// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { RedditCarouselCardDraft } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';
import { RedditCarouselEditorComponent } from './reddit-carousel-editor.component';

/** Wiring only: the card rules are `campaign-reddit-carousel.utils.ts`'s, tested there. */
describe('RedditCarouselEditorComponent', () => {
  const card = (key: string): RedditCarouselCardDraft => ({ key, imageAssetId: '', imageAssetBriefId: '', headline: '', destinationUrl: '' });
  let f: ComponentFixture<RedditCarouselEditorComponent>;
  const c = (): Record<string, any> => f.componentInstance as unknown as Record<string, any>;
  const all = (testId: string): number => f.nativeElement.querySelectorAll(`[data-testid^="${testId}"]`).length;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditCarouselEditorComponent] }).compileComponents();
    f = TestBed.createComponent(RedditCarouselEditorComponent);
    f.componentRef.setInput('cards', [card('card-1'), card('card-2')]);
    f.componentRef.setInput('briefId', 'b-1');
    f.componentRef.setInput('destinationUrl', 'https://events.example/register');
  });

  it('keeps 2 to 6 cards linking to the registration page, and records the brief an image is picked for', () => {
    c()['remove']('card-1');
    expect(f.componentInstance.cards()).toHaveLength(2);
    for (let i = 0; i < 5; i++) c()['add']();
    expect(f.componentInstance.cards()).toHaveLength(6);
    expect(f.componentInstance.cards()[5].destinationUrl).toBe('https://events.example/register');
    c()['onImagePick']('card-1', 'img-1');
    expect(f.componentInstance.cards()[0]).toMatchObject({ imageAssetId: 'img-1', imageAssetBriefId: 'b-1' });
  });

  it('renders a card per draft, and only the start button once stopped', () => {
    let started = 0;
    f.componentInstance.start.subscribe(() => started++);
    f.detectChanges();
    expect(all('reddit-carousel-editor-headline-')).toBe(2);
    expect(all('reddit-carousel-editor-link-')).toBe(2);
    c()['stop']();
    f.detectChanges();
    TestBed.tick();
    expect(all('reddit-carousel-editor-card-')).toBe(0);
    expect(document.activeElement).toBe(f.nativeElement.querySelector('[data-testid="reddit-carousel-editor-start"] button'));
    f.nativeElement.querySelector('[data-testid="reddit-carousel-editor-start"] button').click();
    expect(started).toBe(1);
  });

  it("binds each field's error, and offers no start where the objective rules a carousel out", () => {
    f.componentRef.setInput('blockedReason', 'Video Views promotes a video.');
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="reddit-carousel-editor-blocked"]')?.textContent).toContain('Video Views promotes a video.');
    expect(f.nativeElement.querySelector('[data-testid="reddit-carousel-editor-headline-0"] input')?.getAttribute('aria-invalid')).toBe('true');
    let stopped = 0;
    f.componentInstance.stopped.subscribe(() => stopped++);
    c()['stop']();
    f.detectChanges();
    expect(all('reddit-carousel-editor-start')).toBe(0);
    TestBed.tick();
    expect(stopped).toBe(1);
  });
});
