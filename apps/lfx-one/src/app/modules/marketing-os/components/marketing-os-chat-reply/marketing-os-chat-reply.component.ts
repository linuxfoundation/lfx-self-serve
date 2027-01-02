// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, DestroyRef, inject, input, output, signal, Signal } from '@angular/core';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MarketingOsAgentExpression, MarketingOsBotIdentity, MarketingOsFigure, MarketingOsReplyRecord, MarketingOsTurn } from '@lfx-one/shared/interfaces';
import { marketingOsReplyRecord, marketingOsReplyText } from '@lfx-one/shared/utils';
import { marketingOsEventFigure, marketingOsHasFigureSource } from '@lfx-one/shared/utils/marketing-os-figure.utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsBotMarkComponent } from '../marketing-os-bot-mark/marketing-os-bot-mark.component';
import { MarketingOsChatFigureComponent } from '../marketing-os-chat-figure/marketing-os-chat-figure.component';

/** One reply: who wrote it, what it says, how many steps it took, and a way to copy it. */
@Component({
  selector: 'lfx-marketing-os-chat-reply',
  imports: [MarketingOsChatFigureComponent, MarkdownRendererComponent, MarketingOsBotMarkComponent, UiButtonComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-chat-reply.component.html',
  host: { class: 'block' },
})
export class MarketingOsChatReplyComponent {
  private readonly clipboard = inject(Clipboard);

  public readonly turn = input.required<MarketingOsTurn>();
  public readonly bot = input.required<MarketingOsBotIdentity>();
  /** What the Bot is doing now, such as "Writing…". Empty once the reply is complete. */
  public readonly expression = input<MarketingOsAgentExpression | null>(null);
  public readonly activity = input<string>('');
  /** Its Details are open beside the conversation. */
  public readonly detailsOpen = input<boolean>(false);

  public readonly detailsRequested = output<void>();

  protected readonly stepsOpen = signal(false);
  protected readonly copyLabel = signal<'Copy' | 'Copied' | 'Not copied'>('Copy');

  protected readonly checkpoint = this.initCheckpoint();
  protected readonly hasFigureSource = computed(() => marketingOsHasFigureSource(this.turn()));
  protected readonly record: Signal<MarketingOsReplyRecord> = computed(() => marketingOsReplyRecord(this.turn()));
  protected readonly text: Signal<string> = computed(() => marketingOsReplyText(this.turn().items));

  private copyTimer?: ReturnType<typeof setTimeout>;

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  protected copy(): void {
    clearTimeout(this.copyTimer);
    this.copyLabel.set(this.clipboard.copy(this.text()) ? 'Copied' : 'Not copied');
    this.copyTimer = setTimeout(() => this.copyLabel.set('Copy'), 2000);
  }

  private initCheckpoint(): Signal<MarketingOsFigure | null> {
    return computed(() => {
      const { items, steps } = this.turn();
      if (items.some((item) => item.kind === 'message' && item.figure)) return null;
      return marketingOsEventFigure(steps);
    });
  }
}
