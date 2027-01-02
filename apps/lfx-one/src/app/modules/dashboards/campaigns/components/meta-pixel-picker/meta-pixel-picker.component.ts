// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, model, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { META_PIXEL_ID_HINT, META_PIXEL_ID_REQUIRED, META_PIXEL_PICKER_LOADING } from '@lfx-one/shared/constants';
import type { MetaPixelPickerState, MetaPixelPickerView } from '@lfx-one/shared/interfaces';
import { metaPixelPickerReason, metaPixelPickerView } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * The Meta pixel of a Conversions create as a pick from the ad account's pixels (#7418, Meta brief E6), sent as the
 * existing `metaConfig.pixelId`. When the list cannot be read (403 without `global_marketing_ops`, any failure) or is
 * empty, a typed Pixel ID is the way in, as before. The parent decides when it shows, owns the id, validates it and
 * holds Create.
 */
@Component({
  selector: 'lfx-meta-pixel-picker',
  imports: [UiInputComponent, UiOptionComponent, UiSelectComponent],
  templateUrl: './meta-pixel-picker.component.html',
})
export class MetaPixelPickerComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  /** Whether the held id is acceptable; the parent's rule, shown here as the field's error. */
  public readonly valid = input<boolean>(true);
  /** What the typed box says while the held id is not acceptable. */
  public readonly errorText = input<string>(META_PIXEL_ID_REQUIRED);

  /** The pixel id as held. Typed text is kept as typed; the request trims it. */
  public readonly pixelId = model.required<string>();

  protected readonly loadingText = META_PIXEL_PICKER_LOADING;
  protected readonly typedHint = META_PIXEL_ID_HINT;

  protected readonly picker: Signal<MetaPixelPickerState> = this.initPicker();
  /** The held id as the select compares it. */
  protected readonly heldId = computed<string>(() => this.pixelId().trim());
  protected readonly view = computed<MetaPixelPickerView>(() => metaPixelPickerView(this.picker(), this.pixelId()));

  protected onPick(value: string | null): void {
    this.pixelId.set(value ?? '');
  }

  protected onType(value: string): void {
    this.pixelId.set(value);
  }

  /** The ad account's pixels, read whenever the project changes. A failure keeps the typed box, with why. */
  private initPicker(): Signal<MetaPixelPickerState> {
    const state = (status: MetaPixelPickerState['status'], reason: string | null = null): MetaPixelPickerState => ({ status, pixels: [], reason });
    return toSignal(
      toObservable(this.projectSlug).pipe(
        switchMap((projectSlug) => {
          if (projectSlug === '') return of(state('idle'));
          return this.campaignService.getMetaPixels(projectSlug).pipe(
            map((result): MetaPixelPickerState => ({ status: 'loaded', pixels: result.pixels, reason: null })),
            catchError((err: unknown) => {
              console.error('Failed to read the Meta pixels:', err);
              return of(state('unavailable', metaPixelPickerReason(err instanceof HttpErrorResponse ? err.status : 0)));
            }),
            startWith(state('loading'))
          );
        })
      ),
      { initialValue: state('idle') }
    );
  }
}
