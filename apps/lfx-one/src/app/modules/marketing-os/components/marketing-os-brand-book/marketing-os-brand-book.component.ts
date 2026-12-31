// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal, Signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MARKETING_OS_BRAND_STATUS, MARKETING_OS_MAX_NOTE_LENGTH } from '@lfx-one/shared/constants';
import {
  MarketingOsBrandBookApproveRequest,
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
  marketingOsDraftFromBook,
  marketingOsFieldChanges,
  marketingOsReadableLogos,
  marketingOsVersions,
  marketingOsHasBrandBook,
} from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { catchError, concatMap, EMPTY, finalize, firstValueFrom, from, map, Observable, switchMap, takeUntil } from 'rxjs';

import { UiAvatarComponent } from '../../../../shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiCheckboxComponent } from '../../../../shared/uikit/checkbox/checkbox.component';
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
import { MarketingOsBrandStudioComponent } from '../marketing-os-brand-studio/marketing-os-brand-studio.component';
import { MarketingOsWordingComponent } from '../marketing-os-wording/marketing-os-wording.component';

/**
 * The Brand Book page. Everyone reads the approved book and saves it as a PDF or Markdown; managers draft, review and
 * restore versions. Every change names the version it was made against, so the service refuses one made on old text.
 */
@Component({
  selector: 'lfx-marketing-os-brand-book',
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
    UiCheckboxComponent,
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
  private readonly chat = inject(MarketingOsChatService);
  private readonly modal = inject(UiModalService);
  private readonly drawers = inject(UiDrawerService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxNoteLength = MARKETING_OS_MAX_NOTE_LENGTH;

  protected readonly book = signal<MarketingOsBrandBookState | null>(null);
  protected readonly loadProblem = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  /** The action being sent. One at a time. */
  protected readonly busy = signal<string | null>(null);
  protected readonly mode = signal<'read' | 'website' | 'edit'>('read');
  protected readonly seed = signal<MarketingOsBrandEditorSeed | null>(null);
  protected readonly unsaved = signal(false);
  protected readonly chosenId = signal<string | null>(null);
  protected readonly note = signal('');
  /** Logos of the approved book as local images, by address. Empty while another version is on screen. */
  protected readonly logos = signal<Record<string, string>>({});
  protected readonly frameworkReviewed = signal(false);
  protected readonly kitReviewed = signal(false);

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
  /** Names the PDF and the Markdown file. */
  protected readonly heading: Signal<string> = computed(() => {
    const name = this.foundationName();
    return name === 'Brand Book' ? name : `${name} Brand Book`;
  });
  /** An edit starts from the person's draft, or from the version on screen when the service still has its source. */
  protected readonly canEdit: Signal<boolean> = computed(() => this.canManage() && !!(this.book()?.privateDraft || this.revision()));
  protected readonly canCreateFromWebsite: Signal<boolean> = computed(() => this.canManage() && this.book()?.canGenerateFromWebsite === true);
  /** Earlier deployments offer only the source editor, and only before a draft exists. */
  protected readonly canStartFromSource: Signal<boolean> = computed(() => this.canManage() && !this.canCreateFromWebsite() && !this.book()?.privateDraft);
  protected readonly newFromSource = signal(false);
  protected readonly showsDraftCard: Signal<boolean> = computed(() => {
    const status = this.version()?.status;
    return status === 'draft' || (status === 'approved' && !this.draftKept());
  });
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
  protected readonly versionChanges: Signal<MarketingOsBrandFieldChange[]> = computed(() => this.changesTo(this.shown()));
  /** The service asks for these when either version has the part, because approving may also remove it. */
  protected readonly asksFramework: Signal<boolean> = computed(() => !!this.revision()?.draft.framework || !!this.book()?.current?.guidance.framework);
  protected readonly asksKit: Signal<boolean> = computed(() => !!this.revision()?.draft.kit || !!this.book()?.current?.guidance.kit);
  protected readonly canConfirmApproval: Signal<boolean> = computed(
    () => (!this.asksFramework() || this.frameworkReviewed()) && (!this.asksKit() || this.kitReviewed())
  );

  /** Compared by its text, so reading the same book again does not read its logos again. */
  private readonly logoKey: Signal<string> = this.initLogoKey();
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly printer = viewChild(MarketingOsBrandBookPrintComponent);
  private dialog: DialogRef<boolean> | null = null;
  private drawer: DialogRef | null = null;
  /** The person put the draft card away. The draft itself stays, under Edit and in the versions. */
  private readonly draftKept = signal(false);
  /** The session this page was drawn for. A new one draws the page again. */
  private readonly drawnFor = this.marketingOs.generation();
  /** Kept while the same text is saved again, so a retry after a lost answer does not make a second save. */
  private saveAttempt: { text: string; requestId: string } | null = null;

  public constructor() {
    void this.load();
    this.readLogos();
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.removeOverlays());
    inject(DestroyRef).onDestroy(() => this.removeOverlays());
  }

  /** Asked by the router before another page opens. */
  public canLeave(): boolean | Promise<boolean> {
    // A changed access draws the page again, and the text is no longer this person's to keep.
    if (this.marketingOs.status() !== 'ready') return true;
    if (this.busy() === 'save') return false;
    if (!this.unsaved()) return true;
    return this.ask(this.leaveDialog());
  }

  protected async load(): Promise<void> {
    // The router draws this page a moment before the shell can put its own message there.
    if (!marketingOsHasBrandBook(this.marketingOs.session())) return;
    const generation = this.marketingOs.generation();
    this.loadProblem.set(null);
    try {
      const book = await firstValueFrom(this.marketingOs.getBrandBook());
      if (generation === this.marketingOs.generation()) this.book.set(book);
    } catch (error) {
      if (generation !== this.marketingOs.generation()) return;
      const { message } = this.marketingOs.failure(error, 'The Brand Book couldn’t be loaded.');
      // With a book already on screen, the message goes above it.
      if (this.book()) this.problem.update((problem) => problem ?? message);
      else this.loadProblem.set(message);
    }
  }

  protected choose(id: string | null): void {
    this.chosenId.set(id);
    this.problem.set(null);
  }

  protected versionName(version: MarketingOsBrandVersionOption): string {
    const number = this.book()?.current?.version;
    return version.status === 'approved' && number ? `Version ${number}` : version.label;
  }

  protected statusOf(version: MarketingOsBrandVersionOption): MarketingOsStatusTone {
    return MARKETING_OS_BRAND_STATUS[version.status];
  }

  protected timeOf(value: string): string {
    return formatRelativeTime(new Date(value));
  }

  protected askBrandManager(): void {
    this.chat.chooseBrandManager();
    void this.router.navigate(['../../chat'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected keepDraft(): void {
    this.draftKept.set(true);
    if (this.version()?.status === 'draft') this.choose(null);
  }

  protected openCompare(template: TemplateRef<unknown>): void {
    this.drawer?.close();
    this.drawer = this.drawers.open(template, { width: 640 });
  }

  protected print(): void {
    void this.printer()?.print();
  }

  protected downloadBrief(): void {
    const id = this.book()?.current?.id;
    if (!id || !this.isBrowser) return;
    void this.run('brief', 'The file couldn’t be made.', this.marketingOs.getBrief(id), (text) => {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `${this.heading()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}.md`;
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  // ── Drafting ────────────────────────────────────────────────────────────────

  protected startFromSource(): void {
    if (this.busy() || !(this.canCreateFromWebsite() || this.canStartFromSource())) return;
    this.problem.set(null);
    this.mode.set('website');
  }

  /** Opens the person's own draft, or a new one with the wording of the version on screen. */
  protected edit(): void {
    const book = this.book();
    const from = book?.privateDraft ?? this.revision();
    if (!book || !from) return;
    this.openEditor({ origin: this.originOf(from), source: from.source, draft: from.draft }, false);
  }

  protected openEditor(seed: MarketingOsBrandEditorSeed, newFromSource: boolean): void {
    if (!this.canManage()) return;
    this.drawer?.close();
    this.problem.set(null);
    this.saveAttempt = null;
    this.seed.set(seed);
    this.newFromSource.set(newFromSource);
    this.unsaved.set(newFromSource);
    this.mode.set('edit');
  }

  protected async cancelEditing(): Promise<void> {
    if (!(await this.canLeave())) return;
    this.closeEditor();
  }

  protected save(draft: MarketingOsBrandBookDraft): void {
    const book = this.book();
    const seed = this.seed();
    if (!book || !seed) return;
    const mine = book.privateDraft;
    const text = JSON.stringify(draft);
    if (this.saveAttempt?.text !== text) this.saveAttempt = { text, requestId: crypto.randomUUID() };
    const request: MarketingOsBrandBookSaveDraftRequest = {
      previous: mine ? { draftId: mine.id, revision: mine.revision } : null,
      expectedCurrentId: mine ? mine.baseId : (book.current?.id ?? null),
      requestId: this.saveAttempt.requestId,
      origin: seed.origin,
      source: seed.source,
      draft,
    };
    void this.run('save', 'Your draft couldn’t be saved. Your text is still here.', this.marketingOs.saveDraft(request), ({ privateDraft }) => {
      this.book.update((current) => current && { ...current, privateDraft });
      this.chosenId.set(privateDraft.id);
      this.closeEditor();
    });
  }

  protected async submitDraft(): Promise<void> {
    const mine = this.book()?.privateDraft;
    if (!mine) return;
    const request = { draftId: mine.id, revision: mine.revision, expectedCurrentId: mine.baseId, confirm: true } as const;
    await this.change('submit', 'The draft couldn’t be sent for review.', this.marketingOs.submitDraft(request).pipe(map(({ revision }) => revision.id)));
    // How it went is said on the page.
    this.drawer?.close();
  }

  protected async discardDraft(dialog: TemplateRef<unknown>): Promise<void> {
    const mine = this.book()?.privateDraft;
    if (!mine || !(await this.ask(dialog))) return;
    const request = { draftId: mine.id, revision: mine.revision, confirm: true } as const;
    await this.change('discard', 'The draft couldn’t be discarded.', this.marketingOs.discardDraft(request).pipe(map(() => null)));
    this.drawer?.close();
  }

  // ── Review ──────────────────────────────────────────────────────────────────

  protected async approve(dialog: TemplateRef<unknown>): Promise<void> {
    const target = this.target();
    this.frameworkReviewed.set(false);
    this.kitReviewed.set(false);
    if (!target || !(await this.ask(dialog)) || !this.canConfirmApproval()) return;
    const request: MarketingOsBrandBookApproveRequest = {
      ...target,
      confirm: true,
      ...(this.asksFramework() && { reviewedFramework: true }),
      ...(this.asksKit() && { reviewedKit: true }),
    };
    await this.change('approve', 'The version couldn’t be approved.', this.marketingOs.approveRevision(request).pipe(map(() => null)));
  }

  protected async decline(dialog: TemplateRef<unknown>): Promise<void> {
    const target = this.target();
    this.note.set('');
    if (!target || !(await this.ask(dialog))) return;
    const note = this.note().trim();
    if (!note) return;
    const request = { ...target, note, confirm: true } as const;
    await this.change('decline', 'The version couldn’t be declined.', this.marketingOs.declineRevision(request).pipe(map(({ revision }) => revision.id)));
  }

  /** Makes a new version for review with the old wording. The approved book stays until that one is approved. */
  protected restore(): void {
    const target = this.target();
    if (!target) return;
    void this.change('restore', 'The version couldn’t be restored.', this.marketingOs.restoreRevision(target).pipe(map(({ revision }) => revision.id)));
  }

  protected closeDialog(confirmed: boolean): void {
    this.dialog?.close(confirmed);
  }

  /**
   * These are drawn outside this component, and closing a drawer slides it out first. The private wording they hold may
   * not stay on the page that long once the access ended, so they are taken off at once.
   */
  private removeOverlays(): void {
    this.dialog?.close(false);
    this.drawer?.overlayRef.dispose();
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
    this.mode.set('read');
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
    const generation = this.marketingOs.generation();
    await this.run(name, fallback, request, (chosenId) => this.chosenId.set(chosenId));
    if (generation === this.marketingOs.generation()) await this.load();
  }

  private async run<T>(name: string, fallback: string, request: Observable<T>, done: (value: T) => void): Promise<void> {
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
      Object.values(this.logos()).forEach((address) => URL.revokeObjectURL(address));
      this.logos.set({});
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
      .subscribe(({ url, image }) => this.logos.update((images) => ({ ...images, [url]: URL.createObjectURL(image) })));
  }

  private initLogoKey(): Signal<string> {
    return computed(() => {
      const book = this.book();
      if (!book?.current || this.version()?.status !== 'approved') return '';
      const urls = [...new Set(marketingOsReadableLogos(book))];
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
