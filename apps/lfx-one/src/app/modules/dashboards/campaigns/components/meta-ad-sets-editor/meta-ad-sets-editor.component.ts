// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { META_AD_SET_NAME_MAX_LENGTH, META_MAX_AD_SETS, META_MIN_AD_SETS } from '@lfx-one/shared/constants';
import type { MetaAdSetAudienceDraft, MetaAdSetAudienceOffer, MetaAdSetDraft, MetaCustomAudiencePickerState } from '@lfx-one/shared/interfaces';
import { metaAdSetAudienceFrom, metaAdSetAudienceOffered, metaAdSetsStarted, metaAdSetsWithNew, metaAdSetsWithout } from '@lfx-one/shared/utils';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';

import { MetaAudienceTargetingComponent } from '../meta-audience-targeting/meta-audience-targeting.component';
import { MetaDetailedTargetingComponent } from '../meta-detailed-targeting/meta-detailed-targeting.component';

/**
 * Splits a Meta campaign into several ad sets on the Implement tab (#7998), each with its own name, budget and countries, and an audience of its own if asked (#8034). The parent
 * owns the drafts, sends them and holds Create; the rules live in `campaign-meta-ad-sets-form.utils.ts`.
 */
@Component({
  selector: 'lfx-meta-ad-sets-editor',
  imports: [ButtonComponent, MetaAudienceTargetingComponent, MetaDetailedTargetingComponent, UiInputComponent, UiToggleComponent],
  templateUrl: './meta-ad-sets-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetaAdSetsEditorComponent {
  public readonly adSets = input.required<MetaAdSetDraft[]>();
  /** Whether the campaign holds the one budget, so no ad set asks for its own. */
  public readonly campaignBudget = input(false);
  /** The campaign's own budget and countries, which the first ad set starts with. */
  public readonly budgetUsd = input(0);
  public readonly countries = input<string[]>([]);
  /** The foundation whose custom audiences and targeting options an own audience offers, and which parts of one may be sent. */
  public readonly projectSlug = input.required<string>();
  public readonly audienceOffer = input.required<MetaAdSetAudienceOffer>();
  /** The tab's custom audience list, so that no own audience reads it again; `null` until there is one. */
  public readonly audiencePicker = input<MetaCustomAudiencePickerState | null>(null);
  /** The tab's audience, which an own one starts as. */
  public readonly tabAudience = input.required<MetaAdSetAudienceDraft>();
  /** Why the ad sets cannot be sent, or `null`: the parent's rule. */
  public readonly error = input<string | null>(null);

  public readonly adSetsChange = output<MetaAdSetDraft[]>();

  protected readonly nameMaxLength = META_AD_SET_NAME_MAX_LENGTH;
  protected readonly canAdd = computed<boolean>(() => this.adSets().length < META_MAX_AD_SETS);
  protected readonly canRemove = computed<boolean>(() => this.adSets().length > META_MIN_AD_SETS);

  protected readonly audienceOffered = computed<boolean>(() => metaAdSetAudienceOffered(this.audienceOffer()));

  protected onSplit(on: boolean): void {
    this.adSetsChange.emit(on ? metaAdSetsStarted(this.budgetUsd(), this.countries()) : []);
  }

  protected onField(index: number, key: 'name' | 'budget' | 'countries', value: string): void {
    this.adSetsChange.emit(this.adSets().map((adSet, i) => (i === index ? { ...adSet, [key]: value } : adSet)));
  }

  protected onOwnAudience(index: number, on: boolean): void {
    this.setAudience(index, on ? metaAdSetAudienceFrom(this.tabAudience()) : undefined);
  }

  protected onAudience(index: number, change: Partial<MetaAdSetAudienceDraft>): void {
    const audience = this.adSets()[index]?.audience;
    if (audience) this.setAudience(index, { ...audience, ...change });
  }

  protected add(): void {
    this.adSetsChange.emit(metaAdSetsWithNew(this.adSets()));
  }

  protected remove(index: number): void {
    this.adSetsChange.emit(metaAdSetsWithout(this.adSets(), index));
  }

  private setAudience(index: number, audience: MetaAdSetAudienceDraft | undefined): void {
    this.adSetsChange.emit(this.adSets().map((adSet, i) => (i === index ? { ...adSet, audience } : adSet)));
  }
}
