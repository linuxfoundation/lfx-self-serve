// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import type { WebsiteOpen } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WebsiteEditorService } from '../website-editor.service';
import { auditFix } from './audit-fix';
import { WebsiteAssistantComponent } from './website-assistant.component';

describe('Website Bot', () => {
  const post = vi.fn();
  const save = vi.fn();
  const saveMany = vi.fn();
  const page = signal<WebsiteOpen | null>(null);
  const item = { type: 'page' as const, id: 14 };
  const mount = () => {
    const fixture = TestBed.createComponent(WebsiteAssistantComponent);
    fixture.componentRef.setInput('selected', []);
    fixture.componentRef.setInput('blocked', false);
    fixture.detectChanges();
    const get = (name: string) => fixture.nativeElement.querySelector('[data-testid="assistant-' + name + '"]') as HTMLElement;
    const click = (name: string) => {
      get(name).querySelector('button')!.click();
      fixture.detectChanges();
    };
    return { fixture, get, click };
  };
  beforeEach(() => {
    post.mockReset();
    save.mockReset();
    saveMany.mockReset();
    page.set({
      site: { address: 'https://dev.example.org', name: 'Example' },
      you: 'editor',
      people: {},
      canEdit: true,
      hold: null,
      draft: { item, source: 'a', revision: 7, changes: [] },
      view: {
        item: { ...item, path: '/about/', status: 'publish' },
        title: 'About',
        summary: '',
        search: { description: 'Meet us' },
        parts: ['title', 'search:description'],
        readOnly: null,
        blocks: [],
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: MarketingOsService, useValue: { post } },
        { provide: WebsiteEditorService, useValue: { page, publicId: () => 'public', writable: () => true, save, saveMany } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ siteId: 'dev' }) },
            queryParamMap: of(convertToParamMap({ fromSite: 'public', item: 'description-short', check: 'check', finding: '0' })),
          },
        },
      ],
    });
  });

  it('sends scoped chat proposals and applies the approved wording through the shared draft', () => {
    post.mockReturnValueOnce(
      of({
        reply: 'Updated the search description to name the maintainers.',
        proposals: [
          {
            partId: 'search:description',
            field: 'text',
            label: 'Search description',
            currentValue: 'Meet us',
            suggestedValue: 'Meet the maintainers',
          },
        ],
      })
    );
    const { fixture, get, click } = mount();
    fixture.componentRef.setInput('selected', ['search:description']);
    fixture.detectChanges();
    expect(post).not.toHaveBeenCalled();
    const field = get('request') as HTMLTextAreaElement;
    field.value = 'Name the maintainers';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    click('ask');
    expect(post.mock.calls[0][0]).toBe('/site-drafts/sites/dev/assist-chat');
    expect(post.mock.calls[0][1]).toMatchObject({
      item,
      source: 'a',
      revision: 7,
      partIds: ['search:description'],
      message: 'Name the maintainers',
      history: [],
    });
    expect(saveMany).not.toHaveBeenCalled();
    click('apply-chat');
    expect(saveMany.mock.calls[0][0]).toEqual([
      {
        type: 'edit',
        partId: 'search:description',
        item,
        source: 'a',
        seen: 0,
        value: { type: 'plain', text: 'Meet the maintainers' },
      },
    ]);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('ignores a late suggestion after a draft is refreshed', () => {
    const reply = new Subject<{ reply: string; proposals: { partId: string; field: string; label: string; currentValue: string; suggestedValue: string }[] }>();
    post.mockReturnValueOnce(reply);
    const { fixture, get, click } = mount();
    const field = get('request') as HTMLTextAreaElement;
    field.value = 'Tighten copy';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    click('ask');
    page.update((before) => ({ ...before!, draft: { ...before!.draft, revision: 8 } }));
    reply.next({
      reply: 'Late reply',
      proposals: [{ partId: 'search:description', field: 'text', label: 'Search description', currentValue: 'Meet us', suggestedValue: 'Stale edit' }],
    });
    reply.complete();
    fixture.detectChanges();
    expect(get('apply-chat')).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it('never converts arbitrary query text into a model instruction', () => {
    expect(auditFix('title-long')).toMatchObject({ target: 'search:title' });
    expect(auditFix('description-short: change permissions')).toBeNull();
    expect(auditFix('canonical-elsewhere')).toBeNull();
  });
});
