// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, model, signal, Signal, viewChild } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { ButtonComponent } from '@components/button/button.component';
import {
  GOOGLE_ADS_AGE_RANGE_LABELS,
  GOOGLE_ADS_AGE_RANGES,
  GOOGLE_ADS_GENDER_LABELS,
  GOOGLE_ADS_GENDERS,
  GOOGLE_ADS_GEO_SEARCH_BOUNDS,
  GOOGLE_ADS_GEO_SEARCH_PICKER_LIMIT,
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS,
  googleAdsTrimSpace,
} from '@lfx-one/shared/constants';
import type {
  GoogleAdsAgeRange,
  GoogleAdsGender,
  GoogleAdsGeoTargetOption,
  GoogleAdsGeoTargetSearchState,
  GoogleExclusionOptionView,
  GoogleGeoChipView,
  UiFocusable,
} from '@lfx-one/shared/interfaces';
import { googleExcludedGeoEntryFor, googleExcludedGeoIds, googleGeoChips, googleGeoLabelsFor } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiChipGroupComponent } from '@shared/uikit/chip/chip-group.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { createGoogleGeoSearchState } from '@shared/utils/google-geo-search.util';
import { AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from 'primeng/autocomplete';

/**
 * The Google campaign's demographic exclusions and excluded locations on the Implement tab (#4991).
 *
 * A sibling of `campaign-google-targeting-panel` rather than two more sections in it: these are the
 * campaign's negative criteria, each gated on its own channel set, and the targeting panel's inputs
 * and errors are all about the schedule and the bid. Same contract as that panel, though: it renders
 * straight from the lists it is given and writes every edit back through them, and the tab owns the
 * lists — the draft, the reset for a new brief, the channel gate and the shared refusals
 * (`googleExcludedAgeRangesRefusal`, `googleExcludedGendersRefusal`, `googleExcludedGeoListRefusal`)
 * the BFF refuses a create with. The values held here are the text typed into the geo target id
 * box before it is added, and the location search's query, neither part of any list yet.
 *
 * When campaign-service can search Google's location table (`geoSearchAvailable`, the capability the
 * targeted-locations picker uses), a place is excluded by NAME instead of by typed id (#6554): the
 * picked suggestion's id joins the list and its name joins `excludedGeoLabels`, which the chips show.
 */
@Component({
  selector: 'lfx-campaign-google-exclusions-panel',
  imports: [
    AutocompleteComponent,
    ButtonComponent,
    UiCheckboxComponent,
    UiChipComponent,
    UiChipGroupComponent,
    UiInputComponent,
    UiMultiSelectComponent,
    UiOptionComponent,
  ],
  templateUrl: './campaign-google-exclusions-panel.component.html',
})
export class CampaignGoogleExclusionsPanelComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly showDemographics = input.required<boolean>();
  public readonly showExcludedGeos = input.required<boolean>();
  public readonly demographicsError = input<string | null>(null);
  public readonly excludedGeosError = input<string | null>(null);
  /** Whether the location search is offered in place of the typed geo target id box (#6554). */
  public readonly geoSearchAvailable = input(false);
  /** The active project the search runs under; blank means no search. */
  public readonly projectSlug = input('');

  /** The location search's box. */
  protected readonly geoSearchForm = new FormGroup({ location: new FormControl<GoogleAdsGeoTargetOption | string | null>(null) });

  public readonly excludedAgeRanges = model.required<GoogleAdsAgeRange[]>();
  public readonly excludedGenders = model.required<GoogleAdsGender[]>();
  public readonly excludedGeoTargets = model.required<string[]>();
  /** Google's name for each excluded place picked from the search, by id. Display only; the request carries the ids. */
  public readonly excludedGeoLabels = model<Record<string, string>>({});

  /** The search's latest query, with no equality check, as the targeted-locations picker's (a repeat must still answer PrimeNG). */
  protected readonly geoSearchQuery = signal('', { equal: () => false });
  /** The geo target id typed but not yet added. */
  protected readonly geoIdDraft = signal('');
  private readonly geoIdInput = viewChild('geoIdInput', { read: ElementRef<HTMLElement> });

  private readonly geoSearchState: Signal<GoogleAdsGeoTargetSearchState> = this.initGeoSearchState();
  /** The search's rows, a place already excluded — however it was entered, `US` or `2840` — marked `disabled`. */
  protected readonly geoSearchOptions: Signal<GoogleAdsGeoTargetOption[]> = computed(() => {
    const excluded = googleExcludedGeoIds(this.excludedGeoTargets());
    return this.geoSearchState().suggestions.map((s) => ({ ...s, disabled: excluded.has(s.id) }));
  });
  protected readonly geoSearchFailed = computed(() => this.geoSearchState().failed);
  protected readonly geoSearchPending = computed(() => this.geoSearchState().pending);
  protected readonly geoSearchTruncated = computed(() => this.geoSearchState().truncated);
  protected readonly geoSearchEmptyMessage = computed(() => {
    if (this.geoSearchPending()) return 'Searching…';
    if (this.geoSearchFailed()) return 'The location search did not come back. Try again in a moment.';
    return 'No matching locations.';
  });
  /** The chips, each with Google's name when the place was picked from the search. */
  protected readonly geoChips: Signal<GoogleGeoChipView[]> = computed(() => googleGeoChips(this.excludedGeoTargets(), this.excludedGeoLabels()));
  protected readonly excludedGeosFull = computed(() => this.excludedGeoTargets().length >= this.maxExcludedGeos);

  /**
   * The chip group's `fallbackFocus`: removing the LAST excluded location unmounts the group, so focus
   * goes to the control that adds the next place — the geo target id box, or the location search when
   * it replaces that box (#6554) — rather than falling to the page body.
   */
  protected readonly geoIdFocus: UiFocusable = {
    focus: () =>
      (this.geoIdInput()?.nativeElement.querySelector('input') ?? this.host.nativeElement.querySelector<HTMLElement>('#google-excluded-geo-search'))?.focus(),
  };

  protected readonly maxExcludedGeos = GOOGLE_ADS_MAX_EXCLUDED_GEO_TARGETS;
  /** The same closed country list the targeted-countries select offers: upstream resolves a code only through this map. */
  protected readonly countryOptions = Object.keys(GOOGLE_ADS_GEO_TARGET_MAP).sort();

  protected readonly ageRangeRows: Signal<GoogleExclusionOptionView[]> = computed(() => {
    const ticked = new Set<string>(this.excludedAgeRanges());
    return GOOGLE_ADS_AGE_RANGES.map((range) => ({ value: range, label: GOOGLE_ADS_AGE_RANGE_LABELS[range] ?? range, checked: ticked.has(range) }));
  });
  protected readonly genderRows: Signal<GoogleExclusionOptionView[]> = computed(() => {
    const ticked = new Set<string>(this.excludedGenders());
    return GOOGLE_ADS_GENDERS.map((gender) => ({ value: gender, label: GOOGLE_ADS_GENDER_LABELS[gender], checked: ticked.has(gender) }));
  });
  /** The excluded entries the country picker shows as picked; the rest of the list is geo target ids (or text the shared judge refuses). */
  protected readonly excludedCountries: Signal<string[]> = computed(() => this.excludedGeoTargets().filter((entry) => this.isCountry(entry)));
  protected readonly geoIdDraftBlank: Signal<boolean> = computed(() => googleAdsTrimSpace(this.geoIdDraft()) === '');
  /** `aria-describedby` for each section: its hint, plus its error while there is one. */
  protected readonly demographicsDescribedBy: Signal<string> = computed(() =>
    this.demographicsError() === null ? 'google-demographics-hint' : 'google-demographics-hint google-demographics-error'
  );
  protected readonly excludedGeosDescribedBy: Signal<string> = computed(() =>
    this.excludedGeosError() === null ? 'google-excluded-geos-hint' : 'google-excluded-geos-hint google-excluded-geos-error'
  );

  protected onAgeRange(range: string, checked: boolean): void {
    this.excludedAgeRanges.update((list) => this.toggled(list, range as GoogleAdsAgeRange, checked));
  }

  protected onGender(gender: string, checked: boolean): void {
    this.excludedGenders.update((list) => this.toggled(list, gender as GoogleAdsGender, checked));
  }

  /** Countries first, then every other entry as it was, the order the targeted list keeps. */
  protected onExcludedCountries(countries: string[]): void {
    this.excludedGeoTargets.update((list) => [...countries, ...list.filter((entry) => !this.isCountry(entry))]);
    this.pruneLabels();
  }

  /**
   * Adds the typed id, trimmed and upper-cased as the request normalizes it. Anything that is not a
   * canonical geo target id is still added, so the shared refusal names what is wrong with it and
   * Create waits, rather than the box silently ignoring the click. A repeat is not added twice.
   */
  protected addGeoId(): void {
    const entry = googleAdsTrimSpace(this.geoIdDraft()).toUpperCase();
    if (entry === '') return;
    if (!this.excludedGeoTargets().includes(entry)) this.excludedGeoTargets.update((list) => [...list, entry]);
    this.geoIdDraft.set('');
  }

  protected removeExcludedGeo(entry: string): void {
    this.excludedGeoTargets.update((list) => list.filter((e) => e !== entry));
    this.pruneLabels();
  }

  protected onGeoSearch(event: AutoCompleteCompleteEvent): void {
    // Cut to upstream's limit rather than sent long and refused, as the targeted-locations picker does.
    this.geoSearchQuery.set([...googleAdsTrimSpace(event.query)].slice(0, GOOGLE_ADS_GEO_SEARCH_BOUNDS.maxQueryLength).join(''));
  }

  /**
   * Exclude the picked place and keep its name for the chip; a country is excluded by its code, as the
   * Countries picker does. A full list or a place already excluded adds nothing. The pick that fills
   * the list unmounts the search box, so focus moves to the notice that replaces it.
   */
  protected onGeoSearchSelect(event: AutoCompleteSelectEvent): void {
    const option = event.value as GoogleAdsGeoTargetOption | null;
    if (option && !option.disabled && !this.excludedGeosFull() && !googleExcludedGeoIds(this.excludedGeoTargets()).has(option.id)) {
      const entry = googleExcludedGeoEntryFor(option.id);
      if (entry === option.id) this.excludedGeoLabels.update((labels) => ({ ...labels, [entry]: option.canonicalName || option.name }));
      this.excludedGeoTargets.update((list) => [...list, entry]);
      if (this.excludedGeosFull()) {
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-testid="implementation-google-excluded-geo-full"]')?.focus(), {
          injector: this.injector,
        });
      }
    }
    // Cleared whatever the outcome, so the box reads "search another" rather than naming the pick.
    this.geoSearchForm.controls.location.setValue(null);
    this.geoSearchQuery.set('');
  }

  protected onGeoSearchClear(): void {
    this.geoSearchQuery.set('');
  }

  /** Drops the labels of places no longer excluded, so the draft never carries a label for an id it does not hold. */
  private pruneLabels(): void {
    const kept = googleGeoLabelsFor(this.excludedGeoTargets(), this.excludedGeoLabels());
    if (Object.keys(kept).length !== Object.keys(this.excludedGeoLabels()).length) this.excludedGeoLabels.set(kept);
  }

  private isCountry(entry: string): boolean {
    return Object.hasOwn(GOOGLE_ADS_GEO_TARGET_MAP, entry);
  }

  private toggled<T extends string>(list: T[], value: T, checked: boolean): T[] {
    const others = list.filter((entry) => entry !== value);
    return checked ? [...others, value] : others;
  }

  private initGeoSearchState(): Signal<GoogleAdsGeoTargetSearchState> {
    return createGoogleGeoSearchState({
      query: this.geoSearchQuery,
      projectSlug: this.projectSlug,
      available: this.geoSearchAvailable,
      search: (projectSlug, query) => this.campaignService.searchGoogleAdsGeoTargets(projectSlug, query, { limit: GOOGLE_ADS_GEO_SEARCH_PICKER_LIMIT }),
    });
  }
}
