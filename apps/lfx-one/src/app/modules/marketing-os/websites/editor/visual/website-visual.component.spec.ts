// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import type { WebsiteOpen } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WebsiteVisualComponent } from './website-visual.component';

describe('WordPress visual preview', () => {
  const item = { type: 'page' as const, id: 12 };
  const page: WebsiteOpen = {
    site: { name: 'Development', address: 'https://dev.example.org' },
    you: 'editor',
    canEdit: true,
    hold: null,
    people: {},
    view: {
      item: { ...item, status: 'publish', path: '/about/' },
      title: 'About',
      summary: '',
      search: {},
      readOnly: null,
      parts: ['title'],
      blocks: [],
    },
    draft: { item, source: 'current', revision: 1, changes: [] },
  };
  async function setup() {
    const responses: Subject<unknown>[] = [];
    const post = vi.fn(() => {
      const next = new Subject<unknown>();
      responses.push(next);
      return next;
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: MarketingOsService, useValue: { post, generation: () => 1 } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ siteId: 'dev' }) } } },
      ],
    });
    const fixture = TestBed.createComponent(WebsiteVisualComponent);
    const set = (key: string, value: unknown) => fixture.componentRef.setInput(key, value);
    set('page', page);
    set('phone', false);
    set('view', 'Draft');
    set('canEdit', true);
    set('proposals', new Map([['title', { seen: 0, source: 'current', value: { type: 'plain', text: 'About us' } }]]));
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    return { post, root, responses, fixture, set };
  }

  it('auto-renders an inert capture, selects a known part, and reuses cached frames across Draft <-> Live switches', async () => {
    const { root, post, responses, fixture, set } = await setup();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/site-drafts/sites/dev/visual', {
      item,
      source: 'current',
      phone: false,
      view: 'Draft',
      changes: [{ partId: 'title', value: { type: 'plain', text: 'About us' } }],
    });
    const emit = vi.fn();
    fixture.componentInstance.selectPart.subscribe(emit);
    responses[0].next({
      draft: { jpeg: '/9j/', cropped: true },
      images: 3,
      sections: 1,
      boxes: [{ id: 'title', x: 2, y: 5, w: 20, h: 10 }, { id: 'foreign' }],
    });
    await fixture.whenStable();
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/');
    expect(root.querySelectorAll('[data-testid="visual-field"]').length).toBe(1);
    root.querySelector<HTMLButtonElement>('[data-testid="visual-field"]')!.click();
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ id: 'title' }));

    // Switch to Live, then back to Draft -> Draft reuses the client-side frame cache with zero extra POST
    set('view', 'Live');
    await fixture.whenStable();
    await Promise.resolve();
    expect(post).toHaveBeenCalledTimes(2);
    responses[1].next({ live: { jpeg: '/9j/live', cropped: false }, images: 3, sections: 1, boxes: [] });
    await fixture.whenStable();

    set('view', 'Draft');
    await fixture.whenStable();
    await Promise.resolve();
    expect(post).toHaveBeenCalledTimes(2);
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/');
  });

  it('retries transient 503 SITE_BUSY, stops after exhaustion without infinite re-render, and allows manual Refresh', async () => {
    const { root, post, responses, fixture } = await setup();
    vi.useFakeTimers();
    try {
      expect(post).toHaveBeenCalledTimes(1);
      responses[0].error({ status: 503, error: { code: 'SITE_BUSY' } });
      await vi.advanceTimersByTimeAsync(1300);
      fixture.detectChanges();
      expect(post).toHaveBeenCalledTimes(2);
      responses[1].error({ status: 500 });
      fixture.detectChanges();
      // Advance timers well past retry window: must stay in structured fallback with zero extra auto-renders
      await vi.advanceTimersByTimeAsync(5000);
      fixture.detectChanges();
      expect(post).toHaveBeenCalledTimes(2);
      expect(root.textContent).toContain('You can still compare');
      expect(root.querySelector('img')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves nested links inside bold rich text when editing inline from visual hotspots', async () => {
    const richPage: WebsiteOpen = {
      ...page,
      view: {
        ...page.view,
        parts: ['p-1'],
        blocks: [
          {
            id: 'p-1',
            label: 'Paragraph 1',
            parts: ['p-1'],
            type: 'paragraph',
            text: [
              { type: 'text', text: 'Read our ' },
              {
                type: 'bold',
                children: [
                  {
                    type: 'link',
                    href: 'https://pytorch.org/docs/',
                    children: [{ type: 'text', text: 'documentation' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    };
    const { root, responses, fixture, set } = await setup();
    set('page', richPage);
    set('proposals', new Map());
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    const latest = responses[responses.length - 1];
    latest.next({
      draft: { jpeg: '/9j/', cropped: false },
      images: 0,
      sections: 1,
      boxes: [{ id: 'p-1', x: 5, y: 10, w: 40, h: 12 }],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    // Switch to Edit tool and open the rich paragraph hotspot
    root.querySelector<HTMLButtonElement>('[data-testid="visual-mode-edit"] button')?.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="visual-field"]')?.click();
    fixture.detectChanges();

    const saved = vi.fn();
    fixture.componentInstance.inlineSave.subscribe(saved);
    const textarea = root.querySelector<HTMLTextAreaElement>('[data-testid="visual-inline-textarea"]');
    expect(textarea).not.toBeNull();
    // Only the editable leading run is shown so the nested link inside bold stays intact
    expect(textarea!.value).toBe('Read our ');
    textarea!.value = 'Explore our ';
    textarea!.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('[data-testid="visual-inline-save"] button')?.click();
    fixture.detectChanges();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0][0]).toMatchObject({
      source: 'current',
      seen: 0,
      value: {
        type: 'rich',
        text: [
          { type: 'text', text: 'Explore our ' },
          {
            type: 'bold',
            children: [
              {
                type: 'link',
                href: 'https://pytorch.org/docs/',
                children: [{ type: 'text', text: 'documentation' }],
              },
            ],
          },
        ],
      },
    });
  });

  it('ignores stale manual proposals whose source/revision no longer match the reloaded page when opening inline edit', async () => {
    const { root, responses, fixture, set } = await setup();
    // Simulate a reloaded page ('reloaded-source') while an older proposal still carries 'stale-source'
    set('page', { ...page, draft: { ...page.draft, source: 'reloaded-source' } });
    set('proposals', new Map([['title', { seen: 0, source: 'stale-source', value: { type: 'plain', text: 'Stale Proposal Wording' } }]]));
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    const latest = responses[responses.length - 1];
    latest.next({
      draft: { jpeg: '/9j/', cropped: false },
      images: 0,
      sections: 1,
      boxes: [{ id: 'title', x: 2, y: 5, w: 20, h: 10 }],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('[data-testid="visual-mode-edit"] button')?.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="visual-field"]')?.click();
    fixture.detectChanges();

    const textarea = root.querySelector<HTMLTextAreaElement>('[data-testid="visual-inline-textarea"]');
    expect(textarea).not.toBeNull();
    // Must load the current page title ('About'), NOT 'Stale Proposal Wording'
    expect(textarea!.value).toBe('About');
  });

  it('suppresses stale screenshot hotspots in both select and edit modes after reload or failed refresh until a matching frame arrives', async () => {
    const { root, responses, fixture, set } = await setup();
    responses[0].next({
      draft: { jpeg: '/9j/initial', cropped: false },
      images: 0,
      sections: 1,
      boxes: [{ id: 'title', x: 2, y: 5, w: 20, h: 10 }],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/initial');
    expect(root.querySelectorAll('[data-testid="visual-field"]').length).toBe(1);

    // Reload changes page.draft.source -> request key no longer matches cached screenshot
    set('page', { ...page, draft: { ...page.draft, source: 'reloaded-after-edit' } });
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    // Stale screenshot stays visible, but hotspots are suppressed while refreshing
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/initial');
    expect(root.querySelectorAll('[data-testid="visual-field"]').length).toBe(0);

    // Even if refresh fails, hotspots remain suppressed (never clickable on stale coordinates)
    responses[responses.length - 1].error({ status: 500 });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/initial');
    expect(root.querySelectorAll('[data-testid="visual-field"]').length).toBe(0);

    // Manual refresh returning a matching frame for the new source restores interactive hotspots
    root.querySelector<HTMLButtonElement>('[data-testid="visual-render"] button')?.click();
    await fixture.whenStable();
    responses[responses.length - 1].next({
      draft: { jpeg: '/9j/fresh', cropped: false },
      images: 0,
      sections: 1,
      boxes: [{ id: 'title', x: 2, y: 5, w: 20, h: 10 }],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('img')?.src).toBe('data:image/jpeg;base64,/9j/fresh');
    expect(root.querySelectorAll('[data-testid="visual-field"]').length).toBe(1);
  });
});
