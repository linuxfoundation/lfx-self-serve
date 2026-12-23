// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, model, signal, Signal } from '@angular/core';
import { COUNTRIES } from '@lfx-one/shared/constants';
import type { MetaCustomAudienceChipView } from '@lfx-one/shared/interfaces';
import { redditGeoTargetAddRefusal, redditGeoTargetEntry, redditGeoTargetsNote } from '@lfx-one/shared/utils';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';

/**
 * Editable Reddit target countries on the Implement tab (#7423), seeded from the brief's recommended countries, else the
 * form's country. The box picks from the country list and also takes a typed code. The list is the countries BEFORE the
 * sub-country rule: a country a region, city or DMA replaces stays listed, marked, and is not sent (`sent`). The rules are
 * `campaign-reddit-geo-targets.utils.ts`'s; the parent owns the list and keeps it in the draft once edited.
 */
@Component({
  selector: 'lfx-reddit-geo-targets',
  imports: [UiComboboxComponent, UiOptionComponent],
  templateUrl: './reddit-geo-targets.component.html',
})
export class RedditGeoTargetsComponent {
  /** The countries the create sends, after locations replace theirs. */
  public readonly sent = input<string[]>([]);
  /** Whether regions, cities or DMAs are sent beside the countries. */
  public readonly locationsSent = input(false);
  /** Whether the regions, cities and DMAs editor is shown, so the empty-list note can point to it. */
  public readonly locationsAvailable = input(false);
  /** The excluded countries, which cannot also be targeted. */
  public readonly excluded = input<string[]>([]);

  /** The box's label, before the count (the Optimize tab's targeting change names its two lists, #7525). */
  public readonly label = input('Countries');
  /** What the note says when no country is listed, in place of the create's; `undefined` keeps the create's. */
  public readonly emptyNote = input<string | null | undefined>(undefined);

  public readonly geoTargets = model.required<string[]>();

  /** Whether the editor has taken focus; the country options render from then on, before the list can first open. */
  protected readonly listLoaded = signal(false);
  /** Why the last typed or picked country was not added, or `null`. */
  protected readonly addError = signal<string | null>(null);

  /** The held countries as chips, by name, marked when a location replaces them. */
  protected readonly chips: Signal<{ code: string; label: string; replaced: boolean }[]> = computed(() => {
    const names = new Map<string, string>(COUNTRIES.map((c) => [c.value, c.label]));
    const sent = new Set(this.sent());
    return this.geoTargets().map((code) => ({ code, label: names.get(code) ?? code, replaced: !sent.has(code) }));
  });
  /** The countries neither held nor excluded, as the box offers them; a typed excluded code is still refused on add. */
  protected readonly countryOptions: Signal<MetaCustomAudienceChipView[]> = computed(() => {
    const taken = new Set([...this.geoTargets(), ...this.excluded().map(redditGeoTargetEntry)]);
    return COUNTRIES.filter((c) => !taken.has(c.value)).map((c) => ({ id: c.value, label: `${c.label} (${c.value})` }));
  });
  protected readonly note: Signal<string | null> = computed(() => {
    const emptyNote = this.emptyNote();
    if (emptyNote !== undefined && this.sent().length === 0) return emptyNote;
    return redditGeoTargetsNote(this.sent(), this.locationsSent(), this.locationsAvailable());
  });

  /** Adds a typed or picked country, refusing what the create would refuse (`redditGeoTargetAddRefusal`), then clears the box. */
  protected onAdd(value: string | null, box: UiComboboxComponent): void {
    if (value === null) return;
    const entry = redditGeoTargetEntry(value);
    const error = redditGeoTargetAddRefusal(entry, this.excluded());
    this.addError.set(error);
    if (error === null && !this.geoTargets().includes(entry)) this.geoTargets.update((current) => [...current, entry]);
    box.writeValue(null);
  }

  protected onRemove(code: string): void {
    this.addError.set(null);
    this.geoTargets.update((current) => current.filter((held) => held !== code));
  }
}
