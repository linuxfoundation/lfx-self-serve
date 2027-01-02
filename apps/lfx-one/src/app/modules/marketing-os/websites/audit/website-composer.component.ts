// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, output, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import type {
  AuditSite,
  SiteDesignLogo,
  SiteDesignMediaAsset,
  SiteDesignSectionPattern,
  SiteItemRecommendation,
  SiteItemRecommendationsResult,
  SiteWordPressCategory,
  SiteWordPressCreatedItem,
  SiteWordPressLiveVerification,
} from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { escapeHtml } from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { firstValueFrom } from 'rxjs';

import { emailPreview } from './website-preview-doc';
import { AuditService } from './audit.service';

interface ComposerSnapshot {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  categories: string;
}

@Component({
  selector: 'lfx-website-composer',
  imports: [UiBadgeComponent, UiButtonComponent, UiInputComponent, UiModalComponent, UiNoteComponent, UiSpinnerComponent, UiTextareaComponent],
  templateUrl: './website-composer.component.html',
  styleUrl: './audit.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class WebsiteComposerComponent implements OnInit {
  private readonly api = inject(AuditService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modal = inject(UiModalService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly leaveConfirmTemplate = viewChild<TemplateRef<unknown>>('leaveConfirm');
  private leaveDialog?: DialogRef<boolean>;

  public readonly publicSite = input<AuditSite | null>(null);
  public readonly devSite = input.required<AuditSite>();
  public readonly itemType = input.required<'page' | 'post'>();
  public readonly editId = input<number | null>(null);
  public readonly initialPattern = input<SiteDesignSectionPattern | null>(null);
  public readonly patterns = input<SiteDesignSectionPattern[]>([]);
  public readonly mediaAssets = input<SiteDesignMediaAsset[]>([]);
  public readonly logos = input<SiteDesignLogo[]>([]);

  public readonly closed = output<void>();
  public readonly saved = output<SiteWordPressCreatedItem>();

  protected readonly loadState = signal<'loading' | 'ready' | 'error'>('ready');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly receipt = signal<SiteWordPressCreatedItem | null>(null);
  protected readonly liveVerification = signal<SiteWordPressLiveVerification | null>(null);
  protected readonly verifyingLive = signal(false);
  protected readonly confirmingPublish = signal(false);
  protected readonly confirmingDiscard = signal(false);
  protected readonly pendingPattern = signal<SiteDesignSectionPattern | null>(null);
  protected readonly viewMode = signal<'split' | 'write' | 'preview'>('split');
  protected readonly botOpen = signal(true);
  protected readonly showSerpDrawer = signal(false);
  protected readonly showAssetsDrawer = signal(false);
  protected readonly showJsonLd = signal(false);

  // Minimalistic Website Bot panel state (consistent with Page Editor 2-panel pattern)
  protected readonly botTargetFields = signal<('title' | 'excerpt' | 'content')[]>(['title', 'excerpt', 'content']);
  protected readonly botPrompt = signal('');
  protected readonly botTabHintDismissed = signal(false);
  protected readonly showBotTabHint = computed(() => !this.botPrompt().trim() && !this.botTabHintDismissed());
  protected readonly editVersion = signal(0);
  protected readonly botMessages = signal<
    {
      id: string;
      role: 'user' | 'assistant';
      text: string;
      scopeLabel?: string;
      editVersion?: number;
      appliedIds?: string[];
      result?: SiteItemRecommendationsResult;
    }[]
  >([]);
  protected readonly findingRecs = signal(false);
  protected readonly recsError = signal('');
  protected readonly recommendations = signal<SiteItemRecommendationsResult | null>(null);
  protected readonly appliedRecIds = signal<string[]>([]);

  protected readonly title = signal('');
  protected readonly slug = signal('');
  protected readonly excerpt = signal('');
  protected readonly content = signal('');
  protected readonly selectedCategories = signal<number[]>([]);
  protected readonly categories = signal<SiteWordPressCategory[]>([]);
  protected readonly currentId = signal<number | null>(null);
  protected readonly currentStatus = signal<'draft' | 'publish'>('draft');
  protected readonly loadedVersion = signal<string | undefined>(undefined);
  private readonly baseline = signal<ComposerSnapshot>({ title: '', slug: '', excerpt: '', content: '', categories: '' });
  private slugTouched = false;
  private createRequestId = '';

  protected readonly isPublished = computed(() => this.currentStatus() === 'publish');
  protected readonly canWrite = computed(() => this.loadState() === 'ready' && !this.busy());
  protected readonly breadcrumbSection = computed(() => (this.itemType() === 'post' ? 'Posts' : 'Pages'));

  protected readonly heading = computed(() => {
    const kind = this.itemType() === 'post' ? 'Post' : 'Page';
    return this.currentId() ? `Edit ${kind}` : `New ${kind}`;
  });

  protected readonly hasUnsavedChanges = computed(() => {
    if (this.loadState() !== 'ready') return false;
    const base = this.baseline();
    const cur = this.currentSnapshot();
    return (
      cur.title !== base.title || cur.slug !== base.slug || cur.excerpt !== base.excerpt || cur.content !== base.content || cur.categories !== base.categories
    );
  });

  /**
   * Approved isolated, sanitized document renderer for Preview (sandbox="" iframe srcdoc; zero raw DOM attachment).
   * Per docs/architecture/frontend/untrusted-html-preview.md, bypassSecurityTrustHtml is called ONLY on the
   * reconstructed allowlisted output of emailPreview() (or the static CSP-locked fallback), never on raw input.
   */
  protected readonly isolatedPreviewDoc = computed<SafeHtml>(() => {
    const headingText = escapeHtml(this.title().trim() || 'Untitled');
    const summaryText = this.excerpt().trim() ? `<p><em>${escapeHtml(this.excerpt().trim())}</em></p><hr>` : '';
    const raw = this.content().trim();
    let bodyHtml: string;
    if (!raw) {
      bodyHtml = '<p>Start writing or apply a Design System pattern to preview your content here.</p>';
    } else if (raw.startsWith('<')) {
      bodyHtml = raw.replace(/<!--[\s\S]*?-->/g, '');
    } else {
      bodyHtml = raw
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
        .join('');
    }
    const wrapped = `<div><h1>${headingText}</h1>${summaryText}${bodyHtml}</div>`;
    const reconstructed =
      emailPreview(wrapped, true)?.html ??
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{margin:0;padding:24px;font:16px/1.6 Arial,sans-serif;color:#111827;background:#ffffff}</style></head><body><h1>${headingText}</h1><p>Preview unavailable for this content.</p></body></html>`;
    return this.sanitizer.bypassSecurityTrustHtml(reconstructed);
  });

  protected readonly serpUrl = computed(() => {
    const origin = this.publicSite()?.address || this.devSite().address;
    const prefix = this.itemType() === 'post' ? '/blog/' : '/';
    return `${origin}${prefix}${this.slug().trim() || 'untitled'}/`;
  });

  protected readonly activeBotTargets = computed<('title' | 'excerpt' | 'content')[]>(() =>
    this.itemType() === 'page' ? this.botTargetFields().filter((f) => f !== 'excerpt') : this.botTargetFields()
  );

  protected readonly botScopeSummary = computed(() =>
    this.activeBotTargets()
      .map((f) => {
        if (f === 'title') return 'Title & Slug';
        return f === 'excerpt' ? 'Excerpt' : 'Content';
      })
      .join(', ')
  );

  protected readonly botTabSuggestion = computed(() => {
    const kind = this.itemType();
    const siteName = this.publicSite()?.name || this.devSite().name || 'this site';
    return `Run SEO & AEO analysis on ${this.botScopeSummary()} for this ${siteName} ${kind}`;
  });

  public ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.leaveDialog?.close(false));
    const id = this.editId();
    if (this.itemType() === 'post') {
      this.api
        .categories(this.devSite())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (cats) => this.categories.set(cats),
          error: () => this.categories.set([]),
        });
    }
    if (id) {
      this.loadExisting(id);
    } else {
      const pattern = this.initialPattern();
      if (pattern) {
        this.content.set(pattern.htmlTemplate);
      }
      this.loadState.set('ready');
      this.captureBaseline();
    }
  }

  public async canLeave(): Promise<boolean> {
    if (this.busy()) return false;
    if (!this.hasUnsavedChanges()) return true;
    const tpl = this.leaveConfirmTemplate();
    if (!tpl || this.leaveDialog || this.destroyRef.destroyed) return false;
    this.leaveDialog = this.modal.open<boolean>(tpl, { autoFocus: '[data-testid="composer-leave-stay"] button' });
    const result = await firstValueFrom(this.leaveDialog.closed, { defaultValue: undefined });
    this.leaveDialog = undefined;
    return result === true;
  }

  protected resolveLeave(confirm: boolean): void {
    this.leaveDialog?.close(confirm);
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges() || this.busy()) {
      event.preventDefault();
    }
  }

  protected retryLoad(): void {
    const id = this.editId();
    if (id) this.loadExisting(id);
  }

  protected requestClose(): void {
    if (this.busy()) return;
    if (this.hasUnsavedChanges()) {
      this.confirmingDiscard.set(true);
      return;
    }
    this.closed.emit();
  }

  protected confirmDiscardAndClose(): void {
    if (this.busy()) return;
    this.confirmingDiscard.set(false);
    this.closed.emit();
  }

  protected onTitleChange(val: string): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    this.title.set(val);
    if (!this.slugTouched && !this.currentId()) {
      const auto = val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      this.slug.set(auto);
    }
  }

  protected onSlugChange(val: string): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    this.slugTouched = true;
    this.slug.set(val);
  }

  protected onExcerptChange(val: string): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    this.excerpt.set(val);
  }

  protected onContentChange(val: string): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    this.content.set(val);
  }

  protected requestApplyPattern(pattern: SiteDesignSectionPattern): void {
    if (this.busy()) return;
    if (this.content().trim() && this.hasUnsavedChanges()) {
      this.pendingPattern.set(pattern);
      return;
    }
    this.applyPatternNow(pattern);
  }

  protected confirmReplacePattern(): void {
    if (this.busy()) return;
    const pattern = this.pendingPattern();
    this.pendingPattern.set(null);
    if (pattern) this.applyPatternNow(pattern);
  }

  protected insertAsset(url: string, alt: string): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    const safeAlt = alt.replace(/"/g, '&quot;');
    const block = `<!-- wp:image -->\n<figure class="wp-block-image"><img src="${url}" alt="${safeAlt}"/></figure>\n<!-- /wp:image -->`;
    const existing = this.content().trim();
    this.content.set(existing ? `${existing}\n\n${block}` : block);
    this.showAssetsDrawer.set(false);
  }

  protected toggleCategory(catId: number): void {
    if (this.busy()) return;
    this.invalidateConfirmation();
    this.selectedCategories.update((ids) => (ids.includes(catId) ? ids.filter((id) => id !== catId) : [...ids, catId]));
  }

  protected toggleBotTarget(field: 'title' | 'excerpt' | 'content'): void {
    this.botTabHintDismissed.set(false);
    const activeVisible = this.activeBotTargets();
    if (activeVisible.includes(field) && activeVisible.length <= 1) return;
    this.botTargetFields.update((curr) => (curr.includes(field) ? curr.filter((f) => f !== field) : [...curr, field]));
  }

  protected runScopedAnalysis(): void {
    if (!this.canWrite() || this.findingRecs() || this.activeBotTargets().length === 0) return;
    const scopeLabel = this.botScopeSummary();
    this.botOpen.set(true);
    this.botMessages.update((msgs) => [...msgs, { id: 'u-' + Date.now(), role: 'user', text: `Analyze ${scopeLabel} for SEO & AEO` }]);
    this.findRecommendations(scopeLabel);
  }

  protected onBotKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && this.showBotTabHint()) {
      event.preventDefault();
      this.botTabHintDismissed.set(true);
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && this.showBotTabHint()) {
      event.preventDefault();
      this.botPrompt.set(this.botTabSuggestion());
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendBotMessage();
    }
  }

  protected sendBotMessage(): void {
    const text = this.botPrompt().trim();
    if (!text || !this.canWrite() || this.findingRecs()) return;
    this.botOpen.set(true);
    this.botPrompt.set('');
    const scopeLabel = this.botScopeSummary();
    this.botMessages.update((msgs) => [...msgs, { id: 'u-' + Date.now(), role: 'user', text: `${text} (${scopeLabel})` }]);
    this.findRecommendations(scopeLabel);
  }

  protected findRecommendations(explicitScopeLabel?: string): void {
    if (!this.canWrite() || this.findingRecs()) return;
    const targetsList = this.activeBotTargets();
    const activeTargets = new Set<string>(targetsList);
    if (activeTargets.has('title')) activeTargets.add('slug');
    const scopeLabel = explicitScopeLabel ?? this.botScopeSummary();
    const requestVersion = this.editVersion();
    this.botOpen.set(true);
    this.findingRecs.set(true);
    this.recsError.set('');
    const selectedCatNames = this.categories()
      .filter((c) => this.selectedCategories().includes(c.id))
      .map((c) => c.name);
    this.api
      .recommendItem(this.devSite(), {
        type: this.itemType(),
        title: this.title(),
        slug: this.slug(),
        excerpt: this.itemType() === 'post' ? this.excerpt() : '',
        content: this.content(),
        categories: selectedCatNames,
        siteName: this.publicSite()?.name || this.devSite().name,
        siteUrl: this.publicSite()?.address || this.devSite().address,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          const scopedRecs = result.recommendations.filter((rec) => activeTargets.has(rec.field));
          const scopedResult: SiteItemRecommendationsResult = {
            ...result,
            recommendations: scopedRecs,
            summary:
              scopedRecs.length > 0
                ? `Structured SEO & AEO analysis (${scopeLabel}): ${scopedRecs.length} recommendation(s) ready to review or apply.`
                : `No additional SEO/AEO recommendations for ${scopeLabel}.`,
          };
          this.recommendations.set(scopedResult);
          this.botMessages.update((msgs) => [
            ...msgs,
            {
              id: 'a-' + Date.now(),
              role: 'assistant',
              text: scopedResult.summary,
              scopeLabel,
              editVersion: requestVersion,
              appliedIds: [],
              result: scopedResult,
            },
          ]);
          this.findingRecs.set(false);
        },
        error: (err) => {
          this.findingRecs.set(false);
          this.recsError.set(this.api.mos.failure(err, 'Website Bot couldn’t analyze this content right now.').message);
        },
      });
  }

  protected isTurnStale(turnVersion?: number): boolean {
    return turnVersion !== undefined && turnVersion !== this.editVersion();
  }

  protected applyRecommendationForTurn(turnId: string, rec: SiteItemRecommendation): void {
    if (this.busy()) return;
    const turn = this.botMessages().find((m) => m.id === turnId);
    if (!turn || this.isTurnStale(turn.editVersion)) return;
    this.applyRecommendationRaw(rec);
    const nextVersion = this.editVersion();
    this.botMessages.update((msgs) =>
      msgs.map((m) =>
        m.id === turnId ? { ...m, editVersion: nextVersion, appliedIds: m.appliedIds?.includes(rec.id) ? m.appliedIds : [...(m.appliedIds ?? []), rec.id] } : m
      )
    );
  }

  protected applyAllForTurn(turnId: string): void {
    if (this.busy()) return;
    const turn = this.botMessages().find((m) => m.id === turnId);
    const recs = turn?.result?.recommendations ?? [];
    if (!turn || !recs.length || this.isTurnStale(turn.editVersion)) return;
    for (const rec of recs) {
      this.applyRecommendationRaw(rec);
    }
    const nextVersion = this.editVersion();
    const allIds = recs.map((r) => r.id);
    this.botMessages.update((msgs) => msgs.map((m) => (m.id === turnId ? { ...m, editVersion: nextVersion, appliedIds: allIds } : m)));
  }

  protected saveDraft(): void {
    // Safeguard: never allow Save Draft on an already-published item (would silently unpublish).
    if (!this.canWrite() || this.isPublished()) return;
    this.submit('draft', false);
  }

  protected requestPublish(): void {
    if (!this.canWrite()) return;
    if (!this.title().trim()) {
      this.error.set(`Enter a ${this.itemType()} title before publishing.`);
      return;
    }
    this.error.set('');
    this.confirmingPublish.set(true);
  }

  protected confirmPublish(): void {
    if (!this.canWrite()) return;
    this.confirmingPublish.set(false);
    this.submit('publish', true);
  }

  protected runLiveVerification(url: string, expectedTitle: string, expectedDescription?: string): void {
    this.verifyingLive.set(true);
    this.api
      .verifyLive(this.devSite(), { url, expectedTitle, expectedDescription })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (v) => {
          this.liveVerification.set(v);
          this.verifyingLive.set(false);
        },
        error: () => {
          this.verifyingLive.set(false);
        },
      });
  }

  private applyRecommendationRaw(rec: SiteItemRecommendation): void {
    this.invalidateConfirmation();
    if (rec.field === 'title') this.title.set(rec.suggestedValue);
    else if (rec.field === 'slug') {
      this.slugTouched = true;
      this.slug.set(rec.suggestedValue);
    } else if (rec.field === 'excerpt') this.excerpt.set(rec.suggestedValue);
    else if (rec.field === 'content') this.content.set(rec.suggestedValue);
    this.appliedRecIds.update((ids) => (ids.includes(rec.id) ? ids : [...ids, rec.id]));
  }

  private applyPatternNow(pattern: SiteDesignSectionPattern): void {
    this.invalidateConfirmation();
    this.content.set(pattern.htmlTemplate);
  }

  private invalidateConfirmation(): void {
    this.editVersion.update((v) => v + 1);
    this.createRequestId = '';
    if (this.confirmingPublish()) this.confirmingPublish.set(false);
  }

  private currentSnapshot(): ComposerSnapshot {
    return {
      title: this.title(),
      slug: this.slug(),
      excerpt: this.excerpt(),
      content: this.content(),
      categories: [...this.selectedCategories()].sort((a, b) => a - b).join(','),
    };
  }

  private captureBaseline(): void {
    this.baseline.set(this.currentSnapshot());
  }

  private loadExisting(id: number): void {
    this.loadState.set('loading');
    this.currentId.set(null);
    this.loadedVersion.set(undefined);
    this.error.set('');
    this.api
      .editableItem(this.devSite(), this.itemType(), id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => {
          this.currentId.set(item.id);
          this.loadedVersion.set(item.version);
          this.title.set(item.title);
          this.slug.set(item.slug);
          this.excerpt.set(item.excerpt);
          this.content.set(item.content);
          this.selectedCategories.set(item.categories);
          this.currentStatus.set(item.status);
          this.slugTouched = true;
          this.loadState.set('ready');
          this.captureBaseline();
        },
        error: (err) => {
          // Safeguard: keep currentId null and writes blocked until load succeeds.
          this.currentId.set(null);
          this.loadedVersion.set(undefined);
          this.loadState.set('error');
          this.error.set(this.api.mos.failure(err, `Couldn’t load this ${this.itemType()}. Retry or close.`).message);
        },
      });
  }

  private submit(status: 'draft' | 'publish', confirm: boolean): void {
    if (!this.canWrite()) return;
    if (this.isPublished() && status === 'draft') {
      this.error.set('Published items cannot be silently reverted to draft. Use Update Published instead.');
      return;
    }
    const title = this.title().trim();
    if (!title) {
      this.error.set(`Enter a ${this.itemType()} title.`);
      return;
    }
    const rawContent = this.content().trim();
    const formattedContent = rawContent.startsWith('<')
      ? rawContent
      : rawContent
          .split(/\n{2,}/)
          .filter(Boolean)
          .map((p) => `<!-- wp:paragraph -->\n<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>\n<!-- /wp:paragraph -->`)
          .join('\n\n');

    const submittedSnapshot = this.currentSnapshot();
    this.busy.set(true);
    this.confirmingDiscard.set(false);
    this.error.set('');
    this.liveVerification.set(null);
    const existingId = this.currentId();
    if (!existingId && !this.createRequestId) {
      this.createRequestId = crypto.randomUUID();
    }
    const request$ = existingId
      ? this.api.updateItem(this.devSite(), {
          type: this.itemType(),
          id: existingId,
          title,
          content: formattedContent,
          slug: this.slug().trim() || undefined,
          excerpt: this.itemType() === 'post' ? this.excerpt().trim() : undefined,
          status,
          categories: this.itemType() === 'post' ? this.selectedCategories() : undefined,
          expectedVersion: this.loadedVersion(),
          confirm,
        })
      : this.api.createItem(this.devSite(), {
          requestId: this.createRequestId,
          type: this.itemType(),
          title,
          content: formattedContent,
          slug: this.slug().trim() || undefined,
          excerpt: this.itemType() === 'post' ? this.excerpt().trim() : undefined,
          status,
          categories: this.itemType() === 'post' ? this.selectedCategories() : undefined,
          confirm,
        });

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (item) => {
        this.busy.set(false);
        this.createRequestId = '';
        this.currentId.set(item.id);
        this.currentStatus.set(item.status);
        this.loadedVersion.set(item.version);
        this.slug.set(item.slug);
        this.receipt.set(item);
        // Record the exact submitted snapshot as baseline (never an unpersisted edit made while saving).
        this.baseline.set({ ...submittedSnapshot, slug: item.slug });
        this.saved.emit(item);
        if (item.status === 'publish' && item.link) {
          this.runLiveVerification(item.link, item.title, this.excerpt());
        }
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(this.api.mos.failure(err, `Couldn’t save this ${this.itemType()} to WordPress.`).message);
      },
    });
  }
}
