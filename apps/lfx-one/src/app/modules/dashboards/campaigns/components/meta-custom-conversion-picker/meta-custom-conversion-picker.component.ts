// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, model, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { META_CUSTOM_CONVERSIONS_LOADING } from '@lfx-one/shared/constants';
import type { MetaCustomConversionPickerState, MetaCustomConversionPickerView } from '@lfx-one/shared/interfaces';
import { metaCustomConversionPickerReason, metaCustomConversionPickerView } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * The custom conversion a Meta create optimizes for (#7979), as a pick from the ad account's own, sent as
 * `metaConfig.customConversionId`. When the list cannot be read (403 without `global_marketing_ops`, any failure) or is empty,
 * a note says why. The parent decides when it shows, owns the id and holds Create.
 */
@Component({
  selector: 'lfx-meta-custom-conversion-picker',
  imports: [UiOptionComponent, UiSelectComponent],
  templateUrl: './meta-custom-conversion-picker.component.html',
})
export class MetaCustomConversionPickerComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();

  public readonly customConversionId = model.required<string>();

  protected readonly loadingText = META_CUSTOM_CONVERSIONS_LOADING;

  private readonly picker: Signal<MetaCustomConversionPickerState> = this.initPicker();
  protected readonly view = computed<MetaCustomConversionPickerView>(() => metaCustomConversionPickerView(this.picker(), this.customConversionId()));

  protected onPick(value: string | null): void {
    this.customConversionId.set(value ?? '');
  }

  /** The ad account's custom conversions, read whenever the project changes. A failure says why. */
  private initPicker(): Signal<MetaCustomConversionPickerState> {
    const state = (status: MetaCustomConversionPickerState['status'], reason: string | null = null): MetaCustomConversionPickerState => ({
      status,
      customConversions: [],
      reason,
    });
    return toSignal(
      toObservable(this.projectSlug).pipe(
        switchMap((projectSlug) => {
          if (projectSlug === '') return of(state('idle'));
          return this.campaignService.getMetaCustomConversions(projectSlug).pipe(
            map((result): MetaCustomConversionPickerState => ({ status: 'loaded', customConversions: result.customConversions, reason: null })),
            catchError((err: unknown) => {
              console.error('Failed to read the Meta custom conversions:', err);
              return of(state('unavailable', metaCustomConversionPickerReason(err instanceof HttpErrorResponse ? err.status : 0)));
            }),
            startWith(state('loading'))
          );
        })
      ),
      { initialValue: state('idle') }
    );
  }
}
