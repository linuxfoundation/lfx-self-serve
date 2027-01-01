// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, DOCUMENT, inject, input, output, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MARKETING_OS_MAX_MESSAGE_LENGTH } from '@lfx-one/shared/constants';
import { MarketingOsTurn } from '@lfx-one/shared/interfaces';
import { marketingOsReplyRecord, marketingOsReplyText, stripMarkdown } from '@lfx-one/shared/utils';
import { marketingOsHasFigureSource } from '@lfx-one/shared/utils/marketing-os-figure.utils';

import { finalize, timer } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

/** Only the open chat supplies content. A tool receipt can name a document without providing its contents. */
@Component({
  selector: 'lfx-marketing-os-chat-library',
  imports: [MarkdownRendererComponent, UiButtonComponent],
  templateUrl: './marketing-os-chat-library.component.html',
  host: { class: 'flex min-w-0 flex-col gap-[20px]', 'data-dd-privacy': 'mask', 'data-dd-action-name': 'Marketing OS Library' },
})
export class MarketingOsChatLibraryComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly clipboard = inject(Clipboard);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly turns = input.required<readonly MarketingOsTurn[]>();
  public readonly busy = input.required<boolean>();
  public readonly incompleteTurnIds = input<readonly string[] | undefined>();
  public readonly canReuse = input.required<boolean>();
  public readonly reuse = output<string>();

  protected readonly maxLength = MARKETING_OS_MAX_MESSAGE_LENGTH;
  protected readonly expanded = signal<string | null>(null);
  protected readonly feedback = signal('');
  private readonly finished = computed(() => {
    const turns = this.busy() ? this.turns().slice(0, -1) : this.turns();
    const incomplete = new Set(this.incompleteTurnIds());
    return turns.filter((turn) => !incomplete.has(turn.id));
  });
  protected readonly replies = this.initReplies();
  protected readonly documents = computed(
    () =>
      // Let the same utility as Details deduplicate creates and updates by path across the conversation.
      marketingOsReplyRecord({ id: '', question: null, items: [], steps: this.finished().flatMap((turn) => turn.steps) }).outputs
  );

  protected toggle(id: string): void {
    this.feedback.set('');
    this.expanded.update((current) => (current === id ? null : id));
  }

  protected insert(text: string): void {
    if (this.canReuse() && text.length <= this.maxLength) this.reuse.emit(text);
  }

  protected copy(text: string): void {
    this.feedback.set(this.clipboard.copy(text) ? 'Copied' : 'Could not copy. Select the text and copy it manually.');
  }

  protected download(text: string, number: number): void {
    if (!this.isBrowser) return;
    this.feedback.set('');
    try {
      const link = this.document.createElement('a');
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      timer(30000)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => URL.revokeObjectURL(url))
        )
        .subscribe();
      link.href = url;
      link.download = `agent-reply-${number}.txt`;
      link.click();
    } catch {
      this.feedback.set('Could not download. Copy the text instead.');
    }
  }

  private initReplies() {
    return computed(() =>
      this.finished()
        .flatMap((turn) => {
          const hasFigure = marketingOsHasFigureSource(turn);
          return turn.items.flatMap((item) => {
            if (item.kind === 'message' && (item.role !== 'assistant' || item.streaming)) return [];
            const body = item.kind === 'card' ? item.card.body : item.text;
            if (!body.trim()) return [];
            const title = item.kind === 'card' ? item.card.title : turn.question;
            return [
              {
                id: item.kind + item.id,
                hasFigure,
                title: title?.trim() || 'Agent reply',
                body,
                excerpt: stripMarkdown(body.slice(0, 320)).slice(0, 160),
                text: marketingOsReplyText([item]),
              },
            ];
          });
        })
        .reverse()
    );
  }
}
