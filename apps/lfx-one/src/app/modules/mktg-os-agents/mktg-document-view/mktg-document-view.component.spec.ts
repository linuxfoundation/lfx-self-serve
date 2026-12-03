// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DATE_PIPE_DEFAULT_OPTIONS, Location } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, linkedSignal, PLATFORM_ID, Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AEO_GEO_TIMEOUT_MESSAGE,
  BRAND_KIT_CONTRACT_ID,
  BRAND_KIT_INTAKE,
  FOUNDATION_MESSAGE_PRINT_BODY_CLASS,
  ICP_INTAKE,
  LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY,
  MEMBER_360_INPUT_TIMEOUT_MESSAGE,
  LINKEDIN_PROFILE_EDIT_ORIGINS,
  MKTG_DOCUMENT_TYPES,
  MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS,
  MKTG_POLL_MAX_BACKOFF_MS,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
  MKTG_RUN_ACTIVE,
  MKTG_RUN_CLOSED,
  MKTG_RUN_RESUME_QUERY_CLEAR,
  MKTG_PRINT_KIT_READ_NOTES,
  MKTG_PRINT_KIT_READ_PENDING,
  MKTG_AGENT_INTAKES,
  MKTG_AGENTS,
} from '@lfx-one/shared/constants';
import {
  BrandKitRevision,
  MktgDocumentDetailResponse,
  BrandKitReport,
  MktgDocumentsResponse,
  MktgDocumentRunProgress,
  MktgRunFailureReason,
  MktgDocumentType,
  MktgGenerateProgress,
  MktgPendingGeneration,
  MktgRevisionResponse,
  MktgStoredAgentRun,
  MktgRevisionSummary,
  MktgRunActivity,
  MktgSlidesExportLastResponse,
  ProjectContext,
} from '@lfx-one/shared/interfaces';
import { MktgDocumentStoreService } from '@services/mktg-document-store.service';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgRunAnswersService } from '@services/mktg-run-answers.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { provideMktgSlidesExportStub } from '@shared/testing/mktg-slides-export-test-service';
import { mktgCommentFixture, provideMktgCommentsStub } from '@shared/testing/mktg-comments-test-service';
import { mktgRunProgressFixture } from '@shared/testing/mktg-run-progress-test-data';
import { mktgSentenceCaseLabel } from '@lfx-one/shared/utils/mktg-navigation.utils';
import { brandKitReportV2RulesFixture } from '@lfx-one/shared/utils/__fixtures__/brand-kit-report-v2-rules.fixture';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { faqReportV2Envelope } from '@lfx-one/shared/utils/__fixtures__/mktg-report-v2.fixture';
import { MktgPendingDocumentService } from '@services/mktg-pending-document.service';
import { MktgPrintService } from '@services/mktg-print.service';
// package-architecture.md § Import Patterns: fixtures are intentionally not re-exported by the production utils barrel.
import { aeoGeoEnvelopeFixture } from '@lfx-one/shared/utils/aeo-geo.fixture';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { filter, firstValueFrom, map, NEVER, of, Subject, take, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';
import { MktgApproveGapsFooterComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-footer.component';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';

// Typed document fixtures and providers share one seam with sibling agents.
import { Title } from '@angular/platform-browser';
import { Member360Service } from '@services/member-360.service';
import { member360Fixture, member360Revision } from '../../../../../e2e/fixtures/mock-data/member-360.mock';
import { SYNTHETIC_ORG_NAME } from '../../../../../e2e/fixtures/mock-data/synthetic-org.mock';

describe('MktgDocumentViewComponent', () => {
  const PROJECT: ProjectContext = { uid: 'proj-1', name: 'TestOrbit', slug: 'testorbit' };
  const BRAND_KIT = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'brand-kit') as MktgDocumentType;

  function revision(number: number, overrides: Partial<MktgRevisionSummary> = {}): MktgRevisionSummary {
    return {
      id: `00000${number}-${String(number).repeat(64)}`,
      number,
      createdAt: '2026-10-13T12:02:00.000Z',
      origin: 'generated',
      restoredFromNumber: null,
      intakeMode: 'form',
      status: 'Draft — for review',
      contentSha256: String(number).repeat(64),
      format: 'markdown',
      commentCount: 0,
      latest: false,
      author: null,
      approval: null,
      ...overrides,
    };
  }

  const LATEST = revision(2, { latest: true });
  const OLDER = revision(1, { origin: 'legacy' });
  const RESTORED = { ...OLDER, latest: true };
  const detail: MktgDocumentDetailResponse = { project: PROJECT.uid, type: BRAND_KIT, documentId: 'living', revisions: [LATEST, OLDER], approvedCurrent: null };

  function revisionResponse(current: MktgRevisionSummary): MktgRevisionResponse {
    return { ...detail, revision: current, approval: current.approval, markdown: `# Revision ${current.number}\n`, sidecar: null };
  }

  const dialog = { open: vi.fn() };
  const projectLookup = vi.fn();
  const impersonating = signal(false);
  const viewer = signal<{ sub: string } | null | undefined>({ sub: 'synthetic-writer' });
  function started(state: MktgDocumentRunProgress['state']): MktgDocumentRunProgress {
    return {
      project: PROJECT.uid,
      agentKey: BRAND_KIT.agentKey,
      documentId: 'living',
      runId: 'b'.repeat(64),
      state,
      startedAt: '2026-10-19T08:00:00Z',
      failureText: state === 'failed' ? 'Synthetic complete refusal.\nKeep this exact explanation.' : undefined,
    };
  }

  let harness: RouterTestingHarness;
  let subject: ReturnType<typeof signal<string>>;
  const pending = { load: vi.fn(), waitForStorage: vi.fn(), clear: vi.fn(), markWaitStarted: vi.fn((run) => run) };
  const print = { prepare: vi.fn(), printNow: vi.fn(), clear: vi.fn(), ensureFontStylesheet: vi.fn() };

  let resolveBrandKit: Mock;
  let activeContext: ReturnType<typeof signal<ProjectContext | null>>;
  let slidesExport: { last: Mock; start: Mock; poll: Mock };
  let store: {
    listDocuments: Mock;
    getDocument: Mock;
    getRevision: Mock;
    getApprovedRevision: Mock;
    restoreRevision: Mock;
    approveRevision: Mock;
    saveLinkedinShareLink: Mock;
    retryRun: Mock;
  };

  function query(testId: string): HTMLElement | null {
    return harness.routeNativeElement?.querySelector(`[data-testid="${testId}"]`) ?? null;
  }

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

  function progressReader(): MktgRunProgressComponent {
    return harness.routeDebugElement?.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
  }

  function expectTitleCardRunAgain(): HTMLElement {
    const action = query('mktg-document-view-run-again');
    if (!action) throw new Error('Missing Create a new version action');
    expect(harness.routeNativeElement?.querySelectorAll('[data-testid="mktg-document-view-run-again"]')).toHaveLength(1);
    expect(query('mktg-document-view-title-actions')?.contains(action)).toBe(true);
    expect(action.textContent?.trim()).toBe('Create a new version');
    expect(action.tabIndex).toBe(0);
    expect(action.classList.contains('text-blue-700')).toBe(true);
    expect(action.classList.contains('border')).toBe(false);
    return action;
  }

  function expectContentColumn(assetTestId: string): void {
    const content = harness.routeNativeElement?.querySelector('[aria-label="Document content"]');
    const details = harness.routeNativeElement?.querySelector('[aria-label="Revision details"]');
    expect(content?.parentElement?.classList.contains('@[800px]:grid-cols-[minmax(0,1fr)_20rem]')).toBe(true);
    for (const section of [content, details]) {
      expect(section).toBeTruthy();
      expect(section?.classList.contains('min-w-0')).toBe(true);
      expect(section?.className).not.toContain('col-span-2');
    }
    expect(query(assetTestId)?.className).toContain('@container/asset');
    expect(query(assetTestId)?.classList.contains('min-w-0')).toBe(true);
  }

  async function render(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, MktgDocumentViewComponent);
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  /** A return to the tab: the document reader debounces its wake, so the re-read starts only after that window. */
  async function wake(): Promise<void> {
    window.dispatchEvent(new Event('focus'));
    await new Promise((resolve) => setTimeout(resolve, VISIBILITY_POLL_WAKE_DEBOUNCE_MS));
    await settle();
  }

  /** A Brand Kit revision's sidecar, as the store serves it: the kit's envelope without its Markdown. */
  function kitSidecar(kit = brandKitTestRevision()): Record<string, unknown> {
    return {
      contract: BRAND_KIT_CONTRACT_ID,
      project_name: kit.projectName,
      project: kit.project,
      version: kit.version,
      mode: kit.mode,
      kit: kit.kit,
      chapters: kit.chapters,
      report: kit.report,
      inputs: { website_url: kit.websiteUrl },
      generated_at: kit.generatedAt,
      agent: { agent_version: kit.agentVersion },
    };
  }

  /** A Messaging Framework document whose latest revision is the framework's JSON, as the store serves it. */
  function useFrameworkRevision(viewingDraft = false, newer?: MktgRevisionSummary): void {
    const FRAMEWORK = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'foundation-message') as MktgDocumentType;
    const content = {
      mf: {
        vision: 'A vision.',
        mission: 'A mission.',
        positioning: 'For platform teams.',
        tagline: 'Release, open.',
        goals: [
          { id: 'adoption', n: 1, t: 'Adoption', vp: 'VP.', key: 'Key.', proof: [['1,200 members', 'Website']], bite: 'Adoption in the open', icps: ['users'] },
        ],
        crosscut: 'Every column grows the audience.',
        say: ['open'],
        avoid: [['synergy', 'working together']],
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
          lead: 'Lead for users.',
          proof: [['A fact', 'Docs']],
          cta: 'Try it.',
          channels: ['Docs'],
          objection: ['Too early?', null],
          personas: [['SRE', 'uptime']],
          basis: 'Website',
        },
      ],
      mh: {
        umbrella: 'Umbrella.',
        line: 'Release, open.',
        pillars: [{ t: 'Open', m: 'Open message.', p: [['Fact', 'Web']] }],
        found: 'A Linux Foundation project.',
        aud: [['End users', 'Lead for users.']],
      },
      nums: [['1,200', 'members']],
    };
    const approval = viewingDraft ? null : { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    const jsonRevision = revision(2, { latest: true, format: 'json', status: '', approval });
    const approvedCurrent = approval ? { revisionId: jsonRevision.id, number: jsonRevision.number } : null;
    const revisions = newer ? [newer, jsonRevision] : [jsonRevision];
    store.getDocument.mockReturnValue(of({ ...detail, type: FRAMEWORK, revisions, approvedCurrent }));
    store.getRevision.mockReturnValue(
      of({
        ...detail,
        type: FRAMEWORK,
        revisions,
        revision: jsonRevision,
        approval,
        approvedCurrent,
        markdown: JSON.stringify(content),
        sidecar: {
          report: { sources_read: ['https://testorbit.example.org'], sources_failed: [], gaps: ['No member count.'], notes: '' },
          checks: { findings: [] },
          mode: 'draft',
        },
      })
    );
  }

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

  beforeEach(async () => {
    dialog.open.mockReset();
    subject = linkedSignal(() => viewer()?.sub ?? '');
    pending.load.mockReset().mockReturnValue(null);
    pending.waitForStorage.mockReset();
    pending.markWaitStarted.mockReset().mockImplementation((run) => run);
    pending.clear.mockClear();
    print.prepare.mockReset().mockResolvedValue(undefined);
    print.printNow.mockReset();
    print.clear.mockClear();
    print.ensureFontStylesheet.mockClear();

    store = {
      listDocuments: vi.fn(() => of({ project: PROJECT.uid, groups: [] })),
      retryRun: vi.fn(() => of(detail)),
      getDocument: vi.fn(() => of(detail)),
      getRevision: vi.fn((_project: string, _agentKey: string, _documentId: string, revisionId: string) =>
        of(revisionResponse([LATEST, OLDER, RESTORED].find((candidate) => candidate.id === revisionId) ?? LATEST))
      ),
      restoreRevision: vi.fn(() =>
        of({
          ...detail,
          revisions: [{ ...LATEST, latest: false }, RESTORED],
          revision: RESTORED,
          current: { revisionId: RESTORED.id, changedAt: '2026-10-15T13:00:00.000Z', changedBy: { name: 'The selector' } },
        })
      ),
      approveRevision: vi.fn(),
      getApprovedRevision: vi.fn((detail: MktgDocumentDetailResponse, viewed?: MktgRevisionResponse) =>
        of(detail.approvedCurrent && viewed?.revision.id === detail.approvedCurrent.revisionId ? viewed : null)
      ),
      saveLinkedinShareLink: vi.fn(() => of({ share_link: 'https://public.example/new' })),
    };
    resolveBrandKit = vi.fn(() => of(null));
    slidesExport = { last: vi.fn(() => of({ last: null, latestRevision: null })), start: vi.fn(() => of()), poll: vi.fn(() => of()) };
    activeContext = signal<ProjectContext | null>(PROJECT);
    projectLookup.mockReturnValue(of({ writer: true }));
    impersonating.set(false);
    viewer.set({ sub: 'synthetic-sub' });
    await configure();
  });

  /** The test module as every test has it; `extra` providers come last (a test's own platform token, say). */
  async function configure(extra: Provider[] = []): Promise<void> {
    await TestBed.configureTestingModule({
      providers: [
        provideMktgCommentsStub(),
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        provideRouter([
          { path: 'documents/:agentKey/:documentId', component: MktgDocumentViewComponent },
          ...['project/mktg-os-agents', 'foundation/mktg-os-agents'].map((path) => ({
            path,
            children: [{ path: 'documents/:agentKey/:documentId', component: MktgDocumentViewComponent }],
          })),
        ]),
        provideNoopAnimations(),
        MessageService,
        {
          provide: MktgDependencyService,
          // The print's read (readBrandKit) is the resolved kit as a settled read; the tests drive it through resolveBrandKit.
          useValue: {
            resolveBrandKit,
            readBrandKit: (uid: string) => resolveBrandKit(uid).pipe(map((kit: BrandKitRevision | null) => ({ settled: true, kit, failed: false }))),
            notifyDocumentsChanged: vi.fn(),
            documentsChanged$: NEVER,
          },
        },
        provideMktgSlidesExportStub(slidesExport),
        { provide: ProjectContextService, useValue: { activeContext, activeContextUid: computed(() => activeContext()?.uid ?? '') } },
        { provide: MktgDocumentStoreService, useValue: store },
        { provide: ProjectService, useValue: { getProject: projectLookup } },
        { provide: Member360Service, useValue: { download: vi.fn(() => of(new Blob(['synthetic workbook']))) } },
        { provide: UserService, useValue: { impersonating, user: computed(() => (subject() ? { sub: subject() } : undefined)) } },
        { provide: MktgAgentRunService, useValue: { resume: vi.fn(() => NEVER), activeRunConflict: MktgAgentRunService.prototype.activeRunConflict } },
        {
          provide: MktgRunAttemptService,
          useValue: { peek: vi.fn(() => null), consume: vi.fn(() => null), load: vi.fn(() => null), prepare: vi.fn(), save: vi.fn() },
        },
        { provide: HttpClient, useValue: {} },
        { provide: MktgPendingDocumentService, useValue: pending },
        { provide: MktgPrintService, useValue: print },
        ...extra,
      ],
    })
      .overrideComponent(MktgDocumentViewComponent, { set: { providers: [{ provide: DialogService, useValue: dialog }] } })
      .compileComponents();
    const router = TestBed.inject(Router);
    const navigate = router.navigate.bind(router);
    // Run routes are outside this document-only harness; assert redirects without destroying its observer.
    vi.spyOn(router, 'navigate').mockImplementation((commands, extras) =>
      commands.length === 2 && commands[0] === '/mktg-os-agents' ? Promise.resolve(true) : navigate(commands, extras)
    );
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

  function expectNoKitAssetChrome(): void {
    for (const id of ['approve', 'run-again', 'revision-chip', 'about', 'revisions']) expect(query(`mktg-document-view-${id}`)).toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-mktg-asset-meta')).toBeNull();
    expect(store.approveRevision).not.toHaveBeenCalled();
  }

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

  function linkedinResponse(link = '', isAuthor = true, name: string | null = 'Example author'): MktgRevisionResponse {
    const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'linkedin-post');
    if (!type) throw new Error('Missing LinkedIn type');
    return {
      project: PROJECT.uid,
      type,
      documentId: 'run-0123456789abcdef01234567',
      revisions: [LATEST],
      revision: LATEST,
      approval: null,
      approvedCurrent: null,
      markdown: '# Original [LINK]',
      sidecar: null,
      linkedinPost: {
        options: [1, 2, 3].map((number) => ({
          number,
          label: `Angle ${number}`,
          text: 'Original [LINK]',
          word_count: 2,
          hashtags: ['#Code', '#Release', '#Community'],
          tagging_suggestions: ['Example project'],
        })),
        notes: [],
        answers: { share_link: link },
        author: { name },
        isAuthor,
      },
    };
  }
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

  afterEach(() => vi.useRealTimers());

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

  function preparedPending(): MktgPendingGeneration {
    const intake = MKTG_AGENT_INTAKES[BRAND_KIT.catalogAgentId ?? ''];
    if (!intake) throw new Error('Missing synthetic intake');
    return {
      request: { agentId: intake.agentId, projectUid: PROJECT.uid, intake, answers: { project_name: PROJECT.name, website_url: 'https://synthetic.example' } },
      state: 'writing',
      updatedAt: '2026-10-19T08:00:00Z',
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

  /** The framework's Download PDF as the page first paints it: the button's disabled state and the wrapping span's reason. */
  function downloadPdfState(): { disabled: boolean | undefined; note: string | null | undefined } {
    const action = query('mktg-framework-view-download-pdf');
    return { disabled: action?.querySelector('button')?.disabled, note: action?.parentElement?.getAttribute('aria-label') };
  }

  it('never settles the Brand Kit read on the server, where the document is not loaded: no kit read, no Download PDF in the HTML to flip (Cursor 608K9W)', async () => {
    TestBed.resetTestingModule();
    await configure([{ provide: PLATFORM_ID, useValue: 'server' }]);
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
    await configure([{ provide: PLATFORM_ID, useValue: 'server' }]);
    useFrameworkRevision();
    await render('/documents/foundation-message/living');
    const server = (harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent)['printKitRead']();

    TestBed.resetTestingModule();
    await configure();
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
