// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model, signal } from '@angular/core';
import { REDDIT_MAX_NEGATIVE_KEYWORDS } from '@lfx-one/shared/constants';
import { redditKeywordEntry, redditNegativeKeywordHeld } from '@lfx-one/shared/utils';
import { redditNegativeKeywordAddRefusal } from '@lfx-one/shared/utils/campaign-reddit-negative-keywords.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';

/**
 * Reddit negative keywords on the Implement tab (cs#901), sent as `redditConfig.negativeKeywords` with the `Broad` match
 * type, since Reddit has no match types. Styled as `lfx-reddit-keywords`. The parent owns the list, keeps it in the draft
 * and holds Create on `refusal`. While this deployment cannot send them (`offered` false), a held list shows only a
 * notice and Remove. While the targeting cannot take them (`unavailable`: no keywords, or communities beside them), the
 * line under the box says why, and the box is disabled while none are held; held negatives stay editable so they can be
 * removed. The rules are `campaign-reddit-negative-keywords.utils.ts`'s.
 */
@Component({
  selector: 'lfx-reddit-negative-keywords',
  imports: [UiButtonComponent, UiComboboxComponent],
  templateUrl: './reddit-negative-keywords.component.html',
})
export class RedditNegativeKeywordsComponent {
  public readonly negatives = model.required<string[]>();
  /** The keywords the create sends, so a negative that is also a keyword is refused as it is typed. */
  public readonly keywords = input<string[]>([]);
  /** Whether this deployment sends negative keywords (`redditNegativeKeywordsEnabled === true`). */
  public readonly offered = input(false);
  /** Why the targeting cannot take negative keywords (`redditNegativeKeywordsTargetingRefusal`), or `null`; disables the box while none are held. */
  public readonly unavailable = input<string | null>(null);
  /** Why the held list would be refused (`redditNegativeKeywordsDraftRefusal`), or `null`. */
  public readonly refusal = input<string | null>(null);

  protected readonly maxNegatives = REDDIT_MAX_NEGATIVE_KEYWORDS;
  /** Why the last typed negative keyword was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);

  protected onAdd(value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    const held = this.negatives();
    const error = redditNegativeKeywordAddRefusal(held, value, this.keywords());
    this.addError.set(error);
    if (error === null && !redditNegativeKeywordHeld(held, value)) this.negatives.set([...held, redditKeywordEntry(value)]);
    box.writeValue(null);
  }

  protected onRemove(index: number): void {
    this.addError.set(null);
    this.negatives.update((held) => held.filter((_entry, i) => i !== index));
  }

  protected removeAll(): void {
    this.addError.set(null);
    this.negatives.set([]);
  }
}
