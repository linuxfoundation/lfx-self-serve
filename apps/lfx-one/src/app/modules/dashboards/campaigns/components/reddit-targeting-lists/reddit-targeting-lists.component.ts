// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model, signal, Signal } from '@angular/core';
import { REDDIT_TARGETING_LIST_LIMITS, REDDIT_TARGETING_LISTS } from '@lfx-one/shared/constants';
import type { RedditTargetingListKey, RedditTargetingListState, RedditTargetingListsDraft, RedditTargetingSearchChoice } from '@lfx-one/shared/interfaces';
import { redditTargetingListAddRefusal, redditTargetingListEntry, redditTargetingListHeld, redditTargetingListHeldEntry } from '@lfx-one/shared/utils';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';

import { RedditTargetingSearchComponent } from '../reddit-targeting-search/reddit-targeting-search.component';

/**
 * Editable Reddit subreddits and interests on the Implement tab (#6108 row 4), seeded from the brief. The parent shows
 * this only while campaign-service resolves both lists before creating anything (`redditTargetingResolutionEnabled`),
 * so an entry Reddit does not know is refused at Create by entry rather than dropped. Each box takes a typed name; the
 * parent owns the lists and keeps them in the draft once edited. While the deployment searches Reddit's own interests
 * (`lookupEnabled`, D24), an interest is picked from that search instead of typed.
 */
@Component({
  selector: 'lfx-reddit-targeting-lists',
  imports: [UiComboboxComponent, RedditTargetingSearchComponent],
  templateUrl: './reddit-targeting-lists.component.html',
})
export class RedditTargetingListsComponent {
  public readonly lists = model.required<RedditTargetingListsDraft>();
  /** Whether an interest is picked from Reddit's search (D24) instead of typed. */
  public readonly lookupEnabled = input<boolean>(false);
  public readonly projectSlug = input<string>('');

  /**
   * Lists that cannot be edited, with why (the Optimize tab's Reddit targeting change, #7525): shown as chips without the
   * box or Remove, and the reason under them. Empty on the Implement tab.
   */
  public readonly locked = input<Partial<Record<RedditTargetingListKey, string>>>({});
  /** The line under both lists. */
  public readonly note = input<string>("Reddit checks each community and interest when the campaign is created, and names any it doesn't know.");

  /** The labels of interests picked from the search, by id, so their chips read as names; the parent keeps them in the draft. */
  public readonly names = model<Record<string, string>>({});

  /** Why the last typed entry was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);

  /** Both lists with their entries as chips: a subreddit as `r/name` (a brief may seed it with or without the prefix), an interest as held. */
  protected readonly listStates: Signal<RedditTargetingListState[]> = computed(() => {
    const held = this.lists();
    const names = this.names();
    return REDDIT_TARGETING_LISTS.map((list) => ({
      ...list,
      heading: `${list.label} (${held[list.key].length}/${REDDIT_TARGETING_LIST_LIMITS[list.key]})`,
      chips: held[list.key].map((entry) => ({
        id: entry,
        label: list.key === 'subreddits' ? `r/${redditTargetingListEntry('subreddits', entry)}` : (names[entry] ?? entry),
      })),
    }));
  });

  /** Adds a typed entry, refusing a blank one or a full list (`redditTargetingListAddRefusal`), then clears the box. */
  protected onAdd(key: RedditTargetingListKey, value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    this.add(key, redditTargetingListEntry(key, value));
    box.writeValue(null);
  }

  /**
   * Adds an interest picked from the search under the same rules, keeping its label for the chip. The label is keyed by
   * the entry the list holds, which may differ in case from the search's id (`redditTargetingListHeldEntry`).
   */
  protected onPick(choice: RedditTargetingSearchChoice): void {
    if (!this.add('interests', choice.entry)) return;
    const held = redditTargetingListHeldEntry(this.lists().interests, 'interests', choice.entry) ?? choice.entry;
    this.names.update((names) => ({ ...names, [held]: choice.label }));
  }

  protected onRemove(key: RedditTargetingListKey, entry: string): void {
    this.addError.set(null);
    this.lists.update((current) => ({ ...current, [key]: current[key].filter((held) => held !== entry) }));
  }

  /** Adds `entry` unless it is blank or the list is full (`redditTargetingListAddRefusal`); whether it is now held. */
  private add(key: RedditTargetingListKey, entry: string): boolean {
    const held = this.lists()[key];
    const error = redditTargetingListAddRefusal(held, key, entry);
    this.addError.set(error);
    if (error === null && !redditTargetingListHeld(held, key, entry)) this.lists.update((current) => ({ ...current, [key]: [...current[key], entry] }));
    return error === null;
  }
}
