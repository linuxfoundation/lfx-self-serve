// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, DecimalPipe, DOCUMENT, formatDate, isPlatformBrowser, Location, NgClass, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  AfterRenderRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  PLATFORM_ID,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MessageComponent } from '@components/message/message.component';
import { MktgSkeletonComponent } from '@components/mktg-skeleton/mktg-skeleton.component';
import {
  AEO_GEO_CATEGORIES,
  AEO_GEO_INTAKE,
  AEO_GEO_TIMEOUT_MESSAGE,
  FOUNDATION_MESSAGE_PRINT_BODY_CLASS,
  FOUNDATION_MESSAGE_PRINT_ONLY_CLASS,
  LINKEDIN_POST_INTAKE,
  LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY,
  LINKEDIN_PROFILE_EDIT_ORIGINS,
  LINKEDIN_SHARE_LINK_ANSWER_KEY,
  LINKEDIN_SHARE_LINK_HINT,
  LINKEDIN_SHARE_LINK_MAX_CHARS,
  MKTG_DOCUMENT_REVISION_PREVIEW_COUNT,
  MKTG_APPROVED_CURRENT_CHANGED,
  MKTG_DOCUMENT_MAKE_CURRENT_HINT,
  MKTG_KIT_FRAMEWORK_KEY,
  MKTG_DOCUMENT_TYPES,
  MKTG_AGENTS,
  MKTG_NOT_AVAILABLE_TEXT,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  MKTG_DOCUMENT_PROGRESS_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
  MKTG_STARTED_RUN_ID_REGEX,
  MKTG_AGENT_INTAKES,
  MKTG_LIVING_DOCUMENT_ID,
  MKTG_DOCUMENT_COMMENT_LIMITS,
  MKTG_PRINT_KIT_READ_NONE,
  MKTG_PRINT_KIT_READ_PENDING,
  MKTG_RUN_RESUME_QUERY_CLEAR,
  MKTG_APPROVE_HEADER,
  MKTG_APPROVE_HEADER_GAPS,
  BRAND_KIT_INTAKE,
} from '@lfx-one/shared/constants';
import {
  BrandKitRevision,
  MktgBoilerplatesAsset,
  MktgFaqAsset,
  MktgFrameworkAsset,
  MktgAssetReport,
  MktgApproveGapsDialogData,
  MktgPrintKitRead,
  MktgRevisionResponse,
  MktgBreadcrumbPage,
  MktgRevisionSummary,
  MktgSlidesExportTarget,
  MktgApprovedRevisionState,
  MktgApproveRevisionRequest,
  MktgDocumentDetailResponse,
  MktgDocumentCurrentConflictResponse,
  MktgDocumentCurrentConflictAction,
  MktgDocumentCurrentConflictNotice,
  MktgDocumentReadCycle,
  MktgDocumentLocalProgress,
  MktgDocumentRunProgress,
  MktgGenerateProgress,
  MktgPendingDocumentRun,
  MktgPendingGeneration,
  MktgRunAnsweredNotice,
  MktgDocumentCommentScope,
  MktgRedraftElsewhere,
  MktgRedraftLanding,
  MktgCommentAgentKey,
} from '@lfx-one/shared/interfaces';
import {
  boilerplatesAssetOfRevision,
  describeMktgAssetReadiness,
  describeMktgCurrentConflict,
  faqAssetOfRevision,
  foundationMessageAssetOfRevision,
  findMktgRunIntake,
  isMktgSlidesExportAgentKey,
  mktgAssetHeaderMetadata,
  mktgKitAssetLabel,
  mktgKitRootPath,
  mktgPrintBrand,
  mktgPrintDocumentTitle,
  mktgReportHasOpenGaps,
  mktgReportNeedsApprovalReview,
  mktgRunRouteFor,
  mktgRunModeFor,
  parseMktgLegacyRevisionId,
  parseLinkedinContentSource,
  normalizeLinkedinShareLink,
  readBrandKitRevision,
  readLinkedinDocumentContent,
  readMktgRetiredRunHint,
} from '@lfx-one/shared/utils';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { MktgDocumentStoreService } from '@services/mktg-document-store.service';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { MktgPendingDocumentService, MktgRunRefusalError } from '@services/mktg-pending-document.service';
import { MktgPrintService } from '@services/mktg-print.service';
import { Member360Service } from '@services/member-360.service';
import { UserService } from '@services/user.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { TooltipHostFocusDirective } from '@shared/directives/tooltip-host-focus.directive';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  defer,
  filter,
  finalize,
  map,
  of,
  startWith,
  switchMap,
  tap,
  EMPTY,
  expand,
  ignoreElements,
  merge,
  Observable,
  throwError,
  timer,
  TimeoutError,
  shareReplay,
  take,
  takeUntil,
  Subject,
  ReplaySubject,
  Subscription,
} from 'rxjs';

import { MktgApproveGapsDialogComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-dialog.component';
import { MktgApproveGapsFooterComponent } from '../components/mktg-approve-gaps-dialog/mktg-approve-gaps-footer.component';
import { MktgClosedRunMessageComponent } from '../components/mktg-closed-run-message/mktg-closed-run-message.component';
import { MktgBreadcrumbComponent } from '../components/mktg-breadcrumb/mktg-breadcrumb.component';
import { MktgRunProgressComponent } from '../components/mktg-run-progress/mktg-run-progress.component';
import { MktgRunQuestionsComponent } from '../mktg-run-questions/mktg-run-questions.component';
import { MktgAssetMetaComponent } from '../components/mktg-asset-meta/mktg-asset-meta.component';
import { AeoGeoReportComponent } from '../components/aeo-geo-report/aeo-geo-report.component';
import { BrandKitWebViewComponent } from '../brand-kit-web-view/brand-kit-web-view.component';
import { LinkedinPostIdentityComponent } from '../components/linkedin-post-identity/linkedin-post-identity.component';
import { LinkedinPostOptionsComponent } from '../components/linkedin-post-options/linkedin-post-options.component';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { MktgBoilerplatesViewComponent } from '../mktg-boilerplates-view/mktg-boilerplates-view.component';
import { MktgFaqViewComponent } from '../mktg-faq-view/mktg-faq-view.component';
import { MktgFrameworkViewComponent } from '../mktg-framework-view/mktg-framework-view.component';
import { MEMBER_360_FAILURE_MESSAGES } from '@lfx-one/shared/constants';
import { MktgDocumentListItem, MktgRunActivity } from '@lfx-one/shared/interfaces';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { Member360ResultComponent } from '../components/member-360-result/member-360-result.component';
import { MktgRunActivityComponent } from '../mktg-run-activity/mktg-run-activity.component';
import { MktgDownstreamComponent } from '../components/mktg-downstream/mktg-downstream.component';
import { MktgPrintSheetRowComponent } from '../components/mktg-print-sheet-row/mktg-print-sheet-row.component';
import { MktgPrintSheetComponent } from '../components/mktg-print-sheet/mktg-print-sheet.component';
import { MktgPrintRunningHeadComponent } from '../components/mktg-print-running-head/mktg-print-running-head.component';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgRunAnswersService } from '@services/mktg-run-answers.service';
import { isTransientHttpError } from '@shared/utils/http-error.utils';
import { isMktgRunClosedError } from '@shared/utils/mktg-run-closed.util';
import { mktgRunAnsweredNoticeAsLanded } from '@shared/utils/mktg-run-answered-notice.utils';
import { createVisibilityPoll, pollBackoffDelayMs } from '@shared/utils/visibility-poll.util';

