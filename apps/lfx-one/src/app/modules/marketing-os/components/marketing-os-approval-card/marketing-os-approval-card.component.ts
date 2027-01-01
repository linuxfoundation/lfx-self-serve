// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  MARKETING_OS_APPROVAL_STATUS,
  MARKETING_OS_HIDDEN_VALUE,
  MARKETING_OS_MAX_NOTE_LENGTH,
  MARKETING_OS_SHORT_VALUE_LENGTH,
} from '@lfx-one/shared/constants';
import {
  MarketingOsApproval,
  MarketingOsApprovalDecisionRequest,
  MarketingOsApprovalDetail,
  MarketingOsApprovalLive,
  MarketingOsBotIdentity,
  MarketingOsStatusTone,
} from '@lfx-one/shared/interfaces';
import { formatRelativeTime, marketingOsBotIdentity } from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { finalize, Subscription } from 'rxjs';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';
import { MarketingOsBotMarkComponent } from '../marketing-os-bot-mark/marketing-os-bot-mark.component';

/**
 * One request. While it waits it shows everything that will be done and takes one answer; once answered it is a receipt.
 * An answer names the exact content on screen by its digest, so what is approved is what was read. It is sent once; when
 * the reply is lost, the request is read again instead.
 */
@Component({
  selector: 'lfx-marketing-os-approval-card',
  imports: [DatePipe, MarketingOsBotMarkComponent, UiBadgeComponent, UiButtonComponent, UiNoteComponent, UiSpinnerComponent, UiTextareaComponent],
  templateUrl: './marketing-os-approval-card.component.html',
  host: { class: 'block' },
})
export class MarketingOsApprovalCardComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly chat = inject(MarketingOsChatService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  public readonly item = input.required<MarketingOsApproval>();

  protected readonly maxNoteLength = MARKETING_OS_MAX_NOTE_LENGTH;
  protected readonly note = signal('');
  /** Decline was pressed once. It is sent only after it is confirmed. */
  protected readonly confirming = signal(false);
  protected readonly live = signal<MarketingOsApprovalLive | null>(null);
  protected readonly liveFailed = signal(false);
  protected readonly deciding = signal<'approve' | 'decline' | null>(null);
  protected readonly problem = signal<string | null>(null);

  protected readonly status: Signal<MarketingOsStatusTone> = computed(() => {
    const { status } = this.item();
    if (status === 'pending') return { label: 'Open', tone: 'accent' };
    return MARKETING_OS_APPROVAL_STATUS[status] ?? { label: status, tone: 'neutral' };
  });
  /** Who asked, when this page knows the conversation the request came from. */
  protected readonly bot: Signal<MarketingOsBotIdentity | null> = this.initBot();
  protected readonly facts: Signal<MarketingOsApprovalDetail[]> = computed(() => this.item().details.filter((detail) => this.isShort(detail)));
  protected readonly passages: Signal<MarketingOsApprovalDetail[]> = computed(() => this.item().details.filter((detail) => !this.isShort(detail)));
  protected readonly hidesValue: Signal<boolean> = computed(() => this.item().details.some(({ value }) => value.includes(MARKETING_OS_HIDDEN_VALUE)));
  protected readonly canDecide: Signal<boolean> = computed(() => this.item().status === 'pending');
  protected readonly canApprove: Signal<boolean> = computed(() => this.canDecide() && (!this.item().live || !!this.live()));

  /** Its own signal, so a refresh of the list does not read the value again under the person's eyes. */
  private readonly readsLive: Signal<string | null> = computed(() => (this.item().live === true && this.canDecide() ? this.item().id : null));
  private liveRequest?: Subscription;

  public constructor() {
    toObservable(this.readsLive)
      .pipe(
        takeUntilDestroyed(),
        finalize(() => this.liveRequest?.unsubscribe())
      )
      .subscribe((id) => {
        this.liveRequest?.unsubscribe();
        this.live.set(null);
        if (id) this.loadLive();
      });
  }

  /** The first button. It approves, or, once Decline was pressed, confirms that. */
  protected answer(): void {
    if (this.confirming()) this.decline();
    else this.approve();
  }

  protected loadLive(): void {
    this.liveRequest?.unsubscribe();
    this.live.set(null);
    this.liveFailed.set(false);
    this.liveRequest = this.marketingOs.getApprovalLive(this.item().id).subscribe({
      next: (live) => this.live.set(live),
      error: () => this.liveFailed.set(true),
    });
  }

  protected openConversation(): void {
    const threadId = this.item().threadId;
    const bot = this.bot();
    if (!threadId || !bot) return;
    this.chat.selectBot(bot.id);
    void this.chat.openThread(threadId);
    void this.router.navigate(['../chat'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected timeOf(value: string): string {
    return formatRelativeTime(new Date(value));
  }

  private approve(): void {
    const item = this.item();
    if (!this.canApprove()) return;
    const seen = item.live ? this.live()?.value : undefined;
    this.decide(item, { decision: 'approve', digest: item.digest, ...(seen !== undefined && { seen }) });
  }

  private decline(): void {
    const item = this.item();
    if (!this.canDecide()) return;
    const note = this.note().trim();
    this.decide(item, { decision: 'decline', digest: item.digest, ...(note && { note }) });
  }

  private decide(item: MarketingOsApproval, request: MarketingOsApprovalDecisionRequest): void {
    if (this.deciding()) return;
    this.deciding.set(request.decision);
    this.problem.set(null);
    this.marketingOs.decide(item.id, request).subscribe({
      next: () => {
        this.deciding.set(null);
        this.note.set('');
        this.confirming.set(false);
        this.marketingOs.loadApprovals();
      },
      error: (error: unknown) => {
        this.problem.set(this.marketingOs.failure(error, 'We don’t know if your answer was saved. The latest status is shown here.').message);
        this.readAgain(item.id);
      },
    });
  }

  /** What the service holds now is the only safe thing to show after a failed answer. */
  private readAgain(id: string): void {
    this.marketingOs.getApproval(id).subscribe({
      next: (item) => {
        this.deciding.set(null);
        if (item.live && item.status === 'pending') this.loadLive();
      },
      error: () => {
        this.deciding.set(null);
        this.problem.set('We couldn’t check whether your answer was saved. Reload the page before you try again.');
      },
    });
  }

  private isShort({ value }: MarketingOsApprovalDetail): boolean {
    return value.length <= MARKETING_OS_SHORT_VALUE_LENGTH && !value.includes('\n');
  }

  private initBot(): Signal<MarketingOsBotIdentity | null> {
    return computed(() => {
      const threadId = this.item().threadId;
      const conversation = threadId ? this.chat.conversations().find((item) => item.threadId === threadId) : undefined;
      if (!conversation || conversation.group || conversation.botIds.length !== 1) return null;
      const bot = this.chat.bots()?.find(({ id }) => id === conversation.botIds[0]);
      return bot ? marketingOsBotIdentity(bot) : null;
    });
  }
}
