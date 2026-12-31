// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { MetaSpendingLimitTone, MetaSpendingLimitView } from '@lfx-one/shared/interfaces';
import { metaSpendingLimitFailureView, metaSpendingLimitView } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/**
 * The spending limit of the project's Meta ad account, on Monitor's Meta panel (#7967). At the limit Meta stops every
 * campaign on the account. Read when the panel opens, the project changes or `reloadToken` is bumped, and answered on
 * `global_marketing_ops` only; anyone else sees nothing.
 */
@Component({
  selector: 'lfx-meta-spending-limit',
  templateUrl: './meta-spending-limit.component.html',
})
export class MetaSpendingLimitComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  /** Bumped by the panel's Refresh, to read the limit again. */
  public readonly reloadToken = input(0);

  protected readonly toneClasses: Record<MetaSpendingLimitTone, string> = {
    info: 'text-xs text-gray-500',
    warning: 'rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800',
    critical: 'rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700',
  };
  protected readonly view: Signal<MetaSpendingLimitView | null> = this.initView();

  private initView(): Signal<MetaSpendingLimitView | null> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), reloadToken: this.reloadToken() }));
    return toSignal(
      toObservable(request).pipe(
        switchMap(({ projectSlug }) => {
          if (projectSlug === '') return of(null);
          return this.campaignService.getMetaSpendingLimit(projectSlug).pipe(
            map(metaSpendingLimitView),
            catchError((error: unknown) =>
              of(
                error instanceof HttpErrorResponse ? metaSpendingLimitFailureView(error.status, error.error?.code) : metaSpendingLimitFailureView(0, undefined)
              )
            ),
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
  }
}
