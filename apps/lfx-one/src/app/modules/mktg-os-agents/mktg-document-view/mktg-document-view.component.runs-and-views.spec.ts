// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { Router } from '@angular/router';
import {
  BRAND_KIT_INTAKE,
  ICP_INTAKE,
  MKTG_DOCUMENT_TYPES,
  MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS,
  MKTG_POLL_MAX_BACKOFF_MS,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  MKTG_RUN_ACTIVE,
  MKTG_RUN_CLOSED,
  MKTG_AGENT_INTAKES,
  MKTG_AGENTS,
} from '@lfx-one/shared/constants';
import {
  MktgDocumentDetailResponse,
  MktgDocumentsResponse,
  MktgDocumentType,
  MktgGenerateProgress,
  MktgPendingGeneration,
  MktgRevisionResponse,
  MktgStoredAgentRun,
  MktgSlidesExportLastResponse,
} from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { mktgSentenceCaseLabel } from '@lfx-one/shared/utils/mktg-navigation.utils';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';

import { Title } from '@angular/platform-browser';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import { SYNTHETIC_ORG_NAME } from '../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import {
  activeContext,
  BRAND_KIT,
  detail,
  expectContentColumn,
  expectNoKitAssetChrome,
  expectTitleCardRunAgain,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  linkedinResponse,
  OLDER,
  preparedPending,
  print,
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
  subject,
  useFrameworkRevision,
  viewer,
} from './mktg-document-view.spec-helper';

