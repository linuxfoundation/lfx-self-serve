// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { REDDIT_CALL_TO_ACTIONS, REDDIT_AD_CREATIVE_CLICK_URL_NOTE, REDDIT_AD_CREATIVE_POST_NOTE } from '@lfx-one/shared/constants';
import type {
  RedditAdCreativeAssetOption,
  RedditAdCreativeChange,
  RedditAdCreativeDraft,
  RedditAdCreativeFieldErrors,
  RedditAdCreativeImageSource,
} from '@lfx-one/shared/interfaces';
import {
  emptyRedditAdCreativeDraft,
  redditAdCreativeAssetOptions,
  redditAdCreativeChangeFromDraft,
  redditAdCreativeDraftErrors,
  redditAdCreativeErrorSummary,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';

/**
 * **Change creative** for one Reddit ad in the Optimize tab's **Ad groups** panel (#7566), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`: a headline, a call to action, one image (a URL, or an image
 * stored for the brief) and an optional new destination. It says up front that the new post has comments off and no
 * display URL. A valid form emits `submitted` with the change; the panel confirms it and the tab sends it. The rules are
 * `campaign-reddit-ad-creative.utils.ts`'s. The brief's stored images are read only when that source is chosen.
 */
@Component({
  selector: 'lfx-reddit-ad-creative-form',
  imports: [ButtonComponent, InputTextComponent, SelectComponent],
  templateUrl: './reddit-ad-creative-form.component.html',
})
export class RedditAdCreativeFormComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly adId = input.required<string>();
  public readonly adName = input.required<string>();
  /** Whether nothing may be submitted right now (another write on the row). */
  public readonly disabled = input(false);
  /**
   * Whether an image stored for the brief may be sent (`CampaignListResult.redditAssetUploadEnabled`): campaign-service
   * refuses `image_asset_id` without its asset URL signing. Off, only an image URL is offered.
   */
  public readonly assetsEnabled = input(false);

  public readonly submitted = output<RedditAdCreativeChange>();
  public readonly cancelled = output<void>();

  protected readonly postNote = REDDIT_AD_CREATIVE_POST_NOTE;
  protected readonly clickUrlNote = REDDIT_AD_CREATIVE_CLICK_URL_NOTE;
  protected readonly callToActionOptions = REDDIT_CALL_TO_ACTIONS.map((label) => ({ label, value: label }));
  protected readonly imageSourceOptions = computed<{ label: string; value: RedditAdCreativeImageSource }[]>(() =>
    this.assetsEnabled()
      ? [
          { label: 'Image URL', value: 'url' },
          { label: 'Stored image', value: 'asset' },
        ]
      : [{ label: 'Image URL', value: 'url' }]
  );

  protected readonly form = new FormGroup({
    headline: new FormControl('', { nonNullable: true }),
    callToAction: new FormControl(emptyRedditAdCreativeDraft().callToAction, { nonNullable: true }),
    imageSource: new FormControl<RedditAdCreativeImageSource>('url', { nonNullable: true }),
    imageUrl: new FormControl('', { nonNullable: true }),
    imageAssetId: new FormControl('', { nonNullable: true }),
    clickUrl: new FormControl('', { nonNullable: true }),
  });
  protected readonly imageSource = signal<RedditAdCreativeImageSource>('url');
  protected readonly errors = signal<RedditAdCreativeFieldErrors>({});
  /** Every field's reason in one sentence, for the always-present `role="alert"` summary; `''` when valid. */
  protected readonly errorSummary = computed(() => redditAdCreativeErrorSummary(this.errors()));
  protected readonly assetOptions = signal<RedditAdCreativeAssetOption[]>([]);
  protected readonly assetState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');

  public constructor() {
    this.form.controls.imageSource.valueChanges.pipe(takeUntilDestroyed()).subscribe((source) => {
      this.imageSource.set(source);
      if (source === 'asset' && this.assetsEnabled() && (this.assetState() === 'idle' || this.assetState() === 'error')) {
        this.loadAssets();
      }
    });
  }

  /** Checks the form; a valid one is emitted, an invalid one shows each field's reason and sends nothing. */
  protected submit(): void {
    if (this.disabled()) {
      return;
    }
    const draft: RedditAdCreativeDraft = this.form.getRawValue();
    this.errors.set(redditAdCreativeDraftErrors(draft));
    const change = redditAdCreativeChangeFromDraft(draft);
    if (change !== null) {
      this.submitted.emit(change);
    }
  }

  private loadAssets(): void {
    this.assetState.set('loading');
    this.campaignService
      .listCreativeAssets(this.projectSlug(), this.briefId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (library) => {
          this.assetOptions.set(redditAdCreativeAssetOptions(library.assets));
          this.assetState.set('ready');
        },
        error: () => this.assetState.set('error'),
      });
  }
}
