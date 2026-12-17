// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { COMMITTEE_SETTINGS_FEATURES, GROUP_FEATURE_TONES } from '@lfx-one/shared/constants';
import type { GroupFeatureRow, UiTone } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { switchMap } from 'rxjs';

/** The group feature toggles, bound to the form controls named by `COMMITTEE_SETTINGS_FEATURES`; used by the composer and settings drawer. */
@Component({
  selector: 'lfx-group-feature-toggles',
  imports: [ReactiveFormsModule, UiBadgeComponent, UiToggleComponent],
  templateUrl: './group-feature-toggles.component.html',
})
export class GroupFeatureTogglesComponent {
  public readonly form = input.required<FormGroup>();
  /** Chosen group type; Board-only features are hidden for other types. */
  public readonly category = input<string | null>(null);
  /** Prefix of the rows' test ids. */
  public readonly testIdPrefix = input.required<string>();

  // Feature toggles read several controls, so they follow the form's event stream.
  private readonly formEvent = toSignal(toObservable(this.form).pipe(switchMap((form) => form.events)));

  protected readonly features: Signal<GroupFeatureRow[]> = this.initFeatures();

  private initFeatures(): Signal<GroupFeatureRow[]> {
    // Off tiles are neutral; on tiles fill with the feature's tone.
    const fills: Record<UiTone, string> = {
      accent: 'bg-blue-500',
      success: 'bg-emerald-600',
      feature: 'bg-violet-500',
      warning: 'bg-amber-500',
      danger: 'bg-red-600',
      neutral: 'bg-gray-600',
    };

    return computed(() => {
      this.formEvent();
      const category = this.category();
      return COMMITTEE_SETTINGS_FEATURES.filter((feature) => !feature.categories || (!!category && feature.categories.includes(category))).map((feature) => {
        const on = this.form().controls[feature.key].value === true;
        return {
          feature,
          on,
          icon: on ? feature.icon.replace('fa-light', 'fa-solid') : feature.icon,
          tileClass: on ? `${fills[GROUP_FEATURE_TONES[feature.key] ?? 'accent']} text-white` : 'bg-gray-50 text-gray-600 opacity-60 grayscale',
        };
      });
    });
  }
}
