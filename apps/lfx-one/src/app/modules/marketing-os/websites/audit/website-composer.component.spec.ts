// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import type { AuditSite, SiteWordPressCreatedItem } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AuditService } from './audit.service';
import { WebsiteComposerComponent } from './website-composer.component';
import { emailPreview } from './website-preview-doc';

describe('WebsiteComposerComponent & preview sanitizer', () => {
  const devSite: AuditSite = {
    id: 'dev-site',
    name: 'PyTorch Dev',
    address: 'https://dev-pytorch.pantheonsite.io',
    approved: false,
    canStart: false,
    canEdit: true,
    canPublish: true,
  };

  it('returns null safely instead of throwing when preview HTML exceeds depth (50 nested divs) or node count (2501 elements)', () => {
    const deep = '<div>'.repeat(50) + '<p>Deep content</p>' + '</div>'.repeat(50);
    expect(emailPreview(deep, true)).toBeNull();

    const wide = '<p>x</p>'.repeat(2501);
    expect(emailPreview(wide, true)).toBeNull();

    const safe = emailPreview('<h1>Title</h1><p>Safe copy</p>', true);
    expect(safe?.html).toContain('Safe copy');
  });

  it('binds reconstructed allowlisted SafeHtml preview with static sandbox="" and preserves design styles while stripping scripts', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuditService, useValue: { categories: vi.fn(() => of([])), mos: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) } } },
        { provide: MarketingOsService, useValue: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) } },
      ],
    });
    const fixture = TestBed.createComponent(WebsiteComposerComponent);
    fixture.componentRef.setInput('devSite', devSite);
    fixture.componentRef.setInput('itemType', 'page');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const contentField = el.querySelector('[data-testid="composer-content"] textarea') as HTMLTextAreaElement;
    contentField.value =
      '<div style="color:#1a2b3c;padding:16px">Styled hero<script>alert(1)</script><a href="javascript:alert(2)" onclick="evil()">Link</a></div>';
    contentField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const iframe = el.querySelector('[data-testid="composer-preview"] iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('sandbox')).toBe('');
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    const srcdoc = iframe.getAttribute('srcdoc') ?? '';
    expect(srcdoc).toContain("default-src 'none'");
    expect(srcdoc).toContain('color:#1a2b3c');
    expect(srcdoc).toContain('Styled hero');
    expect(srcdoc).not.toContain('<script');
    expect(srcdoc).not.toContain('javascript:');
    expect(srcdoc).not.toContain('onclick');
  });

  it('blocks close/canLeave while saving, reuses requestId on retry, and records only the submitted snapshot as baseline', async () => {
    const responses: Subject<SiteWordPressCreatedItem>[] = [];
    const sentPayloads: { requestId: string }[] = [];
    const createItem = vi.fn((_site: AuditSite, payload: { requestId: string }) => {
      sentPayloads.push(payload);
      const next = new Subject<SiteWordPressCreatedItem>();
      responses.push(next);
      return next;
    });
    const categories = vi.fn(() => of([]));

    TestBed.configureTestingModule({
      providers: [
        { provide: AuditService, useValue: { createItem, categories, mos: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) } } },
        { provide: MarketingOsService, useValue: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) } },
      ],
    });

    const fixture = TestBed.createComponent(WebsiteComposerComponent);
    fixture.componentRef.setInput('devSite', devSite);
    fixture.componentRef.setInput('itemType', 'page');
    fixture.detectChanges();

    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    const el = fixture.nativeElement as HTMLElement;
    const titleInput = el.querySelector('[data-testid="composer-title"] input') as HTMLInputElement;
    titleInput.value = 'First Draft Title';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Start draft save (pending)
    (el.querySelector('[data-testid="composer-save-draft"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(createItem).toHaveBeenCalledTimes(1);
    const firstRequestId = sentPayloads[0].requestId;
    expect(firstRequestId).toMatch(/^[0-9a-f-]{36}$/i);

    // Close/Back and route leave must be blocked while busy
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    (el.querySelector('[data-testid="composer-back"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(closed).not.toHaveBeenCalled();

    // Simulate transient error and retry without editing -> must reuse identical requestId
    responses[0].error({ status: 503 });
    fixture.detectChanges();
    (el.querySelector('[data-testid="composer-save-draft"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(createItem).toHaveBeenCalledTimes(2);
    expect(sentPayloads[1].requestId).toBe(firstRequestId);

    // Complete save -> baseline matches submitted snapshot, composer is clean
    responses[1].next({
      id: 401,
      type: 'page',
      status: 'draft',
      title: 'First Draft Title',
      slug: 'first-draft-title',
      path: '/first-draft-title/',
      link: 'https://dev-pytorch.pantheonsite.io/first-draft-title/',
      modifiedAt: '2027-01-02T10:00:00Z',
      version: 'a'.repeat(32),
    });
    responses[1].complete();
    fixture.detectChanges();
    expect(await fixture.componentInstance.canLeave()).toBe(true);
  });
});
