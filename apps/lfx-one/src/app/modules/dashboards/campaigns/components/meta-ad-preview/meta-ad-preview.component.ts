// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { META_AD_PREVIEW_FAILED_MESSAGE, META_AD_PREVIEW_FORMATS } from '@lfx-one/shared/constants';
import type { MetaAdPreviewFormat, MetaAdPreviewState } from '@lfx-one/shared/interfaces';
import { metaAdPreviewUrl } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

/**
 * Meta's preview of one existing ad (#7966), in the Optimize tab's list of ads: the operator picks a placement, and
 * gets a link to Meta's preview of the ad there.
 *
 * A link in a new tab, not a frame: Meta shows the page only to someone signed in to Facebook with a role on the ad
 * account. The address may itself grant access, so it lives only in this component, and closing the control drops it.
 */
@Component({
  selector: 'lfx-meta-ad-preview',
  templateUrl: './meta-ad-preview.component.html',
})
export class MetaAdPreviewComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly adSetId = input.required<string>();
  public readonly adId = input.required<string>();
  public readonly adName = input.required<string>();

  protected readonly formats = META_AD_PREVIEW_FORMATS;
  protected readonly open = signal(false);
  protected readonly state = signal<MetaAdPreviewState>(this.idle());
  protected readonly pickedLabel: Signal<string> = computed(() => this.formats.find(({ value }) => value === this.state().format)?.label ?? '');

  /** The placement asked for; `null` drops the answer, and any read still out. */
  private readonly requests = new Subject<MetaAdPreviewFormat | null>();

  public constructor() {
    this.requests
      .pipe(
        switchMap((format) => (format === null ? of(this.idle()) : this.read(format))),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.state.set(state));
  }

  protected toggle(): void {
    this.open.update((open) => !open);
    this.requests.next(null);
  }

  protected pick(format: MetaAdPreviewFormat): void {
    this.requests.next(format);
  }

  private read(format: MetaAdPreviewFormat) {
    return this.campaignService.getMetaAdPreview(this.projectSlug(), this.briefId(), this.campaignId(), this.adSetId(), this.adId(), format).pipe(
      map((preview): MetaAdPreviewState => {
        const url = metaAdPreviewUrl(preview?.preview_url);
        return url === '' ? { status: 'error', format, url, message: META_AD_PREVIEW_FAILED_MESSAGE } : { status: 'ready', format, url, message: '' };
      }),
      catchError((error: unknown) =>
        of<MetaAdPreviewState>({ status: 'error', format, url: '', message: extractErrorMessage(error, META_AD_PREVIEW_FAILED_MESSAGE) })
      ),
      startWith<MetaAdPreviewState>({ status: 'loading', format, url: '', message: '' })
    );
  }

  private idle(): MetaAdPreviewState {
    return { status: 'idle', format: null, url: '', message: '' };
  }
}
