// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { REDDIT_TARGETING_QUERY_MAX_LENGTH, REDDIT_TARGETING_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import type { RedditTargetingSearchChoice, RedditTargetingSearchState, RedditTargetingSearchType } from '@lfx-one/shared/interfaces';
import {
  redditTargetingSearchChoices,
  redditTargetingSearchEmptyMessage,
  redditTargetingSearchFailure,
  redditTargetingSearchQuery,
  redditTargetingSearchTruncatedHint,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { catchError, map, of, startWith, switchMap, timer } from 'rxjs';

/**
 * One Reddit targeting search box (D24): Reddit's regions, cities and DMAs in `country`, or Reddit's interests, looked
 * up through `GET /api/campaigns/reddit/targeting-search`. It emits the picked row and clears itself; the parent list
 * decides whether the pick is added. The rules live in `campaign-reddit-targeting-search.utils.ts`.
 */
@Component({
  selector: 'lfx-reddit-targeting-search',
  imports: [AutocompleteComponent],
  templateUrl: './reddit-targeting-search.component.html',
})
export class RedditTargetingSearchComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly type = input.required<RedditTargetingSearchType>();
  /** The country a location search looks in; a location search waits while it is `null`. */
  public readonly country = input<string | null>(null);
  public readonly placeholder = input<string>('');
  /** The box's visible label, tied to its input so a screen reader names it. */
  public readonly label = input.required<string>();
  public readonly testId = input.required<string>();

  public readonly picked = output<RedditTargetingSearchChoice>();

  protected readonly searchForm = new FormGroup({ search: new FormControl<unknown>(null) });
  protected readonly maxLength = REDDIT_TARGETING_QUERY_MAX_LENGTH;

  /** The latest typed query; `equal: () => false` so a repeated query searches again after a failure. */
  private readonly query = signal<string | null>(null, { equal: () => false });
  protected readonly search: Signal<RedditTargetingSearchState> = this.initSearch();
  protected readonly emptyMessage = computed<string>(() => redditTargetingSearchEmptyMessage(this.search().pending, this.search().failure));
  protected readonly truncatedHint = computed<string | null>(() => redditTargetingSearchTruncatedHint(this.search().truncated));

  protected onSearch(event: AutoCompleteCompleteEvent): void {
    this.query.set(redditTargetingSearchQuery(event.query));
  }

  protected onSelect(event: AutoCompleteSelectEvent): void {
    const choice = event.value as RedditTargetingSearchChoice | null;
    if (choice) this.picked.emit(choice);
    this.searchForm.controls.search.setValue(null);
    this.query.set(null);
  }

  protected onClear(): void {
    this.query.set(null);
  }

  /**
   * The project, type and country are read INSIDE the trigger, so switching any of them cancels a search mid-debounce
   * instead of answering it for the old one. A fresh idle object every time, so PrimeNG never stays loading.
   */
  private initSearch(): Signal<RedditTargetingSearchState> {
    const idle = (): RedditTargetingSearchState => ({ choices: [], truncated: false, pending: false, failure: null });
    const trigger = computed(() => ({ query: this.query(), projectSlug: this.projectSlug(), type: this.type(), country: this.country() }));
    return toSignal(
      toObservable(trigger).pipe(
        switchMap(({ query, projectSlug, type, country }) => {
          if (query === null || query === '' || projectSlug === '' || (type === 'location' && country === null)) return of(idle());
          return timer(REDDIT_TARGETING_SEARCH_DEBOUNCE_MS).pipe(
            switchMap(() =>
              this.campaignService.searchRedditTargeting(projectSlug, type, query, type === 'location' ? (country ?? undefined) : undefined).pipe(
                map(
                  (result): RedditTargetingSearchState => ({
                    choices: redditTargetingSearchChoices(type, result.options),
                    truncated: result.truncated,
                    pending: false,
                    failure: null,
                  })
                ),
                catchError((err: unknown) => {
                  // The status only: the error's URL carries the typed search text.
                  const status = err instanceof HttpErrorResponse ? err.status : 0;
                  console.error('Reddit targeting search failed:', status);
                  return of<RedditTargetingSearchState>({ ...idle(), failure: redditTargetingSearchFailure(status) });
                })
              )
            ),
            startWith<RedditTargetingSearchState>({ ...idle(), pending: true })
          );
        })
      ),
      { initialValue: idle() }
    );
  }
}
