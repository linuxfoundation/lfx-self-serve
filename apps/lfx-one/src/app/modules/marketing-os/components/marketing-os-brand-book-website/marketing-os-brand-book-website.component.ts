// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, linkedSignal, output, signal, Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MARKETING_OS_BRAND_SOURCE_MAX_LENGTH, MARKETING_OS_BRAND_SOURCE_TITLE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookSource, MarketingOsBrandBookState, MarketingOsBrandEditorSeed } from '@lfx-one/shared/interfaces';
import { isMarketingOsRevisionReviewable, marketingOsDraftFromBook, marketingOsSafeUrl } from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

/** Prepare an editable request. The person sends it from a new Brand Manager conversation. */
@Component({
  selector: 'lfx-marketing-os-brand-book-website',
  imports: [UiButtonComponent, UiInputComponent, UiNoteComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './marketing-os-brand-book-website.component.html',
})
export class MarketingOsBrandBookWebsiteComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly chat = inject(MarketingOsChatService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  public readonly book = input.required<MarketingOsBrandBookState>();

  public readonly started = output<MarketingOsBrandEditorSeed>();
  public readonly askRequested = output<void>();
  public readonly cancelled = output<void>();

  protected readonly maxText = MARKETING_OS_BRAND_SOURCE_MAX_LENGTH;
  protected readonly maxTitle = MARKETING_OS_BRAND_SOURCE_TITLE_MAX_LENGTH;

  protected readonly address = linkedSignal(() => this.book().current?.guidance.kit?.website ?? '');
  protected readonly notes = signal('');
  protected readonly reading = signal(false);
  protected readonly maxNotes = 6000;
  protected readonly waiting = computed(() => {
    const book = this.book();
    return book.revisions.some((item) => isMarketingOsRevisionReviewable(item, book.current));
  });
  protected readonly title = signal('');
  protected readonly text = signal('');
  /** The page the text came from. */
  protected readonly pageUrl = signal<string | undefined>(undefined);
  protected readonly notice = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly busy = signal<'website' | 'generate' | null>(null);

  protected readonly websiteAvailable: Signal<boolean> = computed(() => this.book().canManage === true && this.book().canGenerateFromWebsite === true);
  protected readonly useWebsite = linkedSignal(() => this.websiteAvailable());
  protected readonly models: Signal<string[]> = computed(() => this.book().draftModel?.models ?? []);
  protected readonly model = linkedSignal<string | null>(() => this.models()[0] ?? null);
  protected readonly modelProblem: Signal<string | null> = computed(() => this.book().draftModel?.modelError ?? this.book().modelError ?? null);
  protected readonly hasDestination: Signal<boolean> = computed(() => !!this.model() && !!this.book().draftModel?.provider?.trim());
  protected readonly ready: Signal<boolean> = computed(() => !!this.title().trim() && !!this.text().trim() && !this.busy());
  /** An outside model may only be used once its name is on screen. */
  protected readonly canGenerate: Signal<boolean> = computed(() => this.ready() && !this.modelProblem() && (!this.book().draftModel || !!this.model()));
  protected readonly websiteReady: Signal<boolean> = computed(
    () =>
      this.websiteAvailable() &&
      this.useWebsite() &&
      !this.waiting() &&
      !this.book().privateDraft &&
      !this.reading() &&
      !!(this.address().trim() || this.notes().trim()) &&
      this.notes().length <= this.maxNotes &&
      this.hasDestination() &&
      !this.modelProblem() &&
      !this.busy()
  );

  protected switchSource(): void {
    if (!this.websiteAvailable() || this.busy()) return;
    this.problem.set(null);
    this.useWebsite.update((current) => !current);
  }

  protected createFromWebsite(): void {
    const model = this.model();
    const provider = this.book().draftModel?.provider;
    if (!model || !provider || !this.websiteReady()) return;
    const address = this.address().trim();
    const notes = this.notes().trim();
    const fullAddress = /^[a-z][\w+.-]*:/i.test(address) ? address : 'https://' + address;
    const url = address ? marketingOsSafeUrl(fullAddress) : '';
    if (url === null || url.length > 2000 || /[\s?#@\\]/.test(address)) {
      this.problem.set('Enter a public https:// address without a login, query or fragment.');
      return;
    }
    let prompt = url ? 'Build the brand book from ' + url : 'Build the brand book from our existing messaging document below';
    if (notes) {
      const subject = url ? ', and use our existing messaging document below for' : ', including';
      prompt += subject + ' the messaging framework (vision, mission, positioning, tagline and pillars).\n\n--- Messaging document ---\n' + notes;
    }
    this.chat.prepareBrandBuild({ prompt, model, provider, expectedCurrentId: this.book().current?.id ?? null });
    this.askRequested.emit();
  }

  protected saveSetup(): void {
    const setup = { format: 'brand-setup-v1', website: this.address(), notes: this.notes(), locations: [] };
    const href = URL.createObjectURL(new Blob([JSON.stringify(setup)], { type: 'application/json' }));
    const anchor = this.document.createElement('a');
    anchor.download = 'brand-setup.json';
    anchor.href = href;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
  }

  /** PDF and Word extraction is scoped to the project. Text and saved setup stay on this device on import. */
  protected async loadGuide(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.reading() || !this.websiteAvailable()) return;
    this.problem.set(null);
    this.notice.set(null);
    const setup = /\.json$/i.test(file.name);
    if (file.size > 8 * 1024 * 1024) {
      this.problem.set('Choose a guide up to 8 MB.');
      return;
    }
    this.reading.set(true);
    if (/\.(pdf|docx)$/i.test(file.name)) {
      this.marketingOs
        .readBrandDocument(file)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ text, shortened }) => {
            this.reading.set(false);
            const combined = [this.notes().trimEnd(), text].filter(Boolean).join('\n');
            if (shortened || combined.length > 32000 || !text.trim()) {
              this.problem.set('Choose a shorter guide with selectable text. Your notes are unchanged.');
              return;
            }
            this.notes.set(combined);
            this.notice.set('Review the extracted text before sending it to the Brand Manager.');
          },
          error: (error: unknown) => {
            this.reading.set(false);
            this.fail(error, 'Couldn’t read this guide. Try a PDF with selectable text or a Word document.');
          },
        });
      return;
    }
    try {
      if (setup && file.size <= 2500000) {
        const saved: unknown = JSON.parse(await file.text());
        if (
          !saved ||
          typeof saved !== 'object' ||
          !('format' in saved) ||
          saved.format !== 'brand-setup-v1' ||
          !('website' in saved) ||
          typeof saved.website !== 'string' ||
          saved.website.length > 2000 ||
          !('notes' in saved) ||
          typeof saved.notes !== 'string' ||
          saved.notes.length > 32000
        )
          throw new Error();
        this.address.set(saved.website);
        this.notes.set(saved.notes);
      } else if (/\.(txt|md|markdown|csv|html?)$/i.test(file.name) && file.size <= 64000) {
        const text = await file.text();
        if (text.length > 32000) throw new Error();
        this.notes.set(text);
      } else throw new Error();
      this.notice.set('Loaded ' + file.name + '. Review the website and notes before continuing.');
    } catch {
      this.problem.set('Couldn’t load this file. Choose a saved Brand Book setup or a shorter text file.');
    } finally {
      this.reading.set(false);
    }
  }

  protected readWebsite(): void {
    if (this.busy()) return;
    const url = marketingOsSafeUrl(this.address().trim());
    if (!url) {
      this.problem.set('Use an address that starts with https://.');
      return;
    }
    this.start('website');
    this.marketingOs
      .readWebsite({ url, requestId: crypto.randomUUID() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ source, shortened, mainOnly, previewOnly }) => {
          this.busy.set(null);
          this.title.set(source.title);
          this.text.set(source.text);
          this.pageUrl.set(source.url);
          this.notice.set(this.pageNotice(shortened, mainOnly, previewOnly === true));
        },
        error: (error: unknown) => this.fail(error, 'The page couldn’t be read. Paste its text instead.'),
      });
  }

  /** The model answers with the five overview fields only, so the rest of the approved book is kept. */
  protected generate(): void {
    if (!this.canGenerate()) return;
    const source = this.source();
    const model = this.model();
    const guidance = this.book().current?.guidance;
    this.start('generate');
    this.marketingOs
      .generateDraft({ source, ...(model && { model }) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ draft }) => {
          this.busy.set(null);
          this.started.emit({
            origin: 'source',
            source,
            draft: { ...draft, ...(guidance?.framework && { framework: guidance.framework }), ...(guidance?.kit && { kit: guidance.kit }) },
          });
        },
        error: (error: unknown) => this.fail(error, 'The draft couldn’t be written. Try again.'),
      });
  }

  protected writeMyself(): void {
    if (this.ready()) this.started.emit({ origin: 'manual', source: this.source(), draft: marketingOsDraftFromBook(this.book().current) });
  }

  private source(): MarketingOsBrandBookSource {
    const url = this.pageUrl();
    return { title: this.title().trim(), text: this.text().trim(), ...(url && { url }) };
  }

  private pageNotice(shortened: boolean, mainOnly: boolean, previewOnly: boolean): string {
    if (previewOnly) return 'Only the page’s preview text could be read. Check it and add what is missing.';
    if (shortened) return 'This page is long, so only its beginning was read. Check the text before you continue.';
    if (mainOnly) return 'Only the page’s main content was read. Check the text before you continue.';
    return 'Page read. Check the text before you continue.';
  }

  private start(action: 'website' | 'generate'): void {
    this.busy.set(action);
    this.problem.set(null);
    this.notice.set(null);
  }

  private fail(error: unknown, fallback: string): void {
    this.busy.set(null);
    this.problem.set(this.marketingOs.failure(error, fallback).message);
  }
}
