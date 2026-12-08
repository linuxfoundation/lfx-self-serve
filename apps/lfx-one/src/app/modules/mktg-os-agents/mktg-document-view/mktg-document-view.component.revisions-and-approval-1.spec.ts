// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { Router, NavigationEnd } from '@angular/router';
import { MKTG_DOCUMENT_TYPES, MKTG_POLL_RETRYING_TEXT, MKTG_RUN_POLL, VISIBILITY_POLL_WAKE_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import { MktgDocumentDetailResponse, MktgDocumentsResponse, MktgRevisionResponse, BrandKitReport } from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { NEVER, of, Subject, throwError, filter, firstValueFrom, take } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';
import {
  activeContext,
  BRAND_KIT,
  detail,
  expectContentColumn,
  harness,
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
  dialog,
} from './mktg-document-view.spec-helper';
import { Location } from '@angular/common';
import { brandKitReportV2RulesFixture } from '@lfx-one/shared/utils/__fixtures__/brand-kit-report-v2-rules.fixture';
import { faqReportV2Envelope } from '@lfx-one/shared/utils/__fixtures__/mktg-report-v2.fixture';
import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';
import { MktgApproveGapsFooterComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-footer.component';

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

  function faqResponse(): MktgRevisionResponse {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'faq');
    if (!type) throw new Error('Missing FAQ type');
    const selected = revision(2, { format: 'json', latest: true });
    return { ...revisionResponse(selected), type, markdown: JSON.stringify({ faq: [['About', [['What is it?', 'Open collaboration.', 'Docs']]]] }) };
  }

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
