// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model } from '@angular/core';
import type { RedditBidStrategyDraft, RedditBidStrategyOption } from '@lfx-one/shared/interfaces';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';

/**
 * Reddit target cost and cost cap on the Implement tab (D11), sent as `redditConfig.bidding` with `strategy` `targetCost`
 * or `costCap` and the amount as `bidAmount`. "No target" (the default) leaves the Bidding control's own choice to be
 * sent. The parent shows this only while a strategy is offered or held (`redditBidStrategyShown`), owns the draft, keeps
 * it in the draft and holds Create on `refusal`; the rules live in `campaign-reddit-bid-strategy.utils.ts`.
 */
@Component({
  selector: 'lfx-reddit-bid-strategy',
  imports: [UiOptionComponent, UiSelectComponent],
  templateUrl: './reddit-bid-strategy.component.html',
})
export class RedditBidStrategyComponent {
  /** Why the held strategy cannot be sent (`redditBidStrategyRefusal`), or `null`. */
  public readonly refusal = input<string | null>(null);
  /** The strategies to offer on the chosen objective, plus a held one (`redditBidStrategyOptions`). */
  public readonly options = input.required<readonly RedditBidStrategyOption[]>();
  public readonly draft = model.required<RedditBidStrategyDraft>();

  protected readonly description = computed<string>(
    () =>
      this.options().find((option) => option.value === this.draft().strategy)?.description ??
      'Reddit bids automatically with no target, as the Bidding choice above says.'
  );
  protected readonly amountLabel = computed<string>(() => (this.draft().strategy === 'costCap' ? 'Cost cap per result' : 'Target cost per result'));

  protected onStrategyChange(value: string | null): void {
    const strategy = this.options().find((option) => option.value === value)?.value ?? null;
    this.draft.set({ strategy, amount: strategy === null ? null : this.draft().amount });
  }

  protected onAmountInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const amount = raw === '' ? null : Number(raw);
    this.draft.set({ ...this.draft(), amount: amount !== null && Number.isFinite(amount) ? amount : null });
  }
}
