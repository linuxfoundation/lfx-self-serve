// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, model, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS } from '@lfx-one/shared/constants';
import type { GoogleSharedNegativeKeywordListPickerState } from '@lfx-one/shared/interfaces';
import { googleSharedNegativeKeywordListOptions, googleSharedNegativeKeywordListsKept, googleSharedNegativeKeywordListsPicked } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';

/**
 * The Search campaign's shared negative keyword lists (#6837): a multi-select over the ENABLED negative keyword lists
 * on the project's Google Ads account, each shown with its keyword count, sent as
 * `googleAdsConfig.sharedNegativeKeywordLists`. The read answers only `global_marketing_ops` on the project, so for
 * anyone else, and while campaign-service does not serve it, it fails and the picker shows nothing: the lists are
 * attached only by someone who can see them. The parent shows this on Search alone, owns the lists and sends them.
 */
@Component({
  selector: 'lfx-google-shared-negative-lists-picker',
  imports: [UiMultiSelectComponent, UiOptionComponent],
  templateUrl: './google-shared-negative-lists-picker.component.html',
})
export class GoogleSharedNegativeListsPickerComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();

  /** The picked lists' resource names, in pick order. */
  public readonly selected = model.required<string[]>();

  protected readonly max = GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS;
  protected readonly picker: Signal<GoogleSharedNegativeKeywordListPickerState> = this.initPicker();
  protected readonly full = computed<boolean>(() => this.selected().length >= this.max);

  protected onPick(values: string[]): void {
    this.selected.set(googleSharedNegativeKeywordListsPicked(this.selected(), values));
  }

  /**
   * The account's lists, read whenever the project changes. Each read starts with nothing held, so nothing the
   * operator cannot see is sent.
   */
  private initPicker(): Signal<GoogleSharedNegativeKeywordListPickerState> {
    const state = (status: GoogleSharedNegativeKeywordListPickerState['status']): GoogleSharedNegativeKeywordListPickerState => ({
      status,
      options: [],
      truncated: false,
    });
    return toSignal(
      toObservable(this.projectSlug).pipe(
        switchMap((projectSlug) => {
          // Every read starts from nothing held: a list picked before (on another project, or before the picker was last
          // hidden) is never sent while it is hidden and unconfirmed by this read.
          this.selected.set([]);
          if (projectSlug === '') return of(state('idle'));
          return this.campaignService.getGoogleAdsSharedNegativeKeywordLists(projectSlug).pipe(
            tap((result) => this.selected.set(googleSharedNegativeKeywordListsKept(this.selected(), result.lists))),
            map(
              (result): GoogleSharedNegativeKeywordListPickerState => ({
                status: 'loaded',
                options: googleSharedNegativeKeywordListOptions(result.lists),
                truncated: result.truncated,
              })
            ),
            catchError((err: unknown) => {
              // A 403 (no `global_marketing_ops`) or 404 (not served) is expected and only hides the picker.
              console.warn('Shared negative keyword lists are not available for this project:', err);
              this.selected.set(googleSharedNegativeKeywordListsKept(this.selected(), null));
              return of(state('unavailable'));
            }),
            startWith(state('loading'))
          );
        })
      ),
      { initialValue: state('idle') }
    );
  }
}
