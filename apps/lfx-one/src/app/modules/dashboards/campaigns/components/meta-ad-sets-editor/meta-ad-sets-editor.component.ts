// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { META_AD_SET_NAME_MAX_LENGTH, META_MAX_AD_SETS, META_MIN_AD_SETS } from '@lfx-one/shared/constants';
import type { MetaAdSetDraft } from '@lfx-one/shared/interfaces';
import { metaAdSetsStarted, metaAdSetsWithNew, metaAdSetsWithout } from '@lfx-one/shared/utils';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';

/**
 * Splits a Meta campaign into several ad sets on the Implement tab (#7998), each with its own name, budget and countries. The parent
 * owns the drafts, sends them and holds Create; the rules live in `campaign-meta-ad-sets-form.utils.ts`.
 */
@Component({
  selector: 'lfx-meta-ad-sets-editor',
  imports: [ButtonComponent, UiInputComponent, UiToggleComponent],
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
  /** Why the ad sets cannot be sent, or `null`: the parent's rule. */
  public readonly error = input<string | null>(null);

  public readonly adSetsChange = output<MetaAdSetDraft[]>();

  protected readonly nameMaxLength = META_AD_SET_NAME_MAX_LENGTH;
  protected readonly canAdd = computed<boolean>(() => this.adSets().length < META_MAX_AD_SETS);
  protected readonly canRemove = computed<boolean>(() => this.adSets().length > META_MIN_AD_SETS);

  protected onSplit(on: boolean): void {
    this.adSetsChange.emit(on ? metaAdSetsStarted(this.budgetUsd(), this.countries()) : []);
  }

  protected onField(index: number, key: keyof MetaAdSetDraft, value: string): void {
    this.adSetsChange.emit(this.adSets().map((adSet, i) => (i === index ? { ...adSet, [key]: value } : adSet)));
  }

  protected add(): void {
    this.adSetsChange.emit(metaAdSetsWithNew(this.adSets()));
  }

  protected remove(index: number): void {
    this.adSetsChange.emit(metaAdSetsWithout(this.adSets(), index));
  }
}
