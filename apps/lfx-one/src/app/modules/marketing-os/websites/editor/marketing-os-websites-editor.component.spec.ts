// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { WebsiteChange, WebsiteOpen, WebsiteReview, WebsiteValue } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MarketingOsWebsitesEditorComponent } from './marketing-os-websites-editor.component';
import { WebsiteEditorService } from './website-editor.service';
import { fieldsOf, pageParts, replaceField, wording } from './website-parts';

describe('Website page editor', () => {
  const root = '/api/marketing-os/projects/project';
  const base = root + '/site-drafts/sites/dev';
  const item = { type: 'page' as const, id: 42 };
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
      search: { description: 'Our team' },
      readOnly: null,
      parts: ['title', 'search:description'],
      blocks: [
        {
          id: 'section',
          type: 'group',
          label: 'Section',
          parts: [],
          children: [
            { id: 'button', type: 'button', label: 'Join', parts: ['button#button'], text: [{ type: 'text', text: 'Join now' }], href: '/join/' },
            { id: 'footer', type: 'locked', name: 'Footer', reason: 'shared', label: 'Footer', text: '<script>Site text</script>', parts: [] },
          ],
        },
      ],
    },
    draft: { item, source: 'original', revision: 3, changes: [] },
  };
  const title: WebsiteChange = {
    id: 'c1',
    partId: 'title',
    label: 'Page title',
    revision: 2,
    state: 'ready',
    reviewId: null,
    before: { type: 'plain', text: 'About' },
    after: { type: 'plain', text: 'About us' },
  };
  const other: WebsiteChange = {
    ...title,
    id: 'c2',
    partId: 'search:description',
    label: 'Search description',
    revision: 3,
    before: { type: 'plain', text: 'Our team' },
    after: { type: 'plain', text: 'Meet our team' },
  };
  const review: WebsiteReview = {
    id: 'review',
    number: 4,
    sha256: 'a'.repeat(64),
    senderId: 'other',
    reviewerId: 'editor',
    status: 'waiting',
    note: null,
    version: { siteId: 'dev', item, source: 'original', revision: 3, changes: [title], notIncluded: 1 },
  };
  let http: HttpTestingController;
  let app: RouterTestingHarness;
  let editor: WebsiteEditorService;
  const find = (id: string) => document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const press = async (id: string) => {
    const host = find(id)!;
    (host.querySelector('button') ?? host).click();
    await app.fixture.whenStable();
  };
  const discover = (direct = false, publisher = direct) => {
    http.expectOne(root + '/site-checks/sites').flush({
      sites: [
        { id: 'public', approved: true, draftSiteId: 'dev' },
        { id: 'dev', approved: false, canEdit: true, canPublish: publisher, canPublishDirect: direct },
      ],
    });
    const request = http.expectOne(base + '/open');
    expect(request.request.headers.get('MOS-Account')).toBe('current');
    expect(request.request.body).toEqual({ item });
    return request;
  };
  const reviews = (rows: WebsiteReview[] = []) =>
    http.expectOne(base + '/reviews?type=page&id=42').flush({ reviewers: [{ id: 'other', name: 'Reviewer' }], reviews: rows });
  const load = async (changes: WebsiteChange[] = [], direct = false) => {
    discover(direct).flush({ ...page, draft: { ...page.draft, changes } });
    reviews();
    if (direct) http.expectOne(base + '/publications?type=page&id=42').flush({ publications: [] });
    await app.fixture.whenStable();
  };
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'sites/:siteId/edit/:pageId', component: MarketingOsWebsitesEditorComponent }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(MarketingOsService).open('project');
    http
      .expectOne(root + '/session')
      .flush(
        { features: { siteEditor: true }, person: { id: 'editor' }, project: { uid: 'project' }, role: 'admin' },
        { headers: { 'MOS-Account': 'current' } }
      );
    app = await RouterTestingHarness.create('/sites/dev/edit/42');
    editor = app.routeDebugElement!.injector.get(WebsiteEditorService);
  });
  afterEach(() => {
    for (const req of http.match(base + '/visual')) {
      if (!req.cancelled) req.flush({ live: null, draft: null, boxes: [], images: 0, sections: 0 });
    }
    http.verify();
  });

  it('keeps readback available while publishing is on hold', async () => {
    http.expectOne(root + '/site-checks/sites').flush({
      sites: [
        { id: 'public', approved: true, draftSiteId: 'dev' },
        { id: 'dev', approved: false, canEdit: true, canPublish: false, canPublishDirect: false, canReadDirectReceipts: true, canReadReceipts: true },
      ],
    });
    http.expectOne(base + '/open').flush(page);
    reviews();
    const pending = { publicationId: 'pub', item, state: 'unknown', version: null };
    http.expectOne(base + '/publications?type=page&id=42').flush({ publications: [pending] });
    await app.fixture.whenStable();
    await press('editor-review');
    expect(find('editor-publish-direct')).toBeNull();
    expect(find('workflow-check')).toBeTruthy();
    await press('workflow-check');
    const check = http.expectOne(base + '/publications/pub/reconcile');
    expect(check.request.body).toEqual({ confirm: true });
    check.flush({ publication: pending, match: 'original' });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await app.fixture.whenStable();
    expect(find('editor-review-panel')?.textContent).toContain('still unconfirmed');
  });

  it('saves reordered sections separately from text and shows them for review', async () => {
    discover().flush({ ...page, view: { ...page.view, parts: [...page.view.parts, 'layout'], sections: ['Overview', 'Get involved'] } });
    reviews();
    await app.fixture.whenStable();
    await press('editor-part-layout');
    expect((find('editor-part-title') as HTMLButtonElement).disabled).toBe(true);
    await press('section-down-0');
    await press('editor-accept');
    const save = http.expectOne(base + '/changes');
    const after = { type: 'plain', text: 'Get involved\nOverview' };
    expect(save.request.body.command).toEqual({ type: 'edit', item, partId: 'layout', source: 'original', seen: 0, value: after });
    const row = { ...title, label: 'Section order', partId: 'layout', before: { type: 'plain', text: 'Overview\nGet involved' }, after };
    save.flush({ you: 'editor', items: [{ ...page.draft, changes: [row] }], revision: 4 });
    reviews();
    await app.fixture.whenStable();
    await press('editor-review');
    expect(find('editor-review-panel')?.textContent).toContain('Get involved\nOverview');
  });

  it('loads the development library and drafts the selected image without writing to WordPress', async () => {
    const picture = { type: 'picture', mediaId: 12, name: 'WordPress image 12', alt: '' };
    const block = { id: 'photo', type: 'picture', picture, parts: ['sc.photo'], label: 'Photo' };
    discover().flush({ ...page, view: { ...page.view, blocks: [block] } });
    reviews();
    await app.fixture.whenStable();
    await press('editor-tool-fields');
    await press('editor-part-sc.photo');
    await press('media-open');
    const library = http.expectOne((req) => req.url === base + '/media' && req.method === 'GET' && req.params.get('page') === '1');
    library.flush({ rows: [{ id: 45, name: 'team.jpg', alt: 'Team', url: 'https://dev.example.org/wp-content/uploads/team.jpg' }], more: false });
    await app.fixture.whenStable();
    await press('media-pick-45');
    await press('editor-accept');
    const save = http.expectOne(base + '/changes');
    const after = { ...picture, mediaId: 45, name: 'WordPress image 45' };
    expect(save.request.body.command).toEqual({ type: 'edit', item, partId: 'sc.photo', source: 'original', seen: 0, value: after });
    save.flush({ you: 'editor', items: [{ ...page.draft, changes: [{ ...title, label: 'Photo', partId: 'sc.photo', before: picture, after }] }], revision: 4 });
    reviews();
    await app.fixture.whenStable();
    await press('editor-review');
    expect(find('editor-review-panel')?.textContent).toContain('WordPress image 45');
  });

  it('keeps structured content inert and accepts one of two proposals, then undoes just that saved change', async () => {
    await load();
    expect(find('editor-part-footer')?.textContent).toContain('<script>');
    expect(find('editor-content')?.querySelector('script')).toBeNull();
    expect((find('editor-part-footer') as HTMLButtonElement).disabled).toBe(true);
    await press('editor-tool-fields');
    await press('editor-part-title');
    await press('editor-part-button#button');
    const fields = document.querySelectorAll<HTMLInputElement>('[data-testid="editor-field"] input, [data-testid="editor-field"] textarea');
    for (const [index, value] of ['About us', 'Become a member'].entries()) {
      fields[index].value = value;
      fields[index].dispatchEvent(new Event('input', { bubbles: true }));
    }
    await app.fixture.whenStable();
    await press('editor-view-Compare');
    expect(find('editor-content')?.textContent).toContain('Become a member');
    expect(find('editor-content')?.textContent).toContain('Join now');
    await press('editor-view-Draft');
    await press('editor-accept');
    const save = http.expectOne(base + '/changes');
    expect(save.request.body.command).toEqual({ type: 'edit', item, partId: 'title', source: 'original', seen: 0, value: title.after });
    save.flush({ you: 'editor', items: [{ ...page.draft, changes: [title] }], revision: 2 });
    reviews();
    await app.fixture.whenStable();
    expect(find('editor-edit')?.textContent).toContain('Become a member');
    await press('editor-undo');
    const undo = http.expectOne(base + '/changes');
    expect(undo.request.body.command).toEqual({ type: 'undo', changeId: title.id, seen: title.revision });
    undo.flush({ you: 'editor', items: [page.draft], revision: 3 });
    reviews();
    await app.fixture.whenStable();
    expect(find('editor-edit')?.textContent).toContain('Become a member');
    expect(find('editor-undo')).toBeNull();
  });

  it('checks the site assignment before opening a page and cancels a previous page read', async () => {
    const pending = discover();
    await app.navigateByUrl('/sites/unassigned/edit/42');
    expect(pending.cancelled).toBe(true);
    http.expectOne(root + '/site-checks/sites').flush({ sites: [] });
    expect(editor.page()).toBeNull();
    expect(editor.writable()).toBe(false);
    http.expectNone(root + '/site-drafts/sites/unassigned/open');
  });

  it('does not infer direct publishing from role and sends only the chosen revisions', async () => {
    await load([title, other]);
    editor.publishDirect([title]);
    http.expectNone(base + '/publish');
    editor.send([other], 'editor');
    http.expectNone(base + '/reviews');
    editor.send([other], 'other');
    const send = http.expectOne(base + '/reviews');
    expect(send.request.body).toEqual({ item, chosen: [{ id: 'c2', revision: 3 }], seen: 3, reviewerId: 'other', confirm: true });
    send.flush({ ...review, senderId: 'editor', reviewerId: 'other' });
    reviews([{ ...review, senderId: 'editor', reviewerId: 'other' }]);
    expect(editor.canWithdraw()).toBe(true);
    expect(editor.canReview()).toBe(false);
  });

  it('binds approval to the submitted version and does not publish it', async () => {
    discover().flush(page);
    reviews([review]);
    editor.decide('approve', '');
    const decision = http.expectOne(base + '/reviews/review/decision');
    expect(decision.request.body).toEqual({ action: 'approve', number: 4, sha256: review.sha256, confirm: true });
    decision.flush({ ...review, status: 'signed' });
    reviews([{ ...review, status: 'signed' }]);
    editor.publishReviewed(false);
    http.expectNone(base + '/reviews/review/publish');
  });

  it('requires acknowledgement, sends the exact subset once and blocks a retry after a lost answer', async () => {
    await load([title, other], true);
    await press('editor-review');
    find('editor-include')!.querySelector('input')!.click();
    await app.fixture.whenStable();
    await press('editor-publish-direct');
    expect(find('editor-confirm')!.querySelector('button')!.disabled).toBe(true);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('https://dev.example.org/about/');
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('About us');
    find('editor-acknowledge')!.querySelector('input')!.click();
    await app.fixture.whenStable();
    await press('editor-confirm');
    const write = http.expectOne(base + '/publish');
    expect(write.request.body).toEqual({
      requestId: expect.any(String),
      item,
      chosen: [{ id: 'c2', revision: 3 }],
      seen: 3,
      source: 'original',
      confirm: true,
    });
    write.error(new ProgressEvent('error'));
    editor.publishDirect([other]);
    expect(editor.unresolved()).toBe(true);
    http.expectNone(base + '/publish');
  });

  it('reloads direct history even with no draft changes and restores only the matching WordPress version', () => {
    discover(true).flush(page);
    reviews();
    http
      .expectOne(base + '/publications?type=page&id=42')
      .flush({ publications: [{ publicationId: 'published', item, state: 'published', version: 'original', live: 'not-checked' }] });
    editor.restoreDirect();
    const restore = http.expectOne(base + '/publications/published/rollback');
    expect(restore.request.body).toEqual({ version: 'original', confirm: true });
    restore.flush({ publicationId: 'published', item, state: 'restored', version: 'restored', live: 'not-checked' });
    discover(true).flush({ ...page, draft: { ...page.draft, source: 'restored' } });
    reviews();
    http
      .expectOne(base + '/publications?type=page&id=42')
      .flush({ publications: [{ publicationId: 'published', item, state: 'restored', version: 'restored' }] });
    expect(editor.canRestoreDirect()).toBe(false);
    expect(editor.unresolved()).toBe(false);
  });

  it('checks for a past publication even after a review is superseded and refuses stale rollback', () => {
    discover(false, true).flush(page);
    reviews([{ ...review, senderId: 'editor', reviewerId: 'other', status: 'superseded' }]);
    http.expectOne(base + '/reviews/review/publication').flush({ publication: { reviewId: 'review', item, state: 'published', version: 'older' } });
    editor.publishReviewed(true);
    http.expectNone(base + '/reviews/review/rollback');
  });

  it('cannot accept stale wording and keeps it available to copy after reloading', async () => {
    await load();
    await press('editor-tool-fields');
    await press('editor-part-title');
    const input = find('editor-field')!.querySelector('input')!;
    input.value = 'New wording';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await app.fixture.whenStable();
    await press('editor-accept');
    http.expectOne(base + '/changes').flush({ code: 'SITE_PART_CHANGED' }, { status: 409, statusText: 'Conflict' });
    await app.fixture.whenStable();
    expect(find('editor-error')?.textContent).toContain('Reload');
    await press('editor-refresh');
    await load([title]);
    expect(find('editor-edit')?.textContent).toContain('New wording');
    expect(find('editor-accept')?.querySelector('button')?.disabled).toBe(true);
  });

  it('never overlays a removed part on new content with its old ID', async () => {
    await load([{ ...title, state: 'gone' }]);
    expect(find('editor-part-title')?.textContent).not.toContain('About us');
    await press('editor-review');
    expect(find('editor-review-panel')?.textContent).toContain('About us');
    expect(find('editor-include')?.querySelector('input')?.disabled).toBe(true);
  });

  it('does not approve a stale review or a version sent to somebody else', () => {
    discover().flush(page);
    reviews([
      { ...review, version: { ...review.version, source: 'previous' } },
      { ...review, id: 'second', reviewerId: 'third' },
    ]);
    editor.decide('approve', '');
    editor.selectReview('second');
    editor.decide('approve', '');
    http.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('publishes only the signed version and rechecks its receipt after the page refreshes', () => {
    const signed: WebsiteReview = { ...review, status: 'signed', senderId: 'editor', reviewerId: 'other' };
    discover(false, true).flush({ ...page, draft: { ...page.draft, changes: [title] } });
    reviews([signed]);
    http.expectOne(base + '/reviews/review/publication').flush({ publication: null });
    editor.publishReviewed(false);
    const request = http.expectOne(base + '/reviews/review/publish');
    expect(request.request.body).toEqual({ number: 4, sha256: review.sha256, confirm: true });
    const receipt = { reviewId: 'review', item, state: 'published', version: 'verified', live: 'not-checked' };
    request.flush(receipt);
    discover(false, true).flush({ ...page, draft: { ...page.draft, source: 'verified' } });
    reviews([{ ...signed, status: 'superseded' }]);
    http.expectOne(base + '/reviews/review/publication').flush({ publication: receipt });
    expect(editor.canPublishReview()).toBe(false);
    expect(editor.canRestore()).toBe(true);
  });

  it('keeps formatting, link targets and fixed pieces intact', () => {
    http.expectOne(root + '/site-checks/sites').flush({ sites: [] });
    const value: WebsiteValue = {
      type: 'rich',
      text: [
        { type: 'link', href: '/join', from: 1, children: [{ type: 'bold', from: 2, children: [{ type: 'text', text: 'Join' }] }] },
        { type: 'kept', name: 'Code', from: 3, fixed: true, children: [{ type: 'text', text: '[code]' }] },
      ],
    };
    const fields = fieldsOf(pageParts(page.view)[0], value);
    expect(fields.map((field) => field.value)).toEqual(['Join', '/join']);
    const edited = replaceField(value, fields[0].key, 'Apply');
    expect(wording(edited)).toBe('Apply (/join)[code]');
    expect(wording(value)).toBe('Join (/join)[code]');
    expect(edited).toMatchObject({ text: [{ from: 1, children: [{ from: 2 }] }, value.text[1]] });
  });

  it('masks CDK confirmation overlay ancestry with fixed action name around private before/after draft text', async () => {
    await load([title], true);
    await press('editor-review');
    await press('editor-publish-direct');
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const confirmBtn = document.querySelector<HTMLElement>('[data-testid="editor-confirm"]');
    const diffEntry = dialog?.querySelector<HTMLElement>('.entry');
    expect(dialog).not.toBeNull();
    expect(confirmBtn).not.toBeNull();
    expect(diffEntry).not.toBeNull();
    const maskedFromConfirm = confirmBtn!.closest('[data-dd-privacy="mask"]');
    const maskedFromDiff = diffEntry!.closest('[data-dd-privacy="mask"]');
    expect(maskedFromConfirm).not.toBeNull();
    expect(maskedFromDiff).toBe(maskedFromConfirm);
    expect(dialog!.firstElementChild).toBe(maskedFromConfirm);
    expect(dialog!.textContent).toBe(maskedFromConfirm!.textContent);
    expect(maskedFromConfirm?.getAttribute('data-dd-action-name')).toBe('Marketing OS website confirmation');
    expect(diffEntry?.textContent).toContain('About');
    expect(diffEntry?.textContent).toContain('About us');
    await press('editor-cancel');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('disables submit while visualInlineDirty is active even when saved changes are selected', async () => {
    await load([title], true);
    const instance = app.routeDebugElement!.componentInstance as unknown as {
      visualInlineDirty: { set(v: boolean): void };
      canSubmit(): boolean;
    };
    instance.visualInlineDirty.set(true);
    await press('editor-review');
    expect(instance.canSubmit()).toBe(false);
    expect(find('editor-publish-direct')!.querySelector('button')!.disabled).toBe(true);
    expect(find('editor-review-panel')?.textContent).toContain('accept or discard your unsaved wording before submitting');

    instance.visualInlineDirty.set(false);
    app.fixture.detectChanges();
    await app.fixture.whenStable();
    expect(instance.canSubmit()).toBe(true);
    expect(find('editor-publish-direct')!.querySelector('button')!.disabled).toBe(false);
  });

  it('guards delayed WebsiteWorkflowComponent reconcile writes across canLeave, beforeunload, panel teardown, and parent actions', async () => {
    await load([title], true);
    // Load an uncertain direct receipt so workflow-check is rendered inside Review panel
    editor.history.set([{ publicationId: 'pending-pub', item, state: 'unknown', version: 'original', live: 'not-checked' }]);
    await press('editor-review');
    const instance = app.routeDebugElement!.componentInstance as unknown as {
      canLeave(): boolean | Promise<boolean>;
      beforeLeave(ev: BeforeUnloadEvent): void;
      review(show: boolean): void;
      reviewOpen(): boolean;
      workflowBusy(): boolean;
    };

    // Click Check receipt -> leaves delayed POST /publications/pending-pub/reconcile pending
    await press('workflow-check');
    const reconcileReq = http.expectOne(base + '/publications/pending-pub/reconcile');
    expect(instance.workflowBusy()).toBe(true);
    expect(instance.canLeave()).toBe(false);

    const unloadEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    instance.beforeLeave(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    // Back-to-editor toggle and reload are disabled and review(false) cannot tear down the workflow child
    expect(find('editor-review')!.querySelector('button')!.disabled).toBe(true);
    expect(find('editor-refresh')!.querySelector('button')!.disabled).toBe(true);
    instance.review(false);
    app.fixture.detectChanges();
    expect(instance.reviewOpen()).toBe(true);
    expect(reconcileReq.cancelled).toBe(false);

    // Flush delayed reconcile response -> workflow settles cleanly and unlocks leave/panel toggle
    reconcileReq.flush({
      publication: { publicationId: 'pending-pub', item, state: 'published', version: 'original', live: 'not-checked' },
      match: 'submitted',
    });
    await Promise.resolve();
    await app.fixture.whenStable();
    http.match(base + '/visual').forEach((req) => req.flush({ jpeg: '', boxes: [], cropped: false, omitted: false }));
    // Refreshed reload triggers discover/reviews/publications
    discover(true).flush(page);
    reviews();
    http
      .expectOne(base + '/publications?type=page&id=42')
      .flush({ publications: [{ publicationId: 'pending-pub', item, state: 'published', version: 'original' }] });
    await app.fixture.whenStable();
    http.match(base + '/visual').forEach((req) => req.flush({ jpeg: '', boxes: [], cropped: false, omitted: false }));
    expect(instance.workflowBusy()).toBe(false);
    expect(instance.canLeave()).toBe(true);
  });
});
