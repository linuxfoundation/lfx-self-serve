// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, linkedSignal, output, signal, Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MARKETING_OS_BRAND_SOURCE_MAX_LENGTH, MARKETING_OS_BRAND_SOURCE_TITLE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookSource, MarketingOsBrandBookState, MarketingOsBrandEditorSeed } from '@lfx-one/shared/interfaces';
import { marketingOsDraftFromBook, marketingOsSafeUrl } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

/** Starts a draft from a source: a web page or pasted text. Nothing is saved until the person saves the draft. */
@Component({
  selector: 'lfx-marketing-os-brand-book-website',
  imports: [UiButtonComponent, UiInputComponent, UiNoteComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './marketing-os-brand-book-website.component.html',
})
export class MarketingOsBrandBookWebsiteComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly book = input.required<MarketingOsBrandBookState>();

  public readonly started = output<MarketingOsBrandEditorSeed>();
  public readonly cancelled = output<void>();

  protected readonly maxText = MARKETING_OS_BRAND_SOURCE_MAX_LENGTH;
  protected readonly maxTitle = MARKETING_OS_BRAND_SOURCE_TITLE_MAX_LENGTH;

  protected readonly address = signal('');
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
    () => this.websiteAvailable() && this.useWebsite() && !!this.address().trim() && this.hasDestination() && !this.modelProblem() && !this.busy()
  );

  protected switchSource(): void {
    if (!this.websiteAvailable() || this.busy()) return;
    this.problem.set(null);
    this.useWebsite.update((current) => !current);
  }

  protected createFromWebsite(): void {
    const model = this.model();
    if (!model || !this.websiteReady()) return;
    const address = this.address().trim();
    const url = marketingOsSafeUrl(address);
    if (!url || url.length > 2048 || /[?#@\\]/.test(address)) {
      this.problem.set('Enter a public https:// address without a login, query or fragment.');
      return;
    }
    this.start('generate');
    this.marketingOs
      .generateFromWebsite({ url, requestId: crypto.randomUUID(), generate: true, model })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ source, draft }) => {
          this.busy.set(null);
          if (!source?.text || !draft?.framework || !draft.kit) {
            this.problem.set('The website didn’t return a complete draft. Try another page or paste the text instead.');
            return;
          }
          this.started.emit({ origin: 'source', source, draft });
        },
        error: (error: unknown) => this.fail(error, 'The Brand Book couldn’t be created. Check the address or paste text instead.'),
      });
  }

  protected readWebsite(): void {
    if (this.busy()) return;
    const url = marketingOsSafeUrl(this.address().trim());
    if (!url) {
      this.problem.set('Use an address that starts with https://.');
      return;
    }
    this.start('website');
    this.marketingOs.readWebsite({ url, requestId: crypto.randomUUID() }).subscribe({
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
    this.marketingOs.generateDraft({ source, ...(model && { model }) }).subscribe({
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
