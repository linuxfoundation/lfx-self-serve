// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model, signal, Signal } from '@angular/core';
import { REDDIT_MAX_SUBCOUNTRY_GEO_TARGETS } from '@lfx-one/shared/constants';
import type { MetaCustomAudienceChipView, RedditTargetingSearchChoice } from '@lfx-one/shared/interfaces';
import {
  redditLocationPickName,
  redditLocationSearchCountries,
  redditSubCountryGeoAddRefusal,
  redditSubCountryGeoEntry,
  redditSubCountryGeoLabel,
} from '@lfx-one/shared/utils';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';

import { RedditTargetingSearchComponent } from '../reddit-targeting-search/reddit-targeting-search.component';

/**
 * Reddit regions, cities and DMAs on the Implement tab (#6108 row 7), held as Reddit geolocation ids (`US-CA`,
 * `CA:6167865`, `662`) and sent as `redditConfig.subCountryGeoTargets`. While the deployment does not search Reddit's
 * locations, the ids are typed and their shape checked here; Reddit confirms each one when the campaign is created. The parent
 * shows this only while the deployment sends them (`redditSubCountryGeoEnabled`), owns the list, keeps it in the draft,
 * drops each location's country from the geo targets it sends, and holds Create on `refusal`. While the deployment
 * searches Reddit's own locations (`lookupEnabled`, D24), a search in one of the geo targets' countries replaces the
 * typed id; the pick goes through the same add rules.
 */
@Component({
  selector: 'lfx-reddit-subcountry-geo',
  imports: [UiComboboxComponent, RedditTargetingSearchComponent],
  templateUrl: './reddit-subcountry-geo.component.html',
})
export class RedditSubCountryGeoComponent {
  /** The countries the create excludes, which no location may lie in. */
  public readonly excludedGeoTargets = input<string[]>([]);
  /** Why the held list cannot be sent with the current geo targets and exclusions (`redditSubCountryGeoDraftRefusal`), or `null`. */
  public readonly refusal = input<string | null>(null);
  public readonly locations = model.required<string[]>();
  /** Whether a location is picked from Reddit's search (D24) instead of typed as an id. */
  public readonly lookupEnabled = input<boolean>(false);
  public readonly projectSlug = input<string>('');
  /** The campaign's geo targets: the search looks in one of their countries. */
  public readonly geoTargets = input<string[]>([]);

  protected readonly countries = computed<string[]>(() => redditLocationSearchCountries(this.geoTargets()));
  /** The country picked for the search; the first geo target's while none is picked or the picked one went away. */
  private readonly pickedCountry = signal<string | null>(null);
  protected readonly searchCountry = computed<string | null>(() => {
    const picked = this.pickedCountry();
    const countries = this.countries();
    return picked !== null && countries.includes(picked) ? picked : (countries[0] ?? null);
  });
  /** The names of locations picked from the search, by id, so their chips read as names; the parent keeps them in the draft. */
  public readonly names = model<Record<string, string>>({});

  /** Why the last typed id was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);
  protected readonly heading = computed<string>(() => `Regions, cities and DMAs (${this.locations().length}/${REDDIT_MAX_SUBCOUNTRY_GEO_TARGETS})`);
  protected readonly chips: Signal<MetaCustomAudienceChipView[]> = computed(() => {
    const names = this.names();
    return this.locations().map((id) => ({ id, label: names[id] === undefined ? redditSubCountryGeoLabel(id) : `${names[id]} (${id})` }));
  });

  /** Adds a typed id, refusing what the create would refuse (`redditSubCountryGeoAddRefusal`), then clears the box. */
  protected onAdd(value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    this.add(redditSubCountryGeoEntry(value));
    box.writeValue(null);
  }

  /** Adds a location picked from the search under the same rules, keeping its name for the chip. */
  protected onPick(choice: RedditTargetingSearchChoice): void {
    if (this.add(choice.entry)) this.names.update((names) => ({ ...names, [choice.entry]: redditLocationPickName(choice) }));
  }

  protected onCountry(country: string): void {
    this.pickedCountry.set(country);
  }

  protected onRemove(id: string): void {
    this.addError.set(null);
    this.locations.update((held) => held.filter((entry) => entry !== id));
  }

  /** Adds `entry` unless the create would refuse it (`redditSubCountryGeoAddRefusal`); whether it is now held. */
  private add(entry: string): boolean {
    const held = this.locations();
    const error = redditSubCountryGeoAddRefusal(held, entry, this.excludedGeoTargets());
    this.addError.set(error);
    if (error === null && !held.includes(entry)) this.locations.set([...held, entry]);
    return error === null;
  }
}
