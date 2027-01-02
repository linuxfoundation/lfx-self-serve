// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MarketingOsSpace, MarketingOsSpaceActionButton, MarketingOsSpaceMessage, MarketingOsSpaceTab } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

@Component({
  selector: 'lfx-marketing-os-space-chat',
  imports: [DatePipe, FormsModule, UiBadgeComponent, UiButtonComponent],
  templateUrl: './marketing-os-space-chat.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceChatComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly compact = input(false);
  public readonly highlightedMessageId = input<string | null>(null);
  public readonly draft = model('');
  public readonly spaceUpdated = output<MarketingOsSpace>();
  public readonly navigateTab = output<{ tab: MarketingOsSpaceTab; targetId?: string }>();

  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly replyTo = signal<MarketingOsSpaceMessage | null>(null);
  protected readonly promoting = signal<{ message: MarketingOsSpaceMessage; kind: 'task' | 'decision' } | null>(null);
  protected readonly promoTitle = signal('');
  protected readonly promoSummary = signal('');
  protected readonly promoAssignee = signal('');
  protected readonly promoDueDate = signal('');

  protected insertMention(handle: string): void {
    const current = this.draft();
    const prefix = current && !current.endsWith(' ') ? `${current} ` : current;
    this.draft.set(`${prefix}@${handle} `);
  }

  protected startReply(msg: MarketingOsSpaceMessage): void {
    this.replyTo.set(msg);
  }

  protected openPromote(message: MarketingOsSpaceMessage, kind: 'task' | 'decision'): void {
    this.promoting.set({ message, kind });
    const firstLine = message.body.split('\n')[0].replace(/[*#`]/g, '').trim();
    this.promoTitle.set(firstLine.slice(0, 90));
    this.promoSummary.set(message.body.slice(0, 500));
    this.promoAssignee.set(this.space().members[0]?.displayName ?? '');
    this.promoDueDate.set('');
  }

  protected cancelPromote(): void {
    this.promoting.set(null);
  }

  protected submitPromote(): void {
    const target = this.promoting();
    const title = this.promoTitle().trim();
    if (!target || !title) return;
    this.sending.set(true);
    this.error.set(null);
    const assigneeName = this.promoAssignee().trim();
    const isAgent = assigneeName.toLowerCase() === 'space agent';
    let assigneeType: 'person' | 'agent' | 'unassigned' = 'unassigned';
    if (isAgent) assigneeType = 'agent';
    else if (assigneeName) assigneeType = 'person';
    this.service
      .promoteMessage(this.space().id, target.message.id, {
        kind: target.kind,
        title,
        summary: this.promoSummary().trim(),
        phase: this.space().activePhase,
        ...(target.kind === 'task'
          ? {
              assigneeType,
              assigneeId: isAgent ? 'space-agent' : assigneeName || null,
              assigneeName,
              dueDate: this.promoDueDate().trim() || null,
            }
          : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.sending.set(false);
          this.promoting.set(null);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.sending.set(false);
          this.error.set('Could not save from message. Try again.');
        },
      });
  }

  protected send(askAgent = false): void {
    const body = this.draft().trim();
    if (!body || this.sending()) return;
    this.sending.set(true);
    this.error.set(null);
    const parent = this.replyTo();
    this.service
      .postMessage(this.space().id, {
        body,
        parentMessageId: parent?.id ?? null,
        askAgent,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.draft.set('');
          this.replyTo.set(null);
          this.sending.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.sending.set(false);
          this.error.set('Could not send message. Try again.');
        },
      });
  }

  protected onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  protected triggerAction(action: MarketingOsSpaceActionButton): void {
    this.navigateTab.emit({ tab: action.tab, targetId: action.targetId });
  }

  protected parentPreview(parentId: string | null): string | null {
    if (!parentId) return null;
    const found = this.space().messages.find((m) => m.id === parentId);
    if (!found) return null;
    return `${found.authorName}: ${found.body.slice(0, 72)}${found.body.length > 72 ? '…' : ''}`;
  }
}
