// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, model, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { META_INSTAGRAM_PICKER_LOADING, META_INSTAGRAM_PICKER_OTHER } from '@lfx-one/shared/constants';
import type { MetaInstagramPickerState, MetaInstagramPickerView } from '@lfx-one/shared/interfaces';
import { metaInstagramPickerReason, metaInstagramPickerView } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * The Meta campaign's Instagram account as a pick from the ad account's (#8104), sent as the existing
 * `metaConfig.instagramUserId`. Another id can always be typed, and typing is the only way when the list cannot be read
 * (403 without `global_marketing_ops`, any failure) or is empty. The parent owns the id, validates it and holds Create.
 */
@Component({
  selector: 'lfx-meta-instagram-picker',
  imports: [ButtonComponent, UiInputComponent, UiOptionComponent, UiSelectComponent],
  templateUrl: './meta-instagram-picker.component.html',
})
export class MetaInstagramPickerComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  /** Whether the create needs an account, why the held one cannot be sent (the parent's rule), and what it is for. */
  public readonly required = input(false);
  public readonly error = input('');
  public readonly hint = input('');

  /** The account id as held. Typed text is kept as typed; the request trims it. */
  public readonly accountId = model.required<string>();

  protected readonly loadingText = META_INSTAGRAM_PICKER_LOADING;
  /** Whether the operator asked to type an account the list lacks. */
  protected readonly typing = signal(false);
  protected readonly picker: Signal<MetaInstagramPickerState> = this.initPicker();
  /** The held id as the select compares it. */
  protected readonly heldId = computed<string>(() => this.accountId().trim());
  protected readonly view = computed<MetaInstagramPickerView>(() => metaInstagramPickerView(this.picker(), this.accountId(), this.typing()));

  protected onPick(value: string | null): void {
    if (value === META_INSTAGRAM_PICKER_OTHER) this.typing.set(true);
    else this.accountId.set(value ?? '');
  }

  /** The ad account's Instagram accounts, read whenever the project changes. A failure keeps the typed box, with why. */
  private initPicker(): Signal<MetaInstagramPickerState> {
    const state = (status: MetaInstagramPickerState['status'], reason: string | null = null): MetaInstagramPickerState => ({ status, accounts: [], reason });
    return toSignal(
      toObservable(this.projectSlug).pipe(
        switchMap((projectSlug) => {
          if (projectSlug === '') return of(state('idle'));
          return this.campaignService.getMetaInstagramAccounts(projectSlug).pipe(
            map((result): MetaInstagramPickerState => ({ status: 'loaded', accounts: result.instagramAccounts, reason: null })),
            catchError((err: unknown) => {
              console.error('Failed to read the Meta Instagram accounts:', err);
              return of(state('unavailable', metaInstagramPickerReason(err instanceof HttpErrorResponse ? err.status : 0)));
            }),
            startWith(state('loading'))
          );
        })
      ),
      { initialValue: state('idle') }
    );
  }
}
