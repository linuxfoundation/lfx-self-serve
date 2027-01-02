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

  it('retries transient 503 SITE_BUSY and falls back to structured comparison on persistent upstream error', async () => {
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
      expect(root.textContent).toContain('You can still compare');
      expect(root.querySelector('img')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
