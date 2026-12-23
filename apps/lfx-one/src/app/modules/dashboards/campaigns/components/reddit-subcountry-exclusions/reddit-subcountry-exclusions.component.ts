// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model, signal, Signal } from '@angular/core';
import { REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS } from '@lfx-one/shared/constants';
import type { MetaCustomAudienceChipView } from '@lfx-one/shared/interfaces';
import { redditExcludedSubCountryGeoAddRefusal, redditSubCountryGeoEntry, redditSubCountryGeoLabel } from '@lfx-one/shared/utils';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';

/**
 * Reddit regions, cities and DMAs to exclude on the Implement tab (D12), typed as Reddit geolocation ids and sent as
 * `redditConfig.excludedSubCountryGeoTargets`. Each must lie inside a country the campaign targets as a whole. The parent
 * shows this only on an explicit yes (`redditExcludedSubCountryGeoEnabled`), owns the list, keeps it in the draft and
 * holds Create on `refusal`, which checks the list against the targeting the create sends.
 */
@Component({
  selector: 'lfx-reddit-subcountry-exclusions',
  imports: [UiComboboxComponent],
  templateUrl: './reddit-subcountry-exclusions.component.html',
})
export class RedditSubCountryExclusionsComponent {
  /** Why the held list cannot be sent with the current targeting (`redditExcludedSubCountryGeoDraftRefusal`), or `null`. */
  public readonly refusal = input<string | null>(null);
  public readonly locations = model.required<string[]>();

  /** Why the last typed id was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);
  protected readonly heading = computed<string>(
    () => `Excluded regions, cities and DMAs (${this.locations().length}/${REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS})`
  );
  protected readonly chips: Signal<MetaCustomAudienceChipView[]> = computed(() => this.locations().map((id) => ({ id, label: redditSubCountryGeoLabel(id) })));

  /** Adds a typed id, refusing a malformed one or a full list (`redditExcludedSubCountryGeoAddRefusal`), then clears the box. */
  protected onAdd(value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    const entry = redditSubCountryGeoEntry(value);
    const held = this.locations();
    const error = redditExcludedSubCountryGeoAddRefusal(held, entry);
    this.addError.set(error);
    if (error === null && !held.includes(entry)) this.locations.set([...held, entry]);
    box.writeValue(null);
  }

  protected onRemove(id: string): void {
    this.addError.set(null);
    this.locations.update((held) => held.filter((entry) => entry !== id));
  }
}
