// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsService } from '@services/marketing-os.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsArtifactsComponent } from './marketing-os-artifacts.component';

describe('Marketing OS artifacts', () => {
  const base = '/api/marketing-os/projects/example';
  const id = 'example-document-001';
  const deckId = '00000000-0000-4000-8000-000000000001';
  const documentPath = '/artifacts/' + id;
  const content = base + documentPath + '/content';
  const deckPath = base + '/brand-decks/' + deckId;
  const artifact = { id, kind: 'document', title: 'Launch notes', canEdit: true, currentVersion: 3 };
  const outline = {
    audience: 'Maintainers',
    slides: [
      { heading: 'Launch', points: [], takeaway: 'Join us' },
      { heading: 'Dates', points: [], layout: 'table', table: { columns: ['Event', 'Date'], rows: [['Forum', 'June']] } },
      { heading: 'Comments', points: [], layout: 'quote', quote: { text: 'Welcome', by: 'Host' } },
    ],
  };
  let http: HttpTestingController;
  let workspace: MarketingOsService;
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;
  const find = (name: string) => root().querySelector<HTMLButtonElement>('[data-testid="marketing-os-' + name + '"] button');
  const click = (name: string) => {
    find(name)!.click();
    harness.detectChanges();
  };
  const type = (value: string, selector = 'textarea') => {
    const element = root().querySelector<HTMLInputElement>(selector)!;
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
  };
  const start = async (path: string, role = 'marketing_admin', features = { documents: true, brandDecks: true, creativeWork: true }) => {
    workspace.open('example');
    http.expectOne(base + '/session').flush({ role, project: { uid: 'example' }, features }, { headers: { 'MOS-Account': 'sample-grant' } });
    harness = await RouterTestingHarness.create(path + '?project=example');
  };
  const openDocument = async (canEdit = true) => {
    await start(documentPath);
    http.expectOne(base + documentPath).flush({ artifact: { ...artifact, canEdit } });
    http.expectOne(content).flush({
      artifactId: id,
      kind: 'document',
      version: { number: 3 },
      content: { markdown: '**Text** <iframe src="https://example.org"></iframe> ![image](https://example.org/image)' },
    });
    harness.detectChanges();
  };

  beforeEach(() => {
    const detail = {
      component: MarketingOsArtifactsComponent,
      canDeactivate: [(component: MarketingOsArtifactsComponent) => component.canLeave()],
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'artifacts', component: MarketingOsArtifactsComponent },
          { path: 'artifacts/:artifactId', ...detail },
          { path: 'presentations/:deckId', ...detail },
        ]),
      ],
    });
    workspace = TestBed.inject(MarketingOsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('shows empty collections when both reads succeed without results', async () => {
    await start('/artifacts');
    http.expectOne(base + '/artifacts').flush({ artifacts: [], nextCursor: null });
    http.expectOne(base + '/creative-work').flush({ work: [], more: false, unavailable: [] });
    harness.detectChanges();
    expect(root().textContent).toContain('Your saved documents will appear here.');
    expect(root().textContent).toContain('No presentations in your recent work.');
  });

  it('keeps documents available when presentations fail and ignores unrelated work', async () => {
    await start('/artifacts');
    http.expectOne(base + '/artifacts').flush({ artifacts: [artifact], nextCursor: null });
    http.expectOne(base + '/creative-work').flush({ work: [], unavailable: ['deck'], more: false });
    harness.detectChanges();
    expect(root().textContent).toContain('Couldn’t load presentations');
    expect(root().querySelector('a')?.getAttribute('href')).toBe(documentPath + '?project=example');
    click('presentations-retry');
    http.expectOne(base + '/creative-work').flush({
      work: [
        { kind: 'report', title: 'Unrelated' },
        { kind: 'deck', id: deckId, title: 'Launch', revision: 1 },
      ],
      unavailable: [],
      more: false,
    });
    harness.detectChanges();
    expect(root().textContent).not.toContain('Unrelated');
    expect(root().querySelectorAll('a')[1].getAttribute('href')).toBe('/presentations/' + deckId + '?project=example');
  });

  it('renders restricted Markdown and respects the document permission', async () => {
    await openDocument(false);
    const masked = root().querySelector('strong')?.closest('[data-dd-privacy="mask"]');
    expect(masked?.getAttribute('data-dd-action-name')).toBe('Marketing OS documents and presentations');
    expect(root().querySelector('strong')?.textContent).toBe('Text');
    expect(root().querySelector('iframe, img')).toBeNull();
    expect(find('artifact-edit')).toBeNull();
    expect(root().textContent).toContain('View only');
  });

  it.each([
    [false, false, 'Files', '/files'],
    [true, false, 'Documents and presentations', '/artifacts'],
    [false, true, 'Documents and presentations', '/artifacts'],
  ] as const)('returns to an available page for documents=%s and creativeWork=%s', async (documents, creativeWork, label, path) => {
    await start('/presentations/' + deckId, 'marketing_admin', { brandDecks: true, documents, creativeWork });
    http.expectOne(deckPath).flush({ revision: { deckId, number: 7, outline } });
    harness.detectChanges();
    const back = root().querySelector('[data-testid="marketing-os-artifacts-back"] a');
    expect(back?.textContent?.trim()).toBe(label);
    expect(back?.getAttribute('href')).toBe(path + '?project=example');
  });

  it('refuses a viewer’s direct presentation link before reading its content', async () => {
    await start('/presentations/' + deckId, 'viewer');
    expect(root().querySelector('[role="alert"]')).toBeTruthy();
    http.expectNone(deckPath);
  });

  it('keeps unsaved document edits when a same-grant recheck explicitly disables an omitted flag', async () => {
    await openDocument();
    click('artifact-edit');
    type('Unsaved launch notes');
    workspace.checkAccess();
    const session = workspace.session()!;
    http.expectOne(base + '/session').flush({ ...session, features: { ...session.features, files: false } }, { headers: { 'MOS-Account': 'sample-grant' } });
    harness.detectChanges();
    expect(root().querySelector('textarea')?.value).toBe('Unsaved launch notes');
    expect(find('artifact-save')?.disabled).toBe(false);
    http.expectNone(base + '/session');
  });

  it('saves against the loaded version and reuses the key after a lost response', async () => {
    await openDocument();
    click('artifact-edit');
    expect(find('artifact-save')?.disabled).toBe(true);
    type('A revised draft');
    click('artifact-preview');
    expect(root().textContent).toContain('A revised draft');
    click('artifact-save');
    const first = http.expectOne({ method: 'PUT', url: content });
    expect(first.request.headers.get('If-Match')).toBe('"3"');
    expect(first.request.headers.get('MOS-Account')).toBe('sample-grant');
    const key = first.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();
    expect(first.request.body).toEqual({ content: { markdown: 'A revised draft' } });
    expect(find('artifact-save')?.disabled).toBe(true);
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    click('artifact-save');
    const retry = http.expectOne(content);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush({ artifact: { ...artifact, currentVersion: 4 }, version: { number: 4 } });
    harness.detectChanges();
    expect(root().textContent).toContain('Version 4');
    expect(root().textContent).toContain('Saved');
    expect(root().querySelector('textarea')).toBeNull();
  });

  it('keeps stale text, blocks resubmission and asks before switching IDs', async () => {
    await openDocument();
    click('artifact-edit');
    type('Unsaved wording');
    click('artifact-save');
    http.expectOne(content).flush({ code: 'ARTIFACT_VERSION_CONFLICT' }, { status: 412, statusText: 'Conflict' });
    harness.detectChanges();
    expect(find('artifact-save')).toBeNull();
    expect(root().querySelector('textarea')?.value).toBe('Unsaved wording');
    const switching = TestBed.inject(Router).navigateByUrl('/artifacts/example-document-002');
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    await vi.waitFor(() => expect(overlay.querySelector('[data-testid="marketing-os-artifact-keep"] button')).toBeTruthy());
    overlay.querySelector<HTMLButtonElement>('[data-testid="marketing-os-artifact-keep"] button')!.click();
    expect(await switching).toBe(false);
    expect(root().querySelector('textarea')?.value).toBe('Unsaved wording');
    workspace.close();
    harness.detectChanges();
    expect(root().querySelector('textarea')).toBeNull();
  });

  it('returns to an incomplete slide before saving and shows the accepted revision', async () => {
    await start('/presentations/' + deckId);
    http.expectOne(deckPath).flush({ revision: { deckId, number: 7, outline } });
    harness.detectChanges();
    click('artifact-edit');
    type('', 'input');
    click('slide-next');
    click('artifact-save');
    http.expectNone(deckPath + '/revisions');
    expect(root().textContent).toContain('Slide 1 of 3');
    type('Revised launch', 'input');
    click('artifact-save');
    const save = http.expectOne(deckPath + '/revisions');
    expect(save.request.body.outline.slides[0].heading).toBe('Revised launch');
    save.flush({ revision: { deckId, number: 8, outline: save.request.body.outline } });
    harness.detectChanges();
    expect(root().querySelector('h1')?.textContent).toBe('Revised launch');
    expect(root().textContent).toContain('Version 8');
    expect(root().querySelector('input')).toBeNull();
  });

  it('version-checks the full outline, preserves untouched layouts and retains a conflicting slide edit', async () => {
    await start('/presentations/' + deckId);
    http.expectOne(deckPath).flush({ revision: { deckId, number: 7, outline } });
    harness.detectChanges();
    click('slide-next');
    click('artifact-edit');
    type('July', 'tbody td:last-child input');
    click('artifact-save');
    const save = http.expectOne({ method: 'POST', url: deckPath + '/revisions' });
    const copy = structuredClone(outline);
    copy.slides[1].table!.rows[0][1] = 'July';
    expect(save.request.body).toEqual({ requestId: expect.any(String), from: 7, keepsParts: true, outline: copy });
    save.flush({ code: 'DECK_CHANGED' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(find('artifact-save')).toBeNull();
    expect(root().querySelector<HTMLInputElement>('tbody td:last-child input')?.value).toBe('July');
    expect(root().textContent).toContain('Open latest version');
  });
});
