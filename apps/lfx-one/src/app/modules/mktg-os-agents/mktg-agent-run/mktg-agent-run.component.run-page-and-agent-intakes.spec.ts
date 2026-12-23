// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import {
  FOUNDATION_MESSAGE_ANSWER_MAX_CHARS,
  FOUNDATION_MESSAGE_READ_REASONS,
  MKTG_AGENT_INTAKES,
  MKTG_AGENTS,
  MKTG_DOCUMENT_TYPES,
  MKTG_INTAKE_FORMAT_ERRORS,
  MKTG_INTAKE_LINK_ADVICE,
  MKTG_DRIVE_SHARING_HINT,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_UNREACHABLE_TEXT,
  MKTG_RUN_ANSWERED,
  MKTG_RUN_CLOSED,
} from '@lfx-one/shared/constants';
import {
  MktgAnswerMemory,
  MktgDependencyDocument,
  MktgDocumentExtractResponse,
  MktgDocumentDetailResponse,
  MktgDocumentRunProgress,
  MktgGenerateProgress,
  MktgGenerateRequest,
  MktgPendingGeneration,
  MktgRevisionSummary,
  MktgRunAnswer,
  MktgRunAsset,
  MktgRunQuestionsPending,
  MktgRunVersion,
  MktgStoredAgentRun,
  Project,
  ProjectContext,
  User,
} from '@lfx-one/shared/interfaces';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAnswersService } from '@services/mktg-run-answers.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgAnswerMemoryService } from '@services/mktg-answer-memory.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { MktgDocumentStoreService } from '@services/mktg-document-store.service';
import { MktgIntakeDocumentsService } from '@services/mktg-intake-documents.service';
import { provideMktgSlidesExportStub } from '@shared/testing/mktg-slides-export-test-service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { BehaviorSubject, concat, from, NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { MktgIntakeDocumentsComponent } from '../mktg-intake-documents/mktg-intake-documents.component';
import { MktgIntakeLogoFilesComponent } from '../mktg-intake-logo-files/mktg-intake-logo-files.component';
import { MktgRunQuestionsComponent } from '../mktg-run-questions/mktg-run-questions.component';
import { MktgAgentRunComponent } from './mktg-agent-run.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';
import { SHELL_AGENT, SHELL_INTAKE } from './mktg-agent-run.spec-helper';

MKTG_AGENTS.push(SHELL_AGENT);

MKTG_AGENT_INTAKES[SHELL_AGENT.id] = SHELL_INTAKE;

/**
 * Locks the run page's own logic — the pieces the service spec cannot see:
 * the fromLfx (prefill APPLIED) vs lfxMissing (source actually empty)
 * invariant behind the "From LFX" chips and the "not set on your LFX project"
 * hint, the section checklist's prefix-tolerant heading matcher, the full
 * state reset + restore on an active-context switch, and the SSR guard on
 * download.
 */
