// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { Router } from '@angular/router';
import { MKTG_DOCUMENT_TYPES, MKTG_RUN_POLL, VISIBILITY_POLL_WAKE_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import { MktgDocumentDetailResponse, MktgDocumentsResponse, MktgRevisionResponse } from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import {
  BRAND_KIT,
  detail,
  expectContentColumn,
  expectTitleCardRunAgain,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  OLDER,
  progressReader,
  PROJECT,
  query,
  render,
  resolveBrandKit,
  RESTORED,
  revision,
  revisionResponse,
  settle,
  setUpDocumentView,
  slidesExport,
  started,
  store,
  useFrameworkRevision,
  viewer,
  dialog,
  projectLookup,
} from './mktg-document-view.spec-helper';
import { mktgCommentFixture } from '@shared/testing/mktg-comments-test-service';
import { brandKitReportV2RulesFixture } from '@lfx-one/shared/utils/__fixtures__/brand-kit-report-v2-rules.fixture';
import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';

describe('MktgDocumentViewComponent', () => {
  setUpDocumentView();

  function mockNineRevisionHistory(currentNumber = 2): MktgDocumentDetailResponse {
    const revisions = Array.from({ length: 9 }, (_, index) =>
      revision(9 - index, {
        latest: 9 - index === currentNumber,
        author: { name: 'The writer' },
      })
    );
    const current = revisions.find((entry) => entry.latest);
    if (!current) throw new Error('Synthetic history requires a current revision');
    const history: MktgDocumentDetailResponse = {
      ...detail,
      revisions,
      current: {
        revisionId: current.id,
        changedAt: '2026-10-14T12:00:00.000Z',
        changedBy: { name: 'The selector' },
      },
    };
    store.getDocument.mockImplementation((project: string) => of({ ...history, project }));
    store.getRevision.mockImplementation((project: string, _agent: string, _document: string, id: string) => {
      const selected = revisions.find((entry) => entry.id === id);
      if (!selected) return throwError(() => new HttpErrorResponse({ status: 404 }));
      return of({ ...history, project, revision: selected, markdown: `# Revision ${selected.number}\n`, sidecar: null });
    });
    return history;
  }

  it.each(['/project/mktg-os-agents', '/foundation/mktg-os-agents'])('keeps fixed parents in its %s host without revision/type state', async (host) => {
    await render(`${host}/documents/brand-kit/living?type=brand-kit&revision=${LATEST.id}`);
    expect(query('mktg-breadcrumb-link-0')?.getAttribute('href')).toBe(`${host}?project=testorbit`);
    expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).toBe(`${host}/families/positioning-brand?project=testorbit`);
    expect(query('mktg-breadcrumb-current')?.textContent).toContain('Brand Kit');
  });

  it.each([
    { name: 'The writer', latest: true },
    { name: '', latest: true },
    { name: 'The writer', latest: false },
    { name: '', latest: false },
  ])('keeps revision labels concise regardless of stored attribution for %j', async ({ name, latest }) => {
    const current = { ...LATEST, latest, origin: 'revised' as const, commentCount: 1, author: { name: name || null } };
    store.getRevision.mockReturnValue(of({ ...detail, revisions: [current, { ...OLDER, latest: !latest }], revision: current, markdown: '# Current' }));
    await render('/documents/brand-kit/living');
    const row = query('mktg-document-view-revision-label-2')?.textContent;
    expect(row).toBe(`v2 · Draft · 13 Oct${latest ? ' · Current' : ''}`);
    expect(query('mktg-document-view-revision-label-1')?.textContent).toBe(`v1 · Draft · 13 Oct${latest ? '' : ' · Current'}`);
  });

  it.each([
    { name: 'The selector', opened: LATEST },
    { name: '', opened: LATEST },
    { name: 'The selector', opened: OLDER },
  ])('omits current-since details regardless of selector or open revision: %j', async ({ name, opened }) => {
    store.getRevision.mockReturnValue(
      of({
        ...revisionResponse(opened),
        current: {
          revisionId: LATEST.id,
          changedAt: '2026-10-14T12:00:00.000Z',
          changedBy: { name: name || null },
        },
      })
    );
    await render(`/documents/brand-kit/living?revision=${opened.id}`);
    expect(query('mktg-document-view-current-since-2')).toBeNull();
    expect(query('mktg-document-view-current-2')?.textContent).toBe('Current');
    expect(query('mktg-document-view-current-since-1')).toBeNull();
  });

  it('keeps the AEO/GEO crumb plain on an unparseable report date without throwing', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === 'aeo-geo');
    if (!type) throw new Error('Synthetic AEO/GEO document type missing');
    const response = { ...revisionResponse(LATEST), type };
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render('/project/mktg-os-agents/documents/aeo-geo/living?project=proj-1');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    component['view'].set({ ...response, revision: { ...LATEST, createdAt: 'not-a-date' } });
    expect(() => component['breadcrumbPage']()).not.toThrow();
    expect(component['breadcrumbPage']()).toEqual(expect.objectContaining({ kind: 'asset', label: type.itemLabel }));
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('AEO/GEO report');
  });

  it.each(['writing', 'questions', 'storing', 'failed'] as const)('keeps Run again in the loaded kit header during a %s run', async (state) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const run = started(state);
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run] }));
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), runs: [run], sidecar: kitSidecar() }));
    await render('/documents/brand-kit/living');
    expect(!!query('mktg-document-view-run')).toBe(state === 'failed');
    const action = expectTitleCardRunAgain();
    const explanation = query('brand-kit-web-view-approval-required');
    if (!explanation) throw new Error('Missing draft export explanation');
    expect(action.compareDocumentPosition(explanation) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(action.getAttribute('href')).toBe('/mktg-os-agents/brand-kit?project=testorbit&mode=new');
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
  });

  it('offers the open non-current revision inside Revisions without moving content tabs or the breadcrumb action order', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(OLDER), sidecar: kitSidecar() }));
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);

    expect(store.getDocument).not.toHaveBeenCalled();
    expect(store.getRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', OLDER.id, false);
    expect(query('mktg-document-view-version')?.textContent).toContain('v1');
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(2);
    expect(query('mktg-document-view-viewed-make-current')).not.toBeNull();
    expect(query('mktg-document-view-viewed-make-current')?.textContent).toContain('Make current');
    const openLink = query('mktg-document-view-open-2');
    const runAgain = expectTitleCardRunAgain();
    if (!openLink) throw new Error('Missing open-revision link fixture');
    expect(runAgain.compareDocumentPosition(openLink) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    const focusable = Array.from(harness.routeNativeElement?.querySelectorAll<HTMLElement>('a[href], button, [tabindex]') ?? []).filter(
      (element) => element.tabIndex >= 0 && !element.hasAttribute('disabled')
    );
    const navigationLink = query('mktg-breadcrumb-link-1');
    if (!navigationLink) throw new Error('Missing shared parent breadcrumb');
    expect(focusable[focusable.indexOf(navigationLink) + 1]).toBe(runAgain);
    const restoreCurrent = query('mktg-document-view-viewed-make-current');
    expect(query('mktg-document-view-revisions')?.contains(restoreCurrent)).toBe(true);
    expect(query('mktg-document-view-content')?.contains(restoreCurrent)).toBe(false);
    expect(query('mktg-document-view-hash')).toBeNull();
    expect(Array.from(query('mktg-document-view-about')?.querySelectorAll('dt') ?? [], (term) => term.textContent)).toEqual(['Agent', 'Stored']);
  });

  it('moves Make current guidance from the footnote to an accessible hover and focus tooltip', async () => {
    await render('/documents/brand-kit/living');
    const button = query('mktg-document-view-restore-1');
    if (!button) throw new Error('Missing historical revision action');
    const hint = 'Agents read the current version. Nothing is added or deleted.';
    const description = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(description?.classList.contains('sr-only')).toBe(true);
    expect(description?.textContent).toBe(hint);
    expect(query('mktg-document-view-revisions')?.textContent).not.toContain('Make current selects');
    for (const [show, hide] of [
      ['mouseenter', 'mouseleave'],
      ['focus', 'blur'],
    ]) {
      button.dispatchEvent(new Event(show));
      await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(hint));
      button.dispatchEvent(new Event(hide));
      await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')).toBeNull());
    }
  });

  it.each([undefined, 'voice'])('keeps the reader tab or pinned chapter %s when a kit redraft lands', async (pinnedTab) => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    await render('/documents/brand-kit/living?tab=color');
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    if (!panel) throw new Error('Missing synthetic comments panel');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const id = `000003-${'c'.repeat(64)}`;
    panel.ready.emit({ agentKey: 'brand-kit', documentId: 'living', revisionId: id, tab: pinnedTab });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/mktg-os-agents', 'documents', 'brand-kit', 'living'], {
      queryParams: expect.objectContaining({ revision: id, tab: pinnedTab ?? 'color' }),
    });
    expect(store.approveRevision).not.toHaveBeenCalled();
    expect(store.restoreRevision).not.toHaveBeenCalled();
  });

  it('clears comments while a different historical revision is still loading', async () => {
    useFrameworkRevision();
    const select = vi.spyOn(TestBed.inject(MktgDocumentCommentsService), 'select');
    await render('/documents/foundation-message/living');
    store.getRevision.mockReturnValue(NEVER);
    await TestBed.inject(Router).navigateByUrl('/documents/foundation-message/living?revision=' + OLDER.id);
    await settle();
    expect(query('mktg-comments-panel')).toBeNull();
    expect(select).toHaveBeenLastCalledWith(null);
  });

  it('reveals About once both reads answer, with natural Comments and no settled-empty downstream slot', async () => {
    useFrameworkRevision();
    const loading = signal(true);
    const commentsService = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(commentsService, 'loading').mockImplementation(loading);
    vi.spyOn(commentsService, 'loaded').mockImplementation(() => !loading());
    vi.spyOn(commentsService, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    vi.spyOn(commentsService, 'threads').mockReturnValue([
      mktgCommentFixture({ id: 'synthetic-first-comment', revisionId: LATEST.id, text: 'Shorten the synthetic positioning.' }),
      mktgCommentFixture({ id: 'synthetic-second-comment', revisionId: LATEST.id, text: 'Clarify the synthetic proof.' }),
    ]);
    const listing = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(listing);
    await render('/documents/foundation-message/living');
    const comments = query('mktg-comments-panel');
    const downstream = query('mktg-downstream-card');
    const about = query('mktg-document-view-about');
    const railOrder = () =>
      Array.from(about?.parentElement?.children ?? [])
        .filter((card) => card.tagName !== 'LFX-MKTG-SKELETON')
        .map((card) => card.getAttribute('data-testid') ?? card.tagName);
    const downstreamHost = about?.parentElement?.querySelector('lfx-mktg-downstream');
    const order = ['LFX-MKTG-COMMENTS-PANEL', 'mktg-document-view-revisions', 'LFX-MKTG-DOWNSTREAM', 'mktg-document-view-about'];
    expect(railOrder()).toEqual(order);
    expect(Array.from(about?.parentElement?.children ?? []).map((card) => card.getAttribute('data-testid') ?? card.tagName)).toEqual([
      'mktg-document-view-comments-skeleton',
      'LFX-MKTG-COMMENTS-PANEL',
      'mktg-document-view-revisions',
      'mktg-document-view-downstream-skeleton',
      'LFX-MKTG-DOWNSTREAM',
      'mktg-document-view-about-skeleton',
      'mktg-document-view-about',
    ]);
    expect(about?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-comments-skeleton')?.querySelectorAll('[data-testid="mktg-skeleton-row"]')).toHaveLength(2);
    expect(query('mktg-document-view-downstream-skeleton')?.querySelectorAll('[data-testid="mktg-skeleton-row"]')).toHaveLength(2);
    expect(query('mktg-document-view-about-skeleton')?.querySelectorAll('[data-testid="mktg-skeleton-row"]')).toHaveLength(2);
    listing.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(about?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-downstream-skeleton')).not.toBeNull();
    expect(query('mktg-downstream-card')).toBeNull();
    expect(downstreamHost?.children).toHaveLength(0);
    loading.set(false);
    await settle();
    expect(comments?.querySelectorAll('[data-testid="mktg-comment-thread"]')).toHaveLength(2);
    expect(query('mktg-comments-send')).not.toBeNull();
    expect(railOrder()).toEqual(order);
    expect(query('mktg-comments-panel')).toBe(comments);
    expect(downstream).not.toBeNull(); // Pending content existed until its read answered.
    expect(query('mktg-downstream-card')).toBeNull();
    expect(downstreamHost?.children).toHaveLength(0);
    expect(downstreamHost?.textContent?.trim()).toBe('');
    expect(downstreamHost?.classList.contains('empty:hidden')).toBe(true);
    expect(downstreamHost?.className).not.toContain('min-h-');
    expect(query('mktg-document-view-about')).toBe(about);
    expect(about?.classList.contains('hidden')).toBe(false);
    expect(comments?.className).not.toContain('h-96');
    expect(comments?.className).not.toContain('max-h-');
    expect(comments?.classList.contains('overflow-y-auto')).toBe(false);

    expect(query('mktg-document-view-comments-skeleton')).toBeNull();
    expect(query('mktg-document-view-downstream-skeleton')).toBeNull();
    expect(query('mktg-document-view-about-skeleton')).toBeNull();
    expect(query('mktg-downstream-empty')).toBeNull();
    expect(query('mktg-comments-loading')).toBeNull();
    expect(query('mktg-downstream-loading')).toBeNull();
  });

  it('renders the framework with its report and revision-scoped Comments sidebar', async () => {
    useFrameworkRevision();
    const selectComments = vi.spyOn(TestBed.inject(MktgDocumentCommentsService), 'select');

    await render('/documents/foundation-message/living');

    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit Messaging framework');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-framework-view-title')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent).toContain('v2');
    const runAgain = expectTitleCardRunAgain();
    const exportAction = query('mktg-framework-view-export-slides');
    if (!exportAction) throw new Error('Missing framework export');
    expect(runAgain.compareDocumentPosition(exportAction) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(runAgain.getAttribute('href')).toBe(
      '/mktg-os-agents/' + MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'foundation-message')?.catalogAgentId + '?project=testorbit&mode=new'
    );
    expect(query('mktg-framework-view-tagline')?.textContent).toContain('Release, open.');
    expect(query('mktg-framework-view-goal-adoption')?.textContent).toContain('Adoption');
    expect(query('mktg-framework-view-goals')?.tagName).toBe('TABLE');
    expectContentColumn('mktg-framework-view');
    expect(query('mktg-document-view-revisions')?.parentElement?.querySelector('lfx-mktg-downstream')).not.toBeNull();
    expect(query('mktg-comments-panel')).not.toBeNull();
    expect(query('mktg-comments-panel')?.closest('[aria-label="Revision details"]')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('[aria-label="Document content"]')?.parentElement?.className).toContain('@[800px]:grid-cols');
    expect(selectComments).toHaveBeenLastCalledWith({ projectUid: PROJECT.uid, agentKey: 'foundation-message', documentId: 'living', revisionId: LATEST.id });

    harness.routeNativeElement?.querySelector<HTMLButtonElement>('[data-testid="mktg-framework-view-tab-sources"]')?.click();
    await settle();
    expect(query('mktg-framework-view-gaps')?.textContent).toContain('No member count.');
    expect(query('mktg-framework-view-sources-read')?.textContent).toContain('testorbit.example.org');
    // The revisions panel is as built: open and restore any other revision.
    expect(query('mktg-document-view-revisions')).not.toBeNull();
    // Download PDF prints the framework in the LF look: the project has no Brand Kit.
    expect(resolveBrandKit).toHaveBeenCalledWith('proj-1');
    expect(query('mktg-framework-view-download-pdf')?.querySelector('button')?.disabled).toBe(false);
    expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.disabled).toBe(false);
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'foundation-message', documentId: 'living' });
    expect(query('mktg-framework-view-print')?.className).toContain('lfx-framework-print-only');
    expect(query('mktg-framework-print')?.getAttribute('data-brand')).toBe('lf');
    expect(query('mktg-framework-print-version')?.textContent).toContain('V2.0');
  });

  it('keeps expanded Show all and the selected FAQ tab through two polls and a focus re-read', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const history = mockNineRevisionHistory();
    const faq = faqResponse();
    const revisions = history.revisions.map((entry) => revision(entry.number, { ...entry, format: 'json' }));
    const selected = revisions[0];
    if (!selected) throw new Error('Missing synthetic revision');
    store.getDocument.mockReturnValue(of({ ...detail, type: faq.type, revisions }));
    store.getRevision.mockReturnValue(of({ ...faq, revisions, revision: selected }));
    await render(`/documents/faq/living?revision=${selected.id}`);
    query('mktg-document-view-show-all-revisions')?.click();
    query('mktg-faq-view-tab-sources')?.click();
    await settle();
    const tab = query('mktg-faq-view-tab-sources');
    if (!tab) throw new Error('Missing synthetic FAQ tab');
    tab.focus();
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    component?.['notice'].set('Synthetic retained reader notice');
    component?.['restoreNotice'].set('Synthetic retained restore notice');
    document.documentElement.scrollTop = 120;
    // An open remote revision polls metadata only; its body and unsent choices stay pinned.
    const bodyReads = store.getRevision.mock.calls.length;
    const reads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2 * MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThanOrEqual(reads + 2);
    const afterPolls = store.getDocument.mock.calls.length;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThan(afterPolls);
    expect(store.getRevision).toHaveBeenCalledTimes(bodyReads);
    component?.['onRefreshProgress']();
    await settle();
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(9);
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('true');
    expect(query('mktg-faq-view-tab-sources')).toBe(tab);
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab);
    expect(document.documentElement.scrollTop).toBe(120);
    expect(component?.['notice']()).toBe('Synthetic retained reader notice');
    expect(component?.['restoreNotice']()).toBe('Synthetic retained restore notice');
    document.documentElement.scrollTop = 0;
  });

  it.each([1, 2, 3, 4])('shows all %i revisions without a disclosure when history fits the cap', async (count) => {
    const revisions = Array.from({ length: count }, (_, index) => revision(count - index, { latest: index === 0 }));
    store.getRevision.mockReturnValue(of({ ...detail, revisions, revision: revisions[0], markdown: '# Selected revision' }));
    await render(`/documents/brand-kit/living?revision=${revisions[0].id}`);
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(count);
    expect(query('mktg-document-view-show-all-revisions')).toBeNull();
  });

  it('shows four of five revisions until the user expands in place', async () => {
    const revisions = Array.from({ length: 5 }, (_, index) => revision(5 - index, { latest: index === 0 }));
    store.getRevision.mockReturnValue(of({ ...detail, revisions, revision: revisions[0], markdown: '# Selected revision' }));
    await render(`/documents/brand-kit/living?revision=${revisions[0].id}`);
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(4);
    expect(query('mktg-document-view-show-all-revisions')?.textContent).toContain('Show all 5');
    query('mktg-document-view-show-all-revisions')?.click();
    await settle();
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(5);
    expect(store.getRevision).toHaveBeenCalledTimes(1);
  });

  it.each(['faq', 'foundation-message', 'boilerplates', 'brand-kit', 'icp'] as const)(
    'shows a plain error for unreadable %s JSON, never the stored bytes',
    async (key) => {
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === key);
      if (!type) throw new Error('Missing document type');
      const selected = revision(2, { format: 'json' });
      const text = '{"unexpected":"synthetic source text"}';
      store.getRevision.mockReturnValue(of({ ...revisionResponse(selected), type, markdown: text }));
      await render(`/documents/${key}/living?revision=${selected.id}`);
      expect(query('mktg-document-view-unreadable-json')?.textContent).toContain('This revision could not be displayed. Revision 2.');
      expect(harness.routeNativeElement?.textContent).not.toContain(text);
      expect(harness.routeNativeElement?.querySelector('pre, lfx-markdown-renderer')).toBeNull();
    }
  );

  function faqResponse(): MktgRevisionResponse {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'faq');
    if (!type) throw new Error('Missing FAQ type');
    const selected = revision(2, { format: 'json', latest: true });
    return { ...revisionResponse(selected), type, markdown: JSON.stringify({ faq: [['About', [['What is it?', 'Open collaboration.', 'Docs']]]] }) };
  }

  it('enables FAQ comments with stored label content in the shared document scope', async () => {
    const response = faqResponse();
    store.getRevision.mockReturnValue(of(response));
    const comments = TestBed.inject(MktgDocumentCommentsService);
    const select = vi.spyOn(comments, 'select');
    const label = vi.spyOn(comments, 'setLabelContent');
    await render(`/documents/faq/living?revision=${response.revision.id}`);
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ agentKey: 'faq', revisionId: response.revision.id }));
    expect(label).toHaveBeenCalledWith(JSON.parse(response.markdown));
    expect(harness.routeNativeElement?.querySelectorAll('lfx-mktg-field-comments')).toHaveLength(1);
    expect(query('mktg-comments-panel')).not.toBeNull();
  });

  it('keeps the open-gaps header when a Brand Kit report has a failed source beside its conflicts', async () => {
    const kit = brandKitTestRevision();
    kit.report = brandKitReportV2RulesFixture();
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type: BRAND_KIT, sidecar: kitSidecar(kit) }));
    dialog.open.mockReturnValue({ onClose: NEVER, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(MktgApproveGapsDialogComponent, expect.objectContaining({ header: 'Approve with open gaps?' }));
  });

  it('approves a Brand Kit directly when its v2 report has no failed source, gap, conflict or LF-reference rule', async () => {
    const kit = brandKitTestRevision();
    kit.report = { ...kit.report, version: 2, color_conflicts: [], rules: [{ path: 'chapters.voice', basis: 'project' }] };
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type: BRAND_KIT, sidecar: kitSidecar(kit) }));
    store.approveRevision.mockReturnValue(NEVER);
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(store.approveRevision).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, 'brand-kit', 'living', LATEST.id, { expectedCurrentId: LATEST.id });
  });

  it('allows another approval attempt after the gaps dialog is dismissed', async () => {
    const report = { sources_read: ['Docs'], sources_failed: [], gaps: ['Missing evidence'], notes: '' };
    store.getRevision.mockReturnValue(of({ ...faqResponse(), sidecar: { report } }));
    store.approveRevision.mockReturnValue(NEVER);
    const dismissed = new Subject<void>();
    const closed = new Subject<boolean>();
    dialog.open
      .mockReturnValueOnce({ onClose: NEVER, onDestroy: dismissed, close: vi.fn() })
      .mockReturnValueOnce({ onClose: closed, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    const approve = query('mktg-document-view-approve')?.querySelector('button');
    approve?.click();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    dismissed.next();
    expect(store.approveRevision).not.toHaveBeenCalled();
    approve?.click();
    expect(dialog.open).toHaveBeenCalledTimes(2);
    // Another writer's selection is merged in behind the open dialog: confirming still sends what the reader reviewed.
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const viewed = component['view']();
    if (!viewed) throw new Error('Missing synthetic FAQ view');
    const moved = {
      ...viewed,
      revisions: viewed.revisions.map((entry) => ({ ...entry, latest: entry.id === OLDER.id })),
      current: { revisionId: OLDER.id, changedAt: '2026-10-29T12:50:00Z', changedBy: null },
    };
    progressReader().observed.emit({ detail: moved, view: moved });
    await settle();
    expect(component['view']()?.current?.revisionId).toBe(OLDER.id);
    closed.next(true);
    expect(store.approveRevision).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, 'faq', 'living', LATEST.id, { expectedCurrentId: LATEST.id });
  });

  it('clears the conflict on revision navigation and ignores a late conflict detail response', async () => {
    const response = faqResponse();
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render('/documents/faq/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(component['view']()?.type.agentKey).toBe('faq');
    const pending = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(pending);
    store.approveRevision.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              code: 'MKTG_APPROVED_CURRENT_CHANGED',
              current: { revisionId: OLDER.id, number: 1, approvedBy: null, approvedAt: null, selectedBy: null, selectedAt: null },
            },
          })
      )
    );
    component['onApprove']();
    await settle();
    // No approval is reported for the current, so the notice claims none.
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(
      'Someone just changed the current version. Check it before you switch.'
    );
    expect(query('mktg-document-view-current-conflict-open')?.textContent?.trim()).toBe('Open the latest version');
    expect(query('mktg-document-view-current-conflict-open')?.getAttribute('href')).toContain(`revision=${OLDER.id}`);
    store.getRevision.mockReturnValue(of({ ...response, revision: OLDER }));
    query('mktg-document-view-current-conflict-open')?.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    pending.next(response);
    pending.complete();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    expect(component['view']()?.revision.id).toBe(OLDER.id);
  });

  it.each([
    ['approve', 'complete'],
    ['approve', 'error'],
    ['restore', 'complete'],
    ['restore', 'error'],
  ] as const)('blocks both writes while %s is pending and enables them after %s finalizes', async (first, ending) => {
    const draft = revision(3, { format: 'json' });
    const response = { ...faqResponse(), revision: draft, revisions: [draft, LATEST, OLDER] };
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store[first === 'approve' ? 'approveRevision' : 'restoreRevision'].mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${draft.id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const approve = query('mktg-document-view-approve')?.querySelector('button');
    const viewedMakeCurrent = query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null;
    const row = query('mktg-document-view-restore-1') as HTMLButtonElement | null;
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(false);
    (first === 'approve' ? approve : viewedMakeCurrent)?.click();
    await settle();
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(true);
    component['onApprove']();
    component['onRestore'](OLDER);
    expect(store.approveRevision).toHaveBeenCalledTimes(first === 'approve' ? 1 : 0);
    expect(store.restoreRevision).toHaveBeenCalledTimes(first === 'restore' ? 1 : 0);
    if (ending === 'error') {
      pending.error(new HttpErrorResponse({ status: 500 }));
    } else {
      pending.complete();
    }
    await settle();
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(false);
  });

  it.each(['brand-kit', 'foundation-message'] as const)(
    'keeps %s selected tab, expanded history, composer text and focus through two progress polls',
    async (agentKey) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      if (agentKey === 'foundation-message') useFrameworkRevision();
      else store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), revision: { ...LATEST, format: 'json' }, sidecar: kitSidecar() }));
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({ projectUid: PROJECT.uid, agentKey, documentId: 'living', revisionId: LATEST.id });
      await render(`/documents/${agentKey}/living`);
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic loaded asset');
      const revisions = Array.from({ length: 9 }, (_, index) => revision(9 - index, { latest: 9 - index === 2 }));
      const response = { ...loaded, revisions, runs: [{ ...started('writing'), agentKey }] };
      store.getDocument.mockImplementation(() => of(structuredClone(response)));
      store.getRevision.mockImplementation(() => of(structuredClone(response)));
      component['onRefreshProgress']();
      await settle();
      const tabId = agentKey === 'brand-kit' ? 'brand-kit-web-view-tab-voice' : 'mktg-framework-view-tab-numbers';
      query(tabId)?.click();
      await settle();
      query('mktg-document-view-show-all-revisions')?.click();
      await settle();
      const field = query(`mktg-field-comments-${agentKey === 'brand-kit' ? 'chapters.voice.line' : 'nums[0]'}`);
      field?.querySelector<HTMLButtonElement>('[data-testid="mktg-field-comment-open"] button')?.click();
      await settle();
      const textarea = field?.querySelector('textarea');
      if (!textarea) throw new Error('Missing selected-tab composer');
      textarea.value = 'Synthetic text being typed while progress refreshes.';
      textarea.dispatchEvent(new Event('input'));
      textarea.focus();
      await settle();
      const selectedTab = query(tabId);
      const card = query('mktg-document-view-revisions');
      const reads = store.getDocument.mock.calls.length;
      for (let cycle = 0; cycle < 2; cycle++) {
        await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
        await settle();
        expect(store.getDocument.mock.calls.length).toBeGreaterThan(reads + cycle);
        expect(query(tabId)).toBe(selectedTab);
        expect(selectedTab?.getAttribute('aria-selected')).toBe('true');
        expect(TestBed.inject(Router).url).toContain(agentKey === 'brand-kit' ? 'tab=voice' : 'tab=numbers');
        expect(query('mktg-document-view-revisions')).toBe(card);
        expect(card?.querySelectorAll('ol > li')).toHaveLength(9);
        expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('true');
        expect(field?.querySelector('textarea')).toBe(textarea);
        expect(textarea.value).toBe('Synthetic text being typed while progress refreshes.');
        expect(document.activeElement).toBe(textarea);
        expect(query('mktg-document-view-content')?.classList.contains('hidden')).toBe(false);
      }
    }
  );

  it.each(['produced', 'approved'])('picks up v4 %s while preserving the approved v3 body', async (event) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const viewed = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [viewed],
      current: { revisionId: viewed.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: viewed.id, number: viewed.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval, markdown: '# Approved v3', sidecar: null }));
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const reads = store.getRevision.mock.calls.length;
    const next = revision(4, { latest: true, author: { name: 'Synthetic writer' }, approval: event === 'approved' ? approval : null });
    metadata = {
      ...metadata,
      revisions: [next, { ...viewed, latest: false }],
      current: { revisionId: next.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: event === 'approved' ? { revisionId: next.id, number: next.number } : null,
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-revision-4')).not.toBeNull();
    expect(query('mktg-document-view-current-4')).not.toBeNull();
    if (event === 'approved') expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v4, approved by Synthetic reviewer');
    else expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
    expect(query('mktg-document-view-open-4')?.getAttribute('href')).toContain(`revision=${next.id}`);
    expect(component['view']()?.revision.id).toBe(viewed.id);
    expect(component['view']()?.markdown).toBe('# Approved v3');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
  });

  it('adds a produced row after the viewed revision becomes approved current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const viewed = revision(1, { format: 'json' });
    const current = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [current, viewed],
      current: { revisionId: current.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: current.id, number: current.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval: null, markdown: '# Viewed v1', sidecar: null }));
    await render(`/documents/brand-kit/living?revision=${viewed.id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    const reads = store.getRevision.mock.calls.length;
    metadata = {
      ...metadata,
      revisions: [
        { ...current, latest: false },
        { ...viewed, latest: true, approval },
      ],
      current: { revisionId: viewed.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: viewed.id, number: viewed.number },
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(component['view']()?.revision.id).toBe(viewed.id);
    const produced = revision(4, { latest: true, author: { name: 'Synthetic writer' } });
    metadata = {
      ...metadata,
      revisions: [produced, ...metadata.revisions.map((row) => ({ ...row, latest: false }))],
      current: { revisionId: produced.id, changedAt: approval.approvedAt, changedBy: { name: 'Synthetic writer' } },
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-revision-4')).not.toBeNull();
    expect(query('mktg-document-view-open-4')?.getAttribute('href')).toContain(`revision=${produced.id}`);
    expect(component['view']()?.markdown).toBe('# Viewed v1');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
  });

  it('shows only the produced row on initial read and leaves the DOM untouched on no-change polls', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true, revision(3, { author: { name: 'Synthetic writer' } }));
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const snapshot = component['runDetail']();
    store.getDocument.mockImplementation(() => of(structuredClone(snapshot)));
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => records.push(...batch));
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing document root');
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    try {
      const reads = store.getDocument.mock.calls.length;
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs * 2);
      await settle();
      records.push(...observer.takeRecords());
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 2);
      expect(records).toEqual([]);
    } finally {
      observer.disconnect();
    }
  });

  it('refreshes the viewed revision approval state in place when that revision becomes current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic draft');
    const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    store.getDocument.mockReturnValue(
      of({ ...loaded, revisions: [{ ...loaded.revision, approval }], approvedCurrent: { revisionId: loaded.revision.id, number: loaded.revision.number } })
    );
    const content = query('mktg-document-view-content');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-content')).toBe(content);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('keeps content and an accepted approval alive through progressive refresh', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getDocument.mockReturnValue(of({ ...response, runs: [{ ...started('writing'), agentKey: 'faq' }] }));
    store.getRevision.mockImplementation(() => of({ ...response }));
    store.approveRevision.mockReturnValue(pending);
    await render('/documents/faq/living');
    const content = query('mktg-document-view-faq');
    expect(content).not.toBeNull();
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThan(1);
    expect(query('mktg-document-view-faq')).toBe(content);
    expect(pending.observed).toBe(true);
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    pending.next({ ...response, approval, revision: { ...response.revision, approval }, approvedCurrent: { revisionId: LATEST.id, number: 2 } });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('does not consume or resume a creator hand-off before initial identity resolution', async () => {
    viewer.set(undefined);
    await render('/documents/brand-kit/living?generation=synthetic-handoff');
    expect(store.getDocument).toHaveBeenCalled();
    expect(TestBed.inject(MktgRunAttemptService).consume).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    viewer.set({ sub: 'synthetic-resolved-subject' });
    await settle();
    expect(TestBed.inject(MktgRunAttemptService).consume).toHaveBeenCalledExactlyOnceWith('synthetic-handoff', PROJECT.uid, BRAND_KIT.catalogAgentId);
  });

  it('renders the catalog Run again href for both the framework and native FAQ', async () => {
    useFrameworkRevision();
    await render('/project/mktg-os-agents/documents/foundation-message/living?project=testorbit');
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready — 1 gap.');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/project/mktg-os-agents/foundation-setup?project=testorbit&mode=new');
    store.getRevision.mockReturnValue(of(faqResponse()));
    await harness.navigateByUrl(`/project/mktg-os-agents/documents/faq/living?project=testorbit&revision=${LATEST.id}`);
    await settle();
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready.');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/project/mktg-os-agents/faq?project=testorbit&mode=new');
  });

  it.each([0, 500])('announces an unconfirmed outcome and keeps the Draft on approval error %s', async (statusCode) => {
    store.getRevision.mockReturnValue(of(faqResponse()));
    store.approveRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: statusCode })));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    const status = query('mktg-document-view-saving-status');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    const message = 'The approval could not be confirmed. Reload to see the current state before trying again.';
    expect(query('mktg-document-view-approval-error')?.textContent).toContain(message);
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(status?.textContent).toBe(message);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
  });

  it.each(['reader', 'impersonation'])('omits the approval action for %s', async (mode) => {
    projectLookup.mockReturnValue(of({ writer: mode !== 'reader' }));
    impersonating.set(mode === 'impersonation');
    store.getRevision.mockReturnValue(of(faqResponse()));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(query('mktg-document-view-saving-status')?.getAttribute('aria-live')).toBe('polite');
  });

  it('preserves the exact pointer-contention message for inline approval retry', async () => {
    const message = 'The document changed while making a revision current. Reload and try again.';
    store.getRevision.mockReturnValue(of(faqResponse()));
    store.approveRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412, error: { error: message, code: 'PRECONDITION_FAILED' } })));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-document-view-approval-error')?.textContent?.trim()).toBe(message);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
  });

  it('preserves the opened body-derived status when Make current refreshes bounded summaries', async () => {
    const status = `Draft — ${'x'.repeat(300)}`;
    const opened = { ...LATEST, status };
    store.getRevision.mockReturnValue(of(revisionResponse(opened)));
    store.restoreRevision.mockReturnValue(
      of({
        ...detail,
        revisions: [{ ...LATEST, latest: false, status: status.slice(0, 199) + '…' }, RESTORED],
        revision: RESTORED,
      })
    );
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    query('mktg-document-view-restore-1')?.click();
    await settle();
    expect(store.restoreRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', OLDER.id, { expectedCurrentId: LATEST.id });
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain(status);
    expect(query('mktg-document-view-revision-chip')?.textContent).not.toContain('Current');
  });

  it('omits a missing date and its separator from the revision label', async () => {
    const opened = { ...LATEST, createdAt: null };
    store.getRevision.mockReturnValue(of({ ...revisionResponse(opened), revisions: [opened, OLDER] }));
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-revision-label-2')?.textContent).toBe('v2 · Draft · Current');
  });

  it('makes the open revision current without adding one', async () => {
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);

    query('mktg-document-view-viewed-make-current')?.click();
    await settle();

    expect(store.restoreRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', OLDER.id, { expectedCurrentId: LATEST.id });
    expect(TestBed.inject(MktgDependencyService).notifyDocumentsChanged).toHaveBeenCalledWith(PROJECT.uid);
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Revision 1 of 2');
    expect(query('mktg-document-view-notice')?.textContent).toContain('Revision 1 is now current. No revision was added.');
    expect(query('mktg-document-view-saving-status')?.textContent).toBe('');
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-current-since-1')).toBeNull();
    expect(query('mktg-document-view-current-1')?.textContent).toBe('Current');
    expect(query('mktg-document-view-current-since-2')).toBeNull();
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${LATEST.id}`);
    await settle();
    expect(query('mktg-document-view-notice')).toBeNull();
  });

  it('keeps the revision and lets the user retry when a restore fails', async () => {
    store.restoreRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);

    query('mktg-document-view-viewed-make-current')?.click();
    await settle();

    expect(query('mktg-document-view-error')?.textContent).toContain('The revision could not be made current. Reload to check its state, then try again.');
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    expect((query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null)?.disabled).toBe(false);
    expect(query('mktg-document-view-saving-status')?.textContent).toBe('');
  });
});
