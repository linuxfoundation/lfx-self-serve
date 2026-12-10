// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import {
  ICP_INTAKE,
  MKTG_AGENT_INTAKES,
  MKTG_AGENTS,
  MKTG_DOCUMENT_TYPES,
  MKTG_DRIVE_SHARING_HINT,
  MKTG_RUN_FAILURE_REASON,
  MKTG_RUN_ACTIVE,
} from '@lfx-one/shared/constants';
import {
  MktgActiveRunConflict,
  MktgAnswerMemory,
  MktgDependencyDocument,
  MktgDocumentRunProgress,
  MktgGenerateProgress,
  MktgGenerateRequest,
  MktgPendingGeneration,
  MktgRunAnswer,
  MktgRunQuestionsPending,
  MktgStoredAgentRun,
  Project,
  ProjectContext,
  User,
} from '@lfx-one/shared/interfaces';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgAnswerMemoryService } from '@services/mktg-answer-memory.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { MktgDocumentStoreService } from '@services/mktg-document-store.service';
import { MktgIntakeDocumentsService } from '@services/mktg-intake-documents.service';
import { provideMktgSlidesExportStub } from '@shared/testing/mktg-slides-export-test-service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { mktgSentenceCaseLabel } from '@lfx-one/shared/utils/mktg-navigation.utils';
import { mktgActiveRunConflictHeading } from '@lfx-one/shared/utils/mktg-run-active.utils';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, ConfirmEventType, MessageService } from 'primeng/api';
import { BehaviorSubject, NEVER, of, Subject, throwError, TimeoutError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { MktgAgentRunComponent } from './mktg-agent-run.component';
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
  function useRecordedQuestionsFixture(pending: MktgRunQuestionsPending, startedAt = new Date().toISOString()): void {
    pending.attempt.runId ??= 'b'.repeat(64);
    useRecordedStateFixture(
      pending.attempt.session.agentId,
      pending.attempt.runId,
      'questions',
      { questionsId: pending.questionsId, questions: pending.questions, askedAt: startedAt },
      startedAt
    );
  }

  it('appends the shared Drive guidance to every URL-list row description without changing existing hint text', async () => {
    SHELL_INTAKE.fields.push({
      key: 'synthetic_links',
      question: 'Synthetic links',
      kind: 'url-list',
      format: 'source-url-list',
      optional: true,
      hint: 'Existing source guidance.',
    });
    try {
      await configure();
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const hint = host().querySelector('#mktg-intake-synthetic_links-hint');
      expect(hint?.textContent?.replace(/\s+/g, ' ').trim()).toBe(`Existing source guidance. ${MKTG_DRIVE_SHARING_HINT}`);
      component['onAddLinkRow']('synthetic_links');
      await fixture.whenStable();
      const rows = component['linkRows']()['synthetic_links'];
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(host().querySelector(`[data-test="mktg-intake-${row}"]`)?.getAttribute('aria-describedby')).toBe(hint?.id);
      }
      expect(host().querySelector('#mktg-intake-project_name-hint')).toBeNull();
    } finally {
      SHELL_INTAKE.fields.pop();
    }
  });

  it('does not route another one-off intake into the dedicated audit form', async () => {
    SHELL_INTAKE.oneOffDocument = true;
    try {
      await configure();
      expect(component['dedicatedAudit']).toBe(false);
      expect(query('mktg-agent-run-page')).toBeNull();
      expect(host().querySelector('lfx-aeo-geo-run')).toBeNull();
    } finally {
      delete SHELL_INTAKE.oneOffDocument;
    }
  });

  it.each(['foundation-setup', 'brand-kit'])('uses Kit labels and fixed parents for %s', async (agentId) => {
    await configure('browser', agentId);
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    const label = agentId === 'brand-kit' ? 'Brand kit' : 'Messaging framework';
    expect(query('mktg-agent-run-name')?.textContent).toBe(label);
    expect(fixture.nativeElement.querySelector('[aria-current="page"]')?.textContent).toBe(label);
    const breadcrumb: HTMLElement | null = fixture.nativeElement.querySelector('[data-testid="mktg-breadcrumb"]');
    expect(breadcrumb?.textContent).toContain('kit');
    expect(breadcrumb?.textContent).toContain('Positioning & brand');
    expect(breadcrumb?.querySelectorAll('a')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('[data-testid="mktg-agent-run-back-button"]')).toBeNull();
  });

  it('keeps one page h1 when the intake form is shown and titles the form as a section', async () => {
    await configure('browser', 'foundation-setup');
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    const page = query('mktg-agent-run-page');
    expect(page?.querySelectorAll('h1')).toHaveLength(1);
    expect(query('mktg-agent-run-name')?.tagName).toBe('H1');
    expect(query('mktg-agent-run-form-title')?.tagName).toBe('H2');
    expect(query('mktg-agent-run-form')?.classList.contains('hidden')).toBe(false);
    expect(generate).not.toHaveBeenCalled();
  });

  it('uses the catalog asset title and keeps the first-create action enabled with its explanation', async () => {
    await configure('browser', 'foundation-setup');
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === 'foundation-setup');
    expect(query('mktg-agent-run-name')?.textContent).toBe(type?.itemLabel);
    expect(query('mktg-agent-run-submit-button')?.textContent).toContain(`Create ${mktgSentenceCaseLabel(type?.itemLabel ?? '')}`);
    expect(query('mktg-agent-run-submit-button')?.querySelector('button')?.disabled).toBe(false);
    component['onSubmit']();
    await fixture.whenStable();
    expect(query('mktg-agent-run-error')?.textContent).toContain('Complete the required fields');
    expect(generate).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'uses actual stored revisions for the creation label in Sources=%s, without inferring a version from intake history',
    async (fresh) => {
      await configure('browser', 'foundation-setup', fresh ? { mode: 'new' } : {});
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === 'foundation-setup');
      if (!type) throw new Error('Missing fixture document type');
      lastIntake.mockReturnValue(of({ answers: {}, documentCount: 0, logoCount: 0 }));
      listDocuments.mockReturnValue(of({ groups: [{ type, documents: [{ revisionCount: 1 }] }] }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const action = () => query(fresh ? 'mktg-run-start' : 'mktg-agent-run-submit-button')?.querySelector('button');
      expect(action()?.textContent?.trim()).toBe('Create a new version');
      expect(action()?.disabled).toBe(false);
      expect(listDocuments).toHaveBeenLastCalledWith(PROJECT_1.uid);
      listDocuments.mockReturnValue(of({ groups: [{ type, documents: [] }] }));
      activeContext.set(PROJECT_2);
      await fixture.whenStable();
      expect(action()?.textContent?.trim()).toBe(`Create ${mktgSentenceCaseLabel(type.itemLabel)}`);
      expect(generate).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])('falls back to last intake only when the document summary fails, in Sources=%s', async (fresh) => {
    await configure('browser', 'foundation-setup', fresh ? { mode: 'new' } : {});
    listDocuments.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    lastIntake.mockReturnValue(of({ answers: {}, documentCount: 0, logoCount: 0 }));
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    expect(component['submitLabel']()).toBe('Create a new version');
    lastIntake.mockReturnValue(of(null));
    activeContext.set(PROJECT_2);
    await fixture.whenStable();
    expect(component['submitLabel']()).toBe(`Create ${mktgSentenceCaseLabel(component['assetName'])}`);
    expect(query(fresh ? 'mktg-run-start' : 'mktg-agent-run-submit-button')?.querySelector('button')?.disabled).toBe(false);
    expect(generate).not.toHaveBeenCalled();
  });

  it('preserves the FAQ acronym in the first-create action and catalog field labels in the hint', async () => {
    await configure('server', 'faq');
    expect(component['submitLabel']()).toBe('Create FAQ');
    for (const field of MKTG_AGENT_INTAKES['faq'].fields.filter((field) => !field.optional)) {
      expect(component['sourcesHint']).toContain(field.question);
    }
  });

  it('pushes user navigation with only the active project', async () => {
    await configure();
    activeContext.set(PROJECT_2);
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    component['onOpenAgent']('foundation-setup');
    expect(navigate).toHaveBeenLastCalledWith(['..', 'foundation-setup'], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { project: PROJECT_2.slug },
    });
  });

  describe('explicit new-run Sources', () => {
    const agentId = 'foundation-setup';
    const history = {
      answers: { project_name: 'Previous synthetic project', website_url: 'https://previous.example', github_url: '' },
      documentCount: 0,
      logoCount: 0,
    };

    it('consumes accepted entry mode without cancelling the run, then reloads its questions without a second Generate', async () => {
      await configure('browser', agentId, { mode: 'new', project: PROJECT_1.slug });
      lastIntake.mockReturnValue(of(history));
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      await fixture.whenStable();
      expect(query('mktg-agent-run-starting-note')?.textContent?.trim()).toBe('Getting started… Stay on this page for a few seconds.');
      expect(query('mktg-agent-run-leave-note')).toBeNull();
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
      progress.next({ type: 'submitted' });
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { mode: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        })
      );
      queryParams.next(convertToParamMap({ project: PROJECT_1.slug }));
      await fixture.whenStable();
      expect(progress.observed).toBe(true);
      expect(component['phase']()).toBe('running');
      expect(component['freshMode']()).toBe(true);
      expect(query('mktg-run-sources')).toBeNull();
      expect(query('mktg-agent-run-leave-note')?.textContent).toContain('You can leave this page — the agent keeps working.');
      expect(query('mktg-agent-run-starting-note')).toBeNull();
      expect(query('mktg-agent-run-live')?.querySelector('lfx-button')).toBeNull();
      const status = query('mktg-agent-run-status');
      expect(status?.contains(query('mktg-agent-run-leave-note'))).toBe(true);
      expect(host().querySelectorAll('[data-testid="mktg-agent-run-status"]')).toHaveLength(1);
      expect(query('mktg-agent-run-page')?.querySelectorAll('h1, h2')).toHaveLength(1);
      expect(query('mktg-run-activity-elapsed')).toBeNull();
      const request = generate.mock.calls[0]?.[0] as MktgGenerateRequest;
      const pending: MktgRunQuestionsPending = {
        attempt: { session: { agentId, sessionId: 'synthetic-accepted', ownerToken: 'synthetic-proof' }, priorVersion: 0 },
        questionsId: 'e'.repeat(64),
        questions: [{ key: 'goal', label: 'Goal', question: 'Which synthetic goal?', why: '', suggestedAnswer: 'Adoption', basis: [] }],
      };
      useRecordedQuestionsFixture(pending);
      TestBed.inject(MktgRunAttemptService).save({
        request,
        state: 'questions',
        attempt: pending.attempt,
        pendingQuestions: pending,
        updatedAt: new Date().toISOString(),
      });
      progress.next({ type: 'questions', pending });
      progress.complete();
      await fixture.whenStable();
      expect(component['phase']()).toBe('questions');
      fixture.destroy();
      fixture = TestBed.createComponent(MktgAgentRunComponent);
      component = fixture.componentInstance;
      await fixture.whenStable();
      expect(component['phase']()).toBe('questions');
      expect(component['pendingQuestions']()).toEqual(pending.questions);
      expect(generate).toHaveBeenCalledTimes(1);
      expect(lastIntake).toHaveBeenCalledTimes(1);
      expect(query('mktg-run-start')).toBeNull();
    });

    it('restores an accepted writing attempt after the consumed URL reloads, without re-submitting', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      const request = generate.mock.calls[0]?.[0] as MktgGenerateRequest;
      TestBed.inject(MktgRunAttemptService).save({
        request,
        state: 'writing',
        requiresReattachment: true,
        attempt: { session: { agentId, sessionId: 'synthetic-writing', ownerToken: 'synthetic-proof' }, runId: 'b'.repeat(64), priorVersion: 0 },
        updatedAt: new Date().toISOString(),
      });
      useRecordedStateFixture(agentId, 'b'.repeat(64), 'writing');
      progress.next({ type: 'submitted' });
      queryParams.next(convertToParamMap({}));
      await fixture.whenStable();
      expect(progress.observed).toBe(true);
      fixture.destroy();
      fixture = TestBed.createComponent(MktgAgentRunComponent);
      component = fixture.componentInstance;
      await fixture.whenStable();
      expect(component['phase']()).toBe('running');
      expect(TestBed.inject(MktgAgentRunService).resume).toHaveBeenCalledTimes(1);
      expect(generate).toHaveBeenCalledTimes(1);
      expect(query('mktg-agent-run-submit-button')).toBeNull();
    });

    it.each(['project', 'subject'])('does not let accepted URL consumption mask a real %s change', async (change) => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      const progress = new Subject<MktgGenerateProgress>();
      generate.mockReturnValue(progress);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      progress.next({ type: 'submitted' });
      queryParams.next(convertToParamMap({}));
      await fixture.whenStable();
      expect(progress.observed).toBe(true);
      if (change === 'project') activeContext.set(PROJECT_2);
      else userSignal.set({ sub: 'synthetic-other-subject' } as User);
      await fixture.whenStable();
      expect(progress.observed).toBe(false);
      expect(component['freshMode']()).toBe(false);
      expect(component['intakeForm'].get('website_url')?.value).not.toBe(history.answers.website_url);
    });

    it('reads durable scalars before defaults, preserves blank optionals, and does not touch the accepted attempt on open', async () => {
      await configure('browser', agentId, { mode: 'new', questions: 'unrelated-token' });
      lastIntake.mockReturnValue(of(history));
      projects[PROJECT_1.slug] = { website_url: 'https://default.example' };
      rememberedAnswers[PROJECT_1.uid] = { github_url: { value: 'https://github.com/example/older', agentId, savedAt: new Date().toISOString() } };
      const attempts = TestBed.inject(MktgRunAttemptService);
      const consume = vi.spyOn(attempts, 'consume');
      const prepare = vi.spyOn(attempts, 'prepare');
      const reserve = vi.spyOn(attempts, 'reserve');
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['intakeForm'].get('website_url')?.value).toBe(history.answers.website_url);
      expect(component['intakeForm'].get('github_url')?.value).toBe('');
      expect(query('mktg-run-source-website_url')?.textContent).toContain('From last time');
      expect(query('mktg-run-waiting-notice')).toBeNull();
      expect(query('mktg-run-start')).not.toBeNull();
      expect(generate).not.toHaveBeenCalled();
      expect(consume).not.toHaveBeenCalled();
      expect(prepare).not.toHaveBeenCalled();
      expect(reserve).not.toHaveBeenCalled();
      expect(component['showIntakeForm']()).toBe(false);
    });

    it.each([agentId, 'brand-kit'])('labels answer-cache fallback from %s before Start without claiming no prior inputs', async (sourceAgent) => {
      await configure('browser', agentId, { mode: 'new' });
      rememberedAnswers[PROJECT_1.uid] = {
        github_url: { value: 'https://github.com/synthetic/remembered', agentId: sourceAgent, savedAt: new Date().toISOString() },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['sourceFields']().find((field) => field.key === 'github_url')).toMatchObject({
        value: 'https://github.com/synthetic/remembered',
        origin: sourceAgent === agentId ? 'Remembered on this device' : 'From your Brand Kit run',
      });
      expect(component['sourceNote']()).toBe('');
      expect(generate).not.toHaveBeenCalled();
    });

    it('keeps project-default priority and the unavailable-history warning with remembered fallbacks', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      projects[PROJECT_1.slug] = { repository_url: 'https://github.com/synthetic/default' };
      rememberedAnswers[PROJECT_1.uid] = {
        github_url: { value: 'https://github.com/synthetic/remembered', agentId, savedAt: new Date().toISOString() },
        website_url: { value: 'https://remembered.example', agentId, savedAt: new Date().toISOString() },
      };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['sourceFields']().find((field) => field.key === 'github_url')).toMatchObject({
        value: 'https://github.com/synthetic/default',
        origin: 'Suggested',
      });
      expect(component['sourceFields']().find((field) => field.key === 'website_url')).toMatchObject({
        value: 'https://remembered.example',
        origin: 'Remembered on this device',
      });
      expect(component['sourceNote']()).toContain('could not be loaded');
    });

    it.each([false, true])('merges partial durable fields with visit/device fields without replacing explicit blanks (visit=%s)', async (visit) => {
      await configure('browser', agentId, { mode: 'new' });
      const device = { project_name: 'Device name', website_url: 'https://device.example', github_url: 'https://github.com/synthetic/device' };
      storedRuns[PROJECT_1.uid] = storedRun(PROJECT_1.uid, 'Synthetic completed run', device);
      if (visit)
        TestBed.inject(MktgRunAttemptService).reserve({
          agentId,
          intake: MKTG_AGENT_INTAKES[agentId],
          projectUid: PROJECT_1.uid,
          answers: { github_url: 'https://github.com/synthetic/visit' },
        });
      lastIntake.mockReturnValue(of({ ...history, answers: { project_name: 'Durable name', website_url: '' } }));
      projects[PROJECT_1.slug] = { repository_url: 'https://github.com/synthetic/default' };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['sourceFields']().find((field) => field.key === 'project_name')).toMatchObject({ value: 'Durable name', origin: 'From last time' });
      expect(component['sourceFields']().find((field) => field.key === 'website_url')).toMatchObject({ value: '', origin: 'From last time' });
      expect(component['sourceFields']().find((field) => field.key === 'github_url')).toMatchObject({
        value: visit ? 'https://github.com/synthetic/visit' : device.github_url,
        origin: visit ? 'Saved in this visit' : 'Saved on this device',
      });
      expect(generate).not.toHaveBeenCalled();
    });

    it.each(['missing', 'failed'])('shows the %s dependency blocker and recovery before opening Edit', async (state) => {
      await configure('browser', 'brand-kit', { mode: 'new' });
      // A check that cannot reach the server tries again by itself (no button) and lands on the measured absence.
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      if (state === 'failed') resolveDependencies.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['showIntakeForm']()).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      expect(query('mktg-run-sources')?.contains(query('mktg-agent-run-missing-dependency'))).toBe(true);
      if (state === 'failed') {
        expect(resolveDependencies).toHaveBeenCalledTimes(2);
        expect(component['dependencyCheckFailed']()).toBe(false);
        expect(component['dependencyRetrying']()).toBe(false);
      }
      expect(query('mktg-agent-run-dependency-retry')).toBeNull();
      expect(query('mktg-run-sources')?.contains(query('mktg-agent-run-missing-dependency-link'))).toBe(true);
      component['onEditSources']();
      await fixture.whenStable();
      expect(host().querySelectorAll('[data-testid="mktg-agent-run-missing-dependency"]')).toHaveLength(1);
      expect(query('mktg-agent-run-form')?.contains(query('mktg-agent-run-missing-dependency'))).toBe(true);
      expect(generate).not.toHaveBeenCalled();
    });

    it('edits on this page then starts exactly one fresh run, showing only the working view', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      query('mktg-run-sources-edit')?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(component['showIntakeForm']()).toBe(true);
      const edit = query('mktg-run-sources-edit')?.querySelector('button');
      expect(edit?.getAttribute('aria-expanded')).toBe('true');
      expect(edit?.getAttribute('aria-controls')).toBe('mktg-run-intake-form');
      expect(query('mktg-agent-run-form')?.contains(document.activeElement)).toBe(true);
      component['intakeForm'].get('website_url')?.markAsDirty();
      component['intakeForm'].get('website_url')?.setValue('https://edited.example');
      await fixture.whenStable();
      query('mktg-run-sources-done')?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(query('mktg-run-source-website_url')?.textContent).toContain('Changed just now');
      expect(edit?.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(edit);
      component['onSubmit']();
      component['onSubmit']();
      await fixture.whenStable();
      expect(generate).toHaveBeenCalledTimes(1);
      expect(generate.mock.calls[0][0]).toMatchObject({ agentId, newRun: true, answers: { website_url: 'https://edited.example' } });
      expect(component['phase']()).toBe('running');
      expect(query('mktg-run-sources')).toBeNull();
      expect(query('mktg-agent-run-leave-note')?.textContent).toContain('You can leave this page');
      expect(component['intakeForm'].controls['website_url'].value).toBe('https://edited.example');
      expect(query('mktg-agent-run-result')).toBeNull();
    });

    it('keeps Run again idle until Start and retries a failed fresh request without losing its sources or mode', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      generate.mockReturnValue(
        of<MktgGenerateProgress>({ type: 'failed', failure: { eventType: 'runtime_error', reason: 'Synthetic failed session. Retry.' } })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(generate).not.toHaveBeenCalled();
      expect(component['showIntakeForm']()).toBe(false);
      component['onSubmit']();
      await fixture.whenStable();
      const request = generate.mock.calls[0]?.[0] as MktgGenerateRequest;
      expect(request).toMatchObject({ newRun: true, answers: { website_url: history.answers.website_url } });
      expect(component['runFailed']()).toBe(true);
      expect(component['phase']()).toBe('form');
      expect(query('mktg-agent-run-retry')).not.toBeNull();
      generate.mockReturnValue(of<MktgGenerateProgress>({ type: 'submitted' }));
      component['onRetryRun']();
      await fixture.whenStable();
      expect(generate).toHaveBeenCalledTimes(2);
      expect(generate).toHaveBeenLastCalledWith(request);
      expect(component['freshMode']()).toBe(true);
      expect(component['runFailed']()).toBe(false);
      expect(component['phase']()).toBe('running');
    });

    it('clears entry-only fresh mode when opening a sibling agent', async () => {
      await configure('browser', agentId, { mode: 'new', project: 'synthetic' });
      component['onOpenAgent']('brand-kit');
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['..', 'brand-kit'], {
        relativeTo: TestBed.inject(ActivatedRoute),
        queryParams: { project: null },
      });
    });

    it('keeps a deliberately cleared optional source blank through submit, save and reopening', async () => {
      await configure('browser', agentId, { mode: 'new' });
      projects[PROJECT_1.slug] = { repository_url: 'https://github.com/synthetic/default' };
      lastIntake.mockReturnValue(of({ ...history, answers: { ...history.answers, github_url: 'https://github.com/synthetic/previous' } }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].get('github_url')?.setValue('');
      component['onSubmit']();
      const submitted = generate.mock.calls[0]?.[0] as MktgGenerateRequest;
      expect(submitted.answers['github_url']).toBe('');
      lastIntake.mockReturnValue(of({ ...history, answers: submitted.answers }));
      queryParams.next(convertToParamMap({}));
      await fixture.whenStable();
      queryParams.next(convertToParamMap({ mode: 'new' }));
      await fixture.whenStable();
      expect(component['intakeForm'].get('github_url')?.value).toBe('');
      expect(component['sourceFields']().find((field) => field.key === 'github_url')?.value).toBe('');
    });

    it('toggles Edit back to the labelled summary when the disclosure is activated again', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const edit = query('mktg-run-sources-edit')?.querySelector('button');
      edit?.click();
      await fixture.whenStable();
      expect(edit?.getAttribute('aria-expanded')).toBe('true');
      edit?.click();
      await fixture.whenStable();
      expect(edit?.getAttribute('aria-expanded')).toBe('false');
      expect(query('mktg-run-source-website_url')?.textContent).toContain('From last time');
      expect(document.activeElement).toBe(edit);
    });

    it.each([1, 2])('explains %s missing files, keeping creation enabled but guarded until reattachment or explicit omission', async (count) => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of({ ...history, documentCount: count }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-run-reattach-documents')?.textContent).toContain(`(${count})`);
      expect(query('mktg-run-missing-files-note')?.textContent).toBe(
        count === 1
          ? '1 file from last time is not kept here. Re-attach it, or carry on without it.'
          : '2 files from last time are not kept here. Re-attach them, or carry on without them.'
      );
      expect(query('mktg-run-drop-missing')?.textContent?.trim()).toBe(count === 1 ? 'Continue without it' : 'Continue without them');
      expect(query('mktg-run-drop-missing')?.parentElement).toBe(query('mktg-run-reattach-documents')?.parentElement);
      expect(query('mktg-run-start')?.querySelector('button')?.disabled).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();
      query('mktg-run-reattach-documents')?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(host().querySelector('#mktg-run-documents')?.contains(document.activeElement)).toBe(true);
      component['onDropPriorFiles']();
      await fixture.whenStable();
      expect(component['submitDisabled']()).toBe(false);
    });

    it.each([true, false])('never infers upload identity from equal scalars/counts (shared history exists=%s)', async (accepted) => {
      await configure('browser', agentId, { mode: 'new' });
      const intake = MKTG_AGENT_INTAKES[agentId];
      const request = {
        agentId,
        intake,
        projectUid: PROJECT_1.uid,
        answers: history.answers,
        documents: [{ kind: 'file' as const, title: 'synthetic.txt', text: 'Synthetic source text.' }],
      };
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.reserve(request);
      const before = attempts.load(PROJECT_1.uid, agentId);
      // A failed first Generate before acknowledgement leaves only this reserved draft, not durable or completed-run history.
      lastIntake.mockReturnValue(of(accepted ? { ...history, documentCount: 1 } : null));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      // The shared snapshot may belong to another writer/run with equal scalars/counts.
      // It has no run-binding identifier; local synthetic.txt cannot be treated as that run's file.
      expect(component['documents']()).toHaveLength(accepted ? 0 : 1);
      if (!accepted) expect(component['documents']()[0]?.title).toBe('synthetic.txt');
      expect(component['missingDocuments']()).toBe(accepted ? 1 : 0);
      expect(component['priorDocumentCount']()).toBe(1);
      expect(component['intakeForm'].get('website_url')?.value).toBe(history.answers.website_url);
      expect(loadRun).toHaveBeenCalledWith(PROJECT_1.uid, agentId);
      expect(generate).not.toHaveBeenCalled();
      expect(attempts.load(PROJECT_1.uid, agentId)).toBe(before);
    });

    it('requires logo reattachment when a shared snapshot cannot be bound to this visit', async () => {
      await configure('browser', 'brand-kit', { mode: 'new' });
      const answers = { project_name: 'Synthetic brand', website_url: 'https://brand.example' };
      TestBed.inject(MktgRunAttemptService).reserve({
        agentId: 'brand-kit',
        intake: MKTG_AGENT_INTAKES['brand-kit'],
        projectUid: PROJECT_1.uid,
        answers,
        logoFiles: [{ name: 'local.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }],
      });
      lastIntake.mockReturnValue(of({ answers, documentCount: 0, logoCount: 1 }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['logoFiles']()).toEqual([]);
      expect(component['missingLogos']()).toBe(1);
      expect(generate).not.toHaveBeenCalled();
    });

    it.each([null, 503, 403])('labels fallback/defaults honestly and fails closed on denied history (%s)', async (status) => {
      await configure('browser', agentId, { mode: 'new' });
      if (status) lastIntake.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      projects[PROJECT_1.slug] = { website_url: 'https://default.example' };
      if (status === 503) storedRuns[PROJECT_1.uid] = storedRun(PROJECT_1.uid, 'Synthetic prior result', history.answers);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      if (status === 403) {
        expect(query('mktg-run-sources-denied')).toBeTruthy();
        expect(component['intakeForm'].get('website_url')?.value).toBe('');
        expect(component['submitDisabled']()).toBe(true);
      } else {
        const expected = status === 503 ? 'Saved on this device' : 'Suggested';
        expect(query('mktg-run-source-website_url')?.textContent).toContain(expected);
        expect(query('mktg-run-sources-note')?.textContent).toContain(status === 503 ? 'could not be loaded' : 'no previous run');
      }
      expect(generate).not.toHaveBeenCalled();
    });

    it('cancels late history on null project and resets when only mode changes', async () => {
      await configure('browser', agentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const response = new Subject<typeof history>();
      lastIntake.mockReturnValue(response);
      queryParams.next(convertToParamMap({ mode: 'new' }));
      await fixture.whenStable();
      expect(component['sourcesLoading']()).toBe(true);
      activeContext.set(null);
      await fixture.whenStable();
      response.next(history);
      expect(component['intakeForm'].get('website_url')?.value).toBe('');
      lastIntake.mockReturnValue(of(history));
      activeContext.set(PROJECT_2);
      await fixture.whenStable();
      expect(lastIntake).toHaveBeenLastCalledWith(PROJECT_2.uid, agentId);
      queryParams.next(convertToParamMap({}));
      await fixture.whenStable();
      expect(component['freshMode']()).toBe(false);
      expect(query('mktg-run-sources')).toBeNull();
    });

    it('drops a late private history response after the effective subject changes', async () => {
      await configure('browser', agentId, { mode: 'new' });
      const oldResponse = new Subject<typeof history>();
      lastIntake
        .mockReturnValueOnce(oldResponse)
        .mockReturnValue(of({ ...history, answers: { ...history.answers, website_url: 'https://other-subject.example' } }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      userSignal.set({ sub: 'other-synthetic-subject' } as User);
      await fixture.whenStable();
      oldResponse.next(history);
      expect(component['intakeForm'].get('website_url')?.value).toBe('https://other-subject.example');
      expect(generate).not.toHaveBeenCalled();
    });

    it('opens an accepted writing draft from fresh mode and keeps it intact on Start over', async () => {
      await configure('browser', agentId, { mode: 'new' });
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
      if (!type) throw new Error('Missing synthetic asset type');
      const attempts = TestBed.inject(MktgRunAttemptService);
      attempts.save({
        request: { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: history.answers },
        state: 'writing',
        attempt: { runId: 'b'.repeat(64), priorVersion: 0, session: { agentId, sessionId: 'synthetic-writing', ownerToken: 'synthetic-proof' } },
        updatedAt: new Date().toISOString(),
      });
      const saved = attempts.load(PROJECT_1.uid, agentId);
      useRecordedStateFixture(agentId, 'b'.repeat(64), 'writing'); // The click now verifies the still-active record, not its hint.
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-run-waiting-notice')?.textContent).toContain(`This ${mktgSentenceCaseLabel(type.itemLabel)} is being written.`);
      const open = query('mktg-run-waiting-open')?.querySelector('a');
      const url = new URL(open?.getAttribute('href') ?? '', 'https://synthetic.example');
      expect(url.pathname).toBe(`/mktg-os-agents/${agentId}`);
      expect(url.searchParams.get('run')).toBe('b'.repeat(64));
      expect(url.searchParams.get('project')).toBe(PROJECT_1.slug);
      expect(open?.classList.contains('p-button-text')).toBe(false);
      expect(query('mktg-run-waiting-continue')).toBeNull();
      expect(query('mktg-run-sources')).toBeNull();
      expect(component['showIntakeForm']()).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      component['onSubmit']();
      expect(generate).not.toHaveBeenCalled();
      query('mktg-run-waiting-start-over')?.click();
      discardPrompt()?.accept?.();
      await fixture.whenStable();
      expect(query('mktg-run-sources')).not.toBeNull();
      expect(attempts.load(PROJECT_1.uid, agentId)).toEqual(saved);
    });

    it.each(['writing', 'storing', 'questions'] as const)(
      'offers a public %s run from another browser through the existing one-shot summary read',
      async (state) => {
        await configure('browser', agentId, { mode: 'new' });
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
        if (!type) throw new Error('Missing synthetic asset type');
        listDocuments.mockReturnValue(
          of({ groups: [], runs: [{ project: PROJECT_1.uid, agentKey: type.agentKey, documentId: 'living', runId: 'c'.repeat(64), state }] })
        );
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        expect(query('mktg-run-waiting-notice')?.textContent).toContain(
          state === 'questions' ? 'This run is waiting for your answers.' : `This ${mktgSentenceCaseLabel(type.itemLabel)} is being written.`
        );
        const open = query('mktg-run-waiting-open')?.querySelector('a');
        expect(open?.getAttribute('href')).toContain(`run=${'c'.repeat(64)}`);
        if (state === 'questions') {
          expect(open?.textContent).toContain('Answer the questions');
          expect(open?.getAttribute('href')).toContain(`/mktg-os-agents/${agentId}?`);
        } else {
          expect(open?.textContent).toContain('Open it');
          expect(open?.getAttribute('href')).toContain(`/mktg-os-agents/${agentId}?`);
        }
        expect(query('mktg-run-waiting-continue')).toBeNull();
        expect(TestBed.inject(MktgRunAttemptService).load(PROJECT_1.uid, agentId)).toBeNull();
        expect(listDocuments).toHaveBeenCalledExactlyOnceWith(PROJECT_1.uid);
        expect(component['submitDisabled']()).toBe(true);
        expect(generate).not.toHaveBeenCalled();
      }
    );

    it.each(['browser', 'public'] as const)('dates stale waiting questions from the %s without starting another run', async (origin) => {
      await configure('browser', agentId, { mode: 'new' });
      const now = Date.parse('2026-10-28T12:00:00Z');
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
      try {
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
        if (!type) throw new Error('Missing living fixture');
        const startedAt = '2026-10-26T12:00:00Z';
        if (origin === 'public')
          listDocuments.mockReturnValue(
            of({
              groups: [],
              runs: [{ project: PROJECT_1.uid, agentKey: type.agentKey, documentId: 'living', runId: 'c'.repeat(64), state: 'questions', startedAt }],
            })
          );
        else {
          const pending: MktgRunQuestionsPending = {
            attempt: { priorVersion: 0, session: { agentId, sessionId: 'synthetic-stale', ownerToken: 'synthetic-proof' } },
            questionsId: 'synthetic-stale-block',
            questions: [],
          };
          useRecordedQuestionsFixture(pending, startedAt);
          vi.spyOn(TestBed.inject(MktgRunAttemptService), 'load').mockReturnValue({
            request: { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: {} },
            attempt: pending.attempt,
            state: 'questions',
            updatedAt: startedAt,
            pendingQuestions: pending,
          });
        }
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        expect(query('mktg-run-waiting-notice')?.textContent).toContain(
          'Waiting for your answers since 26 Oct. Continue to answer them — if the agent no longer responds, start over.'
        );
        expect(query(origin === 'browser' ? 'mktg-run-waiting-continue' : 'mktg-run-waiting-open')).not.toBeNull();
        expect(query('mktg-run-waiting-start-over')).not.toBeNull();
        expect(generate).not.toHaveBeenCalled();
        expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
      } finally {
        clock.mockRestore();
      }
    });

    it.each(['empty', 'error', 'unavailable', 'failed', 'other-project', 'other-asset'] as const)(
      'keeps fresh Sources without a notice on %s discovery',
      async (state) => {
        await configure('browser', agentId, { mode: 'new' });
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
        if (!type) throw new Error('Missing synthetic asset type');
        if (state === 'error') listDocuments.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
        else
          listDocuments.mockReturnValue(
            of({
              groups: [],
              progressUnavailable: state === 'unavailable',
              runs:
                state === 'empty'
                  ? []
                  : [
                      {
                        project: state === 'other-project' ? PROJECT_2.uid : PROJECT_1.uid,
                        agentKey: state === 'other-asset' ? 'synthetic-other-asset' : type.agentKey,
                        documentId: 'living',
                        runId: 'c'.repeat(64),
                        state: state === 'failed' ? 'failed' : 'writing',
                      },
                    ],
            })
          );
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        expect(query('mktg-run-waiting-notice')).toBeNull();
        expect(query('mktg-run-sources')).not.toBeNull();
        expect(generate).not.toHaveBeenCalled();
      }
    );

    it('updates a returned fresh page when its service-held ACK lands after that page mounted', async () => {
      await configure('browser', agentId, { mode: 'new' });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-run-waiting-notice')).toBeNull();
      TestBed.inject(MktgRunAttemptService).save({
        request: { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: history.answers },
        state: 'writing',
        attempt: { runId: 'b'.repeat(64), priorVersion: 0, session: { agentId, sessionId: 'synthetic-late-ack', ownerToken: 'synthetic-proof' } },
        updatedAt: new Date().toISOString(),
      });
      TestBed.inject(MktgAgentRunService).acknowledgementVersion.update((version) => version + 1);
      await fixture.whenStable();
      expect(query('mktg-run-waiting-open')?.querySelector('a')?.getAttribute('href')).toContain(`run=${'b'.repeat(64)}`);
      expect(query('mktg-run-sources')).toBeNull();
      expect(generate).not.toHaveBeenCalled();
    });

    const activeConflict = (): MktgActiveRunConflict => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
      if (!type) throw new Error('Missing synthetic asset');
      const conflict: MktgActiveRunConflict = {
        code: MKTG_RUN_ACTIVE,
        message: 'A run is in progress.',
        activeRunId: 'b'.repeat(64),
        state: 'questions',
        agentKey: type.agentKey,
        documentId: 'living',
        startedBy: 'Another writer',
        startedByViewer: false,
        startedAt: '2026-10-19T12:00:00.000Z',
      };
      vi.mocked(TestBed.inject(MktgAgentRunService).recheckActiveConflict).mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: conflict }))
      );
      // 144-D: a cached/conflicting hint is not enough; the click's live selected-record read confirms this fixture.
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
        of({
          project: PROJECT_1.uid,
          type,
          documentId: 'living',
          revisions: [],
          approvedCurrent: null,
          runs: [
            {
              project: PROJECT_1.uid,
              agentKey: type.agentKey,
              documentId: 'living',
              runId: conflict.activeRunId,
              state: conflict.state,
              startedAt: conflict.startedAt,
            },
          ],
        })
      );
      return conflict;
    };

    it.each(['absent', 'completed', 'discarded', 'superseded', 'failed'] as const)(
      'starts without a stale discard dialog when the click reads %s',
      async (state) => {
        await configure('browser', agentId, { mode: 'new' });
        const conflict = activeConflict();
        const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
        if (!type) throw new Error('Missing synthetic asset');
        lastIntake.mockReturnValue(of(history));
        activeContext.set(PROJECT_1);
        await fixture.whenStable();
        const attempts = TestBed.inject(MktgRunAttemptService);
        attempts.save({
          request: { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: history.answers },
          attempt: { runId: conflict.activeRunId, priorVersion: 0, session: { agentId, sessionId: 'synthetic-finished', ownerToken: 'synthetic-proof' } },
          state: 'writing',
          updatedAt: conflict.startedAt,
        });
        component['waitingRun'].set(null);
        component['existingRun'].set(null);
        const read = vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument);
        read.mockReturnValue(
          of({
            project: PROJECT_1.uid,
            type,
            documentId: 'living',
            revisions: [],
            approvedCurrent: null,
            runs:
              state === 'absent'
                ? []
                : [
                    {
                      project: PROJECT_1.uid,
                      agentKey: type.agentKey,
                      documentId: 'living',
                      runId: conflict.activeRunId,
                      state,
                      startedAt: conflict.startedAt,
                    },
                  ],
          })
        );
        component['onSubmit']();
        expect(read).toHaveBeenLastCalledWith(PROJECT_1.uid, type.agentKey, 'living', false, conflict.activeRunId, false, conflict.activeRunId);
        expect(confirmationService.confirm).not.toHaveBeenCalled();
        expect(generate).toHaveBeenCalledOnce();
        expect(attempts.load(PROJECT_1.uid, agentId)).toBeNull();
      }
    );

    it('replays a stale POST conflict once after a fresh completed record, without opening a modal', async () => {
      await configure('browser', agentId, { mode: 'new' });
      const conflict = activeConflict();
      const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === agentId);
      if (!type) throw new Error('Missing synthetic asset');
      lastIntake.mockReturnValue(of(history));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
        of({
          project: PROJECT_1.uid,
          type,
          documentId: 'living',
          revisions: [],
          approvedCurrent: null,
          runs: [],
        })
      );
      generate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: conflict })));
      const replay = vi.mocked(TestBed.inject(MktgAgentRunService).recheckActiveConflict).mockReturnValue(of({ type: 'submitted' }));
      component['onSubmit']();
      expect(replay).toHaveBeenCalledOnce();
      expect(confirmationService.confirm).not.toHaveBeenCalled();
      expect(generate).toHaveBeenCalledOnce();
      expect(component['phase']()).toBe('running');
    });

    it('confirms Sources-first discard, opens progress on Keep it, and does not ask twice before one explicit Create', async () => {
      await configure('browser', agentId, { mode: 'new' });
      const conflict = activeConflict();
      lastIntake.mockReturnValue(of(history));
      listDocuments.mockReturnValue(
        of({ groups: [], runs: [{ project: PROJECT_1.uid, agentKey: conflict.agentKey, documentId: 'living', runId: conflict.activeRunId, state: 'writing' }] })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      query('mktg-run-waiting-start-over')?.click();
      expect(discardPrompt()).toMatchObject({
        header: 'Discard the messaging framework run?',
        message: 'Its questions and progress will be lost.',
        acceptLabel: 'Discard and start over',
        rejectLabel: 'Keep it',
        rejectButtonProps: { text: true },
      });
      discardPrompt()?.reject?.(ConfirmEventType.REJECT);
      await fixture.whenStable();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['/mktg-os-agents', agentId],
        expect.objectContaining({
          queryParams: expect.objectContaining({ project: PROJECT_1.slug, run: conflict.activeRunId, mode: null }),
        })
      );
      expect(generate).not.toHaveBeenCalled();
      // The router mock keeps this fixture mounted; reopen the discard branch explicitly.
      query('mktg-run-waiting-start-over')?.click();
      discardPrompt()?.accept?.();
      await fixture.whenStable();
      expect(query('mktg-run-waiting-notice')).toBeNull();
      expect(query('mktg-run-sources')).not.toBeNull();
      expect(generate).not.toHaveBeenCalled();
      component['onSubmit']();
      component['onSubmit']();
      await fixture.whenStable();
      expect(confirmationService.confirm).toHaveBeenCalledTimes(2);
      expect(generate).toHaveBeenCalledOnce();
    });

    it('guards a full-form Create with a known active server run and invalidates a late consent after project change', async () => {
      await configure('browser', agentId);
      const conflict = activeConflict();
      listDocuments.mockReturnValue(
        of({ groups: [], runs: [{ project: PROJECT_1.uid, agentKey: conflict.agentKey, documentId: 'living', runId: conflict.activeRunId, state: 'writing' }] })
      );
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].patchValue(history.answers);
      await fixture.whenStable();
      component['onSubmit']();
      const dialog = discardPrompt();
      expect(dialog?.header).toBe('Discard the messaging framework run?');
      expect(generate).not.toHaveBeenCalled();
      activeContext.set(PROJECT_2);
      await fixture.whenStable();
      dialog?.accept?.();
      expect(generate).not.toHaveBeenCalled();
    });

    it('does not open a discard dialog when no active record or accepted browser draft exists', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      expect(confirmationService.confirm).not.toHaveBeenCalled();
      expect(generate).toHaveBeenCalledOnce();
    });

    it.each(['open', 'discard', 'review', 'stale'] as const)('handles a validated 409 with the distinct owner dialog and %s choice', async (choice) => {
      await configure('browser', agentId, { mode: 'new' });
      const conflict = activeConflict();
      lastIntake.mockReturnValue(of(history));
      generate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: conflict }))).mockReturnValue(of({ type: 'submitted' }));
      vi.mocked(TestBed.inject(MktgAgentRunService).canRetryActiveConflict).mockReturnValue(choice !== 'review');
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      await fixture.whenStable();
      const request = generate.mock.calls[0][0] as MktgGenerateRequest;
      expect(component['waitingRun']()).toMatchObject({ startedAt: conflict.startedAt });
      expect(component['existingRun']()).toMatchObject({ startedAt: conflict.startedAt });
      expect(discardPrompt()).toMatchObject({
        header: "Another writer's Messaging framework run is in progress",
        rejectLabel: 'Open it',
        acceptLabel: 'Discard and start over',
      });
      if (choice === 'stale') {
        const dialog = discardPrompt();
        userSignal.set({ sub: 'synthetic-other-subject' } as User);
        await fixture.whenStable();
        dialog?.accept?.();
        expect(generate).toHaveBeenCalledOnce();
      } else if (choice === 'open') {
        discardPrompt()?.reject?.(ConfirmEventType.REJECT);
        expect(generate).toHaveBeenCalledOnce();
        expect(TestBed.inject(Router).navigate).toHaveBeenLastCalledWith(
          ['/mktg-os-agents', agentId],
          expect.objectContaining({ queryParams: expect.objectContaining({ run: conflict.activeRunId, project: PROJECT_1.slug, mode: null }) })
        );
      } else {
        discardPrompt()?.accept?.();
        await fixture.whenStable();
        if (choice === 'discard') expect(generate).toHaveBeenNthCalledWith(2, request, conflict.activeRunId);
        else {
          expect(generate).toHaveBeenCalledOnce();
          expect(component['errorText']()).toContain('cannot be replayed safely');
          expect(component['intakeForm'].get('website_url')?.value).toBe(request.answers['website_url']);
          component['onSubmit']();
          expect(generate.mock.calls[1][0]).toMatchObject({ discard: conflict.activeRunId, newRun: true });
        }
      }
    });

    it.each(['fresh-conflict', 'started'] as const)('rechecks the catalog guard on focus and handles %s without another submit', async (outcome) => {
      await configure('browser', agentId, { mode: 'new' });
      const conflict = activeConflict();
      const recheck = vi.mocked(TestBed.inject(MktgAgentRunService).recheckActiveConflict);
      lastIntake.mockReturnValue(of(history));
      generate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: conflict })));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      await fixture.whenStable();
      const dialog = discardPrompt();
      const fresh = { ...conflict, activeRunId: 'c'.repeat(64), startedByViewer: true, startedAt: '2026-10-19T13:00:00Z' };
      if (outcome === 'started') recheck.mockReturnValue(of({ type: 'submitted' }));
      else recheck.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: fresh })));
      const notice = vi.spyOn(TestBed.inject(MessageService), 'add');
      const close = vi.spyOn(confirmationService, 'close');
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
      expect(recheck).toHaveBeenCalledTimes(2);
      expect(recheck.mock.calls[0][0]).toBe(generate.mock.calls[0][0]);
      expect(recheck.mock.calls[1][0]).toBe(generate.mock.calls[0][0]);
      expect(generate).toHaveBeenCalledOnce();
      if (outcome === 'started') {
        expect(close).toHaveBeenCalledOnce();
        expect(notice).toHaveBeenCalledWith(expect.objectContaining({ detail: 'The earlier run has finished — yours started.' }));
        expect(component['phase']()).toBe('running');
      } else {
        expect(discardPrompt()).toBe(dialog);
        expect(dialog?.header).toBe('Your Messaging framework run is in progress');
        expect(dialog?.message).toContain('19 Oct 2026');
        expect(close).not.toHaveBeenCalled();
        dialog?.reject?.(ConfirmEventType.REJECT);
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ queryParams: expect.objectContaining({ run: fresh.activeRunId }) })
        );
      }
    });

    it.each(['timeout', 'denied', 'network'] as const)('returns accepted recheck %s failures to the editable form without another start', async (failure) => {
      await configure('browser', agentId, { mode: 'new' });
      const conflict = activeConflict();
      lastIntake.mockReturnValue(of(history));
      generate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: conflict })));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      await fixture.whenStable();
      const events = new Subject<MktgGenerateProgress>();
      const recheck = vi.mocked(TestBed.inject(MktgAgentRunService).recheckActiveConflict);
      recheck.mockReturnValue(events);
      window.dispatchEvent(new Event('focus'));
      events.next({ type: 'submitted' });
      expect(component['phase']()).toBe('running');
      let error: Error = new TimeoutError();
      if (failure === 'denied') error = new HttpErrorResponse({ status: 403 });
      if (failure === 'network') error = new HttpErrorResponse({ status: 0 });
      events.error(error);
      await fixture.whenStable();
      expect(component['phase']()).toBe('form');
      expect(component['navigating']()).toBe(false);
      expect(component['recheckingAttempt']()).toBe(false);
      expect(component['writingStretch']()).toBe(false);
      expect(component['navigation']()).toBeNull();
      expect(component['waitingRun']()).toBeNull();
      expect(component['intakeForm'].get('website_url')?.value).toBe(history.answers['website_url']);
      expect(host().textContent).toContain('The original start could not be confirmed');
      expect(query('mktg-run-sources')).not.toBeNull();
      window.dispatchEvent(new Event('focus'));
      expect(generate).toHaveBeenCalledOnce();
      expect(recheck).toHaveBeenCalledTimes(2);
    });

    it('does not automatically loop when the server rejects an already-discarding retry', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      generate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: activeConflict() })));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onSubmit']();
      discardPrompt()?.accept?.();
      await fixture.whenStable();
      expect(generate).toHaveBeenCalledTimes(2);
      expect(discardPrompt()?.acceptLabel).toBe('Discard and start over');
    });

    it('consumes visit-only receiver conflict metadata, never serializes it, and uses the one-off title variant', async () => {
      await configure('browser', agentId);
      const conflict = activeConflict();
      const attempts = TestBed.inject(MktgRunAttemptService);
      const request = { agentId, intake: MKTG_AGENT_INTAKES[agentId], projectUid: PROJECT_1.uid, answers: history.answers };
      attempts.save({ request, state: 'failed', activeRunConflict: conflict, updatedAt: new Date().toISOString() });
      expect(JSON.stringify({ ...localStorage })).not.toContain(MKTG_RUN_ACTIVE);
      const token = attempts.prepare(request, true);
      queryParams.next(convertToParamMap({ questions: token }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(discardPrompt()?.rejectLabel).toBe('Open it');
      expect(attempts.load(PROJECT_1.uid, agentId)?.activeRunConflict).toBeUndefined();
      expect(generate).not.toHaveBeenCalled();
      const oneOff = MKTG_DOCUMENT_TYPES.find((type) => type.kind === 'run');
      if (!oneOff) throw new Error('Missing synthetic one-off type');
      expect(mktgActiveRunConflictHeading({ ...conflict, agentKey: oneOff.agentKey })).toBe(
        `Your ${mktgSentenceCaseLabel(oneOff.itemLabel)} run is in progress`
      );
    });

    it.each(['continue', 'keep-it', 'start-over', 'dismiss'])('offers a waiting draft on a fresh visit, then %s without another Generate', async (choice) => {
      await configure('browser', agentId, { mode: 'new' });
      const attempts = TestBed.inject(MktgRunAttemptService);
      const request = { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: history.answers };
      const pending: MktgRunQuestionsPending = {
        attempt: { session: { agentId, sessionId: 'synthetic-waiting', ownerToken: 'synthetic-proof' }, priorVersion: 0 },
        questionsId: 'abc12345',
        questions: [{ key: 'goal', label: 'Goal', question: 'Which goal?', why: '', suggestedAnswer: 'Adoption', basis: [] }],
      };
      useRecordedQuestionsFixture(pending);
      attempts.save({ request, attempt: pending.attempt, state: 'questions', pendingQuestions: pending, updatedAt: new Date().toISOString() });
      const saved = attempts.load(PROJECT_1.uid, agentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-run-waiting-notice')?.textContent).toContain('This run is waiting for your answers.');
      expect(query('mktg-run-sources')).toBeNull();
      expect(component['showIntakeForm']()).toBe(false);
      expect(component['submitDisabled']()).toBe(true);
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      navigate.mockClear();
      if (choice === 'continue' || choice === 'keep-it') {
        if (choice === 'keep-it') {
          query('mktg-run-waiting-start-over')?.click();
          discardPrompt()?.reject?.(ConfirmEventType.REJECT);
        } else query('mktg-run-waiting-continue')?.querySelector('button')?.click();
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
          ['/mktg-os-agents', agentId],
          expect.objectContaining({
            queryParams: expect.objectContaining({ mode: null, run: pending.attempt.runId }),
            replaceUrl: true,
          })
        );
        queryParams.next(convertToParamMap({ run: pending.attempt.runId })); // G: emit the selected active-run destination, never the reader.
        await fixture.whenStable();
        expect(component['phase']()).toBe('questions');
        expect(component['questionsPending']()).toEqual(pending);
        expect(component['intakeForm'].get('website_url')?.value).toBe(history.answers.website_url);
        expect(query('mktg-run-questions-return-note')?.textContent).toContain('Documents › Started runs › Answer the questions.');
      } else if (choice === 'dismiss') {
        query('mktg-run-waiting-start-over')?.click();
        discardPrompt()?.reject?.(ConfirmEventType.CANCEL);
        await fixture.whenStable();
        expect(navigate).not.toHaveBeenCalled();
        expect(query('mktg-run-waiting-notice')).not.toBeNull();
        expect(attempts.load(PROJECT_1.uid, agentId)).toEqual(saved);
      } else {
        query('mktg-run-waiting-start-over')?.click();
        discardPrompt()?.accept?.();
        await fixture.whenStable();
        expect(query('mktg-run-waiting-continue')).toBeNull();
        expect(query('mktg-run-sources')).not.toBeNull();
        expect(component['phase']()).toBe('form');
        expect(query('mktg-run-waiting-notice')).toBeNull();
        expect(attempts.load(PROJECT_1.uid, agentId)).toEqual(saved);
      }
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    });

    it('does not consume a questions token in fresh mode, then resumes that same block when fresh mode is removed', async () => {
      await configure('browser', agentId, { mode: 'new' });
      const attempts = TestBed.inject(MktgRunAttemptService);
      const request = { agentId, projectUid: PROJECT_1.uid, intake: MKTG_AGENT_INTAKES[agentId], answers: history.answers };
      const pending: MktgRunQuestionsPending = {
        attempt: { session: { agentId, sessionId: 'synthetic-session', ownerToken: 'synthetic-proof' }, priorVersion: 0 },
        questionsId: 'abc12345',
        questions: [{ key: 'goal', label: 'Goal', question: 'Which goal?', why: 'Synthetic gap', suggestedAnswer: 'Adoption', basis: [] }],
      };
      useRecordedQuestionsFixture(pending);
      attempts.save({ request, attempt: pending.attempt, state: 'questions', pendingQuestions: pending, updatedAt: new Date().toISOString() });
      const token = attempts.prepare(request, true);
      queryParams.next(convertToParamMap({ mode: 'new', questions: token }));
      const consume = vi.spyOn(attempts, 'consume');
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(consume).not.toHaveBeenCalled();
      queryParams.next(convertToParamMap({ questions: token }));
      await fixture.whenStable();
      expect(consume).toHaveBeenCalledWith(token, PROJECT_1.uid, agentId);
      expect(component['phase']()).toBe('questions');
      expect(component['pendingQuestions']()).toEqual(pending.questions);
      expect(generate).not.toHaveBeenCalled();
      expect(answerQuestions).not.toHaveBeenCalled();
    });

    it('keeps absent scalar keys eligible for suggested defaults, without erasing recorded blanks', async () => {
      await configure('browser', agentId, { mode: 'new' });
      lastIntake.mockReturnValue(of(history));
      projects[PROJECT_1.slug] = { description: 'Synthetic suggested description.' };
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const key = MKTG_AGENT_INTAKES[agentId].fields.find((field) => field.prefill === 'project-description')?.key ?? '';
      expect(key).not.toBe('');
      expect(component['sourceFields']().find((field) => field.key === key)).toMatchObject({
        value: 'Synthetic suggested description.',
        origin: 'Suggested',
      });
      expect(component['sourceFields']().find((field) => field.key === 'github_url')).toMatchObject({ value: '', origin: 'From last time' });
    });

    it('clears private non-fresh inputs on null context and restores the same project afresh', async () => {
      await configure('browser', agentId);
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['intakeForm'].get('website_url')?.setValue('https://edited.example');
      const reads = loadRun.mock.calls.length;
      activeContext.set(null);
      await fixture.whenStable();
      expect(component['intakeForm'].get('website_url')?.value).toBeFalsy();
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(component['intakeForm'].get('website_url')?.value).not.toBe('https://edited.example');
      expect(loadRun).toHaveBeenCalledTimes(reads + 1);
    });

    it('opens the logo section from a keyboard-operable reattachment control', async () => {
      await configure('browser', 'brand-kit', { mode: 'new' });
      lastIntake.mockReturnValue(of({ ...history, logoCount: 1 }));
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      const action = query('mktg-run-reattach-logos')?.querySelector('button');
      expect(action?.getAttribute('aria-controls')).toBe('mktg-run-logos');
      action?.click();
      await fixture.whenStable();
      expect(host().querySelector('#mktg-run-logos')?.contains(document.activeElement)).toBe(true);
    });

    it('does not read private history or files during SSR', async () => {
      await configure('server', agentId, { mode: 'new' });
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      expect(query('mktg-agent-run-checking')).not.toBeNull();
      expect(query('mktg-run-source-website_url')).toBeNull();
      expect(lastIntake).not.toHaveBeenCalled();
      expect(loadRun).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });
  });

  it('restores the ICP request before a conflict handoff recheck opens its exact document receipt', async () => {
    await configure('browser', 'icp');
    const intake = MKTG_AGENT_INTAKES['icp'];
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.catalogAgentId === intake.agentId);
    if (!type) throw new Error('Missing synthetic ICP type');
    const request: MktgGenerateRequest = { agentId: intake.agentId, intake, projectUid: PROJECT_1.uid, answers: {} };
    const conflict: MktgActiveRunConflict = {
      code: MKTG_RUN_ACTIVE,
      message: 'A run is in progress.',
      activeRunId: 'b'.repeat(64),
      state: 'writing',
      agentKey: type.agentKey,
      documentId: 'living',
      startedBy: 'Synthetic writer',
      startedByViewer: true,
      startedAt: '2026-10-19T12:00:00Z',
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    attempts.save({ request, state: 'failed', activeRunConflict: conflict, updatedAt: new Date().toISOString() });
    const token = attempts.prepare(request, true);
    const run = { ...storedRun(PROJECT_1.uid, '# Synthetic ICP', {}), agentId: intake.agentId };
    const location = { agentKey: type.agentKey, documentId: 'living', revisionId: `000001-${'a'.repeat(64)}` };
    run.versions[0].documentLocation = location;
    const attempt = {
      runId: 'c'.repeat(64),
      priorVersion: 0,
      session: { agentId: intake.agentId, sessionId: 'synthetic-recheck', ownerToken: 'synthetic-proof' },
    };
    const events = new Subject<MktgGenerateProgress>();
    const recheck = vi.mocked(TestBed.inject(MktgAgentRunService).recheckActiveConflict);
    recheck.mockReturnValue(events);
    vi.mocked(TestBed.inject(MktgDocumentStoreService).getDocument).mockReturnValue(
      of({
        project: PROJECT_1.uid,
        type,
        documentId: 'living',
        revisions: [],
        approvedCurrent: null,
        runs: [],
      })
    ); // Fresh record says the former conflict ended; only then replay the retained request.
    queryParams.next(convertToParamMap({ questions: token }));
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    expect(component['activeRequest']).toEqual(request);
    events.next({ type: 'submitted' });
    expect(component['activeRequest']).toEqual(request);
    expect(component['phase']()).toBe('running');
    window.dispatchEvent(new Event('focus'));
    expect(recheck).toHaveBeenCalledOnce();
    events.next(mktgRunProgressFixture('document', run, 1, attempt));
    await fixture.whenStable();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['..', 'documents', type.agentKey, 'living'],
      expect.objectContaining({ queryParams: expect.objectContaining({ revision: location.revisionId }) })
    );
    expect(component['errorText']()).not.toContain('The completed run could not be opened');
    expect(generate).not.toHaveBeenCalled();
    events.complete();
  });

  it('leaves the running phase on terminal failure, keeps typed inputs and offers Retry', async () => {
    await configure();
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    const before = component['intakeForm'].getRawValue();
    const request: MktgGenerateRequest = {
      agentId: SHELL_AGENT.id,
      projectUid: PROJECT_1.uid,
      intake: SHELL_INTAKE,
      answers: before,
      feedback: 'Keep the revision feedback.',
    };
    component['activeRequest'] = request;
    component['phase'].set('running');
    component['onProgress']({ type: 'failed', failure: { eventType: 'runtime_error', reason: 'The agent could not start. Retry.' } }, PROJECT_1.uid);
    fixture.detectChanges();
    expect(component['phase']()).toBe('form');
    expect(component['intakeForm'].getRawValue()).toEqual(before);
    expect(query('mktg-agent-run-error')?.textContent).toContain('The agent could not start. Retry.');
    expect(query('mktg-agent-run-retry')?.textContent).toContain('Retry');
    const actions = query('mktg-agent-run-error-actions');
    expect(actions?.classList.contains('mt-3')).toBe(true);
    expect(actions?.classList.contains('flex')).toBe(true);
    expect(actions?.classList.contains('gap-2')).toBe(true);
    expect(actions?.contains(query('mktg-agent-run-retry'))).toBe(true);
    expect(component['activeRequest']).toBe(request);
    component['intakeForm'].reset(); // Retry must not rebuild from a subsequently edited form.
    component['onRetryRun']();
    expect(generate).toHaveBeenLastCalledWith(request);
    expect(generate.mock.calls.at(-1)?.[0].feedback).toBe('Keep the revision feedback.');
  });

  for (const agentId of ['not-catalogued', MKTG_AGENTS.find((agent) => agent.status === 'coming-soon')?.id ?? 'not-catalogued']) {
    it(`redirects unrunnable ${agentId} to the Kit`, async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        await configure('browser', agentId);
        expect(navigate).toHaveBeenCalledWith(['..'], expect.objectContaining({ queryParams: { project: null }, replaceUrl: true }));
      } finally {
        navigate.mockRestore();
      }
    });
  }

  it.each([false, true])('restores an ICP failure without rechecking the dead session; explicit Retry starts here (reattach=%s)', async (reattach) => {
    await configure('browser', ICP_INTAKE.agentId);
    const attempts = TestBed.inject(MktgRunAttemptService);
    const request: MktgGenerateRequest = {
      projectUid: PROJECT_1.uid,
      agentId: ICP_INTAKE.agentId,
      intake: ICP_INTAKE,
      answers: { project_name: 'Retained synthetic ICP', github_url: 'https://github.com/synthetic-org/synthetic-orbit' },
      feedback: 'Keep this synthetic retry feedback',
    };
    attempts.save({
      request,
      state: 'failed',
      requiresReattachment: reattach,
      updatedAt: new Date().toISOString(),
      attempt: {
        runId: 'b'.repeat(64),
        priorVersion: 0,
        session: { agentId: ICP_INTAKE.agentId, sessionId: 'synthetic-dead-session', ownerToken: 'synthetic-proof' },
      },
      pendingQuestions: {
        questionsId: 'a'.repeat(64),
        questions: [],
        attempt: { priorVersion: 0, session: { agentId: ICP_INTAKE.agentId, sessionId: 'synthetic-dead-session', ownerToken: 'synthetic-proof' } },
      },
    });
    const token = attempts.prepare(request, true);
    queryParams.next(convertToParamMap({ questions: token, project: PROJECT_1.slug }));
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component['phase']()).toBe('form');
    expect(component['intakeForm'].get('project_name')?.value).toBe(request.answers['project_name']);
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    if (reattach) {
      expect(query('mktg-agent-run-retry')).toBeNull();
      expect(query('mktg-agent-run-error')?.textContent).toContain('Reattach');
    } else {
      const prepare = vi.spyOn(attempts, 'prepare');
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      navigate.mockClear();
      query('mktg-agent-run-retry')?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(prepare).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledExactlyOnceWith([], expect.objectContaining({ queryParams: { questions: null }, replaceUrl: true }));
      expect(generate).toHaveBeenCalledExactlyOnceWith(request);
      expect(component['phase']()).toBe('running');
      expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    }
  });

  it('restores an intake-only transport signal to the form, never a document or automatic submission', async () => {
    await configure();
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    component['onProgress'](
      {
        type: 'restored',
        message: 'Your intake was restored. Reattach uploaded files and press Generate explicitly.',
        pending: {
          request: { agentId: SHELL_AGENT.id, projectUid: PROJECT_1.uid, intake: SHELL_INTAKE, answers: { project_name: 'Recovered synthetic project' } },
          state: 'failed',
          updatedAt: new Date().toISOString(),
          requiresReattachment: true,
        },
      },
      PROJECT_1.uid
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component['phase']()).toBe('form');
    expect(component['intakeForm'].get('project_name')?.value).toBe('Recovered synthetic project');
    expect(query('mktg-agent-run-error')?.textContent).toContain('Reattach uploaded files');
    expect(query('mktg-agent-run-error')?.textContent).toContain('press Generate explicitly');
    expect(generate).not.toHaveBeenCalled();
  });

  it.each([false, true])('restores accepted questions from serialized file intake with a live return token=%s', async (withToken) => {
    await configure();
    const questions: MktgRunQuestionsPending = {
      attempt: { session: { agentId: SHELL_AGENT.id, sessionId: 'synthetic-file-session', ownerToken: 'synthetic-owner' }, priorVersion: 0 },
      questionsId: 'abc12345',
      questions: [{ key: 'source', label: 'Source', question: 'Which original source should be used?', why: '', suggestedAnswer: '', basis: [] }],
    };
    const pending: MktgPendingGeneration = {
      request: { agentId: SHELL_AGENT.id, projectUid: PROJECT_1.uid, intake: SHELL_INTAKE, answers: { project_name: 'Recovered file intake' } },
      state: 'questions',
      updatedAt: new Date().toISOString(),
      requiresReattachment: true,
      pendingQuestions: questions,
    };
    const attempts = TestBed.inject(MktgRunAttemptService);
    attempts.save(pending);
    const restored = TestBed.runInInjectionContext(() => new MktgRunAttemptService()).load(PROJECT_1.uid, SHELL_AGENT.id);
    if (!restored) throw new Error('Missing serialized synthetic questions');
    vi.spyOn(attempts, 'load').mockReturnValue(restored);
    const token = withToken ? attempts.prepare(restored.request, true) : 'synthetic-token-lost-after-reload';
    Object.defineProperty(TestBed.inject(ActivatedRoute).snapshot, 'queryParamMap', { value: convertToParamMap({ questions: token }), configurable: true });
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component['phase']()).toBe('questions');
    expect(component['questionsPending']()).toEqual(questions);
    expect(host().textContent).toContain('Which original source should be used?');
    expect(query('mktg-agent-run-error')?.textContent ?? '').not.toContain('Reattach');
    expect(generate).not.toHaveBeenCalled();
    const answers: MktgRunAnswer[] = [{ key: 'source', text: 'Use the original uploaded source.', origin: 'requester' }];
    component['onAnswerQuestions'](answers);
    expect(answerQuestions).toHaveBeenCalledExactlyOnceWith(restored.request, questions, answers);
    expect(generate).not.toHaveBeenCalled();
  });

  it('uses fresh restored IDs so mounted tag controls match each project’s submitted document', async () => {
    const intake = Object.values(MKTG_AGENT_INTAKES).find((entry) => (entry.documents?.tags?.length ?? 0) >= 2);
    const tags = intake?.documents?.tags;
    if (!intake || !tags) throw new Error('Missing catalog tagged-intake fixture');
    await configure('browser', intake.agentId);
    const attempts = TestBed.inject(MktgRunAttemptService);
    for (const [context, tag] of [
      [PROJECT_1, tags[0].value],
      [PROJECT_2, tags[1].value],
    ] as const) {
      attempts.save({
        request: {
          agentId: intake.agentId,
          projectUid: context.uid,
          intake,
          answers: {},
          documents: [{ kind: 'link', title: 'Synthetic tagged source', url: 'https://example.org/synthetic-source', tag }],
        },
        state: 'draft',
        updatedAt: new Date().toISOString(),
      });
    }
    const seen = new Set<string>();
    for (const [context, tag] of [
      [PROJECT_1, tags[0].value],
      [PROJECT_2, tags[1].value],
      [PROJECT_1, tags[0].value],
    ] as const) {
      activeContext.set(context);
      await fixture.whenStable();
      fixture.detectChanges();
      const document = component['documents']()[0];
      const section = component['documentsSection']();
      if (!document || !section) throw new Error('Missing restored tagged document');
      expect(seen.has(document.id)).toBe(false);
      seen.add(document.id);
      expect(section['tagsForm'].controls[document.id].value).toBe(tag);
      expect(document.tag).toBe(tag);
      expect(component['submittedDocuments']()[0]?.tag).toBe(tag);
    }
    expect(generate).not.toHaveBeenCalled();
  });

  it.each(['Synthetic runtime rejection.', ''])(
    'shows a runtime-ended failure %j as an intake error without treating it as a document',
    async (failureText) => {
      await configure();
      activeContext.set(PROJECT_1);
      await fixture.whenStable();
      component['onProgress']({ type: 'failed', failureText }, PROJECT_1.uid);
      await fixture.whenStable();
      expect(component['phase']()).toBe('form');
      expect(query('mktg-agent-run-error')?.textContent).toContain(MKTG_RUN_FAILURE_REASON);
      if (failureText) expect(query('mktg-agent-run-error')?.textContent).not.toContain(failureText);
    }
  );

  it.each(['request', 'run'] as const)('returns an incomplete current-scope completion with missing %s to an actionable intake', async (missing) => {
    await configure();
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    component['phase'].set('running');
    component['writingStretch'].set(true);
    component['activeRequest'] = missing === 'request' ? null : { agentId: SHELL_AGENT.id, projectUid: PROJECT_1.uid, intake: SHELL_INTAKE, answers: {} };
    const progress: MktgGenerateProgress =
      missing === 'run'
        ? mktgRunProgressFixture('persisted', null, 1)
        : mktgRunProgressFixture('document', storedRun(PROJECT_1.uid, '# Synthetic asset', {}), 1);
    component['onProgress'](progress, PROJECT_1.uid);
    await fixture.whenStable();
    expect(component['phase']()).toBe('form');
    expect(component['writingStretch']()).toBe(false);
    expect(query('mktg-agent-run-form')).not.toBeNull();
    expect(query('mktg-agent-run-error')?.textContent).toContain('open Documents to check it, or try again');
    expect(generate).not.toHaveBeenCalled();
    expect(answerQuestions).not.toHaveBeenCalled();
  });

  it('ignores a late foreign-project completion without changing the active intake', async () => {
    await configure();
    activeContext.set(PROJECT_1);
    await fixture.whenStable();
    component['phase'].set('running');
    component['writingStretch'].set(true);
    component['activeRequest'] = { agentId: SHELL_AGENT.id, projectUid: PROJECT_1.uid, intake: SHELL_INTAKE, answers: {} };
    component['onProgress'](mktgRunProgressFixture('document', storedRun(PROJECT_2.uid, '# Foreign synthetic asset', {}), 1), PROJECT_2.uid);
    expect(component['phase']()).toBe('running');
    expect(component['writingStretch']()).toBe(true);
    expect(component['errorText']()).toBe('');
    expect(notifyDocumentsChanged).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(answerQuestions).not.toHaveBeenCalled();
  });
});
