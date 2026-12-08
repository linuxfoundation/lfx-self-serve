// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  BRAND_KIT_INTAKE,
  MKTG_DOCUMENT_TYPES,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  MKTG_AGENT_INTAKES,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
  LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY,
  LINKEDIN_PROFILE_EDIT_ORIGINS,
} from '@lfx-one/shared/constants';
import {
  MktgDocumentDetailResponse,
  MktgPendingGeneration,
  MktgRevisionResponse,
  MktgStoredAgentRun,
  MktgDocumentRunProgress,
  MktgRunFailureReason,
} from '@lfx-one/shared/interfaces';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import {
  activeContext,
  detail,
  expectNoKitAssetChrome,
  expectTitleCardRunAgain,
  harness,
  kitSidecar,
  LATEST,
  linkedinResponse,
  PROJECT,
  query,
  render,
  revisionResponse,
  settle,
  setUpDocumentView,
  started,
  store,
  subject,
  viewer,
  projectLookup,
} from './mktg-document-view.spec-helper';
import { MktgRunAnswersService } from '@services/mktg-run-answers.service';
import { MessageService } from 'primeng/api';

describe('MktgDocumentViewComponent', () => {
  setUpDocumentView();

  /** A return to the tab: the document reader debounces its wake, so the re-read starts only after that window. */
  async function wake(): Promise<void> {
    window.dispatchEvent(new Event('focus'));
    await new Promise((resolve) => setTimeout(resolve, VISIBILITY_POLL_WAKE_DEBOUNCE_MS));
    await settle();
  }

  it.each(['faq', 'linkedin-post'])('preserves %s capitalization in recorded-failure labels', async (agentKey) => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === agentKey);
    if (!type) throw new Error('Missing fixture type');
    const documentId = type.kind === 'run' ? 'run-0123456789abcdef01234567' : 'living';
    store.getDocument.mockReturnValue(of({ ...detail, type, documentId, revisions: [], runs: [{ ...started('failed'), agentKey, documentId }] }));
    await render(`/documents/${agentKey}/${documentId}`);
    expect(query('mktg-document-view-live-state')?.textContent).toBe(`The ${type.itemLabel} wasn't finished`);
    expect(query('mktg-document-view-retry-note')?.textContent).toContain(`start the ${type.itemLabel} over`);
  });

  it('shows neutral title and action placeholders until a living document resolves, with no Run again flash', async () => {
    const read = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(read);
    await render('/documents/brand-kit/living');
    expect(query('mktg-document-view-title-loading')).not.toBeNull();
    expect(query('mktg-document-view-action-loading')).not.toBeNull();
    expect(query('mktg-document-view-title-loading')?.querySelector('[data-variant="header"]')).not.toBeNull();
    expect(query('mktg-document-view-action-loading')?.querySelector('[data-variant="header"]')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-loading"]')).toHaveLength(1);
    expect(query('mktg-document-view-loading')?.getAttribute('role')).toBe('status');
    expect(query('mktg-document-view-loading')?.textContent?.trim()).toBe('Loading the document…');
    expect(query('mktg-document-view-title')).toBeNull();
    expect(query('mktg-document-view-run-again')).toBeNull();
    read.next({ ...revisionResponse(LATEST), sidecar: kitSidecar() });
    read.complete();
    await settle();
    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(query('mktg-document-view-action-loading')).toBeNull();
    expect(query('mktg-document-view-loading')).toBeNull();
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('TestOrbit Brand kit');
    expectTitleCardRunAgain();
  });

  it.each([403, 404])('replaces the title skeleton with a neutral heading after a failed first read (%s)', async (status) => {
    const read = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(read);
    await render('/documents/icp/living');
    expect(query('mktg-document-view-title-loading')).not.toBeNull();
    read.error(new HttpErrorResponse({ status }));
    await settle();
    expect(query('mktg-document-view-error')).not.toBeNull();
    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(query('mktg-document-view-title')?.tagName).toBe('H1');
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('Document');
  });

  it('does not render a provisional Member 360 title before its period resolves', async () => {
    const read = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(read);
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('mktg-document-view-title-loading')).not.toBeNull();
    expect(query('mktg-document-view-title')).toBeNull();
    const response = { ...member360Revision(), project: PROJECT.uid, member360: member360Fixture() };
    read.next(response);
    read.complete();
    await settle();
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe(`Member 360 · ${response.member360.period.label}`);
    expect(query('mktg-document-view-title-loading')).toBeNull();
  });

  it('renders stored LinkedIn options and its saved link with the shared copy cards', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'linkedin-post');
    if (!type) throw new Error('Missing LinkedIn test document type');
    const doc = { project: PROJECT.uid, type, documentId: 'run-0123456789abcdef01234567', revisions: [LATEST] };
    const options = [1, 2, 3].map((number) => ({
      number,
      label: `Angle ${number}`,
      text: `Example post ${number}. [LINK]`,
      word_count: 4,
      hashtags: ['#Code', '#Release', '#Community'],
      tagging_suggestions: ['Example project'],
    }));
    store.getDocument.mockReturnValueOnce(of(doc));
    store.getRevision.mockReturnValueOnce(
      of({
        ...doc,
        revision: LATEST,
        markdown: '# Original [LINK]',
        linkedinPost: { options, notes: ['Verify handles.'], answers: { share_link: 'https://public.example/shared' } },
      })
    );
    const clipboard = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
    await render(`/documents/linkedin-post/${doc.documentId}`);
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-linkedin-option"]').length).toBe(3);
    expectNoKitAssetChrome();
    expect(query('mktg-linkedin-draft-another')).not.toBeNull();
    expect(query('mktg-document-view-title-card')?.contains(query('mktg-linkedin-draft-another'))).toBe(true);
    expect(query('mktg-linkedin-draft-another')?.className).toBe('ml-auto flex flex-wrap items-center gap-4');
    expect(query('mktg-linkedin-draft-another')?.querySelector('button')?.className).toBe('text-sm font-medium text-blue-700 hover:underline');
    expect(query('mktg-document-view-document')?.contains(query('mktg-linkedin-draft-another'))).toBe(false);
    expect(query('mktg-linkedin-post-text')?.textContent).toContain('https://public.example/shared');
    expect(query('mktg-document-view-revisions')).toBeNull();
    expect(query('mktg-linkedin-document-author')).toBeNull();
    const link = query('mktg-linkedin-share-link')?.querySelector('input');
    expect(link?.readOnly).toBe(true);
    expect(link?.value).toBe('https://public.example/shared');
    expect(store.restoreRevision).not.toHaveBeenCalled();
    const button = query('mktg-linkedin-copy-1')?.querySelector('button');
    if (!button) throw new Error('Missing stored copy button');
    button.click();
    await settle();
    expect(clipboard).toHaveBeenCalledWith('Example post 1. https://public.example/shared\n\n#Code #Release #Community');
    expect(query('mktg-linkedin-copy-1')?.textContent).toContain('Copied');
  });
  async function renderLinkedin(response: MktgRevisionResponse, urlQuery = ''): Promise<void> {
    store.getDocument.mockReturnValueOnce(of(response));
    store.getRevision.mockReturnValueOnce(of(response));
    await render(`/documents/linkedin-post/${response.documentId}${urlQuery}`);
  }
  it.each([
    { label: 'pasted text', fetched: false, expected: 'Drafted from pasted text · 52 words' },
    { label: 'https://source.example/post', fetched: true, expected: 'Drafted from https://source.example/post · fetched · 52 words' },
    { label: 'source.txt', fetched: false, expected: 'Drafted from source.txt · provided · 52 words' },
  ])('keeps the correct provenance wording for $label', async ({ label, fetched, expected }) => {
    const response = linkedinResponse();
    if (!response.linkedinPost) throw new Error('Missing fixture post');
    response.linkedinPost.source = { label, fetched, words: 52 };
    await renderLinkedin(response);
    expect(query('mktg-linkedin-document-source')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(expected);
  });

  it('preserves other answer keys after a share-link Enter save without adding a nested main landmark', async () => {
    const response = linkedinResponse('https://public.example/original');
    if (!response.linkedinPost) throw new Error('Expected synthetic LinkedIn cards');
    response.linkedinPost.answers['other_answer'] = 'Retained synthetic value';
    await renderLinkedin(response);
    expect(harness.routeNativeElement?.querySelector('main')).toBeNull();
    const input = query('mktg-linkedin-share-link')?.querySelector('input');
    if (!input) throw new Error('Expected editable link');
    input.scrollIntoView = vi.fn();
    query('mktg-linkedin-edit-link')?.querySelector('button')?.click();
    await settle();
    input.value = 'https://public.example/new';
    input.dispatchEvent(new Event('input'));
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    await settle();
    expect(enter.defaultPrevented).toBe(true);
    expect(store.saveLinkedinShareLink).toHaveBeenCalledTimes(1);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.saveLinkedinShareLink).toHaveBeenCalledTimes(1);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(component['view']()?.linkedinPost?.answers).toEqual({ share_link: 'https://public.example/new', other_answer: 'Retained synthetic value' });
  });
  it('rejects invalid links, keeps the saved link after a failed save, and cancels unsaved changes', async () => {
    await renderLinkedin(linkedinResponse('https://public.example/original'));
    const input = query('mktg-linkedin-share-link')?.querySelector('input');
    if (!input) throw new Error('Missing saved link field');
    input.scrollIntoView = vi.fn();
    query('mktg-linkedin-edit-link')?.querySelector('button')?.click();
    await settle();
    input.value = 'http://public.example/unsafe';
    input.dispatchEvent(new Event('input'));
    query('mktg-linkedin-save-link')?.querySelector('button')?.click();
    await settle();
    expect(store.saveLinkedinShareLink).not.toHaveBeenCalled();
    expect(query('mktg-linkedin-share-error')?.textContent).toContain('HTTPS');
    input.value = 'https://public.example/new';
    input.dispatchEvent(new Event('input'));
    store.saveLinkedinShareLink.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    query('mktg-linkedin-save-link')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-linkedin-share-error')?.textContent).toContain('could not be saved');
    expect(query('mktg-linkedin-post-text')?.textContent).toContain('https://public.example/original');
    query('mktg-linkedin-cancel-link')?.querySelector('button')?.click();
    await settle();
    expect(input.value).toBe('https://public.example/original');
    expect(query('mktg-linkedin-share-error')).toBeNull();
  });
  it.each([
    [true, 'Example author', 'Writing as'],
    [false, 'Example author', 'Drafted by'],
    [false, null, 'Drafted by'],
  ])('renders author %s / %s at read time', async (isAuthor, name, label) => {
    await renderLinkedin(linkedinResponse('', isAuthor as boolean, name as string | null));
    expect(query('mktg-linkedin-document-author')?.textContent).toContain(`${label} ${name ?? 'name unavailable'}`);
    expect(!!query('mktg-linkedin-document-edit-profile')).toBe(isAuthor);
    expect(query('mktg-document-view-revision-chip')).toBeNull();
  });

  it('takes only the author to their LinkedIn profile edit page', async () => {
    await renderLinkedin(linkedinResponse());
    expect(query('mktg-linkedin-document-date')?.textContent).toMatch(/\d{1,2} Oct 2026/);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    query('mktg-linkedin-document-edit-profile')?.click();
    expect(navigate).toHaveBeenCalledWith(
      ['linkedin-post'],
      expect.objectContaining({
        queryParams: { profile: 'edit', revision: null, type: null },
        state: { [LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY]: LINKEDIN_PROFILE_EDIT_ORIGINS.document },
      })
    );
  });

  it('sends the author who objects to the identity to their profile and then a new draft, never a content comment', async () => {
    await renderLinkedin(linkedinResponse());
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    query('mktg-linkedin-identity-change-toggle')?.click();
    await settle();
    expect(query('mktg-linkedin-identity-change-draft')).toBeNull();
    query('mktg-linkedin-identity-change-edit')?.querySelector('button')?.click();
    expect(navigate).toHaveBeenCalledWith(
      ['linkedin-post'],
      expect.objectContaining({
        queryParams: expect.objectContaining({ project: PROJECT.slug, profile: 'edit', revision: null, type: null, mode: 'new' }),
        state: { [LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY]: LINKEDIN_PROFILE_EDIT_ORIGINS.redraft },
      })
    );
    expect(navigate.mock.calls.at(-1)?.[1]).not.toHaveProperty('queryParamsHandling');
  });

  it('hides the identity action from a reader who cannot draft', async () => {
    projectLookup.mockReturnValue(of({ writer: false }));
    await renderLinkedin(linkedinResponse('', false));
    expect(query('mktg-linkedin-document-author')).not.toBeNull();
    expect(query('mktg-linkedin-identity-change')).toBeNull();
  });

  it.each(['', '?mode=new', '?mode=old'])('Draft another explicitly restores last inputs independently of the current URL (%s)', async (urlQuery) => {
    await renderLinkedin(linkedinResponse(), urlQuery);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    query('mktg-linkedin-draft-another')?.querySelector('button')?.click();
    expect(navigate).toHaveBeenCalledWith(
      ['linkedin-post'],
      expect.objectContaining({ queryParams: expect.objectContaining({ project: PROJECT.slug, profile: null, revision: null, type: null, mode: 'new' }) })
    );
  });

  it.each(['document', 'persisted'] as const)('keeps entry mode out of LinkedIn $event completion navigation', async (event) => {
    const response = linkedinResponse();
    await renderLinkedin(response);
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    const intake = MKTG_AGENT_INTAKES['linkedin-post'];
    if (!component || !intake) throw new Error('Missing synthetic LinkedIn receiver');
    expect(component['runAgainParams']().mode).toBe('new');
    const location = { agentKey: 'linkedin-post' as const, documentId: response.documentId, revisionId: response.revision.id };
    const run: MktgStoredAgentRun = {
      agentId: intake.agentId,
      projectUid: PROJECT.uid,
      sessionId: 'synthetic-session',
      ownerToken: 'synthetic-proof',
      answers: {},
      savedAt: new Date().toISOString(),
      versions: [{ version: 1, document: '# Synthetic post', createdAt: new Date().toISOString(), documentLocation: location }],
    };
    const pending: MktgPendingGeneration = {
      request: { agentId: intake.agentId, intake, projectUid: PROJECT.uid, documentId: response.documentId, answers: {} },
      state: 'writing',
      updatedAt: new Date().toISOString(),
    };
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component['onProgress'](mktgRunProgressFixture(event, run, 1), pending);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      expect.arrayContaining(['documents', 'linkedin-post', response.documentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ mode: null, revision: response.revision.id }) })
    );
  });

  it.each(['linkedin-post', 'aeo-geo'].flatMap((key) => ['generation', 'run'].map((entry) => ({ key, entry }))))(
    'first paints run geometry for a known $key $entry handoff, never the document skeleton',
    async ({ key, entry }) => {
      const type = MKTG_DOCUMENT_TYPES.find((item) => item.agentKey === key);
      if (!type?.catalogAgentId) throw new Error('Missing synthetic intake');
      const intake = MKTG_AGENT_INTAKES[type.catalogAgentId];
      const documentId = 'run-' + 'a'.repeat(24);
      const runId = 'b'.repeat(64);
      const pending: MktgPendingGeneration = {
        request: { projectUid: PROJECT.uid, agentId: intake.agentId, intake, documentId, answers: {} },
        attempt: {
          runId,
          documentId,
          priorVersion: 0,
          session: { agentId: intake.agentId, sessionId: 'synthetic-first-paint', ownerToken: 'synthetic-proof' },
        },
        state: 'writing',
        updatedAt: new Date().toISOString(),
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      vi.mocked(attempts.peek).mockReturnValue({ subject: subject(), pending });
      vi.mocked(attempts.consume).mockReturnValue(entry === 'generation' ? { subject: subject(), pending } : null);
      vi.mocked(attempts.load).mockReturnValue(pending);
      const value = entry === 'generation' ? 'synthetic-first-paint-token' : runId;
      store.getDocument.mockReturnValue(NEVER);
      vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(NEVER);
      await render(`/documents/${type.agentKey}/${documentId}?${entry}=${value}`);
      expect(query('mktg-document-view-run-loading')?.getAttribute('aria-label')).toBe('Checking the run…');
      expect(query('mktg-document-view-loading')).toBeNull();
      expect(harness.routeNativeElement?.textContent).not.toContain('Loading the document…');
    }
  );

  it('gates a selected run before repainting a previously viewed document body', async () => {
    await render('/documents/brand-kit/living');
    const response = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(response);
    await harness.navigateByUrl(`/documents/brand-kit/living?run=${started('writing').runId}`, MktgDocumentViewComponent);
    await settle();
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    expect(component?.['view']()).toBeNull();
    expect(query('mktg-document-view-loading')?.getAttribute('aria-busy')).toBe('true');
    expect(query('mktg-document-view-run-again')).toBeNull();
  });

  it('publishes the first loaded revision on a plain URL when run progress is unavailable', async () => {
    store.getDocument.mockReturnValue(of({ ...detail, progressUnavailable: true }));
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    expect(component?.['loading']()).toBe(false);
    expect(component?.['view']()).not.toBeNull();
    expect(component?.['refreshWarning']()).toBe(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-loading')).toBeNull();
  });

  it('keeps the one plain line while the revision part of the read is partial, with the detail complete', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), progressUnavailable: true }));
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    expect(component?.['loading']()).toBe(false);
    expect(component?.['view']()).not.toBeNull();
    const line = query('mktg-document-view-refresh-warning');
    expect(line?.getAttribute('role')).toBe('status');
    expect(line?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-error')).toBeNull();
    // The next complete cycle clears it.
    store.getRevision.mockReturnValue(of(revisionResponse(LATEST)));
    await wake();
    expect(component?.['refreshWarning']()).toBe('');
    expect(query('mktg-document-view-refresh-warning')).toBeNull();
  });

  it('renders a late already-answered notice on the landed document without replacing its body', async () => {
    // A complete read listing no runs: the notice's run has landed. (A read without a runs list says nothing about it.)
    store.getDocument.mockReturnValue(of({ ...detail, runs: [] }));
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    const body = component?.['view']();
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: 'b'.repeat(64),
      questionsId: 'c'.repeat(64),
      message: 'Someone on your team already answered these — the agent is writing.',
    });
    await settle();
    // The document has landed and the read carries no such run any more: the line is true when read — the asset is ready.
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('Someone on your team already answered these — the asset is ready.');
    expect(component?.['view']()).toBe(body);
  });

  it('flips a notice heard while writing to the asset is ready once its run has landed, and not before', async () => {
    const run = started('writing');
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run] }));
    await render(`/documents/brand-kit/living?run=${run.runId}`);
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: run.runId,
      questionsId: 'c'.repeat(64),
      message: 'Synthetic writer already answered these — the agent is writing. Your draft is kept below.',
    });
    await settle();
    // Still writing: the line stands as heard.
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('Synthetic writer already answered these — the agent is writing.');
    // Landed (the run completed): the same line, true when read.
    store.getDocument.mockReturnValue(of({ ...detail, runs: [{ ...run, state: 'completed' as const }] }));
    await wake();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain(
      'Synthetic writer already answered these — the asset is ready. Your draft is kept below.'
    );
    // Gone from the active runs altogether: landed as well.
    store.getDocument.mockReturnValue(of({ ...detail, runs: [] }));
    await wake();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('the asset is ready');
  });

  it('leaves a remembered notice as heard while run progress cannot be checked', async () => {
    const run = started('writing');
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run] }));
    await render(`/documents/brand-kit/living?run=${run.runId}`);
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: run.runId,
      questionsId: 'c'.repeat(64),
      message: 'Someone on your team already answered these — the agent is writing. Your draft is kept below.',
    });
    await settle();
    // The unavailable reply carries no runs: that is not a landed run, and the line must not flap to "ready".
    store.getDocument.mockReturnValue(of({ ...detail, runs: [], progressUnavailable: true }));
    await wake();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('the agent is writing. Your draft is kept below.');
    expect(query('mktg-document-view-answered-note')?.textContent).not.toContain('the asset is ready');
  });

  it.each([
    ['failed', (run: MktgDocumentRunProgress) => [{ ...run, state: 'failed' as const }]],
    [
      'was discarded',
      (run: MktgDocumentRunProgress) => [{ ...run, state: 'discarded' as const, closedBy: 'Synthetic owner', closedAt: '2026-10-19T08:09:00Z' }],
    ],
    ['was superseded', (run: MktgDocumentRunProgress) => [{ ...run, state: 'superseded' as const, replacedBy: 'f'.repeat(64) }]],
    [
      'asks a newer round',
      (run: MktgDocumentRunProgress) => [
        { ...run, state: 'questions' as const, pendingQuestions: { questionsId: 'e'.repeat(64), askedAt: '2026-10-19T08:05:00Z', questions: [] } },
      ],
    ],
    ['was replaced by a newer run started here', (run: MktgDocumentRunProgress) => [{ ...run, runId: 'f'.repeat(64), startedAt: '2026-10-19T08:10:00Z' }]],
  ])('hides the remembered notice and its kept draft once the run %s', async (_case, runsAfter) => {
    const run = started('writing');
    const questionsId = 'c'.repeat(64);
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run] }));
    await render('/documents/brand-kit/living');
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: run.runId,
      questionsId,
      message: 'Someone on your team already answered these — the agent is writing. Your draft is kept below.',
      kept: { questionsId, questions: [], draft: { index: 0, answers: {}, dirty: true } },
    });
    await settle();
    expect(query('mktg-document-view-answered-note')).not.toBeNull();
    expect(query('mktg-run-questions-locked')).not.toBeNull();
    store.getDocument.mockReturnValue(of({ ...detail, runs: runsAfter(run) }));
    await wake();
    expect(query('mktg-document-view-answered-note')).toBeNull();
    expect(query('mktg-run-questions-locked')).toBeNull();
    // A newer run observed here retires the remembered notice for good, as the run page does when it starts one.
    if (_case.startsWith('was replaced')) expect(TestBed.inject(MktgRunAnswersService).notice(PROJECT.uid, 'brand-kit', 'living')).toBeNull();
  });

  it('keeps the typed draft read-only beside the produced revision when the remembered notice carries it', async () => {
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    const body = component?.['view']();
    const questionsId = 'c'.repeat(64);
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: 'b'.repeat(64),
      questionsId,
      message: 'Someone on your team already answered these — the asset is ready. Your draft is kept below.',
      kept: {
        questionsId,
        questions: [{ key: 'audience', label: 'Audience', question: 'Who is this for?', why: '', suggestedAnswer: 'Synthetic maintainers', basis: [] }],
        draft: { index: 0, answers: { audience: 'Synthetic typed audience' }, dirty: true },
      },
    });
    await settle();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('the asset is ready. Your draft is kept below.');
    const box = query('mktg-run-questions-locked')?.querySelector('textarea') as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
    expect(box.value).toBe('Synthetic typed audience');
    expect(query('mktg-run-questions-locked')?.querySelector('[data-testid="mktg-run-questions-send"]')).toBeNull();
    expect(component?.['view']()).toBe(body);
  });

  it.each(['writing', 'questions'] as const)('does not send stale private questions from the document when the server says %s', async (state) => {
    const attempts = TestBed.inject(MktgRunAttemptService);
    const attempt = {
      runId: started(state).runId,
      priorVersion: 0,
      session: { agentId: BRAND_KIT_INTAKE.agentId, sessionId: 'synthetic-old', ownerToken: 'synthetic-proof' },
    };
    const privatePending: MktgPendingGeneration = {
      request: { agentId: BRAND_KIT_INTAKE.agentId, intake: BRAND_KIT_INTAKE, projectUid: PROJECT.uid, answers: {} },
      attempt,
      state: 'questions',
      updatedAt: new Date().toISOString(),
      pendingQuestions: { attempt, questionsId: 'a'.repeat(64), questions: [] },
    };
    vi.mocked(attempts.load).mockReturnValue(privatePending);
    store.getDocument.mockReturnValue(
      of({
        ...detail,
        runs: [
          {
            ...started(state),
            pendingQuestions: state === 'questions' ? { questionsId: 'c'.repeat(64), questions: [], askedAt: started(state).startedAt } : undefined,
          },
        ],
      })
    );
    await render('/documents/brand-kit/living');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    harness.routeDebugElement?.injector.get(MktgDocumentViewComponent)['onOpenIntake']();
    expect(attempts.prepare).not.toHaveBeenCalled();
    expect(attempts.save).toHaveBeenCalledWith(expect.objectContaining({ pendingQuestions: undefined }));
    expect(navigate).toHaveBeenCalledWith(
      expect.arrayContaining([BRAND_KIT_INTAKE.agentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ questions: null, run: state === 'questions' ? attempt.runId : null }) })
    );
  });

  it('says who holds the document and opens their run when the server refused a comment send, and only then', async () => {
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing synthetic redraft receiver');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const scope = { projectUid: PROJECT.uid, agentKey: 'brand-kit' as const, documentId: 'living', revisionId: LATEST.id };
    const message = 'Synthetic sender already sent these — the agent is redrafting.';
    // A send still starting has no run to open, and a refusal for another document or project is not this page's.
    component['onRedraftElsewhere'](scope, { message, runId: null });
    component['onRedraftElsewhere'](scope, { message, runId: '../unsafe' });
    component['onRedraftElsewhere']({ ...scope, agentKey: 'faq' }, { message, runId: 'c'.repeat(64) });
    component['onRedraftElsewhere']({ ...scope, projectUid: 'another-synthetic-project' }, { message, runId: 'c'.repeat(64) });
    expect(navigate).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    component['onRedraftElsewhere'](scope, { message, runId: 'c'.repeat(64) });
    expect(toast).toHaveBeenCalledExactlyOnceWith({ severity: 'info', summary: message });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      expect.arrayContaining([BRAND_KIT_INTAKE.agentId]),
      expect.objectContaining({ queryParams: expect.objectContaining({ run: 'c'.repeat(64), revision: null, questions: null, generation: null }) })
    );
    expect(navigate.mock.calls[0][0]).not.toContain('documents');
  });

  function memberProgress(state: MktgDocumentRunProgress['state'], failureReason?: MktgRunFailureReason): MktgDocumentDetailResponse {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'member-360');
    if (!type) throw new Error('Missing synthetic document type');
    return {
      project: PROJECT.uid,
      type,
      documentId: 'run-0123456789abcdef01234567',
      revisions: [],
      approvedCurrent: null,
      runs: [
        {
          project: PROJECT.uid,
          agentKey: type.agentKey,
          documentId: 'run-0123456789abcdef01234567',
          runId: 'b'.repeat(64),
          state,
          startedAt: '2026-10-19T10:00:00Z',
          failureReason,
          failureText: state === 'failed' ? 'Synthetic terminal explanation.' : undefined,
          activity: [{ id: 'step-1', kind: 'lfx', label: 'Checking LFX', status: 'running', startedAt: '2026-10-19T10:00:00Z' }],
        },
      ],
    };
  }

  it.each([
    { state: 'discarded' as const, closedBy: 'Synthetic writer', message: 'This run was discarded by Synthetic writer at 19 Oct 2026, 13:00.' },
    { state: 'discarded' as const, closedBy: null, message: 'This run was discarded at 19 Oct 2026, 13:00.' },
    { state: 'superseded' as const, closedBy: null, message: 'A newer run replaced this one.' },
  ])('names a $state Member run instead of a title placeholder that never resolves (by $closedBy)', async ({ state, closedBy, message }) => {
    const progress = memberProgress(state);
    progress.runs = progress.runs?.map((run) => ({ ...run, closedBy, closedAt: '2026-10-19T13:00:00Z' }));
    store.getDocument.mockReturnValue(of(progress));
    await render('/documents/member-360/run-0123456789abcdef01234567?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-closed-message')?.textContent?.trim()).toBe(message);
    expect(query('mktg-document-view-newer-run')?.textContent?.trim()).toBe('View started runs');
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('Member 360');
    // No loading placeholder is left on a settled closed-run page: each one is announced as "Loading…".
    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-mktg-skeleton')).toBeNull();
    expect(harness.routeNativeElement?.textContent).not.toContain('Loading');
    expect(store.getRevision).not.toHaveBeenCalled();
  });

  it('hides cached creator activity immediately on a viewer change without re-reading the Member document', async () => {
    store.getDocument.mockReturnValue(of(memberProgress('questions')));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('mktg-run-activity')).not.toBeNull();
    const reads = store.getDocument.mock.calls.length;
    viewer.set({ sub: 'synthetic-other-writer' });
    await settle();
    expect(query('mktg-run-activity')).toBeNull();
    expect(query('mktg-document-view-run')).not.toBeNull();
    expect(store.getDocument).toHaveBeenCalledTimes(reads);
  });

  it('never displays activity from an in-flight response begun for a previous viewer', async () => {
    const response = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(response);
    await render('/documents/member-360/run-0123456789abcdef01234567');
    viewer.set({ sub: 'synthetic-other-writer' });
    response.next(memberProgress('questions'));
    await settle();
    expect(query('mktg-document-view-run')).not.toBeNull();
    expect(query('mktg-run-activity')).toBeNull();
  });

  it.each(
    ['/project/mktg-os-agents', '/foundation/mktg-os-agents'].flatMap((host) =>
      (['no_edit_access', 'agent_stopped'] as const).map((reason) => ({ host, reason }))
    )
  )('keeps a short $reason reason, collapsed Details and host-scoped Run again in $host', async ({ host, reason }) => {
    store.getDocument.mockReturnValue(of(memberProgress('failed', reason)));
    await render(`${host}/documents/member-360/run-0123456789abcdef01234567`);
    const short =
      reason === 'no_edit_access'
        ? "Member 360 couldn't run: your account doesn't have edit access to this project's member data."
        : "Member 360 couldn't finish this run.";
    expect(query('mktg-document-view-error')?.textContent).toContain(short);
    expect(query('mktg-document-view-error')?.textContent).not.toContain('Synthetic terminal explanation');
    // The heading names the run: a failed Member 360 run has no revision, so no period to title it with.
    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(query('mktg-document-view-title')?.tagName).toBe('H1');
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe("The Member 360 run wasn't finished");
    const details = query('member-360-failure-details');
    expect(details?.hasAttribute('open')).toBe(false);
    expect(query('member-360-failure-message')?.textContent?.trim()).toBe('Synthetic terminal explanation.');
    expect(query('member-360-run-again')?.getAttribute('href')).toBe(`${host}/member-360?project=testorbit`);
    expect(query('mktg-document-view-run-again')).toBeNull();
    expect(query('mktg-document-view-intake-link')).toBeNull();
    expect(query('mktg-run-activity-title')).toBeNull();
    expect(store.getRevision).not.toHaveBeenCalled();
  });

  it('keeps a questions turn open with its feed and rechecks the same session on its own poll, with no Refresh button', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    store.getDocument.mockReturnValue(of(memberProgress('questions')));

    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('member-360-needs-input')?.textContent).toContain('this version of the page cannot answer yet; the run stays open');
    expect(query('mktg-document-view-run')?.querySelector('h2')?.textContent).toContain('The agent is waiting for input.');
    expect(query('mktg-document-view-live-state')?.textContent).toBe('The agent is waiting for input.');
    expect(query('mktg-run-activity-title')).toBeNull();
    expect(query('mktg-document-view-run')?.querySelectorAll('h2')).toHaveLength(1);
    expect(query('mktg-run-activity-steps')?.textContent).toContain('Checking LFX');
    expect(query('mktg-document-view-error')).toBeNull();
    expect(query('mktg-document-view-intake-link')).toBeNull();
    expect(query('mktg-document-view-paused-refresh')).toBeNull();
    store.getDocument.mockClear();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.questionsIntervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledWith(PROJECT.uid, 'member-360', 'run-0123456789abcdef01234567', true);
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  describe('workbook in the document header', () => {
    let savedFilename = '';
    function storedMember(): MktgRevisionResponse {
      return { ...member360Revision(), project: PROJECT.uid };
    }
    function component(): MktgDocumentViewComponent {
      return harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    }
    function button(): HTMLButtonElement | null {
      return query('member-360-download')?.querySelector('button') ?? null;
    }
    beforeEach(() => {
      const view = storedMember();
      store.getDocument.mockReturnValue(of(view));
      store.getRevision.mockReturnValue(of(view));
      vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:synthetic'), revokeObjectURL: vi.fn() }));
      savedFilename = '';
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        savedFilename = this.download;
      });
    });
    afterEach(() => {
      harness?.fixture.destroy();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });
    it('exports once from the outer header with its filename and releases the object URL on destroy', async () => {
      await render('/documents/member-360/run-0123456789abcdef01234567');
      expect(query('mktg-document-view-title-card')?.contains(query('member-360-download'))).toBe(true);
      expect(query('member-360-result')?.querySelector('[data-testid="member-360-download"]')).toBeNull();
      expect(button()?.textContent?.trim()).toBe('Download workbook');
      expect(query('member-360-workbook-filename')).toBeNull();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      button()?.click();
      expect(TestBed.inject(Member360Service).download).toHaveBeenCalledWith(PROJECT.uid, 'run-0123456789abcdef01234567');
      expect(savedFilename).toBe('Member360_sample-foundation_2026-Q3.xlsx');
      harness.fixture.destroy();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic');
      vi.advanceTimersByTime(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    });
    it('disables duplicate downloads until the request finishes and recovers from a failed request', async () => {
      const pending = new Subject<Blob>();
      const api = vi.mocked(TestBed.inject(Member360Service).download);
      api.mockReturnValueOnce(pending);
      await render('/documents/member-360/run-0123456789abcdef01234567');
      button()?.click();
      harness.detectChanges();
      expect(button()?.disabled).toBe(true);
      component()['onDownloadWorkbook']();
      expect(api).toHaveBeenCalledTimes(1);
      pending.error(new HttpErrorResponse({ status: 503 }));
      await settle();
      expect(query('mktg-document-view-workbook-error')?.textContent).toContain('The workbook could not be prepared. Try downloading again.');
      expect(button()?.disabled).toBe(false);
      button()?.click();
      await settle();
      expect(query('mktg-document-view-workbook-error')).toBeNull();
      expect(api).toHaveBeenCalledTimes(2);
    });
    it('keeps workbook failure and team-copy feedback independently addressable', async () => {
      const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
      try {
        vi.mocked(TestBed.inject(Member360Service).download).mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
        await render('/documents/member-360/run-0123456789abcdef01234567');
        query('member-360-copy-member-success')?.querySelector('button')?.click();
        await settle();
        expect(query('member-360-notice')?.textContent).toContain('Member Success list copied.');
        button()?.click();
        await settle();
        expect(query('mktg-document-view-workbook-error')?.textContent).toContain('The workbook could not be prepared.');
        expect(query('member-360-notice')?.textContent).toContain('Member Success list copied.');
        expect(harness.routeNativeElement?.querySelectorAll('[data-testid="member-360-notice"]')).toHaveLength(1);
        expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-workbook-error"]')).toHaveLength(1);
      } finally {
        if (previous) Object.defineProperty(navigator, 'clipboard', previous);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    });
    it.each(['document', 'project', 'subject'])('never saves a late workbook after a %s change', async (change) => {
      const pending = new Subject<Blob>();
      vi.mocked(TestBed.inject(Member360Service).download).mockReturnValueOnce(pending);
      await render('/documents/member-360/run-0123456789abcdef01234567');
      button()?.click();
      if (change === 'document') await harness.navigateByUrl('/documents/member-360/run-fedcba987654321001234567', MktgDocumentViewComponent);
      if (change === 'project') activeContext.set({ ...PROJECT, uid: 'synthetic-other-project' });
      if (change === 'subject') subject.set('synthetic-other-writer');
      await settle();
      pending.next(new Blob(['old-scope workbook']));
      pending.complete();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(query('mktg-document-view-workbook-error')).toBeNull();
    });
    it('does not call browser APIs or fetch a workbook during SSR', () => {
      const fixture = TestBed.createComponent(MktgDocumentViewComponent);
      // The shared setup has already injected Router; exercise this action's SSR guard
      // without trying to override an instantiated TestBed provider.
      Reflect.set(fixture.componentInstance, 'platformId', 'server');
      fixture.componentInstance['view'].set(storedMember());
      fixture.componentInstance['writer'].set(true);
      fixture.componentInstance['loading'].set(false);
      fixture.componentInstance['onDownloadWorkbook']();
      expect(TestBed.inject(Member360Service).download).not.toHaveBeenCalled();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      fixture.destroy();
    });
    it('keeps a non-writer from invoking the download action', async () => {
      projectLookup.mockReturnValue(of({ writer: false }));
      await render('/documents/member-360/run-0123456789abcdef01234567');
      expect(button()?.disabled).toBe(true);
      component()['onDownloadWorkbook']();
      expect(TestBed.inject(Member360Service).download).not.toHaveBeenCalled();
    });
  });
});