describe('MktgAgentRunComponent', () => {
  const PROJECT_1: ProjectContext = { uid: 'proj-1', name: 'Project One', slug: 'proj-one' };
  const PROJECT_2: ProjectContext = { uid: 'proj-2', name: 'Project Two', slug: 'proj-two' };

  let fixture: ComponentFixture<MktgAgentRunComponent>;
  let component: MktgAgentRunComponent;
  let activeContext: WritableSignal<ProjectContext | null>;
  let userSignal: WritableSignal<User | null>;
  /** Stored run per projectUid, returned by the mocked run service. */
  let storedRuns: Record<string, MktgStoredAgentRun>;
  /** Project detail per slug, resolved by the mocked getProject. */
  let projects: Record<string, Partial<Project> | null>;
  /** Resolved dependency document per `<projectUid>:<agentId>`, returned by the mocked dependency service. */
  let dependencyDocs: Record<string, MktgDependencyDocument>;
  /** Remembered answers per projectUid, returned by the mocked answer memory. */
  let rememberedAnswers: Record<string, MktgAnswerMemory>;
  let loadRun: Mock;
  let lastIntake: Mock;
  let listDocuments: Mock;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let getProject: Mock;
  let generate: Mock;
  let answerQuestions: Mock;
  let resolveDependencies: Mock;
  let resolveBrandKit: Mock;
  let rememberAnswers: Mock;
  let notifyDocumentsChanged: Mock;
  let slidesExport: { last: Mock; start: Mock; poll: Mock };
  let readFile: Mock;
  let confirmationService: ConfirmationService;
  const discardPrompt = () => vi.mocked(confirmationService.confirm).mock.calls.at(-1)?.[0];

  const storedRun = (projectUid: string, document: string, answers: Record<string, string>): MktgStoredAgentRun => ({
    agentId: SHELL_AGENT.id,
    projectUid,
    sessionId: `sess-${projectUid}`,
    ownerToken: `token-${projectUid}`,
    answers,
    versions: [{ version: 1, document, createdAt: '2026-08-19T00:00:00.000Z' }],
    savedAt: '2026-08-19T00:00:00.000Z',
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const query = (testId: string): HTMLElement | null => host().querySelector(`[data-testid="${testId}"]`);
  const fromLfxChip = (fieldKey: string): HTMLElement | null => query(`mktg-agent-run-from-lfx-${fieldKey}`);
  const priorRunChip = (fieldKey: string): HTMLElement | null => query(`mktg-agent-run-from-prior-run-${fieldKey}`);
  const fieldError = (fieldKey: string): HTMLElement | null => query(`mktg-agent-run-field-error-${fieldKey}`);

  const configure = async (platformId: 'browser' | 'server' = 'browser', agentId = SHELL_AGENT.id, params: Record<string, string> = {}): Promise<void> => {
    window.localStorage.clear();
    activeContext = signal<ProjectContext | null>(null);
    userSignal = signal<User | null>({ sub: 'auth0|user-1' } as User);
    storedRuns = {};
    projects = {};
    queryParams = new BehaviorSubject(convertToParamMap(params));
    lastIntake = vi.fn(() => of(null));
    listDocuments = vi.fn(() => of({ groups: [] }));
    dependencyDocs = {};
    rememberedAnswers = {};
    rememberAnswers = vi.fn();
    notifyDocumentsChanged = vi.fn();
    readFile = vi.fn();
    // Stored runs are keyed per agent: `<projectUid>` alone keeps the legacy
    // brand-kit fixtures working, `<projectUid>:<agentId>` scopes when a test
    // needs both the page agent's run AND a dependency source run.
    loadRun = vi.fn((projectUid: string, runAgentId: string) => storedRuns[`${projectUid}:${runAgentId}`] ?? storedRuns[projectUid] ?? null);
    getProject = vi.fn((slug: string) => of(projects[slug] ?? null));
    generate = vi.fn(() => of<MktgGenerateProgress>({ type: 'submitted' }));
    answerQuestions = vi.fn(() => of<MktgGenerateProgress>({ type: 'submitted' }));
    resolveDependencies = vi.fn((projectUid: string, agentIds: string[]) =>
      of(Object.fromEntries(agentIds.map((agentId) => [agentId, dependencyDocs[`${projectUid}:${agentId}`] ?? null])))
    );
    resolveBrandKit = vi.fn(() => of(null));
    slidesExport = {
      last: vi.fn(() => of({ last: null, latestRevision: null })),
      start: vi.fn(() => of({ sessionId: 's', ownerToken: 't', revision: { id: 'r', number: 1, contentSha256: 'a' }, mode: 'create', logoNote: null })),
      poll: vi.fn(() => NEVER),
    };

    await TestBed.configureTestingModule({
      imports: [MktgAgentRunComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        // The documents section's file-upload wrapper (PrimeNG) injects HttpClient; the testing backend keeps every request local.
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: platformId },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParams.asObservable(),
            snapshot: {
              paramMap: convertToParamMap({ agentId }),
              get queryParamMap() {
                return queryParams.value;
              },
            },
          },
        },
        { provide: ProjectContextService, useValue: { activeContext, activeContextUid: () => activeContext()?.uid ?? '' } },
        { provide: ProjectService, useValue: { getProject } },
        { provide: UserService, useValue: { user: userSignal } },
        {
          provide: MktgAgentRunService,
          useValue: {
            loadRun,
            lastIntake,
            generate,
            answerQuestions,
            acknowledgementVersion: signal(0),
            resume: vi.fn(() => NEVER),
            activeRunConflict: MktgAgentRunService.prototype.activeRunConflict,
            canRetryActiveConflict: vi.fn(() => true),
            recheckActiveConflict: vi.fn(() => NEVER),
          },
        },
        { provide: MktgDocumentStoreService, useValue: { listDocuments, getDocument: vi.fn(() => NEVER) } },
        { provide: MktgDependencyService, useValue: { resolveDependencies, resolveBrandKit, notifyDocumentsChanged, documentsChanged$: NEVER } },
        provideMktgSlidesExportStub(slidesExport),
        { provide: MktgIntakeDocumentsService, useValue: { readFile } },
        {
          provide: MktgAnswerMemoryService,
          useValue: { load: (projectUid: string): MktgAnswerMemory => rememberedAnswers[projectUid] ?? {}, remember: rememberAnswers },
        },
        MessageService,
      ],
    }).compileComponents();

    if (!vi.isMockFunction(Router.prototype.navigate)) vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(MktgAgentRunComponent);
    component = fixture.componentInstance;
    confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    vi.spyOn(confirmationService, 'confirm');
    await fixture.whenStable();
  };

  function useRecordedStateFixture(
    agentId: string,
    runId: string,
    state: 'writing' | 'questions',
    pendingQuestions?: MktgDocumentRunProgress['pendingQuestions'],
    startedAt = new Date().toISOString()
  ): void {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
    if (!type) throw new Error('Missing recorded fixture type');
    const run: MktgDocumentRunProgress = {
      project: PROJECT_1.uid,
      agentKey: type.agentKey,
      documentId: 'living',
      runId,
      state,
      startedAt,
      ...(pendingQuestions && { pendingQuestions }),
    };
    listDocuments.mockReturnValue(of({ project: PROJECT_1.uid, groups: [], runs: [run] }));
    vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
      of({ project: PROJECT_1.uid, type, documentId: 'living', approvedCurrent: null, revisions: [], runs: [run] })
    );
  }

  describe('public run receiver', () => {
    const runId = 'c'.repeat(64);
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.kind === 'living' && entry.agentKey === 'foundation-message');
    if (!type?.catalogAgentId) throw new Error('Missing living receiver fixture');
    const intake = MKTG_AGENT_INTAKES[type.catalogAgentId];
    const record = (state: 'writing' | 'questions' | 'completed') => ({
      project: PROJECT_1.uid,
      type,
      documentId: 'living',
      revisions: [],
      approvedCurrent: null,
      runs: [{ runId, project: PROJECT_1.uid, agentKey: type.agentKey, documentId: 'living', state, startedAt: '2026-10-28T10:00:00Z' }],
    });

    it('renders the public identity skeleton on SSR without flashing the private intake', async () => {
      await configure('server', type.catalogAgentId, { run: runId });
      userSignal.set(null);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-run-public-identity-loading')?.getAttribute('aria-busy')).toBe('true');
      expect(query('mktg-agent-run-page')?.style.display).toBe('none');
      expect(query('mktg-run-public-error')).toBeNull();
      expect(TestBed.inject(MktgDocumentStoreService).getDocument).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    });

    it('shows the unconfirmed produced revision as a quiet status line, never as an error box', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['privateReceiptRunId'] = runId;
      component['activeRequest'] = { projectUid: PROJECT_1.uid, agentId: type.catalogAgentId } as MktgGenerateRequest;
      component['onPublicLanding']();
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')?.textContent).toContain('The produced revision is not confirmed yet.');
      expect(query('mktg-run-public-waiting')?.getAttribute('role')).toBe('status');
      expect(query('mktg-run-public-error')).toBeNull();
      // As on main: the card goes headless and the document link (a navigation, not a re-read) stays the way on.
      expect(query('mktg-run-public-document-link')).not.toBeNull();
      expect(component['publicProgressView']()?.headless()).toBe(true);
      // The reader keeps its state-driven cadence: the shared poller's wakes re-read; a continuous read here is follow-up work.
      expect(component['publicProgressView']()?.continuous()).toBe(false);
    });

    it('sends exactly one GET for a refusal while waiting, and none after the state clears (the latch holds)', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['privateReceiptRunId'] = runId;
      component['activeRequest'] = { projectUid: PROJECT_1.uid, agentId: type.catalogAgentId } as MktgGenerateRequest;
      component['onPublicLanding']();
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).not.toBeNull();
      expect(read).toHaveBeenCalledTimes(1);
      read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      // RFC 9110 §15.5.4: the refusal is final; clearing the waiting state must not restart the reader or re-send the GET.
      expect(read).toHaveBeenCalledTimes(2);
      expect(query('mktg-run-public-waiting')).toBeNull();
      expect(query('mktg-run-public-error')?.textContent).toContain('write access');
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('shows the connection line under the waiting copy while a failed read is retried, and only the waiting copy after', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['privateReceiptRunId'] = runId;
      component['activeRequest'] = { projectUid: PROJECT_1.uid, agentId: type.catalogAgentId } as MktgGenerateRequest;
      component['onPublicLanding']();
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).not.toBeNull();
      expect(query('mktg-run-public-retrying')).toBeNull();
      // The reader is headless here and the checking skeleton is gone: the page itself must say a read is being retried.
      read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(query('mktg-run-public-retrying')?.getAttribute('role')).toBe('status');
      expect(query('mktg-run-public-retrying')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-run-public-waiting')?.textContent).toContain('The produced revision is not confirmed yet.');
      expect(query('mktg-run-public-error')).toBeNull();
      read.mockReturnValue(of(record('writing')));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(query('mktg-run-public-retrying')).toBeNull();
      expect(query('mktg-run-public-waiting')?.textContent).toContain('The produced revision is not confirmed yet.');
      expect(query('mktg-run-public-document-link')).not.toBeNull();
    });

    it('clears the unconfirmed-revision line when the context resets and when a read recovers', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['privateReceiptRunId'] = runId;
      component['activeRequest'] = { projectUid: PROJECT_1.uid, agentId: type.catalogAgentId } as MktgGenerateRequest;
      component['onPublicLanding']();
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).not.toBeNull();
      component['resetForContext'](PROJECT_1, false);
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).toBeNull();
      // The reset dropped the private receipt; a fresh landing with it set shows the line again, and a recovered read clears it.
      component['privateReceiptRunId'] = runId;
      component['activeRequest'] = { projectUid: PROJECT_1.uid, agentId: type.catalogAgentId } as MktgGenerateRequest;
      component['onPublicLanding']();
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).not.toBeNull();
      component['publicReadFailed'] = true;
      component['onPublicObserved']({ detail: record('writing'), view: null });
      fixture.detectChanges();
      expect(query('mktg-run-public-waiting')).toBeNull();
    });

    it('settles a malformed run selector to an error and document recovery instead of a skeleton', async () => {
      await configure('browser', type.catalogAgentId, { run: 'invalid-run' });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['checkingRun']()).toBe(false);
      expect(query('mktg-run-public-error')).not.toBeNull();
      expect(query('mktg-run-public-document-link')).not.toBeNull();
      expect(query('mktg-run-progress-loading')).toBeNull();
      expect(generate).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    });

    it('shows the one quiet line, not the error box, while a transiently failed first check of the run is retried', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      // The reader is headless behind the checking skeleton: it reports its retrying state and the page shows the line.
      expect(component['checkingRun']()).toBe(true);
      expect(query('mktg-run-progress-loading')).not.toBeNull();
      expect(query('mktg-run-public-retrying')?.getAttribute('role')).toBe('status');
      expect(query('mktg-run-public-retrying')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-run-public-error')).toBeNull();
      expect(query('mktg-run-progress-refresh')).toBeNull();
      // A focus wake re-reads at once; the good read lands the run and clears the line.
      read.mockReturnValue(of(record('writing')));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(component['checkingRun']()).toBe(false);
      expect(query('mktg-run-public-retrying')).toBeNull();
      expect(query('mktg-run-progress-loading')).toBeNull();
      expect(query('mktg-run-public-error')).toBeNull();
      expect(query('mktg-run-public-progress')?.querySelector('h1')).not.toBeNull();
    });

    it('keeps checking behind the one quiet line when the first read of the run is partial, instead of an error box', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      read.mockReturnValue(of({ ...record('writing'), progressUnavailable: true }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      // The writer lookup failed server-side: the run is still being checked, so no error-severity box for a retrying state.
      expect(component['checkingRun']()).toBe(true);
      expect(query('mktg-run-progress-loading')).not.toBeNull();
      expect(query('mktg-run-public-retrying')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-run-public-error')).toBeNull();
      expect(query('mktg-run-public-document-link')).toBeNull();
      read.mockReturnValue(of(record('writing')));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(component['checkingRun']()).toBe(false);
      expect(query('mktg-run-public-retrying')).toBeNull();
      expect(query('mktg-run-public-error')).toBeNull();
      expect(query('mktg-run-public-progress')?.querySelector('h1')).not.toBeNull();
    });

    it.each(['writing', 'questions'] as const)('opens public %s progress without starting or resuming a private run', async (state) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record(state)));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const reader = fixture.debugElement.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
      expect(reader.runId()).toBe(runId);
      expect(reader.project()).toBe(PROJECT_1.uid);
      expect(component['publicReceiver']()).toBe(true);
      expect(query('mktg-run-public-progress')?.querySelectorAll('h1, h2')).toHaveLength(1);
      expect(query('mktg-run-public-progress')?.querySelectorAll('p[role="status"]')).toHaveLength(1);
      if (state === 'questions') {
        expect(host().textContent).toContain('Waiting for your answers.');
        expect(host().textContent).not.toContain('browser that started this run');
      }
      expect(generate).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    });

    it.each(['writing', 'storing', 'landed'] as const)('checks the server before restoring stale private questions on reload (%s)', async (state) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-stale', ownerToken: 'synthetic-proof' } };
      TestBed.inject(MktgRunAttemptService).save({
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        state: 'questions',
        updatedAt: new Date().toISOString(),
        attempt,
        pendingQuestions: {
          attempt,
          questionsId: 'synthetic-stale',
          questions: [{ key: 'goal', label: 'Goal', question: 'Stale question?', why: '', suggestedAnswer: '', basis: [] }],
        },
      });
      const response = new Subject<MktgDocumentDetailResponse>();
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(response);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-agent-run-form')).toBeNull();
      expect(query('mktg-run-questions')).toBeNull();
      expect(query('mktg-run-progress-loading')?.getAttribute('aria-busy')).toBe('true');
      expect(query('mktg-run-public-progress')?.querySelector('h1')).toBeNull();
      const measured: MktgDocumentDetailResponse = { ...record('writing'), runs: state === 'landed' ? [] : [{ ...record('writing').runs[0], state }] };
      if (state === 'landed') measured.revisions = [{ id: 'synthetic-current', number: 1 } as MktgDocumentDetailResponse['revisions'][number]];
      response.next(measured);
      await fixture.whenStable();
      expect(query('mktg-run-questions')).toBeNull();
      expect(query('mktg-agent-run-form')).toBeNull();
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
      if (state === 'landed') {
        // 144-A replaces current-document landing for a browser with the matching private capability.
        expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
        expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledOnce();
      } else expect(query('mktg-document-view-run-steps')).not.toBeNull();
    });

    it('resolves a plain Needs answers entry to public progress when this browser has no questions', async () => {
      await configure('browser', type.catalogAgentId);
      listDocuments.mockReturnValue(of({ ...record('questions'), groups: [] }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { run: runId }, queryParamsHandling: 'merge', replaceUrl: true })
      );
      expect(generate).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    });

    it.each([false, true])('replaces public completion with the current document, or failed card (failed=%s)', async (failed) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const reader = fixture.debugElement.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      if (failed) reader.failed.emit();
      else reader.landed.emit();
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledWith(
        ['..', 'documents', type.agentKey, 'living'],
        expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ revision: null, generation: null, run: failed ? runId : null }) })
      );
      expect(generate).not.toHaveBeenCalled();
    });

    it.each([true, false])('uses a public completed run pointer when present, never guesses it (pointer=%s)', async (hasPointer) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const producedRevision = '000009-' + '9'.repeat(64);
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
        of({
          ...record('writing'),
          runs: [
            {
              ...record('writing').runs[0],
              state: 'completed',
              ...(hasPointer && { producedRevisionId: producedRevision }),
            },
          ],
        })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['..', 'documents', type.agentKey, 'living'],
        expect.objectContaining({ queryParams: expect.objectContaining({ revision: hasPointer ? producedRevision : null }), replaceUrl: true })
      );
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it('waits for its private v9 receipt when public completion can only identify approved v1', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = { runId, priorVersion: 8, session: { agentId: intake.agentId, sessionId: 'synthetic-owned', ownerToken: 'synthetic-proof' } };
      const pending: MktgPendingGeneration = {
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        attempt,
        state: 'writing',
        updatedAt: '2026-10-29T09:00:00Z',
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save(pending);
      const result = new Subject<MktgGenerateProgress>();
      vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(result);
      const metadata = new Subject<MktgDocumentDetailResponse>();
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(metadata);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      metadata.next(record('writing'));
      await fixture.whenStable();
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      navigate.mockClear();
      const reader = fixture.debugElement.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
      const approved: MktgRevisionSummary = {
        id: '000001-' + '1'.repeat(64),
        number: 1,
        createdAt: '2026-10-28T09:00:00Z',
        origin: 'generated',
        restoredFromNumber: null,
        intakeMode: 'form',
        status: '',
        contentSha256: '1'.repeat(64),
        format: 'markdown',
        commentCount: 0,
        latest: true,
        approval: null,
      };
      metadata.next({ ...record('writing'), runs: [], revisions: [approved], approvedCurrent: { revisionId: approved.id, number: 1 } });
      await fixture.whenStable();
      expect(navigate).not.toHaveBeenCalled();
      expect(result.observed).toBe(true);
      const producedRevision = '000009-' + '9'.repeat(64);
      const stored: MktgStoredAgentRun = {
        ...storedRun(PROJECT_1.uid, '# Produced v9', {}),
        agentId: intake.agentId,
        runId,
        versions: [
          {
            version: 9,
            document: '# Produced v9',
            createdAt: '2026-10-29T09:01:00Z',
            documentLocation: { agentKey: type.agentKey, documentId: 'living', revisionId: producedRevision },
          },
        ],
      };
      attempts.clear(PROJECT_1.uid, intake.agentId); // The SDK clears its hint before emitting the validated receipt.
      result.next(mktgRunProgressFixture('document', stored, 9, attempt));
      reader.landed.emit(); // A simultaneous public event cannot overwrite the exact queued destination.
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        ['..', 'documents', type.agentKey, 'living'],
        expect.objectContaining({ queryParams: expect.objectContaining({ revision: producedRevision }), replaceUrl: true })
      );
      expect(generate).not.toHaveBeenCalled();
    });

    it.each(['writing', 'questions'] as const)(
      'resumes the matching %s owner after a pre-auth public completion, never a current-document shortcut',
      async (state) => {
        await configure('browser', type.catalogAgentId, { run: runId });
        const attempt = { runId, priorVersion: 8, session: { agentId: intake.agentId, sessionId: 'synthetic-late-owner', ownerToken: 'synthetic-proof' } };
        TestBed.inject(MktgRunAttemptService).save({
          request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
          attempt,
          state,
          updatedAt: '2026-10-29T09:00:00Z',
          ...(state === 'questions' && {
            pendingQuestions: {
              attempt,
              questionsId: 'd'.repeat(64),
              questions: [{ key: 'goal', label: 'Goal', question: 'Synthetic goal?', why: '', suggestedAnswer: '', basis: [] }],
            },
          }),
        });
        userSignal.set(null);
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        const reader = fixture.debugElement.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
        reader.landed.emit();
        await fixture.whenStable();
        const navigate = vi.mocked(TestBed.inject(Router).navigate);
        expect(navigate).not.toHaveBeenCalled();
        userSignal.set({ sub: 'auth0|user-1' } as User);
        await fixture.whenStable();
        expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledOnce();
        expect(vi.mocked(TestBed.inject(MktgAgentRunService).resume).mock.calls[0]?.[0].attempt?.runId).toBe(runId);
        expect(navigate).not.toHaveBeenCalled();
        expect(generate).not.toHaveBeenCalled();
      }
    );

    it('stops private result polling and retires its hint when the server confirms failure', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-active', ownerToken: 'synthetic-proof' } };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save({
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        attempt,
        state: 'writing',
        updatedAt: new Date().toISOString(),
      });
      const privateResult = new Subject<MktgGenerateProgress>();
      vi.mocked(TestBed.inject(MktgAgentRunService).resume).mockReturnValue(privateResult);
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('writing')));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(privateResult.observed).toBe(true);
      const measured = record('writing');
      const failed: MktgDocumentDetailResponse = { ...measured, runs: [{ ...measured.runs[0], state: 'failed' }] };
      component['onPublicObserved']({ detail: failed, view: null });
      expect(privateResult.observed).toBe(false);
      expect(attempts.load(PROJECT_1.uid, intake.agentId)?.state).toBe('failed');
      expect(component['questionsPending']()).toBeNull();
      expect(component['waitingRun']()).toBeNull();
      expect(component['waitingQuestions']()).toBe(false);
      expect(generate).not.toHaveBeenCalled();
    });

    it('renders questions after Start ACK, private result and canonical turn while retaining the public observer', async () => {
      await configure('browser', type.catalogAgentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const field of intake.fields) {
        if (field.optional || field.kind === 'url-list') continue;
        let value = 'Synthetic researched project';
        if (field.prefill === 'project-name') value = PROJECT_1.name;
        if (field.format?.startsWith('github')) value = 'https://github.com/synthetic/orbit';
        else if (field.format) value = 'https://synthetic.example';
        component['intakeForm'].controls[field.key].setValue(value);
      }
      const result = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(result);
      component['onSubmit']();
      await fixture.whenStable();
      expect(generate).toHaveBeenCalledOnce();
      const request = component['activeRequest'];
      if (!request) throw new Error('Missing accepted synthetic request');
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-mid-run', ownerToken: 'synthetic-proof' } };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save({ request, attempt, state: 'writing', updatedAt: new Date().toISOString() });
      result.next({ type: 'submitted' });
      const pending = {
        attempt,
        questionsId: 'f'.repeat(64),
        questions: [{ key: 'goal', label: 'Goal', question: 'Which researched goal?', why: '', suggestedAnswer: 'Adoption', basis: [] }],
      };
      const metadata = new Subject<MktgDocumentDetailResponse>();
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(metadata);
      attempts.save({ request, attempt, state: 'questions', pendingQuestions: pending, updatedAt: new Date().toISOString() });
      result.next({ type: 'questions', pending });
      await fixture.whenStable();
      expect(query('mktg-run-questions')).toBeNull();
      expect(query('mktg-run-progress-loading')).not.toBeNull();
      const measured = record('questions');
      metadata.next({
        ...measured,
        current: null,
        runs: measured.runs.map((row) => ({
          ...row,
          pendingQuestions: { questionsId: pending.questionsId, questions: pending.questions, askedAt: row.startedAt },
        })),
      });
      await fixture.whenStable();
      expect(component['publicReceiver']()).toBe(true);
      expect(component['phase']()).toBe('questions');
      expect(component['checkingRun']()).toBe(false);
      expect(query('mktg-run-questions')?.textContent).toContain('Which researched goal?');
      expect(query('mktg-run-questions')?.querySelector('textarea')).not.toBeNull();
      expect(query('mktg-agent-run-form')).toBeNull();
      expect(query('mktg-run-progress-loading')).toBeNull();
      expect(generate).toHaveBeenCalledOnce();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it('does not paint a private result questions event before the canonical record confirms it', async () => {
      await configure('browser', type.catalogAgentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-result', ownerToken: 'synthetic-proof' } };
      const pending = {
        attempt,
        questionsId: 'f'.repeat(64),
        questions: [{ key: 'goal', label: 'Goal', question: 'Unconfirmed questions?', why: '', suggestedAnswer: '', basis: [] }],
      };
      const request = { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} };
      TestBed.inject(MktgRunAttemptService).save({ request, attempt, state: 'questions', pendingQuestions: pending, updatedAt: new Date().toISOString() });
      component['activeRequest'] = request;
      const response = new Subject<MktgDocumentDetailResponse>();
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(response);
      component['onProgress']({ type: 'questions', pending }, PROJECT_1.uid);
      await fixture.whenStable();
      expect(query('mktg-run-progress-loading')?.getAttribute('aria-busy')).toBe('true');
      expect(query('mktg-run-questions')).toBeNull();
      expect(query('mktg-agent-run-form')).toBeNull();
      response.next(record('writing'));
      await fixture.whenStable();
      expect(query('mktg-run-questions')).toBeNull();
      expect(query('mktg-run-progress-status')?.textContent).toContain('Writing');
      expect(TestBed.inject(MktgRunAttemptService).load(PROJECT_1.uid, intake.agentId)?.pendingQuestions).toBeUndefined();
    });

    it.each([true, false])('keeps an owner-token conflict notice on the same run with observer=%s', async (available) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-owner', ownerToken: 'synthetic-proof' } };
      const pending = {
        attempt,
        questionsId: 'a'.repeat(64),
        questions: [{ key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: 'Synthetic adoption', basis: [] }],
      };
      TestBed.inject(MktgRunAttemptService).save({
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        attempt,
        pendingQuestions: pending,
        state: 'questions',
        updatedAt: new Date().toISOString(),
      });
      const metadata = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      metadata.mockReturnValue(
        of({
          ...record('questions'),
          runs: [
            {
              ...record('questions').runs[0],
              pendingQuestions: { questionsId: pending.questionsId, questions: pending.questions, askedAt: record('questions').runs[0].startedAt },
            },
          ],
        })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      metadata.mockReturnValue(of(record('writing')));
      answerQuestions.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: MKTG_RUN_ANSWERED, details: { answeredBy: 'Synthetic writer', answeredAt: '2026-10-28T10:01:00Z' } },
            })
        )
      );
      if (!available) {
        component['publicReceiver'].set(false);
        await fixture.whenStable();
      }
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      navigate.mockClear();
      component['onAnswerQuestions']([{ key: 'goal', text: 'Synthetic adoption', origin: 'accepted' }]);
      await fixture.whenStable();
      const notice = 'Synthetic writer already answered these — the agent is writing. Your draft is kept below.';
      expect(query('mktg-run-progress-answered-note')?.textContent).toContain(notice);
      expect(navigate).not.toHaveBeenCalled();
      // A child observer can remount while writing; its initial reset must not erase the host's scoped notice.
      component['publicReceiver'].set(false);
      await fixture.whenStable();
      component['publicReceiver'].set(true);
      await fixture.whenStable();
      expect(query('mktg-run-progress-answered-note')?.textContent).toContain(notice);
      expect(navigate).not.toHaveBeenCalled();
      // The lost send keeps its block read-only under the notice: the private form itself is gone.
      expect(query('mktg-agent-run-questions')).toBeNull();
      const kept = query('mktg-run-questions-locked');
      expect(kept?.querySelector('textarea')?.disabled).toBe(true);
      expect(kept?.querySelector('[data-testid="mktg-run-questions-send"]')).toBeNull();
      expect(component['phase']()).toBe('running');
      expect(answerQuestions).toHaveBeenCalledOnce();
      expect(generate).not.toHaveBeenCalled();
    });

    it.each([false, true].flatMap((failed) => [false, true].map((opened) => ({ failed, opened }))))(
      'holds public landing on a skeleton until identity resolves (failed=$failed, opened=$opened)',
      async ({ failed, opened }) => {
        await configure('browser', type.catalogAgentId, { run: runId });
        userSignal.set(null);
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(opened);
        const reader = fixture.debugElement.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
        if (failed) reader.failed.emit();
        else reader.landed.emit();
        await fixture.whenStable();
        expect(query('mktg-run-public-identity-loading')).not.toBeNull();
        expect(query('mktg-run-public-progress')?.querySelector<HTMLElement>('lfx-mktg-run-progress')?.style.display).toBe('none');
        expect(query('mktg-run-public-error')).toBeNull();
        expect(query('mktg-agent-run-open-asset')).toBeNull();
        expect(component['errorText']()).toBe('');
        expect(component['navigation']()?.runId).toBe(failed ? runId : undefined);
        expect(navigate).not.toHaveBeenCalled();
        userSignal.set({ sub: 'synthetic-signed-in' } as User);
        await fixture.whenStable();
        // No second landed/failed output: the first authenticated identity resumes
        // the saved public destination rather than resetting it away.
        expect(query('mktg-run-public-identity-loading')).toBeNull();
        expect(navigate).toHaveBeenCalledExactlyOnceWith(
          ['..', 'documents', type.agentKey, 'living'],
          expect.objectContaining({ queryParams: expect.objectContaining({ run: failed ? runId : null }), replaceUrl: true })
        );
        if (opened) {
          expect(component['navigation']()).toBeNull();
          expect(query('mktg-run-public-error')).toBeNull();
        } else {
          expect(query('mktg-run-public-error')?.textContent).toContain('could not be opened');
          query('mktg-agent-run-open-asset')?.querySelector('button')?.click();
          await fixture.whenStable();
          expect(navigate).toHaveBeenCalledTimes(2);
        }
        expect(host().textContent).not.toContain('Sign in before opening this run');
        expect(generate).not.toHaveBeenCalled();
        expect(answerQuestions).not.toHaveBeenCalled();
      }
    );

    it('discards a pre-auth public destination when its project changes before identity resolves', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      userSignal.set(null);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      component['onPublicLanding'](true);
      activeContext.set(PROJECT_2);
      await fixture.whenStable();
      userSignal.set({ sub: 'synthetic-signed-in' } as User);
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it.each([false, true])('continues only this browser’s matching questions attempt (matching=%s)', async (matching) => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = {
        runId: matching ? runId : 'd'.repeat(64),
        priorVersion: 0,
        session: { agentId: intake.agentId, sessionId: 'synthetic-owned', ownerToken: 'synthetic-proof' },
      };
      TestBed.inject(MktgRunAttemptService).save({
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        state: 'questions',
        updatedAt: new Date().toISOString(),
        attempt,
        pendingQuestions: {
          attempt,
          questionsId: 'synthetic-block',
          questions: [{ key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: '', basis: [] }],
        },
      });
      const measured = record('questions');
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
        of({
          ...measured,
          runs: [
            {
              ...measured.runs[0],
              pendingQuestions: {
                questionsId: 'synthetic-block',
                askedAt: measured.runs[0].startedAt,
                questions: [{ key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: '', basis: [] }],
              },
            },
          ],
        })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['publicReceiver']()).toBe(true);
      expect(component['phase']()).toBe(matching ? 'questions' : 'form');
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
      if (matching) {
        vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('writing')));
        window.dispatchEvent(new Event('focus'));
        await fixture.whenStable();
        expect(component['phase']()).toBe('running');
        expect(query('mktg-run-questions')).toBeNull();
        expect(query('mktg-document-view-run-steps')).not.toBeNull();
        expect(answerQuestions).not.toHaveBeenCalled();
      }
    });

    it('keeps this browser’s questions through polls that omit them, until a newer round or another state', async () => {
      await configure('browser', type.catalogAgentId, { run: runId });
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-owned', ownerToken: 'synthetic-proof' } };
      const question = { key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: '', basis: [] };
      TestBed.inject(MktgRunAttemptService).save({
        request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
        state: 'questions',
        updatedAt: new Date().toISOString(),
        attempt,
        pendingQuestions: { attempt, questionsId: 'synthetic-block', questions: [question] },
      });
      const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
      const held = () => TestBed.inject(MktgRunAttemptService).load(PROJECT_1.uid, intake.agentId)?.pendingQuestions?.questionsId;
      // The row waits on answers but carries no block: a reader the BFF could not verify, or a non-writer poll.
      read.mockReturnValue(of(record('questions')));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['phase']()).toBe('questions');
      expect(query('mktg-run-questions')).not.toBeNull();
      expect(held()).toBe('synthetic-block');
      expect(query('mktg-run-progress-owner-note')).toBeNull();
      expect(query('mktg-document-view-refresh-progress')).toBeNull();
      // A partial read whose row still waits confirms the held block rather than clearing it.
      read.mockReturnValue(of({ ...record('questions'), progressUnavailable: true }));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(component['phase']()).toBe('questions');
      expect(query('mktg-run-questions')).not.toBeNull();
      expect(held()).toBe('synthetic-block');
      // A visible newer round retires the held block; the public form for that round takes over.
      const measured = record('questions');
      read.mockReturnValue(
        of({
          ...measured,
          runs: [{ ...measured.runs[0], pendingQuestions: { questionsId: 'e'.repeat(64), askedAt: measured.runs[0].startedAt, questions: [question] } }],
        })
      );
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(component['phase']()).toBe('running');
      expect(held()).toBeUndefined();
      expect(query('mktg-run-questions')).not.toBeNull();
      // Another state clears the form.
      read.mockReturnValue(of(record('writing')));
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(component['phase']()).toBe('running');
      expect(query('mktg-run-questions')).toBeNull();
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    describe('a typed private draft hears that someone else answered', () => {
      const questionsId = 'd'.repeat(64);
      const attempt = { runId, priorVersion: 0, session: { agentId: intake.agentId, sessionId: 'synthetic-owned', ownerToken: 'synthetic-proof' } };
      const question = { key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: 'Synthetic adoption', basis: [] };
      const open = async () => {
        await configure('browser', type.catalogAgentId, { run: runId });
        TestBed.inject(MktgRunAttemptService).save({
          request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
          state: 'questions',
          updatedAt: new Date().toISOString(),
          attempt,
          pendingQuestions: { attempt, questionsId, questions: [question] },
        });
        vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('questions')));
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        expect(component['phase']()).toBe('questions');
      };
      const typeAnswer = async (value: string) => {
        const textarea = host().querySelector('textarea[data-test="mktg-run-questions-answer-goal"]') as HTMLTextAreaElement;
        textarea.value = value;
        textarea.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      };
      const pollWriting = async () => {
        vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('writing')));
        window.dispatchEvent(new Event('focus'));
        await fixture.whenStable();
      };

      it.each([false, true])(
        'keeps a typed draft read-only under the notice when a poll shows the block answered (another window: %s)',
        async (otherWindow) => {
          await open();
          await typeAnswer('Synthetic typed goal');
          const attempts = TestBed.inject(MktgRunAttemptService);
          if (otherWindow) {
            // The sibling window's accepted send: its own service writes the answered round to shared storage; this
            // window's memory copy still holds the block.
            const sibling = TestBed.runInInjectionContext(() => new MktgRunAttemptService());
            sibling.save({
              request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
              attempt,
              answered: { questions: [question], answers: [{ key: 'goal', text: 'Synthetic sibling goal', origin: 'edited' }], questionsId },
              state: 'writing',
              updatedAt: new Date().toISOString(),
            });
            expect(attempts.load(PROJECT_1.uid, intake.agentId)?.pendingQuestions?.questionsId).toBe(questionsId);
          }
          await pollWriting();
          expect(component['phase']()).toBe('running');
          expect(query('mktg-run-progress-answered-note')?.textContent?.trim()).toBe(
            otherWindow
              ? 'These were answered in another window — the agent is writing. Your draft is kept below.'
              : 'Someone on your team already answered these — the agent is writing. Your draft is kept below.'
          );
          expect(query('mktg-agent-run-questions')).toBeNull();
          const kept = query('mktg-run-questions-locked');
          // Drawn by the progress reader directly under its line, as on the public page — not after the writing steps.
          expect(query('mktg-run-progress-answered-note')?.nextElementSibling).toBe(kept);
          const box = kept?.querySelector('textarea') as HTMLTextAreaElement;
          expect(box.disabled).toBe(true);
          expect(box.value).toBe('Synthetic typed goal');
          expect(kept?.querySelector('[data-testid="mktg-run-questions-send"]')).toBeNull();
          expect(attempts.load(PROJECT_1.uid, intake.agentId)).toMatchObject({ state: 'writing', answeredQuestionsId: questionsId });
          expect(attempts.load(PROJECT_1.uid, intake.agentId)?.pendingQuestions).toBeUndefined();
          // The retiring saves carried the sibling's stored round forward: its later resume still has its ignore-id.
          if (otherWindow) expect(attempts.storedAnswered(PROJECT_1.uid, intake.agentId, questionsId).answered?.questionsId).toBe(questionsId);
          expect(answerQuestions).not.toHaveBeenCalled();
          // The next poll of the same writing run keeps the block and says nothing new.
          await pollWriting();
          expect(query('mktg-run-questions-locked')).not.toBeNull();
          expect(host().querySelectorAll('[data-testid="mktg-run-progress-answered-note"]')).toHaveLength(1);
        }
      );

      it('does not carry an older round’s marker into the retiring save of a newer block', async () => {
        await open();
        await typeAnswer('Synthetic typed goal');
        const attempts = TestBed.inject(MktgRunAttemptService);
        // The sibling answered an EARLIER round of this run; the block this window holds is a later one.
        const sibling = TestBed.runInInjectionContext(() => new MktgRunAttemptService());
        sibling.save({
          request: { projectUid: PROJECT_1.uid, agentId: intake.agentId, intake, answers: {} },
          attempt,
          answered: { questions: [question], answers: [], questionsId: 'a'.repeat(64) },
          state: 'writing',
          updatedAt: new Date().toISOString(),
        });
        await pollWriting();
        expect(query('mktg-run-progress-answered-note')?.textContent).toContain('Someone on your team already answered these');
        expect(attempts.load(PROJECT_1.uid, intake.agentId)).toMatchObject({ state: 'writing', answeredQuestionsId: questionsId });
        expect(attempts.storedAnswered(PROJECT_1.uid, intake.agentId, 'a'.repeat(64))).toEqual({ answered: undefined });
        expect(window.localStorage.getItem(Object.keys(window.localStorage).find((key) => key.includes(intake.agentId)) ?? '')).not.toContain('a'.repeat(64));
      });

      it('keeps the typed draft when a writing poll lands during this window’s own send and the send then loses', async () => {
        await open();
        await typeAnswer('Synthetic typed goal');
        const response = new Subject<MktgGenerateProgress>();
        answerQuestions.mockReturnValue(response);
        (host().querySelector('[data-testid="mktg-run-questions-send"] button') as HTMLButtonElement).click();
        await fixture.whenStable();
        expect(answerQuestions).toHaveBeenCalledOnce();
        // The server claims the block before it replies: the poll shows writing for an answer that may be ours. Nothing moves.
        await pollWriting();
        expect(component['phase']()).toBe('questions');
        expect(query('mktg-agent-run-questions')).not.toBeNull();
        expect(query('mktg-run-progress-answered-note')).toBeNull();
        response.error(
          new HttpErrorResponse({
            status: 409,
            error: { code: MKTG_RUN_ANSWERED, details: { answeredBy: 'Synthetic writer', answeredAt: '2026-10-28T10:01:00Z' } },
          })
        );
        await fixture.whenStable();
        expect(host().querySelectorAll('[data-testid="mktg-run-progress-answered-note"]')).toHaveLength(1);
        expect(query('mktg-run-progress-answered-note')?.textContent?.trim()).toBe(
          'Synthetic writer already answered these — the agent is writing. Your draft is kept below.'
        );
        expect(query('mktg-agent-run-questions')).toBeNull();
        const kept = query('mktg-run-questions-locked');
        expect((kept?.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Synthetic typed goal');
        expect((kept?.querySelector('textarea') as HTMLTextAreaElement).disabled).toBe(true);
        expect(component['phase']()).toBe('running');
      });

      it('says the asset is ready when the poll finds the run already landed, the draft kept beside it', async () => {
        await open();
        await typeAnswer('Synthetic typed goal');
        vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('completed')));
        window.dispatchEvent(new Event('focus'));
        await fixture.whenStable();
        expect(query('mktg-run-progress-answered-note')?.textContent?.trim()).toBe(
          'Someone on your team already answered these — the asset is ready. Your draft is kept below.'
        );
        expect((query('mktg-run-questions-locked')?.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Synthetic typed goal');
        // The document the run landed on shows the same line with the draft: the notice is remembered with its block.
        expect(TestBed.inject(MktgRunAnswersService).notice(PROJECT_1.uid, type.agentKey, 'living')).toMatchObject({
          runId,
          questionsId,
          message: 'Someone on your team already answered these — the asset is ready. Your draft is kept below.',
          kept: { questionsId, draft: { answers: { goal: 'Synthetic typed goal' } } },
        });
      });

      it('remembers the notice for the run followed now even after an older run of the same asset was remembered', async () => {
        await open();
        const answers = TestBed.inject(MktgRunAnswersService);
        // An earlier run of this asset left its notice in the session; this page follows a newer run, as its URL says.
        answers.remember(PROJECT_1.uid, type.agentKey, 'living', {
          runId: 'a'.repeat(64),
          questionsId: 'b'.repeat(64),
          message: 'Someone on your team already answered these — the asset is ready. Your draft is kept below.',
        });
        expect(answers.notice(PROJECT_1.uid, type.agentKey, 'living')?.runId).toBe('a'.repeat(64));
        await typeAnswer('Synthetic typed goal');
        vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(of(record('completed')));
        window.dispatchEvent(new Event('focus'));
        await fixture.whenStable();
        expect(query('mktg-run-progress-answered-note')?.textContent?.trim()).toBe(
          'Someone on your team already answered these — the asset is ready. Your draft is kept below.'
        );
        // The newer run's notice replaces the older one, with its kept draft: the document shows this draft, not nothing.
        expect(answers.notice(PROJECT_1.uid, type.agentKey, 'living')).toMatchObject({
          runId,
          questionsId,
          kept: { questionsId, draft: { answers: { goal: 'Synthetic typed goal' } } },
        });
      });

      it('moves an untouched form on quietly when a poll shows the block answered', async () => {
        await open();
        await typeAnswer('  Synthetic adoption ');
        await pollWriting();
        expect(component['phase']()).toBe('running');
        expect(query('mktg-run-progress-answered-note')).toBeNull();
        expect(query('mktg-run-questions-locked')).toBeNull();
        expect(query('mktg-run-questions')).toBeNull();
        expect(TestBed.inject(MktgRunAttemptService).load(PROJECT_1.uid, intake.agentId)?.pendingQuestions).toBeUndefined();
        expect(answerQuestions).not.toHaveBeenCalled();
      });
    });
  });

  describe('run-page progress until stored-revision landing', () => {
    const target = Object.values(MKTG_AGENT_INTAKES).find((intake) => intake.regenerateViaGenerate && !intake.endpoints.answers);
    if (!target) {
      throw new Error('Missing registered direct intake');
    }
    const fill = async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const field of target.fields) {
        component['intakeForm'].controls[field.key].setValue(
          field.format?.startsWith('github') ? 'https://github.com/synthetic-org/synthetic-orbit' : 'Synthetic answer'
        );
      }
      await fixture.whenStable();
    };

    it('does not prepare or navigate an asset handoff while the effective subject is missing', async () => {
      await configure('browser', target.agentId);
      userSignal.set(null);
      await fixture.whenStable();
      await fill();
      const prepare = vi.spyOn(TestBed.inject(MktgRunAttemptService), 'prepare');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      navigate.mockClear();
      component['onSubmit']();
      await fixture.whenStable();
      expect(prepare).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
      expect(component['phase']()).toBe('form');
      expect(query('mktg-agent-run-error')).toBeNull();
      expect(query('mktg-agent-run-checking')).not.toBeNull();
    });

    it('labels a no-feed accepted attempt as writing, never as premature asset navigation', async () => {
      await configure('browser', target.agentId);
      await fill();
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress);
      component['onSubmit']();
      await fixture.whenStable();
      expect(query('mktg-agent-run-status')?.textContent).toContain('Getting started');
      progress.next({ type: 'submitted' });
      await fixture.whenStable();
      expect(query('mktg-agent-run-status')?.textContent).toContain('Writing the asset');
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    });

    const accepted = () => {
      const request: MktgGenerateRequest = {
        agentId: target.agentId,
        projectUid: PROJECT_1.uid,
        intake: target,
        answers: component['intakeForm'].getRawValue(),
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save({
        request,
        state: 'writing',
        attempt: { session: { agentId: target.agentId, sessionId: 'synthetic-check-session', ownerToken: 'synthetic-check-proof' }, priorVersion: 0 },
        updatedAt: new Date().toISOString(),
      });
      component['activeRequest'] = request;
      component['phase'].set('running');
      return { request, attempts };
    };
    const complete = () => {
      const { request } = accepted();
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === target.agentId);
      if (!type) throw new Error('Missing registered document type');
      const run = storedRun(PROJECT_1.uid, '# Synthetic asset', request.answers);
      run.agentId = target.agentId;
      run.versions[0].documentLocation = { agentKey: type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
      component['onProgress'](mktgRunProgressFixture('document', run, 1), PROJECT_1.uid);
    };
    const checking: MktgGenerateProgress = {
      type: 'activity',
      activity: [{ id: 'synthetic-check', kind: 'checking', label: 'Checking the synthetic asset', status: 'running', startedAt: '2026-10-20T10:00:00Z' }],
    };

    it.each([
      ['generate', 'cancelled'],
      ['generate', 'rejected'],
      ['resume', 'cancelled'],
      ['resume', 'rejected'],
    ] as const)('clears a cancelled handoff on %s stream error after navigation was %s', async (origin, outcome) => {
      const intake = Object.values(MKTG_AGENT_INTAKES).find(
        (entry) => entry.endpoints.answers && entry.liveActivity && !(entry.attachments ?? []).some((attachment) => !attachment.optional)
      );
      if (!intake) throw new Error('Missing registered self-contained live intake');
      await configure('browser', intake.agentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const field of intake.fields) {
        if (field.kind === 'url-list') continue;
        let value = 'Synthetic answer';
        if (field.format?.startsWith('github')) value = 'https://github.com/synthetic-org/synthetic-orbit';
        else if (field.key.includes('url')) value = 'https://example.org/source';
        component['intakeForm'].controls[field.key].setValue(value);
      }
      await fixture.whenStable();
      const progress = new Subject<MktgGenerateProgress>();
      const request: MktgGenerateRequest = { agentId: intake.agentId, projectUid: PROJECT_1.uid, intake, answers: component['intakeForm'].getRawValue() };
      const pending: MktgPendingGeneration = {
        request,
        state: 'writing',
        updatedAt: new Date().toISOString(),
        attempt: {
          session: { agentId: intake.agentId, sessionId: 'synthetic-error-session', ownerToken: 'synthetic-proof' },
          runId: 'b'.repeat(64),
          priorVersion: 0,
        },
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save(pending);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      if (outcome === 'rejected') navigate.mockRejectedValue(new Error('Synthetic navigation rejection'));
      else navigate.mockResolvedValue(false);
      if (origin === 'generate') {
        useRecordedStateFixture(intake.agentId, 'b'.repeat(64), 'writing'); // 144-D requires a live record before consent.
        generate.mockReturnValue(progress);
        component['onSubmit']();
        expect(generate).not.toHaveBeenCalled(); // The fixture seeded an active attempt; fresh Generate requires C1 consent.
        discardPrompt()?.accept?.();
        expect(generate).toHaveBeenCalledTimes(1);
      } else {
        useRecordedStateFixture(intake.agentId, 'b'.repeat(64), 'writing');
        vi.spyOn(TestBed.inject(MktgAgentRunService), 'resume').mockReturnValue(progress);
        const token = attempts.prepare(request, true);
        Object.defineProperty(TestBed.inject(ActivatedRoute).snapshot, 'queryParamMap', { value: convertToParamMap({ questions: token }), configurable: true });
        activeContext.set(null);
        await fixture.whenStable();
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
      }
      expect(progress.observed).toBe(true);
      progress.next(checking);
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      expect(component['phase']()).toBe('running');
      progress.error(new HttpErrorResponse({ status: 503 }));
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      expect(component['navigating']()).toBe(false);
      expect(component['recheckingAttempt']()).toBe(false);
      expect(attempts.load(PROJECT_1.uid, intake.agentId)?.attempt).toEqual(pending.attempt);
      expect(component['phase']()).toBe('form');
      expect(component['submitDisabled']()).toBe(false);
      component['onRetryHandoff']();
      expect(navigate).not.toHaveBeenCalled();
      expect(generate).toHaveBeenCalledTimes(origin === 'generate' ? 1 : 0);
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it.each([
      ['generate', 'discarded', 'This run was discarded.'],
      ['generate', 'superseded', 'A newer run replaced this one.'],
      ['resume', 'discarded', 'This run was discarded.'],
      ['resume', 'superseded', 'A newer run replaced this one.'],
    ] as const)('ends plainly when the %s result poll is refused for a %s run: the closed-run line, no error, no new start', async (origin, state, line) => {
      await configure('browser', target.agentId);
      await fill();
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === target.agentId);
      if (!type) throw new Error('Missing registered document type');
      const runId = 'b'.repeat(64);
      const request: MktgGenerateRequest = {
        agentId: target.agentId,
        projectUid: PROJECT_1.uid,
        intake: target,
        answers: component['intakeForm'].getRawValue(),
      };
      const pending: MktgPendingGeneration = {
        request,
        state: 'writing',
        updatedAt: new Date().toISOString(),
        attempt: { session: { agentId: target.agentId, sessionId: 'synthetic-closed-session', ownerToken: 'synthetic-proof' }, runId, priorVersion: 0 },
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      const progress = new Subject<MktgGenerateProgress>();
      if (origin === 'generate') {
        generate.mockReturnValue(progress);
        component['onSubmit']();
        await fixture.whenStable();
        attempts.save(pending); // What the run service records at the ACK.
        progress.next({ type: 'submitted' });
      } else {
        attempts.save(pending);
        useRecordedStateFixture(target.agentId, runId, 'writing');
        vi.spyOn(TestBed.inject(MktgAgentRunService), 'resume').mockReturnValue(progress);
        activeContext.set(null);
        await fixture.whenStable();
        activeContext.set(PROJECT_1);
      }
      await fixture.whenStable();
      expect(progress.observed).toBe(true);
      // Someone discarded the run, or started a newer one: the server refuses this window's poll and the record reads closed.
      const closed: MktgDocumentRunProgress = {
        project: PROJECT_1.uid,
        agentKey: type.agentKey,
        documentId: 'living',
        runId,
        state,
        startedAt: pending.updatedAt,
      };
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
        of({ project: PROJECT_1.uid, type, documentId: 'living', approvedCurrent: null, revisions: [], runs: [closed] })
      );
      progress.error(new HttpErrorResponse({ status: 409, error: { code: MKTG_RUN_CLOSED } }));
      await fixture.whenStable();
      expect(query('mktg-run-progress-closed-message')?.textContent?.trim()).toBe(line);
      expect(query('mktg-run-progress-current-link')).not.toBeNull();
      expect(query('mktg-run-public-error')).toBeNull();
      expect(query('mktg-agent-run-error')).toBeNull();
      expect(query('mktg-run-progress-loading')).toBeNull();
      expect(component['phase']()).toBe('running');
      expect(component['runFailed']()).toBe(false);
      expect(generate).toHaveBeenCalledTimes(origin === 'generate' ? 1 : 0);
      expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledTimes(origin === 'generate' ? 0 : 1);
    });

    it.each(['failed', 'refused'] as const)('opens a recorded %s run on the document failed card, not at checking', async (event) => {
      await configure('browser', target.agentId);
      await fill();
      const { request, attempts } = accepted();
      const pending = attempts.load(PROJECT_1.uid, target.agentId);
      if (!pending?.attempt) throw new Error('Missing accepted attempt');
      const runId = 'c'.repeat(64);
      attempts.save({ ...pending, state: 'failed', attempt: { ...pending.attempt, runId } });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      component['onProgress'](checking, PROJECT_1.uid);
      expect(navigate).not.toHaveBeenCalled();
      component['onProgress'](
        event === 'failed' ? { type: 'failed', failureText: 'Synthetic failure' } : { type: 'refused', reply: 'Synthetic refusal' },
        PROJECT_1.uid
      );
      await fixture.whenStable();
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === request.agentId);
      expect(navigate).toHaveBeenCalledWith(
        ['..', 'documents', type?.agentKey, 'living'],
        expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ run: runId, revision: null, generation: null }) })
      );
      expect(component['runFailed']()).toBe(false);
      expect(query('mktg-agent-run-retry')).toBeNull();
      expect(query('mktg-agent-run-open-asset')).not.toBeNull();
      component['onRetryHandoff']();
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledTimes(2);
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it.each((['document', 'persisted'] as const).flatMap((event) => [false, true].map((receipted) => ({ event, receipted }))))(
      'opens the selected older $event outcome, or recovers its exact attempt (receipt=$receipted)',
      async ({ event, receipted }) => {
        await configure('browser', target.agentId);
        await fill();
        const { request, attempts } = accepted();
        const attempt = attempts.load(PROJECT_1.uid, target.agentId)?.attempt;
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === target.agentId);
        if (!attempt || !type) throw new Error('Missing selected outcome fixture');
        const location = { agentKey: type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
        const run = storedRun(PROJECT_1.uid, '# Older replay', request.answers);
        run.agentId = target.agentId;
        run.sessionId = 'synthetic-newer-session';
        run.ownerToken = 'synthetic-newer-proof';
        if (receipted) run.versions[0].documentLocation = location;
        run.versions.push({
          version: 2,
          document: '# Newer cached document',
          createdAt: run.savedAt,
          documentLocation: { ...location, revisionId: `000002-${'b'.repeat(64)}` },
        });
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
        component['onProgress'](mktgRunProgressFixture(event, run, 1, attempt), PROJECT_1.uid);
        await fixture.whenStable();
        if (receipted) {
          expect(navigate).toHaveBeenCalledTimes(1);
          expect(navigate.mock.calls[0]?.[1]?.replaceUrl).toBe(true);
          expect(navigate.mock.calls[0]?.[1]?.queryParamsHandling).toBeUndefined();
          expect(navigate).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ replaceUrl: true, queryParams: expect.objectContaining({ project: PROJECT_1.slug, revision: location.revisionId }) })
          );
        } else {
          expect(navigate).not.toHaveBeenCalled();
          expect(component['navigation']()).toBeNull();
          expect(component['phase']()).toBe('running');
          expect(component['writingStretch']()).toBe(true);
          expect(attempts.load(PROJECT_1.uid, target.agentId)?.attempt).toEqual(attempt);
        }
        expect(generate).not.toHaveBeenCalled();
        expect(answerQuestions).not.toHaveBeenCalled();
      }
    );

    it.each([false, true])('admits only the current catalog asset receipt before navigation (foreign=%s)', async (foreign) => {
      await configure('browser', target.agentId);
      await fill();
      const { request } = accepted();
      const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.catalogAgentId === target.agentId);
      const other = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey !== type?.agentKey);
      if (!type || !other) throw new Error('Missing synthetic catalog asset types');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const run = storedRun(PROJECT_1.uid, '# Synthetic asset', request.answers);
      run.agentId = target.agentId;
      run.versions[0].documentLocation = { agentKey: foreign ? other.agentKey : type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
      component['onProgress'](mktgRunProgressFixture('document', run, 1), PROJECT_1.uid);
      await fixture.whenStable();
      if (foreign) {
        expect(navigate).not.toHaveBeenCalled();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain('receipt belongs to another asset');
      } else {
        expect(navigate).toHaveBeenCalledWith(
          ['..', 'documents', type.agentKey, 'living'],
          expect.objectContaining({
            replaceUrl: true,
            queryParams: expect.objectContaining({ project: PROJECT_1.slug, revision: `000001-${'a'.repeat(64)}` }),
          })
        );
      }
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it.each(['opened', 'cancelled', 'rejected'] as const)('coalesces receipt-less document then persisted while original navigation is %s', async (outcome) => {
      await configure('browser', target.agentId);
      await fill();
      const { request } = accepted();
      let finish: ((opened: boolean) => void) | undefined;
      let fail: ((error: Error) => void) | undefined;
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true)
        .mockImplementationOnce(
          () =>
            new Promise<boolean>((resolve, reject) => {
              finish = resolve;
              fail = reject;
            })
        );
      const run = storedRun(PROJECT_1.uid, '# Synthetic asset', request.answers);
      run.agentId = target.agentId;
      component['onProgress'](mktgRunProgressFixture('document', run, 1), PROJECT_1.uid);
      expect(component['navigation']()).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.catalogAgentId === target.agentId);
      if (!type) throw new Error('Missing document type');
      run.versions[0].documentLocation = { agentKey: type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
      component['onProgress'](mktgRunProgressFixture('persisted', run, 1), PROJECT_1.uid);
      if (!finish || !fail) throw new Error('Missing deferred document navigation');
      expect(component['navigation']()?.revisionId).toBe(run.versions[0].documentLocation.revisionId);
      expect(navigate).toHaveBeenCalledTimes(1);
      if (outcome === 'rejected') fail(new Error('Synthetic navigation rejection'));
      else finish(outcome === 'opened');
      await fixture.whenStable();
      expect(component['navigating']()).toBe(false);
      if (outcome !== 'opened') {
        const retry = host().querySelector<HTMLButtonElement>('[data-testid="mktg-agent-run-open-asset"] button');
        expect(retry?.disabled).toBe(false);
        retry?.click();
        await fixture.whenStable();
        expect(navigate).toHaveBeenCalledTimes(2);
      }
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it('coalesces repeated checking and completed receipts while navigation is still unresolved', async () => {
      await configure('browser', target.agentId);
      await fill();
      const { request } = accepted();
      let finish: ((opened: boolean) => void) | undefined;
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          })
      );
      component['onProgress'](checking, PROJECT_1.uid);
      expect(component['navigation']()).toBeNull();
      component['onProgress'](checking, PROJECT_1.uid);
      expect(navigate).not.toHaveBeenCalled();
      const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.catalogAgentId === target.agentId);
      if (!type) throw new Error('Missing registered document type');
      const run = storedRun(PROJECT_1.uid, '# Synthetic asset', request.answers);
      run.agentId = target.agentId;
      run.versions[0].documentLocation = { agentKey: type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
      component['onProgress'](mktgRunProgressFixture('document', run, 1), PROJECT_1.uid);
      const destination = component['navigation']();
      component['onProgress'](mktgRunProgressFixture('persisted', run, 1), PROJECT_1.uid);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(component['navigation']()).toBe(destination);
      if (!finish) throw new Error('Expected deferred navigation');
      finish(true);
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      expect(component['navigating']()).toBe(false);
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it('retries a failed navigation only, never Generate, and keeps the form instead of a result/feedback section', async () => {
      await configure('browser', target.agentId);
      await fill();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValueOnce(false).mockResolvedValue(true);
      complete();
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(generate).not.toHaveBeenCalled();
      host().querySelector<HTMLButtonElement>('[data-testid="mktg-agent-run-open-asset"] button')?.click();
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledTimes(2);
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
      expect(host().querySelector('[data-testid="mktg-agent-run-result"]')).toBeNull();
      expect(host().querySelector('[data-testid="mktg-agent-run-version-chips"]')).toBeNull();
    });

    it.each(['project', 'subject'])('clears a stale %s destination when retry runs before the context effect', async (change) => {
      await configure('browser', target.agentId);
      await fill();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      complete();
      await fixture.whenStable();
      expect(component['navigation']()?.revisionId).toBeTruthy();
      if (change === 'project') activeContext.set(PROJECT_2);
      else userSignal.update((user) => (user ? { ...user, sub: 'synthetic-other-subject' } : user));
      component['onRetryHandoff']();
      expect(component['navigation']()).toBeNull();
      expect(component['navigating']()).toBe(false);
      expect(component['phase']()).toBe('form');
      expect(component['errorText']()).toContain('project or identity changed');
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
      await fixture.whenStable();
    });

    it.each(['project', 'null-context', 'subject'])('discards a pending token on %s change and ignores late navigation rejection', async (change) => {
      await configure('browser', target.agentId);
      await fill();
      let finish: (opened: boolean) => void = () => undefined;
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          })
      );
      complete();
      await fixture.whenStable();
      expect(component['navigation']()?.revisionId).toBeTruthy();
      if (change === 'subject') userSignal.update((user) => (user ? { ...user, sub: 'synthetic-other-subject' } : user));
      else activeContext.set(change === 'project' ? PROJECT_2 : null);
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      finish(false);
      await fixture.whenStable();
      expect(component['navigation']()).toBeNull();
      expect(component['errorText']()).toBe('');
      component['onRetryHandoff']();
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(generate).not.toHaveBeenCalled();
    });
  });

  describe('LFX prefill — applied (fromLfx) vs available (lfxMissing)', () => {
    beforeEach(async () => configure());

    it('fills empty controls from LFX and badges exactly those fields "From LFX"', async () => {
      projects = { 'proj-one': { repository_url: 'https://github.com/one/repo', description: 'One-line description from LFX' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({
        project_name: 'Project One',
        github_url: 'https://github.com/one/repo',
        one_line_description: 'One-line description from LFX',
      });
      expect(fromLfxChip('project_name')).not.toBeNull();
      expect(fromLfxChip('github_url')).not.toBeNull();
      expect(fromLfxChip('one_line_description')).not.toBeNull();
      // The source had a value, so the "not set on LFX" hint must not appear.
      expect(host().textContent).not.toContain('Not set on your LFX project');
    });

    it('shows the missing-prefill hint only when the resolved LFX source is actually empty', async () => {
      projects = { 'proj-one': { repository_url: 'https://github.com/one/repo', description: '' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(fromLfxChip('one_line_description')).toBeNull();
      expect(host().textContent).toContain('Not set on your LFX project');
    });

    it('never marks restored answers "From LFX" nor reads an existing LFX value as missing', async () => {
      // The stored run's answers restore BEFORE the project lookup resolves —
      // the LFX description exists but is not applied over them.
      storedRuns = {
        'proj-1': storedRun('proj-1', '# Doc', { project_name: 'My Name', github_url: 'https://github.com/mine', one_line_description: 'My own words' }),
      };
      projects = { 'proj-one': { repository_url: 'https://github.com/one/repo', description: 'One-line description from LFX' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      await fixture.whenStable();

      // Restored answers stay untouched, carry no "From LFX" chip…
      expect(component['intakeForm'].getRawValue()).toMatchObject({ one_line_description: 'My own words' });
      expect(fromLfxChip('project_name')).toBeNull();
      expect(fromLfxChip('one_line_description')).toBeNull();
      // …and the available-but-unapplied LFX value must NOT read as missing.
      expect(host().textContent).not.toContain('Not set on your LFX project');
    });
  });

  /**
   * A live demo hit the worst version of this: the repo URL was typed into the
   * Brand Kit intake, LFX had no `repository_url` for the project, and the
   * Message Foundation form then asked for it again with an empty box. The
   * marketplace must not re-ask what the user already answered — and must be
   * honest about where a reused value came from, because calling it "From LFX"
   * would claim LFX knows something it does not.
   */
  describe('prior-answer prefill — never re-ask what another agent already collected', () => {
    beforeEach(async () => configure());

    it('fills a field LFX has nothing for from the user’s earlier answer to another agent', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { github_url: { value: 'https://github.com/example-org/example-repo', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({ github_url: 'https://github.com/example-org/example-repo' });
    });

    it('labels a reused answer with the run it came from — never "From LFX"', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { github_url: { value: 'https://github.com/example-org/example-repo', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(priorRunChip('github_url')?.textContent).toContain('From your Messaging framework run');
      expect(fromLfxChip('github_url')).toBeNull();
    });

    it('lets LFX win: a value LFX HAS is never replaced by an older answer, and keeps the "From LFX" chip', async () => {
      projects = { 'proj-one': { repository_url: 'https://github.com/lfx/from-lfx', description: 'From LFX' } };
      rememberedAnswers = {
        'proj-1': { github_url: { value: 'https://github.com/example-org/older-answer', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({ github_url: 'https://github.com/lfx/from-lfx' });
      expect(fromLfxChip('github_url')).not.toBeNull();
      expect(priorRunChip('github_url')).toBeNull();
    });

    it('never overwrites a restored answer, and re-offers this agent’s OWN answers without a provenance chip', async () => {
      // A stored run is pruned after 24h while the answer memory lives 30 days,
      // so from day two the memory is the ONLY surviving copy of this agent's
      // own answers — skipping them outright would re-ask the user. The chip is
      // what gets suppressed: "From your Brand Kit run" on the Brand Kit form
      // would be nonsense.
      storedRuns = { 'proj-1': storedRun('proj-1', '# Doc', { project_name: 'Restored Name' }) };
      rememberedAnswers = {
        'proj-1': {
          project_name: { value: 'Reused Name', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' },
          voice_adjectives: { value: 'confident, technical', agentId: SHELL_AGENT.id, savedAt: '2026-08-20T00:00:00.000Z' },
        },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({ project_name: 'Restored Name', voice_adjectives: 'confident, technical' });
      expect(priorRunChip('project_name')).toBeNull();
      expect(priorRunChip('voice_adjectives')).toBeNull();
    });

    it('suppresses the LFX-empty hint for the agent’s OWN remembered answer too, chip or no chip', async () => {
      // Own-agent fills carry no provenance chip, so the hint has to be
      // suppressed on the fill itself — otherwise the form tells the user to
      // describe their project right next to the description it just filled.
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { one_line_description: { value: 'A runtime for agents.', agentId: SHELL_AGENT.id, savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({ one_line_description: 'A runtime for agents.' });
      expect(priorRunChip('one_line_description')).toBeNull();
      expect(host().textContent).not.toContain('Not set on your LFX project');
    });

    it('suppresses the "not set on your LFX project" hint when a prior answer filled the field instead', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { one_line_description: { value: 'A runtime for agents.', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].getRawValue()).toMatchObject({ one_line_description: 'A runtime for agents.' });
      expect(priorRunChip('one_line_description')).not.toBeNull();
      expect(host().textContent).not.toContain('Not set on your LFX project');
    });

    /**
     * A chip is a claim about the value in the box, so it has to be withdrawn
     * when the value goes. Clearing a reused repo URL used to leave "From your
     * Message Foundation run" beside an empty control — and, worse, the fill it
     * recorded kept suppressing the LFX-empty hint that was true again.
     */
    it('withdraws the reused-answer chip once the user clears the value it filled', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { github_url: { value: 'https://github.com/example-org/example-repo', agentId: 'foundation-setup', savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(priorRunChip('github_url')).not.toBeNull();

      component['intakeForm'].controls['github_url'].setValue('');
      await fixture.whenStable();

      expect(priorRunChip('github_url')).toBeNull();
    });

    it('brings the LFX-empty hint back when the answer it stood down for is cleared', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      rememberedAnswers = {
        'proj-1': { one_line_description: { value: 'A runtime for agents.', agentId: SHELL_AGENT.id, savedAt: '2026-08-20T00:00:00.000Z' } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(host().textContent).not.toContain('Not set on your LFX project');

      component['intakeForm'].controls['one_line_description'].setValue('');
      await fixture.whenStable();

      // LFX still has nothing and the box is empty again — the hint is the honest state.
      expect(host().textContent).toContain('Not set on your LFX project');
    });

    it('stops calling a value "From LFX" once the user has typed over it', async () => {
      projects = { 'proj-one': { repository_url: 'https://github.com/one/repo', description: 'One-line description from LFX' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(fromLfxChip('github_url')).not.toBeNull();

      component['intakeForm'].controls['github_url'].setValue('https://github.com/mine/own-repo');
      await fixture.whenStable();

      expect(fromLfxChip('github_url')).toBeNull();
      // The other fields are untouched, so their provenance stands.
      expect(fromLfxChip('one_line_description')).not.toBeNull();
    });

    it('renders NO provenance chip at all when the LFX source resolves empty and nothing else fills the field', async () => {
      projects = { 'proj-one': { repository_url: '', description: '' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      // An empty prefill source must never be dressed up as "From LFX".
      expect(fromLfxChip('github_url')).toBeNull();
      expect(priorRunChip('github_url')).toBeNull();
      expect(component['intakeForm'].getRawValue()).toMatchObject({ github_url: '' });
    });

    it('re-announces the project’s documents when a late persistence retry lands the server copy', async () => {
      // Dependency resolution prefers the SERVER copy over any browser-stored
      // run, so a document announced while the write was still failing would
      // leave consumers on the previous server version until a page reload.
      dependencyDocs = {};
      const progress: MktgGenerateProgress[] = [
        { type: 'submitted' },
        mktgRunProgressFixture('document', storedRun('proj-1', '# Kit v2', { project_name: 'TestOrbit' }), 1),
        mktgRunProgressFixture('persisted', null, 1),
      ];
      generate.mockImplementation(() => from(progress));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const [key, control] of Object.entries(component['intakeForm'].controls)) {
        control.setValue(key === 'github_url' ? 'https://github.com/example-org/example-repo' : `answer for ${key}`);
      }

      component['onSubmit']();
      await fixture.whenStable();

      // Once for the document, once for the server copy catching up.
      expect(notifyDocumentsChanged.mock.calls.filter(([uid]) => uid === 'proj-1')).toHaveLength(2);
    });

    it('records the submitted answers so the NEXT agent can reuse them', async () => {
      dependencyDocs = {};
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const [key, control] of Object.entries(component['intakeForm'].controls)) {
        // github_url carries a blocking format rule — a placeholder there
        // would refuse the submission this test is about.
        control.setValue(key === 'github_url' ? 'https://github.com/example-org/example-repo' : `answer for ${key}`);
      }

      component['onSubmit']();

      expect(rememberAnswers).toHaveBeenCalledWith(
        'proj-1',
        SHELL_AGENT.id,
        expect.objectContaining({ github_url: 'https://github.com/example-org/example-repo', project_name: 'answer for project_name' })
      );
    });
  });

  describe('full width with a side margin — no inner max-width cap on the form or the result', () => {
    beforeEach(async () => configure());

    it('lets the form span the page container with a healthy margin', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      const form = query('mktg-agent-run-form');
      expect(form?.className).toContain('w-full');
      expect(form?.className).toContain('px-6');
      expect(form?.className).not.toMatch(/max-w-/);
    });
  });

  describe('textarea field styling — full-width, never collapsed', () => {
    beforeEach(async () => configure());

    it('renders every intake textarea with the full-width field classes (w-full, min-height, resize-y)', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      const textareas = Array.from(host().querySelectorAll<HTMLTextAreaElement>('textarea[data-test^="mktg-intake-"]'));
      expect(textareas.length).toBeGreaterThan(0);
      for (const textarea of textareas) {
        expect(textarea.classList.contains('w-full')).toBe(true);
        expect(textarea.classList.contains('min-h-20')).toBe(true);
        expect(textarea.classList.contains('resize-y')).toBe(true);
      }
    });
  });

  describe('resetForContext — an active-context switch never bleeds state across projects', () => {
    beforeEach(async () => configure());

    it('cancels on A to null and reinitializes the same A without automatically resubmitting', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      for (const field of SHELL_INTAKE.fields) {
        component['intakeForm'].controls[field.key].setValue(
          field.format === 'github-url' ? 'https://github.com/synthetic-org/synthetic-orbit' : 'Synthetic answer'
        );
      }
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress);
      component['onSubmit']();
      await fixture.whenStable();
      expect(progress.observed).toBe(true);
      expect(component['phase']()).toBe('running');
      activeContext.set(null);
      await fixture.whenStable();
      expect(progress.observed).toBe(false);
      expect(component['activeRequest']).toBeNull();
      expect(component['navigation']()).toBeNull();
      expect(component['phase']()).toBe('form');
      expect(component['writingStretch']()).toBe(false);
      loadRun.mockClear();
      getProject.mockClear();
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(loadRun).toHaveBeenCalledWith(PROJECT_1.uid, SHELL_AGENT.id);
      expect(getProject).toHaveBeenCalledWith(PROJECT_1.slug, false);
      expect(component['intakeForm'].controls['project_name'].value).toBe(PROJECT_1.name);
      expect(component['phase']()).toBe('form');
      expect(query('mktg-agent-run-form')).not.toBeNull();
      expect(generate).toHaveBeenCalledTimes(1);
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it('restores the stored run for the active project and resets fully when switching to a project without one', async () => {
      storedRuns = { 'proj-1': storedRun('proj-1', '# Doc', { project_name: 'Stored Name' }) };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      // Restored history fills the intake; the result belongs on the asset page.
      expect(query('mktg-agent-run-result')).toBeNull();
      expect(query('mktg-agent-run-form')).not.toBeNull();
      expect(component['intakeForm'].getRawValue()).toMatchObject({ project_name: 'Stored Name' });

      // Project 2 has no stored run — back to a clean form, no leaked answers,
      // only its own prefill.
      activeContext.set(PROJECT_2);
      await fixture.whenStable();

      expect(loadRun).toHaveBeenCalledWith('proj-2', SHELL_AGENT.id);
      expect(query('mktg-agent-run-result')).toBeNull();
      expect(query('mktg-agent-run-form')).not.toBeNull();
      expect(component['intakeForm'].getRawValue()).toMatchObject({ project_name: 'Project Two' });
      expect(fromLfxChip('project_name')).not.toBeNull();
    });
  });

  /**
   * The Brand Kit's `github_url` rule differs from the README-fed intakes'
   * (hand test, 2026-10-12): its answer reaches the agent as text and no
   * README is fetched from it, so a GitHub organization URL is a usable
   * answer to "the project's GitHub repo or README". Only a value that is not a
   * GitHub URL at all is refused. The ICP block below keeps refusing the
   * same account URL, because its BFF needs a repository README.
   */
  describe('Brand Kit — the logo files and the kit', () => {
    /** The approved current framework returned by the Brand Kit's sidecar read. */
    const latestFramework: MktgDependencyDocument = {
      agentId: 'foundation-setup',
      source: 'server',
      version: 2,
      document: '# Project One Messaging Framework',
      storedAt: '2026-10-17T09:00:00.000Z',
      sidecar: {
        contract: 'messaging-document-output/v1',
        fields: { 'md.tagline': { value: 'Open standards for orbital computing', source: 'Site', status: 'approved' } },
      },
    };

    beforeEach(async () => configure('browser', 'brand-kit'));

    it('reads the intake intro, naming the PDF the kit downloads as, under the form title', async () => {
      const intake = MKTG_AGENT_INTAKES['brand-kit'];
      if (!intake) throw new Error('The Brand Kit intake is in the catalog');
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const intro = query('mktg-agent-run-form-intro')?.textContent?.trim();
      expect(intro).toBe(intake.intro);
      expect(intro).toContain('downloads as a 16-page PDF');
    });

    it('asks for the project, the website, the brand page and notes, offers the logo-files section, and submits the files with the form', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(host().textContent).toContain('Your project’s approved Messaging Framework is attached automatically');
      expect(Object.keys(component['intakeForm'].controls)).toEqual(['project_name', 'website_url', 'brand_page_url', 'notes']);
      expect(fixture.debugElement.query(By.directive(MktgIntakeLogoFilesComponent))).not.toBeNull();
      expect(query('mktg-intake-documents')).toBeNull();
      // The page spans the whole width: the result is laid out as pages.
      expect(query('mktg-agent-run-page')?.className).toContain('w-full');
      expect(query('mktg-agent-run-page')?.className).not.toContain('container');

      component['intakeForm'].controls['website_url'].setValue('none');
      await fixture.whenStable();
      expect(fieldError('website_url')?.textContent).toContain('https://');
      expect(component['submitDisabled']()).toBe(true);

      component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      component['logoFiles'].set([{ id: 'svg-1', file: { name: 'logo.svg', text: '<svg/>' }, badge: 'SVG', status: '1 KB, sent as text' }]);
      component['logoFilesBusy'].set(true);
      expect(component['submitDisabled']()).toBe(true);
      component['logoFilesBusy'].set(false);
      await fixture.whenStable();
      expect(component['submitDisabled']()).toBe(false);

      component['onSubmit']();
      await fixture.whenStable();
      const request = generate.mock.calls[0][0] as MktgGenerateRequest;
      // The approved current framework goes with the form, as its JSON.
      expect(request.answers).toEqual({
        project_name: 'Project One',
        website_url: 'https://one.example.org',
        messaging_framework: JSON.stringify(latestFramework.sidecar),
      });
      expect(request.logoFiles).toEqual([{ name: 'logo.svg', text: '<svg/>' }]);
    });

    it('fills the website from the LFX project, marked From LFX and editable, like the framework intake', async () => {
      projects = { 'proj-one': { repository_url: '', website_url: 'https://one.example.org', description: '' } };
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].controls['website_url'].value).toBe('https://one.example.org');
      expect(fromLfxChip('website_url')).not.toBeNull();
      expect(fieldError('website_url')).toBeNull();

      component['intakeForm'].controls['website_url'].setValue('https://www.one.example.org');
      await fixture.whenStable();
      expect(fromLfxChip('website_url')).toBeNull();
    });

    it('drops a logo file still being read when the project changes — the old project’s artwork never lands on the new form', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const section = fixture.debugElement.query(By.directive(MktgIntakeLogoFilesComponent)).componentInstance as MktgIntakeLogoFilesComponent;
      const cancelReads = vi.spyOn(section, 'cancelReads');

      activeContext.set(PROJECT_2);
      await fixture.whenStable();

      expect(cancelReads).toHaveBeenCalled();
    });

    it('shows the live feed, then the questions, on their own — no document title, status chip or kit until there is a kit', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      await fixture.whenStable();
      const questions = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(
        concat(
          from<MktgGenerateProgress[]>([
            { type: 'submitted' },
            {
              type: 'activity',
              activity: [{ id: 'step-1', kind: 'reading', label: 'Inspecting the logo files', status: 'running', startedAt: '2026-10-18T08:00:00Z' }],
            },
          ]),
          questions
        )
      );

      component['onSubmit']();
      await fixture.whenStable();

      expect(component['phase']()).toBe('running');
      expect(query('mktg-agent-run-live')?.querySelector('[data-testid="mktg-run-activity-step-step-1"]')?.textContent).toContain('Inspecting the logo files');
      expect(query('mktg-agent-run-doc-title')).toBeNull();
      expect(query('mktg-agent-run-doc-status')).toBeNull();
      expect(query('mktg-agent-run-brand-kit')).toBeNull();
      expect(query('mktg-agent-run-result')).toBeNull();

      questions.next({
        type: 'questions',
        pending: {
          attempt: { session: { agentId: 'brand-kit', sessionId: 'sess-bk', ownerToken: 'token-bk' }, priorVersion: 0 },
          questionsId: 'bk123456',
          questions: [
            { key: 'colors', label: 'Colors', question: 'Which colours are the brand’s?', why: 'The CSS names none.', suggestedAnswer: '#F37625', basis: [] },
          ],
        },
      });
      await fixture.whenStable();

      expect(component['phase']()).toBe('questions');
      expect(query('mktg-agent-run-questions')).not.toBeNull();
      expect(query('mktg-agent-run-live')).toBeNull();
      expect(query('mktg-agent-run-doc-title')).toBeNull();
      expect(query('mktg-agent-run-brand-kit')).toBeNull();
    });

    it('attaches a framework stored as JSON — the envelope the BFF serves, the framework under `content` — and submits it as is', async () => {
      const jsonFramework: MktgDependencyDocument = {
        agentId: 'foundation-setup',
        source: 'server',
        version: 3,
        document: JSON.stringify({
          mf: { positioning: 'For platform teams.', tagline: 'Release, open.' },
          icp: [],
          mh: { umbrella: 'For platform teams.', line: 'Release, open.' },
          nums: [],
        }),
        storedAt: '2026-10-18T09:00:00.000Z',
        sidecar: {
          contract: 'messaging-framework-output/v1',
          content: {
            mf: { positioning: 'For platform teams.', tagline: 'Release, open.' },
            icp: [],
            mh: { umbrella: 'For platform teams.', line: 'Release, open.' },
            nums: [],
          },
          report: { sources_read: [], sources_failed: [], gaps: [], notes: '' },
        },
      };
      dependencyDocs = { 'proj-1:foundation-setup': jsonFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      await fixture.whenStable();

      expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent?.replace(/\s+/g, ' ')).toContain('Uses the approved messaging framework · v3');
      expect(query('mktg-agent-run-missing-dependency')).toBeNull();
      expect(component['submitDisabled']()).toBe(false);

      component['onSubmit']();
      await fixture.whenStable();

      expect((generate.mock.calls[0][0] as MktgGenerateRequest).answers['messaging_framework']).toBe(JSON.stringify(jsonFramework.sidecar));
    });

    describe('the approved messaging framework — the framework is approved before the kit', () => {
      const fillRequired = (): void => {
        component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      };

      it('resolves the server’s approved framework with its sidecar, never this browser’s run', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        expect(resolveDependencies).toHaveBeenCalledWith('proj-1', ['foundation-setup'], ['foundation-setup']);
      });

      it('names the approved attached revision and links to its page without a framework form field', async () => {
        const router = TestBed.inject(Router);
        const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
        dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        const chip = query('mktg-agent-run-attachment-foundation-setup');
        expect(chip?.textContent?.replace(/\s+/g, ' ')).toContain('Uses the approved messaging framework · v2 · 17 Oct');
        expect(chip?.textContent).toContain('approved');
        expect(host().querySelector('[data-test="mktg-intake-messaging_framework"]')).toBeNull();
        expect(query('mktg-agent-run-missing-dependency')).toBeNull();
        expect(query('mktg-agent-run-missing-dependency-link')).toBeNull();

        (chip as HTMLButtonElement | null)?.click();

        expect(navigate).toHaveBeenCalledWith(['..', 'foundation-setup'], expect.objectContaining({ queryParams: { project: PROJECT_1.slug } }));
      });

      it.each(['none stored', 'stored but unapproved'])('requires approval when the framework is %s', async () => {
        const router = TestBed.inject(Router);
        const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        expect(component['submitDisabled']()).toBe(true);
        expect(query('mktg-agent-run-submit-button')?.querySelector('button')?.disabled).toBe(false);
        expect(component['submitReason']()).toContain('Approve');
        expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain(
          'Approve a messaging framework first — the Brand Kit builds on the approved one'
        );
        expect(query('mktg-agent-run-attachment-foundation-setup')).toBeNull();
        const link = query('mktg-agent-run-missing-dependency-link');
        expect(link?.textContent).toContain('Open the Messaging Framework page');

        link?.querySelector('button')?.click();

        expect(navigate).toHaveBeenCalledWith(['..', 'foundation-setup'], expect.objectContaining({ queryParams: { project: PROJECT_1.slug } }));
        component['onSubmit']();
        expect(generate).not.toHaveBeenCalled();
      });

      /**
       * The latest revision exists but the agent can read no voice from it
       * — the same rule the BFF validator applies, so the page stops here
       * instead of submitting a run that would 400 on every retry.
       */
      const expectIncompleteFrameworkStop = (): void => {
        expect(component['submitDisabled']()).toBe(true);
        expect(query('mktg-agent-run-submit-button')?.querySelector('button')?.disabled).toBe(false);
        expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain(
          'The messaging framework has no positioning or tagline yet — finish it first.'
        );
        expect(query('mktg-agent-run-missing-dependency')?.textContent).not.toContain('Approve a messaging framework first');
        expect(query('mktg-agent-run-missing-dependency-link')?.textContent).toContain('Open the Messaging Framework page');
        expect(query('mktg-agent-run-attachment-foundation-setup')).toBeNull();
        component['onSubmit']();
        expect(generate).not.toHaveBeenCalled();
      };

      it('stops with "no positioning or tagline yet — finish it first" when the latest revision has both voice fields still tbd', async () => {
        const tbd = { value: 'Needs input', source: 'Asked', status: 'tbd' };
        dependencyDocs = {
          'proj-1:foundation-setup': {
            ...latestFramework,
            sidecar: { contract: 'messaging-document-output/v1', fields: { 'md.positioning': tbd, 'md.tagline': tbd } },
          },
        };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        expectIncompleteFrameworkStop();
      });

      it('stops the same way when the approved revision carries no sidecar at all (a legacy revision)', async () => {
        dependencyDocs = {
          'proj-1:foundation-setup': {
            agentId: latestFramework.agentId,
            source: latestFramework.source,
            version: latestFramework.version,
            document: latestFramework.document,
            storedAt: latestFramework.storedAt,
          },
        };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        expectIncompleteFrameworkStop();
      });

      const unreachable = () => throwError(() => new HttpErrorResponse({ status: 503 }));
      const visible = () => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });

      it('shows one grey line and no button while the check cannot reach the server, then lands by itself', async () => {
        visible();
        const again = new Subject<Record<string, MktgDependencyDocument | null>>();
        resolveDependencies.mockReturnValueOnce(unreachable()).mockReturnValueOnce(again.asObservable());
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        const line = query('mktg-agent-run-dependency-retrying');
        expect(line?.textContent?.trim()).toBe(MKTG_POLL_RETRYING_TEXT);
        expect(line?.getAttribute('role')).toBe('status');
        expect(component['submitDisabled']()).toBe(true);
        expect(component['dependencyCheckFailed']()).toBe(false);
        expect(query('mktg-agent-run-missing-dependency')).toBeNull();
        expect(query('mktg-agent-run-dependency-retry')).toBeNull();
        expect(host().textContent).not.toContain('Try again');

        again.next({ 'foundation-setup': latestFramework });
        again.complete();
        await fixture.whenStable();

        expect(resolveDependencies).toHaveBeenCalledTimes(2);
        expect(query('mktg-agent-run-dependency-retrying')).toBeNull();
        expect(query('mktg-agent-run-missing-dependency')).toBeNull();
        expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent).toContain('messaging framework · v2');
        expect(component['submitDisabled']()).toBe(false);
      });

      it('shows a final refusal as one red line that names the document, with no Retry and no approval guidance', async () => {
        resolveDependencies.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        expect(component['submitDisabled']()).toBe(true);
        expect(component['dependencyCheckFailed']()).toBe(true);
        expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain('The project’s Messaging Framework is not available.');
        expect(query('mktg-agent-run-missing-dependency')?.textContent).not.toContain('Approve a messaging framework first');
        expect(query('mktg-agent-run-dependency-retrying')).toBeNull();
        expect(query('mktg-agent-run-dependency-retry')).toBeNull();
        expect(query('mktg-agent-run-missing-dependency-link')).toBeNull();
        expect(resolveDependencies).toHaveBeenCalledTimes(1);
      });

      it('drops a check still trying when the project changes, so it cannot land on the new project', async () => {
        visible();
        const again = new Subject<Record<string, MktgDependencyDocument | null>>();
        resolveDependencies.mockReturnValueOnce(unreachable()).mockReturnValueOnce(again.asObservable());
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        expect(again.observed).toBe(true);

        dependencyDocs = { 'proj-2:foundation-setup': latestFramework };
        activeContext.set(PROJECT_2);
        await fixture.whenStable();

        expect(again.observed).toBe(false);
        expect(component['dependencyRetrying']()).toBe(false);
        expect(component['dependencyCheckFailed']()).toBe(false);
        expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent).toContain('messaging framework · v2');
      });

      it('says a submit could not reach the server, starts no run, and clears the line once the check lands by itself', async () => {
        visible();
        dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();
        const again = new Subject<Record<string, MktgDependencyDocument | null>>();
        resolveDependencies.mockReturnValueOnce(unreachable()).mockReturnValueOnce(again.asObservable());

        component['onSubmit']();
        await fixture.whenStable();

        expect(generate).not.toHaveBeenCalled();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain(MKTG_RUN_UNREACHABLE_TEXT);
        expect(query('mktg-agent-run-dependency-retrying')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
        expect(query('mktg-agent-run-dependency-retry')).toBeNull();
        expect(component['submitDisabled']()).toBe(true);

        again.next({ 'foundation-setup': latestFramework });
        again.complete();
        await fixture.whenStable();

        expect(query('mktg-agent-run-error')).toBeNull();
        expect(query('mktg-agent-run-dependency-retrying')).toBeNull();
        expect(component['submitDisabled']()).toBe(false);
      });

      it('reports a check refused at submit time as such, not as a failed run', async () => {
        dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();
        resolveDependencies.mockReturnValueOnce(throwError(() => new Error('The approved document has no supported attachment reading.')));

        component['onSubmit']();
        await fixture.whenStable();

        expect(generate).not.toHaveBeenCalled();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain('The project’s Messaging Framework is not available.');
        expect(query('mktg-agent-run-dependency-retry')).toBeNull();
      });

      it('stays disabled, with no note, while the framework is still resolving', async () => {
        resolveDependencies.mockReturnValueOnce(new Subject<Record<string, MktgDependencyDocument | null>>().asObservable());
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();

        expect(component['submitDisabled']()).toBe(true);
        expect(query('mktg-agent-run-missing-dependency')).toBeNull();
      });

      it('aborts the submit honestly when the revision is gone by submit time', async () => {
        dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();
        dependencyDocs = {};

        component['onSubmit']();
        await fixture.whenStable();

        expect(generate).not.toHaveBeenCalled();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain('Approve a messaging framework first');
      });

      it('shows the agent’s refusal reply as the run’s outcome — back on the form, nothing stored — should the agent still refuse', async () => {
        dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        await fixture.whenStable();
        generate.mockReturnValue(
          from<MktgGenerateProgress[]>([
            { type: 'submitted' },
            {
              type: 'refused',
              reply:
                'The Brand Kit request for Project One has no approved messaging framework attached, so this run was not started: nothing was read, inspected or built.',
            },
          ])
        );

        component['onSubmit']();
        await fixture.whenStable();

        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain('this run was not started');
        expect(query('mktg-agent-run-result')).toBeNull();
        expect(component['activeRequest']).toBeNull();
        expect(component['intakeForm'].controls['website_url'].value).toBe('https://one.example.org');
      });
    });
  });

  describe('Boilerplates — a short form, the run, the questions, landing on the Boilerplates view', () => {
    /** The project's latest stored messaging framework revision as the sidecar read rebuilds it: the envelope with the content back under `content`. */
    const latestFramework: MktgDependencyDocument = {
      agentId: 'foundation-setup',
      source: 'server',
      version: 3,
      document: '# Project One Messaging framework',
      storedAt: '2026-10-18T09:00:00.000Z',
      sidecar: {
        contract: 'messaging-framework-output/v1',
        version: 1,
        content: {
          mf: { positioning: 'The open service mesh.', tagline: 'Mesh, open.' },
          icp: [],
          mh: { umbrella: 'Open mesh', line: 'Mesh, open.' },
          nums: [],
        },
      },
    };
    const BOILERPLATES: MktgRunAsset = {
      kind: 'boilerplates',
      mode: 'draft',
      content: {
        bp: [
          { l: 'One-liner', max: 15, t: 'Project One is the open service mesh.' },
          { l: '25 words', max: 25, t: 'Project One, a Linux Foundation project, is the open service mesh.' },
          { l: '50 words', max: 50, t: 'Project One, a Linux Foundation project, is the open service mesh for platform teams.' },
          { l: '100 words', max: 100, t: 'Project One, a Linux Foundation project, is the open service mesh. Learn more at one.example.org.' },
        ],
      },
      report: { sources_read: ['https://one.example.org'], sources_failed: [], gaps: ['The launch year is not stated.'], notes: '' },
      checks: { word_counts: [7, 11, 14, 16], findings: [] },
    };

    beforeEach(async () => configure('browser', 'boilerplates'));

    it('asks only for the project name, the website and notes — both prefilled from LFX — and spans the full width', async () => {
      projects = { 'proj-one': { repository_url: '', website_url: 'https://one.example.org', description: '' } };
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(Object.keys(component['intakeForm'].controls)).toEqual(['project_name', 'website_url', 'notes']);
      expect(component['intakeForm'].controls['project_name'].value).toBe('Project One');
      expect(component['intakeForm'].controls['website_url'].value).toBe('https://one.example.org');
      expect(fromLfxChip('project_name')).not.toBeNull();
      expect(fromLfxChip('website_url')).not.toBeNull();
      expect(query('mktg-agent-run-form-title')?.textContent).toContain('Write the Project One Boilerplates');
      expect(host().querySelector('[data-test="mktg-intake-messaging_framework"]')).toBeNull();
      expect(query('mktg-agent-run-page')?.className).toContain('w-full');
      expect(query('mktg-agent-run-page')?.className).not.toContain('container');
      // Nothing a user reads names the author of the reference material.
      expect(host().textContent).not.toMatch(/\bPaul\b/);
    });

    it('attaches the latest messaging framework, says so with its version, and submits it with the form and the project', async () => {
      projects = { 'proj-one': { repository_url: '', website_url: 'https://one.example.org', description: '' } };
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(resolveDependencies).toHaveBeenCalledWith('proj-1', ['foundation-setup'], ['foundation-setup']);
      expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent?.replace(/\s+/g, ' ')).toContain(
        'Uses the approved messaging framework · v3 · 18 Oct'
      );
      expect(component['submitDisabled']()).toBe(false);

      component['onSubmit']();
      await fixture.whenStable();

      const request = generate.mock.calls[0][0] as MktgGenerateRequest;
      expect(request.intake).toBe(MKTG_AGENT_INTAKES['boilerplates']);
      expect(request.projectUid).toBe('proj-1');
      expect(request.answers).toEqual({
        project_name: 'Project One',
        website_url: 'https://one.example.org',
        messaging_framework: JSON.stringify(latestFramework.sidecar),
      });
    });

    it('cannot run without a framework: Run is disabled, the page says to run the framework first and links to it', async () => {
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain('Approve the messaging framework in Documents first');
      const link = query('mktg-agent-run-missing-dependency-link');
      expect(link?.textContent).toContain('Open the Messaging Framework page');
      link?.querySelector('button')?.click();
      expect(navigate).toHaveBeenCalledWith(['..', 'foundation-setup'], expect.objectContaining({ queryParams: { project: PROJECT_1.slug } }));
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();
    });

    it('stops on a latest revision that is not a framework (a legacy Messaging Document), with the link, instead of a run that would fail', async () => {
      dependencyDocs = {
        'proj-1:foundation-setup': {
          ...latestFramework,
          sidecar: { contract: 'messaging-document-output/v1', fields: { 'md.tagline': { value: 'Mesh, open.', source: 'Site', status: 'approved' } } },
        },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain(
        'The approved messaging framework could not be read — generate and approve a new revision in Documents first.'
      );
      expect(query('mktg-agent-run-missing-dependency-link')?.textContent).toContain('Open the Messaging Framework page');
      expect(query('mktg-agent-run-attachment-foundation-setup')).toBeNull();
    });

    it('shows the live feed alone while the agent works, then lands on the Boilerplates view', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': latestFramework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress.asObservable());

      component['onSubmit']();
      progress.next({ type: 'submitted' });
      await fixture.whenStable();
      expect(query('mktg-agent-run-live')).not.toBeNull();
      expect(query('mktg-boilerplates-view')).toBeNull();

      vi.useFakeTimers();
      try {
        progress.next(
          mktgRunProgressFixture(
            'document',
            {
              agentId: 'boilerplates',
              projectUid: 'proj-1',
              sessionId: 'sess-bp',
              ownerToken: 'token-bp',
              answers: {},
              versions: [
                {
                  version: 1,
                  document: '',
                  asset: BOILERPLATES,
                  createdAt: '2026-10-19T09:00:00.000Z',
                  documentLocation: { agentKey: 'boilerplates', documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` },
                },
              ],
              savedAt: '2026-10-19T09:00:00.000Z',
            },
            1
          )
        );
        vi.advanceTimersByTime(600);
      } finally {
        vi.useRealTimers();
      }
      await fixture.whenStable();

      expect(query('mktg-agent-run-result')).toBeNull();
      expect(query('mktg-boilerplates-view')).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['..', 'documents', 'boilerplates', 'living'], expect.anything());
      expect(notifyDocumentsChanged).toHaveBeenCalledWith('proj-1');
    });
  });

  describe('github_url format rule — an organization URL is a usable answer', () => {
    beforeEach(async () => configure());

    const fillAll = (githubUrl: string): void => {
      for (const [key, control] of Object.entries(component['intakeForm'].controls)) {
        control.setValue(key === 'github_url' ? githubUrl : `answer for ${key}`);
      }
    };

    it('accepts an organization URL and submits it as answered', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      fillAll('https://github.com/opensearch-project');
      await fixture.whenStable();

      expect(fieldError('github_url')).toBeNull();
      expect(component['submitDisabled']()).toBe(false);
      component['onSubmit']();
      expect(generate).toHaveBeenCalledTimes(1);
      expect((generate.mock.calls[0][0] as MktgGenerateRequest).answers).toMatchObject({ github_url: 'https://github.com/opensearch-project' });
    });

    it('still blocks a URL that is not a GitHub URL at all, offering both shapes', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      fillAll('https://gitlab.com/example-org/example-repo');
      await fixture.whenStable();

      expect(fieldError('github_url')?.textContent).toContain('doesn’t look like a GitHub URL');
      expect(fieldError('github_url')?.textContent).toContain('https://github.com/org/repo or https://github.com/org');
      expect(component['submitDisabled']()).toBe(true);
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();
    });
  });

  describe('Messaging Framework — the intake form, the run on the asset view, the questions', () => {
    const fillRequired = (): void => {
      component['intakeForm'].controls['project_name'].setValue('TestOrbit');
    };
    const giveSource = (): void => {
      component['intakeForm'].controls['website_url'].setValue('https://testorbit.example.org');
    };
    const submitted = (): MktgGenerateRequest => generate.mock.calls[0][0] as MktgGenerateRequest;
    const QUESTIONS = [
      {
        key: 'ranked-goals',
        label: 'Ranked goals',
        question: 'Which goals matter most this year?',
        why: 'The site lists no plan.',
        suggestedAnswer: 'Adoption first.',
        basis: ['https://testorbit.example.org/about', 'inferred'],
      },
      { key: 'words-to-avoid', label: 'Words to avoid', question: 'Which words should the framework avoid?', why: '', suggestedAnswer: '', basis: [] },
    ];
    const pendingQuestions = (): MktgRunQuestionsPending => ({
      attempt: { session: { agentId: 'foundation-setup', sessionId: 'sess-mf', ownerToken: 'token-mf' }, priorVersion: 0 },
      questionsId: 'abc12345',
      questions: QUESTIONS,
    });
    const pair = (a: string, b: string): [string, string] => [a, b];
    /** A framework as the result endpoint returns it: the run's asset. */
    const ASSET: MktgRunAsset = {
      kind: 'messaging-framework',
      mode: 'draft',
      content: {
        mf: {
          vision: 'A vision.',
          mission: 'A mission.',
          positioning: 'For platform teams, TestOrbit is the open release toolkit.',
          tagline: 'Release, open.',
          goals: [
            {
              id: 'adoption',
              n: 1,
              t: 'Adoption',
              vp: 'VP.',
              key: 'Key.',
              proof: [pair('1,200 members', 'Website')],
              bite: 'Adoption in the open',
              icps: ['users'],
            },
          ],
          crosscut: 'Every column grows the audience.',
          say: ['open release'],
          avoid: [pair('synergy', 'working together')],
          anchor: ['Which goal does this serve?'],
          notes: '',
        },
        icp: [
          {
            id: 'users',
            name: 'End users',
            kind: 'Individual',
            who: 'Engineers.',
            goals: ['adoption'],
            need: 'Need.',
            value: 'Value.',
            lead: 'Ship with confidence.',
            proof: [pair('A fact', 'Docs')],
            cta: 'Try it.',
            channels: ['Docs'],
            objection: ['Too early?', null],
            personas: [pair('SRE', 'uptime')],
            basis: 'Website',
          },
        ],
        mh: {
          umbrella: 'Umbrella.',
          line: 'Release, open.',
          pillars: [{ t: 'Open', m: 'Open message.', p: [pair('Fact', 'Web')] }],
          found: 'A Linux Foundation project.',
          aud: [pair('End users', 'Ship with confidence.')],
        },
        nums: [pair('1,200', 'members')],
      },
      report: { sources_read: ['https://testorbit.example.org'], sources_failed: [], gaps: ['No member count.'], notes: '' },
      checks: { findings: [] },
    };
    const assetRun = (versions: MktgRunVersion[]): MktgStoredAgentRun => ({
      agentId: 'foundation-setup',
      projectUid: 'proj-1',
      sessionId: 'sess-mf',
      ownerToken: 'token-mf',
      answers: { project_name: 'TestOrbit', website_url: 'https://testorbit.example.org' },
      versions,
      savedAt: new Date().toISOString(),
    });

    beforeEach(async () => configure('browser', 'foundation-setup'));

    it('warns about a stored Drive source immediately on restore', async () => {
      const stored = assetRun([]);
      stored.answers['website_url'] = 'https://drive.google.com/file/d/synthetic/view';
      storedRuns['proj-1'] = stored;
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-agent-run-link-warning-website_url')?.textContent).toContain(MKTG_INTAKE_LINK_ADVICE.drivePrivate);
      expect(generate).not.toHaveBeenCalled();
    });

    it('warns about Drive sources and duplicate fields without disabling Generate', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const url = 'https://drive.google.com/drive/folders/synthetic';
      component['intakeForm'].patchValue({ project_name: 'Synthetic project', website_url: url, deck_url: url + '/?usp=sharing' });
      await fixture.whenStable();
      expect(query('mktg-agent-run-link-warning-website_url')?.textContent).toContain(MKTG_INTAKE_LINK_ADVICE.driveFolder);
      expect(query('mktg-agent-run-link-warning-deck_url')?.textContent).toContain(MKTG_INTAKE_LINK_ADVICE.duplicate);
      expect(component['submitDisabled']()).toBe(false);
      expect(host().querySelector<HTMLButtonElement>('[data-testid="mktg-agent-run-submit-button"] button')?.disabled).toBe(false);
      expect(component['documentsSection']()?.earlierUrls()).toContain(url);
      component['intakeForm'].patchValue({ website_url: 'https://project.example', deck_url: '' });
      await fixture.whenStable();
      expect(query('mktg-agent-run-link-warning-deck_url')).toBeNull();
    });

    it('renders the guided form: the project, one labelled source field per thing the agent reads, in order, each with its explanation and example; other links and documents in one section', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      const project = query('mktg-agent-run-group-project');
      expect(project?.querySelector('[data-test="mktg-intake-project_name"]')).not.toBeNull();
      expect(project?.querySelector('[data-test="mktg-intake-description"]')).not.toBeNull();
      const sources = query('mktg-agent-run-group-sources');
      const labels = Array.from(sources?.querySelectorAll('label:not(.sr-only)') ?? []).map((label) => label.textContent?.replaceAll('*', '').trim());
      expect(labels).toEqual([
        'Website',
        'GitHub repository or README',
        'Launch press release or announcement',
        'Members or partners page',
        'Projects or products page',
        'Existing deck or pitch',
        'Marketing or strategy plan',
        'Brand page',
      ]);
      for (const key of ['website_url', 'github_url', 'press_release_url', 'members_page_url', 'projects_page_url', 'deck_url', 'plan_url', 'brand_page_url']) {
        const input = sources?.querySelector(`[data-test="mktg-intake-${key}"]`);
        expect(input).not.toBeNull();
        const hint = host().querySelector('#mktg-intake-' + key + '-hint');
        expect(hint?.textContent).toContain(MKTG_DRIVE_SHARING_HINT);
        expect(input?.getAttribute('aria-describedby')).toBe(hint?.id);
        const existing = component['intake']?.fields.find((field) => field.key === key)?.hint;
        if (existing) expect(hint?.textContent).toContain(existing);
      }
      // Each source says what it is for and shows an example value.
      expect(sources?.textContent).toContain('searches the LF press archive itself');
      expect(sources?.querySelector<HTMLInputElement>('[data-test="mktg-intake-members_page_url"]')?.placeholder).toBe('https://aaif.io/members');
      expect(sources?.querySelector<HTMLInputElement>('[data-test="mktg-intake-website_url"]')?.placeholder).toBe('https://aaif.io');
      // The GitHub field (hand test, 18 Oct) sits right after the website, optional, with its own hint.
      expect(sources?.querySelector<HTMLInputElement>('[data-test="mktg-intake-github_url"]')?.placeholder).toBe('https://github.com/…');
      expect(sources?.textContent).toContain('Leave it empty and the agent looks for it itself');
      // The deck and the plan take an upload or a link; the pages take a link only.
      expect(query('mktg-intake-deck_url-upload')).not.toBeNull();
      expect(query('mktg-intake-plan_url-upload')).not.toBeNull();
      expect(query('mktg-intake-members_page_url-upload')).toBeNull();
      // No separate "Other links" list (hand test, 18 Oct): extra links and uploads share one section at the end.
      expect(query('mktg-agent-run-list-links')).toBeNull();
      expect(host().querySelector('[data-test="mktg-intake-links"]')).toBeNull();
      // No notes field and no notes group (hand test, 18 Oct): audiences, goals and words to avoid come up as the agent's gap questions.
      expect(query('mktg-agent-run-group-notes')).toBeNull();
      expect(host().querySelector('[data-test="mktg-intake-notes"]')).toBeNull();
      // The intro says what the agent does with the form and what is optional.
      expect(host().textContent).toContain('Only the website is required');
      // No questions on the form: the agent asks only the gaps afterwards.
      expect(query('mktg-agent-run-group-questions')).toBeNull();
      expect(query('mktg-intake-documents')).not.toBeNull();
      expect(query('mktg-intake-documents')?.textContent).toContain('Other links and documents');
      // Runs first: no Brand Kit chip and no missing-dependency gate.
      expect(query('mktg-agent-run-attachments')).toBeNull();
      expect(query('mktg-agent-run-missing-dependency')).toBeNull();
      expect(host().textContent).not.toContain('Messaging Document');
    });

    it('names no one anywhere the user sees — this is a product, not a proof of concept', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(host().textContent).not.toContain('Paul');
      for (const copy of [MKTG_AGENT_INTAKES, MKTG_AGENTS, MKTG_INTAKE_FORMAT_ERRORS, FOUNDATION_MESSAGE_READ_REASONS]) {
        expect(JSON.stringify(copy)).not.toContain('Paul');
      }
    });

    it('requires the project name and the website — a real page, never "none" — and says beside the button that the rest is optional', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      // The project name is prefilled; the website is the one field left to give.
      expect(component['intakeForm'].valid).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-agent-run-submit-button')?.parentElement?.textContent).toContain('* required — everything else is optional');
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();

      component['intakeForm'].controls['website_url'].setValue('none');
      await fixture.whenStable();
      expect(fieldError('website_url')?.textContent).toContain('https://');
      expect(component['submitDisabled']()).toBe(true);

      // A deck alone does not open the button: the website is the one gate, as the BFF's validator holds it.
      component['intakeForm'].controls['website_url'].setValue('');
      component['intakeForm'].controls['deck_url'].setValue('https://docs.google.com/presentation/d/x');
      await fixture.whenStable();
      expect(component['submitDisabled']()).toBe(true);

      giveSource();
      await fixture.whenStable();
      expect(fieldError('website_url')).toBeNull();
      expect(component['intakeForm'].valid).toBe(true);
      expect(component['submitDisabled']()).toBe(false);

      component['intakeForm'].controls['project_name'].setValue('');
      expect(component['submitDisabled']()).toBe(true);
    });

    it('takes "none" or an https:// link on the optional link fields, blocks anything else saying why', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();
      giveSource();

      component['intakeForm'].controls['press_release_url'].setValue('None');
      await fixture.whenStable();
      expect(fieldError('press_release_url')).toBeNull();
      component['intakeForm'].controls['press_release_url'].setValue('http://press.example.org/launch');
      await fixture.whenStable();
      expect(fieldError('press_release_url')?.textContent).toContain('https://');
      expect(component['submitDisabled']()).toBe(true);
      component['intakeForm'].controls['press_release_url'].setValue('https://press.example.org/launch');
      await fixture.whenStable();
      expect(fieldError('press_release_url')).toBeNull();
    });

    it('fills the website and the GitHub repository from the LFX project, marked From LFX, and leaves them editable', async () => {
      // Hand test, 18 Oct: "it should get the github from the lfx ui. website too if it has it".
      projects = { 'proj-one': { repository_url: 'https://github.com/testorbit/testorbit', website_url: 'https://testorbit.example.org', description: '' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].controls['website_url'].value).toBe('https://testorbit.example.org');
      expect(component['intakeForm'].controls['github_url'].value).toBe('https://github.com/testorbit/testorbit');
      expect(fromLfxChip('website_url')).not.toBeNull();
      expect(fromLfxChip('github_url')).not.toBeNull();
      expect(fieldError('website_url')).toBeNull();

      component['intakeForm'].controls['website_url'].setValue('https://www.testorbit.example.org');
      await fixture.whenStable();
      expect(fromLfxChip('website_url')).toBeNull();
    });

    it('fills the one-line description from a multi-paragraph LFX description as ONE line, and submits it as one line', async () => {
      // An LFX project description with paragraph breaks: the input would hide
      // them while the control kept them, and the BFF refuses a description
      // that is not one line — the run would fail with a cause nobody can see.
      projects = { 'proj-one': { repository_url: '', description: 'An open release toolkit.\n\nBuilt by platform teams.\r\n  For everyone.  ' } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].controls['description'].value).toBe('An open release toolkit. Built by platform teams. For everyone.');
      expect(fromLfxChip('description')).not.toBeNull();
      expect(fieldError('description')).toBeNull();

      fillRequired();
      giveSource();
      component['onSubmit']();
      await fixture.whenStable();

      expect(submitted().answers['description']).toBe('An open release toolkit. Built by platform teams. For everyone.');
      expect(submitted().answers['description']).not.toMatch(/[\r\n]/);
    });

    it('blocks a multi-line value in the one-line description on the form, saying why, instead of sending a run the BFF refuses', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();
      giveSource();

      // A paste, or a value restored into the control, that still holds its line breaks.
      component['intakeForm'].controls['description'].setValue('An open release toolkit.\nBuilt by platform teams.');
      await fixture.whenStable();

      expect(fieldError('description')?.textContent).toContain('one line');
      expect(component['intakeForm'].valid).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();

      component['intakeForm'].controls['description'].setValue('An open release toolkit. Built by platform teams.');
      await fixture.whenStable();

      expect(fieldError('description')).toBeNull();
      expect(component['submitDisabled']()).toBe(false);
    });

    it('submits every source field given and the documents — a link by its URL, a file by its text, each with its tag — and waits while a file is being read', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();
      giveSource();
      component['intakeForm'].controls['github_url'].setValue('https://github.com/testorbit/testorbit');
      component['intakeForm'].controls['press_release_url'].setValue('https://press.example.org/launch');
      component['intakeForm'].controls['members_page_url'].setValue('https://testorbit.example.org/members');
      component['documents'].set([
        {
          id: 'link-1',
          kind: 'link',
          title: 'https://wiki.example.org/positioning',
          url: 'https://wiki.example.org/positioning',
          tag: 'doc',
          read: false,
          words: 0,
          truncated: false,
        },
        { id: 'file-1', kind: 'file', title: 'deck.pdf', text: 'Members deck.', tag: 'deck', read: true, words: 2, truncated: false },
      ]);

      component['documentsBusy'].set(true);
      expect(component['submitDisabled']()).toBe(true);
      component['documentsBusy'].set(false);

      component['onSubmit']();
      await fixture.whenStable();

      // Blank optionals stay out; the BFF maps each key to the agent's contract (press → a press document, github and members → links).
      expect(submitted().answers).toEqual({
        project_name: 'TestOrbit',
        website_url: 'https://testorbit.example.org',
        github_url: 'https://github.com/testorbit/testorbit',
        press_release_url: 'https://press.example.org/launch',
        members_page_url: 'https://testorbit.example.org/members',
      });
      expect(submitted().documents).toEqual([
        { kind: 'link', title: 'https://wiki.example.org/positioning', url: 'https://wiki.example.org/positioning', tag: 'doc' },
        { kind: 'file', title: 'deck.pdf', text: 'Members deck.', tag: 'deck' },
      ]);
    });

    it('lists a file picked on the deck field under the documents, already tagged as a deck', async () => {
      storedRuns = {
        'proj-1:foundation-setup': {
          ...assetRun([]),
          answers: { project_name: 'TestOrbit', website_url: 'https://testorbit.example.org' },
        },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      readFile.mockReturnValue(of<MktgDocumentExtractResponse>({ title: 'board-deck.pptx', read: true, words: 3, truncated: false, text: 'Deck text here' }));
      const deckField = component['intake']?.fields.find((field) => field.key === 'deck_url');
      expect(deckField?.uploadTag).toBe('deck');
      component['onFieldFilesSelected'](deckField!, { originalEvent: new Event('change'), files: [new File(['x'], 'board-deck.pptx')], currentFiles: [] });
      await fixture.whenStable();

      expect(component['documents']()).toEqual([expect.objectContaining({ kind: 'file', title: 'board-deck.pptx', text: 'Deck text here', tag: 'deck' })]);
      expect(query('mktg-intake-documents-list')?.textContent).toContain('board-deck.pptx');
    });

    it('never attaches a file picked for one project to another: a project switch cancels the read still in flight', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const response = new Subject<MktgDocumentExtractResponse>();
      readFile.mockReturnValue(response.asObservable());
      const section = fixture.debugElement.query(By.directive(MktgIntakeDocumentsComponent)).componentInstance as MktgIntakeDocumentsComponent;
      section['onFilesSelected']({ originalEvent: new Event('change'), files: [new File(['Deck.'], 'deck.md')], currentFiles: [] });
      expect(component['documentsBusy']()).toBe(true);

      activeContext.set(PROJECT_2);
      await fixture.whenStable();
      // Project One's file answers after the switch.
      response.next({ title: 'deck.md', read: true, words: 1, truncated: false, text: 'Deck.' });
      response.complete();
      await fixture.whenStable();

      expect(component['documents']()).toEqual([]);
      expect(component['documentsBusy']()).toBe(false);
    });

    describe('the run route owns research and questions before handing off to the asset route', () => {
      it('keeps the research feed on the run route and labels the writing stretch after answers', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        giveSource();
        generate.mockReturnValue(
          concat(
            from<MktgGenerateProgress[]>([
              { type: 'submitted' },
              {
                type: 'activity',
                activity: [
                  {
                    id: 'step-1',
                    kind: 'reading',
                    label: 'Reading testorbit.example.org',
                    status: 'done',
                    startedAt: '2026-10-16T08:00:00Z',
                    endedAt: '2026-10-16T08:00:02Z',
                  },
                  {
                    id: 'step-2',
                    kind: 'search',
                    label: 'Searching the web',
                    detail: '“TestOrbit adopters”',
                    status: 'running',
                    startedAt: '2026-10-16T08:00:03Z',
                  },
                ],
              },
            ]),
            NEVER
          )
        );
        component['onSubmit']();
        await fixture.whenStable();

        expect(component['phase']()).toBe('running');
        expect(query('mktg-agent-run-live')).not.toBeNull();
        // The run page owns the status; its compact feed has no duplicate header or document view.
        expect(query('mktg-framework-view')).toBeNull();
        expect(query('mktg-framework-view-title')).toBeNull();
        expect(query('mktg-framework-view-tabs')).toBeNull();
        expect(query('mktg-agent-run-status')?.textContent).toContain('Researching');
        expect(query('mktg-agent-run-live')?.querySelector('[data-testid="mktg-run-activity-title"]')).toBeNull();
        expect(query('mktg-agent-run-live')?.querySelector('h2')).toBeNull();
        expect(query('mktg-run-activity-step-step-1')?.textContent).toContain('Reading testorbit.example.org');
        expect(query('mktg-run-activity-step-step-2')?.textContent).toContain('“TestOrbit adopters”');
        expect(query('mktg-run-activity-status')?.textContent).toContain('Searching the web');
        // The old staged checklist and the document result card are for agents without an asset view.
        expect(query('mktg-agent-run-running')).toBeNull();
        expect(query('mktg-agent-run-doc-title')).toBeNull();
      });
    });

    describe('the questions step — after research, only the gaps, one at a time on their own page, each answer starting as the suggestion', () => {
      const stepper = (): MktgRunQuestionsComponent =>
        fixture.debugElement.query(By.directive(MktgRunQuestionsComponent)).componentInstance as MktgRunQuestionsComponent;
      // An lfx-button carries the test id on its host; the click has to reach the button inside.
      const click = async (testId: string): Promise<void> => {
        const target = query(testId);
        (target?.tagName === 'LFX-BUTTON' ? target.querySelector('button') : target)?.click();
        await fixture.whenStable();
      };
      const answerBox = (key: string): HTMLTextAreaElement | null =>
        host().querySelector<HTMLTextAreaElement>(`[data-test="mktg-run-questions-answer-${key}"]`);
      const type = async (key: string, text: string): Promise<void> => {
        stepper()['answersForm'].controls[key].setValue(text);
        await fixture.whenStable();
      };
      const sendWith = async (avoidAnswer: string): Promise<void> => {
        await click('mktg-run-questions-next');
        await type('words-to-avoid', avoidAnswer);
        await click('mktg-run-questions-send');
      };

      beforeEach(async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillRequired();
        giveSource();
        generate.mockReturnValue(from<MktgGenerateProgress[]>([{ type: 'submitted' }, { type: 'questions', pending: pendingQuestions() }]));
        component['onSubmit']();
        await fixture.whenStable();
      });

      it('asks one question at a time on its own page: the question, the why, the basis links, and one box holding the suggested answer', () => {
        expect(component['phase']()).toBe('questions');
        // The questions page stands alone too: no document shell around it.
        expect(query('mktg-framework-view')).toBeNull();
        expect(query('mktg-agent-run-questions')).not.toBeNull();
        expect(query('mktg-run-questions-progress')?.textContent).toContain('Question 1 of 2');
        expect(query('mktg-run-questions-card-ranked-goals')?.textContent).toContain('Which goals matter most this year?');
        expect(query('mktg-run-questions-card-words-to-avoid')).toBeNull();
        expect(query('mktg-run-questions-why-ranked-goals')?.textContent).toContain('lists no plan');
        const basis = query('mktg-run-questions-basis-ranked-goals');
        expect(basis?.querySelector('a')?.getAttribute('href')).toBe('https://testorbit.example.org/about');
        expect(basis?.textContent).toContain('inferred');
        expect(answerBox('ranked-goals')?.value).toBe('Adoption first.');
        expect(query('mktg-run-questions-hint-ranked-goals')?.textContent).toContain('suggestion');
        // One box, nothing to pick between, and no review step.
        expect(host().querySelectorAll('[role="radio"]').length).toBe(0);
        expect(host().querySelectorAll('textarea').length).toBe(1);
        expect(query('mktg-agent-run-name')?.textContent).toBe(component['assetName']);
        const currentChip = query('mktg-run-questions-chip-ranked-goals');
        expect(currentChip?.classList.contains('bg-white')).toBe(true);
        expect(currentChip?.classList.contains('font-semibold')).toBe(true);
        expect(currentChip?.classList.contains('text-gray-900')).toBe(true);
        expect(currentChip?.classList.contains('bg-blue-50')).toBe(false);
        expect(query('mktg-run-questions-back')).toBeNull();
        expect(query('mktg-run-questions-next')?.textContent?.trim()).toBe('Continue');
        expect(currentChip?.textContent).toContain('Ranked goals');
        expect(query('mktg-run-questions-chip-words-to-avoid')?.textContent).toContain('Words to');
        expect(query('mktg-agent-run-regenerate-button')).toBeNull();
        expect(query('mktg-agent-run-form')).toBeNull();
      });

      it('needs a real answer where there is no suggestion — no skip, no TBD, no empty — and says so', async () => {
        await click('mktg-run-questions-next');
        expect(answerBox('words-to-avoid')?.value).toBe('');
        expect(query('mktg-run-questions-hint-words-to-avoid')?.textContent).toContain('nothing to suggest');

        await type('words-to-avoid', 'TBD');
        await click('mktg-run-questions-send');
        expect(query('mktg-run-questions-error-words-to-avoid')?.textContent).toContain('TBD');
        expect(answerQuestions).not.toHaveBeenCalled();
      });

      it('refuses an answer longer than the answers turn takes before sending, naming the limit', async () => {
        await type('ranked-goals', 'a'.repeat(FOUNDATION_MESSAGE_ANSWER_MAX_CHARS + 1));
        await click('mktg-run-questions-next');
        expect(query('mktg-run-questions-error-ranked-goals')?.textContent).toContain('4,000 characters');
        expect(query('mktg-run-questions-progress')?.textContent).toContain('Question 1 of 2');

        // Exactly the cap stands.
        await type('ranked-goals', 'a'.repeat(FOUNDATION_MESSAGE_ANSWER_MAX_CHARS));
        await click('mktg-run-questions-next');
        expect(query('mktg-run-questions-progress')?.textContent).toContain('Question 2 of 2');
        expect(answerQuestions).not.toHaveBeenCalled();
      });

      it('lets the next run send its answers after a project switch cut the answers POST short', async () => {
        // The POST is still out: nothing has come back to clear the flag.
        answerQuestions.mockReturnValue(NEVER);
        await sendWith('Avoid "synergy".');
        expect(component['answersSending']()).toBe(true);

        activeContext.set(PROJECT_2);
        await fixture.whenStable();

        expect(component['answersSending']()).toBe(false);
        expect(component['phase']()).toBe('form');
      });

      it('sends each answer with its origin on the same run and prepares the asset-route handoff', async () => {
        const answers: MktgRunAnswer[] = [
          { key: 'ranked-goals', text: 'Adoption first.', origin: 'accepted' },
          { key: 'words-to-avoid', text: 'Avoid "synergy".', origin: 'requester' },
        ];
        const run = assetRun([
          {
            version: 1,
            document: '',
            asset: ASSET,
            questions: QUESTIONS,
            answers,
            createdAt: '2026-10-17T00:00:00.000Z',
            documentLocation: { agentKey: 'foundation-message', documentId: 'living', revisionId: 'synthetic-selected-revision' },
          },
        ]);
        answerQuestions.mockReturnValue(from<MktgGenerateProgress[]>([{ type: 'submitted' }, mktgRunProgressFixture('document', run, 1)]));

        await click('mktg-run-questions-next');
        await type('words-to-avoid', 'Avoid "synergy".');
        // The result lands after a short pause; fake timers only from the send on.
        vi.useFakeTimers();
        try {
          query('mktg-run-questions-send')?.querySelector('button')?.click();
          await vi.advanceTimersByTimeAsync(700);
        } finally {
          vi.useRealTimers();
        }
        await fixture.whenStable();

        const [request, pending, sent] = answerQuestions.mock.calls[0] as [MktgGenerateRequest, MktgRunQuestionsPending, MktgRunAnswer[]];
        expect(request).toMatchObject({ agentId: 'foundation-setup', projectUid: 'proj-1', answers: { project_name: 'TestOrbit' } });
        expect(pending.questionsId).toBe('abc12345');
        expect(sent).toEqual(answers);
        expect(generate).toHaveBeenCalledTimes(1);

        expect(query('mktg-agent-run-result')).toBeNull();
        expect(query('mktg-agent-run-asked-toggle')).toBeNull();
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['..', 'documents', 'foundation-message', 'living'], expect.anything());
      });

      it('keeps the answered run feed through checking and receipt-less readiness, then replaces with the exact revision', async () => {
        const progress = new Subject<MktgGenerateProgress>();
        answerQuestions.mockReturnValue(progress);
        const navigate = TestBed.inject(Router).navigate;
        const prepare = vi.spyOn(TestBed.inject(MktgRunAttemptService), 'prepare');
        await sendWith('Avoid "synergy".');
        progress.next({ type: 'submitted' });
        progress.next({
          type: 'activity',
          activity: [{ id: 'synthetic-check', kind: 'checking', label: 'Checking the draft', status: 'running', startedAt: '2026-10-24T01:00:00Z' }],
        });
        await fixture.whenStable();
        expect(component['answersSending']()).toBe(false);
        expect(component['phase']()).toBe('running');
        expect(query('mktg-run-activity')).not.toBeNull();
        expect(navigate).not.toHaveBeenCalled();
        const earlier = assetRun([{ version: 1, document: '# Exact answer result', createdAt: '2026-10-17T00:00:00Z' }]);
        progress.next(mktgRunProgressFixture('document', earlier, 1));
        expect(navigate).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        const location = { agentKey: 'foundation-message' as const, documentId: 'living', revisionId: 'synthetic-answer-revision' };
        const stored = assetRun([
          { ...earlier.versions[0], version: 1, document: '# Exact answer result', createdAt: '2026-10-17T00:00:00Z', documentLocation: location },
        ]);
        progress.next(mktgRunProgressFixture('persisted', stored, 1));
        await fixture.whenStable();
        expect(navigate).toHaveBeenLastCalledWith(['..', 'documents', 'foundation-message', 'living'], {
          relativeTo: TestBed.inject(ActivatedRoute),
          queryParams: { project: PROJECT_1.slug, generation: null, questions: null, revision: location.revisionId, run: null },
          replaceUrl: true,
        });
        expect(answerQuestions).toHaveBeenCalledTimes(1);
      });

      it('marks an edited suggestion as edited, goes back with Back, and shows the writing feed once sent', async () => {
        answerQuestions.mockReturnValue(concat(of<MktgGenerateProgress>({ type: 'submitted' }), NEVER));

        await type('ranked-goals', 'Adoption, then community.');
        await click('mktg-run-questions-next');
        expect(query('mktg-run-questions-back')?.querySelector('button')?.className).toContain('p-button-text');
        expect(query('mktg-run-questions-send')?.textContent?.trim()).toBe('Send answers and write the draft');
        await click('mktg-run-questions-back');
        expect(answerBox('ranked-goals')?.value).toBe('Adoption, then community.');
        await sendWith('Avoid "synergy".');

        const sent = answerQuestions.mock.calls[0][2] as MktgRunAnswer[];
        expect(sent[0]).toEqual({ key: 'ranked-goals', text: 'Adoption, then community.', origin: 'edited' });
        expect(component['phase']()).toBe('running');
        expect(query('mktg-run-activity-title')?.textContent).toContain('Writing your Messaging framework');
      });

      it('exits a bounded receipt wait honestly without navigation or another answers POST', async () => {
        const progress = new Subject<MktgGenerateProgress>();
        answerQuestions.mockReturnValue(progress);
        await sendWith('Avoid "synergy".');
        progress.next({ type: 'submitted' });
        progress.complete();
        await fixture.whenStable();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-agent-run-error')?.textContent).toContain('check Documents');
        expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
        expect(answerQuestions).toHaveBeenCalledTimes(1);
      });

      it('does not offer to resend accepted answers when their result poll fails', async () => {
        const progress = new Subject<MktgGenerateProgress>();
        answerQuestions.mockReturnValue(progress);
        await sendWith('Avoid "synergy".');
        progress.next({ type: 'submitted' });
        progress.error(new Error('Synthetic result-poll error'));
        await fixture.whenStable();
        expect(component['phase']()).toBe('form');
        expect(component['questionsPending']()).toBeNull();
        expect(query('mktg-agent-run-error')?.textContent).toContain('check Documents');
        expect(answerQuestions).toHaveBeenCalledTimes(1);
      });

      it('disarms Retry after an acknowledged answers stream errors without starting another Generate', async () => {
        const progress = new Subject<MktgGenerateProgress>();
        answerQuestions.mockReturnValue(progress);
        const startGeneration = vi.spyOn(component as unknown as { startGeneration: () => void }, 'startGeneration');
        generate.mockClear();
        const request = component['activeRequest'];
        await sendWith('Avoid "synergy".');
        progress.next({ type: 'submitted' });
        progress.error(new Error('Synthetic post-ACK poll failure'));
        await fixture.whenStable();

        expect(component['runFailed']()).toBe(false);
        expect(component['phase']()).toBe('form');
        expect(component['errorText']()).toContain('check Documents');
        expect(component['questionsPending']()).toBeNull();
        expect(component['answersSending']()).toBe(false);
        expect(component['writingStretch']()).toBe(false);
        expect(component['activeRequest']).toBe(request);
        expect(query('mktg-agent-run-retry')).toBeNull();
        component['onRetryRun']();
        expect(startGeneration).not.toHaveBeenCalled();
        expect(generate).not.toHaveBeenCalled();
      });

      it('keeps the answers and returns to the questions step when the answers could not be sent', async () => {
        answerQuestions.mockReturnValue(throwError(() => new Error('network')));

        await sendWith('Avoid "synergy".');

        expect(component['phase']()).toBe('questions');
        expect(component['errorText']()).toContain('kept');
        expect(stepper()['answersForm'].controls['words-to-avoid'].value).toBe('Avoid "synergy".');
      });
    });

    it('restores a run the earlier Markdown form saved to the form, its answers kept — never an empty generating shell', async () => {
      storedRuns = {
        'proj-1:foundation-setup': assetRun([{ version: 1, document: '# An earlier Messaging Document', createdAt: '2026-10-01T00:00:00.000Z' }]),
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['phase']()).toBe('form');
      expect(query('mktg-agent-run-result')).toBeNull();
      expect(query('mktg-agent-run-version-chips')).toBeNull();
      expect(component['intakeForm'].controls['website_url'].value).toBe('https://testorbit.example.org');
    });

    it('restores a run stored by the previous Messaging Document form cleanly — its retired answer keys are ignored, its repository URL is kept', async () => {
      storedRuns = {
        'proj-1:foundation-setup': {
          agentId: 'foundation-setup',
          projectUid: 'proj-1',
          sessionId: 'sess-mf',
          ownerToken: 'token-mf',
          answers: { project_name: 'TestOrbit', github_url: 'https://github.com/example-org/testorbit', other_links: 'https://blog.example.org/launch' },
          versions: [{ version: 1, document: '# Doc', createdAt: '2026-08-19T00:00:00.000Z' }],
          savedAt: new Date().toISOString(),
        },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      await fixture.whenStable();

      const restored = component['intakeForm'].getRawValue();
      expect(restored['project_name']).toBe('TestOrbit');
      // The GitHub field is back on the form (hand test, 18 Oct), so the old form's repository URL fills it.
      expect(restored['github_url']).toBe('https://github.com/example-org/testorbit');
      expect(restored).not.toHaveProperty('other_links');
    });
  });

  describe('ICP — OPTIONAL sibling-document attachments', () => {
    /** Fills the three answers the ICP agent's form contract requires. */
    const fillRequired = (): void => {
      component['intakeForm'].controls['project_name'].setValue('TestOrbit');
      component['intakeForm'].controls['github_url'].setValue('https://github.com/example-org/testorbit');
      component['intakeForm'].controls['business_outcome'].setValue('Membership growth');
    };
    const siblingDoc = (agentId: string, document: string, version = 2): MktgDependencyDocument => ({ agentId, source: 'server', version, document });
    const submittedAnswers = (): Record<string, string> => generate.mock.calls.at(-1)?.[0].answers ?? {};

    beforeEach(async () => configure('browser', 'icp'));

    it('never asks for the sibling documents and requires only the three contract answers', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(host().querySelector('[data-test="mktg-intake-brand_kit_markdown"]')).toBeNull();
      expect(host().querySelector('[data-test="mktg-intake-message_foundation_markdown"]')).toBeNull();
      expect(host().textContent).not.toContain('[Project Name]');

      fillRequired();
      expect(component['intakeForm'].valid).toBe(true);
    });

    it('submits with NEITHER sibling document — an optional attachment never blocks the run', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();

      expect(component['submitDisabled']()).toBe(false);
      expect(query('mktg-agent-run-missing-dependency')).toBeNull();

      component['onSubmit']();
      await fixture.whenStable();

      expect(generate).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
      expect(component['phase']()).toBe('running');
      expect(submittedAnswers()).toEqual({
        project_name: 'TestOrbit',
        github_url: 'https://github.com/example-org/testorbit',
        business_outcome: 'Membership growth',
      });
    });

    it('says plainly which sibling documents the run will NOT have', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(query('mktg-agent-run-attachment-brand-kit')?.textContent).toContain('No Brand Kit stored for Project One');
      expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent).toContain('No Messaging framework stored for Project One');
    });

    it('attaches whichever stored documents the project has, and labels the rest honestly', async () => {
      dependencyDocs = { 'proj-1:brand-kit': siblingDoc('brand-kit', '# TestOrbit Brand Kit v2') };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(query('mktg-agent-run-attachment-brand-kit')?.textContent).toContain('Using Project One’s Brand Kit (v2)');
      expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent).toContain('No Messaging framework stored');

      fillRequired();
      component['onSubmit']();
      await fixture.whenStable();

      expect(submittedAnswers()['brand_kit_markdown']).toBe('# TestOrbit Brand Kit v2');
      expect(submittedAnswers()['message_foundation_markdown']).toBeUndefined();
    });

    it('attaches both stored documents when the project has both', async () => {
      dependencyDocs = {
        'proj-1:brand-kit': siblingDoc('brand-kit', '# TestOrbit Brand Kit v2'),
        'proj-1:foundation-setup': siblingDoc('foundation-setup', '# TestOrbit Message Foundation v3', 3),
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();
      component['onSubmit']();
      await fixture.whenStable();

      expect(submittedAnswers()['brand_kit_markdown']).toBe('# TestOrbit Brand Kit v2');
      expect(submittedAnswers()['message_foundation_markdown']).toBe('# TestOrbit Message Foundation v3');
    });

    it('resolves BOTH optional attachment sources, not just the catalog dependencies', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      // Neither optional attachment is approved-only: both resolve to the latest stored document.
      expect(resolveDependencies).toHaveBeenCalledWith('proj-1', expect.arrayContaining(['brand-kit', 'foundation-setup']), []);
    });

    it('omits the four optional gap-fill answers when left blank', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      fillRequired();
      component['intakeForm'].controls['disqualifiers'].setValue('Single-developer hobby projects');
      component['onSubmit']();
      await fixture.whenStable();

      expect(submittedAnswers()['disqualifiers']).toBe('Single-developer hobby projects');
      expect(submittedAnswers()['competitive_landscape']).toBeUndefined();
      expect(submittedAnswers()['trigger_events']).toBeUndefined();
    });

    /**
     * `https://github.com/aaif` — an organization, not a repository — was
     * accepted by this form, dropped by the BFF's README fetch at debug level,
     * and surfaced only as a document that said no README was provided. The UI
     * now refuses it outright (product ruling: don't accept a URL that
     * provably cannot yield a README). Paul's contract still governs what the
     * AGENT accepts — free text, missing README tolerated — and the question
     * wording is untouched; it simply doesn't bind the collection UI.
     */
    describe('github_url format rule — blocking', () => {
      const fillNameAndUrl = (url: string): void => {
        component['intakeForm'].controls['project_name'].setValue('TestOrbit');
        component['intakeForm'].controls['business_outcome'].setValue('Membership growth');
        component['intakeForm'].controls['github_url'].setValue(url);
      };

      it('blocks submission on a bare account URL and says why, without guessing it is an organization', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        fillNameAndUrl('https://github.com/aaif');
        await fixture.whenStable();

        // `github.com/<owner>` is a person as often as an organization, and the
        // message must not tell the user which one their own account is.
        expect(fieldError('github_url')?.textContent).toContain('GitHub account URL');
        expect(fieldError('github_url')?.textContent).not.toContain('organization');
        expect(fieldError('github_url')?.textContent).toContain('https://github.com/org/repo');
        expect(component['intakeForm'].valid).toBe(false);
        expect(component['submitDisabled']()).toBe(true);
        component['onSubmit']();
        expect(generate).not.toHaveBeenCalled();
      });

      it('associates the blocking error with the control so a screen reader can find it', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        fillNameAndUrl('https://github.com/orgs/aaif/repositories');
        await fixture.whenStable();

        const input = host().querySelector<HTMLInputElement>('[data-test="mktg-intake-github_url"]');
        expect(input?.getAttribute('aria-invalid')).toBe('true');
        expect(input?.getAttribute('aria-describedby')).toBe('mktg-intake-github_url-error');
        expect(fieldError('github_url')?.id).toBe('mktg-intake-github_url-error');

        fillNameAndUrl('https://github.com/example-org/example-repo');
        await fixture.whenStable();
        expect(host().querySelector('[data-test="mktg-intake-github_url"]')?.getAttribute('aria-invalid')).toBeNull();
      });

      it('blocks submission on a URL that is not a GitHub repository at all', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        fillNameAndUrl('https://gitlab.com/example-org/example-repo');
        await fixture.whenStable();

        expect(fieldError('github_url')?.textContent).toContain('doesn’t look like a GitHub repository URL');
        expect(component['submitDisabled']()).toBe(true);
        component['onSubmit']();
        expect(generate).not.toHaveBeenCalled();
      });

      it('clears the error and re-enables submission once a real repository URL is entered', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        fillNameAndUrl('https://github.com/aaif');
        await fixture.whenStable();
        expect(component['submitDisabled']()).toBe(true);

        component['intakeForm'].controls['github_url'].setValue('https://github.com/example-org/example-repo');
        await fixture.whenStable();

        expect(fieldError('github_url')).toBeNull();
        expect(component['submitDisabled']()).toBe(false);
        component['onSubmit']();
        expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
        expect(generate).toHaveBeenCalledTimes(1);
      });

      it('blocks a full submission on the same format rule before any handoff or generation', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        fillNameAndUrl('https://github.com/synthetic-org');
        await fixture.whenStable();
        expect(component['submitDisabled']()).toBe(true);
        component['onSubmit']();
        expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
        expect(generate).not.toHaveBeenCalled();
      });

      it('leaves an empty box to the required rule — no format error, and no double message', async () => {
        activeContext.set(PROJECT_1);
        await fixture.whenStable();

        fillNameAndUrl('');
        await fixture.whenStable();

        expect(fieldError('github_url')).toBeNull();
        expect(component['submitDisabled']()).toBe(true);
      });
    });

    it('reuses the repository URL a prior agent already collected instead of re-asking', async () => {
      rememberedAnswers = {
        'proj-1': { github_url: { value: 'https://github.com/example-org/testorbit', agentId: 'brand-kit', savedAt: new Date().toISOString() } },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['intakeForm'].controls['github_url'].value).toBe('https://github.com/example-org/testorbit');
      expect(priorRunChip('github_url')?.textContent).toContain('From your Brand Kit run');
    });
  });

  describe('FAQ — intake, approved framework gating and submitted context', () => {
    /** The latest stored Messaging Framework revision, as the sidecar read resolves it. */
    const framework: MktgDependencyDocument = {
      agentId: 'foundation-setup',
      source: 'server',
      version: 2,
      document: '# Project One Messaging framework',
      storedAt: '2026-10-17T09:00:00.000Z',
      sidecar: { contract: 'messaging-framework-output/v1', version: 1, content: { mf: { tagline: 'Release, open.' }, icp: [], mh: {}, nums: [] } },
    };
    beforeEach(async () => configure('browser', 'faq'));

    it('asks for the project, the sources, other links and documents, then the notes — on a full-width page', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(query('mktg-agent-run-page')?.className).toContain('w-full');
      expect(query('mktg-agent-run-form-title')?.textContent).toContain('Build the Project One FAQ');
      const order = ['mktg-agent-run-group-project', 'mktg-agent-run-group-sources', 'mktg-intake-documents', 'mktg-agent-run-group-notes'].map((testId) =>
        Array.from(host().querySelectorAll('[data-testid]')).indexOf(query(testId) as Element)
      );
      expect(order.every((position) => position >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(query('mktg-intake-documents')?.textContent).toContain('Other links and documents');
      expect(host().textContent).not.toContain('Paul');
    });

    it('requires an approved framework in Documents and links to it when none is available', async () => {
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      await fixture.whenStable();

      expect(resolveDependencies).toHaveBeenCalledWith('proj-1', ['foundation-setup'], ['foundation-setup']);
      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain('Approve the messaging framework in Documents first.');
      expect(query('mktg-agent-run-missing-dependency-link')?.textContent).toContain('Open the Messaging Framework page');
    });

    it('refuses a latest revision that carries no framework, with its own note', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': { ...framework, sidecar: { contract: 'messaging-framework-output/v1', content: {} } } };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();

      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-agent-run-missing-dependency')?.textContent).toContain('carries no framework the FAQ can read');
    });

    it('names the attached framework revision and submits it with the answers', async () => {
      dependencyDocs = { 'proj-1:foundation-setup': framework };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].controls['website_url'].setValue('https://one.example.org');
      component['intakeForm'].controls['notes'].setValue('Members ask about cost.');
      await fixture.whenStable();

      expect(query('mktg-agent-run-attachment-foundation-setup')?.textContent?.replace(/\s+/g, ' ')).toContain(
        'Uses the approved messaging framework · v2 · 17 Oct'
      );
      component['onSubmit']();
      await fixture.whenStable();

      const request = generate.mock.calls[0][0] as MktgGenerateRequest;
      expect(request.answers).toEqual({
        project_name: 'Project One',
        website_url: 'https://one.example.org',
        notes: 'Members ask about cost.',
        messaging_framework: JSON.stringify(framework.sidecar),
      });
    });
  });
});
