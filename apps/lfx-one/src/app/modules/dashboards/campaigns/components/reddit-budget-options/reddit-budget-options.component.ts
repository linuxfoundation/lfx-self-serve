// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, linkedSignal, model, Signal, WritableSignal } from '@angular/core';
import type { RedditAdGroupBudgetsDraft } from '@lfx-one/shared/interfaces';
import { formatBudgetUsd } from '@lfx-one/shared/utils';
import { redditAdGroupBudgetsToggled, redditKeywordsAdGroupBudget } from '@lfx-one/shared/utils/campaign-reddit-adgroup-budgets.utils';
import { redditAmountFromInput } from '@lfx-one/shared/utils/campaign-reddit-spend-cap.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';

/**
 * Reddit per-ad-group budgets and the campaign spend cap on the Implement tab (cs#902), under the budget box. Per-ad-group
 * budgets turn campaign budget optimization off: on a create with both communities and keywords the operator sets the
 * communities ad group's share and the keywords ad group gets the rest, so the two always add up to the budget; any other
 * create gives its one ad group the whole budget. While the create holds a choice that needs campaign budget optimization
 * (`conflict`: an attribution window, a schedule, a target cost or cost cap) the reason shows under the toggle, and the
 * toggle is disabled while off; while on it stays enabled so it can be switched off, and the parent holds Create.
 * Each control shows only while this deployment sends it (`*Offered`); a draft value held while it cannot shows a notice
 * and a way to clear it instead, and a restored spend cap that does not read as a number (its text is not kept) offers
 * Clear beside the empty box. The parent owns both values, keeps them in the draft and holds Create on the refusals.
 */
@Component({
  selector: 'lfx-reddit-budget-options',
  imports: [UiButtonComponent, UiCheckboxComponent, UiInputComponent],
  templateUrl: './reddit-budget-options.component.html',
})
export class RedditBudgetOptionsComponent {
  public readonly adGroupBudgetsOffered = input(false);
  public readonly spendCapOffered = input(false);
  /** Whether the create makes the split Communities and Keywords ad groups (`redditSplitsAdGroups`). */
  public readonly split = input(false);
  public readonly budgetUsd = input(0);
  /** Why per-ad-group budgets cannot go with the create's other choices (`redditAdGroupBudgetsConflict`), or `null`; disables the toggle while off. */
  public readonly conflict = input<string | null>(null);
  public readonly adGroupBudgetsRefusal = input<string | null>(null);
  public readonly spendCapRefusal = input<string | null>(null);
  public readonly adGroupBudgets = model.required<RedditAdGroupBudgetsDraft>();
  public readonly spendCapUsd = model.required<number | null>();

  /** The communities share and the spend cap as their boxes show them: what was typed, while it still reads as the held amount. */
  protected readonly communitiesText: WritableSignal<string> = this.initAmountText(() => this.adGroupBudgets().communitiesUsd);
  protected readonly spendCapText: WritableSignal<string> = this.initAmountText(() => this.spendCapUsd());
  /** A held cap that does not read as a number with an empty box (a draft restored after "1e"): the box offers Clear. */
  protected readonly spendCapUnreadable: Signal<boolean> = computed(() => Number.isNaN(this.spendCapUsd()) && this.spendCapText() === '');
  /** The keywords ad group's share, the rest of the budget, as the line under the box shows it. */
  protected readonly keywordsShare: Signal<string> = computed(() =>
    formatBudgetUsd(redditKeywordsAdGroupBudget(this.budgetUsd(), this.adGroupBudgets().communitiesUsd))
  );

  protected onToggle(enabled: boolean): void {
    this.adGroupBudgets.set(redditAdGroupBudgetsToggled(this.adGroupBudgets(), enabled, this.budgetUsd()));
  }

  protected onCommunitiesChange(text: string): void {
    this.communitiesText.set(text);
    this.adGroupBudgets.update((draft) => ({ ...draft, communitiesUsd: redditAmountFromInput(text) }));
  }

  protected onSpendCapChange(text: string): void {
    this.spendCapText.set(text);
    this.spendCapUsd.set(redditAmountFromInput(text));
  }

  protected turnOffAdGroupBudgets(): void {
    this.adGroupBudgets.update((draft) => ({ ...draft, enabled: false }));
  }

  protected removeSpendCap(): void {
    this.spendCapUsd.set(null);
  }

  /** Keeps the typed text (`12.` or `abc`) while it reads as the held amount, so the box is not rewritten under the cursor. */
  private initAmountText(amount: () => number | null): WritableSignal<string> {
    return linkedSignal<number | null, string>({
      source: amount,
      computation: (held, previous) => {
        if (previous !== undefined && Object.is(redditAmountFromInput(previous.value), held)) return previous.value;
        return held === null || Number.isNaN(held) ? '' : String(held);
      },
    });
  }
}
