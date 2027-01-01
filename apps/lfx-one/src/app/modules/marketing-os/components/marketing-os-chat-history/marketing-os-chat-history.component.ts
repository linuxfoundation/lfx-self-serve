// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, output, signal, Signal } from '@angular/core';
import { MarketingOsConversation, MarketingOsConversationGroup } from '@lfx-one/shared/interfaces';
import { formatRelativeTime, marketingOsConversationGroups, marketingOsConversationTitle } from '@lfx-one/shared/utils';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';

/** The person's saved chats with one Bot, newest first, in a drawer. */
@Component({
  selector: 'lfx-marketing-os-chat-history',
  imports: [UiBadgeComponent, UiButtonComponent, UiDrawerComponent, UiEmptyStateComponent, UiSearchInputComponent],
  templateUrl: './marketing-os-chat-history.component.html',
  // The drawer fills the panel the dialog gives it, as if this element were not there.
  host: { class: 'contents' },
})
export class MarketingOsChatHistoryComponent {
  private readonly chat = inject(MarketingOsChatService);

  public readonly botName = input.required<string>();

  public readonly chosen = output<string>();
  public readonly newChat = output<void>();
  public readonly closed = output<void>();

  protected readonly openId = this.chat.threadId;
  protected readonly historyCursor = this.chat.historyCursor;
  protected readonly historyLoading = this.chat.historyLoading;
  protected readonly historyFailed = this.chat.historyFailed;
  protected readonly query = signal('');
  protected readonly emptyDescription = computed(() =>
    this.query().trim() ? 'Try a different word, or start a new chat.' : 'What you start here is just yours.'
  );
  protected readonly groups: Signal<MarketingOsConversationGroup[]> = computed(() => marketingOsConversationGroups(this.chat.conversations(), this.query()));
  protected readonly titleOf = marketingOsConversationTitle;

  protected loadMore(): void {
    void this.chat.loadMoreConversations();
  }

  protected timeOf(item: MarketingOsConversation): string {
    return item.lastMessageAt ? formatRelativeTime(new Date(item.lastMessageAt)) : '';
  }
}
