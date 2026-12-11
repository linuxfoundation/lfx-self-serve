// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { NavigationEnd, Router } from '@angular/router';
import {
  MKTG_DOCUMENT_TYPES,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_PRINT_KIT_READ_NOTES,
  MKTG_PRINT_KIT_READ_PENDING,
  MKTG_RUN_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
} from '@lfx-one/shared/constants';
import { MktgDocumentDetailResponse, BrandKitReport, BrandKitRevision, MktgDocumentsResponse, MktgRevisionResponse } from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { mktgCommentFixture } from '@shared/testing/mktg-comments-test-service';
import { brandKitReportV2RulesFixture } from '@lfx-one/shared/utils/__fixtures__/brand-kit-report-v2-rules.fixture';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { faqReportV2Envelope } from '@lfx-one/shared/utils/__fixtures__/mktg-report-v2.fixture';
import { filter, firstValueFrom, NEVER, of, Subject, take, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';
import { MktgApproveGapsFooterComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-footer.component';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';
import {
  activeContext,
  BRAND_KIT,
  configureDocumentView,
  detail,
  dialog,
  expectContentColumn,
  expectTitleCardRunAgain,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  OLDER,
  progressReader,
  PROJECT,
  projectLookup,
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
} from './mktg-document-view.spec-helper';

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

  it.each(['/project/mktg-os-agents', '/foundation/mktg-os-agents'])('keeps legacy ICP navigation in its %s host', async (host) => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === 'icp');
    if (!type) throw new Error('Synthetic legacy document type missing');
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type }));
    await render(`${host}/documents/icp/living`);
    expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).toBe(`${host}/families/positioning-brand?project=testorbit`);
    expect(query('mktg-document-view-back-link')).toBeNull();
  });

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

  it.each([
    ['brand-kit', 'Positioning & brand', 'positioning-brand'],
    ['linkedin-post', 'Social & community', 'social-community'],
    ['icp', 'Positioning & brand', 'positioning-brand'],
    ['aeo-geo', 'Website & web', 'website-web'],
  ])('maps %s to fixed shared parents and a current asset crumb', async (key, familyName, familyId) => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === key);
    if (!type) throw new Error('Synthetic document type missing');
    const response = { ...revisionResponse(LATEST), type };
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render(`/project/mktg-os-agents/documents/${key}/living?project=proj-1&type=${key}&revision=${LATEST.id}`);
    expect(query('mktg-document-view-back-link')).toBeNull();
    expect(query('mktg-breadcrumb-link-0')?.textContent).toContain('TestOrbit kit');
    expect(query('mktg-breadcrumb-link-0')?.getAttribute('href')).toBe('/project/mktg-os-agents?project=testorbit');
    expect(query('mktg-breadcrumb-link-1')?.textContent).toBe(familyName);
    expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).toBe(`/project/mktg-os-agents/families/${familyId}?project=testorbit`);
    expect(query('mktg-breadcrumb-current')?.textContent).toBe(key === 'aeo-geo' ? `${type.itemLabel} · 13 Oct 2026` : type.itemLabel);
    expect(query('mktg-document-view-title')).not.toBeNull();
    // LinkedIn posts hide the revision chip (Joan's LinkedIn post board: no Approve, you finish by copying a post).
    // The AEO/GEO one-off report shows its hero instead of a revision chip.
    expect(query('mktg-document-view-revision-chip') !== null).toBe(key !== 'linkedin-post' && key !== 'aeo-geo');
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

  it('keeps both crumbs on the current context without router navigation, clearing document-only params', async () => {
    await render(`/project/mktg-os-agents/documents/brand-kit/living?project=stale&type=brand-kit&revision=${LATEST.id}`);
    activeContext.set({ ...PROJECT, uid: 'next', slug: 'current' });
    await settle();
    expect(TestBed.inject(Router).url).toContain('project=stale');
    for (const id of ['mktg-breadcrumb-link-0', 'mktg-breadcrumb-link-1']) {
      const params = new URL(query(id)?.getAttribute('href') ?? '', 'https://synthetic.example').searchParams;
      expect(params.get('project')).toBe('current');
      expect(params.has('type')).toBe(false);
      expect(params.has('revision')).toBe(false);
    }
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

  it('lands on the exact redraft receipt without approving or selecting whichever revision is current', async () => {
    useFrameworkRevision();
    await render('/documents/foundation-message/living');
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    if (!panel) throw new Error('Missing synthetic comments panel');
    const id = `000003-${'c'.repeat(64)}`;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    panel.ready.emit({ agentKey: 'foundation-message', documentId: 'living', revisionId: id });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/mktg-os-agents', 'documents', 'foundation-message', 'living'], {
      queryParams: expect.objectContaining({ revision: id }),
    });
    expect(store.approveRevision).not.toHaveBeenCalled();
    expect(store.restoreRevision).not.toHaveBeenCalled();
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

  it('reports a stored Draft whose landing is rejected instead of silently losing the result', async () => {
    useFrameworkRevision();
    await render('/documents/foundation-message/living');
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    if (!panel) throw new Error('Missing synthetic comments panel');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    panel.ready.emit({ agentKey: 'boilerplates', documentId: 'living', revisionId: `000003-${'c'.repeat(64)}` });
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(query('mktg-document-view-notice')?.textContent).toContain('A new Draft was stored; open it from Revisions');
    expect(store.approveRevision).not.toHaveBeenCalled();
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

  it('keeps the lower rail neutral until both reads answer, then reveals each card’s state together in board order', async () => {
    useFrameworkRevision();
    const loading = signal(true);
    const commentsError = signal('');
    vi.spyOn(TestBed.inject(MktgDocumentCommentsService), 'loading').mockImplementation(loading);
    vi.spyOn(TestBed.inject(MktgDocumentCommentsService), 'loadError').mockImplementation(commentsError);
    vi.spyOn(TestBed.inject(MktgDocumentCommentsService), 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const listing = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(listing);
    await render('/documents/foundation-message/living');
    const comments = query('mktg-comments-panel');
    const downstream = query('mktg-downstream-card');
    const revision = query('mktg-document-view-revision-2');
    const about = query('mktg-document-view-about');
    expect(revision?.classList.contains('min-h-16')).toBe(true);
    expect(revision?.querySelector('[data-testid="mktg-document-view-current-2"]')?.textContent).toBe('Current');
    expect(query('mktg-comments-loading')).not.toBeNull();
    expect(query('mktg-downstream-loading')).not.toBeNull();
    expect(about?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-comments-skeleton')).not.toBeNull();
    expect(query('mktg-document-view-downstream-skeleton')).not.toBeNull();
    expect(query('mktg-document-view-about-skeleton')).not.toBeNull();
    expect(comments && revision && comments.compareDocumentPosition(revision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(revision && downstream && revision.compareDocumentPosition(downstream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(downstream && about && downstream.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    loading.set(false);
    commentsError.set('Synthetic comments could not be loaded.');
    await settle();
    expect(about?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-comments-skeleton')).not.toBeNull();
    listing.error(new HttpErrorResponse({ status: 503 }));
    await settle();
    expect(query('mktg-comments-loading')).toBeNull();
    // The downstream read cannot reach the server: its card shows the one grey line and the rail does not wait for it.
    expect(query('mktg-downstream-retrying')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-downstream-error')).toBeNull();
    expect(query('mktg-downstream-retry')).toBeNull();
    expect(query('mktg-comments-panel')).toBe(comments);
    expect(query('mktg-downstream-card')).toBe(downstream);
    expect(query('mktg-document-view-revision-2')).toBe(revision);
    expect(revision?.classList.contains('min-h-16')).toBe(true);
    expect(query('mktg-document-view-about')).toBe(about);
    expect(about?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-comments-skeleton')).toBeNull();
    expect(query('mktg-document-view-downstream-skeleton')).toBeNull();
    expect(query('mktg-document-view-about-skeleton')).toBeNull();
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

  /** The framework's Download PDF as the page first paints it: the button's disabled state and the wrapping span's reason. */
  function downloadPdfState(): { disabled: boolean | undefined; note: string | null | undefined } {
    const action = query('mktg-framework-view-download-pdf');
    return { disabled: action?.querySelector('button')?.disabled, note: action?.parentElement?.getAttribute('aria-label') };
  }

  it('never settles the Brand Kit read on the server, where the document is not loaded: no kit read, no Download PDF in the HTML to flip (Cursor 608K9W)', async () => {
    TestBed.resetTestingModule();
    await configureDocumentView([{ provide: PLATFORM_ID, useValue: 'server' }]);
    useFrameworkRevision();

    await render('/documents/foundation-message/living');

    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(component['printKitRead']()).toEqual(MKTG_PRINT_KIT_READ_PENDING);
    expect(component['printKitRead']().settled).toBe(false);
    expect(resolveBrandKit).not.toHaveBeenCalled();
    // The document's load is the browser's (the constructor's platform gate): the server's HTML is the header skeleton,
    // with no framework view and no Download PDF, enabled or not, so nothing flips when the client takes over.
    expect(component['loading']()).toBe(true);
    expect(query('mktg-document-view-action-loading')).not.toBeNull();
    expect(query('mktg-framework-view')).toBeNull();
    expect(query('mktg-framework-view-download-pdf')).toBeNull();
    expect(query('mktg-framework-print')).toBeNull();
  });

  it('starts the Brand Kit read pending in the browser and settles it when the kit answers', async () => {
    const kit = new Subject<BrandKitRevision | null>();
    resolveBrandKit.mockReturnValue(kit.asObservable());
    useFrameworkRevision();

    await render('/documents/foundation-message/living');

    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(resolveBrandKit).toHaveBeenCalledWith('proj-1');
    expect(component['printKitRead']()).toEqual(MKTG_PRINT_KIT_READ_PENDING);
    expect(downloadPdfState()).toEqual({ disabled: true, note: MKTG_PRINT_KIT_READ_NOTES.pending });
    kit.next(null);
    await settle();
    expect(component['printKitRead']()).toEqual({ settled: true, kit: null, failed: false });
    expect(downloadPdfState()).toEqual({ disabled: false, note: null });
    expect(query('mktg-framework-print')?.getAttribute('data-brand')).toBe('lf');
  });

  it('hands the client the read the server holds: both pending, and the client’s first paint of Download PDF is disabled with the one note', async () => {
    TestBed.resetTestingModule();
    await configureDocumentView([{ provide: PLATFORM_ID, useValue: 'server' }]);
    useFrameworkRevision();
    await render('/documents/foundation-message/living');
    const server = (harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent)['printKitRead']();

    TestBed.resetTestingModule();
    await configureDocumentView();
    resolveBrandKit.mockReturnValue(NEVER);
    useFrameworkRevision();
    await render('/documents/foundation-message/living');
    const browser = (harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent)['printKitRead']();

    expect(server).toEqual(MKTG_PRINT_KIT_READ_PENDING);
    expect(browser).toEqual(server);
    expect(downloadPdfState()).toEqual({ disabled: true, note: MKTG_PRINT_KIT_READ_NOTES.pending });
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

  it('caps history at four including older open/current revisions, with an accessible in-place Show all 9 disclosure', async () => {
    const history = mockNineRevisionHistory();
    await render(`/documents/brand-kit/living?revision=${history.revisions[8].id}`);
    const card = query('mktg-document-view-revisions');
    const title = query('mktg-document-view-title');
    expect(card?.querySelectorAll('ol > li')).toHaveLength(4);
    for (const number of [9, 8, 2, 1]) expect(query(`mktg-document-view-revision-${number}`)).not.toBeNull();
    expect(query('mktg-document-view-revision-5')).toBeNull();
    expect(query('mktg-document-view-revision-6')).toBeNull();
    expect(query('mktg-document-view-revision-7')).toBeNull();
    for (const row of card?.querySelectorAll('ol > li') ?? []) expect(row.classList.contains('min-h-16')).toBe(true);
    expect(query('mktg-document-view-show-all-revisions')?.tagName).toBe('BUTTON');
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('type')).toBe('button');
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('false');
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-controls')).toBe('mktg-document-view-revision-list');
    expect(query('mktg-document-view-revision-3')).toBeNull();
    expect(query('mktg-document-view-revision-4')).toBeNull();
    expect(query('mktg-document-view-show-all-revisions')?.textContent).toContain('Show all 9 ▾');
    query('mktg-document-view-show-all-revisions')?.click();
    await settle();
    expect(query('mktg-document-view-revisions')).toBe(card);
    expect(query('mktg-document-view-title')).toBe(title);
    expect(card?.querySelectorAll('ol > li')).toHaveLength(9);
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('true');
    expect(store.getRevision).toHaveBeenCalledTimes(1);
    query('mktg-document-view-show-all-revisions')?.click();
    await settle();
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(4);
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('false');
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

  it('shows only four rows when both the open and current revisions are among the newest four', async () => {
    const history = mockNineRevisionHistory(9);
    await render(`/documents/brand-kit/living?revision=${history.revisions[2].id}`);
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(4);
    expect(query('mktg-document-view-revision-1')).toBeNull();
  });

  it('keeps expansion while opening another revision but resets it for another project', async () => {
    const history = mockNineRevisionHistory();
    await render(`/documents/brand-kit/living?revision=${history.revisions[8].id}`);
    query('mktg-document-view-show-all-revisions')?.click();
    await settle();
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${history.revisions[6].id}`);
    await settle();
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(9);
    activeContext.set({ ...PROJECT, uid: 'proj-2', name: 'OtherOrbit' });
    await settle();
    expect(query('mktg-document-view-revisions')?.querySelectorAll('ol > li')).toHaveLength(4);
    expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('false');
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

  it.each([
    [0, 0, 'Ready.'],
    [1, 0, 'Ready — 1 of 3 sources could not be read.'],
    [0, 1, 'Ready — 1 gap.'],
    [0, 2, 'Ready — 2 gaps.'],
    [2, 1, 'Ready — 2 of 4 sources could not be read; 1 gap.'],
  ] as const)('announces viewed revision readiness with %i failed sources and %i gaps', async (failed, gaps, expected) => {
    const report = {
      sources_read: ['Docs', 'Website'],
      sources_failed: Array.from({ length: failed }, () => ({ name: 'Members', reason: 'Unavailable' })),
      gaps: Array.from({ length: gaps }, (_, index) => `Missing evidence ${index + 1}`),
      notes: '',
    };
    store.getRevision.mockReturnValue(of({ ...faqResponse(), sidecar: { report } }));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-live-state')?.textContent).toBe(expected);
    const readiness = query('mktg-document-view-readiness');
    expect(readiness?.textContent).toBe(expected);
    expect(readiness?.closest('[hidden], .sr-only')).toBeNull();
    expect(query('mktg-document-view-title-card')?.contains(readiness)).toBe(true);
  });

  it.each(['empty', 'missing', 'invalid', 'question', 'path'])('keeps unanswered FAQ visible with a %s report', async (state) => {
    const question = 'When is launch?';
    const report = { sources_read: [], sources_failed: [], gaps: state === 'question' ? [question] : [], notes: '' };
    if (state === 'path') report.gaps = ['faq[0][1][0]'];
    let sidecar: Record<string, unknown> | null = { report };
    if (state === 'missing') sidecar = null;
    if (state === 'invalid') sidecar = { report: { gaps: [] } };
    store.getRevision.mockReturnValue(of({ ...faqResponse(), markdown: JSON.stringify({ faq: [['About', [[question, null, null]]]] }), sidecar }));
    const closed = new Subject<boolean>();
    dialog.open.mockReturnValue({ onClose: closed, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready — 1 gap.');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledWith(
      MktgApproveGapsDialogComponent,
      expect.objectContaining({ data: { report: expect.objectContaining({ gaps: [question] }), brandKit: false } })
    );
    expect(store.approveRevision).not.toHaveBeenCalled();
    closed.next(false);
  });

  it.each([true, false, 'navigate', 'destroy'] as const)('requires scoped explicit gap confirmation (%s) before approving', async (confirmed) => {
    const report = { sources_read: ['Docs'], sources_failed: [{ name: 'Members', reason: 'Unavailable' }], gaps: ['Missing evidence'], notes: '' };
    store.getRevision.mockReturnValue(of({ ...faqResponse(), sidecar: { report } }));
    store.approveRevision.mockReturnValue(NEVER);
    const closed = new Subject<boolean>();
    const ref = { onClose: closed, onDestroy: NEVER, close: vi.fn() };
    dialog.open.mockReturnValue(ref);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(
      MktgApproveGapsDialogComponent,
      expect.objectContaining({
        header: 'Approve with open gaps?',
        data: { report, brandKit: false },
        modal: true,
        templates: { footer: MktgApproveGapsFooterComponent },
      })
    );
    expect(store.approveRevision).not.toHaveBeenCalled();
    if (confirmed === 'navigate') {
      await harness.navigateByUrl(`/documents/faq/living?revision=${OLDER.id}`);
      await settle();
    }
    if (confirmed === 'destroy') harness.fixture.destroy();
    else closed.next(confirmed !== false);
    expect(ref.close).toHaveBeenCalledTimes(confirmed === 'destroy' ? 1 : 0);
    expect(store.approveRevision).toHaveBeenCalledTimes(confirmed === true ? 1 : 0);
  });

  it.each<[string, Partial<BrandKitReport>]>([
    ['colour conflicts', { color_conflicts: brandKitReportV2RulesFixture().color_conflicts }],
    ['LF-reference rules', { rules: [{ path: 'chapters.voice', basis: 'lf-reference' }] }],
  ])('asks before approving a Brand Kit whose clean report carries %s, under a review header', async (_what, fields) => {
    const kit = brandKitTestRevision();
    // Empty findings: nothing failed and nothing missing, so the header is the review one.
    kit.report = { ...kit.report, version: 2, findings: { sources_failed: [], missing_assets: [], warnings: [] }, ...fields };
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type: BRAND_KIT, sidecar: kitSidecar(kit) }));
    store.approveRevision.mockReturnValue(NEVER);
    const closed = new Subject<boolean>();
    dialog.open.mockReturnValue({ onClose: closed, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready.');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(
      MktgApproveGapsDialogComponent,
      expect.objectContaining({ header: 'Approve this version?', data: { report: expect.objectContaining(fields), brandKit: true }, modal: true })
    );
    expect(store.approveRevision).not.toHaveBeenCalled();
    closed.next(true);
    expect(store.approveRevision).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, 'brand-kit', 'living', LATEST.id, { expectedCurrentId: LATEST.id });
  });

  it('asks under the open-gaps header when only the v2 findings carry a failed source and the legacy fields are empty', async () => {
    const kit = brandKitTestRevision();
    kit.report = { ...brandKitReportV2RulesFixture(), sources_failed: [], gaps: [] };
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type: BRAND_KIT, sidecar: kitSidecar(kit) }));
    dialog.open.mockReturnValue({ onClose: NEVER, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(MktgApproveGapsDialogComponent, expect.objectContaining({ header: 'Approve with open gaps?' }));
    expect(store.approveRevision).not.toHaveBeenCalled();
  });

  it('asks under the open-gaps header for another agent’s real v2 report and hands the dialog its findings untouched (the FAQ, its gaps rewritten to the unanswered question)', async () => {
    const faq = faqReportV2Envelope();
    store.getRevision.mockReturnValue(
      of({ ...faqResponse(), markdown: JSON.stringify(faq.content), sidecar: { mode: faq.mode, report: faq.report, checks: faq.checks } })
    );
    dialog.open.mockReturnValue({ onClose: NEVER, onDestroy: NEVER, close: vi.fn() });
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(
      MktgApproveGapsDialogComponent,
      expect.objectContaining({
        header: 'Approve with open gaps?',
        data: {
          report: expect.objectContaining({ version: 2, findings: faq.report.findings, gaps: ['How do I propose a new project to AAIF?'] }),
          brandKit: false,
        },
      })
    );
    expect(store.approveRevision).not.toHaveBeenCalled();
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

  it.each([
    {
      action: 'approve',
      name: 'Synthetic reviewer',
      expected: 'Synthetic reviewer approved v3 a moment ago. Check v3 before you approve a different version.',
    },
    { action: 'restore', name: 'Synthetic reviewer', expected: 'Synthetic reviewer made v3 the current version a moment ago. Check it before you switch.' },
    { action: 'approve', name: null, expected: 'Someone just approved a newer version. Check it before you approve this one.' },
    { action: 'restore', name: null, expected: 'Someone just changed the current version. Check it before you switch.' },
  ] as const)(
    're-reads after stale $action (name=$name) with approved copy and an exact revision link, without replacing the view',
    async ({ action, name, expected }) => {
      useFrameworkRevision(true);
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({
        projectUid: PROJECT.uid,
        agentKey: 'foundation-message',
        documentId: 'living',
        revisionId: LATEST.id,
      });
      await render('/documents/foundation-message/living?tab=numbers');
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic framework draft');
      expect(component['railReady']()).toBe(true);
      const ids = ['mktg-document-view-title', 'mktg-document-view-content', 'mktg-framework-view-tab-numbers', 'mktg-document-view-revisions'];
      const nodes = ids.map(query);
      const approval = { approvedAt: '2026-10-29T12:50:00Z', approvedBy: { name } };
      const winner = revision(3, { latest: true, approval });
      const refreshed = {
        ...loaded,
        revisions: [winner, { ...loaded.revision, latest: false }, OLDER],
        current: { revisionId: winner.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: winner.id, number: 3 },
      };
      const pending = new Subject<MktgDocumentDetailResponse>();
      store.getDocument.mockReturnValue(pending);
      const failure = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'MKTG_APPROVED_CURRENT_CHANGED',
          current: {
            revisionId: winner.id,
            number: 3,
            approvedBy: name,
            approvedAt: approval.approvedAt,
            selectedBy: name,
            selectedAt: approval.approvedAt,
          },
        },
      });
      const write = action === 'approve' ? store.approveRevision : store.restoreRevision;
      write.mockReturnValue(throwError(() => failure));
      const reads = store.getDocument.mock.calls.length;
      if (action === 'approve') component['onApprove']();
      else component['onRestore'](OLDER);
      await settle();
      expect(write).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, 'foundation-message', 'living', action === 'approve' ? loaded.revision.id : OLDER.id, {
        expectedCurrentId: loaded.revision.id,
      });
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      expect(query('mktg-document-view-current-conflict-open')?.textContent?.trim()).toBe(name ? 'Open v3' : 'Open the latest version');
      const href = query('mktg-document-view-current-conflict-open')?.getAttribute('href');
      expect(href).toContain(`revision=${winner.id}`);
      expect(href).toContain('tab=numbers');
      expect(query('mktg-document-view-current-conflict')?.textContent).not.toContain('12:50');
      // A poll that started before the conflict answers after it, with the selection from before: it neither retires
      // the notice nor outdates the re-read still in flight.
      const earlier = { ...loaded, current: { revisionId: loaded.revision.id, changedAt: '2026-10-29T12:00:00Z', changedBy: null } };
      progressReader().observed.emit({ detail: earlier, view: earlier });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      pending.next(refreshed);
      pending.complete();
      await settle();
      expect(write).toHaveBeenCalledTimes(1);
      expect(component['view']()?.revision.id).toBe(loaded.revision.id);
      expect(component['view']()?.markdown).toBe(loaded.markdown);
      expect(query('mktg-document-view-current-3')).not.toBeNull();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
      expect(component['railReady']()).toBe(true);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-approval-error')).toBeNull();
      // The same earlier read answering after the re-read was applied does not put the superseded current back.
      progressReader().observed.emit({ detail: earlier, view: earlier });
      await settle();
      expect(query('mktg-document-view-current-3')).not.toBeNull();
      expect(component['view']()?.current?.revisionId).toBe(winner.id);
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // The page polls continuously: a read that still shows the named current keeps the notice on screen.
      progressReader().observed.emit({ detail: refreshed, view: { ...loaded, revisions: refreshed.revisions } });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // A failed poll replays what the reader last knew, here the current from before the conflict: that is not a
      // read of the server, so it neither retires the notice nor counts as one.
      const replayed = { ...loaded, progressUnavailable: true };
      progressReader().observed.emit({ detail: replayed, view: replayed });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // A read where the current moved again retires it: the notice would name the wrong revision.
      const moved = { ...refreshed, current: { revisionId: OLDER.id, changedAt: '2026-10-29T12:55:00Z', changedBy: null } };
      // The body on screen may carry an earlier partial read's flag, which a metadata-only cycle keeps; the fresh
      // metadata decides.
      const onScreen = component['view']();
      if (!onScreen) throw new Error('Missing synthetic framework view');
      component['view'].set({ ...onScreen, progressUnavailable: true });
      progressReader().observed.emit({ detail: moved, view: { ...loaded, revisions: moved.revisions, current: moved.current } });
      await settle();
      expect(query('mktg-document-view-current-conflict')).toBeNull();
    }
  );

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

  it('ignores a late conflict re-read once a landed write or a newer read has replaced what it describes', async () => {
    const response = faqResponse();
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render('/documents/faq/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const selectedAt = '2026-10-29T12:50:00Z';
    const conflict = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'MKTG_APPROVED_CURRENT_CHANGED',
        current: { revisionId: OLDER.id, number: 1, approvedBy: null, approvedAt: null, selectedBy: 'Synthetic selector', selectedAt },
      },
    });
    const notice = 'Synthetic selector made v1 the current version a moment ago. Check it before you switch.';
    // What the conflict re-read answers: v1 is current.
    const older: MktgDocumentDetailResponse = {
      ...response,
      revisions: response.revisions.map((entry) => ({ ...entry, latest: entry.id === OLDER.id })),
      current: { revisionId: OLDER.id, changedAt: selectedAt, changedBy: { name: 'Synthetic selector' } },
    };

    // 1. The reader's next approval lands before the re-read answers.
    const first = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(first);
    store.approveRevision.mockReturnValue(throwError(() => conflict));
    component['onApprove']();
    await settle();
    // An approve attempt against a current nobody approved: the notice claims a selection, not an approval.
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    const approval = { approvedAt: '2026-10-29T12:55:00Z', approvedBy: { name: 'Project writer' } };
    const approved: MktgRevisionResponse = {
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval: entry.id === LATEST.id ? approval : null })),
      current: { revisionId: LATEST.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: LATEST.id, number: 2 },
    };
    store.approveRevision.mockReturnValue(of(approved));
    component['onApprove']();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    first.next(older);
    first.complete();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    expect(component['view']()?.current?.revisionId).toBe(LATEST.id);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');

    // 2. The poller reads newer metadata (same current, one more revision) before the re-read answers.
    const second = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(second);
    store.restoreRevision.mockReturnValue(throwError(() => conflict));
    component['onRestore'](OLDER);
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    const newer = { ...older, revisions: [revision(3, { latest: false }), ...older.revisions] };
    progressReader().observed.emit({ detail: newer, view: { ...approved, revisions: newer.revisions, current: newer.current, approvedCurrent: null } });
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    expect(component['view']()?.revisions).toHaveLength(newer.revisions.length);
    second.next(older);
    second.complete();
    await settle();
    expect(component['view']()?.revisions).toHaveLength(newer.revisions.length);
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);

    // 3. The re-read itself already shows a selection after the one the 409 named: no notice pointing at a superseded one.
    const third = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(third);
    component['onRestore'](OLDER);
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    third.next({ ...approved, revisions: newer.revisions.map((entry) => ({ ...entry, latest: entry.id === LATEST.id })) });
    third.complete();
    await settle();
    expect(component['view']()?.current?.revisionId).toBe(LATEST.id);
    expect(query('mktg-document-view-current-conflict')).toBeNull();
  });

  it('approves directly without confirmation and updates saving/state metadata', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    const status = query('mktg-document-view-saving-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toBe('');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(dialog.open).not.toHaveBeenCalled();
    expect(status?.textContent).toBe('Approving revision 2…');
    expect(store.approveRevision).toHaveBeenCalledWith(PROJECT.uid, 'faq', 'living', LATEST.id, { expectedCurrentId: LATEST.id });
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    pending.next({
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval: entry.id === LATEST.id ? approval : null })),
      approvedCurrent: { revisionId: LATEST.id, number: 2 },
    });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(status?.textContent).toBe('Revision 2 is approved and current.');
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

  it('keeps the settled rail cards without parent skeletons when a revision is approved during polling, and resets on scope navigation', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic framework draft');
    const cards = ['mktg-comments-panel', 'mktg-document-view-revisions', 'mktg-document-view-about'];
    const original = cards.map(query);
    const downstream = harness.routeNativeElement?.querySelector('lfx-mktg-downstream');
    expect(original.every(Boolean)).toBe(true);
    expect(component['railReady']()).toBe(true);
    const response = { ...loaded, runs: [{ ...started('writing'), agentKey: 'foundation-message' }] };
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    component['onRefreshProgress']();
    await settle();
    const listing = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(listing);
    const approval = { approvedAt: '2026-10-29T10:00:00Z', approvedBy: null };
    const approved = {
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval })),
      approvedCurrent: { revisionId: response.revision.id, number: response.revision.number },
    };
    store.approveRevision.mockReturnValue(of(approved));
    component['onApprove']();
    await settle();
    expect(store.approveRevision).toHaveBeenCalledWith(PROJECT.uid, 'foundation-message', 'living', loaded.revision.id, {
      expectedCurrentId: loaded.revision.id,
    });
    expect(listing.observed).toBe(true);
    store.getDocument.mockReturnValue(of(approved));
    store.getRevision.mockReturnValue(of(approved));
    const reads = store.getDocument.mock.calls.length;
    for (let cycle = 0; cycle < 2; cycle++) {
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument.mock.calls.length).toBeGreaterThan(reads + cycle);
      expect(component['railReady']()).toBe(true);
      cards.forEach((id, index) => {
        expect(query(id)).toBe(original[index]);
        expect(query(id)?.closest('.hidden')).toBeNull();
      });
      expect(harness.routeNativeElement?.querySelector('lfx-mktg-downstream')).toBe(downstream);
      for (const card of ['comments', 'downstream', 'about']) expect(query(`mktg-document-view-${card}-skeleton`)).toBeNull();
    }
    listing.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(component['railReady']()).toBe(true);
    store.getDocument.mockReturnValue(NEVER);
    activeContext.set({ ...PROJECT, uid: 'synthetic-other-project' });
    await settle();
    expect(component['railReady']()).toBe(false);
    expect(query('mktg-document-view-loading')).not.toBeNull();
  });

  it('picks up an idle approval and new revision without replacing the open content, tab or rail', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living?tab=numbers');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic framework');
    expect(component['railReady']()).toBe(true);
    const ids = ['mktg-document-view-title', 'mktg-framework-view-tab-numbers', 'mktg-document-view-content', 'mktg-document-view-revisions'];
    const nodes = ids.map(query);
    expect(nodes.every(Boolean)).toBe(true);
    const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const approved = revision(3, { latest: true, approval });
    const next = {
      ...loaded,
      revisions: [approved, { ...loaded.revision, latest: false }],
      current: { revisionId: approved.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: approved.id, number: approved.number },
      runs: [],
    };
    store.getDocument.mockReturnValue(of(next));
    const bodyReads = store.getRevision.mock.calls.length;
    const reads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
    expect(store.getRevision).toHaveBeenCalledTimes(bodyReads);
    expect(component['view']()?.revision.id).toBe(loaded.revision.id);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
    expect(query('mktg-framework-view-tab-numbers')?.getAttribute('aria-selected')).toBe('true');
    expect(query('mktg-document-view-revision-label-3')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-current-2')).toBeNull();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(component['railReady']()).toBe(true);
    const open = query('mktg-document-view-open-3');
    expect(open?.getAttribute('href')).toContain(`revision=${approved.id}`);
    expect(open?.getAttribute('href')).toContain('tab=numbers');
    open?.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain(`revision=${approved.id}`);
  });

  it.each([false, true])('pins the reader through an idle-discovered remote run and stored revision (approved=%s)', async (approved) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing open synthetic framework');
    expect(component['railReady']()).toBe(true);
    const ids = ['mktg-document-view-title', 'mktg-document-view-content', 'mktg-document-view-revisions'];
    const nodes = ids.map(query);
    const tabs = query('mktg-framework-view-tabs');
    const tabsTop = tabs?.getBoundingClientRect().top;
    const readiness = query('mktg-document-view-readiness');
    const readyText = readiness?.textContent;
    expect(tabs && readiness).toBeTruthy();
    let response: MktgDocumentDetailResponse = { ...loaded, runs: [{ ...started('writing'), agentKey: 'foundation-message' }] };
    const remoteMarkdown = loaded.markdown.replace('A vision.', 'A remote vision.');
    store.getDocument.mockImplementation(() => of(response));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const row = response.revisions.find((entry) => entry.id === id);
      if (!row) throw new Error('Missing requested synthetic revision');
      return of({ ...loaded, ...response, revision: row, approval: row.approval, markdown: id === loaded.revision.id ? loaded.markdown : remoteMarkdown });
    });
    const reads = store.getRevision.mock.calls.length;
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(component['remoteRevisionId']()).toBe(loaded.revision.id);
    expect(progressReader().loadRevision()).toBe(false);
    expect(query('mktg-document-view-readiness')).toBe(readiness);
    expect(readiness?.textContent).toBe(readyText);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(tabs?.getBoundingClientRect().top).toBe(tabsTop);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    const approval = approved ? { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } } : null;
    const newer = revision(3, { latest: true, approval, author: { name: 'Synthetic writer' } });
    response = {
      ...response,
      runs: [],
      revisions: [newer, { ...loaded.revision, latest: false }],
      current: { revisionId: newer.id, changedAt: '2026-10-29T12:00:00Z', changedBy: { name: 'Synthetic writer' } },
      approvedCurrent: approved ? { revisionId: newer.id, number: 3 } : null,
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(component['view']()?.revision.id).toBe(loaded.revision.id);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    expect(component['railReady']()).toBe(true);
    ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-readiness')).toBe(readiness);
    expect(readiness?.textContent).toBe(readyText);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(tabs?.getBoundingClientRect().top).toBe(tabsTop);
    const currentPill = query('mktg-document-view-current-3');
    expect(currentPill).not.toBeNull();
    expect(query('mktg-document-view-open-3')?.getAttribute('href')).toContain(`revision=${newer.id}`);
    for (let count = 0; count < 2; count++) {
      const before = component['progressRefreshKey']();
      component['onRefreshProgress']();
      await settle();
      expect(component['progressRefreshKey']()).not.toBe(before);
      expect(Number.isFinite(Number(component['progressRefreshKey']()))).toBe(true);
      expect(component['view']()?.revision.id).toBe(loaded.revision.id);
      expect(component['view']()?.markdown).toBe(loaded.markdown);
    }
    expect(store.getRevision.mock.calls.slice(reads)).toHaveLength(0);
    // Choosing Open is the explicit permission to change the viewed body.
    await harness.navigateByUrl(`/documents/foundation-message/living?revision=${newer.id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['remoteRevisionId']()).toBe('');
    expect(component['view']()?.revision.id).toBe(newer.id);
    expect(component['view']()?.markdown).toBe(remoteMarkdown);
  });

  it('loads current once when browser Back removes the historical revision selector, then resumes metadata-only polling', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const history = mockNineRevisionHistory(2);
    const current = history.revisions.find((row) => row.latest);
    const older = history.revisions.find((row) => row.number === 1);
    if (!current || !older) throw new Error('Missing synthetic Back revisions');
    await render('/documents/brand-kit/living?tab=sources');
    const router = TestBed.inject(Router);
    // The harness navigates imperatively instead of bootstrapping the app's browser listener.
    router.initialNavigation();
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    await harness.navigateByUrl(`/documents/brand-kit/living?tab=sources&revision=${older.id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['view']()?.revision.id).toBe(older.id);
    const reads = store.getRevision.mock.calls.length;
    const backNavigation = firstValueFrom(
      router.events.pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1)
      )
    );
    TestBed.inject(Location).back();
    await backNavigation;
    await settle();
    expect(TestBed.inject(Router).url).toBe('/documents/brand-kit/living?tab=sources');
    expect(component['view']()?.revision.id).toBe(current.id);
    expect(store.getRevision).toHaveBeenCalledTimes(reads + 1);
    expect(component['readStoredBody']()).toBe(false);
    const metadataReads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2 * MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThanOrEqual(metadataReads + 2);
    expect(store.getRevision).toHaveBeenCalledTimes(reads + 1);
    expect(component['view']()?.revision.id).toBe(current.id);
  });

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

  it('moves the Current pill through returning approvals and deliberate selection without replacing the viewed body', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const first = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [first, revision(2, { format: 'json' }), revision(1, { format: 'json' })],
      current: { revisionId: first.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: first.id, number: first.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const selected = metadata.revisions.find((row) => row.id === id);
      if (!selected) throw new Error('Missing synthetic pointer-return revision');
      return of({ ...metadata, revision: selected, approval: selected.approval, markdown: `# Revision ${selected.number}`, sidecar: null });
    });
    const move = (number: number) => {
      const selected = metadata.revisions.find((row) => row.number === number);
      if (!selected) throw new Error('Missing synthetic approval destination');
      metadata = {
        ...metadata,
        revisions: metadata.revisions.map((row) => ({ ...row, latest: row.id === selected.id, approval: row.id === selected.id ? approval : row.approval })),
        current: { revisionId: selected.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: selected.id, number },
      };
    };
    await render(`/documents/brand-kit/living?revision=${revision(1).id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const reads = store.getRevision.mock.calls.length;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v3, approved by Synthetic reviewer');
    move(2);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-current-3')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v2, approved by Synthetic reviewer');
    move(3);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-current-2')).toBeNull();
    expect(component['view']()?.revision.id).toBe(revision(1).id);
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
    move(1);
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${first.id}`, MktgDocumentViewComponent);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    move(3);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
    move(1);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    expect(component['view']()?.revision.id).toBe(first.id);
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

  it('keeps the viewed body through pointer moves and lets the Current pill and header name the approved current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T16:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const revisions = [
      revision(3, { latest: true, approval, format: 'json' }),
      revision(2, { approval, format: 'json' }),
      revision(1, { approval, format: 'json' }),
    ];
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions,
      approvedCurrent: { revisionId: revisions[0].id, number: 3 },
      current: { revisionId: revisions[0].id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const selected = metadata.revisions.find((row) => row.id === id);
      if (!selected) throw new Error('Missing synthetic pointer revision');
      return of({ ...metadata, revision: selected, approval: selected.approval, markdown: '{}', sidecar: kitSidecar() });
    });
    const move = (number: number) => {
      const selected = revisions.find((row) => row.number === number);
      if (!selected) throw new Error('Missing synthetic pointer destination');
      metadata = {
        ...metadata,
        revisions: revisions.map((row) => ({ ...row, latest: row.id === selected.id })),
        approvedCurrent: { revisionId: selected.id, number },
        current: { revisionId: selected.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      };
    };
    await render(`/documents/brand-kit/living?revision=${revisions[2].id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-revision-1')?.textContent).toContain('here');
    expect(query('mktg-document-view-viewed-make-current')?.getAttribute('aria-describedby')).toBe('mktg-document-view-make-current-help');
    const reads = store.getRevision.mock.calls.length;
    const detailReads = store.getDocument.mock.calls.length;
    move(2);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(detailReads + 1);
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-current-3')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v2, approved by Synthetic reviewer');
    await vi.advanceTimersByTimeAsync(2 * MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
    expect(component['view']()?.revision.id).toBe(revisions[2].id);
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${revisions[1].id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['view']()?.revision.id).toBe(revisions[1].id);
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
  });

  it('names an unknown approver as a project writer in the header', async () => {
    const viewed = revision(1, { format: 'json' });
    const approved = revision(2, { latest: true, format: 'json', approval: { approvedAt: '2026-11-02T17:00:00Z', approvedBy: { name: null } } });
    const metadata = { ...detail, revisions: [approved, viewed], approvedCurrent: { revisionId: approved.id, number: 2 } };
    store.getDocument.mockReturnValue(of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval: null, markdown: '{}', sidecar: kitSidecar() }));
    await render(`/documents/brand-kit/living?revision=${viewed.id}`);
    expect(query('mktg-document-view-meta')?.textContent).toContain('approved by a project writer');
  });

  it('picks up an older approval without replacing the viewed body', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const history = mockNineRevisionHistory(3);
    history.revisions.forEach((row) => (row.format = 'json'));
    const older = history.revisions.find((row) => row.number === 1);
    if (!older) throw new Error('Missing synthetic older revision');
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const viewed = component['view']();
    if (!viewed) throw new Error('Missing synthetic viewed revision');
    const reads = store.getRevision.mock.calls.length;
    const content = query('mktg-document-view-content');
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    const approval = { approvedAt: '2026-11-02T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    store.getDocument.mockReturnValue(
      of({
        ...history,
        revisions: history.revisions.map((row) => ({ ...row, latest: row.id === older.id, approval: row.id === older.id ? approval : row.approval })),
        current: { revisionId: older.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: older.id, number: older.number },
      })
    );
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    expect(query('mktg-document-view-open-1')?.getAttribute('href')).toContain(`revision=${older.id}`);
    expect(component['view']()?.revision.id).toBe(viewed.revision.id);
    expect(component['view']()?.markdown).toBe(viewed.markdown);
    expect(query('mktg-document-view-content')).toBe(content);
    const restoreCurrent = query('mktg-document-view-viewed-make-current');
    expect(restoreCurrent).not.toBeNull();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-viewed-make-current')).toBe(restoreCurrent);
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

  it('coalesces visible plus focus into one return read, with no reads while hidden', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    await render('/documents/foundation-message/living');
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    try {
      const reads = store.getDocument.mock.calls.length;
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs * 2);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 2);
    } finally {
      visibility.mockRestore();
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

  it('keeps approval subscribed across an unrelated request recomputation', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    activeContext.set({ ...PROJECT });
    await settle();
    expect(pending.observed).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    pending.next({ ...response, approval, revision: { ...response.revision, approval }, approvedCurrent: { revisionId: LATEST.id, number: 2 } });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('lets approval finish after navigation without replacing the newly opened revision', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValueOnce(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${OLDER.id}`);
    await settle();
    expect(pending.observed).toBe(true);
    pending.next(response);
    pending.complete();
    await settle();
    expect(query('mktg-document-view-title')?.textContent).toContain('Brand kit');
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Revision 1');
    expect(TestBed.inject(MktgDependencyService).notifyDocumentsChanged).toHaveBeenCalledWith(PROJECT.uid);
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

  it('blocks a second approval after navigation until the first write finalizes', async () => {
    const first = faqResponse();
    const second = { ...first, revision: revision(3, { format: 'json' }) };
    const older = new Subject<MktgRevisionResponse>();
    const newer = new Subject<MktgRevisionResponse>();
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => of(id === first.revision.id ? first : second));
    store.approveRevision.mockReturnValueOnce(older).mockReturnValueOnce(newer);
    await render(`/documents/faq/living?revision=${first.revision.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await harness.navigateByUrl(`/documents/faq/living?revision=${second.revision.id}`);
    await settle();
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    component['onApprove']();
    expect(newer.observed).toBe(false);
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    expect(store.approveRevision).toHaveBeenCalledTimes(1);
    older.complete();
    await settle();
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(newer.observed).toBe(true);
    expect(store.approveRevision).toHaveBeenCalledTimes(2);
    newer.error(new HttpErrorResponse({ status: 500 }));
    await settle();
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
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

  it('omits Approve for a legacy-only pre-revision Markdown document', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'icp');
    if (!type) throw new Error('Missing synthetic Markdown type');
    const legacy = revision(1, { id: `legacy-${'a'.repeat(64)}`, origin: 'legacy', latest: true });
    store.getRevision.mockReturnValue(of({ ...revisionResponse(legacy), type, revisions: [legacy] }));
    await render(`/documents/icp/living?revision=${legacy.id}`);
    expect(harness.routeNativeElement?.querySelector('lfx-markdown-renderer')).not.toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(store.approveRevision).not.toHaveBeenCalled();
  });

  it('keeps a legacy Brand Kit unsupported without Markdown fallback or approval', async () => {
    const legacy = revision(1, { id: `legacy-${'a'.repeat(64)}`, origin: 'legacy', latest: true });
    store.getRevision.mockReturnValue(of({ ...revisionResponse(legacy), revisions: [legacy] }));
    await render(`/documents/brand-kit/living?revision=${legacy.id}`);
    expect(query('mktg-document-view-unsupported-asset')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-markdown-renderer')).toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(store.approveRevision).not.toHaveBeenCalled();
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

  it('says the document has no such revision on a 404', async () => {
    store.getRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render('/documents/brand-kit/living?revision=legacy-' + 'f'.repeat(64));

    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(query('mktg-document-view-title')?.tagName).toBe('H1');
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('Document');
    expect(query('mktg-document-view-error')?.textContent).toContain('This document has no such revision.');
    expect(query('mktg-document-view-document')).toBeNull();
  });

  it.each([401, 403])('asks for write access on a %s', async (status) => {
    store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));
    await render('/documents/icp/living');

    expect(query('mktg-document-view-error')?.textContent).toContain('You need write access to this project');
    expect(store.getRevision).not.toHaveBeenCalled();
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

  it('shows approved/current, approved/noncurrent and Draft states independently in the revision rows', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    const draft = revision(3);
    const current = revision(2, { latest: true, approval });
    const historical = revision(1, { approval: { ...approval, approvedBy: null } });
    store.getRevision.mockReturnValue(
      of({ ...revisionResponse(draft), revisions: [draft, current, historical], approvedCurrent: { revisionId: current.id, number: 2 } })
    );
    await render(`/documents/brand-kit/living?revision=${draft.id}`);
    expect(query('mktg-document-view-revision-label-2')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-revision-label-2')?.textContent).toBe('v2 · Approved · 13 Oct · Current');
    expect(query('mktg-document-view-revision-label-1')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-1')).toBeNull();
    expect(query('mktg-document-view-revision-label-1')?.textContent).toBe('v1 · Approved · 13 Oct');
    expect(query('mktg-document-view-revision-label-3')?.textContent).toContain('Draft');
    expect(query('mktg-document-view-revision-label-3')?.textContent).not.toContain('approved by');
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

  it('keeps an in-flight write subscribed when the page is destroyed', async () => {
    const pending = new Subject<unknown>();
    store.restoreRevision.mockReturnValue(pending);
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);
    const status = query('mktg-document-view-saving-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toBe('');
    query('mktg-document-view-viewed-make-current')?.click();
    await settle();
    expect(status?.textContent).toBe('Saving revision 1…');
    expect(status?.closest('[aria-busy]')).toBeNull();
    expect(query('mktg-document-view-viewed-make-current')?.textContent?.trim()).toBe('Saving…');
    expect((query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(pending.observed).toBe(true);
    harness.fixture.destroy();
    expect(pending.observed).toBe(true);
    pending.next({ ...detail, revision: RESTORED });
    pending.complete();
  });

  it('distinguishes a missing document from a missing revision', async () => {
    store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { code: 'MKTG_DOCUMENT_NOT_FOUND' } })));
    await render('/documents/brand-kit/living');
    expect(query('mktg-document-view-error')?.textContent).toContain('This document could not be found.');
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
  it('renders a Brand Kit revision on the kit’s web view, in the content column, from its sidecar — the book for print only, not the Markdown, not the framework view', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    const approved = { ...LATEST, approval };
    store.getRevision.mockReturnValue(
      of({ ...revisionResponse(approved), approval, approvedCurrent: { revisionId: approved.id, number: approved.number }, sidecar: kitSidecar() })
    );

    await render('/documents/brand-kit/living');

    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready.');
    expect(query('mktg-document-view-brand-kit')).not.toBeNull();
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    expect(panel?.scope()).toEqual({ projectUid: PROJECT.uid, agentKey: 'brand-kit', documentId: 'living', revisionId: LATEST.id });
    expect(panel?.content()).toMatchObject({ chapters: kitSidecar()['chapters'], kit: kitSidecar()['kit'] });
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(false);
    expect(query('mktg-comments-panel')?.closest('[aria-label="Revision details"]')).not.toBeNull();
    expect(query('mktg-document-view-framework')).toBeNull();
    expect(query('mktg-document-view-document')).toBeNull();
    expectContentColumn('brand-kit-web-view');
    expect(query('brand-kit-web-view-title')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent?.trim()).toBe(`v${LATEST.number}`);
    expect(query('mktg-document-view-brand-kit')?.parentElement?.parentElement?.className).toContain('@[800px]:grid-cols');
    expect(query('brand-kit-web-view-print')?.className).toContain('lfx-brand-kit-print-only');
    // Only a framework's print reads the project's kit: the kit is its own brand.
    expect(resolveBrandKit).not.toHaveBeenCalled();
    // Export to Google Slides reads this revision of the document, and its last export is looked up.
    expect(query('brand-kit-web-view-export-slides')?.querySelector('button')?.disabled).toBe(false);
    expect(slidesExport.last).toHaveBeenCalledWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
  });
});
