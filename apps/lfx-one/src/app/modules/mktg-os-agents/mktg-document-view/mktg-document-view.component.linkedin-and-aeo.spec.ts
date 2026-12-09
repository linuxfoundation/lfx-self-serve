// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  AEO_GEO_TIMEOUT_MESSAGE,
  BRAND_KIT_INTAKE,
  FOUNDATION_MESSAGE_PRINT_BODY_CLASS,
  LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY,
  MEMBER_360_INPUT_TIMEOUT_MESSAGE,
  LINKEDIN_PROFILE_EDIT_ORIGINS,
  MKTG_DOCUMENT_TYPES,
  MKTG_POLL_MAX_BACKOFF_MS,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
  MKTG_RUN_CLOSED,
  MKTG_RUN_RESUME_QUERY_CLEAR,
  MKTG_AGENT_INTAKES,
} from '@lfx-one/shared/constants';
import {
  MktgDocumentDetailResponse,
  MktgDocumentRunProgress,
  MktgRunFailureReason,
  MktgPendingGeneration,
  MktgRevisionResponse,
  MktgStoredAgentRun,
  MktgRunActivity,
} from '@lfx-one/shared/interfaces';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgRunAnswersService } from '@services/mktg-run-answers.service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { MktgPendingDocumentService } from '@services/mktg-pending-document.service';
import { aeoGeoEnvelopeFixture } from '@lfx-one/shared/utils/aeo-geo.fixture';
import { MessageService } from 'primeng/api';
import { NEVER, of, Subject, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import {
  activeContext,
  BRAND_KIT,
  detail,
  expectNoKitAssetChrome,
  expectTitleCardRunAgain,
  harness,
  kitSidecar,
  LATEST,
  linkedinResponse,
  OLDER,
  pending,
  preparedPending,
  print,
  PROJECT,
  projectLookup,
  query,
  render,
  revision,
  revisionResponse,
  settle,
  setUpDocumentView,
  started,
  store,
  subject,
  viewer,
} from './mktg-document-view.spec-helper';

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

  it('names the route asset in the crumb before its loading or generating document arrives', async () => {
    store.getDocument.mockReturnValue(new Subject<MktgDocumentDetailResponse>());
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing loading asset receiver');
    expect(query('mktg-breadcrumb-current')?.textContent?.trim()).toBe(BRAND_KIT.itemLabel);
    component['generating'].set(true);
    await settle();
    expect(query('mktg-breadcrumb-current')?.textContent?.trim()).toBe(BRAND_KIT.itemLabel);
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

  it('hands a chip focus to the editable field, saves only on success, and can clear the link', async () => {
    await renderLinkedin(linkedinResponse());
    const input = query('mktg-linkedin-share-link')?.querySelector('input');
    if (!input) throw new Error('Missing saved link field');
    input.scrollIntoView = vi.fn();
    query('mktg-linkedin-add-link')?.click();
    await settle();
    expect(input.readOnly).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    input.value = 'https://public.example/new';
    input.dispatchEvent(new Event('input'));
    const pending = new Subject<{ share_link: string }>();
    store.saveLinkedinShareLink.mockReturnValueOnce(pending);
    query('mktg-linkedin-save-link')?.querySelector('button')?.click();
    await settle();
    expect(input.disabled).toBe(true);
    expect(query('mktg-linkedin-post-text')?.textContent).toContain('add your link');
    pending.next({ share_link: 'https://public.example/new' });
    pending.complete();
    await settle();
    expect(query('mktg-linkedin-post-text')?.textContent).toContain('https://public.example/new');
    expect(input.readOnly).toBe(true);
    expect(store.restoreRevision).not.toHaveBeenCalled();
    query('mktg-linkedin-edit-link')?.querySelector('button')?.click();
    await settle();
    input.value = '';
    input.dispatchEvent(new Event('input'));
    store.saveLinkedinShareLink.mockReturnValueOnce(of({ share_link: '' }));
    query('mktg-linkedin-save-link')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-linkedin-add-link')).not.toBeNull();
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

  it('keeps the unsaved-profile warning on the document and hands only its public id to explicit profile editing', async () => {
    const response = linkedinResponse();
    await renderLinkedin(response);
    const intake = MKTG_AGENT_INTAKES[response.type.catalogAgentId ?? ''];
    if (!intake) throw new Error('Missing synthetic intake');
    const request = { agentId: intake.agentId, intake, projectUid: PROJECT.uid, documentId: response.documentId, answers: {} };
    const attempt = {
      documentId: response.documentId,
      runId: 'b'.repeat(64),
      priorVersion: 0,
      session: { agentId: intake.agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' },
    };
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    component['onProgress'](
      {
        type: 'document',
        profileSaved: false,
        attempt,
        documentLocation: { agentKey: response.type.agentKey, documentId: response.documentId, revisionId: response.revision.id },
        run: {
          agentId: intake.agentId,
          projectUid: PROJECT.uid,
          sessionId: 'synthetic-session',
          ownerToken: 'synthetic-proof',
          answers: {},
          versions: [],
          savedAt: new Date().toISOString(),
        },
      },
      { request, attempt, state: 'writing', updatedAt: new Date().toISOString() }
    );
    await settle();
    expect(query('mktg-linkedin-profile-warning')?.textContent).toContain('Your post is saved, but your profile is not saved.');
    query('mktg-linkedin-document-edit-profile')?.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [intake.agentId],
      expect.objectContaining({ queryParams: expect.objectContaining({ profile: 'edit', profileDocument: response.documentId }) })
    );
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

  it('offers another writer a draft as themselves, since only the author can change the profile', async () => {
    await renderLinkedin(linkedinResponse('', false));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    query('mktg-linkedin-identity-change-toggle')?.click();
    await settle();
    expect(query('mktg-linkedin-identity-change-panel')?.textContent).toContain("Example author's LinkedIn profile");
    expect(query('mktg-linkedin-identity-change-edit')).toBeNull();
    query('mktg-linkedin-identity-change-draft')?.querySelector('button')?.click();
    expect(navigate).toHaveBeenCalledWith(
      ['linkedin-post'],
      expect.objectContaining({ queryParams: expect.objectContaining({ project: PROJECT.slug, profile: null, mode: 'new' }) })
    );
    expect(navigate.mock.calls.at(-1)?.[1]).not.toHaveProperty('state');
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

  it('settles an unverified initial selected run to the one plain line with no Retry button, never an old document body', async () => {
    store.getDocument.mockReturnValue(of({ ...detail, progressUnavailable: true, runs: [] }));
    await render(`/documents/brand-kit/living?run=${started('writing').runId}`);
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    expect(component?.['loading']()).toBe(false);
    expect(component?.['view']()).toBeNull();
    // One quiet status line (WAI-ARIA live region, polite), never an alert box, for a check that keeps going.
    const line = query('mktg-document-view-refresh-warning');
    expect(line?.getAttribute('role')).toBe('status');
    expect(line?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    expect(query('mktg-document-view-error')).toBeNull();
    expect(query('mktg-document-view-retry')).toBeNull();
    expect(query('mktg-document-view-brand-kit')).toBeNull();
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

  it('keeps the ready notice and its draft when the history still lists an older failed run', async () => {
    const run = started('writing');
    const questionsId = 'c'.repeat(64);
    const olderFailed = { ...started('failed'), runId: 'a'.repeat(64), startedAt: '2026-10-18T08:00:00Z' };
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run, olderFailed] }));
    await render('/documents/brand-kit/living');
    TestBed.inject(MktgRunAnswersService).remember(PROJECT.uid, 'brand-kit', 'living', {
      runId: run.runId,
      questionsId,
      message: 'Someone on your team already answered these — the agent is writing. Your draft is kept below.',
      kept: { questionsId, questions: [], draft: { index: 0, answers: {}, dirty: true } },
    });
    await settle();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('the agent is writing');
    // The run landed: closed runs leave the list, the older failed row stays in it. That row is history, not another run.
    store.getDocument.mockReturnValue(of({ ...detail, runs: [olderFailed] }));
    await wake();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('Someone on your team already answered these — the asset is ready.');
    expect(query('mktg-run-questions-locked')).not.toBeNull();
    expect(TestBed.inject(MktgRunAnswersService).notice(PROJECT.uid, 'brand-kit', 'living')).not.toBeNull();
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

  it('keeps the notice while its run writes on, whatever newer failed or retired rows the history gains', async () => {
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
    // A later start that failed at once, and a later one discarded: neither is a run this page follows.
    const newerFailed = { ...started('failed'), runId: 'd'.repeat(64), startedAt: '2026-10-19T08:10:00Z' };
    const newerDiscarded = { ...started('writing'), runId: 'e'.repeat(64), startedAt: '2026-10-19T08:11:00Z', state: 'discarded' as const };
    store.getDocument.mockReturnValue(of({ ...detail, runs: [run, newerFailed, newerDiscarded] }));
    await wake();
    expect(query('mktg-document-view-answered-note')?.textContent).toContain('the agent is writing. Your draft is kept below.');
    expect(query('mktg-run-questions-locked')).not.toBeNull();
    expect(TestBed.inject(MktgRunAnswersService).notice(PROJECT.uid, 'brand-kit', 'living')?.runId).toBe(run.runId);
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

  it('lands the creator on the produced revision after its acknowledged run completes on focus', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing creator receiver');
    // The local ACK selects this exact server-recorded run, including an any-device answer continuation.
    component['handoffRunId'].set(started('writing').runId);
    component['runDetail'].set({ ...detail, runs: [started('writing')] });
    await settle(); // The acknowledged mode reaches the shared reader before the next focus event.
    const next = revision(3, { latest: true });
    const updated = {
      ...detail,
      revisions: [next, { ...LATEST, latest: false }, OLDER],
      approvedCurrent: { revisionId: next.id, number: next.number },
      runs: [{ ...started('completed'), producedRevisionId: next.id }],
    };
    store.getDocument.mockReturnValue(of(updated));
    store.getRevision.mockReturnValue(of({ ...updated, revision: next, approval: null, markdown: '# Synthetic current revision', sidecar: null }));
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
    await settle();
    expect(component['view']()?.revision.id).toBe(next.id);
    expect(component?.['view']()?.approvedCurrent?.revisionId).toBe(next.id);
    expect(store.getRevision).toHaveBeenLastCalledWith(PROJECT.uid, 'brand-kit', 'living', next.id, true);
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

  it('clears fresh-entry mode on stored-draft Document navigation', async () => {
    await render('/documents/brand-kit/living?mode=new');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing synthetic redraft receiver');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component['onRedraftReady'](
      { projectUid: PROJECT.uid, agentKey: 'brand-kit', documentId: 'living', revisionId: LATEST.id },
      { agentKey: 'brand-kit', documentId: 'living', revisionId: OLDER.id }
    );
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      expect.arrayContaining(['documents', 'brand-kit', 'living']),
      expect.objectContaining({ queryParams: expect.objectContaining({ mode: null, revision: OLDER.id }) })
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

  it('replaces the automatic questions leg with a scoped continuation URL', async () => {
    await render('/documents/brand-kit/living?tab=sources&profile=edit');
    const component = harness.routeDebugElement?.injector.get(MktgDocumentViewComponent);
    if (!component) throw new Error('Missing questions receiver');
    const questions = {
      attempt: { session: { agentId: BRAND_KIT_INTAKE.agentId, sessionId: 'synthetic-question-session', ownerToken: 'synthetic-proof' }, priorVersion: 0 },
      questionsId: 'synthetic-q',
      questions: [{ key: 'voice', label: 'Voice', question: 'Which voice?', why: '', suggestedAnswer: 'Technical', basis: [] }],
    };
    const pending: MktgPendingGeneration = {
      request: { agentId: BRAND_KIT_INTAKE.agentId, projectUid: PROJECT.uid, intake: BRAND_KIT_INTAKE, answers: {} },
      attempt: questions.attempt,
      pendingQuestions: questions,
      state: 'questions',
      updatedAt: new Date().toISOString(),
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    vi.mocked(attempts.prepare).mockReturnValue('synthetic-q-token');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component['onProgress']({ type: 'questions', pending: questions }, pending);
    expect(navigate).toHaveBeenCalledWith([expect.any(String), BRAND_KIT_INTAKE.agentId], {
      queryParams: { project: PROJECT.slug, ...MKTG_RUN_RESUME_QUERY_CLEAR, questions: 'synthetic-q-token', mode: null },
      replaceUrl: true,
    });
    expect(attempts.prepare).toHaveBeenCalledWith(pending.request, true);
  });

  it('keeps Markdown-only LinkedIn revisions readable without inventing structured cards', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'linkedin-post');
    if (!type) throw new Error('Missing LinkedIn test document type');
    const doc = { project: PROJECT.uid, type, documentId: 'run-0123456789abcdef01234567', revisions: [LATEST] };
    store.getDocument.mockReturnValueOnce(of(doc));
    store.getRevision.mockReturnValueOnce(of({ ...doc, revision: LATEST, markdown: '# Older post [LINK]' }));
    await render(`/documents/linkedin-post/${doc.documentId}`);
    expect(query('mktg-document-view-document')?.textContent).toContain('Older post [LINK]');
    expect(query('mktg-linkedin-option')).toBeNull();
    expectNoKitAssetChrome();
  });

  describe('AEO/GEO report and pending-document seam', () => {
    beforeEach(() => {
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'aeo-geo');
      if (!type) throw new Error('Synthetic audit document type missing.');
      store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), type }));
    });

    it('shows a document-side poll refusal, drops the writing capability and offers a fresh run without Check again', async () => {
      const reply = 'The target is unavailable. Confirm the domain before starting a new audit.';
      const realPending = TestBed.runInInjectionContext(() => new MktgPendingDocumentService());
      vi.spyOn(realPending, 'poll').mockReturnValue(of({ status: 'refused' as const, reply }));
      const clear = vi.spyOn(realPending, 'clear');
      pending.waitForStorage.mockImplementation(realPending.waitForStorage.bind(realPending));
      pending.load.mockReturnValue({
        agentId: 'aeo-geo',
        projectUid: PROJECT.uid,
        documentId: 'run-012345678901234567890123',
        sessionId: 'synthetic-session',
        ownerToken: 'synthetic-proof',
        savedAt: new Date().toISOString(),
        phase: 'writing',
      });
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')?.textContent).toContain(reply);
      expect(query('mktg-document-view-retry')).toBeNull();
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-document')).toBeNull();
      expect(query('mktg-document-view-run-again')).not.toBeNull();
      expect(clear).toHaveBeenCalledWith(PROJECT.uid, 'run-012345678901234567890123');
    });
    it.each([
      { label: 'named key pages', auditCounts: { keyPagesNamed: 2, pagesAudited: 5 }, copy: '2 key pages named, 5 audited' },
      { label: 'agent-selected pages', auditCounts: { keyPagesNamed: 0, pagesAudited: 5 }, copy: 'no key pages named, 5 audited' },
      { label: 'legacy without counts', auditCounts: undefined, copy: '' },
    ])('renders a report scorecard with $label and no restore controls', async ({ auditCounts, copy }) => {
      const auditType = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'aeo-geo');
      if (!auditType) throw new Error('Audit document type missing.');
      const report: MktgRevisionResponse = {
        ...revisionResponse(LATEST),
        type: auditType,
        aeoGeoReport: {
          domain: 'project.example',
          report_filename: 'project.example AEO-GEO Report.md',
          overall_score: 6,
          verdict: 'A useful baseline',
          auditCounts,
          scores: { ai_crawler_access: 6, llms_txt: 6, content_answerability: 6, technical_metadata: 6, external_authority: 6, content_depth_freshness: 6 },
        },
      };
      store.getRevision.mockReturnValue(of(report));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-overall')?.textContent).toContain('6.0');
      const regions = harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-live-state"]');
      expect(regions).toHaveLength(1);
      expect(regions?.[0].textContent?.trim()).toBe('Ready.');
      expect(regions?.[0].closest('lfx-mktg-run-progress')).toBeNull();
      expect(query('mktg-document-view-overall')?.classList.contains('text-amber-700')).toBe(true);
      expect(query('mktg-document-view-verdict')?.textContent).toContain('A useful baseline');
      expect(query('mktg-document-view-scorecard')?.querySelectorAll('[data-testid^="mktg-document-view-score-"]')).toHaveLength(6);
      expect(query('mktg-document-view-revisions')?.style.display).not.toBe('none');
      expect(query('mktg-document-view-restore-1')).toBeNull();
      expect(query('mktg-document-view-revision-chip')).toBeNull();
      expect(query('mktg-document-view-download')).not.toBeNull();
      const subline = query('mktg-document-view-audit-subline')?.textContent?.replace(/\s+/g, ' ');
      expect(subline).toContain('AEO/GEO report — 13 Oct 2026');
      expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('AEO/GEO report · project.example');
      const header = query('mktg-document-view-title-card');
      const again = query('mktg-document-view-run-again');
      const download = query('mktg-document-view-download');
      expect(again?.textContent?.trim()).toBe('Audit again');
      // A tracked audit keeps its one link: the shared run controls stay out of the audit's page.
      expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-run-again"]')).toHaveLength(1);
      expect(again?.className).toBe('text-sm font-medium text-blue-700 hover:underline');
      expect(query('mktg-aeo-report-actions')?.className).toBe('ml-auto flex flex-wrap items-center gap-4');
      expect(header?.contains(again)).toBe(true);
      expect(header?.contains(download)).toBe(true);
      expect(query('mktg-document-view-report-summary')?.contains(download)).toBe(false);
      expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-download"]')).toHaveLength(1);
      expect(again && download && again.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(download?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(false);
      const revision = query('mktg-document-view-revision-2');
      expect(revision?.classList.contains('border-blue-600')).toBe(false);
      expect(revision?.classList.contains('border-gray-200')).toBe(true);
      expect(query('mktg-document-view-revision-label-2')?.textContent).toContain('13 Oct 2026, 12:02');
      expect(query('mktg-document-view-revision-label-2')?.textContent).not.toContain('v2');
      expect(query('mktg-document-view-current-2')?.classList.contains('bg-blue-100')).toBe(true);
      expect(query('mktg-document-view-current-2')?.classList.contains('text-white')).toBe(false);
      expect(query('mktg-document-view-about')).not.toBeNull();
      expect(query('mktg-document-view-report-summary')?.textContent).toContain('Audit again creates a separate report.');
      if (copy) {
        expect(subline).toContain(copy);
      } else {
        expect(subline).not.toContain('key pages named');
        expect(subline).not.toContain('audited');
      }
    });

    it.each(['project', 'domain'] as const)('renders the recorded %s sidecar for web and PDF without the legacy body', async (kind) => {
      const envelope = aeoGeoEnvelopeFixture(kind);
      const typed = envelope.report;
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'aeo-geo');
      if (!typed || !type) {
        throw new Error('Recorded audit fixture is incomplete.');
      }
      store.getRevision.mockReturnValue(
        of({
          ...revisionResponse(LATEST),
          type,
          markdown: envelope.document_markdown,
          aeoGeoReport: {
            domain: envelope.domain,
            report_filename: envelope.report_filename,
            overall_score: envelope.overall_score,
            verdict: envelope.verdict,
            scores: envelope.scores,
            report: typed,
          },
        })
      );
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-verdict')?.textContent).toContain(typed.verdict);
      expect(query('mktg-document-view-overall')?.textContent).toContain(typed.overall_score.toFixed(1));
      expect(query('mktg-document-view-overall')?.classList.contains('text-emerald-700')).toBe(true);
      expect(query('mktg-document-view-print-overall')?.textContent).toContain(typed.overall_score.toFixed(1));
      expect(query('mktg-document-view-print')?.querySelector('article')?.classList.contains('print:[print-color-adjust:exact]')).toBe(true);
      expect(query('mktg-document-view-print')?.querySelector('article')?.classList.contains('print:[-webkit-print-color-adjust:exact]')).toBe(true);
      // The report prints through one flowing sheet row, so every page it runs over gets the sheet's top and bottom room.
      const sheetRows =
        query('mktg-document-view-print')?.querySelectorAll('article.lfx-framework-print > lfx-mktg-print-sheet lfx-mktg-print-sheet-row') ?? [];
      expect(Array.from(sheetRows, (row) => row.classList.contains('lfx-print-sheet-row-flows'))).toEqual([true]);
      expect(sheetRows[0]?.querySelector('[data-testid="mktg-document-view-print-overall"]')).not.toBeNull();
      expect(sheetRows[0]?.querySelector('lfx-aeo-geo-report')).not.toBeNull();
      expect(query('mktg-document-view-print-verdict')?.textContent).toContain(typed.verdict);
      for (const row of typed.scorecard) {
        expect(query(`mktg-document-view-score-${row.key}`)?.textContent).toContain(`${row.score}/10`);
        expect(query(`mktg-document-view-score-${row.key}`)?.querySelector<HTMLElement>('.h-full')?.style.width).toBe(`${row.score * 10}%`);
        expect(query(`mktg-document-view-print-score-${row.key}`)?.textContent).toContain(`${row.score}/10`);
      }
      const about = query('mktg-document-view-about');
      const aside = about?.closest('section[aria-label="Revision details"]');
      const content = query('mktg-document-view-report-summary')?.closest('section[aria-label="Document content"]');
      expect(about?.textContent).not.toContain('Content hash');
      expect(query('mktg-document-view-hash')).toBeNull();
      expect(content).toBeTruthy();
      expect(aside?.parentElement).toBe(content?.parentElement);
      expect(content?.parentElement?.classList.contains('@[800px]:grid-cols-[minmax(0,1fr)_20rem]')).toBe(true);
      expect(aside?.querySelector('[data-testid="mktg-document-view-revision-2"]')).not.toBeNull();
      expect(query('mktg-document-view-revisions')?.style.display).not.toBe('none');
      expect(query('mktg-document-view-report-summary')?.textContent).toContain(typed.headline);
      expect(query('mktg-document-view-title')?.textContent?.trim()).toBe(`AEO/GEO report · ${envelope.domain}`);
      expect(query('mktg-document-view-audit-subline')?.textContent).toContain('AEO/GEO report');
      expect(query('mktg-document-view-document')).toBeNull();
      expect(query('mktg-document-view-print')?.textContent).toContain(typed.recommendations[0].title);
      expect(query('mktg-aeo-typed-findings')?.querySelectorAll('h4')).toHaveLength(5);
      expect(query('mktg-aeo-typed-scorecard')?.textContent).toContain(typed.scorecard[0].summary);
    });

    it.each([true, false])('handles empty revisions without a TypeError (resumable=%s)', async (resumable) => {
      store.getDocument.mockReturnValueOnce(of({ ...detail, current: null, revisions: [] }));
      pending.load.mockReturnValue(resumable ? { agentId: 'aeo-geo', documentId: 'run-012345678901234567890123', phase: 'writing' } : null);
      pending.waitForStorage.mockReturnValue(NEVER);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(store.getRevision).not.toHaveBeenCalled();
      if (resumable) {
        expect(pending.waitForStorage).toHaveBeenCalled();
        // A generating one-off says so (Law 1), never the run skeleton.
        expect(query('mktg-document-view-generating')?.textContent).toContain('Generating your report');
        expect(query('mktg-document-view-run-loading')).toBeNull();
      } else {
        expect(pending.waitForStorage).not.toHaveBeenCalled();
        expect(query('mktg-document-view-error')).not.toBeNull();
      }
    });
    it('follows an audit the server still runs when this browser holds no capability, then opens the stored report', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const documentId = 'run-012345678901234567890123';
      const recorded = (state: MktgDocumentRunProgress['state']) =>
        of({ ...detail, documentId, current: null, revisions: [], runs: [{ ...started(state), agentKey: 'aeo-geo' as const, documentId }] });
      store.getDocument.mockReturnValueOnce(recorded('writing')).mockReturnValueOnce(recorded('storing')).mockReturnValue(of(detail));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      for (let read = 1; read <= 2; read++) {
        expect(store.getDocument).toHaveBeenCalledTimes(read);
        expect(query('mktg-document-view-generating')?.textContent).toContain('Generating your report');
        expect(query('mktg-document-view-error')).toBeNull();
        await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
        await settle();
      }
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-document')).not.toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      vi.useRealTimers();
    });
    it.each([
      ['is no longer listed (404)', 'This document could not be found.'],
      ['is still writing past its deadline', AEO_GEO_TIMEOUT_MESSAGE],
    ] as const)('stops following an audit without its capability when the run %s: one line, no further reads', async (ending, line) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const documentId = 'run-012345678901234567890123';
      const writing = of({ ...detail, documentId, current: null, revisions: [], runs: [{ ...started('writing'), agentKey: 'aeo-geo' as const, documentId }] });
      const gone = throwError(() => new HttpErrorResponse({ status: 404, error: { code: 'MKTG_DOCUMENT_NOT_FOUND' } }));
      store.getDocument.mockReturnValueOnce(writing).mockReturnValue(ending.startsWith('is no longer') ? gone : writing);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(store.getDocument).toHaveBeenCalledTimes(1);
      expect(query('mktg-document-view-generating')?.textContent).toContain('Generating your report');
      // The creator discarded the run, or its writing budget ran out, before the next read.
      const firstRead = Date.now();
      if (ending.startsWith('is still')) vi.spyOn(Date, 'now').mockReturnValue(firstRead + MKTG_RUN_POLL.timeoutMs);
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(2);
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-error')?.textContent).toContain(line);
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs * 4);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });
    it('re-reads a followed audit whose run record the server could not read, instead of ending on not found', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const documentId = 'run-012345678901234567890123';
      const unstored = { ...detail, documentId, current: null, revisions: [] };
      const writing = of({ ...unstored, runs: [{ ...started('writing'), agentKey: 'aeo-geo' as const, documentId }] });
      const unreadable = of({ ...unstored, runs: [], progressUnavailable: true });
      store.getDocument.mockReturnValueOnce(writing).mockReturnValueOnce(unreadable).mockReturnValueOnce(writing).mockReturnValue(unreadable);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      const firstRead = Date.now();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      // The tracker could not be read while the audit is still writing: the one retrying line, never a final not-found.
      expect(store.getDocument).toHaveBeenCalledTimes(2);
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(3);
      expect(query('mktg-document-view-generating')?.textContent).toContain('Generating your report');
      expect(query('mktg-document-view-error')).toBeNull();
      // The retry never moved the follow's deadline, and the deadline ends the follow on a record that is unreadable again.
      vi.spyOn(Date, 'now').mockReturnValue(firstRead + MKTG_RUN_POLL.timeoutMs);
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(4);
      expect(query('mktg-document-view-error')?.textContent).toContain(AEO_GEO_TIMEOUT_MESSAGE);
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      vi.useRealTimers();
    });
    it.each([
      ['questions', 'waiting for answers'],
      ['failed', 'ended without a report'],
    ] as const)('says plainly why a recorded audit in %s cannot continue in a browser without its capability', async (state, reason) => {
      const documentId = 'run-012345678901234567890123';
      store.getDocument.mockReturnValue(
        of({ ...detail, documentId, current: null, revisions: [], runs: [{ ...started(state), agentKey: 'aeo-geo' as const, documentId }] })
      );
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')?.textContent).toContain(reason);
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(store.getDocument).toHaveBeenCalledTimes(1);
    });
    it.each([
      ['is waiting for answers', 'questions', undefined],
      ['is still researching (recorded as writing) and may ask later', 'writing', 'research'],
      ['is recorded as waiting for answers behind a stale writing phase', 'questions', 'writing'],
      ['is not listed by the server', null, undefined],
    ] as const)('sends this browser to the run page when its audit %s: no storage wait and no wait anchor', async (_label, state, phase) => {
      const documentId = 'run-012345678901234567890123';
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      pending.load.mockReturnValue({ agentId: 'aeo-geo', projectUid: PROJECT.uid, documentId, ...(phase && { phase }) });
      store.getDocument.mockReturnValue(
        state
          ? of({ ...detail, documentId, current: null, revisions: [], runs: [{ ...started(state), agentKey: 'aeo-geo' as const, documentId }] })
          : throwError(() => new HttpErrorResponse({ status: 404 }))
      );
      await render(`/documents/aeo-geo/${documentId}?run=${'b'.repeat(64)}`);
      // The run page resumes research or the questions from the capability; `run` is a Document-page parameter and is dropped.
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/mktg-os-agents', 'aeo-geo'], {
        replaceUrl: true,
        queryParams: expect.objectContaining({ project: PROJECT.slug, run: null }),
      });
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      expect(pending.markWaitStarted).not.toHaveBeenCalled();
      expect(pending.clear).not.toHaveBeenCalled();
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-error')).toBeNull();
      expect(store.getDocument).toHaveBeenCalledTimes(1);
    });
    it('says where to continue when the run page cannot be opened, and keeps the capability', async () => {
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      pending.load.mockReturnValue({ agentId: 'aeo-geo', projectUid: PROJECT.uid, documentId: 'run-012345678901234567890123' });
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')?.textContent).toContain('This audit is not finished. Open AEO/GEO from the kit to continue it.');
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      expect(pending.markWaitStarted).not.toHaveBeenCalled();
      expect(pending.clear).not.toHaveBeenCalled();
      expect(store.getDocument).toHaveBeenCalledTimes(1);
    });
    it('opens a stored report for a capability that never reached writing, without leaving the Document page', async () => {
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      pending.load.mockReturnValue({ agentId: 'aeo-geo', projectUid: PROJECT.uid, documentId: 'run-012345678901234567890123' });
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-document')).not.toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      expect(pending.clear).toHaveBeenCalledWith(PROJECT.uid, 'run-012345678901234567890123');
    });
    it('keeps a new document generating until storage, then reopens the stored revision', async () => {
      const completed = new Subject<void>();
      store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({ agentId: 'aeo-geo', documentId: 'run-012345678901234567890123', phase: 'writing' });
      pending.waitForStorage.mockReturnValue(completed);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      // The generating block, with its copy, and not the ACK's run skeleton (pre-existing since #4594).
      expect(query('mktg-document-view-generating')?.textContent).toContain('Generating your report');
      expect(query('mktg-document-view-loading')?.getAttribute('role')).toBe('status');
      expect(query('mktg-document-view-run-loading')).toBeNull();
      expect(query('mktg-document-view-document')).toBeNull();
      expect(store.getDocument).toHaveBeenCalledWith('proj-1', 'aeo-geo', 'run-012345678901234567890123', false, undefined, true);
      completed.next();
      completed.complete();
      await settle();
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-loading')).toBeNull();
      expect(query('mktg-document-view-document')).not.toBeNull();
      expect(pending.clear).toHaveBeenCalledWith('proj-1', 'run-012345678901234567890123');
    });

    it('shows projected activity while waiting for storage and clears it on a scope change', async () => {
      const completed = new Subject<void>();
      const activity: MktgRunActivity[] = [
        { id: 'step-1', kind: 'reading', label: 'Reading project.example', status: 'running', startedAt: new Date().toISOString() },
      ];
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({
        agentId: 'aeo-geo',
        documentId: 'run-012345678901234567890123',
        phase: 'writing',
        savedAt: new Date(Date.now() - 60_000).toISOString(),
      });
      pending.waitForStorage.mockImplementation((_run, _intake, onActivity) => {
        onActivity(activity);
        return completed;
      });
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-activity')?.textContent).toContain('Reading project.example');
      expect(query('mktg-run-activity-phase-questions')).not.toBeNull();
      expect(query('mktg-run-activity-elapsed')?.textContent).toContain('1m ');
      expect(query('mktg-document-view-activity')?.getAttribute('title')).toBeNull();
      expect(query('mktg-document-view-activity')?.querySelector('.fa-chart-line')).not.toBeNull();
      expect(query('mktg-document-view-activity')?.querySelector('.bg-emerald-50')).not.toBeNull();
      expect(query('mktg-document-view-document')).toBeNull();
      viewer.set(null);
      await settle();
      expect(query('mktg-document-view-activity')).toBeNull();
      expect(completed.observed).toBe(false);
    });

    it('cancels an audit poll immediately when the active project is cleared', async () => {
      const completed = new Subject<void>();
      store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({ agentId: 'aeo-geo', documentId: 'run-012345678901234567890123', phase: 'writing' });
      pending.waitForStorage.mockReturnValue(completed);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(completed.observed).toBe(true);
      activeContext.set(null);
      await settle();
      expect(completed.observed).toBe(false);
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-loading')).not.toBeNull();
    });

    it('does not resume a capability belonging to a different agent', async () => {
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({ agentId: 'member-360', documentId: 'run-012345678901234567890123' });
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-retry')).toBeNull();
    });

    it.each(['timeout', 'stored-read-outage'])(
      'recovers a %s through a retained capability and a late stored report with no Check again button',
      async (failure) => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
        vi.spyOn(Math, 'random').mockReturnValue(0);
        const realPending = TestBed.runInInjectionContext(() => new MktgPendingDocumentService());
        const ready = {
          status: 'ready' as const,
          persistence: { project: PROJECT.uid, content_sha256: 'a'.repeat(64), s3_key: 'synthetic/report.md', version: 1 },
          documentMarkdown: '# Report',
          version: 1,
        };
        const poll = vi.spyOn(realPending, 'poll');
        const clear = vi.spyOn(realPending, 'clear');
        if (failure === 'timeout') poll.mockReturnValueOnce(throwError(() => new TimeoutError())).mockReturnValue(of(ready));
        else poll.mockReturnValue(of(ready));
        pending.waitForStorage.mockImplementation(realPending.waitForStorage.bind(realPending));
        pending.load.mockReturnValue({ agentId: 'aeo-geo', projectUid: PROJECT.uid, documentId: 'run-012345678901234567890123', phase: 'writing' });
        store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
        store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: failure === 'timeout' ? 404 : 503 })));
        const envelope = aeoGeoEnvelopeFixture();
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'aeo-geo');
        if (!type) throw new Error('Audit document type missing.');
        store.getRevision.mockReturnValue(
          of({
            ...revisionResponse(LATEST),
            type,
            markdown: envelope.document_markdown,
            aeoGeoReport: {
              domain: envelope.domain,
              report_filename: envelope.report_filename,
              scores: envelope.scores,
              overall_score: envelope.overall_score,
              verdict: envelope.verdict,
              report: envelope.report,
            },
          })
        );
        await render('/documents/aeo-geo/run-012345678901234567890123');
        expect(query('mktg-document-view-retry')).toBeNull();
        if (failure === 'timeout') expect(query('mktg-document-view-error')?.textContent).toContain('taking longer than expected');
        else {
          // A transient outage is one quiet status line, not an error box, and offers no Run again.
          expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
          expect(query('mktg-document-view-error')).toBeNull();
          expect(query('mktg-document-view-run-again')).toBeNull();
        }
        expect(clear).not.toHaveBeenCalled();
        // The audit's own deadline is final until the tab is next focused; a transient read outage is retried on the capped backoff.
        if (failure === 'timeout') window.dispatchEvent(new Event('focus'));
        else await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
        await settle();
        expect(query('mktg-document-view-report-summary')).not.toBeNull();
        expect(query('mktg-document-view-retry')).toBeNull();
        expect(pending.waitForStorage).toHaveBeenCalledTimes(failure === 'timeout' ? 2 : 1);
        expect(pending.clear).toHaveBeenCalledWith(PROJECT.uid, 'run-012345678901234567890123');
        vi.useRealTimers();
      }
    );

    it('Run again explicitly clears the timed-out capability before leaving the document', async () => {
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({ agentId: 'aeo-geo', documentId: 'run-012345678901234567890123', phase: 'writing' });
      pending.waitForStorage.mockReturnValue(throwError(() => new TimeoutError()));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(pending.clear).not.toHaveBeenCalled();
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent | undefined;
      if (!component) throw new Error('Document component missing.');
      component['onRunAgain']();
      expect(pending.clear).toHaveBeenCalledWith(PROJECT.uid, 'run-012345678901234567890123');
    });

    it('ends plainly when the server closed the audit this browser waits on (409 MKTG_RUN_CLOSED): the closed line, Run again, no further poll', async () => {
      // Another tab chose "Discard and start over": this tab still holds the capability of the discarded audit.
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      pending.load.mockReturnValue({ agentId: 'aeo-geo', projectUid: PROJECT.uid, documentId: 'run-012345678901234567890123', phase: 'writing' });
      pending.waitForStorage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: MKTG_RUN_CLOSED } })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')?.textContent).toContain('This audit was closed. Start a new audit.');
      expect(query('mktg-document-view-run-again')).not.toBeNull();
      expect(query('mktg-document-view-generating')).toBeNull();
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      // A closed run stays closed: a return to the tab reads and polls nothing again.
      window.dispatchEvent(new Event('focus'));
      await settle();
      expect(pending.waitForStorage).toHaveBeenCalledTimes(1);
      expect(store.getDocument).toHaveBeenCalledTimes(1);
      expect(query('mktg-document-view-error')?.textContent).toContain('This audit was closed. Start a new audit.');
    });

    it('keeps the loading indicator while the effective user is unresolved', async () => {
      viewer.set(null);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-loading')).not.toBeNull();
      expect(query('mktg-document-view-document')).toBeNull();
      expect(store.getDocument).not.toHaveBeenCalled();
      viewer.set({ sub: 'synthetic-sub' });
      await settle();
      expect(query('mktg-document-view-loading')).toBeNull();
      expect(query('mktg-document-view-document')).not.toBeNull();
    });

    it('prints a stored report as PDF through the shared service and clears it on destruction', async () => {
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'aeo-geo');
      if (!type) throw new Error('Synthetic audit document type missing.');
      const audit = { ...detail, type, documentId: 'run-012345678901234567890123' };
      store.getDocument.mockReturnValue(of(audit));
      store.getRevision.mockReturnValue(
        of({
          ...revisionResponse(LATEST),
          ...audit,
          aeoGeoReport: {
            domain: 'project.example',
            report_filename: 'project.example AEO-GEO Report.md',
            overall_score: 6,
            verdict: 'Baseline',
            scores: { ai_crawler_access: 6, llms_txt: 6, content_answerability: 6, technical_metadata: 6, external_authority: 6, content_depth_freshness: 6 },
          },
        })
      );
      await render('/project/mktg-os-agents/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-download')?.textContent).toContain('Download PDF');
      expect(query('mktg-document-view-print')?.textContent).toContain('Revision 2');
      expect(query('mktg-breadcrumb-link-0')?.textContent).toContain('TestOrbit kit');
      expect(query('mktg-breadcrumb-link-1')?.getAttribute('href')).toBe('/project/mktg-os-agents/families/website-web?project=testorbit');
      expect(print.prepare).toHaveBeenCalledWith('Inter');
      expect(print.printNow).not.toHaveBeenCalled();
      query('mktg-document-view-download')?.querySelector('button')?.click();
      // Same call stack, with no stability/font/network await after the click; the frame's title names the saved PDF
      // like the deck: the project, the label the page shows, the revision on the page and that revision's own date.
      expect(print.printNow).toHaveBeenCalledWith(FOUNDATION_MESSAGE_PRINT_BODY_CLASS, 'TestOrbit · AEO/GEO report · v2 · 2026-10-13');
      harness.fixture.destroy();
      expect(print.clear).toHaveBeenCalled();
    });

    it.each(['linkedin-post', 'member-360'])('preserves current-main reading and immutable run actions for %s', async (agentKey) => {
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === agentKey);
      if (!type) throw new Error('Synthetic run document type missing.');
      viewer.set(null);
      store.getRevision.mockReturnValue(of({ ...revisionResponse(OLDER), type, documentId: 'run-synthetic' }));
      await render(`/documents/${agentKey}/run-synthetic`);
      expect(store.getDocument).toHaveBeenCalledWith('proj-1', agentKey, 'run-synthetic', false);
      expect(pending.load).not.toHaveBeenCalled();
      expect(query('mktg-document-view-title')?.textContent).toContain(type.itemLabel);
      expect(query('mktg-document-view-revision-chip')?.style.display).not.toBe('none');
      expect(query('mktg-document-view-revisions')?.style.display).not.toBe('none');
      expect(query('mktg-document-view-report-summary')).toBeNull();
      expect(query('mktg-document-view-retry')).toBeNull();
      expect(store.getRevision).toHaveBeenCalledWith('proj-1', agentKey, 'run-synthetic', LATEST.id, true);
      expect(query('mktg-document-view-viewed-make-current')).toBeNull();
      expect(harness.routeNativeElement?.querySelectorAll('[data-testid^="mktg-document-view-restore-"]')).toHaveLength(0);
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent | undefined;
      if (!component) throw new Error('Document component missing.');
      component['onRestore'](OLDER);
      expect(store.restoreRevision).not.toHaveBeenCalled();
    });

    it('uses the current selector when opening an audit without an explicit revision', async () => {
      store.getDocument.mockReturnValue(of({ ...detail, current: { revisionId: OLDER.id } }));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(store.getRevision).toHaveBeenCalledWith(PROJECT.uid, 'aeo-geo', 'run-012345678901234567890123', OLDER.id);
    });

    it('retries a transiently failed stored report revision read on its own, behind the one plain line and no Check again', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(0);
      store.getRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-refresh-warning')?.getAttribute('role')).toBe('status');
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-run-again')).toBeNull();
      expect(query('mktg-document-view-retry')).toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getRevision).toHaveBeenCalledTimes(2);
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-loading')).toBeNull();
      expect(query('mktg-document-view-document')).not.toBeNull();
      vi.useRealTimers();
    });

    it('keeps the loading state through a transiently failed first read, and shows the audit as generating once the retry is answered', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(0);
      pending.load.mockReturnValue({ agentId: 'aeo-geo', documentId: 'run-012345678901234567890123', phase: 'writing' });
      pending.waitForStorage.mockReturnValue(NEVER);
      store.getDocument
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      // The read is still being retried: the page keeps loading behind the one line, it does not go blank.
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-run-loading') ?? query('mktg-document-view-loading')).not.toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      // The server answered (the report is not stored yet): nothing is retrying, and the storage wait shows as loading.
      expect(pending.waitForStorage).toHaveBeenCalledTimes(1);
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      expect(query('mktg-document-view-run-loading') ?? query('mktg-document-view-loading')).not.toBeNull();
      expect(query('mktg-document-view-error')).toBeNull();
      vi.useRealTimers();
    });

    it('drops the retrying line when a retried first read ends for good: the final error stands alone', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(0);
      store.getDocument
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(2);
      // Nothing is retrying beside a final error: one message, not two that contradict each other.
      expect(query('mktg-document-view-error')).not.toBeNull();
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      expect(query('mktg-document-view-retry')).toBeNull();
      vi.useRealTimers();
    });

    it('keeps a loaded report on screen through a transiently failed re-read on focus: one quiet line, no error box, no Run again', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-document')).not.toBeNull();
      store.getRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      window.dispatchEvent(new Event('focus'));
      await settle();
      expect(store.getRevision).toHaveBeenCalledTimes(2);
      // Last loaded content stays: the report is still mounted behind the one status line; nothing offers a new paid run.
      expect(query('mktg-document-view-document')).not.toBeNull();
      expect(query('mktg-document-view-refresh-warning')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-run-again')).toBeNull();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      vi.useRealTimers();
    });

    it.each([401, 403])('latches a refused stored report read (%s): a final line, and no wake sends the same credentials again', async (status) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      store.getRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')).not.toBeNull();
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      const reads = store.getRevision.mock.calls.length;
      await vi.advanceTimersByTimeAsync(2 * MKTG_POLL_MAX_BACKOFF_MS);
      window.dispatchEvent(new Event('focus'));
      await settle();
      expect(store.getRevision).toHaveBeenCalledTimes(reads);
      vi.useRealTimers();
    });

    it('anchors the storage wait where it starts: a run answered after 10 min of research is not "taking longer" at once, and a focus at anchor+590 s still ends at anchor+600 s', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
      const realPending = TestBed.runInInjectionContext(() => new MktgPendingDocumentService());
      pending.waitForStorage.mockImplementation(realPending.waitForStorage.bind(realPending));
      // Saved 10 min ago (research and answers took that long); the wait is anchored now, on this first wait.
      const run = {
        agentId: 'aeo-geo',
        projectUid: PROJECT.uid,
        documentId: 'run-012345678901234567890123',
        phase: 'writing' as const,
        savedAt: new Date(Date.now() - MKTG_RUN_POLL.timeoutMs).toISOString(),
      };
      pending.load.mockReturnValue(run);
      const anchor = new Date().toISOString();
      pending.markWaitStarted.mockImplementation((pendingRun) => ({ ...pendingRun, waitStartedAt: anchor }));
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      // The run never reports ready: only the deadline can end the wait.
      vi.spyOn(realPending, 'poll').mockReturnValue(NEVER);
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(pending.markWaitStarted).toHaveBeenCalledWith(run);
      expect(query('mktg-document-view-error')).toBeNull();
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.timeoutMs - 10_000);
      // A focus resubscribes the wait; the anchor is the persisted one, so the budget does not restart.
      window.dispatchEvent(new Event('focus'));
      await settle();
      expect(query('mktg-document-view-error')).toBeNull();
      await vi.advanceTimersByTimeAsync(10_000 + 1);
      await settle();
      expect(query('mktg-document-view-error')?.textContent).toContain('taking longer than expected');
      vi.useRealTimers();
    });

    it('preserves the missing-document code in the audit error copy without Check again', async () => {
      store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { code: 'MKTG_DOCUMENT_NOT_FOUND' } })));
      await render('/documents/aeo-geo/run-012345678901234567890123');
      expect(query('mktg-document-view-error')?.textContent).toContain('This document could not be found.');
      expect(query('mktg-document-view-retry')).toBeNull();
    });

    it('leaves main’s terminal load errors on the shared error path with no Retry button, not audit recovery', async () => {
      store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400 })));
      await render('/documents/brand-kit/living');
      expect(query('mktg-document-view-error')?.textContent).toContain('This revision is not available.');
      expect(query('mktg-document-view-retry')).toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
    });

    it('shows the one quiet line through a transiently failed first read of a living document, then the document, with no Retry button', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      // Jitter pinned at the floor: the retry waits exactly the healthy interval.
      vi.spyOn(Math, 'random').mockReturnValue(0);
      store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      await render('/documents/brand-kit/living');
      // The progress reader is headless while this view loads: it reports its retrying state and the view shows the line itself.
      const line = query('mktg-document-view-refresh-warning');
      expect(line?.getAttribute('role')).toBe('status');
      expect(line?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-retry')).toBeNull();
      expect(pending.waitForStorage).not.toHaveBeenCalled();
      vi.advanceTimersByTime(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(2);
      expect(query('mktg-document-view-refresh-warning')).toBeNull();
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-loading')).toBeNull();
      expect(query('mktg-document-view-document')).not.toBeNull();
      vi.useRealTimers();
    });
  });

  it('keeps loading while project context is unresolved', async () => {
    activeContext.set(null);
    await render('/documents/brand-kit/living');
    expect(query('mktg-document-view-loading')).not.toBeNull();
    expect(store.getDocument).not.toHaveBeenCalled();
    activeContext.set(PROJECT);
    await settle();
    expect(store.getDocument).toHaveBeenCalled();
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

  it('shows only a continuation notice for a creator questions capability, never generic recovery or a document stepper', async () => {
    const proof = preparedPending();
    proof.request = {
      projectUid: PROJECT.uid,
      agentId: 'member-360',
      intake: MKTG_AGENT_INTAKES['member-360'],
      documentId: 'run-0123456789abcdef01234567',
      answers: {},
    };
    proof.attempt = { runId: 'b'.repeat(64), priorVersion: 0, session: { agentId: 'member-360', sessionId: 'session-1', ownerToken: 'synthetic-proof' } };
    vi.mocked(TestBed.inject(MktgRunAttemptService).load).mockReturnValue(proof);
    store.getDocument.mockReturnValue(of(memberProgress('questions')));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('member-360-needs-input')?.textContent).toContain('continue from the Member 360 page in the tab where you started it.');
    expect(query('mktg-run-questions')).toBeNull();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
  });

  it('opens a plain Member URL without a browser capability and keeps server-recorded progress visible', async () => {
    sessionStorage.clear();
    store.getDocument.mockReturnValue(of(memberProgress('writing')));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('mktg-run-activity-title')).toBeNull();
    expect(query('mktg-document-view-run')?.querySelectorAll('h2')).toHaveLength(1);
    expect(query('mktg-document-view-run')?.querySelector('h2')?.textContent).toBe('Member 360 Agent is working on your report.');
    expect(query('mktg-run-activity-steps')?.textContent).toContain('Checking LFX');
    expect(query('mktg-run-activity-phase-questions')).toBeNull();
    expect(query('member-360-result')).toBeNull();
    expect(store.getRevision).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    store.getDocument.mockReturnValue(of(detail));
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), member360: member360Fixture() }));
    query('mktg-breadcrumb-current');
    await harness.navigateByUrl('/documents/member-360/run-0123456789abcdef01234567?run=' + 'b'.repeat(64), MktgDocumentViewComponent);
    await settle();
    expect(query('member-360-result')).not.toBeNull();
    expect(query('mktg-document-view-run')).toBeNull();
    expect(store.listDocuments).toHaveBeenCalledWith(PROJECT.uid);
  });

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

  it('keeps the Member title placeholder while an open run has no period yet', async () => {
    store.getDocument.mockReturnValue(of(memberProgress('writing')));
    await render('/documents/member-360/run-0123456789abcdef01234567?run=' + 'b'.repeat(64));
    expect(query('mktg-document-view-title-loading')).not.toBeNull();
    expect(query('mktg-document-view-title')).toBeNull();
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

  it('shows non-creator progress without a feed or extra activity placeholder', async () => {
    const progress = memberProgress('writing');
    progress.runs?.forEach((run) => {
      delete run.activity;
    });
    store.getDocument.mockReturnValue(of(progress));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('mktg-document-view-run')).not.toBeNull();
    expect(query('mktg-run-activity')).toBeNull();
    expect(query('mktg-run-activity-starting')).toBeNull();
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

  it('offers Run again, never Retry, after the unsupported Member input pause expires', async () => {
    const progress = memberProgress('failed');
    progress.runs?.forEach((run) => {
      run.failureText = MEMBER_360_INPUT_TIMEOUT_MESSAGE;
    });
    store.getDocument.mockReturnValue(of(progress));
    await render('/documents/member-360/run-0123456789abcdef01234567');
    expect(query('member-360-failure-message')?.textContent).toContain(MEMBER_360_INPUT_TIMEOUT_MESSAGE);
    expect(query('member-360-run-again')?.getAttribute('href')).toContain('/member-360?project=testorbit');
    expect(query('mktg-document-view-progress-retry')).toBeNull();
    expect(query('mktg-document-view-retry')).toBeNull();
    expect(query('mktg-document-view-paused-refresh')).toBeNull();
    expect(store.retryRun).not.toHaveBeenCalled();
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