// One revision of a Marketing OS document (design of record: "Document
// store", DocumentView board): the header says which revision of how many,
// the body is the revision's Markdown — or, for a Messaging Framework
// revision (JSON content), the framework's own view, for a Boilerplates
// revision (JSON content) the Boilerplates view, for an FAQ revision the FAQ
// view, and for a Brand Kit revision the kit's web view, rendered from the
// revision's sidecar — and the
// Revisions panel opens or makes another revision current. `?revision=` picks
// the revision; without it current is shown. Fetched in the browser only,
// after hydration.
@Component({
  selector: 'lfx-mktg-document-view',
  // The host measures the main two-column layout; each asset owns its inner screen grids.
  host: { class: '@container block w-full min-w-0', 'data-testid': 'mktg-document-view-width' },
  imports: [
    DatePipe,
    ButtonComponent,
    DecimalPipe,
    AeoGeoReportComponent,
    NgClass,
    NgTemplateOutlet,
    MktgAssetMetaComponent,
    MktgDownstreamComponent,
    MktgBreadcrumbComponent,
    RouterLink,
    BrandKitWebViewComponent,
    MarkdownRendererComponent,
    MktgPrintSheetComponent,
    MktgPrintSheetRowComponent,
    MktgPrintRunningHeadComponent,
    MessageComponent,
    MktgSkeletonComponent,
    MktgBoilerplatesViewComponent,
    MktgFaqViewComponent,
    MktgFrameworkViewComponent,
    MktgCommentsPanelComponent,
    TooltipModule,
    TooltipHostFocusDirective,
    LinkedinPostIdentityComponent,
    LinkedinPostOptionsComponent,
    ReactiveFormsModule,
    InputTextComponent,
    Member360ResultComponent,
    MktgRunActivityComponent,
    MktgSkeletonComponent,
    MktgRunProgressComponent,
    MktgRunQuestionsComponent,
    MktgClosedRunMessageComponent,
  ],
  providers: [DialogService],
  templateUrl: './mktg-document-view.component.html',
})
export class MktgDocumentViewComponent {
  // === Injections ===
  private readonly dialogService = inject(DialogService);
  private readonly messages = inject(MessageService);
  private readonly dependencyService = inject(MktgDependencyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly documentStore = inject(MktgDocumentStoreService);
  private readonly documentComments = inject(MktgDocumentCommentsService);
  private readonly member360 = inject(Member360Service);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly projectContext = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly userService = inject(UserService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly runService = inject(MktgAgentRunService);
  private readonly attempts = inject(MktgRunAttemptService);

  protected readonly frameworkKey = MKTG_KIT_FRAMEWORK_KEY;
  protected readonly frameworkView = viewChild(MktgFrameworkViewComponent);
  protected readonly brandKitView = viewChild(BrandKitWebViewComponent);

  protected readonly linkForm = new FormGroup({ share_link: new FormControl('', { nonNullable: true }) });
  protected readonly shareLinkAnswerKey = LINKEDIN_SHARE_LINK_ANSWER_KEY;
  protected readonly shareLinkHint = LINKEDIN_SHARE_LINK_HINT;
  protected readonly maxShareLinkChars = LINKEDIN_SHARE_LINK_MAX_CHARS;

  // === Signals ===
  protected readonly loading = signal(true);
  protected readonly runFailed = signal(false);
  protected readonly failureDetails = signal('');
  protected readonly runHistory = signal<MktgDocumentListItem[]>([]);
  protected readonly historyError = signal('');
  protected readonly errorText = signal('');
  protected readonly notice = signal('');
  protected readonly downloadingWorkbook = signal(false);
  protected readonly workbookError = signal('');
  private readonly cancelWorkbookDownload = new Subject<void>();
  protected readonly view = signal<MktgRevisionResponse | null>(null);
  protected readonly restoringId = signal<string | null>(null);
  protected readonly showAllRevisions = signal(false);
  protected readonly writer = signal(false);
  private readonly confirmingApproval = signal(false);
  protected readonly approvingId = signal<string | null>(null);
  protected readonly approvalError = signal('');
  protected readonly currentConflict = signal<MktgDocumentCurrentConflictNotice | null>(null);
  protected readonly approvedReadIsExplicit = signal(true);
  protected readonly approvalAnnouncement = signal('');
  protected readonly editingLink = signal(false);
  protected readonly savingLink = signal(false);
  protected readonly linkError = signal('');
  protected readonly profileWarning = signal(false);
  protected readonly runDetail = signal<MktgDocumentDetailResponse | null>(null);
  private readonly activityContext = signal<[string, MktgRunActivity[] | undefined]>(['', undefined]);
  protected readonly localProgress = signal<MktgDocumentLocalProgress>(null);
  protected readonly failureText = signal('');
  protected readonly unconfirmed = signal(false);
  protected readonly refreshWarning = signal('');
  protected readonly restoreNotice = signal('');
  protected readonly downstreamSettledKey = signal('');
  protected readonly exportLookupAnsweredKey = signal('');
  protected readonly retrying = signal(false);
  protected readonly submittingGeneration = signal(false);
  private readonly reloads = signal(0);
  protected readonly handoffRunId = signal('');
  private readonly publicReads = new Subject<MktgDocumentReadCycle>();
  private redirectedRun = '';
  protected readonly projectUid = computed(() => this.projectContext.activeContextUid());
  protected readonly publicProgressPolling = computed(() => MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === this.params().agentKey)?.kind === 'living');
  /** The progress reader renders no line of its own while headless; then this view's one status line is the only one. */
  protected readonly progressHeadless = computed(() => this.loading() || !!this.closedRun() || (this.publicProgressPolling() && this.runState() !== 'failed'));
  protected readonly progressRefreshKey = signal('0');
  protected readonly remoteRevisionId = signal('');
  private pinnedRouteRevision = '';
  private readonly refreshedFailures = new Set<string>();
  private readonly preparedRunIds = new Set<string>();
  private restoreEpoch = 0;
  private documentReads = 0;
  /** Server instant of the selection the notice on screen names; reads of an earlier selection predate the conflict. */
  private conflictSelectedAt: string | null = null;
  private loadedScope = '';
  private readonly concurrentAnswers = inject(MktgRunAnswersService);
  protected readonly answeredNotice = computed(() => this.concurrentAnswers.notice(this.projectUid(), this.params().agentKey, this.params().documentId));
  /**
   * The remembered notice as this page should show it, scoped like the reader's own: hidden once its run closed without
   * landing (failed, discarded, superseded), once the run asks a newer round, or once the page follows another run — an
   * explicit `run=` selection, or a genuinely newer run (one still active, or started after the notice's); an older or
   * failed row in the history is not one. Its line is true when read: once the run has landed (completed, or absent from a
   * complete read that lists runs), the asset is ready. An unavailable read, or one without a runs list, changes nothing.
   */
  protected readonly answeredNoticeView = computed(() => {
    const notice = this.answeredNotice();
    if (!notice) return null;
    const detail = this.runDetail();
    const asHeard = { text: notice.message, kept: notice.kept ?? null };
    if (!detail || detail.progressUnavailable || !detail.runs) return asHeard;
    const run = detail.runs.find((row) => row.runId === notice.runId);
    if (run && (run.state === 'failed' || readMktgRetiredRunHint(run))) return null;
    if (run?.pendingQuestions && run.pendingQuestions.questionsId !== notice.questionsId) return null;
    if (this.runFollowedInstead(notice, detail)) return null;
    const landed = !run || run.state === 'completed';
    return landed ? { ...asHeard, text: mktgRunAnsweredNoticeAsLanded(notice.message) } : asHeard;
  });

  protected readonly params = toSignal(
    this.route.paramMap.pipe(map((params) => ({ agentKey: params.get('agentKey') ?? '', documentId: params.get('documentId') ?? '' }))),
    { initialValue: { agentKey: '', documentId: '' } }
  );
  protected readonly revisionParam = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('revision') ?? '')), { initialValue: '' });
  /** Route intent (including Back to no selector) gets one body read; polls never set this latch. */
  private readonly selectionReadPending = linkedSignal<string, boolean>({
    source: this.revisionParam,
    computation: (selection, previous) => previous !== undefined && previous.source !== selection,
  });
  private readonly routeProject = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('project'))), { initialValue: null });

  // === Computed ===
  protected readonly writePending = computed(() => this.submittingGeneration() || this.approvingId() !== null || this.restoringId() !== null);
  protected readonly proseView = computed(() => (this.view()?.member360 ? null : this.view()));
  protected readonly isLinkedinDocument = computed(() => (this.view()?.type.agentKey ?? this.params().agentKey) === LINKEDIN_POST_INTAKE.agentId);
  protected readonly linkedinContent = this.initLinkedinContent();
  protected readonly visibleRunActivity = computed(() => {
    const [subject, activity] = this.activityContext();
    return subject && subject === this.userService.user()?.sub ? activity : undefined;
  });
  protected readonly title: Signal<string> = this.initTitle();
  protected readonly memberResult = viewChild(Member360ResultComponent);
  protected readonly breadcrumbPage = this.initBreadcrumbPage();
  protected readonly revisionRows: Signal<MktgRevisionSummary[]> = computed(() => this.view()?.revisions ?? []);
  protected readonly makeCurrentHint = MKTG_DOCUMENT_MAKE_CURRENT_HINT;
  protected readonly revisionPreviewCount = MKTG_DOCUMENT_REVISION_PREVIEW_COUNT;
  protected readonly savingStatus = computed(() => {
    const revision = this.view()?.revisions.find((entry) => entry.id === this.restoringId());
    return revision ? `Saving revision ${revision.number}…` : this.approvalAnnouncement();
  });
  protected readonly visibleRevisionRows: Signal<MktgRevisionSummary[]> = this.initVisibleRevisionRows();
  /**
   * The revision as a framework asset, when it is one: a JSON revision of the
   * foundation-message document whose text parses as a framework. Null for
   * every Markdown revision — and for a JSON revision that does not parse,
   * which is explicitly unsupported rather than rendered as Markdown.
   */
  protected readonly asset: Signal<MktgFrameworkAsset | null> = computed(() => {
    const view = this.view();
    if (!view || view.revision.format !== 'json' || this.assetViewKind() !== 'messaging-framework') {
      return null;
    }
    return foundationMessageAssetOfRevision(view.markdown, view.sidecar);
  });
  protected readonly commentScope: Signal<MktgDocumentCommentScope | null> = this.initCommentScope();
  /** Only scope navigation resets the first-paint barrier; refreshes update the visible cards in place. */
  protected readonly railReady = linkedSignal({
    source: this.initRailReady(),
    computation: (ready, previous) => ready || Boolean(previous?.value),
  });
  /** Once painted, keep this document's content in place during later refreshes. */
  protected readonly contentReady = linkedSignal({
    source: () => ({ key: JSON.stringify(this.exportLookupTarget()), ready: this.railReady() }),
    computation: (current, previous) => current.ready || Boolean(previous?.source.key === current.key && previous.value),
  });
  /**
   * The revision as the Boilerplates, when it is one: a JSON revision of the
   * boilerplates document whose text parses as the four lengths, with the
   * report and checks from its sidecar. Null otherwise — a JSON revision
   * that does not parse is explicitly unsupported.
   */
  protected readonly boilerplates: Signal<MktgBoilerplatesAsset | null> = computed(() => {
    const view = this.view();
    if (!view || view.revision.format !== 'json' || this.assetViewKind() !== 'boilerplates') {
      return null;
    }
    return boilerplatesAssetOfRevision(view.markdown, view.sidecar);
  });
  /** The FAQ of a JSON revision of the FAQ document, when its text parses as one; null for everything else. */
  protected readonly faq: Signal<MktgFaqAsset | null> = computed(() => {
    const view = this.view();
    if (!view || view.revision.format !== 'json' || view.type.agentKey !== 'faq') {
      return null;
    }
    return faqAssetOfRevision(view.markdown, view.sidecar);
  });
  /** The Brand Kit of a brand-kit revision, read from its sidecar; null for every other document, and for a kit stored by the earlier agent as Markdown alone. */
  protected readonly brandKit: Signal<BrandKitRevision | null> = computed(() => {
    const view = this.view();
    return view && this.assetViewKind() === 'brand-kit' ? readBrandKitRevision(view.sidecar) : null;
  });
  protected readonly viewedReport = this.initViewedReport();
  protected readonly readiness = computed(() => describeMktgAssetReadiness(this.viewedReport()));
  /** Label context uses the stored content shape, never the transformed display rows. */
  protected readonly commentContent = computed(() => this.asset()?.content ?? this.boilerplates()?.content ?? this.faq()?.content ?? this.brandKit());
  /** The project name the framework view titles itself with. */
  protected readonly projectName = computed(() => this.projectContext.activeContext()?.name ?? '');
  protected readonly projectSlug = computed(() => this.projectContext.activeContext()?.slug ?? null);
  protected readonly hasAssetView = computed(() => Boolean(this.asset() || this.brandKit() || this.boilerplates() || this.faq()));
  protected readonly hasAssetMetadata = computed(() => this.hasAssetView() || this.view()?.revision.format === 'json');
  protected readonly header = computed(() => {
    const view = this.view();
    return view && !this.loading() ? mktgAssetHeaderMetadata(view) : null;
  });
  protected readonly runAgainLink = computed(() => {
    const key = this.view()?.type.agentKey ?? this.runDetail()?.type.agentKey ?? this.params().agentKey;
    return key ? mktgRunRouteFor(key, mktgKitRootPath(this.router.url)) : undefined;
  });
  protected readonly runAgainParams = computed(() => ({
    project: this.projectContext.activeContext()?.slug || this.routeProject(),
    mode: mktgRunModeFor(MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === this.params().agentKey)?.catalogAgentId ?? ''),
    ...MKTG_RUN_RESUME_QUERY_CLEAR,
    ...(this.isLinkedinDocument() && { source: this.sourceParam() }),
  }));
  protected readonly approvedView: Signal<MktgApprovedRevisionState> = this.initApprovedView();
  protected readonly approvedVersion = computed(() => this.approvedView().revision?.revision.number ?? null);
  /** The approved revision's own approval record: the Brand Kit PDF prints it, whatever revision the page shows. */
  protected readonly approvedApproval = computed(() => this.approvedView().revision?.revision.approval ?? null);
  /** When the approved revision was stored, as the page shows it; it dates the PDF's name. */
  protected readonly approvedCreatedAt = computed(() => this.approvedView().revision?.revision.createdAt ?? null);
  /** When the approved revision was approved; the framework's print dates its cover with it. */
  protected readonly approvedAt = computed(() => this.approvedView().revision?.revision.approval?.approvedAt ?? null);
  protected readonly approvedFramework = computed(() => {
    const approved = this.approvedView().revision;
    return approved?.type.agentKey === 'foundation-message' ? foundationMessageAssetOfRevision(approved.markdown, approved.sidecar) : null;
  });
  protected readonly approvedKit = computed(() => {
    const approved = this.approvedView().revision;
    return approved?.type.agentKey === 'brand-kit' ? readBrandKitRevision(approved.sidecar) : null;
  });
  /**
   * The print's Brand Kit read: not settled until the project's kit, or a definite "none stored", has arrived, and marked failed
   * when the read errored (the framework's Download PDF then waits and says why, never the LF look); a project switch starts a new read.
   */
  protected readonly printKitRead: Signal<MktgPrintKitRead> = this.initPrintKitRead();
  /** The project's stored Brand Kit, which a framework revision's or an AEO/GEO report's print (Download PDF) is set in; null for the LF look. */
  protected readonly printKit: Signal<BrandKitRevision | null> = computed(() => this.printKitRead().kit);
  private readonly printKitSettled = computed(() => this.printKitRead().settled);
  private readonly printKitSettled$ = toObservable(this.printKitSettled);
  /** The brand the other Marketing OS prints wear on their running head: the project's kit, or the LF look without one. */
  protected readonly printBrand = computed(() => mktgPrintBrand(this.printKit()));
  /** Read-only deck lookup belongs to the viewed document, not its approved bytes. */
  protected readonly exportLookupTarget: Signal<MktgSlidesExportTarget | null> = computed(() => {
    const view = this.view();
    return view && isMktgSlidesExportAgentKey(view.type.agentKey) && (this.asset() || this.brandKit())
      ? { project: view.project, agentKey: view.type.agentKey, documentId: view.documentId }
      : null;
  });
  /** Approved-current bytes for Slides export, independent of viewed-document history. */
  protected readonly exportTarget: Signal<MktgSlidesExportTarget | null> = computed(() => {
    const view = this.view();
    const approved = this.approvedView().revision;
    const agentKey = approved?.type.agentKey;
    if (
      !view ||
      !approved ||
      approved.project !== view.project ||
      approved.revision.id !== view.approvedCurrent?.revisionId ||
      !isMktgSlidesExportAgentKey(agentKey) ||
      (!this.approvedFramework() && !this.approvedKit())
    ) {
      return null;
    }
    return { project: approved.project, agentKey, documentId: approved.documentId, revisionId: approved.revision.id };
  });

  protected readonly mayApprove = computed(() => {
    const view = this.view();
    return Boolean(
      view &&
      this.writer() &&
      !this.userService.impersonating() &&
      this.hasAssetView() &&
      view.type.kind === 'living' &&
      !parseMktgLegacyRevisionId(view.revision.id) &&
      !view.revision.approval
    );
  });

  private readonly sourceParam = toSignal(this.route.queryParamMap.pipe(map((params) => parseLinkedinContentSource(params.get('source')))), {
    initialValue: 'text',
  });
  protected readonly runParam = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('run') ?? '')), { initialValue: '' });
  protected readonly generationParam = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('generation') ?? '')), { initialValue: '' });
  /** 148: a known handoff/ACK chooses run geometry immediately, never a transient document loader. */
  protected readonly runFirstPaint = computed(() => {
    const project = this.projectContext.activeContextUid();
    const { agentKey, documentId } = this.params();
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === agentKey);
    if (!project || !documentId || !type?.catalogAgentId) return false;
    if (this.generating() || this.submittingGeneration() || this.handoffRunId()) return true;
    const token = this.generationParam();
    if (token && this.attempts.peek(token, project, type.catalogAgentId, documentId)) return true;
    const owned = this.attempts.load(project, type.catalogAgentId, type.kind === 'run' ? documentId : undefined);
    if (
      this.runParam() &&
      owned?.attempt?.runId === this.runParam() &&
      (type.kind === 'living' || (owned.request.documentId ?? owned.attempt.documentId) === documentId)
    )
      return true;
    return this.pendingDocuments.load(project, documentId)?.agentId === type.catalogAgentId;
  });

  /** Only a local start/ACK may replace the body after the reader has opened it. */
  protected readonly readStoredBody = computed(() => {
    const owned = this.runDetail()?.runs?.find((run) => run.runId === this.handoffRunId());
    const following = !!owned && (owned.state === 'writing' || owned.state === 'storing' || owned.state === 'questions');
    const selection = this.revisionParam();
    const opening = !!selection && selection !== this.view()?.revision.id;
    return (
      this.publicProgressPolling() &&
      (!this.view() ||
        opening ||
        this.selectionReadPending() ||
        following ||
        !!this.generationParam() ||
        this.submittingGeneration() ||
        this.localProgress() === 'writing' ||
        this.localProgress() === 'storing')
    );
  });

  private readonly request$ = toObservable(
    computed(() => ({
      project: this.projectContext.activeContextUid(),
      slug: this.projectContext.activeContext()?.slug ?? '',
      user: this.isPendingReportAgent(this.params().agentKey) ? this.userService.user()?.sub : undefined,
      subject: this.params().agentKey === 'member-360' ? '' : (this.userService.user()?.sub ?? ''),
      ...this.params(),
      revisionId: this.revisionParam(),
      runId: this.runParam(),
      generation: this.generationParam(),
      reload: this.reloads(),
    }))
  );

  protected readonly selectedRun: Signal<MktgDocumentRunProgress | null> = this.initSelectedRun();
  protected readonly closedRun = computed(() => {
    const run = this.selectedRun();
    return run?.state === 'discarded' || run?.state === 'superseded' ? run : null;
  });
  protected readonly newerRunsLink = computed(() => {
    const root = `${mktgKitRootPath(this.router.url)}/documents`;
    const run = this.closedRun();
    return run?.replacedBy ? `${root}/${run.agentKey}/${run.documentId}` : root;
  });
  protected readonly newerRunsParams = computed(() => ({
    project: this.projectContext.activeContext()?.slug || this.routeProject(),
    ...(this.closedRun()?.replacedBy && { run: this.closedRun()?.replacedBy }),
  }));
  protected readonly progressView = viewChild(MktgRunProgressComponent);
  protected readonly runState = computed(() => this.closedRun()?.state ?? this.progressView()?.runState() ?? null);
  protected readonly liveState = computed(() => {
    if (this.loading() || this.closedRun()) return '';
    if (this.runState()) {
      if (this.publicProgressPolling() && this.runState() !== 'failed') return '';
      return this.progressView()?.liveState() ?? '';
    }
    return this.view() ? this.readiness() : '';
  });
  protected readonly waitingForQuestions = computed(
    () => this.selectedRun()?.state === 'questions' && this.localProgress() === 'writing' && !!MKTG_AGENT_INTAKES[this.runAgentId()]?.oneOffDocument
  );

  protected readonly memberQuestionsCreator = computed(() => {
    const run = this.selectedRun();
    const project = this.projectContext.activeContextUid();
    return (
      run?.agentKey === 'member-360' &&
      !!this.userService.user()?.sub &&
      this.attempts.load(project, 'member-360', this.params().documentId)?.attempt?.runId === run.runId
    );
  });
  protected readonly runAgentId = computed(() => {
    // Member 360 and the audit are tracked runs with their own receivers here: neither uses the shared run controls.
    if (this.params().agentKey === 'member-360' || this.isPendingReportAgent(this.params().agentKey)) return '';
    const type = this.runDetail()?.type ?? MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === this.params().agentKey);
    const id = type?.catalogAgentId;
    const intake = id ? MKTG_AGENT_INTAKES[id] : undefined;
    return id &&
      intake &&
      (type?.kind === 'living' || (intake.tracksDocumentRun && intake.endpoints.answers)) &&
      MKTG_AGENTS.some((agent) => agent.id === id && agent.status === 'active')
      ? id
      : '';
  });

  private readonly assetViewKind = computed(() => {
    const type = this.view()?.type;
    return type?.structuredView ?? MKTG_AGENT_INTAKES[type?.catalogAgentId ?? '']?.assetView;
  });

  protected readonly unsupportedAsset = computed(
    () => this.view()?.type.kind === 'living' && !!this.assetViewKind() && !this.asset() && !this.boilerplates() && !this.brandKit() && !this.faq()
  );

  // === AEO/GEO state seam (fields precede the constructor by repository lint) ===
  protected readonly generating = signal(false);
  private readonly pendingDocuments = inject(MktgPendingDocumentService);
  private readonly printService = inject(MktgPrintService);
  private aeoPrintRequested = false;
  /** A Download PDF press made while the Brand Kit read was still open; it prints once, after the render that follows the read. */
  private aeoPrintWaiting: Subscription | null = null;
  private aeoPrintRender: AfterRenderRef | null = null;
  protected readonly aeoPrintOnlyClass = FOUNDATION_MESSAGE_PRINT_ONLY_CLASS;
  protected readonly activity = signal<MktgRunActivity[]>([]);
  protected readonly aeoActivityStartedAt = signal(0);
  protected readonly isAeoDocument = computed(() => this.isPendingReportAgent(this.params().agentKey));
  protected readonly aeoHeaderTitle = computed(() => {
    const site = this.view()?.aeoGeoReport?.domain;
    return site ? `AEO/GEO report · ${site}` : 'AEO/GEO report';
  });
  protected readonly aeoTitle = computed(() => this.view()?.aeoGeoReport?.report_filename.replace(/\.md$/, '') ?? 'AEO/GEO report');
  protected readonly scoreRows = computed(() => {
    const report = this.view()?.aeoGeoReport;
    return report?.report?.scorecard ?? (report ? AEO_GEO_CATEGORIES.map((category) => ({ ...category, score: report.scores[category.key] })) : []);
  });
  protected readonly runAgent = computed(() => {
    const id = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === this.params().agentKey)?.catalogAgentId;
    return MKTG_AGENTS.find((agent) => agent.id === id);
  });
  protected readonly activityIconClass = computed(
    () =>
      ({
        blue: 'bg-blue-50 text-blue-600',
        emerald: 'bg-emerald-50 text-emerald-600',
        violet: 'bg-violet-50 text-violet-600',
        amber: 'bg-amber-50 text-amber-600',
        red: 'bg-red-50 text-red-600',
        gray: 'bg-gray-100 text-gray-500',
      })[this.runAgent()?.accent ?? 'gray']
  );

  public constructor() {
    bindLfxDocumentTitle(computed(() => (this.view()?.member360 ? this.title() : '')));
    if (isPlatformBrowser(this.platformId)) {
      // Back intent precedes Router's deferred popstate navigation. Drop the historical pin immediately;
      // the new route selector then drives one current-body read, never a background-poll body swap.
      const historySelection = this.location.subscribe((event) => {
        if (event.type !== 'popstate' || !this.revisionParam()) return;
        const revision = this.router.parseUrl(event.url ?? '').queryParams['revision'];
        if (revision) return;
        this.remoteRevisionId.set('');
        this.pinnedRouteRevision = '';
        this.selectionReadPending.set(true);
      });
      this.destroyRef.onDestroy(() => historySelection.unsubscribe());
      this.destroyRef.onDestroy(() => this.clearAeoPrint());
      toObservable(computed(() => this.view()?.aeoGeoReport))
        .pipe(takeUntilDestroyed())
        .subscribe((report) => {
          if (report) void this.printService.prepare('Inter');
        });
      let observedSubject = this.userService.user()?.sub ?? '';
      let readerSelectionKey = '';
      let selectionChanged = true;
      // Action rights follow user context without cancelling document or last-export reads.
      const actionContext = computed(() => ({ subject: this.userService.user()?.sub, impersonating: this.userService.impersonating() }));
      combineLatest([this.request$, toObservable(actionContext)])
        .pipe(
          tap(() => {
            this.cancelWorkbookDownload.next();
            this.downloadingWorkbook.set(false);
            this.workbookError.set('');
            this.writer.set(false);
          }),
          switchMap(([request]) => (request.slug ? this.projectService.getProject(request.slug, false) : of(null))),
          takeUntilDestroyed()
        )
        .subscribe((project) => this.writer.set(!!project?.writer));
      this.request$
        .pipe(
          distinctUntilChanged((previous, current) => {
            const equal = JSON.stringify(previous) === JSON.stringify(current);
            const firstResolution =
              !observedSubject &&
              !!current.subject &&
              !current.generation &&
              JSON.stringify({ ...previous, subject: current.subject }) === JSON.stringify(current);
            observedSubject ||= current.subject;
            if (firstResolution) {
              this.loadedScope = JSON.stringify([current.project, current.subject, current.agentKey, current.documentId]);
            }
            const handoffOnly =
              !!previous.generation &&
              !current.generation &&
              current.runId === this.handoffRunId() &&
              !!current.runId &&
              JSON.stringify({ ...previous, generation: current.generation, runId: current.runId }) === JSON.stringify(current);
            if (firstResolution || handoffOnly) readerSelectionKey = JSON.stringify({ ...current, reload: 0 });
            return equal || firstResolution || handoffOnly;
          }),
          tap((request) => {
            if (request.revisionId !== this.pinnedRouteRevision || request.generation) this.remoteRevisionId.set('');
            const key = JSON.stringify({ ...request, reload: 0 });
            selectionChanged = key !== readerSelectionKey;
            readerSelectionKey = key;
            this.progressRefreshKey.update((value) => String(Number(value) + 1));
            // 145: a refresh is not a new reader selection. Keep the mounted body, choices and announcements.
            if (selectionChanged) {
              if (request.runId) {
                this.loading.set(true);
                this.view.set(null);
                this.runDetail.set(null);
              }
              this.clearAeoPrint();
              this.errorText.set('');
              this.notice.set('');
              this.runHistory.set([]);
              this.currentConflict.set(null);
              this.historyError.set('');
              this.runFailed.set(false);
              this.failureDetails.set('');
              this.activityContext.set(['', undefined]);
              this.refreshWarning.set('');
            }
            const scope = JSON.stringify([request.project, request.agentKey === 'member-360' ? '' : request.subject, request.agentKey, request.documentId]);
            if (scope !== this.loadedScope) {
              this.loadedScope = scope;
              this.remoteRevisionId.set('');
              this.redirectedRun = '';
              this.downstreamSettledKey.set('');
              const exportIdentity = JSON.stringify({ project: request.project, agentKey: request.agentKey, documentId: request.documentId });
              if (this.exportLookupAnsweredKey() !== exportIdentity) this.exportLookupAnsweredKey.set('');

              this.approvalError.set('');
              this.approvalAnnouncement.set('');
              this.editingLink.set(false);
              this.savingLink.set(false);
              this.linkError.set('');
              this.profileWarning.set(false);
              this.linkForm.enable({ emitEvent: false });
              this.view.set(null);
              this.runDetail.set(null);
              this.localProgress.set(null);
              this.submittingGeneration.set(false);
              this.failureText.set('');
              this.unconfirmed.set(false);
              this.retrying.set(false);
              this.handoffRunId.set('');
              this.refreshedFailures.clear();
              this.preparedRunIds.clear();
              this.showAllRevisions.set(false);
              this.railReady.set(false);
              this.notice.set('');
              this.restoringId.set(null);
              this.restoreEpoch++;
              this.restoreNotice.set('');
              this.loading.set(true);
            }
          }),
          switchMap((request) => {
            if (this.isPendingReportAgent(request.agentKey)) {
              this.loading.set(true);
              return this.loadAeoReport(request.project, request.agentKey, request.documentId, request.revisionId, request.user);
            }
            if (!request.project || !request.agentKey || !request.documentId) {
              this.generating.set(false);
              return EMPTY;
            }
            // Member 360 uses the stack's server-recorded run receiver below, not the retired browser-capability poller.
            const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.agentKey === request.agentKey);
            let prepared = null;
            if (type?.catalogAgentId && findMktgRunIntake(request.agentKey, true) && request.subject && request.generation) {
              prepared =
                type.kind === 'run'
                  ? this.attempts.consume(request.generation, request.project, type.catalogAgentId, request.documentId)
                  : this.attempts.consume(request.generation, request.project, type.catalogAgentId);
            }
            this.submittingGeneration.set(!!prepared && !prepared.pending.attempt);
            if (!prepared && selectionChanged) {
              this.localProgress.set(null);
              this.handoffRunId.set('');
              this.failureText.set('');
              this.restoreNotice.set('');
            }
            if (prepared) {
              this.localProgress.set(null);
              this.handoffRunId.set(prepared.pending.attempt?.runId ?? '');
              if (prepared.pending.attempt?.runId) this.preparedRunIds.add(prepared.pending.attempt.runId);
              if (type?.kind === 'run' && prepared.pending.attempt?.runId) this.onProgress({ type: 'submitted' }, prepared.pending);
            }
            // A manual return has no single-use handoff token. Resolve its accepted attempt from the live registry,
            // but let the public metadata confirm that this exact run is still active before reconnecting its result poll.
            const intake = findMktgRunIntake(request.agentKey, true);
            const saved =
              request.agentKey !== 'member-360' &&
              request.subject &&
              !request.generation &&
              !request.revisionId &&
              (type?.kind === 'run' || request.documentId === MKTG_LIVING_DOCUMENT_ID) &&
              intake?.endpoints.result
                ? this.attempts.load(request.project, intake.agentId, type?.kind === 'run' ? request.documentId : undefined)
                : null;
            const needsQuestions = intake?.oneOffDocument && intake.endpoints.answers && saved?.state === 'questions' && !saved.pendingQuestions;
            const recoverable =
              saved && (saved.state === 'writing' || needsQuestions) && saved.attempt?.runId && (!request.runId || request.runId === saved.attempt.runId)
                ? saved
                : null;
            const closedAttempt$ = new ReplaySubject<void>(1);
            const resume = (pending: MktgPendingGeneration) =>
              this.runService.resume(pending).pipe(
                takeUntil(closedAttempt$),
                filter(() => !this.closedRun()),
                tap((progress) => this.onProgress(progress, pending)),
                ignoreElements(),
                catchError((error: unknown) => {
                  const conflict =
                    error instanceof HttpErrorResponse &&
                    error.status === 409 &&
                    pending.request.projectUid === this.projectContext.activeContextUid() &&
                    request.subject === (this.userService.user()?.sub ?? '')
                      ? this.runService.activeRunConflict(error, pending.request)
                      : null;
                  if (conflict) {
                    const retained = this.attempts.load(pending.request.projectUid, pending.request.agentId, pending.request.documentId) ?? pending;
                    this.attempts.save({ ...retained, state: 'failed', activeRunConflict: conflict });
                    const token = this.attempts.prepare(pending.request, true);
                    void this.router.navigate([mktgKitRootPath(this.router.url), pending.request.agentId], {
                      queryParams: {
                        ...MKTG_RUN_RESUME_QUERY_CLEAR,
                        project: this.projectContext.activeContext()?.slug ?? null,
                        mode: null,
                        type: null,
                        questions: token,
                      },
                    });
                    return EMPTY;
                  }
                  // The server closed this run (discarded, or replaced by a newer one) and reads it no further: not a failure
                  // to confirm. The record read beside this poll shows the closed-run line and the way to the newer run.
                  if (isMktgRunClosedError(error)) return EMPTY;
                  const errorType = error instanceof Error ? error.name : typeof error;
                  console.error('Failed to confirm Marketing OS run', error instanceof HttpErrorResponse ? { status: error.status } : { errorType });
                  this.unconfirmed.set(true);
                  this.localProgress.set('failed');
                  this.failureText.set('The run could not be confirmed. Your intake is kept; return to the intake form to try again.');
                  return EMPTY;
                }),
                finalize(() => this.submittingGeneration.set(false))
              );
            const generation$ = prepared ? resume(prepared.pending) : EMPTY;
            const existingView = this.view();
            let known: MktgDocumentReadCycle | null = existingView ? { detail: existingView, view: existingView } : null;
            if (!known && prepared && type) {
              known = {
                detail: {
                  project: request.project,
                  type,
                  documentId: request.documentId,
                  revisions: [],
                  approvedCurrent: null,
                  runs: [],
                  progressUnavailable: true,
                },
                view: null,
              };
            }
            let unavailableCount = 0;
            let observedRun = false;
            // One plain connection-state line while a check fails; it clears on the next good read and the loaded asset stays.
            const unavailable = () => {
              unavailableCount++;
              this.refreshWarning.set(MKTG_POLL_RETRYING_TEXT);
            };
            const read = (poll: boolean) => {
              const readerSubject = this.userService.user()?.sub ?? '';
              const selectedRunId = (MKTG_STARTED_RUN_ID_REGEX.test(request.runId) ? request.runId : '') || this.handoffRunId();
              const metadata$ = defer(() =>
                selectedRunId
                  ? this.documentStore.getDocument(request.project, request.agentKey, request.documentId, poll, undefined, false, selectedRunId)
                  : this.documentStore.getDocument(request.project, request.agentKey, request.documentId, poll)
              ).pipe(
                switchMap((detail) => {
                  const id = (MKTG_STARTED_RUN_ID_REGEX.test(request.runId) ? request.runId : '') || this.handoffRunId();
                  const selected = id ? detail.runs?.find((run) => run.runId === id) : detail.runs?.[0];
                  if (poll || this.localProgress() || selected?.state !== 'failed' || this.refreshedFailures.has(selected.runId)) return of(detail);
                  this.refreshedFailures.add(selected.runId);
                  return this.documentStore
                    .getDocument(request.project, request.agentKey, request.documentId, false, selected.runId, false, selectedRunId || undefined)
                    .pipe(
                      catchError((error: unknown) => (isTransientHttpError(error) ? of({ ...detail, progressUnavailable: true }) : throwError(() => error)))
                    );
                }),
                catchError((error: HttpErrorResponse) => {
                  if (error.status === 404 && prepared && type) {
                    return of<MktgDocumentDetailResponse>({
                      project: request.project,
                      type,
                      documentId: request.documentId,
                      revisions: [],
                      approvedCurrent: null,
                      runs: [],
                    });
                  }
                  return throwError(() => error);
                })
              );
              const cycle$ =
                request.revisionId && !request.runId && !prepared
                  ? this.documentStore
                      .getRevision(request.project, request.agentKey, request.documentId, request.revisionId, poll)
                      .pipe(map((view): MktgDocumentReadCycle => ({ detail: view, view })))
                  : metadata$.pipe(
                      switchMap((detail) => {
                        const selected = detail.runs?.find((run) => run.runId === (request.runId || this.handoffRunId()));
                        if (selected?.state === 'discarded' || selected?.state === 'superseded') {
                          return of<MktgDocumentReadCycle>({ detail, view: known?.view ?? null });
                        }
                        const revisionId =
                          request.revisionId ||
                          detail.current?.revisionId ||
                          detail.revisions.find((revision) => revision.latest)?.id ||
                          detail.revisions[0]?.id;
                        if (!revisionId) return of<MktgDocumentReadCycle>({ detail, view: null });
                        return this.documentStore
                          .getRevision(request.project, request.agentKey, request.documentId, revisionId, true)
                          .pipe(map((view): MktgDocumentReadCycle => ({ detail, view })));
                      })
                    );
              return cycle$.pipe(
                tap((cycle) => {
                  known = cycle;
                  if (cycle.detail.progressUnavailable || cycle.view?.progressUnavailable) unavailable();
                  else {
                    unavailableCount = 0;
                    this.refreshWarning.set('');
                  }
                  this.retireCurrentConflict(cycle);
                  this.runDetail.set(cycle.detail);
                  this.activityContext.set([readerSubject, this.selectedRun()?.activity]);
                  const failure = this.selectedRun();
                  if (this.closedRun()) {
                    closedAttempt$.next();
                    this.localProgress.set(null);
                    this.runFailed.set(false);
                    this.errorText.set('');
                  }
                  if (request.agentKey === 'member-360' && failure?.state === 'failed') {
                    this.runFailed.set(true);
                    this.errorText.set(MEMBER_360_FAILURE_MESSAGES[failure.failureReason ?? 'agent_stopped']);
                    this.failureDetails.set(failure.failureText ?? '');
                  }
                  const selected = cycle.detail.runs?.find((run) => run.runId === this.handoffRunId());
                  if (selected) observedRun = true;
                  if (selected?.state === 'failed' || (observedRun && !selected && cycle.detail.revisions.length)) this.localProgress.set(null);
                }),
                catchError((error: unknown) => {
                  if (!known || !isTransientHttpError(error)) return throwError(() => error);
                  unavailable();
                  return of<MktgDocumentReadCycle>({ detail: known.detail, view: this.view() ?? known.view });
                })
              );
            };
            // Living reads (metadata AND body) share the progress component's one reader and its retry policy.
            const detail$ = (
              type?.kind === 'living'
                ? this.publicReads.pipe(
                    filter(
                      (cycle) =>
                        cycle.detail.project === request.project &&
                        cycle.detail.type.agentKey === request.agentKey &&
                        cycle.detail.documentId === request.documentId
                    ),
                    tap((cycle) => {
                      this.retireCurrentConflict(cycle);
                      this.runDetail.set(cycle.detail);
                      if (this.closedRun()) {
                        closedAttempt$.next();
                        this.localProgress.set(null);
                        this.runFailed.set(false);
                        this.errorText.set('');
                      }
                      this.activityContext.set([request.subject, this.selectedRun()?.activity]);
                      const selected = cycle.detail.runs?.find((run) => run.runId === this.handoffRunId());
                      if (selected) observedRun = true;
                      if (selected?.state === 'failed' || (observedRun && !selected && cycle.detail.revisions.length)) this.localProgress.set(null);
                    })
                  )
                : createVisibilityPoll(
                    this.document,
                    () =>
                      read(false).pipe(
                        expand(() => {
                          if (readMktgRetiredRunHint(this.selectedRun())) return EMPTY;
                          const base: number = this.selectedRun()?.state === 'questions' ? MKTG_RUN_POLL.questionsIntervalMs : MKTG_RUN_POLL.intervalMs;
                          // After a partial read: capped jittered backoff floored at the state's interval, never a stop (a thrown read
                          // retries on the shared poller, floored at `MKTG_RUN_POLL.intervalMs`).
                          const delay = unavailableCount ? pollBackoffDelayMs(unavailableCount, base, MKTG_DOCUMENT_PROGRESS_POLL.maxBackoffMs) : base;
                          return timer(delay).pipe(switchMap(() => read(true)));
                        })
                      ),
                    {
                      intervalMs: MKTG_RUN_POLL.intervalMs,
                      backoffBaseMs: MKTG_RUN_POLL.intervalMs,
                      backoffMaxMs: MKTG_DOCUMENT_PROGRESS_POLL.maxBackoffMs,
                      wakeDebounceMs: VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
                      shouldContinue: () => false,
                    }
                  ).pipe(
                    switchMap((event) => {
                      if (event.kind === 'ok') return of(event.value);
                      // A transient first read fails quietly and the poller retries it; anything else is terminal and the
                      // outer handler logs it once.
                      if (!isTransientHttpError(event.error)) return throwError(() => event.error);
                      // Status only: no upstream payload enters diagnostics.
                      console.error('Marketing OS document read failed', { status: event.error instanceof HttpErrorResponse ? event.error.status : 0 });
                      unavailable();
                      return EMPTY;
                    })
                  )
            ).pipe(
              map((cycle) => cycle.view),
              catchError((error: HttpErrorResponse) => {
                console.error('Marketing OS document read failed for good', { status: error.status });
                this.localProgress.set(null);
                this.runDetail.set(null);
                this.refreshWarning.set(''); // Nothing is retrying beside a final error.
                this.errorText.set(this.loadErrorText(error.status, error.error?.code));
                return of(null);
              })
            );
            const reads$ = recoverable ? detail$.pipe(shareReplay({ bufferSize: 1, refCount: true })) : detail$;
            const recovery$ =
              recoverable && intake
                ? reads$.pipe(
                    filter(() => this.runDetail() !== null && !this.runDetail()?.progressUnavailable),
                    take(1),
                    switchMap(() => {
                      const recorded = this.runDetail()?.runs?.find((run) => run.runId === recoverable.attempt?.runId);
                      const ownedQuestions = intake.oneOffDocument && intake.endpoints.answers && recorded?.state === 'questions';
                      const active = recorded?.state === 'writing' || recorded?.state === 'storing' || ownedQuestions;
                      // The accepted run may have finished before this first metadata read. Confirm its
                      // private result receipt instead of silently treating whichever revision is current as its output.
                      const finishedBeforeRead =
                        !recorded &&
                        !this.preparedRunIds.has(request.runId) &&
                        request.runId === recoverable.attempt?.runId &&
                        !!this.runDetail()?.revisions.length;
                      if (!active && !finishedBeforeRead) return EMPTY;
                      if (active) this.localProgress.set('writing');
                      this.handoffRunId.set(recoverable.attempt?.runId ?? '');
                      return resume({ ...recoverable, request: { ...recoverable.request, intake } });
                    })
                  )
                : EMPTY;
            return merge(generation$, reads$, recovery$).pipe(
              switchMap((view) => {
                if (!view?.member360) return of(view);
                return this.documentStore.listDocuments(request.project).pipe(
                  tap((listing) => this.runHistory.set(listing.groups.find((group) => group.type.agentKey === view.type.agentKey)?.documents ?? [])),
                  map(() => view),
                  catchError(() => {
                    this.historyError.set('Run history could not be loaded.');
                    return of(view);
                  })
                );
              })
            );
          }),
          takeUntilDestroyed()
        )
        .subscribe((view) => {
          this.view.set(view);
          if (view) this.selectionReadPending.set(false);
          if (!this.editingLink() && !this.savingLink())
            this.linkForm.controls.share_link.setValue(this.linkedinContent()?.answers[LINKEDIN_SHARE_LINK_ANSWER_KEY] ?? '');
          this.loading.set(false);
        });
    }
  }

  // === Protected methods ===
  protected onPublicProgress(cycle: MktgDocumentReadCycle): void {
    if (cycle.detail.project !== this.projectContext.activeContextUid()) return;
    // A poll that started before a conflict, or the reader's replay of one, answers with the selection from before
    // it: older than what the page already shows. Merging it would mark the superseded revision current again.
    if (this.predatesConflict(cycle.detail)) {
      if (cycle.detail.progressUnavailable && this.publicProgressPolling()) this.refreshWarning.set(MKTG_POLL_RETRYING_TEXT);
      return;
    }
    const viewed = this.view();
    // False once the cycle's view is the body already on screen with fresh metadata merged in: its flags are an earlier read's.
    let viewRead = true;
    if (
      viewed &&
      !this.readStoredBody() &&
      cycle.detail.project === viewed.project &&
      cycle.detail.type.agentKey === viewed.type.agentKey &&
      cycle.detail.documentId === viewed.documentId
    ) {
      if (
        cycle.detail.runs?.some((run) => run.state === 'writing' || run.state === 'storing') ||
        cycle.detail.revisions.some((row) => row.number > viewed.revision.number)
      ) {
        this.pinnedRouteRevision = this.revisionParam();
        this.remoteRevisionId.set(viewed.revision.id);
      }
      cycle = { ...cycle, view: this.mergeDocumentMetadata(viewed, cycle.detail) };
      viewRead = false;
    } else if (viewed && this.handoffRunId()) {
      this.remoteRevisionId.set('');
    }
    // A verified ACK may arrive before its run= URL replacement. The hint selects a row; only that server row authorizes the redirect.
    const selectedRunId = this.runParam() || this.handoffRunId();
    const run = cycle.detail.runs?.find((entry) => entry.runId === selectedRunId);
    // Another run followed here retires the notice remembered for the earlier one, as the run page does when it starts one.
    const remembered = this.answeredNotice();
    const followed = remembered && !cycle.detail.progressUnavailable ? this.runFollowedInstead(remembered, cycle.detail) : null;
    if (followed) this.concurrentAnswers.observeRun(cycle.detail.project, cycle.detail.type.agentKey, cycle.detail.documentId, followed);
    const commands = mktgRunRouteFor(cycle.detail.type.agentKey, mktgKitRootPath(this.router.url));
    if (this.publicProgressPolling() && cycle.detail.progressUnavailable) {
      this.runDetail.set(cycle.detail);
      // One quiet status line, with or without a body to show; the progress reader keeps checking on its own.
      this.refreshWarning.set(MKTG_POLL_RETRYING_TEXT);
      // A plain URL may show its verified revision; a selected unverified run must not expose an older body.
      this.publicReads.next({ ...cycle, view: selectedRunId ? null : cycle.view });
      this.loading.set(false);
      return;
    }
    // A good public cycle clears the line a partial one put up; a partial revision read (the detail complete, the view's
    // progress not) keeps it, since the reader reports transitions only and repeats of a partial view would show no line.
    // A metadata-only cycle over the body on screen is judged by its own complete detail, never by that body's old flag.
    if (this.publicProgressPolling()) this.refreshWarning.set(viewRead && cycle.view?.progressUnavailable ? MKTG_POLL_RETRYING_TEXT : '');
    if (
      !this.publicProgressPolling() ||
      cycle.detail.progressUnavailable ||
      !run ||
      (run.state !== 'writing' && run.state !== 'storing' && run.state !== 'questions') ||
      !commands
    ) {
      this.publicReads.next(cycle);
      return;
    }
    if (this.redirectedRun === run.runId) return;
    // Resolve the run destination before publishing any stored document body: no old-document flash.
    this.redirectedRun = run.runId;
    // Let the accepted observer consume server proof without publishing an older stored body.
    this.publicReads.next({ ...cycle, view: null });
    this.loading.set(true);
    this.view.set(null);
    const failedNavigation = () => {
      if (this.redirectedRun !== run.runId || cycle.detail.project !== this.projectContext.activeContextUid()) return;
      this.redirectedRun = '';
      this.publicReads.next({ ...cycle, view: null });
      this.loading.set(false);
      this.errorText.set('The run page could not be opened. Open this run from Documents.');
    };
    void this.router
      .navigate(commands, { queryParams: { project: this.projectSlug(), ...MKTG_RUN_RESUME_QUERY_CLEAR, run: run.runId }, replaceUrl: true })
      .then((opened) => {
        if (!opened) failedNavigation();
      })
      .catch(failedNavigation);
  }

  protected onPublicProgressError(error: HttpErrorResponse): void {
    this.runDetail.set(null);
    this.localProgress.set(null);
    this.view.set(null);
    this.loading.set(false);
    this.errorText.set(this.loadErrorText(error.status, error.error?.code));
  }

  protected onRedraftReady(scope: MktgDocumentCommentScope, location: MktgRedraftLanding): void {
    const view = this.view();
    if (
      !this.writer() ||
      !view ||
      view.project !== scope.projectUid ||
      view.revision.id !== scope.revisionId ||
      this.projectContext.activeContextUid() !== scope.projectUid ||
      this.params().agentKey !== location.agentKey ||
      this.params().documentId !== location.documentId
    ) {
      this.notice.set('A new Draft was stored; open it from Revisions');
      return;
    }
    this.dependencyService.notifyDocumentsChanged(scope.projectUid);
    const tab = location.tab ?? this.route.snapshot.queryParamMap.get('tab');
    void this.router.navigate([mktgKitRootPath(this.router.url), 'documents', location.agentKey, location.documentId], {
      queryParams: { ...this.runAgainParams(), mode: null, revision: location.revisionId, ...(tab ? { tab } : {}) },
    });
  }

  /** The server refused a send for another run on this document: say who holds it, then open that run as the guard's Open it does. */
  protected onRedraftElsewhere(scope: MktgDocumentCommentScope, elsewhere: MktgRedraftElsewhere): void {
    const commands = mktgRunRouteFor(scope.agentKey, mktgKitRootPath(this.router.url));
    // No recorded run yet, or the page moved on: the panel keeps the line and nothing navigates.
    if (
      !elsewhere.runId ||
      !MKTG_STARTED_RUN_ID_REGEX.test(elsewhere.runId) ||
      !commands ||
      this.projectContext.activeContextUid() !== scope.projectUid ||
      this.params().agentKey !== scope.agentKey ||
      this.params().documentId !== scope.documentId
    )
      return;
    // The app-level toast outlives the navigation, so the line is still read on the run page.
    this.messages.add({ severity: 'info', summary: elsewhere.message });
    void this.router.navigate(commands, {
      queryParams: { project: this.projectSlug(), ...MKTG_RUN_RESUME_QUERY_CLEAR, mode: null, type: null, run: elsewhere.runId },
    });
  }

  protected onDownloadWorkbook(): void {
    const view = this.view();
    const envelope = view?.member360;
    if (!isPlatformBrowser(this.platformId) || !view || !envelope || !this.writer() || this.loading() || this.downloadingWorkbook()) return;
    const selection = this.revisionParam();
    const subject = this.userService.user()?.sub;
    const current = () => this.userService.user()?.sub === subject && this.sameView(view.project, view, selection) && this.writer();
    if (!current()) return;
    this.downloadingWorkbook.set(true);
    this.workbookError.set('');
    this.member360
      .download(view.project, view.documentId)
      .pipe(
        take(1),
        takeUntil(this.cancelWorkbookDownload),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.downloadingWorkbook.set(false))
      )
      .subscribe({
        next: (blob) => {
          if (!current()) return;
          try {
            const url = URL.createObjectURL(blob);
            // Cleanup outlives the click, but not the document page.
            timer(1000)
              .pipe(
                takeUntilDestroyed(this.destroyRef),
                finalize(() => URL.revokeObjectURL(url))
              )
              .subscribe();
            const link = document.createElement('a');
            link.href = url;
            link.download = `Member360_${envelope.project}_${envelope.period.label}.xlsx`;
            link.click();
          } catch {
            this.workbookError.set('The workbook could not be prepared. Try downloading again.');
          }
        },
        error: () => {
          if (current()) this.workbookError.set('The workbook could not be prepared. Try downloading again.');
        },
      });
  }

  protected onRetryRun(): void {
    const run = this.selectedRun();
    const project = this.projectContext.activeContextUid();
    if (!run || run.state !== 'failed' || !project || this.retrying()) {
      return;
    }
    this.retrying.set(true);
    this.errorText.set('');
    const scope = this.loadedScope;
    const subject = this.userService.user()?.sub;
    this.documentStore
      .retryRun(project, run.agentKey, run.documentId, run.runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (this.loadedScope !== scope || this.projectContext.activeContextUid() !== project || this.userService.user()?.sub !== subject) {
            return;
          }
          this.retrying.set(false);
          this.runDetail.set(detail);
          this.localProgress.set(null);
          this.failureText.set('');
          this.reloads.update((count) => count + 1);
        },
        error: (error: HttpErrorResponse) => {
          if (this.loadedScope !== scope || this.projectContext.activeContextUid() !== project || this.userService.user()?.sub !== subject) {
            return;
          }
          this.retrying.set(false);
          if (error.status === 401 || error.status === 403) {
            this.view.set(null);
            this.runDetail.set(null);
            this.localProgress.set(null);
            this.progressView()?.clear();
          }
          this.errorText.set(
            error.status === 401 || error.status === 403 ? this.loadErrorText(403) : 'The run could not be checked. Try again; no new generation was started.'
          );
        },
      });
  }

  protected onOpenIntake(): void {
    const agentId = this.runAgentId();
    if (!agentId) return;
    const project = this.projectContext.activeContextUid();
    const oneOff = MKTG_AGENT_INTAKES[agentId]?.oneOffDocument;
    let pending = project ? this.attempts.load(project, agentId, oneOff ? this.params().documentId : undefined) : null;
    const intake = MKTG_AGENT_INTAKES[agentId];
    const selected = this.selectedRun();
    if (!oneOff && selected?.state === 'failed' && pending?.attempt?.runId !== selected.runId) pending = null;
    if (pending && selected?.state === 'failed' && pending.attempt?.runId === selected.runId && (pending.state !== 'failed' || pending.pendingQuestions)) {
      pending = { ...pending, state: 'failed', pendingQuestions: undefined };
      this.attempts.save(pending); // The server is authoritative even before the private poll has settled.
    }
    if (pending?.pendingQuestions && selected?.state !== 'failed') {
      const sameQuestions =
        selected?.state === 'questions' &&
        pending.attempt?.runId === selected.runId &&
        (oneOff || pending.pendingQuestions.questionsId === selected.pendingQuestions?.questionsId);
      if (!sameQuestions) {
        this.attempts.save({ ...pending, pendingQuestions: undefined, state: 'writing' });
        pending = null;
      }
    }
    if (!pending && project && oneOff && intake && this.selectedRun()?.state === 'failed') {
      pending = {
        request: { projectUid: project, agentId, intake, documentId: this.params().documentId, answers: {} },
        state: 'failed',
        updatedAt: new Date().toISOString(),
      };
      this.attempts.save(pending); // Public re-entry hint only: no session proof or authority to poll/start.
    }
    const token = pending ? this.attempts.prepare(pending.request, true) : null;
    void this.router.navigate([mktgKitRootPath(this.router.url), agentId], {
      queryParams: {
        ...this.runAgainParams(),
        ...MKTG_RUN_RESUME_QUERY_CLEAR,
        questions: token,
        mode: null,
        run: !oneOff && selected?.state === 'questions' ? selected.runId : null,
      },
    });
  }

  protected onRefreshProgress(): void {
    if (this.submittingGeneration()) return;
    this.reloads.update((count) => count + 1);
  }

  /**
   * The progress reader's own connection-state line is invisible while this view renders it headless (loading, closed run,
   * living document): the reader reports its retrying state and this view shows the one line (and clears it) itself.
   */
  protected onProgressRetrying(retrying: boolean): void {
    if (!this.publicProgressPolling()) return;
    this.refreshWarning.set(retrying ? MKTG_POLL_RETRYING_TEXT : '');
  }

  protected onRunAgain(): void {
    const project = this.projectContext.activeContextUid();
    if (project) this.pendingDocuments.clear(project, this.params().documentId);
  }

  protected onDownload(): void {
    const view = this.view();
    if (!isPlatformBrowser(this.platformId) || !view?.aeoGeoReport) return;
    this.aeoPrintRequested = true;
    // A press while one is already waiting (for the kit read, or for the render after it) is dropped: one press prints once.
    if (this.aeoPrintWaiting) return;
    // The print waits for the Brand Kit read to settle (a kit, or null after a failed read), or a press before it
    // arrives would save the LF-default PDF: the first press is kept and prints after the render that follows the read.
    // A press in the frame after the read settles and before that render prints at once, from the head as rendered then.
    if (this.printKitSettled()) {
      this.printAeoReport();
    } else {
      this.aeoPrintWaiting = this.printKitSettled$.pipe(filter(Boolean), take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        // The settled signal arrives inside an effect, which runs before this template (and the running head's brand) is
        // refreshed; the print clones the DOM, so it waits for the render that follows.
        this.aeoPrintRender = afterNextRender(
          () => {
            this.aeoPrintWaiting = null;
            this.aeoPrintRender = null;
            this.printAeoReport();
          },
          { injector: this.injector }
        );
      });
    }
  }

  protected onToggleAllRevisions(): void {
    this.showAllRevisions.update((expanded) => !expanded);
  }

  protected requestApproval(): void {
    const view = this.view();
    const project = this.projectContext.activeContextUid();
    if (!isPlatformBrowser(this.platformId) || this.confirmingApproval() || !this.mayApprove() || this.writePending()) return;
    if (!view || !project || view.project !== project || this.loading()) return;
    const report = this.viewedReport();
    // A clean report approves directly; one with a source that could not be read, an open gap, a colour conflict or an LF-reference rule is shown first.
    if (!report || !mktgReportNeedsApprovalReview(report)) return this.onApprove();
    const selection = this.revisionParam();
    const epoch = this.restoreEpoch;
    const subject = this.userService.user()?.sub;
    // The reader confirms what was current when the dialog opened; a read merged behind it must not move the expectation.
    const reviewed = this.reviewedCurrent(view);
    const data: MktgApproveGapsDialogData = { report, brandKit: view.type.agentKey === BRAND_KIT_INTAKE.agentId };
    const ref = this.dialogService.open(MktgApproveGapsDialogComponent, {
      header: mktgReportHasOpenGaps(report) ? MKTG_APPROVE_HEADER_GAPS : MKTG_APPROVE_HEADER,
      data,
      modal: true,
      // The dialog focuses its own content on show, so a long list opens at its top rather than at the footer button.
      focusOnShow: false,
      templates: { footer: MktgApproveGapsFooterComponent },
      width: '32rem',
      style: { maxWidth: '90vw' },
      draggable: false,
      resizable: false,
    });
    if (!ref) return;
    this.confirmingApproval.set(true);
    const unregisterDestroy = this.destroyRef.onDestroy(() => ref.close());
    merge(ref.onClose, ref.onDestroy.pipe(map(() => false)))
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.confirmingApproval.set(false);
          unregisterDestroy();
        })
      )
      .subscribe((confirmed: unknown) => {
        if (confirmed === true && epoch === this.restoreEpoch && subject === this.userService.user()?.sub && this.sameView(project, view, selection))
          this.onApprove(reviewed);
      });
  }

  protected onApprove(reviewed?: MktgApproveRevisionRequest): void {
    const view = this.view();
    const project = this.projectContext.activeContextUid();
    if (!view || !project || view.project !== project || this.loading() || !this.mayApprove() || this.writePending()) {
      return;
    }
    this.approvingId.set(view.revision.id);
    this.approvalError.set('');
    this.approvalAnnouncement.set(`Approving revision ${view.revision.number}…`);
    const selection = this.revisionParam();
    const epoch = this.restoreEpoch;
    // The one-shot write outlives navigation; only its presentation is view-scoped.
    this.documentStore
      .approveRevision(project, view.type.agentKey, view.documentId, view.revision.id, reviewed ?? this.reviewedCurrent(view))
      .pipe(finalize(() => this.approvingId.update((id) => (id === view.revision.id ? null : id))))
      .subscribe({
        next: (approved) => {
          this.dependencyService.notifyDocumentsChanged(project);
          if (epoch === this.restoreEpoch && this.sameView(project, view, selection)) {
            this.currentConflict.set(null);
            this.view.set(approved);
            this.approvalAnnouncement.set(`Revision ${view.revision.number} is approved and current.`);
          }
        },
        error: (error: unknown) => {
          if (epoch === this.restoreEpoch && this.sameView(project, view, selection)) {
            if (this.refreshCurrentConflict(error, view, selection, 'approve')) return;
            const message = extractErrorMessage(error, 'The approval could not be confirmed. Reload to see the current state before trying again.');
            this.approvalError.set(message);
            this.approvalAnnouncement.set(message);
          }
        },
      });
  }

  protected onEditProfile(): void {
    if (!this.linkedinContent()?.isAuthor) return;
    void this.router.navigate([LINKEDIN_POST_INTAKE.agentId], {
      relativeTo: this.route.parent,
      state: { [LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY]: LINKEDIN_PROFILE_EDIT_ORIGINS.document },
      queryParams: { profile: 'edit', revision: null, type: null, ...(this.profileWarning() && { profileDocument: this.params().documentId }) },
      queryParamsHandling: 'merge',
    });
  }

  /** An objection to the identity changes the profile, then drafts again: the agent reads it as the saved profile, never as feedback. */
  protected onEditProfileAndRedraft(): void {
    if (!this.linkedinContent()?.isAuthor || !this.writer()) return;
    void this.router.navigate([LINKEDIN_POST_INTAKE.agentId], {
      relativeTo: this.route.parent,
      state: { [LINKEDIN_PROFILE_EDIT_PUSHED_STATE_KEY]: LINKEDIN_PROFILE_EDIT_ORIGINS.redraft },
      queryParams: {
        ...this.runAgainParams(),
        profile: 'edit',
        revision: null,
        type: null,
        mode: mktgRunModeFor(LINKEDIN_POST_INTAKE.agentId),
        ...(this.profileWarning() && { profileDocument: this.params().documentId }),
      },
    });
  }

  protected onEditLink(): void {
    if (!isPlatformBrowser(this.platformId) || this.savingLink()) return;
    this.editingLink.set(true);
    this.linkError.set('');
    afterNextRender(
      () => {
        if (this.destroyRef.destroyed || !this.editingLink()) return;
        const input = this.host.nativeElement.querySelector<HTMLInputElement>('#linkedin-document-share-link');
        input?.focus();
        input?.scrollIntoView({ block: 'center' });
      },
      { injector: this.injector }
    );
  }

  protected onCancelLink(): void {
    if (this.savingLink()) return;
    this.linkForm.controls.share_link.setValue(this.linkedinContent()?.answers[LINKEDIN_SHARE_LINK_ANSWER_KEY] ?? '');
    this.editingLink.set(false);
    this.linkError.set('');
  }

  protected onSaveLink(): void {
    const current = this.view();
    const content = current?.linkedinPost;
    if (!current || !content || !this.editingLink() || this.savingLink()) return;
    const link = normalizeLinkedinShareLink(this.linkForm.controls.share_link.value);
    if (link === null) {
      this.linkError.set('Enter one HTTPS link or leave it empty.');
      return;
    }
    this.savingLink.set(true);
    this.linkError.set('');
    this.linkForm.disable({ emitEvent: false });
    this.documentStore
      .saveLinkedinShareLink(current.project, current.documentId, link)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (this.view() !== current) return;
          this.view.set({ ...current, linkedinPost: { ...content, answers: { ...content.answers, [LINKEDIN_SHARE_LINK_ANSWER_KEY]: response.share_link } } });
          this.linkForm.enable({ emitEvent: false });
          this.linkForm.controls.share_link.setValue(response.share_link);
          this.savingLink.set(false);
          this.editingLink.set(false);
        },
        error: () => {
          if (this.view() !== current) return;
          this.linkForm.enable({ emitEvent: false });
          this.savingLink.set(false);
          this.linkError.set('The link could not be saved. Your saved post is unchanged. Try again or cancel.');
        },
      });
  }

  protected onDraftAnother(): void {
    void this.router.navigate([LINKEDIN_POST_INTAKE.agentId], {
      relativeTo: this.route.parent,
      queryParams: { ...this.runAgainParams(), profile: null, revision: null, type: null, mode: mktgRunModeFor(LINKEDIN_POST_INTAKE.agentId) },
    });
  }

  protected onRestore(revision: MktgRevisionSummary): void {
    const view = this.view();
    const project = this.projectContext.activeContextUid();
    if (!view || view.type.kind === 'run' || !project || this.writePending()) {
      return;
    }

    this.restoringId.set(revision.id);
    this.notice.set('');
    this.errorText.set('');
    const selection = this.revisionParam();
    const subject = this.userService.user()?.sub;
    const epoch = ++this.restoreEpoch;
    // This one-shot write outlives the page. Only its presentation is scoped to
    // the initiating project/revision, so navigation cannot cancel the save.
    this.documentStore
      .restoreRevision(project, view.type.agentKey, view.documentId, revision.id, this.reviewedCurrent(view))
      .pipe(finalize(() => this.restoringId.update((id) => (id === revision.id ? null : id))))
      .subscribe({
        next: (restored) => {
          this.dependencyService.notifyDocumentsChanged(project);
          if (epoch !== this.restoreEpoch || this.userService.user()?.sub !== subject || !this.sameView(project, view, selection)) return;
          const approval = restored.revisions.find((entry) => entry.id === view.revision.id)?.approval ?? null;
          this.view.set({
            ...view,
            revisions: restored.revisions,
            current: restored.current ?? null,
            approvedCurrent: restored.approvedCurrent,
            approval,
            revision: { ...view.revision, latest: view.revision.id === restored.revision.id, approval },
          });
          this.currentConflict.set(null);
          this.notice.set(`Revision ${revision.number} is now current. No revision was added.`);
        },
        error: (error: HttpErrorResponse) => {
          if (epoch !== this.restoreEpoch || this.userService.user()?.sub !== subject || !this.sameView(project, view, selection)) return;
          if (this.refreshCurrentConflict(error, view, selection, 'restore')) return;
          this.errorText.set(this.writeErrorText(error));
        },
      });
  }

  // === Private initializers ===
  private mergeDocumentMetadata(view: MktgRevisionResponse, detail: MktgDocumentDetailResponse): MktgRevisionResponse {
    if (
      JSON.stringify({ revisions: view.revisions, current: view.current, approvedCurrent: view.approvedCurrent }) ===
      JSON.stringify({ revisions: detail.revisions, current: detail.current, approvedCurrent: detail.approvedCurrent })
    )
      return view;
    const row = detail.revisions.find((entry) => entry.id === view.revision.id);
    return {
      ...view,
      revisions: detail.revisions,
      current: detail.current,
      approvedCurrent: detail.approvedCurrent,
      approval: row ? row.approval : view.approval,
      revision: row ? { ...view.revision, latest: row.latest, approval: row.approval } : view.revision,
    };
  }

  private initApprovedView(): Signal<MktgApprovedRevisionState> {
    let bodyKey = '';
    return toSignal(
      toObservable(this.view).pipe(
        distinctUntilChanged(
          (previous, current) =>
            previous?.project === current?.project &&
            previous?.type.agentKey === current?.type.agentKey &&
            previous?.documentId === current?.documentId &&
            previous?.revision.id === current?.revision.id &&
            previous?.approvedCurrent?.revisionId === current?.approvedCurrent?.revisionId
        ),
        switchMap((view) => {
          const nextBodyKey = view ? JSON.stringify([view.project, view.type.agentKey, view.documentId, view.revision.id]) : '';
          this.approvedReadIsExplicit.set(nextBodyKey !== bodyKey);
          bodyKey = nextBodyKey;
          if (!isPlatformBrowser(this.platformId) || !view || !isMktgSlidesExportAgentKey(view.type.agentKey)) {
            return of({ loading: false, revision: null, error: '' });
          }
          return this.documentStore.getApprovedRevision(view, view).pipe(
            map((revision): MktgApprovedRevisionState => {
              if (
                revision &&
                ((revision.type.agentKey === 'foundation-message' && !foundationMessageAssetOfRevision(revision.markdown, revision.sidecar)) ||
                  (revision.type.agentKey === 'brand-kit' && !readBrandKitRevision(revision.sidecar)))
              ) {
                throw new Error('The approved current could not be displayed.');
              }
              return { loading: false, revision, error: '' };
            }),
            startWith({ loading: Boolean(view.approvedCurrent), revision: null, error: '' }),
            catchError((error: unknown) =>
              of({ loading: false, revision: null, error: extractErrorMessage(error, 'The approved current could not be loaded. Reload and try again.') })
            )
          );
        })
      ),
      { initialValue: { loading: false, revision: null, error: '' } }
    );
  }

  private initRailReady(): Signal<boolean> {
    return computed(() => {
      const view = this.view();
      const scope = this.commentScope();
      const selected = this.documentComments.selectedScope();
      const commentsReady =
        !scope ||
        (selected?.projectUid === scope.projectUid &&
          selected.agentKey === scope.agentKey &&
          selected.documentId === scope.documentId &&
          selected.revisionId === scope.revisionId &&
          !!(this.documentComments.loaded() || this.documentComments.loadError()));
      const downstreamReady =
        view?.type.agentKey !== this.frameworkKey || this.downstreamSettledKey() === JSON.stringify([view.project, view.approvedCurrent?.revisionId ?? '']);
      const exportLookup = this.exportLookupTarget();
      const exportReady = !exportLookup || this.exportLookupAnsweredKey() === JSON.stringify(exportLookup);
      return !!view && commentsReady && downstreamReady && exportReady;
    });
  }

  private initCommentScope(): Signal<MktgDocumentCommentScope | null> {
    return computed(() => {
      const view = this.view();
      if (!view || !this.commentContent() || !Object.hasOwn(MKTG_DOCUMENT_COMMENT_LIMITS, view.type.agentKey)) return null;
      if (this.revisionParam() && this.revisionParam() !== view.revision.id) return null;
      return { projectUid: view.project, agentKey: view.type.agentKey as MktgCommentAgentKey, documentId: view.documentId, revisionId: view.revision.id };
    });
  }

  /**
   * The run this page follows instead of the notice's, if any: the `run=` row when it names another run, else a genuinely
   * newer run — one still active (an older run cannot be, once a newer one started), or one started after the notice's run
   * when that run is still listed. Older or failed rows in the history never count.
   */
  private runFollowedInstead(notice: MktgRunAnsweredNotice, detail: MktgDocumentDetailResponse): string | null {
    const selected = this.runParam();
    if (MKTG_STARTED_RUN_ID_REGEX.test(selected) && selected !== notice.runId) return selected;
    const own = detail.runs?.find((row) => row.runId === notice.runId);
    const newer = detail.runs?.find(
      (row) =>
        row.runId !== notice.runId &&
        row.state !== 'failed' &&
        !readMktgRetiredRunHint(row) &&
        (row.state === 'questions' || row.state === 'writing' || row.state === 'storing' || (!!own && Date.parse(row.startedAt) > Date.parse(own.startedAt)))
    );
    return newer?.runId ?? null;
  }

  private initSelectedRun(): Signal<MktgDocumentRunProgress | null> {
    return computed(() => {
      const runs = this.runDetail()?.runs ?? [];
      const selector = this.runParam();
      const selected = (MKTG_STARTED_RUN_ID_REGEX.test(selector) ? selector : '') || this.handoffRunId();
      if (selected) return runs.find((run) => run.runId === selected) ?? null;
      return this.localProgress() ? null : (runs[0] ?? null);
    });
  }

  private initViewedReport(): Signal<MktgAssetReport | null> {
    return computed(() => {
      const faq = this.faq();
      if (!faq) return this.asset()?.report ?? this.brandKit()?.report ?? this.boilerplates()?.report ?? null;
      const gaps = new Set(faq.report.gaps);
      for (const { path, question } of faq.checks.unanswered) {
        gaps.delete(path);
        gaps.add(question);
      }
      return { ...faq.report, gaps: [...gaps] };
    });
  }

  /**
   * The project's Brand Kit, which the print's running head wears: read only
   * while a framework revision or an AEO/GEO report is on screen (a kit or a
   * plain Markdown document prints nothing of this), only in the browser. The
   * server never settles the read: its HTML carries the pending state the client
   * starts from, so the button does not flip. The browser settles none when no
   * kit project applies. A failed read settles as failed: the framework's
   * Download PDF waits and says why, never the LF look.
   */
  private initPrintKitRead(): Signal<MktgPrintKitRead> {
    const projectUid = computed(() =>
      isPlatformBrowser(this.platformId) && (this.asset() !== null || !!this.view()?.aeoGeoReport) ? this.projectContext.activeContextUid() : ''
    );
    const pending: MktgPrintKitRead = MKTG_PRINT_KIT_READ_PENDING;
    // With no kit project, the browser settles none; the server keeps the pending read its HTML hands the client.
    const noProjectRead: MktgPrintKitRead = isPlatformBrowser(this.platformId) ? MKTG_PRINT_KIT_READ_NONE : pending;
    return toSignal(
      toObservable(projectUid).pipe(
        distinctUntilChanged(),
        // A project switch drops the previous project's kit at once: until the new project's kit resolves, the print
        // takes the LF look, never another project's brand, and a Download PDF press waits. No kit project is settled.
        switchMap((uid) => (uid ? this.dependencyService.readBrandKit(uid).pipe(startWith(pending)) : of<MktgPrintKitRead>(noProjectRead)))
      ),
      { initialValue: pending }
    );
  }

  private initVisibleRevisionRows(): Signal<MktgRevisionSummary[]> {
    return computed(() => {
      const rows = this.revisionRows();
      if (this.showAllRevisions()) return rows;
      const openId = this.view()?.revision.id;
      // Current/open rows use slots within the cap, never extra rows beyond it.
      const pinned = new Set(rows.filter((revision) => revision.latest || revision.id === openId).map((revision) => revision.id));
      const newest = rows.filter((revision) => !pinned.has(revision.id)).slice(0, MKTG_DOCUMENT_REVISION_PREVIEW_COUNT - pinned.size);
      const visible = new Set([...pinned, ...newest.map((revision) => revision.id)]);
      return rows.filter((revision) => visible.has(revision.id));
    });
  }

  private initLinkedinContent() {
    return computed(() => {
      const view = this.view();
      return view?.type.agentKey === LINKEDIN_POST_INTAKE.agentId ? readLinkedinDocumentContent(view.linkedinPost, true) : null;
    });
  }

  private initBreadcrumbPage(): Signal<MktgBreadcrumbPage> {
    return computed(() => {
      const view = this.view();
      let label = view?.member360
        ? this.title()
        : (view?.type.itemLabel ?? MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === this.params().agentKey)?.itemLabel ?? 'Document');
      const createdAt = view?.revision.createdAt;
      if (view?.type.agentKey === 'aeo-geo' && typeof createdAt === 'string' && createdAt.trim() && !Number.isNaN(Date.parse(createdAt))) {
        label += ` · ${formatDate(createdAt, 'd MMM y', 'en-US', 'UTC')}`;
      }
      return { kind: 'asset', agentKey: this.params().agentKey, label };
    });
  }

  private initTitle(): Signal<string> {
    return computed(() => {
      const view = this.view();
      if (!view) {
        const type = this.runDetail()?.type;
        // A confirmed run with no revision can name its asset; never guess from route params.
        if (!type) return '';
        // A Member 360 title needs its period, which only a revision has. A failed run never gets one, so name the run.
        // A discarded or superseded run never gets one either: name the type instead, so the title placeholder
        // (announced as "Loading…") does not stay over the closure message.
        if (type.agentKey === 'member-360') {
          if (this.runFailed()) return `The ${type.itemLabel} wasn't finished`;
          return this.closedRun() ? type.label : '';
        }
        const label = mktgKitAssetLabel(type.agentKey) ?? type.itemLabel;
        return `${this.projectContext.activeContext()?.name ?? ''} ${label}`.trim();
      }
      if (view.member360) return `Member 360 · ${view.member360.period.label}`;
      if (view.type.kind === 'living') {
        return `${this.projectContext.activeContext()?.name ?? ''} ${mktgKitAssetLabel(view.type.agentKey) ?? view.type.itemLabel}`.trim();
      }
      const source = this.linkedinContent()?.source;
      return source ? `${view.type.itemLabel} · ${source.label}` : view.type.itemLabel;
    });
  }

  // === Private helpers ===
  private sameView(project: string, view: MktgRevisionResponse, selection: string): boolean {
    return (
      !this.destroyRef.destroyed &&
      this.projectContext.activeContextUid() === project &&
      this.params().agentKey === view.type.agentKey &&
      this.params().documentId === view.documentId &&
      this.view()?.revision.id === view.revision.id &&
      this.revisionParam() === selection
    );
  }

  private expectedCurrentId(view: MktgDocumentDetailResponse): string | undefined {
    return view.current?.revisionId ?? view.revisions.find((revision) => revision.latest)?.id;
  }

  /** What the reader has reviewed as current: the selected revision and the instant it was selected. */
  private reviewedCurrent(view: MktgDocumentDetailResponse): MktgApproveRevisionRequest {
    const expectedCurrentId = this.expectedCurrentId(view);
    const expectedCurrentChangedAt = view.current?.changedAt;
    return { ...(expectedCurrentId ? { expectedCurrentId } : {}), ...(expectedCurrentChangedAt ? { expectedCurrentChangedAt } : {}) };
  }

  /**
   * The page reads continuously (one visibility poller), so a read alone must not take the notice away: it stays until
   * the reader moves, a write of theirs lands, or a read shows the current moved again past the revision it names.
   * Only metadata read from the server counts. The reader's fallback for a failed poll replays the last known detail
   * (flagged unavailable), and a poll that started before the conflict can answer after it: both carry the selection
   * from before the conflict. Each counted read also outdates a conflict re-read still in flight.
   */
  private retireCurrentConflict(cycle: MktgDocumentReadCycle): void {
    // The detail alone decides: a metadata-only cycle carries the body on screen, whose flag is an earlier read's.
    if (cycle.detail.progressUnavailable) return;
    if (this.predatesConflict(cycle.detail)) return;
    this.documentReads++;
    this.settleCurrentConflict(cycle.detail);
  }

  /** While a notice is up: whether this detail carries a selection made before the one the conflict named. */
  private predatesConflict(detail: MktgDocumentDetailResponse): boolean {
    const selectedAt = detail.current?.changedAt;
    return !!this.currentConflict() && !!this.conflictSelectedAt && !!selectedAt && selectedAt < this.conflictSelectedAt;
  }

  /** Complete the notice's link from a read, or retire a notice that names a selection the read shows superseded. */
  private settleCurrentConflict(detail: MktgDocumentDetailResponse): void {
    const notice = this.currentConflict();
    if (!notice) return;
    const current = this.expectedCurrentId(detail) ?? null;
    if (!notice.revisionId) this.currentConflict.set({ ...notice, revisionId: current });
    else if (notice.revisionId !== current) this.currentConflict.set(null);
  }

  /** A rejected selection is never automatically replayed. Refresh metadata, not the viewed bytes. */
  private refreshCurrentConflict(error: unknown, viewed: MktgRevisionResponse, selection: string, action: MktgDocumentCurrentConflictAction): boolean {
    if (!(error instanceof HttpErrorResponse) || error.status !== 409 || error.error?.code !== MKTG_APPROVED_CURRENT_CHANGED) return false;
    const epoch = this.restoreEpoch;
    const subject = this.userService.user()?.sub;
    const body = error.error as MktgDocumentCurrentConflictResponse;
    const notice = describeMktgCurrentConflict(body.current, action);
    this.approvalError.set('');
    this.approvalAnnouncement.set('');
    this.currentConflict.set(notice);
    this.conflictSelectedAt = typeof body.current?.selectedAt === 'string' ? body.current.selectedAt : null;
    const reads = this.documentReads;
    this.documentStore
      .getDocument(viewed.project, viewed.type.agentKey, viewed.documentId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (epoch !== this.restoreEpoch || subject !== this.userService.user()?.sub || !this.sameView(viewed.project, viewed, selection)) return;
          if (detail.project !== viewed.project || detail.type.agentKey !== viewed.type.agentKey || detail.documentId !== viewed.documentId) return;
          // Late answer: the notice was retired or replaced (a write landed, the current moved on), or the poller has
          // read since. Applying it would put older metadata and a cleared notice back.
          if (this.currentConflict() !== notice || reads !== this.documentReads) return;
          const view = this.view();
          if (!view) return;
          this.view.set(this.mergeDocumentMetadata(view, detail));
          this.runDetail.set(detail);
          // This re-read can already show a selection after the one the 409 named: the same rule as any other read.
          this.settleCurrentConflict(detail);
        },
        // Keep the conflict and existing content on a failed metadata refresh; never ask for a page reload.
        error: () => undefined,
      });
    return true;
  }

  private writeErrorText(error: HttpErrorResponse): string {
    if (error.status === 403 || error.status === 404) return this.loadErrorText(error.status, error.error?.code);
    if (error.status === 412) return 'The document changed. Reload before making a revision current.';
    return 'The revision could not be made current. Reload to check its state, then try again.';
  }

  private loadErrorText(status: number, code?: string): string {
    if (status === 401 || status === 403) {
      return 'You need write access to this project to see its Marketing OS documents.';
    }
    if (status === 404) {
      return code === 'MKTG_DOCUMENT_NOT_FOUND' ? 'This document could not be found.' : 'This document has no such revision.';
    }
    return MKTG_NOT_AVAILABLE_TEXT.revision;
  }

  // === Private helpers ===
  private onProgress(progress: MktgGenerateProgress, pending: MktgPendingGeneration): void {
    if (progress.type === 'submitted' || progress.type === 'restored' || progress.type === 'failed' || progress.type === 'refused') {
      this.submittingGeneration.set(false);
    }
    if (progress.type === 'restored') {
      this.localProgress.set(null);
      this.restoreNotice.set(progress.message);
      // A restored intake has no accepted run or stored view to wait for.
      // Land on the form with its saved inputs; navigation grants no Generate authority.
      const commands = this.runAgainLink();
      if (commands) void this.router.navigate(commands, { queryParams: this.runAgainParams(), replaceUrl: true });
      return;
    }
    if (progress.type === 'submitted') {
      const runId =
        this.attempts.load(pending.request.projectUid, pending.request.agentId, pending.request.documentId)?.attempt?.runId ?? pending.attempt?.runId ?? '';
      this.handoffRunId.set(runId);
      if (runId) {
        this.preparedRunIds.add(runId);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { run: runId, generation: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    }
    if (progress.type === 'activity' && this.localProgress() !== 'storing') {
      this.localProgress.set('writing');
    }
    if (progress.type === 'document' || progress.type === 'persisted') {
      const location = progress.documentLocation;
      const type = MKTG_DOCUMENT_TYPES.find((candidate) => candidate.catalogAgentId === pending.request.agentId);
      if (
        location &&
        (!type ||
          location.agentKey !== type.agentKey ||
          location.agentKey !== this.params().agentKey ||
          location.documentId !== this.params().documentId ||
          pending.request.projectUid !== this.projectContext.activeContextUid() ||
          progress.run?.projectUid !== pending.request.projectUid ||
          progress.run?.agentId !== pending.request.agentId)
      ) {
        this.submittingGeneration.set(false);
        this.localProgress.set('failed');
        this.unconfirmed.set(false);
        this.errorText.set('The completed run receipt belongs to another asset. Your intake is kept; open Documents to check it.');
        return;
      }
      if (this.isLinkedinDocument() && progress.type === 'document' && progress.profileSaved === false) this.profileWarning.set(true);
      this.dependencyService.notifyDocumentsChanged(pending.request.projectUid);
      if (location) {
        this.localProgress.set(null);
        void this.router.navigate([mktgKitRootPath(this.router.url), 'documents', location.agentKey, location.documentId], {
          queryParams: { ...this.runAgainParams(), revision: location.revisionId, mode: null },
          replaceUrl: true,
        });
      } else {
        this.localProgress.set('storing');
        if (this.publicProgressPolling()) this.progressView()?.recheck();
      }
    }
    if (progress.type === 'failed' || progress.type === 'refused') {
      this.localProgress.set('failed');
      this.unconfirmed.set(false);
      this.failureText.set(
        progress.type === 'failed' ? progress.failureText || 'The agent could not complete this run. Your intake is kept — try again.' : progress.reply
      );
      if (this.publicProgressPolling()) this.progressView()?.recheck();
    }
    if (progress.type === 'questions') {
      const token = this.attempts.prepare(pending.request, true);
      void this.router.navigate([mktgKitRootPath(this.router.url), pending.request.agentId], {
        queryParams: { ...this.runAgainParams(), ...MKTG_RUN_RESUME_QUERY_CLEAR, questions: token, mode: null },
        replaceUrl: true,
      });
    }
  }

  // === AEO/GEO pending helpers (private methods follow protected methods by repository lint) ===
  private printAeoReport(): void {
    const view = this.view();
    if (!view?.aeoGeoReport) return;
    // The saved PDF's name, like the deck's title: the project, the label the page shows, the revision on the page and its date.
    const title = mktgPrintDocumentTitle(this.projectName(), view.type.itemLabel, view.revision.number, view.revision.createdAt);
    this.printService.printNow(FOUNDATION_MESSAGE_PRINT_BODY_CLASS, title);
  }

  private clearAeoPrint(): void {
    // A press still waiting for the kit, or for the render after it, belongs to the document that is leaving the screen.
    this.aeoPrintWaiting?.unsubscribe();
    this.aeoPrintWaiting = null;
    this.aeoPrintRender?.destroy();
    this.aeoPrintRender = null;
    if (this.aeoPrintRequested) {
      this.printService.clear();
      this.aeoPrintRequested = false;
    }
  }

  private isPendingReportAgent(agentKey: string): boolean {
    return agentKey === AEO_GEO_INTAKE.agentId;
  }

  private loadAeoReport(project: string, agentKey: string, documentId: string, revisionId: string, user: string | undefined) {
    this.generating.set(false);
    this.activity.set([]);
    this.view.set(null);
    if (!project || !documentId || !user) return EMPTY;
    const pending = this.pendingDocuments.load(project, documentId);
    const intake = pending ? MKTG_AGENT_INTAKES[pending.agentId] : null;
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === agentKey);
    const canResume = !!(
      this.isPendingReportAgent(agentKey) &&
      pending &&
      intake?.oneOffDocument &&
      type?.catalogAgentId === agentKey &&
      pending.agentId === agentKey
    );
    const startedAt = Date.parse(pending?.savedAt ?? '');
    this.aeoActivityStartedAt.set(Number.isFinite(startedAt) ? startedAt : Date.now());
    // The server's record of this audit while no report is stored: the run tracker lists it on every writer's read.
    let tracked: MktgDocumentRunProgress | undefined;
    // Following a run without its capability has one absolute end: the run's writing budget, counted from this view's
    // first read of it as running (the public record carries no renewed deadline). A tab return or a focus never moves it.
    let followUntil = 0;
    const read = () =>
      defer(() => {
        // Each read stands alone: a run the server no longer lists must not be followed on what an earlier read said.
        tracked = undefined;
        return revisionId
          ? this.documentStore.getRevision(project, agentKey, documentId, revisionId)
          : this.documentStore.getDocument(project, agentKey, documentId, false, undefined, canResume).pipe(
              switchMap((detail) => {
                const id = detail.current?.revisionId ?? detail.revisions.find((revision) => revision.latest)?.id ?? detail.revisions[0]?.id;
                tracked = id ? undefined : detail.runs?.find((run) => run.documentId === documentId);
                if (id) return this.documentStore.getRevision(project, agentKey, documentId, id);
                // A run record the server could not read says nothing about the audit: a transient failure, as on the living
                // document's receiver. The poller retries it; a follow's deadline (`followUntil`) is kept across the retry
                // and ends it too, so a record that stays unreadable cannot hold the retrying line past the run's budget.
                if (detail.progressUnavailable && followUntil && Date.now() >= followUntil) return throwError(() => new TimeoutError());
                return throwError(() => new HttpErrorResponse({ status: detail.progressUnavailable ? 503 : 404 }));
              })
            );
      });
    // The storage wait's budget is absolute from the moment this view first began waiting (persisted with the pending
    // record, so a tab return, a focus or a reload never moves it); research and answering time are not spent from it.
    // Only a record that cannot be anchored falls back to the run's savedAt.
    const deadlineFor = (run: MktgPendingDocumentRun): number => {
      const anchor = Date.parse(run.waitStartedAt ?? run.savedAt);
      return (Number.isFinite(anchor) ? anchor : Date.now()) + MKTG_RUN_POLL.timeoutMs;
    };
    let denied = false;
    // This browser's capability belongs on the run page until the audit is writing: research and a questions turn are
    // resumed there from the same capability. No storage wait starts here, so the wait's anchor is never set early.
    const runPageUnopened = new Error('The audit run page could not be opened.');
    const resumeOnRunPage = (): Observable<never> =>
      defer(() => {
        const commands = this.runAgainLink();
        return commands ? this.router.navigate(commands, { queryParams: this.runAgainParams(), replaceUrl: true }) : of(false);
      }).pipe(
        catchError((error: unknown) => {
          console.error('Failed to open the audit run page', error);
          return of(false);
        }),
        switchMap((opened) => (opened ? EMPTY : throwError(() => runPageUnopened)))
      );
    const attempt = (): Observable<MktgRevisionResponse | null> => {
      // A refused read is latched for this report (RFC 9110 §15.5.4): no wake sends the same credentials again.
      if (denied) return EMPTY;
      return read().pipe(
        catchError((error: HttpErrorResponse) => {
          if (error.status === 404 && !canResume && (tracked?.state === 'writing' || tracked?.state === 'storing')) {
            // Opened without this browser's capability (another browser, another writer): the server is still running
            // the audit and each read advances it, so the same read is repeated until the report is stored, the run ends,
            // the server stops listing it (the next read's 404 is then final) or the run's deadline passes.
            followUntil ||= Date.now() + MKTG_RUN_POLL.timeoutMs;
            if (Date.now() >= followUntil) throw new TimeoutError();
            this.refreshWarning.set('');
            this.generating.set(true);
            return timer(MKTG_RUN_POLL.intervalMs).pipe(switchMap(() => attempt()));
          }
          if (error.status !== 404 || !canResume || !pending || !intake) throw error;
          // The report is not stored and the audit is not writing yet (still researching, or the server records it as
          // waiting for answers): the run page shows it, and the questions when they arrive.
          if (pending.phase !== 'writing' || tracked?.state === 'questions') return resumeOnRunPage();
          // The server answered (the report is not stored yet): nothing is retrying while the storage wait runs.
          this.refreshWarning.set('');
          this.generating.set(true);
          const anchored = this.pendingDocuments.markWaitStarted(pending);
          return this.pendingDocuments
            .waitForStorage(anchored, intake, (activity) => this.activity.set(activity), deadlineFor(anchored))
            .pipe(switchMap(() => read()));
        }),
        tap(() => this.pendingDocuments.clear(project, documentId)),
        catchError((error: unknown) => {
          console.error('Failed to load the audit document', error);
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          const refused = error instanceof MktgRunRefusalError;
          // A transient HTTP failure (RFC 9110: 408, 429, 5xx, no response) is retried by the poller below; a refusal, the
          // audit's own deadline and everything else, HTTP or not, is final.
          if (!refused && !(error instanceof TimeoutError) && isTransientHttpError(error)) throw error;
          // A closed run stays closed: like a refused read, no wake sends its poll again.
          denied = status === 401 || status === 403 || isMktgRunClosedError(error);
          if (refused) this.errorText.set(error.message);
          else if (error === runPageUnopened) this.errorText.set('This audit is not finished. Open AEO/GEO from the kit to continue it.');
          else if (error instanceof TimeoutError) this.errorText.set(AEO_GEO_TIMEOUT_MESSAGE);
          // The server closed this run (discarded, or replaced by a newer audit) and reads it no further: Run again is below.
          else if (isMktgRunClosedError(error)) this.errorText.set('This audit was closed. Start a new audit.');
          else if (status === 404 && !canResume && tracked?.state === 'questions')
            this.errorText.set('This audit is waiting for answers. Answer them in the browser where it was started, or run a new audit.');
          else if (status === 404 && !canResume && tracked?.state === 'failed') this.errorText.set('The audit ended without a report. Start a new audit.');
          else this.errorText.set(this.loadErrorText(status, error instanceof HttpErrorResponse ? error.error?.code : undefined));
          return of(null);
        })
      );
    };
    // One read that retries itself on the shared poller's capped backoff and again on tab return, focus or reconnect; no button.
    return createVisibilityPoll(this.document, attempt, {
      intervalMs: 0,
      backoffBaseMs: MKTG_RUN_POLL.intervalMs,
      backoffMaxMs: MKTG_DOCUMENT_PROGRESS_POLL.maxBackoffMs,
      shouldContinue: () => false,
    }).pipe(
      tap((event) => {
        this.generating.set(false);
        // A transient failure is one quiet status line; a report that arrives, or a final failure's own text, clears it.
        this.refreshWarning.set(event.kind === 'error' ? MKTG_POLL_RETRYING_TEXT : '');
        if (event.kind === 'ok' && event.value) this.errorText.set('');
      }),
      // Only a result reaches the view: a loaded report stays through a failed re-read, and a failed first read keeps the
      // loading state behind the one line (ending it would leave the page blank, and hide the storage wait a retry starts).
      filter((event) => event.kind === 'ok'),
      map((event) => (event.kind === 'ok' ? event.value : null))
    );
  }
}
