// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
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
import { member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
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
  OLDER,
  preparedPending,
  print,
  progressReader,
  PROJECT,
  query,
  render,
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

  it('does not invent a closure time or person for a legacy discarded run', async () => {
    store.getDocument.mockReturnValue(of({ ...detail, current: null, revisions: [], runs: [started('discarded')] }));
    await render('/documents/brand-kit/living?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe('This run was discarded.');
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

  function writingActivity(): MktgGenerateProgress {
    return {
      type: 'activity',
      activity: [{ id: 'synthetic-writing', kind: 'writing', label: 'Writing the synthetic asset', status: 'running', startedAt: '2026-10-19T08:00:00Z' }],
    };
  }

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
});
