// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal, Signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MARKETING_OS_LF_LOGOS, MARKETING_OS_BRAND_STATUS, MARKETING_OS_BRAND_TABS, MARKETING_OS_SECTION_DESCRIPTIONS } from '@lfx-one/shared/constants';
import {
  MarketingOsBrandAccessRequest,
  MarketingOsBrandBookChanges,
  MarketingOsBrandBookDraft,
  MarketingOsBrandBookPrivateDraft,
  MarketingOsBrandBookRevision,
  MarketingOsBrandBookSaveDraftRequest,
  MarketingOsBrandBookState,
  MarketingOsBrandEditorSeed,
  MarketingOsBrandFieldChange,
  MarketingOsBrandVersionOption,
  MarketingOsStatusTone,
} from '@lfx-one/shared/interfaces';
import {
  formatRelativeTime,
  marketingOsBookChanges,
  marketingOsKeepApproved,
  isMarketingOsRevisionReviewable,
  marketingOsDraftFromBook,
  marketingOsFieldChanges,
  marketingOsUnchangedFields,
  marketingOsReadableLogos,
  marketingOsVersions,
  marketingOsHasBrandBook,
} from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { catchError, concatMap, EMPTY, finalize, firstValueFrom, from, interval, map, Observable, switchMap, takeUntil } from 'rxjs';

import { UiAvatarComponent } from '../../../../shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { MARKETING_OS_EDITOR_SECTIONS } from '@lfx-one/shared/constants/marketing-os-brand-editor.constants';
import { MarketingOsBrandBookViewComponent } from '../marketing-os-brand-book-view/marketing-os-brand-book-view.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '../../../../shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '../../../../shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '../../../../shared/uikit/menu/menu.component';
import { UiModalComponent } from '../../../../shared/uikit/modal/modal.component';
import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';
import { MarketingOsBrandBookEditorComponent } from '../marketing-os-brand-book-editor/marketing-os-brand-book-editor.component';
import { MarketingOsBrandBookPrintComponent } from '../marketing-os-brand-book-print/marketing-os-brand-book-print.component';
import { MarketingOsBrandBookWebsiteComponent } from '../marketing-os-brand-book-website/marketing-os-brand-book-website.component';
import { approvedMaterials } from '../marketing-os-brand-studio/materials';
import { MarketingOsBrandStudioComponent } from '../marketing-os-brand-studio/marketing-os-brand-studio.component';
import { MarketingOsWordingComponent } from '../marketing-os-wording/marketing-os-wording.component';

/**
 * The Brand Book page. Everyone reads the approved book and saves it as PDF or HTML; managers draft, review and
 * restore versions. Every change names the version it was made against, so the service refuses one made on old text.
 */
