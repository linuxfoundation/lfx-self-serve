// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output } from '@angular/core';

import { AUDIENCE_SIGNAL_GROUPS } from '@lfx-one/shared/constants';
import type { AudienceCardBucket, AudienceDiscoveredList, AudienceListRef } from '@lfx-one/shared/interfaces';

/**
 * The review grid: one accented card per signal, each holding the lists classified into it.
 *
 * Purely presentational. Selection lives in the container because the same list ids drive the
 * preview count and the compose request, and a child-owned copy would be a second source of truth
 * for the set that decides who receives the send.
 */
@Component({
  selector: 'lfx-audience-card-grid',
  imports: [],
  templateUrl: './audience-card-grid.component.html',
  styleUrl: './audience-card-grid.component.scss',
})
export class AudienceCardGridComponent {
  // === Inputs ===
  public readonly buckets = input<readonly AudienceCardBucket[]>([]);
  public readonly selectedIds = input<ReadonlySet<string>>(new Set<string>());
  /** Lists marked as exclusions. Include and Exclude are mutually exclusive; the container enforces it. */
  public readonly excludedIds = input<ReadonlySet<string>>(new Set<string>());
  public readonly disabled = input(false);

  // === Outputs ===
  public readonly toggleList = output<string>();
  /** Marks or unmarks a list as an exclusion -- contacts on it are kept OFF the send. */
  public readonly toggleExclude = output<string>();
  /** Include every list shown that is not marked Exclude. */
  public readonly selectAll = output<AudienceListRef[]>();
  /** Un-include every list shown. Exclusions are left as they are. */
  public readonly clearAll = output<string[]>();

  // === Computed Signals ===
  /**
   * Buckets with at least one list, with their rows pre-decorated.
   *
   * An empty bucket is dropped rather than rendered as a heading over nothing: the signal
   * genuinely found nothing, and the "Fill the gaps" step is where that fact is reported, with
   * the per-signal guidance an empty card could not carry.
   *
   * Rows are pre-decorated, so the template reads properties instead of calling
   * isSelected()/sizeLabel() on every change-detection pass
   * (`docs/reviews/frontend-checklist.md` §4). Both depend only on signals read here, so this
   * re-runs when `buckets` or `selectedIds` changes — not per pass.
   */
  protected readonly populated = computed(() => {
    const selected = this.selectedIds();
    const excluded = this.excludedIds();
    return this.buckets()
      .filter((bucket) => bucket.lists.length > 0)
      .map((bucket) => ({
        ...bucket,
        lists: bucket.lists.map((list) => ({
          ...list,
          selected: selected.has(list.listId),
          excluded: excluded.has(list.listId),
          sizeText: this.sizeLabel(list),
        })),
      }));
  });

  /**
   * The populated buckets under their section headings, in section order. A section with no
   * populated bucket is dropped, like an empty bucket is.
   */
  protected readonly groups = computed(() => {
    const populated = this.populated();
    return AUDIENCE_SIGNAL_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      description: group.description,
      buckets: group.signals.flatMap((signal) => populated.filter((bucket) => bucket.signal === signal)),
    })).filter((group) => group.buckets.length > 0);
  });

  protected readonly totalLists = computed(() => this.populated().reduce((sum, bucket) => sum + bucket.lists.length, 0));

  // === Protected Methods ===
  protected onToggle(listId: string): void {
    if (!this.disabled()) {
      this.toggleList.emit(listId);
    }
  }

  protected onSelectAll(): void {
    if (this.disabled()) return;
    // "Uncertain" lists need a human look each, so they are never swept in wholesale.
    const refs = this.populated()
      .filter((bucket) => bucket.signal !== 'uncertain')
      .flatMap((bucket) => bucket.lists)
      .filter((list) => !list.excluded && !list.selected)
      .map((list) => ({ listId: list.listId, name: list.name }));
    if (refs.length > 0) this.selectAll.emit(refs);
  }

  protected onClearAll(): void {
    if (this.disabled()) return;
    const ids = this.populated()
      .flatMap((bucket) => bucket.lists)
      .filter((list) => list.selected)
      .map((list) => list.listId);
    if (ids.length > 0) this.clearAll.emit(ids);
  }

  protected onToggleExclude(listId: string): void {
    if (!this.disabled()) {
      this.toggleExclude.emit(listId);
    }
  }

  /**
   * A list's size, or an explicit unknown.
   *
   * HubSpot omits `size` on some search results, so a defaulted 0 would render "0 contacts" for a
   * list that simply did not report — a number an operator would act on.
   */
  protected sizeLabel(list: AudienceDiscoveredList): string {
    return list.size === undefined ? 'size unknown' : `${list.size.toLocaleString('en-US')} contacts`;
  }
}