describe('MktgDocumentViewComponent', () => {
  setUpDocumentView();

  /** #4636 owns one inert, screen-reader-only state host even while living progress is routed elsewhere. */
  function expectEmptyStateHost(): void {
    const host = query('mktg-document-view-live-state');
    if (!host) throw new Error('Missing host-owned live region');
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-live-state"]')).toHaveLength(1);
    expect(host.classList.contains('sr-only')).toBe(true);
    expect(host.getAttribute('role')).toBe('status');
    expect(host.getAttribute('aria-live')).toBe('polite');
    expect(host.textContent?.trim()).toBe('');
  }

  it('renders Member 360 as the structured type of this document, not a second viewer', async () => {
    const member360 = member360Fixture();
    store.getRevision.mockReturnValue(of({ ...member360Revision(), project: PROJECT.uid, member360 }));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('member-360-result')).not.toBeNull();
    expect(query('member-360-ranking')?.textContent).toContain(SYNTHETIC_ORG_NAME);
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-breadcrumb-current')?.textContent).toBe(`Member 360 · ${member360.period.label}`);
    const title = query('mktg-document-view-title-card');
    const actions = query('member-360-result-actions');
    expect(title?.contains(actions)).toBe(true);
    expect(
      Array.from(actions?.classList ?? [])
        .filter((token) => token !== 'ng-star-inserted')
        .join(' ')
    ).toBe('ml-auto flex flex-wrap items-center gap-4');
    expect(query('member-360-result')?.contains(actions)).toBe(false);
    const create = query('member-360-new-run');
    const download = query('member-360-download');
    expect(create?.textContent).toBe('Create another Member 360');
    expect(create?.className).toBe('text-sm font-medium text-blue-700 hover:underline');
    expect(create && download && create.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(download?.textContent?.trim()).toBe('Download workbook');
    expect(download?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(false);
    expect(download?.parentElement).toBe(actions);
    const invoke = vi.mocked(TestBed.inject(Member360Service).download);
    download?.querySelector('button')?.click();
    expect(invoke).toHaveBeenCalledOnce();
  });

  it('opens a stored Member 360 report without a subject, including after a user-context flicker', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), member360: member360Fixture() }));
    viewer.set(undefined);
    impersonating.set(true);
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('member-360-result')).not.toBeNull();
    const reads = [store.getDocument.mock.calls.length, store.getRevision.mock.calls.length, store.listDocuments.mock.calls.length];
    viewer.set({ sub: 'synthetic-writer' });
    await settle();
    viewer.set(undefined);
    await settle();
    expect([store.getDocument.mock.calls.length, store.getRevision.mock.calls.length, store.listDocuments.mock.calls.length]).toEqual(reads);
    expect(query('member-360-result')).not.toBeNull();
    expect(query('mktg-document-view-loading')).toBeNull();
  });

  it('settles an absent Member document read to its error with no Retry button, without relying on a subject or browser cache', async () => {
    viewer.set(undefined);
    store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('mktg-document-view-loading')).toBeNull();
    expect(query('mktg-document-view-error')?.textContent).toContain('no such revision');
    expect(query('mktg-document-view-retry')).toBeNull();
  });

  it('does not replace a prose document title with the typed document title', async () => {
    TestBed.inject(Title).setTitle('Baseline document · LFX');
    await render('/documents/brand-kit/living');
    expect(TestBed.inject(Title).getTitle()).toBe('Baseline document · LFX');
  });

  it.each(['living', 'one-off'] as const)('announces a stored %s document in exactly one live-state region', async (kind) => {
    const response = kind === 'living' ? revisionResponse(LATEST) : { ...member360Revision(), project: PROJECT.uid };
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render(`/documents/${response.type.agentKey}/${response.documentId}`);
    const regions = harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-live-state"]');
    expect(regions).toHaveLength(1);
    expect(regions?.[0].getAttribute('role')).toBe('status');
    expect(regions?.[0].getAttribute('aria-live')).toBe('polite');
    expect(regions?.[0].textContent?.trim()).toBeTruthy();
    expect(regions?.[0].closest('lfx-mktg-run-progress')).toBeNull();
    expect(progressReader().announceState()).toBe(false);
  });

  it.each(
    MKTG_DOCUMENT_TYPES.filter(
      (type) =>
        type.kind === 'run' &&
        // The audit is tracked too, but keeps its own receiver on this page (the AEO/GEO seam above).
        type.agentKey !== 'aeo-geo' &&
        MKTG_AGENT_INTAKES[type.catalogAgentId ?? '']?.tracksDocumentRun &&
        MKTG_AGENTS.some((agent) => agent.id === type.catalogAgentId && agent.status === 'active')
    )
  )('keeps one heading and leave line with writing/saving fallback when no feed exists for $itemLabel', async (type) => {
    const documentId = 'run-' + 'a'.repeat(24);
    const progress = { ...started('writing'), agentKey: type.agentKey, documentId };
    const response = { project: PROJECT.uid, type, documentId, revisions: [], approvedCurrent: null, runs: [progress] };
    store.getDocument.mockReturnValue(of(response));
    await render(`/documents/${type.agentKey}/${documentId}`);
    const noun = type.agentKey === 'linkedin-post' ? 'post' : 'report';
    expect(query('mktg-document-view-live-state')?.textContent).toBe(`${type.agentName} is working on your ${noun}.`);
    expect(query('mktg-document-view-run')?.querySelector('h2')?.textContent).toBe(`${type.agentName} is working on your ${noun}.`);
    expect(query('mktg-document-view-run-steps')?.textContent).toContain('Writing…');
    expect(query('mktg-document-view-run')?.querySelectorAll('h2')).toHaveLength(1);
    expect(query('mktg-document-view-run')?.textContent?.match(/You can leave this page — the agent keeps working\./g)).toHaveLength(1);
    expect(query('mktg-document-view-run')?.textContent).toContain('It will appear here when it is ready.');
    store.getDocument.mockReturnValue(of({ ...response, runs: [{ ...progress, state: 'storing' }] }));
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    component['onRefreshProgress']();
    await settle();
    expect(query('mktg-document-view-run-steps')?.textContent).toContain('Saving…');
    expect(query('mktg-document-view-run')?.textContent?.match(/You can leave this page — the agent keeps working\./g)).toHaveLength(1);
  });

  it.each(['writing', 'questions', 'storing'] as const)('redirects living %s progress and renders no live document blocks', async (state) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    store.getDocument.mockReturnValue(of({ ...detail, runs: [started(state)] }));
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/mktg-os-agents', BRAND_KIT.catalogAgentId],
      expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ run: 'b'.repeat(64) }) })
    );
    expect(progressReader().headless()).toBe(true);
    expect(query('mktg-document-view-run')).toBeNull();
    expectEmptyStateHost();
    expect(query('mktg-document-view-run-steps')).toBeNull();
  });

  it('uses the accepted locator to select server proof before its run URL replacement arrives', async () => {
    const response = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(response);
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component['handoffRunId'].set('b'.repeat(64));
    await settle();
    expect(component['runParam']()).toBe('');
    response.next({ ...detail, current: null, revisions: [], runs: [started('writing')] });
    await settle();
    expect(navigate).toHaveBeenCalledWith(
      ['/mktg-os-agents', BRAND_KIT.catalogAgentId],
      expect.objectContaining({ queryParams: expect.objectContaining({ run: 'b'.repeat(64) }), replaceUrl: true })
    );
    expect(query('brand-kit-web-view')).toBeNull();
    expect(store.getDocument).toHaveBeenCalledOnce();
  });

  it.each(['discarded', 'superseded'] as const)('explains a %s selected run instead of a blank page, with no active controls or polling', async (state) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const closedAt = '2026-10-19T13:00:00Z';
    const run = { ...started(state), closedAt };
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [run, { ...started('writing'), runId: 'c'.repeat(64) }] }));
    await render(`/documents/brand-kit/living?run=${run.runId}`);
    expect(store.getDocument).toHaveBeenCalledWith(PROJECT.uid, 'brand-kit', 'living', false, undefined, false, run.runId);
    const message = query('mktg-document-view-closed-message')?.textContent?.trim();
    if (state === 'discarded') {
      expect(message).toContain('This run was discarded at');
      expect(message).toContain('19 Oct 2026');
      expect(message).not.toContain('a newer run was started');
    } else expect(message).toBe('A newer run replaced this one.');
    const link = query('mktg-document-view-newer-run');
    expect(link?.textContent?.trim()).toBe('View started runs');
    expect(link?.getAttribute('href')).toContain('/documents?project=');
    for (const id of [
      'mktg-document-view-run',
      'mktg-document-view-run-steps',
      'mktg-run-activity-steps',
      'mktg-document-view-progress-retry',
      'mktg-document-view-intake-link',
    ])
      expect(query(id)).toBeNull();
    const reads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3 * MKTG_RUN_POLL.intervalMs);
    expect(store.getDocument).toHaveBeenCalledTimes(reads);
    expect(store.retryRun).not.toHaveBeenCalled();
  });

  it.each(['discarded', 'superseded'] as const)('opens the exact replacement of a %s run when optional public metadata is present', async (state) => {
    const replacedBy = 'c'.repeat(64);
    const run = { ...started(state), closedAt: '2026-10-19T13:00:00Z', closedBy: 'Synthetic writer', replacedBy };
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [run] }));
    await render(`/documents/brand-kit/living?run=${run.runId}`);
    const message = query('mktg-document-view-closed-message')?.textContent?.trim();
    if (state === 'discarded') expect(message).toBe('This run was discarded by Synthetic writer at 19 Oct 2026, 13:00; a newer run was started.');
    else expect(message).toBe('A newer run replaced this one.');
    const link = query('mktg-document-view-newer-run');
    expect(link?.textContent?.trim()).toBe('Open the newer run');
    const target = new URL(link?.getAttribute('href') ?? '', 'http://localhost');
    expect(target.pathname).toBe('/mktg-os-agents/documents/brand-kit/living');
    expect(target.searchParams.get('run')).toBe(replacedBy);
    expect(target.searchParams.get('project')).toBe(PROJECT.slug);
    expect(target.searchParams.has('revision')).toBe(false);
  });

  it.each([
    { closedBy: null, closedAt: '2026-10-19T13:00:00Z', message: 'This run was discarded at 19 Oct 2026, 13:00.' },
    { closedBy: 'Synthetic writer', closedAt: undefined, message: 'This run was discarded by Synthetic writer.' },
    { closedBy: null, closedAt: undefined, message: 'This run was discarded.' },
  ])('omits unknown closure facts: $message', async ({ closedBy, closedAt, message }) => {
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [{ ...started('discarded'), closedBy, closedAt }] }));
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe(message);
    expect(query('mktg-document-view-newer-run')?.getAttribute('href')).toBe('/mktg-os-agents/documents?project=testorbit');
  });

  it('settles an already open run page when the next timer read reports discard', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const run = started('writing');
    store.getDocument.mockReturnValueOnce(of({ ...detail, current: null, revisions: [], runs: [run] }));
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [{ ...run, state: 'discarded' }] }));
    await render(`/documents/brand-kit/living?run=${run.runId}`);
    expect(progressReader().headless()).toBe(true);
    expect(query('mktg-document-view-run-steps')).toBeNull();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenLastCalledWith(PROJECT.uid, 'brand-kit', 'living', true, undefined, false, run.runId);
    expect(query('mktg-document-view-closed-run')).not.toBeNull();
    expect(query('mktg-document-view-run-steps')).toBeNull();
    expect(query('mktg-document-view-progress-retry')).toBeNull();
  });

  it.each([
    ['prepared', 'discarded'],
    ['recovered', 'discarded'],
    ['recovered', 'superseded'],
    ['one-off', 'discarded'],
    ['one-off', 'superseded'],
  ] as const)('cancels the %s creator stream on %s metadata before a failing body read can retain active state', async (kind, state) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const type = kind === 'one-off' ? MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post') : BRAND_KIT;
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic run type');
    const documentId = type.kind === 'run' ? 'run-' + 'a'.repeat(24) : 'living';
    const pending = preparedPending();
    pending.request = { ...pending.request, intake, agentId: intake.agentId, documentId };
    const attempt = {
      runId: 'b'.repeat(64),
      priorVersion: 0,
      session: { agentId: pending.request.agentId, sessionId: 'synthetic-closed-session', ownerToken: 'synthetic-proof' },
    };
    pending.attempt = attempt;
    const attempts = TestBed.inject(MktgRunAttemptService);
    if (kind === 'prepared') vi.mocked(attempts.consume).mockReturnValue({ subject: 'synthetic-owner', pending });
    else vi.mocked(attempts.load).mockReturnValue(pending);
    const events = new Subject<MktgGenerateProgress>();
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(events);
    const response = { ...detail, type, documentId };
    const run = { ...started('writing'), agentKey: type.agentKey, documentId };
    store.getDocument.mockReturnValueOnce(of({ ...response, runs: [run] }));
    store.getDocument.mockReturnValue(of({ ...response, runs: [{ ...run, state }] }));
    store.getRevision
      .mockReturnValueOnce(of({ ...revisionResponse(LATEST), type, documentId }))
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    await render(`/documents/${type.agentKey}/${documentId}?` + (kind === 'prepared' ? 'generation=synthetic-closed-handoff' : `run=${attempt.runId}`));
    expect(events.observed).toBe(true);
    const navigate = vi.mocked(TestBed.inject(Router).navigate);
    navigate.mockClear();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(events.observed).toBe(false);
    expect(query('mktg-document-view-closed-run')).not.toBeNull();
    expect(store.getRevision).toHaveBeenCalledOnce(); // Closure skips the now-failing body read.
    events.next({ type: 'questions', pending: { attempt, questionsId: 'c'.repeat(64), questions: [] } });
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(attempts.prepare).not.toHaveBeenCalled();
    expect(query('mktg-document-view-closed-run')).not.toBeNull();
    events.complete();
  });

  it('does not invent a closure time or person for a legacy discarded run', async () => {
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [started('discarded')] }));
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe('This run was discarded.');
  });

  it.each(['cancelled', 'rejected'])('retries the same public run redirect after navigation is %s', async (outcome) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const response = { ...detail, runs: [started('writing')] };
    store.getDocument.mockReturnValue(of(response));
    const navigate = vi.mocked(TestBed.inject(Router).navigate);
    navigate.mockClear();
    if (outcome === 'rejected') navigate.mockRejectedValueOnce(new Error('Synthetic cancelled route'));
    else navigate.mockResolvedValueOnce(false);
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(navigate).toHaveBeenCalledTimes(1);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(component['errorText']()).toContain('The run page could not be opened');
    expect(component['redirectedRun']).toBe('');
    component['onPublicProgress']({ detail: response, view: null });
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenLastCalledWith(
      ['/mktg-os-agents', BRAND_KIT.catalogAgentId],
      expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ run: 'b'.repeat(64) }) })
    );
    component['onPublicProgress']({ detail: response, view: null });
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(query('mktg-document-view-run')).toBeNull();
  });

  it('keeps a Started run with no stored revision headless until the stored document lands', async () => {
    const runId = 'b'.repeat(64);
    store.getDocument.mockReturnValue(
      of({
        ...detail,
        current: null,
        revisions: [],
        runs: [{ project: PROJECT.uid, agentKey: BRAND_KIT.agentKey, documentId: 'living', runId, state: 'writing', startedAt: '2026-10-22T05:00:00Z' }],
      })
    );
    await render(`/documents/${BRAND_KIT.agentKey}/living?run=${runId}`);
    expect(store.getRevision).not.toHaveBeenCalled();
    expect(query('mktg-document-view-error')).toBeNull();
    expect(query('mktg-document-view-run')).toBeNull();
    expect(progressReader().headless()).toBe(true);
    expect(progressReader().runState()).toBe('writing');
    expect(query('mktg-document-view-title-loading')).not.toBeNull();
    expect(query('mktg-document-view-title')).toBeNull();
    const progress = harness.routeDebugElement?.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
    expect(progress['generatingLabel']()).toBe('Working on Brand kit');
    store.getDocument.mockReturnValue(of(detail));
    await harness.navigateByUrl(`/documents/${BRAND_KIT.agentKey}/living?run=${runId}&revision=${LATEST.id}`, MktgDocumentViewComponent);
    await settle();
    expect(store.getRevision).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, BRAND_KIT.agentKey, 'living', LATEST.id, true);
    expect(query('mktg-document-view-loading')).toBeNull();
    expect(query('mktg-document-view-error')).toBeNull();
  });

  it('ignores a living generation token for a Member document without submitting another run', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), member360: member360Fixture() }));
    await render('/documents/member-360/run-0123456789abcdef01234567?generation=synthetic-living-handoff');
    expect(query('member-360-result')).not.toBeNull();
    expect(store.listDocuments).toHaveBeenCalledWith(PROJECT.uid);
    expect(TestBed.inject(MktgRunAttemptService).consume).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    expect(query('mktg-document-view-run')).toBeNull();
  });

  function writingActivity(): MktgGenerateProgress {
    return {
      type: 'activity',
      activity: [{ id: 'synthetic-writing', kind: 'writing', label: 'Writing the synthetic asset', status: 'running', startedAt: '2026-10-19T08:00:00Z' }],
    };
  }

  it.each(['file', 'invalid'])('opens a plain failed document as a public intake hint with only safe source %s', async (source) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    if (!type) throw new Error('Missing synthetic type');
    const documentId = 'run-' + 'a'.repeat(24);
    store.getDocument.mockReturnValue(
      of({
        project: PROJECT.uid,
        type,
        documentId,
        revisions: [],
        approvedCurrent: null,
        runs: [{ ...started('failed'), agentKey: type.agentKey, documentId }],
      })
    );
    const attempts = TestBed.inject(MktgRunAttemptService);
    vi.mocked(attempts.prepare).mockReturnValue('generation-failed-intake');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await render(`/documents/linkedin-post/${documentId}?source=${source}&content_text=private-marker`);
    query('mktg-document-view-intake-link')?.querySelector('button')?.click();
    await settle();
    expect(attempts.save).toHaveBeenCalledWith(expect.objectContaining({ state: 'failed', request: expect.objectContaining({ documentId, answers: {} }) }));
    const queryParams = navigate.mock.calls.at(-1)?.[1]?.queryParams;
    expect(queryParams).toMatchObject({ source: source === 'file' ? 'file' : 'text', questions: 'generation-failed-intake' });
    expect(JSON.stringify(queryParams)).not.toContain('private-marker');
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
  });

  it.each(['writing', 'questions'] as const)('reconnects an owned %s cache to a server questions pause after a plain-URL return', async (state) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic type');
    const documentId = 'run-' + 'a'.repeat(24);
    const attempt = {
      documentId,
      runId: 'b'.repeat(64),
      priorVersion: 0,
      session: { agentId: intake.agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' },
    };
    const pending: MktgPendingGeneration = {
      request: { agentId: intake.agentId, intake, projectUid: PROJECT.uid, documentId, answers: {} },
      state,
      attempt,
      updatedAt: new Date().toISOString(),
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    vi.mocked(attempts.load).mockReturnValue(pending);
    vi.mocked(attempts.prepare).mockReturnValue('generation-resumed-questions');
    const events = new Subject<MktgGenerateProgress>();
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(events);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store.getDocument.mockReturnValue(
      of({
        project: PROJECT.uid,
        type,
        documentId,
        revisions: [],
        approvedCurrent: null,
        runs: [{ ...started('questions'), agentKey: type.agentKey, documentId }],
      })
    );
    await render(`/documents/linkedin-post/${documentId}`);
    expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledExactlyOnceWith(pending);
    expect(query('mktg-document-view-intake-link')?.querySelector('button')?.disabled).toBe(true);
    events.next({ type: 'questions', pending: { attempt, questionsId: 'a'.repeat(64), questions: [] } });
    await settle();
    expect(navigate).toHaveBeenCalledWith(
      expect.arrayContaining([intake.agentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ questions: 'generation-resumed-questions' }) })
    );
  });

  it.each(['failed', 'questions'] as const)('opens the LinkedIn intake from %s with the document-scoped shared token', async (state) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic one-off registration');
    const documentId = 'run-' + 'a'.repeat(24);
    const pending: MktgPendingGeneration = {
      request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId, answers: {} },
      state: state === 'failed' ? 'writing' : state,
      attempt: {
        documentId,
        runId: 'b'.repeat(64),
        priorVersion: 0,
        session: { agentId: intake.agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' },
      },
      updatedAt: new Date().toISOString(),
    };
    if (state === 'questions' && pending.attempt)
      pending.pendingQuestions = {
        attempt: pending.attempt,
        questionsId: 'a'.repeat(64),
        questions: [{ key: 'voice', label: 'Voice', question: 'Which voice?', why: '', suggestedAnswer: '', basis: [] }],
      };
    const attempts = TestBed.inject(MktgRunAttemptService);
    vi.mocked(attempts.load).mockReturnValue(pending);
    vi.mocked(attempts.prepare).mockReturnValue('generation-synthetic-questions');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store.getDocument.mockReturnValue(
      of({ project: PROJECT.uid, type, documentId, revisions: [], approvedCurrent: null, runs: [{ ...started(state), agentKey: type.agentKey, documentId }] })
    );
    await render(`/documents/linkedin-post/${documentId}?run=${'b'.repeat(64)}`);
    if (state === 'questions') expect(query('mktg-document-view-live-state')?.textContent).toBe('Waiting for your answers.');
    if (state === 'failed') {
      expect((query('mktg-document-view-failure-details') as HTMLDetailsElement | null)?.open).toBe(false);
      expect(query('mktg-document-view-progress-retry')?.querySelector('button')?.textContent?.trim()).toBe('Check on it again');
    }
    query('mktg-document-view-intake-link')?.querySelector('button')?.click();
    await settle();
    expect(attempts.load).toHaveBeenLastCalledWith(PROJECT.uid, intake.agentId, documentId);
    expect(attempts.prepare).toHaveBeenCalledWith(pending.request, true);
    if (state === 'failed') expect(attempts.save).toHaveBeenCalledWith(expect.objectContaining({ state: 'failed', attempt: pending.attempt }));
    expect(navigate).toHaveBeenCalledWith(
      expect.arrayContaining([intake.agentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ questions: 'generation-synthetic-questions' }) })
    );
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
  });

  it('returns a validated no-answers 409 to the intake through the existing visit-only prepared token', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === ICP_INTAKE.agentId);
    if (!type) throw new Error('Missing synthetic ICP type');
    const request = { agentId: ICP_INTAKE.agentId, intake: ICP_INTAKE, projectUid: PROJECT.uid, newRun: true, answers: { project_name: 'Synthetic ICP' } };
    const conflict = {
      code: MKTG_RUN_ACTIVE,
      message: 'Another writer has a run in progress.',
      activeRunId: 'c'.repeat(64),
      state: 'writing',
      agentKey: type.agentKey,
      documentId: 'living',
      startedBy: 'Another writer',
      startedByViewer: false,
      startedAt: '2026-10-19T12:00:00.000Z',
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    vi.mocked(attempts.consume).mockReturnValueOnce({ subject: 'synthetic-sub', pending: { request, state: 'draft', updatedAt: new Date().toISOString() } });
    vi.mocked(attempts.prepare).mockReturnValue('generation-synthetic-conflict');
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: conflict })));
    store.getDocument.mockReturnValue(of({ ...detail, type, revisions: [], runs: [] }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await render('/documents/icp/living?generation=synthetic-start');
    expect(attempts.save).toHaveBeenCalledWith(expect.objectContaining({ request, state: 'failed', activeRunConflict: conflict }));
    expect(attempts.prepare).toHaveBeenCalledWith(request, true);
    expect(navigate).toHaveBeenCalledWith(
      expect.arrayContaining([ICP_INTAKE.agentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ questions: 'generation-synthetic-conflict', mode: null, generation: null }) })
    );
    expect(query('mktg-document-view-failure-reply')).toBeNull();
  });

  it('consumes an accepted one-off only with its exact document scope and resumes the shared poll', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic one-off registration');
    const documentId = 'run-' + 'a'.repeat(24);
    const pending: MktgPendingGeneration = {
      request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId, answers: {} },
      attempt: {
        documentId,
        runId: 'b'.repeat(64),
        session: { agentId: intake.agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' },
        priorVersion: 0,
      },
      state: 'writing',
      updatedAt: new Date().toISOString(),
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    const service = TestBed.inject(MktgAgentRunService);
    vi.mocked(attempts.consume).mockReturnValue({ subject: subject(), pending });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate');
    store.getDocument.mockReturnValue(
      of({
        project: PROJECT.uid,
        type,
        documentId,
        revisions: [],
        approvedCurrent: null,
        runs: [{ ...started('writing'), agentKey: type.agentKey, documentId }],
      })
    );
    await render(`/documents/linkedin-post/${documentId}?generation=synthetic-accepted`);
    expect(attempts.consume).toHaveBeenCalledWith('synthetic-accepted', PROJECT.uid, intake.agentId, documentId);
    expect(router.url).toContain(`run=${'b'.repeat(64)}`);
    expect(router.url).not.toContain('generation=');
    expect(navigate).toHaveBeenCalledExactlyOnceWith([], expect.objectContaining({ replaceUrl: true, queryParams: { run: 'b'.repeat(64), generation: null } }));
    expect(store.getDocument).toHaveBeenCalledTimes(1);
    expect(service.resume).toHaveBeenCalledExactlyOnceWith(pending);
    await settle(); // The token-to-run URL replacement must not start a second read/resume cycle.
    expect(store.getDocument).toHaveBeenCalledTimes(1);
    expect(service.resume).toHaveBeenCalledExactlyOnceWith(pending);
    expect(query('mktg-document-view-run')).not.toBeNull();
    expectNoKitAssetChrome();
  });

  it('treats a one-off result poll refused as closed (409 MKTG_RUN_CLOSED) as no failure: the record read ends on the closed run', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic one-off registration');
    const documentId = 'run-' + 'a'.repeat(24);
    const pending: MktgPendingGeneration = {
      request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId, answers: {} },
      attempt: {
        documentId,
        runId: 'b'.repeat(64),
        session: { agentId: intake.agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' },
        priorVersion: 0,
      },
      state: 'writing',
      updatedAt: new Date().toISOString(),
    };
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { code: MKTG_RUN_CLOSED } }))
    );
    const response = { project: PROJECT.uid, type, documentId, revisions: [], approvedCurrent: null };
    // The result poll's refusal arrives before a record read lists the run as closed.
    store.getDocument.mockReturnValueOnce(of({ ...response, runs: [] }));
    store.getDocument.mockReturnValue(of({ ...response, runs: [{ ...started('discarded'), agentKey: type.agentKey, documentId }] }));
    await render(`/documents/linkedin-post/${documentId}?generation=synthetic-accepted`);
    expect(query('mktg-document-view-failure-reply')).toBeNull();
    expect(query('mktg-document-view-closed-run')).toBeNull();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe('This run was discarded.');
    expect(query('mktg-document-view-failure-reply')).toBeNull();
    vi.useRealTimers();
  });

  it.each(['discarded', 'superseded'] as const)(
    'treats a kit result poll refused as closed (409 MKTG_RUN_CLOSED) as no failure: the record read ends on the %s run',
    async (state) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const pending = preparedPending();
      pending.attempt = {
        runId: 'b'.repeat(64),
        priorVersion: 0,
        session: { agentId: pending.request.agentId, sessionId: 'synthetic-closed-session', ownerToken: 'synthetic-proof' },
      };
      vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
      vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { code: MKTG_RUN_CLOSED } }))
      );
      // The result poll's refusal arrives before a record read lists the run as closed.
      store.getDocument.mockReturnValueOnce(of({ ...detail, runs: [started('writing')] }));
      store.getDocument.mockReturnValue(of({ ...detail, runs: [{ ...started('writing'), state }] }));
      await render('/documents/brand-kit/living?generation=synthetic-closed-handoff');
      expect(query('mktg-document-view-failure-reply')).toBeNull();
      expect(query('mktg-document-view-closed-run')).toBeNull();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe(
        state === 'discarded' ? 'This run was discarded.' : 'A newer run replaced this one.'
      );
      expect(query('mktg-document-view-failure-reply')).toBeNull();
      expect(query('mktg-document-view-error')).toBeNull();
      vi.useRealTimers();
    }
  );

  it.each([false, true])('does not synchronously replace a one-off handoff without a run id (attempt present: %s)', async (hasAttempt) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    const intake = MKTG_AGENT_INTAKES[type?.catalogAgentId ?? ''];
    if (!type || !intake) throw new Error('Missing synthetic one-off registration');
    const documentId = 'run-' + 'a'.repeat(24);
    const pending: MktgPendingGeneration = {
      ...preparedPending(),
      request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId, answers: {} },
    };
    if (hasAttempt)
      pending.attempt = { documentId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-unaccepted', ownerToken: 'synthetic-proof' } };
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    store.getDocument.mockReturnValue(of({ project: PROJECT.uid, type, documentId, revisions: [], approvedCurrent: null, runs: [] }));
    await render(`/documents/linkedin-post/${documentId}?generation=synthetic-unaccepted`);
    expect(TestBed.inject(Router).url).toContain('generation=synthetic-unaccepted');
    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledExactlyOnceWith(pending);
  });

  it('lands a confirmed restored intake on its form instead of waiting for a stored view or header action', async () => {
    const pending = { ...preparedPending(), state: 'failed' as const, requiresReattachment: true, attempt: undefined };
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(of({ type: 'restored', pending, message: 'Reattach source files.' }));
    store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { code: 'MKTG_DOCUMENT_NOT_FOUND' } })));
    await render('/documents/brand-kit/living?generation=synthetic-restored');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/mktg-os-agents', BRAND_KIT_INTAKE.agentId], {
      queryParams: expect.objectContaining({ project: PROJECT.slug, generation: null, mode: 'new' }),
      replaceUrl: true,
    });
    expect(query('mktg-document-view-run-again')?.textContent?.trim()).toBe('Open intake');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toContain(`/${BRAND_KIT_INTAKE.agentId}?project=${PROJECT.slug}&mode=new`);
  });

  it('does not synchronously replace a living generation token even with an accepted run id', async () => {
    const pending = preparedPending();
    pending.attempt = {
      runId: 'b'.repeat(64),
      priorVersion: 0,
      session: { agentId: pending.request.agentId, sessionId: 'synthetic-living', ownerToken: 'synthetic-proof' },
    };
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [] }));
    await render('/documents/brand-kit/living?generation=synthetic-living');
    expect(TestBed.inject(Router).url).toContain('generation=synthetic-living');
    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledExactlyOnceWith(pending);
  });

  it('does not overwrite another cached one-off attempt with the selected server run failure', async () => {
    const response = linkedinResponse();
    const intake = MKTG_AGENT_INTAKES[response.type.catalogAgentId ?? ''];
    if (!intake) throw new Error('Missing synthetic one-off intake');
    const pending: MktgPendingGeneration = {
      request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId: response.documentId, answers: {} },
      attempt: {
        documentId: response.documentId,
        runId: 'c'.repeat(64),
        priorVersion: 0,
        session: { agentId: intake.agentId, sessionId: 'synthetic-newer', ownerToken: 'synthetic-proof' },
      },
      state: 'writing',
      updatedAt: new Date().toISOString(),
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    const cache = TestBed.runInInjectionContext(() => new MktgRunAttemptService());
    cache.save(pending);
    vi.mocked(attempts.load).mockImplementation((...args) => cache.load(...args));
    vi.mocked(attempts.prepare).mockImplementation((...args) => cache.prepare(...args));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store.getDocument.mockReturnValue(
      of({ ...response, revisions: [], runs: [{ ...started('failed'), agentKey: response.type.agentKey, documentId: response.documentId }] })
    );
    await render(`/documents/linkedin-post/${response.documentId}?run=${'b'.repeat(64)}`);
    query('mktg-document-view-intake-link')?.querySelector('button')?.click();
    await settle();
    expect(attempts.prepare).toHaveBeenCalledWith(pending.request, true);
    const token = navigate.mock.calls.at(-1)?.[1]?.queryParams?.['questions'];
    expect(typeof token).toBe('string');
    expect(attempts.save).not.toHaveBeenCalled();
    expect(cache.consume(token, PROJECT.uid, intake.agentId, response.documentId)?.pending).toMatchObject({
      state: 'writing',
      attempt: { runId: 'c'.repeat(64) },
    });
    cache.clear(PROJECT.uid, intake.agentId, cache.subject(), response.documentId);
  });

  it('keeps a prepared hint neutral until the first server observation, without claiming writing or absence', async () => {
    const pending = preparedPending();
    const metadata = new Subject<MktgDocumentDetailResponse>();
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: subject(), pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(NEVER);
    store.getDocument.mockReturnValue(metadata);
    await render('/documents/brand-kit/living?generation=synthetic-prepared');
    expect(progressReader().runState()).toBeNull();
    expect(query('mktg-document-view-run-loading')?.getAttribute('aria-label')).toBe('Checking the run…');
    expect(query('mktg-document-view-loading')).toBeNull();
    expect(query('mktg-document-view-run')).toBeNull();
    expect(query('mktg-document-view-revision-chip')).toBeNull();
  });

  it('keeps a prepared run writing after its first metadata read fails, then resumes polling', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    // Jitter pinned at the floor: the retry waits exactly the healthy interval.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const pending = preparedPending();
    const events = new Subject<MktgGenerateProgress>();
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: 'synthetic-owner', pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(events);
    store.getDocument
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValue(of({ ...detail, revisions: [], runs: [started('writing')] }));
    await render('/documents/brand-kit/living?generation=synthetic-prepared');
    events.next({ type: 'submitted' }); // The real SDK always emits the server ACK before activity.
    events.next(writingActivity());
    await settle();
    expect(progressReader().runState()).toBe('writing');
    expect(progressReader()['warning']()).toBe(MKTG_POLL_RETRYING_TEXT);
    // The progress reader is headless here, so the view's one quiet status line is the only line; never an error box.
    expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-error')).toBeNull();
    expect(query('mktg-document-view-retry')).toBeNull();
    vi.advanceTimersByTime(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(2);
    expect(progressReader()['warning']()).toBe('');
    expect(progressReader().runState()).toBe('writing');
  });

  it('keeps activity writing after submitted, and never regresses storing when activity arrives later', async () => {
    const pending = preparedPending();
    const events = new Subject<MktgGenerateProgress>();
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: 'synthetic-owner', pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(events);
    store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [started('writing')] }));
    await render('/documents/brand-kit/living?generation=synthetic-prepared');
    events.next({ type: 'submitted' });
    events.next(writingActivity());
    await settle();
    expectEmptyStateHost();
    expect(progressReader().runState()).toBe('writing');
    const run: MktgStoredAgentRun = {
      agentId: pending.request.agentId,
      projectUid: PROJECT.uid,
      sessionId: 'synthetic-session',
      ownerToken: 'synthetic-proof',
      answers: pending.request.answers,
      versions: [{ version: 1, document: '# Synthetic output', createdAt: '2026-10-19T08:00:00Z' }],
      savedAt: '2026-10-19T08:00:00Z',
    };
    store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [started('storing')] }));
    events.next(mktgRunProgressFixture('document', run, 1));
    events.next(writingActivity());
    await settle();
    expect(progressReader().runState()).toBe('storing');
    expect(TestBed.inject(MktgDependencyService).notifyDocumentsChanged).toHaveBeenCalledWith(PROJECT.uid);
    store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [{ ...started('failed'), failureText: 'The agent could not complete this run' }] }));
    events.next({ type: 'failed', failureText: '' });
    await settle();
    expect(query('mktg-document-view-failure-reply')?.textContent).toContain('The agent could not complete this run');
    expect(query('mktg-document-view-live-state')?.textContent).toBe(`The ${mktgSentenceCaseLabel(BRAND_KIT.itemLabel)} wasn't finished`);
  });

  it('logs a sanitized resume failure instead of silently losing the run, without leaking the owner proof', async () => {
    const pending = preparedPending();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(TestBed.inject(MktgRunAttemptService).consume).mockReturnValue({ subject: 'synthetic-owner', pending });
    vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 503, url: '/synthetic?ownerToken=SYNTHETIC_PRIVATE_PROOF' }))
    );
    store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [] }));
    try {
      await render('/documents/brand-kit/living?generation=synthetic-prepared');
      expect(log).toHaveBeenCalledWith('Failed to confirm Marketing OS run', { status: 503 });
      expect(JSON.stringify(log.mock.calls)).not.toContain('SYNTHETIC_PRIVATE_PROOF');
      expect(query('mktg-document-view-failure-reply')?.textContent).toContain('could not be confirmed');
      expect(query('mktg-document-view-live-state')?.textContent).toBe('The run could not be confirmed.');
      expect(query('mktg-document-view-retry-note')?.textContent).toContain('Your intake is kept; open the intake form to continue.');
      expect(query('mktg-document-view-retry-note')?.textContent).not.toContain('start the');
      expect(query('mktg-document-view-intake-link')).not.toBeNull();
    } finally {
      log.mockRestore();
    }
  });

  it.each(
    MKTG_DOCUMENT_TYPES.filter((type) => type.catalogAgentId && MKTG_AGENTS.some((agent) => agent.id === type.catalogAgentId && agent.status !== 'active')).map(
      (type) => type.agentKey
    )
  )('offers no dead intake actions for inactive %s documents', async (agentKey) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === agentKey);
    if (!type) throw new Error('Missing inactive synthetic type');
    const documentId = type.kind === 'run' ? 'run-' + 'a'.repeat(24) : 'living';
    store.getDocument.mockReturnValue(
      of({ ...detail, type, documentId, revisions: [], runs: [{ ...started('failed'), agentKey: type.agentKey, documentId }] })
    );
    await render(`/documents/${agentKey}/${documentId}`);
    expect(query('mktg-document-view-run-again')).toBeNull();
    expect(query('mktg-document-view-intake-link')).toBeNull();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
  });

  it.each(['writing', 'questions', 'storing', 'failed'] as const)(
    'reads a durable %s run without submitting Generate or inventing a revision',
    async (state) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [started(state)] }));
      // Plain document intent retains its header; selected active-run navigation is covered separately.
      await render('/documents/brand-kit/living?type=drop&profile=drop');
      expect(!!query('mktg-document-view-run')).toBe(state === 'failed');
      expect(query('mktg-document-view-revision-chip')).toBeNull();
      // Main #4068 keeps Run again available after the server read; the active-run guard owns the click.
      expect(query('mktg-document-view-run-again')?.textContent?.trim()).toBe('Run again');
      expect(query('mktg-document-view-run-again')?.getAttribute('href')).toContain(`/${BRAND_KIT_INTAKE.agentId}?project=${PROJECT.slug}&mode=new`);
      if (state !== 'failed') expect(progressReader().headless()).toBe(true);
      expect(query('brand-kit-web-view-header')).toBeNull();
      expect(!!query('mktg-document-view-intake-link')).toBe(state === 'failed');
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
      if (state === 'questions') {
        // The card polls the waiting state at the run page's interval, so a second browser sees new questions without a click.
        vi.advanceTimersByTime(3 * MKTG_RUN_POLL.questionsIntervalMs);
        expect(store.getDocument).toHaveBeenCalledTimes(4);
        expect(progressReader().runState()).toBe('questions');
        expectEmptyStateHost();
      }
      if (state === 'failed') {
        expect(query('mktg-document-view-failure-reply')?.textContent).toBe(started(state).failureText);
        const details = query('mktg-document-view-failure-details') as HTMLDetailsElement | null;
        expect(details?.open).toBe(false);
        expect(details?.querySelector('summary')?.textContent).toContain('Details');
        expect(details?.querySelector('summary')?.textContent).toContain(started(state).failureText);
        expect(query('mktg-document-view-retry-note')?.textContent).toContain(`start the ${mktgSentenceCaseLabel(BRAND_KIT.itemLabel)} over`);
        expect(query('mktg-document-view-intake-link')?.textContent?.trim()).toBe('Try again');
        expect(query('mktg-document-view-intake-link')?.querySelector('button')?.className).not.toContain('p-button-text');
        expect(query('mktg-document-view-progress-retry')?.querySelector('button')?.className).toContain('p-button-text');
        expect(query('mktg-document-view-failure-actions')?.textContent).toContain('only if you think it is still running; starts nothing new');
        // This is the plain-document case: no selected run in the route, hence the five-argument refresh.
        expect(new URL(TestBed.inject(Router).url, 'https://synthetic.example').searchParams.has('run')).toBe(false);
        expect(store.getDocument).toHaveBeenLastCalledWith(PROJECT.uid, BRAND_KIT.agentKey, 'living', false, 'b'.repeat(64));
        store.getDocument.mockReturnValue(of({ ...detail, revisions: [], runs: [started('writing')] }));
        query('mktg-document-view-progress-retry')?.querySelector('button')?.click();
        await settle();
        expect(store.retryRun).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, BRAND_KIT.agentKey, 'living', 'b'.repeat(64));
        expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
        expect(query('mktg-document-view-failure-reply')).toBeNull();
        expect(query('mktg-document-view-intake-link')).toBeNull();
      }
    }
  );

  it.each(['creator', 'other reader'] as const)('shows server-projected LinkedIn failure text inside W3 Details for the %s', async (reader) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'linkedin-post');
    if (!type) throw new Error('Missing synthetic LinkedIn type');
    const documentId = 'run-' + 'a'.repeat(24);
    const failureText = reader === 'creator' ? 'Synthetic agent reply.\nKeep these exact bytes <as text>.' : 'The agent stopped before producing a result.';
    viewer.set({ sub: reader === 'creator' ? 'synthetic-creator' : 'synthetic-other-writer' });
    // The BFF owns disclosure; a project reader never receives the creator's agent prose.
    store.getDocument.mockReturnValue(
      of({ ...detail, type, documentId, revisions: [], runs: [{ ...started('failed'), agentKey: type.agentKey, documentId, failureText }] })
    );
    await render(`/documents/linkedin-post/${documentId}`);
    const details = query('mktg-document-view-failure-details') as HTMLDetailsElement | null;
    const reply = query('mktg-document-view-failure-reply');
    expect(details?.open).toBe(false);
    expect(details?.contains(reply)).toBe(true);
    expect(reply?.textContent).toBe(failureText);
    expect(reply?.querySelector('as')).toBeNull();
    expect(query('mktg-document-view-intake-link')?.textContent?.trim()).toBe('Try again');
    expect(query('mktg-document-view-progress-retry')?.textContent?.trim()).toBe('Check on it again');
    expect(query('mktg-document-view-run-again')).toBeNull();
  });

  it.each(['writing', 'failed', 'missing', 'mismatch'] as const)(
    'returns an ICP generation failure to intake with %s retained recovery, never retrying the dead session',
    async (state) => {
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === ICP_INTAKE.agentId);
      if (!type) throw new Error('Missing registered ICP document type');
      const attempts = TestBed.inject(MktgRunAttemptService);
      const cache = TestBed.runInInjectionContext(() => new MktgRunAttemptService());
      cache.clear(PROJECT.uid, ICP_INTAKE.agentId); // Each vector owns its private cache; localStorage survives TestBed resets.
      const request = {
        projectUid: PROJECT.uid,
        agentId: ICP_INTAKE.agentId,
        intake: ICP_INTAKE,
        answers: { project_name: 'Retained synthetic ICP', github_url: 'https://github.com/synthetic-org/synthetic-orbit' },
      };
      if (state !== 'missing')
        cache.save({
          request,
          state: state === 'failed' ? 'failed' : 'writing',
          updatedAt: new Date().toISOString(),
          attempt: {
            runId: (state === 'mismatch' ? 'c' : 'b').repeat(64),
            priorVersion: 0,
            session: { agentId: ICP_INTAKE.agentId, sessionId: 'synthetic-dead-session', ownerToken: 'synthetic-proof' },
          },
        });
      vi.mocked(attempts.load).mockImplementation((...args) => cache.load(...args));
      vi.mocked(attempts.save).mockImplementation((...args) => cache.save(...args));
      vi.mocked(attempts.prepare).mockImplementation((...args) => cache.prepare(...args));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      store.getDocument.mockReturnValue(of({ ...detail, type, revisions: [], runs: [{ ...started('failed'), agentKey: type.agentKey }] }));
      await render('/documents/icp/living?run=' + 'b'.repeat(64));
      expect(query('mktg-document-view-retry-note')?.textContent).toContain(`start the ${mktgSentenceCaseLabel(type.itemLabel)} over`);
      expect(query('mktg-document-view-intake-link')?.querySelector('button')?.className).not.toContain('p-button-text');
      expect(query('mktg-document-view-progress-retry')?.querySelector('button')?.className).toContain('p-button-text');
      query('mktg-document-view-intake-link')?.querySelector('button')?.click();
      await settle();
      expect(store.retryRun).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/mktg-os-agents', ICP_INTAKE.agentId], expect.anything());
      const params = navigate.mock.calls.at(-1)?.[1]?.queryParams;
      expect(JSON.stringify(params)).not.toContain('synthetic-proof');
      if (state === 'missing' || state === 'mismatch') {
        expect(params?.['questions']).toBeNull();
        expect(attempts.save).not.toHaveBeenCalled();
        expect(attempts.prepare).not.toHaveBeenCalled();
      } else {
        expect(attempts.prepare).toHaveBeenCalledExactlyOnceWith(request, true);
        const restored = cache.consume(params?.['questions'], PROJECT.uid, ICP_INTAKE.agentId)?.pending;
        expect(restored).toMatchObject({ state: 'failed', request });
        expect(restored?.pendingQuestions).toBeUndefined();
        if (!restored) throw new Error('Missing synthetic retained failure');
        expect(cache.takeFreshDraft(restored)).toBe(false); // Resume authority never grants a new Generate.
      }
    }
  );

  it('keeps persistence Retry distinct from load Retry when a recorded-run check fails', async () => {
    store.getDocument.mockReturnValue(of({ ...detail, runs: [{ ...started('failed'), persistenceFailed: true }] }));
    store.retryRun.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-retry-note')?.textContent).toContain('The result could not be saved');
    expect(query('mktg-document-view-progress-retry')?.querySelector('button')?.className).not.toContain('p-button-text');
    expect(query('mktg-document-view-intake-link')?.querySelector('button')?.className).toContain('p-button-text');
    query('mktg-document-view-progress-retry')?.querySelector('button')?.click();
    await settle();
    expect(store.retryRun).toHaveBeenCalledTimes(1);
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-progress-retry"]')).toHaveLength(1);
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-retry"]')).toHaveLength(0);
    const runCard = query('mktg-document-view-run');
    const error = query('mktg-document-view-error');
    const actions = query('mktg-document-view-failure-actions');
    expect(runCard?.contains(error)).toBe(true);
    expect(error && actions && error.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(query('mktg-document-view-failure-reply')).not.toBeNull();
    expect(query('mktg-document-view-error')).not.toBeNull();
  });

  it('does not cancel or reconsume a prepared Generate when refresh is attempted before its ACK', async () => {
    const progress = new Subject<MktgGenerateProgress>();
    const pending: MktgPendingGeneration = {
      request: { agentId: BRAND_KIT_INTAKE.agentId, projectUid: PROJECT.uid, intake: BRAND_KIT_INTAKE, answers: {} },
      state: 'draft',
      updatedAt: '2026-10-15T12:00:00.000Z',
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    const service = TestBed.inject(MktgAgentRunService);
    vi.mocked(attempts.consume).mockReturnValueOnce({ subject: subject(), pending });
    vi.mocked(service.resume).mockReturnValue(progress);
    store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 }))).mockReturnValue(of(detail));
    await render('/documents/brand-kit/living?generation=synthetic-delayed-handoff');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing document receiver');
    expect(progress.observed).toBe(true);
    expect(progressReader()['warning']()).toBe(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-refresh-progress')).toBeNull();
    expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-error')).toBeNull();
    expect(query('mktg-document-view-retry')).toBeNull();
    component['onRefreshProgress']();
    await settle();
    expect(progress.observed).toBe(true);
    expect(attempts.consume).toHaveBeenCalledTimes(1);
    expect(service.resume).toHaveBeenCalledExactlyOnceWith(pending);
    expect(store.getDocument).toHaveBeenCalledTimes(1);
    vi.mocked(attempts.load).mockReturnValue({
      ...pending,
      state: 'writing',
      attempt: {
        runId: 'b'.repeat(64),
        session: { agentId: BRAND_KIT_INTAKE.agentId, sessionId: 'synthetic-delayed-session', ownerToken: 'synthetic-owner-capability' },
        priorVersion: 0,
      },
    });
    progress.next({ type: 'submitted' });
    await settle();
    expect(progress.observed).toBe(true);
    expect(TestBed.inject(Router).url).toContain('run=' + 'b'.repeat(64));
    expect(TestBed.inject(Router).url).not.toContain('generation=');
    component['onRefreshProgress']();
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(2);
    expect(attempts.consume).toHaveBeenCalledTimes(1);
    expect(service.resume).toHaveBeenCalledTimes(1);
    expect(query('mktg-document-view-error')).toBeNull();
  });

  it.each([LATEST, OLDER])('blocks revision links and Make current before the prepared ACK while viewing v$number', async (selected) => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.catalogAgentId === ICP_INTAKE.agentId);
    if (!type) throw new Error('Missing catalog ICP fixture');
    const approved = revision(3, { latest: true, approval: { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } } });
    const metadata = { ...detail, type, revisions: [approved, { ...LATEST, latest: false }, OLDER], approvedCurrent: { revisionId: approved.id, number: 3 } };
    let response: MktgDocumentDetailResponse = {
      ...metadata,
      approvedCurrent: null,
      revisions: metadata.revisions.map((row) => ({ ...row, approval: null })),
    };
    store.getDocument.mockImplementation(() => of(response));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) =>
      of({ ...revisionResponse(response.revisions.find((row) => row.id === id) ?? LATEST), ...response })
    );
    await render(`/documents/${type.agentKey}/living?revision=${selected.id}`);
    const reader = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!reader) throw new Error('Missing pre-ACK reader');
    response = metadata;
    reader['onPublicProgress']({ detail: metadata, view: null });
    await settle();
    const progress = new Subject<MktgGenerateProgress>();
    const pending: MktgPendingGeneration = {
      request: { agentId: ICP_INTAKE.agentId, projectUid: PROJECT.uid, intake: ICP_INTAKE, answers: {} },
      state: 'draft',
      updatedAt: new Date().toISOString(),
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    const service = TestBed.inject(MktgAgentRunService);
    vi.mocked(attempts.consume).mockReturnValueOnce({ subject: subject(), pending });
    vi.mocked(service.resume).mockReturnValue(progress);
    await harness.navigateByUrl(`/documents/${type.agentKey}/living?revision=${selected.id}&generation=synthetic-held-ack`, MktgDocumentViewComponent);
    await settle();
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing prepared receiver');
    const links = [...(harness.routeNativeElement?.querySelectorAll<HTMLAnchorElement>('[data-testid^="mktg-document-view-open-"]') ?? [])];
    expect(links.length).toBeGreaterThan(0);
    const url = TestBed.inject(Router).url;
    for (const link of links) {
      expect(link.getAttribute('aria-disabled')).toBe('true');
      expect(link.getAttribute('tabindex')).toBe('-1');
      expect(link.getAttribute('href')).toBeNull();
      link.click();
    }
    const writes = [...(harness.routeNativeElement?.querySelectorAll<HTMLButtonElement>('[data-testid^="mktg-document-view-restore-"]') ?? [])];
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.every((button) => button.disabled)).toBe(true);
    component['onRestore'](OLDER);
    component['onApprove']();
    await settle();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(progress.observed).toBe(true);
    expect(attempts.consume).toHaveBeenCalledTimes(1);
    expect(service.resume).toHaveBeenCalledExactlyOnceWith(pending);
    expect(store.restoreRevision).not.toHaveBeenCalled();
    expect(store.approveRevision).not.toHaveBeenCalled();
    vi.mocked(attempts.load).mockReturnValue({
      ...pending,
      state: 'writing',
      attempt: {
        runId: 'b'.repeat(64),
        priorVersion: 0,
        session: { agentId: ICP_INTAKE.agentId, sessionId: 'synthetic-held-session', ownerToken: 'synthetic-owner' },
      },
    });
    progress.next({ type: 'submitted' });
    await settle();
    expect(progress.observed).toBe(true);
    expect(service.resume).toHaveBeenCalledTimes(1);
    expect(component['submittingGeneration']()).toBe(false);
  });

  it.each(['b'.repeat(64), '', 'c'.repeat(64)])('confirms a fast completed receipt only for its explicit run selector (%s)', async (selector) => {
    const pending: MktgPendingGeneration = {
      request: { agentId: BRAND_KIT_INTAKE.agentId, projectUid: PROJECT.uid, intake: BRAND_KIT_INTAKE, answers: {} },
      attempt: {
        session: { agentId: BRAND_KIT_INTAKE.agentId, sessionId: 'synthetic-fast-run', ownerToken: 'synthetic-proof' },
        priorVersion: 0,
        runId: 'b'.repeat(64),
      },
      state: 'writing',
      updatedAt: new Date().toISOString(),
    };
    const service = TestBed.inject(MktgAgentRunService);
    vi.mocked(TestBed.inject(MktgRunAttemptService).load).mockReturnValue(pending);
    const progress = new Subject<MktgGenerateProgress>();
    vi.mocked(service.resume).mockReturnValue(progress);
    await render('/documents/brand-kit/living' + (selector ? '?run=' + selector : ''));
    if (selector !== pending.attempt?.runId) {
      expect(service.resume).not.toHaveBeenCalled();
      return;
    }
    expect(service.resume).toHaveBeenCalledTimes(1);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
    const completed: MktgStoredAgentRun = {
      agentId: BRAND_KIT_INTAKE.agentId,
      projectUid: PROJECT.uid,
      sessionId: 'synthetic-fast-run',
      ownerToken: 'synthetic-proof',
      answers: {},
      savedAt: pending.updatedAt,
      versions: [
        {
          version: 1,
          document: '# Exact fast result',
          createdAt: pending.updatedAt,
          documentLocation: { agentKey: BRAND_KIT.agentKey, documentId: 'living', revisionId: OLDER.id },
        },
      ],
    };
    progress.next(mktgRunProgressFixture('document', completed, 1));
    await settle();
    expect(navigate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ revision: OLDER.id, mode: null }) })
    );
  });

  it.each((['document', 'persisted'] as const).flatMap((event) => ['agent', 'project', 'document', 'valid'].map((binding) => ({ event, binding }))))(
    'binds a $event receipt to the requested catalog/project/document ($binding)',
    async ({ event, binding }) => {
      await render('/documents/brand-kit/living');
      const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
      const other = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey !== BRAND_KIT.agentKey);
      if (!component || !other) throw new Error('Missing synthetic receiver binding fixtures');
      const pending: MktgPendingGeneration = {
        request: { agentId: BRAND_KIT_INTAKE.agentId, projectUid: PROJECT.uid, intake: BRAND_KIT_INTAKE, answers: {} },
        state: 'writing',
        updatedAt: new Date().toISOString(),
      };
      const run: MktgStoredAgentRun = {
        agentId: BRAND_KIT_INTAKE.agentId,
        projectUid: binding === 'project' ? 'synthetic-other-project' : PROJECT.uid,
        sessionId: 'synthetic-binding-session',
        ownerToken: 'synthetic-owner',
        answers: {},
        savedAt: new Date().toISOString(),
        versions: [
          {
            version: 1,
            document: '# Synthetic accepted asset',
            createdAt: new Date().toISOString(),
            documentLocation: {
              agentKey: binding === 'agent' ? other.agentKey : BRAND_KIT.agentKey,
              documentId: binding === 'document' ? 'run-0123456789abcdef01234567' : 'living',
              revisionId: LATEST.id,
            },
          },
        ],
      };
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      const changed = vi.mocked(TestBed.inject(MktgDependencyService).notifyDocumentsChanged);
      changed.mockClear();
      component['onProgress'](mktgRunProgressFixture(event, run, 1), pending);
      await settle();
      if (binding === 'valid') {
        expect(navigate).toHaveBeenCalledExactlyOnceWith(
          [expect.any(String), 'documents', BRAND_KIT.agentKey, 'living'],
          expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ project: PROJECT.slug, revision: LATEST.id, mode: null }) })
        );
        expect(changed).toHaveBeenCalledWith(PROJECT.uid);
      } else {
        expect(navigate).not.toHaveBeenCalled();
        expect(changed).not.toHaveBeenCalled();
        expect(component['errorText']()).toContain('receipt belongs to another asset');
        expect(component['submittingGeneration']()).toBe(false);
      }
    }
  );

  it.each((['document', 'persisted'] as const).flatMap((event) => [false, true].map((receipted) => ({ event, receipted }))))(
    'does not substitute a newer cached receipt for selected $event v1 (receipt=$receipted)',
    async ({ event, receipted }) => {
      await render('/documents/brand-kit/living');
      const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
      if (!component) throw new Error('Missing selected outcome receiver');
      const pending: MktgPendingGeneration = {
        request: { agentId: BRAND_KIT_INTAKE.agentId, projectUid: PROJECT.uid, intake: BRAND_KIT_INTAKE, answers: {} },
        state: 'writing',
        updatedAt: new Date().toISOString(),
      };
      const location = { agentKey: BRAND_KIT.agentKey, documentId: 'living', revisionId: OLDER.id };
      const run: MktgStoredAgentRun = {
        agentId: BRAND_KIT_INTAKE.agentId,
        projectUid: PROJECT.uid,
        sessionId: 'synthetic-newer-session',
        ownerToken: 'synthetic-newer-proof',
        answers: {},
        savedAt: new Date().toISOString(),
        versions: [
          { version: 1, document: '# Older replay', createdAt: '2026-10-21T09:00:00Z', documentLocation: receipted ? location : undefined },
          { version: 2, document: '# Newer cached document', createdAt: '2026-10-21T10:00:00Z', documentLocation: { ...location, revisionId: LATEST.id } },
        ],
      };
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      component['onProgress'](mktgRunProgressFixture(event, run, 1), pending);
      await settle();
      if (receipted) {
        expect(navigate).toHaveBeenCalledExactlyOnceWith(
          expect.anything(),
          expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ project: PROJECT.slug, revision: OLDER.id, mode: null }) })
        );
      } else {
        expect(navigate).not.toHaveBeenCalled();
        expect(component['localProgress']()).toBe('storing');
      }
    }
  );

  it.each(['metadata', 'body'])(
    'keeps checking through repeated %s failures at the capped backoff, never stops, and the line clears on a good read',
    async (failure) => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(1);
      store.getDocument.mockReturnValue(of({ ...detail, runs: [started('writing')] }));
      await render('/documents/brand-kit/living');
      if (failure === 'metadata') store.getDocument.mockReturnValue(of({ ...detail, runs: [started('writing')], progressUnavailable: true }));
      else {
        const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
        component['localProgress'].set('writing'); // Creator's local pre-ACK body polling; a selected ACK intentionally redirects to its run.
        await settle();
        store.getRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      }
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.timeoutMs + MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(progressReader()['warning']()).toBe(MKTG_POLL_RETRYING_TEXT);
      // The headless progress reader renders no line, so the view shows the one quiet status line beside the loaded body.
      expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-refresh-warning"]')).toHaveLength(1);
      expect(query('mktg-document-view-refresh-warning')?.getAttribute('role')).toBe('status');
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-refresh-progress')).toBeNull();
      expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Current');
      const count = store.getDocument.mock.calls.length;
      await vi.advanceTimersByTimeAsync(MKTG_POLL_MAX_BACKOFF_MS);
      expect(store.getDocument).toHaveBeenCalledTimes(count + 1);
      store.getDocument.mockReturnValue(of(detail));
      store.getRevision.mockReturnValue(of(revisionResponse(LATEST)));
      await vi.advanceTimersByTimeAsync(MKTG_POLL_MAX_BACKOFF_MS);
      await settle();
      expect(progressReader()['warning']()).toBe('');
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Current');
    }
  );

  it('retains an acknowledged current-pointer write when a later metadata poll fails', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    store.getDocument.mockReturnValue(of({ ...detail, runs: [started('writing')] }));
    await render('/documents/brand-kit/living');
    query('mktg-document-view-restore-1')?.click();
    await settle();
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    store.getDocument.mockReturnValue(of({ ...component['view'](), progressUnavailable: true }));
    vi.advanceTimersByTime(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(query('mktg-document-view-current-2')).toBeNull();
    expect(progressReader()['warning']()).toBe(MKTG_POLL_RETRYING_TEXT);
  });

  it.each(['subject', 'null-context'])('clears private presentation and cancels polling on %s changes', async (change) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    store.getDocument.mockReturnValueOnce(of({ ...detail, revisions: [], runs: [started('writing')] })).mockReturnValue(NEVER);
    await render('/documents/brand-kit/living');
    if (change === 'subject') subject.set('other-synthetic-owner');
    else activeContext.set(null);
    await settle();
    expect(query('mktg-document-view-run')).toBeNull();
    expect(query('mktg-document-view-revision-chip')).toBeNull();
    const count = store.getDocument.mock.calls.length;
    vi.advanceTimersByTime(3 * MKTG_RUN_POLL.intervalMs);
    expect(store.getDocument).toHaveBeenCalledTimes(count);
  });

  it('keeps an accepted restore write but never presents its receipt to another subject', async () => {
    const pending = new Subject<unknown>();
    store.restoreRevision.mockReturnValue(pending);
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);
    query('mktg-document-view-viewed-make-current')?.click();
    await settle();
    store.getRevision.mockReturnValue(NEVER);
    subject.set('other-synthetic-owner');
    await settle();
    expect(pending.observed).toBe(true);
    pending.next({ ...detail, revision: RESTORED });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-notice')).toBeNull();
    expect(query('mktg-document-view-revision-chip')).toBeNull();
  });

  it('retains the route project scope for Run again while active context is temporarily null', async () => {
    await render('/documents/brand-kit/living?project=route-synthetic&profile=drop');
    const instance: unknown = harness.routeDebugElement?.componentInstance;
    if (!(instance instanceof MktgDocumentViewComponent)) throw new Error('Missing routed document instance');
    activeContext.set(null);
    await settle();
    expect(instance['runAgainParams']()).toMatchObject({ project: 'route-synthetic', mode: 'new' });
  });

  it.each(['brand-kit', 'foundation-message', 'boilerplates'])('keeps malformed %s assets out of Markdown fallback without hiding history', async (key) => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === key);
    if (!type) throw new Error('Missing synthetic structured type');
    store.getDocument.mockReturnValue(of({ ...detail, type }));
    store.getRevision.mockReturnValue(
      of({ ...revisionResponse(LATEST), type, revision: { ...LATEST, format: 'json' }, markdown: '{malformed synthetic asset' })
    );
    await render(`/documents/${key}/living`);
    expect(query('mktg-document-view-unsupported-asset')).not.toBeNull();
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/mktg-os-agents/' + type.catalogAgentId + '?project=testorbit&mode=new');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-document-view-revisions')).not.toBeNull();
  });

  it('opens the latest ICP Markdown revision when no revision is asked for', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === 'icp');
    if (!type) throw new Error('Missing synthetic ICP document type');
    store.getDocument.mockReturnValue(of({ ...detail, type }));
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type }));
    TestBed.inject(Title).setTitle('Baseline document · LFX');
    await render('/documents/icp/living');

    expect(TestBed.inject(Title).getTitle()).toBe('Baseline document · LFX');
    expect(store.getDocument).toHaveBeenCalledWith('proj-1', 'icp', 'living', false);
    expect(store.getRevision).toHaveBeenCalledWith('proj-1', 'icp', 'living', LATEST.id, true);
    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit ICP');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/mktg-os-agents/' + type.catalogAgentId + '?project=testorbit&mode=new');
    expect(harness.routeNativeElement?.querySelectorAll('h1')).toHaveLength(1);
    expect(query('mktg-document-view-document')?.querySelector('h2')?.textContent).toBe('Revision 2');
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Revision 2 of 2');
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Current');
    expect(query('mktg-document-view-revision-label-2')?.textContent).toBe('v2 · Draft · 13 Oct · Current');
    const currentBadge = query('mktg-document-view-current-2');
    for (const token of ['bg-blue-700', 'text-white', 'font-bold', 'rounded-full', 'text-[12px]']) {
      expect(currentBadge?.classList.contains(token)).toBe(true);
    }
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-current-since-2')).toBeNull();
    expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).toContain('/families/positioning-brand?project=testorbit');
    expect(query('mktg-document-view-back-link')).toBeNull();
  });

  it('omits project query state from parent links when context is absent', async () => {
    await render('/documents/brand-kit/living');
    activeContext.set(null);
    await settle();
    expect(query('mktg-breadcrumb-link-0')?.getAttribute('href')).not.toContain('project=');
    expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).not.toContain('project=');
  });

  it('requests an explicit current pointer even when its revision is missing from the summaries', async () => {
    const missing = `000003-${'3'.repeat(64)}`;
    store.getDocument.mockReturnValue(of({ ...detail, current: { revisionId: missing, changedAt: '2026-10-15T13:00:00.000Z', changedBy: { name: null } } }));
    store.getRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render('/documents/brand-kit/living');
    expect(store.getRevision).toHaveBeenCalledExactlyOnceWith('proj-1', 'brand-kit', 'living', missing, true);
    expect(query('mktg-document-view-error')?.textContent).toContain('This document has no such revision.');
    expect(query('mktg-document-view-document')).toBeNull();
  });

  it('can repair a missing current target from the surviving revision without inventing a date or back link', async () => {
    const survivor = { ...OLDER, createdAt: null };
    const current = { revisionId: `000003-${'3'.repeat(64)}`, changedAt: '2026-10-19T11:00:00.000Z', changedBy: { name: 'The selector' } };
    const survivingDetail = { ...detail, revisions: [survivor], current };
    store.getRevision.mockReturnValue(of({ ...survivingDetail, revision: survivor, markdown: '# Surviving revision' }));
    store.restoreRevision.mockReturnValue(
      of({
        ...survivingDetail,
        current: { ...current, revisionId: survivor.id },
        revisions: [{ ...survivor, latest: true }],
        revision: { ...survivor, latest: true },
      })
    );
    await render(`/documents/brand-kit/living?revision=${survivor.id}`);
    expect(query('mktg-document-view-viewed-make-current')?.textContent).toContain('Make current');
    query('mktg-document-view-viewed-make-current')?.click();
    await settle();
    expect(store.restoreRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', survivor.id, {
      expectedCurrentId: current.revisionId,
      expectedCurrentChangedAt: current.changedAt,
    });
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Current');
    expect(query('mktg-document-view-notice')?.textContent).toContain('Revision 1 is now current.');
  });

  it('a newer Draft shows the export explanation instead of exporting the approved current', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    const approved = revision(1, { latest: true, approval });
    const draft = revision(3, { latest: false });
    const approvedCurrent = { revisionId: approved.id, number: 1 };
    const revisions = [draft, approved];
    const selected = {
      ...revisionResponse(draft),
      revisions,
      approvedCurrent,
      sidecar: kitSidecar({ ...brandKitTestRevision(), projectName: 'Synthetic draft only' }),
    };
    store.getRevision.mockReturnValue(of(selected));
    store.getApprovedRevision.mockReturnValue(of({ ...revisionResponse(approved), approval, revisions, approvedCurrent, sidecar: kitSidecar() }));
    await render(`/documents/brand-kit/living?revision=${draft.id}`);
    expect(query('mktg-document-view-version')?.textContent).toContain('v3');
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(true);
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Project writer');
    expect(query('mktg-brand-kit-print')?.getAttribute('data-revision')).toBe('V1.0');
    expect(query('brand-kit-web-view-print')?.textContent).not.toContain('Synthetic draft only');
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('brand-kit-web-view-download-pdf')).toBeNull();
    expect(query('brand-kit-web-view-approval-required')?.textContent).toContain('Export is available once this version is approved');
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it.each([true, false])('passes the viewed framework Draft state (%s) through to its export panel', async (viewingDraft) => {
    useFrameworkRevision(viewingDraft);
    await render('/documents/foundation-message/living');
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(viewingDraft);
    const actions = query('mktg-document-view-title-actions');
    expect(actions?.querySelector('[data-testid="mktg-document-view-run-again"]')?.textContent?.trim()).toBe('Create a new version');
    expect(query('mktg-framework-view-actions')).toBeNull();
    if (viewingDraft) {
      expect(actions?.querySelector('[data-testid="mktg-framework-view-approval-required"]')?.textContent?.trim()).toBe(
        'Export is available once this version is approved'
      );
      expect(query('mktg-framework-view-download-pdf')).toBeNull();
      const approve = actions?.querySelector<HTMLButtonElement>('[data-testid="mktg-document-view-approve"] button');
      expect(approve?.textContent?.trim()).toBe('Approve');
      expect(approve?.classList.contains('p-button-success')).toBe(false);
      expect(approve?.classList.contains('p-button-sm')).toBe(false);
    } else {
      expect(Array.from(actions?.querySelectorAll('lfx-button') ?? [], (button) => button.textContent?.trim())).toEqual([
        'Export to Google Slides',
        'Download PDF',
      ]);
      expect(query('mktg-framework-view-download-pdf')?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(false);
      expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(true);
    }
  });

  it.each(['foundation-message', 'brand-kit'] as const)(
    'does not insert approved-current loading above %s tabs during a metadata-only re-read',
    async (agentKey) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
      if (agentKey === 'foundation-message') useFrameworkRevision();
      else {
        const selected = { ...LATEST, format: 'json' as const, approval };
        const response = { ...revisionResponse(selected), approval, sidecar: kitSidecar(), approvedCurrent: { revisionId: selected.id, number: 2 } };
        store.getDocument.mockReturnValue(of(response));
        store.getRevision.mockReturnValue(of(response));
      }
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({ projectUid: PROJECT.uid, agentKey, documentId: 'living', revisionId: LATEST.id });
      await render(`/documents/${agentKey}/living`);
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic approved view');
      const tabsId = agentKey === 'foundation-message' ? 'mktg-framework-view-tabs' : 'brand-kit-web-view-tabs';
      const tabs = query(tabsId);
      expect(tabs).not.toBeNull();
      const top = tabs?.getBoundingClientRect().top;
      const pending = new Subject<MktgRevisionResponse>();
      store.getApprovedRevision.mockReturnValue(pending);
      const newer = { ...loaded.revision, id: revision(3).id, number: 3, approval };
      const next = { ...loaded, revisions: [newer, { ...loaded.revision, latest: false }], approvedCurrent: { revisionId: newer.id, number: 3 } };
      store.getDocument.mockReturnValue(of(next));
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(pending.observed).toBe(true);
      expect(component['approvedView']().loading).toBe(true);
      expect(component['approvedReadIsExplicit']()).toBe(false);
      expect(query('mktg-document-view-content')?.textContent).not.toContain('Loading the approved current');
      expect(query(tabsId)).toBe(tabs);
      expect(tabs?.getBoundingClientRect().top).toBe(top);
      pending.next({ ...next, revision: newer, approval });
      pending.complete();
      await settle();
      expect(component['approvedView']().loading).toBe(false);
      expect(query(tabsId)).toBe(tabs);
      expect(tabs?.getBoundingClientRect().top).toBe(top);
    }
  );

  it.each(['loading', 'error'] as const)('keeps approved PDF/Slides disabled while the approved payload is %s', async (state) => {
    useFrameworkRevision();
    store.getApprovedRevision.mockReturnValue(state === 'loading' ? NEVER : throwError(() => new HttpErrorResponse({ status: 500 })));
    await render('/documents/foundation-message/living');
    const text = query('mktg-document-view-framework')?.textContent;
    expect(text).toContain(state === 'loading' ? 'Loading the approved current' : 'The approved current could not be loaded');
    expect(query('mktg-framework-view-download-pdf')?.querySelector('button')?.disabled).toBe(true);
    expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.disabled).toBe(true);
    expect(query('mktg-framework-view-print')).toBeNull();
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'foundation-message', documentId: 'living' });
  });

  it('keeps the approved PDF printable while secondary reads hide the screen content', async () => {
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(false);
    slidesExport.last.mockReturnValue(NEVER);
    store.listDocuments.mockReturnValue(NEVER);
    await render('/documents/foundation-message/living');
    const content = query('mktg-document-view-content');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(content?.classList.contains('print:block')).toBe(true);
    expect(query('mktg-framework-view-print')?.closest('[data-testid="mktg-document-view-content"]')).toBe(content);
    expect(query('mktg-framework-print')?.textContent).toContain('V2.0');
    const download = query('mktg-framework-view-download-pdf')?.querySelector('button');
    expect(download?.disabled).toBe(false);
    download?.click();
    await settle();
    expect(print.printNow).toHaveBeenCalled();
    expect(content?.classList.contains('hidden')).toBe(true);
  });

  it.each([
    ['history', false],
    ['empty', false],
    ['error', false],
    ['history', true],
    ['empty', true],
    ['error', true],
  ] as const)('settles a first %s export-history answer (after the paint cap: %s)', async (answer, afterCap) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingLast = new Subject<MktgSlidesExportLastResponse>();
    const pendingDownstream = new Subject<MktgDocumentsResponse>();
    slidesExport.last.mockReturnValue(pendingLast);
    store.listDocuments.mockReturnValue(pendingDownstream);
    await render('/documents/foundation-message/living');
    const tabs = query('mktg-framework-view-tabs');
    const panel = query('mktg-slides-export-panel');
    const exporter = query('mktg-framework-view-slides-export');
    const placeholder = query('mktg-slides-export-lookup-loading');
    const content = query('mktg-document-view-content');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    expect(placeholder?.closest('[data-testid="mktg-document-view-content"]')).toBe(content);
    expect(tabs).not.toBeNull();
    expect(panel).not.toBeNull();
    expect(exporter?.classList.contains('hidden')).toBe(false);
    expect(placeholder?.classList.contains('h-[1lh]')).toBe(true);
    expect(placeholder?.querySelector('[data-variant="rows"]')).not.toBeNull();
    expect(query('mktg-slides-export-last-link')).toBeNull();
    expect(panel && tabs && panel.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    pendingDownstream.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(true);
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-slides-export-panel')).toBe(panel);
    expect(query('mktg-slides-export-lookup-loading')).toBe(placeholder);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    await vi.advanceTimersByTimeAsync(MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS - 1);
    await settle();
    expect(content?.classList.contains('hidden')).toBe(true);
    if (afterCap) {
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(content?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-document-view-content-skeleton')).toBeNull();
      expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
      expect(exporter?.classList.contains('hidden')).toBe(true);
      expect(query('mktg-slides-export-panel')).toBeNull();
      expect(query('mktg-slides-export-lookup-loading')).toBeNull();
      expect(query('mktg-framework-view-tabs')).toBe(tabs);
    }
    if (answer === 'error') {
      pendingLast.error(new HttpErrorResponse({ status: 503 }));
    } else {
      pendingLast.next({
        last:
          answer === 'empty'
            ? null
            : {
                schema: 'mktg-slides-export/v1',
                project: PROJECT.uid,
                agentKey: 'foundation-message',
                documentId: 'living',
                revisionId: LATEST.id,
                revisionNumber: LATEST.number,
                contentSha256: LATEST.contentSha256,
                mode: 'create',
                deckId: 'SyntheticDeck',
                link: 'https://docs.google.com/presentation/d/SyntheticDeck/edit',
                title: 'Synthetic framework export',
                slideCount: 1,
                assets: ['framework'],
                branded: { kit: false, logo: false, backgrounds: 0, text_colors: 0, fonts: 0, bars: 0, logos: 0, logos_skipped: 0, tables_header: null },
                exportedAt: '2026-10-28T09:39:00Z',
                agentVersion: '1.0.0',
              },
        latestRevision: null,
      });
      pendingLast.complete();
    }
    await settle();
    expect(query('mktg-slides-export-lookup-loading')).toBeNull();
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    if (answer === 'history') {
      expect(query('mktg-slides-export-panel')).not.toBeNull();
      if (!afterCap) expect(query('mktg-slides-export-panel')).toBe(panel);
      expect(query('mktg-slides-export-last-link')?.textContent).toContain('Open the last export');
      expect(query('mktg-slides-export-last-link')?.getAttribute('href')).toBe('https://docs.google.com/presentation/d/SyntheticDeck/edit');
    } else if (answer === 'error' && afterCap) {
      expect(exporter?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-slides-export-check-again')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    } else {
      expect(exporter?.classList.contains('hidden')).toBe(true);
      expect(query('mktg-slides-export-panel')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')).toBeNull();
    }
    const settledPanel = query('mktg-slides-export-panel');
    await vi.advanceTimersByTimeAsync(MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS);
    await settle();
    if (answer === 'error') {
      expect(exporter?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-slides-export-check-again')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.disabled).toBe(true);
    } else {
      expect(query('mktg-slides-export-panel')).toBe(settledPanel);
    }
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(slidesExport.start).not.toHaveBeenCalled();
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
  });

  it.each(['destroy', 'scope'] as const)('clears the pending export-history paint timer on %s change', async (change) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const schedule = vi.spyOn(globalThis, 'setTimeout');
    const cancel = vi.spyOn(globalThis, 'clearTimeout');
    useFrameworkRevision();
    slidesExport.last.mockReturnValue(NEVER);
    await render('/documents/foundation-message/living');
    const timerIndex = schedule.mock.calls.findIndex((call) => call[1] === MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS);
    expect(timerIndex).toBeGreaterThanOrEqual(0);
    const timer = schedule.mock.results[timerIndex].value;
    if (change === 'destroy') {
      harness.fixture.destroy();
    } else {
      store.getDocument.mockReturnValue(of(detail));
      store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
      await harness.navigateByUrl('/documents/brand-kit/living', MktgDocumentViewComponent);
      await settle();
    }
    expect(cancel).toHaveBeenCalledWith(timer);
    schedule.mockRestore();
    cancel.mockRestore();
  });

  it('empty first lookup: no export line ever shown and tabs settle with the later rail answer', async () => {
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    const commentsLoaded = signal(true);
    vi.spyOn(comments, 'loaded').mockImplementation(commentsLoaded);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingDownstream = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(pendingDownstream);
    await render('/documents/foundation-message/living');
    const content = query('mktg-document-view-content');
    const tabs = query('mktg-framework-view-tabs');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    expect(query('mktg-slides-export-lookup-loading')).toBeNull();
    expect(query('mktg-slides-export-panel')).toBeNull();
    pendingDownstream.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-slides-export-panel')).toBeNull();
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    await settle();
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(query('mktg-slides-export-panel')).toBeNull();
    commentsLoaded.set(false);
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it('settles an empty Brand Kit export lookup before its content and comments first paint', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'brand-kit',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingLast = new Subject<MktgSlidesExportLastResponse>();
    slidesExport.last.mockReturnValue(pendingLast);
    await render('/documents/brand-kit/living');
    const content = query('mktg-document-view-content');
    const tabs = query('brand-kit-web-view-tabs');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(tabs).not.toBeNull();
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    pendingLast.next({ last: null, latestRevision: null });
    pendingLast.complete();
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-slides-export-panel')).toBeNull();
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(query('brand-kit-web-view-tabs')).toBe(tabs);
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it('keeps document and last-export reads alive when user context resolves before approved bytes', async () => {
    const pendingApproved = new Subject<MktgRevisionResponse>();
    const pendingLast = new Subject<{ last: null; latestRevision: null }>();
    viewer.set(undefined);
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar(), approvedCurrent: { revisionId: OLDER.id, number: 1 } }));
    store.getApprovedRevision.mockReturnValue(pendingApproved);
    slidesExport.last.mockReturnValue(pendingLast);
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: PROJECT.uid, agentKey: 'brand-kit', documentId: 'living' });
    expect(pendingLast.observed).toBe(true);
    viewer.set({ sub: 'synthetic-resolved-subject' });
    impersonating.set(true);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(1);
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
    expect(pendingApproved.observed).toBe(true);
    expect(pendingLast.observed).toBe(true);
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    pendingLast.next({ last: null, latestRevision: null });
    pendingLast.complete();
  });

  it('shows a draft export explanation instead of disabled PDF and Slides actions', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    await render('/documents/brand-kit/living');
    expect(query('brand-kit-web-view-print')).toBeNull();
    expect(query('brand-kit-web-view-download-pdf')).toBeNull();
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('brand-kit-web-view-approval-required')?.textContent).toContain('Export is available once this version is approved');
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
  });

  it('renders a Boilerplates revision (JSON content) on the Boilerplates view, in the content column, with the sidecar’s report and word counts', async () => {
    const BOILERPLATES = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'boilerplates') as MktgDocumentType;
    const content = {
      bp: [
        { l: 'One-liner', max: 15, t: 'TestOrbit is the open release toolkit.' },
        { l: '25 words', max: 25, t: 'TestOrbit, a Linux Foundation project, is the open release toolkit.' },
        { l: '50 words', max: 50, t: 'TestOrbit, a Linux Foundation project, is the open release toolkit for platform teams.' },
        { l: '100 words', max: 100, t: 'TestOrbit, a Linux Foundation project. Learn more at testorbit.example.org.' },
      ],
    };
    const jsonRevision = revision(3, { latest: true, format: 'json', status: '' });
    store.getDocument.mockReturnValue(of({ ...detail, type: BOILERPLATES, revisions: [jsonRevision] }));
    store.getRevision.mockReturnValue(
      of({
        ...detail,
        type: BOILERPLATES,
        revisions: [jsonRevision],
        revision: jsonRevision,
        markdown: JSON.stringify(content),
        sidecar: {
          report: { sources_read: ['https://testorbit.example.org'], sources_failed: [], gaps: ['No launch year.'], notes: '' },
          checks: { word_counts: [6, 10, 13, 9], findings: [] },
          mode: 'draft',
        },
      })
    );

    await render('/documents/boilerplates/living');

    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready — 1 gap.');
    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit Boilerplates');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-framework-view')).toBeNull();
    expect(query('mktg-boilerplates-view-title')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent).toContain('v3');
    const runAgain = expectTitleCardRunAgain();
    expect(runAgain.getAttribute('href')).toBe('/mktg-os-agents/boilerplates?project=testorbit&mode=new');
    expect(query('mktg-boilerplates-view-text-0')?.textContent).toContain('TestOrbit is the open release toolkit.');
    expect(query('mktg-boilerplates-view-count-1')?.textContent).toContain('10 / 25 words');
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    expect(panel?.scope()).toEqual({ projectUid: PROJECT.uid, agentKey: 'boilerplates', documentId: 'living', revisionId: jsonRevision.id });
    expect(panel?.content()).toEqual(content);
    expectContentColumn('mktg-boilerplates-view');
    expect(query('mktg-comments-panel')?.closest('[aria-label="Revision details"]')).not.toBeNull();

    harness.routeNativeElement?.querySelector<HTMLButtonElement>('[data-testid="mktg-boilerplates-view-tab-sources"]')?.click();
    await settle();
    expect(query('mktg-boilerplates-view-gaps')?.textContent).toContain('No launch year.');
  });

  it('drops the previous project’s Brand Kit from the print the moment the project changes', async () => {
    useFrameworkRevision();
    // Project 1 has a kit; project 2's kit never resolves while the print is open.
    resolveBrandKit.mockImplementation((uid: string) => (uid === 'proj-1' ? of(brandKitTestRevision()) : NEVER));
    await render('/documents/foundation-message/living');
    await settle();
    const brand = (): string | null | undefined => query('mktg-framework-print')?.getAttribute('data-brand');
    expect(brand()).not.toBe('lf');

    activeContext.set({ uid: 'proj-2', name: 'Other', slug: 'other' });
    await settle();
    expect(resolveBrandKit).toHaveBeenCalledWith('proj-2');
    // Until project 2's kit arrives, the print is in the LF look — never project 1's brand.
    expect(brand() ?? 'lf').toBe('lf');
  });

  it('renders an FAQ revision (JSON content) on the FAQ view, in the content column, flagging what needs an answer', async () => {
    const FAQ = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'faq') as MktgDocumentType;
    const content = {
      faq: [
        [
          'About TestOrbit',
          [
            ['What is TestOrbit?', 'An open release toolkit.', 'Website'],
            ['How much does membership cost?', null, null],
          ],
        ],
      ],
    };
    const jsonRevision = revision(2, { latest: true, format: 'json', status: '' });
    store.getDocument.mockReturnValue(of({ ...detail, type: FAQ, revisions: [jsonRevision] }));
    store.getRevision.mockReturnValue(
      of({
        ...detail,
        type: FAQ,
        revisions: [jsonRevision],
        revision: jsonRevision,
        markdown: JSON.stringify(content),
        sidecar: {
          report: { sources_read: [], sources_failed: [], gaps: ['How much does membership cost?'], notes: '' },
          checks: { findings: [] },
          mode: 'draft',
        },
      })
    );

    await render('/documents/faq/living');

    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit FAQ');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-framework-view')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent).toContain('v2');
    expect(query('mktg-faq-view-title')).toBeNull();
    expect(query('mktg-comments-panel')).not.toBeNull();
    expect(query('mktg-faq-view-question-0-0')?.querySelector('lfx-mktg-field-comments')).not.toBeNull();
    expect(query('mktg-faq-view-metadata')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-mktg-slides-export')).toBeNull();
    expect(query('mktg-faq-view-question-0-0')?.textContent).toContain('An open release toolkit.');
    expect(query('mktg-faq-view-needs-answer-0-1')).not.toBeNull();
    expect(query('mktg-faq-view-unanswered-chip')).toBeNull();
    expect(query('mktg-faq-view-unanswered-open')).toBeNull();
    expect(query('mktg-faq-view-tab-unanswered')?.textContent).toContain('Needs an answer (1)');
    expect(query('mktg-faq-view-unanswered-callout')?.textContent).toContain('1 question needs an answer from your team.');
    expectContentColumn('mktg-faq-view');
  });
});