@Component({
  selector: 'lfx-marketing-os-brand-book',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  imports: [
    NgTemplateOutlet,
    MarketingOsBrandBookEditorComponent,
    MarketingOsBrandBookPrintComponent,
    MarketingOsBrandBookWebsiteComponent,
    MarketingOsBrandStudioComponent,
    MarketingOsWordingComponent,
    UiAvatarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    MarketingOsBrandBookViewComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiModalComponent,
    UiNoteComponent,
    UiSpinnerComponent,
    UiTextareaComponent,
  ],
  templateUrl: './marketing-os-brand-book.component.html',
})
export class MarketingOsBrandBookComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly chat = inject(MarketingOsChatService);
  private readonly modal = inject(UiModalService);
  private readonly drawers = inject(UiDrawerService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly studio = viewChild(MarketingOsBrandStudioComponent);
  protected readonly readerPreview = signal(false);
  protected readonly section = signal('all');
  protected readonly reviewing = signal(false);
  protected readonly rejecting = signal(false);
  protected readonly restoring = signal(false);
  protected readonly choices = signal<ReadonlySet<string>>(new Set());
  protected readonly request = signal<MarketingOsBrandAccessRequest | null>(null);
  protected readonly sectionTitle = computed(() => MARKETING_OS_EDITOR_SECTIONS.find((row) => row.key === this.section())?.label ?? 'Edit your draft');
  protected readonly sectionHelp = computed(() => {
    if (this.reviewing()) return 'Save a private draft, then request review when you’re ready.';
    return [MARKETING_OS_SECTION_DESCRIPTIONS[this.section()], 'Save privately before requesting review.'].filter(Boolean).join(' ');
  });
  protected readonly tabLabel = computed(() => MARKETING_OS_BRAND_TABS.find((t) => t.value === this.studio()?.tab())?.label ?? 'Overview');
  protected readonly pending = computed(() => {
    const state = this.book();
    return state?.canManage ? state.revisions.filter((rev) => isMarketingOsRevisionReviewable(rev, state.current)) : [];
  });
  protected readonly currentDraft = computed(() => marketingOsDraftFromBook(this.book()?.current ?? null));
  protected readonly canDecide = computed(() => this.pending().some((item) => item.id === this.chosenId()));
  protected readonly approvedRevision = computed(() => this.book()?.revisions.find((item) => item.id === this.book()?.current?.id));
  protected readonly publishedLogo = computed(() => {
    const images = this.logos();
    return this.book()
      ?.current?.guidance.kit?.logos?.map((item) => images[item.url])
      .find(Boolean);
  });
  protected readonly draftKept = signal(false);
  protected readonly active = computed(() => (this.book()?.current ? this.currentDraft() : this.shown()));
  protected readonly mineVisible = computed(() => this.canManage() && !this.readerPreview() && !!this.book()?.privateDraft);
  protected readonly requests = computed(() => this.book()?.accessRequests ?? []);
  private readonly editorSheet = viewChild.required<TemplateRef<unknown>>('editorSheet');
  private readonly historySheet = viewChild.required<TemplateRef<unknown>>('historySheet');
  private readonly decisionSheet = viewChild.required<TemplateRef<unknown>>('compareVersion');
  private readonly accessSheet = viewChild.required<TemplateRef<unknown>>('accessSheet');
  private openedReview = false;
  protected readonly book = signal<MarketingOsBrandBookState | null>(null);
  protected readonly loadProblem = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  /** The action being sent. One at a time. */
  protected readonly busy = signal<string | null>(null);

  protected readonly seed = signal<MarketingOsBrandEditorSeed | null>(null);
  protected readonly unsaved = signal(false);
  protected readonly chosenId = signal<string | null>(null);
  protected readonly note = signal('');
  private readonly fetchedLogos = signal<Record<string, string>>({});
  private readonly bundledLogos = computed(() => {
    if (!this.book()?.current || this.marketingOs.session()?.foundation?.id !== 'tlf') return {};
    const allowed = approvedMaterials(this.currentDraft(), new Date().toISOString().slice(0, 10)).logos;
    const images: Record<string, string> = {};
    for (const { url } of allowed) {
      const local = MARKETING_OS_LF_LOGOS.get(url);
      if (local) images[url] = local;
    }
    return images;
  });
  protected readonly logos = computed<Record<string, string>>(() => ({ ...this.fetchedLogos(), ...this.bundledLogos() }));
  protected readonly canManage: Signal<boolean> = computed(() => this.book()?.canManage === true);
  protected readonly versions: Signal<MarketingOsBrandVersionOption[]> = this.initVersions();
  protected readonly version: Signal<MarketingOsBrandVersionOption | null> = computed(
    () => this.versions().find((item) => item.id === this.chosenId()) ?? this.versions()[0] ?? null
  );
  protected readonly revision: Signal<MarketingOsBrandBookRevision | null> = computed(
    () => this.book()?.revisions.find((item) => item.id === this.version()?.id) ?? null
  );
  protected readonly shown: Signal<MarketingOsBrandBookDraft | null> = this.initShown();
  protected readonly changes: Signal<MarketingOsBrandBookChanges | null> = this.initChanges();
  /** The draft was started from a book that has been replaced since, so it can no longer be sent for review. */
  protected readonly draftOutdated: Signal<boolean> = computed(() => {
    const book = this.book();
    return !!book?.privateDraft && book.privateDraft.baseId !== (book.current?.id ?? null);
  });
  protected readonly foundationName: Signal<string> = computed(
    () => this.book()?.foundationName || this.marketingOs.session()?.foundation.name || 'Brand Book'
  );
  /** Names the PDF and HTML file. */
  protected readonly heading: Signal<string> = computed(() => {
    const name = this.foundationName();
    return name === 'Brand Book' ? name : `${name} Brand Book`;
  });
  protected readonly canEdit = computed(() => this.canManage() && !!(this.book()?.privateDraft || this.approvedRevision() || this.revision()));
  protected readonly canCreateFromWebsite: Signal<boolean> = computed(() => this.canManage() && this.book()?.canGenerateFromWebsite === true);

  protected readonly newFromSource = signal(false);
  /** The approved version in a few words, for the comparison. */
  protected readonly activeName: Signal<string> = computed(() => {
    const current = this.book()?.current;
    if (!current) return 'Nothing yet';
    return current.version ? `Active v${current.version}` : 'Active book';
  });
  protected readonly draftBasis: Signal<string> = computed(() => {
    const current = this.book()?.current;
    if (this.draftOutdated()) return 'Based on an earlier version';
    if (!current) return 'Not based on another version';
    return current.version ? `Based on Version ${current.version}` : 'Based on the approved version';
  });
  protected readonly draftChanges: Signal<MarketingOsBrandFieldChange[]> = computed(() => this.changesTo(this.book()?.privateDraft?.draft ?? null));
  protected readonly otherChanges = computed(() =>
    this.draftChanges()
      .slice(1)
      .map((change) => change.label)
      .join(', ')
  );
  // The book can stay open between saves. Refresh ages independently of unrelated editor changes.
  private readonly ageTick = toSignal(this.isBrowser ? interval(30_000) : EMPTY);
  protected readonly savedAgo = computed(() => {
    const saved = this.book()?.privateDraft?.updatedAt;
    return saved && this.ageOf(saved);
  });
  protected readonly approvedAgo = computed(() => {
    const approved = this.book()?.current?.approvedAt;
    return approved && this.ageOf(approved);
  });
  private readonly revisionNumbers = computed(() => {
    const state = this.book();
    const revisions = state?.revisions ?? [];
    const approved = revisions.filter((row) => row.approvedAt).sort((a, b) => b.approvedAt!.localeCompare(a.approvedAt!));
    const current = state?.current?.version ?? approved.length;
    const numbers = new Map(approved.map((row, index) => [row.id, current - index]));
    const pending = this.pending();
    if (pending.length === 1) numbers.set(pending[0].id, current + 1);
    return numbers;
  });
  protected readonly revisionLabels = computed(() => {
    const numbers = this.revisionNumbers();
    const revisions = this.book()?.revisions ?? [];
    return Object.fromEntries(
      revisions.map((row) => {
        const age = this.ageOf(row.createdAt);
        const number = numbers.get(row.id) ?? 0;
        return [row.id, { age, name: number > 0 ? 'Version ' + number : 'Draft · ' + age, status: this.revisionStatus(row) }] as const;
      })
    );
  });
  protected readonly decisionHeading = computed(() => {
    const item = this.revision();
    if (!item) return 'Brand Book';
    if (this.restoring()) return 'Restore ' + this.revisionLabels()[item.id].name.toLowerCase() + '?';
    if (item.approvedAt) return 'Brand Book approved';
    return 'Brand book draft';
  });
  protected readonly decisionHelp = computed(() => {
    if (this.restoring()) return 'This creates a private draft. The current book stays active until you request review and an editor approves it.';
    if (this.canDecide()) return 'Approving makes this the Brand Book every agent writes and designs with. Rejecting leaves the current book as it is.';
    return this.revision()?.declinedAt ? 'Rejected. The approved book stayed active.' : '';
  });
  // Keep the comparison that was opened, including its original baseline after a decision.
  protected readonly comparison = signal<{
    base: MarketingOsBrandBookDraft | null;
    name: string;
    fields: MarketingOsBrandFieldChange[];
    unchanged: { label: string; value: string }[];
    removed: string[];
  } | null>(null);
  private readonly sheets = new Set<DialogRef>();
  /** Compared by its text, so reading the same book again does not read its logos again. */
  private readonly logoKey: Signal<string> = this.initLogoKey();
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly printer = viewChild(MarketingOsBrandBookPrintComponent);
  private dialog: DialogRef<boolean> | null = null;
  private drawer: DialogRef | null = null;
  /** The session this page was drawn for. A new one draws the page again. */
  private readonly drawnFor = this.marketingOs.generation();
  /** Kept while the same text is saved again, so a retry after a lost answer does not make a second save. */
  private saveAttempt: { text: string; requestId: string } | null = null;

  public constructor() {
    void this.load();
    this.readLogos();
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.removeOverlays());
    this.destroyRef.onDestroy(() => this.removeOverlays());
  }

  /** Asked by the router before another page opens. */
  public canLeave(): boolean | Promise<boolean> {
    // A changed access draws the page again, and the text is no longer this person's to keep.
    if (this.marketingOs.status() !== 'ready') return true;
    if (this.busy() === 'save') return false;
    if (!this.unsaved()) return true;
    return this.ask(this.leaveDialog());
  }

  /** Reload and tab close bypass the router. Only the browser can ask before leaving. */
  protected beforeUnload(event: Event): void {
    if (!this.isBrowser || this.marketingOs.status() !== 'ready' || this.drawnFor !== this.marketingOs.generation()) return;
    if (this.unsaved() || this.busy() === 'save') event.preventDefault();
  }

  protected async load(): Promise<void> {
    // The router draws this page a moment before the shell can put its own message there.
    if (this.destroyRef.destroyed || !marketingOsHasBrandBook(this.marketingOs.session())) return;
    const generation = this.marketingOs.generation();
    this.loadProblem.set(null);
    try {
      const book = await firstValueFrom(this.marketingOs.getBrandBook().pipe(takeUntilDestroyed(this.destroyRef)));
      // Navigation can destroy this page between the response and this continuation.
      if (this.destroyRef.destroyed || generation !== this.marketingOs.generation()) return;
      this.book.set(book);
      const id = this.route.snapshot?.queryParamMap?.get('review');
      if (!this.openedReview && id && book.canManage && book.revisions.some((item) => item.id === id)) {
        this.openedReview = true;
        this.choose(id);
      }
    } catch (error) {
      if (this.destroyRef.destroyed || generation !== this.marketingOs.generation()) return;
      const { message } = this.marketingOs.failure(error, 'The Brand Book couldn’t be loaded.');
      // With a book already on screen, the message goes above it.
      if (this.book()) this.problem.update((problem) => problem ?? message);
      else this.loadProblem.set(message);
    }
  }

  protected choose(id: string | null, restore = false): void {
    if (this.busy() || this.readerPreview() || !this.canManage()) return;
    const revision = this.book()?.revisions.find((r) => r.id === id);
    this.chosenId.set(id);
    if (!revision) return;
    this.comparison.set({
      base: this.book()?.current ? this.currentDraft() : null,
      name: this.activeName(),
      fields: this.changesTo(revision.draft),
      unchanged: this.book()?.current ? marketingOsUnchangedFields(this.currentDraft(), revision.draft) : [],
      removed: this.changes()?.removed ?? [],
    });
    this.restoring.set(restore && !!revision.approvedAt && revision.id !== this.book()?.current?.id);
    this.rejecting.set(false);
    this.note.set('');
    this.openSheet(this.decisionSheet(), 574);
  }

  protected overview(): void {
    this.studio()?.tab.set('overview');
  }

  protected back(): void {
    void this.router.navigate(['../../chat'], { relativeTo: this.route, queryParamsHandling: 'merge', queryParams: { review: null } });
  }

  protected versionName(version: MarketingOsBrandVersionOption): string {
    const number = this.book()?.current?.version;
    return version.status === 'approved' && number ? `Version ${number}` : version.label;
  }

  protected statusOf(version: MarketingOsBrandVersionOption): MarketingOsStatusTone {
    return MARKETING_OS_BRAND_STATUS[version.status];
  }

  protected askBrandManager(): void {
    this.drawer?.close();
    this.chat.chooseBrandManager();
    void this.router.navigate(['../../chat'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected keepDraft(): void {
    this.draftKept.set(true);
  }

  protected openCompare(template: TemplateRef<unknown>): void {
    if (!this.mineVisible()) return;
    this.choices.set(new Set());
    this.openSheet(template, 560);
  }

  protected toggleChoice(label: string): void {
    this.choices.update((set) => {
      const next = new Set(set);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  protected closeSheet(): void {
    this.drawer?.close();
  }

  protected openAccess(item: MarketingOsBrandAccessRequest | null = null): void {
    if (this.readerPreview()) return;
    this.request.set(item);
    this.note.set('');
    this.openSheet(this.accessSheet(), 448);
  }

  protected async sendAccess(status: 'acknowledged' | 'declined' = 'acknowledged'): Promise<void> {
    const note = this.note().trim();
    if (!note || this.busy()) return;
    const request = this.request();
    const call = request ? this.marketingOs.respondToBrandAccess(request.id, status, note) : this.marketingOs.requestBrandAccess('summary', note);
    await this.run('access', 'The request couldn’t be saved.', call, ({ request: response }) => {
      this.book.update((state) => state && { ...state, accessRequests: [response, ...(state.accessRequests ?? []).filter((row) => row.id !== response.id)] });
      this.drawer?.close();
    });
  }

  protected print(): void {
    void this.printer()?.print();
  }

  protected download(format: 'html' | 'pdf'): void {
    const id = this.book()?.current?.id;
    if (!id || this.busy() || !this.isBrowser) return;
    void this.run('brief', 'The download failed. Refresh the book and try again.', this.marketingOs.downloadBrandBook(id, format), (file) => {
      if (this.book()?.current?.id !== id) return;
      const url = URL.createObjectURL(file);
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `${this.heading()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }

  // ── Drafting ────────────────────────────────────────────────────────────────

  protected startFromSource(): void {
    if (!this.busy()) this.openSheet(this.historySheet(), 448);
  }

  protected edit(section = 'all', copy = false): void {
    const state = this.book();
    if (!state || !state.canManage || this.readerPreview() || this.busy() || (copy && state.privateDraft)) return;
    const from = copy ? this.revision() : (state.privateDraft ?? this.approvedRevision() ?? this.revision());
    if (!from) return;
    this.openEditor({ origin: this.originOf(from), source: from.source, draft: from.draft }, copy, section);
  }

  protected openEditor(seed: MarketingOsBrandEditorSeed, newFromSource: boolean, section = 'all'): void {
    if (!this.canManage() || this.readerPreview()) return;
    this.saveAttempt = null;
    this.section.set(section);
    this.reviewing.set(false);
    this.seed.set(seed);
    this.newFromSource.set(newFromSource);
    this.unsaved.set(newFromSource);
    this.openSheet(this.editorSheet(), section === 'all' ? 640 : 576, true);
  }

  protected async cancelEditing(): Promise<void> {
    if (await this.canLeave()) this.drawer?.close();
  }

  protected save(draft: MarketingOsBrandBookDraft): void {
    const seed = this.seed();
    if (seed) this.persist(draft, seed, 'edit');
  }

  protected saveChoices(): void {
    const mine = this.book()?.privateDraft;
    if (!mine || (!this.choices().size && !this.draftOutdated())) return;
    const draft = marketingOsKeepApproved(this.currentDraft(), mine.draft, this.choices());
    this.persist(draft, { draft, source: mine.source, origin: this.originOf(mine) }, 'compare');
  }

  protected saveRules(value: { rules: string[]; lookupRules: string[]; vocabulary?: { avoid: string; use: string }[] }): void {
    const from = this.book()?.privateDraft ?? this.approvedRevision();
    if (!from || this.draftOutdated() || this.readerPreview()) return;
    const kit = { ...from.draft.kit };
    if (value.vocabulary) kit.vocabulary = value.vocabulary;
    if (value.rules.length) kit.rules = value.rules;
    else delete kit.rules;
    if (value.lookupRules.length) kit.lookupRules = value.lookupRules;
    else delete kit.lookupRules;
    const draft = { ...from.draft, kit: Object.keys(kit).length ? kit : undefined };
    this.persist(draft, { draft, source: from.source, origin: this.originOf(from) }, 'rules');
  }

  protected async submitDraft(): Promise<void> {
    const mine = this.book()?.privateDraft;
    if (!mine || this.busy() || this.pending().length || this.draftOutdated() || this.choices().size) return;
    const request = { draftId: mine.id, revision: mine.revision, expectedCurrentId: mine.baseId, confirm: true } as const;
    await this.change('submit', 'The draft couldn’t be sent for review.', this.marketingOs.submitDraft(request).pipe(map(() => null)));
    if (!this.problem()) this.drawer?.close();
  }

  protected async discardDraft(dialog: TemplateRef<unknown>): Promise<void> {
    const mine = this.book()?.privateDraft;
    if (!mine || !(await this.ask(dialog))) return;
    const request = { draftId: mine.id, revision: mine.revision, confirm: true } as const;
    await this.change('discard', 'The draft couldn’t be discarded.', this.marketingOs.discardDraft(request).pipe(map(() => null)));
    if (!this.problem()) this.drawer?.close();
  }

  // ── Review ──────────────────────────────────────────────────────────────────

  protected async approve(): Promise<void> {
    const target = this.target();
    if (!target || !this.canDecide() || this.busy()) return;
    await this.change(
      'approve',
      'The version couldn’t be approved.',
      this.marketingOs
        .approveRevision({
          ...target,
          confirm: true,
          reviewedRevisionId: target.revisionId,
        })
        .pipe(map(() => target.revisionId))
    );
  }

  protected async decline(): Promise<void> {
    const target = this.target();
    if (!target || !this.canDecide() || !this.rejecting() || this.busy()) return;
    await this.change(
      'decline',
      'The version couldn’t be rejected.',
      this.marketingOs
        .declineRevision({
          ...target,
          note: this.note().trim() || null,
          confirm: true,
        })
        .pipe(map(() => target.revisionId))
    );
    if (!this.problem()) this.rejecting.set(false);
  }

  protected restore(): void {
    const target = this.target();
    if (!target || !this.restoring() || this.book()?.privateDraft || this.busy()) return;
    void this.run('restore', 'The version couldn’t be restored.', this.marketingOs.restorePrivateDraft(target), ({ privateDraft }) => {
      this.book.update((state) => state && { ...state, privateDraft });
      this.draftKept.set(false);
      this.drawer?.close();
    });
  }

  protected closeDialog(confirmed: boolean): void {
    this.dialog?.close(confirmed);
  }

  private ageOf(value: string): string {
    this.ageTick();
    return formatRelativeTime(new Date(value));
  }

  private revisionStatus(item: MarketingOsBrandBookRevision): string {
    if (item.id === this.book()?.current?.id) return 'Current';
    if (item.approvedAt) return 'Superseded';
    if (item.declinedAt) return 'Declined';
    return isMarketingOsRevisionReviewable(item, this.book()?.current ?? null) ? 'Awaiting review' : 'Out of date';
  }

  private openSheet(template: TemplateRef<unknown>, width: number, editing = false): void {
    this.drawer?.close();
    this.problem.set(null);
    const ref = this.drawers.open(template, { width, canClose: () => (editing ? this.canLeave() : !this.busy()) });
    this.drawer = ref;
    this.sheets.add(ref);
    ref.closed.subscribe(() => {
      this.sheets.delete(ref);
      if (this.drawer !== ref) return;
      this.drawer = null;
      this.comparison.set(null);
      if (editing) this.closeEditor();
      this.chosenId.set(null);
      this.choices.set(new Set());
      this.note.set('');
      this.problem.set(null);
    });
  }

  private persist(draft: MarketingOsBrandBookDraft, seed: MarketingOsBrandEditorSeed, action: 'edit' | 'compare' | 'rules'): void {
    const book = this.book();
    if (!book?.canManage || this.busy()) return;
    const mine = book.privateDraft;
    const previous = mine ? { draftId: mine.id, revision: mine.revision } : null;
    const expectedCurrentId = mine && action !== 'compare' ? mine.baseId : (book.current?.id ?? null);
    const text = JSON.stringify({ draft, previous, expectedCurrentId, source: seed.source, origin: seed.origin });
    if (this.saveAttempt?.text !== text) this.saveAttempt = { text, requestId: crypto.randomUUID() };
    const request: MarketingOsBrandBookSaveDraftRequest = {
      previous,
      expectedCurrentId,
      requestId: this.saveAttempt.requestId,
      origin: seed.origin,
      source: seed.source,
      draft,
    };
    void this.run('save', 'Your draft couldn’t be saved. Your text is still here.', this.marketingOs.saveDraft(request), ({ privateDraft }) => {
      this.book.update((current) => current && { ...current, privateDraft });
      this.draftKept.set(false);
      this.choices.set(new Set());
      this.saveAttempt = null;
      this.chosenId.set(null);
      this.unsaved.set(false);
      if (action === 'edit') this.drawer?.close();
    });
  }

  /**
   * These are drawn outside this component, and closing a drawer slides it out first. The private wording they hold may
   * not stay on the page that long once the access ended, so they are taken off at once.
   */
  private removeOverlays(): void {
    this.dialog?.close(false);
    for (const sheet of this.sheets) sheet.overlayRef.dispose();
    this.sheets.clear();
    this.comparison.set(null);
    this.drawer = null;
  }

  private changesTo(draft: MarketingOsBrandBookDraft | null): MarketingOsBrandFieldChange[] {
    return draft ? marketingOsFieldChanges(marketingOsDraftFromBook(this.book()?.current ?? null), draft) : [];
  }

  private target(): { revisionId: string; expectedCurrentId: string | null } | null {
    const revision = this.revision();
    return revision && { revisionId: revision.id, expectedCurrentId: this.book()?.current?.id ?? null };
  }

  private originOf(from: MarketingOsBrandBookPrivateDraft | MarketingOsBrandBookRevision): 'manual' | 'source' {
    return 'origin' in from && from.origin === 'source' ? 'source' : 'manual';
  }

  private closeEditor(): void {
    this.seed.set(null);
    this.unsaved.set(false);
    this.saveAttempt = null;
  }

  private async ask(dialog: TemplateRef<unknown>): Promise<boolean> {
    this.dialog = this.modal.open<boolean>(dialog);
    const answer = await firstValueFrom(this.dialog.closed, { defaultValue: undefined });
    this.dialog = null;
    return answer === true;
  }

  /** Sends a change that moves versions, then reads the book again. It is read after a failure too: the answer may be what was lost. */
  private async change(name: string, fallback: string, request: Observable<string | null>): Promise<void> {
    await this.run(name, fallback, request, (chosenId) => this.chosenId.set(chosenId), true);
  }

  private async run<T>(name: string, fallback: string, request: Observable<T>, done: (value: T) => void, refresh = false): Promise<void> {
    if (this.busy()) return;
    const generation = this.marketingOs.generation();
    this.busy.set(name);
    this.problem.set(null);
    try {
      const value = await firstValueFrom(request);
      if (generation === this.marketingOs.generation()) done(value);
    } catch (error) {
      if (generation === this.marketingOs.generation()) this.problem.set(this.marketingOs.failure(error, fallback).message);
    } finally {
      if (refresh && generation === this.marketingOs.generation()) await this.load();
      this.busy.set(null);
    }
  }

  /**
   * One at a time, because the service reads one file at a time. A logo that can't be read stays a link. The whole queue
   * ends with its session: ending only the request that runs would start the next one, for the wrong session.
   */
  private readLogos(): void {
    if (!this.isBrowser) return;
    // Keep completed images until the selection changes or the session ends.
    const clear = () => {
      Object.values(this.fetchedLogos()).forEach((address) => URL.revokeObjectURL(address));
      this.fetchedLogos.set({});
    };
    toObservable(this.logoKey)
      .pipe(
        switchMap((key) => {
          clear();
          if (!key) return EMPTY;
          const { approvedId, urls } = JSON.parse(key) as { approvedId: string; urls: string[] };
          return from(urls).pipe(
            concatMap((url) => {
              if (this.drawnFor !== this.marketingOs.generation()) return EMPTY;
              return this.marketingOs.getLogo({ approvedId, url }).pipe(
                map((image) => ({ url, image })),
                catchError(() => EMPTY)
              );
            })
          );
        }),
        takeUntil(this.marketingOs.ended$),
        takeUntilDestroyed(),
        finalize(clear)
      )
      .subscribe(({ url, image }) => this.fetchedLogos.update((images) => ({ ...images, [url]: URL.createObjectURL(image) })));
  }

  private initLogoKey(): Signal<string> {
    return computed(() => {
      const book = this.book();
      if (!book?.current) return '';
      const local: Record<string, string> = this.bundledLogos();
      const urls = [...new Set(marketingOsReadableLogos(book))].filter((url) => !local[url]);
      return urls.length ? JSON.stringify({ approvedId: book.current.id, urls }) : '';
    });
  }

  private initVersions(): Signal<MarketingOsBrandVersionOption[]> {
    return computed(() => {
      const book = this.book();
      return book ? marketingOsVersions(book) : [];
    });
  }

  private initShown(): Signal<MarketingOsBrandBookDraft | null> {
    return computed(() => {
      const book = this.book();
      const version = this.version();
      if (!book || !version) return null;
      // The approved wording is the book itself, not the revision it came from.
      if (version.status === 'approved') return marketingOsDraftFromBook(book.current);
      return version.status === 'draft' ? (book.privateDraft?.draft ?? null) : (this.revision()?.draft ?? null);
    });
  }

  private initChanges(): Signal<MarketingOsBrandBookChanges | null> {
    return computed(() => {
      const current = this.book()?.current;
      const shown = this.shown();
      if (!current || !shown || this.version()?.status === 'approved') return null;
      return marketingOsBookChanges(marketingOsDraftFromBook(current), shown);
    });
  }
}
