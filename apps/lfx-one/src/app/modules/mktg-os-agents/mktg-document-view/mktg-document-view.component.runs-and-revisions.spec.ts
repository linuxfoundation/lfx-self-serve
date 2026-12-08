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
  MKTG_POLL_MAX_BACKOFF_MS,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
  MKTG_RUN_ACTIVE,
  MKTG_RUN_CLOSED,
  MKTG_AGENT_INTAKES,
  MKTG_AGENTS,
} from '@lfx-one/shared/constants';
import {
  MktgDocumentDetailResponse,
  BrandKitReport,
  MktgDocumentsResponse,
  MktgGenerateProgress,
  MktgPendingGeneration,
  MktgStoredAgentRun,
} from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { mktgCommentFixture } from '@shared/testing/mktg-comments-test-service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { mktgSentenceCaseLabel } from '@lfx-one/shared/utils/mktg-navigation.utils';
import { brandKitReportV2RulesFixture } from '@lfx-one/shared/utils/__fixtures__/brand-kit-report-v2-rules.fixture';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { faqReportV2Envelope } from '@lfx-one/shared/utils/__fixtures__/mktg-report-v2.fixture';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';
import { MktgApproveGapsFooterComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-footer.component';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';

import { Title } from '@angular/platform-browser';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import { SYNTHETIC_ORG_NAME } from '../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import {
  activeContext,
  BRAND_KIT,
  detail,
  dialog,
  expectContentColumn,
  expectNoKitAssetChrome,
  expectTitleCardRunAgain,
  faqResponse,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  linkedinResponse,
  mockNineRevisionHistory,
  OLDER,
  preparedPending,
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
});
