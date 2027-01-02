// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MarketingOsService } from '@services/marketing-os.service';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WebsiteEditorService } from '../website-editor.service';
import { WebsiteWorkflowComponent } from './website-workflow.component';

describe('Website review and recovery', () => {
  function setup(pending = false) {
    const items = [1, 2, 3, 4].map((id) => ({
      item: { type: 'page', id },
      revision: 3,
      title: 'Page ' + id,
      changes: [
        {
          id: 'change-' + id,
          revision: 2,
          label: 'Title',
          state: id === 3 ? 'gone' : 'ready',
          reviewId: null,
          before: { type: 'plain', text: 'Initial' },
          after: { type: 'plain', text: 'Revised ' + id },
        },
      ],
    }));
    const get = vi.fn(() => of({ siteId: 'development', you: 'sender', items, blockedPageIds: [4] }));
    const post = vi.fn(() => of(pending ? { publication: { item: items[0].item, state: 'published' } } : { reviews: items.slice(0, 2) }));
    const editor = {
      busy: signal(''),
      page: signal({ you: 'sender', draft: items[0] }),
      canSend: signal(true),
      reviews: signal({ reviewers: [{ id: 'reviewer', name: 'Reviewer' }] }),
      publication: signal(null),
      history: signal(pending ? [{ state: 'unknown', publicationId: 'receipt' }] : []),
    };
    TestBed.configureTestingModule({
      imports: [WebsiteWorkflowComponent],
      providers: [
        { provide: MarketingOsService, useValue: { generation: signal(1), status: signal('ready'), get, post } },
        { provide: WebsiteEditorService, useValue: editor },
      ],
    });
    const fixture = TestBed.createComponent(WebsiteWorkflowComponent);
    fixture.componentRef.setInput('siteId', 'development');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = (name: string) => root.querySelector<HTMLButtonElement>('[data-testid="workflow-' + name + '"] button')!;
    return { fixture, root, button, get, post };
  }

  it('only requests readback of the uncertain receipt and refreshes confirmed results', async () => {
    const { fixture, button, post } = setup(true);
    const refreshed = vi.fn();
    fixture.componentInstance.refreshed.subscribe(refreshed);
    button('check').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledExactlyOnceWith('/site-drafts/sites/development/publications/receipt/reconcile', { confirm: true });
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('shows ready page differences and sends only selected versions for review', async () => {
    const { fixture, root, button, post } = setup();
    button('load').click();
    await fixture.whenStable();
    const checkboxes = root.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect(checkboxes.length).toBe(2);
    checkboxes.forEach((row) => row.click());
    fixture.detectChanges();
    expect(root.textContent).toContain('Revised 2');
    expect(root.textContent).not.toContain('Revised 3');
    expect(button('send').disabled).toBe(true);
    const select: UiSelectComponent = fixture.debugElement.query(By.directive(UiSelectComponent)).componentInstance;
    select.value.set('reviewer');
    fixture.detectChanges();
    button('send').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledExactlyOnceWith('/site-drafts/sites/development/reviews/batch', {
      reviewerId: 'reviewer',
      confirm: true,
      pages: [1, 2].map((id) => ({ item: { type: 'page', id }, seen: 3, chosen: [{ id: 'change-' + id, revision: 2 }] })),
    });
  });

  it('exposes busyState during delayed /reviews/batch writes and disables actions while blocked by parent confirmation', async () => {
    const batchStream = new Subject<{ reviews: { item: { id: number } }[] }>();
    const items = [1, 2].map((id) => ({
      item: { type: 'page', id },
      revision: 3,
      title: 'Page ' + id,
      changes: [
        {
          id: 'change-' + id,
          revision: 2,
          label: 'Title',
          state: 'ready',
          reviewId: null,
          before: { type: 'plain', text: 'Initial' },
          after: { type: 'plain', text: 'Revised ' + id },
        },
      ],
    }));
    const get = vi.fn(() => of({ siteId: 'development', you: 'sender', items, blockedPageIds: [] }));
    const post = vi.fn(() => batchStream.asObservable());
    const editor = {
      busy: signal(''),
      page: signal({ you: 'sender', draft: items[0] }),
      canSend: signal(true),
      reviews: signal({ reviewers: [{ id: 'reviewer', name: 'Reviewer' }] }),
      publication: signal(null),
      history: signal([]),
    };
    TestBed.configureTestingModule({
      imports: [WebsiteWorkflowComponent],
      providers: [
        { provide: MarketingOsService, useValue: { generation: signal(1), status: signal('ready'), get, post } },
        { provide: WebsiteEditorService, useValue: editor },
      ],
    });
    const fixture = TestBed.createComponent(WebsiteWorkflowComponent);
    fixture.componentRef.setInput('siteId', 'development');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = (name: string) => root.querySelector<HTMLButtonElement>('[data-testid="workflow-' + name + '"] button')!;

    // When parent confirmation is open (`blocked=true`), load cannot start
    fixture.componentRef.setInput('blocked', true);
    fixture.detectChanges();
    expect(button('load').disabled).toBe(true);

    // Unblock, load, select both pages, pick reviewer, start delayed /reviews/batch
    fixture.componentRef.setInput('blocked', false);
    fixture.detectChanges();
    button('load').click();
    await fixture.whenStable();
    root.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((row) => row.click());
    fixture.detectChanges();
    const select: UiSelectComponent = fixture.debugElement.query(By.directive(UiSelectComponent)).componentInstance;
    select.value.set('reviewer');
    fixture.detectChanges();

    button('send').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.busyState()).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);

    batchStream.next({ reviews: items.map((p) => ({ item: p.item })) });
    batchStream.complete();
    await fixture.whenStable();
    expect(fixture.componentInstance.busyState()).toBe(false);
  });
});
