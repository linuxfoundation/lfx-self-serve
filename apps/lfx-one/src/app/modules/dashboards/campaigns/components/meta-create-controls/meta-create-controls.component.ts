// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, model, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  META_BRAND_SAFETY_LEVELS,
  META_BRAND_SAFETY_TIERS,
  META_PUBLISHER_BLOCK_LISTS_LOADING,
  META_MORE_PLACEMENTS,
  META_SPECIAL_AD_CATEGORIES,
} from '@lfx-one/shared/constants';
import type {
  CreativeAssetLibraryState,
  MetaBrandSafetyLevel,
  MetaBrandSafetyTier,
  MetaCreateControlKey,
  MetaCreateControlsDraft,
  MetaPublisherBlockListPickerState,
  MetaPublisherBlockListPickerView,
} from '@lfx-one/shared/interfaces';
import {
  metaMessageAppChoices,
  metaMessageAppToSend,
  metaPublisherBlockListPickerReason,
  metaPublisherBlockListPickerView,
  metaStoryImageOptions,
  metaStoryImagesNote,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

import { MetaCustomConversionPickerComponent } from '../meta-custom-conversion-picker/meta-custom-conversion-picker.component';

/**
 * The Meta campaign spend cap, the ad set's brand safety (content filter level per placement group and excluded block
 * lists), Advantage+ creative (#7418, Meta brief E7 and E8), Advantage+ placements (#7972), the campaign budget (#7973),
 * Advantage+ sales or leads (#7974), special ad categories (#7975), value bidding (#7976),
 * a custom conversion (#7979), dynamic creative (#7980), a promoted Page post (#7981) or Instagram post (#7988), ads that open a chat (#7982), ads that call a phone number (#7984), a partner named on the ads (#7985), a cost per result goal (#7989), more placements (#7990) and a separate Stories image (#7991, #7992) on the Implement tab. Each shows only where the parent
 * says (`shown`); the parent owns the draft, sends it and holds Create. The rules live in
 * `campaign-meta-create-controls.utils.ts`. The block lists are read only while brand safety shows.
 */
@Component({
  selector: 'lfx-meta-create-controls',
  imports: [MetaCustomConversionPickerComponent, UiInputComponent, UiMultiSelectComponent, UiOptionComponent, UiSelectComponent, UiToggleComponent],
  templateUrl: './meta-create-controls.component.html',
})
export class MetaCreateControlsComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly shown = input.required<Record<MetaCreateControlKey, boolean>>();
  /** Whether the tab shows the Instagram account ID field, which an Instagram chat needs. */
  public readonly instagramAccountShown = input(false);
  /** Why the draft cannot be sent, or `null`: the parent's rule, shown under the controls. */
  public readonly error = input<string | null>(null);
  /** The brief's stored images, for the Stories image, or `null` where stored images are not offered. */
  public readonly storedImages = input<CreativeAssetLibraryState | null>(null);

  public readonly controls = model.required<MetaCreateControlsDraft>();

  protected readonly tiers = META_BRAND_SAFETY_TIERS;
  protected readonly levels = META_BRAND_SAFETY_LEVELS;
  protected readonly specialAdCategories = META_SPECIAL_AD_CATEGORIES;
  protected readonly morePlacements = META_MORE_PLACEMENTS;
  protected readonly blockListsLoading = META_PUBLISHER_BLOCK_LISTS_LOADING;

  private readonly blockListPicker: Signal<MetaPublisherBlockListPickerState> = this.initBlockListPicker();
  protected readonly blockListView = computed<MetaPublisherBlockListPickerView>(() =>
    metaPublisherBlockListPickerView(this.blockListPicker(), this.controls().excludedPublisherListIds)
  );

  protected readonly messageApps = computed(() => metaMessageAppChoices(this.controls().messageApp, this.instagramAccountShown()));

  protected readonly messageAppHint = computed(
    () =>
      "The ads' button opens a chat instead of the registration page, so sign-ups from it aren't tracked. It needs the Engagement objective." +
      (this.instagramAccountShown() ? ' Instagram also needs the Instagram account ID, a placement on Instagram, and an image or a video in every ad.' : '')
  );

  protected readonly storyImage = computed(() => {
    const library = this.storedImages();
    return library === null ? null : { options: metaStoryImageOptions(library, this.controls().storyImageAssetId), note: metaStoryImagesNote(library) };
  });

  protected onSpendCap(value: string): void {
    this.update({ spendCap: value });
  }

  protected onLevel(tier: MetaBrandSafetyTier, value: string | null): void {
    const contentFilterLevels = { ...this.controls().contentFilterLevels };
    if (value === null || value === '') delete contentFilterLevels[tier];
    else contentFilterLevels[tier] = value as MetaBrandSafetyLevel;
    this.update({ contentFilterLevels });
  }

  protected onBlockLists(ids: string[]): void {
    this.update({ excludedPublisherListIds: [...ids] });
  }

  protected onSpecialAdCategories(values: string[]): void {
    this.update({ specialAdCategories: [...values] });
  }

  protected onValueBidding(on: boolean): void {
    this.update({ valueBidding: on });
  }

  protected onMinRoas(value: string): void {
    this.update({ minRoas: value });
  }

  protected onCustomConversion(id: string): void {
    this.update({ customConversionId: id });
  }

  protected onBoostPost(value: string): void {
    this.update({ boostPost: value });
  }

  protected onBoostInstagram(value: string): void {
    this.update({ boostInstagramMedia: value });
  }

  protected onMessageApp(value: string | null): void {
    this.update({ messageApp: metaMessageAppToSend(value) ?? '' });
  }

  protected onCallPhoneNumber(value: string): void {
    this.update({ callPhoneNumber: value });
  }

  protected onPartnerPage(value: string): void {
    this.update({ partnerPageId: value });
  }

  protected onPartnerInstagram(value: string): void {
    this.update({ partnerInstagramUserId: value });
  }

  protected onCostCap(value: string): void {
    this.update({ costCap: value });
  }

  protected onMorePlacements(values: string[]): void {
    this.update({ morePlacements: [...values] });
  }

  protected onStoryImageUrl(value: string): void {
    this.update({ storyImageUrl: value });
  }

  protected onStoryImageAsset(value: string | null): void {
    this.update({ storyImageAssetId: value ?? '' });
  }

  protected onDynamicCreative(on: boolean): void {
    this.update({ dynamicCreative: on });
  }

  protected onAdvantageCreative(on: boolean): void {
    this.update({ advantageCreative: on });
  }

  protected onAdvantagePlacements(on: boolean): void {
    this.update({ advantagePlacements: on });
  }

  protected onCampaignBudget(on: boolean): void {
    this.update({ campaignBudget: on });
  }

  protected onAdvantagePlus(on: boolean): void {
    this.update({ advantagePlus: on });
  }

  /** The ad account's block lists, read while brand safety shows and whenever the project changes. A failure says why. */
  private initBlockListPicker(): Signal<MetaPublisherBlockListPickerState> {
    const state = (status: MetaPublisherBlockListPickerState['status'], reason: string | null = null): MetaPublisherBlockListPickerState => ({
      status,
      blockLists: [],
      reason,
    });
    const request = computed(() => (this.shown().brandSafety ? this.projectSlug() : ''));
    return toSignal(
      toObservable(request).pipe(
        switchMap((projectSlug) => {
          if (projectSlug === '') return of(state('idle'));
          return this.campaignService.getMetaPublisherBlockLists(projectSlug).pipe(
            map((result): MetaPublisherBlockListPickerState => ({ status: 'loaded', blockLists: result.blockLists, reason: null })),
            catchError((err: unknown) => {
              console.error('Failed to read the Meta block lists:', err);
              return of(state('unavailable', metaPublisherBlockListPickerReason(err instanceof HttpErrorResponse ? err.status : 0)));
            }),
            startWith(state('loading'))
          );
        })
      ),
      { initialValue: state('idle') }
    );
  }

  private update(patch: Partial<MetaCreateControlsDraft>): void {
    this.controls.update((controls) => ({ ...controls, ...patch }));
  }
}
