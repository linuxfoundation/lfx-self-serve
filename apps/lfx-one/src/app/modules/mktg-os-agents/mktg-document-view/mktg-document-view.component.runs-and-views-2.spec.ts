// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import {
  BRAND_KIT_INTAKE,
  ICP_INTAKE,
  MKTG_DOCUMENT_TYPES,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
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
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import { SYNTHETIC_ORG_NAME } from '../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import {
  activeContext,
  BRAND_KIT,
  detail,
  expectContentColumn,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  linkedinResponse,
  OLDER,
  preparedPending,
  progressReader,
  PROJECT,
  query,
  render,
  resolveBrandKit,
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

  it('ignores a living generation token for a Member document without submitting another run', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), member360: member360Fixture() }));
    await render('/documents/member-360/run-0123456789abcdef01234567?generation=synthetic-living-handoff');
    expect(query('member-360-result')).not.toBeNull();
    expect(store.listDocuments).toHaveBeenCalledWith(PROJECT.uid);
    expect(TestBed.inject(MktgRunAttemptService).consume).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    expect(query('mktg-document-view-run')).toBeNull();
  });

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

  it('shows a draft export explanation instead of disabled PDF and Slides actions', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    await render('/documents/brand-kit/living');
    expect(query('brand-kit-web-view-print')).toBeNull();
    expect(query('brand-kit-web-view-download-pdf')).toBeNull();
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('brand-kit-web-view-approval-required')?.textContent).toContain('Export is available once this version is approved');
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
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
