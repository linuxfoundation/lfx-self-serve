// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, linkedSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BRAND_KIT_CONTRACT_ID, MKTG_DOCUMENT_TYPES, MKTG_AGENT_INTAKES } from '@lfx-one/shared/constants';
import {
  BrandKitRevision,
  MktgDocumentDetailResponse,
  MktgDocumentRunProgress,
  MktgDocumentType,
  MktgPendingGeneration,
  MktgRevisionResponse,
  MktgRevisionSummary,
  ProjectContext,
} from '@lfx-one/shared/interfaces';
import { MktgDocumentStoreService } from '@services/mktg-document-store.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { provideMktgSlidesExportStub } from '@shared/testing/mktg-slides-export-test-service';
import { provideMktgCommentsStub } from '@shared/testing/mktg-comments-test-service';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { MktgPendingDocumentService } from '@services/mktg-pending-document.service';
import { MktgPrintService } from '@services/mktg-print.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { map, NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, expect, type Mock, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';
import { Member360Service } from '@services/member-360.service';

export const PROJECT: ProjectContext = { uid: 'proj-1', name: 'TestOrbit', slug: 'testorbit' };
export const BRAND_KIT = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'brand-kit') as MktgDocumentType;

export function revision(number: number, overrides: Partial<MktgRevisionSummary> = {}): MktgRevisionSummary {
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

export const LATEST = revision(2, { latest: true });
export const OLDER = revision(1, { origin: 'legacy' });
export const RESTORED = { ...OLDER, latest: true };
export const detail: MktgDocumentDetailResponse = {
  project: PROJECT.uid,
  type: BRAND_KIT,
  documentId: 'living',
  revisions: [LATEST, OLDER],
  approvedCurrent: null,
};

export function revisionResponse(current: MktgRevisionSummary): MktgRevisionResponse {
  return { ...detail, revision: current, approval: current.approval, markdown: `# Revision ${current.number}\n`, sidecar: null };
}

export const dialog = { open: vi.fn() };
export const projectLookup = vi.fn();
export const impersonating = signal(false);
export const viewer = signal<{ sub: string } | null | undefined>({ sub: 'synthetic-writer' });
export function started(state: MktgDocumentRunProgress['state']): MktgDocumentRunProgress {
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

export let harness: RouterTestingHarness;
export let subject: ReturnType<typeof signal<string>>;
export const pending = { load: vi.fn(), waitForStorage: vi.fn(), clear: vi.fn(), markWaitStarted: vi.fn((run) => run) };
export const print = { prepare: vi.fn(), printNow: vi.fn(), clear: vi.fn(), ensureFontStylesheet: vi.fn() };

export let resolveBrandKit: Mock;
export let activeContext: ReturnType<typeof signal<ProjectContext | null>>;
export let slidesExport: { last: Mock; start: Mock; poll: Mock };
export let store: {
  listDocuments: Mock;
  getDocument: Mock;
  getRevision: Mock;
  getApprovedRevision: Mock;
  restoreRevision: Mock;
  approveRevision: Mock;
  saveLinkedinShareLink: Mock;
  retryRun: Mock;
};

export function query(testId: string): HTMLElement | null {
  return harness.routeNativeElement?.querySelector(`[data-testid="${testId}"]`) ?? null;
}

export function progressReader(): MktgRunProgressComponent {
  return harness.routeDebugElement?.query(By.directive(MktgRunProgressComponent))?.componentInstance as MktgRunProgressComponent;
}

export function expectTitleCardRunAgain(): HTMLElement {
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

export function expectContentColumn(assetTestId: string): void {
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

export async function render(url: string): Promise<void> {
  harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, MktgDocumentViewComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
}

export async function settle(): Promise<void> {
  await harness.fixture.whenStable();
  harness.detectChanges();
}

/** A Brand Kit revision's sidecar, as the store serves it: the kit's envelope without its Markdown. */
export function kitSidecar(kit = brandKitTestRevision()): Record<string, unknown> {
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
export function useFrameworkRevision(viewingDraft = false, newer?: MktgRevisionSummary): void {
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

export function mockNineRevisionHistory(currentNumber = 2): MktgDocumentDetailResponse {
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

export function expectNoKitAssetChrome(): void {
  for (const id of ['approve', 'run-again', 'revision-chip', 'about', 'revisions']) expect(query(`mktg-document-view-${id}`)).toBeNull();
  expect(harness.routeNativeElement?.querySelector('lfx-mktg-asset-meta')).toBeNull();
  expect(store.approveRevision).not.toHaveBeenCalled();
}

export function linkedinResponse(link = '', isAuthor = true, name: string | null = 'Example author'): MktgRevisionResponse {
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

export function preparedPending(): MktgPendingGeneration {
  const intake = MKTG_AGENT_INTAKES[BRAND_KIT.catalogAgentId ?? ''];
  if (!intake) throw new Error('Missing synthetic intake');
  return {
    request: { agentId: intake.agentId, projectUid: PROJECT.uid, intake, answers: { project_name: PROJECT.name, website_url: 'https://synthetic.example' } },
    state: 'writing',
    updatedAt: '2026-10-19T08:00:00Z',
  };
}

export function faqResponse(): MktgRevisionResponse {
  const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'faq');
  if (!type) throw new Error('Missing FAQ type');
  const selected = revision(2, { format: 'json', latest: true });
  return { ...revisionResponse(selected), type, markdown: JSON.stringify({ faq: [['About', [['What is it?', 'Open collaboration.', 'Docs']]]] }) };
}

/** Registers the shared setup and teardown of the split document-view specs. Call it first inside each file's describe. */
export function setUpDocumentView(): void {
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
  });

  afterEach(() => vi.useRealTimers());
}
