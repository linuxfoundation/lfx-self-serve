// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model, signal } from '@angular/core';
import { redditKeywordAddRefusal, redditKeywordEntry, redditKeywordHeld } from '@lfx-one/shared/utils';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';

/**
 * Editable Reddit keywords on the Implement tab (#7419), seeded from what the create would send: the brief's Reddit
 * keywords, else its generic keywords. Keywords are not resolved against Reddit, so the parent shows this whatever
 * targeting resolution says. The rules are `campaign-reddit-keywords.utils.ts`'s; the parent owns the list and keeps it
 * in the draft once edited.
 */
@Component({
  selector: 'lfx-reddit-keywords',
  imports: [UiComboboxComponent],
  templateUrl: './reddit-keywords.component.html',
})
export class RedditKeywordsComponent {
  public readonly keywords = model.required<string[]>();
  /** The line under the list: what the keywords do where this editor is used (Implement by default; Optimize passes its own). */
  public readonly hint = input('Keywords get their own ad group. With none, the campaign targets its communities and interests only.');

  /** Why the last typed keyword was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);

  /** Adds a typed keyword, refusing a blank, too long or marked-up one (`redditKeywordAddRefusal`), then clears the box. */
  protected onAdd(value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    const entry = redditKeywordEntry(value);
    const error = redditKeywordAddRefusal(entry);
    this.addError.set(error);
    if (error === null && !redditKeywordHeld(this.keywords(), entry)) this.keywords.update((current) => [...current, entry]);
    box.writeValue(null);
  }

  /**
   * Removes the keyword at `index`, by position: a brief's generic keywords can repeat a term under two match types, and
   * the seed is sent as it was before keywords were editable, so a value may appear twice and only the one clicked goes.
   */
  protected onRemove(index: number): void {
    this.addError.set(null);
    this.keywords.update((current) => current.filter((_held, i) => i !== index));
  }
}
