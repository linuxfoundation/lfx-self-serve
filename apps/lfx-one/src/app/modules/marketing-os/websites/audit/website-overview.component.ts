// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, PLATFORM_ID, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AUDIT_DRAFT_BATCH_SIZE } from '@lfx-one/shared/constants/marketing-os-websites-audit.constants';
import type {
  AuditOverview,
  AuditPage,
  AuditPages,
  AuditSite,
  SiteAeoAuditReport,
  SiteDesignLogo,
  SiteDesignMediaAsset,
  SiteDesignSectionPattern,
  SiteHistoryEntry,
  SitePreviewShot,
  SiteWordPressCreatedItem,
} from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { catchError, from, mergeMap, of, Subscription, switchMap, tap } from 'rxjs';

import { AuditReportComponent } from './audit-report.component';
import { AuditService } from './audit.service';
import { WebsiteComposerComponent } from './website-composer.component';
import { WebsiteDesignSystemComponent } from './website-design-system.component';

interface SiteBotTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actionPages?: { id: number; title: string; path: string | null }[];
  cta?: { label: string; kind: 'create-faq-page' | 'show-llms' | 'show-schema' | 'open-health' };
}

@Component({
  selector: 'lfx-website-overview',
  imports: [
    DatePipe,
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiModalComponent,
    UiSpinnerComponent,
    UiSearchInputComponent,
    AuditReportComponent,
    WebsiteComposerComponent,
    WebsiteDesignSystemComponent,
  ],
  templateUrl: './website-overview.component.html',
  styleUrl: './audit.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebsiteOverviewComponent implements OnInit {
  private readonly api = inject(AuditService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly modal = inject(UiModalService);
  private readonly composerRef = viewChild(WebsiteComposerComponent);
  private readonly designSystemRef = viewChild(WebsiteDesignSystemComponent);
  protected confirmation?: DialogRef<boolean>;
  private polling?: Subscription;
  private previewQueueSub?: Subscription;
  private requestId = '';
  private search = '';
  private postSearch = '';
  private loadedApiPage = 0;

  public readonly site = input.required<AuditSite>();
  public readonly development = input<AuditSite>();
  public readonly root = input.required<string>();

  protected readonly pageId = this.route.snapshot.paramMap.get('pageId');
  protected readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly isDesignPanel = computed(() => this.query().get('panel') === 'design' && this.pageId === null);
  protected readonly overview = signal<AuditOverview | null>(null);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly busy = signal(false);

  // Site homepage preview thumbnail
  protected readonly previewShot = signal<SitePreviewShot | null>(null);
  protected readonly loadingPreview = signal(false);
  protected readonly previewError = signal('');

  // Pages (Card view default, 25 per page pagination over 50-item API batches, lazy cached previews)
  protected readonly changes = signal<number | null>(null);
  protected readonly pages = signal<AuditPages | null>(null);
  protected readonly pageError = signal('');
  protected readonly loadingPages = signal(false);
  protected readonly searchValue = signal('');
  protected readonly page = signal(1);
  protected readonly uiPageSize = 25;
  protected readonly apiBatchSize = AUDIT_DRAFT_BATCH_SIZE;
  protected readonly pagesViewMode = signal<'cards' | 'list'>('cards');
  protected readonly pagePreviews = signal<Record<string, { status: 'loading' | 'loaded' | 'unavailable'; dataUrl?: string }>>({});

  protected readonly visiblePageRows = computed<AuditPage[]>(() => {
    const data = this.pages();
    if (!data) return [];
    const offsetInBatch = ((this.page() - 1) * this.uiPageSize) % this.apiBatchSize;
    return data.rows.slice(offsetInBatch, offsetInBatch + this.uiPageSize);
  });

  protected readonly pageRangeLabel = computed(() => {
    const data = this.pages();
    if (!data || data.total === 0) return '0 pages';
    const start = (this.page() - 1) * this.uiPageSize + 1;
    const end = Math.min(start + this.visiblePageRows().length - 1, data.total);
    const totalPages = Math.max(1, Math.ceil(data.total / this.uiPageSize));
    return `Showing ${start}–${end} of ${data.total} pages · Page ${this.page()} of ${totalPages}`;
  });

  protected readonly hasNextPages = computed(() => {
    const data = this.pages();
    return !!data && this.page() * this.uiPageSize < data.total;
  });

  // Posts
  protected readonly posts = signal<AuditPages | null>(null);
  protected readonly postError = signal('');
  protected readonly loadingPosts = signal(false);
  protected readonly postSearchValue = signal('');
  protected readonly postPage = signal(1);

  // History
  protected readonly historyEntries = signal<SiteHistoryEntry[] | null>(null);
  protected readonly loadingHistory = signal(false);
  protected readonly historyError = signal('');

  // Design System patterns, logos & media assets cached for Composer
  protected readonly designPatterns = signal<SiteDesignSectionPattern[]>([]);
  protected readonly designMediaAssets = signal<SiteDesignMediaAsset[]>([]);
  protected readonly designLogos = signal<SiteDesignLogo[]>([]);

  // AEO & SEO Discoverability (compact by default; details progressively disclosed)
  protected readonly aeoReport = signal<SiteAeoAuditReport | null>(null);
  protected readonly loadingAeo = signal(false);
  protected readonly aeoDetailsOpen = signal(false);
  protected readonly showLlmsDraft = signal(false);
  protected readonly showSchemaDraft = signal(false);
  protected readonly copiedLabel = signal('');

  // Collapsible Site-Level Website Bot side panel (collapsed by default on Overview/Pages/Posts)
  protected readonly siteBotOpen = signal(false);
  protected readonly siteBotPrompt = signal('');
  protected readonly siteBotTabHintDismissed = signal(false);
  protected readonly showSiteBotTabHint = computed(() => !this.siteBotPrompt().trim() && !this.siteBotTabHintDismissed());
  protected readonly siteBotBusy = signal(false);
  protected readonly siteBotScopeChips = signal<string[]>(['Site-wide SEO & AEO']);
  protected readonly siteBotTurns = signal<SiteBotTurn[]>([]);
  protected readonly siteBotTabSuggestion = computed(() => {
    const aeo = this.aeoReport();
    if (aeo && aeo.metadata.staleDateMentions.length > 0) {
      return 'Plan a bulk pass to fix missing metadata, alt text, and stale CFP dates';
    }
    return 'Prioritize top pages for a bulk SEO & AEO metadata optimization pass';
  });

  // Composer state (renders full-screen immersively with breadcrumb back to All Posts / All Pages)
  protected readonly composerOpen = signal<{ type: 'page' | 'post'; editId: number | null; pattern: SiteDesignSectionPattern | null } | null>(null);

  public canLeave(): boolean | Promise<boolean> {
    if (this.composerOpen()) return this.composerRef()?.canLeave() ?? true;
    return this.designSystemRef()?.canLeave() ?? true;
  }

  public ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.confirmation?.close(false);
      this.previewQueueSub?.unsubscribe();
    });
    this.load();
    this.loadPreview(false);
    this.preloadDesignPatterns();
    this.loadAeo();
    if (this.development()) {
      this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
        const panel = query.get('panel');
        if (panel === 'pages') {
          if (!this.pages()) this.loadPages(1, true);
          else if (this.pagesViewMode() === 'cards') this.queueVisiblePagePreviews();
        }
        if (panel === 'posts' && !this.posts()) this.loadPosts(1, true);
        if (panel === 'history' && !this.historyEntries()) this.loadHistory();
      });
      // Pre-warm page 1 list & top page card previews in the background on overview (not single-finding pages)
      if (!this.pageId) this.prewarmPagesInBackground();
    }
  }

  protected openPanel(panel: 'pages' | 'posts' | 'design' | 'health' | 'history' | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { panel, item: null, check: null },
      queryParamsHandling: 'merge',
    });
  }

  protected load(): void {
    this.polling?.unsubscribe();
    this.error.set('');
    this.polling = this.api
      .overview(this.site())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.busy.set(false);
          if (data.running) this.requestId = '';
        },
        error: (error) => {
          this.busy.set(false);
          this.overview.set(null);
          this.error.set(this.api.mos.failure(error, 'Couldn’t load this website. Try again.').message);
        },
      });
  }

  protected loadPreview(refresh = false): void {
    if (this.loadingPreview()) return;
    this.loadingPreview.set(true);
    this.previewError.set('');
    this.api
      .preview(this.site(), refresh)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shot) => {
          this.previewShot.set(shot);
          this.loadingPreview.set(false);
        },
        error: () => {
          this.loadingPreview.set(false);
          this.previewError.set(
            this.previewShot()
              ? 'Couldn’t refresh the live preview right now. Showing the last captured preview.'
              : 'Couldn’t capture a live preview right now. Try refreshing again.'
          );
        },
      });
  }

  protected canRun(data: AuditOverview): boolean {
    const role = this.api.mos.session()?.role;
    return data.canStart && this.site().canStart && data.role === role && (role === 'admin' || role === 'marketing_admin');
  }

  protected confirmStart(template: TemplateRef<unknown>): void {
    if (this.confirmation || this.busy() || !this.browser) return;
    this.confirmation = this.modal.open<boolean>(template, { autoFocus: '[data-testid="sites-cancel"] button', describedBy: true });
    this.confirmation.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      this.confirmation = undefined;
      if (confirmed && !this.overview()?.running) this.change();
    });
  }

  protected change(): void {
    const data = this.overview();
    if (!this.browser || !data || !this.canRun(data) || this.busy() || (data.running && (!data.running.yours || data.running.status !== 'running'))) return;
    this.polling?.unsubscribe();
    this.busy.set(true);
    this.actionError.set('');
    if (!data.running && !this.requestId) this.requestId = crypto.randomUUID();
    this.api
      .change(this.site(), data.running, this.requestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.requestId = '';
          this.load();
        },
        error: (error) => {
          const failure = this.api.mos.failure(error, 'Couldn’t confirm the audit status. Check the latest result before trying again.');
          if (failure.status >= 400 && failure.status < 500) this.requestId = '';
          this.actionError.set(failure.message);
          this.load();
        },
      });
  }

  protected setPagesViewMode(mode: 'cards' | 'list'): void {
    this.pagesViewMode.set(mode);
    if (mode === 'cards') {
      this.queueVisiblePagePreviews();
    } else {
      this.previewQueueSub?.unsubscribe();
    }
  }

  protected loadPages(uiPage: number, newSearch = false, retryCount = 0): void {
    const dev = this.development();
    if (!dev || (this.loadingPages() && retryCount === 0)) return;
    if (newSearch) {
      this.search = this.searchValue().trim();
      this.loadedApiPage = 0;
    }
    this.page.set(uiPage);
    const neededApiPage = Math.floor(((uiPage - 1) * this.uiPageSize) / this.apiBatchSize) + 1;

    // Fast path: reuse already-loaded 50-item API batch when paging within the same pair of 25-item pages
    if (!newSearch && this.pages() && this.loadedApiPage === neededApiPage) {
      if (this.pagesViewMode() === 'cards') this.queueVisiblePagePreviews();
      return;
    }

    this.loadingPages.set(true);
    this.pageError.set('');
    if (retryCount === 0) this.pages.set(null);
    this.previewQueueSub?.unsubscribe();
    this.api
      .draft(dev)
      .pipe(
        switchMap((draft) => {
          this.changes.set(draft.items.reduce((count, item) => count + item.changes.length, 0));
          return this.api.pages(dev, neededApiPage, this.search);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (data) => {
          this.loadedApiPage = neededApiPage;
          this.pages.set(data);
          this.loadingPages.set(false);
          if (this.pagesViewMode() === 'cards') this.queueVisiblePagePreviews();
        },
        error: (error) => {
          if (error?.status === 503 && retryCount < 1) {
            setTimeout(() => this.loadPages(uiPage, false, retryCount + 1), 600);
            return;
          }
          this.loadingPages.set(false);
          this.pageError.set(this.api.pageFailure(error, 'Couldn’t load development pages. Try again.'));
        },
      });
  }

  protected previewStateFor(pagePath: string | null): { status: 'loading' | 'loaded' | 'unavailable'; dataUrl?: string } {
    if (!pagePath) return { status: 'unavailable' };
    return this.pagePreviews()[pagePath] ?? { status: 'loading' };
  }

  protected loadPosts(page: number, newSearch = false): void {
    const dev = this.development();
    if (!dev || this.loadingPosts()) return;
    if (newSearch) this.postSearch = this.postSearchValue().trim();
    this.postPage.set(page);
    this.loadingPosts.set(true);
    this.postError.set('');
    this.posts.set(null);
    this.api
      .posts(dev, page, this.postSearch)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.posts.set(data);
          this.loadingPosts.set(false);
        },
        error: (error) => {
          this.loadingPosts.set(false);
          this.postError.set(this.api.pageFailure(error, 'Couldn’t load WordPress posts. Try again.'));
        },
      });
  }

  protected loadHistory(): void {
    const dev = this.development();
    if (!dev || this.loadingHistory()) return;
    this.loadingHistory.set(true);
    this.historyError.set('');
    this.api
      .history(dev)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (entries) => {
          this.historyEntries.set(entries);
          this.loadingHistory.set(false);
        },
        error: (err) => {
          this.loadingHistory.set(false);
          this.historyError.set(this.api.mos.failure(err, 'Couldn’t load site history.').message);
        },
      });
  }

  protected async openNewItem(type: 'page' | 'post', pattern: SiteDesignSectionPattern | null = null): Promise<void> {
    const design = this.designSystemRef();
    if (design && !(await design.canLeave())) return;
    const targetPanel = type === 'post' ? 'posts' : 'pages';
    this.composerOpen.set({ type, editId: null, pattern });
    if (this.query().get('panel') !== targetPanel) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { panel: targetPanel, item: null, check: null },
        queryParamsHandling: 'merge',
      });
    }
  }

  protected async openEditPost(id: number): Promise<void> {
    const design = this.designSystemRef();
    if (design && !(await design.canLeave())) return;
    this.composerOpen.set({ type: 'post', editId: id, pattern: null });
  }

  protected openPatternComposer(ev: { pattern: SiteDesignSectionPattern; type: 'page' | 'post' }): void {
    void this.openNewItem(ev.type, ev.pattern);
  }

  protected onComposerSaved(item: SiteWordPressCreatedItem): void {
    if (item.type === 'page') this.loadPages(1, true);
    if (item.type === 'post') this.loadPosts(1, true);
    this.historyEntries.set(null);
  }

  protected closeComposer(): void {
    this.composerOpen.set(null);
  }

  protected loadAeo(): void {
    if (this.loadingAeo()) return;
    this.loadingAeo.set(true);
    this.api
      .aeo(this.site())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => {
          this.aeoReport.set(report);
          this.loadingAeo.set(false);
        },
        error: () => {
          this.loadingAeo.set(false);
        },
      });
  }

  protected copyText(label: string, text: string): void {
    if (!this.browser || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      this.copiedLabel.set(label);
      setTimeout(() => {
        if (this.copiedLabel() === label) this.copiedLabel.set('');
      }, 2500);
    });
  }

  protected openAeoDraft(which: 'llms' | 'schema'): void {
    this.aeoDetailsOpen.set(true);
    if (which === 'llms') this.showLlmsDraft.set(!this.showLlmsDraft());
    else this.showSchemaDraft.set(!this.showSchemaDraft());
  }

  protected runAeoQuickWin(kind: string): void {
    if (kind === 'generate-llms') {
      this.aeoDetailsOpen.set(true);
      this.showLlmsDraft.set(true);
      return;
    }
    if (kind === 'apply-schema') {
      this.aeoDetailsOpen.set(true);
      this.showSchemaDraft.set(true);
      return;
    }
    if (kind === 'create-faq-page' && this.development()) {
      this.openNewItem('page', {
        id: 'aeo-faq-starter',
        name: 'AEO Key Facts & FAQ Page',
        kind: 'hero',
        description: 'Structured canonical overview and FAQ optimized for ChatGPT, Claude, and Perplexity.',
        htmlTemplate: `<!-- wp:heading {"level":1} -->\n<h1 class="wp-block-heading">About ${this.site().name}: Key Facts &amp; FAQ</h1>\n<!-- /wp:heading -->\n\n<!-- wp:paragraph -->\n<p><strong>${this.site().name}</strong> is a vendor-neutral open-source foundation hosted by The Linux Foundation.</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:heading {"level":2} -->\n<h2 class="wp-block-heading">Frequently Asked Questions</h2>\n<!-- /wp:heading -->\n\n<!-- wp:heading {"level":3} -->\n<h3 class="wp-block-heading">How is ${this.site().name} governed?</h3>\n<!-- /wp:heading -->\n\n<!-- wp:paragraph -->\n<p>Operated under open Linux Foundation technical governance with global enterprise and individual contributors.</p>\n<!-- /wp:paragraph -->`,
      });
      return;
    }
    if (kind === 'fix-metadata') {
      this.launchSiteBotBulkAction('Bulk-fix missing meta titles, descriptions & image alt text');
    }
  }

  protected toggleSiteBot(): void {
    this.siteBotOpen.update((v) => !v);
  }

  protected removeSiteBotChip(chip: string): void {
    this.siteBotScopeChips.update((chips) => chips.filter((c) => c !== chip));
  }

  protected onSiteBotKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && this.showSiteBotTabHint()) {
      event.preventDefault();
      this.siteBotTabHintDismissed.set(true);
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && this.showSiteBotTabHint()) {
      event.preventDefault();
      this.siteBotPrompt.set(this.siteBotTabSuggestion());
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendSiteBotPrompt();
    }
  }

  protected launchSiteBotBulkAction(label: string): void {
    this.siteBotOpen.set(true);
    this.siteBotScopeChips.set(['Bulk SEO & AEO', this.site().name]);
    this.siteBotPrompt.set(label);
    this.sendSiteBotPrompt();
  }

  protected sendSiteBotPrompt(): void {
    const prompt = this.siteBotPrompt().trim();
    if (!prompt || this.siteBotBusy()) return;
    this.siteBotOpen.set(true);
    this.siteBotPrompt.set('');
    this.siteBotTurns.update((turns) => [...turns, { id: 'su-' + Date.now(), role: 'user', text: prompt }]);

    const dev = this.development();
    const existingRows = this.pages()?.rows ?? [];
    if (dev && existingRows.length === 0) {
      this.siteBotBusy.set(true);
      this.api
        .pages(dev, 1, '')
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (data) => {
            this.loadedApiPage = 1;
            this.pages.set(data);
            this.siteBotBusy.set(false);
            this.appendSiteBotPlan(prompt, data.rows);
          },
          error: () => {
            this.siteBotBusy.set(false);
            this.appendSiteBotPlan(prompt, []);
          },
        });
      return;
    }
    this.appendSiteBotPlan(prompt, existingRows);
  }

  protected runSiteBotCta(kind: 'create-faq-page' | 'show-llms' | 'show-schema' | 'open-health'): void {
    if (kind === 'create-faq-page') this.runAeoQuickWin('create-faq-page');
    else if (kind === 'show-llms') this.openAeoDraft('llms');
    else if (kind === 'show-schema') this.openAeoDraft('schema');
    else this.openPanel('health');
  }

  private appendSiteBotPlan(prompt: string, rows: AuditPage[]): void {
    const aeo = this.aeoReport();
    const health = this.overview()?.last?.result;
    const lower = prompt.toLowerCase();
    const topPages = rows.slice(0, 6).map((r) => ({ id: r.id, title: r.title || 'Untitled page', path: r.path }));

    if (/llms\.txt/i.test(lower)) {
      this.siteBotTurns.update((turns) => [
        ...turns,
        {
          id: 'sa-' + Date.now(),
          role: 'assistant',
          text: `${this.site().name} /llms.txt is currently ${aeo?.llmsTxt.present ? 'present' : 'missing'}. I prepared an up-to-date foundation draft covering your canonical docs, governance, and events. Open it below to review and copy before publishing.`,
          cta: { label: 'Open /llms.txt draft', kind: 'show-llms' },
        },
      ]);
      return;
    }

    if (/schema|json-ld/i.test(lower)) {
      this.siteBotTurns.update((turns) => [
        ...turns,
        {
          id: 'sa-' + Date.now(),
          role: 'assistant',
          text: `Detected ${aeo?.structuredData.detectedTypes.length ?? 0} JSON-LD schema block(s) on ${this.site().address}. Review the recommended Organization + WebSite entity snippet to strengthen AI answer citations.`,
          cta: { label: 'View JSON-LD schema', kind: 'show-schema' },
        },
      ]);
      return;
    }

    const scoreVal = health?.score?.score;
    const healthSummary =
      scoreVal !== undefined && scoreVal !== null ? `Site Health is ${scoreVal}/100 (${this.overview()?.last?.pagesRead ?? 0} pages checked).` : '';
    const aeoSummary = aeo
      ? `AEO is ${aeo.aeoScore}/100 with ${aeo.metadata.staleDateMentions.length} freshness alert(s) and ${aeo.metadata.imagesMissingAlt} missing alt tag(s).`
      : '';
    const text = topPages.length
      ? `${healthSummary} ${aeoSummary} Here is a human-in-the-loop bulk queue for ${this.site().name} — open any page below to run Suggest All SEO/AEO and apply edits into a reviewable draft (never auto-published):`.trim()
      : `${healthSummary} ${aeoSummary} Review Site Health findings or create an AEO Key Facts & FAQ page to capture direct AI citations.`.trim();

    this.siteBotTurns.update((turns) => [
      ...turns,
      {
        id: 'sa-' + Date.now(),
        role: 'assistant',
        text,
        actionPages: topPages,
        cta: topPages.length ? undefined : { label: 'Open Site Health', kind: 'open-health' },
      },
    ]);
  }

  private queueVisiblePagePreviews(): void {
    if (!this.browser) return;
    this.previewQueueSub?.unsubscribe();
    const rows = this.visiblePageRows();
    const existing = this.pagePreviews();
    const toFetch = rows
      .map((r) => r.path)
      .filter((p): p is string => !!p && p.startsWith('/') && existing[p]?.status !== 'loaded' && existing[p]?.status !== 'unavailable');
    if (!toFetch.length) return;

    this.pagePreviews.update((map) => {
      const next = { ...map };
      for (const p of toFetch) {
        if (!next[p]) next[p] = { status: 'loading' };
      }
      return next;
    });

    // Respect backend 4-slot warm browser pool; capture from connected dev site so dev-only pages render 200 instead of prod 404.
    const previewSite = this.development() ?? this.site();
    this.previewQueueSub = from(toFetch)
      .pipe(
        mergeMap(
          (pagePath) =>
            this.api.preview(previewSite, false, pagePath).pipe(
              tap((shot) => {
                this.pagePreviews.update((map) => ({
                  ...map,
                  [pagePath]: { status: 'loaded', dataUrl: shot.dataUrl },
                }));
              }),
              catchError(() => {
                this.pagePreviews.update((map) => ({
                  ...map,
                  [pagePath]: { status: 'unavailable' },
                }));
                return of(null);
              })
            ),
          4
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private prewarmPagesInBackground(): void {
    const dev = this.development();
    if (!this.browser || !dev || this.query().get('panel') === 'pages') return;
    this.api
      .pages(dev, 1, '')
      .pipe(
        switchMap((data) => {
          if (!this.pages()) {
            this.loadedApiPage = 1;
            this.pages.set(data);
          }
          const paths = data.rows
            .slice(0, 12)
            .map((r) => r.path)
            .filter((p): p is string => !!p && p.startsWith('/'));
          return from(paths).pipe(
            mergeMap(
              (pagePath) =>
                this.api.preview(dev, false, pagePath).pipe(
                  tap((shot) => {
                    this.pagePreviews.update((map) => ({
                      ...map,
                      [pagePath]: { status: 'loaded', dataUrl: shot.dataUrl },
                    }));
                  }),
                  catchError(() => {
                    this.pagePreviews.update((map) => ({
                      ...map,
                      [pagePath]: { status: 'unavailable' },
                    }));
                    return of(null);
                  })
                ),
              3
            )
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private preloadDesignPatterns(): void {
    this.api
      .design(this.site())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.designPatterns.set(d.current?.content.patterns ?? []);
          this.designMediaAssets.set(d.current?.content.mediaAssets ?? []);
          this.designLogos.set(d.current?.content.logos ?? []);
        },
        error: () => this.designPatterns.set([]),
      });
  }
}
